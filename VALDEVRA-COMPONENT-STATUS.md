# Valdevra.js (`VWF`) — Component Status & Native UI Reconciliation

**Last synchronized:** `2026-12-25` (`ADR-250`)  
**Canonical Registry:** [VALDEVRA-COMPONENT-INVENTORY.md](./VALDEVRA-COMPONENT-INVENTORY.md) | [docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md](./docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md)  
**Machine Source:** `src/valdevra/analytics/registry.ts` (`COMPONENT_TREE_DEFINITIONS`)

## 1. Reconciled Component Totals

| Classification | Source Module(s) | Export Package | Count | Functional % | PRO Maturity |
| --- | --- | --- | ---: | ---: | --- |
| **Core Native UI Components** | `src/valdevra/viewComponents.ts` | `@valdevra/core/view` & `@valdevra/core/ui` | `21` | `100%` | `PRO-4` (`77.5%`) |
| **Pro Native UI Components** | `src/valdevra/viewProComponents.ts` | `@valdevra/core/ui` | `46` | `100%` | `PRO-4` (`77.5%`) |
| **Total Native UI Components** | `viewComponents.ts` + `viewProComponents.ts` | `@valdevra/core/ui` | **`67`** | **`100%`** | **`PRO-4`** |
| **Core Rendering & Infra Nodes** | `src/valdevra/{view,viewInterop,ssr,streaming,staticRender,rsc,htmlInternals}.ts` | `@valdevra/core/view`, `@valdevra/server`, `@valdevra/react` | `12` | `100%` | `PRO-4` (`2`) / `PRO-5` (`10`) |
| **Total Tracked Tree Nodes** | `COMPONENT_TREE_DEFINITIONS` | All framework packages | **`79`** | **`100%`** | `10 PRO-5`, `69 PRO-4` |

> **Why UI components sit at `PRO-4` (`77.5%`) despite `100%` functional completeness:**  
> All 67 components pass JSDOM/Node unit tests (`packages/core/src/core.test.ts`), Chromium automated UI checks, and ARIA attribute checks. Full `PRO-5` status is explicitly gated on cross-browser (Firefox/WebKit) visual sweeps and manual assistive screen-reader testing (`REQ-05-PRO`).

## 2. Core UI Components (21 — `@valdevra/core/view` + `@valdevra/core/ui`)

All 21 core accessible components are implemented, SSR-compatible, unit-tested, and zero-React:
`VisuallyHidden`, `LiveRegion`, `VirtualList`, `Tabs`, `Accordion`, `Dialog`, `ToastRegion`, `Switch`, `ProgressBar`, `Breadcrumb`, `Pagination`, `DataTable`, `DropdownMenu`, `Alert`, `Skeleton`, `Tooltip`, `Drawer`, `Combobox`, `Checkbox`, `RadioGroup`, `Select`.

## 3. Pro UI Components (46 — `@valdevra/core/ui`)

All 46 Pro components are implemented, SSR-compatible, unit-tested, and zero-React:
`Badge`, `Card`, `Avatar`, `Textarea`, `Slider`, `Popover`, `Separator`, `Collapsible`, `NumberInput`, `TagInput`, `Stepper`, `EmptyState`, `CopyButton`, `Rating`, `CommandList`, `SplitPane`, `SegmentedControl`, `StatCard`, `Timeline`, `FileDropzone`, `PasswordInput`, `Kbd`, `Banner`, `AvatarGroup`, `CodeBlock`, `TreeView`, `DescriptionList`, `FilterChips`, `ColorSwatchPicker`, `MeterBar`, `PinInput`, `Sparkline`, `InlineAlert`, `ToggleButton`, `SearchField`, `KeyValueEditor`, `ProgressRing`, `MultiSelect`, `Checklist`, `StatusDot`, `JsonViewer`, `SkipLink`, `Spinner`, `TimeAgo`, `ScrollArea`, `ConfirmDialog`.

## 4. Core Rendering Primitives & Companion Modules (12 Tracked Subsystem Nodes)

| Node ID | Module / Capability | Export Package | Functional | PRO Maturity |
| --- | --- | --- | --- | --- |
| `CMP-RND-VNODE` | Element Representation & Namespaces (`h`, `Fragment`, `SVG/MathML`) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-COMPONENT` | Component Contract (`defineComponent`, `memoComponent`, `Slot`, `useId`, Context) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-CONTROL` | Control Flow & Recovery (`Show`, LIS `For`, `Dynamic`, `Portal`, `Suspense`, `ErrorBoundary`) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-SCHEDULER` | Renderer Coordinator, Host Adapter & Priority Scheduler (`viewInterop.ts`) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-HYDRATION` | Client Mounting, Hydration & 5-Strategy Progressive Islands (`view.ts`) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-SSR` | Buffered SSR & Document Rendering (`ssr.ts`, `RenderCache`, `RFC9110 ETag`) | `@valdevra/core/view` + `@valdevra/server` | `100%` | `PRO-5` |
| `CMP-RND-STREAMING` | Streaming SSR & Backpressure SSE (`streaming.ts`) | `@valdevra/core/view` + `@valdevra/server` | `100%` | `PRO-5` |
| `CMP-RND-STATIC` | SSG Build & Epoch-Fenced ISR (`staticRender.ts`) | `@valdevra/server` | `100%` | `PRO-5` |
| `CMP-RND-RSC` | React Server Components Flight Wire (`rsc.ts`, `rscClient.tsx`) | `@valdevra/server` + `@valdevra/react` | `100%` | `PRO-5` |
| `CMP-RND-INTEROP` | Custom Elements, View Transitions & Diagnostics (`viewInterop.ts`) | `@valdevra/core/view` | `100%` | `PRO-4` |
| `CMP-RND-VIRTUAL` | Virtual Window Calculator & Render Tree Inspector (`view.ts`) | `@valdevra/core/view` | `100%` | `PRO-4` |
| `CMP-RND-HTML` | Centralized HTML Escaping & Security Internals (`htmlInternals.ts`) | internal leaf | `100%` | `PRO-5` |

## 5. Rendering Feature Checklist Alignment

- `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md` records **`177/177`** verified rendering specification rows.
- `createAnalyticsDashboardService()` verifies `totalNativeUiComponents === 67`, `coreUiComponents === 21`, `proUiComponents === 46`, and `coreRenderingPrimitives === 12` at runtime and in `src/valdevra/analytics/analytics.test.ts`.
