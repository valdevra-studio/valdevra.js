# ADR-102: Centennial WAI-ARIA 1.2 Render Tree Audit Expansion & Full Release Gate

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 100

## Context
Reaching **Phase 100** with **52** zero-dependency native UI components across `@valdevra/core/view` and `@valdevra/core/ui`, five WAI-ARIA 1.2 contracts used by our newest widgets (`radiogroup`, `tree`, `treeitem`, focusable `separator`, and `meter`) were not yet enforced by the static `auditRenderTreeA11y()` tree checker. In addition, a complete end-to-end `npm run publish:dry-run` release verification gate across all 11 publishable `@valdevra/*` packages had not been run since Phases 96–99.

## Decision
1. Expand `auditRenderTreeA11y()` in `src/valdevra/viewInterop.ts` from **12 → 17 static WAI-ARIA 1.2 rules**:
   - `RADIOGROUP_MISSING_LABEL`
   - `TREE_MISSING_LABEL`
   - `TREEITEM_MISSING_SELECTED`
   - `SEPARATOR_MISSING_VALUENOW` (applies only when focusable, `tabIndex >= 0`, so decorative `Separator` stays clean)
   - `METER_MISSING_LABEL`
2. Add Phase 100 negative and positive unit tests in `packages/core/src/core.test.ts` verifying every new rule catches missing ARIA contracts while all `@valdevra/core/ui` components pass cleanly.
3. Run the complete `npm run publish:dry-run` gate covering workspace builds, all 11 workspace test suites, compatibility checks (strict types, declarations, browser bundles, 52 root tests), isolated tarball pack/import verification, Vite + Node production build, production server smoke test, docs checks, workflow checks, strict CLI `lint` / `audit a11y` / `audit seo` / `audit security`, and `--dry-run` publish verification.

## Verification
- Bundle sizes measured via `esbuild` (`platform: 'browser'`, `minify: true`):
  - `@valdevra/core` root: `469,102 B` (`458.11 KB`) min / `149,542 B` (`146.04 KB`) gz (unchanged).
  - `@valdevra/core/view`: `88,842 B` (`86.76 KB`) min / `29,755 B` (`29.06 KB`) gz (`3.24 KB` min / `2.94 KB` gz headroom).
  - `@valdevra/core/ui`: `69,407 B` (`67.78 KB`) min / `20,225 B` (`19.75 KB`) gz (`22.22 KB` min / `12.25 KB` gz headroom).
- Verified via `npm run publish:dry-run`, `compile_applet`, `lint_applet`, CLI doctor (`15/15`), and live Chromium verification.
