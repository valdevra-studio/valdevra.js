# ADR-149: Reactive Set-Trap Untracking, Styles Minifier/Scoping/Manifest Edge Cases, and i18n Case-Insensitive Plain Headers

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/signals.ts`, `src/valdevra/styles.ts`, `src/valdevra/i18n.ts`, `packages/core/src/core.test.ts` (Phase 144)

## Context
Auditing the reactive state, styling/asset pipeline, and locale detection subsystems uncovered six concrete edge-case defects:
1. **`signals.ts` (`createReactiveObjectInternal` `set` trap)**: Reading `prevVal` via `Reflect.get(obj, prop, receiver)` invoked the proxy `get` trap, registering a reactive read dependency during write-only mutations inside `effect()`/`computed()`.
2. **`styles.ts` (`minifyCss`)**: Regex-based whitespace stripping corrupted quoted string literals (e.g., `content: "a /* keep */ : b"`) and collapsed descendant combinator whitespace before `:` (turning `.card :hover` into `.card:hover`).
3. **`styles.ts` (`rewriteKeyframeReferences`)**: The unanchored `animation(?:-name)?\s*:` pattern rewrote CSS custom properties ending in `animation` or `animation-name` (e.g., `--my-animation: fade`).
4. **`styles.ts` (`compileCssModule`)**: `!(camel in classes)` checked the prototype chain, skipping camel-cased class names that collide with `Object.prototype` keys such as `toString`.
5. **`styles.ts` (`buildAssetManifest`)**: Checking `lastIndexOf('.') > 0` misclassified directory dots (e.g., `v1.0/app`) and dotfiles (e.g., `dir/.htaccess`) as file extensions.
6. **`i18n.ts` (`detectLocaleFromRequest`)**: `readHeader()` checked only exact and lowercase keys on plain header record objects, missing title-cased or mixed-case headers such as `{ 'Accept-Language': 'fr-FR' }` or `{ Cookie: 'vwf_locale=de' }`.

## Decision
1. Wrap the `prevVal` lookup in the reactive `Proxy` `set` trap with `untrack()` so write-only mutations never track a read dependency.
2. Replace regex-based `minifyCss()` with a single-pass scanner that preserves quoted strings (with backslash escapes), strips comments only outside strings, strips trailing `;` before `}`, and retains whitespace before `:` only in selector preludes (`parenDepth === 0` and `{` precedes `;`/`}`).
3. Anchor `rewriteKeyframeReferences()` with `(?<![a-zA-Z-])` so custom properties are left intact.
4. Use `!Object.prototype.hasOwnProperty.call(classes, camel)` in `compileCssModule()` when attaching `camelCaseLocals`.
5. Match `buildResponsiveSrcSet()` in `buildAssetManifest()` by requiring `dotIdx > slashIdx + 1` before treating a dot as an extension separator.
6. Perform exact, lowercase, and then case-insensitive own-key scanning in `detectLocaleFromRequest()`'s `readHeader()` helper for plain header record objects.

## Consequences
- Write-only updates inside reactive effects no longer trigger spurious re-runs.
- Minified CSS preserves string content and descendant pseudo-class selectors accurately.
- Scoped keyframes, CSS module camel-case locals, and asset manifest hashes handle custom properties, prototype-named classes, dotted directories, and dotfiles cleanly.
- Server-side locale detection consistently reads mixed-case plain header records.
- Regression coverage added in `packages/core/src/core.test.ts` (Phase 144).
