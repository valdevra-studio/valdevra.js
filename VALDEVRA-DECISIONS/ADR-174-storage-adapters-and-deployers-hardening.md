# ADR-174: Storage, Adapters & Deployers Hardening

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Scope**: `src/valdevra/storage.ts`, `src/valdevra/adapters.ts`, `src/valdevra/deployers.ts`, `packages/server/src/server.test.ts`

## Context
A production audit across object storage, framework adapters, and deployment bundle generators identified concrete security, robustness, and correctness issues:

1. **`src/valdevra/storage.ts`**:
   - `fromBase64Url()` accepted non-canonical characters (`+`, `/`, `=`, whitespace) before `atob()`, weakening strict validation in signed storage token verification.
   - `sanitizeStorageJson()` stopped recursing past depth `32` and returned deeply nested objects unsanitized instead of throwing.
   - `createLocalStorageAdapter().readSidecarMeta()` called `new Date(st.mtimeMs).toISOString()` without guarding non-finite `mtimeMs` values.
   - `createArtifactStorageAdapter()` copied custom metadata without filtering unsafe prototype keys (`__proto__`, `constructor`, `prototype`) or using `Object.defineProperty`, and `put()` spread `Math.max(...versions.map(...))`, risking call-stack overflow on large version arrays.
   - `createStorageDisk().verifySignedToken()` threw instead of returning `null` when passed a malformed/traversal `expectedKey`.
   - `createStorageRegistry().register()` allowed unsafe prototype disk names, and `checkAllHealth()` assigned `results[name] = rep` directly.

2. **`src/valdevra/adapters.ts`**:
   - `adaptSchema()`'s Zod-like fallback returned an empty `errors: []` array when `res.error.issues` was `[]` instead of emitting the fallback validation message.
   - `createMemoryCacheAdapter().set()` did not clamp `ttlSeconds` to `2_147_483_647` (unlike `adaptRedisLikeCache()`), risking overflowed expiry timestamps.
   - `adaptRedisLikeCache()` did not guard null/non-object `scan()` responses, and `ping()` treated any truthy string (such as `'ERROR'`) as healthy.
   - `wrapQueryExecutor().transaction()` let a failing `ROLLBACK` mask the original transaction error (unlike `adaptSqlPool()`).
   - Standalone `authenticateWithProvider()` and `createNodeHttpRequestListener()` read only lowercase `authorization` / `host` headers, and `createNodeHttpRequestListener()` lacked CRLF/URL error handling and header-setting guards.

3. **`src/valdevra/deployers.ts`**:
   - `sanitizeDeploySlug()` did not cap generated DNS/app slugs to the standard 63-character limit.
   - `generateDeployBundle()` called `.trim()` on `options.compatibilityDate` without guarding non-string runtime inputs.

## Decision
Apply targeted, backwards-compatible hardening across all three modules:
- **`storage.ts`**: enforce canonical RFC 4648 unpadded base64url in `fromBase64Url()`, throw `RangeError` past nesting depth `32` in `sanitizeStorageJson()`, guard `st.mtimeMs` with `Number.isFinite()`, filter `UNSAFE_STORAGE_META_KEYS` with `Object.defineProperty` in `createArtifactStorageAdapter()`, compute `maxVersion` with a safe `for` loop, return `null` on invalid `expectedKey` in `verifySignedToken()`, and reject/guard unsafe prototype names in `createStorageRegistry()`.
- **`adapters.ts`**: emit the fallback issue when `res.error?.issues` is empty, clamp `ttlSeconds` to `2_147_483_647` in `createMemoryCacheAdapter().set()`, guard null/malformed `scan()` responses and restrict `ping()` to `true`/`PONG`/`OK` in `adaptRedisLikeCache()`, preserve original transaction errors if `ROLLBACK` throws in `wrapQueryExecutor()`, read `authorization`/`host` case-insensitively, return HTTP `400` JSON on invalid request URL/Host headers, and skip malformed header names/values in `createNodeHttpRequestListener()`.
- **`deployers.ts`**: cap `sanitizeDeploySlug()` output to 63 characters (trimming trailing `.`/`-`) and guard `typeof options.compatibilityDate === 'string'` before `.trim()`.

## Verification
- Regression coverage added in `packages/server/src/server.test.ts` (`ADR-174`).
- Verified across full package builds, strict typecheck, lint, declaration check, unit/workspace/compatibility tests, packaging, production server smoke test, docs/workflows checks, and CLI strict audits.
