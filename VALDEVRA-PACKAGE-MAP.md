# Valdevra.js (`VWF`) — Package Map

**Last synchronized:** `2026-12-29` (`ADR-392`)  
Valdevra.js ships as **1 public unified package** (`valdevra`, `37` exports including `./package.json` + `valdevra` CLI binary) built from **11 private internal workspaces** (`12` workspaces total), all at version **`1.1.2`** (prepared workspace source release; not yet published to npm), with **`0` external runtime dependencies** and **`0` `workspace:` leaks** verified by `npm run pack:check`.

| Package | Visibility | Exports | Optional / Peer Deps | Runtime Target |
| --- | --- | ---: | --- | --- |
| **`valdevra`** | **Public** (`npm`) | `37` (`.` + `35` subpaths + `./package.json` + `valdevra` bin) | `react`, `react-dom`, `express`, `ws` (optional peers) | Browser, Edge, Node.js (`>=20.11.0`; root repo Vite 8 requires `^20.19.0 \|\| >=22.12.0`) |
| `@valdevra/types` | Private workspace | `1` | None | Pure `.d.ts` contracts |
| `@valdevra/core` | Private workspace | `22` (`.` + `21` subpaths) | `@valdevra/types` (optional peer) | Browser, Edge, Node.js (`0` `node:*`, `0` `react`) |
| `@valdevra/ai-core` | Private workspace | `3` | `@valdevra/core` (peer) | Browser, Edge, Node.js |
| `@valdevra/ai-models` | Private workspace | `6` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-agents` | Private workspace | `5` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-memory` | Private workspace | `4` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-protocols` | Private workspace | `4` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/ai-evals` | Private workspace | `5` | `@valdevra/core`, `@valdevra/ai-core` (peers) | Browser, Edge, Node.js |
| `@valdevra/react` | Private workspace | `2` (`.` + `./server`) | `@valdevra/core`, `react`, `react-dom` (peers) | Browser / Node (`./server`) |
| `@valdevra/server` | Private workspace | `2` | `@valdevra/core` (peer); `express`, `ws` (optional peers) | Edge / Node.js |
| `@valdevra/cli` | Private workspace | `1` | `@valdevra/core`, `@valdevra/server` (peers) | Node.js built-ins only (`>=20.11.0`) |

`@valdevra/core` subpaths (`21`): `./adapters`, `./signals`, `./validator`, `./di`, `./runtime`, `./store`, `./telemetry`, `./governance`, `./view`, `./ui`, `./form`, `./compiler`, `./styles`, `./i18n`, `./seo`, `./security`, `./testing`, `./config`, `./router`, `./data`, `./integrations`.

