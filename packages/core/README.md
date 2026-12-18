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

## Modular Subpath Exports (Tree-Shakeable)

Import the root `@valdevra/core` convenience barrel (`407.12 KB` minified) or pick granular subpaths (`19` subpaths) sharing a single unified reactive signal graph:

| Subpath | Contents | Minified (Browser ESM) |
| --- | --- | --- |
| `@valdevra/core/di` | Symbol tokens, captive-dep guards, child containers, async & multi-binding DI | `9.84 KB` |
| `@valdevra/core/telemetry` | W3C `traceparent` spans, p50/p95/p99 histograms, error boundary | `12.57 KB` |
| `@valdevra/core/signals` | `signal`, `computed`, `effect`, `batch`, `reactive`, `watch`, `createAsyncResource` | `15.60 KB` |
| `@valdevra/core/store` | Reactive store, `createQueryClient`, `createScopedStateManager`, `createTagCache` | `22.15 KB` |
| `@valdevra/core/adapters` | Standard Schema v1 (sync & async), logger/cache/SQL/secret/HTTP adapters | `12.82 KB` |
| `@valdevra/core/i18n` | `createI18n`, `Intl.PluralRules`, RTL detection, request locale negotiation | `11.74 KB` |
| `@valdevra/core/styles` | `scopeCss`, `compileCssModule`, critical CSS, `buildAssetManifest` | `17.93 KB` |
| `@valdevra/core/governance` | Anchored HMAC-SHA256 `createAuditLog`, cyclic secret redaction, rate-limited capabilities | `15.46 KB` |
| `@valdevra/core/validator` | Zero-dep `v.*` schema builder, `safeParseAsync`, `superRefine`, `discriminatedUnion`/`tuple`/`intersection`, `~standard` v1 | `22.97 KB` |
| `@valdevra/core/seo` | `renderSeoHeadTags`, XSS-safe JSON-LD, sitemap/robots, WCAG A11y audit | `19.51 KB` |
| `@valdevra/core/security` | CSP nonces, SSRF `createSafeFetch`, `resolveSafePath`, magic-byte upload & HTML sanitize | `28.59 KB` |
| `@valdevra/core/view` | Zero-React `defineComponent`, keyed LIS `For`, `Slot`/`useId`/`Portal`/`memoComponent`, `mountView`, `hydrateView`, `hydrateIslands`, SSR streaming | `38.35 KB` |
| `@valdevra/core/compiler` | `<vwf-template>` lowering, static hoist, `'use server'` strip, Source Map v3, DCE | `35.47 KB` |
| `@valdevra/core/config` | `defineConfigSchema`, `createConfigStore`, `parseDotEnv`, `loadEnvHierarchy`, `pickClientEnv` | `15.76 KB` |
| `@valdevra/core/form` | `createForm`, `parseFormData`/`fromFormData`, `fieldArray`, DOM `bindFormElement`, `submitPolicy`, `persistDraft` | `31.93 KB` |
| `@valdevra/core/testing` | Unified `expect()`, `createSpy()`/`spyOn()`, `createFakeClock()`, snapshots, `renderTestView()` | `54.76 KB` |
| `@valdevra/core/data` | `defineDataLoader`, `deferData` NDJSON, SafeWire `$vwf`, `createDataClient`, `defineAction`, CSRF actions | `41.66 KB` |
| `@valdevra/core/router` | `defineTypedRoute`, `createRouter`, `bindBrowserRouter`, `createRouteRequestHandler`, `createRemoteRouteClient` | `48.63 KB` |
| `@valdevra/core/runtime` | `createValdevraApp`, plugin SDK, parallel health checks, `defineConfig`, `defineEnv`, `createLogger` | `66.38 KB` |

## License

MIT

