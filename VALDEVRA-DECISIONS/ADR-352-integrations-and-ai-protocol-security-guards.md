# ADR-352: Integration Registry and AI Protocol Security Boundary Guards

- **Date:** 2026-12-28
- **Status:** Accepted
- **Scope:** `src/valdevra/integrations.ts`, `src/valdevra/ai/protocols/security.ts`, `packages/server/src/server.test.ts`, analytics snapshots & docs

## Context

Under Master Engineering Directive V8.0, a boundary-safety audit of `src/valdevra/integrations.ts` and `src/valdevra/ai/protocols/security.ts` uncovered concrete crash paths, helper duplication, and non-array type-confusion risks (notably passing a string `'*'` for `grantedPermissions` or a string for `allowedHosts` / `keys` / `sensitiveHeaders`, which JavaScript iterates character-by-character).

## Decision

1. **`src/valdevra/integrations.ts`:**
   - Reuse `isPlainObject` and `sanitizeShallowRecord` from `./runtimeInternals.ts` and remove duplicate `sanitizePlainOptions()`.
   - Extract `validateCredentialEntries()` shared by `configure()` and `rotateCredentials()`.
   - Guard `secretRef()` (`safeOptions`, strict `environment` validation, boolean `required`), `defineIntegration()` (plain object + array `credentialFields`), `maskSecretValue()` (string guard), and `createEncryptedSecretStore()` (`safeOptions`, `masterKey` shape check rejecting non-`CryptoKey`/non-32-byte `Uint8Array`, string-only `listMetadata()` prefix).
   - Harden `createIntegrationRegistry()`: validate `defaultEnvironment` via `assertValidEnvironment()`, require array `options.manifests`, validate registered definitions via `defineIntegration()`, filter `checkPermission()` and `testConnection()` `grantedPermissions` with `Array.isArray()` + string filtering (blocking `new Set('*')` escalation), validate `assertSafeEndpoint()` non-string inputs, and guard `configure()`, `rotateCredentials()`, `revokeCredentials()` (rejecting non-array `keys`), `setEnabled()` (boolean `enabled`), `resolveCredential()`, `resolveRef()`, `testConnection()` (array `validation.errors`), `executeExternalApi()` (plain object, array `allowedHosts`, function `fetch`, non-empty string `method`, plain `headers`), `listStatuses()`, and `getStatus()`.
2. **`src/valdevra/ai/protocols/security.ts`:**
   - Reuse `isPlainObject` from `../../runtimeInternals.ts`.
   - Guard `validateProtocolUrl()` (`safeOptions`, requiring array `allowedHosts`), `sanitizeProtocolHeaders()` (plain-object `headers`, `safeOptions`, skipping non-primitive header values so objects/symbols cannot coerce or throw), `fetchProtocolWithRedirects()` (function `fetchFn`, `safeInit`, `safeOptions`, array `sensitiveHeaders`, string `method`, plain `headers`, safe `res.headers?.get`), `readBoundedText()` (valid response with `headers.get`), and `combineAbortSignals()` (guarding `addEventListener`/`removeEventListener`).

## Verification

- Added `ADR-352` regression test in `packages/server/src/server.test.ts` covering both modules (`576` workspace tests, `71` root tests, `343` ADRs, `413` Markdown docs).
- Zero `@valdevra/core` browser bundle impact (both files are excluded from `@valdevra/core` `index.ts`).
