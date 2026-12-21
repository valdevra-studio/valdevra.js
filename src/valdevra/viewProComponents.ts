import { signal, type Signal } from './signals.ts';
import {
  createRef,
  defineComponent,
  h,
  onCleanup,
  onMount,
  Show,
  useId,
  type ViewChild,
} from './view.ts';

function isReadableSignal<T>(value: T | Signal<T> | (() => T)): value is Signal<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Signal<T>).get === 'function'
  );
}

const SAFE_RASTER_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=]+$/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

function sanitizeAvatarSrc(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return undefined;
  if (trimmed.startsWith('//')) return undefined;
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
        if ((ev as KeyboardEvent).key === 'Escape') {
          ev.stopPropagation?.();
          setOpen(false, true);
        }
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

