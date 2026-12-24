# ADR-223: SSR/Streaming `htmlInternals.ts` Consolidation & Authoritative Framework Records

- **Status:** Accepted / Verified
- **Date:** 2026-12-24
- **Categories:** Category 01 (Governance), Category 06 (Rendering Engine), Category 12 (SSR, Static Generation & Hydration), Category 18 (Security Engine), Category 36 (Documentation)
- **Files Changed:**
  - `src/valdevra/htmlInternals.ts`
  - `src/valdevra/ssr.ts`
  - `src/valdevra/streaming.ts`
  - `packages/server/src/server.test.ts`
  - `VALDEVRA-IMPLEMENTATION-STATUS.md`
  - Authoritative root framework records (`VALDEVRA-FRAMEWORK-MASTER-SPECIFICATION.md`, `VALDEVRA-FRAMEWORK-CATEGORY-MAP.md`, `VALDEVRA-FRAMEWORK-SUBSYSTEM-MAP.md`, `VALDEVRA-ARCHITECTURE.md`, `VALDEVRA-PACKAGE-MAP.md`, `VALDEVRA-DEPENDENCY-MAP.md`, `VALDEVRA-DEPENDENCY-POLICY.md`, `VALDEVRA-GAP-ANALYSIS.md`, `VALDEVRA-IMPLEMENTATION-ROADMAP.md`, `VALDEVRA-IMPLEMENTATION-QUALITY-GATES.md`, `VALDEVRA-TESTING.md`, `VALDEVRA-PERFORMANCE.md`, `VALDEVRA-SECURITY.md`, `VALDEVRA-COMPATIBILITY.md`, `VALDEVRA-STABILITY.md`)

## Context

1. After `ADR-222`, `src/valdevra/ssr.ts` and `src/valdevra/streaming.ts` were the last two rendering modules still maintaining duplicate `escapeHtml()`, `isSafeCspNonce()`, inline `nonceAttr` formatting, and URL userinfo parsing instead of reusing `src/valdevra/htmlInternals.ts`. Moreover, `streaming.ts` imported `escapeHtml` and `isSafeCspNonce` directly from `ssr.ts`, adding unnecessary module coupling.
2. `VALDEVRA-IMPLEMENTATION-STATUS.md` lagged behind at `ADR-199` even though `VALDEVRA-DECISIONS/` had progressed through `ADR-222`, and older docs still cited `19` `@valdevra/core` subpaths instead of the actual `21` subpaths (`22` export keys including `.`).
3. The Master Framework Directive (Section 11) specifies 16 authoritative root-level framework records alongside `VALDEVRA-DECISIONS/`, whereas only `VALDEVRA-IMPLEMENTATION-STATUS.md` (plus the rendering-specific gap/roadmap docs) existed at the root.

## Decision

1. **Shared `htmlInternals.ts` primitives:** Export `isSafeCspNonce()` from `src/valdevra/htmlInternals.ts` and delegate `safeNonceAttr()` to it.
2. **`ssr.ts` reuse without breaking public API:** Import `escapeHtmlAttr`, `isSafeCspNonce`, and `safeNonceAttr` from `htmlInternals.ts`, re-export `escapeHtml` (`escapeHtmlAttr`) and `isSafeCspNonce`, and use `safeNonceAttr()` inside `renderSsrDocument()`.
3. **`streaming.ts` decoupling:** Remove the `ssr.ts` import from `streaming.ts`; import `escapeHtmlAttr`, `hasHttpUserinfo`, and `safeNonceAttr` directly from `htmlInternals.ts`.
4. **Authoritative framework records:** Bring `VALDEVRA-IMPLEMENTATION-STATUS.md` up to `ADR-223` and add the 15 missing root-level `VALDEVRA-*.md` records synchronized strictly to verified repository evidence and honest open release gates (hosted Ubuntu CI, external providers, assistive-technology WCAG sweeps, multi-hour soak endurance, npm publication, and Dependabot alerts).

## Consequences

- Zero breaking public API changes; `ssr.escapeHtml === htmlInternals.escapeHtmlAttr` and `ssr.isSafeCspNonce === htmlInternals.isSafeCspNonce`.
- `streaming.ts` no longer couples to `ssr.ts` for HTML/nonce helpers.
- All 16 Section 11 authoritative framework records exist at the repository root and are checked by `npm run docs:check`.
