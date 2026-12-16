import { adaptSchema, type StandardSchemaV1, type ZodLikeSchema } from './adapters.ts';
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
  onSubmit?: (
    values: NoInfer<TValues>,
    context: {
      files: Record<string, FormFileMeta[]>;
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
  readonly submitCount: Signal<number>;
  readonly submitError: Signal<string | null>;
  readonly submitResult: Signal<TResult | null>;
  register<TField = unknown>(
    name: string,
    options?: FormRegisterOptions<TValues, TField>
  ): RegisteredFormField<TField>;
  fieldArray<TItem = unknown>(name: string): FormFieldArray<TItem>;
  getFieldState<TField = unknown>(name: string): FormFieldState<TField>;
  getValue<TField = unknown>(name: string): TField;
  setValue(name: string, value: unknown, opts?: { validate?: boolean; touch?: boolean }): void;
  setValues(patch: Partial<TValues>, opts?: { validate?: boolean; touch?: boolean }): void;
  setTouched(name: string, touched?: boolean, opts?: { validate?: boolean }): void;
  setError(name: string, message: string | null | undefined): void;
  setFormError(message: string | null): void;
  setFiles(
    name: string,
    files: readonly FormFileInputLike[] | FileList | null,
    rules?: FormFileValidationRule
  ): FormFileMeta[];
  validateField(name: string, opts?: { includeAsync?: boolean }): Promise<string | undefined>;
  validateAll(opts?: { includeAsync?: boolean }): Promise<FormValidateResult<TValues>>;
  handleSubmit(
    eventOrHandler?:
      | { preventDefault?: () => void }
      | ((values: TValues) => Promise<TResult> | TResult),
    overrideHandler?: (values: TValues) => Promise<TResult> | TResult
  ): Promise<FormSubmissionResult<TResult>>;
  reset(nextInitialValues?: TValues): void;
  snapshot(): FormSnapshot<TValues, TResult>;
  toFormData(): FormData;
  subscribe(listener: (snap: FormSnapshot<TValues, TResult>) => void): () => void;
  destroy(): void;
}

const UNSAFE_PATH_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
let formCounter = 0;

function sanitizeDomId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function cloneValue<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch {
      // Fallback for non-cloneable custom objects/File references
    }
  }
  if (Array.isArray(val)) {
    return val.map((item) => cloneValue(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (!UNSAFE_PATH_KEYS.has(k)) {
      out[k] = cloneValue(v);
    }
  }
  return out as T;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a as Record<string, unknown>);
  const keysB = Object.keys(b as Record<string, unknown>);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (
      !Object.prototype.hasOwnProperty.call(b, k) ||
      !deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
    ) {
      return false;
    }
  }
  return true;
}

export function parseFormPath(path: string): Array<string | number> {
  const segments: Array<string | number> = [];
  const normalized = path.replace(/\[(\d+)\]/g, '.$1');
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

export function getFormPathValue(root: unknown, path: string): unknown {
  const normalized = path.replace(/\[(\d+)\]/g, '.$1');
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
      if (!Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
      cur = (cur as Record<string, unknown>)[seg];
    }
  }
  return cur;
}

export function setFormPathValue<T>(root: T, path: string, nextValue: unknown): T {
  const normalized = path.replace(/\[(\d+)\]/g, '.$1');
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
  return rawPath.replace(/^\./, '');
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

function extractInputValue(valueOrEvent: unknown): unknown {
  if (
    typeof valueOrEvent === 'object' &&
    valueOrEvent !== null &&
    'target' in valueOrEvent &&
    typeof (valueOrEvent as { target?: unknown }).target === 'object' &&
    (valueOrEvent as { target?: unknown }).target !== null
  ) {
    const target = (valueOrEvent as {
      target: { type?: string; checked?: boolean; value?: unknown; files?: unknown };
    }).target;
    if (target.type === 'checkbox') return Boolean(target.checked);
    if (target.type === 'file') return target.files ?? null;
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
  return rawList.map((file) => ({
    name: String(file.name ?? 'unnamed'),
    size: Math.max(0, Number(file.size ?? 0)),
    type: String(file.type ?? 'application/octet-stream'),
    lastModified: Number(file.lastModified ?? 0),
  }));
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
    totalBytes += file.size;
    if (rules.maxBytesPerFile !== undefined && file.size > rules.maxBytesPerFile) {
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

function collectLeafPaths(obj: unknown, prefix = '', out: string[] = []): string[] {
  if (obj === null || typeof obj !== 'object' || obj instanceof Date) {
    if (prefix) out.push(prefix);
    return out;
  }
  if (Array.isArray(obj)) {
    if (obj.length === 0 && prefix) {
      out.push(prefix);
      return out;
    }
    for (let i = 0; i < obj.length; i++) {
      collectLeafPaths(obj[i], `${prefix}[${i}]`, out);
    }
    return out;
  }
  const entries = Object.entries(obj as Record<string, unknown>);
  if (entries.length === 0 && prefix) {
    out.push(prefix);
    return out;
  }
  for (const [k, val] of entries) {
    if (UNSAFE_PATH_KEYS.has(k)) continue;
    const nextPath = prefix ? `${prefix}.${k}` : k;
    collectLeafPaths(val, nextPath, out);
  }
  return out;
}

function buildDiffMap(
  current: unknown,
  baseline: unknown,
  prefix = '',
  out: Record<string, boolean> = {}
): Record<string, boolean> {
  if (prefix && !deepEqual(current, baseline)) {
    out[prefix] = true;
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
        out
      );
    }
  } else if (Array.isArray(current) || Array.isArray(baseline)) {
    const arrCur = Array.isArray(current) ? current : [];
    const arrBase = Array.isArray(baseline) ? baseline : [];
    const maxLen = Math.max(arrCur.length, arrBase.length);
    for (let i = 0; i < maxLen; i++) {
      buildDiffMap(arrCur[i], arrBase[i], `${prefix}[${i}]`, out);
    }
  }
  return out;
}

function isValdevraSyncSchema<T>(s: unknown): s is Schema<T> {
  return (
    typeof s === 'object' &&
    s !== null &&
    '_type' in s &&
    typeof (s as Schema<T>).safeParse === 'function'
  );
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

  const registeredOptions = new Map<string, FormRegisterOptions<TValues, any>>();
  const arrayKeyMap = new Map<string, string[]>();
  const arrayHandles = new Map<string, FormFieldArray<any>>();
  let arrayKeySeq = 0;

  const asyncAbortControllers = new Map<string, AbortController>();
  const asyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const asyncSeq = new Map<string, number>();

  const defaultValidateMode = options.validateOn ?? 'input';
  const adaptedSchema = options.schema ? adaptSchema(options.schema) : null;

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

  function setSingleFieldError(name: string, msg: string | undefined | null): void {
    const prev = fieldErrors.peek();
    if (!msg) {
      if (!(name in prev)) return;
      const next = { ...prev };
      delete next[name];
      fieldErrors.set(next);
    } else {
      if (prev[name] === msg) return;
      fieldErrors.set({ ...prev, [name]: msg });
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
          if (v) targetErrors[k] = v;
        }
      }
      return structured.formError ?? null;
    }
    for (const [k, v] of Object.entries(raw as Record<string, string | undefined>)) {
      if (v) targetErrors[k] = v;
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
            } else if (!(p in nextErrors)) {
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
        if (!(fieldPath in nextErrors)) {
          nextErrors[fieldPath] = `${fieldPath} is required`;
        }
      }
      if (regOpts.validate) {
        const msg = regOpts.validate(val, currentValues);
        if (msg && !(fieldPath in nextErrors)) {
          nextErrors[fieldPath] = msg;
        }
      }
      const fileRule = regOpts.fileRules ?? options.fileRules?.[fieldPath];
      if (fileRule) {
        const files = fileMetadata.peek()[fieldPath] ?? [];
        const fileErr = validateFormFiles(files, fileRule);
        if (fileErr && !(fieldPath in nextErrors)) {
          nextErrors[fieldPath] = fileErr;
        }
      }
    }

    if (options.fileRules) {
      for (const [fieldPath, rule] of Object.entries(options.fileRules)) {
        if (registeredOptions.has(fieldPath)) continue;
        const files = fileMetadata.peek()[fieldPath] ?? [];
        const fileErr = validateFormFiles(files, rule);
        if (fileErr && !(fieldPath in nextErrors)) {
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
        } else if (!(p in schemaFieldErrors)) {
          schemaFieldErrors[p] = issue.message;
        }
      }
    }
    return { schemaFieldErrors, schemaFormError };
  }

  function getAsyncValidator(name: string): FormAsyncValidator<TValues, unknown> | undefined {
    return registeredOptions.get(name)?.asyncValidator ?? options.asyncValidators?.[name];
  }

  async function runAsyncFieldValidator(name: string): Promise<string | undefined> {
    const asyncRule = getAsyncValidator(name);
    if (!asyncRule) return fieldErrors.peek()[name];

    clearAsyncFieldTimerAndAbort(name);
    const seq = (asyncSeq.get(name) ?? 0) + 1;
    asyncSeq.set(name, seq);

    const controller = new AbortController();
    asyncAbortControllers.set(name, controller);
    validatingFields.set({ ...validatingFields.peek(), [name]: true });

    try {
      const val = getFormPathValue(values.peek(), name);
      const errMsg = await asyncRule.validate(val, values.peek(), controller.signal);
      if (controller.signal.aborted || asyncSeq.get(name) !== seq) {
        return fieldErrors.peek()[name];
      }
      setSingleFieldError(name, errMsg ?? undefined);
      return errMsg ?? undefined;
    } catch (err) {
      if (controller.signal.aborted || asyncSeq.get(name) !== seq) {
        return fieldErrors.peek()[name];
      }
      const message = err instanceof Error ? err.message : 'Async validation failed';
      setSingleFieldError(name, message);
      return message;
    } finally {
      if (asyncSeq.get(name) === seq) {
        asyncAbortControllers.delete(name);
        const curVal = { ...validatingFields.peek() };
        delete curVal[name];
        validatingFields.set(curVal);
      }
    }
  }

  function scheduleAsyncValidation(name: string): void {
    const asyncRule = getAsyncValidator(name);
    if (!asyncRule) return;
    const debounceMs = asyncRule.debounceMs ?? 0;
    clearAsyncFieldTimerAndAbort(name);
    if (debounceMs <= 0) {
      void runAsyncFieldValidator(name);
      return;
    }
    const seq = (asyncSeq.get(name) ?? 0) + 1;
    asyncSeq.set(name, seq);
    const timer = setTimeout(() => {
      asyncTimers.delete(name);
      if (asyncSeq.get(name) === seq) {
        void runAsyncFieldValidator(name);
      }
    }, debounceMs);
    asyncTimers.set(name, timer);
  }

  async function validateField(
    name: string,
    opts: { includeAsync?: boolean } = {}
  ): Promise<string | undefined> {
    const current = values.peek();
    const sync = collectSyncFieldAndSchemaErrors(current);

    let asyncSchemaErr: string | undefined;
    let asyncTop: string | null = sync.topError;
    if (sync.needsAsyncSchemaFallback) {
      const extra = await resolveSchemaErrorsAsync(current);
      for (const [k, v] of Object.entries(extra.schemaFieldErrors)) {
        if (!(k in sync.errors)) sync.errors[k] = v;
      }
      if (extra.schemaFormError && !asyncTop) asyncTop = extra.schemaFormError;
      asyncSchemaErr = extra.schemaFieldErrors[name];
    }

    const syncErr = sync.errors[name] ?? asyncSchemaErr;
    batch(() => {
      // Update any cross-field error clearing for fields that are now clean
      const nextErrors = { ...fieldErrors.peek() };
      for (const existingKey of Object.keys(nextErrors)) {
        if (!(existingKey in sync.errors) && !getAsyncValidator(existingKey)) {
          delete nextErrors[existingKey];
        }
      }
      for (const [k, v] of Object.entries(sync.errors)) {
        nextErrors[k] = v;
      }
      if (!syncErr && !getAsyncValidator(name)) {
        delete nextErrors[name];
      }
      fieldErrors.set(nextErrors);
      formError.set(asyncTop);
    });

    if (syncErr) return syncErr;
    if (opts.includeAsync !== false && getAsyncValidator(name)) {
      return runAsyncFieldValidator(name);
    }
    return undefined;
  }

  async function validateAll(
    opts: { includeAsync?: boolean } = {}
  ): Promise<FormValidateResult<TValues>> {
    const current = values.peek();
    const sync = collectSyncFieldAndSchemaErrors(current);
    let topError = sync.topError;

    if (sync.needsAsyncSchemaFallback) {
      const extra = await resolveSchemaErrorsAsync(current);
      for (const [k, v] of Object.entries(extra.schemaFieldErrors)) {
        if (!(k in sync.errors)) sync.errors[k] = v;
      }
      if (extra.schemaFormError && !topError) {
        topError = extra.schemaFormError;
      }
    }

    batch(() => {
      fieldErrors.set(sync.errors);
      formError.set(topError);
    });

    if (opts.includeAsync !== false) {
      const asyncNames = new Set<string>();
      for (const [k, v] of registeredOptions.entries()) {
        if (v.asyncValidator) asyncNames.add(k);
      }
      if (options.asyncValidators) {
        for (const k of Object.keys(options.asyncValidators)) {
          asyncNames.add(k);
        }
      }
      const candidates = Array.from(asyncNames).filter((name) => !(name in sync.errors));
      if (candidates.length > 0) {
        await Promise.all(candidates.map((name) => runAsyncFieldValidator(name)));
      }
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
    const regOpts = registeredOptions.get(name);
    const transformed = regOpts?.transform ? regOpts.transform(nextVal) : nextVal;
    const mode = regOpts?.validateOn ?? defaultValidateMode;

    batch(() => {
      values.set(setFormPathValue(values.peek(), name, transformed));
      if (opts.touch) {
        touchedFields.set({ ...touchedFields.peek(), [name]: true });
      }
      submitError.set(null);
    });

    const shouldValidate = opts.validate ?? mode === 'input';
    if (shouldValidate) {
      const sync = collectSyncFieldAndSchemaErrors(values.peek());
      if (sync.errors[name]) {
        setSingleFieldError(name, sync.errors[name]);
      } else {
        setSingleFieldError(name, undefined);
        if (getAsyncValidator(name)) {
          scheduleAsyncValidation(name);
        }
      }
      // Keep cross-field sync state accurate when updating any value
      if (options.validate && !sync.needsAsyncSchemaFallback) {
        formError.set(sync.topError);
        const merged = { ...fieldErrors.peek() };
        for (const [k, msg] of Object.entries(sync.errors)) {
          merged[k] = msg;
        }
        fieldErrors.set(merged);
      }
    }
  }

  function setValues(
    patch: Partial<TValues>,
    opts: { validate?: boolean; touch?: boolean } = {}
  ): void {
    batch(() => {
      let next = values.peek();
      const nextTouched = opts.touch ? { ...touchedFields.peek() } : null;
      for (const [k, v] of Object.entries(patch)) {
        if (UNSAFE_PATH_KEYS.has(k)) continue;
        next = setFormPathValue(next, k, v);
        if (nextTouched) nextTouched[k] = true;
      }
      values.set(next);
      if (nextTouched) touchedFields.set(nextTouched);
    });
    if (opts.validate) {
      void validateAll({ includeAsync: false });
    }
  }

  function setTouched(
    name: string,
    touched = true,
    opts: { validate?: boolean } = {}
  ): void {
    touchedFields.set({ ...touchedFields.peek(), [name]: touched });
    const mode = registeredOptions.get(name)?.validateOn ?? defaultValidateMode;
    const shouldValidate = opts.validate ?? (touched && (mode === 'blur' || mode === 'input'));
    if (shouldValidate) {
      void validateField(name, { includeAsync: mode === 'blur' });
    }
  }

  function setError(name: string, message: string | null | undefined): void {
    setSingleFieldError(name, message ?? undefined);
  }

  function setFormError(message: string | null): void {
    formError.set(message);
  }

  function setFiles(
    name: string,
    filesInput: readonly FormFileInputLike[] | FileList | null,
    rules?: FormFileValidationRule
  ): FormFileMeta[] {
    const normalized = normalizeFormFiles(filesInput);
    const effectiveRules = rules ?? registeredOptions.get(name)?.fileRules ?? options.fileRules?.[name];
    const err = effectiveRules ? validateFormFiles(normalized, effectiveRules) : undefined;

    batch(() => {
      const nextFiles = { ...fileMetadata.peek() };
      if (normalized.length > 0) {
        nextFiles[name] = normalized;
      } else {
        delete nextFiles[name];
      }
      fileMetadata.set(nextFiles);
      values.set(setFormPathValue(values.peek(), name, normalized));
      touchedFields.set({ ...touchedFields.peek(), [name]: true });
      setSingleFieldError(name, err);
    });

    return normalized;
  }

  function getFieldState<TField = unknown>(name: string): FormFieldState<TField> {
    const domId = `${id}-${sanitizeDomId(name)}`;
    const errorId = `${domId}-error`;
    const err = fieldErrors.get()[name];
    const validating = Boolean(validatingFields.get()[name]);
    const req = registeredOptions.get(name)?.required;

    const a11y: FormA11yProps = {
      id: domId,
      name,
      'aria-invalid': err ? 'true' : 'false',
      ...(err ? { 'aria-describedby': errorId, 'aria-errormessage': errorId } : {}),
      ...(validating ? { 'aria-busy': 'true' } : {}),
      ...(req ? { 'aria-required': 'true' } : {}),
    };

    return {
      name,
      id: domId,
      errorId,
      value: getFormPathValue(values.get(), name) as TField,
      initialValue: getFormPathValue(initialBaseline, name) as TField,
      error: err,
      touched: Boolean(touchedFields.get()[name]),
      dirty: Boolean(dirtyFields.get()[name]),
      validating,
      a11y,
    };
  }

  function register<TField = unknown>(
    name: string,
    fieldOpts: FormRegisterOptions<TValues, TField> = {}
  ): RegisteredFormField<TField> {
    registeredOptions.set(name, fieldOpts);
    const domId = `${id}-${sanitizeDomId(name)}`;
    const errorId = `${domId}-error`;

    const buildA11y = (): FormA11yProps => {
      const err = fieldErrors.get()[name];
      const validating = Boolean(validatingFields.get()[name]);
      return {
        id: domId,
        name,
        'aria-invalid': err ? 'true' : 'false',
        ...(err ? { 'aria-describedby': errorId, 'aria-errormessage': errorId } : {}),
        ...(validating ? { 'aria-busy': 'true' } : {}),
        ...(fieldOpts.required ? { 'aria-required': 'true' } : {}),
      };
    };

    return {
      name,
      id: domId,
      errorId,
      getValue: () => getFormPathValue(values.get(), name) as TField,
      setValue: (next, opts) => setValue(name, next, opts),
      getError: () => fieldErrors.get()[name],
      isTouched: () => Boolean(touchedFields.get()[name]),
      isDirty: () => Boolean(dirtyFields.get()[name]),
      isValidating: () => Boolean(validatingFields.get()[name]),
      getA11yProps: buildA11y,
      onInput: (evOrVal) => setValue(name, extractInputValue(evOrVal), { touch: true }),
      onChange: (evOrVal) => setValue(name, extractInputValue(evOrVal), { touch: true }),
      onBlur: () => setTouched(name, true),
      onFileChange: (filesOrEv) => {
        const extracted = extractInputValue(filesOrEv);
        setFiles(name, extracted as readonly FormFileInputLike[] | FileList | null, fieldOpts.fileRules);
      },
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

    fieldErrors.set(remapRecord(fieldErrors.peek()));
    touchedFields.set(remapRecord(touchedFields.peek()));
  }

  function fieldArray<TItem = unknown>(name: string): FormFieldArray<TItem> {
    const existing = arrayHandles.get(name);
    if (existing) return existing as FormFieldArray<TItem>;

    const fieldsComputed = computed<Array<FieldArrayEntry<TItem>>>(
      () => {
        const raw = getFormPathValue(values.get(), name);
        const list = Array.isArray(raw) ? (raw as TItem[]) : [];
        const keys = ensureArrayKeys(name, list.length);
        return list.map((item, idx) => ({
          key: keys[idx],
          index: idx,
          path: `${name}[${idx}]`,
          value: item,
        }));
      },
      { name: `${id}.fieldArray(${name})` }
    );

    const getArray = (): TItem[] => {
      const cur = getFormPathValue(values.peek(), name);
      return Array.isArray(cur) ? [...(cur as TItem[])] : [];
    };

    const handle: FormFieldArray<TItem> = {
      name,
      fields: fieldsComputed,
      append(item: TItem) {
        const list = getArray();
        const keys = [...ensureArrayKeys(name, list.length), `${sanitizeDomId(name)}_item_${++arrayKeySeq}`];
        list.push(cloneValue(item));
        batch(() => {
          arrayKeyMap.set(name, keys);
          values.set(setFormPathValue(values.peek(), name, list));
        });
      },
      prepend(item: TItem) {
        const list = getArray();
        const keys = [`${sanitizeDomId(name)}_item_${++arrayKeySeq}`, ...ensureArrayKeys(name, list.length)];
        list.unshift(cloneValue(item));
        batch(() => {
          arrayKeyMap.set(name, keys);
          remapArrayPathState(name, (i) => i + 1);
          values.set(setFormPathValue(values.peek(), name, list));
        });
      },
      insert(index: number, item: TItem) {
        const list = getArray();
        const clamped = Math.max(0, Math.min(index, list.length));
        const keys = [...ensureArrayKeys(name, list.length)];
        keys.splice(clamped, 0, `${sanitizeDomId(name)}_item_${++arrayKeySeq}`);
        list.splice(clamped, 0, cloneValue(item));
        batch(() => {
          arrayKeyMap.set(name, keys);
          remapArrayPathState(name, (i) => (i >= clamped ? i + 1 : i));
          values.set(setFormPathValue(values.peek(), name, list));
        });
      },
      remove(index: number) {
        const list = getArray();
        if (index < 0 || index >= list.length) return;
        const keys = [...ensureArrayKeys(name, list.length)];
        keys.splice(index, 1);
        list.splice(index, 1);
        batch(() => {
          arrayKeyMap.set(name, keys);
          remapArrayPathState(name, (i) => (i === index ? null : i > index ? i - 1 : i));
          values.set(setFormPathValue(values.peek(), name, list));
        });
      },
      move(fromIndex: number, toIndex: number) {
        const list = getArray();
        if (
          fromIndex < 0 ||
          fromIndex >= list.length ||
          toIndex < 0 ||
          toIndex >= list.length ||
          fromIndex === toIndex
        ) {
          return;
        }
        const keys = [...ensureArrayKeys(name, list.length)];
        const [movedItem] = list.splice(fromIndex, 1);
        const [movedKey] = keys.splice(fromIndex, 1);
        list.splice(toIndex, 0, movedItem);
        keys.splice(toIndex, 0, movedKey);
        batch(() => {
          arrayKeyMap.set(name, keys);
          remapArrayPathState(name, (i) => {
            if (i === fromIndex) return toIndex;
            if (fromIndex < toIndex && i > fromIndex && i <= toIndex) return i - 1;
            if (fromIndex > toIndex && i >= toIndex && i < fromIndex) return i + 1;
            return i;
          });
          values.set(setFormPathValue(values.peek(), name, list));
        });
      },
      swap(indexA: number, indexB: number) {
        const list = getArray();
        if (
          indexA < 0 ||
          indexA >= list.length ||
          indexB < 0 ||
          indexB >= list.length ||
          indexA === indexB
        ) {
          return;
        }
        const keys = [...ensureArrayKeys(name, list.length)];
        [list[indexA], list[indexB]] = [list[indexB], list[indexA]];
        [keys[indexA], keys[indexB]] = [keys[indexB], keys[indexA]];
        batch(() => {
          arrayKeyMap.set(name, keys);
          remapArrayPathState(name, (i) => (i === indexA ? indexB : i === indexB ? indexA : i));
          values.set(setFormPathValue(values.peek(), name, list));
        });
      },
      replace(items: readonly TItem[]) {
        const nextList = items.map((item) => cloneValue(item));
        const nextKeys = nextList.map(() => `${sanitizeDomId(name)}_item_${++arrayKeySeq}`);
        batch(() => {
          arrayKeyMap.set(name, nextKeys);
          remapArrayPathState(name, () => null);
          values.set(setFormPathValue(values.peek(), name, nextList));
        });
      },
    };

    arrayHandles.set(name, handle);
    return handle;
  }

  function toFormData(): FormData {
    const fd = new FormData();
    const cur = values.peek();
    const uploaded = fileMetadata.peek();

    const appendEntries = (obj: unknown, prefix = '') => {
      if (obj === undefined || obj === null) return;
      if (obj instanceof Date) {
        if (prefix) fd.append(prefix, obj.toISOString());
        return;
      }
      if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length; i++) {
          appendEntries(obj[i], `${prefix}[${i}]`);
        }
        return;
      }
      if (typeof obj === 'object') {
        for (const [k, val] of Object.entries(obj as Record<string, unknown>)) {
          if (UNSAFE_PATH_KEYS.has(k)) continue;
          const nextKey = prefix ? `${prefix}.${k}` : k;
          if (nextKey in uploaded) continue;
          appendEntries(val, nextKey);
        }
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

    batch(() => {
      const nextTouched = { ...touchedFields.peek() };
      for (const path of collectLeafPaths(values.peek())) {
        nextTouched[path] = true;
      }
      for (const regName of registeredOptions.keys()) {
        nextTouched[regName] = true;
      }
      touchedFields.set(nextTouched);
      submitCount.set(submitCount.peek() + 1);
      submitError.set(null);
    });

    const validation = await validateAll({ includeAsync: true });
    if (!validation.valid) {
      const firstErr =
        validation.formError ??
        Object.values(validation.fieldErrors)[0] ??
        'Please correct highlighted form errors';
      submitError.set(firstErr);
      return {
        ok: false,
        formError: validation.formError,
        fieldErrors: validation.fieldErrors,
      };
    }

    isSubmitting.set(true);
    try {
      let outcome: TResult;
      if (customSubmit) {
        outcome = await customSubmit(validation.values);
      } else if (options.onSubmit) {
        outcome = await options.onSubmit(validation.values, {
          files: cloneValue(fileMetadata.peek()),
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

      batch(() => {
        submitResult.set(outcome);
        submitError.set(null);
      });
      options.onSuccess?.(outcome, validation.values);
      return { ok: true, result: outcome };
    } catch (err) {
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
          fieldErrors.set({ ...fieldErrors.peek(), ...errObj.fieldErrors });
        }
      });
      options.onError?.(err, validation.values);
      return {
        ok: false,
        formError: message,
        fieldErrors: fieldErrors.peek(),
      };
    } finally {
      isSubmitting.set(false);
    }
  }

  function reset(nextInitialValues?: TValues): void {
    for (const k of Array.from(asyncTimers.keys())) {
      clearAsyncFieldTimerAndAbort(k);
    }
    for (const k of Array.from(asyncAbortControllers.keys())) {
      clearAsyncFieldTimerAndAbort(k);
    }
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
      submitCount: submitCount.get(),
      submitError: submitError.get(),
      submitResult: submitResult.get(),
    };
  }

  function subscribe(listener: (snap: FormSnapshot<TValues, TResult>) => void): () => void {
    const watcher = computed(() => snapshot(), { name: `${id}.watcher` });
    return watcher.subscribe((snap) => listener(snap));
  }

  function destroy(): void {
    for (const k of Array.from(asyncTimers.keys())) {
      clearAsyncFieldTimerAndAbort(k);
    }
    for (const k of Array.from(asyncAbortControllers.keys())) {
      clearAsyncFieldTimerAndAbort(k);
    }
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
    submitCount,
    submitError,
    submitResult,
    register,
    fieldArray,
    getFieldState,
    getValue: <TField = unknown>(name: string) => getFormPathValue(values.get(), name) as TField,
    setValue,
    setValues,
    setTouched,
    setError,
    setFormError,
    setFiles,
    validateField,
    validateAll,
    handleSubmit,
    reset,
    snapshot,
    toFormData,
    subscribe,
    destroy,
  };
}
