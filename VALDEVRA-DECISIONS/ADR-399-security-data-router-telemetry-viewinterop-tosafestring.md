# ADR-399: Security, Data, Router, Telemetry & ViewInterop `toSafeString()` Hardening and CSRF Error Hygiene

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0
- **Workspace Version:** `1.1.2` (`valdevra` public unified package + `11` private internal `@valdevra/*` workspaces, `0` external runtime dependencies)

## Context

Continuing boundary hardening across `@valdevra/core` (zero external runtime dependencies, staying inside the `153,600 B` browser ESM gzip budget):

1. `src/valdevra/security.ts`:
   - `validateOutboundUrl()`, `sanitizeFilename()`, `sanitizeUrl()`, `sanitizeHtmlSubset()`, and `safeJsonParse()` used raw `String(x ?? '')`, allowing null-prototype objects (`Object.create(null)`) or objects with throwing `toString()` / `[Symbol.toPrimitive]` to throw uncaught `TypeError`s or arbitrary exceptions instead of returning their safe fail-closed result (`INVALID_URL`, `'upload.bin'`, fallback URL, `''`, or `JSON_PARSE_ERROR`).
   - `createCsrfTokenManager()` used raw `String(sameSite)` and interpolated untrusted `cookieName`, `rawPath`, and `sameSite` values directly into `COOKIE_INJECTION` error messages without stripping ASCII control characters (`CR`/`LF`), and did not guard `options.cookieName` / `opts.path` against non-string throwing values.
2. `src/valdevra/data.ts`:
   - `createDataClient().hydrate()` coerced `rec.loaderId` and `rec.tags` with raw `String(...)` / `.map(String)`.
3. `src/valdevra/router.ts`:
   - `flattenSearchParams()` coerced array tail values with raw `String(...)` and passed non-array values through uncoerced.
4. `src/valdevra/telemetry.ts`:
   - `normalizeLabels()` used raw `String(labels[key])` despite `toOtlpAttributes()` in the same file already reusing `toSafeString(val, '[Unserializable]')`.
5. `src/valdevra/viewInterop.ts`:
   - `isFocusableElement()` and `auditRenderTreeA11y()` coerced unvalidated `type` and `role` props via raw `String(...)`.

## Decision

1. **Security (`src/valdevra/security.ts`)**: Import `stripControlChars()` and `toSafeString()`; replace raw `String()` calls across `validateOutboundUrl()`, `sanitizeFilename()`, `sanitizeUrl()`, `sanitizeHtmlSubset()`, `safeJsonParse()`, and `createCsrfTokenManager()`; strip ASCII control characters from `COOKIE_INJECTION` error messages via a shared local `failCookie()` helper (`cookieName`, `rawPath`, `sameSite`); and alias `sanitizeFiniteInt` / `sanitizeFiniteNumber` directly to eliminate redundant `clampInt` / `clampFinite` wrappers.
2. **Shared Helpers (`src/valdevra/runtimeInternals.ts`, `seoA11y.ts`, `styles.ts`)**: Exported `stripControlChars(value: unknown)` (reused across `security.ts`, `seoA11y.ts` `generateRobotsTxt()`, and `styles.ts` `escapeCssStringLiteral()` / `stripCssDescriptorDelimiters()`) and added optional `max = Infinity` to `sanitizeFiniteNumber()`, keeping `@valdevra/core` browser ESM gzip comfortably inside its `153,600 B` cap.
3. **Data (`src/valdevra/data.ts`)**: Replace raw `String()` / `.map(String)` in `hydrate()` with `toSafeString()` (preserving `'hydrated'` fallback for nullish `loaderId`).
4. **Router (`src/valdevra/router.ts`)**: Use `toSafeString()` for both array-tail and scalar entries in `flattenSearchParams()`.
5. **Telemetry (`src/valdevra/telemetry.ts`)**: Use `toSafeString(labels[key], '[Unserializable]')` in `normalizeLabels()` to match `toOtlpAttributes()`.
6. **ViewInterop (`src/valdevra/viewInterop.ts`)**: Import `toSafeString()` and normalize `type` and `role` props safely inside `isFocusableElement()` and `auditRenderTreeA11y()`.
7. **Tests & Sync**: Added 1 regression test in `packages/core/src/core.test.ts` (`614 -> 615` workspace tests) and synchronized `snapshots.ts`, `analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-*.md`, `docs/CAPABILITY_AUDIT.md`, `CHANGELOG.md`, and `VALDEVRA-IMPLEMENTATION-STATUS.md` to `ADR-399` / `snap-0002-adr-399` (`390` ADRs, `460` verified Markdown docs).

## Honest Release & External Gate Status

- Local verification scope only (`gitAvailable: false`, no `.git` metadata).
- `pnpm` is not installed in this container; Deno remains explicitly excluded.
- Hosted Ubuntu CI matrix, npm publish of `1.1.2`, Dependabot activation, live external provider credentials, manual assistive-technology/cross-browser sweeps, external soak tests, and reconciliation of `valdevra/valdevra.js` vs Directive V8.0 `valdevra-studio/valdevra.js` repository URLs remain open.
