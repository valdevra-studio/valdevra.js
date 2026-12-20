# Valdevra.js Rendering Engine — Gap Analysis

- **Date**: 2026-12-20
- **Scope**: Master Rendering Specification (`Phases R1–R14`) vs. actual repository evidence
- **Classification Legend**: `VERIFIED` | `PARTIAL` | `EXPERIMENTAL` | `DOCUMENTATION-ONLY` | `PLANNED` | `MISSING` | `UNKNOWN`

## 1. Existing Rendering Subsystem Inventory

| Subsystem Area | Existing Package / File(s) | Status | Verified Capabilities |
| --- | --- | --- | --- |
| Core View Elements & Symbols | `src/valdevra/view.ts` (`@valdevra/core/view`, `@valdevra/core`) | `VERIFIED` | `VWF_ELEMENT`, `VWF_FRAGMENT`, `VWF_COMPONENT`, `VWF_FOR`, `VWF_PORTAL`, `VWF_MEMO`, `h()`, `Fragment`, `isValdevraElement()`, `normalizeChildren()` |
| Component Definitions & Composition | `src/valdevra/view.ts` | `VERIFIED` | `defineComponent()`, `memoComponent()`, `shallowEqualProps()`, `createComponentContext()`, `provideContext()`, `useComponentContext()`, `useSlots()`, `Slot`, `useId()`, `createRef()`, `propsSchema`, `defaultProps`, `island` |
| Lifecycle Hooks & Error Capture | `src/valdevra/view.ts` | `VERIFIED` | `onMount()`, `onCleanup()`, `onErrorCaptured()`, reactive `ErrorBoundary` with `reset()` |
| Control Flow & Portals | `src/valdevra/view.ts` | `VERIFIED` | `Show`, `For` (keyed LIS reconciliation + fallback + duplicate key disambiguation), `Dynamic`, `Portal`, `lazyComponent()`, `Suspense` |
| Reactive Rendering Integration | `src/valdevra/signals.ts`, `src/valdevra/view.ts` | `VERIFIED` | Push-Pull DAG signals (`STATE_CLEAN`/`CHECK`/`DIRTY`), `effectScope()`, fine-grained text/attribute effects, context scope snapshot restoration (`withRestoredContexts`) |
| Server-Side Rendering (View + Document) | `src/valdevra/view.ts`, `src/valdevra/ssr.ts` | `PARTIAL` | `renderViewToString()`, `renderValdevraPage()`, `renderSsrDocument()`, `escapeHtml()`, `RenderCache` with weak ETag `304`; missing `NaN` `maxDepth` clamp & `\u2028`/`\u2029`/`</style>` breakout hardening in `renderValdevraPage()` |
| Streaming SSR & SSE | `src/valdevra/view.ts`, `src/valdevra/streaming.ts` | `VERIFIED` | `renderViewToStream()`, `renderStreamingSsr()`, `defineIsland()`, `buildPreloadLinks()`, `formatSseFrame()`, `createSseStream()` (`highWaterMark: 0` pull backpressure, `timeoutMs`, `AbortSignal`, CSP `nonce`) |
| Static Generation & ISR | `src/valdevra/staticRender.ts` | `VERIFIED` | `defineStaticRoute()`, `buildStaticSite()`, `createIsrEngine()` (single-flight + invalidation epoch fence + ETag `304`) |
| Server/Client Component Boundaries (RSC) | `src/valdevra/rsc.ts` | `VERIFIED` | `defineClientReference()`, `rscElement()`, `rscSuspense()`, `renderRscFlightStream()`, `defineServerAction()`, `createRscHandler()` |
| Hydration & Islands | `src/valdevra/view.ts` | `PARTIAL` | Non-destructive `hydrateView()` (markerless + marker-annotated), `HydrationMismatchInfo`, `recover`/`throw` strategies, `hydrateIslands()` (`auto`/`hydrate`/`remount`); **missing** selective/progressive triggers (`idle`, `visible`, `interaction`, `media`) |
| DOM Host & Platform Abstraction | `src/valdevra/view.ts` | `PARTIAL` | `DomDocumentAdapter` / `DomElementLike` / `DomTextLike`; **missing** `createRenderHost()` abstraction and `createElementNS()` for **SVG / MathML** namespaces |
| Form Element Property Sync | `src/valdevra/view.ts`, `src/valdevra/form.ts` | `PARTIAL` | Syncs `el.value` when setting `value` attribute; **missing** `checked`, `selected`, `disabled`, `multiple` DOM property sync and stale `value` clearing |
| Event Infrastructure | `src/valdevra/view.ts` | `PARTIAL` | Attaches/removes function `on*` listeners, blocks inline string `on*`; **missing** `AddEventListenerOptions` (`capture`, `once`, `passive`) event binding objects |
| Update Scheduler | `src/valdevra/signals.ts` | `PARTIAL` | Synchronous `batch()` + microtask `watch()` flush; **missing** dedicated `createRenderScheduler()` (priority queues `'sync'\|'microtask'\|'frame'\|'idle'`, deduplication, cancellation, stats) |
| Virtualized Rendering | *(none)* | `MISSING` | No windowed list/grid visible-range calculator |
| Rendering Diagnostics / Tree Inspector | `MountStats` (`src/valdevra/view.ts`) | `PARTIAL` | Tracks DOM creation/adoption/reuse/move/removal/update/disposer/error/mismatch counters; **missing** structured `inspectRenderTree()` static/dev inspector |
| Compiler & Template Integration | `src/valdevra/compiler.ts` | `VERIFIED` | `<vwf-template>` lowering, lexical masking, static hoisting, `'use server'`/`node:*` stripping, VLQ Source Map v3, incremental HMR compiler |
| Router / Data / Styling / Security Integration | `src/valdevra/{router,data,styles,security,seoA11y}.ts` | `VERIFIED` | Typed routing, layouts, SafeWire `$vwf: 1`, scoped CSS/tokens/SRI, CSP/HTML sanitization, WCAG/SEO audits & testing matchers |
| Optional React Adapter | `src/valdevra/react.tsx` (`@valdevra/react`) | `VERIFIED` | Optional React hooks (`useSignal`, `useComputed`, `useForm`, `useDataQuery`, `useServerAction`, `ValdevraIsland`) — zero mandatory dependency in `@valdevra/core` |
| Dedicated Rendering Docs (`docs/rendering/*`) | *(none)* | `MISSING` | Only `ADR-032`, `docs/TDR.md` (`TDR-034`), and `docs/CORE_SDK.md` existed prior to this phase |

## 2. Architectural Strengths
1. **Zero-dependency independence**: `@valdevra/core/view` compiles to lightweight browser ESM with `0` external runtime dependencies, zero React, and zero `node:*` imports.
2. **Unified reactive core**: Direct fine-grained Push-Pull DAG bindings eliminate virtual-DOM full-tree diffing overhead for reactive text and attribute mutations.
3. **Keyed LIS reconciliation**: `<For>` computes Longest Increasing Subsequence moves (`O(n log n)`) to preserve DOM node identity.
4. **Non-destructive hydration**: `hydrateView()` adopts existing SSR nodes in-place across both clean markerless HTML and explicit comment markers.
5. **Defense-in-depth security**: Inline `on*` string handlers, unsafe URL schemes (`javascript:`, `vbscript:`, non-image `data:`), and `__proto__`/`constructor`/`prototype` prop keys are blocked across both SSR and DOM paths.

## 3. Architectural Weaknesses & Concrete Gaps
1. **SVG & MathML rendering bug (P0)**: `createCoreDomEngine()` calls `doc.createElement(tag)` unconditionally without `createElementNS()` namespace tracking; real browsers cannot render `<svg>`/`<path>` elements created in the HTML namespace.
2. **Form DOM property drift (P1)**: `bindElementProps()` omits `checked`, `selected`, `disabled`, and `multiple` property sync and does not clear `el.value` on attribute removal.
3. **Event option gap (P1)**: No support for `capture`, `once`, or `passive` listener options (`AddEventListenerOptions`), needed for high-performance scroll/touch/delegation UX.
4. **Eager-only island hydration (P1)**: `hydrateIslands()` hydrates all `[data-vwf-island]` regions synchronously; it lacks progressive triggers (`load`, `idle`, `visible`, `interaction`, `media`) with unmount cancellation.
5. **SSR page serialization & depth bounds (P1)**: `renderViewToString()`/`renderViewToStream()` did not clamp non-finite `maxDepth`, and `renderValdevraPage()` did not escape `\u2028`/`\u2029`, cyclic state, or `</style>` breakouts.
6. **Missing host abstraction, priority scheduler, virtualization math & tree inspector (P2)**: Needed cleanly as lightweight, tree-shakeable pure exports inside `@valdevra/core/view`.

## 4. Recommended Architecture & Dependency Direction
- **Keep `@valdevra/core/view` (`src/valdevra/view.ts`) as the single native rendering module** (no duplicate rendering package or mandatory VDOM rewrite).
- Add minimal, tree-shakeable, zero-dependency contracts directly in `src/valdevra/view.ts` (re-exported by `@valdevra/core/view` and `@valdevra/core`):
  - `SVG_NAMESPACE`, `MATHML_NAMESPACE`, `resolveElementNamespace()`, `RenderHostAdapter`, `createRenderHost()`
  - Form property sync (`checked`, `selected`, `disabled`, `multiple`, cleared `value`)
  - `ViewEventBinding<T>` (`{ handler, capture?, once?, passive? }`)
  - `createRenderScheduler()` (`sync | microtask | frame | idle`)
  - Progressive `hydrateIslands()` (`data-vwf-hydrate="load|idle|visible|interaction|media"`, `data-vwf-media`)
  - `computeVirtualWindow()`
  - `inspectRenderTree()`
  - Hardened `renderViewToString()`, `renderViewToStream()`, and `renderValdevraPage()`
- **No new external dependencies.** Keep browser ESM entry and subpath budgets lean and verify with `npm run release:dry-run`.

## 5. Recommended Next Tasks
1. **Immediate (this turn — `ADR-059`)**: Implement R1/R2/R4/R5/R6/R9/R11/R12 targeted upgrades in `src/valdevra/view.ts`, add comprehensive unit & integration tests in `packages/core/src/core.test.ts`, and establish `docs/rendering/RENDERING-ARCHITECTURE.md` and `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`.
2. **Follow-up**: Real browser Playwright tests verifying SVG rendering, `passive` wheel events, progressive `visible`/`interaction` island hydration, and form `checked` sync; dedicated rendering micro-benchmarks against `benchmarks.ts`.
