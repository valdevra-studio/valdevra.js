# Valdevra.js (`VWF`) — Dependency Map

**Last synchronized:** `2026-12-25` (`ADR-249`)

## Package Dependency DAG (Acyclic)

```text
@valdevra/types (0 deps)
  └── @valdevra/core (0 external runtime deps, 0 node:*, 0 react)
        ├── @valdevra/ai-core
        │     ├── @valdevra/ai-models
        │     ├── @valdevra/ai-agents
        │     ├── @valdevra/ai-memory
        │     ├── @valdevra/ai-protocols
        │     └── @valdevra/ai-evals
        ├── @valdevra/react (optional peer: react, react-dom)
        └── @valdevra/server (optional peers: express, ws)
              └── @valdevra/cli (peer: @valdevra/core, @valdevra/server)
```

## Internal Core Guarantees

- `src/valdevra/htmlInternals.ts` and `src/valdevra/runtimeInternals.ts` have **zero** framework imports and are shared leaf utilities across core and server modules.
- `src/valdevra/streaming.ts` no longer imports from `src/valdevra/ssr.ts` (`ADR-223`); both consume `htmlInternals.ts` directly.
- `valdevra lint` enforces **zero** circular dependencies (`cycles=0` across `186` files).
- Web-only packages (`core`, `react`, `server`, `cli`) carry **zero** dependencies on `@valdevra/ai-*`.
