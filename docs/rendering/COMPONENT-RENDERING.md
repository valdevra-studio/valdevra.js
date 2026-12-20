# Component Rendering

Valdevra components are plain TypeScript functions wrapped with optional metadata via `defineComponent()`.

## Defining & Memoizing Components
- `defineComponent(renderFn, options?)`: attaches `$$typeof = VWF_COMPONENT`, `displayName`, `defaultProps`, optional `propsSchema` validation (throwing `ValdevraViewError` with code `INVALID_COMPONENT_PROPS` on failure), and `island?: boolean`.
- `memoComponent(component, areEqual?)`: wraps a component with `memoCompare` (defaults to `shallowEqualProps`). Reactive accessors skip re-mounting when consecutive memoized descriptors compare equal.
- Prototype-polluting prop keys (`__proto__`, `constructor`, `prototype`) are stripped when merging default and incoming props.

## Composition, Context, Refs & IDs
- `createComponentContext(defaultValue, name?)`, `provideContext(token, value)`, `useComponentContext(token)`: scoped context propagation down the component tree. Ancestor contexts are captured and restored across reactive regions (`<For>`, `<ErrorBoundary>`, `<Suspense>`, dynamic accessors) and async streaming `<Suspense>` boundaries.
- `useSlots()` and `Slot`: named and default slots, supporting optional slot render functions (`(slotProps) => ViewChild`) and fallbacks.
- `createRef(initial?)`: mutable `{ current }` handle bound to DOM elements and cleared on unmount.
- `useId(prefix?)`: deterministic scope-aware IDs across SSR, streaming `<Suspense>` boundaries, and client mounting/hydration.

## Lifecycle & Error Capture Hooks
- `onMount(fn)`: runs after rendered nodes are attached; returning a function registers an unmount cleanup.
- `onCleanup(fn)`: runs in reverse registration order when the owning component/region disposes.
- `onErrorCaptured(handler)`: intercepts errors thrown during component execution or reactive subtree updates across client mounting, `renderViewToString()`, and `renderViewToStream()`. Return `false` to mark the error handled.

See also: [Rendering Primitives](./RENDERING-PRIMITIVES.md) and [Error Recovery](./ERROR-RECOVERY.md).
