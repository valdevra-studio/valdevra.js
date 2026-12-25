# Valdevra.js (`VWF`) — Hierarchical PRO Component Tree (`79` Nodes)

**Last synchronized:** `2026-12-25` (`ADR-244`)  
**Source Hierarchy:** `Framework -> Domain (38) -> Subsystem / Component (79) -> Subcomponents` (`COMPONENT_TREE_DEFINITIONS` in `src/valdevra/analytics/registry.ts`)

## 1. Rollup Maturity Distribution

| Category | Node Count | `PRO-5` | `PRO-4` | `PRO-3`..`PRO-0` | Parent Domain(s) |
| --- | ---: | ---: | ---: | ---: | --- |
| **Core Rendering & Runtime Primitives** | `12` | `10` | `2` | `0` | `DOM-04`, `DOM-06`, `DOM-07`, `DOM-12`, `DOM-18` |
| **Core Native UI Components (`@valdevra/core/view` + `/ui`)** | `21` | `0` | `21` | `0` | `DOM-05` |
| **Pro Native UI Components (`@valdevra/core/ui`)** | `46` | `0` | `46` | `0` | `DOM-05` |
| **Total Tracked Nodes** | **`79`** | **`10`** | **`69`** | **`0`** | `PRO-5 (10)` · `PRO-4 (69)` |

## 2. Core Rendering & Infrastructure Tree (`12` Nodes)

| Node ID | Parent | Export Package | Subcomponents / Capabilities | PRO Level | Readiness % |
| --- | --- | --- | --- | --- | ---: |
| `CMP-RND-KERNEL` | `DOM-04` | `@valdevra/core/runtime` | `createValdevraApp`, `createContainer`, Extension Points, Health Probes | `PRO-5` | `100%` |
| `CMP-RND-SIGNALS` | `DOM-07` | `@valdevra/core/signals` | `signal`, `computed`, `effect`, `effectScope`, `createSelector`, Proxies | `PRO-5` | `100%` |
| `CMP-RND-ENGINE` | `DOM-06` | `@valdevra/core/view` | `h`, `mountView`, `defineComponent`, `SVG/MathML` NS, DOM Binding | `PRO-5` | `100%` |
| `CMP-RND-FOR` | `DOM-06` | `@valdevra/core/view` | `For` (LIS keyed diff), `Show`, `Dynamic` | `PRO-5` | `100%` |
| `CMP-RND-PORTAL` | `DOM-06` | `@valdevra/core/view` | `Portal`, `ErrorBoundary`, `SuspenseBoundary` (manual AT stacking open) | `PRO-4` | `77.5%` |
| `CMP-RND-HYDRATE` | `DOM-06` | `@valdevra/core/view` | `hydrateView`, `defineIsland`, `hydrateIslands` | `PRO-5` | `100%` |
| `CMP-RND-SSR` | `DOM-12` | `@valdevra/server` | `renderValdevraPage`, `renderStreamingSsr`, `<template>` Suspense | `PRO-5` | `100%` |
| `CMP-RND-STATIC` | `DOM-12` | `@valdevra/server` | `defineStaticRoute`, `buildStaticSite`, `createIsrEngine` | `PRO-5` | `100%` |
| `CMP-RND-RSC` | `DOM-12` | `@valdevra/server` + `@valdevra/react` | `rscElement`, `renderRscFlightStream`, `ValdevraRscOutlet`, `callRscAction` | `PRO-5` | `100%` |
| `CMP-RND-INTEROP` | `DOM-06` | `@valdevra/core/view` | `defineCustomElement`, `runViewTransition`, `auditRenderTreeA11y` | `PRO-4` | `88.8%` |
| `CMP-RND-VIRTUAL` | `DOM-06` | `@valdevra/core/view` | `computeVirtualWindow`, `inspectRenderTree` | `PRO-5` | `100%` |
| `CMP-RND-HTML` | `DOM-18` | `src/valdevra/htmlInternals.ts` | `escapeHtmlText`, `escapeHtmlAttr`, `escapeJsonForScript`, `UNSAFE_KEYS` | `PRO-5` | `100%` |

## 3. Native UI Component Subtree (`CMP-UI-CORE-01..21` & `CMP-UI-PRO-01..46`)

- **Core Nodes (`CMP-UI-CORE-01` .. `CMP-UI-CORE-21`):** Parent `DOM-05`, export `@valdevra/core/view` + `@valdevra/core/ui`, subcomponents `.render` / `.a11y` / `.keyboard/events`, `functional=100%`, `proMaturity=PRO-4`, `readinessPct=77.5%` (open gate: manual assistive screen-reader / Firefox / WebKit matrix).
- **Pro Nodes (`CMP-UI-PRO-01` .. `CMP-UI-PRO-46`):** Parent `DOM-05`, export `@valdevra/core/ui`, subcomponents `.render` / `.a11y` / `.controls`, `functional=100%`, `proMaturity=PRO-4`, `readinessPct=77.5%` (open gate: manual assistive screen-reader / Firefox / WebKit matrix).

Inspect live per-node breakdowns interactively in **Pro Studio -> `PRO Analytics` -> `Components (79)`** or via `GET /api/valdevra/analytics/overview`.
