# ADR-353: MCP and A2A Protocol Boundary Guards & Shared Permission Extractor

- **Date:** 2026-12-28
- **Status:** Accepted
- **Scope:** `src/valdevra/ai/protocols/security.ts`, `src/valdevra/ai/protocols/mcp.ts`, `src/valdevra/ai/protocols/a2a.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`, analytics snapshots & docs

## Context

Under Master Engineering Directive V8.0, a boundary-safety audit of `src/valdevra/ai/protocols/mcp.ts` and `src/valdevra/ai/protocols/a2a.ts` uncovered concrete crash paths, duplicated plain-object checks, and non-collection permission iteration risks (notably passing `grantedPermissions: '*'` which JavaScript iterates character-by-character into `new Set(['*'])`).

## Decision

1. **`src/valdevra/ai/protocols/security.ts`:**
   - Add shared `extractProtocolPermissions(value: unknown): string[]` that accepts only `Array` or `Set` collections and filters non-empty strings, blocking string iteration (`'*'`) and non-iterables.
2. **`src/valdevra/ai/protocols/mcp.ts`:**
   - Reuse `isPlainObject()` from `runtimeInternals.ts` and `extractProtocolPermissions()` from `./security.ts`.
   - Harden `createMcpServer()` (plain-object `config`, non-empty string `name`, array checks for `tools`/`resources`/`prompts`, valid `definition.uri`/`read()` and `definition.name`/`get()`, skipping null/primitive `tools` entries, guarding non-array `ts.getTools()` results, guarding `prompts/get` argument stringification against objects/symbols, and preventing `grantedPermissions: '*'` escalation in both `resolveTools()` and `tools/call`).
   - Harden `createFetchHandler()` (safe `options`, string `path`, function `verifyAuth`, guarded `request.method` and `request.headers?.get`), `createInMemoryMcpTransport()`, `createStreamableHttpMcpTransport()` (plain-object `options`/`request`, function `getHeaders`, safe header spreading and `res.headers?.get`), `createMcpClient()` (transport validation, non-empty string `name`/`uri` checks, safe `args`, safe `toToolset(options)`), and `createMcpToolset()`.
3. **`src/valdevra/ai/protocols/a2a.ts`:**
   - Reuse `isPlainObject()` from `runtimeInternals.ts` and `extractProtocolPermissions()` from `./security.ts`.
   - Harden `a2aMessageToAiMessage()` (null/non-object `msg`, `part.data ?? null`, plain `metadata`) and `aiMessageToA2aMessage()` (safe `msg`/`extra`, array `parts`, string field guards).
   - Harden `createA2aServer()` (plain-object `config`, array `skills`, plain `securitySchemes`, `!isPlainObject(rawMsg)` rejecting array `params.message`, safe `grantedPermissions` passed to runner/context, safe `createFetchHandler()` options and optional `request.signal` guards), `fetchA2aAgentCard()`, and `createRemoteA2aAgent()`.

## Verification

- Added `ADR-353` regression test in `packages/ai-protocols/src/ai-protocols.test.ts` covering `extractProtocolPermissions()`, MCP, and A2A guards (`577` workspace tests, `71` root tests, `344` ADRs, `414` Markdown docs).
- Zero `@valdevra/core` browser bundle impact (`ai/protocols/*` is excluded from `@valdevra/core`).
