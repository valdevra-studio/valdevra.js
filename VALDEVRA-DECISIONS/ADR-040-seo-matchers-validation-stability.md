# ADR-040: SEO Testing Matchers, OG Image & JSON-LD Validation, and Server Timing Stability

- **Status**: Accepted (`IMPLEMENTED` / `TESTED` / `VERIFIED`)
- **Date**: 2026-12-19
- **Phase**: Phase 45
- **Applies to**: `@valdevra/core/testing`, `@valdevra/core/seo`, `@valdevra/types`, `packages/server/src/server.test.ts`, `scripts/test-production-server.mjs`, `docs/GETTING_STARTED.md`

## Context
Three verification and testing gaps remained after `ADR-039`:
1. **Integrated SEO Testing & Security Checks (`@valdevra/core/testing`, `@valdevra/core/seo`)**: While `@valdevra/core/testing` provided `expect().toBeAccessible()`, developers had to invoke `extractSeoMetadataFromHtml()` and `auditSeoMetadata()` manually to verify page SEO and structured data inside tests. In addition, `auditSeoMetadata()` did not flag unsafe `openGraph.image` URLs (`javascript:`, `data:`) or malformed/empty `<script type="application/ld+json">` blocks in HTML documents.
2. **Production Smoke HTML Verification (`scripts/test-production-server.mjs`)**: Production loopback verification checked `/robots.txt`, `/sitemap.xml`, and `og:image` serving, but did not assert that the served root HTML document emitted `<link rel="canonical">`, `>= 50`-character `<meta name="description">`, and parseable `WebApplication` JSON-LD metadata.
3. **Edge Compression vs Timeout Test Contention (`packages/server/src/server.test.ts`)**: Phase 21's compression and timeout test shared a single `createFetchHandler({ compress, timeoutMs: 25 })` instance across `CompressionStream('deflate')` and `/api/slow`, causing intermittent `504` timeouts during parallel CPU-bound workspace runs.

## Decision
1. **Hardened OG Image & JSON-LD Audits (`src/valdevra/seoA11y.ts`)**:
   - Validate `meta.openGraph.image` with `isSafeHttpOrRelativeUrl()` in `auditSeoMetadata()`, emitting `SEO_INVALID_OG_IMAGE` (`level: 'error'`) on unsafe/invalid URLs.
   - Validate every `<script type="application/ld+json">` element in audited HTML via `JSON.parse()`, emitting `SEO_INVALID_JSON_LD` (`level: 'error'`) for unclosed, empty, primitive, or malformed JSON-LD blocks (`@valdevra/core/seo`: `29.75 KB` min / `9.22 KB` gz).
2. **Integrated `expect().toHaveValidSeo()` Matcher (`src/valdevra/testing.ts`, `packages/types/src/index.ts`)**:
   - Export `ExpectSeoOptions` (`allowWarnings`, `ignoreCodes`, `minScore`, `meta`) and add `toHaveValidSeo(options?)` (sync, `.not`, and `.resolves`) supporting raw HTML strings, `renderViewToString()` `{ html }`, `renderTestView()` `{ ssrHtml }`, and `{ html?, meta? }` objects (`@valdevra/core/testing`: `78.76 KB` min / `25.60 KB` gz, zero external/`node:*` imports).
3. **Production HTML SEO Verification & Timeout Test Isolation (`scripts/test-production-server.mjs`, `packages/server/src/server.test.ts`)**:
   - Assert canonical URL, `>= 50`-character description, `<meta property="og:image">`, and parsed `WebApplication` JSON-LD (`"name": "Valdevra.js"`) on `/` in `scripts/test-production-server.mjs`.
   - Separate the Edge compression handler from the `timeoutMs` test handler in `packages/server/src/server.test.ts` and widen abort margins to eliminate CPU contention flakes.

## Consequences
- Component, SSR, and View test suites gain zero-dependency `expect().toHaveValidSeo()` assertions mirroring `expect().toBeAccessible()`.
- Malformed JSON-LD and unsafe OpenGraph image URLs fail SEO audits cleanly before deployment, and production smoke builds verify root HTML SEO structured data live.
- All 11 workspace test suites pass deterministically under concurrent verification runs.
