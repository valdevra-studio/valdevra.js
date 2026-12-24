# ADR-232: Protocol Redirect SSRF Guards, Header Token Validation, and Middleware Scaffold Hygiene

- **Status:** Accepted
- **Date:** 2026-12-24
- **Scope:** `src/valdevra/ai/protocols/security.ts`, `src/valdevra/ai/protocols/mcp.ts`, `src/valdevra/ai/protocols/a2a.ts`, `src/valdevra/ai/protocols/openapi.ts`, `src/valdevra/codegen.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`, `packages/server/src/server.test.ts`

## Context
Outbound protocol clients (`MCP`, `A2A`, and `OpenAPI`) validated only their initial target URL before delegating to `fetch`, allowing HTTP `3xx` redirects to bypass SSRF allowlists, `requireHttps`, private-network blocks, and OpenAPI's base-origin fence, and to forward sensitive headers (`authorization`, `proxy-authorization`, `cookie`, `x-api-key`, `api-key`, `mcp-session-id`) across origins. In addition:
- `sanitizeProtocolHeaders()` did not validate RFC 9110 header token characters.
- `validateProtocolUrl()` did not reject untrimmed control characters in `allowedHosts` entries.
- `createStreamableHttpMcpTransport().close()` issued `DELETE` without a bounded timeout abort signal.
- `generateMiddlewareScaffold()` emitted a template assigning `options.headerName` / `options.headerValue` directly without control-character, unsafe-key, or header token checks.

## Decision
1. Add shared `fetchProtocolWithRedirects()` in `src/valdevra/ai/protocols/security.ts`:
   - Enforces `redirect: 'manual'` on every hop (default `maxRedirects: 3`, clamped `0..10`).
   - Cancels intermediate redirect response bodies best-effort.
   - Rejects missing or control-character `Location` headers.
   - Re-validates every resolved redirect target through `validateProtocolUrl()`, plus optional `sameOriginOnly`.
   - Strips sensitive headers (`authorization`, `proxy-authorization`, `cookie`, `x-api-key`, `api-key`, `mcp-session-id`, plus caller-specified `sensitiveHeaders`) on cross-origin redirects.
   - Converts `303` (and `301`/`302` for non-`GET`/`HEAD`) to `GET`, dropping `body`, `content-type`, and `content-length`.
2. In `validateProtocolUrl()`, reject non-string or untrimmed control-character entries in `allowedHosts`.
3. In `sanitizeProtocolHeaders()`, enforce RFC 9110 token syntax (`HTTP_HEADER_TOKEN_RE`) on header names.
4. Route MCP (`POST` and timeout-bounded `DELETE`), A2A (`fetchA2aAgentCard` and `RemoteA2aAgent`), and OpenAPI (`sameOriginOnly: true` plus `apiKey.header` in `sensitiveHeaders`) through `fetchProtocolWithRedirects()`.
5. Update `generateMiddlewareScaffold()` in `src/valdevra/codegen.ts` to validate header name/value control characters, unsafe prototype keys + `host`, and RFC 9110 token syntax using `Object.defineProperty`.

## Consequences
- Every redirect hop across MCP, A2A, and OpenAPI enforces the same SSRF, scheme, allowlist, and origin rules as the initial request.
- `@valdevra/core` browser ESM bundle is untouched and remains within its `153,600 B` gzip budget.
- Zero external runtime dependencies are added.
