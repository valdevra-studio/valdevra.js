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
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  enum?: readonly unknown[];
  const?: unknown;
  default?: unknown;
  nullable?: boolean;
  items?: JsonSchemaNode;
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  additionalProperties?: boolean | JsonSchemaNode;
  oneOf?: JsonSchemaNode[];
  optional?: boolean;
}

export interface Schema<T> {
  readonly _type: string;
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: 'valdevra';
    readonly validate: (
      value: unknown
    ) =>
      | { readonly value: T; readonly issues?: undefined }
      | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: ReadonlyArray<string> }> };
    readonly types?: { readonly input: unknown; readonly output: T };
  };
  safeParse(input: unknown, path?: string): SafeParseResult<T>;
  parse(input: unknown): T;
  optional(): Schema<T | undefined>;
  nullable(): Schema<T | null>;
  default(fallback: T | (() => T)): Schema<T>;
  transform<U>(fn: (val: T) => U): Schema<U>;
  toJsonSchema(): JsonSchemaNode;
}

abstract class BaseSchema<T> implements Schema<T> {
  abstract readonly _type: string;
  abstract _parse(input: unknown, path: string): SafeParseResult<T>;
  abstract toJsonSchema(): JsonSchemaNode;

  get ['~standard'](): Schema<T>['~standard'] {
    return {
      version: 1,
      vendor: 'valdevra',
      validate: (value: unknown) => {
        const res = this.safeParse(value, '');
        if (res.success) {
          return { value: res.data };
        }
        return {
          issues: res.errors.map((issue) => ({
            message: issue.message,
            path: issue.path && issue.path !== 'root' ? issue.path.split('.') : undefined,
          })),
        };
      },
    };
  }

  safeParse(input: unknown, path = ''): SafeParseResult<T> {
    return this._parse(input, path);
  }

  parse(input: unknown): T {
    const res = this.safeParse(input, '');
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
}

class OptionalSchema<T> extends BaseSchema<T | undefined> {
  readonly _type = 'optional';
  private inner: Schema<T>;
  constructor(inner: Schema<T>) {
    super();
    this.inner = inner;
  }
  toJsonSchema(): JsonSchemaNode {
    return { ...this.inner.toJsonSchema(), optional: true };
  }
  _parse(input: unknown, path: string): SafeParseResult<T | undefined> {
    if (input === undefined) return { success: true, data: undefined };
    return this.inner.safeParse(input, path);
  }
}

class NullableSchema<T> extends BaseSchema<T | null> {
  readonly _type = 'nullable';
  private inner: Schema<T>;
  constructor(inner: Schema<T>) {
    super();
    this.inner = inner;
  }
  toJsonSchema(): JsonSchemaNode {
    return { ...this.inner.toJsonSchema(), nullable: true };
  }
  _parse(input: unknown, path: string): SafeParseResult<T | null> {
    if (input === null) return { success: true, data: null };
    return this.inner.safeParse(input, path);
  }
}

class DefaultSchema<T> extends BaseSchema<T> {
  readonly _type = 'default';
  private inner: Schema<T>;
  private fallback: T | (() => T);
  constructor(inner: Schema<T>, fallback: T | (() => T)) {
    super();
    this.inner = inner;
    this.fallback = fallback;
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
}

class TransformSchema<T, U> extends BaseSchema<U> {
  readonly _type = 'transform';
  private inner: Schema<T>;
  private fn: (val: T) => U;
  constructor(inner: Schema<T>, fn: (val: T) => U) {
    super();
    this.inner = inner;
    this.fn = fn;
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
}

type StringCheck = (val: string) => ValidationIssue | null;

export class StringSchema extends BaseSchema<string> {
  readonly _type = 'string';
  private shouldTrim = false;
  private checks: StringCheck[] = [];
  private meta: Partial<JsonSchemaNode> = {};

  private clone(): StringSchema {
    const next = new StringSchema();
    next.shouldTrim = this.shouldTrim;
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

  regex(pattern: RegExp, message?: string): StringSchema {
    const next = this.clone();
    next.checks.push((val) =>
      !pattern.test(val)
        ? { path: '', message: message ?? 'Does not match required pattern', code: 'invalid_pattern' }
        : null
    );
    return next;
  }

  _parse(input: unknown, path: string): SafeParseResult<string> {
    if (typeof input !== 'string') {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected string', code: 'invalid_type' }],
      };
    }
    const normalized = this.shouldTrim ? input.trim() : input;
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

  private clone(): NumberSchema {
    const next = new NumberSchema();
    next.checks = [...this.checks];
    next.isInt = this.isInt;
    next.minVal = this.minVal;
    next.maxVal = this.maxVal;
    return next;
  }

  toJsonSchema(): JsonSchemaNode {
    return {
      type: this.isInt ? 'integer' : 'number',
      ...(this.minVal !== undefined ? { minimum: this.minVal } : {}),
      ...(this.maxVal !== undefined ? { maximum: this.maxVal } : {}),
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
    next.minVal = 1;
    next.checks.push((val) =>
      val <= 0 ? { path: '', message: message ?? 'Must be positive (> 0)', code: 'not_positive' } : null
    );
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
  private minLen?: number;
  private maxLen?: number;
  private itemSchema: Schema<T>;

  constructor(itemSchema: Schema<T>) {
    super();
    this.itemSchema = itemSchema;
  }

  toJsonSchema(): JsonSchemaNode {
    return {
      type: 'array',
      items: this.itemSchema.toJsonSchema(),
      ...(this.minLen !== undefined ? { minItems: this.minLen } : {}),
      ...(this.maxLen !== undefined ? { maxItems: this.maxLen } : {}),
    };
  }

  min(count: number): ArraySchema<T> {
    const next = new ArraySchema(this.itemSchema);
    next.minLen = count;
    next.maxLen = this.maxLen;
    return next;
  }

  max(count: number): ArraySchema<T> {
    const next = new ArraySchema(this.itemSchema);
    next.minLen = this.minLen;
    next.maxLen = count;
    return next;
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
        message: `Array must contain at least ${this.minLen} items`,
        code: 'too_small',
      });
    }
    if (this.maxLen !== undefined && input.length > this.maxLen) {
      errors.push({
        path: path || 'root',
        message: `Array must contain at most ${this.maxLen} items`,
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
}

type ShapeOutput<S extends Record<string, Schema<unknown>>> = {
  [K in keyof S]: S[K] extends Schema<infer U> ? U : never;
};

export class ObjectSchema<S extends Record<string, Schema<unknown>>> extends BaseSchema<ShapeOutput<S>> {
  readonly _type = 'object';
  private isStrict = false;
  private shape: S;

  constructor(shape: S) {
    super();
    this.shape = shape;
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
      ...(this.isStrict ? { additionalProperties: false } : {}),
    };
  }

  strict(): ObjectSchema<S> {
    const next = new ObjectSchema(this.shape);
    next.isStrict = true;
    return next;
  }

  partial(): ObjectSchema<{ [K in keyof S]: Schema<unknown> }> {
    const partialShape = {} as { [K in keyof S]: Schema<unknown> };
    for (const key of Object.keys(this.shape) as Array<keyof S>) {
      partialShape[key] = this.shape[key].optional();
    }
    return new ObjectSchema(partialShape);
  }

  _parse(input: unknown, path: string): SafeParseResult<ShapeOutput<S>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      return {
        success: false,
        errors: [{ path: path || 'root', message: 'Expected object', code: 'invalid_type' }],
      };
    }

    const record = input as Record<string, unknown>;
    const errors: ValidationIssue[] = [];
    const output: Record<string, unknown> = {};

    for (const key of Object.keys(this.shape)) {
      const fieldPath = path ? `${path}.${key}` : key;
      const parsed = this.shape[key].safeParse(record[key], fieldPath);
      if (!parsed.success) {
        errors.push(...parsed.errors);
      } else if (parsed.data !== undefined) {
        output[key] = parsed.data;
      }
    }

    if (this.isStrict) {
      for (const key of Object.keys(record)) {
        if (!(key in this.shape)) {
          errors.push({
            path: path ? `${path}.${key}` : key,
            message: `Unrecognized key "${key}" in strict object`,
            code: 'unrecognized_key',
          });
        }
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
  private options: T;
  constructor(options: T) {
    super();
    this.options = options;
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
}

export class RecordSchema<V> extends BaseSchema<Record<string, V>> {
  readonly _type = 'record';
  private valueSchema: Schema<V>;
  constructor(valueSchema: Schema<V>) {
    super();
    this.valueSchema = valueSchema;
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
      const keyPath = path ? `${path}.${k}` : k;
      const parsed = this.valueSchema.safeParse(rawVal, keyPath);
      if (!parsed.success) {
        errors.push(...parsed.errors);
      } else {
        output[k] = parsed.data;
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
  unknown: () => new UnknownSchema(),
  literal: <T extends string | number | boolean>(val: T) => new LiteralSchema(val),
  enum: <const T extends readonly [string, ...string[]]>(values: T) => new EnumSchema(values),
  array: <T>(schema: Schema<T>) => new ArraySchema(schema),
  object: <S extends Record<string, Schema<unknown>>>(shape: S) => new ObjectSchema(shape),
  union: <const T extends readonly Schema<any>[]>(options: T) => new UnionSchema(options),
  record: <V>(valueSchema: Schema<V>) => new RecordSchema(valueSchema),
};

export type Infer<S extends Schema<unknown>> = S extends Schema<infer T> ? T : never;
