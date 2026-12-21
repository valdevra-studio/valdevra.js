# ADR-087: Artifacts, Cloud Artifacts, GraphQL & OpenAPI Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/artifacts.ts`, `src/valdevra/cloudArtifacts.ts`, `src/valdevra/openapi.ts`, `src/valdevra/graphql.ts`, `packages/server/src/server.test.ts`

## Context

Continuing the security and reliability audit across Valdevra.js server subsystems following ADR-086, we reviewed artifact storage, cloud object backends (S3 SigV4 / GCS), OpenAPI generation, and the GraphQL query executor/handler for encoding bypasses, unbounded timestamps, header injection, prototype-pollution keys, and algorithmic DoS vectors.

## Decisions

1. **Artifacts (`src/valdevra/artifacts.ts`)**:
   - Upgraded `assertSafeArtifactKey()` from single-pass `decodeURIComponent()` to an 8-pass convergence loop failing closed with `ValdevraArtifactError('INVALID_KEY', ...)` if decoding does not converge or reveals control characters, backslashes, encoded delimiters, or `.`/`..` segments.
   - Bounded `save()` `expiresAt` and `createSignedAccessToken()` `exp` against JavaScript `Date` maximum representable limits (`8_640_000_000_000_000` ms / `Math.floor(MAX_ARTIFACT_DATE_MS / 1000)` s), throwing `ValdevraArtifactError('INVALID_TTL', ...)` on overflow instead of throwing an uncaught `RangeError`.
   - Enforced `http:`/`https:` protocol validation in `createSignedAccessUrl()`, throwing `ValdevraArtifactError('INVALID_URL', ...)`.

2. **Cloud Artifacts (`src/valdevra/cloudArtifacts.ts`)**:
   - Upgraded `assertSafeCloudKey()` to an 8-pass percent-decode convergence loop failing closed with `INVALID_KEY`.
   - Validated `now` in `formatAmzDate()` so invalid `Date` instances throw `ValdevraArtifactError('INVALID_DATE', ...)`.
   - Guarded SigV4 header accumulation in `signAwsV4Request()` and `createAwsV4PresignedUrl()` against `__proto__`, `constructor`, and `prototype` using `Object.defineProperty`.
   - Passed `options.credentials.sessionToken` through `sanitizeSigV4HeaderValue()` in both `signAwsV4Request()` and `createAwsV4PresignedUrl()`.
   - Rejected control/CRLF characters in `createGcsArtifactBackend().resolveToken()` with `INVALID_HEADER`.
   - Clamped parsed GCS `sizeBytes` in `itemToMeta()` to `>= 0`.

3. **OpenAPI (`src/valdevra/openapi.ts`)**:
   - Guarded `paths`, HTTP method maps, and `componentSchemas` in `generateOpenApiSpec()` against `__proto__`, `constructor`, and `prototype` using `Object.prototype.hasOwnProperty` and `Object.defineProperty`.

4. **GraphQL (`src/valdevra/graphql.ts`)**:
   - Passed `maxComplexity` and a shared mutable complexity/visit budget into `measureSelectionDepthAndComplexity()` so exponential diamond fragment DAGs (`F2 -> F1 F1`, ..., `F20 -> F19 F19`) abort immediately in bounded time with `MAX_COMPLEXITY_EXCEEDED`.
   - Wrapped `JSON.stringify(result)` inside `createGraphqlHandler()` in a `try/catch` returning HTTP `500` JSON (`Failed to serialize GraphQL response`) when non-JSON-serializable values (such as circular objects or `BigInt`s) are returned by resolvers.

## Verification

- Added **Phase 84** regression tests in `packages/server/src/server.test.ts` covering all ADR-087 invariants.
- Preserved `0` external runtime dependencies across all 11 `@valdevra/*` packages and `0` `node:*`/React imports in `@valdevra/core`.
