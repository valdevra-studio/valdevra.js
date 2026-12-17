# ADR-018: Native Incremental Compiler Watch Mode & Live SSE Dev Reload Server

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-010`, `TDR-014`, `TDR-020`, `src/valdevra/compiler.ts`, `src/valdevra/cli.ts`, `src/valdevra/styles.ts`, `packages/cli/src/index.ts`, `packages/types/src/index.ts`

## 1. Context

Previously, `valdevra dev` delegated exclusively to external runners (`tsx watch`, `node --watch server.ts`, or Vite), exiting with an error on native `@valdevra/core` projects without Vite or a Node entrypoint. Furthermore, the standalone compiler (`src/valdevra/compiler.ts`) exposed low-level `createCompilerCache()` and `compileValdevraProject()` primitives, but lacked a stateful incremental watch session, live browser SSE reload scripting, and an integrated zero-dependency development server.

## 2. Decision

1. **Stateful Incremental Compiler Session & Safe Live Reload Helpers (`src/valdevra/compiler.ts`)**:
   - Export `createIncrementalCompiler()` (`updateModule`, `removeModule`, `syncModules`, `compile`, `getRevision`, `getLastUpdate`) preserving `0` `node:*` imports and `0` runtime dependencies so browsers, Node, and Edge runtimes share the same incremental pipeline.
   - Export `createLiveReloadScript()` and `injectLiveReloadHtml()` connecting via standard `EventSource` (`/__valdevra/hmr`), applying in-place `<link rel="stylesheet">` cache-busted swaps on `css-update`, reloading on JS/TS/HTML changes, and displaying/clearing compiler diagnostics via `.textContent` DOM nodes (zero `innerHTML`).
2. **Native FS Watcher & HTTP/SSE Dev Server (`createValdevraDevServer()` in `src/valdevra/cli.ts`, exported by `@valdevra/cli`)**:
   - Perform initial compilation (`manifest.json`, `assets.manifest.json`, scoped CSS, chunks, Source Map v3) and watch project directories with automatic debouncing and directory fallback on platforms without recursive `fs.watch`.
   - Serve static/compiled assets safely using `resolveSafePath()` while blocking dotfiles (`.env`, `.git`, `.valdevra`) and `node_modules`, fix `.html`/`.htm` MIME detection in `src/valdevra/styles.ts`, auto-inject live-reload scripts into HTML responses, and expose `/__valdevra/hmr` (SSE) and `/__valdevra/status` (JSON telemetry).
   - Wire `valdevra dev` with `--native`, `--smoke`, `--host`, `--target`, `--out`, `--debounce`, `--dry-run`, and `--json`, automatically activating native watch mode when a project has no `server.ts` or Vite binary while keeping existing `tsx`/`vite` workflows intact.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies; built solely on `@valdevra/core/compiler`, `node:http`, `node:fs`, and browser `EventSource`. |
| **Independent** | Native projects build, watch, and live-reload without requiring Vite, Webpack, or `tsx`. |
| **Compatible** | Preserves existing `valdevra dev` behavior when `server.ts` or Vite exists unless `--native` or `--smoke` is specified. |
| **Professional** | Distinguishes `css-update` vs `reload` vs `error-overlay`/`overlay-clear`, includes `--smoke` CI self-checks, and renders safe diagnostic banners. |
| **Performance** | Persistent `CompilerCache` skips recompilation of unmodified modules during incremental `syncModules()` rebuilds. |
| **Secure** | Enforces `resolveSafePath()` traversal confinement, rejects dotfiles (`.env`, `.git`) with `404`, escapes generated HTML fallback strings, and uses `.textContent` only in browser reload scripts. |
| **Fast** | Debounced FS change batching updates `.valdevra/dist` and broadcasts SSE frames within milliseconds. |
| **Stability** | Deterministic teardown (`stop()`) clears timers, closes FS watchers, ends all SSE client streams, and closes keep-alive connections cleanly. |
