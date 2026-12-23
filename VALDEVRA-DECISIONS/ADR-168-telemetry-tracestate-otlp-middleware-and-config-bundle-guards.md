# ADR-168: Telemetry Tracestate/OTLP/Middleware & Config Bundle Validator Hardening

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/telemetry.ts`, `src/valdevra/config.ts`, `packages/core/src/core.test.ts`

## Context

Following `ADR-167`, an audit of telemetry (`telemetry.ts`) and project/config code generation (`config.ts`) surfaced five concrete edge cases:

1. `parseTracestate()` did not reject CR/LF/null bytes or `=` delimiters in entry values (unlike `formatTracestate()`), letting malformed or header-injection characters reach callers inspecting parsed `TracestateEntry[]`.
2. `toOtlpAttributes()` emitted non-finite numbers (`NaN`, `Infinity`, `-Infinity`) as `{ doubleValue: val }`, which serialize to `null` in JSON and violate the OTLP spec.
3. `tracingMiddleware()` looked up `traceparent` and `tracestate` case-sensitively on `ctx.req.headers`, and omitted `http.status_code` from the trace span when `await next()` threw.
4. `buildLocalCoreBundleSource()` embedded `makeStringSchema()` and `makeNumberSchema()` overwrote stricter chained `min()`/`max()` bounds with the latest call instead of preserving the strictest bound.
5. `buildLocalCoreBundleSource()` embedded `v.object()` did not skip unsafe keys (`__proto__`, `constructor`, `prototype`) in its output loop.

## Decision

1. **Telemetry (`src/valdevra/telemetry.ts`)**
   - Reject entries in `parseTracestate()` whose value matches `/[\r\n\x00,=]/`.
   - Emit `{ stringValue: String(val) }` in `toOtlpAttributes()` when `typeof val === 'number' && !Number.isFinite(val)`.
   - Read `traceparent` and `tracestate` case-insensitively in `tracingMiddleware()` (via own-property check followed by case-insensitive key scan) and record `trace.setAttribute('http.status_code', effectiveStatus)` in `finally` before `trace.end()`.

2. **Config / Starter Bundle Generator (`src/valdevra/config.ts`)**
   - Preserve strictest chained `min`/`max` bounds (`Math.max` for `min`, `Math.min` for `max`) in the embedded `makeStringSchema()` and `makeNumberSchema()`.
   - Hoist `isUnsafeKey` above `v.object()` in `buildLocalCoreBundleSource()` and skip unsafe keys in the `v.object()` output loop.

## Verification

- Added Phase 161 (`ADR-168`) regression test in `packages/core/src/core.test.ts`.
- Verified via `core.test.ts`, workspace tests, compatibility bundle budgets, docs check, strict typecheck, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
