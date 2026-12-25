# ADR-250: PRO Analytics Requirements Drilldown, Snapshot SSE Race Fix & Rendering Doc Parity

- **Status:** Accepted (`VERIFIED` locally; external/manual P1/P2 gates remain explicitly tracked)
- **Date:** 2026-12-25
- **Extends:** [ADR-244](./ADR-244-pro-maturity-analytics-and-v2-reconciliation.md), [ADR-246](./ADR-246-rendering-cleanup-unification-and-script-escape-parity.md), [ADR-249](./ADR-249-patch-release-1-1-2-and-dynamic-version-parity.md)
- **Scope:** `src/valdevra/analytics/{index,snapshots}.ts`, `server.ts`, `src/components/AnalyticsPanel.tsx`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `CHANGELOG.md`, `VALDEVRA-*.md`

## Context

Three usability, API parity, and documentation gaps surfaced during V2 PRO verification under `1.1.2`:

1. **Missing Requirement-Level Drilldown & Report Export Parity:** While `GET /api/valdevra/analytics/overview` returned aggregated domain (`38`), component (`79`), and integration (`8`) matrices, it omitted the `53` scored requirements (`ScoredRequirement`) and open `P1`/`P2` external gates (`8` items), `AnalyticsPanel.tsx` lacked a requirements/open-gates explorer or one-click Markdown report export, and `GET /api/valdevra/analytics/overview` did not expose the pure Markdown summary via `?format=markdown|md`. Meanwhile `POST /api/valdevra/analytics/snapshots` omitted `repository`, `domainProDistribution`, `proDistribution`, and `priorityDistribution` returned by `GET /snapshots`.
2. **Studio Snapshot Capture SSE Race Condition:** In `AnalyticsPanel.tsx`, `handleCaptureSnapshot()` cleared `compareFromRef` / `compareToRef` only after `await res.json()`. Because the backend's `captureNewSnapshot()` broadcasts `snapshot-recorded` over `/api/valdevra/analytics/events` immediately during the request, an incoming SSE event could trigger a concurrent `loadAnalytics()` using stale comparison refs and cause redundant double fetches.
3. **Rendering Status Documentation Lag:** `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md` still displayed `(updated through ADR-236)` and `176/176` rows, omitting the verified rendering cleanup, rejecting streaming `<Suspense>`, `renderIntoArray()` sibling ordering, and `escapeJsonForScript()` parity row from `ADR-246` (`177/177`).

## Decision

1. **Requirements Matrix & Markdown Report API Parity (Zero Core Overhead):**
   - Expose all `53` scored `requirements` on `AnalyticsOverviewPayload` (`src/valdevra/analytics/index.ts`) and export pure `formatAnalyticsOverviewMarkdown(overview)` detailing open `P1`/`P2` gates under `## Open External & Operational Gates (<N>)` alongside truthful repository and CI flags.
   - Add validated `?format=markdown|md|json` support on `GET /api/valdevra/analytics/overview` (enforcing `CONTROL_CHAR_RE` and rejecting unsupported formats with HTTP `400`) and return full `repository`, `domainProDistribution`, `proDistribution`, and `priorityDistribution` metadata on `POST /api/valdevra/analytics/snapshots`.
2. **Deterministic SSE Deduplication & Interactive Requirements SubView in `AnalyticsPanel.tsx`:**
   - Guard `handleCaptureSnapshot()` with `capturingInFlightRef`, pre-clear `compareFromRef`/`compareToRef`, track `lastHandledCaptureIdRef` against parsed SSE `snapshot-recorded` payloads to avoid duplicate reloads, and merge the returned `snapshot`/`diff` immediately into state.
   - Add the `Requirements (53)` tab (`Open Gates Only (8)`, `VERIFIED`, `PARTIAL`, `BLOCKED`, `P0`/`P1`/`P2` filters; `Priority (P0-P2)`, `PRO Readiness`, and `Implementation` sorting; expandable acceptance criteria, missing evidence, source/test files, and blocker notes) plus the `Copy Report` toolbar action.
3. **Rendering Status & Master Docs Sync (`177/177`, `241` ADRs):**
   - Synchronize `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md` through `ADR-250` (`177/177` rows `VERIFIED`, adding the `ADR-246` rendering row) and update `CHANGELOG.md`, `snapshots.ts` (`rootTestsCount: 68`), `analytics.test.ts` (`68` root tests), `scripts/test-production-server.mjs`, and all `VALDEVRA-*.md` specifications.

## Consequences

- `@valdevra/core` browser ESM weights remain completely untouched (**+0 B**).
- Users and automation can inspect every requirement gate interactively in Studio (`Requirements (53)`), copy Markdown audit reports in one click, or fetch `GET /api/valdevra/analytics/overview?format=markdown` directly.
- Local test suites expand to `68` root tests and production HTTP smoke assertions verify `?format=markdown`, invalid format `400` rejections, `53` requirements / `8` open gates, and `POST /snapshots` distribution parity (`hostedCiVerified: false`, `npmPublished: false`, and `8` P1/P2 external/manual gates remain honestly reported).
