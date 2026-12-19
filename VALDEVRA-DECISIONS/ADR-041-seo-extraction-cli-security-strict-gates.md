# ADR-041: SEO Extraction Fidelity, CLI Security Hardening & Strict Audit Gates

- **Status**: Accepted (`IMPLEMENTED` / `TESTED` / `VERIFIED`)
- **Date**: 2026-12-19
- **Phase**: Phase 46
- **Applies to**: `src/valdevra/seoA11y.ts` (`@valdevra/core/seo`), `src/valdevra/cli.ts` (`@valdevra/cli`), `server.ts`, `src/components/ProWorkbenches.tsx`, `packages/{core,cli,react}/src/*.test*`, `src/valdevra/valdevra.test.ts`

## Context
Three correctness, static-analysis, and interactive diagnostic gaps were identified following `ADR-040`:
1. **HTML SEO Extraction Fidelity & URL Validation (`src/valdevra/seoA11y.ts`)**: `extractSeoMetadataFromHtml()` sliced `<title>` text using `tokens[j].tagEnd - '</title>'.length`, even though `tokens[j].tagEnd` already pointed to the `<` start offset of `</title>`, truncating the final 8 characters of every extracted `<title>`. Its JSON-LD scanner also matched lowercase `</script>` literally instead of case-insensitive whitespace-tolerant closing tags, skipped Schema.org objects nested inside top-level JSON-LD arrays (`[{ ... }]`), did not decode `&#x27;` / `&#34;`, and `auditSeoMetadata()` did not validate `openGraph.url` or `twitter.image` schemes via `isSafeHttpOrRelativeUrl()`.
2. **CLI Static Security Scanner & Strict Warning Gate (`src/valdevra/cli.ts`)**: `valdevra audit` lacked a `--strict` flag to fail CI gates on warnings (`warningCount > 0`), and `valdevra audit security` / `lintValdevraProject()` lacked multi-line `/* ... */` block-comment tracking, `.innerHTML =` / `document.write(` sink detection, `secretKey` prefix checks, `rejectUnauthorized: false` / `NODE_TLS_REJECT_UNAUTHORIZED=0` TLS bypass detection (`SEC_STATIC_TLS_BYPASS`, `CWE-295`), and `valdevra-security-ignore` / `valdevra-lint-ignore` suppression parity.
3. **Interactive OpenGraph Image Diagnostics in Studio (`server.ts`, `src/components/ProWorkbenches.tsx`)**: The Studio `StylesI18nSeoWorkbench` SEO & A11y Diagnostics panel did not expose an interactive `Open Graph Image URL` input wired to `POST /api/valdevra/seo/sitemap` (`SEO_MISSING_OG_IMAGE` / `SEO_INVALID_OG_IMAGE`).

## Decision
1. **Fix HTML SEO Extraction & URL Validation (`src/valdevra/seoA11y.ts`)**:
   - Slice `<title>` text up to `tokens[j].tagEnd` directly, scan JSON-LD closing tags with `/<\s*\/\s*script\s*>/i`, extract objects inside top-level JSON-LD arrays, decode `&#x27;` / `&#34;` in `unescapeBasicHtmlEntities()`, and emit `SEO_INVALID_OG_URL` and `SEO_INVALID_TWITTER_IMAGE` when explicit `openGraph.url` or `twitter.image` values fail `isSafeHttpOrRelativeUrl()` (`@valdevra/core/seo`: `30.33 KB` min / `9.33 KB` gz).
2. **Harden CLI Security Rules & `--strict` Mode (`src/valdevra/cli.ts`)**:
   - Support `--strict` across `valdevra audit [universal|a11y|seo|security]` (`passed: errors === 0 && (!strict || warnings === 0)`), add multi-line `/* ... */` block-comment tracking, detect `.innerHTML =`, `document.write(`, `secretKey`, `rejectUnauthorized: false`, and `NODE_TLS_REJECT_UNAUTHORIZED=0` (`SEC_STATIC_TLS_BYPASS` / `VWF_LINT_TLS_BYPASS`), and support `valdevra-security-ignore` + `VWF_LINT_RAW_HTML` suppressions cleanly without self-matching diagnostic text.
3. **Expose Interactive OG Image Audit Controls (`server.ts`, `src/components/ProWorkbenches.tsx`)**:
   - Accept optional `ogImage` on `POST /api/valdevra/seo/sitemap` and wire `#vwf-seo-og-image` (`Open Graph Image URL`), `PASS`/`FAIL` status colors, and `focus-visible` outlines inside `StylesI18nSeoWorkbench`.

## Consequences
- `extractSeoMetadataFromHtml()`, `valdevra audit seo --strict`, and `expect().toHaveValidSeo()` preserve full `<title>` text, handle array and case-insensitive JSON-LD scripts accurately, and reject unsafe `og:url` / `twitter:image` URLs.
- Static lint and security audits run fail-closed across CI (`score=100/100`, `0` errors/warnings across all `173` source files under `--strict`), catching TLS verification bypasses and DOM XSS sinks without JSDoc or self-string false positives.
- Developers can test invalid/missing OpenGraph image states live inside the Studio SEO Workbench.
