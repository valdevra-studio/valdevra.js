# ADR-248: OpenAPI Client, Compiler Define/Alias & CSRF Guards + Studio Validation & Snapshot Parity

- **Status:** Accepted
- **Date:** 2026-12-25
- **Supersedes / Extends:** [ADR-245](./ADR-245-api-control-char-userinfo-hardening-and-studio-splitting.md), [ADR-247](./ADR-247-test-http-eval-server-guards-and-analytics-domain-reconciliation.md)
- **Scope:** `src/valdevra/openapi.ts`, `src/valdevra/compiler.ts`, `src/valdevra/security.ts`, `server.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/*`, `VALDEVRA-*.md`

## Context

A follow-up security and contract verification audit after `ADR-247` identified four remaining boundary inconsistencies:

1. **OpenAPI Parameter/Type Extraction & Emitted `ValdevraApiClient` (`src/valdevra/openapi.ts`):**
   - `extractStructuredParams()` and `jsonSchemaToTsType()` enumerated `Object.entries(...properties)` without filtering `UNSAFE_OPENAPI_KEYS` (`__proto__`, `constructor`, `prototype`), unlike `generateOpenApiSpec()`.
   - Generated `ValdevraApiClient` instances concatenated `${this.baseUrl}${interpolatedPath}` directly (allowing `'/'` or `'https://api.example.test/'` to form protocol-relative `//...` or double-slash URLs and accepting control characters in `baseUrl`), checked only `/[\r\n\0]/` in `headers()`, did not skip unsafe prototype keys in `serializeQuery()`, and returned `res.json()` directly without depth or prototype-key sanitization.
2. **Compiler `define` / `aliases` Prototype & Control-Char Guards (`src/valdevra/compiler.ts`):**
   - `foldTargetAndConstants()` (`options.define`) and `applyAliasSpecifier()` (`aliases`) iterated `Object.entries()` without skipping `UNSAFE_KEYS` or entries containing ASCII control characters (`CONTROL_CHAR_RE`).
3. **Security Cookie & Upload MIME Parity (`src/valdevra/security.ts`):**
   - `createCsrfTokenManager()` rejected `/[\r\n;\x00=\s]/` (`cookieName`) and `/[\r\n;\x00]/` (`Path`) instead of full ASCII control characters (`CONTROL_CHAR_RE`).
   - `validateUploadFile()` normalized `allowedMimes` via `.toLowerCase()` without `.trim()`.
4. **Studio Route Pre-Trim Validation & Analytics Snapshot List Parity (`server.ts`):**
   - `POST /api/valdevra/forms/submit`, `/compiler/compile`, `/compiler/bundle`, `/security/webhook-verify`, and `/security/upload-validate` did not consistently enforce `!isPlainRecord(rawBody)`, pre-trim control-character rejection, or strict Base64 payload validation (allowing non-Base64 characters to be silently stripped by `Buffer.from(..., 'base64')`).
   - `GET /api/valdevra/analytics/snapshots` omitted `domainProDistribution` from its `snapshots[]` items, breaking structural parity with `GET /api/valdevra/analytics/overview`.

## Decision

1. **Harden `openapi.ts` & Generated `ValdevraApiClient`:**
   - Filter `UNSAFE_OPENAPI_KEYS` in `extractStructuredParams()` and `jsonSchemaToTsType()`.
   - Emit `normalizedBaseUrl` (rejecting ASCII control characters and stripping trailing `/` characters), full ASCII control-character checks `/[\u0000-\u001f\u007f]/` in `headers()`, unsafe-key skipping in `serializeQuery()`, and bounded (`maxDepth = 32`) prototype-safe `sanitizeJson()` on JSON responses in `ValdevraApiClient`.
2. **Harden `compiler.ts` & `security.ts` Within `@valdevra/core` Browser Bundle Budgets:**
   - Reuse already-imported `UNSAFE_KEYS` and `CONTROL_CHAR_RE` from `htmlInternals.ts` in `compiler.ts` (`define` & `aliases` loops) and `security.ts` (`createCsrfTokenManager()`), and trim `allowedMimes` in `validateUploadFile()`.
3. **Tighten Studio API Routes & Snapshot Parity in `server.ts`:**
   - Reject non-plain `req.body` and pre-trim control characters with HTTP `400` on `/forms/submit`, `/compiler/compile`, `/compiler/bundle`, `/security/webhook-verify`, and `/security/upload-validate`; validate compact Base64 format strictly on `/security/upload-validate`; and include `domainProDistribution` on `GET /api/valdevra/analytics/snapshots`.

## Consequences

- `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` add regression coverage (`413` workspace tests total) including live `typescript.transpileModule` execution of generated `ValdevraApiClient` guards.
- `scripts/test-production-server.mjs` verifies HTTP `400` rejections across the newly hardened Studio routes, verifies `domainProDistribution` on `GET /api/valdevra/analytics/snapshots`, and verifies `normalizedBaseUrl`/`sanitizeJson` in `/api/valdevra/sdk.ts`.
- `@valdevra/core` browser ESM bundle sizes stay strictly inside their `153,600 B` gzip budget (`npm run test:compatibility`).
