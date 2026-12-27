# ADR-287: Shared Safe-Integer `toFiniteTokenCount()` Helper and Router `405` `Allow` Header

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/ai/models/{resilience,anthropic,gemini,openai,ollama}.ts`, `src/valdevra/router.ts`, `packages/{ai-models,core}/src/*.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/{snapshots,analytics.test}.ts`, status & analytics docs

## Context

A follow-up audit against the `ADR-286` baseline identified two concrete correctness and consistency gaps:

1. **Duplicate and inconsistent `toFiniteTokenCount()` helpers (`src/valdevra/ai/models/{anthropic,gemini,openai,ollama}.ts`)**: All four model provider adapters defined separate local `toFiniteTokenCount()` helpers. Anthropic, Gemini, and OpenAI returned unfloored fractional numbers; none rejected values above `Number.MAX_SAFE_INTEGER`; and all four coerced booleans via `Number(true) === 1`.
2. **Missing RFC 9110 §15.5.6 `Allow` header on router action-less `405` (`src/valdevra/router.ts`)**: When a mutating request hit a route without an `action` handler, `router.ts` returned `status: 405` from `jsonRes(actionResult, actionResult.status ?? ...)` without emitting `Allow: GET, HEAD`. All other `status: 405` paths across the framework already include `Allow`.

## Decision

1. Export a single shared `toFiniteTokenCount(val: unknown): number` from `src/valdevra/ai/models/resilience.ts` that accepts finite positive numbers or non-empty numeric strings, rejects booleans, `NaN`, `Infinity`, negatives, and values exceeding `Number.MAX_SAFE_INTEGER`, and floors positive fractional values consistently.
2. Reuse `toFiniteTokenCount` across `anthropic.ts`, `gemini.ts`, `openai.ts`, and `ollama.ts`, removing all four local duplicates.
3. Emit `allow: 'GET, HEAD'` in `src/valdevra/router.ts` whenever `actionResult.status === 405`.
4. Added 2 regression tests (`packages/ai-models/src/ai-models.test.ts` and `packages/core/src/core.test.ts`).

## Consequences

- Workspace tests advance from `469` to **`471`** (`443` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`).
- Total ADR count advances from `277` to **`278`** (`snap-0002-adr-287`, `348` verified Markdown files).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
