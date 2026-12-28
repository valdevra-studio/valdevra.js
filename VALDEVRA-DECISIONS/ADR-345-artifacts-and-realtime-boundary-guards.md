# ADR-345: Artifacts and Realtime Boundary Guards

- **Date:** `2026-12-28`
- **Status:** Accepted
- **Scope:** `src/valdevra/artifacts.ts`, `src/valdevra/realtime.ts`, `packages/server/src/server.test.ts`
- **Browser Core Bundle Impact:** `0 B` (`@valdevra/core` does not import either module directly or transitively)

## Context

Under **Master Engineering Directive V8.0**, a boundary-safety audit of `src/valdevra/artifacts.ts` and `src/valdevra/realtime.ts` identified malformed-input and remote-envelope gaps:

1. **`src/valdevra/artifacts.ts`**
   - `createMemoryArtifactBackend().put()` and `toMetaOnly()` assumed `record` was a plain object with a string `key` and object `metadata`.
   - `createArtifactStore()` did not guard `options` or `signingSecret`, and `assertSafeArtifactKey()` coerced non-strings via `String(rawKey ?? '')` instead of rejecting them.
   - `save()` accessed `input.ownerId.trim()` and `bytes.byteLength` without validating plain-object `input`, string `ownerId`, `string | Uint8Array` `data`, or string `contentType`/`sessionId`.
   - `openReadStream()` threw on `null` `opts`, `load()` only checked `typeof optionsOrVersion === 'object'` (matching arrays), `listByOwner()` accepted non-string IDs, and `createSignedAccessToken()` / `verifySignedAccessToken()` / `createSignedAccessUrl()` lacked plain-object and string checks.
2. **`src/valdevra/realtime.ts`**
   - `createChannelClient()` did not guard `options`, and `switchRoom()` called `nextRoom.trim()` without a string check.
   - `createMemoryRealtimeAdapter().subscribe()` accepted non-function handlers.
   - `normalizeHeaders()` allowed arrays through `if (!headers)`.
   - `createRealtimeHub()` did not guard `options`, `instanceId`, `now`, `scalingAdapter`, `publishRateLimit`, `attachConnection()` `ctx`, `createSseSubscription()` `roomName`/`subOptions`, `pruneStaleConnections()` `nowMs`, or `getRoomSnapshot()` `roomName`.
   - `applyRemoteScalingEnvelope()` did not validate incoming remote envelope shape or `channel:event` `record.id`, and `publishToRoom()` threw `TypeError` on non-string `roomName`/`input.event` or non-object `input`.

## Decision

Added `isPlainRecord()` and targeted boundary guards across both modules without altering valid runtime contracts:

- **`artifacts.ts`**: Validated `put()` records, `metadata`, `options`, `signingSecret`, non-string keys, `save()` inputs/`data`/`contentType`/`sessionId`, `load()`/`openReadStream()` options, `listByOwner()`, and token/URL helpers.
- **`realtime.ts`**: Validated `createChannelClient()` options and `switchRoom()`, `createMemoryRealtimeAdapter().subscribe()`, `normalizeHeaders()`, `createRealtimeHub()` options/callbacks/rate-limit config, `applyRemoteScalingEnvelope()` shape and event record IDs, `attachConnection()`, `publishToRoom()`, `createSseSubscription()`, `pruneStaleConnections()`, and `getRoomSnapshot()`.

## Verification

- Added regression test `ADR-345: artifacts and realtime enforce boundary guards on options, payloads, records, scaling envelopes, and callbacks` in `packages/server/src/server.test.ts`.
- Synced analytics snapshots and tracking docs to `ADR-345` / `snap-0002-adr-345` (`336` ADRs, `568` workspace tests, `406` Markdown docs).
- `@valdevra/core` browser bundle overhead remains `0 B`.
