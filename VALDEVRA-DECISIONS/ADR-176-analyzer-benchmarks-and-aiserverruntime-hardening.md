# ADR-176: Analyzer, Benchmarks & AI Server Runtime Hardening

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Scope**: `src/valdevra/analyzer.ts`, `src/valdevra/benchmarks.ts`, `src/valdevra/aiServerRuntime.ts`, `packages/server/src/server.test.ts`

## Context
A production audit across bundle analysis, benchmark budget evaluation, and the server-side AI platform identified concrete correctness and robustness issues:

1. **`src/valdevra/analyzer.ts`**:
   - Duplicate module names were silently collapsed in the graph `Map` while still counted separately in report totals and module arrays.
   - `analyzeBundle()` used `queue.shift()` (`O(n²)`) for BFS reachability traversal, assigned a `24` byte gzip floor to completely empty (`0` byte) modules, and returned uncloned caller `imports` arrays.

2. **`src/valdevra/benchmarks.ts`**:
   - `evaluateBenchmarkBudgets()` did not fail closed on `NaN`, `Infinity`, or negative `elapsedMs` / `opsPerSec` metrics (`NaN > limit` and `NaN < minOps` both evaluated `false`), and a single `NaN` `elapsedMs` poisoned `totalElapsedMs`.
   - Negative budget thresholds were not ignored/guarded.

3. **`src/valdevra/aiServerRuntime.ts`**:
   - `extractTextParts()` did not verify `typeof p.text === 'string'` at runtime.
   - Coordinator tool-result formatting called unguarded `JSON.stringify(toolResultPart.output)`.
   - `runTurn()` accepted empty, whitespace-only, non-string, or unboundedly large prompt messages, and `approveTurn()` did not validate non-empty `sessionId` / `ticketId` strings or require strictly `approved === true` for HITL rollout approval.

## Decision
Apply targeted, backwards-compatible hardening across all three modules:
- **`analyzer.ts`**: deduplicate modules by `name` (latest wins, keeping graph and metrics 1:1), traverse reachability with an index-based BFS cursor (`O(V + E)`), emit `gzipEstimateBytes: 0` for `0`-byte minified modules, and clone each module's `imports` array.
- **`benchmarks.ts`**: accumulate only finite non-negative `elapsedMs` values into `totalElapsedMs`, guard budget limits with `>= 0`, and fail closed with explicit violations whenever `elapsedMs` or `opsPerSec` is non-finite (or `elapsedMs < 0`).
- **`aiServerRuntime.ts`**: guard `extractTextParts()` for string text, wrap tool output formatting with `safeJsonForSummary()`, enforce non-empty/bounded (`16_384` char) prompt validation in `runTurn()`, validate non-empty `sessionId`/`ticketId` in `approveTurn()`, and require strict `input.approved === true` before treating a HITL decision as approved.

## Verification
- Regression coverage added in `packages/server/src/server.test.ts` (`ADR-176`).
- Verified across full package builds, strict typecheck, lint, declaration check, unit/workspace/compatibility tests, packaging, production server smoke test, docs/workflows checks, and CLI strict audits.
