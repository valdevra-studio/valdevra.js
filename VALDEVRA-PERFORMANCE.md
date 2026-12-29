# Valdevra.js (`VWF`) — Performance Engineering

**Last synchronized:** `2026-12-29` (`ADR-381`)  
Recorded benchmark baselines and methodology live in [docs/PERFORMANCE.md](./docs/PERFORMANCE.md).

## Enforced Budgets & Optimizations

- **Browser ESM bundle budgets:** Checked on every `npm run test:compatibility` run (`@valdevra/core` root `<= 153,600 B` gzip — currently `153,595 B` gzip -9 / `453,186 B` minified — zero `node:*` imports across all browser bundles).
- **Shared-chunk modularity:** `21` `@valdevra/core/*` subpaths with `"sideEffects": false` for aggressive tree-shaking.
- **Production Vite entry ceiling:** `test:production-server` enforces a `<= 500,000 B` initial entry ceiling via route splitting and `codeSplitting.groups`.
- **Shared internal dedup:** `htmlInternals.ts` (`escapeJsonForScript`, `isSafeCspNonce`, `safeNonceAttr`, `HTML_COMMENT_RE`, `scanTagEnd`, `UNSAFE_KEYS`, `CONTROL_CHAR_RE`) and `runtimeInternals.ts` eliminate duplicate helpers and hot-path `Set` allocations (`ADR-197`, `ADR-219`, `ADR-222`, `ADR-223`).
- **Runtime optimizations:** Push-pull zero-glitch signals DAG with early cutoff, keyed LIS reconciliation in `@valdevra/core/view`, single-flight ISR revalidation, bounded LRU caches, and benchmark warmup stabilization (`valdevra bench --warmup --budget-ms`).

## Open Performance Gates

- Persistent database load benchmarks and multi-hour soak endurance testing with explicit SLA targets.
