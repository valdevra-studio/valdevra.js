# ADR-083: Security, Governance, Telemetry, Env & RSC Timeout Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/security.ts`, `src/valdevra/governance.ts`, `src/valdevra/telemetry.ts`, `src/valdevra/env.ts`, `src/valdevra/rsc.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts` (Phase 87)

## Context

Continuing the systematic framework and rendering-infrastructure audit beyond `ADR-082` uncovered concrete security, concurrency, numerical-bound, and error-accounting defects:

1. **Security header, path, HTML & CSRF/rate-limiter edge cases (`security.ts`)**:
   - `buildSecurityHeaders()` wrapped `permissionsPolicy` allowlist entries in quotes without rejecting embedded `"` characters.
   - `decodePathFully()` stopped after 3 URL-decoding passes without failing when deeper nested encoding remained.
   - `sanitizeHtmlSubset()` checked `target="_blank"` against raw (entity-encoded) attribute values and did not enforce `noopener`/`noreferrer` when a `rel` attribute was already present (or strip `opener`).
   - `createCsrfTokenManager().verifyToken()` accepted non-integer numeric expiry strings (e.g., `1e9`).
   - `createRateLimiter().peek()` did not guard non-finite `nowMs` values.
2. **Governance audit ordering, bounds & abort race (`governance.ts`)**:
   - `createAuditLog().recordAsync()` updated `lastHash` before awaiting HMAC signing and appended afterward, allowing concurrent async records to land out of sequence and break chain verification.
   - `createAuditLog()` allowed `NaN` `maxEvents` (disabling eviction) and `Infinity` `query({ limit })` (returning `[]`).
   - `createSecretManager()` accepted non-finite TTLs, and `redactObject()` used bracket assignment instead of `Object.defineProperty`.
   - `createCapabilityRegistry()` did not clamp `timeoutMs` to the 32-bit timer limit, did not guard non-finite `rateLimit` parameters, and could execute or stall when aborted during `beforeInvoke`.
3. **Telemetry injection, rounding drift & status misattribution (`telemetry.ts`)**:
   - `formatTracestate()` did not reject CR/LF, NUL, `,`, or `=` delimiters in keys/values.
   - `toPrometheusText()` computed histogram sums from `avgMs * count` instead of summing raw samples.
   - `tracingMiddleware()` counted uncaught thrown errors as `http.status.2xx` when `ctx.res.status` remained at its default `200`.
4. **Env/logger safety & RSC timeout floor (`env.ts`, `rsc.ts`)**:
   - `defineConfig()` accepted `Infinity` and ports above `65535`.
   - `diffConfig()` and `createLogger()` threw on `BigInt` or circular values.
   - `renderRscFlightStream()` truncated sub-millisecond positive `timeoutMs` values (e.g., `0.5`) to `0`.

## Decisions

1. Reject `"` inside `permissionsPolicy` allowlist entries, require `decodePathFully()` to converge within 8 passes, decode HTML entities before evaluating `target="_blank"` and merge `noopener noreferrer` (stripping `opener`), enforce `/^\d+$/` safe-integer CSRF expiries, and guard `peek()` with finite `nowMs`.
2. Serialize `createAuditLog().recordAsync()` via an internal FIFO promise queue, guard `maxEvents`/`query.limit`/secret TTLs with `Number.isFinite()`, use `Object.defineProperty` in `redactObject()`, clamp capability timeouts to `[1, 2_147_483_647]`, guard non-finite capability rate-limit policies, and check `controller.signal.aborted` after `beforeInvoke` and before listener registration.
3. Filter delimiter/control characters in `formatTracestate()`, sum raw histogram samples directly in `toPrometheusText()`, and record `5xx` when `tracingMiddleware()` catches an error with `ctx.res.status < 400`.
4. Constrain `defineConfig().port` to finite integers in `1..65535`, add a cycle- and `BigInt`-safe serializer for `diffConfig()` and `createLogger()`, and clamp positive RSC stream timeouts to `[1, MAX_RSC_TIMEOUT_MS]`.

## Consequences

- Security sanitization, header builders, CSRF validation, and rate limiting fail closed on malformed or obfuscated inputs.
- Concurrent signed audit writes maintain a strictly ordered, verifiable hash chain.
- Observability exports avoid header injection, floating-point drift, and misreported error status counters.
- Config normalization, logging, and RSC stream timeouts remain resilient under extreme or non-JSON-native inputs.
