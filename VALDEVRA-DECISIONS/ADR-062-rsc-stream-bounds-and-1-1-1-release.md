# ADR-062: RSC Flight Stream Bounds, Non-Object Action Payloads & `1.1.1` Patch Release

## Status
Accepted (`Phase 68`)

## Context
Following the Phase 67 rendering engine security, SSR/stream parity, and full `docs/rendering/*` suite, a pre-release audit of `src/valdevra/rsc.ts` (`@valdevra/server`) uncovered two concrete edge cases:
1. `renderRscFlightStream()` lacked optional `signal?: AbortSignal` and finite `timeoutMs?: number` bounds (unlike `renderViewToStream()` and `renderStreamingSsr()`), did not short-circuit before calling `options.root()` on pre-aborted signals, and continued calling `serializeValue()` inside async chunk `.then()`/`.catch()` callbacks after a stream was cancelled or closed.
2. `createRscHandler()` evaluated `'args' in parsed` unconditionally on `JSON.parse(raw)` results, throwing a `TypeError` (mapped to `400 Invalid RSC action JSON`) whenever a client sent valid non-object JSON (`"item-123"`, `42`, `null`, `["a", "b"]`) together with an `x-valdevra-action` header.

Because Phases 64–68 consist of backward-compatible rendering engine enhancements, security fixes, documentation completion, and RSC stream hardening with zero breaking API changes, the 11 `@valdevra/*` workspace packages are ready for a SemVer patch bump from `1.1.0` to `1.1.1`.

## Decision
1. Add optional `signal?: AbortSignal` and finite clamped `timeoutMs?: number` (`<= 2_147_483_647 ms`) support to `renderRscFlightStream()`, with early-abort gating before invoking `options.root()`, unified `cleanup()`/`closeStream()` listener and timer teardown, and `if (cancelled || closed) return;` guards inside `enqueueAsyncChunk()` and `serializeValue()`.
2. Guard `'args' in parsed` in `createRscHandler()` behind `parsed && typeof parsed === 'object' && !Array.isArray(parsed)` so valid primitive, `null`, and array JSON payloads pass cleanly through to action schema validation.
3. Bump all 11 `@valdevra/*` workspace packages (plus `VALDEVRA_SDK_VERSION`/`VALDEVRA_RELEASE` in `src/valdevra/runtime.ts`) from `1.1.0` to `1.1.1` via `npm run version:packages -- 1.1.1`, keeping npm publication a separate authorized step.

## Consequences
- Disconnected, aborted, or timed-out RSC Flight streams stop serializing immediately and release all timers and `AbortSignal` listeners cleanly.
- Non-object JSON action payloads with `x-valdevra-action` reach schema validation and handlers properly instead of failing with spurious JSON parse errors.
- All changes remain scoped to `@valdevra/server` (no impact on `@valdevra/core`'s `460,800 B` browser ESM root budget).
- Prepared `1.1.1` release artifacts pass `npm test`, `npm run publish:dry-run`, `valdevra doctor`, strict audits, TypeScript checks, and live Chromium verification.
