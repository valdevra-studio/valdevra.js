# ADR-179: Portal A11y Scope Reset, MIME-Aware Resource Hints, Exact Scheduler Timer Cancellation & SSR/Stream Hardening

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/viewInterop.ts`, `src/valdevra/view.ts`, `src/valdevra/ssr.ts`, `src/valdevra/streaming.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context
A targeted rendering-engine audit after `ADR-178` uncovered five concrete edge-case defects across accessibility auditing, resource hint serialization, render scheduling, SSR document/endpoint output, and streaming reader cleanup:

1. `auditRenderTreeA11y()` in `src/valdevra/viewInterop.ts` propagated `inAriaHidden` and `inLabel` into `<Portal>` children even though portals mount outside their parent DOM hierarchy, producing false-positive `INVALID_ARIA_HIDDEN_FOCUSABLE` and false-negative `INPUT_MISSING_LABEL` findings.
2. `dedupeRenderResources()` omitted MIME `type` from its deduplication key (collapsing format-negotiated preloads such as `image/avif` and `image/webp` for the same `href`), while `renderResourceHintTags()` checked `/^[a-z]+$/` instead of `ALLOWED_PRELOAD_AS.has(res.as)` on non-`preload` links.
3. `createRenderScheduler()` in `src/valdevra/view.ts` stored timer handles as a loose union without recording whether a handle originated from `requestAnimationFrame`/`requestIdleCallback` or `setTimeout`, and left pending `frame`/`idle` timers active after an explicit `flush()`.
4. `renderSsrDocument()` in `src/valdevra/ssr.ts` emitted `lang=""` for empty or whitespace-only `lang` values, and `mountEndpoints()` only short-circuited `204` when `typeof res.end === 'function'`, letting `205`/`304` (or `204` without `res.end`) fall through to `res.status(statusCode).json(result)`.
5. `renderStreamingSsr().collectText()` in `src/valdevra/streaming.ts` did not release its `ReadableStream` reader lock in a `finally` block if `reader.read()` threw or rejected.

## Decision
1. Reset `inAriaHidden` and `inLabel` to `false` when `auditRenderTreeA11y()` recurses into `VWF_PORTAL`/`Portal`.
2. Include `(typeNorm ?? '').toLowerCase()` in the `dedupeRenderResources()` key and enforce `ALLOWED_PRELOAD_AS.has(res.as)` in `renderResourceHintTags()`.
3. Track exact per-priority cancel closures in `createRenderScheduler()` (handling `rAF` ID `0` and distinguishing native vs. `setTimeout` handles cleanly) and cancel pending `frame`/`idle` timers on `flush()`.
4. Normalize `options.lang?.trim() || 'en'` in `renderSsrDocument()` and handle `204`, `205`, and `304` null-body statuses consistently in `mountEndpoints()` without calling `res.json()`.
5. Wrap `collectText()`'s `reader.read()` loop in `try { ... } finally { reader.releaseLock(); }`.

## Consequences
- Zero new runtime dependencies and no `node:*` imports in browser bundles.
- Portal accessibility audits reflect real DOM mounting scope, format-negotiated resource hints survive deduplication without relaxing the `as` allowlist, scheduler `flush()`/`dispose()` cancel the exact scheduled timer handle, SSR/SSG/ISR documents never emit empty `lang=""`, null-body HTTP statuses never serialize JSON bodies, and failed streams never remain locked.
