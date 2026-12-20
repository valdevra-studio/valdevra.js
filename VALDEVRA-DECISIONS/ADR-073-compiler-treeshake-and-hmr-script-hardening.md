# ADR-073: Compiler Tree-Shake Internal-Reference Guard and Live-Reload Script Hardening

## Status
Accepted (`VERIFIED`)

## Context
A targeted audit of `src/valdevra/compiler.ts` identified three concrete correctness and security issues in the native compiler and dev-server HMR helpers:

1. **Tree-shake runtime `ReferenceError` on intra-module references**: `pruneUnusedExportsInCode()` removed any exported `const` or `function` that was not imported by another module—even when still referenced by another declaration inside the same module (e.g., `export const API_VERSION = 'v2'` used by `export function getEndpoint()`). It also searched for the function body `{` on unmasked source text, allowing a `{` inside a comment between `)` and the body to misidentify the body start.
2. **Inline `<script>` breakout and CSP nonce gap in `createLiveReloadScript()`**: `options.ssePath` and `options.bannerTitle` were interpolated with raw `JSON.stringify()`, allowing `</script>`, `&`, `\u2028`, or `\u2029` to break out of `<script data-valdevra-hmr="1">` or fail to parse. The script also lacked optional CSP `nonce` support and mutated `data:` stylesheet URLs / dropped `#hash` fragments during CSS hot reload.
3. **`String.prototype.replace` `$`-substitution bug in `injectLiveReloadHtml()`**: Passing `${script}\n</body>` as a string replacement allowed `$&`, `` $` ``, `$'`, or `$$` in `bannerTitle` or `ssePath` to inject closing tag fragments and corrupt injected HTML.

Additionally, `/vite.config.ts` listed `view.ts` in the `valdevra-web` `codeSplitting` group without `viewInterop.ts`.

## Decision
1. Add `isSymbolReferencedOutsideSpan()` in `src/valdevra/compiler.ts` and skip pruning any exported `const` or `function` that is still referenced elsewhere in the module's masked source. Search for the function body `{` and `;` guard on `fnMasked` instead of unmasked `out`.
2. Add `serializeInlineScriptJson()` (escaping `<`, `>`, `&`, `\u2028`, `\u2029`), `escapeScriptAttr()`, and optional `nonce?: string` on `LiveReloadScriptOptions` in `createLiveReloadScript()`. Update `refreshStyles()` to skip `data:` URLs and preserve URL `#hash` fragments.
3. Replace string replacement templates in `injectLiveReloadHtml()` with replacer callbacks `(match) => \`${script}\n${match}\`` so `$` sequences are emitted verbatim.
4. Add `viewInterop` alongside `view` in the `valdevra-web` chunk group in `vite.config.ts`.

## Verification
- Added `Phase 78` regression test in `packages/core/src/core.test.ts` covering intra-module export preservation + dead export pruning, comment-brace safety, `createLiveReloadScript()` escaping/`nonce`/`data:`/`#hash`, and `injectLiveReloadHtml()` literal `$` preservation.
- Full verification via `compile_applet`, `lint_applet`, and `npm run release:dry-run`.
