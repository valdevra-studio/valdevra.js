import type {
  ArtifactRecordMetadata,
  ArtifactStorageBackend,
  StoredArtifact,
} from './artifacts.ts';
import { ValdevraArtifactError } from './artifacts.ts';
import { toHex } from './cryptoInternals.ts';
import { CONTROL_CHAR_RE, HTTP_HIER_RE, UNSAFE_KEYS as UNSAFE_CLOUD_KEYS } from './htmlInternals.ts';
import { encodeBytesToBase64, escapeRegExp, isContentLengthExceeded, isPlainObject as isPlainRecord, setOwn, setSafeOwn as setSafeCloudHeader, stringifyJsonStrict, toSafeString, utf8, utf8Dec } from './runtimeInternals.ts';

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? utf8.encode(data) : data;
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
  return toHex(new Uint8Array(digest));
}

async function hmacSha256Raw(key: Uint8Array | string, data: string): Promise<Uint8Array> {
  const rawKey = typeof key === 'string' ? utf8.encode(key) : key;
  const keyBuf = rawKey.buffer.slice(rawKey.byteOffset, rawKey.byteOffset + rawKey.byteLength) as ArrayBuffer;
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBuf,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, utf8.encode(data));
  return new Uint8Array(sig);
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}



function sanitizeCloudMeta<T>(
  value: T,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet()
): T {
  if (depth > 16) {
    throw new ValdevraArtifactError('INVALID_METADATA', 'Cloud artifact metadata exceeded maximum nesting depth');
  }
  if (value === null || typeof value !== 'object') return value;
  if (ancestors.has(value)) {
    throw new ValdevraArtifactError('INVALID_METADATA', 'Cloud artifact metadata contains cyclic reference');
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeCloudMeta(item, depth + 1, ancestors)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!UNSAFE_CLOUD_KEYS.has(k)) setOwn(clean, k, sanitizeCloudMeta(v, depth + 1, ancestors));
    }
    return clean as T;
  } finally {
    ancestors.delete(value);
  }
}

const MAX_CLOUD_LIST_BYTES = 16 * 1024 * 1024;

async function readCloudTextWithLimit(
  res: Response,
  maxBytes: number,
  errorCode: string,
  label: string
): Promise<string> {
  if (isContentLengthExceeded(res.headers?.get?.('content-length'), maxBytes)) {
    try {
      await res.body?.cancel();
    } catch {
      // Ignore cancellation errors on oversized responses
    }
    throw new ValdevraArtifactError(errorCode, `${label} exceeded maximum size (${maxBytes} bytes)`);
  }
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new ValdevraArtifactError(errorCode, `${label} exceeded maximum size (${maxBytes} bytes)`);
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return utf8Dec.decode(merged);
  }
  const text =
    typeof res.text === 'function'
      ? await res.text()
      : stringifyJsonStrict(
          await res.json(),
          `${label} serialization failed`,
          (msg) => new ValdevraArtifactError(errorCode, msg)
        );
  if (utf8.encode(text).byteLength > maxBytes) {
    throw new ValdevraArtifactError(errorCode, `${label} exceeded maximum size (${maxBytes} bytes)`);
  }
  return text;
}

function assertSafeBucketName(raw: string, provider: 'S3' | 'GCS'): string {
  const rawStr = toSafeString(raw ?? '');
  if (CONTROL_CHAR_RE.test(rawStr)) {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${provider} bucket name must be non-empty and free of spaces, slashes, or control characters`);
  }
  const bucket = rawStr.trim();
  if (!bucket || /[\x00-\x1f\x7f\s/\\?#]/.test(bucket)) {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${provider} bucket name must be non-empty and free of spaces, slashes, or control characters`);
  }
  return bucket;
}

function parseHttpUrlStrict(raw: string | URL, label: string, protocolLabel = 'http or https'): URL {
  let trimmed: string;
  if (typeof raw === 'string') {
    trimmed = raw.trim();
    if (CONTROL_CHAR_RE.test(raw) || !HTTP_HIER_RE.test(trimmed)) {
      throw new ValdevraArtifactError('INVALID_CONFIG', `${label} must use ${protocolLabel}`);
    }
  } else {
    trimmed = raw.toString();
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${label} must be a valid URL`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${label} must use ${protocolLabel}`);
  }
  if (parsed.username || parsed.password) {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${label} must not contain embedded credentials`);
  }
  return parsed;
}

function assertSafeEndpointUrl(raw: string, provider: 'S3' | 'GCS'): string {
  if (typeof raw !== 'string') {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${provider} endpoint must be a string URL`);
  }
  if (CONTROL_CHAR_RE.test(raw)) {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${provider} endpoint must not contain control characters`);
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  const parsed = parseHttpUrlStrict(trimmed, `${provider} endpoint`);
  if (parsed.search || parsed.hash) {
    throw new ValdevraArtifactError('INVALID_CONFIG', `${provider} endpoint must not include query or fragment`);
  }
  return trimmed;
}

function assertSigV4Method(raw: string): string {
  const rawStr = toSafeString(raw ?? '');
  if (CONTROL_CHAR_RE.test(rawStr)) {
    throw new ValdevraArtifactError('INVALID_METHOD', `SigV4 HTTP method is invalid: "${rawStr}"`);
  }
  const method = rawStr.trim().toUpperCase();
  if (!method || !/^[A-Z]+$/.test(method)) {
    throw new ValdevraArtifactError('INVALID_METHOD', `SigV4 HTTP method is invalid: "${rawStr}"`);
  }
  return method;
}

function assertSigV4Credentials(creds: AwsSigV4Credentials): void {
  if (!isPlainRecord(creds)) {
    throw new ValdevraArtifactError('INVALID_CREDENTIALS', 'SigV4 credentials must be an object');
  }
  if (
    typeof creds.accessKeyId !== 'string' ||
    !creds.accessKeyId.trim() ||
    /[\x00-\x1f\x7f\s/,]/.test(creds.accessKeyId)
  ) {
    throw new ValdevraArtifactError('INVALID_CREDENTIALS', 'SigV4 accessKeyId must be a non-empty token free of control characters');
  }
  if (typeof creds.secretAccessKey !== 'string' || !creds.secretAccessKey) {
    throw new ValdevraArtifactError('INVALID_CREDENTIALS', 'SigV4 secretAccessKey must be non-empty');
  }
}

function formatAmzDate(now: Date): { amzDate: string; shortDate: string } {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new ValdevraArtifactError('INVALID_DATE', 'SigV4 signing timestamp must be a valid Date');
  }
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    shortDate: iso.slice(0, 8),
  };
}

function encodeObjectKeyPath(objectKey: string): string {
  return objectKey
    .split('/')
    .filter((s) => s.length > 0)
    .map((s) => encodeRfc3986(s))
    .join('/');
}

function toBase64Utf8(str: string): string {
  return encodeBytesToBase64(utf8.encode(str));
}

const MAX_CLOUD_META_B64_LEN = 65_536;

function fromBase64Utf8(b64: string): string {
  if (typeof b64 !== 'string' || b64.length > MAX_CLOUD_META_B64_LEN) {
    throw new RangeError('Cloud artifact metadata base64 payload exceeds maximum size');
  }
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return utf8Dec.decode(bytes);
}

export interface AwsSigV4Credentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

export interface SignAwsV4Options {
  method: string;
  url: string | URL;
  region: string;
  service?: string;
  credentials: AwsSigV4Credentials;
  headers?: Record<string, string>;
  body?: Uint8Array | string;
  now?: Date;
}

function buildCanonicalQuery(url: URL): string {
  return Array.from(url.searchParams.entries())
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : av > bv ? 1 : 0) : a < b ? -1 : 1))
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');
}

async function computeSigV4Signature(
  secretAccessKey: string,
  shortDate: string,
  amzDate: string,
  region: string,
  service: string,
  canonicalRequest: string
): Promise<{ credentialScope: string; signature: string }> {
  const credentialScope = `${shortDate}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');
  const kDate = await hmacSha256Raw(`AWS4${secretAccessKey}`, shortDate);
  const kRegion = await hmacSha256Raw(kDate, region);
  const kService = await hmacSha256Raw(kRegion, service);
  const kSigning = await hmacSha256Raw(kService, 'aws4_request');
  return { credentialScope, signature: toHex(await hmacSha256Raw(kSigning, stringToSign)) };
}

export async function signAwsV4Request(options: SignAwsV4Options): Promise<{
  url: string;
  headers: Record<string, string>;
  amzDate: string;
  credentialScope: string;
  signature: string;
}> {
  if (!isPlainRecord(options)) {
    throw new ValdevraArtifactError('INVALID_CONFIG', 'signAwsV4Request requires an options object');
  }
  const targetUrl = parseHttpUrlStrict(options.url, 'SigV4 URL', 'http:// or https://');
  const method = assertSigV4Method(options.method);
  const service = assertSigV4ScopeSegment(options.service ?? 's3', 'service');
  const region = assertSigV4ScopeSegment(options.region, 'region');
  assertSigV4Credentials(options.credentials);
  const { amzDate, shortDate } = formatAmzDate(options.now ?? new Date());
  const payloadHash = await sha256Hex(options.body ?? new Uint8Array(0));

  const mergedHeaders: Record<string, string> = {};
  const inputHeaders = isPlainRecord(options.headers) ? options.headers : {};
  for (const [k, v] of Object.entries(inputHeaders)) {
    const cleanKey = sanitizeSigV4HeaderName(k);
    if (!cleanKey || cleanKey === 'authorization') continue;
    setSafeCloudHeader(mergedHeaders, cleanKey, sanitizeSigV4HeaderValue(toSafeString(v ?? '')));
  }
  mergedHeaders['host'] = targetUrl.host;
  mergedHeaders['x-amz-date'] = amzDate;
  mergedHeaders['x-amz-content-sha256'] = payloadHash;
  if (options.credentials.sessionToken) {
    mergedHeaders['x-amz-security-token'] = sanitizeSigV4HeaderValue(options.credentials.sessionToken);
  }

  const sortedHeaderKeys = Object.keys(mergedHeaders).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${mergedHeaders[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');
  const canonicalRequest = [
    method,
    targetUrl.pathname || '/',
    buildCanonicalQuery(targetUrl),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const { credentialScope, signature } = await computeSigV4Signature(
    options.credentials.secretAccessKey,
    shortDate,
    amzDate,
    region,
    service,
    canonicalRequest
  );

  mergedHeaders['authorization'] =
    `AWS4-HMAC-SHA256 Credential=${options.credentials.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: targetUrl.toString(),
    headers: mergedHeaders,
    amzDate,
    credentialScope,
    signature,
  };
}

export async function createAwsV4PresignedUrl(options: {
  url: string | URL;
  method?: string;
  region: string;
  service?: string;
  credentials: AwsSigV4Credentials;
  expiresSeconds?: number;
  headers?: Record<string, string>;
  now?: Date;
}): Promise<string> {
  if (!isPlainRecord(options)) {
    throw new ValdevraArtifactError('INVALID_CONFIG', 'createAwsV4PresignedUrl requires an options object');
  }
  const targetUrl = parseHttpUrlStrict(options.url, 'SigV4 URL', 'http:// or https://');
  const method = assertSigV4Method(options.method ?? 'GET');
  const service = assertSigV4ScopeSegment(options.service ?? 's3', 'service');
  const region = assertSigV4ScopeSegment(options.region, 'region');
  assertSigV4Credentials(options.credentials);
  const { amzDate, shortDate } = formatAmzDate(options.now ?? new Date());
  const rawExpires =
    options.expiresSeconds !== undefined &&
    Number.isFinite(options.expiresSeconds) &&
    options.expiresSeconds > 0
      ? options.expiresSeconds
      : 900;
  const expiresSeconds = Math.max(1, Math.min(604800, Math.floor(rawExpires)));
  const credentialScope = `${shortDate}/${region}/${service}/aws4_request`;

  const signedHeaderMap: Record<string, string> = {};
  const inputHeaders = isPlainRecord(options.headers) ? options.headers : {};
  for (const [k, v] of Object.entries(inputHeaders)) {
    const cleanKey = sanitizeSigV4HeaderName(k);
    if (cleanKey) setSafeCloudHeader(signedHeaderMap, cleanKey, sanitizeSigV4HeaderValue(toSafeString(v)));
  }
  signedHeaderMap['host'] = targetUrl.host;
  const sortedSignedKeys = Object.keys(signedHeaderMap).sort();
  const signedHeaders = sortedSignedKeys.join(';');
  const canonicalHeaders = sortedSignedKeys.map((k) => `${k}:${signedHeaderMap[k]}\n`).join('');

  targetUrl.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
  targetUrl.searchParams.set('X-Amz-Credential', `${options.credentials.accessKeyId}/${credentialScope}`);
  targetUrl.searchParams.set('X-Amz-Date', amzDate);
  targetUrl.searchParams.set('X-Amz-Expires', String(expiresSeconds));
  targetUrl.searchParams.set('X-Amz-SignedHeaders', signedHeaders);
  if (options.credentials.sessionToken) {
    targetUrl.searchParams.set(
      'X-Amz-Security-Token',
      sanitizeSigV4HeaderValue(options.credentials.sessionToken)
    );
  }

  const canonicalRequest = [
    method,
    targetUrl.pathname || '/',
    buildCanonicalQuery(targetUrl),
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const { signature } = await computeSigV4Signature(
    options.credentials.secretAccessKey,
    shortDate,
    amzDate,
    region,
    service,
    canonicalRequest
  );

  targetUrl.searchParams.set('X-Amz-Signature', signature);
  return targetUrl.toString();
}

export interface S3ArtifactBackendConfig {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  endpoint?: string;
  prefix?: string;
  forcePathStyle?: boolean;
  fetch?: typeof globalThis.fetch;
}

export interface S3ArtifactBackend extends ArtifactStorageBackend {
  readonly provider: 's3';
  readonly bucket: string;
  readonly region: string;
  presignGetUrl(key: string, options?: { version?: number; expiresSeconds?: number }): Promise<string>;
  presignPutUrl(
    key: string,
    options?: { version?: number; expiresSeconds?: number; contentType?: string }
  ): Promise<string>;
  presignUrl(
    key: string,
    options?: {
      method?: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
      version?: number;
      expiresSeconds?: number;
      headers?: Record<string, string>;
    }
  ): Promise<string>;
}

const META_HEADER_B64 = 'valdevra-meta';

function sanitizeSigV4HeaderName(rawKey: string): string {
  const rawStr = toSafeString(rawKey ?? '');
  if (CONTROL_CHAR_RE.test(rawStr)) {
    throw new ValdevraArtifactError('INVALID_HEADER', `SigV4 header name contains unsafe characters: "${rawStr}"`);
  }
  const key = rawStr.toLowerCase().trim();
  if (/[\x00-\x1f\x7f\r\n:]/.test(key)) {
    throw new ValdevraArtifactError('INVALID_HEADER', `SigV4 header name contains unsafe characters: "${rawStr}"`);
  }
  return key;
}

function assertSigV4ScopeSegment(raw: string, label: 'region' | 'service'): string {
  const rawStr = toSafeString(raw ?? '');
  if (CONTROL_CHAR_RE.test(rawStr)) {
    throw new ValdevraArtifactError('INVALID_SCOPE', `SigV4 ${label} must be non-empty and free of slashes or control characters`);
  }
  const value = rawStr.trim();
  if (!value || /[\x00-\x1f\x7f\r\n/\\]/.test(value)) {
    throw new ValdevraArtifactError('INVALID_SCOPE', `SigV4 ${label} must be non-empty and free of slashes or control characters`);
  }
  return value;
}

function sanitizeSigV4HeaderValue(rawValue: string): string {
  const rawStr = toSafeString(rawValue ?? '');
  if (/[\x00-\x08\x0a-\x1f\x7f]/.test(rawStr)) {
    throw new ValdevraArtifactError('INVALID_HEADER', 'SigV4 header value contains control or newline characters');
  }
  return rawStr.trim();
}

function assertSafeCloudVersion(version: number | undefined): void {
  if (version !== undefined && (!Number.isInteger(version) || version < 1)) {
    throw new ValdevraArtifactError('INVALID_VERSION', 'Cloud artifact version must be a positive integer');
  }
}

function assertSafeCloudKey(rawKey: string): string {
  const rawStr = toSafeString(rawKey ?? '');
  if (CONTROL_CHAR_RE.test(rawStr)) {
    throw new ValdevraArtifactError('INVALID_KEY', `Object key contains forbidden characters: "${rawStr}"`);
  }
  const value = rawStr.trim();
  if (
    !value ||
    /[\x00-\x1f\x7f\\]/.test(value) ||
    /%(?:00|2e|2f|5c)/i.test(value)
  ) {
    throw new ValdevraArtifactError('INVALID_KEY', `Object key contains forbidden characters: "${rawStr}"`);
  }
  let decoded = value;
  let converged = false;
  for (let i = 0; i < 8; i++) {
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      throw new ValdevraArtifactError('INVALID_KEY', `Object key has malformed encoding: "${rawStr}"`);
    }
    if (next === decoded) {
      converged = true;
      break;
    }
    decoded = next;
  }
  if (!converged || /[\x00-\x1f\x7f\\]/.test(decoded) || /%(?:00|2e|2f|5c)/i.test(decoded)) {
    throw new ValdevraArtifactError('INVALID_KEY', `Object key contains forbidden characters: "${rawStr}"`);
  }
  const segments = value.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const decodedSegments = decoded.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (
    segments.length === 0 ||
    decodedSegments.length === 0 ||
    segments.some((seg) => seg === '.' || seg === '..') ||
    decodedSegments.some((seg) => seg === '.' || seg === '..')
  ) {
    throw new ValdevraArtifactError('INVALID_KEY', `Invalid or unsafe cloud object key: "${rawStr}"`);
  }
  return segments.join('/');
}

function buildVersionedObjectKey(prefix: string, logicalKey: string, version: number): string {
  assertSafeCloudVersion(version);
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
  const cleanKey = assertSafeCloudKey(logicalKey);
  const base = cleanPrefix ? `${cleanPrefix}/${cleanKey}` : cleanKey;
  return `${base}.v${version}`;
}

function parseVersionedObjectKey(
  prefix: string,
  fullObjectKey: string
): { logicalKey: string; version: number } | null {
  if (typeof fullObjectKey !== 'string') return null;
  const cleanPrefix = typeof prefix === 'string' ? prefix.replace(/^\/+|\/+$/g, '') : '';
  let trimmed = fullObjectKey.replace(/^\/+/, '');
  if (cleanPrefix) {
    const expected = `${cleanPrefix}/`;
    if (!trimmed.startsWith(expected)) return null;
    trimmed = trimmed.slice(expected.length);
  }
  const match = trimmed.match(/^(.*)\.v(\d+)$/);
  if (!match || !match[1]) return null;
  const version = Number(match[2]);
  if (!Number.isSafeInteger(version) || version < 1) return null;
  return { logicalKey: match[1], version };
}

const XML_TAG_RE_CACHE = new Map<string, RegExp>();

function extractXmlTags(xml: string, tag: string): string[] {
  const out: string[] = [];
  let regex = XML_TAG_RE_CACHE.get(tag);
  if (!regex) {
    const escaped = escapeRegExp(tag);
    regex = new RegExp(`<${escaped}>([\\s\\S]*?)<\\/${escaped}>`, 'g');
    XML_TAG_RE_CACHE.set(tag, regex);
  }
  regex.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(xml)) !== null) {
    out.push(
      m[1]
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
    );
  }
  return out;
}

export function createS3ArtifactBackend(config: S3ArtifactBackendConfig): S3ArtifactBackend {
  if (!isPlainRecord(config)) {
    throw new ValdevraArtifactError('INVALID_CONFIG', 'createS3ArtifactBackend requires a config object');
  }
  const bucket = assertSafeBucketName(config.bucket, 'S3');
  const region = assertSigV4ScopeSegment(config.region || 'us-east-1', 'region');
  const validatedEndpoint =
    config.endpoint !== undefined && (typeof config.endpoint !== 'string' || config.endpoint.trim())
      ? assertSafeEndpointUrl(config.endpoint, 'S3')
      : undefined;
  const prefix = typeof config.prefix === 'string' ? config.prefix : '';
  const fetchFn = config.fetch ?? globalThis.fetch;
  const forcePathStyle = config.forcePathStyle ?? Boolean(validatedEndpoint);
  const credentials: AwsSigV4Credentials = {
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    ...(config.sessionToken ? { sessionToken: config.sessionToken } : {}),
  };

  function buildObjectUrl(objectKey?: string, query?: Record<string, string>): URL {
    const baseRaw = validatedEndpoint
      ? validatedEndpoint
      : `https://${bucket}.s3.${region}.amazonaws.com`;
    const base = new URL(baseRaw);

    if (forcePathStyle) {
      const keySegment = objectKey ? `/${encodeObjectKeyPath(objectKey)}` : '';
      base.pathname = `${base.pathname.replace(/\/+$/, '')}/${encodeRfc3986(bucket)}${keySegment}`;
    } else if (validatedEndpoint) {
      const subUrl = new URL(base.toString());
      subUrl.hostname = `${bucket}.${subUrl.hostname}`;
      subUrl.pathname = objectKey ? `/${encodeObjectKeyPath(objectKey)}` : '/';
      if (query) {
        for (const [k, v] of Object.entries(query)) subUrl.searchParams.set(k, v);
      }
      return subUrl;
    } else {
      base.pathname = objectKey ? `/${encodeObjectKeyPath(objectKey)}` : '/';
    }

    if (query) {
      for (const [k, v] of Object.entries(query)) base.searchParams.set(k, v);
    }
    return base;
  }

  async function s3Fetch(
    method: string,
    url: URL,
    options: { headers?: Record<string, string>; body?: Uint8Array | string } = {}
  ): Promise<Response> {
    const signed = await signAwsV4Request({
      method,
      url,
      region,
      service: 's3',
      credentials,
      headers: options.headers,
      body: options.body,
    });
    const res = await fetchFn(signed.url, {
      method,
      headers: signed.headers,
      ...(options.body !== undefined ? { body: options.body as BodyInit } : {}),
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      try {
        await res.body?.cancel();
      } catch {
        // Best-effort cancellation
      }
      throw new ValdevraArtifactError(
        'S3_REDIRECT_BLOCKED',
        `S3 request received unexpected redirect (${res.status}); redirects are disabled to protect signed credentials`
      );
    }
    return res;
  }


  function decodeMetaHeader(headers: Headers): ArtifactRecordMetadata | null {
    const raw = headers.get(`x-amz-meta-${META_HEADER_B64}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(fromBase64Utf8(raw));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return sanitizeCloudMeta(parsed) as ArtifactRecordMetadata;
    } catch {
      return null;
    }
  }

  async function listObjectKeys(subPrefix: string): Promise<Array<{ objectKey: string; sizeBytes: number; lastModified: string }>> {
    const cleanPfx = prefix.replace(/^\/+|\/+$/g, '');
    const cleanSub = subPrefix.replace(/^\/+/, '');
    const fullPrefix = cleanPfx ? (cleanSub ? `${cleanPfx}/${cleanSub}` : `${cleanPfx}/`) : cleanSub;

    const collected: Array<{ objectKey: string; sizeBytes: number; lastModified: string }> = [];
    let continuationToken: string | undefined;
    const seenTokens = new Set<string>();

    for (let page = 0; page < 100; page++) {
      const url = buildObjectUrl(undefined, {
        'list-type': '2',
        ...(fullPrefix ? { prefix: fullPrefix } : {}),
        ...(continuationToken ? { 'continuation-token': continuationToken } : {}),
      });
      const res = await s3Fetch('GET', url);
      if (!res.ok) {
        throw new ValdevraArtifactError('S3_LIST_FAILED', `S3 ListObjectsV2 failed with HTTP ${res.status}`);
      }
      const xml = await readCloudTextWithLimit(
        res,
        MAX_CLOUD_LIST_BYTES,
        'S3_LIST_FAILED',
        'S3 ListObjectsV2 response'
      );
      const contentsBlocks = extractXmlTags(xml, 'Contents');
      for (const block of contentsBlocks) {
        const objectKey = extractXmlTags(block, 'Key')[0] ?? '';
        if (!objectKey) continue;
        const rawSize = Number(extractXmlTags(block, 'Size')[0] ?? '0');
        const sizeBytes = Number.isSafeInteger(rawSize) && rawSize >= 0 ? rawSize : 0;
        const lastModified = extractXmlTags(block, 'LastModified')[0] ?? new Date().toISOString();
        collected.push({ objectKey, sizeBytes, lastModified });
      }
      const isTruncated = (extractXmlTags(xml, 'IsTruncated')[0] ?? '').toLowerCase() === 'true';
      const nextToken = extractXmlTags(xml, 'NextContinuationToken')[0];
      if (!isTruncated || !nextToken || nextToken === continuationToken || seenTokens.has(nextToken)) {
        break;
      }
      seenTokens.add(nextToken);
      continuationToken = nextToken;
    }

    return collected;
  }

  async function headMetadata(objectKey: string, fallbackSize: number, fallbackDate: string): Promise<ArtifactRecordMetadata | null> {
    const parsed = parseVersionedObjectKey(prefix, objectKey);
    if (!parsed) return null;
    const res = await s3Fetch('HEAD', buildObjectUrl(objectKey));
    if (res.status === 404) return null;
    if (res.ok) {
      const meta = decodeMetaHeader(res.headers);
      if (meta) return meta;
    }
    return {
      key: parsed.logicalKey,
      version: parsed.version,
      ownerId: res.headers.get('x-amz-meta-owner-id') ?? 'unknown',
      contentType: res.headers.get('content-type') ?? 'application/octet-stream',
      sizeBytes: fallbackSize,
      digestSha256: res.headers.get('x-amz-meta-digest-sha256') ?? '',
      metadata: {},
      createdAt: fallbackDate,
      expiresAt: null,
    };
  }

  async function put(record: StoredArtifact): Promise<void> {
    if (!isPlainRecord(record)) {
      throw new ValdevraArtifactError('INVALID_ARTIFACT', 'S3 put() requires an artifact record object');
    }
    const { data, ...metaOnly } = record;
    const encodedMeta = toBase64Utf8(
      stringifyJsonStrict(
        metaOnly,
        `S3 metadata serialization failed for "${record.key}"`,
        (msg) => new ValdevraArtifactError('INVALID_METADATA', msg)
      )
    );
    const objectKey = buildVersionedObjectKey(prefix, record.key, record.version);
    const res = await s3Fetch('PUT', buildObjectUrl(objectKey), {
      headers: {
        'content-type': record.contentType,
        [`x-amz-meta-${META_HEADER_B64}`]: encodedMeta,
        'x-amz-meta-owner-id': record.ownerId,
        'x-amz-meta-digest-sha256': record.digestSha256,
      },
      body: data,
    });
    if (!res.ok) {
      throw new ValdevraArtifactError('S3_PUT_FAILED', `S3 PutObject failed for "${record.key}" (HTTP ${res.status})`);
    }
  }

  async function listVersions(key: string): Promise<ArtifactRecordMetadata[]> {
    const cleanKey = assertSafeCloudKey(key);
    const entries = await listObjectKeys(`${cleanKey}.v`);
    const resolved: ArtifactRecordMetadata[] = [];
    for (const entry of entries) {
      const parsed = parseVersionedObjectKey(prefix, entry.objectKey);
      if (!parsed || parsed.logicalKey !== cleanKey) continue;
      const meta = await headMetadata(entry.objectKey, entry.sizeBytes, entry.lastModified);
      if (meta) resolved.push(meta);
    }
    return resolved.sort((a, b) => a.version - b.version);
  }

  async function listAll(): Promise<ArtifactRecordMetadata[]> {
    const entries = await listObjectKeys('');
    const resolved: ArtifactRecordMetadata[] = [];
    for (const entry of entries) {
      const meta = await headMetadata(entry.objectKey, entry.sizeBytes, entry.lastModified);
      if (meta) resolved.push(meta);
    }
    return resolved.sort((a, b) => a.key.localeCompare(b.key) || a.version - b.version);
  }

  async function get(key: string, version?: number): Promise<StoredArtifact | null> {
    assertSafeCloudVersion(version);
    let targetVersion = version;
    if (targetVersion === undefined) {
      const versions = await listVersions(key);
      if (versions.length === 0) return null;
      targetVersion = versions[versions.length - 1].version;
    }

    const objectKey = buildVersionedObjectKey(prefix, key, targetVersion);
    const res = await s3Fetch('GET', buildObjectUrl(objectKey));
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new ValdevraArtifactError('S3_GET_FAILED', `S3 GetObject failed for "${key}" v${targetVersion} (HTTP ${res.status})`);
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    const meta = decodeMetaHeader(res.headers);
    if (meta) {
      return { ...meta, data: buf };
    }
    return {
      key: assertSafeCloudKey(key),
      version: targetVersion,
      ownerId: res.headers.get('x-amz-meta-owner-id') ?? 'unknown',
      contentType: res.headers.get('content-type') ?? 'application/octet-stream',
      sizeBytes: buf.byteLength,
      digestSha256: res.headers.get('x-amz-meta-digest-sha256') ?? (await sha256Hex(buf)),
      metadata: {},
      createdAt: new Date().toISOString(),
      expiresAt: null,
      data: buf,
    };
  }

  async function remove(key: string, version?: number): Promise<number> {
    assertSafeCloudVersion(version);
    const versionsToDelete =
      version !== undefined
        ? [version]
        : (await listVersions(key)).map((v) => v.version);

    let removed = 0;
    for (const vNum of versionsToDelete) {
      const objectKey = buildVersionedObjectKey(prefix, key, vNum);
      const res = await s3Fetch('DELETE', buildObjectUrl(objectKey));
      if (res.ok || res.status === 204) {
        removed += 1;
      } else if (res.status !== 404) {
        throw new ValdevraArtifactError('S3_DELETE_FAILED', `S3 DeleteObject failed for "${key}" v${vNum} (HTTP ${res.status})`);
      }
    }
    return removed;
  }

  async function presignUrl(
    key: string,
    options: {
      method?: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
      version?: number;
      expiresSeconds?: number;
      headers?: Record<string, string>;
    } = {}
  ): Promise<string> {
    const vNum = options.version ?? 1;
    const objectKey = buildVersionedObjectKey(prefix, key, vNum);
    return createAwsV4PresignedUrl({
      url: buildObjectUrl(objectKey),
      method: options.method ?? 'GET',
      region,
      service: 's3',
      credentials,
      expiresSeconds: options.expiresSeconds ?? 900,
      headers: options.headers,
    });
  }

  async function presignGetUrl(
    key: string,
    options: { version?: number; expiresSeconds?: number } = {}
  ): Promise<string> {
    return presignUrl(key, {
      method: 'GET',
      version: options.version,
      expiresSeconds: options.expiresSeconds,
    });
  }

  async function presignPutUrl(
    key: string,
    options: { version?: number; expiresSeconds?: number; contentType?: string } = {}
  ): Promise<string> {
    return presignUrl(key, {
      method: 'PUT',
      version: options.version,
      expiresSeconds: options.expiresSeconds,
      headers: options.contentType ? { 'content-type': options.contentType } : undefined,
    });
  }

  return {
    provider: 's3',
    bucket,
    region,
    put,
    get,
    listVersions,
    listAll,
    delete: remove,
    presignGetUrl,
    presignPutUrl,
    presignUrl,
  };
}

export interface GcsArtifactBackendConfig {
  bucket: string;
  accessToken?: string;
  getAccessToken?: () => Promise<string> | string;
  endpoint?: string;
  prefix?: string;
  fetch?: typeof globalThis.fetch;
}

export interface GcsArtifactBackend extends ArtifactStorageBackend {
  readonly provider: 'gcs';
  readonly bucket: string;
  getObjectApiUrl(key: string, version?: number): string;
}

export function createGcsArtifactBackend(config: GcsArtifactBackendConfig): GcsArtifactBackend {
  if (!isPlainRecord(config)) {
    throw new ValdevraArtifactError('INVALID_CONFIG', 'createGcsArtifactBackend requires a config object');
  }
  const bucket = assertSafeBucketName(config.bucket, 'GCS');
  const baseEndpoint =
    config.endpoint !== undefined && (typeof config.endpoint !== 'string' || config.endpoint.trim())
      ? assertSafeEndpointUrl(config.endpoint, 'GCS')
      : 'https://storage.googleapis.com';
  const prefix = typeof config.prefix === 'string' ? config.prefix : '';
  const fetchFn = config.fetch ?? globalThis.fetch;

  async function resolveToken(): Promise<string> {
    const raw = config.getAccessToken ? await config.getAccessToken() : config.accessToken ?? '';
    if (typeof raw === 'string' && CONTROL_CHAR_RE.test(raw)) {
      throw new ValdevraArtifactError('INVALID_HEADER', 'GCS access token contains control or newline characters');
    }
    const tok = typeof raw === 'string' ? raw.trim() : '';
    if (!tok) {
      throw new ValdevraArtifactError('GCS_AUTH_REQUIRED', 'GCS backend requires accessToken or getAccessToken()');
    }
    return tok;
  }

  async function gcsFetch(url: string, init: RequestInit): Promise<Response> {
    const res = await fetchFn(url, { ...init, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      try {
        await res.body?.cancel();
      } catch {
        // Best-effort cancellation
      }
      throw new ValdevraArtifactError(
        'GCS_REDIRECT_BLOCKED',
        `GCS request received unexpected redirect (${res.status}); redirects are disabled to protect bearer tokens`
      );
    }
    return res;
  }

  function objectApiUrl(objectName: string, query?: Record<string, string>): string {
    const u = new URL(`${baseEndpoint}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
    }
    return u.toString();
  }

  function uploadApiUrl(objectName: string): string {
    const u = new URL(`${baseEndpoint}/upload/storage/v1/b/${encodeURIComponent(bucket)}/o`);
    u.searchParams.set('uploadType', 'media');
    u.searchParams.set('name', objectName);
    return u.toString();
  }

  async function gcsListObjects(subPrefix: string): Promise<Array<{
    name: string;
    size?: string;
    contentType?: string;
    timeCreated?: string;
    metadata?: Record<string, string>;
  }>> {
    const tok = await resolveToken();
    const cleanPfx = prefix.replace(/^\/+|\/+$/g, '');
    const cleanSub = subPrefix.replace(/^\/+/, '');
    const fullPrefix = cleanPfx ? (cleanSub ? `${cleanPfx}/${cleanSub}` : `${cleanPfx}/`) : cleanSub;

    const collected: Array<{
      name: string;
      size?: string;
      contentType?: string;
      timeCreated?: string;
      metadata?: Record<string, string>;
    }> = [];
    let pageToken: string | undefined;
    const seenPageTokens = new Set<string>();

    for (let page = 0; page < 100; page++) {
      const u = new URL(`${baseEndpoint}/storage/v1/b/${encodeURIComponent(bucket)}/o`);
      if (fullPrefix) u.searchParams.set('prefix', fullPrefix);
      if (pageToken) u.searchParams.set('pageToken', pageToken);

      const res = await gcsFetch(u.toString(), {
        method: 'GET',
        headers: { authorization: `Bearer ${tok}` },
      });
      if (!res.ok) {
        throw new ValdevraArtifactError('GCS_LIST_FAILED', `GCS object list failed with HTTP ${res.status}`);
      }
      const rawText = await readCloudTextWithLimit(
        res,
        MAX_CLOUD_LIST_BYTES,
        'GCS_LIST_FAILED',
        'GCS object list response'
      );
      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawText) as unknown;
      } catch {
        throw new ValdevraArtifactError('GCS_LIST_FAILED', 'GCS object list returned invalid JSON');
      }
      const safeJson =
        rawJson && typeof rawJson === 'object' && !Array.isArray(rawJson)
          ? sanitizeCloudMeta(rawJson)
          : {};
      const json = safeJson as {
        nextPageToken?: string;
        items?: Array<{
          name: string;
          size?: string;
          contentType?: string;
          timeCreated?: string;
          metadata?: Record<string, string>;
        }>;
      };
      if (Array.isArray(json.items)) {
        for (const item of json.items) {
          if (item && typeof item === 'object' && !Array.isArray(item) && typeof item.name === 'string') {
            collected.push(item);
          }
        }
      }
      if (
        typeof json.nextPageToken !== 'string' ||
        !json.nextPageToken ||
        json.nextPageToken === pageToken ||
        seenPageTokens.has(json.nextPageToken)
      ) {
        break;
      }
      seenPageTokens.add(json.nextPageToken);
      pageToken = json.nextPageToken;
    }

    return collected;
  }

  function itemToMeta(item: {
    name: string;
    size?: string;
    contentType?: string;
    timeCreated?: string;
    metadata?: Record<string, string>;
  }): ArtifactRecordMetadata | null {
    const parsed = parseVersionedObjectKey(prefix, item.name);
    if (!parsed) return null;
    if (typeof item.metadata?.[META_HEADER_B64] === 'string') {
      try {
        const parsedMeta = JSON.parse(fromBase64Utf8(item.metadata[META_HEADER_B64]));
        if (parsedMeta && typeof parsedMeta === 'object' && !Array.isArray(parsedMeta)) {
          return sanitizeCloudMeta(parsedMeta) as ArtifactRecordMetadata;
        }
      } catch {
        // Fallback to fields below
      }
    }
    return {
      key: parsed.logicalKey,
      version: parsed.version,
      ownerId: item.metadata?.['owner-id'] ?? 'unknown',
      contentType: item.contentType ?? 'application/octet-stream',
      sizeBytes: (() => {
        const parsedSize = Number(item.size ?? '0');
        return Number.isSafeInteger(parsedSize) && parsedSize >= 0 ? parsedSize : 0;
      })(),
      digestSha256: item.metadata?.['digest-sha256'] ?? '',
      metadata: {},
      createdAt: item.timeCreated ?? new Date().toISOString(),
      expiresAt: null,
    };
  }

  async function put(record: StoredArtifact): Promise<void> {
    if (!isPlainRecord(record)) {
      throw new ValdevraArtifactError('INVALID_ARTIFACT', 'GCS put() requires an artifact record object');
    }
    const tok = await resolveToken();
    const { data, ...metaOnly } = record;
    const encodedMeta = toBase64Utf8(
      stringifyJsonStrict(
        metaOnly,
        `GCS metadata serialization failed for "${record.key}"`,
        (msg) => new ValdevraArtifactError('INVALID_METADATA', msg)
      )
    );
    const patchBody = stringifyJsonStrict(
      {
        contentType: record.contentType,
        metadata: {
          [META_HEADER_B64]: encodedMeta,
          'owner-id': record.ownerId,
          'digest-sha256': record.digestSha256,
        },
      },
      `GCS metadata patch serialization failed for "${record.key}"`,
      (msg) => new ValdevraArtifactError('INVALID_METADATA', msg)
    );
    const objectName = buildVersionedObjectKey(prefix, record.key, record.version);

    const uploadRes = await gcsFetch(uploadApiUrl(objectName), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tok}`,
        'content-type': record.contentType,
      },
      body: data as BodyInit,
    });
    if (!uploadRes.ok) {
      throw new ValdevraArtifactError('GCS_PUT_FAILED', `GCS media upload failed for "${record.key}" (HTTP ${uploadRes.status})`);
    }

    const patchRes = await gcsFetch(objectApiUrl(objectName), {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${tok}`,
        'content-type': 'application/json',
      },
      body: patchBody,
    });
    if (!patchRes.ok) {
      throw new ValdevraArtifactError('GCS_METADATA_FAILED', `GCS metadata patch failed for "${record.key}" (HTTP ${patchRes.status})`);
    }
  }

  async function listVersions(key: string): Promise<ArtifactRecordMetadata[]> {
    const cleanKey = assertSafeCloudKey(key);
    const items = await gcsListObjects(`${cleanKey}.v`);
    return items
      .map(itemToMeta)
      .filter((m): m is ArtifactRecordMetadata => Boolean(m && m.key === cleanKey))
      .sort((a, b) => a.version - b.version);
  }

  async function listAll(): Promise<ArtifactRecordMetadata[]> {
    const items = await gcsListObjects('');
    return items
      .map(itemToMeta)
      .filter((m): m is ArtifactRecordMetadata => Boolean(m))
      .sort((a, b) => a.key.localeCompare(b.key) || a.version - b.version);
  }

  async function get(key: string, version?: number): Promise<StoredArtifact | null> {
    assertSafeCloudVersion(version);
    const tok = await resolveToken();
    let targetVersion = version;
    if (targetVersion === undefined) {
      const versions = await listVersions(key);
      if (versions.length === 0) return null;
      targetVersion = versions[versions.length - 1].version;
    }

    const objectName = buildVersionedObjectKey(prefix, key, targetVersion);
    const metaRes = await gcsFetch(objectApiUrl(objectName), {
      method: 'GET',
      headers: { authorization: `Bearer ${tok}` },
    });
    if (metaRes.status === 404) return null;
    if (!metaRes.ok) {
      throw new ValdevraArtifactError('GCS_GET_FAILED', `GCS metadata read failed for "${key}" (HTTP ${metaRes.status})`);
    }
    const rawMetaText = await readCloudTextWithLimit(
      metaRes,
      MAX_CLOUD_LIST_BYTES,
      'GCS_GET_FAILED',
      `GCS metadata response for "${key}"`
    );
    let rawItemJson: unknown;
    try {
      rawItemJson = JSON.parse(rawMetaText) as unknown;
    } catch {
      throw new ValdevraArtifactError('GCS_GET_FAILED', `GCS metadata response returned invalid JSON for "${key}"`);
    }
    if (!rawItemJson || typeof rawItemJson !== 'object' || Array.isArray(rawItemJson)) {
      throw new ValdevraArtifactError('GCS_GET_FAILED', `GCS metadata response was malformed for "${key}"`);
    }
    const itemJson = rawItemJson as {
      name: string;
      size?: string;
      contentType?: string;
      timeCreated?: string;
      metadata?: Record<string, string>;
    };

    const mediaRes = await gcsFetch(objectApiUrl(objectName, { alt: 'media' }), {
      method: 'GET',
      headers: { authorization: `Bearer ${tok}` },
    });
    if (mediaRes.status === 404) return null;
    if (!mediaRes.ok) {
      throw new ValdevraArtifactError('GCS_GET_FAILED', `GCS media download failed for "${key}" (HTTP ${mediaRes.status})`);
    }
    const bytes = new Uint8Array(await mediaRes.arrayBuffer());
    const meta = itemToMeta(itemJson);
    if (meta) return { ...meta, data: bytes };

    return {
      key: assertSafeCloudKey(key),
      version: targetVersion,
      ownerId: 'unknown',
      contentType: itemJson.contentType ?? 'application/octet-stream',
      sizeBytes: bytes.byteLength,
      digestSha256: await sha256Hex(bytes),
      metadata: {},
      createdAt: new Date().toISOString(),
      expiresAt: null,
      data: bytes,
    };
  }

  async function remove(key: string, version?: number): Promise<number> {
    assertSafeCloudVersion(version);
    const tok = await resolveToken();
    const versions =
      version !== undefined
        ? [version]
        : (await listVersions(key)).map((v) => v.version);

    let removed = 0;
    for (const vNum of versions) {
      const objectName = buildVersionedObjectKey(prefix, key, vNum);
      const res = await gcsFetch(objectApiUrl(objectName), {
        method: 'DELETE',
        headers: { authorization: `Bearer ${tok}` },
      });
      if (res.ok || res.status === 204) {
        removed += 1;
      } else if (res.status !== 404) {
        throw new ValdevraArtifactError('GCS_DELETE_FAILED', `GCS delete failed for "${key}" v${vNum} (HTTP ${res.status})`);
      }
    }
    return removed;
  }

  return {
    provider: 'gcs',
    bucket,
    put,
    get,
    listVersions,
    listAll,
    delete: remove,
    getObjectApiUrl: (key, version = 1) =>
      objectApiUrl(buildVersionedObjectKey(prefix, key, version), { alt: 'media' }),
  };
}
