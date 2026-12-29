# ADR-392: Rendering Status Row Count Parity (`178/178`)

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `src/valdevra/analytics/registry.ts`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-COMPONENT-STATUS.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `CHANGELOG.md`, analytics & status records

## Context

`docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md` reached `178` verified table rows after `ADR-258` was appended, while four current-state summaries (`src/valdevra/analytics/registry.ts`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-COMPONENT-STATUS.md`, and the footer summary of `VALDEVRA-IMPLEMENTATION-STATUS.md`) still displayed the pre-`ADR-258` count (`177/177`). Historical `ADR-250` records in `CHANGELOG.md` and `VALDEVRA-IMPLEMENTATION-STATUS.md` remain `177/177` because that was accurate at `ADR-250`.

## Decision

1. Update live current-state rendering row references from `177/177` to `178/178` in `src/valdevra/analytics/registry.ts`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-COMPONENT-STATUS.md`, and the footer summary of `VALDEVRA-IMPLEMENTATION-STATUS.md`.
2. Preserve historical `ADR-250` entries (`177/177`) unchanged.
3. Synchronize `CHANGELOG.md`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `docs/CAPABILITY_AUDIT.md`, and `VALDEVRA-*.md` to `ADR-392` (`383` ADRs, `453` Markdown docs, `snap-0002-adr-392`).

## Consequences

- Current-state rendering status counts match the exact `178` `VERIFIED` rows in `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`.
- Zero `@valdevra/core` browser bundle impact (analytics lives strictly outside `@valdevra/core`).
- External gates (`gitAvailable: false`, hosted Ubuntu CI, live npm publish, `pnpm`, Dependabot alert activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests) remain honestly open.
