# ADR-374: Shared `toSafeString()` Hardening Against Null-Prototype & Throwing-Object Coercion

- **Status:** Accepted & Verified (local workspace)
- **Date:** `2026-12-28`
- **Directive:** Master Engineering Directive V8.0

## Context

Following `ADR-373` (which eliminated all remaining raw `String(err)` error-formatting fallbacks via `formatErrorMessage()`), auditing general `String(value)` coercion sites across `src/valdevra/` identified **10 modules** where arbitrary runtime values could trigger `TypeError: Cannot convert object to primitive value` (for `Object.create(null)`) or re-throw inside `catch` blocks when given objects with throwing `toString()` / `toJSON()` hooks:

1. `src/valdevra/env.ts` — `safeSerializeForCompare()` called raw `String(value)` inside its `catch` block after `JSON.stringify` failed.
2. `src/valdevra/ai/agents/llmAgent.ts` — `safeStringifyStateValue()` called raw `String(val)` inside its `catch` block after `JSON.stringify` failed.
3. `src/valdevra/telemetry.ts` — `toOtlpAttributes()` called raw `String(val)` on arbitrary span/event attributes during OTLP export.
4. `src/valdevra/router.ts` — `serializeSearchParams()` and `buildHref()` called raw `String(val)` (and invoked it twice for `*` and `:param?` segments).
5. `src/valdevra/i18n.ts` — `interpolateTemplate()` called raw `String(val)` on template interpolation parameters.
6. `src/valdevra/view.ts` — `applyAttr()` called raw `String(val)` during reactive DOM attribute updates.
7. `src/valdevra/form.ts` — `syncElementDomState()` called raw `String(val)` / `val.map(String)` for radio, select-multiple, and input value sync.
8. `src/valdevra/viewComponents.ts` — `createToastStore().push()` called raw `String(input.title)` and `String(input.description)`.
9. `src/valdevra/viewProComponents.ts` — `CopyButton` called raw `String(readSource(props.value) ?? '')`.
10. `src/valdevra/compiler.ts` — `serializeDefineValue()` called `JSON.stringify(String(val))`.

In addition, `src/valdevra/sandbox.ts` carried a local duplicate `safeToString()` helper.

## Decision

1. Add a shared internal `toSafeString(value: unknown, fallback = ''): string` helper to `src/valdevra/runtimeInternals.ts` (delegating directly to `try { return String(value); } catch { return fallback; }`, since ECMAScript `String()` already handles both `string` and `symbol` without throwing) and delegate `formatErrorMessage()`'s non-`Error` fallback to it (keeping `'Unknown error'` as its fallback).
2. Replace all 10 unsafe coercion sites above with `toSafeString(...)`:
   - Diagnostic/serialization fallbacks (`env.ts`, `llmAgent.ts`, `telemetry.ts`) pass explicit `'[Unserializable]'`.
   - Text/URL/DOM/define coercion sites (`router.ts`, `i18n.ts`, `view.ts`, `form.ts`, `viewComponents.ts`, `viewProComponents.ts`, `compiler.ts`) use the default `''` fallback, keeping `@valdevra/core` comfortably inside its `153,600 B` browser gzip budget.
3. Delete the duplicate local `safeToString()` definition in `src/valdevra/sandbox.ts` and delegate to `toSafeString(value, '[Unserializable]')`.

## Verification

- Added regression test `ADR-374: toSafeString prevents null-prototype and throwing-object crashes across core modules` in `packages/core/src/core.test.ts` (raising `npm run test:workspaces` from `596` to `597` tests).
- Verified locally with `npm run lint`, `npm test`, `npm run docs:check`, `npm run workflows:check`, `npm run test:workspaces`, `npm run build && npm run test:production-server`, `npm run test:compatibility`, and `npm run pack:check`.
- No mandatory external dependencies added; public API signatures and `@valdevra/core` browser bundle budgets unchanged.
- `gitAvailable: false`; external/manual release gates remain unchanged (`0 P0`, `5 P1`, `3 P2`).
