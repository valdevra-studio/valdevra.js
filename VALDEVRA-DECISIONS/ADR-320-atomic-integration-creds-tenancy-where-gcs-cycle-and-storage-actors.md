# ADR-320 — Atomic Integration Credential Validation, Tenancy `where` Array Guard, GCS Token Cycle Guard, GraphQL Untyped Array Guard & Storage Actor Filtering

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Core Bundle Impact:** Zero (`0 B` added to `@valdevra/core` browser bundles; all edits are strictly server/runtime modules)

## Context

Following `ADR-319`, a library-level defensive audit across `src/valdevra/tenancy.ts`, `src/valdevra/integrations.ts`, `src/valdevra/cloudArtifacts.ts`, `src/valdevra/graphql.ts`, and `src/valdevra/storage.ts` surfaced five concrete malformed-input and pagination bugs when callers invoke framework APIs directly (bypassing the Express HTTP layer):

1. `scopeWhereByTenant()` in `src/valdevra/tenancy.ts` accepted arrays as `where` (copying numeric indices `'0'`, `'1'` into the scoped filter) and did not check `typeof tenantId !== 'string'` before `.trim()`.
2. `configure()` and `rotateCredentials()` in `src/valdevra/integrations.ts` did not reject non-plain objects/arrays or control characters in credential values, and mutated `secretStore` entry-by-entry so an error on a later key left earlier keys partially written.
3. `createGcsArtifactBackend().listAll()` in `src/valdevra/cloudArtifacts.ts` only checked `json.nextPageToken === pageToken`, allowing cycling tokens (`A -> B -> A`) to run all `100` pages, and did not skip array entries that happen to carry a `.name` property.
4. `completeValue()` in `src/valdevra/graphql.ts` checked `typeof rawValue === 'object' && rawValue !== null` without `!Array.isArray(rawValue)` before calling `projectPlainObject()` on untyped selection sets.
5. `toStorageMeta()` in `src/valdevra/storage.ts` coerced artifact-bridged `allowedActors` entries with `.map(String)`, accepting non-string entries and control characters.

## Decision

1. **`src/valdevra/tenancy.ts` (`scopeWhereByTenant`):** Reject non-string `tenantId` with `ValdevraTenantError('INVALID_TENANT', ..., 400)` and require `!Array.isArray(where)` before copying filter keys.
2. **`src/valdevra/integrations.ts` (`configure`, `rotateCredentials`):** Reject non-object/array `credentials`, validate every key and string value (including `CONTROL_CHAR_RE`) into `validatedCredentials` first, and only write/rotate secrets after the full batch passes validation.
3. **`src/valdevra/cloudArtifacts.ts` (`listAll`):** Track `seenPageTokens = new Set<string>()` to stop immediately on cycling `nextPageToken` values, and skip `Array.isArray(item)` entries.
4. **`src/valdevra/graphql.ts` (`completeValue`):** Add `!Array.isArray(rawValue)` before `projectPlainObject()`.
5. **`src/valdevra/storage.ts` (`toStorageMeta`):** Filter JSON-parsed `allowedActors` to non-empty strings without control characters.

## Verification

- Added a targeted regression test in `packages/server/src/server.test.ts` covering all five hardening paths (`532` workspace tests total).
- Updated analytics snapshot metadata and docs to `snap-0002-adr-320` (`311` ADRs, `381` Markdown docs).
- Re-ran package builds, strict typecheck, declaration check, root/workspace/compatibility suites, docs/workflow/pack checks, CLI `doctor`/`lint`/`audit --strict`, production server smoke tests, `compile_applet`, and `lint_applet`.
