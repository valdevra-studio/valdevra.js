import { effect, signal, type Signal } from './signals.ts';
import { sanitizeHtmlSubset } from './security.ts';
import type { Schema } from './validator.ts';

// ---------------------------------------------------------------------------
// Valdevra.js Native Component System & Independent Rendering Engine
// Zero React, zero node:* built-ins — runs natively in Browser DOM, Edge, Node
// ---------------------------------------------------------------------------

export const VWF_ELEMENT = Symbol.for('valdevra.element');
export const VWF_FRAGMENT = Symbol.for('valdevra.fragment');
export const VWF_COMPONENT = Symbol.for('valdevra.component');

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
};

export type ValdevraElementProps<TProps> = (string extends keyof TProps
  ? TProps & {
      key?: string | number | null;
      slots?: Record<string, ViewChild>;
      ref?: ComponentRef<any>;
      trustedHtml?: string;
      sanitizedHtml?: string;
      children?: ViewChild;
    }
  : TProps & {
      key?: string | number | null;
      slots?: Record<string, ViewChild>;
      ref?: ComponentRef<any>;
      trustedHtml?: string;
      sanitizedHtml?: string;
    } & ('children' extends keyof TProps ? unknown : { children?: ViewChild }));

export interface ValdevraElement<TProps = Record<string, any>> {
  $$typeof: typeof VWF_ELEMENT;
  type: string | typeof VWF_FRAGMENT | ComponentType<TProps>;
  key?: string | number | null;
  props: ValdevraElementProps<TProps>;
}

export interface DefineComponentOptions<TProps extends Record<string, any>> {
  name?: string;
  defaultProps?: Partial<TProps>;
  propsSchema?: Schema<TProps>;
  island?: boolean;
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

export function h<TProps extends Record<string, any> = Record<string, any>>(
  type: string | typeof VWF_FRAGMENT | ComponentType<TProps>,
  props?: ValdevraElementProps<TProps> | null,
  ...children: ViewChild[]
): ValdevraElement<TProps> {
  const rawProps = (props ?? {}) as Record<string, unknown>;
  const { key = null, ...rest } = rawProps;
  const mergedProps: Record<string, unknown> = { ...rest };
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
    const merged: Record<string, unknown> = {
      ...(options.defaultProps ?? {}),
      ...(incomingProps ?? {}),
    };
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
      return renderFn({
        ...(merged as TProps),
        ...parsed.data,
      });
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

// ---------------------------------------------------------------------------
// Component Context & Lifecycle Stack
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
}

const contextStack: Array<Map<symbol, unknown>> = [];
const componentFrameStack: ActiveComponentFrame[] = [];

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

// ---------------------------------------------------------------------------
// Structural Control Flow, Lazy Components, Suspense & ErrorBoundary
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
  return () => {
    const list = typeof props.each === 'function' ? props.each() : props.each;
    if (!list || list.length === 0) {
      return props.fallback ?? null;
    }
    return list.map((item, idx) => {
      const child = props.children(item, idx);
      if (props.keyFn && isValdevraElement(child) && child.key === null) {
        return {
          ...child,
          key: props.keyFn(item, idx),
        };
      }
      return child;
    });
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
// HTML Escaping & Independent Server-Side / Streaming Renderer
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
    .filter(([, val]) => val !== null && val !== undefined && val !== '')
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

interface PendingSuspenseBoundary {
  id: number;
  promise: Promise<unknown>;
  renderResolved: () => string;
}

function isThenable(val: unknown): val is Promise<unknown> {
  return typeof val === 'object' && val !== null && typeof (val as { then?: unknown }).then === 'function';
}

export function renderViewToString(
  root: ViewChild,
  options: { maxDepth?: number } = {}
): SsrViewRenderResult {
  const start = performance.now();
  const islands: SerializedIslandMeta[] = [];
  let errorCount = 0;
  let islandSeq = 0;
  const maxDepth = options.maxDepth ?? 64;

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
      return renderNode((node as ViewAccessor)(), depth + 1);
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

    // ErrorBoundary handling
    if (node.type === ErrorBoundary) {
      const ebProps = node.props as unknown as ErrorBoundaryProps;
      try {
        return renderNode(ebProps.children ?? null, depth + 1);
      } catch (err) {
        if (isThenable(err)) throw err;
        errorCount += 1;
        const errObj = err instanceof Error ? err : new Error(String(err));
        ebProps.onError?.(errObj);
        const fb =
          typeof ebProps.fallback === 'function'
            ? ebProps.fallback(errObj, () => {})
            : ebProps.fallback;
        return renderNode(fb, depth + 1);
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
      const frame: ActiveComponentFrame = { mountCallbacks: [], cleanupCallbacks: [] };
      contextStack.push(scopeMap);
      componentFrameStack.push(frame);
      try {
        const rendered = compFn(node.props);
        const innerHtml = renderNode(rendered, depth + 1);
        if (compFn.island) {
          islandSeq += 1;
          const islandId = `vwf_island_${islandSeq}`;
          const islandName = compFn.displayName || compFn.name || 'Island';
          const rawIslandProps = {
            ...(compFn.defaultProps ?? {}),
            ...node.props,
          };
          const serializableProps: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(rawIslandProps)) {
            if (k === 'children' || k === 'slots' || k === 'ref' || typeof v === 'function') continue;
            serializableProps[k] = v;
          }
          islands.push({ id: islandId, name: islandName, props: serializableProps });
          const encodedProps = escapeHtmlAttr(JSON.stringify(serializableProps));
          return `<div data-vwf-island="${escapeHtmlAttr(islandName)}" data-vwf-island-id="${islandId}" data-vwf-props="${encodedProps}">${innerHtml}</div>`;
        }
        return innerHtml;
      } finally {
        componentFrameStack.pop();
        contextStack.pop();
      }
    }

    // Intrinsic HTML tag
    const tag = String(node.type).replace(/[^a-zA-Z0-9:-]/g, '');
    if (!tag) return '';

    const attrs: string[] = [];
    let trustedHtml: string | null = null;

    for (const [rawKey, rawVal] of Object.entries(node.props)) {
      if (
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
      const resolved = typeof rawVal === 'function' ? (rawVal as () => unknown)() : rawVal;
      if (resolved === false || resolved === null || resolved === undefined) continue;
      if (resolved === true) {
        attrs.push(attrName);
      } else if (attrName === 'style' && typeof resolved === 'object') {
        const css = styleObjectToString(resolved as Record<string, string | number>);
        if (css) attrs.push(`style="${escapeHtmlAttr(css)}"`);
      } else {
        attrs.push(`${attrName}="${escapeHtmlAttr(String(resolved))}"`);
      }
    }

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
  try {
    const html = renderNode(root, 0);
    return {
      html,
      islands,
      durationMs: Number((performance.now() - start).toFixed(2)),
      errorCount,
    };
  } finally {
    contextStack.pop();
  }
}

export function renderViewToStream(
  root: ViewChild,
  options: { maxDepth?: number } = {}
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const maxDepth = options.maxDepth ?? 64;
  let suspenseSeq = 0;
  const pending: PendingSuspenseBoundary[] = [];

  function renderStreamingNode(node: ViewChild, depth: number): string {
    if (depth > maxDepth) {
      throw new ValdevraViewError(`Maximum view render depth (${maxDepth}) exceeded`, 'MAX_RENDER_DEPTH');
    }
    if (node === null || node === undefined || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return escapeHtmlText(String(node));
    if (typeof node === 'function') return renderStreamingNode((node as ViewAccessor)(), depth + 1);
    if (Array.isArray(node)) return node.map((c) => renderStreamingNode(c, depth + 1)).join('');
    if (!isValdevraElement(node)) return escapeHtmlText(String(node));
    if (node.type === VWF_FRAGMENT || node.type === Fragment) {
      return renderStreamingNode(node.props.children ?? null, depth + 1);
    }

    if (node.type === ErrorBoundary) {
      const ebProps = node.props as unknown as ErrorBoundaryProps;
      try {
        return renderStreamingNode(ebProps.children ?? null, depth + 1);
      } catch (err) {
        if (isThenable(err)) throw err;
        const errObj = err instanceof Error ? err : new Error(String(err));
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
                return `<div data-vwf-stream-error="true">${escapeHtmlText(
                  innerErr instanceof Error ? innerErr.message : 'Async boundary failed'
                )}</div>`;
              }
            },
          });
          return `<div id="vwf-b-${sid}">${fallbackHtml}</div>`;
        }
        throw err;
      }
    }

    if (typeof node.type === 'function') {
      const scopeMap = new Map<symbol, unknown>();
      contextStack.push(scopeMap);
      try {
        return renderStreamingNode(node.type(node.props), depth + 1);
      } finally {
        contextStack.pop();
      }
    }

    const tag = String(node.type).replace(/[^a-zA-Z0-9:-]/g, '');
    if (!tag) return '';
    const attrs: string[] = [];
    let trustedHtml: string | null = null;
    for (const [k, rawVal] of Object.entries(node.props)) {
      if (k === 'children' || k === 'slots' || k === 'ref' || k === 'key' || rawVal == null) continue;
      if (k === 'trustedHtml' && typeof rawVal === 'string') {
        trustedHtml = rawVal;
        continue;
      }
      if (k === 'sanitizedHtml' && typeof rawVal === 'string') {
        trustedHtml = sanitizeHtmlSubset(rawVal);
        continue;
      }
      if (k.startsWith('on') && typeof rawVal === 'function') continue;
      const attrName = k === 'className' ? 'class' : k === 'htmlFor' ? 'for' : k;
      const resolved = typeof rawVal === 'function' ? (rawVal as () => unknown)() : rawVal;
      if (resolved === false || resolved == null) continue;
      if (resolved === true) attrs.push(attrName);
      else if (attrName === 'style' && typeof resolved === 'object') {
        const css = styleObjectToString(resolved as Record<string, string | number>);
        if (css) attrs.push(`style="${escapeHtmlAttr(css)}"`);
      } else {
        attrs.push(`${attrName}="${escapeHtmlAttr(String(resolved))}"`);
      }
    }
    const open = attrs.length > 0 ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`;
    if (VOID_HTML_TAGS.has(tag.toLowerCase())) return open;
    const innerHtml =
      trustedHtml !== null ? trustedHtml : renderStreamingNode(node.props.children ?? null, depth + 1);
    return `${open}${innerHtml}</${tag}>`;
  }

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const rootScope = new Map<symbol, unknown>();
      contextStack.push(rootScope);
      try {
        const initialHtml = renderStreamingNode(root, 0);
        controller.enqueue(encoder.encode(initialHtml));
      } finally {
        contextStack.pop();
      }

      while (pending.length > 0) {
        const nextBatch = pending.splice(0, pending.length);
        await Promise.all(
          nextBatch.map(async (boundary) => {
            await boundary.promise.catch(() => {});
            const resolvedHtml = boundary.renderResolved();
            const chunk = `<template id="vwf-t-${boundary.id}">${resolvedHtml}</template><script>(function(){var b=document.getElementById("vwf-b-${boundary.id}"),t=document.getElementById("vwf-t-${boundary.id}");if(b&&t){b.replaceWith(t.content);t.remove();}})();</script>`;
            controller.enqueue(encoder.encode(chunk));
          })
        );
      }

      controller.close();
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
}): string {
  const rendered = renderViewToString(options.body);
  const safeTitle = escapeHtmlText(options.title);
  const safeDesc = escapeHtmlAttr(options.description ?? 'Rendered natively by Valdevra.js View Engine');
  const lang = escapeHtmlAttr(options.lang ?? 'en');
  const safeState = JSON.stringify(options.state ?? null).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    ${options.styles ? `<style>${options.styles}</style>` : ''}
  </head>
  <body>
    <div id="valdevra-root" data-vwf-ssr="native">${rendered.html}</div>
    <script id="__VALDEVRA_STATE__" type="application/json">${safeState}</script>
  </body>
</html>`;
}

// ---------------------------------------------------------------------------
// Independent Browser DOM Engine (Fine-Grained Signal Mounting & Hydration)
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
  reactiveUpdates: number;
  activeDisposers: number;
}

export interface MountedViewHandle {
  unmount(): void;
  getStats(): MountStats;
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

export function mountView(
  container: DomElementLike,
  root: ViewChild,
  options: { document?: DomDocumentAdapter; clearContainer?: boolean } = {}
): MountedViewHandle {
  const doc = options.document ?? getDefaultDomAdapter();
  const rootDisposers: Array<() => void> = [];
  const stats: MountStats = {
    nodesCreated: 0,
    reactiveUpdates: 0,
    activeDisposers: 0,
  };

  if (options.clearContainer !== false) {
    container.textContent = '';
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

  function removeDomNodes(nodes: Array<DomElementLike | DomTextLike>, parent: DomElementLike) {
    for (const n of nodes) {
      if (n.parentNode === parent) {
        parent.removeChild(n);
      } else if (typeof n.remove === 'function') {
        n.remove();
      }
    }
  }

  function appendChildView(
    parent: DomElementLike,
    child: ViewChild,
    disposers: Array<() => void>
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
      const anchor = doc.createComment
        ? doc.createComment('vwf-dyn')
        : doc.createTextNode('');
      stats.nodesCreated += 1;
      parent.appendChild(anchor);
      let currentNodes: Array<DomElementLike | DomTextLike> = [];
      let innerDisposers: Array<() => void> = [];
      let textNodeSlot: DomTextLike | null = null;
      let isFirstRun = true;

      const stop = effect(() => {
        const nextVal = (child as ViewAccessor)();
        if (!isFirstRun) {
          stats.reactiveUpdates += 1;
        }
        isFirstRun = false;

        // Fast surgical O(1) path for primitive/text signal updates
        if (
          textNodeSlot !== null &&
          (typeof nextVal === 'string' || typeof nextVal === 'number' || nextVal === null || nextVal === undefined || typeof nextVal === 'boolean')
        ) {
          textNodeSlot.data =
            nextVal === null || nextVal === undefined || typeof nextVal === 'boolean'
              ? ''
              : String(nextVal);
          return;
        }

        // Clear previous dynamic subtree
        runDisposers(innerDisposers);
        innerDisposers = [];
        removeDomNodes(currentNodes, anchor.parentNode ?? parent);
        currentNodes = [];
        textNodeSlot = null;

        const targetParent = anchor.parentNode ?? parent;
        if (
          typeof nextVal === 'string' ||
          typeof nextVal === 'number'
        ) {
          const txt = doc.createTextNode(String(nextVal));
          stats.nodesCreated += 1;
          if (targetParent.insertBefore) {
            targetParent.insertBefore(txt, anchor);
          } else {
            targetParent.appendChild(txt);
          }
          textNodeSlot = txt;
          currentNodes = [txt];
          return;
        }

        // Insert subtree nodes before anchor via temp staging or insertBefore
        const created = renderIntoArray(targetParent, anchor, nextVal, innerDisposers);
        currentNodes = created;
      });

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
        out.push(...appendChildView(parent, item, disposers));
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
      return appendChildView(parent, child.props.children ?? null, disposers);
    }

    // ErrorBoundary in browser DOM (lets pending promises bubble to Suspense)
    if (child.type === ErrorBoundary) {
      const ebProps = child.props as unknown as ErrorBoundaryProps;
      try {
        return appendChildView(parent, ebProps.children ?? null, disposers);
      } catch (err) {
        if (isThenable(err)) throw err;
        const errObj = err instanceof Error ? err : new Error(String(err));
        ebProps.onError?.(errObj);
        const fb =
          typeof ebProps.fallback === 'function'
            ? ebProps.fallback(errObj, () => {})
            : ebProps.fallback;
        return appendChildView(parent, fb, disposers);
      }
    }

    // Suspense boundary in browser DOM
    if (child.type === Suspense) {
      const spProps = child.props as unknown as SuspenseProps;
      const anchor = doc.createComment ? doc.createComment('vwf-suspense') : doc.createTextNode('');
      stats.nodesCreated += 1;
      parent.appendChild(anchor);
      const retrySignal = signal(0);
      let currentNodes: Array<DomElementLike | DomTextLike> = [];
      let innerDisposers: Array<() => void> = [];
      let isFirstRun = true;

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
          currentNodes = renderIntoArray(targetParent, anchor, spProps.children ?? null, innerDisposers);
        } catch (err) {
          if (isThenable(err)) {
            runDisposers(innerDisposers);
            innerDisposers = [];
            removeDomNodes(currentNodes, targetParent);
            currentNodes = renderIntoArray(targetParent, anchor, spProps.fallback, innerDisposers);
            void err.then(
              () => retrySignal.set((n) => n + 1),
              () => retrySignal.set((n) => n + 1)
            );
            return;
          }
          throw err;
        }
      });

      registerDisposer(disposers, () => {
        stop();
        runDisposers(innerDisposers);
        removeDomNodes(currentNodes, anchor.parentNode ?? parent);
        if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
      });
      return [anchor, ...currentNodes];
    }

    // Component execution with isolated context & lifecycle hooks
    if (typeof child.type === 'function') {
      const scopeMap = new Map<symbol, unknown>();
      const frame: ActiveComponentFrame = { mountCallbacks: [], cleanupCallbacks: [] };
      const compDisposers: Array<() => void> = [];
      contextStack.push(scopeMap);
      componentFrameStack.push(frame);
      let rendered: ViewChild = null;
      try {
        rendered = child.type(child.props);
      } finally {
        componentFrameStack.pop();
      }
      let mountedNodes: Array<DomElementLike | DomTextLike> = [];
      try {
        mountedNodes = appendChildView(parent, rendered, compDisposers);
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
    const tag = String(child.type);
    const el = doc.createElement(tag);
    stats.nodesCreated += 1;

    if (child.props.ref) {
      child.props.ref.current = el;
      registerDisposer(disposers, () => {
        if (child.props.ref) child.props.ref.current = null;
      });
    }

    for (const [rawKey, rawVal] of Object.entries(child.props)) {
      if (
        rawKey === 'children' ||
        rawKey === 'slots' ||
        rawKey === 'ref' ||
        rawKey === 'key'
      ) {
        continue;
      }

      if (rawKey === 'trustedHtml' && typeof rawVal === 'string') {
        el.innerHTML = rawVal; // valdevra-lint-ignore VWF_LINT_RAW_HTML: explicit trustedHtml sink
        continue;
      }

      if (rawKey === 'sanitizedHtml' && typeof rawVal === 'string') {
        el.innerHTML = sanitizeHtmlSubset(rawVal); // valdevra-lint-ignore VWF_LINT_RAW_HTML: sanitized via sanitizeHtmlSubset()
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
      const applyAttr = (val: unknown) => {
        if (val === false || val === null || val === undefined) {
          el.removeAttribute(attrName);
        } else if (val === true) {
          el.setAttribute(attrName, '');
        } else if (attrName === 'style' && typeof val === 'object') {
          el.setAttribute('style', styleObjectToString(val as Record<string, string | number>));
        } else {
          el.setAttribute(attrName, String(val));
          if (attrName === 'value') {
            el.value = String(val);
          }
        }
      };

      if (typeof rawVal === 'function') {
        let firstAttr = true;
        const stopAttr = effect(() => {
          const next = (rawVal as () => unknown)();
          if (!firstAttr) stats.reactiveUpdates += 1;
          firstAttr = false;
          applyAttr(next);
        });
        registerDisposer(disposers, stopAttr);
      } else {
        applyAttr(rawVal);
      }
    }

    if (child.props.children !== undefined) {
      appendChildView(el, child.props.children, disposers);
    }

    parent.appendChild(el);
    return [el];
  }

  function renderIntoArray(
    targetParent: DomElementLike,
    beforeAnchor: DomElementLike | DomTextLike,
    val: ViewChild,
    disposers: Array<() => void>
  ): Array<DomElementLike | DomTextLike> {
    const tempParent: DomElementLike = {
      nodeType: 11,
      tagName: '#FRAGMENT',
      textContent: '',
      childNodes: [],
      setAttribute() {},
      removeAttribute() {},
      appendChild(node) {
        if (targetParent.insertBefore) {
          targetParent.insertBefore(node, beforeAnchor);
        } else {
          targetParent.appendChild(node);
        }
        return node;
      },
      removeChild(node) {
        targetParent.removeChild(node);
      },
      addEventListener() {},
      removeEventListener() {},
    };
    return appendChildView(tempParent, val, disposers);
  }

  appendChildView(container, root, rootDisposers);

  return {
    unmount() {
      runDisposers(rootDisposers);
      container.textContent = '';
    },
    getStats() {
      return { ...stats };
    },
  };
}

export function hydrateIslands(
  rootElement: DomElementLike,
  registry: Record<string, ComponentType<any>>,
  options: { document?: DomDocumentAdapter } = {}
): MountedViewHandle[] {
  const handles: MountedViewHandle[] = [];
  if (!rootElement.querySelectorAll) return handles;
  const targets = rootElement.querySelectorAll('[data-vwf-island]');
  for (let i = 0; i < targets.length; i++) {
    const el = targets[i];
    const name = el.getAttribute?.('data-vwf-island');
    if (!name) continue;
    const comp = registry[name];
    if (!comp) continue;
    let parsedProps: Record<string, unknown> = {};
    const rawProps = el.getAttribute?.('data-vwf-props');
    if (rawProps) {
      try {
        parsedProps = JSON.parse(rawProps) as Record<string, unknown>;
      } catch {
        parsedProps = {};
      }
    }
    handles.push(
      mountView(el, h(comp, parsedProps), {
        document: options.document,
        clearContainer: true,
      })
    );
  }
  return handles;
}
