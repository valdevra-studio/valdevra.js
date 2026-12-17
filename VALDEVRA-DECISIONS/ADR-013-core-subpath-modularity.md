# ADR-013: Granular `@valdevra/core/*` Subpath Modularity & Contract Hygiene

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-001`, `TDR-013`, `packages/core/package.json`, `packages/types/src/index.ts`, `scripts/build-packages.mjs`, `scripts/verify-pack.mjs`

## 1. Context

Audit of `@valdevra/core` and `@valdevra/types` surfaced three architectural regressions against Valdevra.js core values:

1. **Monolithic Core Bundle Weight (`LIGHTWEIGHT`, `PERFORMANCE`, `FAST`)**: `packages/core/package.json` exported only `.` and `./adapters`. As native UI rendering (`view.ts`), forms (`form.ts`), compiler (`compiler.ts`), styles (`styles.ts`), i18n (`i18n.ts`), SEO/A11y (`seoA11y.ts`), and security (`security.ts`) were added, `docs/TDR.md` still cited an outdated `~52 KB minified` figure while the actual root bundle measured `165.07 KB` minified (`169,032 B`).
2. **Incomplete Contract Layer (`COMPATIBLE`, `PROFESSIONAL`)**: `@valdevra/types` omitted type exports for `styles.ts`, `i18n.ts`, `seoA11y.ts`, `security.ts`, `signals.ts`, `validator.ts`, `store.ts`, `config.ts`, `env.ts`, `jobs.ts`, and `realtime.ts`.
3. **Repository Hygiene**: Stale nested `packages/types/packages/{cli,core,react,server,types}/LICENSE` artifacts remained checked into `packages/types/`.

## 2. Decision

1. **Expose 16 Granular Subpath Entrypoints in `@valdevra/core`**:
   Add `./signals`, `./validator`, `./di`, `./runtime`, `./store`, `./telemetry`, `./governance`, `./view`, `./form`, `./compiler`, `./styles`, `./i18n`, `./seo`, and `./security` alongside `.` and `./adapters`.
2. **Build `@valdevra/core` with esbuild ESM Code-Splitting (`splitting: true`, `chunks/[name]-[hash]`)**:
   Instead of emitting 16 disconnected single-file bundles (which would clone `signals.ts`'s `activeSubscriber` and `signalRegistry` state whenever two subpaths are loaded together), build all 16 subpaths together with shared internal ESM chunks so cross-subpath imports (`@valdevra/core/signals` + `@valdevra/core/view` + `@valdevra/core/form`) share one reactive signal graph while avoiding unrelated modules (`compiler`, `security`, `seo`, `styles`, etc.).
3. **Complete `@valdevra/types` Exports & Clean Stale Artifacts**:
   Remove `packages/types/packages/` and export all public contracts from all non-UI-specific `src/valdevra/*.ts` subsystems in `packages/types/src/index.ts`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Reduces focused browser/edge imports by **75.2%–98.4%** (`2.57 KB`–`40.94 KB` minified vs `165.07 KB` root barrel). `@valdevra/core` unpacked tarball also decreased from `1,212,591 B` to `1,165,853 B` by deduplicating `index.js` and `adapters.js` chunks. |
| **Independent** | Retains `0` external runtime dependencies across all 11 workspace packages and `0` React / `node:*` runtime imports in `@valdevra/core/*`. |
| **Compatible** | Preserves 100% backward compatibility on `@valdevra/core` root imports while supporting ESM, Node 22+ `createRequire`, `NodeNext` strict `.d.ts` (`skipLibCheck: false`), Edge Workers, and browser bundlers. |
| **Professional** | Aligns `@valdevra/core` exports with the modular subpath pattern already established in `@valdevra/ai-*` packages and closes contract parity in `@valdevra/types`. |
| **Performance** | Prevents unrelated parse/compiler/audit initialization paths from executing on minimal island/edge routes; avoids reactive graph duplication via shared ESM chunks. |
| **Secure** | Keeps security guards cleanly consumable via `@valdevra/core/security` and updates tarball checks in `verify-pack.mjs` to inspect actual esbuild `metafile` imports for `node:*`/`react-dom` leaks. |
| **Fast** | Smaller parse/eval footprints improve cold-start latency on Edge Workers and interactive islands. |
| **Stability** | Covered by 49 workspace tests + 24 compatibility tests + isolated consumer tarball checks (`pack:check`). |

## 4. Alternatives Considered

- **Independent `bundle: true` per subpath (no code-splitting)**: Rejected because `@valdevra/core/signals` and `@valdevra/core/view` would embed separate instances of `activeSubscriber`, silently breaking reactive updates when mixed.
- **Unbundled file-by-file `tsc` emit**: Rejected because several internal helpers live in `src/valdevra/*` outside `packages/core/src/`, and esbuild `splitting: true` handles subpath bundling + internal chunk sharing cleanly without publishing raw `src/` layouts as runtime entrypoints.
