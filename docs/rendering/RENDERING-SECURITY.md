# Rendering Security

Security guards are enforced identically across `renderViewToString()`, `renderViewToStream()`, `renderValdevraPage()`, `mountView()`, and `hydrateView()`.

## Output Escaping & Explicit HTML Sinks
- Text nodes and attribute values are escaped with `escapeHtmlText()` / `escapeHtmlAttr()`.
- Raw HTML requires explicit opt-in via `trustedHtml` (trusted caller markup only) or `sanitizedHtml` (filtered through `sanitizeHtmlSubset()`).
- `srcdoc` attributes are blocked unconditionally by `isSafeAttrName()`.

## Attribute, URL & Prototype Guards
- Prototype-polluting keys (`__proto__`, `constructor`, `prototype`) are stripped when merging props, slots, serialized island props, hydrated island JSON, and `defineCustomElement()` `observedAttributes` / `attributeChangedCallback()`.
- Inline event handler attribute strings matching `/^on[a-z]/i` are rejected; events must be bound as JS functions or `ViewEventBinding` objects.
- URL-bearing attributes (`href`, `xlink:href`, `src`, `action`, `formaction`, `poster`, `cite`, `data`, `background`) reject `javascript:`, `vbscript:`, and non-`data:image/` URLs. During reactive DOM updates, transitioning to an unsafe URL calls `removeAttribute()` so stale links cannot persist.

## Page Serialization, Streaming & Depth Bounds
- `renderValdevraPage()` escapes `<`, `\u2028`, and `\u2029` inside `__VALDEVRA_STATE__`, throws `STATE_SERIALIZATION_ERROR` on cyclic/unserializable state, neutralizes `</style` breakouts inside inline styles, and supports CSP `nonce`.
- `renderViewToStream()` propagates CSP `nonce` onto boundary swap `<script>` tags, neutralizes unmatched `</template` close sequences inside streamed `<template>` chunks, and enforces finite `timeoutMs` / `AbortSignal` cleanup.
- `maxDepth` is clamped to `[1, 512]` (default `64`) via `clampMaxDepth()` to prevent stack-exhaustion DoS on recursive trees.

See also: [Server Rendering](./SERVER-RENDERING.md) and [Streaming](./STREAMING.md).
