# Valdevra.js Dependency Inventory (`1.0.0`)

Per VWF architectural policy, framework packages classify dependencies strictly into **Core**, **Optional**, and **Peer** categories to avoid transitive bloat, vendor lock-in, or duplicate runtime instances.

## 1. Published `@valdevra/*` Package Matrix (`11` Packages · `0` External Runtime Dependencies)

| Package | Core Deps | Optional Deps | Peer Deps | Notes |
| --- | --- | --- | --- | --- |
| `@valdevra/types` | `0` | None | None | Pure `.d.ts` contracts only |
| `@valdevra/core` | `0` | None | `@valdevra/types` (`^1.0.0`, optional) | Zero `react` or `node:*` imports; 17 shared-chunk ESM subpaths |
| `@valdevra/ai-core` | `0` | None | `@valdevra/core` (`^1.0.0`), `@valdevra/types` (`^1.0.0`, optional) | Zero external runtime deps; `./contracts`, `./tools` |
| `@valdevra/ai-models` | `0` | None | `@valdevra/core` (`^1.0.0`), `@valdevra/ai-core` (`^1.0.0`) | Built on native Web `fetch`; `./openai`, `./anthropic`, `./gemini`, `./ollama`, `./router` |
| `@valdevra/ai-agents` | `0` | None | `@valdevra/core` (`^1.0.0`), `@valdevra/ai-core` (`^1.0.0`), `@valdevra/ai-models` (`^1.0.0`, optional) | `./session`, `./planner`, `./runner`, `./orchestration` |
| `@valdevra/ai-memory` | `0` | None | `@valdevra/core` (`^1.0.0`), `@valdevra/ai-core` (`^1.0.0`) | Zero external vector DB deps; `./rag`, `./artifacts`, `./tools` |
| `@valdevra/ai-protocols` | `0` | None | `@valdevra/core` (`^1.0.0`), `@valdevra/ai-core` (`^1.0.0`), `@valdevra/ai-agents` (`^1.0.0`, optional) | Browser/Edge-safe `./mcp`, `./openapi`, `./a2a` |
| `@valdevra/ai-evals` | `0` | None | `@valdevra/core` (`^1.0.0`), `@valdevra/ai-core` (`^1.0.0`), `@valdevra/ai-agents` (`^1.0.0`, optional) | `./observability`, `./guardrails`, `./replay`, `./eval` |
| `@valdevra/react` | `0` | None | `react` (`^18.0.0 \|\| ^19.0.0`), `react-dom` (`^18.0.0 \|\| ^19.0.0`), `@valdevra/core` (`^1.0.0`) | Root export is browser-safe (`useAiAgentRun`, `AiExecutionInspector`); `./server` isolates `react-dom/server` |
| `@valdevra/server` | `0` | `express` (`^4.21.0`), `ws` (`^8.18.0`) | `@valdevra/core` (`^1.0.0`), `@valdevra/types` (`^1.0.0`, optional) | Express and WebSocket server adapters are optional |
| `@valdevra/cli` | `0` | None | `@valdevra/core` (`^1.0.0`), `@valdevra/server` (`^1.0.0`) | Uses Node.js built-ins only (`>=20.11.0`); decoupled from bundled server chunks |

## 2. Studio & Workbench Workspace Dependencies (Root App Only)

The root repository hosts the interactive Valdevra.js Pro Studio workbench and package build tooling; none of these UI/build tools are required by published `@valdevra/*` runtime consumers:

- **UI / Build Tooling**: `react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `lucide-react`, `motion`, `esbuild`, `typescript`, `tsx`
- **Workbench Server**: `express`, `ws`, `dotenv`
