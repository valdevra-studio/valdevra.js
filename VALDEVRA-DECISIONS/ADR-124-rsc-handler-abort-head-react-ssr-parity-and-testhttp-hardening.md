# ADR-124: RSC Handler Abort/`HEAD` Support, React SSR Document Parity & `testHttp` Hardening

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/rsc.ts`, `packages/react/src/server.tsx`, `src/valdevra/testHttp.ts`, `packages/server/src/server.test.ts`, `packages/react/src/react.test.tsx`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`

## Context

An enterprise audit of the server-side RSC handler, React SSR document helper, and HTTP test harness surfaced six concrete defects (all outside `@valdevra/core` browser bundles, preserving zero bundle overhead on tight core budgets):

1. **`createRscHandler()` missing abort/timeout propagation & `HEAD` short-circuit**: Client disconnects and slow async Server Components were not linked to `request.signal` or an optional `timeoutMs`, and `HEAD` requests executed full streaming SSR.
2. **RSC action `actionId` control-char reflection & `'args' in record` prototype lookup**: Control characters in `x-valdevra-action` or `body.actionId` were reflected in `404` responses, and `'args' in record` inspected the prototype chain.
3. **`renderRscFlightStream()` `emitFrame()` safety**: `JSON.stringify(payload)` assumed a string result instead of coalescing `undefined` to `'null'`.
4. **`renderReactElementToSsrDocument()` option drift**: `lang`, `nonce`, and `headTags` added to `renderSsrDocument()` (`ADR-070`) were not forwarded by the React SSR wrapper.
5. **`testHttp.ts` `buildFetchFromPipeline()` null-body status crash & JSON parsing**: Middleware returning `101`/`204`/`205`/`304` (such as `responseCache` `304 Not Modified`) with a body threw `TypeError` in `new Response()`; malformed JSON threw raw `SyntaxError` instead of HTTP `400`; parsed JSON was not stripped of prototype-polluting keys; and `responseHeaders` skipped `setSafeTestHttpProp()`.
6. **`testHttp.ts` cookie expiration & `structuralEqual()` gaps**: `parseSetCookiePair()` ignored `Expires` dates in the past and whitespace around `=`; `structuralEqual()` lacked `Date` equality and cycle guards.

## Decision

1. Forward `signal: request.signal` and optional `timeoutMs` from `createRscHandler()` into `renderRscFlightStream()`, short-circuit `HEAD` with Flight headers and a `null` body, reject control chars in `actionId` with HTTP `400`, check own-property `args`, and coalesce `JSON.stringify(payload) ?? 'null'` in `emitFrame()`.
2. Extend `renderReactElementToSsrDocument()` to forward `lang`, `nonce`, and `headTags` to `renderSsrDocument()`.
3. Guard all null-body statuses (`101`, `204`, `205`, `304`), sanitize/catch JSON request bodies, guard response headers, handle `Expires`/whitespace `Max-Age` cookie deletion, and add `Date` + cycle guards to `structuralEqual()` in `testHttp.ts`.

## Verification

- Covered by `ADR-124` regression tests in `packages/server/src/server.test.ts` and `packages/react/src/react.test.tsx`.
- Verified via workspace test suites, compatibility bundle checks, docs/workflow checks, strict CLI audits, `pack:check`, and `compile_applet` + `lint_applet`.
