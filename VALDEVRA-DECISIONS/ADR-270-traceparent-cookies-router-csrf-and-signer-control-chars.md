# ADR-270: Untrimmed Control-Char Guards in `parseTraceparentDetailed`, `parseCookies`, Router CSRF Host, and Request Signer

- **Date:** 2026-12-26
- **Status:** Accepted & Verified (Local Workspace)
- **Domain Scope:** `DOM-09` (Routing), `DOM-10` (HTTP & Edge Runtime), `DOM-17` (Security), `DOM-28` (Observability, Telemetry & Analytics), `DOM-36` (Documentation & Developer Ecosystem)

## Context

Following `ADR-269`, a second sweep across HTTP header, cookie, trace, and webhook-signature parsers found four remaining trim-before-validate gaps where untrimmed ASCII control characters (`\x00`–`\x1f`, `\x7f`) could be silently stripped by `.trim()` or accepted into parsed values:

1. `parseTraceparentDetailed()` (`src/valdevra/telemetry.ts`) called `header.trim().split('-')` without checking `CONTROL_CHAR_RE.test(header)`, silently accepting values such as `traceparent + "\r\n"` or `"\t" + traceparent`.
2. `parseCookies()` (`src/valdevra/edgeHttp.ts`) split and trimmed `rawPair` entries without rejecting pairs containing ASCII control characters.
3. `createRouteRequestHandler()` CSRF protection (`src/valdevra/router.ts`) read `x-forwarded-host` (when `trustProxy: true`) or `host` and called `.split(',')[0].trim()` without rejecting control characters, unlike `cookieCsrfGuard()` in `src/valdevra/edgeHttp.ts`.
4. `createRequestSigner().verify()` (`src/valdevra/security.ts`) split and trimmed `input.headerValue` (`t=...,v1=...`) without checking `CONTROL_CHAR_RE.test(input.headerValue)`.

## Decision

1. **`src/valdevra/telemetry.ts`:** Rejected `CONTROL_CHAR_RE.test(header)` at the entry of `parseTraceparentDetailed()` before `.trim()`.
2. **`src/valdevra/edgeHttp.ts`:** Skipped any cookie pair matching `CONTROL_CHAR_RE.test(rawPair)` before splitting or trimming in `parseCookies()`.
3. **`src/valdevra/router.ts`:** Required `!CONTROL_CHAR_RE.test(rawHost)` before splitting and trimming `rawHost` in `createRouteRequestHandler()` CSRF validation.
4. **`src/valdevra/security.ts`:** Returned `{ valid: false, reason: 'Invalid signature header' }` when `CONTROL_CHAR_RE.test(input.headerValue)` in `createRequestSigner().verify()`, and replaced the intermediate `.map()` allocation with a single-pass loop.
5. **Shared regex consolidation (`src/valdevra/htmlInternals.ts`, `seoA11y.ts`, `styles.ts`):** Exported `CONTROL_CHAR_GLOBAL_RE` from `htmlInternals.ts` and replaced module-local/inline `/[\u0000-\u001f\u007f]/g` copies in `seoA11y.ts` and `styles.ts` so `@valdevra/core` stays strictly within its `153,600 B` browser ESM gzip budget.
6. **Regression coverage & sync:** Added `ADR-270` tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`440` workspace tests), bumped snapshot store/assertions and smoke checks to `snap-0002-adr-270` (`261` ADRs, `331` Markdown docs), and updated all authoritative V2 docs.

## Consequences

- All four parser/CSRF boundaries now fail closed on untrimmed ASCII control characters using the existing shared `CONTROL_CHAR_RE` import from `src/valdevra/htmlInternals.ts` with zero new dependencies or imports and staying within `@valdevra/core`'s `153,600 B` browser ESM gzip budget.
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
