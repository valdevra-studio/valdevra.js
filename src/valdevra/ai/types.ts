import { formatErrorMessage, isPlainObject, sanitizeFiniteNumber, sanitizeShallowRecord } from '../runtimeInternals.ts';

export type AiMessageRole = 'system' | 'developer' | 'user' | 'assistant' | 'tool';

export type AiPart =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string; redacted?: boolean }
  | { type: 'inlineData'; mimeType: string; dataBase64: string; name?: string }
  | { type: 'fileData'; mimeType: string; fileUri: string; name?: string }
  | {
      type: 'toolCall';
      callId: string;
      name: string;
      args: Record<string, unknown>;
    }
  | {
      type: 'toolResult';
      callId: string;
      name: string;
      output: unknown;
      isError?: boolean;
    }
  | {
      type: 'artifactRef';
      key: string;
      version?: number;
      mimeType?: string;
    };

export interface AiMessage {
  role: AiMessageRole;
  parts: AiPart[];
  name?: string;
  author?: string;
  metadata?: Record<string, unknown>;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedInputTokens?: number;
  reasoningTokens?: number;
  estimatedCostUsd?: number;
}

export type AiFinishReason =
  | 'stop'
  | 'tool_calls'
  | 'length'
  | 'content_filter'
  | 'cancelled'
  | 'error'
  | 'unknown';

export type AiErrorCode =
  | 'INVALID_CONFIG'
  | 'MODEL_NOT_FOUND'
  | 'MODEL_ERROR'
  | 'MODEL_CAPABILITY_UNSUPPORTED'
  | 'TOOL_NOT_FOUND'
  | 'TOOL_VALIDATION_ERROR'
  | 'TOOL_EXECUTION_ERROR'
  | 'TOOL_PERMISSION_DENIED'
  | 'AGENT_NOT_FOUND'
  | 'AGENT_ERROR'
  | 'BUDGET_EXCEEDED'
  | 'GUARDRAIL_BLOCKED'
  | 'CANCELLED'
  | 'TIMEOUT'
  | 'APPROVAL_REQUIRED';

export class ValdevraAiError extends Error {
  readonly code: AiErrorCode;
  readonly causeDetail?: unknown;
  readonly retryable: boolean;

  constructor(
    code: AiErrorCode,
    message: string,
    options: { cause?: unknown; retryable?: boolean } = {}
  ) {
    super(message);
    this.name = 'ValdevraAiError';
    this.code = code;
    this.causeDetail = options.cause;
    this.retryable = options.retryable ?? false;
  }
}

export function createTextMessage(
  role: AiMessageRole,
  text: string,
  extra: Omit<AiMessage, 'role' | 'parts'> = {}
): AiMessage {
  const safeExtra = sanitizeShallowRecord(extra) as Partial<AiMessage>;
  delete safeExtra.role;
  delete safeExtra.parts;
  return {
    ...safeExtra,
    ...(safeExtra.metadata !== undefined
      ? { metadata: sanitizeShallowRecord(safeExtra.metadata) }
      : {}),
    role,
    parts: [{ type: 'text', text: typeof text === 'string' ? text : '' }],
  };
}

export function extractTextFromParts(parts: readonly AiPart[]): string {
  if (!Array.isArray(parts)) return '';
  const chunks: string[] = [];
  for (const part of parts) {
    if (part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string' && part.text.length > 0) {
      chunks.push(part.text);
    }
  }
  return chunks.join('');
}

export function emptyAiUsage(): AiUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    cachedInputTokens: 0,
    reasoningTokens: 0,
    estimatedCostUsd: 0,
  };
}

export function mergeAiUsage(a: AiUsage, b: Partial<AiUsage> | undefined): AiUsage {
  const base = isPlainObject(a) ? a : emptyAiUsage();
  const baseIn = sanitizeFiniteNumber(base.inputTokens, 0, 0);
  const baseOut = sanitizeFiniteNumber(base.outputTokens, 0, 0);
  const baseTotal = sanitizeFiniteNumber(base.totalTokens, baseIn + baseOut, 0);
  const baseCached = sanitizeFiniteNumber(base.cachedInputTokens, 0, 0);
  const baseReasoning = sanitizeFiniteNumber(base.reasoningTokens, 0, 0);
  const baseCost = sanitizeFiniteNumber(base.estimatedCostUsd, 0, 0);
  if (!isPlainObject(b)) {
    return {
      inputTokens: baseIn,
      outputTokens: baseOut,
      totalTokens: baseTotal,
      cachedInputTokens: baseCached,
      reasoningTokens: baseReasoning,
      estimatedCostUsd: Number(baseCost.toFixed(8)) || 0,
    };
  }
  const addIn = sanitizeFiniteNumber(b.inputTokens, 0, 0);
  const addOut = sanitizeFiniteNumber(b.outputTokens, 0, 0);
  const inputTokens = baseIn + addIn;
  const outputTokens = baseOut + addOut;
  const totalTokens =
    b.totalTokens !== undefined
      ? baseTotal + sanitizeFiniteNumber(b.totalTokens, 0, 0)
      : inputTokens + outputTokens;
  const cachedInputTokens = baseCached + sanitizeFiniteNumber(b.cachedInputTokens, 0, 0);
  const reasoningTokens = baseReasoning + sanitizeFiniteNumber(b.reasoningTokens, 0, 0);
  const estimatedCostUsd = Number(
    (baseCost + sanitizeFiniteNumber(b.estimatedCostUsd, 0, 0)).toFixed(8)
  ) || 0;
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    cachedInputTokens,
    reasoningTokens,
    estimatedCostUsd,
  };
}

export function formatAiErrorMessage(error: unknown): string {
  return formatErrorMessage(error);
}
