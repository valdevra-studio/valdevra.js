# ADR-226: `TimeAgo` Date Bounds, Untrimmed Token/Header Control-Char Guards & Shared `UNSAFE_KEYS`/`CONTROL_CHAR_RE` Reuse

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{viewProComponents,cloudArtifacts,tenancy,middleware}.ts`, `src/valdevra/ai/protocols/security.ts`, `packages/{core,server,ai-protocols}/src/*.test.ts`

## Context

Following `ADR-225`, an audit of timestamp formatting, token/header trimming, and duplicated security constants surfaced three concrete defects and several redundant guards:

1. **`TimeAgo` out-of-range finite timestamp crash (`viewProComponents.ts`)**: `toIso` checked only `Number.isFinite(ms)` before calling `new Date(ms).toISOString()`, throwing `RangeError: Invalid time value` when given a finite timestamp outside ECMAScript's `±8_640_000_000_000_000` range (such as `1e16`).
2. **Trim-before-control-char bypass in GCS token & protocol header checks (`cloudArtifacts.ts`, `ai/protocols/security.ts`)**:
   - `createGcsArtifactBackend()` called `raw.trim()` before checking for control characters, allowing trailing `\r\n` or leading `\x0b` to be silently stripped from bearer tokens instead of rejected.
   - `sanitizeProtocolHeaders()` called `rawKey.trim()` before testing `key` for control characters, allowing header names like `"x-test\r\n"` or `"\tx-test"` to bypass rejection.
3. **Duplicated `UNSAFE_KEYS` and `CONTROL_CHAR_RE` constants**:
   - `cloudArtifacts.ts` defined `UNSAFE_CLOUD_KEYS` instead of reusing `htmlInternals.ts`'s `UNSAFE_KEYS`.
   - `ai/protocols/security.ts` defined `DANGEROUS_KEYS` and inline `/[\x00-\x1f\x7f]/` regexes instead of reusing `UNSAFE_KEYS` and `CONTROL_CHAR_RE`.
   - `tenancy.ts` repeated inline `__proto__`/`constructor`/`prototype` checks in `scopeWhereByTenant()` despite already importing `UNSAFE_TENANT_KEYS`, and repeated a redundant control-char test on trimmed `cleanKey` in `scopeCacheKeyForTenant()`.
   - `middleware.ts` repeated inline `/[\r\n\x00-\x1f\x7f]/` checks in `assertCleanHttpHeaderValue()` and `cors()` despite already importing from `htmlInternals.ts`.

## Decision

1. Guard `TimeAgo` timestamp formatting with `Number.isFinite(ms) && Math.abs(ms) <= 8_640_000_000_000_000` before calling `new Date(ms).toISOString()`.
2. Check untrimmed inputs with `CONTROL_CHAR_RE.test()` before `.trim()` in both `cloudArtifacts.ts` `resolveToken()` and `ai/protocols/security.ts` `sanitizeProtocolHeaders()`.
3. Reuse `UNSAFE_KEYS` and `CONTROL_CHAR_RE` from `src/valdevra/htmlInternals.ts` across `cloudArtifacts.ts`, `ai/protocols/security.ts`, `tenancy.ts`, and `middleware.ts`.

## Consequences

- `TimeAgo` degrades gracefully (omitting `datetime`/`title`) instead of throwing on out-of-range finite timestamps.
- Leading/trailing control characters in GCS bearer tokens and AI protocol header names now fail fast instead of being silently stripped.
- Eliminated duplicate unsafe-key sets and control-character regexes across four subsystems with zero new runtime dependencies.
