# Reactive Rendering

Valdevra pairs direct DOM nodes with Push-Pull DAG signals (`@valdevra/core/signals` / `src/valdevra/signals.ts`) rather than diffing a virtual DOM tree on every update.

## Signals Kernel Integration
- `signal()`, `computed()`, `effect()`, `batch()`, `effectScope()`, `onScopeDispose()`, `createSelector()`, `watch()`, and `nextTick()` drive fine-grained updates.
- Reactive text slots (`() => count.get()`) update the underlying `Text.data` in place (`O(1)`) without recreating parent elements.
- Reactive attributes, classes, styles, and form properties run inside scoped `effect()` disposers bound to the element lifecycle and cleaned up automatically on unmount.

## Event Bindings & Form Properties
- Function props starting with `on` attach DOM listeners (`onClick`), and object bindings (`ViewEventBinding`) support `{ handler, capture?, once?, passive? }` with matching option-aware `removeEventListener` cleanup.
- Boolean DOM properties (`checked`, `selected`, `disabled`, `multiple`) stay synchronized alongside HTML attributes.
- Controlled `input` `value` writes are skipped when `el.value === strVal` to preserve caret position, and cleared when removed (`false`, `null`, `undefined`).

## Scoped Context & Cleanup
- Ancestor `provideContext()` scopes are captured when creating reactive accessors, `<For>`, `<ErrorBoundary>`, and `<Suspense>` regions and restored via `withRestoredContexts()` whenever reactive updates re-run.
- `MountStats.reactiveUpdates` and `MountStats.activeDisposers` quantify live update activity and cleanup integrity.

See also: [DOM Rendering](./DOM-RENDERING.md) and [Rendering Performance](./RENDERING-PERFORMANCE.md).
