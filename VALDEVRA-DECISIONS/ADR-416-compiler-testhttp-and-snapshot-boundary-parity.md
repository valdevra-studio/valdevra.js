# ADR-416: Compiler Project, `testHttp`, and Snapshot Serialization Boundary Parity

- **Status:** Accepted
- **Date:** 2026-12-31
- **Release:** `1.1.2` (prepared source release)

## Context
A post-`ADR-415` static audit of serialization and input validation boundaries across core compiler, testing, and pipeline test adapters identified three remaining unguarded boundaries:

1. `src/valdevra/compiler.ts` (`compileValdevraProject()` and `createLiveReloadScript()`):
   - `compileValdevraProject()` assumed `options` was a plain object, `options.modules` / `options.plugins` contained valid objects, and `JSON.stringify(options.define)` / `JSON.stringify(options.aliases)` would never throw on circular references or `BigInt` values.
   - `createLiveReloadScript()` passed `options.ssePath` and `options.bannerTitle` directly to `JSON.stringify(...)` inside `serializeInlineScriptJson()`, crashing `escapeJsonForScript()` if non-string values (`Symbol`, throwing `toString`) caused `JSON.stringify` to return `undefined` or throw.
2. `src/valdevra/testHttp.ts` (`buildFetchFromPipeline()` and `createTestHttpClient()`):
   - `buildFetchFromPipeline()` called bare `JSON.stringify(resBody)`, throwing an unhandled `TypeError` on `BigInt`/circular response bodies (or returning `undefined` for functions/`Symbol`s) instead of returning a clean HTTP `500` `{ ok: false, error: 'Response serialization failed' }` with stale content headers stripped.
   - `createTestHttpClient()` called bare `JSON.stringify(safeOptions.json)`, silently dropping bodies on function/`Symbol` values or emitting untagged errors instead of failing cleanly via `stringifyJsonStrict()`.
3. `src/valdevra/testing.ts` (`createSnapshotStore().set()`):
   - Accepted arbitrary non-string `serialized` values into the internal `Map<string, string>`, breaking `exportJson()` and snapshot equality invariants.

## Decision
1. Validate `options`, `options.modules`, and `options.plugins` cleanly in `compileValdevraProject()`, add circular/`BigInt`-safe `fingerprintCompilerRecord()` reusing existing `isPlainObject`, `UNSAFE_KEYS`, `fnv1aHex`, and `toSafeString`, and coerce `createLiveReloadScript()` string inputs via `toSafeString()` while keeping `@valdevra/core` browser ESM size within `153,600 B` gzip.
2. Guard `buildFetchFromPipeline()` response serialization with HTTP `500` fail-closed responses + stale header cleanup (`content-length`, `content-encoding`, `transfer-encoding`, `etag`), and route `createTestHttpClient()` JSON request payloads through `stringifyJsonStrict()`.
3. Enforce string validation in `createSnapshotStore().set()` (`typeof serialized !== 'string'` throws `TypeError`).
4. Add 2 regression tests across `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`639 -> 641` workspace tests) and synchronize analytics snapshot defaults (`ADR-416`, `407` ADRs, `641` workspace tests, `477` verified Markdown docs), `scripts/test-production-server.mjs`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `CHANGELOG.md`, `VALDEVRA-*.md`, and `docs/CAPABILITY_AUDIT.md`.

## Verification
- Verified via `npm run build:packages`, `npm run typecheck:strict`, `npm run check:declarations`, `npm test` (`71/71`), `npm run test:workspaces` (`641/641`), `npm run test:compatibility` (`53/53`), `npm run docs:check` (`477` Markdown docs), `npm run workflows:check` (`13/13`), `npm run pack:check` (`npm`, `bun@1.4.5`, `yarn@1.22.22`), `npm run build && npm run test:production-server`, `node scripts/publish-packages.mjs --dry-run`, strict CLI `audit universal` / `lint` / `audit a11y/seo/security`, `compile_applet`, and `lint_applet`.
