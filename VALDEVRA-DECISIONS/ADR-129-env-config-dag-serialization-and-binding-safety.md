# ADR-129: Env/Config DAG Serialization, Error/RegExp Diffing & Unsafe Binding Guards

## Status
Accepted

## Context
Auditing `src/valdevra/env.ts` (included in `@valdevra/core` root) surfaced several correctness and diagnostic-integrity bugs:
1. `safeSerializeForCompare()` tracked visited objects with a flat `WeakSet<object>` without popping completed branches, causing shared non-cyclic references (`{ a: shared, b: shared }`) to be serialized as `"[Circular]"`. This produced false `"[Circular]"` entries in `createLogger()` JSON logs and false `changed` diffs in `diffConfig()`.
2. `safeSerializeForCompare()` serialized `Error` and `RegExp` values as `"{}"`, masking distinct errors or regex patterns as unchanged in `diffConfig()` and emitting empty objects in `createLogger()`.
3. `createConfigStore()` recorded `provenance`, `secretSet`, and `envBindingsApplied` (`applied: true`) for `envBindings` containing unsafe dot-path segments (`__proto__`, `constructor`, `prototype`), even though `setAtPath()` rejected them.
4. `interpolateEnv()` read `meta[key]` without an own-property check and did not guard `visiting.delete(key)` in a `finally` block; `loadEnvHierarchy()` read `sources[fileName]` without an own-property check.

## Decision
1. **DAG-safe `safeSerializeForCompare()`**: Replaced the flat `WeakSet` with an ancestor stack popped back to `this` inside the `JSON.stringify` replacer. Preserved `__bigint__:<n>` markers and true-cycle `"[Circular]"` handling while formatting `Error` instances as `{ name, message }` and `RegExp` instances via `.toString()`.
2. **Unsafe `envBindings` segment filtering**: Skipped any `envBindings` key whose dot-path contains `__proto__`, `constructor`, or `prototype` before adding to `secretSet`, `provenance`, or `envBindingsApplied`.
3. **Shared `hasOwn()` & `finally` cleanup**: Reused a local `hasOwn(obj, key)` helper across `env.ts` (keeping `@valdevra/core` root bundle size tight), checked own properties on `meta[key]` and `sources[fileName]`, and wrapped `visiting.delete(key)` in a `finally` block inside `interpolateEnv()`.

## Consequences
- `diffConfig()` accurately compares shared object graphs, `Error` instances, and `RegExp` patterns without false positives or false negatives.
- `createLogger()` emits readable structured `Error`/`RegExp` payloads and no longer mislabels shared non-cyclic references as `"[Circular]"`.
- `createConfigStore().diagnose()` and `.explain()` never claim unsafe prototype-segment bindings were applied.

## Verification
- Added `Phase 120 (ADR-129)` regression test in `packages/core/src/core.test.ts`.
- Verified with `test:workspaces`, `test:compatibility` (including browser ESM bundle budgets), `docs:check`, `workflows:check`, CLI `lint`/`audit --strict`/`doctor`, `pack:check`, `compile_applet`, and `lint_applet`.
