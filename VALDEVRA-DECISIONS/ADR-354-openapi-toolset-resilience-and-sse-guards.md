# ADR-354: OpenAPI Toolset, AI Model Resilience & Stream Parser Boundary Guards

- **Date:** 2026-12-28
- **Status:** Accepted
- **Scope:** `src/valdevra/ai/protocols/openapi.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/models/sse.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`, `packages/ai-models/src/ai-models.test.ts`, analytics snapshots & docs

## Context

Under Master Engineering Directive V8.0, auditing the remaining `ai/protocols` module (`openapi.ts`) together with `ai/models/resilience.ts` and `ai/models/sse.ts` uncovered concrete crash paths, repeated plain-object checks, and non-array string-iteration bugs (passing strings to `includeOperations`/`excludeOperations`/`includeTags`/`methods` in OpenAPI toolsets or to `sanitizeModelHeaders()`).

## Decision

1. **`src/valdevra/ai/protocols/openapi.ts`:**
   - Reuse `isPlainObject()` from `../../runtimeInternals.ts` across `derefSchema()`, `validateAgainstJsonSchemaNode()`, and `createOpenApiToolset()`.
   - Guard `resolveJsonPointer()` against non-string `ref` and `validateAgainstJsonSchemaNode()` against non-object `schema`.
   - Harden `createOpenApiToolset()`: require plain-object `options`, function `getAuthHeaders`, array `includeOperations`/`excludeOperations`/`includeTags`/`methods`, plain-object `doc` and `doc.paths`, string `doc.servers[0].url` / `baseUrl`, string-filtered `op.tags` and `requiredPermissions`, safe `headers`/`dynamicHeaders`, valid `apiKey`/`bearerToken`, primitive-only path/query/header parameter conversion (`toPrimitiveParam()`), and guarded `response.headers?.get`.
2. **`src/valdevra/ai/models/resilience.ts`:**
   - Reuse `isPlainObject()` from `../../runtimeInternals.ts`.
   - Guard `sanitizeModelHeaders()` (plain-object `source`), `assertNotModelRedirect()` (non-object `res`), `readHttpErrorDetail()` (`reader.releaseLock?.()`, `res.text`), `readSafeModelJson()` (non-object `res`, `res.text`/`res.json` fallbacks, plain-object parsed JSON), `wrapResilientModel()` (valid `adapter`, safe `options`/`capabilities`/`pricing`/`request`/`response`, function callbacks), and `generateStructuredObject()` (plain-object `options`, valid `model`, array `request.messages`, safe `config`/`response.message.parts`/`validation.errors`).
3. **`src/valdevra/ai/models/sse.ts`:**
   - Reuse `isPlainObject()` from `../../runtimeInternals.ts`.
   - Guard `parseSseStream()` and `parseNdjsonStream()` against non-stream `body` (`typeof body.getReader !== 'function'`), `null` `options`, and malformed chunks missing `indexOf()` / numeric `byteLength`.

## Verification

- Added `ADR-354` regression tests in `packages/ai-protocols/src/ai-protocols.test.ts` and `packages/ai-models/src/ai-models.test.ts` (`579` workspace tests, `71` root tests, `345` ADRs, `415` Markdown docs).
- Zero `@valdevra/core` browser bundle impact (all three files are excluded from `@valdevra/core`).
