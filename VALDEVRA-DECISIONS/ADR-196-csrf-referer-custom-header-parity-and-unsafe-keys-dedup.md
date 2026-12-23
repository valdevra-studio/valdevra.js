# ADR-196: CSRF `Referer` / Custom-Header Parity and Shared `UNSAFE_KEYS` Dedup

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/{data,edgeHttp,htmlInternals,form,i18n,store,env,telemetry,governance}.ts`, `packages/{core,server}/src/*.test.ts`, status/changelog/roadmap docs

## Context

Following `ADR-195` (`router.ts`), two small CSRF parity gaps remained:

1. `createActionHandler()` (`src/valdevra/data.ts`) checked `Boolean(request.headers.get('x-requested-with'))`, allowing whitespace-only or CR/LF custom headers when `Origin` and `Referer` were absent.
2. `cookieCsrfGuard()` (`src/valdevra/edgeHttp.ts`) inspected only `Origin`, allowing an empty/absent `Origin` combined with a cross-origin `Referer` and `X-Requested-With` to pass through via the custom-header fallback (unlike `router.ts`, `data.ts`, and `rsc.ts`).

Additionally, six remaining `@valdevra/core` modules (`form.ts`, `i18n.ts`, `store.ts`, `env.ts`, `telemetry.ts`, `governance.ts`) still duplicated `new Set(['__proto__', 'constructor', 'prototype'])` instead of reusing internal `UNSAFE_KEYS` from `src/valdevra/htmlInternals.ts`.

## Decision

1. **`src/valdevra/data.ts`**: Trim `x-requested-with` and reject empty/whitespace or CR/LF values in `createActionHandler()` CSRF validation.
2. **`src/valdevra/edgeHttp.ts`**: Fall back from empty/absent `Origin` to `Referer` (`csrfSrc = origin || referer`) in `cookieCsrfGuard()` before permitting the `hasCustomHeader` fallback.
3. **`@valdevra/core` `UNSAFE_KEYS` dedup**: Replace the six remaining duplicate `Set(['__proto__', 'constructor', 'prototype'])` declarations with imports from internal `src/valdevra/htmlInternals.ts` (zero behavioral change, cleaner runtime allocations, more browser ESM gzip headroom).
4. **Tests**: Add `Phase 176` (`packages/core/src/core.test.ts`) and `ADR-196` (`packages/server/src/server.test.ts`) regression tests.

## Consequences

- Achieves uniform CSRF `Origin`/`Referer`/`x-requested-with` validation across `router.ts`, `data.ts`, `rsc.ts`, and `edgeHttp.ts`.
- Eliminates all 9 duplicate prototype-key `Set` declarations across core modules (`router`, `data`, `view`, `form`, `i18n`, `store`, `env`, `telemetry`, `governance`).
