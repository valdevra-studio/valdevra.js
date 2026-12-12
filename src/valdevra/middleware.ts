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

export function cors(options: { origin?: string; methods?: string[] } = {}): NamedMiddleware {
  const allowOrigin = options.origin ?? '*';
  const allowMethods = (options.methods ?? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).join(', ');
  return {
    name: 'cors',
    handler: async (ctx, next) => {
      ctx.res.headers['access-control-allow-origin'] = allowOrigin;
      ctx.res.headers['access-control-allow-methods'] = allowMethods;
      if (ctx.req.method === 'OPTIONS') {
        ctx.res.status = 204;
        return;
      }
      await next();
    },
  };
}

export function rateLimit(options: { windowMs: number; max: number }): NamedMiddleware {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    name: 'rateLimit',
    handler: async (ctx, next) => {
      const key = ctx.req.ip ?? '127.0.0.1';
      const now = Date.now();
      const existing = buckets.get(key);

      if (!existing || now >= existing.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + options.windowMs });
        ctx.res.headers['x-ratelimit-remaining'] = String(options.max - 1);
        await next();
        return;
      }

      if (existing.count >= options.max) {
        ctx.res.status = 429;
        ctx.res.headers['x-ratelimit-remaining'] = '0';
        ctx.res.body = {
          error: 'Too many requests',
          retryAfterMs: Math.max(0, existing.resetAt - now),
        };
        return;
      }

      existing.count += 1;
      ctx.res.headers['x-ratelimit-remaining'] = String(options.max - existing.count);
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
