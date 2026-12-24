# ADR-209: SSR ETag Backslash Parity, ISR Credential/Timestamp Guards, RSC Action ID/Origin Trimming & Tenancy Hardening

- **Date**: 2026-12-24
- **Status**: Accepted & Verified
- **Packages**: `@valdevra/server` (`src/valdevra/{ssr,staticRender,rsc,tenancy}.ts`)

## Context
A focused audit of the server-side rendering, static/ISR, RSC Flight, and multi-tenant isolation modules identified subtle correctness and defense-in-depth gaps:
1. **`ssr.ts`**:
   - `splitIfNoneMatchTokens()` checked only the immediately preceding character (`header[i - 1] !== '\\'`), misparsing quotes preceded by even-length backslash runs (e.g. `"a\\"`) as escaped and leaving `inQuotes` stuck open across subsequent ETag tokens.
   - `compileAppRoutes().renderPage()` spread `matchResult.params`, `explicitParams`, `matchResult.query`, and `explicitQuery` directly, allowing own `__proto__`/`constructor`/`prototype` keys to pass through.
   - `mountEndpoints()` omitted HTTP `101` from its null-body status guard (unlike `RenderCache.toResponse()`).
   - `createRenderCache()` sanitized/rejected only `/[\r\n\0]/` instead of all ASCII control characters (`/[\u0000-\u001f\u007f]/`).
2. **`staticRender.ts`**:
   - `normalizeStaticTag()` stripped only `/[\r\n\0]/g` instead of all ASCII control characters, allowing tab/ESC bytes into `x-valdevra-tags`.
   - `createIsrEngine().resolve()` did not reject URLs with embedded userinfo credentials (`username`/`password`).
   - `createIsrEngine().revalidateTag()` returned the raw input `tag` instead of `normalizedTag`.
   - `createIsrEngine().pruneExpired()` did not validate non-finite or out-of-range `nowMs` timestamps.
3. **`rsc.ts`**:
   - `readActionBody()` did not skip empty or undefined stream chunks.
   - `createRscHandler()` allowed registering action IDs containing ASCII control characters even though runtime dispatch rejects them with HTTP `400`.
   - `createRscHandler()` evaluated `origin || referer || ''` without trimming, causing whitespace-only `Origin` headers to block valid `Referer` headers.
4. **`tenancy.ts`**:
   - `registerTenant()` copied `input.metadata` via spread instead of filtering unsafe prototype keys, and `setStatus()` returned the mutable internal `TenantRecord`.
   - `getTenant()` threw on non-string runtime inputs.
   - `resolveTenantFromRequest()` stripped ports from bracketed IPv6 hosts with `/:\d+$/`, corrupting unported literals such as `[2001:db8::1]` into `[2001:db8:`.
   - Path-prefix tenant resolution did not enforce a segment boundary when `pathPrefix` lacked a trailing `/`, allowing `/t` to match `/tenants/...`, and did not reject control characters in resolved tenant identifiers across strategies.

## Decision
1. **`src/valdevra/ssr.ts`**:
   - Count consecutive preceding backslashes in `splitIfNoneMatchTokens()` (even count toggles quote state).
   - Add `mergeSafeStringProps()` backed by `setSafeStringProp()` and apply it to `resolvedParams`/`resolvedQuery` in `compileAppRoutes().renderPage()`.
   - Include `101` in `mountEndpoints()`'s null-body status handling.
   - Strip/reject all ASCII control characters (`/[\u0000-\u001f\u007f]/`) in `createRenderCache().normalizeRenderTag()` and `toResponse()`.
2. **`src/valdevra/staticRender.ts`**:
   - Strip `/[\u0000-\u001f\u007f]/g` in `normalizeStaticTag()`.
   - Reject credentialed request URLs (`urlObj.username || urlObj.password`) with HTTP `400` in `createIsrEngine().resolve()`.
   - Return `normalizedTag` from `revalidateTag()`.
   - Clamp/fallback invalid `nowMs` values via `isValidStaticTimestamp()` in `pruneExpired()`.
3. **`src/valdevra/rsc.ts`**:
   - Skip empty/undefined chunks in `readActionBody()`.
   - Reject ASCII control characters in action IDs at `createRscHandler()` registration time.
   - Trim `Origin` and `Referer` before CSRF comparison in `createRscHandler()`.
4. **`src/valdevra/tenancy.ts`**:
   - Add `sanitizeTenantMetadata()` and `cloneTenantRecord()`, applying them in `registerTenant()`, `setStatus()`, and `listTenants()`.
   - Guard `typeof idOrSlug !== 'string'` in `getTenant()`.
   - Fix bracketed IPv6 port stripping to `/\]:\d+$/`.
   - Enforce a path-segment boundary and handle trailing/non-trailing `pathPrefix` cleanly.
   - Reject ASCII control characters in any resolved tenant identifier before lookup.

## Consequences
- All four server-only modules remain zero-dependency and browser bundles (`@valdevra/core`, `@valdevra/core/view`) are untouched.
- Regression coverage added in `packages/server/src/server.test.ts` (Phase 191 / `ADR-209`).
