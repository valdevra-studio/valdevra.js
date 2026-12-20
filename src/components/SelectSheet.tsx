import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  filterSelectOptions,
  getSelectedOptionIndex,
  moveActiveOptionIndex,
  type SelectSheetOption,
} from './selectSheetLogic';

export type { SelectSheetOption };

interface SelectSheetProps {
  id?: string;
  value: string;
  options: SelectSheetOption[];
  onChange: (value: string) => void;
  title?: string;
  subtitle?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean | 'true' | 'false';
  ariaDescribedBy?: string;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  triggerClassName?: string;
  mono?: boolean;
  size?: 'default' | 'compact';
  displayValue?: string;
}

export function SelectSheet({
  id,
  value,
  options,
  onChange,
  title = 'Select option',
  subtitle,
  ariaLabel,
  ariaInvalid,
  ariaDescribedBy,
  placeholder = 'Select...',
  searchable,
  searchPlaceholder = 'Filter options...',
  disabled = false,
  triggerClassName,
  mono = false,
  size = 'default',
  displayValue,
}: SelectSheetProps) {
  const reactId = useId();
  const dialogId = `${reactId}-dialog`;
  const titleId = `${reactId}-title`;
  const listboxId = `${reactId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const showSearch = searchable ?? options.length >= 5;
  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(
    () => (showSearch ? filterSelectOptions(options, query) : options),
    [options, query, showSearch]
  );

  const closeSheet = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) {
      window.setTimeout(() => {
        triggerRef.current?.focus();
      }, 0);
    }
  };

  const commitSelection = (opt: SelectSheetOption) => {
    if (opt.disabled) return;
    if (opt.value !== value) {
      onChange(opt.value);
    }
    closeSheet(true);
  };

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const initialIdx = getSelectedOptionIndex(options, value);
    setActiveIndex(initialIdx);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      if (showSearch && searchInputRef.current) {
        searchInputRef.current.focus();
      } else {
        const selectedBtn = listRef.current?.querySelector<HTMLElement>(
          `[data-sheet-option-index="${initialIdx}"]`
        );
        if (selectedBtn) {
          selectedBtn.focus();
        } else {
          closeBtnRef.current?.focus();
        }
      }
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, options, value, showSearch]);

  useEffect(() => {
    if (!open) return;
    if (filteredOptions.length === 0) {
      setActiveIndex(-1);
    } else if (activeIndex < 0 || activeIndex >= filteredOptions.length) {
      setActiveIndex(getSelectedOptionIndex(filteredOptions, value));
    }
  }, [open, filteredOptions, activeIndex, value]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-sheet-option-index="${activeIndex}"]`
    );
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex]);

  const handleDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeSheet(true);
      return;
    }

    if (event.key === 'Tab' && dialogRef.current) {
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length > 0) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const current = document.activeElement;
        if (event.shiftKey) {
          if (current === first || !dialogRef.current.contains(current)) {
            event.preventDefault();
            last.focus();
          }
        } else if (current === last || !dialogRef.current.contains(current)) {
          event.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      if (filteredOptions.length === 0) return;
      event.preventDefault();
      const next = moveActiveOptionIndex(filteredOptions, activeIndex, event.key);
      if (next >= 0) {
        setActiveIndex(next);
        if (!showSearch || document.activeElement !== searchInputRef.current) {
          const btn = listRef.current?.querySelector<HTMLElement>(
            `[data-sheet-option-index="${next}"]`
          );
          btn?.focus();
        }
      }
      return;
    }

    if (event.key === 'Enter' && document.activeElement === searchInputRef.current) {
      const chosen = activeIndex >= 0 ? filteredOptions[activeIndex] : undefined;
      if (chosen && !chosen.disabled) {
        event.preventDefault();
        commitSelection(chosen);
      }
    }
  };

  const sizeClass =
    size === 'compact'
      ? 'min-h-[40px] px-2.5 py-1.5 text-sm sm:min-h-[34px] sm:text-xs'
      : 'min-h-[44px] px-3 py-2 text-base sm:min-h-[40px] sm:text-sm';

  const triggerText = displayValue ?? selectedOption?.label ?? placeholder;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
        className={
          triggerClassName ??
          `inline-flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50/70 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-[#101520] dark:text-slate-100 dark:hover:border-slate-600 dark:hover:bg-slate-800/60 dark:focus-visible:outline-blue-400 ${sizeClass} ${
            mono ? 'font-mono' : ''
          }`
        }
      >
        <span className="truncate text-left">{triggerText}</span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-slate-400 transition-transform dark:text-slate-500"
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="vwf-sheet-backdrop fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 backdrop-blur-[2px] sm:items-center sm:p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                closeSheet(true);
              }
            }}
          >
            <div
              ref={dialogRef}
              id={dialogId}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              onKeyDown={handleDialogKeyDown}
              className="vwf-sheet-panel flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:max-h-[72vh] sm:max-w-lg sm:rounded-2xl dark:border-slate-800 dark:bg-[#101520] dark:text-slate-100"
            >
              {/* Mobile drag handle affordance */}
              <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
                <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
              </div>

              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
                <div className="min-w-0">
                  <h2
                    id={titleId}
                    className="font-display text-base font-semibold tracking-tight text-slate-950 dark:text-slate-50"
                  >
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={() => closeSheet(true)}
                  aria-label="Close selector"
                  className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[34px] sm:min-w-[34px] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 dark:focus-visible:outline-blue-400"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Optional search input for longer option lists */}
              {showSearch && (
                <div className="border-b border-slate-200 px-4 py-2.5 sm:px-5 dark:border-slate-800">
                  <div className="relative flex items-center">
                    <Search
                      className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={query}
                      onChange={(e) => {
                        const nextQ = e.target.value;
                        setQuery(nextQ);
                        const nextFiltered = filterSelectOptions(options, nextQ);
                        setActiveIndex(getSelectedOptionIndex(nextFiltered, value));
                      }}
                      placeholder={searchPlaceholder}
                      aria-label={searchPlaceholder}
                      aria-controls={listboxId}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none sm:min-h-[36px] sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:bg-[#0b0f17]"
                    />
                  </div>
                </div>
              )}

              {/* Scrollable option list */}
              <div
                ref={listRef}
                id={listboxId}
                role="listbox"
                aria-label={title}
                className="vwf-scrollbar flex-1 overflow-y-auto overscroll-contain p-2 sm:p-2.5"
              >
                {filteredOptions.length === 0 ? (
                  <p className="px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No matching options found.
                  </p>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const isSelected = opt.value === value;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        data-sheet-option-index={idx}
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => {
                          if (!opt.disabled) setActiveIndex(idx);
                        }}
                        onFocus={() => {
                          if (!opt.disabled) setActiveIndex(idx);
                        }}
                        onClick={() => commitSelection(opt)}
                        className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-[42px] sm:rounded-lg sm:px-3 sm:py-2 ${
                          isSelected
                            ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                            : isActive
                            ? 'bg-slate-100 text-slate-950 dark:bg-slate-800/80 dark:text-slate-50'
                            : 'text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                            <span
                              className={`text-sm font-medium leading-snug ${
                                mono ? 'font-mono' : ''
                              }`}
                            >
                              {opt.label}
                            </span>
                            {opt.meta && (
                              <span className="shrink-0 font-mono text-[11px] text-slate-500 sm:max-w-[44%] sm:truncate dark:text-slate-400">
                                {opt.meta}
                              </span>
                            )}
                          </div>
                          {opt.description && (
                            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                              {opt.description}
                            </p>
                          )}
                        </div>
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center"
                          aria-hidden="true"
                        >
                          {isSelected && (
                            <Check className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                          )}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Mobile bottom cancel bar with safe-area inset */}
              <div className="border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => closeSheet(true)}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 transition-colors active:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
