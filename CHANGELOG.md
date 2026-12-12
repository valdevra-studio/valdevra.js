# Changelog

All notable changes to **Valdevra.js (`@valdevra/*`)** are documented in this file.
Versioning follows [Semantic Versioning](https://semver.org/): `PATCH` (`1.0.x`) for backward-compatible fixes, `MINOR` (`1.x.0`) for backward-compatible features, and `MAJOR` (`x.0.0`) for breaking API changes.

## `1.0.0` — Initial Stable `latest` Release (VWF Phase 1 Foundation)

### Added
- **VWF Core Kernel (`src/valdevra/runtime.ts`)**: `createValdevraApp()`, topological module dependency sorting, cycle & missing dependency detection, plugin `requires` validation, lifecycle hooks, and `diagnose()`.
- **VWF React 19 Engine (`src/valdevra/react.tsx`, `@valdevra/react`)**: `<ValdevraProvider>`, `useValdevraApp()`, `useService()`, `useSignal()`, `useComputed()`, `useStore()`, `<VwfErrorBoundary>`, `<VwfSuspenseBoundary>`, `<ValdevraIsland>`, and `renderReactElementToSsrDocument()`.
- **Typed Repository & Migrations (`src/valdevra/repository.ts`)**: `defineTable()`, `createRepository()`, `compileSqlQuery()`, `compileInsertSql()`, unique constraints, atomic `.transaction()` rollback, and ordered `createMigrationRunner()`.
- **Observability & Error Boundaries (`src/valdevra/telemetry.ts`)**: W3C `traceparent` distributed tracing, bounded p50/p95/p99 latency histograms, `ValdevraHttpError`, `errorBoundary()`, and `tracingMiddleware()`.
- **JWT, API Key & RBAC Engine (`src/valdevra/auth.ts`)**: Web Crypto HS256 JWT, SHA-256 hashed API key store, declarative `definePolicy()`, `authenticateJwtOrApiKey()`, and `requirePermission()`.
- **Streaming SSR & Islands (`src/valdevra/streaming.ts`)**: `ReadableStream<Uint8Array>` chunked SSR, async `<template>` island swaps, and safe RFC 8288 preload hints.
- **CLI Resource Codegen (`src/valdevra/codegen.ts`)**: Schema-driven `generateResourceScaffold()` emitting schema, repository/migrations, endpoints, and `node --test` suite.
- **Monorepo Packages & npm Release Pipeline**: `@valdevra/types`, `@valdevra/core`, `@valdevra/react`, `@valdevra/server`, and `@valdevra/cli` configured for public npm publishing (`dist/` ESM + `.d.ts` + sourcemaps, `publishConfig.access = "public"`, `npm run build:packages`, `npm run pack:check`, `scripts/publish-packages.mjs`), plus GitHub Actions CI (Node 20/22) and OIDC `--provenance` release workflows.
- **Pro SDK v3 & Hardening**: DI `tryResolve`/`validateGraph()`/`dispose()`, topological plugin resolution with `provides[]` enforcement, fail-closed `authRequired` (`401`), `validateQuery()`, configurable `securityHeaders()`, SQL pool `insertOn`/`executeOn`, and `valdevra lint` / `valdevra build`.
- **Studio & Audit Upgrades**: 10 Studio presets, 25-check live Full-Stack Audit (`12` browser + `12` server + `1` WebSocket), live `/api/valdevra/telemetry`, `/api/valdevra/runtime`, and `/api/valdevra/stream-demo` endpoints.
