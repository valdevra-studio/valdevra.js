import { signal, type Signal } from './signals.ts';

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface StoreOptions<
  TState extends Record<string, unknown>,
  TActions extends Record<string, (state: TState, ...args: never[]) => TState | Partial<TState>>
> {
  name?: string;
  initialState: TState;
  actions: TActions;
  persistKey?: string;
  storage?: StorageAdapter;
  maxHistory?: number;
}

type BoundActions<
  TState extends Record<string, unknown>,
  TActions extends Record<string, (state: TState, ...args: never[]) => TState | Partial<TState>>
> = {
  [K in keyof TActions]: TActions[K] extends (state: TState, ...args: infer P) => unknown
    ? (...args: P) => TState
    : never;
};

export function createStore<
  TState extends Record<string, unknown>,
  TActions extends Record<string, (state: TState, ...args: any[]) => TState | Partial<TState>>
>(options: StoreOptions<TState, TActions>) {
  const maxHistory = options.maxHistory ?? 25;
  const storage =
    options.storage ??
    (typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? (globalThis.localStorage as StorageAdapter)
      : undefined);

  let hydrated: TState = { ...options.initialState };
  if (options.persistKey && storage) {
    try {
      const raw = storage.getItem(options.persistKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TState>;
        if (parsed && typeof parsed === 'object') {
          hydrated = { ...options.initialState, ...parsed };
        }
      }
    } catch {
      // Ignore malformed persisted payloads
    }
  }

  const stateSignal: Signal<TState> = signal<TState>(hydrated, {
    name: options.name ?? 'store.state',
  });

  const past: TState[] = [];
  const future: TState[] = [];

  function persist(next: TState): void {
    if (options.persistKey && storage) {
      try {
        storage.setItem(options.persistKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    }
  }

  function commit(next: TState, recordHistory = true): TState {
    const prev = stateSignal.peek();
    if (recordHistory) {
      past.push(prev);
      if (past.length > maxHistory) past.shift();
      future.length = 0;
    }
    stateSignal.set(next);
    persist(next);
    return next;
  }

  const boundActions = {} as BoundActions<TState, TActions>;
  for (const key of Object.keys(options.actions) as Array<keyof TActions>) {
    boundActions[key] = ((...args: unknown[]) => {
      const current = stateSignal.peek();
      const patch = options.actions[key](current, ...(args as never[]));
      const next = { ...current, ...patch } as TState;
      return commit(next, true);
    }) as BoundActions<TState, TActions>[typeof key];
  }

  return {
    getState: () => stateSignal.get(),
    peek: () => stateSignal.peek(),
    subscribe: (listener: (state: TState) => void) => stateSignal.subscribe(listener),
    actions: boundActions,
    setState: (patch: Partial<TState> | ((prev: TState) => Partial<TState>)) => {
      const current = stateSignal.peek();
      const resolved = typeof patch === 'function' ? patch(current) : patch;
      return commit({ ...current, ...resolved }, true);
    },
    undo: (): boolean => {
      const previous = past.pop();
      if (!previous) return false;
      future.push(stateSignal.peek());
      commit(previous, false);
      return true;
    },
    redo: (): boolean => {
      const next = future.pop();
      if (!next) return false;
      past.push(stateSignal.peek());
      commit(next, false);
      return true;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    reset: () => {
      past.length = 0;
      future.length = 0;
      if (options.persistKey && storage?.removeItem) {
        storage.removeItem(options.persistKey);
      }
      return commit({ ...options.initialState }, false);
    },
  };
}

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
  staleTimeMs: number;
  hits: number;
}

export interface QueryStats {
  entries: number;
  hits: number;
  misses: number;
  inflight: number;
}

export function createQueryClient() {
  const cache = new Map<string, CacheEntry<unknown>>();
  const inflight = new Map<string, Promise<unknown>>();
  let hits = 0;
  let misses = 0;

  async function fetchQuery<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: { staleTimeMs?: number; force?: boolean } = {}
  ): Promise<{ data: T; source: 'cache' | 'network' | 'deduped' }> {
    const staleTimeMs = options.staleTimeMs ?? 30_000;
    const existing = cache.get(key) as CacheEntry<T> | undefined;
    const now = Date.now();

    if (!options.force && existing && now - existing.updatedAt <= existing.staleTimeMs) {
      hits += 1;
      existing.hits += 1;
      return { data: existing.data, source: 'cache' };
    }

    const pending = inflight.get(key) as Promise<T> | undefined;
    if (pending) {
      hits += 1;
      const data = await pending;
      return { data, source: 'deduped' };
    }

    misses += 1;
    const promise = fetcher()
      .then((data) => {
        cache.set(key, { data, updatedAt: Date.now(), staleTimeMs, hits: 0 });
        inflight.delete(key);
        return data;
      })
      .catch((err) => {
        inflight.delete(key);
        throw err;
      });

    inflight.set(key, promise);
    const data = await promise;
    return { data, source: 'network' };
  }

  function invalidate(keyOrPrefix?: string): number {
    if (!keyOrPrefix) {
      const count = cache.size;
      cache.clear();
      return count;
    }
    let removed = 0;
    for (const key of Array.from(cache.keys())) {
      if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
        cache.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  function getStats(): QueryStats {
    return {
      entries: cache.size,
      hits,
      misses,
      inflight: inflight.size,
    };
  }

  return {
    fetchQuery,
    invalidate,
    getStats,
    peek: <T>(key: string): T | undefined => cache.get(key)?.data as T | undefined,
  };
}

export type StateScopeType = 'app' | 'user' | 'session' | 'request' | 'temp';

export interface ScopedStateChangeEvent {
  seq: number;
  timestamp: string;
  scope: StateScopeType;
  scopeId: string;
  key: string;
  op: 'set' | 'delete' | 'clear';
}

interface ScopedStateCell {
  value: unknown;
  expiresAt: number | null;
}

export function createScopedStateManager(options: { maxHistory?: number } = {}) {
  const maxHistory = Math.max(10, options.maxHistory ?? 200);
  const entries = new Map<string, ScopedStateCell>();
  const history: ScopedStateChangeEvent[] = [];
  let seq = 0;

  const composeKey = (scope: StateScopeType, scopeId: string, key: string) =>
    `${scope}:${scopeId}:${key}`;

  function recordEvent(scope: StateScopeType, scopeId: string, key: string, op: 'set' | 'delete' | 'clear') {
    history.push({
      seq: ++seq,
      timestamp: new Date().toISOString(),
      scope,
      scopeId,
      key,
      op,
    });
    if (history.length > maxHistory) history.shift();
  }

  function set<T>(
    scope: StateScopeType,
    scopeId: string,
    key: string,
    value: T,
    ttlSeconds?: number
  ): void {
    const expiresAt =
      ttlSeconds !== undefined && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    entries.set(composeKey(scope, scopeId, key), { value: structuredClone(value), expiresAt });
    recordEvent(scope, scopeId, key, 'set');
  }

  function get<T = unknown>(scope: StateScopeType, scopeId: string, key: string): T | undefined {
    const k = composeKey(scope, scopeId, key);
    const cell = entries.get(k);
    if (!cell) return undefined;
    if (cell.expiresAt !== null && Date.now() >= cell.expiresAt) {
      entries.delete(k);
      return undefined;
    }
    return structuredClone(cell.value) as T;
  }

  function del(scope: StateScopeType, scopeId: string, key: string): boolean {
    const removed = entries.delete(composeKey(scope, scopeId, key));
    if (removed) recordEvent(scope, scopeId, key, 'delete');
    return removed;
  }

  function clearScope(scope: StateScopeType, scopeId: string): number {
    const prefix = `${scope}:${scopeId}:`;
    let removed = 0;
    for (const k of Array.from(entries.keys())) {
      if (k.startsWith(prefix)) {
        entries.delete(k);
        removed += 1;
      }
    }
    if (removed > 0) recordEvent(scope, scopeId, '*', 'clear');
    return removed;
  }

  function snapshotScope(scope: StateScopeType, scopeId: string): Record<string, unknown> {
    const prefix = `${scope}:${scopeId}:`;
    const now = Date.now();
    const out: Record<string, unknown> = {};
    for (const [k, cell] of entries.entries()) {
      if (!k.startsWith(prefix)) continue;
      if (cell.expiresAt !== null && now >= cell.expiresAt) {
        entries.delete(k);
        continue;
      }
      out[k.slice(prefix.length)] = structuredClone(cell.value);
    }
    return out;
  }

  return {
    set,
    get,
    delete: del,
    clearScope,
    snapshotScope,
    getHistory: () => [...history],
  };
}

