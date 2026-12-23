# ADR-178: CLI Lexical Parsing, Prototype-Key Guards, Format Containment & Dev Server Request Hardening

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/cli.ts`, `packages/server/src/server.test.ts`

## Context
A full production audit of `src/valdevra/cli.ts` identified several edge-case and security gaps across compiler configuration loading, project inspection, project formatting, upgrade checks, CLI flag validation, and the native dev server HTTP handler:

1. `loadProjectCompilerAliases()` stripped comments with line/block regexes (unsafe when JSON strings contain `//` or `/*`) and did not reject `__proto__`, `constructor`, or `prototype` keys or non-string `baseUrl`/`paths` entries. `parseCliDefineFlags()` likewise lacked prototype-key guards.
2. `build` accepted unsafe `--define` / `--alias` keys (`__proto__`, `constructor`, `prototype`) instead of failing closed.
3. `extractCallBlocks()` in `inspectValdevraProject()` scanned raw source without skipping comments and treated `prev !== '\\'` as unescaped (breaking on escaped trailing backslashes such as `"foo\\"`).
4. `initValdevraProject()` checked `typeof nextPkg.dependencies === 'object'` without excluding arrays (`Array.isArray`).
5. `formatValdevraProject()` resolved `options.paths` entries with `path.resolve(rootDir, p)` without enforcing containment inside `rootDir`.
6. `checkValdevraUpgrade()` assumed parsed `package.json` manifests were plain objects (non-null, non-array).
7. `createValdevraDevServer()` duplicated request-path logic without the multi-pass `decodeURIComponent` convergence/control-character check, `GET`/`HEAD` method restriction, or `fs.realpathSync()` symlink containment already enforced in `preview`, allowing encoded dotfiles such as `/%2eenv` to bypass `isHiddenOrBlockedPath()` before disk lookup.

## Decision
1. Add shared `UNSAFE_CLI_KEYS`, `decodeSafeRequestPath()`, and `assertRealPathInsideRoot()` helpers in `src/valdevra/cli.ts`.
2. Switch `loadProjectCompilerAliases()` to `stripCommentsLexical()`, validate `parsed`, `baseUrl`, `paths`, and entry types, allocate null-prototype maps in both `loadProjectCompilerAliases()` and `parseCliDefineFlags()`, and ignore unsafe keys; fail closed in `valdevra build` when `--define` or `--alias` specifies an unsafe key.
3. Update `extractCallBlocks()` to scan `stripCommentsLexical(src)` and compute backslash parity for string-literal termination.
4. Guard `Array.isArray(nextPkg.dependencies)` in `initValdevraProject()`, enforce `ensureInsideDir(rootDir, p)` for `options.paths` in `formatValdevraProject()`, and validate parsed manifests as non-null non-array objects in `checkValdevraUpgrade()`.
5. Reuse `decodeSafeRequestPath()` and `assertRealPathInsideRoot()` in both `preview` and `createValdevraDevServer()`, and enforce `GET`/`HEAD` (`405 Method Not Allowed`, `allow: GET, HEAD`) and pre-check decoded paths against `isHiddenOrBlockedPath()` in `createValdevraDevServer()`.

## Consequences
- No new runtime dependencies or `@valdevra/core` bundle footprint changes (`cli.ts` lives in `@valdevra/cli`).
- Encoded dotfiles, symlinks escaping root directories, non-`GET`/`HEAD` dev-server requests, path escapes via `format`, and prototype-polluting CLI flags/configs are consistently rejected.
- Project inspection handles comments containing unmatched braces/quotes and escaped backslashes inside string literals accurately.
