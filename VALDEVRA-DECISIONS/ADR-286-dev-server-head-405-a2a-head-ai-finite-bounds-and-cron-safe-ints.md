# ADR-286: Dev Server `GET`/`HEAD` Parity, A2A Well-Known `HEAD`, AI Non-Finite Bounds, and Cron Safe-Integer Guards

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/{cli,jobs,ai/models,ai/memory/memoryService,ai/agents/llmAgent,ai/protocols/a2a}.ts`, `packages/{cli,server,ai-protocols,ai-memory,ai-agents,ai-models}/src/*.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/{snapshots,analytics.test}.ts`, status & analytics docs

## Context

A V5.0 FINAL repository audit against the `ADR-285` baseline uncovered six concrete HTTP/RFC and numeric-boundary defects:

1. **Dev server method gating order (`src/valdevra/cli.ts`)**: `createValdevraDevServer()` computed `method = (req.method ?? 'GET').toUpperCase()` and enforced `405` `Allow: GET, HEAD` only *after* handling `ssePath` and `/__valdevra/status`, allowing `POST` to return `200` on both endpoints and causing `HEAD` to write bodies or register hanging SSE clients. Five response branches also checked raw `req.method === 'HEAD'` instead of `method === 'HEAD'`.
2. **A2A well-known card `HEAD` gap (`src/valdevra/ai/protocols/a2a.ts`)**: `/.well-known/agent.json` and `/.well-known/agent-card.json` accepted only `GET`, returning `404` on RFC 9110 `HEAD` requests.
3. **Non-finite/fractional `search()` bounds (`src/valdevra/ai/memory/memoryService.ts`)**: `Math.max(1, opts.limit ?? 5)` produced `NaN` (`slice(0, NaN)` → `[]`) or `Infinity`, and `minScore` accepted `NaN`.
4. **Non-finite `maxSteps` (`src/valdevra/ai/agents/llmAgent.ts`)**: `Math.max(1, this.options.maxSteps ?? ctx.budget.maxSteps)` propagated `NaN`, silently skipping the agent loop (0 steps).
5. **Non-finite/fractional `streamChunkSize` (`src/valdevra/ai/models.ts`)**: `createMockModel().generateStream()` allowed `NaN` to terminate streaming after one broken chunk.
6. **Cron bound safe-integer gap (`src/valdevra/jobs.ts`)**: `matchCronField()` enforced `Number.isSafeInteger()` on steps (`ADR-283`) but not on range `lo`/`hi` or `exact` values.

## Decision

1. Hoist `const method = (req.method ?? 'GET').toUpperCase()` and the `405` `Allow: GET, HEAD` guard above `ssePath` and `/__valdevra/status` in `createValdevraDevServer()`; return empty `200` bodies on `HEAD` (without registering SSE listeners) and reuse `method === 'HEAD'` everywhere.
2. Allow `HEAD` alongside `GET` on A2A `/.well-known/agent.json` and `/.well-known/agent-card.json` with `null` body.
3. Guard `memoryService.search()` `limit`/`minScore`, `llmAgent` `maxSteps`, and `createMockModel().generateStream()` `streamChunkSize` with `Number.isFinite()` and `Math.floor()`.
4. Enforce `Number.isSafeInteger()` on `lo`, `hi`, and `exact` in `matchCronField()`.
5. Added 6 regression tests (`cli.test.ts`, `ai-protocols.test.ts`, `ai-memory.test.ts`, `ai-agents.test.ts`, `ai-models.test.ts`, `server.test.ts`).

## Consequences

- Workspace tests advance from `463` to **`469`** (`441` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`).
- Total ADR count advances from `276` to **`277`** (`snap-0002-adr-286`, `347` verified Markdown files).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
