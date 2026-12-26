# ADR-267: Untrimmed Control-Character Guards in Artifacts, Tenancy, and Deployer Health Paths

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/artifacts.ts`, `src/valdevra/tenancy.ts`, `src/valdevra/deployers.ts`, `packages/server/src/server.test.ts`, `packages/cli/src/cli.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

Following `ADR-266`, a repository-wide scan for remaining `trim()`-before-control-char regex checks across all non-test `.ts`/`.tsx` files in `src/valdevra/` confirmed that `cloudArtifacts.ts`, `integrations.ts`, `ai/models/resilience.ts`, and `ai/protocols/security.ts` already reject untrimmed control characters, while exposing three remaining bypasses:

1. **`assertSafeArtifactKey()` (`src/valdevra/artifacts.ts`)**: Called `String(rawKey ?? '').trim()` before testing `/[\x00-\x1f\x7f\\]/`, allowing keys with leading/trailing ASCII control characters such as `"artifact.bin\n"`, `"\rartifact.bin"`, or `"\tartifact.bin"`.
2. **`registerTenant()` (`src/valdevra/tenancy.ts`)**: Called `input.id?.trim()` before testing `/[\x00-\x1f\x7f\s/:\\]/`, allowing tenant IDs with leading/trailing ASCII control characters such as `"tnt_acme\n"`, `"\rtnt_acme"`, or `"\ttnt_acme"`.
3. **`sanitizeHealthPath()` (`src/valdevra/deployers.ts`)**: Called `String(raw).trim()` before testing `/[\u0000-\u001f\u007f"'`\\$\s?#]/`, allowing values like `"/readyz\n"` or `"\r/readyz"` instead of falling back to `'/api/health'`, and duplicated the control-char regex instead of importing `CONTROL_CHAR_RE`.

## Decision

1. **Validate untrimmed artifact keys (`src/valdevra/artifacts.ts`)**: Check `CONTROL_CHAR_RE.test(rawStr)` before calling `rawStr.trim()` in `assertSafeArtifactKey()`, keeping backslash and encoded-dot/slash/null checks on `trimmed`.
2. **Validate untrimmed tenant IDs (`src/valdevra/tenancy.ts`)**: Check `typeof input.id !== 'string' || CONTROL_CHAR_RE.test(input.id)` when `input.id !== undefined` before calling `input.id.trim()` in `registerTenant()`.
3. **Consolidate `CONTROL_CHAR_RE` in `deployers.ts` (`src/valdevra/deployers.ts`)**: Import `CONTROL_CHAR_RE` from `./htmlInternals.ts` and test untrimmed `rawStr` before calling `rawStr.trim()` in `sanitizeHealthPath()`, removing the duplicate inline control-char character class.
4. **Regression tests**:
   - Added `ADR-267` test in `packages/server/src/server.test.ts` verifying `createArtifactStore().save()` and `createTenantRegistry().registerTenant()` reject untrimmed control characters while preserving normal space trimming.
   - Added `ADR-267` test in `packages/cli/src/cli.test.ts` verifying `generateDeployBundle()` falls back to `'/api/health'` when `healthPath` contains untrimmed control characters.

## Consequences

- `assertSafeArtifactKey()`, `registerTenant()`, and `sanitizeHealthPath()` all fail closed on untrimmed ASCII control characters.
- Eliminated one more inline control-character regex in favor of the canonical `CONTROL_CHAR_RE` export from `src/valdevra/htmlInternals.ts`.
- Workspace tests advance from `433` to **`435`** (`409` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `257` to **`258`** (`snap-0002-adr-267`, `328` verified Markdown files). External/manual gates remain honestly open at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
