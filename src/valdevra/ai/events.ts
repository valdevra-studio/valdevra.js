import { isPlainObject, setSafeOwn } from '../runtimeInternals.ts';
import {
  extractTextFromParts,
  ValdevraAiError,
  type AiFinishReason,
  type AiMessage,
  type AiUsage,
} from './types.ts';

export type AiEventKind =
  | 'run_started'
  | 'user_message'
  | 'model_delta'
  | 'model_response'
  | 'tool_call'
  | 'tool_result'
  | 'state_delta'
  | 'artifact_delta'
  | 'transfer'
  | 'approval_required'
  | 'guardrail'
  | 'warning'
  | 'error'
  | 'run_completed';

export interface AiApprovalRequest {
  requestId: string;
  toolName: string;
  callId: string;
  args: Record<string, unknown>;
  reason?: string;
}

export interface AiEventActions {
  stateDelta?: Record<string, unknown>;
  artifactDelta?: Record<string, number>;
  transferToAgent?: string;
  escalate?: boolean;
  skipSummarization?: boolean;
  approvalRequest?: AiApprovalRequest;
}

export interface AiEvent {
  id: string;
  invocationId: string;
  sessionId?: string;
  author: string;
  kind: AiEventKind;
  timestamp: string;
  partial?: boolean;
  turnComplete?: boolean;
  content?: AiMessage;
  deltaText?: string;
  finishReason?: AiFinishReason;
  usage?: AiUsage;
  actions: AiEventActions;
  error?: {
    code: string;
    message: string;
  };
  metadata?: Record<string, unknown>;
}

export interface CreateAiEventInput {
  id?: string;
  invocationId: string;
  sessionId?: string;
  author: string;
  kind: AiEventKind;
  partial?: boolean;
  turnComplete?: boolean;
  content?: AiMessage;
  deltaText?: string;
  finishReason?: AiFinishReason;
  usage?: AiUsage;
  actions?: AiEventActions;
  error?: { code: string; message: string };
  metadata?: Record<string, unknown>;
}

let eventCounter = 0;

function nextEventId(): string {
  eventCounter += 1;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `evt_${globalThis.crypto.randomUUID()}`;
  }
  return `evt_${Date.now().toString(36)}_${eventCounter.toString(36)}`;
}

function copySafeRecord<T>(source: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(source)) {
    setSafeOwn(out, k, v);
  }
  return out;
}

function mergeSafeRecords<T>(
  base: Record<string, T> | undefined,
  incoming: Record<string, T> | undefined
): Record<string, T> {
  const out: Record<string, T> = {};
  if (isPlainObject(base)) {
    for (const [k, v] of Object.entries(base)) {
      setSafeOwn(out, k, v);
    }
  }
  if (isPlainObject(incoming)) {
    for (const [k, v] of Object.entries(incoming)) {
      setSafeOwn(out, k, v);
    }
  }
  return out;
}

export function createAiEvent(input: CreateAiEventInput): AiEvent {
  if (!isPlainObject(input)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createAiEvent input must be a plain object');
  }
  if (typeof input.invocationId !== 'string' || !input.invocationId.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createAiEvent requires a non-empty invocationId');
  }
  if (typeof input.author !== 'string' || !input.author.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createAiEvent requires a non-empty author');
  }
  if (typeof input.kind !== 'string' || !input.kind.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createAiEvent requires a non-empty kind');
  }
  if (input.actions !== undefined && !isPlainObject(input.actions)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createAiEvent actions must be a plain object');
  }
  if (input.error !== undefined && !isPlainObject(input.error)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createAiEvent error must be a plain object');
  }
  if (input.metadata !== undefined && !isPlainObject(input.metadata)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createAiEvent metadata must be a plain object');
  }
  return {
    id: typeof input.id === 'string' && input.id.trim() ? input.id : nextEventId(),
    invocationId: input.invocationId,
    ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
    author: input.author,
    kind: input.kind,
    timestamp: new Date().toISOString(),
    ...(input.partial !== undefined ? { partial: input.partial } : {}),
    ...(input.turnComplete !== undefined ? { turnComplete: input.turnComplete } : {}),
    ...(input.content !== undefined ? { content: input.content } : {}),
    ...(input.deltaText !== undefined ? { deltaText: input.deltaText } : {}),
    ...(input.finishReason !== undefined ? { finishReason: input.finishReason } : {}),
    ...(input.usage !== undefined ? { usage: input.usage } : {}),
    actions: input.actions ? copySafeRecord(input.actions) : {},
    ...(input.error !== undefined ? { error: { ...input.error } } : {}),
    ...(input.metadata !== undefined ? { metadata: copySafeRecord(input.metadata) } : {}),
  };
}

export function isFinalResponseEvent(event: AiEvent): boolean {
  if (!isPlainObject(event)) return false;
  if (event.partial) return false;
  if (event.kind === 'run_completed') return true;
  if (event.kind !== 'model_response') return false;
  const actions = isPlainObject(event.actions) ? event.actions : undefined;
  if (actions?.transferToAgent || actions?.approvalRequest) return false;
  const parts = isPlainObject(event.content) ? event.content.parts : undefined;
  const hasToolCalls =
    Array.isArray(parts) && parts.some((p) => Boolean(p && typeof p === 'object' && p.type === 'toolCall'));
  if (hasToolCalls && !actions?.skipSummarization) return false;
  return event.turnComplete !== false;
}

export function extractEventText(event: AiEvent): string {
  if (!isPlainObject(event)) return '';
  if (typeof event.deltaText === 'string' && event.deltaText.length > 0) {
    return event.deltaText;
  }
  if (!isPlainObject(event.content)) return '';
  return extractTextFromParts(event.content.parts);
}

export function mergeEventActions(
  base: AiEventActions,
  incoming: AiEventActions | undefined
): AiEventActions {
  const safeBase: AiEventActions = isPlainObject(base)
    ? (copySafeRecord(base as unknown as Record<string, unknown>) as AiEventActions)
    : {};
  if (!isPlainObject(incoming)) return safeBase;
  const safeIncoming: AiEventActions = copySafeRecord(
    incoming as unknown as Record<string, unknown>
  ) as AiEventActions;
  const baseState = isPlainObject(safeBase.stateDelta) ? safeBase.stateDelta : undefined;
  const incState = isPlainObject(safeIncoming.stateDelta) ? safeIncoming.stateDelta : undefined;
  const baseArtifact = isPlainObject(safeBase.artifactDelta)
    ? safeBase.artifactDelta
    : undefined;
  const incArtifact = isPlainObject(safeIncoming.artifactDelta)
    ? safeIncoming.artifactDelta
    : undefined;
  return {
    ...safeBase,
    ...safeIncoming,
    ...(baseState || incState ? { stateDelta: mergeSafeRecords(baseState, incState) } : {}),
    ...(baseArtifact || incArtifact
      ? { artifactDelta: mergeSafeRecords(baseArtifact, incArtifact) }
      : {}),
  };
}
