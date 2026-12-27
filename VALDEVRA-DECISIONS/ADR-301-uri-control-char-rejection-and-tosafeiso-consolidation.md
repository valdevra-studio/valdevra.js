# ADR-301: Decoded URI Control-Character Rejection & Shared `toSafeIso` Date-Bounds Consolidation

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `SECURE`, `STABILITY`, `LIGHTWEIGHT`, `PERFORMANCE`

## Context

Under **Master Engineering Directive V8.0**, following the `setOwn` and `WeakSet` cycle-guard sweep (`ADR-296`–`ADR-300`), an audit of `decodeURIComponent()`, `new Date(...).toISOString()`, and duplicated `8_640_000_000_000_000` bounds outside `@valdevra/core` (zero impact on the `153,600 B` browser ESM gzip budget) surfaced two real defect classes and duplicated helpers:

1. **Decoded ASCII control characters (`\x00-\x1f\x7f`) accepted in URI parameters & queries:**
   - `src/valdevra/edgeHttp.ts` (`matchPathPattern`): decoded `*rest` and `:param` segments via `decodeURIComponent()` without checking `CONTROL_CHAR_RE`.
   - `src/valdevra/staticRender.ts` (`normalizeRoutePath`, `matchStaticRoutePattern`): decoded query keys/values (and raw fallback strings on malformed `%` encoding) plus `*wildcard`, `:opt?`, and `:param` segments without checking `CONTROL_CHAR_RE`.
2. **Out-of-range finite timestamps & duplicated `8_640_000_000_000_000` ISO guards:**
   - `src/valdevra/auth.ts` (`normalizeFiniteNowMs`, `create`, `rotate`, `createAuthorizeUrl`): accepted finite `nowMs` beyond `±8_640_000_000_000_000` (which throws `RangeError: Invalid time value` on `new Date(nowMs).toISOString()`), and duplicated `8_640_000_000_000_000` literals inline across JWT revocation, API keys, one-time tokens, sessions, and OAuth authorize flows.
   - `src/valdevra/staticRender.ts` (`manifest.generatedAt`, `getCachedSnapshot`), `src/valdevra/artifacts.ts` (`save`), and `src/valdevra/ai/hitl.ts` (`request`) duplicated manual ISO-bounds checks instead of reusing the shared `toSafeIso()` helper from `src/valdevra/runtimeInternals.ts`.

## Decision

1. **`src/valdevra/edgeHttp.ts` (`matchPathPattern`):** Reject any decoded wildcard or named route segment matching `CONTROL_CHAR_RE` (returning `null`).
2. **`src/valdevra/staticRender.ts`:**
   - Reject decoded `*wildcard`, `:opt?`, and `:param` segments matching `CONTROL_CHAR_RE` (returning `null`).
   - Skip query entries whose decoded (or raw fallback) key or value matches `CONTROL_CHAR_RE`.
   - Reuse `toSafeIso()` from `./runtimeInternals.ts` for `manifest.generatedAt` and `getCachedSnapshot()`.
3. **`src/valdevra/auth.ts`:**
   - Import `toSafeIso()` from `./runtimeInternals.ts` and centralize `const MAX_AUTH_DATE_MS = 8_640_000_000_000_000`.
   - Guard `normalizeFiniteNowMs()` with `Math.abs(ms) <= MAX_AUTH_DATE_MS`.
   - Clamp `revokedJti`, session `create`/`rotate`, one-time token, and OAuth `authorize` expiry timestamps to `MAX_AUTH_DATE_MS`, and validate `createApiKeyStore().issue()` expiration via `toSafeIso()`.
4. **`src/valdevra/artifacts.ts` & `src/valdevra/ai/hitl.ts`:** Reuse `toSafeIso()` for artifact TTL validation and HITL approval ticket expiration (removing `MAX_HITL_DATE_MS`).

## Verification

- Added regression tests in `packages/server/src/server.test.ts` (`edgeHttp` `createFetchHandler` control-char rejection, `staticRender` `createIsrEngine` param rejection and query filtering, `auth` `createServerSessionStore` out-of-range finite `nowMs` clamping, `createApiKeyStore` overflow rejection, `artifacts` `INVALID_TTL` via `toSafeIso`) and `packages/ai-agents/src/ai-agents.test.ts` (`hitl.ts` `toSafeIso` reuse and extreme finite `ttlMs` clamping).
- Workspace suite reaches **`493`** tests (`463` core/server/packages + `25` react + `5` unified `@valdevra/valdevra`), **`292`** ADRs, and **`362`** Markdown docs.
