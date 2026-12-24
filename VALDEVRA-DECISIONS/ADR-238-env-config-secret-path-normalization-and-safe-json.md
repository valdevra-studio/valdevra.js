# ADR-238: Config `explain()`/`diffConfig()` Secret-Path Normalization, `interpolateEnv()` Unsafe-Key Guard, and Bounded `safeJsonParse()`

**Date:** `2026-12-24`  
**Status:** Accepted

## Context

An audit of `src/valdevra/env.ts` identified three security defects in environment and configuration handling:

1. **Secret-redaction bypass in `createConfigStore().explain()` and `diffConfig()`:** `getAtPath()` normalized dot paths via `split('.').filter(Boolean)`, whereas `explain()` looked up provenance and checked `isSecretPath()` against the raw `dotPath`. Calling `store.explain('.custom..value')` or `store.explain('custom.value.')` for a custom `secretPaths: ['custom.value']` entry returned the secret value in plaintext with `secret: false`. Similarly, `diffConfig()` placed unnormalized `secretPaths` entries directly into `secretSet`.
2. **Unbounded JSON parsing:** `coerceEnvValueForSchema()` (array/object branches) and `parseEnvBindingValue()` (`parser: 'json'`) called `sanitizeObjectKeys(JSON.parse(...))` without `maxBytes` or `maxDepth` bounds.
3. **`interpolateEnv()` unsafe-key exposure:** `interpolateEnv()` neither skipped `UNSAFE_KEYS` when building its output object nor refused unsafe keys inside `resolveKey()`.

## Decision

- Hoist `normDotPath()` to module scope and reuse it in `diffConfig()`, `createConfigStore()` (`secretSet`, `publicSet`, `cleanBindingPath`), and `explain()`. Also return `null` from `explain()` when any normalized segment is in `UNSAFE_KEYS`.
- Replace all three `sanitizeObjectKeys(JSON.parse(...))` calls in `src/valdevra/env.ts` with `safeJsonParse(...)` from `./security.ts`, enforcing bounded byte size, recursion depth, and prototype-safe key stripping with zero new module edges.
- Guard `resolveKey()` and the output loop in `interpolateEnv()` with `UNSAFE_CONFIG_KEYS`.

## Verification

- Regression test added in `packages/core/src/core.test.ts` (`ADR-238`).
- Zero new runtime dependencies and zero new module edges.
