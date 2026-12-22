# ADR-122: SSR, Streaming & Static Rendering CSP Nonce, Bearer Parsing & Tag Header Hardening

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/ssr.ts`, `src/valdevra/streaming.ts`, `src/valdevra/staticRender.ts`, `packages/server/src/server.test.ts`

## Context

An enterprise audit of `ssr.ts`, `streaming.ts`, and `staticRender.ts` surfaced four subtle security and lifecycle inconsistencies:

1. **Unvalidated CSP `nonce` attributes**: `renderSsrDocument()`, `buildPreloadLinks()`, and `renderStreamingSsr()` emitted `nonce="..."` even when `nonce` contained whitespace or control characters (diverging from `isSafeNonce()` in `viewInterop.ts`).
2. **Non-standard `Bearer` auth check in `mountEndpoints()`**: Used case-sensitive `startsWith('Bearer ')` and passed empty/whitespace tokens to `options.verifyAuth()`.
3. **Uncleaned `x-valdevra-tags` & overflow timestamps**: `createRenderCache().getOrRenderHtml()` and `renderStaticArtifact()` did not strip `\r`/`\n`/`\0` from tags, and `renderStaticArtifact()` validated `nowMs` only with `Number.isFinite()` rather than the module's `isValidStaticTimestamp()` JS `Date` bound.
4. **Unguarded SSE `start()`/`pull()` enqueue calls**: `createSseStream()` did not catch synchronous `controller.enqueue()` failures inside `start()` (`retry:`) and `pull()`, risking stuck `closed = false` state and leaked heartbeat intervals on concurrent cancel.

## Decision

1. Export `isSafeCspNonce()` from `src/valdevra/ssr.ts` and reuse it in `renderSsrDocument()`, `buildPreloadLinks()`, and `renderStreamingSsr()`.
2. Standardize `mountEndpoints()` Bearer parsing with case-insensitive `/^bearer\s+(.+)$/i` and non-empty trimmed token validation.
3. Strip `/[\r\n\0]/g`, trim, filter blanks, and deduplicate tags in both `createRenderCache().getOrRenderHtml()` and `renderStaticArtifact()`.
4. Use `isValidStaticTimestamp()` for `safeNowMs` in `renderStaticArtifact()`.
5. Wrap `createSseStream()` `start()` and `pull()` `controller.enqueue()` calls in `try/catch` blocks that close state, clear queues, and invoke `cleanup()`.

## Verification

- Covered by `ADR-122` regression test in `packages/server/src/server.test.ts`.
- Verified with full workspace build, strict typecheck, lint, declaration checks, full test suites, compatibility bundle budgets, packing check, app build, production server tests, docs/workflow checks, and strict CLI audits.
