# ADR-271: Content Negotiation Control-Char Guards, `Vary: *` Preservation, and Server `CONTROL_CHAR_GLOBAL_RE` Reuse

- **Date:** 2026-12-26
- **Status:** Accepted & Verified (Local Workspace)
- **Domain Scope:** `DOM-10` (HTTP & Edge Runtime), `DOM-11` (SSR / Static Rendering), `DOM-18` (Middleware & Compression), `DOM-24` (Multi-Tenancy), `DOM-36` (Documentation & Developer Ecosystem)

## Context

1. In `src/valdevra/middleware.ts`, `appendVaryHeader()` appended `Accept-Encoding` even when an existing `Vary` header already contained the RFC 9110 wildcard `'*'` (producing `"*, Accept-Encoding"` instead of preserving `'*'`, unlike `edgeHttp.ts`), and `selectPreferredEncoding()` trimmed `Accept-Encoding` without checking `CONTROL_CHAR_RE`.
2. In `src/valdevra/edgeHttp.ts`, `negotiateAccept()`, `negotiateEncoding()`, and `negotiateLanguage()` accepted headers containing untrimmed ASCII control characters (e.g., `"application/json\r\n"`, `"gzip\r\n"`, `"en-US\r\n"`).
3. Three server modules (`src/valdevra/ssr.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/tenancy.ts`) still contained inline `/[\u0000-\u001f\u007f]/g` / `/[\x00-\x1f\x7f]/g` replacements instead of reusing the shared `CONTROL_CHAR_GLOBAL_RE` export added to `src/valdevra/htmlInternals.ts` in `ADR-270`.

## Decision

1. **`src/valdevra/middleware.ts`:** Updated `appendVaryHeader()` to preserve RFC 9110 `'*'` when present, and guarded `selectPreferredEncoding()` with `CONTROL_CHAR_RE.test(acceptEncoding)`.
2. **`src/valdevra/edgeHttp.ts`:** Rejected headers matching `CONTROL_CHAR_RE` (returning `null`) in `negotiateAccept()`, `negotiateEncoding()`, and `negotiateLanguage()`.
3. **`src/valdevra/ssr.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/tenancy.ts`:** Replaced inline control-character regex literals with shared `CONTROL_CHAR_GLOBAL_RE` from `./htmlInternals.ts`.
4. **Regression coverage & sync:** Added an `ADR-271` test in `packages/server/src/server.test.ts` (`441` workspace tests), bumped snapshot metadata/assertions and production smoke check to `snap-0002-adr-271` (`262` ADRs, `332` Markdown docs), and updated all authoritative V2 docs.

## Consequences

- `compress()` middleware and `edgeHttp.ts` agree on RFC 9110 `Vary: *` preservation and fail closed on control-character content negotiation headers.
- Server tag/header sanitization reuses the single `CONTROL_CHAR_GLOBAL_RE` export from `htmlInternals.ts` with zero impact on `@valdevra/core`'s browser bundle budget.
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
