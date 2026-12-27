# ADR-288: `cookieCsrfGuard` Case-Insensitive Safe Methods, Action Manifest `HEAD`, Shared `cryptoInternals`, and Agent `sanitizeFiniteInt` Reuse

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/{cryptoInternals,edgeHttp,auth,storage,data,ai/agents/session,ai/agents/runner}.ts`, `packages/{server,core,ai-agents}/src/*.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/{snapshots,analytics.test}.ts`, status & analytics docs

## Context

An audit against the `ADR-287` baseline identified two HTTP/RFC bugs and eleven duplicate internal helper definitions across server and AI-agent modules:

1. **Lowercase safe method false-positive in `cookieCsrfGuard` (`src/valdevra/edgeHttp.ts`)**: `safeMethods.has(ctx.req.method)` did not normalize method casing, causing lowercase `'get'`, `'head'`, or `'options'` requests to fail CSRF validation with `403`.
2. **Action manifest `HEAD` gap (`src/valdevra/data.ts`)**: `createActionHandler()` served `GET` on `basePath` but returned `405` on `HEAD` and omitted `HEAD` from its `Allow` header.
3. **Duplicate base64url / constant-time equality helpers (`src/valdevra/{edgeHttp,auth,storage}.ts`)**: Three separate copies each of `toBase64Url`, `fromBase64Url`, and `timingSafeEqualBytes`/`constantTimeEquals` lived in server modules.
4. **Duplicate `sanitizeFiniteInt` helpers (`src/valdevra/ai/agents/{session,runner}.ts`)**: Both files duplicated `sanitizeFiniteInt` already exported by `src/valdevra/runtimeInternals.ts`.

## Decision

1. Normalize `ctx.req.method.toUpperCase()` in `cookieCsrfGuard()` before checking `safeMethods`.
2. Serve RFC 9110 `HEAD` (`200`, empty body, `content-type: application/json; charset=utf-8`, `cache-control: no-store`) on `createActionHandler()`'s manifest endpoint and include `HEAD` in its `405` `Allow` header.
3. Extract shared `toBase64Url`, `fromBase64Url`, and `timingSafeEqualBytes` into internal `src/valdevra/cryptoInternals.ts` (not re-exported by any public package barrel or `@valdevra/core`) and reuse them in `edgeHttp.ts`, `auth.ts`, and `storage.ts`.
4. Replace both local `sanitizeFiniteInt` definitions in `ai/agents/session.ts` and `ai/agents/runner.ts` with imports from `src/valdevra/runtimeInternals.ts`.
5. Added 3 regression tests (`packages/server/src/server.test.ts`, `packages/core/src/core.test.ts`, and `packages/ai-agents/src/ai-agents.test.ts`).

## Consequences

- Workspace tests advance from `471` to **`474`** (`446` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`).
- Total ADR count advances from `278` to **`279`** (`snap-0002-adr-288`, `349` verified Markdown files).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
