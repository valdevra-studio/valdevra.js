# ADR-403: `edgeHttp` Serialization Guards and `a2aMessageToAiMessage` Data-Part Boundary

- **Status:** Accepted
- **Date:** 2026-12-29
- **Release:** `1.1.2` (prepared source release)

## Context
During the V8.0 boundary hardening sweep across `@valdevra/server` and `@valdevra/ai-protocols` (zero `@valdevra/core` browser gzip impact), three unguarded `JSON.stringify()` crash paths were found:

1. `toWebResponse()` (`src/valdevra/edgeHttp.ts`) is invoked outside `runMiddlewares()` and called raw `JSON.stringify(resState.body ?? null)`, so any Edge endpoint returning a circular object or `BigInt` caused the entire Fetch handler to reject with an unhandled `TypeError`.
2. `negotiateResponse()` (`src/valdevra/edgeHttp.ts`) called raw `JSON.stringify(data ?? null)` for default `text/html`, `text/plain`, and `application/json` branches when `!isNullBody`, throwing raw `TypeError`s on unserializable data.
3. `a2aMessageToAiMessage()` (`src/valdevra/ai/protocols/a2a.ts`) called raw `JSON.stringify(part.data ?? null)` on `kind: 'data'` message parts, crashing conversion on circular or `BigInt` payloads.

## Decision
1. Wrap `JSON.stringify()` in `negotiateResponse()` and `toWebResponse()` inside `try/catch`, returning HTTP `500` `{ error: 'Response serialization failed' }` (with null body for `HEAD` / null-body responses) while stripping stale `content-length`, `transfer-encoding`, `content-encoding`, and `etag` headers.
2. Wrap `JSON.stringify(part.data ?? null)` in `a2aMessageToAiMessage()` inside `try/catch`, falling back via `toSafeString(part.data, '[Unserializable data]')`.

## Verification
- Added 1 regression test in `packages/server/src/server.test.ts` covering `negotiateResponse()`, `createFetchHandler()` / `toWebResponse()`, and `a2aMessageToAiMessage()` (`618 -> 619` workspace tests).
- Verified with `build:packages`, `typecheck:strict`, `check:declarations`, root tests, workspace tests, compatibility checks, docs checks (`464` Markdown files), workflow checks, isolated packaging (`npm`, `bun@1.4.5`, `yarn@1.22.22`), production build and smoke server, strict CLI audits (`100/100`), `compile_applet`, and `lint_applet`.
