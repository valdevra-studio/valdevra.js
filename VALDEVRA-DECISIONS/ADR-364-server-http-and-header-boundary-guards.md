# ADR-364: Server HTTP, Header Forwarding, and Error Boundary Guards

- **Date**: 2026-12-28
- **Status**: Accepted (`VERIFIED` locally; hosted/external gates remain open)
- **Scope**: `server.ts`, `scripts/test-production-server.mjs`

## Context

An audit of `server.ts` identified several edge-case boundary gaps outside `@valdevra/core` browser bundles:

1. `resolveSafeOrigin()` matched any 1–5 digit port (`\d{1,5}`), allowing invalid ports such as `:0` or `:99999` rather than enforcing `1..65535` without leading zeroes.
2. SSE header forwarding (`/api/valdevra/channels/:room/events`) omitted the prototype-key (`UNSAFE_KEYS`) and control-character checks already performed on WebSocket upgrades (`/ws/channels`), duplicating header sanitization logic.
3. `serverTracer.startTrace()` and the production `/api/*` 404 handler passed raw `req.originalUrl` without stripping control characters or bounding length.
4. `POST /api/valdevra/a11y/audit` and `POST /api/valdevra/security/sanitize` did not reject non-plain JSON bodies (e.g., arrays) before schema parsing, and `compiler/compile` / `compiler/bundle` inspected optional nested fields before checking `isPlainRecord(rawBody)`.
5. `GET /api/valdevra/integrations` silently fell back when repeated query parameters (`environment`, `projectId`, `category`) arrived as arrays instead of returning HTTP `400`.
6. Express error and startup catch logging called `String(err)` directly, which throws on `Symbol` or null-prototype thrown values.

## Decision

1. Added `formatErrorMessage()`, `sanitizeIncomingHeaders()`, `sanitizeRequestPathForLog()`, and `sanitizeTraceLabel()` in `server.ts`, reusing `CONTROL_CHAR_RE`, `UNSAFE_KEYS`, and `setOwn()` from existing internal modules.
2. Tightened `resolveSafeOrigin()` port validation to `1..65535` (no leading zeroes), falling back to `localhost:${fallbackPort}` otherwise.
3. Unified header forwarding sanitization across SSE `/api/valdevra/channels/:room/events` and WebSocket `/ws/channels` via `sanitizeIncomingHeaders()`.
4. Stripped control characters and capped length (`256` chars for paths, `16` chars for methods) in trace labels and production `/api/*` 404 JSON responses.
5. Reordered `isPlainRecord(rawBody)` first in `compiler/compile` and `compiler/bundle`, added `isPlainRecord(rawBody)` checks to `a11y/audit` and `security/sanitize`, and rejected non-string query parameters (`environment`, `projectId`, `category`) with HTTP `400` in `GET /api/valdevra/integrations`.
6. Replaced `String(err)` calls in Express error and startup catch loggers with `formatErrorMessage(err)`.
7. Added production server smoke assertions in `scripts/test-production-server.mjs` covering array bodies on `a11y/audit` and `security/sanitize`, repeated query parameters on `GET /api/valdevra/integrations`, and bounded sanitized `/api/*` 404 paths.

## Verification & Impact

- Zero `@valdevra/core` or `@valdevra/valdevra` browser bundle gzip impact (`server.ts` is server-only).
- Workspace unit test count stays **`590`** (`workspaceTestsCount: 590`), total ADRs advances to **`355`**, and verified Markdown documents advances to **`425`**.
- External/manual gates (`gitAvailable: false`, hosted Ubuntu CI, npm publish, `pnpm`, live AI providers, Dependabot activation, manual accessibility/cross-browser sweeps, and external soak tests) remain honestly open.
