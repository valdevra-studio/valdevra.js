# ADR-377: Remaining `toSafeString()` Hardening in AI Core, A2A, `testHttp`, and RSC

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Valdevra.js Engineering
- **Supersedes:** —
- **Related:** `ADR-374`, `ADR-375`, `ADR-376`

## Context

Following `ADR-374` (shared `toSafeString()` helper and 10 core/client/compiler modules) and `ADR-376` (9 server-side modules), an audit of remaining unguarded `String(...)` coercions outside `@valdevra/core` browser exports identified five modules where `Object.create(null)` or objects with throwing `toString()` hooks could still throw unhandled `TypeError`/`Error` exceptions:

1. `src/valdevra/ai/context.ts` — `assertPermission()` audit log `detail` interpolated `String(permission)` instead of recording the denied entry and throwing `ValdevraAiError('TOOL_PERMISSION_DENIED', ...)`.
2. `src/valdevra/ai/tools.ts` — `inspectZodDefToJsonSchema()` called `String(def.typeName ?? def.type ?? '')` on arbitrary schema `_def` metadata.
3. `src/valdevra/ai/protocols/a2a.ts` — `pendingApproval.reason` called `String(pendingApproval.reason ?? 'Approval required before execution')` when constructing the `input-required` message part.
4. `src/valdevra/testHttp.ts` — query parameter serialization called `String(v)` and `expectCookie()` called `String(name)` in its missing-cookie error message.
5. `src/valdevra/rsc.ts` — element type serialization called `String(value.type)` for non-suspense, non-client-ref elements.

All five modules sit strictly outside `@valdevra/core` (`packages/core/src/index.ts`), preserving zero browser ESM bundle impact (`153,595 B` gzip -9 against the `153,600 B` ceiling).

## Decision

1. Reuse the shared `toSafeString()` helper from `src/valdevra/runtimeInternals.ts` in all five modules:
   - `ai/context.ts`: `toSafeString(permission)` in `assertPermission()` audit detail.
   - `ai/tools.ts`: `toSafeString(def.typeName ?? def.type ?? '')` in `inspectZodDefToJsonSchema()`.
   - `ai/protocols/a2a.ts`: `toSafeString(pendingApproval.reason ?? 'Approval required before execution', 'Approval required before execution')` so `undefined`/`null`, `Object.create(null)`, and throwing `toString()` reasons all produce the fallback message cleanly.
   - `testHttp.ts`: `toSafeString(v)` for query parameter values and `toSafeString(name)` in `expectCookie()`.
   - `rsc.ts`: `toSafeString(value.type)` for serialized element types.
2. Add three targeted regression tests exercising `Object.create(null)` and throwing `toString()` hooks:
   - `packages/ai-core/src/ai-core.test.ts` (`assertPermission` and `extractToolJsonSchema`).
   - `packages/ai-protocols/src/ai-protocols.test.ts` (A2A `approval_required` reason handling, including `undefined`).
   - `packages/server/src/server.test.ts` (`createTestHttpClient` query/`expectCookie` and `renderRscFlightStream` element types).
3. Sync analytics snapshots and documentation references to `ADR-377` (`368` ADRs, `438` Markdown docs, `602` workspace tests, `snap-0002-adr-377`).

## Consequences

- Malformed null-prototype or unstringifiable values in AI permission checks, Zod-like tool schemas, A2A approval requests, HTTP test assertions, and RSC element serialization degrade deterministically without crashing.
- `@valdevra/core` browser bundle weight remains unchanged (`0 B` impact).
- Remaining `String(...)` sites inside `@valdevra/core` (`security.ts`, `styles.ts`) are deferred until paired with byte-neutral savings because gzip headroom is `5 B` (`153,595 / 153,600 B`).
