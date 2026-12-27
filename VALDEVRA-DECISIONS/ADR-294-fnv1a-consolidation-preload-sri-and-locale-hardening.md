# ADR-294: Shared FNV-1a Consolidation, Preload SRI Validation & Locale Control-Char Hardening

- **Status:** Accepted
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V5.2
- **Scope:** `src/valdevra/runtimeInternals.ts`, `src/valdevra/htmlInternals.ts`, `src/valdevra/viewInterop.ts`, `src/valdevra/styles.ts`, `src/valdevra/ssr.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/rsc.ts`, `src/valdevra/store.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/i18n.ts`, `packages/core/src/core.test.ts`

## Problem

A follow-up audit of the live workspace (`ADR-293` baseline, `481` workspace tests) found three remaining single-source and input-validation gaps under Directive V5.2:

1. **Duplicate inline FNV-1a hash loops (`7` sites across `6` modules)**:
   - `src/valdevra/styles.ts`, `src/valdevra/ssr.ts`, `src/valdevra/edgeHttp.ts` (×2), `src/valdevra/rsc.ts`, `src/valdevra/store.ts`, and `src/valdevra/staticRender.ts` each re-implemented inline 32-bit FNV-1a loops despite `runtimeInternals.ts` already exporting `fnv1aHex()`.
   - Additionally, `src/valdevra/rsc.ts` kept a local `setProp()` wrapper duplicating `setOwn()` from `runtimeInternals.ts`.
2. **Unvalidated preload SRI attribute (`src/valdevra/styles.ts`)**:
   - `renderAssetPreloadTags()` emitted `integrity="${escapeAttrValue(entry.integrity)}"` verbatim without checking W3C SRI format (`sha256`/`sha384`/`sha512`) or rejecting control characters, unlike `renderResourceHintTags()` in `src/valdevra/viewInterop.ts` (`ADR-293`).
3. **Unchecked control characters in `normalizeLocale()` (`src/valdevra/i18n.ts`)**:
   - `normalizeLocale()` trimmed and replaced `_` with `-` without rejecting non-string values or embedded ASCII control characters (`'en\x00-US'`, `'fr\r\nX-Inject: 1'`).

## Proposed Solution

1. In `src/valdevra/runtimeInternals.ts`:
   - Export `fnv1a(input: string | Uint8Array): number` returning the unsigned 32-bit FNV-1a hash and delegate `fnv1aHex(input: string | Uint8Array)` to it (preserving exact char-code hashing for strings and raw byte hashing for `Uint8Array`).
2. In `src/valdevra/htmlInternals.ts` and `src/valdevra/viewInterop.ts`:
   - Move `SRI_TOKEN_RE` and `isSafeIntegrity()` into `htmlInternals.ts` as the single source of truth and reuse it in `viewInterop.ts`.
3. In `src/valdevra/styles.ts`:
   - Delegate local `fnv1aHex(bytesOrText)` to `runtimeInternals.ts:fnv1aHex()` (preserving UTF-8 byte encoding for CSS strings via `textEnc.encode()`).
   - Validate `entry.integrity` with `isSafeIntegrity()` in `renderAssetPreloadTags()`, omitting invalid/control-char/non-standard integrity tokens and trimming valid SRI values.
4. In `src/valdevra/ssr.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/rsc.ts`, `src/valdevra/store.ts`, and `src/valdevra/staticRender.ts`:
   - Replace all remaining inline FNV-1a loops with `fnv1a()` (unpadded hex outputs: `weakHtmlEtag`, `computeWeakEtag`, asset `Uint8Array` ETag, `canonicalSerializePart`) or `fnv1aHex()` (8-char padded outputs: `digestErrorMessage`, `fnvHashHex`).
   - Replace local `setProp()` in `rsc.ts` with `setOwn as setProp` from `runtimeInternals.ts`.
5. In `src/valdevra/i18n.ts`:
   - Reject non-string inputs and embedded ASCII control characters (`CONTROL_CHAR_RE`) in `normalizeLocale()`, returning `'en'` while preserving normal whitespace trimming.
6. Add `ADR-294` regression test in `packages/core/src/core.test.ts` verifying `fnv1a`/`fnv1aHex` vectors, `computeWeakEtag()`, `renderAssetPreloadTags()` SRI filtering, `normalizeLocale()` control-char handling, and zero-duplicate-FNV-1a/`setProp` source invariants.

## Alternatives

- Allowing `fnv1a-*` tokens in `renderAssetPreloadTags()` — rejected because W3C Subresource Integrity only accepts `sha256`, `sha384`, and `sha512`.
- Converting all unpadded weak ETags to zero-padded 8-char hex — rejected to preserve exact existing ETag and serialization string contracts.

## Eight-Value Assessment

- **LIGHTWEIGHT:** Benefit: removes `7` duplicate FNV-1a loops, `1` duplicate `setProp` wrapper, and `1` duplicate `isSafeIntegrity` helper, freeing browser ESM gzip headroom in `@valdevra/core` and `@valdevra/valdevra`. Risk: none. Verification: `test:compatibility` gzip budget check.
- **INDEPENDENT:** Benefit: zero external runtime dependencies preserved. Risk: none. Verification: `pack:check` and browser metafile checks.
- **COMPATIBLE:** Benefit: strict TypeScript and exact output preservation across padded/unpadded hashes and UTF-8 asset hashing. Risk: non-standard/control-char preload `integrity` values are now omitted per W3C SRI. Verification: `test:workspaces`, `test:compatibility`, `typecheck:strict`.
- **PROFESSIONAL:** Benefit: single-owner internal primitives in `runtimeInternals.ts` and `htmlInternals.ts`. Risk: none. Verification: source invariant assertions in `core.test.ts`.
- **PERFORMANCE:** Benefit: smaller shared code size for JS engines to parse/JIT with zero added regex overhead. Risk: none. Verification: bundle and test suite runs.
- **SECURE:** Benefit: closes preload `<link>` SRI control-char/invalid-token gap and rejects embedded control characters in `normalizeLocale()`. Risk: none. Verification: `ADR-294` regression test.
- **FAST:** Benefit: single tight numeric FNV-1a loop shared across runtime modules. Risk: none. Verification: unit test vectors.
- **STABILITY:** Benefit: fails closed to `'en'` / omitted `integrity` on malformed inputs. Risk: none. Verification: full workspace and production smoke verification.

## Decision & Consequences

- **Decision:** APPROVED.
- **Consequences:**
  - `npm run test:workspaces` increases from **`481`** to **`482`** tests (`453` core/server/packages + `24` react + `5` unified `@valdevra/valdevra`), total ADRs increase from **`284`** to **`285`**, and verified Markdown docs increase from **`354`** to **`355`**.
  - All external/manual gates (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`, Dependabot, multi-browser/screen-reader sweep, soak endurance, live external credentials) remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
  - Repository URL metadata remains `valdevra/valdevra.js` matching the live `package.json` manifests.
