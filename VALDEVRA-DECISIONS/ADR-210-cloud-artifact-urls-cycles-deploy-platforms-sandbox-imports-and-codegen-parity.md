# ADR-210: Cloud Artifact URL/Cycle/Token Guards, Deploy Platform Validation, Sandbox Import Comments & Codegen Test Parity

- **Date**: 2026-12-24
- **Status**: Accepted & Verified
- **Packages**: `@valdevra/core` (`src/valdevra/{cloudArtifacts,deployers,codegen}.ts`) & `src/valdevra/sandbox.ts`

## Context
Auditing cloud artifact backends, deployment manifest generation, the browser snippet sandbox, and scaffold code generation surfaced concrete correctness, consistency, and security gaps:
1. **`cloudArtifacts.ts`**:
   - `assertSafeEndpointUrl()` and `parseSigV4TargetUrl()` did not reject embedded userinfo credentials (`username`/`password`), and `assertSafeEndpointUrl()` allowed `?query`/`#hash` fragments that corrupt appended GCS/S3 object API paths.
   - `sanitizeCloudMeta()` did not track cyclic references via `WeakSet<object>`.
   - `parseVersionedObjectKey()` accepted empty logical keys such as `.v1`.
   - `createGcsArtifactBackend().resolveToken()` threw a raw `TypeError` if `getAccessToken()` returned a non-string instead of `ValdevraArtifactError('GCS_AUTH_REQUIRED')`.
   - S3/GCS `get()` fallback records returned raw `key` instead of `assertSafeCloudKey(key)`.
   - Canonical query sorting, HMAC signing derivation, and own-property assignment were duplicated across `signAwsV4Request()` and `createAwsV4PresignedUrl()`.
2. **`deployers.ts`**:
   - `generateDeployBundle()` silently fell through to `docker-node` for unknown platform strings (leaving `createDeploymentPlan().deployCommand` as `undefined`).
   - `sanitizeHealthPath()` checked only `/[\r\n...]/` instead of all ASCII control characters (`/[\u0000-\u001f\u007f...]/`).
   - `sanitizeDeploySlug()` preserved consecutive dots (`my..app`).
3. **`sandbox.ts`**:
   - `stripImportsForSandbox()` failed to strip `@valdevra/*` imports followed by trailing single-line comments (`// ...`), causing syntax errors inside `AsyncFunction`.
4. **`codegen.ts`**:
   - `generateFormScaffold()` defaulted number fields to `1` (violating `min > 1` schemas), defaulted empty-enum fields to `'edge'` (contradicting `['active', 'archived']` in `fieldToValidatorExpression()`), and hardcoded `'valdevra-app'` for string test input (violating `min > 12` or `max < 12`).
   - `generateI18nScaffold()` hardcoded English `'Welcome to Valdevra'`, `'3 active deployments'`, and `'ltr'` assertions even when `defaultLocale` is `'es'` or `'ar'`.
   - TypeScript field-type generation was duplicated three times across `generateResourceScaffold()`, `generateSchemaScaffold()`, and `generateFormScaffold()`.

## Decision
1. **`src/valdevra/cloudArtifacts.ts`**:
   - Unify strict HTTP(S) parsing into `parseHttpUrlStrict()` rejecting embedded credentials, and reject query/hash fragments in `assertSafeEndpointUrl()`.
   - Add DAG-safe `WeakSet` cycle detection and reuse `setOwn()` from `runtimeInternals.ts` in `sanitizeCloudMeta()`/`setSafeCloudHeader()`.
   - Deduplicate `buildCanonicalQuery()` and `computeSigV4Signature()` between `signAwsV4Request()` and `createAwsV4PresignedUrl()`.
   - Reject empty logical keys in `parseVersionedObjectKey()`, guard non-string tokens in GCS `resolveToken()`, and emit `assertSafeCloudKey(key)` in S3/GCS `get()` fallback records.
2. **`src/valdevra/deployers.ts`**:
   - Validate `platform` against `VALID_DEPLOY_PLATFORMS` (throwing `RangeError` for unsupported platforms).
   - Reject all ASCII control characters in `sanitizeHealthPath()` and collapse consecutive dots in `sanitizeDeploySlug()`.
3. **`src/valdevra/sandbox.ts`**:
   - Permit optional trailing single-line comments (`(?:[ \t]*\/\/[^\r\n]*)?`) when stripping `@valdevra/*` imports in `stripImportsForSandbox()`.
4. **`src/valdevra/codegen.ts`**:
   - Extract shared `tsTypeForField()`.
   - Align `generateFormScaffold()` number/enum defaults and first-field test input with `sampleValueForField()`.
   - Emit locale-appropriate greeting, plural, and `direction` assertions in `generateI18nScaffold()` tests.

## Consequences
- Deduplicating SigV4 signing and `tsTypeForField()` offsets the added safety checks, keeping `@valdevra/core` comfortably inside its browser bundle budget.
- All fixes are covered by Phase 192 (`ADR-210`) regression tests in `packages/server/src/server.test.ts`.
