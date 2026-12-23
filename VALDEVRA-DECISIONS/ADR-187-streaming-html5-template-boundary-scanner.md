# ADR-187: HTML5-Aware Streaming `<template>` Close Neutralization

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Phase**: Phase 169
- **Affected Files**: `src/valdevra/streaming.ts`, `packages/server/src/server.test.ts`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`

## Context

In `src/valdevra/streaming.ts`, `renderStreamingSsr()` wraps streamed island HTML inside `<template id="v-chunk-...">...</template>` and relied on a regex-based `neutralizeUnmatchedTemplateClose()` (`/<\/?template\b/gi`) to escape stray `</template>` tags.

That regex had two defects under HTML5 parsing rules:

1. **Template-container breakout via false depth increments**: Any literal `<template>` appearing inside an HTML comment (`<!-- <template> -->`), a quoted attribute value (`<div data-x="<template>">`), or a raw-text/RCData element (`<script>`, `<style>`, `<textarea>`, `<title>`, `<xmp>`, `<noembed>`, `<noframes>`, `<iframe>`) incremented `depth`, allowing a subsequent real `</template>` to pass unescaped and break out of the outer `<template id="v-chunk-...">` container.
2. **HTML5 abrupt/bang comment bypass & custom-element corruption**: Abrupt-closing comments (`<!-->`, `<!--->`) and `--!>` terminators were not recognized, and `\b` matched `-`, corrupting `<template-card>` / `</template-card>` custom elements by altering `depth` and escaping `</template-card>`.

## Decision

Replace the regex implementation of `neutralizeUnmatchedTemplateClose()` with an HTML5-aware linear scanner that:

- Copies HTML comments verbatim while honoring `<!-->`, `<!--->`, `-->`, and `--!>` terminators.
- Copies CDATA (`<![CDATA[...]]>`) and declaration/processing-instruction tokens (`<!...>`, `<?...>`) verbatim.
- Skips quoted attribute values (`"..."` and `'...'`) when scanning opening/closing tags so `<template>` inside attributes never increments `depth`.
- Copies raw-text/RCData element contents (`script`, `style`, `textarea`, `title`, `xmp`, `noembed`, `noframes`, `iframe`) verbatim through their matching closing tag.
- Parses full tag names including `-`, `.`, `:`, and `_`, matching only exact `template` tags so custom elements like `<template-card>` remain untouched.
- Escapes unmatched `</template...` sequences (`depth === 0`) to `&lt;/template...` while preserving legitimately nested `<template>...</template>` blocks.

Because `streaming.ts` is server-only (`@valdevra/server`), `@valdevra/core` browser ESM budgets are unaffected.

## Verification

- `packages/server/src/server.test.ts` (`ADR-187`) covers HTML comments, abrupt comments (`<!-->`, `<!--->`), `--!>` comment close, quoted attribute values, `<script>`/`<style>`/`<textarea>` raw-text/RCData blocks, legitimate nested `<template>` blocks with a trailing stray close, and `<template-card>` custom elements.
- Verified with `packages/{core,server}/src/*.test.ts`, `npm run test:compatibility`, `npm run docs:check`, `compile_applet`, and `lint_applet` (`tsc --noEmit`).
