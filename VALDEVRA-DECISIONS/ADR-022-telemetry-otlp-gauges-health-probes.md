# ADR-022: OTLP/JSON Tracing, Gauges/Labeled Prometheus Metrics & Composable Health Probes

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-024`, `src/valdevra/telemetry.ts`, `packages/core/src/telemetry.ts`, `packages/core/src/index.ts`, `packages/types/src/index.ts`

## 1. Context

`src/valdevra/telemetry.ts` provided W3C `traceparent` parsing, basic spans, Prometheus counter/summary text emission, and an HTTP `errorBoundary` + `tracingMiddleware`. Production observability workflows uncovered five concrete limitations:
- **Trace `.end()` Idempotency Bug**: `trace.end()` previously returned `completedTraces[0]` once `ended` was true, causing repeated calls on an older trace A after trace B completed to return trace B's `TraceRecord` instead of trace A's own record.
- **Missing Child Spans, Events & OTLP Export**: Spans lacked dynamic `.setAttribute()`, `.addEvent()`, `.startChild()`, `tracestate` parsing/propagation, nanosecond timestamps, and standard OpenTelemetry OTLP/JSON (`resourceSpans`) export.
- **Unlabeled Counters & Missing Gauges**: `createMetricsRegistry()` supported only unlabeled counters and route latency summaries—lacking gauges (`setGauge`/`incrementGauge`), metric labels, and Prometheus `# TYPE` series grouping.
- **No Standalone Composable Health/Readiness Probes**: Runtime health checks existed inside `createValdevraApp()`, without a portable, timeout-isolated `createHealthRegistry()` + `healthMiddleware()` supporting critical vs non-critical (`degraded`) probes and tag filtering (`/livez` vs `/readyz`).
- **Error Boundary Hookability**: `errorBoundary()` could not notify structured sinks (`onError`) asynchronously with `traceId` correlation without risking response masking.

## 2. Decision

1. **Deterministic W3C Tracing & OTLP/JSON Export (`src/valdevra/telemetry.ts`)**:
   - Store per-trace `finishedRecord` so repeated `trace.end()` calls always return that exact trace's immutable `TraceRecord`.
   - Add `parseTraceparentDetailed()`, `createTraceparent()`, `parseTracestate()`, and `formatTracestate()`.
   - Add `setAttribute()`, `addEvent()`, `startChild()`, `startTimeUnixNano`/`endTimeUnixNano`, and `tracer.toOtlpJson()` emitting spec-compliant OTLP `resourceSpans` -> `scopeSpans` -> `spans`.
2. **Gauges & Labeled Prometheus Exposition**:
   - Extend `createMetricsRegistry()` with `setGauge()`, `incrementGauge()`, optional `labels` on `increment()`/`setGauge()`/`incrementGauge()`, enriched `snapshot()`, and Prometheus exposition grouping all labeled series under a single `# TYPE` header per metric name.
3. **Composable Health & Error Correlation**:
   - Add `createHealthRegistry()` (concurrent probe execution with `AbortController` per-probe timeouts, `critical` vs `degraded` aggregation, tag filtering, `failOnDegraded`, `toHttpResult()`) and `healthMiddleware()`.
   - Add fault-isolated `onError` callback support to `errorBoundary()` and `traceFilter`/`tracestate` propagation to `tracingMiddleware()`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies and `0` `node:*` imports; safe for Edge workers, browsers, and Node. |
| **Independent** | Zero OpenTelemetry SDK (`@opentelemetry/*`) or `prom-client` lock-in while exporting wire-compatible OTLP/JSON and Prometheus text. |
| **Compatible** | Unlabeled `increment()`, `parseTraceparent()`, `snapshot().counters`, and summary Prometheus outputs remain 100% backward compatible. |
| **Professional** | Covers distributed `traceparent`/`tracestate`, OTLP resource/scope spans, gauges, labeled counters, and Kubernetes-ready `200`/`503` probes. |
| **Performance** | `createHealthRegistry().runAll()` executes probes concurrently via `Promise.all` with immediate timer cleanup on fast resolution. |
| **Secure** | Enforces strict W3C trace ID/span ID regex validation, sanitized Prometheus label escaping, `cache-control: no-store`, and fail-safe `onError` isolation. |
| **Fast** | In-memory ring buffers, O(1) gauge/counter map updates, and integer/BigInt nanosecond formatting without heavy object cloning. |
| **Stability** | Fixes `trace.end()` cross-trace bleed bug and guarantees hung health checks cannot stall `/readyz` or throw unhandled rejections. |
