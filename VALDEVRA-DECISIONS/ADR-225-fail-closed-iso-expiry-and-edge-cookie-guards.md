# ADR-225: Fail-Closed ISO Expiry Checks, Memory TTL Bounds & Shared Edge Cookie Guards

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{runtimeInternals,artifacts,auth,storage,edgeHttp}.ts`, `src/valdevra/ai/hitl.ts`, `src/valdevra/ai/memory/memoryService.ts`, `packages/server/src/server.test.ts`, `packages/ai-memory/src/ai-memory.test.ts`

## Context

An audit of expiry comparisons and cookie parsing across Valdevra's server and AI subsystems identified three closely related defects:

1. **Fail-open `Date.parse(expiresAt)` comparisons**: Five expiry checks (`artifacts.ts`, `auth.ts`, `storage.ts`, `ai/hitl.ts`, and `ai/memory/memoryService.ts`) compared `now >= Date.parse(expiresAt)` or returned `Number.isFinite(expMs) && now >= expMs`. If stored metadata contained a corrupt or unparseable timestamp, `Date.parse()` returned `NaN`, causing the record to be treated as never expiring.
2. **Unbounded `ttlSeconds` in `createMemoryService().addEntry()`**: Passing `NaN`, `Infinity`, negative values, or timestamps exceeding ECMAScript's representable date range either skipped expiry or threw an unhandled `RangeError` from `new Date(...).toISOString()` instead of a typed `ValdevraAiError('INVALID_CONFIG')`.
3. **Duplicated cookie safety checks in `edgeHttp.ts`**: `parseCookies()` repeated inline `__proto__`/`constructor`/`prototype` checks instead of reusing the already-imported `UNSAFE_OBJECT_KEYS`, and `assertCleanCookieAttr()` repeated `/[\r\n\x00-\x1f\x7f;]/` instead of reusing `CONTROL_CHAR_RE`.

## Decision

1. Add a shared internal helper `isIsoExpired(expiresAt, nowMs = Date.now())` in `src/valdevra/runtimeInternals.ts` (outside `htmlInternals.ts`, keeping `@valdevra/core/view` unaffected):
   - Returns `false` for `null`, `undefined`, or empty string.
   - Returns `true` when `Date.parse(expiresAt)` is non-finite (`NaN`) or `nowMs >= expMs` (fail closed).
2. Reuse `isIsoExpired()` in:
   - `artifacts.ts` `assertNotExpired()`
   - `auth.ts` API key `verify()`
   - `storage.ts` `isObjectExpired()`
   - `ai/hitl.ts` `refreshExpiry()`
   - `ai/memory/memoryService.ts` `pruneExpired()`
3. Validate `input.ttlSeconds` in `ai/memory/memoryService.ts` `addEntry()` using `Number.isFinite()` and `toSafeIso()`, throwing `ValdevraAiError('INVALID_CONFIG')` for invalid or out-of-range values.
4. Reuse `UNSAFE_OBJECT_KEYS.has(key)` in `edgeHttp.ts` `parseCookies()` and `CONTROL_CHAR_RE.test(value) || value.includes(';')` in `assertCleanCookieAttr()`.

## Consequences

- Corrupt or unparseable `expiresAt` metadata now fails closed across artifact storage, object storage, API keys, HITL approval tickets, and AI memory entries.
- `createMemoryService().addEntry()` matches `createArtifactStore()` and `createApprovalManager()` in rejecting invalid TTL inputs with typed framework errors.
- `edgeHttp.ts` eliminates duplicate prototype-key and control-character guards while preserving exact behavior.
- Zero new runtime dependencies and zero changes to `@valdevra/core` browser ESM budgets.
