# @valdevra/react

VWF React 18/19 Integration Engine (peer dependencies: `react`, `react-dom`, `@valdevra/core`):

## Client & Isomorphic Entrypoint (`@valdevra/react`)
- `<ValdevraProvider>` and `useValdevraApp()`
- `useService(token)` DI resolution inside components
- `useSignal()`, `useComputed()`, `useStore()` reactive bindings
- `<VwfErrorBoundary>` & `<VwfSuspenseBoundary>` resilience wrappers
- `<ValdevraIsland>` progressive hydration slot

## Server SSR Entrypoint (`@valdevra/react/server`)
- `renderReactElementToSsrDocument()` (isolated with `react-dom/server` so browser bundles never pull in server SSR code)
