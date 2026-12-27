# ADR-297: Storage `toSafeIso` Bounds, JSON Cycle Guards, and AI `setOwn` Consolidation

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `LIGHTWEIGHT`, `PERFORMANCE`, `SECURE`, `STABILITY`, `COMPATIBLE`

## Context

Following `ADR-296`, a targeted audit of `src/valdevra/storage.ts` and `src/valdevra/ai/` uncovered three remaining consistency and boundary-hardening gaps:

1. **`storage.ts` date bounds & JSON cycles:** `readSidecarMeta()` computed `new Date(Number.isFinite(st.mtimeMs) ? st.mtimeMs : Date.now()).toISOString()`, which throws `RangeError: Invalid time value` if a filesystem reports a finite timestamp outside `±8,640,000,000,000,000` ms, causing valid files without sidecar metadata to be skipped as `null`. The same module also duplicated the `8_640_000_000_000_000` check twice instead of reusing `runtimeInternals.ts:toSafeIso()`, defined a duplicate `defineSafeProp()` wrapper instead of reusing `setOwn`, and lacked a `WeakSet` cycle guard in `sanitizeStorageJson()`.
2. **`ai/evals/eval.ts` cycle guard:** `sanitizeJudgeJson()` relied solely on `depth > 16` instead of rejecting circular references explicitly via a `WeakSet` (matching `sanitizeModelJson()` and `sanitizeArtifactJson()`).
3. **Duplicate raw `Object.defineProperty` blocks in AI modules:** `10` additional prototype-safe property descriptor blocks remained duplicated across `src/valdevra/ai/models/sse.ts` (`1`), `src/valdevra/ai/evals/guardrails.ts` (`1`), `src/valdevra/ai/evals/eval.ts` (`3`), `src/valdevra/ai/protocols/openapi.ts` (`4`), and `src/valdevra/ai/protocols/mcp.ts` (`1`).

## Decision

1. **`src/valdevra/storage.ts`:**
   - Replace duplicate `defineSafeProp()` with `setOwn as defineSafeProp` from `./runtimeInternals.ts`.
   - Reuse `toSafeIso()` for `st.mtimeMs` (`toSafeIso(st.mtimeMs) ?? new Date().toISOString()`) and both TTL expiration calculations (`expiresAt`), removing raw `8_640_000_000_000_000` literals.
   - Add a `WeakSet<object>` cycle guard (throwing `RangeError('Circular reference detected in storage JSON')`) to `sanitizeStorageJson()` while preserving shared non-circular DAG references.
2. **`src/valdevra/ai/evals/eval.ts`:**
   - Add a `WeakSet<object>` cycle guard (throwing `RangeError('Circular reference detected in judge JSON')`) to `sanitizeJudgeJson()`.
   - Replace all `3` raw `Object.defineProperty` blocks with `setOwn`.
3. **`src/valdevra/ai/{models/sse,evals/guardrails,protocols/openapi,protocols/mcp}.ts`:**
   - Replace all `7` remaining raw `Object.defineProperty` blocks (`sse.ts` ×1, `guardrails.ts` ×1, `openapi.ts` ×4, `mcp.ts` ×1) with `setOwn` from `../../runtimeInternals.ts`, keeping explicit `UNSAFE_*_KEYS` filtering intact so empty-string JSON keys retain existing behavior.

Total duplicate raw `Object.defineProperty` blocks removed: **`11`** (`storage.ts` ×1, `sse.ts` ×1, `guardrails.ts` ×1, `eval.ts` ×3, `openapi.ts` ×4, `mcp.ts` ×1).

## Verification

- Added regression test in `packages/server/src/server.test.ts` enforcing zero duplicate `defineSafeProp`, zero raw `8_640_000_000_000_000` literals, `toSafeIso(st.mtimeMs)`, cycle-guard messaging in `storage.ts`, and boundary assertions on `toSafeIso()`.
- Added regression test in `packages/ai-protocols/src/ai-protocols.test.ts` enforcing zero raw `Object.defineProperty(` and `setOwn(` reuse across `sse.ts`, `guardrails.ts`, `eval.ts`, `openapi.ts`, and `mcp.ts`, plus the `eval.ts` cycle-guard message.
- Workspace suite grows to **`487`** tests (`458` core/server/packages + `24` react + `5` unified `@valdevra/valdevra`), **`288`** ADRs, and **`358`** Markdown docs.
