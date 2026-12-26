# ADR-279: Bounded External Integration Responses, `HEAD`/`GET` Body Omission, MCP `205` & Protocol Redirect Header Guards

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/integrations.ts`, `src/valdevra/ai/protocols/mcp.ts`, `src/valdevra/ai/protocols/security.ts`, `packages/server/src/server.test.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`

## Context

Following `ADR-278`, an audit of outbound integration fetches, MCP HTTP transports, and shared AI protocol redirect handling identified three non-core gaps:

1. **`src/valdevra/integrations.ts` (`executeExternalApi`)**: Called unbounded `await response.text()`, allowing a runaway or hostile external API response to exhaust memory. It also compared `method !== 'GET'` case-sensitively and did not omit request bodies on `HEAD` requests (which throws `TypeError` in Fetch API).
2. **`src/valdevra/ai/protocols/mcp.ts` (`createStreamableHttpMcpTransport`)**: Returned `undefined` only for `202` and `204` statuses, omitting RFC 9110 §15.3.6 `205 Reset Content` (also a null-body status).
3. **`src/valdevra/ai/protocols/security.ts` (`fetchProtocolWithRedirects`)**: Filtered only dangerous prototype keys from caller-provided `init.headers`, without skipping header names/values containing ASCII control characters or non-string runtime values.

## Decision

1. Added `readBoundedResponseText()` in `src/valdevra/integrations.ts` (default `2 MiB`, configurable `maxResponseBytes` clamped to `[1024, 16 MiB]`), checking declared `content-length` upfront and cancelling streamed bodies immediately if exceeded (`ValdevraSecretError` with code `RESPONSE_TOO_LARGE`). Added `'HEAD'` to `ExternalApiRequest['method']`, normalized `method` to uppercase, and omitted request bodies on both `GET` and `HEAD`.
2. Updated `createStreamableHttpMcpTransport()` (`src/valdevra/ai/protocols/mcp.ts`) to return `undefined` on `205 Reset Content` alongside `202` and `204`.
3. Updated `fetchProtocolWithRedirects()` (`src/valdevra/ai/protocols/security.ts`) to skip header names/values containing ASCII control characters and non-string runtime values.
4. Added regression tests in `packages/server/src/server.test.ts` and `packages/ai-protocols/src/ai-protocols.test.ts`.

## Consequences

- External API integration calls fail closed on oversized payloads without buffering unbounded responses in memory and handle `HEAD` and lowercase `get` safely.
- MCP HTTP transports handle RFC 9110 `205 Reset Content` without attempting body parsing.
- Protocol redirect fetches reject control-character and non-string header entries before calling `fetchFn`.
- All changes sit outside `@valdevra/core` (`0 B` browser core bundle impact). External/manual release gates remain unchanged (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
