# ADR-197: Hot-Path Unsafe-Key Allocation Hoisting & Core `htmlInternals.ts` Dedup

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 179

## Context

Following `ADR-196`'s deduplication of nine `@valdevra/core` `UNSAFE_*_KEYS` sets onto internal `src/valdevra/htmlInternals.ts`, an audit of the remaining `new Set(['__proto__', 'constructor', 'prototype'])` sites identified:

1. Per-node / per-request / per-call heap allocations inside hot runtime paths:
   - `src/valdevra/realtime.ts` allocated a fresh `Set` and closure on every object node at every recursion depth inside both the client `onmessage` handler and the server WebSocket frame handler.
   - `src/valdevra/streaming.ts` allocated a fresh `Set` inside `createSseStream().toResponse()`.
   - `src/valdevra/middleware.ts` allocated a fresh `Set` on every unparsed query string in `validateQuery()`.
   - `src/valdevra/repository.ts` allocated a fresh `UNSAFE_PATCH_KEYS` `Set` inside every repository factory invocation even though `UNSAFE_IDENTIFIER_NAMES` already existed at module scope.
   - `src/valdevra/ai/toolExecutor.ts` allocated a fresh `Set` on every agent-tool invocation.
   - `src/valdevra/ai/protocols/mcp.ts` allocated a fresh `Set` on every `prompts/get` JSON-RPC request.
2. Two remaining module-level duplicates inside `@valdevra/core` (`src/valdevra/security.ts` and `src/valdevra/viewInterop.ts`), plus `sanitizeObjectKeys()` unconditionally cloning `DEFAULT_FORBIDDEN_OBJECT_KEYS` even when `options.stripKeys` is empty.

## Decision

- Keep package boundaries clean (do not import `@valdevra/core`'s internal `htmlInternals.ts` into `@valdevra/server`, `@valdevra/ai-core`, or `@valdevra/ai-protocols`).
- In `@valdevra/core`, reuse `UNSAFE_KEYS` from `./htmlInternals.ts` in `src/valdevra/security.ts` and `src/valdevra/viewInterop.ts`, and skip cloning `DEFAULT_FORBIDDEN_OBJECT_KEYS` in `sanitizeObjectKeys()` when `options.stripKeys` is empty.
- In `@valdevra/server`, `@valdevra/ai-core`, and `@valdevra/ai-protocols`, hoist `UNSAFE_*` sets to module scope, reuse existing `UNSAFE_IDENTIFIER_NAMES` in `src/valdevra/repository.ts`, and extract a single module-level `sanitizeRealtimeJson()` helper in `src/valdevra/realtime.ts` shared by both client and server WebSocket handlers.

## Consequences

- Zero behavior or public API change.
- Eliminates repeated `Set` and closure allocations on WebSocket messages, SSE responses, validated queries, repository construction, agent-tool runs, MCP prompt calls, and default `sanitizeObjectKeys()` calls.
- Reduces duplicate code in `@valdevra/core` (`security.ts`, `viewInterop.ts`) while keeping browser ESM bundle size well within budget.
