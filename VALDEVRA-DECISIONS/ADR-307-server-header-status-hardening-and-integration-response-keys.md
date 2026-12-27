# ADR-307: Server Request-ID Control Chars, Integer Error Status, WS Header Forwarding & Integration Unsafe Keys

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

A follow-up audit across `server.ts`, `src/valdevra/integrations.ts`, `src/valdevra/cli.ts`, `src/valdevra/ai/`, and remaining `decodeURIComponent()` / `new RegExp()` / timer sites surfaced four concrete hardening gaps (all outside `@valdevra/core`, zero browser ESM bundle impact):

1. **`server.ts` `x-request-id` reflection only stripped `\r`, `\n`, `\0`:** Other ASCII control characters (`\x01-\x08`, `\x0b`, `\x0c`, `\x0e-\x1f`, `\x7f`) could still pass through to `res.setHeader('x-request-id', ...)`.
2. **`server.ts` Express error handler accepted non-integer status codes:** `rawStatus >= 400 && rawStatus < 600` allowed floats (such as `404.5`) to reach `res.status(status)`.
3. **`server.ts` WebSocket upgrade header forwarding:** `wss.on('connection')` copied `req.headers` into a plain object without filtering `UNSAFE_KEYS` / `CONTROL_CHAR_RE` or joining string-array headers, and without using `setOwn()`.
4. **`src/valdevra/integrations.ts` response header filtering:** `executeExternalApi()` omitted sensitive headers (`set-cookie`, `cookie`, `authorization`, `proxy-authorization`, `x-api-key`) but did not explicitly skip `UNSAFE_KEYS` (such as `constructor` or `__proto__`) when constructing `safeHeaders`.

## Decision

1. Update `server.ts`:
   - Import `UNSAFE_KEYS` from `./src/valdevra/htmlInternals.ts` and `setOwn` from `./src/valdevra/runtimeInternals.ts`.
   - Strip all ASCII control characters via `.replace(/[\x00-\x1f\x7f]/g, '')` in `x-request-id` reflection.
   - Require `Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600` in the Express error handler.
   - Skip `UNSAFE_KEYS` / `CONTROL_CHAR_RE`, join array-valued headers with `', '`, and assign via `setOwn()` in `wss.on('connection')`.
2. Skip `UNSAFE_KEYS.has(lower)` when building `safeHeaders` in `src/valdevra/integrations.ts` `executeExternalApi()`.
3. Add regression test `ADR-307: server.ts hardens x-request-id, error status, and WS headers; integrations filters unsafe response header keys` in `packages/server/src/server.test.ts` (raising `workspaceTestsCount` to `503`).
4. Synchronize analytics snapshot metadata (`snap-0002-adr-307`, `298` ADRs, `503` workspace tests, `368` Markdown docs) and authoritative docs (including correcting Phase 286's measured Bun test count to `466/466`).

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run workflows:check`, `npm run pack:check`, `npm run build && npm run test:production-server`, `compile_applet` + `lint_applet`, and strict CLI lint/a11y/SEO/security audits).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
