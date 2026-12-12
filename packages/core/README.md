# @valdevra/core

Lightweight, zero-dependency core runtime kernel, reactive signals, Standard Schema v1 validator, DI container, telemetry, and ecosystem adapters for **Valdevra Web Framework Pro (VWF)**.

Contains zero React imports and zero Node.js built-in runtime imports (`node:*`) for full browser, Edge Worker, and Node.js portability.

## Install

```bash
npm install @valdevra/core
```

## Quick Start

```ts
import { createToken, createValdevraApp, definePlugin, v } from '@valdevra/core';

const ConfigToken = createToken<{ region: string }>('Config');

const app = createValdevraApp({
  config: { appName: 'my-pro-service' },
  allowedPluginPermissions: ['telemetry:read'],
});

app.registerModule({
  id: 'config-mod',
  version: '1.0.0',
  provides: [ConfigToken],
  onInit: (ctx) => {
    ctx.container.registerValue(ConfigToken, { region: 'eu-west-2' });
  },
});

app.registerPlugin(
  definePlugin({
    id: 'metrics',
    name: 'Metrics',
    version: '1.0.0',
    sdkVersion: '^1.0.0',
    permissions: ['telemetry:read'],
    setup(ctx) {
      ctx.registerCapability('metrics:prom', { version: '1.0.0', provider: ctx.pluginId });
    },
  })
);

await app.start();
console.log(app.resolve(ConfigToken).region);
await app.stop();
```

## Key Subsystems

- **Kernel & SDK**: `createValdevraApp`, `defineModule`, `definePlugin`, `defineExtensionPoint`, `satisfiesSemver`
- **DI Container**: `createContainer`, `createToken`, `tryResolve`, `validateGraph`, `dispose`
- **Reactivity & Store**: `signal`, `computed`, `effect`, `batch`, `createStore`, `createQueryClient`
- **Validation & Env**: `v.*` (native Standard Schema v1 `~standard`), `defineEnv`, `defineConfig`
- **Observability**: `createTracer`, `createMetricsRegistry`, `errorBoundary`, `ValdevraHttpError`
- **Adapters**: `adaptLogger`, `adaptSchema`, `adaptRedisLikeCache`, `adaptSqlPool`, `authenticateWithProvider`, `createNodeHttpRequestListener`

## License

MIT
