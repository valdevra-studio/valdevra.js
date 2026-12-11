# Changelog

## `2.0.0-pro` + VWF Phase 1 Foundation

### Added
- **VWF Core Kernel (`src/valdevra/runtime.ts`)**: `createValdevraApp()`, topological module dependency sorting, cycle & missing dependency detection, plugin `requires` validation, lifecycle hooks, and `diagnose()`.
- **VWF React 19 Engine (`src/valdevra/react.tsx`, `@valdevra/react`)**: `<ValdevraProvider>`, `useValdevraApp()`, `useService()`, `useSignal()`, `useComputed()`, `useStore()`, `<VwfErrorBoundary>`, `<VwfSuspenseBoundary>`, `<ValdevraIsland>`, and `renderReactElementToSsrDocument()`.
- **Typed Repository & Migrations (`src/valdevra/repository.ts`)**: `defineTable()`, `createRepository()`, `compileSqlQuery()`, `compileInsertSql()`, unique constraints, atomic `.transaction()` rollback, and ordered `createMigrationRunner()`.
- **Observability & Error Boundaries (`src/valdevra/telemetry.ts`)**: W3C `traceparent` distributed tracing, bounded p50/p95/p99 latency histograms, `ValdevraHttpError`, `errorBoundary()`, and `tracingMiddleware()`.
- **JWT, API Key & RBAC Engine (`src/valdevra/auth.ts`)**: Web Crypto HS256 JWT, SHA-256 hashed API key store, declarative `definePolicy()`, `authenticateJwtOrApiKey()`, and `requirePermission()`.
- **Streaming SSR & Islands (`src/valdevra/streaming.ts`)**: `ReadableStream<Uint8Array>` chunked SSR, async `<template>` island swaps, and safe RFC 8288 preload hints.
- **CLI Resource Codegen (`src/valdevra/codegen.ts`)**: Schema-driven `generateResourceScaffold()` emitting schema, repository/migrations, endpoints, and `node --test` suite.
- **Monorepo Packages**: `@valdevra/types`, `@valdevra/core`, `@valdevra/react`, `@valdevra/server` with strict TypeScript configs (`strict: true`, `strictNullChecks: true`, `noImplicitAny: true`).
- **Studio & Audit Upgrades**: 10 Studio presets, 25-check live Full-Stack Audit (`12` browser + `12` server + `1` WebSocket), live `/api/valdevra/telemetry`, `/api/valdevra/runtime`, and `/api/valdevra/stream-demo` endpoints.
