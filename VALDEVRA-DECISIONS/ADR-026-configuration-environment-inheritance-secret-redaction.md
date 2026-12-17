# ADR-026: Typed Schema Configuration, Multi-Environment Inheritance, `.env` Interpolation & Secret Redaction

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-028`, `src/valdevra/env.ts`, `src/valdevra/config.ts`, `packages/core/src/config.ts`, `packages/types/src/index.ts`, `src/valdevra/cli.ts`, `src/valdevra/sandbox.ts`

## 1. Context

Category 25 (Configuration and Environment Management) of the Valdevra.js Master Project Prompt specifies schema-validated configuration, defaults, inheritance, environment-specific layering (`development`, `test`, `staging`, `production`), `.env` variable parsing & interpolation, runtime vs build-time vs public client boundaries, overrides, diagnostics, and secret redaction. Previously:
- `src/valdevra/config.ts` coupled `defineConfig()` with ~26 KB of CLI project scaffolding templates (`buildLocalCoreBundleSource()`), lacking schema extensibility, multi-environment overrides, inheritance, secret redaction, or provenance diagnostics.
- `src/valdevra/env.ts` only offered basic flat `defineEnv()` coercion and `createLogger()`, without `.env` parsing, `${VAR}` interpolation/cycle guards, `.env.<mode>.local` hierarchy precedence, `pickClientEnv()` leak barriers, or array/JSON schema coercion.

## 2. Decision

1. **Lightweight Portable Config & Env Engine (`src/valdevra/env.ts`, exported via `@valdevra/core/config`)**:
   - Relocate `defineConfig()` and base configuration interfaces to `src/valdevra/env.ts` and re-export them from `src/valdevra/config.ts` for 100% backward compatibility while isolating `@valdevra/core/config` (`16,131 B` minified browser ESM) from CLI scaffold templates (`0 node:*` imports).
   - Implement `parseDotEnv()` / `parseDotEnvDetailed()` (comments, `export`, single/double/backtick quotes, multiline, escape unescaping, `__proto__` protection), `interpolateEnv()` (`${VAR}`, `:-`, `-`, `:?`, `?`, `\$`, single-quote literal exemption, circular cycle detection), `resolveEnvFilesForMode()` (`.env.local` omitted in `test` mode), `loadEnvHierarchy()`, `redactEnvValues()`, `pickClientEnv()` (fail-closed sensitive key rejection), `auditEnvParity()`, and enhanced `defineEnv()` coercion (`number`/`integer`/`boolean`/`array` CSV+JSON/`object` JSON).
   - Implement `defineConfigSchema()`, `createConfigStore()`, `mergeConfigLayers()`, and `diffConfig()` supporting Valdevra `Schema<T>` and synchronous `StandardSchemaV1<unknown, T>`, layered inheritance (`defaults` -> `extends` -> `base` -> `build` -> `environments[mode]` -> `envBindings` -> `overrides`), explicit `getPublicConfig()` (failing closed on secret overlap), `getBuildConfig()`, `getRuntimeConfig()`, atomic rollback on invalid `setOverride()`/`reload()`, `freeze()`, reactive `subscribe()`, `toSafeJson()`, `explain(path)`, and `diagnose()`.
2. **CLI & Studio Sandbox Integration**:
   - Extend `inspectValdevraProject()` and `valdevra inspect env|config|all` (`cli.ts`) to resolve `.env*` hierarchies, check `.env.example` parity, and report only redacted variables (`[REDACTED]`).
   - Expose `parseDotEnv`, `loadEnvHierarchy`, `pickClientEnv`, `defineConfigSchema`, and `createConfigStore` in `src/valdevra/sandbox.ts`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies (`dotenv`/`convict`/`envalid` not required); `@valdevra/core/config` is `16.13 KB` minified browser ESM without scaffold bundle bloat. |
| **Independent** | Native configuration & `.env` engine controlled by `@valdevra/core`, supporting both native `v.*` and `StandardSchemaV1` schemas. |
| **Compatible** | Preserves all `defineConfig`/`defineEnv`/`createLogger` signatures while adding 18th granular ESM subpath `@valdevra/core/config` and full `@valdevra/types` `NodeNext` `.d.ts` parity. |
| **Professional** | Complete provenance (`explain(path)`), config diffing (`diffConfig()`), structured `ConfigDiagnosticReport`, and `.env.example` parity auditing. |
| **Performance** | Deep-frozen validated configuration snapshots and O(1) dot-path reads with zero runtime FS I/O in `@valdevra/core`. |
| **Secure** | Fail-closed `pickClientEnv()` and `getPublicConfig()` secret-leak barriers, prototype-key sanitization (`__proto__`/`constructor`/`prototype`), automatic `[REDACTED]` masking, and `freeze()` boot immutability. |
| **Fast** | Single-pass `.env` parser and synchronous config resolution/revalidation complete in sub-millisecond time. |
| **Stability** | Atomic override/reload validation preserves prior valid state on error and omits `.env.local` in `test` mode for deterministic CI runs. |
