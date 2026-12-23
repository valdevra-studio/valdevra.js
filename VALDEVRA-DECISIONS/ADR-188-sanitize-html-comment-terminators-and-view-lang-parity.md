# ADR-188: `sanitizeHtmlSubset` HTML5 Comment Terminators & `renderValdevraPage` Blank `lang` Parity

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Phase**: Phase 170
- **Affected Files**: `src/valdevra/security.ts`, `src/valdevra/view.ts`, `src/valdevra/styles.ts`, `packages/core/src/core.test.ts`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`

## Context

1. **HTML5 comment-terminator breakout in `sanitizeHtmlSubset()`**: `src/valdevra/security.ts` scanned comments only up to `-->`, ignoring HTML5 abrupt-closing comments (`<!-->`, `<!--->`) and bang terminators (`--!>`). When `preserveComments: true`, comment bodies were also re-emitted without stripping embedded `--!?>`, leading `>`/`->`, or trailing `-` runs, risking early comment termination in browsers and affecting `view.ts`'s `sanitizedHtml` sink.
2. **Blank `lang` inconsistency in `renderValdevraPage()`**: `src/valdevra/view.ts` used `options.lang ?? 'en'`, emitting `<html lang="">` or `<html lang="   ">` instead of trimming to `'en'` like `ssr.ts` (`ADR-179`) and `streaming.ts` (`ADR-181`).
3. **Browser bundle headroom**: Adding the sticky comment-terminator scanner slightly increased `@valdevra/core` gzip size above the `153,600 B` (`150 KiB`) budget. In addition, mirroring the full HTML5-aware `neutralizeUnmatchedTemplateClose()` scanner from `streaming.ts` (`ADR-187`) into `view.ts` was evaluated and deferred because it exceeded the `@valdevra/core/view` `92,160 B` (`90 KiB`) minified budget (`+1,337 B` min) and `@valdevra/core` `153,600 B` gzip budget (`+562 B` gz).

## Decision

1. **`src/valdevra/security.ts`**:
   - Match HTML comments with sticky `HTML_COMMENT_RE = /<!--(?:(-?>)|[\s\S]*?(?:(--!?>)|$))/y`, recognizing `<!-->`, `<!--->`, `-->`, and `--!>`.
   - Drop empty/abrupt comments when `preserveComments: true`, and sanitize preserved comment interiors by stripping `--!?>`, leading `-?>`, and trailing `-+`.
   - Merge duplicate `#x` / `#` numeric entity branches in `decodeHtmlEntities()` into a single `if (lower[0] === '#')` block.
2. **`src/valdevra/view.ts`**:
   - Normalize `renderValdevraPage()` with `escapeHtmlAttr(options.lang?.trim() || 'en')` for parity with `ssr.ts` and `streaming.ts`.
   - Keep `view.ts`'s `neutralizeUnmatchedTemplateClose()` regex-based for now (tracked as a residual note in `VALDEVRA-RENDERING-GAP-ANALYSIS.md` pending `@valdevra/core/view` budget headroom).
3. **`src/valdevra/styles.ts`**:
   - Extract shared `renderAtRuleBlock(block, keyframesMap, diagnostics, recurse)` helper to deduplicate identical `@rule` serialization blocks in `scopeCss()` and `compileCssModule()`, restoring `@valdevra/core` below its `150 KiB` gzip ceiling (`468,918 B` min / `153,597 B` gz) without raising any budget.

## Verification

- `packages/core/src/core.test.ts` (`Phase 170` / `ADR-188`) verifies `sanitizeHtmlSubset()` under both `preserveComments: false` and `preserveComments: true` against `<!-->`, `<!--->`, `--!>`, and `<!--a---->`, confirms legitimate comments survive safely, and checks `renderValdevraPage()` blank/whitespace/padded `lang` normalization.
- Measured browser ESM bundles (`esbuild`, minify, gzip level 9): `index` `468,918 B` min / `153,597 B` gz (`<= 471,040` / `153,600`), `view` `92,135 B` min / `31,889 B` gz (`<= 92,160` / `32,768`), `ui` `91,968 B` min / `27,128 B` gz (`<= 92,160` / `32,768`).
- Verified with `packages/{core,server}/src/*.test.ts`, `npm run test:compatibility`, `npm run docs:check`, `compile_applet`, and `lint_applet` (`tsc --noEmit`).
