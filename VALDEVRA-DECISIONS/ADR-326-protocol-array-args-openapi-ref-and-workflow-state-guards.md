# ADR-326: Protocol Array Arguments, OpenAPI `$ref`, Tool State & Workflow Patch Guards

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact

## Context

A follow-up boundary-validation audit across AI protocol handlers, OpenAPI toolset parsing, agent-as-tool state seeding, and workflow step execution found several remaining `typeof === 'object'` checks that accepted arrays or coerced non-string `$ref` values:

1. `src/valdevra/ai/protocols/mcp.ts`: `tools/call` and `prompts/get` checked `typeof params.arguments === 'object'` without `!Array.isArray(params.arguments)`, letting array payloads pass through or expand into numeric keys (`"0"`, `"1"`, ...).
2. `src/valdevra/ai/protocols/a2a.ts`: `createFetchHandler()` read `.method` from `parsed` without `!Array.isArray(parsed)`.
3. `src/valdevra/ai/protocols/openapi.ts`: parameter entries, dereferenced parameters, `op.requestBody`, `rb.content`, and `application/json` media lacked `!Array.isArray(...)` and `typeof $ref === 'string'` checks before calling `resolveJsonPointer(...)`; `required.push('body')` also did not deduplicate.
4. `src/valdevra/ai/toolExecutor.ts`: `agentAsTool` seeded `childInv.state` from `input.state` without `!Array.isArray(maybeState)` or `UNSAFE_DELTA_KEYS` filtering.
5. `src/valdevra/workflow.ts`: `executeStepWithRetry()` called `assignSafeStatePatch(ctx.state, patch)` without `!Array.isArray(patch)`, allowing array return values to pollute workflow state with numeric indices.

## Decision

1. Require `!Array.isArray(params.arguments)` in MCP server `tools/call` and `prompts/get` handlers.
2. Require `!Array.isArray(parsed)` before reading `rpcMethod` in A2A `createFetchHandler()`.
3. Require non-null non-array objects and `typeof $ref === 'string'` across OpenAPI parameter and `requestBody` resolution, and deduplicate `'body'` in `required`.
4. Require `!Array.isArray(maybeState)` and skip `UNSAFE_DELTA_KEYS` when seeding child invocation state in `agentAsTool`.
5. Require `!Array.isArray(patch)` before calling `assignSafeStatePatch()` in workflow step execution.

## Verification

- Added 3 regression tests across `packages/ai-protocols/src/ai-protocols.test.ts`, `packages/ai-agents/src/ai-agents.test.ts`, and `packages/server/src/server.test.ts`.
- Expected totals: `546` workspace tests (`515` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `317` ADR files, `387` Markdown files.
- All external/manual release gates remain honestly open (`gitAvailable: false`, `pnpm`, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
