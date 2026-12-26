import { MAX_SAFE_TIMER_MS } from './runtimeInternals.ts';
import { effect, signal, type Signal } from './signals.ts';
import {
  computeVirtualWindow,
  createRef,
  defineComponent,
  For,
  Fragment,
  h,
  onCleanup,
  onMount,
  Portal,
  Show,
  useId,
  type DomElementLike,
  type ViewChild,
} from './view.ts';

function clampTimerMs(ms: number | undefined, fallback: number): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return fallback;
  return Math.min(MAX_SAFE_TIMER_MS, Math.floor(ms));
}

function escapeAttrSelector(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\0-\x1f\x7f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `);
}

function containsSafe(container: Node, target: Node | null): boolean {
  return typeof container.contains !== 'function' || container.contains(target);
}

function getFocusableElements(root: HTMLElement): HTMLElement[] {
  if (typeof root.querySelectorAll !== 'function') return [];
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (el.hasAttribute('hidden')) return false;
    return true;
  });
}

function isReadableSignal<T>(value: T | Signal<T> | (() => T)): value is Signal<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Signal<T>).get === 'function'
  );
}

function readReactive<T>(value: T | Signal<T> | (() => T)): T {
  if (typeof value === 'function') return (value as () => T)();
  if (isReadableSignal(value)) return value.get();
  return value;
}

// ---------------------------------------------------------------------------
// VisuallyHidden & LiveRegion
// ---------------------------------------------------------------------------

export interface VisuallyHiddenProps {
  as?: 'span' | 'div' | 'p' | 'h2' | 'h3';
  id?: string;
  children?: ViewChild;
}

const VISUALLY_HIDDEN_STYLE =
  'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;';

/**
 * Renders content accessible to assistive technologies without affecting visual layout.
 */
export const VisuallyHidden = defineComponent<VisuallyHiddenProps>(
  (props) =>
    h(
      props.as ?? 'span',
      {
        id: props.id,
        style: VISUALLY_HIDDEN_STYLE,
      },
      props.children
    ),
  { name: 'VisuallyHidden' }
);

export interface LiveRegionProps {
  id?: string;
  politeness?: 'polite' | 'assertive' | 'off';
  atomic?: boolean;
  relevant?: string;
  className?: string;
  children?: ViewChild;
}

/**
 * Permanently mounted ARIA live region for screen-reader announcements.
 */
export const LiveRegion = defineComponent<LiveRegionProps>(
  (props) => {
    const politeness = props.politeness ?? 'polite';
    const role = politeness === 'assertive' ? 'alert' : 'status';
    return h(
      'div',
      {
        id: props.id,
        role,
        'aria-live': politeness,
        'aria-atomic': props.atomic === false ? 'false' : 'true',
        ...(props.relevant ? { 'aria-relevant': props.relevant } : {}),
        ...(props.className ? { className: props.className } : {}),
      },
      props.children
    );
  },
  { name: 'LiveRegion' }
);

// ---------------------------------------------------------------------------
// VirtualList
// ---------------------------------------------------------------------------

export interface VirtualListProps<T = unknown> {
  items: T[] | Signal<T[]> | (() => T[]);
  itemHeight: number;
  viewportHeight: number;
  overscan?: number;
  scrollTop?: number | Signal<number>;
  keyFn?: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => ViewChild;
  emptyFallback?: ViewChild;
  ariaLabel?: string;
  className?: string;
  listClassName?: string;
  itemClassName?: string;
  id?: string;
  onScrollOffsetChange?: (scrollTop: number) => void;
}

/**
 * Native virtualized list backed by `computeVirtualWindow()` and keyed `<For>`.
 * Only the visible window (plus `overscan`) is mounted into the DOM.
 */
export function VirtualList<T>(props: VirtualListProps<T>): ViewChild {
  const internalScroll = signal(
    typeof props.scrollTop === 'number' && Number.isFinite(props.scrollTop)
      ? Math.max(0, props.scrollTop)
      : 0
  );
  const currentScrollTop = (): number => {
    if (props.scrollTop && isReadableSignal(props.scrollTop)) {
      const v = props.scrollTop.get();
      return Number.isFinite(v) && v >= 0 ? v : 0;
    }
    return internalScroll.get();
  };

  const getItems = (): T[] => {
    const raw = readReactive(props.items);
    return Array.isArray(raw) ? raw : [];
  };

  const safeItemHeight =
    Number.isFinite(props.itemHeight) && props.itemHeight > 0 ? props.itemHeight : 32;
  const safeViewportHeight =
    Number.isFinite(props.viewportHeight) && props.viewportHeight > 0 ? props.viewportHeight : 240;
  const safeOverscan =
    typeof props.overscan === 'number' && Number.isFinite(props.overscan) && props.overscan >= 0
      ? Math.floor(props.overscan)
      : 2;

  const getWindow = () =>
    computeVirtualWindow({
      itemCount: getItems().length,
      itemHeight: safeItemHeight,
      viewportHeight: safeViewportHeight,
      scrollTop: currentScrollTop(),
      overscan: safeOverscan,
    });

  const getSliceIndices = (): number[] => {
    const win = getWindow();
    const indices: number[] = [];
    for (let i = win.startIndex; i < win.endIndex; i += 1) {
      indices.push(i);
    }
    return indices;
  };

  return h(
    'div',
    {
      id: props.id,
      role: 'region',
      'aria-label': props.ariaLabel ?? 'Virtualized list',
      className: props.className,
      style: `position:relative;overflow-y:auto;height:${safeViewportHeight}px;`,
      onScroll: (ev: Event) => {
        const target = ev.target as { scrollTop?: number } | null;
        const next = Number(target?.scrollTop ?? 0);
        if (!Number.isFinite(next) || next < 0) return;
        if (props.scrollTop && isReadableSignal(props.scrollTop)) {
          props.scrollTop.set(next);
        } else {
          internalScroll.set(next);
        }
        props.onScrollOffsetChange?.(next);
      },
    },
    h(Show, {
      when: () => getItems().length > 0,
      fallback: props.emptyFallback ?? null,
      children: h(
        'div',
        {
          style: () => `position:relative;width:100%;height:${getWindow().totalHeight}px;`,
        },
        h(
          'ul',
          {
            role: 'list',
            className: props.listClassName,
            style: () =>
              `position:absolute;left:0;right:0;top:${getWindow().offsetTop}px;margin:0;padding:0;list-style:none;`,
          },
          h(For<number>, {
            each: getSliceIndices,
            keyFn: (idx) => {
              const item = getItems()[idx];
              if (props.keyFn && item !== undefined) return props.keyFn(item, idx);
              return idx;
            },
            children: (idx) => {
              const item = getItems()[idx];
              if (item === undefined) return null;
              return h(
                'li',
                {
                  role: 'listitem',
                  'data-virtual-index': String(idx),
                  className: props.itemClassName,
                  style: `height:${safeItemHeight}px;box-sizing:border-box;`,
                },
                props.renderItem(item, idx)
              );
            },
          })
        )
      ),
    })
  );
}

// ---------------------------------------------------------------------------
// Tabs (WAI-ARIA 1.2 Roving Tabindex)
// ---------------------------------------------------------------------------

export interface TabItem {
  id: string;
  label: string;
  disabled?: boolean;
  content: ViewChild | (() => ViewChild);
}

export interface TabsProps {
  items: TabItem[];
  defaultActiveId?: string;
  activeId?: string | Signal<string>;
  onChange?: (id: string) => void;
  orientation?: 'horizontal' | 'vertical';
  ariaLabel?: string;
  keepMounted?: boolean;
  idPrefix?: string;
  className?: string;
  tabListClassName?: string;
  tabClassName?: string;
  activeTabClassName?: string;
  inactiveTabClassName?: string;
  panelClassName?: string;
}

export function resolveNextEnabledIndex(
  items: Array<{ disabled?: boolean }>,
  currentIndex: number,
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End',
  orientation: 'horizontal' | 'vertical' = 'horizontal'
): number {
  const len = items.length;
  if (len === 0) return -1;

  const findEnabled = (start: number, step: 1 | -1): number => {
    for (let i = 0; i < len; i += 1) {
      const idx = (start + step * i + len * 2) % len;
      if (!items[idx]?.disabled) return idx;
    }
    return -1;
  };

  if (key === 'Home') return findEnabled(0, 1);
  if (key === 'End') return findEnabled(len - 1, -1);

  const forward =
    orientation === 'horizontal' ? key === 'ArrowRight' : key === 'ArrowDown';
  const backward =
    orientation === 'horizontal' ? key === 'ArrowLeft' : key === 'ArrowUp';

  if (forward) return findEnabled(currentIndex < 0 ? 0 : currentIndex + 1, 1);
  if (backward) return findEnabled(currentIndex < 0 ? len - 1 : currentIndex - 1, -1);
  return -1;
}

/**
 * WAI-ARIA 1.2 accessible Tabs component with roving tabindex, keyboard navigation
 * (Arrow keys, Home, End), wraparound, and optional controlled signal state.
 */
export const Tabs = defineComponent<TabsProps>(
  (props) => {
    const autoId = useId(props.idPrefix ?? 'vwf-tabs');
    const orientation = props.orientation ?? 'horizontal';
    const items = Array.isArray(props.items) ? props.items : [];
    const firstEnabledId = items.find((item) => !item.disabled)?.id ?? '';
    const firstEnabled = firstEnabledId || items[0]?.id || '';
    const internalActive = signal(props.defaultActiveId ?? firstEnabled);
    const listRef = createRef<HTMLElement>(null);

    const getActiveId = (): string => {
      if (props.activeId && isReadableSignal(props.activeId)) {
        return props.activeId.get();
      }
      if (typeof props.activeId === 'string') return props.activeId;
      return internalActive.get();
    };

    const getTabStopId = (): string => {
      const cur = getActiveId();
      return items.some((item) => item.id === cur && !item.disabled) ? cur : firstEnabledId;
    };

    const selectTab = (id: string, focusButton = false) => {
      const target = items.find((item) => item.id === id);
      if (!target || target.disabled) return;
      if (props.activeId && isReadableSignal(props.activeId)) {
        props.activeId.set(id);
      } else if (typeof props.activeId !== 'string') {
        internalActive.set(id);
      }
      props.onChange?.(id);
      if (focusButton && listRef.current && typeof listRef.current.querySelector === 'function') {
        const btn = listRef.current.querySelector<HTMLElement>(
          `[data-vwf-tab-id="${escapeAttrSelector(id)}"]`
        );
        btn?.focus?.();
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (
        ev.key !== 'ArrowLeft' &&
        ev.key !== 'ArrowRight' &&
        ev.key !== 'ArrowUp' &&
        ev.key !== 'ArrowDown' &&
        ev.key !== 'Home' &&
        ev.key !== 'End'
      ) {
        return;
      }
      const currentIdx = items.findIndex((item) => item.id === getActiveId());
      const nextIdx = resolveNextEnabledIndex(items, currentIdx, ev.key, orientation);
      if (nextIdx >= 0 && items[nextIdx]) {
        ev.preventDefault();
        selectTab(items[nextIdx].id, true);
      }
    };

    return h(
      'div',
      {
        className: props.className,
        'data-orientation': orientation,
      },
      h(
        'div',
        {
          ref: listRef,
          role: 'tablist',
          'aria-label': props.ariaLabel ?? 'Tabs',
          'aria-orientation': orientation,
          className: props.tabListClassName,
          onKeyDown,
        },
        items.map((item) => {
          const tabDomId = `${autoId}-tab-${item.id}`;
          const panelDomId = `${autoId}-panel-${item.id}`;
          return h(
            'button',
            {
              id: tabDomId,
              type: 'button',
              role: 'tab',
              'data-vwf-tab-id': item.id,
              disabled: item.disabled === true,
              'aria-selected': () => (getActiveId() === item.id ? 'true' : 'false'),
              'aria-controls': panelDomId,
              tabindex: () => (getTabStopId() === item.id ? 0 : -1),
              className: () => {
                const base = props.tabClassName ?? '';
                const state =
                  getActiveId() === item.id
                    ? (props.activeTabClassName ?? '')
                    : (props.inactiveTabClassName ?? '');
                return state ? `${base} ${state}`.trim() : base.trim();
              },
              onClick: () => {
                if (item.disabled) return;
                selectTab(item.id, false);
              },
            },
            item.label
          );
        })
      ),
      items.map((item) => {
        const tabDomId = `${autoId}-tab-${item.id}`;
        const panelDomId = `${autoId}-panel-${item.id}`;
        const renderContent = (): ViewChild =>
          typeof item.content === 'function' ? item.content() : item.content;

        if (props.keepMounted) {
          return h(
            'div',
            {
              id: panelDomId,
              role: 'tabpanel',
              'aria-labelledby': tabDomId,
              hidden: () => getActiveId() !== item.id,
              className: props.panelClassName,
            },
            renderContent()
          );
        }

        return h(Show, {
          when: () => getActiveId() === item.id,
          children: h(
            'div',
            {
              id: panelDomId,
              role: 'tabpanel',
              'aria-labelledby': tabDomId,
              className: props.panelClassName,
            },
            renderContent()
          ),
        });
      })
    );
  },
  { name: 'Tabs' }
);

// ---------------------------------------------------------------------------
// Accordion / Disclosure
// ---------------------------------------------------------------------------

export interface AccordionItem {
  id: string;
  title: string;
  disabled?: boolean;
  content: ViewChild | (() => ViewChild);
}

export interface AccordionProps {
  items: AccordionItem[];
  multiple?: boolean;
  defaultExpandedIds?: string[];
  onToggle?: (expandedIds: string[]) => void;
  idPrefix?: string;
  className?: string;
  itemClassName?: string;
  triggerClassName?: string;
  panelClassName?: string;
}

/**
 * Accessible Accordion supporting single or multi-panel disclosure.
 */
export const Accordion = defineComponent<AccordionProps>(
  (props) => {
    const autoId = useId(props.idPrefix ?? 'vwf-acc');
    const items = Array.isArray(props.items) ? props.items : [];
    const expanded = signal<string[]>(
      Array.isArray(props.defaultExpandedIds) ? [...props.defaultExpandedIds] : []
    );

    const toggle = (id: string) => {
      const target = items.find((item) => item.id === id);
      if (!target || target.disabled) return;
      const cur = expanded.get();
      const exists = cur.includes(id);
      let next: string[];
      if (props.multiple) {
        next = exists ? cur.filter((x) => x !== id) : [...cur, id];
      } else {
        next = exists ? [] : [id];
      }
      expanded.set(next);
      props.onToggle?.([...next]);
    };

    return h(
      'div',
      { className: props.className },
      items.map((item) => {
        const triggerId = `${autoId}-btn-${item.id}`;
        const panelId = `${autoId}-panel-${item.id}`;
        const isOpen = () => expanded.get().includes(item.id);
        return h(
          'div',
          { className: props.itemClassName, 'data-accordion-item': item.id },
          h(
            'button',
            {
              id: triggerId,
              type: 'button',
              disabled: item.disabled === true,
              'aria-expanded': () => (isOpen() ? 'true' : 'false'),
              'aria-controls': panelId,
              className: props.triggerClassName,
              onClick: () => toggle(item.id),
            },
            item.title
          ),
          h(Show, {
            when: isOpen,
            children: h(
              'div',
              {
                id: panelId,
                role: 'region',
                'aria-labelledby': triggerId,
                className: props.panelClassName,
              },
              typeof item.content === 'function' ? item.content() : item.content
            ),
          })
        );
      })
    );
  },
  { name: 'Accordion' }
);

// ---------------------------------------------------------------------------
// Dialog (Accessible Portal Modal with Focus Trap & Restore)
// ---------------------------------------------------------------------------

export interface DialogProps {
  open: boolean | Signal<boolean> | (() => boolean);
  title: string;
  description?: string;
  modal?: boolean;
  onClose?: () => void;
  closeLabel?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  portalTarget?: string | HTMLElement;
  /** When true, emit dialog markup inline during SSR via Portal ssrFallback. */
  ssrInline?: boolean;
  className?: string;
  backdropClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  closeButtonClassName?: string;
  dataSide?: 'left' | 'right' | 'top' | 'bottom';
  role?: 'dialog' | 'alertdialog';
  idPrefix?: string;
  children?: ViewChild;
}

/**
 * Accessible modal/non-modal Dialog rendered via `<Portal>`.
 * Handles Escape key dismissal, backdrop click, Tab/Shift+Tab focus wrapping,
 * and restores focus to the previously focused element on close.
 */
const activeModalStack: symbol[] = [];
let bodyOverflowLockCount = 0;
let savedBodyOverflow = '';

function isTopActiveModal(token: symbol): boolean {
  return activeModalStack.length > 0 && activeModalStack[activeModalStack.length - 1] === token;
}

export const Dialog = defineComponent<DialogProps>(
  (props) => {
    const autoId = useId(props.idPrefix ?? 'vwf-dialog');
    const titleId = `${autoId}-title`;
    const descId = `${autoId}-desc`;
    const panelRef = createRef<HTMLElement>(null);
    const isModal = props.modal !== false;
    const isOpen = () => Boolean(readReactive(props.open));

    const handleClose = () => {
      if (props.open && isReadableSignal(props.open)) {
        props.open.set(false);
      }
      props.onClose?.();
    };

    const DialogSurface = defineComponent(
      () => {
        onMount(() => {
          if (typeof document === 'undefined') return;
          const modalToken = Symbol('vwf-dialog');
          if (isModal) {
            activeModalStack.push(modalToken);
            if (document.body) {
              if (bodyOverflowLockCount === 0) {
                savedBodyOverflow = document.body.style.overflow;
                document.body.style.overflow = 'hidden';
              }
              bodyOverflowLockCount += 1;
            }
          }
          const previousActive = document.activeElement as HTMLElement | null;

          const focusPanel = () => {
            const panel = panelRef.current;
            if (!panel) return;
            const focusable = getFocusableElements(panel);
            if (focusable.length > 0) {
              focusable[0].focus?.();
            } else {
              panel.focus?.();
            }
          };
          const timer =
            typeof window !== 'undefined' ? (window.setTimeout?.(focusPanel, 0) ?? null) : null;

          const onKeyDown = (ev: KeyboardEvent) => {
            if (isModal && !isTopActiveModal(modalToken)) return;
            if (ev.key === 'Escape' && props.closeOnEscape !== false) {
              ev.preventDefault();
              ev.stopPropagation();
              handleClose();
              return;
            }
            if (ev.key === 'Tab' && isModal && panelRef.current) {
              const focusable = getFocusableElements(panelRef.current);
              if (focusable.length === 0) {
                ev.preventDefault();
                panelRef.current.focus?.();
                return;
              }
              const first = focusable[0];
              const last = focusable[focusable.length - 1];
              const active = document.activeElement as HTMLElement | null;
              if (ev.shiftKey) {
                if (active === first || !containsSafe(panelRef.current, active)) {
                  ev.preventDefault();
                  last.focus?.();
                }
              } else if (active === last || !containsSafe(panelRef.current, active)) {
                ev.preventDefault();
                first.focus?.();
              }
            }
          };

          document.addEventListener?.('keydown', onKeyDown, true);

          return () => {
            if (timer !== null && typeof window !== 'undefined') {
              window.clearTimeout?.(timer);
            }
            document.removeEventListener?.('keydown', onKeyDown, true);
            if (isModal) {
              const idx = activeModalStack.lastIndexOf(modalToken);
              if (idx >= 0) activeModalStack.splice(idx, 1);
              if (document.body && bodyOverflowLockCount > 0) {
                bodyOverflowLockCount -= 1;
                if (bodyOverflowLockCount === 0) {
                  document.body.style.overflow = savedBodyOverflow;
                  savedBodyOverflow = '';
                }
              }
            }
            if (previousActive && typeof previousActive.focus === 'function') {
              try {
                previousActive.focus();
              } catch {
                // Element may be detached
              }
            }
          };
        });

        return h(
          'div',
          {
            className: props.backdropClassName,
            onClick: (ev: Event) => {
              if (props.closeOnBackdrop !== false && ev.target === ev.currentTarget) {
                handleClose();
              }
            },
          },
          h(
            'div',
            {
              ref: panelRef,
              role: props.role ?? 'dialog',
              'aria-modal': isModal ? 'true' : 'false',
              'aria-labelledby': titleId,
              ...(props.description ? { 'aria-describedby': descId } : {}),
              ...(props.dataSide ? { 'data-side': props.dataSide } : {}),
              tabindex: -1,
              className: props.className,
            },
            h(
              'div',
              { className: props.headerClassName },
              h(
                'div',
                null,
                h('h2', { id: titleId }, props.title),
                props.description ? h('p', { id: descId }, props.description) : null
              ),
              h(
                'button',
                {
                  type: 'button',
                  'aria-label': props.closeLabel ?? 'Close dialog',
                  className: props.closeButtonClassName,
                  onClick: handleClose,
                },
                '×'
              )
            ),
            h('div', { className: props.bodyClassName }, props.children)
          )
        );
      },
      { name: 'DialogSurface' }
    );

    const resolvePortalTarget = (): DomElementLike | null => {
      const raw = props.portalTarget ?? 'body';
      if (typeof raw === 'string') {
        if (typeof document === 'undefined') return null;
        if (raw === 'body') return (document.body as unknown as DomElementLike) ?? null;
        let found: DomElementLike | null = null;
        try {
          found = document.querySelector(raw) as unknown as DomElementLike | null;
        } catch {
          found = null;
        }
        return found ?? (document.body as unknown as DomElementLike | null) ?? null;
      }
      return (raw as unknown as DomElementLike) ?? null;
    };

    const surface = h(DialogSurface, null);
    return h(Show, {
      when: isOpen,
      children: h(Portal, {
        target: resolvePortalTarget,
        ssrFallback: props.ssrInline ? surface : undefined,
        children: surface,
      }),
    });
  },
  { name: 'Dialog' }
);

// ---------------------------------------------------------------------------
// ToastStore & ToastRegion
// ---------------------------------------------------------------------------

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  durationMs: number;
  createdAt: number;
}

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
}

export interface ToastStoreOptions {
  maxToasts?: number;
  defaultDurationMs?: number;
}

export interface ToastStore {
  toasts: Signal<ToastItem[]>;
  push(input: ToastInput): string;
  dismiss(id: string): void;
  clear(): void;
  dispose(): void;
}

/**
 * Bounded reactive notification queue with clamped auto-dismiss timers and
 * deterministic cleanup.
 */
export function createToastStore(options: ToastStoreOptions = {}): ToastStore {
  const maxToasts =
    typeof options.maxToasts === 'number' && Number.isFinite(options.maxToasts)
      ? Math.max(1, Math.min(50, Math.floor(options.maxToasts)))
      : 5;
  const defaultDuration = clampTimerMs(options.defaultDurationMs, 4000);

  const toasts = signal<ToastItem[]>([]);
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let seq = 0;
  let disposed = false;

  const clearTimer = (id: string) => {
    const t = timers.get(id);
    if (t !== undefined) {
      clearTimeout(t);
      timers.delete(id);
    }
  };

  const dismiss = (id: string) => {
    clearTimer(id);
    const current = toasts.get();
    const next = current.filter((item) => item.id !== id);
    if (next.length !== current.length) {
      toasts.set(next);
    }
  };

  const clear = () => {
    for (const id of Array.from(timers.keys())) clearTimer(id);
    if (toasts.get().length > 0) toasts.set([]);
  };

  const push = (input: ToastInput): string => {
    if (disposed) return '';
    seq += 1;
    const id = `vwf-toast-${seq}`;
    const durationMs =
      input.durationMs === undefined ? defaultDuration : clampTimerMs(input.durationMs, defaultDuration);
    const entry: ToastItem = {
      id,
      title: String(input.title ?? '').trim() || 'Notification',
      ...(input.description ? { description: String(input.description) } : {}),
      tone: input.tone ?? 'info',
      durationMs,
      createdAt: Date.now(),
    };
    const next = [...toasts.get(), entry];
    if (next.length > maxToasts) {
      const evicted = next.splice(0, next.length - maxToasts);
      for (const old of evicted) clearTimer(old.id);
    }
    toasts.set(next);
    if (durationMs > 0) {
      const timer = setTimeout(() => dismiss(id), durationMs);
      timers.set(id, timer);
    }
    return id;
  };

  const dispose = () => {
    disposed = true;
    clear();
  };

  return { toasts, push, dismiss, clear, dispose };
}

export interface ToastRegionProps {
  store: ToastStore;
  ariaLabel?: string;
  className?: string;
  itemClassName?: string;
  dismissLabel?: string;
  dismissClassName?: string;
  autoDispose?: boolean;
}

/**
 * Accessible live notification region rendered from a `ToastStore`.
 */
export const ToastRegion = defineComponent<ToastRegionProps>(
  (props) => {
    if (props.autoDispose) {
      onCleanup(() => props.store.dispose());
    }
    return h(
      Fragment,
      null,
      h(
        'div',
        {
          role: 'region',
          'aria-label': props.ariaLabel ?? 'Notifications',
          className: props.className,
        },
        h(For<ToastItem>, {
          each: () => props.store.toasts.get(),
          keyFn: (t) => t.id,
          children: (toast) => {
            const isUrgent = toast.tone === 'error' || toast.tone === 'warning';
            return h(
              'div',
              {
                role: isUrgent ? 'alert' : 'status',
                'aria-live': isUrgent ? 'assertive' : 'polite',
                'data-toast-tone': toast.tone,
                'data-toast-id': toast.id,
                className: props.itemClassName,
              },
              h(
                'div',
                null,
                h('strong', null, toast.title),
                toast.description ? h('p', null, toast.description) : null
              ),
              h(
                'button',
                {
                  type: 'button',
                  'aria-label': `${props.dismissLabel ?? 'Dismiss'} ${toast.title}`,
                  className: props.dismissClassName,
                  onClick: () => props.store.dismiss(toast.id),
                },
                '×'
              )
            );
          },
        })
      )
    );
  },
  { name: 'ToastRegion' }
);

// ---------------------------------------------------------------------------
// Switch (WAI-ARIA 1.2 Toggle Control)
// ---------------------------------------------------------------------------

export interface SwitchProps {
  id?: string;
  checked?: boolean | Signal<boolean>;
  defaultChecked?: boolean;
  onChange?: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  className?: string;
  checkedClassName?: string;
  uncheckedClassName?: string;
  thumbClassName?: string;
  checkedThumbClassName?: string;
  uncheckedThumbClassName?: string;
}

/**
 * Accessible toggle switch (`role="switch"`, `aria-checked`).
 */
export const Switch = defineComponent<SwitchProps>(
  (props) => {
    const internal = signal(Boolean(props.defaultChecked));
    const isChecked = (): boolean => {
      if (props.checked && isReadableSignal(props.checked)) return Boolean(props.checked.get());
      if (typeof props.checked === 'boolean') return props.checked;
      return internal.get();
    };
    const toggle = () => {
      if (props.disabled) return;
      const next = !isChecked();
      if (props.checked && isReadableSignal(props.checked)) {
        props.checked.set(next);
      } else if (typeof props.checked !== 'boolean') {
        internal.set(next);
      }
      props.onChange?.(next);
    };

    const hasThumb = Boolean(
      props.thumbClassName || props.checkedThumbClassName || props.uncheckedThumbClassName
    );

    return h(
      'button',
      {
        id: props.id,
        type: 'button',
        role: 'switch',
        disabled: props.disabled === true,
        'aria-checked': () => (isChecked() ? 'true' : 'false'),
        ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
        ...(props.ariaDescribedBy ? { 'aria-describedby': props.ariaDescribedBy } : {}),
        className: () => {
          const base = props.className ?? '';
          const state = isChecked()
            ? (props.checkedClassName ?? '')
            : (props.uncheckedClassName ?? '');
          return state ? `${base} ${state}`.trim() : base.trim();
        },
        onClick: toggle,
      },
      hasThumb
        ? h('span', {
            'aria-hidden': 'true',
            className: () => {
              const base = props.thumbClassName ?? '';
              const state = isChecked()
                ? (props.checkedThumbClassName ?? '')
                : (props.uncheckedThumbClassName ?? '');
              return state ? `${base} ${state}`.trim() : base.trim();
            },
          })
        : null,
      props.label ?? null
    );
  },
  { name: 'Switch' }
);

// ---------------------------------------------------------------------------
// ProgressBar
// ---------------------------------------------------------------------------

export interface ProgressBarProps {
  value?: number | Signal<number>;
  min?: number;
  max?: number;
  indeterminate?: boolean;
  label?: string;
  ariaLabel?: string;
  valueText?: string | (() => string);
  className?: string;
  trackClassName?: string;
  fillClassName?: string;
  id?: string;
}

/**
 * Accessible progress bar with finite clamping and indeterminate mode support.
 */
export const ProgressBar = defineComponent<ProgressBarProps>(
  (props) => {
    const min = Number.isFinite(props.min) ? (props.min as number) : 0;
    const rawMax = Number.isFinite(props.max) ? (props.max as number) : 100;
    const max = rawMax > min ? rawMax : min + 100;

    const getVal = (): number => {
      const raw =
        props.value && isReadableSignal(props.value)
          ? props.value.get()
          : typeof props.value === 'number'
            ? props.value
            : min;
      if (!Number.isFinite(raw)) return min;
      return Math.min(max, Math.max(min, raw));
    };

    const getPercent = (): number => Math.round(((getVal() - min) / (max - min)) * 100);

    return h(
      'div',
      {
        id: props.id,
        role: 'progressbar',
        'aria-valuemin': String(min),
        'aria-valuemax': String(max),
        ...(props.indeterminate
          ? {}
          : {
              'aria-valuenow': () => String(getVal()),
              ...(props.valueText
                ? {
                    'aria-valuetext': () =>
                      typeof props.valueText === 'function' ? props.valueText() : props.valueText!,
                  }
                : {}),
            }),
        'aria-label': props.ariaLabel ?? props.label ?? 'Progress',
        className: props.className,
      },
      props.trackClassName || props.fillClassName
        ? h(
            'div',
            { className: props.trackClassName },
            h('div', {
              className: props.fillClassName,
              style: () => (props.indeterminate ? 'width:35%' : `width:${getPercent()}%`),
            })
          )
        : null
    );
  },
  { name: 'ProgressBar' }
);

// ---------------------------------------------------------------------------
// Breadcrumb
// ---------------------------------------------------------------------------

export interface BreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  ariaLabel?: string;
  separator?: string;
  className?: string;
  listClassName?: string;
  itemClassName?: string;
  linkClassName?: string;
  currentClassName?: string;
}

/**
 * Semantic breadcrumb navigation landmark with `aria-current="page"`.
 */
export const Breadcrumb = defineComponent<BreadcrumbProps>(
  (props) => {
    const items = Array.isArray(props.items) ? props.items : [];
    const sep = props.separator ?? '/';
    return h(
      'nav',
      { 'aria-label': props.ariaLabel ?? 'Breadcrumb', className: props.className },
      h(
        'ol',
        { className: props.listClassName },
        items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          const labelNode = isLast
            ? h(
                'span',
                { 'aria-current': 'page', className: props.currentClassName },
                item.label
              )
            : item.href
              ? h(
                  'a',
                  {
                    href: item.href,
                    className: props.linkClassName,
                    ...(item.onClick ? { onClick: item.onClick } : {}),
                  },
                  item.label
                )
              : item.onClick
                ? h(
                    'button',
                    { type: 'button', className: props.linkClassName, onClick: item.onClick },
                    item.label
                  )
                : h('span', null, item.label);
          return h(
            'li',
            { className: props.itemClassName },
            idx > 0 ? h('span', { 'aria-hidden': 'true' }, sep) : null,
            labelNode
          );
        })
      )
    );
  },
  { name: 'Breadcrumb' }
);

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export type PaginationToken = number | 'ellipsis';

/**
 * Pure windowing helper for pagination controls with bounded integer inputs.
 */
export function computePaginationRange(
  currentPage: number,
  totalPages: number,
  siblingCount = 1
): PaginationToken[] {
  const total = Number.isFinite(totalPages) ? Math.max(1, Math.floor(totalPages)) : 1;
  const page = Number.isFinite(currentPage)
    ? Math.min(total, Math.max(1, Math.floor(currentPage)))
    : 1;
  const siblings = Number.isFinite(siblingCount) ? Math.max(0, Math.floor(siblingCount)) : 1;

  if (total <= siblings * 2 + 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const left = Math.max(page - siblings, 1);
  const right = Math.min(page + siblings, total);
  const showLeftDots = left > 2;
  const showRightDots = right < total - 1;

  const out: PaginationToken[] = [];
  if (!showLeftDots && showRightDots) {
    const end = Math.min(total - 1, siblings * 2 + 3);
    for (let i = 1; i <= end; i += 1) out.push(i);
    out.push('ellipsis', total);
  } else if (showLeftDots && !showRightDots) {
    out.push(1, 'ellipsis');
    const start = Math.max(2, total - (siblings * 2 + 2));
    for (let i = start; i <= total; i += 1) out.push(i);
  } else {
    out.push(1, 'ellipsis');
    for (let i = left; i <= right; i += 1) out.push(i);
    out.push('ellipsis', total);
  }
  return out;
}

export interface PaginationProps {
  page: number | Signal<number>;
  totalPages: number;
  siblingCount?: number;
  onPageChange?: (page: number) => void;
  ariaLabel?: string;
  className?: string;
  buttonClassName?: string;
  activeButtonClassName?: string;
  inactiveButtonClassName?: string;
}

/**
 * Accessible pagination landmark backed by `computePaginationRange()`.
 */
export const Pagination = defineComponent<PaginationProps>(
  (props) => {
    const total = Number.isFinite(props.totalPages) ? Math.max(1, Math.floor(props.totalPages)) : 1;
    const getPage = (): number => {
      const raw = isReadableSignal(props.page) ? props.page.get() : props.page;
      return Number.isFinite(raw) ? Math.min(total, Math.max(1, Math.floor(raw))) : 1;
    };
    const goTo = (next: number) => {
      const clamped = Math.min(total, Math.max(1, Math.floor(next)));
      if (clamped === getPage()) return;
      if (isReadableSignal(props.page)) props.page.set(clamped);
      props.onPageChange?.(clamped);
    };
    const navBtnClass = [props.buttonClassName ?? '', props.inactiveButtonClassName ?? '']
      .filter(Boolean)
      .join(' ');

    return h(
      'nav',
      { 'aria-label': props.ariaLabel ?? 'Pagination', className: props.className },
      h(
        'button',
        {
          type: 'button',
          'aria-label': 'Previous page',
          disabled: () => getPage() <= 1,
          className: navBtnClass,
          onClick: () => goTo(getPage() - 1),
        },
        'Prev'
      ),
      h(For<PaginationToken>, {
        each: () => computePaginationRange(getPage(), total, props.siblingCount ?? 1),
        keyFn: (tok, idx) => (tok === 'ellipsis' ? `gap-${idx}` : `p-${tok}`),
        children: (tok) => {
          if (tok === 'ellipsis') {
            return h('span', { 'aria-hidden': 'true' }, '...');
          }
          return h(
            'button',
            {
              type: 'button',
              'aria-label': `Page ${tok}`,
              'aria-current': () => (getPage() === tok ? 'page' : undefined),
              className: () => {
                const base = props.buttonClassName ?? '';
                const state =
                  getPage() === tok
                    ? (props.activeButtonClassName ?? '')
                    : (props.inactiveButtonClassName ?? '');
                return state ? `${base} ${state}`.trim() : base;
              },
              onClick: () => goTo(tok),
            },
            String(tok)
          );
        },
      }),
      h(
        'button',
        {
          type: 'button',
          'aria-label': 'Next page',
          disabled: () => getPage() >= total,
          className: navBtnClass,
          onClick: () => goTo(getPage() + 1),
        },
        'Next'
      )
    );
  },
  { name: 'Pagination' }
);

// ---------------------------------------------------------------------------
// DataTable (Generic Typed Sortable Table)
// ---------------------------------------------------------------------------

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render?: (row: T, index: number) => ViewChild;
  className?: string;
}

export interface DataTableSortState {
  key: string;
  dir: 'asc' | 'desc';
}

export interface DataTableProps<T> {
  rows: T[] | Signal<T[]> | (() => T[]);
  columns: DataTableColumn<T>[];
  keyFn: (row: T, index: number) => string | number;
  caption?: string;
  ariaLabel?: string;
  emptyText?: string;
  sortState?: Signal<DataTableSortState | null>;
  className?: string;
  tableClassName?: string;
  headerCellClassName?: string;
  cellClassName?: string;
  rowClassName?: string;
}

/**
 * Generic zero-dependency native DataTable with `scope="col"`, sortable `aria-sort`
 * headers, keyed `<For>` row reconciliation, and empty state fallback.
 */
export function DataTable<T>(props: DataTableProps<T>): ViewChild {
  const internalSort = signal<DataTableSortState | null>(null);
  const sortSig = props.sortState ?? internalSort;
  const cols = Array.isArray(props.columns) ? props.columns : [];

  const getSortedRows = (): T[] => {
    const raw = readReactive(props.rows);
    const list = Array.isArray(raw) ? raw.slice() : [];
    const st = sortSig.get();
    if (!st) return list;
    const col = cols.find((c) => c.key === st.key && c.sortable);
    if (!col) return list;
    const readVal = (row: T): string | number => {
      if (col.sortValue) return col.sortValue(row);
      const rec = row as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, col.key)) return '';
      const v = rec[col.key];
      return typeof v === 'number' ? v : String(v ?? '');
    };
    list.sort((a, b) => {
      const va = readVal(a);
      const vb = readVal(b);
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        const aNaN = Number.isNaN(va);
        const bNaN = Number.isNaN(vb);
        if (aNaN && bNaN) return 0;
        if (aNaN) return 1;
        if (bNaN) return -1;
        cmp = va === vb ? 0 : va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb));
      }
      return st.dir === 'desc' ? -cmp : cmp;
    });
    return list;
  };

  const toggleSort = (key: string) => {
    const cur = sortSig.get();
    if (cur && cur.key === key) {
      sortSig.set({ key, dir: cur.dir === 'asc' ? 'desc' : 'asc' });
    } else {
      sortSig.set({ key, dir: 'asc' });
    }
  };

  return h(
    'div',
    { className: props.className },
    h(
      'table',
      {
        className: props.tableClassName,
        ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
      },
      props.caption ? h('caption', null, props.caption) : null,
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          cols.map((col) =>
            h(
              'th',
              {
                scope: 'col',
                className: col.className ?? props.headerCellClassName,
                ...(col.sortable
                  ? {
                      'aria-sort': () => {
                        const st = sortSig.get();
                        if (!st || st.key !== col.key) return 'none';
                        return st.dir === 'asc' ? 'ascending' : 'descending';
                      },
                    }
                  : {}),
              },
              col.sortable
                ? h(
                    'button',
                    {
                      type: 'button',
                      onClick: () => toggleSort(col.key),
                    },
                    () => {
                      const st = sortSig.get();
                      const arrow =
                        !st || st.key !== col.key ? '' : st.dir === 'asc' ? ' ▲' : ' ▼';
                      return `${col.header}${arrow}`;
                    }
                  )
                : col.header
            )
          )
        )
      ),
      h(
        'tbody',
        null,
        h(For<T>, {
          each: getSortedRows,
          keyFn: props.keyFn,
          fallback: h(
            'tr',
            null,
            h(
              'td',
              { colSpan: Math.max(1, cols.length), className: props.cellClassName },
              props.emptyText ?? 'No records.'
            )
          ),
          children: (row, idx) =>
            h(
              'tr',
              { className: props.rowClassName },
              cols.map((col) => {
                const cellVal = col.render
                  ? col.render(row, idx)
                  : Object.prototype.hasOwnProperty.call(row as object, col.key)
                    ? String((row as Record<string, unknown>)[col.key] ?? '')
                    : '';
                return h('td', { className: col.className ?? props.cellClassName }, cellVal);
              })
            ),
        })
      )
    )
  );
}

// ---------------------------------------------------------------------------
// DropdownMenu (WAI-ARIA 1.2 Menu Button)
// ---------------------------------------------------------------------------

export interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  onSelect?: () => void;
}

export interface DropdownMenuProps {
  label: string;
  items: MenuItem[];
  idPrefix?: string;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  itemClassName?: string;
  onSelect?: (id: string) => void;
}

/**
 * Accessible WAI-ARIA 1.2 DropdownMenu with keyboard Arrow/Home/End navigation,
 * disabled item skipping, Escape & outside-click dismissal, and focus restoration.
 */
export const DropdownMenu = defineComponent<DropdownMenuProps>(
  (props) => {
    const autoId = useId(props.idPrefix ?? 'vwf-menu');
    const menuId = `${autoId}-list`;
    const open = signal(false);
    let openFocusKey: 'Home' | 'End' = 'Home';
    const items = Array.isArray(props.items) ? props.items : [];
    const wrapperRef = createRef<HTMLElement>(null);
    const triggerRef = createRef<HTMLElement>(null);
    const menuRef = createRef<HTMLElement>(null);

    const closeMenu = (restoreFocus = false) => {
      open.set(false);
      openFocusKey = 'Home';
      if (restoreFocus && triggerRef.current && typeof triggerRef.current.focus === 'function') {
        triggerRef.current.focus();
      }
    };

    const focusItem = (idx: number) => {
      const targetItem = items[idx];
      if (!targetItem || !menuRef.current) return;
      const btn = menuRef.current.querySelector<HTMLElement>(
        `[data-vwf-menu-item="${escapeAttrSelector(targetItem.id)}"]`
      );
      btn?.focus?.();
    };

    const MenuSurface = defineComponent(
      () => {
        onMount(() => {
          if (typeof document === 'undefined') return;
          const initialKey = openFocusKey;
          openFocusKey = 'Home';
          const initialIdx = resolveNextEnabledIndex(items, -1, initialKey, 'vertical');
          const t =
            typeof window !== 'undefined' && initialIdx >= 0
              ? (window.setTimeout?.(() => focusItem(initialIdx), 0) ?? null)
              : null;

          const onDocMouseDown = (ev: MouseEvent) => {
            const target = ev.target as Node | null;
            if (wrapperRef.current && target && !containsSafe(wrapperRef.current, target)) {
              closeMenu(false);
            }
          };

          const onKeyDown = (ev: KeyboardEvent) => {
            if (ev.key === 'Escape') {
              ev.preventDefault?.();
              ev.stopPropagation?.();
              closeMenu(true);
              return;
            }
            if (
              ev.key !== 'ArrowDown' &&
              ev.key !== 'ArrowUp' &&
              ev.key !== 'Home' &&
              ev.key !== 'End'
            ) {
              return;
            }
            const active = document.activeElement as HTMLElement | null;
            const activeId = active?.getAttribute?.('data-vwf-menu-item') ?? '';
            const curIdx = items.findIndex((i) => i.id === activeId);
            const nextIdx = resolveNextEnabledIndex(items, curIdx, ev.key, 'vertical');
            if (nextIdx >= 0) {
              ev.preventDefault?.();
              focusItem(nextIdx);
            }
          };

          const menuEl = menuRef.current;
          document.addEventListener?.('mousedown', onDocMouseDown, true);
          menuEl?.addEventListener?.('keydown', onKeyDown);
          return () => {
            if (t !== null && typeof window !== 'undefined') window.clearTimeout?.(t);
            document.removeEventListener?.('mousedown', onDocMouseDown, true);
            menuEl?.removeEventListener?.('keydown', onKeyDown);
          };
        });

        return h(
          'div',
          {
            ref: menuRef,
            id: menuId,
            role: 'menu',
            'aria-label': props.label,
            className: props.menuClassName,
          },
          items.map((item) =>
            h(
              'button',
              {
                type: 'button',
                role: 'menuitem',
                'data-vwf-menu-item': item.id,
                disabled: item.disabled === true,
                className: props.itemClassName,
                onClick: () => {
                  if (item.disabled) return;
                  item.onSelect?.();
                  props.onSelect?.(item.id);
                  closeMenu(true);
                },
              },
              item.label
            )
          )
        );
      },
      { name: 'MenuSurface' }
    );

    return h(
      'div',
      { ref: wrapperRef, className: props.className },
      h(
        'button',
        {
          ref: triggerRef,
          type: 'button',
          'aria-haspopup': 'menu',
          'aria-expanded': () => (open.get() ? 'true' : 'false'),
          'aria-controls': menuId,
          className: props.triggerClassName,
          onClick: () => {
            openFocusKey = 'Home';
            open.set((v) => !v);
          },
          onKeyDown: (ev: KeyboardEvent) => {
            if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && !open.get()) {
              ev.preventDefault?.();
              openFocusKey = ev.key === 'ArrowUp' ? 'End' : 'Home';
              open.set(true);
            } else if (ev.key === 'Escape' && open.get()) {
              ev.preventDefault?.();
              ev.stopPropagation?.();
              closeMenu(true);
            }
          },
        },
        props.label
      ),
      h(Show, {
        when: () => open.get(),
        children: h(MenuSurface, null),
      })
    );
  },
  { name: 'DropdownMenu' }
);

// ---------------------------------------------------------------------------
// Alert (Dismissible Status / Error Callout)
// ---------------------------------------------------------------------------

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps {
  title?: string;
  description?: string;
  tone?: AlertTone;
  dismissible?: boolean;
  dismissLabel?: string;
  onDismiss?: () => void;
  className?: string;
  dismissClassName?: string;
  children?: ViewChild;
}

/**
 * Accessible alert/status callout (`role="alert"` for warning/error, `role="status"` otherwise).
 */
export const Alert = defineComponent<AlertProps>(
  (props) => {
    const visible = signal(true);
    const tone = props.tone ?? 'info';
    const assertive = tone === 'error' || tone === 'warning';
    return h(Show, {
      when: () => visible.get(),
      children: h(
        'div',
        {
          role: assertive ? 'alert' : 'status',
          'aria-live': assertive ? 'assertive' : 'polite',
          'data-tone': tone,
          className: props.className,
        },
        h(
          'div',
          null,
          props.title ? h('p', null, props.title) : null,
          props.description ? h('p', null, props.description) : null,
          props.children ?? null
        ),
        props.dismissible
          ? h(
              'button',
              {
                type: 'button',
                'aria-label': props.dismissLabel ?? `Dismiss ${props.title ?? 'alert'}`,
                className: props.dismissClassName,
                onClick: () => {
                  visible.set(false);
                  props.onDismiss?.();
                },
              },
              '×'
            )
          : null
      ),
    });
  },
  { name: 'Alert' }
);

// ---------------------------------------------------------------------------
// Skeleton (Accessible Loading Placeholder)
// ---------------------------------------------------------------------------

export interface SkeletonProps {
  lines?: number;
  label?: string;
  className?: string;
  lineClassName?: string;
}

/**
 * Accessible loading placeholder with bounded line count and screen-reader status text.
 */
export const Skeleton = defineComponent<SkeletonProps>(
  (props) => {
    const count =
      typeof props.lines === 'number' && Number.isFinite(props.lines)
        ? Math.min(20, Math.max(1, Math.floor(props.lines)))
        : 1;
    return h(
      'div',
      {
        role: 'status',
        'aria-busy': 'true',
        'aria-live': 'polite',
        className: props.className,
      },
      h(VisuallyHidden, null, props.label ?? 'Loading...'),
      Array.from({ length: count }, (_, idx) =>
        h('div', {
          'aria-hidden': 'true',
          className: props.lineClassName,
          style: count > 1 && idx === count - 1 ? 'width:70%' : 'width:100%',
        })
      )
    );
  },
  { name: 'Skeleton' }
);

// ---------------------------------------------------------------------------
// Tooltip (Hover / Focus / Escape Accessible Hint)
// ---------------------------------------------------------------------------

export interface TooltipProps {
  content: string;
  delayMs?: number;
  idPrefix?: string;
  className?: string;
  tooltipClassName?: string;
  children?: ViewChild;
}

/**
 * Accessible tooltip linked via `aria-describedby`, supporting hover, focus,
 * blur, Escape dismissal, and clamped delayed reveal with cleanup.
 */
export const Tooltip = defineComponent<TooltipProps>(
  (props) => {
    const tipId = `${useId(props.idPrefix ?? 'vwf-tip')}-bubble`;
    const open = signal(false);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const show = () => {
      clearTimer();
      const delay = clampTimerMs(props.delayMs, 0);
      if (delay === 0) {
        open.set(true);
      } else {
        timer = setTimeout(() => {
          timer = null;
          open.set(true);
        }, delay);
      }
    };
    const hide = () => {
      clearTimer();
      open.set(false);
    };
    onCleanup(clearTimer);

    return h(
      'span',
      {
        className: props.className,
        'aria-describedby': () => (open.get() ? tipId : undefined),
        onPointerEnter: show,
        onPointerLeave: hide,
        onFocusIn: show,
        onFocusOut: hide,
        onKeyDown: (ev: KeyboardEvent) => {
          if (ev.key === 'Escape' && (open.get() || timer !== null)) {
            ev.stopPropagation?.();
            hide();
          }
        },
      },
      props.children,
      h(Show, {
        when: () => open.get(),
        children: h(
          'span',
          {
            id: tipId,
            role: 'tooltip',
            className: props.tooltipClassName,
          },
          props.content
        ),
      })
    );
  },
  { name: 'Tooltip' }
);

// ---------------------------------------------------------------------------
// Drawer (Slide-Over Sheet built on Dialog + Portal)
// ---------------------------------------------------------------------------

export interface DrawerProps extends Omit<DialogProps, 'dataSide'> {
  side?: 'left' | 'right' | 'top' | 'bottom';
}

/**
 * Accessible slide-over Drawer delegating portal mounting, focus trapping,
 * Escape/backdrop dismissal, and focus restoration to `Dialog`.
 */
export const Drawer = defineComponent<DrawerProps>(
  (props) => {
    const side = props.side ?? 'right';
    return h(Dialog, {
      ...props,
      dataSide: side,
      closeLabel: props.closeLabel ?? 'Close drawer',
      idPrefix: props.idPrefix ?? 'vwf-drawer',
    });
  },
  { name: 'Drawer' }
);

// ---------------------------------------------------------------------------
// Combobox (WAI-ARIA 1.2 Searchable Single-Select)
// ---------------------------------------------------------------------------

export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/**
 * Pure literal case-insensitive filter for combobox options (no regex injection).
 */
export function filterComboboxOptions(
  options: ComboboxOption[],
  query: string
): ComboboxOption[] {
  if (!Array.isArray(options)) return [];
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return options;
  return options.filter((o) => String(o.label ?? '').toLowerCase().includes(q));
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value?: string | Signal<string>;
  placeholder?: string;
  ariaLabel?: string;
  emptyText?: string;
  idPrefix?: string;
  className?: string;
  inputClassName?: string;
  listboxClassName?: string;
  optionClassName?: string;
  activeOptionClassName?: string;
  inactiveOptionClassName?: string;
  onSelect?: (option: ComboboxOption) => void;
}

/**
 * Accessible WAI-ARIA 1.2 searchable single-select Combobox with Arrow/Home/End/Enter/Escape
 * keyboard navigation, `aria-activedescendant`, disabled-item skipping, and outside-click close.
 */
export const Combobox = defineComponent<ComboboxProps>(
  (props) => {
    const baseId = useId(props.idPrefix ?? 'vwf-cb');
    const listId = `${baseId}-list`;
    const allOptions = Array.isArray(props.options) ? props.options : [];
    const internalVal = signal('');
    const getVal = () =>
      props.value && isReadableSignal(props.value)
        ? props.value.get()
        : typeof props.value === 'string'
          ? props.value
          : internalVal.get();
    const initialLabel = allOptions.find((o) => o.value === getVal())?.label ?? '';
    const query = signal(initialLabel);
    const filtering = signal(false);
    const open = signal(false);
    const activeIdx = signal(-1);
    const wrapRef = createRef<HTMLElement>(null);

    const getFiltered = () =>
      filtering.get() ? filterComboboxOptions(allOptions, query.get()) : allOptions;
    const closePopup = () => {
      open.set(false);
      filtering.set(false);
      activeIdx.set(-1);
    };
    const selectOption = (opt: ComboboxOption) => {
      if (opt.disabled) return;
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(opt.value);
      } else if (typeof props.value !== 'string') {
        internalVal.set(opt.value);
      }
      query.set(opt.label);
      closePopup();
      props.onSelect?.(opt);
    };

    const optionIdByValue = new Map<string, number>();
    let nextOptionSeq = 0;
    const getOptionDomId = (value: string): string => {
      let seq = optionIdByValue.get(value);
      if (seq === undefined) {
        seq = nextOptionSeq++;
        optionIdByValue.set(value, seq);
      }
      return `${baseId}-opt-${seq}`;
    };

    onMount(() => {
      if (typeof document === 'undefined') return;
      const onDocClick = (ev: MouseEvent) => {
        const target = ev.target as Node | null;
        if (wrapRef.current && target && !containsSafe(wrapRef.current, target)) {
          closePopup();
        }
      };
      document.addEventListener?.('mousedown', onDocClick, true);
      return () => document.removeEventListener?.('mousedown', onDocClick, true);
    });

    const onKeyDown = (ev: KeyboardEvent) => {
      const filtered = getFiltered();
      if (ev.key === 'Escape') {
        if (open.get()) {
          ev.preventDefault?.();
          ev.stopPropagation?.();
        }
        closePopup();
        return;
      }
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Home' || ev.key === 'End') {
        ev.preventDefault?.();
        if (!open.get()) open.set(true);
        const navKey = activeIdx.get() < 0 && ev.key === 'ArrowUp' ? 'End' : ev.key;
        const next = resolveNextEnabledIndex(filtered, activeIdx.get(), navKey, 'vertical');
        if (next >= 0) activeIdx.set(next);
        return;
      }
      if (ev.key === 'Enter' && open.get()) {
        const picked = filtered[activeIdx.get()];
        if (picked && !picked.disabled) {
          ev.preventDefault?.();
          selectOption(picked);
        }
      }
    };

    return h(
      'div',
      { ref: wrapRef, className: props.className },
      h('input', {
        type: 'text',
        role: 'combobox',
        autocomplete: 'off',
        'aria-autocomplete': 'list',
        'aria-expanded': () => (open.get() ? 'true' : 'false'),
        'aria-controls': listId,
        'aria-label': props.ariaLabel ?? props.placeholder ?? 'Search options',
        'aria-activedescendant': () => {
          const idx = activeIdx.get();
          const opt = open.get() ? getFiltered()[idx] : undefined;
          return opt ? getOptionDomId(opt.value) : undefined;
        },
        placeholder: props.placeholder ?? 'Search...',
        value: () => query.get(),
        className: props.inputClassName,
        onFocus: () => {
          filtering.set(false);
          open.set(true);
        },
        onInput: (ev: Event) => {
          query.set(String((ev.target as HTMLInputElement | null)?.value ?? ''));
          filtering.set(true);
          open.set(true);
          activeIdx.set(-1);
        },
        onKeyDown,
      }),
      h(Show, {
        when: () => open.get(),
        children: h(
          'div',
          {
            id: listId,
            role: 'listbox',
            'aria-label': props.ariaLabel ?? 'Options',
            className: props.listboxClassName,
          },
          h(For<ComboboxOption>, {
            each: getFiltered,
            keyFn: (opt) => opt.value,
            fallback: h(
              'div',
              { role: 'status', className: props.optionClassName },
              props.emptyText ?? 'No matching options.'
            ),
            children: (opt) =>
              h(
                'button',
                {
                  id: getOptionDomId(opt.value),
                  type: 'button',
                  role: 'option',
                  disabled: opt.disabled === true,
                  'aria-selected': () => (getVal() === opt.value ? 'true' : 'false'),
                  className: () => {
                    const base = props.optionClassName ?? '';
                    const activeOpt = getFiltered()[activeIdx.get()];
                    const state =
                      activeOpt?.value === opt.value
                        ? (props.activeOptionClassName ?? '')
                        : (props.inactiveOptionClassName ?? '');
                    return state ? `${base} ${state}`.trim() : base;
                  },
                  onClick: () => selectOption(opt),
                },
                opt.label
              ),
          })
        ),
      })
    );
  },
  { name: 'Combobox' }
);

// ---------------------------------------------------------------------------
// Checkbox (Accessible Native Control)
// ---------------------------------------------------------------------------

export interface CheckboxProps {
  id?: string;
  name?: string;
  label: string;
  description?: string;
  checked?: boolean | Signal<boolean>;
  defaultChecked?: boolean;
  indeterminate?: boolean | Signal<boolean>;
  disabled?: boolean;
  required?: boolean;
  onChange?: (next: boolean) => void;
  className?: string;
  inputClassName?: string;
  labelClassName?: string;
  descriptionClassName?: string;
}

/**
 * Accessible native checkbox with `<label>` association, optional `description`
 * via `aria-describedby`, controlled/uncontrolled state, and `indeterminate` sync.
 */
export const Checkbox = defineComponent<CheckboxProps>(
  (props) => {
    const autoId = useId('vwf-chk');
    const id = props.id ?? autoId;
    const descId = `${id}-desc`;
    const internal = signal(Boolean(props.defaultChecked));
    const inputRef = createRef<HTMLInputElement>(null);

    const isChecked = (): boolean => {
      if (props.checked && isReadableSignal(props.checked)) return Boolean(props.checked.get());
      if (typeof props.checked === 'boolean') return props.checked;
      return internal.get();
    };

    onMount(() => {
      if (props.indeterminate === undefined) return;
      const stop = effect(() => {
        if (!inputRef.current) return;
        inputRef.current.indeterminate = Boolean(readReactive(props.indeterminate!));
      });
      onCleanup(stop);
    });

    return h(
      'div',
      { className: props.className },
      h(
        'label',
        { for: id, className: props.labelClassName },
        h('input', {
          ref: inputRef,
          id,
          type: 'checkbox',
          name: props.name,
          checked: isChecked,
          disabled: props.disabled === true,
          required: props.required === true,
          ...(props.description ? { 'aria-describedby': descId } : {}),
          className: props.inputClassName,
          onChange: (ev: Event) => {
            if (props.disabled) return;
            const next = Boolean((ev.target as HTMLInputElement | null)?.checked ?? !isChecked());
            if (props.checked && isReadableSignal(props.checked)) {
              props.checked.set(next);
            } else if (typeof props.checked !== 'boolean') {
              internal.set(next);
            }
            props.onChange?.(next);
          },
        }),
        ' ',
        props.label
      ),
      props.description ? h('p', { id: descId, className: props.descriptionClassName }, props.description) : null
    );
  },
  { name: 'Checkbox' }
);

// ---------------------------------------------------------------------------
// RadioGroup (Semantic fieldset/legend Native Radio Control)
// ---------------------------------------------------------------------------

export interface RadioOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  legend: string;
  options: RadioOption[];
  name?: string;
  value?: string | Signal<string>;
  defaultValue?: string;
  description?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
  className?: string;
  legendClassName?: string;
  listClassName?: string;
  optionClassName?: string;
  inputClassName?: string;
  descriptionClassName?: string;
}

/**
 * Semantic accessible radio group (`<fieldset>` + `<legend>`) sharing a unique `name`.
 */
export const RadioGroup = defineComponent<RadioGroupProps>(
  (props) => {
    const groupId = useId('vwf-rg');
    const name = props.name ?? groupId;
    const descId = `${groupId}-desc`;
    const internal = signal(props.defaultValue ?? '');
    const opts = Array.isArray(props.options) ? props.options : [];

    const getVal = (): string => {
      if (props.value && isReadableSignal(props.value)) return props.value.get();
      if (typeof props.value === 'string') return props.value;
      return internal.get();
    };

    return h(
      'fieldset',
      {
        className: props.className,
        ...(props.description ? { 'aria-describedby': descId } : {}),
        ...(props.disabled ? { disabled: true } : {}),
      },
      h('legend', { className: props.legendClassName }, props.legend),
      props.description ? h('p', { id: descId, className: props.descriptionClassName }, props.description) : null,
      h(
        'div',
        { className: props.listClassName },
        opts.map((opt, idx) => {
          const optId = `${groupId}-opt-${idx}`;
          const optDisabled = props.disabled === true || opt.disabled === true;
          return h(
            'label',
            { for: optId, className: props.optionClassName },
            h('input', {
              id: optId,
              type: 'radio',
              name,
              value: opt.value,
              checked: () => getVal() === opt.value,
              disabled: optDisabled,
              className: props.inputClassName,
              onChange: () => {
                if (optDisabled) return;
                if (props.value && isReadableSignal(props.value)) {
                  props.value.set(opt.value);
                } else if (typeof props.value !== 'string') {
                  internal.set(opt.value);
                }
                props.onChange?.(opt.value);
              },
            }),
            ' ',
            opt.label
          );
        })
      )
    );
  },
  { name: 'RadioGroup' }
);

// ---------------------------------------------------------------------------
// Select (Accessible Native Select with Error Association)
// ---------------------------------------------------------------------------

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  name?: string;
  label: string;
  options: SelectOption[];
  value?: string | Signal<string>;
  defaultValue?: string;
  placeholder?: string;
  error?: string | Signal<string>;
  disabled?: boolean;
  required?: boolean;
  onChange?: (value: string) => void;
  className?: string;
  labelClassName?: string;
  selectClassName?: string;
  errorClassName?: string;
}

/**
 * Accessible native `<select>` with explicit `<label for>`, optional placeholder,
 * and `aria-invalid` / `aria-describedby` error association.
 */
export const Select = defineComponent<SelectProps>(
  (props) => {
    const autoId = useId('vwf-sel');
    const id = props.id ?? autoId;
    const errId = `${id}-err`;
    const internal = signal(props.defaultValue ?? '');
    const opts = Array.isArray(props.options) ? props.options : [];

    const getVal = (): string => {
      if (props.value && isReadableSignal(props.value)) return props.value.get();
      if (typeof props.value === 'string') return props.value;
      return internal.get();
    };
    const getErr = (): string => {
      if (props.error && isReadableSignal(props.error)) return props.error.get();
      return typeof props.error === 'string' ? props.error : '';
    };

    return h(
      'div',
      { className: props.className },
      h('label', { for: id, className: props.labelClassName }, props.label),
      h(
        'select',
        {
          id,
          name: props.name,
          value: getVal,
          disabled: props.disabled === true,
          required: props.required === true,
          'aria-invalid': () => (getErr() ? 'true' : undefined),
          'aria-describedby': () => (getErr() ? errId : undefined),
          className: props.selectClassName,
          onChange: (ev: Event) => {
            if (props.disabled) return;
            const next = String((ev.target as HTMLSelectElement | null)?.value ?? '');
            if (props.value && isReadableSignal(props.value)) {
              props.value.set(next);
            } else if (typeof props.value !== 'string') {
              internal.set(next);
            }
            props.onChange?.(next);
          },
        },
        props.placeholder ? h('option', { value: '', disabled: props.required === true }, props.placeholder) : null,
        opts.map((opt) =>
          h(
            'option',
            {
              value: opt.value,
              disabled: opt.disabled === true,
              selected: () => getVal() === opt.value,
            },
            opt.label
          )
        )
      ),
      h(Show, {
        when: () => Boolean(getErr()),
        children: h('p', { id: errId, role: 'alert', className: props.errorClassName }, () => getErr()),
      })
    );
  },
  { name: 'Select' }
);



