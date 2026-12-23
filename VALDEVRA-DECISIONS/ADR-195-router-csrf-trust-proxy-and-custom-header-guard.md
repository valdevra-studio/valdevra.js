# ADR-195: Router CSRF `trustProxy` Fail-Closed Default and Custom-Header Validation

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/router.ts`, `packages/core/src/core.test.ts`, `COMPATIBILITY.md`, status/changelog/roadmap docs

## Context

`tenancy.ts` (`ADR-049`) and `edgeHttp.ts` (`ADR-052`) already default `trustProxy` to `false` so unverified `X-Forwarded-Host` headers cannot spoof host identity. However, `createRouteRequestHandler()` in `src/valdevra/router.ts` still unconditionally trusted `x-forwarded-host` ahead of `host` during CSRF `Origin`/`Referer` comparison, and accepted any truthy `x-requested-with` header value (including whitespace-only or CR/LF values) as a CSRF fallback when `Origin` and `Referer` were absent.

Separately, `COMPATIBILITY.md` still listed `^1.1.0` for workspace peer ranges while all dependent `packages/*/package.json` manifests use `^1.1.1`.

## Decision

1. **`CreateRouteRequestHandlerOptions.trustProxy?: boolean`**: Default to `false` (fail-closed), matching `tenancy.ts` and `edgeHttp.ts`. Only read `x-forwarded-host` when `options.trustProxy === true`.
2. **Custom header validation**: Trim `x-requested-with` and reject empty/whitespace or CR/LF-containing values in the CSRF fallback branch.
3. **Bundle discipline**: Reuse `request.headers.get` via a local `h(k)` helper in `router.ts` and extract shared `UNSAFE_KEYS` into internal `src/valdevra/htmlInternals.ts` (reused by `router.ts`, `data.ts`, and `view.ts`) to keep `@valdevra/core` browser ESM gzip within its `153,600 B` ceiling.
4. **Tests & docs**: Update the `ADR-085` router CSRF test in `packages/core/src/core.test.ts` to assert fail-closed `403` on spoofed `x-forwarded-host` and blank `x-requested-with` while verifying `trustProxy: true`, and update `COMPATIBILITY.md` peer range text from `^1.1.0` to `^1.1.1`.
5. **`ADR-194` error-message fix**: In `src/valdevra/auth.ts` `createAuthorizationUrl()`, move the `/^https?:\/\//i` check immediately after `parsedRedirect.protocol` validation so non-`http(s)` schemes such as `javascript:` preserve the existing `Disallowed OAuth redirectUri protocol:` error message expected by `src/valdevra/valdevra.test.ts`.

## Consequences

- Closes the last unconditional `X-Forwarded-Host` CSRF spoofing vector across the framework.
- Callers behind a trusted reverse proxy that sets `X-Forwarded-Host` without rewriting `Host` must opt in explicitly with `{ trustProxy: true }`.
- Zero new runtime dependencies; `@valdevra/core` stays under its browser ESM gzip budget.
