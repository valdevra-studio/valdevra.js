# ADR-165: RSC Reader Lock Release, URL Origin Validation & Dialog/Combobox Guards

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/rsc.ts`, `src/valdevra/viewComponents.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-164`, an audit of the RSC Flight streaming/handler module (`rsc.ts`) and native accessible view components (`viewComponents.ts`) identified four concrete edge cases:

1. `renderRscFlightStream().collectText()` did not release its `ReadableStreamDefaultReader` lock when `reader.read()` threw or rejected.
2. `createRscHandler()` validated the `Origin` header and `allowedOrigins` using string trimming instead of `new URL(...).origin`, causing default-port mismatches (e.g., `https://app.example:443` vs `https://app.example`) and allowing malformed non-URL or opaque `null` `Origin` values through inconsistent parsing compared to `Referer`.
3. `Dialog`'s `resolvePortalTarget()` called `document.querySelector(raw)` without catching `SyntaxError` on invalid CSS selector strings.
4. `Combobox`'s outside-click handler (`onDocClick`) closed the popup without resetting `activeIdx` to `-1`, leaving stale highlight state so reopening via `ArrowUp` did not target the last enabled option.

## Decision

1. **RSC Flight Stream & Handler (`src/valdevra/rsc.ts`)**
   - Wrap the `reader.read()` loop in `renderRscFlightStream().collectText()` with `try { ... } finally { reader.releaseLock(); }` so reader locks are always released on error.
   - Extract a shared `parseOrigin()` helper in `createRscHandler()` using `new URL(raw.trim()).origin.toLowerCase()` (returning `null` for malformed URLs and opaque `'null'` origins) and apply it uniformly to `Origin`, `Referer`, and `allowedOrigins`.

2. **Native Accessible View Components (`src/valdevra/viewComponents.ts`)**
   - Wrap `document.querySelector(raw)` in `Dialog`'s `resolvePortalTarget()` in `try/catch`, falling back to `document.body ?? null` on invalid selector errors.
   - Extract a `closePopup()` helper inside `Combobox` (`open.set(false); filtering.set(false); activeIdx.set(-1);`) and reuse it in `selectOption()`, `onDocClick()`, and `Escape` handling.

## Verification

- Added Phase 158 (`ADR-165`) regression test in `packages/core/src/core.test.ts` and `ADR-165` regression test in `packages/server/src/server.test.ts`.
- Verified via `core.test.ts`, `server.test.ts`, workspace tests, compatibility bundle budgets, strict typecheck, docs check, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
