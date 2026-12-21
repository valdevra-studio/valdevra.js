# ADR-104: ProgressRing, MultiSelect, Checklist, StatusDot & JsonViewer on `@valdevra/core/ui`

## Status
Accepted (`VERIFIED`)

## Context
Following `ADR-103`, `@valdevra/core/ui` had `15.77 KB` min / `10.51 KB` gz headroom below the `90 KiB` / `32 KiB` browser ESM budget while `@valdevra/core/view` sat at `86.91 KB` min / `29.12 KB` gz. Adding five high-utility enterprise primitives directly to `src/valdevra/viewProComponents.ts` expands `@valdevra/core/ui` from 57 to **62** zero-dependency WAI-ARIA 1.2 components without touching `@valdevra/core` root or `@valdevra/core/view`.

## Decision
Add five native components and four pure helpers to `src/valdevra/viewProComponents.ts`:
- `computeProgressRingMetrics()` + `ProgressRing`: SVG circular gauge (`role="progressbar"`, `SAFE_CSS_COLOR_RE` allowlist, reactive `stroke-dashoffset`).
- `toggleMultiSelectValue()` + `MultiSelect`: dropdown `aria-multiselectable="true"` listbox with `maxSelected`, `Escape` focus restore, and pointer-outside dismissal.
- `computeChecklistProgress()` + `Checklist`: keyed `<For>` interactive checklist with live `role="status"` completion count and percentage.
- `StatusDot`: compact semantic status indicator (`neutral`/`online`/`away`/`busy`/`error`/`offline`) with `role="status"`.
- `safeFormatJson()` + `JsonViewer`: cycle-safe, `BigInt`-safe, depth-limited collapsible `<figure>`/`<pre>` inspector reusing `CopyButton`.

Also add a `createElementNS` spy regression check in `core.test.ts` verifying `Show` inside `<svg>` preserves `SVG_NAMESPACE` on reactive updates.

## Consequences
- `@valdevra/core` root: `469,304 B` (`458.30 KB`) min / `149,567 B` (`146.06 KB`) gz (unchanged).
- `@valdevra/core/view`: `88,992 B` (`86.91 KB`) min / `29,819 B` (`29.12 KB`) gz (unchanged).
- `@valdevra/core/ui`: `84,163 B` (`82.19 KB`) min / `24,248 B` (`23.68 KB`) gz (`7.81 KB` min / `8.32 KB` gz headroom below `90 KiB` / `32 KiB`).
- Zero external runtime dependencies added.
