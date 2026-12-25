# ADR-247: TestHttp/Eval JSON & Control-Char Guards, Pre-Trim API Validation & Domain Maturity Reconciliation

- **Status:** Accepted
- **Date:** 2026-12-25
- **Supersedes / Extends:** [ADR-244](./ADR-244-pro-maturity-analytics-and-v2-reconciliation.md), [ADR-245](./ADR-245-api-control-char-userinfo-hardening-and-studio-splitting.md)
- **Scope:** `src/valdevra/testHttp.ts`, `src/valdevra/ai/evals/eval.ts`, `src/valdevra/analytics/*`, `src/components/AnalyticsPanel.tsx`, `server.ts`, `packages/server/src/server.test.ts`, `packages/ai-evals/src/ai-evals.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-*.md`

## Context

A verification and hardening pass following `ADR-244`–`ADR-246` uncovered three remaining security/boundary gaps and three analytics/documentation reconciliation drifts:

1. **Test HTTP Client & AI Eval JSON Boundary Gaps:**
   - `createTestHttpClient()` in `src/valdevra/testHttp.ts` (`@valdevra/server`) accepted control characters (`[\x00-\x1f\x7f]`) in `options.bearerToken`, forwarded `__proto__`/`constructor`/`prototype` entries inside `options.query`, and parsed response JSON via a flat `JSON.parse()` reviver without an explicit nesting depth ceiling.
   - `createLlmJudgeMetric()` in `src/valdevra/ai/evals/eval.ts` (`@valdevra/ai-evals`) parsed LLM judge JSON responses without prototype-pollution key filtering or recursive depth bounds.
2. **Pre-Trim Control-Character Validation Gaps in Studio Workbench Routes:**
   - Several `/api/valdevra/*` POST handlers in `server.ts` (`routing/compile`, `styles/scope`, `i18n/translate`, `security/audit`, `security/ssrf-check`, `cache/tag-demo`, and `ssr`) validated request bodies only after schema parsing without rejecting plain-object violations or untrimmed ASCII control characters upfront.
3. **Domain vs. Component-Tree PRO Distribution Drift:**
   - `src/valdevra/analytics/scoring.ts` and `AnalyticsPanel.tsx` previously reported only `proDistribution` (`10` `PRO-5`, `69` `PRO-4` across `79` component-tree nodes), while authoritative docs stated `31 PRO-5 / 7 PRO-4` domains and `DOM-05` was marked `status: 'VERIFIED'` in `CANONICAL_DOMAINS` despite `REQ-05-PRO` gating `DOM-05` at `PRO-4` (`PARTIAL`, `77.5%`).
   - Additionally, `VALDEVRA-PRO-COMPONENT-TREE.md` and `VALDEVRA-COMPONENT-STATUS.md` listed stale placeholder node IDs (`CMP-RND-KERNEL`, `CMP-RND-SIGNALS`, `CMP-RND-ENGINE`, `CMP-RND-FOR`, `CMP-RND-PORTAL`, `CMP-RND-HYDRATE`) instead of the exact 12 `CORE_RENDERING_PRIMITIVE_DEFS` in `src/valdevra/analytics/registry.ts`.

## Decision

1. **Harden `createTestHttpClient()` & `createLlmJudgeMetric()`:**
   - Reject ASCII control characters (`[\u0000-\u001f\u007f]`) in `createTestHttpClient` `bearerToken`, skip `UNSAFE_TEST_HTTP_KEYS` (`__proto__`, `constructor`, `prototype`) in `options.query`, and sanitize response JSON with `sanitizeTestHttpJson()` (`maxDepth = 32` + prototype-key stripping).
   - Add `sanitizeJudgeJson()` (`maxDepth = 16` + prototype-key stripping) to `createLlmJudgeMetric()` in `src/valdevra/ai/evals/eval.ts`.
2. **Enforce Pre-Trim Control-Char & Plain-Record Guards in `server.ts`:**
   - Guard `POST /api/valdevra/{routing/compile,styles/scope,i18n/translate,security/audit,security/ssrf-check,cache/tag-demo,ssr}` with `!isPlainRecord(rawBody) || hasControlCharsInStringFields(...)` returning HTTP `400` fail-closed before Zod/Valdevra schema `.trim()` or downstream calls.
3. **Separate Domain PRO Distribution & Reconcile Component Tree Docs:**
   - Add explicit `domainProDistribution` (`30` `PRO-5`, `8` `PRO-4`) alongside `proDistribution` (`10` `PRO-5`, `69` `PRO-4`) on `AnalyticsSnapshot` and `AnalyticsOverviewPayload`, update `DOM-05` in `CANONICAL_DOMAINS` to `PARTIAL` matching `REQ-05-PRO`, render both distributions explicitly in `AnalyticsPanel.tsx`, update snapshot progression (`snap-0002-adr-247`), and reconcile `VALDEVRA-*.md` tables with `CORE_RENDERING_PRIMITIVE_DEFS` and the exact `30 PRO-5 / 8 PRO-4` domain counts.

## Consequences

- `packages/server/src/server.test.ts` and `packages/ai-evals/src/ai-evals.test.ts` verify the new `TestHttpClient` and `createLlmJudgeMetric` invariants (`411` workspace tests total).
- `scripts/test-production-server.mjs` verifies HTTP `400` fail-closed rejection on control-character payloads across Studio routes and asserts `domainProDistribution` (`PRO-5: 30`, `PRO-4: 8`) in `/api/valdevra/analytics/overview`.
- All 38 domain scores, 79 component tree nodes, and authoritative `VALDEVRA-*.md` specifications remain 1:1 synchronized with `src/valdevra/analytics/`.
