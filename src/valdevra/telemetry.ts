import type { NamedMiddleware } from './middleware.ts';
import { ValdevraValidationError } from './validator.ts';

const UNSAFE_TELEMETRY_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SAFE_TIMER_MS = 2_147_483_647;

function sanitizeFiniteInt(value: unknown, fallback: number, min = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.floor(value))
    : fallback;
}

function sanitizeSafeTimeoutMs(value: unknown, fallback: number, min = 10): number {
  return Math.min(MAX_SAFE_TIMER_MS, sanitizeFiniteInt(value, fallback, min));
}

function sanitizeAttributes(
  attrs?: Record<string, TraceAttributeValue>
): Record<string, TraceAttributeValue> {
  const out: Record<string, TraceAttributeValue> = {};
  if (!attrs) return out;
  for (const [k, v] of Object.entries(attrs)) {
    if (UNSAFE_TELEMETRY_KEYS.has(k)) continue;
    Object.defineProperty(out, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function toUnixNanoString(epochMs: number): string {
  const safeMs = Number.isFinite(epochMs) ? epochMs : Date.now();
  const wholeMs = Math.trunc(safeMs);
  const fracNs = Math.round((safeMs - wholeMs) * 1_000_000);
  return (BigInt(wholeMs) * 1_000_000n + BigInt(fracNs)).toString();
}

export interface ParsedTraceparentDetailed {
  version: string;
  traceId: string;
  parentSpanId: string;
  traceFlags: string;
  sampled: boolean;
}

export function parseTraceparentDetailed(
  header: string | null | undefined
): ParsedTraceparentDetailed | null {
  if (!header) return null;
  const parts = header.trim().split('-');
  if (parts.length !== 4) return null;
  const [version, traceId, parentSpanId, traceFlags] = parts;
  if (
    !/^[0-9a-f]{2}$/.test(version) ||
    version === 'ff' ||
    !/^[0-9a-f]{32}$/.test(traceId) ||
    !/^[0-9a-f]{16}$/.test(parentSpanId) ||
    !/^[0-9a-f]{2}$/.test(traceFlags) ||
    /^0+$/.test(traceId) ||
    /^0+$/.test(parentSpanId)
  ) {
    return null;
  }
  const flagsNum = Number.parseInt(traceFlags, 16);
  return {
    version,
    traceId,
    parentSpanId,
    traceFlags,
    sampled: (flagsNum & 0x01) === 1,
  };
}

export function parseTraceparent(header: string | null | undefined): {
  traceId: string;
  parentSpanId: string;
} | null {
  const parsed = parseTraceparentDetailed(header);
  if (!parsed) return null;
  return { traceId: parsed.traceId, parentSpanId: parsed.parentSpanId };
}

export function createTraceparent(
  traceId: string,
  spanId: string,
  sampled = true
): string {
  if (!/^[0-9a-f]{32}$/.test(traceId) || /^0+$/.test(traceId)) {
    throw new Error('Invalid W3C traceId: expected 32 lowercase hex characters');
  }
  if (!/^[0-9a-f]{16}$/.test(spanId) || /^0+$/.test(spanId)) {
    throw new Error('Invalid W3C spanId: expected 16 lowercase hex characters');
  }
  return `00-${traceId}-${spanId}-${sampled ? '01' : '00'}`;
}

export interface TracestateEntry {
  key: string;
  value: string;
}

export function parseTracestate(
  header: string | null | undefined
): TracestateEntry[] {
  if (!header) return [];
  const out: TracestateEntry[] = [];
  const seen = new Set<string>();
  for (const rawItem of header.split(',')) {
    const item = rawItem.trim();
    if (!item) continue;
    const eqIdx = item.indexOf('=');
    if (eqIdx <= 0 || eqIdx === item.length - 1) continue;
    const key = item.slice(0, eqIdx).trim();
    const value = item.slice(eqIdx + 1).trim();
    if (!/^[a-z0-9_*/-]{1,256}(@[a-z0-9_*/-]{1,14})?$/.test(key)) continue;
    if (/[\r\n\x00,=]/.test(value)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, value });
  }
  return out;
}

export function formatTracestate(
  entries: ReadonlyArray<TracestateEntry> | Record<string, string>
): string {
  const list: TracestateEntry[] = Array.isArray(entries)
    ? entries
    : Object.entries(entries).map(([key, value]) => ({ key, value }));
  return list
    .map((entry) => ({ key: entry.key.trim(), value: entry.value.trim() }))
    .filter(
      (entry) =>
        entry.key.length > 0 &&
        entry.value.length > 0 &&
        !/[\r\n\x00,=]/.test(entry.key) &&
        !/[\r\n\x00,=]/.test(entry.value)
    )
    .slice(0, 32)
    .map((entry) => `${entry.key}=${entry.value}`)
    .join(',');
}

export type TraceAttributeValue = string | number | boolean;

export interface TraceSpanEvent {
  name: string;
  offsetMs: number;
  timeUnixNano: string;
  attributes?: Record<string, TraceAttributeValue>;
}

export interface TraceSpanRecord {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  startOffsetMs: number;
  durationMs: number;
  startTimeUnixNano?: string;
  endTimeUnixNano?: string;
  status: 'ok' | 'error';
  attributes: Record<string, TraceAttributeValue>;
  events?: TraceSpanEvent[];
  errorMessage?: string;
}

export interface TraceRecord {
  traceId: string;
  traceparent: string;
  tracestate?: string;
  service: string;
  rootName: string;
  status: 'ok' | 'error';
  startedAt: string;
  totalDurationMs: number;
  spans: TraceSpanRecord[];
}

export interface OtlpAttributeValue {
  stringValue?: string;
  intValue?: string;
  doubleValue?: number;
  boolValue?: boolean;
}

export interface OtlpKeyValue {
  key: string;
  value: OtlpAttributeValue;
}

export interface OtlpSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: 1 | 2;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: OtlpKeyValue[];
  events?: Array<{
    timeUnixNano: string;
    name: string;
    attributes: OtlpKeyValue[];
  }>;
  status: {
    code: 1 | 2;
    message?: string;
  };
}

export interface TraceOtlpExport {
  resourceSpans: Array<{
    resource: {
      attributes: OtlpKeyValue[];
    };
    scopeSpans: Array<{
      scope: {
        name: string;
        version: string;
      };
      spans: OtlpSpan[];
    }>;
  }>;
}

export interface ActiveSpanHandle {
  readonly spanId: string;
  readonly traceparent: string;
  setAttribute(key: string, value: TraceAttributeValue): void;
  addEvent(name: string, attributes?: Record<string, TraceAttributeValue>): void;
  startChild(
    name: string,
    attributes?: Record<string, TraceAttributeValue>
  ): ActiveSpanHandle;
  end(status?: 'ok' | 'error', errorMessage?: string): void;
}

export interface ActiveTraceHandle {
  readonly traceId: string;
  readonly rootSpanId: string;
  readonly traceparent: string;
  readonly tracestate?: string;
  setAttribute(key: string, value: TraceAttributeValue): void;
  addEvent(name: string, attributes?: Record<string, TraceAttributeValue>): void;
  startSpan(
    name: string,
    attributes?: Record<string, TraceAttributeValue>,
    parentSpanId?: string | null
  ): ActiveSpanHandle;
  end(status?: 'ok' | 'error', errorMessage?: string): TraceRecord;
}

export interface TracerOptions {
  service?: string;
  serviceVersion?: string;
  maxTraces?: number;
}

export interface TracerOtlpExportOptions {
  serviceVersion?: string;
  scopeName?: string;
  scopeVersion?: string;
  traces?: ReadonlyArray<TraceRecord>;
}

function toOtlpAttributes(attrs: Record<string, TraceAttributeValue>): OtlpKeyValue[] {
  return Object.entries(attrs).map(([key, val]) => {
    if (typeof val === 'boolean') {
      return { key, value: { boolValue: val } };
    }
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) {
        return { key, value: { stringValue: String(val) } };
      }
      return Number.isInteger(val)
        ? { key, value: { intValue: String(val) } }
        : { key, value: { doubleValue: val } };
    }
    return { key, value: { stringValue: String(val) } };
  });
}

export function createTracer(options: TracerOptions = {}) {
  const service = options.service ?? 'valdevra-runtime';
  const serviceVersion = options.serviceVersion ?? '1.0.0';
  const maxTraces = sanitizeFiniteInt(options.maxTraces, 50, 5);
  const completedTraces: TraceRecord[] = [];

  function startTrace(
    rootName: string,
    incomingTraceparent?: string | null,
    incomingTracestate?: string | null
  ): ActiveTraceHandle {
    const parsedIncoming = parseTraceparentDetailed(incomingTraceparent);
    const traceId = parsedIncoming?.traceId ?? randomHex(16);
    const sampled = parsedIncoming ? parsedIncoming.sampled : true;
    const rootSpanId = randomHex(8);
    const traceparent = createTraceparent(traceId, rootSpanId, sampled);
    const parsedTracestate = parseTracestate(incomingTracestate);
    const tracestate =
      parsedTracestate.length > 0 ? formatTracestate(parsedTracestate) : undefined;
    const traceStartEpochMs = Date.now();
    const traceStartPerf = performance.now();
    const startedAt = new Date(traceStartEpochMs).toISOString();
    const spans: TraceSpanRecord[] = [];
    const rootAttributes: Record<string, TraceAttributeValue> = { service };
    const rootEvents: TraceSpanEvent[] = [];
    let ended = false;
    let finishedRecord: TraceRecord | null = null;

    function startSpan(
      name: string,
      attributes: Record<string, TraceAttributeValue> = {},
      parentSpanId: string | null = rootSpanId
    ): ActiveSpanHandle {
      const spanId = randomHex(8);
      const spanStartPerf = performance.now();
      const startOffsetMs = Number(Math.max(0, spanStartPerf - traceStartPerf).toFixed(3));
      const spanAttrs: Record<string, TraceAttributeValue> = sanitizeAttributes(attributes);
      const spanEvents: TraceSpanEvent[] = [];
      let spanClosed = false;

      return {
        spanId,
        traceparent: createTraceparent(traceId, spanId, sampled),
        setAttribute(key, value) {
          if (!spanClosed && !UNSAFE_TELEMETRY_KEYS.has(key)) {
            Object.defineProperty(spanAttrs, key, {
              value,
              enumerable: true,
              writable: true,
              configurable: true,
            });
          }
        },
        addEvent(eventName, eventAttrs) {
          if (spanClosed) return;
          const offsetMs = Number(Math.max(0, performance.now() - traceStartPerf).toFixed(3));
          const safeAttrs = sanitizeAttributes(eventAttrs);
          spanEvents.push({
            name: eventName,
            offsetMs,
            timeUnixNano: toUnixNanoString(traceStartEpochMs + offsetMs),
            ...(Object.keys(safeAttrs).length > 0 ? { attributes: safeAttrs } : {}),
          });
        },
        startChild(childName, childAttrs = {}) {
          return startSpan(childName, childAttrs, spanId);
        },
        end(status = 'ok', errorMessage) {
          if (spanClosed) return;
          spanClosed = true;
          const durationMs = Number(Math.max(0, performance.now() - spanStartPerf).toFixed(3));
          spans.push({
            spanId,
            parentSpanId,
            name,
            startOffsetMs,
            durationMs,
            startTimeUnixNano: toUnixNanoString(traceStartEpochMs + startOffsetMs),
            endTimeUnixNano: toUnixNanoString(traceStartEpochMs + startOffsetMs + durationMs),
            status,
            attributes: spanAttrs,
            ...(spanEvents.length > 0 ? { events: spanEvents } : {}),
            ...(errorMessage ? { errorMessage } : {}),
          });
        },
      };
    }

    function end(status: 'ok' | 'error' = 'ok', errorMessage?: string): TraceRecord {
      if (ended && finishedRecord) {
        return finishedRecord;
      }
      ended = true;
      const totalDurationMs = Number(Math.max(0, performance.now() - traceStartPerf).toFixed(3));
      const rootSpan: TraceSpanRecord = {
        spanId: rootSpanId,
        parentSpanId: parsedIncoming?.parentSpanId ?? null,
        name: rootName,
        startOffsetMs: 0,
        durationMs: totalDurationMs,
        startTimeUnixNano: toUnixNanoString(traceStartEpochMs),
        endTimeUnixNano: toUnixNanoString(traceStartEpochMs + totalDurationMs),
        status,
        attributes: rootAttributes,
        ...(rootEvents.length > 0 ? { events: rootEvents } : {}),
        ...(errorMessage ? { errorMessage } : {}),
      };
      const record: TraceRecord = {
        traceId,
        traceparent,
        ...(tracestate ? { tracestate } : {}),
        service,
        rootName,
        status,
        startedAt,
        totalDurationMs,
        spans: [rootSpan, ...spans],
      };
      finishedRecord = record;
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
      ...(tracestate ? { tracestate } : {}),
      setAttribute(key, value) {
        if (!ended && !UNSAFE_TELEMETRY_KEYS.has(key)) {
          Object.defineProperty(rootAttributes, key, {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      },
      addEvent(eventName, eventAttrs) {
        if (ended) return;
        const offsetMs = Number(Math.max(0, performance.now() - traceStartPerf).toFixed(3));
        const safeAttrs = sanitizeAttributes(eventAttrs);
        rootEvents.push({
          name: eventName,
          offsetMs,
          timeUnixNano: toUnixNanoString(traceStartEpochMs + offsetMs),
          ...(Object.keys(safeAttrs).length > 0 ? { attributes: safeAttrs } : {}),
        });
      },
      startSpan,
      end,
    };
  }

  function toOtlpJson(exportOpts: TracerOtlpExportOptions = {}): TraceOtlpExport {
    const traces = exportOpts.traces ?? completedTraces;
    const otlpSpans: OtlpSpan[] = [];
    for (const trace of traces) {
      const baseEpochMs = Date.parse(trace.startedAt) || 0;
      for (let i = 0; i < trace.spans.length; i++) {
        const span = trace.spans[i];
        const startTimeUnixNano =
          span.startTimeUnixNano ?? toUnixNanoString(baseEpochMs + span.startOffsetMs);
        const endTimeUnixNano =
          span.endTimeUnixNano ??
          toUnixNanoString(baseEpochMs + span.startOffsetMs + span.durationMs);
        otlpSpans.push({
          traceId: trace.traceId,
          spanId: span.spanId,
          ...(span.parentSpanId ? { parentSpanId: span.parentSpanId } : {}),
          name: span.name,
          kind: i === 0 ? 2 : 1,
          startTimeUnixNano,
          endTimeUnixNano,
          attributes: toOtlpAttributes(span.attributes),
          ...(span.events && span.events.length > 0
            ? {
                events: span.events.map((ev) => ({
                  timeUnixNano: ev.timeUnixNano,
                  name: ev.name,
                  attributes: toOtlpAttributes(ev.attributes ?? {}),
                })),
              }
            : {}),
          status: {
            code: span.status === 'error' ? 2 : 1,
            ...(span.errorMessage ? { message: span.errorMessage } : {}),
          },
        });
      }
    }

    return {
      resourceSpans: [
        {
          resource: {
            attributes: toOtlpAttributes({
              'service.name': service,
              'service.version': exportOpts.serviceVersion ?? serviceVersion,
            }),
          },
          scopeSpans: [
            {
              scope: {
                name: exportOpts.scopeName ?? '@valdevra/core/telemetry',
                version: exportOpts.scopeVersion ?? serviceVersion,
              },
              spans: otlpSpans,
            },
          ],
        },
      ],
    };
  }

  return {
    service,
    startTrace,
    getTraces: () => [...completedTraces],
    toOtlpJson,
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

export type MetricLabels = Record<string, string | number | boolean>;

export interface LabeledMetricSample {
  name: string;
  labels: Record<string, string>;
  value: number;
}

export interface MetricsSnapshot {
  counters: Record<string, number>;
  gauges: Record<string, number>;
  labeledCounters: LabeledMetricSample[];
  labeledGauges: LabeledMetricSample[];
  histograms: LatencyHistogram[];
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(3));
}

function sanitizeMetricName(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || 'metric'
  );
}

function normalizeLabels(labels?: MetricLabels): Record<string, string> | null {
  if (!labels) return null;
  const keys = Object.keys(labels).sort();
  if (keys.length === 0) return null;
  const out: Record<string, string> = {};
  for (const key of keys) {
    const cleanName = sanitizeMetricName(key);
    if (UNSAFE_TELEMETRY_KEYS.has(cleanName)) continue;
    Object.defineProperty(out, cleanName, {
      value: String(labels[key]),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return Object.keys(out).length > 0 ? out : null;
}

function serializeLabeledKey(name: string, labels: Record<string, string>): string {
  return `${name}\u0000${JSON.stringify(labels)}`;
}

function escapePromLabelValue(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function formatPromLabels(labels: Record<string, string>): string {
  const entries = Object.entries(labels).map(([k, v]) => `${k}="${escapePromLabelValue(v)}"`);
  return entries.length > 0 ? `{${entries.join(',')}}` : '';
}

export function createMetricsRegistry(options: { maxSamplesPerMetric?: number } = {}) {
  const maxSamples = sanitizeFiniteInt(options.maxSamplesPerMetric, 500, 20);
  const counters = new Map<string, number>();
  const labeledCounters = new Map<string, LabeledMetricSample>();
  const gauges = new Map<string, number>();
  const labeledGauges = new Map<string, LabeledMetricSample>();
  const samples = new Map<string, number[]>();

  function increment(name: string, delta = 1, labels?: MetricLabels) {
    if (typeof delta !== 'number' || !Number.isFinite(delta)) return;
    const norm = normalizeLabels(labels);
    if (!norm) {
      counters.set(name, (counters.get(name) ?? 0) + delta);
      return;
    }
    const key = serializeLabeledKey(name, norm);
    const existing = labeledCounters.get(key);
    if (existing) {
      existing.value += delta;
    } else {
      labeledCounters.set(key, { name, labels: norm, value: delta });
    }
  }

  function setGauge(name: string, value: number, labels?: MetricLabels) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    const norm = normalizeLabels(labels);
    if (!norm) {
      gauges.set(name, value);
      return;
    }
    const key = serializeLabeledKey(name, norm);
    labeledGauges.set(key, { name, labels: norm, value });
  }

  function incrementGauge(name: string, delta = 1, labels?: MetricLabels) {
    if (typeof delta !== 'number' || !Number.isFinite(delta)) return;
    const norm = normalizeLabels(labels);
    if (!norm) {
      gauges.set(name, (gauges.get(name) ?? 0) + delta);
      return;
    }
    const key = serializeLabeledKey(name, norm);
    const existing = labeledGauges.get(key);
    if (existing) {
      existing.value += delta;
    } else {
      labeledGauges.set(key, { name, labels: norm, value: delta });
    }
  }

  function observeLatency(key: string, durationMs: number) {
    if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) return;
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

  function snapshot(): MetricsSnapshot {
    const counterObj: Record<string, number> = {};
    for (const [k, v] of counters.entries()) {
      if (UNSAFE_TELEMETRY_KEYS.has(k)) continue;
      Object.defineProperty(counterObj, k, {
        value: v,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    const gaugeObj: Record<string, number> = {};
    for (const [k, v] of gauges.entries()) {
      if (UNSAFE_TELEMETRY_KEYS.has(k)) continue;
      Object.defineProperty(gaugeObj, k, {
        value: v,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    const histograms = Array.from(samples.keys()).map((k) => getHistogram(k));
    return {
      counters: counterObj,
      gauges: gaugeObj,
      labeledCounters: Array.from(labeledCounters.values()).map((entry) => ({
        name: entry.name,
        labels: { ...entry.labels },
        value: entry.value,
      })),
      labeledGauges: Array.from(labeledGauges.values()).map((entry) => ({
        name: entry.name,
        labels: { ...entry.labels },
        value: entry.value,
      })),
      histograms,
    };
  }

  function toPrometheusText(): string {
    const lines: string[] = [];

    const counterGroups = new Map<string, Array<{ labelsStr: string; value: number }>>();
    for (const [key, value] of counters.entries()) {
      const name = `valdevra_${sanitizeMetricName(key)}_total`;
      const group = counterGroups.get(name) ?? [];
      group.push({ labelsStr: '', value });
      counterGroups.set(name, group);
    }
    for (const entry of labeledCounters.values()) {
      const name = `valdevra_${sanitizeMetricName(entry.name)}_total`;
      const group = counterGroups.get(name) ?? [];
      group.push({ labelsStr: formatPromLabels(entry.labels), value: entry.value });
      counterGroups.set(name, group);
    }
    for (const [metricName, series] of counterGroups.entries()) {
      lines.push(`# TYPE ${metricName} counter`);
      for (const s of series) {
        lines.push(`${metricName}${s.labelsStr} ${s.value}`);
      }
    }

    const gaugeGroups = new Map<string, Array<{ labelsStr: string; value: number }>>();
    for (const [key, value] of gauges.entries()) {
      const name = `valdevra_${sanitizeMetricName(key)}`;
      const group = gaugeGroups.get(name) ?? [];
      group.push({ labelsStr: '', value });
      gaugeGroups.set(name, group);
    }
    for (const entry of labeledGauges.values()) {
      const name = `valdevra_${sanitizeMetricName(entry.name)}`;
      const group = gaugeGroups.get(name) ?? [];
      group.push({ labelsStr: formatPromLabels(entry.labels), value: entry.value });
      gaugeGroups.set(name, group);
    }
    for (const [metricName, series] of gaugeGroups.entries()) {
      lines.push(`# TYPE ${metricName} gauge`);
      for (const s of series) {
        lines.push(`${metricName}${s.labelsStr} ${s.value}`);
      }
    }

    if (samples.size > 0) {
      lines.push('# TYPE valdevra_http_request_duration_ms summary');
      for (const [key, rawSamples] of samples.entries()) {
        const hist = getHistogram(key);
        const exactSum = Number(rawSamples.reduce((acc, v) => acc + v, 0).toFixed(3));
        const safeLabel = escapePromLabelValue(key);
        lines.push(`valdevra_http_request_duration_ms{route="${safeLabel}",quantile="0.5"} ${hist.p50Ms}`);
        lines.push(`valdevra_http_request_duration_ms{route="${safeLabel}",quantile="0.95"} ${hist.p95Ms}`);
        lines.push(`valdevra_http_request_duration_ms{route="${safeLabel}",quantile="0.99"} ${hist.p99Ms}`);
        lines.push(`valdevra_http_request_duration_ms_sum{route="${safeLabel}"} ${exactSum}`);
        lines.push(`valdevra_http_request_duration_ms_count{route="${safeLabel}"} ${hist.count}`);
      }
    }

    return lines.join('\n') + (lines.length > 0 ? '\n' : '');
  }

  return {
    increment,
    setGauge,
    incrementGauge,
    observeLatency,
    getHistogram,
    snapshot,
    toPrometheusText,
    reset: () => {
      counters.clear();
      labeledCounters.clear();
      gauges.clear();
      labeledGauges.clear();
      samples.clear();
    },
  };
}

export type HealthProbeStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface HealthProbeContext {
  signal: AbortSignal;
  timeoutMs: number;
}

export type HealthProbeOutput =
  | boolean
  | {
      ok: boolean;
      status?: HealthProbeStatus;
      detail?: string;
      metadata?: Record<string, unknown>;
    };

export type HealthProbeFn = (
  ctx: HealthProbeContext
) => HealthProbeOutput | Promise<HealthProbeOutput>;

export interface HealthCheckRegistrationOptions {
  critical?: boolean;
  timeoutMs?: number;
  tags?: string[];
}

export interface HealthProbeCheck {
  name: string;
  status: HealthProbeStatus;
  ok: boolean;
  critical: boolean;
  durationMs: number;
  detail?: string;
  metadata?: Record<string, unknown>;
  tags: string[];
}

export interface HealthProbeReport {
  status: HealthProbeStatus;
  httpStatus: 200 | 503;
  timestamp: string;
  durationMs: number;
  checks: HealthProbeCheck[];
}

export interface HealthRegistryOptions {
  defaultTimeoutMs?: number;
  failOnDegraded?: boolean;
}

export interface HealthRunOptions {
  tag?: string;
  timeoutMs?: number;
  includeDetails?: boolean;
  failOnDegraded?: boolean;
}

export function createHealthRegistry(options: HealthRegistryOptions = {}) {
  const defaultTimeoutMs = sanitizeSafeTimeoutMs(options.defaultTimeoutMs, 3_000, 10);
  const defaultFailOnDegraded = options.failOnDegraded ?? false;

  interface RegisteredProbe {
    name: string;
    check: HealthProbeFn;
    critical: boolean;
    timeoutMs?: number;
    tags: string[];
  }

  const probes = new Map<string, RegisteredProbe>();

  function register(
    name: string,
    check: HealthProbeFn,
    regOpts: HealthCheckRegistrationOptions = {}
  ) {
    probes.set(name, {
      name,
      check,
      critical: regOpts.critical ?? true,
      timeoutMs: regOpts.timeoutMs,
      tags: regOpts.tags ? [...regOpts.tags] : [],
    });
  }

  function unregister(name: string): boolean {
    return probes.delete(name);
  }

  function list(): string[] {
    return Array.from(probes.keys());
  }

  async function runSingleProbe(
    probe: RegisteredProbe,
    overrideTimeoutMs?: number,
    includeDetails = true
  ): Promise<HealthProbeCheck> {
    const effectiveTimeoutMs = sanitizeSafeTimeoutMs(
      overrideTimeoutMs ?? probe.timeoutMs,
      defaultTimeoutMs,
      10
    );
    const ac = new AbortController();
    const startPerf = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          const timeoutErr = new Error(
            `Health check "${probe.name}" timed out after ${effectiveTimeoutMs}ms`
          );
          ac.abort(timeoutErr);
          reject(timeoutErr);
        }, effectiveTimeoutMs);
      });

      const probePromise = Promise.resolve().then(() =>
        probe.check({ signal: ac.signal, timeoutMs: effectiveTimeoutMs })
      );
      probePromise.catch(() => {});

      const raw = await Promise.race([probePromise, timeoutPromise]);

      if (timedOut) {
        throw new Error(`Health check "${probe.name}" timed out after ${effectiveTimeoutMs}ms`);
      }

      const durationMs = Number(Math.max(0, performance.now() - startPerf).toFixed(3));
      if (typeof raw === 'boolean') {
        return {
          name: probe.name,
          status: raw ? 'healthy' : probe.critical ? 'unhealthy' : 'degraded',
          ok: raw,
          critical: probe.critical,
          durationMs,
          tags: [...probe.tags],
        };
      }

      const resolvedStatus: HealthProbeStatus =
        raw.status ?? (raw.ok ? 'healthy' : probe.critical ? 'unhealthy' : 'degraded');

      return {
        name: probe.name,
        status: resolvedStatus,
        ok: raw.ok,
        critical: probe.critical,
        durationMs,
        ...(includeDetails && raw.detail ? { detail: raw.detail } : {}),
        ...(includeDetails && raw.metadata ? { metadata: raw.metadata } : {}),
        tags: [...probe.tags],
      };
    } catch (err) {
      const durationMs = Number(Math.max(0, performance.now() - startPerf).toFixed(3));
      return {
        name: probe.name,
        status: probe.critical ? 'unhealthy' : 'degraded',
        ok: false,
        critical: probe.critical,
        durationMs,
        ...(includeDetails
          ? { detail: err instanceof Error ? err.message : 'Health probe failed' }
          : {}),
        tags: [...probe.tags],
      };
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  async function runAll(runOpts: HealthRunOptions = {}): Promise<HealthProbeReport> {
    const startPerf = performance.now();
    const includeDetails = runOpts.includeDetails ?? true;
    const failOnDegraded = runOpts.failOnDegraded ?? defaultFailOnDegraded;
    const selected = Array.from(probes.values()).filter(
      (p) => !runOpts.tag || p.tags.includes(runOpts.tag)
    );

    const checks = await Promise.all(
      selected.map((probe) => runSingleProbe(probe, runOpts.timeoutMs, includeDetails))
    );

    const hasUnhealthy = checks.some((c) => c.status === 'unhealthy' || (!c.ok && c.critical));
    const hasDegraded = checks.some((c) => c.status === 'degraded' || (!c.ok && !c.critical));
    const status: HealthProbeStatus = hasUnhealthy
      ? 'unhealthy'
      : hasDegraded
        ? 'degraded'
        : 'healthy';
    const httpStatus: 200 | 503 =
      status === 'unhealthy' || (status === 'degraded' && failOnDegraded) ? 503 : 200;

    return {
      status,
      httpStatus,
      timestamp: new Date().toISOString(),
      durationMs: Number(Math.max(0, performance.now() - startPerf).toFixed(3)),
      checks,
    };
  }

  function toHttpResult(report: HealthProbeReport) {
    return {
      status: report.httpStatus,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
      body: report,
    };
  }

  return {
    register,
    unregister,
    list,
    runAll,
    toHttpResult,
  };
}

export function healthMiddleware(
  registry: ReturnType<typeof createHealthRegistry>,
  options: HealthRunOptions = {}
): NamedMiddleware {
  return {
    name: 'healthMiddleware',
    handler: async (ctx) => {
      const report = await registry.runAll(options);
      const http = registry.toHttpResult(report);
      ctx.res.status = http.status;
      Object.assign(ctx.res.headers, http.headers);
      ctx.res.body = http.body;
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

export interface ErrorBoundaryOptions {
  exposeDetails?: boolean;
  metrics?: ReturnType<typeof createMetricsRegistry>;
  onError?: (
    err: unknown,
    ctx: Parameters<NamedMiddleware['handler']>[0]
  ) => void | Promise<void>;
}

export function errorBoundary(options: ErrorBoundaryOptions = {}): NamedMiddleware {
  const exposeDetails = options.exposeDetails ?? false;

  return {
    name: 'errorBoundary',
    handler: async (ctx, next) => {
      try {
        await next();
      } catch (err) {
        const traceId = typeof ctx.state.traceId === 'string' ? ctx.state.traceId : undefined;
        options.metrics?.increment('http.errors');
        if (options.onError) {
          try {
            await options.onError(err, ctx);
          } catch {
            // Do not let observability error hooks mask the HTTP error response
          }
        }
        if (traceId && !ctx.res.headers['x-trace-id']) {
          ctx.res.headers['x-trace-id'] = traceId;
        }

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

export interface TracingMiddlewareOptions {
  traceFilter?: (ctx: Parameters<NamedMiddleware['handler']>[0]) => boolean;
}

export function tracingMiddleware(
  tracer: ReturnType<typeof createTracer>,
  metrics?: ReturnType<typeof createMetricsRegistry>,
  options: TracingMiddlewareOptions = {}
): NamedMiddleware {
  return {
    name: 'tracingMiddleware',
    handler: async (ctx, next) => {
      if (options.traceFilter && !options.traceFilter(ctx)) {
        await next();
        return;
      }

      const readHeader = (name: string): string | undefined => {
        const headers = ctx.req.headers;
        if (!headers) return undefined;
        if (Object.prototype.hasOwnProperty.call(headers, name)) return headers[name];
        const key = Object.keys(headers).find((h) => h.toLowerCase() === name);
        return key ? headers[key] : undefined;
      };
      const incoming = readHeader('traceparent');
      const incomingState = readHeader('tracestate');
      const trace = tracer.startTrace(
        `${ctx.req.method} ${ctx.req.path}`,
        incoming,
        incomingState
      );
      trace.setAttribute('http.method', ctx.req.method);
      trace.setAttribute('http.route', ctx.req.path);
      ctx.state.trace = trace;
      ctx.state.traceId = trace.traceId;
      ctx.state.traceparent = trace.traceparent;
      ctx.res.headers['traceparent'] = trace.traceparent;
      ctx.res.headers['x-trace-id'] = trace.traceId;
      if (trace.tracestate) {
        ctx.res.headers['tracestate'] = trace.tracestate;
      }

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
        const effectiveStatus = failed && ctx.res.status < 400 ? 500 : ctx.res.status;
        trace.setAttribute('http.status_code', effectiveStatus);
        trace.end(failed ? 'error' : 'ok', errMsg);
        metrics?.increment(`http.requests`);
        metrics?.increment(`http.status.${Math.floor(effectiveStatus / 100)}xx`);
        metrics?.observeLatency(`${ctx.req.method} ${ctx.req.path}`, elapsed);
      }
    },
  };
}

