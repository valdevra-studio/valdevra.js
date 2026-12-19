# ADR-045: Lexical CLI Security/Lint Scanning & Test/Typecheck Execution Parity

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 50
- **Categories**: Category 18 (Security Engine), Category 29 (Command-Line Interface), Category 31 (Testing Infrastructure), Category 32 (TypeScript & DX)

## Context

Repository inspection against the 36-category Valdevra.js architecture directive exposed two concrete correctness defects and one documentation-alignment gap:

1. **Duplicate regex-based stripping in CLI static scanners (`src/valdevra/cli.ts`)**: Both `lintValdevraProject()` and `valdevra audit security` stripped comments/strings per line using a regex heuristic (`/\/(?:\\.|[^/\\])+\/[gimsuy]*/g` followed by quote and `//` replacement). This duplicated `@valdevra/core/compiler`'s existing `scanLexicalMask()` and introduced blind spots:
   - Lines containing URL strings (e.g. `const u = "https://example.com/a"; eval(x);`) had `//example.com/` turned into `//`, deleting the remainder of the line and hiding `eval(x)`.
   - Lines with two division operators (e.g. `const r = a / b; eval(x); const z = c / d;`) collapsed everything between slashes into `//`, blinding the scanner to `eval(x)`.
   - Closing lines of multi-line block comments (`*/ el.innerHTML = s;`) were skipped completely.
   - `rejectUnauthorized: false` and `cors({ origin: '*' })` checked raw lines, risking false positives inside comments or documentation strings.
2. **Rigid `valdevra test` and `valdevra typecheck` commands (`src/valdevra/cli.ts`)**:
   - Both treated `rest[0]` unconditionally as `targetDir`, breaking when users passed flags (`--filter`, `--project`, `--json`).
   - `valdevra test` leaked inherited `NODE_TEST*` environment variables when invoked programmatically inside another Node test process, causing nested `node --test` invocations to return exit `0` with empty stdout instead of genuinely executing target tests (which had masked a missing `@valdevra/core` import in `cli.test.ts` when running the generated plugin test without installing `@valdevra/core`).
   - `valdevra test` did not resolve ancestor `tsx` loaders for TypeScript tests on Node `< 22.18.0` or `.tsx` tests, and `valdevra typecheck` did not walk up ancestor `node_modules/typescript/bin/tsc` for shell-free execution.
3. **36-category audit alignment (`docs/CAPABILITY_AUDIT.md`)**: The capability checkpoint tracked 34 categories instead of the 36 categories specified by the updated master framework taxonomy.

## Decision

1. **Reuse `@valdevra/core/compiler`'s lexical scanner**:
   - Export `LexicalSpan`, `MaskedSourceResult`, and `scanLexicalMask()` from `src/valdevra/compiler.ts` (re-exported via `@valdevra/core/compiler`).
   - Add `stripCommentsLexical(source)` using comment spans from `scanLexicalMask()` to preserve string/template/regex literals and exact 1:1 line numbers.
   - Migrate both `lintValdevraProject()` and `valdevra audit security` to scan `scanLexicalMask(src).masked` for code-only sinks (`eval`, `new Function`, `dangerouslySetInnerHTML`, `innerHTML`, `document.write`, `rejectUnauthorized: false`, `exposeInternalErrors: true`) and `stripCommentsLexical(src)` for string-bearing security checks (`NODE_TLS_REJECT_UNAUTHORIZED = '0'`, hardcoded live secret prefixes, wildcard `cors({ origin: '*' })`).
2. **Harden `valdevra test` and `valdevra typecheck`**:
   - Add `parseArgs` with typed error handling to both commands.
   - `valdevra test [dir|files...]` supports `--filter`/`--name-pattern`, `--concurrency`, `--reporter` (`spec`/`tap`/`dot`/`junit`/`lcov`), `--timeout`, `--only`, `--dry-run`, `--json`, automatic ancestor `tsx` loader detection for Node `< 22.18.0` TS or `.tsx` tests, and `NODE_TEST*` env stripping so nested invocations execute faithfully and emit real output/exit codes.
   - `valdevra typecheck [dir]` supports `--project`/`-p`, `--json`, fail-closed missing-config errors, and shell-free ancestor `node_modules/typescript/bin/tsc` execution via `process.execPath`.
3. **Synchronize the 36-category evidence matrix**: Update `docs/CAPABILITY_AUDIT.md` to map all 36 categories honestly without promoting open external gates (screen-reader WCAG, soak load tests, hosted CI, live external providers, npm publication).

## Consequences

- **Positive**: Zero regex duplication; URL/division/block-comment/template-interpolation blind spots eliminated; real nested test execution prevents false-green CLI suites; zero new external runtime dependencies.
- **Compatibility**: Existing `valdevra test [dir]` and `valdevra typecheck [dir]` calls remain backward-compatible while gaining optional flags and structured `--json` output.
- **Test impact**: `packages/cli/src/cli.test.ts` now explicitly passes standalone starter/resource test files (`src/app.test.ts`, `src/tests/ticket.test.ts`) to `valdevra test` because the generated plugin test requires `@valdevra/core` to be installed.
