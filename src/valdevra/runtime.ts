import { createContainer, type InjectionToken } from './di.ts';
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

export const VALDEVRA_SDK_VERSION = '2.0.0';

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
  contribute<TContribution>(point: string | VwfExtensionPoint<TContribution>, item: TContribution): void;
  getExtensions<TContribution>(point: string | VwfExtensionPoint<TContribution>): TContribution[];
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
  release: '2.0.0-pro';
  sdkVersion: string;
  appName: string;
  phase: VwfLifecyclePhase;
  uptimeMs: number;
  modules: VwfModuleRecord[];
  plugins: VwfPluginRecord[];
  extensionPoints: VwfExtensionPointRecord[];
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
  const plugins = new Map<
    string,
    { def: VwfPluginDefinition<Record<string, unknown>>; options: Record<string, unknown>; status: VwfPluginRecord['status'] }
  >();
  const extensionPoints = new Map<string, { description?: string; items: unknown[] }>();
  let orderedModules: VwfModuleDefinition[] = [];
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
    contribute: contributeExtension,
    getExtensions,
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
  }

  async function start(): Promise<VwfDiagnosticsReport> {
    if (phase === 'ready') return diagnose();

    startedAtMs = Date.now();
    phase = 'initializing';
    const initializedMods: VwfModuleDefinition[] = [];
    const activatedPlugins: Array<{
      def: VwfPluginDefinition<Record<string, unknown>>;
      status: VwfPluginRecord['status'];
    }> = [];

    try {
      await runHook('beforeInit');

      // Validate plugin dependency requirements upfront
      for (const entry of plugins.values()) {
        for (const reqId of entry.def.requires ?? []) {
          if (!plugins.has(reqId) && !modules.has(reqId)) {
            throw new VwfLifecycleError(
              'MISSING_PLUGIN_DEPENDENCY',
              `Plugin "${entry.def.id}" requires "${reqId}" which is not registered`
            );
          }
        }
      }

      orderedModules = topologicalSortModules(Array.from(modules.values()).map((m) => m.def));
      for (const mod of orderedModules) {
        if (mod.onInit) {
          await mod.onInit(context);
        }
        initializedMods.push(mod);
        const entry = modules.get(mod.id);
        if (entry) entry.status = 'initialized';
      }

      for (const pluginEntry of plugins.values()) {
        const pluginCtx = createPluginContext(pluginEntry.def);
        await pluginEntry.def.setup(pluginCtx, pluginEntry.options);
        pluginEntry.status = 'active';
        activatedPlugins.push(pluginEntry);
      }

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

    const pluginList = Array.from(plugins.values()).reverse();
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

    phase = 'stopped';
    await runHook('afterStop');
    return diagnose();
  }

  function diagnose(): VwfDiagnosticsReport {
    return {
      framework: 'Valdevra Web Framework Pro (VWF)',
      release: '2.0.0-pro',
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
    registerModule,
    registerPlugin,
    registerExtensionPoint,
    contributeExtension,
    getExtensions,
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
