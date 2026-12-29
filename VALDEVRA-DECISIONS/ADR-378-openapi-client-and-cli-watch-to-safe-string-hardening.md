# ADR-378: OpenAPI Generator, Emitted Client & CLI Watcher `toSafeString()` Hardening

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Valdevra.js Engineering
- **Supersedes:** —
- **Related:** `ADR-312`, `ADR-374`, `ADR-376`, `ADR-377`

## Context

Continuing the post-`ADR-377` audit of remaining raw `String(...)` coercions outside `@valdevra/core` browser exports identified two tooling/server paths where null-prototype or unstringifiable values could throw unhandled exceptions:

1. `src/valdevra/openapi.ts` — Both the generator (`generateOpenApiSpec` `statusCode`, `escapeJsDoc`, `generateTypeScriptClient` `title`/`version`/`openapi`, and `ep.method`) and the emitted standalone `ValdevraApiClient` (`baseUrl`, `headers()`, `serializeQuery()`) called raw `String(...)`. Additionally, `headers()` checked `if (this.token)` and passed `this.token` directly into `RegExp.prototype.test()`, which throws if a non-string truthy token with a broken `toString()` hook is supplied at runtime, and `spec.servers[0]?.url` was serialized without verifying it is a string.
2. `src/valdevra/cli.ts` — Both `fs.watch` callbacks (recursive and fallback directory watchers) called `String(filename)` without using the existing `toSafeString()` import.

Both files are strictly outside `@valdevra/core` (`packages/core/src/index.ts`), maintaining zero browser bundle impact (`153,595 B` gzip -9 against the `153,600 B` ceiling).

## Decision

1. **`src/valdevra/openapi.ts`**:
   - Import and apply `toSafeString()` from `./runtimeInternals.ts` in `generateOpenApiSpec()` (`statusCode` with POST/default fallback), `escapeJsDoc()`, and `generateTypeScriptClient()` (`title`, `version`, `openapi`).
   - Replace `String(ep.method).toUpperCase() === 'HEAD'` with `methodLower === 'head'`.
   - Validate `spec.servers[0]?.url` is a string before embedding the default `baseUrl`.
   - Emit a zero-dependency private `toSafeString(value: unknown): string` helper inside generated `ValdevraApiClient` classes and use it in the constructor (`rawBase`), `headers()`, and `serializeQuery()`.
   - Fail closed in generated `headers()` with `Invalid authorization token` when a truthy `this.token` is not a string or contains control characters.
2. **`src/valdevra/cli.ts`**:
   - Guard both `fs.watch` callbacks with `const safeName = filename ? toSafeString(filename) : '';`.
3. Update the `ADR-312` generated-code assertion to match `this.setOwn(out, k, headerVal);` and add an `ADR-378` regression test in `packages/server/src/server.test.ts` executing the transpiled generated client (`603` workspace tests, `369` ADRs, `439` Markdown docs, `snap-0002-adr-378`).

## Consequences

- Generated OpenAPI specs and standalone TypeScript API clients tolerate malformed null-prototype or unstringifiable values safely and reject non-string authorization tokens deterministically.
- CLI file watching never crashes on exotic `fs.watch` filename payloads.
- `@valdevra/core` browser ESM bundle weight remains unchanged (`0 B` impact).
