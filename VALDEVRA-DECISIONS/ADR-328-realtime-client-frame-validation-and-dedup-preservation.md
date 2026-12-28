# ADR-328: Realtime Client WebSocket Frame Validation & Dedup Preservation

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact (`realtime.ts` ships via `@valdevra/server` and `@valdevra/valdevra/server`)

## Context

An audit of `src/valdevra/realtime.ts` (`createChannelClient.onmessage`) found several unvalidated frame assumptions on incoming WebSocket messages:

1. Non-string frames (`Blob`, `Uint8Array`, `ArrayBuffer`) were coerced via `String(evt.data)` before `JSON.parse()`.
2. Parsed JSON payloads were cast directly to `OutboundWsMessage` without verifying non-null, non-array object shape.
3. On `channel:state`, `seenEventIds.clear()` executed *before* verifying that `msg.events` and `msg.members` were arrays containing valid objects; a malformed `channel:state` frame wiped event deduplication state and threw before calling `onState`.
4. `channel:event`, `channel:presence`, `channel:pong`, and `channel:error` lacked runtime shape guards on `record`/`record.id`, `members`, finite `serverTime`/`ts` (allowing non-finite values to corrupt `lastPongAt`), and string `message`.

## Decision

1. Ignore non-string WebSocket `evt.data` values and non-null, non-array JSON payloads in `createChannelClient.onmessage`.
2. In `channel:state`, require `Array.isArray(msg.events) && Array.isArray(msg.members)`, filter to valid non-null non-array entries (`id` non-empty string for events; `clientId` string for members), and clear `seenEventIds` only *after* validation succeeds.
3. Require non-null non-array `record` with non-empty string `id` for `channel:event`, array `members` filtered to valid member objects for `channel:presence`, finite numeric `serverTime` (falling back to `serverTime` if `ts` is non-finite) for `channel:pong`, and string `message` for `channel:error`.

## Verification

- Added 1 regression test (`ADR-328`) to `packages/server/src/server.test.ts`.
- Verified `549` workspace tests (`518` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `319` ADR files, and `389` Markdown docs.
- External/manual release gates remain honestly open (`gitAvailable: false`, `pnpm` not installed locally, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
