export type EventListenerFn<T> = (payload: T) => void | Promise<void>;

export interface EventBusTrace<TEvents extends Record<string, unknown>> {
  event: keyof TEvents;
  payload: TEvents[keyof TEvents];
  timestamp: number;
  listenersInvoked: number;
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

    for (const anyFn of anyListeners) {
      await anyFn(trace);
    }

    return invoked;
  }

  return {
    on,
    once,
    onAny,
    emit,
    listenerCount: <K extends keyof TEvents>(event: K) => listeners.get(event)?.size ?? 0,
    getEmittedCount: () => emittedCount,
    clear: () => {
      listeners.clear();
      anyListeners.clear();
    },
  };
}

export type JobStatus = 'queued' | 'active' | 'retrying' | 'completed' | 'failed';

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
  lastError?: string;
  result?: unknown;
}

export interface JobQueueOptions {
  concurrency?: number;
  defaultMaxRetries?: number;
  baseBackoffMs?: number;
  maxDeadLetters?: number;
}

export function createJobQueue(options: JobQueueOptions = {}) {
  const concurrency = Math.max(1, options.concurrency ?? 4);
  const defaultMaxRetries = Math.max(0, options.defaultMaxRetries ?? 2);
  const baseBackoffMs = Math.max(1, options.baseBackoffMs ?? 25);
  const maxDeadLetters = Math.max(1, options.maxDeadLetters ?? 50);

  const handlers = new Map<string, (payload: unknown, job: JobRecord<unknown>) => Promise<unknown> | unknown>();
  const jobs = new Map<string, JobRecord>();
  const deadLetters: JobRecord[] = [];
  let seq = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  function register<TPayload = unknown>(
    topic: string,
    handler: (payload: TPayload, job: JobRecord<TPayload>) => Promise<unknown> | unknown
  ) {
    handlers.set(topic, (payload, job) => handler(payload as TPayload, job as JobRecord<TPayload>));
  }

  function enqueue<TPayload = unknown>(
    topic: string,
    payload: TPayload,
    jobOptions: { maxRetries?: number; delayMs?: number; priority?: number } = {}
  ): JobRecord<TPayload> {
    const now = Date.now();
    const record: JobRecord<TPayload> = {
      id: `job_${++seq}_${now.toString(36)}`,
      topic,
      payload,
      status: 'queued',
      attempts: 0,
      maxRetries: jobOptions.maxRetries ?? defaultMaxRetries,
      priority: jobOptions.priority ?? 0,
      availableAt: now + (jobOptions.delayMs ?? 0),
      createdAt: now,
      updatedAt: now,
    };
    jobs.set(record.id, record);
    return record;
  }

  async function executeSingleJob(job: JobRecord): Promise<void> {
    const handler = handlers.get(job.topic);
    job.attempts += 1;
    job.status = 'active';
    job.updatedAt = Date.now();

    if (!handler) {
      job.status = 'failed';
      job.lastError = `No worker handler registered for topic "${job.topic}"`;
      pushDeadLetter(job);
      return;
    }

    try {
      const output = await handler(job.payload, job);
      job.result = output;
      job.status = 'completed';
      job.updatedAt = Date.now();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      job.lastError = msg;
      job.updatedAt = Date.now();
      if (job.attempts <= job.maxRetries) {
        const delay = baseBackoffMs * Math.pow(2, job.attempts - 1);
        job.availableAt = Date.now() + delay;
        job.status = 'retrying';
      } else {
        job.status = 'failed';
        pushDeadLetter(job);
      }
    }
  }

  function pushDeadLetter(job: JobRecord) {
    deadLetters.unshift({ ...job });
    if (deadLetters.length > maxDeadLetters) {
      deadLetters.pop();
    }
  }

  async function processReady(now = Date.now()): Promise<number> {
    const ready = Array.from(jobs.values())
      .filter((j) => (j.status === 'queued' || j.status === 'retrying') && j.availableAt <= now)
      .sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);

    let processed = 0;
    for (let i = 0; i < ready.length; i += concurrency) {
      const batchSlice = ready.slice(i, i + concurrency);
      await Promise.all(batchSlice.map((job) => executeSingleJob(job)));
      processed += batchSlice.length;
    }
    return processed;
  }

  async function drain(now = Date.now()): Promise<number> {
    let totalProcessed = 0;
    let simulatedClock = now;
    // Step through pending retries cleanly up to a bounded iteration cap
    for (let round = 0; round < 20; round++) {
      const pending = Array.from(jobs.values()).filter(
        (j) => j.status === 'queued' || j.status === 'retrying'
      );
      if (pending.length === 0) break;
      const earliest = Math.min(...pending.map((j) => j.availableAt));
      simulatedClock = Math.max(simulatedClock, earliest);
      const count = await processReady(simulatedClock);
      totalProcessed += count;
      if (count === 0) break;
    }
    return totalProcessed;
  }

  function retryDeadLetter(jobId: string): boolean {
    const idx = deadLetters.findIndex((d) => d.id === jobId);
    if (idx === -1) return false;
    deadLetters.splice(idx, 1);
    const job = jobs.get(jobId);
    if (!job) return false;
    job.attempts = 0;
    job.status = 'queued';
    job.availableAt = Date.now();
    job.lastError = undefined;
    job.updatedAt = Date.now();
    return true;
  }

  function start(pollMs = 200) {
    if (timer) return;
    timer = setInterval(() => {
      void processReady(Date.now());
    }, pollMs);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function getStats() {
    const counts: Record<JobStatus, number> = {
      queued: 0,
      active: 0,
      retrying: 0,
      completed: 0,
      failed: 0,
    };
    for (const j of jobs.values()) {
      counts[j.status] += 1;
    }
    return {
      ...counts,
      deadLetters: deadLetters.length,
      registeredTopics: Array.from(handlers.keys()),
    };
  }

  return {
    register,
    enqueue,
    processReady,
    drain,
    retryDeadLetter,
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

    const [rangePart, stepPart] = trimmed.split('/');
    const step = stepPart ? Math.max(1, Number.parseInt(stepPart, 10)) : 1;
    if (Number.isNaN(step)) return false;

    if (rangePart === '*') {
      if ((value - min) % step === 0) return true;
      continue;
    }

    if (rangePart.includes('-')) {
      const [loRaw, hiRaw] = rangePart.split('-');
      const lo = Number.parseInt(loRaw, 10);
      const hi = Number.parseInt(hiRaw, 10);
      if (Number.isNaN(lo) || Number.isNaN(hi)) return false;
      if (value >= Math.max(min, lo) && value <= Math.min(max, hi) && (value - lo) % step === 0) {
        return true;
      }
      continue;
    }

    const exact = Number.parseInt(rangePart, 10);
    if (!Number.isNaN(exact) && exact === value) {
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

export function matchesCronExpression(expr: string, date: Date): boolean {
  const normalized = CRON_ALIASES[expr.trim()] ?? expr.trim();
  const fields = normalized.split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(`Invalid 5-field cron expression "${expr}"`);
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
  handler: (now: Date) => Promise<void> | void;
}

export function createScheduler() {
  const tasks = new Map<string, InternalTask>();
  let timer: ReturnType<typeof setInterval> | null = null;

  function schedule(
    name: string,
    cronOrMs: string | number,
    handler: (now: Date) => Promise<void> | void
  ) {
    const isCron = typeof cronOrMs === 'string';
    if (isCron) {
      // Validate syntax immediately
      matchesCronExpression(cronOrMs, new Date());
    }
    tasks.set(name, {
      name,
      scheduleLabel: isCron ? cronOrMs : `every ${cronOrMs}ms`,
      cronExpr: isCron ? cronOrMs : null,
      intervalMs: isCron ? null : Math.max(10, cronOrMs),
      lastBucketKey: null,
      lastRunAt: null,
      runCount: 0,
      running: false,
      handler,
    });
  }

  async function tick(now: Date = new Date()): Promise<string[]> {
    const triggered: string[] = [];
    const nowMs = now.getTime();
    const minuteBucket = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}-${now.getUTCHours()}-${now.getUTCMinutes()}`;

    for (const task of tasks.values()) {
      if (task.running) continue;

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

      task.running = true;
      try {
        await task.handler(now);
        task.runCount += 1;
        task.lastRunAt = nowMs;
        triggered.push(task.name);
      } finally {
        task.running = false;
      }
    }

    return triggered;
  }

  function start(pollMs = 1000) {
    if (timer) return;
    timer = setInterval(() => {
      void tick(new Date());
    }, pollMs);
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
    }));
  }

  return {
    schedule,
    tick,
    start,
    stop,
    listTasks,
  };
}
