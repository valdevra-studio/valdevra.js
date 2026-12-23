# ADR-199: Fail-Closed Router, Data & Artifact JSON Depth Guards

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 181

## Context

Completing the depth-guard audit begun in `ADR-198`, the remaining three JSON sanitizers that returned raw unsanitized objects past nesting depth `32` were:

1. `src/valdevra/router.ts` (`sanitizeRouterPayload()`)
2. `src/valdevra/data.ts` (`sanitizeJsonTree()`)
3. `src/valdevra/artifacts.ts` (`sanitizeArtifactJson()`)

All callers (`createRouteRequestHandler()`, `createRemoteRouteClient()`, `parseNdjsonFrame()`, `createActionHandler()`, and `createArtifactStore().verifySignedAccessToken()`) already wrap these sanitizers in `try/catch` blocks returning HTTP `400`, `null`, or typed errors.

## Decision

- Throw `RangeError` when nesting depth exceeds `32` in `sanitizeRouterPayload()`, `sanitizeJsonTree()`, and `sanitizeArtifactJson()` instead of returning raw unsanitized objects.

## Consequences

- Closes the final three silent unsanitized-return depth bypasses across `@valdevra/core` and `@valdevra/server`.
- Deeply nested JSON payloads fail closed with HTTP `400` (router/data) or `null` (artifact signed token verification).
- Covered by regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts`.
