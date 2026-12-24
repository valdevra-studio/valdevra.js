# ADR-237: Governance Audit Chain Isolation, HMAC Key Zeroing, Secret TTL=0 No-Cache, and Capability Quota/Rate-Limit Fixes

**Date:** `2026-12-24`  
**Status:** Accepted

## Context

An audit of `src/valdevra/governance.ts` (paired with `src/valdevra/integrations.ts` from `ADR-236`) uncovered six concrete reliability and security defects:

1. **`createAuditLog` mutable listener leak:** `appendEntry()` passed the internal `entry` reference (and mutable `metadata`) directly to `onEvent` listeners, allowing any listener to silently corrupt the retained tamper-evident hash chain.
2. **HMAC key bytes retained:** `computeHmacSha256Hex()` did not zero the encoded secret `Uint8Array` after `crypto.subtle.importKey()`.
3. **`defaultTtlSeconds: 0` cached plaintext secrets forever:** `cacheSecret()` mapped `ttl === 0` to `expiresAt: null`, which `resolveSecret()` treated as non-expiring. Because `createIntegrationRegistry()` passes `defaultTtlSeconds: 0`, decrypted integration secrets were previously retained in plaintext inside `secretManager`'s cache until explicitly invalidated.
4. **Secret key hygiene & `invalidate('')`:** `requireSecretKey()` did not reject ASCII control characters, and `invalidate('')` cleared the entire secret cache because of a truthiness check instead of `key !== undefined`.
5. **Capability rate-limit delimiter collision & over-deletion:** `checkRateLimit()` keyed buckets by `${cleanId}:${actorId}` (colliding `a` + `b:c` with `a:b` + `c`), and `unregister('a')` deleted buckets for `'a:b'` via `key.startsWith('a:')`.
6. **Async input validation concurrency-quota race:** `invoke()` checked `totalActive` and `record.active` only *before* `await adaptSchema(def.inputSchema).safeParseAsync()`, allowing concurrent invocations with async schemas to exceed `maxConcurrent` / `maxConcurrentTotal`.

## Decision

- Clone audit records (`cloneAuditRecord(entry)`) before invoking `onEvent` listeners, and zero encoded HMAC key bytes inside `finally` in `computeHmacSha256Hex()`.
- In `cacheSecret()`, delete any stale cache entry rather than storing `expiresAt: null` when `ttl <= 0`, while continuing to record values in `knownSecrets` for redaction (overflowing positive TTLs such as `1e308` remain non-expiring).
- Reuse `CONTROL_CHAR_RE` from `./htmlInternals.ts` in `requireSecretKey()`, and guard `invalidate()` with `key !== undefined`.
- Key capability rate-limit buckets by `JSON.stringify([cleanId, actorId ?? 'anonymous'])` and store `cleanId` on each bucket so `unregister()` deletes only exact matches.
- Re-check `totalActive` and `record.active` immediately after async `inputSchema` validation and before attaching the external `AbortSignal` listener or incrementing active counters.

## Verification

- Regression test added in `packages/core/src/core.test.ts` (`ADR-237`).
- Zero new runtime dependencies and zero new module edges (`CONTROL_CHAR_RE` is imported from existing `./htmlInternals.ts`).
