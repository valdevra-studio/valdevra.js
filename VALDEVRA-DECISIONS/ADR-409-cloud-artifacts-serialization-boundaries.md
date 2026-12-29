# ADR-409: Cloud Artifacts Serialization Boundaries & `.env.example` Parity

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During a V8.0 verification pass against the imported repository workspace (`Node.js v22.24.0`, `npm 10.9.9`, `yarn@1.22.22`, `bun@1.4.5`, zero `.git` metadata):

1. **Live workspace test failure (`ADR-221`):** `npm run test:workspaces` returned exit code `1` (`592/593` passed) because `.env.example` was missing the empty operational placeholders `NODE_ENV=` and `PORT=` (required by `server.ts` `defineEnv` and `ADR-221`).
2. **Remaining unguarded `JSON.stringify()` boundaries in `src/valdevra/cloudArtifacts.ts`:**
   - `readBoundedText()` fell back to raw `JSON.stringify(await res.json())` when a `Response` lacked `.text()` and `.body`, leaking raw `TypeError`s or passing `undefined` into `utf8.encode()` on circular, `BigInt`, or `undefined` payloads (matching the bug fixed for OAuth in `ADR-408`).
   - `createS3ArtifactBackend().put()` called raw `JSON.stringify(metaOnly)` inline inside the `PUT` header object, throwing raw `TypeError` instead of typed `ValdevraArtifactError('INVALID_METADATA', ...)`.
   - `createGcsArtifactBackend().put()` issued the outbound media upload `POST` *before* calling raw `JSON.stringify(metaOnly)` for the subsequent metadata `PATCH`, risking orphaned cloud objects on unserializable metadata.

## Decision
1. Restore empty operational `NODE_ENV=` and `PORT=` entries in `.env.example` (zero third-party API keys or secrets).
2. Import and reuse `stringifyJsonStrict()` from `src/valdevra/runtimeInternals.ts` in `src/valdevra/cloudArtifacts.ts`:
   - Guard `readBoundedText()`'s `res.json()` fallback, throwing `ValdevraArtifactError(errorCode, ...)`.
   - Pre-serialize `metaOnly` before outbound S3 `PUT`, throwing `ValdevraArtifactError('INVALID_METADATA', ...)`.
   - Pre-serialize both `metaOnly` and the metadata `PATCH` body before outbound GCS media upload `POST`, preventing orphaned objects on serialization failure.
3. Add an `ADR-409` regression test in `packages/server/src/server.test.ts` (`624 -> 625` workspace tests) and sync analytics snapshot defaults (`ADR-409`, `adrCount: 400`, `workspaceTestsCount: 625`) in `src/valdevra/analytics/snapshots.ts` and `src/valdevra/analytics/analytics.test.ts`.
4. All changes are server/cloud-only with zero `@valdevra/core` browser ESM gzip impact.

## Verification
- Verified with `npm run test:workspaces` (`625` total across the 3 workspace batches, exit `0`), `npm test` (`71/71`), `npm run test:compatibility` (`53/53`), `npm run test:production-server`, `npm run pack:check` (`npm`, `bun@1.4.5`, `yarn@1.22.22`), `npm run docs:check` (`8/8` docs tests), `npm run workflows:check` (`13/13`), `npm run valdevra -- lint` (`100/100`), `npm run valdevra -- audit a11y/seo/security --strict` (`100/100`), `compile_applet`, and `lint_applet`.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed in container, no live Chromium/Firefox/WebKit browser matrix, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.
