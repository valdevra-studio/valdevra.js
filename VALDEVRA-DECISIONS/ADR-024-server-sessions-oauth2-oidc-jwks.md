# ADR-024: Server Session Store, Session Middleware, OAuth2/OIDC Adapters & JWKS Verification

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-026`, `src/valdevra/auth.ts`, `packages/server/src/index.ts`, `packages/server/src/adapters.ts`, `packages/types/src/index.ts`

## 1. Context

Category 15 (Authentication and Authorization) of the Valdevra.js Master Project Prompt requires complete server-side session lifecycle management (revocation, idle + absolute expiration, fixation-safe rotation, multi-device revocation), authentication lifecycle events, and external identity-provider (OAuth2 / OIDC) adapters alongside existing HS256 JWTs, API keys, PBKDF2 hashing, lockouts, TOTP MFA, and one-time verification tokens in `src/valdevra/auth.ts`.

While `src/valdevra/edgeHttp.ts` provides a lightweight stateless HMAC cookie helper (`createSessionManager()`), Valdevra lacked:
- A stateful, revocable, rotatable server-side session store (`createServerSessionStore`) backed by a replaceable `SessionStorageBackend`
- Expressive `sessionMiddleware()` integrating cookie/Bearer tokens into `MiddlewareContext.state.user`
- Zero-dependency OAuth 2.0 / OIDC PKCE client primitives, OIDC discovery, and Web Crypto JWKS signature verification (`verifyJwtWithJwks`)

## 2. Decision

1. **Digest-Keyed Server Session Store & Middleware (`src/valdevra/auth.ts`)**:
   - Store only SHA-256 digests (`tokenHash`) inside `SessionStorageBackend` (`createMemorySessionBackend()` default) so backing store reads never expose usable `vses_*` session tokens.
   - Support independent `idleTimeoutSec` (with optional `sliding` extension) and immutable `absoluteTtlSec` ceilings.
   - Provide `rotate()` for session-fixation protection (invalidating the prior token atomically while preserving subject identity and claims), plus `listSubjectSessions()`, `revokeByPublicId()`, and `revokeSubjectSessions({ exceptPublicId })`.
   - Reuse `parseCookies()` and `serializeCookie()` from `src/valdevra/edgeHttp.ts` for `buildSetCookieHeader()`, `buildClearCookieHeader()`, and `sessionMiddleware()`.
2. **Standards-Compliant OAuth 2.0 / OIDC + Web Crypto JWKS Verification**:
   - Implement `verifyJwtWithJwks()` supporting `RS256`/`RS384`/`RS512` and `ES256`/`ES384` via Web Crypto `crypto.subtle`, explicitly rejecting `alg: 'none'` and symmetric downgrade algorithms.
   - Implement `fetchOidcDiscovery()`, `createOAuth2Client()`, `createOidcClient()`, `createGoogleOidcConfig()`, `createGitHubOAuthConfig()`, and `createGenericOAuthConfig()` with mandatory HTTPS endpoint validation, S256 PKCE by default, CSPRNG `state` + `nonce`, single-use digest-keyed state consumption (plus stateless cookie override context support), `id_token` `iss`/`aud`/`azp`/`exp`/`nonce` validation, token refresh/revocation, and normalized `ExternalIdentityProfile` mapping.
   - Emit structured `AuthEvent` records safely via optional `onAuthEvent` listeners with error isolation.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies and `0` `node:*` imports; built directly on Web Crypto (`crypto.subtle`) and `globalThis.fetch`, reusing `edgeHttp.ts` cookie helpers. |
| **Independent** | Pluggable `SessionStorageBackend`, `OAuthStateStore`, and `OAuthFetchFn` isolate Redis/SQL stores and HTTP transports behind native Valdevra contracts. |
| **Compatible** | Standard RFC 6749/7636 PKCE, OIDC Core 1.0, RFC 7517 JWKS (`RS*`/`ES*`), Google/GitHub presets, and Edge/Node `MiddlewareContext` integration. |
| **Professional** | Complete typed error codes (`ValdevraOAuthError`), redacted public session records (`SessionPublicRecord`), and full `@valdevra/types` & `@valdevra/server/adapters` parity. |
| **Performance** | O(1) hash-indexed session and pending-state lookups with bounded memory eviction and zero redundant crypto allocations. |
| **Secure** | SHA-256 hashed session IDs/OAuth states, constant-time byte comparisons, single-use state consumption, fixation rotation, and strict `alg: 'none'` rejection. |
| **Fast** | Native `crypto.subtle` verification and direct `URLSearchParams` encoding with zero reflection or AST overhead. |
| **Stability** | Deterministic `now()` clock injection for expiry tests, isolated telemetry hooks, and backward-compatible addition to `@valdevra/server`. |
