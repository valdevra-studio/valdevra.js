# Valdevra.js Pro Compatibility Matrix

Every environment, package boundary, and adapter contract listed below records only what is implemented and verified in this repository. Untested third-party versions are explicitly marked as adapter contracts rather than guaranteed runtime certifications.

## 1. Runtime & Toolchain Matrix

| Target | Status | Tested Version / Evidence |
| --- | --- | --- |
| **Node.js (Native ESM + Strip Types)** | `TESTED` | `Node v22.23.5` (`node --test src/valdevra/valdevra.test.ts` with zero build step) |
| **CommonJS Interoperability (CJS -> ESM)** | `TESTED` | `Node v22.23.5` (`require('./packages/core/src/index.ts')` & dynamic `import()` verified) |
| **TypeScript (Strict Mode & `.d.ts` Emit)** | `TESTED` | `TypeScript 7.0.2` (`strict: true`, `strictNullChecks: true`, `noImplicitAny: true`, `npm run check:declarations`) |
| **Browser Bundle Isolation (Vite / esbuild)** | `TESTED` | `Vite 8.3.0` & `esbuild 0.25.0 --platform=browser` (`@valdevra/core` ~52.3 KB minified, 0 Node built-ins) |
| **Edge Web Fetch Standard** | `TESTED` | `Request -> Response` Web Standard API (`createFetchHandler` audited across Node & Browser) |
| **Node.js 20 LTS (`>=20.11.0`)** | `TARGETED` | Declared in `engines.node`; requires `tsx` or compiled JS (native strip-types requires Node `22.6+`) |
| **pnpm / npm / Yarn Workspaces** | `SUPPORTED` | `package.json` `"workspaces": ["packages/*"]`, `pnpm-workspace.yaml`, universal semver peer ranges (`^1.0.0`, no `workspace:*`) |

## 2. Package Boundary Guarantees

| Package | Runtime Dependencies | Peer Dependencies | Boundary Rule |
| --- | --- | --- | --- |
| `@valdevra/types` | None (`0`) | None (`0`) | Pure TypeScript declarations only |
| `@valdevra/core` | None (`0`) | `@valdevra/types` (optional) | Verified zero `react`, `react-dom`, and `node:*` runtime imports |
| `@valdevra/react` | None (`0`) | `@valdevra/core`, `react` (`^18 \|\| ^19`), `react-dom` (`^18 \|\| ^19`) | Root `.` is browser-safe (`react` only); `react-dom/server` isolated in `@valdevra/react/server` |
| `@valdevra/server` | None (`0`) | `@valdevra/core`, `express` (optional), `ws` (optional) | HTTP, SQL, auth, jobs, streaming SSR, OpenAPI, and codegen |
| `@valdevra/cli` | None (`0`) | `@valdevra/core` | Zero-dependency Node CLI (`create`, `generate resource`, `generate plugin`, `test`, `typecheck`, `lint`, `build`, `doctor`, `audit`, `info`) |

## 3. Ecosystem Adapter Contracts (`src/valdevra/adapters.ts`)

| Adapter | Contract Interface | Integrated Ecosystem Targets | Verification Status |
| --- | --- | --- | --- |
| **Logging** | `ValdevraLoggerAdapter` | Built-in `createLogger`, Pino (`pino`), Winston (`winston`), `console` | `TESTED` (structural Pino & Winston mocks + `createValdevraApp({ logger })`) |
| **Validation** | `ValidationAdapter<T>` | Built-in `v.*` (also implements native `~standard` v1), Standard Schema v1 (`~standard.validate`: Zod 3.24+/4, Valibot 1+, ArkType), Zod `.safeParse()` | `TESTED` (bi-directional Standard Schema v1 & Zod-shaped assertions) |
| **Cache** | `CacheAdapter` | Built-in TTL memory cache (`createMemoryCacheAdapter`), Redis (`ioredis`, `node-redis` via `adaptRedisLikeCache`) | `TESTED` (TTL expiry + `node-redis` / `ioredis` contract bridge) |
| **Database** | `DatabaseDriverAdapter` | Built-in `createRepository` (`insertOn`/`executeOn`) + `adaptSqlPool` for parameterized `pg` / `sqlite` / Drizzle / Prisma raw pools | `TESTED` (`BEGIN`/`COMMIT`/`ROLLBACK` & `$1`/`?` query assertions) |
| **Authentication** | `AuthProviderAdapter` | Built-in HS256 JWT + API keys, or external OIDC/OAuth/session verifiers via `authenticateWithProvider` | `TESTED` (401/403/200 pipeline verification) |
| **HTTP Server** | `HttpServerAdapter` | Portable `Request -> Response` (`createFetchHandler`), `createNodeHttpRequestListener`, optional Express `mountEndpoints` | `TESTED` (Live Express + `createNodeHttpRequestListener` test) |
| **Testing** | `TestRunnerAdapter` | Built-in `createTestSuite`, `node:test`; Vitest/Jest adapter contract | `TESTED` (`node:test` execution; Vitest/Jest contract defined) |

## 4. Automated Verification Commands

- `npm run typecheck:strict` — Strict TypeScript check (`strict`, `strictNullChecks`, `noImplicitAny`) across core, adapters, React, server, CLI, and workspace packages.
- `npm run check:declarations` — Emits `.d.ts` declaration files across all workspace modules.
- `npm run test:workspaces` — Executes independent tests for `@valdevra/types`, `@valdevra/core`, `@valdevra/server`, `@valdevra/cli`, and `@valdevra/react`.
- `npm run test:compatibility` — Runs strict typecheck, `.d.ts` declaration emit, browser bundle isolation checks (`esbuild --platform=browser`), and the full 23-suite Node test suite (`src/valdevra/valdevra.test.ts`).
- `npm run valdevra -- doctor` — Runs Node.js runtime compatibility and 12-check Universal Pro Audit via `@valdevra/cli`.


