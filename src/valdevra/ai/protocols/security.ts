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

function isPrivateIpv6(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fe80:')) return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (isPrivateIpv4(mapped)) return true;
  }
  return false;
}

/**
 * Validates outbound protocol URLs against scheme and SSRF rules.
 */
export function validateProtocolUrl(
  rawUrl: string,
  options: ProtocolUrlValidationOptions = {}
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ValdevraAiError('INVALID_CONFIG', `Invalid protocol URL: "${rawUrl}"`);
  }

  if (parsed.username || parsed.password) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'Embedded URL credentials are not permitted; pass auth via headers'
    );
  }

  const protocol = parsed.protocol.toLowerCase();
  if (options.requireHttps) {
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
  if (!hostname) {
    throw new ValdevraAiError('INVALID_CONFIG', 'Protocol URL missing hostname');
  }

  if (options.allowedHosts && options.allowedHosts.length > 0) {
    const allowed = new Set(options.allowedHosts.map((h) => h.toLowerCase()));
    if (!allowed.has(hostname) && !allowed.has(parsed.host.toLowerCase())) {
      throw new ValdevraAiError(
        'TOOL_PERMISSION_DENIED',
        `Host "${hostname}" is not in the configured allowedHosts list`
      );
    }
  }

  if (!options.allowPrivateNetwork) {
    if (
      PRIVATE_HOSTNAME_EXACT.has(hostname) ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      isPrivateIpv4(hostname) ||
      isPrivateIpv6(hostname)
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

export function sanitizeProtocolHeaders(
  headers: Record<string, string> | undefined,
  options: { allowRestricted?: boolean } = {}
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = rawKey.trim();
    if (!key) continue;
    if (/[\r\n]/.test(key) || /[\r\n]/.test(String(rawVal))) {
      throw new ValdevraAiError(
        'TOOL_VALIDATION_ERROR',
        `Invalid CR/LF characters in header "${key}"`
      );
    }
    if (!options.allowRestricted && RESTRICTED_HEADER_NAMES.has(key.toLowerCase())) {
      continue;
    }
    out[key] = String(rawVal);
  }
  return out;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeJsonValue<T = unknown>(value: T, depth = 0): T {
  if (depth > 32) {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', 'Maximum JSON nesting depth exceeded');
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonValue(item, depth + 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    clean[key] = sanitizeJsonValue(val, depth + 1);
  }
  return clean as T;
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
  const contentLength = Number(source.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    try {
      await source.body?.cancel();
    } catch {
      // Best-effort cancellation
    }
    throw new ProtocolBodyLimitError(
      `${label} size ${contentLength} exceeds maxBytes (${maxBytes})`,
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
    return new TextDecoder().decode(merged);
  }
  const text = await source.text();
  if (new TextEncoder().encode(text).length > maxBytes) {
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

  const onExternal = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) {
      controller.abort(external.reason);
    } else {
      external.addEventListener('abort', onExternal, { once: true });
    }
  }
  if (timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    const safeTimeoutMs = Math.min(2_147_483_647, Math.max(1, Math.floor(timeoutMs)));
    timer = setTimeout(() => {
      controller.abort(new ValdevraAiError('TIMEOUT', `Protocol request timed out after ${safeTimeoutMs}ms`));
    }, safeTimeoutMs);
  }

  return {
    signal: controller.signal,
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      external?.removeEventListener('abort', onExternal);
    },
  };
}
