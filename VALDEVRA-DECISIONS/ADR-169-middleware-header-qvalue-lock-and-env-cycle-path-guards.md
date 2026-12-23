# ADR-169: Middleware Header/Q-Value/Reader-Lock & Env Cycle/Path Normalization Guards

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/middleware.ts`, `src/valdevra/env.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-168`, an audit of the middleware stack (`middleware.ts`) and config/environment engine (`env.ts`) surfaced six concrete edge cases:

1. Standalone invocations of `cors()`, `bearerAuth()`, `requestId()`, and `compress()` read `ctx.req.headers` case-sensitively, missing mixed-case headers (`Origin`, `Authorization`, `X-Request-Id`, `Accept-Encoding`, `Cache-Control`) when run outside `createPipeline()`.
2. `selectPreferredEncoding()` used `Number.parseFloat()`, so malformed quality values like `gzip;q=abc` kept the default `q = 1` and trailing garbage like `deflate;q=1bad` parsed as `1`.
3. `compressBufferWithWebStream()` did not release its `ReadableStreamDefaultReader` lock in a `finally` block if `reader.read()` rejected.
4. `cloneConfigValue()` and `deepFreezeValue()` had no cycle guard, causing `RangeError` stack overflows on cyclic plain objects or arrays.
5. `pickClientEnv()` only checked `isSensitiveEnvKey(remainder)`, so a custom prefix such as `VALDEVRA_PUBLIC_API_` could expose `VALDEVRA_PUBLIC_API_KEY`.
6. `createConfigStore()` stored raw `secretPaths`, `publicPaths`, and `envBindings` keys without collapsing empty dot segments (e.g. `..api..secretKey`), allowing secret-path/provenance mismatch against `setAtPath()`.

## Decision

1. **Middleware (`src/valdevra/middleware.ts`)**
   - Add `readHeader(headers, lowerName)` (own-property check followed by case-insensitive scan) and reuse it in `cors()`, `bearerAuth()`, `requestId()`, and `compress()`.
   - Parse `Accept-Encoding` `q` parameters strictly via `Number(rawQ)` (treating empty/non-finite values as `0`).
   - Wrap the `reader.read()` loop in `compressBufferWithWebStream()` with `try/finally { reader.releaseLock(); }`.

2. **Environment & Config Store (`src/valdevra/env.ts`)**
   - Add `WeakMap`/`WeakSet` cycle guards to `cloneConfigValue()`, `deepFreezeValue()`, and `mergeConfigLayers()`.
   - Check `isSensitiveEnvKey(remainder) || isSensitiveEnvKey(key)` in `pickClientEnv()`.
   - Normalize `secretPaths`, `publicPaths`, and `envBindings` dot paths via `split('.').filter(Boolean).join('.')` in `createConfigStore()`.

## Verification

- Added Phase 162 (`ADR-169`) regression test in `packages/core/src/core.test.ts` and `@valdevra/server ADR-169` regression test in `packages/server/src/server.test.ts`.
- Verified via `core.test.ts`, workspace tests, compatibility bundle budgets, docs check, strict typecheck, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
