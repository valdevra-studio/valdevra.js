import { isPlainObject, sanitizeFiniteInt, sanitizeFiniteNumber } from '../../runtimeInternals.ts';
import {
  createMetricsRegistry,
  createTracer,
  type TraceRecord,
} from '../../telemetry.ts';
import {
  defineAiPlugin,
  type AiAgentPlugin,
} from '../agents.ts';
import { extractEventText, type AiEvent } from '../events.ts';
import {
  ValdevraAiError,
  emptyAiUsage,
  mergeAiUsage,
  type AiUsage,
} from '../types.ts';

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return String(error);
  } catch {
    return '[Unstringifiable error]';
  }
}

function normalizeUsage(raw: unknown): AiUsage | null {
  if (!isPlainObject(raw)) return null;
  const inputTokens = sanitizeFiniteNumber(raw.inputTokens, 0, 0);
  const outputTokens = sanitizeFiniteNumber(raw.outputTokens, 0, 0);
  const totalTokens = sanitizeFiniteNumber(raw.totalTokens, inputTokens + outputTokens, 0);
  const cost =
    typeof raw.estimatedCostUsd === 'number' &&
    Number.isFinite(raw.estimatedCostUsd) &&
    raw.estimatedCostUsd >= 0
      ? raw.estimatedCostUsd
      : undefined;
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    ...(cost !== undefined ? { estimatedCostUsd: cost } : {}),
  };
}

export interface AiExecutionSpan {
  kind: 'agent' | 'model' | 'tool';
  name: string;
  startedAt: string;
  durationMs: number;
  status: 'ok' | 'error';
}

export interface AiExecutionTimelineEntry {
  eventId: string;
  timestamp: string;
  kind: AiEvent['kind'];
  author: string;
  summary: string;
  toolNames?: string[];
  usage?: AiUsage;
}

export interface AiExecutionReport {
  invocationIds: string[];
  eventCount: number;
  toolTrajectory: string[];
  toolCallCount: number;
  modelTurnCount: number;
  errorCount: number;
  approvalCount: number;
  usage: AiUsage;
  finalText: string;
  timeline: AiExecutionTimelineEntry[];
}

export interface AiObservabilityPluginResult {
  readonly plugin: AiAgentPlugin;
  readonly tracer: ReturnType<typeof createTracer>;
  readonly metrics: ReturnType<typeof createMetricsRegistry>;
  getTraces(): TraceRecord[];
  getTotalUsage(): AiUsage;
  toPrometheusText(): string;
  reset(): void;
}

export interface AiObservabilityPluginOptions {
  id?: string;
  service?: string;
  priority?: number;
  maxTraces?: number;
  tracer?: ReturnType<typeof createTracer>;
  metrics?: ReturnType<typeof createMetricsRegistry>;
}

/**
 * Integrates W3C distributed tracing and Prometheus-compatible latency/token/cost
 * histograms into any Valdevra Runner or LlmAgent via AiAgentPlugin hooks.
 */
export function createAiObservabilityPlugin(
  options: AiObservabilityPluginOptions = {}
): AiObservabilityPluginResult {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createAiObservabilityPlugin options must be a plain object'
    );
  }
  const safeOpts = (options ?? {}) as unknown as AiObservabilityPluginOptions;

  if (
    safeOpts.tracer !== undefined &&
    (!isPlainObject(safeOpts.tracer) ||
      typeof safeOpts.tracer.startTrace !== 'function' ||
      typeof safeOpts.tracer.getTraces !== 'function' ||
      typeof safeOpts.tracer.clear !== 'function')
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createAiObservabilityPlugin tracer must implement startTrace, getTraces, and clear'
    );
  }
  if (
    safeOpts.metrics !== undefined &&
    (!isPlainObject(safeOpts.metrics) ||
      typeof safeOpts.metrics.increment !== 'function' ||
      typeof safeOpts.metrics.observeLatency !== 'function' ||
      typeof safeOpts.metrics.toPrometheusText !== 'function' ||
      typeof safeOpts.metrics.reset !== 'function')
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createAiObservabilityPlugin metrics must implement increment, observeLatency, toPrometheusText, and reset'
    );
  }

  const tracer =
    safeOpts.tracer ??
    createTracer({
      service:
        typeof safeOpts.service === 'string' && safeOpts.service.trim()
          ? safeOpts.service.trim()
          : 'valdevra-ai',
      maxTraces: sanitizeFiniteInt(safeOpts.maxTraces, 100, 1),
    });
  const metrics = safeOpts.metrics ?? createMetricsRegistry();

  type ActiveTrace = ReturnType<ReturnType<typeof createTracer>['startTrace']>;
  type ActiveSpan = ReturnType<ActiveTrace['startSpan']>;

  const activeTraces = new Map<string, { trace: ActiveTrace; startedAt: number }>();
  const activeModelSpans = new Map<string, { span: ActiveSpan; startedAt: number; model: string }>();
  const activeToolSpans = new Map<
    string,
    { span: ActiveSpan; startedAt: number; tool: string; invocationId: string }
  >();
  const toolSpanKey = (invocationId: string, callId: string): string =>
    JSON.stringify([invocationId, callId]);
  let cumulativeUsage = emptyAiUsage();

  const pluginId =
    typeof safeOpts.id === 'string' && safeOpts.id.trim()
      ? safeOpts.id.trim()
      : 'valdevra:ai-observability';
  const pluginPriority =
    typeof safeOpts.priority === 'number' && Number.isFinite(safeOpts.priority)
      ? Math.trunc(safeOpts.priority)
      : 200;

  const plugin = defineAiPlugin({
    id: pluginId,
    name: 'Valdevra AI Observability Plugin',
    version: '1.0.0',
    priority: pluginPriority,

    onRunStart(ctx) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') return;
      const agentName = typeof ctx.agentName === 'string' && ctx.agentName ? ctx.agentName : 'unknown';
      const trace = tracer.startTrace(`ai.run:${agentName}`);
      activeTraces.set(ctx.invocationId, { trace, startedAt: performance.now() });
      metrics.increment('ai.runs.started');
    },

    beforeModel(ctx, request) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') return;
      const agentName = typeof ctx.agentName === 'string' && ctx.agentName ? ctx.agentName : 'unknown';
      const model =
        isPlainObject(request) && typeof request.model === 'string' && request.model
          ? request.model
          : 'unknown';
      const messageCount =
        isPlainObject(request) && Array.isArray(request.messages) ? request.messages.length : 0;
      const entry = activeTraces.get(ctx.invocationId);
      const span = entry?.trace.startSpan('ai.model', {
        agent: agentName,
        model,
        messageCount,
      });
      if (span) {
        activeModelSpans.set(ctx.invocationId, {
          span,
          startedAt: performance.now(),
          model,
        });
      }
      metrics.increment('ai.model.calls');
    },

    afterModel(ctx, response) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') return;
      const mSpan = activeModelSpans.get(ctx.invocationId);
      if (mSpan) {
        activeModelSpans.delete(ctx.invocationId);
        mSpan.span.end('ok');
        metrics.observeLatency(`ai.model:${mSpan.model}`, performance.now() - mSpan.startedAt);
      }
      const normalized = isPlainObject(response) ? normalizeUsage(response.usage) : null;
      if (normalized) {
        cumulativeUsage = mergeAiUsage(cumulativeUsage, normalized);
        metrics.increment('ai.tokens.input', normalized.inputTokens);
        metrics.increment('ai.tokens.output', normalized.outputTokens);
        metrics.increment('ai.tokens.total', normalized.totalTokens);
      }
    },

    beforeTool(tool, _args, ctx) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') return;
      const agentName = typeof ctx.agentName === 'string' && ctx.agentName ? ctx.agentName : 'unknown';
      const toolName =
        isPlainObject(tool) && typeof tool.name === 'string' && tool.name ? tool.name : 'unknown';
      const callId = typeof ctx.callId === 'string' ? ctx.callId : '';
      const entry = activeTraces.get(ctx.invocationId);
      const span = entry?.trace.startSpan('ai.tool', {
        agent: agentName,
        tool: toolName,
        callId,
      });
      if (span) {
        activeToolSpans.set(toolSpanKey(ctx.invocationId, callId), {
          span,
          startedAt: performance.now(),
          tool: toolName,
          invocationId: ctx.invocationId,
        });
      }
      metrics.increment('ai.tool.calls');
    },

    afterTool(tool, _args, result, ctx) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') return result;
      const toolName =
        isPlainObject(tool) && typeof tool.name === 'string' && tool.name ? tool.name : 'unknown';
      const callId = typeof ctx.callId === 'string' ? ctx.callId : '';
      const key = toolSpanKey(ctx.invocationId, callId);
      const tSpan = activeToolSpans.get(key);
      if (tSpan) {
        activeToolSpans.delete(key);
        tSpan.span.end('ok');
        metrics.observeLatency(`ai.tool:${toolName}`, performance.now() - tSpan.startedAt);
      }
      return result;
    },

    onError(ctx, error) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') {
        metrics.increment('ai.runs.errors');
        return;
      }
      const agentName = typeof ctx.agentName === 'string' && ctx.agentName ? ctx.agentName : 'unknown';
      const errMsg = formatErrorMessage(error);
      const mSpan = activeModelSpans.get(ctx.invocationId);
      if (mSpan) {
        activeModelSpans.delete(ctx.invocationId);
        mSpan.span.end('error', errMsg);
      }
      for (const [callId, tSpan] of activeToolSpans.entries()) {
        if (tSpan.invocationId !== ctx.invocationId) continue;
        tSpan.span.end('error', errMsg);
        activeToolSpans.delete(callId);
      }
      const entry = activeTraces.get(ctx.invocationId);
      if (entry) {
        activeTraces.delete(ctx.invocationId);
        entry.trace.end('error', errMsg);
        metrics.observeLatency(`ai.run:${agentName}`, performance.now() - entry.startedAt);
      }
      metrics.increment('ai.runs.errors');
    },

    onRunEnd(ctx) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') {
        metrics.increment('ai.runs.completed');
        return;
      }
      const agentName = typeof ctx.agentName === 'string' && ctx.agentName ? ctx.agentName : 'unknown';
      const mSpan = activeModelSpans.get(ctx.invocationId);
      if (mSpan) {
        activeModelSpans.delete(ctx.invocationId);
        mSpan.span.end('ok');
      }
      for (const [callId, tSpan] of activeToolSpans.entries()) {
        if (tSpan.invocationId !== ctx.invocationId) continue;
        tSpan.span.end('ok');
        activeToolSpans.delete(callId);
      }
      const entry = activeTraces.get(ctx.invocationId);
      if (entry) {
        activeTraces.delete(ctx.invocationId);
        entry.trace.end('ok');
        metrics.observeLatency(`ai.run:${agentName}`, performance.now() - entry.startedAt);
      }
      metrics.increment('ai.runs.completed');
    },
  });

  return {
    plugin,
    tracer,
    metrics,
    getTraces: () => tracer.getTraces(),
    getTotalUsage: () => ({ ...cumulativeUsage }),
    toPrometheusText: () => metrics.toPrometheusText(),
    reset() {
      tracer.clear();
      metrics.reset();
      activeTraces.clear();
      activeModelSpans.clear();
      activeToolSpans.clear();
      cumulativeUsage = emptyAiUsage();
    },
  };
}

/**
 * Inspects an ordered stream/array of AiEvents and produces an execution timeline,
 * tool call trajectory, aggregated usage, and summary diagnostics.
 */
export function inspectAgentEvents(events: readonly AiEvent[]): AiExecutionReport {
  const safeEvents = Array.isArray(events) ? events : [];
  const invocationIds = new Set<string>();
  const toolTrajectory: string[] = [];
  const timeline: AiExecutionTimelineEntry[] = [];
  let modelTurnCount = 0;
  let errorCount = 0;
  let approvalCount = 0;
  let usage = emptyAiUsage();
  let finalText = '';

  for (const ev of safeEvents) {
    if (!isPlainObject(ev)) continue;
    const typedEv = ev as unknown as AiEvent;
    if (typeof typedEv.invocationId === 'string' && typedEv.invocationId) {
      invocationIds.add(typedEv.invocationId);
    }
    const evParts =
      isPlainObject(typedEv.content) && Array.isArray(typedEv.content.parts)
        ? typedEv.content.parts
        : [];
    const toolCalls = evParts
      .filter(
        (p): p is Extract<(typeof evParts)[number], { type: 'toolCall' }> =>
          Boolean(p && typeof p === 'object' && p.type === 'toolCall' && typeof p.name === 'string')
      )
      .map((p) => p.name);

    if (toolCalls.length > 0 && typedEv.kind === 'model_response') {
      for (const name of toolCalls) {
        toolTrajectory.push(name);
      }
    } else if (typedEv.kind === 'tool_result' && evParts.length > 0) {
      for (const part of evParts) {
        if (
          part &&
          typeof part === 'object' &&
          part.type === 'toolResult' &&
          typeof part.name === 'string' &&
          !toolTrajectory.includes(part.name)
        ) {
          toolTrajectory.push(part.name);
        }
      }
    }

    const normalizedUsage = normalizeUsage(typedEv.usage);
    if (typedEv.kind === 'model_response') {
      modelTurnCount += 1;
      if (normalizedUsage) usage = mergeAiUsage(usage, normalizedUsage);
      const txt = extractEventText(typedEv);
      if (txt) finalText = txt;
    } else if (typedEv.kind === 'run_completed' && normalizedUsage && usage.totalTokens === 0) {
      usage = normalizedUsage;
    } else if (typedEv.kind === 'error' || typedEv.kind === 'guardrail') {
      errorCount += 1;
    } else if (typedEv.kind === 'approval_required') {
      approvalCount += 1;
    }

    const kindStr = typeof typedEv.kind === 'string' ? typedEv.kind : 'unknown';
    let summary: string = kindStr;
    if (typedEv.kind === 'user_message' || typedEv.kind === 'model_response') {
      const txt = extractEventText(typedEv);
      if (txt) summary = `${kindStr}: ${txt.slice(0, 120)}`;
      else if (toolCalls.length > 0) summary = `${kindStr}: calls [${toolCalls.join(', ')}]`;
    } else if (
      typedEv.kind === 'approval_required' &&
      isPlainObject(typedEv.actions) &&
      isPlainObject(typedEv.actions.approvalRequest) &&
      typeof typedEv.actions.approvalRequest.toolName === 'string'
    ) {
      summary = `approval_required: ${typedEv.actions.approvalRequest.toolName}`;
    } else if (isPlainObject(typedEv.error) && typeof typedEv.error.message === 'string') {
      summary = `${kindStr}: ${typedEv.error.message}`;
    }

    timeline.push({
      eventId: typeof typedEv.id === 'string' ? typedEv.id : '',
      timestamp: typeof typedEv.timestamp === 'string' ? typedEv.timestamp : '',
      kind: typedEv.kind,
      author: typeof typedEv.author === 'string' ? typedEv.author : '',
      summary,
      ...(toolCalls.length > 0 ? { toolNames: toolCalls } : {}),
      ...(normalizedUsage ? { usage: normalizedUsage } : {}),
    });
  }

  return {
    invocationIds: [...invocationIds],
    eventCount: timeline.length,
    toolTrajectory,
    toolCallCount: toolTrajectory.length,
    modelTurnCount,
    errorCount,
    approvalCount,
    usage,
    finalText,
    timeline,
  };
}
