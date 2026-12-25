# Valdevra.js (`VWF`) — Component Status & Native UI Reconciliation

**Last synchronized:** `2026-12-25` (`ADR-244`)  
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
| `CMP-RND-KERNEL` | Native Kernel Lifecycle & Extension System (`runtime.ts`) | `@valdevra/core/runtime` | `100%` | `PRO-5` |
| `CMP-RND-SIGNALS` | Push-Pull Signals DAG & Effect Scopes (`signals.ts`) | `@valdevra/core/signals` | `100%` | `PRO-5` |
| `CMP-RND-ENGINE` | Native DOM/SVG/MathML Renderer & Host (`view.ts`) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-FOR` | Keyed LIS List Reconciliation (`For`, `Show`, `Dynamic`) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-PORTAL` | Declarative Portals & Error Boundaries | `@valdevra/core/view` | `100%` | `PRO-4` |
| `CMP-RND-HYDRATE` | Non-destructive Hydration & Island Activation | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-SSR` | Buffered SSR & Streaming HTML (`ssr.ts`, `streaming.ts`) | `@valdevra/server` | `100%` | `PRO-5` |
| `CMP-RND-STATIC` | SSG Build & Epoch-Fenced ISR (`staticRender.ts`) | `@valdevra/server` | `100%` | `PRO-5` |
| `CMP-RND-RSC` | React Server Components Flight Wire (`rsc.ts`, `rscClient.tsx`) | `@valdevra/server` + `@valdevra/react` | `100%` | `PRO-5` |
| `CMP-RND-INTEROP` | Custom Elements, View Transitions & Diagnostics (`viewInterop.ts`) | `@valdevra/core/view` | `100%` | `PRO-4` |
| `CMP-RND-VIRTUAL` | Virtual Window Calculator & Inspector (`view.ts`) | `@valdevra/core/view` | `100%` | `PRO-5` |
| `CMP-RND-HTML` | Centralized HTML Escaping & Security Internals (`htmlInternals.ts`) | internal leaf | `100%` | `PRO-5` |

## 5. Rendering Feature Checklist Alignment

- `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md` records **`176/176`** verified rendering specification rows.
- `createAnalyticsDashboardService()` verifies `totalNativeUiComponents === 67`, `coreUiComponents === 21`, `proUiComponents === 46`, and `coreRenderingPrimitives === 12` at runtime and in `src/valdevra/analytics/analytics.test.ts`.
