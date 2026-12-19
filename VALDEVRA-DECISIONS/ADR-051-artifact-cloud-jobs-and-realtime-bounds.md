# ADR-051: Artifact Quotas & Streaming, Cloud SigV4 Hygiene, Job Queue/Scheduler & Realtime Bounds

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 56
- **Categories**: Category 23 (Real-time Infrastructure), Category 24 (Background Jobs & Workers), Category 25 (Storage Infrastructure), Category 31 (Testing & Regression Coverage), Category 36 (Documentation)

## Context

Edge-case and adversarial boundary audits across `src/valdevra/artifacts.ts`, `src/valdevra/cloudArtifacts.ts`, `src/valdevra/jobs.ts`, and `src/valdevra/realtime.ts` identified several silent `NaN`/traversal/injection failure modes:

1. **Artifacts quota, stream loop & key/token bounds (`artifacts.ts`)**:
   - `maxBytesPerArtifact` and `maxTotalBytes` lacked `Number.isFinite()` checks, causing `bytes.byteLength > NaN` (`false`) to bypass storage quotas silently.
   - `openReadStream({ chunkSize })` evaluated `Math.max(256, Number.NaN)` to `NaN`, causing `subarray(offset, offset + NaN)` to enqueue 0-byte slices in an infinite loop.
   - `assertSafeArtifactKey()` missed percent-encoded traversal sequences (`%2e`, `%2f`, `%5c`) and decoded segment checks, `save()` spread `metadata` without stripping prototype keys, negative `ttlSeconds` silently treated items as non-expiring, and `load()`/`delete()`/`createSignedAccessToken()` lacked full positive-integer `version` and non-empty `actorId` validation.
2. **Cloud Artifacts SigV4 header & presign expiry safety (`cloudArtifacts.ts`)**:
   - `createAwsV4PresignedUrl()` emitted `X-Amz-Expires=NaN` when given non-finite `expiresSeconds`.
   - `signAwsV4Request()` and `createAwsV4PresignedUrl()` accepted `\r`/`\n`/control characters in custom header names/values when assembling canonical headers.
   - `assertSafeCloudKey()` missed percent-encoded traversal tokens (`%2e`, `%2f`, `%5c`), and cloud `get`/`remove` missed positive-integer `version` validation.
3. **Background JobQueue & Scheduler bounds (`jobs.ts`)**:
   - `createJobQueue()` evaluated `Math.max(1, Number.NaN)` for `concurrency`, causing `availableSlots === NaN` and `candidates.slice(0, NaN)` (`[]`) to stall `processReady()`/`drain()` indefinitely; `maxRetainedJobs`, `maxDeadLetters`, `baseBackoffMs`, `purge({ maxAgeMs })`, exponential retry backoff, and `start(pollMs)` also lacked finite bounds.
   - `createScheduler()` accepted empty task names, non-finite/non-positive `intervalMs` (where `nowMs - lastRunAt >= NaN` never triggered), invalid `Date` ticks, and unvalidated `start(pollMs)`.
4. **Realtime Channel Client & Hub limits (`realtime.ts`)**:
   - `createChannelClient()` and `createRealtimeHub()` lacked `Number.isFinite()` normalization across `maxRooms`, `maxMembersPerRoom`, `maxHistoryPerRoom`, `maxSeenIdsPerRoom`, `maxPayloadBytes`, `heartbeatTimeoutMs`, `publishRateLimit` (`windowMs`/`maxMessages`), `startHeartbeatMonitor(intervalMs)`, SSE options, and JSON array-frame checks—allowing `NaN` limits to disable payload, room, rate-limit, and queue bounds or spin timers.

## Decision

1. **Harden `src/valdevra/artifacts.ts`**: Normalize finite quotas and `openReadStream` `chunkSize` (`>= 256`), block encoded traversal + malformed URI escapes in `assertSafeArtifactKey()`, scrub `__proto__`/`constructor`/`prototype` in artifact metadata, reject negative `ttlSeconds`, validate positive-integer `version` across `load`/`delete`/`createSignedAccessToken`, and reject blank `actorId` tokens.
2. **Harden `src/valdevra/cloudArtifacts.ts`**: Default non-finite/non-positive `expiresSeconds` to `900`, throw `ValdevraArtifactError('INVALID_HEADER')` on CRLF/control chars in SigV4 headers, block encoded traversal in `assertSafeCloudKey()`, validate positive-integer cloud `version`s, and coerce malformed XML/GCS size strings safely to `0`.
3. **Harden `src/valdevra/jobs.ts`**: Normalize finite worker pool, retry, retention, backoff, and poll interval bounds in `createJobQueue()`, reject non-finite `purge({ maxAgeMs })`, and validate task names, finite positive intervals, poll timers, and valid `Date` inputs in `createScheduler()`.
4. **Harden `src/valdevra/realtime.ts`**: Normalize finite bounds across `createChannelClient()` and `createRealtimeHub()` (including `publishRateLimit`, `maxPayloadBytes`, `maxRooms`, `startHeartbeatMonitor()`, and SSE stream options) and reject JSON array payloads with `INVALID_PAYLOAD`.

## Consequences

- **Positive**: Eliminates `NaN` stream/queue infinite hangs, storage/rate-limit/payload `NaN` bypasses, encoded artifact key traversal, SigV4 header CRLF injection, and invalid scheduler configurations with zero external runtime dependencies.
- **Verification**: Covered by new Phase 56 regression tests in `src/valdevra/valdevra.test.ts` and `packages/server/src/server.test.ts` alongside strict typechecking, package builds, compatibility, docs, audit, and production server verification.
