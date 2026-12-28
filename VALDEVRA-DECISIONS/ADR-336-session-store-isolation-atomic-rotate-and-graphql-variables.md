# ADR-336: Server Session Store Isolation, Atomic Rotate & Direct `executeGraphql()` Variable Validation

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/auth.ts`, `src/valdevra/graphql.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-335`, a targeted audit of `createServerSessionStore` (`src/valdevra/auth.ts`) and `executeGraphql()` (`src/valdevra/graphql.ts`) — both outside the `@valdevra/core` browser bundle (`0 B` gzip impact) — surfaced four concrete state-isolation, atomicity, and input-validation defects:

1. `createServerSessionStore.toPublic()` returned a shallow spread `{ ...pub }`, sharing `roles`, `scopes`, and `data` object references with the stored record when backed by a custom non-cloning `SessionStorageBackend`.
2. `createServerSessionStore.create()` and `rotate()` spread `input.roles`/`input.scopes` without checking `Array.isArray(...)`, allowing a string value to be split character-by-character into privilege arrays.
3. `createServerSessionStore.updateData()` spread non-function `updater` values directly (`{ ...stored.data, ...updater }`), allowing arrays or primitives to inject numeric keys (`"0"`, `"1"`, ...) into `stored.data` and advance sliding expiry on invalid input.
4. `createServerSessionStore.rotate()` called `await backend.deleteByHash(oldHash)` *before* running `sanitizeAuthValue(rotateOptions.data ?? oldStored.data)` and computing `newHash`, permanently destroying the caller's active session when `rotateOptions.data` was cyclic or exceeded nesting depth.
5. `executeGraphql()` passed `options.variableValues ?? {}` directly to `sanitizeGraphqlInput()` without checking `isPlainGraphqlRecord()`, unlike `createGraphqlHandler()`, allowing direct callers passing an array or primitive to populate numeric keys in `coercedVars`.

## Decision

1. **`src/valdevra/auth.ts` (`createServerSessionStore`)**:
   - Update `toPublic()` to clone `roles`, `scopes`, and `data` (via `sanitizeAuthValue()`).
   - Guard `roles` and `scopes` with `Array.isArray(...)` in `create()` and `rotate()`.
   - In `updateData()`, require non-function updaters to be non-null, non-array objects; otherwise throw `TypeError('Session updateData requires a plain object or updater function')`.
   - In `rotate()`, move `await backend.deleteByHash(oldHash)` after expiry check, `sanitizeAuthValue()` validation/cloning, role/scope normalization, and `newHash` generation so invalid rotation payloads fail atomically without destroying active sessions.
2. **`src/valdevra/graphql.ts` (`executeGraphql`)**:
   - Validate non-nullish `options.variableValues` with the existing `isPlainGraphqlRecord()` helper and throw `GraphqlExecutionError('GraphQL variables must be a plain object', 'BAD_USER_INPUT')` when invalid.
3. **Regression test**:
   - Add one test in `packages/server/src/server.test.ts` covering custom non-cloning backend isolation, non-array `roles`, `updateData()` rejection of array/`null` updaters, atomic `rotate()` rollback on cyclic `data`, and `executeGraphql()` `BAD_USER_INPUT` rejection on array `variableValues`.

## Consequences

- `@valdevra/core` and `@valdevra/valdevra` browser bundle budgets are unchanged (`0 B` added to `@valdevra/core`).
- Callers cannot mutate stored server session privileges or nested data through returned public records, failed rotations preserve active sessions, and direct `executeGraphql()` calls match `createGraphqlHandler()` variable object enforcement.
- Open external/manual gates (`gitAvailable: false`, `pnpm` unavailable locally, hosted Ubuntu CI, npm publish, Dependabot alert activation, live external providers, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra` vs `valdevra-studio` `repository.url` mismatch) remain unchanged.
