# Valdevra.js (`VWF`) — Compatibility Matrix

**Last synchronized:** `2026-12-24` (`ADR-223`)  
Detailed runtime/browser matrix lives in [COMPATIBILITY.md](./COMPATIBILITY.md).

## Supported Targets

- **Root workspace engine:** Node.js `^20.19.0 || >=22.12.0` (matches Vite 8).
- **Published `@valdevra/*` packages:** Node.js `>=20.11.0`, modern ESM, CJS interop verified via `createRequire()`.
- **CLI-generated Node starter:** Node.js `>=22.18.0` (default native TypeScript stripping floor).
- **TypeScript:** Strict mode (`strict: true`), `NodeNext` `.d.ts` declarations verified by `npm run check:declarations`.
- **Browser / Edge:** All `@valdevra/core` (`21` subpaths) and `@valdevra/ai-*` bundles emit zero `node:*` imports under `esbuild --platform=browser`.
- **Optional peers:** React `^18.0.0 || ^19.0.0`, Express `^4.18.0 || ^5.0.0`, `ws` `^8.14.0`.

## Open Compatibility Gates

- Complete GitHub-hosted Ubuntu CI matrix runs across exact minimum versions (`20.19.0`, `22.12.0`, `22.18.0` starter floor).
