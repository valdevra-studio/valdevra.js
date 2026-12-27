# ADR-313: Malformed JWKS Entry Guard & AI Model Router/OpenAI `parts`/`mimeType` Guards

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

A follow-up defensive audit across authentication and AI model adapters identified three concrete runtime `TypeError` surfaces on malformed external or caller payloads (zero `@valdevra/core` browser bundle impact):

1. **`src/valdevra/auth.ts:2483` (`verifyJwtWithJwks`):** Filtered `keySet.keys` directly reading `jwk.use`, `jwk.kid`, and `jwk.alg` without checking that each element is a non-null, non-array object. A remote JWKS payload containing `null`, primitives, or arrays in `keys` threw a raw `TypeError`.
2. **`src/valdevra/ai/models/router.ts:27` (`supportsRequest`):** Iterated `m.parts.some(...)` and called `p.mimeType.startsWith('image/')` without guarding `Array.isArray(m?.parts)`, non-null object parts, or `typeof p.mimeType === 'string'`.
3. **`src/valdevra/ai/models/openai.ts:67` (`mapOpenAiMessages`):** Accessed `msg.parts.filter(...)` and `part.mimeType.startsWith('image/')` without guarding non-array `msg?.parts`, null/non-object entries, or non-string `part.mimeType`.

## Decision

1. Skip null, primitive, and array entries in `keySet.keys.filter(...)` inside `src/valdevra/auth.ts` (`verifyJwtWithJwks`).
2. Guard `Array.isArray(m?.parts)`, non-null object parts, and `typeof p.mimeType === 'string'` in `src/valdevra/ai/models/router.ts` (`supportsRequest`).
3. Normalize `msg?.parts` with `Array.isArray` and filter to non-null objects once inside `src/valdevra/ai/models/openai.ts` (`mapOpenAiMessages`), guarding `typeof part.mimeType === 'string'` on image parts.
4. Add two regression tests (bringing `workspaceTestsCount` to `516`, `adrCount` to `304`, and verified Markdown docs to `374`):
   - `packages/server/src/server.test.ts`: `ADR-313: verifyJwtWithJwks skips null, primitive, and array entries in remote JWKS key sets`.
   - `packages/ai-models/src/ai-models.test.ts`: `@valdevra/ai-models ADR-313: model router and OpenAI adapter guard malformed message parts and mimeType`.
5. Synchronize analytics snapshot metadata (`snap-0002-adr-312` -> `snap-0002-adr-313`) and authoritative status/maturity documentation.

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run typecheck:strict`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run pack:check`, `npm run build`, `npm run test:production-server`, `npm run docs:check`, `npm run workflows:check`, strict CLI lint/a11y/SEO/security audits, headless Chromium check, and `compile_applet` + `lint_applet`).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
