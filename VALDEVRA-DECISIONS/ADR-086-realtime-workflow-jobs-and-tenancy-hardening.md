# ADR-086: Realtime, Workflow, Jobs & Tenancy Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/realtime.ts`, `src/valdevra/workflow.ts`, `src/valdevra/jobs.ts`, `src/valdevra/tenancy.ts`, `packages/server/src/server.test.ts` (Phase 83)

## Context

Continuing the systematic framework verification audit beyond `ADR-085` across `realtime.ts`, `workflow.ts`, `jobs.ts`, and `tenancy.ts` identified concrete security, lifecycle, timer-overflow, and validation defects:

1. **Realtime Bearer parsing, header prototype guards & async detach race (`realtime.ts`)**:
   - `attachConnection()` and `createSseSubscription()` matched `'Bearer '` case-sensitively, diverging from the standardized RFC case-insensitive parsing across `edgeHttp.ts`, `auth.ts`, `middleware.ts`, and `adapters.ts`.
   - `normalizeHeaders()` assigned lowercased header keys directly without guarding `UNSAFE_RT_KEYS` (`__proto__`, `constructor`, `prototype`).
   - After awaiting `checkRoomAuthorization()` in `channel:join` and `channel:publish`, `conn.detached` was not re-checked, allowing a disconnected socket to be added as a zombie room member.
   - `channel:leave` checked `conn.room === parsed.data.room` without checking `conn.clientId === parsed.data.clientId`.
2. **Workflow 32-bit timer overflow & checkpoint status parity (`workflow.ts`)**:
   - `runWithTimeoutAndAbort()`, `sleepWithAbort()`, and exponential retry backoff in `executeStepWithRetry()` passed uncapped durations to `setTimeout()`, which overflows Node's 32-bit signed integer limit (`2_147_483_647 ms`) and fires in `1ms`.
   - `executeGraph()` saved intermediate failed checkpoints as `'failed'` even when the error was `WORKFLOW_CANCELLED`.
3. **Job queue & cron scheduler timer/range bounds (`jobs.ts`)**:
   - `defaultTimeoutMs`, per-job `timeoutMs`, `enqueue()` `delayMs` addition, and `start()` polling intervals in both `createJobQueue()` and `createScheduler()` did not clamp to `MAX_SAFE_QUEUE_TIMER_MS` / JS `Date` max.
   - `retryDeadLetter()` did not call `trimRetainedJobs()` after re-inserting a job.
   - `validateCronFieldSyntax()` validated syntax but did not enforce field min/max bounds (`[0..59]`, `[0..23]`, `[1..31]`, `[1..12]`, `[0..6]`).
4. **Tenancy capacity, URL parsing, header control chars & multi-encoded traversal (`tenancy.ts`)**:
   - `createTenantRegistry()` computed `Math.max(1, Math.floor(options.maxTenants ?? 500))`, leaving `maxTenants = NaN` if callers passed `NaN` (silently disabling the cap).
   - `resolveTenantFromRequest()` did not catch malformed `Request.url` values in `new URL(req.url)`.
   - `tenantMiddleware()` stripped only `\r\n` instead of all ASCII control characters from tenant response headers.
   - `scopeArtifactKeyForTenant()` performed only a single `decodeURIComponent()` pass, letting double-encoded traversal sequences (`%252e%252e`) pass through to downstream storage adapters.

## Decisions

1. In `realtime.ts`: introduce `parseBearerToken()` (`/^Bearer\s+(.*)$/i`, returning `undefined` on empty tokens), guard `normalizeHeaders()` against `UNSAFE_RT_KEYS` using `Object.defineProperty`, re-check `conn.detached || conn.authFailed` after async `checkRoomAuthorization()` in `channel:join`/`channel:publish`, and verify `conn.clientId === parsed.data.clientId` on `channel:leave`.
2. In `workflow.ts`: clamp timeout and retry-backoff timers to `MAX_SAFE_WF_TIMER_MS` (`2_147_483_647`), and mark `WORKFLOW_CANCELLED` intermediate checkpoints as `'cancelled'`.
3. In `jobs.ts`: clamp queue/scheduler timeout and polling timers to `MAX_SAFE_QUEUE_TIMER_MS`, cap `enqueue()` `availableAt` to JS `Date` max, call `trimRetainedJobs()` in `retryDeadLetter()`, and enforce per-field numeric bounds in `validateCronFieldSyntax()`.
4. In `tenancy.ts`: guard non-finite `maxTenants` in `createTenantRegistry()`, wrap `new URL(req.url)` to throw `ValdevraTenantError('INVALID_TENANT', ..., 400)`, strip `/[\x00-\x1f\x7f]/g` in tenant response headers, and enforce 8-pass percent-decode convergence (fail-closed) in `scopeArtifactKeyForTenant()`.

## Consequences

- Realtime connections share consistent RFC `Bearer` parsing and no longer leak zombie members when disconnecting during async room authorization.
- Workflows, job queues, and schedulers never overflow 32-bit timers on large timeouts or backoffs, and invalid cron expressions fail fast at registration time.
- Multi-tenant registries, headers, and artifact key scoping fail closed against `NaN` limits, malformed URLs, control chars, and multi-encoded path traversal.
