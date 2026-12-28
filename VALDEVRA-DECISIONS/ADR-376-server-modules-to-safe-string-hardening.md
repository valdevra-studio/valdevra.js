# ADR-376: Server-Side `toSafeString()` Hardening Across Core Backend Modules

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `src/valdevra/{cloudArtifacts,repository,auth,realtime,jobs,artifacts,integrations,edgeHttp,storage}.ts`, `packages/server/src/server.test.ts`, analytics & status documentation

## Context

Following `ADR-374` and `ADR-375` (which introduced and rolled out `toSafeString()` across client/runtime and CLI modules plus `server.ts` request guards), a targeted audit of server-side modules identified remaining raw `String(...)` coercions on untrusted, malformed, or dynamic inputs (headers, keys, identifiers, error codes, JWT/OIDC fields, cron/interval args, WS frames, environment labels, cookie attributes, and disk names). When callers pass `Object.create(null)` or objects whose `toString()` throws, raw `String(...)` raises an unhandled `TypeError` instead of producing the module's structured validation error.

## Decision

Import and apply the shared `toSafeString()` helper from `src/valdevra/runtimeInternals.ts` across all **9 purely server-side modules** (zero impact on the `@valdevra/core` browser ESM bundle, leaving it at `453,186 B` minified / `153,595 B` gzip -9 under the unchanged `153,600 B` ceiling):

1. `src/valdevra/cloudArtifacts.ts`: SigV4/GCS buckets, methods, signed/merged header values, scope segments, and keys.
2. `src/valdevra/repository.ts`: Aggregate/SQL identifier errors, `contains`/`startsWith`/`endsWith`, comparator values, transient DB error `code`/`sqlState`/`message` classification, and missing connection errors.
3. `src/valdevra/auth.ts`: JWT `header.alg`, one-time token `expectedPurpose`, OAuth `rawUrl`, disallowed JWKS `alg`, and OIDC `claims.iss`.
4. `src/valdevra/realtime.ts`: Raw WebSocket frame decoding and unsupported message type errors.
5. `src/valdevra/jobs.ts`: Cron expression and scheduler `intervalMs` validation errors.
6. `src/valdevra/artifacts.ts`: `assertSafeArtifactKey()` error formatting.
7. `src/valdevra/integrations.ts`: Unsupported integration environment errors in `secretRef()` and registry setup.
8. `src/valdevra/edgeHttp.ts`: Cookie `name` and `SameSite` validation errors in `serializeCookie()`.
9. `src/valdevra/storage.ts`: Unregistered disk errors in `setDefault()`.

All `JSON.parse()` call sites inspected in `data.ts`, `view.ts`, `store.ts`, `ai/models/sse.ts`, and `ai/protocols/mcp.ts` were confirmed already validated and required no changes.

## Verification

- Added `ADR-376` regression test in `packages/server/src/server.test.ts` exercising `Object.create(null)` and objects with throwing `toString()` across all 9 hardened server modules.
- Synced analytics snapshot metadata (`snap-0002-adr-376`, `367` ADRs, `437` verified Markdown docs, `599` workspace tests) and `scripts/test-production-server.mjs`.
- Re-ran full root lint, tests, docs, workflows, workspace tests, production build & smoke suite, compatibility checks, pack check, and applet lint/compile checks.
