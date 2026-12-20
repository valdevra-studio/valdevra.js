# Rendering Testing

Valdevra's rendering engine is tested across Node unit tests, workspace compatibility bundles, and headless Chromium browser checks.

## Unit & Integration Tests
- `packages/core/src/core.test.ts` covers:
  - Element creation, components, slots, `useId()`, context, lifecycle hooks, memoization, portals, keyed LIS `<For>`, `ErrorBoundary` reset, and non-destructive hydration.
  - Namespaces (`SVG`, `MathML`, `<foreignObject>`), `createRenderHost()`, form property sync, event listener options, progressive `hydrateIslands()` strategies, `createRenderScheduler()`, `computeVirtualWindow()`, and `inspectRenderTree()`.
  - `defineCustomElement()`, `runViewTransition()` single-error reporting, `createRenderDiagnosticsSession()`, SSR/stream parity, `srcdoc`/`xlink:href`/`background` guards, async `Suspense` context/ID restoration, and controlled `input.value` stability.
- `packages/server/src/server.test.ts` covers `renderSsrDocument()`, `createRenderCache()`, `renderStreamingSsr()`, `createSseStream()`, `buildStaticSite()`, `createIsrEngine()`, and RSC Flight streams.
- `src/valdevra/testing.ts` provides view test harness utilities plus `expect().toBeAccessible()` and `expect().toHaveValidSeo()` matchers.

## Verification Commands
```bash
npm run test:workspaces
npm run test:compatibility
npm run typecheck:strict
npm run check:declarations
npm run docs:check
```

## Real-Browser Verification
- Run headless Chromium checks with `playwright-cli` against the running app (`Studio` → `NativeViewWorkbench` presets including `SVG & Virtual Window` and `Tree & Diagnostics`) to confirm real `namespaceURI`, live SVG rendering, virtual windowing, tree inspection, view transitions, and clean console output.

See also: [Rendering Implementation Status](./RENDERING-IMPLEMENTATION-STATUS.md).
