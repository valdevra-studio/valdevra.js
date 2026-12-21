# ADR-099: Segmented Control, Metric Card, Timeline, File Dropzone & Password Input on `@valdevra/core/ui`

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 97

## Context
Following `ADR-098`, `@valdevra/core/ui` had `41.97 KB` minified / `17.16 KB` gzipped headroom below its `90 KiB` / `32 KiB` browser ESM budget. Five widely used enterprise UI primitives remained missing from the native zero-dependency Pro UI library: segmented radiogroup toggles, KPI metric cards with accessible trend text, semantic event/audit timelines, validated drag-and-drop file pickers, and password inputs with visibility toggling and strength meters.

## Decision
Add five zero-dependency, WAI-ARIA 1.2 native components and two pure helpers to `src/valdevra/viewProComponents.ts` (exported exclusively on `@valdevra/core/ui`, bringing total opt-in native Pro UI components to **42**):
1. `SegmentedControl` (`role="radiogroup"` with per-option `role="radio"`, roving `tabIndex`, disabled-option skipping, and `Arrow`/`Home`/`End`/`Space`/`Enter` keyboard navigation).
2. `StatCard` (semantic `article`/`section`/`div` KPI summary with reactive value, directional trend glyph, and screen-reader-friendly delta description).
3. `Timeline` (semantic `<ol>` event/activity log with `complete`/`active`/`error`/`pending` status attributes, `aria-current="step"` on active items, control-char-safe `<time dateTime>`, and optional meta slot).
4. `validateDroppedFiles()` + `FileDropzone` (keyboard-activatable dropzone avoiding nested interactive elements, hidden `<input type="file">`, finite `maxFiles`/`maxSizeBytes` and extension/MIME validation, drag state, and live `status`/`alert` feedback).
5. `scorePasswordStrength()` + `PasswordInput` (`<label for>`, reactive `type="password" | "text"` show/hide button with `aria-pressed`, optional `role="progressbar"` strength meter, and `aria-invalid`/`role="alert"` error linkage).

Showcase all five interactively inside a fourth `Card` separated by `Separator` on the `UI Kit` tab of `NativeViewWorkbench` (`Pro Components` preset), keeping the 6-tab single-row desktop strip and mobile responsiveness intact.

## Verification
- Bundle sizes measured via `esbuild` (`platform: 'browser'`, `minify: true`):
  - `@valdevra/core/view`: `87,558 B` (`85.51 KB`) min / `29,491 B` (`28.80 KB`) gz (unchanged).
  - `@valdevra/core/ui`: `57,394 B` (`56.05 KB`) min / `17,272 B` (`16.87 KB`) gz (`33.95 KB` min / `15.13 KB` gz headroom).
- Verified via `packages/core/src/core.test.ts` Phase 97, strict TypeScript/linting, compatibility/docs checks, CLI doctor (`15/15`), and headless Chromium desktop (`1280×800`, light/dark) and mobile (`390×844`) checks.
