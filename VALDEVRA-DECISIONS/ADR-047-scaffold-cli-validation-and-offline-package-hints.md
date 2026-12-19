# ADR-047: Scaffold CLI Validation & Offline Missing-Package Guidance

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 52
- **Categories**: Category 27 (Configuration & Project Workflows), Category 29 (Command-Line Interface), Category 32 (TypeScript & Developer Experience)

## Context

Auditing `valdevra create`, `init`, `generate` (all 18 scaffold kinds), `format`/`fmt`, `upgrade`, and `docs` (`src/valdevra/cli.ts`) surfaced three developer-experience and safety defects:

1. **Uncaught `parseArgs` exceptions across project-workflow and generator commands**: Passing unknown or malformed flags (e.g. `valdevra generate plugin demo --unknown`, `valdevra create app --bogus`, `valdevra init --unknown`, `valdevra format --bogus`) threw uncaught `ERR_PARSE_ARGS_*` stack traces instead of returning exit code `1` with a clean error message.
2. **Silent option coercion on invalid enum and numeric flags**:
   - `create` and `init` silently coerced invalid `--target` to `'edge'`, invalid `--routing` to `'file-based'`, and invalid `--port` (`0`, `-1`, `65536`, `abc`, `1e2`, `""`) to `3000`.
   - `generate route --revalidate` silently coerced invalid values to `60`.
   - `generate api --method` silently fell back to `'POST'`.
   - `generate workflow --mode` silently fell back to `'sequential'`.
3. **Silent missing-package gap in offline starters**: Most `generate *` scaffolds import `@valdevra/core`, `@valdevra/server`, `@valdevra/react`, or `@valdevra/ai-*`, while fresh offline starter projects created via `valdevra create` ship only a minimal local `src/lib/valdevra-core.ts` subset. Previously, running `valdevra generate plugin` or `valdevra generate graphql` gave no indication that additional packages needed to be installed before tests or builds would resolve.

## Decision

1. **Add `parseDecimalIntInRange()` and fail-closed validation (`src/valdevra/cli.ts`)**:
   - Wrap `parseArgs` cleanly in `try/catch` across `create`, all 18 `generate` subcommands, `init`, `format`/`fmt`, `upgrade`, and `docs` (returning exit `1` with clean error output).
   - Validate `create` and `init` `--target` (`node`/`edge`/`static`), `--routing` (`file-based`/`declarative`), and `--port` (decimal integer `1..65535`).
   - Validate `generate route --revalidate` (decimal integer `>= 1`), `generate api --method` (`GET`/`POST`/`PUT`/`PATCH`/`DELETE`), and `generate workflow --mode` (`sequential`/`parallel`/`graph`).
2. **Add `detectMissingValdevraPackages()` and `writeAndReportScaffold()` (`src/valdevra/cli.ts`)**:
   - Route all 18 `generate` subcommands through `writeAndReportScaffold()`.
   - After writing scaffold files, scan generated imports for bare `@valdevra/*` packages (normalizing subpath imports such as `@valdevra/core/view` to `@valdevra/core`).
   - Check nearest ancestor `package.json` (`dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies`) and `node_modules/@valdevra/*` (up to 4 parent directories).
   - If any imported package is absent, emit a single non-fatal `Note: Install missing package(s) before running generated tests or builds: npm install <pkg...>` hint without blocking offline scaffolding.

## Consequences

- **Positive**: Invalid CLI flags fail fast and predictably without stack traces or silent misconfiguration; offline starter users immediately see the exact `npm install` command needed for generated scaffolds referencing `@valdevra/*` packages; zero new external runtime dependencies.
- **Compatibility**: Valid invocations of `create`, `init`, `generate`, `format`, `upgrade`, and `docs` remain backward-compatible; local-helper generators (`resource`, `api`, `schema`) and projects with declared or installed packages emit no extra note.
- **Verification**: Covered by a new Phase 52 CLI test in `packages/cli/src/cli.test.ts` (`15/15` passing); full repository verification passes (`44/44` root, `114/114` non-React + `7/7` React workspaces, `typecheck:strict`, `check:declarations`, `workflows:check`, `test:compatibility`, `pack:check`, `doctor`, `lint`, and strict `a11y`/`seo`/`security` audits).
