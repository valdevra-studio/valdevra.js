# Valdevra.js Rendering Engine — Gap Analysis

- **Date**: 2026-12-22
- **Scope**: Master Rendering Specification (`Phases R1–R14`) vs. actual repository evidence (**synced through `ADR-122`**)
- **Implementation Completion**: **100%** (14/14 roadmap phases `R1–R14` and 77/77 rendering status rows `VERIFIED`; optional markerless multi-sibling boundary heuristics noted in Section 4)
- **Classification Legend**: `VERIFIED` | `PARTIAL` | `EXPERIMENTAL` | `DOCUMENTATION-ONLY` | `PLANNED` | `MISSING` | `UNKNOWN`

> For the authoritative live implementation matrix, see [`docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`](./docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md).

## 1. Existing Rendering Subsystem Inventory

| Subsystem Area | Existing Package / File(s) | Status | Verified Capabilities |
| --- | --- | --- | --- |
| Core View Elements & Symbols | `src/valdevra/view.ts` (`@valdevra/core/view`, `@valdevra/core`) | `VERIFIED` | `VWF_ELEMENT`, `VWF_FRAGMENT`, `VWF_COMPONENT`, `VWF_FOR`, `VWF_PORTAL`, `VWF_MEMO`, `h()`, `Fragment`, `isValdevraElement()`, `normalizeChildren()` |
| Component Definitions & Composition | `src/valdevra/view.ts` | `VERIFIED` | `defineComponent()`, `memoComponent()`, `shallowEqualProps()`, `createComponentContext()`, `provideContext()`, `useComponentContext()`, `useSlots()`, `Slot`, `useId()`, `createRef()`, `propsSchema`, `defaultProps`, `island` |
| Lifecycle Hooks & Error Capture | `src/valdevra/view.ts` | `VERIFIED` | `onMount()` (frame-restored `ADR-106`), `onCleanup()` (flushed on render throw `ADR-116`), `onErrorCaptured()`, reactive `ErrorBoundary` (`reset()`, `resetKeys`, `onReset`, initial fallback forwarding `ADR-111`) |
| Control Flow & Portals | `src/valdevra/view.ts` | `VERIFIED` | `Show` (zero-remount static + `keyed` + marked SSR hydration `ADR-116`), `For` (keyed LIS reconciliation + fallback + duplicate key disambiguation), `Dynamic`, reactive `Portal` (`mountPortalRegion`), `lazyComponent()` (`retries`/`retryDelayMs`/`timeoutMs`/`.reset()`), `Suspense` (epoch fence, `onPending`/`onResolve`, `timeoutMs`) |
| Reactive Rendering Integration | `src/valdevra/signals.ts`, `src/valdevra/view.ts` | `VERIFIED` | Push-Pull DAG signals (`STATE_CLEAN`/`CHECK`/`DIRTY`), `effectScope()`, fine-grained text/attribute effects, context & SVG/MathML namespace restoration across all 5 reactive regions (`withRestoredContexts`, `ADR-103`) |
| Server-Side Rendering (View + Document) | `src/valdevra/view.ts`, `src/valdevra/ssr.ts` | `VERIFIED` | `renderViewToString()`, `renderValdevraPage()`, `renderSsrDocument({ lang, nonce, headTags })`, `escapeHtml()`, `RenderCache`, `maxDepth` clamp, `\u2028`/`\u2029`/`</style>` hardening, `#hash` stripping |
| Streaming SSR & SSE | `src/valdevra/view.ts`, `src/valdevra/streaming.ts` | `VERIFIED` | `renderViewToStream()`, `renderStreamingSsr({ lang, nonce, headTags })`, `defineIsland()`, `buildPreloadLinks({ nonce })` (header-delimiter hardened), `formatSseFrame()`, `createSseStream()` |
| Static Generation & ISR | `src/valdevra/staticRender.ts` | `VERIFIED` | `defineStaticRoute({ lang, nonce, headTags, idPrefix, maxDepth, hydrationMarkers })`, `buildStaticSite()`, `createIsrEngine()` (single-flight + epoch fence + `HEAD` parity + ETag `304`) |
| Server/Client Component Boundaries (RSC) | `src/valdevra/rsc.ts` | `VERIFIED` | `defineClientReference()`, `rscElement()`, `rscSuspense()`, `renderRscFlightStream()` (depth/cycle/Unicode hardened), `defineServerAction()`, `createRscHandler()` |
| Hydration & Progressive Islands | `src/valdevra/view.ts` | `VERIFIED` | Non-destructive `hydrateView()` (markerless + marker-annotated, `marker-missing` mismatch reporting), `HydrationMismatchInfo`, `hydrateIslands()` (`load`/`idle`/`visible`/`interaction`/`media`, safe JSON `STATE_SERIALIZATION_ERROR`) |
| DOM Host & Platform Abstraction | `src/valdevra/view.ts`, `src/valdevra/viewInterop.ts` | `VERIFIED` | `RenderHostAdapter`, `createRenderHost()`, `SVG_NAMESPACE`/`MATHML_NAMESPACE` `createElementNS()`, `createRenderer()` coordinator, `defineCustomElement({ host })` |
| Form Element Property Sync | `src/valdevra/view.ts`, `src/valdevra/form.ts` | `VERIFIED` | Syncs `value`, `checked`, `selected`, `disabled`, `multiple`, clears stale `value`, controlled `input.value` caret stability |
| Event Infrastructure | `src/valdevra/view.ts` | `VERIFIED` | Function `on*` listeners, `ViewEventBinding<T>` (`capture`, `once`, `passive`) with option-aware cleanup, blocks inline string `on*` |
| Update Scheduler | `src/valdevra/view.ts`, `src/valdevra/signals.ts` | `VERIFIED` | `batch()`, `createRenderScheduler()` (`sync | microtask | frame | idle`), deduplication, cancellation, stats |
| Virtualized Rendering | `src/valdevra/view.ts` | `VERIFIED` | `computeVirtualWindow()` pure visible-range calculator |
| Rendering Diagnostics / Tree Inspector | `src/valdevra/view.ts`, `src/valdevra/viewInterop.ts` | `VERIFIED` | `MountStats`, `createRenderDiagnosticsSession()`, `inspectRenderTree()` (`Fragment`/`For`/`Portal`/`ErrorBoundary`/`Suspense`), 17-rule static WAI-ARIA 1.2 `auditRenderTreeA11y()` (`ADR-102`) |
| Opt-In Native UI Component Library (`@valdevra/core/ui`) | `src/valdevra/viewComponents.ts`, `src/valdevra/viewProComponents.ts` | `VERIFIED` | 62 zero-dependency WAI-ARIA 1.2 UI components (`Tabs`, `Dialog`, `Drawer`, `DataTable`, `Combobox`, `Sparkline`, `ProgressRing`, `MultiSelect` w/ Arrow/Home/End/Escape nav, `Checklist`, `StatusDot`, `JsonViewer`, etc.); verified in `pack:check` ESM/browser/CJS (`ADR-092`–`ADR-105`) |
| Compiler & Template Integration | `src/valdevra/compiler.ts` | `VERIFIED` | `<vwf-template>` lowering, lexical masking, tree-shake internal-ref guard, hardened `createLiveReloadScript({ nonce })` & `$`-safe `injectLiveReloadHtml()` |
| Router / Data / Styling / Security Integration | `src/valdevra/{router,data,styles,security,seoA11y}.ts` | `VERIFIED` | Typed routing, layouts, SafeWire `$vwf: 1`, scoped CSS/tokens/SRI, CSP/HTML sanitization, resource hint coordination (`dedupeRenderResources`, `renderResourceHintTags`), WCAG/SEO audits |
| Optional React Adapter | `src/valdevra/react.tsx` (`@valdevra/react`) | `VERIFIED` | Optional React hooks (`useSignal`, `useComputed`, `useForm`, `useDataQuery`, `useServerAction`, `ValdevraIsland`) — zero mandatory dependency in `@valdevra/core` |
| Dedicated Rendering Docs (`docs/rendering/*`) | `docs/rendering/*.md` (17/17 guides) | `VERIFIED` | Architecture, status, contracts, SSR/streaming/ISR, hydration, security, testing, troubleshooting guides verified via `npm run docs:check` |

## 2. Architectural Strengths
1. **Zero-dependency independence**: `@valdevra/core/view` compiles to lightweight browser ESM with `0` external runtime dependencies, zero React, and zero `node:*` imports.
2. **Unified reactive core**: Direct fine-grained Push-Pull DAG bindings eliminate virtual-DOM full-tree diffing overhead for reactive text and attribute mutations.
3. **Keyed LIS reconciliation**: `<For>` computes Longest Increasing Subsequence moves (`O(n log n)`) to preserve DOM node identity.
4. **Non-destructive hydration**: `hydrateView()` adopts existing SSR nodes in-place across clean markerless HTML, explicit comment markers, and streamed `vwf-b-*` Suspense placeholders.
5. **Defense-in-depth security**: Inline `on*` handlers, unsafe URL schemes (`javascript:`, `vbscript:`, non-image & SVG `data:`), protocol-relative `//` resource hints, HTTP `Link` delimiter injection, `\u2028`/`\u2029`/`</style>`/`</script>` breakouts, and `__proto__`/`constructor`/`prototype` prop keys are blocked consistently.

## 3. Historical Gaps (Closed in `ADR-059`–`ADR-122`)
1. **SVG & MathML namespace creation & reactive restoration** — Closed (`ADR-059`, `ADR-103` `withRestoredContexts()` preserving `namespaceStack` across all 5 reactive regions).
2. **Form DOM property sync** — Closed (`ADR-059`, `ADR-060`, `ADR-078` draft exclusion & cleanup, `ADR-115` manual error preservation & non-integer `fieldArray` guards).
3. **Event listener options (`capture`, `once`, `passive`)** — Closed (`ADR-059`, `ADR-060`).
4. **Progressive/selective island hydration** — Closed (`ADR-059`, `ADR-060`, `ADR-074` safe JSON serialization).
5. **SSR/streaming/static document, RSC & security parity** — Closed (`ADR-068`–`ADR-075`, `ADR-083`, `ADR-111`–`ADR-112`, `ADR-122` SVG data URI/bare `on`/weak ETag/streaming timeout/SSE header/enqueue cleanup/RSC enqueue cleanup/CSP nonce/Bearer/tag sanitization/timestamp clamping).
6. **Host adapter, scheduler, virtualization, tree inspector & a11y/SEO/style/i18n audits** — Closed (`ADR-059`, `ADR-068`, `ADR-071`, `ADR-074`, `ADR-076`, `ADR-077`, `ADR-102` 17-rule WAI-ARIA 1.2 audit, `ADR-114` DI/i18n/robots/a11y nesting, `ADR-119` viewInterop resource security/dedupe/a11y/diagnostics).
7. **Core runtime, signals, store, DI, validator, middleware, adapters, config, governance, telemetry, env, edge HTTP, auth, storage, repository, router, data, realtime, workflow, jobs, tenancy, artifacts, cloud artifacts, OpenAPI, GraphQL, compiler, deployers, sandbox, CLI preview, RSC, streaming SSE, static/ISR & AI protocol/tool/HITL/OpenAPI/SSE/resilience/RAG/guardrail hardening** — Closed (`ADR-079`–`ADR-091`, `ADR-113` `watch`/`mutate`/vendor prefix/srcset, `ADR-115` form/router, `ADR-117`–`ADR-118` data layer prototype-safe props/NDJSON/stream abort/epoch fencing/idle rollback/wire parity).
8. **Opt-in zero-dependency WAI-ARIA 1.2 UI component library, packed subpath parity & pro core primitives** — Closed (`ADR-092`–`ADR-110`, 62 native components on `@valdevra/core/ui`; `ADR-116` zero-remount `Show`, reactive `Portal`, resilient `lazyComponent`, `ErrorBoundary` `resetKeys`/`onReset`, `Suspense` epoch fence/`timeoutMs`, safe slots & cleanup-on-throw; `ADR-120`–`ADR-121` `Tabs`/`DropdownMenu`/`Combobox`/`Dialog` & `viewProComponents` Escape isolation, selector escaping, roving `tabindex` fallback, avatar URL/prototype-key guards, `CopyButton` dispose fence & headless DOM safety).
9. **Dedicated rendering documentation suite** — Closed (`docs/rendering/*.md`, 17/17 guides).

## 4. Residual Architectural Notes
- **Markerless multi-sibling `<For>` / `<ErrorBoundary>` / `<Suspense>` hydration**: Markerless SSR omits comment boundaries, so `hydrateSlice()` falls back to heuristic slicing (1 root node per `<For>` item; remaining sibling slice for markerless `ErrorBoundary`/`Suspense`). Applications mixing sibling elements after boundaries should enable `hydrationMarkers: true` (supported across `renderViewToString`, `renderViewToStream`, `renderValdevraPage`, `createRenderer().renderPage`, and `StaticRouteDefinition` as of `ADR-074`).
- **Keep `@valdevra/core/view` lean**: Zero external runtime dependencies and zero mandatory React/Node leaks remain enforced by workspace tests and packaging checks.

