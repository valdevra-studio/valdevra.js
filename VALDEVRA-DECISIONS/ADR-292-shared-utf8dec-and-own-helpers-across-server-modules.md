# ADR-292: Shared `utf8Dec` and `own` Helpers Across Server, Testing, Audit & Interop Modules

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related ADRs:** ADR-289, ADR-290, ADR-291

## Context

Following ADR-290 (shared `utf8` across 8 server modules) and ADR-291 (shared `utf8`, `utf8Dec`, and `own` across `src/valdevra/ai/`), the remaining non-AI server, testing, benchmark, audit, and view-interop modules still contained:

- **11** non-streaming `new TextDecoder()` allocations (`auth.ts` ×2, `cloudArtifacts.ts` ×2, `realtime.ts` ×3, `artifacts.ts`, `rsc.ts`, `graphql.ts`, `testHttp.ts`).
- **14** raw `Object.prototype.hasOwnProperty.call(...)` calls (`testHttp.ts` ×2, `tenancy.ts`, `openapi.ts`, `audit.ts`, `benchmarks.ts`, `testing.ts` ×7, `viewInterop.ts`).

Streaming decoders that call `.decode(chunk, { stream: true })` (in `data.ts`, `streaming.ts`, `audit.ts`, `cli.ts`, `rsc.ts`, `ai/models/sse.ts`) and the non-default `{ fatal: false }` decoder in `integrations.ts` intentionally remain per-stream instances to preserve multi-byte UTF-8 carryover isolation across concurrent streams.

## Decision

1. Reuse `runtimeInternals.ts:utf8Dec` across `src/valdevra/{auth,cloudArtifacts,realtime,artifacts,rsc,graphql,testHttp}.ts`.
2. Reuse `runtimeInternals.ts:own` (`own.call(...)`) across `src/valdevra/{testHttp,tenancy,openapi,audit,benchmarks,testing,viewInterop}.ts`.
3. Add a regression test in `packages/server/src/server.test.ts` enforcing these source invariants and exercising UTF-8 decoding, cookie own-property lookup, and null-prototype `deepEqual()`.

## Consequences

- Eliminates 11 non-streaming `TextDecoder` allocations and 14 verbose `hasOwnProperty` calls across 13 modules with zero public API changes.
- Workspace test count increases from `478` to **`479`** (`451 + 23 + 5`), ADR count from `282` to **`283`**, and verified Markdown docs from `352` to **`353`**.
