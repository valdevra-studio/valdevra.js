# ADR-412: Cache Key Type Isolation, Streaming Boundary Guards & Deferred Critical Error Framing

- **Status:** Accepted
- **Date:** 2026-12-30
- **Release:** `1.1.2` (prepared source release)

## Context
During a full verification, headless Chromium UI inspection, and deep boundary audit under **Master Engineering Directive V8.0** (`Node.js v22.24.0`, `npm 10.9.9`, `yarn@1.22.22`, `bun@1.4.5`):

1. **Cross-type collisions in `src/valdevra/store.ts` (`canonicalSerializePart()` & `buildCacheKey()`):**
   - `canonicalSerializePart()` serialized `bigint` via fallthrough `String(part)` (`'10'`), colliding directly with `number` (`JSON.stringify(10)` -> `'10'`). Top-level `buildCacheKey([10])` and `buildCacheKey([10n])` also produced identical keys.
   - `RegExp`, `Set`, and `Map` values fell into the plain-object branch (`Object.entries(...) === []`), collapsing distinct values to `'{}'`, and non-object fallbacks used raw `String()` instead of `toSafeString()`.
   - Passing `null` or non-plain `options` to `buildCacheKey()` threw `TypeError` on `options.separator`.
2. **Boundary crashes in `src/valdevra/streaming.ts` (`renderStreamingSsr()` & `createSseStream()`):**
   - `renderStreamingSsr()` crashed with `TypeError` when `shellHtml` was missing/non-string, when `islands` contained malformed entries or non-callable `resolve`, or when `options.signal` was a minimal `{ aborted }` stub lacking `addEventListener`.
   - `createSseStream().toResponse()` mutated/aborted stream state before validating `init.status`, allowing invalid statuses (`NaN`, `Infinity`, `99`, `600`, `200.5`) to leak raw `new Response()` errors unpredictably.
3. **Uncaught critical wire serialization in `src/valdevra/data.ts` (`streamDeferredData()` & `consumeDeferredStream()`):**
   - `streamDeferredData()` invoked `serializeWireData(envelope.critical)` without catching strict serialization errors (e.g., functions, symbols, or depth/node overflows), rejecting `ReadableStream.start()` without closing cleanly or guarding unsettled deferred promises against unhandled rejections.
   - `consumeDeferredStream()` ignored `frame.ok === false` on `critical` frames and resolved `critical` as `undefined` instead of rejecting with `ValdevraDataError('STREAM_PROTOCOL_ERROR', ..., 500)`.

## Decision
1. Update `canonicalSerializePart()` and `buildCacheKey()` in `src/valdevra/store.ts` (reusing `isPlainObject()` and `toSafeString()` from `src/valdevra/runtimeInternals.ts`) to distinctly encode `bigint` (`BigInt(...)`), `symbol`, `RegExp`, `Set`, and `Map` with cycle protection and non-plain option/parts guards while preserving `string`/`number`/`boolean` key compatibility.
2. Harden `renderStreamingSsr()` and `createSseStream()` in `src/valdevra/streaming.ts` (reusing `isPlainObject()` and `toSafeString()`) to guard non-plain options, missing `shellHtml`/`headTags`, dummy `signal` objects, malformed island slots, and invalid HTTP status codes in `toResponse()` before closing or building `Response`.
3. Harden `streamDeferredData()`, `consumeDeferredStream()`, and `createDataLoaderHandler()` in `src/valdevra/data.ts` so critical serialization errors emit typed `{ type: 'critical', ok: false, error }` frames cleanly (with deferred rejection absorption), `consumeDeferredStream()` rejects on `critical` `ok === false`, and signal/options/loader maps handle non-plain boundaries safely.
4. Add focused `ADR-412` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`628 -> 630` workspace tests) and sync analytics snapshot defaults (`ADR-412`, `403` ADRs, `630` workspace tests) and `VALDEVRA-IMPLEMENTATION-STATUS.md`.

## Verification
- Verified with `npm run release:dry-run` (all package builds, `71/71` root tests, `630/630` workspace tests, `53/53` compatibility checks including `@valdevra/core` browser ESM gzip budget `<= 153,600 B`, `pack:check` across npm/Yarn/Bun, `build`, `test:production-server`, `docs:check`, `workflows:check`, and strict CLI `lint` + `audit a11y/seo/security`), `node scripts/publish-packages.mjs --dry-run`, `npm run typecheck:strict`, `compile_applet`, `lint_applet`, and headless Chromium `playwright-cli` live verification across desktop and mobile viewports.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed in container, no Firefox/WebKit browser matrix, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.
