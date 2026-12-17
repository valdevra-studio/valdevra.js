# ADR-014: `@valdevra/cli` Decoupling, Distinct CLI Tooling & Full-Subsystem Benchmarks

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-003`, `TDR-013`, `TDR-014`, `packages/cli/package.json`, `scripts/build-packages.mjs`, `scripts/verify-pack.mjs`, `src/valdevra/cli.ts`, `src/valdevra/benchmarks.ts`

## 1. Context

Audit of `@valdevra/cli` and `src/valdevra/benchmarks.ts` surfaced three tooling and measurement gaps:

1. **CLI Duplication & Server Bundling (`LIGHTWEIGHT`, `PROFESSIONAL`)**: `packages/cli/package.json` declared only `@valdevra/core` as a peer dependency, so `scripts/build-packages.mjs` bundled `@valdevra/server` modules (`codegen.ts`, `deployers.ts`, `router.ts`, `middleware.ts`, `staticRender.ts`, `audit.ts`, etc.) separately into **both** `packages/cli/dist/index.js` and `packages/cli/dist/bin.js`, inflating `@valdevra/cli` to `338,089 B` gzipped (`1,519,688 B` unpacked).
2. **Missing First-Class CLI Commands (`PROFESSIONAL`, `SECURE`, `STABILITY`)**: `valdevra lint` merely aliased `valdevra typecheck`, and the CLI lacked dedicated `valdevra preview`, `valdevra cache`, and `valdevra bench` workflows.
3. **Partial Benchmark Coverage (`PERFORMANCE`, `FAST`)**: `runValdevraBenchmarks()` measured only 5 subsystems (`signals-propagation`, `signals-batch`, `router-match`, `schema-parse`, `middleware-pipeline`), omitting native view SSR (`view.ts`), template compilation & incremental compiler cache (`compiler.ts`), tag-indexed LRU cache (`store.ts`), ISR hit resolution (`staticRender.ts`), and memory baselines.

## 2. Decision

1. **Externalize `@valdevra/server` & Enable ESM Chunk Splitting in `@valdevra/cli`**:
   Add `"@valdevra/server": "^1.0.0"` to `packages/cli/package.json` `peerDependencies`. Update `scripts/build-packages.mjs` so `@valdevra/cli` builds `index.ts` and `bin.ts` together with `splitting: true`, externalizing `@valdevra/core`, `@valdevra/server`, and `node:*`, while preserving the `#!/usr/bin/env node` banner only on entry stubs (`dist/bin.js` is `232 B`, `dist/index.js` is `272 B`, sharing `chunks/*`). Rewrite copied `.d.ts` files for `@valdevra/core` and `@valdevra/server` imports (`cli.d.ts`, `audit.d.ts`, `benchmarks.d.ts`).
2. **Implement Dedicated CLI Commands (`lint`, `preview`, `cache`, `bench`)**:
   - `valdevra lint [dir] [--typecheck] [--json]`: Runs compiler diagnostics (`analyzeValdevraSource`), runtime circular relative-import detection (skipping `import type` edges), package boundary enforcement (`packages/core/src/*`, `packages/react/src/index.tsx`), static security scans (`eval`/`new Function`, raw HTML assignment, wildcard CORS, hardcoded secret prefixes), `workspace:*` protocol checks, and `.env` `.gitignore` coverage — separate from `valdevra typecheck`.
   - `valdevra preview [dir] [--port 4173] [--host 127.0.0.1] [--dir <out>] [--dry-run] [--smoke] [--json]`: Serves `.valdevra/dist` / `dist` over `node:http` with `resolveSafePath` traversal checks, MIME detection, weak ETag (`304`), immutable hashed-asset caching, and `x-content-type-options: nosniff`.
   - `valdevra cache <stats|prune|clear> [dir] [--scope cache|dist|all] [--json]`: Measures and cleans `.valdevra/cache` and `.valdevra/dist`.
   - `valdevra bench [--json]`: Runs `captureBenchmarkSnapshot()` and prints ops/s, latency (`us`), and Node.js memory metrics (`rssMb`, `heapUsedMb`).
3. **Expand `src/valdevra/benchmarks.ts` to 10 Browser/Node Portable Suites**:
   Add `view-ssr`, `compiler-transform`, `compiler-cache`, `tag-cache-lru`, and `isr-engine-hit` alongside the original 5 suites, plus `captureBenchmarkSnapshot()`, keeping all 10 suites free of `node:*` imports so both `BenchmarksView` (browser Studio) and `valdevra bench` (CLI) run identical benchmarks.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Shrinks `@valdevra/cli` tarball by **77.1% gzip** (`338,089 B` → `77,297 B`) and **77.0% unpacked** (`1,519,688 B` → `349,239 B`) with zero code duplication between `bin.js` and `index.js`. |
| **Independent** | Keeps `0` external runtime dependencies across all 11 workspace packages and keeps all 10 benchmark suites browser-portable. |
| **Compatible** | Preserves `#!/usr/bin/env node` direct execution for `dist/bin.js` alongside strict `NodeNext` (`skipLibCheck: false`) TypeScript definitions and JSON automation flags (`--json`). |
| **Professional** | Separates `lint` from `typecheck` and adds production-grade `preview`, `cache`, and `bench` commands aligned with modern framework CLIs. |
| **Performance** | Tracks end-to-end throughput across 10 core & server subsystems (`signals`, `router`, `schema`, `middleware`, `view-ssr`, `compiler-transform`, `compiler-cache`, `tag-cache-lru`, `isr-engine-hit`) plus Node RSS/heap baselines. |
| **Secure** | Enforces directive boundaries, static dangerous-sink scanning, and traversal-safe preview asset serving with `nosniff` and `Referrer-Policy` headers. |
| **Fast** | Smaller CLI bundle parses faster on invocation and supports fast `--smoke` HTTP preview verification (`port: 0`). |
| **Stability** | Covered by 12 workspace test suites + `verify-pack.mjs` isolated tarball checks asserting externalized `@valdevra/core` + `@valdevra/server` imports, `bin.js` shebang, and live `lint`/`cache`/`bench` CLI execution. |

## 4. Alternatives Considered

- **Bundle `@valdevra/server` into a separate CLI-private chunk**: Rejected because consumers already installing `@valdevra/server` and `@valdevra/cli` would receive duplicate copies of server, router, compiler-codegen, and audit implementations.
- **Node-only CLI benchmarks**: Rejected because `src/components/BenchmarksView.tsx` invokes `runValdevraBenchmarks()` directly in browser Vite builds.
