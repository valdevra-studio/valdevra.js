# Valdevra.js (`VWF`) — Implementation Quality Gates

**Last synchronized:** `2026-12-26` (`ADR-251`)

No feature may be marked `VERIFIED` based on file existence or compilation alone. Every change must pass the applicable gates below:

1. **Strict TypeScript:** `npm run typecheck:strict` (`0` errors across all `12` workspaces + `tsconfig.packages.json`).
2. **Declaration Integrity:** `npm run check:declarations` (`.d.ts` completeness across all packages).
3. **Root & Workspace Tests:** `npm test` and `npm run test:workspaces` (`0` failures across root, `valdevra`, `types`, `core`, `ai-*`, `server`, `react`, `cli`).
4. **Compatibility & Budgets:** `npm run test:compatibility` (browser ESM isolation across internal packages and `@valdevra/valdevra`, `0` `node:*` imports, `0` `@valdevra/*` leaks, minified & gzip budgets incl. `@valdevra/core <= 153,600 B` gzip).
5. **Package Distribution:** `npm run pack:check` (`@valdevra/valdevra` standalone tarball + `11` internal workspace tarballs, `0` external runtime deps, `0` `workspace:` leaks, isolated consumer install).
6. **Production Build & Smoke:** `npm run build` (`vite build` + `build:server`, entry `<= 500 kB`) and `npm run test:production-server` (loopback HTTP, headers, probes, SSR, GraphQL, RSC, OpenAPI, WS↔SSE).
7. **Docs & Workflow Integrity:** `npm run docs:check` (links, anchors, shell refs, TS/TSX examples, live walkthroughs) and `npm run workflows:check` (`9/9`).
8. **CLI Static Gates:** `valdevra doctor`, `valdevra lint`, `valdevra audit a11y --strict`, `valdevra audit seo --strict`, `valdevra audit security --strict` (`100/100`, `0` errors, `0` warnings, `0` cycles).
