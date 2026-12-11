import type { LogLevel } from './env.ts';
import type { NamedMiddleware } from './middleware.ts';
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
  const style =
    options.style ??
    (isWinstonLogger(target) ? 'winston' : isPinoLogger(target) ? 'pino' : 'valdevra');

  if (style === 'winston') {
    const w = target as WinstonLikeLogger;
    const wrap = (inst: WinstonLikeLogger): ValdevraLoggerAdapter => ({
      debug: (msg, ctx) => inst.log('debug', msg, ctx),
      info: (msg, ctx) => inst.log('info', msg, ctx),
      warn: (msg, ctx) => inst.log('warn', msg, ctx),
      error: (msg, ctx) => inst.log('error', msg, ctx),
      child: inst.child ? (bindings) => wrap(inst.child!(bindings)) : undefined,
    });
    return wrap(w);
  }

  if (style === 'pino') {
    const p = target as PinoLikeLogger;
    const call = (fn: PinoLikeLogger['info'], msg: string, ctx?: Record<string, unknown>) => {
      if (ctx && Object.keys(ctx).length > 0) {
        fn.call(p, ctx, msg);
      } else {
        fn.call(p, msg);
      }
    };
    return {
      debug: (msg, ctx) => call(p.debug, msg, ctx),
      info: (msg, ctx) => call(p.info, msg, ctx),
      warn: (msg, ctx) => call(p.warn, msg, ctx),
      error: (msg, ctx) => call(p.error, msg, ctx),
      child: p.child ? (bindings) => adaptLogger(p.child!(bindings), { style: 'pino' }) : undefined,
    };
  }

  const vLogger = target as ValdevraLoggerAdapter;
  return {
    debug: (msg, ctx) => vLogger.debug(msg, ctx),
    info: (msg, ctx) => vLogger.info(msg, ctx),
    warn: (msg, ctx) => vLogger.warn(msg, ctx),
    error: (msg, ctx) => vLogger.error(msg, ctx),
    child: vLogger.child ? (bindings) => adaptLogger(vLogger.child!(bindings), { style: 'valdevra' }) : undefined,
  };
}

export function createConsoleLoggerAdapter(minLevel: LogLevel = 'info'): ValdevraLoggerAdapter {
  const rank: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
  const allow = (level: LogLevel) => rank[level] >= rank[minLevel];

  const make = (baseCtx: Record<string, unknown> = {}): ValdevraLoggerAdapter => ({
    debug: (msg, ctx) => {
      if (allow('debug')) console.debug(msg, { ...baseCtx, ...ctx });
    },
    info: (msg, ctx) => {
      if (allow('info')) console.info(msg, { ...baseCtx, ...ctx });
    },
    warn: (msg, ctx) => {
      if (allow('warn')) console.warn(msg, { ...baseCtx, ...ctx });
    },
    error: (msg, ctx) => {
      if (allow('error')) console.error(msg, { ...baseCtx, ...ctx });
    },
    child: (bindings) => make({ ...baseCtx, ...bindings }),
  });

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
        ? String(segment.key)
        : String(segment)
    )
    .join('.');
}

function isStandardSchema<T>(input: unknown): input is StandardSchemaV1<unknown, T> {
  return (
    typeof input === 'object' &&
    input !== null &&
    '~standard' in input &&
    typeof (input as { '~standard'?: { validate?: unknown } })['~standard']?.validate === 'function'
  );
}

function isValdevraSchema<T>(input: unknown): input is Schema<T> {
  return (
    typeof input === 'object' &&
    input !== null &&
    '_type' in input &&
    typeof (input as Schema<T>).safeParse === 'function'
  );
}

export function adaptSchema<T>(
  schema: Schema<T> | StandardSchemaV1<unknown, T> | ZodLikeSchema<T>
): ValidationAdapter<T> {
  if (isValdevraSchema<T>(schema)) {
    return {
      vendor: 'valdevra',
      async safeParseAsync(input: unknown) {
        return schema.safeParse(input);
      },
      async parseAsync(input: unknown) {
        return schema.parse(input);
      },
    };
  }

  if (isStandardSchema<T>(schema)) {
    const std = schema['~standard'];
    return {
      vendor: std.vendor,
      async safeParseAsync(input: unknown): Promise<SafeParseResult<T>> {
        const result = await std.validate(input);
        if (!result.issues) {
          return { success: true, data: result.value };
        }
        const errors: ValidationIssue[] = result.issues.map((issue) => ({
          path: formatStandardPath(issue.path),
          message: issue.message,
          code: 'external_validation_error',
        }));
        return { success: false, errors };
      },
      async parseAsync(input: unknown): Promise<T> {
        const res = await this.safeParseAsync(input);
        if (!res.success) {
          throw new Error(res.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
        }
        return res.data;
      },
    };
  }

  // Fallback: Zod-style .safeParse(input)
  const zodLike = schema as ZodLikeSchema<T>;
  return {
    vendor: 'zod-compatible',
    async safeParseAsync(input: unknown): Promise<SafeParseResult<T>> {
      const res = zodLike.safeParse(input);
      if (res.success) {
        return { success: true, data: res.data };
      }
      const rawIssues = res.error?.issues ?? [{ path: [], message: 'Validation failed' }];
      const errors: ValidationIssue[] = rawIssues.map((issue) => ({
        path: issue.path && issue.path.length > 0 ? issue.path.map(String).join('.') : 'root',
        message: issue.message,
        code: 'external_validation_error',
      }));
      return { success: false, errors };
    },
    async parseAsync(input: unknown): Promise<T> {
      const res = await this.safeParseAsync(input);
      if (!res.success) {
        throw new Error(res.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
      }
      return res.data;
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Cache Adapter (In-Memory + Redis / External Key-Value Client Bridge)
// ---------------------------------------------------------------------------

export interface CacheAdapter {
  readonly provider: string;
  get<T = unknown>(key: string): Promise<T | null>;
  set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<boolean>;
  has(key: string): Promise<boolean>;
  clear?(): Promise<void>;
}

export interface RedisLikeClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: unknown[]): Promise<unknown>;
  del(key: string): Promise<number>;
  exists?(key: string): Promise<number>;
}

export function createMemoryCacheAdapter(options: { maxEntries?: number } = {}): CacheAdapter {
  const maxEntries = Math.max(10, options.maxEntries ?? 1000);
  const store = new Map<string, { value: unknown; expiresAt: number | null }>();

  function isExpired(entry: { expiresAt: number | null }): boolean {
    return entry.expiresAt !== null && Date.now() >= entry.expiresAt;
  }

  return {
    provider: 'memory',
    async get<T = unknown>(key: string): Promise<T | null> {
      const entry = store.get(key);
      if (!entry) return null;
      if (isExpired(entry)) {
        store.delete(key);
        return null;
      }
      return entry.value as T;
    },
    async set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void> {
      if (!store.has(key) && store.size >= maxEntries) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) store.delete(oldestKey);
      }
      const expiresAt =
        ttlSeconds !== undefined && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
      store.set(key, { value, expiresAt });
    },
    async del(key: string): Promise<boolean> {
      return store.delete(key);
    },
    async has(key: string): Promise<boolean> {
      const entry = store.get(key);
      if (!entry) return false;
      if (isExpired(entry)) {
        store.delete(key);
        return false;
      }
      return true;
    },
    async clear(): Promise<void> {
      store.clear();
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

  return {
    provider: `redis:${mode}`,
    async get<T = unknown>(key: string): Promise<T | null> {
      const raw = await client.get(qualify(key));
      if (raw === null) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return raw as unknown as T;
      }
    },
    async set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void> {
      const payload = JSON.stringify(value);
      const qk = qualify(key);
      if (ttlSeconds !== undefined && ttlSeconds > 0) {
        if (mode === 'node-redis') {
          await client.set(qk, payload, { EX: Math.ceil(ttlSeconds) });
        } else {
          await client.set(qk, payload, 'EX', Math.ceil(ttlSeconds));
        }
        return;
      }
      await client.set(qk, payload);
    },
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

export interface SqlPoolLike {
  query(
    sql: string,
    params?: readonly unknown[]
  ): Promise<{ rows?: Array<Record<string, unknown>>; rowCount?: number }>;
}

export function adaptSqlPool(
  pool: SqlPoolLike,
  dialect: DatabaseDriverAdapter['dialect'] = 'postgres'
): DatabaseDriverAdapter {
  const adapter: DatabaseDriverAdapter = {
    dialect,
    async query<Row extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = []
    ): Promise<DatabaseQueryResult<Row>> {
      const result = await pool.query(sql, params);
      const rows = (result.rows ?? []) as Row[];
      return { rows, rowCount: result.rowCount ?? rows.length };
    },
    async execute(sql: string, params: readonly unknown[] = []): Promise<{ affectedRows: number }> {
      const result = await pool.query(sql, params);
      return { affectedRows: result.rowCount ?? result.rows?.length ?? 0 };
    },
    async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T> {
      await pool.query('BEGIN');
      try {
        const result = await fn(adapter);
        await pool.query('COMMIT');
        return result;
      } catch (err) {
        await pool.query('ROLLBACK');
        throw err;
      }
    },
  };
  return adapter;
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
  const stateKey = options.stateKey ?? 'user';
  return {
    name: `auth:${provider.name}`,
    handler: async (ctx, next) => {
      const authHeader = ctx.req.headers?.['authorization'] ?? '';
      if (!authHeader.startsWith('Bearer ')) {
        ctx.res.status = 401;
        ctx.res.body = { error: `Missing Bearer token (${provider.name})` };
        return;
      }
      const token = authHeader.slice(7).trim();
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
  return async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    const hostHeader = req.headers['host'];
    const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader ?? 'localhost';
    const url = new URL(req.url ?? '/', `http://${host}`);

    const headers = new Headers();
    for (const [k, val] of Object.entries(req.headers)) {
      if (typeof val === 'string') headers.set(k, val);
      else if (Array.isArray(val)) headers.set(k, val.join(', '));
    }

    let body: BodyInit | undefined = undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      const chunks: Uint8Array[] = [];
      const encoder = new TextEncoder();
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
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

    const webRequest = new Request(url.toString(), { method, headers, body });
    const webResponse = await fetchHandler(webRequest);

    res.statusCode = webResponse.status;
    webResponse.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const outBytes = new Uint8Array(await webResponse.arrayBuffer());
    res.end(outBytes);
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
