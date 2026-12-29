# `valdevra`

**Valdevra.js** unified public package (`0` external runtime dependencies). Install one package and import only the modular subpaths your runtime needs.

Repository: [`https://github.com/valdevra/valdevra.js`](https://github.com/valdevra/valdevra.js)

## Install

```bash
npm install valdevra
```

Optional peer dependencies are only needed if you use those specific adapters:

- `react` & `react-dom` (`^18.0.0 || ^19.0.0`) — for `valdevra/react` and `valdevra/react/server`
- `express` (`^4.18.0 || ^5.0.0`) & `ws` (`^8.14.0`) — for `valdevra/server/adapters`

## Modular Subpath Exports

| Subpath | Runtime | Purpose |
| --- | --- | --- |
| `valdevra` / `./core` | Browser / Edge / Node | Core kernel, signals, DI, validator, store, router, data, view, form, compiler, styles, i18n, SEO/A11y, security, telemetry, governance, testing, config, adapters |
| `./types` | TypeScript only | Pure `.d.ts` framework contracts |
| `./signals`, `./validator`, `./di`, `./runtime`, `./store`, `./telemetry`, `./governance`, `./view`, `./ui`, `./form`, `./compiler`, `./styles`, `./i18n`, `./seo`, `./security`, `./testing`, `./config`, `./router`, `./data`, `./adapters`, `./integrations` | Browser / Edge / Node | Tree-shakeable core subpaths sharing one signal graph & DI runtime |
| `./ai`, `./ai/core`, `./ai/models`, `./ai/agents`, `./ai/memory`, `./ai/protocols`, `./ai/evals` | Browser / Edge / Node | Opt-in AI models, agents, RAG memory, MCP/A2A/OpenAPI protocols & evals |
| `./react` | Browser / Edge / Node | Browser-safe React 18/19 hooks & components (`react` optional peer) |
| `./react/server` | Node / SSR | Isolates `react-dom/server` streaming helpers |
| `./server`, `./server/adapters` | Node / Edge | HTTP routing, middleware, SQL/ORM, JWT/OAuth2/OIDC, GraphQL, RSC, SSG/ISR, Storage, Realtime, Jobs, Workflows, Tenancy, OpenAPI, Deployers |
| `./cli` | Node | Programmatic CLI API (`npx valdevra` / `valdevra` binary) |
| `./package.json` | Tooling / ESM / CJS | Package manifest export for bundlers and CLIs |

## Quick Start

```ts
import { signal, computed } from 'valdevra/signals';
import { v } from 'valdevra/validator';
import { defineEndpoint } from 'valdevra/server';

const count = signal(1);
const doubled = computed(() => count.get() * 2);

export const health = defineEndpoint({
  id: 'health',
  summary: 'Service health check',
  method: 'GET',
  path: '/health',
  responseSchema: v.object({ ok: v.boolean(), doubled: v.number() }),
  handler: async () => ({ ok: true, doubled: doubled.get() }),
});
```

```bash
# Scaffold a new project using the included CLI binary
npx valdevra create my-pro-app --target node
```

## Runtime Support

- **Node.js:** `>=20.11.0` for the `valdevra` package (`>=22.18.0` for CLI-generated Node starters using native TypeScript stripping)
- **Bun:** `1.4.5` verified (`37/37` exports, shared signal graph, `doctor`, `init`, and `valdevra test`)
- **Edge & Browsers:** Standard Web Fetch (`Request` / `Response`) and ES module bundlers (zero `node:*` imports in core/UI/AI subpaths)

## Documentation

- [Getting Started](https://github.com/valdevra/valdevra.js/blob/main/docs/GETTING_STARTED.md)
- [Core SDK Reference](https://github.com/valdevra/valdevra.js/blob/main/docs/CORE_SDK.md)
- [Compatibility Matrix](https://github.com/valdevra/valdevra.js/blob/main/COMPATIBILITY.md)
- [Security Policy](https://github.com/valdevra/valdevra.js/blob/main/SECURITY.md)
- [Publishing Guide](https://github.com/valdevra/valdevra.js/blob/main/docs/PUBLISHING.md)

## License

MIT © Valdevra Web Framework Pro (VWF)
