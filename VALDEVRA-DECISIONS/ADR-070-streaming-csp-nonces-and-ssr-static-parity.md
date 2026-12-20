# ADR-070: Streaming SSR CSP Nonces, Per-Slot Timeout Attribution & SSR/Static Route Option Parity

- **Status**: Accepted
- **Date**: 2026-12-20
- **Area**: Server Rendering Engine (`@valdevra/server` — `streaming.ts`, `ssr.ts`, `staticRender.ts`)

## Context
Auditing `@valdevra/server`'s rendering modules following `ADR-068` and `ADR-069` revealed three parity and correctness gaps:

1. `renderStreamingSsr()` emitted inline chunk swap `<script>` tags with no optional CSP `nonce` attribute, preventing strict `script-src 'nonce-...'` CSP adoption.
2. `renderStreamingSsr()` tracked timeouts with a single shared `streamTimedOut` boolean across all concurrent island slots; if one slot timed out, subsequent unrelated errors on other slots could be mislabeled as timeouts (`data-island-timeout="true"`).
3. `renderSsrDocument()` omitted optional `nonce`, `lang`, and `headTags`, and `StaticRouteDefinition` / `renderStaticArtifact()` did not forward `lang`, `nonce`, `headTags`, `idPrefix`, or `maxDepth` to `renderViewToString()` and `renderSsrDocument()`.

## Decision
1. **`src/valdevra/streaming.ts`**:
   - Added optional `nonce?: string` to `RenderStreamingSsrOptions`, escaping it with `escapeHtml()` on every emitted chunk swap and error recovery `<script>` tag.
   - Replaced the shared `streamTimedOut` boolean with an exact `timeoutError` identity check (`const slotTimedOut = timeoutError !== null && err === timeoutError`).
2. **`src/valdevra/ssr.ts`**:
   - Extended `renderSsrDocument()` with optional `lang`, `nonce`, and `headTags`, escaping `lang` and `nonce` and placing `nonce` on both inline `<style>` and `<script id="__VALDEVRA_DATA__">`.
3. **`src/valdevra/staticRender.ts`**:
   - Extended `StaticRouteDefinition` with optional `lang`, `nonce`, `headTags`, `idPrefix`, and `maxDepth` and forwarded them in `renderStaticArtifact()`.

## Verification
- Added `@valdevra/server Phase 74` test suite in `packages/server/src/server.test.ts` verifying escaped CSP nonces on streaming swap/error scripts, non-timeout error attribution, `renderSsrDocument({ lang, nonce, headTags })` escaping, and `buildStaticSite()` forwarding `idPrefix`, `maxDepth`, `lang`, `nonce`, and `headTags`.
- Verified with `compile_applet`, `lint_applet`, and `npm run release:dry-run` (all 12 gates).
