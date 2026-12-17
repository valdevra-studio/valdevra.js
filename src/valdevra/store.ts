import type { CacheAdapter } from './adapters.ts';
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

export interface TagCacheSetOptions {
  ttlMs?: number;
  swrMs?: number;
  tags?: string[];
  namespace?: string;
}

export interface TagCacheGetResult<T> {
  hit: boolean;
  value?: T;
  stale: boolean;
  tags: string[];
}

export interface TagCacheStats {
  entries: number;
  maxEntries: number;
  hits: number;
  misses: number;
  staleHits: number;
  evictions: number;
  tagInvalidations: number;
  tagsTracked: number;
}

interface TagCacheRecord<T> {
  fullKey: string;
  namespace: string;
  value: T;
  tags: string[];
  createdAt: number;
  expiresAt: number | null;
  swrUntil: number | null;
}

export function createTagCache(options: { maxEntries?: number; defaultTtlMs?: number } = {}) {
  const maxEntries = Math.max(4, Math.floor(options.maxEntries ?? 500));
  const defaultTtlMs = options.defaultTtlMs ?? 60_000;

  const entries = new Map<string, TagCacheRecord<unknown>>();
  const tagIndex = new Map<string, Set<string>>();
  const inflight = new Map<string, Promise<unknown>>();
  const keyEpochs = new Map<string, number>();
  let globalEpoch = 0;

  let hits = 0;
  let misses = 0;
  let staleHits = 0;
  let evictions = 0;
  let tagInvalidations = 0;

  function bumpKeyEpoch(fullKey: string): void {
    keyEpochs.set(fullKey, (keyEpochs.get(fullKey) ?? 0) + 1);
    inflight.delete(fullKey);
  }

  const buildFullKey = (key: string, namespace = 'default') => `${namespace}:${key}`;

  function detachTags(fullKey: string, tags: string[]): void {
    for (const tag of tags) {
      const bucket = tagIndex.get(tag);
      if (!bucket) continue;
      bucket.delete(fullKey);
      if (bucket.size === 0) {
        tagIndex.delete(tag);
      }
    }
  }

  function deleteInternal(fullKey: string): boolean {
    const existing = entries.get(fullKey);
    if (!existing) return false;
    detachTags(fullKey, existing.tags);
    entries.delete(fullKey);
    return true;
  }

  function set<T>(key: string, value: T, setOpts: TagCacheSetOptions = {}): void {
    const namespace = setOpts.namespace ?? 'default';
    const fullKey = buildFullKey(key, namespace);
    const now = Date.now();
    const ttlMs = setOpts.ttlMs ?? defaultTtlMs;
    const swrMs = Math.max(0, setOpts.swrMs ?? 0);
    const expiresAt = ttlMs > 0 ? now + ttlMs : null;
    const swrUntil = expiresAt !== null && swrMs > 0 ? expiresAt + swrMs : null;
    const tags = Array.from(new Set((setOpts.tags ?? []).map((t) => t.trim()).filter(Boolean)));

    if (entries.has(fullKey)) {
      deleteInternal(fullKey);
    } else if (entries.size >= maxEntries) {
      const lruKey = entries.keys().next().value;
      if (lruKey !== undefined) {
        deleteInternal(lruKey);
        evictions += 1;
      }
    }

    entries.set(fullKey, {
      fullKey,
      namespace,
      value,
      tags,
      createdAt: now,
      expiresAt,
      swrUntil,
    });

    for (const tag of tags) {
      let bucket = tagIndex.get(tag);
      if (!bucket) {
        bucket = new Set();
        tagIndex.set(tag, bucket);
      }
      bucket.add(fullKey);
    }
  }

  function get<T = unknown>(
    key: string,
    getOpts: { namespace?: string; allowStale?: boolean; nowMs?: number } = {}
  ): TagCacheGetResult<T> {
    const namespace = getOpts.namespace ?? 'default';
    const fullKey = buildFullKey(key, namespace);
    const rec = entries.get(fullKey) as TagCacheRecord<T> | undefined;
    if (!rec) {
      misses += 1;
      return { hit: false, stale: false, tags: [] };
    }

    const now = getOpts.nowMs ?? Date.now();
    const expired = rec.expiresAt !== null && now >= rec.expiresAt;
    if (expired) {
      const withinSwr = Boolean(getOpts.allowStale && rec.swrUntil !== null && now < rec.swrUntil);
      if (!withinSwr) {
        deleteInternal(fullKey);
        misses += 1;
        return { hit: false, stale: false, tags: [] };
      }
      // LRU promote on read
      entries.delete(fullKey);
      entries.set(fullKey, rec);
      hits += 1;
      staleHits += 1;
      return { hit: true, value: rec.value, stale: true, tags: [...rec.tags] };
    }

    // LRU promote on read
    entries.delete(fullKey);
    entries.set(fullKey, rec);
    hits += 1;
    return { hit: true, value: rec.value, stale: false, tags: [...rec.tags] };
  }

  async function getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    opts: TagCacheSetOptions = {}
  ): Promise<{ value: T; source: 'hit' | 'swr' | 'miss' | 'deduped' }> {
    const namespace = opts.namespace ?? 'default';
    const fullKey = buildFullKey(key, namespace);
    const cached = get<T>(key, { namespace, allowStale: (opts.swrMs ?? 0) > 0 });

    const refresh = () => {
      const existingFlight = inflight.get(fullKey) as Promise<T> | undefined;
      if (existingFlight) return { promise: existingFlight, deduped: true };
      const startGlobal = globalEpoch;
      const startKeyEpoch = keyEpochs.get(fullKey) ?? 0;
      let promise: Promise<T>;
      promise = fetcher()
        .then((val) => {
          if (globalEpoch === startGlobal && (keyEpochs.get(fullKey) ?? 0) === startKeyEpoch) {
            set(key, val, opts);
          }
          if (inflight.get(fullKey) === promise) {
            inflight.delete(fullKey);
          }
          return val;
        })
        .catch((err) => {
          if (inflight.get(fullKey) === promise) {
            inflight.delete(fullKey);
          }
          throw err;
        });
      inflight.set(fullKey, promise);
      return { promise, deduped: false };
    };

    if (cached.hit && !cached.stale) {
      return { value: cached.value as T, source: 'hit' };
    }
    if (cached.hit && cached.stale) {
      // Trigger background revalidation without blocking caller
      void refresh().promise.catch(() => {});
      return { value: cached.value as T, source: 'swr' };
    }

    const { promise, deduped } = refresh();
    const value = await promise;
    return { value, source: deduped ? 'deduped' : 'miss' };
  }

  function invalidateTag(tag: string): number {
    const bucket = tagIndex.get(tag);
    if (!bucket) return 0;
    const keysToRemove = Array.from(bucket);
    for (const fullKey of keysToRemove) {
      deleteInternal(fullKey);
      bumpKeyEpoch(fullKey);
    }
    tagInvalidations += keysToRemove.length;
    return keysToRemove.length;
  }

  function invalidateNamespace(namespace: string): number {
    let removed = 0;
    for (const [fullKey, rec] of Array.from(entries.entries())) {
      if (rec.namespace === namespace) {
        if (deleteInternal(fullKey)) removed += 1;
        bumpKeyEpoch(fullKey);
      }
    }
    return removed;
  }

  function del(key: string, namespace = 'default'): boolean {
    const fullKey = buildFullKey(key, namespace);
    bumpKeyEpoch(fullKey);
    return deleteInternal(fullKey);
  }

  function clear(): void {
    globalEpoch += 1;
    inflight.clear();
    entries.clear();
    tagIndex.clear();
  }

  function getStats(): TagCacheStats {
    return {
      entries: entries.size,
      maxEntries,
      hits,
      misses,
      staleHits,
      evictions,
      tagInvalidations,
      tagsTracked: tagIndex.size,
    };
  }

  function asCacheAdapter(namespace = 'default'): CacheAdapter {
    return {
      provider: 'valdevra-tag-lru',
      async get<T = unknown>(key: string): Promise<T | null> {
        const res = get<T>(key, { namespace });
        return res.hit ? (res.value as T) : null;
      },
      async set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void> {
        set(key, value, {
          namespace,
          ttlMs: ttlSeconds !== undefined ? ttlSeconds * 1000 : defaultTtlMs,
        });
      },
      async del(key: string): Promise<boolean> {
        return del(key, namespace);
      },
      async has(key: string): Promise<boolean> {
        return get(key, { namespace }).hit;
      },
      async clear(): Promise<void> {
        invalidateNamespace(namespace);
      },
    };
  }

  return {
    set,
    get,
    getOrSet,
    delete: del,
    invalidateTag,
    invalidateNamespace,
    clear,
    getStats,
    asCacheAdapter,
    listKeys: () =>
      Array.from(entries.values()).map((e) => ({
        key: e.fullKey,
        namespace: e.namespace,
        tags: [...e.tags],
        expiresAt: e.expiresAt,
      })),
  };
}
