# ADR-084: Edge HTTP, Auth & Storage Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/edgeHttp.ts`, `src/valdevra/auth.ts`, `src/valdevra/storage.ts`, `packages/server/src/server.test.ts` (Phase 81)

## Context

Continuing the systematic framework verification audit beyond `ADR-083` across `edgeHttp.ts`, `auth.ts`, and `storage.ts` identified concrete security, RFC-compliance, numerical-bound, and reliability defects:

1. **Edge HTTP cookie, header & Bearer parsing (`edgeHttp.ts`)**:
   - `serializeCookie()` did not validate `options.sameSite` against `'Strict' | 'Lax' | 'None'`.
   - `normalizeRequestHeaders()` and `responseCache()`'s `storeResponse()` assigned lowercased header names via bracket notation without guarding `UNSAFE_OBJECT_KEYS`.
   - `negotiateResponse()` checked only lowercase `options.headers['vary']`, which could emit duplicate `Vary`/`vary` headers when callers provided `Vary`.
   - `createFetchHandler()` matched `'Bearer '` case-sensitively and forwarded empty/whitespace-only Bearer headers to `options.verifyAuth('')`.
2. **Auth Bearer consistency, TTL overflow & OIDC `azp` check (`auth.ts`)**:
   - `authenticateJwtOrApiKey()` and `sessionMiddleware()` matched `'Bearer '` case-sensitively, and `authenticateJwtOrApiKey()` forwarded empty tokens to `jwt.verify('')`.
   - `createApiKeyStore().issue()`, `createServerSessionStore()`, and `createOAuth2Client()` allowed huge finite TTL values capable of overflowing JavaScript `Date` (`> 8.64e15 ms`) and throwing `RangeError: Invalid time value`.
   - `verifyAndDecodeIdToken()` checked `azp` only when `aud` was an array with length `> 1`, rather than rejecting mismatched `azp` whenever the claim is present (OIDC Core §3.1.3.7).
3. **Storage decoding, metadata spoofing, stream safety & bounds (`storage.ts`)**:
   - `normalizeStorageKey()` stopped after 2 percent-decoding passes without failing closed when deeper nested encoding remained.
   - `createArtifactStorageAdapter().toArtifactMetaMap()` and `createArtifactBackendFromStorage()` copied caller metadata without stripping reserved internal keys (`__vwf_acl`, `__vwf_tenant`, `__vwf_etag`, `__vwf_actors`, `__vwf_sessionId`), allowing callers to spoof `tenantId` or `allowedActors` when omitted.
   - `local.putStream()` looped indefinitely if `handle.write()` returned `bytesWritten <= 0`.
   - `local.getStream()` did not normalize byte ranges with `Number.isFinite` and `Math.floor`.
   - `computeExpiresAt()` and `createSignedUrl()` could throw `RangeError` on huge finite `ttlSeconds`.
   - `list()` cursors across memory, artifact, and local adapters did not guard `Infinity`/fractional strings.
   - `checkStorageHealth(..., { roundtripTest: true })` did not delete its probe object inside a `finally` block if `head()` threw.

## Decisions

1. In `edgeHttp.ts`: restrict `serializeCookie()` `sameSite` to `'Strict' | 'Lax' | 'None'`, guard header normalization copies against `UNSAFE_OBJECT_KEYS` using `Object.defineProperty`, merge `Vary` case-insensitively in `negotiateResponse()`, and parse `Authorization: Bearer <token>` case-insensitively in `createFetchHandler()` rejecting empty tokens with `401`.
2. In `auth.ts`: cap session/OAuth TTLs to `MAX_SAFE_TTL_SEC` (`100` years), reject `expiresInSec` values in `createApiKeyStore().issue()` that exceed `8_640_000_000_000_000` ms, parse `Bearer` case-insensitively with empty-token rejection in `authenticateJwtOrApiKey()` and `sessionMiddleware()`, and reject mismatched `azp` whenever `claims.azp !== undefined`.
3. In `storage.ts`: require `normalizeStorageKey()` to converge within 8 percent-decoding passes (failing closed with `INVALID_KEY`), strip reserved internal metadata keys in artifact bridge adapters, abort `local.putStream()` on zero/negative `bytesWritten`, floor finite byte ranges in `local.getStream()`, validate TTL expiries against JS `Date` bounds, normalize list cursors across all three adapters, and delete roundtrip health-check probe keys in a `finally` block.

## Consequences

- Edge HTTP, JWT/API-key, and session middleware share uniform RFC-compliant case-insensitive `Bearer` handling and fail closed on empty tokens.
- Storage keys, artifact-bridge metadata, stream loops, and TTL math resist smuggling, metadata spoofing, infinite write loops, and `RangeError` crashes.
- OIDC ID tokens with a spoofed `azp` claim are rejected regardless of `aud` cardinality.
