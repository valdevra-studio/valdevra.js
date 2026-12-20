# ADR-072: Island `idPrefix`/Diagnostics Parity and SSR/Streaming Document Option Parity

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/viewInterop.ts`, `src/valdevra/streaming.ts`, `src/valdevra/ssr.ts`

## Context
A full audit of `viewInterop.ts`, `streaming.ts`, and `ssr.ts` uncovered three remaining parity inconsistencies across the rendering APIs:

1. **`createRenderer().hydrateIslands()` (`src/valdevra/viewInterop.ts`)**: Unlike `mount()`, `hydrate()`, `renderToString()`, `renderToStream()`, and `renderPage()`, `hydrateIslands()` omitted `idPrefix: islandOpts.idPrefix ?? options.idPrefix` (risking `useId()` hydration mismatches when a renderer configures a default prefix) and did not record error diagnostics if island hydration threw.
2. **`buildPreloadLinks()` / `renderStreamingSsr()` (`src/valdevra/streaming.ts`)**: Streaming SSR hardcoded `<html lang="en">`, lacked `headTags`, and did not propagate `nonce` onto preload/modulepreload `<link>` tags in `<head>` (only inline swap `<script>` tags received `nonce`).
3. **`PageDefinition` / `compileAppRoutes().renderPage()` (`src/valdevra/ssr.ts`)**: Although `renderSsrDocument()` supports `lang`, `nonce`, and `headTags`, `PageDefinition` did not declare or forward those options.

## Decision
1. Forward `idPrefix: islandOpts.idPrefix ?? options.idPrefix` and record `diagnostics` error events on thrown errors inside `createRenderer().hydrateIslands()`.
2. Add optional `options?: { nonce?: string }` to `buildPreloadLinks()` and optional `lang?: string` / `headTags?: string` to `RenderStreamingSsrOptions`, escaping `lang` and `nonce` and forwarding `options.nonce` to `buildPreloadLinks()`.
3. Add optional `lang?: string`, `nonce?: string`, and `headTags?: string` to `PageDefinition` and forward them to `renderSsrDocument()` inside `compileAppRoutes().renderPage()`.

## Verification
- Added `Phase 77` regression tests in `packages/core/src/core.test.ts`.
- Added `Phase 76` regression tests in `packages/server/src/server.test.ts`.
- Verified via `compile_applet`, `lint_applet`, and `npm run release:dry-run`.
