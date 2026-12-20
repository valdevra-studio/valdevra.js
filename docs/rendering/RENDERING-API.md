# Rendering API Reference

Summary of verified rendering exports across Valdevra packages.

## `@valdevra/core/view` (`src/valdevra/view.ts`)
- **Symbols & Elements**: `VWF_ELEMENT`, `VWF_FRAGMENT`, `VWF_COMPONENT`, `VWF_FOR`, `VWF_PORTAL`, `VWF_MEMO`, `h`, `Fragment`, `isValdevraElement`, `normalizeChildren`, `ValdevraViewError`.
- **Components & Hooks**: `defineComponent`, `memoComponent`, `shallowEqualProps`, `createComponentContext`, `provideContext`, `useComponentContext`, `useSlots`, `Slot`, `createRef`, `useId`, `onMount`, `onCleanup`, `onErrorCaptured`.
- **Control Flow & Async**: `Show`, `For`, `Dynamic`, `Portal`, `lazyComponent`, `Suspense`, `ErrorBoundary`.
- **Host & Namespaces**: `SVG_NAMESPACE`, `MATHML_NAMESPACE`, `resolveElementNamespace`, `createRenderHost`.
- **SSR & Streaming**: `renderViewToString`, `renderViewToStream`, `renderValdevraPage`.
- **DOM & Hydration**: `mountView`, `hydrateView`, `hydrateIslands`.
- **Scheduling, Windowing & Diagnostics**: `createRenderScheduler`, `computeVirtualWindow`, `inspectRenderTree`.

## `@valdevra/core/view` Interop (`src/valdevra/viewInterop.ts`)
- `defineCustomElement`, `isValidCustomElementTag`.
- `runViewTransition`.
- `createRenderDiagnosticsSession`.

## `@valdevra/server`
- **SSR & Cache** (`src/valdevra/ssr.ts`): `definePage`, `defineEndpoint`, `compileAppRoutes`, `mountEndpoints`, `escapeHtml`, `matchesIfNoneMatch`, `renderSsrDocument`, `createRenderCache`.
- **Streaming & SSE** (`src/valdevra/streaming.ts`): `buildPreloadLinks`, `defineIsland`, `renderStreamingSsr`, `formatSseFrame`, `createSseStream`.
- **Static & ISR** (`src/valdevra/staticRender.ts`): `defineStaticRoute`, `buildStaticSite`, `createIsrEngine`.
- **RSC** (`src/valdevra/rsc.ts`): `defineClientReference`, `rscElement`, `rscSuspense`, `renderRscFlightStream`, `defineServerAction`, `createRscHandler`.

## Optional `@valdevra/react` (`src/valdevra/react.tsx`)
- Optional React adapter hooks (`useSignal`, `useComputed`, `useForm`, `useDataQuery`, `useServerAction`, `ValdevraIsland`) — not required by `@valdevra/core/view`.

See also: [Rendering Architecture](./RENDERING-ARCHITECTURE.md).
