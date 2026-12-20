# Valdevra.js Rendering Architecture

Valdevra.js ships an independent, zero-dependency, hybrid rendering engine in `@valdevra/core/view` (`src/valdevra/view.ts`) paired with server/edge modules in `@valdevra/server` (`src/valdevra/{ssr,streaming,staticRender,rsc}.ts`) and reactive primitives in `@valdevra/core/signals` (`src/valdevra/signals.ts`).

## Core Design Principles
- **Native Independence**: Zero mandatory UI framework dependency. `@valdevra/react` is strictly optional.
- **Hybrid Fine-Grained Reactivity**: Lightweight element descriptors (`ValdevraElement`) drive both SSR HTML generation and direct DOM mounting; reactive text nodes, attributes, classes, styles, and form properties bind directly to Push-Pull DAG signals (`effect()`), bypassing full-tree VDOM diffing.
- **Keyed LIS Reconciliation**: `<For>` tracks list entries by stable keys and minimizes `insertBefore` DOM moves via Longest Increasing Subsequence (`O(n log n)`).
- **Platform Host Abstraction**: `RenderHostAdapter` (`createRenderHost()`) and `DomDocumentAdapter` (with optional `createElementNS()`) separate rendering logic from browser DOM globals, supporting HTML, SVG (`http://www.w3.org/2000/svg`), MathML (`http://www.w3.org/1998/Math/MathML`), and `<foreignObject>` transitions.
- **Progressive Hydration**: `hydrateView()` adopts existing SSR markup non-destructively (markerless or comment-marked) and reports/recovers mismatches (`HydrationMismatchInfo`). `hydrateIslands()` supports eager (`load`) and progressive (`idle`, `visible`, `interaction`, `media`) activation with full unmount cancellation.
- **Priority Scheduling**: `createRenderScheduler()` coordinates deduplicated `'sync'`, `'microtask'`, `'frame'`, and `'idle'` render tasks without hidden global queues.
- **Security by Default**: Context-aware HTML/attribute escaping, inline `on*` string rejection, unsafe URL scheme filtering (`javascript:`, `vbscript:`, non-image `data:`), prototype-polluting key stripping, CSP `nonce` propagation, `\u2028`/`\u2029`/cyclic JSON state protection, and `</style>` neutralization.
- **Diagnostics & Windowing**: `MountStats` records runtime DOM/hydration metrics, `inspectRenderTree()` provides cycle-safe structural inspection and dev warnings, and `computeVirtualWindow()` enables large-list windowing without imposing overhead on ordinary lists.

## Module Map
| Layer | Module | Responsibility |
| --- | --- | --- |
| Core View, DOM, Host, Scheduler, Hydration, Diagnostics | `src/valdevra/view.ts` (`@valdevra/core/view`) | Elements, components, slots, context, lifecycle, LIS `<For>`, `Portal`, `ErrorBoundary`, `Suspense`, shared SSR string/stream renderer, `createRenderHost()`, `createRenderScheduler()`, `hydrateView()`, progressive `hydrateIslands()`, `computeVirtualWindow()`, `inspectRenderTree()` |
| View Interop, Transitions & Diagnostics Session | `src/valdevra/viewInterop.ts` (`@valdevra/core/view`) | `defineCustomElement()`, `isValidCustomElementTag()`, `runViewTransition()`, `createRenderDiagnosticsSession()` |
| Signals Kernel | `src/valdevra/signals.ts` (`@valdevra/core/signals`) | Push-Pull DAG, `signal()`, `computed()`, `effect()`, `batch()`, `effectScope()` |
| SSR Document & Cache | `src/valdevra/ssr.ts` (`@valdevra/server`) | `renderSsrDocument()`, `escapeHtml()`, `createRenderCache()`, `mountEndpoints()` |
| Streaming SSR & SSE | `src/valdevra/streaming.ts` (`@valdevra/server`) | `renderStreamingSsr()`, `defineIsland()`, `buildPreloadLinks()`, `createSseStream()` |
| Static Generation & ISR | `src/valdevra/staticRender.ts` (`@valdevra/server`) | `defineStaticRoute()`, `buildStaticSite()`, `createIsrEngine()` |
| Server Components (RSC) | `src/valdevra/rsc.ts` (`@valdevra/server`) | `defineClientReference()`, `renderRscFlightStream()`, `createRscHandler()` |
| Compiler Integration | `src/valdevra/compiler.ts` (`@valdevra/core/compiler`) | `<vwf-template>` lowering, lexical masking, static hoisting, VLQ source maps |
| Optional React Bridge | `src/valdevra/react.tsx` (`@valdevra/react`) | Optional interoperability hooks & `ValdevraIsland` |

## Documentation Index
- [Rendering Core](./RENDERING-CORE.md) · [Component Rendering](./COMPONENT-RENDERING.md) · [Rendering Primitives](./RENDERING-PRIMITIVES.md)
- [Reactive Rendering](./REACTIVE-RENDERING.md) · [DOM Rendering](./DOM-RENDERING.md) · [Hydration](./HYDRATION.md)
- [Server Rendering](./SERVER-RENDERING.md) · [Static Rendering](./STATIC-RENDERING.md) · [Streaming](./STREAMING.md)
- [Async Rendering](./ASYNC-RENDERING.md) · [Error Recovery](./ERROR-RECOVERY.md) · [Rendering Security](./RENDERING-SECURITY.md)
- [Rendering Performance](./RENDERING-PERFORMANCE.md) · [Rendering Testing](./RENDERING-TESTING.md) · [Rendering API Reference](./RENDERING-API.md)
- [Rendering Implementation Status](./RENDERING-IMPLEMENTATION-STATUS.md)
