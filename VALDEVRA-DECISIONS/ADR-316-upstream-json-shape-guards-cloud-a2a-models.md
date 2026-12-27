# ADR-316: Upstream JSON Shape Guards Across GCS Listing, Remote A2A & All Four Model Adapters

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `@valdevra/server` (`cloudArtifacts.ts`), `@valdevra/ai-protocols` (`a2a.ts`), `@valdevra/ai-models` (`anthropic.ts`, `openai.ts`, `gemini.ts`, `ollama.ts`)

## Context

An audit of external HTTP/JSON response parsers identified concrete malformed-payload assumptions that could throw `TypeError` or misreport state:

1. `src/valdevra/cloudArtifacts.ts` — GCS `listAll()` pushed unvalidated entries from `json.items` (later passed to `parseVersionedObjectKey(prefix, item.name)`) and accepted non-string truthy `json.nextPageToken` values.
2. `src/valdevra/ai/protocols/a2a.ts` — `RemoteA2aAgent` passed `parsed.error.message` / `rpcRes.error.message` without verifying object/string shape and did not skip non-object/array SSE `result` payloads.
3. `src/valdevra/ai/models/anthropic.ts`, `openai.ts`, `gemini.ts`, and `ollama.ts` — response parsers assumed `json.content`, `json.choices`, `msg.tool_calls`, and `json.candidates` were always arrays of non-null objects, and `ollama.ts` computed `finishReason: 'tool_calls'` from raw `tool_calls.length` rather than parsed `toolCall` parts.

## Decision

- Skip non-object/nameless GCS list items and terminate paging on non-string, empty, or repeated `nextPageToken`.
- Validate A2A JSON-RPC error messages with a `'Remote A2A error'` fallback and skip non-object/array SSE `result` events.
- Guard upstream arrays and entry shapes across Anthropic, OpenAI, Gemini, and Ollama response parsers and derive Ollama `finishReason` from parsed `toolCall` parts.
- Keep all edits strictly outside `@valdevra/core` and `@valdevra/valdevra` browser runtime bundles (zero core bundle impact).

## Verification

- Added 3 regression tests across `packages/server/src/server.test.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`, and `packages/ai-models/src/ai-models.test.ts` (workspace tests: `522` → `525`, ADRs: `306` → `307`, Markdown docs: `376` → `377`).
- Verified via `test`, `typecheck:strict`, `docs:check`, `workflows:check`, `test:workspaces`, `test:compatibility`, `pack:check`, `build`, `test:production-server`, strict CLI audits, headless Chromium check, `compile_applet`, and `lint_applet`.
