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
  emptyAiUsage,
  mergeAiUsage,
  type AiUsage,
} from '../types.ts';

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
  const tracer =
    options.tracer ??
    createTracer({ service: options.service ?? 'valdevra-ai', maxTraces: options.maxTraces ?? 100 });
  const metrics = options.metrics ?? createMetricsRegistry();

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

  const plugin = defineAiPlugin({
    id: options.id ?? 'valdevra:ai-observability',
    name: 'Valdevra AI Observability Plugin',
    version: '1.0.0',
    priority: options.priority ?? 200,

    onRunStart(ctx) {
      const trace = tracer.startTrace(`ai.run:${ctx.agentName}`);
      activeTraces.set(ctx.invocationId, { trace, startedAt: performance.now() });
      metrics.increment('ai.runs.started');
    },

    beforeModel(ctx, request) {
      const entry = activeTraces.get(ctx.invocationId);
      const span = entry?.trace.startSpan('ai.model', {
        agent: ctx.agentName,
        model: request.model,
        messageCount: request.messages.length,
      });
      if (span) {
        activeModelSpans.set(ctx.invocationId, {
          span,
          startedAt: performance.now(),
          model: request.model,
        });
      }
      metrics.increment('ai.model.calls');
    },

    afterModel(ctx, response) {
      const mSpan = activeModelSpans.get(ctx.invocationId);
      if (mSpan) {
        activeModelSpans.delete(ctx.invocationId);
        mSpan.span.end('ok');
        metrics.observeLatency(`ai.model:${mSpan.model}`, performance.now() - mSpan.startedAt);
      }
      cumulativeUsage = mergeAiUsage(cumulativeUsage, response.usage);
      metrics.increment('ai.tokens.input', response.usage.inputTokens);
      metrics.increment('ai.tokens.output', response.usage.outputTokens);
      metrics.increment('ai.tokens.total', response.usage.totalTokens);
    },

    beforeTool(tool, _args, ctx) {
      const entry = activeTraces.get(ctx.invocationId);
      const span = entry?.trace.startSpan('ai.tool', {
        agent: ctx.agentName,
        tool: tool.name,
        callId: ctx.callId,
      });
      if (span) {
        activeToolSpans.set(toolSpanKey(ctx.invocationId, ctx.callId), {
          span,
          startedAt: performance.now(),
          tool: tool.name,
          invocationId: ctx.invocationId,
        });
      }
      metrics.increment('ai.tool.calls');
    },

    afterTool(tool, _args, result, ctx) {
      const key = toolSpanKey(ctx.invocationId, ctx.callId);
      const tSpan = activeToolSpans.get(key);
      if (tSpan) {
        activeToolSpans.delete(key);
        tSpan.span.end('ok');
        metrics.observeLatency(`ai.tool:${tool.name}`, performance.now() - tSpan.startedAt);
      }
      return result;
    },

    onError(ctx, error) {
      const errMsg = error instanceof Error ? error.message : String(error);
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
        metrics.observeLatency(`ai.run:${ctx.agentName}`, performance.now() - entry.startedAt);
      }
      metrics.increment('ai.runs.errors');
    },

    onRunEnd(ctx) {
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
        metrics.observeLatency(`ai.run:${ctx.agentName}`, performance.now() - entry.startedAt);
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
  const invocationIds = new Set<string>();
  const toolTrajectory: string[] = [];
  const timeline: AiExecutionTimelineEntry[] = [];
  let modelTurnCount = 0;
  let errorCount = 0;
  let approvalCount = 0;
  let usage = emptyAiUsage();
  let finalText = '';

  for (const ev of events) {
    if (ev.invocationId) invocationIds.add(ev.invocationId);
    const evParts = Array.isArray(ev.content?.parts) ? ev.content.parts : [];
    const toolCalls = evParts
      .filter(
        (p): p is Extract<(typeof evParts)[number], { type: 'toolCall' }> =>
          Boolean(p && typeof p === 'object' && p.type === 'toolCall' && typeof p.name === 'string')
      )
      .map((p) => p.name);

    if (toolCalls.length > 0 && ev.kind === 'model_response') {
      for (const name of toolCalls) {
        toolTrajectory.push(name);
      }
    } else if (ev.kind === 'tool_result' && evParts.length > 0) {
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

    if (ev.kind === 'model_response') {
      modelTurnCount += 1;
      if (ev.usage) usage = mergeAiUsage(usage, ev.usage);
      const txt = extractEventText(ev);
      if (txt) finalText = txt;
    } else if (ev.kind === 'run_completed' && ev.usage && usage.totalTokens === 0) {
      usage = ev.usage;
    } else if (ev.kind === 'error' || ev.kind === 'guardrail') {
      errorCount += 1;
    } else if (ev.kind === 'approval_required') {
      approvalCount += 1;
    }

    let summary: string = ev.kind;
    if (ev.kind === 'user_message' || ev.kind === 'model_response') {
      const txt = extractEventText(ev);
      if (txt) summary = `${ev.kind}: ${txt.slice(0, 120)}`;
      else if (toolCalls.length > 0) summary = `${ev.kind}: calls [${toolCalls.join(', ')}]`;
    } else if (ev.kind === 'approval_required' && ev.actions.approvalRequest) {
      summary = `approval_required: ${ev.actions.approvalRequest.toolName}`;
    } else if (ev.error) {
      summary = `${ev.kind}: ${ev.error.message}`;
    }

    timeline.push({
      eventId: ev.id,
      timestamp: ev.timestamp,
      kind: ev.kind,
      author: ev.author,
      summary,
      ...(toolCalls.length > 0 ? { toolNames: toolCalls } : {}),
      ...(ev.usage ? { usage: ev.usage } : {}),
    });
  }

  return {
    invocationIds: [...invocationIds],
    eventCount: events.length,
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
