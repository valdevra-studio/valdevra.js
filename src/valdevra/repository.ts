import { UNSAFE_KEYS as UNSAFE_IDENTIFIER_NAMES } from './htmlInternals.ts';
import { bindAbortSignal, formatErrorMessage, isPlainObject as isPlainRecord, MAX_SAFE_TIMER_MS as MAX_SAFE_DB_TIMER_MS, own, setOwn, toSafeString } from './runtimeInternals.ts';
import type { Schema } from './validator.ts';
import type { DatabaseDriverAdapter, DatabaseQueryResult } from './adapters.ts';

const SAFE_SQL_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const ALLOWED_AGGREGATE_OPS = new Set<string>(['count', 'sum', 'avg', 'min', 'max']);

function assertPlainRecord(value: unknown, label: string, repoErr = false): Record<string, unknown> {
  if (!isPlainRecord(value)) {
    const msg = `${label} must be a plain object`;
    throw repoErr ? new ValdevraRepositoryError('INVALID_QUERY', msg) : new Error(msg);
  }
  return value;
}

function assertAggregateOp(fn: unknown, repoErr = false): AggregateOp {
  if (typeof fn !== 'string' || !ALLOWED_AGGREGATE_OPS.has(fn)) {
    const msg = `Invalid aggregate operation: "${toSafeString(fn)}"`;
    throw repoErr ? new ValdevraRepositoryError('INVALID_QUERY', msg) : new Error(msg);
  }
  return fn as AggregateOp;
}

function assertSafeIdentifier(identifier: string, label: string): string {
  if (typeof identifier !== 'string' || UNSAFE_IDENTIFIER_NAMES.has(identifier) || !SAFE_SQL_IDENTIFIER.test(identifier)) {
    throw new Error(`Invalid SQL ${label} identifier: "${toSafeString(identifier)}"`);
  }
  return identifier;
}

function isPrimitiveKey(raw: unknown): raw is string | number | bigint {
  const t = typeof raw;
  return t === 'string' || t === 'number' || t === 'bigint';
}

function assertPrimaryKeyString(raw: unknown, tableName: string): string {
  if (!isPrimitiveKey(raw)) {
    throw new ValdevraRepositoryError(
      'VALIDATION_ERROR',
      `Primary key for "${tableName}" must be a string, number, or bigint`
    );
  }
  return String(raw);
}

function safeSqlBound(
  value: number,
  label: string,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  repoErr = false
): number {
  const n = Math.floor(value);
  if (!Number.isSafeInteger(n) || n > max) {
    const msg = `${label} must be a finite safe integer`;
    throw repoErr ? new ValdevraRepositoryError('INVALID_QUERY', msg) : new Error(msg);
  }
  return Math.max(min, n);
}

function normalizeRepoInt(
  value: number | undefined,
  fallback: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function normalizeRepoNum(
  value: number | undefined,
  fallback: number,
  min: number,
  max = Number.MAX_VALUE
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export type SqlDialect = 'postgres' | 'sqlite';

export type WhereOperator<TVal> = {
  eq?: TVal;
  neq?: TVal;
  gt?: TVal;
  gte?: TVal;
  lt?: TVal;
  lte?: TVal;
  in?: readonly TVal[];
  notIn?: readonly TVal[];
  contains?: string;
  startsWith?: string;
  endsWith?: string;
  isNull?: boolean;
};

export type WhereFilter<TRecord extends Record<string, unknown>> = {
  [K in keyof TRecord]?: TRecord[K] | WhereOperator<TRecord[K]>;
};

export interface CompiledSqlResult {
  sql: string;
  params: unknown[];
}

export type AggregateOp = 'count' | 'sum' | 'avg' | 'min' | 'max';

export interface AggregateQueryOptions<TRecord extends Record<string, unknown>> {
  table: string;
  fn: AggregateOp;
  field?: keyof TRecord & string;
  alias?: string;
  where?: WhereFilter<TRecord>;
  groupBy?: Array<keyof TRecord & string>;
  orderBy?: { field: string; direction?: 'asc' | 'desc' };
  limit?: number;
  dialect?: SqlDialect;
}

export interface CursorPaginateOptions<TRecord extends Record<string, unknown>> {
  cursor?: string | number | null;
  limit: number;
  field?: keyof TRecord & string;
  direction?: 'asc' | 'desc';
}

export interface CursorPageResult<TRecord> {
  items: TRecord[];
  nextCursor: string | number | null;
  hasMore: boolean;
  sql: string;
  params: unknown[];
  durationMs: number;
}

function placeholderFor(dialect: SqlDialect, index: number): string {
  return dialect === 'postgres' ? `$${index}` : '?';
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

const WHERE_OPERATOR_KEYS = new Set([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'notIn',
  'contains',
  'startsWith',
  'endsWith',
  'isNull',
]);

function isOperatorObject(val: unknown): val is WhereOperator<unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false;
  const keys = Object.keys(val);
  if (keys.length === 0) return false;
  return keys.every((k) => WHERE_OPERATOR_KEYS.has(k));
}

function compileWhereClause<TRecord extends Record<string, unknown>>(
  where: WhereFilter<TRecord> | undefined,
  dialect: SqlDialect,
  params: unknown[]
): string[] {
  const clauses: string[] = [];
  if (!where || typeof where !== 'object' || Array.isArray(where)) return clauses;

  for (const [rawField, rawCondition] of Object.entries(where)) {
    if (rawCondition === undefined) continue;
    const field = assertSafeIdentifier(rawField, 'column');

    if (!isOperatorObject(rawCondition)) {
      if (rawCondition === null) {
        clauses.push(`${field} IS NULL`);
      } else {
        params.push(rawCondition);
        clauses.push(`${field} = ${placeholderFor(dialect, params.length)}`);
      }
      continue;
    }

    if (rawCondition.isNull !== undefined) {
      clauses.push(rawCondition.isNull ? `${field} IS NULL` : `${field} IS NOT NULL`);
    }
    if (rawCondition.eq !== undefined) {
      if (rawCondition.eq === null) {
        clauses.push(`${field} IS NULL`);
      } else {
        params.push(rawCondition.eq);
        clauses.push(`${field} = ${placeholderFor(dialect, params.length)}`);
      }
    }
    if (rawCondition.neq !== undefined) {
      if (rawCondition.neq === null) {
        clauses.push(`${field} IS NOT NULL`);
      } else {
        params.push(rawCondition.neq);
        clauses.push(`${field} <> ${placeholderFor(dialect, params.length)}`);
      }
    }
    if (rawCondition.gt !== undefined) {
      params.push(rawCondition.gt);
      clauses.push(`${field} > ${placeholderFor(dialect, params.length)}`);
    }
    if (rawCondition.gte !== undefined) {
      params.push(rawCondition.gte);
      clauses.push(`${field} >= ${placeholderFor(dialect, params.length)}`);
    }
    if (rawCondition.lt !== undefined) {
      params.push(rawCondition.lt);
      clauses.push(`${field} < ${placeholderFor(dialect, params.length)}`);
    }
    if (rawCondition.lte !== undefined) {
      params.push(rawCondition.lte);
      clauses.push(`${field} <= ${placeholderFor(dialect, params.length)}`);
    }
    if (rawCondition.contains !== undefined) {
      if (typeof rawCondition.contains !== 'string') {
        throw new Error(`WHERE "contains" filter for "${field}" must be a string`);
      }
      params.push(`%${escapeLikePattern(rawCondition.contains)}%`);
      clauses.push(`${field} LIKE ${placeholderFor(dialect, params.length)} ESCAPE '\\'`);
    }
    if (rawCondition.startsWith !== undefined) {
      if (typeof rawCondition.startsWith !== 'string') {
        throw new Error(`WHERE "startsWith" filter for "${field}" must be a string`);
      }
      params.push(`${escapeLikePattern(rawCondition.startsWith)}%`);
      clauses.push(`${field} LIKE ${placeholderFor(dialect, params.length)} ESCAPE '\\'`);
    }
    if (rawCondition.endsWith !== undefined) {
      if (typeof rawCondition.endsWith !== 'string') {
        throw new Error(`WHERE "endsWith" filter for "${field}" must be a string`);
      }
      params.push(`%${escapeLikePattern(rawCondition.endsWith)}`);
      clauses.push(`${field} LIKE ${placeholderFor(dialect, params.length)} ESCAPE '\\'`);
    }
    if (rawCondition.in !== undefined) {
      if (!Array.isArray(rawCondition.in)) {
        throw new Error(`WHERE "in" filter for "${field}" must be an array`);
      }
      if (rawCondition.in.length === 0) {
        clauses.push('1 = 0');
      } else {
        const placeholders = rawCondition.in.map((item) => {
          params.push(item);
          return placeholderFor(dialect, params.length);
        });
        clauses.push(`${field} IN (${placeholders.join(', ')})`);
      }
    }
    if (rawCondition.notIn !== undefined) {
      if (!Array.isArray(rawCondition.notIn)) {
        throw new Error(`WHERE "notIn" filter for "${field}" must be an array`);
      }
      if (rawCondition.notIn.length === 0) {
        clauses.push('1 = 1');
      } else {
        const placeholders = rawCondition.notIn.map((item) => {
          params.push(item);
          return placeholderFor(dialect, params.length);
        });
        clauses.push(`${field} NOT IN (${placeholders.join(', ')})`);
      }
    }
  }

  return clauses;
}

export function compileSqlQuery<TRecord extends Record<string, unknown>>(options: {
  table: string;
  select?: Array<keyof TRecord & string>;
  where?: WhereFilter<TRecord>;
  orderBy?: { field: keyof TRecord & string; direction?: 'asc' | 'desc' };
  limit?: number;
  offset?: number;
  dialect?: SqlDialect;
}): CompiledSqlResult {
  assertPlainRecord(options, 'SQL query options');
  const dialect = options.dialect ?? 'postgres';
  const tableName = assertSafeIdentifier(options.table, 'table');
  const selectCols =
    Array.isArray(options.select) && options.select.length > 0
      ? options.select.map((col) => assertSafeIdentifier(col, 'column')).join(', ')
      : '*';

  const params: unknown[] = [];
  const clauses = compileWhereClause(options.where, dialect, params);

  let sql = `SELECT ${selectCols} FROM ${tableName}`;
  if (clauses.length > 0) {
    sql += ` WHERE ${clauses.join(' AND ')}`;
  }
  if (options.orderBy) {
    const orderCol = assertSafeIdentifier(options.orderBy.field, 'order column');
    const dir = options.orderBy.direction === 'desc' ? 'DESC' : 'ASC';
    sql += ` ORDER BY ${orderCol} ${dir}`;
  }
  if (options.limit !== undefined) {
    params.push(safeSqlBound(options.limit, 'Query limit'));
    sql += ` LIMIT ${placeholderFor(dialect, params.length)}`;
  }
  if (options.offset !== undefined) {
    params.push(safeSqlBound(options.offset, 'Query offset'));
    sql += ` OFFSET ${placeholderFor(dialect, params.length)}`;
  }

  return { sql, params };
}

export function compileAggregateSql<TRecord extends Record<string, unknown>>(
  options: AggregateQueryOptions<TRecord>
): CompiledSqlResult {
  assertPlainRecord(options, 'Aggregate query options');
  const dialect = options.dialect ?? 'postgres';
  const tableName = assertSafeIdentifier(options.table, 'table');
  const fn = assertAggregateOp(options.fn);
  const opSql = fn.toUpperCase();
  const alias = assertSafeIdentifier(options.alias ?? 'value', 'alias');

  let aggExpr = 'COUNT(*)';
  if (fn !== 'count') {
    if (!options.field) {
      throw new Error(`Aggregate "${opSql}" requires a target field`);
    }
    aggExpr = `${opSql}(${assertSafeIdentifier(options.field, 'aggregate column')})`;
  } else if (options.field) {
    aggExpr = `COUNT(${assertSafeIdentifier(options.field, 'aggregate column')})`;
  }

  const groupCols = (Array.isArray(options.groupBy) ? options.groupBy : []).map((col) =>
    assertSafeIdentifier(col, 'groupBy column')
  );
  const selectParts = [...groupCols, `${aggExpr} AS ${alias}`];

  const params: unknown[] = [];
  const clauses = compileWhereClause(options.where, dialect, params);

  let sql = `SELECT ${selectParts.join(', ')} FROM ${tableName}`;
  if (clauses.length > 0) {
    sql += ` WHERE ${clauses.join(' AND ')}`;
  }
  if (groupCols.length > 0) {
    sql += ` GROUP BY ${groupCols.join(', ')}`;
  }
  if (options.orderBy) {
    const orderCol = assertSafeIdentifier(options.orderBy.field, 'order column');
    const dir = options.orderBy.direction === 'desc' ? 'DESC' : 'ASC';
    sql += ` ORDER BY ${orderCol} ${dir}`;
  }
  if (options.limit !== undefined) {
    params.push(safeSqlBound(options.limit, 'Aggregate query limit'));
    sql += ` LIMIT ${placeholderFor(dialect, params.length)}`;
  }

  return { sql, params };
}

export function compileInsertSql(
  table: string,
  record: Record<string, unknown>,
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  assertPlainRecord(record, `INSERT record for "${tableName}"`);
  const keys = Object.keys(record).map((k) => assertSafeIdentifier(k, 'column'));
  if (keys.length === 0) {
    throw new Error(`Cannot compile INSERT for "${tableName}" with empty record`);
  }
  const params = keys.map((k) => record[k]);
  const placeholders = keys.map((_, idx) => placeholderFor(dialect, idx + 1));
  return {
    sql: `INSERT INTO ${tableName} (${keys.join(', ')}) VALUES (${placeholders.join(', ')})`,
    params,
  };
}

export function compileInsertManySql(
  table: string,
  records: Array<Record<string, unknown>>,
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`Cannot compile batch INSERT for "${tableName}" with empty records array`);
  }
  assertPlainRecord(records[0], `Batch INSERT record for "${tableName}"`);
  const keys = Object.keys(records[0]).map((k) => assertSafeIdentifier(k, 'column'));
  if (keys.length === 0) {
    throw new Error(`Cannot compile batch INSERT for "${tableName}" with empty record fields`);
  }
  const params: unknown[] = [];
  const tupleStrings = records.map((rec, idx) => {
    assertPlainRecord(rec, `Batch INSERT record[${idx}] for "${tableName}"`);
    const rowPlaceholders = keys.map((col) => {
      params.push(own.call(rec, col) ? rec[col] : undefined);
      return placeholderFor(dialect, params.length);
    });
    return `(${rowPlaceholders.join(', ')})`;
  });
  return {
    sql: `INSERT INTO ${tableName} (${keys.join(', ')}) VALUES ${tupleStrings.join(', ')}`,
    params,
  };
}

export function compileUpsertSql(
  table: string,
  record: Record<string, unknown>,
  conflictTarget: string | string[],
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  assertPlainRecord(record, `UPSERT record for "${tableName}"`);
  const conflictCols = (Array.isArray(conflictTarget) ? conflictTarget : [conflictTarget]).map((c) =>
    assertSafeIdentifier(c, 'conflict column')
  );
  if (conflictCols.length === 0) {
    throw new Error(`Cannot compile UPSERT for "${tableName}" without conflict target`);
  }
  const keys = Object.keys(record).map((k) => assertSafeIdentifier(k, 'column'));
  if (keys.length === 0) {
    throw new Error(`Cannot compile UPSERT for "${tableName}" with empty record`);
  }
  const params = keys.map((k) => record[k]);
  const placeholders = keys.map((_, idx) => placeholderFor(dialect, idx + 1));
  const conflictSet = new Set(conflictCols);
  const updateAssignments = keys
    .filter((k) => !conflictSet.has(k) && record[k] !== undefined)
    .map((k) => `${k} = EXCLUDED.${k}`);

  const conflictClause =
    updateAssignments.length > 0
      ? `ON CONFLICT (${conflictCols.join(', ')}) DO UPDATE SET ${updateAssignments.join(', ')}`
      : `ON CONFLICT (${conflictCols.join(', ')}) DO NOTHING`;

  return {
    sql: `INSERT INTO ${tableName} (${keys.join(', ')}) VALUES (${placeholders.join(', ')}) ${conflictClause}`,
    params,
  };
}

export function compileUpdateSql(
  table: string,
  patch: Record<string, unknown>,
  primaryKey: string,
  id: unknown,
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  const pkCol = assertSafeIdentifier(primaryKey, 'primaryKey');
  assertPlainRecord(patch, `UPDATE patch for "${tableName}"`);
  const keys = Object.keys(patch)
    .filter((k) => k !== primaryKey && patch[k] !== undefined)
    .map((k) => assertSafeIdentifier(k, 'column'));
  if (keys.length === 0) {
    throw new Error(`Cannot compile UPDATE for "${tableName}" with empty patch`);
  }
  const params: unknown[] = [];
  const assignments = keys.map((k) => {
    params.push(patch[k]);
    return `${k} = ${placeholderFor(dialect, params.length)}`;
  });
  params.push(id);
  return {
    sql: `UPDATE ${tableName} SET ${assignments.join(', ')} WHERE ${pkCol} = ${placeholderFor(dialect, params.length)}`,
    params,
  };
}

export function compileUpdateWhereSql<TRecord extends Record<string, unknown>>(
  table: string,
  patch: Record<string, unknown>,
  where: WhereFilter<TRecord> | undefined,
  primaryKey: string,
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  assertPlainRecord(patch, `UPDATE patch for "${tableName}"`);
  const keys = Object.keys(patch)
    .filter((k) => k !== primaryKey && patch[k] !== undefined)
    .map((k) => assertSafeIdentifier(k, 'column'));
  if (keys.length === 0) {
    throw new Error(`Cannot compile UPDATE for "${tableName}" with empty patch`);
  }
  const params: unknown[] = [];
  const assignments = keys.map((k) => {
    params.push(patch[k]);
    return `${k} = ${placeholderFor(dialect, params.length)}`;
  });
  const clauses = compileWhereClause(where, dialect, params);
  let sql = `UPDATE ${tableName} SET ${assignments.join(', ')}`;
  if (clauses.length > 0) {
    sql += ` WHERE ${clauses.join(' AND ')}`;
  }
  return { sql, params };
}

export function compileDeleteSql(
  table: string,
  primaryKey: string,
  id: unknown,
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  const pkCol = assertSafeIdentifier(primaryKey, 'primaryKey');
  return {
    sql: `DELETE FROM ${tableName} WHERE ${pkCol} = ${placeholderFor(dialect, 1)}`,
    params: [id],
  };
}

export function compileDeleteWhereSql<TRecord extends Record<string, unknown>>(
  table: string,
  where: WhereFilter<TRecord> | undefined,
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  const params: unknown[] = [];
  const clauses = compileWhereClause(where, dialect, params);
  let sql = `DELETE FROM ${tableName}`;
  if (clauses.length > 0) {
    sql += ` WHERE ${clauses.join(' AND ')}`;
  }
  return { sql, params };
}

export interface TableDefinition<TRecord extends Record<string, unknown>> {
  name: string;
  primaryKey: keyof TRecord & string;
  schema: Schema<TRecord>;
  uniqueFields?: Array<keyof TRecord & string>;
  softDeleteField?: keyof TRecord & string;
}

export function defineTable<TRecord extends Record<string, unknown>>(
  def: TableDefinition<TRecord>
): TableDefinition<TRecord> {
  assertPlainRecord(def, 'Table definition');
  assertSafeIdentifier(def.name, 'table');
  assertSafeIdentifier(def.primaryKey, 'primaryKey');
  if (def.uniqueFields !== undefined && !Array.isArray(def.uniqueFields)) {
    throw new Error('Table definition uniqueFields must be an array');
  }
  for (const uf of def.uniqueFields ?? []) {
    assertSafeIdentifier(uf, 'uniqueField');
  }
  if (def.softDeleteField) {
    assertSafeIdentifier(def.softDeleteField, 'softDeleteField');
  }
  return def;
}

export class ValdevraRepositoryError extends Error {
  readonly code: 'VALIDATION_ERROR' | 'UNIQUE_CONFLICT' | 'NOT_FOUND' | 'INVALID_QUERY';

  constructor(
    code: 'VALIDATION_ERROR' | 'UNIQUE_CONFLICT' | 'NOT_FOUND' | 'INVALID_QUERY',
    message: string
  ) {
    super(message);
    this.name = 'ValdevraRepositoryError';
    this.code = code;
  }
}

function matchesRangeOp(actual: unknown, target: unknown, op: 'gt' | 'gte' | 'lt' | 'lte'): boolean {
  if (actual === null || actual === undefined || target === null || target === undefined) return false;
  let cmp: number;
  if (actual instanceof Date || target instanceof Date) {
    const a = actual instanceof Date ? actual.getTime() : typeof actual === 'string' ? Date.parse(actual) : Number(actual);
    const b = target instanceof Date ? target.getTime() : typeof target === 'string' ? Date.parse(target) : Number(target);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    cmp = a < b ? -1 : a > b ? 1 : 0;
  } else if (typeof actual === 'string' && typeof target === 'string') {
    cmp = actual < target ? -1 : actual > target ? 1 : 0;
  } else if (typeof actual === 'bigint' && typeof target === 'bigint') {
    cmp = actual < target ? -1 : actual > target ? 1 : 0;
  } else {
    const a = Number(actual);
    const b = Number(target);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    cmp = a < b ? -1 : a > b ? 1 : 0;
  }
  return op === 'gt' ? cmp > 0 : op === 'gte' ? cmp >= 0 : op === 'lt' ? cmp < 0 : cmp <= 0;
}

function matchesWhere<TRecord extends Record<string, unknown>>(
  row: TRecord,
  where?: WhereFilter<TRecord>
): boolean {
  if (!where || typeof where !== 'object' || Array.isArray(where)) return true;
  for (const [key, rawCond] of Object.entries(where)) {
    if (rawCond === undefined) continue;
    const actual = own.call(row, key) ? row[key] : undefined;

    if (!isOperatorObject(rawCond)) {
      if (rawCond === null) {
        if (actual !== null && actual !== undefined) return false;
      } else if (!Object.is(actual, rawCond)) {
        return false;
      }
      continue;
    }

    if (rawCond.isNull !== undefined) {
      const missing = actual === null || actual === undefined;
      if (rawCond.isNull !== missing) return false;
    }
    if (rawCond.eq !== undefined && !Object.is(actual, rawCond.eq)) return false;
    if (rawCond.neq !== undefined && Object.is(actual, rawCond.neq)) return false;
    if (rawCond.gt !== undefined && !matchesRangeOp(actual, rawCond.gt, 'gt')) return false;
    if (rawCond.gte !== undefined && !matchesRangeOp(actual, rawCond.gte, 'gte')) return false;
    if (rawCond.lt !== undefined && !matchesRangeOp(actual, rawCond.lt, 'lt')) return false;
    if (rawCond.lte !== undefined && !matchesRangeOp(actual, rawCond.lte, 'lte')) return false;
    if (rawCond.in !== undefined && (!Array.isArray(rawCond.in) || !rawCond.in.includes(actual))) return false;
    if (rawCond.notIn !== undefined && (!Array.isArray(rawCond.notIn) || rawCond.notIn.includes(actual))) return false;
    if (
      rawCond.contains !== undefined &&
      (typeof rawCond.contains !== 'string' ||
        !toSafeString(actual ?? '')
          .toLowerCase()
          .includes(rawCond.contains.toLowerCase()))
    ) {
      return false;
    }
    if (
      rawCond.startsWith !== undefined &&
      (typeof rawCond.startsWith !== 'string' ||
        !toSafeString(actual ?? '')
          .toLowerCase()
          .startsWith(rawCond.startsWith.toLowerCase()))
    ) {
      return false;
    }
    if (
      rawCond.endsWith !== undefined &&
      (typeof rawCond.endsWith !== 'string' ||
        !toSafeString(actual ?? '')
          .toLowerCase()
          .endsWith(rawCond.endsWith.toLowerCase()))
    ) {
      return false;
    }
  }
  return true;
}

export interface QueryExecutionResult<TRecord> {
  rows: TRecord[];
  totalCount: number;
  sql: string;
  params: unknown[];
  durationMs: number;
}

function compareFieldValues(av: unknown, bv: unknown, direction: 'asc' | 'desc'): number {
  const mult = direction === 'desc' ? -1 : 1;
  if (av instanceof Date && bv instanceof Date) {
    const at = av.getTime();
    const bt = bv.getTime();
    const aInvalid = Number.isNaN(at);
    const bInvalid = Number.isNaN(bt);
    if (aInvalid || bInvalid) {
      return (aInvalid === bInvalid ? 0 : aInvalid ? 1 : -1) * mult;
    }
    return (at < bt ? -1 : at > bt ? 1 : 0) * mult;
  }
  if (typeof av === 'number' && typeof bv === 'number') {
    const aInvalid = Number.isNaN(av);
    const bInvalid = Number.isNaN(bv);
    if (aInvalid || bInvalid) {
      return (aInvalid === bInvalid ? 0 : aInvalid ? 1 : -1) * mult;
    }
    return (av < bv ? -1 : av > bv ? 1 : 0) * mult;
  }
  if (typeof av === 'bigint' && typeof bv === 'bigint') {
    return (av < bv ? -1 : av > bv ? 1 : 0) * mult;
  }
  const sa = toSafeString(av ?? '');
  const sb = toSafeString(bv ?? '');
  return (sa < sb ? -1 : sa > sb ? 1 : 0) * mult;
}

function mergeCursorWhere<TRecord extends Record<string, unknown>>(
  baseWhere: WhereFilter<TRecord> | undefined,
  cursorField: keyof TRecord & string,
  cursor: string | number | Date | bigint | null | undefined,
  direction: 'asc' | 'desc'
): WhereFilter<TRecord> | undefined {
  if (cursor === undefined || cursor === null) return baseWhere;
  const op = direction === 'desc' ? 'lt' : 'gt';
  const existing =
    baseWhere && own.call(baseWhere, cursorField)
      ? baseWhere[cursorField]
      : undefined;
  if (existing === undefined) {
    return { ...(baseWhere ?? {}), [cursorField]: { [op]: cursor } } as WhereFilter<TRecord>;
  }
  if (isOperatorObject(existing)) {
    const merged: WhereOperator<unknown> = { ...existing };
    const existingBound = merged[op];
    if (existingBound === undefined || matchesRangeOp(cursor, existingBound, op)) {
      merged[op] = cursor;
    }
    return { ...(baseWhere ?? {}), [cursorField]: merged } as WhereFilter<TRecord>;
  }
  if (existing === null) {
    return { ...(baseWhere ?? {}), [cursorField]: { isNull: true, [op]: cursor } } as WhereFilter<TRecord>;
  }
  return { ...(baseWhere ?? {}), [cursorField]: { eq: existing, [op]: cursor } } as WhereFilter<TRecord>;
}

export function createRepository<TRecord extends Record<string, unknown>>(
  tableDef: TableDefinition<TRecord>,
  options: { dialect?: SqlDialect; initialRows?: TRecord[] } = {}
) {
  const safeOptions = isPlainRecord(options) ? options : {};
  const dialect = (safeOptions.dialect as SqlDialect | undefined) ?? 'postgres';
  let rows = new Map<string, TRecord>();

  function validateRecord(input: unknown): TRecord {
    const parsed = tableDef.schema.safeParse(input);
    if (!parsed.success) {
      const msg = parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new ValdevraRepositoryError('VALIDATION_ERROR', `Table "${tableDef.name}" validation failed: ${msg}`);
    }
    return parsed.data;
  }

  function assertUniqueConstraintsInMap(
    targetMap: Map<string, TRecord>,
    candidate: TRecord,
    ignorePk?: string
  ) {
    const pkVal = assertPrimaryKeyString(candidate[tableDef.primaryKey], tableDef.name);
    if (pkVal !== ignorePk && targetMap.has(pkVal)) {
      throw new ValdevraRepositoryError(
        'UNIQUE_CONFLICT',
        `Duplicate primary key "${pkVal}" in "${tableDef.name}"`
      );
    }
    for (const uniqueCol of tableDef.uniqueFields ?? []) {
      const candidateVal = candidate[uniqueCol];
      if (candidateVal === undefined || candidateVal === null) continue;
      for (const [existingPk, existingRow] of targetMap.entries()) {
        if (existingPk === ignorePk) continue;
        if (Object.is(existingRow[uniqueCol], candidateVal)) {
          throw new ValdevraRepositoryError(
            'UNIQUE_CONFLICT',
            `Duplicate unique value for "${uniqueCol}" in "${tableDef.name}"`
          );
        }
      }
    }
  }

  function insert(input: unknown): TRecord {
    const validated = validateRecord(input);
    assertUniqueConstraintsInMap(rows, validated);
    const pk = assertPrimaryKeyString(validated[tableDef.primaryKey], tableDef.name);
    const stored = { ...validated };
    rows.set(pk, stored);
    return { ...stored };
  }

  function insertMany(inputs: unknown[]): TRecord[] {
    if (!Array.isArray(inputs)) {
      throw new ValdevraRepositoryError('VALIDATION_ERROR', `insertMany for "${tableDef.name}" requires an array`);
    }
    if (inputs.length === 0) return [];
    const staged = new Map<string, TRecord>();
    for (const [k, v] of rows.entries()) {
      staged.set(k, { ...v });
    }
    const inserted: TRecord[] = [];
    for (const input of inputs) {
      const validated = validateRecord(input);
      assertUniqueConstraintsInMap(staged, validated);
      const pk = assertPrimaryKeyString(validated[tableDef.primaryKey], tableDef.name);
      const stored = { ...validated };
      staged.set(pk, stored);
      inserted.push({ ...stored });
    }
    rows = staged;
    return inserted;
  }

  function upsert(input: unknown): TRecord {
    const validated = validateRecord(input);
    const pk = assertPrimaryKeyString(validated[tableDef.primaryKey], tableDef.name);
    assertUniqueConstraintsInMap(rows, validated, rows.has(pk) ? pk : undefined);
    const stored = { ...validated };
    rows.set(pk, stored);
    return { ...stored };
  }

  if (Array.isArray(safeOptions.initialRows)) {
    for (const initial of safeOptions.initialRows) {
      insert(initial);
    }
  }

  function findById(id: string): TRecord | null {
    if (!isPrimitiveKey(id)) return null;
    const found = rows.get(String(id));
    return found ? { ...found } : null;
  }

  function mergeSafeRecordPatch(
    existing: TRecord,
    patch: Partial<TRecord>
  ): Record<string, unknown> {
    const merged: Record<string, unknown> = { ...existing };
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return merged;
    }
    for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
      if (UNSAFE_IDENTIFIER_NAMES.has(k) || k === tableDef.primaryKey) continue;
      setOwn(merged, k, v);
    }
    setOwn(merged, tableDef.primaryKey, existing[tableDef.primaryKey]);
    return merged;
  }

  function update(id: string, patch: Partial<TRecord>): TRecord {
    const pk = assertPrimaryKeyString(id, tableDef.name);
    const existing = rows.get(pk);
    if (!existing) {
      throw new ValdevraRepositoryError('NOT_FOUND', `Record "${pk}" not found in "${tableDef.name}"`);
    }
    const merged = mergeSafeRecordPatch(existing, patch);
    const validated = validateRecord(merged);
    assertUniqueConstraintsInMap(rows, validated, pk);
    const stored = { ...validated };
    rows.set(pk, stored);
    return { ...stored };
  }

  function updateWhere(where: WhereFilter<TRecord>, patch: Partial<TRecord>): TRecord[] {
    const staged = new Map<string, TRecord>();
    for (const [k, v] of rows.entries()) {
      staged.set(k, { ...v });
    }
    const updated: TRecord[] = [];
    for (const [pk, existing] of staged.entries()) {
      if (!matchesWhere(existing, where)) continue;
      const merged = mergeSafeRecordPatch(existing, patch);
      const validated = validateRecord(merged);
      assertUniqueConstraintsInMap(staged, validated, pk);
      const stored = { ...validated };
      staged.set(pk, stored);
      updated.push({ ...stored });
    }
    rows = staged;
    return updated;
  }

  function remove(id: string): boolean {
    if (!isPrimitiveKey(id)) return false;
    return rows.delete(String(id));
  }

  function deleteWhere(where: WhereFilter<TRecord>): number {
    let deleted = 0;
    for (const [pk, existing] of Array.from(rows.entries())) {
      if (!matchesWhere(existing, where)) continue;
      rows.delete(pk);
      deleted += 1;
    }
    return deleted;
  }

  function softDelete(id: string): TRecord {
    if (!tableDef.softDeleteField) {
      throw new ValdevraRepositoryError(
        'INVALID_QUERY',
        `Table "${tableDef.name}" does not configure softDeleteField`
      );
    }
    return update(id, { [tableDef.softDeleteField]: new Date().toISOString() } as Partial<TRecord>);
  }

  function restore(id: string): TRecord {
    if (!tableDef.softDeleteField) {
      throw new ValdevraRepositoryError(
        'INVALID_QUERY',
        `Table "${tableDef.name}" does not configure softDeleteField`
      );
    }
    return update(id, { [tableDef.softDeleteField]: null } as Partial<TRecord>);
  }

  function count(where?: WhereFilter<TRecord>): number {
    if (!where) return rows.size;
    let total = 0;
    for (const row of rows.values()) {
      if (matchesWhere(row, where)) total += 1;
    }
    return total;
  }

  function exists(where: WhereFilter<TRecord>): boolean {
    for (const row of rows.values()) {
      if (matchesWhere(row, where)) return true;
    }
    return false;
  }

  function withActiveFilter(
    where: WhereFilter<TRecord> | undefined,
    includeDeleted: boolean
  ): WhereFilter<TRecord> | undefined {
    const safeWhere =
      where && typeof where === 'object' && !Array.isArray(where) ? where : undefined;
    if (!tableDef.softDeleteField || includeDeleted) return safeWhere;
    const softKey = tableDef.softDeleteField;
    if (safeWhere && own.call(safeWhere, softKey)) return safeWhere;
    return { ...(safeWhere ?? {}), [softKey]: { isNull: true } } as WhereFilter<TRecord>;
  }

  function query(initialState?: {
    select?: Array<keyof TRecord & string>;
    where?: WhereFilter<TRecord>;
    orderBy?: { field: keyof TRecord & string; direction?: 'asc' | 'desc' };
    limit?: number;
    offset?: number;
    includeDeleted?: boolean;
  }) {
    const state = {
      select: initialState?.select,
      where:
        initialState?.where &&
        typeof initialState.where === 'object' &&
        !Array.isArray(initialState.where)
          ? { ...initialState.where }
          : undefined,
      orderBy: initialState?.orderBy,
      limit: initialState?.limit,
      offset: initialState?.offset,
      includeDeleted: initialState?.includeDeleted ?? false,
    };

    const effectiveWhere = () => withActiveFilter(state.where, state.includeDeleted);

    return {
      select(fields: Array<keyof TRecord & string>) {
        if (!Array.isArray(fields)) {
          throw new ValdevraRepositoryError('INVALID_QUERY', 'query().select() requires an array of fields');
        }
        return query({ ...state, select: [...fields] });
      },
      where(filter: WhereFilter<TRecord>) {
        if (!filter || typeof filter !== 'object' || Array.isArray(filter)) {
          return query({ ...state });
        }
        return query({
          ...state,
          where: { ...(state.where ?? {}), ...filter },
        });
      },
      withTrashed(include = true) {
        return query({ ...state, includeDeleted: include });
      },
      orderBy(field: keyof TRecord & string, direction: 'asc' | 'desc' = 'asc') {
        return query({ ...state, orderBy: { field, direction } });
      },
      limit(countLimit: number) {
        return query({ ...state, limit: safeSqlBound(countLimit, 'Query limit', 0, Number.MAX_SAFE_INTEGER, true) });
      },
      offset(countOffset: number) {
        return query({ ...state, offset: safeSqlBound(countOffset, 'Query offset', 0, Number.MAX_SAFE_INTEGER, true) });
      },
      toSql(targetDialect: SqlDialect = dialect): CompiledSqlResult {
        return compileSqlQuery({
          table: tableDef.name,
          select: state.select,
          where: effectiveWhere(),
          orderBy: state.orderBy,
          limit: state.limit,
          offset: state.offset,
          dialect: targetDialect,
        });
      },
      executeOn: async (driver: DatabaseDriverAdapter): Promise<QueryExecutionResult<TRecord>> => {
        const start = performance.now();
        const compiled = compileSqlQuery({
          table: tableDef.name,
          select: state.select,
          where: effectiveWhere(),
          orderBy: state.orderBy,
          limit: state.limit,
          offset: state.offset,
          dialect: driver.dialect === 'sqlite' ? 'sqlite' : 'postgres',
        });
        const res = await driver.query<TRecord>(compiled.sql, compiled.params);
        return {
          rows: res.rows,
          totalCount: res.rowCount,
          sql: compiled.sql,
          params: compiled.params,
          durationMs: Number((performance.now() - start).toFixed(3)),
        };
      },
      execute(): QueryExecutionResult<TRecord> {
        const start = performance.now();
        const activeWhere = effectiveWhere();
        const compiled = compileSqlQuery({
          table: tableDef.name,
          select: state.select,
          where: activeWhere,
          orderBy: state.orderBy,
          limit: state.limit,
          offset: state.offset,
          dialect,
        });
        let matched = Array.from(rows.values()).filter((r) => matchesWhere(r, activeWhere));
        const totalCount = matched.length;

        if (state.orderBy) {
          const { field, direction = 'asc' } = state.orderBy;
          matched = [...matched].sort((a, b) => compareFieldValues(a[field], b[field], direction));
        }

        const startIdx = state.offset ?? 0;
        const endIdx = state.limit !== undefined ? startIdx + state.limit : matched.length;
        const projectRow = (r: TRecord): TRecord => {
          if (!state.select || state.select.length === 0) return { ...r };
          const picked: Record<string, unknown> = {};
          for (const col of state.select) {
            setOwn(picked, col, r[col]);
          }
          return picked as TRecord;
        };
        const sliced = matched.slice(startIdx, endIdx).map(projectRow);

        return {
          rows: sliced,
          totalCount,
          sql: compiled.sql,
          params: compiled.params,
          durationMs: Number((performance.now() - start).toFixed(3)),
        };
      },
      first(): TRecord | null {
        return query({ ...state, limit: 1 }).execute().rows[0] ?? null;
      },
      firstOn: async (driver: DatabaseDriverAdapter): Promise<TRecord | null> => {
        const res = await query({ ...state, limit: 1 }).executeOn(driver);
        return res.rows[0] ?? null;
      },
      count(): number {
        const activeWhere = effectiveWhere();
        return count(activeWhere);
      },
      countOn: async (driver: DatabaseDriverAdapter): Promise<number> => {
        const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
        const compiled = compileAggregateSql({
          table: tableDef.name,
          fn: 'count',
          alias: 'total',
          where: effectiveWhere(),
          dialect: d,
        });
        const res = await driver.query<{ total: number | string }>(compiled.sql, compiled.params);
        return Number(res.rows[0]?.total ?? 0);
      },
      aggregate(aggOpts: {
        fn: AggregateOp;
        field?: keyof TRecord & string;
        groupBy?: Array<keyof TRecord & string>;
        alias?: string;
      }): Array<Record<string, unknown>> {
        assertPlainRecord(aggOpts, 'Aggregate options', true);
        const fn = assertAggregateOp(aggOpts.fn, true);
        const alias = assertSafeIdentifier(aggOpts.alias ?? 'value', 'alias');
        if (aggOpts.field !== undefined) {
          assertSafeIdentifier(aggOpts.field, 'aggregate column');
        }
        const groupCols = (Array.isArray(aggOpts.groupBy) ? aggOpts.groupBy : []).map((col) =>
          assertSafeIdentifier(col, 'groupBy column')
        );
        const activeWhere = effectiveWhere();
        const matched = Array.from(rows.values()).filter((r) => matchesWhere(r, activeWhere));
        const groups = new Map<string, { keys: Record<string, unknown>; items: TRecord[] }>();

        for (const row of matched) {
          const keyObj: Record<string, unknown> = {};
          const keyParts: unknown[] = [];
          for (const col of groupCols) {
            setOwn(keyObj, col, row[col]);
            keyParts.push(row[col]);
          }
          const groupKey = JSON.stringify(keyParts, (_k, v) =>
            typeof v === 'bigint' ? { __bigint__: v.toString() } : v
          );
          let entry = groups.get(groupKey);
          if (!entry) {
            entry = { keys: keyObj, items: [] };
            groups.set(groupKey, entry);
          }
          entry.items.push(row);
        }

        if (groups.size === 0 && groupCols.length === 0) {
          return [{ [alias]: fn === 'count' ? 0 : null }];
        }

        const results: Array<Record<string, unknown>> = [];
        for (const { keys, items } of groups.values()) {
          let val: number | null = 0;
          if (aggOpts.fn === 'count') {
            val = aggOpts.field
              ? items.filter((r) => r[aggOpts.field!] !== null && r[aggOpts.field!] !== undefined).length
              : items.length;
          } else {
            if (!aggOpts.field) {
              throw new ValdevraRepositoryError('INVALID_QUERY', `Aggregate "${aggOpts.fn}" requires field`);
            }
            const nums = items
              .map((r): unknown => r[aggOpts.field!])
              .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
            if (nums.length === 0) {
              val = null;
            } else if (aggOpts.fn === 'sum') {
              val = nums.reduce((a, b) => a + b, 0);
            } else if (aggOpts.fn === 'avg') {
              val = nums.reduce((a, b) => a + b, 0) / nums.length;
            } else if (aggOpts.fn === 'min') {
              let minVal = nums[0];
              for (let i = 1; i < nums.length; i++) {
                if (nums[i] < minVal) minVal = nums[i];
              }
              val = minVal;
            } else if (aggOpts.fn === 'max') {
              let maxVal = nums[0];
              for (let i = 1; i < nums.length; i++) {
                if (nums[i] > maxVal) maxVal = nums[i];
              }
              val = maxVal;
            }
          }
          const rowOut: Record<string, unknown> = { ...keys };
          setOwn(rowOut, alias, val);
          results.push(rowOut);
        }
        return results;
      },
      aggregateOn: async (
        driver: DatabaseDriverAdapter,
        aggOpts: {
          fn: AggregateOp;
          field?: keyof TRecord & string;
          groupBy?: Array<keyof TRecord & string>;
          alias?: string;
        }
      ) => {
        const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
        const compiled = compileAggregateSql<TRecord>({
          table: tableDef.name,
          fn: aggOpts.fn,
          field: aggOpts.field,
          groupBy: aggOpts.groupBy,
          alias: aggOpts.alias,
          where: effectiveWhere(),
          dialect: d,
        });
        const res = await driver.query<Record<string, unknown>>(compiled.sql, compiled.params);
        return { rows: res.rows, sql: compiled.sql, params: compiled.params };
      },
      paginate(paginateOpts: CursorPaginateOptions<TRecord>): CursorPageResult<TRecord> {
        assertPlainRecord(paginateOpts, 'Pagination options', true);
        const start = performance.now();
        const cursorField = assertSafeIdentifier(
          (paginateOpts.field ?? tableDef.primaryKey) as string,
          'cursor column'
        ) as keyof TRecord & string;
        const direction = paginateOpts.direction ?? 'asc';
        const pageLimit = safeSqlBound(paginateOpts.limit, 'Pagination limit', 1, Number.MAX_SAFE_INTEGER - 1, true);
        const baseWhere = effectiveWhere();
        const cursorWhere = mergeCursorWhere(baseWhere, cursorField, paginateOpts.cursor, direction);

        const compiled = compileSqlQuery({
          table: tableDef.name,
          select: state.select,
          where: cursorWhere,
          orderBy: { field: cursorField, direction },
          limit: pageLimit + 1,
          dialect,
        });

        const matched = Array.from(rows.values())
          .filter((r) => matchesWhere(r, cursorWhere))
          .sort((a, b) => compareFieldValues(a[cursorField], b[cursorField], direction));

        const hasMore = matched.length > pageLimit;
        const rawSlice = matched.slice(0, pageLimit);
        const lastRaw = rawSlice[rawSlice.length - 1];
        const nextCursor =
          hasMore && lastRaw && (typeof lastRaw[cursorField] === 'string' || typeof lastRaw[cursorField] === 'number')
            ? (lastRaw[cursorField] as string | number)
            : null;
        const items = rawSlice.map((r) => {
          if (!state.select || state.select.length === 0) return { ...r };
          const picked: Record<string, unknown> = {};
          for (const col of state.select) {
            setOwn(picked, col, r[col]);
          }
          return picked as TRecord;
        });

        return {
          items,
          nextCursor,
          hasMore,
          sql: compiled.sql,
          params: compiled.params,
          durationMs: Number((performance.now() - start).toFixed(3)),
        };
      },
      paginateOn: async (
        driver: DatabaseDriverAdapter,
        paginateOpts: CursorPaginateOptions<TRecord>
      ): Promise<CursorPageResult<TRecord>> => {
        assertPlainRecord(paginateOpts, 'Pagination options', true);
        const start = performance.now();
        const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
        const cursorField = assertSafeIdentifier(
          (paginateOpts.field ?? tableDef.primaryKey) as string,
          'cursor column'
        ) as keyof TRecord & string;
        const direction = paginateOpts.direction ?? 'asc';
        const pageLimit = safeSqlBound(paginateOpts.limit, 'Pagination limit', 1, Number.MAX_SAFE_INTEGER - 1, true);
        const baseWhere = effectiveWhere();
        const cursorWhere = mergeCursorWhere(baseWhere, cursorField, paginateOpts.cursor, direction);

        const compiled = compileSqlQuery({
          table: tableDef.name,
          select: state.select,
          where: cursorWhere,
          orderBy: { field: cursorField, direction },
          limit: pageLimit + 1,
          dialect: d,
        });

        const res = await driver.query<TRecord>(compiled.sql, compiled.params);
        const hasMore = res.rows.length > pageLimit;
        const items = res.rows.slice(0, pageLimit);
        const last = items[items.length - 1];
        const nextCursor =
          hasMore && last && (typeof last[cursorField] === 'string' || typeof last[cursorField] === 'number')
            ? (last[cursorField] as string | number)
            : null;

        return {
          items,
          nextCursor,
          hasMore,
          sql: compiled.sql,
          params: compiled.params,
          durationMs: Number((performance.now() - start).toFixed(3)),
        };
      },
    };
  }

  async function transaction<TResult>(
    fn: (tx: typeof api) => Promise<TResult> | TResult
  ): Promise<TResult> {
    const backup = new Map<string, TRecord>();
    for (const [k, v] of rows.entries()) {
      backup.set(k, { ...v });
    }
    try {
      return await fn(api);
    } catch (err) {
      rows = backup;
      throw err;
    }
  }

  async function insertOn(driver: DatabaseDriverAdapter, input: unknown): Promise<TRecord> {
    const validated = validateRecord(input);
    const compiled = compileInsertSql(
      tableDef.name,
      validated,
      driver.dialect === 'sqlite' ? 'sqlite' : 'postgres'
    );
    await driver.execute(compiled.sql, compiled.params);
    return { ...validated };
  }

  async function insertManyOn(driver: DatabaseDriverAdapter, inputs: unknown[]): Promise<TRecord[]> {
    if (!Array.isArray(inputs)) {
      throw new ValdevraRepositoryError('VALIDATION_ERROR', `insertManyOn for "${tableDef.name}" requires an array`);
    }
    if (inputs.length === 0) return [];
    const validatedList = inputs.map((item) => validateRecord(item));
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileInsertManySql(tableDef.name, validatedList, d);
    await driver.execute(compiled.sql, compiled.params);
    return validatedList.map((r) => ({ ...r }));
  }

  async function upsertOn(driver: DatabaseDriverAdapter, input: unknown): Promise<TRecord> {
    const validated = validateRecord(input);
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileUpsertSql(tableDef.name, validated, tableDef.primaryKey, d);
    await driver.execute(compiled.sql, compiled.params);
    return { ...validated };
  }

  async function findByIdOn(driver: DatabaseDriverAdapter, id: string): Promise<TRecord | null> {
    if (!isPrimitiveKey(id)) return null;
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileSqlQuery<TRecord>({
      table: tableDef.name,
      where: { [tableDef.primaryKey]: id } as WhereFilter<TRecord>,
      limit: 1,
      dialect: d,
    });
    const res = await driver.query<TRecord>(compiled.sql, compiled.params);
    return res.rows[0] ? { ...res.rows[0] } : null;
  }

  async function updateOn(
    driver: DatabaseDriverAdapter,
    id: string,
    patch: Partial<TRecord>
  ): Promise<TRecord> {
    const pk = assertPrimaryKeyString(id, tableDef.name);
    const existing = await findByIdOn(driver, pk);
    if (!existing) {
      throw new ValdevraRepositoryError('NOT_FOUND', `Record "${pk}" not found in "${tableDef.name}"`);
    }
    const merged = mergeSafeRecordPatch(existing, patch);
    const validated = validateRecord(merged);
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileUpdateSql(
      tableDef.name,
      validated,
      tableDef.primaryKey,
      existing[tableDef.primaryKey],
      d
    );
    await driver.execute(compiled.sql, compiled.params);
    return { ...validated };
  }

  async function updateWhereOn(
    driver: DatabaseDriverAdapter,
    where: WhereFilter<TRecord>,
    patch: Partial<TRecord>
  ): Promise<number> {
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileUpdateWhereSql(tableDef.name, patch, where, tableDef.primaryKey, d);
    const res = await driver.execute(compiled.sql, compiled.params);
    return res.affectedRows;
  }

  async function deleteOn(driver: DatabaseDriverAdapter, id: string): Promise<boolean> {
    if (!isPrimitiveKey(id)) return false;
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileDeleteSql(tableDef.name, tableDef.primaryKey, id, d);
    const res = await driver.execute(compiled.sql, compiled.params);
    return res.affectedRows > 0;
  }

  async function deleteWhereOn(
    driver: DatabaseDriverAdapter,
    where: WhereFilter<TRecord>
  ): Promise<number> {
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileDeleteWhereSql(tableDef.name, where, d);
    const res = await driver.execute(compiled.sql, compiled.params);
    return res.affectedRows;
  }

  async function softDeleteOn(driver: DatabaseDriverAdapter, id: string): Promise<TRecord> {
    if (!tableDef.softDeleteField) {
      throw new ValdevraRepositoryError(
        'INVALID_QUERY',
        `Table "${tableDef.name}" does not configure softDeleteField`
      );
    }
    return updateOn(driver, id, {
      [tableDef.softDeleteField]: new Date().toISOString(),
    } as Partial<TRecord>);
  }

  async function restoreOn(driver: DatabaseDriverAdapter, id: string): Promise<TRecord> {
    if (!tableDef.softDeleteField) {
      throw new ValdevraRepositoryError(
        'INVALID_QUERY',
        `Table "${tableDef.name}" does not configure softDeleteField`
      );
    }
    return updateOn(driver, id, { [tableDef.softDeleteField]: null } as Partial<TRecord>);
  }

  async function countOn(driver: DatabaseDriverAdapter, where?: WhereFilter<TRecord>): Promise<number> {
    return query({ where, includeDeleted: true }).countOn(driver);
  }

  async function existsOn(driver: DatabaseDriverAdapter, where: WhereFilter<TRecord>): Promise<boolean> {
    return (await countOn(driver, where)) > 0;
  }

  const api = {
    table: tableDef,
    dialect,
    insert,
    insertMany,
    insertOn,
    insertManyOn,
    upsert,
    upsertOn,
    findById,
    findByIdOn,
    update,
    updateWhere,
    updateOn,
    updateWhereOn,
    delete: remove,
    deleteWhere,
    deleteOn,
    deleteWhereOn,
    softDelete,
    softDeleteOn,
    restore,
    restoreOn,
    count,
    countOn,
    exists,
    existsOn,
    all: () => Array.from(rows.values()).map((r) => ({ ...r })),
    query,
    transaction,
    clear: () => rows.clear(),
    compileInsert: (record: TRecord) => compileInsertSql(tableDef.name, record, dialect),
    compileInsertMany: (records: TRecord[]) => compileInsertManySql(tableDef.name, records, dialect),
    compileUpsert: (record: TRecord) => compileUpsertSql(tableDef.name, record, tableDef.primaryKey, dialect),
    compileUpdate: (id: string, patch: Partial<TRecord>) =>
      compileUpdateSql(tableDef.name, patch, tableDef.primaryKey, id, dialect),
    compileDelete: (id: string) => compileDeleteSql(tableDef.name, tableDef.primaryKey, id, dialect),
  };

  return api;
}

export interface MigrationDefinition<TContext = unknown> {
  version: number;
  name: string;
  sqlUp: string;
  sqlDown: string;
  up: (ctx: TContext) => Promise<void> | void;
  down: (ctx: TContext) => Promise<void> | void;
}

export interface AppliedMigrationRecord {
  version: number;
  name: string;
  appliedAt: string;
  durationMs: number;
}

export function createMigrationRunner<TContext = unknown>(
  migrations: Array<MigrationDefinition<TContext>>
) {
  if (!Array.isArray(migrations)) {
    throw new ValdevraRepositoryError('INVALID_QUERY', 'createMigrationRunner requires an array of migrations');
  }
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  const applied = new Map<number, AppliedMigrationRecord>();

  async function migrateUp(ctx: TContext): Promise<AppliedMigrationRecord[]> {
    const newlyApplied: AppliedMigrationRecord[] = [];
    for (const mig of ordered) {
      if (applied.has(mig.version)) continue;
      const start = performance.now();
      await mig.up(ctx);
      const record: AppliedMigrationRecord = {
        version: mig.version,
        name: mig.name,
        appliedAt: new Date().toISOString(),
        durationMs: Number((performance.now() - start).toFixed(3)),
      };
      applied.set(mig.version, record);
      newlyApplied.push(record);
    }
    return newlyApplied;
  }

  async function migrateUpOn(
    driver: DatabaseDriverAdapter,
    tableName = '_valdevra_migrations'
  ): Promise<AppliedMigrationRecord[]> {
    const safeTable = assertSafeIdentifier(tableName, 'migration table');
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    await driver.execute(
      `CREATE TABLE IF NOT EXISTS ${safeTable} (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`
    );
    const existingRes = await driver.query<{ version: number; name: string; applied_at: string }>(
      `SELECT version, name, applied_at FROM ${safeTable} ORDER BY version ASC`
    );
    const existingSet = new Set(existingRes.rows.map((r) => Number(r.version)));
    const newlyApplied: AppliedMigrationRecord[] = [];

    for (const mig of ordered) {
      if (existingSet.has(mig.version)) continue;
      const start = performance.now();
      const appliedAt = new Date().toISOString();
      await driver.transaction(async (tx) => {
        await tx.execute(mig.sqlUp);
        const ins = compileInsertSql(safeTable, { version: mig.version, name: mig.name, applied_at: appliedAt }, d);
        await tx.execute(ins.sql, ins.params);
      });
      const rec: AppliedMigrationRecord = {
        version: mig.version,
        name: mig.name,
        appliedAt,
        durationMs: Number((performance.now() - start).toFixed(3)),
      };
      applied.set(mig.version, rec);
      newlyApplied.push(rec);
    }
    return newlyApplied;
  }

  async function rollback(steps = 1, ctx?: TContext): Promise<AppliedMigrationRecord[]> {
    if (!Number.isFinite(steps)) {
      throw new ValdevraRepositoryError('INVALID_QUERY', 'Migration rollback steps must be a finite number');
    }
    const safeSteps = Math.max(0, Math.floor(steps));
    const rolledBack: AppliedMigrationRecord[] = [];
    const descendingApplied = [...ordered]
      .reverse()
      .filter((m) => applied.has(m.version))
      .slice(0, safeSteps);

    for (const mig of descendingApplied) {
      const existing = applied.get(mig.version)!;
      await mig.down(ctx as TContext);
      applied.delete(mig.version);
      rolledBack.push(existing);
    }
    return rolledBack;
  }

  async function rollbackOn(
    driver: DatabaseDriverAdapter,
    steps = 1,
    tableName = '_valdevra_migrations'
  ): Promise<AppliedMigrationRecord[]> {
    if (!Number.isFinite(steps)) {
      throw new ValdevraRepositoryError('INVALID_QUERY', 'Migration rollback steps must be a finite number');
    }
    const safeSteps = Math.max(0, Math.floor(steps));
    const safeTable = assertSafeIdentifier(tableName, 'migration table');
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const existingRes = await driver.query<{ version: number; name: string; applied_at: string }>(
      `SELECT version, name, applied_at FROM ${safeTable} ORDER BY version DESC`
    );
    const toRevertRows = existingRes.rows.slice(0, safeSteps);
    const rolledBack: AppliedMigrationRecord[] = [];
    for (const row of toRevertRows) {
      const versionNum = Number(row.version);
      const mig = ordered.find((m) => m.version === versionNum);
      if (!mig) {
        throw new Error(`Cannot roll back migration version ${versionNum} (${row.name}): definition missing.`);
      }
      const start = performance.now();
      await driver.transaction(async (tx) => {
        if (mig.sqlDown.trim()) {
          await tx.execute(mig.sqlDown);
        }
        const delStmt = compileDeleteSql(safeTable, 'version', String(versionNum), d);
        await tx.execute(delStmt.sql, [versionNum]);
      });
      applied.delete(versionNum);
      rolledBack.push({
        version: versionNum,
        name: row.name,
        appliedAt: row.applied_at,
        durationMs: Number((performance.now() - start).toFixed(3)),
      });
    }
    return rolledBack;
  }

  function status() {
    return ordered.map((m) => {
      const rec = applied.get(m.version);
      return {
        version: m.version,
        name: m.name,
        status: rec ? ('applied' as const) : ('pending' as const),
        appliedAt: rec?.appliedAt ?? null,
        sqlUp: m.sqlUp,
        sqlDown: m.sqlDown,
      };
    });
  }

  return {
    migrateUp,
    migrateUpOn,
    rollback,
    rollbackOn,
    status,
  };
}

export interface SeedDefinition<TContext = unknown> {
  id: string;
  description?: string;
  check?: (ctx: TContext) => Promise<boolean> | boolean;
  run: (ctx: TContext) => Promise<number | void> | number | void;
}

export interface AppliedSeedRecord {
  id: string;
  status: 'seeded' | 'skipped';
  recordsAffected: number;
  appliedAt: string;
  durationMs: number;
}

export function createSeedRunner<TContext = unknown>(seeds: Array<SeedDefinition<TContext>>) {
  if (!Array.isArray(seeds)) {
    throw new ValdevraRepositoryError('INVALID_QUERY', 'createSeedRunner requires an array of seeds');
  }
  const executed = new Map<string, AppliedSeedRecord>();

  async function run(
    ctx: TContext,
    options: { only?: string[]; force?: boolean } = {}
  ): Promise<AppliedSeedRecord[]> {
    const safeOptions = isPlainRecord(options) ? options : {};
    const filterSet =
      Array.isArray(safeOptions.only) && safeOptions.only.length > 0 ? new Set(safeOptions.only) : null;
    const results: AppliedSeedRecord[] = [];

    for (const seed of seeds) {
      if (filterSet && !filterSet.has(seed.id)) continue;

      const start = performance.now();
      const alreadyApplied = !safeOptions.force && (executed.has(seed.id) || (seed.check ? await seed.check(ctx) : false));
      if (alreadyApplied) {
        const skippedRec: AppliedSeedRecord = {
          id: seed.id,
          status: 'skipped',
          recordsAffected: 0,
          appliedAt: executed.get(seed.id)?.appliedAt ?? new Date().toISOString(),
          durationMs: Number((performance.now() - start).toFixed(3)),
        };
        results.push(skippedRec);
        continue;
      }

      const affected = (await seed.run(ctx)) ?? 0;
      const seededRec: AppliedSeedRecord = {
        id: seed.id,
        status: 'seeded',
        recordsAffected: Number(affected) || 0,
        appliedAt: new Date().toISOString(),
        durationMs: Number((performance.now() - start).toFixed(3)),
      };
      executed.set(seed.id, seededRec);
      results.push(seededRec);
    }

    return results;
  }

  function reset(): void {
    executed.clear();
  }

  function status() {
    return seeds.map((s) => {
      const rec = executed.get(s.id);
      return {
        id: s.id,
        description: s.description ?? '',
        seeded: Boolean(rec),
        recordsAffected: rec?.recordsAffected ?? 0,
        appliedAt: rec?.appliedAt ?? null,
      };
    });
  }

  return {
    run,
    reset,
    status,
  };
}

// ===========================================================================
// Phase 32 (Category 14): Database Infrastructure — Pools, Read/Write Replicas,
// Registry, Unit-of-Work, Safe Retries, Structured Logging & Health Probes
// ===========================================================================

export type DatabaseErrorCode =
  | 'POOL_CLOSED'
  | 'POOL_TIMEOUT'
  | 'POOL_QUEUE_FULL'
  | 'CONNECTION_FAILED'
  | 'CONNECTION_NOT_FOUND'
  | 'RETRY_EXHAUSTED'
  | 'UNIT_OF_WORK_ERROR'
  | 'HEALTH_CHECK_FAILED'
  | 'REPLICA_UNAVAILABLE';

export class ValdevraDatabaseError extends Error {
  readonly code: DatabaseErrorCode;
  readonly cause?: unknown;

  constructor(code: DatabaseErrorCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'ValdevraDatabaseError';
    this.code = code;
    if (options && 'cause' in options) {
      this.cause = options.cause;
    }
  }
}

function generateDatabaseHandleId(prefix: string, seq: number): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${seq}_${Math.random().toString(36).slice(2, 8)}`;
}

function attachAsyncDispose<T extends object>(target: T, disposer: () => Promise<void>): T {
  const asyncSym = (Symbol as unknown as { asyncDispose?: symbol }).asyncDispose;
  if (typeof asyncSym === 'symbol') {
    Object.defineProperty(target, asyncSym, {
      value: disposer,
      enumerable: false,
      configurable: true,
    });
  }
  return target;
}

// ---------------------------------------------------------------------------
// 1. Connection Pool Manager
// ---------------------------------------------------------------------------

export interface DatabaseConnectionFactory {
  dialect?: DatabaseDriverAdapter['dialect'];
  createConnection: () => Promise<DatabaseDriverAdapter> | DatabaseDriverAdapter;
  destroyConnection?: (connection: DatabaseDriverAdapter) => Promise<void> | void;
  validateConnection?: (connection: DatabaseDriverAdapter) => Promise<boolean> | boolean;
}

export interface DatabasePoolEvent {
  type: 'create' | 'acquire' | 'release' | 'destroy' | 'evict' | 'timeout' | 'drain';
  connectionId?: string;
  waiting?: number;
  reason?: string;
}

export interface DatabasePoolOptions {
  min?: number;
  max?: number;
  acquireTimeoutMs?: number;
  idleTimeoutMs?: number;
  maxLifetimeMs?: number;
  maxQueueSize?: number;
  validateOnAcquire?: boolean;
  now?: () => number;
  onPoolEvent?: (event: DatabasePoolEvent) => void;
}

export interface DatabasePoolStats {
  total: number;
  active: number;
  idle: number;
  waiting: number;
  min: number;
  max: number;
  acquiredCount: number;
  releasedCount: number;
  createdCount: number;
  destroyedCount: number;
  timeoutCount: number;
  draining: boolean;
  closed: boolean;
}

export interface PooledDatabaseConnection extends DatabaseDriverAdapter {
  readonly id: string;
  readonly acquiredAt: number;
  release(): void;
  destroy(): Promise<void>;
  dispose(): Promise<void>;
}

export interface DatabaseConnectionPool extends DatabaseDriverAdapter {
  acquire(options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<PooledDatabaseConnection>;
  withConnection<T>(
    fn: (connection: DatabaseDriverAdapter) => Promise<T> | T,
    options?: { signal?: AbortSignal; timeoutMs?: number }
  ): Promise<T>;
  warmUp(): Promise<number>;
  evictIdle(): Promise<number>;
  getStats(): DatabasePoolStats;
  drain(): Promise<void>;
  close(options?: { force?: boolean }): Promise<void>;
  dispose(): Promise<void>;
}

export function createConnectionPool(
  factory: DatabaseConnectionFactory,
  options: DatabasePoolOptions = {}
): DatabaseConnectionPool {
  const max = normalizeRepoInt(options.max, 10, 1);
  const min = normalizeRepoInt(options.min, 0, 0, max);
  const acquireTimeoutMs = normalizeRepoInt(options.acquireTimeoutMs, 5000, 1, MAX_SAFE_DB_TIMER_MS);
  const idleTimeoutMs = normalizeRepoInt(options.idleTimeoutMs, 30_000, 0);
  const maxLifetimeMs =
    typeof options.maxLifetimeMs === 'number' &&
    Number.isFinite(options.maxLifetimeMs) &&
    options.maxLifetimeMs > 0
      ? Math.floor(options.maxLifetimeMs)
      : null;
  const maxQueueSize = normalizeRepoInt(options.maxQueueSize, 500, 1);
  const validateOnAcquire = options.validateOnAcquire ?? false;
  const now = options.now ?? (() => Date.now());
  const dialect = factory.dialect ?? 'postgres';

  interface PoolEntry {
    id: string;
    connection: DatabaseDriverAdapter;
    createdAt: number;
    lastReleasedAt: number;
    status: 'idle' | 'active' | 'destroyed';
  }

  interface AcquireWaiter {
    resolve: (entry: PoolEntry) => void;
    reject: (err: unknown) => void;
    settled: boolean;
    cleanup: () => void;
  }

  const entries = new Map<string, PoolEntry>();
  const idleQueue: PoolEntry[] = [];
  const waitQueue: AcquireWaiter[] = [];
  const drainResolvers: Array<() => void> = [];

  let seq = 0;
  let pendingCreations = 0;
  let draining = false;
  let closed = false;

  let acquiredCount = 0;
  let releasedCount = 0;
  let createdCount = 0;
  let destroyedCount = 0;
  let timeoutCount = 0;

  function emit(event: DatabasePoolEvent) {
    try {
      options.onPoolEvent?.(event);
    } catch {
      // Telemetry callbacks must never corrupt pool state
    }
  }

  function activeCount(): number {
    let count = 0;
    for (const entry of entries.values()) {
      if (entry.status === 'active') count += 1;
    }
    return count;
  }

  function checkDrainCompletion() {
    if (draining && activeCount() === 0 && entries.size === 0 && pendingCreations === 0) {
      closed = true;
      draining = false;
      while (drainResolvers.length > 0) {
        drainResolvers.shift()!();
      }
    }
  }

  async function destroyEntry(entry: PoolEntry, reason = 'destroy'): Promise<void> {
    if (entry.status === 'destroyed') return;
    entry.status = 'destroyed';
    entries.delete(entry.id);
    const idleIdx = idleQueue.indexOf(entry);
    if (idleIdx >= 0) {
      idleQueue.splice(idleIdx, 1);
    }
    destroyedCount += 1;
    try {
      await factory.destroyConnection?.(entry.connection);
    } catch {
      // Ignore user teardown errors during eviction/shutdown
    }
    emit({ type: reason === 'evict' ? 'evict' : 'destroy', connectionId: entry.id, reason });
    checkDrainCompletion();
  }

  async function isConnectionValid(conn: DatabaseDriverAdapter): Promise<boolean> {
    try {
      if (factory.validateConnection) {
        return Boolean(await factory.validateConnection(conn));
      }
      await conn.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  function isLifetimeExpired(entry: PoolEntry): boolean {
    if (maxLifetimeMs === null) return false;
    return now() - entry.createdAt >= maxLifetimeMs;
  }

  function isIdleExpired(entry: PoolEntry, currentIdleCount: number): boolean {
    if (isLifetimeExpired(entry)) return true;
    if (idleTimeoutMs <= 0) return false;
    if (currentIdleCount <= min) return false;
    return now() - entry.lastReleasedAt >= idleTimeoutMs;
  }

  async function createEntry(): Promise<PoolEntry> {
    pendingCreations += 1;
    try {
      const conn = await factory.createConnection();
      seq += 1;
      const ts = now();
      const entry: PoolEntry = {
        id: generateDatabaseHandleId('dbconn', seq),
        connection: conn,
        createdAt: ts,
        lastReleasedAt: ts,
        status: 'active',
      };
      if (draining || closed) {
        entry.status = 'destroyed';
        destroyedCount += 1;
        try {
          await factory.destroyConnection?.(conn);
        } catch {
          // Ignore teardown errors during close race
        }
        throw new ValdevraDatabaseError('POOL_CLOSED', 'Connection pool was closed during initialization');
      }
      entries.set(entry.id, entry);
      createdCount += 1;
      emit({ type: 'create', connectionId: entry.id });
      return entry;
    } catch (err) {
      if (err instanceof ValdevraDatabaseError) throw err;
      throw new ValdevraDatabaseError('CONNECTION_FAILED', `Failed to create database connection: ${formatErrorMessage(err)}`, { cause: err });
    } finally {
      pendingCreations -= 1;
      checkDrainCompletion();
    }
  }

  function shiftWaiter(): AcquireWaiter | null {
    while (waitQueue.length > 0) {
      const waiter = waitQueue.shift()!;
      if (!waiter.settled) {
        return waiter;
      }
    }
    return null;
  }

  function pumpWaitQueue(): void {
    while (waitQueue.length > 0 && !draining && !closed) {
      if (idleQueue.length > 0) {
        const entry = idleQueue.shift()!;
        const waiter = shiftWaiter();
        if (!waiter) {
          idleQueue.unshift(entry);
          return;
        }
        void assignOrReplaceForWaiter(entry, waiter);
        continue;
      }
      if (entries.size + pendingCreations < max) {
        const waiter = shiftWaiter();
        if (!waiter) return;
        void createEntry()
          .then((entry) => {
            if (waiter.settled) {
              releaseEntry(entry);
              return;
            }
            waiter.cleanup();
            waiter.resolve(entry);
          })
          .catch((err) => {
            if (!waiter.settled) {
              waiter.cleanup();
              waiter.reject(err);
            }
          });
        continue;
      }
      break;
    }
  }

  async function assignOrReplaceForWaiter(entry: PoolEntry, waiter: AcquireWaiter): Promise<void> {
    if (isLifetimeExpired(entry) || (validateOnAcquire && !(await isConnectionValid(entry.connection)))) {
      await destroyEntry(entry, 'evict');
      if (waiter.settled) return;
      if (draining || closed) {
        waiter.cleanup();
        waiter.reject(new ValdevraDatabaseError('POOL_CLOSED', 'Connection pool closed while waiting'));
        return;
      }
      try {
        const fresh = await createEntry();
        if (waiter.settled) {
          releaseEntry(fresh);
          return;
        }
        waiter.cleanup();
        waiter.resolve(fresh);
      } catch (err) {
        if (!waiter.settled) {
          waiter.cleanup();
          waiter.reject(err);
        }
      }
      return;
    }

    if (waiter.settled) {
      if (draining || closed) {
        await destroyEntry(entry, 'drain');
        return;
      }
      entry.status = 'idle';
      entry.lastReleasedAt = now();
      idleQueue.push(entry);
      return;
    }
    entry.status = 'active';
    waiter.cleanup();
    waiter.resolve(entry);
  }

  function releaseEntry(entry: PoolEntry): void {
    if (entry.status !== 'active') return;
    releasedCount += 1;

    if (draining || closed || isLifetimeExpired(entry)) {
      const reason = draining || closed ? 'drain' : 'max_lifetime';
      void destroyEntry(entry, reason).then(() => {
        pumpWaitQueue();
      });
      return;
    }

    const waiter = shiftWaiter();
    if (waiter) {
      void assignOrReplaceForWaiter(entry, waiter);
      return;
    }

    entry.status = 'idle';
    entry.lastReleasedAt = now();
    idleQueue.push(entry);
    emit({ type: 'release', connectionId: entry.id });
    checkDrainCompletion();
  }

  function wrapLeasedEntry(entry: PoolEntry): PooledDatabaseConnection {
    let released = false;
    const acquiredAt = now();
    acquiredCount += 1;
    emit({ type: 'acquire', connectionId: entry.id });

    const assertUsable = () => {
      if (released || entry.status !== 'active') {
        throw new ValdevraDatabaseError(
          'CONNECTION_FAILED',
          `Pooled connection "${entry.id}" has already been released or destroyed`
        );
      }
    };

    const handle: PooledDatabaseConnection = {
      id: entry.id,
      dialect: entry.connection.dialect ?? dialect,
      acquiredAt,
      async query<Row extends Record<string, unknown> = Record<string, unknown>>(
        sql: string,
        params: readonly unknown[] = []
      ): Promise<DatabaseQueryResult<Row>> {
        assertUsable();
        return entry.connection.query<Row>(sql, params);
      },
      async execute(sql: string, params: readonly unknown[] = []): Promise<{ affectedRows: number }> {
        assertUsable();
        return entry.connection.execute(sql, params);
      },
      async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T> {
        assertUsable();
        return entry.connection.transaction(fn);
      },
      release() {
        if (released) return;
        released = true;
        releaseEntry(entry);
      },
      async destroy() {
        if (released && entry.status === 'destroyed') return;
        released = true;
        await destroyEntry(entry, 'manual_destroy');
        pumpWaitQueue();
      },
      async dispose() {
        handle.release();
      },
    };

    return attachAsyncDispose(handle, () => handle.dispose());
  }

  async function acquire(
    acquireOpts: { signal?: AbortSignal; timeoutMs?: number } = {}
  ): Promise<PooledDatabaseConnection> {
    if (draining || closed) {
      throw new ValdevraDatabaseError('POOL_CLOSED', 'Cannot acquire connection from closed or draining pool');
    }
    if (acquireOpts.signal?.aborted) {
      throw new ValdevraDatabaseError('POOL_TIMEOUT', 'Connection acquisition aborted before start');
    }

    while (idleQueue.length > 0) {
      const candidate = idleQueue.shift()!;
      const remainingIdle = idleQueue.length + 1;
      if (isIdleExpired(candidate, remainingIdle)) {
        await destroyEntry(candidate, 'evict');
        continue;
      }
      if (validateOnAcquire && !(await isConnectionValid(candidate.connection))) {
        await destroyEntry(candidate, 'evict');
        continue;
      }
      candidate.status = 'active';
      return wrapLeasedEntry(candidate);
    }

    if (entries.size + pendingCreations < max) {
      const fresh = await createEntry();
      return wrapLeasedEntry(fresh);
    }

    if (waitQueue.length >= maxQueueSize) {
      throw new ValdevraDatabaseError(
        'POOL_QUEUE_FULL',
        `Connection pool waiter queue limit (${maxQueueSize}) exceeded`
      );
    }

    const effectiveTimeout = normalizeRepoInt(
      acquireOpts.timeoutMs,
      acquireTimeoutMs,
      1,
      MAX_SAFE_DB_TIMER_MS
    );
    const leasedEntry = await new Promise<PoolEntry>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let unbindAbort: (() => void) | undefined;
      const waiter: AcquireWaiter = {
        resolve: (entry) => {
          waiter.settled = true;
          resolve(entry);
        },
        reject: (err) => {
          waiter.settled = true;
          reject(err);
        },
        settled: false,
        cleanup: () => {
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
          unbindAbort?.();
          unbindAbort = undefined;
        },
      };

      const onAbort = () => {
        if (waiter.settled) return;
        const idx = waitQueue.indexOf(waiter);
        if (idx >= 0) waitQueue.splice(idx, 1);
        waiter.cleanup();
        waiter.reject(new ValdevraDatabaseError('POOL_TIMEOUT', 'Connection acquisition aborted'));
      };

      unbindAbort = bindAbortSignal(acquireOpts.signal, onAbort);
      if (waiter.settled) return;

      timer = setTimeout(() => {
        if (waiter.settled) return;
        const idx = waitQueue.indexOf(waiter);
        if (idx >= 0) waitQueue.splice(idx, 1);
        timeoutCount += 1;
        emit({ type: 'timeout', waiting: waitQueue.length });
        waiter.cleanup();
        waiter.reject(
          new ValdevraDatabaseError(
            'POOL_TIMEOUT',
            `Timed out after ${effectiveTimeout}ms waiting for pooled database connection`
          )
        );
      }, effectiveTimeout);

      waitQueue.push(waiter);
    });

    return wrapLeasedEntry(leasedEntry);
  }

  async function withConnection<T>(
    fn: (connection: DatabaseDriverAdapter) => Promise<T> | T,
    acquireOpts?: { signal?: AbortSignal; timeoutMs?: number }
  ): Promise<T> {
    const conn = await acquire(acquireOpts);
    try {
      return await fn(conn);
    } finally {
      conn.release();
    }
  }

  async function warmUp(): Promise<number> {
    if (draining || closed) return 0;
    let warmed = 0;
    while (entries.size + pendingCreations < min) {
      const entry = await createEntry();
      entry.status = 'idle';
      entry.lastReleasedAt = now();
      idleQueue.push(entry);
      warmed += 1;
    }
    return warmed;
  }

  async function evictIdle(): Promise<number> {
    let evicted = 0;
    const snapshot = [...idleQueue];
    for (const entry of snapshot) {
      if (isIdleExpired(entry, idleQueue.length)) {
        await destroyEntry(entry, 'evict');
        evicted += 1;
      }
    }
    return evicted;
  }

  function getStats(): DatabasePoolStats {
    return {
      total: entries.size,
      active: activeCount(),
      idle: idleQueue.length,
      waiting: waitQueue.length,
      min,
      max,
      acquiredCount,
      releasedCount,
      createdCount,
      destroyedCount,
      timeoutCount,
      draining,
      closed,
    };
  }

  async function drain(): Promise<void> {
    if (closed) return;
    draining = true;
    emit({ type: 'drain', waiting: waitQueue.length });

    while (waitQueue.length > 0) {
      const waiter = waitQueue.shift()!;
      if (!waiter.settled) {
        waiter.cleanup();
        waiter.reject(new ValdevraDatabaseError('POOL_CLOSED', 'Pool drained while waiter was pending'));
      }
    }

    const idleCopy = [...idleQueue];
    for (const entry of idleCopy) {
      await destroyEntry(entry, 'drain');
    }

    if (activeCount() === 0 && entries.size === 0 && pendingCreations === 0) {
      closed = true;
      draining = false;
      return;
    }

    await new Promise<void>((resolve) => {
      drainResolvers.push(resolve);
      checkDrainCompletion();
    });
  }

  async function close(closeOpts: { force?: boolean } = {}): Promise<void> {
    if (closeOpts.force) {
      draining = true;
      while (waitQueue.length > 0) {
        const waiter = waitQueue.shift()!;
        if (!waiter.settled) {
          waiter.cleanup();
          waiter.reject(new ValdevraDatabaseError('POOL_CLOSED', 'Pool force closed'));
        }
      }
      for (const entry of Array.from(entries.values())) {
        await destroyEntry(entry, 'force_close');
      }
      closed = true;
      draining = false;
      while (drainResolvers.length > 0) {
        drainResolvers.shift()!();
      }
      return;
    }
    await drain();
  }

  const poolApi: DatabaseConnectionPool = {
    dialect,
    acquire,
    withConnection,
    query: (sql, params) => withConnection((conn) => conn.query(sql, params)),
    execute: (sql, params) => withConnection((conn) => conn.execute(sql, params)),
    transaction: (fn) => withConnection((conn) => conn.transaction(fn)),
    warmUp,
    evictIdle,
    getStats,
    drain,
    close,
    dispose: () => close(),
  };
  return attachAsyncDispose(poolApi, () => close());
}

// ---------------------------------------------------------------------------
// 2. Safe Database Retry Policies
// ---------------------------------------------------------------------------

export interface DatabaseRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterRatio?: number;
  operationKind?: 'read' | 'idempotent-write' | 'mutation';
  allowMutationRetry?: boolean;
  isRetryable?: (err: unknown) => boolean;
  signal?: AbortSignal;
  delayFn?: (ms: number) => Promise<void>;
  onRetry?: (info: { attempt: number; maxAttempts: number; delayMs: number; error: unknown }) => void;
}

const TRANSIENT_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  '40001',
  '40P01',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08006',
  'SQLITE_BUSY',
  'SQLITE_LOCKED',
  'POOL_TIMEOUT',
  'CONNECTION_FAILED',
]);

const NON_RETRYABLE_ERROR_CODES = new Set([
  'VALIDATION_ERROR',
  'UNIQUE_CONFLICT',
  'NOT_FOUND',
  'INVALID_QUERY',
  'POOL_CLOSED',
  '23505',
  '23503',
  '23502',
  '42601',
  '42P01',
]);

export function isTransientDatabaseError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    if (typeof err === 'string') {
      const lower = err.toLowerCase();
      return (
        lower.includes('deadlock') ||
        lower.includes('serialization') ||
        lower.includes('timeout') ||
        lower.includes('connection reset') ||
        lower.includes('database is locked') ||
        lower.includes('too many connections')
      );
    }
    return false;
  }

  const record = err as {
    retryable?: boolean;
    code?: string | number;
    sqlState?: string;
    message?: string;
    cause?: unknown;
  };
  if (record.retryable === true) return true;
  if (record.retryable === false) return false;

  const code = record.code !== undefined ? toSafeString(record.code).toUpperCase() : '';
  const sqlState = record.sqlState !== undefined ? toSafeString(record.sqlState).toUpperCase() : '';
  if (NON_RETRYABLE_ERROR_CODES.has(code) || NON_RETRYABLE_ERROR_CODES.has(sqlState)) {
    return false;
  }
  if (TRANSIENT_ERROR_CODES.has(code) || TRANSIENT_ERROR_CODES.has(sqlState)) {
    return true;
  }

  const msg = toSafeString(record.message ?? '').toLowerCase();
  if (
    msg.includes('deadlock') ||
    msg.includes('serialization failure') ||
    msg.includes('could not serialize') ||
    msg.includes('connection reset') ||
    msg.includes('connection terminated') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('database is locked') ||
    msg.includes('sqlite_busy') ||
    msg.includes('too many connections') ||
    msg.includes('timed out')
  ) {
    return true;
  }

  if (record.cause && record.cause !== err) {
    return isTransientDatabaseError(record.cause);
  }
  return false;
}

function defaultDelay(ms: number, signal?: AbortSignal): Promise<void> {
  const safeMs = normalizeRepoInt(ms, 0, 0, MAX_SAFE_DB_TIMER_MS);
  if (safeMs <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let unbindAbort: (() => void) | undefined;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      unbindAbort?.();
      unbindAbort = undefined;
      reject(new ValdevraDatabaseError('RETRY_EXHAUSTED', 'Database retry aborted'));
    };
    unbindAbort = bindAbortSignal(signal, onAbort);
    if (settled) return;
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unbindAbort?.();
      unbindAbort = undefined;
      resolve();
    }, safeMs);
  });
}

export async function withDatabaseRetry<T>(
  operation: (attempt: number) => Promise<T> | T,
  options: DatabaseRetryOptions = {}
): Promise<T> {
  const opKind = options.operationKind ?? 'read';
  const mutationAllowed = options.allowMutationRetry ?? false;
  const maxAttempts =
    opKind === 'mutation' && !mutationAllowed
      ? 1
      : normalizeRepoInt(options.maxAttempts, 3, 1);
  const baseDelayMs = normalizeRepoNum(options.baseDelayMs, 25, 0, MAX_SAFE_DB_TIMER_MS);
  const maxDelayMs = Math.max(
    baseDelayMs,
    normalizeRepoNum(options.maxDelayMs, 1000, 0, MAX_SAFE_DB_TIMER_MS)
  );
  const jitterRatio = normalizeRepoNum(options.jitterRatio, 0.2, 0, 1);
  const checkRetryable = options.isRetryable ?? isTransientDatabaseError;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.signal?.aborted) {
      throw new ValdevraDatabaseError('RETRY_EXHAUSTED', 'Database operation aborted', { cause: lastError });
    }
    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      const shouldRetry = attempt < maxAttempts && checkRetryable(err);
      if (!shouldRetry) {
        throw err;
      }
      const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitterSpan = exp * jitterRatio;
      const jitterOffset = jitterSpan > 0 ? (Math.random() * 2 - 1) * jitterSpan : 0;
      const delayMs = Math.max(0, Math.round(exp + jitterOffset));
      options.onRetry?.({ attempt, maxAttempts, delayMs, error: err });
      if (options.delayFn) {
        await options.delayFn(delayMs);
      } else {
        await defaultDelay(delayMs, options.signal);
      }
    }
  }
  throw lastError;
}

export function createRetryableDriver(
  driver: DatabaseDriverAdapter,
  options: Omit<DatabaseRetryOptions, 'operationKind' | 'allowMutationRetry'> & {
    retryMutations?: boolean;
    retryTransactions?: boolean;
  } = {}
): DatabaseDriverAdapter {
  const retryMutations = options.retryMutations ?? false;
  const retryTransactions = options.retryTransactions ?? false;

  return {
    dialect: driver.dialect,
    query: (sql, params) =>
      withDatabaseRetry(() => driver.query(sql, params), {
        ...options,
        operationKind: 'read',
      }),
    execute: (sql, params) =>
      withDatabaseRetry(() => driver.execute(sql, params), {
        ...options,
        operationKind: retryMutations ? 'idempotent-write' : 'mutation',
        allowMutationRetry: retryMutations,
      }),
    transaction: (fn) =>
      withDatabaseRetry(() => driver.transaction(fn), {
        ...options,
        operationKind: retryTransactions ? 'idempotent-write' : 'mutation',
        allowMutationRetry: retryTransactions,
      }),
  };
}

// ---------------------------------------------------------------------------
// 3. Structured Query Logging & Slow-Query Instrumentation
// ---------------------------------------------------------------------------

export interface DatabaseLogEvent {
  operation: 'query' | 'execute' | 'transaction';
  dialect: DatabaseDriverAdapter['dialect'];
  sql: string;
  paramCount: number;
  paramsSummary: string;
  durationMs: number;
  slow: boolean;
  ok: boolean;
  rowCount?: number;
  affectedRows?: number;
  errorMessage?: string;
  timestamp: string;
}

export interface DatabaseInstrumentationMetrics {
  totalQueries: number;
  totalExecutes: number;
  totalTransactions: number;
  errorCount: number;
  slowCount: number;
  totalDurationMs: number;
  avgDurationMs: number;
  maxDurationMs: number;
}

export interface DatabaseStructuredLoggerLike {
  debug?(message: string, context?: Record<string, unknown>): unknown;
  warn?(message: string, context?: Record<string, unknown>): unknown;
  error?(message: string, context?: Record<string, unknown>): unknown;
}

export interface InstrumentedDriverOptions {
  slowQueryMs?: number;
  exposeParams?: boolean;
  maxLogSqlLength?: number;
  logger?: DatabaseStructuredLoggerLike;
  onLog?: (event: DatabaseLogEvent) => void;
  onSlowQuery?: (event: DatabaseLogEvent) => void;
  now?: () => number;
}

export interface InstrumentedDatabaseDriver extends DatabaseDriverAdapter {
  getMetrics(): DatabaseInstrumentationMetrics;
  resetMetrics(): void;
}

const SENSITIVE_PARAM_PATTERN = /(password|secret|token|apikey|api_key|bearer|authorization|private_key)/i;

function formatLoggedSql(sql: string, maxLen: number): string {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen)}...`;
}

function summarizeLoggedParams(params: readonly unknown[], exposeParams: boolean): string {
  if (params.length === 0) return '[]';
  if (!exposeParams) {
    return `[REDACTED x${params.length}]`;
  }
  const safeItems = params.slice(0, 12).map((val) => {
    if (val === null || val === undefined) return val;
    if (typeof val === 'string') {
      if (SENSITIVE_PARAM_PATTERN.test(val)) return '[REDACTED]';
      return val.length > 64 ? `${val.slice(0, 64)}...` : val;
    }
    if (typeof val === 'number' || typeof val === 'boolean') return val;
    return '[Object]';
  });
  return JSON.stringify(safeItems);
}

export function createInstrumentedDriver(
  driver: DatabaseDriverAdapter,
  options: InstrumentedDriverOptions = {}
): InstrumentedDatabaseDriver {
  const slowQueryMs = normalizeRepoNum(options.slowQueryMs, 200, 0);
  const exposeParams = options.exposeParams ?? false;
  const maxLogSqlLength = normalizeRepoInt(options.maxLogSqlLength, 1000, 32);
  const now = options.now ?? (() => performance.now());

  let totalQueries = 0;
  let totalExecutes = 0;
  let totalTransactions = 0;
  let errorCount = 0;
  let slowCount = 0;
  let totalDurationMs = 0;
  let maxDurationMs = 0;

  function recordEvent(event: DatabaseLogEvent) {
    if (event.operation === 'query') totalQueries += 1;
    else if (event.operation === 'execute') totalExecutes += 1;
    else totalTransactions += 1;

    if (!event.ok) errorCount += 1;
    if (event.slow) slowCount += 1;
    totalDurationMs += event.durationMs;
    if (event.durationMs > maxDurationMs) maxDurationMs = event.durationMs;

    options.onLog?.(event);
    if (event.slow) {
      options.onSlowQuery?.(event);
      options.logger?.warn?.('Slow database operation detected', event as unknown as Record<string, unknown>);
    } else if (!event.ok) {
      options.logger?.error?.('Database operation failed', event as unknown as Record<string, unknown>);
    } else {
      options.logger?.debug?.('Database operation completed', event as unknown as Record<string, unknown>);
    }
  }

  function wrapAdapter(target: DatabaseDriverAdapter): DatabaseDriverAdapter {
    return {
      dialect: target.dialect,
      async query<Row extends Record<string, unknown> = Record<string, unknown>>(
        sql: string,
        params: readonly unknown[] = []
      ): Promise<DatabaseQueryResult<Row>> {
        const started = now();
        try {
          const res = await target.query<Row>(sql, params);
          const durationMs = Number(Math.max(0, now() - started).toFixed(3));
          recordEvent({
            operation: 'query',
            dialect: target.dialect,
            sql: formatLoggedSql(sql, maxLogSqlLength),
            paramCount: params.length,
            paramsSummary: summarizeLoggedParams(params, exposeParams),
            durationMs,
            slow: durationMs >= slowQueryMs,
            ok: true,
            rowCount: res.rowCount,
            timestamp: new Date().toISOString(),
          });
          return res;
        } catch (err) {
          const durationMs = Number(Math.max(0, now() - started).toFixed(3));
          recordEvent({
            operation: 'query',
            dialect: target.dialect,
            sql: formatLoggedSql(sql, maxLogSqlLength),
            paramCount: params.length,
            paramsSummary: summarizeLoggedParams(params, exposeParams),
            durationMs,
            slow: durationMs >= slowQueryMs,
            ok: false,
            errorMessage: formatErrorMessage(err),
            timestamp: new Date().toISOString(),
          });
          throw err;
        }
      },
      async execute(sql: string, params: readonly unknown[] = []): Promise<{ affectedRows: number }> {
        const started = now();
        try {
          const res = await target.execute(sql, params);
          const durationMs = Number(Math.max(0, now() - started).toFixed(3));
          recordEvent({
            operation: 'execute',
            dialect: target.dialect,
            sql: formatLoggedSql(sql, maxLogSqlLength),
            paramCount: params.length,
            paramsSummary: summarizeLoggedParams(params, exposeParams),
            durationMs,
            slow: durationMs >= slowQueryMs,
            ok: true,
            affectedRows: res.affectedRows,
            timestamp: new Date().toISOString(),
          });
          return res;
        } catch (err) {
          const durationMs = Number(Math.max(0, now() - started).toFixed(3));
          recordEvent({
            operation: 'execute',
            dialect: target.dialect,
            sql: formatLoggedSql(sql, maxLogSqlLength),
            paramCount: params.length,
            paramsSummary: summarizeLoggedParams(params, exposeParams),
            durationMs,
            slow: durationMs >= slowQueryMs,
            ok: false,
            errorMessage: formatErrorMessage(err),
            timestamp: new Date().toISOString(),
          });
          throw err;
        }
      },
      async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T> {
        const started = now();
        try {
          const result = await target.transaction(async (rawTx) => fn(wrapAdapter(rawTx)));
          const durationMs = Number(Math.max(0, now() - started).toFixed(3));
          recordEvent({
            operation: 'transaction',
            dialect: target.dialect,
            sql: 'TRANSACTION',
            paramCount: 0,
            paramsSummary: '[]',
            durationMs,
            slow: durationMs >= slowQueryMs,
            ok: true,
            timestamp: new Date().toISOString(),
          });
          return result;
        } catch (err) {
          const durationMs = Number(Math.max(0, now() - started).toFixed(3));
          recordEvent({
            operation: 'transaction',
            dialect: target.dialect,
            sql: 'TRANSACTION',
            paramCount: 0,
            paramsSummary: '[]',
            durationMs,
            slow: durationMs >= slowQueryMs,
            ok: false,
            errorMessage: formatErrorMessage(err),
            timestamp: new Date().toISOString(),
          });
          throw err;
        }
      },
    };
  }

  const root = wrapAdapter(driver);

  return {
    dialect: root.dialect,
    query: root.query,
    execute: root.execute,
    transaction: root.transaction,
    getMetrics(): DatabaseInstrumentationMetrics {
      const totalOps = totalQueries + totalExecutes + totalTransactions;
      return {
        totalQueries,
        totalExecutes,
        totalTransactions,
        errorCount,
        slowCount,
        totalDurationMs: Number(totalDurationMs.toFixed(3)),
        avgDurationMs: totalOps > 0 ? Number((totalDurationMs / totalOps).toFixed(3)) : 0,
        maxDurationMs: Number(maxDurationMs.toFixed(3)),
      };
    },
    resetMetrics() {
      totalQueries = 0;
      totalExecutes = 0;
      totalTransactions = 0;
      errorCount = 0;
      slowCount = 0;
      totalDurationMs = 0;
      maxDurationMs = 0;
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Read/Write Replica Separation & Failover Router
// ---------------------------------------------------------------------------

export type ReplicaStrategy = 'round-robin' | 'first-healthy';

export interface ReplicaHealthSnapshot {
  index: number;
  healthy: boolean;
  failures: number;
  lastError?: string;
  unhealthyUntil: number | null;
}

export interface ReadWriteDatabaseOptions {
  primary: DatabaseDriverAdapter;
  replicas?: DatabaseDriverAdapter[];
  strategy?: ReplicaStrategy;
  fallbackToPrimary?: boolean;
  stickToPrimaryMs?: number;
  replicaCooldownMs?: number;
  now?: () => number;
  onReplicaFailover?: (info: {
    replicaIndex: number;
    error: unknown;
    fallbackTarget: 'replica' | 'primary' | 'none';
  }) => void;
}

export interface ReadWriteDatabase extends DatabaseDriverAdapter {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
    options?: { consistency?: 'eventual' | 'strong' }
  ): Promise<DatabaseQueryResult<Row>>;
  queryPrimary<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[]
  ): Promise<DatabaseQueryResult<Row>>;
  queryReplica<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[]
  ): Promise<DatabaseQueryResult<Row>>;
  getReplicaStatus(): ReplicaHealthSnapshot[];
  markReplicaHealthy(index?: number): void;
  close(): Promise<void>;
}

interface ClosableDatabaseLike {
  close?: () => Promise<void> | void;
  drain?: () => Promise<void> | void;
}

export function createReadWriteDatabase(options: ReadWriteDatabaseOptions): ReadWriteDatabase {
  const primary = options.primary;
  const replicas = [...(options.replicas ?? [])];
  const strategy: ReplicaStrategy = options.strategy ?? 'round-robin';
  const fallbackToPrimary = options.fallbackToPrimary ?? true;
  const stickToPrimaryMs = normalizeRepoNum(options.stickToPrimaryMs, 0, 0);
  const replicaCooldownMs = normalizeRepoNum(options.replicaCooldownMs, 15_000, 0);
  const now = options.now ?? (() => Date.now());

  interface ReplicaState {
    adapter: DatabaseDriverAdapter;
    healthy: boolean;
    failures: number;
    lastError?: string;
    unhealthyUntil: number | null;
  }

  const replicaStates: ReplicaState[] = replicas.map((adapter) => ({
    adapter,
    healthy: true,
    failures: 0,
    unhealthyUntil: null,
  }));

  let rrCursor = 0;
  let lastWriteAt: number | null = null;

  function refreshReplicaCooldowns() {
    const ts = now();
    for (const st of replicaStates) {
      if (!st.healthy && st.unhealthyUntil !== null && ts >= st.unhealthyUntil) {
        st.healthy = true;
        st.unhealthyUntil = null;
      }
    }
  }

  function orderedCandidateIndices(): number[] {
    if (replicaStates.length === 0) return [];
    refreshReplicaCooldowns();
    const healthyIndices: number[] = [];
    for (let i = 0; i < replicaStates.length; i++) {
      if (replicaStates[i].healthy) {
        healthyIndices.push(i);
      }
    }
    if (healthyIndices.length === 0) return [];
    if (strategy === 'first-healthy') return healthyIndices;
    const startOffset = rrCursor % replicaStates.length;
    rrCursor = (rrCursor + 1) % replicaStates.length;
    return [
      ...healthyIndices.filter((i) => i >= startOffset),
      ...healthyIndices.filter((i) => i < startOffset),
    ];
  }

  function shouldStickToPrimary(): boolean {
    if (stickToPrimaryMs <= 0 || lastWriteAt === null) return false;
    return now() - lastWriteAt <= stickToPrimaryMs;
  }

  async function runOnReplicas<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params: readonly unknown[],
    allowPrimaryFallback: boolean
  ): Promise<DatabaseQueryResult<Row>> {
    const candidates = orderedCandidateIndices();
    if (candidates.length === 0) {
      if (allowPrimaryFallback) {
        return primary.query<Row>(sql, params);
      }
      throw new ValdevraDatabaseError('REPLICA_UNAVAILABLE', 'No healthy read replicas available');
    }

    let lastErr: unknown;
    for (let c = 0; c < candidates.length; c++) {
      const idx = candidates[c];
      const st = replicaStates[idx];
      try {
        const res = await st.adapter.query<Row>(sql, params);
        st.healthy = true;
        st.failures = 0;
        st.lastError = undefined;
        st.unhealthyUntil = null;
        return res;
      } catch (err) {
        lastErr = err;
        st.healthy = false;
        st.failures += 1;
        st.lastError = formatErrorMessage(err);
        st.unhealthyUntil = now() + replicaCooldownMs;
        const hasMoreReplicas = c < candidates.length - 1;
        options.onReplicaFailover?.({
          replicaIndex: idx,
          error: err,
          fallbackTarget: hasMoreReplicas ? 'replica' : allowPrimaryFallback ? 'primary' : 'none',
        });
      }
    }

    if (allowPrimaryFallback) {
      return primary.query<Row>(sql, params);
    }
    throw new ValdevraDatabaseError(
      'REPLICA_UNAVAILABLE',
      `All read replicas failed: ${formatErrorMessage(lastErr)}`,
      { cause: lastErr }
    );
  }

  return {
    dialect: primary.dialect,
    async query<Row extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = [],
      queryOpts?: { consistency?: 'eventual' | 'strong' }
    ): Promise<DatabaseQueryResult<Row>> {
      if (queryOpts?.consistency === 'strong' || shouldStickToPrimary() || replicaStates.length === 0) {
        return primary.query<Row>(sql, params);
      }
      return runOnReplicas<Row>(sql, params, fallbackToPrimary);
    },
    queryPrimary<Row extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = []
    ): Promise<DatabaseQueryResult<Row>> {
      return primary.query<Row>(sql, params);
    },
    queryReplica<Row extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = []
    ): Promise<DatabaseQueryResult<Row>> {
      return runOnReplicas<Row>(sql, params, false);
    },
    async execute(sql: string, params: readonly unknown[] = []): Promise<{ affectedRows: number }> {
      const res = await primary.execute(sql, params);
      lastWriteAt = now();
      return res;
    },
    async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T> {
      const res = await primary.transaction(fn);
      lastWriteAt = now();
      return res;
    },
    getReplicaStatus(): ReplicaHealthSnapshot[] {
      refreshReplicaCooldowns();
      return replicaStates.map((st, index) => ({
        index,
        healthy: st.healthy,
        failures: st.failures,
        lastError: st.lastError,
        unhealthyUntil: st.unhealthyUntil,
      }));
    },
    markReplicaHealthy(index?: number) {
      if (index !== undefined) {
        const target = replicaStates[index];
        if (target) {
          target.healthy = true;
          target.failures = 0;
          target.lastError = undefined;
          target.unhealthyUntil = null;
        }
        return;
      }
      for (const st of replicaStates) {
        st.healthy = true;
        st.failures = 0;
        st.lastError = undefined;
        st.unhealthyUntil = null;
      }
    },
    async close(): Promise<void> {
      const targets: ClosableDatabaseLike[] = [
        primary as unknown as ClosableDatabaseLike,
        ...replicas.map((r) => r as unknown as ClosableDatabaseLike),
      ];
      await Promise.allSettled(
        targets.map((t) => (typeof t.close === 'function' ? t.close() : t.drain?.()))
      );
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Multiple Named Database Connection Registry
// ---------------------------------------------------------------------------

export interface DatabaseRegistryEntry {
  name: string;
  dialect: DatabaseDriverAdapter['dialect'];
  role?: string;
}

export interface DatabaseRegistry {
  register(
    name: string,
    driver: DatabaseDriverAdapter,
    options?: { role?: string; overwrite?: boolean }
  ): DatabaseRegistry;
  get(name: string): DatabaseDriverAdapter | null;
  require(name: string): DatabaseDriverAdapter;
  has(name: string): boolean;
  list(): DatabaseRegistryEntry[];
  unregister(name: string, options?: { close?: boolean }): Promise<boolean>;
  checkAllHealth(options?: DatabaseHealthOptions): Promise<{
    status: DatabaseHealthStatus;
    connections: Record<string, DatabaseHealthReport>;
  }>;
  closeAll(): Promise<void>;
  dispose(): Promise<void>;
}

export function createDatabaseRegistry(): DatabaseRegistry {
  const registry = new Map<string, { driver: DatabaseDriverAdapter; role?: string }>();

  const api: DatabaseRegistry = {
    register(name, driver, opts = {}) {
      const safeOpts = isPlainRecord(opts) ? opts : {};
      const trimmed = typeof name === 'string' ? name.trim() : '';
      if (!trimmed || UNSAFE_IDENTIFIER_NAMES.has(trimmed)) {
        throw new ValdevraDatabaseError(
          'CONNECTION_FAILED',
          trimmed
            ? `Unsafe database connection name "${trimmed}"`
            : 'Database connection name cannot be empty'
        );
      }
      if (registry.has(trimmed) && !safeOpts.overwrite) {
        throw new ValdevraDatabaseError(
          'CONNECTION_FAILED',
          `Database connection "${trimmed}" is already registered`
        );
      }
      registry.set(trimmed, {
        driver,
        role: typeof safeOpts.role === 'string' ? safeOpts.role : undefined,
      });
      return api;
    },
    get(name) {
      return typeof name === 'string' ? registry.get(name)?.driver ?? null : null;
    },
    require(name) {
      const entry = typeof name === 'string' ? registry.get(name) : undefined;
      if (!entry) {
        throw new ValdevraDatabaseError(
          'CONNECTION_NOT_FOUND',
          `Database connection "${toSafeString(name)}" is not registered`
        );
      }
      return entry.driver;
    },
    has(name) {
      return typeof name === 'string' && registry.has(name);
    },
    list() {
      return Array.from(registry.entries()).map(([name, entry]) => ({
        name,
        dialect: entry.driver.dialect,
        role: entry.role,
      }));
    },
    async unregister(name, opts = {}) {
      const existing = registry.get(name);
      if (!existing) return false;
      registry.delete(name);
      if (opts.close) {
        const closable = existing.driver as unknown as ClosableDatabaseLike;
        if (typeof closable.close === 'function') {
          await closable.close();
        } else if (typeof closable.drain === 'function') {
          await closable.drain();
        }
      }
      return true;
    },
    async checkAllHealth(healthOpts = {}) {
      const entriesList = Array.from(registry.entries());
      const reports = await Promise.all(
        entriesList.map(async ([name, entry]) => [name, await checkDatabaseHealth(entry.driver, healthOpts)] as const)
      );
      const connections: Record<string, DatabaseHealthReport> = {};
      let overall: DatabaseHealthStatus = 'healthy';
      for (const [name, report] of reports) {
        if (!UNSAFE_IDENTIFIER_NAMES.has(name)) {
          setOwn(connections, name, report);
        }
        if (report.status === 'unhealthy') {
          overall = 'unhealthy';
        } else if (report.status === 'degraded' && overall === 'healthy') {
          overall = 'degraded';
        }
      }
      return { status: overall, connections };
    },
    async closeAll() {
      const current = Array.from(registry.values());
      registry.clear();
      await Promise.allSettled(
        current.map((entry) => {
          const closable = entry.driver as unknown as ClosableDatabaseLike;
          if (typeof closable.close === 'function') return closable.close();
          if (typeof closable.drain === 'function') return closable.drain();
          return undefined;
        })
      );
    },
    dispose: () => api.closeAll(),
  };

  return attachAsyncDispose(api, () => api.closeAll());
}

// ---------------------------------------------------------------------------
// 6. Unit-of-Work Pattern
// ---------------------------------------------------------------------------

export interface UnitOfWorkRepositoryLike<TRecord extends Record<string, unknown> = Record<string, unknown>> {
  table: TableDefinition<TRecord>;
  insert(input: unknown): TRecord;
  insertOn(driver: DatabaseDriverAdapter, input: unknown): Promise<TRecord>;
  update(id: string, patch: Partial<TRecord>): TRecord;
  updateOn(driver: DatabaseDriverAdapter, id: string, patch: Partial<TRecord>): Promise<TRecord>;
  delete(id: string): boolean;
  deleteOn(driver: DatabaseDriverAdapter, id: string): Promise<boolean>;
  all(): TRecord[];
  clear(): void;
}

export type UnitOfWorkChangeKind = 'insert' | 'update' | 'delete' | 'custom';

export interface UnitOfWorkChangeSummary {
  kind: UnitOfWorkChangeKind;
  table?: string;
  id?: string;
  label?: string;
}

export interface UnitOfWorkCommitResult {
  operationsCommitted: number;
  durationMs: number;
}

export interface UnitOfWorkOptions {
  driver?: DatabaseDriverAdapter;
  syncMemory?: boolean;
}

export type UnitOfWorkStatus = 'idle' | 'committing' | 'committed' | 'rolled_back';

export interface UnitOfWork {
  registerNew<TRecord extends Record<string, unknown>>(
    repo: UnitOfWorkRepositoryLike<TRecord>,
    record: TRecord
  ): UnitOfWork;
  registerDirty<TRecord extends Record<string, unknown>>(
    repo: UnitOfWorkRepositoryLike<TRecord>,
    id: string,
    patch: Partial<TRecord>
  ): UnitOfWork;
  registerDeleted<TRecord extends Record<string, unknown>>(
    repo: UnitOfWorkRepositoryLike<TRecord>,
    id: string
  ): UnitOfWork;
  addOperation(
    fn: (tx: DatabaseDriverAdapter | null) => Promise<void> | void,
    label?: string
  ): UnitOfWork;
  onBeforeCommit(hook: () => Promise<void> | void): () => void;
  onAfterCommit(hook: (result: UnitOfWorkCommitResult) => Promise<void> | void): () => void;
  onRollback(hook: (error?: unknown) => Promise<void> | void): () => void;
  commit(): Promise<UnitOfWorkCommitResult>;
  rollback(): Promise<void>;
  reset(): void;
  getPendingCount(): number;
  getChanges(): UnitOfWorkChangeSummary[];
  getStatus(): UnitOfWorkStatus;
  dispose(): Promise<void>;
}

export function createUnitOfWork(
  driverOrOptions?: DatabaseDriverAdapter | UnitOfWorkOptions
): UnitOfWork {
  const normalizedOpts: UnitOfWorkOptions =
    driverOrOptions && 'query' in driverOrOptions && 'transaction' in driverOrOptions
      ? { driver: driverOrOptions }
      : (driverOrOptions as UnitOfWorkOptions | undefined) ?? {};

  const driver = normalizedOpts.driver ?? null;
  const syncMemory = normalizedOpts.syncMemory ?? !driver;

  type StagedEntry =
    | { kind: 'insert'; repo: UnitOfWorkRepositoryLike<any>; record: Record<string, unknown> }
    | { kind: 'update'; repo: UnitOfWorkRepositoryLike<any>; id: string; patch: Record<string, unknown> }
    | { kind: 'delete'; repo: UnitOfWorkRepositoryLike<any>; id: string }
    | { kind: 'custom'; label?: string; fn: (tx: DatabaseDriverAdapter | null) => Promise<void> | void };

  let staged: StagedEntry[] = [];
  let status: UnitOfWorkStatus = 'idle';
  const beforeCommitHooks: Array<() => Promise<void> | void> = [];
  const afterCommitHooks: Array<(result: UnitOfWorkCommitResult) => Promise<void> | void> = [];
  const rollbackHooks: Array<(error?: unknown) => Promise<void> | void> = [];

  function assertAcceptingChanges() {
    if (status === 'committing') {
      throw new ValdevraDatabaseError('UNIT_OF_WORK_ERROR', 'UnitOfWork is currently committing');
    }
    if (status === 'committed') {
      throw new ValdevraDatabaseError(
        'UNIT_OF_WORK_ERROR',
        'UnitOfWork is already committed; call reset() before staging new changes'
      );
    }
  }

  function snapshotInvolvedRepos() {
    const snapshots = new Map<UnitOfWorkRepositoryLike<any>, Array<Record<string, unknown>>>();
    if (!syncMemory) return snapshots;
    for (const item of staged) {
      if (item.kind !== 'custom' && !snapshots.has(item.repo)) {
        snapshots.set(item.repo, item.repo.all());
      }
    }
    return snapshots;
  }

  function restoreInvolvedRepos(
    snapshots: Map<UnitOfWorkRepositoryLike<any>, Array<Record<string, unknown>>>
  ) {
    for (const [repo, rows] of snapshots.entries()) {
      repo.clear();
      for (const row of rows) {
        repo.insert(row);
      }
    }
  }

  async function runRollbackHooks(error?: unknown) {
    for (const hook of rollbackHooks) {
      try {
        await hook(error);
      } catch {
        // Never mask the original rollback cause
      }
    }
  }

  const api: UnitOfWork = {
    registerNew(repo, record) {
      assertAcceptingChanges();
      const safeRecord = assertPlainRecord(record, 'UnitOfWork.registerNew record', true);
      staged.push({ kind: 'insert', repo, record: { ...safeRecord } });
      return api;
    },
    registerDirty(repo, id, patch) {
      assertAcceptingChanges();
      const pk = assertPrimaryKeyString(id, repo.table.name);
      const safePatch = assertPlainRecord(patch, 'UnitOfWork.registerDirty patch', true);
      staged.push({ kind: 'update', repo, id: pk, patch: { ...safePatch } });
      return api;
    },
    registerDeleted(repo, id) {
      assertAcceptingChanges();
      const pk = assertPrimaryKeyString(id, repo.table.name);
      staged.push({ kind: 'delete', repo, id: pk });
      return api;
    },
    addOperation(fn, label) {
      assertAcceptingChanges();
      staged.push({ kind: 'custom', fn, label });
      return api;
    },
    onBeforeCommit(hook) {
      beforeCommitHooks.push(hook);
      return () => {
        const idx = beforeCommitHooks.indexOf(hook);
        if (idx >= 0) beforeCommitHooks.splice(idx, 1);
      };
    },
    onAfterCommit(hook) {
      afterCommitHooks.push(hook);
      return () => {
        const idx = afterCommitHooks.indexOf(hook);
        if (idx >= 0) afterCommitHooks.splice(idx, 1);
      };
    },
    onRollback(hook) {
      rollbackHooks.push(hook);
      return () => {
        const idx = rollbackHooks.indexOf(hook);
        if (idx >= 0) rollbackHooks.splice(idx, 1);
      };
    },
    async commit() {
      assertAcceptingChanges();
      const start = performance.now();
      status = 'committing';
      const batch = [...staged];
      const snapshots = snapshotInvolvedRepos();

      try {
        for (const hook of beforeCommitHooks) {
          await hook();
        }

        if (driver) {
          await driver.transaction(async (tx) => {
            for (const item of batch) {
              if (item.kind === 'insert') {
                await item.repo.insertOn(tx, item.record);
              } else if (item.kind === 'update') {
                await item.repo.updateOn(tx, item.id, item.patch);
              } else if (item.kind === 'delete') {
                await item.repo.deleteOn(tx, item.id);
              } else {
                await item.fn(tx);
              }
            }
          });
        }

        if (syncMemory) {
          for (const item of batch) {
            if (item.kind === 'insert') {
              item.repo.insert(item.record);
            } else if (item.kind === 'update') {
              item.repo.update(item.id, item.patch);
            } else if (item.kind === 'delete') {
              const removed = item.repo.delete(item.id);
              if (!removed) {
                throw new ValdevraRepositoryError(
                  'NOT_FOUND',
                  `Record "${item.id}" not found in "${item.repo.table.name}"`
                );
              }
            } else if (!driver) {
              await item.fn(null);
            }
          }
        }

        status = 'committed';
        staged = [];
        const result: UnitOfWorkCommitResult = {
          operationsCommitted: batch.length,
          durationMs: Number((performance.now() - start).toFixed(3)),
        };
        for (const hook of afterCommitHooks) {
          await hook(result);
        }
        return result;
      } catch (err) {
        if (syncMemory) {
          restoreInvolvedRepos(snapshots);
        }
        status = 'rolled_back';
        await runRollbackHooks(err);
        throw err;
      }
    },
    async rollback() {
      if (status === 'committing') {
        throw new ValdevraDatabaseError('UNIT_OF_WORK_ERROR', 'Cannot rollback UnitOfWork while committing');
      }
      staged = [];
      status = 'rolled_back';
      await runRollbackHooks();
    },
    reset() {
      if (status === 'committing') {
        throw new ValdevraDatabaseError('UNIT_OF_WORK_ERROR', 'Cannot reset UnitOfWork while committing');
      }
      staged = [];
      status = 'idle';
    },
    getPendingCount() {
      return staged.length;
    },
    getChanges(): UnitOfWorkChangeSummary[] {
      return staged.map((item) => {
        if (item.kind === 'insert') {
          const pk = item.repo.table.primaryKey;
          return {
            kind: 'insert',
            table: item.repo.table.name,
            id: item.record[pk] !== undefined ? toSafeString(item.record[pk]) : undefined,
          };
        }
        if (item.kind === 'update' || item.kind === 'delete') {
          return {
            kind: item.kind,
            table: item.repo.table.name,
            id: item.id,
          };
        }
        return { kind: 'custom', label: item.label };
      });
    },
    getStatus() {
      return status;
    },
    async dispose() {
      if (status === 'idle' && staged.length > 0) {
        await api.rollback();
      }
    },
  };

  return attachAsyncDispose(api, () => api.dispose());
}

// ---------------------------------------------------------------------------
// 7. Database Health Checks & Telemetry Readiness Probes
// ---------------------------------------------------------------------------

export type DatabaseHealthStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface DatabaseHealthOptions {
  timeoutMs?: number;
  probeSql?: string;
  signal?: AbortSignal;
}

export interface DatabaseHealthReport {
  status: DatabaseHealthStatus;
  dialect: DatabaseDriverAdapter['dialect'];
  latencyMs: number;
  checkedAt: string;
  error?: string;
  pool?: DatabasePoolStats;
  replicas?: ReplicaHealthSnapshot[];
}

export async function checkDatabaseHealth(
  target: DatabaseDriverAdapter,
  options: DatabaseHealthOptions = {}
): Promise<DatabaseHealthReport> {
  const timeoutMs = normalizeRepoInt(options.timeoutMs, 2000, 1, MAX_SAFE_DB_TIMER_MS);
  const probeSql = options.probeSql ?? 'SELECT 1';
  const start = performance.now();
  const checkedAt = new Date().toISOString();

  const poolHolder = target as DatabaseDriverAdapter & { getStats?: () => DatabasePoolStats };
  const replicaHolder = target as DatabaseDriverAdapter & {
    queryPrimary?: DatabaseDriverAdapter['query'];
    getReplicaStatus?: () => ReplicaHealthSnapshot[];
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  let unbindAbort: (() => void) | undefined;
  const runProbe = async (): Promise<void> => {
    if (options.signal?.aborted) {
      throw new ValdevraDatabaseError('HEALTH_CHECK_FAILED', 'Health check aborted');
    }
    if (typeof replicaHolder.queryPrimary === 'function') {
      await replicaHolder.queryPrimary(probeSql);
      return;
    }
    await target.query(probeSql);
  };

  const timeoutPromise = new Promise<never>((_, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      unbindAbort?.();
      unbindAbort = undefined;
      reject(new ValdevraDatabaseError('HEALTH_CHECK_FAILED', 'Health check aborted'));
    };
    unbindAbort = bindAbortSignal(options.signal, onAbort);
    if (settled) return;
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unbindAbort?.();
      unbindAbort = undefined;
      reject(new ValdevraDatabaseError('HEALTH_CHECK_FAILED', `Database health probe timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    await Promise.race([runProbe(), timeoutPromise]);
    const latencyMs = Number((performance.now() - start).toFixed(3));
    const poolStats = typeof poolHolder.getStats === 'function' ? poolHolder.getStats() : undefined;
    const replicaStats =
      typeof replicaHolder.getReplicaStatus === 'function' ? replicaHolder.getReplicaStatus() : undefined;

    let status: DatabaseHealthStatus = 'healthy';
    if (poolStats && (poolStats.closed || poolStats.draining)) {
      status = 'unhealthy';
    } else if (poolStats && poolStats.waiting > 0 && poolStats.idle === 0) {
      status = 'degraded';
    } else if (replicaStats && replicaStats.length > 0 && replicaStats.some((r) => !r.healthy)) {
      status = 'degraded';
    }

    return {
      status,
      dialect: target.dialect,
      latencyMs,
      checkedAt,
      ...(poolStats ? { pool: poolStats } : {}),
      ...(replicaStats ? { replicas: replicaStats } : {}),
    };
  } catch (err) {
    const latencyMs = Number((performance.now() - start).toFixed(3));
    const poolStats = typeof poolHolder.getStats === 'function' ? poolHolder.getStats() : undefined;
    const replicaStats =
      typeof replicaHolder.getReplicaStatus === 'function' ? replicaHolder.getReplicaStatus() : undefined;
    return {
      status: 'unhealthy',
      dialect: target.dialect,
      latencyMs,
      checkedAt,
      error: formatErrorMessage(err),
      ...(poolStats ? { pool: poolStats } : {}),
      ...(replicaStats ? { replicas: replicaStats } : {}),
    };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    unbindAbort?.();
    unbindAbort = undefined;
  }
}

export function createDatabaseHealthProbe(
  target: DatabaseDriverAdapter,
  options: Omit<DatabaseHealthOptions, 'signal'> = {}
) {
  return async (context?: { signal?: AbortSignal }) => {
    const report = await checkDatabaseHealth(target, {
      ...options,
      signal: context?.signal,
    });
    return {
      status: report.status,
      message:
        report.error ??
        `Database (${report.dialect}) ${report.status} in ${report.latencyMs}ms`,
      details: {
        dialect: report.dialect,
        latencyMs: report.latencyMs,
        ...(report.pool ? { pool: report.pool } : {}),
        ...(report.replicas ? { replicas: report.replicas } : {}),
      },
    };
  };
}

