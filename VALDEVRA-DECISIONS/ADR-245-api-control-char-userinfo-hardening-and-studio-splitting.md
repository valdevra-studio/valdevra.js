# ADR-245: API Pre-Trim Control-Char & Userinfo Guards, Studio Panel Splitting, and Verification Reconciliation

- **Status:** Accepted
- **Date:** 2026-12-25
- **Supersedes / Extends:** [ADR-244](./ADR-244-pro-maturity-analytics-and-v2-reconciliation.md)
- **Scope:** `server.ts`, `src/valdevra/integrations.ts`, `src/components/StudioView.tsx`, `vite.config.ts`, `src/valdevra/analytics/*`, `scripts/test-production-server.mjs`

## Context

An end-to-end verification pass across `server.ts`, `src/valdevra/analytics/*`, and production build assets identified four concrete opportunities to tighten correctness, security, and client chunking:

1. **Pre-Trim Control-Char & Userinfo Gaps in `server.ts`:** Several validation schemas applied `.trim()` before checking `CONTROL_CHAR_RE` (on `/api/valdevra/channels/:room/events`, `/api/valdevra/isr-demo`, `/api/valdevra/isr/revalidate`, `/api/valdevra/seo/sitemap`, and `/api/valdevra/integrations/*`), `isValidHttpUrl()` omitted `hasHttpUserinfo()` checks, `/api/valdevra/seo/sitemap` omitted scheme/userinfo validation on `ogImage`, `GET /api/valdevra/integrations` cast `category` unsafely without allowlist validation, and `GET /api/valdevra/analytics/snapshots?from=&to=` returned HTTP `200` with `diff: null` when explicit snapshot IDs did not exist.
2. **Eager Studio Inspector Bundle:** `StudioView.tsx` statically imported `RuntimeInspectorPanel`, `AiAgentInspectorPanel`, `IntegrationsPanel`, and `AnalyticsPanel`, shipping analytics registry data even when opening the editor/output tabs.
3. **Analytics Verification Evidence Accuracy:** `DEFAULT_VERIFICATION_EVIDENCE` listed `rootTestsCount: 108` rather than the actual `npm test` suite count, and component export parity relied on static assertion arrays without an automated cross-check against live runtime exports.

## Decision

1. **Fail-Closed HTTP Validation (`server.ts` & `src/valdevra/integrations.ts`):**
   - Reuse `CONTROL_CHAR_RE` and `hasHttpUserinfo` from `src/valdevra/htmlInternals.ts` inside `isValidHttpUrl`, `isValidCanonicalUrl`, and `POST /api/valdevra/seo/sitemap` (`ogImage` validated via `isValidCanonicalUrl`).
   - Add pre-trim plain-object & control-character checks before `v.string().trim()` mutates request payloads on ISR, channels SSE, SEO sitemap, and integrations endpoints; map `INVALID_HEADER`, `INVALID_SECRET_KEY`, and `INVALID_SCOPE` integration errors to HTTP `400`.
   - Export `INTEGRATION_CATEGORIES` from `src/valdevra/integrations.ts` and validate `GET /api/valdevra/integrations?category=` with `v.enum(INTEGRATION_CATEGORIES)` (`400` on invalid value).
   - Return HTTP `404` from `GET /api/valdevra/analytics/snapshots` when explicit `from`/`to` snapshot identifiers cannot be resolved.
2. **Studio Inspector Code Splitting (`StudioView.tsx` & `vite.config.ts`):**
   - Convert `RuntimeInspectorPanel`, `AiAgentInspectorPanel`, `IntegrationsPanel`, and `AnalyticsPanel` to `React.lazy()` boundaries inside `StudioView.tsx` and split `src/valdevra/analytics/*` into its own `valdevra-analytics` chunk group in `vite.config.ts`.
3. **Honest Evidence & Live Export Reconciliation (`src/valdevra/analytics/`):**
   - Reconcile `DEFAULT_VERIFICATION_EVIDENCE` (`rootTestsCount: 66`, `workspaceTestsCount: 408`) and repository ADR metadata (`ADR-245`, `236` ADRs) with measured suites, and enforce 1:1 runtime export checks for all `21` core UI components, `46` pro UI components, `12` rendering subsystem nodes, `9` integration categories, and `12` integration manifests in `analytics.test.ts`.

## Consequences

- `npm test`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run pack:check`, `npm run test:production-server`, `npm run docs:check`, `npm run workflows:check`, and strict CLI audits verify all guards and lazy bundle budgets cleanly.
