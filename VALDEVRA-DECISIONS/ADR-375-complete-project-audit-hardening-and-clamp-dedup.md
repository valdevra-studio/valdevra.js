# ADR-375: Complete Project Audit Hardening, Shared Clamp Deduplication & Server Type Validation

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `server.ts`, `src/valdevra/{runtimeInternals,signals,view,viewProComponents,i18n,adapters,data,governance,router,benchmarks,tenancy,deployers,cli}.ts`, `packages/core/src/core.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/{snapshots.ts,analytics.test.ts}`, `VALDEVRA-*.md`

## Context

A comprehensive full-repository audit (checking unguarded `String()`/`Number()` coercions, `catch {}` blocks, `as any`, timers/listeners/SSE cleanup, `packages/valdevra` exports, `index.html` meta asset rewriting, `engines.node` contracts, and duplicate clamping helpers) uncovered concrete runtime and server defects:

1. **Reactive collection crashes (`src/valdevra/signals.ts`):** `createSelector()`, `createReactiveMap()`, and `createReactiveSet()` interpolated `String(key)` / `String(rawKey)` / `String(rawItem)` directly into debug signal names, throwing `TypeError: Cannot convert object to primitive value` when given `Object.create(null)` or throwing-`toString()` objects.
2. **View rendering/hydration crashes (`src/valdevra/view.ts`, `src/valdevra/viewProComponents.ts`):** `renderNode()`, `appendChildView()`, `hydrateView()`, `For` duplicate-key disambiguation, and `Kbd` used raw `String(...)` on untrusted/non-element values.
3. **Server HTTP 500 & coercion bugs (`server.ts`):** `/api/valdevra/forms/submit` called unguarded `String(body.workspaceName ?? '')`, `String(body.ownerEmail ?? '')`, and `Number(body.replicas ?? 1)`, and GraphQL `registerProject` called `String(args.name ?? '')`, risking `TypeError` or `"[object Object]"` coercion instead of clean `400` / GraphQL validation errors.
4. **Remaining core/server/CLI diagnostic coercions:** `adapters.ts` (`formatStandardPath` and Redis `scan` cursor type check), `data.ts` (`dynamicTags`, `csrf`), `i18n.ts` (`sameSite` error, `defaultLocale`), `benchmarks.ts` (invalid metric diagnostics), `tenancy.ts` (`getTenantSchemaPrefix` error), `deployers.ts` (`RangeError`), and `cli.ts` (`resolveSafePath`, `broadcastSse`).
5. **Missing upper bound on shared `sanitizeFiniteInt()` & duplicate clamps:** Extending `sanitizeFiniteInt(value, fallback, min = 0, max = Infinity)` allowed deduplicating 10 inline clamping expressions across `view.ts`, `viewProComponents.ts`, `i18n.ts`, `data.ts`, `governance.ts`, and `router.ts`, reclaiming `@valdevra/core` minified and gzip bytes under the `153,600 B` ceiling.

## Decision

1. Harden all identified `signals.ts`, `view.ts`, `viewProComponents.ts`, `adapters.ts`, `data.ts`, `i18n.ts`, `benchmarks.ts`, `tenancy.ts`, `deployers.ts`, and `cli.ts` coercion sites with the shared `toSafeString()` helper from `src/valdevra/runtimeInternals.ts`.
2. Add strict runtime type guards in `server.ts` for `/api/valdevra/forms/submit` (returning HTTP `400` on invalid field types), GraphQL `registerProject` `args.name` (rejecting non-strings), and `/api/valdevra/channels/:room/events` (`req.params.room`).
3. Add optional `max = Infinity` to `sanitizeFiniteInt()` and reuse `sanitizeFiniteInt()`, `sanitizeFiniteNumber()`, and `sanitizeSafeTimeoutMs()` across `view.ts`, `viewProComponents.ts`, `i18n.ts`, `data.ts`, `governance.ts`, and `router.ts`.
4. Add unit and production-server regression checks (`ADR-375`) and synchronize analytics snapshots and authoritative Markdown documentation.

## Consequences

- `@valdevra/core` browser ESM bundle shrinks in minified size (`453,488 B -> 453,186 B`) and remains under the `153,600 B` gzip ceiling (`153,595 B` gz, zero budget increase).
- All `37/37` `packages/valdevra` exports, `dist/index.html` rewritten OG/Twitter image assets, and UI event/interval/SSE cleanups were confirmed healthy.
- External/manual release gates remain honestly open (`gitAvailable: false`, `0 P0`, `5 P1`, `3 P2`).
