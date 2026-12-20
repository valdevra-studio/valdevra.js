# Rendering API Reference

Summary of verified rendering exports across Valdevra packages.

## `@valdevra/core/view` (`src/valdevra/view.ts`)
- **Symbols & Elements**: `VWF_ELEMENT`, `VWF_FRAGMENT`, `VWF_COMPONENT`, `VWF_FOR`, `VWF_PORTAL`, `VWF_MEMO`, `h`, `Fragment`, `isValdevraElement`, `normalizeChildren`, `ValdevraViewError`.
- **Components & Hooks**: `defineComponent`, `memoComponent`, `shallowEqualProps`, `createComponentContext`, `provideContext`, `useComponentContext`, `useSlots`, `Slot`, `createRef`, `useId`, `onMount`, `onCleanup`, `onErrorCaptured`.
- **Control Flow & Async**: `Show`, `For`, `Dynamic`, `Portal`, `lazyComponent`, `Suspense`, `ErrorBoundary`.
- **Host & Namespaces**: `SVG_NAMESPACE`, `MATHML_NAMESPACE`, `resolveElementNamespace`, `createRenderHost`.
- **SSR & Streaming**: `renderViewToString`, `renderViewToStream`, `renderValdevraPage` (`maxDepth`, `idPrefix`).
- **DOM & Hydration**: `mountView`, `hydrateView`, `hydrateIslands` (accepting `document` or `host: RenderHostAdapter`).
- **Scheduling, Windowing & Diagnostics**: `createRenderScheduler`, `computeVirtualWindow`, `inspectRenderTree`.

## `@valdevra/core/view` Interop (`src/valdevra/viewInterop.ts`)
- `createRenderer` (unified host/document, SSR/streaming, `renderPage`, hydration, `transaction`/`batch`, scheduler, diagnostics, idempotent `dispose`).
- `auditRenderTreeA11y` (static, cycle-safe, bounded native view-tree accessibility audit).
- `dedupeRenderResources`, `renderResourceHintTags` (validated, deterministic `<link>` head tags composable with `renderValdevraPage({ headTags })`).
- `defineCustomElement` (`host?: RenderHostAdapter`, `document`), `isValidCustomElementTag`.
- `runViewTransition`.
- `createRenderDiagnosticsSession`.

## `@valdevra/server`
- **SSR & Cache** (`src/valdevra/ssr.ts`): `definePage` (`lang`, `nonce`, `headTags`), `defineEndpoint`, `compileAppRoutes`, `mountEndpoints`, `escapeHtml`, `matchesIfNoneMatch`, `renderSsrDocument` (`lang`, `nonce`, `headTags`), `createRenderCache`.
- **Streaming & SSE** (`src/valdevra/streaming.ts`): `buildPreloadLinks` (`nonce`), `defineIsland`, `renderStreamingSsr` (`lang`, `headTags`, `nonce`, per-slot timeout attribution), `formatSseFrame`, `createSseStream`.
- **Static & ISR** (`src/valdevra/staticRender.ts`): `defineStaticRoute` (`lang`, `nonce`, `headTags`, `idPrefix`, `maxDepth`), `buildStaticSite` (contextual loader serialization errors), `createIsrEngine` (functional-tag `revalidateTag()` in-flight fencing).
- **RSC** (`src/valdevra/rsc.ts`): `defineClientReference`, `rscElement`, `rscSuspense`, `renderRscFlightStream` (`\u2028`/`\u2029` escaping), `defineServerAction`, `createRscHandler` (bounded depth/cycle payload sanitization).

## Optional `@valdevra/react` (`src/valdevra/react.tsx`)
- Optional React adapter hooks (`useSignal`, `useComputed`, `useForm`, `useDataQuery`, `useServerAction`, `ValdevraIsland`) — not required by `@valdevra/core/view`.

See also: [Rendering Architecture](./RENDERING-ARCHITECTURE.md).
