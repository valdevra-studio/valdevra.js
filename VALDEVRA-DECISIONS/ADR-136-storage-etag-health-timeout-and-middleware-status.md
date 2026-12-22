# ADR-136: Storage Weak `If-None-Match`, Token Type Guard, Health Timeout/Rejection Safety & Pipeline Status Validation

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 134

## Context
Targeted audits of `src/valdevra/storage.ts` and `src/valdevra/middleware.ts` uncovered four concrete correctness and stability defects:
1. **Weak ETag & quoted-comma `If-None-Match` (`storage.ts`)**: `matchesIfNoneMatchHeader()` used naive `trimmed.split(',')` and strict `===` comparison, failing RFC 9110 weak ETag comparison (`W/"..."` vs `"..."`) and splitting inside quoted ETags containing commas.
2. **Non-string signed token throw (`storage.ts`)**: `verifySignedToken()` checked `!token` without verifying `typeof token === 'string'`, causing truthy non-strings to throw `TypeError` on `token.lastIndexOf('.')`.
3. **Storage health timer overflow & late-rejection leak (`storage.ts`)**: `checkStorageHealth()` did not clamp `timeoutMs` to `2_147_483_647 ms` (allowing signed 32-bit timer overflow to `1ms`) and did not attach a `.catch(() => {})` handler to `probePromise`, risking unhandled promise rejections when a slow probe failed after timeout won `Promise.race()`.
4. **Unbounded error `statusCode` (`middleware.ts`)**: `createPipeline()` accepted any thrown error with `typeof err.statusCode === 'number'`, allowing `NaN`, floats, or out-of-range codes like `999` to corrupt `ctx.res.status`.

## Decision
1. Upgraded `matchesIfNoneMatchHeader()` to quote-aware comma splitting and RFC 9110 weak ETag normalization.
2. Added `typeof token !== 'string'` early `null` return in `verifySignedToken()`.
3. Clamped `timeoutMs` in `checkStorageHealth()` to `2_147_483_647 ms` and attached `probePromise.catch(() => {})` before `Promise.race()`.
4. Restricted `createPipeline()` error status propagation to integer values in `[100, 599]`, falling back to `500` otherwise.

## Consequences
- Storage HTTP conditional `304` responses comply with RFC 9110 weak ETag and quoted-comma lists.
- Truthy non-string storage tokens fail closed as `null`.
- Storage health checks avoid 32-bit timer wraparound and unhandled late rejections after timeouts.
- Middleware pipeline responses always emit valid integer HTTP status codes.
