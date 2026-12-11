import {
  Component,
  createContext,
  Suspense,
  useContext,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import type { Signal, ComputedSignal } from './signals.ts';
import type { InjectionToken } from './di.ts';
import type { VwfApplication } from './runtime.ts';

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

export function useSignal<T>(sig: Signal<T>): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => sig.peek());

  useEffect(() => {
    setValue(sig.peek());
    return sig.subscribe((next) => setValue(next));
  }, [sig]);

  return [value, (next) => sig.set(next)];
}

export function useComputed<T>(comp: ComputedSignal<T>): T {
  const [value, setValue] = useState<T>(() => comp.peek());

  useEffect(() => {
    setValue(comp.peek());
    return comp.subscribe((next) => setValue(next));
  }, [comp]);

  return value;
}

export function useStore<TState>(store: {
  peek(): TState;
  subscribe(listener: (state: TState) => void): () => void;
}): TState {
  const [state, setState] = useState<TState>(() => store.peek());

  useEffect(() => {
    setState(store.peek());
    return store.subscribe(setState);
  }, [store]);

  return state;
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
