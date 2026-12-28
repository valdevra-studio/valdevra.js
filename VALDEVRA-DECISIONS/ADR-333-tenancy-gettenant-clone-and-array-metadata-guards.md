# ADR-333: Defensive Cloning in `tenancy.getTenant()` & Array Metadata Guards

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact (`tenancy.ts` and `artifacts.ts` ship via `@valdevra/server`)

## Context

An audit of `src/valdevra/tenancy.ts` and `src/valdevra/artifacts.ts` uncovered two concrete state-isolation and metadata-sanitization gaps:

1. `createTenantRegistry().getTenant()` returned the internal mutable `TenantRecord` directly from `byId`, whereas `registerTenant()`, `setStatus()`, and `listTenants()` all returned defensive clones via `cloneTenantRecord()`. A caller mutating the returned object could silently alter tenant `status`, `quotas`, `allowedRegions`, or `metadata` and bypass suspension or quota enforcement.
2. Both `sanitizeTenantMetadata()` (`tenancy.ts`) and `sanitizeArtifactMetadata()` (`artifacts.ts`) checked `typeof input !== 'object'` without `!Array.isArray(input)`, allowing array metadata inputs to copy numeric keys (`"0"`, `"1"`, ...) into persisted metadata maps.

## Decision

1. Split internal `getTenantRecord()` lookup (used by `setStatus()`, `checkAndConsumeRequestQuota()`, `recordStorageDelta()`, and `getUsage()`) from the exported `getTenant()`, which now returns `found ? cloneTenantRecord(found) : null`.
2. Add `!Array.isArray(...)` guards to both `sanitizeTenantMetadata()` and `sanitizeArtifactMetadata()`.

## Verification

- Added 1 regression test in `packages/server/src/server.test.ts`.
- Verified `556` workspace tests (`525` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `324` ADR files, and `394` Markdown docs.
- External/manual release gates remain honestly open (`gitAvailable: false`, `pnpm` not installed locally, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
