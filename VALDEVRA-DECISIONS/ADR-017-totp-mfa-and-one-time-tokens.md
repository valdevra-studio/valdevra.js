# ADR-017: Web Crypto TOTP MFA, Single-Use Recovery Codes & Expiring One-Time Token Store

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-012`, `TDR-019`, `src/valdevra/auth.ts`, `packages/server/src/index.ts`, `packages/types/src/index.ts`

## 1. Context

Category 15 Auth & Identity review of `@valdevra/server` (`src/valdevra/auth.ts`) showed that while `valdevra` already provided HS256 JWT issuance/rotation/`jti` revocation, API keys, PBKDF2 password hashing, account lockout, and RBAC policy enforcement, production identity flows lacked two portable, zero-dependency building blocks:

1. **Multi-Factor Authentication (`TOTP` + Recovery Codes)**: Applications needed RFC 6238 TOTP enrollment (`otpauth://totp/...` provisioning URIs), verification across configurable clock-skew windows, replay protection within accepted time steps, and salted single-use backup recovery codes.
2. **One-Time Verification & Password-Reset Tokens**: Applications needed a purpose-bound, TTL-enforced, single-use token lifecycle (`email-verify`, `password-reset`, `mfa-stepup`, magic links) where raw secrets are never persisted at rest and new issuances can supersede stale active tokens for the same subject and purpose.

## 2. Decision

1. **Web Crypto `createTotpManager()` (`src/valdevra/auth.ts`)**:
   - Implement RFC 4648 Base32 secret encoding/decoding and RFC 4226 / RFC 6238 HMAC dynamic truncation (`SHA-1` or `SHA-256`, `6` or `8` digits, configurable `periodSec` and clock-skew `window`) strictly over `globalThis.crypto.subtle` and `globalThis.crypto.getRandomValues` with `0` Node built-in or npm dependencies.
   - Compare candidate digests with constant-time `timingSafeEqualBytes()` and enforce per-subject / per-secret replay prevention (`preventReplay: true`) rejecting code reuse at or before the last accepted counter step.
   - Provide `generateRecoveryCodes()` (`XXXX-XXXX` Base32 groups persisted as salted SHA-256 `${salt}.${digest}` entries) and `verifyRecoveryCode()` (case/whitespace/dash-normalized constant-time scan returning `remainingHashes` with the consumed entry removed).
2. **Digest-Only `createOneTimeTokenStore()` (`src/valdevra/auth.ts`)**:
   - Issue cryptographic `vwt_*` tokens backed exclusively by SHA-256 hashes in memory (`tokenHash` and internal timestamps redacted from returned `OneTimeTokenPublicRecord`).
   - Support non-destructive `verify()` and atomic single-use `consume()` enforcing structured error states (`TOKEN_MALFORMED`, `TOKEN_NOT_FOUND`, `TOKEN_REVOKED`, `TOKEN_ALREADY_USED`, `TOKEN_EXPIRED`, `TOKEN_PURPOSE_MISMATCH`), `singleActivePerSubject` revocation scoped by `purpose`, bounded `maxEntries` eviction, `revokeForSubject()`, and `pruneExpired()`.
3. **Contract Parity (`@valdevra/types` & `@valdevra/server`)**:
   - Export all Phase 22 Auth/MFA and One-Time Token interfaces from `@valdevra/types` and re-export runtime factories from `@valdevra/server`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external runtime dependencies; zero OTP/QR/crypto packages required. |
| **Independent** | Pure Web Crypto implementation runs identically across Node.js `v22+`, Cloudflare Workers, Deno Deploy, and Vercel Edge. |
| **Compatible** | Tested against RFC 6238 Appendix B test vectors (`SHA-1`, 8-digit) and standard authenticator `otpauth://totp/` URIs (`SHA-1` / `SHA-256`). |
| **Professional** | Strongly typed verification discriminated unions (`valid: true | false`) with explicit failure codes and redacted public records. |
| **Performance** | Sub-millisecond Web Crypto HMAC verification, O(1) SHA-256 hash lookup for one-time tokens, and bounded map growth (`maxEntries`). |
| **Secure** | Raw tokens and plaintext recovery codes are never stored after generation; constant-time comparisons, TOTP replay rejection, salted recovery hashes, and purpose binding prevent cross-flow abuse. |
| **Fast** | In-memory verification and replay tracking without synchronous blocking crypto or disk I/O. |
| **Stability** | Verified against RFC 6238 vectors, replay/skew boundaries, recovery single-use exhaustion, token expiration/revocation/purpose checks, and strict `NodeNext` `.d.ts` checks. |
