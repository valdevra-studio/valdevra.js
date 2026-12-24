# ADR-222: Rendering Parity, Scheduler Timer Cleanup, Shared Streaming HTML5 Scanner & RSC Fallback Error Escaping

- **Date:** 2026-12-24
- **Status:** Accepted
- **Scope:** `src/valdevra/view.ts`, `src/valdevra/rsc.ts`, `src/valdevra/streaming.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, `packages/react/src/react.test.tsx`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`

## Context

A verification sweep against the Complete Professional Rendering Engine specification surfaced five concrete rendering parity and hygiene defects plus one stale test assertion introduced when `ADR-221` added the `Integrations` tab in `StudioView.tsx`:

1. **Baseline test failure (`packages/react/src/react.test.tsx:169`)**: `StudioView.tsx` shortened the inspector tab label from `Output & Logs` to `Output` in `ADR-221`, leaving the static-markup test asserting `'Output &amp; Logs'`.
2. **Document `lang` control-char parity (`src/valdevra/view.ts:1371`)**: `ssr.ts` and `streaming.ts` already reject ASCII control characters in `lang` via `CONTROL_CHAR_RE` and fall back to `'en'`, whereas `renderValdevraPage()` only trimmed `options.lang`.
3. **CSR/SSR invalid tag-name parity (`src/valdevra/view.ts:2519`)**: SSR `renderOpeningTag()` requires tag names to start with an ASCII letter (`/^[a-zA-Z]/`), while CSR `appendChildView()` only checked `if (!tag)`, allowing non-letter-leading tags such as `'123div'` or `'-bad'` to reach `host.createElement()`.
4. **Scheduler `clear()` timer cleanup (`src/valdevra/view.ts:3405`)**: `createRenderScheduler().clear()` emptied pending queues and updated `stats.cancelled`, but left scheduled `frame`/`idle` timers active until they fired empty.
5. **RSC fallback `E`-frame Unicode separator escaping (`src/valdevra/rsc.ts:246`)**: `emitFrame()` escaped `\u2028`/`\u2029` on its primary serialization path, but omitted the same replacement on its `catch`-block fallback `E`-frame serializer.
6. **Duplicate HTML5 comment & tag-end scanning (`src/valdevra/streaming.ts:107-222`)**: `neutralizeUnmatchedTemplateClose()` and `findRawTextCloseEnd()` maintained a local duplicate of the HTML5 comment and tag-end scanner already shared in `src/valdevra/htmlInternals.ts` (`HTML_COMMENT_RE`, `scanTagEnd`).

## Decision

1. Update `packages/react/src/react.test.tsx` to assert `>Output<` and `>Integrations<`, keeping the compact 6-tab inspector bar intact.
2. Import `CONTROL_CHAR_RE` in `src/valdevra/view.ts` and fall back to `'en'` in `renderValdevraPage()` whenever `lang` contains ASCII control characters or is blank.
3. Align `appendChildView()` in `src/valdevra/view.ts` with `renderOpeningTag()` by rejecting any tag that does not match `/^[a-zA-Z]/`.
4. Call `cancelTimer('frame')` and `cancelTimer('idle')` inside `createRenderScheduler().clear()` while keeping the scheduler reusable for future `schedule()` calls.
5. Escape `\u2028` and `\u2029` in the `emitFrame()` `catch`-block fallback `E`-frame JSON in `src/valdevra/rsc.ts`.
6. Reuse `HTML_COMMENT_RE` and `scanTagEnd()` from `src/valdevra/htmlInternals.ts` inside `src/valdevra/streaming.ts` and remove the duplicate `scanHtmlTagEnd()` helper.

## Verification

- Regression tests added in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` under `ADR-222`.
- Full repository verification executed across `typecheck:strict`, `check:declarations`, `npm test`, `build:packages`, `test:workspaces`, `test:compatibility`, `pack:check`, `workflows:check`, `valdevra` (`doctor`, `lint`, `audit a11y/seo/security --strict`), `build`, `test:production-server`, `docs:check`, `compile_applet`, and `lint_applet`.
