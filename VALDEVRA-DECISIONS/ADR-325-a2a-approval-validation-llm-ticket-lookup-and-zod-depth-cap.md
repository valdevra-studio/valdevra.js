# ADR-325: A2A Approval/Status Validation, LlmAgent Ticket Lookup Guard & Zod `_def` Depth Cap

- **Status**: Accepted
- **Date**: 2026-12-27
- **Phase**: 305
- **Scope**: `@valdevra/ai-protocols`, `@valdevra/ai-agents`, `@valdevra/ai-core`

## Context

Four concrete defensive gaps remained across AI protocol parsing, agent tool execution, and schema introspection:

1. `src/valdevra/ai/protocols/a2a.ts` (`a2aMessageToAiMessage`, `handleA2aStreamFinalStatus`, `emitEventsFromTask`) trusted `part.file`, `ev.status`, `task.status`, `p.data`, and `approvalRequest` shapes without plain-object/string checks or `!Array.isArray(...)` guards.
2. `src/valdevra/ai/agents/llmAgent.ts` indexed `ctx.metadata.approvalTicketsByCallId[tc.callId]` directly without checking plain-object shape, `UNSAFE_AGENT_JSON_KEYS`, or `own.call(...)` (allowing prototype keys like `toString` to return functions), and omitted `!Array.isArray(execResult.output)`.
3. `inspectZodDefToJsonSchema()` in `src/valdevra/ai/tools.ts` had no recursion depth cap, allowing cyclic or deeply nested custom `_def` schemas to throw `RangeError: Maximum call stack size exceeded`, and did not reject array `_def` or array `shape` objects.
4. `src/valdevra/ai/protocols/mcp.ts` omitted `!Array.isArray(parsed)` in the HTTP `initialize` session check.

## Decision

1. Validate `part.file` fields in `a2aMessageToAiMessage`, validate `status`/`task` payloads in `handleA2aStreamFinalStatus` and `emitEventsFromTask`, and consolidate `approvalRequest` normalization in `normalizeA2aApprovalRequest()` in `src/valdevra/ai/protocols/a2a.ts`.
2. Guard `approvalTicketsByCallId` with plain-object, `UNSAFE_AGENT_JSON_KEYS`, and `own.call(...)` checks plus `typeof === 'string'` ticket narrowing, and add `!Array.isArray(execResult.output)` in `src/valdevra/ai/agents/llmAgent.ts`.
3. Add a `depth > 32` cap plus `!Array.isArray(def)` and `!Array.isArray(rawShape)` guards to `inspectZodDefToJsonSchema()` in `src/valdevra/ai/tools.ts`.
4. Add `!Array.isArray(parsed)` to the MCP HTTP `initialize` session check in `src/valdevra/ai/protocols/mcp.ts`.

## Consequences

- Malformed remote A2A status/task/file/approval payloads fail closed or normalize safely without crashing or leaking invalid approval fields.
- Prototype-key `callId` values cannot read inherited properties from `approvalTicketsByCallId`.
- Cyclic custom `_def` schemas terminate safely within 32 levels.
- Zero impact on the `@valdevra/core` browser bundle size.
- Adds 3 regression tests (`543` total workspace tests).
