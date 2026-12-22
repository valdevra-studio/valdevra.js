const hasOwn = (obj: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);
const isObjRecord = (val: unknown): val is Record<string, unknown> =>
  typeof val === 'object' && val !== null && !Array.isArray(val);
const isUnsafeObjKey = (key: string): boolean =>
  key === '__proto__' || key === 'constructor' || key === 'prototype';
const errResult = (path: string, message: string, code: string) => ({
  success: false as const,
  errors: [{ path: path || 'root', message, code }],
});

export interface ValidationIssue {
  path: string;
  message: string;
  code: string;
}

export type SafeParseResult<T> =
  | { success: true; data: T }
  | { success: false; errors: ValidationIssue[] };

export class ValdevraValidationError extends Error {
  public readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    const summary = issues.map((i) => `${i.path || 'root'}: ${i.message}`).join('; ');
    super(`Validation failed (${summary})`);
    this.name = 'ValdevraValidationError';
    this.issues = issues;
  }
}

export interface JsonSchemaNode {
  type?: string;
  format?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  multipleOf?: number;
  minItems?: number;
  maxItems?: number;
  enum?: readonly unknown[];
  const?: unknown;
  default?: unknown;
  nullable?: boolean;
  items?: JsonSchemaNode;
  prefixItems?: JsonSchemaNode[];
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  additionalProperties?: boolean | JsonSchemaNode;
  oneOf?: JsonSchemaNode[];
  allOf?: JsonSchemaNode[];
  discriminator?: { propertyName: string };
  optional?: boolean;
}

export interface SuperRefineIssueInput {
  path?: string;
  message: string;
  code?: string;
}

export interface SuperRefineContext {
  addIssue(issue: SuperRefineIssueInput): void;
}

export interface Schema<T> {
  readonly _type: string;
  readonly _isAsync?: boolean;
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: 'valdevra';
    readonly validate: (
      value: unknown
    ) =>
      | { readonly value: T; readonly issues?: undefined }
      | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: ReadonlyArray<string> }> }
      | Promise<
          | { readonly value: T; readonly issues?: undefined }
          | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: ReadonlyArray<string> }> }
        >;
    readonly types?: { readonly input: unknown; readonly output: T };
  };
  safeParse(input: unknown, path?: string): SafeParseResult<T>;
  safeParseAsync(input: unknown, path?: string): Promise<SafeParseResult<T>>;
  parse(input: unknown): T;
  parseAsync(input: unknown): Promise<T>;
  optional(): Schema<T | undefined>;
  nullable(): Schema<T | null>;
  default(fallback: T | (() => T)): Schema<T>;
  transform<U>(fn: (val: T) => U): Schema<U>;
  refine(predicate: (val: T) => boolean, message?: string, code?: string): Schema<T>;
  refineAsync(predicate: (val: T) => Promise<boolean> | boolean, message?: string, code?: string): Schema<T>;
  superRefine(fn: (val: T, ctx: SuperRefineContext) => void): Schema<T>;
  toJsonSchema(): JsonSchemaNode;
}

function mapResultToStandard<T>(
  res: SafeParseResult<T>
):
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: ReadonlyArray<string> }> } {
  if (res.success) {
    return { value: res.data };
  }
  return {
    issues: res.errors.map((issue) => ({
      message: issue.message,
      path: issue.path && issue.path !== 'root' ? issue.path.split('.') : undefined,
    })),
  };
}

abstract class BaseSchema<T> implements Schema<T> {
  abstract readonly _type: string;
  readonly _isAsync: boolean = false;
  abstract _parse(input: unknown, path: string): SafeParseResult<T>;
  abstract toJsonSchema(): JsonSchemaNode;

  get ['~standard'](): Schema<T>['~standard'] {
    return {
      version: 1,
      vendor: 'valdevra',
      validate: (value: unknown) => {
        if (this._isAsync) {
          return this.safeParseAsync(value, '').then(mapResultToStandard);
        }
        return mapResultToStandard(this.safeParse(value, ''));
      },
    };
  }

  safeParse(input: unknown, path = ''): SafeParseResult<T> {
    return this._parse(input, path);
  }

  async safeParseAsync(input: unknown, path = ''): Promise<SafeParseResult<T>> {
    return this._parseAsync(input, path);
  }

  async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T>> {
    return this._parse(input, path);
  }

  parse(input: unknown): T {
    const res = this.safeParse(input, '');
    if (!res.success) {
      throw new ValdevraValidationError(res.errors);
    }
    return res.data;
  }

  async parseAsync(input: unknown): Promise<T> {
    const res = await this.safeParseAsync(input, '');
    if (!res.success) {
      throw new ValdevraValidationError(res.errors);
    }
    return res.data;
  }

  optional(): Schema<T | undefined> {
    return new OptionalSchema(this);
  }

  nullable(): Schema<T | null> {
    return new NullableSchema(this);
  }

  default(fallback: T | (() => T)): Schema<T> {
    return new DefaultSchema(this, fallback);
  }

  transform<U>(fn: (val: T) => U): Schema<U> {
    return new TransformSchema(this, fn);
  }

  refine(predicate: (val: T) => boolean, message?: string, code?: string): Schema<T> {
    return new RefineSchema(this, predicate, message, code);
  }

  refineAsync(
    predicate: (val: T) => Promise<boolean> | boolean,
    message?: string,
    code?: string
  ): Schema<T> {
    return new RefineAsyncSchema(this, predicate, message, code);
  }

  superRefine(fn: (val: T, ctx: SuperRefineContext) => void): Schema<T> {
    return new SuperRefineSchema(this, fn);
  }
}

class OptionalSchema<T> extends BaseSchema<T | undefined> {
  readonly _type = 'optional';
  override readonly _isAsync: boolean;
  private inner: Schema<T>;
  constructor(inner: Schema<T>) {
    super();
    this.inner = inner;
    this._isAsync = Boolean(inner._isAsync);
  }
  toJsonSchema(): JsonSchemaNode {
    return { ...this.inner.toJsonSchema(), optional: true };
  }
  _parse(input: unknown, path: string): SafeParseResult<T | undefined> {
    if (input === undefined) return { success: true, data: undefined };
    return this.inner.safeParse(input, path);
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T | undefined>> {
    if (input === undefined) return { success: true, data: undefined };
    return this.inner.safeParseAsync(input, path);
  }
}

class NullableSchema<T> extends BaseSchema<T | null> {
  readonly _type = 'nullable';
  override readonly _isAsync: boolean;
  private inner: Schema<T>;
  constructor(inner: Schema<T>) {
    super();
    this.inner = inner;
    this._isAsync = Boolean(inner._isAsync);
  }
  toJsonSchema(): JsonSchemaNode {
    return { ...this.inner.toJsonSchema(), nullable: true };
  }
  _parse(input: unknown, path: string): SafeParseResult<T | null> {
    if (input === null) return { success: true, data: null };
    return this.inner.safeParse(input, path);
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T | null>> {
    if (input === null) return { success: true, data: null };
    return this.inner.safeParseAsync(input, path);
  }
}

class DefaultSchema<T> extends BaseSchema<T> {
  readonly _type = 'default';
  override readonly _isAsync: boolean;
  private inner: Schema<T>;
  private fallback: T | (() => T);
  constructor(inner: Schema<T>, fallback: T | (() => T)) {
    super();
    this.inner = inner;
    this.fallback = fallback;
    this._isAsync = Boolean(inner._isAsync);
  }
  toJsonSchema(): JsonSchemaNode {
    const def = typeof this.fallback === 'function' ? undefined : this.fallback;
    return { ...this.inner.toJsonSchema(), optional: true, ...(def !== undefined ? { default: def } : {}) };
  }
  _parse(input: unknown, path: string): SafeParseResult<T> {
    if (input === undefined) {
      const value = typeof this.fallback === 'function' ? (this.fallback as () => T)() : this.fallback;
      return { success: true, data: value };
    }
    return this.inner.safeParse(input, path);
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T>> {
    if (input === undefined) {
      const value = typeof this.fallback === 'function' ? (this.fallback as () => T)() : this.fallback;
      return { success: true, data: value };
    }
    return this.inner.safeParseAsync(input, path);
  }
}

class TransformSchema<T, U> extends BaseSchema<U> {
  readonly _type = 'transform';
  override readonly _isAsync: boolean;
  private inner: Schema<T>;
  private fn: (val: T) => U;
  constructor(inner: Schema<T>, fn: (val: T) => U) {
    super();
    this.inner = inner;
    this.fn = fn;
    this._isAsync = Boolean(inner._isAsync);
  }
  toJsonSchema(): JsonSchemaNode {
    return this.inner.toJsonSchema();
  }
  _parse(input: unknown, path: string): SafeParseResult<U> {
    const res = this.inner.safeParse(input, path);
    if (!res.success) return res;
    try {
      return { success: true, data: this.fn(res.data) };
    } catch (err) {
      return {
        success: false,
        errors: [
          {
            path: path || 'root',
            message: err instanceof Error ? err.message : 'Transform failed',
            code: 'transform_error',
          },
        ],
      };
    }
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<U>> {
    const res = await this.inner.safeParseAsync(input, path);
    if (!res.success) return res;
    try {
      return { success: true, data: this.fn(res.data) };
    } catch (err) {
      return {
        success: false,
        errors: [
          {
            path: path || 'root',
            message: err instanceof Error ? err.message : 'Transform failed',
            code: 'transform_error',
          },
        ],
      };
    }
  }
}

class RefineSchema<T> extends BaseSchema<T> {
  readonly _type = 'refine';
  override readonly _isAsync: boolean;
  private inner: Schema<T>;
  private predicate: (val: T) => boolean;
  private message: string;
  private code: string;
  constructor(inner: Schema<T>, predicate: (val: T) => boolean, message = 'Custom validation failed', code = 'custom') {
    super();
    this.inner = inner;
    this.predicate = predicate;
    this.message = message;
    this.code = code;
    this._isAsync = Boolean(inner._isAsync);
  }
  toJsonSchema(): JsonSchemaNode {
    return this.inner.toJsonSchema();
  }
  _parse(input: unknown, path: string): SafeParseResult<T> {
    const res = this.inner.safeParse(input, path);
    if (!res.success) return res;
    if (!this.predicate(res.data)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: this.message, code: this.code }],
      };
    }
    return res;
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T>> {
    const res = await this.inner.safeParseAsync(input, path);
    if (!res.success) return res;
    if (!this.predicate(res.data)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: this.message, code: this.code }],
      };
    }
    return res;
  }
}

class RefineAsyncSchema<T> extends BaseSchema<T> {
  readonly _type = 'refineAsync';
  override readonly _isAsync = true;
  private inner: Schema<T>;
  private predicate: (val: T) => Promise<boolean> | boolean;
  private message: string;
  private code: string;
  constructor(
    inner: Schema<T>,
    predicate: (val: T) => Promise<boolean> | boolean,
    message = 'Async validation failed',
    code = 'custom_async'
  ) {
    super();
    this.inner = inner;
    this.predicate = predicate;
    this.message = message;
    this.code = code;
  }
  toJsonSchema(): JsonSchemaNode {
    return this.inner.toJsonSchema();
  }
  _parse(_input: unknown, path: string): SafeParseResult<T> {
    return {
      success: false,
      errors: [
        {
          path: path || 'root',
          message: 'Schema contains async refinement and requires safeParseAsync()',
          code: 'async_refinement_requires_async',
        },
      ],
    };
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T>> {
    const res = await this.inner.safeParseAsync(input, path);
    if (!res.success) return res;
    const passed = await this.predicate(res.data);
    if (!passed) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: this.message, code: this.code }],
      };
    }
    return res;
  }
}

class SuperRefineSchema<T> extends BaseSchema<T> {
  readonly _type = 'superRefine';
  override readonly _isAsync: boolean;
  private inner: Schema<T>;
  private fn: (val: T, ctx: SuperRefineContext) => void;
  constructor(inner: Schema<T>, fn: (val: T, ctx: SuperRefineContext) => void) {
    super();
    this.inner = inner;
    this.fn = fn;
    this._isAsync = Boolean(inner._isAsync);
  }
  toJsonSchema(): JsonSchemaNode {
    return this.inner.toJsonSchema();
  }
  private collectIssues(val: T, path: string): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    this.fn(val, {
      addIssue: (issue) => {
        const sub = issue.path ? issue.path.replace(/^\./, '') : '';
        const fullPath = sub ? (path ? `${path}.${sub}` : sub) : path || 'root';
        issues.push({
          path: fullPath,
          message: issue.message,
          code: issue.code ?? 'custom',
        });
      },
    });
    return issues;
  }
  _parse(input: unknown, path: string): SafeParseResult<T> {
    const res = this.inner.safeParse(input, path);
    if (!res.success) return res;
    const issues = this.collectIssues(res.data, path);
    if (issues.length > 0) return { success: false, errors: issues };
    return res;
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T>> {
    const res = await this.inner.safeParseAsync(input, path);
    if (!res.success) return res;
    const issues = this.collectIssues(res.data, path);
    if (issues.length > 0) return { success: false, errors: issues };
    return res;
  }
}

type StringCheck = (val: string) => ValidationIssue | null;

export class StringSchema extends BaseSchema<string> {
  readonly _type = 'string';
  private shouldTrim = false;
  private caseMode: 'none' | 'lower' | 'upper' = 'none';
  private checks: StringCheck[] = [];
  private meta: Partial<JsonSchemaNode> = {};

  private clone(): this {
    const Ctor = this.constructor as new () => this;
    const next = new Ctor();
    next.shouldTrim = this.shouldTrim;
    next.caseMode = this.caseMode;
    next.checks = [...this.checks];
    next.meta = { ...this.meta };
    return next;
  }

  toJsonSchema(): JsonSchemaNode {
    return { type: 'string', ...this.meta };
  }

  trim(): StringSchema {
    const next = this.clone();
    next.shouldTrim = true;
    return next;
  }

  toLowerCase(): StringSchema {
    const next = this.clone();
    next.caseMode = 'lower';
    return next;
  }

  toUpperCase(): StringSchema {
    const next = this.clone();
    next.caseMode = 'upper';
    return next;
  }

  min(length: number, message?: string): StringSchema {
    const next = this.clone();
    next.meta.minLength = length;
    next.checks.push((val) =>
      val.length < length
        ? { path: '', message: message ?? `Must be at least ${length} characters`, code: 'too_small' }
        : null
    );
    return next;
  }

  nonempty(message = 'Required'): StringSchema {
    return this.min(1, message);
  }

  max(length: number, message?: string): StringSchema {
    const next = this.clone();
    next.meta.maxLength = length;
    next.checks.push((val) =>
      val.length > length
        ? { path: '', message: message ?? `Must be at most ${length} characters`, code: 'too_big' }
        : null
    );
    return next;
  }

  length(exactLength: number, message?: string): StringSchema {
    const next = this.clone();
    next.meta.minLength = exactLength;
    next.meta.maxLength = exactLength;
    next.checks.push((val) =>
      val.length !== exactLength
        ? { path: '', message: message ?? `Must be exactly ${exactLength} characters`, code: 'invalid_length' }
        : null
    );
    return next;
  }

  email(message?: string): StringSchema {
    const next = this.clone();
    next.meta.format = 'email';
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    next.checks.push((val) =>
      !emailRe.test(val)
        ? { path: '', message: message ?? 'Invalid email address format', code: 'invalid_email' }
        : null
    );
    return next;
  }

  uuid(message?: string): StringSchema {
    const next = this.clone();
    next.meta.format = 'uuid';
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    next.checks.push((val) =>
      !uuidRe.test(val)
        ? { path: '', message: message ?? 'Invalid UUID format', code: 'invalid_uuid' }
        : null
    );
    return next;
  }

  url(message?: string): StringSchema {
    const next = this.clone();
    next.meta.format = 'uri';
    next.checks.push((val) => {
      try {
        new URL(val);
        return null;
      } catch {
        return { path: '', message: message ?? 'Invalid URL format', code: 'invalid_url' };
      }
    });
    return next;
  }

  startsWith(prefix: string, message?: string): StringSchema {
    const next = this.clone();
    next.checks.push((val) =>
      !val.startsWith(prefix)
        ? { path: '', message: message ?? `Must start with "${prefix}"`, code: 'invalid_string' }
        : null
    );
    return next;
  }

  endsWith(suffix: string, message?: string): StringSchema {
    const next = this.clone();
    next.checks.push((val) =>
      !val.endsWith(suffix)
        ? { path: '', message: message ?? `Must end with "${suffix}"`, code: 'invalid_string' }
        : null
    );
    return next;
  }

  regex(pattern: RegExp, message?: string): StringSchema {
    const next = this.clone();
    next.meta.pattern = pattern.source;
    next.checks.push((val) => {
      if (pattern.global || pattern.sticky) pattern.lastIndex = 0;
      return !pattern.test(val)
        ? { path: '', message: message ?? 'Does not match required pattern', code: 'invalid_pattern' }
        : null;
    });
    return next;
  }

  _parse(input: unknown, path: string): SafeParseResult<string> {
    if (typeof input !== 'string') {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected string', code: 'invalid_type' }],
      };
    }
    let normalized = this.shouldTrim ? input.trim() : input;
    if (this.caseMode === 'lower') normalized = normalized.toLowerCase();
    else if (this.caseMode === 'upper') normalized = normalized.toUpperCase();
    const errors: ValidationIssue[] = [];
    for (const check of this.checks) {
      const issue = check(normalized);
      if (issue) {
        errors.push({ ...issue, path: path || 'root' });
      }
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: normalized };
  }
}

type NumberCheck = (val: number) => ValidationIssue | null;

export class NumberSchema extends BaseSchema<number> {
  readonly _type = 'number';
  private checks: NumberCheck[] = [];
  private isInt = false;
  private minVal?: number;
  private maxVal?: number;
  private stepVal?: number;

  private clone(): this {
    const Ctor = this.constructor as new () => this;
    const next = new Ctor();
    next.checks = [...this.checks];
    next.isInt = this.isInt;
    next.minVal = this.minVal;
    next.maxVal = this.maxVal;
    next.stepVal = this.stepVal;
    return next;
  }

  toJsonSchema(): JsonSchemaNode {
    return {
      type: this.isInt ? 'integer' : 'number',
      ...(this.minVal !== undefined ? { minimum: this.minVal } : {}),
      ...(this.maxVal !== undefined ? { maximum: this.maxVal } : {}),
      ...(this.stepVal !== undefined && Number.isFinite(this.stepVal) && this.stepVal > 0
        ? { multipleOf: this.stepVal }
        : {}),
    };
  }

  min(value: number, message?: string): NumberSchema {
    const next = this.clone();
    next.minVal = value;
    next.checks.push((val) =>
      val < value ? { path: '', message: message ?? `Must be >= ${value}`, code: 'too_small' } : null
    );
    return next;
  }

  max(value: number, message?: string): NumberSchema {
    const next = this.clone();
    next.maxVal = value;
    next.checks.push((val) =>
      val > value ? { path: '', message: message ?? `Must be <= ${value}`, code: 'too_big' } : null
    );
    return next;
  }

  int(message?: string): NumberSchema {
    const next = this.clone();
    next.isInt = true;
    next.checks.push((val) =>
      !Number.isInteger(val)
        ? { path: '', message: message ?? 'Must be an integer', code: 'not_integer' }
        : null
    );
    return next;
  }

  positive(message?: string): NumberSchema {
    const next = this.clone();
    next.checks.push((val) =>
      val <= 0 ? { path: '', message: message ?? 'Must be positive (> 0)', code: 'not_positive' } : null
    );
    return next;
  }

  nonnegative(message?: string): NumberSchema {
    const next = this.clone();
    next.minVal = 0;
    next.checks.push((val) =>
      val < 0 ? { path: '', message: message ?? 'Must be >= 0', code: 'too_small' } : null
    );
    return next;
  }

  finite(message?: string): NumberSchema {
    const next = this.clone();
    next.checks.push((val) =>
      !Number.isFinite(val) ? { path: '', message: message ?? 'Must be a finite number', code: 'not_finite' } : null
    );
    return next;
  }

  multipleOf(step: number, message?: string): NumberSchema {
    const next = this.clone();
    next.stepVal = step;
    next.checks.push((val) => {
      if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(val)) {
        return { path: '', message: message ?? `Must be a multiple of ${step}`, code: 'not_multiple_of' };
      }
      const ratio = val / step;
      if (!Number.isFinite(ratio)) {
        return { path: '', message: message ?? `Must be a multiple of ${step}`, code: 'not_multiple_of' };
      }
      const rounded = Math.round(ratio);
      return Math.abs(ratio - rounded) > 1e-9
        ? { path: '', message: message ?? `Must be a multiple of ${step}`, code: 'not_multiple_of' }
        : null;
    });
    return next;
  }

  _parse(input: unknown, path: string): SafeParseResult<number> {
    if (typeof input !== 'number' || Number.isNaN(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected valid number', code: 'invalid_type' }],
      };
    }
    const errors: ValidationIssue[] = [];
    for (const check of this.checks) {
      const issue = check(input);
      if (issue) {
        errors.push({ ...issue, path: path || 'root' });
      }
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: input };
  }
}

export class BooleanSchema extends BaseSchema<boolean> {
  readonly _type = 'boolean';
  toJsonSchema(): JsonSchemaNode {
    return { type: 'boolean' };
  }
  _parse(input: unknown, path: string): SafeParseResult<boolean> {
    if (typeof input !== 'boolean') {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected boolean', code: 'invalid_type' }],
      };
    }
    return { success: true, data: input };
  }
}

export class CoercedStringSchema extends StringSchema {
  override _parse(input: unknown, path: string): SafeParseResult<string> {
    if (typeof input === 'number' || typeof input === 'boolean' || typeof input === 'bigint') {
      return super._parse(String(input), path);
    }
    return super._parse(input, path);
  }
}

export class CoercedNumberSchema extends NumberSchema {
  override _parse(input: unknown, path: string): SafeParseResult<number> {
    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (trimmed.length === 0) {
        return {
          success: false,
          errors: [{ path: path || 'root', message: 'Expected valid number', code: 'invalid_type' }],
        };
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        return {
          success: false,
          errors: [{ path: path || 'root', message: 'Expected valid finite number', code: 'invalid_type' }],
        };
      }
      return super._parse(parsed, path);
    }
    if (typeof input === 'number' && !Number.isFinite(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected valid finite number', code: 'invalid_type' }],
      };
    }
    return super._parse(input, path);
  }
}

export class CoercedBooleanSchema extends BooleanSchema {
  override _parse(input: unknown, path: string): SafeParseResult<boolean> {
    if (typeof input === 'boolean') return super._parse(input, path);
    if (input === 1) return { success: true, data: true };
    if (input === 0) return { success: true, data: false };
    if (typeof input === 'string') {
      const norm = input.trim().toLowerCase();
      if (norm === 'true' || norm === '1' || norm === 'yes' || norm === 'on') {
        return { success: true, data: true };
      }
      if (norm === 'false' || norm === '0' || norm === 'no' || norm === 'off') {
        return { success: true, data: false };
      }
    }
    return {
      success: false,
      errors: [{ path: path || 'root', message: 'Expected boolean-like value', code: 'invalid_type' }],
    };
  }
}

export class DateSchema extends BaseSchema<Date> {
  readonly _type = 'date';
  private minDate?: Date;
  private maxDate?: Date;
  private minMsg?: string;
  private maxMsg?: string;

  private clone(): DateSchema {
    const next = new DateSchema();
    next.minDate = this.minDate;
    next.maxDate = this.maxDate;
    next.minMsg = this.minMsg;
    next.maxMsg = this.maxMsg;
    return next;
  }

  min(date: Date, message?: string): DateSchema {
    const next = this.clone();
    next.minDate = date;
    next.minMsg = message;
    return next;
  }

  max(date: Date, message?: string): DateSchema {
    const next = this.clone();
    next.maxDate = date;
    next.maxMsg = message;
    return next;
  }

  toJsonSchema(): JsonSchemaNode {
    return { type: 'string', format: 'date-time' };
  }

  _parse(input: unknown, path: string): SafeParseResult<Date> {
    let candidate: Date | null = null;
    if (input instanceof Date) {
      candidate = new Date(input.getTime());
    } else if (typeof input === 'string' && input.trim().length > 0) {
      candidate = new Date(input);
    } else if (typeof input === 'number' && Number.isFinite(input)) {
      candidate = new Date(input);
    }
    if (!candidate || Number.isNaN(candidate.getTime())) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected valid Date or date-time string', code: 'invalid_date' }],
      };
    }
    if (this.minDate && candidate.getTime() < this.minDate.getTime()) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: this.minMsg ?? `Date must be >= ${this.minDate.toISOString()}`, code: 'too_small' }],
      };
    }
    if (this.maxDate && candidate.getTime() > this.maxDate.getTime()) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: this.maxMsg ?? `Date must be <= ${this.maxDate.toISOString()}`, code: 'too_big' }],
      };
    }
    return { success: true, data: candidate };
  }
}

export class LiteralSchema<T extends string | number | boolean> extends BaseSchema<T> {
  readonly _type = 'literal';
  private expected: T;
  constructor(expected: T) {
    super();
    this.expected = expected;
  }
  toJsonSchema(): JsonSchemaNode {
    return { type: typeof this.expected, const: this.expected };
  }
  _parse(input: unknown, path: string): SafeParseResult<T> {
    if (input !== this.expected) {
      return {
        success: false,
        errors: [
          {
            path: path || 'root',
            message: `Expected literal value ${JSON.stringify(this.expected)}`,
            code: 'invalid_literal',
          },
        ],
      };
    }
    return { success: true, data: this.expected };
  }
}

export class EnumSchema<T extends readonly [string, ...string[]]> extends BaseSchema<T[number]> {
  readonly _type = 'enum';
  private values: T;
  constructor(values: T) {
    super();
    this.values = values;
  }
  toJsonSchema(): JsonSchemaNode {
    return { type: 'string', enum: [...this.values] };
  }
  _parse(input: unknown, path: string): SafeParseResult<T[number]> {
    if (typeof input !== 'string' || !this.values.includes(input)) {
      return {
        success: false,
        errors: [
          {
            path: path || 'root',
            message: `Expected one of: ${this.values.join(', ')}`,
            code: 'invalid_enum',
          },
        ],
      };
    }
    return { success: true, data: input as T[number] };
  }
}

export class ArraySchema<T> extends BaseSchema<T[]> {
  readonly _type = 'array';
  override readonly _isAsync: boolean;
  private minLen?: number;
  private maxLen?: number;
  private minMessage?: string;
  private maxMessage?: string;
  private itemSchema: Schema<T>;

  constructor(itemSchema: Schema<T>) {
    super();
    this.itemSchema = itemSchema;
    this._isAsync = Boolean(itemSchema._isAsync);
  }

  toJsonSchema(): JsonSchemaNode {
    return {
      type: 'array',
      items: this.itemSchema.toJsonSchema(),
      ...(this.minLen !== undefined ? { minItems: this.minLen } : {}),
      ...(this.maxLen !== undefined ? { maxItems: this.maxLen } : {}),
    };
  }

  min(count: number, message?: string): ArraySchema<T> {
    const next = new ArraySchema(this.itemSchema);
    next.minLen = count;
    next.minMessage = message;
    next.maxLen = this.maxLen;
    next.maxMessage = this.maxMessage;
    return next;
  }

  max(count: number, message?: string): ArraySchema<T> {
    const next = new ArraySchema(this.itemSchema);
    next.minLen = this.minLen;
    next.minMessage = this.minMessage;
    next.maxLen = count;
    next.maxMessage = message;
    return next;
  }

  nonempty(message?: string): ArraySchema<T> {
    return this.min(1, message);
  }

  _parse(input: unknown, path: string): SafeParseResult<T[]> {
    if (!Array.isArray(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected array', code: 'invalid_type' }],
      };
    }
    const errors: ValidationIssue[] = [];
    if (this.minLen !== undefined && input.length < this.minLen) {
      errors.push({
        path: path || 'root',
        message: this.minMessage ?? `Array must contain at least ${this.minLen} items`,
        code: 'too_small',
      });
    }
    if (this.maxLen !== undefined && input.length > this.maxLen) {
      errors.push({
        path: path || 'root',
        message: this.maxMessage ?? `Array must contain at most ${this.maxLen} items`,
        code: 'too_big',
      });
    }

    const result: T[] = [];
    for (let i = 0; i < input.length; i++) {
      const itemPath = path ? `${path}[${i}]` : `[${i}]`;
      const parsed = this.itemSchema.safeParse(input[i], itemPath);
      if (!parsed.success) {
        errors.push(...parsed.errors);
      } else {
        result.push(parsed.data);
      }
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: result };
  }

  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<T[]>> {
    if (!Array.isArray(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected array', code: 'invalid_type' }],
      };
    }
    const errors: ValidationIssue[] = [];
    if (this.minLen !== undefined && input.length < this.minLen) {
      errors.push({
        path: path || 'root',
        message: this.minMessage ?? `Array must contain at least ${this.minLen} items`,
        code: 'too_small',
      });
    }
    if (this.maxLen !== undefined && input.length > this.maxLen) {
      errors.push({
        path: path || 'root',
        message: this.maxMessage ?? `Array must contain at most ${this.maxLen} items`,
        code: 'too_big',
      });
    }

    const parsedItems = await Promise.all(
      input.map((item, i) => this.itemSchema.safeParseAsync(item, path ? `${path}[${i}]` : `[${i}]`))
    );
    const result: T[] = [];
    for (const parsed of parsedItems) {
      if (!parsed.success) errors.push(...parsed.errors);
      else result.push(parsed.data);
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: result };
  }
}

type ShapeOutput<S extends Record<string, Schema<unknown>>> = {
  [K in keyof S]: S[K] extends Schema<infer U> ? U : never;
};

export class ObjectSchema<S extends Record<string, Schema<unknown>>> extends BaseSchema<ShapeOutput<S>> {
  readonly _type = 'object';
  override readonly _isAsync: boolean;
  private isStrict = false;
  private allowPassthrough = false;
  private catchallSchema?: Schema<unknown>;
  private shape: S;

  constructor(shape: S) {
    super();
    this.shape = shape;
    this._isAsync = Object.values(shape).some((field) => Boolean(field._isAsync));
  }

  private copyOptionsTo<NextS extends Record<string, Schema<unknown>>>(
    next: ObjectSchema<NextS>
  ): ObjectSchema<NextS> {
    next.isStrict = this.isStrict;
    next.allowPassthrough = this.allowPassthrough;
    next.catchallSchema = this.catchallSchema;
    return next;
  }

  toJsonSchema(): JsonSchemaNode {
    const properties: Record<string, JsonSchemaNode> = {};
    const required: string[] = [];
    for (const key of Object.keys(this.shape)) {
      const node = this.shape[key].toJsonSchema();
      const { optional: isOpt, ...rest } = node;
      properties[key] = rest;
      if (!isOpt) {
        required.push(key);
      }
    }
    return {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {}),
      ...(this.isStrict
        ? { additionalProperties: false }
        : this.catchallSchema
          ? { additionalProperties: this.catchallSchema.toJsonSchema() }
          : this.allowPassthrough
            ? { additionalProperties: true }
            : {}),
    };
  }

  strict(): ObjectSchema<S> {
    const next = new ObjectSchema(this.shape);
    next.isStrict = true;
    next.allowPassthrough = false;
    return next;
  }

  passthrough(): ObjectSchema<S> {
    const next = new ObjectSchema(this.shape);
    next.allowPassthrough = true;
    next.isStrict = false;
    return next;
  }

  catchall<V>(schema: Schema<V>): ObjectSchema<S> {
    const next = new ObjectSchema(this.shape);
    next.catchallSchema = schema;
    next.isStrict = false;
    next.allowPassthrough = true;
    return next;
  }

  partial(): ObjectSchema<{ [K in keyof S]: Schema<unknown> }> {
    const partialShape = {} as { [K in keyof S]: Schema<unknown> };
    for (const key of Object.keys(this.shape) as Array<keyof S>) {
      partialShape[key] = this.shape[key].optional();
    }
    return this.copyOptionsTo(new ObjectSchema(partialShape));
  }

  pick<K extends keyof S>(keys: readonly K[]): ObjectSchema<Pick<S, K>> {
    const picked = {} as Pick<S, K>;
    for (const key of keys) {
      if (hasOwn(this.shape, key)) {
        picked[key] = this.shape[key];
      }
    }
    return this.copyOptionsTo(new ObjectSchema(picked));
  }

  omit<K extends keyof S>(keys: readonly K[]): ObjectSchema<Omit<S, K>> {
    const excluded = new Set<keyof S>(keys);
    const remaining = {} as Record<string, Schema<unknown>>;
    for (const key of Object.keys(this.shape) as Array<keyof S & string>) {
      if (!excluded.has(key)) {
        remaining[key] = this.shape[key];
      }
    }
    return this.copyOptionsTo(new ObjectSchema(remaining as Omit<S, K>));
  }

  extend<E extends Record<string, Schema<unknown>>>(extra: E): ObjectSchema<Omit<S, keyof E> & E> {
    return this.copyOptionsTo(new ObjectSchema({ ...this.shape, ...extra } as Omit<S, keyof E> & E));
  }

  merge<E extends Record<string, Schema<unknown>>>(
    other: ObjectSchema<E>
  ): ObjectSchema<Omit<S, keyof E> & E> {
    return this.extend(other.getShape());
  }

  getShape(): S {
    return this.shape;
  }

  private pushUnknown(errors: ValidationIssue[], fieldPath: string, key: string): void {
    errors.push({
      path: fieldPath,
      message: `Unrecognized key "${key}" in strict object`,
      code: 'unrecognized_key',
    });
  }

  _parse(input: unknown, path: string): SafeParseResult<ShapeOutput<S>> {
    if (!isObjRecord(input)) return errResult(path, 'Expected object', 'invalid_type');

    const errors: ValidationIssue[] = [];
    const output: Record<string, unknown> = {};

    for (const key of Object.keys(this.shape)) {
      const fieldPath = path ? `${path}.${key}` : key;
      const rawVal = hasOwn(input, key) ? input[key] : undefined;
      const parsed = this.shape[key].safeParse(rawVal, fieldPath);
      if (!parsed.success) {
        errors.push(...parsed.errors);
      } else if (parsed.data !== undefined) {
        output[key] = parsed.data;
      }
    }

    for (const key of Object.keys(input)) {
      if (hasOwn(this.shape, key) || isUnsafeObjKey(key)) continue;
      const fieldPath = path ? `${path}.${key}` : key;
      if (this.isStrict) {
        this.pushUnknown(errors, fieldPath, key);
      } else if (this.catchallSchema) {
        const extra = this.catchallSchema.safeParse(input[key], fieldPath);
        if (!extra.success) errors.push(...extra.errors);
        else if (extra.data !== undefined) output[key] = extra.data;
      } else if (this.allowPassthrough) {
        output[key] = input[key];
      }
    }

    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: output as ShapeOutput<S> };
  }

  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<ShapeOutput<S>>> {
    if (!isObjRecord(input)) return errResult(path, 'Expected object', 'invalid_type');
    const errors: ValidationIssue[] = [];
    const output: Record<string, unknown> = {};

    const keys = Object.keys(this.shape);
    const parsedEntries = await Promise.all(
      keys.map(async (key) => {
        const fieldPath = path ? `${path}.${key}` : key;
        const rawVal = hasOwn(input, key) ? input[key] : undefined;
        const parsed = await this.shape[key].safeParseAsync(rawVal, fieldPath);
        return { key, parsed };
      })
    );
    for (const { key, parsed } of parsedEntries) {
      if (!parsed.success) errors.push(...parsed.errors);
      else if (parsed.data !== undefined) output[key] = parsed.data;
    }

    for (const key of Object.keys(input)) {
      if (hasOwn(this.shape, key) || isUnsafeObjKey(key)) continue;
      const fieldPath = path ? `${path}.${key}` : key;
      if (this.isStrict) {
        this.pushUnknown(errors, fieldPath, key);
      } else if (this.catchallSchema) {
        const extra = await this.catchallSchema.safeParseAsync(input[key], fieldPath);
        if (!extra.success) errors.push(...extra.errors);
        else if (extra.data !== undefined) output[key] = extra.data;
      } else if (this.allowPassthrough) {
        output[key] = input[key];
      }
    }

    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: output as ShapeOutput<S> };
  }
}

export class UnknownSchema extends BaseSchema<unknown> {
  readonly _type = 'unknown';
  toJsonSchema(): JsonSchemaNode {
    return {};
  }
  _parse(input: unknown): SafeParseResult<unknown> {
    return { success: true, data: input };
  }
}

export class UnionSchema<T extends readonly Schema<any>[]> extends BaseSchema<
  T[number] extends Schema<infer U> ? U : never
> {
  readonly _type = 'union';
  override readonly _isAsync: boolean;
  private options: T;
  constructor(options: T) {
    super();
    this.options = options;
    this._isAsync = options.some((opt) => Boolean(opt._isAsync));
  }
  toJsonSchema(): JsonSchemaNode {
    return {
      oneOf: this.options.map((opt) => opt.toJsonSchema()),
    } as JsonSchemaNode & { oneOf: JsonSchemaNode[] };
  }
  _parse(
    input: unknown,
    path: string
  ): SafeParseResult<T[number] extends Schema<infer U> ? U : never> {
    for (const option of this.options) {
      const parsed = option.safeParse(input, path);
      if (parsed.success) {
        return parsed as SafeParseResult<T[number] extends Schema<infer U> ? U : never>;
      }
    }
    return {
      success: false,
      errors: [
        {
          path: path || 'root',
          message: `Value did not match any of the ${this.options.length} union variants`,
          code: 'invalid_union',
        },
      ],
    };
  }
  override async _parseAsync(
    input: unknown,
    path: string
  ): Promise<SafeParseResult<T[number] extends Schema<infer U> ? U : never>> {
    for (const option of this.options) {
      const parsed = await option.safeParseAsync(input, path);
      if (parsed.success) {
        return parsed as SafeParseResult<T[number] extends Schema<infer U> ? U : never>;
      }
    }
    return {
      success: false,
      errors: [
        {
          path: path || 'root',
          message: `Value did not match any of the ${this.options.length} union variants`,
          code: 'invalid_union',
        },
      ],
    };
  }
}

export class DiscriminatedUnionSchema<
  TDiscriminator extends string,
  TOptions extends readonly ObjectSchema<Record<string, Schema<unknown>>>[],
> extends BaseSchema<TOptions[number] extends Schema<infer U> ? U : never> {
  readonly _type = 'discriminatedUnion';
  override readonly _isAsync: boolean;
  private discriminator: TDiscriminator;
  private options: TOptions;
  private variantMap: Map<string | number | boolean, ObjectSchema<Record<string, Schema<unknown>>>>;

  constructor(discriminator: TDiscriminator, options: TOptions) {
    super();
    this.discriminator = discriminator;
    this.options = options;
    this._isAsync = options.some((opt) => Boolean(opt._isAsync));
    this.variantMap = new Map();
    for (const option of options) {
      const discSchema = option.getShape()[discriminator];
      const json = discSchema?.toJsonSchema();
      if (json && 'const' in json && json.const !== undefined) {
        this.variantMap.set(json.const as string | number | boolean, option);
      } else if (json && Array.isArray(json.enum)) {
        for (const item of json.enum) {
          this.variantMap.set(item as string | number | boolean, option);
        }
      }
    }
  }

  toJsonSchema(): JsonSchemaNode {
    return {
      oneOf: this.options.map((opt) => opt.toJsonSchema()),
      discriminator: { propertyName: this.discriminator },
    };
  }

  private resolveVariant(input: unknown, path: string):
    | { ok: true; schema: ObjectSchema<Record<string, Schema<unknown>>> }
    | { ok: false; result: SafeParseResult<any> } {
    if (!isObjRecord(input)) {
      return {
        ok: false,
        result: errResult(path, 'Expected object for discriminated union', 'invalid_type'),
      };
    }
    const discVal = hasOwn(input, this.discriminator) ? input[this.discriminator] : undefined;
    const matched = this.variantMap.get(discVal as string | number | boolean);
    if (!matched) {
      const discPath = path ? `${path}.${this.discriminator}` : this.discriminator;
      const expected = Array.from(this.variantMap.keys()).map((k) => JSON.stringify(k)).join(', ');
      return {
        ok: false,
        result: {
          success: false,
          errors: [
            {
              path: discPath,
              message: `Invalid discriminator "${this.discriminator}"; expected one of: ${expected}`,
              code: 'invalid_union_discriminator',
            },
          ],
        },
      };
    }
    return { ok: true, schema: matched };
  }

  _parse(
    input: unknown,
    path: string
  ): SafeParseResult<TOptions[number] extends Schema<infer U> ? U : never> {
    const resolved = this.resolveVariant(input, path);
    if (!resolved.ok) return resolved.result;
    return resolved.schema.safeParse(input, path) as SafeParseResult<
      TOptions[number] extends Schema<infer U> ? U : never
    >;
  }

  override async _parseAsync(
    input: unknown,
    path: string
  ): Promise<SafeParseResult<TOptions[number] extends Schema<infer U> ? U : never>> {
    const resolved = this.resolveVariant(input, path);
    if (!resolved.ok) return resolved.result;
    return resolved.schema.safeParseAsync(input, path) as Promise<
      SafeParseResult<TOptions[number] extends Schema<infer U> ? U : never>
    >;
  }
}

type TupleOutput<T extends readonly Schema<any>[]> = {
  -readonly [K in keyof T]: T[K] extends Schema<infer U> ? U : never;
};

export class TupleSchema<T extends readonly Schema<any>[]> extends BaseSchema<TupleOutput<T>> {
  readonly _type = 'tuple';
  override readonly _isAsync: boolean;
  private items: T;

  constructor(items: T) {
    super();
    this.items = items;
    this._isAsync = items.some((s) => Boolean(s._isAsync));
  }

  toJsonSchema(): JsonSchemaNode {
    return {
      type: 'array',
      prefixItems: this.items.map((item) => item.toJsonSchema()),
      minItems: this.items.length,
      maxItems: this.items.length,
    };
  }

  _parse(input: unknown, path: string): SafeParseResult<TupleOutput<T>> {
    if (!Array.isArray(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected tuple array', code: 'invalid_type' }],
      };
    }
    const errors: ValidationIssue[] = [];
    if (input.length !== this.items.length) {
      errors.push({
        path: path || 'root',
        message: `Expected tuple of length ${this.items.length}, received ${input.length}`,
        code: 'invalid_tuple_length',
      });
    }
    const out: unknown[] = [];
    for (let i = 0; i < this.items.length; i++) {
      const itemPath = path ? `${path}[${i}]` : `[${i}]`;
      const parsed = this.items[i].safeParse(input[i], itemPath);
      if (!parsed.success) errors.push(...parsed.errors);
      else out.push(parsed.data);
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: out as unknown as TupleOutput<T> };
  }

  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<TupleOutput<T>>> {
    if (!Array.isArray(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected tuple array', code: 'invalid_type' }],
      };
    }
    const errors: ValidationIssue[] = [];
    if (input.length !== this.items.length) {
      errors.push({
        path: path || 'root',
        message: `Expected tuple of length ${this.items.length}, received ${input.length}`,
        code: 'invalid_tuple_length',
      });
    }
    const parsedItems = await Promise.all(
      this.items.map((schema, i) => schema.safeParseAsync(input[i], path ? `${path}[${i}]` : `[${i}]`))
    );
    const out: unknown[] = [];
    for (const parsed of parsedItems) {
      if (!parsed.success) errors.push(...parsed.errors);
      else out.push(parsed.data);
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: out as unknown as TupleOutput<T> };
  }
}

export class IntersectionSchema<A, B> extends BaseSchema<A & B> {
  readonly _type = 'intersection';
  override readonly _isAsync: boolean;
  private left: Schema<A>;
  private right: Schema<B>;

  constructor(left: Schema<A>, right: Schema<B>) {
    super();
    this.left = left;
    this.right = right;
    this._isAsync = Boolean(left._isAsync || right._isAsync);
  }

  toJsonSchema(): JsonSchemaNode {
    return {
      allOf: [this.left.toJsonSchema(), this.right.toJsonSchema()],
    };
  }

  private mergeOutputs(a: A, b: B, path: string): SafeParseResult<A & B> {
    if (Object.is(a, b)) return { success: true, data: a as A & B };
    if (a instanceof Date && b instanceof Date) {
      if (a.getTime() === b.getTime()) return { success: true, data: a as A & B };
    } else if (isObjRecord(a) && !(a instanceof Date) && isObjRecord(b) && !(b instanceof Date)) {
      return { success: true, data: { ...a, ...b } as A & B };
    }
    return errResult(path, 'Intersection branches produced incompatible non-object values', 'invalid_intersection');
  }

  _parse(input: unknown, path: string): SafeParseResult<A & B> {
    const leftRes = this.left.safeParse(input, path);
    const rightRes = this.right.safeParse(input, path);
    if (!leftRes.success || !rightRes.success) {
      return {
        success: false,
        errors: [
          ...(leftRes.success ? [] : leftRes.errors),
          ...(rightRes.success ? [] : rightRes.errors),
        ],
      };
    }
    return this.mergeOutputs(leftRes.data, rightRes.data, path);
  }

  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<A & B>> {
    const [leftRes, rightRes] = await Promise.all([
      this.left.safeParseAsync(input, path),
      this.right.safeParseAsync(input, path),
    ]);
    if (!leftRes.success || !rightRes.success) {
      return {
        success: false,
        errors: [
          ...(leftRes.success ? [] : leftRes.errors),
          ...(rightRes.success ? [] : rightRes.errors),
        ],
      };
    }
    return this.mergeOutputs(leftRes.data, rightRes.data, path);
  }
}

export class RecordSchema<V> extends BaseSchema<Record<string, V>> {
  readonly _type = 'record';
  override readonly _isAsync: boolean;
  private valueSchema: Schema<V>;
  constructor(valueSchema: Schema<V>) {
    super();
    this.valueSchema = valueSchema;
    this._isAsync = Boolean(valueSchema._isAsync);
  }
  toJsonSchema(): JsonSchemaNode {
    return {
      type: 'object',
      additionalProperties: this.valueSchema.toJsonSchema(),
    } as JsonSchemaNode & { additionalProperties: JsonSchemaNode };
  }
  _parse(input: unknown, path: string): SafeParseResult<Record<string, V>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected record object', code: 'invalid_type' }],
      };
    }
    const output: Record<string, V> = {};
    const errors: ValidationIssue[] = [];
    for (const [k, rawVal] of Object.entries(input as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const keyPath = path ? `${path}.${k}` : k;
      const parsed = this.valueSchema.safeParse(rawVal, keyPath);
      if (!parsed.success) {
        errors.push(...parsed.errors);
      } else {
        Object.defineProperty(output, k, {
          value: parsed.data,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: output };
  }
  override async _parseAsync(input: unknown, path: string): Promise<SafeParseResult<Record<string, V>>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected record object', code: 'invalid_type' }],
      };
    }
    const output: Record<string, V> = {};
    const errors: ValidationIssue[] = [];
    const safeEntries = Object.entries(input as Record<string, unknown>).filter(
      ([k]) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype'
    );
    const entries = await Promise.all(
      safeEntries.map(async ([k, rawVal]) => ({
        k,
        parsed: await this.valueSchema.safeParseAsync(rawVal, path ? `${path}.${k}` : k),
      }))
    );
    for (const { k, parsed } of entries) {
      if (!parsed.success) errors.push(...parsed.errors);
      else {
        Object.defineProperty(output, k, {
          value: parsed.data,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: output };
  }
}

export const v = {
  string: () => new StringSchema(),
  number: () => new NumberSchema(),
  boolean: () => new BooleanSchema(),
  date: () => new DateSchema(),
  unknown: () => new UnknownSchema(),
  literal: <T extends string | number | boolean>(val: T) => new LiteralSchema(val),
  enum: <const T extends readonly [string, ...string[]]>(values: T) => new EnumSchema(values),
  array: <T>(schema: Schema<T>) => new ArraySchema(schema),
  object: <S extends Record<string, Schema<unknown>>>(shape: S) => new ObjectSchema(shape),
  union: <const T extends readonly Schema<any>[]>(options: T) => new UnionSchema(options),
  discriminatedUnion: <
    const K extends string,
    const T extends readonly ObjectSchema<Record<string, Schema<unknown>>>[],
  >(
    discriminator: K,
    options: T
  ) => new DiscriminatedUnionSchema(discriminator, options),
  tuple: <const T extends readonly Schema<any>[]>(items: T) => new TupleSchema(items),
  intersection: <A, B>(left: Schema<A>, right: Schema<B>) => new IntersectionSchema(left, right),
  record: <V>(valueSchema: Schema<V>) => new RecordSchema(valueSchema),
  coerce: {
    string: () => new CoercedStringSchema(),
    number: () => new CoercedNumberSchema(),
    boolean: () => new CoercedBooleanSchema(),
  },
};

export type Infer<S extends Schema<unknown>> = S extends Schema<infer T> ? T : never;
