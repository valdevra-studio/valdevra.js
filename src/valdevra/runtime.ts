import { createContainer, type InjectionToken, type ServiceScope } from './di.ts';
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

export const VALDEVRA_SDK_VERSION = '1.0.0';
export const VALDEVRA_RELEASE = '1.0.0';

function parseSemverTuple(raw: string): [number, number, number] | null {
  const match = raw.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(a: [number, number, number], b: [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

export function satisfiesSemver(range: string, version: string = VALDEVRA_SDK_VERSION): boolean {
  const actual = parseSemverTuple(version);
  if (!actual) return false;
  const trimmed = range.trim();
  if (!trimmed || trimmed === '*') return true;

  if (trimmed.startsWith('^')) {
    const base = parseSemverTuple(trimmed.slice(1));
    if (!base) return false;
    const upper: [number, number, number] =
      base[0] > 0
        ? [base[0] + 1, 0, 0]
        : base[1] > 0
        ? [0, base[1] + 1, 0]
        : [0, 0, base[2] + 1];
    return compareSemver(actual, base) >= 0 && compareSemver(actual, upper) < 0;
  }

  if (trimmed.startsWith('~')) {
    const base = parseSemverTuple(trimmed.slice(1));
    if (!base) return false;
    const upper: [number, number, number] = [base[0], base[1] + 1, 0];
    return compareSemver(actual, base) >= 0 && compareSemver(actual, upper) < 0;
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
  readonly _type?: TContribution;
}

export function defineExtensionPoint<TContribution = unknown>(
  id: string,
  description?: string
): VwfExtensionPoint<TContribution> {
  if (!id.trim()) {
    throw new VwfLifecycleError('INVALID_EXTENSION_POINT', 'Extension point id must be non-empty');
  }
  return { id: id.trim(), ...(description ? { description } : {}) };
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
}

export type VwfHealthProbeFn = () =>
  | Promise<{ ok: boolean; detail?: string } | boolean>
  | { ok: boolean; detail?: string }
  | boolean;

export interface VwfHealthReport {
  healthy: boolean;
  status: 'healthy' | 'degraded' | 'unhealthy';
  phase: VwfLifecyclePhase;
  timestamp: string;
  checks: Record<string, VwfHealthCheckResult>;
}

export interface VwfRequestScope {
  readonly requestId: string;
  readonly traceId?: string;
  readonly container: ServiceScope;
  readonly logger: ValdevraLoggerAdapter;
  readonly state: Record<string, unknown>;
  registerResource(resource: VwfDisposableResource): void;
  dispose(): Promise<void>;
}

export interface VwfRuntimeContext {
  readonly appName: string;
  readonly sdkVersion: string;
  readonly config: ResolvedValdevraConfig;
  readonly container: ReturnType<typeof createContainer>;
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
  registerHealthCheck(name: string, probe: VwfHealthProbeFn, options?: { critical?: boolean }): void;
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
  for (const entry of entries) {
    byId.set(entry.def.id, entry);
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: RegisteredPluginEntry[] = [];

  function visit(id: string, chain: string[]) {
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
        visit(reqId, [...chain, id]);
      } else if (!registeredModuleIds.has(reqId)) {
        throw new VwfLifecycleError(
          'MISSING_PLUGIN_DEPENDENCY',
          `Plugin "${id}" requires "${reqId}" which is not registered`
        );
      }
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(entry);
  }

  for (const entry of entries) {
    visit(entry.def.id, []);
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
} = {}) {
  const sdkVersion = options.sdkVersion ?? VALDEVRA_SDK_VERSION;
  const allowedPermissions = options.allowedPluginPermissions
    ? new Set(options.allowedPluginPermissions)
    : null;
  const config = defineConfig(options.config);
  const container = createContainer();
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

  const modules = new Map<string, { def: VwfModuleDefinition; status: VwfModuleRecord['status'] }>();
  const plugins = new Map<string, RegisteredPluginEntry>();
  const extensionPoints = new Map<string, { description?: string; items: unknown[] }>();
  const capabilities = new Map<string, VwfCapabilityRecord>();
  const healthChecks = new Map<string, { probe: VwfHealthProbeFn; critical: boolean }>();
  const resources: VwfDisposableResource[] = [];
  let orderedModules: VwfModuleDefinition[] = [];
  let orderedPlugins: RegisteredPluginEntry[] = [];
  const hookListeners = new Map<VwfHookName, Array<(ctx: VwfRuntimeContext, err?: unknown) => Promise<void> | void>>([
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
    description?: string
  ) {
    const id = resolvePointId(point);
    const desc = typeof point === 'string' ? description : point.description ?? description;
    if (!extensionPoints.has(id)) {
      extensionPoints.set(id, { description: desc, items: [] });
    }
    return app;
  }

  function contributeExtension<TContribution>(
    point: string | VwfExtensionPoint<TContribution>,
    item: TContribution
  ) {
    const id = resolvePointId(point);
    let bucket = extensionPoints.get(id);
    if (!bucket) {
      bucket = {
        description: typeof point === 'string' ? undefined : point.description,
        items: [],
      };
      extensionPoints.set(id, bucket);
    }
    bucket.items.push(item);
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
    probeOptions: { critical?: boolean } = {}
  ) {
    const normalized = name.trim();
    if (!normalized) {
      throw new VwfLifecycleError('INVALID_HEALTH_CHECK', 'Health check name must be non-empty');
    }
    healthChecks.set(normalized, {
      probe,
      critical: probeOptions.critical ?? true,
    });
    return app;
  }

  async function checkHealth(): Promise<VwfHealthReport> {
    const checks: Record<string, VwfHealthCheckResult> = {};
    let anyCriticalFailed = phase === 'error' || phase === 'stopped';
    let anyNonCriticalFailed = false;

    for (const [name, entry] of healthChecks.entries()) {
      const start = performance.now();
      try {
        const raw = await entry.probe();
        const ok = typeof raw === 'boolean' ? raw : raw.ok;
        const detail = typeof raw === 'object' && raw !== null ? raw.detail : undefined;
        checks[name] = {
          ok,
          critical: entry.critical,
          latencyMs: Number((performance.now() - start).toFixed(3)),
          ...(detail ? { detail } : {}),
        };
        if (!ok) {
          if (entry.critical) anyCriticalFailed = true;
          else anyNonCriticalFailed = true;
        }
      } catch (err) {
        checks[name] = {
          ok: false,
          critical: entry.critical,
          latencyMs: Number((performance.now() - start).toFixed(3)),
          detail: err instanceof Error ? err.message : String(err),
        };
        if (entry.critical) anyCriticalFailed = true;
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
    resources.push(resource);
    return app;
  }

  async function disposeAllResources() {
    while (resources.length > 0) {
      const res = resources.pop();
      if (!res) continue;
      try {
        await res.dispose();
      } catch {
        // Best-effort deterministic cleanup
      }
    }
  }

  function createRequestScope(meta: {
    requestId?: string;
    traceId?: string;
    state?: Record<string, unknown>;
  } = {}): VwfRequestScope {
    const requestId =
      meta.requestId?.trim() ||
      `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const scopedContainer = container.createScope();
    const scopedLogger = logger.child
      ? logger.child({ requestId, ...(meta.traceId ? { traceId: meta.traceId } : {}) })
      : logger;
    const scopeResources: VwfDisposableResource[] = [];
    const state: Record<string, unknown> = { ...(meta.state ?? {}) };
    let disposed = false;

    return {
      requestId,
      ...(meta.traceId ? { traceId: meta.traceId } : {}),
      container: scopedContainer,
      logger: scopedLogger,
      state,
      registerResource(resource: VwfDisposableResource) {
        if (!resource.id.trim()) {
          throw new VwfLifecycleError('INVALID_RESOURCE', 'Disposable resource id must be non-empty');
        }
        scopeResources.push(resource);
      },
      async dispose() {
        if (disposed) return;
        disposed = true;
        while (scopeResources.length > 0) {
          const res = scopeResources.pop();
          if (!res) continue;
          try {
            await res.dispose();
          } catch {
            // Best-effort deterministic scope cleanup
          }
        }
        scopedContainer.clear();
      },
    };
  }

  async function runInRequestScope<T>(
    meta: { requestId?: string; traceId?: string; state?: Record<string, unknown> },
    fn: (scope: VwfRequestScope) => Promise<T> | T
  ): Promise<T> {
    const scope = createRequestScope(meta);
    try {
      return await fn(scope);
    } finally {
      await scope.dispose();
    }
  }

  function createRequestScopeMiddleware(): NamedMiddleware {
    return {
      name: 'vwfRequestScope',
      handler: async (ctx, next) => {
        const reqId = ctx.req.headers?.['x-request-id'];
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

  const context: VwfRuntimeContext = {
    appName: config.appName,
    sdkVersion,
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
    const fns = hookListeners.get(name) ?? [];
    for (const fn of fns) {
      await fn(context, err);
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
    listener: (ctx: VwfRuntimeContext, err?: unknown) => Promise<void> | void
  ) {
    hookListeners.get(name)?.push(listener);
    return () => {
      const list = hookListeners.get(name);
      if (!list) return;
      const idx = list.indexOf(listener);
      if (idx >= 0) list.splice(idx, 1);
    };
  }

  async function rollbackPartialStartup(
    initializedMods: VwfModuleDefinition[],
    activatedPlugins: Array<{ def: VwfPluginDefinition<Record<string, unknown>>; status: VwfPluginRecord['status'] }>
  ) {
    for (const p of [...activatedPlugins].reverse()) {
      try {
        if (p.def.teardown) await p.def.teardown(context);
      } catch {
        // Best-effort rollback cleanup
      }
      p.status = 'stopped';
    }
    for (const m of [...initializedMods].reverse()) {
      try {
        if (m.onDestroy) await m.onDestroy(context);
      } catch {
        // Best-effort rollback cleanup
      }
      const entry = modules.get(m.id);
      if (entry) entry.status = 'destroyed';
    }
    try {
      await container.dispose();
    } catch {
      // Best-effort singleton disposal
    }
    await disposeAllResources();
  }

  async function start(): Promise<VwfDiagnosticsReport> {
    if (phase === 'ready') return diagnose();

    startedAtMs = Date.now();
    phase = 'initializing';
    const initializedMods: VwfModuleDefinition[] = [];
    const activatedPlugins: RegisteredPluginEntry[] = [];

    try {
      await runHook('beforeInit');

      const registeredModuleIds = new Set(modules.keys());
      orderedPlugins = topologicalSortPlugins(Array.from(plugins.values()), registeredModuleIds);
      orderedModules = topologicalSortModules(Array.from(modules.values()).map((m) => m.def));

      for (const mod of orderedModules) {
        if (mod.onInit) {
          await mod.onInit(context);
        }
        initializedMods.push(mod);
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
        await pluginEntry.def.setup(pluginCtx, pluginEntry.options);
        pluginEntry.status = 'active';
        activatedPlugins.push(pluginEntry);
      }

      container.validateGraph();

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
      await rollbackPartialStartup(initializedMods, activatedPlugins);
      phase = 'error';
      await runHook('onError', err);
      throw err;
    }
  }

  async function stop(): Promise<VwfDiagnosticsReport> {
    if (phase === 'stopped' || phase === 'idle') return diagnose();
    phase = 'shutting_down';
    await runHook('beforeStop');

    const pluginList = (orderedPlugins.length > 0 ? orderedPlugins : Array.from(plugins.values()))
      .slice()
      .reverse();
    for (const p of pluginList) {
      if (p.status === 'active' && p.def.teardown) {
        await p.def.teardown(context);
      }
      p.status = 'stopped';
    }

    const reverseModules = [...orderedModules].reverse();
    for (const mod of reverseModules) {
      if (mod.onDestroy) {
        await mod.onDestroy(context);
      }
      const entry = modules.get(mod.id);
      if (entry) entry.status = 'destroyed';
    }

    await container.dispose();
    await disposeAllResources();

    phase = 'stopped';
    await runHook('afterStop');
    return diagnose();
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
    registerPlugin,
    registerExtensionPoint,
    contributeExtension,
    getExtensions,
    registerCapability,
    hasCapability,
    getCapabilities,
    registerHealthCheck,
    checkHealth,
    registerResource,
    createRequestScope,
    runInRequestScope,
    createRequestScopeMiddleware,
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
