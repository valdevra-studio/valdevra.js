import {
  fromBase64Url as fromBase64UrlBytes,
  timingSafeEqualBytes as timingSafeEqual,
  toBase64Url as toBase64UrlBytes,
} from './cryptoInternals.ts';
import { CONTROL_CHAR_RE, HTTP_HIER_RE, UNSAFE_KEYS as UNSAFE_META_KEYS } from './htmlInternals.ts';
import { bytesToHex, isIsoExpired, isPlainObject as isPlainRecord, setOwn, toSafeIso, toSafeString, utf8, utf8Dec } from './runtimeInternals.ts';

export interface ArtifactRecordMetadata {
  key: string;
  version: number;
  ownerId: string;
  sessionId?: string;
  contentType: string;
  sizeBytes: number;
  digestSha256: string;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
  expiresAt: string | null;
}

export interface StoredArtifact extends ArtifactRecordMetadata {
  data: Uint8Array;
}

export interface ArtifactStorageBackend {
  put(record: StoredArtifact): Promise<void> | void;
  get(key: string, version?: number): Promise<StoredArtifact | null> | StoredArtifact | null;
  listVersions(key: string): Promise<ArtifactRecordMetadata[]> | ArtifactRecordMetadata[];
  listAll(): Promise<ArtifactRecordMetadata[]> | ArtifactRecordMetadata[];
  delete(key: string, version?: number): Promise<number> | number;
}

export class ValdevraArtifactError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ValdevraArtifactError';
    this.code = code;
  }
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
  return bytesToHex(new Uint8Array(digest));
}

function toMetaOnly(record: StoredArtifact): ArtifactRecordMetadata {
  const { data: _bytes, ...meta } = record;
  return { ...meta, metadata: isPlainRecord(meta.metadata) ? { ...meta.metadata } : {} };
}

export function createMemoryArtifactBackend(): ArtifactStorageBackend {
  const buckets = new Map<string, StoredArtifact[]>();

  return {
    put(record) {
      if (!isPlainRecord(record) || typeof record.key !== 'string') {
        throw new ValdevraArtifactError('INVALID_ARTIFACT', 'Artifact record must be an object with a string key');
      }
      const list = buckets.get(record.key) ?? [];
      list.push({ ...record, data: new Uint8Array(record.data) });
      buckets.set(record.key, list);
    },
    get(key, version) {
      const list = buckets.get(key);
      if (!list || list.length === 0) return null;
      const target =
        version !== undefined
          ? list.find((item) => item.version === version) ?? null
          : list[list.length - 1];
      return target ? { ...target, data: new Uint8Array(target.data) } : null;
    },
    listVersions(key) {
      return (buckets.get(key) ?? []).map(toMetaOnly);
    },
    listAll() {
      const out: ArtifactRecordMetadata[] = [];
      for (const list of buckets.values()) {
        for (const item of list) out.push(toMetaOnly(item));
      }
      return out;
    },
    delete(key, version) {
      const list = buckets.get(key);
      if (!list || list.length === 0) return 0;
      if (version === undefined) {
        const count = list.length;
        buckets.delete(key);
        return count;
      }
      const next = list.filter((item) => item.version !== version);
      const removed = list.length - next.length;
      if (next.length === 0) buckets.delete(key);
      else buckets.set(key, next);
      return removed;
    },
  };
}

async function importArtifactHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    utf8.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export interface SignedArtifactClaims {
  key: string;
  actorId: string;
  version?: number;
  exp: number;
}

export interface ArtifactStoreOptions {
  backend?: ArtifactStorageBackend;
  maxBytesPerArtifact?: number;
  maxTotalBytes?: number;
  signingSecret?: string;
}

function normalizePositiveInt(value: number | undefined, fallback: number, min = 1): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) {
    return Math.max(min, fallback);
  }
  return Math.max(min, Math.floor(value));
}

function assertValidArtifactVersion(version: number | undefined): void {
  if (version !== undefined && (!Number.isInteger(version) || version < 1)) {
    throw new ValdevraArtifactError('INVALID_VERSION', 'Artifact version must be a positive integer');
  }
}

function sanitizeArtifactJson<T>(
  value: T,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet()
): T {
  if (depth > 32) throw new RangeError('Artifact JSON exceeds maximum nesting depth');
  if (value === null || typeof value !== 'object') return value;
  if (ancestors.has(value)) {
    throw new TypeError('Circular reference detected in artifact JSON');
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeArtifactJson(item, depth + 1, ancestors)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_META_KEYS.has(k)) continue;
      setOwn(clean, k, sanitizeArtifactJson(v, depth + 1, ancestors));
    }
    return clean as T;
  } finally {
    ancestors.delete(value);
  }
}

function sanitizeArtifactMetadata(
  input: Record<string, string | number | boolean> | undefined
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [k, v] of Object.entries(input)) {
    if (UNSAFE_META_KEYS.has(k)) continue;
    setOwn(out, k, v);
  }
  return out;
}

const MAX_ARTIFACT_DATE_MS = 8_640_000_000_000_000;
const MAX_ARTIFACT_EPOCH_SECONDS = Math.floor(MAX_ARTIFACT_DATE_MS / 1000);

export function createArtifactStore(options: ArtifactStoreOptions = {}) {
  const safeOptions = isPlainRecord(options) ? (options as ArtifactStoreOptions) : {};
  const backend = safeOptions.backend ?? createMemoryArtifactBackend();
  const maxBytesPerArtifact = normalizePositiveInt(safeOptions.maxBytesPerArtifact, 10 * 1024 * 1024);
  const maxTotalBytes = normalizePositiveInt(safeOptions.maxTotalBytes, 100 * 1024 * 1024);
  const defaultSigningSecret =
    typeof safeOptions.signingSecret === 'string' ? safeOptions.signingSecret.trim() : '';

  function assertSafeArtifactKey(rawKey: string): string {
    if (typeof rawKey !== 'string') {
      throw new ValdevraArtifactError('INVALID_KEY', `Invalid or unsafe artifact key: "${toSafeString(rawKey)}"`);
    }
    const rawStr = rawKey;
    if (CONTROL_CHAR_RE.test(rawStr)) {
      throw new ValdevraArtifactError('INVALID_KEY', `Invalid or unsafe artifact key: "${rawKey}"`);
    }
    const trimmed = rawStr.trim();
    if (
      !trimmed ||
      trimmed.includes('\\') ||
      /%(?:00|2e|2f|5c)/i.test(trimmed)
    ) {
      throw new ValdevraArtifactError('INVALID_KEY', `Invalid or unsafe artifact key: "${rawKey}"`);
    }
    let decoded = trimmed;
    let converged = false;
    for (let i = 0; i < 8; i++) {
      let next: string;
      try {
        next = decodeURIComponent(decoded);
      } catch {
        throw new ValdevraArtifactError('INVALID_KEY', `Invalid or unsafe artifact key encoding: "${rawKey}"`);
      }
      if (next === decoded) {
        converged = true;
        break;
      }
      decoded = next;
    }
    if (!converged || /[\x00-\x1f\x7f\\]/.test(decoded) || /%(?:00|2e|2f|5c)/i.test(decoded)) {
      throw new ValdevraArtifactError('INVALID_KEY', `Invalid or unsafe artifact key: "${rawKey}"`);
    }
    const rawSegments = trimmed.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    const decodedSegments = decoded.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    if (
      rawSegments.length === 0 ||
      decodedSegments.length === 0 ||
      rawSegments.some((seg) => seg === '.' || seg === '..') ||
      decodedSegments.some((seg) => seg === '.' || seg === '..')
    ) {
      throw new ValdevraArtifactError('INVALID_KEY', `Artifact key contains unsafe path segments: "${rawKey}"`);
    }
    return trimmed;
  }

  function assertNotExpired(meta: ArtifactRecordMetadata): boolean {
    return isIsoExpired(meta.expiresAt);
  }

  async function save(input: {
    key: string;
    ownerId: string;
    sessionId?: string;
    contentType?: string;
    data: Uint8Array | string;
    metadata?: Record<string, string | number | boolean>;
    ttlSeconds?: number;
  }): Promise<ArtifactRecordMetadata> {
    if (!isPlainRecord(input)) {
      throw new ValdevraArtifactError('INVALID_ARTIFACT', 'Artifact save() input must be an object');
    }
    const key = assertSafeArtifactKey(input.key);
    if (typeof input.ownerId !== 'string' || !input.ownerId.trim()) {
      throw new ValdevraArtifactError('INVALID_OWNER', 'Artifact ownerId must be non-empty');
    }
    if (
      input.ttlSeconds !== undefined &&
      (!Number.isFinite(input.ttlSeconds) || input.ttlSeconds < 0)
    ) {
      throw new ValdevraArtifactError('INVALID_TTL', 'Artifact ttlSeconds must be a non-negative finite number');
    }
    if (typeof input.data !== 'string' && !(input.data instanceof Uint8Array)) {
      throw new ValdevraArtifactError('INVALID_DATA', 'Artifact data must be a string or Uint8Array');
    }
    if (typeof input.contentType === 'string' && CONTROL_CHAR_RE.test(input.contentType)) {
      throw new ValdevraArtifactError('INVALID_ARTIFACT', 'Artifact contentType contains invalid control characters');
    }
    if (typeof input.sessionId === 'string' && CONTROL_CHAR_RE.test(input.sessionId)) {
      throw new ValdevraArtifactError('INVALID_ARTIFACT', 'Artifact sessionId contains invalid control characters');
    }

    const bytes =
      typeof input.data === 'string' ? utf8.encode(input.data) : input.data;

    if (bytes.byteLength > maxBytesPerArtifact) {
      throw new ValdevraArtifactError(
        'ARTIFACT_TOO_LARGE',
        `Artifact "${key}" (${bytes.byteLength}B) exceeds per-artifact quota (${maxBytesPerArtifact}B)`
      );
    }

    const all = await backend.listAll();
    const currentTotal = all
      .filter((m) => !assertNotExpired(m))
      .reduce((sum, m) => sum + (Number.isFinite(m.sizeBytes) && m.sizeBytes > 0 ? m.sizeBytes : 0), 0);
    if (currentTotal + bytes.byteLength > maxTotalBytes) {
      throw new ValdevraArtifactError(
        'STORAGE_QUOTA_EXCEEDED',
        `Saving "${key}" would exceed total artifact quota (${maxTotalBytes}B)`
      );
    }

    const versions = await backend.listVersions(key);
    const nextVersion = versions.reduce((max, item) => (item.version > max ? item.version : max), 0) + 1;
    const digestSha256 = await computeSha256Hex(bytes);
    let expiresAt: string | null = null;
    if (input.ttlSeconds !== undefined && input.ttlSeconds > 0) {
      expiresAt = toSafeIso(Date.now() + input.ttlSeconds * 1000);
      if (expiresAt === null) {
        throw new ValdevraArtifactError('INVALID_TTL', 'Artifact ttlSeconds exceeds maximum representable timestamp');
      }
    }

    const cleanSessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : '';
    const record: StoredArtifact = {
      key,
      version: nextVersion,
      ownerId: input.ownerId.trim(),
      ...(cleanSessionId ? { sessionId: cleanSessionId } : {}),
      contentType:
        typeof input.contentType === 'string' && input.contentType.trim()
          ? input.contentType.trim()
          : 'application/octet-stream',
      sizeBytes: bytes.byteLength,
      digestSha256,
      metadata: sanitizeArtifactMetadata(input.metadata),
      createdAt: new Date().toISOString(),
      expiresAt,
      data: bytes,
    };

    await backend.put(record);
    return toMetaOnly(record);
  }

  async function load(
    key: string,
    optionsOrVersion?: number | { version?: number; actorId?: string }
  ): Promise<StoredArtifact | null> {
    const safeKey = assertSafeArtifactKey(key);
    const optObj = isPlainRecord(optionsOrVersion)
      ? (optionsOrVersion as { version?: number; actorId?: string })
      : undefined;
    const version =
      typeof optionsOrVersion === 'number' ? optionsOrVersion : optObj?.version;
    assertValidArtifactVersion(version);
    const actorId = optObj?.actorId;

    const found = await backend.get(safeKey, version);
    if (!found) return null;
    if (assertNotExpired(found)) {
      await backend.delete(safeKey, found.version);
      return null;
    }
    if (actorId !== undefined && found.ownerId !== actorId) {
      throw new ValdevraArtifactError(
        'FORBIDDEN',
        `Actor "${toSafeString(actorId)}" does not own artifact "${safeKey}"`
      );
    }
    return found;
  }

  async function openReadStream(
    key: string,
    opts: { version?: number; actorId?: string; chunkSize?: number } = {}
  ): Promise<ReadableStream<Uint8Array> | null> {
    const safeOpts = isPlainRecord(opts)
      ? (opts as { version?: number; actorId?: string; chunkSize?: number })
      : {};
    const artifact = await load(key, { version: safeOpts.version, actorId: safeOpts.actorId });
    if (!artifact) return null;
    const chunkSize = normalizePositiveInt(safeOpts.chunkSize, 64 * 1024, 256);
    let offset = 0;
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= artifact.data.byteLength) {
          controller.close();
          return;
        }
        const slice = artifact.data.subarray(offset, offset + chunkSize);
        offset += slice.byteLength;
        controller.enqueue(slice);
      },
    });
  }

  async function listByOwner(ownerId: string): Promise<ArtifactRecordMetadata[]> {
    if (typeof ownerId !== 'string' || !ownerId) return [];
    const all = await backend.listAll();
    return all.filter((m) => m.ownerId === ownerId && !assertNotExpired(m));
  }

  async function purgeExpired(): Promise<number> {
    const all = await backend.listAll();
    let purged = 0;
    for (const item of all) {
      if (assertNotExpired(item)) {
        purged += await backend.delete(item.key, item.version);
      }
    }
    return purged;
  }

  async function createSignedAccessToken(input: {
    key: string;
    actorId: string;
    version?: number;
    ttlSeconds?: number;
    secret?: string;
  }): Promise<string> {
    if (!isPlainRecord(input)) {
      throw new ValdevraArtifactError('INVALID_TOKEN_INPUT', 'Signed token input must be an object');
    }
    const secret =
      (typeof input.secret === 'string' ? input.secret.trim() : '') || defaultSigningSecret;
    if (!secret) {
      throw new ValdevraArtifactError('SIGNING_SECRET_REQUIRED', 'Signing secret is required for signed access URLs');
    }
    const safeKey = assertSafeArtifactKey(input.key);
    const actorId = typeof input.actorId === 'string' ? input.actorId.trim() : '';
    if (!actorId) {
      throw new ValdevraArtifactError('INVALID_ACTOR', 'Artifact signed token actorId must be non-empty');
    }
    const rawTtl = input.ttlSeconds ?? 300;
    if (!Number.isFinite(rawTtl)) {
      throw new ValdevraArtifactError('INVALID_TTL', 'Signed token ttlSeconds must be a finite number');
    }
    assertValidArtifactVersion(input.version);
    const ttl = Math.max(1, Math.floor(rawTtl));
    const exp = Math.floor(Date.now() / 1000) + ttl;
    if (!Number.isFinite(exp) || exp > MAX_ARTIFACT_EPOCH_SECONDS) {
      throw new ValdevraArtifactError('INVALID_TTL', 'Signed token ttlSeconds exceeds maximum representable timestamp');
    }
    const claims: SignedArtifactClaims = {
      key: safeKey,
      actorId,
      ...(input.version !== undefined ? { version: input.version } : {}),
      exp,
    };
    const payload = toBase64UrlBytes(utf8.encode(JSON.stringify(claims)));
    const cryptoKey = await importArtifactHmacKey(secret);
    const sigBuf = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, utf8.encode(payload));
    return `${payload}.${toBase64UrlBytes(new Uint8Array(sigBuf))}`;
  }

  async function verifySignedAccessToken(
    token: string,
    secretOverride?: string
  ): Promise<SignedArtifactClaims | null> {
    const secret =
      (typeof secretOverride === 'string' ? secretOverride.trim() : '') || defaultSigningSecret;
    if (!secret || typeof token !== 'string') return null;
    const dotIdx = token.lastIndexOf('.');
    if (dotIdx <= 0) return null;
    const payload = token.slice(0, dotIdx);
    const providedSig = fromBase64UrlBytes(token.slice(dotIdx + 1));
    if (!providedSig) return null;

    const cryptoKey = await importArtifactHmacKey(secret);
    const expectedBuf = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, utf8.encode(payload));
    if (!timingSafeEqual(providedSig, new Uint8Array(expectedBuf))) return null;

    const payloadBytes = fromBase64UrlBytes(payload);
    if (!payloadBytes) return null;
    try {
      const parsed = sanitizeArtifactJson(
        JSON.parse(utf8Dec.decode(payloadBytes))
      ) as SignedArtifactClaims;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        typeof parsed.key !== 'string' ||
        typeof parsed.actorId !== 'string' ||
        !parsed.actorId.trim() ||
        typeof parsed.exp !== 'number' ||
        !Number.isFinite(parsed.exp)
      ) {
        return null;
      }
      if (
        parsed.version !== undefined &&
        (typeof parsed.version !== 'number' || !Number.isInteger(parsed.version) || parsed.version < 1)
      ) {
        return null;
      }
      assertSafeArtifactKey(parsed.key);
      if (Math.floor(Date.now() / 1000) >= parsed.exp) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async function createSignedAccessUrl(input: {
    baseUrl: string;
    key: string;
    actorId: string;
    version?: number;
    ttlSeconds?: number;
    secret?: string;
  }): Promise<string> {
    if (!isPlainRecord(input)) {
      throw new ValdevraArtifactError('INVALID_URL', 'Signed artifact URL input must be an object');
    }
    const safeKey = assertSafeArtifactKey(input.key);
    const token = await createSignedAccessToken({ ...input, key: safeKey });
    const rawBaseUrl = typeof input.baseUrl === 'string' ? input.baseUrl : '';
    const trimmedBaseUrl = rawBaseUrl.trim();
    if (CONTROL_CHAR_RE.test(rawBaseUrl) || !HTTP_HIER_RE.test(trimmedBaseUrl)) {
      throw new ValdevraArtifactError('INVALID_URL', 'Signed artifact baseUrl must use http or https protocol');
    }
    let url: URL;
    try {
      url = new URL(trimmedBaseUrl);
    } catch {
      throw new ValdevraArtifactError('INVALID_URL', 'Signed artifact baseUrl must be a valid URL');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new ValdevraArtifactError('INVALID_URL', 'Signed artifact baseUrl must use http or https protocol');
    }
    if (url.username || url.password) {
      throw new ValdevraArtifactError('INVALID_URL', 'Signed artifact baseUrl must not contain embedded credentials');
    }
    url.searchParams.set('artifact', safeKey);
    url.searchParams.set('token', token);
    return url.toString();
  }

  async function loadWithToken(token: string, secretOverride?: string): Promise<StoredArtifact | null> {
    const claims = await verifySignedAccessToken(token, secretOverride);
    if (!claims) {
      throw new ValdevraArtifactError('INVALID_TOKEN', 'Artifact signed access token is invalid or expired');
    }
    return load(claims.key, { version: claims.version, actorId: claims.actorId });
  }

  return {
    save,
    load,
    openReadStream,
    listVersions: (key: string) => backend.listVersions(assertSafeArtifactKey(key)),
    listByOwner,
    delete: (key: string, version?: number) => {
      assertValidArtifactVersion(version);
      return backend.delete(assertSafeArtifactKey(key), version);
    },
    purgeExpired,
    createSignedAccessToken,
    verifySignedAccessToken,
    createSignedAccessUrl,
    loadWithToken,
  };
}

