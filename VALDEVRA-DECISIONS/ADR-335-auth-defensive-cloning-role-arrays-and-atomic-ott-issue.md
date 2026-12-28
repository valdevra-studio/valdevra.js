# ADR-335: Auth Defensive Cloning, Non-Array Role Guards & Atomic One-Time Token Issuance

- **Status:** Accepted & Verified (pending post-edit verification run)
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/auth.ts`, `packages/server/src/server.test.ts`
- **Browser Bundle Impact:** Zero (`@valdevra/core` does not re-export `auth.ts`)

## Context

A security and state-isolation audit of `src/valdevra/auth.ts` uncovered four concrete defects:

1. **In-place privilege mutation via shared API key `roles`/`scopes` arrays (`createApiKeyStore`):** `issue()`, `verify()`, and `listKeys()` returned shallow copies sharing `scopes` and `roles` array references with the internal `StoredApiKeyRecord`. Mutating `record.roles.push('admin')` or `record.scopes.push('*')` on any returned record escalated the stored API key permanently.
2. **String-as-array substring bypass in `definePolicy().can()` and `authenticateJwtOrApiKey()`:** When `subject.roles` or JWT `claims.roles` was a non-array string (e.g. `'admin'`), `subject.roles.includes('ad')` evaluated `String.prototype.includes` and matched substrings instead of failing closed, and `authenticateJwtOrApiKey()` forwarded non-array `roles`/`scopes` straight into `ctx.state.user`.
3. **Shared metadata reference in `createOneTimeTokenStore.toPublic()`:** Returning `rec.metadata` directly allowed callers to mutate stored token metadata via the records returned by `issue()`, `verify()`, or `consume()`.
4. **Non-atomic `createOneTimeTokenStore.issue()`:** `sanitizeAuthValue(input.metadata)` ran *after* `pruneExpired()`, `revokeForSubject()`, and capacity eviction. A cyclic or overly nested `metadata` payload threw after already revoking the subject's active token and potentially evicting an unrelated entry.

## Decision

1. **`createApiKeyStore`:** Added `toPublicApiKey()` to clone `scopes` and `roles` arrays and reused it across `issue()`, `verify()`, and `listKeys()`.
2. **`definePolicy().can()`:** Narrowed `subjectRoles` to `Array.isArray(subject.roles) ? subject.roles : []` for both matching and denial reasons.
3. **`authenticateJwtOrApiKey()`:** Filtered JWT `claims.roles` and `claims.scopes` to string arrays only when `Array.isArray(...)` holds, otherwise `[]`.
4. **`createOneTimeTokenStore`:** Cloned `metadata` via `sanitizeAuthValue()` inside `toPublic()`, and moved `sanitizeAuthValue(input.metadata)` plus `sha256Hex(token)` ahead of `pruneExpired()`, `revokeForSubject()`, and eviction in `issue()`.

## Regression Coverage

- Added `@valdevra/server ADR-335` test in `packages/server/src/server.test.ts` verifying:
  - Mutating `record.roles`/`scopes` returned by `apiKeys.issue()`, `verify()`, or `listKeys()` never alters stored privileges.
  - `definePolicy().can()` denies string `roles: 'admin'` against rule `role: 'ad'`, and `authenticateJwtOrApiKey()` normalizes non-array JWT `roles`/`scopes` to `[]`.
  - Mutating `metadata` returned by `ott.issue()`/`verify()` leaves stored metadata intact, and a cyclic `metadata` payload rejects without revoking the existing active token.
