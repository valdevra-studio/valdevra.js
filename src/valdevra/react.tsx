import {
  Component,
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import type { Signal, ComputedSignal } from './signals.ts';
import type { InjectionToken } from './di.ts';
import type { VwfApplication, VwfLifecyclePhase } from './runtime.ts';
import type {
  ActionCallOptions,
  ActionClient,
  ActionClientRef,
  ActionDefinition,
  ActionExecutionResult,
  ActionRunner,
  ActionRunnerSnapshot,
  DataClient,
  DataLoaderDefinition,
  DataQueryHandle,
  DataQueryOptions,
  DataQuerySnapshot,
} from './data.ts';
import {
  createForm,
  type CreateFormOptions,
  type FieldArrayEntry,
  type FormFieldArray,
  type FormFieldState,
  type FormRegisterOptions,
  type FormSnapshot,
  type RegisteredFormField,
  type ValdevraForm,
} from './form.ts';

const ValdevraAppContext = createContext<VwfApplication | null>(null);

export interface ValdevraProviderProps {
  app: VwfApplication;
  children: ReactNode;
}

export function ValdevraProvider({ app, children }: ValdevraProviderProps) {
  return <ValdevraAppContext.Provider value={app}>{children}</ValdevraAppContext.Provider>;
}

export function useValdevraApp(): VwfApplication {
  const ctx = useContext(ValdevraAppContext);
  if (!ctx) {
    throw new Error('useValdevraApp() must be called inside <ValdevraProvider app={...}>');
  }
  return ctx;
}

export function useService<T>(token: InjectionToken<T>): T {
  const app = useValdevraApp();
  return app.container.resolve(token);
}

export function useOptionalService<T>(token: InjectionToken<T>): T | undefined {
  const app = useValdevraApp();
  return app.container.tryResolve(token);
}

export function useValdevraPhase(): VwfLifecyclePhase {
  const app = useValdevraApp();
  return app.getPhase();
}

export function useSignal<T>(sig: Signal<T>): [T, (next: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = sig.subscribe(() => {
        if (subscribed) onStoreChange();
      });
      subscribed = true;
      return unsub;
    },
    [sig]
  );
  const getSnapshot = useCallback(() => sig.peek(), [sig]);
  const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const setValue = useCallback((next: T | ((prev: T) => T)) => sig.set(next), [sig]);
  return [value, setValue];
}

export function useComputed<T>(comp: ComputedSignal<T>): T {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = comp.subscribe(() => {
        if (subscribed) onStoreChange();
      });
      subscribed = true;
      return unsub;
    },
    [comp]
  );
  const getSnapshot = useCallback(() => comp.peek(), [comp]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useStore<TState>(store: {
  peek(): TState;
  subscribe(listener: (state: TState) => void): () => void;
}): TState {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = store.subscribe(() => {
        if (subscribed) onStoreChange();
      });
      subscribed = true;
      return unsub;
    },
    [store]
  );
  const getSnapshot = useCallback(() => store.peek(), [store]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

const UNSAFE_SSR_DATA_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeSsrJson(
  value: unknown,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet()
): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 32 || ancestors.has(value as object)) return null;
  ancestors.add(value as object);
  try {
    if (Array.isArray(value)) return value.map((item) => sanitizeSsrJson(item, depth + 1, ancestors));
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_SSR_DATA_KEYS.has(k)) continue;
      Object.defineProperty(clean, k, {
        value: sanitizeSsrJson(v, depth + 1, ancestors),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return clean;
  } finally {
    ancestors.delete(value as object);
  }
}

export function readValdevraSsrData<T = unknown>(scriptId = '__VALDEVRA_DATA__'): T | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(scriptId);
  if (!el || !el.textContent) return null;
  try {
    return sanitizeSsrJson(JSON.parse(el.textContent)) as T;
  } catch {
    return null;
  }
}

export interface VwfErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode | ((error: Error, reset: () => void) => ReactNode);
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface VwfErrorBoundaryState {
  error: Error | null;
}

export class VwfErrorBoundary extends Component<VwfErrorBoundaryProps, VwfErrorBoundaryState> {
  state: VwfErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): VwfErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      const { fallback } = this.props;
      return typeof fallback === 'function' ? fallback(this.state.error, this.reset) : fallback;
    }
    return this.props.children;
  }
}

export interface VwfSuspenseBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

export function VwfSuspenseBoundary({ children, fallback }: VwfSuspenseBoundaryProps) {
  return <Suspense fallback={fallback}>{children}</Suspense>;
}

export interface ValdevraIslandProps<TProps extends Record<string, unknown>> {
  name: string;
  props: TProps;
  children?: ReactNode;
}

export function ValdevraIsland<TProps extends Record<string, unknown>>({
  name,
  props,
  children,
}: ValdevraIslandProps<TProps>) {
  let serializedProps: string;
  try {
    serializedProps = JSON.stringify(props ?? {});
  } catch (err) {
    throw new TypeError(
      `ValdevraIsland("${name}") props must be JSON-serializable: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  return (
    <div data-valdevra-island={name} data-island-props={serializedProps}>
      {children}
    </div>
  );
}

// ============================================================================
// AI Agent Hooks & Execution Inspector (Zero-Dep Structural Contracts)
// ============================================================================

export interface AiInspectorUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd?: number;
}

export interface AiInspectorApproval {
  ticketId?: string;
  toolName: string;
  args: Record<string, unknown>;
  reason?: string;
}

export interface AiInspectorEvent {
  id: string;
  timestamp: string;
  author: string;
  kind: string;
  partial?: boolean;
  content?: {
    role: string;
    parts: Array<{
      type: string;
      text?: string;
      name?: string;
      args?: Record<string, unknown>;
      output?: unknown;
      isError?: boolean;
    }>;
  };
  actions?: {
    stateDelta?: Record<string, unknown>;
    approvalRequest?: AiInspectorApproval;
  };
  usage?: AiInspectorUsage;
  error?: { message: string; code?: string };
}

export interface AiInspectorRunResult {
  sessionId?: string;
  finalText: string;
  events: AiInspectorEvent[];
  usage: AiInspectorUsage;
  state: Record<string, unknown>;
  pendingApprovals?: AiInspectorApproval[];
}

export interface AiInspectorRunnerLike {
  run(input: {
    userId: string;
    sessionId?: string;
    message: string;
  }): Promise<AiInspectorRunResult>;
  resume?(input: {
    userId: string;
    sessionId: string;
    ticketId: string;
    reviewerId: string;
    approved: boolean;
    note?: string;
  }): Promise<AiInspectorRunResult>;
}

export type AiRunLifecycleStatus =
  | 'idle'
  | 'running'
  | 'approval_required'
  | 'completed'
  | 'error';

export interface UseAiAgentRunOptions {
  userId?: string;
  sessionId?: string;
  reviewerId?: string;
}

export interface UseAiAgentRunState {
  status: AiRunLifecycleStatus;
  events: AiInspectorEvent[];
  finalText: string;
  state: Record<string, unknown>;
  usage: AiInspectorUsage;
  pendingApproval: AiInspectorApproval | null;
  error: string | null;
  run: (message: string) => Promise<AiInspectorRunResult | null>;
  approve: (approved: boolean, reason?: string) => Promise<AiInspectorRunResult | null>;
  cancel: () => void;
  reset: () => void;
}

const EMPTY_USAGE: AiInspectorUsage = {
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  estimatedCostUsd: 0,
};

function extractTextFromInspectorEvent(ev: AiInspectorEvent): string {
  const parts = ev.content?.parts ?? [];
  return parts
    .filter((p) => p.type === 'text' && typeof p.text === 'string')
    .map((p) => p.text!)
    .join('');
}

export function useAiAgentRun(
  runner: AiInspectorRunnerLike | null | undefined,
  options: UseAiAgentRunOptions = {}
): UseAiAgentRunState {
  const [status, setStatus] = useState<AiRunLifecycleStatus>('idle');
  const [events, setEvents] = useState<AiInspectorEvent[]>([]);
  const [finalText, setFinalText] = useState('');
  const [agentState, setAgentState] = useState<Record<string, unknown>>({});
  const [usage, setUsage] = useState<AiInspectorUsage>(EMPTY_USAGE);
  const [pendingApproval, setPendingApproval] = useState<AiInspectorApproval | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeSessionIdRef = useRef<string>(options.sessionId ?? 'studio-session');
  const runSeqRef = useRef(0);

  const userId = options.userId ?? 'studio-user';
  const sessionId = options.sessionId;
  const reviewerId = options.reviewerId ?? userId;

  const applyRunResult = useCallback((res: AiInspectorRunResult) => {
    if (res.sessionId) {
      activeSessionIdRef.current = res.sessionId;
    }
    setEvents(res.events);
    setFinalText(res.finalText);
    setAgentState(res.state ?? {});
    setUsage(res.usage ?? EMPTY_USAGE);
    const pending = res.pendingApprovals?.[0] ?? null;
    setPendingApproval(pending);
    setStatus(pending ? 'approval_required' : 'completed');
  }, []);

  const run = useCallback(
    async (message: string): Promise<AiInspectorRunResult | null> => {
      if (!runner) {
        setError('No AI runner configured');
        setStatus('error');
        return null;
      }
      const seq = ++runSeqRef.current;
      setStatus('running');
      setError(null);
      setPendingApproval(null);

      try {
        const res = await runner.run({
          userId,
          sessionId,
          message,
        });
        if (seq !== runSeqRef.current) return null;
        applyRunResult(res);
        return res;
      } catch (err) {
        if (seq !== runSeqRef.current) return null;
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        setStatus('error');
        return null;
      }
    },
    [runner, userId, sessionId, applyRunResult]
  );

  const approve = useCallback(
    async (approved: boolean, reason?: string): Promise<AiInspectorRunResult | null> => {
      if (!runner?.resume || !pendingApproval?.ticketId) {
        return null;
      }
      const seq = ++runSeqRef.current;
      setStatus('running');
      setError(null);
      try {
        const resumed = await runner.resume({
          userId,
          sessionId: activeSessionIdRef.current,
          ticketId: pendingApproval.ticketId,
          reviewerId,
          approved,
          note: reason,
        });
        if (seq !== runSeqRef.current) return null;
        if (resumed.sessionId) {
          activeSessionIdRef.current = resumed.sessionId;
        }
        setEvents((prev) => [...prev, ...resumed.events]);
        setFinalText(resumed.finalText);
        setAgentState(resumed.state ?? {});
        setUsage((prev) => ({
          inputTokens: prev.inputTokens + (resumed.usage?.inputTokens ?? 0),
          outputTokens: prev.outputTokens + (resumed.usage?.outputTokens ?? 0),
          totalTokens: prev.totalTokens + (resumed.usage?.totalTokens ?? 0),
          estimatedCostUsd: Number(
            ((prev.estimatedCostUsd ?? 0) + (resumed.usage?.estimatedCostUsd ?? 0)).toFixed(8)
          ),
        }));
        const nextPending = resumed.pendingApprovals?.[0] ?? null;
        setPendingApproval(nextPending);
        setStatus(nextPending ? 'approval_required' : 'completed');
        return resumed;
      } catch (err) {
        if (seq !== runSeqRef.current) return null;
        setError(err instanceof Error ? err.message : String(err));
        setStatus('error');
        return null;
      }
    },
    [runner, pendingApproval, userId, reviewerId]
  );

  const cancel = useCallback(() => {
    runSeqRef.current += 1;
    setStatus('idle');
  }, []);

  const reset = useCallback(() => {
    runSeqRef.current += 1;
    activeSessionIdRef.current = sessionId ?? 'studio-session';
    setStatus('idle');
    setEvents([]);
    setFinalText('');
    setAgentState({});
    setUsage(EMPTY_USAGE);
    setPendingApproval(null);
    setError(null);
  }, [sessionId]);

  return {
    status,
    events,
    finalText,
    state: agentState,
    usage,
    pendingApproval,
    error,
    run,
    approve,
    cancel,
    reset,
  };
}

export interface AiExecutionInspectorProps {
  status: AiRunLifecycleStatus;
  events: readonly AiInspectorEvent[];
  finalText?: string;
  usage?: AiInspectorUsage;
  state?: Record<string, unknown>;
  pendingApproval?: AiInspectorApproval | null;
  error?: string | null;
  onApprove?: (approved: boolean) => void;
  title?: string;
}

function safeInspectorJson(value: unknown, space?: number): string {
  const stack: object[] = [];
  try {
    return (
      JSON.stringify(
        value,
        function (this: unknown, _k: string, v: unknown) {
          if (typeof v === 'bigint') return `${v.toString()}n`;
          if (v instanceof Error) return { name: v.name, message: v.message };
          if (v !== null && typeof v === 'object') {
            while (stack.length > 0 && stack[stack.length - 1] !== this) {
              stack.pop();
            }
            if (stack.includes(v)) return '[Circular]';
            stack.push(v);
          }
          return v;
        },
        space
      ) ?? 'undefined'
    );
  } catch {
    return '[Unserializable]';
  }
}

function summarizeInspectorEvent(ev: AiInspectorEvent): string {
  const parts = ev.content?.parts ?? [];
  const toolCall = parts.find((p) => p.type === 'toolCall');
  if (toolCall) return `Call ${toolCall.name}(${safeInspectorJson(toolCall.args ?? {})})`;
  const toolResult = parts.find((p) => p.type === 'toolResult');
  if (toolResult) return `Result ${toolResult.name} -> ${safeInspectorJson(toolResult.output)}`;
  const txt = extractTextFromInspectorEvent(ev);
  if (txt) return txt;
  if (ev.actions?.approvalRequest) {
    return `Approval required: ${ev.actions.approvalRequest.toolName}`;
  }
  if (ev.error) return ev.error.message;
  return ev.kind;
}

export function AiExecutionInspector({
  status,
  events,
  finalText = '',
  usage = EMPTY_USAGE,
  state = {},
  pendingApproval = null,
  error = null,
  onApprove,
  title = 'Agent Execution Inspector',
}: AiExecutionInspectorProps) {
  const nonPartialEvents = events.filter((ev) => !ev.partial);

  return (
    <section aria-label={title} data-valdevra-ai-inspector="true" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{title}</span>
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <span>Status: {status}</span>
          <span aria-hidden="true">·</span>
          <span>{nonPartialEvents.length} events</span>
          <span aria-hidden="true">·</span>
          <span>{usage.totalTokens} tokens</span>
          {typeof usage.estimatedCostUsd === 'number' && usage.estimatedCostUsd > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>${usage.estimatedCostUsd.toFixed(6)}</span>
            </>
          )}
        </div>
      </div>

      {pendingApproval && (
        <div
          role="region"
          aria-label="Pending tool approval"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              Approval Required: <span className="font-mono">{pendingApproval.toolName}</span>
            </p>
            <p className="mt-0.5 truncate font-mono text-amber-800 dark:text-amber-300">
              {safeInspectorJson(pendingApproval.args)}
            </p>
          </div>
          {onApprove && (
            <div className="flex w-full items-center gap-2 sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => onApprove(true)}
                className="min-h-[40px] flex-1 rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 sm:min-h-0 sm:flex-initial"
              >
                Approve Tool
              </button>
              <button
                type="button"
                onClick={() => onApprove(false)}
                className="min-h-[40px] flex-1 rounded-md border border-amber-400 bg-white px-3 py-1.5 font-medium text-amber-950 hover:bg-amber-100 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-800 sm:min-h-0 sm:flex-initial dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
              >
                Reject
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-3 font-mono text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {finalText && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100">
          <p className="font-medium text-slate-500 dark:text-slate-400">Final Output</p>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed">{finalText}</p>
        </div>
      )}

      <div>
        <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Event Timeline ({nonPartialEvents.length})
        </h3>
        {nonPartialEvents.length === 0 ? (
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            No execution events yet. Run an agent turn to inspect tool calls, spans, and state deltas.
          </p>
        ) : (
          <div className="mt-1.5 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-1.5 pr-3 font-medium">Author</th>
                  <th className="py-1.5 pr-3 font-medium">Kind</th>
                  <th className="py-1.5 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {nonPartialEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2 pr-3 font-mono text-slate-700 dark:text-slate-300">
                      {ev.author}
                    </td>
                    <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {ev.kind}
                    </td>
                    <td className="py-2 font-mono text-slate-600 [overflow-wrap:anywhere] dark:text-slate-400">
                      {summarizeInspectorEvent(ev)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {Object.keys(state).length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Session State</h3>
          <pre className="mt-1.5 max-h-36 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
            {safeInspectorJson(state, 2)}
          </pre>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// Category 11 React Hooks: useDataQuery & useServerAction
// ============================================================================

export interface UseDataQueryResult<TOutput = unknown> extends DataQuerySnapshot<TOutput> {
  refetch: (opts?: { force?: boolean }) => Promise<TOutput>;
  mutate: (updater: TOutput | ((prev: TOutput | undefined) => TOutput)) => void;
  abort: () => void;
}

function isDataQueryHandle<TOutput>(value: unknown): value is DataQueryHandle<TOutput> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'refetch' in value &&
    'snapshot' in value &&
    'subscribe' in value &&
    'data' in value
  );
}

export function useDataQuery<TOutput = unknown>(
  handle: DataQueryHandle<TOutput>
): UseDataQueryResult<TOutput>;
export function useDataQuery<TInput = unknown, TOutput = unknown>(
  client: DataClient,
  loader: DataLoaderDefinition<TInput, TOutput>,
  input?: TInput,
  options?: DataQueryOptions<TInput>
): UseDataQueryResult<TOutput>;
export function useDataQuery<TInput = unknown, TOutput = unknown>(
  handleOrClient: DataQueryHandle<TOutput> | DataClient,
  loader?: DataLoaderDefinition<TInput, TOutput>,
  input?: TInput,
  options?: DataQueryOptions<TInput>
): UseDataQueryResult<TOutput> {
  const ownsHandle = !isDataQueryHandle<TOutput>(handleOrClient);
  const serializedInput = useMemo(() => {
    try {
      return JSON.stringify(input ?? null);
    } catch {
      return String(input);
    }
  }, [input]);

  const handle = useMemo<DataQueryHandle<TOutput>>(() => {
    if (isDataQueryHandle<TOutput>(handleOrClient)) {
      return handleOrClient;
    }
    if (!loader) {
      throw new Error('useDataQuery(client, loader, ...) requires a loader definition');
    }
    return handleOrClient.query(loader, input, options);
  }, [handleOrClient, loader, serializedInput, options?.key, options?.ttlMs, options?.staleWhileRevalidateMs, options?.immediate, options?.force]);

  useEffect(() => {
    if (!ownsHandle) return undefined;
    return () => {
      handle.dispose();
    };
  }, [ownsHandle, handle]);

  const snapHandleRef = useRef<DataQueryHandle<TOutput> | null>(null);
  const snapRef = useRef<DataQuerySnapshot<TOutput> | null>(null);
  if (snapHandleRef.current !== handle || snapRef.current === null) {
    snapHandleRef.current = handle;
    snapRef.current = handle.snapshot();
  }

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = handle.subscribe((nextSnap) => {
        snapRef.current = nextSnap;
        if (subscribed) onStoreChange();
      });
      subscribed = true;
      return unsub;
    },
    [handle]
  );

  const getSnapshot = useCallback(() => snapRef.current!, [handle]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    ...snapshot,
    refetch: handle.refetch,
    mutate: handle.mutate,
    abort: handle.abort,
  };
}

export interface UseServerActionResult<TInput = unknown, TOutput = unknown>
  extends ActionRunnerSnapshot<TOutput> {
  run: (input: TInput, opts?: ActionCallOptions) => Promise<ActionExecutionResult<TOutput>>;
  abort: () => void;
  reset: () => void;
}

function isActionRunner<TInput, TOutput>(
  value: unknown
): value is ActionRunner<TInput, TOutput> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'run' in value &&
    'snapshot' in value &&
    'subscribe' in value &&
    'pendingCount' in value
  );
}

export function useServerAction<TInput = unknown, TOutput = unknown>(
  runner: ActionRunner<TInput, TOutput>
): UseServerActionResult<TInput, TOutput>;
export function useServerAction<TInput = unknown, TOutput = unknown>(
  client: ActionClient,
  action: string | ActionClientRef<TInput, TOutput> | ActionDefinition<TInput, TOutput, any>,
  defaults?: ActionCallOptions
): UseServerActionResult<TInput, TOutput>;
export function useServerAction<TInput = unknown, TOutput = unknown>(
  runnerOrClient: ActionRunner<TInput, TOutput> | ActionClient,
  action?: string | ActionClientRef<TInput, TOutput> | ActionDefinition<TInput, TOutput, any>,
  defaults?: ActionCallOptions
): UseServerActionResult<TInput, TOutput> {
  const runner = useMemo<ActionRunner<TInput, TOutput>>(() => {
    if (isActionRunner<TInput, TOutput>(runnerOrClient)) {
      return runnerOrClient;
    }
    if (!action) {
      throw new Error('useServerAction(client, action, ...) requires an action target');
    }
    return runnerOrClient.createRunner(action, defaults);
  }, [runnerOrClient, action, defaults]);

  const snapRunnerRef = useRef<ActionRunner<TInput, TOutput> | null>(null);
  const snapRef = useRef<ActionRunnerSnapshot<TOutput> | null>(null);
  if (snapRunnerRef.current !== runner || snapRef.current === null) {
    snapRunnerRef.current = runner;
    snapRef.current = runner.snapshot();
  }

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = runner.subscribe((nextSnap) => {
        snapRef.current = nextSnap;
        if (subscribed) onStoreChange();
      });
      subscribed = true;
      return unsub;
    },
    [runner]
  );

  const getSnapshot = useCallback(() => snapRef.current!, [runner]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    ...snapshot,
    run: runner.run,
    abort: runner.abort,
    reset: runner.reset,
  };
}

export interface UseFormHookOptions {
  destroyOnUnmount?: boolean;
  key?: string;
}

export interface UseFormResult<
  TValues extends Record<string, unknown>,
  TResult = unknown,
> extends FormSnapshot<TValues, TResult> {
  form: ValdevraForm<TValues, TResult>;
  formProps: ValdevraForm<TValues, TResult>['formProps'];
  register: ValdevraForm<TValues, TResult>['register'];
  unregister: ValdevraForm<TValues, TResult>['unregister'];
  fieldArray: ValdevraForm<TValues, TResult>['fieldArray'];
  getFieldState: ValdevraForm<TValues, TResult>['getFieldState'];
  getValue: ValdevraForm<TValues, TResult>['getValue'];
  getError: ValdevraForm<TValues, TResult>['getError'];
  isFieldDirty: ValdevraForm<TValues, TResult>['isFieldDirty'];
  isFieldTouched: ValdevraForm<TValues, TResult>['isFieldTouched'];
  setValue: ValdevraForm<TValues, TResult>['setValue'];
  setValues: ValdevraForm<TValues, TResult>['setValues'];
  setInitialValues: ValdevraForm<TValues, TResult>['setInitialValues'];
  setTouched: ValdevraForm<TValues, TResult>['setTouched'];
  setError: ValdevraForm<TValues, TResult>['setError'];
  clearErrors: ValdevraForm<TValues, TResult>['clearErrors'];
  setFormError: ValdevraForm<TValues, TResult>['setFormError'];
  setFiles: ValdevraForm<TValues, TResult>['setFiles'];
  validateField: ValdevraForm<TValues, TResult>['validateField'];
  validateFields: ValdevraForm<TValues, TResult>['validateFields'];
  validateAll: ValdevraForm<TValues, TResult>['validateAll'];
  handleSubmit: ValdevraForm<TValues, TResult>['handleSubmit'];
  reset: ValdevraForm<TValues, TResult>['reset'];
  resetField: ValdevraForm<TValues, TResult>['resetField'];
  bindFormElement: ValdevraForm<TValues, TResult>['bindFormElement'];
  getFirstErrorField: ValdevraForm<TValues, TResult>['getFirstErrorField'];
  focus: ValdevraForm<TValues, TResult>['focus'];
  saveDraft: ValdevraForm<TValues, TResult>['saveDraft'];
  restoreDraft: ValdevraForm<TValues, TResult>['restoreDraft'];
  clearDraft: ValdevraForm<TValues, TResult>['clearDraft'];
  toFormData: ValdevraForm<TValues, TResult>['toFormData'];
  fromFormData: ValdevraForm<TValues, TResult>['fromFormData'];
}

function isValdevraForm<
  TValues extends Record<string, unknown>,
  TResult = unknown,
>(value: unknown): value is ValdevraForm<TValues, TResult> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'register' in value &&
    'fieldArray' in value &&
    'handleSubmit' in value &&
    'snapshot' in value &&
    'subscribe' in value
  );
}

export function useForm<
  TValues extends Record<string, unknown>,
  TResult = unknown,
>(form: ValdevraForm<TValues, TResult>): UseFormResult<TValues, TResult>;
export function useForm<
  TValues extends Record<string, unknown>,
  TResult = unknown,
>(
  options: CreateFormOptions<TValues, TResult>,
  hookOptions?: UseFormHookOptions
): UseFormResult<TValues, TResult>;
export function useForm<
  TValues extends Record<string, unknown>,
  TResult = unknown,
>(
  formOrOptions: ValdevraForm<TValues, TResult> | CreateFormOptions<TValues, TResult>,
  hookOptions?: UseFormHookOptions
): UseFormResult<TValues, TResult> {
  const isExternalForm = isValdevraForm<TValues, TResult>(formOrOptions);
  const hookKey = hookOptions?.key;
  const ownedRef = useRef<{
    key: string | undefined;
    form: ValdevraForm<TValues, TResult>;
  } | null>(null);

  if (!isExternalForm) {
    if (!ownedRef.current || ownedRef.current.key !== hookKey) {
      ownedRef.current?.form.destroy();
      ownedRef.current = {
        key: hookKey,
        form: createForm<TValues, TResult>(formOrOptions),
      };
    }
  } else if (ownedRef.current) {
    ownedRef.current.form.destroy();
    ownedRef.current = null;
  }

  const form = isExternalForm ? formOrOptions : ownedRef.current!.form;

  useEffect(() => {
    if (isExternalForm || hookOptions?.destroyOnUnmount === false) {
      return undefined;
    }
    return () => {
      form.destroy();
    };
  }, [isExternalForm, form, hookOptions?.destroyOnUnmount]);

  const snapFormRef = useRef<ValdevraForm<TValues, TResult> | null>(null);
  const snapRef = useRef<FormSnapshot<TValues, TResult> | null>(null);
  if (snapFormRef.current !== form || snapRef.current === null) {
    snapFormRef.current = form;
    snapRef.current = form.snapshot();
  }

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = form.subscribe((nextSnap) => {
        snapRef.current = nextSnap;
        if (subscribed) onStoreChange();
      });
      subscribed = true;
      return unsub;
    },
    [form]
  );

  const getSnapshot = useCallback(() => snapRef.current!, [form]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    ...snapshot,
    form,
    formProps: form.formProps,
    register: form.register,
    unregister: form.unregister,
    fieldArray: form.fieldArray,
    getFieldState: form.getFieldState,
    getValue: form.getValue,
    getError: form.getError,
    isFieldDirty: form.isFieldDirty,
    isFieldTouched: form.isFieldTouched,
    setValue: form.setValue,
    setValues: form.setValues,
    setInitialValues: form.setInitialValues,
    setTouched: form.setTouched,
    setError: form.setError,
    clearErrors: form.clearErrors,
    setFormError: form.setFormError,
    setFiles: form.setFiles,
    validateField: form.validateField,
    validateFields: form.validateFields,
    validateAll: form.validateAll,
    handleSubmit: form.handleSubmit,
    reset: form.reset,
    resetField: form.resetField,
    bindFormElement: form.bindFormElement,
    getFirstErrorField: form.getFirstErrorField,
    focus: form.focus,
    saveDraft: form.saveDraft,
    restoreDraft: form.restoreDraft,
    clearDraft: form.clearDraft,
    toFormData: form.toFormData,
    fromFormData: form.fromFormData,
  };
}

export interface UseFormFieldResult<TField = unknown> extends FormFieldState<TField> {
  field: RegisteredFormField<TField>;
  getA11yProps: RegisteredFormField<TField>['getA11yProps'];
  onInput: RegisteredFormField<TField>['onInput'];
  onChange: RegisteredFormField<TField>['onChange'];
  onBlur: RegisteredFormField<TField>['onBlur'];
  onFileChange: RegisteredFormField<TField>['onFileChange'];
  setValue: RegisteredFormField<TField>['setValue'];
  bind: RegisteredFormField<TField>['bind'];
  reset: RegisteredFormField<TField>['reset'];
  focus: RegisteredFormField<TField>['focus'];
}

function sameFieldState<TField>(
  a: FormFieldState<TField>,
  b: FormFieldState<TField>
): boolean {
  return (
    a.name === b.name &&
    Object.is(a.value, b.value) &&
    a.error === b.error &&
    a.touched === b.touched &&
    a.dirty === b.dirty &&
    a.validating === b.validating &&
    a.a11y['aria-invalid'] === b.a11y['aria-invalid'] &&
    a.a11y['aria-busy'] === b.a11y['aria-busy'] &&
    a.a11y['aria-required'] === b.a11y['aria-required']
  );
}

export function useFormField<
  TValues extends Record<string, unknown>,
  TField = unknown,
>(
  form: ValdevraForm<TValues, any>,
  name: string,
  options?: FormRegisterOptions<TValues, TField>
): UseFormFieldResult<TField> {
  const field = useMemo(
    () => form.register<TField>(name, options),
    [form, name]
  );

  const snapKeyRef = useRef<string>('');
  const snapStateRef = useRef<FormFieldState<TField> | null>(null);
  const currentKey = `${form.id}:${field.name}`;
  if (snapKeyRef.current !== currentKey || snapStateRef.current === null) {
    snapKeyRef.current = currentKey;
    snapStateRef.current = form.getFieldState<TField>(field.name);
  }

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = form.subscribe(() => {
        const nextState = form.getFieldState<TField>(field.name);
        if (!snapStateRef.current || !sameFieldState(snapStateRef.current, nextState)) {
          snapStateRef.current = nextState;
          if (subscribed) onStoreChange();
        }
      });
      subscribed = true;
      return unsub;
    },
    [form, field.name]
  );

  const getSnapshot = useCallback(() => snapStateRef.current!, [form, field.name]);
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    ...state,
    field,
    getA11yProps: field.getA11yProps,
    onInput: field.onInput,
    onChange: field.onChange,
    onBlur: field.onBlur,
    onFileChange: field.onFileChange,
    setValue: field.setValue,
    bind: field.bind,
    reset: field.reset,
    focus: field.focus,
  };
}

export interface UseFieldArrayResult<TItem = unknown> {
  readonly name: string;
  readonly fields: Array<FieldArrayEntry<TItem>>;
  readonly length: number;
  append: FormFieldArray<TItem>['append'];
  prepend: FormFieldArray<TItem>['prepend'];
  insert: FormFieldArray<TItem>['insert'];
  remove: FormFieldArray<TItem>['remove'];
  move: FormFieldArray<TItem>['move'];
  swap: FormFieldArray<TItem>['swap'];
  replace: FormFieldArray<TItem>['replace'];
}

export function useFieldArray<
  TValues extends Record<string, unknown>,
  TItem = unknown,
>(
  form: ValdevraForm<TValues, any>,
  name: string
): UseFieldArrayResult<TItem> {
  const arr = useMemo(() => form.fieldArray<TItem>(name), [form, name]);
  const arrRef = useRef<FormFieldArray<TItem> | null>(null);
  const fieldsRef = useRef<Array<FieldArrayEntry<TItem>> | null>(null);

  if (arrRef.current !== arr || fieldsRef.current === null) {
    arrRef.current = arr;
    fieldsRef.current = arr.fields.peek();
  }

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let subscribed = false;
      const unsub = arr.fields.subscribe((nextFields) => {
        fieldsRef.current = nextFields;
        if (subscribed) onStoreChange();
      });
      subscribed = true;
      return unsub;
    },
    [arr]
  );

  const getSnapshot = useCallback(() => fieldsRef.current!, [arr]);
  const fields = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    name: arr.name,
    fields,
    length: fields.length,
    append: arr.append,
    prepend: arr.prepend,
    insert: arr.insert,
    remove: arr.remove,
    move: arr.move,
    swap: arr.swap,
    replace: arr.replace,
  };
}

export * from './rscClient.tsx';
