# ADR-234: AI Model Adapter and Cloud Artifact Redirect Blocking

- **Status:** Accepted
- **Date:** 2026-12-24
- **Scope:** `src/valdevra/ai/models/{resilience,openai,gemini,anthropic,ollama}.ts`, `src/valdevra/cloudArtifacts.ts`, `packages/ai-models/src/ai-models.test.ts`, `packages/server/src/server.test.ts`

## Context
Outbound HTTP requests from the AI model adapters (`openai`, `gemini`, `anthropic`, `ollama`) and the S3/GCS cloud artifact backends (`createS3ArtifactBackend`, `createGcsArtifactBackend`) previously used default `fetch` redirect-following behavior. A misconfigured or compromised endpoint returning a `3xx` redirect could forward provider API keys (`authorization`, `x-goog-api-key`, `x-api-key`), bearer tokens, or AWS SigV4 signed headers to an unintended host.

## Decision
1. Add shared `assertNotModelRedirect(res, providerName)` in `src/valdevra/ai/models/resilience.ts` that cancels any `3xx` response body best-effort and throws a non-retryable `ValdevraAiError('MODEL_ERROR', ...)`.
2. Pass `redirect: 'manual'` and invoke `assertNotModelRedirect()` in all four AI model adapters (`openai.ts`, `gemini.ts`, `anthropic.ts`, `ollama.ts`).
3. Pass `redirect: 'manual'` and reject `3xx` responses with `ValdevraArtifactError('S3_REDIRECT_BLOCKED', ...)` in `s3Fetch()` and with `ValdevraArtifactError('GCS_REDIRECT_BLOCKED', ...)` via a local `gcsFetch()` wrapper across all six GCS requests (`list`, `upload`, `metadata patch`, `metadata read`, `media download`, `delete`).

## Consequences
- AI model API keys, custom headers, GCS bearer tokens, and S3 SigV4 signatures cannot be forwarded via HTTP redirects.
- `@valdevra/core` browser ESM bundle is untouched and remains within its `153,600 B` gzip budget.
- Zero external runtime dependencies are added.
