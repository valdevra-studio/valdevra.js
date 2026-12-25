# Valdevra.js (`VWF`) — Hierarchical PRO Component Tree (`79` Nodes)

**Last synchronized:** `2026-12-25` (`ADR-249`)  
**Source Hierarchy:** `Framework -> Domain (38) -> Subsystem / Component (79) -> Subcomponents` (`COMPONENT_TREE_DEFINITIONS` in `src/valdevra/analytics/registry.ts`)

## 1. Rollup Maturity Distribution

| Category | Node Count | `PRO-5` | `PRO-4` | `PRO-3`..`PRO-0` | Parent Domain(s) |
| --- | ---: | ---: | ---: | ---: | --- |
| **Core Rendering & Runtime Primitives** | `12` | `10` | `2` | `0` | `DOM-05`, `DOM-06`, `DOM-12`, `DOM-18` |
| **Core Native UI Components (`@valdevra/core/view` + `/ui`)** | `21` | `0` | `21` | `0` | `DOM-05` |
| **Pro Native UI Components (`@valdevra/core/ui`)** | `46` | `0` | `46` | `0` | `DOM-05` |
| **Total Tracked Nodes** | **`79`** | **`10`** | **`69`** | **`0`** | `PRO-5 (10)` · `PRO-4 (69)` |

## 2. Core Rendering & Infrastructure Tree (`12` Nodes)

| Node ID | Parent | Export Package | Subcomponents / Capabilities | PRO Level | Readiness % |
| --- | --- | --- | --- | --- | ---: |
| `CMP-RND-VNODE` | `DOM-06` | `@valdevra/core/view` | `VwfVNode`, `SVG_NAMESPACE`, `MATHML_NAMESPACE`, `foreignObject` | `PRO-5` | `100%` |
| `CMP-RND-COMPONENT` | `DOM-05` | `@valdevra/core/view` | `defineComponent`, `memoComponent`, `Slot`, `useSlots`, `useId`, `createContext`, `onMount`, `onCleanup` | `PRO-5` | `100%` |
| `CMP-RND-CONTROL` | `DOM-06` | `@valdevra/core/view` | `Show`, `For` (LIS keyed diff), `Dynamic`, `Portal`, `Suspense`, `ErrorBoundary`, `lazyComponent`, `onErrorCaptured` | `PRO-5` | `100%` |
| `CMP-RND-SCHEDULER` | `DOM-06` | `@valdevra/core/view` | `createRenderer`, `createRenderHost`, `createRenderScheduler`, `batch/transaction`, `clear()` | `PRO-5` | `100%` |
| `CMP-RND-HYDRATION` | `DOM-12` | `@valdevra/core/view` | `mountView`, `hydrateView`, `hydrateIslands` (`load`/`idle`/`visible`/`interaction`/`media`) | `PRO-5` | `100%` |
| `CMP-RND-SSR` | `DOM-12` | `@valdevra/core/view` + `@valdevra/server` | `renderViewToString`, `renderValdevraPage`, `renderSsrDocument`, `RenderCache`, `RFC9110 ETag 304` | `PRO-5` | `100%` |
| `CMP-RND-STREAMING` | `DOM-12` | `@valdevra/core/view` + `@valdevra/server` | `renderViewToStream`, `renderStreamingSsr`, `createSseStream`, `buildPreloadLinks` | `PRO-5` | `100%` |
| `CMP-RND-STATIC` | `DOM-12` | `@valdevra/server` | `defineStaticRoute`, `buildStaticSite`, `createIsrEngine`, `revalidateTag` | `PRO-5` | `100%` |
| `CMP-RND-RSC` | `DOM-12` | `@valdevra/server` + `@valdevra/react` | `rscElement`, `rscSuspense`, `renderRscFlightStream`, `createRscHandler`, `ValdevraRscOutlet`, `callRscAction` | `PRO-5` | `100%` |
| `CMP-RND-INTEROP` | `DOM-06` | `@valdevra/core/view` | `defineCustomElement`, `runViewTransition`, `dedupeRenderResources`, `auditRenderTreeA11y`, `createRenderDiagnosticsSession` | `PRO-4` | `85%` |
| `CMP-RND-VIRTUAL` | `DOM-06` | `@valdevra/core/view` | `computeVirtualWindow`, `inspectRenderTree` | `PRO-4` | `100%` |
| `CMP-RND-HTML` | `DOM-18` | `src/valdevra/htmlInternals.ts` | `escapeHtmlText`, `escapeHtmlAttr`, `escapeJsonForScript`, `isSafeCspNonce`, `hasHttpUserinfo`, `UNSAFE_KEYS` | `PRO-5` | `100%` |

## 3. Native UI Component Subtree (`CMP-UI-CORE-01..21` & `CMP-UI-PRO-01..46`)

- **Core Nodes (`CMP-UI-CORE-01` .. `CMP-UI-CORE-21`):** Parent `DOM-05`, export `@valdevra/core/view` + `@valdevra/core/ui`, subcomponents `.render` / `.a11y` / `.keyboard/events`, `functional=100%`, `proMaturity=PRO-4`, `readinessPct=77.5%` (open gate: manual assistive screen-reader / Firefox / WebKit matrix).
- **Pro Nodes (`CMP-UI-PRO-01` .. `CMP-UI-PRO-46`):** Parent `DOM-05`, export `@valdevra/core/ui`, subcomponents `.render` / `.a11y` / `.controls`, `functional=100%`, `proMaturity=PRO-4`, `readinessPct=77.5%` (open gate: manual assistive screen-reader / Firefox / WebKit matrix).

Inspect live per-node breakdowns interactively in **Pro Studio -> `PRO Analytics` -> `Components (79)`** or via `GET /api/valdevra/analytics/overview`.
