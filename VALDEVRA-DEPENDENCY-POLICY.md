# Valdevra.js (`VWF`) — Dependency Policy

**Last synchronized:** `2026-12-26` (`ADR-251`)  
Complements [docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md).

## Policy Rules

1. **Zero external runtime dependencies** inside `@valdevra/valdevra` (public) and all `11` private internal `@valdevra/*` workspaces (`12` total).
2. **Zero `workspace:` protocol leaks** inside packed tarballs (`npm run pack:check` fails closed on any leak).
3. **Strict classification:**
   - **Core runtime deps:** Forbidden in `@valdevra/*` unless approved via an ADR with measured justification.
   - **Optional peer deps:** Allowed only for replaceable host ecosystems (`express`, `ws`).
   - **Peer deps:** Internal `@valdevra/*` links and framework bridges (`react`, `react-dom`).
   - **Dev / Studio deps:** Root workspace only (`vite`, `tailwindcss`, `esbuild`, `typescript`, `tsx`, `lucide-react`, `motion`).
4. **No legacy root `.env` dependency:** Unused legacy `dotenv` was removed from root `package.json` and `bun.lock`; Valdevra runtime `.env` parsing is implemented natively in `src/valdevra/env.ts` with zero external deps.
5. **Advisory monitoring:** `.github/dependabot.yml` schedules weekly Bun/Actions checks and CI runs `bun audit`. Enabling GitHub Dependabot vulnerability alerts and automated security fixes remains an open repository-admin action.
