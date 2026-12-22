# ADR-133: CSS Keyframe Ident Boundaries, Roving Tabindex NaN Guards, Chunked Redis Prefix Delete & Realtime Timer Clamp

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 131

## Context
Targeted cross-subsystem audits of `src/valdevra/styles.ts`, `src/valdevra/seoA11y.ts`, `src/valdevra/adapters.ts`, and `src/valdevra/realtime.ts` uncovered four concrete correctness and stability defects:
1. **CSS keyframe reference corruption (`styles.ts`)**: `rewriteKeyframeReferences()` matched `\b${escaped}\b` inside a greedy per-key loop, so defining `@keyframes fade` corrupted hyphenated names like `animation: fade-in 1s`, repeated names like `animation-name: spin, spin` only rewrote the first match, and replacement strings were not `$`-safe or own-property guarded.
2. **Non-finite `createRovingTabindex()` poisoning (`seoA11y.ts`)**: Passing `NaN`/`Infinity` as `itemCount`, `initialIndex`, or `setActiveIndex()` permanently set `active` to `NaN`, causing `getTabIndex(i)` to return `-1` for every item.
3. **Unbounded Redis `delByPrefix()` spread & `EX` TTL (`adapters.ts`)**: `client.del(...matched)` could throw `RangeError: Maximum call stack size exceeded` on large key prefixes, and `ttlSeconds` lacked a 32-bit `EX` upper bound.
4. **Realtime 32-bit timer overflow (`realtime.ts`)**: `reconnectBaseDelayMs`, `reconnectMaxDelayMs`, `heartbeatIntervalMs`, and `startHeartbeatMonitor()` `cleanIntervalMs` were not clamped to `2_147_483_647 ms`, allowing oversized values to overflow signed 32-bit timers and trigger `1ms` busy-loop intervals.

## Decision
1. Replaced `rewriteKeyframeReferences()` with a single-pass longest-first CSS-identifier boundary matcher (`(?<![\w-])(?:...)(?![\w-])`) using `Object.prototype.hasOwnProperty` lookup and callback replacement.
2. Normalized `itemCount`, `initialIndex`, and `setActiveIndex()` inside `createRovingTabindex()` with `Number.isFinite()` and `Math.floor()`.
3. Chunked `adaptRedisLikeCache().delByPrefix()` into batches of `500` keys and clamped `EX` TTLs to `[1, 2_147_483_647]`.
4. Added `MAX_SAFE_RT_TIMER_MS = 2_147_483_647` clamping across `createChannelClient()` reconnect/heartbeat timers and `createRealtimeHub().startHeartbeatMonitor()`.

## Consequences
- Scoped CSS animations preserve hyphenated names, rewrite all repeated references in a single pass, and avoid double-rewrites or prototype hits.
- Roving tabindex helpers stay valid under malformed numeric inputs.
- Large Redis prefix purges and extreme realtime timer configurations remain safe against stack overflows and 32-bit timer wraparound.
