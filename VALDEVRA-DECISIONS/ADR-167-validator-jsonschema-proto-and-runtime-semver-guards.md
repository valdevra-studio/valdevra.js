# ADR-167: Validator JSON Schema/Prototype Guards & Runtime SemVer/Shutdown/Timeout Hardening

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/validator.ts`, `src/valdevra/runtime.ts`, `packages/core/src/core.test.ts`

## Context

Following `ADR-166`, an audit of the schema validator (`validator.ts`) and application runtime kernel (`runtime.ts`) surfaced five concrete edge cases:

1. Chained `NumberSchema.min()`, `max()`, and `nonnegative()` overwrote `minVal`/`maxVal` in `toJsonSchema()` with the latest call instead of preserving the strictest bound enforced at runtime.
2. `ObjectSchema.toJsonSchema()` did not skip unsafe keys (`__proto__`, `constructor`, `prototype`), and `DiscriminatedUnionSchema` read `option.getShape()[discriminator]` without `hasOwn()`.
3. `satisfiesSemver()` stripped prerelease identifiers during comparison, incorrectly treating `1.1.1-alpha.1` as satisfying `1.1.1`, `^1.1.1`, and `>=1.1.1`.
4. `createValdevraApp().registerResource()` only blocked registration in phase `'stopped'`, allowing resources to be appended during `'shutting_down'`.
5. `executeSingleProbe()` skipped setting a timer when a per-probe or global `timeoutMs` override was `NaN` or `<= 0`, causing hanging probes to stall indefinitely instead of falling back to `defaultHealthTimeoutMs`.

## Decision

1. **Validator (`src/valdevra/validator.ts`)**
   - Preserve the strictest lower/upper bounds in `NumberSchema` (`Math.max` for `min()`/`nonnegative()`, `Math.min` for `max()`).
   - Skip unsafe keys via `isUnsafeObjKey(key)` in `ObjectSchema.toJsonSchema()`.
   - Guard discriminator lookup with `hasOwn(shape, discriminator)` in `DiscriminatedUnionSchema`.

2. **Runtime Kernel (`src/valdevra/runtime.ts`)**
   - Parse and compare SemVer 2.0 prerelease identifiers in `parseSemverTuple()`/`compareSemver()` (prereleases sort below release versions; numeric identifiers compare numerically).
   - Reject `registerResource()` during both `'shutting_down'` and `'stopped'`.
   - Fall back to `defaultHealthTimeoutMs` in `executeSingleProbe()` when `globalTimeoutMs ?? entry.timeoutMs` is non-finite or `<= 0`.

## Verification

- Added Phase 160 (`ADR-167`) regression test in `packages/core/src/core.test.ts`.
- Verified via `core.test.ts`, workspace tests, compatibility bundle budgets, docs check, strict typecheck, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
