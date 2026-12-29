# ADR-407: Core Serialization Boundaries (`integrations`, `adapters`, `router`, `data`)

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
Following ADR-406, a scan of `src/valdevra/` core modules identified four remaining unguarded `JSON.stringify()` boundaries:

1. `src/valdevra/integrations.ts` -> `registry.executeExternalApi()` called raw `JSON.stringify(req.body)` *after* calling `resolveCredential()` and mutating `headers['content-type'] = 'application/json'`. Unserializable bodies wasted credential lookups, and function/symbol bodies produced `init.body = undefined` alongside a dangling JSON content-type header.
2. `src/valdevra/adapters.ts` -> `approxAdapterValueBytes()` assumed `JSON.stringify(value)` always returned a string (falling into the catch fallback `128` for functions/symbols instead of `8`), and `adaptRedisLikeCache().set()` lacked a `try/catch` around `JSON.stringify(value)`.
3. `src/valdevra/router.ts` -> `createRemoteRouteClient().submitAction()` called raw `JSON.stringify(payload ?? {})` inline inside `fetchImpl()`.
4. `src/valdevra/data.ts` -> `respondJson()` lacked a serialization fallback for unserializable action handler outputs (throwing an uncaught exception out of the Fetch handler), and `createActionClient().call()` called raw `JSON.stringify(input ?? {})` without wrapping into `ValdevraDataError`.

## Decision
1. Added shared `stringifyJsonStrict(value, label, makeError?)` and `encodeBytesToBase64Url()` in `src/valdevra/runtimeInternals.ts` to eliminate duplicated serialization wrappers and keep `@valdevra/core` and `valdevra` within their `153,600 B` browser ESM gzip budget.
2. Validate HTTP method and pre-serialize non-string `req.body` ahead of `resolveCredential()` in `src/valdevra/integrations.ts` via `stringifyJsonStrict()`, throwing `ValdevraSecretError('INVALID_BODY', ...)` on failures or non-string results and setting `content-type: application/json` only when a serialized body exists; also reused `sanitizeFiniteInt` for `timeoutMs` and `maxResponseBytes` and collapsed the duplicate `api-key` header branch.
3. Check `typeof serialized === 'string'` in `approxAdapterValueBytes()` and route `adaptRedisLikeCache().set()` through `stringifyJsonStrict()` (`Redis serialize failed for "${key}"`).
4. Pre-serialize `payload ?? {}` before `fetchImpl()` in `createRemoteRouteClient().submitAction()` via `stringifyJsonStrict()` (`Action payload`).
5. Guard `respondJson()` in `src/valdevra/data.ts` with a `try/catch` returning HTTP `500` `{ ok: false, actionId, status: 500, error: 'Action serialize failed', revalidatedTags: [] }`, and route `createActionClient().call()` JSON encoding through `stringifyJsonStrict()` throwing `ValdevraDataError('ACTION_EXECUTION_ERROR', ..., 400)` before calling `fetchFn()`.
6. Consolidated duplicate helpers to keep browser ESM gzip budgets strictly green without raising caps: `validator.ts` (`multipleOf`, `ArraySchema.checkBounds`, `UnionSchema` `errResult`, `TupleSchema.checkLen`), `router.ts` (`splitRoutePattern`, `validateMatchedRouteSchemas`, `resolveRequest` `handleError`), `data.ts` (`readLimitedText.throwTooLarge`, `encodeBytesToBase64Url`), `form.ts` (`fieldArray` `nextKey`/`isValidIdx`/`commitArray`), `security.ts` (`encodeBytesToBase64Url`, `parseIpv4Octets`, `decodePathFully.failNullByte`, `finiteNow`), `seoA11y.ts` (`readJsonLdRawText`), and `compiler.ts` (`createLiveReloadScript` listener/DOM consolidation preserving `refreshStyles`, `href`, and `pagehide` contracts).
7. Synchronized analytics snapshot defaults (`ADR-407`, `adrCount: 398`, `workspaceTestsCount: 623`) in `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, and `scripts/test-production-server.mjs`.

## Verification
- `compile_applet` (`vite build && npm run build:server`) and `lint_applet` (`tsc --noEmit`): **PASSED**
- `npm run test:compatibility` (build:packages, link:workspaces, typecheck:strict, check:declarations, browser ESM budgets, 53 root compatibility tests): **53/53 PASSED** (`@valdevra/core` and `valdevra`: `448,971 B` min / `153,594 B` gz, `6 B` headroom under `153,600 B`)
- `npm run test:workspaces`: **623/623 PASSED** (`592` + `26` + `5`, `0` failed, `0` skipped; `packages/core/src/core.test.ts`: **205/205 PASSED** incl. `ADR-407`)
- `npm test`: **71/71 PASSED** (re-run verified after analytics snapshot sync)
- `npm run pack:check`: **PASSED** (12 tarballs verified with `npm`, `bun@1.4.5`, `yarn@1.22.22`)
- `npm run docs:check`: **PASSED** (`468` Markdown files, `215` local links, `0` broken, `189` shell commands, `26` TS examples, `7` TS/TSX walkthroughs + 12-step CLI tutorial, `8/8` docs tests)
- `npm run valdevra -- audit security --strict`: **PASSED** (`230` file(s), `100/100`, `0` errors, `0` warnings)
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed, no live Chromium/Firefox/WebKit matrix, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.

