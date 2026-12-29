# ADR-401: `testHttp` Cookie, Form, Pipeline Status, and Safe Assertion Formatting Boundaries

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During the V8.0 boundary hardening sweep across `@valdevra/server` (zero `@valdevra/core` browser gzip impact, preserving the `7 B` headroom under `153,600 B`), five boundary edge cases were found in `src/valdevra/testHttp.ts`:

1. `request()` accepted empty or whitespace-only keys in `options.cookies` (emitting malformed `=value` cookie headers) and did not explicitly skip `UNSAFE_TEST_HTTP_KEYS` before calling `setSafeTestHttpProp()`, while `setCookie()` only checked `!name` rather than `!name.trim()`.
2. `request()` passed `options.form` directly to `new URLSearchParams(safeOptions.form)`, which invokes raw `String()` on every value (throwing on null-prototype or throwing `toString()` objects), serializes `undefined` as `"undefined"`, and does not filter unsafe keys.
3. `buildFetchFromPipeline()` only checked `typeof rawRes?.status === 'number'`, allowing `NaN` or `Infinity` to reach `new Response()`.
4. `expectJson()` called raw `JSON.stringify()` in failure messages even though `structuralEqual()` explicitly supports circular references, `BigInt`, `Set`, and `Map`, causing uninformative `TypeError` crashes instead of assertion errors.
5. `expectHeader()`, `expectCookie()`, and `expectText()` called raw `String()` on `RegExp` matchers inside failure messages, which can throw if a `RegExp` subclass overrides `toString()`.

## Decision
1. Add a local `safeFormatJson(value)` helper in `src/valdevra/testHttp.ts` that formats via `JSON.stringify()` inside `try/catch` and falls back to `toSafeString(value, '[Unserializable]')`.
2. Enforce `k.trim().length > 0` and `!UNSAFE_TEST_HTTP_KEYS.has(k)` in `options.cookies`, and `!name.trim()` in `setCookie()`.
3. Construct `URLSearchParams` iteratively for `options.form`, skipping unsafe keys and `undefined` entries and coercing values via `toSafeString()`.
4. Guard `buildFetchFromPipeline()` status with `Number.isFinite(rawRes.status)`, falling back to `500`.
5. Replace raw `String()` / `JSON.stringify()` in `expectHeader()`, `expectCookie()`, `expectJson()`, and `expectText()` error formatting with `toSafeString(..., '[RegExp]')` and `safeFormatJson(...)`.

## Verification
- Added 1 regression test in `packages/server/src/server.test.ts` covering all five boundary fixes (`616 -> 617` workspace tests).
- Verified with `build:packages`, `typecheck:strict`, `check:declarations`, root tests, workspace tests, compatibility checks, docs checks (`462` Markdown files), workflow checks, isolated packaging (`npm`, `bun@1.4.5`, `yarn@1.22.22`), production build and smoke server, strict CLI audits (`100/100`), `compile_applet`, and `lint_applet`.
