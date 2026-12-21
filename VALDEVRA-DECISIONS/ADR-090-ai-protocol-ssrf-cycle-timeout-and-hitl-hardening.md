# ADR-090: AI Protocol SSRF, Cycle, Timeout, Serialization & HITL Hardening

- **Date**: 2026-12-21
- **Status**: Accepted
- **Scope**: `src/valdevra/ai/protocols/security.ts`, `src/valdevra/ai/protocols/mcp.ts`, `src/valdevra/ai/protocols/a2a.ts`, `src/valdevra/ai/toolExecutor.ts`, `src/valdevra/ai/hitl.ts`

## Context
During the post-`ADR-089` security and boundary audit across Valdevra's AI protocol and runtime subsystems, several concrete edge-case gaps were found:
1. **`validateProtocolUrl()` SSRF bypasses**: Node's WHATWG URL parser canonicalizes IPv4-mapped IPv6 addresses to hexadecimal form (e.g., `http://[::ffff:127.0.0.1]/` → `[::ffff:7f00:1]`, `http://[::ffff:169.254.169.254]/` → `[::ffff:a9fe:a9fe]`), bypassing dotted-quad checks in `isPrivateIpv4()`. Trailing-dot hostnames (`http://localhost./`, `http://metadata.google.internal./`), link-local `fe80::/10` (`febf::1`), NAT64 (`64:ff9b::/96`), deprecated IPv4-compatible IPv6 (`::7f00:1`), and multicast (`ff00::/8`) also bypassed exact-prefix checks.
2. **`sanitizeProtocolHeaders()` & `sanitizeJsonValue()`**: Header sanitization only blocked `\r`/`\n` (not NUL/control characters) and did not skip prototype keys (`__proto__`, `constructor`, `prototype`) or assign via `Object.defineProperty`. `sanitizeJsonValue()` lacked cycle detection, causing cyclic inputs to recurse until hitting the depth cap.
3. **32-bit `setTimeout` overflow**: `createToolExecutor` (`createAbortRace`) and MCP `tools/call` passed raw `timeoutMs` directly to `setTimeout()`, overflowing huge finite durations (e.g., `1e12`) to `1ms`.
4. **Malformed JSON / serialization resilience**: MCP and A2A HTTP/SSE handlers called `JSON.stringify()` without fallbacks on non-serializable values (`BigInt`, circular objects), and `createStreamableHttpMcpTransport`, `fetchA2aAgentCard`, and `createRemoteA2aAgent` let raw `SyntaxError` escape from `JSON.parse()`.
5. **HITL ticket bounds**: `createApprovalManager().request()` computed `new Date(Date.now() + ttl).toISOString()` without clamping to JS `Date` max (`8_640_000_000_000_000`) and allowed `DataCloneError` to escape on non-cloneable `args`.

## Decision
1. **`src/valdevra/ai/protocols/security.ts`**:
   - Added `hexGroupsToIpv4()` and expanded `isPrivateIpv6()` to cover `fe80::/10`, `ff00::/8`, `::ffff:`, `64:ff9b::`, and `::` embedded IPv4 in both dotted-quad and hex-pair forms.
   - Normalized trailing dots on both target hostnames and `allowedHosts` entries before matching.
   - Updated `sanitizeProtocolHeaders()` to strip `DANGEROUS_KEYS` (case-insensitive), reject `[\x00-\x1f\x7f]`, and assign via `Object.defineProperty`.
   - Added `WeakSet`-based cycle tracking (unwound in `finally` to permit shared DAG references) and `Object.defineProperty` assignment to `sanitizeJsonValue()`.
2. **`src/valdevra/ai/protocols/mcp.ts` & `a2a.ts`**:
   - Clamped MCP `tools/call` `timeoutMs` to `[1, 2_147_483_647]`.
   - Wrapped `JSON.stringify()` in MCP and A2A HTTP handlers (returning HTTP `500` JSON-RPC `-32603` errors) and A2A SSE chunk emission.
   - Wrapped upstream `JSON.parse()` calls in `createStreamableHttpMcpTransport`, `fetchA2aAgentCard`, and `createRemoteA2aAgent` with typed `ValdevraAiError` messages.
3. **`src/valdevra/ai/toolExecutor.ts` & `hitl.ts`**:
   - Clamped `createAbortRace()` `timeoutMs` to `[1, 2_147_483_647]`.
   - Clamped HITL ticket expiry to `MAX_HITL_DATE_MS = 8_640_000_000_000_000` and wrapped `structuredClone(input.args)` to throw `ValdevraAiError('INVALID_CONFIG', ...)`.

## Consequences
- Closes real IPv4-mapped hex IPv6 and trailing-dot SSRF bypasses across MCP, A2A, and OpenAPI outbound protocol transports.
- Preserves zero external runtime dependencies across all 11 `@valdevra/*` packages.
- Covered by regression tests in `packages/ai-protocols/src/ai-protocols.test.ts` (Phase 87) and `packages/ai-core/src/ai-core.test.ts` (ADR-090).
