# ADR-137: Health Probe Late-Rejection Safety, MCP Pre-Execution Abort Guard, `$`-Safe PII Redaction & Memory `NaN` Bounds

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 135

## Context
Targeted audits of `src/valdevra/telemetry.ts`, `src/valdevra/ai/protocols/mcp.ts`, `src/valdevra/ai/evals/guardrails.ts`, and `src/valdevra/ai/memory/memoryService.ts` uncovered four concrete correctness and security defects:
1. **Health probe late-rejection leak (`telemetry.ts`)**: `createHealthRegistry()` called `Promise.race([Promise.resolve(probe.check(...)), timeoutPromise])` without attaching a `.catch(() => {})` handler to the probe promise, risking unhandled promise rejections if a slow probe failed after timeout won.
2. **MCP tool execution after abort (`ai/protocols/mcp.ts`)**: `tools/call` invoked `tool.run(validatedInput, toolCtx)` before checking `invocation.signal.aborted`, allowing cancelled calls to trigger side effects and leave `runPromise` unobserved; additionally, tools without `timeoutMs` bypassed abort racing entirely.
3. **`$`-pattern PII leakage in redaction (`ai/evals/guardrails.ts`)**: `redactWithRules()` passed a raw string replacement to `String.prototype.replace()`, allowing replacement strings or labels containing `$&`, `$1`, `` $` ``, or `$'` to re-inject matched secrets or PII into redacted output.
4. **Non-finite memory service bounds (`ai/memory/memoryService.ts`)**: `Math.max(10, options.maxEntries ?? 10_000)` and `Math.max(0, Math.min(1, options.vectorWeight ?? 0.65))` propagated `NaN` directly, disabling capacity limits and poisoning every hybrid search score.

## Decision
1. Wrapped `probe.check(...)` in `Promise.resolve().then(...)` and attached `probePromise.catch(() => {})` before `Promise.race()` in `createHealthRegistry()`.
2. Added `signal?: AbortSignal` to `McpAuthContext` and forwarded it into `createInvocationContext()`, moved the `invocation.signal.aborted` guard ahead of `tool.run()`, and unified abort-listener racing for both timed and untimed MCP tool executions.
3. Replaced the string replacement argument in `redactWithRules()` with a `() => replacement` callback.
4. Added `Number.isFinite()` validation before clamping `maxEntries` and `vectorWeight` in `createMemoryService()`.

## Consequences
- Timed-out health probes cannot trigger unhandled late rejections.
- Aborted MCP calls never execute `tool.run()` side effects and respond promptly to cancellation even when `timeoutMs` is unset.
- Guardrail redaction strings are always emitted literally with zero `$`-pattern secret re-injection.
- `createMemoryService()` maintains valid eviction caps and finite search scores under malformed numeric options.
