# Valdevra.js Dependency Inventory (`1.1.2`)

Per VWF architectural policy, framework packages classify dependencies strictly into **Core**, **Optional**, and **Peer** categories to avoid transitive bloat, vendor lock-in, or duplicate runtime instances.

Use [Getting Started](./GETTING_STARTED.md) to install **`valdevra`** and choose modular subpaths by runtime. “Zero external runtime dependencies” does not mean every integration is bundled: optional ecosystem integrations (`react`, `react-dom`, `express`, `ws`) are declared as peer dependencies.

## 1. Public Unified Package (`valdevra` · `0` External Runtime Dependencies)

| Package | Core Deps | Optional Deps | Peer Deps (Optional) | Notes |
| --- | --- | --- | --- | --- |
| **`valdevra`** | `0` | None | `express` (`^4.18.0 \|\| ^5.0.0`), `react` (`^18.0.0 \|\| ^19.0.0`), `react-dom` (`^18.0.0 \|\| ^19.0.0`), `ws` (`^8.14.0`) | Sole public npm package (`37` exports including `./package.json` + `valdevra` CLI bin, `engines.node: >=20.11.0`, `0` `@valdevra/*` deps or peers) |

## 2. Private Internal `@valdevra/*` Workspaces (`"private": true` · `11` Packages)

These workspaces stay private inside this repository to preserve strict modular boundaries and are bundled into `valdevra` during `npm run build:packages`:

| Package | Core Deps | Optional Deps | Peer Deps | Notes |
| --- | --- | --- | --- | --- |
| `@valdevra/types` | `0` | None | None | Pure `.d.ts` contracts only |
| `@valdevra/core` | `0` | None | `@valdevra/types` (`^1.1.2`, optional) | Zero `react` or `node:*` imports; 21 shared-chunk ESM subpaths |
| `@valdevra/ai-core` | `0` | None | `@valdevra/core` (`^1.1.2`) | Zero external runtime deps; `./contracts`, `./tools` |
| `@valdevra/ai-models` | `0` | None | `@valdevra/core` (`^1.1.2`), `@valdevra/ai-core` (`^1.1.2`) | Built on native Web `fetch`; `./openai`, `./anthropic`, `./gemini`, `./ollama`, `./router` |
| `@valdevra/ai-agents` | `0` | None | `@valdevra/core` (`^1.1.2`), `@valdevra/ai-core` (`^1.1.2`) | `./session`, `./planner`, `./runner`, `./orchestration` |
| `@valdevra/ai-memory` | `0` | None | `@valdevra/core` (`^1.1.2`), `@valdevra/ai-core` (`^1.1.2`) | Zero external vector DB deps; `./rag`, `./artifacts`, `./tools` |
| `@valdevra/ai-protocols` | `0` | None | `@valdevra/core` (`^1.1.2`), `@valdevra/ai-core` (`^1.1.2`) | Browser/Edge-safe `./mcp`, `./openapi`, `./a2a` |
| `@valdevra/ai-evals` | `0` | None | `@valdevra/core` (`^1.1.2`), `@valdevra/ai-core` (`^1.1.2`) | `./observability`, `./guardrails`, `./replay`, `./eval` |
| `@valdevra/react` | `0` | None | `react` (`^18.0.0 \|\| ^19.0.0`), `react-dom` (`^18.0.0 \|\| ^19.0.0`), `@valdevra/core` (`^1.1.2`) | Root export is browser-safe (`useAiAgentRun`, `AiExecutionInspector`); `./server` isolates `react-dom/server` |
| `@valdevra/server` | `0` | `express` (`^4.18.0 \|\| ^5.0.0`), `ws` (`^8.14.0`) | `@valdevra/core` (`^1.1.2`) | Express and WebSocket server adapters are optional peers |
| `@valdevra/cli` | `0` | None | `@valdevra/core` (`^1.1.2`), `@valdevra/server` (`^1.1.2`) | Uses Node.js built-ins only (`>=20.11.0`); decoupled from bundled server chunks |

## 3. Studio & Workbench Workspace Dependencies (Root App Only)

The root repository hosts the interactive Valdevra.js Pro Studio workbench and package build tooling; none of these UI/build tools are required by `valdevra` runtime consumers:

- **UI / Build Tooling**: `react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `lucide-react`, `motion`, `esbuild`, `typescript`, `tsx`, `autoprefixer`
- **Workbench Server & Studio Integrations**: `express`, `ws`, `@google/genai` (runtime `.env` parsing is handled natively in `src/valdevra/env.ts` with zero external deps; unused legacy `dotenv` removed from root `package.json` and `bun.lock`)

## 4. Automated Dependency Maintenance

`.github/dependabot.yml` schedules weekly Bun workspace and GitHub Actions version checks. CI and package publishing also run `bun audit` against the installed lockfile dependencies. In the live GitHub repository, Dependabot vulnerability alerts and automated security fixes were found disabled during this audit. No open-alert inventory could therefore be confirmed; enabling those repository settings requires an administrator. The local Valdevra static security audit does not scan package advisories and is not a substitute for Dependabot alerts.
