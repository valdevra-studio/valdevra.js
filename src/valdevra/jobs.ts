import { MAX_SAFE_TIMER_MS, own } from './runtimeInternals.ts';

export type EventListenerFn<T> = (payload: T) => void | Promise<void>;

export interface EventBusTrace<TEvents extends Record<string, unknown>> {
  event: keyof TEvents;
  payload: TEvents[keyof TEvents];
  timestamp: number;
  listenersInvoked: number;
}

export interface EventBusEmitResult {
  invoked: number;
  fulfilled: number;
  rejected: number;
  errors: unknown[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function createEventBus<TEvents extends Record<string, unknown>>() {
  const listeners = new Map<keyof TEvents, Set<EventListenerFn<any>>>();
  const anyListeners = new Set<(trace: EventBusTrace<TEvents>) => void | Promise<void>>();
  let emittedCount = 0;

  function on<K extends keyof TEvents>(event: K, fn: EventListenerFn<TEvents[K]>): () => void {
    let bucket = listeners.get(event);
    if (!bucket) {
      bucket = new Set();
      listeners.set(event, bucket);
    }
    bucket.add(fn);
    return () => {
      bucket?.delete(fn);
    };
  }

  function once<K extends keyof TEvents>(event: K, fn: EventListenerFn<TEvents[K]>): () => void {
    const unsub = on(event, async (payload) => {
      unsub();
      await fn(payload);
    });
    return unsub;
  }

  function onAny(fn: (trace: EventBusTrace<TEvents>) => void | Promise<void>): () => void {
    anyListeners.add(fn);
    return () => anyListeners.delete(fn);
  }

  async function emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): Promise<number> {
    const bucket = listeners.get(event);
    const snapshot = bucket ? Array.from(bucket) : [];
    let invoked = 0;

    for (const fn of snapshot) {
      await fn(payload);
      invoked += 1;
    }

    emittedCount += 1;
    const trace: EventBusTrace<TEvents> = {
      event,
      payload,
      timestamp: Date.now(),
      listenersInvoked: invoked,
    };

    for (const anyFn of Array.from(anyListeners)) {
      await anyFn(trace);
    }

    return invoked;
  }

  async function emitSettled<K extends keyof TEvents>(
    event: K,
    payload: TEvents[K]
  ): Promise<EventBusEmitResult> {
    const bucket = listeners.get(event);
    const snapshot = bucket ? Array.from(bucket) : [];
    let invoked = 0;
    let fulfilled = 0;
    let rejected = 0;
    const errors: unknown[] = [];

    for (const fn of snapshot) {
      invoked += 1;
      try {
        await fn(payload);
        fulfilled += 1;
      } catch (err) {
        rejected += 1;
        errors.push(err);
      }
    }

    emittedCount += 1;
    const trace: EventBusTrace<TEvents> = {
      event,
      payload,
      timestamp: Date.now(),
      listenersInvoked: invoked,
    };

    for (const anyFn of Array.from(anyListeners)) {
      try {
        await anyFn(trace);
      } catch (err) {
        errors.push(err);
      }
    }

    return { invoked, fulfilled, rejected, errors };
  }

  function clear<K extends keyof TEvents>(event?: K): void {
    if (event !== undefined) {
      listeners.delete(event);
      return;
    }
    listeners.clear();
    anyListeners.clear();
  }

  return {
    on,
    once,
    onAny,
    emit,
    emitSettled,
    listenerCount: <K extends keyof TEvents>(event: K) => listeners.get(event)?.size ?? 0,
    getEmittedCount: () => emittedCount,
    clear,
  };
}

export type JobStatus = 'queued' | 'active' | 'retrying' | 'completed' | 'failed' | 'cancelled';

export interface JobHandlerContext {
  signal: AbortSignal;
}

export interface JobRecord<TPayload = unknown> {
  id: string;
  topic: string;
  payload: TPayload;
  status: JobStatus;
  attempts: number;
  maxRetries: number;
  priority: number;
  availableAt: number;
  createdAt: number;
  updatedAt: number;
  dedupeKey?: string;
  timeoutMs?: number;
  cancelledAt?: number;
  lastError?: string;
  result?: unknown;
}

export interface EnqueueJobOptions {
  maxRetries?: number;
  delayMs?: number;
  priority?: number;
  dedupeKey?: string;
  timeoutMs?: number;
}

export interface JobPurgeOptions {
  maxAgeMs?: number;
  statuses?: Array<'completed' | 'failed' | 'cancelled'>;
  now?: number;
}

export interface JobQueueOptions {
  concurrency?: number;
  defaultMaxRetries?: number;
  baseBackoffMs?: number;
  maxDeadLetters?: number;
  defaultTimeoutMs?: number;
  maxRetainedJobs?: number;
  retentionMs?: number;
  onJobSettled?: (job: JobRecord) => void;
}

const TERMINAL_JOB_STATUSES = new Set<JobStatus>(['completed', 'failed', 'cancelled']);

function normalizePositiveQueueInt(value: number | undefined, fallback: number, min = 1): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) {
    return Math.max(min, fallback);
  }
  return Math.max(min, Math.floor(value));
}

function normalizeNonNegativeQueueInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}



export function createJobQueue(options: JobQueueOptions = {}) {
  const safeOptions = isPlainRecord(options) ? (options as JobQueueOptions) : {};
  const concurrency = normalizePositiveQueueInt(safeOptions.concurrency, 4, 1);
  const defaultMaxRetries = normalizeNonNegativeQueueInt(safeOptions.defaultMaxRetries, 2);
  const baseBackoffMs = normalizePositiveQueueInt(safeOptions.baseBackoffMs, 25, 1);
  const maxDeadLetters = normalizePositiveQueueInt(safeOptions.maxDeadLetters, 50, 1);
  const defaultTimeoutMs =
    safeOptions.defaultTimeoutMs !== undefined &&
    Number.isFinite(safeOptions.defaultTimeoutMs) &&
    safeOptions.defaultTimeoutMs > 0
      ? Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(safeOptions.defaultTimeoutMs)))
      : undefined;
  const maxRetainedJobs = normalizePositiveQueueInt(safeOptions.maxRetainedJobs, 1000, 1);
  const retentionMs =
    safeOptions.retentionMs !== undefined &&
    Number.isFinite(safeOptions.retentionMs) &&
    safeOptions.retentionMs > 0
      ? safeOptions.retentionMs
      : undefined;

  const handlers = new Map<
    string,
    (payload: unknown, job: JobRecord<unknown>, ctx: JobHandlerContext) => Promise<unknown> | unknown
  >();
  const jobs = new Map<string, JobRecord>();
  const dedupeIndex = new Map<string, string>();
  const inFlightControllers = new Map<string, AbortController>();
  const cancelledIds = new Set<string>();
  const deadLetters: JobRecord[] = [];
  let seq = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  function releaseDedupeKey(job: JobRecord): void {
    if (job.dedupeKey && dedupeIndex.get(job.dedupeKey) === job.id) {
      dedupeIndex.delete(job.dedupeKey);
    }
  }

  function trimRetainedJobs(now = Date.now()): void {
    if (retentionMs !== undefined) {
      purge({ maxAgeMs: retentionMs, now });
    }
    if (jobs.size <= maxRetainedJobs) return;
    const terminalCandidates = Array.from(jobs.values())
      .filter((j) => TERMINAL_JOB_STATUSES.has(j.status))
      .sort((a, b) => a.updatedAt - b.updatedAt);

    let excess = jobs.size - maxRetainedJobs;
    for (const candidate of terminalCandidates) {
      if (excess <= 0) break;
      jobs.delete(candidate.id);
      releaseDedupeKey(candidate);
      excess -= 1;
    }
  }

  function register<TPayload = unknown>(
    topic: string,
    handler: (
      payload: TPayload,
      job: JobRecord<TPayload>,
      ctx: JobHandlerContext
    ) => Promise<unknown> | unknown
  ) {
    if (typeof topic !== 'string' || !topic.trim()) {
      throw new TypeError('Job topic must be a non-empty string');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('Job handler must be a function');
    }
    handlers.set(topic, (payload, job, ctx) =>
      handler(payload as TPayload, job as JobRecord<TPayload>, ctx)
    );
  }

  function enqueue<TPayload = unknown>(
    topic: string,
    payload: TPayload,
    jobOptions: EnqueueJobOptions = {}
  ): JobRecord<TPayload> {
    if (typeof topic !== 'string' || !topic.trim()) {
      throw new TypeError('Job topic must be a non-empty string');
    }
    const safeJobOptions = isPlainRecord(jobOptions) ? (jobOptions as EnqueueJobOptions) : {};
    const dedupeKey =
      typeof safeJobOptions.dedupeKey === 'string' && safeJobOptions.dedupeKey
        ? safeJobOptions.dedupeKey
        : undefined;
    if (dedupeKey) {
      const existingId = dedupeIndex.get(dedupeKey);
      if (existingId) {
        const existing = jobs.get(existingId);
        if (existing && !TERMINAL_JOB_STATUSES.has(existing.status)) {
          return existing as JobRecord<TPayload>;
        }
        dedupeIndex.delete(dedupeKey);
      }
    }

    const now = Date.now();
    const maxRetries =
      safeJobOptions.maxRetries !== undefined && Number.isFinite(safeJobOptions.maxRetries)
        ? Math.max(0, Math.floor(safeJobOptions.maxRetries))
        : defaultMaxRetries;
    const priority =
      safeJobOptions.priority !== undefined && Number.isFinite(safeJobOptions.priority)
        ? safeJobOptions.priority
        : 0;
    const delayMs =
      safeJobOptions.delayMs !== undefined && Number.isFinite(safeJobOptions.delayMs)
        ? Math.max(0, safeJobOptions.delayMs)
        : 0;
    const record: JobRecord<TPayload> = {
      id: `job_${++seq}_${now.toString(36)}`,
      topic,
      payload,
      status: 'queued',
      attempts: 0,
      maxRetries,
      priority,
      availableAt: Math.min(8_640_000_000_000_000, now + delayMs),
      createdAt: now,
      updatedAt: now,
      ...(dedupeKey ? { dedupeKey } : {}),
      ...(safeJobOptions.timeoutMs !== undefined &&
      Number.isFinite(safeJobOptions.timeoutMs) &&
      safeJobOptions.timeoutMs > 0
        ? { timeoutMs: Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(safeJobOptions.timeoutMs))) }
        : {}),
    };
    jobs.set(record.id, record);
    if (record.dedupeKey) {
      dedupeIndex.set(record.dedupeKey, record.id);
    }
    trimRetainedJobs(now);
    return record;
  }

  function pushDeadLetter(job: JobRecord) {
    deadLetters.unshift({ ...job });
    if (deadLetters.length > maxDeadLetters) {
      deadLetters.pop();
    }
  }

  function notifySettled(job: JobRecord): void {
    if (typeof safeOptions.onJobSettled !== 'function') return;
    try {
      safeOptions.onJobSettled(job);
    } catch {
      // Isolate observer failures so settled jobs are never retried or dead-lettered
    }
  }

  async function executeClaimedJob(job: JobRecord): Promise<void> {
    const handler = handlers.get(job.topic);
    if (!handler) {
      job.status = 'failed';
      job.lastError = `No worker handler registered for topic "${job.topic}"`;
      job.updatedAt = Date.now();
      releaseDedupeKey(job);
      pushDeadLetter(job);
      notifySettled(job);
      trimRetainedJobs(job.updatedAt);
      return;
    }

    const controller = new AbortController();
    inFlightControllers.set(job.id, controller);
    const timeoutMs = job.timeoutMs ?? defaultTimeoutMs;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    try {
      const workPromise = Promise.resolve().then(() => handler(job.payload, job, { signal: controller.signal }));
      let output: unknown;
      if (timeoutMs !== undefined) {
        const safeTimeoutMs = Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(timeoutMs)));
        workPromise.catch(() => {});
        const timeoutPromise = new Promise<never>((_resolve, reject) => {
          timeoutHandle = setTimeout(() => {
            const err = new Error(`Job "${job.id}" timed out after ${safeTimeoutMs}ms`);
            controller.abort(err);
            reject(err);
          }, safeTimeoutMs);
        });
        output = await Promise.race([workPromise, timeoutPromise]);
      } else {
        output = await workPromise;
      }

      if (cancelledIds.has(job.id)) {
        job.status = 'cancelled';
        job.cancelledAt = job.cancelledAt ?? Date.now();
        job.updatedAt = Date.now();
        releaseDedupeKey(job);
        notifySettled(job);
        return;
      }

      job.result = output;
      job.status = 'completed';
      job.updatedAt = Date.now();
      releaseDedupeKey(job);
      notifySettled(job);
    } catch (err) {
      if (cancelledIds.has(job.id)) {
        job.status = 'cancelled';
        job.cancelledAt = job.cancelledAt ?? Date.now();
        job.updatedAt = Date.now();
        releaseDedupeKey(job);
        notifySettled(job);
        return;
      }

      const msg = err instanceof Error ? err.message : String(err);
      job.lastError = msg;
      job.updatedAt = Date.now();
      if (job.attempts <= job.maxRetries) {
        const exponent = Math.min(30, Math.max(0, job.attempts - 1));
        const delay = Math.min(24 * 60 * 60 * 1000, baseBackoffMs * Math.pow(2, exponent));
        job.availableAt = Math.min(8_640_000_000_000_000, Date.now() + delay);
        job.status = 'retrying';
      } else {
        job.status = 'failed';
        releaseDedupeKey(job);
        pushDeadLetter(job);
        notifySettled(job);
      }
    } finally {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
      inFlightControllers.delete(job.id);
      cancelledIds.delete(job.id);
      trimRetainedJobs();
    }
  }

  function claimReadyBatch(now: number): JobRecord[] {
    const availableSlots = Math.max(0, concurrency - inFlightControllers.size);
    if (availableSlots === 0) return [];

    const candidates = Array.from(jobs.values())
      .filter((j) => (j.status === 'queued' || j.status === 'retrying') && j.availableAt <= now)
      .sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt)
      .slice(0, availableSlots);

    const claimedAt = Date.now();
    for (const job of candidates) {
      job.attempts += 1;
      job.status = 'active';
      job.updatedAt = claimedAt;
    }
    return candidates;
  }

  async function processReady(now = Date.now()): Promise<number> {
    const readyNow = Number.isFinite(now) ? now : Date.now();
    let processed = 0;
    for (let round = 0; round < 10_000; round++) {
      const batch = claimReadyBatch(readyNow);
      if (batch.length === 0) break;
      await Promise.all(batch.map((job) => executeClaimedJob(job)));
      processed += batch.length;
    }
    return processed;
  }

  async function drain(now = Date.now()): Promise<number> {
    let totalProcessed = 0;
    let simulatedClock = Number.isFinite(now) ? now : Date.now();
    for (let round = 0; round < 50; round++) {
      const pending = Array.from(jobs.values()).filter(
        (j) => j.status === 'queued' || j.status === 'retrying'
      );
      if (pending.length === 0) break;
      let earliest = pending[0].availableAt;
      for (let i = 1; i < pending.length; i++) {
        if (pending[i].availableAt < earliest) {
          earliest = pending[i].availableAt;
        }
      }
      simulatedClock = Math.max(simulatedClock, earliest);
      const count = await processReady(simulatedClock);
      totalProcessed += count;
      if (count === 0) break;
    }
    return totalProcessed;
  }

  function cancelJob(jobId: string, reason = 'Cancelled by caller'): boolean {
    if (typeof jobId !== 'string') return false;
    const job = jobs.get(jobId);
    if (!job || TERMINAL_JOB_STATUSES.has(job.status)) return false;

    const now = Date.now();
    job.lastError = reason;
    job.cancelledAt = now;
    job.updatedAt = now;

    if (job.status === 'active') {
      cancelledIds.add(job.id);
      const controller = inFlightControllers.get(job.id);
      controller?.abort(new Error(reason));
      return true;
    }

    job.status = 'cancelled';
    releaseDedupeKey(job);
    notifySettled(job);
    return true;
  }

  function retryDeadLetter(jobId: string): boolean {
    if (typeof jobId !== 'string') return false;
    const idx = deadLetters.findIndex((d) => d.id === jobId);
    if (idx === -1) return false;
    const [deadRecord] = deadLetters.splice(idx, 1);
    const job = jobs.get(jobId) ?? { ...deadRecord };
    jobs.set(job.id, job);
    job.attempts = 0;
    job.status = 'queued';
    job.availableAt = Date.now();
    job.result = undefined;
    job.lastError = undefined;
    job.cancelledAt = undefined;
    job.updatedAt = Date.now();
    if (job.dedupeKey) {
      const existingId = dedupeIndex.get(job.dedupeKey);
      const existing = existingId ? jobs.get(existingId) : undefined;
      if (!existing || TERMINAL_JOB_STATUSES.has(existing.status)) {
        dedupeIndex.set(job.dedupeKey, job.id);
      }
    }
    trimRetainedJobs(job.updatedAt);
    return true;
  }

  function purge(purgeOpts: JobPurgeOptions = {}): number {
    const safePurgeOpts = isPlainRecord(purgeOpts) ? (purgeOpts as JobPurgeOptions) : {};
    const statusList = Array.isArray(safePurgeOpts.statuses)
      ? safePurgeOpts.statuses
      : ['completed', 'failed', 'cancelled'];
    const allowed = new Set<JobStatus>(statusList as JobStatus[]);
    const now =
      safePurgeOpts.now !== undefined && Number.isFinite(safePurgeOpts.now)
        ? safePurgeOpts.now
        : Date.now();
    if (safePurgeOpts.maxAgeMs !== undefined && !Number.isFinite(safePurgeOpts.maxAgeMs)) {
      throw new RangeError('Job queue purge maxAgeMs must be a finite number');
    }
    const maxAgeMs =
      safePurgeOpts.maxAgeMs !== undefined ? Math.max(0, safePurgeOpts.maxAgeMs) : undefined;
    let removed = 0;

    for (const [id, job] of Array.from(jobs.entries())) {
      if (!TERMINAL_JOB_STATUSES.has(job.status) || !allowed.has(job.status)) continue;
      if (maxAgeMs !== undefined && now - job.updatedAt < maxAgeMs) continue;
      jobs.delete(id);
      releaseDedupeKey(job);
      removed += 1;
    }
    return removed;
  }

  function start(pollMs = 200) {
    if (timer) return;
    const intervalMs = Math.min(MAX_SAFE_TIMER_MS, normalizePositiveQueueInt(pollMs, 200, 10));
    timer = setInterval(() => {
      void processReady(Date.now());
    }, intervalMs);
  }

  function stop(stopOpts: { abortActive?: boolean } = {}) {
    const safeStopOpts = isPlainRecord(stopOpts) ? (stopOpts as { abortActive?: boolean }) : {};
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (safeStopOpts.abortActive) {
      for (const job of Array.from(jobs.values())) {
        if (job.status === 'active') {
          cancelJob(job.id, 'Queue stopped');
        }
      }
    }
  }

  function getStats() {
    const counts: Record<JobStatus, number> = {
      queued: 0,
      active: 0,
      retrying: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    };
    for (const j of jobs.values()) {
      counts[j.status] += 1;
    }
    return {
      ...counts,
      deadLetters: deadLetters.length,
      activeWorkers: inFlightControllers.size,
      registeredTopics: Array.from(handlers.keys()),
    };
  }

  return {
    register,
    enqueue,
    processReady,
    drain,
    cancelJob,
    retryDeadLetter,
    purge,
    start,
    stop,
    getJob: (id: string) => jobs.get(id),
    listJobs: () => Array.from(jobs.values()),
    getDeadLetters: () => [...deadLetters],
    getStats,
  };
}

function matchCronField(field: string, value: number, min: number, max: number): boolean {
  const parts = field.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    const segments = trimmed.split('/');
    if (segments.length > 2) return false;
    const [rangePart, stepPart] = segments;
    let step = 1;
    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart)) return false;
      step = Number.parseInt(stepPart, 10);
      if (!Number.isSafeInteger(step) || step <= 0) return false;
    }

    if (rangePart === '*') {
      if ((value - min) % step === 0) return true;
      continue;
    }

    if (rangePart.includes('-')) {
      const rangeSegs = rangePart.split('-');
      if (rangeSegs.length !== 2) return false;
      const [loRaw, hiRaw] = rangeSegs;
      if (!/^\d+$/.test(loRaw) || !/^\d+$/.test(hiRaw)) return false;
      const lo = Number.parseInt(loRaw, 10);
      const hi = Number.parseInt(hiRaw, 10);
      if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || lo > hi) return false;
      if (value >= Math.max(min, lo) && value <= Math.min(max, hi) && (value - lo) % step === 0) {
        return true;
      }
      continue;
    }

    if (!/^\d+$/.test(rangePart)) return false;
    const exact = Number.parseInt(rangePart, 10);
    if (!Number.isSafeInteger(exact)) return false;
    if (stepPart !== undefined) {
      if (value >= exact && value <= max && (value - exact) % step === 0) {
        return true;
      }
      continue;
    }
    if (exact === value) {
      return true;
    }
  }
  return false;
}

const CRON_ALIASES: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@hourly': '0 * * * *',
  '@every_minute': '* * * * *',
};

function validateCronFieldSyntax(field: string, expr: string, min: number, max: number): void {
  const parts = field.split(',');
  if (parts.some((p) => !p.trim())) {
    throw new Error(`Invalid cron field "${field}" in expression "${expr}"`);
  }
  for (const raw of parts) {
    const trimmed = raw.trim();
    const segments = trimmed.split('/');
    if (segments.length > 2) {
      throw new Error(`Invalid cron step "${trimmed}" in expression "${expr}"`);
    }
    const [rangePart, stepPart] = segments;
    if (stepPart !== undefined) {
      const stepNum = Number.parseInt(stepPart, 10);
      if (!/^\d+$/.test(stepPart) || !Number.isSafeInteger(stepNum) || stepNum <= 0) {
        throw new Error(`Invalid cron step "${stepPart}" in expression "${expr}"`);
      }
    }
    if (rangePart === '*') continue;
    if (rangePart.includes('-')) {
      const [lo, hi, extra] = rangePart.split('-');
      const loNum = Number(lo);
      const hiNum = Number(hi);
      if (
        extra !== undefined ||
        !/^\d+$/.test(lo) ||
        !/^\d+$/.test(hi) ||
        loNum > hiNum ||
        loNum < min ||
        hiNum > max
      ) {
        throw new Error(`Invalid cron range "${rangePart}" in expression "${expr}"`);
      }
      continue;
    }
    if (!/^\d+$/.test(rangePart)) {
      throw new Error(`Invalid cron value "${rangePart}" in expression "${expr}"`);
    }
    const num = Number.parseInt(rangePart, 10);
    if (num < min || num > max) {
      throw new Error(`Cron value "${rangePart}" out of range [${min}..${max}] in expression "${expr}"`);
    }
  }
}

export function matchesCronExpression(expr: string, date: Date): boolean {
  if (typeof expr !== 'string') {
    throw new Error(`Invalid 5-field cron expression "${String(expr)}"`);
  }
  const trimmed = expr.trim();
  const normalized = own.call(CRON_ALIASES, trimmed) ? CRON_ALIASES[trimmed] : trimmed;
  const fields = normalized.split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(`Invalid 5-field cron expression "${expr}"`);
  }
  const bounds: Array<[number, number]> = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 6],
  ];
  for (let i = 0; i < fields.length; i++) {
    validateCronFieldSyntax(fields[i], expr, bounds[i][0], bounds[i][1]);
  }
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    return false;
  }

  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields;
  return (
    matchCronField(minute, date.getUTCMinutes(), 0, 59) &&
    matchCronField(hour, date.getUTCHours(), 0, 23) &&
    matchCronField(dayOfMonth, date.getUTCDate(), 1, 31) &&
    matchCronField(month, date.getUTCMonth() + 1, 1, 12) &&
    matchCronField(dayOfWeek, date.getUTCDay(), 0, 6)
  );
}

export interface ScheduledTaskInfo {
  name: string;
  schedule: string;
  runCount: number;
  lastRunAt: number | null;
  running: boolean;
  paused: boolean;
  lastStatus: 'idle' | 'ok' | 'error';
  lastError?: string;
}

export interface SchedulerOptions {
  onError?: (taskName: string, error: unknown) => void;
}

interface InternalTask {
  name: string;
  scheduleLabel: string;
  cronExpr: string | null;
  intervalMs: number | null;
  lastBucketKey: string | null;
  lastRunAt: number | null;
  runCount: number;
  running: boolean;
  paused: boolean;
  lastStatus: 'idle' | 'ok' | 'error';
  lastError?: string;
  handler: (now: Date) => Promise<void> | void;
}

export function createScheduler(options: SchedulerOptions = {}) {
  const safeOptions = isPlainRecord(options) ? (options as SchedulerOptions) : {};
  const tasks = new Map<string, InternalTask>();
  let timer: ReturnType<typeof setInterval> | null = null;

  function schedule(
    name: string,
    cronOrMs: string | number,
    handler: (now: Date) => Promise<void> | void
  ) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) {
      throw new Error('Scheduled task name must be non-empty');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('Scheduled task handler must be a function');
    }
    const isCron = typeof cronOrMs === 'string';
    if (isCron) {
      matchesCronExpression(cronOrMs, new Date());
    } else if (typeof cronOrMs !== 'number' || !Number.isFinite(cronOrMs) || cronOrMs <= 0) {
      throw new Error(`Invalid scheduler intervalMs: ${String(cronOrMs)}`);
    }
    const intervalMs = isCron ? null : Math.max(10, Math.floor(cronOrMs));
    tasks.set(cleanName, {
      name: cleanName,
      scheduleLabel: isCron ? cronOrMs : `every ${intervalMs}ms`,
      cronExpr: isCron ? cronOrMs : null,
      intervalMs,
      lastBucketKey: null,
      lastRunAt: null,
      runCount: 0,
      running: false,
      paused: false,
      lastStatus: 'idle',
      handler,
    });
  }

  function unschedule(name: string): boolean {
    return tasks.delete(name);
  }

  function pause(name: string): boolean {
    const task = tasks.get(name);
    if (!task) return false;
    task.paused = true;
    return true;
  }

  function resume(name: string): boolean {
    const task = tasks.get(name);
    if (!task) return false;
    task.paused = false;
    return true;
  }

  async function executeTask(task: InternalTask, now: Date): Promise<boolean> {
    if (task.running) return false;
    const nowMs = now.getTime();
    task.running = true;
    try {
      await task.handler(now);
      task.runCount += 1;
      task.lastRunAt = nowMs;
      task.lastStatus = 'ok';
      task.lastError = undefined;
      return true;
    } catch (err) {
      task.lastRunAt = nowMs;
      task.lastStatus = 'error';
      task.lastError = err instanceof Error ? err.message : String(err);
      try {
        if (typeof safeOptions.onError === 'function') {
          safeOptions.onError(task.name, err);
        }
      } catch {
        // Isolate observer failures so remaining scheduled tasks still execute
      }
      return false;
    } finally {
      task.running = false;
    }
  }

  async function runNow(name: string, now: Date = new Date()): Promise<boolean> {
    const nowMs = now instanceof Date ? now.getTime() : Number.NaN;
    if (!Number.isFinite(nowMs)) {
      throw new Error('Scheduler runNow received an invalid Date');
    }
    const task = tasks.get(name);
    if (!task || task.running) return false;
    return executeTask(task, now);
  }

  async function tick(now: Date = new Date()): Promise<string[]> {
    const nowMs = now instanceof Date ? now.getTime() : Number.NaN;
    if (!Number.isFinite(nowMs)) {
      throw new Error('Scheduler tick received an invalid Date');
    }
    const triggered: string[] = [];
    const minuteBucket = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}-${now.getUTCHours()}-${now.getUTCMinutes()}`;

    for (const task of Array.from(tasks.values())) {
      if (tasks.get(task.name) !== task || task.running || task.paused) continue;

      let shouldRun = false;
      if (task.cronExpr) {
        if (task.lastBucketKey !== minuteBucket && matchesCronExpression(task.cronExpr, now)) {
          shouldRun = true;
          task.lastBucketKey = minuteBucket;
        }
      } else if (task.intervalMs !== null) {
        if (task.lastRunAt === null || nowMs - task.lastRunAt >= task.intervalMs) {
          shouldRun = true;
        }
      }

      if (!shouldRun) continue;

      await executeTask(task, now);
      triggered.push(task.name);
    }

    return triggered;
  }

  function start(pollMs = 1000) {
    if (timer) return;
    const cleanPollMs = Math.min(MAX_SAFE_TIMER_MS, normalizePositiveQueueInt(pollMs, 1000, 10));
    timer = setInterval(() => {
      void tick(new Date());
    }, cleanPollMs);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function listTasks(): ScheduledTaskInfo[] {
    return Array.from(tasks.values()).map((t) => ({
      name: t.name,
      schedule: t.scheduleLabel,
      runCount: t.runCount,
      lastRunAt: t.lastRunAt,
      running: t.running,
      paused: t.paused,
      lastStatus: t.lastStatus,
      ...(t.lastError ? { lastError: t.lastError } : {}),
    }));
  }

  return {
    schedule,
    unschedule,
    pause,
    resume,
    runNow,
    tick,
    start,
    stop,
    listTasks,
  };
}
