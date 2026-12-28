import { formatErrorMessage, own as hasOwn, toSafeString } from './runtimeInternals.ts';

export class ValdevraSignalError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ValdevraSignalError';
    this.code = code;
  }
}

export interface SignalOptions<T> {
  name?: string;
  equals?: (prev: T, next: T) => boolean;
}

export interface ComputedOptions<T> extends SignalOptions<T> {
  lazy?: boolean;
}

export interface WritableComputedOptions<T> {
  get: () => T;
  set: (value: T) => void;
}

export interface SignalSnapshot {
  id: string;
  name: string;
  value: unknown;
  subscribers: number;
  updates: number;
  kind: 'signal' | 'computed';
}

export interface Signal<T> {
  readonly id: string;
  readonly name: string;
  get(): T;
  set(nextValue: T | ((prev: T) => T)): void;
  peek(): T;
  subscribe(listener: (value: T) => void): () => void;
  dispose(): void;
}

export interface ComputedSignal<T> {
  readonly id: string;
  readonly name: string;
  get(): T;
  peek(): T;
  subscribe(listener: (value: T) => void): () => void;
  dispose(): void;
}

export interface WritableComputedSignal<T> extends Signal<T> {}

// ---------------------------------------------------------------------------
// Two-Phase Push-Pull Topological DAG Engine
// ---------------------------------------------------------------------------

const STATE_CLEAN = 0;
const STATE_CHECK = 1;
const STATE_DIRTY = 2;
type ComputationState = typeof STATE_CLEAN | typeof STATE_CHECK | typeof STATE_DIRTY;

interface SourceNode {
  version: number;
  addObserver(obs: ObserverNode): void;
  removeObserver(obs: ObserverNode): void;
  updateIfNecessary(): void;
}

interface DependencyRecord {
  source: SourceNode;
  version: number;
}

interface ObserverNode {
  readonly kind: 'computed' | 'effect';
  state: ComputationState;
  disposed: boolean;
  dependencies: DependencyRecord[];
  observers?: Set<ObserverNode>;
  notify(newState: ComputationState): void;
  flush(): void;
}

interface EffectNode extends ObserverNode {
  readonly kind: 'effect';
  paused: boolean;
  dirtyWhilePaused: boolean;
  scheduler?: (job: () => void) => void;
  execute(force?: boolean): void;
  stop(): void;
}

let currentObserver: ObserverNode | null = null;
let batchDepth = 0;
let flushing = false;
const MAX_FLUSH_ITERATIONS = 10_000;

const pendingWatchers = new Set<ObserverNode>();
const pendingEffects = new Set<EffectNode>();
const pendingDirectCallbacks = new Map<unknown, () => void>();

let idCounter = 0;

interface InternalTrackedEntry {
  id: string;
  name: string;
  kind: 'signal' | 'computed';
  getValue: () => unknown;
  getSubscriberCount: () => number;
  getUpdates: () => number;
}

const registry = new Map<string, InternalTrackedEntry>();

export interface ReactiveTraceEvent {
  type: 'signal:set' | 'computed:recompute' | 'effect:run';
  name: string;
  timestamp: number;
}

const traceListeners = new Set<(event: ReactiveTraceEvent) => void>();

export function onReactiveTrace(listener: (event: ReactiveTraceEvent) => void): () => void {
  traceListeners.add(listener);
  return () => {
    traceListeners.delete(listener);
  };
}

function emitTrace(type: ReactiveTraceEvent['type'], name: string): void {
  if (traceListeners.size === 0) return;
  const ev: ReactiveTraceEvent = { type, name, timestamp: Date.now() };
  for (const listener of Array.from(traceListeners)) {
    listener(ev);
  }
}

export function nextTick(fn?: () => void): Promise<void> {
  return Promise.resolve().then(() => {
    if (fn) fn();
  });
}

// ---------------------------------------------------------------------------
// Effect Scopes
// ---------------------------------------------------------------------------

export interface EffectScope {
  readonly active: boolean;
  readonly paused: boolean;
  run<T>(fn: () => T): T | undefined;
  pause(): void;
  resume(): void;
  stop(): void;
  dispose(): void;
}

interface InternalEffectScope extends EffectScope {
  detached: boolean;
  parent: InternalEffectScope | null;
  children: Set<InternalEffectScope>;
  cleanups: Array<() => void>;
  effects: Set<EffectNode>;
}

let activeScope: InternalEffectScope | null = null;

export function getCurrentScope(): EffectScope | undefined {
  return activeScope ?? undefined;
}

export function onScopeDispose(fn: () => void): void {
  if (activeScope && activeScope.active) {
    activeScope.cleanups.push(fn);
  }
}

function registerScopeCleanup(fn: () => void): void {
  if (activeScope && activeScope.active) {
    activeScope.cleanups.push(fn);
  }
}

export function effectScope(detached = false): EffectScope {
  let isActive = true;
  let isPaused = false;

  const scope: InternalEffectScope = {
    get active() {
      return isActive;
    },
    get paused() {
      return isPaused;
    },
    detached,
    parent: !detached ? activeScope : null,
    children: new Set(),
    cleanups: [],
    effects: new Set(),
    run<T>(fn: () => T): T | undefined {
      if (!isActive) return undefined;
      const prev = activeScope;
      activeScope = scope;
      try {
        return fn();
      } finally {
        activeScope = prev;
      }
    },
    pause(): void {
      if (!isActive || isPaused) return;
      isPaused = true;
      for (const eff of scope.effects) {
        eff.paused = true;
      }
      for (const child of scope.children) {
        child.pause();
      }
    },
    resume(): void {
      if (!isActive || !isPaused) return;
      isPaused = false;
      batch(() => {
        for (const eff of scope.effects) {
          eff.paused = false;
          if (eff.dirtyWhilePaused) {
            eff.dirtyWhilePaused = false;
            pendingEffects.add(eff);
          }
        }
        for (const child of scope.children) {
          child.resume();
        }
      });
    },
    stop(): void {
      if (!isActive) return;
      isActive = false;

      if (scope.parent) {
        scope.parent.children.delete(scope);
      }

      let firstError: unknown;
      let hasError = false;

      for (const child of Array.from(scope.children)) {
        try {
          child.stop();
        } catch (err) {
          if (!hasError) {
            firstError = err;
            hasError = true;
          }
        }
      }
      scope.children.clear();

      for (let i = scope.cleanups.length - 1; i >= 0; i--) {
        try {
          scope.cleanups[i]();
        } catch (err) {
          if (!hasError) {
            firstError = err;
            hasError = true;
          }
        }
      }
      scope.cleanups.length = 0;
      scope.effects.clear();

      if (hasError) {
        throw firstError;
      }
    },
    dispose(): void {
      scope.stop();
    },
  };

  if (!detached && activeScope && activeScope.active) {
    activeScope.children.add(scope);
  }

  return scope;
}

// ---------------------------------------------------------------------------
// Dependency Helpers & Scheduler
// ---------------------------------------------------------------------------

function cleanupDependencies(node: ObserverNode): void {
  for (let i = 0; i < node.dependencies.length; i++) {
    node.dependencies[i].source.removeObserver(node);
  }
  node.dependencies.length = 0;
}

function trackSource(source: SourceNode): void {
  if (!currentObserver || currentObserver.disposed) return;
  const deps = currentObserver.dependencies;
  // Deduplicate within the same execution pass to keep dependency list tight
  for (let i = deps.length - 1; i >= 0; i--) {
    if (deps[i].source === source) {
      deps[i].version = source.version;
      return;
    }
  }
  source.addObserver(currentObserver);
  deps.push({ source, version: source.version });
}

function propagateMark(observers: Set<ObserverNode>, nextState: ComputationState): void {
  for (const obs of Array.from(observers)) {
    if (obs.disposed) continue;
    if (obs.kind === 'effect') {
      if (obs.state < STATE_DIRTY) {
        obs.state = STATE_DIRTY;
      }
      pendingEffects.add(obs as EffectNode);
    } else {
      const prevState = obs.state;
      if (prevState < nextState) {
        obs.state = nextState;
      }
      // Enqueue watchers (e.g. computed().subscribe) once on transition from CLEAN
      pendingWatchers.add(obs);
      if (prevState === STATE_CLEAN && obs.observers && obs.observers.size > 0) {
        propagateMark(obs.observers, STATE_CHECK);
      }
    }
  }
}

function hasAnySourceChanged(node: ObserverNode): boolean {
  for (let i = 0; i < node.dependencies.length; i++) {
    const dep = node.dependencies[i];
    dep.source.updateIfNecessary();
    if (dep.source.version !== dep.version) {
      return true;
    }
  }
  return false;
}

function flushPending(): void {
  if (batchDepth > 0 || flushing) return;
  flushing = true;
  let iterations = 0;

  try {
    while (
      pendingDirectCallbacks.size > 0 ||
      pendingWatchers.size > 0 ||
      pendingEffects.size > 0
    ) {
      iterations += 1;
      if (iterations > MAX_FLUSH_ITERATIONS) {
        pendingDirectCallbacks.clear();
        pendingWatchers.clear();
        pendingEffects.clear();
        throw new ValdevraSignalError(
          'INFINITE_EFFECT_LOOP',
          `Reactive flush exceeded maximum cycle count (${MAX_FLUSH_ITERATIONS}). Check for cyclic signal updates inside an effect.`
        );
      }

      if (pendingDirectCallbacks.size > 0) {
        const directBatch = Array.from(pendingDirectCallbacks.values());
        pendingDirectCallbacks.clear();
        for (let i = 0; i < directBatch.length; i++) {
          directBatch[i]();
        }
      }

      if (pendingWatchers.size > 0) {
        const watcherBatch = Array.from(pendingWatchers);
        pendingWatchers.clear();
        for (let i = 0; i < watcherBatch.length; i++) {
          watcherBatch[i].flush();
        }
      }

      if (pendingEffects.size > 0) {
        const effectBatch = Array.from(pendingEffects);
        pendingEffects.clear();
        for (let i = 0; i < effectBatch.length; i++) {
          const eff = effectBatch[i];
          if (eff.disposed) continue;
          if (eff.scheduler) {
            eff.scheduler(() => {
              if (!eff.disposed) {
                eff.execute(false);
              }
            });
          } else {
            eff.execute(false);
          }
        }
      }
    }
  } finally {
    flushing = false;
  }
}

export function untrack<T>(fn: () => T): T {
  const prev = currentObserver;
  currentObserver = null;
  try {
    return fn();
  } finally {
    currentObserver = prev;
  }
}

export function batch<T>(fn: () => T): T {
  batchDepth += 1;
  try {
    return fn();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0) {
      flushPending();
    }
  }
}

// ---------------------------------------------------------------------------
// Core Primitives: signal, computed, writableComputed, effect, createSelector
// ---------------------------------------------------------------------------

export function signal<T>(initialValue: T, options: SignalOptions<T> = {}): Signal<T> {
  const id = `sig_${++idCounter}`;
  const name = options.name ?? id;
  const equals = options.equals ?? Object.is;

  let value = initialValue;
  let updates = 0;
  let disposed = false;
  const observers = new Set<ObserverNode>();
  const directListeners = new Set<(val: T) => void>();

  const sourceNode: SourceNode = {
    version: 0,
    addObserver(obs: ObserverNode) {
      if (!disposed) observers.add(obs);
    },
    removeObserver(obs: ObserverNode) {
      observers.delete(obs);
    },
    updateIfNecessary() {
      // Base signal is always authoritative
    },
  };

  const sig: Signal<T> = {
    id,
    name,
    get(): T {
      trackSource(sourceNode);
      return value;
    },
    peek(): T {
      return value;
    },
    set(next: T | ((prev: T) => T)): void {
      if (disposed) return;
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
      if (equals(value, resolved)) return;
      value = resolved;
      sourceNode.version += 1;
      updates += 1;
      emitTrace('signal:set', name);

      if (directListeners.size > 0) {
        const snapshotVal = value;
        for (const listener of Array.from(directListeners)) {
          if (batchDepth > 0) {
            pendingDirectCallbacks.set(listener, () => {
              if (!disposed && directListeners.has(listener)) listener(value);
            });
          } else {
            listener(snapshotVal);
          }
        }
      }

      if (observers.size > 0) {
        propagateMark(observers, STATE_DIRTY);
      }
      flushPending();
    },
    subscribe(listener: (val: T) => void): () => void {
      if (disposed) {
        listener(value);
        return () => {};
      }
      directListeners.add(listener);
      listener(value);
      return () => {
        directListeners.delete(listener);
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      observers.clear();
      directListeners.clear();
      registry.delete(id);
    },
  };

  registry.set(id, {
    id,
    name,
    kind: 'signal',
    getValue: () => value,
    getSubscriberCount: () => observers.size + directListeners.size,
    getUpdates: () => updates,
  });

  return sig;
}

export function computed<T>(fn: () => T, options?: ComputedOptions<T>): ComputedSignal<T>;
export function computed<T>(
  accessor: WritableComputedOptions<T>,
  options?: ComputedOptions<T>
): WritableComputedSignal<T>;
export function computed<T>(
  fnOrAccessor: (() => T) | WritableComputedOptions<T>,
  options: ComputedOptions<T> = {}
): ComputedSignal<T> | WritableComputedSignal<T> {
  const fn = typeof fnOrAccessor === 'function' ? fnOrAccessor : fnOrAccessor.get;
  const setter = typeof fnOrAccessor === 'function' ? undefined : fnOrAccessor.set;

  const id = `cmp_${++idCounter}`;
  const name = options.name ?? id;
  const equals = options.equals ?? Object.is;
  const isLazy = options.lazy ?? false;

  let cachedValue: T = undefined as T;
  let initialized = false;
  let computing = false;
  let updates = 0;

  const downstreamObservers = new Set<ObserverNode>();
  const directListeners = new Set<(val: T) => void>();

  const sourceNode: SourceNode = {
    version: 0,
    addObserver(obs: ObserverNode) {
      if (!node.disposed) downstreamObservers.add(obs);
    },
    removeObserver(obs: ObserverNode) {
      downstreamObservers.delete(obs);
    },
    updateIfNecessary() {
      node.update();
    },
  };

  const node: ObserverNode & { update(): void } = {
    kind: 'computed',
    state: STATE_DIRTY,
    disposed: false,
    dependencies: [],
    observers: downstreamObservers,
    notify(nextState: ComputationState) {
      if (node.disposed) return;
      if (node.state < nextState) {
        node.state = nextState;
      }
      if (directListeners.size > 0) {
        pendingWatchers.add(node);
      }
    },
    flush() {
      if (node.disposed || directListeners.size === 0) return;
      node.update();
    },
    update() {
      if (node.disposed) return;
      if (computing) {
        throw new ValdevraSignalError(
          'CIRCULAR_DEPENDENCY',
          `Valdevra Signal Error: Circular dependency detected in "${name}".`
        );
      }
      if (node.state === STATE_CLEAN) return;

      if (node.state === STATE_CHECK) {
        if (!hasAnySourceChanged(node)) {
          node.state = STATE_CLEAN;
          return;
        }
        node.state = STATE_DIRTY;
      }

      computing = true;
      cleanupDependencies(node);
      const prevObserver = currentObserver;
      currentObserver = node;
      let nextVal: T;
      try {
        nextVal = fn();
      } finally {
        currentObserver = prevObserver;
        computing = false;
      }

      node.state = STATE_CLEAN;
      if (!initialized || !equals(cachedValue, nextVal)) {
        const hadPrev = initialized;
        cachedValue = nextVal;
        initialized = true;
        if (hadPrev) {
          sourceNode.version += 1;
          updates += 1;
          emitTrace('computed:recompute', name);
          if (directListeners.size > 0) {
            const valCopy = cachedValue;
            for (const listener of Array.from(directListeners)) {
              listener(valCopy);
            }
          }
        }
      }
    },
  };

  if (!isLazy) {
    node.update();
  }

  registry.set(id, {
    id,
    name,
    kind: 'computed',
    getValue: () => {
      if (!node.disposed && node.state !== STATE_CLEAN) {
        try {
          untrack(() => node.update());
        } catch {
          return cachedValue;
        }
      }
      return cachedValue;
    },
    getSubscriberCount: () => downstreamObservers.size + directListeners.size,
    getUpdates: () => updates,
  });

  function dispose(): void {
    if (node.disposed) return;
    node.disposed = true;
    cleanupDependencies(node);
    downstreamObservers.clear();
    directListeners.clear();
    registry.delete(id);
  }

  registerScopeCleanup(dispose);

  const baseApi: ComputedSignal<T> = {
    id,
    name,
    get(): T {
      node.update();
      trackSource(sourceNode);
      return cachedValue;
    },
    peek(): T {
      if (!node.disposed && node.state !== STATE_CLEAN) {
        untrack(() => node.update());
      }
      return cachedValue;
    },
    subscribe(listener: (val: T) => void): () => void {
      if (node.disposed) {
        listener(cachedValue);
        return () => {};
      }
      if (!initialized || node.state !== STATE_CLEAN) {
        untrack(() => node.update());
      }
      directListeners.add(listener);
      listener(cachedValue);
      return () => {
        directListeners.delete(listener);
      };
    },
    dispose,
  };

  if (setter) {
    const writable: WritableComputedSignal<T> = {
      ...baseApi,
      set(nextValue: T | ((prev: T) => T)): void {
        if (node.disposed) return;
        const resolved =
          typeof nextValue === 'function'
            ? (nextValue as (prev: T) => T)(baseApi.peek())
            : nextValue;
        batch(() => {
          setter(resolved);
        });
      },
    };
    return writable;
  }

  return baseApi;
}

export function writableComputed<T>(
  accessor: WritableComputedOptions<T>,
  options: ComputedOptions<T> = {}
): WritableComputedSignal<T> {
  return computed(accessor, options);
}

export interface EffectOptions {
  name?: string;
  scheduler?: (job: () => void) => void;
}

export function effect(
  fn: () => void | (() => void),
  options: EffectOptions = {}
): () => void {
  const effectName = options.name ?? 'effect';
  let cleanupFn: void | (() => void);
  let initialized = false;
  let running = false;

  const ownerScope = activeScope && activeScope.active ? activeScope : null;

  const node: EffectNode = {
    kind: 'effect',
    state: STATE_DIRTY,
    disposed: false,
    paused: ownerScope?.paused ?? false,
    dirtyWhilePaused: false,
    scheduler: options.scheduler,
    dependencies: [],
    notify(newState: ComputationState) {
      if (node.disposed) return;
      if (node.state < newState) node.state = newState;
      pendingEffects.add(node);
    },
    flush() {
      node.execute(false);
    },
    execute(force = false) {
      if (node.disposed || running) return;
      if (node.paused) {
        node.dirtyWhilePaused = true;
        return;
      }

      // Even when marked STATE_DIRTY directly, verify whether upstream actually changed
      if (!force && initialized && !hasAnySourceChanged(node)) {
        node.state = STATE_CLEAN;
        return;
      }

      running = true;
      batchDepth += 1;
      try {
        if (typeof cleanupFn === 'function') {
          cleanupFn();
          cleanupFn = undefined;
        }
        cleanupDependencies(node);
        node.state = STATE_CLEAN;
        const prev = currentObserver;
        currentObserver = node;
        try {
          cleanupFn = fn();
          initialized = true;
          emitTrace('effect:run', effectName);
        } finally {
          currentObserver = prev;
        }
      } finally {
        running = false;
        batchDepth -= 1;
        if (batchDepth === 0) {
          flushPending();
        }
      }
    },
    stop() {
      if (node.disposed) return;
      node.disposed = true;
      pendingEffects.delete(node);
      cleanupDependencies(node);
      try {
        if (typeof cleanupFn === 'function') {
          const fnToRun = cleanupFn;
          cleanupFn = undefined;
          fnToRun();
        }
      } finally {
        if (ownerScope) {
          ownerScope.effects.delete(node);
        }
      }
    },
  };

  if (ownerScope) {
    ownerScope.effects.add(node);
    ownerScope.cleanups.push(() => node.stop());
  }

  if (node.paused) {
    node.dirtyWhilePaused = true;
  } else {
    try {
      node.execute(true);
    } catch (err) {
      node.stop();
      throw err;
    }
  }

  return () => node.stop();
}

export function createSelector<T, K = T>(
  source: WatchSource<T>,
  equals: (key: K, value: T) => boolean = (k, v) => Object.is(k, v)
): ((key: K) => boolean) & { dispose(): void } {
  const readSource = typeof source === 'function' ? source : () => source.get();
  const subs = new Map<K, Signal<boolean>>();
  let currentVal = untrack(readSource);

  const stop = effect(() => {
    const nextVal = readSource();
    if (!Object.is(nextVal, currentVal)) {
      const prevVal = currentVal;
      currentVal = nextVal;
      batch(() => {
        for (const [key, keySig] of subs.entries()) {
          const prevMatch = equals(key, prevVal);
          const nextMatch = equals(key, nextVal);
          if (prevMatch !== nextMatch) {
            keySig.set(nextMatch);
          }
        }
      });
    }
  });

  const isSelected = ((key: K): boolean => {
    let keySig = subs.get(key);
    if (!keySig) {
      keySig = signal(equals(key, currentVal), { name: `selector_${toSafeString(key)}` });
      subs.set(key, keySig);
    }
    return keySig.get();
  }) as ((key: K) => boolean) & { dispose(): void };

  isSelected.dispose = () => {
    stop();
    for (const s of subs.values()) {
      s.dispose();
    }
    subs.clear();
  };

  registerScopeCleanup(isSelected.dispose);
  return isSelected;
}

export function getSignalSnapshots(): SignalSnapshot[] {
  return Array.from(registry.values()).map((entry) => ({
    id: entry.id,
    name: entry.name,
    value: entry.getValue(),
    subscribers: entry.getSubscriberCount(),
    updates: entry.getUpdates(),
    kind: entry.kind,
  }));
}

export function clearSignalRegistry(): void {
  registry.clear();
}

// ---------------------------------------------------------------------------
// Reactive Proxies: Objects, Arrays, Map, Set, shallowReactive, readonly, markRaw
// ---------------------------------------------------------------------------

const RAW_TARGET = Symbol('valdevra.reactive.raw');
const IS_READONLY_PROXY = Symbol('valdevra.reactive.readonly');
const IS_SHALLOW_PROXY = Symbol('valdevra.reactive.shallow');
const MARK_RAW = Symbol('valdevra.reactive.markRaw');

const REACTIVE_PROXY_CACHE = new WeakMap<object, object>();
const SHALLOW_REACTIVE_PROXY_CACHE = new WeakMap<object, object>();
const READONLY_PROXY_CACHE = new WeakMap<object, object>();
const SHALLOW_READONLY_PROXY_CACHE = new WeakMap<object, object>();

export function isReactive(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    RAW_TARGET in value &&
    !(value as Record<symbol, unknown>)[IS_READONLY_PROXY] &&
    (value as Record<symbol, unknown>)[RAW_TARGET] !== undefined
  );
}

export function isReadonly(value: unknown): boolean {
  return Boolean(
    typeof value === 'object' &&
      value !== null &&
      (value as Record<symbol, unknown>)[IS_READONLY_PROXY]
  );
}

export function isShallow(value: unknown): boolean {
  return Boolean(
    typeof value === 'object' &&
      value !== null &&
      (value as Record<symbol, unknown>)[IS_SHALLOW_PROXY]
  );
}

export function isProxy(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    RAW_TARGET in value &&
    (value as Record<symbol, unknown>)[RAW_TARGET] !== undefined
  );
}

export function markRaw<T extends object>(value: T): T {
  if (Object.isExtensible(value)) {
    Object.defineProperty(value, MARK_RAW, {
      value: true,
      enumerable: false,
      configurable: true,
    });
  }
  return value;
}

export function toRaw<T>(value: T): T {
  let current: unknown = value;
  while (
    typeof current === 'object' &&
    current !== null &&
    RAW_TARGET in current &&
    (current as Record<symbol, unknown>)[RAW_TARGET] !== undefined
  ) {
    current = (current as Record<symbol, unknown>)[RAW_TARGET];
  }
  return current as T;
}

function isTrackableCollection(val: unknown): val is Map<unknown, unknown> | Set<unknown> {
  return val instanceof Map || val instanceof Set;
}

function isPlainTrackableObject(val: unknown): val is Record<string | symbol, unknown> {
  if (typeof val !== 'object' || val === null) return false;
  if ((val as Record<symbol, unknown>)[MARK_RAW]) return false;
  if (Array.isArray(val) || isTrackableCollection(val)) return true;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function createReactiveMapProxy<K, V>(
  rawMap: Map<K, V>,
  opts: { name: string; deep: boolean; isReadonly: boolean }
): Map<K, V> {
  const keySignals = new Map<unknown, Signal<number>>();
  const sizeVersion = signal(0, { name: `${opts.name}.$size` });
  const valuesVersion = signal(0, { name: `${opts.name}.$values` });

  const getKeySignal = (k: unknown): Signal<number> => {
    const rawKey = toRaw(k);
    let sig = keySignals.get(rawKey);
    if (!sig) {
      sig = signal(0, { name: `${opts.name}.key(${toSafeString(rawKey)})` });
      keySignals.set(rawKey, sig);
    }
    return sig;
  };

  const bumpKey = (k: unknown) => {
    const rawKey = toRaw(k);
    const sig = keySignals.get(rawKey);
    if (sig) sig.set((n) => n + 1);
  };

  const wrapVal = (val: unknown): unknown => {
    if (!opts.deep || !isPlainTrackableObject(val)) return val;
    return opts.isReadonly ? readonly(val) : reactive(val, { name: opts.name, deep: opts.deep });
  };

  const instrumentations: Record<string | symbol, unknown> = {
    get(k: unknown) {
      const rawKey = toRaw(k);
      getKeySignal(rawKey).get();
      const val = rawMap.has(rawKey as K)
        ? rawMap.get(rawKey as K)
        : rawMap.get(k as K);
      return wrapVal(val);
    },
    has(k: unknown) {
      const rawKey = toRaw(k);
      getKeySignal(rawKey).get();
      return rawMap.has(rawKey as K) || rawMap.has(k as K);
    },
    set(k: unknown, val: unknown) {
      if (opts.isReadonly) {
        throw new ValdevraSignalError('READONLY_MUTATION', `Cannot call .set() on readonly Map "${opts.name}".`);
      }
      const rawKey = toRaw(k) as K;
      const rawVal = toRaw(val) as V;
      const had = rawMap.has(rawKey);
      const prev = rawMap.get(rawKey);
      rawMap.set(rawKey, rawVal);
      if (!had || !Object.is(prev, rawVal)) {
        batch(() => {
          bumpKey(rawKey);
          valuesVersion.set((n) => n + 1);
          if (!had) sizeVersion.set((n) => n + 1);
        });
      }
      return proxy;
    },
    delete(k: unknown) {
      if (opts.isReadonly) {
        throw new ValdevraSignalError('READONLY_MUTATION', `Cannot call .delete() on readonly Map "${opts.name}".`);
      }
      const rawKey = toRaw(k) as K;
      const deleted = rawMap.delete(rawKey) || rawMap.delete(k as K);
      if (deleted) {
        batch(() => {
          bumpKey(rawKey);
          valuesVersion.set((n) => n + 1);
          sizeVersion.set((n) => n + 1);
        });
      }
      return deleted;
    },
    clear() {
      if (opts.isReadonly) {
        throw new ValdevraSignalError('READONLY_MUTATION', `Cannot call .clear() on readonly Map "${opts.name}".`);
      }
      if (rawMap.size === 0) return;
      const oldKeys = Array.from(rawMap.keys());
      rawMap.clear();
      batch(() => {
        for (const k of oldKeys) bumpKey(k);
        valuesVersion.set((n) => n + 1);
        sizeVersion.set((n) => n + 1);
      });
    },
    keys() {
      sizeVersion.get();
      return rawMap.keys();
    },
    *values() {
      valuesVersion.get();
      for (const v of rawMap.values()) {
        yield wrapVal(v) as V;
      }
    },
    *entries() {
      valuesVersion.get();
      for (const [k, v] of rawMap.entries()) {
        yield [wrapVal(k) as K, wrapVal(v) as V] as [K, V];
      }
    },
    forEach(cb: (v: V, k: K, m: Map<K, V>) => void, thisArg?: unknown) {
      valuesVersion.get();
      rawMap.forEach((v, k) => {
        cb.call(thisArg, wrapVal(v) as V, wrapVal(k) as K, proxy);
      });
    },
    [Symbol.iterator]() {
      return (instrumentations.entries as () => IterableIterator<[K, V]>)();
    },
  };

  const proxy = new Proxy(rawMap, {
    get(target, prop) {
      if (prop === RAW_TARGET) return target;
      if (prop === IS_READONLY_PROXY) return opts.isReadonly;
      if (prop === IS_SHALLOW_PROXY) return !opts.deep;
      if (prop === 'size') {
        sizeVersion.get();
        return target.size;
      }
      if (hasOwn.call(instrumentations, prop)) {
        return instrumentations[prop];
      }
      const val = Reflect.get(target, prop, target);
      return typeof val === 'function' ? val.bind(target) : val;
    },
    set() {
      if (opts.isReadonly) return false;
      return true;
    },
  });

  return proxy;
}

function createReactiveSetProxy<T>(
  rawSet: Set<T>,
  opts: { name: string; deep: boolean; isReadonly: boolean }
): Set<T> {
  const itemSignals = new Map<unknown, Signal<number>>();
  const sizeVersion = signal(0, { name: `${opts.name}.$size` });

  const getItemSignal = (item: unknown): Signal<number> => {
    const rawItem = toRaw(item);
    let sig = itemSignals.get(rawItem);
    if (!sig) {
      sig = signal(0, { name: `${opts.name}.has(${toSafeString(rawItem)})` });
      itemSignals.set(rawItem, sig);
    }
    return sig;
  };

  const bumpItem = (item: unknown) => {
    const sig = itemSignals.get(toRaw(item));
    if (sig) sig.set((n) => n + 1);
  };

  const wrapItem = (val: unknown): T => {
    if (!opts.deep || !isPlainTrackableObject(val)) return val as T;
    return (opts.isReadonly ? readonly(val) : reactive(val, { name: opts.name, deep: opts.deep })) as T;
  };

  const instrumentations: Record<string | symbol, unknown> = {
    has(item: unknown) {
      const rawItem = toRaw(item) as T;
      getItemSignal(rawItem).get();
      return rawSet.has(rawItem) || rawSet.has(item as T);
    },
    add(item: unknown) {
      if (opts.isReadonly) {
        throw new ValdevraSignalError('READONLY_MUTATION', `Cannot call .add() on readonly Set "${opts.name}".`);
      }
      const rawItem = toRaw(item) as T;
      if (!rawSet.has(rawItem)) {
        rawSet.add(rawItem);
        batch(() => {
          bumpItem(rawItem);
          sizeVersion.set((n) => n + 1);
        });
      }
      return proxy;
    },
    delete(item: unknown) {
      if (opts.isReadonly) {
        throw new ValdevraSignalError('READONLY_MUTATION', `Cannot call .delete() on readonly Set "${opts.name}".`);
      }
      const rawItem = toRaw(item) as T;
      const deleted = rawSet.delete(rawItem) || rawSet.delete(item as T);
      if (deleted) {
        batch(() => {
          bumpItem(rawItem);
          sizeVersion.set((n) => n + 1);
        });
      }
      return deleted;
    },
    clear() {
      if (opts.isReadonly) {
        throw new ValdevraSignalError('READONLY_MUTATION', `Cannot call .clear() on readonly Set "${opts.name}".`);
      }
      if (rawSet.size === 0) return;
      const prev = Array.from(rawSet.values());
      rawSet.clear();
      batch(() => {
        for (const item of prev) bumpItem(item);
        sizeVersion.set((n) => n + 1);
      });
    },
    *values() {
      sizeVersion.get();
      for (const v of rawSet.values()) {
        yield wrapItem(v);
      }
    },
    keys() {
      return (instrumentations.values as () => IterableIterator<T>)();
    },
    *entries() {
      sizeVersion.get();
      for (const v of rawSet.values()) {
        const w = wrapItem(v);
        yield [w, w] as [T, T];
      }
    },
    forEach(cb: (v: T, k: T, s: Set<T>) => void, thisArg?: unknown) {
      sizeVersion.get();
      rawSet.forEach((v) => {
        const w = wrapItem(v);
        cb.call(thisArg, w, w, proxy);
      });
    },
    [Symbol.iterator]() {
      return (instrumentations.values as () => IterableIterator<T>)();
    },
  };

  const proxy = new Proxy(rawSet, {
    get(target, prop) {
      if (prop === RAW_TARGET) return target;
      if (prop === IS_READONLY_PROXY) return opts.isReadonly;
      if (prop === IS_SHALLOW_PROXY) return !opts.deep;
      if (prop === 'size') {
        sizeVersion.get();
        return target.size;
      }
      if (hasOwn.call(instrumentations, prop)) {
        return instrumentations[prop];
      }
      const val = Reflect.get(target, prop, target);
      return typeof val === 'function' ? val.bind(target) : val;
    },
    set() {
      if (opts.isReadonly) return false;
      return true;
    },
  });

  return proxy;
}

const ARRAY_MUTATORS = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse']);
const ARRAY_IDENTITY_SEARCH = new Set(['includes', 'indexOf', 'lastIndexOf']);

function createReactiveObjectInternal<T extends object>(
  target: T,
  options: { name?: string; deep: boolean; isReadonly: boolean }
): T {
  const raw = toRaw(target);
  if ((raw as Record<symbol, unknown>)[MARK_RAW]) return raw;
  if (!isPlainTrackableObject(raw)) return raw;

  const cache = options.isReadonly
    ? options.deep
      ? READONLY_PROXY_CACHE
      : SHALLOW_READONLY_PROXY_CACHE
    : options.deep
    ? REACTIVE_PROXY_CACHE
    : SHALLOW_REACTIVE_PROXY_CACHE;

  const cached = cache.get(raw);
  if (cached) return cached as T;

  const baseName = options.name ?? `reactive_${++idCounter}`;

  if (raw instanceof Map) {
    const mapProxy = createReactiveMapProxy(raw, {
      name: baseName,
      deep: options.deep,
      isReadonly: options.isReadonly,
    });
    cache.set(raw, mapProxy);
    return mapProxy as unknown as T;
  }

  if (raw instanceof Set) {
    const setProxy = createReactiveSetProxy(raw, {
      name: baseName,
      deep: options.deep,
      isReadonly: options.isReadonly,
    });
    cache.set(raw, setProxy);
    return setProxy as unknown as T;
  }

  const propSignals = new Map<string | symbol, Signal<unknown>>();
  const keysVersion = signal(0, { name: `${baseName}.$keys` });

  const wrapValue = (propName: string | symbol, val: unknown): unknown => {
    if (!options.deep || !isPlainTrackableObject(val)) return val;
    return createReactiveObjectInternal(val, {
      name: `${baseName}.${String(propName)}`,
      deep: true,
      isReadonly: options.isReadonly,
    });
  };

  function getOrCreatePropSignal(prop: string | symbol, obj: Record<string | symbol, unknown>) {
    let s = propSignals.get(prop);
    if (!s) {
      const initial = obj[prop];
      s = signal<unknown>(wrapValue(prop, initial), { name: `${baseName}.${String(prop)}` });
      propSignals.set(prop, s);
    }
    return s;
  }

  const proxy = new Proxy(raw, {
    get(obj, prop, receiver) {
      if (prop === RAW_TARGET) return obj;
      if (prop === IS_READONLY_PROXY) return options.isReadonly;
      if (prop === IS_SHALLOW_PROXY) return !options.deep;

      if (Array.isArray(obj) && typeof prop === 'string') {
        if (ARRAY_MUTATORS.has(prop)) {
          if (options.isReadonly) {
            return () => {
              throw new ValdevraSignalError(
                'READONLY_MUTATION',
                `Cannot mutate readonly array via .${prop}() on "${baseName}".`
              );
            };
          }
          const origFn = (Array.prototype as unknown as Record<string, (...args: unknown[]) => unknown>)[prop];
          return (...args: unknown[]) => {
            const rawArgs = args.map((a) => toRaw(a));
            return batch(() => {
              const res = origFn.apply(receiver, rawArgs);
              // Ensure tracked index signals match new array values after structural shifts
              for (const [k, sig] of propSignals.entries()) {
                if (typeof k === 'string') {
                  const val = (obj as unknown as Record<string, unknown>)[k];
                  sig.set(wrapValue(k, val));
                }
              }
              keysVersion.set((n) => n + 1);
              return res;
            });
          };
        }
        if (ARRAY_IDENTITY_SEARCH.has(prop)) {
          const origSearch = (Array.prototype as unknown as Record<string, (...args: unknown[]) => unknown>)[prop];
          return (...args: unknown[]) => {
            keysVersion.get();
            // Touch elements for reactive tracking
            for (let i = 0; i < obj.length; i++) {
              void (receiver as unknown[])[i];
            }
            const res = origSearch.apply(obj, args);
            if ((res === -1 || res === false) && args.length > 0) {
              const rawFirst = toRaw(args[0]);
              return origSearch.apply(obj, [rawFirst, ...args.slice(1)]);
            }
            return res;
          };
        }
      }

      const val = Reflect.get(obj, prop, receiver);
      if (typeof val === 'function' && !Array.isArray(obj)) {
        return val.bind(receiver);
      }
      if (typeof prop === 'symbol') return val;
      const s = getOrCreatePropSignal(prop, obj as Record<string | symbol, unknown>);
      return s.get();
    },
    set(obj, prop, nextValue, receiver) {
      if (options.isReadonly) {
        return false;
      }
      const rawNext = toRaw(nextValue);
      const isArr = Array.isArray(obj);
      const prevLen = isArr ? obj.length : 0;
      const hadKey = hasOwn.call(obj, prop);
      const prevVal = untrack(() => Reflect.get(obj, prop, receiver));
      const ok = Reflect.set(obj, prop, rawNext, receiver);
      if (!ok) return false;
      const wrapped = wrapValue(prop, rawNext);
      const existingSignal = propSignals.get(prop);
      if (existingSignal) {
        existingSignal.set(wrapped);
      }
      if (isArr) {
        if (prop === 'length') {
          for (const [k, sig] of propSignals.entries()) {
            if (typeof k === 'string' && /^\d+$/.test(k) && Number(k) >= obj.length) {
              sig.set(undefined);
            }
          }
        } else if (obj.length !== prevLen) {
          propSignals.get('length')?.set(obj.length);
        }
      }
      if (!hadKey || isArr) {
        if (!Object.is(prevVal, rawNext) || !hadKey) {
          keysVersion.set((n) => n + 1);
        }
      }
      return true;
    },
    deleteProperty(obj, prop) {
      if (options.isReadonly) {
        return false;
      }
      const hadKey = hasOwn.call(obj, prop);
      const ok = Reflect.deleteProperty(obj, prop);
      if (ok && hadKey) {
        const existingSignal = propSignals.get(prop);
        if (existingSignal) existingSignal.set(undefined);
        keysVersion.set((n) => n + 1);
      }
      return ok;
    },
    has(obj, prop) {
      if (prop === RAW_TARGET || prop === IS_READONLY_PROXY || prop === IS_SHALLOW_PROXY) return true;
      keysVersion.get();
      return Reflect.has(obj, prop);
    },
    ownKeys(obj) {
      keysVersion.get();
      return Reflect.ownKeys(obj);
    },
  });

  cache.set(raw, proxy);
  return proxy as T;
}

export function reactive<T extends object>(
  target: T,
  options: { name?: string; deep?: boolean } = {}
): T {
  return createReactiveObjectInternal(target, {
    name: options.name,
    deep: options.deep ?? true,
    isReadonly: false,
  });
}

export function shallowReactive<T extends object>(
  target: T,
  options: { name?: string } = {}
): T {
  return createReactiveObjectInternal(target, {
    name: options.name,
    deep: false,
    isReadonly: false,
  });
}

export function readonly<T extends object>(target: T, options: { name?: string } = {}): Readonly<T> {
  return createReactiveObjectInternal(target, {
    name: options.name,
    deep: true,
    isReadonly: true,
  }) as Readonly<T>;
}

export function shallowReadonly<T extends object>(
  target: T,
  options: { name?: string } = {}
): Readonly<T> {
  return createReactiveObjectInternal(target, {
    name: options.name,
    deep: false,
    isReadonly: true,
  }) as Readonly<T>;
}

// ---------------------------------------------------------------------------
// Watch & WatchEffect
// ---------------------------------------------------------------------------

export type WatchSource<T> = (() => T) | Signal<T> | ComputedSignal<T>;

export type WatchFlushMode = 'sync' | 'microtask';

export interface WatchOptions {
  immediate?: boolean;
  deep?: boolean | number;
  once?: boolean;
  flush?: WatchFlushMode;
}

export interface WatchEffectOptions {
  flush?: WatchFlushMode;
  name?: string;
}

function traverseValue(value: unknown, depthRemaining: number, seen = new WeakSet<object>()): unknown {
  if (depthRemaining <= 0 || typeof value !== 'object' || value === null) {
    return value;
  }
  const raw = toRaw(value);
  if (typeof raw !== 'object' || raw === null || (raw as Record<symbol, unknown>)[MARK_RAW]) {
    return value;
  }
  if (seen.has(raw)) return value;
  seen.add(raw);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      traverseValue(value[i], depthRemaining - 1, seen);
    }
  } else if (value instanceof Set) {
    for (const item of value.values()) {
      traverseValue(item, depthRemaining - 1, seen);
    }
  } else if (value instanceof Map) {
    for (const [k, v] of value.entries()) {
      traverseValue(k, depthRemaining - 1, seen);
      traverseValue(v, depthRemaining - 1, seen);
    }
  } else {
    const rec = value as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      traverseValue(rec[key], depthRemaining - 1, seen);
    }
  }
  return value;
}

export function watch<T>(
  source: WatchSource<T> | T,
  callback: (next: T, prev: T | undefined, onCleanup: (fn: () => void) => void) => void,
  options: WatchOptions = {}
): () => void {
  const isMultiSource = Array.isArray(source);
  const isReactiveObject = !isMultiSource && typeof source !== 'function' && isProxy(source);
  const deepLimit =
    typeof options.deep === 'number'
      ? Math.max(0, Math.floor(options.deep))
      : options.deep === true || isReactiveObject
      ? 16
      : 0;

  const readSingle = (src: unknown): unknown => {
    if (typeof src === 'function') return (src as () => unknown)();
    if (src && typeof src === 'object' && 'get' in src && typeof (src as Signal<unknown>).get === 'function') {
      return (src as Signal<unknown>).get();
    }
    return src;
  };

  const readSource = (): T => {
    const val = isMultiSource
      ? ((source as unknown[]).map((s) => readSingle(s)) as unknown as T)
      : (readSingle(source) as T);
    if (deepLimit > 0) {
      traverseValue(val, deepLimit);
    }
    return val;
  };

  let hasPrev = false;
  let prevValue: T | undefined = undefined;
  let userCleanup: (() => void) | undefined;
  let stopped = false;
  let microtaskPending = false;
  let queuedNext: T | undefined;
  let forceTriggerOnDeepObject = isReactiveObject || deepLimit > 0;

  const registerCleanup = (fn: () => void) => {
    userCleanup = fn;
  };

  const runCallback = (nextVal: T, oldVal: T | undefined) => {
    if (stopped) return;
    if (userCleanup) {
      userCleanup();
      userCleanup = undefined;
    }
    untrack(() => callback(nextVal, oldVal, registerCleanup));
    if (options.once) {
      disposeAll();
    }
  };

  const valuesDiffer = (nextVal: T, oldVal: T | undefined): boolean => {
    if (forceTriggerOnDeepObject) return true;
    if (isMultiSource && Array.isArray(nextVal) && Array.isArray(oldVal)) {
      if (nextVal.length !== oldVal.length) return true;
      for (let i = 0; i < nextVal.length; i++) {
        if (!Object.is(nextVal[i], oldVal[i])) return true;
      }
      return false;
    }
    return !Object.is(nextVal, oldVal);
  };

  let stop: (() => void) | undefined;
  const disposeAll = () => {
    if (stopped) return;
    stopped = true;
    const cleanup = userCleanup;
    userCleanup = undefined;
    try {
      cleanup?.();
    } finally {
      stop?.();
    }
  };

  stop = effect(() => {
    const nextValue = readSource();
    if (!hasPrev) {
      hasPrev = true;
      prevValue = nextValue;
      if (options.immediate) {
        runCallback(nextValue, undefined);
      }
      return;
    }
    if (valuesDiffer(nextValue, prevValue)) {
      const oldValue = prevValue;
      prevValue = nextValue;
      if (options.flush === 'microtask') {
        queuedNext = nextValue;
        if (!microtaskPending) {
          microtaskPending = true;
          const prevSnap = oldValue;
          void nextTick(() => {
            microtaskPending = false;
            runCallback(queuedNext as T, prevSnap);
          });
        }
      } else {
        runCallback(nextValue, oldValue);
      }
    }
  });
  if (stopped) {
    stop();
  }

  registerScopeCleanup(disposeAll);
  return disposeAll;
}

export function watchEffect(
  fn: (onCleanup: (cb: () => void) => void) => void,
  options: WatchEffectOptions = {}
): () => void {
  let userCleanup: (() => void) | undefined;
  let scheduled = false;
  let stopped = false;

  const registerCleanup = (cb: () => void) => {
    userCleanup = cb;
  };

  const runJob = () => {
    if (stopped) return;
    if (userCleanup) {
      userCleanup();
      userCleanup = undefined;
    }
    fn(registerCleanup);
  };

  const stop = effect(
    () => {
      runJob();
      return () => {
        if (userCleanup) {
          userCleanup();
          userCleanup = undefined;
        }
      };
    },
    {
      name: options.name ?? 'watchEffect',
      scheduler:
        options.flush === 'microtask'
          ? (job) => {
              if (!scheduled && !stopped) {
                scheduled = true;
                void nextTick(() => {
                  scheduled = false;
                  if (!stopped) job();
                });
              }
            }
          : undefined,
    }
  );

  return () => {
    if (stopped) return;
    stopped = true;
    const cleanup = userCleanup;
    userCleanup = undefined;
    try {
      cleanup?.();
    } finally {
      stop();
    }
  };
}

// ---------------------------------------------------------------------------
// AsyncResource with EffectScope integration
// ---------------------------------------------------------------------------

export type AsyncResourceStatus = 'idle' | 'pending' | 'ready' | 'error';

export interface AsyncResourceOptions<T, K> {
  name?: string;
  initialData?: T;
  source?: () => K;
  immediate?: boolean;
}

export interface AsyncResource<T, K = void> {
  readonly data: Signal<T | undefined>;
  readonly error: Signal<Error | null>;
  readonly loading: Signal<boolean>;
  readonly status: Signal<AsyncResourceStatus>;
  refetch(overrideKey?: K): Promise<T | undefined>;
  mutate(next: T | ((prev: T | undefined) => T)): void;
  abort(): void;
  dispose(): void;
}

export function createAsyncResource<T, K = void>(
  fetcher: (key: K, ctx: { signal: AbortSignal }) => Promise<T>,
  options: AsyncResourceOptions<T, K> = {}
): AsyncResource<T, K> {
  const baseName = options.name ?? `resource_${++idCounter}`;
  const data = signal<T | undefined>(options.initialData, { name: `${baseName}.data` });
  const error = signal<Error | null>(null, { name: `${baseName}.error` });
  const loading = signal<boolean>(false, { name: `${baseName}.loading` });
  const status = signal<AsyncResourceStatus>(
    options.initialData !== undefined ? 'ready' : 'idle',
    { name: `${baseName}.status` }
  );

  let activeController: AbortController | null = null;
  let requestSeq = 0;
  let disposed = false;

  function abortCurrent(): void {
    if (activeController && !activeController.signal.aborted) {
      activeController.abort();
    }
    activeController = null;
  }

  async function runFetch(key: K): Promise<T | undefined> {
    if (disposed) return undefined;
    abortCurrent();
    const controller = new AbortController();
    activeController = controller;
    const mySeq = ++requestSeq;

    batch(() => {
      loading.set(true);
      status.set('pending');
      error.set(null);
    });

    try {
      const result = await fetcher(key, { signal: controller.signal });
      if (disposed || mySeq !== requestSeq || controller.signal.aborted) {
        return undefined;
      }
      batch(() => {
        data.set(result);
        error.set(null);
        loading.set(false);
        status.set('ready');
      });
      return result;
    } catch (err) {
      if (disposed || mySeq !== requestSeq || controller.signal.aborted) {
        return undefined;
      }
      const normalized = err instanceof Error ? err : new Error(formatErrorMessage(err));
      batch(() => {
        error.set(normalized);
        loading.set(false);
        status.set('error');
      });
      return undefined;
    }
  }

  let stopSourceEffect: (() => void) | null = null;
  if (options.source) {
    stopSourceEffect = effect(() => {
      const nextKey = options.source!();
      void runFetch(nextKey);
    });
  } else if (options.immediate !== false) {
    void runFetch(undefined as K);
  }

  const dispose = () => {
    disposed = true;
    abortCurrent();
    stopSourceEffect?.();
    stopSourceEffect = null;
    data.dispose();
    error.dispose();
    loading.dispose();
    status.dispose();
  };

  registerScopeCleanup(dispose);

  return {
    data,
    error,
    loading,
    status,
    refetch: (overrideKey?: K) => {
      const resolvedKey =
        overrideKey !== undefined
          ? overrideKey
          : options.source
          ? untrack(() => options.source!())
          : (undefined as K);
      return runFetch(resolvedKey);
    },
    mutate: (next) => {
      if (disposed) return;
      requestSeq += 1;
      abortCurrent();
      const resolved =
        typeof next === 'function' ? (next as (prev: T | undefined) => T)(data.peek()) : next;
      batch(() => {
        data.set(resolved);
        error.set(null);
        loading.set(false);
        status.set('ready');
      });
    },
    abort: () => {
      requestSeq += 1;
      abortCurrent();
      batch(() => {
        loading.set(false);
        if (status.peek() === 'pending') {
          status.set(data.peek() !== undefined ? 'ready' : 'idle');
        }
      });
    },
    dispose,
  };
}
