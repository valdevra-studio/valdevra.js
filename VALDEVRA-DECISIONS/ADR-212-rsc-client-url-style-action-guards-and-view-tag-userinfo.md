# ADR-212: RSC Client Credential/Style/Action Hardening & View Tag/Userinfo Guards

- **Status**: Accepted
- **Date**: 2026-12-24
- **Modules**: `src/valdevra/rscClient.tsx`, `src/valdevra/view.ts`

## Context

Continuing the rendering engine hardening pass after `ADR-211` surfaced four concrete gaps across the RSC Flight client reconstructor and native SSR/DOM view engine:

1. **Credentialed `http(s)` URLs (`rscClient.tsx`, `view.ts`)**: Neither `isSafeFlightUrl()` nor `isSafeAttrUrl()` rejected embedded `http(s)://user:pass@` userinfo credentials, leaving them inconsistent with `viewInterop.ts` (`ADR-211`), `styles.ts` (`ADR-211`), `staticRender.ts` (`ADR-209`), and `buildPreloadLinks()` (`ADR-208`).
2. **Intrinsic `style` objects in RSC Flight (`rscClient.tsx`)**: `reconstructFlightNode()` verified only that `style` was a plain record on intrinsic elements without filtering unsafe CSS properties (`behavior`, `-moz-binding`, prototype keys) or unsafe values (`expression(...)`, `javascript:`, `vbscript:`, control chars, braces, `</style`, or unsafe `url(...)` targets).
3. **Strict `callRscAction()` response handling & `elemKey` finiteness (`rscClient.tsx`)**: `Boolean(parsed.ok ?? true)` treated truthy non-boolean payloads such as `{ ok: "false" }` as successful; fallback/error returns used untrimmed `options.actionId` instead of trimmed `actionId`; and numeric `elemKey` accepted `NaN`/`Infinity`.
4. **Invalid HTML tag name sanitization (`view.ts`)**: `renderOpeningTag()` stripped non-`[a-zA-Z0-9:-]` characters without requiring a leading ASCII letter, allowing malformed tags like `<123bad>` or `<-bad>` to be emitted.

## Decision

- Reject embedded `http(s)://user:pass@` credentials via `new URL()` inside both `isSafeFlightUrl()` (`rscClient.tsx`) and shared `hasHttpUserinfo()` (`htmlInternals.ts`, reused across `view.ts`, `viewInterop.ts`, and `styles.ts`), while preserving existing `img[src]` and CSS `url(data:image/svg+xml;...)` compatibility in `view.ts`.
- Share `escapeHtmlAttr()` and `safeNonceAttr()` in `htmlInternals.ts` across `view.ts` and `viewInterop.ts` to keep `@valdevra/core` and `@valdevra/core/view` comfortably under browser ESM budgets.
- Add `sanitizeFlightStyle()` in `rscClient.tsx` to sanitize intrinsic element `style` records consistently with `view.ts`'s `formatSafeStyle()`.
- In `callRscAction()`, treat `parsed.ok` strictly as boolean (`parsed.ok === undefined ? true : parsed.ok === true`) and return the trimmed `actionId` on fallback/error paths.
- Require `Number.isFinite(node[2])` for numeric `elemKey` in `reconstructFlightNode()`.
- Require `/^[a-zA-Z]/` on sanitized tag names in `renderOpeningTag()`.

## Verification

- Added `ADR-212` regression tests in `packages/react/src/react.test.tsx` and `packages/core/src/core.test.ts`.
- Verified via workspace/root tests, compatibility checks (including `@valdevra/core` and `@valdevra/core/view` browser bundle budgets), strict typecheck, docs check, strict lint/a11y/SEO/security audits, production build + production server smoke test, and `compile_applet` + `lint_applet`.
