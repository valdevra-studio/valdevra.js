# ADR-269: Tracestate & `testHttp` Untrimmed Control-Char Guards and V2 Authoritative Doc Sync

- **Date:** 2026-12-26
- **Status:** Accepted & Verified (Local Workspace)
- **Domain Scope:** `DOM-28` (Observability, Telemetry & Analytics), `DOM-31` (Testing Framework), `DOM-36` (Documentation & Developer Ecosystem)

## Context

1. A targeted pre-trim control-character audit uncovered two remaining trim-before-validate gaps:
   - `parseTracestate()` and `formatTracestate()` (`src/valdevra/telemetry.ts`) called `.trim()` on `rawItem`, `key`, and `value` before checking `/[\x00-\x1f\x7f,=]/`, silently accepting malformed entries with leading/trailing ASCII control characters such as `"vendor=ok\r\n"`, `"\tvendor=ok"`, or `{ key: "vendor\r\n", value: "1\n" }`. Both functions also duplicated the inline ASCII control-character range instead of reusing `CONTROL_CHAR_RE` from `src/valdevra/htmlInternals.ts`.
   - `parseSetCookiePair()` (`src/valdevra/testHttp.ts`) split and trimmed `Set-Cookie` header lines without first checking them against the already-imported `CONTROL_CHAR_TEST_HTTP_RE` guard.
2. Authoritative V2 documentation files had drifted behind the live workspace (`VALDEVRA-ANALYTICS.md` at `ADR-263`, `VALDEVRA-COMPONENT-STATUS.md` and `VALDEVRA-PRO-REQUIREMENTS.md` at `ADR-250`, and the summary table/footer of `VALDEVRA-IMPLEMENTATION-STATUS.md` at `ADR-252` / `243` ADRs).

## Decision

1. **Telemetry tracestate hygiene (`src/valdevra/telemetry.ts`):**
   - Imported shared `CONTROL_CHAR_RE` from `./htmlInternals.ts`.
   - In `parseTracestate()`, rejected any `rawItem` matching `CONTROL_CHAR_RE.test(rawItem)` before calling `.trim()`, and replaced the inline control-char regex on `value` with explicit `,`/`=` checks.
   - In `formatTracestate()`, filtered entries where `typeof entry.key !== 'string' || typeof entry.value !== 'string' || CONTROL_CHAR_RE.test(entry.key) || CONTROL_CHAR_RE.test(entry.value)` before trimming, then validated non-empty trimmed strings against `,` and `=`.
2. **HTTP test client cookie-jar guard (`src/valdevra/testHttp.ts`):**
   - Added `if (CONTROL_CHAR_TEST_HTTP_RE.test(headerLine)) return null;` at the top of `parseSetCookiePair()` before splitting or trimming cookie name/value pairs.
3. **Regression coverage (`packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`):**
   - Added `ADR-269` tests verifying `parseTracestate()` and `formatTracestate()` drop untrimmed control-character entries while preserving valid siblings, and verifying `createTestHttpClient()` ignores `Set-Cookie` headers containing untrimmed control characters.
4. **Authoritative V2 doc sync & analytics snapshot bump:**
   - Updated `src/valdevra/analytics/snapshots.ts` (`ADR-269`, `adrCount: 260`, `workspaceTestsCount: 438`), `analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-ANALYTICS.md`, `VALDEVRA-COMPONENT-STATUS.md`, `VALDEVRA-PRO-REQUIREMENTS.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, and `VALDEVRA-IMPLEMENTATION-STATUS.md` (adding `ADR-253`–`ADR-269` phase rows and updating the summary baseline).

## Consequences

- W3C `tracestate` parsing/formatting and `createTestHttpClient()` `Set-Cookie` parsing fail closed on untrimmed ASCII control characters prior to `.trim()`, reusing the single shared `CONTROL_CHAR_RE` definition in `htmlInternals.ts`.
- All authoritative V2 records, analytics snapshot assertions, and the implementation status matrix are reconciled through `ADR-269` (`260` ADRs, `438` workspace tests).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
