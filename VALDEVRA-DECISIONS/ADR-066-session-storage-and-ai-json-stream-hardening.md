# ADR-066: Session, Storage & AI JSON/Stream Boundary Hardening

- **Status**: Accepted
- **Date**: 2026-12-20
- **Phase**: 72

## Context
A post-Phase 71 audit of remaining `JSON.parse()` and `JSON.stringify()` boundaries across `@valdevra/server` and `@valdevra/ai-{models,agents,evals}` identified several edge cases:

1. **`edgeHttp.ts` (`createSessionManager().verifyToken()`)**: Parsed decoded session token payloads with raw `JSON.parse()` without stripping prototype-polluting keys or rejecting JSON array envelopes.
2. **`storage.ts` (`readSidecarMeta()`, `verifySignedToken()`)**: Parsed sidecar metadata JSON and HMAC-signed storage token claims without stripping `__proto__`/`constructor`/`prototype` or explicitly rejecting array payloads.
3. **`ai/models/sse.ts` (`parseNdjsonStream()`)**: Enforced `maxBufferBytes` only after draining all `\n`-delimited lines, allowing a single oversized line terminated by `\n` to bypass the byte cap and hit `JSON.parse(line)`. Parsed NDJSON records also lacked prototype-key sanitization.
4. **`ai/models/{resilience,openai,anthropic}.ts`**: Parsed untrusted LLM JSON structured outputs and tool-call arguments with raw `JSON.parse()`. Anthropic's streamed `tool_use` parser also did not wrap non-object/array JSON arguments into `{ value }`, diverging from OpenAI's adapter.
5. **`ai/agents/llmAgent.ts`**: `parseJsonPayload()` parsed raw LLM output without stripping unsafe keys, and `interpolateInstruction()` called raw `JSON.stringify(val)`, throwing on `BigInt` or circular state objects.
6. **`ai/evals/eval.ts`**: `createLlmJudgeMetric()` accessed `parsed.score` and `parsed.reason` directly after `JSON.parse()`, causing valid JSON `"null"` to throw a `TypeError` caught as a misleading `"Judge returned non-JSON output"`.

## Decision
1. Wrap `createSessionManager().verifyToken()` JSON decoding in the existing `sanitizeParsedJson()` helper and reject arrays (`edgeHttp.ts`).
2. Add `sanitizeStorageJson()` (depth cap `32`, `Object.defineProperty()`, stripping `__proto__`/`constructor`/`prototype`) and apply it in `readSidecarMeta()` and `verifySignedToken()` alongside array rejection (`storage.ts`).
3. Export `sanitizeModelJson()` from `ai/models/sse.ts` and reuse it in `parseNdjsonStream()`, `resilience.ts`, `openai.ts`, and `anthropic.ts`. Enforce `assertStreamBufferWithinLimit()` before `JSON.parse(line)` in `parseNdjsonStream()`, and normalize non-object/array Anthropic tool-call JSON payloads to `{ value }`.
4. Add `sanitizeAgentJson()` and cycle/`BigInt`-safe `safeStringifyStateValue()` in `ai/agents/llmAgent.ts`.
5. Validate `parsed && typeof parsed === 'object' && !Array.isArray(parsed)` in `createLlmJudgeMetric()` (`ai/evals/eval.ts`), reporting `"Judge returned non-object JSON output"` when violated.

## Consequences
- Zero `@valdevra/core` root bundle size impact (`460,336 B` minified, `464 B` headroom unchanged).
- Zero new runtime dependencies.
- Consistent prototype-pollution, stream buffer, and non-object JSON protection across session tokens, storage metadata/tokens, and AI model/agent/eval boundaries.
