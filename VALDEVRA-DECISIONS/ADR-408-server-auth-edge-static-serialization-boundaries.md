# ADR-408: Server, Auth, Edge & Static Serialization Boundaries and `.env.example` Parity

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During a live V8.0 verification pass against the imported repository workspace (`Node.js v22.24.0`, `npm 10.9.9`, zero `.git` metadata):

1. **Live workspace test failure (`ADR-221`):** `npm run test:workspaces` reported `591/592` passed in the primary batch because `.env.example` was missing the operational empty placeholders `NODE_ENV=` and `PORT=` (retaining `DISABLE_HMR=`, `FLY_REGION=`, `HOST=`, `VALDEVRA_WORKBENCH_CSRF_SECRET=`, and `VALDEVRA_WORKBENCH_WEBHOOK_SECRET=`).
2. **Remaining unguarded `JSON.stringify()` boundaries in server modules:**
   - `src/valdevra/edgeHttp.ts` -> `createSessionManager().issueToken()` called raw `JSON.stringify(envelope)` directly inside `utf8.encode()`, and `computeWeakEtag()` assumed `JSON.stringify(payload ?? null)` always returned a string (crashing with `Cannot read properties of undefined (reading 'length')` on functions, symbols, or `toJSON: () => undefined`).
   - `src/valdevra/auth.ts` -> `readOAuthTextWithLimit()`'s `res.json()` fallback branch called raw `JSON.stringify(await res.json())` without catching serialization errors or validating string output (unlike `ADR-406`'s `readSafeModelJson()`), and `createJwtManager().sign()` called raw `JSON.stringify(payload)` ahead of HMAC signing.
   - `src/valdevra/staticRender.ts` -> `generateStaticRouteRecord()` typed `jsonData` as `string`, but `JSON.stringify(data ?? null)` returns `undefined` when a loader returns a function, symbol, or `{ toJSON: () => undefined }`.

## Decision
1. Restore empty operational `NODE_ENV=` and `PORT=` entries in `.env.example` (zero third-party API keys or secrets).
2. Route `createSessionManager().issueToken()` and `computeWeakEtag()` in `src/valdevra/edgeHttp.ts` through the shared `stringifyJsonStrict()` helper from `src/valdevra/runtimeInternals.ts` so circular, `BigInt`, function, and symbol payloads fail closed with contextual `TypeError` messages instead of crashing with raw internal errors.
3. Route `readOAuthTextWithLimit()`'s `res.json()` fallback in `src/valdevra/auth.ts` through `stringifyJsonStrict()` returning typed `ValdevraOAuthError(errorCode, ..., res.status)`, and route `createJwtManager().sign()` payload serialization through `stringifyJsonStrict()` before key import/signing.
4. Coalesce `JSON.stringify(data ?? null) ?? 'null'` in `src/valdevra/staticRender.ts` so `jsonData` is always a valid JSON string (matching `ssr.ts`).
5. Add an `ADR-408` regression test in `packages/server/src/server.test.ts` (`623 -> 624` workspace tests) and sync analytics snapshot defaults (`ADR-408`, `adrCount: 399`, `workspaceTestsCount: 624`) in `src/valdevra/analytics/snapshots.ts` and `src/valdevra/analytics/analytics.test.ts`. All changes are server/static-only with zero `@valdevra/core` browser ESM gzip impact.

## Verification
- Verified with `npm run test:workspaces` (`624` total across the 3 workspace batches), `npm test` (`71/71`), `npm run test:compatibility` (`53/53`), `npm run docs:check`, `npm run workflows:check` (`13/13`), `npm run valdevra -- lint` (`100/100`), `npm run valdevra -- audit a11y --strict` (`100/100`), `npm run valdevra -- audit seo --strict` (`100/100`), `npm run valdevra -- audit security --strict` (`100/100`), `compile_applet`, and `lint_applet`.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` / `bun` / `yarn` not all guaranteed in container, no live Chromium/Firefox/WebKit browser matrix, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.
