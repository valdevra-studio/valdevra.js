# ADR-240: JWT & OAuth Response Bounds, Health-Check Control-Char Guard, and Form Draft Cap

**Date:** 2026-12-24  
**Status:** Accepted

## Context

An audit of remaining JSON parsing and identifier checks identified four concrete hardening gaps:

1. `src/valdevra/auth.ts`:
   - `verifyJwtWithJwks()`, `fetchOidcDiscovery()`, `exchangeToken()`, and `fetchUserProfile()` read unbounded HTTP response bodies (`res.json()` / `res.text()`) before parsing, allowing oversized responses to exhaust memory or leak raw `SyntaxError` exceptions, and `verifyJwtWithJwks()` did not sanitize parsed JWKS documents.
   - `createJwtManager.revokeToken()`, `createJwtManager.verify()`, `verifyJwtWithJwks()`, and `verifyAndDecodeIdToken()` decoded and parsed JWT header/payload parts without a decoded byte-length cap, and `revokeToken()` did not run `sanitizeAuthValue()` or reject control characters in raw or claim `jti` values.
2. `src/valdevra/runtime.ts`: `registerHealthCheck()` blocked empty and prototype-key names but did not check `CONTROL_CHAR_RE`.
3. `src/valdevra/form.ts`: `restoreDraft()` passed raw storage strings directly to `JSON.parse()` without a size bound.

## Decision

- In `src/valdevra/auth.ts`:
  - Added `MAX_JWT_PART_BYTES` (`64 KiB`), `MAX_OAUTH_RESPONSE_BYTES` (`1 MiB`), `parseJwtJsonObject()`, and streaming `readOAuthTextWithLimit()` (fast-rejecting oversized `Content-Length`, cancelling the `ReadableStream` immediately if streamed bytes exceed the limit, with safe fallback for non-streaming mock responses).
  - Reused `parseJwtJsonObject()` in `revokeToken()`, `verify()`, `verifyJwtWithJwks()`, and `verifyAndDecodeIdToken()`, and rejected `CONTROL_CHAR_RE` in `revokeToken()` for both claim and raw `jti` inputs.
  - Reused `readOAuthTextWithLimit()` across `verifyJwtWithJwks()` (sanitizing parsed JWKS via `sanitizeAuthValue()` and returning structured failures on malformed/oversized JSON), `fetchOidcDiscovery()`, `exchangeToken()` (preserving legacy form-encoded `URLSearchParams` fallback on non-JSON within bounds), and `fetchUserProfile()`.
- In `src/valdevra/runtime.ts`: Added `CONTROL_CHAR_RE.test(normalized)` in `registerHealthCheck()`.
- In `src/valdevra/form.ts`: Rejected draft storage strings exceeding `1_048_576` characters before `JSON.parse()` in `restoreDraft()`.

## Consequences

- Keeps `src/valdevra/auth.ts` self-contained without adding any new cross-package module edges.
- Closes memory-exhaustion, prototype-pollution, control-character, and raw `SyntaxError` leak paths across JWT/OAuth/OIDC/JWKS flows, health checks, and form draft hydration.
