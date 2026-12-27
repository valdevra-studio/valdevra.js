# ADR-306: Auth Custom Clock Normalization, Jobs Date-Range Clamp & Bun Test Runtime Parity

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

A follow-up audit of remaining `new Date(ms).toISOString()`, custom clock (`nowFn()`), and `availableAt` timestamp calculations, alongside a live `bun test` (`Bun 1.4.5`) probe across the workspace packages, surfaced three concrete issues:

1. **`src/valdevra/auth.ts` unguarded `nowFn()` calls:** Inside `createOAuth2Client()`, `createAuthorizationUrl()` (`nowMs = nowFn()`), `handleCallback()` (`nowMs = nowFn()`), and `refreshAccessToken()` (`new Date(nowFn()).toISOString()`) did not normalize caller-supplied clocks through `normalizeFiniteNowMs()`, allowing finite out-of-range (`|ms| > 8_640_000_000_000_000`) or non-finite values to throw `RangeError: Invalid time value`. Similarly, `createServerSessionStore().buildSetCookieHeader()` subtracted raw `nowFn()` from `effectiveExpiryMs(...)`, risking `Max-Age=NaN` on non-finite clocks.
2. **`src/valdevra/jobs.ts` finite `availableAt` overflow:** In `createJobQueue().enqueue()`, `Number.isFinite(now + delayMs) ? now + delayMs : 8_640_000_000_000_000` failed to clamp finite sums greater than ECMAScript's maximum `Date` timestamp (`8_640_000_000_000_000`), allowing callers passing huge finite `delayMs` values to store timestamps that later throw `RangeError` when formatted via `toISOString()`.
3. **Hardcoded runtime expectation in `packages/core/src/core.test.ts`:** Running the workspace test suites under `Bun 1.4.5` revealed `detectRuntimeEnvironment()` correctly returning `'bun'`, while the test asserted `'node'`. (Note: `@valdevra/cli` tests that invoke `process.execPath` with `node --test` flags remain Node-targeted.)

## Decision

1. Normalize all four remaining `nowFn()` call sites in `src/valdevra/auth.ts` (`buildSetCookieHeader()`, `createAuthorizationUrl()`, `handleCallback()`, and `refreshAccessToken()`) via `normalizeFiniteNowMs(undefined, nowFn)`.
2. Clamp `job.availableAt` in `src/valdevra/jobs.ts` `enqueue()` using `Math.min(8_640_000_000_000_000, now + delayMs)` (handles both finite overflow past ECMAScript max `Date` and `+Infinity`, while slightly reducing `@valdevra/core` bundle bytes).
3. Update `packages/core/src/core.test.ts` to assert `'bun'` when `globalThis.Bun` is defined and `'node'` otherwise, and add two targeted regression tests:
   - `packages/core/src/core.test.ts`: `ADR-306: createJobQueue clamps huge finite delayMs to ECMAScript max Date range`
   - `packages/server/src/server.test.ts`: `ADR-306: auth OAuth2 client and session cookie helper normalize out-of-range and NaN custom clocks`
4. Synchronize analytics snapshot metadata (`snap-0002-adr-306`, `297` ADRs, `502` workspace tests, `367` Markdown docs) and authoritative status docs.

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run workflows:check`, `npm run pack:check`, `npm run build && npm run test:production-server`, `compile_applet` + `lint_applet`, and strict CLI lint/a11y/SEO/security audits).
- Verified locally on `Bun 1.4.5` for `types`, `core`, `server`, `react`, and all five `ai-*` workspace test suites (`466/466` passing; `cli` runner tests remain Node-specific).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
