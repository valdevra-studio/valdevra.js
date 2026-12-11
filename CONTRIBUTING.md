# Contributing to Valdevra Web Framework Pro (VWF)

## Engineering Standards

1. **Strict TypeScript Mandatory**: All framework source files and workspace packages must pass `npm run typecheck:strict` with `strict: true`, `strictNullChecks: true`, and `noImplicitAny: true`.
2. **Runtime Boundary Separation**:
   - Keep pure Node.js modules (`src/valdevra/*.ts`) free of JSX so native `node --test` and `node server.ts` run without extra transpilers.
   - Place React components and hooks in `.tsx` modules (`src/valdevra/react.tsx` and `packages/react`).
3. **Zero Empty Placeholders**: Every package, module, and endpoint must provide working implementation, typed contracts, and automated tests.
4. **Security by Design**: Never interpolate untrusted inputs into SQL or HTML, never store plaintext API keys, and always verify both positive and negative paths in tests.
