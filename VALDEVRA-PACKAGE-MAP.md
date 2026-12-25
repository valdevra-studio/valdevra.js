# Valdevra.js (`VWF`) — Package Map

**Last synchronized:** `2026-12-25` (`ADR-244`)  
All **11** publishable `@valdevra/*` packages are at version **`1.1.1`** (prepared workspace source release; not yet published to npm), with **`0` external runtime dependencies** and **`0` `workspace:` leaks** verified by `npm run pack:check`.

| Package | Exports | Optional / Peer Deps | Runtime Target |
| --- | ---: | --- | --- |
| `@valdevra/types` | `1` | None | Pure `.d.ts` contracts |
| `@valdevra/core` | `22` (`.` + `21` subpaths) | `@valdevra/types` (optional peer) | Browser, Edge, Node.js (`0` `node:*`, `0` `react`) |
| `@valdevra/ai-core` | `3` | `@valdevra/core` (peer) | Browser, Edge, Node.js |
| `@valdevra/ai-models` | `6` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-agents` | `5` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-memory` | `4` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-protocols` | `4` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-evals` | `5` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/react` | `2` (`.` + `./server`) | `@valdevra/core`, `react`, `react-dom` (peers) | Browser / Node (`./server`) |
| `@valdevra/server` | `2` | `@valdevra/core` (peer); `express`, `ws` (optional peers) | Edge / Node.js |
| `@valdevra/cli` | `1` | `@valdevra/core`, `@valdevra/server` (peers) | Node.js built-ins only (`>=20.11.0`) |

`@valdevra/core` subpaths (`21`): `./adapters`, `./signals`, `./validator`, `./di`, `./runtime`, `./store`, `./telemetry`, `./governance`, `./view`, `./ui`, `./form`, `./compiler`, `./styles`, `./i18n`, `./seo`, `./security`, `./testing`, `./config`, `./router`, `./data`, `./integrations`.
