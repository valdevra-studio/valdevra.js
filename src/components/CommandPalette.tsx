import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';

export interface CommandPaletteAction {
  id: string;
  group: 'Workspaces' | 'Modules' | 'Actions';
  label: string;
  description: string;
  keywords?: string;
  shortcut?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  actions: CommandPaletteAction[];
  onClose: () => void;
}

export function CommandPalette({ isOpen, actions, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.keywords?.toLowerCase().includes(q) ?? false)
    );
  }, [actions, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [isOpen]);

  useEffect(() => {
    if (activeIndex >= filtered.length) {
      setActiveIndex(Math.max(0, filtered.length - 1));
    }
  }, [filtered.length, activeIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const activeButton = listRef.current?.querySelector<HTMLElement>(`[data-cmd-index="${activeIndex}"]`);
    activeButton?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  if (!isOpen) {
    return null;
  }

  const executeItem = (item: CommandPaletteAction | undefined) => {
    if (!item) return;
    onClose();
    item.onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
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

    if (filtered.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(filtered.length - 1);
    } else if (event.key === 'Enter') {
      const activeTag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (activeTag === 'button') return;
      event.preventDefault();
      executeItem(filtered[activeIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/35 px-3 pt-16 backdrop-blur-[2px] sm:px-4 sm:pt-[12vh] dark:bg-black/65"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200/95 bg-white shadow-xl dark:border-slate-800 dark:bg-[#101520]"
      >
        <div className="flex items-center gap-3 border-b border-slate-200/90 px-3.5 py-2.5 sm:px-4 sm:py-3 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <label htmlFor="vwf-command-palette-input" className="sr-only">
            Search Valdevra workspaces, modules, and commands
          </label>
          <input
            ref={inputRef}
            id="vwf-command-palette-input"
            type="search"
            role="combobox"
            aria-expanded={filtered.length > 0}
            aria-haspopup="listbox"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to workspace, module API, or action..."
            aria-autocomplete="list"
            aria-controls="vwf-command-palette-list"
            aria-activedescendant={
              filtered[activeIndex] ? `vwf-cmd-${filtered[activeIndex].id}` : undefined
            }
            className="min-w-0 flex-1 bg-transparent text-base text-slate-950 placeholder:text-slate-400 focus:outline-none sm:text-sm dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:h-7 sm:w-7 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
          </button>
        </div>

        <ul
          ref={listRef}
          id="vwf-command-palette-list"
          role="listbox"
          aria-label="Command palette results"
          className="vwf-scrollbar max-h-[58vh] scroll-py-1 overflow-y-auto divide-y divide-slate-200/60 sm:max-h-[324px] dark:divide-slate-800/70"
        >
          {filtered.length === 0 ? (
            <li role="none" className="px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No commands matched &ldquo;{query.trim()}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveIndex(0);
                  inputRef.current?.focus();
                }}
                className="mt-2 inline-flex min-h-[40px] items-center px-3 text-xs font-medium text-blue-700 hover:underline sm:min-h-0 dark:text-blue-400"
              >
                Reset search
              </button>
            </li>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <li key={item.id} role="none">
                  <button
                    id={`vwf-cmd-${item.id}`}
                    role="option"
                    aria-selected={isSelected}
                    data-cmd-index={idx}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400 ${
                      isSelected
                        ? 'bg-slate-100/95 dark:bg-slate-800/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500">
                          {item.group}
                        </span>
                        <span
                          className={`truncate font-display text-sm font-semibold ${
                            isSelected
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {item.label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">
                        {item.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.shortcut && (
                        <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 sm:inline-block dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                          {item.shortcut}
                        </kbd>
                      )}
                      <ArrowRight
                        className={`h-3.5 w-3.5 transition-transform ${
                          isSelected
                            ? 'translate-x-0.5 text-blue-700 dark:text-blue-400'
                            : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-slate-200/90 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#090c12]/70 dark:text-slate-400">
          <div className="hidden items-center gap-3 sm:flex">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Esc Close</span>
          </div>
          <span className="sm:hidden">Tap an entry to jump directly</span>
          <span className="font-mono tabular-nums">
            {filtered.length} command{filtered.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>
    </div>
  );
}
