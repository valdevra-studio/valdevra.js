# @valdevra/react

React 18/19 bindings, signal hooks, DI hooks, error/suspense boundaries, islands, and isolated SSR rendering helpers for **Valdevra Web Framework Pro (VWF)**.

## Install

```bash
npm install @valdevra/react @valdevra/core react react-dom
```

## Quick Start

```tsx
import { ValdevraProvider, useService, useSignal, VwfErrorBoundary } from '@valdevra/react';
import { renderReactElementToSsrDocument } from '@valdevra/react/server';
```

## Entrypoints

- **`@valdevra/react`** (browser-safe; zero `react-dom/server` imports):
  - `<ValdevraProvider>` and `useValdevraApp()`
  - `useService(token)` for type-safe DI resolution inside components
  - `useSignal()`, `useComputed()`, `useStore()` reactive bindings
  - `useDataQuery()`, `useServerAction()` data loader & server action hooks (`@valdevra/core/data`)
  - `useForm()`, `useFormField()`, `useFieldArray()` reactive form hooks (`@valdevra/core/form`)
  - `<VwfErrorBoundary>`, `<VwfSuspenseBoundary>`, `<ValdevraIsland>`
- **`@valdevra/react/server`** (Node/SSR entrypoint isolating `react-dom/server`):
  - `renderReactElementToSsrDocument()`

## License

MIT
