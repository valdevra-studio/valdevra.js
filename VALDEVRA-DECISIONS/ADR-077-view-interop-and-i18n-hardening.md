# ADR-077: View Interop & i18n Hardening

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/viewInterop.ts`, `src/valdevra/i18n.ts`, `packages/core/src/core.test.ts`

## Context

An audit of `src/valdevra/viewInterop.ts` and `src/valdevra/i18n.ts` identified redundant custom-element attribute parsing, incomplete error/disposal handling inside `createRenderer()`, control-flow blind spots in `extractStaticAccessibleText()`, query/hash stripping bugs in `stripLocalePrefix()`, narrow control-character validation in `serializeLocaleCookie()`, incorrect `zero` plural coercion for empty/boolean counts, a capped `missingLookupCount` metric, and a missing unsafe-key guard in `loadLocale()`.

## Decision

1. **View interoperability & renderer hardening (`src/valdevra/viewInterop.ts`)**:
   - Avoid calling `options.parseAttribute()` twice on the first `attributeChangedCallback()` in `defineCustomElement()` by passing the explicit value directly into `#getOrCreateSignal()`.
   - Record `'error'` diagnostics when `renderer.renderToString()` or `renderer.renderPage()` throws, matching `mount()` / `hydrate()` / `transaction()`.
   - Execute both override and renderer-level `onMismatch` callbacks in `composeMismatch()` even if the override throws.
   - Make `renderer.dispose()` resilient to throwing `handle.unmount()` calls so every remaining handle is unmounted, `activeHandles` is cleared, and owned schedulers are disposed before rethrowing the first error.
   - Extend `extractStaticAccessibleText()` to traverse `For`, `Portal`, `ErrorBoundary`, and `Suspense` so accessible names inside control-flow boundaries are detected accurately.
2. **Internationalization hardening (`src/valdevra/i18n.ts`)**:
   - Split `?query` / `#hash` before inspecting the locale prefix or trimming trailing slashes in `stripLocalePrefix()`.
   - Reject all ASCII control characters (`\u0000-\u001f`, `\u007f`) and `;` in `serializeLocaleCookie()` paths.
   - Prevent `''`, `null`, `undefined`, and boolean `count` values from coercing to `0` and selecting `leaf.zero` in `selectPluralTemplate()`.
   - Track a monotonic `totalMissingLookups` counter for `missingLookupCount` while keeping `recentMissingLookups` bounded at 50 entries.
   - Reject empty or prototype-polluting locale keys before running loaders in `loadLocale()`.

## Verification

- Added `Phase 81` regression tests in `packages/core/src/core.test.ts`.
- Verified via workspace tests, compatibility & bundle-budget checks, npm pack checks, docs checks, production server smoke test, compilation, and linting.
