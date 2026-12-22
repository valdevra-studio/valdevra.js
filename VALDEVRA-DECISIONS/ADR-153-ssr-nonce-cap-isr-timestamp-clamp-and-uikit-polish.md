# ADR-153: SSR/Streaming CSP Nonce 256-Char Cap, ISR Timestamp Clamping & UI Kit Browser Polish

- **Status**: Accepted & Verified
- **Date**: 2026-12-22
- **Phase**: Rendering Engine `R14` (Server Rendering Parity & Live Chromium Audit)

## Context
During a live Chromium verification pass of the `@valdevra/core/ui` showcase (`25 · native-view` → `Pro Components` → `UI Kit`) and a follow-up audit of `src/valdevra/ssr.ts`, `src/valdevra/streaming.ts`, and `src/valdevra/staticRender.ts`, we identified three concrete parity and polish issues:

1. **CSP nonce length parity (`src/valdevra/ssr.ts`)**: `isSafeCspNonce()` checked for empty strings, whitespace, and ASCII control characters, but lacked the `value.length <= 256` bound already enforced by `safeNonceAttr()` in `src/valdevra/view.ts` and `isSafeNonce()` in `src/valdevra/viewInterop.ts`.
2. **ISR timestamp clamping (`src/valdevra/staticRender.ts`)**: `createIsrEngine()` validated `options.now()` and `reqOptions.nowMs` with only `Number.isFinite(...)`, whereas `buildStaticSite()` and `renderStaticArtifact()` enforce `isValidStaticTimestamp(...)` (`Math.abs(ms) <= 8_640_000_000_000_000`). Out-of-range finite timestamps such as `1e16` can cause downstream `Date.prototype.toISOString()` failures.
3. **Live Chromium UI Kit polish (`src/components/ProWorkbenches.tsx`)**:
   - The `CodeBlock` inside the tight two-column grid lacked `overflow-x-auto` on `preClassName`, clipping the end of `export const ok = true;`.
   - The `@valdevra/core/ui` browser ESM budget `MeterBar` displayed a stale `86.4 KB / 90 KB` value instead of the current measured `89.7 KB / 90 KB`.
   - The `ConfirmDialog` header rendered title and description with identical weight and no vertical spacing between them.

## Decision
1. Add `value.length <= 256` to `isSafeCspNonce()` in `src/valdevra/ssr.ts`. Because `src/valdevra/streaming.ts` imports and reuses `isSafeCspNonce()`, this enforces uniform nonce bounds across `renderSsrDocument()`, `buildPreloadLinks()`, and `renderStreamingSsr()`.
2. Replace `Number.isFinite(...)` checks in `createIsrEngine()`'s `getNow()` and `reqOptions.nowMs` resolution with `isValidStaticTimestamp(...)`.
3. Update `src/components/ProWorkbenches.tsx` to add `overflow-x-auto` to the `CodeBlock` `<pre>`, update the `MeterBar` value to `89.7`, and style the `ConfirmDialog` header title/description hierarchy without adding any bytes to `@valdevra/core/ui`.
4. Add regression coverage in `packages/server/src/server.test.ts` (`Phase 139 (ADR-153)`).

## Consequences
- Zero runtime bundle increase across `@valdevra/core`, `@valdevra/core/view`, and `@valdevra/core/ui`.
- Complete nonce validation parity across client/SSR (`view.ts`), interop/security (`viewInterop.ts`), and server (`ssr.ts`, `streaming.ts`).
- `createIsrEngine()` now safely falls back on out-of-range finite timestamps matching `buildStaticSite()` and `renderStaticArtifact()`.
- The live Chromium `UI Kit` showcase displays scrollable code blocks, accurate bundle meter metrics, and clear `ConfirmDialog` typography with zero console errors or warnings.
