# ADR-379: Analytics Snapshot Label Drift Fix, Fresh Tarball Pack Verification & Doc Sync

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Valdevra.js Engineering
- **Supersedes:** —
- **Related:** `ADR-368`, `ADR-374`, `ADR-378`

## Context

An audit of `src/valdevra/analytics/`, `src/components/`, and top-level framework documentation after `ADR-378` uncovered three concrete drift defects:

1. `src/valdevra/analytics/snapshots.ts` — `createAnalyticsSnapshotStore()` hardcoded a stale `label: 'Shared toSafeString Hardening (ADR-374)'` on the default `sequence: 2` snapshot even as `repository.latestAdr` and `snapshotId` advanced to `ADR-375`–`ADR-378`.
2. `VALDEVRA-COMPATIBILITY.md` and `VALDEVRA-PACKAGE-MAP.md` remained stamped at `ADR-372`.
3. `npm run pack:check` had not been re-run locally after the `ADR-377`/`ADR-378` hardening rounds (it was run fresh in this audit and passed across all 12 tarballs + isolated `valdevra` install + `valdevra init` scaffold smoke: `valdevra` tarball `2,373,495 B` packed / `11,052,139 B` unpacked / `370` files, `0` external runtime dependencies, `0` `workspace:` leaks).

## Decision

1. Remove the hardcoded `label` override in `createAnalyticsSnapshotStore()` so it always inherits `captureAnalyticsSnapshot()`'s single-source-of-truth default label.
2. Add an invariant assertion in `src/valdevra/analytics/analytics.test.ts` verifying `store.getLatest().label.includes(store.getLatest().repository.latestAdr)`.
3. Sync `VALDEVRA-COMPATIBILITY.md`, `VALDEVRA-PACKAGE-MAP.md`, `VALDEVRA-ANALYTICS.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, and `scripts/test-production-server.mjs` to `ADR-379` (`370` ADRs, `440` Markdown docs, `603` workspace tests, `71` root tests, `snap-0002-adr-379`).

## Consequences

- The default Studio analytics snapshot label can no longer silently drift behind `repository.latestAdr`.
- Documentation metadata and fresh `pack:check` tarball verification are aligned with `ADR-379` with zero `@valdevra/core` browser bundle impact.
