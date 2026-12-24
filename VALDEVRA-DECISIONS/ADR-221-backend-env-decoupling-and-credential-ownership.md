# ADR-221: Backend Environment Variable Decoupling & Credential Ownership

- **Date:** 2026-12-24
- **Status:** Accepted
- **Scope:** `@valdevra/core/integrations`, `@valdevra/server`, `server.ts`, `.env.example`, Pro Studio UI, CLI remediation guidance

## Context

Valdevra.js follows the principle: **Valdevra.js owns the framework infrastructure. Users own their integration credentials and decide which services to activate.**

A repository-wide audit of environment variable usage (`process.env`, `import.meta.env`, `readRuntimeEnv`, `createEnvSecretProvider`, `.env.example`, `server.ts`, `vite.config.ts`, `src/`, `packages/`, `scripts/`) confirmed that core AI model adapters (`gemini.ts`, `openai.ts`, `anthropic.ts`, `ollama.ts`) already accepted lazy `apiKey` resolvers with zero `process.env` reads, while three backend configuration gaps remained:

1. `.env.example` declared `GEMINI_API_KEY=` even though the backend does not require or read third-party provider keys.
2. `server.ts` instantiated `serverSecrets` with an unscoped `createEnvSecretProvider()`, exposing host environment lookups to general secret resolution, and read `VALDEVRA_WORKBENCH_CSRF_SECRET` / `VALDEVRA_WORKBENCH_WEBHOOK_SECRET` directly from `process.env`.
3. There was no standardized, portable integration manifest, encrypted at-rest secret vault, or Pro Studio integration management UI/API layer separating third-party integration credentials from backend environment variables.

## Environment Variable Classification

| Variable | Group | Original Location | Action |
| --- | --- | --- | --- |
| `HOST` | A — Framework Operational | `server.ts`, `.env.example` | **Retained** (server bind address) |
| `PORT` | A — Framework Operational | `server.ts`, `.env.example` | **Retained** (server HTTP port) |
| `NODE_ENV` | A — Framework Operational | `server.ts`, `scripts/start-server.mjs`, `compiler.ts`, `.env.example` | **Retained** (runtime mode / compile-time define) |
| `GEMINI_API_KEY` | B — User Integration Credential | `.env.example` | **Removed** from default backend `.env.example`; migrated to Pro Studio / `ai:gemini` integration manifest |
| `VALDEVRA_WORKBENCH_CSRF_SECRET` | C — Internal Security Secret | `server.ts`, `.env.example` | **Retained** (optional; CSPRNG fallback generated at boot), routed via scoped `internalWorkbenchSecrets` (`prefix: 'VALDEVRA_WORKBENCH_'`) |
| `VALDEVRA_WORKBENCH_WEBHOOK_SECRET` | C — Internal Security Secret | `server.ts`, `.env.example` | **Retained** (optional; CSPRNG fallback generated at boot), routed via scoped `internalWorkbenchSecrets` (`prefix: 'VALDEVRA_WORKBENCH_'`) |
| `DISABLE_HMR` | D — Build / Dev Tooling | `vite.config.ts`, `.env.example` | **Retained** (AI Studio / Vite HMR constraint) |
| `npm_execpath` | D — Build / Dev Tooling | `scripts/npm-cli.mjs` | **Retained** (CLI launcher) |
| `GITHUB_ACTIONS` | D — Build / Dev Tooling | `scripts/publish-packages.mjs` | **Retained** (CI provenance flag) |
| `FLY_REGION` | E — Deployment Infrastructure | `server.ts`, `.env.example` | **Retained** (optional platform region metadata) |

*(Note: `dotenv` appears in root `package.json` but is not imported anywhere in `src/`, `packages/`, `scripts/`, or `server.ts`; Valdevra uses its own zero-dependency `src/valdevra/env.ts` parser.)*

## Ownership Model (Before → After)

| Layer | Before | After |
| --- | --- | --- |
| **Core & Backend** | `serverSecrets` attached unscoped `createEnvSecretProvider()`; `.env.example` listed `GEMINI_API_KEY=` | `serverSecrets` uses `createEncryptedSecretStore()` (AES-256-GCM); Group C secrets isolated under `prefix: 'VALDEVRA_WORKBENCH_'`; zero third-party keys in `.env.example` |
| **Pro Modules** | Each adapter accepted ad-hoc `apiKey` | Standardized `STANDARD_INTEGRATION_MANIFESTS` (`ai:openai`, `ai:gemini`, `ai:anthropic`, `db:external`, `cache:redis`, `storage:s3-r2`, `payments:stripe`, `payments:paypal`, `email:sendgrid`, `email:resend`, `auth:oauth`, `api:external`) with lazy `createApiKeyResolver()` / `resolveRef()` |
| **Interactive APIs** | Manual outbound fetch plumbing | `executeExternalApi()` executes server-side using `secretRef`, enforces `validateOutboundUrl()` SSRF protection, and redacts leaked secrets from response bodies/headers/errors |
| **Pro Studio** | No integration credential management UI/API | New `Integrations` tab (`IntegrationsPanel.tsx`) backed by `/api/valdevra/integrations/*` (`GET`, `configure`, `rotate`, `revoke`, `toggle`, `test`, `api-proxy`) with `Cache-Control: no-store`, masked previews only, and zero browser storage persistence |

## Architecture & Portability

- Implemented in `src/valdevra/integrations.ts` (zero `node:*` imports, Web Crypto `AES-256-GCM` with random 12-byte IV per entry and ephemeral CSPRNG master key when none is supplied, zero hardcoded secrets).
- Exported via `@valdevra/core/integrations` and `@valdevra/server` **without** re-exporting from `@valdevra/core` root barrel, preserving the strict `153600 B` gzip budget on `@valdevra/core`.
- `createEncryptedSecretStore()` implements `SecretProvider` from `governance.ts` and reuses `createSecretManager()`, `AuditLog`, `validateOutboundUrl()`, `UNSAFE_KEYS`, and `toSafeIso()`.
- Scope isolation keys every stored credential by `(projectId, environment, integrationId, key)` across `development`, `testing`, `staging`, and `production`.
- Revocation zeroes the IV and ciphertext buffers in memory and disables the integration scope.
- `server.ts` calls `serverIntegrations.cleanup()` during graceful shutdown and disallows `/api/valdevra/integrations` in `robots.txt`.

## Migration Notes

- Remove third-party API keys (such as `GEMINI_API_KEY`) from backend `.env` files.
- Register and rotate external credentials via Pro Studio (`Studio → Integrations`), `POST /api/valdevra/integrations/configure`, or `createIntegrationRegistry()`.
- Pass `apiKey: integrations.createApiKeyResolver('ai:gemini', 'apiKey', { environment })` to `@valdevra/ai-models/*` adapters so credentials resolve lazily only when an enabled integration is called.
- Operational variables (`HOST`, `PORT`, `NODE_ENV`, `FLY_REGION`, `DISABLE_HMR`) and optional internal workbench secrets (`VALDEVRA_WORKBENCH_CSRF_SECRET`, `VALDEVRA_WORKBENCH_WEBHOOK_SECRET`) remain unchanged.
