# ADR-414: Complete Shared `bindAbortSignal()` Adoption, Scoped State Safe Cloning, and i18n/SSR Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-31
- **Release:** `1.1.2` (prepared source release)

## Context
Following `ADR-413`, a focused sweep across the remaining non-AI core, React, and server runtimes uncovered related consistency and boundary gaps:

1. **Remaining raw `AbortSignal.addEventListener` / `removeEventListener` sites:**
   - `src/valdevra/rscClient.tsx` (`consumeRscFlightStream()`), `src/valdevra/streaming.ts` (`renderStreamingSsr()` and `createSseStream()`), `src/valdevra/rsc.ts` (`renderRscFlightStream()`), `src/valdevra/realtime.ts` (`createSseSubscription()`), and `src/valdevra/repository.ts` (`createConnectionPool().acquire()`, `sleepWithSignal()`, and `checkDatabaseHealth()`) still used raw `.addEventListener('abort', ...)` / `.removeEventListener(...)` calls instead of the shared `bindAbortSignal()` helper in `src/valdevra/runtimeInternals.ts`.
   - Minimal `{ aborted }` signal stubs lacking DOM `EventTarget` methods could throw `TypeError`s in those call sites, and `streaming.ts` duplicated signal-binding boilerplate twice.
2. **Scoped state store boundary & TTL overflow (`src/valdevra/store.ts`):**
   - `createScopedStateManager()` read `options.maxHistory` without checking `isPlainObject(options)`, did not guard non-string keys in `set()`/`get()`/`delete()`, and used raw `Date.now() + ttlSeconds * 1000` (which overflows to `Infinity` for extreme finite `ttlSeconds` such as `1e308`) instead of `addFinite()` while keeping strict `structuredClone()` isolation required by `ADR-131`.
3. **i18n error sanitization & cookie option boundaries (`src/valdevra/i18n.ts`):**
   - `serializeLocaleCookie()` did not guard against `null`/non-object `options` or non-string `cookieName`/`path`, and `serializeLocaleCookie()`, `tStrict()`, and `formatCurrency()` interpolated untrusted strings into thrown errors without stripping control characters.
4. **SSR endpoint & render cache HTTP status bounds (`src/valdevra/ssr.ts`):**
   - `mountEndpoints()` forwarded unvalidated `ep.statusCode` (`NaN`, `Infinity`, out-of-range numbers) directly to `res.status()`, and `createRenderCache().toResponse()` did not fail closed with a typed `RangeError` (and safe `toSafeString()` formatting) on out-of-range HTTP statuses before calling `new Response(...)`.

## Decision
1. Adopt `bindAbortSignal()` from `src/valdevra/runtimeInternals.ts` across `src/valdevra/rscClient.tsx`, `src/valdevra/streaming.ts`, `src/valdevra/rsc.ts`, `src/valdevra/realtime.ts`, and `src/valdevra/repository.ts` (`acquire()`, `sleepWithSignal()`, `checkDatabaseHealth()`), ensuring minimal `{ aborted }` signal stubs never throw and abort listeners are deterministically unbound on completion or error.
2. Harden `createScopedStateManager()` in `src/valdevra/store.ts` with `isPlainObject(options)`, non-string key guards, and `addFinite()` TTL expiry bounds while preserving strict `structuredClone()` semantics (`ADR-131`).
3. Import `stripControlChars()` in `src/valdevra/i18n.ts`, sanitize `serializeLocaleCookie()`, `tStrict()`, and `formatCurrency()` error messages, and guard `serializeLocaleCookie()` `options` and `cookieName`/`path` types.
4. Enforce finite integer HTTP status code bounds (`100..599` fallback in `mountEndpoints()`, strict `200..599` `RangeError` with `toSafeString()` in `createRenderCache().toResponse()`) in `src/valdevra/ssr.ts`.
5. Add `ADR-414` regression tests across `packages/core/src/core.test.ts`, `packages/react/src/react.test.tsx`, and `packages/server/src/server.test.ts`, and sync analytics snapshot defaults (`ADR-414`, `405` ADRs), `scripts/test-production-server.mjs`, and `VALDEVRA-IMPLEMENTATION-STATUS.md`.

## Verification
- Verified with `npm run release:dry-run` (all package builds, root tests, workspace tests, compatibility checks including `@valdevra/core` browser ESM gzip budget `<= 153,600 B`, `pack:check` across npm/Yarn/Bun, `build`, `build:server`, `test:production-server`, `docs:check`, `workflows:check`, strict CLI `lint` + `audit a11y/seo/security`), `node scripts/publish-packages.mjs --dry-run`, `npm run typecheck:strict`, live Chromium UI inspection, `compile_applet`, and `lint_applet`.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed in container, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.
