import { signal, type Signal } from './signals.ts';
import {
  h,
  mountView,
  type ComponentType,
  type DomDocumentAdapter,
  type DomElementLike,
  type MountedViewHandle,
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

    #getOrCreateSignal(name: string): Signal<unknown> {
      let sig = this.#attrSignals.get(name);
      if (!sig) {
        const raw = typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
        const initial = options.parseAttribute ? options.parseAttribute(name, raw) : raw;
        sig = signal<unknown>(initial);
        this.#attrSignals.set(name, sig);
      }
      return sig;
    }

    #ensureMountTarget(): DomElementLike {
      if (this.#mountTarget) return this.#mountTarget;
      const doc = options.document ?? g.document;
      if (shadowMode !== false && doc && typeof this.attachShadow === 'function') {
        const shadow = this.shadowRoot ?? this.attachShadow({ mode: shadowMode });
        const hostDiv = doc.createElement('div');
        if (safeStyles) {
          const styleEl = doc.createElement('style');
          styleEl.textContent = safeStyles;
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
      const doc = options.document ?? g.document;
      if (!doc) return;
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
        clearContainer: shadowMode !== false,
      });
    }

    attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null): void {
      if (!name || UNSAFE_ATTR_KEYS.has(name)) return;
      const next = options.parseAttribute ? options.parseAttribute(name, newValue) : newValue;
      this.#getOrCreateSignal(name).set(next);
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
      const entry: RenderDiagnosticEvent = {
        kind: event.kind,
        component: event.component || 'Anonymous',
        durationMs,
        timestamp: typeof event.timestamp === 'number' && Number.isFinite(event.timestamp)
          ? event.timestamp
          : Date.now(),
        ...(event.detail !== undefined ? { detail: String(event.detail) } : {}),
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
