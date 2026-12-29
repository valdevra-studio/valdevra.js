# ADR-406: AI Model Adapter Serialization Guards & Operational `.env.example` Parity

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During the V8.0 verification pass across all 12 workspaces:

1. **Workspace test failure (`ADR-221`):** `packages/server/src/server.test.ts` failed (`589/590` passed) because `.env.example` was missing the operational keys `NODE_ENV=` and `PORT=` (while retaining `DISABLE_HMR=`, `FLY_REGION=`, `HOST=`, `VALDEVRA_WORKBENCH_CSRF_SECRET=`, and `VALDEVRA_WORKBENCH_WEBHOOK_SECRET=`).
2. **Retry-amplification & boundary defect in `@valdevra/ai-models`:** All four provider adapters (`openai.ts`, `anthropic.ts`, `gemini.ts`, `ollama.ts`) called raw `JSON.stringify()` for outbound request bodies, tool call arguments, tool result outputs, and streaming `toolCallDelta.argsChunk`. Circular references, `BigInt` values, or throwing `toJSON()` hooks raised raw `TypeError` instances — which `wrapResilientModel()` misclassified as retryable network fetch failures (`err instanceof TypeError -> true`). Additionally, `readSafeModelJson()`'s `res.json()` fallback branch passed unguarded `JSON.stringify(await res.json())` directly into `utf8.encode()`, crashing on circular/BigInt/`undefined` values.

## Decision
1. Restore operational `NODE_ENV=` and `PORT=` entries in `.env.example` with empty values (zero third-party API keys or secrets).
2. Add three shared helpers in `src/valdevra/ai/models/resilience.ts`:
   - `serializeModelRequestBody(payload, providerName)` — throws non-retryable `ValdevraAiError('INVALID_CONFIG', ..., { retryable: false })` on serialization errors or non-string results.
   - `serializeModelToolPayload(value, providerName, label)` — serializes `value ?? null` with the same non-retryable `ValdevraAiError('INVALID_CONFIG')` guarantee.
   - `stringifySafeModelArgs(args)` — safely returns `'{}'` for streaming `toolCallDelta.argsChunk` serialization failures without aborting valid streams.
3. Guard `readSafeModelJson()`'s `res.json()` fallback branch to verify `typeof serialized === 'string'` and convert serialization errors into non-retryable `ValdevraAiError('MODEL_ERROR', ..., { retryable: false })`.
4. Wire pre-fetch serialization into `src/valdevra/ai/models/openai.ts`, `anthropic.ts`, `gemini.ts`, and `ollama.ts` so unserializable payloads never trigger `fetch()` or retry loops.

## Verification
- Added 1 regression test in `packages/ai-models/src/ai-models.test.ts` covering circular/BigInt payloads across all 4 adapters, zero retries under `wrapResilientModel()`, zero `fetch()` calls, and `readSafeModelJson()` `res.json()` fallback handling.
- Verified with `build:packages`, `typecheck:strict`, `check:declarations`, `test:workspaces` (exit 0 across all 3 workspace test batches), targeted `packages/ai-models/src/ai-models.test.ts` + `packages/server/src/server.test.ts` (`243/243` passed, including `ADR-221` and `ADR-406`), `docs:check` (`467` Markdown files, `0` broken links, `8/8` tests), `audit security --strict` (`100/100`), `compile_applet`, and `lint_applet`.
