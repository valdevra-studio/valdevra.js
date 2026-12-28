# ADR-365: AI Invocation Context and Event Boundary Guards

- **Date**: 2026-12-28
- **Status**: Accepted (`VERIFIED` locally; hosted/external gates remain open)
- **Scope**: `src/valdevra/ai/context.ts`, `src/valdevra/ai/events.ts`, `packages/ai-core/src/ai-core.test.ts`

## Context

An audit of `src/valdevra/ai/context.ts` and `src/valdevra/ai/events.ts` identified boundary gaps outside `@valdevra/core` browser bundles:

1. `createScopedAiStateAccessor()`, `createInvocationContext()`, and `toCallbackContext()` accepted non-plain objects, blank identifiers, invalid `signal`/`grantedPermissions`/`metadata`, and non-string state keys without failing cleanly.
2. `createInvocationContext().metadata` used object spread without filtering `UNSAFE_KEYS`, and `spawnChild()` / `budget.recordUsage()` did not guard malformed inputs.
3. `createAiEvent()`, `isFinalResponseEvent()`, `extractEventText()`, and `mergeEventActions()` lacked plain-object guards for `input`, `event`, `actions`, `content`, `error`, and `metadata`, and `mergeEventActions()` spread `stateDelta`/`artifactDelta` without filtering `UNSAFE_KEYS`.

## Decision

1. Reused `isPlainObject()` and `setSafeOwn()` from `src/valdevra/runtimeInternals.ts` in both `context.ts` and `events.ts` (zero `@valdevra/core` browser bundle impact).
2. In `context.ts`, validated `options`, `appName`, `invocationId`, `agentName`, `initialState`, `metadata`, `signal`, `grantedPermissions` (filtering non-string/empty entries), `childAgentName`, `childOpts`, and `toCallbackContext()` inputs; guarded non-string state keys and `assertPermission()` arguments; ignored non-plain `recordUsage()` deltas; and copied `metadata` and delta keys via `setSafeOwn()`.
3. In `events.ts`, validated `createAiEvent()` inputs (`input`, `invocationId`, `author`, `kind`, `actions`, `error`, `metadata`), copied `actions`/`metadata` and merged `stateDelta`/`artifactDelta` via `copySafeRecord()` / `mergeSafeRecords()` (filtering `UNSAFE_KEYS`), and guarded `isFinalResponseEvent()`, `extractEventText()`, and `mergeEventActions()` against malformed/non-object event shapes.
4. Added a regression test in `packages/ai-core/src/ai-core.test.ts`.

## Verification & Impact

- Zero `@valdevra/core` or `@valdevra/valdevra` browser bundle gzip impact.
- Workspace unit tests advance to **`591`**, total ADRs advance to **`356`**, and verified Markdown documents advance to **`426`**.
- External/manual gates (`gitAvailable: false`, hosted Ubuntu CI, npm publish, `pnpm`, live AI providers, Dependabot activation, manual accessibility/cross-browser sweeps, and external soak tests) remain honestly open.
