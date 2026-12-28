# ADR-349: Auth Boundary Guards & JWKS Non-String Algorithm Safety

- **Status:** Accepted
- **Date:** 2026-12-28
- **Decision Drivers:** Correctness, boundary safety, authentication/OAuth fail-closed guarantees, and DRY helper reuse under Master Engineering Directive V8.0 (zero `@valdevra/core` browser bundle impact — `auth.ts` ships only in `@valdevra/server`).

## Context

A line-by-line audit of `src/valdevra/auth.ts` uncovered concrete crash paths and malformed-input gaps in server-side authentication and OAuth helpers:

1. `verifyJwtWithJwks()` called `alg.toLowerCase()` on unvalidated JWT `header.alg`, throwing an unhandled `TypeError` on non-string values (and lacked `isPlainObject(options)`, `Array.isArray(safeOpts.allowedAlgs)`, and non-string `header.kid` guards).
2. `createOAuth2Client().handleCallback()` coerced missing or non-string `overrideContext.expectedState` to `'undefined'` via `utf8.encode()`, lacked `try/catch` around `new URL(...)`, and did not validate non-plain callback inputs.
3. `createOAuth2Client().createAuthorizationUrl()` created `safeAuthOpts` but still read `authorizeOptions` directly on `scopes`, `nonce`, `loginHint`, `extraParams`, and `metadata`, and iterated `config.extraAuthParams` / `safeAuthOpts.extraParams` without `isPlainObject` / string checks.
4. `createApiKeyStore().issue()` read `input.expiresInSec` and generated cryptographic material before validating `isPlainObject(input)` and non-empty string `ownerId`/`name`, and spread non-array `scopes`/`roles` (splitting strings such as `'admin'` into `['a','d','m','i','n']`).
5. `requireScopes()`, `createPasswordHasher()`, `decodeBase32()`, `createTotpManager()`, `createOneTimeTokenStore()`, `createServerSessionStore()`, `refreshAccessToken()`, and `revokeToken()` lacked strict `typeof === 'string'`, `Array.isArray()`, `CONTROL_CHAR_RE`, or `isPlainObject()` guards on several boundaries.
6. Duplicate hex encoding in `sha256Hex()` and five repeated `parsed.kind` ternary chains duplicated existing helpers.

## Decision

1. **DRY reuse in `src/valdevra/auth.ts`:**
   - Reuse `bytesToHex` and `isPlainObject` from `./runtimeInternals.ts`.
   - Extract `jwtParseErrorReason(kind, label = 'JWT payload')` across `createJwtManager.verify()`, `verifyJwtWithJwks()`, and `verifyAndDecodeIdToken()`.
2. **Fail-closed guards across auth & OAuth primitives:**
   - `createJwtManager()`: guard `options`, `secret`, `rotatedSecrets`, and `sign()` `claims`.
   - `createApiKeyStore()`: validate `isPlainObject(input)` and non-empty string `ownerId`/`name` *before* reading `input.expiresInSec` or generating secrets; filter string-only `scopes`/`roles` arrays; guard `revoke(id)`.
   - `requireScopes()`, `createPasswordHasher()`, `decodeBase32()`, `createTotpManager()`, `createOneTimeTokenStore()`, and `createServerSessionStore()`: validate plain objects, arrays, and strings before trimming, decoding, hashing, or iterating.
   - `verifyJwtWithJwks()`: check `typeof alg !== 'string' || !alg`, guard `options`/`allowedAlgs`, and handle non-string `header.kid` safely.
   - `createOAuth2Client()`: use `safeAuthOpts` consistently in `createAuthorizationUrl()` with guarded `scopes`, `extraAuthParams`, and `extraParams`; wrap `new URL(...)` in `try/catch` and require string `overrideContext.expectedState` in `handleCallback()`; guard `refreshAccessToken()` and `revokeToken()` against non-string/control-character tokens.
3. **Regression test:** Added `ADR-349` test in `packages/server/src/server.test.ts` covering all fixes above.

## Consequences

- Zero impact on `@valdevra/core` and `@valdevra/valdevra` browser bundles (both remain `<= 153,600 B` gzip).
- Workspace tests advance from `572` to `573`; total ADRs advance from `339` to `340`; verified Markdown docs advance from `409` to `410`.
- Snapshot and executive status documents advance to `snap-0002-adr-349`.
- External/manual release gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
