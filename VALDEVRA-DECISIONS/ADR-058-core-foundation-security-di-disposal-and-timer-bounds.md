# ADR-058: Core Foundation Security, DI Multi-Binding & Disposal, and Timer/Numeric Bounds

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/{security,i18n,styles,di,form,view,runtime}.ts`, `packages/core/src/core.test.ts`

## Context
Phases 54–60 hardened server, AI, store, telemetry, data, and router modules against `NaN`/`Infinity` limit bypasses, prototype-polluting keys, CR/LF cookie/header injection, cycle stack overflows, and unclamped `setTimeout` delays. An audit of the core foundational modules uncovered equivalent gaps in:

1. **Security primitives (`security.ts`)**: `NaN` byte lengths returned empty CSP nonces/tokens, `NaN` `maxAgeSec`/`maxBytes`/`maxDepth`/`ttlMs`/`toleranceMs`/`cost` bypassed HSTS/payload/depth/CSRF/rate-limit safeguards, `sanitizeObjectKeys()` lacked cycle protection, `createCsrfTokenManager()` lacked CR/LF/semicolon guards on cookie/header attributes, `createRequestSigner().sign()` accepted non-finite timestamps, and `createSafeFetch()` leaked caller `abort` listeners while leaving `timeoutMs` unclamped.
2. **i18n & styles (`i18n.ts`, `styles.ts`)**: `serializeLocaleCookie()` accepted CR/LF/semicolon cookie path/SameSite values and emitted `Max-Age=NaN`, `createI18n()` lacked `UNSAFE_KEYS` filtering on initial catalog keys and `hasOwnProperty` reads on `catalogs`, and `renderResponsivePicture()` emitted `width="NaN"`/`height="NaN"`.
3. **DI container (`di.ts`)**: `detectCaptiveDependencies()` and `validateGraph()` inspected only the last descriptor registered for a `multi: true` token, `resolveOwnedAsync()` cached and leaked instances created after container disposal, `scope.dispose()`/`container.dispose()` aborted on the first failing disposer (skipping remaining cleanups), and `scope.isDisposed()`/`container.isDisposed()` did not propagate parent container disposal.
4. **Forms, views & runtime (`form.ts`, `view.ts`, `runtime.ts`)**: `NaN` file sizes bypassed `validateFormFiles()` size limits, and `setTimeout` delays for form async validation/drafts, `renderViewToStream()`, and runtime health probes lacked `Number.isFinite` and `2_147_483_647 ms` clamping.

## Decision
- Add portable `clampInt`/`clampFinite` (`MAX_TIMEOUT_MS = 2_147_483_647`) helpers in `security.ts` and harden nonce/token generation, HSTS, `sanitizeFilename()`, `sanitizeObjectKeys()` (with ancestor `WeakSet` cycle detection), `safeJsonParse()`, `createCsrfTokenManager()`, `createRequestSigner()`, `createRateLimiter()` (denying non-finite `cost`), and `createSafeFetch()` (removing caller `abort` listeners in `finally`).
- Reject CR/LF/semicolon/null cookie attributes and invalid `SameSite` values, normalize non-finite `maxAgeSeconds`, and enforce `UNSAFE_KEYS`/`hasOwnProperty` catalog safety in `i18n.ts`.
- Emit `width`/`height` in `renderResponsivePicture()` (`styles.ts`) only when finite and positive.
- Add `getAllDescriptorEntries()` in `di.ts` so `detectCaptiveDependencies()` and `validateGraph()` cover every `multi: true` binding; dispose and reject (`CONTAINER_DISPOSED`) async resolutions completing after disposal; aggregate disposal errors while finishing all remaining disposers; and propagate parent disposal through `isDisposed()`.
- Normalize non-finite file sizes and reject invalid sizes in `form.ts`, and enforce `Number.isFinite` + `[0/1, 2_147_483_647 ms]` timer clamping across `form.ts`, `view.ts`, and `runtime.ts`.

## Consequences
All core foundational modules now enforce fail-closed numeric, timer, cycle, header/cookie, prototype, multi-binding graph, and disposal guarantees with zero new external runtime dependencies and full browser/Edge/Node portability.
