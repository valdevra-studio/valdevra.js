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
