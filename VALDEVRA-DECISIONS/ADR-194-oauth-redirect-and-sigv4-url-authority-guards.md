# ADR-194: OAuth Redirect URI and SigV4 URL Authority Guards

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/auth.ts`, `src/valdevra/cloudArtifacts.ts`, `packages/server/src/server.test.ts`, release/roadmap/status docs

## Context

A follow-up audit of every `new URL(...)` call site after `ADR-192` and `ADR-193` identified two remaining URL-authority validation gaps:

1. `createOAuth2Client().createAuthorizationUrl()` (`src/valdevra/auth.ts`) allowed relative redirect URIs starting with `/` even when they were protocol-relative (`//evil.example/cb`) or contained backslashes (`/\evil.example/cb`, `/cb\evil`), and parsed absolute `redirectUri` values via `new URL(redirectUri)` without requiring `http://` or `https://` (`http:app.example/cb` passes `new URL()` in WHATWG URL parsing).
2. `signAwsV4Request()` and `createAwsV4PresignedUrl()` (`src/valdevra/cloudArtifacts.ts`) passed `options.url` directly to `new URL(...)` without enforcing the `http://`/`https://` authority check already used by `assertSafeEndpointUrl()` in the same module.

In addition, `CHANGELOG.md` stopped at `Phase 73` (`ADR-067`), `ROADMAP.md` stopped at `Phase 71` (`ADR-065`), and `VALDEVRA-RENDERING-GAP-ANALYSIS.md` line 43 still cited `ADR-191`.

## Decision

1. **`src/valdevra/auth.ts`**: In `createAuthorizationUrl()`, reject relative `redirectUri` values starting with `//` or `/\` or containing `\`, and require `/^https?:\/\//i` before `new URL(redirectUri)` for absolute redirect URIs (throwing `ValdevraOAuthError('INVALID_REDIRECT_URI', ...)`).
2. **`src/valdevra/cloudArtifacts.ts`**: Add internal `parseSigV4TargetUrl()` helper enforcing trimmed `/^https?:\/\//i` and `http:`/`https:` protocol checks on both `string` and `URL` inputs for `signAwsV4Request()` and `createAwsV4PresignedUrl()` (throwing `ValdevraArtifactError('INVALID_CONFIG', ...)`).
3. **Regression tests**: Add `ADR-194` test coverage in `packages/server/src/server.test.ts`.
4. **Documentation sync**: Update `CHANGELOG.md`, `ROADMAP.md`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-RENDERING-IMPLEMENTATION-ROADMAP.md`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, and `VALDEVRA-IMPLEMENTATION-STATUS.md` so all release notes and status indexes match `ADR-194`.

## Consequences

- Closes the last unguarded `http:`/`https:` authority-separator and relative-redirect `new URL()` paths across auth and cloud signing.
- Keeps zero new runtime dependencies and leaves `@valdevra/core` browser ESM untouched.
- Brings `CHANGELOG.md` and `ROADMAP.md` up to date with prepared source release `1.1.1` through `ADR-194`.
