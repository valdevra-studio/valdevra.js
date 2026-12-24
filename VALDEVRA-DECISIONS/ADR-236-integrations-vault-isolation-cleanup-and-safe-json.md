# ADR-236: Integration Vault Key Isolation, Buffer Zeroing, Cleanup Resilience, and Safe JSON Parsing

**Date:** `2026-12-24`  
**Status:** Accepted

## Context

An audit of `src/valdevra/integrations.ts` (Category 38: Integration & Secret Management Engine) identified several security and reliability gaps:

1. `buildVaultKey()` concatenated raw `:` delimiters (`int:${projectId}:${environment}:${integrationId}:${credKey}`), unlike `buildStateKey()`, allowing cross-project or cross-integration collisions when identifiers contain `:` (e.g., `projectId: "a"`, `integrationId: "b:c"` vs. `projectId: "a:b"`, `integrationId: "c"`).
2. `getMasterKey()` did not zero ephemeral `generatedBytes` after importing the AES-GCM key and left a rejected `keyPromise` cached permanently.
3. `encryptAndStore()` did not zero transient plaintext UTF-8 `encoded` bytes after encryption or zero previous `ciphertext`/`iv` buffers on overwrite/rotation, and `deleteSecret()` deleted entries without zeroing their buffers.
4. `cleanup()` aborted on the first throwing `manifest.cleanup()` hook, leaving remaining hooks unexecuted and skipping `states.clear()`, `secretStore.clear()`, `secretManager.invalidate()`, and `secretManager.clearKnownSecrets()`.
5. `executeExternalApi()` parsed JSON responses with raw `JSON.parse()` instead of `safeJsonParse()`, checked `content-type` case-sensitively, did not redact URL-encoded secret values (`encodeURIComponent(secretValue)`), and did not strip echoed `cookie`, `x-api-key`, or `activeAuthHeader` response headers.
6. `configure()` accepted control characters or non-strings in `input.permissions`, `revokeCredentials()` lacked control-char/unsafe-key guards, and `testConnection()` assigned `present[c.key]` without guarding `UNSAFE_KEYS`.

## Decision

- Switch `buildVaultKey()` to `int:${JSON.stringify([projectId, environment, integrationId, credKey])}` for unambiguous scope separation.
- Zero `generatedBytes` in `finally` inside `getMasterKey()` and clear `keyPromise` on rejection; zero plaintext `encoded` bytes in `finally` inside `encryptAndStore()`; zero replaced/deleted `ciphertext` and `iv` buffers in `encryptAndStore()` and `deleteSecret()`.
- Isolate each `manifest.cleanup()` call inside `cleanup()`, always clear state/vault/cache in `finally`, and rethrow the single error or an `AggregateError` when hooks fail.
- Reuse `safeJsonParse` from `./security.ts` in `executeExternalApi()`, match `content-type` case-insensitively, redact both raw and URL-encoded secret values, and strip `cookie`, `x-api-key`, and `activeAuthHeader` alongside `set-cookie`, `authorization`, and `proxy-authorization`.
- Validate `permissions` entries in `configure()` and target keys in `revokeCredentials()` against `CONTROL_CHAR_RE` and `UNSAFE_KEYS`, and populate `present` in `testConnection()` via `setOwn()` while skipping `UNSAFE_KEYS`.

## Verification

- Regression test added in `packages/core/src/core.test.ts` (`ADR-236`).
- Zero new runtime dependencies and zero new module edges (`safeJsonParse` is imported from existing `./security.ts`).
