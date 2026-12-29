# Valdevra.js (`VWF`) — Stability & Lifecycle Guarantees

**Last synchronized:** `2026-12-29` (`ADR-381`)

## Reliability & Lifecycle Guarantees

- **Teardown & rollback:** Application, module, plugin, container, and resource cleanup continue after individual failures and report aggregated errors; startup rollback runs teardown hooks for attempted initializations.
- **Drain-aware shutdown:** New request scopes are rejected once stopping begins; server starters expose `/livez`, `/readyz`, and drain-aware `503` responses with clean `SIGTERM` exit code `0` verified by `test:production-server`.
- **Cancellation & timer safety:** `AbortSignal` flows through routing, data loaders, actions, streaming SSR, RSC Flight, MCP/A2A tools, jobs, and health probes; timers are clamped to `<= 2_147_483_647 ms`; `createRenderScheduler().clear()` cancels pending `frame`/`idle` timers cleanly while keeping the scheduler reusable (`ADR-222`).
- **DAG & prototype isolation:** Ancestor-stack cycle tracking across serializer/diff/inspector helpers (`ADR-128`–`ADR-130`), own-property lookups, and fail-closed JSON depth guards prevent silent hangs or prototype corruption.
- **Reproducible builds & API stability:** Deterministic `npm run pack:check` tarball checks, semantic versioning across unified `valdevra` and all `11` private internal `@valdevra/*` workspaces, and `VALDEVRA-DECISIONS/` ADR tracking (`ADR-013`–`ADR-381`, `372` ADR files).

## Open Stability Gates

- Multi-hour soak/endurance tests and persistent external database failover verification.
