# ADR-059: Native Rendering Engine Architecture — Hybrid Direct DOM + Fine-Grained Signals

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/view.ts`, `packages/core/src/view.ts`, `packages/core/src/core.test.ts`, `docs/rendering/*`
- **Relates To**: `ADR-032`, `TDR-034`, `TDR-061`

## 1. Architectural Strategy Evaluation
Per Section 2.4 of the Rendering Engine Specification, we evaluated six rendering strategies:
- **Direct DOM + Fine-Grained Reactive Bindings (Selected Hybrid Core)**: Zero virtual-DOM tree allocation on reactive updates, O(1) text/attribute signal updates, O(n log n) keyed LIS `<For>` reconciliation, identical element descriptors for SSR (`renderViewToString` / `renderViewToStream`) and hydration (`hydrateView`).
- **Virtual DOM Diffing (Rejected)**: Higher GC pressure, larger runtime footprint, and unnecessary full-subtree diffing for reactive text/attribute updates.
- **Compiler-Only DOM Rendering (Deferred as Enhancement)**: `compiler.ts` already provides `<vwf-template>` lowering and static hoisting; keeping the runtime descriptor model ensures zero-build TypeScript usage stays first-class alongside compiled builds.

## 2. Decisions
1. **Host Abstraction & Namespace Awareness**: Introduce `RenderHostAdapter`, `createRenderHost()`, `SVG_NAMESPACE`, `MATHML_NAMESPACE`, and optional `DomDocumentAdapter.createElementNS()` so HTML, SVG, MathML, and `<foreignObject>` subtrees render identically in real browsers and test DOM adapters.
2. **Complete Form Property & Event Option Semantics**: Sync boolean DOM properties (`checked`, `selected`, `disabled`, `multiple`) and clear stale `el.value` on removal; support `ViewEventBinding` (`{ handler, capture?, once?, passive? }`) with matching option-aware `removeEventListener` cleanup.
3. **Priority-Aware Render Scheduler**: Export `createRenderScheduler()` supporting `'sync' | 'microtask' | 'frame' | 'idle'` priority queues, deduplication by task key, cancellation, explicit `flush()`, and live stats — zero global side effects, tree-shakeable.
4. **Progressive & Selective Island Hydration**: Extend `hydrateIslands()` to recognize `data-vwf-hydrate="load|idle|visible|interaction|media"` and `data-vwf-media`, with graceful fallbacks when `requestIdleCallback`, `IntersectionObserver`, or `matchMedia` are unavailable, and guaranteed listener/timer/observer cancellation on `unmount()`.
5. **Security & Bounds Hardening**: Clamp non-finite `maxDepth` in `renderViewToString()` and `renderViewToStream()`; escape `\u2028`/`\u2029` and guard cyclic state in `renderValdevraPage()`, and neutralize `</style>` breakouts inside inline styles.
6. **Lightweight Virtualization & Tree Diagnostics**: Export pure `computeVirtualWindow()` (clamped non-finite inputs) and cycle/depth-safe `inspectRenderTree()` returning structural counts and actionable diagnostics (e.g. unkeyed `<For>`, `<img>` missing `alt`).

## 3. Consequences
Zero new external dependencies, zero mandatory VDOM overhead, full backwards compatibility with `ADR-032` and existing `@valdevra/core/view` consumers, and concrete resolution of SVG rendering, form property drift, event modifier, SSR page breakout, and eager-only island hydration gaps.
