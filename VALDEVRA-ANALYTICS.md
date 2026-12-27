# Valdevra.js (`VWF`) — Real-Time Implementation Analytics & Snapshot Architecture

**Last synchronized:** `2026-12-27` (`ADR-310`)  
**Implementation Root:** `src/valdevra/analytics/` (`types.ts`, `scoring.ts`, `registry.ts`, `snapshots.ts`, `index.ts`)  
**Zero Core Overhead Guarantee:** `@valdevra/core` does **not** import or bundle `src/valdevra/analytics/*`; browser core bundle weights remain unchanged.

## 1. Scoring Formulas & Normalized Weighting Policy

Every tracked framework and PRO requirement (`53` weighted requirements: `38` baseline functionality + `15` PRO engineering requirements) carries a five-factor normalized weight breakdown defined in `WEIGHTING_POLICY`:

| Factor | Weight Coefficient | Engineering Semantics |
| --- | ---: | --- |
| **Importance** | `0.35` (`35%`) | Impact on core framework correctness, security, and DX |
| **Complexity** | `0.20` (`20%`) | Stateful lifecycle, AST/lexical parsing, concurrency, or wire protocol depth |
| **Risk** | `0.20` (`20%`) | Security/SSRF/XSS/data-loss blast radius if defective |
| **Dependency** | `0.15` (`15%`) | Cross-subsystem fan-out across downstream domains |
| **User Value** | `0.10` (`10%`) | Production developer ergonomic and operational return |

$$\text{rawWeight} = 0.35 I + 0.20 C + 0.20 R + 0.15 D + 0.10 V$$

$$\text{normalizedWeight}_i = \frac{\text{rawWeight}_i}{\sum_{k=1}^{N} \text{rawWeight}_k}$$

### Anti-Inflation & Blocker Gating Rules

1. **Zero-Credit Rule (`scoreRequirements`):** Requirements with `status` in `MISSING`, `PLANNED`, or `IN DESIGN` (or lacking the `IMPLEMENTED` evidence flag) receive `0%` implementation, `0%` verification, `0%` integration, `0%` quality, `0%` readiness, and classification `PRO-0`.
2. **Blocker Cap & P0/P1 Gating:** Any requirement or domain with an active blocker (`blockers.length > 0` or `status === 'BLOCKED'`) or incomplete mandatory `P0`/`P1` gate cannot score `100%` readiness (`<= 79.9%` when blocked) and is capped below `PRO-5` (`<= PRO-4`).
3. **Dual Metric Separation:** `functionalCompletenessPct` evaluates baseline feature presence (`100%`) independently from `proProductionReadinessPct` (`89.3%`), which requires explicit PRO security, compatibility, accessibility, hosted CI, and external validation evidence.

## 2. Snapshot Store, Diff Engine & Regression Detection

- **Immutable Snapshots (`captureAnalyticsSnapshot`):** Captures frozen metadata, global metrics, separate domain `PRO-0`..`PRO-6` counts (`domainProDistribution`: `PRO-5=30`, `PRO-4=8`) and component-tree `PRO-0`..`PRO-6` counts (`proDistribution`: `PRO-5=10`, `PRO-4=69`), `P0`..`P3` open priority counts, all `38` domain summaries, all `79` component tree nodes, and all `53` scored requirements.
- **Historical Progression Included by Default:**
  - `snap-0001-adr-243`: Pre-V2 Analytics & Docs Sync baseline (`Functional=98.3%`, `PRO Readiness=83.7%`)
  - `snap-0002-adr-310`: Current V2/V8.0 live state (`Functional=100%`, `PRO Readiness=89.3%`, `+5.6%` PRO readiness delta, `0` regressions)
- **Ten Delta States (`diffAnalyticsSnapshots`):** `ADDED`, `IMPROVED`, `FIXED`, `NEWLY_VERIFIED`, `REMOVED`, `DEPRECATED`, `REGRESSED`, `UNCHANGED`, `BLOCKED`, `REOPENED`. Any `REGRESSED`, `REOPENED`, or newly `BLOCKED` transition is flagged automatically in `diff.regressions`.

## 3. Telemetry HTTP / SSE Endpoints & Studio Explorer

- `GET /api/valdevra/analytics/overview` — Full dual-score summary, `domainProDistribution`, component-tree `proDistribution`, reconciliation checks, 38 domains, 79 components, all 53 scored `requirements` (`ScoredRequirement`), 8 E2E workflows, and latest diff. Supports validated `?format=markdown|md|json` (`text/markdown` via `formatAnalyticsOverviewMarkdown()` including open `P1`/`P2` gates; rejects invalid/control-char formats with HTTP `400`).
- `GET /api/valdevra/analytics/snapshots` — Historical snapshot list (`snap-0001-adr-243` .. current, bounded to 50 retained snapshots) plus optional paired `?from=<id>&to=<id>` diff comparison (rejects unpaired or control-character IDs with HTTP `400`, unknown explicit IDs with HTTP `404`).
- `POST /api/valdevra/analytics/snapshots` — Records a new immutable snapshot (rejecting control characters in `label` with HTTP `400`), returns full `repository` and distribution summaries matching `GET /snapshots`, emits a tamper-evident `serverAuditLog` record, and broadcasts to SSE subscribers.
- `GET /api/valdevra/analytics/events` — Real-time Server-Sent Events (`analytics-sync`, `snapshot-recorded`) with `64`-stream concurrency cap (HTTP `503` beyond limit), heartbeat keepalive, and graceful shutdown draining.
- **Studio UI:** Accessible `PRO Analytics` tab in `StudioView.tsx` (`AnalyticsPanel.tsx`), supporting live interactive `From`/`To` snapshot pair diffing, SSE race-free snapshot capture, one-click Markdown `Copy Report`, and unified filtering/sorting across `Domains (38)`, `Components (79)`, `Requirements (53)` (`Open Gates Only (8)` + `P0`/`P1`/`P2` + status drilldown), `Snapshots`, and `E2E Matrix` while passing `auditAccessibilityHtml()` at `100/100` (`0` issues).

## 4. Truthful Environment & Git Metadata Boundaries

- Because the current workspace contains no `.git` metadata directory, `resolveHonestRepositoryMetadata()` explicitly reports `branch = "unavailable (no .git metadata in workspace)"`, `commitSha = "unavailable"`, and `parentSha = "unavailable"`.
- Verification distinguishes strictly between **local workspace passes** (`typecheck:strict`, `check:declarations`, `test`, `test:workspaces`, `test:compatibility`, `pack:check`, `test:production-server`, `docs:check`, `workflows:check`) and unexecuted **hosted gates** (`hostedCiVerified: false`, `npmPublished: false`).
