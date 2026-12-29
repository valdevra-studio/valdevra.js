# Valdevra.js Core SDK Specification (`@valdevra/core` v1.1.2)

`@valdevra/core` is the zero-dependency kernel of Valdevra Web Framework Pro (VWF). It defines lifecycle, DI, reactivity, schema validation, runtime abstraction, configuration, telemetry, and ecosystem adapter contracts without importing React, Node-only built-ins, or database drivers.

For an installable first endpoint, start with the [Getting Started guide](./GETTING_STARTED.md). External consumers install the single public package **`valdevra`** and import from `valdevra` or `valdevra/core` (and modular subpaths such as `valdevra/signals` or `valdevra/validator`); `@valdevra/core` is the private internal workspace bundled inside `valdevra`. Package installation and npm publication status are separate from the source version recorded here.

## 1. Application Kernel & Lifecycle

- **Factory**: `createValdevraApp(options?)` returns a `VwfApplication` orchestrating lifecycle phases:
  `idle -> initializing -> booted -> ready -> shutting_down -> stopped` (or `error` with atomic rollback).
- **Failure handling**: Startup rollback and shutdown attempt all cleanup actions and surface failures as `AggregateError`; request/operation failures remain included when cleanup also fails. `stop()` also disposes app/request resources registered before startup without invoking lifecycle teardown hooks. New request scopes are rejected during shutdown or after stop, and resources cannot be attached to disposed owners.
- **Concurrency Safety**: Concurrent `start()` or `stop()` calls coalesce around in-flight promises; `start()` rejects during `shutting_down`.
- **Hooks**: `onHook('beforeInit' | 'afterInit' | 'onReady' | 'beforeStop' | 'afterStop' | 'onError', listener)` returns an unsubscribe callback.
- **Diagnostics & Health**: `app.diagnose()` returns module/plugin/extension/service state (`VwfDiagnosticsReport`); `registerHealthCheck`, `unregisterHealthCheck`, and `checkHealth()` report critical vs non-critical readiness (`healthy`, `degraded`, `unhealthy`).

## 2. Module, Plugin & Extension Contracts

- **Modules (`defineModule`)**: Declare `id`, `version`, optional `sdkVersion` SemVer constraint (`satisfiesSemver`), `dependencies[]`, `provides[]` DI tokens, `onInit`, `onReady`, and `onDestroy`. Boot order is resolved topologically with cycle and missing-dependency detection. Startup rollback calls `onDestroy` for every module whose initialization was attempted, including a module whose `onInit` rejected; make teardown safe for partially initialized state.
- **Plugins (`definePlugin`)**: Declare `requires[]`, `permissions[]` (enforced via `allowedPluginPermissions` and `ctx.assertPermission`), `optionsSchema`, and `setup` / `teardown`. Startup rollback invokes `teardown` for every plugin whose setup was attempted, including a plugin whose `setup` rejected; make teardown safe for partially initialized state.
- **Extension Points (`defineExtensionPoint`)**: Typed plugin contribution slots (`ctx.contribute(point, item)`, `app.getExtensions(point)`).
- **Capabilities**: Feature discovery via `registerCapability`, `hasCapability`, and `getCapabilities`.

## 3. Dependency Injection & Typed Context Management

- **DI Container (`createContainer`, `createToken`)**:
  - Lifetimes: `singleton`, `scoped`, `transient`.
  - Unique `symbol`-backed `InjectionToken<T>` resolution (`resolve`, `tryResolve`, `unregister`, `validateGraph`, `inspectGraph`).
  - `createScope()` supports deterministic LIFO disposal of `.dispose()`, `[Symbol.asyncDispose]`, and `[Symbol.dispose]` instances via `scope.dispose()`.
- **Request Scopes (`createRequestScope`, `runInRequestScope`)**:
  - Isolates per-request DI container scope, child logger, disposable LIFO resources (`registerResource`), and strongly typed context keys (`createContextKey<T>`, `scope.set(key, val)`, `scope.get(key)`). New scopes are rejected during shutdown and after the application stops; resources cannot be registered after the owning scope is disposed.

## 4. Runtime Abstraction, Config & Env

- **Runtime Detection**: `detectRuntimeEnvironment()` detects `'node' | 'deno' | 'bun' | 'edge-worker' | 'browser'` without importing platform globals.
- **Config & Env**: `defineConfig()` normalizes defaults; `defineEnv()` parses environment variables with typed coercion and explicit `ValdevraEnvError` diagnostics.

## 5. Reactivity, State, Validation, Telemetry & Bounded Caching

- **Signals & Proxy Reactivity (`signals.ts`)**: `signal()`, `computed()`, `effect()`, `batch()`, `untrack()`, `reactive()`, `watch()`, `nextTick()`, `createAsyncResource()`, and `onReactiveTrace()`.
- **Store, SWR & Multi-Layer Caching (`store.ts`, `adapters.ts`)**: Action stores with undo/redo time-travel, stale-while-revalidate query caching, deterministic `buildCacheKey()`, fixed/sliding byte-bounded LRU `createTagCache()` (`getOrSet()`, `pruneExpired()`, `inspect()`), O(1)-tag `createDistributedCache()`, L1+L2 `createTieredCache()`, per-request `createRequestCache()`, `createCacheRegistry()`, `checkCacheHealth()`, `createMemoryCacheAdapter()`, and paginated `SCAN` `adaptRedisLikeCache()`.
- **Validator (`validator.ts`)**: Fluent schemas (`v.string`, `v.number`, `v.boolean`, `v.date`, `v.enum`, `v.array`, `v.object` with `.pick`/`.omit`/`.extend`/`.refine`, and `v.coerce.*`), JSON Schema emission, and native `~standard` v1 compliance.
- **Telemetry (`telemetry.ts`)**: W3C `traceparent` parser (`createTracer`), bounded latency histograms + Prometheus export (`createMetricsRegistry`), `ValdevraHttpError`, and `errorBoundary`.

## 6. Modular Subpaths (`@valdevra/core/*` — 21 Subpaths)

All subpaths build with shared ESM chunks (`splitting: true`) so multiple subpath imports share one reactive graph and DI runtime without duplication:
Root entrypoint: `.`. Subpaths: `./adapters`, `./signals`, `./validator`, `./di`, `./runtime`, `./store`, `./telemetry`, `./governance`, `./view`, `./ui`, `./form`, `./compiler`, `./styles`, `./i18n`, `./seo`, `./security`, `./testing`, `./config`, `./router`, `./data`, `./integrations`.
