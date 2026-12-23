export type ServiceLifetime = 'singleton' | 'scoped' | 'transient';

export type DIErrorCode =
  | 'CIRCULAR_DEPENDENCY'
  | 'MISSING_SERVICE'
  | 'CAPTIVE_DEPENDENCY'
  | 'DUPLICATE_SERVICE'
  | 'CONTAINER_DISPOSED'
  | 'ASYNC_RESOLUTION_REQUIRED';

export type RegistrationConflictPolicy = 'replace' | 'throw' | 'keep';

export interface InjectionToken<T> {
  readonly id: symbol;
  readonly name: string;
  readonly _phantom?: T;
}

export class ValdevraDIError extends Error {
  readonly code: DIErrorCode;

  constructor(message: string, code: DIErrorCode = 'MISSING_SERVICE') {
    super(message);
    this.name = 'ValdevraDIError';
    this.code = code;
  }
}

export function createToken<T>(name: string): InjectionToken<T> {
  return {
    id: Symbol(name),
    name,
  };
}

export interface ServiceRegisterOptions {
  lifetime?: ServiceLifetime;
  dependencies?: InjectionToken<unknown>[];
  tags?: string[];
  ifRegistered?: RegistrationConflictPolicy;
  multi?: boolean;
}

export interface ServiceDescriptor<T = unknown> {
  token: InjectionToken<T>;
  lifetime: ServiceLifetime;
  dependencies: InjectionToken<unknown>[];
  factory: (...deps: any[]) => T | Promise<T>;
  resolvedCount: number;
  tags: string[];
  isAsync: boolean;
  multi: boolean;
}

export interface ServiceGraphNode {
  name: string;
  lifetime: ServiceLifetime;
  dependencies: string[];
  resolvedCount: number;
  tags?: string[];
  isAsync?: boolean;
  multiCount?: number;
}

export interface CaptiveDependencyIssue {
  parent: string;
  parentLifetime: ServiceLifetime;
  dependency: string;
  dependencyLifetime: ServiceLifetime;
  message: string;
}

export interface ValidateGraphOptions {
  checkCaptiveDependencies?: boolean;
}

export interface CreateContainerOptions {
  strict?: boolean;
  checkCaptiveDependencies?: boolean;
}

export interface ServiceScope {
  resolve<T>(token: InjectionToken<T>): T;
  resolveAsync<T>(token: InjectionToken<T>): Promise<T>;
  tryResolve<T>(token: InjectionToken<T>): T | undefined;
  resolveOptional<T>(token: InjectionToken<T>): T | undefined;
  resolveAll<T>(token: InjectionToken<T>): T[];
  resolveAllAsync<T>(token: InjectionToken<T>): Promise<T[]>;
  isDisposed(): boolean;
  dispose(): Promise<void>;
  clear(): void;
}

async function disposeInstance(instance: unknown): Promise<void> {
  if (typeof instance !== 'object' || instance === null) return;
  const symbolObj = Symbol as unknown as {
    asyncDispose?: symbol;
    dispose?: symbol;
  };
  const asyncDisposeSym = symbolObj.asyncDispose;
  const disposeSym = symbolObj.dispose;
  const candidate = instance as {
    dispose?: unknown;
    [key: symbol]: unknown;
  };
  if (typeof candidate.dispose === 'function') {
    await (candidate.dispose as () => Promise<void> | void).call(instance);
    return;
  }
  if (typeof asyncDisposeSym === 'symbol' && typeof candidate[asyncDisposeSym] === 'function') {
    await (candidate[asyncDisposeSym] as () => Promise<void>).call(instance);
    return;
  }
  if (typeof disposeSym === 'symbol' && typeof candidate[disposeSym] === 'function') {
    (candidate[disposeSym] as () => void).call(instance);
  }
}

function isDisposable(instance: unknown): boolean {
  if (typeof instance !== 'object' || instance === null) return false;
  const symbolObj = Symbol as unknown as { asyncDispose?: symbol; dispose?: symbol };
  const candidate = instance as { dispose?: unknown; [key: symbol]: unknown };
  if (typeof candidate.dispose === 'function') return true;
  if (typeof symbolObj.asyncDispose === 'symbol' && typeof candidate[symbolObj.asyncDispose] === 'function') {
    return true;
  }
  if (typeof symbolObj.dispose === 'symbol' && typeof candidate[symbolObj.dispose] === 'function') {
    return true;
  }
  return false;
}

export interface ServiceContainer {
  register<T>(
    token: InjectionToken<T>,
    factory: (...deps: any[]) => T,
    options?: ServiceRegisterOptions
  ): ServiceContainer;
  registerAsync<T>(
    token: InjectionToken<T>,
    factory: (...deps: any[]) => Promise<T>,
    options?: ServiceRegisterOptions
  ): ServiceContainer;
  registerValue<T>(
    token: InjectionToken<T>,
    value: T,
    options?: { tags?: string[]; ifRegistered?: RegistrationConflictPolicy; multi?: boolean }
  ): ServiceContainer;
  unregister<T>(token: InjectionToken<T>): boolean;
  resolve<T>(token: InjectionToken<T>): T;
  resolveAsync<T>(token: InjectionToken<T>): Promise<T>;
  tryResolve<T>(token: InjectionToken<T>): T | undefined;
  resolveOptional<T>(token: InjectionToken<T>): T | undefined;
  resolveAll<T>(token: InjectionToken<T>): T[];
  resolveAllAsync<T>(token: InjectionToken<T>): Promise<T[]>;
  createScope(): ServiceScope;
  createChildContainer(options?: CreateContainerOptions): ServiceContainer;
  has<T>(token: InjectionToken<T>): boolean;
  hasTag(tag: string): boolean;
  findByTag(tag: string): ServiceGraphNode[];
  detectCaptiveDependencies(): CaptiveDependencyIssue[];
  validateGraph(options?: ValidateGraphOptions): ServiceGraphNode[];
  isDisposed(): boolean;
  dispose(options?: { keepAlive?: boolean }): Promise<void>;
  inspectGraph(): ServiceGraphNode[];
}

interface InternalContainerHooks {
  getDescriptorChain(id: symbol): { owner: InternalContainerHooks; descriptor: ServiceDescriptor<unknown> } | undefined;
  getMultiDescriptors(id: symbol): Array<{ owner: InternalContainerHooks; descriptor: ServiceDescriptor<unknown> }>;
  getAllDescriptors(): Map<symbol, { owner: InternalContainerHooks; descriptor: ServiceDescriptor<unknown>; multiCount: number }>;
  getAllDescriptorEntries(): Map<symbol, ServiceDescriptor<unknown>[]>;
  resolveOwnedSync<T>(
    token: InjectionToken<T>,
    descriptor: ServiceDescriptor<unknown>,
    scopedCache: Map<symbol, unknown>,
    scopedTransientDisposables: unknown[],
    idStack: symbol[],
    nameStack: string[]
  ): T;
  resolveOwnedAsync<T>(
    token: InjectionToken<T>,
    descriptor: ServiceDescriptor<unknown>,
    scopedCache: Map<symbol, unknown>,
    scopedAsyncInFlight: Map<symbol, Promise<unknown>>,
    scopedTransientDisposables: unknown[],
    idStack: symbol[],
    nameStack: string[],
    isScopeStale?: () => boolean
  ): Promise<T>;
  isDisposed(): boolean;
}

function createInternalContainer(
  options: CreateContainerOptions = {},
  parentHooks?: InternalContainerHooks
): ServiceContainer {
  const registry = new Map<symbol, ServiceDescriptor<unknown>>();
  const multiRegistry = new Map<symbol, ServiceDescriptor<unknown>[]>();
  const singletons = new Map<symbol, unknown>();
  let multiSingletons = new WeakMap<ServiceDescriptor<unknown>, unknown>();
  const singletonPromises = new Map<symbol, Promise<unknown>>();
  let multiSingletonPromises = new WeakMap<ServiceDescriptor<unknown>, Promise<unknown>>();
  const rootTransientDisposables: unknown[] = [];
  const strictCaptiveDefault = Boolean(options.strict || options.checkCaptiveDependencies);
  let disposed = false;
  let disposeEpoch = 0;

  function assertActive(action: string): void {
    if (disposed || parentHooks?.isDisposed()) {
      throw new ValdevraDIError(
        `Cannot ${action} because DI container has been disposed.`,
        'CONTAINER_DISPOSED'
      );
    }
  }

  function normalizeTags(tags?: string[]): string[] {
    if (!tags || tags.length === 0) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of tags) {
      const clean = raw.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  }

  function registerInternal<T>(
    token: InjectionToken<T>,
    factory: (...deps: any[]) => T | Promise<T>,
    regOpts: ServiceRegisterOptions & { isAsync: boolean }
  ): ServiceContainer {
    assertActive(`register service "${token.name}"`);
    const policy = regOpts.ifRegistered ?? 'replace';

    if (regOpts.multi) {
      const desc: ServiceDescriptor<unknown> = {
        token,
        lifetime: regOpts.lifetime ?? 'singleton',
        dependencies: regOpts.dependencies ?? [],
        factory,
        resolvedCount: 0,
        tags: normalizeTags(regOpts.tags),
        isAsync: regOpts.isAsync,
        multi: true,
      };
      const existingList = multiRegistry.get(token.id) ?? [];
      existingList.push(desc);
      multiRegistry.set(token.id, existingList);
      registry.set(token.id, desc);
      singletons.delete(token.id);
      singletonPromises.delete(token.id);
      return container;
    }

    if (registry.has(token.id)) {
      if (policy === 'throw') {
        throw new ValdevraDIError(
          `Service "${token.name}" is already registered in container.`,
          'DUPLICATE_SERVICE'
        );
      }
      if (policy === 'keep') {
        return container;
      }
    }

    multiRegistry.delete(token.id);
    registry.set(token.id, {
      token,
      lifetime: regOpts.lifetime ?? 'singleton',
      dependencies: regOpts.dependencies ?? [],
      factory,
      resolvedCount: 0,
      tags: normalizeTags(regOpts.tags),
      isAsync: regOpts.isAsync,
      multi: false,
    });
    singletons.delete(token.id);
    singletonPromises.delete(token.id);
    return container;
  }

  function register<T>(
    token: InjectionToken<T>,
    factory: (...deps: any[]) => T,
    regOpts: ServiceRegisterOptions = {}
  ): ServiceContainer {
    return registerInternal(token, factory, { ...regOpts, isAsync: false });
  }

  function registerAsync<T>(
    token: InjectionToken<T>,
    factory: (...deps: any[]) => Promise<T>,
    regOpts: ServiceRegisterOptions = {}
  ): ServiceContainer {
    return registerInternal(token, factory, { ...regOpts, isAsync: true });
  }

  function registerValue<T>(
    token: InjectionToken<T>,
    value: T,
    regOpts: { tags?: string[]; ifRegistered?: RegistrationConflictPolicy; multi?: boolean } = {}
  ): ServiceContainer {
    assertActive(`register value "${token.name}"`);
    if (regOpts.multi) {
      return registerInternal(token, () => value, {
        lifetime: 'singleton',
        tags: regOpts.tags,
        multi: true,
        isAsync: false,
      });
    }
    const policy = regOpts.ifRegistered ?? 'replace';
    if (registry.has(token.id)) {
      if (policy === 'throw') {
        throw new ValdevraDIError(
          `Service "${token.name}" is already registered in container.`,
          'DUPLICATE_SERVICE'
        );
      }
      if (policy === 'keep') {
        return container;
      }
    }
    multiRegistry.delete(token.id);
    registry.set(token.id, {
      token,
      lifetime: 'singleton',
      dependencies: [],
      factory: () => value,
      resolvedCount: 1,
      tags: normalizeTags(regOpts.tags),
      isAsync: false,
      multi: false,
    });
    singletons.set(token.id, value);
    singletonPromises.delete(token.id);
    return container;
  }

  function unregister<T>(token: InjectionToken<T>): boolean {
    singletons.delete(token.id);
    singletonPromises.delete(token.id);
    multiRegistry.delete(token.id);
    return registry.delete(token.id);
  }

  const multiScopedCacheMap = new WeakMap<Map<symbol, unknown>, WeakMap<ServiceDescriptor<unknown>, unknown>>();
  const multiScopedPromiseMap = new WeakMap<Map<symbol, unknown>, WeakMap<ServiceDescriptor<unknown>, Promise<unknown>>>();

  function getMultiScopedCache(scopedCache: Map<symbol, unknown>) {
    let map = multiScopedCacheMap.get(scopedCache);
    if (!map) {
      map = new WeakMap();
      multiScopedCacheMap.set(scopedCache, map);
    }
    return map;
  }

  function getMultiScopedPromises(scopedCache: Map<symbol, unknown>) {
    let map = multiScopedPromiseMap.get(scopedCache);
    if (!map) {
      map = new WeakMap();
      multiScopedPromiseMap.set(scopedCache, map);
    }
    return map;
  }

  const hooks: InternalContainerHooks = {
    getDescriptorChain(id: symbol) {
      const local = registry.get(id);
      if (local) return { owner: hooks, descriptor: local };
      return parentHooks?.getDescriptorChain(id);
    },
    getMultiDescriptors(id: symbol) {
      const inherited = parentHooks ? parentHooks.getMultiDescriptors(id) : [];
      const localList = multiRegistry.get(id);
      if (localList && localList.length > 0) {
        return [
          ...inherited,
          ...localList.map((descriptor) => ({ owner: hooks, descriptor })),
        ];
      }
      const single = registry.get(id);
      if (single && !single.multi) {
        return [...inherited, { owner: hooks, descriptor: single }];
      }
      return inherited;
    },
    getAllDescriptors() {
      const combined = parentHooks ? parentHooks.getAllDescriptors() : new Map<symbol, { owner: InternalContainerHooks; descriptor: ServiceDescriptor<unknown>; multiCount: number }>();
      for (const [id, descriptor] of registry.entries()) {
        const multiCount = multiRegistry.get(id)?.length ?? 1;
        combined.set(id, { owner: hooks, descriptor, multiCount });
      }
      return combined;
    },
    getAllDescriptorEntries() {
      const combined = parentHooks
        ? parentHooks.getAllDescriptorEntries()
        : new Map<symbol, ServiceDescriptor<unknown>[]>();
      for (const [id, descriptor] of registry.entries()) {
        const localMulti = multiRegistry.get(id);
        if (localMulti && localMulti.length > 0) {
          const existing = combined.get(id);
          const inheritedMulti = existing ? existing.filter((d) => d.multi) : [];
          combined.set(id, [...inheritedMulti, ...localMulti]);
        } else {
          combined.set(id, [descriptor]);
        }
      }
      return combined;
    },
    resolveOwnedSync<T>(
      token: InjectionToken<T>,
      descriptor: ServiceDescriptor<unknown>,
      scopedCache: Map<symbol, unknown>,
      scopedTransientDisposables: unknown[],
      idStack: symbol[],
      nameStack: string[]
    ): T {
      assertActive(`resolve service "${token.name}"`);
      if (descriptor.isAsync) {
        throw new ValdevraDIError(
          `Service "${token.name}" is registered with an async factory; use resolveAsync().`,
          'ASYNC_RESOLUTION_REQUIRED'
        );
      }

      if (descriptor.lifetime === 'singleton') {
        if (descriptor.multi) {
          if (multiSingletons.has(descriptor)) return multiSingletons.get(descriptor) as T;
        } else if (singletons.has(token.id)) {
          return singletons.get(token.id) as T;
        }
      }

      if (descriptor.lifetime === 'scoped') {
        if (descriptor.multi) {
          const ms = getMultiScopedCache(scopedCache);
          if (ms.has(descriptor)) return ms.get(descriptor) as T;
        } else if (scopedCache.has(token.id)) {
          return scopedCache.get(token.id) as T;
        }
      }

      const nextIds = [...idStack, token.id];
      const nextNames = [...nameStack, token.name];
      const resolvedDeps = descriptor.dependencies.map((dep) =>
        resolveSyncByToken(dep, scopedCache, scopedTransientDisposables, nextIds, nextNames)
      );

      const instance = descriptor.factory(...resolvedDeps) as T;
      if (
        typeof instance === 'object' &&
        instance !== null &&
        typeof (instance as { then?: unknown }).then === 'function'
      ) {
        throw new ValdevraDIError(
          `Service "${token.name}" returned a Promise during synchronous resolve(); use resolveAsync().`,
          'ASYNC_RESOLUTION_REQUIRED'
        );
      }
      descriptor.resolvedCount += 1;

      if (descriptor.lifetime === 'singleton') {
        if (descriptor.multi) {
          multiSingletons.set(descriptor, instance);
          if (isDisposable(instance)) rootTransientDisposables.push(instance);
        } else {
          singletons.set(token.id, instance);
        }
      } else if (descriptor.lifetime === 'scoped') {
        if (descriptor.multi) {
          getMultiScopedCache(scopedCache).set(descriptor, instance);
          if (isDisposable(instance)) scopedTransientDisposables.push(instance);
        } else {
          scopedCache.set(token.id, instance);
        }
      } else if (isDisposable(instance)) {
        scopedTransientDisposables.push(instance);
      }

      return instance;
    },
    async resolveOwnedAsync<T>(
      token: InjectionToken<T>,
      descriptor: ServiceDescriptor<unknown>,
      scopedCache: Map<symbol, unknown>,
      scopedAsyncInFlight: Map<symbol, Promise<unknown>>,
      scopedTransientDisposables: unknown[],
      idStack: symbol[],
      nameStack: string[],
      isScopeStale?: () => boolean
    ): Promise<T> {
      assertActive(`resolve service "${token.name}"`);

      if (descriptor.lifetime === 'singleton') {
        if (descriptor.multi) {
          if (multiSingletons.has(descriptor)) return multiSingletons.get(descriptor) as T;
          const pendingMulti = multiSingletonPromises.get(descriptor);
          if (pendingMulti) return (await pendingMulti) as T;
        } else {
          if (singletons.has(token.id)) {
            return singletons.get(token.id) as T;
          }
          const pendingSingleton = singletonPromises.get(token.id);
          if (pendingSingleton) {
            return (await pendingSingleton) as T;
          }
        }
      }

      if (descriptor.lifetime === 'scoped') {
        if (descriptor.multi) {
          const ms = getMultiScopedCache(scopedCache);
          if (ms.has(descriptor)) return ms.get(descriptor) as T;
          const pendingMultiScoped = getMultiScopedPromises(scopedCache).get(descriptor);
          if (pendingMultiScoped) return (await pendingMultiScoped) as T;
        } else {
          if (scopedCache.has(token.id)) {
            return scopedCache.get(token.id) as T;
          }
          const pendingScoped = scopedAsyncInFlight.get(token.id);
          if (pendingScoped) {
            return (await pendingScoped) as T;
          }
        }
      }

      const nextIds = [...idStack, token.id];
      const nextNames = [...nameStack, token.name];
      const startEpoch = disposeEpoch;

      let execPromise: Promise<T> | undefined;
      const deleteInFlight = () => {
        if (descriptor.lifetime === 'singleton') {
          if (descriptor.multi) {
            if (multiSingletonPromises.get(descriptor) === execPromise) {
              multiSingletonPromises.delete(descriptor);
            }
          } else if (singletonPromises.get(token.id) === execPromise) {
            singletonPromises.delete(token.id);
          }
        } else if (descriptor.lifetime === 'scoped') {
          if (descriptor.multi) {
            const mp = getMultiScopedPromises(scopedCache);
            if (mp.get(descriptor) === execPromise) mp.delete(descriptor);
          } else if (scopedAsyncInFlight.get(token.id) === execPromise) {
            scopedAsyncInFlight.delete(token.id);
          }
        }
      };
      execPromise = (async () => {
        const resolvedDeps = await Promise.all(
          descriptor.dependencies.map((dep) =>
            resolveAsyncByToken(
              dep,
              scopedCache,
              scopedAsyncInFlight,
              scopedTransientDisposables,
              nextIds,
              nextNames,
              isScopeStale
            )
          )
        );
        const instance = (await descriptor.factory(...resolvedDeps)) as T;
        const isStillRegistered = descriptor.multi
          ? (multiRegistry.get(token.id)?.includes(descriptor) ?? false)
          : registry.get(token.id) === descriptor;
        if (
          disposed ||
          disposeEpoch !== startEpoch ||
          parentHooks?.isDisposed() ||
          (descriptor.lifetime !== 'singleton' && isScopeStale?.())
        ) {
          deleteInFlight();
          try {
            await disposeInstance(instance);
          } catch {
            // Preserve CONTAINER_DISPOSED as the primary rejection reason.
          }
          throw new ValdevraDIError(
            `Cannot finish resolving service "${token.name}" because DI container has been disposed.`,
            'CONTAINER_DISPOSED'
          );
        }
        descriptor.resolvedCount += 1;
        deleteInFlight();

        if (descriptor.lifetime === 'singleton') {
          if (isStillRegistered) {
            if (descriptor.multi) {
              multiSingletons.set(descriptor, instance);
              if (isDisposable(instance)) rootTransientDisposables.push(instance);
            } else {
              singletons.set(token.id, instance);
            }
          }
        } else if (descriptor.lifetime === 'scoped') {
          if (descriptor.multi) {
            getMultiScopedCache(scopedCache).set(descriptor, instance);
            if (isDisposable(instance)) scopedTransientDisposables.push(instance);
          } else {
            scopedCache.set(token.id, instance);
          }
        } else if (isDisposable(instance)) {
          scopedTransientDisposables.push(instance);
        }
        return instance;
      })().catch((err) => {
        deleteInFlight();
        throw err;
      });

      if (descriptor.lifetime === 'singleton') {
        if (descriptor.multi) multiSingletonPromises.set(descriptor, execPromise);
        else singletonPromises.set(token.id, execPromise);
      } else if (descriptor.lifetime === 'scoped') {
        if (descriptor.multi) getMultiScopedPromises(scopedCache).set(descriptor, execPromise);
        else scopedAsyncInFlight.set(token.id, execPromise);
      }

      return execPromise;
    },
    isDisposed: () => disposed || Boolean(parentHooks?.isDisposed()),
  };

  function resolveSyncByToken<T>(
    token: InjectionToken<T>,
    scopedCache: Map<symbol, unknown>,
    scopedTransientDisposables: unknown[],
    idStack: symbol[],
    nameStack: string[]
  ): T {
    assertActive(`resolve service "${token.name}"`);
    if (idStack.includes(token.id)) {
      throw new ValdevraDIError(
        `Circular dependency detected: ${[...nameStack, token.name].join(' -> ')}`,
        'CIRCULAR_DEPENDENCY'
      );
    }

    const found = hooks.getDescriptorChain(token.id);
    if (!found) {
      throw new ValdevraDIError(
        `Service "${token.name}" is not registered in container.`,
        'MISSING_SERVICE'
      );
    }

    return found.owner.resolveOwnedSync(
      token,
      found.descriptor,
      scopedCache,
      scopedTransientDisposables,
      idStack,
      nameStack
    );
  }

  async function resolveAsyncByToken<T>(
    token: InjectionToken<T>,
    scopedCache: Map<symbol, unknown>,
    scopedAsyncInFlight: Map<symbol, Promise<unknown>>,
    scopedTransientDisposables: unknown[],
    idStack: symbol[],
    nameStack: string[],
    isScopeStale?: () => boolean
  ): Promise<T> {
    assertActive(`resolve service "${token.name}"`);
    if (idStack.includes(token.id)) {
      throw new ValdevraDIError(
        `Circular dependency detected: ${[...nameStack, token.name].join(' -> ')}`,
        'CIRCULAR_DEPENDENCY'
      );
    }

    const found = hooks.getDescriptorChain(token.id);
    if (!found) {
      throw new ValdevraDIError(
        `Service "${token.name}" is not registered in container.`,
        'MISSING_SERVICE'
      );
    }

    return found.owner.resolveOwnedAsync(
      token,
      found.descriptor,
      scopedCache,
      scopedAsyncInFlight,
      scopedTransientDisposables,
      idStack,
      nameStack,
      isScopeStale
    );
  }

  function resolve<T>(token: InjectionToken<T>): T {
    return resolveSyncByToken(token, new Map(), rootTransientDisposables, [], []);
  }

  async function resolveAsync<T>(token: InjectionToken<T>): Promise<T> {
    return resolveAsyncByToken(token, new Map(), new Map(), rootTransientDisposables, [], []);
  }

  function tryResolve<T>(token: InjectionToken<T>): T | undefined {
    assertActive(`tryResolve service "${token.name}"`);
    if (!has(token)) return undefined;
    return resolve(token);
  }

  function resolveOptional<T>(token: InjectionToken<T>): T | undefined {
    return tryResolve(token);
  }

  function resolveAllWithScope<T>(
    token: InjectionToken<T>,
    scopedCache: Map<symbol, unknown>,
    scopedTransientDisposables: unknown[]
  ): T[] {
    assertActive(`resolveAll "${token.name}"`);
    const descriptors = hooks.getMultiDescriptors(token.id);
    return descriptors.map(({ owner, descriptor }) =>
      owner.resolveOwnedSync(token, descriptor, scopedCache, scopedTransientDisposables, [], [])
    );
  }

  async function resolveAllAsyncWithScope<T>(
    token: InjectionToken<T>,
    scopedCache: Map<symbol, unknown>,
    scopedAsyncInFlight: Map<symbol, Promise<unknown>>,
    scopedTransientDisposables: unknown[],
    isScopeStale?: () => boolean
  ): Promise<T[]> {
    assertActive(`resolveAllAsync "${token.name}"`);
    const descriptors = hooks.getMultiDescriptors(token.id);
    return Promise.all(
      descriptors.map(({ owner, descriptor }) =>
        owner.resolveOwnedAsync(
          token,
          descriptor,
          scopedCache,
          scopedAsyncInFlight,
          scopedTransientDisposables,
          [],
          [],
          isScopeStale
        )
      )
    );
  }

  function resolveAll<T>(token: InjectionToken<T>): T[] {
    return resolveAllWithScope(token, new Map(), rootTransientDisposables);
  }

  function resolveAllAsync<T>(token: InjectionToken<T>): Promise<T[]> {
    return resolveAllAsyncWithScope(token, new Map(), new Map(), rootTransientDisposables);
  }

  function createScope(): ServiceScope {
    assertActive('create scope');
    let scopedInstances = new Map<symbol, unknown>();
    let scopedAsyncInFlight = new Map<symbol, Promise<unknown>>();
    let scopedTransientDisposables: unknown[] = [];
    let scopeDisposed = false;
    let scopeEpoch = 0;

    function assertScopeActive(action: string): void {
      if (scopeDisposed || disposed || parentHooks?.isDisposed()) {
        throw new ValdevraDIError(
          `Cannot ${action} because DI scope or container has been disposed.`,
          'CONTAINER_DISPOSED'
        );
      }
    }

    return {
      resolve: <T>(token: InjectionToken<T>) => {
        assertScopeActive(`resolve "${token.name}"`);
        return resolveSyncByToken(token, scopedInstances, scopedTransientDisposables, [], []);
      },
      resolveAsync: <T>(token: InjectionToken<T>) => {
        assertScopeActive(`resolveAsync "${token.name}"`);
        const startScopeEpoch = scopeEpoch;
        return resolveAsyncByToken(
          token,
          scopedInstances,
          scopedAsyncInFlight,
          scopedTransientDisposables,
          [],
          [],
          () => scopeDisposed || scopeEpoch !== startScopeEpoch
        );
      },
      tryResolve: <T>(token: InjectionToken<T>) => {
        assertScopeActive(`tryResolve "${token.name}"`);
        return has(token)
          ? resolveSyncByToken(token, scopedInstances, scopedTransientDisposables, [], [])
          : undefined;
      },
      resolveOptional: <T>(token: InjectionToken<T>) => {
        assertScopeActive(`resolveOptional "${token.name}"`);
        return has(token)
          ? resolveSyncByToken(token, scopedInstances, scopedTransientDisposables, [], [])
          : undefined;
      },
      resolveAll: <T>(token: InjectionToken<T>) => {
        assertScopeActive(`resolveAll "${token.name}"`);
        return resolveAllWithScope(token, scopedInstances, scopedTransientDisposables);
      },
      resolveAllAsync: <T>(token: InjectionToken<T>) => {
        assertScopeActive(`resolveAllAsync "${token.name}"`);
        const startScopeEpoch = scopeEpoch;
        return resolveAllAsyncWithScope(
          token,
          scopedInstances,
          scopedAsyncInFlight,
          scopedTransientDisposables,
          () => scopeDisposed || scopeEpoch !== startScopeEpoch
        );
      },
      isDisposed: () => scopeDisposed || disposed || Boolean(parentHooks?.isDisposed()),
      async dispose() {
        if (scopeDisposed) return;
        scopeDisposed = true;
        const scopedEntries = Array.from(scopedInstances.values()).reverse();
        const transientEntries = scopedTransientDisposables.slice().reverse();
        scopedInstances.clear();
        scopedAsyncInFlight.clear();
        scopedTransientDisposables.length = 0;

        const errors: unknown[] = [];
        for (const instance of transientEntries) {
          try {
            await disposeInstance(instance);
          } catch (err) {
            errors.push(err);
          }
        }
        for (const instance of scopedEntries) {
          try {
            await disposeInstance(instance);
          } catch (err) {
            errors.push(err);
          }
        }
        if (errors.length === 1) throw errors[0];
        if (errors.length > 1) {
          throw new AggregateError(errors, 'One or more scoped DI service disposers failed.');
        }
      },
      clear: () => {
        scopeEpoch += 1;
        scopedInstances = new Map();
        scopedAsyncInFlight = new Map();
        scopedTransientDisposables = [];
      },
    };
  }

  function createChildContainer(childOptions: CreateContainerOptions = {}): ServiceContainer {
    assertActive('create child container');
    return createInternalContainer(
      {
        strict: childOptions.strict ?? strictCaptiveDefault,
        checkCaptiveDependencies:
          childOptions.checkCaptiveDependencies ?? options.checkCaptiveDependencies,
      },
      hooks
    );
  }

  function has<T>(token: InjectionToken<T>): boolean {
    return hooks.getDescriptorChain(token.id) !== undefined;
  }

  function hasTag(tag: string): boolean {
    const clean = tag.trim();
    if (!clean) return false;
    for (const { descriptor } of hooks.getAllDescriptors().values()) {
      if (descriptor.tags.includes(clean)) return true;
    }
    return false;
  }

  function findByTag(tag: string): ServiceGraphNode[] {
    const clean = tag.trim();
    if (!clean) return [];
    const results: ServiceGraphNode[] = [];
    for (const { descriptor, multiCount } of hooks.getAllDescriptors().values()) {
      if (descriptor.tags.includes(clean)) {
        results.push({
          name: descriptor.token.name,
          lifetime: descriptor.lifetime,
          dependencies: descriptor.dependencies.map((dep) => dep.name),
          resolvedCount: descriptor.resolvedCount,
          tags: [...descriptor.tags],
          isAsync: descriptor.isAsync,
          multiCount,
        });
      }
    }
    return results;
  }

  function detectCaptiveDependencies(): CaptiveDependencyIssue[] {
    const allEntries = hooks.getAllDescriptorEntries();
    const issues: CaptiveDependencyIssue[] = [];
    for (const descriptors of allEntries.values()) {
      for (const descriptor of descriptors) {
        if (descriptor.lifetime !== 'singleton') continue;
        for (const dep of descriptor.dependencies) {
          const depDescriptors = allEntries.get(dep.id);
          if (!depDescriptors) continue;
          for (const depDescriptor of depDescriptors) {
            if (depDescriptor.lifetime === 'scoped' || depDescriptor.lifetime === 'transient') {
              issues.push({
                parent: descriptor.token.name,
                parentLifetime: descriptor.lifetime,
                dependency: dep.name,
                dependencyLifetime: depDescriptor.lifetime,
                message: `Captive dependency detected: singleton "${descriptor.token.name}" depends on ${depDescriptor.lifetime} service "${dep.name}".`,
              });
            }
          }
        }
      }
    }
    return issues;
  }

  function validateGraph(validateOpts: ValidateGraphOptions = {}): ServiceGraphNode[] {
    const allEntries = hooks.getAllDescriptorEntries();
    const visited = new Set<symbol>();
    const visiting = new Set<symbol>();

    function visit(id: symbol, chain: string[]) {
      if (visited.has(id)) return;
      const descriptors = allEntries.get(id);
      if (!descriptors || descriptors.length === 0) return;
      const tokenName = descriptors[0].token.name;
      if (visiting.has(id)) {
        throw new ValdevraDIError(
          `Circular dependency detected: ${[...chain, tokenName].join(' -> ')}`,
          'CIRCULAR_DEPENDENCY'
        );
      }
      visiting.add(id);
      for (const descriptor of descriptors) {
        for (const dep of descriptor.dependencies) {
          if (!allEntries.has(dep.id)) {
            throw new ValdevraDIError(
              `Service "${descriptor.token.name}" depends on unregistered service "${dep.name}".`,
              'MISSING_SERVICE'
            );
          }
          if (visiting.has(dep.id)) {
            throw new ValdevraDIError(
              `Circular dependency detected: ${[...chain, descriptor.token.name, dep.name].join(' -> ')}`,
              'CIRCULAR_DEPENDENCY'
            );
          }
          visit(dep.id, [...chain, descriptor.token.name]);
        }
      }
      visiting.delete(id);
      visited.add(id);
    }

    for (const id of allEntries.keys()) {
      visit(id, []);
    }

    const checkCaptive = validateOpts.checkCaptiveDependencies ?? strictCaptiveDefault;
    if (checkCaptive) {
      const captiveIssues = detectCaptiveDependencies();
      if (captiveIssues.length > 0) {
        throw new ValdevraDIError(captiveIssues[0].message, 'CAPTIVE_DEPENDENCY');
      }
    }

    return inspectGraph();
  }

  async function dispose(disposeOpts: { keepAlive?: boolean } = {}): Promise<void> {
    if (disposed) return;
    disposeEpoch += 1;
    if (!disposeOpts.keepAlive) {
      disposed = true;
    }
    const singletonEntries = Array.from(singletons.values()).reverse();
    const transientEntries = rootTransientDisposables.slice().reverse();
    singletons.clear();
    multiSingletons = new WeakMap();
    singletonPromises.clear();
    multiSingletonPromises = new WeakMap();
    rootTransientDisposables.length = 0;

    const errors: unknown[] = [];
    for (const instance of transientEntries) {
      try {
        await disposeInstance(instance);
      } catch (err) {
        errors.push(err);
      }
    }
    for (const instance of singletonEntries) {
      try {
        await disposeInstance(instance);
      } catch (err) {
        errors.push(err);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(errors, 'One or more DI service disposers failed.');
    }
  }

  function inspectGraph(): ServiceGraphNode[] {
    return Array.from(hooks.getAllDescriptors().values()).map(({ descriptor, multiCount }) => ({
      name: descriptor.token.name,
      lifetime: descriptor.lifetime,
      dependencies: descriptor.dependencies.map((dep) => dep.name),
      resolvedCount: descriptor.resolvedCount,
      tags: [...descriptor.tags],
      isAsync: descriptor.isAsync,
      multiCount,
    }));
  }

  const container: ServiceContainer = {
    register,
    registerAsync,
    registerValue,
    unregister,
    resolve,
    resolveAsync,
    tryResolve,
    resolveOptional,
    resolveAll,
    resolveAllAsync,
    createScope,
    createChildContainer,
    has,
    hasTag,
    findByTag,
    detectCaptiveDependencies,
    validateGraph,
    isDisposed: () => disposed || Boolean(parentHooks?.isDisposed()),
    dispose,
    inspectGraph,
  };

  return container;
}

export function createContainer(options: CreateContainerOptions = {}): ServiceContainer {
  return createInternalContainer(options);
}
