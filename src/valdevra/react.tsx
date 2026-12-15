import {
  Component,
  createContext,
  Suspense,
  useCallback,
  useContext,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import type { Signal, ComputedSignal } from './signals.ts';
import type { InjectionToken } from './di.ts';
import type { VwfApplication, VwfLifecyclePhase } from './runtime.ts';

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

export function readValdevraSsrData<T = unknown>(scriptId = '__VALDEVRA_DATA__'): T | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(scriptId);
  if (!el || !el.textContent) return null;
  try {
    return JSON.parse(el.textContent) as T;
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
  const serializedProps = JSON.stringify(props ?? {});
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
  const cancelledRef = useRef(false);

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
      cancelledRef.current = false;
      setStatus('running');
      setError(null);
      setPendingApproval(null);

      try {
        const res = await runner.run({
          userId,
          sessionId,
          message,
        });
        if (cancelledRef.current) return null;
        applyRunResult(res);
        return res;
      } catch (err) {
        if (cancelledRef.current) return null;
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
        setError(err instanceof Error ? err.message : String(err));
        setStatus('error');
        return null;
      }
    },
    [runner, pendingApproval, userId, reviewerId]
  );

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    setStatus('idle');
  }, []);

  const reset = useCallback(() => {
    cancelledRef.current = true;
    setStatus('idle');
    setEvents([]);
    setFinalText('');
    setAgentState({});
    setUsage(EMPTY_USAGE);
    setPendingApproval(null);
    setError(null);
  }, []);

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

function summarizeInspectorEvent(ev: AiInspectorEvent): string {
  const parts = ev.content?.parts ?? [];
  const toolCall = parts.find((p) => p.type === 'toolCall');
  if (toolCall) return `Call ${toolCall.name}(${JSON.stringify(toolCall.args ?? {})})`;
  const toolResult = parts.find((p) => p.type === 'toolResult');
  if (toolResult) return `Result ${toolResult.name} -> ${JSON.stringify(toolResult.output)}`;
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
              {JSON.stringify(pendingApproval.args)}
            </p>
          </div>
          {onApprove && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onApprove(true)}
                className="rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                Approve Tool
              </button>
              <button
                type="button"
                onClick={() => onApprove(false)}
                className="rounded-md border border-amber-400 bg-white px-3 py-1.5 font-medium text-amber-950 hover:bg-amber-100 whitespace-nowrap dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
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
            {JSON.stringify(state, null, 2)}
          </pre>
        </div>
      )}
    </section>
  );
}

export * from './rscClient.tsx';

