# ADR-023: Server-Side Realtime Hub, Room Authorization, Heartbeats, Scaling Adapters & SSE Bridge

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-025`, `src/valdevra/realtime.ts`, `server.ts`, `packages/server/src/index.ts`, `packages/types/src/index.ts`

## 1. Context

A repository audit of Category 21 (Real-Time Infrastructure) uncovered that while `src/valdevra/realtime.ts` implemented `createChannelClient()` and Zod-style message schemas (`JoinMessageSchema`, `LeaveMessageSchema`, `PublishMessageSchema`), the server-side room/socket pub-sub hub (`createRealtimeHub()`) did not yet exist as a reusable `@valdevra/server` primitive. Instead, `server.ts` duplicated inline `rooms` / `socketMeta` maps without:
- Connection authentication or per-room authorization (`join`, `publish`, `subscribe`)
- Async authentication gating before early WebSocket frames are processed
- Ping/pong heartbeats and stale connection pruning
- Room/member/history/payload bounds or per-connection publish rate limiting
- A replaceable horizontal scaling adapter interface (`RealtimeScalingAdapter`)
- Server-Sent Events (`text/event-stream`) channel subscriptions for edge or HTTP-only environments

## 2. Decision

1. **Reusable Transport-Agnostic `createRealtimeHub()` (`src/valdevra/realtime.ts`)**:
   - Accept any `RealtimeSocketLike` (`readyState`, `send()`, `close?()`) with zero `ws` or `node:*` imports so the hub runs identically on Node.js `ws`, Edge WebSockets, and deterministic unit tests.
   - Gate `handleMessage()` on pending `authenticateConnection()` promises (`authReady`) to prevent async auth races when `channel:join` arrives immediately after connection open.
   - Support fail-closed `requireAuth` and `authorizeRoom({ room, action, principal, token })` across WebSocket joins/publishes and SSE subscriptions.
   - Enforce bounded `maxRooms`, `maxMembersPerRoom`, `maxHistoryPerRoom`, `maxSeenIdsPerRoom`, `maxPayloadBytes`, and fixed-window `publishRateLimit`.
   - Support `channel:ping` / `channel:pong` heartbeats (`PingMessageSchema`, `createChannelClient({ heartbeatIntervalMs, onPong })`) and `pruneStaleConnections()` / `startHeartbeatMonitor()`.
2. **Replaceable Scaling & SSE Transport Bridge**:
   - Define `RealtimeScalingAdapter` (`publish`, `subscribe`, `close`) with `originInstanceId` loop suppression and `createMemoryRealtimeAdapter()`.
   - Compose `createSseStream()` from `src/valdevra/streaming.ts` in `hub.createSseSubscription(room, options)` so HTTP/Edge consumers subscribe to `channel:state`, `channel:event`, and `channel:presence` over SSE with automatic `AbortSignal` cleanup.
3. **`server.ts` & `@valdevra/types` Unification**:
   - Replace the manual room/socket implementation in `server.ts` with `createRealtimeHub()`, mount `GET /api/valdevra/channels/:room/events` (SSE) and `GET /api/valdevra/realtime/stats`, and close the hub cleanly inside `attachGracefulShutdown()`.
   - Re-export all new realtime interfaces from `packages/types/src/index.ts`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies and `0` `node:*` imports; reuses `createSseStream()` and `v.*` already in the core/server graph. |
| **Independent** | Transport-agnostic `RealtimeSocketLike` and `RealtimeScalingAdapter` decouple VWF from `ws` or Redis vendor APIs. |
| **Compatible** | Preserves `/ws/channels` JSON wire format (`channel:join`, `channel:leave`, `channel:publish`, `channel:state`, `channel:presence`, `channel:event`, `channel:error`) and all existing `createChannelClient()` signatures. |
| **Professional** | Eliminates duplicated room code in `server.ts` and unifies WebSocket + SSE real-time delivery behind typed contracts. |
| **Performance** | Bounded FIFO `seenIds`, capped room/member/history structures, pre-parse `maxPayloadBytes` rejection, and single-pass fanout. |
| **Secure** | Fail-closed async auth gate, per-room RBAC (`UNAUTHORIZED` / `FORBIDDEN`), payload size guard (`PAYLOAD_TOO_LARGE`), and publish rate limiting (`RATE_LIMITED`). |
| **Fast** | O(1) room/socket map lookups and immediate SSE frame streaming with zero polling overhead. |
| **Stability** | Deterministic heartbeat pruning, timer cleanup on `close()` / `disconnect()`, and loop-free multi-instance scaling via `originInstanceId`. |
