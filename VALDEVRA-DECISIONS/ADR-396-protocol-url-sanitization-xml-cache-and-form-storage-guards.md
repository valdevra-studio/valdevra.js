# ADR-396: Protocol URL Error Sanitization, Cached S3 XML Tag Regexes & Form/Storage `toSafeString()` Guards

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `src/valdevra/ai/protocols/security.ts`, `src/valdevra/{cloudArtifacts,form,storage}.ts`, `packages/{core,ai-protocols,server}/src/*.test.ts`, `CHANGELOG.md`, analytics & status records

## Context

A follow-up scan across outbound AI protocol validation, S3 XML response parsing, `FormData` ingestion, and artifact metadata conversion found four targeted improvements:

1. `src/valdevra/ai/protocols/security.ts`: `validateProtocolUrl()` interpolated raw `rawUrl` into thrown `ValdevraAiError('INVALID_CONFIG', ...)` messages even after detecting control characters (`\r\n`, `\x00`) or non-string values, risking log injection or uncaught `TypeError`s for throwing/null-prototype inputs.
2. `src/valdevra/cloudArtifacts.ts`: `extractXmlTags()` compiled a new `RegExp` on every call across S3 `Contents` list items.
3. `src/valdevra/form.ts`: `parseFormData()` used raw `String(rawKey)` and `String(rawValue ?? '')`, allowing arbitrary iterable entries containing null-prototype or throwing-`toString` objects to throw.
4. `src/valdevra/storage.ts`: `toArtifactMeta()` coerced `__vwf_sessionId` via raw `String(v)` instead of the shared `toSafeString(v)` helper.

## Decision

1. In `src/valdevra/ai/protocols/security.ts`, import `toSafeString`, extract `sanitizeProtocolErrorText(value)` (stripping `CONTROL_CHAR_GLOBAL_RE` after `toSafeString()`), and reuse it across `validateProtocolUrl()` and `sanitizeProtocolHeaders()`.
2. In `src/valdevra/cloudArtifacts.ts`, cache compiled escaped XML tag regexes in a module-level `XML_TAG_RE_CACHE` `Map` and reset `lastIndex = 0` before each scan.
3. In `src/valdevra/form.ts`, replace raw `String(rawKey)` and `String(rawValue ?? '')` with `toSafeString(...)` inside `parseFormData()`.
4. In `src/valdevra/storage.ts`, replace `String(v)` with `toSafeString(v)` for `__vwf_sessionId` in `toArtifactMeta()`.
5. Add 3 regression tests across `packages/{core,ai-protocols,server}/src/*.test.ts` (`608 -> 611` workspace tests) and synchronize `CHANGELOG.md`, analytics, and status docs to `ADR-396` (`387` ADRs, `457` verified Markdown docs, `snap-0002-adr-396`).

## Consequences

- Protocol URL validation errors no longer reflect raw control characters or throw unmapped `TypeError`s on unsafe values; S3 XML listing reuses cached regexes; and `parseFormData()` and artifact storage metadata conversion handle unsafe objects cleanly with zero new dependencies.
- External gates (`gitAvailable: false`, `pnpm` / Yarn Modern PnP, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live external provider credentials, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra/valdevra.js` vs `valdevra-studio/valdevra.js` `repository.url` mismatch) remain honestly open.
