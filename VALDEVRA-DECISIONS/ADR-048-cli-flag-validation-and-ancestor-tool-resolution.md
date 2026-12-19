# ADR-048: CLI Runtime Flag Validation, Target Alias Parity & Shared Ancestor Tool Resolution

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 53
- **Categories**: Category 1 (Project Foundation & Governance), Category 29 (Command-Line Interface), Category 32 (TypeScript & Developer Experience)

## Context

Following Phase 51 (`migrate`/`preview`) and Phase 52 (`create`/`init`/`generate`/`format`/`upgrade`/`docs`), an audit of the remaining top-level commands in `src/valdevra/cli.ts` (`audit`, `lint`, `bench`, `analyze`, `cache`, `build`, `inspect`, `dev`/`start`, and `deploy`) identified four remaining CLI reliability gaps:

1. **Uncaught `parseArgs` exceptions and silent flag coercion**:
   - Passing unknown or malformed flags to `audit`, `lint`, `bench`, `analyze`, `cache`, `build`, `inspect`, `dev`/`start`, or `deploy` threw uncaught `ERR_PARSE_ARGS_*` stack traces instead of returning exit code `1` with an actionable error.
   - `audit` silently accepted arbitrary positional subcommands; `bench --budget-ms ""` parsed `Number("") === 0`; `analyze --target` and `--budget-kb` fell back silently on invalid inputs; `build --target` and `--define`/`--alias` skipped key/value format validation; `dev`/`start` ignored invalid explicit `--port`/`--debounce` values; and `deploy --health-path` relied solely on downstream sanitization rather than rejecting unsafe flags upfront.
2. **Compiler vs. starter `--target` naming consistency**: `create` uses `--target node|edge|static` while `analyze`, `build`, and `dev`/`start` target `CompilerTarget` (`client|server|edge`). Users scaffolding with `--target node` and invoking `valdevra build --target node` expected `'node'` to normalize to `'server'` rather than failing or silently falling back to `'client'`.
3. **Duplicated ancestor `node_modules` resolution**: `test`, `lint --typecheck`, `typecheck`, `build`, and `dev`/`start` contained separate helpers or only checked `targetDir/node_modules`, causing subprojects or generated workspaces under a monorepo root to miss installed `typescript`/`tsx` tooling.

## Decision

1. **Unify ancestor tool resolution via `findAncestorFile()` (`src/valdevra/cli.ts`)**:
   - Replace duplicate ancestor lookups with shared `findAncestorFile(startDir, segments)`.
   - Route `test`, `typecheck`, `lint --typecheck`, `build` fallback `tsc --noEmit`, and `dev`/`start` (including `tsx` `--import` loader resolution on Node `< 22.18.0`) through `findAncestorFile()` and shell-free `process.execPath` spawning.
2. **Wrap `parseArgs` in `try/catch` and enforce fail-closed validation across all remaining commands (`src/valdevra/cli.ts`)**:
   - `audit`: validate positional subcommand (`universal|a11y|seo|security`).
   - `bench`: reject empty/non-numeric/non-positive `--budget-ms`.
   - `analyze` / `build` / `dev` / `start`: validate `--target` via `normalizeCompilerTarget()` (`client|server|node|edge`, mapping `'node'` cleanly to `'server'` and failing closed on invalid targets), `analyze --budget-kb` (`> 0`), `build --define` (`KEY=VALUE`) and `--alias` (`ALIAS=TARGET`), and `dev`/`start` explicit `--port` (`1..65535`) and `--debounce` (`10..60000`).
   - `deploy`: fail closed on explicit `--health-path` values that omit leading `/`, contain `..` traversal, quotes, whitespace, query strings, or hash fragments.

## Consequences

- **Positive**: Every command in `@valdevra/cli` now handles unknown flags and invalid arguments uniformly without raw stack traces or silent coercion, monorepo subprojects locate ancestor `typescript`/`tsx` binaries reliably, and `--target node` maps predictably to server compilation without introducing any external dependencies.
- **Verification**: Covered by Phase 53 regression tests in `packages/cli/src/cli.test.ts` (`16/16` passing) alongside all workspace, compatibility, documentation, audit, and production smoke gates.
