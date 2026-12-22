import { signal, type Signal } from './signals.ts';
import type { Schema } from './validator.ts';

export interface RouteMeta {
  title?: string;
  description?: string;
  cacheControl?: string;
  auth?: boolean;
  tags?: string[];
  [key: string]: unknown;
}

export type QueryPrimitive = string | number | boolean;
export type QueryInputValue = QueryPrimitive | readonly QueryPrimitive[] | null | undefined;
export type QueryInput = Record<string, QueryInputValue>;
export type ParsedSearchParams = Record<string, string | string[]>;

// Type-level route parameter extraction (strips route groups `(group)` and preserves optional `?` modifiers)
type SegmentRequiredKey<TSeg extends string> =
  TSeg extends '' | `(${string})` | `:${string}?`
    ? never
    : TSeg extends `*${infer Wild}`
    ? Wild extends '' ? 'wildcard' : Wild
    : TSeg extends `:${infer Param}`
    ? Param
    : never;

type SegmentOptionalKey<TSeg extends string> =
  TSeg extends `:${infer Opt}?` ? Opt : never;

type CollectRequiredKeys<TPath extends string> =
  TPath extends `${infer Head}/${infer Tail}`
    ? SegmentRequiredKey<Head> | CollectRequiredKeys<Tail>
    : SegmentRequiredKey<TPath>;

type CollectOptionalKeys<TPath extends string> =
  TPath extends `${infer Head}/${infer Tail}`
    ? SegmentOptionalKey<Head> | CollectOptionalKeys<Tail>
    : SegmentOptionalKey<TPath>;

export type ExtractRouteParams<TPath extends string> = {
  [K in CollectRequiredKeys<TPath>]: string;
} & {
  [K in CollectOptionalKeys<TPath>]?: string;
};

export interface RouteContext<
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
> {
  path: string;
  params: TParams;
  query: TQuery;
  searchParams?: ParsedSearchParams;
  locals?: Record<string, unknown>;
  signal?: AbortSignal;
  meta?: RouteMeta;
  request?: Request;
}

export interface RouteActionContext<
  TPayload = unknown,
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
> {
  path: string;
  params: TParams;
  query: TQuery;
  searchParams?: ParsedSearchParams;
  locals?: Record<string, unknown>;
  payload: TPayload;
  signal?: AbortSignal;
  request?: Request;
}

export type RouteGuardResult =
  | { allow: true }
  | { allow: false; redirect?: string; status?: 301 | 302 | 303 | 307 | 308; reason?: string };

export type RouteMiddlewareResult = RouteGuardResult;

export interface RouteMiddlewareContext<
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
> extends RouteContext<TParams, TQuery> {
  locals: Record<string, unknown>;
  searchParams: ParsedSearchParams;
  redirect(to: string, status?: 301 | 302 | 303 | 307 | 308): RouteMiddlewareResult;
  block(reason?: string): RouteMiddlewareResult;
}

export type RouteMiddleware<
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
> = (
  ctx: RouteMiddlewareContext<TParams, TQuery>,
  next: () => Promise<RouteMiddlewareResult | void>
) => RouteMiddlewareResult | void | Promise<RouteMiddlewareResult | void>;

export interface RouteCachePolicy {
  ttlMs?: number;
  staleWhileRevalidateMs?: number;
  tags?: readonly string[] | ((ctx: RouteContext) => readonly string[]);
  key?: (ctx: RouteContext) => string;
}

export interface RouteRetryPolicy {
  maxAttempts?: number;
  delayMs?: number;
  backoffFactor?: number;
}

export interface RouteLayoutRenderProps<TData = unknown> {
  path: string;
  params: Record<string, string>;
  data: TData;
  locals?: Record<string, unknown>;
  childrenHtml: string;
}

export interface RouteErrorRenderProps {
  path: string;
  params: Record<string, string>;
  error: Error;
}

export interface LazyRouteModule<TData = unknown, TActionInput = unknown, TActionResult = unknown> {
  meta?: RouteMeta;
  paramsSchema?: Schema<Record<string, unknown>>;
  querySchema?: Schema<Record<string, unknown>>;
  actionSchema?: Schema<TActionInput>;
  middleware?: RouteMiddleware<any, any>[];
  guard?: (ctx: RouteContext<any, any>) => RouteGuardResult | Promise<RouteGuardResult>;
  loader?: (ctx: RouteContext<any, any>) => TData | Promise<TData>;
  action?: (ctx: RouteActionContext<TActionInput, any, any>) => TActionResult | Promise<TActionResult>;
  renderLayout?: (props: RouteLayoutRenderProps<TData>) => string;
  renderPage?: (props: {
    path: string;
    params: Record<string, string>;
    data: TData;
    locals?: Record<string, unknown>;
  }) => string;
  errorBoundary?: (props: RouteErrorRenderProps) => unknown;
  cache?: RouteCachePolicy;
  retry?: RouteRetryPolicy;
}

export interface RouteDefinition<
  TData = unknown,
  TActionInput = unknown,
  TActionResult = unknown,
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
> {
  path: string;
  name?: string;
  layout?: boolean;
  isNotFound?: boolean;
  redirectTo?: string | { to: string; status?: 301 | 302 | 307 | 308 };
  meta?: RouteMeta;
  paramsSchema?: Schema<Record<string, unknown>>;
  querySchema?: Schema<Record<string, unknown>>;
  actionSchema?: Schema<TActionInput>;
  middleware?: RouteMiddleware<TParams, TQuery>[];
  cache?: RouteCachePolicy;
  retry?: RouteRetryPolicy;
  lazy?: () => Promise<
    | LazyRouteModule<TData, TActionInput, TActionResult>
    | { default: LazyRouteModule<TData, TActionInput, TActionResult> }
  >;
  guard?: (ctx: RouteContext<TParams, TQuery>) => RouteGuardResult | Promise<RouteGuardResult>;
  loader?: (ctx: RouteContext<TParams, TQuery>) => TData | Promise<TData>;
  action?: (
    ctx: RouteActionContext<NoInfer<TActionInput>, TParams, TQuery>
  ) => TActionResult | Promise<TActionResult>;
  renderLayout?: (props: RouteLayoutRenderProps<NoInfer<TData>>) => string;
  renderPage?: (props: {
    path: string;
    params: Record<string, string>;
    data: NoInfer<TData>;
    locals?: Record<string, unknown>;
  }) => string;
  errorBoundary?: (props: RouteErrorRenderProps) => unknown;
  children?: RouteDefinition<any, any, any, any, any>[];
}

export type TypedRouteDefinition<
  TPath extends string,
  TData = unknown,
  TActionInput = unknown,
  TActionResult = unknown,
  TQuery extends Record<string, string> = Record<string, string>,
> = RouteDefinition<TData, TActionInput, TActionResult, ExtractRouteParams<TPath>, TQuery> & {
  readonly path: TPath;
  readonly pattern: TPath;
  href(params?: ExtractRouteParams<TPath>, query?: QueryInput): string;
};

export interface MatchedLayoutEntry {
  name?: string;
  path: string;
  data: unknown;
}

export interface RouteMatch {
  route: RouteDefinition<any, any, any, any, any>;
  params: Record<string, string>;
  query: Record<string, string>;
  searchParams: ParsedSearchParams;
  matchedChain: RouteDefinition<any, any, any, any, any>[];
  mergedMeta: RouteMeta;
  groups: string[];
  timingMs: number;
}

export type NavigationSource =
  | 'initial'
  | 'navigate'
  | 'back'
  | 'forward'
  | 'popstate'
  | 'action'
  | 'revalidate'
  | 'query'
  | 'request';

export type NavigationPhase =
  | 'idle'
  | 'resolving'
  | 'middleware'
  | 'guards'
  | 'loading'
  | 'rendering'
  | 'submitting';

export interface NavigationTransitionState {
  isNavigating: boolean;
  isSubmitting: boolean;
  phase: NavigationPhase;
  fromPath: string;
  targetPath: string | null;
  startedAt: number | null;
}

export interface NavigationTrace {
  id: string;
  path: string;
  status: 'matched' | 'redirected' | 'blocked' | 'not_found' | 'cancelled' | 'error';
  durationMs: number;
  params: Record<string, string>;
  timestamp: number;
  fromPrefetch?: boolean;
  fromCache?: boolean;
  source?: NavigationSource;
  reason?: string;
}

export interface RouterState {
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  searchParams?: ParsedSearchParams;
  locals?: Record<string, unknown>;
  data: unknown;
  layouts?: MatchedLayoutEntry[];
  loaderDataByRoute?: Record<string, unknown>;
  meta?: RouteMeta;
  groups?: string[];
  renderedHtml?: string;
  errorBoundaryResult?: unknown;
  fromPrefetch?: boolean;
  fromCache?: boolean;
  redirectStatus?: 301 | 302 | 303 | 307 | 308;
  status: 'matched' | 'blocked' | 'not_found' | 'error' | 'cancelled';
  error?: string;
  metaTitle?: string;
}

export interface RouteActionResult<TResult = unknown> {
  ok: boolean;
  path: string;
  data?: TResult;
  status?: number;
  redirectTo?: string;
  error?: string;
  revalidated?: RouterState | null;
  rolledBack?: boolean;
}

export interface BeforeNavigateDecision {
  cancel?: boolean;
  redirect?: string;
  reason?: string;
}

export interface AfterNavigateMeta {
  rawPath: string;
  replace: boolean;
  source: NavigationSource;
}

export interface FileRouteEntry {
  file: string;
  pattern: string;
  publicPattern: string;
  groups: string[];
  params: string[];
  optionalParams: string[];
  isLayout: boolean;
  isErrorBoundary: boolean;
  isNotFound: boolean;
  isApi: boolean;
  score: number;
}

export interface RouteManifestEntry {
  id: string;
  name?: string;
  path: string;
  publicPath: string;
  groups: string[];
  params: string[];
  optionalParams: string[];
  wildcardParam?: string;
  hasLayout: boolean;
  hasGuard: boolean;
  hasMiddleware: boolean;
  hasLoader: boolean;
  hasAction: boolean;
  hasLazy: boolean;
  hasErrorBoundary: boolean;
  redirectTo?: string;
  meta: RouteMeta;
  cache?: {
    ttlMs?: number;
    staleWhileRevalidateMs?: number;
  };
  chainNames: string[];
}

export interface RouteManifest {
  version: 1;
  basePath: string;
  generatedAt: string;
  routes: RouteManifestEntry[];
  notFoundDefined: boolean;
  stats: {
    totalRoutes: number;
    staticRoutes: number;
    dynamicRoutes: number;
    layoutsCount: number;
    redirectsCount: number;
  };
}

export interface CreateRouterOptions {
  initialPath?: string;
  basePath?: string;
  maxPrefetchEntries?: number;
  maxTraces?: number;
  dedupeLoaders?: boolean;
  allowExternalRedirects?: boolean;
  allowedRedirectOrigins?: readonly string[];
  defaultLoaderCacheTtlMs?: number;
  now?: () => number;
}

export interface RouteCacheStats {
  cachedEntries: number;
  maxEntries: number;
  hits: number;
  staleHits: number;
  misses: number;
  evictions: number;
  dedupedLoaders: number;
  tagInvalidations: number;
}

export interface NavigateOptions {
  replace?: boolean;
  bypassCache?: boolean;
  source?: NavigationSource;
  locals?: Record<string, unknown>;
  request?: Request;
  _visitedRedirects?: Set<string>;
  _redirectStatus?: 301 | 302 | 303 | 307 | 308;
}

export interface SubmitActionOptions {
  revalidateActive?: boolean;
  optimistic?: (currentState: RouterState) => unknown;
  onRollback?: (err: Error, previousState: RouterState) => void;
  locals?: Record<string, unknown>;
  request?: Request;
}

export interface ResolveRequestOptions {
  request?: Request;
  signal?: AbortSignal;
  bypassCache?: boolean;
  locals?: Record<string, unknown>;
  _visitedRedirects?: Set<string>;
}

export interface ExecuteActionOptions {
  request?: Request;
  signal?: AbortSignal;
  locals?: Record<string, unknown>;
}

export interface BrowserHistoryLike {
  length?: number;
  state?: unknown;
  pushState(data: unknown, unused: string, url?: string | URL | null): void;
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
  back(): void;
  forward(): void;
}

export interface BrowserLocationLike {
  pathname: string;
  search: string;
  hash?: string;
  origin?: string;
  href?: string;
}

export interface BrowserElementLike {
  tagName?: string;
  closest?(selector: string): BrowserElementLike | null;
  getAttribute(name: string): string | null;
  hasAttribute?(name: string): boolean;
  id?: string;
  scrollIntoView?(): void;
}

export interface BrowserMouseEventLike {
  button?: number;
  defaultPrevented?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  target?: BrowserElementLike | null;
  preventDefault(): void;
}

export interface BrowserFocusEventLike {
  target?: BrowserElementLike | null;
}

export interface BrowserDocumentLike {
  title: string;
  addEventListener(type: string, listener: (ev: any) => void): void;
  removeEventListener(type: string, listener: (ev: any) => void): void;
  getElementById?(id: string): BrowserElementLike | null;
}

export interface BrowserNavigatorLike {
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

export interface BrowserWindowLike {
  location: BrowserLocationLike;
  history: BrowserHistoryLike;
  document?: BrowserDocumentLike;
  navigator?: BrowserNavigatorLike;
  scrollX?: number;
  scrollY?: number;
  scrollTo?(x: number, y: number): void;
  addEventListener(type: string, listener: (ev: any) => void): void;
  removeEventListener(type: string, listener: (ev: any) => void): void;
}

export interface BindBrowserRouterOptions {
  window?: BrowserWindowLike;
  basePath?: string;
  syncInitial?: boolean;
  interceptLinks?: boolean;
  prefetchOn?: 'hover' | 'intent' | 'none';
  scrollRestoration?: 'auto' | 'manual';
  maxScrollEntries?: number;
}

export interface BrowserRouterStats {
  linkClicks: number;
  prefetches: number;
  popstates: number;
  scrollRestores: number;
  savedScrollEntries: number;
}

export interface BrowserRouterBinding {
  navigate(to: string, options?: { replace?: boolean }): Promise<RouterState>;
  getScrollPosition(historyIndex?: number): { x: number; y: number } | undefined;
  getStats(): BrowserRouterStats;
  unbind(): void;
}

export interface CreateRouteRequestHandlerOptions {
  basePath?: string;
  bypassRouterCache?: boolean;
  csrfProtect?: boolean;
  maxBodyBytes?: number;
  allowExternalRedirects?: boolean;
  allowedRedirectOrigins?: readonly string[];
  actionRedirectTo?: string;
  renderDocument?: (ctx: {
    state: RouterState;
    status: number;
    request: Request;
  }) => string | Promise<string>;
  onError?: (err: Error, request: Request) => void;
}

export interface CreateRemoteRouteClientOptions {
  baseUrl?: string;
  basePath?: string;
  fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  headers?: Record<string, string>;
  dedupe?: boolean;
}

export interface RemoteRoutePayload<TData = unknown> {
  status: number;
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  data: TData;
  layouts?: MatchedLayoutEntry[];
  meta?: RouteMeta;
  redirectTo?: string;
}

interface CompiledSegment {
  type: 'static' | 'param' | 'optional_param' | 'wildcard';
  value: string;
}

interface CompiledRoute {
  definition: RouteDefinition<any, any, any, any, any>;
  chain: RouteDefinition<any, any, any, any, any>[];
  publicPath: string;
  groups: string[];
  segments: CompiledSegment[];
  score: number;
  staticCount: number;
}

function escapeRouteHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isGroupSegment(seg: string): boolean {
  return /^\([^/()]+\)$/.test(seg);
}

export function normalizeBasePath(basePath?: string): string {
  if (!basePath) return '';
  const trimmed = basePath.trim();
  if (!trimmed || trimmed === '/') return '';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.replace(/\/+$/, '');
}

export function stripBasePath(
  rawPath: string,
  basePath?: string
): { path: string; matchedBasePath: boolean } {
  const normalizedBase = normalizeBasePath(basePath);
  if (!normalizedBase) {
    return { path: rawPath || '/', matchedBasePath: true };
  }
  const qIdx = rawPath.indexOf('?');
  const hIdx = rawPath.indexOf('#');
  let splitIdx = -1;
  if (qIdx >= 0 && hIdx >= 0) splitIdx = Math.min(qIdx, hIdx);
  else splitIdx = Math.max(qIdx, hIdx);

  const pathOnly = splitIdx >= 0 ? rawPath.slice(0, splitIdx) : rawPath;
  const suffix = splitIdx >= 0 ? rawPath.slice(splitIdx) : '';
  const cleanPath = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;

  if (cleanPath === normalizedBase || cleanPath === `${normalizedBase}/`) {
    return { path: `/${suffix}`, matchedBasePath: true };
  }
  if (cleanPath.startsWith(`${normalizedBase}/`)) {
    const stripped = cleanPath.slice(normalizedBase.length) || '/';
    return { path: `${stripped}${suffix}`, matchedBasePath: true };
  }
  return { path: rawPath, matchedBasePath: false };
}

export function withBasePath(rawPath: string, basePath?: string): string {
  const normalizedBase = normalizeBasePath(basePath);
  if (!normalizedBase) return rawPath || '/';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawPath) || rawPath.startsWith('//')) {
    return rawPath;
  }
  const clean = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (clean === normalizedBase || clean.startsWith(`${normalizedBase}/`) || clean.startsWith(`${normalizedBase}?`)) {
    return clean;
  }
  if (clean === '/') return normalizedBase;
  if (clean.startsWith('/?')) return `${normalizedBase}${clean.slice(1)}`;
  return `${normalizedBase}${clean}`;
}

export function isSafeRedirectTarget(
  target: string,
  options: { allowExternal?: boolean; allowedOrigins?: readonly string[] } = {}
): boolean {
  const trimmed = target.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('\\\\') ||
    trimmed.startsWith('/\\') ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return false;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return false;
      }
      if (options.allowExternal) return true;
      if (options.allowedOrigins) {
        const targetOrigin = parsed.origin.toLowerCase();
        if (options.allowedOrigins.some((o) => o.trim().replace(/\/+$/, '').toLowerCase() === targetOrigin)) {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }
  if (!trimmed.startsWith('/') && !trimmed.startsWith('?') && !trimmed.startsWith('#')) {
    return false;
  }
  try {
    return new URL(trimmed, 'https://valdevra.local').origin === 'https://valdevra.local';
  } catch {
    return false;
  }
}

const UNSAFE_ROUTER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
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

function setRouterProp(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function sanitizeShallowRouterRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!UNSAFE_ROUTER_KEYS.has(k)) setRouterProp(out, k, v);
  }
  return out;
}

function sanitizeRouterPayload<T>(value: T, depth = 0): T {
  if (depth > 32 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeRouterPayload(item, depth + 1)) as unknown as T;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (!UNSAFE_ROUTER_KEYS.has(k)) setRouterProp(clean, k, sanitizeRouterPayload(v, depth + 1));
  }
  return clean as T;
}

function setQueryEntry(out: ParsedSearchParams, key: string, val: string): void {
  if (UNSAFE_ROUTER_KEYS.has(key)) return;
  const hasExisting = Object.prototype.hasOwnProperty.call(out, key);
  const existing = hasExisting ? out[key] : undefined;
  const nextVal =
    existing === undefined ? val : Array.isArray(existing) ? [...existing, val] : [existing, val];
  setRouterProp(out, key, nextVal);
}

export function parseSearchParams(input: string | URLSearchParams): ParsedSearchParams {
  const out: ParsedSearchParams = {};
  if (!input) return out;

  if (typeof URLSearchParams !== 'undefined' && input instanceof URLSearchParams) {
    for (const [key, val] of input.entries()) {
      setQueryEntry(out, key, val);
    }
    return out;
  }

  const raw = String(input).replace(/^\?/, '');
  if (!raw) return out;
  for (const pair of raw.split('&')) {
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
    const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
    let key = rawKey;
    let val = rawVal;
    try {
      key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
    } catch {
      key = rawKey;
    }
    try {
      val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
    } catch {
      val = rawVal;
    }
    setQueryEntry(out, key, val);
  }
  return out;
}

export function flattenSearchParams(parsed: ParsedSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(parsed)) {
    if (!UNSAFE_ROUTER_KEYS.has(key)) {
      setRouterProp(out, key, Array.isArray(val) ? String(val[val.length - 1] ?? '') : val);
    }
  }
  return out;
}

export function serializeSearchParams(
  params: QueryInput,
  options: { sort?: boolean; includeEmpty?: boolean } = {}
): string {
  const keys = Object.keys(params);
  if (options.sort) keys.sort();

  const parts: string[] = [];
  for (const key of keys) {
    const val = params[key];
    if (val === undefined || val === null) continue;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item === undefined || item === null) continue;
        const s = String(item);
        if (!options.includeEmpty && s === '') continue;
        parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(s)}`);
      }
      continue;
    }
    const s = String(val);
    if (!options.includeEmpty && s === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(s)}`);
  }
  return parts.join('&');
}

function normalizePath(raw: string): {
  pathname: string;
  query: Record<string, string>;
  searchParams: ParsedSearchParams;
  hash: string;
} {
  const hashIdx = raw.indexOf('#');
  const hash = hashIdx >= 0 ? raw.slice(hashIdx) : '';
  const withoutHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;

  const qIdx = withoutHash.indexOf('?');
  const rawPath = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const rawQuery = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : '';

  const cleaned = rawPath === '/' || rawPath === '' ? '/' : rawPath.replace(/\/+$/, '') || '/';
  const searchParams = parseSearchParams(rawQuery);
  const query = flattenSearchParams(searchParams);

  return {
    pathname: cleaned.startsWith('/') ? cleaned : `/${cleaned}`,
    query,
    searchParams,
    hash,
  };
}

function compilePattern(pattern: string): {
  segments: CompiledSegment[];
  score: number;
  staticCount: number;
  publicPath: string;
  groups: string[];
} {
  const rawParts =
    pattern === '/' ? [] : pattern.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const groups: string[] = [];
  const publicParts: string[] = [];

  for (const part of rawParts) {
    if (isGroupSegment(part)) {
      groups.push(part.slice(1, -1));
    } else {
      publicParts.push(part);
    }
  }

  const publicPath = publicParts.length === 0 ? '/' : `/${publicParts.join('/')}`;
  if (publicParts.length === 0) {
    return { segments: [], score: 1000, staticCount: 1, publicPath: '/', groups };
  }

  let score = 0;
  let staticCount = 0;
  const segments: CompiledSegment[] = publicParts.map((part) => {
    if (part.startsWith('*')) {
      score += 1;
      return { type: 'wildcard', value: part.slice(1) || 'wildcard' };
    }
    if (part.startsWith(':') && part.endsWith('?') && part.length > 2) {
      score += 10;
      return { type: 'optional_param', value: part.slice(1, -1) };
    }
    if (part.startsWith(':')) {
      score += 25;
      return { type: 'param', value: part.slice(1) };
    }
    score += 100;
    staticCount += 1;
    return { type: 'static', value: part };
  });

  return { segments, score, staticCount, publicPath, groups };
}

function joinPaths(parent: string, child: string): string {
  if (!child || child === '/') {
    return parent || '/';
  }
  if (child.startsWith('/')) {
    if (!parent || parent === '/') return child;
    return `${parent.replace(/\/+$/, '')}${child}` || '/';
  }
  if (!parent || parent === '/') return `/${child}`;
  return `${parent.replace(/\/+$/, '')}/${child}`;
}

function flattenRoutes(
  routes: RouteDefinition<any, any, any, any, any>[],
  parentPath = '',
  parentChain: RouteDefinition<any, any, any, any, any>[] = []
): CompiledRoute[] {
  const out: CompiledRoute[] = [];
  for (const route of routes) {
    const fullPath = parentPath ? joinPaths(parentPath, route.path) : route.path;
    const chain = [...parentChain, route];
    const hasChildren = Boolean(route.children && route.children.length > 0);
    const isLayoutOnly = Boolean(route.layout && hasChildren);

    if (!isLayoutOnly && !route.isNotFound) {
      const { segments, score, staticCount, publicPath, groups } = compilePattern(fullPath);
      out.push({
        definition: { ...route, path: publicPath },
        chain,
        publicPath,
        groups,
        segments,
        score,
        staticCount,
      });
    }

    if (hasChildren) {
      out.push(...flattenRoutes(route.children!, fullPath, chain));
    }
  }

  return out.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.staticCount - a.staticCount;
  });
}

function matchCompiledSegments(
  segments: CompiledSegment[],
  inputParts: string[]
): Record<string, string> | null {
  function step(
    segIdx: number,
    partIdx: number,
    params: Record<string, string>
  ): Record<string, string> | null {
    if (segIdx === segments.length) {
      return partIdx === inputParts.length ? params : null;
    }

    const seg = segments[segIdx];
    if (seg.type === 'wildcard') {
      const decodedTail: string[] = [];
      for (let j = partIdx; j < inputParts.length; j++) {
        try {
          decodedTail.push(decodeURIComponent(inputParts[j]));
        } catch {
          return null;
        }
      }
      if (UNSAFE_ROUTER_KEYS.has(seg.value)) return { ...params };
      const next = { ...params };
      setRouterProp(next, seg.value, decodedTail.join('/'));
      return next;
    }

    if (seg.type === 'optional_param') {
      if (partIdx < inputParts.length) {
        try {
          const decoded = decodeURIComponent(inputParts[partIdx]);
          const next = { ...params };
          if (!UNSAFE_ROUTER_KEYS.has(seg.value)) {
            setRouterProp(next, seg.value, decoded);
          }
          const consumed = step(segIdx + 1, partIdx + 1, next);
          if (consumed) return consumed;
        } catch {
          return null;
        }
      }
      return step(segIdx + 1, partIdx, params);
    }

    if (partIdx >= inputParts.length) {
      return null;
    }

    if (seg.type === 'param') {
      try {
        const decoded = decodeURIComponent(inputParts[partIdx]);
        const next = { ...params };
        if (!UNSAFE_ROUTER_KEYS.has(seg.value)) {
          setRouterProp(next, seg.value, decoded);
        }
        return step(segIdx + 1, partIdx + 1, next);
      } catch {
        return null;
      }
    }

    if (seg.value === inputParts[partIdx]) {
      return step(segIdx + 1, partIdx + 1, params);
    }
    return null;
  }

  return step(0, 0, {});
}

function mergeChainMeta(chain: RouteDefinition<any, any, any, any, any>[]): RouteMeta {
  const merged: RouteMeta = {};
  const tagSet = new Set<string>();
  for (const item of chain) {
    if (!item.meta) continue;
    for (const [k, v] of Object.entries(item.meta)) {
      if (UNSAFE_ROUTER_KEYS.has(k)) continue;
      if (k === 'tags' && Array.isArray(v)) {
        for (const t of v) tagSet.add(String(t));
      } else if (v !== undefined) {
        setRouterProp(merged, k, v);
      }
    }
  }
  if (tagSet.size > 0) {
    merged.tags = Array.from(tagSet);
  }
  return merged;
}

export function buildHref(
  pattern: string,
  params: Record<string, string | number | undefined> = {},
  query: QueryInput = {},
  options: { basePath?: string; sortQuery?: boolean } = {}
): string {
  const parts =
    pattern === '/' ? [] : pattern.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const resolvedParts: string[] = [];
  const own = (k: string) => (Object.prototype.hasOwnProperty.call(params, k) ? params[k] : undefined);

  for (const part of parts) {
    if (isGroupSegment(part)) continue;
    if (part.startsWith('*')) {
      const key = part.slice(1) || 'wildcard';
      const val = own(key);
      if (val !== undefined && String(val).length > 0) {
        resolvedParts.push(
          ...String(val)
            .replace(/^\/+/, '')
            .split('/')
            .map((s) => encodeURIComponent(s))
        );
      }
      continue;
    }
    if (part.startsWith(':') && part.endsWith('?') && part.length > 2) {
      const key = part.slice(1, -1);
      const val = own(key);
      if (val !== undefined && String(val).length > 0) {
        resolvedParts.push(encodeURIComponent(String(val)));
      }
      continue;
    }
    if (part.startsWith(':')) {
      const key = part.slice(1);
      const val = own(key);
      if (val === undefined) {
        throw new Error(`Missing required route parameter "${key}" for pattern "${pattern}"`);
      }
      resolvedParts.push(encodeURIComponent(String(val)));
      continue;
    }
    resolvedParts.push(part);
  }

  const rawPathname = resolvedParts.length === 0 ? '/' : `/${resolvedParts.join('/')}`;
  const pathname = options.basePath ? withBasePath(rawPathname, options.basePath) : rawPathname;
  const qs = serializeSearchParams(query, { sort: options.sortQuery, includeEmpty: true });

  return qs.length > 0 ? `${pathname}?${qs}` : pathname;
}

export function resolveRouteHref<TPath extends string>(
  route: { path: TPath },
  params?: ExtractRouteParams<TPath>,
  query?: QueryInput,
  options?: { basePath?: string; sortQuery?: boolean }
): string {
  return buildHref(
    route.path,
    (params ?? {}) as Record<string, string | number | undefined>,
    query ?? {},
    options
  );
}

export function compileFileRoutes(filePaths: string[], rootPrefix = 'src/routes'): FileRouteEntry[] {
  const normalizedPrefix = rootPrefix.replace(/^\/+|\/+$/g, '');
  const entries: FileRouteEntry[] = [];

  for (const rawFile of filePaths) {
    const cleanFile = rawFile.replace(/\\/g, '/').replace(/^\.\//, '');
    if (/\.(test|spec|d)\.(ts|tsx|js|mjs)$/i.test(cleanFile)) continue;

    const stripped =
      normalizedPrefix && cleanFile.startsWith(`${normalizedPrefix}/`)
        ? cleanFile.slice(normalizedPrefix.length + 1)
        : cleanFile.replace(/^routes\//, '');

    const noExt = stripped.replace(/(?:\.(static|page|route))?\.(ts|tsx|mts|js|mjs|jsx)$/i, '');
    const rawSegs = noExt.split('/').filter(Boolean);
    const lastSeg = rawSegs[rawSegs.length - 1] ?? '';

    const isLayout = lastSeg === '_layout';
    const isErrorBoundary = lastSeg === '_error';
    const isNotFound = lastSeg === '_404';
    const isApi = rawSegs[0] === 'api';

    const routeSegs = isLayout || isErrorBoundary || isNotFound ? rawSegs.slice(0, -1) : rawSegs;
    if (routeSegs.length > 0 && routeSegs[routeSegs.length - 1] === 'index') {
      routeSegs.pop();
    }

    const groups: string[] = [];
    const params: string[] = [];
    const optionalParams: string[] = [];
    const patternParts: string[] = [];
    const publicParts: string[] = [];
    let score = 0;

    for (const seg of routeSegs) {
      if (isGroupSegment(seg)) {
        groups.push(seg.slice(1, -1));
        patternParts.push(seg);
        continue;
      }
      const catchAllMatch = seg.match(/^\[\.\.\.([^\]]+)\]$/);
      if (catchAllMatch) {
        const paramName = catchAllMatch[1];
        params.push(paramName);
        patternParts.push(`*${paramName}`);
        publicParts.push(`*${paramName}`);
        score += 1;
        continue;
      }
      const optMatch = seg.match(/^\[\[([^\]]+)\]\]$/);
      if (optMatch) {
        const paramName = optMatch[1];
        optionalParams.push(paramName);
        patternParts.push(`:${paramName}?`);
        publicParts.push(`:${paramName}?`);
        score += 10;
        continue;
      }
      const dynMatch = seg.match(/^\[([^\]]+)\]$/);
      if (dynMatch) {
        const paramName = dynMatch[1];
        params.push(paramName);
        patternParts.push(`:${paramName}`);
        publicParts.push(`:${paramName}`);
        score += 25;
        continue;
      }
      patternParts.push(seg);
      publicParts.push(seg);
      score += 100;
    }

    const pattern = patternParts.length === 0 ? '/' : `/${patternParts.join('/')}`;
    const publicPattern = publicParts.length === 0 ? '/' : `/${publicParts.join('/')}`;

    entries.push({
      file: cleanFile,
      pattern,
      publicPattern,
      groups,
      params,
      optionalParams,
      isLayout,
      isErrorBoundary,
      isNotFound,
      isApi,
      score: routeSegs.length === 0 && !isLayout && !isNotFound ? 1000 : score,
    });
  }

  return entries.sort((a, b) => {
    if (a.isLayout !== b.isLayout) return a.isLayout ? -1 : 1;
    return b.score - a.score;
  });
}

export function defineRoute<
  TData = any,
  TActionInput = any,
  TActionResult = any,
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
>(
  route: RouteDefinition<TData, TActionInput, TActionResult, TParams, TQuery>
): RouteDefinition<any, any, any, any, any> {
  return route;
}

export function defineTypedRoute<
  const TPath extends string,
  TData = unknown,
  TActionInput = unknown,
  TActionResult = unknown,
  TQuery extends Record<string, string> = Record<string, string>,
>(
  route: RouteDefinition<
    TData,
    TActionInput,
    TActionResult,
    NoInfer<ExtractRouteParams<TPath>>,
    TQuery
  > & { path: TPath }
): TypedRouteDefinition<TPath, TData, TActionInput, TActionResult, TQuery> {
  return {
    ...route,
    pattern: route.path,
    href(params?: ExtractRouteParams<TPath>, query?: QueryInput): string {
      return buildHref(
        route.path,
        (params ?? {}) as Record<string, string | number | undefined>,
        query ?? {}
      );
    },
  };
}

export function generateRouteManifest(
  routes: RouteDefinition<any, any, any, any, any>[],
  options: { basePath?: string; now?: () => number } = {}
): RouteManifest {
  const basePath = normalizeBasePath(options.basePath);
  const compiled = flattenRoutes(routes);
  let layoutsCount = 0;

  function countLayouts(list: RouteDefinition<any, any, any, any, any>[]) {
    for (const r of list) {
      if (r.layout) layoutsCount += 1;
      if (r.children) countLayouts(r.children);
    }
  }
  countLayouts(routes);

  const manifestEntries: RouteManifestEntry[] = compiled.map((c, idx) => {
    const params: string[] = [];
    const optionalParams: string[] = [];
    let wildcardParam: string | undefined;
    for (const seg of c.segments) {
      if (seg.type === 'param') params.push(seg.value);
      else if (seg.type === 'optional_param') optionalParams.push(seg.value);
      else if (seg.type === 'wildcard') wildcardParam = seg.value;
    }
    const last = c.definition;
    const redirectStr =
      typeof last.redirectTo === 'string' ? last.redirectTo : last.redirectTo?.to;
    const fullChainMeta = mergeChainMeta(c.chain);

    return {
      id: last.name || `route_${idx + 1}`,
      ...(last.name ? { name: last.name } : {}),
      path: last.path,
      publicPath: basePath ? withBasePath(c.publicPath, basePath) : c.publicPath,
      groups: [...c.groups],
      params,
      optionalParams,
      ...(wildcardParam ? { wildcardParam } : {}),
      hasLayout: c.chain.some((r) => Boolean(r.layout || r.renderLayout)),
      hasGuard: c.chain.some((r) => Boolean(r.guard)),
      hasMiddleware: c.chain.some((r) => Boolean(r.middleware && r.middleware.length > 0)),
      hasLoader: c.chain.some((r) => Boolean(r.loader)),
      hasAction: Boolean(last.action),
      hasLazy: c.chain.some((r) => Boolean(r.lazy)),
      hasErrorBoundary: c.chain.some((r) => Boolean(r.errorBoundary)),
      ...(redirectStr ? { redirectTo: redirectStr } : {}),
      meta: fullChainMeta,
      ...(last.cache
        ? {
            cache: {
              ...(last.cache.ttlMs !== undefined ? { ttlMs: last.cache.ttlMs } : {}),
              ...(last.cache.staleWhileRevalidateMs !== undefined
                ? { staleWhileRevalidateMs: last.cache.staleWhileRevalidateMs }
                : {}),
            },
          }
        : {}),
      chainNames: c.chain.map((r) => r.name ?? r.path),
    };
  });

  const staticRoutes = manifestEntries.filter(
    (e) => e.params.length === 0 && e.optionalParams.length === 0 && !e.wildcardParam
  ).length;
  const dynamicRoutes = manifestEntries.length - staticRoutes;
  const redirectsCount = manifestEntries.filter((e) => Boolean(e.redirectTo)).length;

  return {
    version: 1,
    basePath,
    generatedAt: new Date((options.now ?? Date.now)()).toISOString(),
    routes: manifestEntries,
    notFoundDefined: routes.some((r) => Boolean(r.isNotFound)),
    stats: {
      totalRoutes: manifestEntries.length,
      staticRoutes,
      dynamicRoutes,
      layoutsCount,
      redirectsCount,
    },
  };
}

interface CacheEntry {
  cacheKey: string;
  path: string;
  storedAt: number;
  expiresAt: number;
  staleUntil: number;
  tags: string[];
  matched: RouteMatch;
  leafData: unknown;
  loaderDataByRoute: Record<string, unknown>;
  layouts: MatchedLayoutEntry[];
}

export function createRouter(
  routes: RouteDefinition<any, any, any, any, any>[],
  initialPathOrOptions: string | CreateRouterOptions = '/',
  maybeOptions: CreateRouterOptions = {}
) {
  const options: CreateRouterOptions =
    typeof initialPathOrOptions === 'string'
      ? { ...maybeOptions, initialPath: initialPathOrOptions }
      : { ...initialPathOrOptions };

  const basePath = normalizeBasePath(options.basePath);
  const rawInitPath = options.initialPath ?? '/';
  const initNormalized = stripBasePath(rawInitPath, basePath);
  const initialPath = initNormalized.matchedBasePath ? initNormalized.path : '/';
  const maxPrefetchEntries = sanitizeFiniteInt(options.maxPrefetchEntries, 200, 1);
  const maxTraces = sanitizeFiniteInt(options.maxTraces, 250, 10);
  const defaultLoaderCacheTtlMs = sanitizeFiniteNumber(options.defaultLoaderCacheTtlMs, 0, 0);
  const dedupeLoaders = options.dedupeLoaders ?? true;
  const getNow = options.now ?? (() => Date.now());

  const compiled = flattenRoutes(routes);
  const notFoundRoute = routes.find((r) => r.isNotFound);

  // Index named routes across full nested tree for O(1) lookup by name
  const namedRoutes = new Map<string, { fullPattern: string; route: RouteDefinition<any, any, any, any, any> }>();
  function indexNamed(list: RouteDefinition<any, any, any, any, any>[], parentPath = '') {
    for (const r of list) {
      const fullPath = parentPath ? joinPaths(parentPath, r.path) : r.path;
      if (r.name) {
        namedRoutes.set(r.name, { fullPattern: fullPath, route: r });
      }
      if (r.children) indexNamed(r.children, fullPath);
    }
  }
  indexNamed(routes);

  // Track lazy route resolution cleanly (supports retries after network failure)
  const lazyResolved = new WeakSet<RouteDefinition<any, any, any, any, any>>();
  const lazyInflight = new WeakMap<RouteDefinition<any, any, any, any, any>, Promise<void>>();

  const parsedInit = normalizePath(initialPath);

  const current: Signal<RouterState> = signal<RouterState>(
    {
      path: parsedInit.pathname,
      params: {},
      query: parsedInit.query,
      searchParams: parsedInit.searchParams,
      data: null,
      status: 'matched',
    },
    { name: 'router.current' }
  );

  const querySignal: Signal<Record<string, string>> = signal<Record<string, string>>(
    parsedInit.query,
    { name: 'router.query' }
  );

  const transition: Signal<NavigationTransitionState> = signal<NavigationTransitionState>(
    {
      isNavigating: false,
      isSubmitting: false,
      phase: 'idle',
      fromPath: parsedInit.pathname,
      targetPath: null,
      startedAt: null,
    },
    { name: 'router.transition' }
  );

  const historyStack: string[] = [initialPath];
  let historyIndex = 0;
  const traces: NavigationTrace[] = [];

  // Bounded LRU cache + tag index + in-flight dedupers
  const prefetchCache = new Map<string, CacheEntry>();
  const cacheTags = new Map<string, Set<string>>();
  const inflightLoads = new Map<
    string,
    Promise<{
      leafData: unknown;
      loaderDataByRoute: Record<string, unknown>;
      layouts: MatchedLayoutEntry[];
    }>
  >();
  const backgroundRevalidations = new Set<Promise<void>>();
  const cacheEpochs = new Map<string, number>();
  let globalCacheEpoch = 0;

  let prefetchHits = 0;
  let staleHits = 0;
  let prefetchMisses = 0;
  let cacheEvictions = 0;
  let dedupedLoaders = 0;
  let tagInvalidations = 0;

  let activeNavController: AbortController | null = null;
  let navSequence = 0;

  const beforeHooks = new Set<
    (ctx: { from: string; to: string }) => BeforeNavigateDecision | void | Promise<BeforeNavigateDecision | void>
  >();
  const afterHooks = new Set<(state: RouterState, meta: AfterNavigateMeta) => void | Promise<void>>();
  const errorHooks = new Set<(err: Error, ctx: { path: string }) => void>();
  const transitionHooks = new Set<(state: NavigationTransitionState) => void>();

  function setTransition(next: NavigationTransitionState) {
    transition.set(next);
    for (const hook of transitionHooks) {
      try {
        hook(next);
      } catch {
        // Isolate observer hook failures
      }
    }
  }

  function resetTransitionToIdle(fromPath: string) {
    setTransition({
      isNavigating: false,
      isSubmitting: false,
      phase: 'idle',
      fromPath,
      targetPath: null,
      startedAt: null,
    });
  }

  function recordTrace(entry: NavigationTrace) {
    traces.unshift(entry);
    if (traces.length > maxTraces) {
      traces.length = maxTraces;
    }
  }

  function removeCacheEntry(cacheKey: string): boolean {
    const existing = prefetchCache.get(cacheKey);
    if (!existing) return false;
    prefetchCache.delete(cacheKey);
    for (const tag of existing.tags) {
      const bucket = cacheTags.get(tag);
      if (!bucket) continue;
      bucket.delete(cacheKey);
      if (bucket.size === 0) cacheTags.delete(tag);
    }
    cacheEpochs.set(cacheKey, (cacheEpochs.get(cacheKey) ?? 0) + 1);
    return true;
  }

  function setCacheEntry(entry: CacheEntry) {
    if (prefetchCache.has(entry.cacheKey)) {
      removeCacheEntry(entry.cacheKey);
    }
    while (prefetchCache.size >= maxPrefetchEntries) {
      const oldestKey = prefetchCache.keys().next().value;
      if (oldestKey === undefined) break;
      removeCacheEntry(oldestKey);
      cacheEvictions += 1;
    }
    prefetchCache.set(entry.cacheKey, entry);
    for (const tag of entry.tags) {
      let bucket = cacheTags.get(tag);
      if (!bucket) {
        bucket = new Set<string>();
        cacheTags.set(tag, bucket);
      }
      bucket.add(entry.cacheKey);
    }
  }

  function getCachedEntry(cacheKey: string): CacheEntry | undefined {
    const entry = prefetchCache.get(cacheKey);
    if (!entry) return undefined;
    // Promote LRU order
    prefetchCache.delete(cacheKey);
    prefetchCache.set(cacheKey, entry);
    return entry;
  }

  function invalidateTag(tag: string): number {
    const normalized = tag.trim();
    if (!normalized) return 0;
    const bucket = cacheTags.get(normalized);
    if (!bucket) return 0;
    let count = 0;
    for (const key of Array.from(bucket)) {
      if (removeCacheEntry(key)) count += 1;
    }
    tagInvalidations += count;
    return count;
  }

  function clearAllCache(): number {
    const count = prefetchCache.size;
    globalCacheEpoch += 1;
    for (const key of prefetchCache.keys()) {
      cacheEpochs.set(key, (cacheEpochs.get(key) ?? 0) + 1);
    }
    prefetchCache.clear();
    cacheTags.clear();
    return count;
  }

  function invalidatePrefetch(rawPath?: string): number {
    if (!rawPath) {
      return clearAllCache();
    }
    const stripped = stripBasePath(rawPath, basePath).path;
    let removed = 0;
    for (const [key, entry] of Array.from(prefetchCache.entries())) {
      if (key === rawPath || key === stripped || entry.path === rawPath || entry.path === stripped) {
        if (removeCacheEntry(key)) removed += 1;
      }
    }
    return removed;
  }

  function invalidateRoute(pathOrName?: string): number {
    if (!pathOrName) {
      return invalidatePrefetch();
    }
    const named = namedRoutes.get(pathOrName);
    if (named) {
      const publicPattern = compilePattern(named.fullPattern).publicPath;
      let removed = 0;
      for (const [key, entry] of Array.from(prefetchCache.entries())) {
        if (entry.matched.route.name === pathOrName || entry.matched.route.path === publicPattern) {
          if (removeCacheEntry(key)) removed += 1;
        }
      }
      return removed;
    }
    return invalidatePrefetch(pathOrName);
  }

  function stripInboundPath(rawPath: string): string {
    const stripped = stripBasePath(rawPath, basePath);
    return stripped.matchedBasePath ? stripped.path : rawPath;
  }

  function match(rawPath: string): RouteMatch | null {
    const start = performance.now();
    const effectiveRaw = stripInboundPath(rawPath);
    const { pathname, query, searchParams } = normalizePath(effectiveRaw);
    const inputParts = pathname === '/' ? [] : pathname.slice(1).split('/').filter(Boolean);

    for (const candidate of compiled) {
      const matchedParams = matchCompiledSegments(candidate.segments, inputParts);
      if (matchedParams) {
        return {
          route: candidate.definition,
          params: matchedParams,
          query,
          searchParams,
          matchedChain: candidate.chain,
          mergedMeta: mergeChainMeta(candidate.chain),
          groups: candidate.groups,
          timingMs: Number((performance.now() - start).toFixed(4)),
        };
      }
    }
    return null;
  }

  async function resolveLazyRoute(routeDef: RouteDefinition<any, any, any, any, any>): Promise<void> {
    if (!routeDef.lazy || lazyResolved.has(routeDef)) return;
    let promise = lazyInflight.get(routeDef);
    if (!promise) {
      promise = Promise.resolve(routeDef.lazy())
        .then((rawMod) => {
          const mod =
            typeof rawMod === 'object' && rawMod !== null && 'default' in rawMod && rawMod.default
              ? rawMod.default
              : (rawMod as LazyRouteModule<any, any, any>);
          if (mod && typeof mod === 'object') {
            if (mod.meta) routeDef.meta = { ...(routeDef.meta ?? {}), ...mod.meta };
            if (mod.paramsSchema && !routeDef.paramsSchema) routeDef.paramsSchema = mod.paramsSchema;
            if (mod.querySchema && !routeDef.querySchema) routeDef.querySchema = mod.querySchema;
            if (mod.actionSchema && !routeDef.actionSchema) routeDef.actionSchema = mod.actionSchema;
            if (mod.middleware && !routeDef.middleware) routeDef.middleware = mod.middleware;
            if (mod.guard && !routeDef.guard) routeDef.guard = mod.guard;
            if (mod.loader && !routeDef.loader) routeDef.loader = mod.loader;
            if (mod.action && !routeDef.action) routeDef.action = mod.action;
            if (mod.renderLayout && !routeDef.renderLayout) routeDef.renderLayout = mod.renderLayout;
            if (mod.renderPage && !routeDef.renderPage) routeDef.renderPage = mod.renderPage;
            if (mod.errorBoundary && !routeDef.errorBoundary) routeDef.errorBoundary = mod.errorBoundary;
            if (mod.cache && !routeDef.cache) routeDef.cache = mod.cache;
            if (mod.retry && !routeDef.retry) routeDef.retry = mod.retry;
          }
          lazyResolved.add(routeDef);
        })
        .catch((err) => {
          lazyInflight.delete(routeDef);
          throw err;
        })
        .finally(() => {
          lazyInflight.delete(routeDef);
        });
      lazyInflight.set(routeDef, promise);
    }
    await promise;
  }

  async function hydrateChainLazy(matched: RouteMatch): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const seg of matched.matchedChain) {
      if (seg.lazy && !lazyResolved.has(seg)) {
        tasks.push(resolveLazyRoute(seg));
      }
    }
    if (matched.route.lazy && !lazyResolved.has(matched.route)) {
      tasks.push(resolveLazyRoute(matched.route));
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
      matched.mergedMeta = mergeChainMeta(matched.matchedChain);
    }
  }

  function composeRenderedHtml(
    matched: RouteMatch,
    loaderDataByRoute: Record<string, unknown>,
    leafData: unknown,
    locals?: Record<string, unknown>
  ): string | undefined {
    const hasCustomRenderers = matched.matchedChain.some((r) => r.renderPage || r.renderLayout);
    if (!hasCustomRenderers) return undefined;

    let html = matched.route.renderPage
      ? matched.route.renderPage({
          path: matched.route.path,
          params: matched.params,
          data: leafData,
          locals,
        })
      : '';

    for (let i = matched.matchedChain.length - 1; i >= 0; i--) {
      const seg = matched.matchedChain[i];
      if (seg.renderLayout) {
        const key = seg.name ?? seg.path;
        html = seg.renderLayout({
          path: matched.route.path,
          params: matched.params,
          data: Object.prototype.hasOwnProperty.call(loaderDataByRoute, key)
            ? loaderDataByRoute[key]
            : undefined,
          locals,
          childrenHtml: html,
        });
      }
    }
    return html;
  }

  async function invokeLoaderWithRetry(
    item: RouteDefinition<any, any, any, any, any>,
    ctx: RouteContext
  ): Promise<unknown> {
    if (!item.loader) return undefined;
    const maxAttempts = Math.min(5, sanitizeFiniteInt(item.retry?.maxAttempts, 1, 1));
    const baseDelay = sanitizeFiniteNumber(item.retry?.delayMs, 25, 0);
    const backoffFactor = sanitizeFiniteNumber(item.retry?.backoffFactor, 2, 1);

    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (ctx.signal?.aborted) {
        throw new Error('Loader aborted');
      }
      try {
        return await item.loader(ctx);
      } catch (err) {
        lastErr = err;
        if (attempt >= maxAttempts || ctx.signal?.aborted) {
          throw err;
        }
        const rawWait = Math.round(baseDelay * Math.pow(backoffFactor, attempt - 1));
        const waitMs = Number.isFinite(rawWait)
          ? Math.min(MAX_SAFE_TIMER_MS, Math.max(0, rawWait))
          : MAX_SAFE_TIMER_MS;
        if (waitMs > 0) {
          await new Promise<void>((resolve) => {
            let onAbort: (() => void) | undefined;
            const timer = setTimeout(() => {
              if (ctx.signal && onAbort) {
                ctx.signal.removeEventListener('abort', onAbort);
              }
              resolve();
            }, waitMs);
            if (ctx.signal) {
              onAbort = () => {
                clearTimeout(timer);
                resolve();
              };
              ctx.signal.addEventListener('abort', onAbort, { once: true });
            }
          });
        }
      }
    }
    throw lastErr;
  }

  async function executeChainLoaders(
    matched: RouteMatch,
    pathname: string,
    abortSignal: AbortSignal,
    locals: Record<string, unknown>,
    request?: Request
  ): Promise<{ leafData: unknown; loaderDataByRoute: Record<string, unknown>; layouts: MatchedLayoutEntry[] }> {
    const loaderDataByRoute: Record<string, unknown> = {};
    const layouts: MatchedLayoutEntry[] = [];
    let leafData: unknown = null;

    const loaderTasks = matched.matchedChain.map(async (item, index) => {
      const isLeaf = index === matched.matchedChain.length - 1;
      const ctx: RouteContext = {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        locals,
        signal: abortSignal,
        meta: matched.mergedMeta,
        ...(request ? { request } : {}),
      };
      const value = await invokeLoaderWithRetry(item, ctx);
      return { item, index, isLeaf, value };
    });

    const settled = await Promise.all(loaderTasks);
    for (const entry of settled) {
      const routeKey = entry.item.name ?? entry.item.path;
      if (entry.value !== undefined && !UNSAFE_ROUTER_KEYS.has(routeKey)) {
        setRouterProp(loaderDataByRoute, routeKey, entry.value);
      }
      if (entry.isLeaf) {
        leafData = entry.value ?? null;
      } else if (entry.item.layout || entry.item.renderLayout || entry.value !== undefined) {
        layouts.push({
          ...(entry.item.name ? { name: entry.item.name } : {}),
          path: entry.item.path,
          data: entry.value ?? null,
        });
      }
    }

    return { leafData, loaderDataByRoute, layouts };
  }

  function computeRouteCacheKey(
    matched: RouteMatch,
    rawNormalizedPath: string,
    ctx: RouteContext
  ): string {
    for (let i = matched.matchedChain.length - 1; i >= 0; i--) {
      const item = matched.matchedChain[i];
      if (item.cache?.key) {
        return `${matched.route.name ?? matched.route.path}:${item.cache.key(ctx)}`;
      }
    }
    return rawNormalizedPath;
  }

  function resolveCachePolicy(matched: RouteMatch): {
    ttlMs: number;
    swrMs: number;
    tags: string[];
  } {
    let ttlMs = defaultLoaderCacheTtlMs;
    let swrMs = 0;
    const tagSet = new Set<string>(matched.mergedMeta.tags ?? []);

    for (const seg of matched.matchedChain) {
      if (seg.cache?.ttlMs !== undefined) {
        ttlMs = sanitizeFiniteNumber(seg.cache.ttlMs, ttlMs, 0);
      }
      if (seg.cache?.staleWhileRevalidateMs !== undefined) {
        swrMs = sanitizeFiniteNumber(seg.cache.staleWhileRevalidateMs, swrMs, 0);
      }
      if (Array.isArray(seg.cache?.tags)) {
        for (const t of seg.cache.tags) tagSet.add(String(t));
      }
    }
    return { ttlMs, swrMs, tags: Array.from(tagSet) };
  }

  async function runChainMiddleware(
    matched: RouteMatch,
    pathname: string,
    abortSignal: AbortSignal,
    locals: Record<string, unknown>,
    request?: Request
  ): Promise<RouteMiddlewareResult> {
    const middlewares: RouteMiddleware<any, any>[] = [];
    for (const seg of matched.matchedChain) {
      if (seg.middleware && seg.middleware.length > 0) {
        middlewares.push(...seg.middleware);
      }
    }
    if (middlewares.length === 0) return { allow: true };

    const mwCtx: RouteMiddlewareContext = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      searchParams: matched.searchParams,
      locals,
      signal: abortSignal,
      meta: matched.mergedMeta,
      ...(request ? { request } : {}),
      redirect: (to: string, status: 301 | 302 | 303 | 307 | 308 = 302) => ({
        allow: false,
        redirect: to,
        status,
      }),
      block: (reason?: string) => ({
        allow: false,
        reason: reason ?? 'Navigation blocked by route middleware',
      }),
    };

    let idx = 0;
    async function dispatch(): Promise<RouteMiddlewareResult> {
      if (abortSignal.aborted) {
        return { allow: false, reason: 'Navigation aborted' };
      }
      if (idx >= middlewares.length) {
        return { allow: true };
      }
      const fn = middlewares[idx++];
      const res = await fn(mwCtx, dispatch);
      if (res && typeof res === 'object' && 'allow' in res) {
        return res;
      }
      return { allow: true };
    }

    return dispatch();
  }

  function resolveErrorBoundary(matched: RouteMatch, pathname: string, err: Error): unknown {
    for (let i = matched.matchedChain.length - 1; i >= 0; i--) {
      const candidate = matched.matchedChain[i];
      if (candidate.errorBoundary) {
        return candidate.errorBoundary({ path: pathname, params: matched.params, error: err });
      }
    }
    return undefined;
  }

  function assertSafeRedirect(target: string): { ok: true; target: string } | { ok: false; error: string } {
    if (
      !isSafeRedirectTarget(target, {
        allowExternal: options.allowExternalRedirects,
        allowedOrigins: options.allowedRedirectOrigins,
      })
    ) {
      return {
        ok: false,
        error: `Unsafe redirect target blocked: "${target}"`,
      };
    }
    return { ok: true, target };
  }

  async function runDedupedLoaders(
    dedupeKey: string,
    matched: RouteMatch,
    pathname: string,
    abortSignal: AbortSignal,
    locals: Record<string, unknown>,
    request?: Request
  ) {
    if (!dedupeLoaders || request) {
      return executeChainLoaders(matched, pathname, abortSignal, locals, request);
    }
    const existing = inflightLoads.get(dedupeKey);
    if (existing) {
      dedupedLoaders += 1;
      return existing;
    }
    const internalAc = new AbortController();
    const onCallerAbort = () => {
      // Only abort shared task if no external callers wait? Keep safe: do not kill shared load for prefetch+nav races unless nobody wants it
    };
    abortSignal.addEventListener('abort', onCallerAbort, { once: true });

    const promise = executeChainLoaders(matched, pathname, internalAc.signal, locals, request).finally(() => {
      abortSignal.removeEventListener('abort', onCallerAbort);
      if (inflightLoads.get(dedupeKey) === promise) {
        inflightLoads.delete(dedupeKey);
      }
    });
    inflightLoads.set(dedupeKey, promise);
    return promise;
  }

  async function prefetch(
    rawPath: string,
    prefetchOptions: { ttlMs?: number; staleWhileRevalidateMs?: number } = {}
  ): Promise<{ cached: boolean; path: string; timingMs: number }> {
    const start = performance.now();
    const cleanRaw = stripInboundPath(rawPath);
    const { pathname } = normalizePath(cleanRaw);

    const matched = match(cleanRaw);
    if (!matched) {
      return { cached: false, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
    }

    await hydrateChainLazy(matched);

    const locals: Record<string, unknown> = {};
    const ac = new AbortController();
    const ctx: RouteContext = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      searchParams: matched.searchParams,
      locals,
      signal: ac.signal,
      meta: matched.mergedMeta,
    };

    const cacheKey = computeRouteCacheKey(matched, cleanRaw, ctx);
    const nowMs = getNow();
    const existing = getCachedEntry(cacheKey);
    if (existing && existing.expiresAt > nowMs) {
      return { cached: true, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
    }

    const mwDecision = await runChainMiddleware(matched, pathname, ac.signal, locals);
    if (!mwDecision.allow) {
      return { cached: false, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
    }

    for (const item of matched.matchedChain) {
      if (item.guard) {
        const decision = await item.guard(ctx);
        if (!decision.allow) {
          return { cached: false, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
        }
      }
    }

    const policy = resolveCachePolicy(matched);
    const ttlMs = sanitizeFiniteNumber(
      prefetchOptions.ttlMs,
      policy.ttlMs > 0 ? policy.ttlMs : 30_000,
      0
    );
    const swrMs = sanitizeFiniteNumber(prefetchOptions.staleWhileRevalidateMs, policy.swrMs, 0);
    const tagSet = new Set<string>(policy.tags);
    for (const seg of matched.matchedChain) {
      if (typeof seg.cache?.tags === 'function') {
        for (const t of seg.cache.tags(ctx)) tagSet.add(String(t));
      }
    }

    const startEpoch = cacheEpochs.get(cacheKey) ?? 0;
    const startGlobalEpoch = globalCacheEpoch;
    const loaded = await runDedupedLoaders(cacheKey, matched, pathname, ac.signal, locals);
    const isFresh = (cacheEpochs.get(cacheKey) ?? 0) === startEpoch && globalCacheEpoch === startGlobalEpoch;
    if (isFresh) {
      const storeNow = getNow();
      setCacheEntry({
        cacheKey,
        path: cleanRaw,
        storedAt: storeNow,
        expiresAt: storeNow + ttlMs,
        staleUntil: storeNow + ttlMs + swrMs,
        tags: Array.from(tagSet),
        matched,
        leafData: loaded.leafData,
        loaderDataByRoute: loaded.loaderDataByRoute,
        layouts: loaded.layouts,
      });
    }
    return {
      cached: isFresh,
      path: pathname,
      timingMs: Number((performance.now() - start).toFixed(3)),
    };
  }

  async function resolveRequest(
    rawPath: string,
    reqOptions: ResolveRequestOptions = {}
  ): Promise<RouterState> {
    const cleanRaw = stripInboundPath(rawPath);
    const { pathname, query, searchParams } = normalizePath(cleanRaw);
    const visited = reqOptions._visitedRedirects ?? new Set<string>();
    const ac = new AbortController();
    const onAbort = () => ac.abort();
    if (reqOptions.signal) {
      if (reqOptions.signal.aborted) {
        return {
          path: pathname,
          params: {},
          query,
          searchParams,
          data: null,
          status: 'cancelled',
          error: 'Request aborted',
        };
      }
      reqOptions.signal.addEventListener('abort', onAbort, { once: true });
    }
    try {

    const matched = match(cleanRaw);
    if (!matched) {
      let nfData: unknown = null;
      if (notFoundRoute?.loader) {
        nfData = await notFoundRoute.loader({
          path: pathname,
          params: {},
          query,
          searchParams,
          locals: reqOptions.locals ?? {},
          signal: ac.signal,
          ...(reqOptions.request ? { request: reqOptions.request } : {}),
        });
      }
      return {
        path: pathname,
        params: {},
        query,
        searchParams,
        data: nfData,
        status: 'not_found',
        error: `No route matched "${pathname}"`,
        ...(notFoundRoute?.meta?.title ? { metaTitle: notFoundRoute.meta.title } : {}),
        ...(notFoundRoute?.meta ? { meta: notFoundRoute.meta } : {}),
        ...(notFoundRoute?.renderPage
          ? {
              renderedHtml: notFoundRoute.renderPage({
                path: pathname,
                params: {},
                data: nfData,
                locals: reqOptions.locals,
              }),
            }
          : {}),
      };
    }

    try {
      await hydrateChainLazy(matched);
    } catch (err) {
      const errObj = err instanceof Error ? err : new Error('Failed to load lazy route module');
      const boundaryOut = resolveErrorBoundary(matched, pathname, errObj);
      return {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        data: null,
        status: 'error',
        error: errObj.message,
        ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
      };
    }

    if (matched.route.redirectTo) {
      const target =
        typeof matched.route.redirectTo === 'string'
          ? matched.route.redirectTo
          : matched.route.redirectTo.to;
      const redirectStatus =
        typeof matched.route.redirectTo === 'string' ? 302 : (matched.route.redirectTo.status ?? 302);
      const safe = assertSafeRedirect(target);
      if (!safe.ok) {
        return {
          path: pathname,
          params: matched.params,
          query: matched.query,
          searchParams: matched.searchParams,
          data: null,
          status: 'error',
          error: safe.error,
        };
      }
      if (target === cleanRaw || visited.has(target) || visited.size >= 10) {
        return {
          path: pathname,
          params: matched.params,
          query: matched.query,
          searchParams: matched.searchParams,
          data: null,
          status: 'error',
          error: `Redirect cycle detected involving "${target}"`,
        };
      }
      const nextVisited = new Set(visited);
      nextVisited.add(cleanRaw);
      const redirected = await resolveRequest(target, {
        ...reqOptions,
        _visitedRedirects: nextVisited,
      });
      return {
        ...redirected,
        redirectStatus: redirected.redirectStatus ?? redirectStatus,
      };
    }

    const locals: Record<string, unknown> = sanitizeShallowRouterRecord(reqOptions.locals);

    try {
      for (const seg of matched.matchedChain) {
        if (seg.paramsSchema) {
          const parsed = seg.paramsSchema.safeParse(matched.params);
          if (!parsed.success) {
            throw new Error(`Invalid route params: ${parsed.errors.map((e) => e.message).join(', ')}`);
          }
        }
        if (seg.querySchema) {
          const parsed = seg.querySchema.safeParse(matched.query);
          if (!parsed.success) {
            throw new Error(`Invalid route query: ${parsed.errors.map((e) => e.message).join(', ')}`);
          }
        }
      }
    } catch (err) {
      const errObj = err instanceof Error ? err : new Error('Parameter validation failed');
      const boundaryOut = resolveErrorBoundary(matched, pathname, errObj);
      return {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        locals,
        data: null,
        status: 'error',
        error: errObj.message,
        ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
      };
    }

    const mwDecision = await runChainMiddleware(
      matched,
      pathname,
      ac.signal,
      locals,
      reqOptions.request
    );
    if (!mwDecision.allow) {
      if (mwDecision.redirect && mwDecision.redirect !== cleanRaw) {
        const safe = assertSafeRedirect(mwDecision.redirect);
        if (!safe.ok) {
          return {
            path: pathname,
            params: matched.params,
            query: matched.query,
            searchParams: matched.searchParams,
            locals,
            data: null,
            status: 'error',
            error: safe.error,
          };
        }
        if (visited.has(mwDecision.redirect) || visited.size >= 10) {
          return {
            path: pathname,
            params: matched.params,
            query: matched.query,
            searchParams: matched.searchParams,
            locals,
            data: null,
            status: 'error',
            error: `Redirect cycle detected involving "${mwDecision.redirect}"`,
          };
        }
        const nextVisited = new Set(visited);
        nextVisited.add(cleanRaw);
        const redirected = await resolveRequest(mwDecision.redirect, {
          ...reqOptions,
          _visitedRedirects: nextVisited,
        });
        return {
          ...redirected,
          redirectStatus: redirected.redirectStatus ?? mwDecision.status ?? 302,
        };
      }
      return {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        locals,
        data: null,
        status: 'blocked',
        error: mwDecision.reason ?? 'Request blocked by route middleware',
      };
    }

    const ctx: RouteContext = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      searchParams: matched.searchParams,
      locals,
      signal: ac.signal,
      meta: matched.mergedMeta,
      ...(reqOptions.request ? { request: reqOptions.request } : {}),
    };

    for (const item of matched.matchedChain) {
      if (item.guard) {
        const decision = await item.guard(ctx);
        if (!decision.allow) {
          if (decision.redirect && decision.redirect !== cleanRaw) {
            const safe = assertSafeRedirect(decision.redirect);
            if (!safe.ok) {
              return {
                path: pathname,
                params: matched.params,
                query: matched.query,
                searchParams: matched.searchParams,
                locals,
                data: null,
                status: 'error',
                error: safe.error,
              };
            }
            if (visited.has(decision.redirect) || visited.size >= 10) {
              return {
                path: pathname,
                params: matched.params,
                query: matched.query,
                searchParams: matched.searchParams,
                locals,
                data: null,
                status: 'error',
                error: `Redirect cycle detected involving "${decision.redirect}"`,
              };
            }
            const nextVisited = new Set(visited);
            nextVisited.add(cleanRaw);
            const redirected = await resolveRequest(decision.redirect, {
              ...reqOptions,
              _visitedRedirects: nextVisited,
            });
            return {
              ...redirected,
              redirectStatus: redirected.redirectStatus ?? decision.status ?? 302,
            };
          }
          return {
            path: pathname,
            params: matched.params,
            query: matched.query,
            searchParams: matched.searchParams,
            locals,
            data: null,
            status: 'blocked',
            error: decision.reason ?? 'Request blocked by route guard',
          };
        }
      }
    }

    try {
      const loaded = await executeChainLoaders(
        matched,
        pathname,
        ac.signal,
        locals,
        reqOptions.request
      );
      const renderedHtml = composeRenderedHtml(
        matched,
        loaded.loaderDataByRoute,
        loaded.leafData,
        locals
      );
      return {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        locals,
        data: loaded.leafData,
        layouts: loaded.layouts,
        loaderDataByRoute: loaded.loaderDataByRoute,
        meta: matched.mergedMeta,
        groups: matched.groups,
        ...(renderedHtml !== undefined ? { renderedHtml } : {}),
        status: 'matched',
        metaTitle: matched.mergedMeta.title,
      };
    } catch (err) {
      const errObj = err instanceof Error ? err : new Error('Loader failed');
      const boundaryOut = resolveErrorBoundary(matched, pathname, errObj);
      return {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        locals,
        data: null,
        status: 'error',
        error: errObj.message,
        ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
      };
    }
    } finally {
      if (reqOptions.signal) {
        reqOptions.signal.removeEventListener('abort', onAbort);
      }
    }
  }

  async function navigate(
    rawPath: string,
    navOptions: NavigateOptions = {}
  ): Promise<RouterState> {
    const start = performance.now();
    const currentSeq = ++navSequence;
    if (activeNavController && !navOptions._visitedRedirects) {
      activeNavController.abort();
    }
    const controller = new AbortController();
    activeNavController = controller;

    const prevPath = current.peek().path;
    const cleanRaw = stripInboundPath(rawPath);
    const { pathname, query, searchParams } = normalizePath(cleanRaw);
    const visited = navOptions._visitedRedirects ?? new Set<string>();
    const source: NavigationSource = navOptions.source ?? 'navigate';
    const cancelledState = (error: string, m?: RouteMatch): RouterState => ({
      path: pathname,
      params: m ? m.params : {},
      query: m ? m.query : query,
      searchParams: m ? m.searchParams : searchParams,
      data: null,
      status: 'cancelled',
      error,
    });

    setTransition({
      isNavigating: true,
      isSubmitting: transition.peek().isSubmitting,
      phase: 'resolving',
      fromPath: prevPath,
      targetPath: pathname,
      startedAt: getNow(),
    });

    // Before-navigate hooks
    for (const hook of beforeHooks) {
      const decision = await hook({ from: prevPath, to: cleanRaw });
      if (controller.signal.aborted || currentSeq !== navSequence) {
        return cancelledState('Navigation superseded by a newer request');
      }
      if (decision && decision.redirect && decision.redirect !== cleanRaw) {
        const safe = assertSafeRedirect(decision.redirect);
        if (!safe.ok) {
          const errState: RouterState = {
            path: pathname,
            params: {},
            query,
            searchParams,
            data: null,
            status: 'error',
            error: safe.error,
          };
          current.set(errState);
          querySignal.set(query);
          resetTransitionToIdle(prevPath);
          return errState;
        }
        if (visited.has(decision.redirect) || visited.size >= 10) {
          const cycleState: RouterState = {
            path: pathname,
            params: {},
            query,
            searchParams,
            data: null,
            status: 'error',
            error: `Redirect cycle detected involving "${decision.redirect}"`,
          };
          current.set(cycleState);
          querySignal.set(query);
          resetTransitionToIdle(prevPath);
          return cycleState;
        }
        const nextVisited = new Set(visited);
        nextVisited.add(cleanRaw);
        return navigate(decision.redirect, {
          replace: true,
          source,
          _visitedRedirects: nextVisited,
          _redirectStatus: navOptions._redirectStatus ?? 302,
        });
      }
      if (decision && decision.cancel) {
        const cancelled: RouterState = {
          path: pathname,
          params: {},
          query,
          searchParams,
          data: null,
          status: 'cancelled',
          error: decision.reason ?? 'Navigation cancelled by lifecycle hook',
        };
        current.set(cancelled);
        querySignal.set(query);
        recordTrace({
          id: `nav_${traces.length + 1}`,
          path: cleanRaw,
          status: 'cancelled',
          durationMs: Number((performance.now() - start).toFixed(3)),
          params: {},
          timestamp: getNow(),
          source,
          reason: cancelled.error,
        });
        resetTransitionToIdle(pathname);
        return cancelled;
      }
    }

    const matched = match(cleanRaw);

    if (!matched) {
      let nfData: unknown = null;
      if (notFoundRoute?.loader) {
        nfData = await notFoundRoute.loader({
          path: pathname,
          params: {},
          query,
          searchParams,
          signal: controller.signal,
        });
        if (controller.signal.aborted || currentSeq !== navSequence) {
          return cancelledState('Navigation superseded while loading 404 route');
        }
      }
      const state: RouterState = {
        path: pathname,
        params: {},
        query,
        searchParams,
        data: nfData,
        status: 'not_found',
        error: `No route matched "${pathname}"`,
        ...(notFoundRoute?.meta?.title ? { metaTitle: notFoundRoute.meta.title } : {}),
        ...(notFoundRoute?.meta ? { meta: notFoundRoute.meta } : {}),
      };
      current.set(state);
      querySignal.set(query);
      recordTrace({
        id: `nav_${traces.length + 1}`,
        path: cleanRaw,
        status: 'not_found',
        durationMs: Number((performance.now() - start).toFixed(3)),
        params: {},
        timestamp: getNow(),
        source,
      });
      resetTransitionToIdle(pathname);
      for (const hook of afterHooks) {
        await hook(state, { rawPath: cleanRaw, replace: Boolean(navOptions.replace), source });
      }
      return state;
    }

    // Resolve lazy route definitions if needed
    try {
      await hydrateChainLazy(matched);
      if (controller.signal.aborted || currentSeq !== navSequence) {
        return cancelledState('Navigation superseded while loading route module', matched);
      }
    } catch (err) {
      if (controller.signal.aborted || currentSeq !== navSequence) {
        return cancelledState('Navigation superseded while loading route module', matched);
      }
      const errObj = err instanceof Error ? err : new Error('Failed to load lazy route module');
      const boundaryOut = resolveErrorBoundary(matched, pathname, errObj);
      const errState: RouterState = {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        data: null,
        status: 'error',
        error: errObj.message,
        ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
      };
      current.set(errState);
      querySignal.set(matched.query);
      recordTrace({
        id: `nav_${traces.length + 1}`,
        path: cleanRaw,
        status: 'error',
        durationMs: Number((performance.now() - start).toFixed(3)),
        params: matched.params,
        timestamp: getNow(),
        source,
        reason: errObj.message,
      });
      resetTransitionToIdle(pathname);
      for (const h of errorHooks) h(errObj, { path: pathname });
      return errState;
    }

    // Declarative route redirect
    if (matched.route.redirectTo) {
      const target =
        typeof matched.route.redirectTo === 'string'
          ? matched.route.redirectTo
          : matched.route.redirectTo.to;
      const safe = assertSafeRedirect(target);
      if (!safe.ok) {
        const errState: RouterState = {
          path: pathname,
          params: matched.params,
          query: matched.query,
          searchParams: matched.searchParams,
          data: null,
          status: 'error',
          error: safe.error,
        };
        current.set(errState);
        resetTransitionToIdle(pathname);
        return errState;
      }
      if (target === cleanRaw || visited.has(target) || visited.size >= 10) {
        const cycleState: RouterState = {
          path: pathname,
          params: matched.params,
          query: matched.query,
          searchParams: matched.searchParams,
          data: null,
          status: 'error',
          error: `Redirect cycle detected involving "${target}"`,
        };
        current.set(cycleState);
        resetTransitionToIdle(pathname);
        return cycleState;
      }
      const nextVisited = new Set(visited);
      nextVisited.add(cleanRaw);
      recordTrace({
        id: `nav_${traces.length + 1}`,
        path: cleanRaw,
        status: 'redirected',
        durationMs: Number((performance.now() - start).toFixed(3)),
        params: matched.params,
        timestamp: getNow(),
        source,
        reason: `Redirected to ${target}`,
      });
      const redirectCode =
        typeof matched.route.redirectTo === 'object' ? matched.route.redirectTo.status ?? 302 : 302;
      return navigate(target, {
        replace: true,
        source,
        _visitedRedirects: nextVisited,
        _redirectStatus: navOptions._redirectStatus ?? redirectCode,
      });
    }

    const locals: Record<string, unknown> = sanitizeShallowRouterRecord(navOptions.locals);

    // Validate params & query schemas along matchedChain
    try {
      for (const seg of matched.matchedChain) {
        if (seg.paramsSchema) {
          const parsed = seg.paramsSchema.safeParse(matched.params);
          if (!parsed.success) {
            throw new Error(`Invalid route params: ${parsed.errors.map((e) => e.message).join(', ')}`);
          }
        }
        if (seg.querySchema) {
          const parsed = seg.querySchema.safeParse(matched.query);
          if (!parsed.success) {
            throw new Error(`Invalid route query: ${parsed.errors.map((e) => e.message).join(', ')}`);
          }
        }
      }
    } catch (err) {
      const errObj = err instanceof Error ? err : new Error('Parameter validation failed');
      const boundaryOut = resolveErrorBoundary(matched, pathname, errObj);
      const errState: RouterState = {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        locals,
        data: null,
        status: 'error',
        error: errObj.message,
        ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
      };
      current.set(errState);
      querySignal.set(matched.query);
      recordTrace({
        id: `nav_${traces.length + 1}`,
        path: cleanRaw,
        status: 'error',
        durationMs: Number((performance.now() - start).toFixed(3)),
        params: matched.params,
        timestamp: getNow(),
        source,
        reason: errObj.message,
      });
      resetTransitionToIdle(pathname);
      for (const h of errorHooks) h(errObj, { path: pathname });
      return errState;
    }

    // Route-level middleware chain
    setTransition({
      isNavigating: true,
      isSubmitting: transition.peek().isSubmitting,
      phase: 'middleware',
      fromPath: prevPath,
      targetPath: pathname,
      startedAt: transition.peek().startedAt ?? getNow(),
    });

    const mwDecision = await runChainMiddleware(
      matched,
      pathname,
      controller.signal,
      locals,
      navOptions.request
    );
    if (controller.signal.aborted || currentSeq !== navSequence) {
      return cancelledState('Navigation superseded during route middleware', matched);
    }
    if (!mwDecision.allow) {
      if (mwDecision.redirect && mwDecision.redirect !== cleanRaw) {
        const safe = assertSafeRedirect(mwDecision.redirect);
        if (!safe.ok) {
          const errState: RouterState = {
            path: pathname,
            params: matched.params,
            query: matched.query,
            searchParams: matched.searchParams,
            locals,
            data: null,
            status: 'error',
            error: safe.error,
          };
          current.set(errState);
          resetTransitionToIdle(pathname);
          return errState;
        }
        if (visited.has(mwDecision.redirect) || visited.size >= 10) {
          const cycleState: RouterState = {
            path: pathname,
            params: matched.params,
            query: matched.query,
            searchParams: matched.searchParams,
            locals,
            data: null,
            status: 'error',
            error: `Redirect cycle detected involving "${mwDecision.redirect}"`,
          };
          current.set(cycleState);
          resetTransitionToIdle(pathname);
          return cycleState;
        }
        const nextVisited = new Set(visited);
        nextVisited.add(cleanRaw);
        recordTrace({
          id: `nav_${traces.length + 1}`,
          path: cleanRaw,
          status: 'redirected',
          durationMs: Number((performance.now() - start).toFixed(3)),
          params: matched.params,
          timestamp: getNow(),
          source,
          reason: `Middleware redirected to ${mwDecision.redirect}`,
        });
        return navigate(mwDecision.redirect, {
          replace: true,
          source,
          _visitedRedirects: nextVisited,
          _redirectStatus: navOptions._redirectStatus ?? mwDecision.status ?? 302,
        });
      }
      const blockedState: RouterState = {
        path: pathname,
        params: matched.params,
        query: matched.query,
        searchParams: matched.searchParams,
        locals,
        data: null,
        status: 'blocked',
        error: mwDecision.reason ?? 'Navigation blocked by route middleware',
      };
      current.set(blockedState);
      querySignal.set(matched.query);
      recordTrace({
        id: `nav_${traces.length + 1}`,
        path: cleanRaw,
        status: 'blocked',
        durationMs: Number((performance.now() - start).toFixed(3)),
        params: matched.params,
        timestamp: getNow(),
        source,
        reason: blockedState.error,
      });
      resetTransitionToIdle(pathname);
      return blockedState;
    }

    // Route guards
    setTransition({
      isNavigating: true,
      isSubmitting: transition.peek().isSubmitting,
      phase: 'guards',
      fromPath: prevPath,
      targetPath: pathname,
      startedAt: transition.peek().startedAt ?? getNow(),
    });

    const ctx: RouteContext = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      searchParams: matched.searchParams,
      locals,
      signal: controller.signal,
      meta: matched.mergedMeta,
      ...(navOptions.request ? { request: navOptions.request } : {}),
    };

    for (const item of matched.matchedChain) {
      if (item.guard) {
        const decision = await item.guard(ctx);
        if (controller.signal.aborted || currentSeq !== navSequence) {
          return cancelledState('Navigation superseded during route guard', matched);
        }
        if (!decision.allow) {
          if (decision.redirect && decision.redirect !== cleanRaw) {
            const safe = assertSafeRedirect(decision.redirect);
            if (!safe.ok) {
              const errState: RouterState = {
                path: pathname,
                params: matched.params,
                query: matched.query,
                searchParams: matched.searchParams,
                locals,
                data: null,
                status: 'error',
                error: safe.error,
              };
              current.set(errState);
              resetTransitionToIdle(pathname);
              return errState;
            }
            if (visited.has(decision.redirect) || visited.size >= 10) {
              const cycleState: RouterState = {
                path: pathname,
                params: matched.params,
                query: matched.query,
                searchParams: matched.searchParams,
                locals,
                data: null,
                status: 'error',
                error: `Redirect cycle detected involving "${decision.redirect}"`,
              };
              current.set(cycleState);
              resetTransitionToIdle(pathname);
              return cycleState;
            }
            const nextVisited = new Set(visited);
            nextVisited.add(cleanRaw);
            recordTrace({
              id: `nav_${traces.length + 1}`,
              path: cleanRaw,
              status: 'redirected',
              durationMs: Number((performance.now() - start).toFixed(3)),
              params: matched.params,
              timestamp: getNow(),
              source,
              reason: `Redirected to ${decision.redirect}`,
            });
            return navigate(decision.redirect, {
              replace: true,
              source,
              _visitedRedirects: nextVisited,
              _redirectStatus: navOptions._redirectStatus ?? decision.status ?? 302,
            });
          }
          const blockedState: RouterState = {
            path: pathname,
            params: matched.params,
            query: matched.query,
            searchParams: matched.searchParams,
            locals,
            data: null,
            status: 'blocked',
            error: decision.reason ?? 'Navigation blocked by route guard',
          };
          current.set(blockedState);
          querySignal.set(matched.query);
          recordTrace({
            id: `nav_${traces.length + 1}`,
            path: cleanRaw,
            status: 'blocked',
            durationMs: Number((performance.now() - start).toFixed(3)),
            params: matched.params,
            timestamp: getNow(),
            source,
            reason: blockedState.error,
          });
          resetTransitionToIdle(pathname);
          return blockedState;
        }
      }
    }

    // Loaders & cache / SWR / deduped loading
    setTransition({
      isNavigating: true,
      isSubmitting: transition.peek().isSubmitting,
      phase: 'loading',
      fromPath: prevPath,
      targetPath: pathname,
      startedAt: transition.peek().startedAt ?? getNow(),
    });

    const cacheKey = computeRouteCacheKey(matched, cleanRaw, ctx);
    const cachePolicy = resolveCachePolicy(matched);
    const nowMs = getNow();

    let leafData: unknown = null;
    let loaderDataByRoute: Record<string, unknown> = {};
    let layouts: MatchedLayoutEntry[] = [];
    let fromPrefetch = false;
    let fromCache = false;

    const cachedEntry = !navOptions.bypassCache ? getCachedEntry(cacheKey) : undefined;
    if (cachedEntry && cachedEntry.expiresAt > nowMs) {
      leafData = cachedEntry.leafData;
      loaderDataByRoute = cachedEntry.loaderDataByRoute;
      layouts = cachedEntry.layouts;
      fromPrefetch = true;
      fromCache = true;
      prefetchHits += 1;
    } else if (cachedEntry && cachedEntry.staleUntil > nowMs) {
      // Stale-while-revalidate hit
      leafData = cachedEntry.leafData;
      loaderDataByRoute = cachedEntry.loaderDataByRoute;
      layouts = cachedEntry.layouts;
      fromPrefetch = true;
      fromCache = true;
      staleHits += 1;

      const startEpoch = cacheEpochs.get(cacheKey) ?? 0;
      const startGlobalEpoch = globalCacheEpoch;
      const prevTtlMs = Math.max(0, cachedEntry.expiresAt - cachedEntry.storedAt);
      const prevSwrMs = Math.max(0, cachedEntry.staleUntil - cachedEntry.expiresAt);
      const refreshTtlMs = cachePolicy.ttlMs > 0 ? cachePolicy.ttlMs : prevTtlMs;
      const refreshSwrMs = cachePolicy.swrMs > 0 ? cachePolicy.swrMs : prevSwrMs;
      const bgAc = new AbortController();
      const bgPromise = runDedupedLoaders(cacheKey, matched, pathname, bgAc.signal, { ...locals }, navOptions.request)
        .then((fresh) => {
          if ((cacheEpochs.get(cacheKey) ?? 0) !== startEpoch || globalCacheEpoch !== startGlobalEpoch) return;
          const refreshNow = getNow();
          const tagSet = new Set<string>(cachePolicy.tags);
          for (const seg of matched.matchedChain) {
            if (typeof seg.cache?.tags === 'function') {
              for (const t of seg.cache.tags(ctx)) tagSet.add(String(t));
            }
          }
          setCacheEntry({
            cacheKey,
            path: cleanRaw,
            storedAt: refreshNow,
            expiresAt: refreshNow + refreshTtlMs,
            staleUntil: refreshNow + refreshTtlMs + refreshSwrMs,
            tags: Array.from(tagSet),
            matched,
            leafData: fresh.leafData,
            loaderDataByRoute: fresh.loaderDataByRoute,
            layouts: fresh.layouts,
          });
        })
        .catch(() => {
          // Keep stale entry intact on background revalidation error
        });
      backgroundRevalidations.add(bgPromise);
      void bgPromise.finally(() => backgroundRevalidations.delete(bgPromise));
    } else {
      if (cachedEntry) removeCacheEntry(cacheKey);
      prefetchMisses += 1;
      const startEpoch = cacheEpochs.get(cacheKey) ?? 0;
      const startGlobalEpoch = globalCacheEpoch;
      try {
        const loaded = await runDedupedLoaders(
          cacheKey,
          matched,
          pathname,
          controller.signal,
          locals,
          navOptions.request
        );
        if (controller.signal.aborted || currentSeq !== navSequence) {
          recordTrace({
            id: `nav_${traces.length + 1}`,
            path: cleanRaw,
            status: 'cancelled',
            durationMs: Number((performance.now() - start).toFixed(3)),
            params: matched.params,
            timestamp: getNow(),
            source,
            reason: 'Superseded by newer navigation',
          });
          return cancelledState('Navigation superseded by newer request', matched);
        }
        leafData = loaded.leafData;
        loaderDataByRoute = loaded.loaderDataByRoute;
        layouts = loaded.layouts;

        if (
          cachePolicy.ttlMs > 0 &&
          (cacheEpochs.get(cacheKey) ?? 0) === startEpoch &&
          globalCacheEpoch === startGlobalEpoch
        ) {
          const storeNow = getNow();
          const tagSet = new Set<string>(cachePolicy.tags);
          for (const seg of matched.matchedChain) {
            if (typeof seg.cache?.tags === 'function') {
              for (const t of seg.cache.tags(ctx)) tagSet.add(String(t));
            }
          }
          setCacheEntry({
            cacheKey,
            path: cleanRaw,
            storedAt: storeNow,
            expiresAt: storeNow + cachePolicy.ttlMs,
            staleUntil: storeNow + cachePolicy.ttlMs + cachePolicy.swrMs,
            tags: Array.from(tagSet),
            matched,
            leafData,
            loaderDataByRoute,
            layouts,
          });
        }
      } catch (err) {
        if (controller.signal.aborted || currentSeq !== navSequence) {
          return cancelledState('Navigation superseded by newer request', matched);
        }
        const errObj = err instanceof Error ? err : new Error('Loader failed');
        const boundaryOut = resolveErrorBoundary(matched, pathname, errObj);
        const errorState: RouterState = {
          path: pathname,
          params: matched.params,
          query: matched.query,
          searchParams: matched.searchParams,
          locals,
          data: null,
          status: 'error',
          error: errObj.message,
          ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
        };
        current.set(errorState);
        querySignal.set(matched.query);
        recordTrace({
          id: `nav_${traces.length + 1}`,
          path: cleanRaw,
          status: 'error',
          durationMs: Number((performance.now() - start).toFixed(3)),
          params: matched.params,
          timestamp: getNow(),
          source,
          reason: errObj.message,
        });
        resetTransitionToIdle(pathname);
        for (const h of errorHooks) h(errObj, { path: pathname });
        return errorState;
      }
    }

    if (!navOptions.replace && historyStack[historyIndex] !== cleanRaw) {
      historyStack.splice(historyIndex + 1);
      historyStack.push(cleanRaw);
      historyIndex = historyStack.length - 1;
    }

    setTransition({
      isNavigating: true,
      isSubmitting: transition.peek().isSubmitting,
      phase: 'rendering',
      fromPath: prevPath,
      targetPath: pathname,
      startedAt: transition.peek().startedAt ?? getNow(),
    });

    const renderedHtml = composeRenderedHtml(matched, loaderDataByRoute, leafData, locals);
    const nextState: RouterState = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      searchParams: matched.searchParams,
      locals,
      data: leafData,
      layouts,
      loaderDataByRoute,
      meta: matched.mergedMeta,
      groups: matched.groups,
      ...(renderedHtml !== undefined ? { renderedHtml } : {}),
      ...(navOptions._redirectStatus ? { redirectStatus: navOptions._redirectStatus } : {}),
      fromPrefetch,
      fromCache,
      status: 'matched',
      metaTitle: matched.mergedMeta.title,
    };

    current.set(nextState);
    querySignal.set(matched.query);
    recordTrace({
      id: `nav_${traces.length + 1}`,
      path: cleanRaw,
      status: 'matched',
      durationMs: Number((performance.now() - start).toFixed(3)),
      params: matched.params,
      fromPrefetch,
      fromCache,
      source,
      timestamp: getNow(),
    });
    resetTransitionToIdle(pathname);

    for (const hook of afterHooks) {
      await hook(nextState, {
        rawPath: cleanRaw,
        replace: Boolean(navOptions.replace),
        source,
      });
    }
    return nextState;
  }

  async function executeAction<TResult = unknown, TPayload = unknown>(
    rawPath: string,
    payload: TPayload,
    actOptions: ExecuteActionOptions = {}
  ): Promise<RouteActionResult<TResult>> {
    const cleanRaw = stripInboundPath(rawPath);
    const matched = match(cleanRaw);
    const { pathname, query, searchParams } = normalizePath(cleanRaw);
    if (!matched) {
      return { ok: false, path: pathname, status: 404, error: `No route matched "${pathname}"` };
    }

    await hydrateChainLazy(matched);

    if (!matched.route.action) {
      return {
        ok: false,
        path: pathname,
        status: 405,
        error: `Route "${matched.route.path}" defines no action handler`,
      };
    }

    const ac = new AbortController();
    const onAbort = () => ac.abort();
    if (actOptions.signal) {
      if (actOptions.signal.aborted) {
        return { ok: false, path: pathname, status: 499, error: 'Action aborted' };
      }
      actOptions.signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const locals: Record<string, unknown> = sanitizeShallowRouterRecord(actOptions.locals);
      const mwDecision = await runChainMiddleware(
        matched,
        pathname,
        ac.signal,
        locals,
        actOptions.request
      );
      if (!mwDecision.allow) {
        if (mwDecision.redirect) {
          const safe = assertSafeRedirect(mwDecision.redirect);
          if (!safe.ok) {
            return { ok: false, path: pathname, status: 400, error: safe.error };
          }
        }
        return {
          ok: false,
          path: pathname,
          status: mwDecision.redirect ? (mwDecision.status ?? 302) : 403,
          ...(mwDecision.redirect ? { redirectTo: mwDecision.redirect } : {}),
          error: mwDecision.reason ?? 'Route action blocked by route middleware',
        };
      }

      const ctx: RouteContext = {
        path: pathname,
        params: matched.params,
        query,
        searchParams,
        locals,
        signal: ac.signal,
        meta: matched.mergedMeta,
        ...(actOptions.request ? { request: actOptions.request } : {}),
      };

      for (const item of matched.matchedChain) {
        if (item.guard) {
          const decision = await item.guard(ctx);
          if (!decision.allow) {
            if (decision.redirect) {
              const safe = assertSafeRedirect(decision.redirect);
              if (!safe.ok) {
                return { ok: false, path: pathname, status: 400, error: safe.error };
              }
            }
            return {
              ok: false,
              path: pathname,
              status: decision.redirect ? (decision.status ?? 302) : 403,
              ...(decision.redirect ? { redirectTo: decision.redirect } : {}),
              error: decision.reason ?? 'Route action blocked by route guard',
            };
          }
        }
      }

      let validatedPayload: unknown = payload;
      if (matched.route.actionSchema) {
        const parsed = matched.route.actionSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            ok: false,
            path: pathname,
            status: 400,
            error: `Action payload invalid: ${parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`,
          };
        }
        validatedPayload = parsed.data;
      }

      try {
        const result = (await matched.route.action({
          path: pathname,
          params: matched.params,
          query,
          searchParams,
          locals,
          payload: validatedPayload,
          signal: ac.signal,
          ...(actOptions.request ? { request: actOptions.request } : {}),
        })) as TResult;

        // Invalidate route cache & tagged entries after mutation
        for (const tag of matched.mergedMeta.tags ?? []) {
          invalidateTag(tag);
        }
        clearAllCache();

        let actionRedirectTo: string | undefined;
        if (
          result &&
          typeof result === 'object' &&
          'redirectTo' in result &&
          typeof (result as { redirectTo?: unknown }).redirectTo === 'string'
        ) {
          const candidateRedirect = (result as { redirectTo: string }).redirectTo;
          const safe = assertSafeRedirect(candidateRedirect);
          if (!safe.ok) {
            return {
              ok: false,
              path: pathname,
              status: 400,
              error: safe.error,
            };
          }
          actionRedirectTo = candidateRedirect;
        }

        return {
          ok: true,
          path: pathname,
          status: 200,
          data: result,
          ...(actionRedirectTo ? { redirectTo: actionRedirectTo } : {}),
        };
      } catch (err) {
        return {
          ok: false,
          path: pathname,
          status: 500,
          error: err instanceof Error ? err.message : 'Route action execution failed',
        };
      }
    } finally {
      if (actOptions.signal) {
        actOptions.signal.removeEventListener('abort', onAbort);
      }
    }
  }

  async function submitAction<TResult = unknown, TPayload = unknown>(
    rawPath: string,
    payload: TPayload,
    actionOptions: SubmitActionOptions = {}
  ): Promise<RouteActionResult<TResult>> {
    const prevSnapshot = current.peek();
    const curTransition = transition.peek();
    setTransition({
      isNavigating: curTransition.isNavigating,
      isSubmitting: true,
      phase: 'submitting',
      fromPath: prevSnapshot.path,
      targetPath: stripInboundPath(rawPath),
      startedAt: getNow(),
    });

    if (actionOptions.optimistic) {
      try {
        const optimisticData = actionOptions.optimistic(prevSnapshot);
        current.set({
          ...prevSnapshot,
          data: optimisticData,
        });
      } catch {
        // Ignore optimistic projection errors
      }
    }

    try {
      const actionRes = await executeAction<TResult, TPayload>(rawPath, payload, {
        locals: actionOptions.locals,
        request: actionOptions.request,
      });

      if (!actionRes.ok) {
        let rolledBack = false;
        if (actionOptions.optimistic) {
          current.set(prevSnapshot);
          rolledBack = true;
          actionOptions.onRollback?.(new Error(actionRes.error ?? 'Action failed'), prevSnapshot);
        }
        return {
          ...actionRes,
          ...(rolledBack ? { rolledBack: true } : {}),
        };
      }

      let revalidated: RouterState | null = null;
      if (actionRes.redirectTo) {
        revalidated = await navigate(actionRes.redirectTo, {
          replace: false,
          bypassCache: true,
          source: 'action',
        });
      } else if (actionOptions.revalidateActive !== false) {
        revalidated = await navigate(historyStack[historyIndex] ?? rawPath, {
          replace: true,
          bypassCache: true,
          source: 'action',
        });
      }
      return {
        ...actionRes,
        revalidated,
      };
    } finally {
      const latest = transition.peek();
      if (latest.phase === 'submitting') {
        resetTransitionToIdle(current.peek().path);
      } else {
        setTransition({ ...latest, isSubmitting: false });
      }
    }
  }

  async function revalidate(): Promise<RouterState> {
    const active = historyStack[historyIndex] ?? current.peek().path;
    invalidatePrefetch(active);
    return navigate(active, { replace: true, bypassCache: true, source: 'revalidate' });
  }

  async function back(): Promise<RouterState | null> {
    if (historyIndex <= 0) return null;
    historyIndex -= 1;
    return navigate(historyStack[historyIndex], { replace: true, source: 'back' });
  }

  async function forward(): Promise<RouterState | null> {
    if (historyIndex >= historyStack.length - 1) return null;
    historyIndex += 1;
    return navigate(historyStack[historyIndex], { replace: true, source: 'forward' });
  }

  async function setQuery(
    nextQuery: QueryInput,
    queryOptions: { replace?: boolean } = {}
  ): Promise<RouterState> {
    const activePath = current.peek().path || '/';
    const qs = serializeSearchParams(nextQuery);
    const target = qs ? `${activePath}?${qs}` : activePath;
    return navigate(target, {
      replace: queryOptions.replace,
      source: 'query',
    });
  }

  async function patchQuery(
    patch: QueryInput,
    queryOptions: { replace?: boolean } = {}
  ): Promise<RouterState> {
    const merged: QueryInput = sanitizeShallowRouterRecord(current.peek().query) as QueryInput;
    for (const [key, val] of Object.entries(patch)) {
      if (UNSAFE_ROUTER_KEYS.has(key)) continue;
      if (val === null || val === undefined) {
        delete merged[key];
      } else {
        setRouterProp(merged, key, val);
      }
    }
    return setQuery(merged, queryOptions);
  }

  function findRoute(name: string): RouteDefinition<any, any, any, any, any> | undefined {
    return namedRoutes.get(name)?.route;
  }

  function href(
    nameOrPattern: string,
    params: Record<string, string | number | undefined> = {},
    query: QueryInput = {},
    hrefOptions: { includeBasePath?: boolean; sortQuery?: boolean } = {}
  ): string {
    const named = namedRoutes.get(nameOrPattern);
    const pattern = named ? named.fullPattern : nameOrPattern;
    return buildHref(pattern, params, query, {
      basePath: hrefOptions.includeBasePath ? basePath : undefined,
      sortQuery: hrefOptions.sortQuery,
    });
  }

  function getManifest(): RouteManifest {
    return generateRouteManifest(routes, { basePath, now: getNow });
  }

  function onBeforeNavigate(
    fn: (ctx: { from: string; to: string }) => BeforeNavigateDecision | void | Promise<BeforeNavigateDecision | void>
  ): () => void {
    beforeHooks.add(fn);
    return () => beforeHooks.delete(fn);
  }

  function onAfterNavigate(
    fn: (state: RouterState, meta: AfterNavigateMeta) => void | Promise<void>
  ): () => void {
    afterHooks.add(fn);
    return () => afterHooks.delete(fn);
  }

  function onNavigateError(fn: (err: Error, ctx: { path: string }) => void): () => void {
    errorHooks.add(fn);
    return () => errorHooks.delete(fn);
  }

  function onTransition(fn: (state: NavigationTransitionState) => void): () => void {
    transitionHooks.add(fn);
    return () => transitionHooks.delete(fn);
  }

  async function waitForBackgroundRevalidations(): Promise<void> {
    while (backgroundRevalidations.size > 0) {
      await Promise.all(Array.from(backgroundRevalidations));
    }
  }

  return {
    basePath,
    current,
    query: querySignal,
    transition,
    routes: compiled.map((c) => c.definition),
    match,
    navigate,
    resolveRequest,
    executeAction,
    prefetch,
    invalidatePrefetch,
    invalidateRoute,
    invalidateTag,
    revalidate,
    submitAction,
    setQuery,
    patchQuery,
    findRoute,
    href,
    getManifest,
    back,
    forward,
    canGoBack: () => historyIndex > 0,
    canGoForward: () => historyIndex < historyStack.length - 1,
    getTraces: () => [...traces],
    getPrefetchStats: (): RouteCacheStats => ({
      cachedEntries: prefetchCache.size,
      maxEntries: maxPrefetchEntries,
      hits: prefetchHits,
      staleHits,
      misses: prefetchMisses,
      evictions: cacheEvictions,
      dedupedLoaders,
      tagInvalidations,
    }),
    waitForBackgroundRevalidations,
    onBeforeNavigate,
    onAfterNavigate,
    onNavigateError,
    onTransition,
  };
}

export type ValdevraRouter = ReturnType<typeof createRouter>;

// ---------------------------------------------------------------------------
// Client Browser History API & Link Interception Adapter (Zero Global Assumes)
// ---------------------------------------------------------------------------

export function bindBrowserRouter(
  router: ValdevraRouter,
  options: BindBrowserRouterOptions = {}
): BrowserRouterBinding {
  const win: BrowserWindowLike | undefined =
    options.window ??
    (typeof globalThis !== 'undefined' && (globalThis as { window?: BrowserWindowLike }).window
      ? (globalThis as unknown as { window: BrowserWindowLike }).window
      : undefined);

  if (!win) {
    throw new Error('No browser window object found. Pass options.window to bindBrowserRouter().');
  }

  const basePath = normalizeBasePath(options.basePath ?? router.basePath);
  const interceptLinks = options.interceptLinks ?? true;
  const prefetchOn = options.prefetchOn ?? 'intent';
  const scrollRestoration = options.scrollRestoration ?? 'auto';
  const maxScrollEntries = sanitizeFiniteInt(options.maxScrollEntries, 100, 10);

  let entrySeq = 0;
  let activeEntryId = 0;
  let pendingHash: string | null = null;
  let disposed = false;

  const scrollPositions = new Map<number, { x: number; y: number }>();
  const stats: BrowserRouterStats = {
    linkClicks: 0,
    prefetches: 0,
    popstates: 0,
    scrollRestores: 0,
    savedScrollEntries: 0,
  };

  function saveCurrentScroll(entryId: number) {
    if (scrollRestoration === 'manual') return;
    if (scrollPositions.has(entryId)) scrollPositions.delete(entryId);
    while (scrollPositions.size >= maxScrollEntries) {
      const oldest = scrollPositions.keys().next().value;
      if (oldest === undefined) break;
      scrollPositions.delete(oldest);
    }
    scrollPositions.set(entryId, {
      x: Number(win!.scrollX ?? 0),
      y: Number(win!.scrollY ?? 0),
    });
    stats.savedScrollEntries = scrollPositions.size;
  }

  function applyScrollForNavigation(source: NavigationSource, entryId: number, hash: string | null) {
    if (scrollRestoration === 'manual' || !win!.scrollTo) return;
    if (source === 'popstate' || source === 'back' || source === 'forward') {
      const saved = scrollPositions.get(entryId);
      if (saved) {
        win!.scrollTo(saved.x, saved.y);
        stats.scrollRestores += 1;
      }
      return;
    }
    if (hash && hash.length > 1 && win!.document?.getElementById) {
      const targetEl = win!.document.getElementById(hash.slice(1));
      if (targetEl?.scrollIntoView) {
        targetEl.scrollIntoView();
        return;
      }
    }
    win!.scrollTo(0, 0);
  }

  function currentLocationRoutePath(): string {
    const raw = `${win!.location.pathname}${win!.location.search || ''}`;
    const stripped = stripBasePath(raw, basePath);
    return stripped.matchedBasePath ? stripped.path : raw;
  }

  // Stamp initial history entry ID safely
  const initialRawState = win.history.state as { __vwfEntryId?: number } | null | undefined;
  if (typeof initialRawState?.__vwfEntryId === 'number') {
    activeEntryId = initialRawState.__vwfEntryId;
    entrySeq = Math.max(entrySeq, activeEntryId);
  } else {
    entrySeq += 1;
    activeEntryId = entrySeq;
    const initUrl = `${win.location.pathname}${win.location.search || ''}${win.location.hash || ''}`;
    win.history.replaceState({ __vwfEntryId: activeEntryId, path: currentLocationRoutePath() }, '', initUrl);
  }

  const unsubAfter = router.onAfterNavigate((state, meta) => {
    if (disposed) return;

    if (state.metaTitle && win.document) {
      win.document.title = state.metaTitle;
    }

    if (meta.source !== 'popstate' && meta.source !== 'initial') {
      const qs = serializeSearchParams(state.searchParams ?? state.query);
      const internalFull = qs ? `${state.path}?${qs}` : state.path;
      const browserUrl = `${withBasePath(internalFull, basePath)}${pendingHash ?? ''}`;

      if (meta.replace) {
        win.history.replaceState(
          { __vwfEntryId: activeEntryId, path: internalFull },
          '',
          browserUrl
        );
      } else {
        saveCurrentScroll(activeEntryId);
        entrySeq += 1;
        activeEntryId = entrySeq;
        win.history.pushState(
          { __vwfEntryId: activeEntryId, path: internalFull },
          '',
          browserUrl
        );
      }
    }

    applyScrollForNavigation(meta.source, activeEntryId, pendingHash);
    pendingHash = null;
  });

  const handlePopstate = (ev: { state?: unknown }) => {
    if (disposed) return;
    saveCurrentScroll(activeEntryId);
    stats.popstates += 1;

    const popState = ev?.state as { __vwfEntryId?: number } | null | undefined;
    if (typeof popState?.__vwfEntryId === 'number') {
      activeEntryId = popState.__vwfEntryId;
    }
    const targetPath = currentLocationRoutePath();
    void router.navigate(targetPath, { replace: true, source: 'popstate' });
  };

  function resolveLinkElement(target: BrowserElementLike | null | undefined): BrowserElementLike | null {
    if (!target) return null;
    if (target.closest) {
      return target.closest('a[href], [data-valdevra-link][href]');
    }
    const hrefAttr = target.getAttribute('href');
    if (hrefAttr && (target.tagName?.toUpperCase() === 'A' || target.hasAttribute?.('data-valdevra-link'))) {
      return target;
    }
    return null;
  }

  function extractInternalTarget(el: BrowserElementLike): {
    internalPath: string;
    hash: string | null;
    replace: boolean;
  } | null {
    const rawHrefAttr = el.getAttribute('href');
    if (!rawHrefAttr) return null;
    const rawHref = rawHrefAttr.trim();
    if (!rawHref || rawHref.startsWith('#') || /[\x00-\x1f\x7f]/.test(rawHref)) return null;
    if (/^(mailto:|tel:|javascript:|data:|blob:)/i.test(rawHref)) return null;

    const targetAttr = el.getAttribute('target');
    if (targetAttr && targetAttr !== '_self') return null;
    if (el.hasAttribute?.('download') || el.getAttribute('download') !== null) return null;
    if (el.getAttribute('rel')?.split(/\s+/).includes('external')) return null;
    if (el.hasAttribute?.('data-valdevra-reload') || el.getAttribute('data-valdevra-reload') === 'true') {
      return null;
    }

    let pathname = rawHref;
    let search = '';
    let hash: string | null = null;

    if (/^https?:/i.test(rawHref) || rawHref.startsWith('//') || rawHref.startsWith('/\\')) {
      try {
        const currentOrigin = win!.location.origin ?? 'http://localhost';
        const parsed = new URL(rawHref, currentOrigin);
        if (win!.location.origin && parsed.origin !== win!.location.origin) {
          return null;
        }
        pathname = parsed.pathname;
        search = parsed.search;
        hash = parsed.hash || null;
      } catch {
        return null;
      }
    } else {
      const hIdx = rawHref.indexOf('#');
      if (hIdx >= 0) {
        hash = rawHref.slice(hIdx);
      }
      const noHash = hIdx >= 0 ? rawHref.slice(0, hIdx) : rawHref;
      const qIdx = noHash.indexOf('?');
      pathname = qIdx >= 0 ? noHash.slice(0, qIdx) : noHash;
      search = qIdx >= 0 ? noHash.slice(qIdx) : '';
    }

    const stripped = stripBasePath(`${pathname}${search}`, basePath);
    if (!stripped.matchedBasePath) return null;

    const replace =
      el.hasAttribute?.('data-valdevra-replace') || el.getAttribute('data-valdevra-replace') === 'true';

    return {
      internalPath: stripped.path,
      hash,
      replace: Boolean(replace),
    };
  }

  const handleClick = (ev: BrowserMouseEventLike) => {
    if (disposed || !interceptLinks) return;
    if (ev.defaultPrevented) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;

    const anchor = resolveLinkElement(ev.target);
    if (!anchor) return;
    const resolved = extractInternalTarget(anchor);
    if (!resolved) return;

    ev.preventDefault();
    stats.linkClicks += 1;
    pendingHash = resolved.hash;
    void router.navigate(resolved.internalPath, {
      replace: resolved.replace,
      source: 'navigate',
    });
  };

  const handlePrefetchIntent = (ev: BrowserFocusEventLike) => {
    if (disposed || prefetchOn === 'none') return;
    if (win.navigator?.connection?.saveData) return;

    const anchor = resolveLinkElement(ev.target);
    if (!anchor) return;

    if (
      prefetchOn === 'intent' &&
      !anchor.hasAttribute?.('data-valdevra-prefetch') &&
      anchor.getAttribute('data-valdevra-prefetch') === null
    ) {
      return;
    }

    const resolved = extractInternalTarget(anchor);
    if (!resolved) return;
    stats.prefetches += 1;
    void router.prefetch(resolved.internalPath);
  };

  win.addEventListener('popstate', handlePopstate);
  if (win.document && interceptLinks) {
    win.document.addEventListener('click', handleClick);
  }
  if (win.document && prefetchOn !== 'none') {
    win.document.addEventListener('mouseover', handlePrefetchIntent);
    win.document.addEventListener('focusin', handlePrefetchIntent);
  }

  if (options.syncInitial) {
    void router.navigate(currentLocationRoutePath(), { replace: true, source: 'initial' });
  }

  return {
    navigate(to: string, navOpts: { replace?: boolean } = {}) {
      const stripped = stripBasePath(to, basePath);
      const hIdx = stripped.path.indexOf('#');
      pendingHash = hIdx >= 0 ? stripped.path.slice(hIdx) : null;
      const cleanPath = hIdx >= 0 ? stripped.path.slice(0, hIdx) : stripped.path;
      return router.navigate(cleanPath, { replace: navOpts.replace, source: 'navigate' });
    },
    getScrollPosition(idx = activeEntryId) {
      const found = scrollPositions.get(idx);
      return found ? { ...found } : undefined;
    },
    getStats: () => ({ ...stats }),
    unbind() {
      if (disposed) return;
      disposed = true;
      unsubAfter();
      win.removeEventListener('popstate', handlePopstate);
      if (win.document && interceptLinks) {
        win.document.removeEventListener('click', handleClick);
      }
      if (win.document && prefetchOn !== 'none') {
        win.document.removeEventListener('mouseover', handlePrefetchIntent);
        win.document.removeEventListener('focusin', handlePrefetchIntent);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Server Web Fetch Route Dispatcher & Client Remote Route Protocol
// ---------------------------------------------------------------------------

async function readLimitedActionBytes(
  request: Request,
  maxBodyBytes: number
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: number; error: string }> {
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBodyBytes) {
            await reader.cancel().catch(() => {});
            return { ok: false, status: 413, error: `Request payload exceeds ${maxBodyBytes} byte limit` };
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return { ok: true, bytes: merged };
  }
  const rawBuf = new Uint8Array(await request.arrayBuffer());
  if (rawBuf.byteLength > maxBodyBytes) {
    return { ok: false, status: 413, error: `Request payload exceeds ${maxBodyBytes} byte limit` };
  }
  return { ok: true, bytes: rawBuf };
}

async function parseActionRequestPayload(
  request: Request,
  maxBodyBytes: number
): Promise<{ ok: true; payload: unknown } | { ok: false; status: number; error: string }> {
  const safeLimit = sanitizeFiniteInt(maxBodyBytes, 1_048_576, 1024);
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLen = Number(contentLengthHeader);
    if (Number.isFinite(declaredLen) && declaredLen > safeLimit) {
      return { ok: false, status: 413, error: `Request payload exceeds ${safeLimit} byte limit` };
    }
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!request.body) {
    return { ok: true, payload: {} };
  }

  if (contentType.includes('multipart/form-data')) {
    let fd: FormData;
    try {
      fd = await request.formData();
    } catch {
      return { ok: false, status: 400, error: 'Invalid multipart/form-data request payload' };
    }
    const out: Record<string, unknown> = {};
    let totalSize = 0;
    for (const [key, val] of fd.entries()) {
      totalSize += key.length + (typeof val === 'string' ? val.length : val.size);
      if (totalSize > safeLimit) {
        return { ok: false, status: 413, error: `Request payload exceeds ${safeLimit} byte limit` };
      }
      if (UNSAFE_ROUTER_KEYS.has(key)) continue;
      if (Object.prototype.hasOwnProperty.call(out, key)) {
        const prev = out[key];
        setRouterProp(out, key, Array.isArray(prev) ? [...prev, val] : [prev, val]);
      } else {
        setRouterProp(out, key, val);
      }
    }
    return { ok: true, payload: out };
  }

  const readRes = await readLimitedActionBytes(request, safeLimit);
  if (!readRes.ok) return readRes;
  const rawBuf = readRes.bytes;
  if (rawBuf.byteLength === 0) {
    return { ok: true, payload: {} };
  }

  const text = new TextDecoder().decode(rawBuf);
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return { ok: true, payload: flattenSearchParams(parseSearchParams(text)) };
  }
  if (contentType.includes('application/json') || contentType === '') {
    try {
      return { ok: true, payload: sanitizeRouterPayload(JSON.parse(text)) };
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON request payload' };
    }
  }
  if (contentType.startsWith('text/')) {
    return { ok: true, payload: text };
  }
  return { ok: false, status: 415, error: `Unsupported Content-Type: ${contentType}` };
}

function defaultRouteDocumentHtml(state: RouterState, status: number): string {
  const safeTitle = escapeRouteHtml(state.metaTitle ?? state.meta?.title ?? `Valdevra — ${state.path}`);
  const safeDesc = escapeRouteHtml(state.meta?.description ?? 'Valdevra.js Routed Document');
  const body =
    state.renderedHtml ??
    (state.status === 'not_found'
      ? `<main><h1>404 Not Found</h1><p>${escapeRouteHtml(state.error ?? 'Route not found')}</p></main>`
      : state.status === 'error'
      ? `<main><h1>${status} Error</h1><p>${escapeRouteHtml(state.error ?? 'Route error')}</p></main>`
      : `<main>${escapeRouteHtml(JSON.stringify(state.data ?? null))}</main>`);
  const safeState = JSON.stringify({
    path: state.path,
    params: state.params,
    query: state.query,
    data: state.data,
    meta: state.meta,
    status: state.status,
  })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
  </head>
  <body>
    <div id="valdevra-root" data-vwf-route="${escapeRouteHtml(state.path)}">${body}</div>
    <script id="__VALDEVRA_ROUTE_STATE__" type="application/json">${safeState}</script>
  </body>
</html>`;
}

export function createRouteRequestHandler(
  router: ValdevraRouter,
  options: CreateRouteRequestHandlerOptions = {}
): (request: Request) => Promise<Response> {
  const basePath = normalizeBasePath(options.basePath ?? router.basePath);
  const csrfProtect = options.csrfProtect ?? true;
  const maxBodyBytes = sanitizeFiniteInt(options.maxBodyBytes, 1_048_576, 1024);

  return async (request: Request): Promise<Response> => {
    const method = (request.method || 'GET').toUpperCase();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(request.url);
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid request URL' }), {
        status: 400,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    const rawPathWithQuery = `${parsedUrl.pathname}${parsedUrl.search}`;
    const stripped = stripBasePath(rawPathWithQuery, basePath);
    if (basePath && !stripped.matchedBasePath) {
      return new Response(JSON.stringify({ error: `Path outside configured basePath "${basePath}"` }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    const routePath = stripped.path;
    const isDataMode =
      request.headers.get('x-valdevra-route-data') === '1' ||
      (request.headers.get('accept') ?? '').includes('application/json');

    try {
      if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
        if (csrfProtect) {
          const origin = request.headers.get('origin');
          const referer = request.headers.get('referer');
          const rawHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
          const host = rawHost ? rawHost.split(',')[0].trim().toLowerCase() : null;
          const customHeader = request.headers.get('x-requested-with');
          let csrfOk = false;
          if (origin && host) {
            try {
              csrfOk = new URL(origin).host.toLowerCase() === host;
            } catch {
              csrfOk = false;
            }
          } else if (!origin && referer && host) {
            try {
              csrfOk = new URL(referer).host.toLowerCase() === host;
            } catch {
              csrfOk = false;
            }
          } else if (!origin && !referer && customHeader) {
            csrfOk = true;
          }
          if (!csrfOk) {
            return new Response(
              JSON.stringify({ error: 'Cross-site route action blocked by CSRF policy' }),
              {
                status: 403,
                headers: { 'content-type': 'application/json; charset=utf-8' },
              }
            );
          }
        }

        const parsedBody = await parseActionRequestPayload(request, maxBodyBytes);
        if (!parsedBody.ok) {
          return new Response(JSON.stringify({ error: parsedBody.error }), {
            status: parsedBody.status,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }

        const actionResult = await router.executeAction(routePath, parsedBody.payload, {
          request,
          signal: request.signal,
        });

        if (actionResult.redirectTo) {
          if (
            !isSafeRedirectTarget(actionResult.redirectTo, {
              allowExternal: options.allowExternalRedirects,
              allowedOrigins: options.allowedRedirectOrigins,
            })
          ) {
            return new Response(JSON.stringify({ error: 'Unsafe action redirect blocked' }), {
              status: 400,
              headers: { 'content-type': 'application/json; charset=utf-8' },
            });
          }
          const location = withBasePath(actionResult.redirectTo, basePath);
          if (isDataMode) {
            return new Response(
              JSON.stringify({ ...actionResult, redirectTo: location }),
              {
                status: 200,
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  'x-valdevra-route-redirect': location,
                },
              }
            );
          }
          return new Response(null, { status: 303, headers: { location } });
        }

        if (actionResult.ok && !isDataMode && options.actionRedirectTo) {
          const safeTarget = isSafeRedirectTarget(options.actionRedirectTo, {
            allowExternal: options.allowExternalRedirects,
            allowedOrigins: options.allowedRedirectOrigins,
          })
            ? withBasePath(options.actionRedirectTo, basePath)
            : withBasePath('/', basePath);
          return new Response(null, { status: 303, headers: { location: safeTarget } });
        }

        return new Response(JSON.stringify(actionResult), {
          status: actionResult.status ?? (actionResult.ok ? 200 : 400),
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      if (method !== 'GET' && method !== 'HEAD') {
        return new Response(JSON.stringify({ error: `Method ${method} not allowed` }), {
          status: 405,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            allow: 'GET, HEAD, POST, PUT, PATCH, DELETE',
          },
        });
      }

      const state = await router.resolveRequest(routePath, {
        request,
        signal: request.signal,
        bypassCache: options.bypassRouterCache,
      });

      const fmt = (p: string, q: QueryInput, sort = false) =>
        Object.keys(q).length ? `${p}?${serializeSearchParams(q, { sort })}` : p;
      const requestedParsed = normalizePath(routePath);
      if (
        state.redirectStatus &&
        fmt(state.path, state.query, true) !== fmt(requestedParsed.pathname, requestedParsed.query, true)
      ) {
        const location = withBasePath(fmt(state.path, state.query), basePath);
        if (isDataMode) {
          return new Response(
            JSON.stringify({
              status: state.redirectStatus,
              redirectTo: location,
              path: state.path,
              params: state.params,
              query: state.query,
              data: state.data,
              layouts: state.layouts,
              meta: state.meta,
            }),
            {
              status: 200,
              headers: {
                'content-type': 'application/json; charset=utf-8',
                'x-valdevra-route-redirect': location,
              },
            }
          );
        }
        return new Response(null, {
          status: state.redirectStatus,
          headers: { location },
        });
      }

      let httpStatus = 200;
      if (state.status === 'not_found') httpStatus = 404;
      else if (state.status === 'blocked') httpStatus = 403;
      else if (state.status === 'error') {
        httpStatus = state.error?.startsWith('Invalid route ') ? 400 : 500;
      }

      const headers = new Headers();
      if (state.meta?.cacheControl) {
        headers.set('cache-control', String(state.meta.cacheControl));
      }

      if (isDataMode) {
        headers.set('content-type', 'application/json; charset=utf-8');
        headers.set('x-valdevra-route-status', state.status);
        if (method === 'HEAD') {
          return new Response(null, { status: httpStatus, headers });
        }
        const payload: RemoteRoutePayload = {
          status: httpStatus,
          path: state.path,
          params: state.params,
          query: state.query,
          data: state.data,
          ...(state.layouts ? { layouts: state.layouts } : {}),
          ...(state.meta ? { meta: state.meta } : {}),
        };
        return new Response(JSON.stringify(payload), { status: httpStatus, headers });
      }

      headers.set('content-type', 'text/html; charset=utf-8');
      headers.set('x-valdevra-route-status', state.status);
      if (method === 'HEAD') {
        return new Response(null, { status: httpStatus, headers });
      }
      const html = options.renderDocument
        ? await options.renderDocument({ state, status: httpStatus, request })
        : defaultRouteDocumentHtml(state, httpStatus);
      return new Response(html, { status: httpStatus, headers });
    } catch (err) {
      const errObj = err instanceof Error ? err : new Error('Route dispatch failure');
      options.onError?.(errObj, request);
      return new Response(JSON.stringify({ error: 'Internal route handler error' }), {
        status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
  };
}

export function createRemoteRouteClient(options: CreateRemoteRouteClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? 'http://localhost').replace(/\/+$/, '');
  const basePath = normalizeBasePath(options.basePath);
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const dedupe = options.dedupe ?? true;
  const inflightGets = new Map<string, Promise<RemoteRoutePayload<unknown>>>();

  function buildTargetUrl(rawPath: string): string {
    const withBase = withBasePath(rawPath, basePath);
    if (/^https?:\/\//i.test(withBase)) return withBase;
    return `${baseUrl}${withBase.startsWith('/') ? withBase : `/${withBase}`}`;
  }

  async function load<TData = unknown>(
    rawPath: string,
    reqOptions: { signal?: AbortSignal; headers?: Record<string, string> } = {}
  ): Promise<RemoteRoutePayload<TData>> {
    const url = buildTargetUrl(rawPath);
    if (dedupe && !reqOptions.signal) {
      const pending = inflightGets.get(url);
      if (pending) return pending as Promise<RemoteRoutePayload<TData>>;
    }

    const task = (async () => {
      const res = await fetchImpl(url, {
        method: 'GET',
        signal: reqOptions.signal,
        headers: {
          accept: 'application/json',
          'x-valdevra-route-data': '1',
          ...(options.headers ?? {}),
          ...(reqOptions.headers ?? {}),
        },
      });
      const jsonText = await res.text();
      try {
        return sanitizeRouterPayload(JSON.parse(jsonText)) as RemoteRoutePayload<TData>;
      } catch {
        throw new Error(`Invalid JSON route response from "${url}" (HTTP ${res.status})`);
      }
    })().finally(() => {
      if (inflightGets.get(url) === task) {
        inflightGets.delete(url);
      }
    });

    if (dedupe && !reqOptions.signal) {
      inflightGets.set(url, task as Promise<RemoteRoutePayload<unknown>>);
    }
    return task;
  }

  async function submitAction<TResult = unknown, TPayload = unknown>(
    rawPath: string,
    payload: TPayload,
    reqOptions: { signal?: AbortSignal; headers?: Record<string, string>; method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE' } = {}
  ): Promise<RouteActionResult<TResult>> {
    const url = buildTargetUrl(rawPath);
    const res = await fetchImpl(url, {
      method: reqOptions.method ?? 'POST',
      signal: reqOptions.signal,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-requested-with': 'valdevra',
        ...(options.headers ?? {}),
        ...(reqOptions.headers ?? {}),
      },
      body: JSON.stringify(payload ?? {}),
    });
    const jsonText = await res.text();
    try {
      return sanitizeRouterPayload(JSON.parse(jsonText)) as RouteActionResult<TResult>;
    } catch {
      throw new Error(`Invalid JSON action response from "${url}" (HTTP ${res.status})`);
    }
  }

  return {
    load,
    submitAction,
  };
}

export type RemoteRouteClient = ReturnType<typeof createRemoteRouteClient>;
