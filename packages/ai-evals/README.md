# @valdevra/ai-evals

Observability, safety guardrails, deterministic trace recording/replay, and multi-turn agent evaluation SDK for **Valdevra Web Framework Pro (VWF)**.

Built with zero third-party runtime dependencies, zero `node:*` imports, and full portability across Browser, Edge Workers, and Node.js.

## Install

`@valdevra/ai-evals` is a private internal workspace distributed via `@valdevra/valdevra/ai/evals` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
```

## Subpath Exports

- `@valdevra/ai-evals` — Full observability, guardrails, replay, and evaluation exports
- `@valdevra/ai-evals/observability` — `createAiObservabilityPlugin` (W3C Traceparent + Prometheus metrics + token/cost tracking), `inspectAgentEvents`
- `@valdevra/ai-evals/guardrails` — `createPiiRedactionGuardrail`, `createPromptInjectionGuardrail`, `createTopicSafetyGuardrail`, `createLengthLimitGuardrail`, `composeGuardrails`
- `@valdevra/ai-evals/replay` — `createRecordingPlugin`, `createReplayModelAdapter`, `diffRecordings`
- `@valdevra/ai-evals/eval` — `defineEvalDataset`, `runAgentEvaluation`, `toolTrajectoryMatchMetric`, `responseContainsMetric`, `tokenSimilarityMetric`, `stateAssertionMetric`, `createLlmJudgeMetric`

Evaluation traces can contain prompts, user data, and model outputs. Review retention and redaction requirements before recording, exporting, or sending traces to an external judge model.

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Security policy](../../SECURITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
