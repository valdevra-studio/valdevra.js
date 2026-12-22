# ADR-116: UI Lifecycle Fixes & Five Essential Web-Framework Components (`@valdevra/core/ui`)

- **Status**: Accepted (`VERIFIED`)
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/viewComponents.ts`, `src/valdevra/viewProComponents.ts`, `packages/core/src/core.test.ts` (`Phase 113`), `docs/rendering/RENDERING-PRIMITIVES.md`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`

## Context

Auditing the `@valdevra/core/ui` native component suite (62 components at `ADR-115`) identified three targeted runtime/correctness defects and five high-value, zero-dependency components common to production web applications that were still missing:

### Defects Fixed
1. **`CopyButton` async unmount race**: `handleCopy()` continued after `await navigator.clipboard.writeText(text)` even if the component had already unmounted, updating state, invoking `onCopy`/`onCopyError`, and scheduling a reset `setTimeout` after `onCleanup()`.
2. **`PinInput` overwrite, disabled & duplicate `onComplete` edge cases**: `setCode()` lacked an internal `props.disabled` guard, fired `onComplete` even when `next === prev`, and shifted slots when typing a second digit into an already-occupied slot instead of replacing that slot and advancing.
3. **`safeFormatJson` / `JsonViewer` built-in type gaps**: `Error`, `RegExp`, `Set`, and `Map` values serialized as empty `{}` objects via `Object.entries()`.

### New Components Added (`62 → 67` total opt-in Pro UI components)
1. **`SkipLink`**: Keyboard-accessible skip-to-content link with safe fragment-ID allowlisting (`SAFE_HASH_ID_RE`, falling back to `#main-content`).
2. **`Spinner`**: Accessible indeterminate SVG loading indicator (`role="status"`, `aria-live="polite"`, CSS color allowlisting).
3. **`formatRelativeTime()` / `TimeAgo`**: Pure, deterministic relative-time formatter and semantic `<time dateTime="..." title="...">` component with invalid-date guards.
4. **`ConfirmDialog`**: Composable confirmation modal wrapping native `Dialog` with `default`/`danger` tone (`alertdialog` for destructive actions), `pending` button/callback guards, and signal-aware cancel handling.
5. **`ScrollArea`**: Keyboard-focusable scrollable region (`role="region"`, `tabIndex="0"`, axis control, strict `SAFE_CSS_LENGTH_RE` `maxHeight` validation).

## Consequences

- `@valdevra/core/ui` expands from **62 → 67** opt-in native WAI-ARIA 1.2 components while staying within the `90 KiB` browser ESM minified budget (`91,094 B` / `88.96 KB min` / `26.05 KB gz`).
- `@valdevra/core/view` (`90,277 B` / `88.16 KB min` / `29.69 KB gz`) and `@valdevra/core` root are untouched.
- Zero external runtime dependencies are introduced.
- Full regression coverage is added in `packages/core/src/core.test.ts` (`Phase 113`).
