# ADR-239: SSE Frame `maxBufferBytes` Enforcement and Bounded Redis Cache JSON Parsing

**Date:** `2026-12-24`  
**Status:** Accepted

## Context

Two concrete memory/safety gaps were identified:

1. **`parseSseStream()` buffer-bound bypasses (`src/valdevra/ai/models/sse.ts`):**
   - When a single SSE line exceeded `maxBufferBytes` and ended with `\n`, slicing it out left an empty `buffer`, so the post-loop `assertStreamBufferWithinLimit(buffer, ...)` missed the oversized line.
   - `parseSseStream()` never bounded the cumulative byte size of `event`, `id`, and multi-line `data:` entries belonging to a single frame, allowing many tiny lines without a blank-line terminator to bypass `maxBufferBytes`.
2. **Unbounded cache deserialization (`src/valdevra/adapters.ts`):**
   - `adaptRedisLikeCache()` called `sanitizeObjectKeys(JSON.parse(raw))` without `maxBytes` or `maxDepth` bounds.

## Decision

- Enforce `assertStreamBufferWithinLimit(rawLine, maxBufferBytes, encoder, 'SSE')` on every complete line in `parseSseStream()`, track cumulative `frameBytes` across `event`, `id`, and `data` lines within each frame (throwing `ValdevraAiError('MODEL_ERROR', ...)` if `frameBytes > maxBufferBytes`), and reset `frameBytes` on `flushFrame()`.
- Replace `sanitizeObjectKeys(JSON.parse(raw))` in `adaptRedisLikeCache()` with `safeJsonParse<T>(raw)` from `./security.ts` (preserving the raw-string fallback for non-JSON or rejected payloads with zero new module edges).

## Verification

- Regression tests added in `packages/ai-models/src/ai-models.test.ts` and `packages/core/src/core.test.ts` (`ADR-239`).
- Zero new runtime dependencies and zero new module edges.
