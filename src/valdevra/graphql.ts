import { UNSAFE_KEYS as UNSAFE_GRAPHQL_KEYS } from './htmlInternals.ts';
import { formatErrorMessage, isContentLengthExceeded, isPlainObject, own, setSafeOwn as setSafeGraphqlField, stringifyJsonStrict, utf8, utf8Dec } from './runtimeInternals.ts';
import type { Schema } from './validator.ts';
import type { TableDefinition } from './repository.ts';

// ---------------------------------------------------------------------------
// Valdevra GraphQL API Engine (Zero-Dep Parser, SDL Compiler & DataLoader)
// ---------------------------------------------------------------------------

export type GraphqlScalarName = 'String' | 'Int' | 'Float' | 'Boolean' | 'ID' | 'JSON';

export interface GraphqlArgumentSpec {
  type: string;
  defaultValue?: unknown;
  description?: string;
}

export interface GraphqlResolveInfo {
  fieldName: string;
  parentType: string;
  path: Array<string | number>;
  variableValues: Record<string, unknown>;
}

export interface GraphqlFieldDefinition<TSource = any, TContext = any> {
  type: string;
  args?: Record<string, GraphqlArgumentSpec>;
  description?: string;
  resolve?: (
    source: TSource,
    args: Record<string, unknown>,
    context: TContext,
    info: GraphqlResolveInfo
  ) => unknown | Promise<unknown>;
}

export interface GraphqlObjectType<TSource = any, TContext = any> {
  name: string;
  description?: string;
  fields: Record<string, GraphqlFieldDefinition<TSource, TContext>>;
}

export interface GraphqlEnumType {
  name: string;
  description?: string;
  values: string[];
}

export interface GraphqlInputType {
  name: string;
  description?: string;
  fields: Record<string, GraphqlArgumentSpec>;
}

export interface GraphqlSchemaDefinition<TContext = any> {
  types?: Record<string, GraphqlObjectType<any, TContext>>;
  enums?: Record<string, GraphqlEnumType>;
  inputs?: Record<string, GraphqlInputType>;
  query: Record<string, GraphqlFieldDefinition<undefined, TContext>>;
  mutation?: Record<string, GraphqlFieldDefinition<undefined, TContext>>;
}

export interface GraphqlFormattedError {
  message: string;
  path?: Array<string | number>;
  extensions?: Record<string, unknown>;
}

export interface GraphqlExecutionResult<TData = Record<string, unknown>> {
  data: TData | null;
  errors?: GraphqlFormattedError[];
  extensions?: {
    durationMs: number;
    depth: number;
    complexity: number;
    operationType: 'query' | 'mutation';
  };
}

export interface DataLoaderStats {
  batchCount: number;
  keysRequested: number;
  dispatchedKeys: number;
  cacheHits: number;
}

export interface DataLoader<K, V> {
  load(key: K): Promise<V>;
  loadMany(keys: K[]): Promise<Array<V | Error>>;
  clear(key: K): this;
  clearAll(): this;
  prime(key: K, value: V): this;
  getStats(): DataLoaderStats;
}

function normalizePositiveLimit(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.floor(value));
}

export function createDataLoader<K, V>(
  batchLoadFn: (keys: readonly K[]) => Promise<Array<V | Error>>,
  options: { cache?: boolean; maxBatchSize?: number } = {}
): DataLoader<K, V> {
  if (typeof batchLoadFn !== 'function') {
    throw new TypeError('DataLoader batchLoadFn must be a function');
  }
  const safeOptions = isPlainObject(options) ? options : {};
  const enableCache = safeOptions.cache !== false;
  const maxBatchSize = normalizePositiveLimit(
    typeof safeOptions.maxBatchSize === 'number' ? safeOptions.maxBatchSize : undefined,
    250
  );
  const cache = new Map<K, Promise<V>>();
  let queue: Array<{
    key: K;
    resolve: (v: V) => void;
    reject: (err: unknown) => void;
  }> = [];
  let scheduled = false;

  const stats: DataLoaderStats = {
    batchCount: 0,
    keysRequested: 0,
    dispatchedKeys: 0,
    cacheHits: 0,
  };

  async function dispatchQueue() {
    scheduled = false;
    const current = queue;
    queue = [];
    if (current.length === 0) return;

    for (let offset = 0; offset < current.length; offset += maxBatchSize) {
      const slice = current.slice(offset, offset + maxBatchSize);
      const keys = slice.map((item) => item.key);
      stats.batchCount += 1;
      stats.dispatchedKeys += keys.length;

      try {
        const results = await batchLoadFn(keys);
        if (!Array.isArray(results) || results.length !== keys.length) {
          throw new Error(
            `DataLoader batch function must return an array of length ${keys.length} (got ${
              Array.isArray(results) ? results.length : typeof results
            })`
          );
        }
        for (let i = 0; i < slice.length; i++) {
          const item = results[i];
          if (item instanceof Error) {
            slice[i].reject(item);
          } else {
            slice[i].resolve(item);
          }
        }
      } catch (err) {
        for (const entry of slice) {
          entry.reject(err);
        }
      }
    }
  }

  function load(key: K): Promise<V> {
    stats.keysRequested += 1;
    if (enableCache && cache.has(key)) {
      stats.cacheHits += 1;
      return cache.get(key)!;
    }

    const promise = new Promise<V>((resolve, reject) => {
      queue.push({ key, resolve, reject });
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(() => {
          void dispatchQueue();
        });
      }
    });

    if (enableCache) {
      cache.set(key, promise);
    }
    return promise;
  }

  return {
    load,

    loadMany(keys: K[]): Promise<Array<V | Error>> {
      if (!Array.isArray(keys)) return Promise.resolve([]);
      return Promise.all(
        keys.map((k) =>
          load(k).catch((err) => (err instanceof Error ? err : new Error(formatErrorMessage(err))))
        )
      );
    },

    clear(key: K) {
      cache.delete(key);
      return this;
    },

    clearAll() {
      cache.clear();
      return this;
    },

    prime(key: K, value: V) {
      if (enableCache && !cache.has(key)) {
        cache.set(key, Promise.resolve(value));
      }
      return this;
    },

    getStats() {
      return { ...stats };
    },
  };
}

// ---------------------------------------------------------------------------
// Schema Helpers & SDL Compiler
// ---------------------------------------------------------------------------

function mapJsonPropertyToGraphqlType(prop: Record<string, unknown>, required: boolean): string {
  let base = 'String';
  const t = prop.type;
  if (t === 'integer') {
    base = 'Int';
  } else if (t === 'number') {
    base = 'Float';
  } else if (t === 'boolean') {
    base = 'Boolean';
  } else if (t === 'array') {
    const items = isPlainObject(prop.items)
      ? prop.items
      : { type: 'string' };
    base = `[${mapJsonPropertyToGraphqlType(items, true)}]`;
  } else if (t === 'object') {
    base = 'JSON';
  }
  return required ? `${base}!` : base;
}

export function schemaToGraphqlFields<TContext = any>(
  schema: Schema<Record<string, unknown>>
): Record<string, GraphqlFieldDefinition<any, TContext>> {
  if (!schema || typeof schema.toJsonSchema !== 'function') return {};
  const json = schema.toJsonSchema();
  const props = isPlainObject(json?.properties) ? json.properties : {};
  const requiredSet = new Set(Array.isArray(json?.required) ? json.required : []);
  const fields: Record<string, GraphqlFieldDefinition<any, TContext>> = {};

  for (const [key, propNode] of Object.entries(props)) {
    if (UNSAFE_GRAPHQL_KEYS.has(key) || !isPlainObject(propNode)) continue;
    setSafeGraphqlField(fields, key, {
      type: mapJsonPropertyToGraphqlType(propNode, requiredSet.has(key)),
    });
  }
  return fields;
}

export function tableToGraphqlObjectType<T extends Record<string, unknown>, TContext = any>(
  table: TableDefinition<T>,
  typeName?: string
): GraphqlObjectType<T, TContext> {
  if (!isPlainObject(table)) {
    throw new TypeError('GraphQL table definition must be a plain object');
  }
  const rawName = typeof table.name === 'string' ? table.name : '';
  const pascal =
    typeof typeName === 'string' && typeName.trim()
      ? typeName.trim()
      : rawName
          .replace(/s$/, '')
          .split(/[-_]/g)
          .filter(Boolean)
          .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
          .join('');

  return {
    name: pascal || 'Record',
    fields: schemaToGraphqlFields<TContext>(table.schema as unknown as Schema<Record<string, unknown>>),
  };
}

export function graphqlQuery<TSource = undefined, TContext = any>(
  field: GraphqlFieldDefinition<TSource, TContext>
): GraphqlFieldDefinition<TSource, TContext> {
  return field;
}

export function graphqlMutation<TSource = undefined, TContext = any>(
  field: GraphqlFieldDefinition<TSource, TContext>
): GraphqlFieldDefinition<TSource, TContext> {
  return field;
}

export interface CompiledGraphqlSchema<TContext = any> {
  types: Map<string, GraphqlObjectType<any, TContext>>;
  enums: Map<string, GraphqlEnumType>;
  inputs: Map<string, GraphqlInputType>;
  query: GraphqlObjectType<undefined, TContext>;
  mutation: GraphqlObjectType<undefined, TContext> | null;
  printSdl(): string;
}

export function defineGraphqlSchema<TContext = any>(
  definition: GraphqlSchemaDefinition<TContext>
): CompiledGraphqlSchema<TContext> {
  if (!isPlainObject(definition) || !isPlainObject(definition.query)) {
    throw new TypeError('GraphQL schema definition requires a plain query object');
  }
  const types = new Map<string, GraphqlObjectType<any, TContext>>();
  const enums = new Map<string, GraphqlEnumType>();
  const inputs = new Map<string, GraphqlInputType>();

  if (isPlainObject(definition.types)) {
    for (const [key, obj] of Object.entries(definition.types)) {
      if (isPlainObject(obj)) types.set(obj.name || key, obj as unknown as GraphqlObjectType<any, TContext>);
    }
  }
  if (isPlainObject(definition.enums)) {
    for (const [key, en] of Object.entries(definition.enums)) {
      if (isPlainObject(en)) enums.set(en.name || key, en as unknown as GraphqlEnumType);
    }
  }
  if (isPlainObject(definition.inputs)) {
    for (const [key, inp] of Object.entries(definition.inputs)) {
      if (isPlainObject(inp)) inputs.set(inp.name || key, inp as unknown as GraphqlInputType);
    }
  }

  const queryType: GraphqlObjectType<undefined, TContext> = {
    name: 'Query',
    fields: { ...definition.query },
  };
  types.set('Query', queryType);

  let mutationType: GraphqlObjectType<undefined, TContext> | null = null;
  if (isPlainObject(definition.mutation) && Object.keys(definition.mutation).length > 0) {
    mutationType = {
      name: 'Mutation',
      fields: { ...definition.mutation },
    };
    types.set('Mutation', mutationType);
  }

  function formatArgs(args?: Record<string, GraphqlArgumentSpec>): string {
    if (!isPlainObject(args) || Object.keys(args).length === 0) return '';
    const parts = Object.entries(args)
      .filter((entry): entry is [string, GraphqlArgumentSpec] => isPlainObject(entry[1]))
      .map(([argName, spec]) =>
        spec.defaultValue !== undefined
          ? `${argName}: ${spec.type} = ${stringifyJsonStrict(spec.defaultValue, `GraphQL argument "${argName}" defaultValue`)}`
          : `${argName}: ${spec.type}`
      );
    return parts.length > 0 ? `(${parts.join(', ')})` : '';
  }

  function printSdl(): string {
    const blocks: string[] = ['scalar JSON'];
    for (const en of enums.values()) {
      const vals = Array.isArray(en.values) ? en.values.filter((v): v is string => typeof v === 'string') : [];
      blocks.push(`enum ${en.name} {\n  ${vals.join('\n  ')}\n}`);
    }
    for (const inp of inputs.values()) {
      const lines = isPlainObject(inp.fields)
        ? Object.entries(inp.fields)
            .filter((entry): entry is [string, GraphqlArgumentSpec] => isPlainObject(entry[1]))
            .map(([k, v]) => `  ${k}: ${v.type}`)
        : [];
      blocks.push(`input ${inp.name} {\n${lines.join('\n')}\n}`);
    }
    for (const obj of types.values()) {
      const lines = isPlainObject(obj.fields)
        ? Object.entries(obj.fields)
            .filter((entry): entry is [string, GraphqlFieldDefinition<any, TContext>] => isPlainObject(entry[1]))
            .map(([k, f]) => `  ${k}${formatArgs(f.args)}: ${f.type}`)
        : [];
      blocks.push(`type ${obj.name} {\n${lines.join('\n')}\n}`);
    }
    return blocks.join('\n\n');
  }

  return {
    types,
    enums,
    inputs,
    query: queryType,
    mutation: mutationType,
    printSdl,
  };
}

// ---------------------------------------------------------------------------
// Recursive-Descent GraphQL Lexer & Parser
// ---------------------------------------------------------------------------

type TokenKind =
  | 'NAME'
  | 'INT'
  | 'FLOAT'
  | 'STRING'
  | 'PUNCT'
  | 'SPREAD'
  | 'EOF';

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

export class GraphqlSyntaxError extends Error {
  readonly code = 'GRAPHQL_SYNTAX_ERROR';
  readonly pos: number;
  constructor(message: string, pos: number) {
    super(message);
    this.name = 'GraphqlSyntaxError';
    this.pos = pos;
  }
}

export class GraphqlExecutionError extends Error {
  readonly code: string;
  constructor(message: string, code = 'GRAPHQL_EXECUTION_ERROR') {
    super(message);
    this.name = 'GraphqlExecutionError';
    this.code = code;
  }
}

function tokenizeGraphql(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    // Whitespace & commas (insignificant in GraphQL)
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') {
      i++;
      continue;
    }
    // Comments
    if (ch === '#') {
      while (i < len && source[i] !== '\n' && source[i] !== '\r') i++;
      continue;
    }
    // Spread ...
    if (ch === '.' && source.slice(i, i + 3) === '...') {
      tokens.push({ kind: 'SPREAD', value: '...', pos: i });
      i += 3;
      continue;
    }
    // Single-char punctuation
    if ('{}():=@[]!$'.includes(ch)) {
      tokens.push({ kind: 'PUNCT', value: ch, pos: i });
      i++;
      continue;
    }
    // Block string """...""" or single-line string "..."
    if (ch === '"') {
      const start = i;
      if (source.slice(i, i + 3) === '"""') {
        i += 3;
        let out = '';
        while (i < len && source.slice(i, i + 3) !== '"""') {
          if (source[i] === '\\' && source.slice(i, i + 4) === '\\"""') {
            out += '"""';
            i += 4;
          } else {
            out += source[i++];
          }
        }
        if (source.slice(i, i + 3) !== '"""') {
          throw new GraphqlSyntaxError('Unterminated GraphQL block string', start);
        }
        i += 3;
        tokens.push({ kind: 'STRING', value: out, pos: start });
        continue;
      } else {
        i++;
        let out = '';
        while (i < len && source[i] !== '"') {
          if (source[i] === '\n' || source[i] === '\r') {
            throw new GraphqlSyntaxError('Unterminated GraphQL string literal', start);
          }
          if (source[i] === '\\') {
            i++;
            const esc = source[i];
            if (esc === 'n') out += '\n';
            else if (esc === 't') out += '\t';
            else if (esc === 'r') out += '\r';
            else if (esc === 'b') out += '\b';
            else if (esc === 'f') out += '\f';
            else if (esc === '"' || esc === '\\' || esc === '/') out += esc;
            else if (esc === 'u') {
              const hex = source.slice(i + 1, i + 5);
              if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
                throw new GraphqlSyntaxError(`Invalid Unicode escape sequence in GraphQL string at position ${i}`, i);
              }
              out += String.fromCharCode(Number.parseInt(hex, 16));
              i += 4;
            } else out += esc ?? '';
            i++;
          } else {
            out += source[i++];
          }
        }
        if (source[i] !== '"') {
          throw new GraphqlSyntaxError('Unterminated GraphQL string literal', start);
        }
        i++;
        tokens.push({ kind: 'STRING', value: out, pos: start });
        continue;
      }
    }
    // Numbers
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const start = i;
      let isFloat = false;
      if (source[i] === '-') i++;
      if (i >= len || source[i] < '0' || source[i] > '9') {
        throw new GraphqlSyntaxError(`Unexpected number token at position ${start}`, start);
      }
      while (i < len && source[i] >= '0' && source[i] <= '9') i++;
      if (source[i] === '.') {
        isFloat = true;
        i++;
        if (i >= len || source[i] < '0' || source[i] > '9') {
          throw new GraphqlSyntaxError(`Invalid float literal at position ${start}`, start);
        }
        while (i < len && source[i] >= '0' && source[i] <= '9') i++;
      }
      if (source[i] === 'e' || source[i] === 'E') {
        isFloat = true;
        i++;
        if (source[i] === '+' || source[i] === '-') i++;
        if (i >= len || source[i] < '0' || source[i] > '9') {
          throw new GraphqlSyntaxError(`Invalid exponent in number literal at position ${start}`, start);
        }
        while (i < len && source[i] >= '0' && source[i] <= '9') i++;
      }
      tokens.push({
        kind: isFloat ? 'FLOAT' : 'INT',
        value: source.slice(start, i),
        pos: start,
      });
      continue;
    }
    // Names
    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_') {
      const start = i;
      i++;
      while (
        i < len &&
        ((source[i] >= 'A' && source[i] <= 'Z') ||
          (source[i] >= 'a' && source[i] <= 'z') ||
          (source[i] >= '0' && source[i] <= '9') ||
          source[i] === '_')
      ) {
        i++;
      }
      tokens.push({ kind: 'NAME', value: source.slice(start, i), pos: start });
      continue;
    }
    throw new GraphqlSyntaxError(`Unexpected character "${ch}" at position ${i}`, i);
  }

  tokens.push({ kind: 'EOF', value: '', pos: len });
  return tokens;
}

type ValueNode =
  | { kind: 'Variable'; name: string }
  | { kind: 'Int'; value: number }
  | { kind: 'Float'; value: number }
  | { kind: 'String'; value: string }
  | { kind: 'Boolean'; value: boolean }
  | { kind: 'Null' }
  | { kind: 'Enum'; value: string }
  | { kind: 'List'; values: ValueNode[] }
  | { kind: 'Object'; fields: Array<{ name: string; value: ValueNode }> };

interface DirectiveNode {
  name: string;
  args: Record<string, ValueNode>;
}

type SelectionNode =
  | {
      kind: 'Field';
      alias?: string;
      name: string;
      args: Record<string, ValueNode>;
      directives: DirectiveNode[];
      selectionSet?: SelectionNode[];
    }
  | {
      kind: 'FragmentSpread';
      name: string;
      directives: DirectiveNode[];
    }
  | {
      kind: 'InlineFragment';
      typeCondition?: string;
      directives: DirectiveNode[];
      selectionSet: SelectionNode[];
    };

interface VariableDefinitionNode {
  name: string;
  type: string;
  required: boolean;
  defaultValue?: ValueNode;
}

interface OperationNode {
  operation: 'query' | 'mutation';
  name?: string;
  variables: VariableDefinitionNode[];
  directives: DirectiveNode[];
  selectionSet: SelectionNode[];
}

interface FragmentNode {
  name: string;
  typeCondition: string;
  selectionSet: SelectionNode[];
}

export interface ParsedGraphqlDocument {
  operations: OperationNode[];
  fragments: Map<string, FragmentNode>;
}



function sanitizeGraphqlInput<T = unknown>(
  value: T,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): T {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 32) {
    throw new GraphqlExecutionError(
      'GraphQL input exceeds maximum nesting depth (32)',
      'BAD_USER_INPUT'
    );
  }
  const obj = value as object;
  if (seen.has(obj)) {
    throw new GraphqlExecutionError(
      'Circular reference detected in GraphQL input',
      'BAD_USER_INPUT'
    );
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeGraphqlInput(item, depth + 1, seen)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_GRAPHQL_KEYS.has(k)) continue;
      setSafeGraphqlField(clean, k, sanitizeGraphqlInput(v, depth + 1, seen));
    }
    return clean as T;
  } finally {
    seen.delete(obj);
  }
}

export function parseGraphqlDocument(source: string): ParsedGraphqlDocument {
  if (typeof source !== 'string') {
    throw new GraphqlSyntaxError('GraphQL document source must be a string', 0);
  }
  const tokens = tokenizeGraphql(source);
  const MAX_PARSE_DEPTH = 64;
  let cursor = 0;

  const peek = () => tokens[cursor];
  const consume = () => tokens[cursor++];

  function assertParseDepth(depth: number): void {
    if (depth > MAX_PARSE_DEPTH) {
      throw new GraphqlSyntaxError(
        `GraphQL document exceeds maximum parse nesting depth (${MAX_PARSE_DEPTH})`,
        peek().pos
      );
    }
  }

  function expect(kind: TokenKind, value?: string): Token {
    const tok = peek();
    if (tok.kind !== kind || (value !== undefined && tok.value !== value)) {
      throw new GraphqlSyntaxError(
        `Expected ${value ?? kind} but found "${tok.value || tok.kind}" at position ${tok.pos}`,
        tok.pos
      );
    }
    cursor++;
    return tok;
  }

  function skipPunct(value: string): boolean {
    const tok = peek();
    if (tok.kind === 'PUNCT' && tok.value === value) {
      cursor++;
      return true;
    }
    return false;
  }

  function parseTypeString(depth = 0): { type: string; required: boolean } {
    assertParseDepth(depth);
    let type = '';
    if (skipPunct('[')) {
      const inner = parseTypeString(depth + 1);
      expect('PUNCT', ']');
      type = `[${inner.type}]`;
    } else {
      type = expect('NAME').value;
    }
    const required = skipPunct('!');
    if (required) type += '!';
    return { type, required };
  }

  function parseValue(depth = 0): ValueNode {
    assertParseDepth(depth);
    const tok = peek();
    if (skipPunct('$')) {
      return { kind: 'Variable', name: expect('NAME').value };
    }
    if (tok.kind === 'INT') {
      consume();
      const value = Number.parseInt(tok.value, 10);
      if (!Number.isSafeInteger(value)) {
        throw new GraphqlSyntaxError(`Int literal out of safe integer range: "${tok.value}"`, tok.pos);
      }
      return { kind: 'Int', value };
    }
    if (tok.kind === 'FLOAT') {
      consume();
      const value = Number.parseFloat(tok.value);
      if (!Number.isFinite(value)) {
        throw new GraphqlSyntaxError(`Float literal out of finite range: "${tok.value}"`, tok.pos);
      }
      return { kind: 'Float', value };
    }
    if (tok.kind === 'STRING') {
      consume();
      return { kind: 'String', value: tok.value };
    }
    if (tok.kind === 'NAME') {
      consume();
      if (tok.value === 'true') return { kind: 'Boolean', value: true };
      if (tok.value === 'false') return { kind: 'Boolean', value: false };
      if (tok.value === 'null') return { kind: 'Null' };
      return { kind: 'Enum', value: tok.value };
    }
    if (skipPunct('[')) {
      const values: ValueNode[] = [];
      while (!skipPunct(']')) {
        if (peek().kind === 'EOF') throw new GraphqlSyntaxError('Unterminated list literal', tok.pos);
        values.push(parseValue(depth + 1));
      }
      return { kind: 'List', values };
    }
    if (skipPunct('{')) {
      const fields: Array<{ name: string; value: ValueNode }> = [];
      while (!skipPunct('}')) {
        if (peek().kind === 'EOF') throw new GraphqlSyntaxError('Unterminated input object', tok.pos);
        const name = expect('NAME').value;
        expect('PUNCT', ':');
        fields.push({ name, value: parseValue(depth + 1) });
      }
      return { kind: 'Object', fields };
    }
    throw new GraphqlSyntaxError(`Unexpected token "${tok.value || tok.kind}" in value`, tok.pos);
  }

  function parseArguments(depth = 0): Record<string, ValueNode> {
    assertParseDepth(depth);
    const args: Record<string, ValueNode> = {};
    if (!skipPunct('(')) return args;
    while (!skipPunct(')')) {
      if (peek().kind === 'EOF') throw new GraphqlSyntaxError('Unterminated argument list', peek().pos);
      const name = expect('NAME').value;
      expect('PUNCT', ':');
      const val = parseValue(depth + 1);
      setSafeGraphqlField(args, name, val);
    }
    return args;
  }

  function parseDirectives(depth = 0): DirectiveNode[] {
    assertParseDepth(depth);
    const dirs: DirectiveNode[] = [];
    while (skipPunct('@')) {
      const name = expect('NAME').value;
      const args = parseArguments(depth + 1);
      dirs.push({ name, args });
    }
    return dirs;
  }

  function parseSelectionSet(depth = 0): SelectionNode[] {
    assertParseDepth(depth);
    expect('PUNCT', '{');
    const selections: SelectionNode[] = [];
    while (!skipPunct('}')) {
      const tok = peek();
      if (tok.kind === 'EOF') {
        throw new GraphqlSyntaxError('Unterminated selection set', tok.pos);
      }
      if (tok.kind === 'SPREAD') {
        consume();
        if (peek().kind === 'NAME' && peek().value === 'on') {
          consume();
          const typeCondition = expect('NAME').value;
          const directives = parseDirectives(depth + 1);
          const selectionSet = parseSelectionSet(depth + 1);
          selections.push({
            kind: 'InlineFragment',
            typeCondition,
            directives,
            selectionSet,
          });
        } else if (peek().kind === 'PUNCT' && (peek().value === '{' || peek().value === '@')) {
          const directives = parseDirectives(depth + 1);
          const selectionSet = parseSelectionSet(depth + 1);
          selections.push({
            kind: 'InlineFragment',
            directives,
            selectionSet,
          });
        } else {
          const name = expect('NAME').value;
          const directives = parseDirectives(depth + 1);
          selections.push({ kind: 'FragmentSpread', name, directives });
        }
        continue;
      }

      const firstName = expect('NAME').value;
      let alias: string | undefined;
      let name = firstName;
      if (skipPunct(':')) {
        alias = firstName;
        name = expect('NAME').value;
      }
      const args = parseArguments(depth + 1);
      const directives = parseDirectives(depth + 1);
      const selectionSet =
        peek().kind === 'PUNCT' && peek().value === '{' ? parseSelectionSet(depth + 1) : undefined;
      selections.push({
        kind: 'Field',
        alias,
        name,
        args,
        directives,
        selectionSet,
      });
    }
    return selections;
  }

  function parseVariableDefinitions(): VariableDefinitionNode[] {
    const vars: VariableDefinitionNode[] = [];
    if (!skipPunct('(')) return vars;
    while (!skipPunct(')')) {
      if (peek().kind === 'EOF') throw new GraphqlSyntaxError('Unterminated variable definitions', peek().pos);
      expect('PUNCT', '$');
      const name = expect('NAME').value;
      expect('PUNCT', ':');
      const { type, required } = parseTypeString(0);
      const defaultValue = skipPunct('=') ? parseValue(0) : undefined;
      vars.push({ name, type, required, defaultValue });
    }
    return vars;
  }

  const operations: OperationNode[] = [];
  const fragments = new Map<string, FragmentNode>();

  while (peek().kind !== 'EOF') {
    const tok = peek();
    if (tok.kind === 'PUNCT' && tok.value === '{') {
      operations.push({
        operation: 'query',
        variables: [],
        directives: [],
        selectionSet: parseSelectionSet(),
      });
      continue;
    }
    if (tok.kind === 'NAME' && tok.value === 'fragment') {
      consume();
      const name = expect('NAME').value;
      const onTok = expect('NAME');
      if (onTok.value !== 'on') {
        throw new GraphqlSyntaxError(`Expected "on" in fragment "${name}"`, onTok.pos);
      }
      const typeCondition = expect('NAME').value;
      parseDirectives();
      const selectionSet = parseSelectionSet();
      fragments.set(name, { name, typeCondition, selectionSet });
      continue;
    }
    if (tok.kind === 'NAME' && (tok.value === 'query' || tok.value === 'mutation')) {
      const op = consume().value as 'query' | 'mutation';
      const name = peek().kind === 'NAME' ? consume().value : undefined;
      const variables = parseVariableDefinitions();
      const directives = parseDirectives();
      const selectionSet = parseSelectionSet();
      operations.push({ operation: op, name, variables, directives, selectionSet });
      continue;
    }
    throw new GraphqlSyntaxError(
      `Unexpected top-level token "${tok.value || tok.kind}" at position ${tok.pos}`,
      tok.pos
    );
  }

  if (operations.length === 0) {
    throw new GraphqlSyntaxError('GraphQL document does not contain an executable operation', 0);
  }

  return { operations, fragments };
}

// ---------------------------------------------------------------------------
// Query Depth, Complexity, Value Resolution & Execution
// ---------------------------------------------------------------------------

function resolveAstValue(node: ValueNode, variables: Record<string, unknown>): unknown {
  switch (node.kind) {
    case 'Variable':
      return !UNSAFE_GRAPHQL_KEYS.has(node.name) && own.call(variables, node.name)
        ? variables[node.name]
        : undefined;
    case 'Int':
    case 'Float':
    case 'String':
    case 'Boolean':
    case 'Enum':
      return node.value;
    case 'Null':
      return null;
    case 'List':
      return node.values.map((v) => resolveAstValue(v, variables));
    case 'Object': {
      const out: Record<string, unknown> = {};
      for (const f of node.fields) {
        setSafeGraphqlField(out, f.name, resolveAstValue(f.value, variables));
      }
      return out;
    }
  }
}

function shouldIncludeByDirectives(
  directives: DirectiveNode[],
  variables: Record<string, unknown>
): boolean {
  for (const dir of directives) {
    if (dir.name === 'skip' && dir.args.if) {
      if (Boolean(resolveAstValue(dir.args.if, variables))) return false;
    }
    if (dir.name === 'include' && dir.args.if) {
      if (!Boolean(resolveAstValue(dir.args.if, variables))) return false;
    }
  }
  return true;
}

function stripTypeWrappers(typeStr: string): { namedType: string; isList: boolean; nonNull: boolean } {
  let nonNull = false;
  let cur = typeof typeStr === 'string' ? typeStr.trim() : '';
  if (cur.endsWith('!')) {
    nonNull = true;
    cur = cur.slice(0, -1);
  }
  let isList = false;
  if (cur.startsWith('[') && cur.endsWith(']')) {
    isList = true;
    cur = cur.slice(1, -1).replace(/!$/, '');
  }
  return { namedType: cur, isList, nonNull };
}

function measureSelectionDepthAndComplexity(
  selections: SelectionNode[],
  fragments: Map<string, FragmentNode>,
  depth = 1,
  visitedFragments = new Set<string>(),
  maxComplexity = Infinity,
  budget: { complexity: number; visits: number } = { complexity: 0, visits: 0 }
): { depth: number; complexity: number } {
  let maxDepth = depth;
  const maxVisits = Number.isFinite(maxComplexity) ? Math.max(maxComplexity * 8, 2000) : Infinity;

  for (const sel of selections) {
    budget.visits += 1;
    if (budget.visits > maxVisits) {
      throw new GraphqlExecutionError(
        `GraphQL query complexity exceeds max allowed ${maxComplexity}`,
        'MAX_COMPLEXITY_EXCEEDED'
      );
    }

    if (sel.kind === 'FragmentSpread') {
      if (visitedFragments.has(sel.name)) {
        throw new GraphqlExecutionError(
          `Circular fragment spread detected: "${sel.name}"`,
          'CIRCULAR_FRAGMENT'
        );
      }
      const frag = fragments.get(sel.name);
      if (frag) {
        const nextVisited = new Set(visitedFragments);
        nextVisited.add(sel.name);
        const sub = measureSelectionDepthAndComplexity(
          frag.selectionSet,
          fragments,
          depth,
          nextVisited,
          maxComplexity,
          budget
        );
        maxDepth = Math.max(maxDepth, sub.depth);
      }
      continue;
    }

    if (sel.kind === 'InlineFragment') {
      const sub = measureSelectionDepthAndComplexity(
        sel.selectionSet,
        fragments,
        depth,
        visitedFragments,
        maxComplexity,
        budget
      );
      maxDepth = Math.max(maxDepth, sub.depth);
      continue;
    }

    budget.complexity += 1;
    if (budget.complexity > maxComplexity) {
      throw new GraphqlExecutionError(
        `GraphQL query complexity ${budget.complexity} exceeds max allowed ${maxComplexity}`,
        'MAX_COMPLEXITY_EXCEEDED'
      );
    }
    if (sel.selectionSet && sel.selectionSet.length > 0) {
      const sub = measureSelectionDepthAndComplexity(
        sel.selectionSet,
        fragments,
        depth + 1,
        visitedFragments,
        maxComplexity,
        budget
      );
      maxDepth = Math.max(maxDepth, sub.depth);
    }
  }

  return { depth: maxDepth, complexity: budget.complexity };
}

function buildIntrospectionObject(
  schema: CompiledGraphqlSchema<any>,
  typeName: string
): Record<string, unknown> | null {
  if (typeName === 'String' || typeName === 'Int' || typeName === 'Float' || typeName === 'Boolean' || typeName === 'ID' || typeName === 'JSON') {
    return { kind: 'SCALAR', name: typeName, description: `Built-in ${typeName} scalar`, fields: null, enumValues: null };
  }
  const en = schema.enums.get(typeName);
  if (en) {
    return {
      kind: 'ENUM',
      name: en.name,
      description: en.description ?? null,
      fields: null,
      enumValues: (Array.isArray(en.values) ? en.values : []).map((v) => ({ name: v })),
    };
  }
  const obj = schema.types.get(typeName);
  if (obj) {
    return {
      kind: 'OBJECT',
      name: obj.name,
      description: obj.description ?? null,
      enumValues: null,
      fields: Object.entries(isPlainObject(obj.fields) ? obj.fields : {})
        .filter((entry): entry is [string, GraphqlFieldDefinition<any, any>] => isPlainObject(entry[1]))
        .map(([fieldName, def]) => {
          const { namedType, isList, nonNull } = stripTypeWrappers(def.type);
          return {
            name: fieldName,
            description: def.description ?? null,
            args: Object.entries(isPlainObject(def.args) ? def.args : {})
              .filter((argEntry): argEntry is [string, GraphqlArgumentSpec] => isPlainObject(argEntry[1]))
              .map(([argName, argDef]) => ({
                name: argName,
                type: { name: stripTypeWrappers(argDef.type).namedType, kind: 'SCALAR' },
              })),
          type: {
            name: isList ? null : namedType,
            kind: nonNull ? 'NON_NULL' : isList ? 'LIST' : 'OBJECT',
            ofType: {
              name: namedType,
              kind: schema.types.has(namedType)
                ? 'OBJECT'
                : schema.enums.has(namedType)
                  ? 'ENUM'
                  : 'SCALAR',
            },
          },
        };
      }),
    };
  }
  return null;
}

export async function executeGraphql<TContext = Record<string, unknown>>(options: {
  schema: CompiledGraphqlSchema<TContext>;
  source: string;
  variableValues?: Record<string, unknown>;
  operationName?: string;
  contextValue?: TContext;
  maxDepth?: number;
  maxComplexity?: number;
  exposeErrors?: boolean;
}): Promise<GraphqlExecutionResult> {
  if (!isPlainObject(options) || !isPlainObject(options.schema) || !isPlainObject(options.schema.query)) {
    return {
      data: null,
      errors: [
        {
          message: 'Invalid GraphQL execution request or schema',
          extensions: { code: 'INVALID_REQUEST' },
        },
      ],
    };
  }
  const exposeErrors = options.exposeErrors !== false;
  const start = performance.now();
  const errors: GraphqlFormattedError[] = [];

  let doc: ParsedGraphqlDocument;
  try {
    doc = parseGraphqlDocument(options.source);
  } catch (err) {
    return {
      data: null,
      errors: [
        {
          message: err instanceof Error ? err.message : 'Invalid GraphQL syntax',
          extensions: { code: 'GRAPHQL_SYNTAX_ERROR' },
        },
      ],
    };
  }

  if (
    options.operationName !== undefined &&
    options.operationName !== null &&
    typeof options.operationName !== 'string'
  ) {
    return {
      data: null,
      errors: [
        {
          message: 'GraphQL operationName must be a string',
          extensions: { code: 'UNKNOWN_OPERATION' },
        },
      ],
    };
  }

  let operation: OperationNode | undefined;
  if (options.operationName) {
    operation = doc.operations.find((op) => op.name === options.operationName);
    if (!operation) {
      return {
        data: null,
        errors: [
          {
            message: `Unknown operation "${options.operationName}"`,
            extensions: { code: 'UNKNOWN_OPERATION' },
          },
        ],
      };
    }
  } else if (doc.operations.length > 1) {
    return {
      data: null,
      errors: [
        {
          message: 'Must provide operationName when document defines multiple operations',
          extensions: { code: 'AMBIGUOUS_OPERATION' },
        },
      ],
    };
  } else {
    operation = doc.operations[0];
  }

  const maxDepth = normalizePositiveLimit(options.maxDepth, 8);
  const maxComplexity = normalizePositiveLimit(options.maxComplexity, 250);
  let metrics: { depth: number; complexity: number };
  try {
    metrics = measureSelectionDepthAndComplexity(
      operation.selectionSet,
      doc.fragments,
      1,
      new Set<string>(),
      maxComplexity
    );
  } catch (err) {
    return {
      data: null,
      errors: [
        {
          message: err instanceof Error ? err.message : 'Invalid query structure',
          extensions: { code: err instanceof GraphqlExecutionError ? err.code : 'QUERY_VALIDATION_ERROR' },
        },
      ],
    };
  }

  if (metrics.depth > maxDepth) {
    return {
      data: null,
      errors: [
        {
          message: `GraphQL query depth ${metrics.depth} exceeds max allowed depth ${maxDepth}`,
          extensions: { code: 'MAX_DEPTH_EXCEEDED', depth: metrics.depth, maxDepth },
        },
      ],
    };
  }
  if (metrics.complexity > maxComplexity) {
    return {
      data: null,
      errors: [
        {
          message: `GraphQL query complexity ${metrics.complexity} exceeds max allowed ${maxComplexity}`,
          extensions: { code: 'MAX_COMPLEXITY_EXCEEDED', complexity: metrics.complexity, maxComplexity },
        },
      ],
    };
  }

  // Coerce variables + apply default values
  let supplied: Record<string, unknown>;
  try {
    if (
      options.variableValues !== undefined &&
      options.variableValues !== null &&
      !isPlainObject(options.variableValues)
    ) {
      throw new GraphqlExecutionError('GraphQL variables must be a plain object', 'BAD_USER_INPUT');
    }
    supplied = sanitizeGraphqlInput(options.variableValues ?? {});
  } catch (err) {
    return {
      data: null,
      errors: [
        {
          message: err instanceof Error ? err.message : 'Invalid GraphQL variables',
          extensions: {
            code: err instanceof GraphqlExecutionError ? err.code : 'BAD_USER_INPUT',
          },
        },
      ],
    };
  }
  const coercedVars: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(supplied)) {
    setSafeGraphqlField(coercedVars, k, v);
  }
  for (const varDef of operation.variables) {
    if (UNSAFE_GRAPHQL_KEYS.has(varDef.name)) {
      return {
        data: null,
        errors: [
          {
            message: `Invalid variable name "$${varDef.name}"`,
            extensions: { code: 'BAD_USER_INPUT', variable: varDef.name },
          },
        ],
      };
    }
    const hasVar = own.call(coercedVars, varDef.name);
    if ((!hasVar || coercedVars[varDef.name] === undefined) && varDef.defaultValue !== undefined) {
      setSafeGraphqlField(coercedVars, varDef.name, resolveAstValue(varDef.defaultValue, coercedVars));
    }
    const resolvedVar = own.call(coercedVars, varDef.name)
      ? coercedVars[varDef.name]
      : undefined;
    if (varDef.required && (resolvedVar === undefined || resolvedVar === null)) {
      return {
        data: null,
        errors: [
          {
            message: `Variable "$${varDef.name}" of required type "${varDef.type}" was not provided`,
            extensions: { code: 'BAD_USER_INPUT', variable: varDef.name },
          },
        ],
      };
    }
  }

  const rootObject =
    operation.operation === 'mutation' ? options.schema.mutation : options.schema.query;

  if (!rootObject) {
    return {
      data: null,
      errors: [
        {
          message: `Schema does not support "${operation.operation}" operations`,
          extensions: { code: 'UNSUPPORTED_OPERATION' },
        },
      ],
    };
  }

  const ctx = (options.contextValue ?? {}) as TContext;

  function collectFields(
    objectTypeName: string,
    selections: SelectionNode[],
    visitedFragments = new Set<string>()
  ): Array<Extract<SelectionNode, { kind: 'Field' }>> {
    const out: Array<Extract<SelectionNode, { kind: 'Field' }>> = [];
    for (const sel of selections) {
      if (!shouldIncludeByDirectives(sel.directives, coercedVars)) continue;
      if (sel.kind === 'Field') {
        out.push(sel);
      } else if (sel.kind === 'FragmentSpread') {
        if (visitedFragments.has(sel.name)) continue;
        const frag = doc.fragments.get(sel.name);
        if (
          frag &&
          (objectTypeName === '' ||
            frag.typeCondition === objectTypeName ||
            objectTypeName === 'Query')
        ) {
          const nextVisited = new Set(visitedFragments);
          nextVisited.add(sel.name);
          for (const field of collectFields(objectTypeName, frag.selectionSet, nextVisited)) {
            out.push(field);
          }
        }
      } else if (sel.kind === 'InlineFragment') {
        if (!sel.typeCondition || objectTypeName === '' || sel.typeCondition === objectTypeName) {
          for (const field of collectFields(objectTypeName, sel.selectionSet, visitedFragments)) {
            out.push(field);
          }
        }
      }
    }
    return out;
  }

  async function completeValue(
    typeStr: string,
    rawValue: unknown,
    selectionSet: SelectionNode[] | undefined,
    path: Array<string | number>
  ): Promise<unknown> {
    if (rawValue === null || rawValue === undefined) {
      return null;
    }
    const { namedType, isList } = stripTypeWrappers(typeStr);
    if (isList) {
      if (!Array.isArray(rawValue)) return [];
      return Promise.all(
        rawValue.map((item, idx) =>
          completeValue(namedType, item, selectionSet, [...path, idx])
        )
      );
    }

    if (
      namedType === 'String' ||
      namedType === 'ID' ||
      namedType === 'Int' ||
      namedType === 'Float' ||
      namedType === 'Boolean' ||
      options.schema.enums.has(namedType)
    ) {
      return rawValue;
    }

    if (namedType === 'JSON') {
      const checkJsonAcyclic = (val: unknown, depth = 0, ancestors = new WeakSet<object>()): void => {
        if (val === null || typeof val !== 'object') return;
        if (depth > 64) {
          throw new GraphqlExecutionError(
            'GraphQL JSON scalar exceeded maximum nesting depth (64)',
            'MAX_PROJECTION_DEPTH'
          );
        }
        if (ancestors.has(val)) {
          throw new GraphqlExecutionError(
            'Circular object reference detected in GraphQL JSON value',
            'CIRCULAR_REFERENCE'
          );
        }
        ancestors.add(val);
        try {
          if (Array.isArray(val)) {
            for (const item of val) checkJsonAcyclic(item, depth + 1, ancestors);
          } else {
            for (const v of Object.values(val as Record<string, unknown>)) {
              checkJsonAcyclic(v, depth + 1, ancestors);
            }
          }
        } finally {
          ancestors.delete(val);
        }
      };
      checkJsonAcyclic(rawValue);
      return rawValue;
    }

    const objType = options.schema.types.get(namedType);
    if (selectionSet && selectionSet.length > 0) {
      if (objType) {
        return executeSelectionSet(objType, rawValue, selectionSet, path, false);
      }
      if (typeof rawValue === 'object' && rawValue !== null && !Array.isArray(rawValue)) {
        return projectPlainObject(rawValue as Record<string, unknown>, selectionSet);
      }
    }
    return rawValue;
  }

  function projectPlainObject(
    record: Record<string, unknown>,
    selections: SelectionNode[],
    depth = 0,
    ancestors = new WeakSet<object>()
  ): Record<string, unknown> {
    if (depth > 64) {
      throw new GraphqlExecutionError(
        'GraphQL object projection exceeded maximum nesting depth (64)',
        'MAX_PROJECTION_DEPTH'
      );
    }
    if (ancestors.has(record)) {
      throw new GraphqlExecutionError(
        'Circular object reference detected during GraphQL object projection',
        'CIRCULAR_REFERENCE'
      );
    }
    ancestors.add(record);
    const out: Record<string, unknown> = {};
    try {
      for (const sel of collectFields('', selections)) {
        const responseKey = sel.alias ?? sel.name;
        if (UNSAFE_GRAPHQL_KEYS.has(responseKey)) continue;
        const val =
          !UNSAFE_GRAPHQL_KEYS.has(sel.name) && own.call(record, sel.name)
            ? record[sel.name]
            : undefined;
        if (val && typeof val === 'object' && !Array.isArray(val) && sel.selectionSet) {
          setSafeGraphqlField(
            out,
            responseKey,
            projectPlainObject(val as Record<string, unknown>, sel.selectionSet, depth + 1, ancestors)
          );
        } else if (Array.isArray(val) && sel.selectionSet) {
          if (ancestors.has(val)) {
            throw new GraphqlExecutionError(
              'Circular array reference detected during GraphQL object projection',
              'CIRCULAR_REFERENCE'
            );
          }
          ancestors.add(val);
          try {
            setSafeGraphqlField(
              out,
              responseKey,
              val.map((item) =>
                item && typeof item === 'object' && !Array.isArray(item)
                  ? projectPlainObject(
                      item as Record<string, unknown>,
                      sel.selectionSet!,
                      depth + 1,
                      ancestors
                    )
                  : item
              )
            );
          } finally {
            ancestors.delete(val);
          }
        } else {
          setSafeGraphqlField(out, responseKey, val ?? null);
        }
      }
      return out;
    } finally {
      ancestors.delete(record);
    }
  }

  async function executeField(
    objectType: GraphqlObjectType<any, TContext>,
    source: any,
    fieldNode: Extract<SelectionNode, { kind: 'Field' }>,
    path: Array<string | number>
  ): Promise<unknown> {
    if (fieldNode.name === '__typename') {
      return objectType.name;
    }

    if (objectType.name === 'Query' && fieldNode.name === '__schema') {
      const schemaTypeNames = Array.from(
        new Set([
          ...options.schema.types.keys(),
          ...options.schema.enums.keys(),
        ])
      );
      const schemaObj = {
        queryType: { name: 'Query' },
        mutationType: options.schema.mutation ? { name: 'Mutation' } : null,
        types: schemaTypeNames
          .map((t) => buildIntrospectionObject(options.schema, t))
          .filter(Boolean),
        directives: [
          { name: 'include', locations: ['FIELD', 'FRAGMENT_SPREAD', 'INLINE_FRAGMENT'] },
          { name: 'skip', locations: ['FIELD', 'FRAGMENT_SPREAD', 'INLINE_FRAGMENT'] },
        ],
      };
      return fieldNode.selectionSet
        ? projectPlainObject(schemaObj, fieldNode.selectionSet)
        : schemaObj;
    }

    if (objectType.name === 'Query' && fieldNode.name === '__type') {
      const rawName = fieldNode.args.name ? resolveAstValue(fieldNode.args.name, coercedVars) : '';
      const nameArg = typeof rawName === 'string' ? rawName : '';
      const info = buildIntrospectionObject(options.schema, nameArg);
      if (!info) return null;
      return fieldNode.selectionSet ? projectPlainObject(info, fieldNode.selectionSet) : info;
    }

    const fieldDef =
      !UNSAFE_GRAPHQL_KEYS.has(fieldNode.name) && own.call(objectType.fields, fieldNode.name)
        ? objectType.fields[fieldNode.name]
        : undefined;
    if (!fieldDef) {
      throw new GraphqlExecutionError(
        `Cannot query field "${fieldNode.name}" on type "${objectType.name}"`,
        'UNKNOWN_FIELD'
      );
    }

    const resolvedArgs: Record<string, unknown> = {};
    if (fieldDef.args) {
      for (const [argName, spec] of Object.entries(fieldDef.args)) {
        if (spec.defaultValue !== undefined) {
          setSafeGraphqlField(resolvedArgs, argName, spec.defaultValue);
        }
      }
    }
    for (const [argName, valNode] of Object.entries(fieldNode.args)) {
      const resolved = resolveAstValue(valNode, coercedVars);
      if (resolved !== undefined) {
        setSafeGraphqlField(resolvedArgs, argName, sanitizeGraphqlInput(resolved));
      }
    }

    const raw = fieldDef.resolve
      ? await fieldDef.resolve(source, resolvedArgs, ctx, {
          fieldName: fieldNode.name,
          parentType: objectType.name,
          path,
          variableValues: coercedVars,
        })
      : source && typeof source === 'object' && own.call(source, fieldNode.name)
        ? source[fieldNode.name]
        : undefined;

    return completeValue(fieldDef.type, raw, fieldNode.selectionSet, path);
  }

  async function executeSelectionSet(
    objectType: GraphqlObjectType<any, TContext>,
    source: any,
    selections: SelectionNode[],
    path: Array<string | number>,
    serial: boolean
  ): Promise<Record<string, unknown>> {
    const fields = collectFields(objectType.name, selections);
    const result: Record<string, unknown> = {};

    const runField = async (f: Extract<SelectionNode, { kind: 'Field' }>) => {
      const responseKey = f.alias ?? f.name;
      if (UNSAFE_GRAPHQL_KEYS.has(responseKey)) return;
      const fieldPath = [...path, responseKey];
      try {
        setSafeGraphqlField(result, responseKey, await executeField(objectType, source, f, fieldPath));
      } catch (err) {
        const isKnownGraphqlErr = err instanceof GraphqlExecutionError;
        errors.push({
          message: isKnownGraphqlErr
            ? err.message
            : exposeErrors && err instanceof Error
              ? err.message
              : 'GraphQL field execution error',
          path: fieldPath,
          extensions: {
            code: isKnownGraphqlErr ? err.code : 'RESOLVER_ERROR',
          },
        });
        setSafeGraphqlField(result, responseKey, null);
      }
    };

    if (serial) {
      for (const f of fields) {
        await runField(f);
      }
    } else {
      await Promise.all(fields.map(runField));
    }

    return result;
  }

  const data = await executeSelectionSet(
    rootObject,
    undefined,
    operation.selectionSet,
    [],
    operation.operation === 'mutation'
  );

  return {
    data,
    ...(errors.length > 0 ? { errors } : {}),
    extensions: {
      durationMs: Number((performance.now() - start).toFixed(2)),
      depth: metrics.depth,
      complexity: metrics.complexity,
      operationType: operation.operation,
    },
  };
}

// ---------------------------------------------------------------------------
// Portable Web Fetch GraphQL Endpoint Handler
// ---------------------------------------------------------------------------

export interface CreateGraphqlHandlerOptions<TContext = Record<string, unknown>> {
  schema: CompiledGraphqlSchema<TContext>;
  createContext?: (request: Request) => TContext | Promise<TContext>;
  maxDepth?: number;
  maxComplexity?: number;
  maxBodyBytes?: number;
  exposeErrors?: boolean;
}

async function readBoundedGraphqlText(
  request: Request,
  maxBytes: number
): Promise<{ tooLarge: true; text: '' } | { tooLarge: false; text: string }> {
  if (isContentLengthExceeded(request.headers.get('content-length'), maxBytes)) {
    return { tooLarge: true, text: '' };
  }
  if (!request.body) {
    return { tooLarge: false, text: '' };
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { tooLarge: true, text: '' };
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Reader already released/cancelled
    }
  }
  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { tooLarge: false, text: utf8Dec.decode(out) };
}

export function createGraphqlHandler<TContext = Record<string, unknown>>(
  options: CreateGraphqlHandlerOptions<TContext>
): (request: Request) => Promise<Response> {
  if (!isPlainObject(options) || !isPlainObject(options.schema)) {
    throw new TypeError('createGraphqlHandler requires a plain options object with a valid schema');
  }
  const maxBodyBytes = options.maxBodyBytes ?? 1_048_576;
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1) {
    throw new RangeError('maxBodyBytes must be a positive safe integer');
  }

  return async (request: Request): Promise<Response> => {
    const method = typeof request?.method === 'string' ? request.method.toUpperCase() : '';
    let query = '';
    let variableValues: Record<string, unknown> | undefined;
    let operationName: string | undefined;

    try {
      if (method === 'GET') {
        const url = new URL(request.url, 'http://localhost');
        query = url.searchParams.get('query') ?? '';
        operationName = url.searchParams.get('operationName') ?? undefined;
        const rawVars = url.searchParams.get('variables');
        if (rawVars !== null && rawVars.trim() !== '') {
          if (utf8.encode(rawVars).byteLength > maxBodyBytes) {
            return new Response(
              JSON.stringify({ errors: [{ message: 'GraphQL variables payload too large' }] }),
              {
                status: 413,
                headers: { 'content-type': 'application/json; charset=utf-8' },
              }
            );
          }
          const parsedVars = JSON.parse(rawVars) as unknown;
          if (parsedVars !== null) {
            if (!isPlainObject(parsedVars)) {
              throw new Error('GraphQL variables must be a JSON object');
            }
            variableValues = sanitizeGraphqlInput(parsedVars);
          }
        }
      } else if (method === 'POST') {
        const ct = request.headers.get('content-type') ?? '';
        const body = await readBoundedGraphqlText(request, maxBodyBytes);
        if (body.tooLarge) {
          return new Response(
            JSON.stringify({ errors: [{ message: 'GraphQL request body too large' }] }),
            {
              status: 413,
              headers: { 'content-type': 'application/json; charset=utf-8' },
            }
          );
        }
        const text = body.text;
        const mediaType = ct.split(';')[0].trim().toLowerCase();
        if (mediaType === 'application/graphql') {
          query = text;
        } else {
          const rawParsed = JSON.parse(text || '{}') as unknown;
          if (!isPlainObject(rawParsed)) {
            throw new Error('GraphQL JSON body must be an object');
          }
          const parsed = sanitizeGraphqlInput(rawParsed) as {
            query?: unknown;
            variables?: unknown;
            operationName?: unknown;
          };
          query = typeof parsed.query === 'string' ? parsed.query : '';
          if (parsed.variables !== undefined && parsed.variables !== null) {
            if (!isPlainObject(parsed.variables)) {
              throw new Error('GraphQL variables must be a JSON object');
            }
            variableValues = parsed.variables;
          }
          if (
            parsed.operationName !== undefined &&
            parsed.operationName !== null &&
            typeof parsed.operationName !== 'string'
          ) {
            throw new Error('GraphQL operationName must be a string');
          }
          operationName =
            typeof parsed.operationName === 'string' ? parsed.operationName : undefined;
        }
      } else {
        return new Response(JSON.stringify({ errors: [{ message: `Method ${method} not allowed` }] }), {
          status: 405,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            allow: 'GET, POST',
          },
        });
      }
    } catch {
      return new Response(
        JSON.stringify({ errors: [{ message: 'Invalid GraphQL HTTP payload' }] }),
        {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        }
      );
    }

    if (!query.trim()) {
      return new Response(
        JSON.stringify({ errors: [{ message: 'Missing GraphQL query string' }] }),
        {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        }
      );
    }

    let contextValue: TContext;
    try {
      contextValue = options.createContext
        ? await options.createContext(request)
        : ({} as TContext);
    } catch (err) {
      return new Response(
        JSON.stringify({
          errors: [
            {
              message:
                options.exposeErrors && err instanceof Error
                  ? err.message
                  : 'GraphQL context initialization failed',
            },
          ],
        }),
        {
          status: 500,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        }
      );
    }

    if (method === 'GET') {
      try {
        const parsedDoc = parseGraphqlDocument(query);
        const targetOp = operationName
          ? parsedDoc.operations.find((op) => op.name === operationName)
          : parsedDoc.operations.length === 1
            ? parsedDoc.operations[0]
            : undefined;
        if (targetOp?.operation === 'mutation') {
          return new Response(
            JSON.stringify({
              errors: [
                {
                  message: 'GraphQL mutations are not allowed over HTTP GET',
                  extensions: { code: 'METHOD_NOT_ALLOWED' },
                },
              ],
            }),
            {
              status: 405,
              headers: {
                'content-type': 'application/json; charset=utf-8',
                allow: 'POST',
                'cache-control': 'no-store',
              },
            }
          );
        }
      } catch {
        // Syntax errors handled consistently by executeGraphql below
      }
    }

    const result = await executeGraphql({
      schema: options.schema,
      source: query,
      variableValues,
      operationName,
      contextValue,
      maxDepth: options.maxDepth,
      maxComplexity: options.maxComplexity,
      exposeErrors: options.exposeErrors ?? false,
    });

    const isSyntaxError = result.errors?.some(
      (e) => e.extensions?.code === 'GRAPHQL_SYNTAX_ERROR'
    );

    let serialized: string;
    try {
      serialized = JSON.stringify(result);
    } catch {
      return new Response(
        JSON.stringify({
          errors: [{ message: 'Failed to serialize GraphQL response' }],
        }),
        {
          status: 500,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          },
        }
      );
    }

    return new Response(serialized, {
      status: isSyntaxError ? 400 : 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  };
}
