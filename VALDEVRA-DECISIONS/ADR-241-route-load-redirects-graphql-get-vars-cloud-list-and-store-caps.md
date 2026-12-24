# ADR-241: Route Load Redirect Block, GraphQL GET Variables Cap, Cloud List Response Bounds, and Store Hydration Cap

**Date:** 2026-12-24  
**Status:** Accepted

## Context

Continuing our audit of outbound fetches and untrusted parsing boundaries identified four concrete gaps:

1. `src/valdevra/router.ts`: `createRemoteRouteClient().load()` did not pass `redirect: 'manual'` or reject `3xx` responses (unlike `submitAction()` and `createActionClient()`), allowing caller-supplied headers to follow redirects across hops.
2. `src/valdevra/graphql.ts`: `createGraphqlHandler()` enforced `maxBodyBytes` on `POST` bodies but parsed GET `variables` query parameters of arbitrary size before `JSON.parse()`.
3. `src/valdevra/cloudArtifacts.ts`: S3 `listObjectKeys()` and GCS `listObjects()` read unbounded HTTP response bodies (`res.text()` / `res.json()`), and GCS list JSON was neither parsed with structured error handling nor sanitized via `sanitizeCloudMeta()`.
4. `src/valdevra/store.ts`: `createStore()` passed raw `persistKey` storage payloads directly to `JSON.parse()` without a size cap.

## Decision

- In `src/valdevra/router.ts`: Updated `createRemoteRouteClient().load()` to set `redirect: 'manual'` and shared `assertNoRedirect()` across `load()` and `submitAction()` (cancelling the response body on `3xx` and throwing an explicit redirect error).
- In `src/valdevra/view.ts`: Reused shared `own` and `setOwn` from `runtimeInternals.ts` instead of local `hasOwnProp` / `Object.defineProperty` duplicates so `@valdevra/core` stays cleanly inside its `153,600 B` browser ESM gzip budget.
- In `src/valdevra/graphql.ts`: Checked UTF-8 byte length of GET `variables` against `maxBodyBytes` before `JSON.parse()`, returning HTTP `413` when exceeded.
- In `src/valdevra/cloudArtifacts.ts`: Added `MAX_CLOUD_LIST_BYTES` (`16 MiB`) and streaming `readCloudTextWithLimit()` (fast-rejecting oversized `Content-Length`, cancelling the `ReadableStream` on overflow, with non-streaming mock fallback), applied to both S3 `listObjectKeys()` and GCS `listObjects()` (with `try/catch` structured `GCS_LIST_FAILED` errors and `sanitizeCloudMeta()`).
- In `src/valdevra/store.ts`: Guarded `raw.length <= 1_048_576` before `JSON.parse(raw)` during `persistKey` hydration, matching `form.ts`'s `restoreDraft()` (`ADR-240`).

## Consequences

- Closes cross-hop header forwarding on remote route data loads, GET-based GraphQL size-cap bypasses, unbounded cloud listing responses, and oversized local storage hydration payloads.
- Zero new runtime dependencies and zero new cross-package module edges.
