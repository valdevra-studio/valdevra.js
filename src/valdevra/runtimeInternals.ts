/**
 * Internal shared object, header, timer, numeric, and hash helpers for Valdevra core modules.
 * Kept separate from `htmlInternals.ts` so `@valdevra/core/view` stays minimal, and kept out
 * of public package barrels.
 */

import { CONTROL_CHAR_GLOBAL_RE, CONTROL_CHAR_RE, UNSAFE_KEYS } from './htmlInternals.ts';

export const utf8 = new TextEncoder();
export const utf8Dec = new TextDecoder();
export const own = Object.prototype.hasOwnProperty;
export const toSafeIso = (ms: number | null): string | null =>
  ms !== null && Number.isFinite(ms) && Math.abs(ms) <= 8_640_000_000_000_000
    ? new Date(ms).toISOString()
    : null;

export function safeDecodeUriSegment(raw: string): string | null {
  try {
    const d = decodeURIComponent(raw);
    return CONTROL_CHAR_RE.test(d) ? null : d;
  } catch {
    return null;
  }
}

export const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function isIsoExpired(expiresAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const expMs = Date.parse(expiresAt);
  return !Number.isFinite(expMs) || nowMs >= expMs;
}

export function setOwn(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

export function setSafeOwn(target: object, key: string, value: unknown): void {
  if (!key || UNSAFE_KEYS.has(key)) return;
  setOwn(target, key, value);
}

export function readHeaderCI<T = string>(
  headers: Record<string, T | undefined> | undefined,
  lowerName: string
): T | undefined {
  if (!headers) return undefined;
  if (own.call(headers, lowerName)) return headers[lowerName];
  const key = Object.keys(headers).find((h) => h.toLowerCase() === lowerName);
  return key ? headers[key] : undefined;
}

export function appendVaryHeader(existing: string | undefined, value: string): string {
  if (!existing || !existing.trim()) return value;
  const parts = existing
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.includes('*')) return '*';
  if (parts.some((p) => p.toLowerCase() === value.toLowerCase())) {
    return parts.join(', ');
  }
  return [...parts, value].join(', ');
}

export function parseCacheControlDirectives(header: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!header) return out;
  let i = 0;
  const len = header.length;
  while (i < len) {
    while (i < len && (header[i] === ' ' || header[i] === '\t' || header[i] === ',')) i += 1;
    if (i >= len) break;
    let rawName = '';
    while (i < len && header[i] !== '=' && header[i] !== ',') {
      rawName += header[i++];
    }
    const name = rawName.trim().toLowerCase();
    let value = '';
    if (i < len && header[i] === '=') {
      i += 1;
      while (i < len && (header[i] === ' ' || header[i] === '\t')) i += 1;
      if (i < len && header[i] === '"') {
        i += 1;
        while (i < len && header[i] !== '"') {
          if (header[i] === '\\' && i + 1 < len) {
            i += 1;
          }
          value += header[i++];
        }
        if (i < len && header[i] === '"') i += 1;
        while (i < len && header[i] !== ',') i += 1;
      } else {
        let rawVal = '';
        while (i < len && header[i] !== ',') rawVal += header[i++];
        value = rawVal.trim();
      }
    }
    if (i < len && header[i] === ',') i += 1;
    if (name && !out.has(name)) {
      out.set(name, value);
    }
  }
  return out;
}

export const MAX_SAFE_TIMER_MS = 2_147_483_647;

export function sanitizeFiniteInt(value: unknown, fallback: number, min = 0, max = Infinity): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.floor(value)))
    : fallback;
}

export function sanitizeFiniteNumber(value: unknown, fallback: number, min = 0, max = Infinity): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

export function sanitizeSafeTimeoutMs(value: unknown, fallback: number, min = 10): number {
  return Math.min(MAX_SAFE_TIMER_MS, sanitizeFiniteInt(value, fallback, min));
}

export function isContentLengthExceeded(
  rawHeader: string | null | undefined,
  maxBytes: number
): boolean {
  const raw = rawHeader?.trim();
  if (!raw || !/^\d+$/.test(raw)) return false;
  const declared = Number(raw);
  return !Number.isSafeInteger(declared) || declared > maxBytes;
}

export function fnv1a(input: string | Uint8Array): number {
  let hash = 0x811c9dc5;
  const isStr = typeof input === 'string';
  for (let i = 0; i < input.length; i++) {
    hash ^= isStr ? input.charCodeAt(i) : input[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function fnv1aHex(input: string | Uint8Array): string {
  return fnv1a(input).toString(16).padStart(8, '0');
}

export const B64_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function encodeBytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const t = (a << 16) | (b << 8) | c;
    out += B64_ALPHA[(t >> 18) & 63] + B64_ALPHA[(t >> 12) & 63];
    out += i + 1 < bytes.length ? B64_ALPHA[(t >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_ALPHA[t & 63] : '=';
  }
  return out;
}

export const encodeBytesToBase64Url = (bytes: Uint8Array): string =>
  encodeBytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function sanitizeShallowRecord(raw: unknown): Record<string, unknown> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!UNSAFE_KEYS.has(k)) setOwn(out, k, v);
  }
  return out;
}

export function sanitizeJsonTree<T>(value: T, depth = 0): T {
  if (depth > 32) throw new RangeError('JSON max depth');
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonTree(item, depth + 1)) as unknown as T;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (!UNSAFE_KEYS.has(k)) setOwn(clean, k, sanitizeJsonTree(v, depth + 1));
  }
  return clean as T;
}

export function toSafeString(value: unknown, fallback = ''): string {
  try {
    return String(value);
  } catch {
    return fallback;
  }
}

export function stripControlChars(value: unknown): string {
  return toSafeString(value).replace(CONTROL_CHAR_GLOBAL_RE, '');
}

export function formatErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : toSafeString(error, 'Unknown error');
}

export function stringifyJsonStrict(
  value: unknown,
  label: string,
  makeError: (msg: string) => Error = (msg) => new TypeError(msg)
): string {
  try {
    const out = JSON.stringify(value);
    if (typeof out === 'string') return out;
  } catch (err) {
    throw makeError(`${label}: ${formatErrorMessage(err)}`);
  }
  throw makeError(`${label}: non-JSON value`);
}

export function bindAbortSignal(signal: unknown, onAbort: () => void): (() => void) | undefined {
  if (!signal || typeof signal !== 'object') return undefined;
  const sig = signal as AbortSignal;
  if (sig.aborted) {
    onAbort();
    return undefined;
  }
  if (typeof sig.addEventListener !== 'function') return undefined;
  sig.addEventListener('abort', onAbort, { once: true });
  return () => sig.removeEventListener?.('abort', onAbort);
}
