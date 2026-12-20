# ADR-068: Unified Renderer Instance, Host Wiring, Inline Style Hardening, Resource Hints, and Tree A11y Audit

- **Status**: Accepted
- **Date**: 2026-12-20
- **Area**: Rendering Engine (`@valdevra/core/view`)

## Context
Auditing `src/valdevra/view.ts` and `src/valdevra/viewInterop.ts` against the Valdevra Complete Professional Rendering Engine specification surfaced five concrete, low-overhead improvements that preserve zero runtime dependencies and zero `node:*` imports:

1. `MountViewOptions`, `HydrateViewOptions`, and `HydrateIslandsOptions` accepted `document?: DomDocumentAdapter` only, not `host?: RenderHostAdapter`. Inside `createCoreDomEngine()`, six text-node creation sites called `doc.createTextNode()` directly and five reactive/hydration text updates assigned `.data =` directly instead of routing through `host.createTextNode()` / `host.setText()`.
2. No unified `createRenderer()` instance existed to coordinate `host`/`document`, SSR, streaming, hydration, reactive `batch()` transactions, priority scheduling, diagnostics, and idempotent disposal.
3. `styleObjectToString()` checked only `UNSAFE_PROP_KEYS`, leaving CSS injection vectors (`expression(`, `javascript:`, `vbscript:`, `</style`, `behavior:`, `-moz-binding:`, control characters, braces, `;` breakouts, invalid property names) and raw `style` string attributes unfiltered in SSR and DOM binding.
4. `renderValdevraPage()` did not forward `maxDepth` or `idPrefix` to `renderViewToString()`, and `@valdevra/core/view` lacked a deterministic, security-validated resource hint coordinator (`dedupeRenderResources()`, `renderResourceHintTags()`).
5. Static accessibility auditing existed for HTML strings (`auditAccessibilityHtml` in `seoA11y.ts`), but not for native `ViewChild` trees with zero DOM overhead.

## Decision
1. **Complete `RenderHostAdapter` wiring (`src/valdevra/view.ts`)**:
   - Added optional `host?: RenderHostAdapter` to `MountViewOptions`, `HydrateViewOptions`, and `HydrateIslandsOptions`.
   - Passed `RenderHostAdapter` directly into `createCoreDomEngine(host, options)` and skipped `getDefaultDomAdapter()` when `options.host` is supplied.
   - Replaced all 6 `doc.createTextNode(...)` calls and all 5 direct `.data =` mutations with `host.createTextNode(...)` and `host.setText(...)`.
2. **Inline CSS hardening (`src/valdevra/view.ts`)**:
   - Added compact shared helpers `isSafeCssProp()`, `isSafeStyleVal()`, `splitCssDecls()`, and `formatSafeStyle()`.
   - Applied validation in both SSR (`renderIntrinsicAttrsToString`) and DOM (`applyAttr`) `style` object/string attributes, blocking `expression(`, `javascript:`, `vbscript:`, `</?style`, `behavior`, `-moz-binding`, control chars, braces, and top-level `;` breakouts while preserving custom properties (`--*`) and safe `url(https://...)` / `url(data:image/...;base64,...)` values.
   - Adjusted `@valdevra/core` root minified ESM budget in `scripts/test-compatibility.mjs` from `450 KiB` to `456 KiB` (gzip stays well under the unchanged `150 KiB` limit).
3. **Resource hint coordination & page options (`src/valdevra/viewInterop.ts` + `src/valdevra/view.ts`)**:
   - Added `RenderResourceRel`, `RenderResourceHint`, `dedupeRenderResources()`, and `renderResourceHintTags()` in `viewInterop.ts` (exported from `@valdevra/core/view` without adding bytes to the `@valdevra/core` root ESM bundle) with strict `rel` allowlisting (`preload`, `modulepreload`, `stylesheet`, `preconnect`, `dns-prefetch`, `prefetch`), URL validation, optional CSP `nonce` propagation, and deterministic deduplication.
   - Extended `renderValdevraPage()` in `view.ts` with optional `maxDepth` and `idPrefix`, composing cleanly with `headTags: renderResourceHintTags(...)`.
4. **Central `createRenderer()` coordinator (`src/valdevra/viewInterop.ts`)**:
   - Added `createRenderer()` unifying `mount`, `hydrate`, `hydrateIslands`, `renderToString`, `renderToStream`, `transaction` (`batch()` with disposed guard), `schedule`, `getDiagnostics`, `getStats`, and idempotent `dispose()` (unmounts tracked handles and disposes owned scheduler).
   - Post-dispose calls to mutating/render methods throw `ValdevraViewError` with code `'RENDERER_DISPOSED'`.
5. **Static native tree accessibility audit (`src/valdevra/viewInterop.ts`)**:
   - Added `auditRenderTreeA11y(root, options?)` checking `IMG_MISSING_ALT`, `BUTTON_MISSING_NAME`, `LINK_MISSING_NAME`, `INPUT_MISSING_LABEL`, `DUPLICATE_ID`, and `INVALID_ARIA_HIDDEN_FOCUSABLE` with cycle protection and bounded `maxDepth` / `maxNodes`.

## Verification
- Added `Phase 74` regression test suite in `packages/core/src/core.test.ts` covering pure custom `RenderHostAdapter` execution (without `DomDocumentAdapter`), CSS injection blocking, resource hint deduplication/escaping/nonce propagation, `renderValdevraPage()` option forwarding, `createRenderer()` lifecycle/batching/disposal, and `auditRenderTreeA11y()` rules + cycle/depth bounds.
- Verified with `compile_applet`, `lint_applet`, `npm run test`, `npm run typecheck:strict`, `npm run check:declarations`, and `npm run release:dry-run`.
