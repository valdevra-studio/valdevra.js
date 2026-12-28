# ADR-373: Complete `formatErrorMessage()` Hardening Across Core, Server, React & Sandbox Modules

- **Status:** Accepted
- **Date:** 2026-12-28
- **Related ADRs:** ADR-370, ADR-371, ADR-372

## Context

Under **Master Engineering Directive V8.0** (Security & Stability), following ADR-372's hoist of `formatErrorMessage()` into `src/valdevra/runtimeInternals.ts`, a repository-wide scan identified **22** remaining unsafe inline `err instanceof Error ? err.message : String(err)` and `new Error(String(err))` conversions across **14** modules:

- Core kernel & runtime: `view.ts` (×2), `viewInterop.ts` (×2), `signals.ts`, `runtime.ts`, `store.ts`, `governance.ts`, `data.ts` (×2), `seoA11y.ts`, `testing.ts` (×3)
- Server, React & Sandbox: `streaming.ts` (×2), `graphql.ts`, `integrations.ts`, `react.tsx` (×3), `sandbox.ts`

Whenever user code, loaders, DataLoaders, async resources, plugins, or serialization routines throw a null-prototype object (`Object.create(null)`) or an object whose `toString()` throws, `String(err)` raises a secondary unhandled `TypeError` inside the `catch` handler itself.

## Decision

1. Replace all 22 remaining `instanceof Error ? ... : String(...)` and `new Error(String(...))` expressions across all 14 modules with the shared `formatErrorMessage()` helper from `src/valdevra/runtimeInternals.ts`.
2. Preserve all existing public API signatures and error classes (`ValdevraViewError`, `ValdevraSecretError`, `TypeError`, `Error`).
3. Add a regression test in `packages/core/src/core.test.ts` enforcing zero remaining raw `String(err)` fallbacks across all 14 modules and exercising thrown `Object.create(null)` values through `expect().toThrow()`, `createTestSuite()`, and `createAsyncResource()`.

## Consequences

- Eliminates the last 22 crash-prone `String(err)` catch fallbacks in `src/valdevra/`.
- Workspace test count increases from `595` to **`596`**, total ADRs from `363` to **`364`**, and verified Markdown docs from `433` to **`434`**.
- `@valdevra/core` browser bundle budget remains strictly verified by `npm run test:compatibility`.
