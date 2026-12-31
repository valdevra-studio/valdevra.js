import { UNSAFE_KEYS } from './htmlInternals.ts';
import { bindAbortSignal, formatErrorMessage, isPlainObject as isPlainRecord, MAX_SAFE_TIMER_MS, sanitizeFiniteInt, setOwn } from './runtimeInternals.ts';

export type WorkflowStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface WorkflowEventRecord {
  seq: number;
  timestamp: string;
  runId: string;
  type:
    | 'workflow:start'
    | 'workflow:checkpoint'
    | 'workflow:complete'
    | 'workflow:cancelled'
    | 'workflow:error'
    | 'step:start'
    | 'step:skip'
    | 'step:retry'
    | 'step:complete'
    | 'step:error';
  stepId?: string;
  attempt?: number;
  durationMs?: number;
  detail?: string;
}

export interface WorkflowStepContext<TState extends Record<string, unknown>> {
  readonly runId: string;
  readonly state: TState;
  readonly signal: AbortSignal;
  readonly events: readonly WorkflowEventRecord[];
  stop(reason?: string): void;
  recordEvent(type: WorkflowEventRecord['type'], detail?: string): void;
}

export interface WorkflowStepDefinition<TState extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  name?: string;
  dependsOn?: string[];
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  when?: (ctx: WorkflowStepContext<TState>) => boolean | Promise<boolean>;
  run: (ctx: WorkflowStepContext<TState>) => Promise<Partial<TState> | void> | Partial<TState> | void;
}

export interface WorkflowCheckpoint<TState extends Record<string, unknown> = Record<string, unknown>> {
  runId: string;
  workflowName: string;
  status: WorkflowStatus;
  completedStepIds: string[];
  skippedStepIds: string[];
  state: TState;
  events: WorkflowEventRecord[];
  updatedAt: string;
  error?: string;
}

export interface WorkflowCheckpointStore<TState extends Record<string, unknown> = Record<string, unknown>> {
  get(runId: string): Promise<WorkflowCheckpoint<TState> | null> | WorkflowCheckpoint<TState> | null;
  save(checkpoint: WorkflowCheckpoint<TState>): Promise<void> | void;
  delete?(runId: string): Promise<boolean> | boolean;
}

export class ValdevraWorkflowError extends Error {
  readonly code: string;
  readonly stepId?: string;

  constructor(code: string, message: string, stepId?: string) {
    super(message);
    this.name = 'ValdevraWorkflowError';
    this.code = code;
    this.stepId = stepId;
  }
}

function assertValidStep<TState extends Record<string, unknown>>(
  step: unknown
): asserts step is WorkflowStepDefinition<TState> {
  if (!isPlainRecord(step)) {
    throw new ValdevraWorkflowError('INVALID_STEP', 'Workflow step must be an object');
  }
  if (typeof step.id !== 'string' || !step.id.trim()) {
    throw new ValdevraWorkflowError('INVALID_STEP', 'Workflow step id must be non-empty');
  }
  if (typeof step.run !== 'function') {
    throw new ValdevraWorkflowError('INVALID_STEP', `Workflow step "${step.id}" must provide a run() function`, step.id);
  }
}

export function defineWorkflowStep<TState extends Record<string, unknown> = Record<string, unknown>>(
  step: WorkflowStepDefinition<TState>
): WorkflowStepDefinition<TState> {
  assertValidStep<TState>(step);
  return step;
}

export function createMemoryCheckpointStore<
  TState extends Record<string, unknown> = Record<string, unknown>
>(): WorkflowCheckpointStore<TState> {
  const store = new Map<string, WorkflowCheckpoint<TState>>();
  return {
    get: (runId) => {
      const hit = store.get(runId);
      return hit ? structuredClone(hit) : null;
    },
    save: (checkpoint) => {
      store.set(checkpoint.runId, structuredClone(checkpoint));
    },
    delete: (runId) => store.delete(runId),
  };
}



function cloneWorkflowState<TState extends Record<string, unknown>>(initialState: TState): TState {
  if (!isPlainRecord(initialState)) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'Workflow initialState must be a plain object');
  }
  try {
    return structuredClone(initialState);
  } catch (err) {
    throw new ValdevraWorkflowError(
      'INVALID_WORKFLOW',
      `Workflow initialState must be structured-cloneable: ${formatErrorMessage(err)}`
    );
  }
}

function clampWorkflowTimerMs(ms: number): number {
  return Number.isFinite(ms) ? Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(ms))) : MAX_SAFE_TIMER_MS;
}

async function runWithTimeoutAndAbort<T>(
  fn: () => Promise<T>,
  timeoutMs: number | undefined,
  signal: AbortSignal,
  stepId: string
): Promise<T> {
  if (signal.aborted) {
    throw new ValdevraWorkflowError('WORKFLOW_CANCELLED', `Workflow cancelled before step "${stepId}"`, stepId);
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unbindAbort: (() => void) | undefined;

    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      unbindAbort?.();
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new ValdevraWorkflowError('WORKFLOW_CANCELLED', `Step "${stepId}" aborted`, stepId));
    };

    unbindAbort = bindAbortSignal(signal, onAbort);
    if (settled) return;

    if (timeoutMs !== undefined && timeoutMs > 0) {
      const safeTimeout = clampWorkflowTimerMs(timeoutMs);
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new ValdevraWorkflowError('STEP_TIMEOUT', `Step "${stepId}" timed out after ${safeTimeout}ms`, stepId));
      }, safeTimeout);
    }

    try {
      Promise.resolve(fn()).then(
        (val) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(val);
        },
        (err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        }
      );
    } catch (err) {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    }
  });
}

function assignSafeStatePatch<TState extends Record<string, unknown>>(
  target: TState,
  patch: unknown
): void {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return;
  for (const [key, val] of Object.entries(patch)) {
    if (UNSAFE_KEYS.has(key)) continue;
    setOwn(target, key, val);
  }
}

function linkAbortSignal(source: AbortSignal | undefined, controller: AbortController): () => void {
  return bindAbortSignal(source, () => controller.abort()) ?? (() => {});
}

function sleepWithAbort(ms: number, signal: AbortSignal, stepId: string): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new ValdevraWorkflowError('WORKFLOW_CANCELLED', `Step "${stepId}" aborted`, stepId));
  }
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unbindAbort: (() => void) | undefined;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      reject(new ValdevraWorkflowError('WORKFLOW_CANCELLED', `Step "${stepId}" aborted`, stepId));
    };
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unbindAbort?.();
      resolve();
    }, clampWorkflowTimerMs(ms));
    unbindAbort = bindAbortSignal(signal, onAbort);
  });
}

const normalizePositiveInt = (raw: number | undefined, fallback: number): number =>
  sanitizeFiniteInt(raw, fallback, 1);

const normalizeNonNegativeInt = (raw: number | undefined, fallback: number): number =>
  sanitizeFiniteInt(raw, fallback, 0);

async function executeStepWithRetry<TState extends Record<string, unknown>>(
  step: WorkflowStepDefinition<TState>,
  ctx: WorkflowStepContext<TState>,
  emit: (type: WorkflowEventRecord['type'], extra?: Partial<WorkflowEventRecord>) => void
): Promise<'completed' | 'skipped'> {
  assertValidStep<TState>(step);
  if (ctx.signal.aborted) {
    throw new ValdevraWorkflowError('WORKFLOW_CANCELLED', `Workflow cancelled before "${step.id}"`, step.id);
  }
  if (step.when) {
    const shouldRun = await step.when(ctx);
    if (!shouldRun) {
      emit('step:skip', { stepId: step.id, detail: 'Condition returned false' });
      return 'skipped';
    }
  }

  const maxAttempts = normalizeNonNegativeInt(step.retries, 0) + 1;
  const rawDelay = step.retryDelayMs ?? 10;
  const baseDelayMs = Number.isFinite(rawDelay) ? Math.max(1, rawDelay) : 10;
  const stepTimeoutMs =
    step.timeoutMs !== undefined && Number.isFinite(step.timeoutMs) && step.timeoutMs > 0
      ? step.timeoutMs
      : undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (ctx.signal.aborted) {
      throw new ValdevraWorkflowError('WORKFLOW_CANCELLED', `Workflow cancelled during "${step.id}"`, step.id);
    }

    const startPerf = performance.now();
    emit('step:start', { stepId: step.id, attempt });
    try {
      const patch = await runWithTimeoutAndAbort(
        () => Promise.resolve(step.run(ctx)),
        stepTimeoutMs,
        ctx.signal,
        step.id
      );
      assignSafeStatePatch(ctx.state, patch);
      emit('step:complete', {
        stepId: step.id,
        attempt,
        durationMs: Number((performance.now() - startPerf).toFixed(3)),
      });
      return 'completed';
    } catch (err) {
      if (err instanceof ValdevraWorkflowError && err.code === 'WORKFLOW_CANCELLED') {
        throw err;
      }
      if (attempt < maxAttempts) {
        emit('step:retry', {
          stepId: step.id,
          attempt,
          detail: formatErrorMessage(err),
        });
        const rawWait = baseDelayMs * Math.pow(2, attempt - 1);
        const safeWait = Number.isFinite(rawWait)
          ? Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(rawWait)))
          : MAX_SAFE_TIMER_MS;
        await sleepWithAbort(safeWait, ctx.signal, step.id);
      } else {
        emit('step:error', {
          stepId: step.id,
          attempt,
          durationMs: Number((performance.now() - startPerf).toFixed(3)),
          detail: formatErrorMessage(err),
        });
        throw err;
      }
    }
  }
  return 'completed';
}

function makeInternalContext<TState extends Record<string, unknown>>(
  runId: string,
  state: TState,
  controller: AbortController,
  events: WorkflowEventRecord[]
) {
  let seq = events.length;
  let stoppedReason: string | null = null;

  const emit = (type: WorkflowEventRecord['type'], extra: Partial<WorkflowEventRecord> = {}) => {
    events.push({
      seq: ++seq,
      timestamp: new Date().toISOString(),
      runId,
      type,
      ...extra,
    });
  };

  const ctx: WorkflowStepContext<TState> = {
    runId,
    state,
    signal: controller.signal,
    events,
    stop: (reason = 'Stopped early') => {
      stoppedReason = reason;
    },
    recordEvent: (type, detail) => {
      emit(type, { detail });
    },
  };

  return {
    ctx,
    emit,
    isStopped: () => stoppedReason !== null,
    getStopReason: () => stoppedReason,
  };
}

export async function runSequential<TState extends Record<string, unknown>>(
  steps: Array<WorkflowStepDefinition<TState>>,
  initialState: TState,
  options: { runId?: string; signal?: AbortSignal } = {}
): Promise<WorkflowCheckpoint<TState>> {
  if (!Array.isArray(steps)) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'Workflow steps must be an array');
  }
  const safeOptions = isPlainRecord(options) ? (options as { runId?: string; signal?: AbortSignal }) : {};
  const runId =
    typeof safeOptions.runId === 'string' && safeOptions.runId.trim()
      ? safeOptions.runId
      : `wf_seq_${Date.now().toString(36)}`;
  const state = cloneWorkflowState(initialState);
  const events: WorkflowEventRecord[] = [];
  const controller = new AbortController();
  const unlinkSignal = linkAbortSignal(safeOptions.signal, controller);

  const { ctx, emit, isStopped } = makeInternalContext(runId, state, controller, events);
  const completedStepIds: string[] = [];
  const skippedStepIds: string[] = [];
  emit('workflow:start');

  try {
    for (const step of steps) {
      if (isStopped()) break;
      const outcome = await executeStepWithRetry(step, ctx, emit);
      if (outcome === 'skipped') skippedStepIds.push(step.id);
      else completedStepIds.push(step.id);
    }
    if (!isStopped() && controller.signal.aborted) {
      throw new ValdevraWorkflowError('WORKFLOW_CANCELLED', 'Workflow execution cancelled');
    }
    emit('workflow:complete');
    return {
      runId,
      workflowName: 'sequential',
      status: 'completed',
      completedStepIds,
      skippedStepIds,
      state,
      events,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    const cancelled = err instanceof ValdevraWorkflowError && err.code === 'WORKFLOW_CANCELLED';
    emit(cancelled ? 'workflow:cancelled' : 'workflow:error', {
      detail: formatErrorMessage(err),
    });
    return {
      runId,
      workflowName: 'sequential',
      status: cancelled ? 'cancelled' : 'failed',
      completedStepIds,
      skippedStepIds,
      state,
      events,
      updatedAt: new Date().toISOString(),
      error: formatErrorMessage(err),
    };
  } finally {
    unlinkSignal();
  }
}

export async function runParallel<TState extends Record<string, unknown>>(
  steps: Array<WorkflowStepDefinition<TState>>,
  initialState: TState,
  options: { runId?: string; concurrency?: number; failFast?: boolean; signal?: AbortSignal } = {}
): Promise<WorkflowCheckpoint<TState>> {
  if (!Array.isArray(steps)) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'Workflow steps must be an array');
  }
  const safeOptions = isPlainRecord(options)
    ? (options as { runId?: string; concurrency?: number; failFast?: boolean; signal?: AbortSignal })
    : {};
  const runId =
    typeof safeOptions.runId === 'string' && safeOptions.runId.trim()
      ? safeOptions.runId
      : `wf_par_${Date.now().toString(36)}`;
  const concurrency = normalizePositiveInt(safeOptions.concurrency, Math.max(1, steps.length));
  const failFast = safeOptions.failFast ?? true;
  const state = cloneWorkflowState(initialState);
  const events: WorkflowEventRecord[] = [];
  const controller = new AbortController();
  const unlinkSignal = linkAbortSignal(safeOptions.signal, controller);

  const { ctx, emit } = makeInternalContext(runId, state, controller, events);
  const completedStepIds: string[] = [];
  const skippedStepIds: string[] = [];
  let firstError: unknown = null;
  emit('workflow:start');

  let cursor = 0;
  async function worker() {
    while (cursor < steps.length) {
      if (failFast && firstError) return;
      if (controller.signal.aborted) return;
      const idx = cursor++;
      const step = steps[idx];
      if (!step) return;
      try {
        const outcome = await executeStepWithRetry(step, ctx, emit);
        if (outcome === 'skipped') skippedStepIds.push(step.id);
        else completedStepIds.push(step.id);
      } catch (err) {
        if (!firstError) firstError = err;
        if (failFast) controller.abort();
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, steps.length)) }, () => worker()));

    if (!firstError && controller.signal.aborted) {
      firstError = new ValdevraWorkflowError('WORKFLOW_CANCELLED', 'Workflow execution cancelled');
    }

    if (firstError) {
      const cancelled =
        firstError instanceof ValdevraWorkflowError && firstError.code === 'WORKFLOW_CANCELLED';
      emit(cancelled ? 'workflow:cancelled' : 'workflow:error', {
        detail: formatErrorMessage(firstError),
      });
      return {
        runId,
        workflowName: 'parallel',
        status: cancelled ? 'cancelled' : 'failed',
        completedStepIds,
        skippedStepIds,
        state,
        events,
        updatedAt: new Date().toISOString(),
        error: formatErrorMessage(firstError),
      };
    }

    emit('workflow:complete');
    return {
      runId,
      workflowName: 'parallel',
      status: 'completed',
      completedStepIds,
      skippedStepIds,
      state,
      events,
      updatedAt: new Date().toISOString(),
    };
  } finally {
    unlinkSignal();
  }
}

export async function runLoop<TState extends Record<string, unknown>>(
  options: {
    name: string;
    step: WorkflowStepDefinition<TState>;
    until: (state: TState, iteration: number) => boolean | Promise<boolean>;
    maxIterations?: number;
    runId?: string;
    signal?: AbortSignal;
  },
  initialState: TState
): Promise<WorkflowCheckpoint<TState> & { iterations: number }> {
  if (!isPlainRecord(options)) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'runLoop requires an options object');
  }
  assertValidStep<TState>(options.step);
  if (typeof options.until !== 'function') {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'runLoop requires an until() predicate function');
  }
  const workflowName = typeof options.name === 'string' && options.name.trim() ? options.name : 'loop';
  const maxIterations = normalizePositiveInt(options.maxIterations, 10);
  const runId =
    typeof options.runId === 'string' && options.runId.trim()
      ? options.runId
      : `wf_loop_${Date.now().toString(36)}`;
  const state = cloneWorkflowState(initialState);
  const events: WorkflowEventRecord[] = [];
  const controller = new AbortController();
  const unlinkSignal = linkAbortSignal(options.signal, controller);

  const { ctx, emit, isStopped } = makeInternalContext(runId, state, controller, events);
  const completedStepIds: string[] = [];
  const skippedStepIds: string[] = [];
  let iterations = 0;
  emit('workflow:start');

  try {
    for (let i = 1; i <= maxIterations; i++) {
      if (isStopped()) break;
      iterations = i;
      const outcome = await executeStepWithRetry(options.step, ctx, emit);
      if (outcome === 'skipped') skippedStepIds.push(`${options.step.id}#${i}`);
      else completedStepIds.push(`${options.step.id}#${i}`);
      if (await options.until(state, i)) break;
    }
    if (!isStopped() && controller.signal.aborted) {
      throw new ValdevraWorkflowError('WORKFLOW_CANCELLED', 'Workflow execution cancelled');
    }
    emit('workflow:complete');
    return {
      runId,
      workflowName,
      status: 'completed',
      completedStepIds,
      skippedStepIds,
      state,
      events,
      updatedAt: new Date().toISOString(),
      iterations,
    };
  } catch (err) {
    const cancelled = err instanceof ValdevraWorkflowError && err.code === 'WORKFLOW_CANCELLED';
    emit(cancelled ? 'workflow:cancelled' : 'workflow:error', {
      detail: formatErrorMessage(err),
    });
    return {
      runId,
      workflowName,
      status: cancelled ? 'cancelled' : 'failed',
      completedStepIds,
      skippedStepIds,
      state,
      events,
      updatedAt: new Date().toISOString(),
      error: formatErrorMessage(err),
      iterations,
    };
  } finally {
    unlinkSignal();
  }
}

export async function runBranch<TState extends Record<string, unknown>>(
  branches: Array<{
    when: (state: TState) => boolean | Promise<boolean>;
    step: WorkflowStepDefinition<TState>;
  }>,
  initialState: TState,
  options: { fallback?: WorkflowStepDefinition<TState>; runId?: string; signal?: AbortSignal } = {}
): Promise<WorkflowCheckpoint<TState>> {
  if (!Array.isArray(branches)) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'runBranch branches must be an array');
  }
  const clonedBaseState = cloneWorkflowState(initialState);
  const safeOptions = isPlainRecord(options)
    ? (options as { fallback?: WorkflowStepDefinition<TState>; runId?: string; signal?: AbortSignal })
    : {};
  const runId =
    typeof safeOptions.runId === 'string' && safeOptions.runId.trim()
      ? safeOptions.runId
      : `wf_br_${Date.now().toString(36)}`;
  const buildCancelled = (detail: string): WorkflowCheckpoint<TState> => ({
    runId,
    workflowName: 'branch',
    status: 'cancelled',
    completedStepIds: [],
    skippedStepIds: [],
    state: cloneWorkflowState(clonedBaseState),
    events: [
      {
        seq: 1,
        timestamp: new Date().toISOString(),
        runId,
        type: 'workflow:cancelled',
        detail,
      },
    ],
    updatedAt: new Date().toISOString(),
    error: detail,
  });
  if (safeOptions.signal?.aborted) {
    return buildCancelled('Workflow branch cancelled before evaluation');
  }
  try {
    for (const branch of branches) {
      if (!isPlainRecord(branch) || typeof branch.when !== 'function') {
        throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'Each branch must define a when() predicate and step');
      }
      if (safeOptions.signal?.aborted) {
        return buildCancelled('Workflow branch cancelled during evaluation');
      }
      const matched = await branch.when(initialState);
      if (safeOptions.signal?.aborted) {
        return buildCancelled('Workflow branch cancelled during evaluation');
      }
      if (matched) {
        return await runSequential([branch.step], initialState, { ...safeOptions, runId });
      }
    }
    if (safeOptions.fallback) {
      return await runSequential([safeOptions.fallback], initialState, { ...safeOptions, runId });
    }
    return await runSequential([], initialState, { ...safeOptions, runId });
  } catch (err) {
    const cancelled = err instanceof ValdevraWorkflowError && err.code === 'WORKFLOW_CANCELLED';
    const msg = formatErrorMessage(err);
    if (cancelled) return buildCancelled(msg);
    return {
      runId,
      workflowName: 'branch',
      status: 'failed',
      completedStepIds: [],
      skippedStepIds: [],
      state: cloneWorkflowState(clonedBaseState),
      events: [
        {
          seq: 1,
          timestamp: new Date().toISOString(),
          runId,
          type: 'workflow:error',
          detail: msg,
        },
      ],
      updatedAt: new Date().toISOString(),
      error: msg,
    };
  }
}

export function createWorkflowEngine<TState extends Record<string, unknown>>(options: {
  name: string;
  steps: Array<WorkflowStepDefinition<TState>>;
  concurrency?: number;
  checkpointStore?: WorkflowCheckpointStore<TState>;
}) {
  if (!isPlainRecord(options)) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'createWorkflowEngine requires an options object');
  }
  if (typeof options.name !== 'string' || !options.name.trim()) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'createWorkflowEngine requires a non-empty name');
  }
  if (!Array.isArray(options.steps)) {
    throw new ValdevraWorkflowError('INVALID_WORKFLOW', 'createWorkflowEngine requires a steps array');
  }
  const stepMap = new Map<string, WorkflowStepDefinition<TState>>();
  for (const step of options.steps) {
    assertValidStep<TState>(step);
    if (stepMap.has(step.id)) {
      throw new ValdevraWorkflowError('DUPLICATE_STEP', `Duplicate workflow step id "${step.id}"`, step.id);
    }
    stepMap.set(step.id, step);
  }

  // Validate DAG (detect missing dependencies and cycles)
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function validateDag(id: string, stack: string[]) {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new ValdevraWorkflowError(
        'WORKFLOW_CYCLE',
        `Circular workflow dependency: ${[...stack, id].join(' -> ')}`,
        id
      );
    }
    const step = stepMap.get(id);
    if (!step) {
      throw new ValdevraWorkflowError('MISSING_DEPENDENCY', `Missing workflow dependency "${id}"`, id);
    }
    visiting.add(id);
    const deps = Array.isArray(step.dependsOn) ? step.dependsOn : [];
    for (const dep of deps) {
      validateDag(dep, [...stack, id]);
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of stepMap.keys()) {
    validateDag(id, []);
  }

  const checkpointStore = options.checkpointStore ?? createMemoryCheckpointStore<TState>();
  const concurrency = normalizePositiveInt(options.concurrency, 4);

  async function executeGraph(
    runId: string,
    state: TState,
    alreadyDone: Set<string>,
    completedStepIds: string[],
    skippedStepIds: string[],
    events: WorkflowEventRecord[],
    signal?: AbortSignal
  ): Promise<WorkflowCheckpoint<TState>> {
    const controller = new AbortController();
    const unlinkSignal = linkAbortSignal(signal, controller);
    const { ctx, emit, isStopped } = makeInternalContext(runId, state, controller, events);
    emit('workflow:start');

    const remaining = new Set(Array.from(stepMap.keys()).filter((id) => !alreadyDone.has(id)));
    let failedErr: unknown = null;

    try {
      while (remaining.size > 0 && !failedErr && !isStopped() && !controller.signal.aborted) {
        const ready = Array.from(remaining)
          .map((id) => stepMap.get(id)!)
          .filter((s) => (Array.isArray(s.dependsOn) ? s.dependsOn : []).every((d) => alreadyDone.has(d)));

        if (ready.length === 0) break;

        const batch = ready.slice(0, concurrency);
        await Promise.all(
          batch.map(async (step) => {
            remaining.delete(step.id);
            try {
              const outcome = await executeStepWithRetry(step, ctx, emit);
              alreadyDone.add(step.id);
              if (outcome === 'skipped') skippedStepIds.push(step.id);
              else completedStepIds.push(step.id);
            } catch (err) {
              if (!failedErr) failedErr = err;
              controller.abort();
            }
          })
        );

        emit('workflow:checkpoint', { detail: `completed=${completedStepIds.length}` });
        const batchCancelled =
          (failedErr instanceof ValdevraWorkflowError && failedErr.code === 'WORKFLOW_CANCELLED') ||
          (!failedErr && controller.signal.aborted);
        await checkpointStore.save({
          runId,
          workflowName: options.name,
          status: batchCancelled
            ? 'cancelled'
            : failedErr
              ? 'failed'
              : isStopped()
                ? 'completed'
                : 'paused',
          completedStepIds: [...completedStepIds],
          skippedStepIds: [...skippedStepIds],
          state: structuredClone(state),
          events: [...events],
          updatedAt: new Date().toISOString(),
          ...(failedErr ? { error: formatErrorMessage(failedErr) } : {}),
        });
      }

      if (!failedErr && controller.signal.aborted) {
        failedErr = new ValdevraWorkflowError('WORKFLOW_CANCELLED', 'Workflow execution cancelled');
      } else if (!failedErr && !isStopped() && remaining.size > 0) {
        failedErr = new ValdevraWorkflowError(
          'WORKFLOW_STALLED',
          `Workflow stalled with ${remaining.size} unreachable step(s)`
        );
      }

      const cancelled =
        failedErr instanceof ValdevraWorkflowError && failedErr.code === 'WORKFLOW_CANCELLED';
      const finalStatus: WorkflowStatus = failedErr
        ? cancelled
          ? 'cancelled'
          : 'failed'
        : 'completed';
      emit(failedErr ? (cancelled ? 'workflow:cancelled' : 'workflow:error') : 'workflow:complete', {
        ...(failedErr ? { detail: formatErrorMessage(failedErr) } : {}),
      });

      const finalSnapshot: WorkflowCheckpoint<TState> = {
        runId,
        workflowName: options.name,
        status: finalStatus,
        completedStepIds,
        skippedStepIds,
        state,
        events,
        updatedAt: new Date().toISOString(),
        ...(failedErr ? { error: formatErrorMessage(failedErr) } : {}),
      };
      await checkpointStore.save(finalSnapshot);
      return finalSnapshot;
    } finally {
      unlinkSignal();
    }
  }

  return {
    name: options.name,
    run: (initialState: TState, runOpts: { runId?: string; signal?: AbortSignal } = {}) => {
      const safeRunOpts = isPlainRecord(runOpts) ? (runOpts as { runId?: string; signal?: AbortSignal }) : {};
      const runId =
        typeof safeRunOpts.runId === 'string' && safeRunOpts.runId.trim()
          ? safeRunOpts.runId
          : `wf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      return executeGraph(
        runId,
        cloneWorkflowState(initialState),
        new Set<string>(),
        [],
        [],
        [],
        safeRunOpts.signal
      );
    },
    resume: async (runId: string, resumeOpts: { patchState?: Partial<TState>; signal?: AbortSignal } = {}) => {
      if (typeof runId !== 'string' || !runId.trim()) {
        throw new ValdevraWorkflowError('INVALID_RUN_ID', 'Workflow runId must be a non-empty string');
      }
      const safeResumeOpts = isPlainRecord(resumeOpts)
        ? (resumeOpts as { patchState?: Partial<TState>; signal?: AbortSignal })
        : {};
      const cp = await checkpointStore.get(runId);
      if (!cp) {
        throw new ValdevraWorkflowError('CHECKPOINT_NOT_FOUND', `No workflow checkpoint for runId "${runId}"`);
      }
      if (cp.status === 'completed') return cp;
      if (!isPlainRecord(cp.state)) {
        throw new ValdevraWorkflowError(
          'INVALID_CHECKPOINT',
          `Workflow checkpoint for runId "${runId}" has non-object state`
        );
      }
      const mergedState = structuredClone(cp.state) as TState;
      assignSafeStatePatch(mergedState, safeResumeOpts.patchState);
      const completedIds = Array.isArray(cp.completedStepIds)
        ? cp.completedStepIds.filter((s): s is string => typeof s === 'string')
        : [];
      const skippedIds = Array.isArray(cp.skippedStepIds)
        ? cp.skippedStepIds.filter((s): s is string => typeof s === 'string')
        : [];
      const priorEvents = Array.isArray(cp.events) ? [...cp.events] : [];
      const alreadyDone = new Set([...completedIds, ...skippedIds]);
      return executeGraph(
        runId,
        mergedState,
        alreadyDone,
        completedIds,
        skippedIds,
        priorEvents,
        safeResumeOpts.signal
      );
    },
    getCheckpoint: (runId: string) =>
      typeof runId === 'string' && runId.trim() ? checkpointStore.get(runId) : null,
  };
}
