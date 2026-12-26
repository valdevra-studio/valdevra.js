# @valdevra/server

Full-stack Server & Edge Engine for **Valdevra Web Framework Pro (VWF)** with zero mandatory external dependencies (`express` and `ws` are optional peer integrations).

## Install

`@valdevra/server` is a private internal workspace distributed via `@valdevra/valdevra/server` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
```

## Quick Start

```ts
import { v } from '@valdevra/core';
import { createFetchHandler, defineEndpoint } from '@valdevra/server';

const createItem = defineEndpoint({
  id: 'create-item',
  summary: 'Create an item',
  method: 'POST',
  path: '/api/items',
  requestSchema: v.object({ title: v.string().min(2) }),
  handler: ({ body }) => ({ created: true, title: body.title }),
});

export default {
  fetch: createFetchHandler({ endpoints: [createItem] }),
};
```

## Key Capabilities

- **Edge & Node HTTP**: `createFetchHandler` (`Request -> Response`), `createRouteRequestHandler`, `createRemoteRouteClient`, `mountEndpoints`, `createRouter`, `defineTypedRoute`, `generateRouteManifest`, composable `createPipeline`, fail-closed `authRequired`, `validateBody`/`validateQuery`, configurable `securityHeaders`, HMAC signed sessions, CSRF guard, ETag `304` cache, drain-aware `attachGracefulShutdown` (`isShuttingDown()`) for `/livez` & `/readyz` probes
- **Data Loaders & Server Actions**: `defineDataLoader`, `deferData` / `encodeDeferredNdjsonStream`, SafeWire `serializeWireData` / `deserializeWireData`, `createDataLoaderHandler`, `defineAction`, `createActionCsrfManager`, `createActionRegistry`, `createActionHandler`, `createActionClient`, `toFormRouterAdapter`; RSC actions also support origin allowlisting and bounded request bodies
- **Data & SQL Bridge**: `defineTable`, `createRepository` (`insertOn`/`executeOn` with `adaptSqlPool`), parameterized PostgreSQL/SQLite query compiler, atomic transactions, ordered migrations
- **Auth & RBAC**: Web Crypto HS256 JWT (`createJwtManager`), SHA-256 hashed API keys, declarative `definePolicy`
- **Streaming SSR & OpenAPI**: `renderStreamingSsr`, async `<template>` islands, RFC 8288 preloads, OpenAPI 3.1 + TypeScript SDK codegen
- **Jobs, Cron & Realtime**: Priority job queue with DLQ, 5-field UTC cron scheduler, typed `EventBus`, WebSocket channel/presence schemas

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Security policy](../../SECURITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
