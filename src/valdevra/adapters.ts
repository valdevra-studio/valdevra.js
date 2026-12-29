import type { LogLevel } from './env.ts';
import { CONTROL_CHAR_RE, HTTP_HEADER_TOKEN_RE, UNSAFE_KEYS } from './htmlInternals.ts';
import { isPlainObject as isPlain, MAX_SAFE_TIMER_MS, readHeaderCI, stringifyJsonStrict, toSafeString, utf8 } from './runtimeInternals.ts';
import type { NamedMiddleware } from './middleware.ts';
import { safeJsonParse } from './security.ts';
import type { SafeParseResult, Schema, ValidationIssue } from './validator.ts';

// ---------------------------------------------------------------------------
// 1. Logging Adapter (Pino, Winston, Console, or @valdevra/core createLogger)
// ---------------------------------------------------------------------------

export interface ValdevraLoggerAdapter {
  debug(message: string, context?: Record<string, unknown>): unknown;
  info(message: string, context?: Record<string, unknown>): unknown;
  warn(message: string, context?: Record<string, unknown>): unknown;
  error(message: string, context?: Record<string, unknown>): unknown;
  child?(bindings: Record<string, unknown>): ValdevraLoggerAdapter;
}

export interface PinoLikeLogger {
  level?: string;
  debug(objOrMsg: Record<string, unknown> | string, msg?: string): void;
  info(objOrMsg: Record<string, unknown> | string, msg?: string): void;
  warn(objOrMsg: Record<string, unknown> | string, msg?: string): void;
  error(objOrMsg: Record<string, unknown> | string, msg?: string): void;
  child?(bindings: Record<string, unknown>): PinoLikeLogger;
}

export interface WinstonLikeLogger {
  log(level: string, message: string, meta?: Record<string, unknown>): void;
  child?(options: Record<string, unknown>): WinstonLikeLogger;
}

function isWinstonLogger(
  target: ValdevraLoggerAdapter | PinoLikeLogger | WinstonLikeLogger
): target is WinstonLikeLogger {
  return 'log' in target && typeof target.log === 'function';
}

function isPinoLogger(
  target: ValdevraLoggerAdapter | PinoLikeLogger | WinstonLikeLogger
): target is PinoLikeLogger {
  return 'level' in target && 'info' in target && typeof target.info === 'function';
}

export function adaptLogger(
  target: ValdevraLoggerAdapter | PinoLikeLogger | WinstonLikeLogger,
  options: { style?: 'valdevra' | 'pino' | 'winston' } = {}
): ValdevraLoggerAdapter {
  if (!target || typeof target !== 'object') {
    throw new TypeError('Invalid logger');
  }
  const style =
    ((isPlain(options) ? options.style : undefined) as 'valdevra' | 'pino' | 'winston' | undefined) ??
    (isWinstonLogger(target) ? 'winston' : isPinoLogger(target) ? 'pino' : 'valdevra');

  const make = (
    emit: (level: LogLevel, msg: string, ctx?: Record<string, unknown>) => void,
    childFn?: (bindings: Record<string, unknown>) => ValdevraLoggerAdapter | PinoLikeLogger | WinstonLikeLogger
  ): ValdevraLoggerAdapter => ({
    debug: (m, c) => emit('debug', m, c),
    info: (m, c) => emit('info', m, c),
    warn: (m, c) => emit('warn', m, c),
    error: (m, c) => emit('error', m, c),
    child: childFn ? (b) => adaptLogger(childFn.call(target, b), { style }) : undefined,
  });

  if (style === 'winston') {
    const w = target as WinstonLikeLogger;
    return make((level, msg, ctx) => w.log(level, msg, ctx), w.child);
  }

  if (style === 'pino') {
    const p = target as PinoLikeLogger;
    return make(
      (level, msg, ctx) => (ctx && Object.keys(ctx).length > 0 ? p[level](ctx, msg) : p[level](msg)),
      p.child
    );
  }

  const vLogger = target as ValdevraLoggerAdapter;
  return make((level, msg, ctx) => vLogger[level](msg, ctx), vLogger.child);
}

export function createConsoleLoggerAdapter(minLevel: LogLevel = 'info'): ValdevraLoggerAdapter {
  const rank: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
  const minRank = rank[minLevel] ?? rank.info;
  const make = (base: Record<string, unknown> = {}): ValdevraLoggerAdapter => {
    const emit = (level: LogLevel, msg: string, ctx?: Record<string, unknown>) => {
      if (rank[level] >= minRank) console[level](msg, { ...base, ...ctx });
    };
    return {
      debug: (msg, ctx) => emit('debug', msg, ctx),
      info: (msg, ctx) => emit('info', msg, ctx),
      warn: (msg, ctx) => emit('warn', msg, ctx),
      error: (msg, ctx) => emit('error', msg, ctx),
      child: (bindings) => make({ ...base, ...bindings }),
    };
  };
  return make();
}

// ---------------------------------------------------------------------------
// 2. Validation Adapter (Standard Schema v1: Zod, Valibot, ArkType, @valdevra)
// ---------------------------------------------------------------------------

export interface StandardSchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>;
}

export type StandardSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<StandardSchemaIssue> };

export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown
    ) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output };
  };
}

export interface ZodLikeSchema<Output> {
  safeParse(
    input: unknown
  ):
    | { success: true; data: Output }
    | { success: false; error: { issues?: Array<{ path?: PropertyKey[]; message: string }> } };
}

export interface ValidationAdapter<Output> {
  readonly vendor: string;
  safeParseAsync(input: unknown): Promise<SafeParseResult<Output>>;
  parseAsync(input: unknown): Promise<Output>;
}

function formatStandardPath(
  path: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined
): string {
  if (!path || path.length === 0) return 'root';
  return path
    .map((segment) =>
      typeof segment === 'object' && segment !== null && 'key' in segment
        ? toSafeString(segment.key)
        : toSafeString(segment)
    )
    .join('.');
}

export function adaptSchema<T>(
  schema: Schema<T> | StandardSchemaV1<unknown, T> | ZodLikeSchema<T>
): ValidationAdapter<T> {
  if (!schema || typeof schema !== 'object') {
    throw new TypeError('Invalid schema');
  }
  if ('_type' in schema && typeof (schema as Schema<T>).safeParse === 'function') {
    const s = schema as Schema<T>;
    return {
      vendor: 'valdevra',
      async safeParseAsync(input: unknown) {
        return typeof s.safeParseAsync === 'function' ? s.safeParseAsync(input) : s.safeParse(input);
      },
      async parseAsync(input: unknown) {
        return typeof s.parseAsync === 'function' ? s.parseAsync(input) : s.parse(input);
      },
    };
  }

  const toErrors = (
    issues: ReadonlyArray<{ readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>; readonly message: string }>
  ): ValidationIssue[] =>
    issues.map((issue) => ({
      path: formatStandardPath(issue.path),
      message: issue.message,
      code: 'external_validation_error',
    }));

  const makeAdapter = (
    vendor: string,
    safeParseAsync: (input: unknown) => Promise<SafeParseResult<T>>
  ): ValidationAdapter<T> => ({
    vendor,
    safeParseAsync,
    async parseAsync(input: unknown): Promise<T> {
      const res = await safeParseAsync(input);
      if (!res.success) {
        throw new Error(res.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
      }
      return res.data;
    },
  });

  const failVal = (
    issues?: ReadonlyArray<{ readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>; readonly message: string }>
  ): SafeParseResult<T> => ({
    success: false,
    errors: toErrors(Array.isArray(issues) && issues.length ? issues : [{ path: [], message: 'Validation failed' }]),
  });

  if ('~standard' in schema && typeof (schema as { '~standard'?: { validate?: unknown } })['~standard']?.validate === 'function') {
    const std = (schema as StandardSchemaV1<unknown, T>)['~standard'];
    return makeAdapter(std.vendor, async (input) => {
      const result = await std.validate(input);
      if (!result || typeof result !== 'object') return failVal();
      return !result.issues
        ? { success: true, data: result.value }
        : Array.isArray(result.issues) && result.issues.length === 0
          ? { success: false, errors: [] }
          : failVal(result.issues);
    });
  }

  // Fallback: Zod-style .safeParse(input)
  const zodLike = schema as ZodLikeSchema<T>;
  if (typeof zodLike.safeParse !== 'function') {
    throw new TypeError('Invalid schema');
  }
  return makeAdapter('zod-compatible', async (input) => {
    const res = zodLike.safeParse(input);
    if (!res || typeof res !== 'object') return failVal();
    return res.success ? { success: true, data: res.data } : failVal(res.error?.issues);
  });
}

// ---------------------------------------------------------------------------
// 3. Cache Adapter (In-Memory LRU + Redis / External Key-Value Client Bridge)
// ---------------------------------------------------------------------------

export interface CacheAdapterStats {
  provider: string;
  entries: number;
  hits: number;
  misses: number;
  evictions: number;
  memoryBytes?: number;
  maxEntries?: number;
  maxMemoryBytes?: number;
}

export interface CacheAdapter {
  readonly provider: string;
  get<T = unknown>(key: string): Promise<T | null>;
  set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<boolean>;
  has(key: string): Promise<boolean>;
  clear?(): Promise<void>;
  mget?<T = unknown>(keys: readonly string[]): Promise<Array<T | null>>;
  mset?<T = unknown>(
    entries: ReadonlyArray<{ key: string; value: T; ttlSeconds?: number }>
  ): Promise<void>;
  delByPrefix?(prefix: string): Promise<number>;
  keys?(pattern?: string): Promise<string[]>;
  ttl?(key: string): Promise<number | null>;
  ping?(): Promise<boolean>;
  getStats?(): CacheAdapterStats;
  close?(): Promise<void> | void;
}

export interface RedisLikeClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: unknown[]): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  exists?(key: string): Promise<number>;
  mget?(...keys: string[]): Promise<Array<string | null>>;
  keys?(pattern: string): Promise<string[]>;
  scan?(
    cursor: string | number,
    ...args: unknown[]
  ): Promise<[string | number, string[]] | { cursor: string | number; keys: string[] }>;
  ttl?(key: string): Promise<number>;
  ping?(): Promise<string>;
  quit?(): Promise<unknown>;
}

export interface MemoryCacheAdapterOptions {
  maxEntries?: number;
  maxMemoryBytes?: number;
  cloneValues?: boolean;
  now?: () => number;
}

function approxAdapterValueBytes(value: unknown): number {
  if (value === null || value === undefined) return 8;
  if (typeof value === 'boolean') return 4;
  if (typeof value === 'number') return 8;
  if (typeof value === 'string') return value.length * 2 + 16;
  if (value instanceof Uint8Array) return value.byteLength + 16;
  if (value instanceof ArrayBuffer) return value.byteLength + 16;
  try {
    const serialized = JSON.stringify(value);
    return typeof serialized === 'string' ? serialized.length * 2 + 32 : 8;
  } catch {
    return 128;
  }
}

function matchWildcardPattern(value: string, pattern: string): boolean {
  if (pattern === '*' || pattern === '') return true;
  if (!pattern.includes('*')) return value === pattern;
  const parts = pattern.split('*');
  let cursor = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === '') continue;
    if (i === 0) {
      if (!value.startsWith(part)) return false;
      cursor = part.length;
    } else if (i === parts.length - 1) {
      return value.indexOf(part, cursor) !== -1 && value.endsWith(part);
    } else {
      const idx = value.indexOf(part, cursor);
      if (idx === -1) return false;
      cursor = idx + part.length;
    }
  }
  return true;
}

function normalizePositiveAdapterInt(value: number | undefined, fallback: number, min = 1): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(min, Math.floor(fallback));
  }
  const n = Math.floor(value);
  return n >= min ? n : Math.max(min, Math.floor(fallback));
}

export function createMemoryCacheAdapter(options: MemoryCacheAdapterOptions = {}): CacheAdapter {
  const maxEntries = normalizePositiveAdapterInt(options.maxEntries, 1000, 1);
  const maxMemoryBytes =
    options.maxMemoryBytes !== undefined &&
    Number.isFinite(options.maxMemoryBytes) &&
    options.maxMemoryBytes > 0
      ? Math.floor(options.maxMemoryBytes)
      : undefined;
  const cloneValues = options.cloneValues ?? false;
  const getNow = options.now ?? (() => Date.now());

  const store = new Map<string, { value: unknown; expiresAt: number | null; bytes: number }>();
  let totalBytes = 0;
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  const isExpired = (entry: { expiresAt: number | null }, nowMs: number): boolean =>
    entry.expiresAt !== null && nowMs >= entry.expiresAt;

  const maybeClone = <T>(val: T): T => {
    if (!cloneValues || val === null || typeof val !== 'object') return val;
    try {
      return structuredClone(val);
    } catch {
      return val;
    }
  };

  function removeEntry(key: string): boolean {
    const existing = store.get(key);
    if (!existing) return false;
    totalBytes = Math.max(0, totalBytes - existing.bytes);
    return store.delete(key);
  }

  function pruneExpiredInternal(nowMs = getNow()): number {
    let removed = 0;
    for (const [k, entry] of Array.from(store.entries())) {
      if (isExpired(entry, nowMs)) {
        removeEntry(k);
        removed += 1;
      }
    }
    return removed;
  }

  async function get<T = unknown>(key: string): Promise<T | null> {
    const nowMs = getNow();
    const entry = store.get(key);
    if (!entry) {
      misses += 1;
      return null;
    }
    if (isExpired(entry, nowMs)) {
      removeEntry(key);
      misses += 1;
      return null;
    }
    // LRU promotion on read
    store.delete(key);
    store.set(key, entry);
    hits += 1;
    return maybeClone(entry.value as T);
  }

  async function set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const storedVal = maybeClone(value);
    const bytes = key.length * 2 + approxAdapterValueBytes(storedVal);
    if (maxMemoryBytes !== undefined && bytes > maxMemoryBytes) {
      removeEntry(key);
      evictions += 1;
      return;
    }

    if (store.has(key)) {
      removeEntry(key);
    }

    const nowMs = getNow();
    if (store.size >= maxEntries || (maxMemoryBytes !== undefined && totalBytes + bytes > maxMemoryBytes)) {
      pruneExpiredInternal(nowMs);
    }

    while (
      store.size >= maxEntries ||
      (maxMemoryBytes !== undefined && store.size > 0 && totalBytes + bytes > maxMemoryBytes)
    ) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      removeEntry(oldestKey);
      evictions += 1;
    }

    const expiresAt =
      ttlSeconds !== undefined && Number.isFinite(ttlSeconds) && ttlSeconds > 0
        ? nowMs + Math.min(MAX_SAFE_TIMER_MS, ttlSeconds) * 1000
        : null;
    store.set(key, { value: storedVal, expiresAt, bytes });
    totalBytes += bytes;
  }

  async function del(key: string): Promise<boolean> {
    return removeEntry(key);
  }

  async function has(key: string): Promise<boolean> {
    const nowMs = getNow();
    const entry = store.get(key);
    if (!entry) return false;
    if (isExpired(entry, nowMs)) {
      removeEntry(key);
      return false;
    }
    return true;
  }

  return {
    provider: 'memory',
    get,
    set,
    del,
    has,
    async mget<T = unknown>(keys: readonly string[]): Promise<Array<T | null>> {
      if (!Array.isArray(keys)) return [];
      const out: Array<T | null> = [];
      for (const k of keys) {
        out.push(await get<T>(k));
      }
      return out;
    },
    async mset<T = unknown>(
      entries: ReadonlyArray<{ key: string; value: T; ttlSeconds?: number }>
    ): Promise<void> {
      if (!Array.isArray(entries)) return;
      for (const entry of entries) {
        await set(entry.key, entry.value, entry.ttlSeconds);
      }
    },
    async delByPrefix(prefix: string): Promise<number> {
      if (typeof prefix !== 'string') return 0;
      let removed = 0;
      for (const k of Array.from(store.keys())) {
        if (k.startsWith(prefix)) {
          if (removeEntry(k)) removed += 1;
        }
      }
      return removed;
    },
    async keys(pattern = '*'): Promise<string[]> {
      pruneExpiredInternal();
      return Array.from(store.keys()).filter((k) => matchWildcardPattern(k, pattern));
    },
    async ttl(key: string): Promise<number | null> {
      const nowMs = getNow();
      const entry = store.get(key);
      if (!entry) return null;
      if (isExpired(entry, nowMs)) {
        removeEntry(key);
        return null;
      }
      if (entry.expiresAt === null) return -1;
      return Math.max(0, Math.ceil((entry.expiresAt - nowMs) / 1000));
    },
    async ping(): Promise<boolean> {
      return true;
    },
    getStats(): CacheAdapterStats {
      pruneExpiredInternal();
      return {
        provider: 'memory',
        entries: store.size,
        hits,
        misses,
        evictions,
        memoryBytes: totalBytes,
        maxEntries,
        ...(maxMemoryBytes !== undefined ? { maxMemoryBytes } : {}),
      };
    },
    async clear(): Promise<void> {
      store.clear();
      totalBytes = 0;
    },
    close(): void {
      store.clear();
      totalBytes = 0;
    },
  };
}

export function adaptRedisLikeCache(
  client: RedisLikeClient,
  options: { prefix?: string; mode?: 'ioredis' | 'node-redis' } = {}
): CacheAdapter {
  const prefix = options.prefix ?? 'valdevra:';
  const mode = options.mode ?? 'ioredis';
  const qualify = (key: string) => `${prefix}${key}`;
  const stripPrefix = (fullKey: string) =>
    fullKey.startsWith(prefix) ? fullKey.slice(prefix.length) : fullKey;

  let hits = 0;
  let misses = 0;

  const parseRaw = <T>(raw: string | null): T | null => {
    if (raw === null || raw === undefined) return null;
    try {
      return safeJsonParse<T>(raw);
    } catch {
      return raw as unknown as T;
    }
  };

  async function scanKeysByPattern(qualifiedPattern: string): Promise<string[]> {
    if (typeof client.scan === 'function') {
      const found: string[] = [];
      const seenCursors = new Set<string>(['0']);
      let cursor: string | number = '0';
      let guard = 0;
      do {
        const res: [string | number, string[]] | { cursor: string | number; keys: string[] } =
          mode === 'node-redis'
            ? await client.scan(cursor, { MATCH: qualifiedPattern, COUNT: 100 })
            : await client.scan(cursor, 'MATCH', qualifiedPattern, 'COUNT', 100);
        if (!res || typeof res !== 'object') break;
        const nextCursor: string | number = Array.isArray(res) ? res[0] : res.cursor;
        const batch: string[] = Array.isArray(res) ? res[1] : res.keys;
        if (Array.isArray(batch)) {
          for (const key of batch) {
            if (typeof key === 'string') found.push(key);
          }
        }
        if (typeof nextCursor !== 'string' && typeof nextCursor !== 'number') break;
        const nextCursorKey = toSafeString(nextCursor);
        if (nextCursorKey === '0' || seenCursors.has(nextCursorKey)) break;
        seenCursors.add(nextCursorKey);
        cursor = nextCursor;
        guard += 1;
      } while (guard < 1000);
      return Array.from(new Set(found));
    }
    if (typeof client.keys === 'function') {
      const res = await client.keys(qualifiedPattern);
      return Array.isArray(res) ? res.filter((k): k is string => typeof k === 'string') : [];
    }
    return [];
  }

  async function set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const payload =
      value === undefined
        ? 'null'
        : stringifyJsonStrict(
            value,
            `Redis serialize failed for "${key}"`
          );
    const qk = qualify(key);
    if (ttlSeconds !== undefined && Number.isFinite(ttlSeconds) && ttlSeconds > 0) {
      const ttl = Math.max(1, Math.min(MAX_SAFE_TIMER_MS, Math.ceil(ttlSeconds)));
      if (mode === 'node-redis') {
        await client.set(qk, payload, { EX: ttl });
      } else {
        await client.set(qk, payload, 'EX', ttl);
      }
      return;
    }
    await client.set(qk, payload);
  }

  async function delByPrefix(keyPrefix: string): Promise<number> {
    const qualifiedPrefix = qualify(keyPrefix);
    const hasGlob = /[\\*?[\]]/.test(qualifiedPrefix);
    const escapedPrefix = hasGlob ? qualifiedPrefix.replace(/[\\*?[\]]/g, '\\$&') : qualifiedPrefix;
    const rawMatched = await scanKeysByPattern(`${escapedPrefix}*`);
    const matched = hasGlob ? rawMatched.filter((k) => k.startsWith(qualifiedPrefix)) : rawMatched;
    if (matched.length === 0) return 0;
    const chunkSize = 500;
    let deleted = 0;
    for (let i = 0; i < matched.length; i += chunkSize) {
      deleted += await client.del(...matched.slice(i, i + chunkSize));
    }
    return deleted;
  }

  const decodeHit = <T>(raw: string | null | undefined): T | null => {
    if (raw === null || raw === undefined) { misses += 1; return null; }
    hits += 1;
    return parseRaw<T>(raw);
  };

  return {
    provider: `redis:${mode}`,
    async get<T = unknown>(key: string): Promise<T | null> {
      return decodeHit<T>(await client.get(qualify(key)));
    },
    set,
    async del(key: string): Promise<boolean> {
      const removed = await client.del(qualify(key));
      return removed > 0;
    },
    async has(key: string): Promise<boolean> {
      if (client.exists) {
        return (await client.exists(qualify(key))) > 0;
      }
      return (await client.get(qualify(key))) !== null;
    },
    async mget<T = unknown>(keys: readonly string[]): Promise<Array<T | null>> {
      if (!Array.isArray(keys) || keys.length === 0) return [];
      const qualified = keys.map(qualify);
      const out: Array<T | null> = [];
      if (typeof client.mget === 'function') {
        for (let i = 0; i < qualified.length; i += 500) {
          const chunk = await client.mget(...qualified.slice(i, i + 500));
          if (Array.isArray(chunk)) for (const v of chunk) out.push(decodeHit<T>(v));
        }
      } else {
        for (const v of await Promise.all(qualified.map((qk) => client.get(qk)))) out.push(decodeHit<T>(v));
      }
      return out;
    },
    async mset<T = unknown>(
      entries: ReadonlyArray<{ key: string; value: T; ttlSeconds?: number }>
    ): Promise<void> {
      if (!Array.isArray(entries)) return;
      await Promise.all(entries.map((entry) => set(entry.key, entry.value, entry.ttlSeconds)));
    },
    delByPrefix,
    async keys(pattern = '*'): Promise<string[]> {
      const matched = await scanKeysByPattern(`${prefix}${pattern}`);
      return matched.map(stripPrefix);
    },
    async ttl(key: string): Promise<number | null> {
      if (typeof client.ttl !== 'function') return null;
      const val = await client.ttl(qualify(key));
      if (val === -2) return null;
      return val;
    },
    async ping(): Promise<boolean> {
      if (typeof client.ping === 'function') {
        const pong = await client.ping();
        return (pong as unknown) === true || (typeof pong === 'string' && /^(PONG|OK)$/i.test(pong.trim()));
      }
      await client.get(qualify('__health__'));
      return true;
    },
    async clear(): Promise<void> {
      await delByPrefix('');
    },
    getStats(): CacheAdapterStats {
      return {
        provider: `redis:${mode}`,
        entries: -1,
        hits,
        misses,
        evictions: 0,
      };
    },
    async close(): Promise<void> {
      if (typeof client.quit === 'function') {
        await client.quit();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Database Driver Adapter (pg, sqlite, Prisma/Drizzle raw pool bridge)
// ---------------------------------------------------------------------------

export interface DatabaseQueryResult<Row extends Record<string, unknown> = Record<string, unknown>> {
  rows: Row[];
  rowCount: number;
}

export interface DatabaseDriverAdapter {
  readonly dialect: 'postgres' | 'sqlite' | 'mysql' | 'custom';
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[]
  ): Promise<DatabaseQueryResult<Row>>;
  execute(sql: string, params?: readonly unknown[]): Promise<{ affectedRows: number }>;
  transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T>;
}

export interface SqlPoolClientLike {
  query(
    sql: string,
    params?: readonly unknown[]
  ): Promise<{ rows?: Array<Record<string, unknown>>; rowCount?: number }>;
  release?: () => Promise<void> | void;
}

export interface SqlPoolLike {
  query(
    sql: string,
    params?: readonly unknown[]
  ): Promise<{ rows?: Array<Record<string, unknown>>; rowCount?: number }>;
  connect?: () => Promise<SqlPoolClientLike>;
}

function wrapQueryExecutor(
  executor: {
    query(
      sql: string,
      params?: readonly unknown[]
    ): Promise<{ rows?: Array<Record<string, unknown>>; rowCount?: number }>;
  },
  dialect: DatabaseDriverAdapter['dialect']
): DatabaseDriverAdapter {
  const adapter: DatabaseDriverAdapter = {
    dialect,
    async query<Row extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = []
    ): Promise<DatabaseQueryResult<Row>> {
      const result = await executor.query(sql, params);
      const rows = (Array.isArray(result?.rows) ? result.rows : []) as Row[];
      return { rows, rowCount: result?.rowCount ?? rows.length };
    },
    async execute(sql: string, params: readonly unknown[] = []): Promise<{ affectedRows: number }> {
      const result = await executor.query(sql, params);
      return { affectedRows: result?.rowCount ?? (Array.isArray(result?.rows) ? result.rows.length : 0) };
    },
    transaction: <T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>) => runSqlTx(executor, adapter, fn),
  };
  return adapter;
}

async function runSqlTx<T>(
  exec: Pick<SqlPoolLike, 'query'>,
  tx: DatabaseDriverAdapter,
  fn: (tx: DatabaseDriverAdapter) => Promise<T>
): Promise<T> {
  await exec.query('BEGIN');
  try {
    const result = await fn(tx);
    await exec.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await exec.query('ROLLBACK');
    } catch {
      // Preserve original transaction failure error
    }
    throw err;
  }
}

export function adaptSqlPool(
  pool: SqlPoolLike,
  dialect: DatabaseDriverAdapter['dialect'] = 'postgres'
): DatabaseDriverAdapter {
  const base = wrapQueryExecutor(pool, dialect);
  if (typeof pool.connect !== 'function') {
    return base;
  }
  const connectFn = pool.connect.bind(pool);
  return {
    dialect,
    query: base.query,
    execute: base.execute,
    async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T> {
      const client = await connectFn();
      let failed = false;
      try {
        return await runSqlTx(client, wrapQueryExecutor(client, dialect), fn);
      } catch (err) {
        failed = true;
        throw err;
      } finally {
        try {
          await client.release?.();
        } catch (releaseErr) {
          if (!failed) throw releaseErr;
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Auth Provider Adapter (External Identity / OIDC / OAuth / Custom Token)
// ---------------------------------------------------------------------------

export interface AuthProviderAdapter<TPrincipal = Record<string, unknown>> {
  readonly name: string;
  verifyToken(token: string): Promise<TPrincipal | null>;
}

export function authenticateWithProvider<TPrincipal = Record<string, unknown>>(
  provider: AuthProviderAdapter<TPrincipal>,
  options: { stateKey?: string } = {}
): NamedMiddleware {
  const safeOptions = isPlain(options) ? options : {};
  const stateKey = safeOptions.stateKey ?? 'user';
  if (typeof stateKey !== 'string' || !stateKey || CONTROL_CHAR_RE.test(stateKey) || UNSAFE_KEYS.has(stateKey)) {
    throw new RangeError('Invalid stateKey');
  }
  return {
    name: `auth:${provider.name}`,
    handler: async (ctx, next) => {
      const raw = readHeaderCI(ctx.req.headers, 'authorization');
      const rawAuth = typeof raw === 'string' ? raw : '';
      const m = !CONTROL_CHAR_RE.test(rawAuth) ? /^Bearer\s+(.*)$/i.exec(rawAuth) : null;
      const token = m?.[1]?.trim() ?? '';
      if (!token) {
        ctx.res.status = 401;
        ctx.res.body = { error: `Missing Bearer token (${provider.name})` };
        return;
      }
      const principal = await provider.verifyToken(token);
      if (!principal) {
        ctx.res.status = 403;
        ctx.res.body = { error: `Token rejected by ${provider.name}` };
        return;
      }
      ctx.state[stateKey] = principal;
      await next();
    },
  };
}

// ---------------------------------------------------------------------------
// 6. HTTP Server Adapter (Pure Structural Node/Web Fetch Bridge)
// ---------------------------------------------------------------------------

export interface HttpServerAdapter {
  readonly name: string;
  handleRequest(request: Request): Promise<Response>;
}

export interface NodeIncomingMessageLike {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  [Symbol.asyncIterator](): AsyncIterator<Uint8Array | string>;
}

export interface NodeServerResponseLike {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(chunk?: Uint8Array | string): void;
}

export function createNodeHttpRequestListener(
  fetchHandler: (request: Request) => Promise<Response>
): (req: NodeIncomingMessageLike, res: NodeServerResponseLike) => Promise<void> {
  const send400 = (res: NodeServerResponseLike) => {
    res.statusCode = 400;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end('{"error":"Invalid request URL or Host header"}');
  };
  return async (req, res) => {
    const rawMethod = req.method ?? 'GET';
    const method = typeof rawMethod === 'string' ? rawMethod.toUpperCase() : '';
    const reqHeaders = isPlain(req.headers) ? (req.headers as NodeIncomingMessageLike['headers']) : {};
    const hostHeader = readHeaderCI(reqHeaders, 'host');
    const untrimmedHost = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader) ?? '';
    const rawHost = typeof untrimmedHost === 'string' ? untrimmedHost.trim() || 'localhost' : '';
    let url: URL;
    const target = req.url ?? '/';
    try {
      if (
        !HTTP_HEADER_TOKEN_RE.test(method) ||
        typeof untrimmedHost !== 'string' ||
        CONTROL_CHAR_RE.test(untrimmedHost) ||
        rawHost.includes('@') ||
        typeof target !== 'string' ||
        CONTROL_CHAR_RE.test(target) ||
        target.startsWith('//') ||
        target.startsWith('/\\') ||
        target.startsWith('\\')
      ) {
        throw new TypeError();
      }
      url = new URL(target, `http://${rawHost}`);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new TypeError();
    } catch {
      send400(res);
      return;
    }

    const headers = new Headers();
    for (const [k, val] of Object.entries(reqHeaders)) {
      const lk = k.toLowerCase();
      if (!k || UNSAFE_KEYS.has(lk)) continue;
      const joined =
        typeof val === 'string'
          ? val
          : Array.isArray(val)
            ? val.filter((item): item is string => typeof item === 'string').join(lk === 'cookie' ? '; ' : ', ')
            : null;
      if (joined === null || CONTROL_CHAR_RE.test(joined)) continue;
      try {
        headers.set(k, joined);
      } catch {
        // Skip malformed header name/value
      }
    }

    let body: BodyInit | undefined = undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      const chunks: Uint8Array[] = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? utf8.encode(chunk) : chunk);
      }
      if (chunks.length > 0) {
        const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.byteLength;
        }
        body = merged;
      }
    }

    let webRequest: Request;
    try {
      webRequest = new Request(url.toString(), { method, headers, body });
    } catch {
      send400(res);
      return;
    }
    const webResponse = await fetchHandler(webRequest);

    res.statusCode = webResponse.status;
    webResponse.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    if (method === 'HEAD' || [101, 204, 205, 304].includes(webResponse.status)) {
      res.end();
      return;
    }
    const outBytes = new Uint8Array(await webResponse.arrayBuffer());
    if (outBytes.byteLength === 0) res.end();
    else res.end(outBytes);
  };
}

// ---------------------------------------------------------------------------
// 7. Testing Adapter Contract (node:test, Vitest, Jest compatible)
// ---------------------------------------------------------------------------

export interface AdapterTestCaseResult {
  name: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

export interface TestRunnerAdapter {
  readonly runner: string;
  test(name: string, fn: () => Promise<void> | void): void;
  runAll(): Promise<AdapterTestCaseResult[]>;
}
