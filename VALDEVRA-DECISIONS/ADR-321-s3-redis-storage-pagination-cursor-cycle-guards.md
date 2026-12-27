# ADR-321 — Pagination Cursor Cycle Detection Across S3, Redis `SCAN`, and Storage Scans

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Core Bundle Impact:** Zero (`0 B` added to `@valdevra/core` browser bundles; all edits are strictly server/runtime modules)

## Context

Following the GCS `nextPageToken` cycle fix in `ADR-320`, a repository-wide audit of all remaining server-side cursor pagination loops surfaced three equivalent cycle/stuck-cursor gaps:

1. `createS3ArtifactBackend().listObjectKeys()` in `src/valdevra/cloudArtifacts.ts` only checked `nextToken === continuationToken`, allowing cycling `A -> B -> A` `NextContinuationToken` values to loop across all `100` pages.
2. `adaptRedisLikeCache().scanKeysByPattern()` in `src/valdevra/adapters.ts` had no `seenCursors` tracking (only a `1000`-iteration cap) and pushed non-string batch entries directly into `found`.
3. `scanAllMetas()`, `scanAllObjects()`, and `deletePrefix()` in `src/valdevra/storage.ts` had no `seenCursors` tracking or `typeof res.cursor === 'string'` check, allowing stuck or cycling adapter cursors to spin across all `100` / `200` pages.

## Decision

1. **`src/valdevra/cloudArtifacts.ts` (`listObjectKeys`):** Track `seenTokens = new Set<string>()` and break immediately on any previously seen `NextContinuationToken`.
2. **`src/valdevra/adapters.ts` (`scanKeysByPattern`):** Track `seenCursors = new Set<string>(['0'])`, terminate immediately when `nextCursor` is `'0'` or previously seen, and skip non-string `batch` entries.
3. **`src/valdevra/storage.ts` (`scanAllMetas`, `scanAllObjects`, `deletePrefix`):** Track `seenCursors = new Set<string>()` and require `typeof res.cursor === 'string' && res.cursor && !seenCursors.has(res.cursor)` to advance.

## Verification

- Added a targeted regression test in `packages/server/src/server.test.ts` covering cycling S3 `NextContinuationToken`, cycling Redis `SCAN` cursors (plus non-string key filtering), and cycling storage adapter cursors across `deletePrefix()`/`scanAllObjects()`/`scanAllMetas()` (`533` workspace tests total).
- Updated analytics snapshot metadata and docs to `snap-0002-adr-321` (`312` ADRs, `382` Markdown docs).
- Re-ran package builds, strict typecheck, declaration check, root/workspace/compatibility suites, docs/workflow/pack checks, CLI `doctor`/`lint`/`audit --strict`, production server smoke tests, `compile_applet`, and `lint_applet`.
