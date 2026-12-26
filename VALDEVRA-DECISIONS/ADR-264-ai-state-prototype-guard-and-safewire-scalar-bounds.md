# ADR-264: Scoped AI State Prototype-Key Guard and SafeWire Strict Scalar Bounds

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/ai/context.ts`, `src/valdevra/data.ts`, `packages/ai-core/src/ai-core.test.ts`, `packages/core/src/core.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

A targeted security audit across all `99` non-test files in `src/valdevra/` confirmed zero additional trim-before-`CONTROL_CHAR_RE` bypasses in the regex scan and zero unguarded `setTimeout` files without `clearTimeout`, while uncovering two concrete boundary defects:

1. **Scoped AI state prototype-key leak (`src/valdevra/ai/context.ts`)**: `createScopedAiStateAccessor()` delegated storage writes to `store.ts` (which silently ignores unsafe prototype keys), yet wrote `delta[key] = value` directly into a plain `{}` object (and `out[k] = v` inside `snapshot()`), allowing keys such as `__proto__`, `constructor`, `prototype`, `app:__proto__`, or `user:constructor` to mutate the delta prototype or record phantom delta entries.
2. **SafeWire scalar coercion and untrimmed URL control-char gap (`src/valdevra/data.ts`)**: `deserializeWireData()` checked `BAD_HTTP_RE.test(rawUrl.trim())` on `$URL` without first rejecting untrimmed ASCII control characters (`CONTROL_CHAR_RE.test(val)`), coerced non-string wire operands via `String()` across `$BigInt`, `$Date`, `$URL`, `$RegExp`, and `$Bytes`, accepted unbounded `$BigInt`/`$RegExp` string lengths, and did not validate `$RegExp` flags against `/^[dgimsuvy]*$/`.

## Decision

1. **Harden `createScopedAiStateAccessor()` (`src/valdevra/ai/context.ts`)**: Reuse `UNSAFE_KEYS` from `../htmlInternals.ts`, guard `initialState`, `get()`, `set()`, and `delete()` via `isUnsafeStateKey(rawKey, resolvedKey)`, and define delta/snapshot properties via `Object.defineProperty`.
2. **Harden `deserializeWireData()` (`src/valdevra/data.ts`)**: Enforce strict `typeof val === 'string'` checks (or `null` for `$Date`), check untrimmed `CONTROL_CHAR_RE.test(val)` before `BAD_HTTP_RE.test(val.trim())` on `$URL`, cap `$BigInt` length (`<= 1024`) and `$RegExp` source length (`<= 2048`), and restrict `$RegExp` flags to `/^[dgimsuvy]*$/`. Reuse local `push()`/`put()` helpers in `serializeWireData()` and `err()`/`fail()`/`set()`/`asArr()` helpers in `deserializeWireData()` so both `@valdevra/core` and `@valdevra/valdevra` browser ESM bundles stay strictly within their `153,600 B` gzip budget with identical error messages.
3. **Regression tests**:
   - Added `ADR-264` regression test in `packages/ai-core/src/ai-core.test.ts` verifying unsafe prototype keys are blocked from storage, delta, and snapshot outputs.
   - Added `ADR-264` regression test in `packages/core/src/core.test.ts` verifying strict scalar tag validation, untrimmed URL control-character rejection, and oversized `$BigInt`/`$RegExp` bounds.

## Consequences

- Both `createScopedAiStateAccessor()` and `deserializeWireData()` fail closed on prototype-pollution keys, untrimmed URL control characters, non-string scalar coercions, and oversized `$BigInt`/`$RegExp` wire payloads with zero extra dependencies or bundle budget increases.
- Respects all `ADR-262`/`ADR-263` single-owner `UNSAFE_KEYS` and regex invariants.
- Workspace tests advance from `427` to **`429`** (`403` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `254` to **`255`** (`snap-0002-adr-264`, `325` verified Markdown files). External/manual gates remain honestly open at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
