# Valdevra.js (`VWF`) — Architecture Record

**Last synchronized:** `2026-12-29` (`ADR-381`)  
Complements [ARCHITECTURE.md](./ARCHITECTURE.md) and [docs/CORE_SDK.md](./docs/CORE_SDK.md).

## Architectural Principles

- **Layering:** Public unified **`valdevra`** (`37` exports, `0` external runtime deps) built from `11` private internal workspaces: `@valdevra/types` (pure `.d.ts`) → `@valdevra/core` (`21` browser/edge-safe subpaths, zero `node:*`, zero `react`) → optional `@valdevra/ai-*` packages, `@valdevra/react`, `@valdevra/server`, and `@valdevra/cli`.
- **Native rendering independence:** `@valdevra/core/view` owns component execution, keyed LIS reconciliation, portals, hydration, islands, and streaming `<template>` SSR without React. React 18/19 bindings live separately in `@valdevra/react`.
- **Optional PRO Analytics layer:** `src/valdevra/analytics/` provides isolated maturity scoring, immutable snapshots, diffing, and Studio telemetry with `0 B` bundle impact on `@valdevra/core`.
- **Shared internal primitives:**
  - `src/valdevra/htmlInternals.ts` centralizes `escapeHtmlText`, `escapeHtmlAttr`, `escapeJsonForScript`, `isSafeCspNonce`, `safeNonceAttr`, `HTML_COMMENT_RE`, `CONTROL_CHAR_RE`, `HTTP_HIER_RE`, `BAD_HTTP_RE`, `UNSAFE_KEYS`, `hasHttpUserinfo`, `scanTagEnd`, and `VOID_HTML_TAGS`.
  - `src/valdevra/runtimeInternals.ts` centralizes prototype-safe property helpers, finite numeric/timer clamps, hashing, and `toSafeIso()`.
- **Decoupled AI boundary:** Web-only packages (`core`, `react`, `server`, `cli`) have zero imports from `@valdevra/ai-*`.
- **Security & failure semantics:** Fail-closed defaults across URL authority checks, untrimmed ASCII control-char rejection, prototype-pollution guards, CSRF/Origin checks, bounded JSON depth, and aggregated teardown error reporting.
- **Decisions log:** [VALDEVRA-DECISIONS/](./VALDEVRA-DECISIONS/) (`ADR-013`–`ADR-381`, `372` ADR files).
