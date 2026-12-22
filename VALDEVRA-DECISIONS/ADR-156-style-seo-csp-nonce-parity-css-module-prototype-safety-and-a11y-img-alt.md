# ADR-156: Style/SEO CSP Nonce Parity, CSS Module Prototype-Key Safety & Whitespace `img[alt]` A11y Audit Fix

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: `core.test.ts` Phase 150 (`ADR-156`)
- **Files**: `src/valdevra/styles.ts`, `src/valdevra/seoA11y.ts`, `packages/core/src/core.test.ts`

## Context
A read-only audit of `src/valdevra/styles.ts`, `src/valdevra/i18n.ts`, and `src/valdevra/seoA11y.ts` plus a repository-wide grep for `nonce` emitters uncovered:
1. Two remaining unvalidated CSP nonce emission sites (`createStyleRegistry().toStyleTag()` in `src/valdevra/styles.ts` and `buildJsonLdScript()` in `src/valdevra/seoA11y.ts`), missing the `1..256`-char and no-whitespace/ASCII-control-character guards already enforced across `view.ts` (`ADR-151`), `viewInterop.ts`, `ssr.ts`/`streaming.ts` (`ADR-153`), and `compiler.ts` (`ADR-155`).
2. Plain-object prototype collisions in `src/valdevra/styles.ts`:
   - `rewriteModuleClassSelector()` checked `!classes[clsName]`, leaving `.toString` / `.constructor` mapped to `Object.prototype` functions instead of hashed class strings.
   - `compileCssModule()` spread `...(composedFrom[owner] ?? [])`, which threw `TypeError: composedFrom[owner] is not iterable` when a class named `.toString` or `.constructor` declared `composes:`.
   - `compileCssModule()` `pendingComposes` lookups (`classes[item.targetClass]`, `classes[ref]`) and `scopeCss()`/`compileCssModule()` `keyframesMap[...]` lookups lacked `hasOwn.call(...)` guards.
3. In `src/valdevra/seoA11y.ts`, `auditAccessibilityHtml()` treated whitespace-only `<img alt="   " />` as accessible text inside headings (`A11Y_EMPTY_HEADING`), `<button>` (`A11Y_BUTTON_NAME`), and `<a>` (`A11Y_LINK_NAME`).

## Decision
1. Enforce the uniform CSP nonce guard (`typeof v === 'string' && v.length > 0 && v.length <= 256 && !/[\s\u0000-\u001f\u007f]/.test(v)`) in `createStyleRegistry().toStyleTag()` and `buildJsonLdScript()`, achieving 100% CSP nonce validation parity across all 7 emission sites in `src/valdevra/`.
2. Guard `classes`, `composedFrom`, and `keyframesMap` reads in `src/valdevra/styles.ts` with `Object.prototype.hasOwnProperty.call(...)` while preserving plain-object return types.
3. Trim `headingImgAlt?.[1]` and `imgAltMatch?.[1]` in `src/valdevra/seoA11y.ts` so whitespace-only `alt` values do not suppress `A11Y_EMPTY_HEADING`, `A11Y_BUTTON_NAME`, or `A11Y_LINK_NAME`.

## Verification
- Added `Phase 150 (ADR-156)` unit test in `packages/core/src/core.test.ts` covering style/SEO CSP nonce rejection and acceptance, CSS module `.toString`/`.constructor` class hashing and `composes:` handling, and whitespace-only `img[alt]` accessibility diagnostics.
- Verified with `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run pack:check`, `compile_applet`, `lint_applet`, and `npm run test:production-server`.
