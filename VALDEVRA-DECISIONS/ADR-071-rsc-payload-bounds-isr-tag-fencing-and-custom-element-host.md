# ADR-071: RSC Payload Bounds, Functional-Tag ISR Fencing, and Custom Element Host Parity

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/rsc.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/viewInterop.ts`

## Context
Following the rendering parity passes in `ADR-068` through `ADR-070`, targeted code auditing identified four concrete edge cases across the server and interop layers:

1. **`sanitizeRscPayload()` depth cutoff bypass (`src/valdevra/rsc.ts`)**: Stopping recursion at `depth > 32` returned the raw unsanitized subtree verbatim, allowing deeply nested JSON action payloads to carry `__proto__`, `constructor`, or `prototype` keys past sanitization without rejection. It also lacked cycle tracking via `WeakSet<object>`.
2. **Unescaped JS line separators in RSC Flight frames (`src/valdevra/rsc.ts`)**: `emitFrame()` emitted raw `JSON.stringify(payload)` without escaping `\u2028` and `\u2029`, risking mid-frame splits in line-delimited parsers.
3. **Functional-tag in-flight cache poisoning (`src/valdevra/staticRender.ts`)**: `revalidateTag()` only checked `Array.isArray(matched.route.tags)` when fencing in-flight regenerations, so concurrent renders for routes using `tags: (data, params) => string[]` could finish after invalidation and write stale HTML into the ISR cache. In addition, non-serializable loader data threw a raw `TypeError` without naming the offending route.
4. **Custom element `RenderHostAdapter` parity (`src/valdevra/viewInterop.ts`)**: Unlike `mountView()`, `hydrateView()`, `hydrateIslands()`, and `createRenderer()`, `CustomElementOptions` only accepted `document?: DomDocumentAdapter` and could not operate strictly through a `RenderHostAdapter`.

## Decision
1. Update `sanitizeRscPayload()` to track `ancestors: WeakSet<object>` and throw `RangeError` when nesting exceeds `32` levels (causing `createRscHandler()` to respond with HTTP `400`).
2. Escape `\u2028` and `\u2029` inside `emitFrame()`.
3. In `revalidateTag()`, conservatively bump the invalidation epoch for any in-flight route whose `tags` property is a function, guaranteeing stale renders cannot overwrite the cache after invalidation. In `renderStaticArtifact()`, serialize `jsonData` before `renderSsrDocument()` and wrap failures in a `TypeError` naming `routePath`.
4. Add optional `host?: RenderHostAdapter` to `CustomElementOptions` and wire it into shadow container creation, style text node insertion, and `mountView()`.

## Verification
- Added `Phase 75` regression tests in `packages/server/src/server.test.ts`.
- Added `Phase 76` regression tests in `packages/core/src/core.test.ts`.
- Verified via `compile_applet`, `lint_applet`, and `npm run release:dry-run`.
