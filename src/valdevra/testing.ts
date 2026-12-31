import type { AdapterTestCaseResult, TestRunnerAdapter } from './adapters.ts';
import { UNSAFE_KEYS } from './htmlInternals.ts';
import { formatErrorMessage, own, sanitizeSafeTimeoutMs, setOwn, toSafeString } from './runtimeInternals.ts';
import {
  h,
  mountView,
  renderViewToString,
  type ComponentType,
  type DomDocumentAdapter,
  type DomElementLike,
  type DomTextLike,
  type MountedViewHandle,
  type ValdevraElement,
} from './view.ts';
import {
  auditAccessibilityHtml,
  auditSeoMetadata,
  extractSeoMetadataFromHtml,
  type A11yAuditReport,
  type SeoAuditReport,
  type SeoPageMetadata,
} from './seoA11y.ts';

// ---------------------------------------------------------------------------
// 1. Types & Contracts
// ---------------------------------------------------------------------------

export type TestCaseStatus = 'passed' | 'failed' | 'skipped' | 'todo';

export interface TestCaseResult {
  name: string;
  status: TestCaseStatus;
  durationMs: number;
  error?: string;
  tags?: string[];
}

export interface TestRunReport {
  suiteName: string;
  passed: number;
  failed: number;
  skipped: number;
  todo: number;
  totalDurationMs: number;
  cases: TestCaseResult[];
}

export interface TestSuiteBatchReport {
  totalSuites: number;
  totalPassed: number;
  totalFailed: number;
  totalSkipped: number;
  totalTodo: number;
  totalDurationMs: number;
  reports: TestRunReport[];
}

export type TestCleanupHook = () => Promise<void> | void;

export interface TestContext {
  readonly testName: string;
  readonly signal: AbortSignal;
  readonly onTestFinished: (hook: TestCleanupHook) => void;
  readonly expect: typeof expect;
}

export type TestCaseFn = (ctx: TestContext) => Promise<void> | void;

export interface TestCaseOptions {
  timeoutMs?: number;
  tags?: string[];
}

export interface TestSuiteOptions {
  defaultTimeoutMs?: number;
  snapshotStore?: SnapshotStore;
}

export interface TestRunOptions {
  filter?: string | RegExp;
  tag?: string;
  bail?: boolean;
  snapshotStore?: SnapshotStore;
}

export type SpyResultRecord<TResult> =
  | { type: 'return'; value: TResult }
  | { type: 'throw'; value: unknown };

export interface SpyState<TArgs extends unknown[] = unknown[], TResult = unknown> {
  calls: TArgs[];
  results: Array<SpyResultRecord<TResult>>;
  lastCall: TArgs | undefined;
  invocationCallOrder: number[];
}

export interface SpyFunction<TArgs extends unknown[] = unknown[], TResult = unknown> {
  (...args: TArgs): TResult;
  readonly mock: SpyState<TArgs, TResult>;
  mockImplementation(impl: (...args: TArgs) => TResult): SpyFunction<TArgs, TResult>;
  mockImplementationOnce(impl: (...args: TArgs) => TResult): SpyFunction<TArgs, TResult>;
  mockReturnValue(value: TResult): SpyFunction<TArgs, TResult>;
  mockReturnValueOnce(value: TResult): SpyFunction<TArgs, TResult>;
  mockResolvedValue<U = Awaited<TResult>>(value: U): SpyFunction<TArgs, TResult>;
  mockRejectedValue(reason: unknown): SpyFunction<TArgs, TResult>;
  mockClear(): SpyFunction<TArgs, TResult>;
  mockReset(): SpyFunction<TArgs, TResult>;
  mockRestore(): void;
}

export interface SnapshotStoreOptions {
  updateSnapshots?: boolean;
  initial?: Record<string, string>;
}

export interface SnapshotMatchResult {
  matched: boolean;
  name: string;
  expected?: string;
  received: string;
  created?: boolean;
  updated?: boolean;
}

export interface SnapshotStoreStats {
  total: number;
  matched: number;
  created: number;
  updated: number;
  mismatched: number;
}

export interface SnapshotStore {
  match(name: string, value: unknown): SnapshotMatchResult;
  get(name: string): string | undefined;
  has(name: string): boolean;
  set(name: string, serialized: string): void;
  delete(name: string): boolean;
  clear(): void;
  exportJson(): string;
  importJson(json: string): void;
  getStats(): SnapshotStoreStats;
}

export interface FakeClock {
  now(): number;
  date(): Date;
  setSystemTime(dateOrMs: number | Date): void;
  tick(ms: number): number;
  tickAsync(ms: number): Promise<number>;
  runAllTimers(maxSteps?: number): number;
  setTimeout(cb: (...args: unknown[]) => void, delayMs?: number, ...args: unknown[]): number;
  clearTimeout(id: number): void;
  setInterval(cb: (...args: unknown[]) => void, intervalMs: number, ...args: unknown[]): number;
  clearInterval(id: number): void;
  pendingTimersCount(): number;
  install(): FakeClock;
  uninstall(): void;
  isInstalled(): boolean;
}

export interface TestFixtureOptions<T> {
  setup: () => Promise<T> | T;
  teardown?: (resource: T) => Promise<void> | void;
}

export interface TestFixture<T> {
  use<R>(run: (resource: T) => Promise<R> | R): Promise<R>;
}

export interface ExpectAccessibleOptions {
  allowWarnings?: boolean;
  ignoreCodes?: readonly string[];
  minScore?: number;
}

export interface ExpectSeoOptions {
  allowWarnings?: boolean;
  ignoreCodes?: readonly string[];
  minScore?: number;
  meta?: SeoPageMetadata;
}

// ---------------------------------------------------------------------------
// 2. Deterministic Value Formatting & Deep Structural Equality
// ---------------------------------------------------------------------------

const SPY_MARKER = Symbol.for('valdevra.testing.spy');
const stripGy = (re: RegExp): RegExp => new RegExp(re.source, re.flags.replace(/[gy]/g, ''));
const isUnsafeKey = (k: string): boolean => UNSAFE_KEYS.has(k);

let activeSnapshotContext: { store: SnapshotStore; testName: string; counter: number } | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isPlainOrCustomObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return (
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof RegExp) &&
    !(value instanceof Map) &&
    !(value instanceof Set) &&
    !(value instanceof Error) &&
    !ArrayBuffer.isView(value)
  );
}

export function serializeSnapshotValue(value: unknown, indent = 0, seen = new WeakSet<object>()): string {
  const pad = ' '.repeat(indent);
  const childPad = ' '.repeat(indent + 2);

  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'bigint') return `${value.toString()}n`;
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;

  if (typeof value === 'object') {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);

    try {
      if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? 'Date(Invalid)' : `Date(${value.toISOString()})`;
      }
      if (value instanceof RegExp) {
        return value.toString();
      }
      if (value instanceof Error) {
        return `${value.name}(${JSON.stringify(value.message)})`;
      }
      if (ArrayBuffer.isView(value)) {
        const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
        return `${value.constructor?.name ?? 'TypedArray'}[${Array.from(bytes).join(', ')}]`;
      }
      if (Array.isArray(value)) {
        if (value.length === 0) return '[]';
        const items = value.map((item) => `${childPad}${serializeSnapshotValue(item, indent + 2, seen)}`);
        return `[\n${items.join(',\n')}\n${pad}]`;
      }
      if (value instanceof Set) {
        if (value.size === 0) return 'Set {}';
        const items = Array.from(value.values()).map(
          (item) => `${childPad}${serializeSnapshotValue(item, indent + 2, seen)}`
        );
        return `Set {\n${items.join(',\n')}\n${pad}}`;
      }
      if (value instanceof Map) {
        if (value.size === 0) return 'Map {}';
        const entries = Array.from(value.entries()).map(
          ([k, v]) =>
            `${childPad}${serializeSnapshotValue(k, indent + 2, seen)} => ${serializeSnapshotValue(v, indent + 2, seen)}`
        );
        return `Map {\n${entries.join(',\n')}\n${pad}}`;
      }

      const keys = Object.keys(value as Record<string, unknown>).sort();
      if (keys.length === 0) return '{}';
      const lines = keys.map(
        (k) =>
          `${childPad}${JSON.stringify(k)}: ${serializeSnapshotValue(
            (value as Record<string, unknown>)[k],
            indent + 2,
            seen
          )}`
      );
      return `{\n${lines.join(',\n')}\n${pad}}`;
    } finally {
      seen.delete(value);
    }
  }

  return toSafeString(value, '[Unserializable]');
}

function formatShort(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) {
    return Object.is(value, -0) ? '-0' : String(value);
  }
  return serializeSnapshotValue(value, 0).replace(/\s+/g, ' ').slice(0, 220);
}

function deepEqualInternal(
  a: unknown,
  b: unknown,
  strict: boolean,
  seen: Map<object, object>
): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }

  if (seen.get(a) === b) return true;
  seen.set(a, b);

  if (strict && Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) {
    return false;
  }

  if (a instanceof Date && b instanceof Date) {
    return Object.is(a.getTime(), b.getTime());
  }
  if (a instanceof Date || b instanceof Date) return false;

  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }
  if (a instanceof RegExp || b instanceof RegExp) return false;

  if (a instanceof Error && b instanceof Error) {
    return a.name === b.name && a.message === b.message;
  }
  if (a instanceof Error || b instanceof Error) return false;

  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    if (a.constructor !== b.constructor || a.byteLength !== b.byteLength) return false;
    const va = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const vb = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < va.length; i++) {
      if (va[i] !== vb[i]) return false;
    }
    return true;
  }
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) return false;

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqualInternal(a[i], b[i], strict, seen)) return false;
    }
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) return false;

  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    const bValues = Array.from(b.values());
    const used = new Array<boolean>(bValues.length).fill(false);
    for (const aVal of a.values()) {
      let found = false;
      for (let i = 0; i < bValues.length; i++) {
        if (!used[i] && deepEqualInternal(aVal, bValues[i], strict, new Map(seen))) {
          used[i] = true;
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  if (a instanceof Set || b instanceof Set) return false;

  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    const bEntries = Array.from(b.entries());
    const used = new Array<boolean>(bEntries.length).fill(false);
    for (const [ak, av] of a.entries()) {
      let found = false;
      for (let i = 0; i < bEntries.length; i++) {
        if (
          !used[i] &&
          deepEqualInternal(ak, bEntries[i][0], strict, new Map(seen)) &&
          deepEqualInternal(av, bEntries[i][1], strict, new Map(seen))
        ) {
          used[i] = true;
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  if (a instanceof Map || b instanceof Map) return false;

  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = strict
    ? Object.keys(recA)
    : Object.keys(recA).filter((k) => recA[k] !== undefined || own.call(recB, k));
  const keysB = strict
    ? Object.keys(recB)
    : Object.keys(recB).filter((k) => recB[k] !== undefined || own.call(recA, k));

  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!own.call(recB, key)) return false;
    if (!deepEqualInternal(recA[key], recB[key], strict, seen)) return false;
  }
  return true;
}

export function deepEqual(a: unknown, b: unknown, strict = false): boolean {
  return deepEqualInternal(a, b, strict, new Map());
}

function matchObjectSubset(actual: unknown, subset: unknown, seen = new WeakSet<object>()): boolean {
  if (Object.is(actual, subset)) return true;
  if (subset === null || typeof subset !== 'object') return false;
  if (actual === null || typeof actual !== 'object') return false;

  if (seen.has(subset)) return true;
  seen.add(subset);

  try {
    if (subset instanceof Date || subset instanceof RegExp || subset instanceof Error || ArrayBuffer.isView(subset)) {
      return deepEqual(actual, subset, false);
    }
    if (subset instanceof Set) {
      if (!(actual instanceof Set)) return false;
      const actualItems = Array.from(actual.values());
      const used = new Array<boolean>(actualItems.length).fill(false);
      for (const sItem of subset.values()) {
        let matched = false;
        for (let i = 0; i < actualItems.length; i++) {
          if (!used[i] && deepEqual(actualItems[i], sItem, false)) {
            used[i] = true;
            matched = true;
            break;
          }
        }
        if (!matched) return false;
      }
      return true;
    }
    if (subset instanceof Map) {
      if (!(actual instanceof Map)) return false;
      const actualEntries = Array.from(actual.entries());
      const used = new Array<boolean>(actualEntries.length).fill(false);
      for (const [sk, sv] of subset.entries()) {
        let matched = false;
        for (let i = 0; i < actualEntries.length; i++) {
          if (
            !used[i] &&
            deepEqual(actualEntries[i][0], sk, false) &&
            matchObjectSubset(actualEntries[i][1], sv, seen)
          ) {
            used[i] = true;
            matched = true;
            break;
          }
        }
        if (!matched) return false;
      }
      return true;
    }
    if (Array.isArray(subset)) {
      if (!Array.isArray(actual) || actual.length !== subset.length) return false;
      return subset.every((item, idx) => matchObjectSubset(actual[idx], item, seen));
    }

    if (Array.isArray(actual)) return false;
    const recA = actual as Record<string, unknown>;
    const recS = subset as Record<string, unknown>;
    for (const key of Object.keys(recS)) {
      if (!own.call(recA, key)) return false;
      if (!matchObjectSubset(recA[key], recS[key], seen)) return false;
    }
    return true;
  } finally {
    seen.delete(subset);
  }
}

function getPropertyByPath(root: unknown, path: string | readonly string[]): { found: boolean; value: unknown } {
  if (!Array.isArray(path) && typeof path !== 'string') {
    return { found: false, value: undefined };
  }
  const segments = Array.isArray(path)
    ? [...path]
    : path
        .replace(/\[(\d+)\]/g, '.$1')
        .split('.')
        .filter((s) => s.length > 0);

  let cursor: unknown = root;
  for (const seg of segments) {
    if (isUnsafeKey(seg)) {
      return { found: false, value: undefined };
    }
    if (cursor === null || (typeof cursor !== 'object' && typeof cursor !== 'function')) {
      return { found: false, value: undefined };
    }
    if (Array.isArray(cursor)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
        return { found: false, value: undefined };
      }
      cursor = cursor[idx];
      continue;
    }
    if (!own.call(cursor, seg)) {
      return { found: false, value: undefined };
    }
    cursor = (cursor as Record<string, unknown>)[seg];
  }
  return { found: true, value: cursor };
}

function matchesThrownError(
  err: unknown,
  expected?: string | RegExp | (new (...args: any[]) => Error)
): boolean {
  if (expected === undefined) return true;
  if (typeof expected === 'string') {
    const msg = formatErrorMessage(err);
    return msg.includes(expected);
  }
  if (expected instanceof RegExp) {
    const msg = formatErrorMessage(err);
    return stripGy(expected).test(msg);
  }
  if (typeof expected === 'function') {
    return err instanceof expected;
  }
  return false;
}

function assertIsSpy(actual: unknown): asserts actual is SpyFunction<unknown[], unknown> {
  if (typeof actual !== 'function' || !(actual as unknown as Record<symbol, unknown>)[SPY_MARKER]) {
    throw new Error(`Expected a spy function created with createSpy() or spyOn(), received ${formatShort(actual)}`);
  }
}

// ---------------------------------------------------------------------------
// 3. Snapshot Store
// ---------------------------------------------------------------------------

function loadSafeSnapshots(target: Map<string, string>, source: Record<string, unknown>): void {
  for (const [k, val] of Object.entries(source)) {
    if (!isUnsafeKey(k) && typeof val === 'string') target.set(k, val);
  }
}

export function createSnapshotStore(options: SnapshotStoreOptions = {}): SnapshotStore {
  const safeOptions: SnapshotStoreOptions = isPlainOrCustomObject(options) ? options : {};
  const snapshots = new Map<string, string>();
  if (isPlainOrCustomObject(safeOptions.initial)) loadSafeSnapshots(snapshots, safeOptions.initial);
  let matched = 0;
  let created = 0;
  let updated = 0;
  let mismatched = 0;

  return {
    match(name: string, value: unknown): SnapshotMatchResult {
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName) {
        throw new Error('Snapshot name must not be empty');
      }
      const received = serializeSnapshotValue(value, 0);
      if (!snapshots.has(cleanName)) {
        snapshots.set(cleanName, received);
        created += 1;
        return { matched: true, name: cleanName, received, created: true };
      }
      const expected = snapshots.get(cleanName)!;
      if (expected === received) {
        matched += 1;
        return { matched: true, name: cleanName, expected, received };
      }
      if (safeOptions.updateSnapshots) {
        snapshots.set(cleanName, received);
        updated += 1;
        return { matched: true, name: cleanName, expected, received, updated: true };
      }
      mismatched += 1;
      return { matched: false, name: cleanName, expected, received };
    },
    get: (name) => snapshots.get(name),
    has: (name) => snapshots.has(name),
    set: (name, serialized) => {
      if (typeof name !== 'string' || !name.trim()) {
        throw new Error('Snapshot name must not be empty');
      }
      if (typeof serialized !== 'string') {
        throw new TypeError('Snapshot serialized value must be a string');
      }
      snapshots.set(name, serialized);
    },
    delete: (name) => snapshots.delete(name),
    clear: () => snapshots.clear(),
    exportJson: () => {
      const sorted: Record<string, string> = {};
      for (const k of Array.from(snapshots.keys()).sort()) {
        setOwn(sorted, k, snapshots.get(k)!);
      }
      return JSON.stringify(sorted, null, 2);
    },
    importJson: (json: string) => {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new TypeError('Snapshot JSON must be a plain object mapping snapshot names to strings.');
      }
      snapshots.clear();
      loadSafeSnapshots(snapshots, parsed as Record<string, unknown>);
    },
    getStats: () => ({
      total: snapshots.size,
      matched,
      created,
      updated,
      mismatched,
    }),
  };
}

// ---------------------------------------------------------------------------
// 4. Unified expect() Assertions (Sync, Negated, Async .resolves/.rejects, Spies, Snapshots)
// ---------------------------------------------------------------------------

export interface SyncMatchers<T> {
  toBe(expected: T): void;
  toEqual(expected: unknown): void;
  toStrictEqual(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toBeNull(): void;
  toBeUndefined(): void;
  toBeDefined(): void;
  toBeNaN(): void;
  toBeGreaterThan(threshold: number): void;
  toBeGreaterThanOrEqual(threshold: number): void;
  toBeLessThan(threshold: number): void;
  toBeLessThanOrEqual(threshold: number): void;
  toBeCloseTo(expected: number, precision?: number): void;
  toMatch(pattern: RegExp | string): void;
  toContain(item: unknown): void;
  toContainEqual(item: unknown): void;
  toHaveLength(length: number): void;
  toHaveProperty(path: string | readonly string[], expectedValue?: unknown): void;
  toMatchObject(subset: Record<string, unknown>): void;
  toBeInstanceOf(ctor: new (...args: any[]) => unknown): void;
  toThrow(expected?: string | RegExp | (new (...args: any[]) => Error)): void;
  toHaveBeenCalled(): void;
  toHaveBeenCalledTimes(times: number): void;
  toHaveBeenCalledWith(...args: unknown[]): void;
  toHaveLastCalledWith(...args: unknown[]): void;
  toHaveReturnedWith(expected: unknown): void;
  toMatchSnapshot(nameOrStore?: string | SnapshotStore, maybeStore?: SnapshotStore): void;
  toBeAccessible(options?: ExpectAccessibleOptions): void;
  toHaveValidSeo(options?: ExpectSeoOptions): void;
}

export interface AsyncMatchers<T> {
  toBe(expected: T): Promise<void>;
  toEqual(expected: unknown): Promise<void>;
  toStrictEqual(expected: unknown): Promise<void>;
  toBeTruthy(): Promise<void>;
  toBeFalsy(): Promise<void>;
  toBeNull(): Promise<void>;
  toBeUndefined(): Promise<void>;
  toBeDefined(): Promise<void>;
  toBeNaN(): Promise<void>;
  toBeGreaterThan(threshold: number): Promise<void>;
  toBeGreaterThanOrEqual(threshold: number): Promise<void>;
  toBeLessThan(threshold: number): Promise<void>;
  toBeLessThanOrEqual(threshold: number): Promise<void>;
  toBeCloseTo(expected: number, precision?: number): Promise<void>;
  toMatch(pattern: RegExp | string): Promise<void>;
  toContain(item: unknown): Promise<void>;
  toContainEqual(item: unknown): Promise<void>;
  toHaveLength(length: number): Promise<void>;
  toHaveProperty(path: string | readonly string[], expectedValue?: unknown): Promise<void>;
  toMatchObject(subset: Record<string, unknown>): Promise<void>;
  toBeInstanceOf(ctor: new (...args: any[]) => unknown): Promise<void>;
  toThrow(expected?: string | RegExp | (new (...args: any[]) => Error)): Promise<void>;
  toMatchSnapshot(nameOrStore?: string | SnapshotStore, maybeStore?: SnapshotStore): Promise<void>;
  toBeAccessible(options?: ExpectAccessibleOptions): Promise<void>;
  toHaveValidSeo(options?: ExpectSeoOptions): Promise<void>;
}

export interface Expectation<T> extends SyncMatchers<T> {
  readonly not: SyncMatchers<T>;
  readonly resolves: AsyncMatchers<Awaited<T>> & { readonly not: AsyncMatchers<Awaited<T>> };
  readonly rejects: AsyncMatchers<unknown> & { readonly not: AsyncMatchers<unknown> };
}

function buildSyncMatchers<T>(actual: T, negate: boolean, customMessage?: string): SyncMatchers<T> {
  const fail = (defaultMsg: string): never => {
    throw new Error(customMessage ? `${customMessage}: ${defaultMsg}` : defaultMsg);
  };

  const verify = (condition: boolean, positiveMsg: string, negatedMsg: string): void => {
    if (negate ? condition : !condition) {
      fail(negate ? negatedMsg : positiveMsg);
    }
  };

  return {
    toBe(expected: T) {
      verify(
        Object.is(actual, expected),
        `Expected ${formatShort(expected)}, received ${formatShort(actual)}`,
        `Expected value not to be ${formatShort(expected)}`
      );
    },
    toEqual(expected: unknown) {
      verify(
        deepEqual(actual, expected, false),
        `Expected ${formatShort(expected)}, received ${formatShort(actual)}`,
        `Expected value not to equal ${formatShort(expected)}`
      );
    },
    toStrictEqual(expected: unknown) {
      verify(
        deepEqual(actual, expected, true),
        `Expected strictly ${formatShort(expected)}, received ${formatShort(actual)}`,
        `Expected value not to strictly equal ${formatShort(expected)}`
      );
    },
    toBeTruthy() {
      verify(
        Boolean(actual),
        `Expected truthy value, received ${formatShort(actual)}`,
        `Expected falsy value, received ${formatShort(actual)}`
      );
    },
    toBeFalsy() {
      verify(
        !actual,
        `Expected falsy value, received ${formatShort(actual)}`,
        `Expected truthy value, received ${formatShort(actual)}`
      );
    },
    toBeNull() {
      verify(
        actual === null,
        `Expected null, received ${formatShort(actual)}`,
        `Expected value not to be null`
      );
    },
    toBeUndefined() {
      verify(
        actual === undefined,
        `Expected undefined, received ${formatShort(actual)}`,
        `Expected value not to be undefined`
      );
    },
    toBeDefined() {
      verify(
        actual !== undefined,
        `Expected value to be defined, received undefined`,
        `Expected value to be undefined, received ${formatShort(actual)}`
      );
    },
    toBeNaN() {
      verify(
        typeof actual === 'number' && Number.isNaN(actual),
        `Expected NaN, received ${formatShort(actual)}`,
        `Expected value not to be NaN`
      );
    },
    toBeGreaterThan(threshold: number) {
      verify(
        typeof actual === 'number' && actual > threshold,
        `Expected ${formatShort(actual)} to be > ${threshold}`,
        `Expected ${formatShort(actual)} not to be > ${threshold}`
      );
    },
    toBeGreaterThanOrEqual(threshold: number) {
      verify(
        typeof actual === 'number' && actual >= threshold,
        `Expected ${formatShort(actual)} to be >= ${threshold}`,
        `Expected ${formatShort(actual)} not to be >= ${threshold}`
      );
    },
    toBeLessThan(threshold: number) {
      verify(
        typeof actual === 'number' && actual < threshold,
        `Expected ${formatShort(actual)} to be < ${threshold}`,
        `Expected ${formatShort(actual)} not to be < ${threshold}`
      );
    },
    toBeLessThanOrEqual(threshold: number) {
      verify(
        typeof actual === 'number' && actual <= threshold,
        `Expected ${formatShort(actual)} to be <= ${threshold}`,
        `Expected ${formatShort(actual)} not to be <= ${threshold}`
      );
    },
    toBeCloseTo(expected: number, precision = 2) {
      const safePrecision = Number.isFinite(precision) ? precision : 2;
      const tolerance = Math.pow(10, -safePrecision) / 2;
      const pass =
        typeof actual === 'number' &&
        !Number.isNaN(actual) &&
        !Number.isNaN(expected) &&
        (expected === actual || Math.abs(expected - actual) < tolerance);
      verify(
        pass,
        `Expected ${formatShort(actual)} to be close to ${expected} (precision=${safePrecision})`,
        `Expected ${formatShort(actual)} not to be close to ${expected} (precision=${safePrecision})`
      );
    },
    toMatch(pattern: RegExp | string) {
      const ok =
        typeof actual === 'string' &&
        (typeof pattern === 'string' ? actual.includes(pattern) : stripGy(pattern).test(actual));
      verify(
        ok,
        `Expected ${formatShort(actual)} to match ${formatShort(pattern)}`,
        `Expected ${formatShort(actual)} not to match ${formatShort(pattern)}`
      );
    },
    toContain(item: unknown) {
      let ok = false;
      if (typeof actual === 'string' && typeof item === 'string') {
        ok = actual.includes(item);
      } else if (Array.isArray(actual)) {
        ok = actual.includes(item);
      } else if (actual instanceof Set) {
        ok = actual.has(item);
      }
      verify(
        ok,
        `Expected ${formatShort(actual)} to contain ${formatShort(item)}`,
        `Expected ${formatShort(actual)} not to contain ${formatShort(item)}`
      );
    },
    toContainEqual(item: unknown) {
      let ok = false;
      if (Array.isArray(actual)) {
        ok = actual.some((el) => deepEqual(el, item, false));
      } else if (actual instanceof Set) {
        ok = Array.from(actual.values()).some((el) => deepEqual(el, item, false));
      }
      verify(
        ok,
        `Expected ${formatShort(actual)} to contain element equal to ${formatShort(item)}`,
        `Expected ${formatShort(actual)} not to contain element equal to ${formatShort(item)}`
      );
    },
    toHaveLength(length: number) {
      const actualLen =
        typeof actual === 'string' || Array.isArray(actual)
          ? actual.length
          : actual instanceof Set || actual instanceof Map
            ? actual.size
            : isRecord(actual) && typeof (actual as unknown as { length?: unknown }).length === 'number'
              ? (actual as unknown as { length: number }).length
              : -1;
      verify(
        actualLen === length,
        `Expected length ${length}, received ${actualLen}`,
        `Expected length not to be ${length}`
      );
    },
    toHaveProperty(path: string | readonly string[], expectedValue?: unknown) {
      const hasExpected = arguments.length >= 2;
      const resolved = getPropertyByPath(actual, path);
      const ok = resolved.found && (!hasExpected || deepEqual(resolved.value, expectedValue, false));
      const pathStr = Array.isArray(path) ? path.join('.') : toSafeString(path);
      verify(
        ok,
        hasExpected
          ? `Expected property "${pathStr}" to equal ${formatShort(expectedValue)}, received ${resolved.found ? formatShort(resolved.value) : '<missing>'}`
          : `Expected object to have property "${pathStr}"`,
        hasExpected
          ? `Expected property "${pathStr}" not to equal ${formatShort(expectedValue)}`
          : `Expected object not to have property "${pathStr}"`
      );
    },
    toMatchObject(subset: Record<string, unknown>) {
      verify(
        matchObjectSubset(actual, subset),
        `Expected ${formatShort(actual)} to match object subset ${formatShort(subset)}`,
        `Expected ${formatShort(actual)} not to match object subset ${formatShort(subset)}`
      );
    },
    toBeInstanceOf(ctor: new (...args: any[]) => unknown) {
      verify(
        actual instanceof ctor,
        `Expected value to be instance of ${ctor.name || 'Constructor'}`,
        `Expected value not to be instance of ${ctor.name || 'Constructor'}`
      );
    },
    toThrow(expected?: string | RegExp | (new (...args: any[]) => Error)) {
      if (typeof actual !== 'function') {
        fail('toThrow() requires a function');
      }
      let threw = false;
      let caught: unknown;
      try {
        (actual as () => void)();
      } catch (err) {
        threw = true;
        caught = err;
      }
      const matched = threw && matchesThrownError(caught, expected);
      verify(
        matched,
        threw
          ? `Expected thrown error ${formatShort(caught)} to match ${formatShort(expected)}`
          : 'Expected function to throw, but it completed without error',
        'Expected function not to throw matching error'
      );
    },
    toHaveBeenCalled() {
      assertIsSpy(actual);
      verify(
        actual.mock.calls.length > 0,
        'Expected spy to have been called at least once',
        `Expected spy not to have been called, but was called ${actual.mock.calls.length} times`
      );
    },
    toHaveBeenCalledTimes(times: number) {
      assertIsSpy(actual);
      verify(
        actual.mock.calls.length === times,
        `Expected spy to be called ${times} times, received ${actual.mock.calls.length}`,
        `Expected spy not to be called ${times} times`
      );
    },
    toHaveBeenCalledWith(...args: unknown[]) {
      assertIsSpy(actual);
      const matched = actual.mock.calls.some((callArgs) => deepEqual(callArgs, args, false));
      verify(
        matched,
        `Expected spy to have been called with ${formatShort(args)}, actual calls: ${formatShort(actual.mock.calls)}`,
        `Expected spy not to have been called with ${formatShort(args)}`
      );
    },
    toHaveLastCalledWith(...args: unknown[]) {
      assertIsSpy(actual);
      const matched = actual.mock.lastCall !== undefined && deepEqual(actual.mock.lastCall, args, false);
      verify(
        matched,
        `Expected last spy call to be ${formatShort(args)}, received ${formatShort(actual.mock.lastCall)}`,
        `Expected last spy call not to be ${formatShort(args)}`
      );
    },
    toHaveReturnedWith(expected: unknown) {
      assertIsSpy(actual);
      const matched = actual.mock.results.some(
        (res) => res.type === 'return' && deepEqual(res.value, expected, false)
      );
      verify(
        matched,
        `Expected spy to have returned ${formatShort(expected)}`,
        `Expected spy not to have returned ${formatShort(expected)}`
      );
    },
    toMatchSnapshot(nameOrStore?: string | SnapshotStore, maybeStore?: SnapshotStore) {
      if (negate) {
        fail('.not.toMatchSnapshot() is not supported');
      }
      let explicitName: string | undefined;
      let store: SnapshotStore | undefined;
      if (typeof nameOrStore === 'string') {
        explicitName = nameOrStore;
        store = maybeStore;
      } else if (nameOrStore && typeof nameOrStore.match === 'function') {
        store = nameOrStore;
      }
      const targetStore = store ?? activeSnapshotContext?.store;
      if (!targetStore) {
        throw new Error(
          customMessage
            ? `${customMessage}: toMatchSnapshot() requires an active suite snapshotStore or explicit SnapshotStore argument`
            : 'toMatchSnapshot() requires an active suite snapshotStore or explicit SnapshotStore argument'
        );
      }
      const snapName =
        explicitName ??
        (activeSnapshotContext
          ? `${activeSnapshotContext.testName} #${++activeSnapshotContext.counter}`
          : 'snapshot');
      const res = targetStore.match(snapName, actual);
      if (!res.matched) {
        fail(
          `Snapshot "${res.name}" mismatch:\n--- Expected ---\n${res.expected}\n+++ Received +++\n${res.received}`
        );
      }
    },
    toBeAccessible(options: ExpectAccessibleOptions = {}) {
      const htmlInput: string | null =
        typeof actual === 'string'
          ? actual
          : isRecord(actual) && typeof actual['html'] === 'string'
            ? (actual['html'] as string)
            : isRecord(actual) && typeof actual['ssrHtml'] === 'string'
              ? (actual['ssrHtml'] as string)
              : null;
      if (htmlInput === null) {
        return fail(
          `toBeAccessible() requires HTML string, renderViewToString() or renderTestView() result; received ${formatShort(actual)}`
        );
      }
      const report: A11yAuditReport = auditAccessibilityHtml(htmlInput);
      const { passed, relevant } = evaluateAuditOutcome(report, options);
      const summary = relevant
        .slice(0, 6)
        .map((i) => `  - [${i.code}${i.wcag ? ` / WCAG ${i.wcag}` : ''}] line ${i.line}: ${i.message} (${i.remediation})`)
        .join('\n');
      verify(
        passed,
        `Expected HTML to pass accessibility audit (score ${report.score}/100, ${relevant.length} issue(s)):\n${summary}`,
        `Expected HTML not to be accessible, but audit passed (${report.score}/100)`
      );
    },
    toHaveValidSeo(options: ExpectSeoOptions = {}) {
      let htmlInput: string | undefined;
      let directMeta: SeoPageMetadata | undefined;
      if (typeof actual === 'string') {
        htmlInput = actual;
      } else if (isRecord(actual)) {
        if (typeof actual['html'] === 'string') htmlInput = actual['html'] as string;
        else if (typeof actual['ssrHtml'] === 'string') htmlInput = actual['ssrHtml'] as string;
        if (isRecord(actual['meta'])) directMeta = actual['meta'] as SeoPageMetadata;
      }
      if (htmlInput === undefined && directMeta === undefined && options.meta === undefined) {
        return fail(
          `toHaveValidSeo() requires HTML string, render output, or { html?, meta? }; received ${formatShort(actual)}`
        );
      }
      const extractedMeta = htmlInput !== undefined ? extractSeoMetadataFromHtml(htmlInput) : {};
      const resolvedMeta: SeoPageMetadata = {
        ...extractedMeta,
        ...(directMeta ?? {}),
        ...(options.meta ?? {}),
        openGraph:
          extractedMeta.openGraph || directMeta?.openGraph || options.meta?.openGraph
            ? { ...(extractedMeta.openGraph ?? {}), ...(directMeta?.openGraph ?? {}), ...(options.meta?.openGraph ?? {}) }
            : undefined,
        twitter:
          extractedMeta.twitter || directMeta?.twitter || options.meta?.twitter
            ? { ...(extractedMeta.twitter ?? {}), ...(directMeta?.twitter ?? {}), ...(options.meta?.twitter ?? {}) }
            : undefined,
      };
      const report: SeoAuditReport = auditSeoMetadata(resolvedMeta, htmlInput);
      const { passed, relevant } = evaluateAuditOutcome(report, options);
      const summary = relevant
        .slice(0, 6)
        .map((i) => `  - [${i.code}]${i.line ? ` line ${i.line}:` : ''} ${i.message} (${i.remediation})`)
        .join('\n');
      verify(
        passed,
        `Expected document to pass SEO audit (score ${report.score}/100, ${relevant.length} issue(s)):\n${summary}`,
        `Expected document not to have valid SEO, but audit passed (${report.score}/100)`
      );
    },
  };
}

function evaluateAuditOutcome<TIssue extends { code: string; level: string }>(
  report: { score: number; issues: TIssue[] },
  options: { allowWarnings?: boolean; ignoreCodes?: readonly string[]; minScore?: number }
): { passed: boolean; relevant: TIssue[] } {
  const ignored = new Set(options.ignoreCodes ?? []);
  const relevant = report.issues.filter(
    (issue) => !ignored.has(issue.code) && !(options.allowWarnings && issue.level === 'warning')
  );
  const meetsMin =
    options.minScore !== undefined
      ? report.score >= options.minScore
      : ignored.size > 0 || options.allowWarnings
        ? true
        : report.score >= 100;
  return { passed: relevant.length === 0 && meetsMin, relevant };
}

function buildAsyncMatchers(
  promiseFactory: () => Promise<{ kind: 'resolved' | 'rejected'; value: unknown }>,
  expectKind: 'resolved' | 'rejected',
  negate: boolean,
  customMessage?: string
): AsyncMatchers<any> {
  async function settleAndRun<A extends unknown[]>(
    matcherName: keyof SyncMatchers<unknown>,
    args: A
  ): Promise<void> {
    const settled = await promiseFactory();
    if (expectKind === 'resolved' && settled.kind !== 'resolved') {
      throw new Error(
        `Expected promise to resolve, but it rejected with ${formatShort(settled.value)}`
      );
    }
    if (expectKind === 'rejected' && settled.kind !== 'rejected') {
      throw new Error(
        `Expected promise to reject, but it resolved with ${formatShort(settled.value)}`
      );
    }
    if (expectKind === 'rejected' && matcherName === 'toThrow') {
      const expected = args[0] as string | RegExp | (new (...args: any[]) => Error) | undefined;
      const matched = matchesThrownError(settled.value, expected);
      if (negate ? matched : !matched) {
        const prefix = customMessage ? `${customMessage}: ` : '';
        throw new Error(
          negate
            ? `${prefix}Expected rejected reason not to match ${formatShort(expected)}`
            : `${prefix}Expected rejected reason ${formatShort(settled.value)} to match ${formatShort(expected)}`
        );
      }
      return;
    }
    const sync = buildSyncMatchers(settled.value, negate, customMessage);
    (sync[matcherName] as (...mArgs: unknown[]) => void)(...args);
  }

  return {
    toBe: (expected) => settleAndRun('toBe', [expected]),
    toEqual: (expected) => settleAndRun('toEqual', [expected]),
    toStrictEqual: (expected) => settleAndRun('toStrictEqual', [expected]),
    toBeTruthy: () => settleAndRun('toBeTruthy', []),
    toBeFalsy: () => settleAndRun('toBeFalsy', []),
    toBeNull: () => settleAndRun('toBeNull', []),
    toBeUndefined: () => settleAndRun('toBeUndefined', []),
    toBeDefined: () => settleAndRun('toBeDefined', []),
    toBeNaN: () => settleAndRun('toBeNaN', []),
    toBeGreaterThan: (threshold) => settleAndRun('toBeGreaterThan', [threshold]),
    toBeGreaterThanOrEqual: (threshold) => settleAndRun('toBeGreaterThanOrEqual', [threshold]),
    toBeLessThan: (threshold) => settleAndRun('toBeLessThan', [threshold]),
    toBeLessThanOrEqual: (threshold) => settleAndRun('toBeLessThanOrEqual', [threshold]),
    toBeCloseTo: (expected, precision) => settleAndRun('toBeCloseTo', [expected, precision]),
    toMatch: (pattern) => settleAndRun('toMatch', [pattern]),
    toContain: (item) => settleAndRun('toContain', [item]),
    toContainEqual: (item) => settleAndRun('toContainEqual', [item]),
    toHaveLength: (length) => settleAndRun('toHaveLength', [length]),
    toHaveProperty(...propArgs) {
      return settleAndRun('toHaveProperty', propArgs);
    },
    toMatchObject: (subset) => settleAndRun('toMatchObject', [subset]),
    toBeInstanceOf: (ctor) => settleAndRun('toBeInstanceOf', [ctor]),
    toThrow: (expected) => settleAndRun('toThrow', [expected]),
    toMatchSnapshot: (nameOrStore, maybeStore) => settleAndRun('toMatchSnapshot', [nameOrStore, maybeStore]),
    toBeAccessible: (options) => settleAndRun('toBeAccessible', [options]),
    toHaveValidSeo: (options) => settleAndRun('toHaveValidSeo', [options]),
  };
}

export function expect<T>(actual: T, message?: string): Expectation<T> {
  const positive = buildSyncMatchers(actual, false, message);
  const negative = buildSyncMatchers(actual, true, message);

  const settlePromise = async (): Promise<{ kind: 'resolved' | 'rejected'; value: unknown }> => {
    try {
      const value = await (actual as unknown as Promise<unknown>);
      return { kind: 'resolved', value };
    } catch (err) {
      return { kind: 'rejected', value: err };
    }
  };

  return {
    ...positive,
    not: negative,
    resolves: {
      ...buildAsyncMatchers(settlePromise, 'resolved', false, message),
      not: buildAsyncMatchers(settlePromise, 'resolved', true, message),
    },
    rejects: {
      ...buildAsyncMatchers(settlePromise, 'rejected', false, message),
      not: buildAsyncMatchers(settlePromise, 'rejected', true, message),
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Spies & Mocks (createSpy, spyOn)
// ---------------------------------------------------------------------------

let globalSpyOrderCounter = 0;

export function createSpy<TArgs extends unknown[] = unknown[], TResult = unknown>(
  defaultImpl?: (...args: TArgs) => TResult,
  onRestore?: () => void
): SpyFunction<TArgs, TResult> {
  let activeImpl = defaultImpl;
  const onceQueue: Array<(...args: TArgs) => TResult> = [];
  const state: SpyState<TArgs, TResult> = {
    calls: [],
    results: [],
    lastCall: undefined,
    invocationCallOrder: [],
  };

  const spy = function (this: unknown, ...args: TArgs): TResult {
    state.calls.push(args);
    state.lastCall = args;
    state.invocationCallOrder.push(++globalSpyOrderCounter);

    const impl = onceQueue.length > 0 ? onceQueue.shift()! : activeImpl;
    if (!impl) {
      const res = undefined as TResult;
      state.results.push({ type: 'return', value: res });
      return res;
    }

    try {
      const out = impl.apply(this, args);
      state.results.push({ type: 'return', value: out });
      return out;
    } catch (err) {
      state.results.push({ type: 'throw', value: err });
      throw err;
    }
  } as SpyFunction<TArgs, TResult>;

  Object.defineProperty(spy, SPY_MARKER, { value: true, enumerable: false });
  Object.defineProperty(spy, 'mock', { value: state, enumerable: true });

  spy.mockImplementation = (impl) => {
    activeImpl = impl;
    return spy;
  };
  spy.mockImplementationOnce = (impl) => {
    onceQueue.push(impl);
    return spy;
  };
  spy.mockReturnValue = (value) => {
    activeImpl = () => value;
    return spy;
  };
  spy.mockReturnValueOnce = (value) => {
    onceQueue.push(() => value);
    return spy;
  };
  spy.mockResolvedValue = (value) => {
    activeImpl = (() => Promise.resolve(value)) as unknown as (...args: TArgs) => TResult;
    return spy;
  };
  spy.mockRejectedValue = (reason) => {
    activeImpl = (() => Promise.reject(reason)) as unknown as (...args: TArgs) => TResult;
    return spy;
  };
  spy.mockClear = () => {
    state.calls = [];
    state.results = [];
    state.lastCall = undefined;
    state.invocationCallOrder = [];
    return spy;
  };
  spy.mockReset = () => {
    spy.mockClear();
    onceQueue.length = 0;
    activeImpl = defaultImpl;
    return spy;
  };
  spy.mockRestore = () => {
    spy.mockReset();
    if (onRestore) onRestore();
  };

  return spy;
}

export function spyOn<
  TObject extends Record<string, any>,
  TKey extends keyof TObject
>(
  target: TObject,
  methodName: TKey
): TObject[TKey] extends (...args: infer TArgs) => infer TResult
  ? SpyFunction<TArgs, TResult>
  : SpyFunction<unknown[], unknown> {
  if (
    !isRecord(target) ||
    (typeof methodName !== 'string' && typeof methodName !== 'symbol') ||
    typeof target[methodName] !== 'function'
  ) {
    throw new Error(`spyOn() requires "${toSafeString(methodName)}" to be a method on target`);
  }

  const hasOwn = own.call(target, methodName);
  const originalDescriptor = Object.getOwnPropertyDescriptor(target, methodName);
  const originalFn = target[methodName] as (...args: unknown[]) => unknown;

  const spy = createSpy(originalFn, () => {
    if (hasOwn && originalDescriptor) {
      Object.defineProperty(target, methodName, originalDescriptor);
    } else if (!hasOwn) {
      delete target[methodName];
    } else {
      target[methodName] = originalFn as TObject[TKey];
    }
  });

  Object.defineProperty(target, methodName, {
    configurable: true,
    writable: true,
    enumerable: originalDescriptor?.enumerable ?? false,
    value: spy,
  });

  return spy as unknown as TObject[TKey] extends (...args: infer TArgs) => infer TResult
    ? SpyFunction<TArgs, TResult>
    : SpyFunction<unknown[], unknown>;
}

// ---------------------------------------------------------------------------
// 6. Deterministic Fake Clock & Timers
// ---------------------------------------------------------------------------

interface ScheduledTimer {
  id: number;
  runAt: number;
  intervalMs: number | null;
  callback: (...args: unknown[]) => void;
  args: unknown[];
}

function toValidEpochMs(input: number | Date, label: string): number {
  const ms = input instanceof Date ? input.getTime() : input;
  if (!Number.isFinite(ms)) throw new Error(`${label} requires a valid finite timestamp or Date`);
  return ms;
}

export function createFakeClock(initialTimeMs: number | Date = Date.UTC(2026, 0, 1, 0, 0, 0)): FakeClock {
  let currentMs = toValidEpochMs(initialTimeMs, 'createFakeClock()');
  let nextTimerId = 1;
  const timers = new Map<number, ScheduledTimer>();
  let installed = false;
  let origDateNow: (() => number) | null = null;
  let origSetTimeout: typeof globalThis.setTimeout | null = null;
  let origClearTimeout: typeof globalThis.clearTimeout | null = null;
  let origSetInterval: typeof globalThis.setInterval | null = null;
  let origClearInterval: typeof globalThis.clearInterval | null = null;

  function schedule(
    callback: (...args: unknown[]) => void,
    delayMs: number,
    intervalMs: number | null,
    args: unknown[]
  ): number {
    const id = nextTimerId++;
    timers.set(id, {
      id,
      runAt: currentMs + (Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0),
      intervalMs,
      callback,
      args,
    });
    return id;
  }

  function nextDueTimer(limitMs: number): ScheduledTimer | null {
    let earliest: ScheduledTimer | null = null;
    for (const t of timers.values()) {
      if (t.runAt <= limitMs && (!earliest || t.runAt < earliest.runAt || (t.runAt === earliest.runAt && t.id < earliest.id))) {
        earliest = t;
      }
    }
    return earliest;
  }

  function fireTimer(due: ScheduledTimer): void {
    currentMs = Math.max(currentMs, due.runAt);
    if (due.intervalMs !== null) due.runAt = currentMs + Math.max(1, due.intervalMs);
    else timers.delete(due.id);
    due.callback(...due.args);
  }

  function tick(ms: number): number {
    if (!Number.isFinite(ms) || ms < 0) throw new Error('tick(ms) requires a non-negative finite number');
    const targetMs = currentMs + ms;
    let steps = 0;
    for (let due = nextDueTimer(targetMs); due; due = nextDueTimer(targetMs)) {
      fireTimer(due);
      if (++steps > 10_000) throw new Error('FakeClock tick exceeded 10,000 timer invocations');
    }
    currentMs = targetMs;
    return currentMs;
  }

  async function tickAsync(ms: number): Promise<number> {
    if (!Number.isFinite(ms) || ms < 0) throw new Error('tickAsync(ms) requires a non-negative finite number');
    const targetMs = currentMs + ms;
    let steps = 0;
    await Promise.resolve();
    for (let due = nextDueTimer(targetMs); due; due = nextDueTimer(targetMs)) {
      fireTimer(due);
      await Promise.resolve();
      if (++steps > 10_000) throw new Error('FakeClock tickAsync exceeded 10,000 timer invocations');
    }
    currentMs = targetMs;
    return currentMs;
  }

  function runAllTimers(maxSteps = 1000): number {
    const limit = Number.isFinite(maxSteps) && maxSteps >= 0 ? Math.floor(maxSteps) : 1000;
    let executed = 0;
    while (timers.size > 0) {
      if (executed >= limit) throw new Error(`FakeClock.runAllTimers exceeded maxSteps=${limit}`);
      const due = nextDueTimer(Number.POSITIVE_INFINITY);
      if (!due) break;
      fireTimer(due);
      executed += 1;
    }
    return executed;
  }

  const clock: FakeClock = {
    now: () => currentMs,
    date: () => new Date(currentMs),
    setSystemTime: (dateOrMs) => {
      currentMs = toValidEpochMs(dateOrMs, 'setSystemTime()');
    },
    tick,
    tickAsync,
    runAllTimers,
    setTimeout: (cb, delayMs = 0, ...args) => schedule(cb, delayMs, null, args),
    clearTimeout: (id) => {
      timers.delete(id);
    },
    setInterval: (cb, intervalMs, ...args) => {
      const safeInterval = Number.isFinite(intervalMs) && intervalMs >= 1 ? intervalMs : 1;
      return schedule(cb, safeInterval, safeInterval, args);
    },
    clearInterval: (id) => {
      timers.delete(id);
    },
    pendingTimersCount: () => timers.size,
    install() {
      if (installed) return clock;
      installed = true;
      origDateNow = Date.now;
      origSetTimeout = globalThis.setTimeout;
      origClearTimeout = globalThis.clearTimeout;
      origSetInterval = globalThis.setInterval;
      origClearInterval = globalThis.clearInterval;

      Date.now = () => currentMs;
      globalThis.setTimeout = ((fn: (...args: unknown[]) => void, delay = 0, ...args: unknown[]) =>
        clock.setTimeout(fn, delay, ...args)) as unknown as typeof globalThis.setTimeout;
      globalThis.clearTimeout = ((id: number) =>
        clock.clearTimeout(Number(id))) as unknown as typeof globalThis.clearTimeout;
      globalThis.setInterval = ((fn: (...args: unknown[]) => void, delay = 0, ...args: unknown[]) =>
        clock.setInterval(fn, delay, ...args)) as unknown as typeof globalThis.setInterval;
      globalThis.clearInterval = ((id: number) =>
        clock.clearInterval(Number(id))) as unknown as typeof globalThis.clearInterval;
      return clock;
    },
    uninstall() {
      if (!installed) return;
      installed = false;
      if (origDateNow) Date.now = origDateNow;
      if (origSetTimeout) globalThis.setTimeout = origSetTimeout;
      if (origClearTimeout) globalThis.clearTimeout = origClearTimeout;
      if (origSetInterval) globalThis.setInterval = origSetInterval;
      if (origClearInterval) globalThis.clearInterval = origClearInterval;
      origDateNow = null;
      origSetTimeout = null;
      origClearTimeout = null;
      origSetInterval = null;
      origClearInterval = null;
    },
    isInstalled: () => installed,
  };

  return clock;
}

// ---------------------------------------------------------------------------
// 7. Test Fixtures
// ---------------------------------------------------------------------------

export function createTestFixture<T>(options: TestFixtureOptions<T>): TestFixture<T> {
  return {
    async use<R>(run: (resource: T) => Promise<R> | R): Promise<R> {
      const resource = await options.setup();
      try {
        return await run(resource);
      } finally {
        if (options.teardown) {
          await options.teardown(resource);
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 8. Unified Test Suite Runner (Lifecycle, .skip, .only, .todo, .each, Timeout)
// ---------------------------------------------------------------------------

interface RegisteredCase {
  name: string;
  fn?: TestCaseFn;
  mode: 'normal' | 'only' | 'skip' | 'todo';
  timeoutMs: number;
  tags: string[];
  scopeBeforeEach: Array<() => Promise<void> | void>;
  scopeAfterEach: Array<() => Promise<void> | void>;
}

interface DescribeScope {
  prefix: string;
  beforeEach: Array<() => Promise<void> | void>;
  afterEach: Array<() => Promise<void> | void>;
}

function safeFormatValue(val: unknown): string {
  try {
    return String(val);
  } catch {
    return serializeSnapshotValue(val, 0);
  }
}

function formatEachTitle(template: string, row: unknown, index: number): string {
  const args = Array.isArray(row) ? row : [row];
  let argIdx = 0;
  let formatted = template.replace(/%([sdj%])/g, (_match, spec) => {
    if (spec === '%') return '%';
    const val = args[argIdx++];
    if (spec === 'd') {
      try {
        return String(Number(val));
      } catch {
        return 'NaN';
      }
    }
    if (spec === 'j') {
      try {
        return JSON.stringify(val);
      } catch {
        return serializeSnapshotValue(val, 0);
      }
    }
    return safeFormatValue(val);
  });
  if (isPlainOrCustomObject(row)) {
    formatted = formatted.replace(/\$([a-zA-Z0-9_]+)/g, (_m, key: string) =>
      own.call(row, key) ? safeFormatValue((row as Record<string, unknown>)[key]) : _m
    );
  }
  return formatted.replace(/\$#/g, String(index));
}

export interface TestSuite {
  readonly suiteName: string;
  it: {
    (name: string, fn: TestCaseFn, options?: TestCaseOptions): void;
    skip(name: string, fn?: TestCaseFn, options?: TestCaseOptions): void;
    only(name: string, fn: TestCaseFn, options?: TestCaseOptions): void;
    todo(name: string, options?: TestCaseOptions): void;
    each<TRow>(
      rows: readonly TRow[]
    ): (nameTemplate: string, fn: (row: TRow, ctx: TestContext) => Promise<void> | void, options?: TestCaseOptions) => void;
  };
  test: TestSuite['it'];
  describe(name: string, register: () => void): void;
  beforeAll(fn: () => Promise<void> | void): void;
  afterAll(fn: () => Promise<void> | void): void;
  beforeEach(fn: () => Promise<void> | void): void;
  afterEach(fn: () => Promise<void> | void): void;
  run(options?: TestRunOptions): Promise<TestRunReport>;
}

async function runWithTimeout(
  fn: () => Promise<void> | void,
  timeoutMs: number,
  controller: AbortController
): Promise<void> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    await fn();
    return;
  }
  const safeTimeoutMs = sanitizeSafeTimeoutMs(timeoutMs, 1, 1);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(fn),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error(`Test timed out after ${safeTimeoutMs}ms`));
          reject(new Error(`Test timed out after ${safeTimeoutMs}ms`));
        }, safeTimeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function createTestSuite(suiteName: string, suiteOptions: TestSuiteOptions = {}): TestSuite {
  const safeSuiteOpts: TestSuiteOptions = isPlainOrCustomObject(suiteOptions) ? suiteOptions : {};
  const defaultTimeoutMs = safeSuiteOpts.defaultTimeoutMs ?? 5000;
  const registered: RegisteredCase[] = [];
  const beforeAllHooks: Array<() => Promise<void> | void> = [];
  const afterAllHooks: Array<() => Promise<void> | void> = [];
  const scopes: DescribeScope[] = [{ prefix: '', beforeEach: [], afterEach: [] }];

  function currentScope(): DescribeScope {
    return scopes[scopes.length - 1]!;
  }

  function addCase(
    name: string,
    mode: RegisteredCase['mode'],
    fn?: TestCaseFn,
    options: TestCaseOptions = {}
  ): void {
    const safeOpts: TestCaseOptions = isPlainOrCustomObject(options) ? options : {};
    const prefixes = scopes.map((s) => s.prefix).filter(Boolean);
    const fullName = prefixes.length > 0 ? `${prefixes.join(' > ')} > ${name}` : name;
    const scopeBeforeEach = scopes.flatMap((s) => s.beforeEach);
    const scopeAfterEach = [...scopes].reverse().flatMap((s) => s.afterEach);
    registered.push({
      name: fullName,
      fn,
      mode,
      timeoutMs: safeOpts.timeoutMs ?? defaultTimeoutMs,
      tags: Array.isArray(safeOpts.tags) ? safeOpts.tags.filter((t): t is string => typeof t === 'string') : [],
      scopeBeforeEach,
      scopeAfterEach,
    });
  }

  const itFn = ((name: string, fn: TestCaseFn, options?: TestCaseOptions) => {
    addCase(name, 'normal', fn, options);
  }) as TestSuite['it'];

  itFn.skip = (name, fn, options) => addCase(name, 'skip', fn, options);
  itFn.only = (name, fn, options) => addCase(name, 'only', fn, options);
  itFn.todo = (name, options) => addCase(name, 'todo', undefined, options);
  itFn.each = <TRow>(rows: readonly TRow[]) => {
    const safeRows = Array.isArray(rows) ? rows : [];
    return (
      nameTemplate: string,
      fn: (row: TRow, ctx: TestContext) => Promise<void> | void,
      options?: TestCaseOptions
    ) => {
      safeRows.forEach((row, index) => {
        const title = formatEachTitle(nameTemplate, row, index);
        addCase(title, 'normal', (ctx) => fn(row, ctx), options);
      });
    };
  };

  function describe(name: string, register: () => void): void {
    scopes.push({ prefix: name, beforeEach: [], afterEach: [] });
    try {
      register();
    } finally {
      scopes.pop();
    }
  }

  async function run(options: TestRunOptions = {}): Promise<TestRunReport> {
    const safeRunOpts: TestRunOptions = isPlainOrCustomObject(options) ? options : {};
    const suiteStart = performance.now();
    const cases: TestCaseResult[] = [];
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    let todo = 0;

    const hasOnly = registered.some((c) => c.mode === 'only');
    const snapshotStore = safeRunOpts.snapshotStore ?? safeSuiteOpts.snapshotStore;

    const matchesFilter = (entry: RegisteredCase): boolean => {
      if (safeRunOpts.tag && !entry.tags.includes(safeRunOpts.tag)) return false;
      if (!safeRunOpts.filter) return true;
      if (typeof safeRunOpts.filter === 'string') return entry.name.includes(safeRunOpts.filter);
      return stripGy(safeRunOpts.filter).test(entry.name);
    };

    let hasRunError = false;
    try {
      for (const hook of beforeAllHooks) {
        await hook();
      }

      for (const entry of registered) {
        if (entry.mode === 'todo') {
          todo += 1;
          cases.push({ name: entry.name, status: 'todo', durationMs: 0, tags: entry.tags });
          continue;
        }
        if (entry.mode === 'skip' || (hasOnly && entry.mode !== 'only') || !matchesFilter(entry)) {
          skipped += 1;
          cases.push({ name: entry.name, status: 'skipped', durationMs: 0, tags: entry.tags });
          continue;
        }

        const caseStart = performance.now();
        const perTestCleanups: TestCleanupHook[] = [];
        const controller = new AbortController();
        const ctx: TestContext = {
          testName: entry.name,
          signal: controller.signal,
          onTestFinished: (hook) => {
            perTestCleanups.push(hook);
          },
          expect,
        };

        const prevSnapCtx = activeSnapshotContext;
        if (snapshotStore) {
          activeSnapshotContext = { store: snapshotStore, testName: entry.name, counter: 0 };
        }

        let testError: unknown = null;
        try {
          for (const hook of entry.scopeBeforeEach) {
            await hook();
          }
          if (entry.fn) {
            await runWithTimeout(() => entry.fn!(ctx), entry.timeoutMs, controller);
          }
        } catch (err) {
          testError = err;
        } finally {
          for (let i = perTestCleanups.length - 1; i >= 0; i--) {
            try {
              await perTestCleanups[i]!();
            } catch (cleanupErr) {
              if (!testError) testError = cleanupErr;
            }
          }
          for (const hook of entry.scopeAfterEach) {
            try {
              await hook();
            } catch (hookErr) {
              if (!testError) testError = hookErr;
            }
          }
          activeSnapshotContext = prevSnapCtx;
        }

        const durationMs = Number((performance.now() - caseStart).toFixed(3));
        if (testError) {
          failed += 1;
          cases.push({
            name: entry.name,
            status: 'failed',
            durationMs,
            error: formatErrorMessage(testError),
            tags: entry.tags,
          });
          if (safeRunOpts.bail) break;
        } else {
          passed += 1;
          cases.push({
            name: entry.name,
            status: 'passed',
            durationMs,
            tags: entry.tags,
          });
        }
      }
    } catch (runErr) {
      hasRunError = true;
      throw runErr;
    } finally {
      let firstAfterAllError: unknown = null;
      let hasAfterAllError = false;
      for (let i = afterAllHooks.length - 1; i >= 0; i--) {
        try {
          await afterAllHooks[i]!();
        } catch (err) {
          if (!hasAfterAllError) {
            hasAfterAllError = true;
            firstAfterAllError = err;
          }
        }
      }
      if (!hasRunError && hasAfterAllError) {
        throw firstAfterAllError;
      }
    }

    return {
      suiteName,
      passed,
      failed,
      skipped,
      todo,
      totalDurationMs: Number((performance.now() - suiteStart).toFixed(2)),
      cases,
    };
  }

  return {
    suiteName,
    it: itFn,
    test: itFn,
    describe,
    beforeAll: (fn) => beforeAllHooks.push(fn),
    afterAll: (fn) => afterAllHooks.push(fn),
    beforeEach: (fn) => currentScope().beforeEach.push(fn),
    afterEach: (fn) => currentScope().afterEach.push(fn),
    run,
  };
}

export async function runTestSuites(
  suites: readonly TestSuite[],
  options?: TestRunOptions
): Promise<TestSuiteBatchReport> {
  const start = performance.now();
  const reports: TestRunReport[] = [];
  let totalPassed = 0;
  let totalFailed = 0;
  let totalSkipped = 0;
  let totalTodo = 0;

  for (const suite of suites) {
    const report = await suite.run(options);
    reports.push(report);
    totalPassed += report.passed;
    totalFailed += report.failed;
    totalSkipped += report.skipped;
    totalTodo += report.todo;
    if (options?.bail && report.failed > 0) break;
  }

  return {
    totalSuites: reports.length,
    totalPassed,
    totalFailed,
    totalSkipped,
    totalTodo,
    totalDurationMs: Number((performance.now() - start).toFixed(2)),
    reports,
  };
}

export function formatTestReport(report: TestRunReport): string {
  const lines = [
    `[Valdevra Test] ${report.suiteName}: ${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped, ${report.todo} todo (${report.totalDurationMs}ms)`,
  ];
  for (const c of report.cases) {
    const badge =
      c.status === 'passed' ? 'PASS' : c.status === 'failed' ? 'FAIL' : c.status === 'todo' ? 'TODO' : 'SKIP';
    lines.push(`  [${badge}] ${c.name} (${c.durationMs}ms)${c.error ? ` -> ${c.error}` : ''}`);
  }
  return lines.join('\n');
}

export function adaptTestSuite(suite: TestSuite): TestRunnerAdapter {
  return {
    runner: 'valdevra-testing',
    test(name, fn) {
      suite.it(name, () => fn());
    },
    async runAll(): Promise<AdapterTestCaseResult[]> {
      const report = await suite.run();
      return report.cases.map((c) => ({
        name: c.name,
        passed: c.status === 'passed',
        durationMs: c.durationMs,
        ...(c.error ? { error: c.error } : {}),
      }));
    },
  };
}

// ---------------------------------------------------------------------------
// 9. Portable Native View Test DOM & Component Harness (Zero jsdom/React)
// ---------------------------------------------------------------------------

export interface TestDomElement extends DomElementLike {
  readonly tagName: string;
  readonly children: TestDomElement[];
  readonly attributes: Map<string, string>;
  value: string;
  textContent: string;
  dispatch(type: string, event?: Record<string, unknown>): void;
  querySelector(selector: string): TestDomElement | null;
  querySelectorAll(selector: string): TestDomElement[];
  remove(): void;
}

export interface TestDomEnvironment {
  readonly document: DomDocumentAdapter;
  readonly root: TestDomElement;
  createElement(tag: string): TestDomElement;
}

type TestDomNode = TestDomElementImpl | TestDomTextImpl;

class TestDomTextImpl implements DomTextLike {
  nodeType: number;
  data: string;
  parentNode: TestDomElementImpl | null = null;

  constructor(data: string, nodeType = 3) {
    this.data = data;
    this.nodeType = nodeType;
  }

  remove() {
    this.parentNode?.removeChild(this);
  }
}

function elementMatchesSimpleSelector(el: TestDomElementImpl, selector: string): boolean {
  const clean = selector.trim();
  if (!clean) return false;
  if (clean === '*') return true;
  if (clean.startsWith('#')) {
    return el.getAttribute('id') === clean.slice(1);
  }
  if (clean.startsWith('.')) {
    const cls = el.getAttribute('class') ?? '';
    return cls.split(/\s+/).includes(clean.slice(1));
  }
  const attrMatch = clean.match(/^\[([^=\]]+)(?:=["']?([^"'\]]*)["']?)?\]$/);
  if (attrMatch) {
    const attrName = attrMatch[1]!;
    if (!el.attributes.has(attrName)) return false;
    if (attrMatch[2] !== undefined) {
      return el.attributes.get(attrName) === attrMatch[2];
    }
    return true;
  }
  return el.tagName === clean.toUpperCase();
}

class TestDomElementImpl implements TestDomElement {
  nodeType = 1;
  readonly tagName: string;
  childNodes: TestDomNode[] = [];
  readonly attributes = new Map<string, string>();
  private readonly listeners = new Map<
    string,
    Array<{ listener: (ev: unknown) => void; capture: boolean; once: boolean }>
  >();
  parentNode: TestDomElementImpl | null = null;
  innerHTML = '';
  value = '';

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get children(): TestDomElement[] {
    return this.childNodes.filter((n): n is TestDomElementImpl => n instanceof TestDomElementImpl);
  }

  get textContent(): string {
    return this.childNodes
      .map((n) => (n instanceof TestDomTextImpl ? (n.nodeType === 3 ? n.data : '') : n.textContent))
      .join('');
  }

  set textContent(val: string) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    if (val) {
      this.appendChild(new TestDomTextImpl(val, 3));
    }
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name === 'value') this.value = value;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'value') this.value = '';
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }

  appendChild<T extends DomElementLike | DomTextLike>(node: T): T {
    const mNode = node as unknown as TestDomNode;
    if (mNode.parentNode) mNode.parentNode.removeChild(mNode);
    mNode.parentNode = this;
    this.childNodes.push(mNode);
    return node;
  }

  insertBefore<T extends DomElementLike | DomTextLike>(
    node: T,
    ref: DomElementLike | DomTextLike | null
  ): T {
    const mNode = node as unknown as TestDomNode;
    if (mNode.parentNode) mNode.parentNode.removeChild(mNode);
    const idx = ref ? this.childNodes.indexOf(ref as unknown as TestDomNode) : -1;
    mNode.parentNode = this;
    if (idx >= 0) this.childNodes.splice(idx, 0, mNode);
    else this.childNodes.push(mNode);
    return node;
  }

  removeChild(node: DomElementLike | DomTextLike): void {
    const idx = this.childNodes.indexOf(node as unknown as TestDomNode);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      (node as unknown as TestDomNode).parentNode = null;
    }
  }

  addEventListener(
    type: string,
    listener: (ev: unknown) => void,
    options?: boolean | { capture?: boolean; once?: boolean; passive?: boolean }
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const once = typeof options === 'object' && options !== null ? Boolean(options.once) : false;
    const list = this.listeners.get(type) ?? [];
    if (list.some((entry) => entry.listener === listener && entry.capture === capture)) {
      return;
    }
    list.push({ listener, capture, once });
    this.listeners.set(type, list);
  }

  removeEventListener(
    type: string,
    listener: (ev: unknown) => void,
    options?: boolean | { capture?: boolean }
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      list.filter((entry) => !(entry.listener === listener && entry.capture === capture))
    );
  }

  dispatch(type: string, event: Record<string, unknown> = {}): void {
    const payload = {
      type,
      target: this,
      currentTarget: this,
      preventDefault: () => {},
      stopPropagation: () => {},
      ...event,
    };
    for (const entry of [...(this.listeners.get(type) ?? [])]) {
      if (entry.once) {
        this.removeEventListener(type, entry.listener, entry.capture);
      }
      entry.listener(payload);
    }
  }

  querySelectorAll(selector: string): TestDomElement[] {
    const out: TestDomElement[] = [];
    const visit = (el: TestDomElementImpl) => {
      for (const child of el.childNodes) {
        if (child instanceof TestDomElementImpl) {
          if (elementMatchesSimpleSelector(child, selector)) {
            out.push(child);
          }
          visit(child);
        }
      }
    };
    visit(this);
    return out;
  }

  querySelector(selector: string): TestDomElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

export function createTestDom(rootTag = 'div'): TestDomEnvironment {
  const root = new TestDomElementImpl(rootTag);
  const document: DomDocumentAdapter = {
    createElement: (tag) => new TestDomElementImpl(tag),
    createTextNode: (text) => new TestDomTextImpl(text, 3),
    createComment: (data) => new TestDomTextImpl(data, 8),
  };
  return {
    document,
    root,
    createElement: (tag) => new TestDomElementImpl(tag),
  };
}

export interface RenderedTestView {
  readonly container: TestDomElement;
  readonly mounted: MountedViewHandle;
  readonly ssrHtml: string;
  text(): string;
  query(selector: string): TestDomElement | null;
  queryAll(selector: string): TestDomElement[];
  getByTestId(testId: string): TestDomElement;
  queryByText(matcher: string | RegExp): TestDomElement | null;
  click(target: string | TestDomElement): void;
  input(target: string | TestDomElement, value: string): void;
  unmount(): void;
}

export function renderTestView<TProps extends Record<string, any> = Record<string, any>>(
  nodeOrComponent: ValdevraElement<TProps> | ComponentType<TProps>,
  props?: TProps
): RenderedTestView {
  const element =
    typeof nodeOrComponent === 'function'
      ? h(nodeOrComponent as ComponentType<TProps>, (props ?? {}) as TProps)
      : nodeOrComponent;

  const dom = createTestDom('div');
  const mounted = mountView(dom.root, element, { document: dom.document });
  const ssr = renderViewToString(element);

  function resolveTarget(target: string | TestDomElement): TestDomElement {
    if (typeof target !== 'string') return target;
    const found = dom.root.querySelector(target);
    if (!found) {
      throw new Error(`renderTestView: no element matched selector "${target}"`);
    }
    return found;
  }

  return {
    container: dom.root,
    mounted,
    ssrHtml: ssr.html,
    text: () => dom.root.textContent,
    query: (selector) => dom.root.querySelector(selector),
    queryAll: (selector) => dom.root.querySelectorAll(selector),
    getByTestId(testId) {
      const findTestId = (el: TestDomElement): TestDomElement | null => {
        for (const child of el.children) {
          if (child.getAttribute?.('data-testid') === testId) return child;
          const nested = findTestId(child);
          if (nested) return nested;
        }
        return null;
      };
      const el = findTestId(dom.root);
      if (!el) {
        throw new Error(`renderTestView: unable to find element with data-testid="${testId}"`);
      }
      return el;
    },
    queryByText(matcher) {
      const safeRe = typeof matcher === 'string' ? null : stripGy(matcher);
      const visitAll = (el: TestDomElement): TestDomElement | null => {
        for (const child of el.children) {
          const hit = visitAll(child);
          if (hit) return hit;
          const txt = child.textContent;
          if (typeof matcher === 'string' ? txt.includes(matcher) : safeRe!.test(txt)) {
            return child;
          }
        }
        return null;
      };
      return visitAll(dom.root);
    },
    click(target) {
      resolveTarget(target).dispatch('click');
    },
    input(target, value) {
      const el = resolveTarget(target);
      el.value = value;
      el.dispatch('input', { target: { value } });
    },
    unmount: () => mounted.unmount(),
  };
}
