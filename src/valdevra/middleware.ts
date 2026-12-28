import { type Schema, ValdevraValidationError } from './validator.ts';
import {
  adaptSchema,
  type StandardSchemaV1,
  type ZodLikeSchema,
} from './adapters.ts';
import { CONTROL_CHAR_RE, UNSAFE_KEYS as UNSAFE_QUERY_KEYS } from './htmlInternals.ts';
import {
  appendVaryHeader,
  parseCacheControlDirectives,
  readHeaderCI as readHeader,
  sanitizeSafeTimeoutMs,
  sanitizeShallowRecord,
  setOwn,
  utf8,
} from './runtimeInternals.ts';
import {
  buildSecurityHeaders,
  createRateLimiter,
  type SecurityHeadersConfig,
} from './security.ts';

export interface ValdevraRequest {
  method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
  query?: Record<string, string>;
  ip?: string;
}

export interface ValdevraResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export interface MiddlewareContext {
  req: ValdevraRequest;
  res: ValdevraResponse;
  state: Record<string, unknown>;
}

export interface MiddlewareTraceStep {
  name: string;
  durationMs: number;
  outcome: 'passed' | 'short-circuited' | 'error';
  detail?: string;
}

export interface PipelineResult {
  response: ValdevraResponse;
  totalDurationMs: number;
  traces: MiddlewareTraceStep[];
  state: Record<string, unknown>;
}

export type MiddlewareFn = (
  ctx: MiddlewareContext,
  next: () => Promise<void>
) => Promise<void> | void;

export interface NamedMiddleware {
  name: string;
  handler: MiddlewareFn;
}

export function createPipeline() {
  const stack: NamedMiddleware[] = [];

  function use(nameOrFn: string | MiddlewareFn | NamedMiddleware, maybeFn?: MiddlewareFn) {
    if (typeof nameOrFn === 'string' && maybeFn) {
      stack.push({ name: nameOrFn, handler: maybeFn });
    } else if (typeof nameOrFn === 'function') {
      stack.push({ name: nameOrFn.name || `middleware_${stack.length + 1}`, handler: nameOrFn });
    } else if (typeof nameOrFn === 'object' && nameOrFn !== null && 'handler' in nameOrFn) {
      stack.push(nameOrFn);
    }
    return api;
  }

  async function handle(
    req: ValdevraRequest,
    finalHandler?: (ctx: MiddlewareContext) => Promise<void> | void
  ): Promise<PipelineResult> {
    const startTotal = performance.now();
    const ctx: MiddlewareContext = {
      req: {
        ...req,
        headers: Object.fromEntries(
          Object.entries(sanitizeShallowRecord(req.headers)).map(([k, v]) => [
            k.toLowerCase(),
            v as string,
          ])
        ),
      },
      res: {
        status: 200,
        headers: { 'x-powered-by': 'Valdevra.js' },
        body: null,
      },
      state: {},
    };

    const traces: MiddlewareTraceStep[] = [];
    const effectiveStack: NamedMiddleware[] = finalHandler
      ? [...stack, { name: 'routeHandler', handler: finalHandler }]
      : [...stack];

    let index = -1;

    async function dispatch(i: number): Promise<void> {
      if (i <= index) throw new Error('Valdevra Pipeline: next() called multiple times');
      index = i;
      const entry = effectiveStack[i];
      if (!entry) return;

      const stepStart = performance.now();
      let calledNext = false;

      try {
        await entry.handler(ctx, async () => {
          calledNext = true;
          await dispatch(i + 1);
        });
        traces.push({
          name: entry.name,
          durationMs: Number((performance.now() - stepStart).toFixed(3)),
          outcome: calledNext || i === effectiveStack.length - 1 ? 'passed' : 'short-circuited',
          detail: `HTTP ${ctx.res.status}`,
        });
      } catch (err) {
        traces.push({
          name: entry.name,
          durationMs: Number((performance.now() - stepStart).toFixed(3)),
          outcome: 'error',
          detail: err instanceof Error ? err.message : 'Unknown error',
        });
        throw err;
      }
    }

    try {
      await dispatch(0);
    } catch (err) {
      if (err instanceof ValdevraValidationError) {
        ctx.res.status = 400;
        ctx.res.body = { error: 'Validation failed', issues: err.issues };
      } else if (
        err instanceof Error &&
        typeof (err as Error & { statusCode?: unknown }).statusCode === 'number' &&
        Number.isInteger((err as Error & { statusCode?: number }).statusCode) &&
        ((err as Error & { statusCode?: number }).statusCode ?? 0) >= 100 &&
        ((err as Error & { statusCode?: number }).statusCode ?? 0) <= 599
      ) {
        const httpErr = err as Error & { statusCode: number; code?: string; expose?: boolean; details?: unknown };
        const canExpose = httpErr.expose ?? httpErr.statusCode < 500;
        ctx.res.status = httpErr.statusCode;
        ctx.res.body = {
          error: canExpose ? httpErr.message : 'Internal Server Error',
          ...(httpErr.code ? { code: httpErr.code } : {}),
          ...(canExpose && httpErr.details !== undefined ? { details: httpErr.details } : {}),
        };
      } else {
        ctx.res.status = 500;
        ctx.res.body = { error: err instanceof Error ? err.message : 'Internal Server Error' };
      }
    }

    return {
      response: ctx.res,
      totalDurationMs: Number((performance.now() - startTotal).toFixed(3)),
      traces,
      state: ctx.state,
    };
  }

  const api = { use, handle };
  return api;
}

export interface CorsOptions {
  origin?: string | string[] | ((origin: string) => boolean);
  methods?: string[];
  allowedHeaders?: string[];
  credentials?: boolean;
  maxAge?: number;
}

function assertCleanHttpHeaderValue(value: string, label: string): string {
  if (CONTROL_CHAR_RE.test(value)) {
    throw new Error(`Invalid CORS ${label}: control characters are forbidden`);
  }
  return value;
}

export function cors(options: CorsOptions = {}): NamedMiddleware {
  const allowMethods = assertCleanHttpHeaderValue(
    (options.methods ?? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).join(', '),
    'methods'
  );
  const allowHeaders = assertCleanHttpHeaderValue(
    (options.allowedHeaders ?? ['content-type', 'authorization', 'x-api-key', 'x-requested-with']).join(', '),
    'allowedHeaders'
  );
  const staticOrigin =
    typeof options.origin === 'string'
      ? assertCleanHttpHeaderValue(options.origin, 'origin')
      : undefined;

  return {
    name: 'cors',
    handler: async (ctx, next) => {
      const rawReqOrigin = readHeader(ctx.req.headers, 'origin');
      const reqOrigin =
        typeof rawReqOrigin === 'string' && !CONTROL_CHAR_RE.test(rawReqOrigin)
          ? rawReqOrigin
          : undefined;

      if (staticOrigin !== undefined || options.origin === undefined) {
        ctx.res.headers['access-control-allow-origin'] = staticOrigin ?? '*';
      } else if (Array.isArray(options.origin)) {
        ctx.res.headers['vary'] = appendVaryHeader(ctx.res.headers['vary'], 'Origin');
        if (reqOrigin && options.origin.includes(reqOrigin)) {
          ctx.res.headers['access-control-allow-origin'] = reqOrigin;
        }
      } else if (typeof options.origin === 'function') {
        ctx.res.headers['vary'] = appendVaryHeader(ctx.res.headers['vary'], 'Origin');
        if (reqOrigin && options.origin(reqOrigin)) {
          ctx.res.headers['access-control-allow-origin'] = reqOrigin;
        }
      }

      ctx.res.headers['access-control-allow-methods'] = allowMethods;
      ctx.res.headers['access-control-allow-headers'] = allowHeaders;
      if (options.credentials) {
        ctx.res.headers['access-control-allow-credentials'] = 'true';
      }
      if (options.maxAge !== undefined && Number.isFinite(options.maxAge)) {
        ctx.res.headers['access-control-max-age'] = String(Math.max(0, Math.floor(options.maxAge)));
      }

      if (ctx.req.method.toUpperCase() === 'OPTIONS') {
        ctx.res.status = 204;
        return;
      }
      await next();
    },
  };
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  maxEntries?: number;
  keyGenerator?: (ctx: MiddlewareContext) => string;
}

export function rateLimit(options: RateLimitOptions): NamedMiddleware {
  const limiter = createRateLimiter({
    windowMs: options.windowMs,
    max: options.max,
    maxEntries: options.maxEntries,
  });

  return {
    name: 'rateLimit',
    handler: async (ctx, next) => {
      const key = options.keyGenerator ? options.keyGenerator(ctx) : (ctx.req.ip ?? '127.0.0.1');
      const decision = limiter.consume(key);
      ctx.res.headers['x-ratelimit-limit'] = String(decision.limit);
      ctx.res.headers['x-ratelimit-remaining'] = String(decision.remaining);

      if (!decision.allowed) {
        ctx.res.status = 429;
        ctx.res.headers['retry-after'] = String(Math.max(1, Math.ceil(decision.retryAfterMs / 1000)));
        ctx.res.body = {
          error: 'Too many requests',
          retryAfterMs: decision.retryAfterMs,
        };
        return;
      }

      await next();
    },
  };
}

export function bearerAuth(options: {
  verify: (token: string) => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
}): NamedMiddleware {
  return {
    name: 'bearerAuth',
    handler: async (ctx, next) => {
      const auth = readHeader(ctx.req.headers, 'authorization') ?? '';
      const match = !CONTROL_CHAR_RE.test(auth) ? auth.match(/^Bearer\s+/i) : null;
      const token = match ? auth.slice(match[0].length).trim() : '';
      if (!token) {
        ctx.res.status = 401;
        ctx.res.body = { error: 'Missing Bearer authorization token' };
        return;
      }
      const claims = await options.verify(token);
      if (!claims) {
        ctx.res.status = 403;
        ctx.res.body = { error: 'Invalid or expired token' };
        return;
      }
      ctx.state.user = claims;
      await next();
    },
  };
}

export type AnyValidationSchema<T> =
  | Schema<T>
  | StandardSchemaV1<unknown, T>
  | ZodLikeSchema<T>;

export function validateBody<T>(schema: AnyValidationSchema<T>): NamedMiddleware {
  const adapted = adaptSchema(schema);
  return {
    name: 'validateBody',
    handler: async (ctx, next) => {
      const result = await adapted.safeParseAsync(ctx.req.body);
      if (!result.success) {
        ctx.res.status = 400;
        ctx.res.body = { error: 'Validation failed', issues: result.errors };
        return;
      }
      ctx.state.validatedBody = result.data;
      await next();
    },
  };
}

export function validateQuery<T>(schema: AnyValidationSchema<T>): NamedMiddleware {
  const adapted = adaptSchema(schema);
  return {
    name: 'validateQuery',
    handler: async (ctx, next) => {
      let queryObj: Record<string, string> = ctx.req.query ?? {};
      if (!ctx.req.query && ctx.req.path.includes('?')) {
        const rawQuery = ctx.req.path.slice(ctx.req.path.indexOf('?') + 1).split('#', 1)[0];
        const parsedQuery: Record<string, string> = {};
        new URLSearchParams(rawQuery).forEach((v, k) => {
          if (UNSAFE_QUERY_KEYS.has(k)) return;
          setOwn(parsedQuery, k, v);
        });
        queryObj = parsedQuery;
      }
      const result = await adapted.safeParseAsync(queryObj);
      if (!result.success) {
        ctx.res.status = 400;
        ctx.res.body = { error: 'Query validation failed', issues: result.errors };
        return;
      }
      ctx.state.validatedQuery = result.data;
      await next();
    },
  };
}

export function requestId(headerName = 'x-request-id'): NamedMiddleware {
  if (typeof headerName !== 'string' || CONTROL_CHAR_RE.test(headerName)) {
    throw new Error(`Invalid requestId header name "${headerName}"`);
  }
  const key = headerName.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(key)) {
    throw new Error(`Invalid requestId header name "${headerName}"`);
  }
  const safeIdRegex = /^[A-Za-z0-9._:-]{1,128}$/;
  return {
    name: 'requestId',
    handler: async (ctx, next) => {
      const rawExisting = readHeader(ctx.req.headers, key);
      const existing =
        typeof rawExisting === 'string' && !CONTROL_CHAR_RE.test(rawExisting)
          ? rawExisting.trim()
          : '';
      const id =
        existing.length > 0 && safeIdRegex.test(existing)
          ? existing
          : `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      ctx.state.requestId = id;
      ctx.res.headers[key] = id;
      await next();
    },
  };
}

export interface SecurityHeadersOptions extends SecurityHeadersConfig {
  hidePoweredBy?: boolean;
}

export function securityHeaders(options: SecurityHeadersOptions = {}): NamedMiddleware {
  const staticHeaders = buildSecurityHeaders(options);

  return {
    name: 'securityHeaders',
    handler: async (ctx, next) => {
      for (const [headerName, headerValue] of Object.entries(staticHeaders)) {
        ctx.res.headers[headerName] = headerValue;
      }
      if (options.hidePoweredBy) {
        delete ctx.res.headers['x-powered-by'];
      }
      await next();
    },
  };
}

export interface TimeoutOptions {
  ms: number;
  statusCode?: 408 | 504;
  message?: string;
  exposeAbortSignal?: boolean;
}

export function timeout(options: number | TimeoutOptions): NamedMiddleware {
  const cfg = typeof options === 'number' ? { ms: options } : options;
  if (!Number.isFinite(cfg.ms) || cfg.ms <= 0) {
    throw new Error('timeout() requires a positive finite ms duration');
  }
  const timeoutMs = sanitizeSafeTimeoutMs(cfg.ms, 1, 1);
  const statusCode = cfg.statusCode ?? 504;
  const message = cfg.message ?? `Request timed out after ${timeoutMs}ms`;
  const exposeAbortSignal = cfg.exposeAbortSignal ?? true;

  return {
    name: 'timeout',
    handler: async (ctx, next) => {
      const controller = new AbortController();
      if (exposeAbortSignal) {
        ctx.state.abortSignal = controller.signal;
      }

      let timer: ReturnType<typeof setTimeout> | undefined;
      const nextPromise = Promise.resolve().then(() => next());
      nextPromise.catch(() => {});

      const timeoutPromise = new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => {
          controller.abort(new Error(message));
          resolve('timeout');
        }, timeoutMs);
      });

      try {
        const outcome = await Promise.race([
          nextPromise.then(() => 'completed' as const),
          timeoutPromise,
        ]);
        if (outcome === 'timeout') {
          ctx.res.status = statusCode;
          ctx.res.headers['cache-control'] = 'no-store';
          ctx.res.headers['content-type'] = 'application/json; charset=utf-8';
          ctx.res.body = {
            error: message,
            code: 'REQUEST_TIMEOUT',
            timeoutMs,
          };
        }
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    },
  };
}

export type SupportedCompressionEncoding = 'gzip' | 'deflate';

export interface CompressOptions {
  thresholdBytes?: number;
  encodings?: readonly SupportedCompressionEncoding[];
  compressibleTypes?: readonly string[];
}

const DEFAULT_COMPRESSIBLE_PREFIXES = [
  'text/',
  'application/json',
  'application/javascript',
  'application/xml',
  'application/graphql',
  'application/x-www-form-urlencoded',
  'image/svg+xml',
];

function selectPreferredEncoding(
  acceptEncoding: string | undefined,
  supported: readonly SupportedCompressionEncoding[]
): SupportedCompressionEncoding | null {
  if (!acceptEncoding || CONTROL_CHAR_RE.test(acceptEncoding) || !acceptEncoding.trim()) return null;
  const specs = new Map<string, number>();
  for (const rawPart of acceptEncoding.split(',')) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;
    const [tokenRaw, ...params] = trimmed.split(';');
    const token = tokenRaw.trim().toLowerCase();
    let q = 1;
    for (const p of params) {
      const qMatch = /^q\s*=(.*)$/i.exec(p.trim());
      if (!qMatch) continue;
      const rawQ = qMatch[1].trim();
      if (!/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(rawQ)) {
        q = 0;
        break;
      }
      const parsed = Number(rawQ);
      q = Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 0;
    }
    specs.set(token, q);
  }

  let bestEncoding: SupportedCompressionEncoding | null = null;
  let bestQ = 0;
  const wildcardQ = specs.get('*');

  for (const enc of supported) {
    const q = specs.has(enc) ? specs.get(enc)! : (wildcardQ ?? 0);
    if (q > 0 && q > bestQ) {
      bestQ = q;
      bestEncoding = enc;
    }
  }
  return bestEncoding;
}

async function compressBufferWithWebStream(
  input: Uint8Array,
  encoding: SupportedCompressionEncoding
): Promise<Uint8Array | null> {
  if (typeof CompressionStream !== 'function') return null;
  const cs = new CompressionStream(encoding);
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  const writePromise = writer.write(copy).then(() => writer.close());
  writePromise.catch(() => {});

  const reader = cs.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  } finally {
    reader.releaseLock();
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function compress(options: CompressOptions = {}): NamedMiddleware {
  const thresholdBytes =
    options.thresholdBytes !== undefined && Number.isFinite(options.thresholdBytes)
      ? Math.max(0, Math.floor(options.thresholdBytes))
      : 1024;
  const supported = options.encodings?.length ? options.encodings : (['gzip', 'deflate'] as const);
  const compressibleTypes = options.compressibleTypes ?? DEFAULT_COMPRESSIBLE_PREFIXES;

  return {
    name: 'compress',
    handler: async (ctx, next) => {
      await next();

      ctx.res.headers['vary'] = appendVaryHeader(ctx.res.headers['vary'], 'Accept-Encoding');

      if (
        ctx.req.method.toUpperCase() === 'HEAD' ||
        ctx.res.status === 101 ||
        ctx.res.status === 204 ||
        ctx.res.status === 205 ||
        ctx.res.status === 304 ||
        ctx.res.status < 200 ||
        ctx.res.body === null ||
        ctx.res.body === undefined ||
        ctx.res.headers['content-encoding']
      ) {
        return;
      }

      const rawReqCc = readHeader(ctx.req.headers, 'cache-control');
      const rawResCc = ctx.res.headers['cache-control'];
      if (
        (rawReqCc && CONTROL_CHAR_RE.test(rawReqCc)) ||
        (rawResCc && CONTROL_CHAR_RE.test(rawResCc))
      ) {
        return;
      }
      const reqCc = parseCacheControlDirectives(rawReqCc);
      const resCc = parseCacheControlDirectives(rawResCc);
      if (reqCc.has('no-transform') || resCc.has('no-transform')) {
        return;
      }

      const contentType = (ctx.res.headers['content-type'] ?? '').toLowerCase();
      if (contentType.includes('text/event-stream')) {
        return;
      }

      const encoding = selectPreferredEncoding(readHeader(ctx.req.headers, 'accept-encoding'), supported);
      if (!encoding) return;

      let rawBytes: Uint8Array;
      if (ctx.res.body instanceof Uint8Array) {
        rawBytes = ctx.res.body;
      } else if (typeof ctx.res.body === 'string') {
        rawBytes = utf8.encode(ctx.res.body);
      } else {
        let json: string | undefined;
        try {
          json = JSON.stringify(ctx.res.body);
        } catch {
          return;
        }
        if (json === undefined) return;
        if (!ctx.res.headers['content-type']) {
          ctx.res.headers['content-type'] = 'application/json; charset=utf-8';
        }
        rawBytes = utf8.encode(json);
      }

      if (rawBytes.byteLength < thresholdBytes) {
        return;
      }

      const effectiveType = (ctx.res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (
        effectiveType &&
        !compressibleTypes.some((prefix) =>
          prefix.endsWith('/')
            ? effectiveType.startsWith(prefix)
            : effectiveType === prefix ||
              (prefix.includes('/') && effectiveType.endsWith(`+${prefix.split('/')[1]}`))
        )
      ) {
        return;
      }

      const compressed = await compressBufferWithWebStream(rawBytes, encoding);
      if (!compressed) return;

      ctx.res.headers['content-encoding'] = encoding;
      ctx.res.headers['content-length'] = String(compressed.byteLength);
      ctx.res.body = compressed;
    },
  };
}
