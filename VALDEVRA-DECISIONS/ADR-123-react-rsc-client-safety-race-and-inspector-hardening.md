# ADR-123: `@valdevra/react` & RSC Client Flight Safety, Race Fencing & Inspector Resilience

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/rscClient.tsx`, `src/valdevra/react.tsx`, `packages/react/src/react.test.tsx`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`

## Context

An enterprise audit of the React adapter and browser-safe RSC Flight client (`src/valdevra/react.tsx`, `src/valdevra/rscClient.tsx`) surfaced six real security and reliability defects:

1. **Unvalidated `M`/`S`/`E` Flight frame payloads**: `parseRscFlightLine()` accepted `1:Enull`, `2:M"bad"`, and `3:S123`, letting malformed frames crash `reconstructFlightNode()` with `TypeError` on `.message` or `.id`.
2. **Case-sensitive intrinsic prop filtering & missing `style`/`ref`/backslash guards**: `UNSAFE_INTRINSIC_PROPS` checked case-sensitively, `isSafeFlightUrl()` allowed `/\`/`\` prefixes, non-object `style` strings could crash React, and non-string/non-number element keys were passed through unchecked.
3. **Depth-overflow unsanitized object leak & missing cycle guards**: Both `sanitizeFlightJson()` and `sanitizeSsrJson()` returned raw objects once depth exceeded the limit instead of dropping/nulling, and lacked `WeakSet` cycle guards; `callRscAction()` did not sanitize JSON responses or reject control characters in `actionId`.
4. **Overlapping run/approval race in `useAiAgentRun()`**: `run()` reset a shared `cancelledRef` boolean and `approve()` performed no post-`await` cancellation check, allowing stale async runs or cancelled approvals to overwrite newer state.
5. **Render-phase crashes in `AiExecutionInspector` on `BigInt`/cyclic payloads**: Four raw `JSON.stringify()` calls (`toolCall.args`, `toolResult.output`, `pendingApproval.args`, and session `state`) threw synchronously during render.
6. **Opaque `ValdevraIsland` serialization throw**: Unserializable island props surfaced a raw JSON error without identifying the island name.

## Decision

1. Validate `M`/`S`/`E` frame shapes strictly in `parseRscFlightLine()` (non-null plain objects with string `id`/`name` or `message`, string `S` symbols).
2. Normalize `UNSAFE_INTRINSIC_PROPS` lookups to lowercase, reject `/\`/`\` prefixes in `isSafeFlightUrl()`, guard intrinsic `style` (plain object only), `ref` (function/null/undefined only), and element keys (`string | number`).
3. Add `WeakSet` cycle detection and return `null` on depth overflow in both `sanitizeFlightJson()` and `sanitizeSsrJson()`. Sanitize `callRscAction()` responses and reject control chars in `actionId`.
4. Replace `cancelledRef` with a monotonic `runSeqRef` across `run()`, `approve()`, `cancel()`, and `reset()` in `useAiAgentRun()`.
5. Add cycle- and `BigInt`-safe `safeInspectorJson()` across all four `AiExecutionInspector` serialization sites, and wrap `ValdevraIsland` serialization with a contextual `TypeError`.

## Verification

- Covered by `ADR-123` regression test in `packages/react/src/react.test.tsx`.
- Verified via full workspace test suites, compatibility bundle budgets, docs/workflow checks, strict CLI audits, `pack:check`, and `compile_applet` + `lint_applet`.
