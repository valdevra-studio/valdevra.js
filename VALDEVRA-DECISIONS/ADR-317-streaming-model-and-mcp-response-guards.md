# ADR-317: Streaming Model and MCP Response Guards

## Status
Accepted (2026-12-27)

## Context
Following `ADR-316` (non-streaming upstream JSON shape guards for Cloud Artifacts, A2A, and model adapters), the streaming response loops in the OpenAI-compatible, Ollama, and Anthropic model adapters still assumed parsed SSE/NDJSON frames were plain objects with well-typed `choices`, `tool_calls`, `index`, `content`, and numeric usage tokens. Likewise, the MCP client's `normalizeMcpResultOutput` and JSON-RPC error formatter assumed `result.content` was an array of non-null objects and that `response.error` always provided a string `message` and numeric `code`.

## Decision
Add defensive runtime shape and type guards outside `@valdevra/core` browser bundles:

1. **OpenAI-compatible `generateStream`** (`src/valdevra/ai/models/openai.ts`):
   - Skip non-object or array SSE frames.
   - Guard `model`, `usage`, `choices`, `finish_reason`, `delta`, and `tool_calls` arrays/entries.
   - Validate `tc.index` as a non-negative safe integer (fallback `0`) and validate string `tc.id`, `tc.function.name`, and `tc.function.arguments`.
2. **Ollama `generateStream`** (`src/valdevra/ai/models/ollama.ts`):
   - Skip non-object or array NDJSON chunks.
   - Guard `model`, string `message.content`, and `message.tool_calls` arrays/entries.
   - Validate string `function.name` (fallback `'unknown_tool'`) and plain-object `function.arguments` (fallback `{}`).
3. **Anthropic `generateStream`** (`src/valdevra/ai/models/anthropic.ts`):
   - Skip non-object or array SSE events.
   - Validate `index` as a non-negative safe integer, guard `content_block` and `delta` objects, and validate string `text`, `thinking`, `id`, `name`, `partial_json`, `model`, and `stop_reason`.
   - Reuse `toFiniteTokenCount` for `input_tokens`, `cache_read_input_tokens`, and `output_tokens` so non-numeric or negative counts clamp cleanly to `0`.
4. **MCP client response/error parsing** (`src/valdevra/ai/protocols/mcp.ts`):
   - Guard `normalizeMcpResultOutput` against non-object results, non-array `content`, null/primitive entries, and non-string `text` / `resource.text` fields (for both normal and `isError` responses).
   - Guard `createMcpClient().request` against malformed `response.error` objects by falling back to code `-32000` and message `'MCP error'`.

## Verification
- Regression tests added in `packages/ai-models/src/ai-models.test.ts` and `packages/ai-protocols/src/ai-protocols.test.ts` (`525 -> 527` workspace tests).
- Verified with zero changes to `@valdevra/core` browser bundle bytes or runtime dependency count (`0`).
- ADRs: `307 -> 308`; Markdown docs: `377 -> 378`.
