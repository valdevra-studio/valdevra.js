# ADR-138: Tool Executor Hardening, A2A Identifier & Error-Exposure Parity, and Edge HTTP Normalization

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 136

## Context
Targeted audits of `src/valdevra/ai/toolExecutor.ts`, `src/valdevra/ai/protocols/a2a.ts`, and `src/valdevra/edgeHttp.ts` uncovered concrete correctness, safety, and memory-hygiene defects:
1. **Tool executor timeout reporting, callId collisions, array approval args, and active-map retention (`ai/toolExecutor.ts`)**: `createAbortRace()` reported the unclamped `timeoutMs` instead of `safeTimeoutMs` in timeout error messages; default `callId` values omitted a monotonic sequence suffix and could collide within the same millisecond; `requestApproval()` passed array `input.args` through as `Record<string, unknown>`; and `perToolActive` retained zero-count entries indefinitely across dynamic tool names.
2. **A2A message identifier type checking and stream error-exposure forwarding (`ai/protocols/a2a.ts`)**: `executeTaskStream()` accepted non-string truthy `rawMsg.taskId` / `rawMsg.contextId` values instead of validating `typeof === 'string'`, and `handleStreamJsonRpc()` omitted `exposeErrors` when delegating non-streaming methods to `handleJsonRpc()`.
3. **Edge HTTP signature guard, encoding case sensitivity, and `Content-Type` header duplication (`edgeHttp.ts`)**: `verifySignedValue()` lacked a `typeof` guard on `signed` and `secret` (throwing `TypeError` instead of returning `null`); `negotiateEncoding()` looked up candidate encoding names without lowercasing them (missing entries such as `'GZIP'`); and `negotiateResponse()` appended a second `content-type` header when callers passed differently cased `Content-Type`.

## Decision
1. Hoisted `safeTimeoutMs` in `createAbortRace()` so timeout messages report the actual clamped duration, appended a monotonic sequence counter to default `callId` values, rejected arrays in `requestApproval()` (`!Array.isArray(input.args)`), and deleted `perToolActive` entries when active counts drop to `<= 0`.
2. Validated `typeof rawMsg.taskId === 'string'` and `typeof rawMsg.contextId === 'string'` in `executeTaskStream()` (falling back to generated string IDs) and forwarded `exposeErrors` in `handleStreamJsonRpc()`.
3. Added `typeof signed !== 'string' || typeof secret !== 'string'` guard returning `null` in `verifySignedValue()`, lowercased encoding candidates before lookup in `negotiateEncoding()`, and deleted any pre-existing cased `content-type` key before assigning `headers['content-type']` in `negotiateResponse()`.

## Consequences
- Tool execution timeouts report accurate clamped durations, concurrent calls get unique default `callId`s, approval tickets always receive plain argument records, and `perToolActive` stays bounded to active tools only.
- A2A server tasks always store string `taskId`/`contextId` values and respect `exposeErrors` consistently across both streaming and delegated non-streaming calls.
- Edge HTTP utilities fail closed on non-string signed tokens, match mixed-case encoding lists reliably, and emit single valid `Content-Type` headers during negotiation.
