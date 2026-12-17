export interface SignalOptions<T> {
  name?: string;
  equals?: (prev: T, next: T) => boolean;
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
}

export interface ComputedSignal<T> {
  readonly id: string;
  readonly name: string;
  get(): T;
  peek(): T;
  subscribe(listener: (value: T) => void): () => void;
}

interface ComputationNode {
  execute: () => void;
  dependencies: Set<Set<ComputationNode>>;
}

let currentObserver: ComputationNode | null = null;
let batchDepth = 0;
const pendingComputations = new Set<ComputationNode>();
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

function flushPending(): void {
  if (batchDepth > 0) return;
  const queue = Array.from(pendingComputations);
  pendingComputations.clear();
  for (const node of queue) {
    node.execute();
  }
}

function cleanupNode(node: ComputationNode): void {
  for (const depSet of node.dependencies) {
    depSet.delete(node);
  }
  node.dependencies.clear();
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

export function signal<T>(initialValue: T, options: SignalOptions<T> = {}): Signal<T> {
  const id = `sig_${++idCounter}`;
  const name = options.name ?? id;
  const equals = options.equals ?? Object.is;

  let value = initialValue;
  let updates = 0;
  const observers = new Set<ComputationNode>();
  const directListeners = new Set<(val: T) => void>();

  const sig: Signal<T> = {
    id,
    name,
    get(): T {
      if (currentObserver) {
        observers.add(currentObserver);
        currentObserver.dependencies.add(observers);
      }
      return value;
    },
    peek(): T {
      return value;
    },
    set(next: T | ((prev: T) => T)): void {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
      if (equals(value, resolved)) return;
      value = resolved;
      updates += 1;
      emitTrace('signal:set', name);

      for (const listener of Array.from(directListeners)) {
        listener(value);
      }

      for (const obs of Array.from(observers)) {
        pendingComputations.add(obs);
      }
      flushPending();
    },
    subscribe(listener: (val: T) => void): () => void {
      directListeners.add(listener);
      listener(value);
      return () => {
        directListeners.delete(listener);
      };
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

export function computed<T>(fn: () => T, options: SignalOptions<T> = {}): ComputedSignal<T> {
  const id = `cmp_${++idCounter}`;
  const name = options.name ?? id;
  const equals = options.equals ?? Object.is;

  let cachedValue: T;
  let initialized = false;
  let computing = false;
  let updates = 0;

  const downstreamObservers = new Set<ComputationNode>();
  const directListeners = new Set<(val: T) => void>();

  const node: ComputationNode = {
    dependencies: new Set(),
    execute: () => {
      if (computing) {
        throw new Error(`Valdevra Signal Error: Circular dependency detected in "${name}".`);
      }
      computing = true;
      cleanupNode(node);
      const prevObserver = currentObserver;
      currentObserver = node;
      let nextVal: T;
      try {
        nextVal = fn();
      } finally {
        currentObserver = prevObserver;
        computing = false;
      }

      if (!initialized || !equals(cachedValue, nextVal)) {
        const hadPrev = initialized;
        cachedValue = nextVal;
        initialized = true;
        if (hadPrev) {
          updates += 1;
          emitTrace('computed:recompute', name);
          for (const listener of Array.from(directListeners)) {
            listener(cachedValue);
          }
          for (const obs of Array.from(downstreamObservers)) {
            pendingComputations.add(obs);
          }
          flushPending();
        }
      }
    },
  };

  // Eagerly compute initial dependencies so downstream effects stay reactive
  node.execute();

  registry.set(id, {
    id,
    name,
    kind: 'computed',
    getValue: () => cachedValue,
    getSubscriberCount: () => downstreamObservers.size + directListeners.size,
    getUpdates: () => updates,
  });

  return {
    id,
    name,
    get(): T {
      if (currentObserver) {
        downstreamObservers.add(currentObserver);
        currentObserver.dependencies.add(downstreamObservers);
      }
      return cachedValue;
    },
    peek(): T {
      return cachedValue;
    },
    subscribe(listener: (val: T) => void): () => void {
      directListeners.add(listener);
      listener(cachedValue);
      return () => {
        directListeners.delete(listener);
      };
    },
  };
}

export function effect(fn: () => void | (() => void)): () => void {
  let cleanupFn: void | (() => void);
  let disposed = false;

  const node: ComputationNode = {
    dependencies: new Set(),
    execute: () => {
      if (disposed) return;
      if (typeof cleanupFn === 'function') {
        cleanupFn();
      }
      cleanupNode(node);
      const prev = currentObserver;
      currentObserver = node;
      try {
        cleanupFn = fn();
        emitTrace('effect:run', 'effect');
      } finally {
        currentObserver = prev;
      }
    },
  };

  node.execute();

  return () => {
    disposed = true;
    cleanupNode(node);
    if (typeof cleanupFn === 'function') {
      cleanupFn();
      cleanupFn = undefined;
    }
  };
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

const RAW_TARGET = Symbol('valdevra.reactive.raw');
const REACTIVE_PROXY_CACHE = new WeakMap<object, object>();

export function isReactive(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    RAW_TARGET in value &&
    (value as Record<symbol, unknown>)[RAW_TARGET] !== undefined
  );
}

export function toRaw<T>(value: T): T {
  if (typeof value === 'object' && value !== null && RAW_TARGET in value) {
    return (value as Record<symbol, T>)[RAW_TARGET];
  }
  return value;
}

function isPlainTrackableObject(val: unknown): val is Record<string | symbol, unknown> {
  if (typeof val !== 'object' || val === null) return false;
  if (Array.isArray(val)) return true;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

export function reactive<T extends object>(
  target: T,
  options: { name?: string; deep?: boolean } = {}
): T {
  if (isReactive(target)) return target;
  const cached = REACTIVE_PROXY_CACHE.get(target);
  if (cached) return cached as T;

  const deep = options.deep ?? true;
  const baseName = options.name ?? `reactive_${++idCounter}`;
  const propSignals = new Map<string | symbol, Signal<unknown>>();
  const keysVersion = signal(0, { name: `${baseName}.$keys` });

  function getOrCreatePropSignal(prop: string | symbol, obj: Record<string | symbol, unknown>) {
    let s = propSignals.get(prop);
    if (!s) {
      const initial = obj[prop];
      const wrapped = deep && isPlainTrackableObject(initial)
        ? reactive(initial, { name: `${baseName}.${String(prop)}`, deep })
        : initial;
      s = signal<unknown>(wrapped, { name: `${baseName}.${String(prop)}` });
      propSignals.set(prop, s);
    }
    return s;
  }

  const proxy = new Proxy(target, {
    get(obj, prop, receiver) {
      if (prop === RAW_TARGET) return obj;
      const val = Reflect.get(obj, prop, receiver);
      if (typeof val === 'function' && !Array.isArray(obj)) {
        return val.bind(receiver);
      }
      if (typeof prop === 'symbol') return val;
      const s = getOrCreatePropSignal(prop, obj as Record<string | symbol, unknown>);
      return s.get();
    },
    set(obj, prop, nextValue, receiver) {
      const rawNext = toRaw(nextValue);
      const hadKey = Object.prototype.hasOwnProperty.call(obj, prop);
      const prevVal = Reflect.get(obj, prop, receiver);
      const ok = Reflect.set(obj, prop, rawNext, receiver);
      if (!ok) return false;
      const wrapped =
        deep && isPlainTrackableObject(rawNext)
          ? reactive(rawNext, { name: `${baseName}.${String(prop)}`, deep })
          : rawNext;
      const existingSignal = propSignals.get(prop);
      if (existingSignal) {
        existingSignal.set(wrapped);
      }
      if (!hadKey || Array.isArray(obj)) {
        if (!Object.is(prevVal, rawNext) || !hadKey) {
          keysVersion.set((n) => n + 1);
        }
      }
      return true;
    },
    deleteProperty(obj, prop) {
      const hadKey = Object.prototype.hasOwnProperty.call(obj, prop);
      const ok = Reflect.deleteProperty(obj, prop);
      if (ok && hadKey) {
        const existingSignal = propSignals.get(prop);
        if (existingSignal) existingSignal.set(undefined);
        keysVersion.set((n) => n + 1);
      }
      return ok;
    },
    has(obj, prop) {
      if (prop === RAW_TARGET) return true;
      keysVersion.get();
      return Reflect.has(obj, prop);
    },
    ownKeys(obj) {
      keysVersion.get();
      return Reflect.ownKeys(obj);
    },
  });

  REACTIVE_PROXY_CACHE.set(target, proxy);
  return proxy as T;
}

export type WatchSource<T> = (() => T) | Signal<T> | ComputedSignal<T>;

export function watch<T>(
  source: WatchSource<T>,
  callback: (next: T, prev: T | undefined, onCleanup: (fn: () => void) => void) => void,
  options: { immediate?: boolean } = {}
): () => void {
  const readSource =
    typeof source === 'function' ? source : () => source.get();

  let hasPrev = false;
  let prevValue: T | undefined = undefined;
  let userCleanup: (() => void) | undefined;

  const registerCleanup = (fn: () => void) => {
    userCleanup = fn;
  };

  const stop = effect(() => {
    const nextValue = readSource();
    if (!hasPrev) {
      hasPrev = true;
      prevValue = nextValue;
      if (options.immediate) {
        untrack(() => callback(nextValue, undefined, registerCleanup));
      }
      return;
    }
    if (!Object.is(nextValue, prevValue)) {
      if (userCleanup) {
        userCleanup();
        userCleanup = undefined;
      }
      const oldValue = prevValue;
      prevValue = nextValue;
      untrack(() => callback(nextValue, oldValue, registerCleanup));
    }
  });

  return () => {
    if (userCleanup) {
      userCleanup();
      userCleanup = undefined;
    }
    stop();
  };
}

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
      const normalized = err instanceof Error ? err : new Error(String(err));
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
      const resolved =
        typeof next === 'function' ? (next as (prev: T | undefined) => T)(data.peek()) : next;
      batch(() => {
        data.set(resolved);
        error.set(null);
        status.set('ready');
      });
    },
    abort: () => {
      abortCurrent();
      batch(() => {
        loading.set(false);
        if (status.peek() === 'pending') {
          status.set(data.peek() !== undefined ? 'ready' : 'idle');
        }
      });
    },
    dispose: () => {
      disposed = true;
      abortCurrent();
      stopSourceEffect?.();
      stopSourceEffect = null;
    },
  };
}
