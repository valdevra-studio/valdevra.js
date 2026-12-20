# ADR-081: Validator & Middleware Edge-Case Hardening

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/validator.ts`, `src/valdevra/middleware.ts`, `packages/core/src/core.test.ts`

## Context

An audit of `src/valdevra/validator.ts` and `src/valdevra/middleware.ts` uncovered several correctness, RFC-compliance, and safety defects:

1. In `validator.ts`, `ObjectSchema.pick()`, `_parse()`, and `_parseAsync()` used `key in this.shape` (and unguarded `record[key]` reads), allowing inherited `Object.prototype` keys such as `toString` to bypass `strict()` unrecognized-key checks. `DiscriminatedUnionSchema.resolveVariant()` similarly read `input[discriminator]` without an own-property check. `DateSchema.min()` and `max()` ignored custom error messages, `NumberSchema.positive()` emitted misleading JSON Schema `minimum: 1` (even though floats like `0.5` pass), and `IntersectionSchema.mergeOutputs()` spread `Date` instances into empty `{}` objects.
2. In `middleware.ts`, `cors()` overwrote existing `Vary` headers instead of appending `Origin`, `bearerAuth()` required case-sensitive `'Bearer '` and passed empty tokens to `verify()`, `timeout()` did not clamp delays to the 32-bit signed timer limit (`2_147_483_647`), `compressBufferWithWebStream()` risked an unhandled rejection on `writePromise` if reading threw early, and `compress()` threw on unserializable JSON bodies (`BigInt`/cycles) or `undefined` stringification.

## Decision

1. **Validator precision & prototype isolation (`src/valdevra/validator.ts`)**:
   - Remove `next.minVal = 1` from `NumberSchema.positive()`.
   - Store and emit custom `minMsg`/`maxMsg` on `DateSchema.min()`/`max()`.
   - Replace `in` and unguarded property reads with `Object.prototype.hasOwnProperty.call()` in `ObjectSchema` (`pick`, `_parse`, `_parseAsync`) and `DiscriminatedUnionSchema.resolveVariant()`.
   - Preserve matching `Date` instances (and reject mismatched `Date`s) in `IntersectionSchema.mergeOutputs()` instead of spreading them into plain objects.
2. **Middleware RFC & runtime safety (`src/valdevra/middleware.ts`)**:
   - Append `Origin` via `appendVaryHeader()` in `cors()`.
   - Match `/^Bearer\s+/i` and reject empty tokens with `401` before calling `verify()` in `bearerAuth()`.
   - Clamp `timeout()` delays to `2_147_483_647` ms.
   - Attach a rejection handler to `writePromise` in `compressBufferWithWebStream()` and guard `JSON.stringify()` in `compress()` against throws and `undefined` output.

## Verification

- Added `Phase 85` regression tests in `packages/core/src/core.test.ts`.
- Verified via workspace tests, compatibility & bundle-budget checks, npm pack checks, documentation checks, production server smoke test, compilation, and linting.
