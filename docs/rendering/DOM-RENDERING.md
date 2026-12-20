# DOM Rendering

Client rendering in `src/valdevra/view.ts` and optional browser interop helpers in `src/valdevra/viewInterop.ts` execute without React or `node:*` imports.

## Mounting & Unmounting
- `mountView(container, root, { document?, clearContainer?, idPrefix? })`: mounts a native view tree and returns a `MountedViewHandle` (`{ unmount(), getStats() }`).
- `unmount()` runs all registered effect, event, ref, portal, and `onCleanup()` disposers in LIFO order before clearing container content.

## Namespace Support
- Intrinsic tags resolve through `resolveElementNamespace()` and `host.createElement(tag, namespace)`.
- `<svg>` subtrees use `SVG_NAMESPACE` (`createElementNS`), `<math>` subtrees use `MATHML_NAMESPACE`, and `<foreignObject>` restores HTML namespace for embedded HTML descendants.

## Web Component & View Transition Interop (`src/valdevra/viewInterop.ts`)
- `defineCustomElement(tagName, component, options?)`: wraps a Valdevra component as a standards-compliant custom element (`open`/`closed` Shadow DOM or light DOM), exposes observed attributes as reactive signals, filters unsafe names (`__proto__`, `constructor`, `prototype`, empty strings) in both `observedAttributes` and `attributeChangedCallback()`, escapes `</style` in shadow styles, and disposes cleanly on `disconnectedCallback()`.
- `isValidCustomElementTag(tagName)`: validates custom element tag naming rules.
- `runViewTransition(update, options?)`: progressive wrapper around `document.startViewTransition()` with `AbortSignal` skip support, single-invocation `onError` reporting, and synchronous fallback when unsupported or disabled.

See also: [Hydration](./HYDRATION.md) and [Rendering API Reference](./RENDERING-API.md).
