import { batch, signal, type Signal } from './signals.ts';
import {
  ErrorBoundary,
  For,
  Fragment,
  h,
  hydrateIslands,
  hydrateView,
  isValdevraElement,
  mountView,
  Portal,
  renderValdevraPage,
  renderViewToStream,
  renderViewToString,
  Suspense,
  createRenderScheduler,
  ValdevraViewError,
  VWF_FOR,
  VWF_FRAGMENT,
  VWF_PORTAL,
  type ComponentType,
  type DomDocumentAdapter,
  type DomElementLike,
  type HydrateIslandsOptions,
  type HydrateViewOptions,
  type HydrationMismatchInfo,
  type MountedViewHandle,
  type MountViewOptions,
  type RenderHostAdapter,
  type RenderPriority,
  type RenderScheduler,
  type RenderSchedulerStats,
  type RenderViewOptions,
  type SsrViewRenderResult,
  type StreamViewOptions,
  type ViewChild,
} from './view.ts';

// ---------------------------------------------------------------------------
// Progressive View Transitions (R11.3)
// ---------------------------------------------------------------------------

export interface ViewTransitionHandle<T = void> {
  supported: boolean;
  finished: Promise<T>;
  skipTransition(): void;
}

export interface ViewTransitionOptions {
  /** Override document for testing or custom hosts. */
  document?: {
    startViewTransition?: (cb: () => void | Promise<void>) => {
      finished?: Promise<void>;
      skipTransition?: () => void;
    };
  };
  /** When aborted before start, the update is skipped cleanly. */
  signal?: AbortSignal;
  /** Disable transition animation and invoke update synchronously. */
  disabled?: boolean;
  /** Invoked when the browser transition rejects or fails. */
  onError?: (err: unknown) => void;
}

/**
 * Progressive enhancement wrapper around `document.startViewTransition()`.
 * Safely falls back to synchronous execution on browsers/SSR hosts without
 * View Transitions API support.
 */
export function runViewTransition<T = void>(
  update: () => T | Promise<T>,
  options: ViewTransitionOptions = {}
): ViewTransitionHandle<T | undefined> {
  if (options.signal?.aborted) {
    return {
      supported: false,
      finished: Promise.resolve(undefined),
      skipTransition() {},
    };
  }

  const doc =
    options.document ??
    (typeof globalThis !== 'undefined'
      ? (globalThis as { document?: ViewTransitionOptions['document'] }).document
      : undefined);

  const startFn = !options.disabled ? doc?.startViewTransition : undefined;
  if (typeof startFn !== 'function') {
    try {
      const res = update();
      return {
        supported: false,
        finished: Promise.resolve(res).catch((err) => {
          options.onError?.(err);
          throw err;
        }),
        skipTransition() {},
      };
    } catch (err) {
      options.onError?.(err);
      return {
        supported: false,
        finished: Promise.reject(err),
        skipTransition() {},
      };
    }
  }

  let value: T | undefined;
  let updateError: unknown = null;
  let hasUpdateError = false;
  let errorReported = false;
  let transitionObj: { finished?: Promise<void>; skipTransition?: () => void } | undefined;

  const reportError = (err: unknown) => {
    if (errorReported) return;
    errorReported = true;
    options.onError?.(err);
  };

  try {
    transitionObj = startFn.call(doc, async () => {
      try {
        value = await update();
      } catch (err) {
        updateError = err;
        hasUpdateError = true;
        reportError(err);
        throw err;
      }
    });
  } catch (err) {
    reportError(err);
    return {
      supported: true,
      finished: Promise.reject(err),
      skipTransition() {},
    };
  }

  const skipTransition = () => {
    try {
      transitionObj?.skipTransition?.();
    } catch {
      // Ignore transition already finished/skipped
    }
  };

  let abortListener: (() => void) | undefined;
  if (options.signal) {
    abortListener = () => skipTransition();
    options.signal.addEventListener('abort', abortListener, { once: true });
    if (options.signal.aborted) {
      skipTransition();
    }
  }

  const rawFinished = transitionObj?.finished ?? Promise.resolve();
  const finished = rawFinished
    .then(() => {
      if (hasUpdateError) throw updateError;
      return value;
    })
    .catch((err) => {
      reportError(err);
      throw err;
    })
    .finally(() => {
      if (options.signal && abortListener) {
        options.signal.removeEventListener('abort', abortListener);
      }
    });

  return { supported: true, finished, skipTransition };
}

// ---------------------------------------------------------------------------
// Custom Element / Web Component Interoperability (R11.2)
// ---------------------------------------------------------------------------

export interface CustomElementOptions<TProps extends Record<string, any>> {
  /** Attribute names observed and synchronized as reactive signals on props. */
  observedAttributes?: Array<Extract<keyof TProps, string> | string>;
  /** Mount into Shadow DOM (`open`/`closed`) or light DOM (`false`). Default: `'open'`. */
  shadow?: 'open' | 'closed' | false;
  /** Optional inline CSS injected into shadow root (escaped against `</style` breakouts). */
  styles?: string;
  /** Optional custom attribute-to-prop value transformer. */
  parseAttribute?: (name: string, value: string | null) => unknown;
  /** Custom registry override (useful for unit tests). */
  registry?: {
    get(name: string): unknown;
    define(name: string, ctor: CustomElementConstructor): void;
  };
  /** Base class override (useful for unit tests). */
  baseClass?: new (...args: any[]) => HTMLElement;
  /** Document adapter override for mounting. */
  document?: DomDocumentAdapter;
  /** Optional low-level host adapter override for mounting and shadow container creation. */
  host?: RenderHostAdapter;
  /** Skip registration if tag name is already defined. Default: `true`. */
  skipIfDefined?: boolean;
}

export interface CustomElementRegistration {
  tagName: string;
  registered: boolean;
  alreadyDefined: boolean;
  elementClass: CustomElementConstructor | null;
}

const CUSTOM_ELEMENT_TAG_RE = /^[a-z][a-z0-9._-]*-[a-z0-9._-]*$/;
const UNSAFE_ATTR_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isValidCustomElementTag(tagName: string): boolean {
  return CUSTOM_ELEMENT_TAG_RE.test(tagName);
}

/**
 * Wraps a native Valdevra component as a standards-compliant Web Component.
 * Observed attributes are exposed as reactive Valdevra `Signal` props AND
 * readable values via `props.attrs` so updates remain fine-grained O(1).
 */
export function defineCustomElement<
  TProps extends Record<string, any> = Record<string, any>,
>(
  tagName: string,
  component: ComponentType<TProps>,
  options: CustomElementOptions<TProps> = {}
): CustomElementRegistration {
  if (!isValidCustomElementTag(tagName)) {
    throw new Error(
      `Invalid custom element tag "${tagName}". Tag names must be lowercase and contain a hyphen.`
    );
  }

  const g = globalThis as {
    customElements?: CustomElementOptions<TProps>['registry'];
    HTMLElement?: new (...args: any[]) => HTMLElement;
    document?: DomDocumentAdapter;
  };
  const registry = options.registry ?? g.customElements;
  const BaseClass = options.baseClass ?? g.HTMLElement;
  const observed = [...new Set(options.observedAttributes ?? [])].filter(
    (name) => typeof name === 'string' && name.length > 0 && !UNSAFE_ATTR_KEYS.has(name)
  );
  const shadowMode: 'open' | 'closed' | false =
    options.shadow === 'closed' || options.shadow === false ? options.shadow : 'open';
  const safeStyles = options.styles ? options.styles.replace(/<\/style/gi, '<\\/style') : '';

  if (!registry || !BaseClass) {
    return { tagName, registered: false, alreadyDefined: false, elementClass: null };
  }

  const existing = registry.get(tagName);
  if (existing && options.skipIfDefined !== false) {
    return {
      tagName,
      registered: false,
      alreadyDefined: true,
      elementClass: existing as CustomElementConstructor,
    };
  }

  class ValdevraCustomElement extends BaseClass {
    static get observedAttributes(): string[] {
      return observed;
    }

    #mountHandle: MountedViewHandle | null = null;
    #attrSignals = new Map<string, Signal<unknown>>();
    #mountTarget: DomElementLike | null = null;

    #getOrCreateSignal(name: string, hasExplicit = false, explicitRaw: string | null = null): Signal<unknown> {
      let sig = this.#attrSignals.get(name);
      if (!sig) {
        const raw = hasExplicit
          ? explicitRaw
          : typeof this.getAttribute === 'function'
            ? this.getAttribute(name)
            : null;
        const initial = options.parseAttribute ? options.parseAttribute(name, raw) : raw;
        sig = signal<unknown>(initial);
        this.#attrSignals.set(name, sig);
      } else if (hasExplicit) {
        const next = options.parseAttribute ? options.parseAttribute(name, explicitRaw) : explicitRaw;
        sig.set(next);
      }
      return sig;
    }

    #ensureMountTarget(): DomElementLike {
      if (this.#mountTarget) return this.#mountTarget;
      const host = options.host;
      const doc = options.document ?? g.document;
      if (shadowMode !== false && (host || doc) && typeof this.attachShadow === 'function') {
        const shadow = this.shadowRoot ?? this.attachShadow({ mode: shadowMode });
        const hostDiv = host ? host.createElement('div') : doc!.createElement('div');
        if (safeStyles) {
          const styleEl = host ? host.createElement('style') : doc!.createElement('style');
          if (host) {
            host.insertNode(styleEl, host.createTextNode(safeStyles), null);
          } else {
            styleEl.textContent = safeStyles;
          }
          shadow.appendChild(styleEl as unknown as Node);
        }
        shadow.appendChild(hostDiv as unknown as Node);
        this.#mountTarget = hostDiv;
        return hostDiv;
      }
      this.#mountTarget = this as unknown as DomElementLike;
      return this.#mountTarget;
    }

    connectedCallback(): void {
      if (this.#mountHandle) return;
      const host = options.host;
      const doc = options.document ?? g.document;
      if (!host && !doc) return;
      const signals: Record<string, Signal<unknown>> = {};
      for (const attr of observed) {
        signals[attr] = this.#getOrCreateSignal(attr);
      }
      const hostEl = this;
      const target = this.#ensureMountTarget();
      const reactiveView: ViewChild = () => {
        const props: Record<string, unknown> = { $signals: signals, $host: hostEl };
        for (const attr of observed) {
          props[attr] = signals[attr].get();
        }
        return h(component as ComponentType<any>, props);
      };
      this.#mountHandle = mountView(target, reactiveView, {
        document: doc,
        host,
        clearContainer: shadowMode !== false,
      });
    }

    attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null): void {
      if (!name || UNSAFE_ATTR_KEYS.has(name)) return;
      this.#getOrCreateSignal(name, true, newValue);
    }

    disconnectedCallback(): void {
      if (this.#mountHandle) {
        this.#mountHandle.unmount();
        this.#mountHandle = null;
      }
    }

    getValdevraStats() {
      return this.#mountHandle ? this.#mountHandle.getStats() : null;
    }
  }

  registry.define(tagName, ValdevraCustomElement as unknown as CustomElementConstructor);
  return {
    tagName,
    registered: true,
    alreadyDefined: false,
    elementClass: ValdevraCustomElement as unknown as CustomElementConstructor,
  };
}

// ---------------------------------------------------------------------------
// Headless Render Diagnostics Session (R12.3)
// ---------------------------------------------------------------------------

export type RenderDiagnosticKind = 'mount' | 'hydrate' | 'update' | 'mismatch' | 'error' | 'unmount';

export interface RenderDiagnosticEvent {
  kind: RenderDiagnosticKind;
  component: string;
  durationMs: number;
  timestamp: number;
  detail?: string;
}

export interface RenderDiagnosticsSummary {
  totalEvents: number;
  mounts: number;
  hydrations: number;
  updates: number;
  mismatches: number;
  errors: number;
  unmounts: number;
  avgDurationMs: number;
  maxDurationMs: number;
  recent: RenderDiagnosticEvent[];
}

export interface RenderDiagnosticsSession {
  record(event: Omit<RenderDiagnosticEvent, 'timestamp'> & { timestamp?: number }): void;
  getSummary(): RenderDiagnosticsSummary;
  reset(): void;
}

/**
 * Bounded, framework-native diagnostics collector for DevTools adapters,
 * performance tests, and observability exporters.
 */
export function createRenderDiagnosticsSession(
  options: { maxEvents?: number } = {}
): RenderDiagnosticsSession {
  const maxEvents =
    typeof options.maxEvents === 'number' && Number.isFinite(options.maxEvents)
      ? Math.max(1, Math.min(10_000, Math.floor(options.maxEvents)))
      : 200;

  let events: RenderDiagnosticEvent[] = [];
  let totalEvents = 0;
  let mounts = 0;
  let hydrations = 0;
  let updates = 0;
  let mismatches = 0;
  let errors = 0;
  let unmounts = 0;
  let durationSum = 0;
  let maxDurationMs = 0;

  return {
    record(event) {
      const durationMs =
        Number.isFinite(event.durationMs) && event.durationMs >= 0 ? event.durationMs : 0;
      let detail: string | undefined;
      if (event.detail !== undefined) {
        try {
          detail = String(event.detail);
        } catch {
          detail = '[unserializable]';
        }
      }
      const entry: RenderDiagnosticEvent = {
        kind: event.kind,
        component: event.component || 'Anonymous',
        durationMs,
        timestamp: typeof event.timestamp === 'number' && Number.isFinite(event.timestamp)
          ? event.timestamp
          : Date.now(),
        ...(detail !== undefined ? { detail } : {}),
      };
      totalEvents += 1;
      durationSum += durationMs;
      if (durationMs > maxDurationMs) maxDurationMs = durationMs;
      if (entry.kind === 'mount') mounts += 1;
      else if (entry.kind === 'hydrate') hydrations += 1;
      else if (entry.kind === 'update') updates += 1;
      else if (entry.kind === 'mismatch') mismatches += 1;
      else if (entry.kind === 'error') errors += 1;
      else if (entry.kind === 'unmount') unmounts += 1;

      events.push(entry);
      if (events.length > maxEvents) {
        events.splice(0, events.length - maxEvents);
      }
    },
    getSummary(): RenderDiagnosticsSummary {
      return {
        totalEvents,
        mounts,
        hydrations,
        updates,
        mismatches,
        errors,
        unmounts,
        avgDurationMs: totalEvents > 0 ? Number((durationSum / totalEvents).toFixed(3)) : 0,
        maxDurationMs: Number(maxDurationMs.toFixed(3)),
        recent: events.slice(),
      };
    },
    reset() {
      events = [];
      totalEvents = 0;
      mounts = 0;
      hydrations = 0;
      updates = 0;
      mismatches = 0;
      errors = 0;
      unmounts = 0;
      durationSum = 0;
      maxDurationMs = 0;
    },
  };
}

// ---------------------------------------------------------------------------
// Central Renderer Instance & Transaction Coordinator
// ---------------------------------------------------------------------------

export interface CreateRendererOptions {
  /** Optional platform-independent render host adapter (takes precedence over `document`). */
  host?: RenderHostAdapter;
  /** Optional DOM document adapter when running outside a browser global. */
  document?: DomDocumentAdapter;
  /** Optional external scheduler (not disposed when the renderer disposes). */
  scheduler?: RenderScheduler;
  /** Optional external diagnostics session. */
  diagnostics?: RenderDiagnosticsSession;
  /** Default SSR/hydration deterministic ID prefix. */
  idPrefix?: string;
  /** Default hydration mismatch callback. */
  onMismatch?: (info: HydrationMismatchInfo) => void;
  /** Default hydration mismatch strategy. */
  onMismatchStrategy?: 'recover' | 'throw';
}

export interface RendererStats {
  activeMounts: number;
  totalMounts: number;
  totalHydrations: number;
  totalUnmounts: number;
  totalTransactions: number;
  disposed: boolean;
  scheduler: RenderSchedulerStats;
  diagnostics: RenderDiagnosticsSummary;
}

export interface RenderPageOptions {
  title: string;
  description?: string;
  lang?: string;
  body: ViewChild;
  state?: unknown;
  styles?: string;
  nonce?: string;
  headTags?: string;
  resources?: RenderResourceHint[];
  hydrationMarkers?: boolean;
  maxDepth?: number;
  idPrefix?: string;
}

export interface ValdevraRenderer {
  mount(container: DomElementLike, root: ViewChild, options?: MountViewOptions): MountedViewHandle;
  hydrate(container: DomElementLike, root: ViewChild, options?: HydrateViewOptions): MountedViewHandle;
  hydrateIslands(
    rootElement: DomElementLike,
    registry: Record<string, ComponentType<any>>,
    options?: HydrateIslandsOptions
  ): MountedViewHandle[];
  renderToString(root: ViewChild, options?: RenderViewOptions): SsrViewRenderResult;
  renderToStream(root: ViewChild, options?: StreamViewOptions): ReadableStream<Uint8Array>;
  renderPage(options: RenderPageOptions): string;
  transaction<T>(fn: () => T): T;
  schedule(task: () => void, options?: { key?: string; priority?: RenderPriority }): () => void;
  getDiagnostics(): RenderDiagnosticsSummary;
  getStats(): RendererStats;
  dispose(): void;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Creates a scoped, disposable Valdevra rendering engine instance that unifies
 * host wiring, SSR/streaming, hydration, reactive batch transactions, priority
 * scheduling, and headless diagnostics.
 */
export function createRenderer(options: CreateRendererOptions = {}): ValdevraRenderer {
  const scheduler = options.scheduler ?? createRenderScheduler();
  const ownsScheduler = !options.scheduler;
  const diagnostics = options.diagnostics ?? createRenderDiagnosticsSession();
  const activeHandles = new Set<MountedViewHandle>();

  let disposed = false;
  let totalMounts = 0;
  let totalHydrations = 0;
  let totalUnmounts = 0;
  let totalTransactions = 0;

  const assertAlive = (op: string) => {
    if (disposed) {
      throw new ValdevraViewError(
        `Cannot call renderer.${op}() after renderer.dispose() has been called.`,
        'RENDERER_DISPOSED'
      );
    }
  };

  const trackHandle = (inner: MountedViewHandle, componentName: string): MountedViewHandle => {
    let unmounted = false;
    const wrapped: MountedViewHandle = {
      unmount() {
        if (unmounted) return;
        unmounted = true;
        activeHandles.delete(wrapped);
        totalUnmounts += 1;
        const start = nowMs();
        try {
          inner.unmount();
        } finally {
          diagnostics.record({
            kind: 'unmount',
            component: componentName,
            durationMs: Math.max(0, nowMs() - start),
          });
        }
      },
      getStats: () => inner.getStats(),
    };
    activeHandles.add(wrapped);
    return wrapped;
  };

  const resolveRootName = (root: ViewChild): string => {
    if (isValdevraElement(root)) {
      if (typeof root.type === 'string') return root.type;
      if (typeof root.type === 'function') return root.type.displayName || root.type.name || 'Component';
    }
    return 'Root';
  };

  const composeMismatch = (
    override?: (info: HydrationMismatchInfo) => void
  ): ((info: HydrationMismatchInfo) => void) => {
    return (info) => {
      diagnostics.record({
        kind: 'mismatch',
        component: info.path,
        durationMs: 0,
        detail: info.reason,
      });
      let firstErr: unknown;
      let hasErr = false;
      try {
        override?.(info);
      } catch (err) {
        firstErr = err;
        hasErr = true;
      }
      try {
        options.onMismatch?.(info);
      } catch (err) {
        if (!hasErr) {
          firstErr = err;
          hasErr = true;
        }
      }
      if (hasErr) throw firstErr;
    };
  };

  return {
    mount(container, root, mountOpts = {}) {
      assertAlive('mount');
      const componentName = resolveRootName(root);
      const start = nowMs();
      try {
        const handle = mountView(container, root, {
          ...mountOpts,
          host: mountOpts.host ?? options.host,
          document: mountOpts.document ?? options.document,
          idPrefix: mountOpts.idPrefix ?? options.idPrefix,
        });
        totalMounts += 1;
        diagnostics.record({
          kind: 'mount',
          component: componentName,
          durationMs: Math.max(0, nowMs() - start),
        });
        return trackHandle(handle, componentName);
      } catch (err) {
        diagnostics.record({
          kind: 'error',
          component: componentName,
          durationMs: Math.max(0, nowMs() - start),
          detail: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },

    hydrate(container, root, hydrateOpts = {}) {
      assertAlive('hydrate');
      const componentName = resolveRootName(root);
      const start = nowMs();
      try {
        const handle = hydrateView(container, root, {
          ...hydrateOpts,
          host: hydrateOpts.host ?? options.host,
          document: hydrateOpts.document ?? options.document,
          idPrefix: hydrateOpts.idPrefix ?? options.idPrefix,
          onMismatch: composeMismatch(hydrateOpts.onMismatch),
          onMismatchStrategy: hydrateOpts.onMismatchStrategy ?? options.onMismatchStrategy,
        });
        totalHydrations += 1;
        diagnostics.record({
          kind: 'hydrate',
          component: componentName,
          durationMs: Math.max(0, nowMs() - start),
        });
        return trackHandle(handle, componentName);
      } catch (err) {
        diagnostics.record({
          kind: 'error',
          component: componentName,
          durationMs: Math.max(0, nowMs() - start),
          detail: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },

    hydrateIslands(rootElement, registry, islandOpts = {}) {
      assertAlive('hydrateIslands');
      const start = nowMs();
      try {
        const rawHandles = hydrateIslands(rootElement, registry, {
          ...islandOpts,
          host: islandOpts.host ?? options.host,
          document: islandOpts.document ?? options.document,
          idPrefix: islandOpts.idPrefix ?? options.idPrefix,
          onMismatch: composeMismatch(islandOpts.onMismatch),
          onMismatchStrategy: islandOpts.onMismatchStrategy ?? options.onMismatchStrategy,
        });
        const tracked = rawHandles.map((handle, idx) => {
          totalHydrations += 1;
          return trackHandle(handle, `Island#${idx}`);
        });
        diagnostics.record({
          kind: 'hydrate',
          component: 'Islands',
          durationMs: Math.max(0, nowMs() - start),
          detail: `${tracked.length} island(s)`,
        });
        return tracked;
      } catch (err) {
        diagnostics.record({
          kind: 'error',
          component: 'Islands',
          durationMs: Math.max(0, nowMs() - start),
          detail: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },

    renderToString(root, renderOpts = {}) {
      assertAlive('renderToString');
      const componentName = `SSR:${resolveRootName(root)}`;
      const start = nowMs();
      try {
        const result = renderViewToString(root, {
          ...renderOpts,
          idPrefix: renderOpts.idPrefix ?? options.idPrefix,
        });
        diagnostics.record({
          kind: 'update',
          component: componentName,
          durationMs: result.durationMs,
          detail: `${result.islands.length} island(s)`,
        });
        return result;
      } catch (err) {
        diagnostics.record({
          kind: 'error',
          component: componentName,
          durationMs: Math.max(0, nowMs() - start),
          detail: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },

    renderToStream(root, streamOpts = {}) {
      assertAlive('renderToStream');
      const componentName = `Stream:${resolveRootName(root)}`;
      const start = nowMs();
      try {
        return renderViewToStream(root, {
          ...streamOpts,
          idPrefix: streamOpts.idPrefix ?? options.idPrefix,
          onError: (err) => {
            diagnostics.record({
              kind: 'error',
              component: componentName,
              durationMs: 0,
              detail: err.message,
            });
            streamOpts.onError?.(err);
          },
        });
      } catch (err) {
        diagnostics.record({
          kind: 'error',
          component: componentName,
          durationMs: Math.max(0, nowMs() - start),
          detail: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },

    renderPage(pageOpts) {
      assertAlive('renderPage');
      const start = nowMs();
      try {
        const hintTags = pageOpts.resources
          ? renderResourceHintTags(pageOpts.resources, { nonce: pageOpts.nonce })
          : '';
        const headTags = [hintTags, pageOpts.headTags ?? ''].filter(Boolean).join('\n    ');
        const html = renderValdevraPage({
          title: pageOpts.title,
          description: pageOpts.description,
          lang: pageOpts.lang,
          body: pageOpts.body,
          state: pageOpts.state,
          styles: pageOpts.styles,
          nonce: pageOpts.nonce,
          headTags,
          hydrationMarkers: pageOpts.hydrationMarkers,
          maxDepth: pageOpts.maxDepth,
          idPrefix: pageOpts.idPrefix ?? options.idPrefix,
        });
        diagnostics.record({
          kind: 'update',
          component: `Page:${pageOpts.title}`,
          durationMs: Math.max(0, nowMs() - start),
        });
        return html;
      } catch (err) {
        diagnostics.record({
          kind: 'error',
          component: `Page:${pageOpts.title}`,
          durationMs: Math.max(0, nowMs() - start),
          detail: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },

    transaction<T>(fn: () => T): T {
      assertAlive('transaction');
      totalTransactions += 1;
      const start = nowMs();
      try {
        const result = batch(fn);
        diagnostics.record({
          kind: 'update',
          component: 'transaction',
          durationMs: Math.max(0, nowMs() - start),
        });
        return result;
      } catch (err) {
        diagnostics.record({
          kind: 'error',
          component: 'transaction',
          durationMs: Math.max(0, nowMs() - start),
          detail: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },

    schedule(task, scheduleOpts) {
      if (disposed) return () => {};
      return scheduler.schedule(task, scheduleOpts);
    },

    getDiagnostics: () => diagnostics.getSummary(),

    getStats(): RendererStats {
      return {
        activeMounts: activeHandles.size,
        totalMounts,
        totalHydrations,
        totalUnmounts,
        totalTransactions,
        disposed,
        scheduler: scheduler.getStats(),
        diagnostics: diagnostics.getSummary(),
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      let firstErr: unknown;
      let hasErr = false;
      try {
        for (const handle of Array.from(activeHandles)) {
          try {
            handle.unmount();
          } catch (err) {
            if (!hasErr) {
              firstErr = err;
              hasErr = true;
            }
          }
        }
      } finally {
        activeHandles.clear();
        if (ownsScheduler) {
          scheduler.dispose();
        }
      }
      if (hasErr) throw firstErr;
    },
  };
}

// ---------------------------------------------------------------------------
// Static Native Render Tree Accessibility Audit
// ---------------------------------------------------------------------------

export type RenderA11yIssueCode =
  | 'IMG_MISSING_ALT'
  | 'BUTTON_MISSING_NAME'
  | 'LINK_MISSING_NAME'
  | 'INPUT_MISSING_LABEL'
  | 'DUPLICATE_ID'
  | 'INVALID_ARIA_HIDDEN_FOCUSABLE'
  | 'DIALOG_MISSING_NAME'
  | 'TABPANEL_MISSING_NAME'
  | 'COMBOBOX_MISSING_CONTROLS'
  | 'PROGRESSBAR_MISSING_LABEL'
  | 'SWITCH_MISSING_CHECKED'
  | 'LISTBOX_MISSING_LABEL'
  | 'RADIOGROUP_MISSING_LABEL'
  | 'TREE_MISSING_LABEL'
  | 'TREEITEM_MISSING_SELECTED'
  | 'SEPARATOR_MISSING_VALUENOW'
  | 'METER_MISSING_LABEL';

export interface RenderA11yIssue {
  code: RenderA11yIssueCode;
  path: string;
  tag: string;
  message: string;
}

export interface RenderA11yOptions {
  /** Maximum tree traversal depth (clamped to [1, 256]). Default: 64. */
  maxDepth?: number;
  /** Maximum nodes inspected (clamped to [1, 50_000]). Default: 10_000. */
  maxNodes?: number;
}

export interface RenderA11yReport {
  passed: boolean;
  checkedNodes: number;
  truncated: boolean;
  issues: RenderA11yIssue[];
}

function readStaticProp(props: Record<string, unknown>, key: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(props, key)) return undefined;
  const val = props[key];
  if (typeof val === 'function') {
    try {
      return (val as () => unknown)();
    } catch {
      return undefined;
    }
  }
  return val;
}

function hasNonEmptyStringProp(props: Record<string, unknown>, key: string): boolean {
  const v = readStaticProp(props, key);
  return typeof v === 'string' && v.trim().length > 0;
}

function isAriaHidden(props: Record<string, unknown>): boolean {
  const v = readStaticProp(props, 'aria-hidden');
  return v === true || v === 'true';
}

function extractStaticAccessibleText(
  node: ViewChild,
  depth: number,
  maxDepth: number,
  ancestors: Set<object>
): string {
  if (depth > maxDepth || node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node).trim();
  if (typeof node === 'function') {
    try {
      return extractStaticAccessibleText((node as () => ViewChild)(), depth + 1, maxDepth, ancestors);
    } catch {
      return '';
    }
  }
  if (Array.isArray(node)) {
    return node
      .map((child) => extractStaticAccessibleText(child, depth + 1, maxDepth, ancestors))
      .filter(Boolean)
      .join(' ')
      .trim();
  }
  if (!isValdevraElement(node)) return '';
  if (ancestors.has(node)) return '';
  ancestors.add(node);
  try {
    const props = (node.props ?? {}) as Record<string, unknown>;
    if (isAriaHidden(props)) return '';
    if (hasNonEmptyStringProp(props, 'aria-label')) {
      return String(readStaticProp(props, 'aria-label')).trim();
    }
    if (typeof node.type === 'string') {
      const tag = node.type.toLowerCase();
      if (tag === 'img' && hasNonEmptyStringProp(props, 'alt')) {
        return String(readStaticProp(props, 'alt')).trim();
      }
      return extractStaticAccessibleText(props.children as ViewChild, depth + 1, maxDepth, ancestors);
    }
    if (
      node.type === VWF_FRAGMENT ||
      node.type === Fragment ||
      node.type === VWF_PORTAL ||
      node.type === Portal
    ) {
      return extractStaticAccessibleText(props.children as ViewChild, depth + 1, maxDepth, ancestors);
    }
    if (node.type === VWF_FOR || node.type === For) {
      const parts: string[] = [];
      try {
        const eachRaw = typeof props.each === 'function' ? (props.each as () => unknown)() : props.each;
        if (Array.isArray(eachRaw) && typeof props.children === 'function') {
          const renderItem = props.children as (item: unknown, idx: number) => ViewChild;
          for (let i = 0; i < eachRaw.length; i++) {
            const text = extractStaticAccessibleText(renderItem(eachRaw[i], i), depth + 1, maxDepth, ancestors);
            if (text) parts.push(text);
          }
        } else if (props.fallback !== undefined) {
          const fb = extractStaticAccessibleText(props.fallback as ViewChild, depth + 1, maxDepth, ancestors);
          if (fb) parts.push(fb);
        }
      } catch {
        // Ignore dynamic <For> evaluator failures
      }
      return parts.join(' ').trim();
    }
    if (node.type === ErrorBoundary || node.type === Suspense) {
      const main = extractStaticAccessibleText(props.children as ViewChild, depth + 1, maxDepth, ancestors);
      if (main) return main;
      if (props.fallback !== undefined && typeof props.fallback !== 'function') {
        return extractStaticAccessibleText(props.fallback as ViewChild, depth + 1, maxDepth, ancestors);
      }
      return '';
    }
    if (typeof node.type === 'function') {
      try {
        const rendered = node.type(props);
        return extractStaticAccessibleText(rendered, depth + 1, maxDepth, ancestors);
      } catch {
        return '';
      }
    }
    return '';
  } finally {
    ancestors.delete(node);
  }
}

function parseFiniteTabIndex(props: Record<string, unknown>): number | null {
  const raw = readStaticProp(props, 'tabindex') ?? readStaticProp(props, 'tabIndex');
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : Number.NaN;
  return Number.isFinite(num) ? num : null;
}

function isFocusableElement(tag: string, props: Record<string, unknown>): boolean {
  const disabled = readStaticProp(props, 'disabled');
  if (disabled === true || disabled === '' || disabled === 'disabled') return false;
  const tabIndex = parseFiniteTabIndex(props);
  if (tabIndex !== null) return tabIndex >= 0;
  if (tag === 'a') {
    const href = readStaticProp(props, 'href');
    return typeof href === 'string' && href.trim().length > 0;
  }
  if (tag === 'button' || tag === 'select' || tag === 'textarea') return true;
  if (tag === 'input') {
    const t = String(readStaticProp(props, 'type') ?? 'text').toLowerCase();
    return t !== 'hidden';
  }
  return false;
}

/**
 * Pure, cycle-safe, bounded static accessibility audit for native Valdevra view trees.
 * Runs with zero DOM overhead on both server and client.
 */
export function auditRenderTreeA11y(
  root: ViewChild,
  options: RenderA11yOptions = {}
): RenderA11yReport {
  const maxDepth =
    typeof options.maxDepth === 'number' && Number.isFinite(options.maxDepth)
      ? Math.max(1, Math.min(256, Math.floor(options.maxDepth)))
      : 64;
  const maxNodes =
    typeof options.maxNodes === 'number' && Number.isFinite(options.maxNodes)
      ? Math.max(1, Math.min(50_000, Math.floor(options.maxNodes)))
      : 10_000;

  const issues: RenderA11yIssue[] = [];
  const seenIds = new Map<string, string>();
  const labelForIds = new Set<string>();
  const pendingInputs: Array<{ id: string | null; path: string; tag: string }> = [];
  const ancestors = new Set<object>();

  let checkedNodes = 0;
  let truncated = false;

  const walk = (
    node: ViewChild,
    depth: number,
    path: string,
    inAriaHidden: boolean,
    inLabel: boolean
  ): void => {
    if (checkedNodes >= maxNodes) {
      truncated = true;
      return;
    }
    if (depth > maxDepth) {
      truncated = true;
      return;
    }
    if (node === null || node === undefined || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
      return;
    }
    if (typeof node === 'function') {
      try {
        walk((node as () => ViewChild)(), depth + 1, `${path}()`, inAriaHidden, inLabel);
      } catch {
        // Ignore dynamic evaluator failures during static audit
      }
      return;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], depth + 1, `${path}[${i}]`, inAriaHidden, inLabel);
        if (truncated) return;
      }
      return;
    }
    if (!isValdevraElement(node)) return;
    if (ancestors.has(node)) return;

    ancestors.add(node);
    checkedNodes += 1;
    try {
      const props = (node.props ?? {}) as Record<string, unknown>;
      if (node.type === VWF_FRAGMENT || node.type === Fragment) {
        walk(props.children as ViewChild, depth + 1, `${path}.Fragment`, inAriaHidden, inLabel);
        return;
      }
      if (node.type === VWF_PORTAL || node.type === Portal) {
        walk(props.children as ViewChild, depth + 1, `${path}.Portal`, inAriaHidden, inLabel);
        return;
      }
      if (node.type === VWF_FOR || node.type === For) {
        if (props.fallback !== undefined) {
          walk(props.fallback as ViewChild, depth + 1, `${path}.For.fallback`, inAriaHidden, inLabel);
        }
        try {
          const eachRaw = typeof props.each === 'function' ? (props.each as () => unknown)() : props.each;
          if (Array.isArray(eachRaw) && typeof props.children === 'function') {
            const renderItem = props.children as (item: unknown, idx: number) => ViewChild;
            for (let i = 0; i < eachRaw.length; i++) {
              walk(renderItem(eachRaw[i], i), depth + 1, `${path}.For[${i}]`, inAriaHidden, inLabel);
              if (truncated) return;
            }
          }
        } catch {
          // Ignore dynamic <For> evaluator failures during static audit
        }
        return;
      }
      if (node.type === ErrorBoundary) {
        if (props.fallback !== undefined && typeof props.fallback !== 'function') {
          walk(props.fallback as ViewChild, depth + 1, `${path}.ErrorBoundary.fallback`, inAriaHidden, inLabel);
        }
        walk(props.children as ViewChild, depth + 1, `${path}.ErrorBoundary`, inAriaHidden, inLabel);
        return;
      }
      if (node.type === Suspense) {
        if (props.fallback !== undefined) {
          walk(props.fallback as ViewChild, depth + 1, `${path}.Suspense.fallback`, inAriaHidden, inLabel);
        }
        walk(props.children as ViewChild, depth + 1, `${path}.Suspense`, inAriaHidden, inLabel);
        return;
      }
      if (typeof node.type === 'function') {
        try {
          const rendered = node.type(props);
          walk(rendered, depth + 1, `${path}.${node.type.name || 'Component'}`, inAriaHidden, inLabel);
        } catch {
          // Ignore component throw during static inspection
        }
        return;
      }
      if (typeof node.type !== 'string') return;

      const tag = node.type.toLowerCase();
      const nodePath = `${path}.${tag}`;
      const hiddenHere = inAriaHidden || isAriaHidden(props);
      const role = String(readStaticProp(props, 'role') ?? '').toLowerCase();

      // 1. Duplicate ID check
      const rawId = readStaticProp(props, 'id');
      const idStr = typeof rawId === 'string' && rawId.trim().length > 0 ? rawId.trim() : null;
      if (idStr) {
        const prev = seenIds.get(idStr);
        if (prev) {
          issues.push({
            code: 'DUPLICATE_ID',
            path: nodePath,
            tag,
            message: `Duplicate id "${idStr}" also used at ${prev}.`,
          });
        } else {
          seenIds.set(idStr, nodePath);
        }
      }

      // Track visible <label for/htmlFor> references
      if (tag === 'label' && !hiddenHere) {
        const forVal = readStaticProp(props, 'htmlFor') ?? readStaticProp(props, 'for');
        if (typeof forVal === 'string' && forVal.trim().length > 0) {
          labelForIds.add(forVal.trim());
        }
      }

      // 2. Focusable inside aria-hidden
      if (hiddenHere && isFocusableElement(tag, props)) {
        issues.push({
          code: 'INVALID_ARIA_HIDDEN_FOCUSABLE',
          path: nodePath,
          tag,
          message: `Focusable <${tag}> is inside or marked with aria-hidden="true".`,
        });
      }

      // 3. <img> missing alt
      if (tag === 'img' && !hiddenHere && role !== 'presentation' && role !== 'none') {
        const altVal = readStaticProp(props, 'alt');
        if (altVal === undefined || altVal === null) {
          issues.push({
            code: 'IMG_MISSING_ALT',
            path: nodePath,
            tag,
            message: '<img> element is missing an alt attribute (use alt="" for decorative images).',
          });
        }
      }

      // 4. <button> missing accessible name
      if (tag === 'button' && !hiddenHere) {
        const hasName =
          hasNonEmptyStringProp(props, 'aria-label') ||
          hasNonEmptyStringProp(props, 'aria-labelledby') ||
          hasNonEmptyStringProp(props, 'title') ||
          extractStaticAccessibleText(props.children as ViewChild, depth + 1, maxDepth, new Set(ancestors)).length > 0;
        if (!hasName) {
          issues.push({
            code: 'BUTTON_MISSING_NAME',
            path: nodePath,
            tag,
            message: '<button> has no accessible name (text content, aria-label, aria-labelledby, or title).',
          });
        }
      }

      // 5. <a href> missing accessible name
      if (tag === 'a' && !hiddenHere) {
        const href = readStaticProp(props, 'href');
        if (typeof href === 'string' && href.trim().length > 0) {
          const hasName =
            hasNonEmptyStringProp(props, 'aria-label') ||
            hasNonEmptyStringProp(props, 'aria-labelledby') ||
            hasNonEmptyStringProp(props, 'title') ||
            extractStaticAccessibleText(props.children as ViewChild, depth + 1, maxDepth, new Set(ancestors)).length > 0;
          if (!hasName) {
            issues.push({
              code: 'LINK_MISSING_NAME',
              path: nodePath,
              tag,
              message: '<a href="..."> has no accessible name.',
            });
          }
        }
      }

      // 6. Form controls missing label
      if (!hiddenHere && (tag === 'input' || tag === 'select' || tag === 'textarea')) {
        const inputType = tag === 'input' ? String(readStaticProp(props, 'type') ?? 'text').toLowerCase() : '';
        const exempt =
          tag === 'input' &&
          (inputType === 'hidden' ||
            inputType === 'submit' ||
            inputType === 'reset' ||
            inputType === 'button' ||
            inputType === 'image');
        if (!exempt && !inLabel) {
          const hasDirectLabel =
            hasNonEmptyStringProp(props, 'aria-label') ||
            hasNonEmptyStringProp(props, 'aria-labelledby') ||
            hasNonEmptyStringProp(props, 'title');
          if (!hasDirectLabel) {
            pendingInputs.push({ id: idStr, path: nodePath, tag });
          }
        }
      }

      // 7. Dialog / AlertDialog missing accessible name
      if (!hiddenHere && (role === 'dialog' || role === 'alertdialog')) {
        const hasDialogName =
          hasNonEmptyStringProp(props, 'aria-label') ||
          hasNonEmptyStringProp(props, 'aria-labelledby');
        if (!hasDialogName) {
          issues.push({
            code: 'DIALOG_MISSING_NAME',
            path: nodePath,
            tag,
            message: `Element with role="${role}" must specify aria-label or aria-labelledby.`,
          });
        }
      }

      // 8. Tabpanel missing accessible name
      if (!hiddenHere && role === 'tabpanel') {
        const hasPanelName =
          hasNonEmptyStringProp(props, 'aria-label') ||
          hasNonEmptyStringProp(props, 'aria-labelledby');
        if (!hasPanelName) {
          issues.push({
            code: 'TABPANEL_MISSING_NAME',
            path: nodePath,
            tag,
            message: 'Element with role="tabpanel" must specify aria-label or aria-labelledby.',
          });
        }
      }

      // 9. Combobox missing aria-controls
      if (!hiddenHere && role === 'combobox' && !hasNonEmptyStringProp(props, 'aria-controls')) {
        issues.push({
          code: 'COMBOBOX_MISSING_CONTROLS',
          path: nodePath,
          tag,
          message: 'Element with role="combobox" must specify aria-controls referencing its popup.',
        });
      }

      // 10. Progressbar missing accessible label
      if (
        !hiddenHere &&
        role === 'progressbar' &&
        !hasNonEmptyStringProp(props, 'aria-label') &&
        !hasNonEmptyStringProp(props, 'aria-labelledby')
      ) {
        issues.push({
          code: 'PROGRESSBAR_MISSING_LABEL',
          path: nodePath,
          tag,
          message: 'Element with role="progressbar" must specify aria-label or aria-labelledby.',
        });
      }

      // 11. Switch missing aria-checked
      if (!hiddenHere && role === 'switch') {
        const checkedVal = readStaticProp(props, 'aria-checked');
        const hasChecked =
          checkedVal === true ||
          checkedVal === false ||
          checkedVal === 'true' ||
          checkedVal === 'false';
        if (!hasChecked) {
          issues.push({
            code: 'SWITCH_MISSING_CHECKED',
            path: nodePath,
            tag,
            message: 'Element with role="switch" must specify aria-checked ("true" or "false").',
          });
        }
      }

      // 12. Listbox missing accessible label
      if (
        !hiddenHere &&
        role === 'listbox' &&
        !hasNonEmptyStringProp(props, 'aria-label') &&
        !hasNonEmptyStringProp(props, 'aria-labelledby')
      ) {
        issues.push({
          code: 'LISTBOX_MISSING_LABEL',
          path: nodePath,
          tag,
          message: 'Element with role="listbox" must specify aria-label or aria-labelledby.',
        });
      }

      // 13. Radiogroup missing accessible label
      if (
        !hiddenHere &&
        role === 'radiogroup' &&
        !hasNonEmptyStringProp(props, 'aria-label') &&
        !hasNonEmptyStringProp(props, 'aria-labelledby')
      ) {
        issues.push({
          code: 'RADIOGROUP_MISSING_LABEL',
          path: nodePath,
          tag,
          message: 'Element with role="radiogroup" must specify aria-label or aria-labelledby.',
        });
      }

      // 14. Tree missing accessible label
      if (
        !hiddenHere &&
        role === 'tree' &&
        !hasNonEmptyStringProp(props, 'aria-label') &&
        !hasNonEmptyStringProp(props, 'aria-labelledby')
      ) {
        issues.push({
          code: 'TREE_MISSING_LABEL',
          path: nodePath,
          tag,
          message: 'Element with role="tree" must specify aria-label or aria-labelledby.',
        });
      }

      // 15. Treeitem missing aria-selected
      if (!hiddenHere && role === 'treeitem') {
        const selVal = readStaticProp(props, 'aria-selected');
        if (selVal !== true && selVal !== false && selVal !== 'true' && selVal !== 'false') {
          issues.push({
            code: 'TREEITEM_MISSING_SELECTED',
            path: nodePath,
            tag,
            message: 'Element with role="treeitem" must specify aria-selected ("true" or "false").',
          });
        }
      }

      // 16. Focusable separator missing aria-valuenow/aria-valuetext
      if (!hiddenHere && role === 'separator') {
        const numTab = parseFiniteTabIndex(props);
        if (numTab !== null && numTab >= 0) {
          const valNow = readStaticProp(props, 'aria-valuenow');
          const hasNow =
            (typeof valNow === 'number' && Number.isFinite(valNow)) ||
            (typeof valNow === 'string' && valNow.trim().length > 0);
          if (!hasNow && !hasNonEmptyStringProp(props, 'aria-valuetext')) {
            issues.push({
              code: 'SEPARATOR_MISSING_VALUENOW',
              path: nodePath,
              tag,
              message: 'Focusable element with role="separator" must specify aria-valuenow or aria-valuetext.',
            });
          }
        }
      }

      // 17. Meter missing accessible label
      if (
        !hiddenHere &&
        role === 'meter' &&
        !hasNonEmptyStringProp(props, 'aria-label') &&
        !hasNonEmptyStringProp(props, 'aria-labelledby')
      ) {
        issues.push({
          code: 'METER_MISSING_LABEL',
          path: nodePath,
          tag,
          message: 'Element with role="meter" must specify aria-label or aria-labelledby.',
        });
      }

      walk(
        props.children as ViewChild,
        depth + 1,
        nodePath,
        hiddenHere,
        inLabel || tag === 'label'
      );
    } finally {
      ancestors.delete(node);
    }
  };

  walk(root, 0, 'root', false, false);

  for (const input of pendingInputs) {
    if (!input.id || !labelForIds.has(input.id)) {
      issues.push({
        code: 'INPUT_MISSING_LABEL',
        path: input.path,
        tag: input.tag,
        message: `<${input.tag}> is missing an associated label, aria-label, aria-labelledby, or title.`,
      });
    }
  }

  return {
    passed: issues.length === 0,
    checkedNodes,
    truncated,
    issues,
  };
}

// ---------------------------------------------------------------------------
// Resource & Asset Hint Coordination (SSR Head Links)
// ---------------------------------------------------------------------------

export type RenderResourceRel =
  | 'preload'
  | 'modulepreload'
  | 'stylesheet'
  | 'preconnect'
  | 'dns-prefetch'
  | 'prefetch';

export interface RenderResourceHint {
  rel: RenderResourceRel;
  href: string;
  as?: string;
  type?: string;
  crossorigin?: '' | 'anonymous' | 'use-credentials';
  media?: string;
  fetchpriority?: 'high' | 'low' | 'auto';
  integrity?: string;
  nonce?: string;
}

const ALLOWED_RESOURCE_RELS = new Set<RenderResourceRel>([
  'preload',
  'modulepreload',
  'stylesheet',
  'preconnect',
  'dns-prefetch',
  'prefetch',
]);

const ALLOWED_FETCH_PRIORITIES = new Set(['high', 'low', 'auto']);
const ALLOWED_CROSSORIGIN = new Set(['', 'anonymous', 'use-credentials']);

function escapeHintAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SRI_TOKEN_RE = /^(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2}(?:\s+(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2})*$/;

function isSafeHintHref(href: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (!href || /[\u0000-\u0020\u007f]/.test(href)) return false;
  const cleaned = href.toLowerCase();
  if (cleaned.startsWith('//') || cleaned.startsWith('/\\') || cleaned.startsWith('\\')) return false;
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/.exec(cleaned);
  if (schemeMatch) {
    const scheme = schemeMatch[1];
    if (scheme === 'http' || scheme === 'https') return true;
    if (scheme === 'data') {
      return cleaned.startsWith('data:image/') && !cleaned.startsWith('data:image/svg+xml');
    }
    return false;
  }
  return true;
}

function isSafeIntegrity(integrity: string): boolean {
  const trimmed = integrity.trim();
  return trimmed.length > 0 && trimmed.length <= 512 && SRI_TOKEN_RE.test(trimmed);
}

function isSafeMediaQuery(media: string): boolean {
  // eslint-disable-next-line no-control-regex
  return media.length > 0 && media.length <= 256 && !/[\u0000-\u001f\u007f]/.test(media);
}

function isSafeNonce(nonce: string): boolean {
  // eslint-disable-next-line no-control-regex
  return nonce.length > 0 && nonce.length <= 256 && !/[\u0000-\u0020\u007f]/.test(nonce);
}

/**
 * Filters unsafe or invalid resource hints and removes duplicates deterministically.
 */
export function dedupeRenderResources(resources: RenderResourceHint[]): RenderResourceHint[] {
  const seen = new Set<string>();
  const out: RenderResourceHint[] = [];
  for (const res of resources) {
    if (!res || !ALLOWED_RESOURCE_RELS.has(res.rel)) continue;
    const href = typeof res.href === 'string' ? res.href.trim() : '';
    if (!isSafeHintHref(href)) continue;
    const asNorm = typeof res.as === 'string' ? res.as.trim().toLowerCase() : undefined;
    if (res.rel === 'preload' && (!asNorm || !/^[a-z]+$/.test(asNorm))) continue;
    const typeNorm = typeof res.type === 'string' ? res.type.trim() : undefined;
    const priorityNorm =
      typeof res.fetchpriority === 'string'
        ? (res.fetchpriority.trim().toLowerCase() as RenderResourceHint['fetchpriority'])
        : undefined;
    const mediaNorm = typeof res.media === 'string' ? res.media.trim() : undefined;
    const crossNorm =
      typeof res.crossorigin === 'string'
        ? (res.crossorigin.trim().toLowerCase() as RenderResourceHint['crossorigin'])
        : undefined;
    const key = [res.rel, href, asNorm ?? '', mediaNorm ?? '', crossNorm ?? ''].join('\0');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...res,
      href,
      ...(asNorm !== undefined ? { as: asNorm } : {}),
      ...(typeNorm !== undefined ? { type: typeNorm } : {}),
      ...(priorityNorm !== undefined ? { fetchpriority: priorityNorm } : {}),
      ...(mediaNorm !== undefined ? { media: mediaNorm } : {}),
      ...(crossNorm !== undefined ? { crossorigin: crossNorm } : {}),
    });
  }
  return out;
}

/**
 * Serializes validated, deduplicated resource hints into safe HTML `<link>` tags
 * suitable for `renderValdevraPage({ headTags: ... })`.
 */
export function renderResourceHintTags(
  resources: RenderResourceHint[],
  options: { nonce?: string } = {}
): string {
  const deduped = dedupeRenderResources(resources);
  const tags: string[] = [];
  for (const res of deduped) {
    const attrs: string[] = [`rel="${res.rel}"`, `href="${escapeHintAttr(res.href)}"`];
    if (res.as && /^[a-z]+$/.test(res.as)) {
      attrs.push(`as="${escapeHintAttr(res.as)}"`);
    }
    if (res.type && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(res.type)) {
      attrs.push(`type="${escapeHintAttr(res.type)}"`);
    }
    if (res.crossorigin !== undefined && ALLOWED_CROSSORIGIN.has(res.crossorigin)) {
      attrs.push(res.crossorigin === '' ? 'crossorigin' : `crossorigin="${res.crossorigin}"`);
    }
    if (res.media && isSafeMediaQuery(res.media)) {
      attrs.push(`media="${escapeHintAttr(res.media)}"`);
    }
    if (res.fetchpriority && ALLOWED_FETCH_PRIORITIES.has(res.fetchpriority)) {
      attrs.push(`fetchpriority="${res.fetchpriority}"`);
    }
    if (res.integrity && isSafeIntegrity(res.integrity)) {
      attrs.push(`integrity="${escapeHintAttr(res.integrity.trim())}"`);
    }
    const rawNonce = res.nonce ?? options.nonce;
    const nonceVal = typeof rawNonce === 'string' ? rawNonce.trim() : '';
    if (
      nonceVal &&
      isSafeNonce(nonceVal) &&
      (res.rel === 'stylesheet' || res.rel === 'preload' || res.rel === 'modulepreload')
    ) {
      attrs.push(`nonce="${escapeHintAttr(nonceVal)}"`);
    }
    tags.push(`<link ${attrs.join(' ')} />`);
  }
  return tags.join('\n    ');
}
