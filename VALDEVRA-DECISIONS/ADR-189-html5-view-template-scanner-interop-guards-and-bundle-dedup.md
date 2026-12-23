# ADR-189: HTML5-Aware `view.ts` `<template>` Close Scanner, `viewInterop.ts` Guards & Shared Internal HTML Primitives

- **Status**: Accepted & Verified
- **Date**: 2026-12-23
- **Related**: `ADR-187`, `ADR-188`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`

## Context
1. `ADR-188` noted a residual gap between server-side `src/valdevra/streaming.ts` (`ADR-187`, HTML5-aware `<template>` boundary scanner) and `src/valdevra/view.ts` (`neutralizeUnmatchedTemplateClose()` regex scanner).
2. `src/valdevra/viewInterop.ts` exposed the live internal `observed` array directly from `defineCustomElement()`'s `observedAttributes` getter, and `isSafeHintHref()` accepted malformed `http:host` / `https:/\host` strings missing `://`.
3. Re-exporting shared HTML5 helpers from `src/valdevra/security.ts` leaked four internal identifiers (`escapeHtmlText`, `HTML_COMMENT_RE`, `scanTagEnd`, `VOID_HTML_TAGS`) through `export *` in `@valdevra/core` and `@valdevra/core/security`, and pushed `@valdevra/core` over its `153,600 B` gzip budget.

## Decision
1. **Extract `/src/valdevra/htmlInternals.ts` (unexported from public barrels)**:
   - Move `escapeHtmlText`, `VOID_HTML_TAGS`, `HTML_COMMENT_RE`, and `scanTagEnd` into a dedicated zero-dependency internal module consumed by `src/valdevra/security.ts`, `src/valdevra/view.ts`, and `src/valdevra/seoA11y.ts` (eliminating the duplicate `VOID_HTML_TAGS` set in `seoA11y.ts` and removing all four internal leaks from `@valdevra/core` and `@valdevra/core/security`).
2. **HTML5-aware `neutralizeUnmatchedTemplateClose()` in `src/valdevra/view.ts`**:
   - Reuse `HTML_COMMENT_RE` and `scanTagEnd` with a sticky tag-name regex (`TMPL_TAG_RE`, zero tail-slice allocation per tag) to handle HTML comments (including abrupt/bang terminators `<!-->`, `<!--->`, `--!>`), `<![CDATA[...]]>`, declarations/PIs, quoted attributes, raw-text/RCData elements (`script`, `style`, `textarea`, `title`, `xmp`, `noembed`, `noframes`, `iframe`), and custom elements (`<template-card>`).
   - Zero-allocation fast path when no unmatched `</template>` exists.
3. **`src/valdevra/viewInterop.ts` hardening**:
   - Return `[...observed]` from `static get observedAttributes()` in `defineCustomElement()`.
   - Require `cleaned.startsWith(\`${scheme}://\`)` for `http`/`https` schemes in `isSafeHintHref()`.
   - Deduplicate `auditRenderTreeA11y()` rules 7–17 using a null-prototype `ROLE_LABEL_ISSUE_CODES` map, `isBoolAriaProp()`, and local `addIssue()`.
4. **Behavior-preserving deduplication keeping all browser bundle budgets unchanged**:
   - `src/valdevra/router.ts`: extract `msSince()`, `routeState()`, `traceNav()`, `followRedirect()` (consolidating four identical redirect safety/cycle blocks inside `navigate()`), and `JSON_CT`/`jsonRes()` in `createRouteRequestHandler()`.
   - `src/valdevra/data.ts`: reuse `JSON_CT` and extract `WIRE_CT`.
   - `src/valdevra/security.ts` & `src/valdevra/seoA11y.ts`: local `push`/`pushIssue` helpers in audit functions.

## Browser Bundle Impact (Unchanged Budgets)
- `@valdevra/core`: `461,891 / 471,040 B` min (`9,149 B` headroom) | `153,555 / 153,600 B` gz (`45 B` headroom)
- `@valdevra/core/view`: `91,809 / 92,160 B` min (`351 B` headroom) | `32,139 / 32,768 B` gz (`629 B` headroom)
- `@valdevra/core/ui`: `91,874 / 92,160 B` min (`286 B` headroom) | `27,070 / 32,768 B` gz (`5,698 B` headroom)
- `@valdevra/core/security`: `31,061 / 92,160 B` min (`61,099 B` headroom) | `11,915 / 32,768 B` gz (`20,853 B` headroom)
- `@valdevra/core/router`: `48,453 / 92,160 B` min (`43,707 B` headroom) | `16,081 / 32,768 B` gz (`16,687 B` headroom)

## Verification
- `packages/core/src/core.test.ts` (`Phase 171`)
- `compile_applet`, `lint_applet` (`tsc --noEmit`), and solo `npm run release:dry-run` (all 12 gates).
