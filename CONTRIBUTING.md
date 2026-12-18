# Contributing to Valdevra Web Framework Pro (VWF)

## Engineering Standards

1. **Strict TypeScript Mandatory**: All framework source files and workspace packages must pass `npm run typecheck:strict` and `npm run lint` with `strict: true`, `strictNullChecks: true`, and `noImplicitAny: true`.
2. **Runtime Boundary Separation**:
   - Keep `@valdevra/core` free of `react`, `react-dom`, and `node:*` imports.
   - Keep pure Node.js modules (`src/valdevra/*.ts`) free of JSX. Use `tsx` for TypeScript tests and the development server; the root project follows Vite 8's Node.js `^20.19.0 || >=22.12.0` engine range, while published workspace packages declare `>=20.11.0`.
   - Place React components and hooks in `.tsx` modules (`src/valdevra/react.tsx` and `packages/react`). Keep `react-dom/server` isolated in `@valdevra/react/server`.
3. **Zero Empty Placeholders**: Every package, module, and endpoint must provide working implementation, typed contracts, and automated tests.
4. **Security by Design**: Never interpolate untrusted inputs into SQL or HTML, never store plaintext API keys, fail closed on `authRequired` endpoints without verifiers, and verify both positive and negative paths in tests.

## Pull Request Workflow

1. Fork the repository and create a branch from `main`.
2. Run the full release verification suite locally before opening a PR:
   ```bash
   npm run release:dry-run
   npm run lint
   npm run valdevra -- doctor
   ```
   For production, run `npm run build` before `npm start`; the build creates the Node-compatible server bundle alongside the Vite assets.
3. Ensure `ROADMAP.md`, `COMPATIBILITY.md`, and `CHANGELOG.md` remain strictly accurate.
