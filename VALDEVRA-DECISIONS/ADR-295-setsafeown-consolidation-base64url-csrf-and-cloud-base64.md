# ADR-295: Shared `setSafeOwn` Consolidation, Strict Action CSRF Base64url Decoding & Cloud Base64 Reuse

- **Status:** Accepted
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V5.2
- **Scope:** `src/valdevra/runtimeInternals.ts`, `src/valdevra/ssr.ts`, `src/valdevra/testHttp.ts`, `src/valdevra/graphql.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/cloudArtifacts.ts`, `src/valdevra/data.ts`, `packages/core/src/core.test.ts`

## Problem

An evidence-based audit of the `ADR-294` workspace (`482` workspace tests) surfaced three remaining duplication and input-strictness gaps under Directive V5.2:

1. **Duplicate `setSafe*` property-setter wrappers (`6` modules)**:
   - `src/valdevra/{ssr,testHttp,graphql,edgeHttp,staticRender,cloudArtifacts}.ts` each defined their own identical `if (!key || UNSAFE_KEYS.has(key)) return; setOwn(target, key, value);` wrapper (`ssr.ts` and `testHttp.ts` still using inline `Object.defineProperty(...)`).
2. **Permissive base64url decoding in `createActionCsrfManager().verifyToken()` (`src/valdevra/data.ts`)**:
   - Unlike `src/valdevra/cryptoInternals.ts:fromBase64Url()`, `data.ts:fromBase64UrlBytes()` did not reject non-base64url characters (`+`, `/`, `=`, ASCII whitespace) or invalid `length % 4 === 1` inputs before calling `atob()`, allowing malleated CSRF token encodings to pass normalization.
3. **Duplicate manual base64 encoding loop (`src/valdevra/cloudArtifacts.ts`)**:
   - `toBase64Utf8()` duplicated the manual byte-to-binary-string `btoa()` loop already centralized in `runtimeInternals.ts:encodeBytesToBase64()`.

## Proposed Solution

1. In `src/valdevra/runtimeInternals.ts`:
   - Export `setSafeOwn(target: object, key: string, value: unknown): void` reusing the already-imported `UNSAFE_KEYS` and `setOwn`.
2. In `src/valdevra/{ssr,testHttp,graphql,edgeHttp,staticRender,cloudArtifacts}.ts`:
   - Replace all `6` duplicate `setSafe*` wrappers with `setSafeOwn` imported from `./runtimeInternals.ts`, and remove unused imports (`UNSAFE_SSR_KEYS` from `ssr.ts`, `setOwn` from `edgeHttp.ts` and `staticRender.ts`, and `setOwn` from `graphql.ts`).
3. In `src/valdevra/cloudArtifacts.ts`:
   - Replace the manual binary loop in `toBase64Utf8()` with `encodeBytesToBase64(utf8.encode(str))` from `./runtimeInternals.ts`.
4. In `src/valdevra/data.ts`:
   - Guard `fromBase64UrlBytes()` with `if (typeof input !== 'string' || !/^[A-Za-z0-9_-]*$/.test(input) || input.length % 4 === 1) return null;` (keeping server-only `cryptoInternals.ts` out of the `@valdevra/core` browser entry) and remove the per-call `Map` allocation in `decodeBase64ToBytes()` fallback using `B64_ALPHA.indexOf()`.
5. Additional single-owner consolidation keeping `@valdevra/core` strictly inside its `153,600 B` browser ESM gzip budget:
   - Replaced remaining raw `Object.defineProperty` blocks in `edgeHttp.ts` (×3, reusing `normalizeRequestHeaders()`) and `graphql.ts` (×1) with `setSafeOwn`, delegated `store.ts:safeDefineStoreProp` to `setSafeOwn`, and delegated `security.ts:clampInt`/`clampFinite` to `sanitizeFiniteInt`/`sanitizeFiniteNumber`.
6. Add `ADR-295` regression test in `packages/core/src/core.test.ts` verifying `setSafeOwn` prototype safety, strict action CSRF token rejection on padding/whitespace/`+`/`/`/invalid lengths, and zero-duplicate `setSafe*` / `encodeBytesToBase64` source invariants.

## Alternatives

- Importing `fromBase64Url` from `cryptoInternals.ts` into `data.ts` — rejected to preserve the architectural boundary keeping server-only `cryptoInternals.ts` out of `@valdevra/core` browser entry.

## Eight-Value Assessment

- **LIGHTWEIGHT:** Benefit: removes `6` duplicate `setSafe*` wrappers, `2` inline `Object.defineProperty` blocks, and `1` duplicate base64 loop, reducing bundle size with zero new dependencies. Risk: none. Verification: `test:compatibility` gzip budgets.
- **INDEPENDENT:** Benefit: zero external runtime dependencies preserved. Risk: none. Verification: `pack:check` and browser metafile checks.
- **COMPATIBLE:** Benefit: strict TS, preserves exact behavior for valid base64url tokens and own-property descriptors. Risk: malformed CSRF tokens with `+`/`/`/`=`/whitespace are now rejected as intended. Verification: `typecheck:strict`, `test:workspaces`, `test:compatibility`.
- **PROFESSIONAL:** Benefit: single-owner `setSafeOwn` and `encodeBytesToBase64` primitives across core and server modules. Risk: none. Verification: source invariant assertions in `core.test.ts`.
- **PERFORMANCE:** Benefit: smaller shared code footprint; fast regex pre-check rejects invalid tokens before base64 decoding. Risk: none. Verification: workspace suite pass.
- **SECURE:** Benefit: closes base64url malleability in `createActionCsrfManager().verifyToken()`. Risk: none. Verification: `ADR-295` CSRF token rejection matrix.
- **FAST:** Benefit: avoids unnecessary decoding work on malformed tokens. Risk: none. Verification: unit tests.
- **STABILITY:** Benefit: fails closed with `null` / `false` instead of silently normalizing invalid token syntax. Risk: none. Verification: full workspace and production smoke verification.

## Decision & Consequences

- **Decision:** APPROVED.
- **Consequences:**
  - `npm run test:workspaces` increases from **`482`** to **`483`** tests (`454` core/server/packages + `24` react + `5` unified `@valdevra/valdevra`), total ADRs increase from **`285`** to **`286`**, and verified Markdown docs increase from **`355`** to **`356`**.
  - All external/manual gates (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`, Dependabot, multi-browser/screen-reader sweep, soak endurance, live external credentials) remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
  - Repository URL metadata remains `valdevra/valdevra.js` matching the live `package.json` manifests.
