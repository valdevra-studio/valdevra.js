# ADR-398: Hoisted Compiler Regexes, CSS Module/Token Guards, and Safe Form Coercion

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0
- **Workspace Version:** `1.1.2` (`valdevra` public unified package + `11` private internal `@valdevra/*` workspaces, `0` external runtime dependencies)

## Context

Continuing iterative hardening across `@valdevra/core` (zero browser bundle growth / keeping inside the `153,600 B` gzip budget):

1. `src/valdevra/compiler.ts` reconstructed `STATIC_IMPORT_RE`, `TOP_IMPORT_RE`, `DIRECTIVE_RE`, and 7 separate reactive-primitive regexes on every call to `analyzeValdevraSource()` and `hoistUseServerDeclarations()`.
2. `src/valdevra/styles.ts`:
   - `extractComposes()` inside `compileCssModule()` constructed `new RegExp(\`__${hashSuffix}$\`)` for every selector on every CSS rule.
   - `sanitizeCssDeclValue()`, `stripCssDescriptorDelimiters()`, and `defineDesignTokens().varRef()` used raw `String()` instead of `toSafeString()`.
   - `stripCssDescriptorDelimiters()` duplicated the inline ASCII control-character regex with an `eslint-disable-next-line no-control-regex` suppression instead of reusing `CONTROL_CHAR_GLOBAL_RE`.
   - `defineDesignTokens()` did not skip `UNSAFE_KEYS` (`__proto__`, `constructor`, `prototype`) when populating `cssVars` or processing theme overrides.
3. `src/valdevra/form.ts`:
   - `remapArrayPathState()` and `revalidateArrayOnMutation()` duplicated inline regex escaping (`arrayPath.replace(...)`), and `remapRecord()` wrote directly without `UNSAFE_PATH_KEYS` / `setCleanProp()` protection.
   - `toFormFileMeta()` (`name`, `type`) and `toFormData()` (`fd.append(prefix, String(obj))`) used raw `String()` instead of `toSafeString()`.

## Decision

1. **Compiler (`src/valdevra/compiler.ts`)**: Hoist `STATIC_IMPORT_RE`, `TOP_IMPORT_RE`, `DIRECTIVE_RE`, and a single global `REACTIVE_PRIM_RE` regex (replacing 7 per-file regex constructions) to module scope. `matchAll()` clones global regex state internally, making module-level reuse safe.
2. **Styles (`src/valdevra/styles.ts`)**:
   - Compute `hashSuffixToken = \`__${hashSuffix}\`` once per `compileCssModule()` call and strip with `endsWith`/`slice` instead of per-selector `new RegExp()`.
   - Import and reuse `toSafeString()` in `sanitizeCssDeclValue()`, `stripCssDescriptorDelimiters()`, and `defineDesignTokens().varRef()` (converting `name` **before** `hasOwn.call(cssVars, safeName)` so `ToPropertyKey` cannot throw on custom `toString()` objects).
   - Reuse `CONTROL_CHAR_GLOBAL_RE` in `stripCssDescriptorDelimiters()` (dropping the inline regex and `eslint-disable` comment).
   - Skip `UNSAFE_KEYS` entries in `defineDesignTokens()` for both base `tokens` and theme `overrides`.
3. **Shared `escapeRegExp()` (`src/valdevra/runtimeInternals.ts`)**: Exported a single `escapeRegExp()` helper and reused it across `compiler.ts`, `styles.ts`, `form.ts`, and `cloudArtifacts.ts` (eliminating 4 duplicate regex-escape implementations and keeping `@valdevra/core` inside its `153,600 B` browser gzip cap).
4. **Forms (`src/valdevra/form.ts`)**:
   - Reuse shared `escapeRegExp` across `remapArrayPathState()` and `revalidateArrayOnMutation()`.
   - Reuse shared `setSafeOwn()` inside `remapRecord()` (skipping `UNSAFE_PATH_KEYS`).
   - Replace raw `String()` in `toFormFileMeta()` and `toFormData()` with `toSafeString()`.
5. **Tests & Sync**: Added 1 regression test in `packages/core/src/core.test.ts` (`613 -> 614` workspace tests) and synchronized `snapshots.ts`, `analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-*.md`, `docs/CAPABILITY_AUDIT.md`, `CHANGELOG.md`, and `VALDEVRA-IMPLEMENTATION-STATUS.md` to `ADR-398` / `snap-0002-adr-398` (`389` ADRs, `459` verified Markdown docs).

## Honest Release & External Gate Status

- Local verification scope only (`gitAvailable: false`, no `.git` metadata).
- `pnpm` is not installed in this container; Deno remains explicitly excluded.
- Hosted Ubuntu CI matrix, npm publish of `1.1.2`, Dependabot activation, live external provider credentials, manual assistive-technology/cross-browser sweeps, external soak tests, and reconciliation of `valdevra/valdevra.js` vs Directive V8.0 `valdevra-studio/valdevra.js` repository URLs remain open.
