# ADR-293: Request Signer Header Smuggling, SRI Integrity, Currency Control-Char Hardening & `rscClient` Helper Reuse

- **Status:** Accepted
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V5.2
- **Scope:** `src/valdevra/security.ts`, `src/valdevra/viewInterop.ts`, `src/valdevra/i18n.ts`, `src/valdevra/rscClient.tsx`, `packages/core/src/core.test.ts`, `packages/react/src/react.test.tsx`

## Problem

An evidence-based audit of the live repository (`ADR-292` baseline, `479` workspace tests) identified four remaining security/correctness and helper-duplication gaps under Directive V5.2:

1. **`createRequestSigner().verify()` (`src/valdevra/security.ts`)**:
   - Checked `CONTROL_CHAR_RE.test(input.headerValue)` only when truthy and without verifying `typeof input.headerValue === 'string'`.
   - Parsed `t=` via `Number(s.slice(2))`, coercing empty `t=` to `0` (finite) and accepting non-decimal numeric formats (`0x...`, `1e12`), negative/fractional inputs, and unsafe integers exceeding `Number.MAX_SAFE_INTEGER`.
   - Allowed duplicate `t=` or `v1=` parameters to silently overwrite earlier values in comma-separated signature headers (header parameter smuggling), and accepted empty `v1=`.
   - Duplicated the strict `/^\d+$/` + `Number.isSafeInteger()` parsing logic already used in `createCsrfTokenManager().verifyToken()`.
2. **`isSafeIntegrity()` (`src/valdevra/viewInterop.ts`)**:
   - Trimmed `integrity` before checking `SRI_TOKEN_RE` without first rejecting untrimmed ASCII control characters via `CONTROL_CHAR_RE.test(integrity)`.
3. **`formatCurrency()` / `isValidCurrencyCode()` (`src/valdevra/i18n.ts`)**:
   - Trimmed and uppercased `currency` before checking format and never checked `typeof currency === 'string' || CONTROL_CHAR_RE.test(currency)` on the raw untrimmed string (`"USD\n"`, `"\rEUR"` passed through).
   - Retained an unused `isValidCurrencyCode()` helper and a redundant `new Intl.NumberFormat('en', ...)` validation pass.
4. **`src/valdevra/rscClient.tsx`**:
   - Retained a local `hasOwn()` wrapper calling `Object.prototype.hasOwnProperty.call(...)` and a local `new TextEncoder()` inside `consumeRscFlightStream()` instead of reusing `own` and `utf8` from `src/valdevra/runtimeInternals.ts` (matching `ADR-290`–`ADR-292`).

## Proposed Solution

1. In `src/valdevra/security.ts`:
   - Add module-local `failSec(code, message, statusCode = 400): never` and consolidate repeated `throw new ValdevraSecurityError(` call sites.
   - Add module-local `parseSafeDigits(raw: string): number | null` and reuse it in both `createCsrfTokenManager().verifyToken()` and `createRequestSigner().verify()`.
   - In `verify()`, validate `typeof hdr === 'string' && !CONTROL_CHAR_RE.test(hdr)` when `input.headerValue !== undefined`, reject empty/non-decimal/unsafe `t=`, reject empty `v1=`, and reject duplicate `t=` or `v1=` parameters with `{ valid: false, reason: 'Invalid signature header' }` while preserving forward compatibility for unknown versioned segments (e.g., future `v2=`).
2. In `src/valdevra/viewInterop.ts`:
   - Check `if (CONTROL_CHAR_RE.test(integrity)) return false;` before calling `integrity.trim()` in `isSafeIntegrity()`.
3. In `src/valdevra/i18n.ts`:
   - Inline currency validation inside `formatCurrency()`, validating `typeof currency === 'string' && !CONTROL_CHAR_RE.test(currency)` before `.trim().toUpperCase()`, formatting once inside `try/catch`, and throwing a single unified `RangeError` on invalid inputs.
4. In `src/valdevra/rscClient.tsx`:
   - Import `own` and `utf8` from `./runtimeInternals.ts`, replace local `hasOwn()` implementation with `own.call(obj, key)`, and reuse `utf8.encode()` inside `consumeRscFlightStream()` while retaining the per-stream stateful `new TextDecoder()` for concurrent multi-byte UTF-8 chunk safety.
5. In `src/valdevra/runtimeInternals.ts`, `security.ts`, `telemetry.ts`, `governance.ts`, and `styles.ts`:
   - Export `bytesToHex()` from `runtimeInternals.ts` and reuse it in `security.ts`, `telemetry.ts`, and `governance.ts` (keeping server-only `cryptoInternals.ts` out of the `@valdevra/core` browser entry).
   - Reuse `encodeBytesToBase64()` from `runtimeInternals.ts` in `security.ts` and `styles.ts` so `@valdevra/core` and `@valdevra/valdevra` browser ESM bundles stay strictly inside the `153,600 B` gzip budget without raising any limit.
6. Add regression tests in `packages/core/src/core.test.ts` and `packages/react/src/react.test.tsx`.

## Alternatives

- Leaving `CONTROL_CHAR_RE` checks only after `.trim()` — rejected because it permits untrimmed CRLF/NUL inputs at API boundaries.
- Raising the `@valdevra/core` browser ESM gzip budget (`153,600 B`) — rejected per Directive V5.2 (`LIGHTWEIGHT`); consolidating `failSec()` and `parseSafeDigits()` and removing dead `isValidCurrencyCode()` keeps `@valdevra/core` strictly within budget.

## Eight-Value Assessment

- **LIGHTWEIGHT:** Benefit: removes redundant `Intl.NumberFormat` instantiation, dead helper, and repeated `throw new ValdevraSecurityError` boilerplate while reusing `own`/`utf8`. Risk: none. Verification: `test:compatibility` browser ESM gzip budgets.
- **INDEPENDENT:** Benefit: preserves zero external runtime deps and native-first ownership. Risk: none. Verification: `pack:check` and browser metafile `0 node:*` checks.
- **COMPATIBLE:** Benefit: strict TS, preserves forward-compatible `v2=` signature segments and multi-byte streaming UTF-8 decoding. Risk: malformed headers now fail closed as intended. Verification: `typecheck:strict`, `check:declarations`, `test:workspaces`, `test:compatibility`.
- **PROFESSIONAL:** Benefit: consistent input-validation contracts and single-owner helpers across core and RSC client modules. Risk: none. Verification: regression tests and ADR record.
- **PERFORMANCE:** Benefit: eliminates redundant `Intl.NumberFormat('en', ...)` allocation per `formatCurrency()` call and per-stream `TextEncoder` allocation in `consumeRscFlightStream()`. Risk: none. Verification: workspace suite pass.
- **SECURE:** Benefit: closes signature header smuggling, non-decimal/unsafe timestamp coercion, untrimmed SRI control chars, and untrimmed currency control chars. Risk: none. Verification: `ADR-293` regression test matrix.
- **FAST:** Benefit: single-pass `split(',')` and single-pass `Intl.NumberFormat`. Risk: none. Verification: unit tests.
- **STABILITY:** Benefit: fails closed with structured error objects / `RangeError` instead of silent coercion or `TypeError`. Risk: none. Verification: full suite execution.

## Decision & Consequences

- **Decision:** APPROVED.
- **Consequences:**
  - `npm run test:workspaces` increases from **`479`** to **`481`** tests (`452` core/server/packages + `24` react + `5` unified `@valdevra/valdevra`), total ADRs increase from **`283`** to **`284`**, and verified Markdown docs increase from **`353`** to **`354`**.
  - All external/manual gates (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`, Dependabot, multi-browser/screen-reader sweep, soak endurance, live external credentials) remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
  - Repository URL metadata remains `valdevra/valdevra.js` matching the live `package.json` manifests (no unrequested manifest rename performed).
