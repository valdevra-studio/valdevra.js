# ADR-296: Protocol Redirect Header-Token Validation, Artifact JSON Cycle Guard & `setOwn` Consolidation

- **Status:** Accepted
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V5.2
- **Scope:** `src/valdevra/ai/protocols/security.ts`, `src/valdevra/artifacts.ts`, `src/valdevra/tenancy.ts`, `src/valdevra/edgeHttp.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`, `packages/server/src/server.test.ts`

## Problem

An evidence-based audit of the `ADR-295` workspace (`483` workspace tests) found two defensive validation gaps and `12` remaining verbose raw `Object.defineProperty(...)` blocks duplicating `setOwn` / `setSafeOwn`:

1. **Missing HTTP header-token check in `fetchProtocolWithRedirects()` (`src/valdevra/ai/protocols/security.ts`)**:
   - Unlike `sanitizeProtocolHeaders()` in the same module, `fetchProtocolWithRedirects()` checked `DANGEROUS_KEYS` and `CONTROL_CHAR_RE` on `init.headers` keys without validating `HTTP_HEADER_TOKEN_RE`, allowing non-token header names (spaces, colons, parentheses) to pass through.
2. **Missing cycle guard in `sanitizeArtifactJson()` (`src/valdevra/artifacts.ts`)**:
   - Unlike `cloudArtifacts.ts:sanitizeCloudMeta()`, `sanitizeArtifactJson()` had no `WeakSet` ancestor tracking and only hit depth limit `32` if passed a cyclic object graph.
3. **Remaining raw `Object.defineProperty` duplicates (`12` sites across `4` modules)**:
   - `ai/protocols/security.ts` (×4), `artifacts.ts` (×2), `tenancy.ts` (×3), and `edgeHttp.ts` (×3 route param matchers and `createFetchHandler` request headers) duplicated `setOwn()` / `setSafeOwn()` from `src/valdevra/runtimeInternals.ts`.

## Proposed Solution

1. In `src/valdevra/ai/protocols/security.ts`:
   - Enforce `!HTTP_HEADER_TOKEN_RE.test(k)` when copying `init.headers` in `fetchProtocolWithRedirects()` (reusing the already-imported regex).
   - Replace all `4` raw `Object.defineProperty` blocks with `setOwn` from `../../runtimeInternals.ts`.
2. In `src/valdevra/artifacts.ts`:
   - Add `ancestors: WeakSet<object> = new WeakSet()` cycle detection to `sanitizeArtifactJson()` throwing `TypeError('Circular reference detected in artifact JSON')`.
   - Replace both raw `Object.defineProperty` blocks with `setOwn` from `./runtimeInternals.ts`.
3. In `src/valdevra/tenancy.ts` and `src/valdevra/edgeHttp.ts`:
   - Replace all `3` raw `Object.defineProperty` blocks in `tenancy.ts` with `setOwn`, and the last `3` raw `Object.defineProperty` blocks in `edgeHttp.ts` (route param matchers and `createFetchHandler` headers) with `setSafeEdgeProperty` (`setSafeOwn`).
4. Add `ADR-296` regression tests in `packages/ai-protocols/src/ai-protocols.test.ts` and `packages/server/src/server.test.ts`.

## Alternatives

- Allowing `fetchProtocolWithRedirects()` to forward non-token header names to `fetch()` — rejected because invalid header names should fail closed at the Valdevra protocol boundary consistently with `sanitizeProtocolHeaders()`.

## Eight-Value Assessment

- **LIGHTWEIGHT:** Benefit: removes `12` verbose raw `Object.defineProperty` descriptors across `4` modules with zero new dependencies. Risk: none. Verification: `test:compatibility` and `pack:check`.
- **INDEPENDENT:** Benefit: zero external runtime dependencies preserved. Risk: none. Verification: `pack:check`.
- **COMPATIBLE:** Benefit: strict TS and consistent RFC 9110 header-token handling. Risk: invalid non-token header names are now filtered instead of passed through. Verification: `typecheck:strict`, `test:workspaces`, `test:compatibility`.
- **PROFESSIONAL:** Benefit: single-owner `setOwn`/`setSafeOwn` and consistent cycle detection across artifact modules. Risk: none. Verification: `ADR-296` invariant tests.
- **PERFORMANCE:** Benefit: fails fast on cyclic graphs without 32 recursive calls; smaller parsed module size. Risk: none. Verification: suite pass.
- **SECURE:** Benefit: blocks non-token header names in outbound protocol redirect fetches. Risk: none. Verification: `ADR-296` protocol test matrix.
- **FAST:** Benefit: single regex token check per header entry. Risk: none. Verification: unit tests.
- **STABILITY:** Benefit: explicit `TypeError` on circular graphs and safe filtering of malformed header names. Risk: none. Verification: full suite and production smoke verification.

## Decision & Consequences

- **Decision:** APPROVED.
- **Consequences:**
  - `npm run test:workspaces` increases from **`483`** to **`485`** tests (`456` core/server/packages + `24` react + `5` unified `@valdevra/valdevra`), total ADRs increase from **`286`** to **`287`**, and verified Markdown docs increase from **`356`** to **`357`**.
  - All external/manual gates (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`, Dependabot, multi-browser/screen-reader sweep, soak endurance, live external credentials) remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
  - Repository URL metadata remains `valdevra/valdevra.js` matching the live `package.json` manifests.
