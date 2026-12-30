import {
  fromBase64Url,
  timingSafeEqualBytes as constantTimeEquals,
  toBase64Url,
  toHex,
} from './cryptoInternals.ts';
import {
  CONTROL_CHAR_RE,
  HTTP_HIER_RE,
  UNSAFE_KEYS as UNSAFE_STORAGE_META_KEYS,
} from './htmlInternals.ts';
import {
  formatErrorMessage,
  isContentLengthExceeded,
  isIsoExpired,
  isPlainObject as isPlainRecord,
  MAX_SAFE_TIMER_MS,
  setOwn as defineSafeProp,
  stringifyJsonStrict,
  toSafeIso,
  toSafeString,
  utf8,
  utf8Dec,
} from './runtimeInternals.ts';
import { matchesIfNoneMatch } from './ssr.ts';
import type {
  ArtifactRecordMetadata,
  ArtifactStorageBackend,
  StoredArtifact,
} from './artifacts.ts';
import {
  detectMimeFromMagicBytes,
  resolveSafePath,
  sanitizeFilename,
  validateUploadFile,
} from './security.ts';

export type StorageErrorCode =
  | 'INVALID_KEY'
  | 'INVALID_CONFIG'
  | 'VALIDATION_FAILED'
  | 'MIME_REJECTED'
  | 'SIZE_LIMIT_EXCEEDED'
  | 'QUOTA_EXCEEDED'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'INVALID_TOKEN'
  | 'TOKEN_REPLAYED'
  | 'DISK_NOT_FOUND'
  | 'DISK_CLOSED'
  | 'RANGE_NOT_SATISFIABLE'
  | 'IO_ERROR';

export class ValdevraStorageError extends Error {
  readonly code: StorageErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: StorageErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ValdevraStorageError';
    this.code = code;
    this.statusCode = statusCode;
    if (details) this.details = details;
  }
}

export type StorageAcl = 'private' | 'public-read' | 'authenticated' | 'owner-only';

export type StorageBackendKind = 'memory' | 'local' | 's3' | 'gcs' | 'artifact-bridge' | 'custom';

export interface StorageObjectMetadata {
  key: string;
  sizeBytes: number;
  contentType: string;
  etag: string;
  sha256: string;
  acl: StorageAcl;
  ownerId?: string;
  tenantId?: string;
  allowedActors?: string[];
  customMetadata: Record<string, string | number | boolean>;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}

export interface StorageObject extends StorageObjectMetadata {
  data: Uint8Array;
}

export interface StorageByteRange {
  start: number;
  end?: number;
}

export interface StorageStreamResult {
  metadata: StorageObjectMetadata;
  stream: ReadableStream<Uint8Array>;
  range?: {
    start: number;
    end: number;
    total: number;
  };
}

export interface StorageListOptions {
  prefix?: string;
  cursor?: string;
  limit?: number;
  includeExpired?: boolean;
}

export interface StorageListResult {
  objects: StorageObjectMetadata[];
  cursor: string | null;
  truncated: boolean;
}

export interface ObjectStoragePutInput {
  key: string;
  data: Uint8Array;
  contentType: string;
  etag: string;
  sha256: string;
  acl: StorageAcl;
  ownerId?: string;
  tenantId?: string;
  allowedActors?: string[];
  customMetadata?: Record<string, string | number | boolean>;
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string | null;
}

export interface ObjectStorageStreamPutInput
  extends Omit<ObjectStoragePutInput, 'data' | 'etag' | 'sha256'> {
  maxBytes?: number;
}

export interface ObjectStorageAdapter {
  readonly name: string;
  readonly kind: StorageBackendKind;
  put(input: ObjectStoragePutInput): Promise<StorageObjectMetadata>;
  putStream?(
    stream: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>,
    input: ObjectStorageStreamPutInput
  ): Promise<StorageObjectMetadata>;
  get(key: string): Promise<StorageObject | null>;
  getStream?(key: string, range?: StorageByteRange): Promise<StorageStreamResult | null>;
  head(key: string): Promise<StorageObjectMetadata | null>;
  exists(key: string): Promise<boolean>;
  list(options?: StorageListOptions): Promise<StorageListResult>;
  delete(key: string): Promise<boolean>;
  deleteMany?(keys: string[]): Promise<number>;
  copy?(
    sourceKey: string,
    destinationKey: string,
    overrides?: Partial<
      Pick<
        StorageObjectMetadata,
        'acl' | 'ownerId' | 'tenantId' | 'allowedActors' | 'customMetadata' | 'expiresAt'
      >
    >
  ): Promise<StorageObjectMetadata>;
  updateMetadata?(
    key: string,
    patch: {
      acl?: StorageAcl;
      allowedActors?: string[];
      customMetadata?: Record<string, string | number | boolean>;
      expiresAt?: string | null;
    }
  ): Promise<StorageObjectMetadata | null>;
  getNativeSignedUrl?(
    key: string,
    options: { method: 'GET' | 'PUT'; expiresSeconds: number; contentType?: string }
  ): Promise<string | null>;
  ping?(): Promise<void>;
  close?(): Promise<void> | void;
}

export interface StorageAccessContext {
  actorId?: string;
  tenantId?: string;
  roles?: string[];
  action?: 'read' | 'write' | 'delete' | 'list' | 'sign';
}

export type StorageAuthorizeHook = (
  action: 'read' | 'write' | 'delete' | 'list' | 'sign',
  context: StorageAccessContext,
  target: StorageObjectMetadata | { key: string; ownerId?: string; tenantId?: string; acl?: StorageAcl }
) => Promise<boolean> | boolean;

export interface StorageValidationPolicy {
  maxFileSizeBytes?: number;
  maxTotalBytes?: number;
  allowedMimeTypes?: string[];
  blockedMimeTypes?: string[];
  blockedExtensions?: string[];
  requireMagicByteMatch?: boolean;
}

export interface StorageLifecycleRule {
  id: string;
  prefix?: string;
  maxAgeSeconds: number;
  action?: 'delete';
}

export interface StorageDiskOptions {
  name?: string;
  adapter?: ObjectStorageAdapter;
  defaultAcl?: StorageAcl;
  signingSecret?: string;
  validation?: StorageValidationPolicy;
  lifecycleRules?: StorageLifecycleRule[];
  authorize?: StorageAuthorizeHook;
  defaultSignedUrlTtlSeconds?: number;
  chunkSizeBytes?: number;
}

export interface StoragePutOptions {
  key: string;
  data: Uint8Array | string | ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>;
  filename?: string;
  contentType?: string;
  acl?: StorageAcl;
  ownerId?: string;
  tenantId?: string;
  allowedActors?: string[];
  metadata?: Record<string, string | number | boolean>;
  ttlSeconds?: number;
  expiresAt?: string | null;
  actorId?: string;
  skipValidation?: boolean;
}

export interface StorageUploadFileInput {
  key?: string;
  prefix?: string;
  filename: string;
  bytes: Uint8Array;
  declaredMime?: string;
  acl?: StorageAcl;
  ownerId?: string;
  tenantId?: string;
  allowedActors?: string[];
  metadata?: Record<string, string | number | boolean>;
  ttlSeconds?: number;
  actorId?: string;
}

export interface StorageSignedUrlOptions {
  key: string;
  baseUrl?: string;
  action?: 'read' | 'write';
  actorId?: string;
  tenantId?: string;
  ttlSeconds?: number;
  maxBytes?: number;
  allowedMimeTypes?: string[];
  contentType?: string;
  contentDisposition?: 'inline' | 'attachment';
  filename?: string;
  singleUse?: boolean;
  native?: boolean;
  secret?: string;
}

export interface SignedStorageClaims {
  v: 1;
  disk: string;
  key: string;
  action: 'read' | 'write';
  jti: string;
  exp: number;
  actorId?: string;
  tenantId?: string;
  maxBytes?: number;
  allowedMimeTypes?: string[];
  contentType?: string;
  contentDisposition?: 'inline' | 'attachment';
  filename?: string;
  singleUse?: boolean;
}

export interface StorageSignedUrlResult {
  url: string;
  token: string;
  expiresAt: string;
  native: boolean;
  claims: SignedStorageClaims | null;
}

export interface StorageServeOptions {
  actor?: StorageAccessContext;
  disposition?: 'inline' | 'attachment';
  filename?: string;
  cacheControl?: string;
  skipAuth?: boolean;
}

export interface StorageLifecycleReport {
  expiredDeleted: number;
  ruleDeleted: number;
  freedBytes: number;
  ranAt: string;
}

export interface StorageDiagnostics {
  name: string;
  kind: StorageBackendKind;
  closed: boolean;
  objectCount: number;
  totalBytes: number;
  quotaBytes: number | null;
  utilizationRatio: number | null;
  avgLatencyMs: number;
  operations: {
    puts: number;
    gets: number;
    streams: number;
    heads: number;
    lists: number;
    deletes: number;
    copies: number;
    signedUrlsIssued: number;
    quotaRejections: number;
    validationRejections: number;
    authDenials: number;
    errors: number;
  };
  lifecycleRuns: number;
}

export type StorageHealthStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface StorageHealthReport {
  status: StorageHealthStatus;
  disk: string;
  kind: StorageBackendKind;
  latencyMs: number;
  objectCount?: number;
  totalBytes?: number;
  utilizationRatio?: number | null;
  message: string;
  checkedAt: string;
}

export interface StorageHealthOptions {
  timeoutMs?: number;
  roundtripTest?: boolean;
  degradedUtilizationThreshold?: number;
}

export interface StorageDisk {
  readonly name: string;
  readonly kind: StorageBackendKind;
  readonly adapter: ObjectStorageAdapter;
  put(input: StoragePutOptions): Promise<StorageObjectMetadata>;
  putStream(
    key: string,
    stream: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>,
    options?: Omit<StoragePutOptions, 'key' | 'data'>
  ): Promise<StorageObjectMetadata>;
  uploadFile(input: StorageUploadFileInput): Promise<StorageObjectMetadata>;
  get(key: string, context?: StorageAccessContext): Promise<StorageObject | null>;
  getStream(
    key: string,
    options?: StorageAccessContext & { range?: StorageByteRange }
  ): Promise<StorageStreamResult | null>;
  head(key: string, context?: StorageAccessContext): Promise<StorageObjectMetadata | null>;
  exists(key: string, context?: StorageAccessContext): Promise<boolean>;
  list(options?: StorageListOptions & { context?: StorageAccessContext }): Promise<StorageListResult>;
  delete(key: string, context?: StorageAccessContext): Promise<boolean>;
  deleteMany(keys: string[], context?: StorageAccessContext): Promise<number>;
  deletePrefix(prefix: string, context?: StorageAccessContext): Promise<number>;
  copy(
    sourceKey: string,
    destinationKey: string,
    options?: {
      context?: StorageAccessContext;
      acl?: StorageAcl;
      ownerId?: string;
      tenantId?: string;
      metadata?: Record<string, string | number | boolean>;
      ttlSeconds?: number;
    }
  ): Promise<StorageObjectMetadata>;
  move(
    sourceKey: string,
    destinationKey: string,
    options?: {
      context?: StorageAccessContext;
      acl?: StorageAcl;
      ownerId?: string;
      tenantId?: string;
      metadata?: Record<string, string | number | boolean>;
      ttlSeconds?: number;
    }
  ): Promise<StorageObjectMetadata>;
  updateMetadata(
    key: string,
    patch: {
      acl?: StorageAcl;
      allowedActors?: string[];
      metadata?: Record<string, string | number | boolean>;
      ttlSeconds?: number | null;
    },
    context?: StorageAccessContext
  ): Promise<StorageObjectMetadata | null>;
  createSignedUrl(options: StorageSignedUrlOptions): Promise<StorageSignedUrlResult>;
  verifySignedToken(
    token: string,
    options?: { expectedAction?: 'read' | 'write'; expectedKey?: string; consume?: boolean; secret?: string }
  ): Promise<SignedStorageClaims | null>;
  verifySignedUrl(
    url: string | URL,
    options?: { expectedAction?: 'read' | 'write'; consume?: boolean; secret?: string }
  ): Promise<SignedStorageClaims | null>;
  serveDownloadResponse(
    request: Request,
    key: string,
    options?: StorageServeOptions
  ): Promise<Response>;
  createHttpHandler(options?: {
    basePath?: string;
    resolveActor?: (request: Request) => Promise<StorageAccessContext | undefined> | StorageAccessContext | undefined;
    allowDirectAuthenticatedRoutes?: boolean;
  }): (request: Request) => Promise<Response>;
  pruneExpired(): Promise<{ deleted: number; freedBytes: number }>;
  runLifecycle(): Promise<StorageLifecycleReport>;
  getDiagnostics(): Promise<StorageDiagnostics>;
  checkHealth(options?: StorageHealthOptions): Promise<StorageHealthReport>;
  close(): Promise<void>;
  dispose(): Promise<void>;
}

export interface StorageRegistry {
  register(name: string, disk: StorageDisk, options?: { default?: boolean }): StorageRegistry;
  get(name?: string): StorageDisk | undefined;
  require(name?: string): StorageDisk;
  has(name: string): boolean;
  list(): Array<{ name: string; kind: StorageBackendKind; isDefault: boolean }>;
  setDefault(name: string): StorageRegistry;
  unregister(name: string): boolean;
  checkAllHealth(options?: StorageHealthOptions): Promise<{
    status: StorageHealthStatus;
    disks: Record<string, StorageHealthReport>;
    checkedAt: string;
  }>;
  closeAll(): Promise<void>;
  dispose(): Promise<void>;
}

export interface LocalStorageFsLike {
  mkdir(path: string, options?: { recursive?: boolean }): Promise<unknown>;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array | string): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
  unlink(path: string): Promise<void>;
  stat(path: string): Promise<{ size: number; isFile(): boolean; isDirectory(): boolean; mtimeMs: number }>;
  readdir(
    path: string,
    options?: { withFileTypes: true }
  ): Promise<Array<{ name: string; isFile(): boolean; isDirectory(): boolean }>>;
  rmdir?(path: string): Promise<void>;
  rm?(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  open?(
    path: string,
    flags: string
  ): Promise<{
    read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
    write?(buffer: Uint8Array, offset?: number, length?: number, position?: number | null): Promise<{ bytesWritten: number }>;
    close(): Promise<void>;
  }>;
}

export interface LocalStorageAdapterOptions {
  name?: string;
  rootDir: string;
  metaDirName?: string;
  chunkSizeBytes?: number;
  fs?: LocalStorageFsLike;
}

const DEFAULT_META_DIR = '.valdevra-meta';
const DEFAULT_CHUNK_SIZE = 64 * 1024;
const BLOCKED_DEFAULT_EXTENSIONS = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'sh',
  'bash',
  'ps1',
  'msi',
  'php',
  'jsp',
  'asp',
  'aspx',
  'cgi',
  'com',
  'scr',
]);

function attachAsyncDispose<T extends object>(target: T, disposeFn: () => Promise<void>): T {
  const asyncDisposeSymbol = (Symbol as { asyncDispose?: symbol }).asyncDispose;
  if (asyncDisposeSymbol) {
    Object.defineProperty(target, asyncDisposeSymbol, {
      value: disposeFn,
      configurable: true,
      enumerable: false,
      writable: false,
    });
  }
  return target;
}

async function computeSha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return toHex(new Uint8Array(digest));
}

function formatWeakOrStrongEtag(sha256: string): string {
  return `"${sha256.slice(0, 32)}"`;
}

function randomTokenHex(byteCount = 12): string {
  const buf = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(buf);
  return toHex(buf);
}


function sanitizeStorageJson<T>(
  value: T,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): T {
  if (depth > 32) {
    throw new RangeError('Storage JSON exceeds maximum nesting depth');
  }
  if (value === null || typeof value !== 'object') return value;
  const obj = value as object;
  if (seen.has(obj)) {
    throw new RangeError('Circular reference detected in storage JSON');
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeStorageJson(item, depth + 1, seen)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_STORAGE_META_KEYS.has(k)) continue;
      defineSafeProp(clean, k, sanitizeStorageJson(v, depth + 1, seen));
    }
    return clean as T;
  } finally {
    seen.delete(obj);
  }
}

function sanitizeCustomMetadata(
  raw?: Record<string, string | number | boolean> | null
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  for (const [k, v] of Object.entries(raw)) {
    if (!k || UNSAFE_STORAGE_META_KEYS.has(k)) continue;
    defineSafeProp(clean, k, v);
  }
  return clean;
}

function normalizePositiveStorageInt(
  value: number | undefined,
  fallback: number,
  min = 1
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(min, Math.floor(fallback));
  }
  const n = Math.floor(value);
  return n >= min ? n : Math.max(min, Math.floor(fallback));
}

function normalizeStorageListLimit(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) {
    return 100;
  }
  return Math.max(1, Math.min(1000, Math.floor(value)));
}


function cloneMeta(meta: StorageObjectMetadata): StorageObjectMetadata {
  return {
    ...meta,
    ...(meta.allowedActors ? { allowedActors: [...meta.allowedActors] } : {}),
    customMetadata: sanitizeCustomMetadata(meta.customMetadata),
  };
}

function isObjectExpired(meta: Pick<StorageObjectMetadata, 'expiresAt'>, nowMs = Date.now()): boolean {
  return isIsoExpired(meta.expiresAt, nowMs);
}

function normalizeMime(raw: string | undefined | null): string {
  if (!raw) return 'application/octet-stream';
  return raw.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
}

function getFileExtension(keyOrName: string): string {
  const base = keyOrName.split('/').pop() ?? '';
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

function parseRangeHeader(
  headerValue: string,
  totalSize: number
): { start: number; end: number } | 'unsatisfiable' | null {
  if (CONTROL_CHAR_RE.test(headerValue)) return null;
  const match = headerValue.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if (!match) return null;
  if (totalSize <= 0) return 'unsatisfiable';
  const rawStart = match[1];
  const rawEnd = match[2];
  if (!rawStart && !rawEnd) return 'unsatisfiable';

  let start = 0;
  let end = totalSize - 1;
  if (!rawStart) {
    const suffixLength = Number(rawEnd);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return 'unsatisfiable';
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number(rawStart);
    if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) return 'unsatisfiable';
    if (rawEnd) {
      end = Number(rawEnd);
      if (!Number.isSafeInteger(end) || end < start) return 'unsatisfiable';
      end = Math.min(end, totalSize - 1);
    }
  }
  return { start, end };
}

function sliceToStream(
  bytes: Uint8Array,
  range?: StorageByteRange,
  chunkSize = DEFAULT_CHUNK_SIZE
): { stream: ReadableStream<Uint8Array>; resolvedRange?: { start: number; end: number; total: number } } {
  const total = bytes.byteLength;
  const rawStart = range && Number.isFinite(range.start) ? Math.floor(range.start) : 0;
  const rawEnd =
    range && range.end !== undefined && Number.isFinite(range.end)
      ? Math.floor(range.end)
      : total - 1;
  const start = range ? Math.max(0, rawStart) : 0;
  const end = range ? Math.min(total - 1, rawEnd) : Math.max(-1, total - 1);
  if (range && (start >= total || end < start) && total > 0) {
    throw new ValdevraStorageError(
      'RANGE_NOT_SATISFIABLE',
      `Requested byte range ${range.start}-${range.end ?? ''} out of bounds for size ${total}`,
      416
    );
  }
  const view = total === 0 ? bytes : bytes.subarray(start, end + 1);
  const step = normalizePositiveStorageInt(chunkSize, DEFAULT_CHUNK_SIZE, 256);
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= view.byteLength) {
        controller.close();
        return;
      }
      const chunk = new Uint8Array(view.subarray(offset, offset + step));
      offset += chunk.byteLength;
      controller.enqueue(chunk);
    },
  });
  return {
    stream,
    ...(range && total > 0 ? { resolvedRange: { start, end, total } } : {}),
  };
}

async function* iterateStreamChunks(
  source: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>
): AsyncGenerator<Uint8Array> {
  if (typeof (source as ReadableStream<Uint8Array>).getReader === 'function') {
    const reader = (source as ReadableStream<Uint8Array>).getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) yield value;
      }
    } finally {
      reader.releaseLock();
    }
    return;
  }
  for await (const chunk of source as AsyncIterable<Uint8Array>) {
    if (chunk && chunk.byteLength > 0) yield chunk;
  }
}

async function readStreamWithLimit(
  source: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>,
  maxBytes?: number
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of iterateStreamChunks(source)) {
    total += chunk.byteLength;
    if (maxBytes !== undefined && total > maxBytes) {
      throw new ValdevraStorageError(
        'SIZE_LIMIT_EXCEEDED',
        `Incoming stream exceeded maximum allowed size (${maxBytes}B)`,
        413,
        { maxBytes, receivedBytes: total }
      );
    }
    chunks.push(new Uint8Array(chunk));
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function normalizeStorageKey(rawKey: string, options: { allowPrefix?: boolean } = {}): string {
  if (typeof rawKey !== 'string') {
    throw new ValdevraStorageError('INVALID_KEY', 'Storage key must be a string', 400);
  }
  if (CONTROL_CHAR_RE.test(rawKey)) {
    throw new ValdevraStorageError('INVALID_KEY', `Storage key contains forbidden characters: "${rawKey}"`, 400);
  }
  const trimmed = rawKey.trim();
  if (!trimmed) {
    if (options.allowPrefix) return '';
    throw new ValdevraStorageError('INVALID_KEY', 'Storage key must be non-empty', 400);
  }
  if (trimmed.includes('\\') || /%00/i.test(trimmed)) {
    throw new ValdevraStorageError('INVALID_KEY', `Storage key contains forbidden characters: "${rawKey}"`, 400);
  }
  if (/^[a-zA-Z]:/.test(trimmed)) {
    throw new ValdevraStorageError('INVALID_KEY', `Drive-qualified storage key is forbidden: "${rawKey}"`, 400);
  }

  let decoded = trimmed;
  let converged = false;
  for (let i = 0; i < 8; i++) {
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      throw new ValdevraStorageError('INVALID_KEY', `Malformed percent-encoding in storage key: "${rawKey}"`, 400);
    }
    if (next === decoded) {
      converged = true;
      break;
    }
    decoded = next;
    if (/[\x00-\x1f\x7f\\]/.test(decoded)) {
      throw new ValdevraStorageError('INVALID_KEY', `Decoded storage key contains forbidden characters: "${rawKey}"`, 400);
    }
  }
  if (!converged) {
    throw new ValdevraStorageError('INVALID_KEY', `Max percent-encoding depth exceeded in storage key: "${rawKey}"`, 400);
  }

  const normalizedSlashes = decoded.replace(/^\/+|\/+$/g, '');
  if (!normalizedSlashes) {
    if (options.allowPrefix) return '';
    throw new ValdevraStorageError('INVALID_KEY', 'Storage key must be non-empty', 400);
  }

  const segments = normalizedSlashes.split('/').filter((s) => s.length > 0);
  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..' || s === DEFAULT_META_DIR)) {
    throw new ValdevraStorageError('INVALID_KEY', `Unsafe path segment in storage key: "${rawKey}"`, 403);
  }
  return segments.join('/');
}

export function createMemoryStorageAdapter(options: { name?: string; chunkSizeBytes?: number } = {}): ObjectStorageAdapter {
  const safeOptions = isPlainRecord(options) ? options : {};
  const name = typeof safeOptions.name === 'string' ? safeOptions.name.trim() || 'memory' : 'memory';
  const chunkSizeBytes = normalizePositiveStorageInt(safeOptions.chunkSizeBytes as number | undefined, DEFAULT_CHUNK_SIZE, 256);
  const store = new Map<string, StorageObject>();
  let closed = false;

  function ensureOpen() {
    if (closed) {
      throw new ValdevraStorageError('DISK_CLOSED', `Storage adapter "${name}" is closed`, 500);
    }
  }

  return {
    name,
    kind: 'memory',
    async put(input) {
      ensureOpen();
      if (!isPlainRecord(input)) {
        throw new ValdevraStorageError('VALIDATION_FAILED', 'Storage put input must be a plain object', 400);
      }
      const key = normalizeStorageKey(input.key);
      const now = new Date().toISOString();
      const existing = store.get(key);
      const copy = new Uint8Array(input.data);
      const record: StorageObject = {
        key,
        sizeBytes: copy.byteLength,
        contentType: normalizeMime(input.contentType),
        etag: input.etag,
        sha256: input.sha256,
        acl: input.acl,
        ...(input.ownerId ? { ownerId: input.ownerId } : {}),
        ...(input.tenantId ? { tenantId: input.tenantId } : {}),
        ...(input.allowedActors ? { allowedActors: [...input.allowedActors] } : {}),
        customMetadata: sanitizeCustomMetadata(input.customMetadata),
        createdAt: input.createdAt ?? existing?.createdAt ?? now,
        updatedAt: input.updatedAt ?? now,
        expiresAt: input.expiresAt ?? null,
        data: copy,
      };
      store.set(key, record);
      const { data: _data, ...meta } = record;
      return cloneMeta(meta);
    },
    async putStream(stream, input) {
      ensureOpen();
      const bytes = await readStreamWithLimit(stream, input.maxBytes);
      const sha256 = await computeSha256(bytes);
      return this.put({
        ...input,
        data: bytes,
        sha256,
        etag: formatWeakOrStrongEtag(sha256),
      });
    },
    async get(key) {
      ensureOpen();
      const cleanKey = normalizeStorageKey(key);
      const found = store.get(cleanKey);
      if (!found) return null;
      return { ...cloneMeta(found), data: new Uint8Array(found.data) };
    },
    async getStream(key, range) {
      ensureOpen();
      const found = await this.get(key);
      if (!found) return null;
      const { data: bytes, ...meta } = found;
      const sliced = sliceToStream(bytes, range, chunkSizeBytes);
      return {
        metadata: meta,
        stream: sliced.stream,
        ...(sliced.resolvedRange ? { range: sliced.resolvedRange } : {}),
      };
    },
    async head(key) {
      ensureOpen();
      const cleanKey = normalizeStorageKey(key);
      const found = store.get(cleanKey);
      if (!found) return null;
      const { data: _data, ...meta } = found;
      return cloneMeta(meta);
    },
    async exists(key) {
      ensureOpen();
      const cleanKey = normalizeStorageKey(key);
      const found = store.get(cleanKey);
      return Boolean(found && !isObjectExpired(found));
    },
    async list(listOptions = {}) {
      ensureOpen();
      const safeOpts = isPlainRecord(listOptions) ? listOptions : {};
      const cleanPrefix =
        typeof safeOpts.prefix === 'string' && safeOpts.prefix
          ? normalizeStorageKey(safeOpts.prefix, { allowPrefix: true })
          : '';
      const includeExpired = Boolean(safeOpts.includeExpired);
      const limit = normalizeStorageListLimit(safeOpts.limit as number | undefined);
      const nowMs = Date.now();

      const all = Array.from(store.values())
        .filter((item) => {
          if (!includeExpired && isObjectExpired(item, nowMs)) return false;
          if (!cleanPrefix) return true;
          return item.key === cleanPrefix || item.key.startsWith(`${cleanPrefix}/`) || item.key.startsWith(cleanPrefix);
        })
        .sort((a, b) => a.key.localeCompare(b.key))
        .map(({ data: _d, ...meta }) => cloneMeta(meta));

      const parsedCursor = typeof safeOpts.cursor === 'string' && safeOpts.cursor ? Number(safeOpts.cursor) : 0;
      const startIdx = Number.isFinite(parsedCursor) && parsedCursor > 0 ? Math.floor(parsedCursor) : 0;
      const page = all.slice(startIdx, startIdx + limit);
      const nextIdx = startIdx + page.length;
      const truncated = nextIdx < all.length;
      return {
        objects: page,
        cursor: truncated ? String(nextIdx) : null,
        truncated,
      };
    },
    async delete(key) {
      ensureOpen();
      const cleanKey = normalizeStorageKey(key);
      return store.delete(cleanKey);
    },
    async deleteMany(keys) {
      ensureOpen();
      if (!Array.isArray(keys)) {
        throw new ValdevraStorageError('VALIDATION_FAILED', 'deleteMany keys must be an array', 400);
      }
      let deleted = 0;
      for (const k of keys) {
        if (await this.delete(k)) deleted += 1;
      }
      return deleted;
    },
    async copy(sourceKey, destinationKey, overrides = {}) {
      ensureOpen();
      const src = await this.get(sourceKey);
      if (!src) {
        throw new ValdevraStorageError('NOT_FOUND', `Source object "${sourceKey}" not found`, 404);
      }
      const now = new Date().toISOString();
      return this.put({
        key: normalizeStorageKey(destinationKey),
        data: src.data,
        contentType: src.contentType,
        etag: src.etag,
        sha256: src.sha256,
        acl: overrides.acl ?? src.acl,
        ownerId: overrides.ownerId ?? src.ownerId,
        tenantId: overrides.tenantId ?? src.tenantId,
        allowedActors: overrides.allowedActors ?? src.allowedActors,
        customMetadata: overrides.customMetadata ?? src.customMetadata,
        createdAt: now,
        updatedAt: now,
        expiresAt: overrides.expiresAt !== undefined ? overrides.expiresAt : src.expiresAt,
      });
    },
    async updateMetadata(key, patch) {
      ensureOpen();
      const cleanKey = normalizeStorageKey(key);
      const existing = store.get(cleanKey);
      if (!existing) return null;
      if (patch.acl !== undefined) existing.acl = patch.acl;
      if (patch.allowedActors !== undefined) existing.allowedActors = [...patch.allowedActors];
      if (patch.customMetadata !== undefined) {
        existing.customMetadata = {
          ...existing.customMetadata,
          ...sanitizeCustomMetadata(patch.customMetadata),
        };
      }
      if (patch.expiresAt !== undefined) existing.expiresAt = patch.expiresAt;
      existing.updatedAt = new Date().toISOString();
      const { data: _data, ...meta } = existing;
      return cloneMeta(meta);
    },
    async ping() {
      ensureOpen();
    },
    close() {
      closed = true;
      store.clear();
    },
  };
}

let cachedNodeModules: {
  fs: LocalStorageFsLike;
  sep: string;
  resolve: (...parts: string[]) => string;
  dirname: (p: string) => string;
} | null = null;

async function resolveNodeFsRuntime(): Promise<{
  fs: LocalStorageFsLike;
  sep: string;
  resolve: (...parts: string[]) => string;
  dirname: (p: string) => string;
}> {
  if (cachedNodeModules) return cachedNodeModules;
  try {
    const loadBuiltin = (specifier: string): Promise<Record<string, unknown>> =>
      import(/* @vite-ignore */ specifier);
    const [fsPromises, pathMod] = await Promise.all([
      loadBuiltin('node:fs/promises'),
      loadBuiltin('node:path'),
    ]);
    cachedNodeModules = {
      fs: fsPromises as unknown as LocalStorageFsLike,
      sep: pathMod.sep as string,
      resolve: pathMod.resolve as (...parts: string[]) => string,
      dirname: pathMod.dirname as (p: string) => string,
    };
    return cachedNodeModules;
  } catch (err) {
    throw new ValdevraStorageError(
      'INVALID_CONFIG',
      `Local disk storage requires a Node.js filesystem runtime or an explicit fs adapter: ${
        formatErrorMessage(err)
      }`,
      500
    );
  }
}

export function createLocalStorageAdapter(options: LocalStorageAdapterOptions): ObjectStorageAdapter {
  if (!isPlainRecord(options)) {
    throw new ValdevraStorageError('INVALID_CONFIG', 'Local storage adapter options must be a plain object', 400);
  }
  if (typeof options.rootDir !== 'string' || CONTROL_CHAR_RE.test(options.rootDir)) {
    throw new ValdevraStorageError('INVALID_CONFIG', 'Local storage adapter requires non-empty rootDir without control characters', 400);
  }
  const rootDirRaw = options.rootDir.trim();
  if (!rootDirRaw) {
    throw new ValdevraStorageError('INVALID_CONFIG', 'Local storage adapter requires non-empty rootDir', 400);
  }
  const name = typeof options.name === 'string' ? options.name.trim() || 'local' : 'local';
  const metaDirName =
    typeof options.metaDirName === 'string' ? options.metaDirName.trim() || DEFAULT_META_DIR : DEFAULT_META_DIR;
  const chunkSizeBytes = normalizePositiveStorageInt(options.chunkSizeBytes, DEFAULT_CHUNK_SIZE, 256);
  let closed = false;

  async function getIo() {
    if (closed) {
      throw new ValdevraStorageError('DISK_CLOSED', `Local storage adapter "${name}" is closed`, 500);
    }
    if (options.fs) {
      const normalizeSlash = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '');
      const rootClean = normalizeSlash(rootDirRaw) || '/';
      return {
        fs: options.fs,
        sep: '/',
        root: rootClean,
        resolve: (...parts: string[]) =>
          parts
            .map((p, idx) => (idx === 0 ? normalizeSlash(p) : p.replace(/^\/+|\/+$/g, '')))
            .filter(Boolean)
            .join('/') || '/',
        dirname: (p: string) => {
          const idx = p.lastIndexOf('/');
          return idx <= 0 ? '/' : p.slice(0, idx);
        },
      };
    }
    const nodeRt = await resolveNodeFsRuntime();
    return {
      fs: nodeRt.fs,
      sep: nodeRt.sep,
      root: nodeRt.resolve(rootDirRaw),
      resolve: nodeRt.resolve,
      dirname: nodeRt.dirname,
    };
  }

  function confinePaths(
    io: { root: string; sep: string; resolve: (...parts: string[]) => string },
    rawKey: string
  ): { safeKey: string; dataPath: string; metaPath: string } {
    const safeKey = normalizeStorageKey(rawKey);
    const safe = resolveSafePath(io.root, safeKey);
    const relSegments = safe.safeRelativePath.split('/');
    if (relSegments.includes(metaDirName) || relSegments.includes(DEFAULT_META_DIR)) {
      throw new ValdevraStorageError('FORBIDDEN', `Reserved metadata path segment in key "${rawKey}"`, 403);
    }
    const dataPath = io.resolve(io.root, ...relSegments);
    const metaRoot = io.resolve(io.root, metaDirName);
    const metaPath = io.resolve(metaRoot, `${safe.safeRelativePath}.meta.json`);
    const rootBoundary = io.root.endsWith(io.sep) ? io.root : `${io.root}${io.sep}`;
    const metaBoundary = metaRoot.endsWith(io.sep) ? metaRoot : `${metaRoot}${io.sep}`;
    if (!dataPath.startsWith(rootBoundary) || !metaPath.startsWith(metaBoundary)) {
      throw new ValdevraStorageError('FORBIDDEN', `Resolved path escapes storage root: "${rawKey}"`, 403);
    }
    return { safeKey, dataPath, metaPath };
  }

  async function readSidecarMeta(
    io: Awaited<ReturnType<typeof getIo>>,
    metaPath: string,
    dataPath: string,
    safeKey: string
  ): Promise<StorageObjectMetadata | null> {
    try {
      const raw = await io.fs.readFile(metaPath);
      const parsed = sanitizeStorageJson(
        JSON.parse(utf8Dec.decode(raw))
      ) as StorageObjectMetadata;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.key === 'string') {
        return cloneMeta(parsed);
      }
    } catch {
      // Fallback to raw data file stat if sidecar was omitted
    }
    try {
      const st = await io.fs.stat(dataPath);
      if (!st.isFile()) return null;
      const bytes = await io.fs.readFile(dataPath);
      const sha256 = await computeSha256(bytes);
      const iso = toSafeIso(st.mtimeMs) ?? new Date().toISOString();
      return {
        key: safeKey,
        sizeBytes: bytes.byteLength,
        contentType: detectMimeFromMagicBytes(bytes) ?? 'application/octet-stream',
        etag: formatWeakOrStrongEtag(sha256),
        sha256,
        acl: 'private',
        customMetadata: {},
        createdAt: iso,
        updatedAt: iso,
        expiresAt: null,
      };
    } catch {
      return null;
    }
  }

  async function writeSidecarMetaAtomic(
    io: Awaited<ReturnType<typeof getIo>>,
    metaPath: string,
    meta: StorageObjectMetadata,
    preSerialized?: string
  ): Promise<void> {
    const serialized =
      preSerialized ??
      stringifyJsonStrict(
        meta,
        'Storage metadata serialization failed',
        (msg) => new ValdevraStorageError('VALIDATION_FAILED', msg, 400)
      );
    await io.fs.mkdir(io.dirname(metaPath), { recursive: true });
    const tmpMetaPath = `${metaPath}.part.${randomTokenHex(6)}`;
    try {
      await io.fs.writeFile(tmpMetaPath, serialized);
      await io.fs.rename(tmpMetaPath, metaPath);
    } catch (err) {
      await io.fs.unlink(tmpMetaPath).catch(() => undefined);
      throw err;
    }
  }

  async function walkDataFiles(
    io: Awaited<ReturnType<typeof getIo>>,
    dirPath: string,
    relPrefix: string,
    out: string[]
  ): Promise<void> {
    let entries: Array<{ name: string; isFile(): boolean; isDirectory(): boolean }>;
    try {
      entries = await io.fs.readdir(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === metaDirName || entry.name.includes('.part.')) continue;
      const childRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const childFull = io.resolve(dirPath, entry.name);
      if (entry.isDirectory()) {
        await walkDataFiles(io, childFull, childRel, out);
      } else if (entry.isFile()) {
        out.push(childRel);
      }
    }
  }

  return {
    name,
    kind: 'local',
    async put(input) {
      const io = await getIo();
      const { safeKey, dataPath, metaPath } = confinePaths(io, input.key);
      const existing = await readSidecarMeta(io, metaPath, dataPath, safeKey);
      const now = new Date().toISOString();
      const meta: StorageObjectMetadata = {
        key: safeKey,
        sizeBytes: input.data.byteLength,
        contentType: normalizeMime(input.contentType),
        etag: input.etag,
        sha256: input.sha256,
        acl: input.acl,
        ...(input.ownerId ? { ownerId: input.ownerId } : {}),
        ...(input.tenantId ? { tenantId: input.tenantId } : {}),
        ...(input.allowedActors ? { allowedActors: [...input.allowedActors] } : {}),
        customMetadata: sanitizeCustomMetadata(input.customMetadata),
        createdAt: input.createdAt ?? existing?.createdAt ?? now,
        updatedAt: input.updatedAt ?? now,
        expiresAt: input.expiresAt ?? null,
      };

      const serializedMeta = stringifyJsonStrict(
        meta,
        'Storage metadata serialization failed',
        (msg) => new ValdevraStorageError('VALIDATION_FAILED', msg, 400)
      );
      await io.fs.mkdir(io.dirname(dataPath), { recursive: true });
      const tmpDataPath = `${dataPath}.part.${randomTokenHex(6)}`;
      try {
        await io.fs.writeFile(tmpDataPath, input.data);
        await io.fs.rename(tmpDataPath, dataPath);
        await writeSidecarMetaAtomic(io, metaPath, meta, serializedMeta);
      } catch (err) {
        await io.fs.unlink(tmpDataPath).catch(() => undefined);
        throw err;
      }
      return cloneMeta(meta);
    },
    async putStream(stream, input) {
      const io = await getIo();
      const { safeKey, dataPath, metaPath } = confinePaths(io, input.key);
      const existing = await readSidecarMeta(io, metaPath, dataPath, safeKey);
      await io.fs.mkdir(io.dirname(dataPath), { recursive: true });

      const tmpDataPath = `${dataPath}.part.${randomTokenHex(6)}`;
      let total = 0;
      const hashChunks: Uint8Array[] = [];
      let handle: Awaited<ReturnType<NonNullable<LocalStorageFsLike['open']>>> | null = null;

      try {
        if (io.fs.open) {
          handle = await io.fs.open(tmpDataPath, 'w');
          if (!handle.write) {
            await handle.close();
            handle = null;
          }
        }

        if (handle && handle.write) {
          for await (const chunk of iterateStreamChunks(stream)) {
            total += chunk.byteLength;
            if (input.maxBytes !== undefined && total > input.maxBytes) {
              throw new ValdevraStorageError(
                'SIZE_LIMIT_EXCEEDED',
                `Incoming stream exceeded maximum allowed size (${input.maxBytes}B)`,
                413,
                { maxBytes: input.maxBytes, receivedBytes: total }
              );
            }
            let written = 0;
            while (written < chunk.byteLength) {
              const res = await handle.write(chunk, written, chunk.byteLength - written, null);
              if (!res.bytesWritten || res.bytesWritten <= 0) {
                throw new ValdevraStorageError('IO_ERROR', `Failed to make write progress on "${safeKey}"`, 500);
              }
              written += res.bytesWritten;
            }
            hashChunks.push(new Uint8Array(chunk));
          }
          await handle.close();
          handle = null;
        } else {
          const allBytes = await readStreamWithLimit(stream, input.maxBytes);
          total = allBytes.byteLength;
          hashChunks.push(allBytes);
          await io.fs.writeFile(tmpDataPath, allBytes);
        }

        const merged = new Uint8Array(total);
        let off = 0;
        for (const c of hashChunks) {
          merged.set(c, off);
          off += c.byteLength;
        }
        const sha256 = await computeSha256(merged);
        const now = new Date().toISOString();
        const meta: StorageObjectMetadata = {
          key: safeKey,
          sizeBytes: total,
          contentType: normalizeMime(input.contentType),
          etag: formatWeakOrStrongEtag(sha256),
          sha256,
          acl: input.acl,
          ...(input.ownerId ? { ownerId: input.ownerId } : {}),
          ...(input.tenantId ? { tenantId: input.tenantId } : {}),
          ...(input.allowedActors ? { allowedActors: [...input.allowedActors] } : {}),
          customMetadata: sanitizeCustomMetadata(input.customMetadata),
          createdAt: input.createdAt ?? existing?.createdAt ?? now,
          updatedAt: input.updatedAt ?? now,
          expiresAt: input.expiresAt ?? null,
        };
        const serializedMeta = stringifyJsonStrict(
          meta,
          'Storage metadata serialization failed',
          (msg) => new ValdevraStorageError('VALIDATION_FAILED', msg, 400)
        );
        await io.fs.rename(tmpDataPath, dataPath);
        await writeSidecarMetaAtomic(io, metaPath, meta, serializedMeta);
        return cloneMeta(meta);
      } catch (err) {
        if (handle) await handle.close().catch(() => undefined);
        await io.fs.unlink(tmpDataPath).catch(() => undefined);
        throw err;
      }
    },
    async get(key) {
      const io = await getIo();
      const { safeKey, dataPath, metaPath } = confinePaths(io, key);
      let bytes: Uint8Array;
      try {
        const raw = await io.fs.readFile(dataPath);
        bytes = new Uint8Array(raw);
      } catch {
        return null;
      }
      const meta = await readSidecarMeta(io, metaPath, dataPath, safeKey);
      if (!meta) return null;
      return { ...meta, data: bytes };
    },
    async getStream(key, range) {
      const io = await getIo();
      const { safeKey, dataPath, metaPath } = confinePaths(io, key);
      const meta = await readSidecarMeta(io, metaPath, dataPath, safeKey);
      if (!meta) return null;

      if (!io.fs.open) {
        const full = await this.get(key);
        if (!full) return null;
        const sliced = sliceToStream(full.data, range, chunkSizeBytes);
        return {
          metadata: meta,
          stream: sliced.stream,
          ...(sliced.resolvedRange ? { range: sliced.resolvedRange } : {}),
        };
      }

      const st = await io.fs.stat(dataPath).catch(() => null);
      if (!st || !st.isFile()) return null;
      const total = st.size;
      const rawStart = range && Number.isFinite(range.start) ? Math.floor(range.start) : 0;
      const rawEnd =
        range && range.end !== undefined && Number.isFinite(range.end)
          ? Math.floor(range.end)
          : total - 1;
      const start = range ? Math.max(0, rawStart) : 0;
      const end = range ? Math.min(total - 1, rawEnd) : Math.max(-1, total - 1);
      if (range && (start >= total || end < start) && total > 0) {
        throw new ValdevraStorageError(
          'RANGE_NOT_SATISFIABLE',
          `Requested byte range ${range.start}-${range.end ?? ''} out of bounds for size ${total}`,
          416
        );
      }

      const handle = await io.fs.open(dataPath, 'r');
      let pos = start;
      let closedHandle = false;
      const closeHandle = async () => {
        if (closedHandle) return;
        closedHandle = true;
        await handle.close().catch(() => undefined);
      };

      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            if (total === 0 || pos > end) {
              await closeHandle();
              controller.close();
              return;
            }
            const toRead = Math.min(chunkSizeBytes, end - pos + 1);
            const buf = new Uint8Array(toRead);
            const { bytesRead } = await handle.read(buf, 0, toRead, pos);
            if (bytesRead <= 0) {
              await closeHandle();
              controller.close();
              return;
            }
            pos += bytesRead;
            controller.enqueue(bytesRead === toRead ? buf : buf.subarray(0, bytesRead));
            if (pos > end) {
              await closeHandle();
              controller.close();
            }
          } catch (err) {
            await closeHandle();
            controller.error(err);
          }
        },
        async cancel() {
          await closeHandle();
        },
      });

      return {
        metadata: meta,
        stream,
        ...(range && total > 0 ? { range: { start, end, total } } : {}),
      };
    },
    async head(key) {
      const io = await getIo();
      const { safeKey, dataPath, metaPath } = confinePaths(io, key);
      const st = await io.fs.stat(dataPath).catch(() => null);
      if (!st || !st.isFile()) return null;
      return readSidecarMeta(io, metaPath, dataPath, safeKey);
    },
    async exists(key) {
      const meta = await this.head(key);
      return Boolean(meta && !isObjectExpired(meta));
    },
    async list(listOptions = {}) {
      const io = await getIo();
      const cleanPrefix = listOptions.prefix
        ? normalizeStorageKey(listOptions.prefix, { allowPrefix: true })
        : '';
      const includeExpired = Boolean(listOptions.includeExpired);
      const limit = normalizeStorageListLimit(listOptions.limit);
      const nowMs = Date.now();

      const relFiles: string[] = [];
      await walkDataFiles(io, io.root, '', relFiles);
      relFiles.sort((a, b) => a.localeCompare(b));

      const matchedMetas: StorageObjectMetadata[] = [];
      for (const rel of relFiles) {
        if (cleanPrefix && !(rel === cleanPrefix || rel.startsWith(`${cleanPrefix}/`) || rel.startsWith(cleanPrefix))) {
          continue;
        }
        const { safeKey, dataPath, metaPath } = confinePaths(io, rel);
        const meta = await readSidecarMeta(io, metaPath, dataPath, safeKey);
        if (!meta) continue;
        if (!includeExpired && isObjectExpired(meta, nowMs)) continue;
        matchedMetas.push(meta);
      }

      const parsedCursor = listOptions.cursor ? Number(listOptions.cursor) : 0;
      const startIdx = Number.isFinite(parsedCursor) && parsedCursor > 0 ? Math.floor(parsedCursor) : 0;
      const page = matchedMetas.slice(startIdx, startIdx + limit);
      const nextIdx = startIdx + page.length;
      const truncated = nextIdx < matchedMetas.length;
      return {
        objects: page,
        cursor: truncated ? String(nextIdx) : null,
        truncated,
      };
    },
    async delete(key) {
      const io = await getIo();
      const { dataPath, metaPath } = confinePaths(io, key);
      let removed = false;
      try {
        await io.fs.unlink(dataPath);
        removed = true;
      } catch {
        removed = false;
      }
      await io.fs.unlink(metaPath).catch(() => undefined);
      return removed;
    },
    async deleteMany(keys) {
      if (!Array.isArray(keys)) {
        throw new ValdevraStorageError('VALIDATION_FAILED', 'deleteMany keys must be an array', 400);
      }
      let deleted = 0;
      for (const k of keys) {
        if (await this.delete(k)) deleted += 1;
      }
      return deleted;
    },
    async copy(sourceKey, destinationKey, overrides = {}) {
      const src = await this.get(sourceKey);
      if (!src) {
        throw new ValdevraStorageError('NOT_FOUND', `Source object "${sourceKey}" not found`, 404);
      }
      const now = new Date().toISOString();
      return this.put({
        key: normalizeStorageKey(destinationKey),
        data: src.data,
        contentType: src.contentType,
        etag: src.etag,
        sha256: src.sha256,
        acl: overrides.acl ?? src.acl,
        ownerId: overrides.ownerId ?? src.ownerId,
        tenantId: overrides.tenantId ?? src.tenantId,
        allowedActors: overrides.allowedActors ?? src.allowedActors,
        customMetadata: overrides.customMetadata ?? src.customMetadata,
        createdAt: now,
        updatedAt: now,
        expiresAt: overrides.expiresAt !== undefined ? overrides.expiresAt : src.expiresAt,
      });
    },
    async updateMetadata(key, patch) {
      const io = await getIo();
      const { safeKey, dataPath, metaPath } = confinePaths(io, key);
      const st = await io.fs.stat(dataPath).catch(() => null);
      if (!st || !st.isFile()) return null;
      const existing = await readSidecarMeta(io, metaPath, dataPath, safeKey);
      if (!existing) return null;
      if (patch.acl !== undefined) existing.acl = patch.acl;
      if (patch.allowedActors !== undefined) existing.allowedActors = [...patch.allowedActors];
      if (patch.customMetadata !== undefined) {
        existing.customMetadata = {
          ...existing.customMetadata,
          ...sanitizeCustomMetadata(patch.customMetadata),
        };
      }
      if (patch.expiresAt !== undefined) existing.expiresAt = patch.expiresAt;
      existing.updatedAt = new Date().toISOString();
      await writeSidecarMetaAtomic(io, metaPath, existing);
      return cloneMeta(existing);
    },
    async ping() {
      const io = await getIo();
      await io.fs.mkdir(io.root, { recursive: true });
      await io.fs.stat(io.root);
    },
    close() {
      closed = true;
    },
  };
}

const META_ACL_KEY = '__vwf_acl';
const META_TENANT_KEY = '__vwf_tenant';
const META_ETAG_KEY = '__vwf_etag';
const META_ACTORS_KEY = '__vwf_actors';

export function createArtifactStorageAdapter(
  backend: ArtifactStorageBackend & {
    presignUrl?: (
      key: string,
      options?: { method?: 'GET' | 'PUT' | 'HEAD' | 'DELETE'; version?: number; expiresSeconds?: number; headers?: Record<string, string> }
    ) => Promise<string>;
    presignGetUrl?: (key: string, options?: { version?: number; expiresSeconds?: number }) => Promise<string>;
    presignPutUrl?: (key: string, options?: { version?: number; expiresSeconds?: number; contentType?: string }) => Promise<string>;
  },
  options: { name?: string; kind?: StorageBackendKind; chunkSizeBytes?: number } = {}
): ObjectStorageAdapter {
  const safeOptions = isPlainRecord(options) ? options : {};
  const name = typeof safeOptions.name === 'string' ? safeOptions.name.trim() || 'artifact-bridge' : 'artifact-bridge';
  const kind = (safeOptions.kind as StorageBackendKind | undefined) ?? 'artifact-bridge';
  const chunkSizeBytes = normalizePositiveStorageInt(safeOptions.chunkSizeBytes as number | undefined, DEFAULT_CHUNK_SIZE, 256);

  function toStorageMeta(art: ArtifactRecordMetadata): StorageObjectMetadata {
    const custom: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(art.metadata ?? {})) {
      if (
        !k ||
        UNSAFE_STORAGE_META_KEYS.has(k) ||
        k === META_ACL_KEY ||
        k === META_TENANT_KEY ||
        k === META_ETAG_KEY ||
        k === META_ACTORS_KEY
      ) {
        continue;
      }
      defineSafeProp(custom, k, v);
    }
    const rawAcl = art.metadata?.[META_ACL_KEY];
    const acl: StorageAcl =
      rawAcl === 'public-read' || rawAcl === 'authenticated' || rawAcl === 'owner-only' || rawAcl === 'private'
        ? rawAcl
        : 'private';
    const tenantId = typeof art.metadata?.[META_TENANT_KEY] === 'string' ? String(art.metadata[META_TENANT_KEY]) : undefined;
    const etag =
      typeof art.metadata?.[META_ETAG_KEY] === 'string'
        ? String(art.metadata[META_ETAG_KEY])
        : formatWeakOrStrongEtag(art.digestSha256 || `${art.key}:${art.version}`);
    let allowedActors: string[] | undefined;
    const rawActors = art.metadata?.[META_ACTORS_KEY];
    if (typeof rawActors === 'string') {
      try {
        const parsed = JSON.parse(rawActors);
        if (Array.isArray(parsed)) {
          allowedActors = parsed.filter(
            (actor): actor is string => typeof actor === 'string' && actor.length > 0 && !CONTROL_CHAR_RE.test(actor)
          );
        }
      } catch {
        allowedActors = undefined;
      }
    }
    return {
      key: art.key,
      sizeBytes: art.sizeBytes,
      contentType: normalizeMime(art.contentType),
      etag,
      sha256: art.digestSha256,
      acl,
      ...(art.ownerId && art.ownerId !== 'system' ? { ownerId: art.ownerId } : {}),
      ...(tenantId ? { tenantId } : {}),
      ...(allowedActors ? { allowedActors } : {}),
      customMetadata: custom,
      createdAt: art.createdAt,
      updatedAt: art.createdAt,
      expiresAt: art.expiresAt,
    };
  }

  function toArtifactMetaMap(input: {
    acl: StorageAcl;
    tenantId?: string;
    etag: string;
    allowedActors?: string[];
    customMetadata?: Record<string, string | number | boolean>;
  }): Record<string, string | number | boolean> {
    const out: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(input.customMetadata ?? {})) {
      if (
        !k ||
        UNSAFE_STORAGE_META_KEYS.has(k) ||
        k === META_ACL_KEY ||
        k === META_TENANT_KEY ||
        k === META_ETAG_KEY ||
        k === META_ACTORS_KEY
      ) {
        continue;
      }
      defineSafeProp(out, k, v);
    }
    out[META_ACL_KEY] = input.acl;
    out[META_ETAG_KEY] = input.etag;
    if (input.tenantId) out[META_TENANT_KEY] = input.tenantId;
    if (input.allowedActors && input.allowedActors.length > 0) {
      out[META_ACTORS_KEY] = stringifyJsonStrict(
        input.allowedActors,
        'Storage allowedActors serialization failed',
        (msg) => new ValdevraStorageError('VALIDATION_FAILED', msg, 400)
      );
    }
    return out;
  }

  async function latestMetaByKey(key: string): Promise<ArtifactRecordMetadata | null> {
    const cleanKey = normalizeStorageKey(key);
    const versions = await backend.listVersions(cleanKey);
    if (versions.length === 0) return null;
    const sorted = [...versions].sort((a, b) => a.version - b.version);
    return sorted[sorted.length - 1] ?? null;
  }

  return {
    name,
    kind,
    async put(input) {
      const cleanKey = normalizeStorageKey(input.key);
      const versions = await backend.listVersions(cleanKey);
      let maxVersion = 0;
      for (const v of versions) {
        if (v.version > maxVersion) maxVersion = v.version;
      }
      const nextVersion = versions.length > 0 ? maxVersion + 1 : 1;
      const now = input.updatedAt ?? new Date().toISOString();
      const record: StoredArtifact = {
        key: cleanKey,
        version: nextVersion,
        ownerId: input.ownerId?.trim() || 'system',
        contentType: normalizeMime(input.contentType),
        sizeBytes: input.data.byteLength,
        digestSha256: input.sha256,
        metadata: toArtifactMetaMap(input),
        createdAt: input.createdAt ?? now,
        expiresAt: input.expiresAt ?? null,
        data: new Uint8Array(input.data),
      };
      await backend.put(record);
      return toStorageMeta(record);
    },
    async putStream(stream, input) {
      const bytes = await readStreamWithLimit(stream, input.maxBytes);
      const sha256 = await computeSha256(bytes);
      return this.put({
        ...input,
        data: bytes,
        sha256,
        etag: formatWeakOrStrongEtag(sha256),
      });
    },
    async get(key) {
      const cleanKey = normalizeStorageKey(key);
      const found = await backend.get(cleanKey);
      if (!found) return null;
      return {
        ...toStorageMeta(found),
        data: new Uint8Array(found.data),
      };
    },
    async getStream(key, range) {
      const found = await this.get(key);
      if (!found) return null;
      const { data: bytes, ...meta } = found;
      const sliced = sliceToStream(bytes, range, chunkSizeBytes);
      return {
        metadata: meta,
        stream: sliced.stream,
        ...(sliced.resolvedRange ? { range: sliced.resolvedRange } : {}),
      };
    },
    async head(key) {
      const art = await latestMetaByKey(key);
      return art ? toStorageMeta(art) : null;
    },
    async exists(key) {
      const meta = await this.head(key);
      return Boolean(meta && !isObjectExpired(meta));
    },
    async list(listOptions = {}) {
      const cleanPrefix = listOptions.prefix
        ? normalizeStorageKey(listOptions.prefix, { allowPrefix: true })
        : '';
      const includeExpired = Boolean(listOptions.includeExpired);
      const limit = normalizeStorageListLimit(listOptions.limit);
      const nowMs = Date.now();

      const all = await backend.listAll();
      const latestMap = new Map<string, ArtifactRecordMetadata>();
      for (const item of all) {
        const prev = latestMap.get(item.key);
        if (!prev || item.version > prev.version) {
          latestMap.set(item.key, item);
        }
      }

      const filtered = Array.from(latestMap.values())
        .map(toStorageMeta)
        .filter((meta) => {
          if (!includeExpired && isObjectExpired(meta, nowMs)) return false;
          if (!cleanPrefix) return true;
          return meta.key === cleanPrefix || meta.key.startsWith(`${cleanPrefix}/`) || meta.key.startsWith(cleanPrefix);
        })
        .sort((a, b) => a.key.localeCompare(b.key));

      const parsedCursor = listOptions.cursor ? Number(listOptions.cursor) : 0;
      const startIdx = Number.isFinite(parsedCursor) && parsedCursor > 0 ? Math.floor(parsedCursor) : 0;
      const page = filtered.slice(startIdx, startIdx + limit);
      const nextIdx = startIdx + page.length;
      const truncated = nextIdx < filtered.length;
      return {
        objects: page,
        cursor: truncated ? String(nextIdx) : null,
        truncated,
      };
    },
    async delete(key) {
      const cleanKey = normalizeStorageKey(key);
      const count = await backend.delete(cleanKey);
      return count > 0;
    },
    async deleteMany(keys) {
      if (!Array.isArray(keys)) {
        throw new ValdevraStorageError('VALIDATION_FAILED', 'deleteMany keys must be an array', 400);
      }
      let deleted = 0;
      for (const k of keys) {
        if (await this.delete(k)) deleted += 1;
      }
      return deleted;
    },
    async copy(sourceKey, destinationKey, overrides = {}) {
      const src = await this.get(sourceKey);
      if (!src) {
        throw new ValdevraStorageError('NOT_FOUND', `Source object "${sourceKey}" not found`, 404);
      }
      return this.put({
        key: normalizeStorageKey(destinationKey),
        data: src.data,
        contentType: src.contentType,
        etag: src.etag,
        sha256: src.sha256,
        acl: overrides.acl ?? src.acl,
        ownerId: overrides.ownerId ?? src.ownerId,
        tenantId: overrides.tenantId ?? src.tenantId,
        allowedActors: overrides.allowedActors ?? src.allowedActors,
        customMetadata: overrides.customMetadata ?? src.customMetadata,
        expiresAt: overrides.expiresAt !== undefined ? overrides.expiresAt : src.expiresAt,
      });
    },
    async getNativeSignedUrl(key, opts) {
      const cleanKey = normalizeStorageKey(key);
      const latest = await latestMetaByKey(cleanKey);
      const targetVersion = opts.method === 'PUT' ? (latest?.version ?? 0) + 1 : latest?.version ?? 1;
      if (opts.method === 'PUT' && typeof backend.presignPutUrl === 'function') {
        return backend.presignPutUrl(cleanKey, {
          version: targetVersion,
          expiresSeconds: opts.expiresSeconds,
          contentType: opts.contentType,
        });
      }
      if (typeof backend.presignUrl === 'function') {
        return backend.presignUrl(cleanKey, {
          method: opts.method,
          version: targetVersion,
          expiresSeconds: opts.expiresSeconds,
          headers: opts.contentType ? { 'content-type': opts.contentType } : undefined,
        });
      }
      if (opts.method === 'GET' && typeof backend.presignGetUrl === 'function') {
        return backend.presignGetUrl(cleanKey, {
          version: targetVersion,
          expiresSeconds: opts.expiresSeconds,
        });
      }
      return null;
    },
    async ping() {
      await backend.listAll();
    },
  };
}

export function createArtifactBackendFromStorage(adapter: ObjectStorageAdapter): ArtifactStorageBackend {
  function versionedStorageKey(logicalKey: string, version: number): string {
    return `${normalizeStorageKey(logicalKey)}.__v${version}`;
  }

  function parseVersionedStorageKey(storedKey: string): { logicalKey: string; version: number } | null {
    const match = storedKey.match(/^(.*)\.__v(\d+)$/);
    if (!match) return null;
    return { logicalKey: match[1], version: Number(match[2]) };
  }

  function toArtifactMeta(meta: StorageObjectMetadata): ArtifactRecordMetadata | null {
    const parsed = parseVersionedStorageKey(meta.key);
    if (!parsed) return null;
    const custom: Record<string, string | number | boolean> = {};
    let sessionId: string | undefined;
    for (const [k, v] of Object.entries(meta.customMetadata)) {
      if (UNSAFE_STORAGE_META_KEYS.has(k)) continue;
      if (k === '__vwf_sessionId') sessionId = toSafeString(v);
      else defineSafeProp(custom, k, v);
    }
    return {
      key: parsed.logicalKey,
      version: parsed.version,
      ownerId: meta.ownerId ?? 'system',
      ...(sessionId ? { sessionId } : {}),
      contentType: meta.contentType,
      sizeBytes: meta.sizeBytes,
      digestSha256: meta.sha256,
      metadata: custom,
      createdAt: meta.createdAt,
      expiresAt: meta.expiresAt,
    };
  }

  async function scanAllMetas(): Promise<StorageObjectMetadata[]> {
    const out: StorageObjectMetadata[] = [];
    let cursor: string | undefined;
    const seenCursors = new Set<string>();
    for (let page = 0; page < 100; page++) {
      const res = await adapter.list({ cursor, limit: 250, includeExpired: true });
      for (const obj of res.objects) {
        out.push(obj);
      }
      if (!res.truncated || typeof res.cursor !== 'string' || !res.cursor || seenCursors.has(res.cursor)) break;
      seenCursors.add(res.cursor);
      cursor = res.cursor;
    }
    return out;
  }

  return {
    async put(record) {
      const custom: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(record.metadata ?? {})) {
        if (UNSAFE_STORAGE_META_KEYS.has(k) || k === '__vwf_sessionId') continue;
        defineSafeProp(custom, k, v);
      }
      if (record.sessionId) custom['__vwf_sessionId'] = record.sessionId;
      await adapter.put({
        key: versionedStorageKey(record.key, record.version),
        data: record.data,
        contentType: record.contentType,
        etag: formatWeakOrStrongEtag(record.digestSha256),
        sha256: record.digestSha256,
        acl: 'owner-only',
        ownerId: record.ownerId,
        customMetadata: custom,
        createdAt: record.createdAt,
        updatedAt: record.createdAt,
        expiresAt: record.expiresAt,
      });
    },
    async get(key, version) {
      let targetVersion = version;
      if (targetVersion === undefined) {
        const versions = await this.listVersions(key);
        if (versions.length === 0) return null;
        targetVersion = versions[versions.length - 1].version;
      }
      const obj = await adapter.get(versionedStorageKey(key, targetVersion));
      if (!obj) return null;
      const meta = toArtifactMeta(obj);
      if (!meta) return null;
      return { ...meta, data: obj.data };
    },
    async listVersions(key) {
      const cleanLogical = normalizeStorageKey(key);
      const res = await adapter.list({ prefix: `${cleanLogical}.__v`, limit: 500, includeExpired: true });
      return res.objects
        .map(toArtifactMeta)
        .filter((m): m is ArtifactRecordMetadata => Boolean(m && m.key === cleanLogical))
        .sort((a, b) => a.version - b.version);
    },
    async listAll() {
      const all = await scanAllMetas();
      return all
        .map(toArtifactMeta)
        .filter((m): m is ArtifactRecordMetadata => Boolean(m))
        .sort((a, b) => a.key.localeCompare(b.key) || a.version - b.version);
    },
    async delete(key, version) {
      if (version !== undefined) {
        return (await adapter.delete(versionedStorageKey(key, version))) ? 1 : 0;
      }
      const versions = await this.listVersions(key);
      let removed = 0;
      for (const v of versions) {
        if (await adapter.delete(versionedStorageKey(key, v.version))) removed += 1;
      }
      return removed;
    },
  };
}

export function createStorageDisk(options: StorageDiskOptions = {}): StorageDisk {
  const safeOptions = isPlainRecord(options) ? options : {};
  const adapter =
    (safeOptions.adapter as ObjectStorageAdapter | undefined) ??
    createMemoryStorageAdapter({ name: typeof safeOptions.name === 'string' ? safeOptions.name : 'default' });
  const name = (typeof safeOptions.name === 'string' ? safeOptions.name.trim() : '') || adapter.name || 'default';
  const defaultAcl: StorageAcl = (safeOptions.defaultAcl as StorageAcl | undefined) ?? 'private';
  const validation = isPlainRecord(safeOptions.validation) ? (safeOptions.validation as StorageValidationPolicy) : {};
  const maxFileSizeBytes = normalizePositiveStorageInt(validation.maxFileSizeBytes, 25 * 1024 * 1024);
  const maxTotalBytes =
    validation.maxTotalBytes === undefined
      ? undefined
      : normalizePositiveStorageInt(validation.maxTotalBytes, 100 * 1024 * 1024);
  const allowedMimes = Array.isArray(validation.allowedMimeTypes)
    ? validation.allowedMimeTypes.filter((m): m is string => typeof m === 'string').map((m) => m.toLowerCase())
    : undefined;
  const blockedMimes = new Set(
    Array.isArray(validation.blockedMimeTypes)
      ? validation.blockedMimeTypes.filter((m): m is string => typeof m === 'string').map((m) => m.toLowerCase())
      : []
  );
  const blockedExts = new Set(
    (Array.isArray(validation.blockedExtensions)
      ? validation.blockedExtensions.filter((e): e is string => typeof e === 'string')
      : Array.from(BLOCKED_DEFAULT_EXTENSIONS)
    ).map((e) => e.replace(/^\./, '').toLowerCase())
  );
  const requireMagicByteMatch = validation.requireMagicByteMatch ?? true;
  const defaultSigningSecret = typeof safeOptions.signingSecret === 'string' ? safeOptions.signingSecret.trim() : '';
  const defaultSignedUrlTtlSeconds = normalizePositiveStorageInt(safeOptions.defaultSignedUrlTtlSeconds as number | undefined, 300);
  const lifecycleRules = Array.isArray(safeOptions.lifecycleRules) ? [...safeOptions.lifecycleRules] : [];
  const consumedTokenIds = new Map<string, number>();

  let closed = false;
  let lifecycleRuns = 0;
  let latencySumMs = 0;
  let latencySamples = 0;
  const ops = {
    puts: 0,
    gets: 0,
    streams: 0,
    heads: 0,
    lists: 0,
    deletes: 0,
    copies: 0,
    signedUrlsIssued: 0,
    quotaRejections: 0,
    validationRejections: 0,
    authDenials: 0,
    errors: 0,
  };

  function recordLatency(startedAt: number) {
    latencySumMs += Math.max(0, performance.now() - startedAt);
    latencySamples += 1;
  }

  function ensureOpen() {
    if (closed) {
      throw new ValdevraStorageError('DISK_CLOSED', `Storage disk "${name}" is closed`, 500);
    }
  }

  async function importSigningKey(secret: string): Promise<CryptoKey> {
    return globalThis.crypto.subtle.importKey(
      'raw',
      utf8.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  }

  async function scanAllObjects(includeExpired = true): Promise<StorageObjectMetadata[]> {
    const out: StorageObjectMetadata[] = [];
    let cursor: string | undefined;
    const seenCursors = new Set<string>();
    for (let page = 0; page < 200; page++) {
      const res = await adapter.list({ cursor, limit: 250, includeExpired });
      for (const obj of res.objects) {
        out.push(obj);
      }
      if (!res.truncated || typeof res.cursor !== 'string' || !res.cursor || seenCursors.has(res.cursor)) break;
      seenCursors.add(res.cursor);
      cursor = res.cursor;
    }
    return out;
  }

  async function checkAccess(
    action: 'read' | 'write' | 'delete' | 'list' | 'sign',
    context: StorageAccessContext | undefined,
    target: StorageObjectMetadata | { key: string; ownerId?: string; tenantId?: string; acl?: StorageAcl }
  ): Promise<void> {
    const ctx: StorageAccessContext = { ...(context ?? {}), action };
    if (typeof safeOptions.authorize === 'function') {
      const allowed = await (safeOptions.authorize as StorageAuthorizeHook)(action, ctx, target);
      if (!allowed) {
        ops.authDenials += 1;
        throw new ValdevraStorageError('FORBIDDEN', `Access denied for "${action}" on "${target.key}"`, 403);
      }
      return;
    }

    if (target.tenantId && ctx.tenantId && target.tenantId !== ctx.tenantId) {
      ops.authDenials += 1;
      throw new ValdevraStorageError(
        'FORBIDDEN',
        `Tenant mismatch for "${target.key}"`,
        403
      );
    }
    if (target.tenantId && !ctx.tenantId && target.acl !== 'public-read') {
      ops.authDenials += 1;
      throw new ValdevraStorageError('FORBIDDEN', `Tenant context required for "${target.key}"`, 403);
    }

    const acl: StorageAcl = target.acl ?? defaultAcl;
    if (action === 'read') {
      if (acl === 'public-read') return;
      if (acl === 'authenticated') {
        if (!ctx.actorId) {
          ops.authDenials += 1;
          throw new ValdevraStorageError('FORBIDDEN', `Authentication required to read "${target.key}"`, 403);
        }
        return;
      }
      if (!ctx.actorId) {
        if (target.ownerId || ('allowedActors' in target && target.allowedActors?.length)) {
          ops.authDenials += 1;
          throw new ValdevraStorageError('FORBIDDEN', `Actor required to read "${target.key}"`, 403);
        }
        return;
      }
      const isOwner = !target.ownerId || target.ownerId === ctx.actorId;
      const inAllowed = 'allowedActors' in target && target.allowedActors?.includes(ctx.actorId);
      if (!isOwner && !inAllowed) {
        ops.authDenials += 1;
        throw new ValdevraStorageError(
          'FORBIDDEN',
          `Actor "${ctx.actorId}" is not authorized to read "${target.key}"`,
          403
        );
      }
      return;
    }

    if ((action === 'write' || action === 'delete' || action === 'sign') && target.ownerId && ctx.actorId) {
      if (target.ownerId !== ctx.actorId) {
        ops.authDenials += 1;
        throw new ValdevraStorageError(
          'FORBIDDEN',
          `Actor "${ctx.actorId}" does not own "${target.key}"`,
          403
        );
      }
    }
  }

  function validateContentPolicy(input: {
    key: string;
    filename?: string;
    bytes: Uint8Array;
    declaredMime?: string;
  }): { effectiveMime: string } {
    const fileLabel = input.filename || input.key.split('/').pop() || 'object.bin';
    const ext = getFileExtension(fileLabel);
    if (ext && blockedExts.has(ext)) {
      ops.validationRejections += 1;
      throw new ValdevraStorageError(
        'VALIDATION_FAILED',
        `File extension ".${ext}" is blocked by storage policy`,
        400
      );
    }

    if (input.bytes.byteLength > maxFileSizeBytes) {
      ops.quotaRejections += 1;
      throw new ValdevraStorageError(
        'SIZE_LIMIT_EXCEEDED',
        `Object "${input.key}" (${input.bytes.byteLength}B) exceeds maxFileSizeBytes (${maxFileSizeBytes}B)`,
        413
      );
    }

    const declared = input.declaredMime ? normalizeMime(input.declaredMime) : undefined;
    const detected = detectMimeFromMagicBytes(input.bytes);

    if (detected === 'application/x-msdownload' || detected === 'application/x-elf') {
      ops.validationRejections += 1;
      throw new ValdevraStorageError(
        'MIME_REJECTED',
        `Executable binary signature "${detected}" is forbidden`,
        400
      );
    }

    if (requireMagicByteMatch && declared && detected && declared !== detected) {
      const textCompatible =
        (declared === 'application/json' && detected === 'text/plain') ||
        (declared === 'text/csv' && detected === 'text/plain') ||
        (declared === 'application/octet-stream');
      if (!textCompatible) {
        ops.validationRejections += 1;
        throw new ValdevraStorageError(
          'MIME_REJECTED',
          `MIME mismatch: declared "${declared}" does not match inspected "${detected}"`,
          400
        );
      }
    }

    const effectiveMime =
      declared && declared !== 'application/octet-stream'
        ? declared
        : detected ?? declared ?? 'application/octet-stream';

    if (blockedMimes.has(effectiveMime)) {
      ops.validationRejections += 1;
      throw new ValdevraStorageError('MIME_REJECTED', `MIME type "${effectiveMime}" is blocked`, 400);
    }

    if (allowedMimes && allowedMimes.length > 0 && !allowedMimes.includes(effectiveMime)) {
      ops.validationRejections += 1;
      throw new ValdevraStorageError(
        'MIME_REJECTED',
        `MIME type "${effectiveMime}" is not in allowedMimeTypes [${allowedMimes.join(', ')}]`,
        400
      );
    }

    return { effectiveMime };
  }

  async function enforceTotalQuota(key: string, incomingBytes: number): Promise<void> {
    if (maxTotalBytes === undefined) return;
    const all = await scanAllObjects(false);
    const currentUsed = all
      .filter((m) => m.key !== key)
      .reduce((sum, m) => sum + m.sizeBytes, 0);
    if (currentUsed + incomingBytes > maxTotalBytes) {
      ops.quotaRejections += 1;
      throw new ValdevraStorageError(
        'QUOTA_EXCEEDED',
        `Writing "${key}" (${incomingBytes}B) would exceed maxTotalBytes (${maxTotalBytes}B)`,
        413
      );
    }
  }

  function computeExpiresAt(ttlSeconds?: number, explicitExpiresAt?: string | null): string | null {
    if (explicitExpiresAt !== undefined) {
      if (
        explicitExpiresAt !== null &&
        (typeof explicitExpiresAt !== 'string' ||
          CONTROL_CHAR_RE.test(explicitExpiresAt) ||
          !Number.isFinite(Date.parse(explicitExpiresAt)))
      ) {
        throw new ValdevraStorageError('VALIDATION_FAILED', 'expiresAt must be a valid ISO timestamp', 400);
      }
      return explicitExpiresAt;
    }
    if (ttlSeconds !== undefined) {
      if (!Number.isFinite(ttlSeconds) || ttlSeconds < 0) {
        throw new ValdevraStorageError('VALIDATION_FAILED', 'ttlSeconds must be a finite non-negative number', 400);
      }
      if (ttlSeconds > 0) {
        const expiresAt = toSafeIso(Date.now() + ttlSeconds * 1000);
        if (!expiresAt) {
          throw new ValdevraStorageError('VALIDATION_FAILED', 'ttlSeconds exceeds valid date range', 400);
        }
        return expiresAt;
      }
    }
    return null;
  }

  async function put(input: StoragePutOptions): Promise<StorageObjectMetadata> {
    const start = performance.now();
    ensureOpen();
    ops.puts += 1;
    try {
      if (!isPlainRecord(input)) {
        throw new ValdevraStorageError('VALIDATION_FAILED', 'Storage put options must be a plain object', 400);
      }
      const cleanKey = normalizeStorageKey(input.key);
      const existing = await adapter.head(cleanKey);
      const acl = input.acl ?? existing?.acl ?? defaultAcl;
      await checkAccess(
        'write',
        { actorId: input.actorId ?? input.ownerId, tenantId: input.tenantId },
        existing ?? { key: cleanKey, ownerId: input.ownerId, tenantId: input.tenantId, acl }
      );

      if (
        !(input.data instanceof Uint8Array) &&
        typeof input.data !== 'string'
      ) {
        return putStream(cleanKey, input.data, input);
      }

      const bytes =
        typeof input.data === 'string' ? utf8.encode(input.data) : new Uint8Array(input.data);

      let effectiveMime = normalizeMime(input.contentType);
      if (!input.skipValidation) {
        effectiveMime = validateContentPolicy({
          key: cleanKey,
          filename: input.filename,
          bytes,
          declaredMime: input.contentType,
        }).effectiveMime;
      }

      await enforceTotalQuota(cleanKey, bytes.byteLength);
      const sha256 = await computeSha256(bytes);
      const etag = formatWeakOrStrongEtag(sha256);
      const expiresAt = computeExpiresAt(input.ttlSeconds, input.expiresAt);

      return await adapter.put({
        key: cleanKey,
        data: bytes,
        contentType: effectiveMime,
        etag,
        sha256,
        acl,
        ownerId: input.ownerId ?? existing?.ownerId,
        tenantId: input.tenantId ?? existing?.tenantId,
        allowedActors: input.allowedActors ?? existing?.allowedActors,
        customMetadata: input.metadata ?? existing?.customMetadata,
        expiresAt,
      });
    } catch (err) {
      ops.errors += 1;
      throw err;
    } finally {
      recordLatency(start);
    }
  }

  async function putStream(
    key: string,
    stream: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>,
    optionsArg: Omit<StoragePutOptions, 'key' | 'data'> = {}
  ): Promise<StorageObjectMetadata> {
    const start = performance.now();
    ensureOpen();
    ops.puts += 1;
    try {
      const cleanKey = normalizeStorageKey(key);
      const existing = await adapter.head(cleanKey);
      const acl = optionsArg.acl ?? existing?.acl ?? defaultAcl;
      await checkAccess(
        'write',
        { actorId: optionsArg.actorId ?? optionsArg.ownerId, tenantId: optionsArg.tenantId },
        existing ?? { key: cleanKey, ownerId: optionsArg.ownerId, tenantId: optionsArg.tenantId, acl }
      );

      if (typeof adapter.putStream === 'function' && optionsArg.skipValidation && maxTotalBytes === undefined) {
        return await adapter.putStream(stream, {
          key: cleanKey,
          contentType: normalizeMime(optionsArg.contentType),
          acl,
          ownerId: optionsArg.ownerId ?? existing?.ownerId,
          tenantId: optionsArg.tenantId ?? existing?.tenantId,
          allowedActors: optionsArg.allowedActors ?? existing?.allowedActors,
          customMetadata: optionsArg.metadata ?? existing?.customMetadata,
          expiresAt: computeExpiresAt(optionsArg.ttlSeconds, optionsArg.expiresAt),
          maxBytes: maxFileSizeBytes,
        });
      }

      const bytes = await readStreamWithLimit(stream, maxFileSizeBytes);
      let effectiveMime = normalizeMime(optionsArg.contentType);
      if (!optionsArg.skipValidation) {
        effectiveMime = validateContentPolicy({
          key: cleanKey,
          filename: optionsArg.filename,
          bytes,
          declaredMime: optionsArg.contentType,
        }).effectiveMime;
      }

      await enforceTotalQuota(cleanKey, bytes.byteLength);
      const sha256 = await computeSha256(bytes);
      const etag = formatWeakOrStrongEtag(sha256);

      return await adapter.put({
        key: cleanKey,
        data: bytes,
        contentType: effectiveMime,
        etag,
        sha256,
        acl,
        ownerId: optionsArg.ownerId ?? existing?.ownerId,
        tenantId: optionsArg.tenantId ?? existing?.tenantId,
        allowedActors: optionsArg.allowedActors ?? existing?.allowedActors,
        customMetadata: optionsArg.metadata ?? existing?.customMetadata,
        expiresAt: computeExpiresAt(optionsArg.ttlSeconds, optionsArg.expiresAt),
      });
    } catch (err) {
      ops.errors += 1;
      throw err;
    } finally {
      recordLatency(start);
    }
  }

  async function uploadFile(input: StorageUploadFileInput): Promise<StorageObjectMetadata> {
    ensureOpen();
    if (!isPlainRecord(input) || typeof input.filename !== 'string' || !(input.bytes instanceof Uint8Array)) {
      ops.validationRejections += 1;
      throw new ValdevraStorageError('VALIDATION_FAILED', 'uploadFile requires a plain object with string filename and Uint8Array bytes', 400);
    }
    const check = validateUploadFile({
      filename: input.filename,
      bytes: input.bytes,
      declaredMime: input.declaredMime,
      maxBytes: maxFileSizeBytes,
      allowedMimes,
    });
    if (!check.valid) {
      ops.validationRejections += 1;
      throw new ValdevraStorageError('VALIDATION_FAILED', check.errors.join('; '), 400, {
        filename: check.sanitizedFilename,
        errors: check.errors,
      });
    }

    const safeFile = sanitizeFilename(input.filename);
    const derivedKey = input.key
      ? normalizeStorageKey(input.key)
      : input.prefix
      ? normalizeStorageKey(`${input.prefix.replace(/\/+$/g, '')}/${randomTokenHex(6)}-${safeFile}`)
      : normalizeStorageKey(`${randomTokenHex(6)}-${safeFile}`);

    return put({
      key: derivedKey,
      data: input.bytes,
      filename: safeFile,
      contentType: check.detectedMime ?? check.declaredMime ?? 'application/octet-stream',
      acl: input.acl,
      ownerId: input.ownerId,
      tenantId: input.tenantId,
      allowedActors: input.allowedActors,
      metadata: {
        originalFilename: safeFile,
        ...(input.metadata ?? {}),
      },
      ttlSeconds: input.ttlSeconds,
      actorId: input.actorId ?? input.ownerId,
    });
  }

  async function get(key: string, context?: StorageAccessContext): Promise<StorageObject | null> {
    const start = performance.now();
    ensureOpen();
    ops.gets += 1;
    try {
      const cleanKey = normalizeStorageKey(key);
      const found = await adapter.get(cleanKey);
      if (!found) return null;
      if (isObjectExpired(found)) {
        await adapter.delete(cleanKey);
        return null;
      }
      await checkAccess('read', context, found);
      return found;
    } catch (err) {
      if (!(err instanceof ValdevraStorageError && err.code === 'FORBIDDEN')) ops.errors += 1;
      throw err;
    } finally {
      recordLatency(start);
    }
  }

  async function getStream(
    key: string,
    optionsArg: StorageAccessContext & { range?: StorageByteRange } = {}
  ): Promise<StorageStreamResult | null> {
    const start = performance.now();
    ensureOpen();
    ops.streams += 1;
    try {
      const cleanKey = normalizeStorageKey(key);
      const meta = await adapter.head(cleanKey);
      if (!meta) return null;
      if (isObjectExpired(meta)) {
        await adapter.delete(cleanKey);
        return null;
      }
      await checkAccess('read', optionsArg, meta);

      if (typeof adapter.getStream === 'function') {
        return await adapter.getStream(cleanKey, optionsArg.range);
      }
      const full = await adapter.get(cleanKey);
      if (!full) return null;
      const sliced = sliceToStream(full.data, optionsArg.range, safeOptions.chunkSizeBytes as number | undefined);
      return {
        metadata: meta,
        stream: sliced.stream,
        ...(sliced.resolvedRange ? { range: sliced.resolvedRange } : {}),
      };
    } catch (err) {
      if (!(err instanceof ValdevraStorageError && err.code === 'FORBIDDEN')) ops.errors += 1;
      throw err;
    } finally {
      recordLatency(start);
    }
  }

  async function head(key: string, context?: StorageAccessContext): Promise<StorageObjectMetadata | null> {
    const start = performance.now();
    ensureOpen();
    ops.heads += 1;
    try {
      const cleanKey = normalizeStorageKey(key);
      const meta = await adapter.head(cleanKey);
      if (!meta) return null;
      if (isObjectExpired(meta)) {
        await adapter.delete(cleanKey);
        return null;
      }
      await checkAccess('read', context, meta);
      return meta;
    } finally {
      recordLatency(start);
    }
  }

  async function exists(key: string, context?: StorageAccessContext): Promise<boolean> {
    const meta = await head(key, context);
    return meta !== null;
  }

  async function list(
    listOptions: StorageListOptions & { context?: StorageAccessContext } = {}
  ): Promise<StorageListResult> {
    const start = performance.now();
    ensureOpen();
    ops.lists += 1;
    try {
      if (typeof safeOptions.authorize === 'function' && listOptions.context) {
        const prefixKey = listOptions.prefix ? normalizeStorageKey(listOptions.prefix, { allowPrefix: true }) : '*';
        await checkAccess('list', listOptions.context, { key: prefixKey });
      }
      const res = await adapter.list(listOptions);
      if (!listOptions.context?.tenantId && !listOptions.context?.actorId) {
        return res;
      }
      const ctx = listOptions.context;
      const visible = res.objects.filter((m) => {
        if (m.tenantId && ctx.tenantId !== m.tenantId) return false;
        if (m.acl === 'public-read') return true;
        if (m.acl === 'authenticated') return Boolean(ctx.actorId);
        if (!m.ownerId) {
          if (m.allowedActors?.length) {
            return Boolean(ctx.actorId && m.allowedActors.includes(ctx.actorId));
          }
          return true;
        }
        return m.ownerId === ctx.actorId || Boolean(ctx.actorId && m.allowedActors?.includes(ctx.actorId));
      });
      return {
        objects: visible,
        cursor: res.cursor,
        truncated: res.truncated,
      };
    } finally {
      recordLatency(start);
    }
  }

  async function remove(key: string, context?: StorageAccessContext): Promise<boolean> {
    const start = performance.now();
    ensureOpen();
    ops.deletes += 1;
    try {
      const cleanKey = normalizeStorageKey(key);
      const existing = await adapter.head(cleanKey);
      if (!existing) return false;
      await checkAccess('delete', context, existing);
      return await adapter.delete(cleanKey);
    } finally {
      recordLatency(start);
    }
  }

  async function deleteMany(keys: string[], context?: StorageAccessContext): Promise<number> {
    if (!Array.isArray(keys)) {
      throw new ValdevraStorageError('VALIDATION_FAILED', 'deleteMany keys must be an array', 400);
    }
    let removed = 0;
    for (const key of keys) {
      if (await remove(key, context)) removed += 1;
    }
    return removed;
  }

  async function deletePrefix(prefix: string, context?: StorageAccessContext): Promise<number> {
    ensureOpen();
    const cleanPrefix = normalizeStorageKey(prefix, { allowPrefix: true });
    let removed = 0;
    let cursor: string | undefined;
    const seenCursors = new Set<string>();
    for (let page = 0; page < 200; page++) {
      const res = await adapter.list({ prefix: cleanPrefix, cursor, limit: 200, includeExpired: true });
      for (const obj of res.objects) {
        if (await remove(obj.key, context)) removed += 1;
      }
      if (!res.truncated || typeof res.cursor !== 'string' || !res.cursor || seenCursors.has(res.cursor)) break;
      seenCursors.add(res.cursor);
      cursor = res.cursor;
    }
    return removed;
  }

  async function copy(
    sourceKey: string,
    destinationKey: string,
    optionsArg: {
      context?: StorageAccessContext;
      acl?: StorageAcl;
      ownerId?: string;
      tenantId?: string;
      metadata?: Record<string, string | number | boolean>;
      ttlSeconds?: number;
    } = {}
  ): Promise<StorageObjectMetadata> {
    const start = performance.now();
    ensureOpen();
    ops.copies += 1;
    try {
      const srcClean = normalizeStorageKey(sourceKey);
      const dstClean = normalizeStorageKey(destinationKey);
      const srcMeta = await adapter.head(srcClean);
      if (!srcMeta || isObjectExpired(srcMeta)) {
        throw new ValdevraStorageError('NOT_FOUND', `Source object "${sourceKey}" not found`, 404);
      }
      await checkAccess('read', optionsArg.context, srcMeta);
      const dstOwner = optionsArg.ownerId ?? optionsArg.context?.actorId ?? srcMeta.ownerId;
      const dstTenant = optionsArg.tenantId ?? optionsArg.context?.tenantId ?? srcMeta.tenantId;
      await enforceTotalQuota(dstClean, srcMeta.sizeBytes);
      const expiresAt = computeExpiresAt(optionsArg.ttlSeconds, undefined);

      if (typeof adapter.copy === 'function') {
        return await adapter.copy(srcClean, dstClean, {
          acl: optionsArg.acl ?? srcMeta.acl,
          ownerId: dstOwner,
          tenantId: dstTenant,
          customMetadata: optionsArg.metadata ?? srcMeta.customMetadata,
          ...(expiresAt !== null ? { expiresAt } : {}),
        });
      }
      const full = await adapter.get(srcClean);
      if (!full) {
        throw new ValdevraStorageError('NOT_FOUND', `Source object "${sourceKey}" not found`, 404);
      }
      return await adapter.put({
        key: dstClean,
        data: full.data,
        contentType: full.contentType,
        etag: full.etag,
        sha256: full.sha256,
        acl: optionsArg.acl ?? full.acl,
        ownerId: dstOwner,
        tenantId: dstTenant,
        allowedActors: full.allowedActors,
        customMetadata: optionsArg.metadata ?? full.customMetadata,
        expiresAt: expiresAt ?? full.expiresAt,
      });
    } finally {
      recordLatency(start);
    }
  }

  async function move(
    sourceKey: string,
    destinationKey: string,
    optionsArg: Parameters<typeof copy>[2] = {}
  ): Promise<StorageObjectMetadata> {
    const srcClean = normalizeStorageKey(sourceKey);
    const dstClean = normalizeStorageKey(destinationKey);
    const copied = await copy(srcClean, dstClean, optionsArg);
    if (srcClean !== dstClean) {
      await remove(srcClean, optionsArg?.context);
    }
    return copied;
  }

  async function updateMetadata(
    key: string,
    patch: {
      acl?: StorageAcl;
      allowedActors?: string[];
      metadata?: Record<string, string | number | boolean>;
      ttlSeconds?: number | null;
    },
    context?: StorageAccessContext
  ): Promise<StorageObjectMetadata | null> {
    ensureOpen();
    const cleanKey = normalizeStorageKey(key);
    const existing = await adapter.head(cleanKey);
    if (!existing || isObjectExpired(existing)) return null;
    await checkAccess('write', context, existing);

    const expiresAt =
      patch.ttlSeconds === null
        ? null
        : patch.ttlSeconds !== undefined
        ? computeExpiresAt(patch.ttlSeconds)
        : undefined;

    if (typeof adapter.updateMetadata === 'function') {
      return adapter.updateMetadata(cleanKey, {
        acl: patch.acl,
        allowedActors: patch.allowedActors,
        customMetadata: patch.metadata,
        expiresAt,
      });
    }
    const full = await adapter.get(cleanKey);
    if (!full) return null;
    return adapter.put({
      key: cleanKey,
      data: full.data,
      contentType: full.contentType,
      etag: full.etag,
      sha256: full.sha256,
      acl: patch.acl ?? full.acl,
      ownerId: full.ownerId,
      tenantId: full.tenantId,
      allowedActors: patch.allowedActors ?? full.allowedActors,
      customMetadata: { ...full.customMetadata, ...(patch.metadata ?? {}) },
      createdAt: full.createdAt,
      expiresAt: expiresAt !== undefined ? expiresAt : full.expiresAt,
    });
  }

  async function createSignedUrl(input: StorageSignedUrlOptions): Promise<StorageSignedUrlResult> {
    ensureOpen();
    if (!isPlainRecord(input)) {
      throw new ValdevraStorageError('VALIDATION_FAILED', 'createSignedUrl options must be a plain object', 400);
    }
    const cleanKey = normalizeStorageKey(input.key);
    const action = input.action ?? 'read';
    const rawTtl = input.ttlSeconds ?? defaultSignedUrlTtlSeconds;
    if (!Number.isFinite(rawTtl)) {
      throw new ValdevraStorageError('VALIDATION_FAILED', 'Signed URL ttlSeconds must be a finite number', 400);
    }
    const ttlSeconds = Math.max(1, Math.floor(rawTtl));
    const expiresAt = toSafeIso(Date.now() + ttlSeconds * 1000);
    if (!expiresAt) {
      throw new ValdevraStorageError('VALIDATION_FAILED', 'Signed URL ttlSeconds exceeds valid date range', 400);
    }

    const meta = await adapter.head(cleanKey);
    if (action === 'read' && meta) {
      await checkAccess('sign', { actorId: input.actorId, tenantId: input.tenantId }, meta);
    } else if (meta) {
      await checkAccess('write', { actorId: input.actorId, tenantId: input.tenantId }, meta);
    }

    if (input.native && typeof adapter.getNativeSignedUrl === 'function') {
      const nativeUrl = await adapter.getNativeSignedUrl(cleanKey, {
        method: action === 'write' ? 'PUT' : 'GET',
        expiresSeconds: ttlSeconds,
        contentType: input.contentType,
      });
      if (nativeUrl) {
        ops.signedUrlsIssued += 1;
        return {
          url: nativeUrl,
          token: '',
          expiresAt,
          native: true,
          claims: null,
        };
      }
    }

    const secret = input.secret?.trim() || defaultSigningSecret;
    if (!secret) {
      throw new ValdevraStorageError(
        'INVALID_CONFIG',
        'signingSecret is required to issue signed storage URLs',
        500
      );
    }

    if (input.maxBytes !== undefined && (!Number.isFinite(input.maxBytes) || input.maxBytes <= 0)) {
      throw new ValdevraStorageError('VALIDATION_FAILED', 'Signed URL maxBytes must be a positive finite number', 400);
    }

    const claims: SignedStorageClaims = {
      v: 1,
      disk: name,
      key: cleanKey,
      action,
      jti: randomTokenHex(10),
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      ...(input.tenantId ? { tenantId: input.tenantId } : {}),
      ...(input.maxBytes !== undefined ? { maxBytes: Math.floor(input.maxBytes) } : {}),
      ...(input.allowedMimeTypes ? { allowedMimeTypes: [...input.allowedMimeTypes] } : {}),
      ...(input.contentType ? { contentType: normalizeMime(input.contentType) } : {}),
      ...(input.contentDisposition ? { contentDisposition: input.contentDisposition } : {}),
      ...(input.filename ? { filename: sanitizeFilename(input.filename) } : {}),
      ...(input.singleUse ? { singleUse: true } : {}),
    };

    const payloadB64 = toBase64Url(
      utf8.encode(
        stringifyJsonStrict(
          claims,
          'Signed URL claims serialization failed',
          (msg) => new ValdevraStorageError('VALIDATION_FAILED', msg, 400)
        )
      )
    );
    const cryptoKey = await importSigningKey(secret);
    const sigBuf = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, utf8.encode(payloadB64));
    const token = `${payloadB64}.${toBase64Url(new Uint8Array(sigBuf))}`;

    const untrimmedBaseUrl = input.baseUrl ?? 'https://storage.local/objects';
    const rawBaseUrl = untrimmedBaseUrl.trim();
    if (CONTROL_CHAR_RE.test(untrimmedBaseUrl) || !HTTP_HIER_RE.test(rawBaseUrl)) {
      throw new ValdevraStorageError(
        'VALIDATION_FAILED',
        'Signed URL baseUrl must use http or https protocol',
        400
      );
    }
    let base: URL;
    try {
      base = new URL(rawBaseUrl);
    } catch {
      throw new ValdevraStorageError(
        'VALIDATION_FAILED',
        'Signed URL baseUrl must be a valid http or https URL',
        400
      );
    }
    if (base.protocol !== 'http:' && base.protocol !== 'https:') {
      throw new ValdevraStorageError(
        'VALIDATION_FAILED',
        'Signed URL baseUrl must use http or https protocol',
        400
      );
    }
    if (base.username || base.password) {
      throw new ValdevraStorageError(
        'VALIDATION_FAILED',
        'Signed URL baseUrl must not contain embedded credentials',
        400
      );
    }
    base.searchParams.set('key', cleanKey);
    base.searchParams.set('token', token);
    ops.signedUrlsIssued += 1;

    return {
      url: base.toString(),
      token,
      expiresAt,
      native: false,
      claims,
    };
  }

  async function verifySignedToken(
    token: string,
    verifyOptions: {
      expectedAction?: 'read' | 'write';
      expectedKey?: string;
      consume?: boolean;
      secret?: string;
    } = {}
  ): Promise<SignedStorageClaims | null> {
    const safeVerifyOptions = isPlainRecord(verifyOptions) ? verifyOptions : {};
    const secret =
      (typeof safeVerifyOptions.secret === 'string' ? safeVerifyOptions.secret.trim() : '') ||
      defaultSigningSecret;
    if (!secret || typeof token !== 'string' || !token) return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;

    const payloadB64 = token.slice(0, dot);
    const providedSig = fromBase64Url(token.slice(dot + 1));
    if (!providedSig) return null;

    const cryptoKey = await importSigningKey(secret);
    const expectedSigBuf = await globalThis.crypto.subtle.sign(
      'HMAC',
      cryptoKey,
      utf8.encode(payloadB64)
    );
    if (!constantTimeEquals(providedSig, new Uint8Array(expectedSigBuf))) return null;

    const payloadBytes = fromBase64Url(payloadB64);
    if (!payloadBytes) return null;

    let claims: SignedStorageClaims;
    try {
      claims = sanitizeStorageJson(
        JSON.parse(utf8Dec.decode(payloadBytes))
      ) as SignedStorageClaims;
    } catch {
      return null;
    }

    if (
      !claims ||
      typeof claims !== 'object' ||
      Array.isArray(claims) ||
      claims.v !== 1 ||
      claims.disk !== name ||
      typeof claims.key !== 'string'
    ) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || nowSec >= claims.exp) {
      return null;
    }
    if (verifyOptions.expectedAction && claims.action !== verifyOptions.expectedAction) {
      return null;
    }
    if (verifyOptions.expectedKey) {
      let normalizedExpected: string;
      try {
        normalizedExpected = normalizeStorageKey(verifyOptions.expectedKey);
      } catch {
        return null;
      }
      if (normalizedExpected !== claims.key) {
        return null;
      }
    }

    if (claims.singleUse) {
      if (typeof claims.jti !== 'string' || !claims.jti) return null;
      for (const [id, exp] of consumedTokenIds.entries()) {
        if (exp <= nowSec) consumedTokenIds.delete(id);
      }
      if (consumedTokenIds.has(claims.jti)) {
        throw new ValdevraStorageError('TOKEN_REPLAYED', 'Single-use signed storage token has already been used', 403);
      }
      if (safeVerifyOptions.consume !== false) {
        consumedTokenIds.set(claims.jti, claims.exp);
      }
    }

    return claims;
  }

  async function verifySignedUrl(
    rawUrl: string | URL,
    verifyOptions: { expectedAction?: 'read' | 'write'; consume?: boolean; secret?: string } = {}
  ): Promise<SignedStorageClaims | null> {
    let parsed: URL;
    try {
      if (typeof rawUrl === 'string') {
        if (CONTROL_CHAR_RE.test(rawUrl)) return null;
        const trimmed = rawUrl.trim();
        if (!HTTP_HIER_RE.test(trimmed)) return null;
        parsed = new URL(trimmed);
      } else if (rawUrl && typeof rawUrl === 'object' && 'searchParams' in rawUrl && typeof rawUrl.protocol === 'string') {
        parsed = rawUrl;
      } else {
        return null;
      }
      if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) {
        return null;
      }
    } catch {
      return null;
    }
    const token = parsed.searchParams.get('token');
    if (!token) return null;
    const keyParam = parsed.searchParams.get('key');
    return verifySignedToken(token, {
      ...verifyOptions,
      ...(keyParam ? { expectedKey: keyParam } : {}),
    });
  }

  async function serveDownloadResponse(
    request: Request,
    key: string,
    serveOptions: StorageServeOptions = {}
  ): Promise<Response> {
    ensureOpen();
    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }

    let cleanKey: string;
    try {
      cleanKey = normalizeStorageKey(key);
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err instanceof Error ? err.message : 'Invalid key' }),
        { status: 400, headers: { 'content-type': 'application/json' } }
      );
    }

    const meta = await adapter.head(cleanKey);
    if (!meta || isObjectExpired(meta)) {
      if (meta) await adapter.delete(cleanKey);
      return new Response('Not Found', { status: 404 });
    }

    if (!serveOptions.skipAuth) {
      try {
        await checkAccess('read', serveOptions.actor, meta);
      } catch (err) {
        return new Response(
          JSON.stringify({ error: err instanceof Error ? err.message : 'Forbidden' }),
          { status: 403, headers: { 'content-type': 'application/json' } }
        );
      }
    }

    const ifNoneMatch = request.headers.get('if-none-match');
    if (matchesIfNoneMatch(ifNoneMatch, meta.etag)) {
      return new Response(null, {
        status: 304,
        headers: {
          etag: meta.etag,
          'cache-control': serveOptions.cacheControl ?? 'private, max-age=0, must-revalidate',
        },
      });
    }

    const disposition = serveOptions.disposition ?? 'attachment';
    const filename = sanitizeFilename(
      serveOptions.filename ?? cleanKey.split('/').pop() ?? 'download.bin'
    );
    const baseHeaders: Record<string, string> = {
      'content-type': meta.contentType,
      etag: meta.etag,
      'accept-ranges': 'bytes',
      'x-content-type-options': 'nosniff',
      'content-disposition': `${disposition}; filename="${filename}"`,
      'cache-control': serveOptions.cacheControl ?? 'private, max-age=0, must-revalidate',
      ...(disposition === 'inline' && /html|svg|xml|javascript|ecmascript/i.test(meta.contentType)
        ? { 'content-security-policy': "default-src 'none'; sandbox" }
        : {}),
    };

    const rangeHeader = request.headers.get('range');
    let byteRange: StorageByteRange | undefined;
    if (rangeHeader) {
      const parsed = parseRangeHeader(rangeHeader, meta.sizeBytes);
      if (parsed === 'unsatisfiable') {
        return new Response(null, {
          status: 416,
          headers: { 'content-range': `bytes */${meta.sizeBytes}` },
        });
      }
      if (parsed) byteRange = parsed;
    }

    if (method === 'HEAD') {
      baseHeaders['content-length'] = String(
        byteRange ? byteRange.end! - byteRange.start + 1 : meta.sizeBytes
      );
      if (byteRange) {
        baseHeaders['content-range'] = `bytes ${byteRange.start}-${byteRange.end}/${meta.sizeBytes}`;
      }
      return new Response(null, { status: byteRange ? 206 : 200, headers: baseHeaders });
    }

    const streamed = await (typeof adapter.getStream === 'function'
      ? adapter.getStream(cleanKey, byteRange)
      : (async () => {
          const obj = await adapter.get(cleanKey);
          if (!obj) return null;
          const sliced = sliceToStream(obj.data, byteRange, safeOptions.chunkSizeBytes as number | undefined);
          return {
            metadata: meta,
            stream: sliced.stream,
            ...(sliced.resolvedRange ? { range: sliced.resolvedRange } : {}),
          };
        })());

    if (!streamed) {
      return new Response('Not Found', { status: 404 });
    }

    if (streamed.range) {
      baseHeaders['content-range'] = `bytes ${streamed.range.start}-${streamed.range.end}/${streamed.range.total}`;
      baseHeaders['content-length'] = String(streamed.range.end - streamed.range.start + 1);
      return new Response(streamed.stream, { status: 206, headers: baseHeaders });
    }

    baseHeaders['content-length'] = String(meta.sizeBytes);
    return new Response(streamed.stream, { status: 200, headers: baseHeaders });
  }

  function createHttpHandler(handlerOptions: {
    basePath?: string;
    resolveActor?: (
      request: Request
    ) => Promise<StorageAccessContext | undefined> | StorageAccessContext | undefined;
    allowDirectAuthenticatedRoutes?: boolean;
  } = {}) {
    const safeHandlerOptions = isPlainRecord(handlerOptions) ? handlerOptions : {};
    const basePath = (typeof safeHandlerOptions.basePath === 'string' ? safeHandlerOptions.basePath : '/storage').replace(/\/+$/, '');
    const allowDirect = (safeHandlerOptions.allowDirectAuthenticatedRoutes as boolean | undefined) ?? true;

    return async function storageHttpHandler(request: Request): Promise<Response> {
      try {
        ensureOpen();
        let url: URL;
        try {
          url = new URL(request.url, 'http://localhost');
        } catch {
          return new Response(JSON.stringify({ error: 'Invalid request URL' }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          });
        }
        const method = request.method.toUpperCase();
        const matchesBasePath =
          basePath === ''
            ? url.pathname.startsWith('/')
            : url.pathname === basePath || url.pathname.startsWith(`${basePath}/`);
        const token = url.searchParams.get('token');
        const keyQuery = url.searchParams.get('key');
        if (!matchesBasePath && !keyQuery && !token) {
          return new Response(JSON.stringify({ error: 'Not Found' }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          });
        }
        let pathTail = '';
        if (matchesBasePath) {
          const rawTail = url.pathname.slice(basePath.length).replace(/^\/+/, '');
          if (rawTail) {
            try {
              pathTail = decodeURIComponent(rawTail);
            } catch {
              return new Response(JSON.stringify({ error: 'Malformed object key encoding', code: 'INVALID_KEY' }), {
                status: 400,
                headers: { 'content-type': 'application/json' },
              });
            }
            if (CONTROL_CHAR_RE.test(pathTail)) {
              return new Response(JSON.stringify({ error: 'Object key contains invalid control characters', code: 'INVALID_KEY' }), {
                status: 400,
                headers: { 'content-type': 'application/json' },
              });
            }
          }
        }
        if (keyQuery && CONTROL_CHAR_RE.test(keyQuery)) {
          return new Response(JSON.stringify({ error: 'Object key contains invalid control characters', code: 'INVALID_KEY' }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (keyQuery && pathTail && keyQuery !== pathTail) {
          return new Response(
            JSON.stringify({
              error: 'Conflicting storage object key between path and query parameter',
              code: 'INVALID_KEY',
            }),
            { status: 400, headers: { 'content-type': 'application/json' } }
          );
        }
        const keyFromUrl = keyQuery || pathTail;

        if (token) {
          let expectedAction: 'read' | 'write';
          if (method === 'GET' || method === 'HEAD') {
            expectedAction = 'read';
          } else if (method === 'PUT' || method === 'POST') {
            expectedAction = 'write';
          } else {
            return new Response('Method Not Allowed', {
              status: 405,
              headers: { allow: 'GET, HEAD, PUT, POST' },
            });
          }
          const claims = await verifySignedToken(token, {
            expectedAction,
            ...(keyFromUrl ? { expectedKey: keyFromUrl } : {}),
          });
          if (!claims) {
            return new Response(JSON.stringify({ error: 'Invalid or expired storage token' }), {
              status: 403,
              headers: { 'content-type': 'application/json' },
            });
          }

          if (expectedAction === 'read') {
            return serveDownloadResponse(request, claims.key, {
              skipAuth: true,
              disposition: claims.contentDisposition,
              filename: claims.filename,
            });
          }

          const effectiveMaxBytes =
            claims.maxBytes !== undefined ? Math.min(claims.maxBytes, maxFileSizeBytes) : maxFileSizeBytes;
          if (isContentLengthExceeded(request.headers.get('content-length'), effectiveMaxBytes)) {
            return new Response(
              JSON.stringify({ error: `Payload exceeds signed maxBytes (${effectiveMaxBytes}B)` }),
              { status: 413, headers: { 'content-type': 'application/json' } }
            );
          }
          const rawBytes = request.body
            ? await readStreamWithLimit(request.body, effectiveMaxBytes)
            : new Uint8Array(await request.arrayBuffer());
          if (rawBytes.byteLength > effectiveMaxBytes) {
            return new Response(
              JSON.stringify({ error: `Payload exceeds signed maxBytes (${effectiveMaxBytes}B)` }),
              { status: 413, headers: { 'content-type': 'application/json' } }
            );
          }

          const reqMime = normalizeMime(request.headers.get('content-type'));
          if (claims.contentType && reqMime !== claims.contentType) {
            return new Response(
              JSON.stringify({ error: `Expected content-type "${claims.contentType}"` }),
              { status: 415, headers: { 'content-type': 'application/json' } }
            );
          }
          if (
            claims.allowedMimeTypes &&
            claims.allowedMimeTypes.length > 0 &&
            !claims.allowedMimeTypes.map((m) => normalizeMime(m)).includes(reqMime)
          ) {
            return new Response(
              JSON.stringify({ error: `Content-type "${reqMime}" is not allowed by signed token` }),
              { status: 415, headers: { 'content-type': 'application/json' } }
            );
          }

          const saved = await put({
            key: claims.key,
            data: rawBytes,
            filename: claims.filename,
            contentType: reqMime,
            ownerId: claims.actorId,
            tenantId: claims.tenantId,
            actorId: claims.actorId,
          });
          return new Response(JSON.stringify(saved), {
            status: 201,
            headers: { 'content-type': 'application/json', etag: saved.etag },
          });
        }

        if (!allowDirect) {
          return new Response(JSON.stringify({ error: 'Signed token required' }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          });
        }

        const actor =
          typeof safeHandlerOptions.resolveActor === 'function'
            ? await (safeHandlerOptions.resolveActor as (request: Request) => Promise<StorageAccessContext | undefined> | StorageAccessContext | undefined)(request)
            : undefined;
        if (!keyFromUrl) {
          if (method === 'GET' || method === 'HEAD') {
            const prefix = url.searchParams.get('prefix') ?? undefined;
            const limitParam = url.searchParams.get('limit')?.trim() ?? null;
            let limit: number | undefined;
            if (limitParam !== null && limitParam !== '') {
              if (!/^\d+$/.test(limitParam)) {
                return new Response(JSON.stringify({ error: 'Invalid limit query parameter' }), {
                  status: 400,
                  headers: { 'content-type': 'application/json' },
                });
              }
              const parsedLimit = Number(limitParam);
              if (!Number.isSafeInteger(parsedLimit) || parsedLimit <= 0) {
                return new Response(JSON.stringify({ error: 'Invalid limit query parameter' }), {
                  status: 400,
                  headers: { 'content-type': 'application/json' },
                });
              }
              limit = Math.min(parsedLimit, 1000);
            }
            const listed = await list({
              prefix,
              cursor: url.searchParams.get('cursor') ?? undefined,
              limit,
              context: actor,
            });
            return new Response(method === 'HEAD' ? null : JSON.stringify(listed), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          return new Response(JSON.stringify({ error: 'Storage object key is required' }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          });
        }

        if (method === 'GET' || method === 'HEAD') {
          return serveDownloadResponse(request, keyFromUrl, { actor });
        }
        if (method === 'PUT' || method === 'POST') {
          if (isContentLengthExceeded(request.headers.get('content-length'), maxFileSizeBytes)) {
            return new Response(
              JSON.stringify({ error: `Payload exceeds maxFileSizeBytes (${maxFileSizeBytes}B)` }),
              { status: 413, headers: { 'content-type': 'application/json' } }
            );
          }
          const bytes = request.body
            ? await readStreamWithLimit(request.body, maxFileSizeBytes)
            : new Uint8Array(await request.arrayBuffer());
          if (bytes.byteLength > maxFileSizeBytes) {
            return new Response(
              JSON.stringify({ error: `Payload exceeds maxFileSizeBytes (${maxFileSizeBytes}B)` }),
              { status: 413, headers: { 'content-type': 'application/json' } }
            );
          }
          const saved = await put({
            key: keyFromUrl,
            data: bytes,
            contentType: request.headers.get('content-type') ?? undefined,
            ownerId: actor?.actorId,
            tenantId: actor?.tenantId,
            actorId: actor?.actorId,
          });
          return new Response(JSON.stringify(saved), {
            status: 201,
            headers: { 'content-type': 'application/json', etag: saved.etag },
          });
        }
        if (method === 'DELETE') {
          const deleted = await remove(keyFromUrl, actor);
          if (!deleted) {
            return new Response('Not Found', { status: 404 });
          }
          return new Response(null, { status: 204 });
        }

        return new Response('Method Not Allowed', {
          status: 405,
          headers: { allow: 'GET, HEAD, PUT, POST, DELETE' },
        });
      } catch (err) {
        if (err instanceof ValdevraStorageError) {
          return new Response(JSON.stringify({ error: err.message, code: err.code }), {
            status: err.statusCode,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ error: 'Internal storage error' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
    };
  }

  async function pruneExpired(): Promise<{ deleted: number; freedBytes: number }> {
    ensureOpen();
    const all = await scanAllObjects(true);
    const nowMs = Date.now();
    let deleted = 0;
    let freedBytes = 0;
    for (const meta of all) {
      if (isObjectExpired(meta, nowMs)) {
        if (await adapter.delete(meta.key)) {
          deleted += 1;
          freedBytes += meta.sizeBytes;
        }
      }
    }
    return { deleted, freedBytes };
  }

  async function runLifecycle(): Promise<StorageLifecycleReport> {
    ensureOpen();
    lifecycleRuns += 1;
    const nowMs = Date.now();
    const expired = await pruneExpired();
    let ruleDeleted = 0;
    let ruleFreed = 0;

    if (lifecycleRules.length > 0) {
      const remaining = await scanAllObjects(false);
      for (const meta of remaining) {
        const updatedMs = Date.parse(meta.updatedAt || meta.createdAt);
        if (!Number.isFinite(updatedMs)) continue;
        const ageSeconds = (nowMs - updatedMs) / 1000;
        const matchedRule = lifecycleRules.find((rule) => {
          if (ageSeconds < rule.maxAgeSeconds) return false;
          if (!rule.prefix) return true;
          const cleanPfx = normalizeStorageKey(rule.prefix, { allowPrefix: true });
          return meta.key === cleanPfx || meta.key.startsWith(`${cleanPfx}/`) || meta.key.startsWith(cleanPfx);
        });
        if (matchedRule && (matchedRule.action ?? 'delete') === 'delete') {
          if (await adapter.delete(meta.key)) {
            ruleDeleted += 1;
            ruleFreed += meta.sizeBytes;
          }
        }
      }
    }

    return {
      expiredDeleted: expired.deleted,
      ruleDeleted,
      freedBytes: expired.freedBytes + ruleFreed,
      ranAt: new Date(nowMs).toISOString(),
    };
  }

  async function getDiagnostics(): Promise<StorageDiagnostics> {
    const all = closed ? [] : await scanAllObjects(false);
    const totalBytes = all.reduce((sum, m) => sum + m.sizeBytes, 0);
    return {
      name,
      kind: adapter.kind,
      closed,
      objectCount: all.length,
      totalBytes,
      quotaBytes: maxTotalBytes ?? null,
      utilizationRatio: maxTotalBytes ? Number((totalBytes / maxTotalBytes).toFixed(4)) : null,
      avgLatencyMs: latencySamples > 0 ? Number((latencySumMs / latencySamples).toFixed(3)) : 0,
      operations: { ...ops },
      lifecycleRuns,
    };
  }

  async function checkHealth(healthOpts: StorageHealthOptions = {}): Promise<StorageHealthReport> {
    return checkStorageHealth(disk, healthOpts);
  }

  async function close(): Promise<void> {
    if (closed) return;
    closed = true;
    consumedTokenIds.clear();
    if (typeof adapter.close === 'function') {
      await adapter.close();
    }
  }

  const disk: StorageDisk = {
    name,
    kind: adapter.kind,
    adapter,
    put,
    putStream,
    uploadFile,
    get,
    getStream,
    head,
    exists,
    list,
    delete: remove,
    deleteMany,
    deletePrefix,
    copy,
    move,
    updateMetadata,
    createSignedUrl,
    verifySignedToken,
    verifySignedUrl,
    serveDownloadResponse,
    createHttpHandler,
    pruneExpired,
    runLifecycle,
    getDiagnostics,
    checkHealth,
    close,
    dispose: close,
  };

  return attachAsyncDispose(disk, close);
}

export async function checkStorageHealth(
  disk: StorageDisk,
  options: StorageHealthOptions = {}
): Promise<StorageHealthReport> {
  const safeOptions = isPlainRecord(options) ? options : {};
  const startedAt = performance.now();
  const timeoutMs = Math.min(MAX_SAFE_TIMER_MS, normalizePositiveStorageInt(safeOptions.timeoutMs as number | undefined, 2000, 10));
  const degradedThreshold =
    typeof safeOptions.degradedUtilizationThreshold === 'number' &&
    Number.isFinite(safeOptions.degradedUtilizationThreshold)
      ? Math.min(1, Math.max(0.01, safeOptions.degradedUtilizationThreshold))
      : 0.9;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const probePromise = (async (): Promise<StorageHealthReport> => {
    if (typeof disk.adapter.ping === 'function') {
      await disk.adapter.ping();
    }
    if (safeOptions.roundtripTest) {
      const probeKey = `__health__/${randomTokenHex(8)}.txt`;
      const probeBytes = utf8.encode('ok');
      const sha256 = await computeSha256(probeBytes);
      await disk.adapter.put({
        key: probeKey,
        data: probeBytes,
        contentType: 'text/plain',
        etag: formatWeakOrStrongEtag(sha256),
        sha256,
        acl: 'private',
      });
      try {
        await disk.adapter.head(probeKey);
      } finally {
        await disk.adapter.delete(probeKey).catch(() => undefined);
      }
    }

    const diag = await disk.getDiagnostics();
    const latencyMs = Number((performance.now() - startedAt).toFixed(2));
    if (diag.closed) {
      return {
        status: 'unhealthy',
        disk: disk.name,
        kind: disk.kind,
        latencyMs,
        message: `Storage disk "${disk.name}" is closed`,
        checkedAt: new Date().toISOString(),
      };
    }

    const overThreshold =
      diag.utilizationRatio !== null && diag.utilizationRatio >= degradedThreshold;
    return {
      status: overThreshold ? 'degraded' : 'healthy',
      disk: disk.name,
      kind: disk.kind,
      latencyMs,
      objectCount: diag.objectCount,
      totalBytes: diag.totalBytes,
      utilizationRatio: diag.utilizationRatio,
      message: overThreshold
        ? `Storage disk "${disk.name}" utilization (${Math.round((diag.utilizationRatio ?? 0) * 100)}%) exceeds threshold`
        : `Storage disk "${disk.name}" (${diag.kind}) is operational`,
      checkedAt: new Date().toISOString(),
    };
  })();

  const timeoutPromise = new Promise<StorageHealthReport>((resolve) => {
    timer = setTimeout(() => {
      resolve({
        status: 'unhealthy',
        disk: disk.name,
        kind: disk.kind,
        latencyMs: Number((performance.now() - startedAt).toFixed(2)),
        message: `Storage health check timed out after ${timeoutMs}ms`,
        checkedAt: new Date().toISOString(),
      });
    }, timeoutMs);
  });

  probePromise.catch(() => {});

  try {
    return await Promise.race([probePromise, timeoutPromise]);
  } catch (err) {
    return {
      status: 'unhealthy',
      disk: disk.name,
      kind: disk.kind,
      latencyMs: Number((performance.now() - startedAt).toFixed(2)),
      message: formatErrorMessage(err),
      checkedAt: new Date().toISOString(),
    };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function createStorageHealthProbe(disk: StorageDisk, options: StorageHealthOptions = {}) {
  return async () => {
    const report = await checkStorageHealth(disk, options);
    return {
      status: report.status,
      message: report.message,
      latencyMs: report.latencyMs,
      details: {
        disk: report.disk,
        kind: report.kind,
        objectCount: report.objectCount ?? 0,
        totalBytes: report.totalBytes ?? 0,
        utilizationRatio: report.utilizationRatio ?? null,
      },
    };
  };
}

export function createStorageRegistry(): StorageRegistry {
  const disks = new Map<string, StorageDisk>();
  let defaultName: string | null = null;

  const registry: StorageRegistry = {
    register(name, disk, options = {}) {
      const safeOpts = isPlainRecord(options) ? options : {};
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName || UNSAFE_STORAGE_META_KEYS.has(cleanName)) {
        throw new ValdevraStorageError(
          'INVALID_CONFIG',
          'Storage disk name must be a non-empty safe identifier',
          400
        );
      }
      disks.set(cleanName, disk);
      if (safeOpts.default || defaultName === null) {
        defaultName = cleanName;
      }
      return registry;
    },
    get(name) {
      const key = (typeof name === 'string' ? name.trim() : '') || defaultName;
      return key ? disks.get(key) : undefined;
    },
    require(name) {
      const targetName = (typeof name === 'string' ? name.trim() : '') || defaultName || '<default>';
      const found = registry.get(name);
      if (!found) {
        throw new ValdevraStorageError('DISK_NOT_FOUND', `Storage disk "${targetName}" is not registered`, 404);
      }
      return found;
    },
    has(name) {
      return typeof name === 'string' && disks.has(name.trim());
    },
    list() {
      return Array.from(disks.entries()).map(([name, disk]) => ({
        name,
        kind: disk.kind,
        isDefault: name === defaultName,
      }));
    },
    setDefault(name) {
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName || !disks.has(cleanName)) {
        throw new ValdevraStorageError('DISK_NOT_FOUND', `Storage disk "${toSafeString(name)}" is not registered`, 404);
      }
      defaultName = cleanName;
      return registry;
    },
    unregister(name) {
      if (typeof name !== 'string') return false;
      const cleanName = name.trim();
      const deleted = disks.delete(cleanName);
      if (deleted && defaultName === cleanName) {
        defaultName = disks.keys().next().value ?? null;
      }
      return deleted;
    },
    async checkAllHealth(options = {}) {
      const results: Record<string, StorageHealthReport> = {};
      let overall: StorageHealthStatus = 'healthy';
      for (const [name, disk] of disks.entries()) {
        const rep = await checkStorageHealth(disk, options);
        if (!UNSAFE_STORAGE_META_KEYS.has(name)) {
          defineSafeProp(results, name, rep);
        }
        if (rep.status === 'unhealthy') overall = 'unhealthy';
        else if (rep.status === 'degraded' && overall === 'healthy') overall = 'degraded';
      }
      return {
        status: overall,
        disks: results,
        checkedAt: new Date().toISOString(),
      };
    },
    async closeAll() {
      const closing = Array.from(disks.values()).map((d) => d.close());
      disks.clear();
      defaultName = null;
      await Promise.all(closing);
    },
    async dispose() {
      await registry.closeAll();
    },
  };

  return attachAsyncDispose(registry, () => registry.closeAll());
}
