# ADR-203: Numeric `aria-hidden` `tabindex` Auditing, `Accept-Language` Malformed `q=` Rejection, CSS Module Quote-Safe Declarations & Empty Token Slug Guard

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 185

## Context

An audit of rendering-adjacent infrastructure (`src/valdevra/seoA11y.ts`, `src/valdevra/i18n.ts`, and `src/valdevra/styles.ts`) identified four real correctness defects:

1. `auditAccessibilityHtml()` in `src/valdevra/seoA11y.ts` checked `el.attrs.tabindex === '0'` and `el.attrs.tabindex !== '-1'` as raw strings for `A11Y_ARIA_HIDDEN_FOCUSABLE`, missing positive `tabindex` values (e.g., `tabindex="2"`) and whitespace-padded values (e.g., `tabindex=" 0 "` / `tabindex=" -1 "`).
2. `parseAcceptLanguageHeader()` in `src/valdevra/i18n.ts` skipped malformed `q=` parameters (e.g., `fr;q=abc`, `de;q=0.5.5`, `es;q=1.5`) without updating `q`, silently leaving the default weight `q = 1` and promoting invalid entries ahead of valid preferences.
3. `compileCssModule()`'s `extractComposes()` in `src/valdevra/styles.ts` called `body.split(';')`, splitting through semicolons inside quoted CSS string values (e.g., `content: "a;b"; composes: base;`).
4. `defineDesignTokens()` in `src/valdevra/styles.ts` unconditionally emitted `, .theme-${slug}` even when stripping non-`[a-zA-Z0-9_-]` characters produced an empty slug for symbol-only theme names (generating invalid CSS `.theme-`).

## Decision

- **`src/valdevra/seoA11y.ts` (`auditAccessibilityHtml()`)**: Parse `tabindex` numerically (rejecting empty/whitespace strings) so positive and padded non-negative values inside `aria-hidden` emit `A11Y_ARIA_HIDDEN_FOCUSABLE`, while padded negative values are excluded.
- **`src/valdevra/i18n.ts` (`parseAcceptLanguageHeader()`)**: Match any `^q\s*=(.*)$/i` parameter and assign `q = 0` when the value does not strictly match RFC 9110 qvalue bounds (`0`–`1`) or is non-finite.
- **`src/valdevra/styles.ts` (`compileCssModule()` / `extractComposes()`)**: Replace `body.split(';')` with a quote- and backslash-escape-aware declaration splitter reusing `skipCssString()`.
- **`src/valdevra/styles.ts` (`defineDesignTokens()`)**: Emit `, .theme-${themeSlug}` only when `themeSlug` is non-empty; otherwise emit `[data-theme="${safeTheme}"]` alone.

## Consequences

- `auditAccessibilityHtml()` accurately catches positive and whitespace-padded focusable `tabindex` attributes inside `aria-hidden="true"` without false-positiving on padded negative `tabindex`.
- Invalid `Accept-Language` `q=` parameters are discarded cleanly rather than defaulting to `q = 1`.
- CSS Module `composes:` extraction preserves quoted semicolons inside declarations verbatim.
- `defineDesignTokens()` produces valid CSS selectors even for symbol-only theme keys.
- Verified with Phase 185 regression tests in `packages/core/src/core.test.ts` (`144/144`), `npm run typecheck:strict`, `npm run docs:check`, `compile_applet`, and `lint_applet`.
