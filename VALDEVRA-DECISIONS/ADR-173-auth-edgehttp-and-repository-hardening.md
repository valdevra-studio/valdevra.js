# ADR-173: Auth, Edge HTTP & Repository Hardening

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Scope**: `src/valdevra/auth.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/repository.ts`, `packages/server/src/server.test.ts`

## Context
A production audit across authentication, edge HTTP parsing/CSRF guards, and repository querying identified concrete security, robustness, and correctness issues:

1. **`src/valdevra/auth.ts`**:
   - `fromBase64Url()` relied directly on `atob()`, accepting non-canonical whitespace, `+`, `/`, and `=` characters in JWTs, JWKS tokens, and OIDC ID tokens.
   - `sanitizeAuthValue()` returned deeply nested objects unsanitized past depth `32` instead of rejecting them.
   - `createJwtManager().sign()`/`revokeToken()` and `createOneTimeTokenStore().issue()` did not clamp TTL values against `MAX_SAFE_TTL_SEC` / JS `Date` overflow.
   - Runtime non-string inputs threw `TypeError` in `jwt.verify()`, `jwt.revokeToken()`, `apiKeys.verify()`, `totp.verifyCode()`, `oneTimeTokenStore`, `serverSessionStore.resolveStoredByRawToken()`, `verifyJwtWithJwks()`, and `verifyAndDecodeIdToken()`.
   - Standalone `authenticateJwtOrApiKey()` read only lowercase `x-api-key` and `authorization` headers instead of using `readHeaderCaseInsensitive()`.

2. **`src/valdevra/edgeHttp.ts`**:
   - `fromBase64Url()` accepted non-canonical characters before `atob()`, weakening strict validation in `verifySignedValue()` and session tokens.
   - Standalone `cookieCsrfGuard()` read only lowercase `origin`, `x-forwarded-host`, `host`, and custom CSRF header names.
   - `sanitizeParsedJson()` stopped recursing past depth `32` and returned deeply nested objects unsanitized instead of throwing `ValdevraHttpError(400, ...)`.

3. **`src/valdevra/repository.ts`**:
   - `compileInsertManySql()`, `matchesWhere()`, and `withActiveFilter()` did not guard property access with `Object.prototype.hasOwnProperty.call(...)`, allowing inherited prototype properties to leak into SQL batch parameters or falsely match filters.
   - `compareFieldValues()` used subtraction for `Date` and `number` comparisons, producing `NaN` on invalid `Date`, `NaN`, or `Infinity - Infinity` values and breaking sort ordering.
   - `paginate()` and `paginateOn()` overwrote existing `baseWhere` constraints on `cursorField` instead of merging cursor bounds.

## Decision
Apply targeted, backwards-compatible hardening across all three modules:
- **`auth.ts`**: validate canonical RFC 4648 unpadded base64url (`/^[A-Za-z0-9_-]*$/` and `length % 4 !== 1`), throw past nesting depth `32` in `sanitizeAuthValue()` (handled cleanly in JWT/JWKS/OIDC verifiers), clamp TTLs with `MAX_SAFE_TTL_SEC` and JS `Date` max, add non-string guards across public token/key/code entrypoints, and reuse `readHeaderCaseInsensitive()` in `authenticateJwtOrApiKey()`.
- **`edgeHttp.ts`**: enforce canonical RFC 4648 unpadded base64url in `fromBase64Url()`, read CSRF headers case-insensitively in `cookieCsrfGuard()`, reject JSON payloads nested past depth `32` with `ValdevraHttpError(400, ..., { code: 'INVALID_JSON' })`, and preserve `ValdevraHttpError` in `parseRequestBody()`.
- **`repository.ts`**: guard `compileInsertManySql()`, `matchesWhere()`, and `withActiveFilter()` with `Object.prototype.hasOwnProperty.call(...)`, implement strict total ordering for `NaN`/invalid `Date`/`Infinity` in `compareFieldValues()`, and preserve/tighten existing `baseWhere` constraints via `mergeCursorWhere()` in both `paginate()` and `paginateOn()`.

## Verification
- Regression coverage added in `packages/server/src/server.test.ts` (`ADR-173`).
- Verified across full package builds, strict typecheck, lint, declaration check, unit/workspace/compatibility tests, packaging, production server smoke test, docs/workflows checks, and CLI strict audits.
