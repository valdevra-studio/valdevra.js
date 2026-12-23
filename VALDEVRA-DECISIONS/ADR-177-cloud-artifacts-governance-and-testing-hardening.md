# ADR-177: Cloud Artifacts, Governance & Testing Engine Hardening

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/cloudArtifacts.ts`, `src/valdevra/governance.ts`, `src/valdevra/testing.ts`, `packages/server/src/server.test.ts`

## Context
Following `ADR-176`, a targeted audit of cloud artifact storage, runtime governance, and the zero-dependency testing engine identified edge-case vulnerabilities and correctness gaps:
1. **`cloudArtifacts.ts`**: `sanitizeCloudMeta()` was duplicated across S3 and GCS backends and returned raw unsanitized objects when nesting depth exceeded `16`; S3/GCS constructors did not reject unsafe bucket characters, invalid S3 regions, or non-`http(s)` endpoints; SigV4 signing did not validate HTTP method tokens or credential control characters; and GCS `listObjects`/`get` assumed `res.json()` always returned non-null plain objects.
2. **`governance.ts`**: Audit metadata cloning did not strip unsafe prototype keys; `createEnvSecretProvider()` did not restrict lookups to own properties; `createSecretManager()` could compute `Infinity` expiry timestamps for extreme TTLs and did not type-guard `rotateSecret()` values; capability `rateBuckets` lacked stale-entry pruning; and `getMetrics().avgDurationMs` divided successful-only `totalDurationMs` by `total` (including failed invocations).
3. **`testing.ts`**: `deepEqualInternal()` used `in` (walking `Object.prototype`) for undefined-property checks; `serializeSnapshotValue()` assumed `ArrayBuffer.isView` always had a defined `constructor`; `toBeCloseTo()` failed on `Infinity === Infinity` and `NaN` precision; `FakeClock.runAllTimers()` did not guard non-finite `maxSteps`; `createTestSuite().run()` let `afterAll` errors mask primary `beforeAll` errors; `TestDomElementImpl.removeAttribute('value')` left stale `.value`; and `renderTestView().getByTestId()` broke on IDs containing quotes or brackets.

## Decision
1. **Cloud Artifacts (`src/valdevra/cloudArtifacts.ts`)**:
   - Hoist a single `sanitizeCloudMeta()` using `UNSAFE_CLOUD_KEYS` that throws `ValdevraArtifactError('INVALID_METADATA', ...)` past depth `16` (closing depth-smuggling prototype bypasses).
   - Add `assertSafeBucketName()`, `assertSafeEndpointUrl()` (`http:`/`https:` only), `assertSigV4Method()`, and `assertSigV4Credentials()`, enforcing them in SigV4 signing/presigning and S3/GCS backend factories.
   - Validate GCS JSON responses against `null`/non-object/array payloads and check `typeof item.metadata?.[META_HEADER_B64] === 'string'`.
2. **Governance (`src/valdevra/governance.ts`)**:
   - Keep edits compact for the `@valdevra/core` `460 KiB` budget: add `cloneAuditMeta()` skipping unsafe keys, own-property lookup in `createEnvSecretProvider()`, finite `expiresAt` guard and string check in `rotateSecret()`, expiry-based `rateBuckets` pruning above `1024` keys, and `completed` counter tracking for accurate `avgDurationMs`.
3. **Testing Engine (`src/valdevra/testing.ts`)**:
   - Guard `value.constructor?.name ?? 'TypedArray'`, switch `deepEqualInternal()` undefined-property checks to `Object.prototype.hasOwnProperty.call()`, handle `expected === actual` and finite precision in `toBeCloseTo()`, clamp `runAllTimers(maxSteps)`, preserve primary run errors over `afterAll` errors, reset `.value = ''` on `removeAttribute('value')`, and implement literal attribute matching in `getByTestId()`.

## Verification
- Regression test `ADR-177` added in `packages/server/src/server.test.ts`.
- Verified via workspace build, strict typecheck, lint, declarations, unit/workspace/compatibility tests (incl. `@valdevra/core` bundle budget), packaging check, production server smoke test, docs checks, workflow tests, CLI strict audits, and `doctor`.
