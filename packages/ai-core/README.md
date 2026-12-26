# @valdevra/ai-core

Provider-agnostic, zero-dependency AI Agent Core SDK for **Valdevra Web Framework Pro (VWF)**.

Built on top of `@valdevra/core` with zero Node.js built-ins (`node:*`), zero React imports, and zero mandatory LLM provider lock-in — fully portable across Browser, Edge Workers, and Node.js.

## Install

`@valdevra/ai-core` is a private internal workspace distributed via `@valdevra/valdevra/ai/core` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
```

## Capabilities

- **Core AI Primitives**: `AiMessage`, multimodal `AiPart` unions, `AiUsage`, `ValdevraAiError` taxonomy
- **Typed Event Stream**: `createAiEvent`, `AiEventActions` (`stateDelta`, `artifactDelta`, `transferToAgent`, `approvalRequest`), `isFinalResponseEvent`
- **Model Registry & Mock Testing**: `AiModelAdapter`, `createModelRegistry` (aliases + fallback chains + USD cost estimator), `createMockModel`
- **Tools & Governance Bridge**: `defineTool` / `functionTool` (Standard Schema v1, `v.*`, and Zod `_def` JSON Schema emission), `AiToolset`, `createStaticToolset`, `filterToolset`, `createCapabilityToolset`, `createToolRegistry`, `toolFromCapability` / `capabilityFromTool`
- **Governed Tool Execution & HITL (`@valdevra/ai-core/tools`)**: `createToolExecutor` (permissions, guardrails, plugin `beforeTool`/`afterTool` hooks, concurrency quotas, `AbortSignal` timeouts, secret redaction, deterministic `cleanup()`), `createAgentTool`, `createApprovalManager`, `createApprovalTool`
- **Invocation & Scoped State**: `createInvocationContext` (`app:`, `user:`, `session`, `request:`, `temp:` state prefixes, step/token budgets, permissions, secret redaction)
- **Agents & Plugins**: `BaseAgent`, `defineAgent`, `createSimpleTextAgent`, `AiAgentPlugin` lifecycle hooks, `AiGuardrail` contracts, `createAgentRegistry`

## Subpath Exports

- `@valdevra/ai-core` — Full AI core runtime and SDK exports
- `@valdevra/ai-core/contracts` — TypeScript type contracts only (zero runtime footprint)
- `@valdevra/ai-core/tools` — Tooling, dynamic toolsets, `createAgentTool`, HITL approvals, and `createToolExecutor`

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
