# ADR-126: Server Runtime Stream Backpressure, Metric Cardinality, Benchmark Coalescing & GraphQL Bounds

## Status
Accepted

## Context
Auditing the production server entrypoint (`server.ts`) and benchmark harness (`src/valdevra/benchmarks.ts`) uncovered several production-reliability and hardening gaps:
1. `serverMetrics.observeLatency()` recorded raw `req.path`, allowing unbounded metric cardinality from arbitrary/dynamic or unmatched request paths.
2. `GET /api/valdevra/benchmarks` ran all 12 benchmark suites on every concurrent request with no single-flight coalescing.
3. SSE, streaming SSR, and RSC Flight routes wrote chunks directly via `res.write(value)` without backpressure (`drain`) awaiting or removing `close` listeners in `finally`.
4. Project and form submission IDs used `Date.now().toString(36)` alone, risking collisions within the same millisecond.
5. GraphQL `projects(limit)` passed negative/non-finite limits directly into `Array.prototype.slice(0, limit)` (e.g., `-1` dropped the last item), and `registerProject` skipped `name` trimming and length validation (`2..50` chars).
6. `POST /api/valdevra/rsc/action` did not reject empty, overlong, or control-character `actionId` values with HTTP `400`.
7. `evaluateBenchmarkBudgets()` performed an unguarded bracket lookup on `budgets.minOpsPerSec[item.id]`, and `signals-batch`, `tag-cache-lru`, and `isr-engine-hit` lacked `if (warmup)` passes.

## Decision
1. **Unique monotonic IDs (`server.ts`)**: Added `nextEntityId(prefix)` combining base36 timestamp and a monotonic wrapping sequence counter across REST `createProject`, GraphQL `registerProject`, and `POST /api/valdevra/forms/submit`.
2. **Bounded latency metric labels (`server.ts`)**: Added `resolveMetricRouteLabel(req)` returning matched Express route templates (`${req.method} ${req.baseUrl}${req.route.path}`) and collapsing unmatched requests to `${req.method} :unmatched`.
3. **Single-flight benchmark coalescing (`server.ts`)**: Coalesced concurrent `GET /api/valdevra/benchmarks` calls keyed by `warmup` boolean, deferring snapshot start via `setImmediate` so concurrent requests arriving in the same I/O poll phase join the shared promise before synchronous benchmark loops execute, with cleanup in `.finally()`.
4. **Backpressure-aware stream piping (`server.ts`)**: Extracted `pipeWebStreamToResponse(stream, res, options)` used by `/api/valdevra/channels/:room/events`, `/api/valdevra/stream-demo`, and `/api/valdevra/rsc/flight`, awaiting `drain` or `close` when `res.write()` returns `false` and detaching listeners in `finally`.
5. **GraphQL & RSC input validation (`server.ts`)**: Clamped GraphQL `projects(limit)` to finite integers in `[0, 100]` (default `10`), validated trimmed `registerProject` names to `2..50` characters (matching `ProjectCreateSchema`), and rejected empty/`>128`/control-char `actionId` values in `/api/valdevra/rsc/action` with HTTP `400`.
6. **Benchmark budget & warmup parity (`src/valdevra/benchmarks.ts`)**: Guarded `budgets.minOpsPerSec` lookup with `Object.prototype.hasOwnProperty.call(...)` and added `if (warmup)` passes for `signals-batch`, `tag-cache-lru`, and `isr-engine-hit`.

## Consequences
- Concurrent benchmark requests share one CPU execution instead of multiplying work.
- Latency metrics stay bounded under arbitrary unmatched or parameterized URLs.
- Streaming endpoints respect Node.js socket backpressure and avoid leaking `close` listeners.
- Project/submission IDs are collision-free within the same millisecond, and GraphQL/RSC endpoints fail closed on invalid bounds or control characters.
- No changes were made to `@valdevra/*` browser bundles or external dependency counts (`0` runtime dependencies).

## Verification
- Added unit tests in `packages/server/src/server.test.ts` for `evaluateBenchmarkBudgets()` prototype-key safety and `runValdevraBenchmarks({ warmup: true })`.
- Added live loopback smoke assertions in `scripts/test-production-server.mjs` for concurrent benchmark coalescing, GraphQL `projects(limit: -1)` clamping & `registerProject` name validation, concurrent project creation ID uniqueness, and RSC `actionId` control-char `400` rejection.
- Verified with `test:workspaces`, `test:compatibility`, `docs:check`, `workflows:check`, CLI `lint`/`audit --strict`/`doctor`, `pack:check`, `npm run build`, `npm run test:production-server`, `compile_applet`, and `lint_applet`.
