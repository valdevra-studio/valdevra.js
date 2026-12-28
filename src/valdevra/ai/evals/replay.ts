import { isPlainObject, sanitizeFiniteInt, sanitizeFiniteNumber, setSafeOwn } from '../../runtimeInternals.ts';
import {
  defineAiPlugin,
  type AiAgentPlugin,
} from '../agents.ts';
import { extractEventText, type AiEvent } from '../events.ts';
import type { AiModelAdapter, AiModelRequest, AiModelResponse, AiModelStreamChunk } from '../models.ts';
import {
  ValdevraAiError,
  emptyAiUsage,
  extractTextFromParts,
  mergeAiUsage,
  type AiUsage,
} from '../types.ts';

function cloneFallback(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'bigint') return value.toString();
    if (typeof value === 'function' || typeof value === 'symbol') return undefined;
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) {
    const out = value.map((item) => cloneFallback(item, seen));
    seen.delete(value);
    return out;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'function' || typeof v === 'symbol') continue;
    setSafeOwn(out, k, cloneFallback(v, seen));
  }
  seen.delete(value);
  return out;
}

function safeClone<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return cloneFallback(value, new WeakSet()) as T;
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

export interface AiRecordedModelTurn {
  readonly index: number;
  readonly agentName: string;
  readonly model: string;
  readonly messageCount: number;
  readonly response: AiModelResponse;
}

export interface AiRecordedToolCall {
  readonly index: number;
  readonly agentName: string;
  readonly toolName: string;
  readonly args: Record<string, unknown>;
  readonly result: unknown;
}

export interface AiTraceRecording {
  readonly id: string;
  readonly recordedAt: string;
  readonly appName: string;
  readonly agentName: string;
  readonly finalText: string;
  readonly toolTrajectory: string[];
  readonly modelTurns: AiRecordedModelTurn[];
  readonly toolCalls: AiRecordedToolCall[];
  readonly events: AiEvent[];
  readonly usage: AiUsage;
}

export interface AiRecordingSession {
  readonly plugin: AiAgentPlugin;
  getRecording(): AiTraceRecording;
  reset(): void;
}

/**
 * Records full model turns, tool executions, events, and token usage so runs can be
 * replayed deterministically offline or diffed across framework/model revisions.
 */
export function createRecordingPlugin(options: {
  id?: string;
  recordingId?: string;
  captureEvents?: boolean;
} = {}): AiRecordingSession {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createRecordingPlugin options must be a plain object'
    );
  }
  const safeOpts = (options ?? {}) as unknown as {
    id?: string;
    recordingId?: string;
    captureEvents?: boolean;
  };
  const captureEvents = safeOpts.captureEvents ?? true;
  let recordingId =
    typeof safeOpts.recordingId === 'string' && safeOpts.recordingId.trim()
      ? safeOpts.recordingId.trim()
      : `rec_${globalThis.crypto.randomUUID()}`;
  const pluginId =
    typeof safeOpts.id === 'string' && safeOpts.id.trim()
      ? safeOpts.id.trim()
      : 'valdevra:ai-recorder';
  let appName = 'valdevra-ai';
  let agentName = 'unknown';
  let finalText = '';
  let usage = emptyAiUsage();
  const modelTurns: AiRecordedModelTurn[] = [];
  const toolCalls: AiRecordedToolCall[] = [];
  const events: AiEvent[] = [];
  const pendingMessageCounts = new Map<string, number>();

  const plugin = defineAiPlugin({
    id: pluginId,
    name: 'Valdevra AI Recording Plugin',
    version: '1.0.0',
    priority: 150,

    onRunStart(ctx) {
      if (!isPlainObject(ctx)) return;
      if (typeof ctx.appName === 'string' && ctx.appName.trim()) appName = ctx.appName;
      if (typeof ctx.agentName === 'string' && ctx.agentName.trim()) agentName = ctx.agentName;
    },

    beforeModel(ctx, request) {
      if (!isPlainObject(ctx) || typeof ctx.invocationId !== 'string') return;
      const msgCount =
        isPlainObject(request) && Array.isArray(request.messages) ? request.messages.length : 0;
      pendingMessageCounts.set(ctx.invocationId, msgCount);
    },

    afterModel(ctx, response) {
      if (!isPlainObject(ctx) || !isPlainObject(response)) return;
      const typedResponse = response as unknown as AiModelResponse;
      const invocationId = typeof ctx.invocationId === 'string' ? ctx.invocationId : '';
      const msgCount = invocationId ? (pendingMessageCounts.get(invocationId) ?? 0) : 0;
      if (invocationId) pendingMessageCounts.delete(invocationId);
      const model = typeof typedResponse.model === 'string' && typedResponse.model ? typedResponse.model : 'unknown';
      const currentAgent = typeof ctx.agentName === 'string' && ctx.agentName ? ctx.agentName : agentName;
      modelTurns.push({
        index: modelTurns.length,
        agentName: currentAgent,
        model,
        messageCount: msgCount,
        response: safeClone(typedResponse),
      });
      const normalized = normalizeUsage(typedResponse.usage);
      if (normalized) usage = mergeAiUsage(usage, normalized);
      if (isPlainObject(typedResponse.message) && Array.isArray(typedResponse.message.parts)) {
        const txt = extractTextFromParts(typedResponse.message.parts);
        if (txt) finalText = txt;
      }
    },

    afterTool(tool, args, result, ctx) {
      const currentAgent =
        isPlainObject(ctx) && typeof ctx.agentName === 'string' && ctx.agentName
          ? ctx.agentName
          : agentName;
      const toolName =
        isPlainObject(tool) && typeof tool.name === 'string' && tool.name ? tool.name : 'unknown';
      const clonedArgs = isPlainObject(args) ? safeClone(args) : {};
      toolCalls.push({
        index: toolCalls.length,
        agentName: currentAgent,
        toolName,
        args: clonedArgs,
        result: safeClone(result),
      });
      return result;
    },

    onEvent(_ctx, event) {
      if (!isPlainObject(event)) return;
      const typedEvent = event as unknown as AiEvent;
      if (captureEvents && !typedEvent.partial) {
        events.push(safeClone(typedEvent));
      }
      if (typedEvent.kind === 'model_response') {
        const txt = extractEventText(typedEvent);
        if (txt) finalText = txt;
      }
    },
  });

  return {
    plugin,
    getRecording(): AiTraceRecording {
      return {
        id: recordingId,
        recordedAt: new Date().toISOString(),
        appName,
        agentName,
        finalText,
        toolTrajectory: toolCalls.map((t) => t.toolName),
        modelTurns: safeClone(modelTurns),
        toolCalls: safeClone(toolCalls),
        events: safeClone(events),
        usage: { ...usage },
      };
    },
    reset() {
      recordingId = `rec_${globalThis.crypto.randomUUID()}`;
      finalText = '';
      usage = emptyAiUsage();
      modelTurns.length = 0;
      toolCalls.length = 0;
      events.length = 0;
      pendingMessageCounts.clear();
    },
  };
}

export interface ReplayModelAdapterOptions {
  id?: string;
  strictMessageCount?: boolean;
  loopOnExhausted?: boolean;
  streamChunkSize?: number;
}

/**
 * Replays recorded model responses deterministically without making network calls.
 */
export function createReplayModelAdapter(
  recording: AiTraceRecording,
  options: ReplayModelAdapterOptions = {}
): AiModelAdapter {
  if (!isPlainObject(recording)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createReplayModelAdapter requires a recording plain object'
    );
  }
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createReplayModelAdapter options must be a plain object'
    );
  }
  const safeRecording = recording as unknown as AiTraceRecording;
  const safeOpts = (options ?? {}) as unknown as ReplayModelAdapterOptions;
  const turns = Array.isArray(safeRecording.modelTurns) ? safeRecording.modelTurns : [];
  let turnIndex = 0;

  async function nextTurn(request: AiModelRequest): Promise<AiModelResponse> {
    if (isPlainObject(request) && request.signal?.aborted) {
      throw new ValdevraAiError('CANCELLED', 'Replay model aborted');
    }
    if (turns.length === 0) {
      throw new ValdevraAiError('MODEL_ERROR', 'Recording contains zero model turns to replay');
    }
    if (turnIndex >= turns.length) {
      if (safeOpts.loopOnExhausted) {
        turnIndex = 0;
      } else {
        throw new ValdevraAiError(
          'MODEL_ERROR',
          `Replay exhausted: requested turn ${turnIndex + 1} of ${turns.length}`
        );
      }
    }

    const recorded = turns[turnIndex++];
    if (!isPlainObject(recorded) || !isPlainObject(recorded.response)) {
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `Replay recording entry at turn ${turnIndex} is malformed`
      );
    }
    const msgCount =
      isPlainObject(request) && Array.isArray(request.messages) ? request.messages.length : 0;
    if (safeOpts.strictMessageCount && msgCount !== recorded.messageCount) {
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `Replay divergence at turn ${recorded.index}: expected ${recorded.messageCount} messages, got ${msgCount}`
      );
    }

    return safeClone(recorded.response) as AiModelResponse;
  }

  const firstTurn = turns[0];
  const defaultId =
    isPlainObject(firstTurn) && typeof firstTurn.model === 'string' && firstTurn.model
      ? firstTurn.model
      : 'valdevra-replay';

  return {
    id: typeof safeOpts.id === 'string' && safeOpts.id.trim() ? safeOpts.id.trim() : defaultId,
    provider: 'replay',
    capabilities: {
      streaming: true,
      toolCalling: true,
      structuredOutput: true,
      vision: true,
    },
    generate: nextTurn,
    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      const res = await nextTurn(request);
      const model = typeof res.model === 'string' && res.model ? res.model : 'replay';
      const chunkSize = sanitizeFiniteInt(safeOpts.streamChunkSize, 16, 1);
      const parts =
        isPlainObject(res.message) && Array.isArray(res.message.parts) ? res.message.parts : [];
      for (const part of parts) {
        if (
          part &&
          typeof part === 'object' &&
          part.type === 'text' &&
          typeof part.text === 'string' &&
          part.text.length > 0
        ) {
          for (let i = 0; i < part.text.length; i += chunkSize) {
            if (isPlainObject(request) && request.signal?.aborted) {
              throw new ValdevraAiError('CANCELLED', 'Replay model aborted');
            }
            yield {
              model,
              provider: 'replay',
              deltaText: part.text.slice(i, i + chunkSize),
            };
          }
        }
      }
      yield {
        model,
        provider: 'replay',
        finalResponse: res,
      };
    },
  };
}

export interface RecordingDiff {
  finalTextEqual: boolean;
  baselineFinalText: string;
  candidateFinalText: string;
  toolTrajectoryEqual: boolean;
  addedTools: string[];
  removedTools: string[];
  tokenDelta: number;
  costDeltaUsd: number;
}

export function diffRecordings(
  baseline: AiTraceRecording,
  candidate: AiTraceRecording
): RecordingDiff {
  if (!isPlainObject(baseline) || !isPlainObject(candidate)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'diffRecordings requires baseline and candidate recording plain objects'
    );
  }
  const baseTrajectory = Array.isArray(baseline.toolTrajectory)
    ? (baseline.toolTrajectory as unknown[]).filter((t): t is string => typeof t === 'string')
    : [];
  const candTrajectory = Array.isArray(candidate.toolTrajectory)
    ? (candidate.toolTrajectory as unknown[]).filter((t): t is string => typeof t === 'string')
    : [];
  const baseTools = new Set<string>(baseTrajectory);
  const candTools = new Set<string>(candTrajectory);
  const addedTools = [...candTools].filter((t) => !baseTools.has(t));
  const removedTools = [...baseTools].filter((t) => !candTools.has(t));
  const toolTrajectoryEqual =
    baseTrajectory.length === candTrajectory.length &&
    baseTrajectory.every((t, idx) => t === candTrajectory[idx]);

  const baseText = typeof baseline.finalText === 'string' ? baseline.finalText : '';
  const candText = typeof candidate.finalText === 'string' ? candidate.finalText : '';
  const baseUsage = normalizeUsage(baseline.usage) ?? emptyAiUsage();
  const candUsage = normalizeUsage(candidate.usage) ?? emptyAiUsage();
  const rawCostDelta = (candUsage.estimatedCostUsd ?? 0) - (baseUsage.estimatedCostUsd ?? 0);
  const costDeltaUsd = Number.isFinite(rawCostDelta) ? Number(rawCostDelta.toFixed(8)) : 0;

  return {
    finalTextEqual: baseText.trim() === candText.trim(),
    baselineFinalText: baseText,
    candidateFinalText: candText,
    toolTrajectoryEqual,
    addedTools,
    removedTools,
    tokenDelta: candUsage.totalTokens - baseUsage.totalTokens,
    costDeltaUsd: costDeltaUsd === 0 ? 0 : costDeltaUsd,
  };
}
