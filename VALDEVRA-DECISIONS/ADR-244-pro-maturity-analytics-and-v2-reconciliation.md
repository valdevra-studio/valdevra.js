# ADR-244: Zero-Core-Overhead PRO Maturity Analytics & V2 Reconciliation

- **Status:** Accepted
- **Date:** 2026-12-25
- **Supersedes / Extends:** [ADR-236](./ADR-236-integrations-vault-isolation-cleanup-and-safe-json.md), [ADR-243](./ADR-243-ai-protocol-sse-bounds-and-openapi-client-hardening.md)
- **Scope:** `src/valdevra/analytics/*`, `server.ts`, `src/components/AnalyticsPanel.tsx`, `src/components/StudioView.tsx`, `VALDEVRA-*.md`

## Context

Following `ADR-001` through `ADR-243`, Valdevra.js attained `100%` baseline functional coverage across all `38` canonical framework domains (`DOM-01`–`DOM-38`) and `67` native accessible UI components (`21` core + `46` pro) plus `12` core rendering primitives/subsystems. However:

1. Six V2 authoritative specification documents (`VALDEVRA-COMPONENT-STATUS.md`, `VALDEVRA-INTEGRATION-MATRIX.md`, `VALDEVRA-ANALYTICS.md`, `VALDEVRA-PRO-REQUIREMENTS.md`, `VALDEVRA-PRO-COMPONENT-TREE.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`) did not yet exist, and several root `VALDEVRA-*.md` documents lagged at `ADR-223`, `ADR-235`, or `ADR-243`.
2. Functional completeness alone (`100%`) conflated implemented capabilities with full enterprise PRO verification (`PRO-5`), masking real open external gates (Dependabot repo alerts, manual screen-reader/Firefox/WebKit sweeps, external production APM validation, hosted Ubuntu CI runner execution, npm `1.1.1` publish, and live external AI/integration credentials).

## Decision

1. **Isolated Optional Analytics Engine (`src/valdevra/analytics/*`):**
   - Implement `types.ts`, `scoring.ts`, `registry.ts`, `snapshots.ts`, and `index.ts` under `src/valdevra/analytics/` outside `@valdevra/core` browser entrypoints so `@valdevra/core` keeps `0 B` bundle overhead.
   - Separate `functionality` completion metrics (`100%`) from normalized `35/20/20/15/10` weighted PRO scores (`PRO Implementation`, `PRO Verification`, `PRO Integration`, `PRO Engineering Quality`, `PRO Production Readiness`).
   - Enforce deterministic P0/P1 blocker gating and zero-credit rules (`0%` readiness when unimplemented; `< 100%` readiness and capped `< PRO-5` whenever any open blocker or missing mandatory evidence exists).
2. **Immutable Snapshots, Diffing & Live Studio Telemetry:**
   - Capture deeply frozen snapshots (`snap-0001-adr-243` baseline -> `snap-0002-adr-244` live workspace) with 10-state delta classification and automatic regression detection.
   - Expose `/api/valdevra/analytics/overview`, `/api/valdevra/analytics/snapshots` (`GET`/`POST`), and `/api/valdevra/analytics/events` (`text/event-stream`) in `server.ts` with clean SSE connection draining on shutdown.
   - Add an accessible `PRO Analytics` tab (`AnalyticsPanel.tsx`) to lazy-loaded `StudioView.tsx`, keeping the landing bundle budget intact and scoring `100/100` under `auditAccessibilityHtml()`.
3. **Honest Metadata & Workspace Sync:**
   - Mark missing `.git` workspace metadata explicitly as `unavailable (no .git metadata in workspace)` rather than synthesizing git SHAs or branches, and distinguish local verification from hosted CI / npm registry / external provider states.

## Consequences

- `npm run test`, `packages/react/src/react.test.tsx`, `scripts/test-production-server.mjs`, `npm run docs:check`, and `npm run release:dry-run` verify the analytics scoring engine, API routes, SSE framing, WCAG accessibility compliance, and documentation links end-to-end.
