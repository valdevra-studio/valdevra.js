# Rendering Core

The core representation and scheduling primitives live in `src/valdevra/view.ts`, exported via `@valdevra/core/view` (and re-exported from `@valdevra/core`).

## Element Descriptors & Symbols
- Symbols: `VWF_ELEMENT`, `VWF_FRAGMENT`, `VWF_COMPONENT`, `VWF_FOR`, `VWF_PORTAL`, `VWF_MEMO`.
- `h(type, props, ...children)`: creates a lightweight `ValdevraElement` descriptor, extracts `key`, and strips unsafe keys (`__proto__`, `constructor`, `prototype`).
- `Fragment`: renders `props.children ?? null` without a wrapper DOM element.
- `isValdevraElement(value)`: runtime descriptor guard.
- `normalizeChildren(children)`: flattens nested arrays while filtering `null`, `undefined`, and booleans.

## Host Abstraction & Namespaces
- `SVG_NAMESPACE` (`http://www.w3.org/2000/svg`) and `MATHML_NAMESPACE` (`http://www.w3.org/1998/Math/MathML`).
- `resolveElementNamespace(tag, parentNamespace)`: transitions `html` → `svg`, `html` → `mathml`, and `svg` `foreignObject` → `html`.
- `createRenderHost(doc)`: adapts any `DomDocumentAdapter` (browser `document` or mock test host) into a `RenderHostAdapter` (`createElement`, `createTextNode`, `createComment`, `insertNode`, `removeNode`, `setAttribute`, `removeAttribute`, `setText`, `addEventListener`, `removeEventListener`).

## Priority Render Scheduler
- `createRenderScheduler()` manages deduplicated task queues across `'sync' | 'microtask' | 'frame' | 'idle'`.
- Methods: `schedule(task, { key?, priority? }) => cancel`, `flush(priority?)`, `clear()`, `dispose()`, `getStats()`.
- Zero hidden global queues; uses `queueMicrotask`, `requestAnimationFrame` (with `setTimeout(..., 16)` fallback), and `requestIdleCallback` (with `setTimeout(..., 1)` fallback).

See also: [Rendering Architecture](./RENDERING-ARCHITECTURE.md) and [Rendering API Reference](./RENDERING-API.md).
