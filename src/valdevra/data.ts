import { adaptSchema, type StandardSchemaV1, type ZodLikeSchema } from './adapters.ts';
import type { ServiceScope } from './di.ts';
import {
  isSafeRedirectTarget,
  type RouteActionResult,
} from './router.ts';
import type { VwfRequestScope } from './runtime.ts';
import {
  batch,
  computed,
  signal,
  type ComputedSignal,
  type Signal,
} from './signals.ts';
import { buildCacheKey, type CacheKeyPart } from './store.ts';
import type { Schema, ValidationIssue } from './validator.ts';

// ---------------------------------------------------------------------------
// Valdevra.js Data Loading, Safe Wire Serialization, Deferred Streaming &
// Server Actions Engine (Browser / Edge / Node portable, 0 external deps)
// ---------------------------------------------------------------------------

export type DataSchema<T> = Schema<T> | StandardSchemaV1<unknown, T> | ZodLikeSchema<T>;

export type DataErrorCode =
  | 'WIRE_ENCODE_ERROR'
  | 'WIRE_DECODE_ERROR'
  | 'LOADER_VALIDATION_ERROR'
  | 'LOADER_EXECUTION_ERROR'
  | 'LOADER_ABORTED'
  | 'ACTION_NOT_FOUND'
  | 'ACTION_VALIDATION_ERROR'
  | 'ACTION_UNAUTHORIZED'
  | 'ACTION_FORBIDDEN'
  | 'ACTION_CSRF_FAILED'
  | 'ACTION_REDIRECT_BLOCKED'
  | 'ACTION_EXECUTION_ERROR'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'STREAM_PROTOCOL_ERROR';

export class ValdevraDataError extends Error {
  public readonly code: DataErrorCode;
  public readonly status: number;
  public readonly issues?: ValidationIssue[];
  public readonly fieldErrors?: Record<string, string>;

  constructor(
    code: DataErrorCode,
    message: string,
    status = 500,
    details?: {
      issues?: ValidationIssue[];
      fieldErrors?: Record<string, string>;
    }
  ) {
    super(message);
    this.name = 'ValdevraDataError';
    this.code = code;
    this.status = status;
    this.issues = details?.issues;
    this.fieldErrors = details?.fieldErrors;
  }
}

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SAFE_TIMER_MS = 2_147_483_647;

function sanitizeFiniteInt(value: unknown, fallback: number, min = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.floor(value))
    : fallback;
}

function sanitizeFiniteNumber(value: unknown, fallback: number, min = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, value)
    : fallback;
}

function sanitizeObjectKeys(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (UNSAFE_OBJECT_KEYS.has(k)) continue;
    Object.defineProperty(out, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

function issuesToFieldErrors(issues: readonly ValidationIssue[]): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path && issue.path.trim() ? issue.path.trim() : '_form';
    if (!UNSAFE_OBJECT_KEYS.has(key) && fieldErrors[key] === undefined) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += alphabet[(triple >> 18) & 63];
    out += alphabet[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? alphabet[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? alphabet[triple & 63] : '=';
  }
  return out;
}

function decodeBase64ToBytes(input: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(input);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  const cleaned = input.replace(/=+$/, '');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Map<string, number>();
  for (let i = 0; i < alphabet.length; i++) lookup.set(alphabet[i], i);
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = lookup.get(cleaned[i]) ?? 0;
    const c1 = lookup.get(cleaned[i + 1]) ?? 0;
    const c2 = i + 2 < cleaned.length ? lookup.get(cleaned[i + 2]) : undefined;
    const c3 = i + 3 < cleaned.length ? lookup.get(cleaned[i + 3]) : undefined;
    const n = (c0 << 18) | (c1 << 12) | ((c2 ?? 0) << 6) | (c3 ?? 0);
    bytes.push((n >> 16) & 0xff);
    if (c2 !== undefined) bytes.push((n >> 8) & 0xff);
    if (c3 !== undefined) bytes.push(n & 0xff);
  }
  return new Uint8Array(bytes);
}

// ---------------------------------------------------------------------------
// 1. Safe Wire Serialization & XSS / Prototype-Pollution-Free Hydration
// ---------------------------------------------------------------------------

export interface WirePayloadEnvelope {
  $vwf: 1;
  pool: unknown[];
}

export interface SerializeWireOptions {
  maxDepth?: number;
  maxNodes?: number;
  strict?: boolean;
}

export interface DeserializeWireOptions {
  maxDepth?: number;
  maxNodes?: number;
}

export function serializeWireData(value: unknown, options: SerializeWireOptions = {}): string {
  const maxDepth = sanitizeFiniteInt(options.maxDepth, 64, 1);
  const maxNodes = sanitizeFiniteInt(options.maxNodes, 50_000, 1);
  const strict = options.strict ?? true;
  const pool: unknown[] = [];
  const seen = new WeakMap<object, number>();

  function reserveSlot(): number {
    if (pool.length >= maxNodes) {
      throw new ValdevraDataError(
        'WIRE_ENCODE_ERROR',
        `Wire payload exceeds maxNodes limit (${maxNodes})`,
        413
      );
    }
    const idx = pool.length;
    pool.push(null);
    return idx;
  }

  function encode(val: unknown, depth: number): number {
    if (depth > maxDepth) {
      throw new ValdevraDataError(
        'WIRE_ENCODE_ERROR',
        `Wire payload exceeds maxDepth limit (${maxDepth})`,
        400
      );
    }

    if (val === undefined) {
      const idx = reserveSlot();
      pool[idx] = ['$U'];
      return idx;
    }
    if (val === null || typeof val === 'boolean' || typeof val === 'string') {
      const idx = reserveSlot();
      pool[idx] = val;
      return idx;
    }
    if (typeof val === 'number') {
      const idx = reserveSlot();
      if (Object.is(val, -0)) pool[idx] = ['$-0'];
      else if (Number.isNaN(val)) pool[idx] = ['$NaN'];
      else if (val === Infinity) pool[idx] = ['$Inf'];
      else if (val === -Infinity) pool[idx] = ['$-Inf'];
      else pool[idx] = val;
      return idx;
    }
    if (typeof val === 'bigint') {
      const idx = reserveSlot();
      pool[idx] = ['$BigInt', val.toString(10)];
      return idx;
    }
    if (typeof val === 'function' || typeof val === 'symbol') {
      if (strict) {
        throw new ValdevraDataError(
          'WIRE_ENCODE_ERROR',
          `Cannot cross server/client boundary with ${typeof val} value`,
          400
        );
      }
      const idx = reserveSlot();
      pool[idx] = ['$U'];
      return idx;
    }

    if (typeof val === 'object') {
      const existingIdx = seen.get(val);
      if (existingIdx !== undefined) {
        return existingIdx;
      }

      const idx = reserveSlot();
      seen.set(val, idx);

      if (val instanceof Date) {
        pool[idx] = ['$Date', Number.isNaN(val.getTime()) ? null : val.toISOString()];
        return idx;
      }
      if (val instanceof URL) {
        pool[idx] = ['$URL', val.href];
        return idx;
      }
      if (val instanceof RegExp) {
        pool[idx] = ['$RegExp', val.source, val.flags];
        return idx;
      }
      if (val instanceof Uint8Array) {
        pool[idx] = ['$Bytes', encodeBytesToBase64(val)];
        return idx;
      }
      if (val instanceof Map) {
        const entries: Array<[number, number]> = [];
        for (const [k, v] of val.entries()) {
          entries.push([encode(k, depth + 1), encode(v, depth + 1)]);
        }
        pool[idx] = ['$Map', entries];
        return idx;
      }
      if (val instanceof Set) {
        const items: number[] = [];
        for (const item of val.values()) {
          items.push(encode(item, depth + 1));
        }
        pool[idx] = ['$Set', items];
        return idx;
      }
      if (Array.isArray(val)) {
        const items: number[] = [];
        for (let i = 0; i < val.length; i++) {
          items.push(encode(val[i], depth + 1));
        }
        pool[idx] = ['$Arr', items];
        return idx;
      }

      const entries: Array<[string, number]> = [];
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (UNSAFE_OBJECT_KEYS.has(k)) {
          throw new ValdevraDataError(
            'WIRE_ENCODE_ERROR',
            `Rejected unsafe property key "${k}" during wire serialization`,
            400
          );
        }
        if (typeof v === 'function' || typeof v === 'symbol') {
          if (strict) {
            throw new ValdevraDataError(
              'WIRE_ENCODE_ERROR',
              `Cannot serialize ${typeof v} property "${k}" across trust boundary`,
              400
            );
          }
          continue;
        }
        entries.push([k, encode(v, depth + 1)]);
      }
      pool[idx] = ['$Obj', entries];
      return idx;
    }

    const idx = reserveSlot();
    pool[idx] = null;
    return idx;
  }

  encode(value, 0);
  const envelope: WirePayloadEnvelope = { $vwf: 1, pool };
  return JSON.stringify(envelope);
}

export function serializeWireDataForHtml(
  value: unknown,
  options: SerializeWireOptions = {}
): string {
  return serializeWireData(value, options)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\//g, '\\u002f')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function deserializeWireData<T = unknown>(
  payload: string | WirePayloadEnvelope,
  options: DeserializeWireOptions = {}
): T {
  const maxDepth = sanitizeFiniteInt(options.maxDepth, 64, 1);
  const maxNodes = sanitizeFiniteInt(options.maxNodes, 50_000, 1);

  let parsed: unknown;
  if (typeof payload === 'string') {
    try {
      parsed = JSON.parse(payload);
    } catch {
      throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Malformed wire JSON payload', 400);
    }
  } else {
    parsed = payload;
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as { $vwf?: unknown }).$vwf !== 1 ||
    !Array.isArray((parsed as { pool?: unknown }).pool)
  ) {
    throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Invalid Valdevra wire envelope', 400);
  }

  const pool = (parsed as WirePayloadEnvelope).pool;
  if (pool.length === 0 || pool.length > maxNodes) {
    throw new ValdevraDataError(
      'WIRE_DECODE_ERROR',
      `Wire pool length (${pool.length}) outside allowed range 1..${maxNodes}`,
      400
    );
  }

  const resolved = new Array<unknown>(pool.length);
  const hydrated = new Uint8Array(pool.length);

  function decodeIndex(idx: number, depth: number): unknown {
    if (!Number.isInteger(idx) || idx < 0 || idx >= pool.length) {
      throw new ValdevraDataError('WIRE_DECODE_ERROR', `Invalid wire pool reference ${idx}`, 400);
    }
    if (depth > maxDepth) {
      throw new ValdevraDataError(
        'WIRE_DECODE_ERROR',
        `Wire payload exceeds maxDepth (${maxDepth})`,
        400
      );
    }
    if (hydrated[idx] === 1) {
      return resolved[idx];
    }

    const raw = pool[idx];
    if (
      raw === null ||
      typeof raw === 'string' ||
      typeof raw === 'number' ||
      typeof raw === 'boolean'
    ) {
      hydrated[idx] = 1;
      resolved[idx] = raw;
      return raw;
    }

    if (!Array.isArray(raw) || typeof raw[0] !== 'string') {
      throw new ValdevraDataError('WIRE_DECODE_ERROR', `Corrupt wire node at index ${idx}`, 400);
    }

    const tag = raw[0];
    switch (tag) {
      case '$U':
        hydrated[idx] = 1;
        resolved[idx] = undefined;
        return undefined;
      case '$-0':
        hydrated[idx] = 1;
        resolved[idx] = -0;
        return -0;
      case '$NaN':
        hydrated[idx] = 1;
        resolved[idx] = NaN;
        return NaN;
      case '$Inf':
        hydrated[idx] = 1;
        resolved[idx] = Infinity;
        return Infinity;
      case '$-Inf':
        hydrated[idx] = 1;
        resolved[idx] = -Infinity;
        return -Infinity;
      case '$BigInt':
        hydrated[idx] = 1;
        try {
          resolved[idx] = BigInt(String(raw[1]));
        } catch {
          throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Invalid wire BigInt value', 400);
        }
        return resolved[idx];
      case '$Date':
        hydrated[idx] = 1;
        resolved[idx] = raw[1] === null ? new Date(NaN) : new Date(String(raw[1]));
        return resolved[idx];
      case '$URL':
        hydrated[idx] = 1;
        try {
          resolved[idx] = new URL(String(raw[1]));
        } catch {
          throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Invalid wire URL value', 400);
        }
        return resolved[idx];
      case '$RegExp':
        hydrated[idx] = 1;
        try {
          resolved[idx] = new RegExp(String(raw[1]), typeof raw[2] === 'string' ? raw[2] : '');
        } catch {
          throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Invalid wire RegExp value', 400);
        }
        return resolved[idx];
      case '$Bytes':
        hydrated[idx] = 1;
        try {
          resolved[idx] = decodeBase64ToBytes(String(raw[1]));
        } catch {
          throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Invalid wire Bytes base64 payload', 400);
        }
        return resolved[idx];
      case '$Arr': {
        const out: unknown[] = [];
        hydrated[idx] = 1;
        resolved[idx] = out;
        const itemIndices = Array.isArray(raw[1]) ? (raw[1] as number[]) : [];
        for (const itemIdx of itemIndices) {
          out.push(decodeIndex(itemIdx, depth + 1));
        }
        return out;
      }
      case '$Map': {
        const out = new Map<unknown, unknown>();
        hydrated[idx] = 1;
        resolved[idx] = out;
        const pairs = Array.isArray(raw[1]) ? (raw[1] as Array<[number, number]>) : [];
        for (const [kIdx, vIdx] of pairs) {
          out.set(decodeIndex(kIdx, depth + 1), decodeIndex(vIdx, depth + 1));
        }
        return out;
      }
      case '$Set': {
        const out = new Set<unknown>();
        hydrated[idx] = 1;
        resolved[idx] = out;
        const itemIndices = Array.isArray(raw[1]) ? (raw[1] as number[]) : [];
        for (const itemIdx of itemIndices) {
          out.add(decodeIndex(itemIdx, depth + 1));
        }
        return out;
      }
      case '$Obj': {
        const out: Record<string, unknown> = {};
        hydrated[idx] = 1;
        resolved[idx] = out;
        const entries = Array.isArray(raw[1]) ? (raw[1] as Array<[string, number]>) : [];
        for (const pair of entries) {
          if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string') {
            throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Invalid wire object entry', 400);
          }
          const key = pair[0];
          if (UNSAFE_OBJECT_KEYS.has(key)) {
            throw new ValdevraDataError(
              'WIRE_DECODE_ERROR',
              `Blocked unsafe prototype key "${key}" in wire payload`,
              400
            );
          }
          Object.defineProperty(out, key, {
            value: decodeIndex(pair[1], depth + 1),
            enumerable: true,
            configurable: true,
            writable: true,
          });
        }
        return out;
      }
      default:
        throw new ValdevraDataError('WIRE_DECODE_ERROR', `Unknown wire tag "${tag}"`, 400);
    }
  }

  return decodeIndex(0, 0) as T;
}

// ---------------------------------------------------------------------------
// 2. Typed Data Loaders, Parallel / Sequential Orchestration & Defer Streaming
// ---------------------------------------------------------------------------

export interface DataRetryPolicy {
  maxAttempts?: number;
  delayMs?: number;
  backoffFactor?: number;
  retryIf?: (error: unknown, attempt: number) => boolean;
}

export interface DataCachePolicy<TInput = unknown> {
  ttlMs?: number;
  staleWhileRevalidateMs?: number;
  key?: (input: TInput) => string;
}

export type DataScopeLike = VwfRequestScope | ServiceScope;

function resolveScopeContainer(scope: DataScopeLike | undefined): ServiceScope | undefined {
  if (!scope) return undefined;
  if (typeof scope === 'object' && 'container' in scope && scope.container) {
    return scope.container;
  }
  return scope as ServiceScope;
}

export interface DataLoaderContext<TInput = unknown> {
  loaderId: string;
  input: TInput;
  signal: AbortSignal;
  request?: Request;
  scope?: DataScopeLike;
  container?: ServiceScope;
  locals: Record<string, unknown>;
}

export interface DataLoaderDefinition<TInput = void, TOutput = unknown> {
  readonly $$typeof: 'valdevra.data.loader';
  id: string;
  inputSchema?: DataSchema<TInput>;
  tags?: readonly string[] | ((input: TInput, output: TOutput) => readonly string[]);
  cache?: DataCachePolicy<TInput>;
  retry?: DataRetryPolicy;
  run: (ctx: DataLoaderContext<TInput>) => Promise<TOutput> | TOutput;
}

export function defineDataLoader<TInput = void, TOutput = unknown>(
  def: Omit<DataLoaderDefinition<TInput, TOutput>, '$$typeof'>
): DataLoaderDefinition<TInput, TOutput> {
  if (!def.id || !def.id.trim()) {
    throw new ValdevraDataError('LOADER_EXECUTION_ERROR', 'Data loader id must be non-empty', 400);
  }
  return {
    $$typeof: 'valdevra.data.loader',
    ...def,
    id: def.id.trim(),
  };
}

export interface ParallelLoadOptions {
  signal?: AbortSignal;
  abortRemainingOnError?: boolean;
}

export async function loadParallel<
  TTasks extends Record<string, (ctx: { signal: AbortSignal }) => Promise<unknown> | unknown>,
>(
  tasks: TTasks,
  options: ParallelLoadOptions = {}
): Promise<{ [K in keyof TTasks]: Awaited<ReturnType<TTasks[K]>> }> {
  const controller = new AbortController();
  const abortOnOuter = () => controller.abort(options.signal?.reason ?? new Error('Aborted'));
  if (options.signal) {
    if (options.signal.aborted) {
      throw new ValdevraDataError('LOADER_ABORTED', 'Parallel load aborted', 499);
    }
    options.signal.addEventListener('abort', abortOnOuter, { once: true });
  }

  const abortOnError = options.abortRemainingOnError ?? true;
  const entries = Object.entries(tasks) as Array<
    [keyof TTasks, (ctx: { signal: AbortSignal }) => Promise<unknown> | unknown]
  >;

  try {
    const resolvedEntries = await Promise.all(
      entries.map(async ([key, fn]) => {
        try {
          const val = await fn({ signal: controller.signal });
          return [key, val] as const;
        } catch (err) {
          if (abortOnError && !controller.signal.aborted) {
            controller.abort(err);
          }
          throw err;
        }
      })
    );
    const out = {} as { [K in keyof TTasks]: Awaited<ReturnType<TTasks[K]>> };
    for (const [k, v] of resolvedEntries) {
      if (UNSAFE_OBJECT_KEYS.has(String(k))) continue;
      Object.defineProperty(out, k, {
        value: v,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    if (options.signal) {
      options.signal.removeEventListener('abort', abortOnOuter);
    }
  }
}

export async function loadSequential<TInitial = Record<string, never>>(
  steps: ReadonlyArray<
    (prev: Record<string, unknown>, ctx: { signal: AbortSignal }) => Promise<Record<string, unknown>> | Record<string, unknown>
  >,
  options: { signal?: AbortSignal; initial?: TInitial } = {}
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(options.signal?.reason ?? new Error('Aborted'));
  if (options.signal) {
    if (options.signal.aborted) {
      throw new ValdevraDataError('LOADER_ABORTED', 'Sequential load aborted', 499);
    }
    options.signal.addEventListener('abort', onAbort, { once: true });
  }

  const acc: Record<string, unknown> = { ...(options.initial ?? {}) };
  try {
    for (const step of steps) {
      if (controller.signal.aborted) {
        throw new ValdevraDataError('LOADER_ABORTED', 'Sequential load aborted', 499);
      }
      const patch = await step(acc, { signal: controller.signal });
      if (patch && typeof patch === 'object') {
        for (const [k, v] of Object.entries(patch)) {
          if (!UNSAFE_OBJECT_KEYS.has(k)) {
            acc[k] = v;
          }
        }
      }
    }
    return acc;
  } finally {
    if (options.signal) {
      options.signal.removeEventListener('abort', onAbort);
    }
  }
}

export interface DeferredDataEnvelope<
  TCritical = Record<string, unknown>,
  TDeferred extends Record<string, Promise<unknown>> = Record<string, Promise<unknown>>,
> {
  readonly $$typeof: 'valdevra.deferred.data';
  critical: TCritical;
  deferred: TDeferred;
}

export function deferData<
  TCritical,
  TDeferred extends Record<string, Promise<unknown>>,
>(critical: TCritical, deferred: TDeferred): DeferredDataEnvelope<TCritical, TDeferred> {
  return {
    $$typeof: 'valdevra.deferred.data',
    critical,
    deferred,
  };
}

export function isDeferredDataEnvelope(value: unknown): value is DeferredDataEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { $$typeof?: unknown }).$$typeof === 'valdevra.deferred.data'
  );
}

export interface DeferredStreamChunkFrame {
  type: 'critical' | 'chunk' | 'done';
  key?: string;
  ok?: boolean;
  wire?: string;
  error?: string;
  completedKeys?: string[];
  failedKeys?: string[];
}

export interface StreamDeferredDataOptions {
  signal?: AbortSignal;
  exposeErrors?: boolean;
}

export function streamDeferredData<
  TCritical,
  TDeferred extends Record<string, Promise<unknown>>,
>(
  envelope: DeferredDataEnvelope<TCritical, TDeferred>,
  options: StreamDeferredDataOptions = {}
) {
  const encoder = new TextEncoder();
  const exposeErrors = options.exposeErrors ?? false;
  let aborted = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendFrame = (frame: DeferredStreamChunkFrame) => {
        if (aborted) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
      };

      const onAbort = () => {
        aborted = true;
        try {
          controller.close();
        } catch {
          // Ignore already closed stream
        }
      };

      if (options.signal) {
        if (options.signal.aborted) {
          onAbort();
          return;
        }
        options.signal.addEventListener('abort', onAbort, { once: true });
      }

      try {
        sendFrame({
          type: 'critical',
          ok: true,
          wire: serializeWireData(envelope.critical),
        });

        const completedKeys: string[] = [];
        const failedKeys: string[] = [];
        const entries = Object.entries(envelope.deferred);

        await Promise.all(
          entries.map(async ([key, promise]) => {
            try {
              const resolved = await promise;
              if (aborted) return;
              completedKeys.push(key);
              sendFrame({
                type: 'chunk',
                key,
                ok: true,
                wire: serializeWireData(resolved),
              });
            } catch (err) {
              if (aborted) return;
              failedKeys.push(key);
              sendFrame({
                type: 'chunk',
                key,
                ok: false,
                error:
                  exposeErrors && err instanceof Error
                    ? err.message
                    : 'Deferred data chunk failed',
              });
            }
          })
        );

        if (!aborted) {
          sendFrame({
            type: 'done',
            completedKeys,
            failedKeys,
          });
          controller.close();
        }
      } finally {
        if (options.signal) {
          options.signal.removeEventListener('abort', onAbort);
        }
      }
    },
    cancel() {
      aborted = true;
    },
  });

  async function collectChunks(collectOpts: { maxBufferBytes?: number } = {}): Promise<DeferredStreamChunkFrame[]> {
    const maxBufferBytes = sanitizeFiniteInt(collectOpts.maxBufferBytes, 2_097_152, 1024);
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const frames: DeferredStreamChunkFrame[] = [];
    const parseFrameLine = (line: string): DeferredStreamChunkFrame => {
      try {
        return JSON.parse(line) as DeferredStreamChunkFrame;
      } catch {
        throw new ValdevraDataError('STREAM_PROTOCOL_ERROR', 'Malformed deferred stream NDJSON frame', 400);
      }
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      if (buf.length > maxBufferBytes) {
        await reader.cancel().catch(() => {});
        throw new ValdevraDataError(
          'STREAM_PROTOCOL_ERROR',
          `Deferred stream buffer exceeds limit (${maxBufferBytes} bytes)`,
          413
        );
      }
      let nl = buf.indexOf('\n');
      while (nl !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) frames.push(parseFrameLine(line));
        nl = buf.indexOf('\n');
      }
    }
    buf += decoder.decode();
    if (buf.length > maxBufferBytes) {
      throw new ValdevraDataError(
        'STREAM_PROTOCOL_ERROR',
        `Deferred stream buffer exceeds limit (${maxBufferBytes} bytes)`,
        413
      );
    }
    if (buf.trim()) {
      frames.push(parseFrameLine(buf.trim()));
    }
    return frames;
  }

  return {
    stream,
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
      'x-valdevra-data-stream': 'ndjson-v1',
    },
    collectChunks,
    abort() {
      aborted = true;
    },
  };
}

export interface DeferredSlotState<T = unknown> {
  status: 'pending' | 'resolved' | 'error';
  data: T | undefined;
  error: Error | null;
}

export interface ConsumedDeferredStream<
  TCritical = Record<string, unknown>,
  TDeferred extends Record<string, unknown> = Record<string, unknown>,
> {
  critical: TCritical;
  slots: { [K in keyof TDeferred]: Signal<DeferredSlotState<TDeferred[K]>> };
  getSlot<K extends keyof TDeferred>(key: K): Signal<DeferredSlotState<TDeferred[K]>>;
  done: Promise<{ completedKeys: string[]; failedKeys: string[] }>;
  abort(): void;
}

export async function consumeDeferredStream<
  TCritical = Record<string, unknown>,
  TDeferred extends Record<string, unknown> = Record<string, unknown>,
>(
  source: Response | ReadableStream<Uint8Array>,
  options: {
    signal?: AbortSignal;
    onChunk?: (key: string, state: DeferredSlotState<unknown>) => void;
    maxBufferBytes?: number;
  } = {}
): Promise<ConsumedDeferredStream<TCritical, TDeferred>> {
  const maxBufferBytes = sanitizeFiniteInt(options.maxBufferBytes, 2_097_152, 1024);
  const stream =
    typeof Response !== 'undefined' && source instanceof Response
      ? source.body
      : (source as ReadableStream<Uint8Array>);
  if (!stream) {
    throw new ValdevraDataError('STREAM_PROTOCOL_ERROR', 'Missing readable response body', 500);
  }

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let criticalResolved = false;
  let criticalValue!: TCritical;
  let resolveCritical!: (val: TCritical) => void;
  let rejectCritical!: (err: unknown) => void;
  const criticalPromise = new Promise<TCritical>((res, rej) => {
    resolveCritical = res;
    rejectCritical = rej;
  });

  const slotsMap = new Map<string, Signal<DeferredSlotState<unknown>>>();
  const ensureSlot = (key: string): Signal<DeferredSlotState<unknown>> => {
    let sig = slotsMap.get(key);
    if (!sig) {
      sig = signal<DeferredSlotState<unknown>>(
        { status: 'pending', data: undefined, error: null },
        { name: `deferred:${key}` }
      );
      slotsMap.set(key, sig);
    }
    return sig;
  };

  let aborted = false;
  const abort = () => {
    aborted = true;
    void reader.cancel().catch(() => {});
  };

  if (options.signal) {
    if (options.signal.aborted) {
      abort();
    } else {
      options.signal.addEventListener('abort', abort, { once: true });
    }
  }

  const done = (async () => {
    const completedKeys: string[] = [];
    const failedKeys: string[] = [];
    try {
      const handleLine = (line: string) => {
        if (!line) return;
        let frame: DeferredStreamChunkFrame;
        try {
          frame = JSON.parse(line) as DeferredStreamChunkFrame;
        } catch {
          throw new ValdevraDataError('STREAM_PROTOCOL_ERROR', 'Malformed deferred stream NDJSON frame', 400);
        }
        if (frame.type === 'critical') {
          criticalValue = frame.wire ? deserializeWireData<TCritical>(frame.wire) : (undefined as TCritical);
          criticalResolved = true;
          resolveCritical(criticalValue);
          return;
        }
        if (frame.type === 'chunk' && frame.key && !UNSAFE_OBJECT_KEYS.has(frame.key)) {
          const slot = ensureSlot(frame.key);
          if (frame.ok) {
            const val = frame.wire ? deserializeWireData(frame.wire) : undefined;
            const nextState: DeferredSlotState<unknown> = {
              status: 'resolved',
              data: val,
              error: null,
            };
            slot.set(nextState);
            completedKeys.push(frame.key);
            options.onChunk?.(frame.key, nextState);
          } else {
            const err = new Error(frame.error ?? `Deferred chunk "${frame.key}" failed`);
            const nextState: DeferredSlotState<unknown> = {
              status: 'error',
              data: undefined,
              error: err,
            };
            slot.set(nextState);
            failedKeys.push(frame.key);
            options.onChunk?.(frame.key, nextState);
          }
        }
      };

      while (!aborted) {
        const { value, done: streamDone } = await reader.read();
        if (streamDone) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > maxBufferBytes) {
          await reader.cancel().catch(() => {});
          throw new ValdevraDataError(
            'STREAM_PROTOCOL_ERROR',
            `Deferred stream buffer exceeds limit (${maxBufferBytes} bytes)`,
            413
          );
        }
        let nl = buffer.indexOf('\n');
        while (nl !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          handleLine(line);
          nl = buffer.indexOf('\n');
        }
      }
      buffer += decoder.decode();
      if (buffer.length > maxBufferBytes) {
        throw new ValdevraDataError(
          'STREAM_PROTOCOL_ERROR',
          `Deferred stream buffer exceeds limit (${maxBufferBytes} bytes)`,
          413
        );
      }
      if (buffer.trim()) {
        handleLine(buffer.trim());
      }
      if (!criticalResolved) {
        rejectCritical(
          new ValdevraDataError('STREAM_PROTOCOL_ERROR', 'Stream ended before critical chunk', 500)
        );
      }
      return { completedKeys, failedKeys };
    } catch (err) {
      if (!criticalResolved) rejectCritical(err);
      throw err;
    } finally {
      if (options.signal) {
        options.signal.removeEventListener('abort', abort);
      }
    }
  })();

  let critical: TCritical;
  try {
    critical = await criticalPromise;
  } catch (err) {
    void done.catch(() => {});
    throw err;
  }

  const slotsProxy = new Proxy(
    {} as { [K in keyof TDeferred]: Signal<DeferredSlotState<TDeferred[K]>> },
    {
      get(_target, prop) {
        if (typeof prop === 'string' && !UNSAFE_OBJECT_KEYS.has(prop)) {
          return ensureSlot(prop);
        }
        return undefined;
      },
    }
  );

  return {
    critical,
    slots: slotsProxy,
    getSlot<K extends keyof TDeferred>(key: K) {
      return ensureSlot(String(key)) as Signal<DeferredSlotState<TDeferred[K]>>;
    },
    done,
    abort,
  };
}

// ---------------------------------------------------------------------------
// 3. Reactive Data Client (Deduplication, SWR, Retry, Tags, Optimistic, SSR)
// ---------------------------------------------------------------------------

export type DataQueryStatus = 'idle' | 'loading' | 'success' | 'error';

export interface DataQueryOptions<TInput = unknown> {
  ttlMs?: number;
  staleWhileRevalidateMs?: number;
  swrMs?: number;
  force?: boolean;
  tags?: readonly string[];
  retry?: DataRetryPolicy;
  signal?: AbortSignal;
  immediate?: boolean;
  key?: string;
  input?: TInput;
}

export interface DataQuerySnapshot<TOutput = unknown> {
  key: string;
  data: TOutput | undefined;
  error: Error | null;
  status: DataQueryStatus;
  isLoading: boolean;
  isFetching: boolean;
  isStale: boolean;
  updatedAt: number | null;
}

export interface DataQueryHandle<TOutput = unknown> {
  readonly key: string;
  readonly data: Signal<TOutput | undefined>;
  readonly error: Signal<Error | null>;
  readonly status: Signal<DataQueryStatus>;
  readonly isLoading: ComputedSignal<boolean>;
  readonly isFetching: Signal<boolean>;
  readonly isStale: Signal<boolean>;
  readonly updatedAt: Signal<number | null>;
  refetch(opts?: { force?: boolean }): Promise<TOutput>;
  mutate(updater: TOutput | ((prev: TOutput | undefined) => TOutput)): void;
  abort(): void;
  dispose(): void;
  snapshot(): DataQuerySnapshot<TOutput>;
  subscribe(listener: (snap: DataQuerySnapshot<TOutput>) => void): () => void;
}

export interface OptimisticUpdateHandle<TOutput = unknown> {
  key: string;
  previous: TOutput | undefined;
  optimistic: TOutput;
  rollback(): void;
  commit(nextValue?: TOutput): void;
}

export interface DataClientStats {
  entries: number;
  activeHandles: number;
  inflight: number;
  hits: number;
  staleHits: number;
  misses: number;
  deduped: number;
  evictions: number;
  tagInvalidations: number;
  backgroundRevalidations: number;
}

export interface CreateDataClientOptions {
  maxEntries?: number;
  defaultTtlMs?: number;
  defaultSwrMs?: number;
  now?: () => number;
  scope?: DataScopeLike;
  container?: ServiceScope;
  onInvalidateTag?: (tag: string) => void;
}

interface DataCacheRecord {
  key: string;
  loaderId: string;
  value: unknown;
  updatedAt: number;
  ttlMs: number;
  swrMs: number;
  tags: string[];
}

export interface DataClient {
  fetchLoader<TInput, TOutput>(
    loader: DataLoaderDefinition<TInput, TOutput>,
    input?: TInput,
    options?: DataQueryOptions<TInput>
  ): Promise<{ data: TOutput; source: 'fresh' | 'cache' | 'swr' | 'deduped'; key: string }>;
  query<TInput, TOutput>(
    loader: DataLoaderDefinition<TInput, TOutput>,
    input?: TInput,
    options?: DataQueryOptions<TInput>
  ): DataQueryHandle<TOutput>;
  getQueryData<TOutput = unknown>(
    keyOrLoader: string | DataLoaderDefinition<any, TOutput>,
    input?: unknown
  ): TOutput | undefined;
  setQueryData<TOutput = unknown>(
    keyOrLoader: string | DataLoaderDefinition<any, TOutput>,
    value: TOutput,
    options?: { input?: unknown; tags?: readonly string[]; ttlMs?: number; swrMs?: number }
  ): string;
  optimisticUpdate<TOutput = unknown>(
    keyOrLoader: string | DataLoaderDefinition<any, TOutput>,
    updater: TOutput | ((prev: TOutput | undefined) => TOutput),
    options?: { input?: unknown; tags?: readonly string[] }
  ): OptimisticUpdateHandle<TOutput>;
  invalidateTag(tag: string): Promise<number>;
  invalidateTags(tags: readonly string[]): Promise<number>;
  invalidateKey(key: string): Promise<boolean>;
  revalidateAll(): Promise<number>;
  waitForBackgroundRevalidations(): Promise<void>;
  dehydrate(): string;
  hydrate(serialized: string): number;
  clear(): void;
  getStats(): DataClientStats;
}

function buildLoaderCacheKey(
  loader: DataLoaderDefinition<any, any>,
  input: unknown,
  explicitKey?: string
): string {
  if (explicitKey) return explicitKey;
  if (loader.cache?.key) {
    return `${loader.id}:${loader.cache.key(input)}`;
  }
  return buildCacheKey([loader.id, (input ?? null) as CacheKeyPart], { namespace: 'loader' });
}

async function runWithRetry<T>(
  fn: (attempt: number) => Promise<T> | T,
  policy: DataRetryPolicy | undefined,
  signalObj?: AbortSignal
): Promise<T> {
  const maxAttempts = Math.min(8, sanitizeFiniteInt(policy?.maxAttempts, 1, 1));
  const baseDelay = sanitizeFiniteNumber(policy?.delayMs, 20, 0);
  const backoff = sanitizeFiniteNumber(policy?.backoffFactor, 2, 1);

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signalObj?.aborted) {
      throw new ValdevraDataError('LOADER_ABORTED', 'Loader request aborted', 499);
    }
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || signalObj?.aborted) {
        throw err;
      }
      if (policy?.retryIf && !policy.retryIf(err, attempt)) {
        throw err;
      }
      const rawWait = Math.round(baseDelay * Math.pow(backoff, attempt - 1));
      const waitMs = Number.isFinite(rawWait) ? Math.min(MAX_SAFE_TIMER_MS, Math.max(0, rawWait)) : MAX_SAFE_TIMER_MS;
      if (waitMs > 0) {
        await new Promise<void>((resolve) => {
          let onAbort: (() => void) | undefined;
          const timer = setTimeout(() => {
            if (signalObj && onAbort) {
              signalObj.removeEventListener('abort', onAbort);
            }
            resolve();
          }, waitMs);
          if (signalObj) {
            onAbort = () => {
              clearTimeout(timer);
              resolve();
            };
            signalObj.addEventListener('abort', onAbort, { once: true });
          }
        });
      }
    }
  }
  throw lastErr;
}

export function createDataClient(options: CreateDataClientOptions = {}): DataClient {
  const maxEntries = sanitizeFiniteInt(options.maxEntries, 256, 1);
  const defaultTtlMs = sanitizeFiniteNumber(options.defaultTtlMs, 30_000, 0);
  const defaultSwrMs = sanitizeFiniteNumber(options.defaultSwrMs, 0, 0);
  const now = options.now ?? Date.now;

  const cache = new Map<string, DataCacheRecord>();
  const tagIndex = new Map<string, Set<string>>();
  const inflight = new Map<string, Promise<unknown>>();
  const bgRevalidations = new Set<Promise<void>>();
  const activeHandles = new Map<string, Set<{
    loader: DataLoaderDefinition<any, any>;
    input: unknown;
    opts: DataQueryOptions<any>;
    setFromCache: (value: unknown, stale: boolean, ts: number) => void;
    triggerRefetch: () => Promise<unknown>;
  }>>();

  let hits = 0;
  let staleHits = 0;
  let misses = 0;
  let deduped = 0;
  let evictions = 0;
  let tagInvalidations = 0;
  let backgroundRevalidations = 0;

  function removeRecord(key: string): boolean {
    const rec = cache.get(key);
    if (!rec) return false;
    cache.delete(key);
    for (const tag of rec.tags) {
      const bucket = tagIndex.get(tag);
      if (!bucket) continue;
      bucket.delete(key);
      if (bucket.size === 0) tagIndex.delete(tag);
    }
    return true;
  }

  function writeRecord(record: DataCacheRecord): void {
    if (cache.has(record.key)) {
      removeRecord(record.key);
    }
    while (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      removeRecord(oldestKey);
      evictions += 1;
    }
    cache.set(record.key, record);
    for (const tag of record.tags) {
      let bucket = tagIndex.get(tag);
      if (!bucket) {
        bucket = new Set<string>();
        tagIndex.set(tag, bucket);
      }
      bucket.add(record.key);
    }
  }

  function promoteRecord(key: string): DataCacheRecord | undefined {
    const rec = cache.get(key);
    if (!rec) return undefined;
    cache.delete(key);
    cache.set(key, rec);
    return rec;
  }

  function notifyHandles(key: string, value: unknown, stale: boolean, ts: number): void {
    const set = activeHandles.get(key);
    if (!set) return;
    batch(() => {
      for (const h of set) {
        h.setFromCache(value, stale, ts);
      }
    });
  }

  async function executeLoaderNetwork<TInput, TOutput>(
    loader: DataLoaderDefinition<TInput, TOutput>,
    input: TInput,
    cacheKey: string,
    opts: DataQueryOptions<TInput>
  ): Promise<TOutput> {
    let validatedInput = input;
    if (loader.inputSchema) {
      const parsed = await adaptSchema(loader.inputSchema).safeParseAsync(input);
      if (!parsed.success) {
        throw new ValdevraDataError(
          'LOADER_VALIDATION_ERROR',
          `Validation failed for loader "${loader.id}"`,
          400,
          {
            issues: parsed.errors,
            fieldErrors: issuesToFieldErrors(parsed.errors),
          }
        );
      }
      validatedInput = parsed.data;
    }

    const controller = new AbortController();
    const onOuterAbort = () => controller.abort(opts.signal?.reason ?? new Error('Aborted'));
    if (opts.signal) {
      if (opts.signal.aborted) {
        throw new ValdevraDataError('LOADER_ABORTED', `Loader "${loader.id}" aborted`, 499);
      }
      opts.signal.addEventListener('abort', onOuterAbort, { once: true });
    }

    try {
      const retryPolicy = opts.retry ?? loader.retry;
      const result = await runWithRetry(
        () =>
          loader.run({
            loaderId: loader.id,
            input: validatedInput,
            signal: controller.signal,
            scope: options.scope,
            container: options.container ?? resolveScopeContainer(options.scope),
            locals: {},
          }),
        retryPolicy,
        controller.signal
      );

      const ttlMs = sanitizeFiniteNumber(opts.ttlMs ?? loader.cache?.ttlMs, defaultTtlMs, 0);
      const swrMs = sanitizeFiniteNumber(
        opts.swrMs ?? opts.staleWhileRevalidateMs ?? loader.cache?.staleWhileRevalidateMs,
        defaultSwrMs,
        0
      );
      const dynamicTags =
        typeof loader.tags === 'function' ? loader.tags(validatedInput, result) : loader.tags ?? [];
      const mergedTags = Array.from(
        new Set([...(opts.tags ?? []), ...dynamicTags].map((t) => String(t).trim()).filter(Boolean))
      );

      const ts = now();
      if (ttlMs > 0 || swrMs > 0) {
        writeRecord({
          key: cacheKey,
          loaderId: loader.id,
          value: result,
          updatedAt: ts,
          ttlMs,
          swrMs,
          tags: mergedTags,
        });
      }
      notifyHandles(cacheKey, result, false, ts);
      return result;
    } finally {
      if (opts.signal) {
        opts.signal.removeEventListener('abort', onOuterAbort);
      }
    }
  }

  async function fetchLoader<TInput, TOutput>(
    loader: DataLoaderDefinition<TInput, TOutput>,
    input?: TInput,
    opts: DataQueryOptions<TInput> = {}
  ): Promise<{ data: TOutput; source: 'fresh' | 'cache' | 'swr' | 'deduped'; key: string }> {
    const effectiveInput = (opts.input !== undefined ? opts.input : input) as TInput;
    const cacheKey = buildLoaderCacheKey(loader, effectiveInput, opts.key);
    const existing = opts.force ? undefined : promoteRecord(cacheKey);
    const ts = now();

    if (existing) {
      const age = Math.max(0, ts - existing.updatedAt);
      if (age <= existing.ttlMs) {
        hits += 1;
        return { data: existing.value as TOutput, source: 'cache', key: cacheKey };
      }
      if (age <= existing.ttlMs + existing.swrMs) {
        staleHits += 1;
        if (!inflight.has(cacheKey)) {
          backgroundRevalidations += 1;
          const p = executeLoaderNetwork(loader, effectiveInput, cacheKey, opts)
            .catch(() => {})
            .finally(() => {
              inflight.delete(cacheKey);
              bgRevalidations.delete(bgTask);
            });
          const bgTask = p as Promise<void>;
          bgRevalidations.add(bgTask);
          inflight.set(cacheKey, p);
        }
        return { data: existing.value as TOutput, source: 'swr', key: cacheKey };
      }
    }

    const pending = inflight.get(cacheKey);
    if (pending) {
      deduped += 1;
      const data = (await pending) as TOutput;
      return { data, source: 'deduped', key: cacheKey };
    }

    misses += 1;
    const promise = executeLoaderNetwork(loader, effectiveInput, cacheKey, opts).finally(() => {
      inflight.delete(cacheKey);
    });
    inflight.set(cacheKey, promise);
    const data = await promise;
    return { data, source: 'fresh', key: cacheKey };
  }

  function query<TInput, TOutput>(
    loader: DataLoaderDefinition<TInput, TOutput>,
    input?: TInput,
    opts: DataQueryOptions<TInput> = {}
  ): DataQueryHandle<TOutput> {
    const effectiveInput = (opts.input !== undefined ? opts.input : input) as TInput;
    const cacheKey = buildLoaderCacheKey(loader, effectiveInput, opts.key);
    const existing = promoteRecord(cacheKey);
    const initialAge = existing ? Math.max(0, now() - existing.updatedAt) : Infinity;
    const initialStale = existing ? initialAge > existing.ttlMs : false;

    const dataSig = signal<TOutput | undefined>(existing ? (existing.value as TOutput) : undefined, {
      name: `query:${cacheKey}.data`,
    });
    const errorSig = signal<Error | null>(null, { name: `query:${cacheKey}.error` });
    const statusSig = signal<DataQueryStatus>(existing ? 'success' : 'idle', {
      name: `query:${cacheKey}.status`,
    });
    const fetchingSig = signal<boolean>(false, { name: `query:${cacheKey}.fetching` });
    const staleSig = signal<boolean>(initialStale, { name: `query:${cacheKey}.stale` });
    const updatedAtSig = signal<number | null>(existing ? existing.updatedAt : null, {
      name: `query:${cacheKey}.updatedAt`,
    });
    const isLoadingComp = computed(
      () => statusSig.get() === 'loading' && dataSig.get() === undefined,
      { name: `query:${cacheKey}.isLoading` }
    );

    let activeAbort: AbortController | null = null;
    let disposed = false;

    const snapshot = (): DataQuerySnapshot<TOutput> => ({
      key: cacheKey,
      data: dataSig.peek(),
      error: errorSig.peek(),
      status: statusSig.peek(),
      isLoading: statusSig.peek() === 'loading' && dataSig.peek() === undefined,
      isFetching: fetchingSig.peek(),
      isStale: staleSig.peek(),
      updatedAt: updatedAtSig.peek(),
    });

    const listeners = new Set<(snap: DataQuerySnapshot<TOutput>) => void>();
    const emitSnap = () => {
      const snap = snapshot();
      for (const l of listeners) l(snap);
    };

    const handleEntry = {
      loader,
      input: effectiveInput,
      opts,
      setFromCache: (value: unknown, stale: boolean, ts: number) => {
        if (disposed) return;
        dataSig.set(value as TOutput);
        errorSig.set(null);
        statusSig.set('success');
        staleSig.set(stale);
        updatedAtSig.set(ts);
        fetchingSig.set(false);
        emitSnap();
      },
      triggerRefetch: () => refetch({ force: true }),
    };

    let bucket = activeHandles.get(cacheKey);
    if (!bucket) {
      bucket = new Set();
      activeHandles.set(cacheKey, bucket);
    }
    bucket.add(handleEntry);

    async function refetch(refetchOpts: { force?: boolean } = {}): Promise<TOutput> {
      if (disposed) {
        return dataSig.peek() as TOutput;
      }
      if (activeAbort && !activeAbort.signal.aborted) {
        activeAbort.abort();
      }
      activeAbort = new AbortController();
      const callSignal = activeAbort.signal;

      batch(() => {
        if (dataSig.peek() === undefined) {
          statusSig.set('loading');
        }
        errorSig.set(null);
        fetchingSig.set(true);
      });
      emitSnap();

      try {
        const res = await fetchLoader(loader, effectiveInput, {
          ...opts,
          key: cacheKey,
          force: refetchOpts.force ?? opts.force,
          signal: callSignal,
        });
        if (!disposed && !callSignal.aborted) {
          batch(() => {
            dataSig.set(res.data);
            errorSig.set(null);
            statusSig.set('success');
            fetchingSig.set(false);
            staleSig.set(res.source === 'swr');
            updatedAtSig.set(now());
          });
          emitSnap();
        }
        return res.data;
      } catch (err) {
        if (!disposed && !callSignal.aborted) {
          const normalized = err instanceof Error ? err : new Error(String(err));
          batch(() => {
            errorSig.set(normalized);
            statusSig.set('error');
            fetchingSig.set(false);
          });
          emitSnap();
        }
        throw err;
      }
    }

    function mutate(updater: TOutput | ((prev: TOutput | undefined) => TOutput)): void {
      if (disposed) return;
      const next =
        typeof updater === 'function'
          ? (updater as (prev: TOutput | undefined) => TOutput)(dataSig.peek())
          : updater;
      setQueryData(cacheKey, next, {
        tags: opts.tags ?? (Array.isArray(loader.tags) ? loader.tags : undefined),
        ttlMs: opts.ttlMs ?? loader.cache?.ttlMs,
        swrMs: opts.swrMs ?? opts.staleWhileRevalidateMs ?? loader.cache?.staleWhileRevalidateMs,
      });
    }

    if (opts.immediate !== false && (!existing || initialStale)) {
      void refetch().catch(() => {});
    }

    return {
      key: cacheKey,
      data: dataSig,
      error: errorSig,
      status: statusSig,
      isLoading: isLoadingComp,
      isFetching: fetchingSig,
      isStale: staleSig,
      updatedAt: updatedAtSig,
      refetch,
      mutate,
      abort() {
        if (activeAbort && !activeAbort.signal.aborted) {
          activeAbort.abort();
        }
        batch(() => {
          fetchingSig.set(false);
          if (statusSig.peek() === 'loading') {
            statusSig.set(dataSig.peek() !== undefined ? 'success' : 'idle');
          }
        });
        emitSnap();
      },
      dispose() {
        disposed = true;
        if (activeAbort && !activeAbort.signal.aborted) {
          activeAbort.abort();
        }
        const set = activeHandles.get(cacheKey);
        if (set) {
          set.delete(handleEntry);
          if (set.size === 0) activeHandles.delete(cacheKey);
        }
        listeners.clear();
      },
      snapshot,
      subscribe(listener) {
        listeners.add(listener);
        listener(snapshot());
        return () => listeners.delete(listener);
      },
    };
  }

  function resolveKeyFromArg(
    keyOrLoader: string | DataLoaderDefinition<any, any>,
    input?: unknown
  ): string {
    return typeof keyOrLoader === 'string'
      ? keyOrLoader
      : buildLoaderCacheKey(keyOrLoader, input);
  }

  function getQueryData<TOutput = unknown>(
    keyOrLoader: string | DataLoaderDefinition<any, TOutput>,
    input?: unknown
  ): TOutput | undefined {
    const key = resolveKeyFromArg(keyOrLoader, input);
    return cache.get(key)?.value as TOutput | undefined;
  }

  function setQueryData<TOutput = unknown>(
    keyOrLoader: string | DataLoaderDefinition<any, TOutput>,
    value: TOutput,
    setOpts: { input?: unknown; tags?: readonly string[]; ttlMs?: number; swrMs?: number } = {}
  ): string {
    const key = resolveKeyFromArg(keyOrLoader, setOpts.input);
    const prev = cache.get(key);
    const ts = now();
    const loaderTags =
      typeof keyOrLoader !== 'string' && Array.isArray(keyOrLoader.tags)
        ? keyOrLoader.tags
        : [];
    const mergedTags = Array.from(
      new Set([
        ...(prev?.tags ?? []),
        ...loaderTags,
        ...(setOpts.tags ?? []),
      ].filter(Boolean))
    );
    writeRecord({
      key,
      loaderId: typeof keyOrLoader === 'string' ? prev?.loaderId ?? 'manual' : keyOrLoader.id,
      value,
      updatedAt: ts,
      ttlMs: sanitizeFiniteNumber(setOpts.ttlMs, prev?.ttlMs ?? defaultTtlMs, 0),
      swrMs: sanitizeFiniteNumber(setOpts.swrMs, prev?.swrMs ?? defaultSwrMs, 0),
      tags: mergedTags,
    });
    notifyHandles(key, value, false, ts);
    return key;
  }

  function optimisticUpdate<TOutput = unknown>(
    keyOrLoader: string | DataLoaderDefinition<any, TOutput>,
    updater: TOutput | ((prev: TOutput | undefined) => TOutput),
    updateOpts: { input?: unknown; tags?: readonly string[] } = {}
  ): OptimisticUpdateHandle<TOutput> {
    const key = resolveKeyFromArg(keyOrLoader, updateOpts.input);
    const prevRecord = cache.get(key);
    const hadRecord = Boolean(prevRecord);
    const previous = prevRecord?.value as TOutput | undefined;
    const optimistic =
      typeof updater === 'function'
        ? (updater as (prev: TOutput | undefined) => TOutput)(previous)
        : updater;

    setQueryData(keyOrLoader, optimistic, {
      input: updateOpts.input,
      tags: updateOpts.tags,
    });

    let settled = false;
    return {
      key,
      previous,
      optimistic,
      rollback() {
        if (settled) return;
        settled = true;
        if (hadRecord && prevRecord) {
          writeRecord(prevRecord);
          notifyHandles(key, prevRecord.value, false, prevRecord.updatedAt);
        } else {
          removeRecord(key);
          const handles = activeHandles.get(key);
          if (handles) {
            for (const h of handles) {
              h.setFromCache(undefined, false, now());
            }
          }
        }
      },
      commit(nextValue?: TOutput) {
        if (settled) return;
        settled = true;
        if (nextValue !== undefined) {
          setQueryData(keyOrLoader, nextValue, {
            input: updateOpts.input,
            tags: updateOpts.tags,
          });
        }
      },
    };
  }

  async function invalidateKey(key: string): Promise<boolean> {
    const removed = removeRecord(key);
    const handles = activeHandles.get(key);
    if (handles && handles.size > 0) {
      await Promise.all(Array.from(handles).map((h) => h.triggerRefetch().catch(() => {})));
    }
    return removed;
  }

  async function invalidateTag(tag: string): Promise<number> {
    const normalized = tag.trim();
    if (!normalized) return 0;
    options.onInvalidateTag?.(normalized);
    const bucket = tagIndex.get(normalized);
    if (!bucket) return 0;

    const affectedKeys = Array.from(bucket);
    let removed = 0;
    for (const k of affectedKeys) {
      if (removeRecord(k)) removed += 1;
    }
    tagInvalidations += removed;

    const refetchTasks: Promise<unknown>[] = [];
    for (const k of affectedKeys) {
      const handles = activeHandles.get(k);
      if (handles) {
        for (const h of handles) {
          refetchTasks.push(h.triggerRefetch().catch(() => {}));
        }
      }
    }
    if (refetchTasks.length > 0) {
      await Promise.all(refetchTasks);
    }
    return removed;
  }

  async function invalidateTags(tags: readonly string[]): Promise<number> {
    const unique = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
    const counts = await Promise.all(unique.map((t) => invalidateTag(t)));
    return counts.reduce((sum, n) => sum + n, 0);
  }

  async function revalidateAll(): Promise<number> {
    const tasks: Promise<unknown>[] = [];
    for (const set of activeHandles.values()) {
      for (const h of set) {
        tasks.push(h.triggerRefetch().catch(() => {}));
      }
    }
    await Promise.all(tasks);
    return tasks.length;
  }

  function dehydrate(): string {
    const entries: Array<{
      key: string;
      loaderId: string;
      value: unknown;
      updatedAt: number;
      ttlMs: number;
      swrMs: number;
      tags: string[];
    }> = [];
    for (const rec of cache.values()) {
      entries.push({ ...rec });
    }
    return serializeWireData({ version: 1, entries });
  }

  function hydrate(serialized: string): number {
    const parsed = deserializeWireData<{
      version: number;
      entries: Array<DataCacheRecord>;
    }>(serialized);
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.entries)) {
      throw new ValdevraDataError('WIRE_DECODE_ERROR', 'Invalid dehydrated data state', 400);
    }
    let count = 0;
    for (const rec of parsed.entries) {
      if (!rec || typeof rec.key !== 'string') continue;
      const safeUpdatedAt =
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) ? rec.updatedAt : now();
      writeRecord({
        key: rec.key,
        loaderId: String(rec.loaderId ?? 'hydrated'),
        value: rec.value,
        updatedAt: safeUpdatedAt,
        ttlMs: sanitizeFiniteNumber(rec.ttlMs, defaultTtlMs, 0),
        swrMs: sanitizeFiniteNumber(rec.swrMs, defaultSwrMs, 0),
        tags: Array.isArray(rec.tags) ? rec.tags.map(String) : [],
      });
      notifyHandles(rec.key, rec.value, false, safeUpdatedAt);
      count += 1;
    }
    return count;
  }

  return {
    fetchLoader,
    query,
    getQueryData,
    setQueryData,
    optimisticUpdate,
    invalidateTag,
    invalidateTags,
    invalidateKey,
    revalidateAll,
    async waitForBackgroundRevalidations() {
      await Promise.all(Array.from(bgRevalidations));
    },
    dehydrate,
    hydrate,
    clear() {
      cache.clear();
      tagIndex.clear();
    },
    getStats(): DataClientStats {
      let handleCount = 0;
      for (const s of activeHandles.values()) handleCount += s.size;
      return {
        entries: cache.size,
        activeHandles: handleCount,
        inflight: inflight.size,
        hits,
        staleHits,
        misses,
        deduped,
        evictions,
        tagInvalidations,
        backgroundRevalidations,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Typed Server Actions, CSRF Protection & Progressive Form Enhancement
// ---------------------------------------------------------------------------

export interface ActionClientRef<TInput = unknown, TOutput = unknown> {
  readonly $$typeof: 'valdevra.action.ref';
  readonly id: string;
  readonly path: string;
  readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly _types?: { input: TInput; output: TOutput };
}

export interface ActionClientFunctionRef<TInput = unknown, TOutput = unknown> {
  (input: TInput): TOutput | Promise<TOutput>;
  readonly id?: string;
  readonly path?: string;
  readonly method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
}

export type ActionClientTarget<TInput = unknown, TOutput = unknown> =
  | string
  | ActionClientRef<TInput, TOutput>
  | ActionDefinition<TInput, TOutput, any>
  | ActionClientFunctionRef<TInput, TOutput>;

export function createActionRef<TInput = unknown, TOutput = unknown>(
  id: string,
  options: {
    basePath?: string;
    path?: string;
    method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  } = {}
): ActionClientRef<TInput, TOutput> {
  const cleanId = id.trim();
  if (!/^[a-zA-Z0-9._:-]+$/.test(cleanId)) {
    throw new ValdevraDataError(
      'ACTION_VALIDATION_ERROR',
      `Invalid server action id "${id}"`,
      400
    );
  }
  const basePath = (options.basePath ?? '/_valdevra/actions').replace(/\/+$/, '');
  return {
    $$typeof: 'valdevra.action.ref',
    id: cleanId,
    path: options.path ?? `${basePath}/${encodeURIComponent(cleanId)}`,
    method: options.method ?? 'POST',
  };
}

export interface ActionOutcome<TOutput = unknown> {
  readonly $$typeof: 'valdevra.action.outcome';
  ok: boolean;
  status: number;
  data?: TOutput;
  error?: string;
  fieldErrors?: Record<string, string>;
  redirectTo?: string;
  redirectStatus?: 301 | 302 | 303 | 307 | 308;
  revalidatedTags?: string[];
}

export interface ActionContext<TContext = Record<string, unknown>> {
  actionId: string;
  request?: Request;
  scope?: DataScopeLike;
  container?: ServiceScope;
  locals: TContext;
  user?: Record<string, unknown>;
  headers: Record<string, string>;
  signal: AbortSignal;
  formData?: FormData;
  redirect(
    to: string,
    status?: 301 | 302 | 303 | 307 | 308
  ): ActionOutcome<never>;
  fail(
    status: number,
    message: string,
    fieldErrors?: Record<string, string>
  ): ActionOutcome<never>;
  invalidateTags(...tags: string[]): void;
}

export interface ActionDefinition<
  TInput = any,
  TOutput = any,
  TContext = Record<string, unknown>,
> {
  readonly $$typeof: 'valdevra.action.definition';
  id: string;
  summary?: string;
  method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  inputSchema?: DataSchema<TInput>;
  outputSchema?: DataSchema<TOutput>;
  authRequired?: boolean;
  requiredPermissions?: readonly string[];
  authorize?: (ctx: ActionContext<TContext>) => boolean | Promise<boolean>;
  csrf?: boolean;
  tags?: readonly string[];
  retry?: DataRetryPolicy;
  handler: (
    input: TInput,
    ctx: ActionContext<TContext>
  ) => Promise<TOutput | ActionOutcome<TOutput>> | TOutput | ActionOutcome<TOutput>;
}

export function defineAction<
  TInput = any,
  TOutput = any,
  TContext = Record<string, unknown>,
>(
  def: Omit<ActionDefinition<TInput, TOutput, TContext>, '$$typeof'>
): ActionDefinition<TInput, TOutput, TContext> {
  const cleanId = def.id.trim();
  if (!/^[a-zA-Z0-9._:-]+$/.test(cleanId)) {
    throw new ValdevraDataError(
      'ACTION_VALIDATION_ERROR',
      `Invalid server action id "${def.id}"`,
      400
    );
  }
  return {
    $$typeof: 'valdevra.action.definition',
    ...def,
    id: cleanId,
    method: def.method ?? 'POST',
    csrf: def.csrf ?? true,
  };
}

export interface ActionExecutionResult<TOutput = unknown> {
  ok: boolean;
  actionId: string;
  status: number;
  data?: TOutput;
  error?: string;
  issues?: ValidationIssue[];
  fieldErrors?: Record<string, string>;
  redirectTo?: string;
  redirectStatus?: 301 | 302 | 303 | 307 | 308;
  revalidatedTags: string[];
}

export interface ActionManifestItem {
  id: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  summary?: string;
  authRequired: boolean;
  requiredPermissions: string[];
  csrf: boolean;
  tags: string[];
}

export interface ActionCsrfManagerOptions {
  secret?: string;
  ttlSec?: number;
  now?: () => number;
}

export interface ActionCsrfManager {
  issueToken(subject?: string): Promise<string>;
  verifyToken(token: string, expectedSubject?: string): Promise<boolean>;
}

function toBase64UrlBytes(bytes: Uint8Array): string {
  return encodeBytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64UrlBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
    return decodeBase64ToBytes(padded);
  } catch {
    return null;
  }
}

export function createActionCsrfManager(options: ActionCsrfManagerOptions = {}): ActionCsrfManager {
  const randomBytes = new Uint8Array(32);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(randomBytes);
  }
  const secret = options.secret?.trim() || toBase64UrlBytes(randomBytes);
  const ttlSec = sanitizeFiniteInt(options.ttlSec, 3600, 10);
  const now = options.now ?? Date.now;
  const encoder = new TextEncoder();

  async function importKey(): Promise<CryptoKey> {
    return globalThis.crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  }

  async function signPayload(payload: string): Promise<string> {
    const key = await importKey();
    const sig = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(payload));
    return toBase64UrlBytes(new Uint8Array(sig));
  }

  return {
    async issueToken(subject = 'anon'): Promise<string> {
      const iat = Math.floor(now() / 1000);
      const nonceBytes = new Uint8Array(12);
      globalThis.crypto.getRandomValues(nonceBytes);
      const claims = {
        sub: subject,
        iat,
        exp: iat + ttlSec,
        nonce: toBase64UrlBytes(nonceBytes),
      };
      const body = toBase64UrlBytes(encoder.encode(JSON.stringify(claims)));
      const sig = await signPayload(body);
      return `${body}.${sig}`;
    },
    async verifyToken(token: string, expectedSubject?: string): Promise<boolean> {
      if (!token || typeof token !== 'string') return false;
      const dot = token.lastIndexOf('.');
      if (dot <= 0) return false;
      const body = token.slice(0, dot);
      const providedSigStr = token.slice(dot + 1);
      const providedSig = fromBase64UrlBytes(providedSigStr);
      if (!providedSig) return false;

      const expectedSigStr = await signPayload(body);
      const expectedSig = fromBase64UrlBytes(expectedSigStr);
      if (!expectedSig || providedSig.length !== expectedSig.length) return false;

      let diff = 0;
      for (let i = 0; i < providedSig.length; i++) {
        diff |= providedSig[i] ^ expectedSig[i];
      }
      if (diff !== 0) return false;

      const rawBody = fromBase64UrlBytes(body);
      if (!rawBody) return false;
      try {
        const claims = JSON.parse(new TextDecoder().decode(rawBody)) as {
          sub?: string;
          exp?: number;
        };
        if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) return false;
        const nowSec = Math.floor(now() / 1000);
        if (nowSec >= claims.exp) return false;
        if (expectedSubject !== undefined && claims.sub !== expectedSubject) return false;
        return true;
      } catch {
        return false;
      }
    },
  };
}

export interface CreateActionRegistryOptions<TContext = Record<string, unknown>> {
  actions?: Array<ActionDefinition<any, any, TContext>>;
  createScope?: (request?: Request) => DataScopeLike | Promise<DataScopeLike>;
  createContext?: (request?: Request, scope?: DataScopeLike) => TContext | Promise<TContext>;
  authenticate?: (
    request?: Request,
    headers?: Record<string, string>
  ) => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
  exposeErrors?: boolean;
  allowedRedirectOrigins?: readonly string[];
}

export interface ExecuteActionInput<TContext = Record<string, unknown>> {
  request?: Request;
  headers?: Record<string, string>;
  user?: Record<string, unknown>;
  locals?: Partial<TContext>;
  signal?: AbortSignal;
  formData?: FormData;
}

export interface ActionRegistry<TContext = Record<string, unknown>> {
  register<TInput, TOutput>(
    action: ActionDefinition<TInput, TOutput, TContext>
  ): ActionRegistry<TContext>;
  get(id: string): ActionDefinition<any, any, TContext> | undefined;
  listManifest(): ActionManifestItem[];
  execute<TInput = unknown, TOutput = unknown>(
    id: string,
    rawInput: TInput,
    execOpts?: ExecuteActionInput<TContext>
  ): Promise<ActionExecutionResult<TOutput>>;
}

function isActionOutcome(v: unknown): v is ActionOutcome<unknown> {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as { $$typeof?: unknown }).$$typeof === 'valdevra.action.outcome'
  );
}

export function createActionRegistry<TContext = Record<string, unknown>>(
  options: CreateActionRegistryOptions<TContext> = {}
): ActionRegistry<TContext> {
  const actions = new Map<string, ActionDefinition<any, any, TContext>>();
  for (const act of options.actions ?? []) {
    actions.set(act.id, act);
  }

  const registry: ActionRegistry<TContext> = {
    register(action) {
      actions.set(action.id, action);
      return registry;
    },
    get(id) {
      return actions.get(id.trim());
    },
    listManifest() {
      return Array.from(actions.values()).map((a) => ({
        id: a.id,
        method: a.method ?? 'POST',
        ...(a.summary ? { summary: a.summary } : {}),
        authRequired: Boolean(a.authRequired || (a.requiredPermissions?.length ?? 0) > 0),
        requiredPermissions: [...(a.requiredPermissions ?? [])],
        csrf: a.csrf ?? true,
        tags: [...(a.tags ?? [])],
      }));
    },
    async execute<TInput = unknown, TOutput = unknown>(
      id: string,
      rawInput: TInput,
      execOpts: ExecuteActionInput<TContext> = {}
    ): Promise<ActionExecutionResult<TOutput>> {
      const action = actions.get(id.trim());
      if (!action) {
        return {
          ok: false,
          actionId: id,
          status: 404,
          error: `Unknown server action "${id}"`,
          revalidatedTags: [],
        };
      }

      const headers: Record<string, string> = {};
      if (execOpts.request) {
        execOpts.request.headers.forEach((v, k) => {
          const lower = k.toLowerCase();
          if (!UNSAFE_OBJECT_KEYS.has(lower)) {
            Object.defineProperty(headers, lower, {
              value: v,
              enumerable: true,
              writable: true,
              configurable: true,
            });
          }
        });
      }
      if (execOpts.headers) {
        for (const [k, v] of Object.entries(execOpts.headers)) {
          const lower = k.toLowerCase();
          if (!UNSAFE_OBJECT_KEYS.has(lower)) {
            Object.defineProperty(headers, lower, {
              value: v,
              enumerable: true,
              writable: true,
              configurable: true,
            });
          }
        }
      }

      let scope: DataScopeLike | undefined;
      try {
        if (options.createScope) {
          scope = await options.createScope(execOpts.request);
        }

        let user = execOpts.user;
        if (!user && options.authenticate) {
          const authUser = await options.authenticate(execOpts.request, headers);
          if (authUser) user = authUser;
        }

        if ((action.authRequired || (action.requiredPermissions?.length ?? 0) > 0) && !user) {
          return {
            ok: false,
            actionId: action.id,
            status: 401,
            error: `Authentication required for action "${action.id}"`,
            revalidatedTags: [],
          };
        }

        if (action.requiredPermissions && action.requiredPermissions.length > 0) {
          const rawPerms = user?.permissions;
          const granted = new Set(
            Array.isArray(rawPerms) ? rawPerms.map((p) => String(p)) : []
          );
          const missing = action.requiredPermissions.filter((p) => !granted.has(p));
          if (missing.length > 0) {
            return {
              ok: false,
              actionId: action.id,
              status: 403,
              error: `Missing required permissions: ${missing.join(', ')}`,
              revalidatedTags: [],
            };
          }
        }

        const baseLocals = options.createContext
          ? await options.createContext(execOpts.request, scope)
          : ({} as TContext);
        const mergedLocals = {
          ...sanitizeObjectKeys(baseLocals),
          ...sanitizeObjectKeys(execOpts.locals),
        } as TContext;

        const tagSet = new Set<string>(action.tags ?? []);
        const controller = new AbortController();
        const onOuterAbort = () => controller.abort(execOpts.signal?.reason ?? new Error('Aborted'));
        if (execOpts.signal) {
          if (execOpts.signal.aborted) {
            return {
              ok: false,
              actionId: action.id,
              status: 499,
              error: `Action "${action.id}" aborted`,
              revalidatedTags: [],
            };
          }
          execOpts.signal.addEventListener('abort', onOuterAbort, { once: true });
        }

        const ctx: ActionContext<TContext> = {
          actionId: action.id,
          request: execOpts.request,
          scope,
          container: resolveScopeContainer(scope),
          locals: mergedLocals,
          user,
          headers,
          signal: controller.signal,
          formData: execOpts.formData,
          redirect(to, status = 303) {
            return {
              $$typeof: 'valdevra.action.outcome',
              ok: true,
              status,
              redirectTo: to,
              redirectStatus: status,
            };
          },
          fail(status, message, fieldErrors) {
            return {
              $$typeof: 'valdevra.action.outcome',
              ok: false,
              status,
              error: message,
              fieldErrors,
            };
          },
          invalidateTags(...tags) {
            for (const t of tags) {
              const clean = t.trim();
              if (clean) tagSet.add(clean);
            }
          },
        };

        try {
          if (action.authorize) {
            const allowed = await action.authorize(ctx);
            if (!allowed) {
              return {
                ok: false,
                actionId: action.id,
                status: 403,
                error: `Action "${action.id}" is forbidden`,
                revalidatedTags: [],
              };
            }
          }

          let validatedInput: unknown = rawInput;
          if (action.inputSchema) {
            const parsedIn = await adaptSchema(action.inputSchema).safeParseAsync(rawInput);
            if (!parsedIn.success) {
              return {
                ok: false,
                actionId: action.id,
                status: 400,
                error: `Validation failed for action "${action.id}"`,
                issues: parsedIn.errors,
                fieldErrors: issuesToFieldErrors(parsedIn.errors),
                revalidatedTags: [],
              };
            }
            validatedInput = parsedIn.data;
          }

          const rawResult = await action.handler(validatedInput, ctx);

          if (isActionOutcome(rawResult)) {
            if (rawResult.redirectTo) {
              const safe = isSafeRedirectTarget(rawResult.redirectTo, {
                allowedOrigins: options.allowedRedirectOrigins,
              });
              if (!safe) {
                return {
                  ok: false,
                  actionId: action.id,
                  status: 400,
                  error: `Unsafe redirect target blocked: "${rawResult.redirectTo}"`,
                  revalidatedTags: [],
                };
              }
            }
            if (rawResult.revalidatedTags) {
              for (const t of rawResult.revalidatedTags) tagSet.add(t);
            }
            return {
              ok: rawResult.ok,
              actionId: action.id,
              status: rawResult.status,
              data: rawResult.data as TOutput | undefined,
              error: rawResult.error,
              fieldErrors: rawResult.fieldErrors,
              redirectTo: rawResult.redirectTo,
              redirectStatus: rawResult.redirectStatus,
              revalidatedTags: rawResult.ok ? Array.from(tagSet) : [],
            };
          }

          let validatedOut = rawResult as TOutput;
          if (action.outputSchema) {
            const parsedOut = await adaptSchema(action.outputSchema).safeParseAsync(rawResult);
            if (!parsedOut.success) {
              return {
                ok: false,
                actionId: action.id,
                status: 500,
                error: `Server action "${action.id}" output schema violation`,
                issues: parsedOut.errors,
                revalidatedTags: [],
              };
            }
            validatedOut = parsedOut.data as TOutput;
          }

          return {
            ok: true,
            actionId: action.id,
            status: 200,
            data: validatedOut,
            revalidatedTags: Array.from(tagSet),
          };
        } finally {
          if (execOpts.signal) {
            execOpts.signal.removeEventListener('abort', onOuterAbort);
          }
        }
      } catch (err) {
        if (err instanceof ValdevraDataError) {
          return {
            ok: false,
            actionId: action.id,
            status: err.status,
            error: err.message,
            issues: err.issues,
            fieldErrors: err.fieldErrors,
            revalidatedTags: [],
          };
        }
        return {
          ok: false,
          actionId: action.id,
          status: 500,
          error:
            options.exposeErrors && err instanceof Error
              ? err.message
              : 'Server action execution failed',
          revalidatedTags: [],
        };
      } finally {
        if (scope) {
          await scope.dispose();
        }
      }
    },
  };

  return registry;
}

// ---------------------------------------------------------------------------
// 5. Web Fetch HTTP Dispatchers (Actions + Data Loaders + Form Enhancement)
// ---------------------------------------------------------------------------

export interface CreateActionHandlerOptions<TContext = Record<string, unknown>> {
  basePath?: string;
  maxBodyBytes?: number;
  csrfManager?: ActionCsrfManager;
  requireCsrf?: boolean;
  allowedOrigins?: readonly string[];
  onRevalidateTag?: (tag: string) => Promise<void> | void;
  defaultRedirectPath?: string;
  locals?: Partial<TContext>;
}

function appendFormValue(target: Record<string, unknown>, rawKey: string, val: unknown): void {
  const key = rawKey.trim();
  if (!key || UNSAFE_OBJECT_KEYS.has(key)) return;
  const existing = Object.prototype.hasOwnProperty.call(target, key) ? target[key] : undefined;
  if (existing === undefined) {
    Object.defineProperty(target, key, {
      value: val,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  } else if (Array.isArray(existing)) {
    existing.push(val);
  } else {
    target[key] = [existing, val];
  }
}

function isSameOriginUrl(rawHeader: string | null, expectedOrigin: string): boolean {
  if (!rawHeader) return false;
  try {
    return new URL(rawHeader).origin === expectedOrigin;
  } catch {
    return false;
  }
}

async function readLimitedText(request: Request, maxBodyBytes: number): Promise<string> {
  const safeLimit = sanitizeFiniteInt(maxBodyBytes, 1_048_576, 1);
  const contentLength = request.headers.get('content-length');
  if (contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > safeLimit) {
      throw new ValdevraDataError(
        'PAYLOAD_TOO_LARGE',
        `Action body exceeds maxBodyBytes (${safeLimit})`,
        413
      );
    }
  }
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let totalBytes = 0;
    let text = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > safeLimit) {
          await reader.cancel().catch(() => {});
          throw new ValdevraDataError(
            'PAYLOAD_TOO_LARGE',
            `Action body exceeds maxBodyBytes (${safeLimit})`,
            413
          );
        }
        text += decoder.decode(value, { stream: true });
      }
    }
    text += decoder.decode();
    return text;
  }
  const buf = await request.arrayBuffer();
  if (buf.byteLength > safeLimit) {
    throw new ValdevraDataError(
      'PAYLOAD_TOO_LARGE',
      `Action body exceeds maxBodyBytes (${safeLimit})`,
      413
    );
  }
  return new TextDecoder().decode(buf);
}

function safeDecodeUriSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export function createActionHandler<TContext = Record<string, unknown>>(
  registry: ActionRegistry<TContext>,
  options: CreateActionHandlerOptions<TContext> = {}
): (request: Request) => Promise<Response> {
  const basePath = (options.basePath ?? '/_valdevra/actions').replace(/\/+$/, '');
  const maxBodyBytes = sanitizeFiniteInt(options.maxBodyBytes, 1_048_576, 1);
  const requireCsrf = options.requireCsrf ?? true;

  return async (request: Request): Promise<Response> => {
    let url: URL;
    try {
      url = new URL(request.url, 'http://valdevra.local');
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid request URL' }), {
        status: 400,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    const method = request.method.toUpperCase();
    const accept = (request.headers.get('accept') ?? '').toLowerCase();
    const isWireAccept = accept.includes('application/vnd.valdevra.wire+json');
    const isJsonAccept =
      isWireAccept ||
      accept.includes('application/json') ||
      request.headers.get('x-valdevra-action-mode') === 'fetch';

    const respondJson = (res: ActionExecutionResult<unknown>): Response => {
      const headers: Record<string, string> = {
        'cache-control': 'no-store',
        'content-type': isWireAccept
          ? 'application/vnd.valdevra.wire+json; charset=utf-8'
          : 'application/json; charset=utf-8',
      };
      if (res.redirectTo) {
        headers['x-valdevra-action-redirect'] = res.redirectTo;
      }
      if (isWireAccept) {
        return new Response(serializeWireData(res), {
          status: res.redirectTo ? 200 : res.status,
          headers,
        });
      }
      return new Response(JSON.stringify(res), {
        status: res.redirectTo ? 200 : res.status,
        headers,
      });
    };

    if (method === 'GET' && url.pathname === basePath) {
      return new Response(JSON.stringify({ actions: registry.listManifest() }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH' && method !== 'DELETE') {
      return new Response(
        JSON.stringify({ ok: false, error: `Method ${method} not allowed` }),
        {
          status: 405,
          headers: {
            allow: 'GET, POST, PUT, PATCH, DELETE',
            'content-type': 'application/json; charset=utf-8',
          },
        }
      );
    }

    let actionId = request.headers.get('x-valdevra-action') ?? url.searchParams.get('action') ?? '';
    if (!actionId && url.pathname.startsWith(`${basePath}/`)) {
      const decodedId = safeDecodeUriSegment(url.pathname.slice(basePath.length + 1));
      if (decodedId === null) {
        return new Response(JSON.stringify({ ok: false, error: 'Malformed action ID' }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      actionId = decodedId;
    }

    let rawInput: unknown = {};
    let extractedCsrf = request.headers.get('x-valdevra-csrf') ?? '';
    let formDataObj: FormData | undefined;
    const contentType = (request.headers.get('content-type') ?? '').toLowerCase();

    try {
      if (contentType.includes('multipart/form-data')) {
        const contentLength = request.headers.get('content-length');
        if (contentLength && Number(contentLength) > maxBodyBytes) {
          throw new ValdevraDataError('PAYLOAD_TOO_LARGE', 'FormData exceeds limit', 413);
        }
        formDataObj = await request.formData();
        const obj: Record<string, unknown> = {};
        let totalSize = 0;
        for (const [k, v] of formDataObj.entries()) {
          totalSize += k.length + (typeof v === 'string' ? v.length : v.size);
          if (totalSize > maxBodyBytes) {
            throw new ValdevraDataError('PAYLOAD_TOO_LARGE', 'Multipart payload exceeds limit', 413);
          }
          if (k === '__valdevra_action' && typeof v === 'string' && !actionId) {
            actionId = v;
            continue;
          }
          if ((k === '__valdevra_csrf' || k === '_csrf') && typeof v === 'string' && !extractedCsrf) {
            extractedCsrf = v;
            continue;
          }
          appendFormValue(obj, k, v);
        }
        rawInput = obj;
      } else if (contentType.includes('application/x-www-form-urlencoded')) {
        const rawText = await readLimitedText(request, maxBodyBytes);
        const params = new URLSearchParams(rawText);
        const obj: Record<string, unknown> = {};
        for (const [k, v] of params.entries()) {
          if (k === '__valdevra_action' && !actionId) {
            actionId = v;
            continue;
          }
          if ((k === '__valdevra_csrf' || k === '_csrf') && !extractedCsrf) {
            extractedCsrf = v;
            continue;
          }
          appendFormValue(obj, k, v);
        }
        rawInput = obj;
      } else if (
        contentType === '' ||
        contentType.includes('application/json') ||
        contentType.includes('application/vnd.valdevra.wire+json')
      ) {
        const rawText = await readLimitedText(request, maxBodyBytes);
        if (rawText.trim()) {
          if (contentType.includes('application/vnd.valdevra.wire+json')) {
            rawInput = deserializeWireData(rawText);
          } else {
            const sanitizeActionJson = (value: unknown, depth = 0): unknown => {
              if (depth > 32 || value === null || typeof value !== 'object') return value;
              if (Array.isArray(value)) return value.map((item) => sanitizeActionJson(item, depth + 1));
              const clean: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
                if (UNSAFE_OBJECT_KEYS.has(k)) continue;
                Object.defineProperty(clean, k, {
                  value: sanitizeActionJson(v, depth + 1),
                  enumerable: true,
                  writable: true,
                  configurable: true,
                });
              }
              return clean;
            };
            const parsed = sanitizeActionJson(JSON.parse(rawText)) as Record<string, unknown>;
            if (
              parsed &&
              typeof parsed === 'object' &&
              (parsed as { $vwf?: unknown }).$vwf === 1 &&
              Array.isArray((parsed as { pool?: unknown }).pool)
            ) {
              rawInput = deserializeWireData(parsed as unknown as WirePayloadEnvelope);
            } else {
              rawInput = parsed;
            }
          }
          if (
            typeof rawInput === 'object' &&
            rawInput !== null &&
            '__valdevra_csrf' in rawInput &&
            typeof (rawInput as { __valdevra_csrf?: unknown }).__valdevra_csrf === 'string' &&
            !extractedCsrf
          ) {
            extractedCsrf = (rawInput as { __valdevra_csrf: string }).__valdevra_csrf;
          }
        }
      } else {
        throw new ValdevraDataError(
          'UNSUPPORTED_MEDIA_TYPE',
          `Unsupported content-type "${contentType}"`,
          415
        );
      }
    } catch (err) {
      if (err instanceof ValdevraDataError) {
        return respondJson({
          ok: false,
          actionId,
          status: err.status,
          error: err.message,
          revalidatedTags: [],
        });
      }
      return respondJson({
        ok: false,
        actionId,
        status: 400,
        error: 'Malformed action request payload',
        revalidatedTags: [],
      });
    }

    const actionDef = registry.get(actionId);
    if (!actionDef) {
      return respondJson({
        ok: false,
        actionId,
        status: 404,
        error: `Unknown server action "${actionId}"`,
        revalidatedTags: [],
      });
    }

    if ((actionDef.method ?? 'POST') !== method) {
      return respondJson({
        ok: false,
        actionId: actionDef.id,
        status: 405,
        error: `Action "${actionDef.id}" requires ${actionDef.method ?? 'POST'}`,
        revalidatedTags: [],
      });
    }

    if (requireCsrf && actionDef.csrf !== false) {
      const originHeader = request.headers.get('origin');
      const refererHeader = request.headers.get('referer');
      const hasCustomFetchHeader = Boolean(request.headers.get('x-requested-with'));
      const allowedOrigins = new Set([url.origin, ...(options.allowedOrigins ?? [])]);

      let originOk = false;
      if (originHeader) {
        try {
          originOk = allowedOrigins.has(new URL(originHeader).origin);
        } catch {
          originOk = false;
        }
      } else if (refererHeader) {
        originOk = Array.from(allowedOrigins).some((orig) => isSameOriginUrl(refererHeader, orig));
      } else if (hasCustomFetchHeader) {
        originOk = true;
      }

      let tokenOk = true;
      if (options.csrfManager) {
        tokenOk = extractedCsrf ? await options.csrfManager.verifyToken(extractedCsrf) : false;
      }

      if ((!originOk && !tokenOk) || (options.csrfManager && !tokenOk)) {
        return respondJson({
          ok: false,
          actionId: actionDef.id,
          status: 403,
          error: 'CSRF verification failed for server action',
          revalidatedTags: [],
        });
      }
    }

    const result = await registry.execute(actionDef.id, rawInput, {
      request,
      locals: options.locals,
      formData: formDataObj,
    });

    if (result.ok && options.onRevalidateTag) {
      for (const tag of result.revalidatedTags) {
        await options.onRevalidateTag(tag);
      }
    }

    if (!isJsonAccept) {
      let target = result.redirectTo;
      if (!target) {
        const ref = request.headers.get('referer');
        if (ref) {
          try {
            const refUrl = new URL(ref);
            if (refUrl.origin === url.origin) {
              target = `${refUrl.pathname}${refUrl.search}`;
            }
          } catch {
            // ignore
          }
        }
      }
      if (!target || !isSafeRedirectTarget(target, { allowedOrigins: options.allowedOrigins })) {
        const defaultTarget = options.defaultRedirectPath ?? '/';
        target = isSafeRedirectTarget(defaultTarget, { allowedOrigins: options.allowedOrigins })
          ? defaultTarget
          : '/';
      }
      if (!result.ok && !result.redirectTo) {
        const u = new URL(target, url.origin);
        u.searchParams.set('__action_error', result.error ?? 'Action failed');
        target = `${u.pathname}${u.search}`;
      }
      return new Response(null, {
        status: result.redirectStatus ?? 303,
        headers: {
          location: target,
          'cache-control': 'no-store',
        },
      });
    }

    return respondJson(result);
  };
}

export interface CreateDataLoaderHandlerOptions {
  basePath?: string;
  scope?: DataScopeLike;
  exposeErrors?: boolean;
}

export function createDataLoaderHandler(
  loaders: readonly DataLoaderDefinition<any, any>[] | Record<string, DataLoaderDefinition<any, any>>,
  options: CreateDataLoaderHandlerOptions = {}
): (request: Request) => Promise<Response> {
  const map = new Map<string, DataLoaderDefinition<any, any>>();
  if (Array.isArray(loaders)) {
    for (const l of loaders) map.set(l.id, l);
  } else {
    for (const l of Object.values(loaders)) map.set(l.id, l);
  }
  const basePath = (options.basePath ?? '/_valdevra/data').replace(/\/+$/, '');

  const sanitizeLoaderJson = (value: unknown, depth = 0): unknown => {
    if (depth > 32 || value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((item) => sanitizeLoaderJson(item, depth + 1));
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
      Object.defineProperty(clean, k, {
        value: sanitizeLoaderJson(v, depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return clean;
  };

  return async (request: Request): Promise<Response> => {
    let url: URL;
    try {
      url = new URL(request.url, 'http://valdevra.local');
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid request URL' }), {
        status: 400,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'POST') {
      return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
        status: 405,
        headers: { allow: 'GET, POST', 'content-type': 'application/json; charset=utf-8' },
      });
    }

    let loaderId = url.searchParams.get('loader') ?? '';
    if (!loaderId && url.pathname.startsWith(`${basePath}/`)) {
      const decodedId = safeDecodeUriSegment(url.pathname.slice(basePath.length + 1));
      if (decodedId === null) {
        return new Response(JSON.stringify({ ok: false, error: 'Malformed loader ID' }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      loaderId = decodedId;
    }
    const loader = map.get(loaderId);
    if (!loader) {
      return new Response(JSON.stringify({ ok: false, error: `Unknown data loader "${loaderId}"` }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    let rawInput: unknown = {};
    if (method === 'GET') {
      const inputJson = url.searchParams.get('input');
      if (inputJson) {
        try {
          rawInput = sanitizeLoaderJson(JSON.parse(inputJson));
        } catch {
          return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON input query parameter' }), {
            status: 400,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
      } else {
        const qObj: Record<string, string> = {};
        url.searchParams.forEach((v, k) => {
          if (k !== 'loader' && k !== 'stream' && !UNSAFE_OBJECT_KEYS.has(k)) {
            Object.defineProperty(qObj, k, {
              value: v,
              enumerable: true,
              writable: true,
              configurable: true,
            });
          }
        });
        rawInput = Object.keys(qObj).length > 0 ? qObj : undefined;
      }
    } else {
      try {
        const text = await readLimitedText(request, 1_048_576);
        rawInput = text.trim() ? sanitizeLoaderJson(JSON.parse(text)) : undefined;
      } catch (err) {
        const status = err instanceof ValdevraDataError ? err.status : 400;
        return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON loader input' }), {
          status,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
    }

    if (loader.inputSchema) {
      const parsed = await adaptSchema(loader.inputSchema).safeParseAsync(rawInput);
      if (!parsed.success) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: `Validation failed for loader "${loader.id}"`,
            issues: parsed.errors,
            fieldErrors: issuesToFieldErrors(parsed.errors),
          }),
          { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' } }
        );
      }
      rawInput = parsed.data;
    }

    try {
      const output = await loader.run({
        loaderId: loader.id,
        input: rawInput,
        signal: request.signal,
        request,
        scope: options.scope,
        container: resolveScopeContainer(options.scope),
        locals: {},
      });

      if (isDeferredDataEnvelope(output)) {
        const streamed = streamDeferredData(output, {
          signal: request.signal,
          exposeErrors: options.exposeErrors,
        });
        return new Response(streamed.stream, {
          status: 200,
          headers: streamed.headers,
        });
      }

      const accept = (request.headers.get('accept') ?? '').toLowerCase();
      if (accept.includes('application/vnd.valdevra.wire+json')) {
        return new Response(serializeWireData({ ok: true, loaderId: loader.id, data: output }), {
          status: 200,
          headers: {
            'content-type': 'application/vnd.valdevra.wire+json; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      }
      return new Response(JSON.stringify({ ok: true, loaderId: loader.id, data: output }), {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({
          ok: false,
          loaderId: loader.id,
          error:
            options.exposeErrors && err instanceof Error
              ? err.message
              : 'Data loader execution failed',
        }),
        { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }
  };
}

// ---------------------------------------------------------------------------
// 6. Client Action Caller, Stateful Action Runner & Form Integration
// ---------------------------------------------------------------------------

export type ActionRunnerStatus = 'idle' | 'pending' | 'success' | 'error';

export interface ActionCallOptions {
  signal?: AbortSignal;
  retry?: DataRetryPolicy;
  csrfToken?: string;
  onOptimistic?: () => (() => void) | void;
  onRollback?: (err: unknown) => void;
  revalidateTags?: readonly string[];
  followRedirect?: boolean;
  wire?: boolean;
}

export interface ActionRunnerSnapshot<TOutput = unknown> {
  actionId: string;
  status: ActionRunnerStatus;
  isPending: boolean;
  pendingCount: number;
  data: TOutput | undefined;
  error: string | null;
  fieldErrors: Record<string, string>;
  issues: ValidationIssue[];
}

export interface ActionRunner<TInput = unknown, TOutput = unknown> {
  readonly actionId: string;
  readonly status: Signal<ActionRunnerStatus>;
  readonly isPending: ComputedSignal<boolean>;
  readonly pendingCount: Signal<number>;
  readonly data: Signal<TOutput | undefined>;
  readonly error: Signal<string | null>;
  readonly fieldErrors: Signal<Record<string, string>>;
  readonly issues: Signal<ValidationIssue[]>;
  run(input: TInput, opts?: ActionCallOptions): Promise<ActionExecutionResult<TOutput>>;
  abort(): void;
  reset(): void;
  snapshot(): ActionRunnerSnapshot<TOutput>;
  subscribe(listener: (snap: ActionRunnerSnapshot<TOutput>) => void): () => void;
}

export interface ActionFormRouterAdapter {
  submitAction<T = unknown, TBody = unknown>(
    path: string,
    body?: TBody,
    opts?: { revalidate?: boolean }
  ): Promise<RouteActionResult<T>>;
}

export interface CreateActionClientOptions {
  basePath?: string;
  baseOrigin?: string;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  csrfToken?: string;
  dataClient?: DataClient;
  router?: {
    invalidateTag(tag: string): number;
    navigate?(path: string): Promise<unknown>;
  };
  useWireProtocol?: boolean;
}

export interface ActionClient {
  call<TInput = unknown, TOutput = unknown>(
    action: ActionClientTarget<TInput, TOutput>,
    input: TInput,
    opts?: ActionCallOptions
  ): Promise<ActionExecutionResult<TOutput>>;
  createRunner<TInput = unknown, TOutput = unknown>(
    action: ActionClientTarget<TInput, TOutput>,
    defaults?: ActionCallOptions
  ): ActionRunner<TInput, TOutput>;
  toFormRouterAdapter(): ActionFormRouterAdapter;
  setCsrfToken(token: string | undefined): void;
}

export function createActionClient(options: CreateActionClientOptions = {}): ActionClient {
  const basePath = (options.basePath ?? '/_valdevra/actions').replace(/\/+$/, '');
  const baseOrigin = options.baseOrigin ?? 'http://valdevra.local';
  const fetchFn =
    options.fetch ??
    ((input: string, init?: RequestInit) => globalThis.fetch(input, init));
  let defaultCsrf = options.csrfToken;

  function resolveRef(
    target: ActionClientTarget<any, any>
  ): { id: string; path: string; method: string } {
    if (typeof target === 'string') {
      return {
        id: target,
        path: `${basePath}/${encodeURIComponent(target)}`,
        method: 'POST',
      };
    }
    if (typeof target === 'function') {
      const id = target.id?.trim();
      if (!id) {
        throw new ValdevraDataError(
          'ACTION_VALIDATION_ERROR',
          'Server action function references must include an id',
          400
        );
      }
      return {
        id,
        path: target.path ?? `${basePath}/${encodeURIComponent(id)}`,
        method: target.method ?? 'POST',
      };
    }
    if (target.$$typeof === 'valdevra.action.ref') {
      return { id: target.id, path: target.path, method: target.method };
    }
    return {
      id: target.id,
      path: `${basePath}/${encodeURIComponent(target.id)}`,
      method: target.method ?? 'POST',
    };
  }

  async function syncRevalidation(tags: readonly string[]): Promise<void> {
    if (tags.length === 0) return;
    if (options.dataClient) {
      await options.dataClient.invalidateTags(tags);
    }
    if (options.router) {
      for (const tag of tags) {
        options.router.invalidateTag(tag);
      }
    }
  }

  async function call<TInput = unknown, TOutput = unknown>(
    action: string | ActionClientRef<TInput, TOutput> | ActionDefinition<TInput, TOutput, any>,
    input: TInput,
    callOpts: ActionCallOptions = {}
  ): Promise<ActionExecutionResult<TOutput>> {
    const ref = resolveRef(action);
    const useWire = callOpts.wire ?? options.useWireProtocol ?? false;
    const optimisticUndo = callOpts.onOptimistic?.();

    const invokeOnce = async (): Promise<ActionExecutionResult<TOutput>> => {
      const targetUrl = /^https?:\/\//i.test(ref.path)
        ? ref.path
        : `${baseOrigin}${ref.path.startsWith('/') ? ref.path : `/${ref.path}`}`;

      const isFormDataBody = typeof FormData !== 'undefined' && input instanceof FormData;
      const headers: Record<string, string> = {
        accept: useWire ? 'application/vnd.valdevra.wire+json' : 'application/json',
        'x-requested-with': 'ValdevraActionClient',
        'x-valdevra-action-mode': 'fetch',
        'x-valdevra-action': ref.id,
        ...(callOpts.csrfToken ?? defaultCsrf
          ? { 'x-valdevra-csrf': String(callOpts.csrfToken ?? defaultCsrf) }
          : {}),
      };

      let body: BodyInit | undefined;
      if (isFormDataBody) {
        body = input as FormData;
      } else if (useWire) {
        headers['content-type'] = 'application/vnd.valdevra.wire+json; charset=utf-8';
        body = serializeWireData(input ?? {});
      } else {
        headers['content-type'] = 'application/json; charset=utf-8';
        body = JSON.stringify(input ?? {});
      }

      const response = await fetchFn(targetUrl, {
        method: ref.method,
        headers,
        body,
        signal: callOpts.signal,
      });

      const respCt = (response.headers.get('content-type') ?? '').toLowerCase();
      const rawText = await response.text();
      if (respCt.includes('application/vnd.valdevra.wire+json')) {
        return deserializeWireData<ActionExecutionResult<TOutput>>(rawText);
      }
      try {
        return JSON.parse(rawText) as ActionExecutionResult<TOutput>;
      } catch {
        throw new ValdevraDataError(
          'ACTION_EXECUTION_ERROR',
          `Invalid JSON action response (HTTP ${response.status})`,
          response.status || 502
        );
      }
    };

    try {
      const result = await runWithRetry(
        () => invokeOnce(),
        callOpts.retry,
        callOpts.signal
      );

      if (!result.ok) {
        if (typeof optimisticUndo === 'function') optimisticUndo();
        callOpts.onRollback?.(new Error(result.error ?? 'Action failed'));
        return result;
      }

      const tagsToSync = Array.from(
        new Set([...(result.revalidatedTags ?? []), ...(callOpts.revalidateTags ?? [])])
      );
      await syncRevalidation(tagsToSync);

      if (
        callOpts.followRedirect !== false &&
        result.redirectTo &&
        isSafeRedirectTarget(result.redirectTo) &&
        options.router?.navigate
      ) {
        await options.router.navigate(result.redirectTo);
      }

      return result;
    } catch (err) {
      if (typeof optimisticUndo === 'function') optimisticUndo();
      callOpts.onRollback?.(err);
      throw err;
    }
  }

  function createRunner<TInput = unknown, TOutput = unknown>(
    action: string | ActionClientRef<TInput, TOutput> | ActionDefinition<TInput, TOutput, any>,
    defaults: ActionCallOptions = {}
  ): ActionRunner<TInput, TOutput> {
    const ref = resolveRef(action);
    const statusSig = signal<ActionRunnerStatus>('idle', { name: `action:${ref.id}.status` });
    const pendingCountSig = signal<number>(0, { name: `action:${ref.id}.pendingCount` });
    const isPendingComp = computed(() => pendingCountSig.get() > 0, {
      name: `action:${ref.id}.isPending`,
    });
    const dataSig = signal<TOutput | undefined>(undefined, { name: `action:${ref.id}.data` });
    const errorSig = signal<string | null>(null, { name: `action:${ref.id}.error` });
    const fieldErrorsSig = signal<Record<string, string>>({}, {
      name: `action:${ref.id}.fieldErrors`,
    });
    const issuesSig = signal<ValidationIssue[]>([], { name: `action:${ref.id}.issues` });
    const listeners = new Set<(snap: ActionRunnerSnapshot<TOutput>) => void>();
    let activeAbort: AbortController | null = null;

    const snapshot = (): ActionRunnerSnapshot<TOutput> => ({
      actionId: ref.id,
      status: statusSig.peek(),
      isPending: pendingCountSig.peek() > 0,
      pendingCount: pendingCountSig.peek(),
      data: dataSig.peek(),
      error: errorSig.peek(),
      fieldErrors: fieldErrorsSig.peek(),
      issues: issuesSig.peek(),
    });

    const emitSnap = () => {
      const snap = snapshot();
      for (const l of listeners) l(snap);
    };

    async function run(
      input: TInput,
      runOpts: ActionCallOptions = {}
    ): Promise<ActionExecutionResult<TOutput>> {
      const mergedOpts: ActionCallOptions = { ...defaults, ...runOpts };
      const controller = new AbortController();
      activeAbort = controller;

      const onOuter = () => controller.abort(mergedOpts.signal?.reason ?? new Error('Aborted'));
      if (mergedOpts.signal) {
        if (mergedOpts.signal.aborted) {
          controller.abort();
        } else {
          mergedOpts.signal.addEventListener('abort', onOuter, { once: true });
        }
      }

      batch(() => {
        pendingCountSig.set((n) => n + 1);
        statusSig.set('pending');
        errorSig.set(null);
        fieldErrorsSig.set({});
        issuesSig.set([]);
      });
      emitSnap();

      try {
        const res = await call<TInput, TOutput>(action, input, {
          ...mergedOpts,
          signal: controller.signal,
        });
        batch(() => {
          pendingCountSig.set((n) => Math.max(0, n - 1));
          if (res.ok) {
            dataSig.set(res.data);
            statusSig.set('success');
            errorSig.set(null);
            fieldErrorsSig.set({});
            issuesSig.set([]);
          } else {
            statusSig.set('error');
            errorSig.set(res.error ?? 'Action failed');
            fieldErrorsSig.set(res.fieldErrors ?? {});
            issuesSig.set(res.issues ?? []);
          }
        });
        emitSnap();
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        batch(() => {
          pendingCountSig.set((n) => Math.max(0, n - 1));
          statusSig.set('error');
          errorSig.set(msg);
        });
        emitSnap();
        return {
          ok: false,
          actionId: ref.id,
          status: 500,
          error: msg,
          revalidatedTags: [],
        };
      } finally {
        if (mergedOpts.signal) {
          mergedOpts.signal.removeEventListener('abort', onOuter);
        }
        if (activeAbort === controller) {
          activeAbort = null;
        }
      }
    }

    return {
      actionId: ref.id,
      status: statusSig,
      isPending: isPendingComp,
      pendingCount: pendingCountSig,
      data: dataSig,
      error: errorSig,
      fieldErrors: fieldErrorsSig,
      issues: issuesSig,
      run,
      abort() {
        if (activeAbort && !activeAbort.signal.aborted) {
          activeAbort.abort();
        }
      },
      reset() {
        if (activeAbort && !activeAbort.signal.aborted) {
          activeAbort.abort();
        }
        batch(() => {
          statusSig.set('idle');
          pendingCountSig.set(0);
          dataSig.set(undefined);
          errorSig.set(null);
          fieldErrorsSig.set({});
          issuesSig.set([]);
        });
        emitSnap();
      },
      snapshot,
      subscribe(listener) {
        listeners.add(listener);
        listener(snapshot());
        return () => listeners.delete(listener);
      },
    };
  }

  function toFormRouterAdapter(): ActionFormRouterAdapter {
    return {
      async submitAction<T = unknown, TBody = unknown>(
        path: string,
        body?: TBody
      ): Promise<RouteActionResult<T>> {
        const prefix = `${basePath}/`;
        const id = path.startsWith(prefix)
          ? (safeDecodeUriSegment(path.slice(prefix.length)) ?? path.slice(prefix.length))
          : path.replace(/^\/+/, '');
        const res = await call<TBody, T>(
          {
            $$typeof: 'valdevra.action.ref',
            id,
            path: path.startsWith('/') ? path : `${basePath}/${encodeURIComponent(id)}`,
            method: 'POST',
          },
          body as TBody
        );
        return {
          ok: res.ok,
          path,
          status: res.status,
          data: res.data,
          error: res.error,
          revalidated: null,
          redirectTo: res.redirectTo,
        };
      },
    };
  }

  return {
    call,
    createRunner,
    toFormRouterAdapter,
    setCsrfToken(token: string | undefined) {
      defaultCsrf = token;
    },
  };
}
