# ADR-340: RSC and Streaming Boundary Guards

**Status:** Accepted  
**Date:** `2026-12-28`  
**Scope:** `src/valdevra/rsc.ts`, `src/valdevra/streaming.ts`, `packages/server/src/server.test.ts`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`

## Context

Under **VALDEVRA.JS Master Engineering Directive V8.0**, a live audit of `src/valdevra/rsc.ts` and `src/valdevra/streaming.ts` (zero `@valdevra/core` browser bundle impact) found concrete input-validation, isolation, and header/Origin boundary defects:

1. `src/valdevra/rsc.ts`:
   - `defineClientReference()` stored caller-supplied `options.chunks` directly (mutable alias) without filtering non-string entries.
   - `rscElement()` spread array/non-object `props` onto `mergedProps`, and `renderRscFlightStream()` passed crafted `props: null`/array element nodes directly into `Object.entries()`.
   - `createRscHandler()` did not guard `options`, `options.actions` entries, or `options.allowedOrigins` entries against non-object/non-array/non-string shapes, and checked `origin ? rawOrigin : rawReferer` (after `.trim()`), allowing a whitespace/tab-only `Origin` header to fall back to `Referer` instead of failing closed.
2. `src/valdevra/streaming.ts`:
   - `buildPreloadLinks()` and `renderStreamingSsr()` did not guard `assets`, `options`, `preload`, or `islands` against non-array/null inputs, or `options.lang` against non-string values.
   - `sanitizeSseField()` and `formatSseFrame()` did not guard non-object/array payloads or non-string `id`/`event`/`comment` fields, and `assertSafeHttpHeaderEntry()` duplicated the RFC header-token regex instead of reusing `HTTP_HEADER_TOKEN_RE` from `htmlInternals.ts` and omitted `typeof value === 'string'`.
   - `createSseStream().toResponse()` did not guard `init` or `init.headers` against `null`/array values.

## Decision

1. Harden `defineClientReference()`, `rscElement()`, `renderRscFlightStream()`, and `createRscHandler()` in `src/valdevra/rsc.ts` to defensively clone `options.chunks` (guarding `Array.isArray(options.chunks)` while preserving `ADR-201`/`ADR-222` throwing-`toJSON()` E-frame downgrade), reject non-object/array props/options/actions, guard `allowedOrigins` elements, and evaluate `rawOrigin ? rawOrigin : rawReferer` so control-char/whitespace-only `Origin` headers fail closed with `403`.
2. Harden `buildPreloadLinks()`, `renderStreamingSsr()`, `sanitizeSseField()`, `assertSafeHttpHeaderEntry()`, `formatSseFrame()`, and `createSseStream().toResponse()` in `src/valdevra/streaming.ts` against malformed shapes/types and reuse `HTTP_HEADER_TOKEN_RE` from `src/valdevra/htmlInternals.ts`.
3. Add one regression test to `packages/server/src/server.test.ts` covering both modules (`563` workspace tests, `331` ADRs, `401` Markdown docs).
4. Sync `src/valdevra/analytics/snapshots.ts`, `analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `VALDEVRA-COMPATIBILITY.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, and `VALDEVRA-ANALYTICS.md` to `ADR-340` (`snap-0002-adr-340`), keeping honest `PRO-4` (`89.3%`) readiness and open external gates unchanged.

## Consequences

- Malformed RSC references, element nodes, handler configs, SSE frames, preload descriptors, and spoofed tab/whitespace `Origin` headers fail closed safely with zero bytes added to `@valdevra/core` or `@valdevra/valdevra` browser bundles.
- All external/manual gates (`0 P0`, `5 P1`, `3 P2`) and `gitAvailable: false` / `pnpm` absence remain accurately reported.
