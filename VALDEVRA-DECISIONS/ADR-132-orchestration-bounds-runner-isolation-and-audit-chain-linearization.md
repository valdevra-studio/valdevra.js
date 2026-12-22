# ADR-132: Orchestration NaN Bounds, Early-Exit Branch Cancellation, Runner App Isolation & Audit Chain Linearization

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 130

## Context

Targeted hardening audits of `src/valdevra/ai/agents/orchestration.ts`, `src/valdevra/ai/agents/runner.ts`, `src/valdevra/governance.ts`, and `src/valdevra/security.ts` uncovered five concrete edge-case defects:

1. **Non-finite concurrency / loop bounds (`orchestration.ts`)**: `Math.max(1, Math.min(n, NaN))` evaluates to `NaN`, causing `ParallelAgent` and `GraphAgent` worker pumps to launch zero workers and hang indefinitely, and `LoopAgent` (`Math.max(1, NaN)`) to execute zero iterations.
2. **Orphaned parallel branches on early generator termination (`orchestration.ts`)**: Breaking out of `for await` over `ParallelAgent.runAsync()` or `GraphAgent.runAsync()` detached the parent `AbortSignal` listener without aborting active child branches.
3. **Prototype-unsafe `branchTexts` assignment (`orchestration.ts`)**: Writing `branchTexts[sub.name] = text` allowed a sub-agent named `__proto__` to target the prototype chain.
4. **Cross-app checkpoint resume & burned approval tickets (`runner.ts`)**: `resumeAsync()` checked `sessionId` and `userId` but omitted `checkpoint.appName !== appName`, and mutated/deleted the approval ticket before verifying `config.agent.findAgent(checkpoint.agentName)`.
5. **Concurrent `record()`/`recordAsync()` chain fork (`governance.ts`) & `NaN` HSTS bypass (`security.ts`)**: Synchronous `AuditLog.record()` calls interleaved during `await computeHmacSha256Hex()` could advance `seq`/`lastHash` mid-flight and break the hash chain; `auditSecurityConfig()` compared `config.hstsMaxAge < 15_552_000` without rejecting non-finite numbers.

## Decision

1. Added `sanitizePositiveInt()` in `orchestration.ts` for `ParallelAgent`/`GraphAgent` `concurrency` and `LoopAgent` `maxIterations`.
2. Aborted active child `AbortController`s in `finally` blocks when `ParallelAgent` or `GraphAgent` exits before all branches complete.
3. Switched `ParallelAgent` `branchTexts` writes to `Object.defineProperty(...)`.
4. Enforced `checkpoint.appName !== appName` and pre-checked `config.agent.findAgent(checkpoint.agentName)` before consuming approval tickets in `createRunner().resumeAsync()`.
5. Re-checked `seq` and `lastHash` after awaiting HMAC signing inside `AuditLog.recordAsync()` and looped on concurrent mutation; guarded `config.hstsMaxAge` with `Number.isFinite()` in `auditSecurityConfig()`.

## Consequences

- `ParallelAgent`, `GraphAgent`, and `LoopAgent` stay bounded and leak-free under malformed numeric options or early stream cancellation.
- Shared `checkpointStore` instances cannot cross-resume between runners with different `appName`s, and missing agents leave approval tickets recoverable.
- Mixed synchronous and async HMAC audit writes preserve a valid, linearized hash chain.
