import { batch, effect, signal } from './signals.ts';
import { sanitizeHtmlSubset } from './security.ts';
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

const UNSAFE_PROP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function assignSafeProps(
  target: Record<string, unknown>,
  source: Record<string, unknown> | null | undefined
): void {
  if (!source || typeof source !== 'object') return;
  for (const key of Object.keys(source)) {
    if (UNSAFE_PROP_KEYS.has(key)) continue;
    target[key] = source[key];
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
    if (item === null || item === undefined || typeof item === 'boolean') return;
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
    if (!Object.prototype.hasOwnProperty.call(next, key)) return false;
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
  const rawSlots = rawProps?.slots;
  if (rawSlots && typeof rawSlots === 'object') {
    for (const [k, val] of Object.entries(rawSlots as Record<string, SlotValue>)) {
      if (UNSAFE_PROP_KEYS.has(k)) continue;
      named[k] = val;
    }
  }
  const defaultChild = rawProps?.children as ViewChild | undefined;
  return {
    default: defaultChild,
    named,
    has(name = 'default') {
      if (name === 'default') {
        return named.default !== undefined || defaultChild !== undefined;
      }
      return named[name] !== undefined;
    },
    render(name = 'default', slotProps?: Record<string, unknown>, fallback: ViewChild = null) {
      const candidate =
        name === 'default'
          ? named.default !== undefined
            ? named.default
            : defaultChild
          : named[name];
      if (candidate === undefined || candidate === null) {
        return fallback ?? null;
      }
      if (typeof candidate === 'function' && slotProps !== undefined) {
        return (candidate as (p?: Record<string, unknown>) => ViewChild)(slotProps);
      }
      return candidate as ViewChild;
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

export function onMount(fn: () => void | (() => void)): void {
  const frame = componentFrameStack[componentFrameStack.length - 1];
  if (frame) {
    frame.mountCallbacks.push(fn);
  }
}

export function onCleanup(fn: () => void): void {
  const frame = componentFrameStack[componentFrameStack.length - 1];
  if (frame) {
    frame.cleanupCallbacks.push(fn);
  }
}

export function onErrorCaptured(handler: (error: Error) => boolean | void): void {
  const frame = componentFrameStack[componentFrameStack.length - 1];
  if (frame) {
    frame.errorCapturedHandlers.push(handler);
  }
}

// ---------------------------------------------------------------------------
// Structural Control Flow, Portal, Lazy Components, Suspense & ErrorBoundary
// ---------------------------------------------------------------------------

export function Show(props: {
  when: boolean | unknown | (() => unknown);
  fallback?: ViewChild;
  children: ViewChild | ((value: any) => ViewChild);
}): ViewChild {
  return () => {
    const cond = typeof props.when === 'function' ? (props.when as () => unknown)() : props.when;
    if (cond) {
      return typeof props.children === 'function'
        ? (props.children as (v: any) => ViewChild)(cond)
        : props.children;
    }
    return props.fallback ?? null;
  };
}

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

export function lazyComponent<TProps extends Record<string, any> = Record<string, any>>(
  loader: () => Promise<ComponentType<TProps> | { default: ComponentType<TProps> }>,
  options: { name?: string } = {}
): ComponentType<TProps> & { preload(): Promise<ComponentType<TProps>> } {
  const trigger = signal(0);
  const state: LazyComponentState<TProps> = {
    status: 'idle',
    loaded: null,
    error: null,
    promise: null,
  };

  function ensureLoaded(): Promise<void> {
    if (state.promise) return state.promise;
    state.status = 'loading';
    state.promise = loader()
      .then((mod) => {
        state.loaded = typeof mod === 'function' ? mod : mod.default;
        state.status = 'resolved';
        trigger.set((n) => n + 1);
      })
      .catch((err) => {
        state.error = err;
        state.status = 'rejected';
        trigger.set((n) => n + 1);
      });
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
        const pending = ensureLoaded();
        throw pending;
      };
    },
    { name: options.name ?? 'LazyComponent' }
  ) as ComponentType<TProps> & { preload(): Promise<ComponentType<TProps>> };

  LazyWrapper.preload = async () => {
    await ensureLoaded();
    if (state.error) throw state.error;
    return state.loaded!;
  };

  return LazyWrapper;
}

export interface ErrorBoundaryProps {
  fallback: ViewChild | ((error: Error, reset: () => void) => ViewChild);
  onError?: (error: Error) => void;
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

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const URL_BEARING_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'cite', 'data']);

function isSafeAttrName(name: string): boolean {
  if (!name || UNSAFE_PROP_KEYS.has(name)) return false;
  if (/[\s/>="'`\u0000-\u001f]/.test(name)) return false;
  if (/^on[a-z]/i.test(name)) return false;
  return true;
}

function isSafeAttrUrl(attrName: string, value: string): boolean {
  if (!URL_BEARING_ATTRS.has(attrName.toLowerCase())) return true;
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (cleaned.startsWith('javascript:') || cleaned.startsWith('vbscript:')) {
    return false;
  }
  if (cleaned.startsWith('data:') && !cleaned.startsWith('data:image/')) {
    return false;
  }
  return true;
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function camelToKebabCss(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function styleObjectToString(style: Record<string, string | number>): string {
  return Object.entries(style)
    .filter(([k, val]) => !UNSAFE_PROP_KEYS.has(k) && val !== null && val !== undefined && val !== '')
    .map(([k, val]) => `${camelToKebabCss(k)}:${String(val)}`)
    .join(';');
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
    if (UNSAFE_PROP_KEYS.has(k) || k === 'children' || k === 'slots' || k === 'ref' || typeof v === 'function') {
      continue;
    }
    serializableProps[k] = v;
  }
  return serializableProps;
}

function renderIntrinsicAttrsToString(props: Record<string, unknown>): {
  attrs: string[];
  trustedHtml: string | null;
} {
  const attrs: string[] = [];
  let trustedHtml: string | null = null;

  for (const [rawKey, rawVal] of Object.entries(props)) {
    if (
      UNSAFE_PROP_KEYS.has(rawKey) ||
      rawKey === 'children' ||
      rawKey === 'slots' ||
      rawKey === 'ref' ||
      rawKey === 'key' ||
      rawVal === undefined ||
      rawVal === null
    ) {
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
    const attrName = rawKey === 'className' ? 'class' : rawKey === 'htmlFor' ? 'for' : rawKey;
    if (!isSafeAttrName(attrName)) continue;

    const resolved = typeof rawVal === 'function' ? (rawVal as () => unknown)() : rawVal;
    if (resolved === false || resolved === null || resolved === undefined) continue;
    if (resolved === true) {
      attrs.push(attrName);
    } else if (attrName === 'style' && typeof resolved === 'object') {
      const css = styleObjectToString(resolved as Record<string, string | number>);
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

export function renderViewToString(
  root: ViewChild,
  options: RenderViewOptions = {}
): SsrViewRenderResult {
  const start = performance.now();
  const islands: SerializedIslandMeta[] = [];
  let errorCount = 0;
  let islandSeq = 0;
  const maxDepth = options.maxDepth ?? 64;
  const withMarkers = Boolean(options.hydrationMarkers);

  function renderNode(node: ViewChild, depth: number): string {
    if (depth > maxDepth) {
      throw new ValdevraViewError(`Maximum view render depth (${maxDepth}) exceeded`, 'MAX_RENDER_DEPTH');
    }
    if (node === null || node === undefined || typeof node === 'boolean') {
      return '';
    }
    if (typeof node === 'string' || typeof node === 'number') {
      return escapeHtmlText(String(node));
    }
    if (typeof node === 'function') {
      const inner = renderNode((node as ViewAccessor)(), depth + 1);
      return withMarkers ? `<!--vwf-d-->${inner}<!--/vwf-d-->` : inner;
    }
    if (Array.isArray(node)) {
      return node.map((item) => renderNode(item, depth + 1)).join('');
    }
    if (!isValdevraElement(node)) {
      return escapeHtmlText(String(node));
    }

    if (node.type === VWF_FRAGMENT || node.type === Fragment) {
      return renderNode(node.props.children ?? null, depth + 1);
    }

    if (node.type === VWF_PORTAL || node.type === Portal) {
      const portalProps = node.props as unknown as PortalProps;
      return portalProps.ssrFallback !== undefined ? renderNode(portalProps.ssrFallback, depth + 1) : '';
    }

    if (node.type === VWF_FOR || node.type === For) {
      const forProps = node.props as unknown as ForProps<any>;
      const resolved = resolveForChildren(forProps, depth);
      const inner = renderNode(resolved, depth + 1);
      return withMarkers ? `<!--vwf-for-->${inner}<!--/vwf-for-->` : inner;
    }

    // ErrorBoundary handling
    if (node.type === ErrorBoundary) {
      const ebProps = node.props as unknown as ErrorBoundaryProps;
      try {
        const inner = renderNode(ebProps.children ?? null, depth + 1);
        return withMarkers ? `<!--vwf-eb-->${inner}<!--/vwf-eb-->` : inner;
      } catch (err) {
        if (isThenable(err)) throw err;
        errorCount += 1;
        const errObj = err instanceof Error ? err : new Error(String(err));
        ebProps.onError?.(errObj);
        const fb =
          typeof ebProps.fallback === 'function'
            ? ebProps.fallback(errObj, () => {})
            : ebProps.fallback;
        const innerFb = renderNode(fb, depth + 1);
        return withMarkers ? `<!--vwf-eb-->${innerFb}<!--/vwf-eb-->` : innerFb;
      }
    }

    // Suspense fallback during synchronous SSR
    if (node.type === Suspense) {
      const spProps = node.props as unknown as SuspenseProps;
      try {
        return renderNode(spProps.children ?? null, depth + 1);
      } catch (err) {
        if (isThenable(err)) {
          return renderNode(spProps.fallback, depth + 1);
        }
        throw err;
      }
    }

    // Function / Component execution
    if (typeof node.type === 'function') {
      const compFn = node.type;
      const scopeMap = new Map<symbol, unknown>();
      const slotsMap = createComponentSlotsMap(node.props as Record<string, unknown>);
      if (compFn !== Slot) {
        scopeMap.set(ACTIVE_SLOTS_CTX.id, slotsMap);
      }
      const frame: ActiveComponentFrame = {
        mountCallbacks: [],
        cleanupCallbacks: [],
        errorCapturedHandlers: [],
        slots: slotsMap,
      };
      contextStack.push(scopeMap);
      componentFrameStack.push(frame);
      try {
        const rendered = compFn(node.props);
        const innerHtml = renderNode(rendered, depth + 1);
        if (compFn.island) {
          islandSeq += 1;
          const islandId = `vwf_island_${islandSeq}`;
          const islandName = compFn.displayName || compFn.name || 'Island';
          const serializableProps = buildSerializableIslandProps(
            compFn,
            node.props as Record<string, unknown>
          );
          islands.push({ id: islandId, name: islandName, props: serializableProps });
          const encodedProps = escapeHtmlAttr(JSON.stringify(serializableProps));
          return `<div data-vwf-island="${escapeHtmlAttr(islandName)}" data-vwf-island-id="${islandId}" data-vwf-props="${encodedProps}">${innerHtml}</div>`;
        }
        return innerHtml;
      } catch (err) {
        if (!isThenable(err)) {
          const errObj = err instanceof Error ? err : new Error(String(err));
          for (const handler of frame.errorCapturedHandlers) {
            try {
              if (handler(errObj) === false) break;
            } catch {
              // ignore secondary error hook throw
            }
          }
        }
        throw err;
      } finally {
        componentFrameStack.pop();
        contextStack.pop();
      }
    }

    // Intrinsic HTML tag
    const tag = String(node.type).replace(/[^a-zA-Z0-9:-]/g, '');
    if (!tag) return '';

    const { attrs, trustedHtml } = renderIntrinsicAttrsToString(
      node.props as Record<string, unknown>
    );

    const openTag = attrs.length > 0 ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`;
    if (VOID_HTML_TAGS.has(tag.toLowerCase())) {
      return openTag;
    }

    const childrenHtml =
      trustedHtml !== null ? trustedHtml : renderNode(node.props.children ?? null, depth + 1);
    return `${openTag}${childrenHtml}</${tag}>`;
  }

  const rootScope = new Map<symbol, unknown>();
  contextStack.push(rootScope);
  idScopeStack.push({ prefix: options.idPrefix ?? '', counter: 0 });
  try {
    const html = renderNode(root, 0);
    return {
      html,
      islands,
      durationMs: Number((performance.now() - start).toFixed(2)),
      errorCount,
    };
  } finally {
    idScopeStack.pop();
    contextStack.pop();
  }
}

export function renderViewToStream(
  root: ViewChild,
  options: StreamViewOptions = {}
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const maxDepth = options.maxDepth ?? 64;
  const withMarkers = Boolean(options.hydrationMarkers);
  let suspenseSeq = 0;
  let islandSeq = 0;
  const pending: PendingSuspenseBoundary[] = [];
  const streamNonceAttr = options.nonce ? ` nonce="${escapeHtmlAttr(options.nonce)}"` : '';

  function renderStreamingNode(node: ViewChild, depth: number): string {
    if (depth > maxDepth) {
      throw new ValdevraViewError(`Maximum view render depth (${maxDepth}) exceeded`, 'MAX_RENDER_DEPTH');
    }
    if (node === null || node === undefined || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return escapeHtmlText(String(node));
    if (typeof node === 'function') {
      const inner = renderStreamingNode((node as ViewAccessor)(), depth + 1);
      return withMarkers ? `<!--vwf-d-->${inner}<!--/vwf-d-->` : inner;
    }
    if (Array.isArray(node)) return node.map((c) => renderStreamingNode(c, depth + 1)).join('');
    if (!isValdevraElement(node)) return escapeHtmlText(String(node));
    if (node.type === VWF_FRAGMENT || node.type === Fragment) {
      return renderStreamingNode(node.props.children ?? null, depth + 1);
    }
    if (node.type === VWF_PORTAL || node.type === Portal) {
      const portalProps = node.props as unknown as PortalProps;
      return portalProps.ssrFallback !== undefined
        ? renderStreamingNode(portalProps.ssrFallback, depth + 1)
        : '';
    }
    if (node.type === VWF_FOR || node.type === For) {
      const forProps = node.props as unknown as ForProps<any>;
      const inner = renderStreamingNode(resolveForChildren(forProps, depth), depth + 1);
      return withMarkers ? `<!--vwf-for-->${inner}<!--/vwf-for-->` : inner;
    }

    if (node.type === ErrorBoundary) {
      const ebProps = node.props as unknown as ErrorBoundaryProps;
      try {
        return renderStreamingNode(ebProps.children ?? null, depth + 1);
      } catch (err) {
        if (isThenable(err)) throw err;
        const errObj = err instanceof Error ? err : new Error(String(err));
        ebProps.onError?.(errObj);
        options.onError?.(errObj);
        const fb =
          typeof ebProps.fallback === 'function'
            ? ebProps.fallback(errObj, () => {})
            : ebProps.fallback;
        return renderStreamingNode(fb, depth + 1);
      }
    }

    if (node.type === Suspense) {
      const spProps = node.props as unknown as SuspenseProps;
      try {
        return renderStreamingNode(spProps.children ?? null, depth + 1);
      } catch (err) {
        if (isThenable(err)) {
          suspenseSeq += 1;
          const sid = suspenseSeq;
          const fallbackHtml = renderStreamingNode(spProps.fallback, depth + 1);
          pending.push({
            id: sid,
            promise: err,
            renderResolved: () => {
              try {
                return renderStreamingNode(spProps.children ?? null, depth + 1);
              } catch (innerErr) {
                const errObj =
                  innerErr instanceof Error ? innerErr : new Error('Async boundary failed');
                options.onError?.(errObj);
                return `<div data-vwf-stream-error="true">${escapeHtmlText(errObj.message)}</div>`;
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
      const scopeMap = new Map<symbol, unknown>();
      const slotsMap = createComponentSlotsMap(node.props as Record<string, unknown>);
      if (compFn !== Slot) {
        scopeMap.set(ACTIVE_SLOTS_CTX.id, slotsMap);
      }
      const frame: ActiveComponentFrame = {
        mountCallbacks: [],
        cleanupCallbacks: [],
        errorCapturedHandlers: [],
        slots: slotsMap,
      };
      contextStack.push(scopeMap);
      componentFrameStack.push(frame);
      try {
        const innerHtml = renderStreamingNode(compFn(node.props), depth + 1);
        if (compFn.island) {
          islandSeq += 1;
          const islandId = `vwf_island_${islandSeq}`;
          const islandName = compFn.displayName || compFn.name || 'Island';
          const serializableProps = buildSerializableIslandProps(
            compFn,
            node.props as Record<string, unknown>
          );
          const encodedProps = escapeHtmlAttr(JSON.stringify(serializableProps));
          return `<div data-vwf-island="${escapeHtmlAttr(islandName)}" data-vwf-island-id="${islandId}" data-vwf-props="${encodedProps}">${innerHtml}</div>`;
        }
        return innerHtml;
      } finally {
        componentFrameStack.pop();
        contextStack.pop();
      }
    }

    const tag = String(node.type).replace(/[^a-zA-Z0-9:-]/g, '');
    if (!tag) return '';
    const { attrs, trustedHtml } = renderIntrinsicAttrsToString(
      node.props as Record<string, unknown>
    );
    const open = attrs.length > 0 ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`;
    if (VOID_HTML_TAGS.has(tag.toLowerCase())) return open;
    const innerHtml =
      trustedHtml !== null ? trustedHtml : renderStreamingNode(node.props.children ?? null, depth + 1);
    return `${open}${innerHtml}</${tag}>`;
  }

  let cancelled = false;
  let closed = false;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const enqueueSafe = (text: string): boolean => {
        if (cancelled || closed || options.signal?.aborted) return false;
        try {
          controller.enqueue(encoder.encode(text));
          return true;
        } catch {
          cancelled = true;
          closed = true;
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

      if (cancelled || options.signal?.aborted) {
        closeSafe();
        return;
      }
      const rootScope = new Map<symbol, unknown>();
      contextStack.push(rootScope);
      idScopeStack.push({ prefix: options.idPrefix ?? '', counter: 0 });
      try {
        const initialHtml = renderStreamingNode(root, 0);
        if (!enqueueSafe(initialHtml)) {
          closeSafe();
          return;
        }
      } finally {
        idScopeStack.pop();
        contextStack.pop();
      }

      const deadlineAt =
        typeof options.timeoutMs === 'number' && options.timeoutMs > 0
          ? Date.now() + options.timeoutMs
          : null;

      while (pending.length > 0) {
        if (cancelled || closed || options.signal?.aborted) break;
        const nextBatch = pending.splice(0, pending.length);
        await Promise.all(
          nextBatch.map(async (boundary) => {
            if (cancelled || closed || options.signal?.aborted) return;
            let timedOut = false;
            let timerId: ReturnType<typeof setTimeout> | undefined;
            let onAbort: (() => void) | undefined;
            try {
              const racers: Array<Promise<unknown>> = [boundary.promise.catch(() => {})];
              if (deadlineAt !== null) {
                const remaining = Math.max(0, deadlineAt - Date.now());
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
              if (timerId !== undefined) clearTimeout(timerId);
              if (onAbort && options.signal) {
                options.signal.removeEventListener('abort', onAbort);
              }
            }
            if (cancelled || closed || options.signal?.aborted) return;

            const resolvedHtml = timedOut
              ? `<div data-vwf-stream-timeout="true">Streaming boundary timed out</div>`
              : boundary.renderResolved();
            const chunk = `<template id="vwf-t-${boundary.id}">${resolvedHtml}</template><script${streamNonceAttr}>(function(){var b=document.getElementById("vwf-b-${boundary.id}"),t=document.getElementById("vwf-t-${boundary.id}");if(b&&t){b.replaceWith(t.content);t.remove();}})();</script>`;
            enqueueSafe(chunk);
          })
        );
      }

      closeSafe();
    },
    cancel() {
      cancelled = true;
      closed = true;
    },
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
}): string {
  const rendered = renderViewToString(options.body, {
    hydrationMarkers: options.hydrationMarkers,
  });
  const safeTitle = escapeHtmlText(options.title);
  const safeDesc = escapeHtmlAttr(options.description ?? 'Rendered natively by Valdevra.js View Engine');
  const lang = escapeHtmlAttr(options.lang ?? 'en');
  const safeState = JSON.stringify(options.state ?? null).replace(/</g, '\\u003c');
  const nonceAttr = options.nonce ? ` nonce="${escapeHtmlAttr(options.nonce)}"` : '';

  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    ${options.headTags ?? ''}
    ${options.styles ? `<style${nonceAttr}>${options.styles}</style>` : ''}
  </head>
  <body>
    <div id="valdevra-root" data-vwf-ssr="native">${rendered.html}</div>
    <script id="__VALDEVRA_STATE__"${nonceAttr} type="application/json">${safeState}</script>
  </body>
</html>`;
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
  addEventListener(type: string, listener: (ev: any) => void): void;
  removeEventListener(type: string, listener: (ev: any) => void): void;
  querySelectorAll?(selector: string): ArrayLike<DomElementLike>;
  remove?: () => void;
  value?: string;
}

export interface DomDocumentAdapter {
  createElement(tag: string): DomElementLike;
  createTextNode(text: string): DomTextLike;
  createComment?(data: string): DomTextLike;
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
  clearContainer?: boolean;
  idPrefix?: string;
}

export interface HydrateViewOptions {
  document?: DomDocumentAdapter;
  idPrefix?: string;
  onMismatch?: (info: HydrationMismatchInfo) => void;
  onMismatchStrategy?: 'recover' | 'throw';
}

export interface HydrateIslandsOptions {
  document?: DomDocumentAdapter;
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
  doc: DomDocumentAdapter,
  options: {
    idPrefix?: string;
    onMismatch?: (info: HydrationMismatchInfo) => void;
    onMismatchStrategy?: 'recover' | 'throw';
  }
) {
  const stats: MountStats = {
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

  function makeMarker(label: string): DomTextLike {
    const node = doc.createComment ? doc.createComment(label) : doc.createTextNode('');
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

  function insertNode(
    parent: DomElementLike,
    node: DomElementLike | DomTextLike,
    beforeRef: DomElementLike | DomTextLike | null
  ) {
    if (beforeRef && parent.insertBefore) {
      parent.insertBefore(node, beforeRef);
    } else {
      parent.appendChild(node);
    }
  }

  function removeDomNodes(nodes: Array<DomElementLike | DomTextLike>, parent: DomElementLike | null | undefined) {
    for (const n of nodes) {
      const p = n.parentNode ?? parent;
      if (p) {
        p.removeChild(n);
        stats.nodesRemoved += 1;
      } else if (typeof n.remove === 'function') {
        n.remove();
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

  function withRestoredContexts<T>(scopes: Array<Map<symbol, unknown>>, fn: () => T): T {
    if (contextStack.length > 0 || scopes.length === 0) {
      return fn();
    }
    for (let i = 0; i < scopes.length; i++) {
      contextStack.push(scopes[i]);
    }
    try {
      return fn();
    } finally {
      contextStack.length = 0;
    }
  }

  function renderIntoArray(
    targetParent: DomElementLike,
    beforeAnchor: DomElementLike | DomTextLike | null,
    val: ViewChild,
    disposers: Array<() => void>,
    errSink: ErrorSink | null
  ): Array<DomElementLike | DomTextLike> {
    const tempParent: DomElementLike = {
      nodeType: 11,
      tagName: '#FRAGMENT',
      textContent: '',
      childNodes: [],
      setAttribute() {},
      removeAttribute() {},
      appendChild(node) {
        insertNode(targetParent, node, beforeAnchor);
        return node;
      },
      insertBefore(node, ref) {
        insertNode(targetParent, node, ref ?? beforeAnchor);
        return node;
      },
      removeChild(node) {
        targetParent.removeChild(node);
      },
      addEventListener() {},
      removeEventListener() {},
    };
    return appendChildView(tempParent, val, disposers, errSink);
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
      if (
        UNSAFE_PROP_KEYS.has(rawKey) ||
        rawKey === 'children' ||
        rawKey === 'slots' ||
        rawKey === 'ref' ||
        rawKey === 'key'
      ) {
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

      if (rawKey.startsWith('on') && typeof rawVal === 'function') {
        const eventName = rawKey.slice(2).toLowerCase();
        const handler = rawVal as (ev: any) => void;
        el.addEventListener(eventName, handler);
        registerDisposer(disposers, () => el.removeEventListener(eventName, handler));
        continue;
      }

      const attrName = rawKey === 'className' ? 'class' : rawKey === 'htmlFor' ? 'for' : rawKey;
      if (!isSafeAttrName(attrName)) continue;

      const applyAttr = (val: unknown) => {
        if (val === false || val === null || val === undefined) {
          el.removeAttribute(attrName);
        } else if (val === true) {
          if (!hydratingExisting || el.getAttribute?.(attrName) !== '') {
            el.setAttribute(attrName, '');
          }
        } else if (attrName === 'style' && typeof val === 'object') {
          const css = styleObjectToString(val as Record<string, string | number>);
          if (!hydratingExisting || el.getAttribute?.('style') !== css) {
            el.setAttribute('style', css);
          }
        } else {
          const strVal = String(val);
          if (!isSafeAttrUrl(attrName, strVal)) return;
          if (!hydratingExisting || el.getAttribute?.(attrName) !== strVal) {
            el.setAttribute(attrName, strVal);
          }
          if (attrName === 'value') {
            el.value = strVal;
          }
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
            if (errSink && !isThenable(err) && errSink(err)) {
              return;
            }
            throw err;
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
    }
  ): Array<DomElementLike | DomTextLike> {

    const endAnchor = adoptedInitial
      ? adoptedInitial.anchor
      : (() => {
          const a = makeMarker('vwf-for-end');
          insertNode(parent, a, null);
          return a;
        })();

    let currentEntries: KeyedEntry[] = [];
    let fallbackNodes: Array<DomElementLike | DomTextLike> = [];
    let fallbackDisposers: Array<() => void> = [];
    let isFirstRun = true;
    const capturedContexts = contextStack.slice();

    const stop = effect(() => withRestoredContexts(capturedContexts, () => {
      try {
        const rawList = typeof forProps.each === 'function' ? forProps.each() : forProps.each;
        const list = rawList ?? [];

        if (!isFirstRun) {
          stats.reactiveUpdates += 1;
        }

        const targetParent = endAnchor.parentNode ?? parent;

        if (list.length === 0) {
          for (const entry of currentEntries) {
            runDisposers(entry.disposers);
            removeDomNodes(entry.nodes, targetParent);
          }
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
                'for-fallback'
              );
            } else {
              removeDomNodes(adoptedInitial.nodes, targetParent);
            }
            adoptedInitial.nodes.length = 0;
          } else if (fallbackNodes.length === 0 && forProps.fallback !== undefined && forProps.fallback !== null) {
            fallbackNodes = renderIntoArray(targetParent, endAnchor, forProps.fallback, fallbackDisposers, errSink);
          }
          isFirstRun = false;
          return;
        }

        // Non-empty list: dispose fallback if active
        if (fallbackNodes.length > 0 || fallbackDisposers.length > 0) {
          runDisposers(fallbackDisposers);
          fallbackDisposers = [];
          removeDomNodes(fallbackNodes, targetParent);
          fallbackNodes = [];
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
            while (seenKeys.has(`${String(baseKey)}#dup_${dupIdx}`)) {
              dupIdx += 1;
            }
            finalKey = `${String(baseKey)}#dup_${dupIdx}`;
          }
          seenKeys.add(finalKey);
          desiredItems.push({ key: finalKey, item, idx, view: preRendered });
        }

        if (isFirstRun && adoptedInitial?.hydrateNodes) {
          const hydratedItems = desiredItems.map((d) => ({
            key: d.key,
            view:
              d.view !== undefined
                ? d.view
                : (() => {
                    const child = forProps.children(d.item, d.idx);
                    if (forProps.keyFn && isValdevraElement(child) && (child.key === null || child.key === undefined)) {
                      return { ...child, key: d.key };
                    }
                    return child;
                  })(),
          }));
          currentEntries = adoptedInitial.hydrateNodes(adoptedInitial.nodes, hydratedItems, targetParent);
          isFirstRun = false;
          return;
        }
        isFirstRun = false;

        // Fast initial mount when no previous entries exist
        if (currentEntries.length === 0) {
          const nextEntries: KeyedEntry[] = [];
          for (const d of desiredItems) {
            const itemDisposers: Array<() => void> = [];
            const view =
              d.view !== undefined
                ? d.view
                : (() => {
                    const c = forProps.children(d.item, d.idx);
                    if (forProps.keyFn && isValdevraElement(c) && (c.key === null || c.key === undefined)) {
                      return { ...c, key: d.key };
                    }
                    return c;
                  })();
            const createdNodes = renderIntoArray(targetParent, endAnchor, view, itemDisposers, errSink);
            nextEntries.push({ key: d.key, nodes: createdNodes, disposers: itemDisposers });
          }
          currentEntries = nextEntries;
          return;
        }

        // Keyed LIS Reconciliation
        const prevMap = new Map<string | number, { entry: KeyedEntry; index: number }>();
        for (let i = 0; i < currentEntries.length; i++) {
          prevMap.set(currentEntries[i].key, { entry: currentEntries[i], index: i });
        }

        const nextKeySet = new Set(desiredItems.map((d) => d.key));
        for (const oldEntry of currentEntries) {
          if (!nextKeySet.has(oldEntry.key)) {
            runDisposers(oldEntry.disposers);
            removeDomNodes(oldEntry.nodes, targetParent);
          }
        }

        const prevPositions = new Array<number>(desiredItems.length);
        for (let i = 0; i < desiredItems.length; i++) {
          const found = prevMap.get(desiredItems[i].key);
          prevPositions[i] = found ? found.index : -1;
        }
        const stableSet = computeLisIndexSet(prevPositions);

        const nextEntries = new Array<KeyedEntry>(desiredItems.length);
        let cursorRef: DomElementLike | DomTextLike = endAnchor;

        for (let i = desiredItems.length - 1; i >= 0; i--) {
          const d = desiredItems[i];
          const found = prevMap.get(d.key);

          if (found) {
            const entry = found.entry;
            stats.nodesReused += entry.nodes.length;
            if (!stableSet.has(i)) {
              for (let nIdx = 0; nIdx < entry.nodes.length; nIdx++) {
                insertNode(targetParent, entry.nodes[nIdx], cursorRef);
                stats.nodesMoved += 1;
              }
            }
            nextEntries[i] = entry;
            if (entry.nodes.length > 0) {
              cursorRef = entry.nodes[0];
            }
          } else {
            const itemDisposers: Array<() => void> = [];
            const view =
              d.view !== undefined
                ? d.view
                : (() => {
                    const c = forProps.children(d.item, d.idx);
                    if (forProps.keyFn && isValdevraElement(c) && (c.key === null || c.key === undefined)) {
                      return { ...c, key: d.key };
                    }
                    return c;
                  })();
            const createdNodes = renderIntoArray(targetParent, cursorRef, view, itemDisposers, errSink);
            const entry: KeyedEntry = { key: d.key, nodes: createdNodes, disposers: itemDisposers };
            nextEntries[i] = entry;
            if (createdNodes.length > 0) {
              cursorRef = createdNodes[0];
            }
          }
        }

        currentEntries = nextEntries;
      } catch (err) {
        if (errSink && !isThenable(err) && errSink(err)) {
          return;
        }
        throw err;
      }
    }));

    registerDisposer(disposers, () => {
      stop();
      runDisposers(fallbackDisposers);
      removeDomNodes(fallbackNodes, endAnchor.parentNode ?? parent);
      for (const entry of currentEntries) {
        runDisposers(entry.disposers);
        removeDomNodes(entry.nodes, endAnchor.parentNode ?? parent);
      }
      if (endAnchor.parentNode) endAnchor.parentNode.removeChild(endAnchor);
    });

    const outNodes: Array<DomElementLike | DomTextLike> = [];
    for (const e of currentEntries) outNodes.push(...e.nodes);
    outNodes.push(...fallbackNodes, endAnchor);
    return outNodes;
  }

  function mountErrorBoundary(
    parent: DomElementLike,
    ebProps: ErrorBoundaryProps,
    disposers: Array<() => void>,
    parentErrSink: ErrorSink | null,
    hydrationSlice?: {
      anchor: DomTextLike;
      ssrNodes: Array<DomElementLike | DomTextLike>;
    }
  ): Array<DomElementLike | DomTextLike> {
    const anchor = hydrationSlice ? hydrationSlice.anchor : makeMarker('vwf-eb');
    if (!hydrationSlice) {
      insertNode(parent, anchor, null);
    }

    const errorSignal = signal<Error | null>(null);
    const resetEpoch = signal(0);
    let currentNodes: Array<DomElementLike | DomTextLike> = [];
    let innerDisposers: Array<() => void> = [];
    let isFirstRun = true;
    let mountedWithError = false;
    const capturedContexts = contextStack.slice();

    const reset = () => {
      batch(() => {
        errorSignal.set(null);
        resetEpoch.set((n) => n + 1);
      });
    };

    const handleChildError: ErrorSink = (err) => {
      if (isThenable(err)) return false;
      const errObj = err instanceof Error ? err : new Error(String(err));
      stats.errorsRecovered += 1;
      ebProps.onError?.(errObj);
      errorSignal.set(errObj);
      return true;
    };

    const stop = effect(() => withRestoredContexts(capturedContexts, () => {
      const currentErr = errorSignal.get();
      resetEpoch.get();
      if (!isFirstRun) {
        stats.reactiveUpdates += 1;
      }

      const targetParent = anchor.parentNode ?? parent;

      if (!(isFirstRun && hydrationSlice)) {
        runDisposers(innerDisposers);
        innerDisposers = [];
        removeDomNodes(currentNodes, targetParent);
        currentNodes = [];
      }

      if (currentErr !== null) {
        mountedWithError = true;
        const fb =
          typeof ebProps.fallback === 'function'
            ? ebProps.fallback(currentErr, reset)
            : ebProps.fallback;
        try {
          currentNodes = renderIntoArray(targetParent, anchor, fb, innerDisposers, parentErrSink);
        } catch (fbErr) {
          if (parentErrSink && !isThenable(fbErr) && parentErrSink(fbErr)) {
            return;
          }
          throw fbErr;
        }
        isFirstRun = false;
        return;
      }

      mountedWithError = false;
      try {
        if (isFirstRun && hydrationSlice) {
          currentNodes = hydrateIntoParentBeforeAnchor(
            targetParent,
            hydrationSlice.ssrNodes,
            anchor,
            ebProps.children ?? null,
            innerDisposers,
            handleChildError,
            'error-boundary'
          );
        } else {
          currentNodes = renderIntoArray(
            targetParent,
            anchor,
            ebProps.children ?? null,
            innerDisposers,
            handleChildError
          );
        }
      } catch (err) {
        if (isThenable(err)) {
          runDisposers(innerDisposers);
          innerDisposers = [];
          removeDomNodes(currentNodes, targetParent);
          currentNodes = [];
          throw err;
        }
        const errObj = err instanceof Error ? err : new Error(String(err));
        if (!mountedWithError) {
          stats.errorsRecovered += 1;
          ebProps.onError?.(errObj);
          runDisposers(innerDisposers);
          innerDisposers = [];
          removeDomNodes(currentNodes, targetParent);
          if (isFirstRun && hydrationSlice) {
            removeDomNodes(hydrationSlice.ssrNodes, targetParent);
          }
          currentNodes = [];
          const fb =
            typeof ebProps.fallback === 'function'
              ? ebProps.fallback(errObj, reset)
              : ebProps.fallback;
          currentNodes = renderIntoArray(targetParent, anchor, fb, innerDisposers, parentErrSink);
        }
      } finally {
        isFirstRun = false;
      }
    }));

    registerDisposer(disposers, () => {
      stop();
      runDisposers(innerDisposers);
      removeDomNodes(currentNodes, anchor.parentNode ?? parent);
      if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
    });

    return [...currentNodes, anchor];
  }

  function appendChildView(
    parent: DomElementLike,
    child: ViewChild,
    disposers: Array<() => void>,
    errSink: ErrorSink | null
  ): Array<DomElementLike | DomTextLike> {
    if (child === null || child === undefined || typeof child === 'boolean') {
      return [];
    }

    if (typeof child === 'string' || typeof child === 'number') {
      const txt = doc.createTextNode(String(child));
      stats.nodesCreated += 1;
      parent.appendChild(txt);
      return [txt];
    }

    // Reactive accessor (fine-grained O(1) slot update!)
    if (typeof child === 'function') {
      const anchor = makeMarker('vwf-dyn');
      parent.appendChild(anchor);
      let currentNodes: Array<DomElementLike | DomTextLike> = [];
      let innerDisposers: Array<() => void> = [];
      let textNodeSlot: DomTextLike | null = null;
      let prevMemoEl: ValdevraElement | null = null;
      let isFirstRun = true;
      const capturedContexts = contextStack.slice();

      const stop = effect(() => withRestoredContexts(capturedContexts, () => {
        try {
          const nextVal = (child as ViewAccessor)();
          if (!isFirstRun) {
            stats.reactiveUpdates += 1;
          }

          if (
            !isFirstRun &&
            prevMemoEl &&
            isValdevraElement(nextVal) &&
            typeof nextVal.type === 'function' &&
            nextVal.type === prevMemoEl.type &&
            nextVal.type.memoCompare?.(prevMemoEl.props, nextVal.props)
          ) {
            prevMemoEl = nextVal;
            return;
          }
          isFirstRun = false;

          // Fast surgical O(1) path for primitive/text signal updates
          if (
            textNodeSlot !== null &&
            (typeof nextVal === 'string' ||
              typeof nextVal === 'number' ||
              nextVal === null ||
              nextVal === undefined ||
              typeof nextVal === 'boolean')
          ) {
            textNodeSlot.data =
              nextVal === null || nextVal === undefined || typeof nextVal === 'boolean'
                ? ''
                : String(nextVal);
            prevMemoEl = null;
            return;
          }

          runDisposers(innerDisposers);
          innerDisposers = [];
          removeDomNodes(currentNodes, anchor.parentNode ?? parent);
          currentNodes = [];
          textNodeSlot = null;

          const targetParent = anchor.parentNode ?? parent;
          if (typeof nextVal === 'string' || typeof nextVal === 'number') {
            const txt = doc.createTextNode(String(nextVal));
            stats.nodesCreated += 1;
            insertNode(targetParent, txt, anchor);
            textNodeSlot = txt;
            currentNodes = [txt];
            prevMemoEl = null;
            return;
          }

          prevMemoEl =
            isValdevraElement(nextVal) && typeof nextVal.type === 'function' && nextVal.type.memoCompare
              ? nextVal
              : null;
          currentNodes = renderIntoArray(targetParent, anchor, nextVal, innerDisposers, errSink);
        } catch (err) {
          if (errSink && !isThenable(err) && errSink(err)) {
            return;
          }
          throw err;
        }
      }));

      registerDisposer(disposers, () => {
        stop();
        runDisposers(innerDisposers);
        removeDomNodes(currentNodes, anchor.parentNode ?? parent);
        if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
      });
      return [anchor, ...currentNodes];
    }

    if (Array.isArray(child)) {
      const out: Array<DomElementLike | DomTextLike> = [];
      for (const item of child) {
        out.push(...appendChildView(parent, item, disposers, errSink));
      }
      return out;
    }

    if (!isValdevraElement(child)) {
      const txt = doc.createTextNode(String(child));
      stats.nodesCreated += 1;
      parent.appendChild(txt);
      return [txt];
    }

    if (child.type === VWF_FRAGMENT || child.type === Fragment) {
      return appendChildView(parent, child.props.children ?? null, disposers, errSink);
    }

    if (child.type === VWF_FOR || child.type === For) {
      return mountForRegion(parent, child.props as unknown as ForProps<any>, disposers, errSink);
    }

    if (child.type === VWF_PORTAL || child.type === Portal) {
      const portalProps = child.props as unknown as PortalProps;
      const anchor = makeMarker('vwf-portal');
      parent.appendChild(anchor);
      const portalDisposers: Array<() => void> = [];
      let portalNodes: Array<DomElementLike | DomTextLike> = [];
      const resolvedTarget =
        typeof portalProps.target === 'function' ? portalProps.target() : portalProps.target;
      if (resolvedTarget) {
        portalNodes = appendChildView(resolvedTarget, portalProps.children ?? null, portalDisposers, errSink);
      }
      registerDisposer(disposers, () => {
        runDisposers(portalDisposers);
        removeDomNodes(portalNodes, resolvedTarget);
        if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
      });
      return [anchor];
    }

    if (child.type === ErrorBoundary) {
      return mountErrorBoundary(
        parent,
        child.props as unknown as ErrorBoundaryProps,
        disposers,
        errSink
      );
    }

    if (child.type === Suspense) {
      const spProps = child.props as unknown as SuspenseProps;
      const anchor = makeMarker('vwf-suspense');
      parent.appendChild(anchor);
      const retrySignal = signal(0);
      let currentNodes: Array<DomElementLike | DomTextLike> = [];
      let innerDisposers: Array<() => void> = [];
      let isFirstRun = true;
      let disposed = false;

      const stop = effect(() => {
        retrySignal.get();
        if (!isFirstRun) stats.reactiveUpdates += 1;
        isFirstRun = false;

        runDisposers(innerDisposers);
        innerDisposers = [];
        removeDomNodes(currentNodes, anchor.parentNode ?? parent);
        currentNodes = [];

        const targetParent = anchor.parentNode ?? parent;
        try {
          currentNodes = renderIntoArray(targetParent, anchor, spProps.children ?? null, innerDisposers, errSink);
        } catch (err) {
          if (isThenable(err)) {
            runDisposers(innerDisposers);
            innerDisposers = [];
            removeDomNodes(currentNodes, targetParent);
            currentNodes = renderIntoArray(targetParent, anchor, spProps.fallback, innerDisposers, errSink);
            void err.then(
              () => {
                if (!disposed) retrySignal.set((n) => n + 1);
              },
              () => {
                if (!disposed) retrySignal.set((n) => n + 1);
              }
            );
            return;
          }
          if (errSink && errSink(err)) {
            return;
          }
          throw err;
        }
      });

      registerDisposer(disposers, () => {
        disposed = true;
        stop();
        runDisposers(innerDisposers);
        removeDomNodes(currentNodes, anchor.parentNode ?? parent);
        if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
      });
      return [anchor, ...currentNodes];
    }

    // Component execution with isolated context, slots, error capture & lifecycle hooks
    if (typeof child.type === 'function') {
      const scopeMap = new Map<symbol, unknown>();
      const slotsMap = createComponentSlotsMap(child.props as Record<string, unknown>);
      if (child.type !== Slot) {
        scopeMap.set(ACTIVE_SLOTS_CTX.id, slotsMap);
      }
      const frame: ActiveComponentFrame = {
        mountCallbacks: [],
        cleanupCallbacks: [],
        errorCapturedHandlers: [],
        slots: slotsMap,
      };
      const compDisposers: Array<() => void> = [];
      contextStack.push(scopeMap);
      componentFrameStack.push(frame);

      const compErrSink: ErrorSink | null = (err) => {
        if (!isThenable(err)) {
          const errObj = err instanceof Error ? err : new Error(String(err));
          for (const hFn of frame.errorCapturedHandlers) {
            try {
              if (hFn(errObj) === false) {
                return true;
              }
            } catch {
              // ignore hook errors
            }
          }
        }
        return errSink ? errSink(err) : false;
      };

      let rendered: ViewChild = null;
      try {
        rendered = child.type(child.props);
      } catch (err) {
        componentFrameStack.pop();
        contextStack.pop();
        if (!isThenable(err)) {
          const errObj = err instanceof Error ? err : new Error(String(err));
          for (const hFn of frame.errorCapturedHandlers) {
            if (hFn(errObj) === false) {
              return [];
            }
          }
        }
        throw err;
      }
      componentFrameStack.pop();

      let mountedNodes: Array<DomElementLike | DomTextLike> = [];
      try {
        mountedNodes = appendChildView(parent, rendered, compDisposers, compErrSink);
      } finally {
        contextStack.pop();
      }

      for (const mFn of frame.mountCallbacks) {
        const maybeCleanup = mFn();
        if (typeof maybeCleanup === 'function') {
          frame.cleanupCallbacks.push(maybeCleanup);
        }
      }
      registerDisposer(disposers, () => {
        runDisposers(compDisposers);
        for (const cFn of frame.cleanupCallbacks) {
          try {
            cFn();
          } catch {
            // ignore
          }
        }
      });
      return mountedNodes;
    }

    // Intrinsic DOM Element
    const tag = String(child.type).replace(/[^a-zA-Z0-9:-]/g, '');
    if (!tag) return [];
    const el = doc.createElement(tag);
    stats.nodesCreated += 1;

    bindElementProps(el, child.props as Record<string, unknown>, disposers, errSink, false);

    if (child.props.children !== undefined) {
      appendChildView(el, child.props.children, disposers, errSink);
    }

    parent.appendChild(el);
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
    pathPrefix: string
  ): Array<DomElementLike | DomTextLike> {
    const out: Array<DomElementLike | DomTextLike> = [];
    const hydrated = hydrateSlice(parent, ssrNodes, view, disposers, errSink, pathPrefix, beforeRef);
    out.push(...hydrated.adoptedAndCreated);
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
    trailingRef: DomElementLike | DomTextLike | null = null
  ): { consumed: number; adoptedAndCreated: Array<DomElementLike | DomTextLike> } {
    let cursor = 0;
    const resultNodes: Array<DomElementLike | DomTextLike> = [];

    function nextBeforeRef(): DomElementLike | DomTextLike | null {
      return cursor < ssrNodes.length ? ssrNodes[cursor] : trailingRef;
    }

    function walk(vNode: ViewChild, vPath: string): void {
      if (vNode === null || vNode === undefined || typeof vNode === 'boolean') {
        return;
      }

      if (typeof vNode === 'string' || typeof vNode === 'number') {
        const expectedText = String(vNode);
        const cur = ssrNodes[cursor];
        if (cur && cur.nodeType === 3) {
          const txt = cur as DomTextLike;
          if (txt.data !== expectedText) {
            reportMismatch({
              path: vPath,
              reason: 'text-mismatch',
              expected: expectedText,
              actual: txt.data,
            });
            txt.data = expectedText;
          }
          stats.nodesAdopted += 1;
          cursor += 1;
          resultNodes.push(txt);
          return;
        }
        reportMismatch({
          path: vPath,
          reason: 'missing-node',
          expected: `text(${expectedText})`,
          actual: cur ? (cur.nodeType === 1 ? (cur as DomElementLike).tagName.toLowerCase() : `#node(${cur.nodeType})`) : 'eof',
        });
        const txt = doc.createTextNode(expectedText);
        stats.nodesCreated += 1;
        insertNode(parent, txt, nextBeforeRef());
        resultNodes.push(txt);
        return;
      }

      // Reactive accessor in hydration
      if (typeof vNode === 'function') {
        const cur = ssrNodes[cursor];
        let markedSlice: Array<DomElementLike | DomTextLike> | null = null;
        let anchor: DomTextLike;

        if (cur && cur.nodeType === 8 && (cur as DomTextLike).data === 'vwf-d') {
          const endIdx = findCommentMarkerEnd(ssrNodes, cursor, 'vwf-d', '/vwf-d');
          if (endIdx > cursor) {
            markedSlice = ssrNodes.slice(cursor + 1, endIdx);
            anchor = ssrNodes[endIdx] as DomTextLike;
            stats.nodesAdopted += 1;
            removeDomNodes([cur], parent);
            cursor = endIdx + 1;
          } else {
            anchor = makeMarker('vwf-dyn');
            insertNode(parent, anchor, nextBeforeRef());
          }
        } else {
          anchor = makeMarker('vwf-dyn');
        }

        let currentNodes: Array<DomElementLike | DomTextLike> = [];
        let innerDisposers: Array<() => void> = [];
        let textNodeSlot: DomTextLike | null = null;
        let prevMemoEl: ValdevraElement | null = null;
        let isFirstRun = true;
        const capturedContexts = contextStack.slice();

        const stop = effect(() => withRestoredContexts(capturedContexts, () => {
          try {
            const nextVal = (vNode as ViewAccessor)();
            if (!isFirstRun) {
              stats.reactiveUpdates += 1;
            }

            if (isFirstRun) {
              isFirstRun = false;
              prevMemoEl =
                isValdevraElement(nextVal) && typeof nextVal.type === 'function' && nextVal.type.memoCompare
                  ? nextVal
                  : null;
              if (markedSlice !== null) {
                if (
                  markedSlice.length === 1 &&
                  markedSlice[0].nodeType === 3 &&
                  (typeof nextVal === 'string' || typeof nextVal === 'number')
                ) {
                  const txt = markedSlice[0] as DomTextLike;
                  const str = String(nextVal);
                  if (txt.data !== str) {
                    reportMismatch({
                      path: vPath,
                      reason: 'text-mismatch',
                      expected: str,
                      actual: txt.data,
                    });
                    txt.data = str;
                  }
                  stats.nodesAdopted += 1;
                  textNodeSlot = txt;
                  currentNodes = [txt];
                } else {
                  currentNodes = hydrateIntoParentBeforeAnchor(
                    parent,
                    markedSlice,
                    anchor,
                    nextVal,
                    innerDisposers,
                    errSink,
                    vPath
                  );
                }
                return;
              }

              // Markerless SSR hydration of dynamic slot
              const maybeText = ssrNodes[cursor];
              if (typeof nextVal === 'string' || typeof nextVal === 'number') {
                const str = String(nextVal);
                if (maybeText && maybeText.nodeType === 3) {
                  const txt = maybeText as DomTextLike;
                  if (txt.data !== str) {
                    reportMismatch({
                      path: vPath,
                      reason: 'text-mismatch',
                      expected: str,
                      actual: txt.data,
                    });
                    txt.data = str;
                  }
                  stats.nodesAdopted += 1;
                  cursor += 1;
                  insertNode(parent, anchor, nextBeforeRef());
                  textNodeSlot = txt;
                  currentNodes = [txt];
                } else {
                  reportMismatch({
                    path: vPath,
                    reason: 'missing-node',
                    expected: `text(${str})`,
                    actual: maybeText ? `#node(${maybeText.nodeType})` : 'eof',
                  });
                  insertNode(parent, anchor, nextBeforeRef());
                  const txt = doc.createTextNode(str);
                  stats.nodesCreated += 1;
                  insertNode(parent, txt, anchor);
                  textNodeSlot = txt;
                  currentNodes = [txt];
                }
                return;
              }

              if (nextVal === null || nextVal === undefined || typeof nextVal === 'boolean') {
                insertNode(parent, anchor, nextBeforeRef());
                currentNodes = [];
                return;
              }

              const subRes = hydrateSlice(
                parent,
                ssrNodes.slice(cursor),
                nextVal,
                innerDisposers,
                errSink,
                vPath,
                nextBeforeRef()
              );
              cursor += subRes.consumed;
              insertNode(parent, anchor, nextBeforeRef());
              currentNodes = subRes.adoptedAndCreated;
              return;
            }

            if (
              prevMemoEl &&
              isValdevraElement(nextVal) &&
              typeof nextVal.type === 'function' &&
              nextVal.type === prevMemoEl.type &&
              nextVal.type.memoCompare?.(prevMemoEl.props, nextVal.props)
            ) {
              prevMemoEl = nextVal;
              return;
            }

            // Subsequent reactive runs (same O(1) path as mountView)
            if (
              textNodeSlot !== null &&
              (typeof nextVal === 'string' ||
                typeof nextVal === 'number' ||
                nextVal === null ||
                nextVal === undefined ||
                typeof nextVal === 'boolean')
            ) {
              textNodeSlot.data =
                nextVal === null || nextVal === undefined || typeof nextVal === 'boolean'
                  ? ''
                  : String(nextVal);
              prevMemoEl = null;
              return;
            }

            const targetParent = anchor.parentNode ?? parent;
            runDisposers(innerDisposers);
            innerDisposers = [];
            removeDomNodes(currentNodes, targetParent);
            currentNodes = [];
            textNodeSlot = null;

            if (typeof nextVal === 'string' || typeof nextVal === 'number') {
              const txt = doc.createTextNode(String(nextVal));
              stats.nodesCreated += 1;
              insertNode(targetParent, txt, anchor);
              textNodeSlot = txt;
              currentNodes = [txt];
              prevMemoEl = null;
              return;
            }

            prevMemoEl =
              isValdevraElement(nextVal) && typeof nextVal.type === 'function' && nextVal.type.memoCompare
                ? nextVal
                : null;
            currentNodes = renderIntoArray(targetParent, anchor, nextVal, innerDisposers, errSink);
          } catch (err) {
            if (errSink && !isThenable(err) && errSink(err)) {
              return;
            }
            throw err;
          }
        }));

        registerDisposer(disposers, () => {
          stop();
          runDisposers(innerDisposers);
          removeDomNodes(currentNodes, anchor.parentNode ?? parent);
          if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
        });
        resultNodes.push(...currentNodes, anchor);
        return;
      }

      if (Array.isArray(vNode)) {
        for (let i = 0; i < vNode.length; i++) {
          walk(vNode[i], `${vPath}[${i}]`);
        }
        return;
      }

      if (!isValdevraElement(vNode)) {
        walk(String(vNode), vPath);
        return;
      }

      if (vNode.type === VWF_FRAGMENT || vNode.type === Fragment) {
        walk(vNode.props.children ?? null, vPath);
        return;
      }

      if (vNode.type === VWF_PORTAL || vNode.type === Portal) {
        const portalProps = vNode.props as unknown as PortalProps;
        const anchor = makeMarker('vwf-portal');
        insertNode(parent, anchor, nextBeforeRef());
        const portalDisposers: Array<() => void> = [];
        let portalNodes: Array<DomElementLike | DomTextLike> = [];
        const resolvedTarget =
          typeof portalProps.target === 'function' ? portalProps.target() : portalProps.target;
        if (resolvedTarget) {
          portalNodes = appendChildView(resolvedTarget, portalProps.children ?? null, portalDisposers, errSink);
        }
        registerDisposer(disposers, () => {
          runDisposers(portalDisposers);
          removeDomNodes(portalNodes, resolvedTarget);
          if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
        });
        resultNodes.push(anchor);
        return;
      }

      if (vNode.type === VWF_FOR || vNode.type === For) {
        const forProps = vNode.props as unknown as ForProps<any>;
        const cur = ssrNodes[cursor];
        let forSlice: Array<DomElementLike | DomTextLike> = [];
        let forAnchor: DomTextLike;

        if (cur && cur.nodeType === 8 && (cur as DomTextLike).data === 'vwf-for') {
          const endIdx = findCommentMarkerEnd(ssrNodes, cursor, 'vwf-for', '/vwf-for');
          if (endIdx > cursor) {
            forSlice = ssrNodes.slice(cursor + 1, endIdx);
            forAnchor = ssrNodes[endIdx] as DomTextLike;
            stats.nodesAdopted += 1;
            removeDomNodes([cur], parent);
            cursor = endIdx + 1;
          } else {
            forAnchor = makeMarker('vwf-for-end');
            insertNode(parent, forAnchor, nextBeforeRef());
          }
        } else {
          // Markerless SSR <For>: consume matching count of upcoming sibling nodes
          const rawList = typeof forProps.each === 'function' ? forProps.each() : forProps.each;
          const count = rawList?.length ?? 0;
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
        const cur = ssrNodes[cursor];
        let ebSlice: Array<DomElementLike | DomTextLike>;
        let ebAnchor: DomTextLike;
        if (cur && cur.nodeType === 8 && (cur as DomTextLike).data === 'vwf-eb') {
          const endIdx = findCommentMarkerEnd(ssrNodes, cursor, 'vwf-eb', '/vwf-eb');
          if (endIdx > cursor) {
            ebSlice = ssrNodes.slice(cursor + 1, endIdx);
            ebAnchor = ssrNodes[endIdx] as DomTextLike;
            stats.nodesAdopted += 1;
            removeDomNodes([cur], parent);
            cursor = endIdx + 1;
          } else {
            ebSlice = [];
            ebAnchor = makeMarker('vwf-eb');
            insertNode(parent, ebAnchor, nextBeforeRef());
          }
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
        // Hydrate children synchronously if resolved, or suspend
        const spProps = vNode.props as unknown as SuspenseProps;
        walk(spProps.children ?? null, `${vPath}>Suspense`);
        return;
      }

      if (typeof vNode.type === 'function') {
        const compFn = vNode.type;
        const scopeMap = new Map<symbol, unknown>();
        const slotsMap = createComponentSlotsMap(vNode.props as Record<string, unknown>);
        if (compFn !== Slot) {
          scopeMap.set(ACTIVE_SLOTS_CTX.id, slotsMap);
        }
        const frame: ActiveComponentFrame = {
          mountCallbacks: [],
          cleanupCallbacks: [],
          errorCapturedHandlers: [],
          slots: slotsMap,
        };
        const compDisposers: Array<() => void> = [];
        contextStack.push(scopeMap);
        componentFrameStack.push(frame);

        const compErrSink: ErrorSink | null = (err) => {
          if (!isThenable(err)) {
            const errObj = err instanceof Error ? err : new Error(String(err));
            for (const hFn of frame.errorCapturedHandlers) {
              try {
                if (hFn(errObj) === false) return true;
              } catch {
                // ignore hook error
              }
            }
          }
          return errSink ? errSink(err) : false;
        };

        let rendered: ViewChild = null;
        try {
          rendered = compFn(vNode.props);
        } catch (err) {
          componentFrameStack.pop();
          contextStack.pop();
          if (!isThenable(err)) {
            const errObj = err instanceof Error ? err : new Error(String(err));
            for (const hFn of frame.errorCapturedHandlers) {
              if (hFn(errObj) === false) return;
            }
          }
          throw err;
        }
        componentFrameStack.pop();

        const compName = compFn.displayName || compFn.name || 'Component';
        try {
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
        } finally {
          contextStack.pop();
        }

        for (const mFn of frame.mountCallbacks) {
          const maybeCleanup = mFn();
          if (typeof maybeCleanup === 'function') {
            frame.cleanupCallbacks.push(maybeCleanup);
          }
        }
        registerDisposer(disposers, () => {
          runDisposers(compDisposers);
          for (const cFn of frame.cleanupCallbacks) {
            try {
              cFn();
            } catch {
              // ignore
            }
          }
        });
        return;
      }

      // Intrinsic HTML element hydration
      const expectedTag = String(vNode.type).toLowerCase();
      const cur = ssrNodes[cursor];
      if (cur && cur.nodeType === 1 && (cur as DomElementLike).tagName.toLowerCase() === expectedTag) {
        const el = cur as DomElementLike;
        stats.nodesAdopted += 1;
        cursor += 1;
        bindElementProps(el, vNode.props as Record<string, unknown>, disposers, errSink, true);
        if (vNode.props.children !== undefined && vNode.props.trustedHtml === undefined && vNode.props.sanitizedHtml === undefined) {
          const childSnapshot = Array.from(el.childNodes ?? []) as Array<DomElementLike | DomTextLike>;
          hydrateIntoParentBeforeAnchor(
            el,
            childSnapshot,
            null,
            vNode.props.children,
            disposers,
            errSink,
            `${vPath}>${expectedTag}`
          );
        }
        resultNodes.push(el);
        return;
      }

      // Mismatch recovery: create fresh node before next SSR sibling and replace mismatched node if present
      reportMismatch({
        path: `${vPath}>${expectedTag}`,
        reason: cur ? 'tag-mismatch' : 'missing-node',
        expected: expectedTag,
        actual: cur
          ? cur.nodeType === 1
            ? (cur as DomElementLike).tagName.toLowerCase()
            : `#node(${cur.nodeType})`
          : 'eof',
      });

      if (cur) {
        removeDomNodes([cur], parent);
        cursor += 1;
      }
      const created = renderIntoArray(parent, nextBeforeRef(), vNode, disposers, errSink);
      resultNodes.push(...created);
    }

    walk(node, path);
    return { consumed: cursor, adoptedAndCreated: resultNodes };
  }

  return {
    stats,
    runDisposers,
    appendChildView,
    hydrateIntoParentBeforeAnchor,
  };
}

export function mountView(
  container: DomElementLike,
  root: ViewChild,
  options: MountViewOptions = {}
): MountedViewHandle {
  const doc = options.document ?? getDefaultDomAdapter();
  const rootDisposers: Array<() => void> = [];
  const engine = createCoreDomEngine(doc, { idPrefix: options.idPrefix });

  if (options.clearContainer !== false) {
    container.textContent = '';
  }

  idScopeStack.push({ prefix: options.idPrefix ?? '', counter: 0 });
  try {
    engine.appendChildView(container, root, rootDisposers, null);
  } finally {
    idScopeStack.pop();
  }

  return {
    unmount() {
      engine.runDisposers(rootDisposers);
      container.textContent = '';
    },
    getStats() {
      return { ...engine.stats };
    },
  };
}

export function hydrateView(
  container: DomElementLike,
  root: ViewChild,
  options: HydrateViewOptions = {}
): MountedViewHandle {
  const doc = options.document ?? getDefaultDomAdapter();
  const rootDisposers: Array<() => void> = [];
  const engine = createCoreDomEngine(doc, {
    idPrefix: options.idPrefix,
    onMismatch: options.onMismatch,
    onMismatchStrategy: options.onMismatchStrategy,
  });

  const ssrChildren = Array.from(container.childNodes ?? []) as Array<DomElementLike | DomTextLike>;
  idScopeStack.push({ prefix: options.idPrefix ?? '', counter: 0 });
  try {
    engine.hydrateIntoParentBeforeAnchor(container, ssrChildren, null, root, rootDisposers, null, 'root');
  } finally {
    idScopeStack.pop();
  }

  return {
    unmount() {
      engine.runDisposers(rootDisposers);
      container.textContent = '';
    },
    getStats() {
      return { ...engine.stats };
    },
  };
}

export function hydrateIslands(
  rootElement: DomElementLike,
  registry: Record<string, ComponentType<any>>,
  options: HydrateIslandsOptions = {}
): MountedViewHandle[] {
  const handles: MountedViewHandle[] = [];
  if (!rootElement.querySelectorAll) return handles;
  const mode = options.mode ?? 'auto';
  const targets = rootElement.querySelectorAll('[data-vwf-island]');
  for (let i = 0; i < targets.length; i++) {
    const el = targets[i];
    const name = el.getAttribute?.('data-vwf-island');
    if (!name || UNSAFE_PROP_KEYS.has(name)) continue;
    const comp = registry[name];
    if (!comp) continue;
    let parsedProps: Record<string, unknown> = {};
    const rawProps = el.getAttribute?.('data-vwf-props');
    if (rawProps) {
      try {
        const rawParsed = JSON.parse(rawProps) as Record<string, unknown>;
        parsedProps = mergeSafeProps(null, rawParsed);
      } catch {
        parsedProps = {};
      }
    }
    const hasExistingDom = (el.childNodes?.length ?? 0) > 0;
    const shouldHydrate =
      mode === 'hydrate' || (mode === 'auto' && hasExistingDom);

    if (shouldHydrate) {
      handles.push(
        hydrateView(el, h(comp, parsedProps), {
          document: options.document,
          onMismatch: options.onMismatch,
          onMismatchStrategy: options.onMismatchStrategy,
        })
      );
    } else {
      handles.push(
        mountView(el, h(comp, parsedProps), {
          document: options.document,
          clearContainer: true,
        })
      );
    }
  }
  return handles;
}
