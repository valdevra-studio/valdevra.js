# ADR-180: ISR Protocol-Relative URL Rejection, Cache-Control Directive Parsing, Normalized Tag Fencing & RSC Action Whitespace Trimming

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/staticRender.ts`, `src/valdevra/rsc.ts`, `packages/server/src/server.test.ts`

## Context
A follow-up audit of static generation/ISR (`src/valdevra/staticRender.ts`) and React Server Components (`src/valdevra/rsc.ts`) identified four concrete edge cases:

1. `createIsrEngine().resolve()` passed relative URLs directly to `new URL(rawUrl, 'http://localhost')`, allowing protocol-relative or backslash-prefixed inputs (`//evil.com/secret`, `/\evil.com/secret`, `\evil.com/secret`) to be interpreted as network-path hosts and resolve to `/secret` instead of failing closed with HTTP `400`.
2. `bypassCache` checked `hdrs['cache-control']?.toLowerCase().includes('no-cache')`, which missed `no-store` requests and falsely matched substring directives such as `x-no-cache=1`.
3. `revalidateTag()` compared raw, un-normalized `route.tags` entries against the raw `tag` argument during in-flight epoch fencing even though `renderStaticArtifact()` strips CRLF/NUL and trims tags, allowing an in-flight render with a padded/dirty tag declaration to evade invalidation fencing.
4. `createRscHandler()` did not `.trim()` the `x-valdevra-action` header (so whitespace-only headers blocked fallback to the JSON body's `actionId`) or `body.text` (so whitespace-only POST bodies failed `JSON.parse` with HTTP `400` instead of behaving like empty bodies).

## Decision
1. Reject `rawUrl` values starting with `//`, `/\`, or `\` in `createIsrEngine().resolve()` so they return the existing HTTP `400 — Invalid Request URL` response.
2. Replace substring matching with `CACHE_BYPASS_DIRECTIVE_RE = /(?:^|,)\s*(?:no-cache|no-store)\s*(?:=|,|$)/i` for RFC 9111 `Cache-Control` bypass checks.
3. Extract `normalizeStaticTag()` and reuse it across both `renderStaticArtifact()` and `revalidateTag()` (cache lookup and in-flight epoch fencing).
4. Trim both `x-valdevra-action` and `body.text` in `createRscHandler()`.

## Consequences
- Zero new runtime dependencies and no changes to `@valdevra/core` browser bundles (`staticRender.ts` and `rsc.ts` belong to `@valdevra/server`).
- Protocol-relative/backslash URLs cannot bypass validation via `new URL()`, `Cache-Control` bypasses strictly honor `no-cache` and `no-store` directives, in-flight tag invalidation matches normalized tags consistently, and whitespace-only RSC action headers/bodies behave predictably.
