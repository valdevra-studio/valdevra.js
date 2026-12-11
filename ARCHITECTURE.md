# Valdevra Web Framework Pro (VWF) Architecture

VWF separates framework responsibilities across four modular layers so Node.js servers, portable Edge Workers (`Request -> Response`), and React 19 UI trees share contracts without coupling server-only internals to client bundles.

## 1. Layer Breakdown

1. **Contract Layer (`@valdevra/types`)**
   - Pure TypeScript interfaces and status contracts (`VwfRuntimeContext`, `TableDefinition`, `TraceRecord`, `PolicyRule`, `StreamingIslandSlot`, `GeneratedScaffoldFile`).
   - Zero runtime footprint.

2. **Core Kernel (`@valdevra/core`)**
   - **Lifecycle & Module Kernel (`runtime.ts`)**: `createValdevraApp()` coordinates `idle -> initializing -> booted -> ready -> shutting_down -> stopped`, resolves module dependency graphs topologically (rejecting cycles and missing dependencies), validates plugin `requires[]`, fires lifecycle hooks (`beforeInit`, `afterInit`, `onReady`, `beforeStop`, `afterStop`, `onError`), and reports `diagnose()`.
   - **Reactivity (`signals.ts`)**: Fine-grained `signal()`, `computed()`, `effect()`, `batch()`, and `untrack()` DAG.
   - **Validation (`validator.ts`)**: Zero-dependency schema builder (`v.*`) with JSON Schema export.
   - **Dependency Injection (`di.ts`)**: Singleton, scoped, and transient service container with circular graph detection.
   - **Telemetry (`telemetry.ts`)**: W3C `traceparent` parser/propagator (`createTracer`), bounded p50/p95/p99 latency histogram registry (`createMetricsRegistry`), `ValdevraHttpError`, and production-safe `errorBoundary`.
   - **Adapters (`adapters.ts`)**: Zero-dependency bridges for Pino/Winston loggers (`adaptLogger`), Standard Schema v1 / Zod / Valibot validators (`adaptSchema`), Redis/memory caches (`adaptRedisLikeCache`), SQL pools (`adaptSqlPool`), external auth providers (`authenticateWithProvider`), and Node HTTP streams (`createNodeHttpRequestListener`).

3. **React Integration Layer (`@valdevra/react`)**
   - Strictly isolated `.tsx` entrypoints (`src/valdevra/react.tsx` and `packages/react/src/index.tsx`) with `react` and `react-dom` declared as `peerDependencies` so Node.js strip-types test runners and `server.ts` execute without JSX loader overhead or duplicate React instances.
   - Provides `<ValdevraProvider>`, `useValdevraApp()`, `useService()`, `useSignal()`, `useComputed()`, `useStore()`, `<VwfErrorBoundary>`, `<VwfSuspenseBoundary>`, `<ValdevraIsland>`, and `renderReactElementToSsrDocument()`.

4. **Server & Edge Layer (`@valdevra/server`)**
   - **Routing & HTTP (`router.ts`, `middleware.ts`, `edgeHttp.ts`, `ssr.ts`)**: Parametric routing with cycle guards, async onion middleware, portable Web Fetch handler, optional Express endpoint mounting, HMAC-SHA256 cookies/sessions, origin CSRF protection, and ETag `304` response cache.
   - **Data & Migrations (`repository.ts`)**: Schema-validated typed repositories, parameterized SQL compilers (`postgres` `$1` / `sqlite` `?`), unique constraints, atomic `.transaction()` rollback, and ordered `createMigrationRunner()`.
   - **Auth & Policy (`auth.ts`)**: Web Crypto HS256 JWT (`createJwtManager`), SHA-256 hashed API keys (`createApiKeyStore`), and declarative RBAC/ABAC `definePolicy()` + `authenticateJwtOrApiKey()` / `requirePermission()`.
   - **Streaming SSR (`streaming.ts`)**: `ReadableStream<Uint8Array>` chunked shell-first HTML streaming with inline async `<template>` island swaps and safe RFC 8288 preload links.
   - **Async & Tooling (`jobs.ts`, `openapi.ts`, `codegen.ts`, `analyzer.ts`)**: Priority job queue with backoff/DLQ, 5-field UTC cron scheduler, typed `EventBus`, OpenAPI 3.1 + TS SDK generator, and 4-file resource scaffolder.
