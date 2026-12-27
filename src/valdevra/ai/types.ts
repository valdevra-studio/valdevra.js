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
  return {
    role,
    parts: [{ type: 'text', text }],
    ...extra,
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
  if (!b) return { ...a };
  const inputTokens = a.inputTokens + (b.inputTokens ?? 0);
  const outputTokens = a.outputTokens + (b.outputTokens ?? 0);
  const totalTokens =
    b.totalTokens !== undefined ? a.totalTokens + b.totalTokens : inputTokens + outputTokens;
  const cachedInputTokens = (a.cachedInputTokens ?? 0) + (b.cachedInputTokens ?? 0);
  const reasoningTokens = (a.reasoningTokens ?? 0) + (b.reasoningTokens ?? 0);
  const estimatedCostUsd = Number(
    ((a.estimatedCostUsd ?? 0) + (b.estimatedCostUsd ?? 0)).toFixed(8)
  );
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    cachedInputTokens,
    reasoningTokens,
    estimatedCostUsd,
  };
}
