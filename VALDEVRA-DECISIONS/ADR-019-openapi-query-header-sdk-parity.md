# ADR-019: Endpoint Query & Header Validation, Custom Status Codes & OpenAPI 3.1 SDK Parity

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-002`, `TDR-018`, `TDR-021`, `src/valdevra/ssr.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/openapi.ts`, `packages/types/src/index.ts`

## 1. Context

`defineEndpoint()` previously only validated request JSON/multipart bodies (`requestSchema`), leaving URL query parameters (`querySchema`) and HTTP headers (`headersSchema`) untyped at runtime and undocumented in generated OpenAPI specs. Meanwhile, `generateOpenApiSpec()` and `generateTypeScriptClient()` emitted generic `{}` schemas and hardcoded `200`/`201` status codes without exporting `components.schemas`, `400`/`401`/`403` responses, `deprecated` markers, `204 No Content` `Promise<void>` signatures, quoted kebab-case header properties, query serialization, `AbortSignal` cancellation, or structured `Error` subclasses.

## 2. Decision

1. **Full Endpoint Contract Parity (`src/valdevra/ssr.ts`, `src/valdevra/edgeHttp.ts`)**:
   - Extend `EndpointDefinition<TReq, TRes, TQuery, THeaders>` with `querySchema?`, `headersSchema?`, `statusCode?`, `description?`, and `deprecated?`.
   - Enforce `querySchema` (`400 Query validation failed`) and case-normalized `headersSchema` (`400 Header validation failed`) consistently across both Web Fetch (`createFetchHandler()`) and Express-compatible Node adapters (`mountEndpoints()`), passing coerced/validated values into `handler({ params, query, body, files, headers, user })`.
   - Honor custom `ep.statusCode` (including bodyless `204 No Content`) in both Edge Fetch and Node Express adapters.
2. **OpenAPI 3.1.0 & Typed Client Compiler Upgrade (`src/valdevra/openapi.ts`, `@valdevra/types`)**:
   - Populate OpenAPI 3.1 `in: 'query'` and `in: 'header'` parameters from schemas alongside `in: 'path'` parameters, populate `components.schemas`, emit `400` and `401`/`403` responses when validation or `authRequired` apply, and emit `204` without an empty JSON body schema.
   - Upgrade `jsonSchemaToTsType()` (`anyOf`, `allOf`, `null`, quoted non-identifier property keys like `"x-tenant-id"`, empty object `Record<string, unknown>`) and generate `ValdevraApiClient` methods with escaped JSDoc comments, backward-compatible positional `(params, body)` arguments plus trailing `options?: { query?; headers?; signal?: AbortSignal }`, URLSearchParams query serialization, `204` / non-JSON content-type handling, and `ValdevraClientError extends Error`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies; reuses Valdevra's existing zero-dep `StandardSchemaV1` / `v.*` JSON Schema emitter. |
| **Independent** | Compiles OpenAPI 3.1 documents and zero-dependency TypeScript Fetch SDKs directly from runtime endpoint definitions without Swagger/OpenAPI codegen binaries. |
| **Compatible** | Preserves positional `(params, body)` method signatures and adds typed `options?` without breaking existing SDK callers. |
| **Professional** | Delivers full request/query/header/status contract symmetry across OpenAPI docs, generated TypeScript clients, Edge Fetch workers, and Node Express apps. |
| **Performance** | Schema validation executes only for declared schemas (`querySchema`, `headersSchema`, `requestSchema`); optional checks add zero overhead when omitted. |
| **Secure** | Enforces fail-closed `400` validation before handler execution on untrusted query strings and headers, normalizes header arrays/casing, and escapes `*/` in generated JSDoc comments. |
| **Fast** | Compiled query serializers and `URLSearchParams` encode optional query filters natively in Web/Node Fetch runtimes. |
| **Stability** | Both `mountEndpoints()` and `createFetchHandler()` share identical validation semantics and status codes, eliminating Edge-vs-Node contract drift. |
