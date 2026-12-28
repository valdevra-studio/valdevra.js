# ADR-350: GraphQL & OpenAPI Boundary Guards and Shared `isPlainObject` Reuse

- **Status:** Accepted
- **Date:** 2026-12-28
- **Decision Drivers:** Fail-closed request/schema handling, malformed-input safety, and DRY helper consolidation under Master Engineering Directive V8.0 (zero `@valdevra/core` browser bundle impact — both modules are server-side).

## Context

An audit of `src/valdevra/graphql.ts` and `src/valdevra/openapi.ts` identified concrete crash paths and missing boundary checks:

1. `createDataLoader()` accepted non-function `batchLoadFn`, crashed on `null` options, and threw inside `loadMany()` for non-array `keys`.
2. `schemaToGraphqlFields()`, `tableToGraphqlObjectType()`, `defineGraphqlSchema()`, `buildIntrospectionObject()`, and `stripTypeWrappers()` assumed valid plain objects, arrays, and strings (allowing non-object/non-array values in `types`/`enums`/`inputs`/`values`/`fields`/`args` to crash SDL printing or introspection).
3. `parseGraphqlDocument()` threw an unhandled `TypeError` on non-string sources instead of `GraphqlSyntaxError`.
4. `executeGraphql()` crashed on missing/malformed `options` or `schema` instead of returning a structured `INVALID_REQUEST` result, and silently ignored non-string `operationName`.
5. `createGraphqlHandler()` crashed on `null` options/schema or missing `request.method`, silently dropped non-string JSON `operationName` values (potentially executing an unintended single operation), and duplicated `isPlainGraphqlRecord()` instead of reusing `isPlainObject()`.
6. `generateOpenApiSpec()` and `generateTypeScriptClient()` crashed on `null` options/specs, non-array `endpoints`/`servers`, or malformed endpoint entries with non-string `path`/`method`/`id`.

## Decision

1. **Reuse `isPlainObject` from `src/valdevra/runtimeInternals.ts`** in both `graphql.ts` (removing duplicate `isPlainGraphqlRecord()`) and `openapi.ts`.
2. **Harden `src/valdevra/graphql.ts`:**
   - Guard `createDataLoader()` (`batchLoadFn`, `options`, `loadMany`), `mapJsonPropertyToGraphqlType()`, `schemaToGraphqlFields()` (plus `UNSAFE_GRAPHQL_KEYS` filtering), `tableToGraphqlObjectType()`, and `defineGraphqlSchema()` (plus `formatArgs()`/`printSdl()`).
   - Throw `GraphqlSyntaxError` on non-string `parseGraphqlDocument()` input.
   - Guard `stripTypeWrappers()` and `buildIntrospectionObject()`.
   - Return structured `INVALID_REQUEST` / `UNKNOWN_OPERATION` errors in `executeGraphql()`.
   - Validate `options`/`schema`/`request.method`/non-string JSON `operationName` in `createGraphqlHandler()`.
3. **Harden `src/valdevra/openapi.ts`:**
   - Validate `options`/`spec`/`spec.info`, guard `Array.isArray(endpoints)`/`Array.isArray(servers)`, filter malformed endpoint records, and keep emitted client inline prototype guards untouched (preserving `packages/core/src/core.test.ts` invariants).
4. **Regression test:** Added `ADR-350` test in `packages/server/src/server.test.ts`.

## Consequences

- Zero impact on `@valdevra/core` and `@valdevra/valdevra` browser bundle budgets.
- Workspace tests advance from `573` to `574`; total ADRs advance from `340` to `341`; verified Markdown docs advance from `410` to `411`.
- Snapshot and status docs advance to `snap-0002-adr-350`.
- External/manual PRO release gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
