# ADR-207: Artifact Versions/URLs, GraphQL Escapes/Media-Type, OpenAPI Bodies, Vary Wildcard/ISR Errors, and Repository Aggregates

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 189

## Context
Following `ADR-206`, an audit of `artifacts.ts`, `graphql.ts`, `openapi.ts`, `edgeHttp.ts`, and `repository.ts` identified concrete edge-case and RFC-compliance defects:
1. **`src/valdevra/artifacts.ts`**: `fromBase64UrlBytes()` accepted impossible base64url lengths (`length % 4 === 1`); `createArtifactStore().save()` computed `nextVersion` from the tail element of `backend.listVersions(key)`, risking version collisions on unsorted custom backends; `createSignedAccessUrl()` called `input.baseUrl.trim()` and `new URL(trimmedBaseUrl)` without guarding non-string inputs or wrapping `TypeError` into `ValdevraArtifactError('INVALID_URL', ...)`.
2. **`src/valdevra/graphql.ts`**: `tokenizeGraphql()` lacked GraphQL-spec `\b`, `\f`, and `\uXXXX` string escape handling; `readBoundedGraphqlText()` did not skip empty/undefined stream chunks or guard `reader.releaseLock()`; `createGraphqlHandler()` matched `ct.toLowerCase().includes('application/graphql')`, misclassifying GraphQL-over-HTTP `application/graphql-response+json` JSON payloads as raw GraphQL source text.
3. **`src/valdevra/openapi.ts`**: `generateOpenApiSpec()` and `generateTypeScriptClient()` only excluded `GET` and `DELETE` from emitting `requestBody` / `body` parameters (missing `HEAD` and `OPTIONS` at runtime); `escapeJsDoc()` threw `TypeError` if `ep.summary` was undefined at runtime.
4. **`src/valdevra/edgeHttp.ts`**: `negotiateResponse()` and `compressWebResponse()` appended `, Accept` / `, Accept-Encoding` when `Vary` was already `*`, violating RFC 9110 §12.5.5; `createFetchHandler()` invoked `options.isr.resolve(request)` outside middleware error handling, allowing unhandled promise rejections to bypass clean `500` JSON responses.
5. **`src/valdevra/repository.ts`**: in-memory `query().aggregate()` used `Math.min(...nums)` / `Math.max(...nums)`, risking call-stack overflow on large row sets.

## Decision
Apply surgical fixes across all five modules without altering public API contracts:
1. Reject `length % 4 === 1` and non-strings in `fromBase64UrlBytes()`, compute `nextVersion` via max-reduction across returned versions, and guard/wrap `baseUrl` validation into `ValdevraArtifactError('INVALID_URL', ...)`.
2. Add `\b`, `\f`, and validated `\uXXXX` escapes in `tokenizeGraphql()`, guard empty chunks and `releaseLock()` in `readBoundedGraphqlText()`, and compare the parsed media-type token (`mediaType === 'application/graphql'`).
3. Exclude `head` and `options` alongside `get` and `delete` using lowercase string checks in `generateOpenApiSpec()` and `generateTypeScriptClient()`, and coerce `summary` via `String(text ?? '')` in `escapeJsDoc()`.
4. Preserve standalone `Vary: *` in `negotiateResponse()` and `compressWebResponse()`, and wrap `options.isr.resolve(request)` in `try/catch` returning a clean `500` JSON response respecting `exposeErrors`.
5. Replace `Math.min(...nums)` / `Math.max(...nums)` in `createRepository().query().aggregate()` with iterative loops.

## Verification
- Added regression coverage in `packages/server/src/server.test.ts` (`ADR-207`) verifying unsorted backend version allocation, malformed/non-string signed URL rejection, base64url length validation, GraphQL `\b`/`\f`/`\uXXXX` escapes and `application/graphql-response+json` handling, OpenAPI `HEAD` body omission and undefined summary safety, `Vary: *` preservation, ISR rejection catching, and 130,000-row iterative `min`/`max` aggregation.
- Verified with `npm run typecheck:strict`, `npx tsx --test packages/core/src/core.test.ts packages/server/src/server.test.ts`, `npm run docs:check`, `compile_applet`, and `lint_applet`.
