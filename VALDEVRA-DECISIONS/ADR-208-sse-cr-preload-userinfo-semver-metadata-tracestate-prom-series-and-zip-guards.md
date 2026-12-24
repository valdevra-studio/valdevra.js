# ADR-208: SSE CR Injection, Preload Userinfo, SemVer Metadata, Tracestate/Prometheus Series, and ZIP Guards

- **Status**: Accepted
- **Date**: 2026-12-24
- **Phase**: 190

## Context
Following `ADR-207`, an audit of `streaming.ts`, `runtime.ts`, `telemetry.ts`, and `config.ts` identified concrete RFC-compliance, security, and correctness gaps:
1. **`src/valdevra/streaming.ts`**: `isSafeAssetHref()` allowed embedded URL userinfo credentials (`https://user:pass@...`) in preload `Link` hints; `formatSseFrame()` split serialized payloads on `/\r?\n/` rather than `/\r\n|\r|\n/`, allowing bare `\r` line terminators to inject extra SSE fields or events under WHATWG EventSource §9.2.6.
2. **`src/valdevra/runtime.ts`**: `parseSemverTuple()` rejected valid SemVer 2.0.0 build metadata suffixes (`+build.42`); `executeSingleProbe()` read `raw.ok` without guarding against `null` or non-boolean truthy values (e.g., `{ ok: 'yes' }`); `createRequestScopeMiddleware()` only checked lowercase `'x-request-id'` rather than performing case-insensitive own-property header lookup matching `tracingMiddleware`.
3. **`src/valdevra/telemetry.ts`**: `parseTracestate()` and `formatTracestate()` only filtered `/[\r\n\x00,=]/` instead of all ASCII control characters (`/[\x00-\x1f\x7f,=]/`), and `parseTracestate()` did not enforce the W3C Trace Context §3.3.1.1 32-member cap; `createMetricsRegistry().toPrometheusText()` emitted duplicate series lines when distinct metric names sanitized to the same Prometheus identifier and label-set; `createHealthRegistry().register()` accepted blank/whitespace probe names; `runSingleProbe()` allowed non-boolean truthy `ok` or contradictory `{ ok: false, status: 'healthy' }`.
4. **`src/valdevra/config.ts`**: the generated starter `createFetchHandler()` returned raw unstripped objects when JSON nesting exceeded depth `32` instead of failing closed, and parsed request bodies on `HEAD` and `OPTIONS`; `buildZipArchive()` did not reject unsafe zip-slip paths (empty, leading `/`, `\x00`, `\`, `..` segments) or enforce 16-bit/32-bit ZIP header bounds.

## Decision
Apply targeted fixes across all four modules without changing public API contracts or adding external dependencies:
1. Reject credentialed URLs (`!parsed.username && !parsed.password`) in `isSafeAssetHref()` and split SSE data frames on `/\r\n|\r|\n/` in `formatSseFrame()`.
2. Accept optional SemVer 2.0.0 build metadata (`(?:\+[0-9A-Za-z.-]+)?$`, ignored in precedence) in `parseSemverTuple()`, enforce strict `raw !== null && typeof raw === 'object' && raw.ok === true` in `executeSingleProbe()`, and perform case-insensitive own-property `x-request-id` lookup in `createRequestScopeMiddleware()`.
3. Reject `/[\x00-\x1f\x7f,=]/` in `parseTracestate()` and `formatTracestate()`, enforce the 32-member cap in `parseTracestate()`, aggregate colliding sanitized counter/gauge series via `Map<string, Map<string, number>>` (`pushGroup()`/`emitGroups()`) in `toPrometheusText()`, reject blank probe names in `createHealthRegistry().register()`, and enforce strict `ok === true` plus consistent status on `ok === false` in `runSingleProbe()`.
4. Make the starter `createFetchHandler()` throw `RangeError('Max JSON depth')` at `d > 32` (returning HTTP `400`) and skip body parsing for `HEAD`/`OPTIONS`, and harden `buildZipArchive()` against zip-slip paths and ZIP format field overflows.

## Verification
- Added regression coverage in `packages/server/src/server.test.ts` (`ADR-208`: SSE bare-CR escaping and credentialed preload URL filtering) and `packages/core/src/core.test.ts` (Phase 190 / `ADR-208`: SemVer build metadata, runtime health probe fail-closed check, mixed-case `X-Request-Id` propagation, tracestate control-char and 32-member cap, Prometheus sanitized series aggregation, blank/contradictory health probe guards, ZIP path/traversal rejection, and generated starter `createFetchHandler()` `HEAD`/`OPTIONS` and depth-`32` rejection).
- Verified with full package builds, strict typecheck, lint, declaration checks, unit/workspace/compatibility/bundle-budget tests, `pack:check`, production server test, `docs:check`, `workflows:check`, strict CLI audits, `doctor`, `compile_applet`, and `lint_applet`.
