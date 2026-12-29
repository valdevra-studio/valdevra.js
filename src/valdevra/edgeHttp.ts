import {
  compress as compressMiddleware,
  timeout as timeoutMiddleware,
  type CompressOptions,
  type MiddlewareFn,
  type NamedMiddleware,
  type SupportedCompressionEncoding,
  type ValdevraRequest,
} from './middleware.ts';
import { fromBase64Url, timingSafeEqualBytes, toBase64Url } from './cryptoInternals.ts';
import { CONTROL_CHAR_GLOBAL_RE, CONTROL_CHAR_RE, escapeHtmlText, HTTP_HIER_RE, UNSAFE_KEYS as UNSAFE_OBJECT_KEYS } from './htmlInternals.ts';
import {
  appendVaryHeader,
  fnv1a,
  isContentLengthExceeded,
  MAX_SAFE_TIMER_MS,
  own,
  parseCacheControlDirectives,
  readHeaderCI,
  setSafeOwn as setSafeEdgeProperty,
  stringifyJsonStrict,
  toSafeIso,
  toSafeString,
  utf8,
  utf8Dec,
} from './runtimeInternals.ts';
import type { EndpointDefinition, EndpointUploadedFile, PageDefinition } from './ssr.ts';
import { compileAppRoutes, matchesIfNoneMatch } from './ssr.ts';
export { matchesIfNoneMatch };
import { generateOpenApiSpec } from './openapi.ts';
import { adaptSchema } from './adapters.ts';
import { ValdevraHttpError } from './telemetry.ts';
import { ValdevraValidationError } from './validator.ts';
import { validateUploadFile, type UploadValidationResult } from './security.ts';
import {
  estimateCacheEntryBytes,
  type CacheInspectEntry,
  type CacheInspectReport,
} from './store.ts';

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
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;

  const pairs = cookieHeader.split(';');
  for (const rawPair of pairs) {
    if (CONTROL_CHAR_RE.test(rawPair)) continue;
    const idx = rawPair.indexOf('=');
    if (idx <= 0) continue;
    const key = rawPair.slice(0, idx).trim();
    const val = rawPair.slice(idx + 1).trim();
    if (!key || UNSAFE_OBJECT_KEYS.has(key)) continue;
    let decoded = val;
    try {
      decoded = decodeURIComponent(val);
    } catch {
      decoded = val;
    }
    if (CONTROL_CHAR_RE.test(decoded)) continue;
    setSafeEdgeProperty(out, key, decoded);
  }
  return out;
}

function normalizePositiveEdgeInt(value: number | undefined, fallback: number, min = 1): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(min, Math.floor(fallback));
  }
  const n = Math.floor(value);
  return n >= min ? n : Math.max(min, Math.floor(fallback));
}

function normalizeNonNegativeEdgeInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(0, Math.floor(fallback));
  }
  return Math.max(0, Math.floor(value));
}

function assertCleanCookieAttr(value: string, label: string): string {
  if (CONTROL_CHAR_RE.test(value) || value.includes(';')) {
    throw new Error(`Invalid cookie ${label}: forbidden control characters or semicolon`);
  }
  return value;
}

export function serializeCookie(
  name: string,
  value: string,
  options: CookieSerializeOptions = {}
): string {
  if (typeof name !== 'string' || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
    throw new Error(`Invalid cookie name "${toSafeString(name)}"`);
  }
  if (typeof value !== 'string') {
    throw new TypeError('Cookie value must be a string');
  }
  const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const rawPath = safeOptions.path === undefined ? '/' : safeOptions.path;
  if (typeof rawPath !== 'string') {
    throw new Error('Invalid cookie Path: must be a string');
  }
  const safePath = assertCleanCookieAttr(rawPath, 'Path');
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${safePath}`);
  if (safeOptions.domain !== undefined && safeOptions.domain !== '') {
    if (typeof safeOptions.domain !== 'string') {
      throw new Error('Invalid cookie Domain: must be a string');
    }
    parts.push(`Domain=${assertCleanCookieAttr(safeOptions.domain, 'Domain')}`);
  }
  if (safeOptions.maxAge !== undefined) {
    if (typeof safeOptions.maxAge !== 'number' || !Number.isFinite(safeOptions.maxAge)) {
      throw new Error('Invalid cookie Max-Age: must be a finite number');
    }
    parts.push(`Max-Age=${Math.floor(safeOptions.maxAge)}`);
  }
  if (safeOptions.expires) {
    if (!(safeOptions.expires instanceof Date) || Number.isNaN(safeOptions.expires.getTime())) {
      throw new Error('Invalid cookie Expires date');
    }
    parts.push(`Expires=${safeOptions.expires.toUTCString()}`);
  }
  if (safeOptions.httpOnly ?? true) parts.push('HttpOnly');
  if (safeOptions.secure) parts.push('Secure');
  if (safeOptions.sameSite) {
    if (safeOptions.sameSite !== 'Strict' && safeOptions.sameSite !== 'Lax' && safeOptions.sameSite !== 'None') {
      throw new Error(`Invalid cookie SameSite value "${toSafeString(safeOptions.sameSite)}"`);
    }
    parts.push(`SameSite=${safeOptions.sameSite}`);
  }
  if (safeOptions.partitioned) parts.push('Partitioned');
  return parts.join('; ');
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = utf8.encode(secret);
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
  const sigBuf = await globalThis.crypto.subtle.sign('HMAC', key, utf8.encode(value));
  return `${value}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifySignedValue(signed: string, secret: string): Promise<string | null> {
  if (typeof signed !== 'string' || typeof secret !== 'string') return null;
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
    utf8.encode(payload)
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
  const ttlSec = normalizePositiveEdgeInt(options.ttlSec, 3600);
  const crossOrigin = options.crossOriginPreview ?? false;

  async function issueToken(claims: TClaims, nowMs = Date.now()): Promise<string> {
    const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
    const iat = Math.floor(safeNowMs / 1000);
    const envelope: SessionEnvelope<TClaims> = {
      claims,
      iat,
      exp: iat + ttlSec,
    };
    const serializedEnvelope = stringifyJsonStrict(envelope, 'Session claims serialization failed');
    const encoded = toBase64Url(utf8.encode(serializedEnvelope));
    return signValue(encoded, secret);
  }

  async function verifyToken(token: string, nowMs = Date.now()): Promise<SessionEnvelope<TClaims> | null> {
    const rawPayload = await verifySignedValue(token, secret);
    if (!rawPayload) return null;
    const bytes = fromBase64Url(rawPayload);
    if (!bytes) return null;
    try {
      const parsed = sanitizeParsedJson(
        JSON.parse(utf8Dec.decode(bytes))
      ) as SessionEnvelope<TClaims>;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        Array.isArray(parsed) ||
        typeof parsed.exp !== 'number' ||
        !Number.isFinite(parsed.exp) ||
        parsed.claims === undefined
      ) {
        return null;
      }
      const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
      const nowSec = Math.floor(safeNowMs / 1000);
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

export function cookieCsrfGuard(
  options: { customHeader?: string; trustProxy?: boolean } = {}
): NamedMiddleware {
  const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  const customHeader = (
    typeof safeOptions.customHeader === 'string' && safeOptions.customHeader.trim()
      ? safeOptions.customHeader
      : 'x-requested-with'
  ).toLowerCase();
  const trustProxy = safeOptions.trustProxy === true;

  return {
    name: 'cookieCsrfGuard',
    handler: async (ctx, next) => {
      if (safeMethods.has(ctx.req.method.toUpperCase())) {
        await next();
        return;
      }

      const headers = ctx.req.headers ?? {};
      const getHeaderCI = (name: string): string | undefined =>
        readHeaderCI(headers, name.toLowerCase());
      const origin = getHeaderCI('origin');
      const referer = getHeaderCI('referer');
      const csrfSrc = origin || referer;
      const rawHost = (trustProxy && getHeaderCI('x-forwarded-host')) || getHeaderCI('host');
      const host =
        rawHost && !CONTROL_CHAR_RE.test(rawHost)
          ? rawHost.split(',')[0]?.trim() || undefined
          : undefined;
      const customVal = getHeaderCI(customHeader);
      const hasCustomHeader =
        typeof customVal === 'string' && customVal.trim().length > 0 && !CONTROL_CHAR_RE.test(customVal);

      if (csrfSrc && host) {
        try {
          const trimmedSrc = csrfSrc.trim();
          if (CONTROL_CHAR_RE.test(csrfSrc) || !HTTP_HIER_RE.test(trimmedSrc)) {
            ctx.res.status = 403;
            ctx.res.body = { error: 'Invalid Origin header' };
            return;
          }
          const parsedSrc = new URL(trimmedSrc);
          if (
            (parsedSrc.protocol === 'http:' || parsedSrc.protocol === 'https:') &&
            !parsedSrc.username &&
            !parsedSrc.password &&
            parsedSrc.origin !== 'null' &&
            parsedSrc.host.toLowerCase() === host.toLowerCase()
          ) {
            await next();
            return;
          }
        } catch {
          ctx.res.status = 403;
          ctx.res.body = { error: 'Invalid Origin header' };
          return;
        }
      }

      if (!csrfSrc && hasCustomHeader) {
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
  const serialized =
    typeof payload === 'string'
      ? payload
      : stringifyJsonStrict(payload ?? null, 'ETag payload serialization failed');
  return `W/"${serialized.length}-${fnv1a(serialized).toString(16)}"`;
}

export interface ResponseCacheOptions {
  ttlMs?: number;
  staleWhileRevalidateMs?: number;
  maxEntries?: number;
  maxMemoryBytes?: number;
  varyHeaders?: string[];
  tags?: string[] | ((req: ValdevraRequest) => string[]);
  ignoreQuery?: boolean;
  allowCookies?: boolean;
  allowAuthorization?: boolean;
  respectCacheControl?: boolean;
  cacheControl?: string;
  keyFn?: (req: ValdevraRequest) => string;
  now?: () => number;
}

export interface ResponseCacheStats {
  entries: number;
  maxEntries: number;
  memoryBytes: number;
  maxMemoryBytes: number | null;
  hits: number;
  staleHits: number;
  misses: number;
  bypasses: number;
  evictions: number;
  tagInvalidations: number;
  revalidations: number;
  revalidationErrors: number;
  inflightRevalidations: number;
}

export interface ResponseCacheMiddleware extends NamedMiddleware {
  invalidate(key: string): boolean;
  invalidatePrefix(prefix: string): number;
  invalidateTag(tag: string): number;
  pruneExpired(nowMs?: number): number;
  clear(): void;
  waitForRevalidations(): Promise<void>;
  getStats(): ResponseCacheStats;
  inspect(limit?: number): CacheInspectReport;
}

interface CachedHttpEntry {
  cacheKey: string;
  baseKey: string;
  varyHeaders: string[];
  varyFingerprint: string;
  status: number;
  headers: Record<string, string>;
  body: unknown;
  etag: string;
  tags: string[];
  approxBytes: number;
  storedAt: number;
}

function isZeroDeltaSeconds(value: string | undefined): boolean {
  return value !== undefined && /^0+$/.test(value);
}

function normalizeRequestHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return out;
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined) setSafeEdgeProperty(out, k.toLowerCase(), toSafeString(v));
  }
  return out;
}

function computeVaryFingerprint(
  reqHeaders: Record<string, string>,
  varyHeaders: readonly string[]
): string {
  if (varyHeaders.length === 0) return '';
  const sorted = Array.from(new Set(varyHeaders.map((h) => h.trim().toLowerCase()).filter(Boolean))).sort();
  return sorted.map((h) => `${h}=${reqHeaders[h] ?? ''}`).join('&');
}

function isResponseCacheable(
  status: number,
  headers: Record<string, string>,
  respectCacheControl: boolean
): boolean {
  if (status < 200 || status >= 300 || status === 206) return false;
  if (headers['set-cookie']) return false;
  if ((headers['vary'] ?? '').split(',').some((v) => v.trim() === '*')) return false;
  if (respectCacheControl) {
    const rawCc = headers['cache-control'];
    if (rawCc && CONTROL_CHAR_RE.test(rawCc)) return false;
    const cc = parseCacheControlDirectives(rawCc);
    if (
      cc.has('no-store') ||
      cc.has('private') ||
      cc.has('no-cache') ||
      isZeroDeltaSeconds(cc.get('max-age')) ||
      isZeroDeltaSeconds(cc.get('s-maxage'))
    ) {
      return false;
    }
  }
  return true;
}

export function responseCache(options: ResponseCacheOptions = {}): ResponseCacheMiddleware {
  const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const ttlMs = normalizeNonNegativeEdgeInt(safeOptions.ttlMs, 15_000);
  const swrMs = normalizeNonNegativeEdgeInt(safeOptions.staleWhileRevalidateMs, 0);
  const maxEntries = normalizePositiveEdgeInt(safeOptions.maxEntries, 100);
  const maxMemoryBytes =
    safeOptions.maxMemoryBytes === undefined
      ? null
      : normalizePositiveEdgeInt(safeOptions.maxMemoryBytes, 16 * 1024 * 1024);
  const configuredVary = Array.isArray(safeOptions.varyHeaders)
    ? safeOptions.varyHeaders
        .filter((h): h is string => typeof h === 'string')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean)
    : [];
  const respectCacheControl = safeOptions.respectCacheControl ?? true;
  const safeCacheControl =
    typeof safeOptions.cacheControl === 'string' && !CONTROL_CHAR_RE.test(safeOptions.cacheControl)
      ? safeOptions.cacheControl
      : undefined;
  const getNow = () => {
    const raw = typeof safeOptions.now === 'function' ? safeOptions.now() : Date.now();
    return Number.isFinite(raw) ? raw : Date.now();
  };

  const store = new Map<string, CachedHttpEntry>();
  const baseVariants = new Map<string, Set<string>>();
  const tagIndex = new Map<string, Set<string>>();
  const inflight = new Map<string, Promise<void>>();
  const pendingRevalidations = new Set<Promise<void>>();
  const keyEpochs = new Map<string, number>();

  let totalBytes = 0;
  let hits = 0;
  let staleHits = 0;
  let misses = 0;
  let bypasses = 0;
  let evictions = 0;
  let tagInvalidations = 0;
  let revalidations = 0;
  let revalidationErrors = 0;

  const defaultKeyFn = (req: ValdevraRequest) => {
    const upperMethod = req.method.toUpperCase();
    const normalizedMethod = upperMethod === 'HEAD' ? 'GET' : upperMethod;
    const rawPath = req.path;
    const qIdx = rawPath.indexOf('?');
    const basePath = qIdx >= 0 ? rawPath.slice(0, qIdx) : rawPath;
    if (safeOptions.ignoreQuery) {
      return `${normalizedMethod}:${basePath}`;
    }
    const mergedQuery: Record<string, string> = {};
    if (qIdx >= 0) {
      const sp = new URLSearchParams(rawPath.slice(qIdx + 1));
      for (const [k, v] of sp.entries()) {
        if (!UNSAFE_OBJECT_KEYS.has(k)) {
          setSafeEdgeProperty(mergedQuery, k, v);
        }
      }
    }
    const reqQuery = req.query;
    if (reqQuery && typeof reqQuery === 'object' && !Array.isArray(reqQuery)) {
      for (const [k, v] of Object.entries(reqQuery)) {
        if (v !== undefined && !UNSAFE_OBJECT_KEYS.has(k)) {
          setSafeEdgeProperty(mergedQuery, k, toSafeString(v));
        }
      }
    }
    const queryKeys = Object.keys(mergedQuery).sort();
    if (queryKeys.length === 0) {
      return `${normalizedMethod}:${basePath}`;
    }
    const qs = queryKeys
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(mergedQuery[k] ?? '')}`)
      .join('&');
    return `${normalizedMethod}:${basePath}?${qs}`;
  };

  function removeEntry(cacheKey: string): boolean {
    const existing = store.get(cacheKey);
    if (!existing) return false;
    totalBytes = Math.max(0, totalBytes - existing.approxBytes);
    store.delete(cacheKey);

    const variantBucket = baseVariants.get(existing.baseKey);
    if (variantBucket) {
      variantBucket.delete(cacheKey);
      if (variantBucket.size === 0) baseVariants.delete(existing.baseKey);
    }

    for (const tag of existing.tags) {
      const bucket = tagIndex.get(tag);
      if (!bucket) continue;
      bucket.delete(cacheKey);
      if (bucket.size === 0) tagIndex.delete(tag);
    }
    keyEpochs.set(cacheKey, (keyEpochs.get(cacheKey) ?? 0) + 1);
    return true;
  }

  function pruneExpired(nowMs = getNow()): number {
    let removed = 0;
    for (const [k, entry] of Array.from(store.entries())) {
      const ageMs = nowMs - entry.storedAt;
      if (ageMs > ttlMs + swrMs) {
        if (removeEntry(k)) removed += 1;
      }
    }
    return removed;
  }

  function findMatchingEntry(
    baseKey: string,
    reqHeaders: Record<string, string>
  ): CachedHttpEntry | undefined {
    const candidates = baseVariants.get(baseKey);
    if (!candidates || candidates.size === 0) return undefined;
    for (const candidateKey of candidates) {
      const entry = store.get(candidateKey);
      if (!entry) continue;
      const incomingFingerprint = computeVaryFingerprint(reqHeaders, entry.varyHeaders);
      if (incomingFingerprint === entry.varyFingerprint) {
        return entry;
      }
    }
    return undefined;
  }

  function storeResponse(
    baseKey: string,
    req: ValdevraRequest,
    reqHeaders: Record<string, string>,
    status: number,
    resHeaders: Record<string, string>,
    body: unknown,
    nowMs: number
  ): { etag: string; stored: boolean } {
    const normalizedResHeaders = normalizeRequestHeaders(resHeaders);
    const responseVary = (normalizedResHeaders['vary'] ?? '')
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter((v) => Boolean(v) && v !== '*');
    const varyHeaders = Array.from(new Set([...configuredVary, ...responseVary])).sort();
    const varyFingerprint = computeVaryFingerprint(reqHeaders, varyHeaders);
    const fullCacheKey = varyFingerprint ? `${baseKey}::vary[${varyFingerprint}]` : baseKey;

    const etag = normalizedResHeaders['etag'] || computeWeakEtag(body);
    const computedTags =
      typeof safeOptions.tags === 'function'
        ? safeOptions.tags(req)
        : Array.isArray(safeOptions.tags)
        ? safeOptions.tags
        : [];
    const resolvedTags = Array.isArray(computedTags) ? computedTags : [];
    const tags = Array.from(
      new Set(
        resolvedTags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.replace(CONTROL_CHAR_GLOBAL_RE, '').trim())
          .filter(Boolean)
      )
    );

    const cachedHeaders: Record<string, string> = {
      ...normalizedResHeaders,
      etag,
      'cache-control': safeCacheControl ?? `public, max-age=${Math.max(0, Math.floor(ttlMs / 1000))}`,
    };
    if (varyHeaders.length > 0 && !cachedHeaders['vary']) {
      cachedHeaders['vary'] = varyHeaders.join(', ');
    }

    const approxBytes = fullCacheKey.length * 2 + estimateCacheEntryBytes(body) + 128;
    if (maxMemoryBytes !== null && approxBytes > maxMemoryBytes) {
      removeEntry(fullCacheKey);
      evictions += 1;
      return { etag, stored: false };
    }

    if (store.has(fullCacheKey)) {
      removeEntry(fullCacheKey);
    }

    if (store.size >= maxEntries || (maxMemoryBytes !== null && totalBytes + approxBytes > maxMemoryBytes)) {
      pruneExpired(nowMs);
    }

    while (
      store.size >= maxEntries ||
      (maxMemoryBytes !== null && store.size > 0 && totalBytes + approxBytes > maxMemoryBytes)
    ) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      removeEntry(oldestKey);
      evictions += 1;
    }

    const entry: CachedHttpEntry = {
      cacheKey: fullCacheKey,
      baseKey,
      varyHeaders,
      varyFingerprint,
      status,
      headers: cachedHeaders,
      body,
      etag,
      tags,
      approxBytes,
      storedAt: nowMs,
    };

    store.set(fullCacheKey, entry);
    totalBytes += approxBytes;

    let vBucket = baseVariants.get(baseKey);
    if (!vBucket) {
      vBucket = new Set();
      baseVariants.set(baseKey, vBucket);
    }
    vBucket.add(fullCacheKey);

    for (const tag of tags) {
      let tBucket = tagIndex.get(tag);
      if (!tBucket) {
        tBucket = new Set();
        tagIndex.set(tag, tBucket);
      }
      tBucket.add(fullCacheKey);
    }

    return { etag, stored: true };
  }

  return {
    name: 'responseCache',
    handler: async (ctx, next) => {
      const method = ctx.req.method.toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') {
        ctx.res.headers['x-valdevra-cache'] = 'BYPASS';
        await next();
        return;
      }

      const reqHeaders = normalizeRequestHeaders(ctx.req.headers);
      const rawReqCc = reqHeaders['cache-control'];
      const reqCcHasCtrl = Boolean(rawReqCc && CONTROL_CHAR_RE.test(rawReqCc));
      const reqCc = reqCcHasCtrl ? new Map<string, string>() : parseCacheControlDirectives(rawReqCc);
      const hasAuth = !safeOptions.allowAuthorization && Boolean(reqHeaders['authorization']);
      const hasCookie = !safeOptions.allowCookies && Boolean(reqHeaders['cookie']);
      if (hasAuth || hasCookie || (respectCacheControl && (reqCcHasCtrl || reqCc.has('no-store')))) {
        ctx.res.headers['x-valdevra-cache'] = 'BYPASS';
        await next();
        return;
      }

      const forceRevalidate =
        respectCacheControl && (reqCc.has('no-cache') || isZeroDeltaSeconds(reqCc.get('max-age')));
      const baseKey = (typeof safeOptions.keyFn === 'function' ? safeOptions.keyFn : defaultKeyFn)(ctx.req);
      const now = getNow();
      const existing = forceRevalidate ? undefined : findMatchingEntry(baseKey, reqHeaders);

      if (existing) {
        const ageMs = Math.max(0, now - existing.storedAt);
        const ageSec = Math.floor(ageMs / 1000);

        if (ageMs <= ttlMs) {
          // LRU promote
          store.delete(existing.cacheKey);
          store.set(existing.cacheKey, existing);
          hits += 1;

          ctx.res.status = existing.status;
          ctx.res.headers = {
            ...existing.headers,
            etag: existing.etag,
            age: String(ageSec),
            'cache-control':
              safeCacheControl ?? `public, max-age=${Math.max(0, Math.floor((ttlMs - ageMs) / 1000))}`,
            'x-valdevra-cache': 'HIT',
          };
          const ifNoneMatched = matchesIfNoneMatch(reqHeaders['if-none-match'], existing.etag);
          if (method === 'HEAD' || ifNoneMatched) {
            if (ifNoneMatched) {
              ctx.res.status = 304;
              delete ctx.res.headers['content-length'];
              delete ctx.res.headers['transfer-encoding'];
            }
            ctx.res.body = null;
          } else {
            ctx.res.body = existing.body;
          }
          return;
        }

        if (swrMs > 0 && ageMs <= ttlMs + swrMs) {
          store.delete(existing.cacheKey);
          store.set(existing.cacheKey, existing);
          staleHits += 1;

          const staleStatus = existing.status;
          const staleHeaders: Record<string, string> = {
            ...existing.headers,
            etag: existing.etag,
            age: String(ageSec),
            'x-valdevra-cache': 'STALE',
          };
          const staleBody = existing.body;

          // Capture a fresh downstream response in the background without racing caller ctx.res
          const bgStartEpoch = keyEpochs.get(existing.cacheKey) ?? 0;
          if (!inflight.has(existing.cacheKey)) {
            let bgTask!: Promise<void>;
            bgTask = Promise.resolve()
              .then(() => Promise.resolve())
              .then(async () => {
                const savedRes = ctx.res;
                const bgRes = { status: 200, headers: {} as Record<string, string>, body: null as unknown };
                ctx.res = bgRes;
                try {
                  await next();
                  const bgHeaders = normalizeRequestHeaders(bgRes.headers);
                  if (
                    (keyEpochs.get(existing.cacheKey) ?? 0) === bgStartEpoch &&
                    isResponseCacheable(bgRes.status, bgHeaders, respectCacheControl)
                  ) {
                    storeResponse(baseKey, ctx.req, reqHeaders, bgRes.status, bgHeaders, bgRes.body, getNow());
                  }
                  revalidations += 1;
                } catch {
                  revalidationErrors += 1;
                } finally {
                  ctx.res = savedRes;
                  if (inflight.get(existing.cacheKey) === bgTask) {
                    inflight.delete(existing.cacheKey);
                  }
                }
              });
            inflight.set(existing.cacheKey, bgTask);
            pendingRevalidations.add(bgTask);
            void bgTask.finally(() => pendingRevalidations.delete(bgTask));
          }

          ctx.res.status = staleStatus;
          ctx.res.headers = staleHeaders;
          ctx.res.body = method === 'HEAD' ? null : staleBody;
          return;
        }

        removeEntry(existing.cacheKey);
      }

      misses += 1;
      await next();

      const resHeaders = normalizeRequestHeaders(ctx.res.headers);
      if (isResponseCacheable(ctx.res.status, resHeaders, respectCacheControl)) {
        const { etag } = storeResponse(baseKey, ctx.req, reqHeaders, ctx.res.status, resHeaders, ctx.res.body, getNow());
        ctx.res.headers['etag'] = etag;
        ctx.res.headers['cache-control'] =
          safeCacheControl ?? `public, max-age=${Math.max(0, Math.floor(ttlMs / 1000))}`;
        ctx.res.headers['x-valdevra-cache'] = 'MISS';
        if (resHeaders['vary']) ctx.res.headers['vary'] = resHeaders['vary'];

        if (matchesIfNoneMatch(reqHeaders['if-none-match'], etag)) {
          ctx.res.status = 304;
          delete ctx.res.headers['content-length'];
          delete ctx.res.headers['transfer-encoding'];
          ctx.res.body = null;
        } else if (method === 'HEAD') {
          ctx.res.body = null;
        }
      } else {
        bypasses += 1;
        ctx.res.headers['x-valdevra-cache'] = 'BYPASS';
      }
    },
    invalidate(key: string): boolean {
      if (typeof key !== 'string') return false;
      let removed = false;
      if (removeEntry(key)) removed = true;
      const variants = baseVariants.get(key);
      if (variants) {
        for (const vk of Array.from(variants)) {
          if (removeEntry(vk)) removed = true;
        }
      }
      return removed;
    },
    invalidatePrefix(prefix: string): number {
      if (typeof prefix !== 'string') return 0;
      let count = 0;
      for (const entry of Array.from(store.values())) {
        if (entry.baseKey.startsWith(prefix) || entry.cacheKey.startsWith(prefix)) {
          if (removeEntry(entry.cacheKey)) count += 1;
        }
      }
      return count;
    },
    invalidateTag(tag: string): number {
      if (typeof tag !== 'string') return 0;
      const bucket = tagIndex.get(tag);
      if (!bucket) return 0;
      const keys = Array.from(bucket);
      let count = 0;
      for (const k of keys) {
        if (removeEntry(k)) count += 1;
      }
      tagInvalidations += count;
      return count;
    },
    pruneExpired,
    clear(): void {
      for (const k of store.keys()) {
        keyEpochs.set(k, (keyEpochs.get(k) ?? 0) + 1);
      }
      store.clear();
      baseVariants.clear();
      tagIndex.clear();
      inflight.clear();
      totalBytes = 0;
    },
    async waitForRevalidations(): Promise<void> {
      while (pendingRevalidations.size > 0) {
        await Promise.all([...pendingRevalidations]);
      }
    },
    getStats(): ResponseCacheStats {
      return {
        entries: store.size,
        maxEntries,
        memoryBytes: totalBytes,
        maxMemoryBytes,
        hits,
        staleHits,
        misses,
        bypasses,
        evictions,
        tagInvalidations,
        revalidations,
        revalidationErrors,
        inflightRevalidations: inflight.size,
      };
    },
    inspect(limit = 50): CacheInspectReport {
      const safeLimit = normalizePositiveEdgeInt(limit, 50);
      const now = getNow();
      const entriesList: CacheInspectEntry[] = [];
      for (const entry of store.values()) {
        if (entriesList.length >= safeLimit) break;
        const ageMs = Math.max(0, now - entry.storedAt);
        const expMs = entry.storedAt + ttlMs;
        entriesList.push({
          key: entry.cacheKey,
          namespace: 'http',
          tags: [...entry.tags],
          approxBytes: entry.approxBytes,
          ageMs,
          expiresAt: toSafeIso(expMs) ?? new Date(now).toISOString(),
          stale: ageMs > ttlMs,
        });
      }
      const topTags = Array.from(tagIndex.entries())
        .map(([tag, setBucket]) => ({ tag, count: setBucket.size }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
      return {
        kind: 'response',
        stats: this.getStats() as unknown as Record<string, unknown>,
        namespaces: { http: store.size },
        topTags,
        entries: entriesList,
      };
    },
  };
}

export interface StaticAssetCachePolicyOptions {
  immutableMaxAgeSec?: number;
  mutableMaxAgeSec?: number;
  sMaxAgeSec?: number;
  staleWhileRevalidateSec?: number;
  isImmutable?: boolean;
  lastModified?: Date | string;
}

export interface StaticAssetCachePolicy {
  immutable: boolean;
  cacheControl: string;
  vary: string;
  etag: string;
  lastModified?: string;
}

export function isImmutableAssetPath(assetPath: string): boolean {
  if (typeof assetPath !== 'string') return false;
  const clean = assetPath.split('?')[0].toLowerCase();
  const base = clean.slice(clean.lastIndexOf('/') + 1);
  if (
    base.endsWith('.html') ||
    base === 'manifest.json' ||
    base === 'asset-manifest.json' ||
    base === 'sw.js' ||
    base === 'service-worker.js' ||
    base === 'robots.txt' ||
    base === 'sitemap.xml'
  ) {
    return false;
  }
  return /[.-][0-9a-z_-]{6,32}\.(?:m?js|css|woff2?|ttf|otf|svg|png|jpe?g|webp|avif|wasm)$/i.test(
    base
  );
}

export function resolveStaticAssetCachePolicy(
  assetPath: string,
  contentOrEtagInput: string | Uint8Array,
  options: StaticAssetCachePolicyOptions = {}
): StaticAssetCachePolicy {
  const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const immutable = safeOptions.isImmutable ?? isImmutableAssetPath(assetPath);
  const immutableMaxAgeSec = normalizePositiveEdgeInt(safeOptions.immutableMaxAgeSec, 31_536_000, 60);
  const mutableMaxAgeSec = normalizeNonNegativeEdgeInt(safeOptions.mutableMaxAgeSec, 0);

  let cacheControl: string;
  if (immutable) {
    cacheControl = `public, max-age=${immutableMaxAgeSec}, immutable`;
  } else {
    const parts = [`public`, `max-age=${mutableMaxAgeSec}`];
    if (mutableMaxAgeSec === 0) parts.push('must-revalidate');
    if (safeOptions.sMaxAgeSec !== undefined && Number.isFinite(safeOptions.sMaxAgeSec) && safeOptions.sMaxAgeSec > 0) {
      parts.push(`s-maxage=${Math.floor(safeOptions.sMaxAgeSec)}`);
    }
    if (
      safeOptions.staleWhileRevalidateSec !== undefined &&
      Number.isFinite(safeOptions.staleWhileRevalidateSec) &&
      safeOptions.staleWhileRevalidateSec > 0
    ) {
      parts.push(`stale-while-revalidate=${Math.floor(safeOptions.staleWhileRevalidateSec)}`);
    }
    cacheControl = parts.join(', ');
  }

  let etag: string;
  if (typeof contentOrEtagInput === 'string') {
    etag = contentOrEtagInput.startsWith('W/"') || contentOrEtagInput.startsWith('"')
      ? contentOrEtagInput
      : computeWeakEtag(contentOrEtagInput);
  } else {
    etag = `W/"${contentOrEtagInput.byteLength}-${fnv1a(contentOrEtagInput).toString(16)}"`;
  }

  const lastModified =
    safeOptions.lastModified instanceof Date
      ? !Number.isNaN(safeOptions.lastModified.getTime())
        ? safeOptions.lastModified.toUTCString()
        : undefined
      : typeof safeOptions.lastModified === 'string' && !CONTROL_CHAR_RE.test(safeOptions.lastModified)
      ? safeOptions.lastModified
      : undefined;

  return {
    immutable,
    cacheControl,
    vary: 'Accept-Encoding',
    etag,
    ...(lastModified ? { lastModified } : {}),
  };
}

export function createStaticAssetResponse(
  request: Request,
  assetPath: string,
  body: string | Uint8Array,
  options: StaticAssetCachePolicyOptions & { contentType?: string } = {}
): Response {
  const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const contentType =
    safeOptions.contentType === undefined ? 'application/octet-stream' : safeOptions.contentType;
  if (typeof contentType !== 'string' || CONTROL_CHAR_RE.test(contentType)) {
    throw new Error('Invalid static asset content-type header value');
  }
  const policy = resolveStaticAssetCachePolicy(assetPath, body, safeOptions);
  const headers = new Headers();
  headers.set('content-type', contentType);
  headers.set('cache-control', policy.cacheControl);
  headers.set('etag', policy.etag);
  headers.set('vary', policy.vary);
  headers.set('x-content-type-options', 'nosniff');
  if (policy.lastModified) {
    headers.set('last-modified', policy.lastModified);
  }

  const method = request.method.toUpperCase();
  const ifNoneMatch = request.headers.get('if-none-match');
  if ((method === 'GET' || method === 'HEAD') && matchesIfNoneMatch(ifNoneMatch, policy.etag)) {
    return new Response(null, { status: 304, headers });
  }

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  const payload: BodyInit =
    typeof body === 'string'
      ? body
      : body.buffer instanceof ArrayBuffer
      ? (body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer)
      : new Uint8Array(body).buffer;

  return new Response(payload, { status: 200, headers });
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
        const decodedParts: string[] = [];
        for (const s of uSegs.slice(i)) {
          const decoded = decodeURIComponent(s);
          if (CONTROL_CHAR_RE.test(decoded)) return null;
          decodedParts.push(decoded);
        }
        setSafeEdgeProperty(params, restName, decodedParts.join('/'));
      } catch {
        return null;
      }
      return params;
    }
    if (seg.startsWith(':')) {
      const paramName = seg.slice(1);
      try {
        const decoded = decodeURIComponent(uSegs[i]);
        if (CONTROL_CHAR_RE.test(decoded)) return null;
        setSafeEdgeProperty(params, paramName, decoded);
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

export interface ParsedUploadedFile extends EndpointUploadedFile {
  validation: UploadValidationResult;
}

export interface ParseRequestBodyOptions {
  maxBodyBytes?: number;
  maxFields?: number;
  maxFiles?: number;
  maxFileBytes?: number;
  validateUploads?: boolean;
  allowedUploadMimes?: string[];
}

export type ParsedRequestBodyKind =
  | 'empty'
  | 'json'
  | 'urlencoded'
  | 'multipart'
  | 'text'
  | 'binary';

export interface ParsedRequestBodyResult {
  kind: ParsedRequestBodyKind;
  contentType: string;
  body: unknown;
  fields: Record<string, unknown>;
  files: ParsedUploadedFile[];
  byteLength: number;
}



function sanitizeParsedJson<T = unknown>(
  value: T,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): T {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 32) {
    throw new ValdevraHttpError(400, 'JSON payload exceeds maximum nesting depth', {
      code: 'INVALID_JSON',
      expose: true,
    });
  }
  const obj = value as object;
  if (seen.has(obj)) {
    throw new ValdevraHttpError(400, 'Circular reference detected in JSON payload', {
      code: 'INVALID_JSON',
      expose: true,
    });
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeParsedJson(item, depth + 1, seen)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
      setSafeEdgeProperty(clean, k, sanitizeParsedJson(v, depth + 1, seen));
    }
    return clean as T;
  } finally {
    seen.delete(obj);
  }
}

function appendFieldValue(target: Record<string, unknown>, key: string, value: unknown): void {
  if (UNSAFE_OBJECT_KEYS.has(key)) return;
  if (own.call(target, key)) {
    const existing = target[key];
    if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      setSafeEdgeProperty(target, key, [existing, value]);
    }
  } else {
    setSafeEdgeProperty(target, key, value);
  }
}

async function readRequestBytesBounded(
  body: ReadableStream<Uint8Array>,
  maxBodyBytes: number
): Promise<{ bytes: Uint8Array; buffer: ArrayBuffer }> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBodyBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ValdevraHttpError(413, 'Payload Too Large', {
          code: 'PAYLOAD_TOO_LARGE',
          expose: true,
          details: { maxBodyBytes, byteLength: total },
        });
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Reader already released/cancelled
    }
  }
  const buffer = new ArrayBuffer(total);
  const merged = new Uint8Array(buffer);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes: merged, buffer };
}

export async function parseRequestBody(
  request: Request,
  options: ParseRequestBodyOptions = {}
): Promise<ParsedRequestBodyResult> {
  const maxBodyBytes = normalizePositiveEdgeInt(options.maxBodyBytes, 1_048_576);
  const maxFields = normalizePositiveEdgeInt(options.maxFields, 200);
  const maxFiles = normalizeNonNegativeEdgeInt(options.maxFiles, 20);
  const maxFileBytes = normalizePositiveEdgeInt(options.maxFileBytes, maxBodyBytes);
  const validateUploads = options.validateUploads ?? true;

  const rawContentType = request.headers.get('content-type') ?? '';
  const contentType = rawContentType.split(';')[0].trim().toLowerCase();

  const declaredLenRaw = request.headers.get('content-length');
  if (isContentLengthExceeded(declaredLenRaw, maxBodyBytes)) {
    const rawTrimmed = declaredLenRaw?.trim() ?? '';
    const rawNum = Number(rawTrimmed);
    throw new ValdevraHttpError(413, 'Payload Too Large', {
      code: 'PAYLOAD_TOO_LARGE',
      expose: true,
      details: { maxBodyBytes, declaredBytes: Number.isSafeInteger(rawNum) ? rawNum : rawTrimmed },
    });
  }

  if (request.body === null) {
    return {
      kind: 'empty',
      contentType,
      body: undefined,
      fields: {},
      files: [],
      byteLength: 0,
    };
  }

  const { bytes: rawBytes, buffer: rawBuffer } = await readRequestBytesBounded(
    request.body,
    maxBodyBytes
  );

  if (rawBytes.byteLength === 0) {
    return {
      kind: 'empty',
      contentType,
      body: undefined,
      fields: {},
      files: [],
      byteLength: 0,
    };
  }

  if (contentType === 'multipart/form-data') {
    let formData: FormData;
    try {
      formData = await new Response(rawBuffer, { headers: request.headers }).formData();
    } catch {
      throw new ValdevraHttpError(400, 'Invalid multipart/form-data request body', {
        code: 'INVALID_MULTIPART',
        expose: true,
      });
    }

    const fields: Record<string, unknown> = {};
    const files: ParsedUploadedFile[] = [];
    let fieldCount = 0;

    for (const [key, value] of formData.entries()) {
      if (typeof value === 'string') {
        fieldCount += 1;
        if (fieldCount > maxFields) {
          throw new ValdevraHttpError(413, `Multipart field limit exceeded (max ${maxFields})`, {
            code: 'TOO_MANY_FIELDS',
            expose: true,
          });
        }
        appendFieldValue(fields, key, value);
        continue;
      }

      if (files.length >= maxFiles) {
        throw new ValdevraHttpError(413, `Uploaded file count limit exceeded (max ${maxFiles})`, {
          code: 'TOO_MANY_FILES',
          expose: true,
        });
      }

      const fileBytes = new Uint8Array(await value.arrayBuffer());
      if (fileBytes.byteLength > maxFileBytes) {
        throw new ValdevraHttpError(413, 'Uploaded file exceeds maxFileBytes', {
          code: 'UPLOAD_TOO_LARGE',
          expose: true,
          details: { field: key, maxFileBytes, byteLength: fileBytes.byteLength },
        });
      }

      const rawName =
        typeof (value as { name?: unknown }).name === 'string' &&
        (value as { name: string }).name.trim().length > 0
          ? (value as { name: string }).name
          : 'upload.bin';
      const declaredMime = value.type ? value.type : undefined;
      const validation = validateUploadFile({
        filename: rawName,
        bytes: fileBytes,
        declaredMime,
        maxBytes: maxFileBytes,
        allowedMimes: options.allowedUploadMimes,
      });

      if (validateUploads && !validation.valid) {
        throw new ValdevraHttpError(400, validation.errors[0] ?? 'Invalid uploaded file', {
          code: 'INVALID_UPLOAD',
          expose: true,
          details: {
            field: key,
            filename: validation.sanitizedFilename,
            errors: validation.errors,
          },
        });
      }

      const lastModified =
        typeof (value as { lastModified?: unknown }).lastModified === 'number'
          ? (value as { lastModified: number }).lastModified
          : Date.now();
      const effectiveMime =
        validation.detectedMime ?? validation.declaredMime ?? 'application/octet-stream';

      const fileRecord: ParsedUploadedFile = {
        fieldName: key,
        name: validation.sanitizedFilename,
        originalName: rawName,
        sanitizedName: validation.sanitizedFilename,
        size: fileBytes.byteLength,
        type: effectiveMime,
        lastModified,
        detectedMime: validation.detectedMime,
        bytes: fileBytes,
        validation,
      };
      files.push(fileRecord);
      appendFieldValue(fields, key, {
        name: fileRecord.name,
        originalName: fileRecord.originalName,
        size: fileRecord.size,
        type: fileRecord.type,
        lastModified: fileRecord.lastModified,
      });
    }

    return {
      kind: 'multipart',
      contentType,
      body: fields,
      fields,
      files,
      byteLength: rawBytes.byteLength,
    };
  }

  if (contentType === 'application/x-www-form-urlencoded') {
    const text = utf8Dec.decode(rawBytes);
    const params = new URLSearchParams(text);
    const fields: Record<string, unknown> = {};
    let count = 0;
    for (const [key, val] of params.entries()) {
      count += 1;
      if (count > maxFields) {
        throw new ValdevraHttpError(413, `Form field limit exceeded (max ${maxFields})`, {
          code: 'TOO_MANY_FIELDS',
          expose: true,
        });
      }
      appendFieldValue(fields, key, val);
    }
    return {
      kind: 'urlencoded',
      contentType,
      body: fields,
      fields,
      files: [],
      byteLength: rawBytes.byteLength,
    };
  }

  if (
    !contentType ||
    contentType === 'application/json' ||
    contentType.endsWith('+json')
  ) {
    const text = utf8Dec.decode(rawBytes);
    if (!text.trim()) {
      return {
        kind: 'empty',
        contentType: contentType || 'application/json',
        body: undefined,
        fields: {},
        files: [],
        byteLength: rawBytes.byteLength,
      };
    }
    try {
      const parsed = sanitizeParsedJson(JSON.parse(text));
      return {
        kind: 'json',
        contentType: contentType || 'application/json',
        body: parsed,
        fields: {},
        files: [],
        byteLength: rawBytes.byteLength,
      };
    } catch (err) {
      if (err instanceof ValdevraHttpError) throw err;
      throw new ValdevraHttpError(400, 'Invalid JSON request body', {
        code: 'INVALID_JSON',
        expose: true,
      });
    }
  }

  if (contentType.startsWith('text/')) {
    const text = utf8Dec.decode(rawBytes);
    return {
      kind: 'text',
      contentType,
      body: text,
      fields: {},
      files: [],
      byteLength: rawBytes.byteLength,
    };
  }

  return {
    kind: 'binary',
    contentType,
    body: rawBytes,
    fields: {},
    files: [],
    byteLength: rawBytes.byteLength,
  };
}

interface QualityRange {
  token: string;
  q: number;
  order: number;
  paramCount: number;
}

function parseQualityHeader(header: string): QualityRange[] {
  const ranges: QualityRange[] = [];
  const items = header.split(',');
  for (let idx = 0; idx < items.length; idx++) {
    const raw = items[idx].trim();
    if (!raw) continue;
    const segments = raw.split(';');
    const token = segments[0].trim().toLowerCase();
    if (!token) continue;
    let q = 1;
    let paramCount = 0;
    for (let j = 1; j < segments.length; j++) {
      const trimmedSeg = segments[j].trim();
      const qMatch = /^q\s*=(.*)$/i.exec(trimmedSeg);
      if (qMatch) {
        const rawQ = qMatch[1].trim();
        if (!/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(rawQ)) {
          q = 0;
          break;
        }
        const parsed = Number(rawQ);
        q = Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 0;
      } else {
        const eq = trimmedSeg.indexOf('=');
        if (eq > 0) {
          paramCount += 1;
        }
      }
    }
    ranges.push({ token, q, order: idx, paramCount });
  }
  return ranges;
}

export function negotiateAccept<T extends string>(
  acceptHeader: string | null | undefined,
  supportedTypes: readonly T[]
): T | null {
  if (!Array.isArray(supportedTypes) || supportedTypes.length === 0) return null;
  if (typeof acceptHeader !== 'string' || !acceptHeader.trim()) return supportedTypes[0];
  if (CONTROL_CHAR_RE.test(acceptHeader)) return null;

  const ranges = parseQualityHeader(acceptHeader);
  if (ranges.length === 0) return supportedTypes[0];

  let bestMatch: T | null = null;
  let bestQ = 0;
  let bestSpecificity = -1;
  let bestClientOrder = Number.MAX_SAFE_INTEGER;

  for (const candidate of supportedTypes) {
    const norm = candidate.split(';')[0].trim().toLowerCase();
    const slashIdx = norm.indexOf('/');
    const candType = slashIdx > 0 ? norm.slice(0, slashIdx) : norm;

    let matchedSpec = -1;
    let matchedQ = 0;
    let matchedOrder = Number.MAX_SAFE_INTEGER;

    for (const r of ranges) {
      let spec = -1;
      if (r.token === norm) {
        spec = 300 + r.paramCount;
      } else if (r.token === `${candType}/*`) {
        spec = 200 + r.paramCount;
      } else if (r.token === '*/*') {
        spec = 100 + r.paramCount;
      }
      if (spec < 0) continue;
      if (spec > matchedSpec || (spec === matchedSpec && r.q > matchedQ)) {
        matchedSpec = spec;
        matchedQ = r.q;
        matchedOrder = r.order;
      }
    }

    if (matchedSpec < 0 || matchedQ <= 0) continue;

    if (
      matchedQ > bestQ ||
      (matchedQ === bestQ && matchedSpec > bestSpecificity) ||
      (matchedQ === bestQ && matchedSpec === bestSpecificity && matchedOrder < bestClientOrder)
    ) {
      bestMatch = candidate;
      bestQ = matchedQ;
      bestSpecificity = matchedSpec;
      bestClientOrder = matchedOrder;
    }
  }

  return bestMatch;
}

export function negotiateEncoding(
  acceptEncodingHeader: string | null | undefined,
  supportedEncodings: readonly SupportedCompressionEncoding[] = ['gzip', 'deflate']
): SupportedCompressionEncoding | null {
  if (
    !Array.isArray(supportedEncodings) ||
    typeof acceptEncodingHeader !== 'string' ||
    CONTROL_CHAR_RE.test(acceptEncodingHeader) ||
    !acceptEncodingHeader.trim() ||
    supportedEncodings.length === 0
  ) {
    return null;
  }
  const ranges = parseQualityHeader(acceptEncodingHeader);
  const exactMap = new Map<string, number>();
  let wildcardQ: number | undefined;
  for (const r of ranges) {
    if (r.token === '*') {
      wildcardQ = r.q;
    } else {
      exactMap.set(r.token, r.q);
    }
  }

  let bestEnc: SupportedCompressionEncoding | null = null;
  let bestQ = 0;
  for (const enc of supportedEncodings) {
    const normEnc = enc.toLowerCase();
    const q = exactMap.has(normEnc) ? exactMap.get(normEnc)! : (wildcardQ ?? 0);
    if (q > 0 && q > bestQ) {
      bestQ = q;
      bestEnc = enc;
    }
  }
  return bestEnc;
}

export function negotiateLanguage<T extends string>(
  acceptLanguageHeader: string | null | undefined,
  supportedLocales: readonly T[]
): T | null {
  if (!Array.isArray(supportedLocales) || supportedLocales.length === 0) return null;
  if (typeof acceptLanguageHeader !== 'string' || !acceptLanguageHeader.trim()) return supportedLocales[0];
  if (CONTROL_CHAR_RE.test(acceptLanguageHeader)) return null;

  const ranges = parseQualityHeader(acceptLanguageHeader);
  if (ranges.length === 0) return supportedLocales[0];

  let bestLocale: T | null = null;
  let bestQ = 0;
  let bestSpecificity = -1;

  for (const locale of supportedLocales) {
    const norm = locale.trim().toLowerCase();
    const base = norm.split('-')[0];
    let matchedSpec = -1;
    let matchedQ = 0;

    for (const r of ranges) {
      const rBase = r.token.split('-')[0];
      let spec = -1;
      if (r.token === norm) spec = 3;
      else if (r.token === base || rBase === norm || rBase === base) spec = 2;
      else if (r.token === '*') spec = 1;
      if (spec < 0) continue;
      if (spec > matchedSpec || (spec === matchedSpec && r.q > matchedQ)) {
        matchedSpec = spec;
        matchedQ = r.q;
      }
    }

    if (matchedSpec >= 0 && matchedQ > 0) {
      if (matchedQ > bestQ || (matchedQ === bestQ && matchedSpec > bestSpecificity)) {
        bestLocale = locale;
        bestQ = matchedQ;
        bestSpecificity = matchedSpec;
      }
    }
  }

  return bestLocale;
}

export interface NegotiateResponseOptions {
  supported?: readonly ('application/json' | 'text/html' | 'text/plain')[];
  status?: number;
  strict?: boolean;
  headers?: Record<string, string>;
  htmlRenderer?: (data: unknown) => string;
  textRenderer?: (data: unknown) => string;
}

export function negotiateResponse(
  request: Request,
  data: unknown,
  options: NegotiateResponseOptions = {}
): Response {
  const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const supported = Array.isArray(safeOptions.supported)
    ? safeOptions.supported
    : (['application/json', 'text/html', 'text/plain'] as const);
  const status = safeOptions.status ?? 200;
  const matched = negotiateAccept(request.headers.get('accept'), supported);
  const headers: Record<string, string> =
    safeOptions.headers && typeof safeOptions.headers === 'object' && !Array.isArray(safeOptions.headers)
      ? { ...safeOptions.headers }
      : {};
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === 'content-type') {
      delete headers[k];
    }
  }
  const varyKey = Object.keys(headers).find((k) => k.toLowerCase() === 'vary');
  if (varyKey) {
    headers[varyKey] = appendVaryHeader(headers[varyKey], 'Accept');
  } else {
    headers['vary'] = 'Accept';
  }

  if (!matched && safeOptions.strict) {
    headers['content-type'] = 'application/json; charset=utf-8';
    return new Response(
      JSON.stringify({ error: 'Not Acceptable', supported }),
      { status: 406, headers }
    );
  }

  const isNullBody =
    request.method.toUpperCase() === 'HEAD' ||
    status === 101 ||
    status === 204 ||
    status === 205 ||
    status === 304;
  if (isNullBody) {
    for (const k of Object.keys(headers)) {
      const lk = k.toLowerCase();
      if (lk === 'content-length' || lk === 'transfer-encoding') {
        delete headers[k];
      }
    }
    if (status === 101 || status === 204 || status === 205 || status === 304) {
      return new Response(null, { status, headers });
    }
  }

  const chosen = matched ?? supported[0] ?? 'application/json';
  const makeSerializationError = (): Response => {
    const errHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      const lk = k.toLowerCase();
      if (lk === 'content-length' || lk === 'transfer-encoding' || lk === 'content-encoding' || lk === 'etag') continue;
      setSafeEdgeProperty(errHeaders, k, v);
    }
    errHeaders['content-type'] = 'application/json; charset=utf-8';
    return new Response(
      isNullBody ? null : JSON.stringify({ error: 'Response serialization failed' }),
      { status: 500, headers: errHeaders }
    );
  };
  if (chosen === 'text/html') {
    headers['content-type'] = 'text/html; charset=utf-8';
    let html = '';
    if (!isNullBody) {
      if (safeOptions.htmlRenderer) {
        html = safeOptions.htmlRenderer(data);
      } else if (typeof data === 'string') {
        html = data;
      } else {
        let json: string;
        try {
          json = JSON.stringify(data ?? null, null, 2);
        } catch {
          return makeSerializationError();
        }
        html = `<pre>${escapeHtmlText(json)}</pre>`;
      }
    }
    return new Response(isNullBody ? null : html, { status, headers });
  }
  if (chosen === 'text/plain') {
    headers['content-type'] = 'text/plain; charset=utf-8';
    let text = '';
    if (!isNullBody) {
      if (safeOptions.textRenderer) {
        text = safeOptions.textRenderer(data);
      } else if (typeof data === 'string') {
        text = data;
      } else {
        try {
          text = JSON.stringify(data ?? null);
        } catch {
          return makeSerializationError();
        }
      }
    }
    return new Response(isNullBody ? null : text, { status, headers });
  }

  headers['content-type'] = 'application/json; charset=utf-8';
  let jsonBody: string | null = null;
  if (!isNullBody) {
    try {
      jsonBody = JSON.stringify(data ?? null);
    } catch {
      return makeSerializationError();
    }
  }
  return new Response(jsonBody, { status, headers });
}

export async function compressWebResponse(
  request: Request,
  response: Response,
  options: CompressOptions = {}
): Promise<Response> {
  const thresholdBytes = normalizeNonNegativeEdgeInt(options.thresholdBytes, 1024);
  const encodings = options.encodings?.length ? options.encodings : (['gzip', 'deflate'] as const);

  const headers = new Headers(response.headers);
  headers.set('vary', appendVaryHeader(headers.get('vary') ?? undefined, 'Accept-Encoding'));

  const method = request.method.toUpperCase();
  if (
    typeof CompressionStream !== 'function' ||
    method === 'HEAD' ||
    response.status === 101 ||
    response.status === 204 ||
    response.status === 205 ||
    response.status === 304 ||
    response.status < 200 ||
    !response.body ||
    headers.has('content-encoding')
  ) {
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const rawReqCc = request.headers.get('cache-control') ?? undefined;
  const rawResCc = headers.get('cache-control') ?? undefined;
  const reqCcCtrl = Boolean(rawReqCc && CONTROL_CHAR_RE.test(rawReqCc));
  const resCcCtrl = Boolean(rawResCc && CONTROL_CHAR_RE.test(rawResCc));
  const reqCc = reqCcCtrl ? null : parseCacheControlDirectives(rawReqCc);
  const resCc = resCcCtrl ? null : parseCacheControlDirectives(rawResCc);
  const contentType = (headers.get('content-type') ?? '').toLowerCase();
  if (
    reqCcCtrl ||
    resCcCtrl ||
    reqCc?.has('no-transform') ||
    resCc?.has('no-transform') ||
    contentType.includes('text/event-stream')
  ) {
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const encoding = negotiateEncoding(request.headers.get('accept-encoding'), encodings);
  if (!encoding) {
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const lenHeader = headers.get('content-length');
  if (lenHeader !== null) {
    const knownLen = Number(lenHeader);
    if (Number.isFinite(knownLen) && knownLen < thresholdBytes) {
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
  }

  const rawBytes = new Uint8Array(await response.arrayBuffer());
  if (rawBytes.byteLength < thresholdBytes) {
    return new Response(rawBytes, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const stream = new Blob([rawBytes]).stream().pipeThrough(new CompressionStream(encoding));
  headers.set('content-encoding', encoding);
  headers.delete('content-length');
  return new Response(stream, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export interface FetchHandlerOptions {
  title?: string;
  version?: string;
  pages?: PageDefinition<any>[];
  isr?: IsrEngineAdapter;
  endpoints?: EndpointDefinition<any, any, any, any>[];
  middlewares?: Array<NamedMiddleware | MiddlewareFn>;
  openApiPath?: string | false;
  maxBodyBytes?: number;
  maxUploadFiles?: number;
  maxUploadFields?: number;
  maxFileBytes?: number;
  allowedUploadMimes?: string[];
  validateUploads?: boolean;
  compress?: boolean | CompressOptions;
  timeoutMs?: number;
  exposeErrors?: boolean;
  verifyAuth?: (token: string) => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
}

export function createFetchHandler(options: FetchHandlerOptions) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('createFetchHandler options must be an object');
  }
  const pages = Array.isArray(options.pages) ? options.pages : [];
  const endpoints = Array.isArray(options.endpoints)
    ? options.endpoints.filter(
        (e) =>
          e &&
          typeof e === 'object' &&
          !Array.isArray(e) &&
          typeof e.path === 'string' &&
          typeof e.method === 'string'
      )
    : [];
  const openApiPath = options.openApiPath === undefined ? '/api/openapi.json' : options.openApiPath;
  const maxBodyBytes = normalizePositiveEdgeInt(options.maxBodyBytes, 1_048_576);
  const exposeErrors = options.exposeErrors ?? false;
  const compiler = compileAppRoutes(pages, endpoints);

  const builtInMiddlewares: Array<NamedMiddleware | MiddlewareFn> = [];
  if (options.timeoutMs !== undefined) {
    builtInMiddlewares.push(timeoutMiddleware(options.timeoutMs));
  }
  if (options.compress) {
    builtInMiddlewares.push(
      compressMiddleware(
        typeof options.compress === 'object' && !Array.isArray(options.compress) ? options.compress : {}
      )
    );
  }
  const customMiddlewares = Array.isArray(options.middlewares) ? options.middlewares : [];
  const effectiveMiddlewares = [...builtInMiddlewares, ...customMiddlewares];

  return async function handleFetch(request: Request): Promise<Response> {
    let url: URL;
    try {
      url = new URL(request.url, 'http://localhost');
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid request URL' }), {
        status: 400,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'x-content-type-options': 'nosniff',
        },
      });
    }
    const upperMethod = request.method.toUpperCase();
    const isHead = upperMethod === 'HEAD';
    const method = (isHead ? 'GET' : upperMethod) as ValdevraRequest['method'];

    const reqHeaders: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      setSafeEdgeProperty(reqHeaders, key.toLowerCase(), value);
    });

    const baseHeaders: Record<string, string> = {
      'x-powered-by': 'Valdevra.js Edge',
      'x-content-type-options': 'nosniff',
    };

    const runMiddlewares = async (
      reqObj: ValdevraRequest,
      terminal: (resState: { status: number; headers: Record<string, string>; body: unknown }) => Promise<void>
    ): Promise<{ status: number; headers: Record<string, string>; body: unknown }> => {
      const ctx = {
        req: reqObj,
        res: { status: 200, headers: { ...baseHeaders }, body: null as unknown },
        state: {} as Record<string, unknown>,
      };

      const dispatch = async (idx: number): Promise<void> => {
        if (idx >= effectiveMiddlewares.length) {
          await terminal(ctx.res);
          return;
        }
        const entry = effectiveMiddlewares[idx];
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
            ...((err.expose || exposeErrors) && err.details !== undefined
              ? { details: err.details }
              : {}),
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
      method: isHead ? 'HEAD' : method,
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
      return toWebResponse(resState, isHead);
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
          const bearerMatch = !CONTROL_CHAR_RE.test(auth) ? /^Bearer\s+(.*)$/i.exec(auth) : null;
          const token = bearerMatch ? bearerMatch[1].trim() : '';
          if (!token) {
            res.status = 401;
            res.body = { error: 'Missing Bearer authorization token' };
            return;
          }
          const claims = await options.verifyAuth(token);
          if (!claims) {
            res.status = 403;
            res.body = { error: 'Invalid or expired token' };
            return;
          }
          verifiedUser = claims;
        }

        let body: unknown = undefined;
        let files: ParsedUploadedFile[] = [];
        if (method !== 'GET' && method !== 'DELETE' && request.body !== null) {
          const parsedBody = await parseRequestBody(request, {
            maxBodyBytes,
            maxFields: options.maxUploadFields,
            maxFiles: options.maxUploadFiles,
            maxFileBytes: options.maxFileBytes,
            allowedUploadMimes: options.allowedUploadMimes,
            validateUploads: options.validateUploads,
          });
          body = parsedBody.body;
          files = parsedBody.files;
          rawReq.body = body;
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

        let query: Record<string, unknown> = {};
        url.searchParams.forEach((v, k) => {
          setSafeEdgeProperty(query, k, v);
        });
        if (ep.querySchema) {
          const parsedQuery = await adaptSchema(ep.querySchema).safeParseAsync(query);
          if (!parsedQuery.success) {
            res.status = 400;
            res.body = { error: 'Query validation failed', issues: parsedQuery.errors };
            return;
          }
          query = parsedQuery.data as Record<string, unknown>;
        }

        let validatedHeaders: Record<string, unknown> = reqHeaders;
        if (ep.headersSchema) {
          const parsedHeaders = await adaptSchema(ep.headersSchema).safeParseAsync(reqHeaders);
          if (!parsedHeaders.success) {
            res.status = 400;
            res.body = { error: 'Header validation failed', issues: parsedHeaders.errors };
            return;
          }
          validatedHeaders = parsedHeaders.data as Record<string, unknown>;
        }

        if (!ep.handler) {
          res.status = 501;
          res.body = { error: `Endpoint ${ep.id} has no handler configured` };
          return;
        }

        const result = await ep.handler({
          params,
          query: query as Record<string, string>,
          body,
          files,
          headers: validatedHeaders as Record<string, string>,
          ...(verifiedUser ? { user: verifiedUser } : {}),
        });
        res.status = ep.statusCode ?? (method === 'POST' ? 201 : 200);
        res.headers['content-type'] = 'application/json; charset=utf-8';
        res.body = result;
      });

      return toWebResponse(resState, isHead);
    }

    // Check SSG / ISR engine before SSR pages for GET / HEAD
    if ((upperMethod === 'GET' || upperMethod === 'HEAD') && options.isr) {
      let isrOut: Awaited<ReturnType<IsrEngineAdapter['resolve']>>;
      try {
        isrOut = await options.isr.resolve(request);
      } catch (err) {
        return new Response(
          isHead
            ? null
            : JSON.stringify({
                error: exposeErrors && err instanceof Error ? err.message : 'Internal Server Error',
              }),
          {
            status: 500,
            headers: { ...baseHeaders, 'content-type': 'application/json; charset=utf-8' },
          }
        );
      }
      if (isrOut.status !== 404) {
        const resState = await runMiddlewares(rawReq, async (res) => {
          res.status = isrOut.status;
          res.headers = { ...res.headers, ...isrOut.headers };
          res.body = upperMethod === 'HEAD' ? '' : isrOut.html;
        });
        return toWebResponse(resState, isHead);
      }
    }

    // Match SSR pages for GET / HEAD
    if (method === 'GET' && pages.length > 0) {
      const resState = await runMiddlewares(rawReq, async (res) => {
        const ssr = await compiler.renderPage(`${url.pathname}${url.search}`);
        res.status = ssr.status;
        res.headers = { ...res.headers, ...ssr.headers };
        res.body = ssr.html;
      });
      return toWebResponse(resState, isHead);
    }

    if (upperMethod === 'OPTIONS' && effectiveMiddlewares.length > 0) {
      const resState = await runMiddlewares(rawReq, async (res) => {
        res.status = 404;
        res.body = { error: 'Route not found', path: url.pathname };
      });
      return toWebResponse(resState, isHead);
    }

    return new Response(
      isHead ? null : JSON.stringify({ error: 'Route not found', path: url.pathname }),
      {
        status: 404,
        headers: { ...baseHeaders, 'content-type': 'application/json; charset=utf-8' },
      }
    );
  };
}

function toWebResponse(
  resState: {
    status: number;
    headers: Record<string, string>;
    body: unknown;
  },
  isHead = false
): Response {
  const headers = { ...resState.headers };
  if (
    resState.status === 101 ||
    resState.status === 204 ||
    resState.status === 205 ||
    resState.status === 304
  ) {
    delete headers['content-length'];
    delete headers['transfer-encoding'];
    return new Response(null, { status: resState.status, headers });
  }
  if (resState.body instanceof Uint8Array) {
    if (!headers['content-type']) headers['content-type'] = 'application/octet-stream';
    const bytes = new Uint8Array(resState.body.byteLength);
    bytes.set(resState.body);
    return new Response(isHead ? null : bytes, { status: resState.status, headers });
  }
  if (typeof resState.body === 'string') {
    if (!headers['content-type']) headers['content-type'] = 'text/html; charset=utf-8';
    return new Response(isHead ? null : resState.body, { status: resState.status, headers });
  }
  if (!headers['content-type']) headers['content-type'] = 'application/json; charset=utf-8';
  let serialized: string;
  try {
    serialized = JSON.stringify(resState.body ?? null);
  } catch {
    for (const k of Object.keys(headers)) {
      const lk = k.toLowerCase();
      if (lk === 'content-length' || lk === 'transfer-encoding' || lk === 'content-encoding' || lk === 'etag') {
        delete headers[k];
      }
    }
    headers['content-type'] = 'application/json; charset=utf-8';
    return new Response(
      isHead ? null : JSON.stringify({ error: 'Response serialization failed' }),
      { status: 500, headers }
    );
  }
  return new Response(isHead ? null : serialized, {
    status: resState.status,
    headers,
  });
}

export interface GracefulShutdownServerLike {
  close(callback: (err?: Error) => void): void;
  closeIdleConnections?: () => void;
  closeAllConnections?: () => void;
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
  const safeOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  let shuttingDown = false;
  const timeoutMs = Math.min(MAX_SAFE_TIMER_MS, normalizePositiveEdgeInt(safeOptions.timeoutMs, 5000));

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
    safeOptions.onLog?.(`Graceful shutdown initiated (${signalName})`);

    if (safeOptions.wsServer) {
      for (const client of safeOptions.wsServer.clients) {
        try {
          client.close(1001, 'Server shutting down');
        } catch {
          // Ignore already-closed sockets
        }
      }
      await new Promise<void>((resolve) => {
        try {
          safeOptions.wsServer!.close(() => resolve());
        } catch {
          resolve();
        }
      });
    }

    if (Array.isArray(safeOptions.hooks) && safeOptions.hooks.length > 0) {
      for (const hook of safeOptions.hooks) {
        if (typeof hook !== 'function') continue;
        try {
          await hook();
        } catch {
          // Isolate teardown hook failures so remaining resources and HTTP server still close
        }
      }
    }

    await new Promise<void>((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        try {
          server.closeAllConnections?.();
        } catch {
          // Ignore unsupported runtime socket cleanup
        }
        done();
      }, timeoutMs);
      try {
        server.close(() => {
          done();
        });
      } catch {
        done();
      }
      try {
        server.closeIdleConnections?.();
      } catch {
        // Ignore unsupported runtime socket cleanup
      }
    });

    safeOptions.onLog?.('Graceful shutdown completed');
    if (safeOptions.exitProcess && typeof nodeProcess?.exit === 'function') {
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
