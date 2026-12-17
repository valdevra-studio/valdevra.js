# ADR-038: DI Container, Governance Security & Application Kernel Hardening

- **Status**: Accepted (`IMPLEMENTED` / `TESTED` / `VERIFIED`)
- **Date**: 2026-12-17
- **Phase**: Phase 43
- **Applies to**: `@valdevra/core`, `@valdevra/core/di`, `@valdevra/core/governance`, `@valdevra/core/runtime`, `@valdevra/types`, `src/components/ModulesView.tsx`, `src/valdevra/audit.ts`, `scripts/verify-pack.mjs`

## Context
Following the Reactive Signals Kernel upgrade in `ADR-037`, the final core architectural pillars—Dependency Injection (`src/valdevra/di.ts`), Governance & Security Telemetry (`src/valdevra/governance.ts`), and the VWF Application Runtime (`src/valdevra/runtime.ts`)—had concrete enterprise gaps:
1. **`di.ts`**: `ValdevraDIError` lacked machine-readable `DIErrorCode` discriminants; `validateGraph()` did not catch captive dependencies (e.g., a `singleton` holding a `scoped` or `transient` service); transient disposable instances created during requests/root resolutions were not tracked for reverse LIFO cleanup; and the container lacked hierarchical child containers (`createChildContainer()`), conflict policies (`ifRegistered`), multi-binding (`multi: true` / `resolveAll()`), async factories (`registerAsync()` / `resolveAsync()`), tag queries (`tags` / `findByTag()`), and fail-closed post-dispose resolution errors (`CONTAINER_DISPOSED`).
2. **`governance.ts`**: `createAuditLog()` tracked an FNV-1a chain without an eviction anchor across ring-buffer pruning, lacked optional Web Crypto HMAC-SHA256 signatures and NDJSON export, `createSecretManager()` lacked circular-safe deep object scrubbing (`redactObject()`), pattern redaction, and secret rotation (`rotateSecret()`), and `createCapabilityRegistry()` lacked per-actor sliding-window rate limiting, dry-run input validation, metrics summaries, and invocation lifecycle hooks.
3. **`runtime.ts`**: `createValdevraApp()` lacked `strictDi` captive dependency gating, schema-validated `VwfExtensionPoint<T>` contributions, concurrent timeout-bounded `AbortSignal` health checks, active request scope tracking/shutdown draining, and safe `unregisterModule()`/`unregisterPlugin()` + clean restartability after `stop()`.

## Decision
1. **Upgrade `@valdevra/core/di` (`9.84 KB` min / `2.90 KB` gzip, zero external / zero `node:*` imports)**:
   - Add `DIErrorCode` (`CIRCULAR_DEPENDENCY`, `MISSING_SERVICE`, `CAPTIVE_DEPENDENCY`, `DUPLICATE_SERVICE`, `CONTAINER_DISPOSED`, `ASYNC_RESOLUTION_REQUIRED`) to `ValdevraDIError` with full 1-arg backward compatibility.
   - Add `detectCaptiveDependencies()`, `validateGraph({ checkCaptiveDependencies })`, `createChildContainer()`, `registerAsync()`/`resolveAsync()` (with singleton & scoped concurrency coalescing), `multi: true` + `resolveAll()`/`resolveAllAsync()` with per-descriptor cache isolation, `ifRegistered: 'replace' | 'throw' | 'keep'`, `tags`/`hasTag()`/`findByTag()`, transient disposable tracking in both scopes and containers, post-dispose guards (`isDisposed()` + `CONTAINER_DISPOSED`), and `dispose({ keepAlive })` for restartable host runtimes.
2. **Upgrade `@valdevra/core/governance` (`15.46 KB` min / `5.43 KB` gzip)**:
   - Enhance `createAuditLog()` with ring-buffer `prunedCount`/`anchorHash` verification, optional Web Crypto HMAC-SHA256 `recordAsync()` & constant-time `verifyCryptographicIntegrity()`, `getChainStatus()`, and `exportNdjson()`.
   - Enhance `createSecretManager()` with circular-safe deep `redactObject()`, regex `redactPatterns`, `sensitiveKeys` field scrubbing, `rotateSecret()`, `clearKnownSecrets()`, and `getStats()`.
   - Enhance `createCapabilityRegistry()` with per-actor sliding-window `rateLimit` (`RATE_LIMIT_EXCEEDED`), dry-run `validateInput()`, `beforeInvoke`/`afterInvoke`/`onError` hooks, and `getMetrics()`.
3. **Upgrade `@valdevra/core/runtime` (`66.38 KB` min / `22.33 KB` gzip)**:
   - Support optional `schema` validation on `defineExtensionPoint()` / `contributeExtension()`, parallel `AbortSignal` timeout-bounded `checkHealth()`, `strictDi` captive dependency enforcement + `validateContainer()`, active `createRequestScope()` tracking (`getActiveRequestCount()` + cleanup during `stop()`), and phase-guarded `unregisterModule()`/`unregisterPlugin()` + clean restartability.
4. **Propagate Full Stack Parity**:
   - Re-export all new types in `@valdevra/types`, extend `audit.ts` (`validator-di`) and `scripts/verify-pack.mjs`, wire `"Test Captive Guard"` + child container/tag/transient verification into `ModulesView.tsx`, and cover every path with unit & E2E tests.

## Consequences
- Dependency graphs enforce lifetime safety against captive leaks and dispose transient handles deterministically across root, child, and per-request scopes.
- Audit chains retain tamper-evidence across ring-buffer rotation and optional Web Crypto HMAC-SHA256 signing, while secret redaction protects deep cyclic error payloads and `createValdevraApp` probes complete bounded and restart cleanly with `0` external dependencies.
