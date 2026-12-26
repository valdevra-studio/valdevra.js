import { createConsoleLoggerAdapter, type ValdevraLoggerAdapter } from '../adapters.ts';
import { UNSAFE_KEYS } from '../htmlInternals.ts';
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

export function createScopedAiStateAccessor(options: {
  stateManager?: AiScopedStateManagerRef;
  appName: string;
  userId?: string;
  sessionId?: string;
  invocationId: string;
  initialState?: Record<string, unknown>;
}): AiStateAccessor {
  const manager = options.stateManager ?? createScopedStateManager();
  const delta: Record<string, unknown> = {};
  const ids = {
    appName: options.appName,
    userId: options.userId,
    sessionId: options.sessionId,
    invocationId: options.invocationId,
  };

  const setDelta = (key: string, value: unknown): void => {
    Object.defineProperty(delta, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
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
      const target = parsePrefixedStateKey(key, ids);
      if (isUnsafeStateKey(key, target.key)) return undefined;
      return manager.get<T>(target.scope, target.scopeId, target.key);
    },
    set(key: string, value: unknown): void {
      const target = parsePrefixedStateKey(key, ids);
      if (isUnsafeStateKey(key, target.key)) return;
      manager.set(target.scope, target.scopeId, target.key, value);
      if (!key.startsWith('temp:')) {
        setDelta(key, value);
      }
    },
    delete(key: string): boolean {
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
        Object.defineProperty(out, k, {
          value: v,
          enumerable: true,
          writable: true,
          configurable: true,
        });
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
        Object.defineProperty(out, k, {
          value: v,
          enumerable: true,
          writable: true,
          configurable: true,
        });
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
  const invocationId = options.invocationId ?? nextInvocationId();
  const appName = options.appName ?? 'valdevra-ai';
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

  const permissions = new Set(options.grantedPermissions ?? []);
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
      metadata: { ...(options.metadata ?? {}) },

      assertPermission(permission: string) {
        if (!permissions.has(permission)) {
          options.auditLog?.record({
            category: 'permission',
            action: 'ai:permission_check',
            outcome: 'denied',
            actorId: ctx.actorId,
            resource: permission,
            detail: `Agent "${agentName}" lacks required permission "${permission}"`,
          });
          throw new ValdevraAiError(
            'TOOL_PERMISSION_DENIED',
            `Missing permission "${permission}" in invocation "${invocationId}"`
          );
        }
      },

      redactText(text: string) {
        return options.secrets ? options.secrets.redactText(text) : text;
      },

      spawnChild(childAgentName: string, childOpts = {}) {
        const nextBranch = childOpts.branch ?? (ctx.branch ? `${ctx.branch}.${childAgentName}` : childAgentName);
        return makeContext(childAgentName, nextBranch);
      },
    };
    return ctx;
  }

  return makeContext(options.agentName, options.branch);
}

export function toCallbackContext(ctx: AiInvocationContext): AiCallbackContext {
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
