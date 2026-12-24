# ADR-218: Untrimmed Control-Character and Credentialed URL Guards in Server Modules

- **Date**: 2026-12-24
- **Status**: Accepted & Verified

## Context

JavaScript `String.prototype.trim()` strips vertical tab (`\x0b`) and form feed (`\x0c`) characters alongside standard whitespace. Auditing server modules after `ADR-217` uncovered several security-sensitive entrypoints where `.trim()` ran before control-character checks, or where `http(s)` URL parsers accepted embedded `username:password@` userinfo credentials. In addition, several duplicate regexes and nonce helpers existed across core and server modules.

## Decision

1. **RSC (`src/valdevra/rsc.ts`)**: Test `CONTROL_CHAR_RE` against raw untrimmed `action.id`, `request.url`, `x-valdevra-action` header, and JSON body `actionId` before `.trim()`. Also prevent falling back to body `actionId` if the raw header itself contained control characters.
2. **Tenancy (`src/valdevra/tenancy.ts`)**: Test `CONTROL_CHAR_RE` against raw untrimmed `tenantId`, `artifactKey`, and `cacheKey` before `.trim()` in `scopeWhereByTenant()`, `scopeArtifactKeyForTenant()`, and `scopeCacheKeyForTenant()`.
3. **Artifacts (`src/valdevra/artifacts.ts`)**: Reuse `CONTROL_CHAR_RE` and `HTTP_HIER_RE` from `htmlInternals.ts`; reject untrimmed control chars and embedded `username`/`password` in `createSignedAccessUrl()`.
4. **Cloud Artifacts (`src/valdevra/cloudArtifacts.ts`)**: Reuse `CONTROL_CHAR_RE` and `HTTP_HIER_RE` from `htmlInternals.ts`; reject untrimmed control chars in `parseHttpUrlStrict()` and `assertSafeEndpointUrl()`.
5. **Storage (`src/valdevra/storage.ts`)**: Reuse `CONTROL_CHAR_RE` and `HTTP_HIER_RE` from `htmlInternals.ts`; reject untrimmed control chars and embedded credentials in both `createSignedUrl()` and `verifySignedUrl()`.
6. **Auth (`src/valdevra/auth.ts`)**: Reuse `CONTROL_CHAR_RE` and `HTTP_HIER_RE` from `htmlInternals.ts`; reject untrimmed control chars and embedded credentials in `assertSafeEndpointUrl()` and OAuth `redirectUri` validation (upgrading `redirectUri` from `/[\r\n\0]/` to full ASCII `CONTROL_CHAR_RE`).
7. **Shared Internal Helper Consolidation (Budget Discipline)**: Reused `safeNonceAttr`, `escapeHtmlAttr`, `CONTROL_CHAR_RE`, `HTTP_HIER_RE`, and `UNSAFE_KEYS` from `htmlInternals.ts` across `seoA11y.ts`, `styles.ts`, `compiler.ts`, `runtime.ts`, `adapters.ts`, `security.ts`, `streaming.ts`, `ssr.ts`, `staticRender.ts`, `tenancy.ts`, and `rsc.ts` so `@valdevra/core` stays strictly within its browser gzip budget without raising limits.

## Consequences

- Trailing or leading `\x0b`/`\x0c` (and all ASCII control characters) can no longer slip past validation via `.trim()` in RSC actions, tenant scoping, signed artifact/storage URLs, cloud endpoints, or OAuth endpoints/redirects.
- Embedded URL credentials are consistently rejected across artifact, storage, and OAuth URL parsers.
- Covered by regression tests in `packages/server/src/server.test.ts` (`ADR-218`).
