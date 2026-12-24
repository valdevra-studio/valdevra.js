import { CONTROL_CHAR_RE } from './htmlInternals.ts';
import { readHeaderCI } from './runtimeInternals.ts';
import {
  createContainer,
  type CaptiveDependencyIssue,
  type InjectionToken,
  type ServiceContainer,
  type ServiceScope,
  type ValidateGraphOptions,
} from './di.ts';
import { createEventBus } from './jobs.ts';
import { createLogger, type LogLevel } from './env.ts';
import { createPipeline, type NamedMiddleware } from './middleware.ts';
import { defineConfig, type ResolvedValdevraConfig, type ValdevraUserConfig } from './config.ts';
import type { Schema } from './validator.ts';
import {
  createMemoryCacheAdapter,
  type CacheAdapter,
  type ValdevraLoggerAdapter,
} from './adapters.ts';

export const VALDEVRA_SDK_VERSION = '1.1.1';
export const VALDEVRA_RELEASE = '1.1.1';

interface ParsedSemver {
  core: [number, number, number];
  prerelease: string | null;
}

function parseSemverTuple(raw: string): ParsedSemver | null {
  const match = raw.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ?? null,
  };
}

function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] - b.core[i];
  }
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  const ap = a.prerelease.split('.');
  const bp = b.prerelease.split('.');
  const len = Math.max(ap.length, bp.length);
  for (let i = 0; i < len; i++) {
    if (i >= ap.length) return -1;
    if (i >= bp.length) return 1;
    const ai = ap[i];
    const bi = bp[i];
    if (ai === bi) continue;
    const an = /^\d+$/.test(ai);
    const bn = /^\d+$/.test(bi);
    if (an && bn) return Number(ai) - Number(bi);
    if (an !== bn) return an ? -1 : 1;
    return ai < bi ? -1 : 1;
  }
  return 0;
}

export function satisfiesSemver(range: string, version: string = VALDEVRA_SDK_VERSION): boolean {
  const actual = parseSemverTuple(version);
  if (!actual) return false;
  const trimmed = range.trim();
  if (!trimmed || trimmed === '*') return true;

  if (trimmed.startsWith('^')) {
    const base = parseSemverTuple(trimmed.slice(1));
    if (!base) return false;
    const upperCore: [number, number, number] =
      base.core[0] > 0
        ? [base.core[0] + 1, 0, 0]
        : base.core[1] > 0
        ? [0, base.core[1] + 1, 0]
        : [0, 0, base.core[2] + 1];
    return compareSemver(actual, base) >= 0 && compareSemver(actual, { core: upperCore, prerelease: null }) < 0;
  }

  if (trimmed.startsWith('~')) {
    const base = parseSemverTuple(trimmed.slice(1));
    if (!base) return false;
    return (
      compareSemver(actual, base) >= 0 &&
      compareSemver(actual, { core: [base.core[0], base.core[1] + 1, 0], prerelease: null }) < 0
    );
  }

  if (trimmed.startsWith('>=')) {
    const base = parseSemverTuple(trimmed.slice(2));
    return base ? compareSemver(actual, base) >= 0 : false;
  }

  const exact = parseSemverTuple(trimmed);
  return exact ? compareSemver(actual, exact) === 0 : false;
}

export type VwfLifecyclePhase =
  | 'idle'
  | 'initializing'
  | 'booted'
  | 'ready'
  | 'shutting_down'
  | 'stopped'
  | 'error';

export type VwfHookName =
  | 'beforeInit'
  | 'afterInit'
  | 'onReady'
  | 'beforeStop'
  | 'afterStop'
  | 'onError';

export interface VwfExtensionPoint<TContribution = unknown> {
  readonly id: string;
  readonly description?: string;
  readonly schema?: Schema<TContribution>;
  readonly _type?: TContribution;
}

export function defineExtensionPoint<TContribution = unknown>(
  id: string,
  descriptionOrOptions?: string | { description?: string; schema?: Schema<TContribution> }
): VwfExtensionPoint<TContribution> {
  if (!id.trim()) {
    throw new VwfLifecycleError('INVALID_EXTENSION_POINT', 'Extension point id must be non-empty');
  }
  const opts =
    typeof descriptionOrOptions === 'string'
      ? { description: descriptionOrOptions }
      : descriptionOrOptions ?? {};
  return {
    id: id.trim(),
    ...(opts.description ? { description: opts.description } : {}),
    ...(opts.schema ? { schema: opts.schema } : {}),
  };
}

export interface VwfDisposableResource {
  readonly id: string;
  dispose: () => Promise<void> | void;
}

export interface VwfCapabilityRecord {
  id: string;
  version?: string;
  provider?: string;
  metadata?: Record<string, unknown>;
}

export interface VwfHealthCheckResult {
  ok: boolean;
  critical: boolean;
  latencyMs: number;
  detail?: string;
  timedOut?: boolean;
}

export type VwfHealthProbeFn = (
  signal?: AbortSignal
) =>
  | Promise<{ ok: boolean; detail?: string } | boolean>
  | { ok: boolean; detail?: string }
  | boolean;

export interface VwfHealthCheckOptions {
  timeoutMs?: number;
  parallel?: boolean;
}

export interface VwfHealthReport {
  healthy: boolean;
  status: 'healthy' | 'degraded' | 'unhealthy';
  phase: VwfLifecyclePhase;
  timestamp: string;
  checks: Record<string, VwfHealthCheckResult>;
}

export type VwfRuntimeEnvironment = 'node' | 'deno' | 'bun' | 'edge-worker' | 'browser';

export function detectRuntimeEnvironment(): VwfRuntimeEnvironment {
  const g = globalThis as {
    Deno?: { version?: { deno?: string } };
    Bun?: { version?: string };
    process?: { versions?: { node?: string } };
    window?: unknown;
    document?: unknown;
  };
  if (typeof g.Deno?.version?.deno === 'string') return 'deno';
  if (typeof g.Bun?.version === 'string') return 'bun';
  if (typeof g.process?.versions?.node === 'string') return 'node';
  if (typeof g.window !== 'undefined' && typeof g.document !== 'undefined') return 'browser';
  return 'edge-worker';
}

export interface VwfContextKey<T> {
  readonly id: symbol;
  readonly name: string;
  readonly defaultValue?: T;
  readonly _phantom?: T;
}

export function createContextKey<T>(name: string, defaultValue?: T): VwfContextKey<T> {
  if (!name.trim()) {
    throw new VwfLifecycleError('INVALID_CONTEXT_KEY', 'Context key name must be non-empty');
  }
  return {
    id: Symbol(name.trim()),
    name: name.trim(),
    ...(defaultValue !== undefined ? { defaultValue } : {}),
  };
}

export function setContextValue<T>(
  state: Record<string | symbol, unknown>,
  key: VwfContextKey<T>,
  value: T
): void {
  state[key.id] = value;
}

export function getContextValue<T>(
  state: Record<string | symbol, unknown>,
  key: VwfContextKey<T>
): T | undefined {
  if (key.id in state) {
    return state[key.id] as T;
  }
  return key.defaultValue;
}

export interface VwfRequestScope {
  readonly requestId: string;
  readonly traceId?: string;
  readonly container: ServiceScope;
  readonly logger: ValdevraLoggerAdapter;
  readonly state: Record<string | symbol, unknown>;
  get<T>(key: VwfContextKey<T>): T | undefined;
  set<T>(key: VwfContextKey<T>, value: T): void;
  registerResource(resource: VwfDisposableResource): void;
  dispose(): Promise<void>;
}

export interface VwfRuntimeContext {
  readonly appName: string;
  readonly sdkVersion: string;
  readonly runtime: VwfRuntimeEnvironment;
  readonly config: ResolvedValdevraConfig;
  readonly container: ServiceContainer;
  readonly events: ReturnType<typeof createEventBus>;
  readonly logger: ValdevraLoggerAdapter;
  readonly cache: CacheAdapter;
  readonly pipeline: ReturnType<typeof createPipeline>;
  getPhase(): VwfLifecyclePhase;
  resolve<T>(token: InjectionToken<T>): T;
  tryResolve<T>(token: InjectionToken<T>): T | undefined;
  contribute<TContribution>(point: string | VwfExtensionPoint<TContribution>, item: TContribution): void;
  getExtensions<TContribution>(point: string | VwfExtensionPoint<TContribution>): TContribution[];
  registerResource(resource: VwfDisposableResource): void;
  registerCapability(
    id: string,
    meta?: { version?: string; provider?: string; metadata?: Record<string, unknown> }
  ): void;
  hasCapability(id: string): boolean;
  getCapabilities(): VwfCapabilityRecord[];
  registerHealthCheck(
    name: string,
    probe: VwfHealthProbeFn,
    options?: { critical?: boolean; timeoutMs?: number }
  ): void;
}

export interface VwfPluginContext extends VwfRuntimeContext {
  readonly pluginId: string;
  readonly declaredPermissions: readonly string[];
  hasPermission(permission: string): boolean;
  assertPermission(permission: string): void;
}

export interface VwfModuleDefinition {
  id: string;
  version: string;
  sdkVersion?: string;
  dependencies?: string[];
  provides?: Array<InjectionToken<unknown>>;
  onInit?: (ctx: VwfRuntimeContext) => Promise<void> | void;
  onReady?: (ctx: VwfRuntimeContext) => Promise<void> | void;
  onDestroy?: (ctx: VwfRuntimeContext) => Promise<void> | void;
}

export interface VwfPluginDefinition<TOptions = Record<string, unknown>> {
  id: string;
  name: string;
  version: string;
  sdkVersion?: string;
  author?: string;
  description?: string;
  priority?: number;
  requires?: string[];
  permissions?: string[];
  optionsSchema?: Schema<TOptions>;
  defaultOptions?: TOptions;
  setup: (ctx: VwfPluginContext, options: TOptions) => Promise<void> | void;
  teardown?: (ctx: VwfRuntimeContext) => Promise<void> | void;
}

export function defineModule(def: VwfModuleDefinition): VwfModuleDefinition {
  return def;
}

export function definePlugin<TOptions = Record<string, unknown>>(
  def: VwfPluginDefinition<TOptions>
): VwfPluginDefinition<TOptions> {
  return def;
}

export interface VwfModuleRecord {
  id: string;
  version: string;
  dependencies: string[];
  status: 'registered' | 'initialized' | 'ready' | 'destroyed';
}

export interface VwfPluginRecord {
  id: string;
  name: string;
  version: string;
  requires: string[];
  permissions: string[];
  status: 'registered' | 'active' | 'stopped';
}

export interface VwfExtensionPointRecord {
  id: string;
  description?: string;
  contributionsCount: number;
}

export interface VwfDiagnosticsReport {
  framework: 'Valdevra Web Framework Pro (VWF)';
  release: string;
  sdkVersion: string;
  appName: string;
  phase: VwfLifecyclePhase;
  uptimeMs: number;
  modules: VwfModuleRecord[];
  plugins: VwfPluginRecord[];
  extensionPoints: VwfExtensionPointRecord[];
  capabilities: VwfCapabilityRecord[];
  servicesCount: number;
  registeredHooks: Record<VwfHookName, number>;
}

export class VwfLifecycleError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'VwfLifecycleError';
    this.code = code;
  }
}

function topologicalSortModules(modules: VwfModuleDefinition[]): VwfModuleDefinition[] {
  const byId = new Map<string, VwfModuleDefinition>();
  for (const mod of modules) {
    byId.set(mod.id, mod);
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: VwfModuleDefinition[] = [];

  function visit(id: string, chain: string[]) {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new VwfLifecycleError(
        'MODULE_CYCLE',
        `Circular module dependency detected: ${[...chain, id].join(' -> ')}`
      );
    }
    const mod = byId.get(id);
    if (!mod) {
      throw new VwfLifecycleError('MISSING_MODULE_DEPENDENCY', `Missing required module "${id}"`);
    }
    visiting.add(id);
    for (const dep of mod.dependencies ?? []) {
      visit(dep, [...chain, id]);
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(mod);
  }

  for (const mod of modules) {
    visit(mod.id, []);
  }
  return ordered;
}

type RegisteredPluginEntry = {
  def: VwfPluginDefinition<Record<string, unknown>>;
  options: Record<string, unknown>;
  status: VwfPluginRecord['status'];
};

function topologicalSortPlugins(
  entries: RegisteredPluginEntry[],
  registeredModuleIds: ReadonlySet<string>
): RegisteredPluginEntry[] {
  const byId = new Map<string, RegisteredPluginEntry>();
  const indexById = new Map<string, number>();
  entries.forEach((entry, idx) => {
    byId.set(entry.def.id, entry);
    indexById.set(entry.def.id, idx);
  });

  // 1. Validate missing dependencies and cycles
  const visited = new Set<string>();
  const visiting = new Set<string>();
  function validateCycle(id: string, chain: string[]) {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new VwfLifecycleError(
        'PLUGIN_CYCLE',
        `Circular plugin dependency detected: ${[...chain, id].join(' -> ')}`
      );
    }
    const entry = byId.get(id);
    if (!entry) return;
    visiting.add(id);
    for (const reqId of entry.def.requires ?? []) {
      if (byId.has(reqId)) {
        validateCycle(reqId, [...chain, id]);
      } else if (!registeredModuleIds.has(reqId)) {
        throw new VwfLifecycleError(
          'MISSING_PLUGIN_DEPENDENCY',
          `Plugin "${id}" requires "${reqId}" which is not registered`
        );
      }
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const entry of entries) {
    validateCycle(entry.def.id, []);
  }

  // 2. Priority-aware Kahn sort: always execute the highest-priority ready plugin first
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const entry of entries) {
    const pluginDeps = (entry.def.requires ?? []).filter((reqId) => byId.has(reqId));
    const uniqueDeps = Array.from(new Set(pluginDeps));
    inDegree.set(entry.def.id, uniqueDeps.length);
    for (const depId of uniqueDeps) {
      const list = dependents.get(depId) ?? [];
      list.push(entry.def.id);
      dependents.set(depId, list);
    }
  }

  const ready: RegisteredPluginEntry[] = entries.filter(
    (entry) => (inDegree.get(entry.def.id) ?? 0) === 0
  );
  const sortReady = () => {
    ready.sort((a, b) => {
      const diff = (b.def.priority ?? 0) - (a.def.priority ?? 0);
      if (diff !== 0) return diff;
      return (indexById.get(a.def.id) ?? 0) - (indexById.get(b.def.id) ?? 0);
    });
  };
  sortReady();

  const ordered: RegisteredPluginEntry[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    ordered.push(current);
    for (const depId of dependents.get(current.def.id) ?? []) {
      const nextDeg = (inDegree.get(depId) ?? 0) - 1;
      inDegree.set(depId, nextDeg);
      if (nextDeg === 0) {
        const depEntry = byId.get(depId);
        if (depEntry) ready.push(depEntry);
      }
    }
    sortReady();
  }

  return ordered;
}

export function createValdevraApp(options: {
  config?: ValdevraUserConfig;
  logLevel?: LogLevel;
  logger?: ValdevraLoggerAdapter;
  cache?: CacheAdapter;
  allowedPluginPermissions?: string[];
  sdkVersion?: string;
  strictDi?: boolean;
  healthCheckTimeoutMs?: number;
} = {}) {
  const sdkVersion = options.sdkVersion ?? VALDEVRA_SDK_VERSION;
  const strictDi = options.strictDi ?? false;
  const rawHealthTimeout = options.healthCheckTimeoutMs;
  const defaultHealthTimeoutMs =
    rawHealthTimeout !== undefined && Number.isFinite(rawHealthTimeout)
      ? Math.min(2_147_483_647, Math.max(10, Math.floor(rawHealthTimeout)))
      : 5000;
  const allowedPermissions = options.allowedPluginPermissions
    ? new Set(options.allowedPluginPermissions)
    : null;
  const config = defineConfig(options.config);
  const container = createContainer({ checkCaptiveDependencies: strictDi });
  const events = createEventBus<Record<string, unknown>>();
  const logger: ValdevraLoggerAdapter =
    options.logger ??
    createLogger({
      service: `vwf:${config.appName}`,
      minLevel: options.logLevel ?? 'warn',
    });
  const cache: CacheAdapter = options.cache ?? createMemoryCacheAdapter();
  const pipeline = createPipeline();

  let phase: VwfLifecyclePhase = 'idle';
  let startedAtMs: number | null = null;
  let inFlightStart: Promise<VwfDiagnosticsReport> | null = null;
  let inFlightStop: Promise<VwfDiagnosticsReport> | null = null;
  let stopFailure: AggregateError | null = null;

  const modules = new Map<string, { def: VwfModuleDefinition; status: VwfModuleRecord['status'] }>();
  const plugins = new Map<string, RegisteredPluginEntry>();
  const extensionPoints = new Map<
    string,
    { description?: string; schema?: Schema<unknown>; items: unknown[] }
  >();
  const capabilities = new Map<string, VwfCapabilityRecord>();
  const healthChecks = new Map<
    string,
    { probe: VwfHealthProbeFn; critical: boolean; timeoutMs?: number }
  >();
  const resources: VwfDisposableResource[] = [];
  const activeScopes = new Set<VwfRequestScope>();
  let orderedModules: VwfModuleDefinition[] = [];
  let orderedPlugins: RegisteredPluginEntry[] = [];
  const hookListeners = new Map<
    VwfHookName,
    Array<{ priority: number; fn: (ctx: VwfRuntimeContext, err?: unknown) => Promise<void> | void }>
  >([
    ['beforeInit', []],
    ['afterInit', []],
    ['onReady', []],
    ['beforeStop', []],
    ['afterStop', []],
    ['onError', []],
  ]);

  function resolvePointId(point: string | VwfExtensionPoint<unknown>): string {
    return typeof point === 'string' ? point : point.id;
  }

  function registerExtensionPoint<TContribution>(
    point: string | VwfExtensionPoint<TContribution>,
    descriptionOrOptions?: string | { description?: string; schema?: Schema<TContribution> }
  ) {
    const id = resolvePointId(point);
    const opts =
      typeof descriptionOrOptions === 'string'
        ? { description: descriptionOrOptions }
        : descriptionOrOptions ?? {};
    const desc = typeof point === 'string' ? opts.description : point.description ?? opts.description;
    const schema = (
      typeof point === 'string' ? opts.schema : point.schema ?? opts.schema
    ) as Schema<unknown> | undefined;
    if (!extensionPoints.has(id)) {
      extensionPoints.set(id, { description: desc, ...(schema ? { schema } : {}), items: [] });
    } else if (schema) {
      const existing = extensionPoints.get(id)!;
      if (!existing.schema) existing.schema = schema;
    }
    return app;
  }

  function contributeExtension<TContribution>(
    point: string | VwfExtensionPoint<TContribution>,
    item: TContribution
  ) {
    const id = resolvePointId(point);
    const pointSchema =
      typeof point === 'string' ? undefined : (point.schema as Schema<unknown> | undefined);
    let bucket = extensionPoints.get(id);
    if (!bucket) {
      bucket = {
        description: typeof point === 'string' ? undefined : point.description,
        ...(pointSchema ? { schema: pointSchema } : {}),
        items: [],
      };
      extensionPoints.set(id, bucket);
    }
    const validator = bucket.schema ?? pointSchema;
    let finalItem: unknown = item;
    if (validator) {
      const parsed = validator.safeParse(item);
      if (!parsed.success) {
        const msg = parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
        throw new VwfLifecycleError(
          'INVALID_EXTENSION_CONTRIBUTION',
          `Invalid contribution to extension point "${id}": ${msg}`
        );
      }
      finalItem = parsed.data;
    }
    bucket.items.push(finalItem);
    return app;
  }

  function getExtensions<TContribution>(
    point: string | VwfExtensionPoint<TContribution>
  ): TContribution[] {
    const id = resolvePointId(point);
    return [...(extensionPoints.get(id)?.items ?? [])] as TContribution[];
  }

  function registerCapability(
    id: string,
    meta: { version?: string; provider?: string; metadata?: Record<string, unknown> } = {}
  ) {
    const normalized = id.trim();
    if (!normalized) {
      throw new VwfLifecycleError('INVALID_CAPABILITY', 'Capability id must be non-empty');
    }
    capabilities.set(normalized, {
      id: normalized,
      ...(meta.version ? { version: meta.version } : {}),
      ...(meta.provider ? { provider: meta.provider } : {}),
      ...(meta.metadata ? { metadata: meta.metadata } : {}),
    });
    return app;
  }

  function hasCapability(id: string): boolean {
    return capabilities.has(id.trim());
  }

  function getCapabilities(): VwfCapabilityRecord[] {
    return Array.from(capabilities.values()).map((c) => ({ ...c }));
  }

  function registerHealthCheck(
    name: string,
    probe: VwfHealthProbeFn,
    probeOptions: { critical?: boolean; timeoutMs?: number } = {}
  ) {
    const normalized = name.trim();
    if (
      !normalized ||
      CONTROL_CHAR_RE.test(normalized) ||
      normalized === '__proto__' ||
      normalized === 'constructor' ||
      normalized === 'prototype'
    ) {
      throw new VwfLifecycleError('INVALID_HEALTH_CHECK', 'Health check name must be non-empty and safe');
    }
    healthChecks.set(normalized, {
      probe,
      critical: probeOptions.critical ?? true,
      ...(probeOptions.timeoutMs !== undefined ? { timeoutMs: probeOptions.timeoutMs } : {}),
    });
    return app;
  }

  function unregisterHealthCheck(name: string): boolean {
    return healthChecks.delete(name.trim());
  }

  async function executeSingleProbe(
    entry: { probe: VwfHealthProbeFn; critical: boolean; timeoutMs?: number },
    globalTimeoutMs?: number
  ): Promise<VwfHealthCheckResult> {
    const start = performance.now();
    const rawTimeout = globalTimeoutMs ?? entry.timeoutMs;
    const timeoutMs =
      rawTimeout !== undefined && Number.isFinite(rawTimeout) && rawTimeout > 0
        ? rawTimeout
        : defaultHealthTimeoutMs;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;

    try {
      const probePromise = Promise.resolve().then(() => entry.probe(controller.signal));
      const racePromise = new Promise<{ ok: boolean; detail?: string } | boolean>((resolve, reject) => {
        if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
          const safeTimeoutMs = Math.min(2_147_483_647, Math.max(1, Math.floor(timeoutMs)));
          timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
            reject(new Error(`Health check timed out after ${safeTimeoutMs}ms`));
          }, safeTimeoutMs);
        }
        probePromise.then(resolve, reject);
      });

      const raw = await racePromise;
      const ok = typeof raw === 'boolean' ? raw : raw !== null && typeof raw === 'object' && raw.ok === true;
      const detail = typeof raw === 'object' && raw !== null ? raw.detail : undefined;
      return {
        ok,
        critical: entry.critical,
        latencyMs: Number((performance.now() - start).toFixed(3)),
        ...(detail ? { detail } : {}),
      };
    } catch (err) {
      return {
        ok: false,
        critical: entry.critical,
        latencyMs: Number((performance.now() - start).toFixed(3)),
        detail: err instanceof Error ? err.message : String(err),
        ...(timedOut ? { timedOut: true } : {}),
      };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  async function checkHealth(checkOpts: VwfHealthCheckOptions = {}): Promise<VwfHealthReport> {
    const checks: Record<string, VwfHealthCheckResult> = {};
    let anyCriticalFailed = phase === 'error' || phase === 'stopped';
    let anyNonCriticalFailed = false;
    const entries = Array.from(healthChecks.entries());

    if (checkOpts.parallel === false) {
      for (const [name, entry] of entries) {
        const res = await executeSingleProbe(entry, checkOpts.timeoutMs);
        checks[name] = res;
      }
    } else {
      const resolved = await Promise.all(
        entries.map(async ([name, entry]) => [name, await executeSingleProbe(entry, checkOpts.timeoutMs)] as const)
      );
      for (const [name, res] of resolved) {
        checks[name] = res;
      }
    }

    for (const res of Object.values(checks)) {
      if (!res.ok) {
        if (res.critical) anyCriticalFailed = true;
        else anyNonCriticalFailed = true;
      }
    }

    const status: VwfHealthReport['status'] = anyCriticalFailed
      ? 'unhealthy'
      : anyNonCriticalFailed || phase !== 'ready'
      ? 'degraded'
      : 'healthy';

    return {
      healthy: status !== 'unhealthy',
      status,
      phase,
      timestamp: new Date().toISOString(),
      checks,
    };
  }

  function registerResource(resource: VwfDisposableResource) {
    if (!resource.id.trim()) {
      throw new VwfLifecycleError('INVALID_RESOURCE', 'Disposable resource id must be non-empty');
    }
    if (phase === 'shutting_down' || phase === 'stopped') {
      throw new VwfLifecycleError(
        'INVALID_PHASE',
        `Cannot register an application resource while application is in phase "${phase}"`
      );
    }
    resources.push(resource);
    return app;
  }

  async function disposeAllResources() {
    const errors: unknown[] = [];
    while (resources.length > 0) {
      const res = resources.pop();
      if (!res) continue;
      try {
        await res.dispose();
      } catch (error) {
        errors.push(new Error(`Failed to dispose application resource "${res.id}"`, { cause: error }));
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, 'One or more application resources failed to dispose');
    }
  }

  function createRequestScope(meta: {
    requestId?: string;
    traceId?: string;
    state?: Record<string, unknown>;
  } = {}): VwfRequestScope {
    if (phase === 'shutting_down' || phase === 'stopped') {
      throw new VwfLifecycleError(
        'INVALID_PHASE',
        `Cannot create a request scope while application is in phase "${phase}"`
      );
    }
    const requestId =
      meta.requestId?.trim() ||
      `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const scopedContainer = container.createScope();
    const scopedLogger = logger.child
      ? logger.child({ requestId, ...(meta.traceId ? { traceId: meta.traceId } : {}) })
      : logger;
    const scopeResources: VwfDisposableResource[] = [];
    const state: Record<string | symbol, unknown> = { ...(meta.state ?? {}) };
    let disposed = false;

    const scope: VwfRequestScope = {
      requestId,
      ...(meta.traceId ? { traceId: meta.traceId } : {}),
      container: scopedContainer,
      logger: scopedLogger,
      state,
      get<T>(key: VwfContextKey<T>): T | undefined {
        return getContextValue(state, key);
      },
      set<T>(key: VwfContextKey<T>, value: T): void {
        setContextValue(state, key, value);
      },
      registerResource(resource: VwfDisposableResource) {
        if (!resource.id.trim()) {
          throw new VwfLifecycleError('INVALID_RESOURCE', 'Disposable resource id must be non-empty');
        }
        if (disposed) {
          throw new VwfLifecycleError(
            'INVALID_PHASE',
            `Cannot register a request resource after scope "${requestId}" is disposed`
          );
        }
        scopeResources.push(resource);
      },
      async dispose() {
        if (disposed) return;
        disposed = true;
        activeScopes.delete(scope);
        const errors: unknown[] = [];
        while (scopeResources.length > 0) {
          const res = scopeResources.pop();
          if (!res) continue;
          try {
            await res.dispose();
          } catch (error) {
            errors.push(new Error(`Failed to dispose request resource "${res.id}"`, { cause: error }));
          }
        }
        try {
          await scopedContainer.dispose();
        } catch (error) {
          errors.push(new Error(`Failed to dispose request container for "${requestId}"`, { cause: error }));
        }
        if (errors.length > 0) {
          throw new AggregateError(errors, `Request scope "${requestId}" cleanup failed`);
        }
      },
    };

    activeScopes.add(scope);
    return scope;
  }

  async function runInRequestScope<T>(
    meta: { requestId?: string; traceId?: string; state?: Record<string, unknown> },
    fn: (scope: VwfRequestScope) => Promise<T> | T
  ): Promise<T> {
    const scope = createRequestScope(meta);
    let result!: T;
    let operationError: unknown;
    let operationFailed = false;
    try {
      result = await fn(scope);
    } catch (error) {
      operationFailed = true;
      operationError = error;
    }

    try {
      await scope.dispose();
    } catch (cleanupError) {
      if (operationFailed) {
        throw new AggregateError(
          [operationError, cleanupError],
          'Request operation and scope cleanup both failed',
          { cause: operationError }
        );
      }
      throw cleanupError;
    }

    if (operationFailed) throw operationError;
    return result;
  }

  function createRequestScopeMiddleware(): NamedMiddleware {
    return {
      name: 'vwfRequestScope',
      handler: async (ctx, next) => {
        const rawReqId = readHeaderCI(ctx.req.headers, 'x-request-id');
        const reqId =
          typeof rawReqId === 'string' &&
          rawReqId.length <= 128 &&
          !CONTROL_CHAR_RE.test(rawReqId)
            ? rawReqId
            : undefined;
        const traceId = typeof ctx.state.traceId === 'string' ? ctx.state.traceId : undefined;
        await runInRequestScope(
          { requestId: reqId, traceId },
          async (scope) => {
            ctx.state.vwfScope = scope;
            ctx.state.requestId = scope.requestId;
            ctx.res.headers['x-request-id'] = scope.requestId;
            await next();
          }
        );
      },
    };
  }

  const runtimeEnv = detectRuntimeEnvironment();

  const context: VwfRuntimeContext = {
    appName: config.appName,
    sdkVersion,
    runtime: runtimeEnv,
    config,
    container,
    events,
    logger,
    cache,
    pipeline,
    getPhase: () => phase,
    resolve: <T>(token: InjectionToken<T>) => container.resolve(token),
    tryResolve: <T>(token: InjectionToken<T>) => container.tryResolve(token),
    contribute: contributeExtension,
    getExtensions,
    registerResource,
    registerCapability: (id, meta) => {
      registerCapability(id, meta);
    },
    hasCapability,
    getCapabilities,
    registerHealthCheck: (name, probe, opts) => {
      registerHealthCheck(name, probe, opts);
    },
  };

  async function runHook(name: VwfHookName, err?: unknown) {
    const entries = [...(hookListeners.get(name) ?? [])].sort((a, b) => b.priority - a.priority);
    for (const entry of entries) {
      await entry.fn(context, err);
    }
  }

  function registerModule(mod: VwfModuleDefinition) {
    if (mod.sdkVersion && !satisfiesSemver(mod.sdkVersion, sdkVersion)) {
      throw new VwfLifecycleError(
        'SDK_VERSION_INCOMPATIBLE',
        `Module "${mod.id}" requires SDK ${mod.sdkVersion} (running ${sdkVersion})`
      );
    }
    if (modules.has(mod.id)) {
      throw new VwfLifecycleError('DUPLICATE_MODULE', `Module "${mod.id}" is already registered`);
    }
    modules.set(mod.id, { def: mod, status: 'registered' });
    return app;
  }

  function unregisterModule(id: string): boolean {
    if (phase === 'ready' || phase === 'initializing' || phase === 'booted' || phase === 'shutting_down') {
      throw new VwfLifecycleError(
        'INVALID_PHASE',
        `Cannot unregister module "${id}" while application is in phase "${phase}"`
      );
    }
    return modules.delete(id);
  }

  function registerPlugin<TOptions extends Record<string, unknown> = Record<string, unknown>>(
    plugin: VwfPluginDefinition<TOptions>,
    pluginOptions?: Partial<TOptions>
  ) {
    if (!plugin.id.trim() || !plugin.version.trim()) {
      throw new VwfLifecycleError(
        'INVALID_PLUGIN_MANIFEST',
        'Plugin manifest must include non-empty id and version'
      );
    }
    if (plugin.sdkVersion && !satisfiesSemver(plugin.sdkVersion, sdkVersion)) {
      throw new VwfLifecycleError(
        'SDK_VERSION_INCOMPATIBLE',
        `Plugin "${plugin.id}" requires SDK ${plugin.sdkVersion} (running ${sdkVersion})`
      );
    }
    if (plugins.has(plugin.id)) {
      throw new VwfLifecycleError('DUPLICATE_PLUGIN', `Plugin "${plugin.id}" is already registered`);
    }
    const declaredPermissions = plugin.permissions ?? [];
    if (allowedPermissions) {
      for (const perm of declaredPermissions) {
        if (!allowedPermissions.has(perm)) {
          throw new VwfLifecycleError(
            'PLUGIN_PERMISSION_DENIED',
            `Plugin "${plugin.id}" requested disallowed permission "${perm}"`
          );
        }
      }
    }

    let mergedOptions: Record<string, unknown> = {
      ...(plugin.defaultOptions ?? {}),
      ...(pluginOptions ?? {}),
    };
    if (plugin.optionsSchema) {
      const parsed = plugin.optionsSchema.safeParse(mergedOptions);
      if (!parsed.success) {
        const msg = parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
        throw new VwfLifecycleError(
          'INVALID_PLUGIN_OPTIONS',
          `Invalid options for plugin "${plugin.id}": ${msg}`
        );
      }
      mergedOptions = parsed.data as Record<string, unknown>;
    }

    plugins.set(plugin.id, {
      def: plugin as unknown as VwfPluginDefinition<Record<string, unknown>>,
      options: mergedOptions,
      status: 'registered',
    });
    return app;
  }

  function unregisterPlugin(id: string): boolean {
    if (phase === 'ready' || phase === 'initializing' || phase === 'booted' || phase === 'shutting_down') {
      throw new VwfLifecycleError(
        'INVALID_PHASE',
        `Cannot unregister plugin "${id}" while application is in phase "${phase}"`
      );
    }
    return plugins.delete(id);
  }

  function createPluginContext(
    def: VwfPluginDefinition<Record<string, unknown>>
  ): VwfPluginContext {
    const perms = [...(def.permissions ?? [])];
    const permSet = new Set(perms);
    const pluginLogger = logger.child ? logger.child({ pluginId: def.id }) : logger;

    return {
      ...context,
      logger: pluginLogger,
      pluginId: def.id,
      declaredPermissions: perms,
      hasPermission: (permission: string) =>
        permSet.has(permission) && (allowedPermissions === null || allowedPermissions.has(permission)),
      assertPermission: (permission: string) => {
        if (!permSet.has(permission)) {
          throw new VwfLifecycleError(
            'PLUGIN_PERMISSION_DENIED',
            `Plugin "${def.id}" did not declare permission "${permission}"`
          );
        }
        if (allowedPermissions !== null && !allowedPermissions.has(permission)) {
          throw new VwfLifecycleError(
            'PLUGIN_PERMISSION_DENIED',
            `Plugin "${def.id}" permission "${permission}" is blocked by runtime policy`
          );
        }
      },
    };
  }

  function useMiddleware(mw: NamedMiddleware) {
    pipeline.use(mw);
    return app;
  }

  function onHook(
    name: VwfHookName,
    listener: (ctx: VwfRuntimeContext, err?: unknown) => Promise<void> | void,
    hookOptions: { priority?: number } = {}
  ) {
    const entry = { priority: hookOptions.priority ?? 0, fn: listener };
    hookListeners.get(name)?.push(entry);
    return () => {
      const list = hookListeners.get(name);
      if (!list) return;
      const idx = list.indexOf(entry);
      if (idx >= 0) list.splice(idx, 1);
    };
  }

  async function rollbackPartialStartup(
    startedMods: VwfModuleDefinition[],
    startedPlugins: Array<{ def: VwfPluginDefinition<Record<string, unknown>>; status: VwfPluginRecord['status'] }>
  ) {
    const errors: unknown[] = [];
    for (const p of [...startedPlugins].reverse()) {
      try {
        if (p.def.teardown) await p.def.teardown(context);
      } catch (error) {
        errors.push(new Error(`Failed to tear down plugin "${p.def.id}" during startup rollback`, { cause: error }));
      }
      p.status = 'stopped';
    }
    for (const m of [...startedMods].reverse()) {
      try {
        if (m.onDestroy) await m.onDestroy(context);
      } catch (error) {
        errors.push(new Error(`Failed to destroy module "${m.id}" during startup rollback`, { cause: error }));
      }
      const entry = modules.get(m.id);
      if (entry) entry.status = 'destroyed';
    }
    try {
      await container.dispose({ keepAlive: true });
    } catch (error) {
      errors.push(new Error('Failed to dispose the application container during startup rollback', { cause: error }));
    }
    try {
      await disposeAllResources();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, 'Application startup rollback failed');
    }
  }

  function validateContainer(validateOpts: ValidateGraphOptions = {}): CaptiveDependencyIssue[] {
    const issues = container.detectCaptiveDependencies();
    if (validateOpts.checkCaptiveDependencies ?? strictDi) {
      container.validateGraph({ checkCaptiveDependencies: true });
    } else {
      container.validateGraph();
    }
    return issues;
  }

  async function start(): Promise<VwfDiagnosticsReport> {
    if (phase === 'ready') return diagnose();
    if (inFlightStart) return inFlightStart;
    if (stopFailure) throw stopFailure;
    if (phase === 'shutting_down') {
      throw new VwfLifecycleError('INVALID_PHASE', 'Cannot start application while shutting down');
    }

    inFlightStart = (async () => {
      startedAtMs = Date.now();
      phase = 'initializing';
      const startedMods: VwfModuleDefinition[] = [];
      const startedPlugins: RegisteredPluginEntry[] = [];

      try {
        await runHook('beforeInit');

        const registeredModuleIds = new Set(modules.keys());
        orderedPlugins = topologicalSortPlugins(Array.from(plugins.values()), registeredModuleIds);
        orderedModules = topologicalSortModules(Array.from(modules.values()).map((m) => m.def));

        for (const mod of orderedModules) {
          startedMods.push(mod);
          if (mod.onInit) {
            await mod.onInit(context);
          }
          for (const token of mod.provides ?? []) {
            if (!container.has(token)) {
              throw new VwfLifecycleError(
                'MISSING_PROVIDED_SERVICE',
                `Module "${mod.id}" declared service "${token.name}" in provides[] but did not register it during onInit()`
              );
            }
          }
          const entry = modules.get(mod.id);
          if (entry) entry.status = 'initialized';
        }

        for (const pluginEntry of orderedPlugins) {
          const pluginCtx = createPluginContext(pluginEntry.def);
          startedPlugins.push(pluginEntry);
          await pluginEntry.def.setup(pluginCtx, pluginEntry.options);
          pluginEntry.status = 'active';
        }

        container.validateGraph({ checkCaptiveDependencies: strictDi });

        phase = 'booted';
        await runHook('afterInit');

        for (const mod of orderedModules) {
          if (mod.onReady) {
            await mod.onReady(context);
          }
          const entry = modules.get(mod.id);
          if (entry) entry.status = 'ready';
        }

        phase = 'ready';
        await runHook('onReady');
        await events.emit('vwf:ready', { appName: config.appName, phase });
        return diagnose();
      } catch (err) {
        const failures: unknown[] = [err];
        try {
          await rollbackPartialStartup(startedMods, startedPlugins);
        } catch (cleanupError) {
          failures.push(cleanupError);
        }
        phase = 'error';
        try {
          await runHook('onError', err);
        } catch (hookError) {
          failures.push(new Error('The onError hook failed during startup failure handling', { cause: hookError }));
        }
        if (failures.length > 1) {
          throw new AggregateError(failures, 'Application startup failed and error recovery had failures', {
            cause: err,
          });
        }
        throw err;
      } finally {
        inFlightStart = null;
      }
    })();

    return inFlightStart;
  }

  async function stop(): Promise<VwfDiagnosticsReport> {
    if (phase === 'stopped') {
      if (stopFailure) throw stopFailure;
      return diagnose();
    }
    if (inFlightStop) return inFlightStop;

    const wasIdle = phase === 'idle';
    inFlightStop = (async () => {
      const cleanupErrors: unknown[] = [];
      const attemptCleanup = async (label: string, cleanup: () => Promise<void> | void) => {
        try {
          await cleanup();
        } catch (error) {
          cleanupErrors.push(new Error(`Cleanup failed during ${label}`, { cause: error }));
        }
      };
      const runCleanupHooks = async (name: 'beforeStop' | 'afterStop') => {
        const entries = [...(hookListeners.get(name) ?? [])].sort((a, b) => b.priority - a.priority);
        for (const entry of entries) {
          await attemptCleanup(`"${name}" hook`, () => entry.fn(context));
        }
      };

      try {
        if (inFlightStart) {
          try {
            await inFlightStart;
          } catch {
            // Startup failed; still continue deterministic teardown
          }
        }
        phase = 'shutting_down';
        if (!wasIdle) await runCleanupHooks('beforeStop');

        for (const scope of Array.from(activeScopes)) {
          await attemptCleanup('active request scope disposal', () => scope.dispose());
        }
        activeScopes.clear();

        const pluginList = wasIdle
          ? []
          : (orderedPlugins.length > 0 ? orderedPlugins : Array.from(plugins.values())).slice().reverse();
        for (const p of pluginList) {
          if (p.status === 'active' && p.def.teardown) {
            await attemptCleanup(`teardown of plugin "${p.def.id}"`, () => p.def.teardown!(context));
          }
          p.status = 'stopped';
        }

        const reverseModules = wasIdle ? [] : [...orderedModules].reverse();
        for (const mod of reverseModules) {
          const entry = modules.get(mod.id);
          if (!entry || entry.status === 'registered' || entry.status === 'destroyed') continue;
          if (mod.onDestroy) {
            await attemptCleanup(`destruction of module "${mod.id}"`, () => mod.onDestroy!(context));
          }
          entry.status = 'destroyed';
        }

        await attemptCleanup('application container disposal', () => container.dispose({ keepAlive: true }));
        await attemptCleanup('application resource disposal', () => disposeAllResources());

        phase = 'stopped';
        if (!wasIdle) await runCleanupHooks('afterStop');
        if (cleanupErrors.length > 0) {
          stopFailure = new AggregateError(cleanupErrors, 'Application shutdown completed with cleanup failures');
          throw stopFailure;
        }
        return diagnose();
      } finally {
        inFlightStop = null;
      }
    })();

    return inFlightStop;
  }

  function diagnose(): VwfDiagnosticsReport {
    return {
      framework: 'Valdevra Web Framework Pro (VWF)',
      release: VALDEVRA_RELEASE,
      sdkVersion,
      appName: config.appName,
      phase,
      uptimeMs: startedAtMs !== null ? Math.max(0, Date.now() - startedAtMs) : 0,
      modules: Array.from(modules.values()).map((m) => ({
        id: m.def.id,
        version: m.def.version,
        dependencies: [...(m.def.dependencies ?? [])],
        status: m.status,
      })),
      plugins: Array.from(plugins.values()).map((p) => ({
        id: p.def.id,
        name: p.def.name,
        version: p.def.version,
        requires: [...(p.def.requires ?? [])],
        permissions: [...(p.def.permissions ?? [])],
        status: p.status,
      })),
      extensionPoints: Array.from(extensionPoints.entries()).map(([id, bucket]) => ({
        id,
        ...(bucket.description ? { description: bucket.description } : {}),
        contributionsCount: bucket.items.length,
      })),
      capabilities: getCapabilities(),
      servicesCount: container.inspectGraph().length,
      registeredHooks: {
        beforeInit: hookListeners.get('beforeInit')?.length ?? 0,
        afterInit: hookListeners.get('afterInit')?.length ?? 0,
        onReady: hookListeners.get('onReady')?.length ?? 0,
        beforeStop: hookListeners.get('beforeStop')?.length ?? 0,
        afterStop: hookListeners.get('afterStop')?.length ?? 0,
        onError: hookListeners.get('onError')?.length ?? 0,
      },
    };
  }

  const app = {
    sdkVersion,
    config,
    context,
    container,
    events,
    logger,
    cache,
    pipeline,
    resolve: <T>(token: InjectionToken<T>) => container.resolve(token),
    tryResolve: <T>(token: InjectionToken<T>) => container.tryResolve(token),
    registerModule,
    unregisterModule,
    registerPlugin,
    unregisterPlugin,
    registerExtensionPoint,
    contributeExtension,
    getExtensions,
    registerCapability,
    hasCapability,
    getCapabilities,
    registerHealthCheck,
    unregisterHealthCheck,
    checkHealth,
    registerResource,
    createRequestScope,
    runInRequestScope,
    createRequestScopeMiddleware,
    getActiveRequestCount: () => activeScopes.size,
    validateContainer,
    useMiddleware,
    onHook,
    start,
    stop,
    diagnose,
    getPhase: () => phase,
  };

  return app;
}

export type VwfApplication = ReturnType<typeof createValdevraApp>;
