# ADR-400: Repository Primary-Key Validation & UnitOfWork Plain-Record Boundary Guards

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0
- **Workspace Version:** `1.1.2` (`valdevra` public unified package + `11` private internal `@valdevra/*` workspaces, `0` external runtime dependencies)

## Context

Continuing boundary hardening across `@valdevra/server` (zero `@valdevra/core` browser bundle impact; `153,593 B <= 153,600 B` gzip headroom preserved):

1. `src/valdevra/repository.ts`:
   - `assertUniqueConstraintsInMap()`, `insert()`, `insertMany()`, `upsert()`, `update()`, `updateOn()`, and `UnitOfWork.registerDirty()` / `registerDeleted()` coerced primary keys with raw `String(...)`, allowing null-prototype objects (`Object.create(null)`), objects with throwing `toString()`, or non-primitive values (`undefined`, `null`, plain objects, symbols) to throw uncaught `TypeError`s or silently coerce to `'undefined'` / `'[object Object]'` instead of throwing a typed `ValdevraRepositoryError('VALIDATION_ERROR', ...)`.
   - `findById()`, `remove()`, `findByIdOn()`, and `deleteOn()` coerced `id` via raw `String(...)` (or passed non-primitive keys straight to SQL drivers) instead of safely returning `null` / `false`.
   - `UnitOfWork.registerNew()` and `UnitOfWork.registerDirty()` spread `record` / `patch` without verifying they are plain objects, silently staging `{}` for `null`/`undefined`/primitives/arrays.
   - `UnitOfWork.getChanges()` coerced `item.record[pk]` via raw `String(...)`, risking an uncaught throw while inspecting staged inserts.

## Decision

1. **Primary-Key Guards (`src/valdevra/repository.ts`)**: Added shared `isPrimitiveKey()` (`string | number | bigint`) and `assertPrimaryKeyString()` (throws `ValdevraRepositoryError('VALIDATION_ERROR', ...)`) helpers.
   - Enforced `assertPrimaryKeyString()` across `assertUniqueConstraintsInMap()`, `insert()`, `insertMany()`, `upsert()`, `update()`, `updateOn()`, `UnitOfWork.registerDirty()`, and `UnitOfWork.registerDeleted()`.
   - Returned `null` / `false` for non-primitive keys in `findById()`, `remove()`, `findByIdOn()`, and `deleteOn()`.
2. **UnitOfWork Plain-Record & Inspection Guards (`src/valdevra/repository.ts`)**:
   - Enforced `assertPlainRecord(..., true)` in `UnitOfWork.registerNew()` and `UnitOfWork.registerDirty()` (throws `ValdevraRepositoryError('INVALID_QUERY', ...)`).
   - Replaced raw `String(item.record[pk])` in `UnitOfWork.getChanges()` with `toSafeString(item.record[pk])`.
3. **Tests & Sync**: Added 1 regression test in `packages/server/src/server.test.ts` (`615 -> 616` workspace tests) and synchronized `snapshots.ts`, `analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-*.md`, `docs/CAPABILITY_AUDIT.md`, `CHANGELOG.md`, and `VALDEVRA-IMPLEMENTATION-STATUS.md` to `ADR-400` / `snap-0002-adr-400` (`391` ADRs, `461` verified Markdown docs).

## Honest Release & External Gate Status

- Local verification scope only (`gitAvailable: false`, no `.git` metadata).
- `pnpm` is not installed in this container; Deno remains explicitly excluded.
- Hosted Ubuntu CI matrix, npm publish of `1.1.2`, Dependabot activation, live external provider credentials, manual assistive-technology/cross-browser sweeps, external soak tests, and reconciliation of `valdevra/valdevra.js` vs Directive V8.0 `valdevra-studio/valdevra.js` repository URLs remain open.
