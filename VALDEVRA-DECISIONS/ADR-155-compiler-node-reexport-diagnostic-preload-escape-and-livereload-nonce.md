# ADR-155: Compiler `node:*` Re-Export Client Diagnostics, Preload Attribute Escaping & Live-Reload Nonce Validation

- **Status**: Accepted & Verified
- **Date**: 2026-12-22
- **Phase**: Rendering Engine `R14` (Compiler Security & CSP Nonce Parity)

## Context
A review of the second half of `src/valdevra/compiler.ts` (project graph, chunk emission, and live-reload script generation) and `src/valdevra/react.tsx` found three parity gaps in `compiler.ts`:

1. **Client `node:*` re-export blind spot**: `analyzeValdevraSource()` only checked `VWF_NODE_BUILTIN_IN_CLIENT` inside the static `import` loop, before `export * from 'node:...'` and `export { x } from 'node:...'` re-exports were appended to `imports`. A `'use client'` module re-exporting Node built-ins bypassed the diagnostic.
2. **Unvalidated live-reload CSP nonce**: `createLiveReloadScript()` emitted `nonce="..."` for any truthy string, diverging from the `1..256` length and no-whitespace/control-char rule enforced by `view.ts` (`ADR-151`), `viewInterop.ts`, `ssr.ts`, and `streaming.ts` (`ADR-153`).
3. **Unescaped `preloadLinks` `href`**: `compileValdevraProject()` interpolated `href` directly into `<link rel="modulepreload" href="..." />` instead of passing it through `escapeScriptAttr()`.

## Decision
1. Run the `VWF_NODE_BUILTIN_IN_CLIENT` check once over all collected non-type-only static `imports` in `analyzeValdevraSource()` so both direct imports and re-exports are enforced uniformly.
2. Escape `href` with `escapeScriptAttr(href)` when emitting `preloadLinks`.
3. Add `isSafeLiveReloadNonce()` in `src/valdevra/compiler.ts` matching the repository-wide `1..256` length and whitespace/control-char rejection contract.
4. Add regression coverage in `packages/core/src/core.test.ts` (`Phase 149 (ADR-155)`).

## Consequences
- Zero runtime bundle increase across `@valdevra/core`, `@valdevra/core/view`, and `@valdevra/core/ui`.
- Complete CSP nonce validation parity across all 5 emission sites (`view.ts`, `viewInterop.ts`, `ssr.ts`, `streaming.ts`, `compiler.ts`).
- `'use client'` modules can no longer silently bypass `VWF_NODE_BUILTIN_IN_CLIENT` via `export *` / `export { ... }` re-exports.
