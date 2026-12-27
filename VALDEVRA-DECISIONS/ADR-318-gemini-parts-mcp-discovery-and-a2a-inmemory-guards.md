# ADR-318: Gemini Streaming Parts, MCP Discovery/Read, and A2A In-Memory Guards

## Status
Accepted (2026-12-27)

## Context
Completing the streaming model and AI protocol defensive hardening pass started in `ADR-316` and `ADR-317`:
1. `src/valdevra/ai/models/gemini.ts` still iterated `rawParts ?? []` in `extractParts()` without checking `Array.isArray(rawParts)` or filtering non-object entries, and `generateStream()` accessed `json.modelVersion`, `json.usageMetadata`, and `json.candidates` without rejecting `null`/array/primitive SSE frames.
2. `src/valdevra/ai/protocols/mcp.ts` discovery and read methods (`initialize`, `listTools`, `listResources`, `readResource`, `listPrompts`, `getPrompt`) assumed non-null object results and valid array entries.
3. `src/valdevra/ai/protocols/a2a.ts` in-memory `RemoteA2aAgent` branches lacked the malformed `error.message` fallback and non-object stream result guard already applied to the remote HTTP/SSE path in `ADR-316`.

## Decision
Add targeted runtime shape and type guards strictly outside `@valdevra/core` browser bundles:

1. **Gemini adapter** (`src/valdevra/ai/models/gemini.ts`):
   - Guard `extractParts()` with `Array.isArray(rawParts)`, skip null/array/primitive entries, validate string `functionCall.name` (fallback `'unknown_tool'`), and validate plain-object `functionCall.args` (fallback `{}`).
   - Guard `generate()` and `generateStream()` against non-object/array SSE frames, non-string `modelVersion`/`finishReason`, and non-plain-object `usageMetadata`/`candidates[0]`.
2. **MCP client discovery & read methods** (`src/valdevra/ai/protocols/mcp.ts`):
   - Guard `initialize()` against null/array results and non-object `serverInfo`/`capabilities`.
   - Guard `listTools()`, `listResources()`, `readResource()`, `listPrompts()`, and `getPrompt()` against null/non-object results, non-array collections, and invalid entries (`name`/`uri` string checks and optional string `description`).
3. **A2A in-memory parity** (`src/valdevra/ai/protocols/a2a.ts`):
   - Match the remote HTTP/SSE `'Remote A2A error'` fallback and non-object stream `frame.result` skip in the `inMemoryServer` execution paths.

## Verification
- Regression tests added in `packages/ai-models/src/ai-models.test.ts` and `packages/ai-protocols/src/ai-protocols.test.ts` (`527 -> 529` workspace tests).
- Verified with zero changes to `@valdevra/core` browser bundle bytes or runtime dependency count (`0`).
- ADRs: `308 -> 309`; Markdown docs: `378 -> 379`.
