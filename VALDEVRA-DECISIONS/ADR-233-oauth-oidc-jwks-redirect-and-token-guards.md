# ADR-233: OAuth2, OIDC Discovery, and JWKS Redirect Re-Validation and Token Hygiene

- **Status:** Accepted
- **Date:** 2026-12-24
- **Scope:** `src/valdevra/auth.ts`, `packages/server/src/server.test.ts`

## Context
The outbound OAuth2/OIDC/JWKS HTTP calls in `src/valdevra/auth.ts` (`verifyJwtWithJwks`, `fetchOidcDiscovery`, `postTokenEndpoint`, `fetchUserProfile`, and `revokeToken`) validated only the initial endpoint URL before calling `fetchFn` with default redirect-following behavior. A `3xx` redirect could downgrade HTTPS to insecure HTTP, target a loopback address, or forward client secrets, refresh/access tokens, or bearer authorization headers to another origin. In addition, `assertSafeEndpointUrl()` did not guard against non-string inputs before calling `.trim()`, and `fetchUserProfile()` did not reject control characters in `accessToken` before forming the `Authorization` header.

## Decision
1. Guard `assertSafeEndpointUrl()` against non-string inputs and untrimmed control characters before `.trim()`.
2. Add `fetchOAuthWithRedirects()` in `src/valdevra/auth.ts`:
   - Uses `redirect: 'manual'` on every hop (default `maxRedirects: 3`, clamped `0..10`).
   - Cancels intermediate redirect response bodies best-effort.
   - Rejects missing or control-character `Location` headers.
   - Re-validates every resolved redirect target through `assertSafeEndpointUrl()`.
   - Supports `sameOriginOnly` fencing and strips `authorization`, `proxy-authorization`, and `cookie` across origins.
   - Converts `303` (and `301`/`302` for non-`GET`/`HEAD`) to `GET`, dropping `body`, `content-type`, and `content-length`.
3. Route `verifyJwtWithJwks` and `fetchOidcDiscovery` through `fetchOAuthWithRedirects(..., { sameOriginOnly: false })`, and route `postTokenEndpoint`, `fetchUserProfile`, and `revokeToken` through `fetchOAuthWithRedirects(..., { sameOriginOnly: true })`.
4. Reject non-string, empty, or control-character `accessToken` values in `fetchUserProfile()` before constructing the `Authorization` header.

## Consequences
- OAuth2/OIDC/JWKS flows cannot be redirected to unsafe schemes, loopback targets (unless explicitly permitted), or cross-origin credential receivers.
- `@valdevra/core` browser ESM bundle is untouched and remains within its `153,600 B` gzip budget.
- Zero external runtime dependencies are added.
