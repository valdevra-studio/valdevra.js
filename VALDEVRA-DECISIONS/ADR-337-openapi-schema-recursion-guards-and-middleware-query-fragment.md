# ADR-337: OpenAPI Schema Recursion/Cycle Guards, Generated Client Array Guards & Middleware Query Fragment Stripping

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/openapi.ts`, `src/valdevra/middleware.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-336`, an audit of `src/valdevra/openapi.ts` and `src/valdevra/middleware.ts` — both outside the `@valdevra/core` browser bundle (`0 B` gzip impact) — identified four concrete safety and correctness defects:

1. `extractStructuredParams()` in `src/valdevra/openapi.ts` did not guard against array/non-object `json.properties` or non-array `json.required`, which could throw or iterate string characters.
2. `jsonSchemaToTsType()` in `src/valdevra/openapi.ts` lacked a recursion depth cap and cycle guard (`WeakSet`), allowing cyclic or deeply nested custom `toJsonSchema()` outputs to trigger a `RangeError` stack overflow, and did not verify `Array.isArray(...)` on `oneOf`/`anyOf`/`allOf`/`enum`/`required` or non-array `properties`/`additionalProperties`.
3. Generated TypeScript client helpers (`headers()` and `serializeQuery()`) in `generateTypeScriptClient()` did not guard against `null` or array runtime arguments.
4. In `src/valdevra/middleware.ts`, `createPipeline().handle()` normalized array/non-object `req.headers` into numeric keys, `validateQuery()` passed trailing `#fragment` text into `URLSearchParams` (corrupting the last query parameter value), and `compressBufferWithWebStream()` did not cancel the reader when `reader.read()` threw.

## Decision

1. **`src/valdevra/openapi.ts`**:
   - Guard `extractStructuredParams()` with `typeof json.properties === 'object' && json.properties !== null && !Array.isArray(json.properties)` and `Array.isArray(json.required)`.
   - Add `depth = 0, seen = new WeakSet<object>()` to `jsonSchemaToTsType()`, returning `'unknown'` for non-object/array nodes, cycles, and `depth > 32`, and check `Array.isArray(...)` / non-array object shapes for combinators, `enum`, `properties`, and `additionalProperties`.
   - Guard generated client `headers(extra)` and `serializeQuery(query)` with `!value || typeof value !== 'object' || Array.isArray(value)`.
2. **`src/valdevra/middleware.ts`**:
   - Guard `req.headers` normalization in `createPipeline().handle()` with `typeof req.headers === 'object' && !Array.isArray(req.headers)`.
   - Strip `#...` fragment suffixes from `ctx.req.path` before calling `new URLSearchParams(...)` in `validateQuery()`.
   - Cancel the compression stream reader in a `catch` block before rethrowing in `compressBufferWithWebStream()`.
3. **Regression test**:
   - Add one test in `packages/server/src/server.test.ts` verifying cyclic and `> 32`-deep schema termination, malformed `querySchema` skipping, generated client helper guards, array `req.headers` ignoring, and `#fragment` stripping in `validateQuery()`.

## Consequences

- `@valdevra/core` and `@valdevra/valdevra` browser bundle budgets are unchanged (`0 B` added to `@valdevra/core`).
- OpenAPI spec and client generation remain stack-safe under cyclic or malformed custom schemas, and middleware query parsing no longer leaks URL fragments into validated query parameters.
- Open external/manual gates (`gitAvailable: false`, `pnpm` unavailable locally, hosted Ubuntu CI, npm publish, Dependabot alert activation, live external providers, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra` vs `valdevra-studio` `repository.url` mismatch) remain unchanged.
