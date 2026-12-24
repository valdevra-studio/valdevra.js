# ADR-204: Form Computed Watcher Disposal, Store Storage/TTL Guards, Drift-Free NDJSON Byte Accounting, Wildcard Filtering, ISR Query Isolation & Signal Snapshot Fault Isolation

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 186

## Context

An audit of core runtime modules backing Valdevra.js rendering (`src/valdevra/form.ts`, `src/valdevra/store.ts`, `src/valdevra/data.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/router.ts`, and `src/valdevra/signals.ts`) identified six real defects:

1. `bindControlElement()`, `watch(name/selector)`, and `subscribe()` in `src/valdevra/form.ts` created internal `computed()` nodes and unsubscribed listeners on cleanup without calling `.dispose()`, leaking observer subscriptions and retaining nodes in the global signal registry after unsubscribe or `form.destroy()`.
2. `createStore()` in `src/valdevra/store.ts` accessed `globalThis.localStorage` unconditionally (even without `persistKey`) and without `try/catch`, throwing in sandboxed iframes or restricted runtimes where the `localStorage` getter throws.
3. `createTieredCache()`'s `writeBoth()` in `src/valdevra/store.ts` computed `Math.min(optTtl ?? defaultL1TtlMs, defaultL1TtlMs)`, letting an explicit `{ ttlMs: 0 }` (infinite) bypass a positive `l1TtlMs` cap.
4. `consumeNdjsonStream()` in `src/valdevra/data.ts` subtracted `UTF8_ENCODER.encode(rawSeg).byteLength` per line, drifting below the true remaining byte count whenever `TextDecoder` expanded invalid UTF-8 bytes into 3-byte `U+FFFD` replacement characters and allowing oversized trailing chunks past `maxBufferBytes`.
5. `materializePattern()` in `src/valdevra/staticRender.ts` and `buildHref()` in `src/valdevra/router.ts` split wildcard parameter values without `.filter(Boolean)`, turning `'/'`, `'a/b/'`, and `'guides//intro'` into malformed trailing or duplicate slash URLs.
6. `createIsrEngine().resolve()` in `src/valdevra/staticRender.ts` forwarded triggering request `query` parameters into shared cached `MISS` and `STALE` `regeneratePath()` calls, allowing arbitrary query strings to poison shared cached HTML under `pathname`.
7. Additionally, running `getSignalSnapshots()` in the full core suite exposed that a single throwing or circular undisposed lazy `computed()` node caused the diagnostic snapshot API to throw globally.

## Decision

- **`src/valdevra/form.ts`**: Wrap each internal `computed()` unsubscribe in a `stop` helper that calls both `unsub()` and `comp.dispose()`, and register that wrapper in `watchCleanups` across `bindControlElement()`, `watch()`, and `subscribe()`.
- **`src/valdevra/store.ts` (`createStore()`)**: Only access `globalThis.localStorage` when `options.persistKey` is set and no custom `options.storage` is provided, wrapped in `try/catch`.
- **`src/valdevra/store.ts` (`createTieredCache()`)**: When `defaultL1TtlMs > 0`, cap L1 TTL to `optTtl > 0 ? Math.min(optTtl, defaultL1TtlMs) : defaultL1TtlMs` so `{ ttlMs: 0 }` cannot disable L1 expiration.
- **`src/valdevra/data.ts` (`consumeNdjsonStream()`)**: Recompute `bufBytes = buf ? UTF8_ENCODER.encode(buf).byteLength : 0` once per chunk after draining complete lines.
- **`src/valdevra/staticRender.ts` & `src/valdevra/router.ts`**: Add `.filter(Boolean)` when splitting wildcard segments in `materializePattern()` and `buildHref()`.
- **`src/valdevra/staticRender.ts` (`createIsrEngine()`)**: Pass `{}` (instead of request `query`) into `regeneratePath()` for shared cached `STALE` and `MISS` regenerations; `BYPASS` / `mode: 'ssr'` continues to forward `query`.
- **`src/valdevra/signals.ts`**: Catch errors inside the `computed()` registry entry's diagnostic `getValue()` callback and return `cachedValue` so `getSignalSnapshots()` remains fault-isolated without masking errors on `.get()` / `.peek()`.

## Consequences

- Form watchers and control bindings leave zero leaked computed nodes in the global signal registry once unsubscribed or destroyed.
- `createStore()` initializes safely in restricted storage environments without touching `localStorage` unless persistence is configured.
- `createTieredCache()` strictly enforces positive `l1TtlMs` caps even for uncapped writes.
- NDJSON deferred streaming byte accounting stays exact under invalid UTF-8 inputs and avoids per-line re-encoding overhead.
- Wildcard URL generation and static site path materialization omit empty segments cleanly.
- Shared ISR cache entries are isolated from request query strings, matching `buildStaticSite()`, `revalidatePath()`, and `revalidateTag()`.
- Diagnostic `getSignalSnapshots()` safely reports snapshots even when an undisposed lazy computed node throws on evaluation.
- Verified with Phase 186 / `ADR-204` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`245/245` passing), `npm run typecheck:strict`, `npm run docs:check`, `compile_applet`, and `lint_applet`.
