# ADR-393: Router `parseSearchParams` `toSafeString()` Guard & Automated Isolated Bun/Yarn Tarball Pack Checks

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `src/valdevra/router.ts`, `packages/core/src/core.test.ts`, `scripts/verify-pack.mjs`, `VALDEVRA-COMPATIBILITY.md`, `CHANGELOG.md`, analytics & status records

## Context

1. In `src/valdevra/router.ts`, `parseSearchParams()` called raw `String(input)` on non-`URLSearchParams` inputs. Passing a null-prototype object (`Object.create(null)`) or an object whose `toString()` throws raised a `TypeError` or uncaught exception instead of failing safely to an empty query map.
2. While `npm run pack:check` (`scripts/verify-pack.mjs`) already exercised isolated `npm` tarball installation and ESM/CJS consumer parity, isolated `bun` and `yarn` (Yarn Classic) consumer checks were only performed manually and were not automatically verified when those package managers are present on `PATH`.

## Decision

1. Replace raw `String(input)` in `parseSearchParams()` (`src/valdevra/router.ts`) with the already-imported `toSafeString(input)` helper, ensuring null-prototype and throwing-`toString` inputs yield `{}` without throwing.
2. Add a regression test in `packages/core/src/core.test.ts` covering `Object.create(null)`, a throwing `toString()` object, and normal query parsing (`603 -> 604` workspace tests).
3. Extend `scripts/verify-pack.mjs` (section `8`) to detect `bun` and `yarn` when installed on `PATH`, install the packed `valdevra` tarball into isolated `os.tmpdir()` consumer directories without optional peer dependencies, verify `dist/cli/bin.js --version`, and verify ESM import parity across `valdevra`, `valdevra/signals` (shared reactive `signal` identity), `valdevra/server`, and `valdevra/cli`.
4. Synchronize `CHANGELOG.md`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `docs/CAPABILITY_AUDIT.md`, and `VALDEVRA-*.md` to `ADR-393` (`384` ADRs, `454` verified Markdown docs, `snap-0002-adr-393`, `604` workspace tests).

## Consequences

- `parseSearchParams()` handles adversarial non-string inputs safely with zero extra runtime dependencies and negligible bundle impact.
- `npm run pack:check` automatically guards isolated `npm`, `bun`, and `yarn` Classic consumer installs wherever those tools are installed on `PATH` (Deno remains excluded).
- External gates (`gitAvailable: false`, `pnpm` / Yarn Modern PnP, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live external provider credentials, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra/valdevra.js` vs `valdevra-studio/valdevra.js` `repository.url` mismatch) remain honestly open.
