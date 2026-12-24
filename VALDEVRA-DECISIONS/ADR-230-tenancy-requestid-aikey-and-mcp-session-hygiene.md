# ADR-230: Tenancy, `requestId`, AI Provider Key & MCP Session-ID Hygiene

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{tenancy,middleware}.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/protocols/mcp.ts`, `packages/{server,ai-models,ai-protocols}/src/*.test.ts`, authoritative docs

## Context

Following `ADR-229`, a cross-package scan of remaining header lookups, API key resolvers, and session-ID handlers uncovered four concrete gaps:

1. **`tenancy.ts` `getHeaderCaseInsensitive()` & `resolveTenantFromRequest()`**: Plain-object header lookup did not enforce own-property ownership via shared `readHeaderCI()`, `options.headerName` / `options.queryParam` were not checked for ASCII control characters, and `hostRaw` (`Host` / `X-Forwarded-Host`) in the `subdomain` strategy was trimmed before checking `CONTROL_CHAR_RE`.
2. **`middleware.ts` `requestId()`**: Both the configured `headerName` argument and the incoming request ID header value were trimmed before validation, allowing leading/trailing control characters to be stripped silently instead of rejected or regenerated.
3. **`ai/models/resilience.ts` `resolveApiKey()`**: API keys resolved for OpenAI, Gemini, and Anthropic HTTP headers were trimmed without checking `CONTROL_CHAR_RE`.
4. **`ai/protocols/mcp.ts`**: Server `DELETE`/`POST` handlers and the streamable HTTP client accepted and echoed/stored `mcp-session-id` values without checking `CONTROL_CHAR_RE` or a maximum length bound (`256`).

## Decision

1. Delegate plain-object lookups in `tenancy.ts` `getHeaderCaseInsensitive()` to shared `readHeaderCI()` from `runtimeInternals.ts` (preserving Web `Headers` support), and reject `CONTROL_CHAR_RE` in `options.headerName`, `options.queryParam`, and raw `hostRaw` before trimming/splitting.
2. Check `typeof headerName !== 'string' || CONTROL_CHAR_RE.test(headerName)` before `.trim()` in `middleware.ts` `requestId()`, and discard incoming request ID values containing control characters so a fresh ID is generated.
3. Reject `CONTROL_CHAR_RE` before `.trim()` inside `ai/models/resilience.ts` `resolveApiKey()`, protecting all HTTP AI model adapters uniformly.
4. Enforce `isSafeMcpSessionId()` (`1..256` chars, no `CONTROL_CHAR_RE`) on MCP server `DELETE`/`POST` ingress (`400` on invalid header) and MCP client `mcp-session-id` responses (`ValdevraAiError('TOOL_EXECUTION_ERROR', ...)`).

## Consequences

- Uniform own-property header lookup and untrimmed control-character rejection across tenancy resolution, `requestId`, AI provider API keys, and MCP session IDs.
- Zero impact on the `@valdevra/core` root browser bundle gzip budget (`153,600 B`) and zero new runtime dependencies.
