# @valdevra/core

Lightweight, zero-dependency core runtime kernel, reactive signals, Standard Schema v1 validator, DI container, telemetry, and ecosystem adapters for **Valdevra Web Framework Pro (VWF)**.

Contains zero React imports and zero Node.js built-in runtime imports (`node:*`) for full browser, Edge Worker, and Node.js portability.

## Install

`@valdevra/core` is a private internal workspace distributed through the unified public package [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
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

Import the root `@valdevra/core` convenience barrel, or choose a focused subpath. The 21 subpaths share one reactive signal graph when bundled together:

| Subpath | Contents |
| --- | --- |
| `@valdevra/core/di` | Symbol tokens, captive-dependency guards, child containers, async and multi-binding DI |
| `@valdevra/core/telemetry` | W3C `traceparent` spans, latency histograms, error boundaries |
| `@valdevra/core/signals` | `signal`, `computed`, `effect`, `batch`, `reactive`, `watch`, `createAsyncResource` |
| `@valdevra/core/store` | Reactive store, query cache, scoped state, tag cache |
| `@valdevra/core/adapters` | Standard Schema v1, logger/cache/SQL/secret/HTTP adapters |
| `@valdevra/core/i18n` | `createI18n`, plural rules, RTL detection, locale negotiation |
| `@valdevra/core/styles` | CSS scoping/modules, critical CSS, asset manifests |
| `@valdevra/core/governance` | HMAC audit log, secret redaction, rate-limited capabilities |
| `@valdevra/core/validator` | `v.*` schemas, async validation, combinators, Standard Schema v1 |
| `@valdevra/core/seo` | SEO metadata (`extractSeoMetadataFromHtml`, `og:url`/`og:image`/`twitter:image`/JSON-LD audits), sitemap/robots, WCAG HTML audits (`A11Y_*`, landmarks, nested controls & headings) & `createFocusTrap` |
| `@valdevra/core/security` | CSP, SSRF and path guards, upload validation, HTML sanitization |
| `@valdevra/core/view` | Component/rendering engine, hydration, islands, streaming SSR |
| `@valdevra/core/ui` | 67 opt-in, zero-dependency WAI-ARIA 1.2 UI components (`Tabs`, `Dialog`, `DataTable`, `Combobox`, `Sparkline`, `ProgressRing`, `MultiSelect`, `Checklist`, `StatusDot`, `JsonViewer`, `SkipLink`, `Spinner`, `TimeAgo`, `ScrollArea`, `ConfirmDialog`, and more) |
| `@valdevra/core/compiler` | `<vwf-template>` transforms, dual-target builds, source maps, DCE, and client action references |
| `@valdevra/core/config` | Typed config, `.env` parsing, environment hierarchy |
| `@valdevra/core/form` | Reactive forms, `FormData`, arrays, DOM binding |
| `@valdevra/core/testing` | Assertions (`toBeAccessible()`, `toHaveValidSeo()`), spies, fake clocks, snapshots, View test harness |
| `@valdevra/core/data` | Data loaders, deferred streams, SafeWire, server actions |
| `@valdevra/core/router` | Typed routing, browser history, request and remote clients |
| `@valdevra/core/integrations` | Integration registry, credential-hygiene guards, outbound header/URL validation |
| `@valdevra/core/runtime` | Application lifecycle, plugins, health checks, config, logging |

Client output for module-level `'use server'` exports contains references, not direct RPC calls. Pass a reference to `createActionClient.call()` or `createRunner()` with the matching server action registration and CSRF configuration.

Bundle sizes are intentionally omitted here because they vary with build tooling and dependency deduplication. Use the repository's benchmark and compatibility checks for measurements tied to a specific revision.

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Core SDK specification](../../docs/CORE_SDK.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT

