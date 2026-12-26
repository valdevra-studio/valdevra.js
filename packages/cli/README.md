# @valdevra/cli

Zero-dependency CLI toolchain for scaffolding, linting, previewing, caching, benchmarking, building, and auditing **Valdevra Web Framework Pro (VWF)** applications.

Built with externalized `@valdevra/core` and `@valdevra/server` peer dependencies and ESM chunk-splitting across `dist/index.js` and `dist/bin.js`. It has no mandatory third-party runtime dependencies.

## Install & Run

```bash
# Run directly with npx via the public unified package
npx @valdevra/valdevra create my-pro-app --target node

# Or install the unified package
npm install @valdevra/valdevra
```

## Commands

- `valdevra create <name> [--target edge|node|static] [--routing file-based|declarative] [--port 3000]` — Scaffold a full-stack Edge, Node 22.18+, or Static starter project; the Node starter uses native TypeScript stripping
- `valdevra init [dir] [--name <name>] [--target edge|node|static] [--routing file-based|declarative] [--port 3000] [--force] [--json]` — Initialize Valdevra (`valdevra.config.ts`, `.env.example`, starter `src/modules/app.module.ts`, and `package.json` if missing) in an existing project without clobbering existing files
- `valdevra generate <kind> <name>` — Scaffold `resource`, `route`, `module`, `component`, `view`, `form`, `i18n`, `api`, `schema`, `middleware`, `plugin`, `agent`, `tool`, `workflow`, `eval`, `mcp-server`, `graphql`, or `rsc` modules + tests
- `valdevra dev [dir] [--port <n>] [--dry-run]` — Run local development watch server (`tsx` / Node `--watch` / Vite)
- `valdevra start [dir] [--port <n>] [--dry-run]` — Start compiled production server (`NODE_ENV=production`)
- `valdevra preview [dir] [--port 4173] [--host 127.0.0.1] [--dir <out>] [--dry-run] [--smoke] [--json]` — Serve compiled `.valdevra/dist` / `dist` artifacts over `GET`/`HEAD` (`405` otherwise) with weak ETags (`304`), percent-decoded traversal protection, `nosniff` / `x-frame-options` / `cross-origin-opener-policy` headers, and clean keep-alive shutdown
- `valdevra build [dir] [--target client|server|edge] [--compile-only] [--json]` — Run standalone Valdevra compiler (`<vwf-template>`, DCE, VLQ maps, CSS scoping & asset manifest) plus Vite/tsc
- `valdevra format [dir|files...] [--check] [--write] [--json]` (alias `valdevra fmt`) — Check or normalize line endings, trailing whitespace, EOF newlines, and JSON formatting across project source files
- `valdevra lint [dir] [--typecheck] [--json]` — Inspect source directives, `node:*` boundaries, circular relative imports, unsafe sinks, `workspace:*` protocol leaks, and `.env` ignore hygiene
- `valdevra typecheck [dir]` — Run strict TypeScript validation (`tsc --noEmit`)
- `valdevra test [dir]` — Execute native `node --test` suite
- `valdevra cache <stats|prune|clear> [dir] [--scope cache|dist|all] [--json]` — Inspect or prune `.valdevra/cache` and `.valdevra/dist` build artifacts
- `valdevra bench [--filter <substr>] [--warmup] [--budget-ms <maxMs>] [--json]` — Run all 12 (or filtered) live micro-benchmarks (`signals`, `router`, `schema`, `middleware`, `view-ssr`, `view-virtual-window`, `view-tree-inspect`, `compiler-transform`, `compiler-cache`, `tag-cache-lru`, `isr-engine-hit`) with optional JIT warm-up passes, Node memory baselines, and elapsed-ms budget enforcement
- `valdevra inspect [kind] [dir] [--json]` — Statically inspect `routes`, `modules`, `plugins`, `capabilities`, `ai`, `config`, `env`, and `deps` (workspace zero-dep invariant, relative dependency cycles, undeclared imports)
- `valdevra analyze [dir] [--target client|server|edge] [--entry <file>] [--budget-kb 500] [--tree-shake] [--no-shared-chunks] [--json]` — Analyze compiler chunks, DCE reachability, exact gzip sizes, built assets, and KB budgets
- `valdevra deploy <platform> [dir] [--write] [--region iad] [--health-path /api/health] [--json]` — Plan and emit `cloudflare-workers`, `vercel-edge`, `deno-deploy`, `fly-io`, or `docker-node` manifests (with `.env*`-safe `.dockerignore`, `SIGTERM` drain, and customizable probe paths)
- `valdevra migrate <status|up|down> [dir] [--steps 1]` — Inspect, apply, or roll back SQL migrations
- `valdevra upgrade [dir] [--dry-run] [--write] [--json]` — Audit Node runtime compatibility, `@valdevra/*` package version pins, and `workspace:*` leaks (optionally rewriting manifests with `--write`)
- `valdevra docs [topic] [--list] [--search <query>] [--dir <dir>] [--json]` — Inspect built-in Valdevra documentation topics, exports, CLI examples, and matching local Markdown guides
- `valdevra info` — Print SDK version, workspace packages, and adapter support
- `valdevra doctor` — Verify Node.js compatibility (`>=20.11.0`), package governance, AI package availability, and the 15-check Universal Pro Audit
- `valdevra audit [universal|a11y|seo|security] [dir] [--strict] [--json]` — Run core self-test, multi-file WCAG HTML accessibility audit, multi-file SEO metadata audit, or static security scan (with `--strict` treating warnings as failures)

The repository supports Node.js `^20.19.0 || >=22.12.0`. A generated Node starter requires Node.js `>=22.18.0`; see the [compatibility matrix](../../COMPATIBILITY.md) before choosing a target.

## Quickstart Workflow

```bash
npx @valdevra/valdevra create demo-app --target node --port 4321
cd demo-app
npx @valdevra/valdevra generate module telemetry-sync --deps core-config
npx @valdevra/valdevra generate resource Task --fields title:string,done:boolean
npx @valdevra/valdevra generate view TaskCard
npx @valdevra/valdevra format --check --json
npx @valdevra/valdevra lint --json
npx @valdevra/valdevra inspect deps --json
npx @valdevra/valdevra build --target client --compile-only --json
npx @valdevra/valdevra analyze --json
npx @valdevra/valdevra upgrade --dry-run --json
npx @valdevra/valdevra docs cli
npx @valdevra/valdevra preview --smoke --json
npx @valdevra/valdevra audit security --json
```

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
