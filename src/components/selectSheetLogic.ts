export interface SelectSheetOption {
  value: string;
  label: string;
  description?: string;
  meta?: string;
  disabled?: boolean;
}

export function filterSelectOptions(
  options: SelectSheetOption[],
  query: string
): SelectSheetOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  return options.filter(
    (opt) =>
      opt.label.toLowerCase().includes(q) ||
      opt.value.toLowerCase().includes(q) ||
      (opt.description?.toLowerCase().includes(q) ?? false) ||
      (opt.meta?.toLowerCase().includes(q) ?? false)
  );
}

export function moveActiveOptionIndex(
  options: SelectSheetOption[],
  currentIndex: number,
  key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End'
): number {
  const len = options.length;
  if (len === 0) return -1;

  const isSelectable = (idx: number) => idx >= 0 && idx < len && !options[idx]?.disabled;

  if (key === 'Home') {
    for (let i = 0; i < len; i++) {
      if (isSelectable(i)) return i;
    }
    return -1;
  }

  if (key === 'End') {
    for (let i = len - 1; i >= 0; i--) {
      if (isSelectable(i)) return i;
    }
    return -1;
  }

  const delta = key === 'ArrowDown' ? 1 : -1;
  let idx = currentIndex >= 0 && currentIndex < len ? currentIndex : delta === 1 ? -1 : 0;
  for (let step = 0; step < len; step++) {
    idx = (idx + delta + len) % len;
    if (isSelectable(idx)) return idx;
  }
  return -1;
}

export function getSelectedOptionIndex(
  options: SelectSheetOption[],
  value: string
): number {
  const exact = options.findIndex((opt) => opt.value === value && !opt.disabled);
  if (exact >= 0) return exact;
  return options.findIndex((opt) => !opt.disabled);
}
