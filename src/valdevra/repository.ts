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
  contains?: string;
};

export type WhereFilter<TRecord extends Record<string, unknown>> = {
  [K in keyof TRecord]?: TRecord[K] | WhereOperator<TRecord[K]>;
};

export interface CompiledSqlResult {
  sql: string;
  params: unknown[];
}

function placeholderFor(dialect: SqlDialect, index: number): string {
  return dialect === 'postgres' ? `$${index}` : '?';
}

function isOperatorObject(val: unknown): val is WhereOperator<unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false;
  const keys = Object.keys(val);
  if (keys.length === 0) return false;
  return keys.every((k) => ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains'].includes(k));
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
  const clauses: string[] = [];

  if (options.where) {
    for (const [rawField, rawCondition] of Object.entries(options.where)) {
      if (rawCondition === undefined) continue;
      const field = assertSafeIdentifier(rawField, 'column');

      if (!isOperatorObject(rawCondition)) {
        params.push(rawCondition);
        clauses.push(`${field} = ${placeholderFor(dialect, params.length)}`);
        continue;
      }

      if (rawCondition.eq !== undefined) {
        params.push(rawCondition.eq);
        clauses.push(`${field} = ${placeholderFor(dialect, params.length)}`);
      }
      if (rawCondition.neq !== undefined) {
        params.push(rawCondition.neq);
        clauses.push(`${field} <> ${placeholderFor(dialect, params.length)}`);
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
    }
  }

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

export function compileInsertSql(
  table: string,
  record: Record<string, unknown>,
  dialect: SqlDialect = 'postgres'
): CompiledSqlResult {
  const tableName = assertSafeIdentifier(table, 'table');
  const keys = Object.keys(record).map((k) => assertSafeIdentifier(k, 'column'));
  const params = keys.map((k) => record[k]);
  const placeholders = keys.map((_, idx) => placeholderFor(dialect, idx + 1));
  return {
    sql: `INSERT INTO ${tableName} (${keys.join(', ')}) VALUES (${placeholders.join(', ')})`,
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

export interface TableDefinition<TRecord extends Record<string, unknown>> {
  name: string;
  primaryKey: keyof TRecord & string;
  schema: Schema<TRecord>;
  uniqueFields?: Array<keyof TRecord & string>;
}

export function defineTable<TRecord extends Record<string, unknown>>(
  def: TableDefinition<TRecord>
): TableDefinition<TRecord> {
  assertSafeIdentifier(def.name, 'table');
  assertSafeIdentifier(def.primaryKey, 'primaryKey');
  for (const uf of def.uniqueFields ?? []) {
    assertSafeIdentifier(uf, 'uniqueField');
  }
  return def;
}

export class ValdevraRepositoryError extends Error {
  readonly code: 'VALIDATION_ERROR' | 'UNIQUE_CONFLICT' | 'NOT_FOUND';

  constructor(code: 'VALIDATION_ERROR' | 'UNIQUE_CONFLICT' | 'NOT_FOUND', message: string) {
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
      if (!Object.is(actual, rawCond)) return false;
      continue;
    }

    if (rawCond.eq !== undefined && !Object.is(actual, rawCond.eq)) return false;
    if (rawCond.neq !== undefined && Object.is(actual, rawCond.neq)) return false;
    if (rawCond.gt !== undefined && !(Number(actual) > Number(rawCond.gt))) return false;
    if (rawCond.gte !== undefined && !(Number(actual) >= Number(rawCond.gte))) return false;
    if (rawCond.lt !== undefined && !(Number(actual) < Number(rawCond.lt))) return false;
    if (rawCond.lte !== undefined && !(Number(actual) <= Number(rawCond.lte))) return false;
    if (rawCond.in !== undefined && !rawCond.in.includes(actual)) return false;
    if (
      rawCond.contains !== undefined &&
      !String(actual ?? '')
        .toLowerCase()
        .includes(rawCond.contains.toLowerCase())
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

  function assertUniqueConstraints(candidate: TRecord, ignorePk?: string) {
    const pkVal = String(candidate[tableDef.primaryKey]);
    if (pkVal !== ignorePk && rows.has(pkVal)) {
      throw new ValdevraRepositoryError(
        'UNIQUE_CONFLICT',
        `Duplicate primary key "${pkVal}" in "${tableDef.name}"`
      );
    }
    for (const uniqueCol of tableDef.uniqueFields ?? []) {
      const candidateVal = candidate[uniqueCol];
      if (candidateVal === undefined || candidateVal === null) continue;
      for (const [existingPk, existingRow] of rows.entries()) {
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
    assertUniqueConstraints(validated);
    const pk = String(validated[tableDef.primaryKey]);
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
    assertUniqueConstraints(validated, pk);
    const stored = { ...validated };
    rows.set(pk, stored);
    return { ...stored };
  }

  function remove(id: string): boolean {
    return rows.delete(String(id));
  }

  function query(initialState?: {
    where?: WhereFilter<TRecord>;
    orderBy?: { field: keyof TRecord & string; direction?: 'asc' | 'desc' };
    limit?: number;
    offset?: number;
  }) {
    const state = {
      where: initialState?.where ? { ...initialState.where } : undefined,
      orderBy: initialState?.orderBy,
      limit: initialState?.limit,
      offset: initialState?.offset,
    };

    return {
      where(filter: WhereFilter<TRecord>) {
        return query({
          ...state,
          where: { ...(state.where ?? {}), ...filter },
        });
      },
      orderBy(field: keyof TRecord & string, direction: 'asc' | 'desc' = 'asc') {
        return query({ ...state, orderBy: { field, direction } });
      },
      limit(count: number) {
        return query({ ...state, limit: Math.max(0, Math.floor(count)) });
      },
      offset(count: number) {
        return query({ ...state, offset: Math.max(0, Math.floor(count)) });
      },
      toSql(): CompiledSqlResult {
        return compileSqlQuery({
          table: tableDef.name,
          where: state.where,
          orderBy: state.orderBy,
          limit: state.limit,
          offset: state.offset,
          dialect,
        });
      },
      executeOn: async (driver: DatabaseDriverAdapter): Promise<QueryExecutionResult<TRecord>> => {
        const start = performance.now();
        const compiled = compileSqlQuery({
          table: tableDef.name,
          where: state.where,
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
        let matched = Array.from(rows.values()).filter((r) => matchesWhere(r, state.where));
        const totalCount = matched.length;

        if (state.orderBy) {
          const { field, direction = 'asc' } = state.orderBy;
          const mult = direction === 'desc' ? -1 : 1;
          matched = [...matched].sort((a, b) => {
            const av = a[field];
            const bv = b[field];
            if (typeof av === 'number' && typeof bv === 'number') {
              return (av - bv) * mult;
            }
            return String(av ?? '').localeCompare(String(bv ?? '')) * mult;
          });
        }

        const startIdx = state.offset ?? 0;
        const endIdx = state.limit !== undefined ? startIdx + state.limit : matched.length;
        const sliced = matched.slice(startIdx, endIdx).map((r) => ({ ...r }));
        const compiled = compileSqlQuery({
          table: tableDef.name,
          where: state.where,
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

  async function deleteOn(driver: DatabaseDriverAdapter, id: string): Promise<boolean> {
    const d: SqlDialect = driver.dialect === 'sqlite' ? 'sqlite' : 'postgres';
    const compiled = compileDeleteSql(tableDef.name, tableDef.primaryKey, id, d);
    const res = await driver.execute(compiled.sql, compiled.params);
    return res.affectedRows > 0;
  }

  const api = {
    table: tableDef,
    dialect,
    insert,
    insertOn,
    findById,
    findByIdOn,
    update,
    updateOn,
    delete: remove,
    deleteOn,
    count: () => rows.size,
    all: () => Array.from(rows.values()).map((r) => ({ ...r })),
    query,
    transaction,
    clear: () => rows.clear(),
    compileInsert: (record: TRecord) => compileInsertSql(tableDef.name, record, dialect),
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

