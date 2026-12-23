# ADR-198: Fail-Closed JSON Depth Guards & Cached Raw-Text Regexes

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 180

## Context

An audit of JSON sanitization depth bounds and SSR HTML scanning identified two real issues:

1. In `src/valdevra/realtime.ts` (`sanitizeRealtimeJson()`, depth cap `24`), `src/valdevra/ai/agents/llmAgent.ts` (`sanitizeAgentJson()`, depth cap `32`), and `src/valdevra/ai/models/sse.ts` (`sanitizeModelJson()`, depth cap `32`), hitting the depth limit returned the raw nested object unsanitized rather than failing closed like `src/valdevra/storage.ts`. A payload nested past the cap could retain own `__proto__`, `constructor`, or `prototype` keys.
2. In `src/valdevra/view.ts` (`neutralizeUnmatchedTemplateClose()`), entering a raw-text tag (`script`, `style`, `textarea`, `title`, `xmp`, `noembed`, `noframes`, `iframe`) compiled a fresh `RegExp` on every occurrence.

## Decision

- Throw `RangeError` when nesting depth exceeds `24` in `sanitizeRealtimeJson()` (caught by the client `onmessage` and server frame handlers, dropping the frame with `INVALID_JSON`).
- Throw `RangeError` when nesting depth exceeds `32` in `sanitizeAgentJson()`.
- Throw `ValdevraAiError('MODEL_ERROR', ...)` when nesting depth exceeds `32` in `sanitizeModelJson()`.
- Cache compiled raw-text close-tag `RegExp` instances in a module-level `RAW_TMPL_CLOSE_RES` `Map` inside `src/valdevra/view.ts`.

## Consequences

- Closes the silent unsanitized-return bypass past nesting depth caps across realtime WebSocket, AI agent, and AI model JSON parsers.
- Eliminates repeated `RegExp` compilation inside `neutralizeUnmatchedTemplateClose()` for multi-tag SSR HTML documents.
- Covered by regression tests in `packages/server/src/server.test.ts`, `packages/ai-models/src/ai-models.test.ts`, and `packages/ai-agents/src/ai-agents.test.ts`.
