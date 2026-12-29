# ADR-397: Safe Testing Matcher/Spy Diagnostics & Hoisted CLI Inspect Regexes

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `src/valdevra/{testing,cli}.ts`, `packages/{core,cli}/src/*.test.ts`, `CHANGELOG.md`, analytics & status records

## Context

Targeted inspection of the built-in test runner diagnostics and the CLI project inspector uncovered two clean hardening and efficiency improvements:

1. `src/valdevra/testing.ts`: `serializeSnapshotValue()` fell back to raw `String(value)`, and multiple `expect()` matchers (`toBeGreaterThan`, `toBeGreaterThanOrEqual`, `toBeLessThan`, `toBeLessThanOrEqual`, `toBeCloseTo`, `toMatch`, `toHaveProperty`, `toThrow`, and async rejected `toThrow`) plus `spyOn()` interpolated raw `String(...)`, allowing null-prototype or throwing-`toString` inputs to crash diagnostic formatting before producing a clean assertion error.
2. `src/valdevra/cli.ts`: `inspectValdevraProject()` constructed `11` identical `RegExp` instances inside the per-file loop (`defineModule`/`registerModule`, `definePlugin`/`registerPlugin`, workflow agent creators, and MCP/A2A/OpenAPI protocol creators).

## Decision

1. In `src/valdevra/testing.ts`, import `toSafeString`, use `toSafeString(value, '[Unserializable]')` in `serializeSnapshotValue()`, use `formatShort()` across numeric/`toMatch`/`toThrow` failure messages (and drop the redundant non-string `String(actual)` conversion in `toMatch()`), and use `toSafeString()` in `toHaveProperty()` and `spyOn()`.
2. In `src/valdevra/cli.ts`, hoist `INSPECT_MODULE_PATTERNS`, `INSPECT_PLUGIN_PATTERNS`, `INSPECT_WORKFLOW_PATTERNS`, and `INSPECT_PROTOCOL_PATTERNS` to module scope so `inspectValdevraProject()` allocates zero `RegExp` objects per scanned file.
3. Add 2 regression tests in `packages/{core,cli}/src/*.test.ts` (`611 -> 613` workspace tests) and synchronize `CHANGELOG.md`, analytics, and status docs to `ADR-397` (`388` ADRs, `458` verified Markdown docs, `snap-0002-adr-397`).

## Consequences

- Test matcher failures and `spyOn()` errors cleanly format null-prototype and throwing-`toString` values instead of throwing uncaught `TypeError`s, and `inspectValdevraProject()` avoids redundant regex allocations across project scans with zero new dependencies.
- External gates (`gitAvailable: false`, `pnpm` / Yarn Modern PnP, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live external provider credentials, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra/valdevra.js` vs `valdevra-studio/valdevra.js` `repository.url` mismatch) remain honestly open.
