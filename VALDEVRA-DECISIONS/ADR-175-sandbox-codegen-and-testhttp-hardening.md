# ADR-175: Sandbox, Codegen & Test HTTP Hardening

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Scope**: `src/valdevra/sandbox.ts`, `src/valdevra/codegen.ts`, `src/valdevra/testHttp.ts`, `packages/server/src/server.test.ts`

## Context
A production audit across the interactive execution sandbox, code scaffolding generator, and HTTP test harness identified concrete security, parsing, and correctness issues:

1. **`src/valdevra/sandbox.ts`**:
   - `stripImportsForSandbox()` matched `import [\s\S]*? from '@valdevra/...'`, allowing an unrelated earlier `import` statement to be swallowed across semicolons up to a later `@valdevra/*` import.
   - `formatSandboxLogArg()` called raw `String(arg)` without guarding objects whose `toString()` / `valueOf()` throws, causing `console.log(...)` to crash snippet execution.

2. **`src/valdevra/codegen.ts`**:
   - `sanitizeIdentifier()` allowed JavaScript reserved keywords (`class`, `return`, `default`, etc.) and prototype keys (`__proto__`, `constructor`, `prototype`), producing invalid or unsafe TypeScript object/interface literals.
   - Colliding sanitized field names across `generateResourceScaffold()`, `generateSchemaScaffold()`, `generateAiToolScaffold()`, and `generateFormScaffold()` emitted duplicate object/interface keys.

3. **`src/valdevra/testHttp.ts`**:
   - `sanitizeTestHttpJson()` silently returned `null` past nesting depth `32` instead of throwing, masking deeply nested JSON payloads rather than returning HTTP `400`.
   - `buildFetchFromPipeline()` matched `content-type` case-sensitively and did not guard `outHeaders.set(k, v)` against malformed handler header names/values.
   - `createTestHttpClient()` did not reject cookie names containing `;`, `=`, `\r`, `\n`, or `\0` in `setCookie()` and `options.cookies`, and `readJson()` did not strip prototype-polluting keys (`__proto__`, `constructor`, `prototype`).

## Decision
Apply targeted, backwards-compatible hardening across all three modules:
- **`sandbox.ts`**: restrict `stripImportsForSandbox()` so it cannot span `;` or quote delimiters across statements, and add `safeToString()` fallback inside `formatSandboxLogArg()`.
- **`codegen.ts`**: reject/prefix JS reserved keywords and prototype names in `sanitizeIdentifier()`, and introduce `normalizeUniqueFields()` to deterministically deduplicate colliding sanitized field names (`name`, `name_2`, ...) across resource, schema, AI tool, and form generators.
- **`testHttp.ts`**: throw `RangeError` past depth `32` in `sanitizeTestHttpJson()` (returning `400 Invalid JSON request body`), match `content-type` case-insensitively, guard `outHeaders.set()`, reject cookie names matching `/[;=\r\n\0]/`, and strip unsafe prototype keys via a `JSON.parse` reviver in `readJson()`.

## Verification
- Regression coverage added in `packages/server/src/server.test.ts` (`ADR-175`).
- Verified across full package builds, strict typecheck, lint, declaration check, unit/workspace/compatibility tests, packaging, production server smoke test, docs/workflows checks, and CLI strict audits.
