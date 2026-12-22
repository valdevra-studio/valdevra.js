# ADR-135: GraphQL Variable Prototype Guards, Artifact Quota/Token Checks, OpenAPI Dedup & JWT Revocation Cap

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 133

## Context
Targeted audits of `src/valdevra/graphql.ts`, `src/valdevra/artifacts.ts`, `src/valdevra/openapi.ts`, and `src/valdevra/auth.ts` uncovered four concrete correctness and security defects:
1. **GraphQL prototype variable leaks (`graphql.ts`)**: `resolveAstValue()` read `variables[node.name]` directly, and `executeGraphql()` checked `coercedVars[varDef.name]` directly, allowing variable names such as `$toString` or `$constructor` to resolve to `Object.prototype` functions (bypassing required-variable checks and evaluating `@skip(if: $toString)` as `true`).
2. **Artifact quota `NaN` bypass & non-string token throw (`artifacts.ts`)**: `save()` summed `m.sizeBytes` directly from backend metadata, so a corrupt `NaN` entry poisoned `currentTotal` and caused `currentTotal + bytes.byteLength > maxTotalBytes` to evaluate to `false`; `verifySignedAccessToken()` called `token.lastIndexOf('.')` without guarding non-string inputs.
3. **Duplicate OpenAPI path parameters & multiline JSDoc (`openapi.ts`)**: `extractPathParams()` emitted duplicate parameter entries for repeated `:param` segments in a route path (unlike `generateTypeScriptClient()`), and `escapeJsDoc()` left raw CR/LF newlines inside single-line `/** ... */` comments.
4. **Un-prunable JWT revocation entries (`auth.ts`)**: `revokeToken()` stored `claims.exp * 1000` without checking for overflow, allowing an unverified JWT payload with `exp: 1e308` to store `Infinity` in `revokedJtis` and evade `pruneRevoked()` forever.

## Decision
1. Guarded `resolveAstValue()` (`case 'Variable'`) with `!UNSAFE_GRAPHQL_KEYS.has(node.name)` and `Object.prototype.hasOwnProperty.call()`, and rejected unsafe variable definition names and used own-property lookups in `executeGraphql()`.
2. Clamped backend `sizeBytes` in `createArtifactStore().save()` to non-negative finite values when computing total usage, and added `typeof token !== 'string'` early return in `verifySignedAccessToken()`.
3. Deduplicated path parameter names in `extractPathParams()` with a `Set`, and collapsed CR/LF characters to spaces in `escapeJsDoc()`.
4. Validated `Number.isFinite(rawExpMs) && rawExpMs <= 8_640_000_000_000_000` in `createJwtManager().revokeToken()`, falling back to `safeNow + safeTtlSec * 1000`.

## Consequences
- GraphQL variable resolution and required-variable validation stay strictly isolated from `Object.prototype`.
- Corrupt backend metadata cannot silently bypass artifact storage quotas, and malformed non-string tokens fail closed as `null`.
- OpenAPI 3.1 specs emit unique path parameter entries and generated TS client JSDoc comments stay cleanly single-line.
- Forged or overflowing `exp` claims cannot pin permanent entries in the JWT revocation map.
