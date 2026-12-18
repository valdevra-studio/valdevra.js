# Security Policy & Hardening Architecture

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.1.x` | Prepared in the source workspace; support begins when published |
| `1.0.x` | Yes |
| `< 1.0.0` | No |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

- Report privately via **GitHub Security Advisories** (`https://github.com/valdevra-studio/valdevra.js/security/advisories/new`) or email `valdevra.com@gmail.com`.
- Include affected package(s), reproduction steps, and impact assessment.
- Do not include production credentials, personal data, or live exploit targets in the report. Use a minimal local reproduction and redact sensitive logs.

## Implemented Runtime Safeguards

1. **SQL Identifier & Parameterization Guards (`src/valdevra/repository.ts`)**
   - All table, column, and `orderBy` identifiers must match `/^[a-zA-Z_][a-zA-Z0-9_]*$/`.
   - Values are always bound via parameterized placeholders (`$1, $2...` for PostgreSQL or `?` for SQLite) — never interpolated into SQL strings.

2. **Authentication, Fail-Closed Routes & Key Storage (`src/valdevra/auth.ts`, `edgeHttp.ts`, `ssr.ts`)**
   - **JWT (`createJwtManager`)**: Signed and verified with Web Crypto HMAC-SHA256 (`HS256`) using constant-time byte comparison (`timingSafeEqualBytes`). Rejects unsupported algorithms (`none`, etc.), expired `exp` timestamps, and mismatched `iss`/`aud`.
   - **Fail-Closed Endpoints**: Both `createFetchHandler()` and `mountEndpoints()` fail closed with HTTP `401` whenever `authRequired: true` is configured without a `verifyAuth` verifier or valid Bearer token.
   - **API Keys (`createApiKeyStore`)**: Raw keys are returned once at issuance and stored exclusively as SHA-256 hex digests (`keyHash`). Public listings and verification records explicitly strip `keyHash`.
   - **Sessions & CSRF (`src/valdevra/edgeHttp.ts`)**: Session cookies are HMAC-SHA256 signed (`HttpOnly`, `SameSite`, optional `Partitioned`), and state-changing requests validate origin against host via `cookieCsrfGuard()`.

3. **Production-Safe Error Boundaries (`src/valdevra/telemetry.ts`)**
   - `errorBoundary({ exposeDetails: false })` redacts internal `500` error messages and stack traces from HTTP responses while retaining correlation via `traceId`.

4. **RSC Server Actions (`src/valdevra/rsc.ts`)**
   - Action requests reject cross-origin `Origin` headers unless explicitly allowlisted, and action bodies are stream-limited to 1 MiB by default (`maxActionBodyBytes` is configurable).
   - Duplicate action IDs fail during handler setup instead of silently replacing an action.

5. **XSS & Preload Injection Defense (`src/valdevra/ssr.ts`, `src/valdevra/streaming.ts`)**
   - `escapeHtml()` escapes all dynamic SSR titles, routes, island attributes, and `<script>` terminators (`\u003c`).
   - `buildPreloadLinks()` permits only relative `/path` (excluding `//`) and `http:` / `https:` URLs, filtering out `javascript:` and `data:` schemes.

## Application Responsibilities

Framework safeguards do not replace application-specific security controls. Validate and authorize every state-changing operation, keep provider/database credentials out of client bundles, configure session and CSRF policies for the deployment origin, and review optional adapters and middleware before exposing them publicly. See the [Getting Started guide](./docs/GETTING_STARTED.md) and [compatibility matrix](./COMPATIBILITY.md).
