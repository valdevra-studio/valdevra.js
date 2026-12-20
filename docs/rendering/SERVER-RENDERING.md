# Server Rendering

Valdevra provides native string and page rendering in `@valdevra/core/view` (`src/valdevra/view.ts`) plus HTTP document/cache utilities in `@valdevra/server` (`src/valdevra/ssr.ts`).

## Native View SSR
- `renderViewToString(root, { maxDepth?, hydrationMarkers?, idPrefix? })`: returns `{ html, islands, durationMs, errorCount }`. Uses the same tree traversal helper (`createSerializedTreeRenderer`) as `renderViewToStream()` for parity on escaping, error boundaries, `onErrorCaptured()`, and depth limits.
- `renderValdevraPage({ title, description?, lang?, body, state?, styles?, nonce?, headTags?, hydrationMarkers? })`: wraps rendered body HTML in a full HTML5 document with escaped metadata, CSP `nonce` support, `</style` neutralization, and `<script id="__VALDEVRA_STATE__" type="application/json">` escaping `<`, `\u2028`, and `\u2029` (throwing `STATE_SERIALIZATION_ERROR` on cyclic/unserializable state).

## Server Document & Render Cache (`src/valdevra/ssr.ts`)
- `definePage()`, `defineEndpoint()`, `compileAppRoutes()`, `mountEndpoints()`, `escapeHtml()`.
- `renderSsrDocument({ title, description?, bodyHtml, state })`: document shell helper with safe JSON state serialization.
- `createRenderCache(options?)`: tag-aware HTML/view cache (`getOrRenderHtml`, `getOrRenderView`, `toResponse`, `invalidateTag`, `invalidateNamespace`, `pruneExpired`, `waitForRevalidations`) supporting weak ETag `304` responses via `matchesIfNoneMatch()`.

See also: [Static Rendering](./STATIC-RENDERING.md), [Streaming](./STREAMING.md), and [Rendering Security](./RENDERING-SECURITY.md).
