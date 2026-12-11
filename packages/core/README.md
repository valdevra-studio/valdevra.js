# @valdevra/core

Lightweight, zero-dependency core runtime kernel for **Valdevra Web Framework Pro (VWF)**:
- Application Lifecycle, Plugin Permission/Schema Validation & Module Registry (`createValdevraApp`)
- Ecosystem Adapters (`adaptLogger` for Pino/Winston, `adaptSchema` for Standard Schema v1 / Zod / Valibot, `adaptRedisLikeCache`, `adaptSqlPool`, `authenticateWithProvider`, `createNodeHttpRequestListener`)
- Fine-grained Reactive Signals (`signal`, `computed`, `effect`, `batch`) & Undo/Redo Store (`createStore`)
- Zero-dependency Schema Validator (`v.*`) & Type-safe DI Container (`createContainer`, `createToken`)
- Configuration & Env Loader (`defineConfig`, `defineEnv`, `createLogger`)
- Distributed W3C Tracing, Metrics Histograms & Error Boundary

Contains zero React imports and zero Node.js built-in runtime imports (`node:*`) for full browser, edge, and Node.js portability.
