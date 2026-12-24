# ADR-206: Auth Recovery/Preview Cookies, Storage Metadata/Sidecar/List/URL Guards, Realtime Send/Rejoin Safety, Job Drain Bounds & Workflow Cancellation Parity

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 188

## Context

An audit of server, storage, realtime, job queue, and workflow modules (`src/valdevra/auth.ts`, `src/valdevra/storage.ts`, `src/valdevra/realtime.ts`, `src/valdevra/jobs.ts`, and `src/valdevra/workflow.ts`) identified five sets of real defects:

1. **`src/valdevra/auth.ts`**:
   - `verifyRecoveryCode()` called `candidateCode.trim()` without checking `typeof candidateCode === 'string'`, throwing a `TypeError` on non-string inputs instead of returning `{ valid: false, ... }`.
   - `buildSetCookieHeader()` and `buildClearCookieHeader()` spread `...(options.cookieOptions ?? {})` *after* the `crossOriginPreview` attributes, allowing `{ secure: false, sameSite: 'Lax', partitioned: false }` defaults in `options.cookieOptions` to silently override `crossOriginPreview: true`.
2. **`src/valdevra/storage.ts`**:
   - `createMemoryStorageAdapter.put()`, `createLocalStorageAdapter.put()`, and `createLocalStorageAdapter.putStream()` copied `customMetadata` with raw object spread instead of `sanitizeCustomMetadata()`.
   - `writeSidecarMetaAtomic()` did not unlink `tmpMetaPath` in a `catch` block if `writeFile()` or `rename()` threw, leaking orphaned `.meta.json.part.*` temp files.
   - `createLocalStorageAdapter.getStream()` emitted a duplicate undocumented `resolvedRange` property alongside `range`.
   - `createArtifactBackendFromStorage()` assigned metadata keys directly without skipping `UNSAFE_STORAGE_META_KEYS` or using `defineSafeProp()`.
   - `createStorageDisk.list()` returned objects with `!m.ownerId` and non-empty `m.allowedActors` when `!ctx.actorId` (e.g., tenant-only list requests), diverging from `checkAccess('read')`.
   - `createStorageDisk.createSignedUrl()` called `new URL(rawBaseUrl)` without `try/catch`, throwing a raw `TypeError` on malformed inputs such as `'https://'` instead of `ValdevraStorageError('VALIDATION_FAILED', ...)`.
3. **`src/valdevra/realtime.ts`**:
   - `createChannelClient()` did not guard `socket.send()` with `try/catch` inside `flushQueue()` or `sendOrQueue()`, allowing transient send errors to throw unhandled exceptions or drop queued frames.
   - `createRealtimeHub()` called `removeConnectionFromCurrentRoom(conn)` even when re-joining the exact same `room` and `clientId`, broadcasting a spurious leave-then-join presence flicker.
4. **`src/valdevra/jobs.ts`**:
   - `drain()` used `Math.min(...pending.map((j) => j.availableAt))`, risking `RangeError: Maximum call stack size exceeded` on large queues.
5. **`src/valdevra/workflow.ts`**:
   - `runLoop()` did not check `if (!isStopped() && controller.signal.aborted)` before returning `'completed'`, diverging from `runSequential()` and `runParallel()`.
   - `createWorkflowEngine()` marked intermediate checkpoints as `'paused'` when `controller.signal.aborted` fired during a batch without `failedErr` set, diverging from the final `'cancelled'` checkpoint.

## Decision

- **`src/valdevra/auth.ts`**: Guard `typeof candidateCode !== 'string'` in `verifyRecoveryCode()`. Spread `...(options.cookieOptions ?? {})` before enforcing `crossOriginPreview` (`{ secure: true, sameSite: 'None', partitioned: true }`), keeping `overrideOptions` last for explicit per-call overrides.
- **`src/valdevra/storage.ts`**: Apply `sanitizeCustomMetadata()` in memory/local `put()` and local `putStream()`. Unlink `tmpMetaPath` in a `catch` block inside `writeSidecarMetaAtomic()`. Drop duplicate `resolvedRange` from `local.getStream()`. Guard metadata keys with `UNSAFE_STORAGE_META_KEYS` + `defineSafeProp()` in `createArtifactBackendFromStorage()`. Enforce `allowedActors` for ownerless objects in `createStorageDisk.list()` when `!ctx.actorId`. Wrap `new URL(rawBaseUrl)` in `try/catch` inside `createSignedUrl()`.
- **`src/valdevra/realtime.ts`**: Guard `socket.send()` in `flushQueue()` (re-queueing via `pendingQueue.unshift(raw)` and breaking) and `sendOrQueue()` (enqueuing and returning once on failure). Skip `removeConnectionFromCurrentRoom()` when re-joining the exact same `room` and `clientId`.
- **`src/valdevra/jobs.ts`**: Compute the earliest `availableAt` in `drain()` with an iterative loop instead of spreading into `Math.min(...)`.
- **`src/valdevra/workflow.ts`**: Throw `WORKFLOW_CANCELLED` in `runLoop()` when aborted after `until()`, and mark intermediate DAG checkpoints `'cancelled'` whenever `controller.signal.aborted` is set.

## Consequences

- Non-string recovery codes fail closed cleanly, and `crossOriginPreview: true` reliably preserves `Secure; SameSite=None; Partitioned` session cookies.
- Storage adapters sanitize metadata consistently, clean up failed sidecar temp files, enforce `allowedActors` parity between `list()` and `get()`, and throw structured `ValdevraStorageError` instances on malformed signed base URLs.
- Realtime clients retain frames across transient send failures without double-sending, and same-room rejoins emit a single presence update without flicker.
- Job queue `drain()` avoids call-stack limits on large pending queues.
- Workflow loops and intermediate DAG checkpoints report cancellation consistently.
- Verified with Phase 188 / `ADR-206` regression tests in `packages/server/src/server.test.ts` (`248/248` core + server tests passing), `npm run typecheck:strict`, `npm run docs:check`, `compile_applet`, and `lint_applet`.
