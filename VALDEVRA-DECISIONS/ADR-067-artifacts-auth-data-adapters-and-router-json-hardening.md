# ADR-067: Artifacts, Auth, Data, Adapters & Router JSON Boundary Hardening

- **Status**: Accepted
- **Date**: 2026-12-20
- **Phase**: 73

## Context
A follow-up audit of remaining `JSON.parse()` sites across `@valdevra/core` and `@valdevra/server` identified:

1. **`src/valdevra/data.ts`**: Contained two duplicate inline recursive JSON sanitizers (`sanitizeActionJson`, `sanitizeLoaderJson`), parsed deferred stream NDJSON frames (`collectChunks()`, `consumeDeferredStream()`) without prototype-key stripping or object/non-array checks (causing `"null"` / `"[]"` frames to throw a `TypeError` on `frame.type`), parsed remote action client JSON responses without sanitization, and omitted a non-null/non-array guard on signed CSRF token claims.
2. **`src/valdevra/adapters.ts`**: `adaptRedisLikeCache()` parsed cached Redis JSON payloads without stripping `__proto__`/`constructor`/`prototype`.
3. **`src/valdevra/router.ts`**: `createRemoteRouteClient().load()` and `.submitAction()` parsed JSON responses with raw `JSON.parse()` instead of reusing `sanitizeRouterPayload()`.
4. **`src/valdevra/artifacts.ts`**: `createArtifactStore().verifySignedToken()` decoded signed artifact claims with raw `JSON.parse()` without stripping unsafe keys or rejecting JSON array envelopes.
5. **`src/valdevra/auth.ts`**: `createJwtManager().revokeToken()` lacked `!Array.isArray(claims)`, and `createOAuth2Client()` token endpoint parsing did not reject non-object JSON (`"null"` / `"[]"`) or pass JSON / URL-encoded responses through `sanitizeAuthValue()`.

## Decision
1. Hoist a single shared `sanitizeJsonTree()` helper in `data.ts`, remove the duplicate `sanitizeActionJson` and `sanitizeLoaderJson` closures, and enforce `sanitizeJsonTree()` plus plain-object checks on deferred stream frames, CSRF token claims, and remote action client responses.
2. Reuse `sanitizeObjectKeys()` from `./security.ts` in `adaptRedisLikeCache()`.
3. Reuse `sanitizeRouterPayload()` in `createRemoteRouteClient().load()` and `.submitAction()`.
4. Add `sanitizeArtifactJson()` (depth cap `32`, `Object.defineProperty`) and array rejection in `artifacts.ts` `verifySignedToken()`.
5. Add `!Array.isArray(claims)` in `revokeToken()`, reject non-object JSON responses cleanly with `ValdevraOAuthError`, and sanitize both JSON and form-encoded OAuth2 token payloads via `sanitizeAuthValue()`.

## Consequences
- Deduplicating `data.ts` sanitizers offsets the new checks and reclaims minified bytes inside the `@valdevra/core` root browser ESM budget (`460,800 B`).
- Zero new runtime dependencies.
- Consistent prototype-pollution and non-object JSON handling across artifacts, JWT/OAuth2, Redis cache adapters, deferred streams, CSRF tokens, and remote route/action clients.
