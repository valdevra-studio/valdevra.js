# ADR-114: DI Async Registration Race Guard, i18n Unsafe Locale Filtering, Robots Control-Char Stripping & A11y Nesting Fixes

- **Status**: Accepted (`VERIFIED`)
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/di.ts`, `src/valdevra/i18n.ts`, `src/valdevra/seoA11y.ts`, `packages/core/src/core.test.ts` (`Phase 111`)

## Context

Targeted auditing of Valdevra's dependency injection, internationalization, and SEO/accessibility utilities uncovered four subtle correctness and hardening defects:

1. **DI async singleton race on `register()` / `unregister()` (`src/valdevra/di.ts`)**: `resolveOwnedAsync()` previously only checked `disposeEpoch` before caching resolved singletons and unconditionally deleted `singletonPromises` / `multiSingletonPromises` / `scopedAsyncInFlight` entries on settle or error. If a token was unregistered or replaced while an async factory was in flight, the stale resolution could overwrite the replacement's singleton cache or delete the replacement's active in-flight promise.
2. **i18n unsafe locale keys (`src/valdevra/i18n.ts`)**: `preloadLocales()` returned unsafe keys (such as `__proto__` or `constructor`) even though `loadLocale()` skipped them, and `validateCatalogCompleteness()` read `catalogs[defaultLocale]` / `catalogs[loc]` without `hasOwnProperty` or unsafe-key filtering.
3. **Robots.txt control-character stripping (`src/valdevra/seoA11y.ts`)**: `generateRobotsTxt()` stripped only `[\r\n]`, leaving NUL bytes and other ASCII control characters (`\u0000-\u001f`, `\u007f`) intact in `User-agent`, `Allow`, `Disallow`, and `Host` directives.
4. **Accessibility nesting edge cases (`src/valdevra/seoA11y.ts`)**: The `<fieldset>` `<legend>` check stopped at the first closing `</fieldset>` without tracking nesting depth (allowing an inner fieldset's legend to mask an outer fieldset lacking one), and the `<label>` wrapper scan matched self-closing `<label />` tags as open ancestors for following inputs.

## Decision

1. In `src/valdevra/di.ts` (`resolveOwnedAsync`), check descriptor registration identity (`multiRegistry.get(token.id)?.includes(descriptor)` or `registry.get(token.id) === descriptor`) before caching resolved singletons, and delete in-flight promise map entries only when the stored entry matches `execPromise`.
2. In `src/valdevra/i18n.ts`, filter empty and `UNSAFE_KEYS` locale entries (raw and normalized) in `preloadLocales()`, and guard `validateCatalogCompleteness()` reads with `Object.prototype.hasOwnProperty.call(...)` and unsafe-key filtering.
3. In `src/valdevra/seoA11y.ts`, add `CONTROL_CHAR_GLOBAL_RE = /[\u0000-\u001f\u007f]/g` for `generateRobotsTxt()` directive sanitization, track `depth` for nested `<fieldset>` `<legend>` scanning, and ignore `elements[k].selfClosing` in the `<label>` ancestor scan.

## Consequences

- Concurrent `resolveAsync()` calls remain safe across runtime registration replacement and unregistration without stale cache poisoning or lost in-flight promises.
- `preloadLocales()` and `validateCatalogCompleteness()` stay immune to prototype-related locale keys and only report valid preloaded locales.
- Generated `robots.txt` output excludes all ASCII control characters, and `auditAccessibilityHtml()` accurately catches outer `<fieldset>` elements without legends and inputs following self-closing `<label />` tags.
- Regression coverage is added in `packages/core/src/core.test.ts` (`Phase 111`).
