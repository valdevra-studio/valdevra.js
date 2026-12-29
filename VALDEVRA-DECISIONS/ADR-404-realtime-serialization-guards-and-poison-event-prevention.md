# ADR-404: Realtime Serialization Guards and Poison-Event Prevention

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During the V8.0 boundary hardening sweep across `@valdevra/server` (zero `@valdevra/core` browser gzip impact), four unguarded `JSON.stringify()` crash/state-poisoning paths were found in `src/valdevra/realtime.ts`:

1. `createChannelClient()` -> `sendOrQueue()` called raw `JSON.stringify(msg)`, throwing a `TypeError` instead of dropping the frame and incrementing `droppedMessages` when given circular or `BigInt` payloads.
2. `createRealtimeHub()` -> `broadcastLocal()` called raw `JSON.stringify(message)`, crashing `fanoutMessage()` and preventing SSE subscribers and scaling adapters from running.
3. `createRealtimeHub()` -> `publish()` recorded `id` into `room.seenIds`, appended the record into `room.events`, and incremented `messagesPublished` **before** attempting serialization, poisoning future `channel:state` replays and blocking valid retries with the same `id`.
4. `createRealtimeHub()` -> `applyRemoteScalingEnvelope()` recorded remote event `id`s and pushed unserializable payloads into `room.events` before `broadcastLocal()` serialized them.

## Decision
1. Wrap `JSON.stringify(msg)` in `sendOrQueue()` in `try/catch`, incrementing `droppedMessages` and returning early on failure.
2. Wrap `JSON.stringify(message)` in `broadcastLocal()` in `try/catch`, incrementing `messagesDropped` and returning early on failure.
3. Pre-validate JSON serializability in both `publish()` and `applyRemoteScalingEnvelope()` before mutating `room.seenIds`, `room.events`, or `messagesPublished`, returning `null` / early and incrementing `messagesDropped` on failure.

## Verification
- Added 1 regression test in `packages/server/src/server.test.ts` covering `hub.publishToRoom()` retry-safety, remote scaling envelope rejection, and `createChannelClient().publish()` (`619 -> 620` workspace tests).
- Verified with `build:packages`, `typecheck:strict`, `check:declarations`, root tests, workspace tests, compatibility checks, docs checks (`465` Markdown files), workflow checks, isolated packaging (`npm`, `bun@1.4.5`, `yarn@1.22.22`), production build and smoke server, strict CLI audits (`100/100`), `compile_applet`, and `lint_applet`.
