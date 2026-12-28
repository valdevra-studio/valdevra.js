# ADR-348: Adapters and Testing Boundary Guards

- **Date:** 2026-12-28
- **Status:** Accepted
- **Scope:** `src/valdevra/adapters.ts`, `src/valdevra/testing.ts`, `src/valdevra/runtimeInternals.ts`, `src/valdevra/governance.ts`, `src/valdevra/jobs.ts`, `src/valdevra/validator.ts`, `src/valdevra/telemetry.ts`, `src/valdevra/security.ts`, `src/valdevra/store.ts`, `src/valdevra/i18n.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context

Under **Master Engineering Directive V8.0**, a correctness and boundary-safety audit of `src/valdevra/adapters.ts` and `src/valdevra/testing.ts` uncovered concrete semantic, RFC-compliance, and malformed-input gaps:

1. **`src/valdevra/adapters.ts`:**
   - `createNodeHttpRequestListener()` accepted unvalidated HTTP methods (allowing control characters or spaces to throw unhandled rejections from `new Request(...)` outside `try/catch`), accepted non-string `req.url` or non-`http:`/`https:` schemes (e.g., `javascript:`), did not guard non-plain `req.headers`, joined multi-value `cookie` headers with `', '` instead of RFC 6265 `'; '`, and constructed `new Request(...)` outside `try/catch`.
   - `adaptLogger()` and `adaptSchema()` did not guard `null`/non-object targets, options, or malformed validator return values (`result` / `res` / non-array `issues`).
   - `createMemoryCacheAdapter()` and `adaptRedisLikeCache()` did not guard non-array `mget()`/`mset()` inputs, non-string `delByPrefix()`, or non-array `client.keys()` responses.
   - `wrapQueryExecutor()` / `adaptSqlPool()` dereferenced `result.rows` / `result.rowCount` without guarding null/undefined driver responses.
   - `authenticateWithProvider()` did not guard non-plain `options` or empty/control-character `stateKey` values.
2. **`src/valdevra/testing.ts`:**
   - `matchObjectSubset()` fell through to `Object.keys(subset)` for `Set`, `Map`, `Error`, and `ArrayBuffer.isView` subsets — returning `true` falsely for any non-null object (e.g., `expect({ a: 1 }).toMatchObject(new Set(['missing']))`).
   - `formatEachTitle()` threw `TypeError` when formatting `Object.create(null)` values via `%s`, `%d`, or `$key`.
   - `createSnapshotStore()` did not guard `options` or validate `typeof name === 'string'` in `match()` and `set()`.
   - `createTestSuite()` did not guard non-plain `suiteOptions`, `addCase()` `options`, `run()` `options` (including `safeRunOpts.bail`), non-array `options.tags`, or non-array `it.each(rows)`.

## Decision

1. Tighten boundary guards in `src/valdevra/adapters.ts` (reusing `HTTP_HEADER_TOKEN_RE` and `CONTROL_CHAR_RE` from `htmlInternals.ts`), enforce RFC 6265 `'; '` joining for multi-value `cookie` headers, validate `http:`/`https:` protocols, and wrap `new Request(...)` in `try/catch` returning HTTP `400`.
2. Fix `matchObjectSubset()` in `src/valdevra/testing.ts` to match `Error` and `ArrayBuffer.isView` via `deepEqual()`, `Set` via unused-element inclusion, and `Map` via key-matched recursive subset matching; add `safeFormatValue()` in `formatEachTitle()`; and guard `createSnapshotStore()` and `createTestSuite()` options, names, tags, and rows.
3. Consolidate duplicate core helpers to stay within the strict `153,600 B` browser ESM gzip budget (`@valdevra/core`: `153,567 B` gz, `@valdevra/valdevra`: `153,582 B` gz): widen `readHeaderCI<T>` and export `isPlainObject` / `randomHex` from `src/valdevra/runtimeInternals.ts`; reuse `constantTimeEqual`, `sanitizeShallowRecord`, and `sanitizeFiniteInt` in `src/valdevra/governance.ts`; reuse `readHeaderCI` / `isPlainObject` and unify `adaptLogger()` child wrapping (`childFn.call(target, b)`) in `src/valdevra/adapters.ts` (simplifying redundant checks and concise `TypeError`/`RangeError` messages); reuse `isPlainObject` in `jobs.ts`/`validator.ts`, `sanitizeShallowRecord`/`randomHex` in `telemetry.ts`, and `randomHex` in `security.ts`; extract `finalize()` in `validator.ts`, `cacheMiss()` in `store.ts` (reusing `safeClockMs()`), and `normalizeSafeLocale()` in `i18n.ts`.
4. Add targeted regression tests (`ADR-348`) in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts`, and reconcile stale `VALDEVRA-GAP-ANALYSIS.md` header (`ADR-250` -> `ADR-348`).

## Consequences

- Invalid Node HTTP listener requests fail closed with HTTP `400` instead of crashing; multi-cookie requests conform to RFC 6265.
- `expect().toMatchObject()` no longer produces false positives on `Set`, `Map`, `Error`, or `TypedArray` subsets.
- Workspace test count advances from `570` to `572`, ADR count from `338` to `339`, and Markdown documentation count from `408` to `409`.
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
