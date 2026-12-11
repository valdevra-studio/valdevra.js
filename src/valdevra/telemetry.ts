import type { NamedMiddleware } from './middleware.ts';
import { ValdevraValidationError } from './validator.ts';

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function parseTraceparent(header: string | null | undefined): {
  traceId: string;
  parentSpanId: string;
} | null {
  if (!header) return null;
  const parts = header.trim().split('-');
  if (parts.length !== 4) return null;
  const [version, traceId, parentSpanId] = parts;
  if (
    !/^[0-9a-f]{2}$/.test(version) ||
    !/^[0-9a-f]{32}$/.test(traceId) ||
    !/^[0-9a-f]{16}$/.test(parentSpanId) ||
    /^0+$/.test(traceId)
  ) {
    return null;
  }
  return { traceId, parentSpanId };
}

export interface TraceSpanRecord {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  startOffsetMs: number;
  durationMs: number;
  status: 'ok' | 'error';
  attributes: Record<string, string | number | boolean>;
  errorMessage?: string;
}

export interface TraceRecord {
  traceId: string;
  traceparent: string;
  service: string;
  rootName: string;
  status: 'ok' | 'error';
  startedAt: string;
  totalDurationMs: number;
  spans: TraceSpanRecord[];
}

export function createTracer(options: { service?: string; maxTraces?: number } = {}) {
  const service = options.service ?? 'valdevra-runtime';
  const maxTraces = Math.max(5, options.maxTraces ?? 50);
  const completedTraces: TraceRecord[] = [];

  function startTrace(rootName: string, incomingTraceparent?: string | null) {
    const parsedIncoming = parseTraceparent(incomingTraceparent);
    const traceId = parsedIncoming?.traceId ?? randomHex(16);
    const rootSpanId = randomHex(8);
    const traceparent = `00-${traceId}-${rootSpanId}-01`;
    const traceStartPerf = performance.now();
    const startedAt = new Date().toISOString();
    const spans: TraceSpanRecord[] = [];
    let ended = false;

    function startSpan(
      name: string,
      attributes: Record<string, string | number | boolean> = {},
      parentSpanId: string | null = rootSpanId
    ) {
      const spanId = randomHex(8);
      const spanStartPerf = performance.now();
      const startOffsetMs = Number((spanStartPerf - traceStartPerf).toFixed(3));
      let spanClosed = false;

      return {
        spanId,
        end(status: 'ok' | 'error' = 'ok', errorMessage?: string) {
          if (spanClosed) return;
          spanClosed = true;
          spans.push({
            spanId,
            parentSpanId,
            name,
            startOffsetMs,
            durationMs: Number((performance.now() - spanStartPerf).toFixed(3)),
            status,
            attributes,
            ...(errorMessage ? { errorMessage } : {}),
          });
        },
      };
    }

    function end(status: 'ok' | 'error' = 'ok', errorMessage?: string): TraceRecord {
      if (ended && completedTraces.length > 0) {
        return completedTraces[0];
      }
      ended = true;
      const totalDurationMs = Number((performance.now() - traceStartPerf).toFixed(3));
      const rootSpan: TraceSpanRecord = {
        spanId: rootSpanId,
        parentSpanId: parsedIncoming?.parentSpanId ?? null,
        name: rootName,
        startOffsetMs: 0,
        durationMs: totalDurationMs,
        status,
        attributes: { service },
        ...(errorMessage ? { errorMessage } : {}),
      };
      const record: TraceRecord = {
        traceId,
        traceparent,
        service,
        rootName,
        status,
        startedAt,
        totalDurationMs,
        spans: [rootSpan, ...spans],
      };
      completedTraces.unshift(record);
      if (completedTraces.length > maxTraces) {
        completedTraces.pop();
      }
      return record;
    }

    return {
      traceId,
      rootSpanId,
      traceparent,
      startSpan,
      end,
    };
  }

  return {
    service,
    startTrace,
    getTraces: () => [...completedTraces],
    clear: () => {
      completedTraces.length = 0;
    },
  };
}

export interface LatencyHistogram {
  key: string;
  count: number;
  minMs: number;
  maxMs: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(3));
}

export function createMetricsRegistry(options: { maxSamplesPerMetric?: number } = {}) {
  const maxSamples = Math.max(20, options.maxSamplesPerMetric ?? 500);
  const counters = new Map<string, number>();
  const samples = new Map<string, number[]>();

  function increment(name: string, delta = 1) {
    counters.set(name, (counters.get(name) ?? 0) + delta);
  }

  function observeLatency(key: string, durationMs: number) {
    let bucket = samples.get(key);
    if (!bucket) {
      bucket = [];
      samples.set(key, bucket);
    }
    bucket.push(Number(Math.max(0, durationMs).toFixed(3)));
    if (bucket.length > maxSamples) {
      bucket.shift();
    }
  }

  function getHistogram(key: string): LatencyHistogram {
    const raw = samples.get(key) ?? [];
    if (raw.length === 0) {
      return { key, count: 0, minMs: 0, maxMs: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0 };
    }
    const sorted = [...raw].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    return {
      key,
      count: sorted.length,
      minMs: Number(sorted[0].toFixed(3)),
      maxMs: Number(sorted[sorted.length - 1].toFixed(3)),
      avgMs: Number((sum / sorted.length).toFixed(3)),
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
      p99Ms: percentile(sorted, 99),
    };
  }

  function snapshot() {
    const counterObj: Record<string, number> = {};
    for (const [k, v] of counters.entries()) {
      counterObj[k] = v;
    }
    const histograms = Array.from(samples.keys()).map((k) => getHistogram(k));
    return {
      counters: counterObj,
      histograms,
    };
  }

  function toPrometheusText(): string {
    const lines: string[] = [];
    const sanitizeName = (raw: string) =>
      raw
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '') || 'metric';

    for (const [key, value] of counters.entries()) {
      const name = `valdevra_${sanitizeName(key)}_total`;
      lines.push(`# TYPE ${name} counter`);
      lines.push(`${name} ${value}`);
    }

    if (samples.size > 0) {
      lines.push('# TYPE valdevra_http_request_duration_ms summary');
      for (const key of samples.keys()) {
        const hist = getHistogram(key);
        const safeLabel = key.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        lines.push(`valdevra_http_request_duration_ms{route="${safeLabel}",quantile="0.5"} ${hist.p50Ms}`);
        lines.push(`valdevra_http_request_duration_ms{route="${safeLabel}",quantile="0.95"} ${hist.p95Ms}`);
        lines.push(`valdevra_http_request_duration_ms{route="${safeLabel}",quantile="0.99"} ${hist.p99Ms}`);
        lines.push(`valdevra_http_request_duration_ms_sum{route="${safeLabel}"} ${Number((hist.avgMs * hist.count).toFixed(3))}`);
        lines.push(`valdevra_http_request_duration_ms_count{route="${safeLabel}"} ${hist.count}`);
      }
    }

    return lines.join('\n') + (lines.length > 0 ? '\n' : '');
  }

  return {
    increment,
    observeLatency,
    getHistogram,
    snapshot,
    toPrometheusText,
    reset: () => {
      counters.clear();
      samples.clear();
    },
  };
}

export class ValdevraHttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly expose: boolean;
  readonly details?: unknown;

  constructor(
    statusCode: number,
    message: string,
    options: { code?: string; expose?: boolean; details?: unknown } = {}
  ) {
    super(message);
    this.name = 'ValdevraHttpError';
    this.statusCode = statusCode;
    this.code = options.code ?? `HTTP_${statusCode}`;
    this.expose = options.expose ?? statusCode < 500;
    this.details = options.details;
  }
}

export function errorBoundary(options: {
  exposeDetails?: boolean;
  metrics?: ReturnType<typeof createMetricsRegistry>;
} = {}): NamedMiddleware {
  const exposeDetails = options.exposeDetails ?? false;

  return {
    name: 'errorBoundary',
    handler: async (ctx, next) => {
      try {
        await next();
      } catch (err) {
        const traceId = typeof ctx.state.traceId === 'string' ? ctx.state.traceId : undefined;
        options.metrics?.increment('http.errors');

        if (err instanceof ValdevraValidationError) {
          ctx.res.status = 400;
          ctx.res.body = {
            error: 'Validation failed',
            code: 'VALIDATION_ERROR',
            issues: err.issues,
            ...(traceId ? { traceId } : {}),
          };
          return;
        }

        if (err instanceof ValdevraHttpError) {
          ctx.res.status = err.statusCode;
          ctx.res.body = {
            error: err.expose || exposeDetails ? err.message : 'Internal Server Error',
            code: err.code,
            ...(err.details !== undefined && (err.expose || exposeDetails)
              ? { details: err.details }
              : {}),
            ...(traceId ? { traceId } : {}),
          };
          return;
        }

        ctx.res.status = 500;
        ctx.res.body = {
          error: exposeDetails && err instanceof Error ? err.message : 'Internal Server Error',
          code: 'INTERNAL_ERROR',
          ...(traceId ? { traceId } : {}),
        };
      }
    },
  };
}

export function tracingMiddleware(
  tracer: ReturnType<typeof createTracer>,
  metrics?: ReturnType<typeof createMetricsRegistry>
): NamedMiddleware {
  return {
    name: 'tracingMiddleware',
    handler: async (ctx, next) => {
      const incoming = ctx.req.headers?.['traceparent'];
      const trace = tracer.startTrace(`${ctx.req.method} ${ctx.req.path}`, incoming);
      ctx.state.trace = trace;
      ctx.state.traceId = trace.traceId;
      ctx.res.headers['traceparent'] = trace.traceparent;
      ctx.res.headers['x-trace-id'] = trace.traceId;

      const start = performance.now();
      let failed = false;
      let errMsg: string | undefined;

      try {
        await next();
        if (ctx.res.status >= 500) {
          failed = true;
          errMsg = `HTTP ${ctx.res.status}`;
        }
      } catch (err) {
        failed = true;
        errMsg = err instanceof Error ? err.message : 'Unhandled request error';
        throw err;
      } finally {
        const elapsed = Number((performance.now() - start).toFixed(3));
        trace.end(failed ? 'error' : 'ok', errMsg);
        metrics?.increment(`http.requests`);
        metrics?.increment(`http.status.${Math.floor(ctx.res.status / 100)}xx`);
        metrics?.observeLatency(`${ctx.req.method} ${ctx.req.path}`, elapsed);
      }
    },
  };
}
