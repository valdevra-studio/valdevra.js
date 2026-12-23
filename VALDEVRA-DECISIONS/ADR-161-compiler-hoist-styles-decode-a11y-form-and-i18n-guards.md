# ADR-161: Compiler Hoist Call-Target Guards, Styles Multi-Decode & Prototype Safety, A11y Hidden/Nested Form Tracking & i18n Unsafe Locale Filtering

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: Phase 155

## Context
A targeted audit of the compiler, styling/asset manifest pipeline, i18n runtime, and HTML accessibility scanner (`compiler.ts`, `styles.ts`, `i18n.ts`, `seoA11y.ts`) identified five concrete defects:

1. **Over-broad static `h(...)` hoisting match (`src/valdevra/compiler.ts`)**: `hoistStaticCalls()` matched `/\bh\(/g` unconditionally, allowing it to corrupt member calls (`obj.h('div', null, 'a')`, `obj?.h(...)`), constructor invocations (`new h(...)`), and function declarations (`function h(...)`).
2. **Prototype-chain leak in `defineDesignTokens()` (`src/valdevra/styles.ts`)**: Theme override and `varRef()` lookups read `cssVars[k]` / `cssVars[name]` without `hasOwn.call`, so prototype keys such as `toString` interpolated `function toString() { [native code] }` instead of `--vwf-to-string`.
3. **Single-pass URL decode & protocol-relative `basePath` gap in `buildAssetManifest()` (`src/valdevra/styles.ts`)**: Logical asset paths were decoded only once, letting double-encoded traversal sequences (`icons/%252e%252e/secret.png`) bypass the `..` check. `options.basePath` also did not reject protocol-relative (`//`) prefixes, control characters, or backslashes.
4. **Hidden & nested `<label>` mis-tracking in `auditAccessibilityHtml()` (`src/valdevra/seoA11y.ts`)**: The second-pass `A11Y_FORM_LABEL` check did not skip `hidden` or `aria-hidden="true"` controls and relied on a backward scan that broke when `<label>` elements were nested.
5. **Unfiltered unsafe locale keys in `createI18n()` (`src/valdevra/i18n.ts`)**: `supportedLocales` did not filter `UNSAFE_KEYS` (`__proto__`, `constructor`, `prototype`) before and after `normalizeLocale()`, unlike `initialMessages` and `validateCatalogCompleteness()`.

## Decision
- In `hoistStaticCalls()`, check that the preceding non-whitespace character is not `.` and the preceding identifier token is neither `function` nor `new` before hoisting an `h(...)` call.
- In `defineDesignTokens()`, guard both `cssVars` lookups in theme overrides and `varRef()` with `hasOwn.call(cssVars, ...)`.
- In `buildAssetManifest()`, reject `basePath` values starting with `//` or containing control characters / `\`, and replace the single `decodeURIComponent()` pass with a bounded 8-pass convergence loop checking control characters, `\`, and `..` segments on every pass (rejecting strings that fail to converge after pass 8).
- In `auditAccessibilityHtml()`, track `hidden` on `openTagStack`, record `{ insideAriaHidden, isHidden, wrappedInLabel }` per form control index in `formElementMeta` during pass 1, and consume that exact nesting metadata in pass 2 (skipping hidden/aria-hidden controls).
- In `createI18n()`, filter `UNSAFE_KEYS` out of `supportedLocales` both before and after `normalizeLocale()`.

## Consequences
- Zero new runtime dependencies and no impact on the client entry bundle (`compiler`, `styles`, `i18n`, and `seoA11y` remain split out of the initial entry chunk).
- Static hoisting preserves member calls, optional calls, `new h(...)`, and `function h(...)` declarations while continuing to hoist standalone pure `h(...)` calls.
- Design token CSS emission and `varRef()` are immune to `Object.prototype` key collisions.
- Asset manifest generation blocks double/multi-encoded traversal paths and protocol-relative `basePath` URLs consistently with the rest of the security layer.
- Accessibility form-label auditing eliminates false positives on hidden/aria-hidden controls and nested `<label>` trees.
- `i18n.supportedLocales` cannot be seeded with prototype-polluting locale keys.
