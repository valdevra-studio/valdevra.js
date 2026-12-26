import { CONTROL_CHAR_RE, UNSAFE_KEYS as UNSAFE_META_KEYS } from './htmlInternals.ts';
import { fnv1aHex, own, sanitizeSafeTimeoutMs, setOwn as setSafeProp, utf8 } from './runtimeInternals.ts';
import {
  adaptSchema,
  type StandardSchemaV1,
  type ZodLikeSchema,
} from './adapters.ts';
import type { Schema } from './validator.ts';

// ---------------------------------------------------------------------------
// 1. Structured, Tamper-Evident Security Audit Log (FNV-1a + Optional HMAC-SHA256)
// ---------------------------------------------------------------------------

export type AuditCategory =
  | 'auth'
  | 'permission'
  | 'secret'
  | 'capability'
  | 'artifact'
  | 'runtime';

export type AuditOutcome = 'allowed' | 'denied' | 'error';

export interface AuditEventInput {
  category: AuditCategory;
  action: string;
  outcome: AuditOutcome;
  actorId?: string;
  resource?: string;
  detail?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface AuditEventRecord extends AuditEventInput {
  seq: number;
  timestamp: string;
  previousHash: string;
  hash: string;
  hmac?: string;
}

export interface AuditIntegrityResult {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
}

export interface AuditCryptographicIntegrityResult extends AuditIntegrityResult {
  signedCount: number;
  prunedCount: number;
  anchorHash: string;
  reason?: 'hash_chain_mismatch' | 'anchor_mismatch' | 'missing_hmac' | 'invalid_hmac' | 'missing_secret';
}

export interface AuditChainStatus {
  retainedCount: number;
  totalRecorded: number;
  prunedCount: number;
  anchorHash: string;
  headHash: string;
  hasSigningSecret: boolean;
}

const GENESIS_HASH = '0000000000000000';



function canonicalAuditPayload(
  seq: number,
  timestamp: string,
  input: AuditEventInput,
  previousHash: string
): string {
  return JSON.stringify({
    seq,
    timestamp,
    category: input.category,
    action: input.action,
    outcome: input.outcome,
    actorId: input.actorId ?? null,
    resource: input.resource ?? null,
    detail: input.detail ?? null,
    metadata: input.metadata ?? null,
    previousHash,
  });
}

function computeAuditEventHash(
  seq: number,
  timestamp: string,
  input: AuditEventInput,
  previousHash: string
): string {
  const payload = canonicalAuditPayload(seq, timestamp, input, previousHash);
  return `${fnv1aHex(payload)}${fnv1aHex(payload.split('').reverse().join(''))}`;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

async function computeHmacSha256Hex(secret: string, payload: string): Promise<string> {
  const keyBytes = utf8.encode(secret);
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  } finally {
    keyBytes.fill(0);
  }
  const sig = await crypto.subtle.sign('HMAC', key, utf8.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function clampMinInt(val: unknown, min: number, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.floor(val)) : fallback;
}

function formatSchemaIssues(errors: Array<{ path: string; message: string }>): string[] {
  return errors.map((e) => `${e.path}: ${e.message}`);
}

function emitGovAudit(
  log: AuditLog | undefined,
  category: AuditCategory,
  action: string,
  outcome: AuditOutcome,
  resource: string,
  actorId?: string,
  detail?: string,
  metadata?: Record<string, string | number | boolean>
): void {
  log?.record({
    category,
    action,
    outcome,
    actorId,
    resource,
    ...(detail ? { detail } : {}),
    ...(metadata ? { metadata } : {}),
  });
}

function cloneAuditMeta(
  meta: Record<string, string | number | boolean>
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!UNSAFE_META_KEYS.has(k)) setSafeProp(out, k, v);
  }
  return out;
}

function sanitizeEventInput(input: AuditEventInput): AuditEventInput {
  return {
    category: input.category,
    action: input.action,
    outcome: input.outcome,
    ...(input.actorId ? { actorId: input.actorId } : {}),
    ...(input.resource ? { resource: input.resource } : {}),
    ...(input.detail ? { detail: input.detail } : {}),
    ...(input.metadata ? { metadata: cloneAuditMeta(input.metadata) } : {}),
  };
}

function cloneAuditRecord(e: AuditEventRecord): AuditEventRecord {
  return {
    ...e,
    ...(e.metadata ? { metadata: cloneAuditMeta(e.metadata) } : {}),
  };
}

export function createAuditLog(options: { maxEvents?: number; signingSecret?: string } = {}) {
  const maxEvents = clampMinInt(options.maxEvents, 10, 500);
  const signingSecret = options.signingSecret;
  const events: AuditEventRecord[] = [];
  const listeners = new Set<(event: AuditEventRecord) => void>();
  let seq = 0;
  let prunedCount = 0;
  let anchorHash = GENESIS_HASH;
  let lastHash = GENESIS_HASH;
  let asyncQueue: Promise<unknown> = Promise.resolve();

  function appendEntry(entry: AuditEventRecord): AuditEventRecord {
    events.push(entry);
    if (events.length > maxEvents) {
      const evicted = events.shift();
      if (evicted) {
        prunedCount += 1;
        anchorHash = evicted.hash;
      }
    }

    for (const listener of listeners) {
      try {
        listener(cloneAuditRecord(entry));
      } catch {
        // Sink listeners must never break audit recording
      }
    }
    return cloneAuditRecord(entry);
  }

  function record(input: AuditEventInput): AuditEventRecord {
    const nextSeq = ++seq;
    const timestamp = new Date().toISOString();
    const cleanInput = sanitizeEventInput(input);

    const previousHash = lastHash;
    const hash = computeAuditEventHash(nextSeq, timestamp, cleanInput, previousHash);
    lastHash = hash;

    const entry: AuditEventRecord = {
      seq: nextSeq,
      timestamp,
      ...cleanInput,
      previousHash,
      hash,
    };

    return appendEntry(entry);
  }

  function recordAsync(
    input: AuditEventInput,
    recordOpts: { signingSecret?: string } = {}
  ): Promise<AuditEventRecord> {
    const task = async (): Promise<AuditEventRecord> => {
      const cleanInput = sanitizeEventInput(input);
      const secret = recordOpts.signingSecret ?? signingSecret;
      while (true) {
        const expectedPrev = lastHash;
        const nextSeq = seq + 1;
        const timestamp = new Date().toISOString();
        const hash = computeAuditEventHash(nextSeq, timestamp, cleanInput, expectedPrev);

        let hmac: string | undefined;
        if (secret) {
          const sigPayload = `${nextSeq}:${timestamp}:${expectedPrev}:${hash}`;
          hmac = await computeHmacSha256Hex(secret, sigPayload);
        }

        if (lastHash !== expectedPrev || seq !== nextSeq - 1) {
          continue;
        }

        seq = nextSeq;
        lastHash = hash;
        const entry: AuditEventRecord = {
          seq: nextSeq,
          timestamp,
          ...cleanInput,
          previousHash: expectedPrev,
          hash,
          ...(hmac ? { hmac } : {}),
        };

        return appendEntry(entry);
      }
    };

    const next = asyncQueue.then(task, task);
    asyncQueue = next.catch(() => {});
    return next;
  }

  function query(filter: {
    category?: AuditCategory;
    outcome?: AuditOutcome;
    actorId?: string;
    limit?: number;
  } = {}): AuditEventRecord[] {
    let matched = events.filter((e) => {
      if (filter.category && e.category !== filter.category) return false;
      if (filter.outcome && e.outcome !== filter.outcome) return false;
      if (filter.actorId && e.actorId !== filter.actorId) return false;
      return true;
    });
    if (filter.limit !== undefined && Number.isFinite(filter.limit) && filter.limit > 0) {
      matched = matched.slice(-Math.floor(filter.limit));
    }
    return matched.map(cloneAuditRecord);
  }

  function verifyIntegrity(): AuditIntegrityResult {
    if (events.length === 0) return { valid: true, checkedCount: 0 };
    if (events[0].previousHash !== anchorHash) {
      return { valid: false, checkedCount: 1, brokenAtSeq: events[0].seq };
    }
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (
        (i > 0 && ev.previousHash !== events[i - 1].hash) ||
        computeAuditEventHash(ev.seq, ev.timestamp, ev, ev.previousHash) !== ev.hash
      ) {
        return { valid: false, checkedCount: i + 1, brokenAtSeq: ev.seq };
      }
    }
    return { valid: true, checkedCount: events.length };
  }

  async function verifyCryptographicIntegrity(
    verifyOpts: { signingSecret?: string; requireSignatures?: boolean } = {}
  ): Promise<AuditCryptographicIntegrityResult> {
    const chain = verifyIntegrity();
    if (!chain.valid) {
      return {
        ...chain,
        signedCount: 0,
        prunedCount,
        anchorHash,
        reason:
          chain.brokenAtSeq === events[0]?.seq && events[0]?.previousHash !== anchorHash
            ? 'anchor_mismatch'
            : 'hash_chain_mismatch',
      };
    }

    const secret = verifyOpts.signingSecret ?? signingSecret;
    const requireSignatures = verifyOpts.requireSignatures ?? Boolean(secret);
    let signedCount = 0;

    const failCrypto = (
      i: number,
      brokenAtSeq: number,
      reason: AuditCryptographicIntegrityResult['reason']
    ): AuditCryptographicIntegrityResult => ({
      valid: false,
      checkedCount: i + 1,
      brokenAtSeq,
      signedCount,
      prunedCount,
      anchorHash,
      reason,
    });

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev.hmac) {
        if (requireSignatures) return failCrypto(i, ev.seq, 'missing_hmac');
        continue;
      }
      if (!secret) return failCrypto(i, ev.seq, 'missing_secret');
      const expectedSig = await computeHmacSha256Hex(
        secret,
        `${ev.seq}:${ev.timestamp}:${ev.previousHash}:${ev.hash}`
      );
      if (!timingSafeEqualStr(ev.hmac, expectedSig)) return failCrypto(i, ev.seq, 'invalid_hmac');
      signedCount += 1;
    }

    return {
      valid: true,
      checkedCount: events.length,
      signedCount,
      prunedCount,
      anchorHash,
    };
  }

  function exportNdjson(filter: {
    category?: AuditCategory;
    outcome?: AuditOutcome;
    actorId?: string;
    limit?: number;
  } = {}): string {
    const matched = query(filter);
    return matched.map((item) => JSON.stringify(item)).join('\n');
  }

  function getChainStatus(): AuditChainStatus {
    return {
      retainedCount: events.length,
      totalRecorded: seq,
      prunedCount,
      anchorHash,
      headHash: lastHash,
      hasSigningSecret: Boolean(signingSecret),
    };
  }

  function onEvent(listener: (event: AuditEventRecord) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function clear(): void {
    events.length = 0;
    prunedCount = 0;
    anchorHash = lastHash;
  }

  return {
    record,
    recordAsync,
    query,
    verifyIntegrity,
    verifyCryptographicIntegrity,
    exportNdjson,
    getChainStatus,
    onEvent,
    clear,
    count: () => events.length,
  };
}

export type AuditLog = ReturnType<typeof createAuditLog>;

// ---------------------------------------------------------------------------
// 2. Secret Providers & Redaction Guards
// ---------------------------------------------------------------------------

export class ValdevraSecretError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ValdevraSecretError';
    this.code = code;
  }
}

export interface SecretProvider {
  readonly name: string;
  getSecret(key: string): Promise<string | null> | string | null;
  hasSecret?(key: string): Promise<boolean> | boolean;
}

export interface SecretEnvelope {
  readonly key: string;
  readonly provider: string;
  readonly fetchedAt: string;
  reveal(): string;
  toString(): string;
  toJSON(): string;
}

export function createMemorySecretProvider(
  initialSecrets: Record<string, string> = {},
  name = 'memory'
): SecretProvider & { setSecret(key: string, value: string): void; deleteSecret(key: string): boolean } {
  const store = new Map<string, string>(Object.entries(initialSecrets));
  return {
    name,
    getSecret: (key) => store.get(key) ?? null,
    hasSecret: (key) => store.has(key),
    setSecret: (key, value) => {
      store.set(key, value);
    },
    deleteSecret: (key) => store.delete(key),
  };
}

export function createEnvSecretProvider(options: {
  prefix?: string;
  envSource?: Record<string, string | undefined>;
} = {}): SecretProvider {
  const prefix = options.prefix ?? '';
  const readEnv = (): Record<string, string | undefined> => {
    if (options.envSource) return options.envSource;
    const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
    return proc?.env ?? {};
  };

  const getVal = (key: string): string | null => {
    const env = readEnv();
    const fullKey = `${prefix}${key}`;
    if (!own.call(env, fullKey)) return null;
    const val = env[fullKey];
    return typeof val === 'string' && val.length > 0 ? val : null;
  };

  return {
    name: prefix ? `env:${prefix}` : 'env',
    getSecret: getVal,
    hasSecret: (key) => getVal(key) !== null,
  };
}

const DEFAULT_SENSITIVE_KEYS = new Set([
  'password',
  'passwd',
  'secret',
  'token',
  'apikey',
  'api_key',
  'authorization',
  'privatekey',
  'private_key',
  'credential',
  'credentials',
  'cookie',
  'set-cookie',
]);

export function createSecretManager(options: {
  providers?: SecretProvider[];
  defaultTtlSeconds?: number;
  auditLog?: AuditLog;
  redactPatterns?: RegExp[];
  sensitiveKeys?: string[];
} = {}) {
  const providers = options.providers ?? [createEnvSecretProvider()];
  const defaultTtlSeconds =
    typeof options.defaultTtlSeconds === 'number' && Number.isFinite(options.defaultTtlSeconds)
      ? Math.max(0, options.defaultTtlSeconds)
      : 300;
  const redactPatterns = [...(options.redactPatterns ?? [])];
  const sensitiveKeySet = new Set(
    options.sensitiveKeys
      ? options.sensitiveKeys.map((k) => k.trim().toLowerCase()).filter(Boolean)
      : Array.from(DEFAULT_SENSITIVE_KEYS)
  );
  const cache = new Map<string, { value: string; provider: string; expiresAt: number | null }>();
  const knownSecrets = new Set<string>();

  function cacheSecret(cleanKey: string, value: string, provider: string, now: number, ttlOpt?: number): void {
    const rawTtl = ttlOpt ?? defaultTtlSeconds;
    const ttl = Number.isFinite(rawTtl) && rawTtl > 0 ? rawTtl : 0;
    if (ttl > 0) {
      const exp = now + ttl * 1000;
      cache.set(cleanKey, { value, provider, expiresAt: Number.isFinite(exp) ? exp : null });
    } else {
      cache.delete(cleanKey);
    }
    if (value.length >= 4) knownSecrets.add(value);
  }

  function requireSecretKey(key: string): string {
    if (typeof key !== 'string' || CONTROL_CHAR_RE.test(key)) {
      throw new ValdevraSecretError('INVALID_SECRET_KEY', 'Secret key contains illegal control characters');
    }
    const cleanKey = key.trim();
    if (!cleanKey) {
      throw new ValdevraSecretError('INVALID_SECRET_KEY', 'Secret key must be non-empty');
    }
    return cleanKey;
  }

  async function resolveSecret(
    key: string,
    opts: { actorId?: string; bypassCache?: boolean; ttlSeconds?: number } = {}
  ): Promise<SecretEnvelope | null> {
    const cleanKey = requireSecretKey(key);
    const now = Date.now();
    const cached = !opts.bypassCache ? cache.get(cleanKey) : undefined;
    if (cached && (cached.expiresAt === null || now < cached.expiresAt)) {
      emitGovAudit(options.auditLog, 'secret', 'secret:read', 'allowed', cleanKey, opts.actorId, undefined, { provider: cached.provider, cached: true });
      return makeEnvelope(cleanKey, cached.provider, cached.value);
    }

    for (const provider of providers) {
      const val = await provider.getSecret(cleanKey);
      if (val !== null && val !== undefined) {
        cacheSecret(cleanKey, val, provider.name, now, opts.ttlSeconds);
        emitGovAudit(options.auditLog, 'secret', 'secret:read', 'allowed', cleanKey, opts.actorId, undefined, { provider: provider.name, cached: false });
        return makeEnvelope(cleanKey, provider.name, val);
      }
    }

    emitGovAudit(options.auditLog, 'secret', 'secret:read', 'denied', cleanKey, opts.actorId, 'Secret not found in configured providers');
    return null;
  }

  function makeEnvelope(key: string, provider: string, value: string): SecretEnvelope {
    return {
      key,
      provider,
      fetchedAt: new Date().toISOString(),
      reveal: () => value,
      toString: () => '[REDACTED]',
      toJSON: () => '[REDACTED]',
    };
  }

  async function requireSecret(
    key: string,
    opts: { actorId?: string; bypassCache?: boolean; ttlSeconds?: number } = {}
  ): Promise<SecretEnvelope> {
    const env = await resolveSecret(key, opts);
    if (!env) {
      throw new ValdevraSecretError('SECRET_NOT_FOUND', `Required secret "${key}" was not found`);
    }
    return env;
  }

  async function rotateSecret(
    key: string,
    newValue: string,
    opts: { actorId?: string; ttlSeconds?: number } = {}
  ): Promise<SecretEnvelope> {
    const cleanKey = requireSecretKey(key);
    if (typeof newValue !== 'string' || !newValue) {
      throw new ValdevraSecretError('INVALID_SECRET_VALUE', 'Rotated secret value must be non-empty');
    }

    let updatedProvider: string | null = null;
    for (const provider of providers) {
      const candidate = provider as SecretProvider & {
        setSecret?: (k: string, v: string) => Promise<void> | void;
      };
      if (typeof candidate.setSecret === 'function') {
        await candidate.setSecret(cleanKey, newValue);
        updatedProvider = provider.name;
        break;
      }
    }

    if (!updatedProvider) {
      throw new ValdevraSecretError(
        'PROVIDER_READ_ONLY',
        `No mutable secret provider available to rotate "${cleanKey}"`
      );
    }

    invalidate(cleanKey);
    cacheSecret(cleanKey, newValue, updatedProvider, Date.now(), opts.ttlSeconds);
    emitGovAudit(options.auditLog, 'secret', 'secret:rotate', 'allowed', cleanKey, opts.actorId, undefined, { provider: updatedProvider });
    return makeEnvelope(cleanKey, updatedProvider, newValue);
  }

  function invalidate(key?: string): void {
    if (key !== undefined) {
      const clean = key.trim();
      if (clean) cache.delete(clean);
    } else {
      cache.clear();
    }
  }

  function clearKnownSecrets(): void {
    knownSecrets.clear();
  }

  function redactText(text: string): string {
    let out = text;
    for (const secret of knownSecrets) {
      if (secret && out.includes(secret)) {
        out = out.split(secret).join('[REDACTED]');
      }
    }
    for (const pattern of redactPatterns) {
      const re = pattern.global ? pattern : new RegExp(pattern.source, `${pattern.flags}g`);
      out = out.replace(re, '[REDACTED]');
    }
    return out;
  }

  function isSensitiveFieldName(fieldName: string): boolean {
    const normalized = fieldName.trim().toLowerCase();
    if (!normalized) return false;
    if (sensitiveKeySet.has(normalized)) return true;
    for (const token of sensitiveKeySet) {
      if (normalized.endsWith(`_${token}`) || normalized.endsWith(`.${token}`)) {
        return true;
      }
    }
    return false;
  }

  function redactObject<T>(value: T): T {
    const seen = new WeakMap<object, unknown>();

    function walk(curr: unknown, keyHint?: string): unknown {
      if (keyHint && isSensitiveFieldName(keyHint) && curr !== null && curr !== undefined) {
        return '[REDACTED]';
      }
      if (typeof curr === 'string') {
        return redactText(curr);
      }
      if (curr === null || typeof curr !== 'object') {
        return curr;
      }
      if (curr instanceof Date) {
        return new Date(curr.getTime());
      }
      if (curr instanceof Error) {
        const cloned = new Error(redactText(curr.message));
        cloned.name = curr.name;
        return cloned;
      }
      if (seen.has(curr)) {
        return seen.get(curr);
      }
      if (Array.isArray(curr)) {
        const out: unknown[] = [];
        seen.set(curr, out);
        for (let i = 0; i < curr.length; i++) {
          out.push(walk(curr[i]));
        }
        return out;
      }
      const out: Record<string, unknown> = {};
      seen.set(curr, out);
      for (const [k, v] of Object.entries(curr)) {
        setSafeProp(out, k, walk(v, k));
      }
      return out;
    }

    return walk(value) as T;
  }

  function getStats() {
    return {
      cachedCount: cache.size,
      trackedSecretsCount: knownSecrets.size,
      providers: providers.map((p) => p.name),
    };
  }

  return {
    resolveSecret,
    requireSecret,
    rotateSecret,
    invalidate,
    clearKnownSecrets,
    redactText,
    redactObject,
    getStats,
    listProviders: () => providers.map((p) => p.name),
  };
}

// ---------------------------------------------------------------------------
// 3. Typed Capabilities Registry (Schema IO, Progress, Permissions, Quotas & Rate Limits)
// ---------------------------------------------------------------------------

export class ValdevraCapabilityError extends Error {
  readonly code: string;
  readonly capabilityId?: string;

  constructor(code: string, message: string, capabilityId?: string) {
    super(message);
    this.name = 'ValdevraCapabilityError';
    this.code = code;
    this.capabilityId = capabilityId;
  }
}

export interface CapabilityProgressEvent {
  invocationId: string;
  capabilityId: string;
  percent: number;
  message?: string;
  timestamp: string;
}

export interface CapabilityExecutionContext {
  readonly invocationId: string;
  readonly capabilityId: string;
  readonly actorId?: string;
  readonly signal: AbortSignal;
  readonly grantedPermissions: ReadonlySet<string>;
  reportProgress(percent: number, message?: string): void;
  assertPermission(permission: string): void;
}

export interface CapabilityRateLimitPolicy {
  maxCalls: number;
  windowMs: number;
}

export interface CapabilityDefinition<TInput = unknown, TOutput = unknown> {
  id: string;
  namespace?: string;
  version?: string;
  description?: string;
  inputSchema?: Schema<TInput> | StandardSchemaV1<unknown, TInput> | ZodLikeSchema<TInput>;
  outputSchema?: Schema<TOutput> | StandardSchemaV1<unknown, TOutput> | ZodLikeSchema<TOutput>;
  requiredPermissions?: string[];
  timeoutMs?: number;
  maxConcurrent?: number;
  rateLimit?: CapabilityRateLimitPolicy;
  cleanup?: (ctx: CapabilityExecutionContext) => Promise<void> | void;
  execute: (input: TInput, ctx: CapabilityExecutionContext) => Promise<TOutput> | TOutput;
}

export interface CapabilitySummary {
  id: string;
  namespace: string;
  version: string;
  description?: string;
  requiredPermissions: string[];
  hasInputSchema: boolean;
  hasOutputSchema: boolean;
  activeInvocations: number;
  totalInvocations: number;
}

export interface CapabilityMetricsEntry {
  id: string;
  activeInvocations: number;
  totalInvocations: number;
  errorCount: number;
  avgDurationMs: number;
}

export interface CapabilityInvokeResult<TOutput> {
  invocationId: string;
  capabilityId: string;
  durationMs: number;
  output: TOutput;
  progressEvents: CapabilityProgressEvent[];
}

export interface CapabilityRegistryHooks {
  beforeInvoke?: (meta: {
    capabilityId: string;
    actorId?: string;
    input: unknown;
  }) => Promise<void> | void;
  afterInvoke?: (meta: {
    capabilityId: string;
    actorId?: string;
    durationMs: number;
    output: unknown;
  }) => Promise<void> | void;
  onError?: (meta: {
    capabilityId: string;
    actorId?: string;
    error: unknown;
  }) => Promise<void> | void;
}

export function defineCapability<TInput = unknown, TOutput = unknown>(
  def: CapabilityDefinition<TInput, TOutput>
): CapabilityDefinition<TInput, TOutput> {
  if (!def.id.trim()) {
    throw new ValdevraCapabilityError('INVALID_CAPABILITY', 'Capability id must be non-empty');
  }
  return def;
}

export function createCapabilityRegistry(options: {
  auditLog?: AuditLog;
  maxConcurrentTotal?: number;
  hooks?: CapabilityRegistryHooks;
} = {}) {
  const maxConcurrentTotal = clampMinInt(options.maxConcurrentTotal, 1, 64);
  const entries = new Map<
    string,
    {
      def: CapabilityDefinition<unknown, unknown>;
      active: number;
      total: number;
      completed: number;
      errors: number;
      totalDurationMs: number;
    }
  >();
  const rateBuckets = new Map<string, { cleanId: string; stamps: number[]; expiresAt: number }>();
  let totalActive = 0;

  function register<TInput, TOutput>(def: CapabilityDefinition<TInput, TOutput>) {
    const cleanId = def.id.trim();
    if (!cleanId) {
      throw new ValdevraCapabilityError('INVALID_CAPABILITY', 'Capability id must be non-empty');
    }
    if (entries.has(cleanId)) {
      throw new ValdevraCapabilityError(
        'DUPLICATE_CAPABILITY',
        `Capability "${cleanId}" is already registered`,
        cleanId
      );
    }
    entries.set(cleanId, {
      def: def as unknown as CapabilityDefinition<unknown, unknown>,
      active: 0,
      total: 0,
      completed: 0,
      errors: 0,
      totalDurationMs: 0,
    });
    return registry;
  }

  function unregister(id: string): boolean {
    const cleanId = id.trim();
    for (const [key, bucket] of rateBuckets) {
      if (bucket.cleanId === cleanId) rateBuckets.delete(key);
    }
    return entries.delete(cleanId);
  }

  function list(namespace?: string): CapabilitySummary[] {
    const out: CapabilitySummary[] = [];
    for (const { def, active, total } of entries.values()) {
      const ns = def.namespace ?? (def.id.includes(':') ? def.id.split(':')[0] : 'default');
      if (namespace && ns !== namespace) continue;
      out.push({
        id: def.id,
        namespace: ns,
        version: def.version ?? '1.0.0',
        ...(def.description ? { description: def.description } : {}),
        requiredPermissions: [...(def.requiredPermissions ?? [])],
        hasInputSchema: Boolean(def.inputSchema),
        hasOutputSchema: Boolean(def.outputSchema),
        activeInvocations: active,
        totalInvocations: total,
      });
    }
    return out;
  }

  function requireEntry(id: string) {
    const cleanId = id.trim();
    const record = entries.get(cleanId);
    if (!record) {
      throw new ValdevraCapabilityError('CAPABILITY_NOT_FOUND', `Capability "${cleanId}" is not registered`, cleanId);
    }
    return { cleanId, record };
  }

  function denyCap(
    cleanId: string,
    code: string,
    msg: string,
    detail: string,
    actorId?: string,
    category: AuditCategory = 'capability',
    outcome: AuditOutcome = 'denied'
  ): never {
    emitGovAudit(options.auditLog, category, 'capability:invoke', outcome, cleanId, actorId, detail);
    throw new ValdevraCapabilityError(code, msg, cleanId);
  }

  async function validateInput(
    id: string,
    rawInput: unknown
  ): Promise<{ valid: boolean; data?: unknown; errors?: string[] }> {
    const { record } = requireEntry(id);
    if (!record.def.inputSchema) return { valid: true, data: rawInput };
    const parsed = await adaptSchema(record.def.inputSchema).safeParseAsync(rawInput);
    return parsed.success
      ? { valid: true, data: parsed.data }
      : { valid: false, errors: formatSchemaIssues(parsed.errors) };
  }

  function checkRateLimit(cleanId: string, policy: CapabilityRateLimitPolicy, actorId?: string): void {
    const safeWindowMs = Number.isFinite(policy.windowMs) ? Math.max(1, policy.windowMs) : 60_000;
    const safeMaxCalls = clampMinInt(policy.maxCalls, 1, 1);
    const key = JSON.stringify([cleanId, actorId ?? 'anonymous']);
    const now = Date.now();
    if (rateBuckets.size > 1024) {
      for (const [bKey, b] of rateBuckets) {
        if (b.expiresAt <= now) rateBuckets.delete(bKey);
      }
    }
    const cutoff = now - safeWindowMs;
    const stamps = (rateBuckets.get(key)?.stamps ?? []).filter((ts) => ts > cutoff);
    if (stamps.length >= safeMaxCalls) {
      rateBuckets.set(key, { cleanId, stamps, expiresAt: stamps[stamps.length - 1] + safeWindowMs });
      denyCap(
        cleanId,
        'RATE_LIMIT_EXCEEDED',
        `Capability "${cleanId}" rate limit (${safeMaxCalls} per ${safeWindowMs}ms) exceeded`,
        `Capability rate limit (${safeMaxCalls}/${safeWindowMs}ms) exceeded`,
        actorId
      );
    }
    stamps.push(now);
    rateBuckets.set(key, { cleanId, stamps, expiresAt: now + safeWindowMs });
  }

  async function invoke<TInput = unknown, TOutput = unknown>(
    id: string,
    rawInput: TInput,
    invokeOpts: {
      actorId?: string;
      grantedPermissions?: string[];
      signal?: AbortSignal;
      timeoutMs?: number;
      onProgress?: (event: CapabilityProgressEvent) => void;
    } = {}
  ): Promise<CapabilityInvokeResult<TOutput>> {
    const { cleanId, record } = requireEntry(id);
    const def = record.def;
    const granted = new Set(invokeOpts.grantedPermissions ?? []);
    for (const perm of def.requiredPermissions ?? []) {
      if (!granted.has(perm)) {
        denyCap(cleanId, 'PERMISSION_DENIED', `Capability "${cleanId}" requires permission "${perm}"`, `Missing required permission "${perm}"`, invokeOpts.actorId, 'permission');
      }
    }

    if (def.rateLimit) checkRateLimit(cleanId, def.rateLimit, invokeOpts.actorId);

    if (totalActive >= maxConcurrentTotal) {
      denyCap(cleanId, 'QUOTA_EXCEEDED', `Global capability concurrency quota (${maxConcurrentTotal}) exceeded`, `Global concurrency quota (${maxConcurrentTotal}) exceeded`, invokeOpts.actorId);
    }

    const capMaxConcurrent =
      def.maxConcurrent !== undefined ? clampMinInt(def.maxConcurrent, 1, 1) : undefined;
    if (capMaxConcurrent !== undefined && record.active >= capMaxConcurrent) {
      denyCap(cleanId, 'QUOTA_EXCEEDED', `Capability "${cleanId}" concurrency quota (${capMaxConcurrent}) exceeded`, `Capability concurrency quota (${capMaxConcurrent}) exceeded`, invokeOpts.actorId);
    }

    let validatedInput: unknown = rawInput;
    if (def.inputSchema) {
      const parsed = await adaptSchema(def.inputSchema).safeParseAsync(rawInput);
      if (!parsed.success) {
        const msg = formatSchemaIssues(parsed.errors).join('; ');
        denyCap(cleanId, 'INVALID_INPUT', `Capability "${cleanId}" input invalid: ${msg}`, `Input validation failed: ${msg}`, invokeOpts.actorId, 'capability', 'error');
      }
      validatedInput = parsed.data;
    }

    if (totalActive >= maxConcurrentTotal) {
      denyCap(cleanId, 'QUOTA_EXCEEDED', `Global capability concurrency quota (${maxConcurrentTotal}) exceeded`, `Global concurrency quota (${maxConcurrentTotal}) exceeded`, invokeOpts.actorId);
    }
    if (capMaxConcurrent !== undefined && record.active >= capMaxConcurrent) {
      denyCap(cleanId, 'QUOTA_EXCEEDED', `Capability "${cleanId}" concurrency quota (${capMaxConcurrent}) exceeded`, `Capability concurrency quota (${capMaxConcurrent}) exceeded`, invokeOpts.actorId);
    }

    const invocationId = `cap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const controller = new AbortController();
    const externalSignal = invokeOpts.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw new ValdevraCapabilityError(
          'CAPABILITY_CANCELLED',
          `Capability "${cleanId}" cancelled before start`,
          cleanId
        );
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const progressEvents: CapabilityProgressEvent[] = [];
    const ctx: CapabilityExecutionContext = {
      invocationId,
      capabilityId: cleanId,
      ...(invokeOpts.actorId ? { actorId: invokeOpts.actorId } : {}),
      signal: controller.signal,
      grantedPermissions: granted,
      reportProgress(percent: number, message?: string) {
        const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
        const ev: CapabilityProgressEvent = {
          invocationId,
          capabilityId: cleanId,
          percent: clamped,
          ...(message ? { message } : {}),
          timestamp: new Date().toISOString(),
        };
        progressEvents.push(ev);
        invokeOpts.onProgress?.(ev);
      },
      assertPermission(permission: string) {
        if (!granted.has(permission)) {
          throw new ValdevraCapabilityError(
            'PERMISSION_DENIED',
            `Capability "${cleanId}" missing permission "${permission}"`,
            cleanId
          );
        }
      },
    };

    const rawTimeout = invokeOpts.timeoutMs ?? def.timeoutMs;
    const effectiveTimeout =
      typeof rawTimeout === 'number' && Number.isFinite(rawTimeout) && rawTimeout > 0
        ? sanitizeSafeTimeoutMs(rawTimeout, 1, 1)
        : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const startPerf = performance.now();
    record.active += 1;
    record.total += 1;
    totalActive += 1;

    try {
      if (options.hooks?.beforeInvoke) {
        await options.hooks.beforeInvoke({
          capabilityId: cleanId,
          actorId: invokeOpts.actorId,
          input: validatedInput,
        });
      }

      if (controller.signal.aborted) {
        throw new ValdevraCapabilityError(
          'CAPABILITY_CANCELLED',
          `Capability "${cleanId}" cancelled`,
          cleanId
        );
      }

      const execPromise = Promise.resolve(def.execute(validatedInput, ctx));
      const raceTarget = new Promise<unknown>((resolve, reject) => {
        const onAbort = () => {
          reject(
            new ValdevraCapabilityError(
              timedOut ? 'CAPABILITY_TIMEOUT' : 'CAPABILITY_CANCELLED',
              timedOut
                ? `Capability "${cleanId}" timed out after ${effectiveTimeout}ms`
                : `Capability "${cleanId}" cancelled`,
              cleanId
            )
          );
        };
        if (controller.signal.aborted) {
          onAbort();
          return;
        }
        controller.signal.addEventListener('abort', onAbort, { once: true });

        if (effectiveTimeout !== undefined) {
          timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, effectiveTimeout);
        }

        execPromise.then(
          (val) => {
            controller.signal.removeEventListener('abort', onAbort);
            resolve(val);
          },
          (err) => {
            controller.signal.removeEventListener('abort', onAbort);
            reject(err);
          }
        );
      });

      const rawOutput = await raceTarget;
      let validatedOutput = rawOutput;
      if (def.outputSchema) {
        const outParsed = await adaptSchema(def.outputSchema).safeParseAsync(rawOutput);
        if (!outParsed.success) {
          const msg = formatSchemaIssues(outParsed.errors).join('; ');
          throw new ValdevraCapabilityError(
            'INVALID_OUTPUT',
            `Capability "${cleanId}" output invalid: ${msg}`,
            cleanId
          );
        }
        validatedOutput = outParsed.data;
      }

      const durationMs = Number((performance.now() - startPerf).toFixed(3));
      record.completed += 1;
      record.totalDurationMs += durationMs;

      if (options.hooks?.afterInvoke) {
        await options.hooks.afterInvoke({
          capabilityId: cleanId,
          actorId: invokeOpts.actorId,
          durationMs,
          output: validatedOutput,
        });
      }

      emitGovAudit(options.auditLog, 'capability', 'capability:invoke', 'allowed', cleanId, invokeOpts.actorId, undefined, { durationMs, invocationId });

      return {
        invocationId,
        capabilityId: cleanId,
        durationMs,
        output: validatedOutput as TOutput,
        progressEvents,
      };
    } catch (err) {
      record.errors += 1;
      if (options.hooks?.onError) {
        try {
          await options.hooks.onError({
            capabilityId: cleanId,
            actorId: invokeOpts.actorId,
            error: err,
          });
        } catch {
          // Hook failure must not mask primary error
        }
      }
      emitGovAudit(options.auditLog, 'capability', 'capability:invoke', 'error', cleanId, invokeOpts.actorId, err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
      record.active = Math.max(0, record.active - 1);
      totalActive = Math.max(0, totalActive - 1);
      if (def.cleanup) {
        try {
          await def.cleanup(ctx);
        } catch {
          // Deterministic cleanup must never mask primary result or error
        }
      }
    }
  }

  function getMetrics(): {
    totalActive: number;
    totalInvocations: number;
    totalErrors: number;
    capabilities: CapabilityMetricsEntry[];
  } {
    let totalInvocations = 0;
    let totalErrors = 0;
    const capabilities: CapabilityMetricsEntry[] = [];
    for (const rec of entries.values()) {
      totalInvocations += rec.total;
      totalErrors += rec.errors;
      capabilities.push({
        id: rec.def.id,
        activeInvocations: rec.active,
        totalInvocations: rec.total,
        errorCount: rec.errors,
        avgDurationMs:
          rec.completed > 0 ? Number((rec.totalDurationMs / rec.completed).toFixed(3)) : 0,
      });
    }
    return {
      totalActive,
      totalInvocations,
      totalErrors,
      capabilities,
    };
  }

  const registry = {
    register,
    unregister,
    get: (id: string) => entries.get(id.trim())?.def,
    list,
    validateInput,
    invoke,
    getMetrics,
  };

  return registry;
}
