# ADR-363: HITL, Tools, and ToolExecutor Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Decision Makers:** Valdevra Core Engineering
- **Scope:** `src/valdevra/ai/hitl.ts`, `src/valdevra/ai/tools.ts`, `src/valdevra/ai/toolExecutor.ts`, `packages/ai-core/src/ai-core.test.ts`

## Context

Under Master Engineering Directive V8.0, continuing the boundary-hardening audit of AI runtime modules outside `@valdevra/core` browser bundles (`0 B` gzip impact), `hitl.ts`, `tools.ts`, and `toolExecutor.ts` exposed unguarded inputs and fail-open/crash edges:

- `hitl.ts`: `createApprovalManager()` and `createApprovalTool()` did not reject non-plain options/definitions; `request()` did not enforce non-empty `toolName`/`callId`/`invocationId` or plain-object `args`; `approve()` and `reject()` did not enforce non-empty `reviewerId` strings (an audit-trail integrity invariant); and `get()`/`consumeApproved()` did not guard non-string `ticketId`.
- `tools.ts`: `defineTool()`, `toolFromCapability()`, `capabilityFromTool()`, `createToolRegistry()`, `createStaticToolset()`, `filterToolset()`, and `createCapabilityToolset()` assumed valid plain objects, function callbacks, and array `requiredPermissions`/dynamic toolset outputs.
- `toolExecutor.ts`: a tool guardrail returning `null` or a non-object verdict threw `TypeError` instead of failing closed as `GUARDRAIL_BLOCKED`; the `catch` block called `String(err)` directly before `inv.redactText()`, which throws on `Symbol` or null-prototype errors and bypasses `auditLog.record()`; `createAgentTool()` accessed `ev.actions.stateDelta` without object checks and called `JSON.stringify(input)` unguarded; and `createToolExecutor()`/`execute()` did not validate plain-object inputs or non-empty tool names.

## Decision

1. **HITL (`hitl.ts`)**: Reuse `isPlainObject()` from `runtimeInternals.ts`; validate plain-object options/inputs/args and non-empty string identifiers (`toolName`, `callId`, `invocationId`, `reviewerId`); guard non-string `ticketId` lookups; validate `createApprovalTool()` definitions.
2. **Tools (`tools.ts`)**: Reuse `isPlainObject()`; validate tool/capability/toolset/registry contracts, require array `requiredPermissions` (filtering non-strings), and guard dynamic `getTools()` return values against non-array or malformed entries.
3. **ToolExecutor (`toolExecutor.ts`)**: Reuse `isPlainObject()`; add `formatErrorMessage()` (safe on `Symbol` and null-prototype errors) and `safeJsonStringify()`; fail closed on non-object tool guardrail verdicts (`GUARDRAIL_BLOCKED`); guard `hookRes` plain objects before `'shortCircuitResult' in hookRes`; validate `createAgentTool()` and `createToolExecutor()`/`execute()` inputs and guard `ev.actions?.stateDelta`.

## Verification

- Added `@valdevra/ai-core ADR-363: hitl, tools, and toolExecutor guard malformed inputs, fail closed on invalid guardrails, and safely format thrown null-prototype errors` to `packages/ai-core/src/ai-core.test.ts` (`590` workspace tests).
- Verified `0 B` impact on `@valdevra/core` browser bundle gzip budgets.
- Synced PRO Analytics snapshots and status docs to `snap-0002-adr-363` (`354` ADRs, `424` Markdown files).
