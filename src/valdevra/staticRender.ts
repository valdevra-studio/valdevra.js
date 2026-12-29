import { computeWeakEtag, matchesIfNoneMatch } from './edgeHttp.ts';
import { CONTROL_CHAR_GLOBAL_RE, CONTROL_CHAR_RE, HTTP_HIER_RE, UNSAFE_KEYS as UNSAFE_STATIC_KEYS } from './htmlInternals.ts';
import { fnv1aHex as fnvHashHex, formatErrorMessage, own, parseCacheControlDirectives, setSafeOwn as setSafeStaticRecord, toSafeIso, utf8 } from './runtimeInternals.ts';
import { escapeHtml, renderSsrDocument } from './ssr.ts';
import { renderViewToString, type ViewChild } from './view.ts';

export type StaticRenderMode = 'ssg' | 'isr' | 'ssr';

export interface StaticRouteContext {
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
}

export interface StaticRouteDefinition<TData = any> {
  path: string;
  mode?: StaticRenderMode;
  title: string | ((data: NoInfer<TData>, ctx: { path: string; params: Record<string, string> }) => string);
  description?: string;
  lang?: string;
  nonce?: string;
  headTags?: string;
  idPrefix?: string;
  maxDepth?: number;
  hydrationMarkers?: boolean;
  revalidateSeconds?: number;
  staleWhileRevalidateSeconds?: number;
  tags?: string[] | ((data: NoInfer<TData>, params: Record<string, string>) => string[]);
  fallback?: boolean | 'blocking';
  getStaticPaths?: () =>
    | Array<Record<string, string | undefined>>
    | Promise<Array<Record<string, string | undefined>>>;
  loader?: (ctx: StaticRouteContext) => TData | Promise<TData>;
  render: (data: NoInfer<TData>, ctx: { path: string; params: Record<string, string> }) => string | ViewChild;
}

export interface StaticPageArtifact {
  routePath: string;
  pattern: string;
  dataPath: string;
  title: string;
  mode: StaticRenderMode;
  html: string;
  data: unknown;
  jsonData: string;
  etag: string;
  contentHash: string;
  byteSize: number;
  tags: string[];
  revalidateSeconds: number | null;
  staleWhileRevalidateSeconds: number;
  generatedAt: number;
  generationCount: number;
  renderDurationMs: number;
}

export interface StaticBuildManifestRoute {
  path: string;
  pattern: string;
  mode: StaticRenderMode;
  dataFile: string;
  etag: string;
  contentHash: string;
  byteSize: number;
  tags: string[];
  revalidateSeconds: number | null;
}

export interface StaticBuildManifest {
  version: '1.0';
  generatedAt: string;
  totalPages: number;
  totalBytes: number;
  buildDurationMs: number;
  routes: StaticBuildManifestRoute[];
}

export interface StaticSiteBuildResult {
  artifacts: StaticPageArtifact[];
  artifactsByPath: Map<string, StaticPageArtifact>;
  manifest: StaticBuildManifest;
  durationMs: number;
}

export type IsrCacheStatus = 'HIT' | 'STALE' | 'MISS' | 'REVALIDATED' | 'BYPASS' | 'NOT_FOUND';

export interface IsrResolveResult {
  status: number;
  cacheStatus: IsrCacheStatus;
  path: string;
  html: string;
  etag?: string;
  tags: string[];
  ageSeconds: number;
  generatedAt?: number;
  generationCount?: number;
  revalidationScheduled: boolean;
  headers: Record<string, string>;
}

export interface IsrStats {
  cachedPages: number;
  memoryBytes: number;
  evictions: number;
  hits: number;
  staleHits: number;
  misses: number;
  bypasses: number;
  revalidationsCompleted: number;
  inFlightRevalidations: number;
  onDemandInvalidations: number;
}

export function defineStaticRoute<TData = any>(
  def: StaticRouteDefinition<TData>
): StaticRouteDefinition<TData> {
  return def;
}

const MAX_STATIC_DATE_MS = 8_640_000_000_000_000;

function normalizeStaticTag(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(CONTROL_CHAR_GLOBAL_RE, '').trim() : '';
}

function isValidStaticTimestamp(ms: number): boolean {
  return Number.isFinite(ms) && Math.abs(ms) <= MAX_STATIC_DATE_MS;
}



function withSafeStaticParam(
  params: Record<string, string>,
  key: string,
  value: string
): Record<string, string> {
  if (!key || UNSAFE_STATIC_KEYS.has(key)) return params;
  const next: Record<string, string> = { ...params };
  setSafeStaticRecord(next, key, value);
  return next;
}

function normalizePositiveStaticInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(1, Math.floor(fallback));
  }
  const n = Math.floor(value);
  return n >= 1 ? n : Math.max(1, Math.floor(fallback));
}

function stripGroups(rawPattern: string): string {
  const parts = rawPattern === '/' ? [] : rawPattern.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const publicParts = parts.filter((seg) => !/^\([^/()]+\)$/.test(seg));
  return publicParts.length === 0 ? '/' : `/${publicParts.join('/')}`;
}

function normalizeRoutePath(rawUrl: string): { pathname: string; query: Record<string, string> } {
  const hashIdx = rawUrl.indexOf('#');
  const withoutHash = hashIdx >= 0 ? rawUrl.slice(0, hashIdx) : rawUrl;
  const qIdx = withoutHash.indexOf('?');
  const rawPath = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const rawQuery = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : '';
  const cleaned = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '') || '/';
  const pathname = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  const query: Record<string, string> = {};
  if (rawQuery) {
    for (const pair of rawQuery.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
      const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
      try {
        const key = decodeURIComponent(rawKey);
        const val = decodeURIComponent(rawVal);
        if (CONTROL_CHAR_RE.test(key) || CONTROL_CHAR_RE.test(val)) continue;
        setSafeStaticRecord(query, key, val);
      } catch {
        if (!CONTROL_CHAR_RE.test(rawKey) && !CONTROL_CHAR_RE.test(rawVal)) {
          setSafeStaticRecord(query, rawKey, rawVal);
        }
      }
    }
  }
  return { pathname, query };
}



function materializePattern(pattern: string, params: Record<string, string | undefined>): string {
  const cleanPattern = stripGroups(pattern);
  if (cleanPattern === '/') return '/';
  const parts = cleanPattern.slice(1).split('/').filter(Boolean);
  const resolved: string[] = [];

  for (const part of parts) {
    if (part.startsWith('*')) {
      const key = part.slice(1) || 'wildcard';
      const val = own.call(params, key) ? params[key] : undefined;
      if (val) {
        resolved.push(
          ...val
            .replace(/^\/+/, '')
            .split('/')
            .filter(Boolean)
            .map((s) => encodeURIComponent(s))
        );
      }
      continue;
    }
    if (part.startsWith(':') && part.endsWith('?') && part.length > 2) {
      const key = part.slice(1, -1);
      const val = own.call(params, key) ? params[key] : undefined;
      if (val !== undefined && val !== '') {
        resolved.push(encodeURIComponent(val));
      }
      continue;
    }
    if (part.startsWith(':')) {
      const key = part.slice(1);
      const val = own.call(params, key) ? params[key] : undefined;
      if (val === undefined) {
        throw new Error(`Missing static path parameter "${key}" for pattern "${pattern}"`);
      }
      resolved.push(encodeURIComponent(val));
      continue;
    }
    resolved.push(part);
  }

  return resolved.length === 0 ? '/' : `/${resolved.join('/')}`;
}

function matchStaticRoutePattern(
  rawPattern: string,
  pathname: string
): { params: Record<string, string>; score: number } | null {
  const pattern = stripGroups(rawPattern);
  const pSegs = pattern === '/' ? [] : pattern.slice(1).split('/').filter(Boolean);
  const uSegs = pathname === '/' ? [] : pathname.slice(1).split('/').filter(Boolean);

  function walk(
    pIdx: number,
    uIdx: number,
    params: Record<string, string>,
    score: number
  ): { params: Record<string, string>; score: number } | null {
    if (pIdx === pSegs.length) {
      return uIdx === uSegs.length ? { params, score: pSegs.length === 0 ? 1000 : score } : null;
    }

    const seg = pSegs[pIdx];
    if (seg.startsWith('*')) {
      const tail: string[] = [];
      for (let i = uIdx; i < uSegs.length; i++) {
        try {
          const decoded = decodeURIComponent(uSegs[i]);
          if (CONTROL_CHAR_RE.test(decoded)) return null;
          tail.push(decoded);
        } catch {
          return null;
        }
      }
      return {
        params: withSafeStaticParam(params, seg.slice(1) || 'wildcard', tail.join('/')),
        score: score + 1,
      };
    }

    if (seg.startsWith(':') && seg.endsWith('?') && seg.length > 2) {
      const name = seg.slice(1, -1);
      if (uIdx < uSegs.length) {
        try {
          const val = decodeURIComponent(uSegs[uIdx]);
          if (CONTROL_CHAR_RE.test(val)) return null;
          const consumed = walk(pIdx + 1, uIdx + 1, withSafeStaticParam(params, name, val), score + 10);
          if (consumed) return consumed;
        } catch {
          return null;
        }
      }
      return walk(pIdx + 1, uIdx, params, score + 10);
    }

    if (uIdx >= uSegs.length) return null;

    if (seg.startsWith(':')) {
      try {
        const val = decodeURIComponent(uSegs[uIdx]);
        if (CONTROL_CHAR_RE.test(val)) return null;
        return walk(pIdx + 1, uIdx + 1, withSafeStaticParam(params, seg.slice(1), val), score + 25);
      } catch {
        return null;
      }
    }

    if (seg === uSegs[uIdx]) {
      return walk(pIdx + 1, uIdx + 1, params, score + 100);
    }
    return null;
  }

  return walk(0, 0, {}, 0);
}

function hasDynamicSegments(pattern: string): boolean {
  return pattern
    .split('/')
    .some((s) => s.startsWith(':') || s.startsWith('*'));
}

async function renderStaticArtifact(
  route: StaticRouteDefinition<any>,
  routePath: string,
  params: Record<string, string>,
  query: Record<string, string> = {},
  previousCount = 0,
  nowMs = Date.now()
): Promise<StaticPageArtifact> {
  const start = performance.now();
  const mode: StaticRenderMode = route.mode ?? (route.revalidateSeconds !== undefined ? 'isr' : 'ssg');
  const data = route.loader ? await route.loader({ path: routePath, params, query }) : null;

  const renderedOutput = route.render(data, { path: routePath, params });
  let bodyHtml: string;
  if (typeof renderedOutput === 'string') {
    bodyHtml = renderedOutput;
  } else {
    const viewRes = renderViewToString(renderedOutput, {
      maxDepth: route.maxDepth,
      idPrefix: route.idPrefix,
      hydrationMarkers: route.hydrationMarkers,
    });
    bodyHtml = viewRes.html;
  }

  const title =
    typeof route.title === 'function' ? route.title(data, { path: routePath, params }) : route.title;

  let jsonData: string;
  try {
    jsonData = JSON.stringify(data ?? null) ?? 'null';
  } catch (err) {
    const msg = formatErrorMessage(err);
    throw new TypeError(`Route "${routePath}" loader returned non-serializable data: ${msg}`);
  }

  const html = renderSsrDocument({
    title,
    description: route.description ?? `Rendered by Valdevra.js ${mode.toUpperCase()} Engine`,
    lang: route.lang,
    nonce: route.nonce,
    headTags: route.headTags,
    bodyHtml,
    state: { mode, routePath, params, data },
  });

  const computedTags = Array.isArray(route.tags)
    ? route.tags
    : typeof route.tags === 'function'
    ? route.tags(data, params)
    : [];
  const rawTags = Array.isArray(computedTags) ? computedTags : [];
  const resolvedTags = Array.from(
    new Set(rawTags.map((t) => normalizeStaticTag(t)).filter(Boolean))
  );
  const etag = computeWeakEtag(html);
  const contentHash = fnvHashHex(html);
  const dataPath = routePath === '/' ? '/_valdevra/data/index.json' : `/_valdevra/data${routePath}.json`;
  const revalidateSeconds =
    route.revalidateSeconds !== undefined && Number.isFinite(route.revalidateSeconds)
      ? Math.max(0, Math.floor(route.revalidateSeconds))
      : null;
  const staleWhileRevalidateSeconds =
    route.staleWhileRevalidateSeconds !== undefined && Number.isFinite(route.staleWhileRevalidateSeconds)
      ? Math.max(0, Math.floor(route.staleWhileRevalidateSeconds))
      : revalidateSeconds !== null
      ? revalidateSeconds * 2
      : 0;
  const safeNowMs = isValidStaticTimestamp(nowMs) ? nowMs : Date.now();

  return {
    routePath,
    pattern: stripGroups(route.path),
    dataPath,
    title,
    mode,
    html,
    data,
    jsonData,
    etag,
    contentHash,
    byteSize: utf8.encode(html).byteLength,
    tags: resolvedTags,
    revalidateSeconds,
    staleWhileRevalidateSeconds,
    generatedAt: safeNowMs,
    generationCount: previousCount + 1,
    renderDurationMs: Number((performance.now() - start).toFixed(3)),
  };
}

export async function buildStaticSite(options: {
  routes: StaticRouteDefinition<any>[];
  nowMs?: number;
  now?: () => number;
}): Promise<StaticSiteBuildResult> {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('buildStaticSite options must be an object');
  }
  const start = performance.now();
  const artifacts: StaticPageArtifact[] = [];
  const artifactsByPath = new Map<string, StaticPageArtifact>();
  const manifestRoutes: StaticBuildManifestRoute[] = [];
  const rawBaseNow = options.now ? options.now() : options.nowMs;
  const baseNow =
    rawBaseNow !== undefined && isValidStaticTimestamp(rawBaseNow) ? rawBaseNow : Date.now();
  const safeRoutes = Array.isArray(options.routes) ? options.routes : [];

  for (const route of safeRoutes) {
    if (!route || typeof route !== 'object' || Array.isArray(route) || typeof route.path !== 'string') {
      continue;
    }
    const mode: StaticRenderMode = route.mode ?? (route.revalidateSeconds !== undefined ? 'isr' : 'ssg');
    if (mode === 'ssr') continue;

    const cleanPattern = stripGroups(route.path);
    const rawParamSets = route.getStaticPaths
      ? await route.getStaticPaths()
      : hasDynamicSegments(cleanPattern)
      ? []
      : [{}];
    const safeParamSets = Array.isArray(rawParamSets) ? rawParamSets : [];

    for (const rawParams of safeParamSets) {
      if (!rawParams || typeof rawParams !== 'object' || Array.isArray(rawParams)) continue;
      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawParams)) {
        if (typeof v === 'string') setSafeStaticRecord(params, k, v);
      }
      const routePath = materializePattern(cleanPattern, params);
      const artifact = await renderStaticArtifact(route, routePath, params, {}, 0, baseNow);
      artifacts.push(artifact);
      artifactsByPath.set(routePath, artifact);
      manifestRoutes.push({
        path: artifact.routePath,
        pattern: artifact.pattern,
        mode: artifact.mode,
        dataFile: artifact.dataPath,
        etag: artifact.etag,
        contentHash: artifact.contentHash,
        byteSize: artifact.byteSize,
        tags: artifact.tags,
        revalidateSeconds: artifact.revalidateSeconds,
      });
    }
  }

  const totalBytes = artifacts.reduce((acc, a) => acc + a.byteSize, 0);
  const durationMs = Number((performance.now() - start).toFixed(3));

  return {
    artifacts,
    artifactsByPath,
    manifest: {
      version: '1.0',
      generatedAt: toSafeIso(baseNow) ?? new Date().toISOString(),
      totalPages: artifacts.length,
      totalBytes,
      buildDurationMs: durationMs,
      routes: manifestRoutes,
    },
    durationMs,
  };
}

export interface CreateIsrEngineOptions {
  routes: StaticRouteDefinition<any>[];
  initialArtifacts?: StaticPageArtifact[];
  now?: () => number;
  allowAuthorizedCache?: boolean;
  maxCachedPages?: number;
  maxMemoryBytes?: number;
}

export function createIsrEngine(options: CreateIsrEngineOptions) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('createIsrEngine options must be an object');
  }
  const safeRoutes = Array.isArray(options.routes)
    ? options.routes.filter((r) => r && typeof r === 'object' && !Array.isArray(r) && typeof r.path === 'string')
    : [];
  const getNow = () => {
    const raw = options.now ? options.now() : Date.now();
    return isValidStaticTimestamp(raw) ? raw : Date.now();
  };
  const maxCachedPages =
    options.maxCachedPages === undefined
      ? null
      : normalizePositiveStaticInt(options.maxCachedPages, 256);
  const maxMemoryBytes =
    options.maxMemoryBytes === undefined
      ? null
      : normalizePositiveStaticInt(options.maxMemoryBytes, 32 * 1024 * 1024);

  const cache = new Map<string, StaticPageArtifact>();
  const inflight = new Map<string, Promise<StaticPageArtifact | null>>();
  const invalidationEpoch = new Map<string, number>();
  const pendingRevalidations = new Set<Promise<void>>();

  let totalMemoryBytes = 0;
  let evictions = 0;

  function deleteCachedPage(pathname: string): boolean {
    const existing = cache.get(pathname);
    if (!existing) return false;
    totalMemoryBytes = Math.max(0, totalMemoryBytes - existing.byteSize);
    return cache.delete(pathname);
  }

  function storeCachedPage(pathname: string, artifact: StaticPageArtifact): void {
    if (maxMemoryBytes !== null && artifact.byteSize > maxMemoryBytes) {
      deleteCachedPage(pathname);
      evictions += 1;
      return;
    }
    if (cache.has(pathname)) {
      deleteCachedPage(pathname);
    }
    while (
      (maxCachedPages !== null && cache.size >= maxCachedPages) ||
      (maxMemoryBytes !== null && cache.size > 0 && totalMemoryBytes + artifact.byteSize > maxMemoryBytes)
    ) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      deleteCachedPage(oldestKey);
      evictions += 1;
    }
    cache.set(pathname, artifact);
    totalMemoryBytes += artifact.byteSize;
  }

  if (Array.isArray(options.initialArtifacts)) {
    for (const item of options.initialArtifacts) {
      if (item && typeof item === 'object' && !Array.isArray(item) && typeof item.routePath === 'string') {
        storeCachedPage(item.routePath, item);
      }
    }
  }

  let hits = 0;
  let staleHits = 0;
  let misses = 0;
  let bypasses = 0;
  let revalidationsCompleted = 0;
  let onDemandInvalidations = 0;

  function findMatchingRoute(pathname: string): {
    route: StaticRouteDefinition<any>;
    params: Record<string, string>;
  } | null {
    let best: { route: StaticRouteDefinition<any>; params: Record<string, string>; score: number } | null = null;
    for (const candidate of safeRoutes) {
      const matched = matchStaticRoutePattern(candidate.path, pathname);
      if (matched && (!best || matched.score > best.score)) {
        best = { route: candidate, params: matched.params, score: matched.score };
      }
    }
    return best ? { route: best.route, params: best.params } : null;
  }

  async function regeneratePath(
    pathname: string,
    matched: { route: StaticRouteDefinition<any>; params: Record<string, string> },
    query: Record<string, string>,
    previousCount: number
  ): Promise<StaticPageArtifact | null> {
    const existingFlight = inflight.get(pathname);
    if (existingFlight) {
      return existingFlight;
    }

    const startEpoch = invalidationEpoch.get(pathname) ?? 0;
    let task!: Promise<StaticPageArtifact | null>;
    task = (async () => {
      try {
        const artifact = await renderStaticArtifact(
          matched.route,
          pathname,
          matched.params,
          query,
          previousCount,
          getNow()
        );
        const mode = artifact.mode;
        if (mode !== 'ssr' && (invalidationEpoch.get(pathname) ?? 0) === startEpoch) {
          storeCachedPage(pathname, artifact);
          revalidationsCompleted += 1;
        }
        return artifact;
      } finally {
        if (inflight.get(pathname) === task) {
          inflight.delete(pathname);
        }
      }
    })();

    inflight.set(pathname, task);
    return task;
  }

  async function resolve(
    requestOrPath: string | Request,
    reqOptions: { method?: string; headers?: Record<string, string>; nowMs?: number } = {}
  ): Promise<IsrResolveResult> {
    const isWebReq = typeof requestOrPath !== 'string';
    const rawUrl = isWebReq ? requestOrPath?.url : requestOrPath;
    let urlObj: URL;
    try {
      if (typeof rawUrl !== 'string') {
        throw new TypeError('Request URL must be a string');
      }
      const trimmedUrl = rawUrl.trim();
      if (
        !trimmedUrl ||
        CONTROL_CHAR_RE.test(rawUrl) ||
        trimmedUrl.startsWith('//') ||
        trimmedUrl.startsWith('/\\') ||
        trimmedUrl.startsWith('\\')
      ) {
        throw new TypeError('Protocol-relative or malformed request URL is not allowed');
      }
      const isAbsHttp = HTTP_HIER_RE.test(trimmedUrl);
      if (!isAbsHttp && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmedUrl)) {
        throw new TypeError('Unsupported or malformed request URL scheme');
      }
      urlObj = isAbsHttp ? new URL(trimmedUrl) : new URL(trimmedUrl, 'http://localhost');
      if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
        throw new TypeError('Unsupported request URL protocol');
      }
      if (urlObj.username || urlObj.password) {
        throw new TypeError('Credentialed request URLs are not allowed');
      }
    } catch {
      const badUrlHtml = renderSsrDocument({
        title: '400 — Invalid Request URL',
        bodyHtml: `<main><h1>400 Bad Request</h1><p>Invalid request URL.</p></main>`,
        state: { status: 400 },
      });
      return {
        status: 400,
        cacheStatus: 'NOT_FOUND',
        path: '/',
        html: badUrlHtml,
        tags: [],
        ageSeconds: 0,
        revalidationScheduled: false,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-valdevra-cache': 'NOT_FOUND',
        },
      };
    }
    const { pathname, query } = normalizeRoutePath(`${urlObj.pathname}${urlObj.search}`);

    const safeReqOptions =
      reqOptions && typeof reqOptions === 'object' && !Array.isArray(reqOptions) ? reqOptions : {};
    const method = (
      typeof safeReqOptions.method === 'string'
        ? safeReqOptions.method
        : isWebReq
        ? requestOrPath.method
        : 'GET'
    ).toUpperCase();
    const hdrs: Record<string, string> = {};
    if (isWebReq) {
      requestOrPath.headers.forEach((v, k) => {
        setSafeStaticRecord(hdrs, k.toLowerCase(), v);
      });
    }
    if (safeReqOptions.headers && typeof safeReqOptions.headers === 'object' && !Array.isArray(safeReqOptions.headers)) {
      for (const [k, v] of Object.entries(safeReqOptions.headers)) {
        if (typeof v === 'string') setSafeStaticRecord(hdrs, k.toLowerCase(), v);
      }
    }

    const matched = findMatchingRoute(pathname);
    if (!matched) {
      const notFoundHtml = renderSsrDocument({
        title: '404 — Page Not Found',
        bodyHtml: `<main><h1>404 Not Found</h1><p>No static or ISR route matched <code>${escapeHtml(pathname)}</code>.</p></main>`,
        state: { status: 404, path: pathname },
      });
      return {
        status: 404,
        cacheStatus: 'NOT_FOUND',
        path: pathname,
        html: notFoundHtml,
        tags: [],
        ageSeconds: 0,
        revalidationScheduled: false,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-valdevra-cache': 'NOT_FOUND',
        },
      };
    }

    const mode: StaticRenderMode =
      matched.route.mode ?? (matched.route.revalidateSeconds !== undefined ? 'isr' : 'ssg');
    const isPrivateReq =
      !options.allowAuthorizedCache && Boolean(hdrs['authorization'] || hdrs['cookie']);
    const reqCacheControl = hdrs['cache-control'];
    const reqCcHasCtrl = Boolean(reqCacheControl && CONTROL_CHAR_RE.test(reqCacheControl));
    const reqCcDirectives = reqCcHasCtrl ? null : parseCacheControlDirectives(reqCacheControl);
    const bypassCache =
      mode === 'ssr' ||
      (method !== 'GET' && method !== 'HEAD') ||
      isPrivateReq ||
      reqCcHasCtrl ||
      Boolean(reqCcDirectives && (reqCcDirectives.has('no-cache') || reqCcDirectives.has('no-store')));

    if (bypassCache) {
      bypasses += 1;
      const fresh = await renderStaticArtifact(matched.route, pathname, matched.params, query, 0, getNow());
      return {
        status: 200,
        cacheStatus: 'BYPASS',
        path: pathname,
        html: fresh.html,
        etag: fresh.etag,
        tags: [...fresh.tags],
        ageSeconds: 0,
        generatedAt: fresh.generatedAt,
        generationCount: fresh.generationCount,
        revalidationScheduled: false,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'private, no-store',
          etag: fresh.etag,
          'x-valdevra-cache': 'BYPASS',
          'x-valdevra-render-mode': mode,
          ...(fresh.tags.length > 0 ? { 'x-valdevra-tags': fresh.tags.join(',') } : {}),
        },
      };
    }

    const nowMs =
      safeReqOptions.nowMs !== undefined && isValidStaticTimestamp(safeReqOptions.nowMs)
        ? safeReqOptions.nowMs
        : getNow();
    const existing = cache.get(pathname);

    if (existing) {
      const ageSeconds = Math.max(0, (nowMs - existing.generatedAt) / 1000);
      const revalSec = existing.revalidateSeconds;
      const swrSec = existing.staleWhileRevalidateSeconds;

      const isAlwaysFreshStatic = revalSec === null;
      const isWithinFreshTtl = revalSec !== null && ageSeconds <= revalSec;

      if (isAlwaysFreshStatic || isWithinFreshTtl) {
        hits += 1;
        const headers: Record<string, string> = {
          'content-type': 'text/html; charset=utf-8',
          'cache-control':
            revalSec !== null
              ? `public, s-maxage=${revalSec}, stale-while-revalidate=${swrSec}`
              : 'public, max-age=31536000, immutable',
          etag: existing.etag,
          'x-valdevra-cache': 'HIT',
          'x-valdevra-render-mode': mode,
          ...(existing.tags.length > 0 ? { 'x-valdevra-tags': existing.tags.join(',') } : {}),
        };
        if (matchesIfNoneMatch(hdrs['if-none-match'], existing.etag)) {
          return {
            status: 304,
            cacheStatus: 'HIT',
            path: pathname,
            html: '',
            etag: existing.etag,
            tags: [...existing.tags],
            ageSeconds: Number(ageSeconds.toFixed(2)),
            generatedAt: existing.generatedAt,
            generationCount: existing.generationCount,
            revalidationScheduled: false,
            headers,
          };
        }
        return {
          status: 200,
          cacheStatus: 'HIT',
          path: pathname,
          html: existing.html,
          etag: existing.etag,
          tags: [...existing.tags],
          ageSeconds: Number(ageSeconds.toFixed(2)),
          generatedAt: existing.generatedAt,
          generationCount: existing.generationCount,
          revalidationScheduled: false,
          headers,
        };
      }

      // Stale-While-Revalidate window: serve cached immediately and trigger single-flight background regen
      if (revalSec !== null && swrSec > 0 && ageSeconds <= revalSec + swrSec) {
        staleHits += 1;
        const alreadyInFlight = inflight.has(pathname);
        const bgPromise = regeneratePath(pathname, matched, {}, existing.generationCount)
          .then(() => {})
          .catch(() => {});
        pendingRevalidations.add(bgPromise);
        void bgPromise.finally(() => pendingRevalidations.delete(bgPromise));

        return {
          status: 200,
          cacheStatus: 'STALE',
          path: pathname,
          html: existing.html,
          etag: existing.etag,
          tags: [...existing.tags],
          ageSeconds: Number(ageSeconds.toFixed(2)),
          generatedAt: existing.generatedAt,
          generationCount: existing.generationCount,
          revalidationScheduled: !alreadyInFlight,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': `public, s-maxage=${revalSec}, stale-while-revalidate=${swrSec}`,
            etag: existing.etag,
            'x-valdevra-cache': 'STALE',
            'x-valdevra-render-mode': mode,
            ...(existing.tags.length > 0 ? { 'x-valdevra-tags': existing.tags.join(',') } : {}),
          },
        };
      }
    }

    // Check fallback policy if route is dynamic SSG with fallback: false
    if (!existing && matched.route.fallback === false && hasDynamicSegments(matched.route.path)) {
      const nfHtml = renderSsrDocument({
        title: '404 — Static Path Not Prerendered',
        bodyHtml: `<main><h1>404 Not Found</h1><p>Static fallback disabled for <code>${escapeHtml(pathname)}</code>.</p></main>`,
        state: { status: 404, path: pathname },
      });
      return {
        status: 404,
        cacheStatus: 'NOT_FOUND',
        path: pathname,
        html: nfHtml,
        tags: [],
        ageSeconds: 0,
        revalidationScheduled: false,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-valdevra-cache': 'NOT_FOUND',
        },
      };
    }

    misses += 1;
    const prevCount = existing?.generationCount ?? 0;
    const regenerated = await regeneratePath(pathname, matched, {}, prevCount);
    if (!regenerated) {
      return {
        status: 500,
        cacheStatus: 'NOT_FOUND',
        path: pathname,
        html: 'Internal Regeneration Error',
        tags: [],
        ageSeconds: 0,
        revalidationScheduled: false,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      };
    }

    const cacheStatus: IsrCacheStatus = prevCount > 0 ? 'REVALIDATED' : 'MISS';
    const headers: Record<string, string> = {
      'content-type': 'text/html; charset=utf-8',
      'cache-control':
        regenerated.revalidateSeconds !== null
          ? `public, s-maxage=${regenerated.revalidateSeconds}, stale-while-revalidate=${regenerated.staleWhileRevalidateSeconds}`
          : 'public, max-age=31536000, immutable',
      etag: regenerated.etag,
      'x-valdevra-cache': cacheStatus,
      'x-valdevra-render-mode': regenerated.mode,
      ...(regenerated.tags.length > 0 ? { 'x-valdevra-tags': regenerated.tags.join(',') } : {}),
    };

    if (matchesIfNoneMatch(hdrs['if-none-match'], regenerated.etag)) {
      return {
        status: 304,
        cacheStatus,
        path: pathname,
        html: '',
        etag: regenerated.etag,
        tags: [...regenerated.tags],
        ageSeconds: 0,
        generatedAt: regenerated.generatedAt,
        generationCount: regenerated.generationCount,
        revalidationScheduled: false,
        headers,
      };
    }

    return {
      status: 200,
      cacheStatus,
      path: pathname,
      html: regenerated.html,
      etag: regenerated.etag,
      tags: [...regenerated.tags],
      ageSeconds: 0,
      generatedAt: regenerated.generatedAt,
      generationCount: regenerated.generationCount,
      revalidationScheduled: false,
      headers,
    };
  }

  function bumpInvalidationEpoch(pathname: string): void {
    invalidationEpoch.set(pathname, (invalidationEpoch.get(pathname) ?? 0) + 1);
    inflight.delete(pathname);
  }

  async function revalidatePath(
    rawPath: string,
    opts: { immediate?: boolean } = {}
  ): Promise<{ invalidated: boolean; rebuilt: boolean; path: string }> {
    if (typeof rawPath !== 'string') {
      return { invalidated: false, rebuilt: false, path: '/' };
    }
    const { pathname } = normalizeRoutePath(rawPath);
    const existed = cache.get(pathname);
    deleteCachedPage(pathname);
    bumpInvalidationEpoch(pathname);
    onDemandInvalidations += 1;

    if (opts.immediate) {
      const matched = findMatchingRoute(pathname);
      if (matched) {
        await regeneratePath(pathname, matched, {}, existed?.generationCount ?? 0);
        return { invalidated: true, rebuilt: true, path: pathname };
      }
    }
    return { invalidated: Boolean(existed), rebuilt: false, path: pathname };
  }

  async function revalidateTag(
    tag: string,
    opts: { immediate?: boolean } = {}
  ): Promise<{ tag: string; invalidatedPaths: string[]; rebuiltCount: number }> {
    const normalizedTag = normalizeStaticTag(tag);
    const targetPaths: Array<{ path: string; prevCount: number }> = [];
    for (const [p, entry] of cache.entries()) {
      if (normalizedTag && Array.isArray(entry.tags) && entry.tags.includes(normalizedTag)) {
        targetPaths.push({ path: p, prevCount: entry.generationCount });
      }
    }
    for (const item of targetPaths) {
      deleteCachedPage(item.path);
      bumpInvalidationEpoch(item.path);
    }
    // Also fence any matching tag-route (or functional-tag route whose tags depend on loader data)
    // that is currently in-flight before being cached
    for (const [inFlightPath] of inflight.entries()) {
      if (targetPaths.some((t) => t.path === inFlightPath)) continue;
      const matched = findMatchingRoute(inFlightPath);
      if (!matched) continue;
      const hasDynamicTags = typeof matched.route.tags === 'function';
      const routeTags = Array.isArray(matched.route.tags) ? matched.route.tags : [];
      if (
        hasDynamicTags ||
        (normalizedTag && routeTags.some((t) => normalizeStaticTag(t) === normalizedTag))
      ) {
        bumpInvalidationEpoch(inFlightPath);
      }
    }
    onDemandInvalidations += targetPaths.length;

    let rebuiltCount = 0;
    if (opts.immediate) {
      for (const item of targetPaths) {
        const matched = findMatchingRoute(item.path);
        if (matched) {
          await regeneratePath(item.path, matched, {}, item.prevCount);
          rebuiltCount += 1;
        }
      }
    }

    return {
      tag: normalizedTag,
      invalidatedPaths: targetPaths.map((t) => t.path),
      rebuiltCount,
    };
  }

  async function waitForPendingRevalidations(): Promise<void> {
    while (pendingRevalidations.size > 0) {
      await Promise.all([...pendingRevalidations]);
    }
  }

  function toFetchResponse(res: IsrResolveResult, options: { method?: string } = {}): Response {
    const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
    const headers = { ...res.headers };
    const isHead = typeof safeOptions.method === 'string' && safeOptions.method.toUpperCase() === 'HEAD';
    if (res.status === 101 || res.status === 204 || res.status === 205 || res.status === 304 || isHead) {
      delete headers['content-length'];
      delete headers['transfer-encoding'];
      return new Response(null, { status: res.status, headers });
    }
    return new Response(res.html, { status: res.status, headers });
  }

  function getCachedSnapshot(): Array<{
    path: string;
    mode: StaticRenderMode;
    etag: string;
    tags: string[];
    generatedAt: string;
    generationCount: number;
    ageSeconds: number;
    revalidateSeconds: number | null;
    staleWhileRevalidateSeconds: number;
    byteSize: number;
  }> {
    const nowMs = getNow();
    return Array.from(cache.values()).map((entry) => ({
      path: entry.routePath,
      mode: entry.mode,
      etag: entry.etag,
      tags: Array.isArray(entry.tags) ? [...entry.tags] : [],
      generatedAt:
        toSafeIso(entry.generatedAt) ?? toSafeIso(nowMs) ?? new Date().toISOString(),
      generationCount: entry.generationCount,
      ageSeconds: Number(Math.max(0, (nowMs - entry.generatedAt) / 1000).toFixed(2)),
      revalidateSeconds: entry.revalidateSeconds,
      staleWhileRevalidateSeconds: entry.staleWhileRevalidateSeconds,
      byteSize: entry.byteSize,
    }));
  }

  function pruneExpired(nowMs = getNow()): number {
    const safeNowMs = isValidStaticTimestamp(nowMs) ? nowMs : getNow();
    let removed = 0;
    for (const [p, entry] of Array.from(cache.entries())) {
      if (entry.revalidateSeconds === null) continue;
      const ageSec = (safeNowMs - entry.generatedAt) / 1000;
      if (ageSec > entry.revalidateSeconds + entry.staleWhileRevalidateSeconds) {
        if (deleteCachedPage(p)) removed += 1;
      }
    }
    return removed;
  }

  return {
    resolve,
    revalidatePath,
    revalidateTag,
    pruneExpired,
    waitForPendingRevalidations,
    toFetchResponse,
    getCachedSnapshot,
    getStats: (): IsrStats => ({
      cachedPages: cache.size,
      memoryBytes: totalMemoryBytes,
      evictions,
      hits,
      staleHits,
      misses,
      bypasses,
      revalidationsCompleted,
      inFlightRevalidations: inflight.size,
      onDemandInvalidations,
    }),
  };
}
