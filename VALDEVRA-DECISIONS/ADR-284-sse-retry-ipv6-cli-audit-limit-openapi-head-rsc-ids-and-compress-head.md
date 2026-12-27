# ADR-284: SSE Safe-Integer Retry Fields, IPv6 CLI Base URLs, Audit Fractional Limits, OpenAPI `HEAD` Client, RSC Safe-Integer Wire IDs & Lowercase `head` Compression

- **Status:** Accepted
- **Date:** 2026-12-27
- **Domains:** `DOM-04` (Streaming & SSE), `DOM-12` (Security & Governance), `DOM-15` (OpenAPI & SDK Codegen), `DOM-20` (RSC Flight Client), `DOM-22` (CLI & Dev Server)
- **Related ADRs:** `ADR-266`, `ADR-282`, `ADR-283`

## Context

A follow-up targeted audit of `src/valdevra/` identified six concrete specification, boundary, and runtime bugs:

1. **SSE `retry:` scientific notation (`src/valdevra/streaming.ts`)**: `formatSseFrame()` and `createSseStream()` allowed any finite non-negative `retry`/`retryMs` value. Values `>= 1e21` serialize as scientific notation (`retry: 1e+21`), which violates the WHATWG EventSource spec (ASCII digits `[0-9]+` only).
2. **Missed IPv6 host bracketing (`src/valdevra/cli.ts`)**: `formatUrlBaseHost(host)` (`ADR-266`) was applied to `new URL(...)` request parsing, but four remaining `http://${host}:` URL construction sites (`preview` dry-run log, `preview --smoke` `baseUrl`, `dev --native-watch` dry-run log, and `createValdevraDevServer()` `baseUrl`) still emitted invalid unbracketed URLs for bare IPv6 hosts such as `::1`.
3. **Audit log fractional positive `limit` bug (`src/valdevra/governance.ts`)**: `createAuditLog().query({ limit: 0.5 })` passed `limit > 0`, floored `0.5` to `0`, and invoked `matched.slice(-0)` — which in JavaScript returns **every** audit event instead of `[]`.
4. **Generated OpenAPI TS client `HEAD` response parsing (`src/valdevra/openapi.ts`)**: `generateTypeScriptClient()` treated only `204`/`205` endpoints as no-content, causing generated `HEAD` methods to call `res.json()` on bodiless responses and throw `SyntaxError` when `content-type: application/json` is returned.
5. **RSC Flight wire ID precision aliasing (`src/valdevra/rscClient.tsx`)**: `reconstructFlightNode()` parsed `$<symId>` and `$@<chunkId>` tokens via `Number.parseInt(..., 10)` without checking `Number.isSafeInteger()`, allowing oversized digit strings to silently collide via IEEE-754 rounding.
6. **Lowercase `head` compression bypass (`src/valdevra/middleware.ts`)**: `compress()` checked `ctx.req.method === 'HEAD'` without uppercasing, missing lowercase `'head'` requests.

## Decision

1. **`src/valdevra/streaming.ts`**: Emit `retry:` in `formatSseFrame()` and set `retryMs` in `createSseStream()` only when `Number.isSafeInteger(Math.floor(value))`.
2. **`src/valdevra/cli.ts`**: Reuse `formatUrlBaseHost(host)` across all four remaining `http://${host}:` sites (`preview` dry-run/smoke, `dev --native-watch` dry-run, and `createValdevraDevServer()`).
3. **`src/valdevra/governance.ts`**: Compute `const lim = Math.floor(filter.limit)` and return `[]` when `lim <= 0` in `createAuditLog().query()`.
4. **`src/valdevra/openapi.ts`**: Include `String(ep.method).toUpperCase() === 'HEAD'` in `isNoContent` so generated `HEAD` client methods return `Promise<void>` cleanly without calling `res.json()`/`res.text()` (and pass strict TypeScript `noOverlap` checks).
5. **`src/valdevra/rscClient.tsx`**: Guard both `symId` and `childChunkId` with `Number.isSafeInteger(...)` in `reconstructFlightNode()`.
6. **`src/valdevra/middleware.ts`**: Compare `ctx.req.method.toUpperCase() === 'HEAD'` in `compress()`.

## Verification

- Added regression tests in `packages/server/src/server.test.ts` (`150/150` pass) and `packages/cli/src/cli.test.ts` (using `import.meta.url`-relative lookup so the test works from both root and workspace CWDs).
- Verified `npm run test:compatibility` (`53/53` pass, strict typechecks, declarations, and `@valdevra/core` browser ESM gzip budget).
- Verified full workspace (`460` tests), root (`71`), docs (`345` MD files, `213` links, `0` broken, `8/8`), workflow (`9/9`), production build, HTTP smoke, `compile_applet`, and `lint_applet`; synced snapshot/docs to `snap-0002-adr-284` (`275` ADRs).
