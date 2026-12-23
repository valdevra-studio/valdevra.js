# ADR-190: Strict HTTP(S) `//` Authority Delimiter Parity Across Security, SEO, Streaming & ISR + Router Deduplication

- **Status**: Accepted & Verified
- **Date**: 2026-12-23
- **Related**: `ADR-189`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`

## Context
Following `ADR-189`'s `viewInterop.ts` `isSafeHintHref()` fix, an audit of all remaining `new URL(...)` validation paths revealed four additional places where WHATWG URL parsing accepted malformed `http:host` / `https:host` / `https:/host` strings lacking the `//` authority delimiter (or silently rewrote them relative to `http://localhost`):
1. `src/valdevra/streaming.ts` (`isSafeAssetHref()` used by `buildPreloadLinks()`).
2. `src/valdevra/staticRender.ts` (`createIsrEngine().resolve()`, which also used case-sensitive `startsWith('http://')` / `startsWith('https://')`).
3. `src/valdevra/seoA11y.ts` (`isSafeHttpOrRelativeUrl()` and `isSafeAbsoluteHttpUrl()`).
4. `src/valdevra/security.ts` (`validateOutboundUrl()` and `sanitizeUrl()`).

## Decision
1. Require `/^https?:\/\//i` before accepting HTTP(S) URLs in all four modules:
   - `streaming.ts`: `isSafeAssetHref()` rejects non-hierarchical `http:`/`https:` URLs.
   - `staticRender.ts`: `createIsrEngine().resolve()` recognizes uppercase `HTTP://`/`HTTPS://` and rejects any non-HTTP(S) or malformed `http:`/`https:` scheme prefix before calling `new URL(trimmedUrl, 'http://localhost')`.
   - `seoA11y.ts`: `isSafeAbsoluteHttpUrl()` enforces `/^https?:\/\//i`, and `isSafeHttpOrRelativeUrl()` delegates to it (eliminating duplicated parsing logic).
   - `security.ts`: extract module-level `HTTP_HIER_RE = /^https?:\/\//i` and enforce it in both `validateOutboundUrl()` (preserving `PROTOCOL_BLOCKED` for non-HTTP(S) schemes) and `sanitizeUrl()`.
2. Consolidate repeated router navigation error/cache-tag logic in `src/valdevra/router.ts`:
   - Extract `handleNavError()` inside `navigate()` (replacing three identical error-boundary, trace, and error-hook `catch` blocks).
   - Extract `collectCacheTags()` inside `createRouter()` (replacing three identical dynamic cache-tag loops across `prefetch`, SWR background refresh, and fresh load writes).

## Browser Bundle Impact (Unchanged Budgets)
- `@valdevra/core`: `461,143 / 471,040 B` min (`9,897 B` headroom) | `153,527 / 153,600 B` gz (`73 B` headroom)
- `@valdevra/core/router`: `47,806 / 92,160 B` min (`44,354 B` headroom) | `15,976 / 32,768 B` gz (`16,792 B` headroom)
- `@valdevra/core/security`: `31,168 / 92,160 B` min (`60,992 B` headroom) | `11,956 / 32,768 B` gz (`20,812 B` headroom)
- `@valdevra/core/seo`: `34,839 / 92,160 B` min (`57,321 B` headroom) | `12,215 / 32,768 B` gz (`20,553 B` headroom)
- `@valdevra/core/view`: `91,845 / 92,160 B` min (`315 B` headroom) | `32,160 / 32,768 B` gz (`608 B` headroom)

## Verification
- `packages/core/src/core.test.ts` (`Phase 172`)
- `packages/server/src/server.test.ts` (`ADR-190`)
- `compile_applet`, `lint_applet` (`tsc --noEmit`), and solo `npm run release:dry-run`.
