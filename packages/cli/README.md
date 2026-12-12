# @valdevra/cli

Zero-dependency CLI toolchain for scaffolding projects, resources, SDK plugins, running checks, and auditing **Valdevra Web Framework Pro (VWF)** applications.

## Install & Run

```bash
# Run directly with npx
npx @valdevra/cli create my-pro-app --target node

# Or install globally / as a devDependency
npm install -D @valdevra/cli @valdevra/core
```

## Commands

- `valdevra create <name>` — Scaffold an offline-ready Edge, Node 22, or Static starter project
- `valdevra generate resource <name>` — Scaffold validator schemas, typed repository + migrations, API routes, and Node tests
- `valdevra generate plugin <id>` — Scaffold a `@valdevra/core` SDK plugin manifest, entry, and test
- `valdevra test [dir]` — Execute native `node --test` suite
- `valdevra typecheck [dir]` / `valdevra lint [dir]` — Run strict TypeScript validation (`tsc --noEmit`)
- `valdevra build [dir]` — Build production bundle (Vite when present) and verify strict types
- `valdevra info` — Inspect SDK version, package architecture, and adapter support
- `valdevra doctor` — Verify Node.js compatibility (`>=20.11.0`) and run the 12-check Universal Pro Audit
- `valdevra audit` — Execute the 12-check Universal Node/Edge Pro Core Audit

## License

MIT
