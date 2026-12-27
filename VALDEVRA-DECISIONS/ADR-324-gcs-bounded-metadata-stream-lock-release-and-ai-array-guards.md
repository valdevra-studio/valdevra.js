# ADR-324: GCS Bounded Metadata Reads, Stream Reader Lock Release, and AI Array Guards

- **Status**: Accepted
- **Date**: 2026-12-27
- **Phase**: 304
- **Scope**: `@valdevra/server`, `@valdevra/cli`, `@valdevra/ai-models`, `@valdevra/ai-protocols`, `src/valdevra/audit.ts`

## Context

Five targeted defensive gaps were identified across cloud artifact reads, stream reader cleanup, and AI protocol/model parsers:

1. `createGcsArtifactBackend.get()` in `src/valdevra/cloudArtifacts.ts` called unbounded `await metaRes.json()` instead of reusing `readCloudTextWithLimit()` + guarded `JSON.parse()` (as `listAll()` already does), allowing oversized responses or raw JSON parse errors to bypass `ValdevraArtifactError('GCS_GET_FAILED', ...)`.
2. `valdevra dev --smoke` in `src/valdevra/cli.ts` and the streaming `sanitizedHtml` check in `src/valdevra/audit.ts` called `reader.cancel()` in `finally` without calling `reader.releaseLock?.()`.
3. `src/valdevra/ai/models/openai.ts` (`choice`, `choice.delta`) and `src/valdevra/ai/models/anthropic.ts` (`ev.delta`) checked `typeof === 'object'` without `!Array.isArray(...)`.
4. `createMcpClient.initialize()` in `src/valdevra/ai/protocols/mcp.ts` accepted array values for `result.serverInfo` and `result.capabilities`.

## Decision

1. Route GCS `get()` metadata reads through `readCloudTextWithLimit(metaRes, MAX_CLOUD_LIST_BYTES, 'GCS_GET_FAILED', ...)` and guarded `JSON.parse()` throwing typed `ValdevraArtifactError('GCS_GET_FAILED', ...)`.
2. Call `reader.releaseLock?.()` inside nested `finally` blocks after `reader.cancel()` in both `src/valdevra/cli.ts` and `src/valdevra/audit.ts`.
3. Add `!Array.isArray(...)` guards on `choice` and `choice.delta` in `openai.ts`, `ev.delta` in `anthropic.ts`, and `result.serverInfo` / `result.capabilities` in `mcp.ts`.

## Consequences

- Oversized or malformed GCS metadata responses fail fast with typed `GCS_GET_FAILED` errors and cancel the underlying body stream.
- Stream reader locks are always released across CLI smoke and audit checks.
- Array payloads are rejected cleanly across OpenAI/Anthropic SSE streams and MCP initialization metadata.
- Zero impact on the `@valdevra/core` browser bundle size.
- Adds 3 regression tests (`540` total workspace tests).
