# ADR-130: React Inspector, LLM Agent & Cache Key DAG Serialization Safety

## Status
Accepted

## Context
A repository-wide sweep for flat `WeakSet` cycle guards inside `JSON.stringify` replacers found the final two occurrences following `ADR-128` (`sandbox.ts`) and `ADR-129` (`env.ts`):
1. `safeInspectorJson()` in `src/valdevra/react.tsx` used a flat `WeakSet<object>` without popping completed branches, causing `AiExecutionInspector` to falsely label shared non-cyclic references as `"[Circular]"` and serialize `Error` objects as `"{}"`.
2. `safeStringifyStateValue()` in `src/valdevra/ai/agents/llmAgent.ts` used a flat `WeakSet<object>` without popping completed branches, causing `{stateKey}` instruction interpolation to inject `"[Circular]"` instead of real values into model prompts for shared non-cyclic objects and `"{}"` for `Error` values.
3. `canonicalSerializePart()` in `src/valdevra/store.ts` deleted visited nodes from `seen` outside a `finally` block, risking stale cycle markers if a throwing getter interrupted traversal.

## Decision
1. **Ancestor-stack cycle tracking & `Error` formatting**: Updated `safeInspectorJson()` (`react.tsx`) and `safeStringifyStateValue()` (`llmAgent.ts`) to pop an ancestor stack back to `this` inside their `JSON.stringify` replacers and format `Error` instances as `{ name, message }`, preserving existing `BigInt` formatting and true-cycle `"[Circular]"` markers.
2. **Fail-safe cache-key unwinding**: Wrapped array and object `seen.delete(part)` calls in `canonicalSerializePart()` (`store.ts`) inside `finally` blocks.

## Consequences
- Every `JSON.stringify` cycle guard across the Valdevra codebase (`sandbox.ts`, `env.ts`, `react.tsx`, `llmAgent.ts`) now accurately distinguishes shared DAG references from true cycles and renders `Error` values cleanly.
- `canonicalSerializePart()` cleanly unwinds traversal state even if a property getter throws.

## Verification
- Added `ADR-130` regression tests in `packages/react/src/react.test.tsx` and `packages/ai-agents/src/ai-agents.test.ts`.
- Verified with `test:workspaces`, `test:compatibility`, `docs:check`, `workflows:check`, CLI `lint`/`audit --strict`/`doctor`, `pack:check`, `compile_applet`, and `lint_applet`.
