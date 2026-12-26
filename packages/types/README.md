# @valdevra/types

Shared strict TypeScript architectural contracts and adapter interfaces for **Valdevra Web Framework Pro (VWF)** with zero runtime dependencies.

## Install

`@valdevra/types` is a private internal workspace bundled inside [`@valdevra/valdevra`](../valdevra/README.md) (`@valdevra/valdevra/types`):

```bash
npm install @valdevra/valdevra
```

## Included Contracts

- **Application Kernel & SDK**: `VwfApplication`, `VwfRuntimeContext`, `VwfPluginContext`, `VwfModuleDefinition`, `VwfPluginDefinition`, `VwfDiagnosticsReport`
- **DI & Validation**: `InjectionToken`, `ServiceScope`, `ServiceGraphNode`, `AnyValidationSchema`
- **Ecosystem Adapters**: `ValdevraLoggerAdapter`, `StandardSchemaV1`, `ValidationAdapter`, `CacheAdapter`, `DatabaseDriverAdapter`, `AuthProviderAdapter`, `HttpServerAdapter`, `TestRunnerAdapter`
- **HTTP, Data & Observability**: `EndpointDefinition`, `PageDefinition`, `SecurityHeadersOptions`, `TableDefinition`, `MigrationDefinition`, `TraceRecord`, `PolicyRule`, `StreamingIslandSlot`

## Usage

```ts
import type { VwfApplication, DatabaseDriverAdapter } from '@valdevra/types';
```

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
