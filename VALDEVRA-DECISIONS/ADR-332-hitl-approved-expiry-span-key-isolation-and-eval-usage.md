# ADR-332: Approved HITL Ticket Expiry, Observability Tool-Span Isolation & Eval Partial Usage

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact (`hitl.ts`, `observability.ts`, and `eval.ts` ship via `@valdevra/ai-core` and `@valdevra/ai-evals`)

## Context

An audit of `src/valdevra/ai/hitl.ts`, `src/valdevra/ai/evals/observability.ts`, and `src/valdevra/ai/evals/eval.ts` uncovered three concrete correctness and security defects:

1. `createApprovalManager().refreshExpiry()` only transitioned `'pending'` tickets to `'expired'`, allowing unconsumed `'approved'` tickets to remain valid indefinitely past their `expiresAt` TTL (making the `'expired'` check in `consumeApproved()` unreachable for approved tickets). Additionally, `listPending('')` evaluated `if (invocationId && ...)`, returning pending tickets from *all* invocations when an explicit empty string filter was passed.
2. `createAiObservabilityPlugin()` keyed `activeToolSpans` solely by `ctx.callId`, allowing concurrent invocations emitting the same `callId` (e.g., `'call_1'`) to clobber and leak each other's active tool spans.
3. `runAgentEvaluation()` only merged `caseUsage` into `totalUsage` on the non-throwing path, silently dropping token and cost accounting from completed turns whenever a subsequent turn threw an error.

## Decision

1. Expire both `'pending'` and unconsumed `'approved'` tickets in `refreshExpiry()` when `isIsoExpired(ticket.expiresAt)` holds, and check `invocationId !== undefined` in `listPending()`.
2. Key `activeToolSpans` via `JSON.stringify([invocationId, callId])` in `beforeTool` and `afterTool` for collision-free per-invocation isolation.
3. Merge `caseUsage` into `totalUsage` inside the `catch` block of `runAgentEvaluation()` as well so failed cases retain accurate cumulative token and cost usage.

## Verification

- Added 2 regression tests across `packages/ai-core/src/ai-core.test.ts` and `packages/ai-evals/src/ai-evals.test.ts`.
- Verified `555` workspace tests (`524` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `323` ADR files, and `393` Markdown docs.
- External/manual release gates remain honestly open (`gitAvailable: false`, `pnpm` not installed locally, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
