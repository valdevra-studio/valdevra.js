# @valdevra/ai-models

Zero-dependency, browser/Edge/Node-portable AI model provider adapters, streaming parsers, structured JSON generation, and capability-aware fallback routing for **Valdevra Web Framework Pro (VWF)**.

## Install

`@valdevra/ai-models` is a private internal workspace distributed via `@valdevra/valdevra/ai/models` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
```

## Subpath Exports

- `@valdevra/ai-models` — All providers, SSE/NDJSON parsers, `wrapResilientModel`, `generateStructuredObject`, `createModelRouter`
- `@valdevra/ai-models/openai` — `createOpenAiCompatibleModel` (OpenAI, Groq, Together, OpenRouter, vLLM, Azure-compatible)
- `@valdevra/ai-models/anthropic` — `createAnthropicModel` (Anthropic Messages API + thinking/tool SSE streaming)
- `@valdevra/ai-models/gemini` — `createGeminiModel` (Gemini `generateContent` + `:streamGenerateContent?alt=sse`)
- `@valdevra/ai-models/ollama` — `createOllamaModel` (Local Ollama `/api/chat` NDJSON streaming)
- `@valdevra/ai-models/router` — `createModelRouter` (capability-aware rules + fallback chain)

Provider credentials are secrets. Configure them in trusted server-side code or a secret manager; do not embed API keys in browser bundles. See the [security policy](../../SECURITY.md).

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
