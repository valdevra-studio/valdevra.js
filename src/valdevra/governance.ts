import {
  adaptSchema,
  type StandardSchemaV1,
  type ZodLikeSchema,
} from './adapters.ts';
import type { Schema } from './validator.ts';

// ---------------------------------------------------------------------------
// 1. Structured, Tamper-Evident Security Audit Log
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
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function computeAuditEventHash(
  seq: number,
  timestamp: string,
  input: AuditEventInput,
  previousHash: string
): string {
  const payload = JSON.stringify({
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
  return `${fnv1aHex(payload)}${fnv1aHex(payload.split('').reverse().join(''))}`;
}

export function createAuditLog(options: { maxEvents?: number } = {}) {
  const maxEvents = Math.max(10, options.maxEvents ?? 500);
  const events: AuditEventRecord[] = [];
  const listeners = new Set<(event: AuditEventRecord) => void>();
  let seq = 0;
  let lastHash = '0000000000000000';

  function record(input: AuditEventInput): AuditEventRecord {
    const nextSeq = ++seq;
    const timestamp = new Date().toISOString();
    const sanitizedMetadata: Record<string, string | number | boolean> | undefined =
      input.metadata ? { ...input.metadata } : undefined;
    const cleanInput: AuditEventInput = {
      category: input.category,
      action: input.action,
      outcome: input.outcome,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      ...(input.resource ? { resource: input.resource } : {}),
      ...(input.detail ? { detail: input.detail } : {}),
      ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
    };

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

    events.push(entry);
    if (events.length > maxEvents) {
      events.shift();
    }

    for (const listener of listeners) {
      try {
        listener(entry);
      } catch {
        // Sink listeners must never break audit recording
      }
    }
    return entry;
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
    if (filter.limit !== undefined && filter.limit > 0) {
      matched = matched.slice(-filter.limit);
    }
    return matched.map((e) => ({ ...e, ...(e.metadata ? { metadata: { ...e.metadata } } : {}) }));
  }

  function verifyIntegrity(): { valid: boolean; checkedCount: number; brokenAtSeq?: number } {
    if (events.length === 0) return { valid: true, checkedCount: 0 };
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (i > 0 && ev.previousHash !== events[i - 1].hash) {
        return { valid: false, checkedCount: i + 1, brokenAtSeq: ev.seq };
      }
      const expected = computeAuditEventHash(
        ev.seq,
        ev.timestamp,
        {
          category: ev.category,
          action: ev.action,
          outcome: ev.outcome,
          ...(ev.actorId ? { actorId: ev.actorId } : {}),
          ...(ev.resource ? { resource: ev.resource } : {}),
          ...(ev.detail ? { detail: ev.detail } : {}),
          ...(ev.metadata ? { metadata: ev.metadata } : {}),
        },
        ev.previousHash
      );
      if (expected !== ev.hash) {
        return { valid: false, checkedCount: i + 1, brokenAtSeq: ev.seq };
      }
    }
    return { valid: true, checkedCount: events.length };
  }

  function onEvent(listener: (event: AuditEventRecord) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function clear(): void {
    events.length = 0;
  }

  return {
    record,
    query,
    verifyIntegrity,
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

  return {
    name: prefix ? `env:${prefix}` : 'env',
    getSecret: (key) => {
      const val = readEnv()[`${prefix}${key}`];
      return typeof val === 'string' && val.length > 0 ? val : null;
    },
    hasSecret: (key) => {
      const val = readEnv()[`${prefix}${key}`];
      return typeof val === 'string' && val.length > 0;
    },
  };
}

export function createSecretManager(options: {
  providers?: SecretProvider[];
  defaultTtlSeconds?: number;
  auditLog?: AuditLog;
} = {}) {
  const providers = options.providers ?? [createEnvSecretProvider()];
  const defaultTtlSeconds = options.defaultTtlSeconds ?? 300;
  const cache = new Map<string, { value: string; provider: string; expiresAt: number | null }>();
  const knownSecrets = new Set<string>();

  async function resolveSecret(
    key: string,
    opts: { actorId?: string; bypassCache?: boolean; ttlSeconds?: number } = {}
  ): Promise<SecretEnvelope | null> {
    const cleanKey = key.trim();
    if (!cleanKey) {
      throw new ValdevraSecretError('INVALID_SECRET_KEY', 'Secret key must be non-empty');
    }

    const now = Date.now();
    const cached = !opts.bypassCache ? cache.get(cleanKey) : undefined;
    if (cached && (cached.expiresAt === null || now < cached.expiresAt)) {
      options.auditLog?.record({
        category: 'secret',
        action: 'secret:read',
        outcome: 'allowed',
        actorId: opts.actorId,
        resource: cleanKey,
        metadata: { provider: cached.provider, cached: true },
      });
      return makeEnvelope(cleanKey, cached.provider, cached.value);
    }

    for (const provider of providers) {
      const val = await provider.getSecret(cleanKey);
      if (val !== null && val !== undefined) {
        const ttl = opts.ttlSeconds ?? defaultTtlSeconds;
        const expiresAt = ttl > 0 ? now + ttl * 1000 : null;
        cache.set(cleanKey, { value: val, provider: provider.name, expiresAt });
        if (val.length >= 4) knownSecrets.add(val);

        options.auditLog?.record({
          category: 'secret',
          action: 'secret:read',
          outcome: 'allowed',
          actorId: opts.actorId,
          resource: cleanKey,
          metadata: { provider: provider.name, cached: false },
        });
        return makeEnvelope(cleanKey, provider.name, val);
      }
    }

    options.auditLog?.record({
      category: 'secret',
      action: 'secret:read',
      outcome: 'denied',
      actorId: opts.actorId,
      resource: cleanKey,
      detail: 'Secret not found in configured providers',
    });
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

  function invalidate(key?: string): void {
    if (key) cache.delete(key.trim());
    else cache.clear();
  }

  function redactText(text: string): string {
    let out = text;
    for (const secret of knownSecrets) {
      if (secret && out.includes(secret)) {
        out = out.split(secret).join('[REDACTED]');
      }
    }
    return out;
  }

  return {
    resolveSecret,
    requireSecret,
    invalidate,
    redactText,
    listProviders: () => providers.map((p) => p.name),
  };
}

// ---------------------------------------------------------------------------
// 3. Typed Capabilities Registry (Schema IO, Progress, Permissions & Quotas)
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

export interface CapabilityInvokeResult<TOutput> {
  invocationId: string;
  capabilityId: string;
  durationMs: number;
  output: TOutput;
  progressEvents: CapabilityProgressEvent[];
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
} = {}) {
  const maxConcurrentTotal = Math.max(1, options.maxConcurrentTotal ?? 64);
  const entries = new Map<
    string,
    {
      def: CapabilityDefinition<unknown, unknown>;
      active: number;
      total: number;
    }
  >();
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
    });
    return registry;
  }

  function unregister(id: string): boolean {
    return entries.delete(id.trim());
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
    const cleanId = id.trim();
    const record = entries.get(cleanId);
    if (!record) {
      throw new ValdevraCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Capability "${cleanId}" is not registered`,
        cleanId
      );
    }

    const def = record.def;
    const granted = new Set(invokeOpts.grantedPermissions ?? []);
    const required = def.requiredPermissions ?? [];
    for (const perm of required) {
      if (!granted.has(perm)) {
        options.auditLog?.record({
          category: 'permission',
          action: 'capability:invoke',
          outcome: 'denied',
          actorId: invokeOpts.actorId,
          resource: cleanId,
          detail: `Missing required permission "${perm}"`,
        });
        throw new ValdevraCapabilityError(
          'PERMISSION_DENIED',
          `Capability "${cleanId}" requires permission "${perm}"`,
          cleanId
        );
      }
    }

    if (totalActive >= maxConcurrentTotal) {
      options.auditLog?.record({
        category: 'capability',
        action: 'capability:invoke',
        outcome: 'denied',
        actorId: invokeOpts.actorId,
        resource: cleanId,
        detail: `Global concurrency quota (${maxConcurrentTotal}) exceeded`,
      });
      throw new ValdevraCapabilityError(
        'QUOTA_EXCEEDED',
        `Global capability concurrency quota (${maxConcurrentTotal}) exceeded`,
        cleanId
      );
    }

    if (def.maxConcurrent !== undefined && record.active >= def.maxConcurrent) {
      options.auditLog?.record({
        category: 'capability',
        action: 'capability:invoke',
        outcome: 'denied',
        actorId: invokeOpts.actorId,
        resource: cleanId,
        detail: `Capability concurrency quota (${def.maxConcurrent}) exceeded`,
      });
      throw new ValdevraCapabilityError(
        'QUOTA_EXCEEDED',
        `Capability "${cleanId}" concurrency quota (${def.maxConcurrent}) exceeded`,
        cleanId
      );
    }

    let validatedInput: unknown = rawInput;
    if (def.inputSchema) {
      const parsed = await adaptSchema(def.inputSchema).safeParseAsync(rawInput);
      if (!parsed.success) {
        const msg = parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
        options.auditLog?.record({
          category: 'capability',
          action: 'capability:invoke',
          outcome: 'error',
          actorId: invokeOpts.actorId,
          resource: cleanId,
          detail: `Input validation failed: ${msg}`,
        });
        throw new ValdevraCapabilityError(
          'INVALID_INPUT',
          `Capability "${cleanId}" input invalid: ${msg}`,
          cleanId
        );
      }
      validatedInput = parsed.data;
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

    const effectiveTimeout = invokeOpts.timeoutMs ?? def.timeoutMs;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const startPerf = performance.now();
    record.active += 1;
    record.total += 1;
    totalActive += 1;

    try {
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
        controller.signal.addEventListener('abort', onAbort, { once: true });

        if (effectiveTimeout !== undefined && effectiveTimeout > 0) {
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
          const msg = outParsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
          throw new ValdevraCapabilityError(
            'INVALID_OUTPUT',
            `Capability "${cleanId}" output invalid: ${msg}`,
            cleanId
          );
        }
        validatedOutput = outParsed.data;
      }

      const durationMs = Number((performance.now() - startPerf).toFixed(3));
      options.auditLog?.record({
        category: 'capability',
        action: 'capability:invoke',
        outcome: 'allowed',
        actorId: invokeOpts.actorId,
        resource: cleanId,
        metadata: { durationMs, invocationId },
      });

      return {
        invocationId,
        capabilityId: cleanId,
        durationMs,
        output: validatedOutput as TOutput,
        progressEvents,
      };
    } catch (err) {
      options.auditLog?.record({
        category: 'capability',
        action: 'capability:invoke',
        outcome: 'error',
        actorId: invokeOpts.actorId,
        resource: cleanId,
        detail: err instanceof Error ? err.message : String(err),
      });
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

  const registry = {
    register,
    unregister,
    get: (id: string) => entries.get(id.trim())?.def,
    list,
    invoke,
  };

  return registry;
}
