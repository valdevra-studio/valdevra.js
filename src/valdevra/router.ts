import { signal, type Signal } from './signals.ts';

export interface RouteContext {
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
}

export type RouteGuardResult =
  | { allow: true }
  | { allow: false; redirect?: string; reason?: string };

export interface RouteDefinition<TData = unknown> {
  path: string;
  name?: string;
  meta?: {
    title?: string;
    cacheControl?: string;
    auth?: boolean;
  };
  guard?: (ctx: RouteContext) => RouteGuardResult | Promise<RouteGuardResult>;
  loader?: (ctx: RouteContext) => TData | Promise<TData>;
  children?: RouteDefinition[];
}

export interface RouteMatch {
  route: RouteDefinition;
  params: Record<string, string>;
  query: Record<string, string>;
  matchedChain: RouteDefinition[];
  timingMs: number;
}

export interface NavigationTrace {
  id: string;
  path: string;
  status: 'matched' | 'redirected' | 'blocked' | 'not_found';
  durationMs: number;
  params: Record<string, string>;
  timestamp: number;
  reason?: string;
}

export interface RouterState {
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  data: unknown;
  status: 'matched' | 'blocked' | 'not_found' | 'error';
  error?: string;
  metaTitle?: string;
}

interface CompiledSegment {
  type: 'static' | 'param' | 'wildcard';
  value: string;
}

interface CompiledRoute {
  definition: RouteDefinition;
  chain: RouteDefinition[];
  segments: CompiledSegment[];
  score: number;
}

function normalizePath(raw: string): { pathname: string; query: Record<string, string> } {
  const [rawPath, rawQuery = ''] = raw.split('?');
  const cleaned = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '') || '/';
  const query: Record<string, string> = {};
  if (rawQuery) {
    for (const pair of rawQuery.split('&')) {
      if (!pair) continue;
      const [k, v = ''] = pair.split('=');
      query[decodeURIComponent(k)] = decodeURIComponent(v);
    }
  }
  return { pathname: cleaned.startsWith('/') ? cleaned : `/${cleaned}`, query };
}

function compilePattern(pattern: string): { segments: CompiledSegment[]; score: number } {
  if (pattern === '/') return { segments: [], score: 100 };
  const parts = pattern.replace(/^\/+|\/+$/g, '').split('/');
  let score = 0;
  const segments: CompiledSegment[] = parts.map((part) => {
    if (part.startsWith('*')) {
      score += 1;
      return { type: 'wildcard', value: part.slice(1) || 'wildcard' };
    }
    if (part.startsWith(':')) {
      score += 10;
      return { type: 'param', value: part.slice(1) };
    }
    score += 100;
    return { type: 'static', value: part };
  });
  return { segments, score };
}

function joinPaths(parent: string, child: string): string {
  if (child.startsWith('/')) {
    if (parent === '/' || parent === '') return child;
    return `${parent.replace(/\/+$/, '')}${child === '/' ? '' : child}` || '/';
  }
  if (parent === '/') return `/${child}`;
  return `${parent.replace(/\/+$/, '')}/${child}`;
}

function flattenRoutes(
  routes: RouteDefinition[],
  parentPath = '',
  parentChain: RouteDefinition[] = []
): CompiledRoute[] {
  const out: CompiledRoute[] = [];
  for (const route of routes) {
    const fullPath = parentPath ? joinPaths(parentPath, route.path) : route.path;
    const chain = [...parentChain, route];
    const { segments, score } = compilePattern(fullPath);
    out.push({
      definition: { ...route, path: fullPath },
      chain,
      segments,
      score,
    });
    if (route.children && route.children.length > 0) {
      out.push(...flattenRoutes(route.children, fullPath, chain));
    }
  }
  // Highest specificity first
  return out.sort((a, b) => b.score - a.score);
}

export function defineRoute<TData = unknown>(route: RouteDefinition<TData>): RouteDefinition<TData> {
  return route;
}

export function createRouter(routes: RouteDefinition[], initialPath = '/') {
  const compiled = flattenRoutes(routes);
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

  function match(rawPath: string): RouteMatch | null {
    const start = performance.now();
    const { pathname, query } = normalizePath(rawPath);
    const inputParts = pathname === '/' ? [] : pathname.slice(1).split('/');

    for (const candidate of compiled) {
      const segs = candidate.segments;
      const hasWildcard = segs.length > 0 && segs[segs.length - 1].type === 'wildcard';
      if (!hasWildcard && segs.length !== inputParts.length) continue;
      if (hasWildcard && inputParts.length < segs.length - 1) continue;

      const params: Record<string, string> = {};
      let matched = true;

      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        if (seg.type === 'wildcard') {
          params[seg.value] = inputParts.slice(i).map(decodeURIComponent).join('/');
          break;
        }
        if (seg.type === 'param') {
          params[seg.value] = decodeURIComponent(inputParts[i]);
        } else if (seg.value !== inputParts[i]) {
          matched = false;
          break;
        }
      }

      if (matched) {
        return {
          route: candidate.definition,
          params,
          query,
          matchedChain: candidate.chain,
          timingMs: Number((performance.now() - start).toFixed(4)),
        };
      }
    }
    return null;
  }

  async function navigate(
    rawPath: string,
    options: { replace?: boolean; _visitedRedirects?: Set<string> } = {}
  ): Promise<RouterState> {
    const start = performance.now();
    const matched = match(rawPath);
    const { pathname, query } = normalizePath(rawPath);
    const visited = options._visitedRedirects ?? new Set<string>();

    if (!matched) {
      const state: RouterState = {
        path: pathname,
        params: {},
        query,
        data: null,
        status: 'not_found',
        error: `No route matched "${pathname}"`,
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
      return state;
    }

    const ctx: RouteContext = {
      path: pathname,
      params: matched.params,
      query: matched.query,
    };

    for (const item of matched.matchedChain) {
      if (item.guard) {
        const decision = await item.guard(ctx);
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

    let loadedData: unknown = null;
    try {
      if (matched.route.loader) {
        loadedData = await matched.route.loader(ctx);
      }
    } catch (err) {
      const errorState: RouterState = {
        path: pathname,
        params: matched.params,
        query: matched.query,
        data: null,
        status: 'error',
        error: err instanceof Error ? err.message : 'Loader failed',
      };
      current.set(errorState);
      return errorState;
    }

    if (!options.replace && historyStack[historyIndex] !== rawPath) {
      historyStack.splice(historyIndex + 1);
      historyStack.push(rawPath);
      historyIndex = historyStack.length - 1;
    }

    const nextState: RouterState = {
      path: pathname,
      params: matched.params,
      query: matched.query,
      data: loadedData,
      status: 'matched',
      metaTitle: matched.route.meta?.title,
    };
    current.set(nextState);
    traces.unshift({
      id: `nav_${traces.length + 1}`,
      path: rawPath,
      status: 'matched',
      durationMs: Number((performance.now() - start).toFixed(3)),
      params: matched.params,
      timestamp: Date.now(),
    });
    return nextState;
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

  return {
    current,
    routes: compiled.map((c) => c.definition),
    match,
    navigate,
    back,
    forward,
    canGoBack: () => historyIndex > 0,
    canGoForward: () => historyIndex < historyStack.length - 1,
    getTraces: () => [...traces],
  };
}
