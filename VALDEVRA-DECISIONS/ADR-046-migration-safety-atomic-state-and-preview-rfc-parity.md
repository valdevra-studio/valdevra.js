# ADR-046: Database Migration Safety, Atomic State & Preview RFC/Security Parity

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 51
- **Categories**: Category 16 (Database Infrastructure), Category 29 (Command-Line Interface), Category 35 (Deployment & Production Operations)

## Context

Inspection of CLI database migration and production preview flows (`src/valdevra/cli.ts`) surfaced concrete safety and RFC-compliance gaps:

1. **`valdevra migrate` lacked pre-flight safety checks and atomic state writes**:
   - `--dir` accepted arbitrary paths without confinement inside the target project directory (path traversal risk).
   - Duplicate migration version numbers (e.g. `0001_alpha.sql` and `0001_beta.sql`) and missing previously-applied SQL files went undetected in `status` and `up`.
   - `migrate up` validated empty SQL files incrementally or risked leaving partial logs/state when a later migration failed validation.
   - Paired `.down.sql` rollback files were not surfaced in `status` or `down`.
   - `--steps` accepted `0`, negative, empty, scientific-notation, or non-integer inputs.
   - `.valdevra/migrations.json` was overwritten directly instead of atomically via temp file + `renameSync`, risking truncated state on crash/interruption.
   - `migrate` lacked structured `--json` output across `status`, `up`, and `down`.
2. **`valdevra preview` had port-validation, conditional ETag, and smoke-probe gaps**:
   - `--port` did not reject invalid/empty/scientific-notation values or safely support ephemeral `--port 0`.
   - `If-None-Match` matching did not parse RFC 9110 comma-separated token lists, `*`, or weak `W/` prefix normalization, and `304 Not Modified` responses retained `content-length`.
   - `preview --smoke` checked only `x-content-type-options` and `x-frame-options`, omitting `referrer-policy`, `cross-origin-opener-policy`, and live verification of conditional `304` handling.

## Decision

1. **Harden `valdevra migrate` (`src/valdevra/cli.ts`)**:
   - Add strict `parseArgs` with `try/catch` and `--json` output across `status`, `up`, and `down`.
   - Guard `--dir` with `resolveSafePath(projectDir, parsed.values.dir)` to reject path traversal.
   - Detect duplicate migration versions (`[DUPLICATE]`, `healthy: false`, fail-closed exit `1` on `up`) and missing applied migration files (`[MISSING]`, `healthy: false`, fail-closed exit `1` on `up`).
   - Pre-validate **all** pending migrations (duplicates, missing applied, drift, empty SQL) before mutating state or logging any as applied.
   - Track paired `.down.sql` files (`hasDownSql` in JSON, `[down]` badge in text `status`/`down`).
   - Validate `--steps` as a strict positive decimal integer (`/^\d+$/`, `>= 1`).
   - Persist `.valdevra/migrations.json` atomically via `writeMigrationStateAtomic()` (sibling temp file `.migrations.<pid>.<rand>.tmp` + `fs.renameSync()` + cleanup on error).
2. **Harden `valdevra preview` (`src/valdevra/cli.ts`)**:
   - Add strict `parseArgs` with `try/catch` and validate `--port` as a decimal integer in `0..65535` (allowing ephemeral `0`, rejecting `""`, whitespace, negative, `> 65535`, non-digits, and scientific notation).
   - Implement RFC 9110 `If-None-Match` list matching (`*`, comma-separated values, weak `W/` stripping) and omit `content-length` on `304 Not Modified` responses.
   - Extend `preview --smoke` to verify all 4 security headers (`x-content-type-options`, `x-frame-options`, `referrer-policy`, `cross-origin-opener-policy`) and send a conditional `If-None-Match` probe verifying `304` without `content-length` (`conditionalNotModified` in `--json`).

## Consequences

- **Positive**: Crashes during migration state writes cannot corrupt `.valdevra/migrations.json`; duplicate/missing/empty migrations fail closed before mutating state; `--dir` traversal is blocked; `valdevra preview` matches RFC 9110 conditional response semantics and verifies all 4 production security headers during `--smoke`.
- **Compatibility**: Existing `valdevra migrate [status|up|down]` and `valdevra preview` invocations remain backward-compatible; `--json` and `conditionalNotModified` are additive. Zero new external runtime dependencies.
- **Verification**: Covered by 2 new tests in `packages/cli/src/cli.test.ts` (`14/14` passing) and full repository verification gates (`44/44` root, `113/113` non-React + `7/7` React workspaces, `typecheck:strict`, `check:declarations`, `docs:check`, `workflows:check`, `test:compatibility`, `pack:check`, `doctor`, `lint`, strict audits, and `test:production-server`).
