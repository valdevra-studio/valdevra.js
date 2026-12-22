# ADR-128: Sandbox DAG Log Serialization, Console Parity & Audit Cleanup Safety

## Status
Accepted

## Context
Auditing `src/valdevra/sandbox.ts` and `src/valdevra/audit.ts` surfaced several correctness and cleanup gaps:
1. `formatSandboxLogArg()` in `src/valdevra/sandbox.ts` tracked visited objects in a flat `WeakSet<object>` without removing completed branches, so shared non-cyclic object references (`{ first: shared, second: shared }`) were falsely logged as `"[Circular]"`.
2. `formatSandboxLogArg()` serialized `Error` instances as `"{}"` (both top-level and nested) and dropped or failed to format `symbol` values cleanly.
3. `customConsole` omitted standard `info()` and `debug()` methods, causing snippets calling `console.info(...)` or `console.debug(...)` to throw `TypeError`.
4. `stripImportsForSandbox()` omitted `@valdevra/react` and `@valdevra/cli` from its workspace import alternation.
5. In `src/valdevra/audit.ts`, the `signals-dag` check tested `scopedDisposed` before assigning `!scope.active` (dead `false` guard), and `signals-dag`, `rbac-streaming-codegen`, `native-view-forms-compiler`, and `security-tagcache-reactive` did not wrap `effect`, `effectScope`, `sdkApp`, `renderViewToStream` reader, `createForm`, and `watch` teardowns in `finally` blocks.

## Decision
1. **Ancestor-stack cycle tracking in `formatSandboxLogArg()`**: Replaced the flat `WeakSet` with an ancestor stack inside the `JSON.stringify` replacer, popping back to `this` before checking `stack.includes(val)`. Shared non-cyclic references now print their full value while true cycles remain `"[Circular]"`.
2. **Error/Symbol formatting & console/import parity**: Formatted top-level and nested `Error` values as `${err.name}: ${err.message}` and `symbol` values via `.toString()`; added `info()` (`[info] `) and `debug()` (`[debug] `) to `customConsole`; included `react` and `cli` in `stripImportsForSandbox()`.
3. **Fail-safe audit cleanup & dead-branch fix**: Removed the premature `scopedDisposed` flag in `signals-dag` to check `scope.active` directly after `scope.stop()`, flushed `decoder.decode()` in `native-view-forms-compiler`, and wrapped `effect`, `scope`, `sdkApp.stop()`, stream reader `cancel()`, `form.destroy()`, and `watch()` cleanup in `finally` blocks.

## Consequences
- Studio and snippet logs accurately distinguish shared references from circular graphs and render `Error`/`Symbol` values legibly.
- `console.info()` and `console.debug()` work reliably inside the sandbox.
- Self-audit failures no longer leak active reactive scopes, running SDK apps, stream readers, forms, or watchers.
- Zero impact on `@valdevra/core` browser bundle budgets (neither `audit.ts` nor `sandbox.ts` is imported by `packages/core/src/`).

## Verification
- Added `Phase 64 (ADR-128)` regression test in `src/valdevra/valdevra.test.ts`.
- Verified with `test:workspaces`, `test:compatibility`, `docs:check`, `workflows:check`, CLI `lint`/`audit --strict`/`doctor`, `pack:check`, `compile_applet`, and `lint_applet`.
