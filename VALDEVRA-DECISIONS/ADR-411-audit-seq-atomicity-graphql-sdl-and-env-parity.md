# ADR-411: Audit Sequence Atomicity, GraphQL SDL Default Validation & `.env.example` Parity

- **Status:** Accepted
- **Date:** 2026-12-30
- **Release:** `1.1.2` (prepared source release)

## Context
During a live V8.0 verification pass against the current workspace (`Node.js v22.24.0`, `npm 10.9.9`, `yarn@1.22.22`, `bun@1.4.5`, zero `.git` metadata):

1. **Live workspace test failure (`ADR-221`):** `npm run test:workspaces` exited with code `1` (`594/595` passed; `1` failed) because `.env.example` was missing empty operational `NODE_ENV=` and `PORT=` entries checked by `packages/server/src/server.test.ts` (`ADR-221`).
2. **Audit log sequence corruption in `src/valdevra/governance.ts`:** `createAuditLog().record()` executed `const nextSeq = ++seq;` *before* `sanitizeEventInput(input)` and `computeAuditEventHash(...)` (`JSON.stringify()`). If metadata contained circular references or `BigInt` values, `record()` threw after mutating `seq`, permanently leaving sequence gaps in the audit log (`recordAsync()` already committed `seq` only after hashing succeeded).
3. **Invalid GraphQL SDL emission in `src/valdevra/graphql.ts`:** `defineGraphqlSchema().printSdl()` used raw `JSON.stringify(spec.defaultValue)` inside `formatArgs()`, so function or `Symbol` defaults silently emitted invalid SDL (`arg: String = undefined`) and circular/`BigInt` defaults leaked raw V8 `TypeError`s.
4. **Redundant `String()` wrapper in `src/valdevra/storage.ts`:** `createArtifactStorageAdapter()` called `JSON.parse(String(art.metadata[META_ACTORS_KEY]))` inside a branch already narrowed with `typeof ... === 'string'`.

## Decision
1. Restore empty operational `NODE_ENV=` and `PORT=` entries in `.env.example` (zero secrets or third-party API keys).
2. Update `createAuditLog().record()` in `src/valdevra/governance.ts` to compute `const nextSeq = seq + 1;` and commit `seq = nextSeq;` only after `sanitizeEventInput()` and `computeAuditEventHash()` succeed, matching `recordAsync()`.
3. Reuse `stringifyJsonStrict()` from `src/valdevra/runtimeInternals.ts` in `src/valdevra/graphql.ts` `formatArgs()` so non-JSON, function, `Symbol`, circular, and `BigInt` `defaultValue`s throw descriptive `TypeError`s.
4. Remove the redundant `String()` wrapper in `src/valdevra/storage.ts` after narrowing `rawActors` to `string`.
5. Add focused `ADR-411` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`626 -> 628` workspace tests) and sync analytics snapshot defaults (`ADR-411`, `402` ADRs, `628` workspace tests) and `VALDEVRA-IMPLEMENTATION-STATUS.md`.

## Verification
- Verified with `npm run test:workspaces`, `npm test`, `npm run typecheck:strict`, `npm run test:compatibility`, `npm run test:production-server`, `npm run docs:check`, `npm run workflows:check`, `npm run valdevra -- lint`, `npm run valdevra -- audit a11y/seo/security --strict`, `@valdevra/core` browser ESM gzip check, `compile_applet`, and `lint_applet`.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed in container, no live Chromium/Firefox/WebKit browser matrix, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.
