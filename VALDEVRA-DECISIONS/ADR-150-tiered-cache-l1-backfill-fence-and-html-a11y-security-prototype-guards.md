# ADR-150: Tiered Cache L1 Backfill Fencing and HTML/Security/A11y Prototype Guards

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/store.ts`, `src/valdevra/security.ts`, `src/valdevra/seoA11y.ts`, `packages/core/src/core.test.ts` (Phase 145)

## Context
Auditing caching, HTML/URL sanitization, and SEO/accessibility diagnostics identified six concrete edge-case defects:
1. **`store.ts` (`createTieredCache().get`)**: After awaiting `l2.get()`, L1 was backfilled unconditionally even if a concurrent `set()`, `delete()`, `invalidateNamespace()`, or `clear()` occurred while the L2 read was in flight, allowing stale values to repopulate L1.
2. **`security.ts` (`decodeHtmlEntities`)**: `NAMED_URL_ENTITIES[lower]` traversed `Object.prototype`, expanding tokens like `&toString;` or `&constructor;` into native function source strings during HTML/URL sanitization.
3. **`security.ts` (`sanitizeHtmlSubset`)**: `customTagAttrs?.[tagName] ?? DEFAULT_TAG_ATTRS[tagName]` traversed `Object.prototype`, throwing when `allowedTags` contained names colliding with inherited properties such as `constructor` or `toString`.
4. **`seoA11y.ts` (`parseAttributes`, `parseInlineDeclarations`)**: Both stored arbitrary attribute and CSS property keys on plain objects instead of null-prototype maps, and `parseAttributes` let duplicate attributes overwrite the first value contrary to HTML5 parsing rules.
5. **`seoA11y.ts` (`parseCssColor`)**: `NAMED_CSS_COLORS[clean]` traversed `Object.prototype`, treating names such as `toString` as truthy color entries rather than returning `null`.
6. **`seoA11y.ts` (`auditAccessibilityHtml`)**: Hidden `<main>` / `role="main"` elements still suppressed `A11Y_LANDMARK_MAIN`, `disabled` native controls inside `aria-hidden="true"` triggered false `A11Y_ARIA_HIDDEN_FOCUSABLE` errors, and `<img role="none">` was not treated symmetrically with `role="presentation"`.

## Decision
1. Capture a `fence.snap(flightKey, namespace)` epoch before `await l2.get()` in `createTieredCache().get()` and guard the L1 backfill with `fence.ok(...)`.
2. Guard `NAMED_URL_ENTITIES`, `customTagAttrs`, `DEFAULT_TAG_ATTRS`, and `NAMED_CSS_COLORS` lookups with a shared local `hasOwn` (`Object.prototype.hasOwnProperty`) helper.
3. Back `parseAttributes()` and `parseInlineDeclarations()` with `Object.create(null)` and preserve the first occurrence of duplicate HTML attributes.
4. Require visible `<main>` landmarks for `hasMainLandmark`, exclude `disabled` native form/button controls from `isNativelyFocusable`, and treat `role="none"` identically to `role="presentation"` on `<img>`.
5. Reuse module-local `hasOwn` helpers across `store.ts`, `security.ts`, and `seoA11y.ts` to keep the `@valdevra/core` browser bundle compact.

## Consequences
- Concurrent invalidations on `createTieredCache` can no longer be undone by in-flight L2 reads.
- HTML/URL sanitization and contrast parsing are immune to inherited `Object.prototype` property collisions.
- Static accessibility audits handle duplicate attributes, hidden `<main>` landmarks, disabled controls inside `aria-hidden="true"`, and decorative `role="none"` images accurately.
- Regression coverage added in `packages/core/src/core.test.ts` (Phase 145).
