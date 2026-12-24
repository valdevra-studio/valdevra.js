# ADR-227: Bearer, Host, Protocol URL & Security Header Control-Character Parity

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{middleware,adapters,security,edgeHttp}.ts`, `src/valdevra/ai/protocols/security.ts`, `packages/{core,server,ai-protocols}/src/*.test.ts`

## Context

A follow-up sweep of `.trim()` call sites, Bearer parsers, and security-header checks identified five parity gaps:

1. **`middleware.ts` `bearerAuth()`** did not reject ASCII control characters in the `Authorization` header, unlike sibling parsers in `ssr.ts`, `edgeHttp.ts`, `realtime.ts`, and `adapters.ts`.
2. **`adapters.ts` `createNodeHttpRequestListener()`** called `.trim()` on the `Host` header before checking `CONTROL_CHAR_RE`, allowing leading/trailing `\r`, `\n`, `\t`, or `\x0b` to be stripped silently instead of returning `400`.
3. **`ai/protocols/security.ts` `validateProtocolUrl()`** trimmed and passed `rawUrl` straight into `new URL()` without checking `CONTROL_CHAR_RE`, allowing WHATWG URL parsing to silently strip embedded `\t`, `\r`, or `\n`.
4. **`security.ts` `sanitizeCspToken()` and `sanitizeHeaderValue()`** only rejected `/[\r\n\x00]/` instead of all ASCII control characters via the already-imported `CONTROL_CHAR_RE`.
5. **`edgeHttp.ts` `cookieCsrfGuard()`** used a local `getHeaderCI()` without own-property checks and trimmed `host`/`x-forwarded-host` without rejecting control characters.

## Decision

1. Guard `middleware.ts` `bearerAuth()` with `!CONTROL_CHAR_RE.test(auth)`.
2. Preserve `untrimmedHost` in `adapters.ts` `createNodeHttpRequestListener()` and check `CONTROL_CHAR_RE.test(untrimmedHost)` before trimming.
3. Check `typeof rawUrl !== 'string' || CONTROL_CHAR_RE.test(rawUrl)` before `.trim()` and `new URL()` in `ai/protocols/security.ts` `validateProtocolUrl()`.
4. Reuse `CONTROL_CHAR_RE` in `security.ts` `sanitizeCspToken()` and `sanitizeHeaderValue()`.
5. Reuse `readHeaderCI()` from `runtimeInternals.ts` in `edgeHttp.ts` `cookieCsrfGuard()` and reject control characters in raw `host`/`x-forwarded-host` headers before trimming.

## Consequences

- Full control-character rejection parity across all Bearer parsers, Node/Edge Host checks, outbound AI protocol URLs, CSP tokens, and security headers.
- Own-property-safe case-insensitive header lookup in `cookieCsrfGuard()` via shared `readHeaderCI()`.
- Zero new runtime dependencies and no API signature changes.
