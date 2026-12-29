import { createConsoleLoggerAdapter, type ValdevraLoggerAdapter } from '../adapters.ts';
import { UNSAFE_KEYS } from '../htmlInternals.ts';
import { isPlainObject, setOwn, setSafeOwn, toSafeString } from '../runtimeInternals.ts';
import type {
  AuditLog,
  createCapabilityRegistry,
  createSecretManager,
} from '../governance.ts';
import type { VwfRequestScope } from '../runtime.ts';
import { createScopedStateManager, type StateScopeType } from '../store.ts';
import type { AiModelRegistry } from './models.ts';
import { ValdevraAiError, type AiUsage, emptyAiUsage, mergeAiUsage } from './types.ts';

export type AiCapabilityRegistryRef = ReturnType<typeof createCapabilityRegistry>;
export type AiSecretManagerRef = ReturnType<typeof createSecretManager>;
export type AiScopedStateManagerRef = ReturnType<typeof createScopedStateManager>;

export interface AiArtifactAccessor {
  save(input: {
    key: string;
    data: Uint8Array | string;
    contentType?: string;
    metadata?: Record<string, string | number | boolean>;
  }): Promise<{ key: string; version: number }>;
  load(key: string, version?: number): Promise<{ data: Uint8Array; contentType: string; version: number } | null>;
  listVersions(key: string): Promise<number[]>;
}

export interface AiMemoryHit {
  id: string;
  content: string;
  score: number;
  metadata?: Record<string, unknown>;
}

export interface AiMemoryAccessor {
  search(query: string, options?: { limit?: number; userId?: string; namespace?: string }): Promise<AiMemoryHit[]>;
}

export interface AiStateAccessor {
  get<T = unknown>(key: string): T | undefined;
  set(key: string, value: unknown): void;
  delete(key: string): boolean;
  snapshot(): Record<string, unknown>;
  getDelta(): Record<string, unknown>;
  clearDelta(): void;
}

export interface AiInvocationBudget {
  readonly maxSteps: number;
  readonly maxTotalTokens?: number;
  readonly stepsUsed: number;
  readonly usage: AiUsage;
  consumeStep(): void;
  recordUsage(delta: Partial<AiUsage>): void;
}

export interface AiInvocationContext {
  readonly invocationId: string;
  readonly appName: string;
  readonly agentName: string;
  readonly userId?: string;
  readonly sessionId?: string;
  readonly branch?: string;
  readonly actorId?: string;
  readonly grantedPermissions: ReadonlySet<string>;
  readonly signal: AbortSignal;
  readonly logger: ValdevraLoggerAdapter;
  readonly state: AiStateAccessor;
  readonly budget: AiInvocationBudget;
  readonly models?: AiModelRegistry;
  readonly capabilities?: AiCapabilityRegistryRef;
  readonly auditLog?: AuditLog;
  readonly secrets?: AiSecretManagerRef;
  readonly artifacts?: AiArtifactAccessor;
  readonly memory?: AiMemoryAccessor;
  readonly requestScope?: VwfRequestScope;
  readonly metadata: Record<string, unknown>;
  assertPermission(permission: string): void;
  redactText(text: string): string;
  spawnChild(agentName: string, options?: { branch?: string }): AiInvocationContext;
}

export interface AiCallbackContext {
  readonly invocationId: string;
  readonly agentName: string;
  readonly userId?: string;
  readonly sessionId?: string;
  readonly state: AiStateAccessor;
  readonly logger: ValdevraLoggerAdapter;
  readonly artifacts?: AiArtifactAccessor;
  readonly memory?: AiMemoryAccessor;
  readonly invocation: AiInvocationContext;
}

export interface CreateInvocationContextOptions {
  invocationId?: string;
  appName?: string;
  agentName: string;
  userId?: string;
  sessionId?: string;
  branch?: string;
  actorId?: string;
  grantedPermissions?: Iterable<string>;
  signal?: AbortSignal;
  logger?: ValdevraLoggerAdapter;
  stateManager?: AiScopedStateManagerRef;
  initialState?: Record<string, unknown>;
  maxSteps?: number;
  maxTotalTokens?: number;
  models?: AiModelRegistry;
  capabilities?: AiCapabilityRegistryRef;
  auditLog?: AuditLog;
  secrets?: AiSecretManagerRef;
  artifacts?: AiArtifactAccessor;
  memory?: AiMemoryAccessor;
  requestScope?: VwfRequestScope;
  metadata?: Record<string, unknown>;
}

let invocationCounter = 0;

function nextInvocationId(): string {
  invocationCounter += 1;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `inv_${globalThis.crypto.randomUUID()}`;
  }
  return `inv_${Date.now().toString(36)}_${invocationCounter.toString(36)}`;
}

function parsePrefixedStateKey(
  rawKey: string,
  ids: { appName: string; userId?: string; sessionId?: string; invocationId: string }
): { scope: StateScopeType; scopeId: string; key: string } {
  if (rawKey.startsWith('app:')) {
    return { scope: 'app', scopeId: ids.appName, key: rawKey.slice(4) };
  }
  if (rawKey.startsWith('user:')) {
    return { scope: 'user', scopeId: ids.userId ?? 'anonymous', key: rawKey.slice(5) };
  }
  if (rawKey.startsWith('temp:')) {
    return { scope: 'temp', scopeId: ids.invocationId, key: rawKey.slice(5) };
  }
  if (rawKey.startsWith('request:')) {
    return { scope: 'request', scopeId: ids.invocationId, key: rawKey.slice(8) };
  }
  return { scope: 'session', scopeId: ids.sessionId ?? ids.invocationId, key: rawKey };
}

function copySafePlainRecord(source: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(source)) {
    setSafeOwn(out, k, v);
  }
  return out;
}

export function createScopedAiStateAccessor(options: {
  stateManager?: AiScopedStateManagerRef;
  appName: string;
  userId?: string;
  sessionId?: string;
  invocationId: string;
  initialState?: Record<string, unknown>;
}): AiStateAccessor {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createScopedAiStateAccessor options must be a plain object');
  }
  if (typeof options.appName !== 'string' || !options.appName.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createScopedAiStateAccessor requires a non-empty appName');
  }
  if (typeof options.invocationId !== 'string' || !options.invocationId.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createScopedAiStateAccessor requires a non-empty invocationId');
  }
  if (options.initialState !== undefined && !isPlainObject(options.initialState)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createScopedAiStateAccessor initialState must be a plain object');
  }
  const manager = options.stateManager ?? createScopedStateManager();
  const delta: Record<string, unknown> = {};
  const ids = {
    appName: options.appName,
    userId: options.userId,
    sessionId: options.sessionId,
    invocationId: options.invocationId,
  };

  const setDelta = (key: string, value: unknown): void => {
    setSafeOwn(delta, key, value);
  };
  const isUnsafeStateKey = (rawKey: string, resolvedKey: string): boolean =>
    UNSAFE_KEYS.has(rawKey) || UNSAFE_KEYS.has(resolvedKey);

  if (options.initialState) {
    for (const [k, v] of Object.entries(options.initialState)) {
      const target = parsePrefixedStateKey(k, ids);
      if (isUnsafeStateKey(k, target.key)) continue;
      manager.set(target.scope, target.scopeId, target.key, v);
    }
  }

  return {
    get<T = unknown>(key: string): T | undefined {
      if (typeof key !== 'string' || !key) return undefined;
      const target = parsePrefixedStateKey(key, ids);
      if (isUnsafeStateKey(key, target.key)) return undefined;
      return manager.get<T>(target.scope, target.scopeId, target.key);
    },
    set(key: string, value: unknown): void {
      if (typeof key !== 'string' || !key) return;
      const target = parsePrefixedStateKey(key, ids);
      if (isUnsafeStateKey(key, target.key)) return;
      manager.set(target.scope, target.scopeId, target.key, value);
      if (!key.startsWith('temp:')) {
        setDelta(key, value);
      }
    },
    delete(key: string): boolean {
      if (typeof key !== 'string' || !key) return false;
      const target = parsePrefixedStateKey(key, ids);
      if (isUnsafeStateKey(key, target.key)) return false;
      const removed = manager.delete(target.scope, target.scopeId, target.key);
      if (removed && !key.startsWith('temp:')) {
        setDelta(key, undefined);
      }
      return removed;
    },
    snapshot(): Record<string, unknown> {
      const out: Record<string, unknown> = {};
      const assignSafe = (k: string, v: unknown) => {
        if (UNSAFE_KEYS.has(k)) return;
        setOwn(out, k, v);
      };
      const appSnap = manager.snapshotScope('app', ids.appName);
      for (const [k, v] of Object.entries(appSnap)) assignSafe(`app:${k}`, v);
      const userSnap = manager.snapshotScope('user', ids.userId ?? 'anonymous');
      for (const [k, v] of Object.entries(userSnap)) assignSafe(`user:${k}`, v);
      const sessSnap = manager.snapshotScope('session', ids.sessionId ?? ids.invocationId);
      for (const [k, v] of Object.entries(sessSnap)) assignSafe(k, v);
      return out;
    },
    getDelta(): Record<string, unknown> {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(delta)) {
        if (UNSAFE_KEYS.has(k)) continue;
        setOwn(out, k, v);
      }
      return out;
    },
    clearDelta(): void {
      for (const key of Object.keys(delta)) {
        delete delta[key];
      }
    },
  };
}

export function createInvocationContext(
  options: CreateInvocationContextOptions
): AiInvocationContext {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createInvocationContext options must be a plain object');
  }
  if (typeof options.agentName !== 'string' || !options.agentName.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createInvocationContext requires a non-empty agentName');
  }
  if (options.metadata !== undefined && !isPlainObject(options.metadata)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createInvocationContext metadata must be a plain object');
  }
  if (
    options.signal !== undefined &&
    (typeof options.signal !== 'object' ||
      options.signal === null ||
      typeof options.signal.addEventListener !== 'function')
  ) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createInvocationContext signal must be an AbortSignal');
  }
  if (
    options.grantedPermissions !== undefined &&
    (options.grantedPermissions === null ||
      typeof options.grantedPermissions === 'string' ||
      typeof (options.grantedPermissions as Iterable<unknown>)[Symbol.iterator] !== 'function')
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createInvocationContext grantedPermissions must be an iterable of strings'
    );
  }
  const invocationId =
    typeof options.invocationId === 'string' && options.invocationId.trim()
      ? options.invocationId
      : nextInvocationId();
  const appName =
    typeof options.appName === 'string' && options.appName.trim() ? options.appName : 'valdevra-ai';
  const controller = new AbortController();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort(options.signal.reason);
    } else {
      options.signal.addEventListener('abort', () => controller.abort(options.signal?.reason), {
        once: true,
      });
    }
  }

  const state = createScopedAiStateAccessor({
    stateManager: options.stateManager,
    appName,
    userId: options.userId,
    sessionId: options.sessionId,
    invocationId,
    initialState: options.initialState,
  });

  const permissions = new Set<string>();
  if (options.grantedPermissions) {
    for (const perm of options.grantedPermissions) {
      if (typeof perm === 'string' && perm) permissions.add(perm);
    }
  }
  const logger = options.logger ?? createConsoleLoggerAdapter('info');
  const maxSteps =
    typeof options.maxSteps === 'number' && Number.isFinite(options.maxSteps)
      ? Math.max(1, Math.floor(options.maxSteps))
      : 25;
  const maxTotalTokens =
    typeof options.maxTotalTokens === 'number' && Number.isFinite(options.maxTotalTokens)
      ? Math.max(0, Math.floor(options.maxTotalTokens))
      : undefined;
  let stepsUsed = 0;
  let totalUsage = emptyAiUsage();

  const budget: AiInvocationBudget = {
    maxSteps,
    maxTotalTokens,
    get stepsUsed() {
      return stepsUsed;
    },
    get usage() {
      return { ...totalUsage };
    },
    consumeStep() {
      if (stepsUsed >= maxSteps) {
        throw new ValdevraAiError(
          'BUDGET_EXCEEDED',
          `Agent "${options.agentName}" exceeded maxSteps limit (${maxSteps})`
        );
      }
      stepsUsed += 1;
    },
    recordUsage(delta) {
      if (!isPlainObject(delta)) return;
      totalUsage = mergeAiUsage(totalUsage, delta);
      if (maxTotalTokens !== undefined && totalUsage.totalTokens > maxTotalTokens) {
        throw new ValdevraAiError(
          'BUDGET_EXCEEDED',
          `Agent "${options.agentName}" exceeded maxTotalTokens limit (${totalUsage.totalTokens} > ${maxTotalTokens})`
        );
      }
    },
  };

  function makeContext(agentName: string, branch?: string): AiInvocationContext {
    const ctx: AiInvocationContext = {
      invocationId,
      appName,
      agentName,
      userId: options.userId,
      sessionId: options.sessionId,
      branch: branch ?? options.branch,
      actorId: options.actorId ?? options.userId,
      grantedPermissions: permissions,
      signal: controller.signal,
      logger: logger.child ? logger.child({ invocationId, agent: agentName }) : logger,
      state,
      budget,
      models: options.models,
      capabilities: options.capabilities,
      auditLog: options.auditLog,
      secrets: options.secrets,
      artifacts: options.artifacts,
      memory: options.memory,
      requestScope: options.requestScope,
      metadata: options.metadata ? copySafePlainRecord(options.metadata) : {},

      assertPermission(permission: string) {
        if (typeof permission !== 'string' || !permissions.has(permission)) {
          options.auditLog?.record({
            category: 'permission',
            action: 'ai:permission_check',
            outcome: 'denied',
            actorId: ctx.actorId,
            resource: typeof permission === 'string' ? permission : '',
            detail: `Agent "${agentName}" lacks required permission "${typeof permission === 'string' ? permission : toSafeString(permission)}"`,
          });
          throw new ValdevraAiError(
            'TOOL_PERMISSION_DENIED',
            `Missing permission "${typeof permission === 'string' ? permission : ''}" in invocation "${invocationId}"`
          );
        }
      },

      redactText(text: string) {
        return options.secrets ? options.secrets.redactText(text) : text;
      },

      spawnChild(childAgentName: string, childOpts = {}) {
        if (typeof childAgentName !== 'string' || !childAgentName.trim()) {
          throw new ValdevraAiError('INVALID_CONFIG', 'spawnChild requires a non-empty agentName');
        }
        const safeOpts = isPlainObject(childOpts) ? childOpts : {};
        const nextBranch =
          typeof safeOpts.branch === 'string' && safeOpts.branch.trim()
            ? safeOpts.branch
            : ctx.branch
              ? `${ctx.branch}.${childAgentName}`
              : childAgentName;
        return makeContext(childAgentName, nextBranch);
      },
    };
    return ctx;
  }

  return makeContext(options.agentName, options.branch);
}

export function toCallbackContext(ctx: AiInvocationContext): AiCallbackContext {
  if (!isPlainObject(ctx)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'toCallbackContext requires an invocation context object');
  }
  return {
    invocationId: ctx.invocationId,
    agentName: ctx.agentName,
    userId: ctx.userId,
    sessionId: ctx.sessionId,
    state: ctx.state,
    logger: ctx.logger,
    artifacts: ctx.artifacts,
    memory: ctx.memory,
    invocation: ctx,
  };
}
