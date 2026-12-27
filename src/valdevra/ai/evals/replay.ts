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
  const captureEvents = options.captureEvents ?? true;
  let recordingId = options.recordingId ?? `rec_${globalThis.crypto.randomUUID()}`;
  let appName = 'valdevra-ai';
  let agentName = 'unknown';
  let finalText = '';
  let usage = emptyAiUsage();
  const modelTurns: AiRecordedModelTurn[] = [];
  const toolCalls: AiRecordedToolCall[] = [];
  const events: AiEvent[] = [];
  const pendingMessageCounts = new Map<string, number>();

  const plugin = defineAiPlugin({
    id: options.id ?? 'valdevra:ai-recorder',
    name: 'Valdevra AI Recording Plugin',
    version: '1.0.0',
    priority: 150,

    onRunStart(ctx) {
      appName = ctx.appName;
      agentName = ctx.agentName;
    },

    beforeModel(ctx, request) {
      pendingMessageCounts.set(ctx.invocationId, request.messages.length);
    },

    afterModel(ctx, response) {
      const msgCount = pendingMessageCounts.get(ctx.invocationId) ?? 0;
      pendingMessageCounts.delete(ctx.invocationId);
      modelTurns.push({
        index: modelTurns.length,
        agentName: ctx.agentName,
        model: response.model,
        messageCount: msgCount,
        response: structuredClone(response),
      });
      usage = mergeAiUsage(usage, response.usage);
      const txt = extractTextFromParts(response.message.parts);
      if (txt) finalText = txt;
    },

    afterTool(tool, args, result, ctx) {
      toolCalls.push({
        index: toolCalls.length,
        agentName: ctx.agentName,
        toolName: tool.name,
        args: structuredClone(args),
        result: structuredClone(result),
      });
      return result;
    },

    onEvent(_ctx, event) {
      if (captureEvents && !event.partial) {
        events.push(structuredClone(event));
      }
      if (event.kind === 'model_response') {
        const txt = extractEventText(event);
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
        modelTurns: structuredClone(modelTurns),
        toolCalls: structuredClone(toolCalls),
        events: structuredClone(events),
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
  let turnIndex = 0;

  async function nextTurn(request: AiModelRequest): Promise<AiModelResponse> {
    if (request.signal?.aborted) {
      throw new ValdevraAiError('CANCELLED', 'Replay model aborted');
    }
    if (recording.modelTurns.length === 0) {
      throw new ValdevraAiError('MODEL_ERROR', 'Recording contains zero model turns to replay');
    }
    if (turnIndex >= recording.modelTurns.length) {
      if (options.loopOnExhausted) {
        turnIndex = 0;
      } else {
        throw new ValdevraAiError(
          'MODEL_ERROR',
          `Replay exhausted: requested turn ${turnIndex + 1} of ${recording.modelTurns.length}`
        );
      }
    }

    const recorded = recording.modelTurns[turnIndex++];
    if (options.strictMessageCount && request.messages.length !== recorded.messageCount) {
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `Replay divergence at turn ${recorded.index}: expected ${recorded.messageCount} messages, got ${request.messages.length}`
      );
    }

    return structuredClone(recorded.response);
  }

  return {
    id: options.id ?? recording.modelTurns[0]?.model ?? 'valdevra-replay',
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
      const chunkSize =
        typeof options.streamChunkSize === 'number' && Number.isFinite(options.streamChunkSize)
          ? Math.max(1, Math.floor(options.streamChunkSize))
          : 16;
      const parts = Array.isArray(res.message?.parts) ? res.message.parts : [];
      for (const part of parts) {
        if (part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string' && part.text.length > 0) {
          for (let i = 0; i < part.text.length; i += chunkSize) {
            if (request.signal?.aborted) {
              throw new ValdevraAiError('CANCELLED', 'Replay model aborted');
            }
            yield {
              model: res.model,
              provider: 'replay',
              deltaText: part.text.slice(i, i + chunkSize),
            };
          }
        }
      }
      yield {
        model: res.model,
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
  const baseTools = new Set(baseline.toolTrajectory);
  const candTools = new Set(candidate.toolTrajectory);
  const addedTools = [...candTools].filter((t) => !baseTools.has(t));
  const removedTools = [...baseTools].filter((t) => !candTools.has(t));
  const toolTrajectoryEqual =
    baseline.toolTrajectory.length === candidate.toolTrajectory.length &&
    baseline.toolTrajectory.every((t, idx) => t === candidate.toolTrajectory[idx]);

  return {
    finalTextEqual: baseline.finalText.trim() === candidate.finalText.trim(),
    baselineFinalText: baseline.finalText,
    candidateFinalText: candidate.finalText,
    toolTrajectoryEqual,
    addedTools,
    removedTools,
    tokenDelta: candidate.usage.totalTokens - baseline.usage.totalTokens,
    costDeltaUsd: Number(
      ((candidate.usage.estimatedCostUsd ?? 0) - (baseline.usage.estimatedCostUsd ?? 0)).toFixed(8)
    ),
  };
}
