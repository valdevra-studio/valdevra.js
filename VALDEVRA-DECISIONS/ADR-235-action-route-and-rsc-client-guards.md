# ADR-235: Action, Route, and RSC Client Redirect Blocking and Input Hygiene

- **Status:** Accepted
- **Date:** 2026-12-24
- **Scope:** `src/valdevra/rscClient.tsx`, `src/valdevra/data.ts`, `src/valdevra/router.ts`, `packages/react/src/react.test.tsx`, `packages/core/src/core.test.ts`

## Context
The remaining client-side mutation/action transport helpers (`callRscAction`, `createActionClient`, and `createRemoteRouteClient`) used default `fetch` redirect-following behavior, allowing a `3xx` response to forward CSRF tokens, action identifiers, or custom headers to another origin. In addition:
- `callRscAction()` did not guard against non-string `actionId`, unsafe/control-character `endpoint` URLs (including embedded credentials), or control-character/unsafe custom header entries before passing them to `new Headers()`.
- `createActionClient().call()` did not reject untrimmed control characters in `targetUrl`, `ref.id`, or `csrfToken`.
- `createRemoteRouteClient()` did not reject control characters in `baseUrl` or `rawPath`.

## Decision
1. Harden `callRscAction()` in `src/valdevra/rscClient.tsx`:
   - Guard against non-string `actionId` before `.trim()`.
   - Validate `endpoint` as a non-empty, control-character-free URL passing `isSafeFlightUrl()`.
   - Validate custom header entries against control characters and skip unsafe prototype keys while keeping protocol header overrides (`content-type`, `x-valdevra-action`).
   - Pass `redirect: 'manual'` and return `{ ok: false, actionId, error }` on `3xx` responses.
2. Harden `createActionClient().call()` in `src/valdevra/data.ts`:
   - Reject control characters in `targetUrl`, `ref.id`, and `csrfToken`.
   - Pass `redirect: 'manual'` and throw `ValdevraDataError('ACTION_EXECUTION_ERROR', ...)` on `3xx` responses.
3. Harden `createRemoteRouteClient()` in `src/valdevra/router.ts`:
   - Reject control characters in `baseUrl` and `rawPath` inside `buildTargetUrl()`.
   - Pass `redirect: 'manual'` and throw on `3xx` responses in `submitAction()`.

## Consequences
- All client-side action and RSC mutation transports refuse unsafe inputs and unexpected redirects while keeping `@valdevra/core` browser ESM bundle within its `153,600 B` gzip budget.
- Zero external runtime dependencies are added.
