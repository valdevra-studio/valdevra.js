# ADR-347: CLI and Crypto Internals Boundary Guards

- **Date:** 2026-12-28
- **Status:** Accepted
- **Scope:** `src/valdevra/cli.ts`, `src/valdevra/cryptoInternals.ts`, `packages/cli/src/cli.test.ts`

## Context

Under **Master Engineering Directive V8.0**, a boundary-safety audit of the remaining non-core server/CLI modules focused on `src/valdevra/cli.ts` and `src/valdevra/cryptoInternals.ts` (zero transitive import impact on `@valdevra/core` browser bundles).

Concrete malformed-input, header-injection-hygiene, and TOCTOU filesystem gaps were found:

1. **`src/valdevra/cli.ts`:**
   - Exported project APIs (`inspectValdevraProject`, `analyzeValdevraProject`, `lintValdevraProject`, `inspectValdevraCache`, `initValdevraProject`, `formatValdevraProject`, `checkValdevraUpgrade`, `lookupValdevraDocs`) accepted arbitrary `projectDir` values (including non-strings or control characters) and unvalidated `options` objects (`null`, arrays, or non-string fields such as `appName`, `entry`, `paths`, `search`, `topic`, `target`, `routing`, `port`).
   - `runValdevraCli()` did not validate that `argv` is an array of strings or that `io` is a plain object.
   - `createValdevraDevServer()` did not validate `options` as a plain object, did not reject ASCII control characters in `host` or `outDir`, interpolated `event` directly into SSE frames without stripping control characters, lacked `entry.isFile()` and per-file `try/catch` guards in `collectScopedStyles()` / `rebuild()`, did not guard `explicitChangedPaths` array/string entries, and lacked `try/catch` around `fs.readFileSync()` when serving resolved HTML/static files (TOCTOU deletion risk).
   - Internal helpers (`ensureInsideDir`, `decodeSafeRequestPath`, `formatUrlBaseHost`, `assertRealPathInsideRoot`, `loadProjectCompilerAliases`, `parseCliDefineFlags`, `writeScaffoldFiles`, `parseDecimalIntInRange`, `normalizeCompilerTarget`, `parseFieldSpecs`, `measureDirStats`, `collectLocalDocFiles`) lacked defensive type/control-char/filesystem error guards.
   - `checkValdevraUpgrade()` cast `manifest.engines` without a plain-object check (`engines: []`).
2. **`src/valdevra/cryptoInternals.ts`:**
   - `toBase64Url()` and `toHex()` did not check `bytes instanceof Uint8Array`.
   - `timingSafeEqualBytes()` did not guard against non-`Uint8Array` inputs.

## Decision

1. Add `isPlainRecord()` and `assertProjectDir()` to `src/valdevra/cli.ts` and harden all listed helpers, exported project APIs, `runValdevraCli()`, and `createValdevraDevServer()` (including SSE event-name sanitization, safe JSON serialization, `entry.isFile()` checks, and TOCTOU-safe filesystem reads).
2. Guard `toBase64Url()`, `toHex()`, and `timingSafeEqualBytes()` in `src/valdevra/cryptoInternals.ts` with `instanceof Uint8Array`.
3. Add a targeted regression test (`ADR-347`) in `packages/cli/src/cli.test.ts`.

## Consequences

- Malformed CLI/API options, control characters, non-array `argv`, non-`Uint8Array` crypto helper inputs, directory entries posing as source/CSS/artifact files, and concurrent file deletions fail cleanly or degrade safely instead of throwing unhandled crashes.
- Zero bytes added to `@valdevra/core` browser bundles (`<= 153,600 B` gzip budget preserved).
- Workspace test count advances from `569` to `570`, ADR count from `337` to `338`, and Markdown documentation count from `407` to `408`.
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
