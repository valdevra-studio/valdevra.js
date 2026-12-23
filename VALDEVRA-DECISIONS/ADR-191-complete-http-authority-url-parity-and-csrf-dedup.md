# ADR-191: Complete HTTP(S) Authority-Separator URL Parity and CSRF Guard Deduplication

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/{router,data,viewProComponents,rscClient,cloudArtifacts,auth}.ts(x)`, `src/valdevra/ai/protocols/security.ts`
- **Follows**: `ADR-190`

## Context

Node.js and WHATWG `new URL()` accept authority-less `http:` and `https:` inputs such as `http:evil.example/a`, `https:evil.example/b`, and `https:localhost:3000/cb`, silently normalizing them to `http://evil.example/a`, `https://evil.example/b`, and `https://localhost:3000/cb`.

`ADR-190` closed this gap across `streaming.ts`, `staticRender.ts`, `seoA11y.ts`, and `security.ts`. A repository-wide audit of all remaining `new URL(` call sites identified seven additional validators and CSRF checks that accepted authority-less `http:`/`https:` strings, plus bare `data:image/svg` prefixes in `rscClient.tsx`.

## Decisions

1. **Router Redirect & CSRF Validation (`src/valdevra/router.ts`)**
   - `isSafeRedirectTarget()` now requires `/^https?:\/\//i.test(trimmed)` before parsing scheme-prefixed URLs with `new URL(trimmed)`.
   - `createRouteRequestHandler()` collapses duplicate `origin` and `referer` CSRF `try`/`catch` blocks into a single `csrfSrc = origin || referer` check guarded by `/^https?:\/\//i`, tightening security and shrinking bundle size.

2. **Server Action CSRF & Referer Checks (`src/valdevra/data.ts`)**
   - Added module-level `HTTP_HIER_RE = /^https?:\/\//i` in `isSameOriginUrl()` and `referer` redirect extraction.
   - Unified `originHeader` and `refererHeader` validation to reuse `isSameOriginUrl()` against `allowedOrigins`, avoiding duplicate `new URL()` parsing logic.

3. **Avatar & RSC Flight URL Sanitizers (`src/valdevra/viewProComponents.ts`, `src/valdevra/rscClient.tsx`)**
   - `sanitizeAvatarSrc()` requires `/^https?:\/\//i.test(trimmed)` before calling `new URL(trimmed)`.
   - `isSafeFlightUrl()` rejects `/^https?:/` inputs missing `//` and tightens SVG data-URL filtering from `data:image/svg+xml` to `data:image/svg`.

4. **Cloud Artifacts, OAuth2 & AI Protocol URL Validators**
   - `cloudArtifacts.ts` `assertSafeEndpointUrl()` requires `/^https?:\/\//i.test(trimmed)` while preserving the existing `http or https` error wording.
   - `auth.ts` `assertSafeEndpointUrl()` trims and requires `/^https?:\/\//i` before trusting `parsed.protocol`, throwing `ValdevraOAuthError('INVALID_PROVIDER_URL', ...)`.
   - `ai/protocols/security.ts` `validateProtocolUrl()` checks `/^https?:\/\//i` after `new URL()` parses `http:`/`https:` so malformed `http:`/`https:` throws `INVALID_CONFIG` while non-HTTP(S) schemes such as `ftp://` preserve `TOOL_PERMISSION_DENIED`.

## Verification Plan

- `core.test.ts` `Phase 173`: `isSafeRedirectTarget`, `Avatar`, `createActionHandler`, and `createRouteRequestHandler`.
- `react.test.tsx`: `ValdevraRscOutlet` rejects `http:evil.example/a`, `https:evil.example/b`, and `data:image/svg,<svg/>`.
- `server.test.ts`: `createS3ArtifactBackend` and `createOAuth2Client` reject missing-`//` HTTP(S) endpoints.
- `ai-protocols.test.ts`: `validateProtocolUrl` rejects missing-`//` HTTP(S) as `INVALID_CONFIG` and keeps `ftp://` as `TOOL_PERMISSION_DENIED`.
- Co-execute `compile_applet` and `lint_applet`, then run solo `npm run release:dry-run` (all browser bundle budgets unchanged).
