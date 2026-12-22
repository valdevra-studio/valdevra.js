# ADR-145: Compiler `<vwf-template>` Event Prop Guard, Side-Effect `node:*` Stripping, Cache Signature Parity & Incremental Removal Tracking

- **Date**: 2026-12-22
- **Status**: Accepted
- **Related**: `ADR-073`, `ADR-088`, `ADR-139`, `ADR-144`

## Context

Auditing Valdevra's standalone browser/edge/Node compiler (`src/valdevra/compiler.ts`) identified four targeted correctness defects:

1. **`<vwf-template>` `on*` attribute heuristic**: `templateNodesToHCode()` treated every dynamic attribute matching `k.startsWith('on')` as a raw event listener instead of a reactive getter, miscompiling data props such as `online={isOnline()}` or `one={value()}`.
2. **Side-effect-only `node:*` imports in client builds**: `stripServerActionsForClient()` only matched imports containing a `from` clause, allowing bare `import 'node:crypto';` statements through into client output.
3. **Shared `CompilerCache` key collisions**: `compileValdevraProject()` omitted `hoistStatic` and `foldConstants` from `optionsSignature`, causing builds with different hoisting/folding settings to reuse stale cached results.
4. **Incremental removal `affectedFiles` gap**: `createIncrementalCompiler().compile()` rebuilt `reverseDeps` *before* calling `collectAffectedFiles()`, wiping reverse edges pointing to a deleted module before reporting its affected importers.

## Decision

1. Tighten template event-prop detection in `templateNodesToHCode()` to `/^on[A-Z]/.test(k)`, matching `view.ts` and `rscClient.tsx`.
2. Update `nodeImportRe` in `stripServerActionsForClient()` to match optional `from` clauses without crossing statement boundaries, stripping both bound and side-effect-only `node:*` imports.
3. Include compact `hoistStatic`/`foldConstants` flags (`1`/`0`) in `compileValdevraProject()`'s `optionsSignature`.
4. Capture `affectedFiles` from the pre-deletion `reverseDeps` before calling `rebuildReverseDeps()` in `createIncrementalCompiler().compile()`, then union with post-rebuild `collectAffectedFiles(changedFiles)`.
5. Deduplicate the client RPC stub template in `stripServerActionsForClient()` via a shared `addStub()` helper to stay within the `@valdevra/core` browser bundle minified budget (`471,040 B`).

## Verification

- Added `Phase 140 (ADR-145)` regression test in `packages/core/src/core.test.ts`.
- Run focused `@valdevra/core` test, `compile_applet`, `lint_applet`, and full `npm run release:dry-run` (all 12 gates).
