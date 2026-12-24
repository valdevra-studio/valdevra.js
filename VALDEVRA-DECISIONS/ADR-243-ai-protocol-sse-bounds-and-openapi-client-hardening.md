# ADR-243: AI Protocol SSE Limit Forwarding, JSON-RPC Object Checks, and Generated OpenAPI Client Hardening

**Date:** 2026-12-24  
**Status:** Accepted

## Context

Auditing `@valdevra/ai-protocols` clients and generated OpenAPI SDK code identified three gaps:

1. `src/valdevra/ai/protocols/a2a.ts` and `src/valdevra/ai/protocols/mcp.ts` enforced `maxResponseBytes` on non-streaming responses via `readBoundedText()`, but did not forward it as `maxBufferBytes` to `parseSseStream()` for streaming responses.
2. Several JSON-RPC / A2A card `JSON.parse()` call sites did not reject arrays or JSON primitives (`null`, numbers, booleans, strings) before property access.
3. `generateTypeScriptClient()` in `src/valdevra/openapi.ts` emitted `fetch()` calls without `redirect: 'manual'` / `3xx` rejection, and spread caller headers directly into the request headers object without filtering unsafe keys or control characters in headers/bearer token.

## Decision

- In `src/valdevra/ai/protocols/a2a.ts` and `src/valdevra/ai/protocols/mcp.ts`: Forwarded `maxResponseBytes` to `parseSseStream(..., { maxBufferBytes })` when configured, and verified parsed agent card / SSE frame / JSON-RPC payloads are non-null plain objects before sanitizing.
- In `src/valdevra/openapi.ts`: Updated generated `ValdevraApiClient` methods to pass `redirect: 'manual'` and reject `3xx` responses (cancelling the response body), and hardened generated `headers()` to reject control characters in bearer tokens and drop unsafe keys (`__proto__`, `constructor`, `prototype`) and control-char header names/values using `Object.defineProperty`.

## Consequences

- Streaming A2A and MCP responses now honor configured byte limits consistently across both JSON and SSE transports.
- Generated OpenAPI TypeScript clients no longer forward bearer tokens across redirect hops or accept unsafe header keys/control characters.
