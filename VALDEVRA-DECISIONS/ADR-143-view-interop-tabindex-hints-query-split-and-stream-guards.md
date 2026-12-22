# ADR-143: `viewInterop` `displayName` & `tabindex` Parity, Hint Normalization, Multi-`?` Query Preservation & Stream Guards

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/{viewInterop,ssr,staticRender,streaming}.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-RENDERING-IMPLEMENTATION-ROADMAP.md`

## Context

Auditing the rendering coordinator, static accessibility audit, resource hints, SSR/static routing, and streaming modules uncovered five targeted defects:

1. **Diagnostics name loss (`viewInterop.ts`)**: `createRenderer()`'s `resolveRootName()` read `root.type.name` without checking `root.type.displayName`, losing explicit names from `defineComponent()` and `memoComponent()`.
2. **Coerced `tabindex` false positives (`viewInterop.ts`)**: `isFocusableElement()` coerced `tabindex=""`, `tabindex="   "`, and `tabindex={false}` via `Number(...) === 0`, falsely flagging hidden elements as `INVALID_ARIA_HIDDEN_FOCUSABLE`, and duplicated the parsing logic used by `role="separator"`.
3. **Resource hint whitespace/casing drops (`viewInterop.ts`)**: `dedupeRenderResources()` normalized `as`, `media`, and `crossorigin` but left `type` untrimmed and `fetchpriority` unnormalized, causing valid hints like `type: ' image/webp '` or `fetchpriority: ' HIGH '` to be dropped.
4. **Query-string truncation on extra `?` (`ssr.ts`, `staticRender.ts`)**: Both `matchPagePattern()` and `normalizeRoutePath()` used `withoutHash.split('?')`, truncating query strings that contain another `?` (for example, `?next=/login?from=docs&page=2`).
5. **Preload `as` validation & SSE drain cleanup (`streaming.ts`)**: `buildPreloadLinks()` trusted `a.as` without a runtime allowlist check, and `createSseStream().close()` left buffered chunks retained when `controller.enqueue()` threw while draining.

## Decision

1. Check `root.type.displayName || root.type.name || 'Component'` in `resolveRootName()`.
2. Extract shared `parseFiniteTabIndex(props)` returning `number | null` (only finite numbers or non-empty trimmed numeric strings) and reuse it in both `isFocusableElement()` and the `role="separator"` check.
3. Normalize `type` (`.trim()`) and `fetchpriority` (`.trim().toLowerCase()`) in `dedupeRenderResources()`.
4. Split on the first `'?'` (`withoutHash.indexOf('?')`) in both `ssr.ts` (`matchPagePattern()`) and `staticRender.ts` (`normalizeRoutePath()`).
5. Filter `buildPreloadLinks()` against `ALLOWED_PRELOAD_AS` (`script`, `style`, `font`, `fetch`) and clear `queue.length = 0` when `close()` catches an enqueue failure during queue drain.

## Consequences

- Renderer diagnostics report explicit component `displayName` values.
- Static a11y auditing handles empty/whitespace/boolean `tabindex` values consistently with zero false positives.
- SSR and static/ISR routing preserve full query strings even when nested URLs contain `?`.
- Preload links enforce the `as` allowlist at runtime, and SSE streams free queued chunks immediately on failed close-drain.
- Covered by Phase 139 in `packages/core/src/core.test.ts` and Phase 137 in `packages/server/src/server.test.ts`.
