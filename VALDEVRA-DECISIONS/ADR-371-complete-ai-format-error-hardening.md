# ADR-371: Complete AI `formatAiErrorMessage` Hardening Across All Catch Paths

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `src/valdevra/ai/**`, `packages/ai-protocols/src/ai-protocols.test.ts`

## Context

Following `ADR-370`, a codebase-wide scan found 22 remaining inline `err instanceof Error ? err.message : String(err)` expressions across `src/valdevra/ai/` (protocols, models, memory, HITL, runner, LLM agent, and session services). If an untrusted upstream error, malformed payload handler, or tool execution throws a null-prototype object (`Object.create(null)`) or an object whose `toString()` throws, calling `String(err)` raises a secondary `TypeError` inside the `catch` block and masks the original failure.

## Decision

1. Replace all 22 remaining `err instanceof Error ? err.message : String(err)` sites across `src/valdevra/ai/` (`protocols/a2a.ts`, `protocols/mcp.ts`, `memory/rag.ts`, `memory/memoryService.ts`, `models/anthropic.ts`, `models/openai.ts`, `models/gemini.ts`, `models/resilience.ts`, `models/sse.ts`, `hitl.ts`, `agents/runner.ts`, `agents/llmAgent.ts`, `agents/session.ts`) with the shared `formatAiErrorMessage()` helper exported from `src/valdevra/ai/types.ts`.
2. Add a behavioral regression test (`ADR-371`) in `packages/ai-protocols/src/ai-protocols.test.ts` asserting that an MCP tool throwing `Object.create(null)` returns `{ isError: true, content: [{ type: 'text', text: 'Unknown error' }] }` without crashing the JSON-RPC handler.
3. Keep all changes strictly inside `src/valdevra/ai/` so `@valdevra/core` browser bundle weight remains unchanged (`149.97 KB gz` vs `150 KiB` budget).

## Consequences

- Zero raw `String(err|error|e)` calls remain anywhere in `src/valdevra/ai/` outside the guarded `try/catch` inside `formatAiErrorMessage()`.
- Total ADR count advances from `361` to `362`, Markdown documentation count from `431` to `432`, and workspace tests from `593` to `594`.
- All external/manual PRO maturity gates (`8` open items: `5 P1`, `3 P2`) remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
