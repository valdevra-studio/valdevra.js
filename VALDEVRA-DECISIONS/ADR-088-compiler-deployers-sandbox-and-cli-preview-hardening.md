# ADR-088: Compiler, Deployers, Sandbox & CLI Preview Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/compiler.ts`, `src/valdevra/deployers.ts`, `src/valdevra/sandbox.ts`, `src/valdevra/cli.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, `src/valdevra/valdevra.test.ts`

## Context

Following ADR-087, we audited the standalone compiler, deployment manifest generator, browser sandbox executor, and CLI preview server for lexical delimiter edge cases, cache bound issues, prototype-pollution attributes, malformed deploy identifiers/dates, unbounded console logs, and preview path/symlink escapes.

## Decisions

1. **Compiler (`src/valdevra/compiler.ts`)**:
   - Updated `findBalancedPair()`, `findBalancedEnd()`, and `findBalancedBraceEnd()` to scan the pre-masked lexical source (`scanLexicalMask()`), eliminating delimiter mismatches caused by regex literals containing `)`/`}` or nested template expressions while reusing existing masks across `hoistStaticCalls()`, `eliminateBalancedDeadBranches()`, `dropConsole`, `stripServerActionsForClient()`, and `pruneUnusedExportsInCode()`.
   - Normalized `createCompilerCache(maxEntries)` so non-finite or `< 1` limits fall back safely to `256`, and promoted hits to most-recently-used order for true LRU eviction.
   - Guarded `<vwf-template>` attribute parsing in `parseTemplateMarkup()` against `__proto__`, `constructor`, and `prototype` using `Object.defineProperty`.

2. **Deployers (`src/valdevra/deployers.ts`)**:
   - Updated `sanitizeDeploySlug()` to trim leading/trailing dots and reject `.`, `..`, `__proto__`, `constructor`, and `prototype`.
   - Stripped all ASCII control characters (`[\x00-\x1f\x7f]`) in `sanitizeDeployValue()`.
   - Validated Cloudflare `compatibilityDate` as a real UTC calendar date (rejecting impossible dates like `2026-02-31`).

3. **Sandbox (`src/valdevra/sandbox.ts`)**:
   - Bounded `executeValdevraSnippet()` console log accumulation to `500` entries with a single trailing truncation warning to protect browser memory against noisy loops.

4. **CLI Preview Server (`src/valdevra/cli.ts`)**:
   - Upgraded preview request path decoding to an 8-pass percent-decode convergence loop rejecting control characters and backslashes.
   - Verified `fs.realpathSync(filePath)` stays inside `fs.realpathSync(artifactDir)` to prevent symlink escapes outside the preview root.
   - Made the `.html` `cache-control: no-cache` check case-insensitive.

## Verification

- Added **Phase 89** (`packages/core/src/core.test.ts`), **Phase 85** (`packages/server/src/server.test.ts`), and **Phase 63** (`src/valdevra/valdevra.test.ts`) regression tests.
- Preserved `0` external runtime dependencies across all 11 `@valdevra/*` packages and `0` `node:*`/React imports in `@valdevra/core`.
