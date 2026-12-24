# ADR-205: Strict RFC 9110 Q-Values, Action Post-Commit Rollback Guard, Date/Object Validator Hardening, Upload Size Bounds & DI Multi-Inheritance Validation

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 187

## Context

An audit of HTTP negotiation, compression, server actions, schema validation, upload validation, and dependency-injection graph checks (`src/valdevra/middleware.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/data.ts`, `src/valdevra/validator.ts`, `src/valdevra/security.ts`, and `src/valdevra/di.ts`) identified six real defects:

1. `selectPreferredEncoding()` in `src/valdevra/middleware.ts` and `parseQualityHeader()` in `src/valdevra/edgeHttp.ts` parsed HTTP quality (`q=`) parameters permissively (allowing malformed suffixes, whitespace, or out-of-range values instead of matching the strict RFC 9110 parser already enforced in `src/valdevra/i18n.ts` from `ADR-203`).
2. `compress()` in `src/valdevra/middleware.ts` computed `effectiveType.endsWith('+' + prefix.split('/')[1])` without checking `prefix.includes('/')`, allowing a custom slashless `compressibleTypes` entry to match `'+undefined'`.
3. `createActionClient().call()` in `src/valdevra/data.ts` ran `optimisticUndo()` and `callOpts.onRollback?.(err)` for any error thrown inside its `try` block, including post-commit failures during `syncRevalidation()` or `options.router.navigate()` after the server action had already returned `ok`.
4. `DateSchema.min()` and `DateSchema.max()` in `src/valdevra/validator.ts` stored caller-provided `Date` instances directly without cloning or preserving the tighter chained bound (letting caller mutation weaken constraints), and `ObjectSchema._parse()` / `_parseAsync()` did not skip unsafe object keys (`__proto__`, `constructor`, `prototype`) in shape loops.
5. `validateUploadFile()` in `src/valdevra/security.ts` accepted non-finite or negative `maxBytes` values directly, letting `NaN` or negative inputs bypass upload size enforcement.
6. `getAllDescriptorEntries()` in `src/valdevra/di.ts` dropped non-multi parent descriptors when a child container registered `multi: true` for the same token, diverging from `getMultiDescriptors()` / `resolveAll()` and hiding inherited dependencies from `validateGraph()` and `detectCaptiveDependencies()`.

## Decision

- **`src/valdevra/middleware.ts` & `src/valdevra/edgeHttp.ts`**: Align `selectPreferredEncoding()` and `parseQualityHeader()` with `src/valdevra/i18n.ts` strict RFC 9110 q-value parsing (`/^q\s*=(.*)$/i` and `/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/`), treating malformed or out-of-range `q=` values as `q = 0` and breaking parameter scanning. Guard `prefix.includes('/')` before checking the structured syntax suffix (`+...`) in `compress()`.
- **`src/valdevra/data.ts` (`createActionClient().call()`)**: Track `let committed = false;`, set `committed = true;` once `result.ok` is confirmed, and guard `optimisticUndo()` and `callOpts.onRollback?.(err)` inside `catch` with `if (!committed)`.
- **`src/valdevra/validator.ts`**: Defensively clone `Date` bounds in `DateSchema.min()` / `max()` (`new Date(date.getTime())`) and preserve the tighter bound when chained (`>=` for `min`, `<=` for `max`). Skip `isUnsafeObjKey(key)` in `ObjectSchema._parse()` and `_parseAsync()` shape loops.
- **`src/valdevra/security.ts` (`validateUploadFile()`)**: Sanitize `maxBytes` with `input.maxBytes !== undefined && Number.isFinite(input.maxBytes) ? Math.max(0, input.maxBytes) : 10 * 1024 * 1024`.
- **`src/valdevra/di.ts` (`getAllDescriptorEntries()`)**: Retain all inherited parent descriptors (`existing ? [...existing, ...localMulti] : [...localMulti]`) when a child registers `multi: true`, matching `getMultiDescriptors()` / `resolveAll()`.

## Consequences

- All three HTTP quality-header parsers (`i18n.ts`, `middleware.ts`, `edgeHttp.ts`) enforce identical strict RFC 9110 `q=` validation.
- Custom slashless `compressibleTypes` entries no longer accidentally match `'+undefined'` MIME types.
- Already-committed server actions are never rolled back optimistically if post-commit revalidation or navigation throws.
- `DateSchema` bounds cannot be mutated externally or loosened by chaining, and `ObjectSchema` shape parsing skips prototype-polluting keys consistently.
- Upload validation falls back safely on non-finite `maxBytes` and clamps negative finite limits to `0`.
- DI graph validation and captive-dependency detection inspect every descriptor resolved across parent/child `multi: true` inheritance.
- Verified with Phase 187 / `ADR-205` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`247/247` passing), `npm run typecheck:strict`, `npm run docs:check`, `compile_applet`, and `lint_applet`.
