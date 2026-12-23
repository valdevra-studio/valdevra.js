# ADR-192: Rendering, RSC, Edge HTTP, Artifact, Storage, and Server URL/SVG Security Parity

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/{view,viewInterop,rsc,edgeHttp,artifacts,storage}.ts`, `server.ts`
- **Follows**: `ADR-191`

## Context

Following `ADR-190` and `ADR-191`, a final audit of remaining `new URL()` parsers and `data:image/svg` checks across the rendering engine and server integration layers uncovered six parity gaps:

1. `src/valdevra/view.ts` `isSafeAttrUrl()` accepted authority-less `http:`/`https:` URLs (missing `//`) and only rejected `data:image/svg+xml` rather than bare `data:image/svg` on non-`src` attributes.
2. `src/valdevra/viewInterop.ts` `isSafeHintHref()` only rejected `data:image/svg+xml`, allowing bare `data:image/svg,<svg/>` preload hints (unlike `rscClient.tsx` after `ADR-191`).
3. `src/valdevra/rsc.ts` `createRscHandler()` parsed `request.url`, `Origin`, and `Referer` via `new URL()` without requiring `/^https?:\/\//i`, and used `origin ?? referer ?? ''` so an empty `Origin: ""` header skipped the `Referer` check.
4. `src/valdevra/edgeHttp.ts` `cookieCsrfGuard()` trusted `new URL(origin)` without requiring `/^https?:\/\//i`.
5. `src/valdevra/artifacts.ts` `createSignedAccessUrl()` and `src/valdevra/storage.ts` `createSignedUrl()` accepted authority-less `http:`/`https:` (and in `storage.ts`, non-HTTP(S) schemes like `javascript:`) on `baseUrl`.
6. `server.ts` `isValidHttpUrl()` called `new URL(raw.trim())` without requiring `/^https?:\/\//i`.

## Decisions

1. **Native View & Hint SVG/URL Parity (`src/valdevra/view.ts`, `src/valdevra/viewInterop.ts`)**
   - Reject `/^https?:/.test(c) && !/^https?:\/\//.test(c)` in `isSafeAttrUrl()`.
   - Tighten SVG data-URL filtering on non-`src` attributes in `view.ts` and in `viewInterop.ts` `isSafeHintHref()` from `data:image/svg+xml` to `data:image/svg` (preserving `img[src]` SVG data URLs in `view.ts`).

2. **RSC Handler CSRF Hardening (`src/valdevra/rsc.ts`)**
   - Require `/^https?:\/\//i` on `request.url` and in `parseOrigin()` before calling `new URL()`.
   - Use `origin || referer || ''` so an empty `Origin` header cannot bypass `Referer` validation.

3. **Edge CSRF, Artifact, Storage & Server URL Parity (`src/valdevra/{edgeHttp,artifacts,storage}.ts`, `server.ts`)**
   - Require `/^https?:\/\//i` after trimming in `cookieCsrfGuard()`, `createSignedAccessUrl()`, `createSignedUrl()` (also enforcing `http:`/`https:` protocol after parsing), and `server.ts` `isValidHttpUrl()`.

4. **Documentation Status Sync**
   - Updated the stale header in `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md` from `ADR-188` (`143/143`) to `ADR-192` (`147/147`) and synced `VALDEVRA-RENDERING-GAP-ANALYSIS.md` and `VALDEVRA-RENDERING-IMPLEMENTATION-ROADMAP.md`.

## Verification

- `packages/core/src/core.test.ts` `Phase 174`: `view.ts` `isSafeAttrUrl()` and `viewInterop.ts` `dedupeRenderResources()`.
- `packages/server/src/server.test.ts` `ADR-192`: `createRscHandler()`, `cookieCsrfGuard()`, `createArtifactStore().createSignedAccessUrl()`, and `createStorageDisk().createSignedUrl()`.
- `compile_applet`, `lint_applet`, `npm run docs:check`, and targeted `tsx --test` suites.
