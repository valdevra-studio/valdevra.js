# ADR-334: Atomic Integration `configure()`, Accurate Credential Audit Count & Storage/Repository Array Guards

- **Status:** Accepted & Verified (pending post-edit verification run)
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/integrations.ts`, `src/valdevra/storage.ts`, `src/valdevra/repository.ts`, `packages/server/src/server.test.ts`
- **Browser Bundle Impact:** Zero (`@valdevra/core` does not re-export `integrations.ts`, `storage.ts`, or `repository.ts`)

## Context

An audit of integration provisioning, object storage metadata sanitization, and SQL/in-memory repository helpers uncovered three concrete correctness and atomicity defects:

1. **Non-atomic `integrations.configure()` and inflated audit credential count (`src/valdevra/integrations.ts`):** `input.permissions` was validated *after* `secretStore.setSecret(...)` and `secretManager.invalidate(...)` had already executed. Passing an invalid permission (control characters, non-string entry, or non-array value) threw `ValdevraSecretError('INVALID_PERMISSION', ...)` while leaving credentials already mutated and state unchanged. In addition, `auditLog.record()` computed `updatedCredentialCount` by re-scanning raw `input.credentials` values instead of using `validatedCredentials.length`, miscounting skipped unsafe/empty keys such as `__proto__` or whitespace-only keys.
2. **Array `customMetadata` accepted in object storage (`src/valdevra/storage.ts`):** `sanitizeCustomMetadata()` checked `if (!raw || typeof raw !== 'object') return clean;` without `!Array.isArray(raw)`, allowing array inputs to leak numeric keys (`"0"`, `"1"`, …) into stored `customMetadata`.
3. **Missing non-object/array guards in repository filters and patches (`src/valdevra/repository.ts`):** `compileWhereClause()`, `matchesWhere()`, and `mergeSafeRecordPatch()` did not reject array or non-object runtime inputs, allowing array indices to be treated as column names/patches (or throwing `TypeError` on `null` patches).

## Decision

1. **`src/valdevra/integrations.ts` (`configure()`):**
   - Validate and normalize `input.permissions` into `nextPermissions` (explicitly enforcing `Array.isArray(input.permissions)` plus string/control-char checks) *before* writing `validatedCredentials` to `secretStore` or invalidating `secretManager`.
   - Record `updatedCredentialCount: validatedCredentials.length` in `auditLog?.record(...)`.
2. **`src/valdevra/storage.ts` (`sanitizeCustomMetadata()`):**
   - Add `|| Array.isArray(raw)` to the early guard.
3. **`src/valdevra/repository.ts`:**
   - Guard `compileWhereClause()` with `if (!where || typeof where !== 'object' || Array.isArray(where)) return clauses;`.
   - Guard `matchesWhere()` with `if (!where || typeof where !== 'object' || Array.isArray(where)) return true;`.
   - Guard `mergeSafeRecordPatch()` with `if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return merged;`.
   - Guard `withActiveFilter()`, `query()` `initialState.where`, and `query().where(filter)` before object spread so array inputs cannot be converted into `{ '0': ... }` SQL column keys.

## Regression Coverage

- Added `@valdevra/server ADR-334` test in `packages/server/src/server.test.ts` verifying:
  - `configure()` with invalid or non-array `permissions` throws `INVALID_PERMISSION` without persisting any credential keys in `secretStore`.
  - `configure()` skips `__proto__` and whitespace keys and records `updatedCredentialCount: 1`.
  - `createStorageDisk().put()` ignores array `customMetadata`.
  - `compileSqlQuery()`, `repo.query().where()`, and `repo.update()` safely ignore array `where`/`patch` inputs without leaking `"0"` keys.
