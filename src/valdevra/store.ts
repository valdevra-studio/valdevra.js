import type { CacheAdapter } from './adapters.ts';
import { UNSAFE_KEYS as UNSAFE_STORE_KEYS } from './htmlInternals.ts';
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


const MAX_SAFE_TIMER_DELAY_MS = 2_147_483_647;
const hasOwn = Object.prototype.hasOwnProperty;

function sanitizeFiniteInt(value: unknown, fallback: number, min = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.floor(value))
    : fallback;
}

function sanitizeFiniteNumber(value: unknown, fallback: number, min = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, value)
    : fallback;
}

function sanitizeSafeTimerDelay(value: unknown, fallback: number, min = 10): number {
  return Math.min(MAX_SAFE_TIMER_DELAY_MS, sanitizeFiniteInt(value, fallback, min));
}

function safeDefineStoreProp(target: Record<string, unknown>, key: string, value: unknown): void {
  if (UNSAFE_STORE_KEYS.has(key)) return;
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function sanitizeStorePatch<T extends Record<string, unknown>>(raw: unknown): Partial<T> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    safeDefineStoreProp(out, k, val);
  }
  return out as Partial<T>;
}

function createEpochFence(inflight: Map<string, Promise<unknown>>) {
  let g = 0;
  const k = new Map<string, number>();
  const n = new Map<string, number>();
  return {
    snap: (key: string, ns?: string): [number, number, number] => [
      g,
      ns === undefined ? 0 : (n.get(ns) ?? 0),
      k.get(key) ?? 0,
    ],
    ok: (s: [number, number, number], key: string, ns?: string): boolean =>
      g === s[0] && (ns === undefined || (n.get(ns) ?? 0) === s[1]) && (k.get(key) ?? 0) === s[2],
    bumpKey: (key: string): void => {
      k.set(key, (k.get(key) ?? 0) + 1);
      inflight.delete(key);
    },
    bumpNs: (ns: string, prefix: string): void => {
      n.set(ns, (n.get(ns) ?? 0) + 1);
      for (const key of Array.from(inflight.keys())) {
        if (key.startsWith(prefix)) inflight.delete(key);
      }
    },
    bumpAll: (reset = true): void => {
      g += 1;
      inflight.clear();
      if (reset) {
        k.clear();
        n.clear();
      }
    },
  };
}

export function createStore<
  TState extends Record<string, unknown>,
  TActions extends Record<string, (state: TState, ...args: any[]) => TState | Partial<TState>>
>(options: StoreOptions<TState, TActions>) {
  const maxHistory = sanitizeFiniteInt(options.maxHistory, 25, 0);
  let storage: StorageAdapter | undefined = options.storage;
  if (!storage && options.persistKey) {
    try {
      const g = globalThis as { localStorage?: StorageAdapter };
      if (g && typeof g.localStorage?.getItem === 'function') {
        storage = g.localStorage;
      }
    } catch {
      // Ignore restricted storage environments (e.g. sandboxed iframes)
    }
  }

  let hydrated: TState = { ...options.initialState };
  if (options.persistKey && storage) {
    try {
      const raw = storage.getItem(options.persistKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          hydrated = { ...options.initialState, ...sanitizeStorePatch<TState>(parsed) };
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
      const next = { ...current, ...sanitizeStorePatch<TState>(patch) } as TState;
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
      return commit({ ...current, ...sanitizeStorePatch<TState>(resolved) }, true);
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
        try {
          storage.removeItem(options.persistKey);
        } catch {
          // Ignore storage removal errors
        }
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
  const fence = createEpochFence(inflight);
  let hits = 0;
  let misses = 0;

  async function fetchQuery<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: { staleTimeMs?: number; force?: boolean } = {}
  ): Promise<{ data: T; source: 'cache' | 'network' | 'deduped' }> {
    const staleTimeMs = sanitizeFiniteNumber(options.staleTimeMs, 30_000, 0);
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
    const epoch = fence.snap(key);
    let promise: Promise<T>;
    promise = fetcher()
      .then((data) => {
        if (fence.ok(epoch, key)) {
          cache.set(key, { data, updatedAt: Date.now(), staleTimeMs, hits: 0 });
        }
        if (inflight.get(key) === promise) inflight.delete(key);
        return data;
      })
      .catch((err) => {
        if (inflight.get(key) === promise) inflight.delete(key);
        throw err;
      });

    inflight.set(key, promise);
    const data = await promise;
    return { data, source: 'network' };
  }

  function invalidate(keyOrPrefix?: string): number {
    if (!keyOrPrefix) {
      const count = cache.size;
      fence.bumpAll();
      cache.clear();
      return count;
    }
    let removed = 0;
    for (const key of Array.from(cache.keys())) {
      if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
        cache.delete(key);
        fence.bumpKey(key);
        removed += 1;
      }
    }
    for (const key of Array.from(inflight.keys())) {
      if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
        fence.bumpKey(key);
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
  const maxHistory = sanitizeFiniteInt(options.maxHistory, 200, 10);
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
    if (UNSAFE_STORE_KEYS.has(key)) return;
    const expiresAt =
      typeof ttlSeconds === 'number' && Number.isFinite(ttlSeconds) && ttlSeconds > 0
        ? Date.now() + ttlSeconds * 1000
        : null;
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
      const fieldKey = k.slice(prefix.length);
      if (UNSAFE_STORE_KEYS.has(fieldKey)) continue;
      Object.defineProperty(out, fieldKey, {
        value: structuredClone(cell.value),
        enumerable: true,
        writable: true,
        configurable: true,
      });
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

export type CacheKeyPart =
  | string
  | number
  | boolean
  | null
  | undefined
  | Date
  | Uint8Array
  | ReadonlyArray<unknown>
  | { readonly [key: string]: unknown };

function canonicalSerializePart(part: unknown, seen = new WeakSet<object>(), depth = 0): string {
  if (depth > 64) return '[MaxDepth]';
  if (part === null) return 'null';
  if (part === undefined) return 'undefined';
  if (typeof part === 'string' || typeof part === 'number' || typeof part === 'boolean') {
    return JSON.stringify(part);
  }
  if (part instanceof Date) {
    return `Date(${Number.isFinite(part.getTime()) ? part.toISOString() : 'invalid'})`;
  }
  if (part instanceof Uint8Array) {
    let h = 2166136261;
    for (let i = 0; i < part.byteLength; i++) {
      h ^= part[i];
      h = Math.imul(h, 16777619);
    }
    return `Bytes(${part.byteLength}:${(h >>> 0).toString(16)})`;
  }
  if (Array.isArray(part)) {
    if (seen.has(part)) return '[Circular]';
    seen.add(part);
    try {
      return `[${part.map((item) => canonicalSerializePart(item, seen, depth + 1)).join(',')}]`;
    } finally {
      seen.delete(part);
    }
  }
  if (typeof part === 'object') {
    if (seen.has(part)) return '[Circular]';
    seen.add(part);
    try {
      const entries = Object.entries(part as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      return `{${entries
        .map(([k, v]) => `${JSON.stringify(k)}:${canonicalSerializePart(v, seen, depth + 1)}`)
        .join(',')}}`;
    } finally {
      seen.delete(part);
    }
  }
  return String(part);
}

export function buildCacheKey(
  parts: ReadonlyArray<CacheKeyPart>,
  options: { namespace?: string; version?: string; separator?: string } = {}
): string {
  const sep = options.separator ?? ':';
  const encodedParts = parts.map((part) => {
    if (typeof part === 'string') return part;
    if (typeof part === 'number' || typeof part === 'boolean') return String(part);
    if (part === null || part === undefined) return '';
    return canonicalSerializePart(part);
  });
  const prefix: string[] = [];
  if (options.namespace) prefix.push(options.namespace);
  if (options.version) prefix.push(`v${options.version}`);
  return [...prefix, ...encodedParts].join(sep);
}

export function estimateCacheEntryBytes(value: unknown, seen = new WeakSet<object>(), depth = 0): number {
  if (depth > 64) return 32;
  if (value === null || value === undefined) return 8;
  const t = typeof value;
  if (t === 'boolean') return 4;
  if (t === 'number') return 8;
  if (t === 'string') return (value as string).length * 2 + 16;
  if (t === 'bigint') return 16;
  if (value instanceof Uint8Array) return value.byteLength + 16;
  if (value instanceof ArrayBuffer) return value.byteLength + 16;
  if (value instanceof Date) return 32;
  if (t === 'object') {
    const obj = value as object;
    if (seen.has(obj)) return 8;
    seen.add(obj);
    let total = 32;
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        total += 8 + estimateCacheEntryBytes(obj[i], seen, depth + 1);
      }
      return total;
    }
    if (obj instanceof Map) {
      for (const [k, v] of obj.entries()) {
        total += estimateCacheEntryBytes(k, seen, depth + 1) + estimateCacheEntryBytes(v, seen, depth + 1) + 16;
      }
      return total;
    }
    if (obj instanceof Set) {
      for (const v of obj.values()) {
        total += estimateCacheEntryBytes(v, seen, depth + 1) + 8;
      }
      return total;
    }
    for (const [k, v] of Object.entries(obj)) {
      total += k.length * 2 + 16 + estimateCacheEntryBytes(v, seen, depth + 1);
    }
    return total;
  }
  return 64;
}

function safeCloneCacheValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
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
  memoryBytes: number;
  maxMemoryBytes: number | null;
  hitRate: number;
  revalidations: number;
  revalidationErrors: number;
  inflight: number;
  lastPrunedAt: string | null;
}

export type TagCacheEvictionReason =
  | 'lru'
  | 'memory'
  | 'expired'
  | 'tag'
  | 'namespace'
  | 'manual';

export interface TagCacheOptions {
  maxEntries?: number;
  maxMemoryBytes?: number;
  defaultTtlMs?: number;
  ttlStrategy?: 'fixed' | 'sliding';
  cloneOnRead?: boolean;
  cloneOnWrite?: boolean;
  now?: () => number;
  onEvict?: (info: {
    key: string;
    namespace: string;
    reason: TagCacheEvictionReason;
  }) => void;
}

export interface CacheInspectEntry {
  key: string;
  namespace: string;
  tags: string[];
  approxBytes: number;
  ageMs: number;
  expiresAt: string | null;
  stale: boolean;
}

export interface CacheInspectReport {
  kind: 'tag-lru' | 'distributed' | 'tiered' | 'adapter' | 'response';
  stats: Record<string, unknown>;
  namespaces: Record<string, number>;
  topTags: Array<{ tag: string; count: number }>;
  entries: CacheInspectEntry[];
}

interface TagCacheRecord<T> {
  fullKey: string;
  namespace: string;
  value: T;
  tags: string[];
  ttlMs: number;
  swrMs: number;
  approxBytes: number;
  createdAt: number;
  expiresAt: number | null;
  swrUntil: number | null;
}

export function createTagCache(options: TagCacheOptions = {}) {
  const maxEntries = sanitizeFiniteInt(options.maxEntries, 500, 4);
  const maxMemoryBytes =
    typeof options.maxMemoryBytes === 'number' &&
    Number.isFinite(options.maxMemoryBytes) &&
    options.maxMemoryBytes > 0
      ? Math.floor(options.maxMemoryBytes)
      : null;
  const defaultTtlMs = sanitizeFiniteNumber(options.defaultTtlMs, 60_000, 0);
  const ttlStrategy = options.ttlStrategy ?? 'fixed';
  const cloneOnRead = options.cloneOnRead ?? false;
  const cloneOnWrite = options.cloneOnWrite ?? false;
  const getNow = options.now ?? (() => Date.now());

  const entries = new Map<string, TagCacheRecord<unknown>>();
  const tagIndex = new Map<string, Set<string>>();
  const inflight = new Map<string, Promise<unknown>>();
  const pendingRevalidations = new Set<Promise<void>>();
  const fence = createEpochFence(inflight);

  let totalBytes = 0;
  let hits = 0;
  let misses = 0;
  let staleHits = 0;
  let evictions = 0;
  let tagInvalidations = 0;
  let revalidations = 0;
  let revalidationErrors = 0;
  let lastPrunedAt: string | null = null;

  const bumpKeyEpoch = fence.bumpKey;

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

  function deleteInternal(fullKey: string, reason?: TagCacheEvictionReason): boolean {
    const existing = entries.get(fullKey);
    if (!existing) return false;
    detachTags(fullKey, existing.tags);
    totalBytes = Math.max(0, totalBytes - existing.approxBytes);
    entries.delete(fullKey);
    if (reason && options.onEvict) {
      try {
        options.onEvict({ key: fullKey, namespace: existing.namespace, reason });
      } catch {
        // Ignore observer errors
      }
    }
    return true;
  }

  function pruneExpired(nowMs = getNow()): number {
    const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
    let removed = 0;
    for (const [fullKey, rec] of Array.from(entries.entries())) {
      const expired = rec.expiresAt !== null && safeNow >= rec.expiresAt;
      const withinSwr = rec.swrUntil !== null && safeNow < rec.swrUntil;
      if (expired && !withinSwr) {
        if (deleteInternal(fullKey, 'expired')) removed += 1;
      }
    }
    lastPrunedAt = new Date(safeNow).toISOString();
    return removed;
  }

  function writeEntry<T>(key: string, value: T, setOpts: TagCacheSetOptions = {}): void {
    const namespace = setOpts.namespace ?? 'default';
    const fullKey = buildFullKey(key, namespace);
    const rawNow = getNow();
    const now = typeof rawNow === 'number' && Number.isFinite(rawNow) ? rawNow : Date.now();
    const ttlMs = sanitizeFiniteNumber(setOpts.ttlMs, defaultTtlMs, 0);
    const swrMs = sanitizeFiniteNumber(setOpts.swrMs, 0, 0);
    const expiresAt = ttlMs > 0 ? now + ttlMs : null;
    const swrUntil = expiresAt !== null && swrMs > 0 ? expiresAt + swrMs : null;
    const tags = Array.from(new Set((setOpts.tags ?? []).map((t) => t.trim()).filter(Boolean)));
    const storedValue = cloneOnWrite ? safeCloneCacheValue(value) : value;
    const approxBytes =
      fullKey.length * 2 +
      tags.reduce((acc, t) => acc + t.length * 2 + 8, 32) +
      estimateCacheEntryBytes(storedValue);

    if (maxMemoryBytes !== null && approxBytes > maxMemoryBytes) {
      deleteInternal(fullKey, 'memory');
      evictions += 1;
      return;
    }

    if (entries.has(fullKey)) {
      deleteInternal(fullKey);
    }

    if (entries.size >= maxEntries || (maxMemoryBytes !== null && totalBytes + approxBytes > maxMemoryBytes)) {
      pruneExpired(now);
    }

    while (
      entries.size >= maxEntries ||
      (maxMemoryBytes !== null && entries.size > 0 && totalBytes + approxBytes > maxMemoryBytes)
    ) {
      const reason: TagCacheEvictionReason =
        maxMemoryBytes !== null && totalBytes + approxBytes > maxMemoryBytes ? 'memory' : 'lru';
      const lruKey = entries.keys().next().value;
      if (lruKey === undefined) break;
      deleteInternal(lruKey, reason);
      evictions += 1;
    }

    entries.set(fullKey, {
      fullKey,
      namespace,
      value: storedValue,
      tags,
      ttlMs,
      swrMs,
      approxBytes,
      createdAt: now,
      expiresAt,
      swrUntil,
    });
    totalBytes += approxBytes;

    for (const tag of tags) {
      let bucket = tagIndex.get(tag);
      if (!bucket) {
        bucket = new Set();
        tagIndex.set(tag, bucket);
      }
      bucket.add(fullKey);
    }
  }

  function set<T>(key: string, value: T, setOpts: TagCacheSetOptions = {}): void {
    const namespace = setOpts.namespace ?? 'default';
    bumpKeyEpoch(buildFullKey(key, namespace));
    writeEntry(key, value, setOpts);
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

    const rawNow =
      typeof getOpts.nowMs === 'number' && Number.isFinite(getOpts.nowMs)
        ? getOpts.nowMs
        : getNow();
    const now = typeof rawNow === 'number' && Number.isFinite(rawNow) ? rawNow : Date.now();
    const expired = rec.expiresAt !== null && now >= rec.expiresAt;
    if (expired) {
      const withinSwr = Boolean(getOpts.allowStale && rec.swrUntil !== null && now < rec.swrUntil);
      if (!withinSwr) {
        deleteInternal(fullKey, 'expired');
        misses += 1;
        return { hit: false, stale: false, tags: [] };
      }
      // LRU promote on read
      entries.delete(fullKey);
      entries.set(fullKey, rec);
      hits += 1;
      staleHits += 1;
      const outVal = cloneOnRead ? safeCloneCacheValue(rec.value) : rec.value;
      return { hit: true, value: outVal, stale: true, tags: [...rec.tags] };
    }

    if (ttlStrategy === 'sliding' && rec.ttlMs > 0) {
      rec.expiresAt = now + rec.ttlMs;
      rec.swrUntil = rec.swrMs > 0 ? rec.expiresAt + rec.swrMs : null;
    }

    // LRU promote on read
    entries.delete(fullKey);
    entries.set(fullKey, rec);
    hits += 1;
    const outVal = cloneOnRead ? safeCloneCacheValue(rec.value) : rec.value;
    return { hit: true, value: outVal, stale: false, tags: [...rec.tags] };
  }

  async function getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    opts: TagCacheSetOptions = {}
  ): Promise<{ value: T; source: 'hit' | 'swr' | 'miss' | 'deduped' }> {
    const namespace = opts.namespace ?? 'default';
    const fullKey = buildFullKey(key, namespace);
    const cached = get<T>(key, {
      namespace,
      allowStale: sanitizeFiniteNumber(opts.swrMs, 0, 0) > 0,
    });

    const refresh = (isBackground: boolean) => {
      const existingFlight = inflight.get(fullKey) as Promise<T> | undefined;
      if (existingFlight) return { promise: existingFlight, deduped: true };
      const epoch = fence.snap(fullKey);
      let promise: Promise<T>;
      promise = fetcher()
        .then((val) => {
          if (fence.ok(epoch, fullKey)) {
            writeEntry(key, val, opts);
            if (isBackground) revalidations += 1;
          }
          if (inflight.get(fullKey) === promise) {
            inflight.delete(fullKey);
          }
          return cloneOnRead ? safeCloneCacheValue(val) : val;
        })
        .catch((err) => {
          if (isBackground) revalidationErrors += 1;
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
      const bg = refresh(true).promise.then(
        () => undefined,
        () => undefined
      );
      pendingRevalidations.add(bg);
      void bg.finally(() => pendingRevalidations.delete(bg));
      return { value: cached.value as T, source: 'swr' };
    }

    const { promise, deduped } = refresh(false);
    const value = await promise;
    return { value, source: deduped ? 'deduped' : 'miss' };
  }

  function invalidateTag(tag: string): number {
    const bucket = tagIndex.get(tag);
    if (!bucket) return 0;
    const keysToRemove = Array.from(bucket);
    for (const fullKey of keysToRemove) {
      deleteInternal(fullKey, 'tag');
      bumpKeyEpoch(fullKey);
    }
    tagInvalidations += keysToRemove.length;
    return keysToRemove.length;
  }

  function invalidateNamespace(namespace: string): number {
    let removed = 0;
    for (const [fullKey, rec] of Array.from(entries.entries())) {
      if (rec.namespace === namespace) {
        if (deleteInternal(fullKey, 'namespace')) removed += 1;
        bumpKeyEpoch(fullKey);
      }
    }
    return removed;
  }

  function del(key: string, namespace = 'default'): boolean {
    const fullKey = buildFullKey(key, namespace);
    bumpKeyEpoch(fullKey);
    return deleteInternal(fullKey, 'manual');
  }

  function clear(): void {
    fence.bumpAll();
    entries.clear();
    tagIndex.clear();
    totalBytes = 0;
  }

  async function waitForRevalidations(): Promise<void> {
    while (pendingRevalidations.size > 0) {
      await Promise.all([...pendingRevalidations]);
    }
  }

  function getStats(): TagCacheStats {
    const totalLookups = hits + misses;
    return {
      entries: entries.size,
      maxEntries,
      hits,
      misses,
      staleHits,
      evictions,
      tagInvalidations,
      tagsTracked: tagIndex.size,
      memoryBytes: totalBytes,
      maxMemoryBytes,
      hitRate: totalLookups > 0 ? Number((hits / totalLookups).toFixed(4)) : 0,
      revalidations,
      revalidationErrors,
      inflight: inflight.size,
      lastPrunedAt,
    };
  }

  function inspect(limit = 50): CacheInspectReport {
    const safeLimit = sanitizeFiniteInt(limit, 50, 1);
    const rawNow = getNow();
    const now = typeof rawNow === 'number' && Number.isFinite(rawNow) ? rawNow : Date.now();
    const namespaces: Record<string, number> = {};
    const inspectedEntries: CacheInspectEntry[] = [];
    for (const rec of entries.values()) {
      if (!UNSAFE_STORE_KEYS.has(rec.namespace)) {
        const cur = hasOwn.call(namespaces, rec.namespace)
          ? namespaces[rec.namespace]
          : 0;
        safeDefineStoreProp(namespaces, rec.namespace, cur + 1);
      }
      if (inspectedEntries.length < safeLimit) {
        inspectedEntries.push({
          key: rec.fullKey,
          namespace: rec.namespace,
          tags: [...rec.tags],
          approxBytes: rec.approxBytes,
          ageMs: Math.max(0, now - rec.createdAt),
          expiresAt:
            rec.expiresAt !== null && Number.isFinite(rec.expiresAt)
              ? new Date(rec.expiresAt).toISOString()
              : null,
          stale: rec.expiresAt !== null && now >= rec.expiresAt,
        });
      }
    }
    const topTags = Array.from(tagIndex.entries())
      .map(([tag, setBucket]) => ({ tag, count: setBucket.size }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
    return {
      kind: 'tag-lru',
      stats: getStats() as unknown as Record<string, unknown>,
      namespaces,
      topTags,
      entries: inspectedEntries,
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
          ttlMs:
            typeof ttlSeconds === 'number' && Number.isFinite(ttlSeconds)
              ? Math.max(0, ttlSeconds * 1000)
              : defaultTtlMs,
        });
      },
      async del(key: string): Promise<boolean> {
        return del(key, namespace);
      },
      async has(key: string): Promise<boolean> {
        return get(key, { namespace }).hit;
      },
      async delByPrefix(prefix: string): Promise<number> {
        let removed = 0;
        const fullPrefix = buildFullKey(prefix, namespace);
        for (const fullKey of Array.from(entries.keys())) {
          if (fullKey.startsWith(fullPrefix)) {
            if (deleteInternal(fullKey, 'manual')) removed += 1;
            bumpKeyEpoch(fullKey);
          }
        }
        return removed;
      },
      async keys(pattern = '*'): Promise<string[]> {
        const nsPrefix = `${namespace}:`;
        return Array.from(entries.keys())
          .filter((k) => k.startsWith(nsPrefix))
          .map((k) => k.slice(nsPrefix.length))
          .filter((k) => (pattern === '*' ? true : k.startsWith(pattern.replace(/\*+$/, ''))));
      },
      async ping(): Promise<boolean> {
        return true;
      },
      getStats() {
        const s = getStats();
        return {
          provider: 'valdevra-tag-lru',
          entries: s.entries,
          hits: s.hits,
          misses: s.misses,
          evictions: s.evictions,
          memoryBytes: s.memoryBytes,
          maxEntries: s.maxEntries,
          ...(s.maxMemoryBytes !== null ? { maxMemoryBytes: s.maxMemoryBytes } : {}),
        };
      },
      async clear(): Promise<void> {
        invalidateNamespace(namespace);
      },
      close(): void {
        clear();
      },
    };
  }

  function close(): void {
    clear();
  }

  return {
    set,
    get,
    getOrSet,
    delete: del,
    invalidateTag,
    invalidateNamespace,
    pruneExpired,
    waitForRevalidations,
    clear,
    close,
    dispose: close,
    getStats,
    inspect,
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

export type TagCache = ReturnType<typeof createTagCache>;

interface DistributedCacheEnvelope<T> {
  __vwfCache: 1;
  value: T;
  tags: string[];
  tagVersions: Record<string, number>;
  nsVersion: number;
  createdAt: number;
  expiresAt: number | null;
  swrUntil: number | null;
}

export interface DistributedCacheOptions {
  adapter: CacheAdapter;
  namespace?: string;
  defaultTtlMs?: number;
  defaultSwrMs?: number;
  now?: () => number;
}

export interface DistributedCacheStats {
  provider: string;
  namespace: string;
  hits: number;
  misses: number;
  staleHits: number;
  writes: number;
  deletes: number;
  tagInvalidations: number;
  revalidations: number;
  revalidationErrors: number;
  inflight: number;
}

export function createDistributedCache(options: DistributedCacheOptions) {
  const adapter = options.adapter;
  const defaultNamespace = options.namespace ?? 'default';
  const defaultTtlMs = sanitizeFiniteNumber(options.defaultTtlMs, 60_000, 0);
  const defaultSwrMs = sanitizeFiniteNumber(options.defaultSwrMs, 0, 0);
  const getNow = options.now ?? (() => Date.now());

  const inflight = new Map<string, Promise<unknown>>();
  const pendingRevalidations = new Set<Promise<void>>();
  const fence = createEpochFence(inflight);

  let hits = 0;
  let misses = 0;
  let staleHits = 0;
  let writes = 0;
  let deletes = 0;
  let tagInvalidations = 0;
  let revalidations = 0;
  let revalidationErrors = 0;

  const entryKey = (namespace: string, key: string) => `entry:${namespace}:${key}`;
  const tagVerKey = (tag: string) => `__vwf_tag_ver__:${tag}`;
  const nsVerKey = (namespace: string) => `__vwf_ns_ver__:${namespace}`;

  const toVersionNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

  async function readVersionNumbers(keys: string[]): Promise<number[]> {
    if (keys.length === 0) return [];
    const vals =
      typeof adapter.mget === 'function'
        ? await adapter.mget<number>(keys)
        : await Promise.all(keys.map((k) => adapter.get<number>(k)));
    return vals.map(toVersionNum);
  }

  async function writeEnvelope<T>(key: string, value: T, setOpts: TagCacheSetOptions = {}): Promise<void> {
    const namespace = setOpts.namespace ?? defaultNamespace;
    const ttlMs = sanitizeFiniteNumber(setOpts.ttlMs, defaultTtlMs, 0);
    const swrMs = sanitizeFiniteNumber(setOpts.swrMs, defaultSwrMs, 0);
    const rawNow = getNow();
    const now = typeof rawNow === 'number' && Number.isFinite(rawNow) ? rawNow : Date.now();
    const expiresAt = ttlMs > 0 ? now + ttlMs : null;
    const swrUntil = expiresAt !== null && swrMs > 0 ? expiresAt + swrMs : null;
    const tags = Array.from(new Set((setOpts.tags ?? []).map((t) => t.trim()).filter(Boolean)));

    const verKeys = [nsVerKey(namespace), ...tags.map(tagVerKey)];
    const versions = await readVersionNumbers(verKeys);
    const nsVersion = versions[0] ?? 0;
    const tagVersions: Record<string, number> = {};
    tags.forEach((tag, idx) => {
      safeDefineStoreProp(tagVersions, tag, versions[idx + 1] ?? 0);
    });

    const envelope: DistributedCacheEnvelope<T> = {
      __vwfCache: 1,
      value,
      tags,
      tagVersions,
      nsVersion,
      createdAt: now,
      expiresAt,
      swrUntil,
    };

    const totalRetentionSec =
      expiresAt !== null
        ? Math.max(1, Math.ceil(((swrUntil ?? expiresAt) - now) / 1000))
        : undefined;
    await adapter.set(entryKey(namespace, key), envelope, totalRetentionSec);
    writes += 1;
  }

  async function set<T>(key: string, value: T, setOpts: TagCacheSetOptions = {}): Promise<void> {
    fence.bumpKey(entryKey(setOpts.namespace ?? defaultNamespace, key));
    await writeEnvelope(key, value, setOpts);
  }

  async function get<T = unknown>(
    key: string,
    getOpts: { namespace?: string; allowStale?: boolean; nowMs?: number } = {}
  ): Promise<TagCacheGetResult<T>> {
    const namespace = getOpts.namespace ?? defaultNamespace;
    const fullKey = entryKey(namespace, key);
    const env = await adapter.get<DistributedCacheEnvelope<T>>(fullKey);
    if (!env || env.__vwfCache !== 1 || !Array.isArray(env.tags)) {
      misses += 1;
      return { hit: false, stale: false, tags: [] };
    }

    const verKeys = [nsVerKey(namespace), ...env.tags.map(tagVerKey)];
    const currentVersions = await readVersionNumbers(verKeys);
    const currentNsVer = currentVersions[0] ?? 0;
    if (currentNsVer !== env.nsVersion) {
      await adapter.del(fullKey);
      misses += 1;
      return { hit: false, stale: false, tags: [] };
    }
    for (let i = 0; i < env.tags.length; i++) {
      const tag = env.tags[i];
      const storedVer =
        env.tagVersions &&
        typeof env.tagVersions === 'object' &&
        hasOwn.call(env.tagVersions, tag)
          ? env.tagVersions[tag]
          : 0;
      if ((currentVersions[i + 1] ?? 0) !== (storedVer ?? 0)) {
        await adapter.del(fullKey);
        misses += 1;
        return { hit: false, stale: false, tags: [] };
      }
    }

    const rawNow =
      typeof getOpts.nowMs === 'number' && Number.isFinite(getOpts.nowMs)
        ? getOpts.nowMs
        : getNow();
    const now = typeof rawNow === 'number' && Number.isFinite(rawNow) ? rawNow : Date.now();
    const expired = env.expiresAt !== null && now >= env.expiresAt;
    if (expired) {
      const withinSwr = Boolean(getOpts.allowStale && env.swrUntil !== null && now < env.swrUntil);
      if (!withinSwr) {
        await adapter.del(fullKey);
        misses += 1;
        return { hit: false, stale: false, tags: [] };
      }
      hits += 1;
      staleHits += 1;
      return { hit: true, value: env.value, stale: true, tags: [...env.tags] };
    }

    hits += 1;
    return { hit: true, value: env.value, stale: false, tags: [...env.tags] };
  }

  async function getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    opts: TagCacheSetOptions = {}
  ): Promise<{ value: T; source: 'hit' | 'swr' | 'miss' | 'deduped' }> {
    const namespace = opts.namespace ?? defaultNamespace;
    const fullKey = entryKey(namespace, key);
    const epoch = fence.snap(fullKey, namespace);
    const cached = await get<T>(key, {
      namespace,
      allowStale: sanitizeFiniteNumber(opts.swrMs, defaultSwrMs, 0) > 0,
    });

    const refresh = (isBackground: boolean) => {
      const existingFlight = inflight.get(fullKey) as Promise<T> | undefined;
      if (existingFlight) return { promise: existingFlight, deduped: true };
      let promise: Promise<T>;
      promise = fetcher()
        .then(async (val) => {
          if (fence.ok(epoch, fullKey, namespace)) {
            await writeEnvelope(key, val, opts);
            if (isBackground) revalidations += 1;
          }
          if (inflight.get(fullKey) === promise) inflight.delete(fullKey);
          return val;
        })
        .catch((err) => {
          if (isBackground) revalidationErrors += 1;
          if (inflight.get(fullKey) === promise) inflight.delete(fullKey);
          throw err;
        });
      inflight.set(fullKey, promise);
      return { promise, deduped: false };
    };

    if (cached.hit && !cached.stale) {
      return { value: cached.value as T, source: 'hit' };
    }
    if (cached.hit && cached.stale) {
      const bg = refresh(true).promise.then(
        () => undefined,
        () => undefined
      );
      pendingRevalidations.add(bg);
      void bg.finally(() => pendingRevalidations.delete(bg));
      return { value: cached.value as T, source: 'swr' };
    }

    const { promise, deduped } = refresh(false);
    const value = await promise;
    return { value, source: deduped ? 'deduped' : 'miss' };
  }

  async function del(key: string, namespace = defaultNamespace): Promise<boolean> {
    const fullKey = entryKey(namespace, key);
    fence.bumpKey(fullKey);
    const removed = await adapter.del(fullKey);
    if (removed) deletes += 1;
    return removed;
  }

  async function invalidateTag(tag: string): Promise<number> {
    const clean = tag.trim();
    if (!clean) return 0;
    fence.bumpAll(false);
    const vk = tagVerKey(clean);
    const cur = toVersionNum(await adapter.get<number>(vk));
    await adapter.set(vk, cur + 1);
    tagInvalidations += 1;
    return cur + 1;
  }

  async function invalidateNamespace(namespace = defaultNamespace): Promise<number> {
    const nsPrefix = `entry:${namespace}:`;
    fence.bumpNs(namespace, nsPrefix);
    const nvk = nsVerKey(namespace);
    const cur = toVersionNum(await adapter.get<number>(nvk));
    await adapter.set(nvk, cur + 1);
    if (typeof adapter.delByPrefix === 'function') {
      return await adapter.delByPrefix(nsPrefix);
    }
    return 1;
  }

  async function clear(): Promise<void> {
    fence.bumpAll();
    if (typeof adapter.clear === 'function') {
      await adapter.clear();
    } else if (typeof adapter.delByPrefix === 'function') {
      await adapter.delByPrefix('entry:');
    }
  }

  async function waitForRevalidations(): Promise<void> {
    while (pendingRevalidations.size > 0) {
      await Promise.all([...pendingRevalidations]);
    }
  }

  function getStats(): DistributedCacheStats {
    return {
      provider: adapter.provider,
      namespace: defaultNamespace,
      hits,
      misses,
      staleHits,
      writes,
      deletes,
      tagInvalidations,
      revalidations,
      revalidationErrors,
      inflight: inflight.size,
    };
  }

  async function inspect(): Promise<CacheInspectReport> {
    const adapterKeys =
      typeof adapter.keys === 'function' ? await adapter.keys('entry:*') : [];
    const namespaces: Record<string, number> = {};
    for (const k of adapterKeys) {
      const rest = k.startsWith('entry:') ? k.slice(6) : k;
      const ns = rest.split(':')[0] || 'default';
      if (!UNSAFE_STORE_KEYS.has(ns)) {
        const cur = hasOwn.call(namespaces, ns) ? namespaces[ns] : 0;
        safeDefineStoreProp(namespaces, ns, cur + 1);
      }
    }
    return {
      kind: 'distributed',
      stats: {
        ...getStats(),
        ...(typeof adapter.getStats === 'function' ? { backend: adapter.getStats() } : {}),
      },
      namespaces,
      topTags: [],
      entries: adapterKeys.slice(0, 50).map((k) => {
        const rest = k.startsWith('entry:') ? k.slice(6) : k;
        const ns = rest.split(':')[0] || 'default';
        return {
          key: k,
          namespace: ns,
          tags: [],
          approxBytes: 0,
          ageMs: 0,
          expiresAt: null,
          stale: false,
        };
      }),
    };
  }

  async function ping(): Promise<boolean> {
    if (typeof adapter.ping === 'function') {
      return await adapter.ping();
    }
    const probeKey = `__vwf_ping_${Date.now()}`;
    await adapter.set(probeKey, 1, 5);
    await adapter.del(probeKey);
    return true;
  }

  async function close(): Promise<void> {
    inflight.clear();
    if (typeof adapter.close === 'function') {
      await adapter.close();
    }
  }

  return {
    provider: adapter.provider,
    set,
    get,
    getOrSet,
    delete: del,
    invalidateTag,
    invalidateNamespace,
    waitForRevalidations,
    clear,
    ping,
    close,
    dispose: close,
    getStats,
    inspect,
  };
}

export type DistributedCache = ReturnType<typeof createDistributedCache>;

export interface TieredCacheOptions {
  l1?: TagCache;
  l1Options?: TagCacheOptions;
  l2: CacheAdapter | DistributedCache;
  l1TtlMs?: number;
  namespace?: string;
}

export interface TieredCacheStats {
  l1Hits: number;
  l2Hits: number;
  misses: number;
  writes: number;
  invalidations: number;
  l1: TagCacheStats;
  l2: Record<string, unknown>;
}

function isDistributedCacheInstance(
  target: CacheAdapter | DistributedCache
): target is DistributedCache {
  return 'getOrSet' in target && 'invalidateTag' in target;
}

export function createTieredCache(options: TieredCacheOptions) {
  const l1 = options.l1 ?? createTagCache(options.l1Options);
  const ownsL1 = !options.l1;
  const l2 = isDistributedCacheInstance(options.l2)
    ? options.l2
    : createDistributedCache({ adapter: options.l2, namespace: options.namespace });
  const defaultNamespace = options.namespace ?? 'default';
  const defaultL1TtlMs =
    typeof options.l1TtlMs === 'number' && Number.isFinite(options.l1TtlMs) && options.l1TtlMs >= 0
      ? options.l1TtlMs
      : undefined;

  const inflight = new Map<string, Promise<unknown>>();
  const fence = createEpochFence(inflight);
  let l1Hits = 0;
  let l2Hits = 0;
  let misses = 0;
  let writes = 0;
  let invalidations = 0;

  async function writeBoth<T>(key: string, value: T, opts: TagCacheSetOptions = {}): Promise<void> {
    const namespace = opts.namespace ?? defaultNamespace;
    const optTtl =
      typeof opts.ttlMs === 'number' && Number.isFinite(opts.ttlMs) && opts.ttlMs >= 0
        ? opts.ttlMs
        : undefined;
    const effectiveL1TtlMs =
      defaultL1TtlMs !== undefined
        ? defaultL1TtlMs > 0
          ? optTtl !== undefined && optTtl > 0
            ? Math.min(optTtl, defaultL1TtlMs)
            : defaultL1TtlMs
          : 0
        : undefined;
    const l1Opts: TagCacheSetOptions = {
      ...opts,
      namespace,
      ...(effectiveL1TtlMs !== undefined ? { ttlMs: effectiveL1TtlMs } : {}),
    };
    l1.set(key, value, l1Opts);
    await l2.set(key, value, { ...opts, namespace });
    writes += 1;
  }

  async function set<T>(key: string, value: T, opts: TagCacheSetOptions = {}): Promise<void> {
    fence.bumpKey(`${opts.namespace ?? defaultNamespace}:${key}`);
    await writeBoth(key, value, opts);
  }

  async function get<T = unknown>(
    key: string,
    opts: { namespace?: string; allowStale?: boolean } = {}
  ): Promise<{ hit: boolean; value?: T; tier?: 'l1' | 'l2'; stale: boolean; tags: string[] }> {
    const namespace = opts.namespace ?? defaultNamespace;
    const res1 = l1.get<T>(key, { namespace, allowStale: opts.allowStale });
    if (res1.hit && !res1.stale) {
      l1Hits += 1;
      return { hit: true, value: res1.value, tier: 'l1', stale: false, tags: res1.tags };
    }

    const flightKey = `${namespace}:${key}`;
    const readEpoch = fence.snap(flightKey, namespace);
    const res2 = await l2.get<T>(key, { namespace, allowStale: opts.allowStale });
    if (res2.hit) {
      l2Hits += 1;
      if (!res2.stale && fence.ok(readEpoch, flightKey, namespace)) {
        l1.set(key, res2.value, {
          namespace,
          tags: res2.tags,
          ...(defaultL1TtlMs !== undefined ? { ttlMs: defaultL1TtlMs } : {}),
        });
      }
      return { hit: true, value: res2.value, tier: 'l2', stale: res2.stale, tags: res2.tags };
    }

    if (res1.hit && res1.stale) {
      l1Hits += 1;
      return { hit: true, value: res1.value, tier: 'l1', stale: true, tags: res1.tags };
    }

    misses += 1;
    return { hit: false, stale: false, tags: [] };
  }

  async function getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    opts: TagCacheSetOptions = {}
  ): Promise<{ value: T; source: 'l1' | 'l2' | 'miss' | 'deduped' }> {
    const namespace = opts.namespace ?? defaultNamespace;
    const flightKey = `${namespace}:${key}`;
    const epoch = fence.snap(flightKey, namespace);
    const res = await get<T>(key, {
      namespace,
      allowStale: sanitizeFiniteNumber(opts.swrMs, 0, 0) > 0,
    });
    if (res.hit && !res.stale) {
      return { value: res.value as T, source: res.tier ?? 'l1' };
    }

    const existing = inflight.get(flightKey) as Promise<T> | undefined;
    if (existing) {
      const value = await existing;
      return { value, source: 'deduped' };
    }

    let task: Promise<T>;
    task = fetcher()
      .then(async (val) => {
        if (fence.ok(epoch, flightKey, namespace)) {
          await writeBoth(key, val, { ...opts, namespace });
        }
        if (inflight.get(flightKey) === task) inflight.delete(flightKey);
        return val;
      })
      .catch((err) => {
        if (inflight.get(flightKey) === task) inflight.delete(flightKey);
        throw err;
      });
    inflight.set(flightKey, task);
    const value = await task;
    return { value, source: 'miss' };
  }

  async function del(key: string, namespace = defaultNamespace): Promise<boolean> {
    fence.bumpKey(`${namespace}:${key}`);
    const r1 = l1.delete(key, namespace);
    const r2 = await l2.delete(key, namespace);
    invalidations += 1;
    return r1 || r2;
  }

  async function invalidateTag(tag: string): Promise<{ l1Count: number; l2Version: number }> {
    fence.bumpAll(false);
    const l1Count = l1.invalidateTag(tag);
    const l2Version = await l2.invalidateTag(tag);
    invalidations += 1;
    return { l1Count, l2Version };
  }

  async function invalidateNamespace(namespace = defaultNamespace): Promise<void> {
    fence.bumpNs(namespace, `${namespace}:`);
    l1.invalidateNamespace(namespace);
    await l2.invalidateNamespace(namespace);
    invalidations += 1;
  }

  async function clear(): Promise<void> {
    fence.bumpAll();
    l1.clear();
    await l2.clear();
  }

  function getStats(): TieredCacheStats {
    return {
      l1Hits,
      l2Hits,
      misses,
      writes,
      invalidations,
      l1: l1.getStats(),
      l2: l2.getStats() as unknown as Record<string, unknown>,
    };
  }

  async function inspect(): Promise<CacheInspectReport> {
    const l1Report = l1.inspect();
    return {
      kind: 'tiered',
      stats: getStats() as unknown as Record<string, unknown>,
      namespaces: l1Report.namespaces,
      topTags: l1Report.topTags,
      entries: l1Report.entries,
    };
  }

  async function ping(): Promise<boolean> {
    return await l2.ping();
  }

  async function close(): Promise<void> {
    inflight.clear();
    if (ownsL1) l1.close();
    await l2.close();
  }

  return {
    l1,
    l2,
    set,
    get,
    getOrSet,
    delete: del,
    invalidateTag,
    invalidateNamespace,
    clear,
    ping,
    close,
    dispose: close,
    getStats,
    inspect,
  };
}

export type TieredCache = ReturnType<typeof createTieredCache>;

export interface RequestCacheOptions {
  maxEntries?: number;
  cloneValues?: boolean;
}

export interface RequestCacheStats {
  entries: number;
  hits: number;
  misses: number;
  deduped: number;
  inflight: number;
}

export function createRequestCache(options: RequestCacheOptions = {}) {
  const maxEntries = sanitizeFiniteInt(options.maxEntries, 250, 10);
  const cloneValues = options.cloneValues ?? false;
  const cache = new Map<string, unknown>();
  const inflight = new Map<string, Promise<unknown>>();
  const fence = createEpochFence(inflight);
  let hits = 0;
  let misses = 0;
  let deduped = 0;

  const normalizeKey = (keyOrParts: string | ReadonlyArray<CacheKeyPart>): string =>
    typeof keyOrParts === 'string' ? keyOrParts : buildCacheKey(keyOrParts);

  const deliver = <T>(val: T): T => (cloneValues ? safeCloneCacheValue(val) : val);

  function writeInternal<T>(key: string, value: T): void {
    if (!cache.has(key) && cache.size >= maxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, deliver(value));
  }

  function set<T>(keyOrParts: string | ReadonlyArray<CacheKeyPart>, value: T): void {
    const key = normalizeKey(keyOrParts);
    fence.bumpKey(key);
    writeInternal(key, value);
  }

  function get<T = unknown>(keyOrParts: string | ReadonlyArray<CacheKeyPart>): T | undefined {
    const key = normalizeKey(keyOrParts);
    if (!cache.has(key)) {
      misses += 1;
      return undefined;
    }
    hits += 1;
    return deliver(cache.get(key) as T);
  }

  function has(keyOrParts: string | ReadonlyArray<CacheKeyPart>): boolean {
    return cache.has(normalizeKey(keyOrParts));
  }

  function del(keyOrParts: string | ReadonlyArray<CacheKeyPart>): boolean {
    const key = normalizeKey(keyOrParts);
    fence.bumpKey(key);
    return cache.delete(key);
  }

  async function getOrCompute<T>(
    keyOrParts: string | ReadonlyArray<CacheKeyPart>,
    loader: () => Promise<T> | T
  ): Promise<{ value: T; source: 'hit' | 'deduped' | 'miss' }> {
    const key = normalizeKey(keyOrParts);
    if (cache.has(key)) {
      hits += 1;
      return { value: deliver(cache.get(key) as T), source: 'hit' };
    }
    const existing = inflight.get(key) as Promise<T> | undefined;
    if (existing) {
      deduped += 1;
      return { value: deliver(await existing), source: 'deduped' };
    }
    misses += 1;
    const epoch = fence.snap(key);
    let promise: Promise<T>;
    promise = Promise.resolve()
      .then(() => loader())
      .then((val) => {
        if (fence.ok(epoch, key)) writeInternal(key, val);
        if (inflight.get(key) === promise) inflight.delete(key);
        return deliver(val);
      })
      .catch((err) => {
        if (inflight.get(key) === promise) inflight.delete(key);
        throw err;
      });
    inflight.set(key, promise);
    return { value: await promise, source: 'miss' };
  }

  function clear(): void {
    fence.bumpAll();
    cache.clear();
  }

  return {
    get,
    set,
    has,
    delete: del,
    getOrCompute,
    clear,
    dispose: clear,
    getStats: (): RequestCacheStats => ({
      entries: cache.size,
      hits,
      misses,
      deduped,
      inflight: inflight.size,
    }),
  };
}

export type RequestCache = ReturnType<typeof createRequestCache>;

export type CacheRegistryTarget = TagCache | DistributedCache | TieredCache | CacheAdapter;

export type CacheHealthStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface CacheHealthOptions {
  name?: string;
  pingTimeoutMs?: number;
  maxMemoryRatio?: number;
  maxEntryRatio?: number;
}

export interface CacheHealthReport {
  name: string;
  provider: string;
  status: CacheHealthStatus;
  ok: boolean;
  latencyMs: number;
  entries?: number;
  memoryBytes?: number;
  hitRate?: number;
  detail?: string;
}

export async function checkCacheHealth(
  target: CacheRegistryTarget,
  options: CacheHealthOptions = {}
): Promise<CacheHealthReport> {
  const name = options.name ?? 'cache';
  const pingTimeoutMs = sanitizeSafeTimerDelay(options.pingTimeoutMs, 2000, 10);
  const maxMemoryRatio = sanitizeFiniteNumber(options.maxMemoryRatio, 0.9, 0.01);
  const maxEntryRatio = sanitizeFiniteNumber(options.maxEntryRatio, 0.95, 0.01);

  const start = performance.now();
  const provider =
    'provider' in target && typeof target.provider === 'string'
      ? target.provider
      : 'asCacheAdapter' in target
      ? 'valdevra-tag-lru'
      : 'l1' in target
      ? 'tiered'
      : 'custom';

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const pingPromise =
      'ping' in target && typeof target.ping === 'function'
        ? target.ping()
        : Promise.resolve(true);

    const alive = await Promise.race<boolean>([
      Promise.resolve(pingPromise),
      new Promise<boolean>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Cache ping timed out after ${pingTimeoutMs}ms`)), pingTimeoutMs);
      }),
    ]);

    if (!alive) {
      return {
        name,
        provider,
        status: 'unhealthy',
        ok: false,
        latencyMs: Number((performance.now() - start).toFixed(2)),
        detail: 'Cache backend ping returned false',
      };
    }

    const stats =
      'getStats' in target && typeof target.getStats === 'function'
        ? (target.getStats() as unknown as Record<string, unknown>)
        : {};

    const entries = typeof stats.entries === 'number' ? stats.entries : undefined;
    const maxEntries = typeof stats.maxEntries === 'number' ? stats.maxEntries : undefined;
    const memoryBytes = typeof stats.memoryBytes === 'number' ? stats.memoryBytes : undefined;
    const maxMemoryBytes =
      typeof stats.maxMemoryBytes === 'number' ? stats.maxMemoryBytes : undefined;
    const hitRate = typeof stats.hitRate === 'number' ? stats.hitRate : undefined;

    let status: CacheHealthStatus = 'healthy';
    let detail = 'Cache nominal';

    if (
      memoryBytes !== undefined &&
      maxMemoryBytes !== undefined &&
      maxMemoryBytes > 0 &&
      memoryBytes / maxMemoryBytes >= maxMemoryRatio
    ) {
      status = 'degraded';
      detail = `Memory saturation ${(memoryBytes / maxMemoryBytes * 100).toFixed(1)}%`;
    } else if (
      entries !== undefined &&
      maxEntries !== undefined &&
      maxEntries > 0 &&
      entries / maxEntries >= maxEntryRatio
    ) {
      status = 'degraded';
      detail = `Entry saturation ${(entries / maxEntries * 100).toFixed(1)}%`;
    }

    return {
      name,
      provider,
      status,
      ok: true,
      latencyMs: Number((performance.now() - start).toFixed(2)),
      ...(entries !== undefined ? { entries } : {}),
      ...(memoryBytes !== undefined ? { memoryBytes } : {}),
      ...(hitRate !== undefined ? { hitRate } : {}),
      detail,
    };
  } catch (err) {
    return {
      name,
      provider,
      status: 'unhealthy',
      ok: false,
      latencyMs: Number((performance.now() - start).toFixed(2)),
      detail: err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createCacheHealthProbe(
  target: CacheRegistryTarget,
  options: CacheHealthOptions = {}
) {
  return async () => {
    const report = await checkCacheHealth(target, options);
    return {
      ok: report.ok,
      detail: `${report.status}: ${report.detail ?? report.provider} (${report.latencyMs}ms)`,
    };
  };
}

export interface CacheRegistry {
  register<T extends CacheRegistryTarget>(name: string, cache: T): CacheRegistry;
  get<T extends CacheRegistryTarget = CacheRegistryTarget>(name?: string): T | undefined;
  require<T extends CacheRegistryTarget = CacheRegistryTarget>(name?: string): T;
  has(name: string): boolean;
  list(): string[];
  setDefault(name: string): void;
  unregister(name: string): boolean;
  invalidateTagAll(tag: string): Promise<Record<string, unknown>>;
  pruneAll(nowMs?: number): number;
  inspectAll(): Promise<Record<string, unknown>>;
  checkAllHealth(options?: Omit<CacheHealthOptions, 'name'>): Promise<{
    status: CacheHealthStatus;
    ok: boolean;
    caches: Record<string, CacheHealthReport>;
  }>;
  closeAll(): Promise<void>;
  dispose(): Promise<void>;
}

export function createCacheRegistry(): CacheRegistry {
  const caches = new Map<string, CacheRegistryTarget>();
  let defaultName: string | undefined;

  const resolveKey = (name?: string) => name ?? defaultName;

  async function closeAll(): Promise<void> {
    const list = Array.from(caches.values());
    caches.clear();
    defaultName = undefined;
    let firstError: unknown;
    let hasError = false;
    for (const c of list) {
      if ('close' in c && typeof c.close === 'function') {
        try {
          await c.close();
        } catch (err) {
          if (!hasError) {
            firstError = err;
            hasError = true;
          }
        }
      }
    }
    if (hasError) {
      throw firstError;
    }
  }

  const registry: CacheRegistry = {
    register<T extends CacheRegistryTarget>(name: string, cache: T): CacheRegistry {
      const clean = name.trim();
      if (!clean || UNSAFE_STORE_KEYS.has(clean)) {
        throw new Error('Cache name must be non-empty and safe');
      }
      caches.set(clean, cache);
      if (!defaultName) defaultName = clean;
      return registry;
    },
    get<T extends CacheRegistryTarget = CacheRegistryTarget>(name?: string): T | undefined {
      const resolved = resolveKey(name);
      return resolved ? (caches.get(resolved) as T | undefined) : undefined;
    },
    require<T extends CacheRegistryTarget = CacheRegistryTarget>(name?: string): T {
      const resolved = resolveKey(name);
      const found = resolved ? caches.get(resolved) : undefined;
      if (!found) {
        throw new Error(`Cache "${resolved ?? '(none)'}" is not registered`);
      }
      return found as T;
    },
    has: (name: string) => caches.has(name),
    list: () => Array.from(caches.keys()),
    setDefault: (name: string) => {
      if (!caches.has(name)) {
        throw new Error(`Cannot set default cache "${name}": not registered`);
      }
      defaultName = name;
    },
    unregister: (name: string) => {
      const existed = caches.delete(name);
      if (defaultName === name) {
        defaultName = caches.keys().next().value;
      }
      return existed;
    },
    async invalidateTagAll(tag: string): Promise<Record<string, unknown>> {
      const out: Record<string, unknown> = {};
      for (const [name, c] of caches.entries()) {
        if ('invalidateTag' in c && typeof c.invalidateTag === 'function') {
          safeDefineStoreProp(out, name, await c.invalidateTag(tag));
        }
      }
      return out;
    },
    pruneAll(nowMs?: number): number {
      let total = 0;
      for (const c of caches.values()) {
        if ('pruneExpired' in c && typeof c.pruneExpired === 'function') {
          total += c.pruneExpired(nowMs);
        }
      }
      return total;
    },
    async inspectAll(): Promise<Record<string, unknown>> {
      const out: Record<string, unknown> = {};
      for (const [name, c] of caches.entries()) {
        if ('inspect' in c && typeof c.inspect === 'function') {
          safeDefineStoreProp(out, name, await c.inspect());
        } else if ('getStats' in c && typeof c.getStats === 'function') {
          safeDefineStoreProp(out, name, c.getStats());
        } else {
          safeDefineStoreProp(out, name, { provider: 'provider' in c ? c.provider : 'custom' });
        }
      }
      return out;
    },
    async checkAllHealth(options: Omit<CacheHealthOptions, 'name'> = {}) {
      const reportMap: Record<string, CacheHealthReport> = {};
      let overall: CacheHealthStatus = 'healthy';
      for (const [name, c] of caches.entries()) {
        const rep = await checkCacheHealth(c, { ...options, name });
        safeDefineStoreProp(reportMap, name, rep);
        if (rep.status === 'unhealthy') overall = 'unhealthy';
        else if (rep.status === 'degraded' && overall === 'healthy') overall = 'degraded';
      }
      return {
        status: overall,
        ok: overall !== 'unhealthy',
        caches: reportMap,
      };
    },
    closeAll,
    dispose: closeAll,
  };
  return registry;
}
