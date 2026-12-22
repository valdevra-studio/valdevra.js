# ADR-147: Form `Date` Equality, Array Async Validator Cancellation, `fromFormData` Replacement & RSC `Date` / Origin Normalization

- **Date**: 2026-12-22
- **Status**: Accepted
- **Related**: `ADR-078`, `ADR-115`, `ADR-123`, `ADR-144`, `ADR-146`

## Context

Auditing Valdevra's reactive form engine (`src/valdevra/form.ts`) and React Server Components Flight runtime (`src/valdevra/rsc.ts`) identified five concrete correctness defects:

1. **`form.ts` `deepEqual()` `Date` edge cases**: `a.getTime() === b.getTime()` returned `false` for two `Invalid Date` instances (permanently dirtying unchanged fields), and comparing a `Date` against `{}` fell through to `Object.keys()`, falsely returning `true`.
2. **`form.ts` stale `fieldArray` async validators**: `remapArrayPathState()` remapped errors/touched/validating/file metadata when array rows shifted, but left in-flight async timers and abort controllers running against the old numeric indices, allowing stale validation results to land on the wrong row.
3. **`form.ts` `fromFormData({ replace: true })` file metadata & `touch` semantics**: Replacing form data did not clear stale `fileMetadata` entries absent from the new `FormData`, and calling `setFiles()` unconditionally marked file fields as touched even when `opts.touch` was false/omitted.
4. **`rsc.ts` `Date` serialization**: `renderRscFlightStream()` iterated `Object.entries()` on `Date` objects before `JSON.stringify()`, silently turning valid `Date` values into `{}`.
5. **`rsc.ts` `allowedOrigins` normalization**: `createRscHandler()` lowercased `allowedOrigins` and `Origin` without trimming whitespace or trailing slashes, rejecting valid origins such as `https://app.example/`.

## Decision

1. Update `deepEqual()` in `form.ts` to handle `Date` exclusively via `a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime())`.
2. Cancel matching `asyncTimers`/`asyncAbortControllers` and increment `asyncSeq` inside `remapArrayPathState()` (and share `clearAllAsync()` between `reset()` and `destroy()`).
3. In `fromFormData()`, clear `fileMetadata` when `opts.replace` is true and restore `prevTouched` when `!opts.touch`.
4. Serialize `Date` values in `renderRscFlightStream()` to ISO strings (or `null` for `Invalid Date`).
5. Normalize `allowedOrigins` and `Origin` in `createRscHandler()` with `.trim().replace(/\/+$/, '').toLowerCase()`.

## Verification

- Added `Phase 142 (ADR-147)` in `packages/core/src/core.test.ts` and `Phase 138 (ADR-147)` in `packages/server/src/server.test.ts`.
- Run focused tests, `compile_applet`, `lint_applet`, and full `npm run release:dry-run` (all 12 gates).
