# ADR-229: Integration Outbound Header/Query Guards, Redirect Safety & Secret Key Hygiene

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{integrations,security}.ts`, `packages/{core,server}/src/*.test.ts`, authoritative category/gap/roadmap docs

## Context

Following `ADR-228`, a full audit of `src/valdevra/integrations.ts` and `src/valdevra/security.ts` (`createSafeFetch()`) surfaced five concrete hardening gaps:

1. **`executeExternalApi()` `authHeaderName` and `authQueryParam` validation**: Custom API-key and header authentication names were trimmed and passed into `setOwn(headers, ...)` or `searchParams.set(...)` without checking untrimmed `CONTROL_CHAR_RE`, `host`, `UNSAFE_KEYS`, or RFC 9110 HTTP header token syntax (`tchar+`).
2. **Outbound redirect validation & cross-origin credential scrubbing**: `executeExternalApi()` invoked `fetchFn()` directly without `redirect: 'manual'` or hop-by-hop `validateOutboundUrl()` enforcement, allowing an allowlisted endpoint returning a `3xx` redirect to bypass outbound host/IP restrictions or forward custom auth headers cross-origin. Additionally, `createSafeFetch()` only stripped `authorization`, `proxy-authorization`, and `cookie` on cross-origin redirects, and did not check redirect `Location` headers for untrimmed ASCII control characters.
3. **Untrimmed control-character checks on secret/integration identifiers**: `secretRef()`, `defineIntegration()`, `normalizeScopePart()`, `register()`, `requireManifest()`, `assertSafeEndpoint()`, `configure()`, `rotateCredentials()`, and `createEncryptedSecretStore()` trimmed keys/ids before (or without) testing `CONTROL_CHAR_RE`. Credential *values* remain unblocked on storage to preserve opaque secrets and `ADR-228` header-time rejection semantics.
4. **Response header redaction parity**: `executeExternalApi()` omitted `proxy-authorization` from stripped response headers and did not directly scrub the resolved `secretValue` substring inside echoed response headers.
5. **Ambiguous `::` state-key splitting in `cleanup()`**: `buildStateKey()` joined `[projectId, environment, integrationId]` with `'::'` and `cleanup()` split on `'::'`, breaking teardown if an identifier contained `'::'`.

## Decision

1. Extend `createSafeFetch()` in `src/valdevra/security.ts` with optional `sensitiveRedirectHeaders?: readonly string[]` (stripped alongside `authorization`, `proxy-authorization`, and `cookie` on cross-origin redirects) and reject ASCII control characters in redirect `Location` headers.
2. Route `executeExternalApi()` through `createSafeFetch()` (with `maxRedirects: 3` and the active auth header passed in `sensitiveRedirectHeaders`), mapping `ValdevraSecurityError` to `ValdevraSecretError('SSRF_BLOCKED', ...)`.
3. Validate `authHeaderName`, `authQueryParam`, and `req.headers` keys/types (requiring `typeof v === 'string'`, `HTTP_HEADER_TOKEN_RE`, no `CONTROL_CHAR_RE`, no `UNSAFE_KEYS`, and never `'host'`).
4. Apply untrimmed `CONTROL_CHAR_RE` validation to secret/integration/scope identifiers and endpoint URLs across `integrations.ts` (returning `null`/`false` on poisoned vault lookups and throwing on poisoned writes/definitions).
5. Redact resolved `secretValue` from response headers, strip `proxy-authorization`, and store `{ projectId, environment, integrationId }` on `StoredIntegrationState` with `JSON.stringify([projectId, environment, integrationId])` state keys so `cleanup()` never splits strings ambiguously.
6. Synchronize authoritative docs (`VALDEVRA-FRAMEWORK-CATEGORY-MAP.md`, `VALDEVRA-FRAMEWORK-MASTER-SPECIFICATION.md`, `VALDEVRA-GAP-ANALYSIS.md`, `VALDEVRA-IMPLEMENTATION-ROADMAP.md`, `docs/CAPABILITY_AUDIT.md`) to `ADR-229` and record the 38-domain taxonomy (36 canonical categories + AI Platform Engine + Integration and Secret Management Engine).

## Consequences

- Outbound integration calls reuse `createSafeFetch()` for hop-by-hop URL/host/IP policy enforcement, timeout handling, and cross-origin scrubbing of both standard and custom auth headers.
- Secret keys, integration ids, auth header/query names, and `::`-containing scopes behave fail-closed and collision-free.
- Zero new runtime dependencies and no breaking public API changes; `@valdevra/core/integrations` remains intentionally excluded from the `@valdevra/core` root barrel to protect the browser gzip budget.
