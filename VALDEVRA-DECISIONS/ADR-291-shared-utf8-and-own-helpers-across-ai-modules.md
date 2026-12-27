# ADR-291: Shared `utf8`, `utf8Dec`, and `own` Helpers Across `src/valdevra/ai/` Modules

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related ADRs:** ADR-287, ADR-288, ADR-289, ADR-290

## Context

Following ADR-290 (which replaced all 13 local `new TextEncoder()` allocations across 8 server/security modules with `runtimeInternals.ts:utf8`), the `src/valdevra/ai/` subsystem still contained:

- **5** local `new TextEncoder()` allocations (`ai/models/sse.ts` ×2, `ai/models/resilience.ts`, `ai/protocols/a2a.ts`, `ai/protocols/security.ts`).
- **4** non-streaming `new TextDecoder()` allocations (`ai/models/resilience.ts` ×2, `ai/protocols/security.ts`, `ai/memory/tools.ts`).
- **6** raw `Object.prototype.hasOwnProperty.call(...)` sites (`ai/memory/rag.ts`, `ai/evals/eval.ts`, `ai/protocols/openapi.ts` ×4).

The two `new TextDecoder()` instances in `ai/models/sse.ts` (`parseSseStream` and `parseNdjsonStream`) call `.decode(chunk, { stream: true })`, which retains stateful multi-byte UTF-8 carryover bytes per stream and therefore **must** remain per-stream allocations.

## Decision

1. Reuse `runtimeInternals.ts:utf8` across `src/valdevra/ai/models/sse.ts` (removing the `encoder` parameter from `assertStreamBufferWithinLimit()`), `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/protocols/a2a.ts`, and `src/valdevra/ai/protocols/security.ts`.
2. Reuse `runtimeInternals.ts:utf8Dec` for all non-streaming UTF-8 decodes in `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/protocols/security.ts`, and `src/valdevra/ai/memory/tools.ts`, while keeping per-stream `new TextDecoder()` instances in `ai/models/sse.ts`.
3. Reuse `runtimeInternals.ts:own` across `src/valdevra/ai/memory/rag.ts`, `src/valdevra/ai/evals/eval.ts`, and `src/valdevra/ai/protocols/openapi.ts`.
4. Leave `src/valdevra/security.ts` independent of `cryptoInternals.ts` because `security.ts` is included in the `@valdevra/core` browser entry.
5. Leave `src/valdevra/codegen.ts:toKebabCase()` and `src/valdevra/security.ts:toKebabCase()` separate because they implement distinct semantics (identifier normalization with `'resource'` fallback vs. camelCase CSP directive conversion).

## Consequences

- Eliminates 5 `TextEncoder` allocations, 4 non-streaming `TextDecoder` allocations, and 6 verbose `hasOwnProperty` calls across `src/valdevra/ai/` with zero public API changes and zero new package edges.
- Adds a regression test in `packages/ai-protocols/src/ai-protocols.test.ts` verifying the source invariants, split multi-byte UTF-8 SSE framing, and UTF-8 byte-length bounds in `readBoundedText()`.
- Workspace test count increases from `477` to **`478`** (`450 + 23 + 5`), ADR count from `281` to **`282`**, and verified Markdown docs from `351` to **`352`**.
