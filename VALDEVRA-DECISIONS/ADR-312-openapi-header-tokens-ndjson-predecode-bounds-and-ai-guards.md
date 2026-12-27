# ADR-312: OpenAPI Client RFC 9110 Header Tokens, NDJSON Pre-Decode Bounds & AI Event/Model Hardening

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

A follow-up static and runtime audit across `src/valdevra/` identified four concrete hardening/robustness gaps (zero `@valdevra/core` browser bundle impact):

1. **`src/valdevra/openapi.ts` (`generateTypeScriptClient`):** The emitted `ValdevraApiClient.headers()` helper checked `UNSAFE_KEYS` and ASCII control characters, but allowed invalid RFC 9110 header token characters (such as spaces or colons), and both `headers()` and `sanitizeJson()` duplicated raw `Object.defineProperty(...)` descriptors.
2. **`src/valdevra/ai/models/sse.ts` (`parseNdjsonStream`):** Checked `assertStreamBufferWithinLimit()` only *after* decoding and concatenating each incoming chunk into `buffer`, allowing an oversized single-line chunk without `\n` to allocate a large UTF-8 string before failing.
3. **`src/valdevra/ai/events.ts` (`isFinalResponseEvent`):** Called `event.content?.parts.some((p) => p.type === 'toolCall')` without confirming `Array.isArray(parts)` or non-null object entries.
4. **`src/valdevra/ai/models/{anthropic,gemini,ollama}.ts`:** Retained three `.push(...arr)` spreads (`blocks` in Anthropic message merging, `toolParts` in Gemini/Ollama streaming final responses) inconsistent with `ADR-308`/`ADR-309` iterative push conventions.

## Decision

1. Add a standalone `private setOwn()` helper inside the generated `ValdevraApiClient` in `src/valdevra/openapi.ts`, reuse it in `headers()` and `sanitizeJson()`, and enforce RFC 9110 header token syntax (`/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/`) on header names.
2. Add a pre-decode byte check in `src/valdevra/ai/models/sse.ts` (`parseNdjsonStream`) comparing `pendingBytes + (firstNl === -1 ? value.byteLength : firstNl) > maxBufferBytes` before calling `decoder.decode()`, while preserving legal streaming of multi-line chunks whose combined size exceeds `maxBufferBytes`.
3. Guard `Array.isArray(parts)` and non-null object entries in `src/valdevra/ai/events.ts` (`isFinalResponseEvent`).
4. Replace the three `.push(...arr)` spreads in `anthropic.ts`, `gemini.ts`, and `ollama.ts` with explicit `for...of` push loops.
5. Add three regression tests (bringing `workspaceTestsCount` to `514`, `adrCount` to `303`, and verified Markdown docs to `373`):
   - `packages/server/src/server.test.ts`: `ADR-312: generateTypeScriptClient enforces RFC 9110 header tokens and reuses local setOwn helper`.
   - `packages/ai-models/src/ai-models.test.ts`: `@valdevra/ai-models ADR-312: parseNdjsonStream bounds oversized single lines pre-decode and streams valid multi-line chunks`.
   - `packages/ai-core/src/ai-core.test.ts`: `ADR-312: isFinalResponseEvent guards malformed non-array and non-object content.parts`.
6. Synchronize analytics snapshot metadata (`snap-0002-adr-311` -> `snap-0002-adr-312`) and authoritative status/maturity documentation.

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run typecheck:strict`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run pack:check`, `npm run build`, `npm run test:production-server`, `npm run docs:check`, `npm run workflows:check`, strict CLI lint/a11y/SEO/security audits, headless Chromium check, and `compile_applet` + `lint_applet`).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
