# ADR-211: Resource Hint Credential Guards, Adapter Isolation, Recursive Critical CSS & Hoist Prologue Safety

- **Status**: Accepted
- **Date**: 2026-12-24
- **Modules**: `src/valdevra/viewInterop.ts`, `src/valdevra/adapters.ts`, `src/valdevra/styles.ts`, `src/valdevra/compiler.ts`

## Context

Targeted auditing of rendering interoperability, runtime adapters, CSS/asset compilation, and the source compiler surfaced four concrete correctness and security gaps:

1. **Resource hint credential & nonce validation (`viewInterop.ts`)**: `isSafeHintHref()` permitted embedded `http(s)://user:pass@` userinfo credentials in `<link>` hints (inconsistent with `buildPreloadLinks` and `createIsrEngine`), and `renderResourceHintTags()` trimmed `nonce` before validating control characters rather than rejecting tainted values outright.
2. **Adapter boundary hardening (`adapters.ts`)**:
   - `createConsoleLoggerAdapter()` silently suppressed all logs when passed an unrecognized `minLevel`.
   - `adaptRedisLikeCache().delByPrefix()` interpolated raw glob metacharacters (`*`, `?`, `[`, `]`, `\`) into `SCAN MATCH`, allowing wildcard deletion of unrelated keys.
   - `adaptSqlPool().transaction()` allowed a `client.release()` failure inside `finally` to mask an in-flight transaction error.
   - `authenticateWithProvider()` accepted unsafe `stateKey` values (`__proto__`, `constructor`, `prototype`).
   - `createNodeHttpRequestListener()` only checked `[\r\n\0]` instead of all ASCII control characters, allowed `@` userinfo in `Host` and protocol-relative/backslash request targets, and wrote an empty chunk on `HEAD`/`204`/`205`/`304` responses.
3. **CSS & asset edge cases (`styles.ts`)**:
   - `inferAssetMimeType()` failed on query/hash suffixes (`styles.css?v=2`) and dotted directory names.
   - `sanitizeCssDeclValue()`, `escapeCssStringLiteral()`, and `stripCssDescriptorDelimiters()` only stripped/rejected `\r\n` rather than the full ASCII control-character range.
   - `isSafeAssetScheme()` permitted embedded userinfo credentials on `http(s)://` URLs.
   - `extractCriticalCss()` only traversed one level of at-rule nesting, dropping rules inside nested `@supports`/`@layer`/`@media` blocks.
   - `rewriteModuleClassSelector()` carried an unused `inGlobalDepth` variable.
4. **Compiler static-hoist prologue preservation (`compiler.ts`)**: `hoistStaticCalls()` matched `'use client'`/`'use server'` directives against `outMasked` (where string interiors are blanked to spaces) and searched the entire module for `import ...` statements, which could insert hoisted `const _vwf_hoist_0` declarations *before* a directive prologue or inside a function body after a dynamic `import ('./chunk')`.

## Decision

Fix every issue directly with minimal footprint inside the zero-dependency workspace architecture:

- Reject credentialed `http(s)://` URLs in `isSafeHintHref()` and `isSafeAssetScheme()`; validate raw `nonce` values before rendering `<link nonce="...">`.
- Fallback `minRank` to `rank.info` in `createConsoleLoggerAdapter()`, escape Redis glob metacharacters and filter exact prefix matches in `delByPrefix()`, preserve transaction errors when `client.release()` throws in `adaptSqlPool()`, reject unsafe `stateKey` values in `authenticateWithProvider()`, and harden target/Host/null-body handling in `createNodeHttpRequestListener()`.
- Make `extractCriticalCss()` recurse cleanly across nested at-rules, strip `[?#].*` and enforce `dotIdx > slashIdx` in `inferAssetMimeType()`, enforce full ASCII control-character guards in CSS value/string/descriptor helpers, and remove dead `inGlobalDepth`.
- Advance `hoistStaticCalls()` `insertAt` only through leading unmasked directive prologues and contiguous top-level static `import` statements.

## Verification

- Added Phase 193 (`ADR-211`) regression test in `packages/server/src/server.test.ts`.
- Verified via workspace build, strict typecheck, lint, declarations, root/workspace/compatibility tests (including browser bundle budgets), `pack:check`, production server smoke checks, docs/workflows checks, strict audits, and doctor diagnostics.
