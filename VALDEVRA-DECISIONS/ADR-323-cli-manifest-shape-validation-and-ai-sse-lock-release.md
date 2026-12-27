# ADR-323: CLI Manifest Shape Validation and AI SSE/NDJSON Reader Lock Release

- **Status**: Accepted
- **Date**: 2026-12-27
- **Phase**: 303
- **Scope**: `@valdevra/cli`, `@valdevra/ai-models`

## Context

Three defensive edge cases remained in CLI manifest inspection and AI streaming parsers:

1. `detectMissingValdevraPackages` and `inspectValdevraProject` in `src/valdevra/cli.ts` trusted parsed `package.json` and workspace `package.json` values to be plain objects with plain-object dependency maps and string metadata fields. A string dependency map (e.g., `"dependencies": "oops"`) caused `Object.keys(...)` to emit character indices (`"0"`, `"1"`, ...), an array passed the `typeof === 'object'` check, non-string metadata fields leaked into reports, and regex-parsed `port` values were not bounded to `0..65535`.
2. `parseSseStream` and `parseNdjsonStream` in `src/valdevra/ai/models/sse.ts` called `await reader.cancel()` in `finally` without calling `reader.releaseLock?.()`, leaving the `ReadableStream` locked if cancellation threw or failed to release, and did not guard against `undefined` chunks from non-standard mock/custom streams.
3. Gemini (`src/valdevra/ai/models/gemini.ts`) and Anthropic (`src/valdevra/ai/models/anthropic.ts`) SSE stream parsers checked `typeof === 'object'` without `!Array.isArray(...)` for `json.candidates[0]` and `ev.content_block`.

## Decision

1. Validate parsed `package.json` and workspace `package.json` roots and dependency sections (`dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies`) as non-null, non-array objects, verify string metadata fields (`name`, `version`, `type`, `engines.node`), and bound parsed config `port` to safe integers in `0..65535` in `src/valdevra/cli.ts`.
2. Guard `if (!value) continue;` and call `reader.releaseLock?.()` inside a nested `finally` block in both `parseSseStream` and `parseNdjsonStream` in `src/valdevra/ai/models/sse.ts`.
3. Add `!Array.isArray(...)` guards to `json.candidates[0]` in `src/valdevra/ai/models/gemini.ts` and `ev.content_block` in `src/valdevra/ai/models/anthropic.ts`.

## Consequences

- Malformed root/workspace manifests and out-of-range config ports are safely ignored without corrupting CLI reports or workspace dependency scans.
- `ReadableStream` bodies are always unlocked after SSE/NDJSON early exit, `[DONE]`, cancellation, or error.
- Zero impact on the `@valdevra/core` browser bundle size.
- Adds 2 regression tests across `@valdevra/cli` and `@valdevra/ai-models` (`537` total workspace tests).
