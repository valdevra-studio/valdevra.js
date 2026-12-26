# @valdevra/ai-protocols

Portable **MCP (Model Context Protocol)**, **OpenAPI Toolset**, and **A2A (Agent-to-Agent)** interoperability SDK for **Valdevra Web Framework Pro (VWF)**.

Built with zero third-party runtime dependencies, zero `node:*` imports, built-in SSRF/header guards, and full portability across Browser, Edge Workers, and Node.js.

## Install

`@valdevra/ai-protocols` is a private internal workspace distributed via `@valdevra/valdevra/ai/protocols` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
```

## Subpath Exports

- `@valdevra/ai-protocols` — Full MCP, OpenAPI, A2A, and protocol security exports
- `@valdevra/ai-protocols/mcp` — `createMcpServer`, `createMcpClient`, `createMcpToolset`, `createStreamableHttpMcpTransport`, `createInMemoryMcpTransport`
- `@valdevra/ai-protocols/openapi` — `createOpenApiToolset` (converts OpenAPI 3.0/3.1 specs into typed Valdevra `AiTool`s)
- `@valdevra/ai-protocols/a2a` — `createA2aServer`, `createRemoteA2aAgent`, `fetchA2aAgentCard`, message converters

Only connect to protocol endpoints you trust. Validate remote URLs and apply the application's authorization policy before exposing remote tools to an agent.

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Security policy](../../SECURITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
