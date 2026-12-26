# ADR-265: HMR `pagehide` Cleanup, JSON-LD Prototype/Depth Sanitization, and Single-Pass PII Guardrail Redaction

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/compiler.ts`, `src/valdevra/seoA11y.ts`, `src/valdevra/ai/evals/guardrails.ts`, `packages/core/src/core.test.ts`, `packages/ai-evals/src/ai-evals.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

A follow-up audit of listener cleanup, `JSON.parse()` call sites, and dynamic `new RegExp()` sites across `src/valdevra/` confirmed that `auth.ts`, `cloudArtifacts.ts`, `storage.ts`, `artifacts.ts`, `edgeHttp.ts`, `graphql.ts`, `security.ts`, `ai/models/{sse,resilience}.ts`, and `ai/protocols/{a2a,mcp}.ts` already sanitize parsed payloads, while identifying three concrete improvements:

1. **HMR `EventSource` lifecycle gap (`src/valdevra/compiler.ts`)**: `createLiveReloadScript()` opened `new EventSource(ssePath)` without closing it on `pagehide`, leaving SSE connections open across navigation and bfcache transitions.
2. **Unsanitized JSON-LD extraction (`src/valdevra/seoA11y.ts`)**: `extractSeoMetadataFromHtml()` parsed `<script type="application/ld+json">` from arbitrary HTML and returned the raw `JSON.parse(rawJson)` object(s) directly in `jsonLd`, bypassing prototype-key filtering and recursion-depth bounds.
3. **Duplicate `RegExp` compilation in PII guardrail (`src/valdevra/ai/evals/guardrails.ts`)**: `redactWithRules()` compiled `new RegExp(rule.pattern.source, flags)` twice per matching rule (once for `.test()`, once for `.replace()`).

## Decision

1. **Close HMR `EventSource` on `pagehide` (`src/valdevra/compiler.ts`)**: Added `window.addEventListener("pagehide",function(){es.close();});` inside `createLiveReloadScript()`.
2. **Sanitize JSON-LD via shared `sanitizeJsonTree` (`src/valdevra/seoA11y.ts`)**: Imported `sanitizeJsonTree` from `./runtimeInternals.ts` and wrapped `JSON.parse(rawJson)` inside `extractSeoMetadataFromHtml()`, stripping unsafe prototype keys (`__proto__`, `constructor`, `prototype`) and rejecting nesting beyond depth `32`. Consolidated repeated meta/OG/Twitter assignment boilerplate with local `setIfUndef()`, `str()`, and `isRec()` helpers so both `@valdevra/core` and `@valdevra/valdevra` browser ESM bundles stay below their `153,600 B` gzip budget.
3. **Single-pass PII redaction (`src/valdevra/ai/evals/guardrails.ts`)**: Replaced `.test()` + second `new RegExp()` with a single `out.replace(re, () => { hit = true; return replacement; })`, preserving exact `matchedLabels` detection even when `replacement` equals the matched text.
4. **Regression tests**:
   - Added `ADR-265` test in `packages/core/src/core.test.ts` verifying `pagehide` cleanup in `createLiveReloadScript()` plus prototype-key stripping and depth capping in `extractSeoMetadataFromHtml()`.
   - Added `ADR-265` test in `packages/ai-evals/src/ai-evals.test.ts` verifying single-pass `createPiiRedactionGuardrail()` records `matchedLabels` when `replacement` equals the matched text.

## Consequences

- HMR dev clients now close SSE connections cleanly on `pagehide`.
- Extracted JSON-LD objects are free of unsafe prototype keys and bounded in nesting depth with zero extra runtime dependencies or bundle budget increases (net smaller unpacked tarball size for `@valdevra/core` and `@valdevra/valdevra`).
- PII guardrail redaction compiles each rule regex once per pass instead of twice.
- Workspace tests advance from `429` to **`431`** (`405` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `255` to **`256`** (`snap-0002-adr-265`, `326` verified Markdown files). External/manual gates remain honestly open at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
