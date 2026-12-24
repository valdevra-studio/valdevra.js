# ADR-231: AI Model `baseUrl`/Header Sanitization & Cloud Artifact Pre-Trim Control-Char Guards

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/ai/models/{resilience,openai,gemini,anthropic,ollama}.ts`, `src/valdevra/cloudArtifacts.ts`, `packages/{ai-models,server}/src/*.test.ts`, authoritative docs

## Context

Following `ADR-230`, a scan of the remaining outbound model adapters and cloud storage helpers uncovered two concrete gaps:

1. **AI model adapters (`openai`, `gemini`, `anthropic`, `ollama`)**: Each adapter accepted `options.baseUrl` with only trailing-slash stripping (no `CONTROL_CHAR_RE`, scheme, or embedded-userinfo validation) and spread `options.headers` directly into `fetch()` requests without filtering `UNSAFE_KEYS`, `'host'`, invalid RFC 9110 header tokens, or ASCII control characters (including `options.organization` and `options.anthropicVersion`).
2. **`cloudArtifacts.ts` pre-trim validation**: `assertSafeBucketName()`, `assertSigV4Method()`, `sanitizeSigV4HeaderName()`, `assertSigV4ScopeSegment()`, `sanitizeSigV4HeaderValue()`, `assertSafeCloudKey()`, and `createS3ArtifactBackend()`'s `config.region` all called `.trim()` before checking for ASCII control characters, allowing leading/trailing `\r`, `\n`, `\t`, or `\x0b` to be stripped silently instead of rejected.

## Decision

1. Add shared `normalizeModelBaseUrl()` and `sanitizeModelHeaders()` helpers in `src/valdevra/ai/models/resilience.ts` (reusing `CONTROL_CHAR_RE`, `HTTP_HIER_RE`, `UNSAFE_KEYS`, and `setOwn()`).
2. Wire both helpers into `createOpenAiCompatibleModel()`, `createGeminiModel()`, `createAnthropicModel()`, and `createOllamaModel()` (preserving `http://localhost:11434` support for local Ollama).
3. Check raw untrimmed input for control characters before `.trim()` across `cloudArtifacts.ts` bucket, method, header name/value, scope segment, region, and object key validators.

## Consequences

- Uniform URL and header sanitization across all four `@valdevra/ai-models` HTTP adapters without duplicating validation code.
- Fail-closed pre-trim control-character rejection across S3/SigV4 and GCS cloud artifact primitives.
- Zero impact on the `@valdevra/core` browser gzip budget (`153,600 B`) and zero new runtime dependencies.
