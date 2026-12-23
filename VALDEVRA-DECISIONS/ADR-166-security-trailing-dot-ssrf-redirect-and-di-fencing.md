# ADR-166: Security Trailing-Dot SSRF & Redirect Guards and DI Multi-Singleton/Scope Fencing

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/security.ts`, `src/valdevra/di.ts`, `packages/core/src/core.test.ts`

## Context

Following `ADR-165`, an audit of the security helpers (`security.ts`) and dependency injection container (`di.ts`) surfaced four concrete edge cases:

1. `validateOutboundUrl()` stripped trailing FQDN dots inside `isPrivateOrReservedHostname()`, but passed the raw dotted hostname into `matchesHostPattern()`, allowing `https://evil.example./` to bypass `blockedHosts: ['evil.example']`.
2. `createSafeFetch()` called `new URL(location, check.normalizedUrl)` without catching `TypeError` on malformed redirect `Location` headers.
3. `createContainer().dispose({ keepAlive: true })` disposed multi-singleton instances via `rootTransientDisposables`, but never reset `multiSingletons` or `multiSingletonPromises`, causing subsequent `resolveAll()` calls to return already-disposed instances.
4. `createScope().clear()` mutated `scopedTransientDisposables.length = 0` in place and lacked a scope epoch check in `resolveOwnedAsync()`, allowing in-flight async scoped/transient resolutions started before `clear()` or `scope.dispose()` to leak into the cleared/disposed scope.

## Decision

1. **Security & SSRF Protection (`src/valdevra/security.ts`)**
   - Strip trailing FQDN dots on hostnames in `validateOutboundUrl()` and on both hostnames and patterns in `matchesHostPattern()`.
   - Wrap `new URL(location, check.normalizedUrl)` in `createSafeFetch()` in `try/catch` and throw `ValdevraSecurityError('INVALID_URL', ..., 400)`.

2. **Dependency Injection Lifecycle (`src/valdevra/di.ts`)**
   - Change `multiSingletons` and `multiSingletonPromises` to `let` and reassign fresh `WeakMap`s in `dispose()` so `keepAlive: true` never returns disposed multi-singletons.
   - Track `scopeEpoch` in `createScope()`, replace `scopedTransientDisposables = []` on `clear()`, and pass `isScopeStale` through `resolveOwnedAsync()` so stale non-singleton resolutions are disposed and rejected with `CONTAINER_DISPOSED`.

## Verification

- Added Phase 159 (`ADR-166`) regression test in `packages/core/src/core.test.ts`.
- Verified via `core.test.ts`, workspace tests, compatibility bundle budgets, docs check, strict typecheck, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
