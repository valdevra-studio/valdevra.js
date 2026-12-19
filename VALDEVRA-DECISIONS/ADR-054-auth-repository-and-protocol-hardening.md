# ADR-054: Auth, Session, OAuth2/OIDC, Repository SQL/Pool & AI Protocol Hardening

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 59
- **Categories**: Category 1 (Project Foundation), Category 16 (Database Infrastructure), Category 17 (Authentication & Authorization), Category 18 (Security Engine), Category 31 (Testing & Regression Coverage), Category 36 (Documentation)

## Context

Adversarial audits across authentication (`src/valdevra/auth.ts`), SQL/database resilience (`src/valdevra/repository.ts`), and AI protocol handlers (`src/valdevra/ai/protocols/{security,mcp,a2a}.ts`) identified boundary, prototype-safety, wildcard-escaping, and timer-overflow gaps:

1. **Authentication, Session & OAuth2/OIDC bounds (`src/valdevra/auth.ts`)**:
   - `createJwtManager()`, `createPasswordHasher()`, `createAccountLockoutManager()`, `createTotpManager()`, `createOneTimeTokenStore()`, `createMemorySessionBackend()`, `createServerSessionStore()`, and `createOAuth2Client()` accepted `NaN`/`Infinity`/negative numeric bounds (`defaultTtlSec`, `clockToleranceSec`, `iterations`, `saltBytes`, `derivedKeyBytes`, `maxAttempts`, `windowMs`, `lockoutMs`, `periodSec`, `window`, `secretBytes`, `idleTimeoutSec`, `absoluteTtlSec`, `maxEntries`, `stateTtlSec`, `maxAgeSec`), risking immediate expiries, disabled pruning, or broken hashes; `createApiKeyStore().issue()` threw a raw `RangeError` from `new Date(NaN).toISOString()` on non-finite `expiresInSec`.
   - `JSON.parse()` outputs in JWT header/claim decoding, `verifyJwtWithJwks()`, `fetchOidcDiscovery()`, and OAuth2 token/metadata inputs lacked plain-object validation and recursive `__proto__`/`constructor`/`prototype` sanitization; `verifyAndDecodeIdToken()` compared `exp`/`nbf` without `Number.isFinite()`, allowing `exp: null` (`null * 1000 === 0` or `NaN` comparisons) to bypass expiry checks; `revokedJtis`, `AccountLockoutManager.records`, and `TotpManager.lastAcceptedSteps` needed bounded storage.
2. **Repository SQL LIKE escaping, migrations, pools & replicas (`src/valdevra/repository.ts`)**:
   - `compileWhereClause()` `{ contains }` wrapped the literal needle in `%...%` without escaping SQL `LIKE` wildcards (`%`, `_`, `\`) or emitting `ESCAPE '\\'`.
   - `query().execute()` and `paginate()` accessed `r[col]` / `a[cursorField]` before asserting `assertSafeSqlIdentifier()`, and projected columns via direct assignment rather than `Object.defineProperty()`.
   - `createMigrationRunner().rollback()` / `rollbackOn()` accepted `NaN`/`Infinity` steps without throwing; `createConnectionPool()`, `withDatabaseRetry()`, `createInstrumentedDriver()`, `createReadWriteDatabase()`, and `checkDatabaseHealth()` accepted `NaN`/`Infinity` timeouts, delays, queue/pool caps, or cooldowns (`setTimeout` 32-bit overflow > `2,147,483,647 ms` fires immediately; `replicaCooldownMs: NaN` permanently locked replicas unhealthy); `createDatabaseRegistry().register()` accepted prototype keys; and `createUnitOfWork()` allowed `rollback()` while `commit()` was in flight.
3. **AI Protocol timer, body-limit, SSE & A2A error/task guards (`src/valdevra/ai/protocols/{security,mcp,a2a}.ts`)**:
   - `combineAbortSignals()` passed unclamped `timeoutMs` directly to `setTimeout()`, causing `> 2^31 - 1` ms delays (including `Infinity`) to overflow 32-bit Node/Web timers and abort immediately.
   - `createMcpServer().createFetchHandler()` and `createA2aServer().createFetchHandler()` did not normalize non-finite `maxBodyBytes`, and `createStreamableHttpMcpTransport()` SSE `JSON.parse()` needed structured `ValdevraAiError('TOOL_EXECUTION_ERROR', ...)` wrapping.
   - `createA2aServer().createFetchHandler({ exposeErrors: false })` passed `exposeErrors` to SSE streaming (`message/stream`) but did not forward it to `handleJsonRpc()` for non-streaming `message/send`, exposing internal error messages inside `task.status.message`; `executeTaskRun()` also lacked a guard against concurrent duplicate active `taskId` runs.

## Decision

1. **Harden `src/valdevra/auth.ts`**: Add `UNSAFE_AUTH_KEYS`, `normalizeAuthInt()`, `normalizeFiniteNowMs()`, and recursive `sanitizeAuthValue()`. Normalize all numeric TTL, iteration, window, clock, salt, key-length, lockout, TOTP, cookie `Max-Age`, and `maxEntries` bounds; bound `revokedJtis`, lockout `records`, and TOTP `lastAcceptedSteps`; reject non-positive/non-finite `expiresInSec` in `createApiKeyStore().issue()`; require finite `exp`/`nbf` and sanitized plain objects across JWT, JWKS, OIDC discovery, session data, one-time metadata, and OAuth2 ID-token flows.
2. **Harden `src/valdevra/repository.ts`**: Add `MAX_SAFE_DB_TIMER_MS` (`2_147_483_647`), `normalizeRepoInt()`, and `normalizeRepoNum()`. Escape `%`, `_`, `\` with `ESCAPE '\\'` in `compileWhereClause()` `{ contains }`; validate identifiers prior to property reads and use `Object.defineProperty()` on projections; reject non-finite/negative `rollback()` `steps` via `ValdevraRepositoryError`; normalize pool/retry/instrumented/replica/health bounds and clamp timer delays; guard pool close races; reject `__proto__`/`constructor`/`prototype` in `createDatabaseRegistry().register()`; and block `rollback()` while `UnitOfWork.status === 'committing'`.
3. **Harden `src/valdevra/ai/protocols/{security,mcp,a2a}.ts`**: Clamp finite `combineAbortSignals()` timeouts to `[1, 2_147_483_647]`; normalize finite `maxBodyBytes` in MCP and A2A fetch handlers; wrap SSE `JSON.parse()` failures in `createStreamableHttpMcpTransport()` as `ValdevraAiError('TOOL_EXECUTION_ERROR', ...)`; reject duplicate concurrent `taskId` runs (`-32002`) in A2A; and forward `exposeErrors` from `createA2aServer().createFetchHandler()` into `handleJsonRpc()` so `message/send` failure statuses redact internal errors consistently.

## Consequences

- **Positive**: Eliminates non-finite timer overflows, `NaN` expiry/replica/retry bypasses, JWT/session/OAuth prototype injection, `exp: null` ID-token bypasses, unescaped `LIKE` `%`/`_` wildcards, duplicate A2A active task races, and non-streaming A2A internal error leaks with zero external runtime dependencies.
- **Verification**: Verified by Phase 59 regression suites across `src/valdevra/valdevra.test.ts` (`49/49` + `aiServerRuntime.test.ts` `1/1` = `50/50` root suite; `49/49` compatibility root), `packages/server/src/server.test.ts`, and `packages/ai-protocols/src/ai-protocols.test.ts` (`126/126` non-React + `7/7` React workspace tests), strict TypeScript checks (`npm run typecheck:strict`), `release:dry-run`, `docs:check`, and `valdevra doctor` (`15/15`).
