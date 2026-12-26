# @valdevra/react

React 18/19 bindings, signal hooks, DI hooks, error/suspense boundaries, islands, and isolated SSR rendering helpers for **Valdevra Web Framework Pro (VWF)**.

## Install

`@valdevra/react` is a private internal workspace distributed via `@valdevra/valdevra/react` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra react react-dom
```

## Quick Start

```tsx
import { createValdevraApp, signal } from '@valdevra/core';
import { ValdevraProvider, useSignal } from '@valdevra/react';

const app = createValdevraApp({ config: { appName: 'react-example' } });
const count = signal(0);

function Counter() {
  const [value, setValue] = useSignal(count);
  return <button onClick={() => setValue((previous) => previous + 1)}>Count: {value}</button>;
}

export function Root() {
  return (
    <ValdevraProvider app={app}>
      <Counter />
    </ValdevraProvider>
  );
}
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

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
