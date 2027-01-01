import { batch, effect, signal } from './signals.ts';
import { BAD_HTTP_RE, CONTROL_CHAR_RE, CSS_PROP_NAME_RE, escapeHtmlAttr, escapeHtmlText, escapeJsonForScript, hasHttpUserinfo, HTML_COMMENT_RE, safeNonceAttr, scanTagEnd, UNSAFE_CSS_RE, UNSAFE_KEYS as UNSAFE_PROP_KEYS, VOID_HTML_TAGS } from './htmlInternals.ts';
import { sanitizeHtmlSubset } from './security.ts';
import { formatErrorMessage, MAX_SAFE_TIMER_MS, own, sanitizeFiniteInt, sanitizeFiniteNumber, sanitizeSafeTimeoutMs, setOwn, toSafeString, utf8 } from './runtimeInternals.ts';
import type { Schema } from './validator.ts';

// ---------------------------------------------------------------------------
// Valdevra.js Native Component System & Independent Rendering Engine
// Zero React, zero node:* built-ins — runs natively in Browser DOM, Edge, Node
// ---------------------------------------------------------------------------

export const VWF_ELEMENT = Symbol.for('valdevra.element');
export const VWF_FRAGMENT = Symbol.for('valdevra.fragment');
export const VWF_COMPONENT = Symbol.for('valdevra.component');
export const VWF_FOR = Symbol.for('valdevra.for');
export const VWF_PORTAL = Symbol.for('valdevra.portal');
export const VWF_MEMO = Symbol.for('valdevra.memo');
export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
export const MATHML_NAMESPACE = 'http://www.w3.org/1998/Math/MathML';

export type ElementNamespace = 'html' | 'svg' | 'mathml';

export function resolveElementNamespace(
  tag: string,
  parentNamespace: ElementNamespace = 'html'
): ElementNamespace {
  const lower = tag.toLowerCase();
  if (lower === 'svg') return 'svg';
  if (lower === 'math') return 'mathml';
  if (parentNamespace === 'svg' && lower === 'foreignobject') return 'html';
  return parentNamespace;
}

const clampMaxDepth = (value: number | undefined, fallback = 64): number =>
  sanitizeFiniteInt(value, fallback, 1, 512);

function safeSerializeJsonState(value: unknown, label = 'page state'): string {
  try {
    const json = JSON.stringify(value ?? null);
    return escapeJsonForScript(json ?? 'null');
  } catch (err) {
    throw new ValdevraViewError(
      `Failed to serialize ${label}: ${formatErrorMessage(err)}`,
      'STATE_SERIALIZATION_ERROR'
    );
  }
}

export interface ViewEventBinding<TEvent = any> {
  handler: (event: TEvent) => void;
  capture?: boolean;
  once?: boolean;
  passive?: boolean;
}

export type ViewPrimitive = string | number | boolean | null | undefined;
export interface ViewAccessor<T = ViewChild> {
  (): T;
}
export interface ViewChildArray extends Array<ViewChild> {}
export type ViewChild =
  | ViewPrimitive
  | ValdevraElement<any>
  | ViewAccessor<ViewChild>
  | ViewChildArray;

export type SlotValue =
  | ViewChild
  | ((slotProps?: Record<string, unknown>) => ViewChild);

export interface ComponentSlotsMap {
  readonly default?: ViewChild;
  readonly named: Readonly<Record<string, SlotValue>>;
  has(name?: string): boolean;
  render(name?: string, slotProps?: Record<string, unknown>, fallback?: ViewChild): ViewChild;
}

export interface ComponentRef<T = unknown> {
  current: T | null;
}

export function createRef<T = unknown>(initial: T | null = null): ComponentRef<T> {
  return { current: initial };
}

export class ValdevraViewError extends Error {
  readonly code: string;
  constructor(message: string, code = 'VWF_VIEW_ERROR') {
    super(message);
    this.name = 'ValdevraViewError';
    this.code = code;
  }
}

export type ComponentType<TProps = Record<string, any>> = ((
  props: TProps
) => ViewChild) & {
  $$typeof?: typeof VWF_COMPONENT;
  displayName?: string;
  defaultProps?: Partial<TProps>;
  propsSchema?: Schema<TProps>;
  island?: boolean;
  memoCompare?: (prev: TProps, next: TProps) => boolean;
};

export type ValdevraElementProps<TProps> = (string extends keyof TProps
  ? TProps & {
      key?: string | number | null;
      slots?: Record<string, SlotValue>;
      ref?: ComponentRef<any>;
      trustedHtml?: string;
      sanitizedHtml?: string;
      children?: ViewChild;
    }
  : TProps & {
      key?: string | number | null;
      slots?: Record<string, SlotValue>;
      ref?: ComponentRef<any>;
      trustedHtml?: string;
      sanitizedHtml?: string;
    } & ('children' extends keyof TProps ? unknown : { children?: ViewChild }));

export interface ValdevraElement<TProps = Record<string, any>> {
  $$typeof: typeof VWF_ELEMENT;
  type:
    | string
    | typeof VWF_FRAGMENT
    | typeof VWF_FOR
    | typeof VWF_PORTAL
    | ComponentType<TProps>;
  key?: string | number | null;
  props: ValdevraElementProps<TProps>;
}

export interface DefineComponentOptions<TProps extends Record<string, any>> {
  name?: string;
  defaultProps?: Partial<TProps>;
  propsSchema?: Schema<TProps>;
  island?: boolean;
}

const hasOwnProp = (o: object, k: string) => own.call(o, k);
const isNullishOrBool = (v: unknown): v is null | undefined | boolean =>
  v === null || v === undefined || typeof v === 'boolean';
const isTextOrNum = (v: unknown): v is string | number =>
  typeof v === 'string' || typeof v === 'number';
const toErrObj = (e: unknown): Error => (e instanceof Error ? e : new Error(formatErrorMessage(e)));

function assignSafeProps(
  target: Record<string, unknown>,
  source: Record<string, unknown> | null | undefined
): void {
  if (!source || typeof source !== 'object') return;
  for (const key of Object.keys(source)) {
    if (UNSAFE_PROP_KEYS.has(key)) continue;
    setOwn(target, key, source[key]);
  }
}

function mergeSafeProps(
  defaultProps?: Record<string, unknown> | null,
  incomingProps?: Record<string, unknown> | null
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  assignSafeProps(out, defaultProps);
  assignSafeProps(out, incomingProps);
  return out;
}

export function Fragment(props: { children?: ViewChild }): ViewChild {
  return props.children ?? null;
}

export function isValdevraElement(value: unknown): value is ValdevraElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { $$typeof?: unknown }).$$typeof === VWF_ELEMENT
  );
}

export function normalizeChildren(children: ViewChild | ViewChild[]): ViewChild[] {
  const flat: ViewChild[] = [];
  const visit = (item: ViewChild | ViewChild[]) => {
    if (isNullishOrBool(item)) return;
    if (Array.isArray(item)) {
      for (const nested of item) {
        visit(nested);
      }
      return;
    }
    flat.push(item);
  };
  visit(children);
  return flat;
}

export function h<TProps extends Record<string, any> = Record<string, any>>(
  type:
    | string
    | typeof VWF_FRAGMENT
    | typeof VWF_FOR
    | typeof VWF_PORTAL
    | ComponentType<TProps>,
  props?: ValdevraElementProps<TProps> | null,
  ...children: ViewChild[]
): ValdevraElement<TProps> {
  const rawProps = (props ?? {}) as Record<string, unknown>;
  const key = rawProps.key ?? null;
  const mergedProps = mergeSafeProps(null, rawProps);
  delete mergedProps.key;
  if (children.length === 1) {
    mergedProps.children = children[0];
  } else if (children.length > 1) {
    mergedProps.children = children;
  }
  return {
    $$typeof: VWF_ELEMENT,
    type,
    key: (key as string | number | null) ?? null,
    props: mergedProps as ValdevraElementProps<TProps>,
  };
}

export function defineComponent<TProps extends Record<string, any> = Record<string, any>>(
  renderFn: (props: TProps) => ViewChild,
  options: DefineComponentOptions<TProps> = {}
): ComponentType<TProps> {
  const Comp: ComponentType<TProps> = (incomingProps: TProps) => {
    const merged = mergeSafeProps(
      options.defaultProps as Record<string, unknown> | undefined,
      incomingProps as Record<string, unknown> | undefined
    );
    if (options.propsSchema) {
      const parsed = options.propsSchema.safeParse(merged);
      if (!parsed.success) {
        const label = options.name || renderFn.name || 'AnonymousComponent';
        const firstIssue = parsed.errors[0]?.message ?? 'Invalid component props';
        throw new ValdevraViewError(
          `Props validation failed for <${label}>: ${firstIssue}`,
          'INVALID_COMPONENT_PROPS'
        );
      }
      const validated = mergeSafeProps(merged, parsed.data as Record<string, unknown>);
      return renderFn(validated as TProps);
    }
    return renderFn(merged as TProps);
  };
  Comp.$$typeof = VWF_COMPONENT;
  Comp.displayName = options.name || renderFn.name || 'ValdevraComponent';
  Comp.defaultProps = options.defaultProps;
  Comp.propsSchema = options.propsSchema;
  Comp.island = options.island;
  return Comp;
}

export function shallowEqualProps<TProps extends Record<string, any>>(
  prev: TProps,
  next: TProps
): boolean {
  if (Object.is(prev, next)) return true;
  if (!prev || !next || typeof prev !== 'object' || typeof next !== 'object') return false;
  const keysA = Object.keys(prev);
  const keysB = Object.keys(next);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!hasOwnProp(next, key)) return false;
    if (!Object.is(prev[key], next[key])) return false;
  }
  return true;
}

export function memoComponent<TProps extends Record<string, any> = Record<string, any>>(
  component: ComponentType<TProps>,
  areEqual: (prev: TProps, next: TProps) => boolean = shallowEqualProps
): ComponentType<TProps> {
  const MemoWrapper: ComponentType<TProps> = (props: TProps) => component(props);
  MemoWrapper.$$typeof = VWF_COMPONENT;
  MemoWrapper.displayName = `Memo(${component.displayName || component.name || 'Component'})`;
  MemoWrapper.defaultProps = component.defaultProps;
  MemoWrapper.propsSchema = component.propsSchema;
  MemoWrapper.island = component.island;
  MemoWrapper.memoCompare = areEqual;
  return MemoWrapper;
}

// ---------------------------------------------------------------------------
// Component Context, Deterministic IDs, Slots & Lifecycle Stack
// ---------------------------------------------------------------------------

export interface ComponentContextToken<T> {
  readonly id: symbol;
  readonly defaultValue: T;
  readonly name: string;
}

export function createComponentContext<T>(
  defaultValue: T,
  name = 'ValdevraContext'
): ComponentContextToken<T> {
  return {
    id: Symbol(name),
    defaultValue,
    name,
  };
}

interface ActiveComponentFrame {
  mountCallbacks: Array<() => void | (() => void)>;
  cleanupCallbacks: Array<() => void>;
  errorCapturedHandlers: Array<(error: Error) => boolean | void>;
  slots: ComponentSlotsMap;
}

interface IdScope {
  prefix: string;
  counter: number;
}

const contextStack: Array<Map<symbol, unknown>> = [];
const componentFrameStack: ActiveComponentFrame[] = [];
const idScopeStack: IdScope[] = [];
let globalFallbackIdCounter = 0;

const ACTIVE_SLOTS_CTX = createComponentContext<ComponentSlotsMap | null>(null, '__vwf_slots__');

function createComponentSlotsMap(
  rawProps?: Record<string, unknown> | null
): ComponentSlotsMap {
  const named: Record<string, SlotValue> = {};
  if (rawProps?.slots && typeof rawProps.slots === 'object') {
    assignSafeProps(named, rawProps.slots as Record<string, unknown>);
  }
  const hasOwn = (name: string) => hasOwnProp(named, name);
  const defaultChild = rawProps?.children as ViewChild | undefined;
  const pick = (name: string) => (hasOwn(name) ? named[name] : name === 'default' ? defaultChild : undefined);
  return {
    default: defaultChild,
    named,
    has(name = 'default') {
      const val = pick(name);
      return val !== undefined && val !== null;
    },
    render(name = 'default', slotProps?: Record<string, unknown>, fallback: ViewChild = null) {
      const candidate = name === 'default' && pick('default') === undefined ? defaultChild : pick(name);
      if (candidate === undefined || candidate === null) return fallback ?? null;
      return typeof candidate === 'function' && slotProps !== undefined
        ? (candidate as (p?: Record<string, unknown>) => ViewChild)(slotProps)
        : (candidate as ViewChild);
    },
  };
}

export function useSlots(): ComponentSlotsMap {
  const ctxSlots = useComponentContext(ACTIVE_SLOTS_CTX);
  if (ctxSlots) return ctxSlots;
  const frame = componentFrameStack[componentFrameStack.length - 1];
  if (frame) return frame.slots;
  return createComponentSlotsMap(null);
}

export interface SlotProps {
  name?: string;
  slotProps?: Record<string, unknown>;
  fallback?: ViewChild;
  children?: ViewChild;
}

export const Slot = defineComponent<SlotProps>(
  (props) => {
    const slots = useSlots();
    const fallback = props.fallback !== undefined ? props.fallback : props.children;
    return slots.render(props.name ?? 'default', props.slotProps, fallback ?? null);
  },
  { name: 'ValdevraSlot' }
);

export function useId(prefix = 'vwf'): string {
  const cleanPrefix = String(prefix || 'vwf').replace(/[^a-zA-Z0-9_-]/g, '') || 'vwf';
  const scope = idScopeStack[idScopeStack.length - 1];
  if (scope) {
    const seq = scope.counter++;
    return `:${scope.prefix ? `${scope.prefix}-` : ''}${cleanPrefix}-${seq}:`;
  }
  const seq = globalFallbackIdCounter++;
  return `:${cleanPrefix}-g-${seq}:`;
}

export function provideContext<T>(token: ComponentContextToken<T>, value: T): void {
  const top = contextStack[contextStack.length - 1];
  if (top) {
    top.set(token.id, value);
  }
}

export function useComponentContext<T>(token: ComponentContextToken<T>): T {
  for (let i = contextStack.length - 1; i >= 0; i--) {
    if (contextStack[i].has(token.id)) {
      return contextStack[i].get(token.id) as T;
    }
  }
  return token.defaultValue;
}

function pushFrameHook<K extends 'mountCallbacks' | 'cleanupCallbacks' | 'errorCapturedHandlers'>(
  key: K,
  fn: ActiveComponentFrame[K][number]
): void {
  const frame = componentFrameStack[componentFrameStack.length - 1];
  if (frame) (frame[key] as Array<typeof fn>).push(fn);
}

export function onMount(fn: () => void | (() => void)): void {
  pushFrameHook('mountCallbacks', fn);
}

export function onCleanup(fn: () => void): void {
  pushFrameHook('cleanupCallbacks', fn);
}

export function onErrorCaptured(handler: (error: Error) => boolean | void): void {
  pushFrameHook('errorCapturedHandlers', handler);
}

// ---------------------------------------------------------------------------
// Structural Control Flow, Portal, Lazy Components, Suspense & ErrorBoundary
// ---------------------------------------------------------------------------

function clampTimerMs(ms: number | undefined): number | undefined {
  return ms !== undefined && Number.isFinite(ms) && ms > 0
    ? sanitizeSafeTimeoutMs(ms, 1, 1)
    : undefined;
}

export interface ShowProps {
  when: boolean | unknown | (() => unknown);
  fallback?: ViewChild;
  /** When `true`, remounts children whenever the truthy value identity changes. Default: auto (`true` for callback children, `false` for static children). */
  keyed?: boolean;
  children: ViewChild | ((value: any) => ViewChild);
}

export const Show: ComponentType<ShowProps> = Object.assign(
  (props: ShowProps): ViewChild => {
    return () => {
      const cond = typeof props.when === 'function' ? (props.when as () => unknown)() : props.when;
      if (cond) {
        return typeof props.children === 'function'
          ? (props.children as (v: any) => ViewChild)(cond)
          : props.children;
      }
      return props.fallback ?? null;
    };
  },
  { $$typeof: VWF_COMPONENT as typeof VWF_COMPONENT, displayName: 'ValdevraShow' }
);

export interface ForProps<T> {
  each: readonly T[] | (() => readonly T[]);
  keyFn?: (item: T, index: number) => string | number;
  fallback?: ViewChild;
  children: (item: T, index: number) => ViewChild;
}

export function For<T>(props: ForProps<T>): ViewChild {
  return {
    $$typeof: VWF_ELEMENT,
    type: VWF_FOR,
    key: null,
    props: props as unknown as ValdevraElementProps<Record<string, any>>,
  };
}

export interface PortalProps {
  target: DomElementLike | (() => DomElementLike | null | undefined) | null;
  children?: ViewChild;
  ssrFallback?: ViewChild;
}

export function Portal(props: PortalProps): ValdevraElement<PortalProps> {
  return {
    $$typeof: VWF_ELEMENT,
    type: VWF_PORTAL,
    key: null,
    props: props as ValdevraElementProps<PortalProps>,
  };
}

export function Dynamic<TProps extends Record<string, any> = Record<string, any>>(props: {
  component: string | ComponentType<TProps> | (() => string | ComponentType<TProps> | null);
  props?: TProps;
  fallback?: ViewChild;
  children?: ViewChild;
}): ViewChild {
  return () => {
    const comp =
      typeof props.component === 'function' && (props.component as ComponentType<any>).$$typeof !== VWF_COMPONENT
        ? (props.component as () => string | ComponentType<TProps> | null)()
        : (props.component as string | ComponentType<TProps>);
    if (!comp) return props.fallback ?? null;
    return h(comp as any, (props.props ?? null) as any, props.children);
  };
}

export interface LazyComponentState<TProps extends Record<string, any>> {
  status: 'idle' | 'loading' | 'resolved' | 'rejected';
  loaded: ComponentType<TProps> | null;
  error: unknown;
  promise: Promise<void> | null;
}

export interface LazyComponentOptions {
  name?: string;
  retries?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
}

export function lazyComponent<TProps extends Record<string, any> = Record<string, any>>(
  loader: () => Promise<ComponentType<TProps> | { default: ComponentType<TProps> }>,
  options: LazyComponentOptions = {}
): ComponentType<TProps> & { preload(): Promise<ComponentType<TProps>>; reset(): void } {
  const trigger = signal(0);
  const maxRetries =
    options.retries !== undefined && Number.isFinite(options.retries)
      ? Math.max(0, Math.floor(options.retries))
      : 0;
  const retryDelay = clampTimerMs(options.retryDelayMs);
  const attemptTimeout = clampTimerMs(options.timeoutMs);
  let epoch = 0;
  let cancelRetryDelay: (() => void) | null = null;
  const state: LazyComponentState<TProps> = {
    status: 'idle',
    loaded: null,
    error: null,
    promise: null,
  };

  const stopRetryDelay = () => {
    const cancel = cancelRetryDelay;
    cancelRetryDelay = null;
    cancel?.();
  };

  const runAttempt = () =>
    !attemptTimeout
      ? loader()
      : new Promise<ComponentType<TProps> | { default: ComponentType<TProps> }>((res, rej) => {
          const t = setTimeout(
            () => rej(new ValdevraViewError(`Lazy component timed out after ${attemptTimeout}ms`, 'LAZY_COMPONENT_TIMEOUT')),
            attemptTimeout
          );
          Promise.resolve().then(loader).then(res, rej).finally(() => clearTimeout(t));
        });

  function ensureLoaded(): Promise<void> {
    if (state.promise) return state.promise;
    const myEpoch = epoch;
    state.status = 'loading';
    state.error = null;
    state.promise = (async () => {
      let lastErr: unknown;
      for (let i = 0; i <= maxRetries; i++) {
        if (myEpoch !== epoch) return;
        try {
          const mod = await runAttempt();
          if (myEpoch !== epoch) return;
          state.loaded = typeof mod === 'function' ? mod : mod.default;
          state.status = 'resolved';
          trigger.set((n) => n + 1);
          return;
        } catch (err) {
          lastErr = err;
          if (myEpoch !== epoch) return;
          if (i < maxRetries && retryDelay) {
            await new Promise<void>((resolve) => {
              let settled = false;
              const finish = () => {
                if (settled) return;
                settled = true;
                clearTimeout(t);
                if (cancelRetryDelay === finish) cancelRetryDelay = null;
                resolve();
              };
              const t = setTimeout(finish, retryDelay);
              cancelRetryDelay = finish;
            });
          }
        }
      }
      if (myEpoch !== epoch) return;
      state.error = lastErr;
      state.status = 'rejected';
      trigger.set((n) => n + 1);
    })();
    return state.promise;
  }

  const LazyWrapper = defineComponent<TProps>(
    (props) => {
      return () => {
        trigger.get();
        if (state.status === 'resolved' && state.loaded) {
          return h(state.loaded, props as any);
        }
        if (state.status === 'rejected') {
          throw state.error instanceof Error
            ? state.error
            : new ValdevraViewError('Failed to load lazy component', 'LAZY_COMPONENT_ERROR');
        }
        throw ensureLoaded();
      };
    },
    { name: options.name ?? 'LazyComponent' }
  ) as ComponentType<TProps> & { preload(): Promise<ComponentType<TProps>>; reset(): void };

  LazyWrapper.preload = async () => {
    await ensureLoaded();
    if (state.status === 'rejected' || state.error) throw state.error;
    if (!state.loaded) {
      throw new ValdevraViewError(
        'Lazy component was reset before loading completed',
        'LAZY_COMPONENT_RESET'
      );
    }
    return state.loaded;
  };

  LazyWrapper.reset = () => {
    epoch += 1;
    stopRetryDelay();
    state.status = 'idle';
    state.loaded = null;
    state.error = null;
    state.promise = null;
    trigger.set((n) => n + 1);
  };

  return LazyWrapper;
}

export interface ErrorBoundaryProps {
  fallback: ViewChild | ((error: Error, reset: () => void) => ViewChild);
  onError?: (error: Error) => void;
  resetKeys?: readonly unknown[] | (() => readonly unknown[]);
  onReset?: (details: { reason: 'manual' | 'resetKeys'; error: Error }) => void;
  children?: ViewChild;
}

export const ErrorBoundary = defineComponent<ErrorBoundaryProps>(
  (props) => {
    return props.children ?? null;
  },
  { name: 'ValdevraErrorBoundary' }
);

export interface SuspenseProps {
  fallback: ViewChild;
  onPending?: () => void;
  onResolve?: () => void;
  timeoutMs?: number;
  children?: ViewChild;
}

export const Suspense = defineComponent<SuspenseProps>(
  (props) => {
    return props.children ?? null;
  },
  { name: 'ValdevraSuspense' }
);

// ---------------------------------------------------------------------------
// HTML Escaping, Attribute Security & Independent Server-Side / Streaming Renderer
// ---------------------------------------------------------------------------

const URL_BEARING_ATTRS = new Set(
  'href,xlink:href,src,action,formaction,poster,cite,data,background'.split(',')
);

function isSafeAttrName(name: string): boolean {
  if (!name || UNSAFE_PROP_KEYS.has(name) || name.toLowerCase() === 'srcdoc') return false;
  if (/[\s/>="'`\u0000-\u001f]/.test(name)) return false;
  if (/^on(?:$|[a-z])/i.test(name)) return false;
  return true;
}

const LOWER_ATTR_ALIASES = new Set(
  'tabIndex,readOnly,maxLength,minLength,colSpan,rowSpan,autoComplete,autoFocus,inputMode,spellCheck,noValidate,crossOrigin,referrerPolicy,contentEditable,enterKeyHint,autoCapitalize,autoCorrect'.split(',')
);

function normalizeAttrName(rawKey: string): string {
  return rawKey === 'className'
    ? 'class'
    : rawKey === 'htmlFor'
      ? 'for'
      : LOWER_ATTR_ALIASES.has(rawKey)
        ? rawKey.toLowerCase()
        : rawKey;
}

function isSafeAttrUrl(attrName: string, value: string): boolean {
  const lo = attrName.toLowerCase();
  const ok = (v: string): boolean => {
    // eslint-disable-next-line no-control-regex
    const c = v.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
    if (/^(?:\/?\\|javascript:|vbscript:)/.test(c) || BAD_HTTP_RE.test(c) || hasHttpUserinfo(c)) return false;
    return !c.startsWith('data:') || (c.startsWith('data:image/') && (lo === 'src' || !c.startsWith('data:image/svg')));
  };
  if (lo !== 'srcset' && lo !== 'imagesrcset') return !URL_BEARING_ATTRS.has(lo) || ok(value);
  const parts = value.split(',');
  for (let i = 0; i < parts.length; i++) {
    let cand = parts[i].trim();
    if (!cand) continue;
    if (/^data:[^,\s]*$/i.test(cand) && i + 1 < parts.length) cand += `,${parts[++i]}`;
    if (!ok(cand.split(/\s+/)[0] ?? '')) return false;
  }
  return true;
}

function camelToKebabCss(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

const CSS_URL_FN_RE = /url\(\s*(?:'([^']*)'|"([^"]*)"|([^)]*))\s*\)/gi;

function isSafeCssProp(name: string): boolean {
  if (!name || UNSAFE_PROP_KEYS.has(name)) return false;
  const lo = name.toLowerCase();
  return lo !== 'behavior' && lo !== '-moz-binding' && CSS_PROP_NAME_RE.test(name);
}

function isSafeStyleVal(val: string): boolean {
  if (UNSAFE_CSS_RE.test(val)) return false;
  CSS_URL_FN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CSS_URL_FN_RE.exec(val)) !== null) {
    if (!isSafeAttrUrl('src', (m[1] ?? m[2] ?? m[3] ?? '').trim())) return false;
  }
  return true;
}

function splitCssDecls(raw: string): string[] {
  const out: string[] = [];
  let start = 0;
  let depth = 0;
  let q = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (q) {
      if (ch === '\\') i++;
      else if (ch === q) q = '';
    } else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    else if (ch === ';' && !depth) {
      out.push(raw.slice(start, i));
      start = i + 1;
    }
  }
  if (start < raw.length) out.push(raw.slice(start));
  return out;
}

function formatSafeStyle(style: unknown): string {
  const out: string[] = [];
  if (style && typeof style === 'object') {
    for (const [k, v] of Object.entries(style as Record<string, unknown>)) {
      if (v != null && v !== '') {
        const s = String(v);
        if (isSafeCssProp(k) && splitCssDecls(s).length === 1 && isSafeStyleVal(s)) {
          out.push(`${k[0] === '-' ? k : camelToKebabCss(k)}:${s}`);
        }
      }
    }
    return out.join(';');
  }
  const raw = String(style ?? '');
  if (!raw || CONTROL_CHAR_RE.test(raw) || /<\/?style/i.test(raw)) return '';
  for (const decl of splitCssDecls(raw)) {
    const i = decl.indexOf(':');
    if (i > 0) {
      const p = decl.slice(0, i).trim();
      const v = decl.slice(i + 1).trim();
      if (p && v && isSafeCssProp(p) && isSafeStyleVal(v)) out.push(`${p}:${v}`);
    }
  }
  return out.join(';');
}

export interface SerializedIslandMeta {
  id: string;
  name: string;
  props: Record<string, unknown>;
}

export interface SsrViewRenderResult {
  html: string;
  islands: SerializedIslandMeta[];
  durationMs: number;
  errorCount: number;
}

export interface RenderViewOptions {
  maxDepth?: number;
  hydrationMarkers?: boolean;
  idPrefix?: string;
}

export interface StreamViewOptions {
  maxDepth?: number;
  hydrationMarkers?: boolean;
  idPrefix?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  nonce?: string;
  onError?: (error: Error) => void;
}

interface PendingSuspenseBoundary {
  id: number;
  promise: Promise<unknown>;
  renderResolved: () => string;
}

function isThenable(val: unknown): val is Promise<unknown> {
  return typeof val === 'object' && val !== null && typeof (val as { then?: unknown }).then === 'function';
}

function buildSerializableIslandProps(
  compFn: ComponentType<any>,
  nodeProps: Record<string, unknown>
): Record<string, unknown> {
  const rawIslandProps = mergeSafeProps(
    compFn.defaultProps as Record<string, unknown> | undefined,
    nodeProps
  );
  const serializableProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawIslandProps)) {
    if (isReservedPropKey(k) || typeof v === 'function') {
      continue;
    }
    serializableProps[k] = v;
  }
  return serializableProps;
}

function isReservedPropKey(k: string): boolean {
  return UNSAFE_PROP_KEYS.has(k) || k === 'children' || k === 'slots' || k === 'ref' || k === 'key';
}

function renderIntrinsicAttrsToString(props: Record<string, unknown>): {
  attrs: string[];
  trustedHtml: string | null;
} {
  const attrs: string[] = [];
  let trustedHtml: string | null = null;

  for (const [rawKey, rawVal] of Object.entries(props)) {
    if (isReservedPropKey(rawKey) || rawVal === undefined || rawVal === null) {
      continue;
    }
    if (rawKey === 'trustedHtml' && typeof rawVal === 'string') {
      trustedHtml = rawVal;
      continue;
    }
    if (rawKey === 'sanitizedHtml' && typeof rawVal === 'string') {
      trustedHtml = sanitizeHtmlSubset(rawVal);
      continue;
    }
    if (rawKey.startsWith('on') && typeof rawVal === 'function') {
      continue;
    }
    const attrName = normalizeAttrName(rawKey);
    if (!isSafeAttrName(attrName)) continue;

    const resolved = typeof rawVal === 'function' ? (rawVal as () => unknown)() : rawVal;
    if (resolved === false || resolved === null || resolved === undefined) continue;
    if (resolved === true) {
      attrs.push(attrName);
    } else if (attrName === 'style') {
      const css = formatSafeStyle(resolved);
      if (css) attrs.push(`style="${escapeHtmlAttr(css)}"`);
    } else {
      const strVal = String(resolved);
      if (!isSafeAttrUrl(attrName, strVal)) continue;
      attrs.push(`${attrName}="${escapeHtmlAttr(strVal)}"`);
    }
  }

  return { attrs, trustedHtml };
}

function resolveForChildren<T>(forProps: ForProps<T>, depth: number): ViewChild {
  const list = typeof forProps.each === 'function' ? forProps.each() : forProps.each;
  if (!list || list.length === 0) {
    return forProps.fallback ?? null;
  }
  return list.map((item, idx) => {
    const child = forProps.children(item, idx);
    if (forProps.keyFn && isValdevraElement(child) && (child.key === null || child.key === undefined)) {
      return {
        ...child,
        key: forProps.keyFn(item, idx),
      };
    }
    return child;
  });
}

function wrapIslandHtml(
  compFn: ComponentType<any>,
  props: Record<string, unknown>,
  seq: number,
  innerHtml: string
): { html: string; meta: SerializedIslandMeta } {
  const id = `vwf_island_${seq}`;
  const name = compFn.displayName || compFn.name || 'Island';
  const serializableProps = buildSerializableIslandProps(compFn, props);
  const encodedProps = escapeHtmlAttr(safeSerializeJsonState(serializableProps, `island "${name}" props`));
  return {
    html: `<div data-vwf-island="${escapeHtmlAttr(name)}" data-vwf-island-id="${id}" data-vwf-props="${encodedProps}">${innerHtml}</div>`,
    meta: { id, name, props: serializableProps },
  };
}

function sanitizeTagName(rawType: unknown): string | null {
  const tag = String(rawType).replace(/[^a-zA-Z0-9:-]/g, '');
  return /^[a-zA-Z]/.test(tag) ? tag : null;
}

function renderOpeningTag(
  rawType: unknown,
  props: Record<string, unknown>
): { tag: string; open: string; isVoid: boolean; trustedHtml: string | null } | null {
  const tag = sanitizeTagName(rawType);
  if (!tag) return null;
  const { attrs, trustedHtml } = renderIntrinsicAttrsToString(props);
  return {
    tag,
    open: attrs.length > 0 ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`,
    isVoid: VOID_HTML_TAGS.has(tag.toLowerCase()),
    trustedHtml,
  };
}

function pushComponentScope(compFn: ComponentType<any>, props: Record<string, unknown>): ActiveComponentFrame {
  const scopeMap = new Map<symbol, unknown>();
  const slotsMap = createComponentSlotsMap(props);
  if (compFn !== Slot) scopeMap.set(ACTIVE_SLOTS_CTX.id, slotsMap);
  const frame: ActiveComponentFrame = {
    mountCallbacks: [],
    cleanupCallbacks: [],
    errorCapturedHandlers: [],
    slots: slotsMap,
  };
  contextStack.push(scopeMap);
  componentFrameStack.push(frame);
  return frame;
}

/** @internal Runs a static tree-inspection callback with component context and slot scope active. */
export function withStaticComponentScope<T>(
  compFn: ComponentType<any>,
  props: Record<string, unknown>,
  fn: () => T
): T {
  pushComponentScope(compFn, props);
  try {
    return fn();
  } finally {
    componentFrameStack.pop();
    contextStack.pop();
  }
}

function notifyErrorCaptured(frame: ActiveComponentFrame, err: unknown): boolean {
  if (isThenable(err)) return false;
  const errObj = toErrObj(err);
  for (const hFn of frame.errorCapturedHandlers) {
    try {
      if (hFn(errObj) === false) return true;
    } catch {
      // ignore hook errors
    }
  }
  return false;
}

const RAW_TMPL_SKIP_RE = /^(?:script|style|textarea|title|xmp|noembed|noframes|iframe)$/i;
const RAW_TMPL_CLOSE_RES = new Map<string, RegExp>();
const TMPL_TAG_RE = /(\/?)([a-zA-Z][\w.:-]*)/y;

function neutralizeUnmatchedTemplateClose(html: string): string {
  const len = html.length;
  let depth = 0;
  let out = '';
  let last = 0;
  let i = 0;
  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    if (html.startsWith('<!--', lt)) {
      HTML_COMMENT_RE.lastIndex = lt;
      const cm = HTML_COMMENT_RE.exec(html);
      i = cm ? lt + cm[0].length : len;
    } else if (html.startsWith('<![CDATA[', lt)) {
      const e = html.indexOf(']]>', lt + 9);
      i = e < 0 ? len : e + 3;
    } else if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const e = html.indexOf('>', lt + 2);
      i = e < 0 ? len : e + 1;
    } else {
      TMPL_TAG_RE.lastIndex = lt + 1;
      const m = TMPL_TAG_RE.exec(html);
      if (!m) {
        i = lt + 1;
        continue;
      }
      const gt = scanTagEnd(html, lt + m[0].length);
      const end = gt < 0 ? len : gt + 1;
      const tag = m[2].toLowerCase();
      if (tag === 'template') {
        if (m[1]) {
          if (depth > 0) depth--;
          else {
            out += `${html.slice(last, lt)}&lt;${html.slice(lt + 1, end)}`;
            last = end;
          }
        } else depth++;
        i = end;
      } else if (!m[1] && RAW_TMPL_SKIP_RE.test(tag)) {
        let cm = RAW_TMPL_CLOSE_RES.get(tag);
        if (!cm) {
          cm = new RegExp(`</${tag}(?=[\\s/>]|$)`, 'gi');
          RAW_TMPL_CLOSE_RES.set(tag, cm);
        }
        cm.lastIndex = end;
        const hit = cm.exec(html);
        if (!hit) break;
        const cg = scanTagEnd(html, hit.index + hit[0].length - 1);
        i = cg < 0 ? len : cg + 1;
      } else i = end;
    }
  }
  return last ? out + html.slice(last) : html;
}

function createSerializedTreeRenderer(config: {
  maxDepth: number;
  withMarkers: boolean;
  islands?: SerializedIslandMeta[];
  pending?: PendingSuspenseBoundary[];
  onBoundaryError?: (error: Error) => void;
  onRecoveredError?: () => void;
}) {
  let islandSeq = 0;
  let suspenseSeq = 0;

  function renderNode(node: ViewChild, depth: number): string {
    if (depth > config.maxDepth) {
      throw new ValdevraViewError(
        `Maximum view render depth (${config.maxDepth}) exceeded`,
        'MAX_RENDER_DEPTH'
      );
    }
    if (isNullishOrBool(node)) return '';
    const wrapM = (tag: string, inner: string) => (config.withMarkers ? `<!--${tag}-->${inner}<!--/${tag}-->` : inner);
    if (typeof node === 'function') {
      return wrapM('vwf-d', renderNode((node as ViewAccessor)(), depth + 1));
    }
    if (Array.isArray(node)) return node.map((item) => renderNode(item, depth + 1)).join('');
    if (isTextOrNum(node) || !isValdevraElement(node)) return escapeHtmlText(toSafeString(node));
    if (node.type === VWF_FRAGMENT || node.type === Fragment) {
      return renderNode(node.props.children ?? null, depth + 1);
    }
    if (node.type === VWF_PORTAL || node.type === Portal) {
      const portalProps = node.props as unknown as PortalProps;
      return portalProps.ssrFallback !== undefined
        ? renderNode(portalProps.ssrFallback, depth + 1)
        : '';
    }
    if (node.type === VWF_FOR || node.type === For) {
      return wrapM('vwf-for', renderNode(resolveForChildren(node.props as unknown as ForProps<any>, depth), depth + 1));
    }
    if (node.type === ErrorBoundary) {
      const ebProps = node.props as unknown as ErrorBoundaryProps;
      try {
        return wrapM('vwf-eb', renderNode(ebProps.children ?? null, depth + 1));
      } catch (err) {
        if (isThenable(err)) throw err;
        config.onRecoveredError?.();
        const errObj = toErrObj(err);
        ebProps.onError?.(errObj);
        config.onBoundaryError?.(errObj);
        const fb = typeof ebProps.fallback === 'function' ? ebProps.fallback(errObj, () => {}) : ebProps.fallback;
        return wrapM('vwf-eb', renderNode(fb, depth + 1));
      }
    }
    if (node.type === Suspense) {
      const spProps = node.props as unknown as SuspenseProps;
      try {
        return renderNode(spProps.children ?? null, depth + 1);
      } catch (err) {
        if (isThenable(err)) {
          let boundaryRejection: Error | null = null;
          // Eagerly attach rejection handler so cancelled/aborted/sibling-failed trees never leak UnhandledPromiseRejection
          void Promise.resolve(err).catch((rejErr) => {
            boundaryRejection = toErrObj(rejErr);
          });
          if (!config.pending) return renderNode(spProps.fallback, depth + 1);
          suspenseSeq += 1;
          const sid = suspenseSeq;
          const capturedContexts = contextStack.slice();
          const currentIdScope = idScopeStack[idScopeStack.length - 1];
          const boundaryPrefix = `${currentIdScope?.prefix ? `${currentIdScope.prefix}-` : ''}s${sid}`;
          const fallbackHtml = renderNode(spProps.fallback, depth + 1);
          config.pending.push({
            id: sid,
            promise: err,
            renderResolved: () => {
              const prevCtx = contextStack.splice(0, contextStack.length, ...capturedContexts);
              idScopeStack.push({ prefix: boundaryPrefix, counter: 0 });
              try {
                return renderNode(spProps.children ?? null, depth + 1);
              } catch (innerErr) {
                const errObj =
                  isThenable(innerErr) && boundaryRejection !== null
                    ? boundaryRejection
                    : toErrObj(innerErr);
                config.onBoundaryError?.(errObj);
                return `<div data-vwf-stream-error="true">${escapeHtmlText(errObj.message)}</div>`;
              } finally {
                idScopeStack.pop();
                contextStack.splice(0, contextStack.length, ...prevCtx);
              }
            },
          });
          return `<div id="vwf-b-${sid}">${fallbackHtml}</div>`;
        }
        throw err;
      }
    }
    if (typeof node.type === 'function') {
      const compFn = node.type;
      const frame = pushComponentScope(compFn, node.props as Record<string, unknown>);
      try {
        const innerHtml = renderNode(compFn(node.props), depth + 1);
        if (compFn.island) {
          islandSeq += 1;
          const wrapped = wrapIslandHtml(
            compFn,
            node.props as Record<string, unknown>,
            islandSeq,
            innerHtml
          );
          config.islands?.push(wrapped.meta);
          return wrapped.html;
        }
        return innerHtml;
      } catch (err) {
        notifyErrorCaptured(frame, err);
        throw err;
      } finally {
        componentFrameStack.pop();
        contextStack.pop();
      }
    }
    const elMeta = renderOpeningTag(node.type, node.props as Record<string, unknown>);
    if (!elMeta) return '';
    if (elMeta.isVoid) return elMeta.open;
    const childrenHtml =
      elMeta.trustedHtml !== null
        ? elMeta.trustedHtml
        : renderNode(node.props.children ?? null, depth + 1);
    return `${elMeta.open}${childrenHtml}</${elMeta.tag}>`;
  }

  return renderNode;
}

export function renderViewToString(
  root: ViewChild,
  options: RenderViewOptions = {}
): SsrViewRenderResult {
  const start = performance.now();
  const islands: SerializedIslandMeta[] = [];
  let errorCount = 0;
  const renderNode = createSerializedTreeRenderer({
    maxDepth: clampMaxDepth(options.maxDepth, 64),
    withMarkers: Boolean(options.hydrationMarkers),
    islands,
    onRecoveredError: () => {
      errorCount += 1;
    },
  });

  return withRootRenderScope(options.idPrefix, () => {
    const html = renderNode(root, 0);
    return {
      html,
      islands,
      durationMs: Number((performance.now() - start).toFixed(2)),
      errorCount,
    };
  });
}

function withRootRenderScope<T>(idPrefix: string | undefined, fn: () => T): T {
  contextStack.push(new Map<symbol, unknown>());
  idScopeStack.push({ prefix: idPrefix ?? '', counter: 0 });
  try {
    return fn();
  } finally {
    idScopeStack.pop();
    contextStack.pop();
  }
}

export function renderViewToStream(
  root: ViewChild,
  options: StreamViewOptions = {}
): ReadableStream<Uint8Array> {
  const pending: PendingSuspenseBoundary[] = [];
  const streamNonceAttr = safeNonceAttr(options.nonce);
  const renderStreamingNode = createSerializedTreeRenderer({
    maxDepth: clampMaxDepth(options.maxDepth, 64),
    withMarkers: Boolean(options.hydrationMarkers),
    pending,
    onBoundaryError: options.onError,
  });

  let cancelled = false;
  let closed = false;
  const cancelWaiters = new Set<() => void>();

  const stopStream = () => {
    cancelled = true;
    closed = true;
    for (const w of cancelWaiters) w();
    cancelWaiters.clear();
  };

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const isStopped = () => cancelled || closed || !!options.signal?.aborted;
      const enqueueSafe = (text: string): boolean => {
        if (isStopped()) return false;
        try {
          controller.enqueue(utf8.encode(text));
          return true;
        } catch {
          stopStream();
          return false;
        }
      };

      const closeSafe = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed or cancelled by consumer
        }
      };

      if (isStopped()) {
        closeSafe();
        return;
      }
      let halted = false;
      try {
        halted = withRootRenderScope(options.idPrefix, () => !enqueueSafe(renderStreamingNode(root, 0)));
      } catch (err) {
        options.onError?.(toErrObj(err));
        throw err;
      }
      if (halted) {
        closeSafe();
        return;
      }

      const clampedMs = clampTimerMs(options.timeoutMs);
      const deadlineAt = clampedMs !== undefined ? Date.now() + clampedMs : null;

      while (pending.length > 0) {
        if (isStopped()) break;
        const nextBatch = pending.splice(0, pending.length);
        await Promise.all(
          nextBatch.map(async (boundary) => {
            if (isStopped()) return;
            let timedOut = false;
            let timerId: ReturnType<typeof setTimeout> | undefined;
            let onAbort: (() => void) | undefined;
            let wakeCancel: (() => void) | undefined;
            try {
              const racers: Array<Promise<unknown>> = [
                boundary.promise.catch(() => {}),
                new Promise<void>((r) => {
                  if (isStopped()) r();
                  else cancelWaiters.add((wakeCancel = r));
                }),
              ];
              if (deadlineAt !== null) {
                const remaining = sanitizeSafeTimeoutMs(deadlineAt - Date.now(), MAX_SAFE_TIMER_MS, 0);
                racers.push(
                  new Promise<void>((resolve) => {
                    timerId = setTimeout(() => {
                      timedOut = true;
                      resolve();
                    }, remaining);
                  })
                );
              }
              if (options.signal) {
                racers.push(
                  new Promise<void>((resolve) => {
                    if (options.signal?.aborted) {
                      resolve();
                      return;
                    }
                    onAbort = () => resolve();
                    options.signal?.addEventListener('abort', onAbort, { once: true });
                  })
                );
              }
              await Promise.race(racers);
            } finally {
              if (wakeCancel) cancelWaiters.delete(wakeCancel);
              if (timerId !== undefined) clearTimeout(timerId);
              if (onAbort && options.signal) {
                options.signal.removeEventListener('abort', onAbort);
              }
            }
            if (isStopped()) return;

            if (timedOut) {
              options.onError?.(
                new ValdevraViewError(
                  `Streaming boundary "${boundary.id}" timed out`,
                  'STREAM_TIMEOUT'
                )
              );
            }
            const resolvedHtml = timedOut
              ? `<div data-vwf-stream-timeout="true">Streaming boundary timed out</div>`
              : neutralizeUnmatchedTemplateClose(boundary.renderResolved());
            enqueueSafe(
              `<template id="vwf-t-${boundary.id}">${resolvedHtml}</template><script${streamNonceAttr}>(function(){var b=document.getElementById("vwf-b-${boundary.id}"),t=document.getElementById("vwf-t-${boundary.id}");if(b&&t){b.replaceWith(t.content);t.remove();}})();</script>`
            );
          })
        );
      }

      closeSafe();
    },
    cancel: stopStream,
  });
}

export function renderValdevraPage(options: {
  title: string;
  description?: string;
  lang?: string;
  body: ViewChild;
  state?: unknown;
  styles?: string;
  nonce?: string;
  headTags?: string;
  hydrationMarkers?: boolean;
  maxDepth?: number;
  idPrefix?: string;
}): string {
  const rendered = renderViewToString(options.body, {
    hydrationMarkers: options.hydrationMarkers,
    maxDepth: options.maxDepth,
    idPrefix: options.idPrefix,
  });
  const safeTitle = escapeHtmlText(options.title);
  const safeDesc = escapeHtmlAttr(options.description ?? 'Rendered natively by Valdevra.js View Engine');
  const rawLang = options.lang ?? '';
  const lang = escapeHtmlAttr((!CONTROL_CHAR_RE.test(rawLang) && rawLang.trim()) || 'en');
  const safeState = safeSerializeJsonState(options.state);
  const safeStyles = options.styles ? options.styles.replace(/<\/style/gi, '<\\/style') : '';
  const nonceAttr = safeNonceAttr(options.nonce);

  return `<!doctype html><html lang="${lang}"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${safeTitle}</title><meta name="description" content="${safeDesc}" />${options.headTags ?? ''}${safeStyles ? `<style${nonceAttr}>${safeStyles}</style>` : ''}</head><body><div id="valdevra-root" data-vwf-ssr="native">${rendered.html}</div><script id="__VALDEVRA_STATE__"${nonceAttr} type="application/json">${safeState}</script></body></html>`;
}

// ---------------------------------------------------------------------------
// Independent Browser DOM Engine (Fine-Grained Signal Mounting, Keyed LIS, & Hydration)
// ---------------------------------------------------------------------------

export interface DomTextLike {
  nodeType: number;
  data: string;
  parentNode: DomElementLike | null;
  remove?: () => void;
}

export interface DomElementLike {
  nodeType: number;
  tagName: string;
  childNodes?: ArrayLike<DomElementLike | DomTextLike>;
  children?: ArrayLike<DomElementLike>;
  textContent: string | null;
  innerHTML?: string;
  parentNode?: DomElementLike | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  getAttribute?(name: string): string | null;
  appendChild<T extends DomElementLike | DomTextLike>(node: T): T;
  insertBefore?<T extends DomElementLike | DomTextLike>(
    node: T,
    ref: DomElementLike | DomTextLike | null
  ): T;
  removeChild(node: DomElementLike | DomTextLike): void;
  addEventListener(
    type: string,
    listener: (ev: any) => void,
    options?: boolean | AddEventListenerOptions
  ): void;
  removeEventListener(
    type: string,
    listener: (ev: any) => void,
    options?: boolean | EventListenerOptions
  ): void;
  querySelectorAll?(selector: string): ArrayLike<DomElementLike>;
  remove?: () => void;
  namespaceURI?: string | null;
  value?: string;
  checked?: boolean;
  selected?: boolean;
  disabled?: boolean;
  multiple?: boolean;
}

export interface DomDocumentAdapter {
  createElement(tag: string): DomElementLike;
  createElementNS?(namespaceURI: string, qualifiedName: string): DomElementLike;
  createTextNode(text: string): DomTextLike;
  createComment?(data: string): DomTextLike;
}

export interface RenderHostAdapter {
  createElement(tag: string, namespace?: ElementNamespace): DomElementLike;
  createTextNode(text: string): DomTextLike;
  createComment(data: string): DomTextLike;
  insertNode(
    parent: DomElementLike,
    node: DomElementLike | DomTextLike,
    beforeRef: DomElementLike | DomTextLike | null
  ): void;
  removeNode(node: DomElementLike | DomTextLike, parent?: DomElementLike | null): void;
  setAttribute(el: DomElementLike, name: string, value: string): void;
  removeAttribute(el: DomElementLike, name: string): void;
  setText(node: DomTextLike, value: string): void;
  addEventListener(
    el: DomElementLike,
    type: string,
    listener: (ev: any) => void,
    options?: boolean | AddEventListenerOptions
  ): void;
  removeEventListener(
    el: DomElementLike,
    type: string,
    listener: (ev: any) => void,
    options?: boolean | EventListenerOptions
  ): void;
}

export function createRenderHost(doc: DomDocumentAdapter): RenderHostAdapter {
  return {
    createElement: (tag, ns = 'html') =>
      ns === 'svg' && doc.createElementNS
        ? doc.createElementNS(SVG_NAMESPACE, tag)
        : ns === 'mathml' && doc.createElementNS
          ? doc.createElementNS(MATHML_NAMESPACE, tag)
          : doc.createElement(tag),
    createTextNode: (t) => doc.createTextNode(t),
    createComment: (d) => (doc.createComment ? doc.createComment(d) : doc.createTextNode('')),
    insertNode: (p, n, ref) => (ref && p.insertBefore ? p.insertBefore(n, ref) : p.appendChild(n)),
    removeNode: (n, p) => {
      if (n.parentNode) n.parentNode.removeChild(n);
      else if (n.parentNode === undefined && p) p.removeChild(n);
      else if (n.parentNode === undefined && typeof n.remove === 'function') n.remove();
    },
    setAttribute: (el, k, v) => el.setAttribute(k, v),
    removeAttribute: (el, k) => el.removeAttribute(k),
    setText: (n, v) => { n.data = v; },
    addEventListener: (el, t, l, o) => (o !== undefined ? el.addEventListener(t, l, o) : el.addEventListener(t, l)),
    removeEventListener: (el, t, l, o) => (o !== undefined ? el.removeEventListener(t, l, o) : el.removeEventListener(t, l)),
  };
}

export interface MountStats {
  nodesCreated: number;
  nodesAdopted: number;
  nodesReused: number;
  nodesMoved: number;
  nodesRemoved: number;
  reactiveUpdates: number;
  activeDisposers: number;
  errorsRecovered: number;
  hydrationMismatches: number;
}

export interface MountedViewHandle {
  unmount(): void;
  getStats(): MountStats;
}

export interface HydrationMismatchInfo {
  path: string;
  reason: 'missing-node' | 'tag-mismatch' | 'text-mismatch' | 'marker-missing' | 'extra-nodes';
  expected?: string;
  actual?: string;
}

export interface MountViewOptions {
  document?: DomDocumentAdapter;
  host?: RenderHostAdapter;
  clearContainer?: boolean;
  idPrefix?: string;
}

export interface HydrateViewOptions {
  document?: DomDocumentAdapter;
  host?: RenderHostAdapter;
  idPrefix?: string;
  onMismatch?: (info: HydrationMismatchInfo) => void;
  onMismatchStrategy?: 'recover' | 'throw';
}

export interface HydrateIslandsOptions {
  document?: DomDocumentAdapter;
  host?: RenderHostAdapter;
  idPrefix?: string;
  mode?: 'auto' | 'hydrate' | 'remount';
  onMismatch?: (info: HydrationMismatchInfo) => void;
  onMismatchStrategy?: 'recover' | 'throw';
}

function getDefaultDomAdapter(): DomDocumentAdapter {
  if (typeof globalThis !== 'undefined' && (globalThis as { document?: DomDocumentAdapter }).document) {
    return (globalThis as unknown as { document: DomDocumentAdapter }).document;
  }
  throw new ValdevraViewError(
    'No DOM document found. Pass a DomDocumentAdapter when calling mountView() outside a browser.',
    'NO_DOM_DOCUMENT'
  );
}

/**
 * Computes Longest Increasing Subsequence indices over non-negative previous positions (-1 = new node).
 * Minimizes DOM insertBefore operations during keyed list reconciliation.
 */
function computeLisIndexSet(positions: number[]): Set<number> {
  const n = positions.length;
  const result = new Set<number>();
  if (n === 0) return result;

  const tails: number[] = []; // indices in `positions`
  const predecessors = new Array<number>(n).fill(-1);

  for (let i = 0; i < n; i++) {
    const val = positions[i];
    if (val < 0) continue;

    if (tails.length === 0 || positions[tails[tails.length - 1]] < val) {
      predecessors[i] = tails.length > 0 ? tails[tails.length - 1] : -1;
      tails.push(i);
      continue;
    }

    let lo = 0;
    let hi = tails.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (positions[tails[mid]] < val) lo = mid + 1;
      else hi = mid;
    }
    if (val < positions[tails[lo]]) {
      predecessors[i] = lo > 0 ? tails[lo - 1] : -1;
      tails[lo] = i;
    }
  }

  let k = tails.length > 0 ? tails[tails.length - 1] : -1;
  while (k >= 0) {
    result.add(k);
    k = predecessors[k];
  }
  return result;
}

function createCoreDomEngine(
  host: RenderHostAdapter,
  options: {
    idPrefix?: string;
    onMismatch?: (info: HydrationMismatchInfo) => void;
    onMismatchStrategy?: 'recover' | 'throw';
  }
) {
  const stats = createEmptyMountStats();

  const namespaceStack: ElementNamespace[] = [];

  function currentNamespace(): ElementNamespace {
    return namespaceStack.length > 0 ? namespaceStack[namespaceStack.length - 1] : 'html';
  }

  function makeMarker(label: string): DomTextLike {
    const node = host.createComment(label);
    stats.nodesCreated += 1;
    return node;
  }

  function registerDisposer(target: Array<() => void>, fn: () => void) {
    target.push(fn);
    stats.activeDisposers += 1;
  }

  function runDisposers(list: Array<() => void>) {
    while (list.length > 0) {
      const fn = list.pop()!;
      stats.activeDisposers = Math.max(0, stats.activeDisposers - 1);
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  const insertNode = host.insertNode;

  function removeDomNodes(nodes: Array<DomElementLike | DomTextLike>, parent: DomElementLike | null | undefined) {
    for (const n of nodes) {
      if (n.parentNode || (n.parentNode === undefined && (parent || typeof n.remove === 'function'))) {
        host.removeNode(n, parent);
        stats.nodesRemoved += 1;
      }
    }
  }

  function reportMismatch(info: HydrationMismatchInfo) {
    stats.hydrationMismatches += 1;
    options.onMismatch?.(info);
    if (options.onMismatchStrategy === 'throw') {
      throw new ValdevraViewError(
        `Hydration mismatch at ${info.path}: ${info.reason} (expected=${info.expected ?? 'none'}, actual=${info.actual ?? 'none'})`,
        'HYDRATION_MISMATCH'
      );
    }
  }

  type ErrorSink = (err: unknown) => boolean;

  function withRestoredContexts<T>(
    scopes: Array<Map<symbol, unknown>>,
    fn: () => T,
    capturedNs?: ElementNamespace
  ): T {
    const restoreCtx = contextStack.length === 0 && scopes.length > 0;
    const restoreNs = namespaceStack.length === 0 && capturedNs !== undefined && capturedNs !== 'html';
    if (!restoreCtx && !restoreNs) {
      return fn();
    }
    if (restoreCtx) {
      for (let i = 0; i < scopes.length; i++) {
        contextStack.push(scopes[i]);
      }
    }
    if (restoreNs) {
      namespaceStack.push(capturedNs);
    }
    try {
      return fn();
    } finally {
      if (restoreNs) namespaceStack.pop();
      if (restoreCtx) contextStack.length = 0;
    }
  }

  function renderIntoArray(
    targetParent: DomElementLike,
    beforeAnchor: DomElementLike | DomTextLike | null,
    val: ViewChild,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    trackNodes?: Array<DomElementLike | DomTextLike>
  ): Array<DomElementLike | DomTextLike> {
    const baseLen = trackNodes?.length ?? 0;
    const out = appendChildView(targetParent, val, disposers, errSink, beforeAnchor, trackNodes);
    if (trackNodes) {
      trackNodes.splice(baseLen, trackNodes.length - baseLen, ...out);
    }
    return out;
  }

  function bindElementProps(
    el: DomElementLike,
    props: Record<string, unknown>,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    hydratingExisting: boolean
  ) {
    if (props.ref && typeof props.ref === 'object') {
      const refObj = props.ref as ComponentRef<any>;
      refObj.current = el;
      registerDisposer(disposers, () => {
        refObj.current = null;
      });
    }

    for (const [rawKey, rawVal] of Object.entries(props)) {
      if (isReservedPropKey(rawKey)) {
        continue;
      }

      if (rawKey === 'trustedHtml' && typeof rawVal === 'string') {
        if (!hydratingExisting) {
          el.innerHTML = rawVal; // valdevra-lint-ignore VWF_LINT_RAW_HTML: explicit trustedHtml sink
        }
        continue;
      }

      if (rawKey === 'sanitizedHtml' && typeof rawVal === 'string') {
        if (!hydratingExisting) {
          el.innerHTML = sanitizeHtmlSubset(rawVal); // valdevra-lint-ignore VWF_LINT_RAW_HTML: sanitized via sanitizeHtmlSubset()
        }
        continue;
      }

      if (rawKey.startsWith('on')) {
        if (rawKey.length <= 2) continue;
        const binding =
          typeof rawVal === 'function'
            ? { handler: rawVal as (ev: any) => void }
            : typeof rawVal === 'object' && rawVal !== null && typeof (rawVal as ViewEventBinding).handler === 'function'
              ? (rawVal as ViewEventBinding)
              : null;
        if (binding) {
          const eventName = rawKey.slice(2).toLowerCase();
          const opts: AddEventListenerOptions | undefined =
            binding.capture !== undefined || binding.once !== undefined || binding.passive !== undefined
              ? {
                  capture: binding.capture !== undefined ? !!binding.capture : undefined,
                  once: binding.once !== undefined ? !!binding.once : undefined,
                  passive: binding.passive !== undefined ? !!binding.passive : undefined,
                }
              : undefined;
          host.addEventListener(el, eventName, binding.handler, opts);
          registerDisposer(disposers, () =>
            host.removeEventListener(el, eventName, binding.handler, opts?.capture ? { capture: true } : undefined)
          );
          continue;
        }
      }

      const attrName = normalizeAttrName(rawKey);
      if (!isSafeAttrName(attrName)) continue;

      const isBoolProp =
        attrName === 'checked' ||
        attrName === 'selected' ||
        attrName === 'disabled' ||
        attrName === 'multiple' ||
        attrName === 'readonly';
      const boolPropName = attrName === 'readonly' ? 'readOnly' : attrName;

      const applyAttr = (val: unknown) => {
        if (val === false || val === null || val === undefined) {
          host.removeAttribute(el, attrName);
          if (attrName === 'value') el.value = '';
          else if (isBoolProp) (el as unknown as Record<string, boolean>)[boolPropName] = false;
        } else if (val === true) {
          if (!hydratingExisting || el.getAttribute?.(attrName) !== '') {
            host.setAttribute(el, attrName, '');
          }
          if (isBoolProp) (el as unknown as Record<string, boolean>)[boolPropName] = true;
        } else if (attrName === 'style') {
          const css = formatSafeStyle(val);
          if (!css) {
            host.removeAttribute(el, 'style');
          } else if (!hydratingExisting || el.getAttribute?.('style') !== css) {
            host.setAttribute(el, 'style', css);
          }
        } else {
          const strVal = toSafeString(val);
          if (!isSafeAttrUrl(attrName, strVal)) {
            host.removeAttribute(el, attrName);
            return;
          }
          if (!hydratingExisting || el.getAttribute?.(attrName) !== strVal) {
            host.setAttribute(el, attrName, strVal);
          }
          if (attrName === 'value' && el.value !== strVal) el.value = strVal;
        }
      };

      if (typeof rawVal === 'function') {
        let firstAttr = true;
        const stopAttr = effect(() => {
          try {
            const next = (rawVal as () => unknown)();
            if (!firstAttr) stats.reactiveUpdates += 1;
            firstAttr = false;
            applyAttr(next);
          } catch (err) {
            if (handleRegionErr(err, errSink)) return;
          }
        });
        registerDisposer(disposers, stopAttr);
      } else {
        applyAttr(rawVal);
      }
    }
  }

  interface KeyedEntry {
    key: string | number;
    nodes: Array<DomElementLike | DomTextLike>;
    disposers: Array<() => void>;
  }

  function captureScopedEffect() {
    const c = contextStack.slice();
    const ns = currentNamespace();
    return (fn: () => void) => effect(() => withRestoredContexts(c, fn, ns));
  }

  function mountForRegion(
    parent: DomElementLike,
    forProps: ForProps<any>,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    adoptedInitial?: {
      anchor: DomTextLike;
      nodes: Array<DomElementLike | DomTextLike>;
      beforeRef: DomElementLike | DomTextLike | null;
      hydrateNodes?: (
        slice: Array<DomElementLike | DomTextLike>,
        items: Array<{ key: string | number; view: ViewChild }>,
        targetParent: DomElementLike
      ) => KeyedEntry[];
    },
    beforeRef: DomElementLike | DomTextLike | null = null
  ): Array<DomElementLike | DomTextLike> {

    const endAnchor = adoptedInitial ? adoptedInitial.anchor : makeMarker('vwf-for-end');
    if (!adoptedInitial) insertNode(parent, endAnchor, beforeRef);

    let currentEntries: KeyedEntry[] = [];
    let fallbackNodes: Array<DomElementLike | DomTextLike> = [];
    let fallbackDisposers: Array<() => void> = [];
    let isFirstRun = true;

    const cleanupFor = () => {
      const p = endAnchor.parentNode ?? parent;
      clearRegion(fallbackDisposers, fallbackNodes, p);
      for (const entry of currentEntries) clearRegion(entry.disposers, entry.nodes, p);
      currentEntries = [];
      if (endAnchor.parentNode) host.removeNode(endAnchor, endAnchor.parentNode);
    };

    let stop: () => void;
    try {
      stop = captureScopedEffect()(() => {
        try {
          const rawList = typeof forProps.each === 'function' ? forProps.each() : forProps.each;
          const list = rawList ?? [];

          if (!isFirstRun) {
            stats.reactiveUpdates += 1;
          }

          const targetParent = endAnchor.parentNode ?? parent;

          if (list.length === 0) {
            for (const entry of currentEntries) clearRegion(entry.disposers, entry.nodes, targetParent);
            currentEntries = [];

            if (isFirstRun && adoptedInitial?.nodes.length) {
              if (forProps.fallback !== undefined && forProps.fallback !== null) {
                fallbackNodes = hydrateIntoParentBeforeAnchor(
                  targetParent,
                  adoptedInitial.nodes,
                  endAnchor,
                  forProps.fallback,
                  fallbackDisposers,
                  errSink,
                  'for-fallback',
                  fallbackNodes
                );
              } else {
                removeDomNodes(adoptedInitial.nodes, targetParent);
              }
              adoptedInitial.nodes.length = 0;
            } else if (fallbackNodes.length === 0 && forProps.fallback !== undefined && forProps.fallback !== null) {
              renderIntoArray(targetParent, endAnchor, forProps.fallback, fallbackDisposers, errSink, fallbackNodes);
            }
            isFirstRun = false;
            return;
          }

          if (fallbackNodes.length > 0 || fallbackDisposers.length > 0) {
            clearRegion(fallbackDisposers, fallbackNodes, targetParent);
          }

          const seenKeys = new Set<string | number>();
          const desiredItems: Array<{ key: string | number; item: any; idx: number; view?: ViewChild }> = [];
          for (let idx = 0; idx < list.length; idx++) {
            const item = list[idx];
            let baseKey: string | number;
            let preRendered: ViewChild | undefined;
            if (forProps.keyFn) {
              baseKey = forProps.keyFn(item, idx);
            } else {
              preRendered = forProps.children(item, idx);
              baseKey =
                isValdevraElement(preRendered) && preRendered.key !== null && preRendered.key !== undefined
                  ? preRendered.key
                  : idx;
            }
            let finalKey = baseKey;
            if (seenKeys.has(finalKey)) {
              let dupIdx = 1;
              const keyStr = toSafeString(baseKey);
              while (seenKeys.has(`${keyStr}#dup_${dupIdx}`)) dupIdx += 1;
              finalKey = `${keyStr}#dup_${dupIdx}`;
            }
            seenKeys.add(finalKey);
            desiredItems.push({ key: finalKey, item, idx, view: preRendered });
          }

          const resolveItemView = (d: { key: string | number; item: any; idx: number; view?: ViewChild }): ViewChild => {
            if (d.view !== undefined) return d.view;
            const child = forProps.children(d.item, d.idx);
            return forProps.keyFn && isValdevraElement(child) && (child.key === null || child.key === undefined)
              ? { ...child, key: d.key }
              : child;
          };

          if (isFirstRun && adoptedInitial?.hydrateNodes) {
            currentEntries = adoptedInitial.hydrateNodes(
              adoptedInitial.nodes,
              desiredItems.map((d) => ({ key: d.key, view: resolveItemView(d) })),
              targetParent
            );
            isFirstRun = false;
            return;
          }
          isFirstRun = false;

          // Keyed LIS Reconciliation
          const prevMap = new Map<string | number, { entry: KeyedEntry; index: number }>();
          for (let i = 0; i < currentEntries.length; i++) {
            prevMap.set(currentEntries[i].key, { entry: currentEntries[i], index: i });
          }

          const nextKeySet = new Set(desiredItems.map((d) => d.key));
          for (const oldEntry of currentEntries) {
            if (!nextKeySet.has(oldEntry.key)) clearRegion(oldEntry.disposers, oldEntry.nodes, targetParent);
          }

          const prevPositions = desiredItems.map((d) => prevMap.get(d.key)?.index ?? -1);
          const stableSet = computeLisIndexSet(prevPositions);

          const nextEntries = new Array<KeyedEntry>(desiredItems.length);
          const createdNew: KeyedEntry[] = [];
          let cursorRef: DomElementLike | DomTextLike = endAnchor;

          for (let i = desiredItems.length - 1; i >= 0; i--) {
            const d = desiredItems[i];
            const found = prevMap.get(d.key);

            if (found) {
              const entry = found.entry;
              stats.nodesReused += entry.nodes.length;
              if (!stableSet.has(i)) {
                for (const n of entry.nodes) {
                  insertNode(targetParent, n, cursorRef);
                  stats.nodesMoved += 1;
                }
              }
              nextEntries[i] = entry;
              if (entry.nodes.length > 0) cursorRef = entry.nodes[0];
            } else {
              const itemDisposers: Array<() => void> = [];
              const createdNodes: Array<DomElementLike | DomTextLike> = [];
              try {
                renderIntoArray(targetParent, cursorRef, resolveItemView(d), itemDisposers, errSink, createdNodes);
              } catch (itemErr) {
                clearRegion(itemDisposers, createdNodes, targetParent);
                for (const ne of createdNew) clearRegion(ne.disposers, ne.nodes, targetParent);
                throw itemErr;
              }
              const entry: KeyedEntry = { key: d.key, nodes: createdNodes, disposers: itemDisposers };
              nextEntries[i] = entry;
              createdNew.push(entry);
              if (createdNodes.length > 0) cursorRef = createdNodes[0];
            }
          }

          currentEntries = nextEntries;
        } catch (err) {
          if (handleRegionErr(err, errSink)) return;
        }
      });
    } catch (err) {
      cleanupFor();
      throw err;
    }

    registerDisposer(disposers, () => {
      stop();
      cleanupFor();
    });

    const outNodes: Array<DomElementLike | DomTextLike> = [];
    for (const e of currentEntries) outNodes.push(...e.nodes);
    outNodes.push(...fallbackNodes, endAnchor);
    return outNodes;
  }

  function clearRegion(
    d: Array<() => void>,
    n: Array<DomElementLike | DomTextLike>,
    p: DomElementLike | null
  ) {
    runDisposers(d);
    d.length = 0;
    removeDomNodes(n, p);
    n.length = 0;
  }

  function handleRegionErr(err: unknown, errSink: ErrorSink | null): boolean {
    if (errSink && !isThenable(err) && errSink(err)) return true;
    throw err;
  }

  function isTextLikeSlot(v: unknown): v is string | number | null | undefined | boolean {
    return isTextOrNum(v) || isNullishOrBool(v);
  }

  function isMemoEl(v: unknown): ValdevraElement | null {
    return isValdevraElement(v) && typeof v.type === 'function' && v.type.memoCompare ? v : null;
  }

  function matchesMemo(prev: ValdevraElement | null, next: unknown): next is ValdevraElement {
    return Boolean(
      prev &&
      isValdevraElement(next) &&
      typeof next.type === 'function' &&
      next.type === prev.type &&
      next.type.memoCompare?.(prev.props, next.props)
    );
  }

  function cleanupRegionMount(
    innerDisposers: Array<() => void>,
    currentNodes: Array<DomElementLike | DomTextLike>,
    anchor: DomTextLike,
    parent: DomElementLike,
    extra?: () => void
  ) {
    extra?.();
    clearRegion(innerDisposers, currentNodes, anchor.parentNode ?? parent);
    if (anchor.parentNode) removeDomNodes([anchor], anchor.parentNode);
  }

  function bindRegionDispose(
    disposers: Array<() => void>,
    stop: () => void,
    innerDisposers: Array<() => void>,
    currentNodes: Array<DomElementLike | DomTextLike>,
    anchor: DomTextLike,
    parent: DomElementLike,
    extra?: () => void
  ) {
    registerDisposer(disposers, () =>
      cleanupRegionMount(innerDisposers, currentNodes, anchor, parent, () => {
        extra?.();
        stop();
      })
    );
  }

  function mountReactiveRegion(
    parent: DomElementLike,
    anchor: DomTextLike,
    disposers: Array<() => void>,
    runInit: (currentNodes: Array<DomElementLike | DomTextLike>, innerDisposers: Array<() => void>) => () => void,
    extraCleanup?: () => void
  ): Array<DomElementLike | DomTextLike> {
    const currentNodes: Array<DomElementLike | DomTextLike> = [];
    const innerDisposers: Array<() => void> = [];
    let stop: () => void;
    try {
      stop = runInit(currentNodes, innerDisposers);
    } catch (err) {
      cleanupRegionMount(innerDisposers, currentNodes, anchor, parent, extraCleanup);
      throw err;
    }
    bindRegionDispose(disposers, stop, innerDisposers, currentNodes, anchor, parent, extraCleanup);
    return [...currentNodes, anchor];
  }

  function mountDynamicSlot(
    parent: DomElementLike,
    accessor: ViewAccessor,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    anchor: DomTextLike,
    hydrateFirst?: (
      nextVal: ViewChild,
      innerDisposers: Array<() => void>,
      setSlot: (txt: DomTextLike | null, nodes: Array<DomElementLike | DomTextLike>) => void
    ) => void
  ): Array<DomElementLike | DomTextLike> {
    let textNodeSlot: DomTextLike | null = null;
    let prevMemoEl: ValdevraElement | null = null;
    let isFirstRun = true;
    return mountReactiveRegion(parent, anchor, disposers, (currentNodes, innerDisposers) =>
      captureScopedEffect()(() => {
        try {
          const nextVal = accessor();
          if (!isFirstRun) stats.reactiveUpdates += 1;

          if (isFirstRun && hydrateFirst) {
            isFirstRun = false;
            prevMemoEl = isMemoEl(nextVal);
            hydrateFirst(nextVal, innerDisposers, (txt, nodes) => {
              textNodeSlot = txt;
              currentNodes.length = 0;
              currentNodes.push(...nodes);
            });
            return;
          }

          if (!isFirstRun && matchesMemo(prevMemoEl, nextVal)) {
            prevMemoEl = nextVal;
            return;
          }
          isFirstRun = false;

          if (textNodeSlot !== null && isTextLikeSlot(nextVal)) {
            host.setText(textNodeSlot, isNullishOrBool(nextVal) ? '' : String(nextVal));
            prevMemoEl = null;
            return;
          }

          const targetParent = anchor.parentNode ?? parent;
          clearRegion(innerDisposers, currentNodes, targetParent);
          textNodeSlot = null;

          if (isTextOrNum(nextVal)) {
            const txt = host.createTextNode(String(nextVal));
            stats.nodesCreated += 1;
            insertNode(targetParent, txt, anchor);
            textNodeSlot = txt;
            currentNodes.push(txt);
            prevMemoEl = null;
            return;
          }

          prevMemoEl = isMemoEl(nextVal);
          renderIntoArray(targetParent, anchor, nextVal, innerDisposers, errSink, currentNodes);
        } catch (err) {
          if (handleRegionErr(err, errSink)) return;
        }
      })
    );
  }

  function mountPortalRegion(
    parent: DomElementLike,
    portalProps: PortalProps,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    beforeRef: DomElementLike | DomTextLike | null = null
  ): Array<DomElementLike | DomTextLike> {
    const anchor = makeMarker('vwf-portal');
    insertNode(parent, anchor, beforeRef);
    const pDisposers: Array<() => void> = [];
    const pNodes: Array<DomElementLike | DomTextLike> = [];
    let activeTarget: DomElementLike | null = null;

    const syncTarget = (next: DomElementLike | null | undefined) => {
      const normalized = next ?? null;
      if (normalized === activeTarget) return;
      clearRegion(pDisposers, pNodes, activeTarget);
      activeTarget = normalized;
      if (activeTarget) {
        pNodes.push(...appendChildView(activeTarget, portalProps.children ?? null, pDisposers, errSink));
      }
    };

    const stopTarget =
      typeof portalProps.target === 'function'
        ? captureScopedEffect()(() => syncTarget((portalProps.target as () => DomElementLike | null | undefined)()))
        : (syncTarget(portalProps.target), null);

    registerDisposer(disposers, () => {
      stopTarget?.();
      clearRegion(pDisposers, pNodes, activeTarget);
      activeTarget = null;
      if (anchor.parentNode) host.removeNode(anchor, anchor.parentNode);
    });
    return [anchor];
  }

  function mountShowRegion(
    parent: DomElementLike,
    showProps: ShowProps,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    hydrationSlice?: {
      anchor: DomTextLike;
      ssrNodes: Array<DomElementLike | DomTextLike>;
      path: string;
    },
    beforeRef: DomElementLike | DomTextLike | null = null
  ): Array<DomElementLike | DomTextLike> {
    const anchor = hydrationSlice ? hydrationSlice.anchor : makeMarker('vwf-show');
    if (!hydrationSlice) insertNode(parent, anchor, beforeRef);
    let isFirstRun = true;
    let prevTruthy = false;
    let prevValue: unknown = undefined;
    const isCallback = typeof showProps.children === 'function';
    const isKeyed = showProps.keyed ?? isCallback;

    return mountReactiveRegion(parent, anchor, disposers, (currentNodes, innerDisposers) =>
      captureScopedEffect()(() => {
        try {
          const value = typeof showProps.when === 'function' ? (showProps.when as () => unknown)() : showProps.when;
          const truthy = Boolean(value);
          if (!isFirstRun) {
            if (truthy === prevTruthy && (!truthy || !isKeyed || Object.is(value, prevValue))) {
              prevValue = value;
              return;
            }
            stats.reactiveUpdates += 1;
          }
          prevTruthy = truthy;
          prevValue = value;
          const firstHydrate = isFirstRun && hydrationSlice !== undefined;
          isFirstRun = false;

          const targetParent = anchor.parentNode ?? parent;
          if (!firstHydrate) clearRegion(innerDisposers, currentNodes, targetParent);

          const nextView: ViewChild = truthy
            ? isCallback
              ? (showProps.children as (v: any) => ViewChild)(value)
              : (showProps.children as ViewChild)
            : (showProps.fallback ?? null);
          if (firstHydrate) {
            hydrateIntoParentBeforeAnchor(targetParent, hydrationSlice!.ssrNodes, anchor, nextView, innerDisposers, errSink, hydrationSlice!.path, currentNodes);
          } else {
            renderIntoArray(targetParent, anchor, nextView, innerDisposers, errSink, currentNodes);
          }
        } catch (err) {
          if (handleRegionErr(err, errSink)) return;
        }
      })
    );
  }

  function mountSuspenseRegion(
    parent: DomElementLike,
    spProps: SuspenseProps,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    hydrationSlice?: {
      anchor: DomTextLike;
      ssrNodes: Array<DomElementLike | DomTextLike>;
      path: string;
    },
    beforeRef: DomElementLike | DomTextLike | null = null
  ): Array<DomElementLike | DomTextLike> {
    const anchor = hydrationSlice ? hydrationSlice.anchor : makeMarker('vwf-suspense');
    if (!hydrationSlice) insertNode(parent, anchor, beforeRef);
    const retrySignal = signal(0);
    let isFirstRun = true;
    let isPending = false;
    let disposed = false;
    let pendingEpoch = 0;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const suspenseTimeout = clampTimerMs(spProps.timeoutMs);

    const clearTimer = () => {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
    };

    return mountReactiveRegion(
      parent,
      anchor,
      disposers,
      (currentNodes, innerDisposers) =>
        captureScopedEffect()(() => {
          retrySignal.get();
          const myEpoch = ++pendingEpoch;
          clearTimer();
          const firstHydrate = isFirstRun && hydrationSlice !== undefined;
          if (!isFirstRun) stats.reactiveUpdates += 1;
          isFirstRun = false;

          const targetParent = anchor.parentNode ?? parent;
          if (!firstHydrate) clearRegion(innerDisposers, currentNodes, targetParent);

          try {
            if (firstHydrate) {
              hydrateIntoParentBeforeAnchor(targetParent, hydrationSlice!.ssrNodes, anchor, spProps.children ?? null, innerDisposers, errSink, hydrationSlice!.path, currentNodes);
            } else {
              renderIntoArray(targetParent, anchor, spProps.children ?? null, innerDisposers, errSink, currentNodes);
            }
            if (isPending) {
              isPending = false;
              spProps.onResolve?.();
            }
          } catch (err) {
            const hadPartialNodes = currentNodes.length > 0;
            clearRegion(innerDisposers, currentNodes, targetParent);
            const dropSsr = () => firstHydrate && hydrationSlice!.ssrNodes.length > 0 && removeDomNodes(hydrationSlice!.ssrNodes, targetParent);
            if (isThenable(err)) {
              if (!isPending) {
                isPending = true;
                spProps.onPending?.();
              }
              const canAdoptFallbackSsr =
                firstHydrate &&
                !hadPartialNodes &&
                hydrationSlice!.ssrNodes.length > 0 &&
                hydrationSlice!.ssrNodes.every((n) => n.parentNode === targetParent || n.parentNode === undefined);
              if (canAdoptFallbackSsr) {
                hydrateIntoParentBeforeAnchor(targetParent, hydrationSlice!.ssrNodes, anchor, spProps.fallback, innerDisposers, errSink, `${hydrationSlice!.path}:fallback`, currentNodes);
              } else {
                dropSsr();
                renderIntoArray(targetParent, anchor, spProps.fallback, innerDisposers, errSink, currentNodes);
              }
              if (suspenseTimeout !== undefined) {
                timeoutHandle = setTimeout(() => {
                  timeoutHandle = null;
                  if (disposed || myEpoch !== pendingEpoch) return;
                  pendingEpoch += 1;
                  const tErr = new ValdevraViewError(`Suspense boundary timed out after ${suspenseTimeout}ms`, 'SUSPENSE_TIMEOUT');
                  if (errSink && errSink(tErr)) return;
                  const tp = anchor.parentNode ?? parent;
                  clearRegion(innerDisposers, currentNodes, tp);
                  renderIntoArray(
                    tp,
                    anchor,
                    h('div', { role: 'alert', 'data-vwf-suspense-timeout': 'true' }, tErr.message),
                    innerDisposers,
                    null,
                    currentNodes
                  );
                }, suspenseTimeout);
              }
              const retry = () => {
                if (disposed || myEpoch !== pendingEpoch) return;
                clearTimer();
                retrySignal.set((n) => n + 1);
              };
              void err.then(retry, retry);
              return;
            }
            dropSsr();
            if (errSink && errSink(err)) return;
            throw err;
          }
        }),
      () => {
        disposed = true;
        pendingEpoch += 1;
        clearTimer();
      }
    );
  }

  function mountErrorBoundary(
    parent: DomElementLike,
    ebProps: ErrorBoundaryProps,
    disposers: Array<() => void>,
    parentErrSink: ErrorSink | null,
    hydrationSlice?: {
      anchor: DomTextLike;
      ssrNodes: Array<DomElementLike | DomTextLike>;
    },
    beforeRef: DomElementLike | DomTextLike | null = null
  ): Array<DomElementLike | DomTextLike> {
    const anchor = hydrationSlice ? hydrationSlice.anchor : makeMarker('vwf-eb');
    if (!hydrationSlice) {
      insertNode(parent, anchor, beforeRef);
    }

    const errorSignal = signal<Error | null>(null);
    const resetEpoch = signal(0);
    let isFirstRun = true;
    let lastErrorObj: Error | null = null;
    let prevKeys: readonly unknown[] | null = null;
    const runScoped = captureScopedEffect();

    const readKeys = (): readonly unknown[] | null => {
      if (ebProps.resetKeys === undefined) return null;
      try {
        const raw = typeof ebProps.resetKeys === 'function' ? ebProps.resetKeys() : ebProps.resetKeys;
        return Array.isArray(raw) ? raw.slice() : null;
      } catch {
        return null;
      }
    };

    const doReset = (reason: 'manual' | 'resetKeys') => {
      const err = lastErrorObj;
      lastErrorObj = null;
      if (err) ebProps.onReset?.({ reason, error: err });
      batch(() => {
        errorSignal.set(null);
        resetEpoch.set((n) => n + 1);
      });
    };

    const reset = () => doReset('manual');

    const stopKeys =
      typeof ebProps.resetKeys === 'function'
        ? runScoped(() => {
            const next = readKeys();
            const changed =
              prevKeys !== null &&
              (!next || next.length !== prevKeys.length || next.some((v, i) => !Object.is(v, prevKeys![i])));
            prevKeys = next;
            if (lastErrorObj !== null && changed) doReset('resetKeys');
          })
        : ((prevKeys = readKeys()), null);

    const handleChildError: ErrorSink = (err) => {
      if (isThenable(err)) return false;
      const errObj = toErrObj(err);
      lastErrorObj = errObj;
      stats.errorsRecovered += 1;
      ebProps.onError?.(errObj);
      errorSignal.set(errObj);
      return true;
    };

    return mountReactiveRegion(
      parent,
      anchor,
      disposers,
      (currentNodes, innerDisposers) => {
        const renderEbFallback = (targetParent: DomElementLike, errObj: Error): boolean => {
          try {
            const fb = typeof ebProps.fallback === 'function' ? ebProps.fallback(errObj, reset) : ebProps.fallback;
            renderIntoArray(targetParent, anchor, fb, innerDisposers, parentErrSink, currentNodes);
            return true;
          } catch (fbErr) {
            clearRegion(innerDisposers, currentNodes, targetParent);
            if (handleRegionErr(fbErr, parentErrSink)) return false;
            throw fbErr;
          }
        };

        return runScoped(() => {
          const currentErr = errorSignal.get();
          resetEpoch.get();
          if (!isFirstRun) stats.reactiveUpdates += 1;
          const targetParent = anchor.parentNode ?? parent;
          if (!(isFirstRun && hydrationSlice)) clearRegion(innerDisposers, currentNodes, targetParent);

          if (currentErr !== null) {
            if (!renderEbFallback(targetParent, currentErr)) return;
            isFirstRun = false;
            return;
          }

          try {
            if (isFirstRun && hydrationSlice) {
              hydrateIntoParentBeforeAnchor(targetParent, hydrationSlice.ssrNodes, anchor, ebProps.children ?? null, innerDisposers, handleChildError, 'error-boundary', currentNodes);
            } else {
              renderIntoArray(targetParent, anchor, ebProps.children ?? null, innerDisposers, handleChildError, currentNodes);
            }
          } catch (err) {
            clearRegion(innerDisposers, currentNodes, targetParent);
            if (isFirstRun && hydrationSlice) removeDomNodes(hydrationSlice.ssrNodes, targetParent);
            if (isThenable(err)) throw err;
            const errObj = toErrObj(err);
            lastErrorObj = errObj;
            stats.errorsRecovered += 1;
            ebProps.onError?.(errObj);
            renderEbFallback(targetParent, errObj);
          } finally {
            isFirstRun = false;
          }
        });
      },
      () => stopKeys?.()
    );
  }

  function appendChildView(
    parent: DomElementLike,
    child: ViewChild,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    beforeRef: DomElementLike | DomTextLike | null = null,
    trackNodes?: Array<DomElementLike | DomTextLike>
  ): Array<DomElementLike | DomTextLike> {
    if (isNullishOrBool(child)) {
      return [];
    }

    // Reactive accessor (fine-grained O(1) slot update!)
    if (typeof child === 'function') {
      const anchor = makeMarker('vwf-dyn');
      insertNode(parent, anchor, beforeRef);
      trackNodes?.push(anchor);
      return mountDynamicSlot(parent, child as ViewAccessor, disposers, errSink, anchor);
    }

    if (Array.isArray(child)) {
      const out: Array<DomElementLike | DomTextLike> = [];
      for (const item of child) {
        out.push(...appendChildView(parent, item, disposers, errSink, beforeRef, trackNodes));
      }
      return out;
    }

    if (isTextOrNum(child) || !isValdevraElement(child)) {
      const txt = host.createTextNode(toSafeString(child));
      stats.nodesCreated += 1;
      insertNode(parent, txt, beforeRef);
      trackNodes?.push(txt);
      return [txt];
    }

    if (child.type === VWF_FRAGMENT || child.type === Fragment) {
      return appendChildView(parent, child.props.children ?? null, disposers, errSink, beforeRef, trackNodes);
    }

    if (child.type === VWF_FOR || child.type === For) {
      return mountForRegion(parent, child.props as unknown as ForProps<any>, disposers, errSink, undefined, beforeRef);
    }

    if (child.type === VWF_PORTAL || child.type === Portal) {
      return mountPortalRegion(parent, child.props as unknown as PortalProps, disposers, errSink, beforeRef);
    }

    if (child.type === Show) {
      return mountShowRegion(parent, child.props as unknown as ShowProps, disposers, errSink, undefined, beforeRef);
    }

    if (child.type === ErrorBoundary) {
      return mountErrorBoundary(
        parent,
        child.props as unknown as ErrorBoundaryProps,
        disposers,
        errSink,
        undefined,
        beforeRef
      );
    }

    if (child.type === Suspense) {
      return mountSuspenseRegion(parent, child.props as unknown as SuspenseProps, disposers, errSink, undefined, beforeRef);
    }

    // Component execution with isolated context, slots, error capture & lifecycle hooks
    if (typeof child.type === 'function') {
      return runComponent(child.type, child.props, disposers, errSink, (rendered, compDisposers, compErrSink) =>
        appendChildView(parent, rendered, compDisposers, compErrSink, beforeRef, trackNodes)
      ) ?? [];
    }

    // Intrinsic DOM Element (HTML / SVG / MathML namespace-aware)
    const tag = sanitizeTagName(child.type);
    if (!tag) return [];
    const nextNs = resolveElementNamespace(tag, currentNamespace());
    const el = host.createElement(tag, nextNs);
    stats.nodesCreated += 1;

    bindElementProps(el, child.props as Record<string, unknown>, disposers, errSink, false);

    if (child.props.children !== undefined) {
      namespaceStack.push(nextNs);
      try {
        appendChildView(el, child.props.children, disposers, errSink);
      } finally {
        namespaceStack.pop();
      }
    }

    insertNode(parent, el, beforeRef);
    trackNodes?.push(el);
    return [el];
  }

  function findCommentMarkerEnd(
    nodes: Array<DomElementLike | DomTextLike>,
    startIndex: number,
    openTag: string,
    closeTag: string
  ): number {
    let depth = 0;
    for (let i = startIndex; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.nodeType === 8) {
        const data = (n as DomTextLike).data;
        if (data === openTag) depth += 1;
        else if (data === closeTag) {
          depth -= 1;
          if (depth === 0) return i;
        }
      }
    }
    return -1;
  }

  function hydrateIntoParentBeforeAnchor(
    parent: DomElementLike,
    ssrNodes: Array<DomElementLike | DomTextLike>,
    beforeRef: DomElementLike | DomTextLike | null,
    view: ViewChild,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    pathPrefix: string,
    outNodes?: Array<DomElementLike | DomTextLike>
  ): Array<DomElementLike | DomTextLike> {
    const out = outNodes ?? [];
    const hydrated = hydrateSlice(parent, ssrNodes, view, disposers, errSink, pathPrefix, beforeRef, out);
    for (let i = hydrated.consumed; i < ssrNodes.length; i++) {
      const leftover = ssrNodes[i];
      if (leftover.nodeType === 3 && (leftover as DomTextLike).data.trim() === '') {
        continue;
      }
      reportMismatch({
        path: pathPrefix,
        reason: 'extra-nodes',
        actual: leftover.nodeType === 1 ? (leftover as DomElementLike).tagName.toLowerCase() : '#text',
      });
      removeDomNodes([leftover], parent);
    }
    return out;
  }

  function hydrateSlice(
    parent: DomElementLike,
    ssrNodes: Array<DomElementLike | DomTextLike>,
    node: ViewChild,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    path: string,
    trailingRef: DomElementLike | DomTextLike | null = null,
    resultNodes: Array<DomElementLike | DomTextLike> = []
  ): { consumed: number; adoptedAndCreated: Array<DomElementLike | DomTextLike> } {
    let cursor = 0;

    function nextBeforeRef(): DomElementLike | DomTextLike | null {
      return cursor < ssrNodes.length ? ssrNodes[cursor] : trailingRef;
    }

    function consumeCommentRegion(
      openTag: string,
      closeTag: string,
      fallbackTag: string,
      vPath: string
    ): { slice: Array<DomElementLike | DomTextLike>; anchor: DomTextLike; closed: boolean } | null {
      const cur = ssrNodes[cursor];
      if (!cur || cur.nodeType !== 8 || (cur as DomTextLike).data !== openTag) return null;
      const endIdx = findCommentMarkerEnd(ssrNodes, cursor, openTag, closeTag);
      if (endIdx > cursor) {
        const slice = ssrNodes.slice(cursor + 1, endIdx);
        const anchor = ssrNodes[endIdx] as DomTextLike;
        stats.nodesAdopted += 1;
        removeDomNodes([cur], parent);
        cursor = endIdx + 1;
        return { slice, anchor, closed: true };
      }
      reportMismatch({ path: vPath, reason: 'marker-missing', expected: `<!--${closeTag}-->`, actual: 'missing' });
      const anchor = makeMarker(fallbackTag);
      insertNode(parent, anchor, nextBeforeRef());
      removeDomNodes([cur], parent);
      cursor += 1;
      return { slice: [], anchor, closed: false };
    }

    function adoptText(txt: DomTextLike, expected: string, vPath: string): DomTextLike {
      if (txt.data !== expected) {
        reportMismatch({ path: vPath, reason: 'text-mismatch', expected, actual: txt.data });
        host.setText(txt, expected);
      }
      stats.nodesAdopted += 1;
      return txt;
    }

    const describeNode = (n: DomElementLike | DomTextLike | undefined) =>
      n ? (n.nodeType === 1 ? (n as DomElementLike).tagName.toLowerCase() : `#node(${n.nodeType})`) : 'eof';

    const dropCur = (n: DomElementLike | DomTextLike) => {
      removeDomNodes([n], parent);
      cursor += 1;
    };

    function walk(vNode: ViewChild, vPath: string): void {
      if (isNullishOrBool(vNode)) return;

      if (isTextOrNum(vNode)) {
        const expectedText = String(vNode);
        const cur = ssrNodes[cursor];
        if (cur && cur.nodeType === 3) {
          const txt = adoptText(cur as DomTextLike, expectedText, vPath);
          cursor += 1;
          resultNodes.push(txt);
          return;
        }
        reportMismatch({ path: vPath, reason: 'missing-node', expected: `text(${expectedText})`, actual: describeNode(cur) });
        const txt = host.createTextNode(expectedText);
        stats.nodesCreated += 1;
        insertNode(parent, txt, nextBeforeRef());
        resultNodes.push(txt);
        return;
      }

      // Reactive accessor in hydration
      if (typeof vNode === 'function') {
        const region = consumeCommentRegion('vwf-d', '/vwf-d', 'vwf-dyn', vPath);
        const markedSlice = region?.closed ? region.slice : null;
        const anchor = region ? region.anchor : makeMarker('vwf-dyn');
        resultNodes.push(
          ...mountDynamicSlot(parent, vNode as ViewAccessor, disposers, errSink, anchor, (nextVal, innerDisposers, setSlot) => {
            if (markedSlice !== null) {
              if (markedSlice.length === 1 && markedSlice[0].nodeType === 3 && isTextOrNum(nextVal)) {
                const txt = adoptText(markedSlice[0] as DomTextLike, String(nextVal), vPath);
                setSlot(txt, [txt]);
              } else {
                setSlot(null, hydrateIntoParentBeforeAnchor(parent, markedSlice, anchor, nextVal, innerDisposers, errSink, vPath));
              }
              return;
            }
            const maybeText = ssrNodes[cursor];
            if (isTextOrNum(nextVal)) {
              const str = String(nextVal);
              if (maybeText && maybeText.nodeType === 3) {
                const txt = adoptText(maybeText as DomTextLike, str, vPath);
                cursor += 1;
                insertNode(parent, anchor, nextBeforeRef());
                setSlot(txt, [txt]);
              } else {
                reportMismatch({ path: vPath, reason: 'missing-node', expected: `text(${str})`, actual: describeNode(maybeText) });
                insertNode(parent, anchor, nextBeforeRef());
                const txt = host.createTextNode(str);
                stats.nodesCreated += 1;
                insertNode(parent, txt, anchor);
                setSlot(txt, [txt]);
              }
              return;
            }
            if (isNullishOrBool(nextVal)) {
              insertNode(parent, anchor, nextBeforeRef());
              setSlot(null, []);
              return;
            }
            const subRes = hydrateSlice(parent, ssrNodes.slice(cursor), nextVal, innerDisposers, errSink, vPath, nextBeforeRef());
            cursor += subRes.consumed;
            insertNode(parent, anchor, nextBeforeRef());
            setSlot(null, subRes.adoptedAndCreated);
          })
        );
        return;
      }

      if (Array.isArray(vNode)) {
        for (let i = 0; i < vNode.length; i++) {
          walk(vNode[i], `${vPath}[${i}]`);
        }
        return;
      }

      if (!isValdevraElement(vNode)) {
        walk(toSafeString(vNode), vPath);
        return;
      }

      if (vNode.type === VWF_FRAGMENT || vNode.type === Fragment) {
        walk(vNode.props.children ?? null, vPath);
        return;
      }

      if (vNode.type === VWF_PORTAL || vNode.type === Portal) {
        const portalProps = vNode.props as unknown as PortalProps;
        const seenFallback = new WeakSet<object>();
        const skipSsr = (fNode: ViewChild): void => {
          if (isNullishOrBool(fNode)) return;
          if (typeof fNode === 'function') {
            try {
              skipSsr((fNode as ViewAccessor)());
            } catch {
              // Ignore fallback accessor errors during hydration skip
            }
            return;
          }
          if (Array.isArray(fNode)) {
            fNode.forEach(skipSsr);
            return;
          }
          const cur = ssrNodes[cursor];
          if (isTextOrNum(fNode)) {
            if (cur?.nodeType === 3) dropCur(cur);
          } else if (isValdevraElement(fNode)) {
            if (seenFallback.has(fNode)) return;
            seenFallback.add(fNode);
            if (fNode.type === VWF_FRAGMENT || fNode.type === Fragment) skipSsr(fNode.props.children ?? null);
            else if (typeof fNode.type === 'function') {
              try {
                const next = withStaticComponentScope(fNode.type, fNode.props as Record<string, unknown>, () =>
                  (fNode.type as ComponentType<any>)(fNode.props)
                );
                skipSsr(next);
              } catch {
                // Ignore fallback component errors during hydration skip
              }
            } else if (typeof fNode.type === 'string' && cur?.nodeType === 1 && (cur as DomElementLike).tagName.toLowerCase() === fNode.type.toLowerCase()) dropCur(cur);
          }
        };
        if (portalProps.ssrFallback !== undefined) skipSsr(portalProps.ssrFallback);
        resultNodes.push(
          ...mountPortalRegion(parent, portalProps, disposers, errSink, nextBeforeRef())
        );
        return;
      }

      if (vNode.type === Show) {
        const region = consumeCommentRegion('vwf-d', '/vwf-d', 'vwf-show', vPath);
        if (region) {
          resultNodes.push(
            ...mountShowRegion(parent, vNode.props as unknown as ShowProps, disposers, errSink, {
              anchor: region.anchor,
              ssrNodes: region.slice,
              path: vPath,
            })
          );
          return;
        }
      }

      if (vNode.type === VWF_FOR || vNode.type === For) {
        const forProps = vNode.props as unknown as ForProps<any>;
        const region = consumeCommentRegion('vwf-for', '/vwf-for', 'vwf-for-end', vPath);
        let forSlice: Array<DomElementLike | DomTextLike>;
        let forAnchor: DomTextLike;

        if (region) {
          forSlice = region.slice;
          forAnchor = region.anchor;
        } else {
          // Markerless SSR <For>: consume matching count of upcoming sibling nodes
          const rawList = typeof forProps.each === 'function' ? forProps.each() : forProps.each;
          const count = rawList?.length ?? 0;
          forSlice = [];
          if (count > 0) {
            forSlice = ssrNodes.slice(cursor, cursor + count);
            cursor += forSlice.length;
          } else if (forProps.fallback !== undefined && forProps.fallback !== null && cursor < ssrNodes.length) {
            forSlice = ssrNodes.slice(cursor, cursor + 1);
            cursor += forSlice.length;
          }
          forAnchor = makeMarker('vwf-for-end');
          insertNode(parent, forAnchor, nextBeforeRef());
        }

        const mounted = mountForRegion(parent, forProps, disposers, errSink, {
          anchor: forAnchor,
          nodes: forSlice,
          beforeRef: forAnchor,
          hydrateNodes: (slice, items, targetParent) => {
            const entries: Array<{ key: string | number; nodes: Array<DomElementLike | DomTextLike>; disposers: Array<() => void> }> = [];
            let slicePos = 0;
            for (let i = 0; i < items.length; i++) {
              const itemDisposers: Array<() => void> = [];
              const sub = hydrateSlice(
                targetParent,
                slice.slice(slicePos),
                items[i].view,
                itemDisposers,
                errSink,
                `${vPath}[${i}]`,
                forAnchor
              );
              // Single root element per For item is standard; hydrateSlice only consumes what's needed if wrapped
              // Wait: hydrateSlice consumes entire slice if we pass full slice when vNode is 1 element!
              // Because walk() only advances cursor for what vNode uses!
              slicePos += sub.consumed;
              entries.push({
                key: items[i].key,
                nodes: sub.adoptedAndCreated,
                disposers: itemDisposers,
              });
            }
            for (let k = slicePos; k < slice.length; k++) {
              removeDomNodes([slice[k]], targetParent);
            }
            return entries;
          },
        });
        resultNodes.push(...mounted);
        return;
      }

      if (vNode.type === ErrorBoundary) {
        const ebProps = vNode.props as unknown as ErrorBoundaryProps;
        const region = consumeCommentRegion('vwf-eb', '/vwf-eb', 'vwf-eb', vPath);
        let ebSlice: Array<DomElementLike | DomTextLike>;
        let ebAnchor: DomTextLike;
        if (region) {
          ebSlice = region.slice;
          ebAnchor = region.anchor;
        } else {
          // Consume remaining SSR slice under parent up to end if markerless
          ebSlice = ssrNodes.slice(cursor);
          cursor = ssrNodes.length;
          ebAnchor = makeMarker('vwf-eb');
          insertNode(parent, ebAnchor, nextBeforeRef());
        }
        const mounted = mountErrorBoundary(parent, ebProps, disposers, errSink, {
          anchor: ebAnchor,
          ssrNodes: ebSlice,
        });
        resultNodes.push(...mounted);
        return;
      }

      if (vNode.type === Suspense) {
        const cur = ssrNodes[cursor];
        const spAnchor = makeMarker('vwf-suspense');
        insertNode(parent, spAnchor, nextBeforeRef());
        let spSlice: Array<DomElementLike | DomTextLike>;
        if (
          cur &&
          cur.nodeType === 1 &&
          ((cur as DomElementLike).getAttribute?.('id') ?? '').startsWith('vwf-b-')
        ) {
          spSlice = Array.from((cur as DomElementLike).childNodes ?? []) as Array<DomElementLike | DomTextLike>;
          for (const ch of spSlice) insertNode(parent, ch, spAnchor);
          removeDomNodes([cur], parent);
          cursor += 1;
        } else {
          spSlice = ssrNodes.slice(cursor);
          cursor = ssrNodes.length;
        }
        resultNodes.push(
          ...mountSuspenseRegion(parent, vNode.props as unknown as SuspenseProps, disposers, errSink, {
            anchor: spAnchor,
            ssrNodes: spSlice,
            path: `${vPath}>Suspense`,
          })
        );
        return;
      }

      if (typeof vNode.type === 'function') {
        const compFn = vNode.type;
        const compName = compFn.displayName || compFn.name || 'Component';
        runComponent(compFn, vNode.props, disposers, errSink, (rendered, compDisposers, compErrSink) => {
          const innerSub = hydrateSlice(
            parent,
            ssrNodes.slice(cursor),
            rendered,
            compDisposers,
            compErrSink,
            `${vPath}>${compName}`,
            trailingRef
          );
          cursor += innerSub.consumed;
          resultNodes.push(...innerSub.adoptedAndCreated);
        });
        return;
      }

      // Intrinsic HTML/SVG/MathML element hydration
      const expectedTag = String(vNode.type).toLowerCase();
      const nextNs = resolveElementNamespace(expectedTag, currentNamespace());
      const cur = ssrNodes[cursor];
      if (cur && cur.nodeType === 1 && (cur as DomElementLike).tagName.toLowerCase() === expectedTag) {
        const el = cur as DomElementLike;
        stats.nodesAdopted += 1;
        cursor += 1;
        bindElementProps(el, vNode.props as Record<string, unknown>, disposers, errSink, true);
        if (vNode.props.children !== undefined && vNode.props.trustedHtml === undefined && vNode.props.sanitizedHtml === undefined) {
          const childSnapshot = Array.from(el.childNodes ?? []) as Array<DomElementLike | DomTextLike>;
          namespaceStack.push(nextNs);
          try {
            hydrateIntoParentBeforeAnchor(
              el,
              childSnapshot,
              null,
              vNode.props.children,
              disposers,
              errSink,
              `${vPath}>${expectedTag}`
            );
          } finally {
            namespaceStack.pop();
          }
        }
        resultNodes.push(el);
        return;
      }

      // Mismatch recovery: create fresh node before next SSR sibling and replace mismatched node if present
      reportMismatch({
        path: `${vPath}>${expectedTag}`,
        reason: cur ? 'tag-mismatch' : 'missing-node',
        expected: expectedTag,
        actual: describeNode(cur),
      });

      if (cur) {
        dropCur(cur);
      }
      resultNodes.push(...renderIntoArray(parent, nextBeforeRef(), vNode, disposers, errSink));
    }

    walk(node, path);
    return { consumed: cursor, adoptedAndCreated: resultNodes };
  }

  function runComponent<T>(
    compFn: ComponentType<any>,
    props: Record<string, any>,
    disposers: Array<() => void>,
    errSink: ErrorSink | null,
    mountRendered: (rendered: ViewChild, compDisposers: Array<() => void>, compErrSink: ErrorSink) => T
  ): T | undefined {
    const frame = pushComponentScope(compFn, props);
    const compDisposers: Array<() => void> = [];
    const compErrSink: ErrorSink = (err) =>
      notifyErrorCaptured(frame, err) || (errSink ? errSink(err) : false);
    const flushCleanups = () => {
      for (const cFn of frame.cleanupCallbacks) {
        try { cFn(); } catch { /* ignore */ }
      }
    };
    let rendered: ViewChild = null;
    try {
      rendered = compFn(props);
    } catch (err) {
      componentFrameStack.pop();
      contextStack.pop();
      flushCleanups();
      if (notifyErrorCaptured(frame, err)) return undefined;
      throw err;
    }
    componentFrameStack.pop();
    let result: T;
    try {
      result = mountRendered(rendered, compDisposers, compErrSink);
    } catch (err) {
      runDisposers(compDisposers);
      flushCleanups();
      throw err;
    } finally {
      contextStack.pop();
    }
    registerDisposer(disposers, () => {
      runDisposers(compDisposers);
      flushCleanups();
    });
    componentFrameStack.push(frame);
    try {
      for (const mFn of frame.mountCallbacks) {
        const cleanup = mFn();
        if (typeof cleanup === 'function') frame.cleanupCallbacks.push(cleanup);
      }
    } finally {
      componentFrameStack.pop();
    }
    return result;
  }

  return {
    stats,
    runDisposers,
    appendChildView,
    hydrateIntoParentBeforeAnchor,
  };
}

function createMountedHandle(
  container: DomElementLike,
  options: HydrateViewOptions & { clearContainer?: boolean },
  run: (engine: ReturnType<typeof createCoreDomEngine>, disposers: Array<() => void>) => void
): MountedViewHandle {
  const host = options.host ?? createRenderHost(options.document ?? getDefaultDomAdapter());
  const rootDisposers: Array<() => void> = [];
  const engine = createCoreDomEngine(host, {
    idPrefix: options.idPrefix,
    onMismatch: options.onMismatch,
    onMismatchStrategy: options.onMismatchStrategy,
  });
  idScopeStack.push({ prefix: options.idPrefix ?? '', counter: 0 });
  try {
    run(engine, rootDisposers);
  } catch (err) {
    engine.runDisposers(rootDisposers);
    throw err;
  } finally {
    idScopeStack.pop();
  }
  let unmounted = false;
  return {
    unmount() {
      if (unmounted) return;
      unmounted = true;
      engine.runDisposers(rootDisposers);
      container.textContent = '';
    },
    getStats: () => ({ ...engine.stats }),
  };
}

export function mountView(
  container: DomElementLike,
  root: ViewChild,
  options: MountViewOptions = {}
): MountedViewHandle {
  return createMountedHandle(container, options, (engine, rootDisposers) => {
    if (options.clearContainer !== false) container.textContent = '';
    engine.appendChildView(container, root, rootDisposers, null);
  });
}

export function hydrateView(
  container: DomElementLike,
  root: ViewChild,
  options: HydrateViewOptions = {}
): MountedViewHandle {
  const ssrChildren = Array.from(container.childNodes ?? []) as Array<DomElementLike | DomTextLike>;
  return createMountedHandle(container, options, (engine, rootDisposers) => {
    engine.hydrateIntoParentBeforeAnchor(container, ssrChildren, null, root, rootDisposers, null, 'root');
  });
}

function createEmptyMountStats(): MountStats {
  return {
    nodesCreated: 0,
    nodesAdopted: 0,
    nodesReused: 0,
    nodesMoved: 0,
    nodesRemoved: 0,
    reactiveUpdates: 0,
    activeDisposers: 0,
    errorsRecovered: 0,
    hydrationMismatches: 0,
  };
}

export type IslandHydrationStrategy = 'load' | 'idle' | 'visible' | 'interaction' | 'media';

const MAX_ISLAND_PROPS_DEPTH = 32;

function sanitizeIslandPropsValue(
  value: unknown,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet()
): unknown {
  if (depth > MAX_ISLAND_PROPS_DEPTH) {
    throw new RangeError(`Island props exceeded maximum nesting depth (${MAX_ISLAND_PROPS_DEPTH})`);
  }
  if (value === null || typeof value !== 'object') return value;
  if (ancestors.has(value)) {
    throw new TypeError('Cyclic object reference detected in island props');
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeIslandPropsValue(item, depth + 1, ancestors));
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_PROP_KEYS.has(k)) continue;
      setOwn(clean, k, sanitizeIslandPropsValue(v, depth + 1, ancestors));
    }
    return clean;
  } finally {
    ancestors.delete(value);
  }
}

export function hydrateIslands(
  rootElement: DomElementLike,
  registry: Record<string, ComponentType<any>>,
  options: HydrateIslandsOptions = {}
): MountedViewHandle[] {
  const handles: MountedViewHandle[] = [];
  if (!rootElement.querySelectorAll) return handles;
  const mode = options.mode ?? 'auto';
  const g = globalThis as {
    requestIdleCallback?: (cb: () => void) => number;
    cancelIdleCallback?: (id: number) => void;
    IntersectionObserver?: new (
      cb: (entries: Array<{ isIntersecting?: boolean }>) => void
    ) => { observe(t: unknown): void; disconnect(): void };
    matchMedia?: (q: string) => {
      matches: boolean;
      addEventListener?: (t: string, cb: (ev: { matches: boolean }) => void) => void;
      removeEventListener?: (t: string, cb: (ev: { matches: boolean }) => void) => void;
    };
  };

  for (const el of Array.from(rootElement.querySelectorAll('[data-vwf-island]'))) {
    const name = el.getAttribute?.('data-vwf-island');
    if (!name || UNSAFE_PROP_KEYS.has(name) || !hasOwnProp(registry, name) || !registry[name]) continue;
    const comp = registry[name];
    let parsedProps: Record<string, unknown> = {};
    const rawProps = el.getAttribute?.('data-vwf-props');
    if (rawProps) {
      try {
        const parsed: unknown = JSON.parse(rawProps);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedProps = sanitizeIslandPropsValue(parsed) as Record<string, unknown>;
        }
      } catch {
        parsedProps = {};
      }
    }
    const shouldHydrate = mode === 'hydrate' || (mode === 'auto' && (el.childNodes?.length ?? 0) > 0);
    const baseOpts = { document: options.document, host: options.host, idPrefix: options.idPrefix };
    const activateNow = (): MountedViewHandle =>
      shouldHydrate
        ? hydrateView(el, h(comp, parsedProps), {
            ...baseOpts,
            onMismatch: options.onMismatch,
            onMismatchStrategy: options.onMismatchStrategy,
          })
        : mountView(el, h(comp, parsedProps), { ...baseOpts, clearContainer: true });

    const strategy = (el.getAttribute?.('data-vwf-hydrate') ?? 'load').toLowerCase() as IslandHydrationStrategy;
    if (strategy !== 'idle' && strategy !== 'visible' && strategy !== 'interaction' && strategy !== 'media') {
      handles.push(activateNow());
      continue;
    }

    let activeHandle: MountedViewHandle | null = null;
    let cancelled = false;
    let cancelPending: (() => void) | null = null;
    const stopPending = () => {
      cancelPending?.();
      cancelPending = null;
    };
    const trigger = () => {
      if (cancelled || activeHandle) return;
      stopPending();
      activeHandle = activateNow();
    };

    if (strategy === 'idle') {
      if (g.requestIdleCallback) {
        const id = g.requestIdleCallback(trigger);
        cancelPending = () => g.cancelIdleCallback?.(id);
      } else {
        const id = setTimeout(trigger, 1);
        cancelPending = () => clearTimeout(id);
      }
    } else if (strategy === 'visible') {
      if (g.IntersectionObserver) {
        const obs = new g.IntersectionObserver((es) => {
          if (es.some((e) => e.isIntersecting)) trigger();
        });
        obs.observe(el);
        cancelPending = () => obs.disconnect();
      } else {
        trigger();
      }
    } else if (strategy === 'interaction') {
      const evts = ['pointerdown', 'focusin', 'keydown', 'click'];
      for (const e of evts) el.addEventListener(e, trigger, { capture: true, passive: true, once: true });
      cancelPending = () => evts.forEach((e) => el.removeEventListener(e, trigger, { capture: true }));
    } else {
      const q = el.getAttribute?.('data-vwf-media') ?? '';
      if (q && g.matchMedia) {
        const mql = g.matchMedia(q) as {
          matches: boolean;
          addEventListener?: (t: string, cb: (ev: { matches: boolean }) => void) => void;
          removeEventListener?: (t: string, cb: (ev: { matches: boolean }) => void) => void;
          addListener?: (cb: (ev: { matches: boolean }) => void) => void;
          removeListener?: (cb: (ev: { matches: boolean }) => void) => void;
        };
        if (mql.matches) trigger();
        else {
          const onChange = (ev: { matches: boolean }) => ev.matches && trigger();
          if (mql.addEventListener) {
            mql.addEventListener('change', onChange);
            cancelPending = () => mql.removeEventListener?.('change', onChange);
          } else if (mql.addListener) {
            mql.addListener(onChange);
            cancelPending = () => mql.removeListener?.(onChange);
          } else {
            trigger();
          }
        }
      } else {
        trigger();
      }
    }

    handles.push({
      unmount() {
        cancelled = true;
        stopPending();
        activeHandle?.unmount();
        activeHandle = null;
      },
      getStats() {
        return activeHandle ? activeHandle.getStats() : createEmptyMountStats();
      },
    });
  }
  return handles;
}

// ---------------------------------------------------------------------------
// Priority Render Scheduler, Virtual Windowing & Tree Diagnostics (R4 / R11 / R12)
// ---------------------------------------------------------------------------

export type RenderPriority = 'sync' | 'microtask' | 'frame' | 'idle';

export interface RenderSchedulerStats {
  scheduled: number;
  executed: number;
  deduplicated: number;
  cancelled: number;
  pending: number;
  flushes: number;
}

export interface RenderScheduler {
  schedule(task: () => void, options?: { key?: string; priority?: RenderPriority }): () => void;
  flush(priority?: RenderPriority): number;
  clear(): void;
  dispose(): void;
  getStats(): RenderSchedulerStats;
}

export function createRenderScheduler(): RenderScheduler {
  type AsyncPrio = Exclude<RenderPriority, 'sync'>;
  const queues: Record<AsyncPrio, Map<string | symbol, () => void>> = {
    microtask: new Map(),
    frame: new Map(),
    idle: new Map(),
  };
  const timers: Record<AsyncPrio, (() => void) | 1 | null> = {
    microtask: null,
    frame: null,
    idle: null,
  };
  const g = globalThis as {
    requestAnimationFrame?: (cb: () => void) => number;
    cancelAnimationFrame?: (id: number) => void;
    requestIdleCallback?: (cb: () => void) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  let disposed = false;
  const stats: RenderSchedulerStats = {
    scheduled: 0,
    executed: 0,
    deduplicated: 0,
    cancelled: 0,
    pending: 0,
    flushes: 0,
  };
  const syncPending = () => {
    stats.pending = queues.microtask.size + queues.frame.size + queues.idle.size;
  };
  const runQueue = (p: AsyncPrio): number => {
    const q = queues[p];
    if (!q.size) return 0;
    const tasks = [...q.values()];
    q.clear();
    syncPending();
    stats.flushes += 1;
    let n = 0;
    let firstErr: unknown;
    let hasErr = false;
    for (const fn of tasks) {
      try {
        fn();
      } catch (err) {
        if (!hasErr) {
          hasErr = true;
          firstErr = err;
        }
      } finally {
        stats.executed += 1;
        n += 1;
      }
    }
    if (hasErr) throw firstErr;
    return n;
  };
  const trigger = (p: AsyncPrio) => {
    if (timers[p]) return;
    const cb = () => {
      timers[p] = null;
      if (!disposed) runQueue(p);
    };
    if (p === 'microtask') {
      timers[p] = 1;
      queueMicrotask(cb);
      return;
    }
    const isF = p === 'frame';
    const sched = isF ? g.requestAnimationFrame : g.requestIdleCallback;
    const cancel = isF ? g.cancelAnimationFrame : g.cancelIdleCallback;
    const id = sched ? sched(cb) : setTimeout(cb, isF ? 16 : 1);
    timers[p] = () => (sched ? cancel?.(id as number) : clearTimeout(id));
  };
  const cancelTimer = (p: 'frame' | 'idle') => {
    const fn = timers[p];
    timers[p] = null;
    if (typeof fn === 'function') fn();
  };
  const clearAll = (countCancel: boolean) => {
    cancelTimer('frame');
    cancelTimer('idle');
    for (const q of Object.values(queues)) {
      if (countCancel) stats.cancelled += q.size;
      q.clear();
    }
    syncPending();
  };

  return {
    schedule(task, options = {}) {
      if (disposed) return () => {};
      const priority = options.priority ?? 'microtask';
      stats.scheduled += 1;
      if (priority === 'sync') {
        task();
        stats.executed += 1;
        return () => {};
      }
      const key = options.key ?? Symbol();
      const q = queues[priority];
      if (q.has(key)) stats.deduplicated += 1;
      q.set(key, task);
      syncPending();
      trigger(priority);
      return () => {
        if (q.delete(key)) {
          stats.cancelled += 1;
          syncPending();
        }
      };
    },
    flush(priority) {
      if (disposed || priority === 'sync') return 0;
      const run = (p: AsyncPrio) => (p !== 'microtask' && cancelTimer(p), runQueue(p));
      return priority ? run(priority) : run('microtask') + run('frame') + run('idle');
    },
    clear: () => clearAll(true),
    dispose() {
      if (disposed) return;
      disposed = true;
      clearAll(false);
    },
    getStats: () => ({ ...stats }),
  };
}

export interface VirtualWindowInput {
  itemCount: number;
  scrollTop: number;
  viewportHeight: number;
  itemHeight: number | ((index: number) => number);
  overscan?: number;
}

export interface VirtualWindowResult {
  startIndex: number;
  endIndex: number;
  offsetTop: number;
  offsetBottom: number;
  totalHeight: number;
  visibleCount: number;
}

export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindowResult {
  const nn = (v: number | undefined, fb = 0) => sanitizeFiniteNumber(v, fb, 0);
  const pos = (v: number) => (Number.isFinite(v) && v > 0 ? v : 1);
  const win = (s: number, e: number, top: number, endTop: number, total: number): VirtualWindowResult => ({
    startIndex: s,
    endIndex: e,
    offsetTop: top,
    offsetBottom: Math.max(0, total - endTop),
    totalHeight: total,
    visibleCount: e - s,
  });
  const count = Math.floor(nn(input.itemCount));
  const scrollTop = nn(input.scrollTop);
  const viewportHeight = nn(input.viewportHeight);
  const overscan = Math.floor(nn(input.overscan, 2));

  if (count === 0) return win(0, 0, 0, 0, 0);

  if (typeof input.itemHeight !== 'function') {
    const h = pos(input.itemHeight);
    const total = count * h;
    const s = Math.max(0, Math.min(count - 1, Math.floor(scrollTop / h) - overscan));
    const e = Math.max(s, Math.min(count, Math.ceil((scrollTop + viewportHeight) / h) + overscan));
    return win(s, e, s * h, e * h, total);
  }

  const tops = new Array<number>(count + 1);
  tops[0] = 0;
  let startFound = -1;
  let endFound = count;
  const viewBottom = scrollTop + viewportHeight;
  for (let i = 0; i < count; i++) {
    const prev = tops[i];
    const next = prev + pos(input.itemHeight(i));
    tops[i + 1] = next;
    if (startFound === -1 && next > scrollTop) startFound = i;
    if (startFound !== -1 && prev >= viewBottom && endFound === count) endFound = i;
  }
  if (startFound === -1) startFound = count - 1;
  const s = Math.max(0, startFound - overscan);
  const e = Math.max(s, Math.min(count, endFound + overscan));
  return win(s, e, tops[s], tops[e], tops[count]);
}

export interface RenderTreeInspection {
  nodeCount: number;
  elementCount: number;
  textCount: number;
  componentCount: number;
  islandCount: number;
  portalCount: number;
  forRegionCount: number;
  dynamicAccessorCount: number;
  maxDepth: number;
  components: string[];
  warnings: string[];
}

export function inspectRenderTree(
  root: ViewChild,
  options: { maxDepth?: number } = {}
): RenderTreeInspection {
  const maxDepth = clampMaxDepth(options.maxDepth, 64);
  const seen = new WeakSet<object>();
  const componentSet = new Set<string>();
  const warnings: string[] = [];
  const s = {
    nodeCount: 0,
    elementCount: 0,
    textCount: 0,
    componentCount: 0,
    islandCount: 0,
    portalCount: 0,
    forRegionCount: 0,
    dynamicAccessorCount: 0,
    maxDepth: 0,
  };

  function visit(node: ViewChild, depth: number): void {
    if (isNullishOrBool(node)) return;
    if (depth > maxDepth) {
      warnings.push(`Render tree exceeded maxDepth (${maxDepth}).`);
      return;
    }
    if (depth > s.maxDepth) s.maxDepth = depth;
    s.nodeCount += 1;

    if (isTextOrNum(node)) {
      s.textCount += 1;
      return;
    }
    if (typeof node === 'function') {
      s.dynamicAccessorCount += 1;
      return;
    }
    if (typeof node !== 'object') return;
    if (seen.has(node)) {
      warnings.push('Circular node detected in render tree.');
      return;
    }
    const isArr = Array.isArray(node);
    if (!isArr && !isValdevraElement(node)) return;
    seen.add(node);
    try {
      if (isArr) {
        for (const item of node) visit(item, depth + 1);
      } else if (node.type === VWF_FRAGMENT || node.type === Fragment) {
        visit(node.props.children, depth + 1);
      } else if (node.type === VWF_FOR || node.type === For) {
        s.forRegionCount += 1;
        const fp = node.props as ForProps<any>;
        if (!fp.keyFn) warnings.push('Unkeyed <For> region detected; provide keyFn for optimal LIS reconciliation.');
        if (fp.fallback !== undefined) visit(fp.fallback, depth + 1);
      } else if (node.type === VWF_PORTAL || node.type === Portal) {
        s.portalCount += 1;
        visit(node.props.children, depth + 1);
      } else if (node.type === ErrorBoundary || node.type === Suspense) {
        s.componentCount += 1;
        componentSet.add(node.type === ErrorBoundary ? 'ErrorBoundary' : 'Suspense');
        const fb = (node.props as { fallback?: ViewChild }).fallback;
        if (fb !== undefined && typeof fb !== 'function') visit(fb, depth + 1);
        visit(node.props.children, depth + 1);
      } else if (typeof node.type === 'function') {
        s.componentCount += 1;
        componentSet.add(node.type.displayName || node.type.name || 'AnonymousComponent');
        if (node.type.island) s.islandCount += 1;
        visit(node.props.children, depth + 1);
      } else {
        s.elementCount += 1;
        if (String(node.type).toLowerCase() === 'img' && node.props.alt === undefined) {
          warnings.push('<img> element is missing an alt attribute.');
        }
        visit(node.props.children, depth + 1);
      }
    } finally {
      seen.delete(node);
    }
  }

  visit(root, 0);
  return { ...s, components: [...componentSet], warnings };
}
