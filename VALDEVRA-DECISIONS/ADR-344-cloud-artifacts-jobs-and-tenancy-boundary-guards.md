# ADR-344: Cloud Artifacts, Jobs, and Tenancy Boundary Guards

- **Date:** `2026-12-28`
- **Status:** Accepted
- **Scope:** `src/valdevra/cloudArtifacts.ts`, `src/valdevra/jobs.ts`, `src/valdevra/tenancy.ts`, `packages/server/src/server.test.ts`
- **Browser Core Bundle Impact:** `0 B` (`@valdevra/core` does not import any of these modules)

## Context

Under **Master Engineering Directive V8.0**, a boundary-safety audit across `src/valdevra/cloudArtifacts.ts`, `src/valdevra/jobs.ts`, and `src/valdevra/tenancy.ts` uncovered concrete malformed-input gaps:

1. **`src/valdevra/cloudArtifacts.ts`**
   - `assertSafeEndpointUrl()` assumed string input before calling `.trim()`, and `assertSigV4Credentials()` accessed `creds.accessKeyId` without checking that `creds` is a plain object.
   - `signAwsV4Request()` and `createAwsV4PresignedUrl()` did not validate plain-object `options` or guard `options.headers` against arrays/non-objects.
   - `createS3ArtifactBackend()` and `createGcsArtifactBackend()` did not validate plain-object `config`, non-string `endpoint` / `prefix` values, or `put(record)` plain-object records; `parseVersionedObjectKey()` did not guard non-string keys; and S3 `buildObjectUrl()` re-checked `config.endpoint?.trim()` instead of reusing `validatedEndpoint`.
2. **`src/valdevra/jobs.ts`** (note: `createEventBus()` is transitively imported by `src/valdevra/runtime.ts` into `@valdevra/core` and was intentionally left untouched to preserve the `153,600 B` browser gzip budget)
   - `createJobQueue()` did not guard `options`, `jobOptions`, `purgeOpts`, or `stopOpts` against arrays/non-objects, did not validate non-empty string `topic` / function `handler` / string `dedupeKey` / string `jobId`, and passed `purgeOpts.statuses` directly to `new Set(...)` (where a string would iterate characters).
   - `matchesCronExpression()` threw `TypeError` on non-string `expr` or non-`Date` inputs, and `createScheduler()` did not guard `options`, non-string `name`, non-function `handler`, or non-numeric `intervalMs`.
3. **`src/valdevra/tenancy.ts`**
   - `createTenantRegistry()` did not guard `initialTenants`, `options`, `registerTenant(input)`, `allowedRegions` element types, or `quotas` against arrays/non-objects.
   - `resolveTenantFromRequest()` and `tenantMiddleware()` did not validate `options`/`registry`, `strategies`, string `headerName`/`pathPrefix`/`queryParam`/`baseDomain`/`req.path`, or plain-object `req.query`.
   - `scopeArtifactKeyForTenant()`, `scopeCacheKeyForTenant()`, and `getTenantSchemaPrefix()` called `.trim()` / `normalizeTenantSlug()` without `typeof === 'string'` checks, leaking raw `TypeError` instead of `ValdevraTenantError('INVALID_TENANT', ..., 400)`.

## Decision

Added `isPlainRecord()` and targeted boundary guards across all three modules without altering valid behavior or breaking existing APIs (and preserving `encodeBytesToBase64(utf8.encode(str))` in `cloudArtifacts.ts`):

- **`cloudArtifacts.ts`**: Validated `options`, `credentials`, `headers`, `config`, `endpoint`, `prefix`, `fullObjectKey`, and `put()` records; reused `validatedEndpoint` in S3 `buildObjectUrl()`.
- **`jobs.ts`**: Validated non-empty string topics, function handlers, plain-object options records, string `dedupeKey` / `jobId`, `Array.isArray(purgeOpts.statuses)`, `typeof expr === 'string'` and `date instanceof Date` in `matchesCronExpression()`, and `createScheduler()` inputs while leaving `createEventBus()` untouched for `0 B` `@valdevra/core` browser bundle impact.
- **`tenancy.ts`**: Validated `initialTenants`, options/registry/input records, string-filtered `allowedRegions`, request field types in `resolveTenantFromRequest()`, and `typeof === 'string'` guards returning `ValdevraTenantError('INVALID_TENANT', ..., 400)` in `scopeArtifactKeyForTenant()`, `scopeCacheKeyForTenant()`, and `getTenantSchemaPrefix()`.

## Verification

- Added regression test `ADR-344: cloudArtifacts, jobs, and tenancy enforce boundary guards on options, credentials, records, callbacks, and scoping helpers` in `packages/server/src/server.test.ts`.
- Synced analytics snapshots and tracking docs to `ADR-344` / `snap-0002-adr-344` (`335` ADRs, `567` workspace tests, `405` Markdown docs).
- `@valdevra/core` browser bundle overhead remains `0 B`.
