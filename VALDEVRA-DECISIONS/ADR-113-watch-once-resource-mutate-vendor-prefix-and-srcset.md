# ADR-113: `watch({ immediate, once })` TDZ Fix, `createAsyncResource.mutate()` Cancellation, Vendor Prefix Double-Prefix Guard & Asset/SrcSet Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Context**: An audit of `src/valdevra/signals.ts` and `src/valdevra/styles.ts` identified five correctness and security edge cases affecting reactive rendering and stylesheet/asset output:
  1. `watch(source, cb, { immediate: true, once: true })` triggered a synchronous `disposeAll()` inside `effect()`'s initial execution before `const stop = effect(...)` was initialized, throwing `ReferenceError: Cannot access 'stop' before initialization`.
  2. `createAsyncResource().mutate()` did not guard against `disposed`, increment `requestSeq`, abort the in-flight `AbortController`, or clear `loading`, allowing an earlier in-flight request to overwrite the mutated value when it resolved.
  3. `applyLightweightVendorPrefixes()` matched `\buser-select`, `\bbackdrop-filter`, and `\bappearance`, which also matched after the hyphen inside already-prefixed declarations like `-webkit-user-select:`, producing invalid `-webkit--webkit-user-select:`.
  4. `buildAssetManifest()` did not reject `__proto__`, `constructor`, or `prototype` as logical asset keys, and `resolveAssetUrl()` did not guard lookups with `Object.prototype.hasOwnProperty.call()`.
  5. `buildResponsiveSrcSet()` computed `lastIndexOf('.')` across the full URL string, splitting directory dots (e.g., `/v1.2/hero`) and embedding query/hash suffixes inside the file extension.

## Decision

1. Declare `let stop: (() => void) | undefined;` before `disposeAll()` in `watch()`, invoke `stop?.()` safely, and call `if (stopped) stop();` immediately after `stop = effect(...)` returns.
2. In `createAsyncResource().mutate()`, guard `if (disposed) return;`, bump `requestSeq += 1`, call `abortCurrent()`, and set `loading.set(false)` inside the batch.
3. Replace `\b` with `(?<![a-zA-Z-])` in `applyLightweightVendorPrefixes()` so already-prefixed or hyphen-prefixed properties are left untouched.
4. Reject `__proto__`, `constructor`, and `prototype` in `buildAssetManifest()` and guard `resolveAssetUrl()` with `Object.prototype.hasOwnProperty.call(manifest.entries, clean)`.
5. Split query/hash suffixes before checking `dotIdx > slashIdx + 1` in `buildResponsiveSrcSet()`, re-appending the suffix after the width-suffixed filename and extension.

## Consequences

- `watch()` supports `{ immediate: true, once: true }` without throwing or leaking its internal effect.
- Optimistic or manual updates via `createAsyncResource().mutate()` are no longer clobbered by stale in-flight fetches.
- Already-prefixed CSS declarations survive `processCss({ vendorPrefix: true })` intact.
- Asset manifest building and resolution reject unsafe prototype keys cleanly.
- Responsive `srcset` generation handles versioned query strings, hashes, and dotted directory paths accurately.
- Covered by `Phase 110` in `packages/core/src/core.test.ts`.
