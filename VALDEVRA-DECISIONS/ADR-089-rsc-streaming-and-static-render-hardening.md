# ADR-089: RSC, Streaming SSE & Static/ISR Render Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/rsc.ts`, `src/valdevra/streaming.ts`, `src/valdevra/staticRender.ts`, `packages/server/src/server.test.ts`

## Context

Continuing the security and reliability audit across Valdevra.js rendering modules following ADR-088, we audited `rsc.ts`, `streaming.ts`, `staticRender.ts`, and `seoA11y.ts` for prototype-pollution keys, cross-origin POST handling, timestamp overflow crashes, malformed request URL handling, and header parsing edge cases.

## Decisions

1. **React Server Components (`src/valdevra/rsc.ts`)**:
   - Hardened `rscElement()` to skip `__proto__`, `constructor`, and `prototype` keys and assign props via `Object.defineProperty`.
   - Enhanced `createRscHandler()` POST CSRF checks to compare `Origin` and `allowedOrigins` case-insensitively and fail closed with HTTP `403` when `Origin` is omitted and `Referer` is cross-origin or malformed.

2. **Streaming SSE (`src/valdevra/streaming.ts`)**:
   - Guarded `createSseStream().toResponse()` header merging against `__proto__`, `constructor`, and `prototype` keys (case-insensitive) and assigned merged entries via `Object.defineProperty`.

3. **Static & ISR Rendering (`src/valdevra/staticRender.ts`)**:
   - Guarded `buildStaticSite()` `nowMs`/`now()` and `getCachedSnapshot()` timestamps against JavaScript `Date` maximum bounds (`8_640_000_000_000_000` ms) to prevent `RangeError: Invalid time value`.
   - Used `Object.prototype.hasOwnProperty.call(params, key)` in `materializePattern()` so dynamic params named like prototype methods (e.g., `:toString`) cannot read `Object.prototype`.
   - Wrapped `new URL()` inside `createIsrEngine().resolve()` to return a clean HTTP `400` `IsrResolveResult` on malformed URLs.
   - Reused `setSafeStaticRecord()` for normalized `hdrs` accumulation inside `resolve()`.
   - Made `Cache-Control: no-cache` bypass matching case-insensitive.

4. **SEO & Accessibility Scanner (`src/valdevra/seoA11y.ts`)**:
   - Audited `JSON.parse()` call sites (JSON-LD validation and extraction) and confirmed both are safely wrapped and type-checked with zero changes needed.

## Verification

- Added **Phase 86** regression tests in `packages/server/src/server.test.ts`.
- Preserved `0` external runtime dependencies across all 11 `@valdevra/*` packages and `0` `node:*`/React imports in `@valdevra/core`.
