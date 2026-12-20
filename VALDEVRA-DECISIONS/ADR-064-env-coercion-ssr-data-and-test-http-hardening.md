# ADR-064: Finite Env Coercion, Prototype-Safe JSON/SSR Data & RFC Test Cookie Expiration

## Status
Accepted (`Phase 70`)

## Context
A targeted audit of configuration parsing, portable HTTP test helpers, and client SSR data hydration uncovered three subtle edge cases:
1. **`src/valdevra/env.ts` (`@valdevra/core`)**: `coerceEnvValueForSchema()` and `parseEnvBindingValue()` checked `!Number.isNaN(num)` instead of `Number.isFinite(num)`, allowing `Infinity`/`-Infinity` strings to coerce as valid numeric configuration values; JSON-parsed env arrays/objects did not strip `__proto__`/`constructor`/`prototype`; `interpolateEnv()` and `defineEnv()` used direct property reads/writes rather than own-property checks.
2. **`src/valdevra/testHttp.ts` (`@valdevra/server`)**: `parseSetCookiePair()` only treated literal `max-age=0` as cookie expiration rather than any `Max-Age <= 0` per RFC 6265 §5.2.2 (e.g., `Max-Age=-1`, `Max-Age=00`); query, form, header, and cookie maps lacked prototype-polluting key guards.
3. **`src/valdevra/react.tsx` (`@valdevra/react`)**: `readValdevraSsrData()` returned raw `JSON.parse(el.textContent)` without stripping prototype-polluting keys.

## Decision
Apply compact, targeted fixes across `env.ts`, `testHttp.ts`, and `react.tsx`, preserving `@valdevra/core`'s `460,800 B` browser ESM root minified budget, and add Phase 70 regression tests across `@valdevra/core`, `@valdevra/server`, and `@valdevra/react`.

## Consequences
- `Infinity`/`-Infinity` environment values fail schema validation cleanly instead of propagating as valid numbers.
- JSON env values and `<script id="__VALDEVRA_DATA__">` payloads cannot introduce prototype-polluting own keys.
- `createTestHttpClient()` honors RFC 6265 `Max-Age <= 0` cookie deletion and isolates pipeline query/form/header/cookie objects from unsafe keys.
