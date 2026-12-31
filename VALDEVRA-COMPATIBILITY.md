# Valdevra.js (`VWF`) — Compatibility Matrix

**Last synchronized:** `2026-12-31` (`ADR-416`)  
Detailed runtime/browser matrix lives in [COMPATIBILITY.md](./COMPATIBILITY.md).

## Supported Targets

- **Root workspace engine:** Node.js `^20.19.0 || >=22.12.0` (matches Vite 8). Verified locally on Node.js `v22.24.0`.
- **Published `@valdevra/*` packages (`1.1.2`):** Node.js `>=20.11.0`, modern ESM, CJS interop verified via `createRequire()`, `0` mandatory external runtime dependencies across unified `valdevra` and all `11` private internal workspaces.
- **Additional runtime:** Bun (`1.4.5` installed locally; workspace runtime support covered in `ADR-306`). **Deno is explicitly excluded** from official compatibility targets.
- **Package managers:** `npm` (`10.9.9` local), `Yarn` (`1.22.22` local), `Bun` (`1.4.5` local), and `pnpm` (target supported, not installed in this container). `npm run pack:check` (`scripts/verify-pack.mjs`) automatically runs isolated tarball install, CLI `--version`, and ESM import/shared-signal parity checks for `npm` plus `bun` and `yarn` (Yarn Classic) whenever installed on `PATH` (`ADR-393`).
- **CLI-generated Node starter:** Node.js `>=22.18.0` (default native TypeScript stripping floor).
- **TypeScript:** Strict mode (`strict: true`), `NodeNext` `.d.ts` declarations verified by `npm run check:declarations`.
- **Browser / Edge:** All `@valdevra/core` (`21` subpaths) and `@valdevra/ai-*` bundles emit zero `node:*` imports under `esbuild --platform=browser`, within `153,600 B` (`150 KiB`) gzip budgets on `@valdevra/core` and `valdevra`.
- **Optional peers:** React `^18.0.0 || ^19.0.0`, Express `^4.18.0 || ^5.0.0`, `ws` `^8.14.0`.

## Open Compatibility Gates

- Complete GitHub-hosted Ubuntu CI matrix runs across exact minimum versions (`20.19.0`, `22.12.0`, `22.18.0` starter floor).
- Verify `pnpm` and Yarn Modern PnP install/test flows (`pnpm` is not installed in this container).
- Reconcile live `repository.url` in root and workspace `package.json` manifests (`https://github.com/valdevra/valdevra.js`) with the canonical URL cited in Directive V8.0 (`https://github.com/valdevra-studio/valdevra.js`) if intended.
