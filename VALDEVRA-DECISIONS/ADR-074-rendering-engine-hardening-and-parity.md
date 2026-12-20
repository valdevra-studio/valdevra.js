# ADR-074: Rendering Engine Hardening, Diagnostic Parity & Header Safety

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/{view,viewInterop,streaming,ssr,staticRender}.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context

An audit of the Valdevra.js rendering engine following `ADR-073` surfaced several small, concrete correctness, security, and parity gaps across island serialization, hydration diagnostics, tree inspection/a11y traversal, resource hint/preload URL validation, URL hash handling, and static route hydration marker forwarding.

## Decision

1. **Island prop serialization (`src/valdevra/view.ts`)**:
   - Extend `safeSerializeJsonState(value, label)` with a contextual label and reuse it in `wrapIslandHtml()`.
   - Cyclic or `BigInt` island props now throw a structured `ValdevraViewError(..., 'STATE_SERIALIZATION_ERROR')` instead of an unhandled `TypeError`, and `<`, `\u2028`, and `\u2029` are escaped consistently.
2. **Hydration `marker-missing` diagnostics (`src/valdevra/view.ts`)**:
   - Emit `reportMismatch({ path, reason: 'marker-missing', expected, actual: 'missing' })` when an opening `<!--vwf-d-->`, `<!--vwf-for-->`, or `<!--vwf-eb-->` comment marker lacks its matching closing marker during `hydrateSlice()`.
3. **Render tree inspection & static a11y parity (`src/valdevra/view.ts`, `src/valdevra/viewInterop.ts`)**:
   - Recognize direct `Fragment`, `For`, `Portal`, `ErrorBoundary`, and `Suspense` references (in addition to `VWF_*` symbols) inside `inspectRenderTree()`, traversing static fallbacks and children.
   - Traverse `For` items/fallback, `Portal` children, and static `ErrorBoundary`/`Suspense` fallbacks inside `auditRenderTreeA11y()`.
   - Harden `isSafeHintHref()` in `viewInterop.ts` to reject protocol-relative `//` URLs and `data:image/svg+xml` URIs.
4. **Streaming preload header hardening (`src/valdevra/streaming.ts`)**:
   - Reject control characters, whitespace, and path-level `;`, `,`, and `\` delimiters in `isSafeAssetHref()` while preserving legitimate query-string semicolons (such as font axis queries), and emit trimmed `href` values in `buildPreloadLinks()`.
5. **SSR / Static route parity (`src/valdevra/ssr.ts`, `src/valdevra/staticRender.ts`)**:
   - Strip `#hash` fragments before splitting pathname and query in `matchPagePattern()` and `normalizeRoutePath()`.
   - Add `hydrationMarkers?: boolean` to `StaticRouteDefinition` and forward it to `renderViewToString()`.
   - Accept optional `{ method?: string }` in `createIsrEngine().toFetchResponse()` so `HEAD` responses omit the body while preserving headers.

## Verification

- Added `Phase 79` regression tests in `packages/core/src/core.test.ts`.
- Added `Phase 77` regression tests in `packages/server/src/server.test.ts`.
- Verified via workspace tests, strict typecheck, declaration checks, docs checks, and headless Chromium checks.
