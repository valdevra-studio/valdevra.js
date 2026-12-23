import { signal, type Signal } from './signals.ts';
import {
  createRef,
  defineComponent,
  For,
  h,
  onCleanup,
  onMount,
  Show,
  useId,
  type ViewChild,
} from './view.ts';
import { Dialog } from './viewComponents.ts';

function isReadableSignal<T>(value: T | Signal<T> | (() => T)): value is Signal<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Signal<T>).get === 'function'
  );
}

function readSource<T>(src: T | { get: () => T } | (() => T)): T {
  if (typeof src === 'function') return (src as () => T)();
  if (typeof src === 'object' && src !== null && 'get' in src && typeof (src as { get: unknown }).get === 'function') {
    return (src as { get: () => T }).get();
  }
  return src as T;
}

const SAFE_RASTER_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=]+$/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

function sanitizeAvatarSrc(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return undefined;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.startsWith('\\')) {
    return undefined;
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed;
  }
  if (SAFE_RASTER_DATA_IMAGE_RE.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
    return undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Badge
// ---------------------------------------------------------------------------

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  dotClassName?: string;
  ariaLabel?: string;
  children?: ViewChild;
}

/**
 * Lightweight inline status or count indicator.
 */
export const Badge = defineComponent<BadgeProps>(
  (props) => {
    const tone = props.tone ?? 'neutral';
    return h(
      'span',
      {
        'data-vwf-badge': tone,
        'aria-label': props.ariaLabel,
        className: props.className,
      },
      props.dot ? h('span', { 'aria-hidden': 'true', className: props.dotClassName }) : null,
      props.children
    );
  },
  { name: 'Badge' }
);

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

export interface CardProps {
  as?: 'section' | 'article' | 'div';
  header?: ViewChild;
  footer?: ViewChild;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  children?: ViewChild;
}

/**
 * Semantic surface container with optional header and footer slots.
 */
export const Card = defineComponent<CardProps>(
  (props) => {
    const tag = props.as ?? 'section';
    return h(
      tag,
      {
        'data-vwf-card': '',
        'aria-label': props.ariaLabel,
        'aria-labelledby': props.ariaLabelledBy,
        className: props.className,
      },
      props.header !== undefined && props.header !== null
        ? h('div', { className: props.headerClassName }, props.header)
        : null,
      h('div', { className: props.bodyClassName }, props.children),
      props.footer !== undefined && props.footer !== null
        ? h('div', { className: props.footerClassName }, props.footer)
        : null
    );
  },
  { name: 'Card' }
);

// ---------------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------------

export type AvatarStatus = 'online' | 'away' | 'busy' | 'offline';

export interface AvatarProps {
  name: string;
  src?: string;
  alt?: string;
  status?: AvatarStatus;
  statusLabel?: string;
  className?: string;
  imgClassName?: string;
  fallbackClassName?: string;
  statusClassName?: string;
}

/**
 * Pure helper extracting 1–2 uppercase initials from a display name.
 */
export function computeAvatarInitials(name: string, maxChars = 2): string {
  const limit = Number.isFinite(maxChars) ? Math.max(1, Math.min(3, Math.floor(maxChars))) : 2;
  const cleaned = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!cleaned) return '?';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, limit).join('').toUpperCase();
  }
  const letters = [
    Array.from(parts[0])[0] ?? '',
    ...parts.slice(1).map((p) => Array.from(p)[0] ?? ''),
  ].filter(Boolean);
  return letters.slice(0, limit).join('').toUpperCase();
}

/**
 * Accessible avatar supporting safe image URLs, initials fallback, and presence status.
 */
export const Avatar = defineComponent<AvatarProps>(
  (props) => {
    const safeSrc = sanitizeAvatarSrc(props.src);
    const imgFailed = signal(false);
    const initials = computeAvatarInitials(props.name);
    const label = props.alt ?? props.name;
    const statusText = props.status
      ? props.statusLabel ?? `${props.name} (${props.status})`
      : undefined;

    return h(
      'span',
      {
        'data-vwf-avatar': props.status ?? 'default',
        className: props.className,
        role: safeSrc ? undefined : 'img',
        'aria-label': safeSrc ? undefined : label,
      },
      h(Show, {
        when: () => Boolean(safeSrc) && !imgFailed.get(),
        fallback: h(
          'span',
          { 'aria-hidden': 'true', className: props.fallbackClassName },
          initials
        ),
        children: h('img', {
          src: safeSrc,
          alt: label,
          className: props.imgClassName,
          onError: () => imgFailed.set(true),
        }),
      }),
      props.status
        ? h('span', {
            'data-vwf-avatar-status': props.status,
            role: 'img',
            'aria-label': statusText,
            className: props.statusClassName,
          })
        : null
    );
  },
  { name: 'Avatar' }
);

// ---------------------------------------------------------------------------
// Textarea
// ---------------------------------------------------------------------------

export interface TextareaProps {
  label: string;
  id?: string;
  name?: string;
  value?: string | Signal<string>;
  defaultValue?: string;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  showCount?: boolean;
  description?: string;
  error?: string | Signal<string>;
  disabled?: boolean;
  required?: boolean;
  readOnly?: boolean;
  className?: string;
  labelClassName?: string;
  textareaClassName?: string;
  metaClassName?: string;
  descriptionClassName?: string;
  countClassName?: string;
  errorClassName?: string;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
}

/**
 * Accessible multi-line textarea with optional description, error alert, and live character counter.
 */
export const Textarea = defineComponent<TextareaProps>(
  (props) => {
    const autoId = useId('vwf-ta');
    const id = props.id ?? autoId;
    const descId = `${id}-desc`;
    const errId = `${id}-err`;
    const internal = signal(props.defaultValue ?? '');
    const maxLen =
      typeof props.maxLength === 'number' && Number.isFinite(props.maxLength) && props.maxLength > 0
        ? Math.floor(props.maxLength)
        : undefined;
    const rows =
      typeof props.rows === 'number' && Number.isFinite(props.rows) && props.rows >= 1
        ? Math.floor(props.rows)
        : 3;

    const getVal = (): string => {
      if (props.value && isReadableSignal(props.value)) return props.value.get();
      if (typeof props.value === 'string') return props.value;
      return internal.get();
    };
    const getErr = (): string => {
      if (props.error && isReadableSignal(props.error)) return props.error.get();
      return typeof props.error === 'string' ? props.error : '';
    };
    const getDescribedBy = (): string | undefined => {
      const ids: string[] = [];
      if (props.description) ids.push(descId);
      if (getErr()) ids.push(errId);
      return ids.length > 0 ? ids.join(' ') : undefined;
    };
    const commit = (next: string, kind: 'input' | 'change') => {
      if (props.disabled || props.readOnly) return;
      const clamped = maxLen !== undefined ? next.slice(0, maxLen) : next;
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(clamped);
      } else if (typeof props.value !== 'string') {
        internal.set(clamped);
      }
      if (kind === 'input') props.onInput?.(clamped);
      else props.onChange?.(clamped);
    };

    return h(
      'div',
      { className: props.className },
      h(
        'div',
        { className: props.metaClassName },
        h('label', { for: id, className: props.labelClassName }, props.label),
        props.showCount
          ? h(
              'span',
              { 'aria-live': 'polite', className: props.countClassName },
              () => {
                const len = getVal().length;
                return maxLen !== undefined ? `${len}/${maxLen}` : `${len}`;
              }
            )
          : null
      ),
      h('textarea', {
        id,
        name: props.name,
        rows,
        maxLength: maxLen,
        placeholder: props.placeholder,
        value: getVal,
        disabled: props.disabled === true,
        required: props.required === true,
        readOnly: props.readOnly === true,
        'aria-invalid': () => (getErr() ? 'true' : undefined),
        'aria-describedby': getDescribedBy,
        className: props.textareaClassName,
        onInput: (ev: Event) =>
          commit(String((ev.target as HTMLTextAreaElement | null)?.value ?? ''), 'input'),
        onChange: (ev: Event) =>
          commit(String((ev.target as HTMLTextAreaElement | null)?.value ?? ''), 'change'),
      }),
      props.description
        ? h('p', { id: descId, className: props.descriptionClassName }, props.description)
        : null,
      h(Show, {
        when: () => Boolean(getErr()),
        children: h('p', { id: errId, role: 'alert', className: props.errorClassName }, () =>
          getErr()
        ),
      })
    );
  },
  { name: 'Textarea' }
);

// ---------------------------------------------------------------------------
// Slider
// ---------------------------------------------------------------------------

/**
 * Pure helper clamping and step-snapping a numeric slider value safely.
 */
export function clampSliderValue(
  raw: number,
  min = 0,
  max = 100,
  step = 1
): number {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : safeMin;
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const safeRaw = Number.isFinite(raw) ? raw : safeMin;
  const clamped = Math.min(safeMax, Math.max(safeMin, safeRaw));
  const steps = Math.round((clamped - safeMin) / safeStep);
  const snapped = safeMin + steps * safeStep;
  const decimals = Math.max(0, (String(safeStep).split('.')[1] ?? '').length);
  return Math.min(safeMax, Math.max(safeMin, Number(snapped.toFixed(decimals))));
}

export interface SliderProps {
  label: string;
  id?: string;
  name?: string;
  value?: number | Signal<number>;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  description?: string;
  showValue?: boolean;
  formatValue?: (val: number) => string;
  ariaValueText?: (val: number) => string;
  className?: string;
  headerClassName?: string;
  labelClassName?: string;
  outputClassName?: string;
  inputClassName?: string;
  descriptionClassName?: string;
  onInput?: (value: number) => void;
  onChange?: (value: number) => void;
}

/**
 * Accessible native range slider with step-clamped numeric readout (<output>).
 */
export const Slider = defineComponent<SliderProps>(
  (props) => {
    const autoId = useId('vwf-slider');
    const id = props.id ?? autoId;
    const descId = `${id}-desc`;
    const min = props.min ?? 0;
    const max = props.max ?? 100;
    const step = props.step ?? 1;
    const internal = signal(clampSliderValue(props.defaultValue ?? min, min, max, step));

    const getVal = (): number => {
      if (props.value && isReadableSignal(props.value)) {
        return clampSliderValue(props.value.get(), min, max, step);
      }
      if (typeof props.value === 'number') return clampSliderValue(props.value, min, max, step);
      return internal.get();
    };
    const commit = (raw: string, kind: 'input' | 'change') => {
      if (props.disabled) return;
      const next = clampSliderValue(Number(raw), min, max, step);
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(next);
      } else if (typeof props.value !== 'number') {
        internal.set(next);
      }
      if (kind === 'input') props.onInput?.(next);
      else props.onChange?.(next);
    };
    const format = (v: number): string => (props.formatValue ? props.formatValue(v) : String(v));

    return h(
      'div',
      { className: props.className },
      h(
        'div',
        { className: props.headerClassName },
        h('label', { for: id, className: props.labelClassName }, props.label),
        props.showValue !== false
          ? h('output', { for: id, className: props.outputClassName }, () => format(getVal()))
          : null
      ),
      h('input', {
        id,
        name: props.name,
        type: 'range',
        min,
        max,
        step,
        value: () => String(getVal()),
        disabled: props.disabled === true,
        'aria-describedby': props.description ? descId : undefined,
        'aria-valuetext': props.ariaValueText ? () => props.ariaValueText!(getVal()) : undefined,
        className: props.inputClassName,
        onInput: (ev: Event) =>
          commit(String((ev.target as HTMLInputElement | null)?.value ?? min), 'input'),
        onChange: (ev: Event) =>
          commit(String((ev.target as HTMLInputElement | null)?.value ?? min), 'change'),
      }),
      props.description
        ? h('p', { id: descId, className: props.descriptionClassName }, props.description)
        : null
    );
  },
  { name: 'Slider' }
);

// ---------------------------------------------------------------------------
// Popover
// ---------------------------------------------------------------------------

export type PopoverPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

export interface PopoverProps {
  triggerLabel: string;
  triggerAriaLabel?: string;
  open?: Signal<boolean>;
  defaultOpen?: boolean;
  placement?: PopoverPlacement;
  role?: 'dialog' | 'region';
  ariaLabel?: string;
  closeOnEscape?: boolean;
  closeOnOutsideClick?: boolean;
  className?: string;
  triggerClassName?: string;
  panelClassName?: string;
  onOpenChange?: (open: boolean) => void;
  children?: ViewChild;
}

/**
 * Accessible click-triggered popover with Escape focus restoration and outside-click dismissal.
 */
export const Popover = defineComponent<PopoverProps>(
  (props) => {
    const autoId = useId('vwf-pop');
    const panelId = `${autoId}-panel`;
    const rootRef = createRef<HTMLElement>();
    const triggerRef = createRef<HTMLButtonElement>();
    const internalOpen = signal(props.defaultOpen === true);
    const openSig = props.open ?? internalOpen;
    const placement = props.placement ?? 'bottom-start';
    const closeOnEscape = props.closeOnEscape !== false;
    const closeOnOutsideClick = props.closeOnOutsideClick !== false;

    const setOpen = (next: boolean, restoreFocus = false) => {
      if (openSig.get() === next) return;
      openSig.set(next);
      props.onOpenChange?.(next);
      if (!next && restoreFocus) {
        triggerRef.current?.focus?.();
      }
    };

    onMount(() => {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
        return;
      }
      const onKeyDown = (ev: Event) => {
        if (!closeOnEscape || !openSig.get()) return;
        if ((ev as KeyboardEvent).key !== 'Escape') return;
        const active = typeof document !== 'undefined' ? (document.activeElement as Node | null) : null;
        const root = rootRef.current;
        if (
          active &&
          active !== document.body &&
          active !== document.documentElement &&
          root &&
          typeof root.contains === 'function' &&
          !root.contains(active)
        ) {
          return;
        }
        ev.stopPropagation?.();
        setOpen(false, true);
      };
      const onPointerDown = (ev: Event) => {
        if (!closeOnOutsideClick || !openSig.get()) return;
        const target = (ev as MouseEvent).target as Node | null;
        const root = rootRef.current;
        if (root && target && typeof root.contains === 'function' && !root.contains(target)) {
          setOpen(false, false);
        }
      };
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('pointerdown', onPointerDown);
      onCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('pointerdown', onPointerDown);
      });
    });

    return h(
      'div',
      {
        ref: rootRef,
        'data-vwf-popover': placement,
        className: props.className,
      },
      h(
        'button',
        {
          ref: triggerRef,
          type: 'button',
          'aria-expanded': () => (openSig.get() ? 'true' : 'false'),
          'aria-controls': panelId,
          'aria-haspopup': props.role ?? 'dialog',
          'aria-label': props.triggerAriaLabel,
          className: props.triggerClassName,
          onClick: () => setOpen(!openSig.get(), false),
        },
        props.triggerLabel
      ),
      h(Show, {
        when: () => openSig.get(),
        children: h(
          'div',
          {
            id: panelId,
            role: props.role ?? 'dialog',
            'aria-label': props.ariaLabel ?? props.triggerLabel,
            'data-placement': placement,
            className: props.panelClassName,
          },
          props.children
        ),
      })
    );
  },
  { name: 'Popover' }
);

// ---------------------------------------------------------------------------
// Separator
// ---------------------------------------------------------------------------

export interface SeparatorProps {
  orientation?: 'horizontal' | 'vertical';
  decorative?: boolean;
  className?: string;
}

/**
 * Semantic horizontal or vertical divider.
 */
export const Separator = defineComponent<SeparatorProps>(
  (props) => {
    const orientation = props.orientation === 'vertical' ? 'vertical' : 'horizontal';
    const decorative = props.decorative === true;
    return h('div', {
      role: decorative ? 'none' : 'separator',
      'aria-orientation': decorative ? undefined : orientation,
      'aria-hidden': decorative ? 'true' : undefined,
      'data-vwf-separator': orientation,
      className: props.className,
    });
  },
  { name: 'Separator' }
);

// ---------------------------------------------------------------------------
// Collapsible
// ---------------------------------------------------------------------------

export interface CollapsibleProps {
  triggerLabel: string;
  open?: Signal<boolean>;
  defaultOpen?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  triggerClassName?: string;
  panelClassName?: string;
  onOpenChange?: (open: boolean) => void;
  children?: ViewChild;
}

/**
 * Single-panel accessible disclosure with controlled/uncontrolled signal state.
 */
export const Collapsible = defineComponent<CollapsibleProps>(
  (props) => {
    const autoId = useId('vwf-col');
    const panelId = `${props.id ?? autoId}-panel`;
    const internalOpen = signal(props.defaultOpen === true);
    const openSig = props.open ?? internalOpen;

    return h(
      'div',
      {
        'data-vwf-collapsible': () => (openSig.get() ? 'open' : 'closed'),
        className: props.className,
      },
      h(
        'button',
        {
          type: 'button',
          disabled: props.disabled === true,
          'aria-expanded': () => (openSig.get() ? 'true' : 'false'),
          'aria-controls': panelId,
          className: props.triggerClassName,
          onClick: () => {
            if (props.disabled) return;
            const next = !openSig.get();
            openSig.set(next);
            props.onOpenChange?.(next);
          },
        },
        props.triggerLabel
      ),
      h(Show, {
        when: () => openSig.get(),
        children: h('div', { id: panelId, className: props.panelClassName }, props.children),
      })
    );
  },
  { name: 'Collapsible' }
);

// ---------------------------------------------------------------------------
// NumberInput
// ---------------------------------------------------------------------------

/**
 * Pure helper clamping and step-snapping a numeric stepper value safely.
 */
export function clampNumberInputValue(
  raw: number,
  min?: number,
  max?: number,
  step = 1
): number {
  const safeMin = typeof min === 'number' && Number.isFinite(min) ? min : -Number.MAX_SAFE_INTEGER;
  const safeMax =
    typeof max === 'number' && Number.isFinite(max) && max >= safeMin ? max : Number.MAX_SAFE_INTEGER;
  const safeStep = typeof step === 'number' && Number.isFinite(step) && step > 0 ? step : 1;
  const safeRaw = Number.isFinite(raw) ? raw : safeMin > -Number.MAX_SAFE_INTEGER ? safeMin : 0;
  const clamped = Math.min(safeMax, Math.max(safeMin, safeRaw));
  const decimals = Math.max(0, (String(safeStep).split('.')[1] ?? '').length);
  return Math.min(safeMax, Math.max(safeMin, Number(clamped.toFixed(decimals))));
}

export interface NumberInputProps {
  label: string;
  id?: string;
  name?: string;
  value?: number | Signal<number>;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  readOnly?: boolean;
  decrementLabel?: string;
  incrementLabel?: string;
  className?: string;
  labelClassName?: string;
  controlClassName?: string;
  buttonClassName?: string;
  inputClassName?: string;
  onChange?: (value: number) => void;
}

/**
 * Accessible numeric stepper with increment/decrement controls and Arrow/Home/End keyboard handling.
 */
export const NumberInput = defineComponent<NumberInputProps>(
  (props) => {
    const autoId = useId('vwf-num');
    const id = props.id ?? autoId;
    const min = props.min;
    const max = props.max;
    const step = props.step ?? 1;
    const internal = signal(clampNumberInputValue(props.defaultValue ?? min ?? 0, min, max, step));

    const getVal = (): number => {
      if (props.value && isReadableSignal(props.value)) {
        return clampNumberInputValue(props.value.get(), min, max, step);
      }
      if (typeof props.value === 'number') return clampNumberInputValue(props.value, min, max, step);
      return internal.get();
    };
    const commit = (nextRaw: number) => {
      if (props.disabled || props.readOnly) return;
      const next = clampNumberInputValue(nextRaw, min, max, step);
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(next);
      } else if (typeof props.value !== 'number') {
        internal.set(next);
      }
      props.onChange?.(next);
    };

    return h(
      'div',
      { className: props.className },
      h('label', { for: id, className: props.labelClassName }, props.label),
      h(
        'div',
        { className: props.controlClassName },
        h(
          'button',
          {
            type: 'button',
            'aria-label': props.decrementLabel ?? `Decrease ${props.label}`,
            disabled: () => props.disabled === true || (min !== undefined && getVal() <= min),
            className: props.buttonClassName,
            onClick: () => commit(getVal() - step),
          },
          '−'
        ),
        h('input', {
          id,
          name: props.name,
          type: 'number',
          min,
          max,
          step,
          value: () => String(getVal()),
          disabled: props.disabled === true,
          readOnly: props.readOnly === true,
          className: props.inputClassName,
          onChange: (ev: Event) =>
            commit(Number((ev.target as HTMLInputElement | null)?.value ?? getVal())),
          onKeyDown: (ev: Event) => {
            if (props.disabled || props.readOnly) return;
            const key = (ev as KeyboardEvent).key;
            if (key === 'ArrowUp') {
              ev.preventDefault?.();
              commit(getVal() + step);
            } else if (key === 'ArrowDown') {
              ev.preventDefault?.();
              commit(getVal() - step);
            } else if (key === 'Home' && min !== undefined) {
              ev.preventDefault?.();
              commit(min);
            } else if (key === 'End' && max !== undefined) {
              ev.preventDefault?.();
              commit(max);
            }
          },
        }),
        h(
          'button',
          {
            type: 'button',
            'aria-label': props.incrementLabel ?? `Increase ${props.label}`,
            disabled: () => props.disabled === true || (max !== undefined && getVal() >= max),
            className: props.buttonClassName,
            onClick: () => commit(getVal() + step),
          },
          '+'
        )
      )
    );
  },
  { name: 'NumberInput' }
);

// ---------------------------------------------------------------------------
// TagInput
// ---------------------------------------------------------------------------

/**
 * Pure helper trimming and validating a candidate tag token.
 */
export function normalizeTag(raw: string, maxLength = 32): string {
  if (typeof raw !== 'string') return '';
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 32;
  return raw.trim().replace(/\s+/g, ' ').slice(0, limit);
}

export interface TagInputProps {
  label: string;
  id?: string;
  tags?: string[] | Signal<string[]>;
  defaultTags?: string[];
  placeholder?: string;
  maxTags?: number;
  maxTagLength?: number;
  disabled?: boolean;
  className?: string;
  labelClassName?: string;
  containerClassName?: string;
  tagClassName?: string;
  removeButtonClassName?: string;
  inputClassName?: string;
  onChange?: (tags: string[]) => void;
}

/**
 * Accessible multi-value tag input supporting Enter/comma add, Backspace pop, and per-tag removal.
 */
export const TagInput = defineComponent<TagInputProps>(
  (props) => {
    const autoId = useId('vwf-tags');
    const id = props.id ?? autoId;
    const internal = signal<string[]>(Array.isArray(props.defaultTags) ? [...props.defaultTags] : []);
    const draft = signal('');
    const maxTags =
      typeof props.maxTags === 'number' && Number.isFinite(props.maxTags) && props.maxTags > 0
        ? Math.floor(props.maxTags)
        : 20;

    const getTags = (): string[] => {
      if (props.tags && isReadableSignal(props.tags)) return props.tags.get();
      if (Array.isArray(props.tags)) return props.tags;
      return internal.get();
    };
    const setTags = (next: string[]) => {
      if (props.tags && isReadableSignal(props.tags)) {
        props.tags.set(next);
      } else if (!Array.isArray(props.tags)) {
        internal.set(next);
      }
      props.onChange?.(next);
    };
    const addTag = (raw: string) => {
      if (props.disabled) return;
      const clean = normalizeTag(raw, props.maxTagLength ?? 32);
      if (!clean) return;
      const current = getTags();
      if (current.length >= maxTags) return;
      const exists = current.some((t) => t.toLowerCase() === clean.toLowerCase());
      if (exists) {
        draft.set('');
        return;
      }
      setTags([...current, clean]);
      draft.set('');
    };
    const removeTag = (target: string) => {
      if (props.disabled) return;
      setTags(getTags().filter((t) => t !== target));
    };

    return h(
      'div',
      { className: props.className },
      h('label', { for: id, className: props.labelClassName }, props.label),
      h(
        'div',
        { className: props.containerClassName },
        () =>
          getTags().map((tag) =>
            h(
              'span',
              { 'data-vwf-tag': tag, className: props.tagClassName },
              h('span', null, tag),
              h(
                'button',
                {
                  type: 'button',
                  disabled: props.disabled === true,
                  'aria-label': `Remove ${tag}`,
                  className: props.removeButtonClassName,
                  onClick: () => removeTag(tag),
                },
                '×'
              )
            )
          ),
        h('input', {
          id,
          type: 'text',
          value: () => draft.get(),
          placeholder: props.placeholder,
          disabled: () => props.disabled === true || getTags().length >= maxTags,
          className: props.inputClassName,
          onInput: (ev: Event) => {
            if (props.disabled) return;
            const raw = String((ev.target as HTMLInputElement | null)?.value ?? '');
            if (raw.includes(',')) {
              const parts = raw.split(',');
              for (const p of parts.slice(0, -1)) addTag(p);
              draft.set(parts[parts.length - 1] ?? '');
            } else {
              draft.set(raw);
            }
          },
          onKeyDown: (ev: Event) => {
            if (props.disabled) return;
            const key = (ev as KeyboardEvent).key;
            if (key === 'Enter') {
              ev.preventDefault?.();
              addTag(draft.get());
            } else if (key === 'Backspace' && draft.get() === '') {
              const current = getTags();
              if (current.length > 0) {
                setTags(current.slice(0, -1));
              }
            }
          },
        })
      )
    );
  },
  { name: 'TagInput' }
);

// ---------------------------------------------------------------------------
// Stepper
// ---------------------------------------------------------------------------

export interface StepperStep {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface StepperProps {
  steps: StepperStep[];
  activeIndex: number | Signal<number>;
  ariaLabel?: string;
  allowClick?: boolean;
  onStepSelect?: (index: number) => void;
  className?: string;
  listClassName?: string;
  stepClassName?: string;
  activeStepClassName?: string;
  completedStepClassName?: string;
  upcomingStepClassName?: string;
}

/**
 * Accessible multi-step workflow indicator with aria-current="step" and optional step selection.
 */
export const Stepper = defineComponent<StepperProps>(
  (props) => {
    const steps = Array.isArray(props.steps) ? props.steps : [];
    const getActive = (): number => {
      const raw =
        props.activeIndex && isReadableSignal(props.activeIndex)
          ? props.activeIndex.get()
          : typeof props.activeIndex === 'number'
            ? props.activeIndex
            : 0;
      if (!Number.isFinite(raw) || steps.length === 0) return 0;
      return Math.min(steps.length - 1, Math.max(0, Math.floor(raw)));
    };

    return h(
      'nav',
      { 'aria-label': props.ariaLabel ?? 'Progress steps', className: props.className },
      h(
        'ol',
        { className: props.listClassName },
        steps.map((step, idx) => {
          const getState = (): 'completed' | 'active' | 'upcoming' => {
            const cur = getActive();
            if (idx < cur) return 'completed';
            if (idx === cur) return 'active';
            return 'upcoming';
          };
          const getCls = (): string => {
            const state = getState();
            const stateCls =
              state === 'active'
                ? props.activeStepClassName
                : state === 'completed'
                  ? props.completedStepClassName
                  : props.upcomingStepClassName;
            return [props.stepClassName, stateCls].filter(Boolean).join(' ');
          };
          return h(
            'li',
            {
              'data-vwf-step': step.id,
              'data-state': getState,
              'aria-current': () => (getState() === 'active' ? 'step' : undefined),
            },
            props.allowClick
              ? h(
                  'button',
                  {
                    type: 'button',
                    disabled: step.disabled === true,
                    className: getCls,
                    onClick: () => {
                      if (step.disabled) return;
                      if (props.activeIndex && isReadableSignal(props.activeIndex)) {
                        props.activeIndex.set(idx);
                      }
                      props.onStepSelect?.(idx);
                    },
                  },
                  `${idx + 1}. ${step.label}`
                )
              : h('span', { className: getCls }, `${idx + 1}. ${step.label}`)
          );
        })
      )
    );
  },
  { name: 'Stepper' }
);

// ---------------------------------------------------------------------------
// EmptyState
// ---------------------------------------------------------------------------

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ViewChild;
  actions?: ViewChild;
  headingTag?: 'h2' | 'h3' | 'h4' | 'p';
  live?: boolean;
  className?: string;
  iconClassName?: string;
  titleClassName?: string;
  descriptionClassName?: string;
  actionsClassName?: string;
}

/**
 * Semantic zero-data or empty-results state with optional icon, description, and action slot.
 */
export const EmptyState = defineComponent<EmptyStateProps>(
  (props) => {
    const headingTag = props.headingTag ?? 'h3';
    return h(
      'div',
      {
        'data-vwf-empty-state': '',
        role: props.live ? 'status' : undefined,
        'aria-live': props.live ? 'polite' : undefined,
        className: props.className,
      },
      props.icon !== undefined && props.icon !== null
        ? h('div', { 'aria-hidden': 'true', className: props.iconClassName }, props.icon)
        : null,
      h(headingTag, { className: props.titleClassName }, props.title),
      props.description
        ? h('p', { className: props.descriptionClassName }, props.description)
        : null,
      props.actions !== undefined && props.actions !== null
        ? h('div', { className: props.actionsClassName }, props.actions)
        : null
    );
  },
  { name: 'EmptyState' }
);

// ---------------------------------------------------------------------------
// CopyButton
// ---------------------------------------------------------------------------

export interface CopyButtonProps {
  value: string | (() => string) | Signal<string>;
  label?: string;
  copiedLabel?: string;
  failedLabel?: string;
  resetMs?: number;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  copiedClassName?: string;
  onCopy?: (copiedText: string) => void;
  onCopyError?: (error: unknown) => void;
}

/**
 * Accessible clipboard copy button with bounded timer reset, polite live status, and cleanup.
 */
export const CopyButton = defineComponent<CopyButtonProps>(
  (props) => {
    const status = signal<'idle' | 'copied' | 'failed'>('idle');
    const resetMs =
      typeof props.resetMs === 'number' && Number.isFinite(props.resetMs)
        ? Math.min(2_147_483_647, Math.max(0, Math.floor(props.resetMs)))
        : 1800;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    onCleanup(() => {
      disposed = true;
      clearTimer();
    });

    const resolveText = (): string => String(readSource(props.value) ?? '');

    const scheduleReset = () => {
      clearTimer();
      if (!disposed && resetMs > 0) {
        timer = setTimeout(() => {
          timer = null;
          if (!disposed) status.set('idle');
        }, resetMs);
      }
    };

    const handleCopy = async () => {
      if (props.disabled || disposed) return;
      const text = resolveText();
      try {
        const nav = typeof navigator !== 'undefined' ? navigator : undefined;
        if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
          await nav.clipboard.writeText(text);
        } else {
          throw new Error('Clipboard API unavailable');
        }
        if (disposed) return;
        status.set('copied');
        props.onCopy?.(text);
        scheduleReset();
      } catch (err) {
        if (disposed) return;
        status.set('failed');
        props.onCopyError?.(err);
        scheduleReset();
      }
    };

    const idleLabel = props.label ?? 'Copy';
    const copiedLabel = props.copiedLabel ?? 'Copied';
    const failedLabel = props.failedLabel ?? 'Copy failed';

    return h(
      'button',
      {
        type: 'button',
        'data-vwf-copy-button': () => status.get(),
        disabled: props.disabled === true,
        'aria-label': () => {
          const s = status.get();
          if (s === 'copied') return copiedLabel;
          if (s === 'failed') return failedLabel;
          return props.ariaLabel ?? idleLabel;
        },
        'aria-live': 'polite',
        className: () =>
          [props.className, status.get() === 'copied' ? props.copiedClassName : undefined]
            .filter(Boolean)
            .join(' '),
        onClick: () => {
          void handleCopy();
        },
      },
      () => {
        const s = status.get();
        if (s === 'copied') return copiedLabel;
        if (s === 'failed') return failedLabel;
        return idleLabel;
      }
    );
  },
  { name: 'CopyButton' }
);

// ---------------------------------------------------------------------------
// Rating
// ---------------------------------------------------------------------------

/**
 * Pure helper clamping a rating value to finite integer bounds 0..max.
 */
export function clampRatingValue(raw: number, max = 5): number {
  const safeMax = Number.isFinite(max) ? Math.min(10, Math.max(1, Math.floor(max))) : 5;
  if (!Number.isFinite(raw)) return 0;
  return Math.min(safeMax, Math.max(0, Math.round(raw)));
}

export interface RatingProps {
  label: string;
  value?: number | Signal<number>;
  defaultValue?: number;
  max?: number;
  readOnly?: boolean;
  disabled?: boolean;
  symbol?: string;
  className?: string;
  itemClassName?: string;
  activeItemClassName?: string;
  inactiveItemClassName?: string;
  onChange?: (next: number) => void;
}

/**
 * Accessible WAI-ARIA radiogroup rating widget with Arrow/Home/End keyboard support.
 */
export const Rating = defineComponent<RatingProps>(
  (props) => {
    const max = clampRatingValue(props.max ?? 5, 10) || 5;
    const internal = signal(clampRatingValue(props.defaultValue ?? 0, max));
    const symbol = props.symbol ?? '★';
    const itemRefs = Array.from({ length: max }, () => createRef<HTMLButtonElement>());

    const getVal = (): number => {
      if (props.value && isReadableSignal(props.value)) {
        return clampRatingValue(props.value.get(), max);
      }
      if (typeof props.value === 'number') return clampRatingValue(props.value, max);
      return internal.get();
    };

    const commit = (raw: number, focusIndex?: number) => {
      if (props.disabled || props.readOnly) return;
      const next = clampRatingValue(raw, max);
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(next);
      } else if (typeof props.value !== 'number') {
        internal.set(next);
      }
      props.onChange?.(next);
      if (focusIndex !== undefined && focusIndex >= 0 && focusIndex < max) {
        itemRefs[focusIndex].current?.focus?.();
      }
    };

    return h(
      'div',
      {
        role: 'radiogroup',
        'aria-label': props.label,
        'aria-readonly': props.readOnly ? 'true' : undefined,
        'aria-disabled': props.disabled ? 'true' : undefined,
        'data-vwf-rating': '',
        className: props.className,
      },
      Array.from({ length: max }, (_, idx) => {
        const starVal = idx + 1;
        return h(
          'button',
          {
            ref: itemRefs[idx],
            type: 'button',
            role: 'radio',
            disabled: props.disabled === true,
            'aria-label': `${starVal} of ${max}`,
            'aria-checked': () => (getVal() === starVal ? 'true' : 'false'),
            'data-active': () => (starVal <= getVal() ? 'true' : 'false'),
            tabIndex: () => {
              const cur = getVal();
              if (cur === 0) return idx === 0 ? 0 : -1;
              return cur === starVal ? 0 : -1;
            },
            className: () =>
              [
                props.itemClassName,
                starVal <= getVal() ? props.activeItemClassName : props.inactiveItemClassName,
              ]
                .filter(Boolean)
                .join(' '),
            onClick: () => commit(starVal),
            onKeyDown: (ev: KeyboardEvent) => {
              if (props.disabled || props.readOnly) return;
              const cur = getVal();
              if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
                ev.preventDefault?.();
                const next = Math.min(max, cur + 1);
                commit(next, next - 1);
              } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
                ev.preventDefault?.();
                const next = Math.max(1, cur <= 1 ? 1 : cur - 1);
                commit(next, next - 1);
              } else if (ev.key === 'Home') {
                ev.preventDefault?.();
                commit(1, 0);
              } else if (ev.key === 'End') {
                ev.preventDefault?.();
                commit(max, max - 1);
              } else if (ev.key === ' ' || ev.key === 'Enter') {
                ev.preventDefault?.();
                commit(starVal);
              }
            },
          },
          symbol
        );
      })
    );
  },
  { name: 'Rating' }
);

// ---------------------------------------------------------------------------
// CommandList
// ---------------------------------------------------------------------------

export interface CommandItem {
  id: string;
  label: string;
  group?: string;
  keywords?: string[];
  shortcut?: string;
  disabled?: boolean;
}

/**
 * Pure helper filtering command items safely by query string across label, group, and keywords.
 */
export function filterCommandItems(
  items: readonly CommandItem[],
  query: string
): CommandItem[] {
  const safeItems = Array.isArray(items) ? items : [];
  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!q) return [...safeItems];
  return safeItems.filter((item) => {
    if (item.label.toLowerCase().includes(q)) return true;
    if (item.group && item.group.toLowerCase().includes(q)) return true;
    if (item.keywords && item.keywords.some((kw: string) => kw.toLowerCase().includes(q))) return true;
    return false;
  });
}

export interface CommandListProps {
  items: readonly CommandItem[];
  label: string;
  id?: string;
  query?: string | Signal<string>;
  placeholder?: string;
  emptyMessage?: string;
  className?: string;
  inputClassName?: string;
  listClassName?: string;
  optionClassName?: string;
  activeOptionClassName?: string;
  shortcutClassName?: string;
  emptyClassName?: string;
  onSelect?: (item: CommandItem) => void;
}

/**
 * Accessible WAI-ARIA 1.2 searchable command listbox using aria-activedescendant navigation.
 */
export const CommandList = defineComponent<CommandListProps>(
  (props) => {
    const autoId = useId('vwf-cmd');
    const baseId = props.id ?? autoId;
    const listId = `${baseId}-list`;
    const internalQuery = signal('');
    const activeIndex = signal(0);

    const getQuery = (): string => {
      if (props.query && isReadableSignal(props.query)) return props.query.get();
      if (typeof props.query === 'string') return props.query;
      return internalQuery.get();
    };
    const setQuery = (next: string) => {
      if (props.query && isReadableSignal(props.query)) {
        props.query.set(next);
      } else if (typeof props.query !== 'string') {
        internalQuery.set(next);
      }
      activeIndex.set(0);
    };
    const getFiltered = (): CommandItem[] => filterCommandItems(props.items, getQuery());
    const findNextEnabled = (list: CommandItem[], start: number, dir: 1 | -1): number => {
      if (list.length === 0) return -1;
      for (let step = 0; step < list.length; step++) {
        const idx = (start + step * dir + list.length) % list.length;
        if (!list[idx].disabled) return idx;
      }
      return -1;
    };
    const getSafeActive = (list: CommandItem[]): number => {
      if (list.length === 0) return -1;
      const raw = activeIndex.get();
      const clamped = Math.min(list.length - 1, Math.max(0, raw));
      if (!list[clamped].disabled) return clamped;
      return findNextEnabled(list, clamped, 1);
    };

    return h(
      'div',
      { 'data-vwf-command-list': '', className: props.className },
      h('input', {
        id: `${baseId}-input`,
        type: 'text',
        role: 'combobox',
        autocomplete: 'off',
        'aria-label': props.label,
        'aria-expanded': 'true',
        'aria-controls': listId,
        'aria-autocomplete': 'list',
        'aria-activedescendant': () => {
          const list = getFiltered();
          const idx = getSafeActive(list);
          return idx >= 0 ? `${listId}-opt-${idx}` : undefined;
        },
        placeholder: props.placeholder ?? 'Search commands...',
        value: getQuery,
        className: props.inputClassName,
        onInput: (ev: Event) => {
          setQuery(String((ev.target as HTMLInputElement | null)?.value ?? ''));
          activeIndex.set(0);
        },
        onKeyDown: (ev: KeyboardEvent) => {
          const list = getFiltered();
          if (list.length === 0) return;
          const cur = getSafeActive(list);
          if (ev.key === 'ArrowDown') {
            ev.preventDefault?.();
            activeIndex.set(findNextEnabled(list, cur < 0 ? 0 : cur + 1, 1));
          } else if (ev.key === 'ArrowUp') {
            ev.preventDefault?.();
            activeIndex.set(findNextEnabled(list, cur < 0 ? list.length - 1 : cur - 1, -1));
          } else if (ev.key === 'Home') {
            ev.preventDefault?.();
            activeIndex.set(findNextEnabled(list, 0, 1));
          } else if (ev.key === 'End') {
            ev.preventDefault?.();
            activeIndex.set(findNextEnabled(list, list.length - 1, -1));
          } else if (ev.key === 'Enter' && cur >= 0 && !list[cur].disabled) {
            ev.preventDefault?.();
            props.onSelect?.(list[cur]);
          }
        },
      }),
      h(
        'div',
        {
          id: listId,
          role: 'listbox',
          'aria-label': `${props.label} results`,
          className: props.listClassName,
        },
        () => {
          const list = getFiltered();
          if (list.length === 0) {
            return h(
              'p',
              { role: 'status', className: props.emptyClassName },
              props.emptyMessage ?? 'No matching commands.'
            );
          }
          const active = getSafeActive(list);
          return list.map((item, idx) =>
            h(
              'button',
              {
                id: `${listId}-opt-${idx}`,
                type: 'button',
                role: 'option',
                tabIndex: -1,
                disabled: item.disabled === true,
                'aria-selected': idx === active ? 'true' : 'false',
                'data-active': idx === active ? 'true' : 'false',
                className: [
                  props.optionClassName,
                  idx === active ? props.activeOptionClassName : undefined,
                ]
                  .filter(Boolean)
                  .join(' '),
                onClick: () => {
                  if (item.disabled) return;
                  activeIndex.set(idx);
                  props.onSelect?.(item);
                },
              },
              h('span', null, item.group ? `${item.group} · ${item.label}` : item.label),
              item.shortcut
                ? h('kbd', { className: props.shortcutClassName }, item.shortcut)
                : null
            )
          );
        }
      )
    );
  },
  { name: 'CommandList' }
);

// ---------------------------------------------------------------------------
// SplitPane
// ---------------------------------------------------------------------------

/**
 * Pure helper clamping a split pane percentage ratio within finite bounds.
 */
export function clampSplitRatio(raw: number, min = 20, max = 80): number {
  const safeMin = Number.isFinite(min) ? Math.min(95, Math.max(5, min)) : 20;
  const safeMax = Number.isFinite(max) ? Math.min(95, Math.max(safeMin, max)) : 80;
  if (!Number.isFinite(raw)) return Number(((safeMin + safeMax) / 2).toFixed(1));
  return Number(Math.min(safeMax, Math.max(safeMin, raw)).toFixed(1));
}

export interface SplitPaneProps {
  orientation?: 'horizontal' | 'vertical';
  ratio?: number | Signal<number>;
  defaultRatio?: number;
  minRatio?: number;
  maxRatio?: number;
  step?: number;
  ariaLabel?: string;
  primary: ViewChild;
  secondary: ViewChild;
  className?: string;
  paneClassName?: string;
  dividerClassName?: string;
  onRatioChange?: (ratio: number) => void;
}

/**
 * Accessible keyboard- and pointer-resizable two-pane layout with cleanup.
 */
export const SplitPane = defineComponent<SplitPaneProps>(
  (props) => {
    const orientation = props.orientation ?? 'horizontal';
    const min = props.minRatio ?? 20;
    const max = props.maxRatio ?? 80;
    const step =
      typeof props.step === 'number' && Number.isFinite(props.step) && props.step > 0
        ? props.step
        : 5;
    const internal = signal(clampSplitRatio(props.defaultRatio ?? 50, min, max));
    const rootRef = createRef<HTMLDivElement>();
    let stopDrag: (() => void) | null = null;

    const getRatio = (): number => {
      if (props.ratio && isReadableSignal(props.ratio)) {
        return clampSplitRatio(props.ratio.get(), min, max);
      }
      if (typeof props.ratio === 'number') return clampSplitRatio(props.ratio, min, max);
      return internal.get();
    };

    const setRatio = (nextRaw: number) => {
      const next = clampSplitRatio(nextRaw, min, max);
      if (props.ratio && isReadableSignal(props.ratio)) {
        props.ratio.set(next);
      } else if (typeof props.ratio !== 'number') {
        internal.set(next);
      }
      props.onRatioChange?.(next);
    };

    onCleanup(() => {
      stopDrag?.();
      stopDrag = null;
    });

    const handlePointerDown = (ev: PointerEvent) => {
      if (
        typeof window === 'undefined' ||
        typeof window.addEventListener !== 'function' ||
        !rootRef.current
      ) {
        return;
      }
      ev.preventDefault?.();
      const container = rootRef.current;
      stopDrag?.();

      const onMove = (moveEv: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        if (orientation === 'horizontal') {
          if (rect.width <= 0) return;
          setRatio(((moveEv.clientX - rect.left) / rect.width) * 100);
        } else {
          if (rect.height <= 0) return;
          setRatio(((moveEv.clientY - rect.top) / rect.height) * 100);
        }
      };
      const onUp = () => {
        window.removeEventListener?.('pointermove', onMove);
        window.removeEventListener?.('pointerup', onUp);
        window.removeEventListener?.('pointercancel', onUp);
        stopDrag = null;
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      stopDrag = onUp;
    };

    return h(
      'div',
      {
        ref: rootRef,
        'data-vwf-split-pane': orientation,
        className: props.className,
        style: () => ({
          display: 'flex',
          flexDirection: orientation === 'horizontal' ? 'row' : 'column',
        }),
      },
      h(
        'div',
        {
          className: props.paneClassName,
          style: () => ({ flexBasis: `${getRatio()}%`, flexGrow: '0', flexShrink: '0', minWidth: '0', minHeight: '0' }),
        },
        props.primary
      ),
      h('div', {
        role: 'separator',
        tabIndex: 0,
        'aria-orientation': orientation === 'horizontal' ? 'vertical' : 'horizontal',
        'aria-label': props.ariaLabel ?? 'Resize panes',
        'aria-valuemin': String(clampSplitRatio(min, min, max)),
        'aria-valuemax': String(clampSplitRatio(max, min, max)),
        'aria-valuenow': () => String(Math.round(getRatio())),
        className: props.dividerClassName,
        onPointerDown: handlePointerDown,
        onKeyDown: (ev: KeyboardEvent) => {
          const cur = getRatio();
          const incKey = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
          const decKey = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
          if (ev.key === incKey) {
            ev.preventDefault?.();
            setRatio(cur + step);
          } else if (ev.key === decKey) {
            ev.preventDefault?.();
            setRatio(cur - step);
          } else if (ev.key === 'Home') {
            ev.preventDefault?.();
            setRatio(min);
          } else if (ev.key === 'End') {
            ev.preventDefault?.();
            setRatio(max);
          }
        },
      }),
      h(
        'div',
        {
          className: props.paneClassName,
          style: { flex: '1 1 0%', minWidth: '0', minHeight: '0' },
        },
        props.secondary
      )
    );
  },
  { name: 'SplitPane' }
);

// ---------------------------------------------------------------------------
// SegmentedControl
// ---------------------------------------------------------------------------

export interface SegmentedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  options: readonly SegmentedOption[];
  label: string;
  value?: string | Signal<string>;
  defaultValue?: string;
  disabled?: boolean;
  className?: string;
  itemClassName?: string;
  activeItemClassName?: string;
  inactiveItemClassName?: string;
  onChange?: (value: string) => void;
}

/**
 * Accessible WAI-ARIA 1.2 segmented radiogroup control with roving tabindex and Arrow/Home/End navigation.
 */
export const SegmentedControl = defineComponent<SegmentedControlProps>(
  (props) => {
    const safeOptions = Array.isArray(props.options) ? props.options : [];
    const firstEnabled = safeOptions.find((opt) => !opt.disabled)?.value ?? safeOptions[0]?.value ?? '';
    const internal = signal(props.defaultValue ?? firstEnabled);
    const refs = safeOptions.map(() => createRef<HTMLButtonElement>());

    const getVal = (): string => {
      if (props.value && isReadableSignal(props.value)) return props.value.get();
      if (typeof props.value === 'string') return props.value;
      return internal.get();
    };

    const findNextEnabled = (start: number, dir: 1 | -1): number => {
      if (safeOptions.length === 0) return -1;
      for (let step = 0; step < safeOptions.length; step++) {
        const idx = (start + step * dir + safeOptions.length) % safeOptions.length;
        if (!safeOptions[idx].disabled) return idx;
      }
      return -1;
    };

    const commitIndex = (idx: number, focus: boolean) => {
      if (props.disabled) return;
      const opt = safeOptions[idx];
      if (!opt || opt.disabled) return;
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(opt.value);
      } else if (typeof props.value !== 'string') {
        internal.set(opt.value);
      }
      props.onChange?.(opt.value);
      if (focus) refs[idx]?.current?.focus?.();
    };

    return h(
      'div',
      {
        role: 'radiogroup',
        'aria-label': props.label,
        'aria-disabled': props.disabled ? 'true' : undefined,
        'data-vwf-segmented-control': '',
        className: props.className,
      },
      safeOptions.map((opt, idx) =>
        h(
          'button',
          {
            ref: refs[idx],
            type: 'button',
            role: 'radio',
            disabled: props.disabled === true || opt.disabled === true,
            'aria-checked': () => (getVal() === opt.value ? 'true' : 'false'),
            'data-state': () => (getVal() === opt.value ? 'active' : 'inactive'),
            tabIndex: () => {
              const cur = getVal();
              if (cur === opt.value && !opt.disabled) return 0;
              const hasActiveEnabled = safeOptions.some((o) => o.value === cur && !o.disabled);
              if (!hasActiveEnabled && idx === findNextEnabled(0, 1)) return 0;
              return -1;
            },
            className: () =>
              [
                props.itemClassName,
                getVal() === opt.value ? props.activeItemClassName : props.inactiveItemClassName,
              ]
                .filter(Boolean)
                .join(' '),
            onClick: () => commitIndex(idx, false),
            onKeyDown: (ev: KeyboardEvent) => {
              if (props.disabled) return;
              if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
                ev.preventDefault?.();
                const next = findNextEnabled(idx + 1, 1);
                if (next >= 0) commitIndex(next, true);
              } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
                ev.preventDefault?.();
                const next = findNextEnabled(idx - 1, -1);
                if (next >= 0) commitIndex(next, true);
              } else if (ev.key === 'Home') {
                ev.preventDefault?.();
                const next = findNextEnabled(0, 1);
                if (next >= 0) commitIndex(next, true);
              } else if (ev.key === 'End') {
                ev.preventDefault?.();
                const next = findNextEnabled(safeOptions.length - 1, -1);
                if (next >= 0) commitIndex(next, true);
              } else if (ev.key === ' ' || ev.key === 'Enter') {
                ev.preventDefault?.();
                commitIndex(idx, false);
              }
            },
          },
          opt.label
        )
      )
    );
  },
  { name: 'SegmentedControl' }
);

// ---------------------------------------------------------------------------
// StatCard
// ---------------------------------------------------------------------------

export type StatTrend = 'up' | 'down' | 'flat';

export interface StatCardProps {
  label: string;
  value: string | number | (() => string | number) | { get: () => string | number };
  trend?: StatTrend;
  delta?: string;
  trendLabel?: string;
  description?: string;
  as?: 'article' | 'section' | 'div';
  icon?: ViewChild;
  footer?: ViewChild;
  className?: string;
  labelClassName?: string;
  valueClassName?: string;
  deltaClassName?: string;
  descriptionClassName?: string;
  footerClassName?: string;
}

const TREND_GLYPHS: Record<StatTrend, string> = {
  up: '↑',
  down: '↓',
  flat: '→',
};

const TREND_WORDS: Record<StatTrend, string> = {
  up: 'Increased by',
  down: 'Decreased by',
  flat: 'Unchanged at',
};

/**
 * Semantic KPI / metric summary card with accessible trend direction text.
 */
export const StatCard = defineComponent<StatCardProps>(
  (props) => {
    const tag = props.as ?? 'article';
    const trend: StatTrend =
      props.trend && Object.prototype.hasOwnProperty.call(TREND_WORDS, props.trend)
        ? props.trend
        : 'flat';
    const resolveValue = (): string => {
      if (typeof props.value === 'function') return String(props.value());
      if (typeof props.value === 'object' && props.value !== null && typeof props.value.get === 'function') {
        return String(props.value.get());
      }
      return String(props.value ?? '');
    };
    return h(
      tag,
      {
        'data-vwf-stat-card': '',
        'data-trend': trend,
        'aria-label': props.label,
        className: props.className,
      },
      h(
        'div',
        { className: props.labelClassName },
        h('span', null, props.label),
        props.icon !== undefined && props.icon !== null
          ? h('span', { 'aria-hidden': 'true' }, props.icon)
          : null
      ),
      h(
        'div',
        { style: { display: 'flex', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' } },
        h('span', { className: props.valueClassName }, resolveValue),
        props.delta
          ? h(
              'span',
              {
                className: props.deltaClassName,
                'aria-label': props.trendLabel ?? `${TREND_WORDS[trend]} ${props.delta}`,
              },
              h('span', { 'aria-hidden': 'true' }, `${TREND_GLYPHS[trend]} `),
              props.delta
            )
          : null
      ),
      props.description ? h('p', { className: props.descriptionClassName }, props.description) : null,
      props.footer !== undefined && props.footer !== null
        ? h('div', { className: props.footerClassName }, props.footer)
        : null
    );
  },
  { name: 'StatCard' }
);

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

export type TimelineItemStatus = 'complete' | 'active' | 'error' | 'pending';

export interface TimelineItem {
  id: string;
  title: string;
  description?: string;
  timestamp?: string;
  dateTime?: string;
  status?: TimelineItemStatus;
  meta?: ViewChild;
}

export interface TimelineProps {
  items: readonly TimelineItem[];
  ariaLabel: string;
  className?: string;
  itemClassName?: string;
  markerClassName?: string;
  titleClassName?: string;
  descriptionClassName?: string;
  timeClassName?: string;
  metaClassName?: string;
}

/**
 * Semantic ordered timeline / audit log with status indicators and active step attribution.
 */
export const Timeline = defineComponent<TimelineProps>(
  (props) => {
    const safeItems = Array.isArray(props.items) ? props.items : [];
    return h(
      'ol',
      {
        'data-vwf-timeline': '',
        'aria-label': props.ariaLabel,
        className: props.className,
      },
      safeItems.map((item) => {
        const status: TimelineItemStatus = item.status ?? 'complete';
        const safeDateTime =
          typeof item.dateTime === 'string' && !CONTROL_CHAR_RE.test(item.dateTime)
            ? item.dateTime
            : undefined;
        return h(
          'li',
          {
            'data-status': status,
            'aria-current': status === 'active' ? 'step' : undefined,
            className: props.itemClassName,
          },
          h('span', { 'aria-hidden': 'true', className: props.markerClassName }),
          h(
            'div',
            null,
            h('p', { className: props.titleClassName }, item.title),
            item.timestamp
              ? h('time', { dateTime: safeDateTime, className: props.timeClassName }, item.timestamp)
              : null,
            item.description ? h('p', { className: props.descriptionClassName }, item.description) : null,
            item.meta !== undefined && item.meta !== null
              ? h('div', { className: props.metaClassName }, item.meta)
              : null
          )
        );
      })
    );
  },
  { name: 'Timeline' }
);

// ---------------------------------------------------------------------------
// FileDropzone
// ---------------------------------------------------------------------------

export interface DropzoneFileLike {
  name: string;
  size: number;
  type: string;
}

export interface FileDropzoneValidationOptions {
  accept?: string | readonly string[];
  maxFiles?: number;
  maxSizeBytes?: number;
}

export interface RejectedDropzoneFile<T extends DropzoneFileLike = DropzoneFileLike> {
  file: T;
  reason: 'count' | 'size' | 'type';
}

function normalizeAcceptTokens(accept?: string | readonly string[]): string[] {
  const rawList = Array.isArray(accept)
    ? accept
    : typeof accept === 'string'
      ? accept.split(',')
      : [];
  return rawList
    .map((token) => String(token ?? '').trim().toLowerCase())
    .filter((token) => token.length > 0 && !CONTROL_CHAR_RE.test(token));
}

function matchesAcceptToken(file: DropzoneFileLike, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const mime = String(file.type ?? '').trim().toLowerCase();
  const name = String(file.name ?? '').trim().toLowerCase();
  return tokens.some((token) => {
    if (token.startsWith('.')) return name.endsWith(token);
    if (token.endsWith('/*')) {
      const prefix = token.slice(0, -1);
      return mime.startsWith(prefix);
    }
    return mime === token;
  });
}

/**
 * Pure helper validating selected or dropped files against accept types, max count, and max byte size.
 */
export function validateDroppedFiles<T extends DropzoneFileLike>(
  files: readonly T[],
  options: FileDropzoneValidationOptions = {}
): { accepted: T[]; rejected: RejectedDropzoneFile<T>[] } {
  const safeFiles = Array.isArray(files) ? files : [];
  const tokens = normalizeAcceptTokens(options.accept);
  const maxFiles =
    typeof options.maxFiles === 'number' && Number.isFinite(options.maxFiles)
      ? Math.max(1, Math.floor(options.maxFiles))
      : Number.POSITIVE_INFINITY;
  const maxSizeBytes =
    typeof options.maxSizeBytes === 'number' && Number.isFinite(options.maxSizeBytes)
      ? Math.max(0, Math.floor(options.maxSizeBytes))
      : Number.POSITIVE_INFINITY;

  const accepted: T[] = [];
  const rejected: RejectedDropzoneFile<T>[] = [];
  for (const file of safeFiles) {
    if (!matchesAcceptToken(file, tokens)) {
      rejected.push({ file, reason: 'type' });
    } else if (!Number.isFinite(file.size) || file.size < 0 || file.size > maxSizeBytes) {
      rejected.push({ file, reason: 'size' });
    } else if (accepted.length >= maxFiles) {
      rejected.push({ file, reason: 'count' });
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejected };
}

export interface FileDropzoneProps {
  label: string;
  id?: string;
  accept?: string | readonly string[];
  multiple?: boolean;
  maxFiles?: number;
  maxSizeBytes?: number;
  disabled?: boolean;
  hint?: string;
  className?: string;
  activeClassName?: string;
  buttonClassName?: string;
  hintClassName?: string;
  statusClassName?: string;
  onFilesAccepted?: (files: DropzoneFileLike[]) => void;
  onFilesRejected?: (rejected: RejectedDropzoneFile[]) => void;
}

/**
 * Accessible keyboard- and drag-and-drop file picker with client-side MIME, count, and size guards.
 */
export const FileDropzone = defineComponent<FileDropzoneProps>(
  (props) => {
    const autoId = useId('vwf-drop');
    const baseId = props.id ?? autoId;
    const inputId = `${baseId}-input`;
    const hintId = `${baseId}-hint`;
    const statusId = `${baseId}-status`;
    const inputRef = createRef<HTMLInputElement>();
    const dragging = signal(false);
    const statusMsg = signal('');
    const hasError = signal(false);

    const acceptAttr = normalizeAcceptTokens(props.accept).join(',') || undefined;

    const processList = (list: readonly DropzoneFileLike[]) => {
      if (props.disabled) return;
      const result = validateDroppedFiles(list, {
        accept: props.accept,
        maxFiles: props.multiple === false ? 1 : props.maxFiles,
        maxSizeBytes: props.maxSizeBytes,
      });
      if (result.accepted.length > 0) props.onFilesAccepted?.(result.accepted);
      if (result.rejected.length > 0) {
        props.onFilesRejected?.(result.rejected);
        hasError.set(true);
        statusMsg.set(
          `${result.rejected.length} rejected (${result.rejected[0].reason})${
            result.accepted.length > 0 ? `, ${result.accepted.length} accepted` : ''
          }`
        );
      } else if (result.accepted.length > 0) {
        hasError.set(false);
        statusMsg.set(`${result.accepted.length} file${result.accepted.length === 1 ? '' : 's'} ready`);
      }
    };

    return h(
      'div',
      {
        'data-vwf-file-dropzone': '',
        'data-dragging': () => (dragging.get() ? 'true' : 'false'),
        className: () =>
          [props.className, dragging.get() ? props.activeClassName : undefined]
            .filter(Boolean)
            .join(' '),
        onDragOver: (ev: DragEvent) => {
          if (props.disabled) return;
          ev.preventDefault?.();
          dragging.set(true);
        },
        onDragLeave: () => {
          dragging.set(false);
        },
        onDrop: (ev: DragEvent) => {
          dragging.set(false);
          if (props.disabled) return;
          ev.preventDefault?.();
          const dropped = ev.dataTransfer?.files ? Array.from(ev.dataTransfer.files) : [];
          processList(dropped);
        },
      },
      h('input', {
        ref: inputRef,
        id: inputId,
        type: 'file',
        accept: acceptAttr,
        multiple: props.multiple === true,
        disabled: props.disabled === true,
        tabIndex: -1,
        'aria-hidden': 'true',
        style: {
          position: 'absolute',
          width: '1px',
          height: '1px',
          padding: '0',
          margin: '-1px',
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          border: '0',
        },
        onChange: (ev: Event) => {
          const target = ev.target as HTMLInputElement | null;
          const selected = target?.files ? Array.from(target.files) : [];
          processList(selected);
        },
      }),
      h(
        'button',
        {
          type: 'button',
          disabled: props.disabled === true,
          'aria-describedby': props.hint ? `${hintId} ${statusId}` : statusId,
          className: props.buttonClassName,
          onClick: () => {
            if (!props.disabled) inputRef.current?.click?.();
          },
        },
        props.label
      ),
      props.hint ? h('p', { id: hintId, className: props.hintClassName }, props.hint) : null,
      h(
        'p',
        {
          id: statusId,
          role: () => (hasError.get() ? 'alert' : 'status'),
          'aria-live': 'polite',
          className: props.statusClassName,
        },
        () => statusMsg.get()
      )
    );
  },
  { name: 'FileDropzone' }
);

// ---------------------------------------------------------------------------
// PasswordInput
// ---------------------------------------------------------------------------

export type PasswordStrengthLabel = 'Empty' | 'Weak' | 'Fair' | 'Good' | 'Strong';

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: PasswordStrengthLabel;
  checks: {
    minLength: boolean;
    upperLower: boolean;
    digit: boolean;
    symbol: boolean;
  };
}

/**
 * Pure helper scoring password strength across length, mixed case, digits, and symbols.
 */
export function scorePasswordStrength(raw: string): PasswordStrengthResult {
  const value = typeof raw === 'string' ? raw : '';
  const checks = {
    minLength: value.length >= 10,
    upperLower: /[a-z]/.test(value) && /[A-Z]/.test(value),
    digit: /\d/.test(value),
    symbol: /[^A-Za-z0-9]/.test(value),
  };
  if (value.length === 0) {
    return { score: 0, label: 'Empty', checks };
  }
  let points = 0;
  if (checks.minLength) points++;
  if (checks.upperLower) points++;
  if (checks.digit) points++;
  if (checks.symbol) points++;
  if (points === 0) points = 1;
  const clamped = Math.min(4, Math.max(1, points)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, PasswordStrengthLabel> = {
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong',
  };
  return { score: clamped, label: labels[clamped], checks };
}

export interface PasswordInputProps {
  label: string;
  id?: string;
  name?: string;
  value?: string | Signal<string>;
  defaultValue?: string;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  required?: boolean;
  showStrength?: boolean;
  error?: string;
  showLabel?: string;
  hideLabel?: string;
  className?: string;
  labelClassName?: string;
  rowClassName?: string;
  inputClassName?: string;
  toggleClassName?: string;
  meterClassName?: string;
  meterBarClassName?: string;
  errorClassName?: string;
  onChange?: (next: string) => void;
}

/**
 * Accessible password input with show/hide toggle, error linkage, and optional strength meter.
 */
export const PasswordInput = defineComponent<PasswordInputProps>(
  (props) => {
    const autoId = useId('vwf-pw');
    const inputId = props.id ?? autoId;
    const errId = `${inputId}-err`;
    const visible = signal(false);
    const internal = signal(props.defaultValue ?? '');
    const showLabel = props.showLabel ?? 'Show';
    const hideLabel = props.hideLabel ?? 'Hide';

    const getVal = (): string => {
      if (props.value && isReadableSignal(props.value)) return props.value.get();
      if (typeof props.value === 'string') return props.value;
      return internal.get();
    };
    const setVal = (next: string) => {
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(next);
      } else if (typeof props.value !== 'string') {
        internal.set(next);
      }
      props.onChange?.(next);
    };
    const getStrength = (): PasswordStrengthResult => scorePasswordStrength(getVal());

    return h(
      'div',
      { 'data-vwf-password-input': '', className: props.className },
      h('label', { for: inputId, className: props.labelClassName }, props.label),
      h(
        'div',
        { className: props.rowClassName, style: { display: 'flex', alignItems: 'center', gap: '0.375rem' } },
        h('input', {
          id: inputId,
          name: props.name,
          type: () => (visible.get() ? 'text' : 'password'),
          value: getVal,
          placeholder: props.placeholder,
          autoComplete: props.autoComplete ?? 'current-password',
          disabled: props.disabled === true,
          required: props.required === true,
          'aria-invalid': props.error ? 'true' : undefined,
          'aria-describedby': props.error ? errId : undefined,
          className: props.inputClassName,
          onInput: (ev: Event) => {
            if (props.disabled) return;
            setVal(String((ev.target as HTMLInputElement | null)?.value ?? ''));
          },
        }),
        h(
          'button',
          {
            type: 'button',
            disabled: props.disabled === true,
            'aria-pressed': () => (visible.get() ? 'true' : 'false'),
            'aria-label': () => (visible.get() ? `${hideLabel} password` : `${showLabel} password`),
            className: props.toggleClassName,
            onClick: () => {
              if (!props.disabled) visible.set(!visible.get());
            },
          },
          () => (visible.get() ? hideLabel : showLabel)
        )
      ),
      props.showStrength
        ? h(
            'div',
            { className: props.meterClassName },
            h(
              'div',
              {
                role: 'progressbar',
                'aria-label': 'Password strength',
                'aria-valuemin': '0',
                'aria-valuemax': '4',
                'aria-valuenow': () => String(getStrength().score),
                'aria-valuetext': () => getStrength().label,
                className: props.meterBarClassName,
              },
              h('div', {
                style: () => ({
                  height: '100%',
                  width: `${(getStrength().score / 4) * 100}%`,
                  transition: 'width 150ms ease',
                }),
                'data-strength': () => String(getStrength().score),
              })
            ),
            h('span', { 'aria-live': 'polite' }, () => getStrength().label)
          )
        : null,
      props.error
        ? h('p', { id: errId, role: 'alert', className: props.errorClassName }, props.error)
        : null
    );
  },
  { name: 'PasswordInput' }
);

// ---------------------------------------------------------------------------
// Kbd
// ---------------------------------------------------------------------------

export interface KbdProps {
  keys: string | readonly string[];
  separator?: string;
  className?: string;
  keyClassName?: string;
  separatorClassName?: string;
}

/**
 * Semantic keyboard shortcut combination display.
 */
export const Kbd = defineComponent<KbdProps>(
  (props) => {
    const parts = Array.isArray(props.keys)
      ? props.keys.map((k) => String(k).trim()).filter(Boolean)
      : String(props.keys ?? '')
          .split('+')
          .map((k) => k.trim())
          .filter(Boolean);
    const sep = props.separator ?? '+';
    return h(
      'span',
      { 'data-vwf-kbd': '', className: props.className },
      parts.flatMap((part, idx) => {
        const nodes: ViewChild[] = [];
        if (idx > 0 && sep) {
          nodes.push(
            h('span', { 'aria-hidden': 'true', className: props.separatorClassName }, sep)
          );
        }
        nodes.push(h('kbd', { className: props.keyClassName }, part));
        return nodes;
      })
    );
  },
  { name: 'Kbd' }
);

// ---------------------------------------------------------------------------
// Banner
// ---------------------------------------------------------------------------

export type BannerTone = 'info' | 'success' | 'warning' | 'danger';

export interface BannerProps {
  tone?: BannerTone;
  title?: string;
  message: ViewChild;
  action?: ViewChild;
  dismissible?: boolean;
  dismissLabel?: string;
  open?: boolean | Signal<boolean>;
  className?: string;
  titleClassName?: string;
  messageClassName?: string;
  actionsClassName?: string;
  dismissClassName?: string;
  onDismiss?: () => void;
}

/**
 * Page-level announcement banner with live role attribution and optional dismissal.
 */
export const Banner = defineComponent<BannerProps>(
  (props) => {
    const tone: BannerTone = props.tone ?? 'info';
    const internalOpen = signal(true);
    const isOpen = (): boolean => {
      if (props.open && isReadableSignal(props.open)) return props.open.get();
      if (typeof props.open === 'boolean') return props.open;
      return internalOpen.get();
    };
    const dismiss = () => {
      if (props.open && isReadableSignal(props.open)) {
        props.open.set(false);
      } else if (typeof props.open !== 'boolean') {
        internalOpen.set(false);
      }
      props.onDismiss?.();
    };
    const role = tone === 'warning' || tone === 'danger' ? 'alert' : 'status';
    return h(Show, {
      when: isOpen,
      children: () =>
        h(
          'div',
          {
            role,
            'aria-live': tone === 'warning' || tone === 'danger' ? 'assertive' : 'polite',
            'data-vwf-banner': tone,
            className: props.className,
          },
          h(
            'div',
            { className: props.messageClassName },
            props.title ? h('strong', { className: props.titleClassName }, props.title) : null,
            props.title ? ' ' : null,
            props.message
          ),
          props.action || props.dismissible
            ? h(
                'div',
                { className: props.actionsClassName },
                props.action ?? null,
                props.dismissible
                  ? h(
                      'button',
                      {
                        type: 'button',
                        'aria-label': props.dismissLabel ?? 'Dismiss banner',
                        className: props.dismissClassName,
                        onClick: dismiss,
                      },
                      '×'
                    )
                  : null
              )
            : null
        ),
    });
  },
  { name: 'Banner' }
);

// ---------------------------------------------------------------------------
// AvatarGroup
// ---------------------------------------------------------------------------

export interface AvatarGroupItem {
  name: string;
  src?: string;
  alt?: string;
  status?: AvatarStatus;
}

export interface AvatarGroupProps {
  items: readonly AvatarGroupItem[];
  max?: number;
  label?: string;
  className?: string;
  avatarClassName?: string;
  overflowClassName?: string;
}

/**
 * Stacked avatar group with bounded visible count and accessible overflow indicator.
 */
export const AvatarGroup = defineComponent<AvatarGroupProps>(
  (props) => {
    const safeItems = Array.isArray(props.items) ? props.items : [];
    const max =
      typeof props.max === 'number' && Number.isFinite(props.max)
        ? Math.max(1, Math.floor(props.max))
        : 4;
    const visible = safeItems.slice(0, max);
    const overflow = Math.max(0, safeItems.length - visible.length);
    return h(
      'div',
      {
        role: 'group',
        'aria-label': props.label ?? `${safeItems.length} members`,
        'data-vwf-avatar-group': '',
        className: props.className,
        style: { display: 'inline-flex', alignItems: 'center' },
      },
      visible.map((item) =>
        h(Avatar, {
          name: item.name,
          src: item.src,
          alt: item.alt,
          status: item.status,
          className: props.avatarClassName,
        })
      ),
      overflow > 0
        ? h(
            'span',
            {
              'aria-label': `${overflow} more member${overflow === 1 ? '' : 's'}`,
              className: props.overflowClassName,
            },
            `+${overflow}`
          )
        : null
    );
  },
  { name: 'AvatarGroup' }
);

// ---------------------------------------------------------------------------
// CodeBlock
// ---------------------------------------------------------------------------

export interface CodeBlockProps {
  code: string;
  language?: string;
  filename?: string;
  showLineNumbers?: boolean;
  copyable?: boolean;
  ariaLabel?: string;
  className?: string;
  headerClassName?: string;
  metaClassName?: string;
  copyButtonClassName?: string;
  preClassName?: string;
  codeClassName?: string;
  lineNumberClassName?: string;
}

/**
 * Safe plain-text code viewer with optional filename header, line numbers, and CopyButton.
 */
export const CodeBlock = defineComponent<CodeBlockProps>(
  (props) => {
    const text = typeof props.code === 'string' ? props.code : String(props.code ?? '');
    const lines = text.split('\n');
    const copyable = props.copyable !== false;
    const label = props.ariaLabel ?? props.filename ?? (props.language ? `${props.language} code snippet` : 'Code snippet');
    return h(
      'figure',
      {
        'data-vwf-code-block': props.language ?? 'text',
        'aria-label': label,
        className: props.className,
      },
      props.filename || props.language || copyable
        ? h(
            'figcaption',
            {
              className: props.headerClassName,
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
            },
            h(
              'span',
              { className: props.metaClassName },
              [props.filename, props.language].filter(Boolean).join(' · ') || 'code'
            ),
            copyable
              ? h(CopyButton, {
                  value: text,
                  label: 'Copy',
                  copiedLabel: 'Copied',
                  className: props.copyButtonClassName,
                })
              : null
          )
        : null,
      h(
        'pre',
        { className: props.preClassName, style: { overflowX: 'auto', margin: '0' } },
        h(
          'code',
          { className: props.codeClassName },
          props.showLineNumbers
            ? lines.map((line, idx) =>
                h(
                  'span',
                  { style: { display: 'flex', gap: '0.75rem' } },
                  h(
                    'span',
                    {
                      'aria-hidden': 'true',
                      className: props.lineNumberClassName,
                      style: { userSelect: 'none', textAlign: 'right', minWidth: '1.5ch' },
                    },
                    String(idx + 1)
                  ),
                  h('span', null, line.length > 0 ? line : ' ')
                )
              )
            : text
        )
      )
    );
  },
  { name: 'CodeBlock' }
);

// ---------------------------------------------------------------------------
// TreeView
// ---------------------------------------------------------------------------

export interface TreeNodeItem {
  id: string;
  label: string;
  children?: readonly TreeNodeItem[];
  disabled?: boolean;
}

export interface FlattenedTreeNode {
  node: TreeNodeItem;
  level: number;
  parentId: string | null;
  hasChildren: boolean;
  isExpanded: boolean;
  setSize: number;
  posInSet: number;
}

/**
 * Pure helper flattening currently visible tree nodes with WAI-ARIA level, setsize, and posinset metadata.
 */
export function flattenVisibleTreeNodes(
  nodes: readonly TreeNodeItem[],
  expandedIds: ReadonlySet<string>
): FlattenedTreeNode[] {
  const result: FlattenedTreeNode[] = [];
  const walk = (list: readonly TreeNodeItem[], level: number, parentId: string | null, depth: number) => {
    if (depth > 32) return;
    const safeList = Array.isArray(list) ? list : [];
    const setSize = safeList.length;
    for (let i = 0; i < safeList.length; i++) {
      const node = safeList[i];
      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      const isExpanded = hasChildren && expandedIds.has(node.id);
      result.push({
        node,
        level,
        parentId,
        hasChildren,
        isExpanded,
        setSize,
        posInSet: i + 1,
      });
      if (isExpanded && node.children) {
        walk(node.children, level + 1, node.id, depth + 1);
      }
    }
  };
  walk(nodes, 1, null, 0);
  return result;
}

export interface TreeViewProps {
  items: readonly TreeNodeItem[];
  ariaLabel: string;
  selectedId?: string | Signal<string>;
  defaultExpandedIds?: readonly string[];
  className?: string;
  itemClassName?: string;
  selectedItemClassName?: string;
  onSelect?: (node: TreeNodeItem) => void;
}

/**
 * Accessible WAI-ARIA 1.2 tree view with roving tabindex and Arrow/Home/End/Enter keyboard navigation.
 */
export const TreeView = defineComponent<TreeViewProps>(
  (props) => {
    const expanded = signal<string[]>(
      Array.isArray(props.defaultExpandedIds) ? [...props.defaultExpandedIds] : []
    );
    const internalSelected = signal('');
    const focusedId = signal(Array.isArray(props.items) && props.items[0] ? props.items[0].id : '');
    const itemRefs = new Map<string, { current: HTMLButtonElement | null }>();

    const getRef = (id: string) => {
      let r = itemRefs.get(id);
      if (!r) {
        r = createRef<HTMLButtonElement>();
        itemRefs.set(id, r);
      }
      return r;
    };

    const getSelected = (): string => {
      if (props.selectedId && isReadableSignal(props.selectedId)) return props.selectedId.get();
      if (typeof props.selectedId === 'string') return props.selectedId;
      return internalSelected.get();
    };
    const setSelected = (node: TreeNodeItem) => {
      if (node.disabled) return;
      if (props.selectedId && isReadableSignal(props.selectedId)) {
        props.selectedId.set(node.id);
      } else if (typeof props.selectedId !== 'string') {
        internalSelected.set(node.id);
      }
      props.onSelect?.(node);
    };
    const toggleExpand = (id: string) => {
      const cur = expanded.get();
      if (cur.includes(id)) {
        expanded.set(cur.filter((x) => x !== id));
      } else {
        expanded.set([...cur, id]);
      }
    };
    const focusNode = (id: string) => {
      focusedId.set(id);
      itemRefs.get(id)?.current?.focus?.();
    };

    return h(
      'div',
      {
        role: 'tree',
        'aria-label': props.ariaLabel,
        'data-vwf-tree-view': '',
        className: props.className,
      },
      () => {
        const visible = flattenVisibleTreeNodes(props.items, new Set(expanded.get()));
        const getFocusId = () => {
          const curFocus = focusedId.get();
          return visible.some((v) => v.node.id === curFocus && !v.node.disabled)
            ? curFocus
            : (visible.find((v) => !v.node.disabled)?.node.id ?? '');
        };

        return visible.map((entry, idx) => {
          const { node, level, parentId, hasChildren, isExpanded, setSize, posInSet } = entry;
          return h(
            'button',
            {
              ref: getRef(node.id),
              type: 'button',
              role: 'treeitem',
              disabled: node.disabled === true,
              'aria-level': String(level),
              'aria-setsize': String(setSize),
              'aria-posinset': String(posInSet),
              'aria-expanded': hasChildren ? (isExpanded ? 'true' : 'false') : undefined,
              'aria-selected': () => (getSelected() === node.id ? 'true' : 'false'),
              'data-state': () =>
                getSelected() === node.id ? 'selected' : hasChildren && isExpanded ? 'open' : 'closed',
              tabIndex: () => (node.id === getFocusId() ? 0 : -1),
              className: () =>
                [
                  props.itemClassName,
                  getSelected() === node.id ? props.selectedItemClassName : undefined,
                ]
                  .filter(Boolean)
                  .join(' '),
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: '0.375rem',
                width: '100%',
                textAlign: 'left',
                paddingLeft: `${(level - 1) * 0.875 + 0.5}rem`,
              },
              onClick: () => {
                if (node.disabled) return;
                focusedId.set(node.id);
                if (hasChildren) toggleExpand(node.id);
                setSelected(node);
              },
              onKeyDown: (ev: KeyboardEvent) => {
                const findEnabledIndex = (start: number, step: 1 | -1): number => {
                  for (let i = start; i >= 0 && i < visible.length; i += step) {
                    if (!visible[i].node.disabled) return i;
                  }
                  return -1;
                };
                if (ev.key === 'ArrowDown') {
                  ev.preventDefault?.();
                  const nextIdx = findEnabledIndex(idx + 1, 1);
                  if (nextIdx >= 0) focusNode(visible[nextIdx].node.id);
                } else if (ev.key === 'ArrowUp') {
                  ev.preventDefault?.();
                  const prevIdx = findEnabledIndex(idx - 1, -1);
                  if (prevIdx >= 0) focusNode(visible[prevIdx].node.id);
                } else if (ev.key === 'ArrowRight') {
                  ev.preventDefault?.();
                  if (hasChildren && !isExpanded) {
                    if (!node.disabled) toggleExpand(node.id);
                  } else if (hasChildren && isExpanded) {
                    const nextIdx = findEnabledIndex(idx + 1, 1);
                    if (nextIdx >= 0) focusNode(visible[nextIdx].node.id);
                  }
                } else if (ev.key === 'ArrowLeft') {
                  ev.preventDefault?.();
                  if (hasChildren && isExpanded) {
                    if (!node.disabled) toggleExpand(node.id);
                  } else if (parentId) {
                    const parentEntry = visible.find((v) => v.node.id === parentId);
                    if (parentEntry && !parentEntry.node.disabled) focusNode(parentId);
                  }
                } else if (ev.key === 'Home') {
                  ev.preventDefault?.();
                  const firstIdx = findEnabledIndex(0, 1);
                  if (firstIdx >= 0) focusNode(visible[firstIdx].node.id);
                } else if (ev.key === 'End') {
                  ev.preventDefault?.();
                  const lastIdx = findEnabledIndex(visible.length - 1, -1);
                  if (lastIdx >= 0) focusNode(visible[lastIdx].node.id);
                } else if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault?.();
                  if (node.disabled) return;
                  if (hasChildren) toggleExpand(node.id);
                  setSelected(node);
                }
              },
            },
            h(
              'span',
              { 'aria-hidden': 'true', style: { width: '0.75rem', display: 'inline-block', textAlign: 'center' } },
              hasChildren ? (isExpanded ? '▾' : '▸') : '·'
            ),
            h('span', null, node.label)
          );
        });
      }
    );
  },
  { name: 'TreeView' }
);

// ---------------------------------------------------------------------------
// DescriptionList
// ---------------------------------------------------------------------------

export interface DescriptionListItem {
  term: string;
  description: ViewChild;
  id?: string;
}

export interface DescriptionListProps {
  items: readonly DescriptionListItem[];
  ariaLabel?: string;
  columns?: 1 | 2 | 3;
  className?: string;
  rowClassName?: string;
  termClassName?: string;
  descriptionClassName?: string;
}

/**
 * Semantic key-value description list (<dl>/<dt>/<dd>) for details and metadata panels.
 */
export const DescriptionList = defineComponent<DescriptionListProps>(
  (props) => {
    const safeItems = Array.isArray(props.items) ? props.items : [];
    const cols = props.columns === 2 || props.columns === 3 ? props.columns : 1;
    return h(
      'dl',
      {
        'data-vwf-description-list': '',
        'aria-label': props.ariaLabel,
        className: props.className,
        style:
          cols > 1
            ? {
                display: 'grid',
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gap: '0.5rem 0.75rem',
                margin: '0',
              }
            : { margin: '0' },
      },
      safeItems.map((item) =>
        h(
          'div',
          { className: props.rowClassName },
          h('dt', { className: props.termClassName }, item.term),
          h('dd', { className: props.descriptionClassName, style: { margin: '0' } }, item.description)
        )
      )
    );
  },
  { name: 'DescriptionList' }
);

// ---------------------------------------------------------------------------
// FilterChips
// ---------------------------------------------------------------------------

export interface FilterChipOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface FilterChipsProps {
  options: readonly FilterChipOption[];
  label: string;
  selected?: readonly string[] | Signal<string[]>;
  defaultSelected?: readonly string[];
  maxSelected?: number;
  disabled?: boolean;
  className?: string;
  chipClassName?: string;
  activeChipClassName?: string;
  inactiveChipClassName?: string;
  onChange?: (next: string[]) => void;
}

/**
 * Multi-select toggle chip group using aria-pressed with preserved button DOM identity.
 */
export const FilterChips = defineComponent<FilterChipsProps>(
  (props) => {
    const safeOptions = Array.isArray(props.options) ? props.options : [];
    const internal = signal<string[]>(
      Array.isArray(props.defaultSelected) ? Array.from(new Set(props.defaultSelected)) : []
    );
    const maxSelected =
      typeof props.maxSelected === 'number' && Number.isFinite(props.maxSelected)
        ? Math.max(1, Math.floor(props.maxSelected))
        : Number.POSITIVE_INFINITY;

    const isSelSignal = (v: typeof props.selected): v is Signal<string[]> =>
      typeof v === 'object' && v !== null && !Array.isArray(v) && 'get' in v && typeof v.get === 'function';
    const getSelected = (): string[] => {
      if (isSelSignal(props.selected)) return Array.from(new Set(props.selected.get()));
      if (Array.isArray(props.selected)) return Array.from(new Set(props.selected));
      return internal.get();
    };
    const toggle = (value: string) => {
      if (props.disabled) return;
      const cur = getSelected();
      let next: string[];
      if (cur.includes(value)) {
        next = cur.filter((v) => v !== value);
      } else if (cur.length < maxSelected) {
        next = [...cur, value];
      } else {
        return;
      }
      if (isSelSignal(props.selected)) {
        props.selected.set(next);
      } else if (!Array.isArray(props.selected)) {
        internal.set(next);
      }
      props.onChange?.(next);
    };

    return h(
      'div',
      {
        role: 'group',
        'aria-label': props.label,
        'data-vwf-filter-chips': '',
        className: props.className,
        style: { display: 'flex', flexWrap: 'wrap', gap: '0.375rem' },
      },
      safeOptions.map((opt) =>
        h(
          'button',
          {
            type: 'button',
            disabled: props.disabled === true || opt.disabled === true,
            'aria-pressed': () => (getSelected().includes(opt.value) ? 'true' : 'false'),
            'data-state': () => (getSelected().includes(opt.value) ? 'active' : 'inactive'),
            className: () =>
              [
                props.chipClassName,
                getSelected().includes(opt.value)
                  ? props.activeChipClassName
                  : props.inactiveChipClassName,
              ]
                .filter(Boolean)
                .join(' '),
            onClick: () => {
              if (!opt.disabled) toggle(opt.value);
            },
          },
          opt.label
        )
      )
    );
  },
  { name: 'FilterChips' }
);

// ---------------------------------------------------------------------------
// ColorSwatchPicker
// ---------------------------------------------------------------------------

const SAFE_CSS_COLOR_RE =
  /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgb|hsl)a?\(\s*[0-9.%\s,/]+\))$/i;

export interface ColorSwatchOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface ColorSwatchPickerProps {
  options: readonly ColorSwatchOption[];
  label: string;
  value?: string | Signal<string>;
  defaultValue?: string;
  disabled?: boolean;
  className?: string;
  swatchClassName?: string;
  activeSwatchClassName?: string;
  onChange?: (value: string) => void;
}

/**
 * Accessible WAI-ARIA radiogroup color swatch selector with CSS color validation and keyboard nav.
 */
export const ColorSwatchPicker = defineComponent<ColorSwatchPickerProps>(
  (props) => {
    const safeOptions = (Array.isArray(props.options) ? props.options : []).filter((opt) =>
      SAFE_CSS_COLOR_RE.test(String(opt.value ?? '').trim())
    );
    const firstEnabled = safeOptions.find((o) => !o.disabled)?.value ?? safeOptions[0]?.value ?? '';
    const internal = signal(props.defaultValue ?? firstEnabled);
    const refs = safeOptions.map(() => createRef<HTMLButtonElement>());

    const getVal = (): string => {
      if (props.value && isReadableSignal(props.value)) return props.value.get();
      if (typeof props.value === 'string') return props.value;
      return internal.get();
    };
    const findNextEnabled = (start: number, dir: 1 | -1): number => {
      if (safeOptions.length === 0) return -1;
      for (let step = 0; step < safeOptions.length; step++) {
        const idx = (start + step * dir + safeOptions.length) % safeOptions.length;
        if (!safeOptions[idx].disabled) return idx;
      }
      return -1;
    };
    const commit = (idx: number, focus: boolean) => {
      if (props.disabled) return;
      const opt = safeOptions[idx];
      if (!opt || opt.disabled) return;
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(opt.value);
      } else if (typeof props.value !== 'string') {
        internal.set(opt.value);
      }
      props.onChange?.(opt.value);
      if (focus) refs[idx]?.current?.focus?.();
    };

    return h(
      'div',
      {
        role: 'radiogroup',
        'aria-label': props.label,
        'data-vwf-color-swatch-picker': '',
        className: props.className,
        style: { display: 'inline-flex', flexWrap: 'wrap', gap: '0.375rem', alignItems: 'center' },
      },
      safeOptions.map((opt, idx) =>
        h('button', {
          ref: refs[idx],
          type: 'button',
          role: 'radio',
          disabled: props.disabled === true || opt.disabled === true,
          'aria-label': opt.label,
          'aria-checked': () => (getVal() === opt.value ? 'true' : 'false'),
          'data-color': opt.value,
          tabIndex: () => {
            const cur = getVal();
            if (cur === opt.value && !opt.disabled) return 0;
            const hasActive = safeOptions.some((o) => o.value === cur && !o.disabled);
            return !hasActive && idx === findNextEnabled(0, 1) ? 0 : -1;
          },
          className: () =>
            [
              props.swatchClassName,
              getVal() === opt.value ? props.activeSwatchClassName : undefined,
            ]
              .filter(Boolean)
              .join(' '),
          style: { backgroundColor: opt.value },
          onClick: () => commit(idx, false),
          onKeyDown: (ev: KeyboardEvent) => {
            if (props.disabled) return;
            if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
              ev.preventDefault?.();
              const next = findNextEnabled(idx + 1, 1);
              if (next >= 0) commit(next, true);
            } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
              ev.preventDefault?.();
              const next = findNextEnabled(idx - 1, -1);
              if (next >= 0) commit(next, true);
            } else if (ev.key === 'Home') {
              ev.preventDefault?.();
              const next = findNextEnabled(0, 1);
              if (next >= 0) commit(next, true);
            } else if (ev.key === 'End') {
              ev.preventDefault?.();
              const next = findNextEnabled(safeOptions.length - 1, -1);
              if (next >= 0) commit(next, true);
            } else if (ev.key === ' ' || ev.key === 'Enter') {
              ev.preventDefault?.();
              commit(idx, false);
            }
          },
        })
      )
    );
  },
  { name: 'ColorSwatchPicker' }
);

// ---------------------------------------------------------------------------
// MeterBar
// ---------------------------------------------------------------------------

/**
 * Pure helper clamping a meter value to finite percentage 0..100.
 */
export function clampBarPercent(value: number, max = 100): number {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Number(Math.min(100, (value / safeMax) * 100).toFixed(1));
}

export interface MeterBarProps {
  label: string;
  value: number | (() => number) | { get: () => number };
  max?: number;
  unit?: string;
  className?: string;
  labelClassName?: string;
  trackClassName?: string;
  fillClassName?: string;
}

/**
 * Accessible quota/utilization meter bar using native role="progressbar" semantics.
 */
export const MeterBar = defineComponent<MeterBarProps>(
  (props) => {
    const max = typeof props.max === 'number' && Number.isFinite(props.max) && props.max > 0 ? props.max : 100;
    const readVal = (): number => {
      const raw = readSource(props.value);
      return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(0, raw)) : 0;
    };
    const pct = (): number => clampBarPercent(readVal(), max);
    return h(
      'div',
      { 'data-vwf-meter-bar': '', className: props.className },
      h(
        'div',
        {
          className: props.labelClassName,
          style: { display: 'flex', justifyContent: 'space-between', gap: '0.5rem' },
        },
        h('span', null, props.label),
        h('span', null, () =>
          props.unit ? `${readVal()}${props.unit} / ${max}${props.unit}` : `${pct()}%`
        )
      ),
      h(
        'div',
        {
          role: 'progressbar',
          'aria-label': props.label,
          'aria-valuemin': '0',
          'aria-valuemax': String(max),
          'aria-valuenow': () => String(readVal()),
          'aria-valuetext': () =>
            props.unit ? `${readVal()}${props.unit} of ${max}${props.unit}` : `${pct()}%`,
          className: props.trackClassName,
        },
        h('div', {
          className: props.fillClassName,
          style: () => ({ height: '100%', width: `${pct()}%`, transition: 'width 150ms ease' }),
        })
      )
    );
  },
  { name: 'MeterBar' }
);

// ---------------------------------------------------------------------------
// PinInput
// ---------------------------------------------------------------------------

/**
 * Pure helper sanitizing a PIN/OTP string to numeric or alphanumeric characters clamped to length.
 */
export function normalizePinCode(raw: string, length: number, mode: 'numeric' | 'alphanumeric' = 'numeric'): string {
  const safeLen = Number.isFinite(length) ? Math.min(12, Math.max(2, Math.floor(length))) : 6;
  const src = typeof raw === 'string' ? raw : '';
  const cleaned =
    mode === 'alphanumeric'
      ? src.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      : src.replace(/\D/g, '');
  return cleaned.slice(0, safeLen);
}

export interface PinInputProps {
  label: string;
  id?: string;
  length?: number;
  mode?: 'numeric' | 'alphanumeric';
  value?: string | Signal<string>;
  defaultValue?: string;
  disabled?: boolean;
  className?: string;
  slotClassName?: string;
  onChange?: (code: string) => void;
  onComplete?: (code: string) => void;
}

/**
 * Accessible OTP/PIN multi-slot input with auto-advance, Backspace retreat, and paste distribution.
 */
export const PinInput = defineComponent<PinInputProps>(
  (props) => {
    const autoId = useId('vwf-pin');
    const baseId = props.id ?? autoId;
    const length =
      typeof props.length === 'number' && Number.isFinite(props.length)
        ? Math.min(12, Math.max(2, Math.floor(props.length)))
        : 6;
    const mode = props.mode ?? 'numeric';
    const internal = signal(normalizePinCode(props.defaultValue ?? '', length, mode));
    const refs = Array.from({ length }, () => createRef<HTMLInputElement>());

    const getCode = (): string => {
      const raw =
        props.value && isReadableSignal(props.value)
          ? props.value.get()
          : typeof props.value === 'string'
            ? props.value
            : internal.get();
      return normalizePinCode(raw, length, mode);
    };
    const setCode = (nextRaw: string) => {
      if (props.disabled) return;
      const prev = getCode();
      const next = normalizePinCode(nextRaw, length, mode);
      if (props.value && isReadableSignal(props.value)) {
        props.value.set(next);
      } else if (typeof props.value !== 'string') {
        internal.set(next);
      }
      props.onChange?.(next);
      if (next.length === length && next !== prev) props.onComplete?.(next);
    };
    const setSlotChar = (index: number, raw: string) => {
      const chars = Array.from({ length }, (_, i) => getCode()[i] ?? '');
      const prevChar = chars[index] ?? '';
      const filtered = normalizePinCode(raw, length, mode);
      if (
        filtered.length === 2 &&
        prevChar &&
        (filtered[0] === prevChar || filtered[1] === prevChar)
      ) {
        const nextChar = filtered[0] === prevChar ? filtered[1] : filtered[0];
        chars[index] = nextChar;
        setCode(chars.join(''));
        if (index < length - 1) refs[index + 1]?.current?.focus?.();
        return;
      }
      if (filtered.length > 1) {
        for (let offset = 0; offset < filtered.length && index + offset < length; offset++) {
          chars[index + offset] = filtered[offset];
        }
        setCode(chars.join(''));
        const nextFocus = Math.min(length - 1, index + filtered.length);
        refs[nextFocus]?.current?.focus?.();
        return;
      }
      chars[index] = filtered[0] ?? '';
      setCode(chars.join(''));
      if (filtered.length === 1 && index < length - 1) {
        refs[index + 1]?.current?.focus?.();
      }
    };

    return h(
      'div',
      {
        role: 'group',
        'aria-label': props.label,
        'data-vwf-pin-input': '',
        className: props.className,
        style: { display: 'inline-flex', alignItems: 'center', gap: '0.375rem' },
      },
      Array.from({ length }, (_, idx) =>
        h('input', {
          ref: refs[idx],
          id: `${baseId}-${idx}`,
          type: 'text',
          inputMode: mode === 'numeric' ? 'numeric' : 'text',
          autoComplete: idx === 0 ? 'one-time-code' : 'off',
          maxLength: length,
          disabled: props.disabled === true,
          'aria-label': `${props.label} character ${idx + 1} of ${length}`,
          value: () => getCode()[idx] ?? '',
          className: props.slotClassName,
          onInput: (ev: Event) => {
            if (props.disabled) return;
            const raw = String((ev.target as HTMLInputElement | null)?.value ?? '');
            setSlotChar(idx, raw);
          },
          onKeyDown: (ev: KeyboardEvent) => {
            if (props.disabled) return;
            if (ev.key === 'Backspace' && !getCode()[idx] && idx > 0) {
              refs[idx - 1]?.current?.focus?.();
            } else if (ev.key === 'ArrowLeft' && idx > 0) {
              ev.preventDefault?.();
              refs[idx - 1]?.current?.focus?.();
            } else if (ev.key === 'ArrowRight' && idx < length - 1) {
              ev.preventDefault?.();
              refs[idx + 1]?.current?.focus?.();
            } else if (ev.key === 'Home') {
              ev.preventDefault?.();
              refs[0]?.current?.focus?.();
            } else if (ev.key === 'End') {
              ev.preventDefault?.();
              refs[length - 1]?.current?.focus?.();
            }
          },
        })
      )
    );
  },
  { name: 'PinInput' }
);

// ---------------------------------------------------------------------------
// Sparkline
// ---------------------------------------------------------------------------

export interface SparklineGeometry {
  points: string;
  areaPoints: string;
  count: number;
  min: number;
  max: number;
  latest: number;
}

/**
 * Pure helper computing SVG polyline/area coordinates for finite numeric series.
 */
export function computeSparklineGeometry(
  values: readonly number[],
  width = 160,
  height = 40,
  padding = 3
): SparklineGeometry {
  const w = Number.isFinite(width) && width > 8 ? width : 160;
  const hPx = Number.isFinite(height) && height > 8 ? height : 40;
  const pad = Number.isFinite(padding) && padding >= 0 ? Math.min(padding, Math.min(w, hPx) / 4) : 3;
  const clean = Array.isArray(values)
    ? values.filter((n) => typeof n === 'number' && Number.isFinite(n))
    : [];
  if (clean.length === 0) {
    return { points: '', areaPoints: '', count: 0, min: 0, max: 0, latest: 0 };
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const latest = clean[clean.length - 1]!;
  const span = max - min || 1;
  const innerW = Math.max(1, w - pad * 2);
  const innerH = Math.max(1, hPx - pad * 2);
  const baselineY = Number((hPx - pad).toFixed(1));
  if (clean.length === 1) {
    const midY = Number((hPx / 2).toFixed(1));
    const pts = `${pad.toFixed(1)},${midY} ${(w - pad).toFixed(1)},${midY}`;
    const area = `${pad.toFixed(1)},${baselineY} ${pts} ${(w - pad).toFixed(1)},${baselineY}`;
    return { points: pts, areaPoints: area, count: 1, min, max, latest };
  }
  const coords = clean.map((val, idx) => {
    const x = pad + (idx / (clean.length - 1)) * innerW;
    const y = pad + (1 - (val - min) / span) * innerH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const firstX = pad.toFixed(1);
  const lastX = (w - pad).toFixed(1);
  return {
    points: coords.join(' '),
    areaPoints: `${firstX},${baselineY} ${coords.join(' ')} ${lastX},${baselineY}`,
    count: clean.length,
    min,
    max,
    latest,
  };
}

export interface SparklineProps {
  label: string;
  values: readonly number[] | (() => readonly number[]) | { get: () => readonly number[] };
  width?: number;
  height?: number;
  stroke?: string;
  strokeWidth?: number;
  showArea?: boolean;
  className?: string;
}

/**
 * Zero-dependency SVG trend sparkline with strict CSS color allowlisting and accessible summary label.
 */
export const Sparkline = defineComponent<SparklineProps>(
  (props) => {
    const w = typeof props.width === 'number' && Number.isFinite(props.width) && props.width > 8 ? props.width : 160;
    const hPx = typeof props.height === 'number' && Number.isFinite(props.height) && props.height > 8 ? props.height : 40;
    const strokeRaw = typeof props.stroke === 'string' ? props.stroke.trim() : '';
    const stroke = SAFE_CSS_COLOR_RE.test(strokeRaw) ? strokeRaw : '#2563eb';
    const sw =
      typeof props.strokeWidth === 'number' && Number.isFinite(props.strokeWidth) && props.strokeWidth > 0
        ? Math.min(8, props.strokeWidth)
        : 2;
    const readValues = (): readonly number[] => {
      const raw = readSource(props.values);
      return Array.isArray(raw) ? raw : [];
    };
    const geom = (): SparklineGeometry => computeSparklineGeometry(readValues(), w, hPx);

    return h(
      'svg',
      {
        role: 'img',
        'data-vwf-sparkline': '',
        viewBox: `0 0 ${w} ${hPx}`,
        width: String(w),
        height: String(hPx),
        fill: 'none',
        className: props.className,
        'aria-label': () => {
          const g = geom();
          return g.count === 0
            ? `${props.label}: no data`
            : `${props.label}: ${g.count} points, min ${g.min}, max ${g.max}, latest ${g.latest}`;
        },
      },
      props.showArea === true
        ? h('polygon', {
            points: () => geom().areaPoints,
            fill: stroke,
            'fill-opacity': '0.14',
          })
        : null,
      h('polyline', {
        points: () => geom().points,
        fill: 'none',
        stroke,
        'stroke-width': String(sw),
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      })
    );
  },
  { name: 'Sparkline' }
);

// ---------------------------------------------------------------------------
// InlineAlert
// ---------------------------------------------------------------------------

export type InlineAlertTone = 'info' | 'success' | 'warning' | 'danger';

export interface InlineAlertProps {
  tone?: InlineAlertTone;
  title?: string;
  message: string | (() => string);
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
  titleClassName?: string;
  actionClassName?: string;
}

/**
 * Compact inline status or validation callout using role="status" (info/success) or role="alert" (warning/danger).
 */
export const InlineAlert = defineComponent<InlineAlertProps>(
  (props) => {
    const tone: InlineAlertTone = props.tone ?? 'info';
    const role = tone === 'warning' || tone === 'danger' ? 'alert' : 'status';
    return h(
      'div',
      {
        role,
        'aria-live': role === 'alert' ? 'assertive' : 'polite',
        'data-vwf-inline-alert': tone,
        className: props.className,
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
      },
      h(
        'div',
        null,
        props.title
          ? h('strong', { className: props.titleClassName, style: { marginRight: '0.35rem' } }, props.title)
          : null,
        h('span', null, () => (typeof props.message === 'function' ? props.message() : props.message))
      ),
      props.actionLabel && props.onAction
        ? h(
            'button',
            {
              type: 'button',
              className: props.actionClassName,
              onClick: () => props.onAction?.(),
            },
            props.actionLabel
          )
        : null
    );
  },
  { name: 'InlineAlert' }
);

// ---------------------------------------------------------------------------
// ToggleButton
// ---------------------------------------------------------------------------

export interface ToggleButtonProps {
  label: string;
  pressedLabel?: string;
  unpressedLabel?: string;
  pressed?: boolean | Signal<boolean>;
  defaultPressed?: boolean;
  disabled?: boolean;
  className?: string;
  pressedClassName?: string;
  unpressedClassName?: string;
  onChange?: (pressed: boolean) => void;
}

/**
 * Accessible pressed-state action toggle implementing WAI-ARIA aria-pressed button semantics.
 */
export const ToggleButton = defineComponent<ToggleButtonProps>(
  (props) => {
    const internal = signal(props.defaultPressed === true);
    const isPressed = (): boolean => {
      if (props.pressed !== undefined && isReadableSignal(props.pressed)) {
        return props.pressed.get() === true;
      }
      if (typeof props.pressed === 'boolean') return props.pressed;
      return internal.get();
    };
    const toggle = () => {
      if (props.disabled) return;
      const next = !isPressed();
      if (props.pressed !== undefined && isReadableSignal(props.pressed)) {
        props.pressed.set(next);
      } else if (typeof props.pressed !== 'boolean') {
        internal.set(next);
      }
      props.onChange?.(next);
    };
    return h(
      'button',
      {
        type: 'button',
        disabled: props.disabled === true,
        'data-vwf-toggle-button': '',
        'data-state': () => (isPressed() ? 'on' : 'off'),
        'aria-pressed': () => String(isPressed()),
        'aria-label': props.label,
        className: () =>
          [props.className, isPressed() ? props.pressedClassName : props.unpressedClassName]
            .filter(Boolean)
            .join(' '),
        onClick: toggle,
      },
      () => (isPressed() ? (props.pressedLabel ?? props.label) : (props.unpressedLabel ?? props.label))
    );
  },
  { name: 'ToggleButton' }
);

// ---------------------------------------------------------------------------
// SearchField
// ---------------------------------------------------------------------------

export interface SearchFieldProps {
  label: string;
  id?: string;
  placeholder?: string;
  value?: string | Signal<string>;
  defaultValue?: string;
  disabled?: boolean;
  resultCount?: number | (() => number) | { get: () => number };
  className?: string;
  inputClassName?: string;
  clearButtonClassName?: string;
  countClassName?: string;
  onChange?: (query: string) => void;
  onSubmit?: (query: string) => void;
}

/**
 * Accessible search landmark input with Escape-to-clear, clear button focus restore, and live result count.
 */
export const SearchField = defineComponent<SearchFieldProps>(
  (props) => {
    const autoId = useId('vwf-search');
    const id = props.id ?? autoId;
    const inputRef = createRef<HTMLInputElement>();
    const internal = signal(props.defaultValue ?? '');
    const getQuery = (): string => {
      if (props.value !== undefined && isReadableSignal(props.value)) return props.value.get();
      if (typeof props.value === 'string') return props.value;
      return internal.get();
    };
    const setQuery = (next: string) => {
      if (props.value !== undefined && isReadableSignal(props.value)) {
        props.value.set(next);
      } else if (typeof props.value !== 'string') {
        internal.set(next);
      }
      props.onChange?.(next);
    };
    const readCount = (): number | undefined => {
      const raw = readSource(props.resultCount);
      return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
    };

    return h(
      'div',
      {
        role: 'search',
        'aria-label': props.label,
        'data-vwf-search-field': '',
        className: props.className,
        style: { display: 'flex', alignItems: 'center', gap: '0.375rem' },
      },
      h('input', {
        ref: inputRef,
        id,
        type: 'search',
        disabled: props.disabled === true,
        placeholder: props.placeholder,
        'aria-label': props.label,
        value: getQuery,
        className: props.inputClassName,
        style: { flex: '1', minWidth: '0' },
        onInput: (ev: Event) => {
          if (props.disabled) return;
          setQuery(String((ev.target as HTMLInputElement | null)?.value ?? ''));
        },
        onKeyDown: (ev: KeyboardEvent) => {
          if (props.disabled) return;
          if (ev.key === 'Escape' && getQuery().length > 0) {
            ev.preventDefault?.();
            ev.stopPropagation?.();
            setQuery('');
          } else if (ev.key === 'Enter') {
            props.onSubmit?.(getQuery());
          }
        },
      }),
      Show({
        when: () => getQuery().length > 0 && props.disabled !== true,
        children: () =>
          h(
            'button',
            {
              type: 'button',
              'aria-label': `Clear ${props.label}`,
              className: props.clearButtonClassName,
              onClick: () => {
                setQuery('');
                inputRef.current?.focus?.();
              },
            },
            '×'
          ),
      }),
      props.resultCount !== undefined
        ? h(
            'span',
            {
              role: 'status',
              'aria-live': 'polite',
              className: props.countClassName,
            },
            () => {
              const count = readCount();
              return count === undefined ? '' : `${count} ${count === 1 ? 'match' : 'matches'}`;
            }
          )
        : null
    );
  },
  { name: 'SearchField' }
);

// ---------------------------------------------------------------------------
// KeyValueEditor
// ---------------------------------------------------------------------------

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
}

/**
 * Pure helper returning unique lowercased duplicate keys (ignoring blank keys) in sorted order.
 */
export function findDuplicateKeys(rows: readonly Pick<KeyValueRow, 'key'>[]): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const k = String(row.key ?? '').trim().toLowerCase();
    if (!k) continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([key]) => key)
    .sort();
}

export interface KeyValueEditorProps {
  label: string;
  rows?: KeyValueRow[] | Signal<KeyValueRow[]>;
  defaultRows?: KeyValueRow[];
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  addButtonLabel?: string;
  maxRows?: number;
  className?: string;
  inputClassName?: string;
  addButtonClassName?: string;
  removeButtonClassName?: string;
  warningClassName?: string;
  onChange?: (rows: KeyValueRow[]) => void;
}

/**
 * Keyed dynamic key-value pair editor (env vars, headers, metadata) with live duplicate-key alerts.
 */
export const KeyValueEditor = defineComponent<KeyValueEditorProps>(
  (props) => {
    const autoId = useId('vwf-kv');
    let nextSeq = 1;
    const makeId = () => `${autoId}-${nextSeq++}`;
    const maxRows =
      typeof props.maxRows === 'number' && Number.isFinite(props.maxRows) && props.maxRows > 0
        ? Math.floor(props.maxRows)
        : 50;
    const initial = (props.defaultRows ?? []).map((r) => ({ ...r, id: r.id || makeId() }));
    const internal = signal<KeyValueRow[]>(initial);

    const getRows = (): KeyValueRow[] => {
      if (props.rows && isReadableSignal(props.rows)) return props.rows.get();
      if (Array.isArray(props.rows)) return props.rows;
      return internal.get();
    };
    const setRows = (next: KeyValueRow[]) => {
      if (props.rows && isReadableSignal(props.rows)) {
        props.rows.set(next);
      } else if (!Array.isArray(props.rows)) {
        internal.set(next);
      }
      props.onChange?.(next);
    };
    const updateField = (rowId: string, field: 'key' | 'value', nextVal: string) => {
      const next = getRows().map((r) => (r.id === rowId ? { ...r, [field]: nextVal } : r));
      setRows(next);
    };
    const duplicates = () => findDuplicateKeys(getRows());

    return h(
      'div',
      {
        role: 'group',
        'aria-label': props.label,
        'data-vwf-kv-editor': '',
        className: props.className,
        style: { display: 'flex', flexDirection: 'column', gap: '0.375rem' },
      },
      For({
        each: getRows,
        keyFn: (row) => row.id,
        children: (row) => {
          const getRow = () => getRows().find((r) => r.id === row.id);
          const getPos = () => getRows().findIndex((r) => r.id === row.id) + 1;
          return h(
            'div',
            {
              'data-vwf-kv-row': row.id,
              style: { display: 'flex', alignItems: 'center', gap: '0.375rem' },
            },
            h('input', {
              type: 'text',
              value: () => getRow()?.key ?? '',
              placeholder: props.keyPlaceholder ?? 'KEY',
              'aria-label': () => `${props.label} key ${getPos()}`,
              className: props.inputClassName,
              style: { flex: '1', minWidth: '0' },
              onInput: (ev: Event) =>
                updateField(row.id, 'key', String((ev.target as HTMLInputElement | null)?.value ?? '')),
            }),
            h('input', {
              type: 'text',
              value: () => getRow()?.value ?? '',
              placeholder: props.valuePlaceholder ?? 'value',
              'aria-label': () => `${props.label} value ${getPos()}`,
              className: props.inputClassName,
              style: { flex: '1', minWidth: '0' },
              onInput: (ev: Event) =>
                updateField(row.id, 'value', String((ev.target as HTMLInputElement | null)?.value ?? '')),
            }),
            h(
              'button',
              {
                type: 'button',
                'aria-label': () => `Remove ${props.label} row ${getPos()}`,
                className: props.removeButtonClassName,
                onClick: () => setRows(getRows().filter((r) => r.id !== row.id)),
              },
              '×'
            )
          );
        },
      }),
      Show({
        when: () => duplicates().length > 0,
        children: () =>
          h(
            'p',
            { role: 'alert', className: props.warningClassName },
            () => `Duplicate keys: ${duplicates().join(', ')}`
          ),
      }),
      h(
        'div',
        null,
        h(
          'button',
          {
            type: 'button',
            disabled: () => getRows().length >= maxRows,
            className: props.addButtonClassName,
            onClick: () => {
              const curr = getRows();
              if (curr.length >= maxRows) return;
              setRows([...curr, { id: makeId(), key: '', value: '' }]);
            },
          },
          props.addButtonLabel ?? '+ Add row'
        )
      )
    );
  },
  { name: 'KeyValueEditor' }
);

// ---------------------------------------------------------------------------
// ProgressRing
// ---------------------------------------------------------------------------

export interface ProgressRingMetrics {
  percent: number;
  radius: number;
  circumference: number;
  dashOffset: number;
}

/**
 * Pure helper computing finite SVG stroke-dashoffset geometry for circular progress rings.
 */
export function computeProgressRingMetrics(
  value: number,
  max = 100,
  size = 48,
  strokeWidth = 5
): ProgressRingMetrics {
  const safeSize = Number.isFinite(size) && size >= 16 ? size : 48;
  const safeStroke =
    Number.isFinite(strokeWidth) && strokeWidth > 0 ? Math.min(safeSize / 3, strokeWidth) : 5;
  const radius = Math.max(1, (safeSize - safeStroke) / 2);
  const circumference = Number((2 * Math.PI * radius).toFixed(2));
  const percent = clampBarPercent(value, max);
  const dashOffset = Number((circumference * (1 - percent / 100)).toFixed(2));
  return { percent, radius, circumference, dashOffset };
}

export interface ProgressRingProps {
  label: string;
  value: number | (() => number) | { get: () => number };
  max?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  showValue?: boolean;
  className?: string;
  textClassName?: string;
}

/**
 * Zero-dependency SVG circular progress indicator using native role="progressbar" semantics.
 */
export const ProgressRing = defineComponent<ProgressRingProps>(
  (props) => {
    const max = typeof props.max === 'number' && Number.isFinite(props.max) && props.max > 0 ? props.max : 100;
    const size = typeof props.size === 'number' && Number.isFinite(props.size) && props.size >= 16 ? props.size : 48;
    const sw =
      typeof props.strokeWidth === 'number' && Number.isFinite(props.strokeWidth) && props.strokeWidth > 0
        ? Math.min(size / 3, props.strokeWidth)
        : 5;
    const colorRaw = typeof props.color === 'string' ? props.color.trim() : '';
    const color = SAFE_CSS_COLOR_RE.test(colorRaw) ? colorRaw : '#2563eb';
    const trackRaw = typeof props.trackColor === 'string' ? props.trackColor.trim() : '';
    const trackColor = SAFE_CSS_COLOR_RE.test(trackRaw) ? trackRaw : '#cbd5e1';
    const center = size / 2;

    const readVal = (): number => {
      const raw = readSource(props.value);
      return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(0, raw)) : 0;
    };
    const metrics = () => computeProgressRingMetrics(readVal(), max, size, sw);

    return h(
      'div',
      {
        role: 'progressbar',
        'aria-label': props.label,
        'aria-valuemin': '0',
        'aria-valuemax': String(max),
        'aria-valuenow': () => String(readVal()),
        'aria-valuetext': () => `${metrics().percent}%`,
        'data-vwf-progress-ring': '',
        className: props.className,
        style: {
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: `${size}px`,
          height: `${size}px`,
        },
      },
      h(
        'svg',
        {
          width: String(size),
          height: String(size),
          viewBox: `0 0 ${size} ${size}`,
          'aria-hidden': 'true',
          fill: 'none',
        },
        h('circle', {
          cx: String(center),
          cy: String(center),
          r: String(metrics().radius),
          stroke: trackColor,
          'stroke-width': String(sw),
          'stroke-opacity': '0.35',
        }),
        h('circle', {
          cx: String(center),
          cy: String(center),
          r: String(metrics().radius),
          stroke: color,
          'stroke-width': String(sw),
          'stroke-linecap': 'round',
          'stroke-dasharray': String(metrics().circumference),
          'stroke-dashoffset': () => String(metrics().dashOffset),
          transform: `rotate(-90 ${center} ${center})`,
        })
      ),
      props.showValue !== false
        ? h(
            'span',
            {
              className: props.textClassName,
              style: { position: 'absolute', fontSize: '10px', fontWeight: '600', lineHeight: '1' },
            },
            () => `${Math.round(metrics().percent)}%`
          )
        : null
    );
  },
  { name: 'ProgressRing' }
);

// ---------------------------------------------------------------------------
// MultiSelect
// ---------------------------------------------------------------------------

export interface MultiSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/**
 * Pure helper toggling a value inside a deduplicated selection array with optional maxSelected cap.
 */
export function toggleMultiSelectValue(
  selected: readonly string[],
  value: string,
  maxSelected?: number
): string[] {
  const unique = Array.from(new Set(selected));
  if (unique.includes(value)) {
    return unique.filter((v) => v !== value);
  }
  if (typeof maxSelected === 'number' && Number.isFinite(maxSelected) && maxSelected > 0) {
    if (unique.length >= Math.floor(maxSelected)) return unique;
  }
  return [...unique, value];
}

export interface MultiSelectProps {
  label: string;
  options: readonly MultiSelectOption[];
  selected?: string[] | Signal<string[]>;
  defaultSelected?: string[];
  placeholder?: string;
  maxSelected?: number;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  listboxClassName?: string;
  optionClassName?: string;
  selectedOptionClassName?: string;
  onChange?: (selected: string[]) => void;
}

/**
 * Accessible dropdown multi-select implementing WAI-ARIA aria-multiselectable listbox semantics.
 */
export const MultiSelect = defineComponent<MultiSelectProps>(
  (props) => {
    const autoId = useId('vwf-ms');
    const listId = `${autoId}-list`;
    const open = signal(false);
    const rootRef = createRef<HTMLDivElement>();
    const triggerRef = createRef<HTMLButtonElement>();
    const internal = signal<string[]>(Array.from(new Set(props.defaultSelected ?? [])));

    const getSelected = (): string[] => {
      if (props.selected && isReadableSignal(props.selected)) return props.selected.get();
      if (Array.isArray(props.selected)) return props.selected;
      return internal.get();
    };
    const setSelected = (next: string[]) => {
      if (props.selected && isReadableSignal(props.selected)) {
        props.selected.set(next);
      } else if (!Array.isArray(props.selected)) {
        internal.set(next);
      }
      props.onChange?.(next);
    };
    const close = (restoreFocus = false) => {
      if (!open.get()) return;
      open.set(false);
      if (restoreFocus) triggerRef.current?.focus?.();
    };
    const getEnabledOptions = (): HTMLButtonElement[] => {
      const root = rootRef.current as unknown as {
        querySelectorAll?: (sel: string) => ArrayLike<HTMLButtonElement>;
      } | null;
      if (!root?.querySelectorAll) return [];
      return Array.from(root.querySelectorAll('[role="option"]')).filter(
        (el) => !el.disabled && el.getAttribute?.('aria-disabled') !== 'true'
      );
    };
    const focusOption = (index: number) => {
      const enabled = getEnabledOptions();
      if (enabled.length === 0) return;
      const wrapped = ((index % enabled.length) + enabled.length) % enabled.length;
      enabled[wrapped]?.focus?.();
    };

    onMount(() => {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
      const onDocClick = (ev: Event) => {
        if (!open.get()) return;
        const target = ev.target as Node | null;
        if (
          target &&
          rootRef.current &&
          typeof rootRef.current.contains === 'function' &&
          !rootRef.current.contains(target)
        ) {
          close(false);
        }
      };
      document.addEventListener('pointerdown', onDocClick);
      onCleanup(() => document.removeEventListener?.('pointerdown', onDocClick));
    });

    const summaryText = (): string => {
      const sel = getSelected();
      if (sel.length === 0) return props.placeholder ?? 'Select options...';
      if (sel.length <= 2) {
        return sel
          .map((v) => props.options.find((o) => o.value === v)?.label ?? v)
          .join(', ');
      }
      return `${sel.length} selected`;
    };

    return h(
      'div',
      {
        ref: rootRef,
        'data-vwf-multiselect': '',
        className: props.className,
        style: { position: 'relative', display: 'inline-block' },
        onKeyDown: (ev: KeyboardEvent) => {
          if (ev.key === 'Escape' && open.get()) {
            ev.preventDefault?.();
            ev.stopPropagation?.();
            close(true);
            return;
          }
          if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp' && ev.key !== 'Home' && ev.key !== 'End') {
            return;
          }
          if (!open.get()) {
            if (props.disabled || (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp')) return;
            ev.preventDefault?.();
            open.set(true);
            const targetIdx = ev.key === 'ArrowUp' ? -1 : 0;
            if (getEnabledOptions().length > 0) focusOption(targetIdx);
            else if (typeof queueMicrotask === 'function') queueMicrotask(() => focusOption(targetIdx));
            return;
          }
          const enabled = getEnabledOptions();
          if (enabled.length === 0) return;
          ev.preventDefault?.();
          const active = ev.target ?? (typeof document !== 'undefined' ? document.activeElement : null);
          const cur = enabled.indexOf(active as HTMLButtonElement);
          if (ev.key === 'Home') focusOption(0);
          else if (ev.key === 'End') focusOption(enabled.length - 1);
          else if (ev.key === 'ArrowDown') focusOption(cur < 0 ? 0 : cur + 1);
          else focusOption(cur < 0 ? enabled.length - 1 : cur - 1);
        },
        onFocusOut: (ev: FocusEvent) => {
          if (!open.get()) return;
          const next = ev.relatedTarget as Node | null;
          if (
            next &&
            rootRef.current &&
            typeof rootRef.current.contains === 'function' &&
            !rootRef.current.contains(next)
          ) {
            close(false);
          }
        },
      },
      h(
        'button',
        {
          ref: triggerRef,
          type: 'button',
          disabled: props.disabled === true,
          'aria-label': props.label,
          'aria-haspopup': 'listbox',
          'aria-expanded': () => String(open.get()),
          'aria-controls': listId,
          className: props.triggerClassName,
          onClick: () => {
            if (props.disabled) return;
            open.set(!open.get());
          },
        },
        summaryText
      ),
      Show({
        when: () => open.get(),
        children: () =>
          h(
            'div',
            {
              id: listId,
              role: 'listbox',
              'aria-label': props.label,
              'aria-multiselectable': 'true',
              className: props.listboxClassName,
              style: {
                position: 'absolute',
                left: '0',
                top: '100%',
                zIndex: '40',
                minWidth: '100%',
                marginTop: '0.25rem',
                display: 'flex',
                flexDirection: 'column',
              },
            },
            props.options.map((opt) =>
              h(
                'button',
                {
                  type: 'button',
                  role: 'option',
                  disabled: opt.disabled === true,
                  'aria-selected': () => String(getSelected().includes(opt.value)),
                  className: () =>
                    [
                      props.optionClassName,
                      getSelected().includes(opt.value) ? props.selectedOptionClassName : '',
                    ]
                      .filter(Boolean)
                      .join(' '),
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    textAlign: 'left',
                  },
                  onClick: () => {
                    if (props.disabled || opt.disabled) return;
                    setSelected(toggleMultiSelectValue(getSelected(), opt.value, props.maxSelected));
                  },
                },
                h('span', null, opt.label),
                h('span', { 'aria-hidden': 'true' }, () =>
                  getSelected().includes(opt.value) ? '✓' : ''
                )
              )
            )
          ),
      })
    );
  },
  { name: 'MultiSelect' }
);

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
}

/**
 * Pure helper summarizing checklist completion count and rounded percentage.
 */
export function computeChecklistProgress(items: readonly Pick<ChecklistItem, 'checked'>[]): {
  done: number;
  total: number;
  percent: number;
} {
  const total = items.length;
  if (total === 0) return { done: 0, total: 0, percent: 0 };
  const done = items.filter((item) => item.checked === true).length;
  return { done, total, percent: Math.round((done / total) * 100) };
}

export interface ChecklistProps {
  label: string;
  items?: ChecklistItem[] | Signal<ChecklistItem[]>;
  defaultItems?: ChecklistItem[];
  className?: string;
  headerClassName?: string;
  itemClassName?: string;
  checkedLabelClassName?: string;
  onChange?: (items: ChecklistItem[]) => void;
}

/**
 * Accessible interactive task checklist with keyed rows and live completion status announcement.
 */
export const Checklist = defineComponent<ChecklistProps>(
  (props) => {
    const autoId = useId('vwf-cl');
    const internal = signal<ChecklistItem[]>((props.defaultItems ?? []).map((i) => ({ ...i })));

    const getItems = (): ChecklistItem[] => {
      if (props.items && isReadableSignal(props.items)) return props.items.get();
      if (Array.isArray(props.items)) return props.items;
      return internal.get();
    };
    const toggleItem = (id: string) => {
      const current = getItems();
      const target = current.find((item) => item.id === id);
      if (!target || target.disabled) return;
      const next = current.map((item) =>
        item.id === id ? { ...item, checked: !item.checked } : item
      );
      if (props.items && isReadableSignal(props.items)) {
        props.items.set(next);
      } else if (!Array.isArray(props.items)) {
        internal.set(next);
      }
      props.onChange?.(next);
    };
    const isChecked = (id: string) => getItems().some((i) => i.id === id && i.checked);
    const summary = () => {
      const p = computeChecklistProgress(getItems());
      return `${p.done} of ${p.total} done (${p.percent}%)`;
    };

    return h(
      'div',
      {
        role: 'group',
        'aria-label': props.label,
        'data-vwf-checklist': '',
        className: props.className,
        style: { display: 'flex', flexDirection: 'column', gap: '0.375rem' },
      },
      h(
        'div',
        {
          className: props.headerClassName,
          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
        },
        h('span', null, props.label),
        h('span', { role: 'status', 'aria-live': 'polite' }, summary)
      ),
      For({
        each: getItems,
        keyFn: (item) => item.id,
        children: (item) => {
          const inputId = `${autoId}-${item.id}`;
          return h(
            'div',
            {
              className: props.itemClassName,
              style: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
            },
            h('input', {
              id: inputId,
              type: 'checkbox',
              disabled: item.disabled === true,
              checked: () => isChecked(item.id),
              onChange: () => toggleItem(item.id),
            }),
            h(
              'label',
              {
                for: inputId,
                className: () => (isChecked(item.id) ? props.checkedLabelClassName ?? '' : ''),
                style: () => ({
                  textDecoration: isChecked(item.id) ? 'line-through' : 'none',
                  cursor: item.disabled ? 'not-allowed' : 'pointer',
                }),
              },
              item.label
            )
          );
        },
      })
    );
  },
  { name: 'Checklist' }
);

// ---------------------------------------------------------------------------
// StatusDot
// ---------------------------------------------------------------------------

export type StatusDotTone = 'neutral' | 'online' | 'away' | 'busy' | 'error' | 'offline';

const STATUS_DOT_COLORS: Record<StatusDotTone, string> = {
  neutral: '#94a3b8',
  online: '#10b981',
  away: '#f59e0b',
  busy: '#f97316',
  error: '#ef4444',
  offline: '#64748b',
};

export interface StatusDotProps {
  tone?: StatusDotTone;
  label: string;
  showLabel?: boolean;
  size?: number;
  className?: string;
  labelClassName?: string;
}

/**
 * Compact semantic status indicator dot with accessible role="status" announcement.
 */
export const StatusDot = defineComponent<StatusDotProps>(
  (props) => {
    const tone: StatusDotTone =
      props.tone && Object.prototype.hasOwnProperty.call(STATUS_DOT_COLORS, props.tone)
        ? props.tone
        : 'neutral';
    const size =
      typeof props.size === 'number' && Number.isFinite(props.size)
        ? Math.min(24, Math.max(6, Math.round(props.size)))
        : 8;
    return h(
      'span',
      {
        role: 'status',
        'aria-label': props.label,
        'data-vwf-status-dot': tone,
        className: props.className,
        style: { display: 'inline-flex', alignItems: 'center', gap: '0.375rem' },
      },
      h('span', {
        'aria-hidden': 'true',
        style: {
          display: 'inline-block',
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '9999px',
          backgroundColor: STATUS_DOT_COLORS[tone],
          flexShrink: '0',
        },
      }),
      props.showLabel !== false
        ? h('span', { className: props.labelClassName }, props.label)
        : null
    );
  },
  { name: 'StatusDot' }
);

// ---------------------------------------------------------------------------
// JsonViewer
// ---------------------------------------------------------------------------

/**
 * Pure helper serializing arbitrary JS values safely with cycle detection, BigInt formatting, and depth clamp.
 */
export function safeFormatJson(value: unknown, maxDepth = 4, indent = 2): string {
  const depthLimit =
    Number.isFinite(maxDepth) ? Math.min(12, Math.max(1, Math.floor(maxDepth))) : 4;
  const safeIndent = Number.isFinite(indent) ? Math.min(8, Math.max(0, Math.floor(indent))) : 2;
  const seen = new WeakSet<object>();

  const clone = (node: unknown, depth: number): unknown => {
    if (node === null || node === undefined) return node;
    const t = typeof node;
    if (t === 'bigint') return `${String(node)}n`;
    if (t === 'function') return `[Function${(node as Function).name ? `: ${(node as Function).name}` : ''}]`;
    if (t === 'symbol') return String(node);
    if (t !== 'object') return node;
    const obj = node as object;
    if (seen.has(obj)) return '[Circular]';
    if (depth >= depthLimit) return Array.isArray(obj) ? `[Array(${obj.length})]` : '[Object]';
    seen.add(obj);
    try {
      if (obj instanceof Date) return Number.isNaN(obj.getTime()) ? 'Invalid Date' : obj.toISOString();
      if (obj instanceof RegExp) return String(obj);
      if (obj instanceof Error) {
        return obj.cause !== undefined
          ? { name: obj.name, message: obj.message, cause: clone(obj.cause, depth + 1) }
          : { name: obj.name, message: obj.message };
      }
      if (obj instanceof Map) {
        return Array.from(obj.entries(), ([k, v]) => [clone(k, depth + 1), clone(v, depth + 1)]);
      }
      if (obj instanceof Set) {
        return Array.from(obj, (v) => clone(v, depth + 1));
      }
      if (Array.isArray(obj)) return obj.map((item) => clone(item, depth + 1));
      const out: Record<string, unknown> = Object.create(null);
      for (const [k, v] of Object.entries(obj)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = clone(v, depth + 1);
      }
      return out;
    } finally {
      seen.delete(obj);
    }
  };

  try {
    return JSON.stringify(clone(value, 0), null, safeIndent) ?? 'undefined';
  } catch {
    return '"[Unserializable]"';
  }
}

export interface JsonViewerProps {
  label: string;
  data: unknown | (() => unknown) | { get: () => unknown };
  maxDepth?: number;
  defaultOpen?: boolean;
  className?: string;
  headerClassName?: string;
  buttonClassName?: string;
  preClassName?: string;
}

/**
 * Cycle-safe, BigInt-safe, XSS-safe collapsible JSON inspector with built-in CopyButton.
 */
export const JsonViewer = defineComponent<JsonViewerProps>(
  (props) => {
    const autoId = useId('vwf-json');
    const preId = `${autoId}-pre`;
    const open = signal(props.defaultOpen !== false);
    const formatted = () => safeFormatJson(readSource(props.data), props.maxDepth ?? 4);

    return h(
      'figure',
      {
        'aria-label': props.label,
        'data-vwf-json-viewer': '',
        className: props.className,
        style: { margin: '0' },
      },
      h(
        'figcaption',
        {
          className: props.headerClassName,
          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
        },
        h(
          'button',
          {
            type: 'button',
            'aria-expanded': () => String(open.get()),
            'aria-controls': preId,
            className: props.buttonClassName,
            onClick: () => open.set(!open.get()),
          },
          () => `${open.get() ? '▾' : '▸'} ${props.label}`
        ),
        h(CopyButton, {
          value: formatted,
          label: `Copy ${props.label}`,
          copiedLabel: 'Copied',
          className: props.buttonClassName,
        })
      ),
      Show({
        when: () => open.get(),
        children: () =>
          h(
            'pre',
            { id: preId, className: props.preClassName, style: { margin: '0', overflowX: 'auto' } },
            h('code', null, formatted)
          ),
      })
    );
  },
  { name: 'JsonViewer' }
);

// ---------------------------------------------------------------------------
// SkipLink
// ---------------------------------------------------------------------------

const SAFE_HASH_ID_RE = /^[A-Za-z][A-Za-z0-9_.:-]*$/;
const SAFE_CSS_LENGTH_RE = /^(?:0|[1-9]\d*(?:\.\d+)?|\.\d+)(?:px|rem|em|vh|vw|%)$/;

export interface SkipLinkProps {
  targetId: string;
  label?: string;
  className?: string;
}

/**
 * Keyboard-accessible skip-to-content anchor with safe fragment-ID allowlisting.
 */
export const SkipLink = defineComponent<SkipLinkProps>(
  (props) => {
    const id =
      typeof props.targetId === 'string' && SAFE_HASH_ID_RE.test(props.targetId.trim())
        ? props.targetId.trim()
        : 'main-content';
    return h(
      'a',
      {
        href: `#${id}`,
        'data-vwf-skip-link': '',
        className: props.className,
      },
      props.label ?? 'Skip to main content'
    );
  },
  { name: 'SkipLink' }
);

// ---------------------------------------------------------------------------
// Spinner
// ---------------------------------------------------------------------------

export interface SpinnerProps {
  label?: string;
  size?: number;
  color?: string;
  className?: string;
}

/**
 * Accessible indeterminate SVG loading indicator with CSS color allowlisting.
 */
export const Spinner = defineComponent<SpinnerProps>(
  (props) => {
    const size =
      typeof props.size === 'number' && Number.isFinite(props.size)
        ? Math.min(128, Math.max(8, Math.round(props.size)))
        : 20;
    const stroke =
      typeof props.color === 'string' && SAFE_CSS_COLOR_RE.test(props.color.trim())
        ? props.color.trim()
        : 'currentColor';
    return h(
      'span',
      {
        role: 'status',
        'aria-live': 'polite',
        'aria-label': props.label ?? 'Loading',
        'data-vwf-spinner': '',
        className: props.className,
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: `${size}px`,
          height: `${size}px`,
        },
      },
      h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: String(size),
          height: String(size),
          fill: 'none',
          'aria-hidden': 'true',
          className: 'animate-spin',
        },
        h('circle', {
          cx: '12',
          cy: '12',
          r: '9',
          stroke,
          'stroke-opacity': '0.25',
          'stroke-width': '3',
        }),
        h('path', {
          d: 'M21 12a9 9 0 0 0-9-9',
          stroke,
          'stroke-width': '3',
          'stroke-linecap': 'round',
        })
      )
    );
  },
  { name: 'Spinner' }
);

// ---------------------------------------------------------------------------
// formatRelativeTime / TimeAgo
// ---------------------------------------------------------------------------

function toTimestampMs(raw: number | string | Date): number {
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw === 'string') return Date.parse(raw);
  return NaN;
}

/**
 * Pure deterministic relative-time formatter with invalid-date guards.
 */
export function formatRelativeTime(value: number | string | Date, now = Date.now()): string {
  const ms = toTimestampMs(value);
  if (!Number.isFinite(ms) || !Number.isFinite(now)) return '';
  const diff = Math.round((now - ms) / 1000);
  const abs = Math.abs(diff);
  if (abs < 45) return diff >= 0 ? 'just now' : 'in a moment';
  const units: ReadonlyArray<[number, number, string]> = [
    [90, 60, 'm'],
    [3600, 60, 'm'],
    [86400, 3600, 'h'],
    [604800, 86400, 'd'],
    [2592000, 604800, 'w'],
    [31536000, 2592000, 'mo'],
  ];
  for (const [limit, div, u] of units) {
    if (abs < limit) {
      const n = limit === 90 ? 1 : Math.round(abs / div);
      return diff >= 0 ? `${n}${u} ago` : `in ${n}${u}`;
    }
  }
  const y = Math.round(abs / 31536000);
  return diff >= 0 ? `${y}y ago` : `in ${y}y`;
}

export interface TimeAgoProps {
  value:
    | number
    | string
    | Date
    | Signal<number | string | Date>
    | (() => number | string | Date);
  now?: number;
  className?: string;
}

/**
 * Semantic `<time dateTime title>` displaying deterministic relative time.
 */
export const TimeAgo = defineComponent<TimeAgoProps>(
  (props) => {
    const readMs = () => toTimestampMs(readSource(props.value));
    const iso = () => {
      const ms = readMs();
      return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
    };
    return h(
      'time',
      {
        dateTime: iso,
        title: iso,
        'data-vwf-time-ago': '',
        className: props.className,
      },
      () => formatRelativeTime(readMs(), props.now)
    );
  },
  { name: 'TimeAgo' }
);

// ---------------------------------------------------------------------------
// ScrollArea
// ---------------------------------------------------------------------------

export interface ScrollAreaProps {
  label: string;
  maxHeight?: string;
  axis?: 'y' | 'x' | 'both';
  className?: string;
  children?: ViewChild;
}

/**
 * Keyboard-focusable scrollable region with strict CSS length validation.
 */
export const ScrollArea = defineComponent<ScrollAreaProps>(
  (props) => {
    const axis = props.axis ?? 'y';
    const safeMax =
      typeof props.maxHeight === 'string' && SAFE_CSS_LENGTH_RE.test(props.maxHeight.trim())
        ? props.maxHeight.trim()
        : undefined;
    return h(
      'div',
      {
        role: 'region',
        'aria-label': props.label,
        tabIndex: 0,
        'data-vwf-scroll-area': '',
        className: props.className,
        style: {
          overflowX: axis === 'x' || axis === 'both' ? 'auto' : 'hidden',
          overflowY: axis === 'y' || axis === 'both' ? 'auto' : 'hidden',
          ...(safeMax ? { maxHeight: safeMax } : {}),
        },
      },
      props.children
    );
  },
  { name: 'ScrollArea' }
);

// ---------------------------------------------------------------------------
// ConfirmDialog
// ---------------------------------------------------------------------------

export interface ConfirmDialogProps {
  open: boolean | Signal<boolean> | (() => boolean);
  title: string;
  description?: string;
  tone?: 'default' | 'danger';
  confirmLabel?: string;
  cancelLabel?: string;
  pending?: boolean | Signal<boolean> | (() => boolean);
  onConfirm?: () => void;
  onCancel?: () => void;
  portalTarget?: string | HTMLElement;
  ssrInline?: boolean;
  className?: string;
  backdropClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  closeButtonClassName?: string;
  footerClassName?: string;
  cancelClassName?: string;
  confirmClassName?: string;
  idPrefix?: string;
}

/**
 * Composable confirmation modal wrapping native Dialog with alertdialog semantics for danger tone.
 */
export const ConfirmDialog = defineComponent<ConfirmDialogProps>(
  (props) => {
    const tone = props.tone ?? 'default';
    const isPending = () => Boolean(readSource(props.pending));
    const handleCancel = () => {
      if (isPending()) return;
      props.onCancel?.();
      if (typeof props.open === 'object' && props.open !== null && 'set' in props.open) {
        props.open.set(false);
      }
    };
    const handleConfirm = () => {
      if (isPending()) return;
      props.onConfirm?.();
    };
    return h(
      Dialog,
      {
        open: props.open,
        title: props.title,
        description: props.description,
        role: tone === 'danger' ? 'alertdialog' : 'dialog',
        modal: true,
        onClose: handleCancel,
        portalTarget: props.portalTarget,
        ssrInline: props.ssrInline,
        className: props.className,
        backdropClassName: props.backdropClassName,
        headerClassName: props.headerClassName,
        bodyClassName: props.bodyClassName,
        closeButtonClassName: props.closeButtonClassName,
        idPrefix: props.idPrefix,
      },
      h(
        'div',
        {
          'data-vwf-confirm-dialog': '',
          'data-tone': tone,
          'aria-busy': () => (isPending() ? 'true' : 'false'),
          className: props.footerClassName,
          style: {
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.5rem',
            marginTop: '1rem',
          },
        },
        h(
          'button',
          {
            type: 'button',
            disabled: isPending,
            className: props.cancelClassName,
            onClick: handleCancel,
          },
          props.cancelLabel ?? 'Cancel'
        ),
        h(
          'button',
          {
            type: 'button',
            disabled: isPending,
            className: props.confirmClassName,
            onClick: handleConfirm,
          },
          props.confirmLabel ?? 'Confirm'
        )
      )
    );
  },
  { name: 'ConfirmDialog' }
);








