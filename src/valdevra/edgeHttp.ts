import type { MiddlewareFn, NamedMiddleware, ValdevraRequest } from './middleware.ts';
import type { EndpointDefinition, PageDefinition } from './ssr.ts';
import { compileAppRoutes } from './ssr.ts';
import { generateOpenApiSpec } from './openapi.ts';
import { adaptSchema } from './adapters.ts';
import { ValdevraHttpError } from './telemetry.ts';
import { ValdevraValidationError } from './validator.ts';

export interface CookieSerializeOptions {
  domain?: string;
  path?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  partitioned?: boolean;
}

export function parseCookies(cookieHeader: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;

  const pairs = cookieHeader.split(';');
  for (const rawPair of pairs) {
    const idx = rawPair.indexOf('=');
    if (idx <= 0) continue;
    const key = rawPair.slice(0, idx).trim();
    const val = rawPair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function serializeCookie(
  name: string,
  value: string,
  options: CookieSerializeOptions = {}
): string {
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
    throw new Error(`Invalid cookie name "${name}"`);
  }
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? '/'}`);
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  if (options.httpOnly ?? true) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  if (options.partitioned) parts.push('Partitioned');
  return parts.join('; ');
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder().encode(secret);
  return globalThis.crypto.subtle.importKey(
    'raw',
    enc,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signValue(value: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sigBuf = await globalThis.crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return `${value}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifySignedValue(signed: string, secret: string): Promise<string | null> {
  const dotIdx = signed.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const payload = signed.slice(0, dotIdx);
  const sigStr = signed.slice(dotIdx + 1);
  const providedSig = fromBase64Url(sigStr);
  if (!providedSig) return null;

  const key = await importHmacKey(secret);
  const expectedBuf = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payload)
  );
  const expectedSig = new Uint8Array(expectedBuf);
  return timingSafeEqualBytes(providedSig, expectedSig) ? payload : null;
}

function generateEphemeralSecret(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export interface SessionManagerOptions {
  secret?: string;
  cookieName?: string;
  ttlSec?: number;
  crossOriginPreview?: boolean;
}

export interface SessionEnvelope<TClaims> {
  claims: TClaims;
  iat: number;
  exp: number;
}

export function createSessionManager<TClaims extends Record<string, unknown>>(
  options: SessionManagerOptions = {}
) {
  const secret = options.secret?.trim() || generateEphemeralSecret();
  const cookieName = options.cookieName ?? 'valdevra_session';
  const ttlSec = options.ttlSec ?? 3600;
  const crossOrigin = options.crossOriginPreview ?? false;

  async function issueToken(claims: TClaims, nowMs = Date.now()): Promise<string> {
    const iat = Math.floor(nowMs / 1000);
    const envelope: SessionEnvelope<TClaims> = {
      claims,
      iat,
      exp: iat + ttlSec,
    };
    const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(envelope)));
    return signValue(encoded, secret);
  }

  async function verifyToken(token: string, nowMs = Date.now()): Promise<SessionEnvelope<TClaims> | null> {
    const rawPayload = await verifySignedValue(token, secret);
    if (!rawPayload) return null;
    const bytes = fromBase64Url(rawPayload);
    if (!bytes) return null;
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as SessionEnvelope<TClaims>;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof parsed.exp !== 'number' ||
        parsed.claims === undefined
      ) {
        return null;
      }
      const nowSec = Math.floor(nowMs / 1000);
      if (nowSec >= parsed.exp) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async function issueSetCookieHeader(claims: TClaims, nowMs = Date.now()): Promise<string> {
    const token = await issueToken(claims, nowMs);
    return serializeCookie(cookieName, token, {
      httpOnly: true,
      secure: crossOrigin,
      sameSite: crossOrigin ? 'None' : 'Lax',
      partitioned: crossOrigin,
      maxAge: ttlSec,
      path: '/',
    });
  }

  async function readFromCookieHeader(
    cookieHeader: string | null | undefined,
    nowMs = Date.now()
  ): Promise<SessionEnvelope<TClaims> | null> {
    const cookies = parseCookies(cookieHeader);
    const token = cookies[cookieName];
    if (!token) return null;
    return verifyToken(token, nowMs);
  }

  function clearCookieHeader(): string {
    return serializeCookie(cookieName, '', {
      httpOnly: true,
      secure: crossOrigin,
      sameSite: crossOrigin ? 'None' : 'Lax',
      partitioned: crossOrigin,
      maxAge: 0,
      expires: new Date(0),
      path: '/',
    });
  }

  return {
    cookieName,
    ttlSec,
    issueToken,
    verifyToken,
    issueSetCookieHeader,
    readFromCookieHeader,
    clearCookieHeader,
  };
}

export function cookieCsrfGuard(options: { customHeader?: string } = {}): NamedMiddleware {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  const customHeader = (options.customHeader ?? 'x-requested-with').toLowerCase();

  return {
    name: 'cookieCsrfGuard',
    handler: async (ctx, next) => {
      if (safeMethods.has(ctx.req.method)) {
        await next();
        return;
      }

      const headers = ctx.req.headers ?? {};
      const origin = headers['origin'];
      const host = headers['x-forwarded-host'] || headers['host'];
      const hasCustomHeader = Boolean(headers[customHeader]);

      if (origin && host) {
        try {
          const parsedOrigin = new URL(origin);
          if (parsedOrigin.host === host) {
            await next();
            return;
          }
        } catch {
          ctx.res.status = 403;
          ctx.res.body = { error: 'Invalid Origin header' };
          return;
        }
      }

      if (!origin && hasCustomHeader) {
        await next();
        return;
      }

      ctx.res.status = 403;
      ctx.res.body = {
        error: 'Cross-site request blocked: Origin mismatch or missing custom CSRF header',
      };
    },
  };
}

export function computeWeakEtag(payload: unknown): string {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload ?? null);
  let hash = 2166136261;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `W/"${serialized.length}-${(hash >>> 0).toString(16)}"`;
}

export interface ResponseCacheOptions {
  ttlMs?: number;
  staleWhileRevalidateMs?: number;
  maxEntries?: number;
  keyFn?: (req: ValdevraRequest) => string;
}

interface CachedHttpEntry {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  etag: string;
  storedAt: number;
}

export function responseCache(options: ResponseCacheOptions = {}): NamedMiddleware {
  const ttlMs = options.ttlMs ?? 15_000;
  const swrMs = options.staleWhileRevalidateMs ?? 0;
  const maxEntries = options.maxEntries ?? 100;
  const store = new Map<string, CachedHttpEntry>();

  const defaultKeyFn = (req: ValdevraRequest) => `${req.method}:${req.path}`;

  return {
    name: 'responseCache',
    handler: async (ctx, next) => {
      if (ctx.req.method !== 'GET') {
        ctx.res.headers['x-valdevra-cache'] = 'BYPASS';
        await next();
        return;
      }

      const reqHeaders = ctx.req.headers ?? {};
      if (reqHeaders['authorization'] || reqHeaders['cache-control']?.includes('no-store')) {
        ctx.res.headers['x-valdevra-cache'] = 'BYPASS';
        await next();
        return;
      }

      const cacheKey = (options.keyFn ?? defaultKeyFn)(ctx.req);
      const now = Date.now();
      const existing = store.get(cacheKey);

      if (existing) {
        const ageMs = now - existing.storedAt;
        if (ageMs <= ttlMs) {
          ctx.res.status = existing.status;
          ctx.res.headers = {
            ...existing.headers,
            etag: existing.etag,
            'cache-control': `public, max-age=${Math.max(0, Math.floor((ttlMs - ageMs) / 1000))}`,
            'x-valdevra-cache': 'HIT',
          };
          if (reqHeaders['if-none-match'] === existing.etag) {
            ctx.res.status = 304;
            ctx.res.body = null;
          } else {
            ctx.res.body = existing.body;
          }
          return;
        }
        if (swrMs > 0 && ageMs <= ttlMs + swrMs) {
          ctx.res.status = existing.status;
          ctx.res.headers = {
            ...existing.headers,
            etag: existing.etag,
            'x-valdevra-cache': 'STALE',
          };
          ctx.res.body = existing.body;
          return;
        }
        store.delete(cacheKey);
      }

      await next();

      if (
        ctx.res.status >= 200 &&
        ctx.res.status < 300 &&
        !ctx.res.headers['set-cookie']
      ) {
        const etag = computeWeakEtag(ctx.res.body);
        ctx.res.headers['etag'] = etag;
        ctx.res.headers['cache-control'] = `public, max-age=${Math.floor(ttlMs / 1000)}`;
        ctx.res.headers['x-valdevra-cache'] = 'MISS';

        if (store.size >= maxEntries) {
          const oldestKey = store.keys().next().value;
          if (oldestKey) store.delete(oldestKey);
        }
        store.set(cacheKey, {
          status: ctx.res.status,
          headers: { ...ctx.res.headers },
          body: ctx.res.body,
          etag,
          storedAt: now,
        });

        if (reqHeaders['if-none-match'] === etag) {
          ctx.res.status = 304;
          ctx.res.body = null;
        }
      } else {
        ctx.res.headers['x-valdevra-cache'] = 'BYPASS';
      }
    },
  };
}

function matchPathPattern(
  pattern: string,
  pathname: string
): Record<string, string> | null {
  const normPattern = pattern === '/' ? '/' : pattern.replace(/\/+$/, '') || '/';
  const normPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '') || '/';
  const pSegs = normPattern === '/' ? [] : normPattern.slice(1).split('/');
  const uSegs = normPath === '/' ? [] : normPath.slice(1).split('/');

  const hasWildcard = pSegs.length > 0 && pSegs[pSegs.length - 1].startsWith('*');
  if (!hasWildcard && pSegs.length !== uSegs.length) return null;
  if (hasWildcard && uSegs.length < pSegs.length - 1) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < pSegs.length; i++) {
    const seg = pSegs[i];
    if (seg.startsWith('*')) {
      const restName = seg.slice(1) || 'wildcard';
      try {
        params[restName] = uSegs.slice(i).map((s) => decodeURIComponent(s)).join('/');
      } catch {
        return null;
      }
      return params;
    }
    if (seg.startsWith(':')) {
      try {
        params[seg.slice(1)] = decodeURIComponent(uSegs[i]);
      } catch {
        return null;
      }
    } else if (seg !== uSegs[i]) {
      return null;
    }
  }
  return params;
}

export interface IsrEngineAdapter {
  resolve(
    request: Request,
    options?: { method?: string; headers?: Record<string, string> }
  ): Promise<{
    status: number;
    cacheStatus: string;
    html: string;
    headers: Record<string, string>;
  }>;
}

export interface FetchHandlerOptions {
  title?: string;
  version?: string;
  pages?: PageDefinition<any>[];
  isr?: IsrEngineAdapter;
  endpoints?: EndpointDefinition<any, any>[];
  middlewares?: Array<NamedMiddleware | MiddlewareFn>;
  openApiPath?: string | false;
  maxBodyBytes?: number;
  exposeErrors?: boolean;
  verifyAuth?: (token: string) => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
}

export function createFetchHandler(options: FetchHandlerOptions) {
  const pages = options.pages ?? [];
  const endpoints = options.endpoints ?? [];
  const openApiPath = options.openApiPath === undefined ? '/api/openapi.json' : options.openApiPath;
  const maxBodyBytes = options.maxBodyBytes ?? 1_048_576;
  const exposeErrors = options.exposeErrors ?? false;
  const compiler = compileAppRoutes(pages, endpoints);

  return async function handleFetch(request: Request): Promise<Response> {
    const url = new URL(request.url, 'http://localhost');
    const upperMethod = request.method.toUpperCase();
    const method = (upperMethod === 'HEAD' ? 'GET' : upperMethod) as ValdevraRequest['method'];

    const reqHeaders: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      reqHeaders[key.toLowerCase()] = value;
    });

    const baseHeaders: Record<string, string> = {
      'x-powered-by': 'Valdevra.js Edge',
      'x-content-type-options': 'nosniff',
    };

    const runMiddlewares = async (
      reqObj: ValdevraRequest,
      terminal: (resState: { status: number; headers: Record<string, string>; body: unknown }) => Promise<void>
    ): Promise<{ status: number; headers: Record<string, string>; body: unknown }> => {
      const mws = options.middlewares ?? [];
      const ctx = {
        req: reqObj,
        res: { status: 200, headers: { ...baseHeaders }, body: null as unknown },
        state: {} as Record<string, unknown>,
      };

      const dispatch = async (idx: number): Promise<void> => {
        if (idx >= mws.length) {
          await terminal(ctx.res);
          return;
        }
        const entry = mws[idx];
        const fn = typeof entry === 'function' ? entry : entry.handler;
        await fn(ctx, () => dispatch(idx + 1));
      };

      try {
        await dispatch(0);
      } catch (err) {
        if (err instanceof ValdevraValidationError) {
          ctx.res.status = 400;
          ctx.res.headers['content-type'] = 'application/json; charset=utf-8';
          ctx.res.body = { error: 'Validation failed', issues: err.issues };
        } else if (err instanceof ValdevraHttpError) {
          ctx.res.status = err.statusCode;
          ctx.res.headers['content-type'] = 'application/json; charset=utf-8';
          ctx.res.body = {
            error: err.expose || exposeErrors ? err.message : 'Internal Server Error',
            code: err.code,
          };
        } else {
          ctx.res.status = 500;
          ctx.res.headers['content-type'] = 'application/json; charset=utf-8';
          ctx.res.body = {
            error: exposeErrors && err instanceof Error ? err.message : 'Internal Server Error',
          };
        }
      }
      return ctx.res;
    };

    const rawReq: ValdevraRequest = {
      method,
      path: `${url.pathname}${url.search}`,
      headers: reqHeaders,
    };

    if (openApiPath && method === 'GET' && url.pathname === openApiPath) {
      const resState = await runMiddlewares(rawReq, async (res) => {
        res.status = 200;
        res.headers['content-type'] = 'application/json; charset=utf-8';
        res.body = generateOpenApiSpec({
          title: options.title ?? 'Valdevra.js Edge API',
          version: options.version ?? '1.0.0',
          endpoints,
        });
      });
      return toWebResponse(resState);
    }

    // Match API endpoints first
    for (const ep of endpoints) {
      if (ep.method !== method) continue;
      const params = matchPathPattern(ep.path, url.pathname);
      if (!params) continue;

      const resState = await runMiddlewares(rawReq, async (res) => {
        let verifiedUser: Record<string, unknown> | undefined;
        if (ep.authRequired) {
          if (!options.verifyAuth) {
            res.status = 401;
            res.body = { error: 'Authentication required (no auth verifier configured)' };
            return;
          }
          const auth = reqHeaders['authorization'] ?? '';
          if (!auth.startsWith('Bearer ')) {
            res.status = 401;
            res.body = { error: 'Missing Bearer authorization token' };
            return;
          }
          const claims = await options.verifyAuth(auth.slice(7).trim());
          if (!claims) {
            res.status = 403;
            res.body = { error: 'Invalid or expired token' };
            return;
          }
          verifiedUser = claims;
        }

        let body: unknown = undefined;
        if (method !== 'GET' && method !== 'DELETE' && request.body !== null) {
          const declaredLen = Number(reqHeaders['content-length']);
          if (Number.isFinite(declaredLen) && declaredLen > maxBodyBytes) {
            res.status = 413;
            res.body = { error: 'Payload Too Large', maxBodyBytes };
            return;
          }
          try {
            const text = await request.text();
            if (new TextEncoder().encode(text).length > maxBodyBytes) {
              res.status = 413;
              res.body = { error: 'Payload Too Large', maxBodyBytes };
              return;
            }
            body = text ? JSON.parse(text) : undefined;
          } catch {
            res.status = 400;
            res.body = { error: 'Invalid JSON request body' };
            return;
          }
        }

        if (ep.requestSchema && method !== 'GET' && method !== 'DELETE') {
          const parsed = await adaptSchema(ep.requestSchema).safeParseAsync(body);
          if (!parsed.success) {
            res.status = 400;
            res.body = { error: 'Validation failed', issues: parsed.errors };
            return;
          }
          body = parsed.data;
        }

        const query: Record<string, string> = {};
        url.searchParams.forEach((v, k) => {
          query[k] = v;
        });

        if (!ep.handler) {
          res.status = 501;
          res.body = { error: `Endpoint ${ep.id} has no handler configured` };
          return;
        }

        const result = await ep.handler({
          params,
          query,
          body,
          ...(verifiedUser ? { user: verifiedUser } : {}),
        });
        res.status = method === 'POST' ? 201 : 200;
        res.headers['content-type'] = 'application/json; charset=utf-8';
        res.body = result;
      });

      return toWebResponse(resState);
    }

    // Check SSG / ISR engine before SSR pages for GET / HEAD
    if ((upperMethod === 'GET' || upperMethod === 'HEAD') && options.isr) {
      const isrOut = await options.isr.resolve(request);
      if (isrOut.status !== 404) {
        const resState = await runMiddlewares(rawReq, async (res) => {
          res.status = isrOut.status;
          res.headers = { ...res.headers, ...isrOut.headers };
          res.body = upperMethod === 'HEAD' ? '' : isrOut.html;
        });
        return toWebResponse(resState);
      }
    }

    // Match SSR pages for GET
    if (method === 'GET' && pages.length > 0) {
      const resState = await runMiddlewares(rawReq, async (res) => {
        const ssr = await compiler.renderPage(`${url.pathname}${url.search}`);
        res.status = ssr.status;
        res.headers = { ...res.headers, ...ssr.headers };
        res.body = ssr.html;
      });
      return toWebResponse(resState);
    }

    return new Response(JSON.stringify({ error: 'Route not found', path: url.pathname }), {
      status: 404,
      headers: { ...baseHeaders, 'content-type': 'application/json; charset=utf-8' },
    });
  };
}

function toWebResponse(resState: {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}): Response {
  if (resState.status === 204 || resState.status === 304) {
    return new Response(null, { status: resState.status, headers: resState.headers });
  }
  const headers = { ...resState.headers };
  if (typeof resState.body === 'string') {
    if (!headers['content-type']) headers['content-type'] = 'text/html; charset=utf-8';
    return new Response(resState.body, { status: resState.status, headers });
  }
  if (!headers['content-type']) headers['content-type'] = 'application/json; charset=utf-8';
  return new Response(JSON.stringify(resState.body ?? null), {
    status: resState.status,
    headers,
  });
}

export interface GracefulShutdownServerLike {
  close(callback: (err?: Error) => void): void;
}

export interface GracefulShutdownWsLike {
  clients: Iterable<{ close(code?: number, reason?: string): void }>;
  close(callback?: () => void): void;
}

export interface GracefulShutdownOptions {
  wsServer?: GracefulShutdownWsLike;
  hooks?: Array<() => Promise<void> | void>;
  timeoutMs?: number;
  onLog?: (msg: string) => void;
  exitProcess?: boolean;
}

export function attachGracefulShutdown(
  server: GracefulShutdownServerLike,
  options: GracefulShutdownOptions = {}
) {
  let shuttingDown = false;
  const timeoutMs = options.timeoutMs ?? 5000;

  const nodeProcess = (globalThis as {
    process?: {
      on?: (event: string, listener: () => void) => void;
      off?: (event: string, listener: () => void) => void;
      exit?: (code?: number) => void;
    };
  }).process;

  async function shutdown(signalName: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    options.onLog?.(`Graceful shutdown initiated (${signalName})`);

    if (options.wsServer) {
      for (const client of options.wsServer.clients) {
        try {
          client.close(1001, 'Server shutting down');
        } catch {
          // Ignore already-closed sockets
        }
      }
      await new Promise<void>((resolve) => {
        try {
          options.wsServer!.close(() => resolve());
        } catch {
          resolve();
        }
      });
    }

    if (options.hooks && options.hooks.length > 0) {
      for (const hook of options.hooks) {
        await hook();
      }
    }

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      server.close(() => {
        clearTimeout(timer);
        resolve();
      });
    });

    options.onLog?.('Graceful shutdown completed');
    if (options.exitProcess && typeof nodeProcess?.exit === 'function') {
      nodeProcess.exit(0);
    }
  }

  if (typeof nodeProcess?.on === 'function') {
    const onSigTerm = () => void shutdown('SIGTERM');
    const onSigInt = () => void shutdown('SIGINT');
    nodeProcess.on('SIGTERM', onSigTerm);
    nodeProcess.on('SIGINT', onSigInt);

    return {
      shutdown,
      detach: () => {
        nodeProcess.off?.('SIGTERM', onSigTerm);
        nodeProcess.off?.('SIGINT', onSigInt);
      },
      isShuttingDown: () => shuttingDown,
    };
  }

  return {
    shutdown,
    detach: () => {},
    isShuttingDown: () => shuttingDown,
  };
}
