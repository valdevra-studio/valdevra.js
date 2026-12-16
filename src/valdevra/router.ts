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

export interface RouteContext<
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
> {
  path: string;
  params: TParams;
  query: TQuery;
  signal?: AbortSignal;
  meta?: RouteMeta;
}

export interface RouteActionContext<
  TPayload = unknown,
  TParams extends Record<string, string | undefined> = Record<string, string>,
  TQuery extends Record<string, string> = Record<string, string>,
> {
  path: string;
  params: TParams;
  query: TQuery;
  payload: TPayload;
  signal?: AbortSignal;
}

export type RouteGuardResult =
  | { allow: true }
  | { allow: false; redirect?: string; reason?: string };

export interface RouteLayoutRenderProps<TData = unknown> {
  path: string;
  params: Record<string, string>;
  data: TData;
  childrenHtml: string;
}

export interface RouteErrorRenderProps {
  path: string;
  params: Record<string, string>;
  error: Error;
}

export interface RouteDefinition<TData = unknown, TActionInput = unknown, TActionResult = unknown> {
  path: string;
  name?: string;
  layout?: boolean;
  isNotFound?: boolean;
  redirectTo?: string | { to: string; status?: 301 | 302 | 307 | 308 };
  meta?: RouteMeta;
  paramsSchema?: Schema<Record<string, unknown>>;
  querySchema?: Schema<Record<string, unknown>>;
  actionSchema?: Schema<TActionInput>;
  guard?: (ctx: RouteContext) => RouteGuardResult | Promise<RouteGuardResult>;
  loader?: (ctx: RouteContext) => TData | Promise<TData>;
  action?: (ctx: RouteActionContext<NoInfer<TActionInput>>) => TActionResult | Promise<TActionResult>;
  renderLayout?: (props: RouteLayoutRenderProps<NoInfer<TData>>) => string;
  renderPage?: (props: { path: string; params: Record<string, string>; data: NoInfer<TData> }) => string;
  errorBoundary?: (props: RouteErrorRenderProps) => unknown;
  children?: RouteDefinition<any, any, any>[];
}

export interface MatchedLayoutEntry {
  name?: string;
  path: string;
  data: unknown;
}

export interface RouteMatch {
  route: RouteDefinition;
  params: Record<string, string>;
  query: Record<string, string>;
  matchedChain: RouteDefinition[];
  mergedMeta: RouteMeta;
  groups: string[];
  timingMs: number;
}

export interface NavigationTrace {
  id: string;
  path: string;
  status: 'matched' | 'redirected' | 'blocked' | 'not_found' | 'cancelled' | 'error';
  durationMs: number;
  params: Record<string, string>;
  timestamp: number;
  fromPrefetch?: boolean;
  reason?: string;
}

export interface RouterState {
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  data: unknown;
  layouts?: MatchedLayoutEntry[];
  loaderDataByRoute?: Record<string, unknown>;
  meta?: RouteMeta;
  groups?: string[];
  renderedHtml?: string;
  errorBoundaryResult?: unknown;
  fromPrefetch?: boolean;
  status: 'matched' | 'blocked' | 'not_found' | 'error' | 'cancelled';
  error?: string;
  metaTitle?: string;
}

export interface RouteActionResult<TResult = unknown> {
  ok: boolean;
  path: string;
  data?: TResult;
  error?: string;
  revalidated?: RouterState | null;
}

export interface BeforeNavigateDecision {
  cancel?: boolean;
  redirect?: string;
  reason?: string;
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

interface CompiledSegment {
  type: 'static' | 'param' | 'optional_param' | 'wildcard';
  value: string;
}

interface CompiledRoute {
  definition: RouteDefinition;
  chain: RouteDefinition[];
  publicPath: string;
  groups: string[];
  segments: CompiledSegment[];
  score: number;
  staticCount: number;
}

function isGroupSegment(seg: string): boolean {
  return /^\([^/()]+\)$/.test(seg);
}

function normalizePath(raw: string): { pathname: string; query: Record<string, string> } {
  const [rawPath, rawQuery = ''] = raw.split('?');
  const cleaned = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '') || '/';
  const query: Record<string, string> = {};
  if (rawQuery) {
    for (const pair of rawQuery.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
      const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
      try {
        query[decodeURIComponent(rawKey)] = decodeURIComponent(rawVal);
      } catch {
        query[rawKey] = rawVal;
      }
    }
  }
  return { pathname: cleaned.startsWith('/') ? cleaned : `/${cleaned}`, query };
}

function compilePattern(pattern: string): {
  segments: CompiledSegment[];
  score: number;
  staticCount: number;
  publicPath: string;
  groups: string[];
} {
  const rawParts = pattern === '/' ? [] : pattern.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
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
  routes: RouteDefinition<any, any, any>[],
  parentPath = '',
  parentChain: RouteDefinition<any, any, any>[] = []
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
  function step(segIdx: number, partIdx: number, params: Record<string, string>): Record<string, string> | null {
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
      return { ...params, [seg.value]: decodedTail.join('/') };
    }

    if (seg.type === 'optional_param') {
      // Try consuming 1 segment first (greedy parameter capture), then 0 segments
      if (partIdx < inputParts.length) {
        try {
          const decoded = decodeURIComponent(inputParts[partIdx]);
          const consumed = step(segIdx + 1, partIdx + 1, { ...params, [seg.value]: decoded });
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
        return step(segIdx + 1, partIdx + 1, { ...params, [seg.value]: decoded });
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

function mergeChainMeta(chain: RouteDefinition[]): RouteMeta {
  const merged: RouteMeta = {};
  const tagSet = new Set<string>();
  for (const item of chain) {
    if (!item.meta) continue;
    for (const [k, v] of Object.entries(item.meta)) {
      if (k === 'tags' && Array.isArray(v)) {
        for (const t of v) tagSet.add(String(t));
      } else if (v !== undefined) {
        merged[k] = v;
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
  query: Record<string, string | number | boolean | undefined> = {}
): string {
  const parts = pattern === '/' ? [] : pattern.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const resolvedParts: string[] = [];

  for (const part of parts) {
    if (isGroupSegment(part)) continue;
    if (part.startsWith('*')) {
      const key = part.slice(1) || 'wildcard';
      const val = params[key];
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
      const val = params[key];
      if (val !== undefined && String(val).length > 0) {
        resolvedParts.push(encodeURIComponent(String(val)));
      }
      continue;
    }
    if (part.startsWith(':')) {
      const key = part.slice(1);
      const val = params[key];
      if (val === undefined) {
        throw new Error(`Missing required route parameter "${key}" for pattern "${pattern}"`);
      }
      resolvedParts.push(encodeURIComponent(String(val)));
      continue;
    }
    resolvedParts.push(part);
  }

  const pathname = resolvedParts.length === 0 ? '/' : `/${resolvedParts.join('/')}`;
  const queryEntries = Object.entries(query)
    .filter(([, val]) => val !== undefined)
    .map(([k, val]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(val))}`);

  return queryEntries.length > 0 ? `${pathname}?${queryEntries.join('&')}` : pathname;
}

export function compileFileRoutes(filePaths: string[], rootPrefix = 'src/routes'): FileRouteEntry[] {
  const normalizedPrefix = rootPrefix.replace(/^\/+|\/+$/g, '');
  const entries: FileRouteEntry[] = [];

  for (const rawFile of filePaths) {
    const cleanFile = rawFile.replace(/\\/g, '/').replace(/^\.\//, '');
    if (/\.(test|spec|d)\.(ts|tsx|js|mjs)$/i.test(cleanFile)) continue;

    const stripped = normalizedPrefix && cleanFile.startsWith(`${normalizedPrefix}/`)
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

export function defineRoute<TData = any, TActionInput = any, TActionResult = any>(
  route: RouteDefinition<TData, TActionInput, TActionResult>
): RouteDefinition<any, any, any> {
  return route;
}

interface PrefetchEntry {
  path: string;
  expiresAt: number;
  matched: RouteMatch;
  leafData: unknown;
  loaderDataByRoute: Record<string, unknown>;
  layouts: MatchedLayoutEntry[];
}

export function createRouter(routes: RouteDefinition<any, any, any>[], initialPath = '/') {
  const compiled = flattenRoutes(routes);
  const notFoundRoute = routes.find((r) => r.isNotFound);

  const current: Signal<RouterState> = signal<RouterState>(
    {
      path: initialPath,
      params: {},
      query: {},
      data: null,
      status: 'matched',
    },
    { name: 'router.current' }
  );

  const historyStack: string[] = [initialPath];
  let historyIndex = 0;
  const traces: NavigationTrace[] = [];
  const prefetchCache = new Map<string, PrefetchEntry>();
  let prefetchHits = 0;
  let prefetchMisses = 0;
  let activeNavController: AbortController | null = null;
  let navSequence = 0;

  const beforeHooks = new Set<(ctx: { from: string; to: string }) => BeforeNavigateDecision | void | Promise<BeforeNavigateDecision | void>>();
  const afterHooks = new Set<(state: RouterState) => void | Promise<void>>();
  const errorHooks = new Set<(err: Error, ctx: { path: string }) => void>();

  function match(rawPath: string): RouteMatch | null {
    const start = performance.now();
    const { pathname, query } = normalizePath(rawPath);
    const inputParts = pathname === '/' ? [] : pathname.slice(1).split('/').filter(Boolean);

    for (const candidate of compiled) {
      const matchedParams = matchCompiledSegments(candidate.segments, inputParts);
      if (matchedParams) {
        return {
          route: candidate.definition,
          params: matchedParams,
          query,
          matchedChain: candidate.chain,
          mergedMeta: mergeChainMeta(candidate.chain),
          groups: candidate.groups,
          timingMs: Number((performance.now() - start).toFixed(4)),
        };
      }
    }
    return null;
  }

  function composeRenderedHtml(
    matched: RouteMatch,
    loaderDataByRoute: Record<string, unknown>,
    leafData: unknown
  ): string | undefined {
    const hasCustomRenderers = matched.matchedChain.some((r) => r.renderPage || r.renderLayout);
    if (!hasCustomRenderers) return undefined;

    let html = matched.route.renderPage
      ? matched.route.renderPage({ path: matched.route.path, params: matched.params, data: leafData })
      : '';

    for (let i = matched.matchedChain.length - 1; i >= 0; i--) {
      const seg = matched.matchedChain[i];
      if (seg.renderLayout) {
        const key = seg.name ?? seg.path;
        html = seg.renderLayout({
          path: matched.route.path,
          params: matched.params,
          data: loaderDataByRoute[key],
          childrenHtml: html,
        });
      }
    }
    return html;
  }

  async function runChainLoaders(
    matched: RouteMatch,
    pathname: string,
    abortSignal: AbortSignal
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
        signal: abortSignal,
        meta: matched.mergedMeta,
      };
      const value = item.loader ? await item.loader(ctx) : undefined;
      return { item, index, isLeaf, value };
    });

    const settled = await Promise.all(loaderTasks);
    for (const entry of settled) {
      const routeKey = entry.item.name ?? entry.item.path;
      if (entry.value !== undefined) {
        loaderDataByRoute[routeKey] = entry.value;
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

  function resolveErrorBoundary(matched: RouteMatch, pathname: string, err: Error): unknown {
    for (let i = matched.matchedChain.length - 1; i >= 0; i--) {
      const candidate = matched.matchedChain[i];
      if (candidate.errorBoundary) {
        return candidate.errorBoundary({ path: pathname, params: matched.params, error: err });
      }
    }
    return undefined;
  }

  async function prefetch(
    rawPath: string,
    options: { ttlMs?: number } = {}
  ): Promise<{ cached: boolean; path: string; timingMs: number }> {
    const start = performance.now();
    const { pathname } = normalizePath(rawPath);
    const ttlMs = options.ttlMs ?? 30_000;
    const existing = prefetchCache.get(rawPath);
    if (existing && existing.expiresAt > Date.now()) {
      return { cached: true, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
    }

    const matched = match(rawPath);
    if (!matched) {
      return { cached: false, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
    }

    const ac = new AbortController();
    const ctx: RouteContext = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      signal: ac.signal,
      meta: matched.mergedMeta,
    };
    for (const item of matched.matchedChain) {
      if (item.guard) {
        const decision = await item.guard(ctx);
        if (!decision.allow) {
          return { cached: false, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
        }
      }
    }

    const loaded = await runChainLoaders(matched, pathname, ac.signal);
    prefetchCache.set(rawPath, {
      path: rawPath,
      expiresAt: Date.now() + ttlMs,
      matched,
      leafData: loaded.leafData,
      loaderDataByRoute: loaded.loaderDataByRoute,
      layouts: loaded.layouts,
    });
    return { cached: true, path: pathname, timingMs: Number((performance.now() - start).toFixed(3)) };
  }

  function invalidatePrefetch(rawPath?: string): number {
    if (!rawPath) {
      const count = prefetchCache.size;
      prefetchCache.clear();
      return count;
    }
    return prefetchCache.delete(rawPath) ? 1 : 0;
  }

  async function navigate(
    rawPath: string,
    options: { replace?: boolean; bypassCache?: boolean; _visitedRedirects?: Set<string> } = {}
  ): Promise<RouterState> {
    const start = performance.now();
    const currentSeq = ++navSequence;
    if (activeNavController && !options._visitedRedirects) {
      activeNavController.abort();
    }
    const controller = new AbortController();
    activeNavController = controller;

    const prevPath = current.peek().path;
    const { pathname, query } = normalizePath(rawPath);
    const visited = options._visitedRedirects ?? new Set<string>();

    // Before-navigate hooks
    for (const hook of beforeHooks) {
      const decision = await hook({ from: prevPath, to: rawPath });
      if (controller.signal.aborted || currentSeq !== navSequence) {
        return {
          path: pathname,
          params: {},
          query,
          data: null,
          status: 'cancelled',
          error: 'Navigation superseded by a newer request',
        };
      }
      if (decision && decision.redirect && decision.redirect !== rawPath) {
        const nextVisited = new Set(visited);
        nextVisited.add(rawPath);
        return navigate(decision.redirect, { replace: true, _visitedRedirects: nextVisited });
      }
      if (decision && decision.cancel) {
        const cancelled: RouterState = {
          path: pathname,
          params: {},
          query,
          data: null,
          status: 'cancelled',
          error: decision.reason ?? 'Navigation cancelled by lifecycle hook',
        };
        current.set(cancelled);
        traces.unshift({
          id: `nav_${traces.length + 1}`,
          path: rawPath,
          status: 'cancelled',
          durationMs: Number((performance.now() - start).toFixed(3)),
          params: {},
          timestamp: Date.now(),
          reason: cancelled.error,
        });
        return cancelled;
      }
    }

    const matched = match(rawPath);

    if (!matched) {
      let nfData: unknown = null;
      if (notFoundRoute?.loader) {
        nfData = await notFoundRoute.loader({ path: pathname, params: {}, query, signal: controller.signal });
      }
      const state: RouterState = {
        path: pathname,
        params: {},
        query,
        data: nfData,
        status: 'not_found',
        error: `No route matched "${pathname}"`,
        ...(notFoundRoute?.meta?.title ? { metaTitle: notFoundRoute.meta.title } : {}),
      };
      current.set(state);
      traces.unshift({
        id: `nav_${traces.length + 1}`,
        path: rawPath,
        status: 'not_found',
        durationMs: Number((performance.now() - start).toFixed(3)),
        params: {},
        timestamp: Date.now(),
      });
      for (const hook of afterHooks) await hook(state);
      return state;
    }

    // Declarative route redirect
    if (matched.route.redirectTo) {
      const target = typeof matched.route.redirectTo === 'string'
        ? matched.route.redirectTo
        : matched.route.redirectTo.to;
      if (visited.has(target) || visited.size >= 10) {
        const cycleState: RouterState = {
          path: pathname,
          params: matched.params,
          query: matched.query,
          data: null,
          status: 'error',
          error: `Redirect cycle detected involving "${target}"`,
        };
        current.set(cycleState);
        return cycleState;
      }
      const nextVisited = new Set(visited);
      nextVisited.add(rawPath);
      traces.unshift({
        id: `nav_${traces.length + 1}`,
        path: rawPath,
        status: 'redirected',
        durationMs: Number((performance.now() - start).toFixed(3)),
        params: matched.params,
        timestamp: Date.now(),
        reason: `Redirected to ${target}`,
      });
      return navigate(target, { replace: true, _visitedRedirects: nextVisited });
    }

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
        data: null,
        status: 'error',
        error: errObj.message,
        ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
      };
      current.set(errState);
      for (const h of errorHooks) h(errObj, { path: pathname });
      return errState;
    }

    const ctx: RouteContext = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      signal: controller.signal,
      meta: matched.mergedMeta,
    };

    for (const item of matched.matchedChain) {
      if (item.guard) {
        const decision = await item.guard(ctx);
        if (controller.signal.aborted || currentSeq !== navSequence) {
          return {
            path: pathname,
            params: matched.params,
            query: matched.query,
            data: null,
            status: 'cancelled',
            error: 'Navigation superseded during route guard',
          };
        }
        if (!decision.allow) {
          if (decision.redirect && decision.redirect !== rawPath) {
            if (visited.has(decision.redirect) || visited.size >= 10) {
              const cycleState: RouterState = {
                path: pathname,
                params: matched.params,
                query: matched.query,
                data: null,
                status: 'error',
                error: `Redirect cycle detected involving "${decision.redirect}"`,
              };
              current.set(cycleState);
              return cycleState;
            }
            const nextVisited = new Set(visited);
            nextVisited.add(rawPath);
            traces.unshift({
              id: `nav_${traces.length + 1}`,
              path: rawPath,
              status: 'redirected',
              durationMs: Number((performance.now() - start).toFixed(3)),
              params: matched.params,
              timestamp: Date.now(),
              reason: `Redirected to ${decision.redirect}`,
            });
            return navigate(decision.redirect, { replace: true, _visitedRedirects: nextVisited });
          }
          const blockedState: RouterState = {
            path: pathname,
            params: matched.params,
            query: matched.query,
            data: null,
            status: 'blocked',
            error: decision.reason ?? 'Navigation blocked by route guard',
          };
          current.set(blockedState);
          traces.unshift({
            id: `nav_${traces.length + 1}`,
            path: rawPath,
            status: 'blocked',
            durationMs: Number((performance.now() - start).toFixed(3)),
            params: matched.params,
            timestamp: Date.now(),
            reason: blockedState.error,
          });
          return blockedState;
        }
      }
    }

    let leafData: unknown = null;
    let loaderDataByRoute: Record<string, unknown> = {};
    let layouts: MatchedLayoutEntry[] = [];
    let fromPrefetch = false;

    const cachedPrefetch = !options.bypassCache ? prefetchCache.get(rawPath) : undefined;
    if (cachedPrefetch && cachedPrefetch.expiresAt > Date.now()) {
      leafData = cachedPrefetch.leafData;
      loaderDataByRoute = cachedPrefetch.loaderDataByRoute;
      layouts = cachedPrefetch.layouts;
      fromPrefetch = true;
      prefetchHits += 1;
    } else {
      prefetchMisses += 1;
      try {
        const loaded = await runChainLoaders(matched, pathname, controller.signal);
        if (controller.signal.aborted || currentSeq !== navSequence) {
          traces.unshift({
            id: `nav_${traces.length + 1}`,
            path: rawPath,
            status: 'cancelled',
            durationMs: Number((performance.now() - start).toFixed(3)),
            params: matched.params,
            timestamp: Date.now(),
            reason: 'Superseded by newer navigation',
          });
          return {
            path: pathname,
            params: matched.params,
            query: matched.query,
            data: null,
            status: 'cancelled',
            error: 'Navigation superseded by newer request',
          };
        }
        leafData = loaded.leafData;
        loaderDataByRoute = loaded.loaderDataByRoute;
        layouts = loaded.layouts;
      } catch (err) {
        const errObj = err instanceof Error ? err : new Error('Loader failed');
        const boundaryOut = resolveErrorBoundary(matched, pathname, errObj);
        const errorState: RouterState = {
          path: pathname,
          params: matched.params,
          query: matched.query,
          data: null,
          status: 'error',
          error: errObj.message,
          ...(boundaryOut !== undefined ? { errorBoundaryResult: boundaryOut } : {}),
        };
        current.set(errorState);
        traces.unshift({
          id: `nav_${traces.length + 1}`,
          path: rawPath,
          status: 'error',
          durationMs: Number((performance.now() - start).toFixed(3)),
          params: matched.params,
          timestamp: Date.now(),
          reason: errObj.message,
        });
        for (const h of errorHooks) h(errObj, { path: pathname });
        return errorState;
      }
    }

    if (!options.replace && historyStack[historyIndex] !== rawPath) {
      historyStack.splice(historyIndex + 1);
      historyStack.push(rawPath);
      historyIndex = historyStack.length - 1;
    }

    const renderedHtml = composeRenderedHtml(matched, loaderDataByRoute, leafData);
    const nextState: RouterState = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      data: leafData,
      layouts,
      loaderDataByRoute,
      meta: matched.mergedMeta,
      groups: matched.groups,
      ...(renderedHtml !== undefined ? { renderedHtml } : {}),
      fromPrefetch,
      status: 'matched',
      metaTitle: matched.mergedMeta.title,
    };
    current.set(nextState);
    traces.unshift({
      id: `nav_${traces.length + 1}`,
      path: rawPath,
      status: 'matched',
      durationMs: Number((performance.now() - start).toFixed(3)),
      params: matched.params,
      fromPrefetch,
      timestamp: Date.now(),
    });
    for (const hook of afterHooks) await hook(nextState);
    return nextState;
  }

  async function submitAction<TResult = unknown, TPayload = unknown>(
    rawPath: string,
    payload: TPayload,
    options: { revalidateActive?: boolean } = {}
  ): Promise<RouteActionResult<TResult>> {
    const matched = match(rawPath);
    const { pathname, query } = normalizePath(rawPath);
    if (!matched) {
      return { ok: false, path: pathname, error: `No route matched "${pathname}"` };
    }
    if (!matched.route.action) {
      return { ok: false, path: pathname, error: `Route "${matched.route.path}" defines no action handler` };
    }

    const ac = new AbortController();
    const ctx: RouteContext = {
      path: pathname,
      params: matched.params,
      query,
      signal: ac.signal,
      meta: matched.mergedMeta,
    };

    for (const item of matched.matchedChain) {
      if (item.guard) {
        const decision = await item.guard(ctx);
        if (!decision.allow) {
          return {
            ok: false,
            path: pathname,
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
        payload: validatedPayload,
        signal: ac.signal,
      })) as TResult;

      // Invalidate stale prefetch cache after mutation
      prefetchCache.clear();
      let revalidated: RouterState | null = null;
      if (options.revalidateActive !== false) {
        revalidated = await navigate(historyStack[historyIndex] ?? rawPath, {
          replace: true,
          bypassCache: true,
        });
      }
      return { ok: true, path: pathname, data: result, revalidated };
    } catch (err) {
      return {
        ok: false,
        path: pathname,
        error: err instanceof Error ? err.message : 'Route action execution failed',
      };
    }
  }

  async function revalidate(): Promise<RouterState> {
    const active = historyStack[historyIndex] ?? current.peek().path;
    prefetchCache.delete(active);
    return navigate(active, { replace: true, bypassCache: true });
  }

  async function back(): Promise<RouterState | null> {
    if (historyIndex <= 0) return null;
    historyIndex -= 1;
    return navigate(historyStack[historyIndex], { replace: true });
  }

  async function forward(): Promise<RouterState | null> {
    if (historyIndex >= historyStack.length - 1) return null;
    historyIndex += 1;
    return navigate(historyStack[historyIndex], { replace: true });
  }

  function onBeforeNavigate(
    fn: (ctx: { from: string; to: string }) => BeforeNavigateDecision | void | Promise<BeforeNavigateDecision | void>
  ): () => void {
    beforeHooks.add(fn);
    return () => beforeHooks.delete(fn);
  }

  function onAfterNavigate(fn: (state: RouterState) => void | Promise<void>): () => void {
    afterHooks.add(fn);
    return () => afterHooks.delete(fn);
  }

  function onNavigateError(fn: (err: Error, ctx: { path: string }) => void): () => void {
    errorHooks.add(fn);
    return () => errorHooks.delete(fn);
  }

  return {
    current,
    routes: compiled.map((c) => c.definition),
    match,
    navigate,
    prefetch,
    invalidatePrefetch,
    revalidate,
    submitAction,
    back,
    forward,
    canGoBack: () => historyIndex > 0,
    canGoForward: () => historyIndex < historyStack.length - 1,
    getTraces: () => [...traces],
    getPrefetchStats: () => ({
      cachedEntries: prefetchCache.size,
      hits: prefetchHits,
      misses: prefetchMisses,
    }),
    onBeforeNavigate,
    onAfterNavigate,
    onNavigateError,
  };
}
