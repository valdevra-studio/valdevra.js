# ADR-268: Sandbox Unified `@valdevra/valdevra` Imports & Studio PRO Analytics Layout

- **Date:** 2026-12-26
- **Status:** Accepted & Verified (Local Workspace)
- **Domain Scope:** `DOM-02` (Monorepo & Package Infrastructure), `DOM-28` (Observability, Telemetry & Analytics), `DOM-32` (TypeScript & Developer Experience), `DOM-36` (Documentation & Developer Ecosystem)

## Context

1. Live headless Chromium verification of the running Studio app (`http://localhost:3000`) uncovered a real layout defect in the **PRO Analytics** tab: because both Studio split panes were fixed at `lg:col-span-7` / `lg:col-span-5` and `lg:h-[528px]`, the narrow right-hand card sliced the wrapped `E2E Matrix (8)` button across the bottom edge and pushed the entire Domain Maturity Matrix table below the fold.
2. Inspection of `src/valdevra/sandbox.ts` revealed a functional defect for unified `@valdevra/valdevra` consumers: `stripImportsForSandbox()` omitted `valdevra` from its `@valdevra/...` package alternation and only allowed a single subpath segment (`(?:\/[a-z0-9-]+)?`), causing pasted imports such as `import { signal } from '@valdevra/valdevra'` or nested subpaths (`@valdevra/valdevra/ai/agents`, `@valdevra/valdevra/server/adapters`) to fail at runtime in Studio. In addition, all 12 `STUDIO_PRESETS` and public subtitles in `StudioView`, `ModulesView`, and `OverviewView` card 25 still referenced the private `@valdevra/core` workspace name.
3. The Overview hero eyebrow paragraph used `tracking-tight` on `13px` text, slightly cramping word spacing on desktop and mobile.

## Decision

1. **Sandbox unified import parity (`src/valdevra/sandbox.ts`):**
   - Extended `stripImportsForSandbox()` to match `valdevra` and up to two subpath segments (`(?:\/[a-z0-9-]+){0,2}`), preserving full backward compatibility for legacy `@valdevra/core` snippets while keeping non-Valdevra imports unstripped.
   - Migrated all 12 `STUDIO_PRESETS` imports to `@valdevra/valdevra` (and matching exported subpaths `./view`, `./form`, `./compiler`, `./validator`, `./styles`, `./i18n`, `./security`, `./store`).
2. **Public UI package naming parity (`StudioView.tsx`, `ModulesView.tsx`, `OverviewView.tsx`):**
   - Updated public-facing subtitles/badges in `StudioView`, `ModulesView`, and `OverviewView` card 25 from `@valdevra/core` to `@valdevra/valdevra`.
3. **Studio PRO Analytics layout & Overview eyebrow polish (`StudioView.tsx`, `AnalyticsPanel.tsx`, `OverviewView.tsx`):**
   - Expanded the split layout to `lg:col-span-6` / `lg:col-span-6` and `lg:h-[700px]` when the `PRO Analytics` tab is active.
   - Compacted the analytics header, KPI cards, and toolbar, switched section tabs to a single unclipped horizontal row (`vwf-scrollbar flex-nowrap`), and added `pr-1 whitespace-nowrap` to the Domain Maturity Matrix `Level` column.
   - Updated the Overview hero eyebrow line from `tracking-tight` to `tracking-normal`.
4. **Regression coverage (`packages/valdevra/src/valdevra.test.ts`):**
   - Added a unit test asserting all 12 `STUDIO_PRESETS` import from `@valdevra/valdevra` (zero `@valdevra/core` references), `executeValdevraSnippet()` strips root/subpath/nested `@valdevra/valdevra` imports, `@valdevra/core` remains supported for backward compatibility, and arbitrary `node:fs` imports are rejected.

## Consequences

- Copy-pasting documentation or README `@valdevra/valdevra` snippets (including nested `./ai/*` and `./server/adapters` subpaths) executes cleanly in Pro Studio.
- Studio PRO Analytics renders all 5 section buttons on a single unclipped row with live `snap-0002-adr-268` metrics and Domain Maturity Matrix rows visible above the fold, and zero horizontal overflow on desktop (`1440x900`) and mobile (`390x844`).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
