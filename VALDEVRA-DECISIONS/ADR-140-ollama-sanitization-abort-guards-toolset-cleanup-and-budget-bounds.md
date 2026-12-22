# ADR-140: Ollama JSON Sanitization & Usage Clamping, Model Router/Resilience Abort Guards, Toolset Cleanup Aggregation, and Invocation Budget Bounds

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 138

## Context
Targeted audits of `src/valdevra/ai/models/{ollama,router,resilience}.ts`, `src/valdevra/ai/tools.ts`, and `src/valdevra/ai/context.ts` uncovered concrete correctness, cancellation, resource-hygiene, and safety defects:
1. **Ollama non-streaming response parsing and usage coercion (`ai/models/ollama.ts`)**: `generate()` called `await res.json()` without `sanitizeModelJson()` or `try/catch` typed error wrapping, and `mapUsage()` used `Number(raw ?? 0)` directly, permitting `NaN`, `Infinity`, or negative token counts.
2. **Model router fallback and resilience retry callbacks after abort (`ai/models/router.ts`, `resilience.ts`)**: `createModelRouter()` only halted fallback on `ValdevraAiError('CANCELLED')`, causing native `DOMException('AbortError')` rejections from `fetch()` to silently fall back to secondary providers after cancellation. Similarly, `wrapResilientModel()` checked `signal?.aborted` inside `sleep()` after invoking `onRetry()`, emitting spurious retry notifications for aborted requests.
3. **Zod tool schema unsafe keys and toolset close leak (`ai/tools.ts`)**: `inspectZodDefToJsonSchema()` assigned `properties[key] = cleanNode` without filtering `__proto__`, `constructor`, or `prototype`, and `createToolRegistry().close()` aborted on the first failing toolset without closing remaining toolsets.
4. **Invocation budget `NaN` bypass (`ai/context.ts`)**: `Math.max(1, options.maxSteps ?? 25)` propagated `NaN`, disabling `stepsUsed >= maxSteps` loop enforcement, and non-finite `maxTotalTokens` values were forwarded unguarded.

## Decision
1. Added `toFiniteTokenCount()` to `ollama.ts` matching the OpenAI/Anthropic/Gemini adapters (ADR-139) and wrapped `res.json()` in `try/catch` with `sanitizeModelJson()` throwing `ValdevraAiError('MODEL_ERROR', ...)` on malformed JSON.
2. Added `request.signal?.aborted` guards in `createModelRouter()` (`generate()` and `generateStream()`) so aborted requests stop falling back regardless of thrown error type, and added `signal?.aborted` checks in `wrapResilientModel()` before `onRetry()`.
3. Filtered `__proto__`, `constructor`, and `prototype` keys and assigned via `Object.defineProperty()` in `inspectZodDefToJsonSchema()`, and updated `createToolRegistry().close()` to attempt every toolset before rethrowing a single error or `AggregateError`.
4. Guarded `options.maxSteps` (fallback `25`, minimum `1`) and `options.maxTotalTokens` (fallback `undefined`, minimum `0`) with `typeof === 'number' && Number.isFinite(...)` in `createInvocationContext()`.

## Consequences
- Ollama non-streaming responses match the other model adapters for prototype sanitization, typed malformed-JSON errors, and bounded token usage.
- Aborted model calls never trigger secondary-provider fallbacks or spurious `onRetry` callbacks.
- Tool schema extraction cannot mutate `properties` via unsafe keys, and toolset shutdown avoids leaking remaining resources when one toolset fails to close.
- Invocation step and token budgets remain enforced even when callers pass `NaN` or `Infinity`.
