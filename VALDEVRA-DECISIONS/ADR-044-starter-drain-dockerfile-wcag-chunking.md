# ADR-044: Starter Drain Readiness, Dockerfile Dev-Dependency Pruning, Structural WCAG Checks & Vite 8 Chunking

- **Status**: Accepted (`IMPLEMENTED` / `TESTED` / `VERIFIED`)
- **Date**: 2026-12-19
- **Phase**: Phase 49
- **Applies to**: `src/valdevra/{config,deployers,seoA11y,audit}.ts`, `vite.config.ts`, `scripts/{check-docs-examples,clean}.mjs`, `packages/{core,cli}/src/*.test.ts`, `src/valdevra/valdevra.test.ts`

## Context
Four starter, deployment, accessibility, and build/hygiene gaps remained after `ADR-043`:
1. **Starter Drain-Aware Readiness (`src/valdevra/config.ts`)**: CLI-generated `server.ts` exposed `/api/health` without `/livez` or `/readyz`, and the offline starter `attachGracefulShutdown()` helper omitted `isShuttingDown()`, preventing fail-closed `503` draining during shutdown.
2. **Container Image Dev-Dependency Pruning (`src/valdevra/deployers.ts`)**: Multi-stage `Dockerfile` builds copied `/app/node_modules` into the final `runner` image without pruning `devDependencies` (`typescript`, `@types/*`).
3. **Structural WCAG 2.1 Rules & Self-Audit Parity (`src/valdevra/{seoA11y,audit}.ts`)**: `auditAccessibilityHtml()` checked links, headings, and forms individually but did not flag broken in-page anchors (`A11Y_BROKEN_SKIP_LINK`), unmatched `<label for="...">` references (`A11Y_ORPHAN_LABEL_FOR`), full HTML documents missing a primary `<h1>` (`A11Y_MISSING_H1`), unlabeled interactive ARIA role elements (`A11Y_ROLE_INTERACTIVE_NAME`), or `<input type="image">` controls lacking alternative text (`A11Y_IMG_MISSING_ALT`); additionally, `audit.ts` did not directly exercise `computeContrastRatio()` or the `expect().toBeAccessible()` / `expect().toHaveValidSeo()` matchers.
4. **Vite 8 Chunk Optimization & Docs Scratch Isolation (`vite.config.ts`, `scripts/{check-docs-examples,clean}.mjs`)**: Production Vite 8 builds emitted a `511.60 kB` `valdevra` bundle triggering Rollup/Rolldown `> 500 kB` warnings, and interrupted docs checks could leave `.docs-example-*` files in `scripts/`.

## Decision
1. **Starter Drain Probes (`src/valdevra/config.ts`)**:
   - Return `isShuttingDown: () => closing` from `buildLocalCoreBundleSource()`'s `attachGracefulShutdown()`.
   - Update generated `server.ts` to capture `shutdownHandle`, expose `/livez` (`200` `no-store`) and `/readyz` (`200` ready / `503` draining `no-store`), and return `503` `{ ok: false, status: 'draining' }` from `/api/health` during shutdown.
2. **Container Dev-Dependency Pruning (`src/valdevra/deployers.ts`)**:
   - Execute `RUN npm run build && npm prune --omit=dev` in the multi-stage `Dockerfile` builder and reflect it in `createDeploymentPlan()`'s `Container Secret & Layer Hygiene` check.
3. **Additional WCAG 2.1 Checks & Audit Matchers (`src/valdevra/{seoA11y,audit}.ts`)**:
   - Extend `auditAccessibilityHtml()` (`@valdevra/core/seo` `36.66 KB` min / `11.40 KB` gz; `@valdevra/core` root `432.91 KB` min / `137.83 KB` gz) with `A11Y_BROKEN_SKIP_LINK`, `A11Y_ORPHAN_LABEL_FOR`, `A11Y_MISSING_H1`, `A11Y_ROLE_INTERACTIVE_NAME`, and `<input type="image">` `A11Y_IMG_MISSING_ALT` coverage while keeping shared inner-HTML extraction compact.
   - Verify `computeContrastRatio()`, `expect().toBeAccessible()`, and `expect({ meta }).toHaveValidSeo()` inside `audit.ts`'s `styles-i18n-seo-a11y` check.
4. **Vite 8 Chunk Groups & Docs Temp Isolation (`vite.config.ts`, `scripts/`)**:
   - Configure `build.rolldownOptions.output.codeSplitting.groups` (`valdevra-ai`, `valdevra-cli`, `valdevra-audit`, `valdevra-web`) so the largest JS chunk stays at `440.82 kB` (entry) / `429.11 kB` (audit) with zero `> 500 kB` warnings.
   - Isolate `check-docs-examples.mjs` files inside a per-run `.docs-tmp-*` folder with `SIGINT`/`SIGTERM` cleanup hooks and sweep stale `.docs-*` entries in both `check-docs-examples.mjs` and `clean.mjs`.

## Consequences
- Generated starter servers integrate cleanly with container readiness/liveness probes and drain `503` responses without extra runtime packages.
- Generated container images strip TypeScript/type devDependencies before copying `node_modules` into the non-root runner stage.
- Production Vite builds produce balanced chunks below `500 kB` and automated docs verification never leaves stray temporary files behind.
