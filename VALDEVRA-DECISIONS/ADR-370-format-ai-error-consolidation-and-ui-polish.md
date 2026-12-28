# ADR-370: Consolidate `formatAiErrorMessage` Across AI Modules and Fix Studio/Benchmarks/CLI Responsive Polish

- **Status:** Accepted (`2026-12-28`)
- **Scope:** `src/valdevra/ai/{types,agents,toolExecutor}.ts`, `src/valdevra/ai/agents/llmAgent.ts`, `src/valdevra/ai/protocols/{a2a,mcp}.ts`, `src/valdevra/ai/evals/{observability,eval}.ts`, `packages/ai-core/src/ai-core.test.ts`, `src/components/{StudioView,BenchmarksView,CliView}.tsx`, PRO Analytics snapshot metadata, status docs

## Context

Following the complete codebase and live browser audit after `ADR-369`:

1. **Duplicate AI error formatting helpers & unsafe catch conversions:** `formatErrorMessage()` was duplicated independently in `src/valdevra/ai/agents.ts`, `src/valdevra/ai/toolExecutor.ts`, and `src/valdevra/ai/evals/observability.ts`, with inconsistent `Symbol` handling and fallback strings (`'Unknown error'` vs `'[Unstringifiable error]'`). Meanwhile, arbitrary error catch handlers in `protocols/a2a.ts`, `protocols/mcp.ts`, `agents/llmAgent.ts`, and `evals/eval.ts` used `err instanceof Error ? err.message : String(err)`, which throws when catching `Symbol` or unstringifiable values (such as `Object.create(null)` or throwing `toString()`).
2. **Live browser layout defects (verified via `playwright-cli` on desktop `1440×900` and mobile `390×844`):**
   - `StudioView.tsx`: Inspector tab strip hard-clipped `Integrations` mid-letter and hid `PRO Analytics` on mobile (`390×844`), and the code `<textarea>` soft-wrapped long lines (desyncing line numbers on narrower viewports).
   - `BenchmarksView.tsx`: `Peak Throughput` wrapped `(view-virtual-window)` awkwardly mid-token across two lines.
   - `CliView.tsx`: Long lines in the generated-file preview touched the dark border edge with no right padding, and line numbers scrolled out of view horizontally.

## Decision

1. Export shared `formatAiErrorMessage(error: unknown): string` from `src/valdevra/ai/types.ts` (zero `@valdevra/core` browser bundle impact), handling `Error`, `string`, `symbol`, and throwing/null-prototype values safely (`'Unknown error'`).
2. Delete the 3 duplicate local `formatErrorMessage()` implementations (`agents.ts`, `toolExecutor.ts`, `evals/observability.ts`) and adopt `formatAiErrorMessage()` in `protocols/a2a.ts`, `protocols/mcp.ts`, `agents/llmAgent.ts`, and `evals/eval.ts`.
3. Add direct unit assertions for `formatAiErrorMessage()` in `packages/ai-core/src/ai-core.test.ts` (keeping `workspaceTestsCount` at `593`).
4. Apply surgical responsive fixes in `StudioView.tsx` (`wrap="off"`, `whitespace-pre overflow-x-auto`, `pb-6`, and `flex-wrap lg:flex-nowrap` on inspector tabs), `BenchmarksView.tsx` (clean two-line `Peak Throughput` card), and `CliView.tsx` (sticky left line-number gutter + `pr-8` padding on `<pre>`).

## Consequences

- Eliminated 3 duplicate helpers and protected 4 additional AI catch paths against `Symbol` and throwing `toString()` errors with `0` browser core bundle growth.
- Verified clean desktop (`1440×900`) and mobile (`390×844`) rendering with `0` console errors, `0` warnings, `0` failed requests, and `0` horizontal page overflow.
- Total ADRs are now `361` and verified Markdown docs `431` (`snap-0002-adr-370`).
