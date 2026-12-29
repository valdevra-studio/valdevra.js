# ADR-402: RSC Server Action Serialization Separation and `callRscAction` Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During the V8.0 boundary hardening sweep across `@valdevra/server` and `@valdevra/react` (zero `@valdevra/core` browser gzip impact), four concrete boundary gaps were identified in `src/valdevra/rsc.ts` and `src/valdevra/rscClient.tsx`:

1. `handleRscRequest()` (`src/valdevra/rsc.ts`) wrapped both `action.handler(payload, context)` and `JSON.stringify({ ok: true, actionId, result })` inside a single `try/catch`, so a circular reference or `BigInt` return value from a successful action falsely reported `'Server action execution failed'` (or leaked raw serialization error details when `exposeErrors: true`).
2. `callRscAction()` (`src/valdevra/rscClient.tsx`) checked `if (options.headers)` instead of `isPlainRecord(options.headers)`, allowing non-plain values (such as arrays or strings) to be iterated with `Object.entries()`.
3. `callRscAction()` invoked unguarded `JSON.stringify({ actionId, args })`, throwing raw `TypeError`s instead of returning `{ ok: false, actionId, error }` for circular or `BigInt` arguments.
4. `callRscAction()` trusted any `typeof parsed.actionId === 'string'` echoed from the server, including empty strings or values containing ASCII control characters.

## Decision
1. Separate `action.handler()` execution from `JSON.stringify({ ok: true, actionId, result })` in `src/valdevra/rsc.ts`, returning HTTP `500` `{ ok: false, actionId, error: 'Server action response serialization failed' }` when serialization fails (mirroring `graphql.ts`).
2. Guard `options.headers` with `isPlainRecord()` in `callRscAction()`.
3. Wrap `JSON.stringify()` of `callRscAction()` request arguments in `try/catch`, returning `{ ok: false, actionId, error: 'Failed to serialize RSC action arguments' }`.
4. Only adopt the server-echoed `parsed.actionId` when it is non-empty after trimming and free of control characters; otherwise retain the validated caller `actionId`.

## Verification
- Added 1 regression test in `packages/server/src/server.test.ts` covering both `rsc.ts` and `rscClient.tsx` boundaries (`617 -> 618` workspace tests).
- Verified with `build:packages`, `typecheck:strict`, `check:declarations`, root tests, workspace tests, compatibility checks, docs checks (`463` Markdown files), workflow checks, isolated packaging (`npm`, `bun@1.4.5`, `yarn@1.22.22`), production build and smoke server, strict CLI audits (`100/100`), `compile_applet`, and `lint_applet`.
