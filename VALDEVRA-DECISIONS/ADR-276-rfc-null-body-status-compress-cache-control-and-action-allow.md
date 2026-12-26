# ADR-276: RFC 9110 Null-Body `101`/`205` Handling, Shared `Cache-Control` Parsing & Action `405` `Allow` Header

- **Date:** 2026-12-26
- **Status:** Accepted & Verified

## Context

Following `ADR-273`–`ADR-275`, a cross-module RFC 9110/9111 audit of HTTP response serialization, compression middleware, and Server Actions identified four remaining gaps:

1. **Null-body status parity (`src/valdevra/edgeHttp.ts`)**: `toWebResponse()` only cleared bodies and `content-length`/`transfer-encoding` for `204` and `304`, omitting `101` (`Switching Protocols`) and `205` (`Reset Content`). Returning a `205` response through `createFetchHandler()` passed a non-null body (`"null"` or handler string) into `new Response(...)`, throwing `TypeError` under the Fetch spec. `compressWebResponse()` likewise omitted `101` and `205`.
2. **Duplicate / naive `Cache-Control: no-transform` check (`src/valdevra/middleware.ts`)**: `compress()` still used substring `.includes('no-transform')`, causing quoted extensions such as `ext="no-transform"` to falsely suppress compression (the exact defect `ADR-274` fixed in `edgeHttp.ts`), and omitted `101` and `205`.
3. **Missing RFC 9110 §15.5.6 `Allow` header on action method mismatch (`src/valdevra/data.ts`)**: `createActionHandler()` emitted `Allow: GET, POST, PUT, PATCH, DELETE` on global unsupported-method `405` responses, but omitted `Allow` when an action existed and rejected the request method with `405`.
4. **Untrimmed `allowedOrigins` control characters (`src/valdevra/data.ts`)**: `createActionHandler()` trimmed `options.allowedOrigins` entries without checking `CONTROL_CHAR_RE` first (unlike `isSafeRedirectTarget()` in `router.ts` after `ADR-273`).

## Decision

1. Move `parseCacheControlDirectives()` from `src/valdevra/edgeHttp.ts` into internal shared `src/valdevra/runtimeInternals.ts` (kept out of public package barrels) so `edgeHttp.ts` and `middleware.ts` share a single quoted-string-aware RFC 9111 §5.2 parser without duplication.
2. In `src/valdevra/edgeHttp.ts`:
   - Reuse `parseCacheControlDirectives()` from `runtimeInternals.ts`.
   - Handle status `101` and `205` alongside `204` and `304` in both `compressWebResponse()` and `toWebResponse()`.
3. In `src/valdevra/middleware.ts`:
   - Skip `101` and `205` in `compress()`.
   - Replace substring `.includes('no-transform')` with `parseCacheControlDirectives(...).has('no-transform')`.
4. In `src/valdevra/data.ts`:
   - Allow optional `allow` parameter in `respondJson()` and emit `allow: actionDef.method ?? 'POST'` on action-level `405` responses.
   - Filter out `options.allowedOrigins` entries containing ASCII control characters before `.trim()`.
5. To keep `@valdevra/core` comfortably inside its `153,600 B` gzip budget without adding new abstractions:
   - Delegate `clampMinInt()` in `src/valdevra/governance.ts` to shared `sanitizeFiniteInt()` (`runtimeInternals.ts`).
   - Extract `toFormFileMeta()` in `src/valdevra/form.ts` reusing shared `sanitizeFiniteNumber()` (`runtimeInternals.ts`) across `parseFormData()` and `normalizeFormFiles()`.
6. Add regression tests in `packages/server/src/server.test.ts` and `packages/core/src/core.test.ts`.

## Consequences

- Returning `101` or `205` through `createFetchHandler()`, `compressWebResponse()`, or `compress()` obeys RFC 9110 null-body semantics without throwing.
- Quoted `Cache-Control` extension parameters like `ext="no-transform"` no longer suppress gzip/deflate compression in `compress()` middleware.
- Action-level `405` responses include the required `Allow` header, and `allowedOrigins` entries containing control characters are ignored consistently with `router.ts`.
- Zero new public APIs or external runtime dependencies are added.
