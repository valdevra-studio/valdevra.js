# ADR-078: Form Draft Exclusion, Array Error Sync & Subscription Cleanup

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/form.ts`, `packages/core/src/core.test.ts`

## Context

An audit of `src/valdevra/form.ts` uncovered a critical secret-persistence bug in `saveDraft()` and `restoreDraft()`, where the immutable return value of `setFormPathValue()` was discarded — causing `persistDraft.exclude` fields (such as `password` or nested tokens) to be written to storage and restored from tampered drafts. The audit also found unguarded `storage.setItem()` throws, stale `syncOwnedErrors` entries after array mutations, non-finite `fieldArray.insert()` index handling, and untracked `subscribe()` / `bind()` reactive watchers during `destroy()`.

## Decision

1. **Draft exclusion & storage safety (`src/valdevra/form.ts`)**:
   - Add `omitFormPath()` to delete excluded leaf paths (including nested paths) on cloned draft objects without mutating live form state or injecting `undefined` overrides during deep merge.
   - Omit excluded paths in `saveDraft()` and wrap `draftStorage.setItem()` in `try/catch` returning `false` on storage errors (e.g., `QuotaExceededError`).
   - Reassign `sanitized = setFormPathValue(...)` in `restoreDraft()` when restoring excluded baseline values, and call `omitFormPath(sanitized, exPath)` when no baseline value exists.
2. **Array state & lifecycle hygiene (`src/valdevra/form.ts`)**:
   - Remap `syncOwnedErrors` alongside `fieldErrors`, `touchedFields`, `validatingFields`, and `fileMetadata` in `remapArrayPathState()`.
   - Clamp non-finite `fieldArray.insert(index, item)` indices safely to append at the end of the array.
   - Track `subscribe()` and `bindControlElement()` watcher unsubscribe callbacks in `watchCleanups` so `form.destroy()` tears them down cleanly.

## Verification

- Added `Phase 82` regression tests in `packages/core/src/core.test.ts`.
- Verified via workspace tests, compatibility & bundle-budget checks, npm pack checks, documentation checks, production server smoke test, compilation, and linting.
