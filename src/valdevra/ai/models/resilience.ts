import { adaptSchema } from '../../adapters.ts';
import {
  CONTROL_CHAR_RE,
  HTTP_HEADER_TOKEN_RE,
  HTTP_HIER_RE,
  UNSAFE_KEYS,
} from '../../htmlInternals.ts';
import {
  bindAbortSignal,
  isContentLengthExceeded,
  isPlainObject,
  sanitizeSafeTimeoutMs,
  setOwn,
  utf8,
  utf8Dec,
} from '../../runtimeInternals.ts';
import type { Schema } from '../../validator.ts';
import {
  extractToolJsonSchema,
  type AiToolSchemaInput,
} from '../tools.ts';
import type {
  AiModelAdapter,
  AiModelRequest,
  AiModelResponse,
  AiModelStreamChunk,
} from '../models.ts';
import {
  ValdevraAiError,
  extractTextFromParts,
  formatAiErrorMessage,
  type AiUsage,
} from '../types.ts';
import { sanitizeModelJson } from './sse.ts';

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

export type ApiKeySource =
  | string
  | (() => string | Promise<string | null | undefined> | null | undefined);

export function toFiniteTokenCount(val: unknown): number {
  const n =
    typeof val === 'number'
      ? val
      : typeof val === 'string' && val.trim() !== ''
        ? Number(val)
        : 0;
  if (!Number.isFinite(n) || n <= 0) return 0;
  const floored = Math.floor(n);
  return Number.isSafeInteger(floored) ? floored : 0;
}

export async function resolveApiKey(
  source: ApiKeySource | undefined,
  providerName: string,
  required = true
): Promise<string> {
  const raw = typeof source === 'function' ? await source() : source;
  if (typeof raw === 'string' && CONTROL_CHAR_RE.test(raw)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `API key for AI model provider "${providerName}" contains illegal control characters`
    );
  }
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (required && !trimmed) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Missing API key for AI model provider "${providerName}"`
    );
  }
  return trimmed;
}

export function normalizeModelBaseUrl(
  rawUrl: string | undefined,
  defaultUrl: string,
  providerName: string
): string {
  const input = rawUrl ?? defaultUrl;
  if (typeof input !== 'string' || CONTROL_CHAR_RE.test(input)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Base URL for AI model provider "${providerName}" contains illegal control characters`
    );
  }
  const trimmed = input.trim();
  if (!HTTP_HIER_RE.test(trimmed)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Base URL for AI model provider "${providerName}" must use http:// or https://`
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Base URL for AI model provider "${providerName}" is not a valid URL`
    );
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Base URL for AI model provider "${providerName}" must use http:// or https://`
    );
  }
  if (parsed.username || parsed.password) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Base URL for AI model provider "${providerName}" must not contain embedded credentials`
    );
  }
  return trimmed.replace(/\/+$/, '');
}

export function sanitizeModelHeaders(
  base: Record<string, string>,
  extra?: Record<string, string>,
  providerName = 'model'
): Record<string, string> {
  const out: Record<string, string> = {};
  const apply = (source: Record<string, string> | undefined, isExtra: boolean) => {
    if (!isPlainObject(source)) return;
    for (const [rawKey, rawVal] of Object.entries(source)) {
      if (CONTROL_CHAR_RE.test(rawKey)) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `HTTP header name for AI model provider "${providerName}" contains illegal control characters`
        );
      }
      const lower = rawKey.trim().toLowerCase();
      if (!lower || UNSAFE_KEYS.has(lower) || (isExtra && lower === 'host')) continue;
      if (!HTTP_HEADER_TOKEN_RE.test(lower)) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Invalid HTTP header name "${lower}" for AI model provider "${providerName}"`
        );
      }
      if (typeof rawVal !== 'string' || CONTROL_CHAR_RE.test(rawVal)) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `HTTP header "${lower}" for AI model provider "${providerName}" contains illegal control characters`
        );
      }
      setOwn(out, lower, rawVal);
    }
  };
  apply(base, false);
  apply(extra, true);
  return out;
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

export async function assertNotModelRedirect(res: Response, providerName: string): Promise<void> {
  if (!res || typeof res !== 'object') return;
  if (res.status >= 300 && res.status < 400) {
    try {
      await res.body?.cancel();
    } catch {
      // Best-effort cancellation
    }
    throw new ValdevraAiError(
      'MODEL_ERROR',
      `${providerName} unexpected redirect (${res.status}); redirects are disabled to protect credentials`,
      { retryable: false }
    );
  }
}

export function serializeModelRequestBody(payload: unknown, providerName: string): string {
  try {
    const serialized = JSON.stringify(payload);
    if (typeof serialized !== 'string') {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `${providerName} request payload did not serialize to JSON`,
        { retryable: false }
      );
    }
    return serialized;
  } catch (err) {
    if (err instanceof ValdevraAiError) throw err;
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `${providerName} request payload could not be serialized to JSON: ${formatAiErrorMessage(err)}`,
      { retryable: false, cause: err }
    );
  }
}

export function serializeModelToolPayload(
  value: unknown,
  providerName: string,
  label: string
): string {
  try {
    const serialized = JSON.stringify(value ?? null);
    if (typeof serialized !== 'string') {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `${providerName} ${label} did not serialize to JSON`,
        { retryable: false }
      );
    }
    return serialized;
  } catch (err) {
    if (err instanceof ValdevraAiError) throw err;
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `${providerName} ${label} could not be serialized to JSON: ${formatAiErrorMessage(err)}`,
      { retryable: false, cause: err }
    );
  }
}

export function stringifySafeModelArgs(args: unknown): string {
  try {
    const serialized = JSON.stringify(args ?? {});
    return typeof serialized === 'string' ? serialized : '{}';
  } catch {
    return '{}';
  }
}

const MAX_ERROR_BODY_READ_BYTES = 65_536;

export async function readHttpErrorDetail(res: Response): Promise<string> {
  try {
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (total < MAX_ERROR_BODY_READ_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          const remaining = MAX_ERROR_BODY_READ_BYTES - total;
          const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(slice);
          total += slice.byteLength;
          if (value.byteLength >= remaining) {
            try {
              await reader.cancel();
            } catch {
              // Ignore cancel errors
            }
            break;
          }
        }
      } finally {
        reader.releaseLock?.();
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      const text = utf8Dec.decode(merged);
      return text.length > 500 ? `${text.slice(0, 500)}...` : text;
    }
    const text = typeof res.text === 'function' ? await res.text() : '';
    return text.length > 500 ? `${text.slice(0, 500)}...` : text;
  } catch {
    return res?.statusText || `HTTP ${res?.status ?? 'unknown'}`;
  }
}

const MAX_MODEL_JSON_BYTES = 16 * 1024 * 1024;

export async function readSafeModelJson<T = Record<string, unknown>>(
  res: Response,
  providerName: string,
  maxBytes = MAX_MODEL_JSON_BYTES
): Promise<T> {
  if (!res || typeof res !== 'object') {
    throw new ValdevraAiError('MODEL_ERROR', `${providerName} response must be a valid Response object`, {
      retryable: false,
    });
  }
  const safeMax =
    typeof maxBytes === 'number' && Number.isFinite(maxBytes) && maxBytes >= 1
      ? Math.floor(maxBytes)
      : MAX_MODEL_JSON_BYTES;
  if (isContentLengthExceeded(typeof res.headers?.get === 'function' ? res.headers.get('content-length') : null, safeMax)) {
    await res.body?.cancel?.().catch(() => {});
    throw new ValdevraAiError(
      'MODEL_ERROR',
      `${providerName} JSON response exceeded maximum size (${safeMax} bytes)`,
      { retryable: false }
    );
  }
  let text: string;
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > safeMax) {
            await reader.cancel().catch(() => {});
            throw new ValdevraAiError(
              'MODEL_ERROR',
              `${providerName} JSON response exceeded maximum size (${safeMax} bytes)`,
              { retryable: false }
            );
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock?.();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    text = utf8Dec.decode(merged);
  } else if (typeof res.text === 'function') {
    text = await res.text();
    if (utf8.encode(text).byteLength > safeMax) {
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `${providerName} JSON response exceeded maximum size (${safeMax} bytes)`,
        { retryable: false }
      );
    }
  } else if (typeof res.json === 'function') {
    const jsonVal = await res.json();
    try {
      const serialized = JSON.stringify(jsonVal);
      if (typeof serialized !== 'string') {
        throw new ValdevraAiError(
          'MODEL_ERROR',
          `${providerName} JSON response did not serialize to valid JSON`,
          { retryable: false }
        );
      }
      text = serialized;
    } catch (err) {
      if (err instanceof ValdevraAiError) throw err;
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `Malformed ${providerName} JSON response: ${formatAiErrorMessage(err)}`,
        { retryable: false, cause: err }
      );
    }
    if (utf8.encode(text).byteLength > safeMax) {
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `${providerName} JSON response exceeded maximum size (${safeMax} bytes)`,
        { retryable: false }
      );
    }
  } else {
    throw new ValdevraAiError('MODEL_ERROR', `${providerName} response is not readable`, {
      retryable: false,
    });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (err) {
    throw new ValdevraAiError(
      'MODEL_ERROR',
      `Malformed ${providerName} JSON response: ${formatAiErrorMessage(err)}`,
      { retryable: false, cause: err }
    );
  }
  if (!isPlainObject(parsed)) {
    throw new ValdevraAiError(
      'MODEL_ERROR',
      `${providerName} JSON response must be a non-null object`,
      { retryable: false }
    );
  }
  return sanitizeModelJson(parsed) as T;
}

export interface RetryPolicyOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitter?: boolean;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
  onUsage?: (usage: AiUsage, response: AiModelResponse) => void;
}

function normalizeNonNegativeResilienceInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(0, Math.floor(fallback));
  }
  return Math.max(0, Math.floor(value));
}

function normalizePositiveResilienceInt(
  value: number | undefined,
  fallback: number,
  min = 1
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(min, Math.floor(fallback));
  }
  const normalized = Math.floor(value);
  return normalized >= min ? normalized : Math.max(min, Math.floor(fallback));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve();
  const safeMs = sanitizeSafeTimeoutMs(ms, 1, 1);
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unbindAbort: (() => void) | undefined;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      unbindAbort?.();
      unbindAbort = undefined;
      reject(new ValdevraAiError('CANCELLED', 'Retry wait cancelled'));
    };
    unbindAbort = bindAbortSignal(signal, onAbort);
    if (settled) return;
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unbindAbort?.();
      unbindAbort = undefined;
      resolve();
    }, safeMs);
  });
}

export function isRetryableAiError(err: unknown): boolean {
  if (err instanceof ValdevraAiError) {
    return err.retryable;
  }
  if (err instanceof TypeError) {
    // Network fetch failure
    return true;
  }
  return false;
}

export function wrapResilientModel(
  adapter: AiModelAdapter,
  options: RetryPolicyOptions = {}
): AiModelAdapter {
  if (!isPlainObject(adapter) || typeof adapter.generate !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'wrapResilientModel requires a valid AiModelAdapter');
  }
  const safeOptions: RetryPolicyOptions = isPlainObject(options) ? options : {};
  const maxRetries = normalizeNonNegativeResilienceInt(safeOptions.maxRetries, 2);
  const baseDelayMs = normalizePositiveResilienceInt(safeOptions.baseDelayMs, 150, 1);
  const maxDelayMs = Math.max(
    baseDelayMs,
    normalizePositiveResilienceInt(safeOptions.maxDelayMs, 5_000, baseDelayMs)
  );
  const useJitter = safeOptions.jitter === true;
  const onRetry = typeof safeOptions.onRetry === 'function' ? safeOptions.onRetry : undefined;
  const onUsage = typeof safeOptions.onUsage === 'function' ? safeOptions.onUsage : undefined;

  async function executeWithRetry<T>(
    fn: () => Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (signal?.aborted) {
        throw new ValdevraAiError('CANCELLED', `Request aborted for model "${adapter.id}"`);
      }
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        if (signal?.aborted) {
          throw new ValdevraAiError('CANCELLED', `Request aborted for model "${adapter.id}"`);
        }
        if (attempt >= maxRetries || !isRetryableAiError(err)) {
          throw err;
        }
        const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
        const delayMs = useJitter ? Math.round(exp * (0.5 + Math.random() * 0.5)) : exp;
        onRetry?.({ attempt: attempt + 1, delayMs, error: err });
        await sleep(delayMs, signal);
      }
    }
    throw lastError;
  }

  return {
    id: adapter.id,
    provider: adapter.provider,
    capabilities: isPlainObject(adapter.capabilities)
      ? ({ ...adapter.capabilities } as AiModelAdapter['capabilities'])
      : ({} as AiModelAdapter['capabilities']),
    pricing: isPlainObject(adapter.pricing)
      ? ({ ...adapter.pricing } as AiModelAdapter['pricing'])
      : undefined,

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
      const safeReq = isPlainObject(request) ? request : ({} as AiModelRequest);
      const response = await executeWithRetry(
        () => adapter.generate(safeReq),
        safeReq.signal
      );
      if (isPlainObject(response)) {
        onUsage?.(response.usage, response);
      }
      return response;
    },

    generateStream:
      typeof adapter.generateStream === 'function'
        ? async function* (request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
            const safeReq = isPlainObject(request) ? request : ({} as AiModelRequest);
            let emittedAny = false;
            let lastError: unknown;
            for (let attempt = 0; attempt <= maxRetries; attempt++) {
              if (safeReq.signal?.aborted) {
                throw new ValdevraAiError('CANCELLED', `Stream aborted for model "${adapter.id}"`);
              }
              try {
                for await (const chunk of adapter.generateStream!(safeReq)) {
                  emittedAny = true;
                  if (isPlainObject(chunk) && isPlainObject(chunk.finalResponse)) {
                    onUsage?.(chunk.finalResponse.usage, chunk.finalResponse);
                  }
                  yield chunk;
                }
                return;
              } catch (err) {
                lastError = err;
                if (safeReq.signal?.aborted) {
                  throw new ValdevraAiError('CANCELLED', `Stream aborted for model "${adapter.id}"`);
                }
                // Never silently retry a stream once chunks were already emitted to the consumer
                if (emittedAny || attempt >= maxRetries || !isRetryableAiError(err)) {
                  throw err;
                }
                const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
                const delayMs = useJitter ? Math.round(exp * (0.5 + Math.random() * 0.5)) : exp;
                onRetry?.({ attempt: attempt + 1, delayMs, error: err });
                await sleep(delayMs, safeReq.signal);
              }
            }
            throw lastError;
          }
        : undefined,
  };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

export async function generateStructuredObject<T>(options: {
  model: AiModelAdapter;
  request: Omit<AiModelRequest, 'model'> & { model?: string };
  schema: AiToolSchemaInput<T>;
  schemaName?: string;
  strict?: boolean;
  maxRepairAttempts?: number;
}): Promise<{ data: T; response: AiModelResponse }> {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'generateStructuredObject options must be a plain object');
  }
  if (!isPlainObject(options.model) || typeof options.model.generate !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'generateStructuredObject requires a valid model');
  }
  if (!isPlainObject(options.request) || !Array.isArray(options.request.messages)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'generateStructuredObject requires request.messages array');
  }
  const jsonSchema = extractToolJsonSchema(options.schema as AiToolSchemaInput<unknown>);
  const validator = adaptSchema(options.schema as Schema<T>);
  const maxRepairAttempts = normalizeNonNegativeResilienceInt(options.maxRepairAttempts, 1);
  const schemaName =
    typeof options.schemaName === 'string' && options.schemaName
      ? options.schemaName
      : 'structured_output';

  let messages = [...options.request.messages];
  let lastErrorMsg = '';
  const baseConfig = isPlainObject(options.request.config) ? options.request.config : {};

  for (let attempt = 0; attempt <= maxRepairAttempts; attempt++) {
    if (options.request.signal?.aborted) {
      throw new ValdevraAiError('CANCELLED', `Structured output request aborted for model "${options.model.id}"`);
    }
    const req: AiModelRequest = {
      ...options.request,
      model: options.request.model ?? options.model.id,
      messages,
      config: {
        ...baseConfig,
        responseFormat: options.model.capabilities?.structuredOutput
          ? {
              type: 'json_schema',
              name: schemaName,
              schema: jsonSchema,
              strict: options.strict ?? true,
            }
          : { type: 'json_object' },
      },
    };

    const response = await options.model.generate(req);
    const rawText = stripJsonCodeFences(extractTextFromParts(response?.message?.parts));

    let parsedJson: unknown;
    try {
      parsedJson = sanitizeModelJson(JSON.parse(rawText));
    } catch (err) {
      lastErrorMsg = `Invalid JSON returned by model: ${formatAiErrorMessage(err)}`;
      if (attempt < maxRepairAttempts) {
        messages = [
          ...messages,
          response.message,
          {
            role: 'user',
            parts: [
              {
                type: 'text',
                text: `Your previous response was not valid JSON (${lastErrorMsg}). Return ONLY valid JSON matching the schema.`,
              },
            ],
          },
        ];
        continue;
      }
      throw new ValdevraAiError('MODEL_ERROR', lastErrorMsg, { cause: err });
    }

    const validation = await validator.safeParseAsync(parsedJson);
    if (validation.success) {
      return { data: validation.data, response };
    }

    lastErrorMsg = Array.isArray(validation.errors)
      ? validation.errors.map((e) => `${e.path || 'root'}: ${e.message}`).join('; ')
      : 'Schema validation failed';
    if (attempt < maxRepairAttempts) {
      messages = [
        ...messages,
        response.message,
        {
          role: 'user',
          parts: [
            {
              type: 'text',
              text: `The JSON failed schema validation (${lastErrorMsg}). Return corrected JSON only.`,
            },
          ],
        },
      ];
    }
  }

  throw new ValdevraAiError(
    'MODEL_ERROR',
    `Structured output validation failed after retries: ${lastErrorMsg}`
  );
}
