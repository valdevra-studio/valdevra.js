import {
  extractTextFromParts,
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

export function createAiEvent(input: CreateAiEventInput): AiEvent {
  return {
    id: input.id ?? nextEventId(),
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
    actions: input.actions ? { ...input.actions } : {},
    ...(input.error !== undefined ? { error: { ...input.error } } : {}),
    ...(input.metadata !== undefined ? { metadata: { ...input.metadata } } : {}),
  };
}

export function isFinalResponseEvent(event: AiEvent): boolean {
  if (event.partial) return false;
  if (event.kind === 'run_completed') return true;
  if (event.kind !== 'model_response') return false;
  if (event.actions.transferToAgent || event.actions.approvalRequest) return false;
  const parts = event.content?.parts;
  const hasToolCalls =
    Array.isArray(parts) && parts.some((p) => Boolean(p && typeof p === 'object' && p.type === 'toolCall'));
  if (hasToolCalls && !event.actions.skipSummarization) return false;
  return event.turnComplete !== false;
}

export function extractEventText(event: AiEvent): string {
  if (typeof event.deltaText === 'string' && event.deltaText.length > 0) {
    return event.deltaText;
  }
  if (!event.content) return '';
  return extractTextFromParts(event.content.parts);
}

export function mergeEventActions(
  base: AiEventActions,
  incoming: AiEventActions | undefined
): AiEventActions {
  if (!incoming) return { ...base };
  return {
    ...base,
    ...incoming,
    ...(base.stateDelta || incoming.stateDelta
      ? { stateDelta: { ...(base.stateDelta ?? {}), ...(incoming.stateDelta ?? {}) } }
      : {}),
    ...(base.artifactDelta || incoming.artifactDelta
      ? {
          artifactDelta: {
            ...(base.artifactDelta ?? {}),
            ...(incoming.artifactDelta ?? {}),
          },
        }
      : {}),
  };
}
