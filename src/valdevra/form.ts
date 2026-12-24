import { adaptSchema, type StandardSchemaV1, type ZodLikeSchema } from './adapters.ts';
import { UNSAFE_KEYS as UNSAFE_PATH_KEYS } from './htmlInternals.ts';
import { own as hasOwn, setOwn as setCleanProp } from './runtimeInternals.ts';
import type { RouteActionResult } from './router.ts';
import {
  batch,
  computed,
  signal,
  type ComputedSignal,
  type Signal,
} from './signals.ts';
import type { Schema, ValidationIssue } from './validator.ts';

export interface FormRouterAdapter {
  submitAction<T = unknown, TBody = unknown>(
    path: string,
    body?: TBody,
    opts?: { revalidate?: boolean }
  ): Promise<RouteActionResult<T>>;
}

// ---------------------------------------------------------------------------
// Valdevra.js Reactive Form Engine (Browser / Edge / Node portable, 0 node:*)
// ---------------------------------------------------------------------------

export interface FormFileInputLike {
  name: string;
  size: number;
  type: string;
  lastModified?: number;
}

export interface FormFileMeta {
  name: string;
  size: number;
  type: string;
  lastModified: number;
}

export interface FormFileValidationRule {
  accept?: readonly string[];
  maxBytesPerFile?: number;
  maxTotalBytes?: number;
  minFiles?: number;
  maxFiles?: number;
}

export interface FormA11yProps {
  id: string;
  name: string;
  'aria-invalid': 'true' | 'false';
  'aria-describedby'?: string;
  'aria-errormessage'?: string;
  'aria-busy'?: 'true';
  'aria-required'?: 'true';
}

export interface FormFieldState<TValue = unknown> {
  name: string;
  id: string;
  errorId: string;
  value: TValue;
  initialValue: TValue;
  error: string | undefined;
  touched: boolean;
  dirty: boolean;
  validating: boolean;
  a11y: FormA11yProps;
}

export interface FormAsyncValidator<TValues extends Record<string, unknown>, TField = unknown> {
  debounceMs?: number;
  validate: (
    value: TField,
    values: NoInfer<TValues>,
    abortSignal: AbortSignal
  ) => Promise<string | null | undefined> | string | null | undefined;
}

export interface FormRegisterOptions<TValues extends Record<string, unknown>, TField = unknown> {
  required?: boolean;
  validate?: (value: TField, values: NoInfer<TValues>) => string | null | undefined;
  asyncValidator?: FormAsyncValidator<TValues, TField>;
  fileRules?: FormFileValidationRule;
  validateOn?: 'input' | 'blur' | 'submit';
  transform?: (raw: unknown) => TField;
}

export type FormSubmitPolicy = 'ignore-while-submitting' | 'abort-previous' | 'allow';

export interface FormControlElementLike {
  name?: string;
  type?: string;
  value?: string;
  checked?: boolean;
  files?: FileList | readonly FormFileInputLike[] | null;
  options?: ArrayLike<{ value: string; selected: boolean }>;
  multiple?: boolean;
  setAttribute?(name: string, value: string): void;
  removeAttribute?(name: string): void;
  addEventListener?(type: string, listener: (ev: unknown) => void): void;
  removeEventListener?(type: string, listener: (ev: unknown) => void): void;
  focus?(): void;
}

export interface FormDomElementLike {
  setAttribute?(name: string, value: string): void;
  addEventListener?(type: string, listener: (ev: unknown) => void): void;
  removeEventListener?(type: string, listener: (ev: unknown) => void): void;
  querySelectorAll?(selector: string): Iterable<FormControlElementLike>;
  elements?: Iterable<FormControlElementLike>;
}

export interface FormDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FormDraftOptions {
  key: string;
  storage?: FormDraftStorage;
  debounceMs?: number;
  exclude?: readonly string[];
  restoreOnInit?: boolean;
  clearOnSubmit?: boolean;
}

export interface ParseFormDataOptions {
  coercePrimitives?: boolean;
  preserveEmptyStrings?: boolean;
  maxEntries?: number;
  maxDepth?: number;
}

export interface ParsedFormDataResult<TValues extends Record<string, unknown> = Record<string, unknown>> {
  values: TValues;
  files: Record<string, FormFileMeta[]>;
}

export interface RegisteredFormField<TField = unknown> {
  readonly name: string;
  readonly id: string;
  readonly errorId: string;
  getValue(): TField;
  setValue(next: TField, opts?: { validate?: boolean; touch?: boolean }): void;
  getError(): string | undefined;
  isTouched(): boolean;
  isDirty(): boolean;
  isValidating(): boolean;
  getA11yProps(): FormA11yProps;
  onInput(valueOrEvent: unknown): void;
  onChange(valueOrEvent: unknown): void;
  onBlur(): void;
  onFileChange(filesOrEvent: unknown): void;
  bind(element: FormControlElementLike): () => void;
  reset(opts?: { defaultValue?: TField; keepError?: boolean; keepTouched?: boolean }): void;
  focus(): boolean;
}

export interface FieldArrayEntry<TItem = unknown> {
  readonly key: string;
  readonly index: number;
  readonly path: string;
  readonly value: TItem;
}

export interface FormFieldArray<TItem = unknown> {
  readonly name: string;
  readonly fields: ComputedSignal<Array<FieldArrayEntry<TItem>>>;
  readonly length: ComputedSignal<number>;
  append(item: TItem): void;
  prepend(item: TItem): void;
  insert(index: number, item: TItem): void;
  remove(index: number): void;
  move(fromIndex: number, toIndex: number): void;
  swap(indexA: number, indexB: number): void;
  replace(items: readonly TItem[]): void;
}

export type FormCrossValidatorResult =
  | void
  | null
  | undefined
  | Partial<Record<string, string | undefined>>
  | { formError?: string | null; fieldErrors?: Record<string, string | undefined> };

export interface FormValidateResult<TValues extends Record<string, unknown>> {
  valid: boolean;
  values: TValues;
  fieldErrors: Record<string, string>;
  formError: string | null;
}

export interface FormSubmissionResult<TResult = unknown> {
  ok: boolean;
  result?: TResult;
  formError?: string | null;
  fieldErrors?: Record<string, string>;
  aborted?: boolean;
}

export interface FormSnapshot<TValues extends Record<string, unknown>, TResult = unknown> {
  id: string;
  values: TValues;
  fieldErrors: Record<string, string>;
  formError: string | null;
  touched: Record<string, boolean>;
  dirty: Record<string, boolean>;
  validating: Record<string, boolean>;
  files: Record<string, FormFileMeta[]>;
  isDirty: boolean;
  isValid: boolean;
  isValidating: boolean;
  isSubmitting: boolean;
  isSubmitted: boolean;
  submitCount: number;
  submitError: string | null;
  submitResult: TResult | null;
}

export interface CreateFormOptions<
  TValues extends Record<string, unknown>,
  TResult = unknown,
> {
  id?: string;
  initialValues: TValues;
  schema?:
    | Schema<TValues>
    | Schema<Record<string, unknown>>
    | StandardSchemaV1<unknown, unknown>
    | ZodLikeSchema<unknown>;
  validateOn?: 'input' | 'blur' | 'submit';
  validate?: (values: NoInfer<TValues>) => FormCrossValidatorResult;
  asyncValidators?: Record<string, FormAsyncValidator<TValues, unknown>>;
  fileRules?: Record<string, FormFileValidationRule>;
  action?: string;
  method?: 'GET' | 'POST';
  router?: FormRouterAdapter;
  submitPolicy?: FormSubmitPolicy;
  focusOnError?: boolean;
  onFocusField?: (name: string) => void;
  persistDraft?: FormDraftOptions;
  onSubmit?: (
    values: NoInfer<TValues>,
    context: {
      files: Record<string, FormFileMeta[]>;
      signal: AbortSignal;
      formData: () => FormData;
      setError: (name: string, message: string | null | undefined) => void;
      setFormError: (message: string | null) => void;
    }
  ) => Promise<TResult> | TResult;
  onSuccess?: (result: TResult, values: NoInfer<TValues>) => void;
  onError?: (error: unknown, values: NoInfer<TValues>) => void;
}

export interface ValdevraForm<
  TValues extends Record<string, unknown>,
  TResult = unknown,
> {
  readonly id: string;
  readonly formProps: {
    id: string;
    method: 'GET' | 'POST';
    action?: string;
    noValidate: true;
    'data-vwf-form': string;
  };
  readonly values: Signal<TValues>;
  readonly fieldErrors: Signal<Record<string, string>>;
  readonly formError: Signal<string | null>;
  readonly touchedFields: Signal<Record<string, boolean>>;
  readonly dirtyFields: ComputedSignal<Record<string, boolean>>;
  readonly validatingFields: Signal<Record<string, boolean>>;
  readonly fileMetadata: Signal<Record<string, FormFileMeta[]>>;
  readonly isDirty: ComputedSignal<boolean>;
  readonly isValid: ComputedSignal<boolean>;
  readonly isValidating: ComputedSignal<boolean>;
  readonly isSubmitting: Signal<boolean>;
  readonly isSubmitted: ComputedSignal<boolean>;
  readonly submitCount: Signal<number>;
  readonly submitError: Signal<string | null>;
  readonly submitResult: Signal<TResult | null>;
  register<TField = unknown>(
    name: string,
    options?: FormRegisterOptions<TValues, TField>
  ): RegisteredFormField<TField>;
  unregister(name: string, opts?: { keepValue?: boolean; keepError?: boolean }): void;
  fieldArray<TItem = unknown>(name: string): FormFieldArray<TItem>;
  getFieldState<TField = unknown>(name: string): FormFieldState<TField>;
  getValue<TField = unknown>(name: string): TField;
  getError(name: string): string | undefined;
  isFieldDirty(name: string): boolean;
  isFieldTouched(name: string): boolean;
  setValue(name: string, value: unknown, opts?: { validate?: boolean; touch?: boolean }): void;
  setValues(
    patch: Partial<TValues> & Record<string, unknown>,
    opts?: { validate?: boolean; touch?: boolean; deep?: boolean }
  ): void;
  setInitialValues(
    nextInitialValues: TValues,
    opts?: { keepDirtyValues?: boolean; resetErrors?: boolean }
  ): void;
  setTouched(name: string, touched?: boolean, opts?: { validate?: boolean }): void;
  setError(name: string, message: string | null | undefined): void;
  clearErrors(names?: string | readonly string[]): void;
  setFormError(message: string | null): void;
  setFiles(
    name: string,
    files: readonly FormFileInputLike[] | FileList | null,
    rules?: FormFileValidationRule
  ): FormFileMeta[];
  validateField(name: string, opts?: { includeAsync?: boolean }): Promise<string | undefined>;
  validateFields(
    names: readonly string[],
    opts?: { includeAsync?: boolean }
  ): Promise<FormValidateResult<TValues>>;
  validateAll(opts?: { includeAsync?: boolean }): Promise<FormValidateResult<TValues>>;
  watch(listener: (values: TValues) => void, opts?: { immediate?: boolean }): () => void;
  watch<TField = unknown>(
    name: string,
    listener: (value: TField, prev: TField | undefined) => void,
    opts?: { immediate?: boolean }
  ): () => void;
  watch<TSlice>(
    selector: (values: TValues) => TSlice,
    listener: (slice: TSlice, prev: TSlice | undefined) => void,
    opts?: { immediate?: boolean }
  ): () => void;
  handleSubmit(
    eventOrHandler?:
      | { preventDefault?: () => void }
      | ((values: TValues) => Promise<TResult> | TResult),
    overrideHandler?: (values: TValues) => Promise<TResult> | TResult
  ): Promise<FormSubmissionResult<TResult>>;
  reset(nextInitialValues?: TValues): void;
  resetField(
    name: string,
    opts?: { defaultValue?: unknown; keepError?: boolean; keepTouched?: boolean; keepDirty?: boolean }
  ): void;
  bindFormElement(formEl: FormDomElementLike): () => void;
  getFirstErrorField(): string | null;
  focus(name: string): boolean;
  saveDraft(): boolean;
  restoreDraft(): boolean;
  clearDraft(): void;
  snapshot(): FormSnapshot<TValues, TResult>;
  toFormData(): FormData;
  fromFormData(
    formData:
      | FormData
      | Iterable<[string, FormDataEntryValue | FormFileInputLike | string]>,
    opts?: ParseFormDataOptions & { validate?: boolean; touch?: boolean; replace?: boolean }
  ): ParsedFormDataResult<TValues>;
  subscribe(listener: (snap: FormSnapshot<TValues, TResult>) => void): () => void;
  destroy(): void;
}

const ownGet = <T>(rec: Record<string, T> | undefined, key: string): T | undefined =>
  rec && hasOwn.call(rec, key) ? rec[key] : undefined;

let formCounter = 0;

export function createMemoryFormDraftStorage(): FormDraftStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, val) => {
      map.set(key, val);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function sanitizeDomId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_');
}


function markSeenPair(seen: WeakMap<object, WeakSet<object>>, a: object, b: object): boolean {
  let paired = seen.get(a);
  if (paired?.has(b)) return true;
  if (!paired) {
    paired = new WeakSet<object>();
    seen.set(a, paired);
  }
  paired.add(b);
  return false;
}

function cloneTree<T>(val: T, onlyPlain: boolean, seen?: WeakMap<object, unknown>): T {
  if (val === null || typeof val !== 'object') return val;
  if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
  const map = seen ?? new WeakMap<object, unknown>();
  const hit = map.get(val as object);
  if (hit !== undefined) return hit as T;
  if (Array.isArray(val)) {
    const arr: unknown[] = [];
    map.set(val, arr);
    for (let i = 0; i < val.length; i++) arr[i] = cloneTree(val[i], onlyPlain, map);
    return arr as unknown as T;
  }
  if (onlyPlain) {
    const proto = Object.getPrototypeOf(val);
    if (proto !== Object.prototype && proto !== null) return val;
  }
  const out: Record<string, unknown> = {};
  map.set(val as object, out);
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (!UNSAFE_PATH_KEYS.has(k)) setCleanProp(out, k, cloneTree(v, onlyPlain, map));
  }
  return out as T;
}

const sanitizeClonedTree = <T>(val: T): T => cloneTree(val, true);

function cloneValue<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
  if (typeof structuredClone === 'function') {
    try {
      return cloneTree(structuredClone(val), true);
    } catch {
      // Fallback for non-cloneable custom objects/File references
    }
  }
  return cloneTree(val, false);
}

function deepEqual(
  a: unknown,
  b: unknown,
  seen?: WeakMap<object, WeakSet<object>>
): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b || typeof a !== 'object') return false;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
  }
  const map = seen ?? new WeakMap<object, WeakSet<object>>();
  if (markSeenPair(map, a as object, b as object)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i], map)) return false;
    }
    return true;
  }
  const keysA = Object.keys(a as Record<string, unknown>);
  const keysB = Object.keys(b as Record<string, unknown>);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (
      !hasOwn.call(b, k) ||
      !deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], map)
    ) {
      return false;
    }
  }
  return true;
}

function normalizeBracketSyntax(path: string): string {
  return path.replace(/\[(['"]?)([^\]'"]+)\1\]/g, '.$2');
}

export function parseFormPath(path: string): Array<string | number> {
  const segments: Array<string | number> = [];
  const normalized = normalizeBracketSyntax(path);
  for (const rawPart of normalized.split('.')) {
    const part = rawPart.trim();
    if (!part || UNSAFE_PATH_KEYS.has(part)) continue;
    if (/^\d+$/.test(part)) {
      segments.push(Number(part));
    } else {
      segments.push(part);
    }
  }
  return segments;
}

export function formatFormPath(segments: ReadonlyArray<string | number>): string {
  let out = '';
  for (const seg of segments) {
    if (typeof seg === 'number') {
      out += `[${seg}]`;
    } else {
      out = out ? `${out}.${seg}` : seg;
    }
  }
  return out;
}

export function canonicalizeFormPath(path: string): string {
  const cleaned = path.trim();
  if (!cleaned) return '';
  const normalized = normalizeBracketSyntax(cleaned);
  for (const rawPart of normalized.split('.')) {
    const part = rawPart.trim();
    if (UNSAFE_PATH_KEYS.has(part)) {
      throw new Error(`Unsafe form path segment "${part}" is not allowed.`);
    }
  }
  return formatFormPath(parseFormPath(cleaned));
}

export function getFormPathValue(root: unknown, path: string): unknown {
  const normalized = normalizeBracketSyntax(path);
  for (const rawPart of normalized.split('.')) {
    if (UNSAFE_PATH_KEYS.has(rawPart.trim())) return undefined;
  }
  const segments = parseFormPath(path);
  let cur: unknown = root;
  for (const seg of segments) {
    if (cur === null || typeof cur !== 'object') return undefined;
    if (typeof seg === 'number') {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[seg];
    } else {
      if (!hasOwn.call(cur, seg)) return undefined;
      cur = (cur as Record<string, unknown>)[seg];
    }
  }
  return cur;
}

export function setFormPathValue<T>(root: T, path: string, nextValue: unknown): T {
  const normalized = normalizeBracketSyntax(path);
  for (const rawPart of normalized.split('.')) {
    const part = rawPart.trim();
    if (UNSAFE_PATH_KEYS.has(part)) {
      throw new Error(`Unsafe form path segment "${part}" is not allowed.`);
    }
  }
  const segments = parseFormPath(path);
  if (segments.length === 0) return root;

  const setRec = (current: unknown, idx: number): unknown => {
    const seg = segments[idx];
    const isLeaf = idx === segments.length - 1;

    if (typeof seg === 'number') {
      const arr = Array.isArray(current) ? [...current] : [];
      arr[seg] = isLeaf ? nextValue : setRec(arr[seg], idx + 1);
      return arr;
    }

    const base =
      current !== null && typeof current === 'object' && !Array.isArray(current)
        ? { ...(current as Record<string, unknown>) }
        : {};
    base[seg] = isLeaf ? nextValue : setRec(base[seg], idx + 1);
    return base;
  };

  return setRec(root, 0) as T;
}

function normalizeSchemaErrorPath(rawPath: string): string {
  if (!rawPath || rawPath === 'root') return '';
  const stripped = rawPath.replace(/^\./, '');
  try {
    return canonicalizeFormPath(stripped) || stripped;
  } catch {
    return stripped;
  }
}

function isFileInputListLike(val: unknown): val is { length: number; [idx: number]: FormFileInputLike } {
  return (
    typeof val === 'object' &&
    val !== null &&
    typeof (val as { length?: unknown }).length === 'number' &&
    !Array.isArray(val) &&
    typeof (val as { item?: unknown }).item === 'function'
  );
}

function isFileEntryLike(val: unknown): val is FormFileInputLike {
  return (
    typeof val === 'object' &&
    val !== null &&
    'name' in val &&
    typeof (val as { name?: unknown }).name === 'string' &&
    'size' in val &&
    typeof (val as { size?: unknown }).size === 'number'
  );
}

function coerceFormDataPrimitive(raw: string): unknown {
  const lower = raw.trim().toLowerCase();
  if (lower === 'true' || lower === 'on') return true;
  if (lower === 'false' || lower === 'off') return false;
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(raw.trim())) {
    const n = Number(raw.trim());
    if (Number.isFinite(n)) return n;
  }
  return raw;
}

export function parseFormData<TValues extends Record<string, unknown> = Record<string, unknown>>(
  formData:
    | FormData
    | Iterable<[string, FormDataEntryValue | FormFileInputLike | string]>,
  options: ParseFormDataOptions = {}
): ParsedFormDataResult<TValues> {
  const maxEntries = options.maxEntries ?? 2000;
  const maxDepth = options.maxDepth ?? 16;
  const preserveEmptyStrings = options.preserveEmptyStrings ?? true;
  const coercePrimitives = options.coercePrimitives ?? false;

  const groupedScalars = new Map<string, unknown[]>();
  const explicitArrayPaths = new Set<string>();
  const files: Record<string, FormFileMeta[]> = {};
  let entryCount = 0;

  const entries: Iterable<[string, unknown]> =
    !Array.isArray(formData) && typeof (formData as FormData).entries === 'function'
      ? (formData as FormData).entries()
      : formData;

  for (const [rawKey, rawValue] of entries) {
    entryCount += 1;
    if (entryCount > maxEntries) {
      throw new Error(`FormData entry limit exceeded (max ${maxEntries}).`);
    }
    const trimmedKey = String(rawKey).trim();
    if (!trimmedKey) continue;
    const isTrailingBracketArray = trimmedKey.endsWith('[]');
    const pathWithoutTrailing = isTrailingBracketArray ? trimmedKey.slice(0, -2) : trimmedKey;
    const canonPath = canonicalizeFormPath(pathWithoutTrailing);
    if (!canonPath) continue;
    const segs = parseFormPath(canonPath);
    if (segs.length > maxDepth) {
      throw new Error(`FormData path "${canonPath}" exceeds max nesting depth (${maxDepth}).`);
    }

    if (isFileEntryLike(rawValue)) {
      if (rawValue.name === '' && rawValue.size === 0) continue;
      if (!hasOwn.call(files, canonPath)) files[canonPath] = [];
      const rawSize = Number(rawValue.size);
      const rawLastMod = Number(rawValue.lastModified ?? 0);
      files[canonPath].push({
        name: String(rawValue.name),
        size: Number.isFinite(rawSize) ? Math.max(0, rawSize) : 0,
        type: String(rawValue.type ?? 'application/octet-stream'),
        lastModified: Number.isFinite(rawLastMod) ? Math.max(0, rawLastMod) : 0,
      });
      continue;
    }

    const strVal = typeof rawValue === 'string' ? rawValue : String(rawValue ?? '');
    if (!preserveEmptyStrings && strVal === '') continue;
    const finalVal = coercePrimitives ? coerceFormDataPrimitive(strVal) : strVal;
    if (isTrailingBracketArray) explicitArrayPaths.add(canonPath);
    const bucket = groupedScalars.get(canonPath);
    if (bucket) {
      bucket.push(finalVal);
    } else {
      groupedScalars.set(canonPath, [finalVal]);
    }
  }

  let values: Record<string, unknown> = {};
  for (const [path, bucket] of groupedScalars.entries()) {
    const val = bucket.length > 1 || explicitArrayPaths.has(path) ? bucket : bucket[0];
    values = setFormPathValue(values, path, val);
  }
  for (const [filePath, metaList] of Object.entries(files)) {
    values = setFormPathValue(values, filePath, metaList);
  }

  return {
    values: values as TValues,
    files,
  };
}

function extractInputValue(valueOrEvent: unknown): unknown {
  if (
    typeof valueOrEvent === 'object' &&
    valueOrEvent !== null &&
    'target' in valueOrEvent &&
    typeof (valueOrEvent as { target?: unknown }).target === 'object' &&
    (valueOrEvent as { target?: unknown }).target !== null
  ) {
    const target = (valueOrEvent as {
      target: {
        type?: string;
        checked?: boolean;
        value?: unknown;
        files?: unknown;
        multiple?: boolean;
        options?: ArrayLike<{ value: string; selected: boolean }>;
      };
    }).target;
    if (target.type === 'checkbox') return Boolean(target.checked);
    if (target.type === 'file') return target.files ?? null;
    if (target.type === 'select-multiple' && target.options) {
      const selected: string[] = [];
      for (let i = 0; i < target.options.length; i++) {
        if (target.options[i]?.selected) selected.push(target.options[i].value);
      }
      return selected;
    }
    if (target.type === 'number') {
      return target.value === '' ? '' : Number(target.value);
    }
    return target.value;
  }
  return valueOrEvent;
}

export function normalizeFormFiles(
  input: readonly FormFileInputLike[] | FileList | null | undefined
): FormFileMeta[] {
  if (!input) return [];
  const rawList: FormFileInputLike[] = Array.isArray(input)
    ? input
    : isFileInputListLike(input)
      ? Array.from({ length: input.length }, (_, i) => input[i]).filter(Boolean)
      : [];
  return rawList.map((file) => {
    const rawSize = Number(file.size ?? 0);
    const rawLastMod = Number(file.lastModified ?? 0);
    return {
      name: String(file.name ?? 'unnamed'),
      size: Number.isFinite(rawSize) ? Math.max(0, rawSize) : 0,
      type: String(file.type ?? 'application/octet-stream'),
      lastModified: Number.isFinite(rawLastMod) ? Math.max(0, rawLastMod) : 0,
    };
  });
}

export function validateFormFiles(
  files: readonly FormFileInputLike[],
  rules: FormFileValidationRule = {}
): string | undefined {
  if (rules.minFiles !== undefined && files.length < rules.minFiles) {
    return `Select at least ${rules.minFiles} file${rules.minFiles === 1 ? '' : 's'}`;
  }
  if (rules.maxFiles !== undefined && files.length > rules.maxFiles) {
    return `Maximum ${rules.maxFiles} file${rules.maxFiles === 1 ? '' : 's'} allowed`;
  }
  let totalBytes = 0;
  for (const file of files) {
    const fileSize = Number(file.size);
    if (!Number.isFinite(fileSize) || fileSize < 0) {
      return `"${file.name}" has an invalid file size`;
    }
    totalBytes += fileSize;
    if (rules.maxBytesPerFile !== undefined && fileSize > rules.maxBytesPerFile) {
      return `"${file.name}" exceeds max file size (${rules.maxBytesPerFile} bytes)`;
    }
    if (rules.accept && rules.accept.length > 0) {
      const lowerName = file.name.toLowerCase();
      const lowerMime = file.type.toLowerCase();
      const matched = rules.accept.some((pattern) => {
        const p = pattern.trim().toLowerCase();
        if (!p) return false;
        if (p.startsWith('.')) return lowerName.endsWith(p);
        if (p.endsWith('/*')) return lowerMime.startsWith(p.slice(0, -1));
        return lowerMime === p;
      });
      if (!matched) {
        return `Unsupported file type for "${file.name}" (${file.type || 'unknown'})`;
      }
    }
  }
  if (rules.maxTotalBytes !== undefined && totalBytes > rules.maxTotalBytes) {
    return `Total upload size (${totalBytes} bytes) exceeds ${rules.maxTotalBytes} bytes`;
  }
  return undefined;
}

function collectLeafPaths(
  obj: unknown,
  prefix = '',
  out: string[] = [],
  seen = new WeakSet<object>()
): string[] {
  if (obj === null || typeof obj !== 'object' || obj instanceof Date) {
    if (prefix) out.push(prefix);
    return out;
  }
  if (seen.has(obj as object)) return out;
  seen.add(obj as object);
  if (Array.isArray(obj)) {
    if (obj.length === 0 && prefix) {
      out.push(prefix);
    } else {
      for (let i = 0; i < obj.length; i++) {
        collectLeafPaths(obj[i], `${prefix}[${i}]`, out, seen);
      }
    }
    seen.delete(obj);
    return out;
  }
  const entries = Object.entries(obj as Record<string, unknown>);
  if (entries.length === 0 && prefix) {
    out.push(prefix);
  } else {
    for (const [k, val] of entries) {
      if (UNSAFE_PATH_KEYS.has(k)) continue;
      collectLeafPaths(val, prefix ? `${prefix}.${k}` : k, out, seen);
    }
  }
  seen.delete(obj as object);
  return out;
}

function buildDiffMap(
  current: unknown,
  baseline: unknown,
  prefix = '',
  out: Record<string, boolean> = {},
  seen = new WeakMap<object, WeakSet<object>>()
): Record<string, boolean> {
  if (prefix && !deepEqual(current, baseline)) {
    out[prefix] = true;
  }
  if (
    current !== null &&
    typeof current === 'object' &&
    baseline !== null &&
    typeof baseline === 'object' &&
    markSeenPair(seen, current as object, baseline as object)
  ) {
    return out;
  }
  if (
    current !== null &&
    typeof current === 'object' &&
    !(current instanceof Date) &&
    !Array.isArray(current) &&
    baseline !== null &&
    typeof baseline === 'object' &&
    !(baseline instanceof Date) &&
    !Array.isArray(baseline)
  ) {
    const keys = new Set([...Object.keys(current), ...Object.keys(baseline)]);
    for (const k of keys) {
      if (UNSAFE_PATH_KEYS.has(k)) continue;
      const childPath = prefix ? `${prefix}.${k}` : k;
      buildDiffMap(
        (current as Record<string, unknown>)[k],
        (baseline as Record<string, unknown>)[k],
        childPath,
        out,
        seen
      );
    }
  } else if (Array.isArray(current) || Array.isArray(baseline)) {
    const arrCur = Array.isArray(current) ? current : [];
    const arrBase = Array.isArray(baseline) ? baseline : [];
    const maxLen = Math.max(arrCur.length, arrBase.length);
    for (let i = 0; i < maxLen; i++) {
      buildDiffMap(arrCur[i], arrBase[i], `${prefix}[${i}]`, out, seen);
    }
  }
  return out;
}

function isValdevraSyncSchema<T>(s: unknown): s is Schema<T> {
  return (
    typeof s === 'object' &&
    s !== null &&
    '_type' in s &&
    typeof (s as Schema<T>).safeParse === 'function' &&
    !(s as Schema<T>)._isAsync
  );
}

function resolveDefaultDraftStorage(custom?: FormDraftStorage): FormDraftStorage | null {
  if (custom) return custom;
  try {
    const g = globalThis as unknown as { localStorage?: FormDraftStorage };
    if (g && g.localStorage && typeof g.localStorage.getItem === 'function') {
      return g.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

export function createForm<
  TValues extends Record<string, unknown>,
  TResult = unknown,
>(options: CreateFormOptions<TValues, TResult>): ValdevraForm<TValues, TResult> {
  const id = options.id ?? `vwf_form_${++formCounter}`;
  let initialBaseline = cloneValue(options.initialValues);

  const values = signal<TValues>(cloneValue(initialBaseline), { name: `${id}.values` });
  const fieldErrors = signal<Record<string, string>>({}, { name: `${id}.fieldErrors` });
  const formError = signal<string | null>(null, { name: `${id}.formError` });
  const touchedFields = signal<Record<string, boolean>>({}, { name: `${id}.touched` });
  const validatingFields = signal<Record<string, boolean>>({}, { name: `${id}.validating` });
  const fileMetadata = signal<Record<string, FormFileMeta[]>>({}, { name: `${id}.files` });
  const isSubmitting = signal<boolean>(false, { name: `${id}.submitting` });
  const submitCount = signal<number>(0, { name: `${id}.submitCount` });
  const submitError = signal<string | null>(null, { name: `${id}.submitError` });
  const submitResult = signal<TResult | null>(null, { name: `${id}.submitResult` });

  const dirtyFields = computed<Record<string, boolean>>(
    () => buildDiffMap(values.get(), initialBaseline),
    { name: `${id}.dirtyFields` }
  );

  const isDirty = computed<boolean>(
    () => Object.keys(dirtyFields.get()).length > 0 || Object.keys(fileMetadata.get()).length > 0,
    { name: `${id}.isDirty` }
  );

  const isValid = computed<boolean>(
    () => Object.keys(fieldErrors.get()).length === 0 && formError.get() === null,
    { name: `${id}.isValid` }
  );

  const isValidating = computed<boolean>(
    () => Object.values(validatingFields.get()).some(Boolean),
    { name: `${id}.isValidating` }
  );

  const isSubmitted = computed<boolean>(
    () => submitCount.get() > 0,
    { name: `${id}.isSubmitted` }
  );

  const registeredOptions = new Map<string, FormRegisterOptions<TValues, any>>();
  const arrayKeyMap = new Map<string, string[]>();
  const arrayHandles = new Map<string, FormFieldArray<any>>();
  let arrayKeySeq = 0;

  const asyncAbortControllers = new Map<string, AbortController>();
  const asyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const asyncSeq = new Map<string, number>();
  const syncOwnedErrors = new Set<string>();
  const boundElements = new Map<string, Set<FormControlElementLike>>();
  const watchCleanups = new Set<() => void>();

  let submitAbortController: AbortController | null = null;
  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  let draftWatcherStop: (() => void) | null = null;

  const defaultValidateMode = options.validateOn ?? 'input';
  const adaptedSchema = options.schema ? adaptSchema(options.schema) : null;
  const submitPolicy: FormSubmitPolicy = options.submitPolicy ?? 'ignore-while-submitting';
  const draftConfig = options.persistDraft;
  const draftStorage = draftConfig ? resolveDefaultDraftStorage(draftConfig.storage) : null;
  const draftExcluded = new Set(
    (draftConfig?.exclude ?? []).map((p) => {
      try {
        return canonicalizeFormPath(p) || p;
      } catch {
        return p;
      }
    })
  );

  function canon(name: string): string {
    return canonicalizeFormPath(name) || name.trim();
  }

  function ensureArrayKeys(path: string, length: number): string[] {
    let keys = arrayKeyMap.get(path);
    if (!keys) {
      keys = Array.from({ length }, () => `${sanitizeDomId(path)}_item_${++arrayKeySeq}`);
      arrayKeyMap.set(path, keys);
    } else if (keys.length < length) {
      while (keys.length < length) {
        keys.push(`${sanitizeDomId(path)}_item_${++arrayKeySeq}`);
      }
    } else if (keys.length > length) {
      keys.length = length;
    }
    return keys;
  }

  function clearAsyncFieldTimerAndAbort(name: string): void {
    const existingTimer = asyncTimers.get(name);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      asyncTimers.delete(name);
    }
    const existingController = asyncAbortControllers.get(name);
    if (existingController) {
      existingController.abort();
      asyncAbortControllers.delete(name);
    }
  }

  function clearAllAsync(): void {
    for (const k of new Set([...asyncTimers.keys(), ...asyncAbortControllers.keys()])) {
      clearAsyncFieldTimerAndAbort(k);
    }
  }

  function cancelAsyncField(key: string): void {
    clearAsyncFieldTimerAndAbort(key);
    asyncSeq.set(key, (asyncSeq.get(key) ?? 0) + 1);
    const cur = validatingFields.peek();
    if (hasOwn.call(cur, key)) {
      const next = { ...cur };
      delete next[key];
      validatingFields.set(next);
    }
  }

  function setSingleFieldError(name: string, msg: string | undefined | null, fromSync = false): void {
    const key = canon(name);
    const prev = fieldErrors.peek();
    if (!msg) {
      syncOwnedErrors.delete(key);
      if (!hasOwn.call(prev, key)) return;
      const next = { ...prev };
      delete next[key];
      fieldErrors.set(next);
    } else {
      if (fromSync) syncOwnedErrors.add(key);
      else syncOwnedErrors.delete(key);
      if (ownGet(prev, key) === msg) return;
      fieldErrors.set({ ...prev, [key]: msg });
    }
  }

  function applyCrossValidatorErrors(
    raw: FormCrossValidatorResult,
    targetErrors: Record<string, string>
  ): string | null {
    if (!raw || typeof raw !== 'object') return null;
    if ('formError' in raw || 'fieldErrors' in raw) {
      const structured = raw as {
        formError?: string | null;
        fieldErrors?: Record<string, string | undefined>;
      };
      if (structured.fieldErrors) {
        for (const [k, v] of Object.entries(structured.fieldErrors)) {
          if (v) targetErrors[canon(k)] = v;
        }
      }
      return structured.formError ?? null;
    }
    for (const [k, v] of Object.entries(raw as Record<string, string | undefined>)) {
      if (v) targetErrors[canon(k)] = v;
    }
    return null;
  }

  function collectSyncFieldAndSchemaErrors(currentValues: TValues): {
    errors: Record<string, string>;
    topError: string | null;
    needsAsyncSchemaFallback: boolean;
  } {
    const nextErrors: Record<string, string> = {};
    let topError: string | null = null;
    let needsAsyncSchemaFallback = false;

    if (options.schema) {
      if (isValdevraSyncSchema<TValues>(options.schema)) {
        const parsed = options.schema.safeParse(currentValues);
        if (!parsed.success) {
          for (const issue of parsed.errors) {
            const p = normalizeSchemaErrorPath(issue.path);
            if (!p) {
              if (!topError) topError = issue.message;
            } else if (!hasOwn.call(nextErrors, p)) {
              nextErrors[p] = issue.message;
            }
          }
        }
      } else {
        needsAsyncSchemaFallback = true;
      }
    }

    for (const [fieldPath, regOpts] of registeredOptions.entries()) {
      const val = getFormPathValue(currentValues, fieldPath);
      if (
        regOpts.required &&
        (val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0))
      ) {
        if (!hasOwn.call(nextErrors, fieldPath)) {
          nextErrors[fieldPath] = `${fieldPath} is required`;
        }
      }
      if (regOpts.validate) {
        const msg = regOpts.validate(val, currentValues);
        if (msg && !hasOwn.call(nextErrors, fieldPath)) {
          nextErrors[fieldPath] = msg;
        }
      }
      const fileRule = regOpts.fileRules ?? ownGet(options.fileRules, fieldPath);
      if (fileRule) {
        const files = ownGet(fileMetadata.peek(), fieldPath) ?? [];
        const fileErr = validateFormFiles(files, fileRule);
        if (fileErr && !hasOwn.call(nextErrors, fieldPath)) {
          nextErrors[fieldPath] = fileErr;
        }
      }
    }

    if (options.fileRules) {
      for (const [rawFieldPath, rule] of Object.entries(options.fileRules)) {
        const fieldPath = canon(rawFieldPath);
        if (registeredOptions.has(fieldPath)) continue;
        const files = ownGet(fileMetadata.peek(), fieldPath) ?? [];
        const fileErr = validateFormFiles(files, rule);
        if (fileErr && !hasOwn.call(nextErrors, fieldPath)) {
          nextErrors[fieldPath] = fileErr;
        }
      }
    }

    if (options.validate) {
      const crossTop = applyCrossValidatorErrors(options.validate(currentValues), nextErrors);
      if (crossTop) topError = crossTop;
    }

    return { errors: nextErrors, topError, needsAsyncSchemaFallback };
  }

  async function resolveSchemaErrorsAsync(currentValues: TValues): Promise<{
    schemaFieldErrors: Record<string, string>;
    schemaFormError: string | null;
  }> {
    const schemaFieldErrors: Record<string, string> = {};
    let schemaFormError: string | null = null;
    if (!adaptedSchema) return { schemaFieldErrors, schemaFormError };
    const parsed = await adaptedSchema.safeParseAsync(currentValues);
    if (!parsed.success) {
      for (const issue of parsed.errors as ValidationIssue[]) {
        const p = normalizeSchemaErrorPath(issue.path);
        if (!p) {
          if (!schemaFormError) schemaFormError = issue.message;
        } else if (!hasOwn.call(schemaFieldErrors, p)) {
          schemaFieldErrors[p] = issue.message;
        }
      }
    }
    return { schemaFieldErrors, schemaFormError };
  }

  async function mergeAsyncSchemaErrors(
    sync: { errors: Record<string, string>; topError: string | null; needsAsyncSchemaFallback: boolean },
    current: TValues
  ): Promise<{ topError: string | null; schemaFieldErrors: Record<string, string> }> {
    let topError = sync.topError;
    if (!sync.needsAsyncSchemaFallback) return { topError, schemaFieldErrors: {} };
    const extra = await resolveSchemaErrorsAsync(current);
    for (const [k, v] of Object.entries(extra.schemaFieldErrors)) {
      if (!hasOwn.call(sync.errors, k)) sync.errors[k] = v;
    }
    if (extra.schemaFormError && !topError) topError = extra.schemaFormError;
    return { topError, schemaFieldErrors: extra.schemaFieldErrors };
  }

  function getAsyncValidator(name: string): FormAsyncValidator<TValues, unknown> | undefined {
    const key = canon(name);
    if (registeredOptions.get(key)?.asyncValidator) {
      return registeredOptions.get(key)?.asyncValidator;
    }
    if (!options.asyncValidators) return undefined;
    return ownGet(options.asyncValidators, key) ?? ownGet(options.asyncValidators, name);
  }

  async function runAsyncFieldValidator(name: string): Promise<string | undefined> {
    const key = canon(name);
    const asyncRule = getAsyncValidator(key);
    if (!asyncRule) return ownGet(fieldErrors.peek(), key);

    clearAsyncFieldTimerAndAbort(key);
    const seq = (asyncSeq.get(key) ?? 0) + 1;
    asyncSeq.set(key, seq);

    const controller = new AbortController();
    asyncAbortControllers.set(key, controller);
    validatingFields.set({ ...validatingFields.peek(), [key]: true });

    try {
      const val = getFormPathValue(values.peek(), key);
      const errMsg = await asyncRule.validate(val, values.peek(), controller.signal);
      if (controller.signal.aborted || asyncSeq.get(key) !== seq) {
        return ownGet(fieldErrors.peek(), key);
      }
      setSingleFieldError(key, errMsg ?? undefined, false);
      return errMsg ?? undefined;
    } catch (err) {
      if (controller.signal.aborted || asyncSeq.get(key) !== seq) {
        return ownGet(fieldErrors.peek(), key);
      }
      const message = err instanceof Error ? err.message : 'Async validation failed';
      setSingleFieldError(key, message, false);
      return message;
    } finally {
      if (asyncSeq.get(key) === seq) {
        asyncAbortControllers.delete(key);
        const curVal = { ...validatingFields.peek() };
        delete curVal[key];
        validatingFields.set(curVal);
      }
    }
  }

  function scheduleAsyncValidation(name: string): void {
    const key = canon(name);
    const asyncRule = getAsyncValidator(key);
    if (!asyncRule) return;
    const rawDebounce = asyncRule.debounceMs ?? 0;
    const debounceMs = Number.isFinite(rawDebounce)
      ? Math.min(2_147_483_647, Math.max(0, Math.floor(rawDebounce)))
      : 0;
    clearAsyncFieldTimerAndAbort(key);
    if (debounceMs <= 0) {
      void runAsyncFieldValidator(key);
      return;
    }
    const seq = (asyncSeq.get(key) ?? 0) + 1;
    asyncSeq.set(key, seq);
    const timer = setTimeout(() => {
      asyncTimers.delete(key);
      if (asyncSeq.get(key) === seq) {
        void runAsyncFieldValidator(key);
      }
    }, debounceMs);
    asyncTimers.set(key, timer);
  }

  function reconcileSyncErrors(sync: {
    errors: Record<string, string>;
    topError: string | null;
    needsAsyncSchemaFallback: boolean;
  }, scopedKeys?: Set<string>): void {
    const nextErrors = { ...fieldErrors.peek() };
    for (const existingKey of Object.keys(nextErrors)) {
      if (scopedKeys && !scopedKeys.has(existingKey)) continue;
      if (
        !hasOwn.call(sync.errors, existingKey) &&
        !getAsyncValidator(existingKey) &&
        (syncOwnedErrors.has(existingKey) || scopedKeys?.has(existingKey))
      ) {
        delete nextErrors[existingKey];
        syncOwnedErrors.delete(existingKey);
      }
    }
    for (const [k, v] of Object.entries(sync.errors)) {
      if (scopedKeys && !scopedKeys.has(k)) continue;
      nextErrors[k] = v;
      syncOwnedErrors.add(k);
    }
    fieldErrors.set(nextErrors);
    if (!scopedKeys || sync.topError !== null) {
      formError.set(sync.topError);
    }
  }

  async function validateField(
    name: string,
    opts: { includeAsync?: boolean } = {}
  ): Promise<string | undefined> {
    const key = canon(name);
    const current = values.peek();
    const sync = collectSyncFieldAndSchemaErrors(current);

    const { topError: asyncTop, schemaFieldErrors } = sync.needsAsyncSchemaFallback
      ? await mergeAsyncSchemaErrors(sync, current)
      : { topError: sync.topError, schemaFieldErrors: {} as Record<string, string> };
    const asyncSchemaErr = ownGet(schemaFieldErrors, key);

    const syncErr = ownGet(sync.errors, key) ?? asyncSchemaErr;
    batch(() => {
      const nextErrors = { ...fieldErrors.peek() };
      for (const existingKey of Object.keys(nextErrors)) {
        if (
          !hasOwn.call(sync.errors, existingKey) &&
          !getAsyncValidator(existingKey) &&
          syncOwnedErrors.has(existingKey)
        ) {
          delete nextErrors[existingKey];
          syncOwnedErrors.delete(existingKey);
        }
      }
      for (const [k, v] of Object.entries(sync.errors)) {
        nextErrors[k] = v;
        syncOwnedErrors.add(k);
      }
      if (!syncErr && !getAsyncValidator(key)) {
        delete nextErrors[key];
        syncOwnedErrors.delete(key);
      }
      fieldErrors.set(nextErrors);
      formError.set(asyncTop);
    });

    if (syncErr) {
      if (getAsyncValidator(key)) cancelAsyncField(key);
      return syncErr;
    }
    if (opts.includeAsync !== false && getAsyncValidator(key)) {
      return runAsyncFieldValidator(key);
    }
    return undefined;
  }

  async function validateFields(
    names: readonly string[],
    opts: { includeAsync?: boolean } = {}
  ): Promise<FormValidateResult<TValues>> {
    const targetKeys = Array.from(new Set(names.map((n) => canon(n))));
    const scopedSet = new Set(targetKeys);
    const current = values.peek();
    const sync = collectSyncFieldAndSchemaErrors(current);
    const topError = sync.needsAsyncSchemaFallback
      ? (await mergeAsyncSchemaErrors(sync, current)).topError
      : sync.topError;

    batch(() => {
      reconcileSyncErrors({ ...sync, topError }, scopedSet);
    });

    const asyncTargets: string[] = [];
    for (const key of targetKeys) {
      if (!getAsyncValidator(key)) continue;
      if (hasOwn.call(sync.errors, key)) {
        cancelAsyncField(key);
      } else if (opts.includeAsync !== false) {
        asyncTargets.push(key);
      }
    }
    if (asyncTargets.length > 0) {
      await Promise.all(asyncTargets.map((key) => runAsyncFieldValidator(key)));
    }

    const currentErrors = fieldErrors.peek();
    const scopedFieldErrors: Record<string, string> = {};
    for (const key of targetKeys) {
      const errMsg = ownGet(currentErrors, key);
      if (errMsg) {
        scopedFieldErrors[key] = errMsg;
      }
    }
    const curFormError = formError.peek();
    return {
      valid: Object.keys(scopedFieldErrors).length === 0 && curFormError === null,
      values: cloneValue(values.peek()),
      fieldErrors: scopedFieldErrors,
      formError: curFormError,
    };
  }

  async function validateAll(
    opts: { includeAsync?: boolean } = {}
  ): Promise<FormValidateResult<TValues>> {
    const current = values.peek();
    const sync = collectSyncFieldAndSchemaErrors(current);
    const topError = sync.needsAsyncSchemaFallback
      ? (await mergeAsyncSchemaErrors(sync, current)).topError
      : sync.topError;

    batch(() => {
      syncOwnedErrors.clear();
      for (const k of Object.keys(sync.errors)) syncOwnedErrors.add(k);
      fieldErrors.set(sync.errors);
      formError.set(topError);
    });

    const asyncNames = new Set<string>();
    for (const [k, v] of registeredOptions.entries()) {
      if (v.asyncValidator) asyncNames.add(k);
    }
    if (options.asyncValidators) {
      for (const k of Object.keys(options.asyncValidators)) {
        asyncNames.add(canon(k));
      }
    }
    const candidates: string[] = [];
    for (const name of asyncNames) {
      if (hasOwn.call(sync.errors, name)) {
        cancelAsyncField(name);
      } else if (opts.includeAsync !== false) {
        candidates.push(name);
      }
    }
    if (candidates.length > 0) {
      await Promise.all(candidates.map((name) => runAsyncFieldValidator(name)));
    }

    const finalFieldErrors = { ...fieldErrors.peek() };
    const finalFormError = formError.peek();
    return {
      valid: Object.keys(finalFieldErrors).length === 0 && finalFormError === null,
      values: cloneValue(values.peek()),
      fieldErrors: finalFieldErrors,
      formError: finalFormError,
    };
  }

  function setValue(
    name: string,
    nextVal: unknown,
    opts: { validate?: boolean; touch?: boolean } = {}
  ): void {
    const key = canon(name);
    const regOpts = registeredOptions.get(key);
    const transformed = regOpts?.transform ? regOpts.transform(nextVal) : nextVal;
    const mode = regOpts?.validateOn ?? defaultValidateMode;

    batch(() => {
      values.set(setFormPathValue(values.peek(), key, transformed));
      if (opts.touch) {
        touchedFields.set({ ...touchedFields.peek(), [key]: true });
      }
      submitError.set(null);
    });

    const shouldValidate = opts.validate ?? mode === 'input';
    if (shouldValidate) {
      const sync = collectSyncFieldAndSchemaErrors(values.peek());
      if (sync.needsAsyncSchemaFallback) {
        void validateField(key, { includeAsync: !hasOwn.call(sync.errors, key) });
        return;
      }
      batch(() => {
        // Reconcile stale sync errors across dependent fields without clobbering manual/async errors on unrelated fields
        const merged = { ...fieldErrors.peek() };
        for (const existingKey of Object.keys(merged)) {
          if (!hasOwn.call(sync.errors, existingKey) && syncOwnedErrors.has(existingKey)) {
            delete merged[existingKey];
            syncOwnedErrors.delete(existingKey);
          }
        }
        for (const [k, msg] of Object.entries(sync.errors)) {
          merged[k] = msg;
          syncOwnedErrors.add(k);
        }
        if (!hasOwn.call(sync.errors, key)) {
          delete merged[key];
          syncOwnedErrors.delete(key);
        }
        fieldErrors.set(merged);
        if (options.validate || options.schema) {
          formError.set(sync.topError);
        }
      });
      if (getAsyncValidator(key)) {
        if (hasOwn.call(sync.errors, key)) {
          cancelAsyncField(key);
        } else {
          scheduleAsyncValidation(key);
        }
      }
    }
  }

  function deepMergeObjects(
    target: Record<string, unknown>,
    source: Record<string, unknown>
  ): Record<string, unknown> {
    const out: Record<string, unknown> = { ...target };
    for (const [k, val] of Object.entries(source)) {
      if (UNSAFE_PATH_KEYS.has(k)) continue;
      const cur = out[k];
      if (
        val !== null &&
        typeof val === 'object' &&
        !Array.isArray(val) &&
        !(val instanceof Date) &&
        cur !== null &&
        typeof cur === 'object' &&
        !Array.isArray(cur) &&
        !(cur instanceof Date)
      ) {
        out[k] = deepMergeObjects(cur as Record<string, unknown>, val as Record<string, unknown>);
      } else {
        out[k] = cloneValue(val);
      }
    }
    return out;
  }

  function setValues(
    patch: Partial<TValues> & Record<string, unknown>,
    opts: { validate?: boolean; touch?: boolean; deep?: boolean } = {}
  ): void {
    batch(() => {
      let next: Record<string, unknown> = values.peek();
      const nextTouched = opts.touch ? { ...touchedFields.peek() } : null;
      if (opts.deep) {
        next = deepMergeObjects(next, patch as Record<string, unknown>);
        if (nextTouched) {
          for (const p of collectLeafPaths(patch)) nextTouched[canon(p)] = true;
        }
      } else {
        for (const [k, v] of Object.entries(patch)) {
          if (UNSAFE_PATH_KEYS.has(k)) continue;
          const ck = canon(k);
          next = setFormPathValue(next, ck, cloneValue(v));
          if (nextTouched) nextTouched[ck] = true;
        }
      }
      values.set(next as TValues);
      if (nextTouched) touchedFields.set(nextTouched);
      submitError.set(null);
    });
    if (opts.validate) {
      void validateAll({ includeAsync: false });
    }
  }

  function setInitialValues(
    nextInitialValues: TValues,
    opts: { keepDirtyValues?: boolean; resetErrors?: boolean } = {}
  ): void {
    const dirtySnapshot = opts.keepDirtyValues ? dirtyFields.peek() : null;
    const currentSnapshot = opts.keepDirtyValues ? values.peek() : null;
    initialBaseline = cloneValue(nextInitialValues);

    batch(() => {
      let mergedValues = cloneValue(initialBaseline);
      if (dirtySnapshot && currentSnapshot) {
        for (const leafPath of collectLeafPaths(currentSnapshot)) {
          const ck = canon(leafPath);
          if (ownGet(dirtySnapshot, ck)) {
            mergedValues = setFormPathValue(
              mergedValues,
              ck,
              cloneValue(getFormPathValue(currentSnapshot, ck))
            );
          }
        }
      }
      for (const arrayPath of arrayKeyMap.keys()) {
        const raw = getFormPathValue(mergedValues, arrayPath);
        const len = Array.isArray(raw) ? raw.length : 0;
        ensureArrayKeys(arrayPath, len);
      }
      values.set(mergedValues);
      if (opts.resetErrors) {
        syncOwnedErrors.clear();
        fieldErrors.set({});
        formError.set(null);
      }
    });
  }

  function setTouched(
    name: string,
    touched = true,
    opts: { validate?: boolean } = {}
  ): void {
    const key = canon(name);
    touchedFields.set({ ...touchedFields.peek(), [key]: touched });
    const mode = registeredOptions.get(key)?.validateOn ?? defaultValidateMode;
    const shouldValidate = opts.validate ?? (touched && (mode === 'blur' || mode === 'input'));
    if (shouldValidate) {
      void validateField(key, { includeAsync: mode === 'blur' });
    }
  }

  function setError(name: string, message: string | null | undefined): void {
    setSingleFieldError(name, message ?? undefined, false);
  }

  function clearErrors(names?: string | readonly string[]): void {
    if (names === undefined) {
      syncOwnedErrors.clear();
      batch(() => {
        fieldErrors.set({});
        formError.set(null);
      });
      return;
    }
    const list = (typeof names === 'string' ? [names] : names).map((n) => canon(n));
    const next = { ...fieldErrors.peek() };
    let changed = false;
    for (const key of list) {
      syncOwnedErrors.delete(key);
      if (hasOwn.call(next, key)) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      fieldErrors.set(next);
    }
  }

  function setFormError(message: string | null): void {
    formError.set(message);
  }

  function setFiles(
    name: string,
    filesInput: readonly FormFileInputLike[] | FileList | null,
    rules?: FormFileValidationRule
  ): FormFileMeta[] {
    const key = canon(name);
    const normalized = normalizeFormFiles(filesInput);
    const effectiveRules =
      rules ??
      registeredOptions.get(key)?.fileRules ??
      ownGet(options.fileRules, key) ??
      ownGet(options.fileRules, name);
    const err = effectiveRules ? validateFormFiles(normalized, effectiveRules) : undefined;

    batch(() => {
      const nextFiles = { ...fileMetadata.peek() };
      if (normalized.length > 0) {
        nextFiles[key] = normalized;
      } else {
        delete nextFiles[key];
      }
      fileMetadata.set(nextFiles);
      values.set(setFormPathValue(values.peek(), key, normalized));
      touchedFields.set({ ...touchedFields.peek(), [key]: true });
      setSingleFieldError(key, err, true);
    });

    return normalized;
  }

  function getError(name: string): string | undefined {
    const key = canon(name);
    const map = fieldErrors.get();
    return ownGet(map, key) ?? ownGet(map, name);
  }

  function isFieldDirty(name: string): boolean {
    const key = canon(name);
    return Boolean(ownGet(dirtyFields.get(), key));
  }

  function isFieldTouched(name: string): boolean {
    const key = canon(name);
    return Boolean(ownGet(touchedFields.get(), key));
  }

  function getFieldState<TField = unknown>(name: string): FormFieldState<TField> {
    const key = canon(name);
    const domId = `${id}-${sanitizeDomId(key)}`;
    const errorId = `${domId}-error`;
    const errs = fieldErrors.get();
    const err = ownGet(errs, key) ?? ownGet(errs, name);
    const validating = Boolean(ownGet(validatingFields.get(), key));
    const req = registeredOptions.get(key)?.required;

    const a11y: FormA11yProps = {
      id: domId,
      name: key,
      'aria-invalid': err ? 'true' : 'false',
      ...(err ? { 'aria-describedby': errorId, 'aria-errormessage': errorId } : {}),
      ...(validating ? { 'aria-busy': 'true' } : {}),
      ...(req ? { 'aria-required': 'true' } : {}),
    };

    return {
      name: key,
      id: domId,
      errorId,
      value: getFormPathValue(values.get(), key) as TField,
      initialValue: getFormPathValue(initialBaseline, key) as TField,
      error: err,
      touched: Boolean(ownGet(touchedFields.get(), key)),
      dirty: Boolean(ownGet(dirtyFields.get(), key)),
      validating,
      a11y,
    };
  }

  function syncElementDomState(el: FormControlElementLike, key: string): void {
    const val = getFormPathValue(values.peek(), key);
    const t = (el.type ?? '').toLowerCase();
    if (t === 'checkbox') {
      el.checked = Boolean(val);
    } else if (t === 'radio') {
      el.checked = String(val ?? '') === String(el.value ?? '');
    } else if (t === 'select-multiple' && el.options && Array.isArray(val)) {
      const selectedSet = new Set(val.map(String));
      for (let i = 0; i < el.options.length; i++) {
        const opt = el.options[i];
        if (opt) opt.selected = selectedSet.has(opt.value);
      }
    } else if (t !== 'file') {
      const str = val === undefined || val === null ? '' : String(val);
      if (el.value !== str) el.value = str;
    }

    if (typeof el.setAttribute === 'function') {
      const state = getFieldState(key);
      el.setAttribute('aria-invalid', state.a11y['aria-invalid']);
      if (state.a11y['aria-describedby']) {
        el.setAttribute('aria-describedby', state.a11y['aria-describedby']);
        el.setAttribute('aria-errormessage', state.a11y['aria-errormessage']!);
      } else if (typeof el.removeAttribute === 'function') {
        el.removeAttribute('aria-describedby');
        el.removeAttribute('aria-errormessage');
      }
      if (state.validating) {
        el.setAttribute('aria-busy', 'true');
      } else if (typeof el.removeAttribute === 'function') {
        el.removeAttribute('aria-busy');
      }
    }
  }

  function bindControlElement(key: string, el: FormControlElementLike): () => void {
    let set = boundElements.get(key);
    if (!set) {
      set = new Set();
      boundElements.set(key, set);
    }
    set.add(el);
    syncElementDomState(el, key);

    const onInputOrChange = (ev: unknown) => {
      const t = (el.type ?? '').toLowerCase();
      if (t === 'file') {
        setFiles(key, el.files ?? (extractInputValue(ev) as FileList | null));
        return;
      }
      if (t === 'radio') {
        if (el.checked) setValue(key, el.value, { touch: true });
        return;
      }
      const nextVal = ev !== undefined ? extractInputValue(ev) : el.value;
      setValue(key, nextVal, { touch: true });
    };
    const onBlur = () => setTouched(key, true);

    el.addEventListener?.('input', onInputOrChange);
    el.addEventListener?.('change', onInputOrChange);
    el.addEventListener?.('blur', onBlur);

    const watcher = computed(() => getFieldState(key), { name: `${id}.bind(${key})` });
    const unsubWatcher = watcher.subscribe(() => {
      syncElementDomState(el, key);
    });
    const stopWatcher = () => {
      unsubWatcher();
      watcher.dispose();
    };
    watchCleanups.add(stopWatcher);

    const cleanup = () => {
      stopWatcher();
      watchCleanups.delete(stopWatcher);
      el.removeEventListener?.('input', onInputOrChange);
      el.removeEventListener?.('change', onInputOrChange);
      el.removeEventListener?.('blur', onBlur);
      boundElements.get(key)?.delete(el);
    };
    return cleanup;
  }

  function resetField(
    name: string,
    opts: { defaultValue?: unknown; keepError?: boolean; keepTouched?: boolean; keepDirty?: boolean } = {}
  ): void {
    const key = canon(name);
    cancelAsyncField(key);

    batch(() => {
      if (opts.defaultValue !== undefined) {
        const cloned = cloneValue(opts.defaultValue);
        if (!opts.keepDirty) {
          initialBaseline = setFormPathValue(initialBaseline, key, cloned);
        }
        values.set(setFormPathValue(values.peek(), key, cloned));
      } else {
        const baseVal = cloneValue(getFormPathValue(initialBaseline, key));
        values.set(setFormPathValue(values.peek(), key, baseVal));
      }

      if (!opts.keepError) {
        setSingleFieldError(key, undefined, false);
      }
      if (!opts.keepTouched) {
        const nextTouched = { ...touchedFields.peek() };
        delete nextTouched[key];
        touchedFields.set(nextTouched);
      }
      const nextFiles = { ...fileMetadata.peek() };
      if (hasOwn.call(nextFiles, key)) {
        delete nextFiles[key];
        fileMetadata.set(nextFiles);
      }
    });
  }

  function unregister(name: string, opts: { keepValue?: boolean; keepError?: boolean } = {}): void {
    const key = canon(name);
    clearAsyncFieldTimerAndAbort(key);
    registeredOptions.delete(key);
    boundElements.delete(key);
    batch(() => {
      if (!opts.keepError) {
        setSingleFieldError(key, undefined, false);
      }
      if (!opts.keepValue) {
        const nextTouched = { ...touchedFields.peek() };
        delete nextTouched[key];
        touchedFields.set(nextTouched);
        values.set(setFormPathValue(values.peek(), key, undefined));
      }
    });
  }

  function focus(name: string): boolean {
    const key = canon(name);
    const els = boundElements.get(key);
    if (els) {
      for (const el of els) {
        if (typeof el.focus === 'function') {
          el.focus();
          options.onFocusField?.(key);
          return true;
        }
      }
    }
    if (options.onFocusField) {
      options.onFocusField(key);
      return true;
    }
    return false;
  }

  function getFirstErrorField(): string | null {
    const errs = fieldErrors.peek();
    const keys = Object.keys(errs);
    if (keys.length === 0) return null;
    for (const regKey of registeredOptions.keys()) {
      if (hasOwn.call(errs, regKey)) return regKey;
    }
    return keys[0];
  }

  function register<TField = unknown>(
    name: string,
    fieldOpts: FormRegisterOptions<TValues, TField> = {}
  ): RegisteredFormField<TField> {
    const key = canon(name);
    registeredOptions.set(key, fieldOpts);
    const domId = `${id}-${sanitizeDomId(key)}`;
    const errorId = `${domId}-error`;

    const buildA11y = (): FormA11yProps => {
      const errs = fieldErrors.get();
      const err = ownGet(errs, key) ?? ownGet(errs, name);
      const validating = Boolean(ownGet(validatingFields.get(), key));
      return {
        id: domId,
        name: key,
        'aria-invalid': err ? 'true' : 'false',
        ...(err ? { 'aria-describedby': errorId, 'aria-errormessage': errorId } : {}),
        ...(validating ? { 'aria-busy': 'true' } : {}),
        ...(fieldOpts.required ? { 'aria-required': 'true' } : {}),
      };
    };

    return {
      name: key,
      id: domId,
      errorId,
      getValue: () => getFormPathValue(values.get(), key) as TField,
      setValue: (next, opts) => setValue(key, next, opts),
      getError: () => {
        const errs = fieldErrors.get();
        return ownGet(errs, key) ?? ownGet(errs, name);
      },
      isTouched: () => Boolean(ownGet(touchedFields.get(), key)),
      isDirty: () => Boolean(ownGet(dirtyFields.get(), key)),
      isValidating: () => Boolean(ownGet(validatingFields.get(), key)),
      getA11yProps: buildA11y,
      onInput: (evOrVal) => setValue(key, extractInputValue(evOrVal), { touch: true }),
      onChange: (evOrVal) => setValue(key, extractInputValue(evOrVal), { touch: true }),
      onBlur: () => setTouched(key, true),
      onFileChange: (filesOrEv) => {
        const extracted = extractInputValue(filesOrEv);
        setFiles(key, extracted as readonly FormFileInputLike[] | FileList | null, fieldOpts.fileRules);
      },
      bind: (el) => bindControlElement(key, el),
      reset: (opts) => resetField(key, opts),
      focus: () => focus(key),
    };
  }

  function remapArrayPathState(
    arrayPath: string,
    remapIndex: (oldIdx: number) => number | null
  ): void {
    const escaped = arrayPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`^${escaped}\\[(\\d+)\\](.*)$`);

    const remapRecord = <TVal>(rec: Record<string, TVal>): Record<string, TVal> => {
      const out: Record<string, TVal> = {};
      for (const [k, v] of Object.entries(rec)) {
        const m = k.match(re);
        if (!m) {
          out[k] = v;
          continue;
        }
        const nextIdx = remapIndex(Number(m[1]));
        if (nextIdx !== null && nextIdx >= 0) {
          out[`${arrayPath}[${nextIdx}]${m[2]}`] = v;
        }
      }
      return out;
    };

    for (const k of new Set([...asyncTimers.keys(), ...asyncAbortControllers.keys()])) {
      if (re.test(k)) cancelAsyncField(k);
    }
    const nextSyncOwned = new Set<string>();
    for (const k of syncOwnedErrors) {
      const m = k.match(re);
      if (!m) {
        nextSyncOwned.add(k);
        continue;
      }
      const nextIdx = remapIndex(Number(m[1]));
      if (nextIdx !== null && nextIdx >= 0) {
        nextSyncOwned.add(`${arrayPath}[${nextIdx}]${m[2]}`);
      }
    }
    syncOwnedErrors.clear();
    for (const k of nextSyncOwned) syncOwnedErrors.add(k);

    fieldErrors.set(remapRecord(fieldErrors.peek()));
    touchedFields.set(remapRecord(touchedFields.peek()));
    validatingFields.set(remapRecord(validatingFields.peek()));
    fileMetadata.set(remapRecord(fileMetadata.peek()));
  }

  function revalidateArrayOnMutation(arrayPath: string): void {
    if (defaultValidateMode !== 'input') return;
    const sync = collectSyncFieldAndSchemaErrors(values.peek());
    if (sync.needsAsyncSchemaFallback) return;
    const escaped = arrayPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const arraySubtreeRe = new RegExp(`^${escaped}(?:\\[|$)`);
    batch(() => {
      const nextErrors = { ...fieldErrors.peek() };
      for (const existingKey of Object.keys(nextErrors)) {
        if (
          arraySubtreeRe.test(existingKey) &&
          !hasOwn.call(sync.errors, existingKey) &&
          syncOwnedErrors.has(existingKey)
        ) {
          delete nextErrors[existingKey];
          syncOwnedErrors.delete(existingKey);
        }
      }
      for (const [k, msg] of Object.entries(sync.errors)) {
        if (arraySubtreeRe.test(k)) {
          nextErrors[k] = msg;
          syncOwnedErrors.add(k);
        }
      }
      fieldErrors.set(nextErrors);
      if (options.validate || options.schema) {
        formError.set(sync.topError);
      }
    });
  }

  function fieldArray<TItem = unknown>(name: string): FormFieldArray<TItem> {
    const arrayPath = canon(name);
    const existing = arrayHandles.get(arrayPath);
    if (existing) return existing as FormFieldArray<TItem>;

    const fieldsComputed = computed<Array<FieldArrayEntry<TItem>>>(
      () => {
        const raw = getFormPathValue(values.get(), arrayPath);
        const list = Array.isArray(raw) ? (raw as TItem[]) : [];
        const keys = ensureArrayKeys(arrayPath, list.length);
        return list.map((item, idx) => ({
          key: keys[idx],
          index: idx,
          path: `${arrayPath}[${idx}]`,
          value: item,
        }));
      },
      { name: `${id}.fieldArray(${arrayPath})` }
    );

    const lengthComputed = computed<number>(
      () => fieldsComputed.get().length,
      { name: `${id}.fieldArray(${arrayPath}).length` }
    );

    const getArray = (): TItem[] => {
      const cur = getFormPathValue(values.peek(), arrayPath);
      return Array.isArray(cur) ? [...(cur as TItem[])] : [];
    };

    const handle: FormFieldArray<TItem> = {
      name: arrayPath,
      fields: fieldsComputed,
      length: lengthComputed,
      append(item: TItem) {
        const list = getArray();
        const keys = [...ensureArrayKeys(arrayPath, list.length), `${sanitizeDomId(arrayPath)}_item_${++arrayKeySeq}`];
        list.push(cloneValue(item));
        batch(() => {
          arrayKeyMap.set(arrayPath, keys);
          values.set(setFormPathValue(values.peek(), arrayPath, list));
          revalidateArrayOnMutation(arrayPath);
        });
      },
      prepend(item: TItem) {
        const list = getArray();
        const keys = [`${sanitizeDomId(arrayPath)}_item_${++arrayKeySeq}`, ...ensureArrayKeys(arrayPath, list.length)];
        list.unshift(cloneValue(item));
        batch(() => {
          arrayKeyMap.set(arrayPath, keys);
          remapArrayPathState(arrayPath, (i) => i + 1);
          values.set(setFormPathValue(values.peek(), arrayPath, list));
          revalidateArrayOnMutation(arrayPath);
        });
      },
      insert(index: number, item: TItem) {
        const list = getArray();
        const safeIdx = Number.isFinite(index) ? Math.floor(index) : list.length;
        const clamped = Math.max(0, Math.min(safeIdx, list.length));
        const keys = [...ensureArrayKeys(arrayPath, list.length)];
        keys.splice(clamped, 0, `${sanitizeDomId(arrayPath)}_item_${++arrayKeySeq}`);
        list.splice(clamped, 0, cloneValue(item));
        batch(() => {
          arrayKeyMap.set(arrayPath, keys);
          remapArrayPathState(arrayPath, (i) => (i >= clamped ? i + 1 : i));
          values.set(setFormPathValue(values.peek(), arrayPath, list));
          revalidateArrayOnMutation(arrayPath);
        });
      },
      remove(index: number) {
        const list = getArray();
        if (!Number.isInteger(index) || index < 0 || index >= list.length) return;
        const keys = [...ensureArrayKeys(arrayPath, list.length)];
        keys.splice(index, 1);
        list.splice(index, 1);
        batch(() => {
          arrayKeyMap.set(arrayPath, keys);
          remapArrayPathState(arrayPath, (i) => (i === index ? null : i > index ? i - 1 : i));
          values.set(setFormPathValue(values.peek(), arrayPath, list));
          revalidateArrayOnMutation(arrayPath);
        });
      },
      move(fromIndex: number, toIndex: number) {
        const list = getArray();
        if (
          !Number.isInteger(fromIndex) ||
          !Number.isInteger(toIndex) ||
          fromIndex < 0 ||
          fromIndex >= list.length ||
          toIndex < 0 ||
          toIndex >= list.length ||
          fromIndex === toIndex
        ) {
          return;
        }
        const keys = [...ensureArrayKeys(arrayPath, list.length)];
        const [movedItem] = list.splice(fromIndex, 1);
        const [movedKey] = keys.splice(fromIndex, 1);
        list.splice(toIndex, 0, movedItem);
        keys.splice(toIndex, 0, movedKey);
        batch(() => {
          arrayKeyMap.set(arrayPath, keys);
          remapArrayPathState(arrayPath, (i) => {
            if (i === fromIndex) return toIndex;
            if (fromIndex < toIndex && i > fromIndex && i <= toIndex) return i - 1;
            if (fromIndex > toIndex && i >= toIndex && i < fromIndex) return i + 1;
            return i;
          });
          values.set(setFormPathValue(values.peek(), arrayPath, list));
        });
      },
      swap(indexA: number, indexB: number) {
        const list = getArray();
        if (
          !Number.isInteger(indexA) ||
          !Number.isInteger(indexB) ||
          indexA < 0 ||
          indexA >= list.length ||
          indexB < 0 ||
          indexB >= list.length ||
          indexA === indexB
        ) {
          return;
        }
        const keys = [...ensureArrayKeys(arrayPath, list.length)];
        [list[indexA], list[indexB]] = [list[indexB], list[indexA]];
        [keys[indexA], keys[indexB]] = [keys[indexB], keys[indexA]];
        batch(() => {
          arrayKeyMap.set(arrayPath, keys);
          remapArrayPathState(arrayPath, (i) => (i === indexA ? indexB : i === indexB ? indexA : i));
          values.set(setFormPathValue(values.peek(), arrayPath, list));
        });
      },
      replace(items: readonly TItem[]) {
        const nextList = items.map((item) => cloneValue(item));
        const nextKeys = nextList.map(() => `${sanitizeDomId(arrayPath)}_item_${++arrayKeySeq}`);
        batch(() => {
          arrayKeyMap.set(arrayPath, nextKeys);
          remapArrayPathState(arrayPath, () => null);
          values.set(setFormPathValue(values.peek(), arrayPath, nextList));
          revalidateArrayOnMutation(arrayPath);
        });
      },
    };

    arrayHandles.set(arrayPath, handle);
    return handle;
  }

  function toFormData(): FormData {
    const fd = new FormData();
    const cur = values.peek();
    const uploaded = fileMetadata.peek();

    const seen = new WeakSet<object>();
    const appendEntries = (obj: unknown, prefix = '') => {
      if (obj === undefined || obj === null) return;
      if (obj instanceof Date) {
        if (prefix && Number.isFinite(obj.getTime())) fd.append(prefix, obj.toISOString());
        return;
      }
      if (typeof obj === 'object') {
        if (seen.has(obj as object)) return;
        seen.add(obj as object);
        if (Array.isArray(obj)) {
          for (let i = 0; i < obj.length; i++) {
            appendEntries(obj[i], `${prefix}[${i}]`);
          }
        } else {
          for (const [k, val] of Object.entries(obj as Record<string, unknown>)) {
            if (UNSAFE_PATH_KEYS.has(k)) continue;
            const nextKey = prefix ? `${prefix}.${k}` : k;
            if (hasOwn.call(uploaded, canon(nextKey))) continue;
            appendEntries(val, nextKey);
          }
        }
        seen.delete(obj as object);
        return;
      }
      if (prefix) {
        fd.append(prefix, String(obj));
      }
    };

    appendEntries(cur);
    for (const [fieldName, files] of Object.entries(uploaded)) {
      fd.append(fieldName, JSON.stringify(files));
    }
    return fd;
  }

  function fromFormData(
    formData:
      | FormData
      | Iterable<[string, FormDataEntryValue | FormFileInputLike | string]>,
    opts: ParseFormDataOptions & { validate?: boolean; touch?: boolean; replace?: boolean } = {}
  ): ParsedFormDataResult<TValues> {
    const parsed = parseFormData<TValues>(formData, opts);
    batch(() => {
      const prevTouched = touchedFields.peek();
      if (opts.replace) {
        fileMetadata.set({});
        values.set(cloneValue({ ...initialBaseline, ...parsed.values }) as TValues);
      } else {
        setValues(parsed.values as Partial<TValues> & Record<string, unknown>, {
          deep: true,
          touch: opts.touch,
        });
      }
      for (const [fileField, metas] of Object.entries(parsed.files)) {
        setFiles(fileField, metas);
      }
      if (!opts.touch) {
        touchedFields.set(prevTouched);
      }
    });
    if (opts.validate) {
      void validateAll({ includeAsync: false });
    }
    return parsed;
  }

  function watch(
    first: string | ((values: TValues) => any),
    second?: ((val: any, prev: any) => void) | { immediate?: boolean },
    third?: { immediate?: boolean }
  ): () => void {
    const isFullValuesListener = typeof first === 'function' && (typeof second !== 'function');
    if (isFullValuesListener) {
      const listener = first as (values: TValues) => void;
      const opts = (typeof second === 'object' ? second : undefined) ?? {};
      let prev = cloneValue(values.peek());
      if (opts.immediate) listener(cloneValue(prev));
      const unsub = values.subscribe((next) => {
        if (!deepEqual(next, prev)) {
          prev = cloneValue(next);
          listener(cloneValue(next));
        }
      });
      watchCleanups.add(unsub);
      return () => {
        unsub();
        watchCleanups.delete(unsub);
      };
    }

    const listener = second as (val: any, prev: any) => void;
    const opts = third ?? {};
    const readSlice =
      typeof first === 'string'
        ? () => getFormPathValue(values.get(), canon(first))
        : () => (first as (v: TValues) => unknown)(values.get());

    const sliceComp = computed(readSlice, {
      name: `${id}.watch(${typeof first === 'string' ? first : 'selector'})`,
    });
    let prevSlice = cloneValue(sliceComp.peek());
    if (opts.immediate) {
      listener(cloneValue(prevSlice), undefined);
    }
    const unsub = sliceComp.subscribe((nextSlice) => {
      if (!deepEqual(nextSlice, prevSlice)) {
        const oldSlice = cloneValue(prevSlice);
        prevSlice = cloneValue(nextSlice);
        listener(cloneValue(nextSlice), oldSlice);
      }
    });
    const stopSliceWatch = () => {
      unsub();
      sliceComp.dispose();
    };
    watchCleanups.add(stopSliceWatch);
    return () => {
      stopSliceWatch();
      watchCleanups.delete(stopSliceWatch);
    };
  }

  function omitFormPath(root: Record<string, unknown>, path: string): void {
    let segs: Array<string | number>;
    try {
      segs = parseFormPath(path);
    } catch {
      return;
    }
    if (segs.length === 0) return;
    let cur: unknown = root;
    for (let i = 0; i < segs.length - 1; i++) {
      const seg = segs[i];
      if (cur === null || typeof cur !== 'object') return;
      if (typeof seg === 'number') {
        if (!Array.isArray(cur)) return;
        cur = cur[seg];
      } else {
        if (UNSAFE_PATH_KEYS.has(seg) || !hasOwn.call(cur, seg)) return;
        cur = (cur as Record<string, unknown>)[seg];
      }
    }
    const leaf = segs[segs.length - 1];
    if (cur === null || typeof cur !== 'object') return;
    if (typeof leaf === 'number') {
      if (Array.isArray(cur) && leaf >= 0 && leaf < cur.length) {
        cur[leaf] = undefined;
      }
    } else if (!UNSAFE_PATH_KEYS.has(leaf) && hasOwn.call(cur, leaf)) {
      delete (cur as Record<string, unknown>)[leaf];
    }
  }

  function saveDraft(): boolean {
    if (!draftConfig || !draftStorage) return false;
    const current = cloneValue(values.peek()) as Record<string, unknown>;
    for (const exPath of draftExcluded) {
      omitFormPath(current, exPath);
    }
    const stripUndefined = (obj: unknown): unknown => {
      if (obj === null || typeof obj !== 'object' || obj instanceof Date) return obj;
      if (Array.isArray(obj)) return obj.map(stripUndefined);
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (!UNSAFE_PATH_KEYS.has(k) && v !== undefined) setCleanProp(out, k, stripUndefined(v));
      }
      return out;
    };
    try {
      draftStorage.setItem(
        draftConfig.key,
        JSON.stringify({
          version: 1,
          savedAt: new Date().toISOString(),
          values: stripUndefined(current),
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  function restoreDraft(): boolean {
    if (!draftConfig || !draftStorage) return false;
    const raw = draftStorage.getItem(draftConfig.key);
    if (!raw || raw.length > 1_048_576) return false;
    try {
      const parsed = JSON.parse(raw) as { values?: Record<string, unknown> };
      if (!parsed || typeof parsed.values !== 'object' || parsed.values === null || Array.isArray(parsed.values)) {
        return false;
      }
      let sanitized = sanitizeClonedTree(cloneValue(parsed.values)) as Record<string, unknown>;
      for (const exPath of draftExcluded) {
        const origVal = cloneValue(getFormPathValue(initialBaseline, exPath));
        if (origVal !== undefined) {
          sanitized = setFormPathValue(sanitized, exPath, origVal);
        } else {
          omitFormPath(sanitized, exPath);
        }
      }
      setValues(sanitized as Partial<TValues> & Record<string, unknown>, { deep: true });
      return true;
    } catch {
      return false;
    }
  }

  function clearDraft(): void {
    if (draftTimer !== null) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    if (draftConfig && draftStorage) {
      try {
        draftStorage.removeItem(draftConfig.key);
      } catch {
        // Ignore restricted storage environments
      }
    }
  }

  if (draftConfig && draftStorage) {
    if (draftConfig.restoreOnInit !== false) {
      restoreDraft();
    }
    const rawDebounce = draftConfig.debounceMs ?? 120;
    const debounceMs = Number.isFinite(rawDebounce)
      ? Math.min(2_147_483_647, Math.max(0, Math.floor(rawDebounce)))
      : 120;
    draftWatcherStop = watch(() => {
      if (draftTimer !== null) clearTimeout(draftTimer);
      if (debounceMs <= 0) {
        saveDraft();
      } else {
        draftTimer = setTimeout(() => {
          draftTimer = null;
          saveDraft();
        }, debounceMs);
      }
    });
  }

  async function handleSubmit(
    eventOrHandler?:
      | { preventDefault?: () => void }
      | ((vals: TValues) => Promise<TResult> | TResult),
    overrideHandler?: (vals: TValues) => Promise<TResult> | TResult
  ): Promise<FormSubmissionResult<TResult>> {
    let customSubmit = overrideHandler;
    if (typeof eventOrHandler === 'function') {
      customSubmit = eventOrHandler;
    } else if (eventOrHandler && typeof eventOrHandler.preventDefault === 'function') {
      eventOrHandler.preventDefault();
    }

    if (isSubmitting.peek()) {
      if (submitPolicy === 'ignore-while-submitting') {
        return {
          ok: false,
          aborted: true,
          formError: 'Submission already in progress',
        };
      }
      if (submitPolicy === 'abort-previous' && submitAbortController) {
        submitAbortController.abort();
      }
    }

    const activeController = new AbortController();
    submitAbortController = activeController;
    isSubmitting.set(true);

    batch(() => {
      const nextTouched = { ...touchedFields.peek() };
      for (const path of collectLeafPaths(values.peek())) {
        nextTouched[canon(path)] = true;
      }
      for (const regName of registeredOptions.keys()) {
        nextTouched[regName] = true;
      }
      touchedFields.set(nextTouched);
      submitCount.set(submitCount.peek() + 1);
      submitError.set(null);
    });

    let lastValidatedValues = values.peek();
    try {
      const validation = await validateAll({ includeAsync: true });
      lastValidatedValues = validation.values;
      if (activeController.signal.aborted) {
        return { ok: false, aborted: true };
      }
      if (!validation.valid) {
        const firstErr =
          validation.formError ??
          Object.values(validation.fieldErrors)[0] ??
          'Please correct highlighted form errors';
        submitError.set(firstErr);
        if (options.focusOnError !== false) {
          const firstField = getFirstErrorField();
          if (firstField) focus(firstField);
        }
        return {
          ok: false,
          formError: validation.formError,
          fieldErrors: validation.fieldErrors,
        };
      }

      let outcome: TResult;
      if (customSubmit) {
        outcome = await customSubmit(validation.values);
      } else if (options.onSubmit) {
        outcome = await options.onSubmit(validation.values, {
          files: cloneValue(fileMetadata.peek()),
          signal: activeController.signal,
          formData: toFormData,
          setError,
          setFormError,
        });
      } else if (options.router && options.action) {
        const actionRes = await options.router.submitAction<TResult, TValues>(
          options.action,
          validation.values
        );
        if (!actionRes.ok) {
          throw new Error(actionRes.error ?? 'Route action submission failed');
        }
        outcome = actionRes.data as TResult;
      } else {
        outcome = validation.values as unknown as TResult;
      }

      if (activeController.signal.aborted) {
        return { ok: false, aborted: true };
      }

      batch(() => {
        submitResult.set(outcome);
        submitError.set(null);
      });
      if (draftConfig && draftConfig.clearOnSubmit !== false) {
        clearDraft();
      }
      options.onSuccess?.(outcome, validation.values);
      return { ok: true, result: outcome };
    } catch (err) {
      if (activeController.signal.aborted) {
        return { ok: false, aborted: true };
      }
      const errObj = err as {
        message?: string;
        fieldErrors?: Record<string, string>;
      };
      const message =
        err instanceof Error
          ? err.message
          : typeof errObj?.message === 'string'
            ? errObj.message
            : 'Submission failed';
      batch(() => {
        submitError.set(message);
        formError.set(message);
        if (errObj?.fieldErrors && typeof errObj.fieldErrors === 'object') {
          const next = { ...fieldErrors.peek() };
          for (const [k, msg] of Object.entries(errObj.fieldErrors)) {
            if (msg) next[canon(k)] = msg;
          }
          fieldErrors.set(next);
        }
      });
      if (options.focusOnError !== false) {
        const firstField = getFirstErrorField();
        if (firstField) focus(firstField);
      }
      options.onError?.(err, lastValidatedValues);
      return {
        ok: false,
        formError: message,
        fieldErrors: fieldErrors.peek(),
      };
    } finally {
      if (submitAbortController === activeController) {
        submitAbortController = null;
        isSubmitting.set(false);
      }
    }
  }

  function bindFormElement(formEl: FormDomElementLike): () => void {
    formEl.setAttribute?.('data-vwf-form', id);
    formEl.setAttribute?.('novalidate', 'novalidate');
    const cleanups: Array<() => void> = [];

    const controls: Iterable<FormControlElementLike> =
      typeof formEl.querySelectorAll === 'function'
        ? formEl.querySelectorAll('[name]')
        : formEl.elements ?? [];
    for (const ctrl of controls) {
      const ctrlName = ctrl?.name?.trim();
      if (ctrlName) {
        cleanups.push(bindControlElement(canon(ctrlName), ctrl));
      }
    }

    const onSubmit = (ev: unknown) => {
      void handleSubmit(ev as { preventDefault?: () => void });
    };
    const onReset = (ev: unknown) => {
      (ev as { preventDefault?: () => void })?.preventDefault?.();
      reset();
    };
    formEl.addEventListener?.('submit', onSubmit);
    formEl.addEventListener?.('reset', onReset);

    return () => {
      formEl.removeEventListener?.('submit', onSubmit);
      formEl.removeEventListener?.('reset', onReset);
      for (const fn of cleanups) fn();
    };
  }

  function reset(nextInitialValues?: TValues): void {
    clearAllAsync();
    if (submitAbortController) {
      submitAbortController.abort();
      submitAbortController = null;
    }
    syncOwnedErrors.clear();
    if (nextInitialValues !== undefined) {
      initialBaseline = cloneValue(nextInitialValues);
    }
    batch(() => {
      for (const arrayPath of arrayKeyMap.keys()) {
        const raw = getFormPathValue(initialBaseline, arrayPath);
        const len = Array.isArray(raw) ? raw.length : 0;
        arrayKeyMap.set(
          arrayPath,
          Array.from({ length: len }, () => `${sanitizeDomId(arrayPath)}_item_${++arrayKeySeq}`)
        );
      }
      values.set(cloneValue(initialBaseline));
      fieldErrors.set({});
      formError.set(null);
      touchedFields.set({});
      validatingFields.set({});
      fileMetadata.set({});
      isSubmitting.set(false);
      submitError.set(null);
      submitResult.set(null);
    });
  }

  function snapshot(): FormSnapshot<TValues, TResult> {
    return {
      id,
      values: cloneValue(values.get()),
      fieldErrors: { ...fieldErrors.get() },
      formError: formError.get(),
      touched: { ...touchedFields.get() },
      dirty: { ...dirtyFields.get() },
      validating: { ...validatingFields.get() },
      files: cloneValue(fileMetadata.get()),
      isDirty: isDirty.get(),
      isValid: isValid.get(),
      isValidating: isValidating.get(),
      isSubmitting: isSubmitting.get(),
      isSubmitted: isSubmitted.get(),
      submitCount: submitCount.get(),
      submitError: submitError.get(),
      submitResult: submitResult.get(),
    };
  }

  function subscribe(listener: (snap: FormSnapshot<TValues, TResult>) => void): () => void {
    const watcher = computed(() => snapshot(), { name: `${id}.watcher` });
    const unsub = watcher.subscribe((snap) => listener(snap));
    const stopSub = () => {
      unsub();
      watcher.dispose();
    };
    watchCleanups.add(stopSub);
    return () => {
      stopSub();
      watchCleanups.delete(stopSub);
    };
  }

  function destroy(): void {
    clearAllAsync();
    if (submitAbortController) {
      submitAbortController.abort();
      submitAbortController = null;
    }
    if (draftTimer !== null) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    if (draftWatcherStop) {
      draftWatcherStop();
      draftWatcherStop = null;
    }
    for (const unsub of Array.from(watchCleanups)) {
      unsub();
    }
    watchCleanups.clear();
    boundElements.clear();
  }

  return {
    id,
    formProps: {
      id,
      method: options.method ?? 'POST',
      ...(options.action ? { action: options.action } : {}),
      noValidate: true,
      'data-vwf-form': id,
    },
    values,
    fieldErrors,
    formError,
    touchedFields,
    dirtyFields,
    validatingFields,
    fileMetadata,
    isDirty,
    isValid,
    isValidating,
    isSubmitting,
    isSubmitted,
    submitCount,
    submitError,
    submitResult,
    register,
    unregister,
    fieldArray,
    getFieldState,
    getValue: <TField = unknown>(name: string) => getFormPathValue(values.get(), canon(name)) as TField,
    getError,
    isFieldDirty,
    isFieldTouched,
    setValue,
    setValues,
    setInitialValues,
    setTouched,
    setError,
    clearErrors,
    setFormError,
    setFiles,
    validateField,
    validateFields,
    validateAll,
    watch,
    handleSubmit,
    reset,
    resetField,
    bindFormElement,
    getFirstErrorField,
    focus,
    saveDraft,
    restoreDraft,
    clearDraft,
    snapshot,
    toFormData,
    fromFormData,
    subscribe,
    destroy,
  };
}
