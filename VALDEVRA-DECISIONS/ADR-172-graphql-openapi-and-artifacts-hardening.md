# ADR-172: GraphQL, OpenAPI 3.1, Artifacts & Cloud SigV4 Hardening

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Scope**: `src/valdevra/graphql.ts`, `src/valdevra/openapi.ts`, `src/valdevra/artifacts.ts`, `src/valdevra/cloudArtifacts.ts`, `packages/server/src/server.test.ts`

## Context
A production audit across the API and artifact subsystems uncovered several concrete correctness and security gaps:

1. **`src/valdevra/graphql.ts`**:
   - `createDataLoader().loadMany()` called `this.load(k)`, throwing if destructured.
   - `tokenizeGraphql()` accepted malformed numeric literals such as `1.` and `1e+` without requiring digits after `.` or the exponent marker.
   - `parseSelectionSet()` rejected untyped inline fragments with directives (`... @include(if: $flag) { field }`).
   - `sanitizeGraphqlInput()` stopped recursing past depth `32` and returned deeply nested objects unsanitized instead of failing with `BAD_USER_INPUT`.
   - `__type(name: null)` coerced non-string arguments via `String(...)` (looking up type `"null"`/`"undefined"`).
   - `createGraphqlHandler()` ignored `exposeErrors` for resolver failures (leaking raw `err.message`), matched `application/graphql` case-sensitively, and permitted `mutation` operations over HTTP `GET`.

2. **`src/valdevra/openapi.ts`**:
   - `jsonSchemaToTsType()` fell through to `Record<string, unknown>` for OpenAPI 3.1 `type` arrays (e.g. `['string', 'null']`), emitted invalid empty syntax for `enum: []`, and omitted parentheses around union variants inside `allOf`.
   - `generateTypeScriptClient()` did not escape `\u2028`/`\u2029` line terminators in generated comments and checked `application/json` case-sensitively (missing `Application/JSON` and `+json` media types).

3. **`src/valdevra/artifacts.ts`**:
   - `fromBase64UrlBytes()` relied on `atob()`, which tolerates whitespace, `+`, `/`, and `=` characters outside canonical RFC 4648 base64url.

4. **`src/valdevra/cloudArtifacts.ts`**:
   - `signAwsV4Request()` included caller-supplied `authorization` headers inside `canonicalHeaders`/`SignedHeaders` before overwriting `authorization` with the computed signature.
   - `signAwsV4Request()` and `createAwsV4PresignedUrl()` did not validate `region`/`service` scope segments against slashes or control characters.
   - `createS3ArtifactBackend().headMetadata()` returned a fabricated fallback metadata record when `HEAD` returned `404`.

## Decision
Apply targeted, backwards-compatible fixes to all four modules:
- **`graphql.ts`**: bind `loadMany()` to closure `load()`, enforce digits after `.`/`e`, parse untyped directive inline fragments, throw `BAD_USER_INPUT` past input depth `32`, require string `__type(name)`, forward `exposeErrors` (defaulting to `false` in `createGraphqlHandler()` while keeping `GraphqlExecutionError` messages visible), match `application/graphql` case-insensitively, and reject `GET` mutations with `405` + `Allow: POST`.
- **`openapi.ts`**: emit `never` for empty `enum`, union types for `type` arrays, parenthesized unions inside `allOf`, escape `\u2028`/`\u2029` in generated comments, and parse JSON responses case-insensitively including `+json`.
- **`artifacts.ts`**: validate `/^[A-Za-z0-9_-]*$/` in `fromBase64UrlBytes()`.
- **`cloudArtifacts.ts`**: exclude `authorization` from SigV4 canonical headers, validate `region`/`service` scope segments via `assertSigV4ScopeSegment()`, and return `null` on S3 `HEAD` `404`.

## Verification
- Regression coverage added in `packages/server/src/server.test.ts` (`ADR-172`).
- Verified across full package builds, strict typecheck, lint, declaration check, unit/workspace/compatibility tests, packaging, production server smoke test, docs/workflows checks, and CLI strict audits.
