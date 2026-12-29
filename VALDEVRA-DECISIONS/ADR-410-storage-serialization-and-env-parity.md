# ADR-410: Storage Serialization Boundaries & `.env.example` Parity

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During a live V8.0 verification pass against the imported repository workspace (`Node.js v22.24.0`, `npm 10.9.9`, `yarn@1.22.22`, `bun@1.4.5`, zero `.git` metadata):

1. **Live workspace test failure (`ADR-221`):** `npm run test:workspaces` failed with exit code `1` (`593/594` in batch 1; `624/625` total) because `.env.example` was missing the empty operational placeholders `NODE_ENV=` and `PORT=` (required by `server.ts` `defineEnv` and `ADR-221`).
2. **Remaining unguarded `JSON.stringify()` boundaries in `src/valdevra/storage.ts`:**
   - `sanitizeCustomMetadata()` copied arbitrary values verbatim; `createLocalStorageAdapter().put()` and `.putStream()` wrote and renamed object blobs to `dataPath` *before* `writeSidecarMetaAtomic()` called raw `JSON.stringify(meta)`, leaving orphaned data blobs on disk and leaking raw `TypeError`s on circular or `BigInt` metadata.
   - `writeSidecarMetaAtomic()` (also used by `updateMetadata()`), `createArtifactStorageAdapter()`'s `allowedActors` metadata serialization, and `createStorageDisk().createSignedUrl()`'s claims serialization all called raw `JSON.stringify()` instead of `stringifyJsonStrict()`.

## Decision
1. Restore empty operational `NODE_ENV=` and `PORT=` placeholders in `.env.example` (zero third-party API keys or secrets).
2. Import and reuse `stringifyJsonStrict()` from `src/valdevra/runtimeInternals.ts` in `src/valdevra/storage.ts`:
   - Pre-serialize `meta` before committing object blobs in `createLocalStorageAdapter().put()` and `.putStream()`, throwing typed `ValdevraStorageError('VALIDATION_FAILED', ..., 400)` without leaving orphaned files on disk.
   - Accept optional `preSerialized` metadata in `writeSidecarMetaAtomic()` and fall back to `stringifyJsonStrict()` for callers such as `updateMetadata()`.
   - Guard `allowedActors` metadata serialization in `createArtifactStorageAdapter()` and claims serialization in `createStorageDisk().createSignedUrl()` with `ValdevraStorageError('VALIDATION_FAILED', ..., 400)`.
3. Add an `ADR-410` regression test in `packages/server/src/server.test.ts` (`625 -> 626` total workspace tests) and sync analytics snapshot defaults (`ADR-410`, `adrCount: 401`, `workspaceTestsCount: 626`) and `VALDEVRA-IMPLEMENTATION-STATUS.md`.
4. All changes are server-only (`@valdevra/server`) with zero `@valdevra/core` browser ESM gzip impact.

## Verification
- Verified after edits with `npm run test:workspaces`, `npm test`, `npm run typecheck:strict`, `npm run test:compatibility`, `npm run test:production-server`, `npm run pack:check`, `npm run docs:check`, `npm run workflows:check`, `npm run valdevra -- lint`, `npm run valdevra -- audit a11y/seo/security --strict`, `compile_applet`, and `lint_applet`.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed in container, no live Chromium/Firefox/WebKit browser matrix, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.
