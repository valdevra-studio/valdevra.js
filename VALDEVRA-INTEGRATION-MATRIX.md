# Valdevra.js (`VWF`) — Cross-Subsystem Integration Matrix

**Last synchronized:** `2026-12-25` (`ADR-244`)  
**Scope:** End-to-end execution pipelines (`INT-E2E-01`–`INT-E2E-08`) plus the 12 standardized integration manifests (`STANDARD_INTEGRATION_MANIFESTS`).

## 1. End-to-End Subsystem Integration Matrix

| Workflow ID | Cross-Subsystem Chain | Domains Covered | Status | Verification Evidence | Open External / Environment Gaps |
| --- | --- | --- | --- | --- | --- |
| `INT-E2E-01` | Component → Reactivity → Rendering → DOM | `DOM-05`, `DOM-06`, `DOM-07` | `VERIFIED` | `packages/core/src/core.test.ts`, Chromium SVG/island suite | None locally; cross-browser Firefox/WebKit CI remains open |
| `INT-E2E-02` | Component → SSR → HTML → Hydration | `DOM-05`, `DOM-06`, `DOM-12` | `VERIFIED` | `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`, `scripts/test-production-server.mjs` | None locally |
| `INT-E2E-03` | Route → Loader → Database → Cache → Response | `DOM-10`, `DOM-13`, `DOM-16`, `DOM-19`, `DOM-11` | `VERIFIED` | `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts` | Live external managed DB soak test open |
| `INT-E2E-04` | Form → Validation → Server Action → AuthZ → Mutation | `DOM-15`, `DOM-13`, `DOM-17`, `DOM-18` | `VERIFIED` | `packages/core/src/core.test.ts`, `packages/react/src/react.test.tsx`, `packages/server/src/server.test.ts` | None locally |
| `INT-E2E-05` | AI Agent → Model → Tool → Approval → Execution → Telemetry | `DOM-37`, `DOM-28`, `DOM-18` | `PARTIAL` | `packages/ai-agents/src/ai-agents.test.ts`, `src/valdevra/aiServerRuntime.test.ts` | Live OpenAI/Anthropic/Gemini/Ollama API calls require caller keys |
| `INT-E2E-06` | Integration Registry → Vault → Provider Adapter → Health Check | `DOM-38`, `DOM-27`, `DOM-18`, `DOM-28` | `PARTIAL` | `packages/core/src/core.test.ts`, `/api/valdevra/integrations/*`, `IntegrationsPanel` | Live external provider roundtrips require external credentials |
| `INT-E2E-07` | Compiler → Bundler → Manifest → Runtime | `DOM-08`, `DOM-09`, `DOM-04`, `DOM-20` | `VERIFIED` | `packages/core/src/core.test.ts`, `scripts/test-compatibility.mjs`, `scripts/test-production-server.mjs` | None locally |
| `INT-E2E-08` | CLI → Configuration → Build → Preview → Deployment | `DOM-29`, `DOM-27`, `DOM-09`, `DOM-30`, `DOM-35` | `PARTIAL` | `packages/cli/src/cli.test.ts`, `scripts/verify-pack.mjs`, `scripts/check-docs.test.mjs` | Hosted Ubuntu CI matrix & live edge platform pushes open |

## 2. Standardized Integration Manifests (12 Providers — `src/valdevra/integrations.ts`)

| Category | Provider IDs | Secret Storage | SSRF & Lifecycle Guarantees |
| --- | --- | --- | --- |
| **Database (`3`)** | `postgres:primary`, `mysql:primary`, `sqlite:local` | AES-256-GCM in-vault (`createEncryptedSecretStore`) | Zero backend `process.env` reads (`ADR-221`), connection cleanup on shutdown |
| **Cache (`2`)** | `redis:cache`, `memcached:cache` | AES-256-GCM encrypted store | Rotation/revocation + project/env scoping |
| **Storage (`2`)** | `s3:artifacts`, `gcs:artifacts` | Encrypted key/token slots | Private IP/redirect SSRF blocking via `validateOutboundUrl` |
| **Identity (`2`)** | `oauth2:oidc`, `saml:sso` | Encrypted client secret / cert slots | Control-char & authority validation (`ADR-233`, `ADR-236`) |
| **AI (`1`)** | `ai:model-gateway` | Caller-owned encrypted secret vault | Strict redirect blocking & URL hardening (`ADR-234`) |
| **External HTTP (`1`)** | `api:external` | Vault-injected header/bearer auth | SSRF DNS-rebinding & allowlist host policy (`api-proxy`) |
| **Telemetry (`1`)** | `otel:collector` | Vault OTLP header/token slot | OTLP JSON & Prometheus collector adapters |
