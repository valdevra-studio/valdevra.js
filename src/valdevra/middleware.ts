import { type Schema, ValdevraValidationError } from './validator.ts';
import {
  adaptSchema,
  type StandardSchemaV1,
  type ZodLikeSchema,
} from './adapters.ts';

export interface ValdevraRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';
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
          Object.entries(req.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])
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
        typeof (err as { statusCode?: unknown }).statusCode === 'number'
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

export function cors(options: CorsOptions = {}): NamedMiddleware {
  const allowMethods = (options.methods ?? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).join(', ');
  const allowHeaders = (
    options.allowedHeaders ?? ['content-type', 'authorization', 'x-api-key', 'x-requested-with']
  ).join(', ');

  return {
    name: 'cors',
    handler: async (ctx, next) => {
      const reqOrigin = ctx.req.headers?.['origin'];

      if (typeof options.origin === 'string' || options.origin === undefined) {
        ctx.res.headers['access-control-allow-origin'] = options.origin ?? '*';
      } else if (Array.isArray(options.origin)) {
        ctx.res.headers['vary'] = 'Origin';
        if (reqOrigin && options.origin.includes(reqOrigin)) {
          ctx.res.headers['access-control-allow-origin'] = reqOrigin;
        }
      } else if (typeof options.origin === 'function') {
        ctx.res.headers['vary'] = 'Origin';
        if (reqOrigin && options.origin(reqOrigin)) {
          ctx.res.headers['access-control-allow-origin'] = reqOrigin;
        }
      }

      ctx.res.headers['access-control-allow-methods'] = allowMethods;
      ctx.res.headers['access-control-allow-headers'] = allowHeaders;
      if (options.credentials) {
        ctx.res.headers['access-control-allow-credentials'] = 'true';
      }
      if (options.maxAge !== undefined) {
        ctx.res.headers['access-control-max-age'] = String(Math.max(0, Math.floor(options.maxAge)));
      }

      if (ctx.req.method === 'OPTIONS') {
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
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const maxEntries = options.maxEntries ?? 10_000;

  return {
    name: 'rateLimit',
    handler: async (ctx, next) => {
      const key = options.keyGenerator ? options.keyGenerator(ctx) : (ctx.req.ip ?? '127.0.0.1');
      const now = Date.now();
      const existing = buckets.get(key);
      ctx.res.headers['x-ratelimit-limit'] = String(options.max);

      if (!existing || now >= existing.resetAt) {
        if (!existing && buckets.size >= maxEntries) {
          for (const [k, entry] of buckets.entries()) {
            if (now >= entry.resetAt) buckets.delete(k);
          }
          if (buckets.size >= maxEntries) {
            const oldest = buckets.keys().next().value;
            if (oldest !== undefined) buckets.delete(oldest);
          }
        }
        buckets.set(key, { count: 1, resetAt: now + options.windowMs });
        ctx.res.headers['x-ratelimit-remaining'] = String(Math.max(0, options.max - 1));
        await next();
        return;
      }

      if (existing.count >= options.max) {
        const retryAfterMs = Math.max(0, existing.resetAt - now);
        ctx.res.status = 429;
        ctx.res.headers['x-ratelimit-remaining'] = '0';
        ctx.res.headers['retry-after'] = String(Math.max(1, Math.ceil(retryAfterMs / 1000)));
        ctx.res.body = {
          error: 'Too many requests',
          retryAfterMs,
        };
        return;
      }

      existing.count += 1;
      ctx.res.headers['x-ratelimit-remaining'] = String(Math.max(0, options.max - existing.count));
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
      const auth = ctx.req.headers?.['authorization'] ?? '';
      if (!auth.startsWith('Bearer ')) {
        ctx.res.status = 401;
        ctx.res.body = { error: 'Missing Bearer authorization token' };
        return;
      }
      const token = auth.slice(7).trim();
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
        const rawQuery = ctx.req.path.slice(ctx.req.path.indexOf('?') + 1);
        const parsedQuery: Record<string, string> = {};
        new URLSearchParams(rawQuery).forEach((v, k) => {
          parsedQuery[k] = v;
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
  const key = headerName.toLowerCase();
  return {
    name: 'requestId',
    handler: async (ctx, next) => {
      const existing = ctx.req.headers?.[key];
      const id =
        existing && existing.trim().length > 0
          ? existing.trim()
          : `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      ctx.state.requestId = id;
      ctx.res.headers[key] = id;
      await next();
    },
  };
}

export interface SecurityHeadersOptions {
  contentSecurityPolicy?: string | false;
  frameOptions?: 'DENY' | 'SAMEORIGIN' | false;
  referrerPolicy?: string | false;
  strictTransportSecurity?: string | false;
  permissionsPolicy?: string | false;
}

export function securityHeaders(options: SecurityHeadersOptions = {}): NamedMiddleware {
  return {
    name: 'securityHeaders',
    handler: async (ctx, next) => {
      ctx.res.headers['x-content-type-options'] = 'nosniff';
      if (options.frameOptions !== false) {
        ctx.res.headers['x-frame-options'] = options.frameOptions ?? 'DENY';
      }
      if (options.referrerPolicy !== false) {
        ctx.res.headers['referrer-policy'] =
          options.referrerPolicy ?? 'strict-origin-when-cross-origin';
      }
      if (options.contentSecurityPolicy) {
        ctx.res.headers['content-security-policy'] = options.contentSecurityPolicy;
      }
      if (options.strictTransportSecurity) {
        ctx.res.headers['strict-transport-security'] = options.strictTransportSecurity;
      }
      if (options.permissionsPolicy) {
        ctx.res.headers['permissions-policy'] = options.permissionsPolicy;
      }
      await next();
    },
  };
}
