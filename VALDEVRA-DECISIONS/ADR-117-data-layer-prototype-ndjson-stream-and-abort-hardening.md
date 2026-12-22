# ADR-117: Data Layer Prototype-Safe Property Assignment, NDJSON Frame Deduplication, and Deferred Stream Abort Hardening

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/data.ts`, `packages/core/src/core.test.ts`

## Context

An enterprise hardening audit of the Valdevra data layer (`src/valdevra/data.ts`) identified four subtle correctness and resilience gaps:

1. **Inherited prototype key collision in `issuesToFieldErrors()`**: Checking `fieldErrors[key] === undefined` and assigning directly caused validation errors on legitimate field names that collide with `Object.prototype` methods (such as `toString` or `valueOf`) to be silently dropped.
2. **Prototype-unsafe accumulation in `loadSequential()`**: Initializing the accumulator via object spread and assigning step patches directly allowed unsafe keys from untrusted initial objects or step results to take non-own/prototype paths.
3. **Hanging readers and enqueue races in `streamDeferredData()`**: Calling `.abort()` only flipped `aborted = true` without closing the `ReadableStreamController`, leaving open readers suspended indefinitely. Enqueue calls also lacked `try/catch` protection when a stream closed or cancelled mid-flight, and `completedKeys`/`failedKeys` could record unsent frames.
4. **Duplicated NDJSON parsing & duplicate `critical` frame overwrite**: `collectChunks()` and `consumeDeferredStream()` duplicated NDJSON frame parsing, and `consumeDeferredStream()` allowed a second `critical` frame on the wire to overwrite the already-resolved `criticalValue`.

## Decision

1. Introduced shared **`defineSafeProp(target, key, value)`** (enumerable, writable, configurable `Object.defineProperty`) and reused it across `sanitizeObjectKeys`, `sanitizeJsonTree`, `deserializeWireData`, `loadParallel`, `issuesToFieldErrors`, and `loadSequential`.
2. Updated **`issuesToFieldErrors()`** to guard with `!Object.prototype.hasOwnProperty.call(fieldErrors, key)` and write via `defineSafeProp()`.
3. Updated **`loadSequential()`** to initialize via `sanitizeObjectKeys(options.initial)` and merge step patches with `defineSafeProp()`.
4. Extracted shared **`parseNdjsonFrame(line)`** used by both `streamDeferredData().collectChunks()` and `consumeDeferredStream()`.
5. Hardened **`streamDeferredData()`** with `closeSafe()`, `try/catch` around `controller.enqueue()`, recording `completedKeys`/`failedKeys` only when `sendFrame()` succeeds, and wiring `.abort()` to `closeController` so open readers receive `{ done: true }`.
6. Guarded **`consumeDeferredStream()`** with `if (!criticalResolved)` on `frame.type === 'critical'` so duplicate critical frames cannot overwrite the initial resolved payload.

## Bundle Impact

Measured with esbuild against existing budgets (`scripts/test-compatibility.mjs`):

- `@valdevra/core`: `470,750 B / 471,040 B` (`-290 B` headroom; net `-231 B` smaller than `ADR-116`), gzip `150,926 B`
- `@valdevra/core/data`: `46,697 B / 92,160 B` (`-45,463 B` headroom), gzip `15,258 B`

## Verification

- Covered by `Phase 114 (ADR-117)` in `packages/core/src/core.test.ts` (prototype-safe `issuesToFieldErrors`, `loadSequential` sanitization, `streamDeferredData().abort()` stream closure, mid-stream `reader.cancel()` safety, and `consumeDeferredStream()` duplicate critical frame + malformed NDJSON rejection).
