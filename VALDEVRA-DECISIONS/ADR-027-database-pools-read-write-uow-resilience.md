# ADR-027: Database Connection Pools, Read/Write Replicas, Unit-of-Work & Safe Resilience

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-029`, `src/valdevra/repository.ts`, `src/valdevra/adapters.ts`, `packages/server`, `packages/types`

## 1. Context

Category 14 (Database Infrastructure) of the Valdevra.js Master Project Prompt specifies connection management and pooling, multiple database connections, read/write separation, the Unit-of-Work pattern, safe retry policies, database health checks, and structured query logging. While `src/valdevra/repository.ts` and `src/valdevra/adapters.ts` already provided parameterized SQL query/aggregate compilation, migrations (`migrateUpOn`/`rollbackOn`), seeders, and `adaptSqlPool()`, several infrastructure capabilities were incomplete:
- `adaptSqlPool()` ran `BEGIN`/`COMMIT`/`ROLLBACK` directly on the shared pool interface when `.connect()` was available on external pools, and lacked a native bounded connection pool (`min`/`max`, waiter queue, timeouts, idle eviction, lifetime retirement, health validation).
- There was no multi-database connection registry, read/write replica router with failover and read-your-own-writes stickiness, multi-repository Unit-of-Work transaction coordinator, transient retry policy with mutation-safety guards, slow-query log instrumentation with parameter redaction, or timeout-isolated database health probe.

## 2. Decision

1. **Pool Client Pinning (`src/valdevra/adapters.ts`)**:
   - Extend `SqlPoolLike` with optional `connect?: () => Promise<SqlPoolClientLike>` and pin `adaptSqlPool().transaction()` onto a dedicated checked-out client (`BEGIN`/`COMMIT`/`ROLLBACK` + guaranteed `finally` `.release()`) whenever the pool provides `.connect()`.
2. **Complete Database Infrastructure Primitives (`src/valdevra/repository.ts`, `@valdevra/server`, `@valdevra/server/adapters`, `@valdevra/types`)**:
   - **Connection Pool (`createConnectionPool`)**: Implements bounded `min`/`max` sizing, concurrent creation tracking (`entries.size + pendingCreations <= max`), FIFO acquire queue with `acquireTimeoutMs`, `maxQueueSize`, and `AbortSignal` cancellation, use-after-release fail-closed guards, idempotent `release()`, `warmUp()`, `evictIdle()`, `maxLifetimeMs`, `validateOnAcquire`, graceful `drain()`/`close()`, and direct `DatabaseDriverAdapter` parity (`query`/`execute`/`transaction`).
   - **Safe Retry Policies (`isTransientDatabaseError`, `withDatabaseRetry`, `createRetryableDriver`)**: Classifies transient network, serialization (`40001`), deadlock (`40P01`), and `SQLITE_BUSY` errors while excluding uniqueness/validation/syntax errors; enforces bounded exponential backoff + jitter and refuses to retry non-idempotent mutations by default.
   - **Structured Logging & Slow-Query Instrumentation (`createInstrumentedDriver`)**: Instruments `query`, `execute`, and nested `transaction` calls, tracks metrics (`avgDurationMs`, `maxDurationMs`, `slowCount`, `errorCount`), flags queries exceeding `slowQueryMs`, and redacts bind parameters (`[REDACTED xN]`) by default unless explicitly opted in.
   - **Read/Write Separation (`createReadWriteDatabase`)**: Routes `query()` across replicas (`round-robin` or `first-healthy`) with automatic unhealthy cooldown, failover to next healthy replica or `primary`, explicit `{ consistency: 'strong' }` override, `stickToPrimaryMs` read-your-own-writes window after `execute()`/`transaction()`, and primary-pinned writes.
   - **Multi-DB Registry (`createDatabaseRegistry`)**: Manages named connections/pools/routers (`register`, `get`, `require`, `list`, `unregister`, `checkAllHealth`, `closeAll`).
   - **Unit-of-Work (`createUnitOfWork`)**: Coordinates staged multi-repository inserts, updates, deletes, and custom operations atomically across SQL `driver.transaction()` and/or in-memory repository state snapshots with complete rollback and `onBeforeCommit`/`onAfterCommit`/`onRollback` lifecycle hooks.
   - **Health Checks & Telemetry Probes (`checkDatabaseHealth`, `createDatabaseHealthProbe`)**: Races `SELECT 1` probes against bounded timeouts and reports `healthy`/`degraded`/`unhealthy` status including pool saturation and replica health telemetry.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external dependencies (`pg-pool`, `generic-pool`, `typeorm` not required); runtime primitives remain edge/portable-friendly with `0` `node:*` imports. |
| **Independent** | Framework owns pooling, read/write routing, Unit-of-Work coordination, retries, and health checks directly over `DatabaseDriverAdapter`. |
| **Compatible** | Preserves 100% of existing `createRepository`, `adaptSqlPool`, and `*On(driver)` APIs while seamlessly pinning `.connect()` pools and exposing ES2022 `dispose()` + `Symbol.asyncDispose`. |
| **Professional** | Complete pool telemetry (`getStats`), slow-query metrics (`getMetrics`), replica status inspection, and multi-database health aggregation (`checkAllHealth`). |
| **Performance** | Eliminates redundant connection handshakes via pooled reuse, distributes read queries across replicas, and tracks query duration percentiles/maximums. |
| **Secure** | Fail-closed `[REDACTED xN]` parameter logging prevents PII/secret leakage, non-idempotent mutations are shielded from blind retries, and leased connections reject use-after-release. |
| **Fast** | FIFO waiter handoffs reuse warm connections immediately, deterministic lazy idle eviction incurs zero background timer overhead, and `stickToPrimaryMs` avoids unnecessary replication waits. |
| **Stability** | Atomic Unit-of-Work rollback restores multi-repository consistency on failure, `drain()` waits for active transactions before teardown, and replica cooldowns isolate flapping read nodes. |
