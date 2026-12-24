# ADR-216: Untrimmed Control-Character Guards in ISR Resolve, Asset Styles/Manifests & RSC Actions

- **Status**: Accepted
- **Date**: 2026-12-24
- **Modules**: `src/valdevra/staticRender.ts`, `src/valdevra/styles.ts`, `src/valdevra/rscClient.tsx`

## Context

Completing the untrimmed ASCII control-character audit started in `ADR-214`/`ADR-215` found three remaining `.trim()`-before-regex sites where vertical tab / form-feed (`\x0b`, `\x0c`) characters were silently stripped prior to validation:

1. **`staticRender.ts` (`createIsrEngine().resolve()`)**: checked control characters on `trimmedUrl` instead of raw `rawUrl`.
2. **`styles.ts` (`isSafeAssetScheme()`, `buildAssetManifest()`)**: checked control characters on `trimmed` URL and `basePath` after `.trim()` had already removed trailing/leading `\x0b`/`\x0c`.
3. **`rscClient.tsx` (`callRscAction()`)**: checked `CONTROL_CHAR_RE` on `actionId` after `options.actionId.trim()`.

## Decision

- Reuse shared `CONTROL_CHAR_RE` (and `HTTP_HIER_RE` in `staticRender.ts`) from `htmlInternals.ts` in `staticRender.ts` and `styles.ts`.
- Validate raw untrimmed `rawUrl`, asset `url`, manifest `basePath` (including `\`), and RSC `options.actionId` against `CONTROL_CHAR_RE` before calling `.trim()`.

## Verification

- Added `ADR-216` regression tests in `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, and `packages/react/src/react.test.tsx`.
- Verified via workspace/root tests, compatibility checks (including strict typechecks and browser ESM bundle budgets), docs check, strict lint/a11y/SEO/security audits, production build + smoke test, and `compile_applet` + `lint_applet`.
