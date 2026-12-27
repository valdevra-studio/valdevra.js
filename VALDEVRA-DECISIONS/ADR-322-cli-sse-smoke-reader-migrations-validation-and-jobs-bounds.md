# ADR-322 — CLI SSE Smoke Reader Hygiene, `migrations.json` Entry Validation & Job Queue `processReady` Bounds

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Core Bundle Impact:** Zero (`0 B` added to `@valdevra/core` browser bundles; all edits are strictly CLI/server modules)

## Context

Following `ADR-321`, a targeted reliability audit across `src/valdevra/cli.ts` and `src/valdevra/jobs.ts` surfaced three concrete runtime robustness gaps:

1. **`src/valdevra/cli.ts` (`valdevra dev --smoke`):** The SSE wait loop invoked `reader.read()` repeatedly inside `Promise.race` without tracking an in-flight read or `done === true`, risking overlapping reads on a single `ReadableStreamDefaultReader`, leaked `80ms` timers, and a 100% CPU busy-spin until `deadline` if the SSE stream ended early. It also lacked a `try/finally` around `abortCtrl.abort()` and `reader.cancel()`.
2. **`src/valdevra/cli.ts` (`getCacheStats`, `db:migrate status`):** Parsing `.valdevra/migrations.json` assumed `JSON.parse()` returned a non-null object and assumed every element in `applied` carried valid `version` and `checksum` fields, throwing `TypeError` on malformed entries like `[null]`.
3. **`src/valdevra/jobs.ts` (`processReady`, retry scheduling):** `processReady()` used an unbounded `while (true)` loop (risking runaway iteration when a large `maxRetries` is combined with a far-future `now`), and retry `job.availableAt` did not apply the ECMAScript max `Date` range clamp (`8_640_000_000_000_000`) already used by `enqueue()`.

## Decision

1. **`src/valdevra/cli.ts` (`dev --smoke`):** Maintain a single `pendingRead` promise, track `streamDone` on EOF/error, clear race timers with `clearTimeout()`, and cancel/abort the stream inside `try/finally`.
2. **`src/valdevra/cli.ts` (`migrations.json` parsing):** Guard `parsed && typeof parsed === 'object' && !Array.isArray(parsed)` and filter `applied` entries to non-null plain objects with non-negative safe-integer `version` and string `checksum`.
3. **`src/valdevra/jobs.ts` (`executeClaimedJob`, `processReady`):** Clamp retry `job.availableAt` to `8_640_000_000_000_000` and cap `processReady()` to `10_000` rounds per invocation.

## Verification

- Added two regression tests (`packages/cli/src/cli.test.ts` and `packages/server/src/server.test.ts`), bringing workspace tests to `535`.
- Updated analytics snapshot metadata and docs to `snap-0002-adr-322` (`313` ADRs, `383` Markdown docs).
- Re-ran package builds, strict typecheck, declaration check, root/workspace/compatibility suites, docs/workflow/pack checks, CLI `doctor`/`lint`/`audit --strict`, production server smoke tests, `compile_applet`, and `lint_applet`.
