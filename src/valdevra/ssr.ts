import { CONTROL_CHAR_RE, UNSAFE_KEYS as UNSAFE_SSR_KEYS } from './htmlInternals.ts';
import { ValdevraValidationError, type Schema } from './validator.ts';
import {
  adaptSchema,
  type StandardSchemaV1,
  type ZodLikeSchema,
} from './adapters.ts';
import { createTagCache, type TagCacheOptions, type TagCacheSetOptions } from './store.ts';
import { ValdevraHttpError } from './telemetry.ts';
import { renderViewToString, type ViewChild } from './view.ts';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type EndpointSchema<T> = Schema<T> | StandardSchemaV1<unknown, T> | ZodLikeSchema<T>;

export interface EndpointUploadedFile {
  fieldName: string;
  name: string;
  originalName: string;
  sanitizedName: string;
  size: number;
  type: string;
  lastModified: number;
  detectedMime: string | null;
  bytes: Uint8Array;
}

export interface EndpointDefinition<
  TReq = unknown,
  TRes = unknown,
  TQuery = Record<string, string>,
  THeaders = Record<string, string>,
> {
  id: string;
  method: HttpMethod;
  path: string;
  summary: string;
  description?: string;
  tags?: string[];
  deprecated?: boolean;
  statusCode?: number;
  authRequired?: boolean;
  requestSchema?: EndpointSchema<TReq>;
  querySchema?: EndpointSchema<TQuery>;
  headersSchema?: EndpointSchema<THeaders>;
  responseSchema?: EndpointSchema<TRes>;
  handler?: (ctx: {
    params: Record<string, string>;
    query: TQuery;
    body: TReq;
    files?: EndpointUploadedFile[];
    headers?: THeaders;
    user?: Record<string, unknown>;
  }) => Promise<TRes> | TRes;
}

export interface PageDefinition<TData = unknown> {
  path: string;
  title: string;
  description?: string;
  lang?: string;
  nonce?: string;
  headTags?: string;
  loader?: (ctx: { params: Record<string, string>; query: Record<string, string> }) => Promise<TData> | TData;
  renderBody: (data: TData, ctx: { path: string; params: Record<string, string> }) => string;
}

export interface SsrRenderOutput {
  html: string;
  title: string;
  status: number;
  initialData: unknown;
  renderDurationMs: number;
  headers: Record<string, string>;
}

export interface CompiledRouteManifest {
  pages: Array<{ path: string; title: string; hasLoader: boolean }>;
  endpoints: Array<{
    id: string;
    method: HttpMethod;
    path: string;
    summary: string;
    authRequired: boolean;
  }>;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function defineEndpoint<
  TReq = unknown,
  TRes = unknown,
  TQuery = Record<string, string>,
  THeaders = Record<string, string>,
>(
  def: EndpointDefinition<TReq, TRes, TQuery, THeaders>
): EndpointDefinition<TReq, TRes, TQuery, THeaders> {
  return def;
}

export function definePage<TData = unknown>(def: PageDefinition<TData>): PageDefinition<TData> {
  return def;
}

function stripWeakEtagPrefix(tag: string): string {
  return tag.startsWith('W/') ? tag.slice(2) : tag;
}

function splitIfNoneMatchTokens(header: string): string[] {
  const tokens: string[] = [];
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < header.length; i++) {
    const ch = header[i];
    if (ch === '"') {
      let backslashes = 0;
      for (let j = i - 1; j >= 0 && header[j] === '\\'; j--) backslashes += 1;
      if (backslashes % 2 === 0) inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      const part = header.slice(start, i).trim();
      if (part) tokens.push(part);
      start = i + 1;
    }
  }
  const tail = header.slice(start).trim();
  if (tail) tokens.push(tail);
  return tokens;
}

export function matchesIfNoneMatch(ifNoneMatch: string | null | undefined, etag: string): boolean {
  if (!ifNoneMatch || CONTROL_CHAR_RE.test(ifNoneMatch) || CONTROL_CHAR_RE.test(etag)) return false;
  const trimmed = ifNoneMatch.trim();
  if (!trimmed) return false;
  if (trimmed === '*') return true;
  const targetOpaque = stripWeakEtagPrefix(etag.trim());
  if (!targetOpaque) return false;
  return splitIfNoneMatchTokens(trimmed).some((token) => {
    if (token === '*') return true;
    return stripWeakEtagPrefix(token) === targetOpaque;
  });
}

function serializeSsrStateJson(state: unknown): string {
  try {
    const json = JSON.stringify(state ?? null);
    return (json ?? 'null')
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  } catch (err) {
    throw new Error(
      `Failed to serialize SSR state as JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export function isSafeCspNonce(value: string | undefined): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 256 &&
    // eslint-disable-next-line no-control-regex
    !/[\s\u0000-\u001f\u007f]/.test(value)
  );
}

export function renderSsrDocument(options: {
  title: string;
  description?: string;
  lang?: string;
  nonce?: string;
  headTags?: string;
  bodyHtml: string;
  state: unknown;
}): string {
  const safeTitle = escapeHtml(options.title);
  const safeDesc = escapeHtml(options.description ?? 'Rendered with Valdevra.js Pro SSR');
  const rawLang = options.lang ?? '';
  const safeLang = escapeHtml((!CONTROL_CHAR_RE.test(rawLang) && rawLang.trim()) || 'en');
  const nonceAttr = isSafeCspNonce(options.nonce) ? ` nonce="${escapeHtml(options.nonce)}"` : '';
  const serializedState = serializeSsrStateJson(options.state);

  return `<!doctype html>
<html lang="${safeLang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    ${options.headTags ?? ''}
    <style${nonceAttr}>
      body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; background: #f8fafc; color: #0f172a; }
      main { max-width: 720px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; }
      h1 { margin: 0 0 8px; font-size: 1.5rem; }
      p { color: #475569; line-height: 1.6; }
      code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 0.875rem; }
    </style>
  </head>
  <body>
    <div id="valdevra-ssr-root">${options.bodyHtml}</div>
    <script id="__VALDEVRA_DATA__"${nonceAttr} type="application/json">${serializedState}</script>
  </body>
</html>`;
}

function safeDecodeSegment(seg: string): string | null {
  try {
    return decodeURIComponent(seg);
  } catch {
    return null;
  }
}

function setSafeStringProp(target: Record<string, unknown>, key: string, value: unknown): void {
  if (!key || UNSAFE_SSR_KEYS.has(key)) return;
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

function mergeSafeStringProps(
  ...sources: Array<Record<string, string> | undefined>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const src of sources) {
    if (!src) continue;
    for (const [k, v] of Object.entries(src)) {
      if (typeof v === 'string') setSafeStringProp(out, k, v);
    }
  }
  return out;
}

function matchPagePattern(
  pattern: string,
  rawUrl: string
): { params: Record<string, string>; query: Record<string, string>; score: number } | null {
  const hashIdx = rawUrl.indexOf('#');
  const withoutHash = hashIdx >= 0 ? rawUrl.slice(0, hashIdx) : rawUrl;
  const qIdx = withoutHash.indexOf('?');
  const rawPath = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const rawQuery = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : '';
  const normalizedPath = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '') || '/';
  const query: Record<string, string> = {};
  if (rawQuery) {
    for (const pair of rawQuery.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
      const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
      const k = safeDecodeSegment(rawKey);
      const v = safeDecodeSegment(rawVal);
      if (k !== null && v !== null) {
        setSafeStringProp(query, k, v);
      }
    }
  }

  const patternParts = pattern === '/' ? [] : pattern.replace(/^\/+|\/+$/g, '').split('/');
  const pathParts = normalizedPath === '/' ? [] : normalizedPath.replace(/^\/+|\/+$/g, '').split('/');

  const hasWildcard = patternParts.length > 0 && patternParts[patternParts.length - 1].startsWith('*');
  if (!hasWildcard && patternParts.length !== pathParts.length) return null;
  if (hasWildcard && pathParts.length < patternParts.length - 1) return null;

  const params: Record<string, string> = {};
  let score = patternParts.length === 0 ? 10 : 0;

  for (let i = 0; i < patternParts.length; i++) {
    const seg = patternParts[i];
    if (seg.startsWith('*')) {
      const decodedTail: string[] = [];
      for (let j = i; j < pathParts.length; j++) {
        const dec = safeDecodeSegment(pathParts[j]);
        if (dec === null) return null;
        decodedTail.push(dec);
      }
      setSafeStringProp(params, seg.slice(1) || 'wildcard', decodedTail.join('/'));
      score += 1;
      return { params, query, score };
    }
    if (seg.startsWith(':')) {
      const dec = safeDecodeSegment(pathParts[i]);
      if (dec === null) return null;
      setSafeStringProp(params, seg.slice(1), dec);
      score += 2;
    } else if (seg === pathParts[i]) {
      score += 3;
    } else {
      return null;
    }
  }
  return { params, query, score };
}

export function compileAppRoutes(
  pages: PageDefinition<any>[],
  endpoints: EndpointDefinition<any, any, any, any>[]
) {
  function getManifest(): CompiledRouteManifest {
    return {
      pages: pages.map((p) => ({
        path: p.path,
        title: p.title,
        hasLoader: Boolean(p.loader),
      })),
      endpoints: endpoints.map((e) => ({
        id: e.id,
        method: e.method,
        path: e.path,
        summary: e.summary,
        authRequired: Boolean(e.authRequired),
      })),
    };
  }

  async function renderPage(
    rawPath: string,
    explicitParams: Record<string, string> = {},
    explicitQuery: Record<string, string> = {}
  ): Promise<SsrRenderOutput> {
    const start = performance.now();
    let matched: PageDefinition<any> | undefined;
    let bestScore = -1;
    let resolvedParams: Record<string, string> = mergeSafeStringProps(explicitParams);
    let resolvedQuery: Record<string, string> = mergeSafeStringProps(explicitQuery);

    for (const candidate of pages) {
      const matchResult = matchPagePattern(candidate.path, rawPath);
      if (matchResult && matchResult.score > bestScore) {
        bestScore = matchResult.score;
        matched = candidate;
        resolvedParams = mergeSafeStringProps(matchResult.params, explicitParams);
        resolvedQuery = mergeSafeStringProps(matchResult.query, explicitQuery);
      }
    }

    if (!matched) {
      const notFoundHtml = renderSsrDocument({
        title: '404 — Route Not Found',
        bodyHtml: `<main><h1>404 Not Found</h1><p>No SSR route matched <code>${escapeHtml(rawPath)}</code>.</p></main>`,
        state: { status: 404, path: rawPath },
      });
      return {
        html: notFoundHtml,
        title: '404 — Route Not Found',
        status: 404,
        initialData: { status: 404, path: rawPath },
        renderDurationMs: Number((performance.now() - start).toFixed(3)),
        headers: { 'content-type': 'text/html; charset=utf-8', 'x-valdevra-ssr': 'miss' },
      };
    }

    try {
      const data = matched.loader
        ? await matched.loader({ params: resolvedParams, query: resolvedQuery })
        : null;
      const hashIdx = rawPath.indexOf('#');
      const cleanRawPath = hashIdx >= 0 ? rawPath.slice(0, hashIdx) : rawPath;
      const bodyHtml = matched.renderBody(data, { path: cleanRawPath, params: resolvedParams });
      const html = renderSsrDocument({
        title: matched.title,
        description: matched.description,
        lang: matched.lang,
        nonce: matched.nonce,
        headTags: matched.headTags,
        bodyHtml,
        state: data,
      });

      return {
        html,
        title: matched.title,
        status: 200,
        initialData: data,
        renderDurationMs: Number((performance.now() - start).toFixed(3)),
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-valdevra-ssr': 'hit',
        },
      };
    } catch {
      const errorHtml = renderSsrDocument({
        title: '500 — Server Render Error',
        lang: matched.lang,
        nonce: matched.nonce,
        bodyHtml: `<main><h1>500 Server Render Error</h1><p>Failed to render route <code>${escapeHtml(rawPath)}</code>.</p></main>`,
        state: { status: 500, path: rawPath },
      });
      return {
        html: errorHtml,
        title: '500 — Server Render Error',
        status: 500,
        initialData: { status: 500, path: rawPath },
        renderDurationMs: Number((performance.now() - start).toFixed(3)),
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-valdevra-ssr': 'error',
        },
      };
    }
  }

  return {
    pages,
    endpoints,
    getManifest,
    renderPage,
  };
}

export interface ExpressLikeRequest {
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, unknown>;
  params?: Record<string, string>;
}

export interface ExpressLikeResponse {
  status(code: number): ExpressLikeResponse;
  json(body: unknown): unknown;
  end?(): unknown;
}

export interface ExpressLikeRouter {
  get(path: string, handler: (req: ExpressLikeRequest, res: ExpressLikeResponse) => unknown): unknown;
  post(path: string, handler: (req: ExpressLikeRequest, res: ExpressLikeResponse) => unknown): unknown;
  put(path: string, handler: (req: ExpressLikeRequest, res: ExpressLikeResponse) => unknown): unknown;
  patch(path: string, handler: (req: ExpressLikeRequest, res: ExpressLikeResponse) => unknown): unknown;
  delete(path: string, handler: (req: ExpressLikeRequest, res: ExpressLikeResponse) => unknown): unknown;
}

export interface MountEndpointsOptions {
  verifyAuth?: (token: string) => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
  exposeInternalErrors?: boolean;
}

export function mountEndpoints(
  app: ExpressLikeRouter,
  endpoints: EndpointDefinition<any, any, any, any>[],
  options: MountEndpointsOptions = {}
): number {
  let mounted = 0;

  for (const ep of endpoints) {
    if (!ep.handler) continue;
    const methodKey = ep.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
    const registrar = app[methodKey];
    if (typeof registrar !== 'function') continue;

    registrar.call(app, ep.path, async (req: ExpressLikeRequest, res: ExpressLikeResponse) => {
      try {
        const normalizedHeaders: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.headers ?? {})) {
          const lowerKey = k.toLowerCase();
          if (typeof v === 'string') setSafeStringProp(normalizedHeaders, lowerKey, v);
          else if (Array.isArray(v) && v.length > 0) setSafeStringProp(normalizedHeaders, lowerKey, String(v[0]));
        }

        let verifiedUser: Record<string, unknown> | undefined;
        if (ep.authRequired) {
          if (!options.verifyAuth) {
            res.status(401).json({ error: 'Authentication required (no auth verifier configured)' });
            return;
          }
          const authHeader = normalizedHeaders['authorization'] ?? '';
          const bearerMatch = !CONTROL_CHAR_RE.test(authHeader)
            ? /^bearer\s+(.+)$/i.exec(authHeader.trim())
            : null;
          const token = bearerMatch ? bearerMatch[1].trim() : '';
          if (!token) {
            res.status(401).json({ error: 'Missing Bearer authorization token' });
            return;
          }
          const claims = await options.verifyAuth(token);
          if (!claims) {
            res.status(403).json({ error: 'Invalid or expired token' });
            return;
          }
          verifiedUser = claims;
        }

        let validatedBody = req.body;
        if (ep.requestSchema && ep.method !== 'GET' && ep.method !== 'DELETE') {
          const parsed = await adaptSchema(ep.requestSchema).safeParseAsync(req.body);
          if (!parsed.success) {
            res.status(400).json({ error: 'Validation failed', issues: parsed.errors });
            return;
          }
          validatedBody = parsed.data;
        }

        let query: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(req.query ?? {})) {
          if (typeof v === 'string') setSafeStringProp(query, k, v);
        }
        if (ep.querySchema) {
          const parsedQuery = await adaptSchema(ep.querySchema).safeParseAsync(query);
          if (!parsedQuery.success) {
            res.status(400).json({ error: 'Query validation failed', issues: parsedQuery.errors });
            return;
          }
          query = parsedQuery.data as Record<string, unknown>;
        }

        const safeParams: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.params ?? {})) {
          if (typeof v === 'string') setSafeStringProp(safeParams, k, v);
        }

        let validatedHeaders: unknown = normalizedHeaders;
        if (ep.headersSchema) {
          const parsedHeaders = await adaptSchema(ep.headersSchema).safeParseAsync(normalizedHeaders);
          if (!parsedHeaders.success) {
            res.status(400).json({ error: 'Header validation failed', issues: parsedHeaders.errors });
            return;
          }
          validatedHeaders = parsedHeaders.data;
        }

        const result = await ep.handler!({
          params: safeParams,
          query: query as Record<string, string>,
          body: validatedBody,
          headers: validatedHeaders as Record<string, string>,
          ...(verifiedUser ? { user: verifiedUser } : {}),
        });

        const statusCode = ep.statusCode ?? (ep.method === 'POST' ? 201 : 200);
        if (statusCode === 101 || statusCode === 204 || statusCode === 205 || statusCode === 304) {
          const target = res.status(statusCode);
          if (typeof target?.end === 'function') {
            target.end();
          } else if (typeof res.end === 'function') {
            res.end();
          }
          return;
        }
        res.status(statusCode).json(result);
      } catch (err) {
        if (err instanceof ValdevraValidationError) {
          res.status(400).json({
            error: 'Validation failed',
            code: 'VALIDATION_ERROR',
            issues: err.issues,
          });
          return;
        }
        if (err instanceof ValdevraHttpError) {
          const expose = err.expose || options.exposeInternalErrors === true;
          res.status(err.statusCode).json({
            error: expose ? err.message : 'Internal endpoint execution error',
            code: err.code,
            ...(expose && err.details !== undefined ? { details: err.details } : {}),
          });
          return;
        }
        const exposeInternal = options.exposeInternalErrors === true;
        res.status(500).json({
          error:
            exposeInternal && err instanceof Error
              ? err.message
              : 'Internal endpoint execution error',
        });
      }
    });

    mounted += 1;
  }

  return mounted;
}

export interface RenderCacheOptions extends TagCacheOptions {
  namespace?: string;
}

export interface CachedRenderArtifact {
  html: string;
  etag: string;
  tags: string[];
  renderedAt: number;
  byteSize: number;
}

function weakHtmlEtag(html: string): string {
  let hash = 2166136261;
  for (let i = 0; i < html.length; i++) {
    hash ^= html.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `W/"${html.length}-${(hash >>> 0).toString(16)}"`;
}

export function createRenderCache(options: RenderCacheOptions = {}) {
  const defaultNamespace = options.namespace ?? 'render';
  const cache = createTagCache(options);
  const encoder = new TextEncoder();

  // eslint-disable-next-line no-control-regex
  const normalizeRenderTag = (t: unknown) => String(t).replace(/[\u0000-\u001f\u007f]/g, '').trim();

  async function getOrRenderHtml(
    key: string,
    renderFn: () => Promise<string> | string,
    opts: TagCacheSetOptions = {}
  ): Promise<{ artifact: CachedRenderArtifact; source: 'hit' | 'swr' | 'miss' | 'deduped' }> {
    const namespace = opts.namespace ?? defaultNamespace;
    const tags = Array.from(
      new Set(
        (opts.tags ?? [])
          .map(normalizeRenderTag)
          .filter(Boolean)
      )
    );
    const { value, source } = await cache.getOrSet<CachedRenderArtifact>(
      key,
      async () => {
        const html = await renderFn();
        return {
          html,
          etag: weakHtmlEtag(html),
          tags,
          renderedAt: (options.now ?? Date.now)(),
          byteSize: encoder.encode(html).byteLength,
        };
      },
      { ...opts, namespace, tags }
    );
    return { artifact: value, source };
  }

  async function getOrRenderView(
    key: string,
    viewFactory: () => Promise<ViewChild> | ViewChild,
    opts: TagCacheSetOptions = {}
  ): Promise<{ artifact: CachedRenderArtifact; source: 'hit' | 'swr' | 'miss' | 'deduped' }> {
    return getOrRenderHtml(
      key,
      async () => {
        const node = await viewFactory();
        return renderViewToString(node).html;
      },
      opts
    );
  }

  function toResponse(
    request: Request,
    result: { artifact: CachedRenderArtifact; source: 'hit' | 'swr' | 'miss' | 'deduped' },
    optionsOut: { status?: number; cacheControl?: string; contentType?: string } = {}
  ): Response {
    const contentType = optionsOut.contentType ?? 'text/html; charset=utf-8';
    if (CONTROL_CHAR_RE.test(contentType)) {
      throw new Error('Invalid render cache content-type header value');
    }
    if (optionsOut.cacheControl !== undefined && CONTROL_CHAR_RE.test(optionsOut.cacheControl)) {
      throw new Error('Invalid render cache cache-control header value');
    }

    const headers = new Headers();
    headers.set('content-type', contentType);
    headers.set('etag', result.artifact.etag);
    headers.set(
      'x-valdevra-cache',
      result.source === 'hit'
        ? 'HIT'
        : result.source === 'swr'
        ? 'STALE'
        : 'MISS'
    );
    if (optionsOut.cacheControl) {
      headers.set('cache-control', optionsOut.cacheControl);
    }
    if (result.artifact.tags.length > 0) {
      headers.set('x-valdevra-tags', result.artifact.tags.join(','));
    }

    const method = request.method.toUpperCase();
    const ifNoneMatch = request.headers.get('if-none-match');
    if (
      (method === 'GET' || method === 'HEAD') &&
      matchesIfNoneMatch(ifNoneMatch, result.artifact.etag)
    ) {
      headers.delete('content-length');
      headers.delete('transfer-encoding');
      return new Response(null, { status: 304, headers });
    }
    const status = optionsOut.status ?? 200;
    const isNullBodyStatus = status === 101 || status === 204 || status === 205 || status === 304;
    if (method === 'HEAD' || isNullBodyStatus) {
      headers.delete('content-length');
      headers.delete('transfer-encoding');
      return new Response(null, { status, headers });
    }
    return new Response(result.artifact.html, { status, headers });
  }

  return {
    getOrRenderHtml,
    getOrRenderView,
    toResponse,
    invalidateTag: (tag: string) => {
      const norm = normalizeRenderTag(tag);
      return norm ? cache.invalidateTag(norm) : 0;
    },
    invalidateNamespace: (ns = defaultNamespace) => cache.invalidateNamespace(ns),
    delete: (key: string, ns = defaultNamespace) => cache.delete(key, ns),
    pruneExpired: (nowMs?: number) => cache.pruneExpired(nowMs),
    waitForRevalidations: () => cache.waitForRevalidations(),
    clear: () => cache.clear(),
    close: () => cache.close(),
    dispose: () => cache.close(),
    getStats: () => cache.getStats(),
    inspect: (limit?: number) => cache.inspect(limit),
  };
}

export type RenderCache = ReturnType<typeof createRenderCache>;

