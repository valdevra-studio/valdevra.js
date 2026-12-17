import type { Schema } from './validator.ts';
import type { DatabaseDriverAdapter } from './adapters.ts';

const SAFE_SQL_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function assertSafeIdentifier(identifier: string, label: string): string {
  if (!SAFE_SQL_IDENTIFIER.test(identifier)) {
    throw new Error(`Invalid SQL ${label} identifier: "${identifier}"`);
  }
  return identifier;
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
  if (!where) return clauses;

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
      params.push(`%${rawCondition.contains}%`);
      clauses.push(`${field} LIKE ${placeholderFor(dialect, params.length)}`);
    }
    if (rawCondition.startsWith !== undefined) {
      params.push(`${escapeLikePattern(rawCondition.startsWith)}%`);
      clauses.push(`${field} LIKE ${placeholderFor(dialect, params.length)} ESCAPE '\\'`);
    }
    if (rawCondition.endsWith !== undefined) {
      params.push(`%${escapeLikePattern(rawCondition.endsWith)}`);
      clauses.push(`${field} LIKE ${placeholderFor(dialect, params.length)} ESCAPE '\\'`);
    }
    if (rawCondition.in !== undefined) {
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
  const dialect = options.dialect ?? 'postgres';
  const tableName = assertSafeIdentifier(options.table, 'table');
  const selectCols =
    options.select && options.select.length > 0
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
    params.push(Math.max(0, Math.floor(options.limit)));
    sql += ` LIMIT ${placeholderFor(dialect, params.length)}`;
  }
  if (options.offset !== undefined) {
    params.push(Math.max(0, Math.floor(options.offset)));
    sql += ` OFFSET ${placeholderFor(dialect, params.length)}`;
  }

  return { sql, params };
}

export function compileAggregateSql<TRecord extends Record<string, unknown>>(
  options: AggregateQueryOptions<TRecord>
): CompiledSqlResult {
  const dialect = options.dialect ?? 'postgres';
  const tableName = assertSafeIdentifier(options.table, 'table');
  const opSql = options.fn.toUpperCase();
  const alias = assertSafeIdentifier(options.alias ?? 'value', 'alias');

  let aggExpr = 'COUNT(*)';
  if (options.fn !== 'count') {
    if (!options.field) {
      throw new Error(`Aggregate "${opSql}" requires a target field`);
    }
    aggExpr = `${opSql}(${assertSafeIdentifier(options.field, 'aggregate column')})`;
  } else if (options.field) {
    aggExpr = `COUNT(${assertSafeIdentifier(options.field, 'aggregate column')})`;
  }

  const groupCols = (options.groupBy ?? []).map((col) => assertSafeIdentifier(col, 'groupBy column'));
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
    params.push(Math.max(0, Math.floor(options.limit)));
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
  if (records.length === 0) {
    throw new Error(`Cannot compile batch INSERT for "${tableName}" with empty records array`);
  }
  const keys = Object.keys(records[0]).map((k) => assertSafeIdentifier(k, 'column'));
  if (keys.length === 0) {
    throw new Error(`Cannot compile batch INSERT for "${tableName}" with empty record fields`);
  }
  const params: unknown[] = [];
  const tupleStrings = records.map((rec) => {
    const rowPlaceholders = keys.map((col) => {
      params.push(rec[col]);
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
  assertSafeIdentifier(def.name, 'table');
  assertSafeIdentifier(def.primaryKey, 'primaryKey');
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

function matchesWhere<TRecord extends Record<string, unknown>>(
  row: TRecord,
  where?: WhereFilter<TRecord>
): boolean {
  if (!where) return true;
  for (const [key, rawCond] of Object.entries(where)) {
    if (rawCond === undefined) continue;
    const actual = row[key];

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
    if (rawCond.gt !== undefined && !(Number(actual) > Number(rawCond.gt))) return false;
    if (rawCond.gte !== undefined && !(Number(actual) >= Number(rawCond.gte))) return false;
    if (rawCond.lt !== undefined && !(Number(actual) < Number(rawCond.lt))) return false;
    if (rawCond.lte !== undefined && !(Number(actual) <= Number(rawCond.lte))) return false;
    if (rawCond.in !== undefined && !rawCond.in.includes(actual)) return false;
    if (rawCond.notIn !== undefined && rawCond.notIn.includes(actual)) return false;
    if (
      rawCond.contains !== undefined &&
      !String(actual ?? '')
        .toLowerCase()
        .includes(rawCond.contains.toLowerCase())
    ) {
      return false;
    }
    if (
      rawCond.startsWith !== undefined &&
      !String(actual ?? '')
        .toLowerCase()
        .startsWith(rawCond.startsWith.toLowerCase())
    ) {
      return false;
    }
    if (
      rawCond.endsWith !== undefined &&
      !String(actual ?? '')
        .toLowerCase()
        .endsWith(rawCond.endsWith.toLowerCase())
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
  if (typeof av === 'number' && typeof bv === 'number') {
    return (av - bv) * mult;
  }
  return String(av ?? '').localeCompare(String(bv ?? '')) * mult;
}

export function createRepository<TRecord extends Record<string, unknown>>(
  tableDef: TableDefinition<TRecord>,
  options: { dialect?: SqlDialect; initialRows?: TRecord[] } = {}
) {
  const dialect = options.dialect ?? 'postgres';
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
    const pkVal = String(candidate[tableDef.primaryKey]);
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
    const pk = String(validated[tableDef.primaryKey]);
    const stored = { ...validated };
    rows.set(pk, stored);
    return { ...stored };
  }

  function insertMany(inputs: unknown[]): TRecord[] {
    if (inputs.length === 0) return [];
    const staged = new Map<string, TRecord>();
    for (const [k, v] of rows.entries()) {
      staged.set(k, { ...v });
    }
    const inserted: TRecord[] = [];
    for (const input of inputs) {
      const validated = validateRecord(input);
      assertUniqueConstraintsInMap(staged, validated);
      const pk = String(validated[tableDef.primaryKey]);
      const stored = { ...validated };
      staged.set(pk, stored);
      inserted.push({ ...stored });
    }
    rows = staged;
    return inserted;
  }

  function upsert(input: unknown): TRecord {
    const validated = validateRecord(input);
    const pk = String(validated[tableDef.primaryKey]);
    assertUniqueConstraintsInMap(rows, validated, rows.has(pk) ? pk : undefined);
    const stored = { ...validated };
    rows.set(pk, stored);
    return { ...stored };
  }

  if (options.initialRows) {
    for (const initial of options.initialRows) {
      insert(initial);
    }
  }

  function findById(id: string): TRecord | null {
    const found = rows.get(String(id));
    return found ? { ...found } : null;
  }

  function update(id: string, patch: Partial<TRecord>): TRecord {
    const pk = String(id);
    const existing = rows.get(pk);
    if (!existing) {
      throw new ValdevraRepositoryError('NOT_FOUND', `Record "${pk}" not found in "${tableDef.name}"`);
    }
    const merged = { ...existing, ...patch, [tableDef.primaryKey]: existing[tableDef.primaryKey] };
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
      const merged = { ...existing, ...patch, [tableDef.primaryKey]: existing[tableDef.primaryKey] };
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
    if (!tableDef.softDeleteField || includeDeleted) return where;
    const softKey = tableDef.softDeleteField;
    if (where && softKey in where) return where;
    return { ...(where ?? {}), [softKey]: { isNull: true } } as WhereFilter<TRecord>;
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
      where: initialState?.where ? { ...initialState.where } : undefined,
      orderBy: initialState?.orderBy,
      limit: initialState?.limit,
      offset: initialState?.offset,
      includeDeleted: initialState?.includeDeleted ?? false,
    };

    const effectiveWhere = () => withActiveFilter(state.where, state.includeDeleted);

    return {
      select(fields: Array<keyof TRecord & string>) {
        return query({ ...state, select: [...fields] });
      },
      where(filter: WhereFilter<TRecord>) {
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
        return query({ ...state, limit: Math.max(0, Math.floor(countLimit)) });
      },
      offset(countOffset: number) {
        return query({ ...state, offset: Math.max(0, Math.floor(countOffset)) });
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
        let matched = Array.from(rows.values()).filter((r) => matchesWhere(r, activeWhere));
        const totalCount = matched.length;

        if (state.orderBy) {
          const { field, direction = 'asc' } = state.orderBy;
          matched = [...matched].sort((a, b) => compareFieldValues(a[field], b[field], direction));
        }

        const startIdx = state.offset ?? 0;
        const endIdx = state.limit !== undefined ? startIdx + state.limit : matched.length;
        const sliced = matched.slice(startIdx, endIdx).map((r) => {
          if (!state.select || state.select.length === 0) return { ...r };
          const picked: Record<string, unknown> = {};
          for (const col of state.select) {
            picked[col] = r[col];
          }
          return picked as TRecord;
        });
        const compiled = compileSqlQuery({
          table: tableDef.name,
          select: state.select,
          where: activeWhere,
          orderBy: state.orderBy,
          limit: state.limit,
          offset: state.offset,
          dialect,
        });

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
        const alias = aggOpts.alias ?? 'value';
        const activeWhere = effectiveWhere();
        const matched = Array.from(rows.values()).filter((r) => matchesWhere(r, activeWhere));
        const groupCols = aggOpts.groupBy ?? [];
        const groups = new Map<string, { keys: Record<string, unknown>; items: TRecord[] }>();

        for (const row of matched) {
          const keyObj: Record<string, unknown> = {};
          const keyParts: unknown[] = [];
          for (const col of groupCols) {
            keyObj[col] = row[col];
            keyParts.push(row[col]);
          }
          const groupKey = JSON.stringify(keyParts);
          let entry = groups.get(groupKey);
          if (!entry) {
            entry = { keys: keyObj, items: [] };
            groups.set(groupKey, entry);
          }
          entry.items.push(row);
        }

        if (groups.size === 0 && groupCols.length === 0) {
          return [{ [alias]: aggOpts.fn === 'count' ? 0 : null }];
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
              val = Math.min(...nums);
            } else if (aggOpts.fn === 'max') {
              val = Math.max(...nums);
            }
          }
          results.push({ ...keys, [alias]: val });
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
        const start = performance.now();
        const cursorField = (paginateOpts.field ?? tableDef.primaryKey) as keyof TRecord & string;
        const direction = paginateOpts.direction ?? 'asc';
        const pageLimit = Math.max(1, Math.floor(paginateOpts.limit));
        const baseWhere = effectiveWhere();
        const cursorWhere: WhereFilter<TRecord> | undefined =
          paginateOpts.cursor !== undefined && paginateOpts.cursor !== null
            ? ({
                ...(baseWhere ?? {}),
                [cursorField]: direction === 'desc' ? { lt: paginateOpts.cursor } : { gt: paginateOpts.cursor },
              } as WhereFilter<TRecord>)
            : baseWhere;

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
        const items = matched.slice(0, pageLimit).map((r) => ({ ...r }));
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
      paginateOn: async (
        driver: DatabaseDriverAdapter,
        paginateOpts: CursorPaginateOptions<TRecord>
      ): Promise<CursorPageResult<TRecord>> => {
        const start = performance.now();
        const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
        const cursorField = (paginateOpts.field ?? tableDef.primaryKey) as keyof TRecord & string;
        const direction = paginateOpts.direction ?? 'asc';
        const pageLimit = Math.max(1, Math.floor(paginateOpts.limit));
        const baseWhere = effectiveWhere();
        const cursorWhere: WhereFilter<TRecord> | undefined =
          paginateOpts.cursor !== undefined && paginateOpts.cursor !== null
            ? ({
                ...(baseWhere ?? {}),
                [cursorField]: direction === 'desc' ? { lt: paginateOpts.cursor } : { gt: paginateOpts.cursor },
              } as WhereFilter<TRecord>)
            : baseWhere;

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
    const existing = await findByIdOn(driver, id);
    if (!existing) {
      throw new ValdevraRepositoryError('NOT_FOUND', `Record "${id}" not found in "${tableDef.name}"`);
    }
    const merged = { ...existing, ...patch, [tableDef.primaryKey]: existing[tableDef.primaryKey] };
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
    const rolledBack: AppliedMigrationRecord[] = [];
    const descendingApplied = [...ordered]
      .reverse()
      .filter((m) => applied.has(m.version))
      .slice(0, Math.max(0, steps));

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
    const safeTable = assertSafeIdentifier(tableName, 'migration table');
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const existingRes = await driver.query<{ version: number; name: string; applied_at: string }>(
      `SELECT version, name, applied_at FROM ${safeTable} ORDER BY version DESC`
    );
    const toRevertRows = existingRes.rows.slice(0, Math.max(0, steps));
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
  const executed = new Map<string, AppliedSeedRecord>();

  async function run(
    ctx: TContext,
    options: { only?: string[]; force?: boolean } = {}
  ): Promise<AppliedSeedRecord[]> {
    const filterSet = options.only && options.only.length > 0 ? new Set(options.only) : null;
    const results: AppliedSeedRecord[] = [];

    for (const seed of seeds) {
      if (filterSet && !filterSet.has(seed.id)) continue;

      const start = performance.now();
      const alreadyApplied = !options.force && (executed.has(seed.id) || (seed.check ? await seed.check(ctx) : false));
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
