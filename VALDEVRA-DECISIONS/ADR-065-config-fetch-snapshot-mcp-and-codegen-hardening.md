# ADR-065: Config Own-Property Lookups, Starter Fetch/Snapshot JSON Safety, MCP Result Sanitization & Codegen Escaping

- **Status**: Accepted
- **Date**: 2026-12-20
- **Phase**: 71

## Context
During the post-1.1.1 hardening pass and browser bundle budget review (`@valdevra/core` root had only `166 B` of minified headroom after Phase 70):
1. `src/valdevra/env.ts` duplicated `sanitizeObjectKeys()` from `./security.ts` (already bundled into `@valdevra/core` root) and performed direct property lookups on `options.environments[environment]` and `envMap[binding.env]`, allowing inherited keys such as `toString` or `constructor` to leak into config layers or crash `parseEnvBindingValue()`.
2. The self-contained starter runtime emitted by `buildLocalCoreBundleSource()` in `src/valdevra/config.ts` parsed request bodies inside `createFetchHandler()` with raw `JSON.parse()` (no size cap or prototype-key sanitization) and assigned query parameter names directly onto a plain object.
3. `src/valdevra/testing.ts` `createSnapshotStore().importJson()` cleared existing snapshots before verifying the parsed JSON was a plain object and accepted unsafe keys; `exportJson()` used bracket assignment instead of `Object.defineProperty`.
4. `src/valdevra/ai/protocols/mcp.ts` `normalizeMcpResultOutput()` returned raw `JSON.parse(text)` without running `sanitizeJsonValue()`, unlike the rest of the MCP transport/server pipeline.
5. `src/valdevra/codegen.ts` stripped single quotes via `.replace(/'/g, '')` (failing on backslashes, newlines, and line separators) and passed `spec.revalidateSeconds` straight to `Math.max(1, ...)` without checking `Number.isFinite()`.

## Decision
1. **Deduplicate & Harden `env.ts`**: Import `sanitizeObjectKeys()` from `./security.ts`, remove local `sanitizeEnvJson()`, simplify `defineEnv()` property assignment after its `UNSAFE_CONFIG_KEYS` guard, and guard `options.environments` and `envMap[binding.env]` with `Object.prototype.hasOwnProperty.call`.
2. **Harden Starter `createFetchHandler()` in `config.ts`**: Add a self-contained `isUnsafeKey` helper (reused by `parseCookies()`), enforce a `1 MiB` payload limit returning `413`, recursively strip `__proto__`/`constructor`/`prototype` keys from parsed JSON (depth cap `32`), filter unsafe query keys, and share a compact `jr()` JSON response helper so generated projects stay zero-dependency and `@valdevra/core` root shrinks by `~314 B` (`460,320 B` vs `460,634 B`).
3. **Harden `createSnapshotStore()`**: Require a non-null non-array object in `importJson()` before clearing snapshots, skip unsafe keys on import, and use `Object.defineProperty()` in `exportJson()`.
4. **Harden MCP Tool Text Parsing**: Wrap `JSON.parse(text)` in `normalizeMcpResultOutput()` with `sanitizeJsonValue()`.
5. **Safe Codegen Literal Escaping**: Introduce `escapeSingleQuoted()` (escaping `\`, `'`, `\r`, `\n`, `\u2028`, `\u2029`) across resource, plugin, route, API, schema, agent, AI tool, form, i18n, and module scaffold generators, and clamp non-finite `revalidateSeconds` to `60`.

## Consequences
- All five modules enforce consistent prototype-safety, finite numeric bounds, and escaping invariants with zero new dependencies.
- Generated starter `src/lib/valdevra-core.ts` stays 100% self-contained while reclaiming `@valdevra/core` root browser ESM headroom.
- Regression tests in `packages/core` (importing and executing the real generated starter module), `packages/server`, and `packages/ai-protocols` (via `client.toToolset().getTools()`) cover every fix.
