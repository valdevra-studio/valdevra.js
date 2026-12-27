# ADR-310: Chunked Redis `mget` & A2A Stream Part Array Guards

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

A follow-up audit of variadic client calls and remote protocol stream handlers identified two concrete runtime gaps (zero `@valdevra/core` browser bundle impact):

1. **`src/valdevra/adapters.ts:639` (`adaptRedisLikeCache.mget()`):** Spread `await client.mget(...qualified)` without chunking, even though `delByPrefix()` directly above chunks `client.del(...)` at `chunkSize = 500`. Large key arrays could throw `RangeError: Maximum call stack size exceeded`.
2. **`src/valdevra/ai/protocols/a2a.ts` (`RemoteA2aAgent` & `handleA2aStreamFinalStatus`):** Dereferenced `ev.artifact.parts.filter(...)`, `ev.status.message?.parts.filter(...)`, and `ev.status.message?.parts.find(...)` / `p.data.approvalRequest` without confirming `Array.isArray(parts)`, `typeof p.text === 'string'`, or non-null object `p.data`. Malformed remote A2A SSE events could crash the stream with a raw `TypeError`.

## Decision

1. Update `adaptRedisLikeCache.mget()` in `src/valdevra/adapters.ts` to chunk `client.mget(...)` at `500` keys (matching `delByPrefix()`) and append results iteratively.
2. Introduce a shared `extractA2aText(parts: unknown, sep = ''): string` helper in `src/valdevra/ai/protocols/a2a.ts` (replacing four duplicated filter/map/join chains) and guard `statusParts` and `p.data` checks in `handleA2aStreamFinalStatus()`.
3. Add two regression tests (bringing `workspaceTestsCount` to `510`, `adrCount` to `301`, and Markdown docs to `371`):
   - `packages/server/src/server.test.ts`: `ADR-310: adaptRedisLikeCache.mget chunks large key arrays at 500 items without RangeError`.
   - `packages/ai-protocols/src/ai-protocols.test.ts`: `ADR-310: A2A stream handler guards malformed artifact/status part arrays via extractA2aText`.
4. Synchronize analytics snapshot metadata (`snap-0002-adr-309` -> `snap-0002-adr-310`) and authoritative status/maturity documentation.

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run workflows:check`, `npm run pack:check`, `npm run build && npm run test:production-server`, strict CLI lint/a11y/SEO/security audits, and `compile_applet` + `lint_applet`).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
