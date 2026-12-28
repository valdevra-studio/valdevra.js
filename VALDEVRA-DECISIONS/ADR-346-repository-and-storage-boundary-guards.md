# ADR-346: Repository and Storage Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Directive:** VALDEVRA.JS Master Engineering Directive V8.0
- **Scope:** `src/valdevra/repository.ts`, `src/valdevra/storage.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-345`, the transitive import closure of `packages/core/src/` confirmed that both `src/valdevra/repository.ts` and `src/valdevra/storage.ts` are outside `@valdevra/core` (`0 B` browser bundle impact). A boundary audit uncovered concrete malformed-input and operator-injection gaps:

1. In `src/valdevra/repository.ts`:
   - `compileAggregateSql()` interpolated `options.fn.toUpperCase()` without checking against an explicit allowlist of aggregate functions (`count`, `sum`, `avg`, `min`, `max`), allowing arbitrary SQL keyword/expression injection through `fn`.
   - `compileSqlQuery()`, `compileAggregateSql()`, `compileInsertSql()`, `compileInsertManySql()`, `compileUpsertSql()`, `compileUpdateSql()`, `compileUpdateWhereSql()`, and `defineTable()` lacked plain-object and array checks (`select`, `groupBy`, `records`, `patch`, `uniqueFields`).
   - `compileWhereClause()` and `matchesWhere()` lacked `Array.isArray()` guards for `in`/`notIn` and `typeof === 'string'` checks for `contains`/`startsWith`/`endsWith`.
   - `createRepository()`, `createMigrationRunner()`, `createSeedRunner()`, and `createDatabaseRegistry()` lacked plain-object, array, and non-string connection-name guards (and `query().aggregate()` did not validate `aggOpts.fn`).
2. In `src/valdevra/storage.ts`:
   - Storage adapters (`createMemoryStorageAdapter`, `createLocalStorageAdapter`, `createArtifactStorageAdapter`) and `createStorageDisk()` lacked plain-object and `Array.isArray()` guards on options, `put()` inputs, `uploadFile()`, `deleteMany()` (preventing string character iteration), `validation` lists, and `lifecycleRules`.
   - `createLocalStorageAdapter()` accepted control characters in `rootDir`, and `computeExpiresAt()` accepted non-string or control-character `expiresAt` values.
   - `verifySignedToken()` did not require a non-empty string `claims.jti` when `claims.singleUse` was enabled (allowing `undefined`/empty key collisions), and `verifySignedUrl()` did not validate object shape before reading `protocol`/`searchParams`.
   - `createStorageDisk()` / `createHttpHandler()` / `checkStorageHealth()` had remaining direct `options.` / `handlerOptions.` reads that would throw `TypeError` when passed `null`, and `createStorageRegistry()` called `.trim()` on non-string names in `has()`, `setDefault()`, and `unregister()`.

## Decision

1. **`src/valdevra/repository.ts`**:
   - Added `ALLOWED_AGGREGATE_OPS`, `isPlainRecord()`, `assertPlainRecord()`, and `assertAggregateOp()`, and guarded `assertSafeIdentifier()` with `typeof identifier === 'string'`.
   - Enforced the aggregate allowlist and plain-object/array/string boundary checks across all SQL compilers, `defineTable()`, `matchesWhere()`, `createRepository()`, `query().select()` / `aggregate()` / `paginate()` / `paginateOn()`, `createMigrationRunner()`, `createSeedRunner()`, and `createDatabaseRegistry()`.
2. **`src/valdevra/storage.ts`**:
   - Added `isPlainRecord()` and applied plain-object, `Array.isArray()`, `typeof === 'string'`, and `CONTROL_CHAR_RE` guards across `createMemoryStorageAdapter()`, `createLocalStorageAdapter()`, `createArtifactStorageAdapter()`, `createStorageDisk()`, `computeExpiresAt()`, `put()`, `uploadFile()`, `deleteMany()`, `createSignedUrl()`, `verifySignedToken()` (requiring non-empty string `jti` for `singleUse`), `verifySignedUrl()`, `createHttpHandler()`, `checkStorageHealth()`, and `createStorageRegistry()`.
   - Eliminated remaining unguarded `options.` / `handlerOptions.` reads in `createStorageDisk()`, `createHttpHandler()`, and `checkStorageHealth()`.
3. Added one regression test in `packages/server/src/server.test.ts` covering both modules (`569` workspace tests, `337` ADRs, `407` Markdown docs).

## Verification

- Confirmed zero `@valdevra/core` browser bundle impact (neither module is transitively imported by `packages/core/src/`).
- Synchronized all tracking docs and PRO Analytics snapshots to `snap-0002-adr-346`.
- Local verification suites executed after edits (see `VALDEVRA-IMPLEMENTATION-STATUS.md` and final report).
