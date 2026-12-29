# Valdevra.js (`VWF`) — Testing Strategy & Infrastructure

**Last synchronized:** `2026-12-29` (`ADR-381`)

## Built-in Testing Modules

- `@valdevra/core/testing`: `expect()` (`.not`, `.resolves`, `.rejects`, `toBeAccessible()`, `toHaveValidSeo()`), `createSpy()`/`spyOn()`, `createFakeClock()`, `createSnapshotStore()`, `createTestFixture()`, `describe`/hooks/timeouts, zero-jsdom `renderTestView()`.
- `@valdevra/server`: `createTestHttpClient()` for full Request/Response route and middleware testing.
- `scripts/test-production-server.mjs`: End-to-end loopback HTTP smoke test covering HTML, immutable assets (16 concurrent + 404 guard), security headers, probes, metrics, GraphQL bounds, RSC `actionId` guard, OpenAPI 3.1, and live WebSocket ↔ SSE pub-sub.

## Verification Suites

- **Root suite:** `npm test` (core kernel, lifecycle rollback, security, benchmarks, sandbox, DAG logs, signals, DI).
- **Workspace suites:** `npm run test:workspaces` (`12` suites: `valdevra` plus private internal `types`, `core`, `ai-core`, `ai-models`, `ai-agents`, `ai-memory`, `ai-protocols`, `ai-evals`, `server`, `react`, `cli`). All `12` suites also pass under Bun `1.4.5` via `valdevra test` (`ADR-380`).
- **Compatibility & packing:** `npm run test:compatibility` and `npm run pack:check`.
- **Docs & CI workflows:** `npm run docs:check` and `npm run workflows:check`.

## Open Testing Gaps

- Screen-reader / assistive-technology manual testing and automated browser AXE sweeps across all modals.
- Live integration suites against external DB/Redis/S3/OIDC infrastructure.
- Multi-hour soak/endurance tests and GitHub-hosted Ubuntu CI matrix runs.
