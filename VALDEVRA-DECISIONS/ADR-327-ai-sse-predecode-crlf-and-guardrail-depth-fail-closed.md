# ADR-327: AI SSE Pre-Decode Bounds, Bare-CR / Split-CRLF Parsing & Fail-Closed Guardrail Depth

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact

## Context

A follow-up security and streaming-specification audit across AI model streaming and evaluation guardrails identified two concrete gaps outside `@valdevra/core`:

1. `src/valdevra/ai/models/sse.ts` (`parseSseStream()`):
   - Decoded incoming byte chunks into UTF-16 strings (`decoder.decode(value, { stream: true })`) *before* checking `maxBufferBytes` on the pending unterminated line (unlike `parseNdjsonStream()` hardened in `ADR-312`).
   - Only split on `\n`, failing to handle bare `\r` line terminators, chunk-split `\r\n`, and trailing `\r` lines at EOF as required by the WHATWG Server-Sent Events specification.
2. `src/valdevra/ai/evals/guardrails.ts` (`redactObjectValues()`):
   - Returned raw unredacted objects/arrays verbatim when `depth >= MAX_GUARDRAIL_WALK_DEPTH` (`64`), allowing deeply nested tool arguments to silently bypass both `mode: 'redact'` and `mode: 'block'` PII/secret checks with an empty `matchedLabels` list.

## Decision

1. In `parseSseStream()`, compute `pendingBytes + leadBytes` against the earliest `\n` (`10`) or `\r` (`13`) byte before calling `decoder.decode()`, throwing `ValdevraAiError('MODEL_ERROR', ...)` immediately when exceeded.
2. Parse `\r\n`, `\n`, and bare `\r` line terminators in `parseSseStream()`, holding a trailing `\r` at the end of a chunk until the next chunk or EOF so split `\r\n` sequences emit exactly one line break and trailing `\r` lines flush cleanly at EOF.
3. In `redactObjectValues()`, separate non-object early returns from the depth check so non-null objects/arrays at `depth >= MAX_GUARDRAIL_WALK_DEPTH` record `'max_depth_exceeded'` and return `'[MaxDepth]'` (failing closed in both `redact` and `block` modes while still redacting leaf strings at depth `64`).
4. Synchronize drifted root summary docs (`VALDEVRA-COMPATIBILITY.md` and `VALDEVRA-RENDERING-GAP-ANALYSIS.md`) from `ADR-250` to the live `ADR-327` baseline, documenting current runtime/package-manager evidence, Deno exclusion, and the live `repository.url` mismatch (`github.com/valdevra/valdevra.js` vs directive `github.com/valdevra-studio/valdevra.js`).

## Verification

- Added 2 regression tests across `packages/ai-models/src/ai-models.test.ts` and `packages/ai-evals/src/ai-evals.test.ts`.
- Verified `548` workspace tests (`517` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `318` ADR files, and `388` Markdown docs.
- External/manual release gates remain honestly open (`gitAvailable: false`, `pnpm` not installed locally, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
