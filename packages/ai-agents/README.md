# @valdevra/ai-agents

Stateful AI agent runtime for **Valdevra Web Framework Pro (VWF)**: `LlmAgent`, `Runner`, `AiSessionService`, token/turn context compaction, planners, sub-agent transfers, and durable human-in-the-loop (HITL) pause/resume.

Built with zero runtime dependencies, zero `node:*` imports, and full portability across Browser, Edge Workers, and Node.js.

## Install

`@valdevra/ai-agents` is a private internal workspace distributed via `@valdevra/valdevra/ai/agents` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
```

## Subpath Exports

- `@valdevra/ai-agents` — Full `LlmAgent`, `Runner`, `SessionService`, and `Planner` SDK
- `@valdevra/ai-agents/session` — `createMemorySessionService`, `compactSessionMessages`, `eventsToMessages`, `estimateMessageTokens`
- `@valdevra/ai-agents/planner` — `createBuiltInPlanner`, `createPlanReActPlanner`, `AiPlanner`
- `@valdevra/ai-agents/runner` — `createRunner`, `createMemoryRunnerCheckpointStore`
- `@valdevra/ai-agents/orchestration` — `createSequentialAgent`, `createParallelAgent`, `createLoopAgent`, `createBranchAgent`, `createGraphAgent`

Agent state and checkpoint durability depend on the session/checkpoint store you configure. The in-memory implementations are useful for development and tests; choose a durable adapter before relying on restart recovery.

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
