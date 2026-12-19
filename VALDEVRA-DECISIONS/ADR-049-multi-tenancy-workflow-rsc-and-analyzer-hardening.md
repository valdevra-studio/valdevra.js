# ADR-049: Multi-Tenancy Proxy Trust, Workflow DAG Bounds, Lexical Analyzer & RSC Cycle Guards

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 54
- **Categories**: Category 9 (Build & Bundling), Category 11 (Server & HTTP Infrastructure), Category 12 (SSR, Static Generation & Hydration), Category 18 (Security Engine), Category 24 (Background Jobs & Workers)

## Context

Deep security and reliability audits across `src/valdevra/tenancy.ts`, `src/valdevra/workflow.ts`, `src/valdevra/analyzer.ts`, and `src/valdevra/rsc.ts` surfaced four distinct boundary defects:

1. **Multi-Tenancy `X-Forwarded-Host` spoofing, `NaN` quota bypasses, and encoded artifact traversal (`tenancy.ts`)**:
   - `resolveTenantFromRequest()` unconditionally preferred `x-forwarded-host` over `host`, allowing untrusted clients to spoof tenant subdomains (CWE-290).
   - `recordStorageDelta()` did not verify `Number.isFinite(deltaBytes)`, allowing `NaN` deltas to evaluate `NaN > maxBytes === false` and poison tenant usage state; `checkAndConsumeRequestQuota()` and `registerTenant()` likewise lacked finite bounds / control-char ID validation.
   - `scopeArtifactKeyForTenant()` blocked `%00` and raw `.`/`..`, but did not reject percent-encoded traversal tokens (`%2e`, `%2f`, `%5c`) before path segmentation; `scopeCacheKeyForTenant()` did not reject `:` delimiters or control characters in `tenantId`, and `tenantMiddleware()` did not sanitize response headers against CR/LF sequences.
2. **Workflow `ctx.stop()` omission and non-finite concurrency/loop bounds (`workflow.ts`)**:
   - `createWorkflowEngine()` omitted `isStopped()` in `executeGraph()`, causing steps calling `ctx.stop()` to execute downstream dependents or raise `WORKFLOW_STALLED`.
   - `runParallel()`, `runLoop()`, `createWorkflowEngine()`, and `executeStepWithRetry()` used `Math.max(1, NaN) === NaN`, silently skipping execution workers or stalling loops when non-finite bounds were supplied; `runBranch()` lacked upfront `AbortSignal` handling and threw unhandled errors instead of returning structured `'failed'`/`'cancelled'` checkpoints.
3. **Regex comment stripping in bundle analyzer (`analyzer.ts`)**:
   - `analyzeBundle()` stripped comments via line/block regexes, corrupting `https://` string literals and embedded `/*` markers.
4. **Uncapped recursion & cycle DoS in RSC Flight streaming (`rsc.ts`)**:
   - `renderRscFlightStream()` traversed objects/arrays/props without tracking active ancestors or maximum nesting depth, allowing cyclic server-component payloads to exhaust the async call stack.

## Decision

1. **Fail-closed tenancy isolation (`src/valdevra/tenancy.ts`)**:
   - Add `trustProxy?: boolean` (default `false`) to `ResolveTenantOptions`; ignore `x-forwarded-host` unless `trustProxy: true`.
   - Validate finite numbers in `recordStorageDelta()` and `checkAndConsumeRequestQuota()`, reject invalid tenant IDs, decode/reject `%2e`/`%2f`/`%5c` in `scopeArtifactKeyForTenant()`, reject whitespace/colons/control chars in `scopeCacheKeyForTenant()`, and strip CR/LF characters in `tenantMiddleware()` response headers.
2. **Deterministic workflow bounds and stop handling (`src/valdevra/workflow.ts`)**:
   - Add `normalizePositiveInt()` / `normalizeNonNegativeInt()` across `concurrency`, `maxIterations`, `retries`, and `timeoutMs`.
   - Honor `isStopped()` cleanly in `createWorkflowEngine()` (exiting `'completed'` without triggering `WORKFLOW_STALLED`), and unify cancellation/error checkpoints in `runBranch()`.
3. **Lexical comment stripping (`src/valdevra/analyzer.ts`)**:
   - Replace the regex comment stripper in `analyzeBundle()` with `stripCommentsLexical()` from `@valdevra/core/compiler` (`./compiler.ts`), keeping string/regex literals intact.
4. **Cycle and depth guards in RSC serialization (`src/valdevra/rsc.ts`)**:
   - Track per-traversal `WeakSet<object>` ancestors and enforce `MAX_RSC_DEPTH = 64` in `serializeValue()` / `serializeProps()`, failing closed with an RSC error frame on cycles while permitting shared (DAG) references across concurrent async chunks.

## Consequences

- **Positive**: Eliminates unverified proxy tenant spoofing, encoded traversal, `NaN` quota poisoning, workflow hangs on non-finite limits, URL-mangling bundle metrics, and cyclic RSC stack overflows while adding zero external runtime dependencies.
- **Verification**: Covered by new Phase 54 regression tests in `src/valdevra/valdevra.test.ts` (`45/45`) and `packages/server/src/server.test.ts` (`32/32`) alongside all workspace, compatibility, documentation, audit, and production smoke suites.
