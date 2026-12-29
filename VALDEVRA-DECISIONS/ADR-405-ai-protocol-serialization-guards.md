# ADR-405: AI Protocol Serialization Guards (MCP, A2A, OpenAPI)

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During the V8.0 boundary hardening sweep across `@valdevra/ai-protocols` (zero `@valdevra/core` browser gzip impact), five unguarded `JSON.stringify()` paths were identified across MCP, A2A, and OpenAPI protocol adapters:

1. `src/valdevra/ai/protocols/mcp.ts` -> `serializeToolOutputToMcpParts()` called raw `JSON.stringify(output ?? null)`, throwing a `TypeError` on circular objects, `BigInt` values, or throwing `toJSON()` hooks (turning a completed tool call into `isError: true`), returning `text: undefined` for functions/symbols, and forwarding unserializable `structuredContent` objects that could fail downstream JSON-RPC response encoding.
2. `src/valdevra/ai/protocols/mcp.ts` -> `createStreamableHttpMcpTransport().send()` passed raw `JSON.stringify(request)` inside `fetchProtocolWithRedirects()` after allocating `combineAbortSignals()`, leaking timer/listener cleanup on serialization errors and throwing raw `TypeError` instead of a typed `ValdevraAiError`.
3. `src/valdevra/ai/protocols/a2a.ts` -> `createA2aServer().createFetchHandler()` serialized `getAgentCard(cardUrl)` without a `try/catch` guard on `GET /.well-known/agent.json` and `/.well-known/agent-card.json` (unlike the JSON-RPC endpoint, which already handled serialization failures).
4. `src/valdevra/ai/protocols/a2a.ts` -> `createRemoteA2aAgent()` passed raw `JSON.stringify(rpcReq)` directly to `fetchProtocolWithRedirects()` instead of pre-serializing and throwing a typed `ValdevraAiError('INVALID_CONFIG', ...)`.
5. `src/valdevra/ai/protocols/openapi.ts` -> `createOpenApiToolset()` passed raw `JSON.stringify(args.body)` directly to `fetchProtocolWithRedirects()` instead of pre-serializing and throwing a typed `ValdevraAiError('INVALID_CONFIG', ...)`.

## Decision
1. In `serializeToolOutputToMcpParts()`, wrap `JSON.stringify(output ?? null)` in `try/catch`, require `typeof stringified === 'string'`, fall back to `toSafeString(output, '[Unserializable tool output]')`, and omit `structuredContent` whenever JSON serialization fails.
2. Pre-serialize outbound JSON bodies before calling `combineAbortSignals()` and `fetchProtocolWithRedirects()` in `createStreamableHttpMcpTransport().send()`, `createRemoteA2aAgent()`, and `createOpenApiToolset()`, verifying `typeof rawBody === 'string'` and throwing `ValdevraAiError('INVALID_CONFIG', ...)` on failure.
3. Wrap `JSON.stringify(getAgentCard(cardUrl))` in `createA2aServer().createFetchHandler()` for non-`HEAD` requests, returning HTTP `500` `{ error: 'Failed to serialize agent card' }` on failure.

## Verification
- Added 1 regression test in `packages/server/src/server.test.ts` covering MCP circular/function tool outputs, MCP HTTP transport pre-fetch serialization rejection, A2A agent card HTTP `500` fallback, `createRemoteA2aAgent()` pre-fetch serialization rejection, and `createOpenApiToolset()` `BigInt` `args.body` rejection (`620 -> 621` workspace tests).
- Verified with `build:packages`, `typecheck:strict`, `check:declarations`, root tests, workspace tests, compatibility checks, docs checks (`466` Markdown files), workflow checks, isolated packaging (`npm`, `bun@1.4.5`, `yarn@1.22.22`), production build and smoke server, strict CLI audits (`100/100`), `compile_applet`, and `lint_applet`.
