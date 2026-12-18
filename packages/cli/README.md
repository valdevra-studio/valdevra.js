# @valdevra/cli

Zero-dependency CLI toolchain for scaffolding, linting, previewing, caching, benchmarking, building, and auditing **Valdevra Web Framework Pro (VWF)** applications.

Built with externalized `@valdevra/core` and `@valdevra/server` peer dependencies and ESM chunk-splitting across `dist/index.js` and `dist/bin.js`. It has no mandatory third-party runtime dependencies.

## Install & Run

```bash
# Run directly with npx
npx @valdevra/cli create my-pro-app --target node

# Or install as a devDependency alongside core and server
npm install -D @valdevra/cli @valdevra/core @valdevra/server
```

## Commands

- `valdevra create <name> [--target edge|node|static] [--routing file-based|declarative] [--port 3000]` — Scaffold a full-stack Edge, Node 22.18+, or Static starter project; the Node starter uses native TypeScript stripping
- `valdevra generate <kind> <name>` — Scaffold `resource`, `route`, `component`, `view`, `form`, `i18n`, `api`, `schema`, `middleware`, `plugin`, `agent`, `tool`, `workflow`, `eval`, `mcp-server`, `graphql`, or `rsc` modules + tests
- `valdevra dev [dir] [--port <n>] [--dry-run]` — Run local development watch server (`tsx` / Node `--watch` / Vite)
- `valdevra start [dir] [--port <n>] [--dry-run]` — Start compiled production server (`NODE_ENV=production`)
- `valdevra preview [dir] [--port 4173] [--host 127.0.0.1] [--dir <out>] [--dry-run] [--smoke] [--json]` — Serve compiled `.valdevra/dist` / `dist` artifacts with weak ETags (`304`), traversal protection, and `nosniff` headers
- `valdevra build [dir] [--target client|server|edge] [--compile-only] [--json]` — Run standalone Valdevra compiler (`<vwf-template>`, DCE, VLQ maps, CSS scoping & asset manifest) plus Vite/tsc
- `valdevra lint [dir] [--typecheck] [--json]` — Inspect source directives, `node:*` boundaries, circular relative imports, unsafe sinks, `workspace:*` protocol leaks, and `.env` ignore hygiene
- `valdevra typecheck [dir]` — Run strict TypeScript validation (`tsc --noEmit`)
- `valdevra test [dir]` — Execute native `node --test` suite
- `valdevra cache <stats|prune|clear> [dir] [--scope cache|dist|all] [--json]` — Inspect or prune `.valdevra/cache` and `.valdevra/dist` build artifacts
- `valdevra bench [--json]` — Run all 10 live micro-benchmarks (`signals`, `router`, `schema`, `middleware`, `view-ssr`, `compiler-transform`, `compiler-cache`, `tag-cache-lru`, `isr-engine-hit`) with Node memory baselines
- `valdevra inspect [kind] [dir] [--json]` — Statically inspect `routes`, `modules`, `plugins`, `capabilities`, `ai`, and `config`
- `valdevra deploy <platform> [dir] [--write] [--region iad] [--json]` — Plan and emit `cloudflare-workers`, `vercel-edge`, `deno-deploy`, `fly-io`, or `docker-node` manifests
- `valdevra migrate <status|up|down> [dir] [--steps 1]` — Inspect, apply, or roll back SQL migrations
- `valdevra info` — Print SDK version, workspace packages, and adapter support
- `valdevra doctor` — Verify Node.js compatibility (`>=20.11.0`), AI package availability, and the 15-check Universal Pro Audit
- `valdevra audit [universal|a11y|seo|security] [dir] [--json]` — Run core self-test, WCAG accessibility audit, SEO metadata audit, or static security scan

The repository supports Node.js `^20.19.0 || >=22.12.0`. A generated Node starter requires Node.js `>=22.18.0`; see the [compatibility matrix](../../COMPATIBILITY.md) before choosing a target.

## Quickstart Workflow

```bash
npx @valdevra/cli create demo-app --target node --port 4321
cd demo-app
npx @valdevra/cli generate resource Task --fields title:string,done:boolean
npx @valdevra/cli generate view TaskCard
npx @valdevra/cli lint --json
npx @valdevra/cli build --target client --compile-only --json
npx @valdevra/cli preview --smoke --json
npx @valdevra/cli audit security --json
```

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
