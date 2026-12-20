# ADR-075: RSC Flight Client Bounds, SSE Abort Hygiene & Diagnostics Workbench Sync

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/rscClient.tsx`, `src/valdevra/streaming.ts`, `src/components/ProWorkbenches.tsx`, `packages/react/src/react.test.tsx`, `packages/server/src/server.test.ts`

## Context

Following `ADR-074`, an audit of the RSC Flight client (`rscClient.tsx`), streaming SSE lifecycle (`streaming.ts`), and the live Native View Engine `Diagnostics` workbench (`ProWorkbenches.tsx`) identified concrete hardening and UX consistency improvements.

## Decision

1. **RSC Flight client hardening (`src/valdevra/rscClient.tsx`)**:
   - Tighten `isSafeFlightUrl()` to reject all `data:` URLs except non-SVG `data:image/` URIs (blocking `data:application/xhtml+xml`, `data:text/javascript`, etc.).
   - Validate intrinsic Flight tag names against `/^[a-zA-Z][a-zA-Z0-9-]*$/` and block `script`, `object`, `embed`, `base`, `link`, and `meta` elements (while preserving `iframe` with `srcdoc` stripped).
   - Wrap `JSON.parse()` inside `parseRscFlightLine()` in `try/catch` so malformed frames return `null` instead of crashing the stream consumer.
   - Add optional `{ signal?, maxBufferBytes?, maxFrames? }` to `consumeRscFlightStream()` with `reader.cancel()` on abort/overflow and guaranteed `reader.releaseLock()` cleanup.
   - Guard `callRscAction()` against non-JSON HTTP error bodies (e.g., `502` HTML pages), returning `{ ok: false, actionId, error }`.
2. **SSE serialization & abort hygiene (`src/valdevra/streaming.ts`)**:
   - Escape `\u2028` / `\u2029` and throw a contextual `TypeError` for unserializable JSON payloads in `formatSseFrame()`.
   - Clear buffered queue entries when `AbortSignal` aborts `createSseStream()` so stale pre-abort events are not flushed during shutdown.
3. **Diagnostics workbench sync (`src/components/ProWorkbenches.tsx`)**:
   - Notify `DiagnosticsDemo`'s live event counter immediately after `session.record()` records the mount event so the card text matches the JSON summary panel (`totalEvents`).

## Verification

- Added `Phase 71` regression tests in `packages/react/src/react.test.tsx`.
- Added `Phase 78` regression tests in `packages/server/src/server.test.ts`.
- Verified via workspace tests, compatibility/pack checks, strict typecheck, docs checks, and headless Chromium verification of the `Diagnostics` tab.
