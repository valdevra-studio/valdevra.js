# ADR-039: Integrated Accessibility Matchers, Probe Drain Readiness & Single-Row Mobile Navigation

- **Status**: Accepted (`IMPLEMENTED` / `TESTED` / `VERIFIED`)
- **Date**: 2026-12-18
- **Phase**: Phase 44
- **Applies to**: `@valdevra/core/testing`, `@valdevra/core/seo`, `@valdevra/types`, `server.ts`, `src/components/TopBar.tsx`, `scripts/test-production-server.mjs`, `packages/react/src/react.test.tsx`

## Context
Following the DI, governance, and runtime kernel hardening in `ADR-038`, three cross-cutting gaps remained in testing ergonomics, production probe drain safety, and mobile header navigation:
1. **`@valdevra/core/testing` & `@valdevra/core/seo` (Categories 29 & 31)**: While `auditAccessibilityHtml()` existed in `src/valdevra/seoA11y.ts` and component rendering existed in `src/valdevra/testing.ts`, developers lacked an integrated `expect(...).toBeAccessible()` matcher inside `@valdevra/core/testing` (including `.not` and `.resolves` forms), and `auditAccessibilityHtml()` did not yet flag unlabeled `<dialog>`/`role="dialog"` containers, missing `<table>` captions/`aria-label`s, or missing `<th scope>` associations.
2. **Production Probes & Graceful Shutdown (`server.ts`, Categories 9 & 33)**: `deployers.ts` emitted `HEALTHCHECK` and Fly probe checks targeting `/api/health`, while `server.ts` exposed `/api/valdevra/health` without dedicated liveness (`/livez`, `/api/valdevra/live`) vs fail-closed draining readiness (`/readyz`, `/api/valdevra/ready`, `/api/health`) endpoints tied to `attachGracefulShutdown().isShuttingDown()`.
3. **Mobile Header Height & Accessibility (`src/components/TopBar.tsx`, Category 31)**: On viewports under `768px`, `TopBar` rendered a second sticky navigation row with `36px` links, increasing sticky chrome height and creating duplicate DOM `<nav>` control clutter.

## Decision
1. **Integrated Accessibility Matchers & Table/Dialog WCAG Rules**:
   - Extend `auditAccessibilityHtml()` in `src/valdevra/seoA11y.ts` (`@valdevra/core/seo`, `23.87 KB` min / `8.11 KB` gz) with `A11Y_DIALOG_NAME` (WCAG `4.1.2`), `A11Y_TABLE_NAME` (WCAG `1.3.1`, ignoring `role="presentation"`/`"none"`), and `A11Y_TH_SCOPE` (WCAG `1.3.1`).
   - Add `ExpectAccessibleOptions` (`allowWarnings`, `ignoreCodes`, `minScore`) and `expect(...).toBeAccessible()` (sync, `.not`, and `.resolves`) inside `src/valdevra/testing.ts` (`@valdevra/core/testing`, `66.27 KB` min / `22.46 KB` gz, `0` external / `0` `node:*` imports) accepting raw HTML strings, `renderViewToString()` outputs, and `renderTestView()` handles, with `ExpectAccessibleOptions` re-exported from `@valdevra/types`.
2. **Production Liveness/Readiness & Shutdown Drain Gate (`server.ts`, `scripts/test-production-server.mjs`)**:
   - Wire `attachGracefulShutdown()`'s `isShuttingDown()` predicate directly into a critical `drain-readiness` health check and mount `/livez`, `/api/valdevra/live`, `/readyz`, `/api/valdevra/ready`, and `/api/health` (`cache-control: no-store`, `503` fail-closed on drain or unhealthy critical checks) before static/Vite handlers, and validate all liveness and readiness paths inside `scripts/test-production-server.mjs`.
3. **Single-Row Accessible Mobile Header (`src/components/TopBar.tsx`)**:
   - Collapse `TopBar` to a single sticky row on mobile (`56px` height) featuring an accessible `44x44px` menu toggle button (`aria-expanded`, `aria-controls="mobile-nav-drawer"`, `aria-label`) opening a collapsible `<nav id="mobile-nav-drawer" aria-label="Mobile navigation">` with `44px` touch targets, `Escape`-key dismissal returning focus to the toggle, and auto-close on navigation.

## Consequences
- Applications using `@valdevra/core/testing` can assert HTML, SSR, and mounted View accessibility directly via `expect(...).toBeAccessible()` with zero additional dependencies.
- Production server deployments expose standard liveness and drain-aware readiness probes aligned with generated Docker and Fly deployer health checks.
- Mobile viewports maintain compact single-row header chrome with `>= 44px` touch targets and keyboard-recoverable navigation without sacrificing accessibility (`100/100` across all 21 audited Studio views).
