# ADR-021: SQL Repository Aggregates, Batch Upsert, Cursor Pagination & Soft Deletes

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-002`, `TDR-023`, `src/valdevra/repository.ts`, `packages/server/src/index.ts`, `packages/types/src/index.ts`

## 1. Context

`src/valdevra/repository.ts` previously supported basic single-row `insert`, `update`, `delete`, offset/limit queries, and in-memory filtering, but lacked essential database capabilities required by production multi-tenant and analytics workloads:
- Missing `isNull`, `notIn`, `startsWith`, and `endsWith` predicates (with LIKE wildcard escaping).
- No SQL aggregates (`COUNT`, `SUM`, `AVG`, `MIN`, `MAX`) or `GROUP BY` support.
- No multi-row atomic `insertMany` or `ON CONFLICT ... DO UPDATE` `upsert` compilers.
- No keyset / cursor pagination (`paginate` / `paginateOn`), conditional bulk `updateWhere` / `deleteWhere` / `exists`, or declarative soft deletes (`softDeleteField` / `withTrashed()` / `restore()`).

## 2. Decision

1. **Unified Parameterized SQL Compilers (`src/valdevra/repository.ts`)**:
   - Extract shared `compileWhereClause()` supporting `isNull`, `notIn`, escaped `startsWith`/`endsWith`, alongside existing operators cleanly.
   - Add `compileAggregateSql()`, `compileInsertManySql()`, `compileUpsertSql()`, `compileUpdateWhereSql()`, and `compileDeleteWhereSql()` enforcing `SAFE_SQL_IDENTIFIER` validation across every table, column, conflict target, alias, and `GROUP BY` field.
2. **Repository & Query Builder Parity (`createRepository`)**:
   - Support declarative `softDeleteField` on `defineTable()` with automatic active filtering (`isNull: true`), `.withTrashed()`, `softDelete()`/`softDeleteOn()`, and `restore()`/`restoreOn()`.
   - Provide atomic staged `insertMany()` & `updateWhere()` (rolling back cleanly on validation or unique constraint conflicts) plus `upsert()`, `deleteWhere()`, `count(where?)`, `exists()`, `.select()`, `.first()`, `.aggregate()`, and `.paginate()` cursor keyset pagination with matching `*On(driver)` SQL execution methods for PostgreSQL and SQLite.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies; pure string-template + parameterized bind compilers shared by Edge, Node, and in-memory tests. |
| **Independent** | Delivers ORM-grade aggregates, batching, upserts, cursor pagination, and soft deletes without Prisma/Drizzle/Knex dependencies. |
| **Compatible** | Preserves existing `compileSqlQuery`, `repo.count()`, `contains`, and CRUD method signatures 100% intact. |
| **Professional** | Offers full parity between PostgreSQL (`$N`), SQLite (`?`), and staged in-memory simulation for seamless unit testing and production SQL pools. |
| **Performance** | Multi-row `insertMany` collapses N roundtrips into 1 parameterized statement; keyset `paginate()` eliminates O(N) `OFFSET` scans. |
| **Secure** | Enforces strict identifier allowlists on all columns/aliases/conflict keys, parameterizes every value, and escapes `\`/`%`/`_` wildcards in `startsWith`/`endsWith` queries. |
| **Fast** | Fetches `limit + 1` rows in `paginate()`/`paginateOn()` to compute `hasMore` without extra `COUNT(*)` roundtrips. |
| **Stability** | Staged atomic maps in `insertMany()` and `updateWhere()` guarantee partial failures never leave inconsistent state. |
