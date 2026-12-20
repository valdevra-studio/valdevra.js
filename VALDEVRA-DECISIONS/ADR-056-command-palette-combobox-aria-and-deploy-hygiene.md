# ADR-056: Command Palette WAI-ARIA Combobox Focus Trap, Accessibility Audits & Deploy Manifest Hygiene

- **Status**: Accepted
- **Date**: 2026-12-20
- **Phase**: Phase 61
- **Categories**: Category 1 (Project Foundation), Category 29 (Command-Line Interface), Category 31 (Testing & Regression Coverage), Category 33 (Accessibility), Category 35 (Deployment and Production Operations), Category 36 (Documentation)

## Context

Live browser inspection (`1440x900` desktop & `390x844` mobile) alongside accessibility and deployment audits identified three concrete conformance and operations gaps:

1. **Command Palette Modal ARIA & Keyboard Trap (`src/components/CommandPalette.tsx`, `src/App.tsx`)**:
   - The quick-jump launcher input lacked WAI-ARIA 1.2 `role="combobox"`, `aria-expanded`, and `aria-haspopup="listbox"` attributes, while `<li role="option">` wrapped an interactive `<button>` child — nesting interactive controls inside an option role.
   - Desktop list max-height (`sm:max-h-80`) clipped the 6th command entry mid-text, `Tab` / `Shift+Tab` could move focus behind the backdrop overlay, pressing `Enter` on secondary dialog buttons ("Clear search", "Close") triggered the active command instead of the focused button, and closing the palette via `⌘K` / `Ctrl+K` did not restore focus to the opener button.
2. **HTML Accessibility Auditor Coverage (`src/valdevra/seoA11y.ts`)**:
   - `auditAccessibilityHtml()` flagged `<button>`/`<a href>` nesting only inside `<button>` and `<a href>` containers, missing `<button>`/`<a href>`/`<input>` nesting inside `role="option"`, `role="tab"`, and `role="menuitem"`, and lacked an explicit `A11Y_COMBOBOX_ATTRS` rule enforcing `aria-expanded` + `aria-controls` on `role="combobox"`.
3. **Production Container & Edge Deploy Manifest Hygiene (`src/valdevra/deployers.ts`)**:
   - Generated `Dockerfile` runner environments omitted `ENV NODE_OPTIONS="--enable-source-maps"`, `wrangler.toml` omitted `VALDEVRA_HEALTH_PATH`, and `vercel.json` omitted baseline HTTP security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).

## Decision

1. **Refactor `CommandPalette` & App Focus Restoration (`src/components/CommandPalette.tsx`, `src/App.tsx`)**:
   - Add full WAI-ARIA 1.2 combobox attributes (`role="combobox"`, `aria-expanded={filtered.length > 0}`, `aria-haspopup="listbox"`, `aria-controls="vwf-command-palette-list"`) to `#vwf-command-palette-input`.
   - Separate list structure (`<li role="none">`) from interactive option buttons (`<button role="option" aria-selected={isSelected}>`), add a `Tab` / `Shift+Tab` dialog focus trap across focusable controls inside `[role="dialog"]`, avoid intercepting `Enter` on secondary buttons, adjust desktop listbox height (`sm:max-h-[324px] scroll-py-1`), and restore focus on both `Escape`/backdrop close and `⌘K` / `Ctrl+K` toggle-off.
2. **Extend `auditAccessibilityHtml()` (`src/valdevra/seoA11y.ts`)**:
   - Treat `role="option"`, `role="tab"`, and `role="menuitem"` as interactive containers under `A11Y_NESTED_INTERACTIVE`, and add `A11Y_COMBOBOX_ATTRS` (`level: 'error'`, WCAG `4.1.2`) whenever a visible `role="combobox"` element lacks `aria-expanded` or `aria-controls`.
3. **Harden Deployer Outputs (`src/valdevra/deployers.ts`)**:
   - Emit `ENV NODE_OPTIONS="--enable-source-maps"` in generated `Dockerfile` runner stages, `VALDEVRA_HEALTH_PATH` in `wrangler.toml` `[vars]`, and `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin` rules in `vercel.json`.

## Consequences

- **Positive**: Enforces WAI-ARIA 1.2 combobox/option keyboard & focus semantics in Studio UI and `@valdevra/core/seo` static HTML diagnostics while aligning generated container and edge deployment manifests with `server.ts` security-header and stack-trace hygiene.
- **Verification**: Verified by Phase 61 unit & SSR tests across `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, and `packages/react/src/react.test.tsx`, plus live Chromium (`playwright-cli`) keyboard/focus checks on desktop and mobile viewports.
