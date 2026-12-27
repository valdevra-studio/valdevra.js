# ADR-285: AI `slice(-0)` Fractional Bounds, Shared RSC Safe Flight ID Helper, Case-Insensitive `responseCache`/`cors` & Dev Server `HEAD` 404

- **Status:** Accepted
- **Date:** 2026-12-27
- **Domains:** `DOM-03` (Edge HTTP & Caching), `DOM-08` (Middleware & CORS), `DOM-20` (RSC Flight Client), `DOM-22` (CLI & Dev Server), `DOM-30` (AI Agents & Memory)
- **Related ADRs:** `ADR-284`

## Context

Following `ADR-284`, a targeted sweep for `.slice(-...)` bugs, remaining Flight wire `parseInt` sites, and case-sensitive HTTP method checks found six concrete gaps:

1. **AI Memory `maxTurns` fractional/non-finite bounds (`src/valdevra/ai/memory/memoryService.ts`)**: `addSession()` evaluated `candidates.slice(-opts.maxTurns)` without `Number.isFinite()` or `Math.floor()`. A fractional value like `0.5` turned into `candidates.slice(-0)` (returning all turns instead of `[]`), while `Infinity` silently dropped all turns.
2. **AI Session `maxEvents` fractional `slice(-0)` bug (`src/valdevra/ai/agents/session.ts`)**: `materialize()` floored `maxEvents: 0.5` to `0`, passed `record.events.length > 0`, and called `record.events.slice(-0)` — returning **every** event instead of `[]`.
3. **Remaining RSC Flight wire ID parsing (`src/valdevra/rscClient.tsx`)**: `$@<chunkId>` (`targetChunk`) and `$L<modId>` (`modInfo`) still called `Number.parseInt(..., 10)` directly without `Number.isSafeInteger()`, and the check was duplicated across five sites.
4. **Lowercase `head`/`get` cache key mismatch (`src/valdevra/edgeHttp.ts`)**: `responseCache()`'s `defaultKeyFn()` checked `req.method === 'HEAD'` without uppercasing, causing lowercase `'get'` and `'head'` requests to miss shared `GET:` entries.
5. **Lowercase `options` CORS preflight bypass (`src/valdevra/middleware.ts`)**: `cors()` compared `ctx.req.method === 'OPTIONS'` without uppercasing, passing lowercase `'options'` requests through to `next()` instead of returning `204`.
6. **Dev server `HEAD` 404 body leak (`src/valdevra/cli.ts`)**: `createValdevraDevServer()` omitted response bodies on `HEAD` for `400`, HTML, and asset responses, but sent a JSON body on `404`.

## Decision

1. **`src/valdevra/ai/memory/memoryService.ts`**: Normalize `opts.maxTurns` with `Number.isFinite()` + `Math.floor()`, returning `[]` when a positive fractional value floors to `0` and treating non-finite bounds as unbounded.
2. **`src/valdevra/ai/agents/session.ts`**: Return `[]` when `boundedMaxEvents` floors to `0` instead of calling `record.events.slice(-0)`.
3. **`src/valdevra/rscClient.tsx`**: Extract `parseSafeFlightId(raw)` (enforcing `NON_NEGATIVE_INT_RE` + `Number.isSafeInteger(n) && n >= 0`) and reuse it across all `5` Flight wire ID parse sites (`chunkId`, `targetChunk`, `symId`, `childChunkId`, `modId`).
4. **`src/valdevra/edgeHttp.ts`**: Uppercase `req.method` before mapping `HEAD` to `GET` in `responseCache()` `defaultKeyFn()`.
5. **`src/valdevra/middleware.ts`**: Compare `ctx.req.method.toUpperCase() === 'OPTIONS'` in `cors()`.
6. **`src/valdevra/cli.ts`**: Pass `undefined` to `res.end()` on `HEAD` `404` responses in `createValdevraDevServer()`.

## Verification

- Added regression tests in `packages/server/src/server.test.ts`, `packages/ai-agents/src/ai-agents.test.ts`, and `packages/ai-memory/src/ai-memory.test.ts`.
- Verified `npm run test:compatibility` (`53/53` pass, strict typechecks, declarations, and `@valdevra/core` browser ESM gzip budget).
- Verified full workspace (`463` tests: `435 + 23 + 5`), root (`71`), docs (`346` MD files, `213` links, `0` broken, `8/8`), workflow (`9/9`), production build, HTTP smoke, `compile_applet`, and `lint_applet`; synced snapshot/docs to `snap-0002-adr-285` (`276` ADRs).
