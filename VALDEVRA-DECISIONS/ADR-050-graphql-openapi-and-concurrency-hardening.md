# ADR-050: GraphQL Parser/DataLoader/Handler Bounds, OpenAPI SDK Sanitization & Concurrency Normalization

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 55
- **Categories**: Category 10 (Typed Capabilities), Category 14 (API Framework), Category 18 (Security Engine), Category 31 (Testing & Regression Coverage), Category 36 (Documentation)

## Context

Edge-case and adversarial input audits across `src/valdevra/graphql.ts`, `src/valdevra/openapi.ts`, `src/valdevra/governance.ts`, and `src/valdevra/ai/toolExecutor.ts` uncovered five concrete boundary issues:

1. **GraphQL DataLoader hangs, unbounded parser recursion, `NaN` DoS bounds, omitted enum introspection, cyclic plain objects, and HTTP variable validation (`graphql.ts`)**:
   - `createDataLoader()` computed `Math.max(1, options.maxBatchSize ?? 250)`, which evaluates to `NaN` when `maxBatchSize` is `NaN`; `dispatchQueue()` then sliced `current.slice(0, NaN)` (`[]`) cleanly hanging every queued `load()` promise.
   - `parseGraphqlDocument()` (`parseSelectionSet`, `parseValue`, `parseTypeString`, `parseArguments`, `parseDirectives`) lacked parse-depth bounds, allowing deeply nested selection/input payloads to trigger a raw V8 stack overflow before `measureSelectionDepthAndComplexity()` ran.
   - `executeGraphql()` accepted `NaN`/`<= 0` values in `maxDepth`/`maxComplexity` (evaluating `metrics.depth > NaN === false` and bypassing DoS checks), `__schema` omitted schema `enums` while `buildIntrospectionObject()` misclassified enum field references as `SCALAR`, and `projectPlainObject()` had no cycle/depth guard and dropped fragment spreads.
   - `createGraphqlHandler()` accepted non-plain-object JSON values for `variables` (`GET ?variables=[1,2]` or `POST` `{ variables: "bad" | [...] }`) instead of returning HTTP `400`.
2. **OpenAPI TypeScript SDK codegen escaping & identifier safety (`openapi.ts`)**:
   - `generateTypeScriptClient()` emitted `ep.id` unvalidated into `async ${ep.id}(...)`, allowed duplicate path param types when the same param appeared twice, expanded `$` patterns or unescaped template syntax inside route paths, and preserved raw newlines in generated file header comments.
3. **Non-finite concurrency quota bypasses (`governance.ts`, `ai/toolExecutor.ts`)**:
   - `createCapabilityRegistry()` and `createToolExecutor()` used `Math.max(1, options.maxConcurrentTotal ?? ...)` and raw comparisons against `maxConcurrent`, allowing `NaN` or `<= 0` bounds to disable or corrupt concurrency limits.

## Decision

1. **Harden GraphQL engine and HTTP handler (`src/valdevra/graphql.ts`)**:
   - Add `normalizePositiveLimit()` across `createDataLoader({ maxBatchSize })` and `executeGraphql({ maxDepth, maxComplexity })`.
   - Enforce `MAX_PARSE_DEPTH = 64` across recursive-descent parser rules, throwing structured `GraphqlSyntaxError` (`400`).
   - Add `WeakSet<object>` ancestor cycle tracking + depth `64` cap and fragment-spread support in `projectPlainObject()`, include `schema.enums` in `__schema`, and classify enums as `ENUM` in `buildIntrospectionObject()`.
   - Validate `GET`/`POST` JSON payloads and `variables` with `isPlainGraphqlRecord()` (`variables: null` permitted, arrays/primitives rejected with `400`).
2. **Harden OpenAPI TypeScript SDK codegen (`src/valdevra/openapi.ts`)**:
   - Add `toSafeClientMethodName()`, path parameter deduplication, `buildInterpolatedPath()` template-literal escaping, `JSON.stringify(ep.method)`, and header newline stripping.
3. **Normalize concurrency bounds across core and AI executors (`src/valdevra/governance.ts`, `src/valdevra/ai/toolExecutor.ts`)**:
   - Enforce finite positive integers (`>= 1`) for `maxConcurrentTotal` and per-capability / per-tool `maxConcurrent`.

## Consequences

- **Positive**: Prevents DataLoader hangs, parser/projection stack overflows, `NaN` DoS/concurrency limit bypasses, malformed GraphQL variable payloads, and broken generated TypeScript client syntax while adding zero external runtime dependencies.
- **Verification**: Covered by new Phase 55 regression tests in `src/valdevra/valdevra.test.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, and `packages/ai-core/src/ai-core.test.ts`, alongside strict typechecking, package builds, compatibility, docs, audit, and production server verification.
