# ADR-390: `ARCHITECTURE.md`, `ROADMAP.md` CLI Syntax & `docs/PUBLISHING.md` Parity

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `ARCHITECTURE.md`, `ROADMAP.md`, `docs/PUBLISHING.md`, `CHANGELOG.md`, analytics & status records

## Context

A final read-through of `ARCHITECTURE.md`, `ROADMAP.md`, and `docs/PUBLISHING.md` against live `src/valdevra/cli.ts` and the `ADR-389` workflow updates caught three concrete CLI syntax inaccuracies and two small publishing-guide sync gaps:

1. `ARCHITECTURE.md:40` documented `audit [all|a11y|seo|security]`, whereas `src/valdevra/cli.ts` rejects `all` and accepts `universal | a11y | seo | security`.
2. `ARCHITECTURE.md:40` omitted `module` from the `generate` list (`17` listed vs `18` live generators) and listed only `inspect [all|routes|ai]` instead of all `9` inspect kinds (`all | routes | modules | plugins | capabilities | ai | config | env | deps`).
3. `ROADMAP.md:32` omitted `universal` from `audit [...]` and listed only a subset of `inspect` kinds.
4. `docs/PUBLISHING.md` Sections `6B` and `6C` did not yet note the `ADR-389` `+build` metadata stripping for `--prerelease` in `release.yml` or the 3-attempt (5s delay) `npm view` CDN propagation retry loop in `publish.yml`.

## Decision

1. Update `ARCHITECTURE.md:40` with the exact live `inspect`, `18`-item `generate` (including `module`), and `audit [universal|a11y|seo|security]` syntax from `src/valdevra/cli.ts`.
2. Update `ROADMAP.md:32` to list all `9` `inspect` kinds and `audit [universal|a11y|seo|security]`.
3. Update `docs/PUBLISHING.md` Sections `6B` and `6C` to reflect `release.yml`'s `+build`-stripped prerelease detection and `publish.yml`'s 3-attempt `npm view` retry loop.
4. Synchronize `CHANGELOG.md`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `docs/CAPABILITY_AUDIT.md`, and `VALDEVRA-*.md` to `ADR-390` (`381` ADRs, `451` Markdown docs, `snap-0002-adr-390`).

## Consequences

- Copy-pasted CLI commands from `ARCHITECTURE.md` and `ROADMAP.md` match live `src/valdevra/cli.ts` behavior (`valdevra audit universal` instead of failing `audit all`, all `18` generators, all `9` inspect kinds).
- `docs/PUBLISHING.md` stays strictly synchronized with `.github/workflows/release.yml` and `.github/workflows/publish.yml`.
- Zero runtime or `@valdevra/core` browser bundle impact.
- External gates (`gitAvailable: false`, hosted Ubuntu CI, live npm publish, `pnpm`, Dependabot alert activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests) remain honestly open.
