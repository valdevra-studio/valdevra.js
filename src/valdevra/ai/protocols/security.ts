import {
  CONTROL_CHAR_GLOBAL_RE,
  CONTROL_CHAR_RE,
  HTTP_HEADER_TOKEN_RE,
  UNSAFE_KEYS as DANGEROUS_KEYS,
} from '../../htmlInternals.ts';
import {
  isContentLengthExceeded,
  isPlainObject,
  sanitizeSafeTimeoutMs,
  setOwn,
  toSafeString,
  utf8,
  utf8Dec,
} from '../../runtimeInternals.ts';
import { ValdevraAiError } from '../types.ts';

export interface ProtocolUrlValidationOptions {
  allowPrivateNetwork?: boolean;
  allowedHosts?: readonly string[];
  requireHttps?: boolean;
}

const PRIVATE_HOSTNAME_EXACT = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function hexGroupsToIpv4(highHex: string, lowHex: string): string | null {
  if (!/^[0-9a-f]{1,4}$/.test(highHex) || !/^[0-9a-f]{1,4}$/.test(lowHex)) {
    return null;
  }
  const hi = Number.parseInt(highHex, 16);
  const lo = Number.parseInt(lowHex, 16);
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function isPrivateIpv6(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (/^fe[89ab][0-9a-f]:/.test(normalized)) return true;
  if (/^ff[0-9a-f]{2}:/.test(normalized)) return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  const embeddedPrefixes = ['::ffff:', '64:ff9b::', '::'];
  for (const prefix of embeddedPrefixes) {
    if (!normalized.startsWith(prefix)) continue;
    const suffix = normalized.slice(prefix.length);
    if (!suffix || suffix === '1') continue;
    if (isPrivateIpv4(suffix)) return true;
    const hexPair = suffix.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexPair) {
      const mapped = hexGroupsToIpv4(hexPair[1], hexPair[2]);
      if (mapped && isPrivateIpv4(mapped)) return true;
    }
  }
  return false;
}

function sanitizeProtocolErrorText(value: unknown): string {
  return toSafeString(value).replace(CONTROL_CHAR_GLOBAL_RE, '');
}

/**
 * Validates outbound protocol URLs against scheme and SSRF rules.
 */
export function validateProtocolUrl(
  rawUrl: string,
  options: ProtocolUrlValidationOptions = {}
): URL {
  const safeOptions = isPlainObject(options) ? options : {};
  if (typeof rawUrl !== 'string' || CONTROL_CHAR_RE.test(rawUrl)) {
    throw new ValdevraAiError('INVALID_CONFIG', `Invalid protocol URL: "${sanitizeProtocolErrorText(rawUrl)}"`);
  }
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValdevraAiError('INVALID_CONFIG', `Invalid protocol URL: "${sanitizeProtocolErrorText(rawUrl)}"`);
  }
  if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !/^https?:\/\//i.test(trimmed)) {
    throw new ValdevraAiError('INVALID_CONFIG', `Invalid protocol URL: "${sanitizeProtocolErrorText(rawUrl)}"`);
  }

  if (parsed.username || parsed.password) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'Embedded URL credentials are not permitted; pass auth via headers'
    );
  }

  const protocol = parsed.protocol.toLowerCase();
  if (safeOptions.requireHttps) {
    if (protocol !== 'https:') {
      throw new ValdevraAiError(
        'TOOL_PERMISSION_DENIED',
        `Protocol URL must use https: scheme (received "${protocol}")`
      );
    }
  } else if (protocol !== 'http:' && protocol !== 'https:') {
    throw new ValdevraAiError(
      'TOOL_PERMISSION_DENIED',
      `Unsupported protocol scheme "${protocol}"; only http: and https: are allowed`
    );
  }

  const hostname = parsed.hostname.toLowerCase();
  const normalizedHostname = hostname.replace(/\.+$/, '');
  if (!normalizedHostname) {
    throw new ValdevraAiError('INVALID_CONFIG', 'Protocol URL missing hostname');
  }

  if (safeOptions.allowedHosts !== undefined) {
    if (!Array.isArray(safeOptions.allowedHosts)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'allowedHosts must be an array of hostnames');
    }
    if (safeOptions.allowedHosts.length > 0) {
      const allowed = new Set(
        safeOptions.allowedHosts.map((h) => {
          if (typeof h !== 'string' || CONTROL_CHAR_RE.test(h)) {
            throw new ValdevraAiError('INVALID_CONFIG', 'Invalid control characters in allowedHosts entry');
          }
          return h.trim().toLowerCase().replace(/\.+$/, '');
        })
      );
      const normalizedHostWithPort = parsed.port
        ? `${normalizedHostname}:${parsed.port}`
        : normalizedHostname;
      if (!allowed.has(normalizedHostname) && !allowed.has(normalizedHostWithPort)) {
        throw new ValdevraAiError(
          'TOOL_PERMISSION_DENIED',
          `Host "${hostname}" is not in the configured allowedHosts list`
        );
      }
    }
  }

  if (!safeOptions.allowPrivateNetwork) {
    if (
      PRIVATE_HOSTNAME_EXACT.has(normalizedHostname) ||
      normalizedHostname.endsWith('.localhost') ||
      normalizedHostname.endsWith('.local') ||
      isPrivateIpv4(normalizedHostname) ||
      isPrivateIpv6(normalizedHostname)
    ) {
      throw new ValdevraAiError(
        'TOOL_PERMISSION_DENIED',
        `Blocked private or loopback protocol host "${hostname}" (enable allowPrivateNetwork explicitly if intended)`
      );
    }
  }

  return parsed;
}

const RESTRICTED_HEADER_NAMES = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
  'upgrade',
]);

const DEFAULT_SENSITIVE_REDIRECT_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
  'api-key',
  'mcp-session-id',
]);

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

export function sanitizeProtocolHeaders(
  headers: Record<string, string> | undefined,
  options: { allowRestricted?: boolean } = {}
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isPlainObject(headers)) return out;
  const safeOptions = isPlainObject(options) ? options : {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    if (typeof rawVal !== 'string' && typeof rawVal !== 'number' && typeof rawVal !== 'boolean') {
      continue;
    }
    const valueStr = String(rawVal);
    if (CONTROL_CHAR_RE.test(rawKey) || CONTROL_CHAR_RE.test(valueStr)) {
      throw new ValdevraAiError(
        'TOOL_VALIDATION_ERROR',
        `Invalid control characters in header "${sanitizeProtocolErrorText(rawKey).trim()}"`
      );
    }
    const key = rawKey.trim();
    if (!key || DANGEROUS_KEYS.has(key.toLowerCase())) continue;
    if (!HTTP_HEADER_TOKEN_RE.test(key)) {
      throw new ValdevraAiError(
        'TOOL_VALIDATION_ERROR',
        `Invalid HTTP header name "${key}"`
      );
    }
    if (!safeOptions.allowRestricted && RESTRICTED_HEADER_NAMES.has(key.toLowerCase())) {
      continue;
    }
    setOwn(out, key, valueStr);
  }
  return out;
}

export interface ProtocolRedirectFetchOptions extends ProtocolUrlValidationOptions {
  maxRedirects?: number;
  sameOriginOnly?: boolean;
  sensitiveHeaders?: readonly string[];
}

/**
 * Executes an outbound protocol fetch with manual redirect handling so every
 * redirect hop is re-validated against SSRF/origin rules and sensitive auth
 * headers are stripped before crossing origins.
 */
export async function fetchProtocolWithRedirects(
  fetchFn: typeof fetch,
  initialUrl: string,
  init: RequestInit & { headers?: Record<string, string> },
  options: ProtocolRedirectFetchOptions = {}
): Promise<Response> {
  if (typeof fetchFn !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'fetchFn must be a function');
  }
  const safeInit = isPlainObject(init) ? init : {};
  const safeOptions = isPlainObject(options) ? options : {};
  const initialValidated = validateProtocolUrl(initialUrl, safeOptions);
  const rawMax = safeOptions.maxRedirects;
  const maxRedirects =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(0, Math.min(10, Math.floor(rawMax)))
      : 3;

  const sensitive = new Set(DEFAULT_SENSITIVE_REDIRECT_HEADERS);
  if (Array.isArray(safeOptions.sensitiveHeaders)) {
    for (const h of safeOptions.sensitiveHeaders) {
      if (typeof h === 'string') {
        const clean = h.trim().toLowerCase();
        if (clean) sensitive.add(clean);
      }
    }
  }

  let currentUrl = initialValidated;
  let method =
    typeof safeInit.method === 'string' && safeInit.method.trim()
      ? safeInit.method.trim().toUpperCase()
      : 'GET';
  let body = safeInit.body as RequestInit['body'];
  let headers: Record<string, string> = {};
  if (isPlainObject(safeInit.headers)) {
    for (const [k, v] of Object.entries(safeInit.headers)) {
      if (
        DANGEROUS_KEYS.has(k.toLowerCase()) ||
        CONTROL_CHAR_RE.test(k) ||
        !HTTP_HEADER_TOKEN_RE.test(k) ||
        typeof v !== 'string' ||
        CONTROL_CHAR_RE.test(v)
      ) {
        continue;
      }
      setOwn(headers, k, v);
    }
  }

  for (let hop = 0; ; hop++) {
    const res = await fetchFn(currentUrl.toString(), {
      ...(safeInit as RequestInit),
      method,
      headers,
      ...(body !== undefined ? { body } : {}),
      redirect: 'manual',
    });

    if (!REDIRECT_STATUS_CODES.has(res.status)) {
      return res;
    }

    const location = typeof res.headers?.get === 'function' ? res.headers.get('location') : null;
    try {
      await res.body?.cancel();
    } catch {
      // Best-effort cancellation of redirect body
    }

    if (hop >= maxRedirects) {
      throw new ValdevraAiError(
        'TOOL_EXECUTION_ERROR',
        `Protocol redirect limit exceeded (${maxRedirects})`
      );
    }
    if (typeof location !== 'string' || !location.trim()) {
      throw new ValdevraAiError(
        'TOOL_EXECUTION_ERROR',
        `Protocol redirect (${res.status}) missing Location header`
      );
    }
    if (CONTROL_CHAR_RE.test(location)) {
      throw new ValdevraAiError(
        'TOOL_PERMISSION_DENIED',
        'Protocol redirect Location header contains control characters'
      );
    }

    let resolved: URL;
    try {
      resolved = new URL(location, currentUrl);
    } catch {
      throw new ValdevraAiError(
        'TOOL_EXECUTION_ERROR',
        `Protocol redirect (${res.status}) contained invalid Location URL`
      );
    }
    const nextUrl = validateProtocolUrl(resolved.toString(), safeOptions);
    if (safeOptions.sameOriginOnly && nextUrl.origin !== initialValidated.origin) {
      throw new ValdevraAiError(
        'TOOL_PERMISSION_DENIED',
        `Protocol redirect escaped allowed origin "${initialValidated.origin}"`
      );
    }

    const crossOrigin = nextUrl.origin !== currentUrl.origin;
    const dropBody =
      res.status === 303 ||
      ((res.status === 301 || res.status === 302) && method !== 'GET' && method !== 'HEAD');

    const nextHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      const lower = k.toLowerCase();
      if (crossOrigin && sensitive.has(lower)) continue;
      if (dropBody && (lower === 'content-type' || lower === 'content-length')) continue;
      setOwn(nextHeaders, k, v);
    }

    if (dropBody) {
      method = 'GET';
      body = undefined;
    }
    headers = nextHeaders;
    currentUrl = nextUrl;
  }
}

export function sanitizeJsonValue<T = unknown>(
  value: T,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): T {
  if (depth > 32) {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', 'Maximum JSON nesting depth exceeded');
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const obj = value as object;
  if (seen.has(obj)) {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', 'Circular reference detected in JSON value');
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeJsonValue(item, depth + 1, seen)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      setOwn(clean, key, sanitizeJsonValue(val, depth + 1, seen));
    }
    return clean as T;
  } finally {
    seen.delete(obj);
  }
}

export class ProtocolBodyLimitError extends ValdevraAiError {
  readonly maxBytes: number;

  constructor(message: string, maxBytes: number) {
    super('TOOL_EXECUTION_ERROR', message);
    this.name = 'ProtocolBodyLimitError';
    this.maxBytes = maxBytes;
  }
}

export async function readBoundedText(
  source: Pick<Response, 'headers' | 'body' | 'text'>,
  maxBytes = 2_097_152,
  label = 'Protocol response'
): Promise<string> {
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new ValdevraAiError('INVALID_CONFIG', `${label} maxBytes must be a positive finite number`);
  }
  if (!source || typeof source !== 'object' || typeof source.headers?.get !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', `${label} must provide a readable response with headers`);
  }
  const rawContentLength = source.headers.get('content-length');
  if (isContentLengthExceeded(rawContentLength, maxBytes)) {
    try {
      await source.body?.cancel();
    } catch {
      // Best-effort cancellation
    }
    throw new ProtocolBodyLimitError(
      `${label} size ${rawContentLength?.trim()} exceeds maxBytes (${maxBytes})`,
      maxBytes
    );
  }
  if (source.body && typeof source.body.getReader === 'function') {
    const reader = source.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // Best-effort cancellation
          }
          throw new ProtocolBodyLimitError(
            `${label} body exceeds maxBytes (${maxBytes})`,
            maxBytes
          );
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return utf8Dec.decode(merged);
  }
  const text = await source.text();
  if (utf8.encode(text).length > maxBytes) {
    throw new ProtocolBodyLimitError(
      `${label} body exceeds maxBytes (${maxBytes})`,
      maxBytes
    );
  }
  return text;
}

export function combineAbortSignals(
  external?: AbortSignal,
  timeoutMs?: number
): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const safeExternal =
    external && typeof external === 'object' && 'aborted' in external ? external : undefined;
  const onExternal = () => controller.abort(safeExternal?.reason);
  if (safeExternal) {
    if (safeExternal.aborted) {
      controller.abort(safeExternal.reason);
    } else if (typeof safeExternal.addEventListener === 'function') {
      safeExternal.addEventListener('abort', onExternal, { once: true });
    }
  }
  if (!controller.signal.aborted && timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    const safeTimeoutMs = sanitizeSafeTimeoutMs(timeoutMs, 1, 1);
    timer = setTimeout(() => {
      controller.abort(new ValdevraAiError('TIMEOUT', `Protocol request timed out after ${safeTimeoutMs}ms`));
    }, safeTimeoutMs);
  }

  return {
    signal: controller.signal,
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      if (safeExternal && typeof safeExternal.removeEventListener === 'function') {
        safeExternal.removeEventListener('abort', onExternal);
      }
    },
  };
}

/**
 * Extracts non-empty string permissions from an Array or Set while rejecting
 * strings (which JS iterates character-by-character, e.g. `'*'`) and non-collections.
 */
export function extractProtocolPermissions(value: unknown): string[] {
  if (!Array.isArray(value) && !(value instanceof Set)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0) {
      out.push(item);
    }
  }
  return out;
}

