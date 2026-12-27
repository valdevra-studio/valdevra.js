# ADR-311: A2A Part Array Guard Completion, ADR-310 Test Fixes & `@valdevra/core` Gzip Budget Restoration

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

Running the live audit under **Master Engineering Directive V8.0** uncovered three concrete defects following `ADR-310`:

1. **Strict TypeScript & workspace test regressions in `ADR-310` tests:**
   - `packages/server/src/server.test.ts:14754` called optional `redis.mget<string>(keys)` without narrowing (`TS2722` / `TS18048`).
   - `packages/ai-protocols/src/ai-protocols.test.ts:1738` called non-existent `agent.run(...)` on an `AiAgent` (`TS2339` and runtime `TypeError: agent.run is not a function`), failing `npm run test:workspaces` and `npm run typecheck:strict`.
2. **Incomplete malformed `parts` / `artifacts` guards in `src/valdevra/ai/protocols/a2a.ts`:**
   - `a2aMessageToAiMessage()` iterated `msg.parts` without checking `Array.isArray(msg?.parts)`, non-object part entries, `typeof part.text === 'string'`, or non-object `part.file`.
   - Four remaining `.filter(...).map(...).join(...)` chains in `handleA2aStreamFinalStatus()` (`finalMsgText`) and `emitEventsFromTask()` (`errText`, `reason`, `task.artifacts`) were not yet routed through `extractA2aText()` or guarded with `Array.isArray(task.artifacts)`.
3. **`@valdevra/core` browser ESM gzip budget overrun:**
   - `packages/core/src/index.ts` measured `153,667 B` gzip (`+67 B` over the `153,600 B` / `150 KiB` cap).

## Decision

1. Fix both `ADR-310` test regressions:
   - Narrow `redis.mget!<string>(keys)` in `packages/server/src/server.test.ts`.
   - Run the remote A2A agent through `createRunner({ appName: 'adr310-host', agent })` in `packages/ai-protocols/src/ai-protocols.test.ts`.
2. Complete `a2a.ts` defensive part/artifact guards:
   - Guard `a2aMessageToAiMessage()` against non-array `msg?.parts`, null/non-object entries, non-string `part.text`, and non-object `part.file`.
   - Reuse `extractA2aText()` across `handleA2aStreamFinalStatus()` and `emitEventsFromTask()`, and guard `Array.isArray(task.artifacts)`.
3. Restore `@valdevra/core` and `@valdevra/valdevra` browser ESM gzip budgets in `src/valdevra/seoA11y.ts` (zero behavior change):
   - Extract `checkMetaUrl()` in `auditSeoMetadata()` to deduplicate four URL validation checks.
   - Extract `parseScaled(token, max)` in `parseCssColor()` and remove the now-unused `clampByte()` helper.
   - Keep inline template literals in `renderSeoHeadTags()` after verifying closure extraction improved minified size but regressed level-9 gzip compression (`153,565 B` vs `153,606 B`).
   - Result: `@valdevra/core` **`454,205 B` min / `153,565 B` gz9** (`-582 B` min, `-102 B` gz9; `35 B` headroom) and `@valdevra/valdevra` **`454,205 B` min / `153,567 B` gz9** (`33 B` headroom).
4. Add regression test `ADR-311: A2A message conversion and task/stream emitters guard malformed parts and artifacts` in `packages/ai-protocols/src/ai-protocols.test.ts` (bringing `workspaceTestsCount` to `511`, `adrCount` to `302`, and verified Markdown docs to `372`).
5. Synchronize analytics snapshot metadata (`snap-0002-adr-310` -> `snap-0002-adr-311`) and authoritative status/maturity documentation.

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run release:dry-run` covering `build:packages`, `test:workspaces`, `test:compatibility`, `pack:check`, `build`, `test:production-server`, `docs:check`, `workflows:check`, and strict CLI lint/a11y/SEO/security audits, plus `compile_applet` and `lint_applet`).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
