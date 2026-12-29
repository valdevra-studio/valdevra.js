# Contributing to Valdevra Web Framework Pro (VWF)

## Before You Start

- Use Node.js `^20.19.0 || >=22.12.0` for the framework repository. The CLI-generated Node starter has a higher `>=22.18.0` floor.
- Install the repository's locked dependencies before running checks. CI uses Bun when no `package-lock.json` is present.
- Read the [architecture overview](./ARCHITECTURE.md) and [compatibility matrix](./COMPATIBILITY.md) before changing package boundaries or supported-runtime claims.

```bash
bun install --frozen-lockfile
```

## Engineering Standards

1. **Strict TypeScript Mandatory**: All framework source files and workspace packages must pass `npm run typecheck:strict` and `npm run lint` with `strict: true`, `strictNullChecks: true`, and `noImplicitAny: true`.
2. **Runtime Boundary Separation**:
   - Keep `@valdevra/core` free of `react`, `react-dom`, and `node:*` imports.
   - Keep pure Node.js modules (`src/valdevra/*.ts`) free of JSX. Use `tsx` for TypeScript tests and the development server; the root project follows Vite 8's Node.js `^20.19.0 || >=22.12.0` engine range, while the published `valdevra` package declares `>=20.11.0`.
   - Place React components and hooks in `.tsx` modules (`src/valdevra/react.tsx` and `packages/react`). Keep `react-dom/server` isolated in `@valdevra/react/server`.
3. **Zero Empty Placeholders**: Every package, module, and endpoint must provide working implementation, typed contracts, and automated tests.
4. **Security by Design**: Never interpolate untrusted inputs into SQL or HTML, never store plaintext API keys, fail closed on `authRequired` endpoints without verifiers, and verify both positive and negative paths in tests.

## Pull Request Workflow

1. Fork the repository and create a branch from `main`.
2. Make focused changes and add regression tests for changed behavior. Update public API documentation and release notes when behavior or exports change; update `ROADMAP.md` only when implementation status changes.
3. Run focused tests while iterating, then run the full release verification suite before opening a PR:
   ```bash
   npm run test --workspace=@valdevra/core
   npm run test --workspace=@valdevra/server
   npm run docs:check
   npm run release:dry-run
   npm run lint
   npm run valdevra -- doctor
   ```
   Run only the focused package tests relevant to your change; run all package and compatibility checks for release-level validation (`npm run lint` runs TypeScript `tsc --noEmit`, while `npm run release:dry-run` runs `valdevra lint` and strict audits). CI additionally runs `bun audit`.
4. Review the final diff for leaked secrets, generated artifacts, undocumented breaking changes, and inaccurate verification claims. Do not claim hosted, browser, or provider validation unless it actually ran.
5. Ensure `ROADMAP.md`, `COMPATIBILITY.md`, and `CHANGELOG.md` remain accurate. For the Studio server, `npm run build` creates the Node-compatible server bundle and Vite assets; use `npm start` to run that production build.

See the [Getting Started guide](./docs/GETTING_STARTED.md) for package selection and the portable Fetch API entry point, and [Publishing `valdevra` to npm and GitHub](./docs/PUBLISHING.md) for manual and automated release steps for the unscoped `valdevra` package and `valdevra` GitHub organization.
