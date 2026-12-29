# ADR-395: Environment, SEO/A11y Tokenizer, Scoped CSS Regex & AI Protocol Boundary Hardening

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `src/valdevra/{env,seoA11y,styles}.ts`, `src/valdevra/ai/protocols/{security,openapi}.ts`, `packages/{core,ai-protocols}/src/*.test.ts`, `CHANGELOG.md`, analytics & status records

## Context

A follow-up audit across configuration detection, HTML accessibility tokenization, CSS scoping, and AI protocol boundary validation identified five concrete hardening and deduplication improvements:

1. `src/valdevra/env.ts`: `detectAppEnvironment()` coerced environment values with raw `String(raw)` and accepted control characters inside normalized environment names, allowing null-prototype or throwing-`toString` inputs to throw or pass malformed values downstream.
2. `src/valdevra/seoA11y.ts`: `tokenizeHtmlElements()` allocated a new `RegExp('<\\s*/\\s*' + tag + '\\s*>', 'i')` on every `<script>` or `<style>` tag encountered inside the HTML tokenizer loop.
3. `src/valdevra/ai/protocols/security.ts`: `sanitizeProtocolHeaders()` interpolated `rawKey.trim()` verbatim into its thrown `TOOL_VALIDATION_ERROR` message when control characters were detected, allowing raw `\r\n` or `\x00` bytes to enter error logs.
4. `src/valdevra/ai/protocols/openapi.ts`: the `properties` JSON Schema validation loop accessed `args[key]` without skipping `UNSAFE_POINTER_KEYS` or checking `own.call(args, key)`, risking prototype property lookups when a schema declares keys like `constructor` or `toString`.
5. `src/valdevra/styles.ts`: regex metacharacter escaping was duplicated inline in both `rewriteKeyframeReferences()` and `expandNestedSelector()`.

## Decision

1. In `src/valdevra/env.ts`, import `CONTROL_CHAR_RE` from `./htmlInternals.ts` and update `detectAppEnvironment()` to use `toSafeString(raw)` and fall back to `'development'` when empty or containing control characters.
2. In `src/valdevra/seoA11y.ts`, hoist `SCRIPT_CLOSE_RE` and `STYLE_CLOSE_RE` to module scope and select between them inside `tokenizeHtmlElements()`.
3. In `src/valdevra/ai/protocols/security.ts`, import `CONTROL_CHAR_GLOBAL_RE` and strip control characters from `rawKey` before interpolating it into the thrown error message in `sanitizeProtocolHeaders()`.
4. In `src/valdevra/ai/protocols/openapi.ts`, skip `UNSAFE_POINTER_KEYS.has(key) || !own.call(args, key)` in the `properties` validation loop.
5. In `src/valdevra/styles.ts`, extract a shared `escapeStyleRegex(text)` helper and reuse it in both `rewriteKeyframeReferences()` and `expandNestedSelector()`.
6. Add regression tests in `packages/core/src/core.test.ts` and `packages/ai-protocols/src/ai-protocols.test.ts` (`606 -> 608` workspace tests) and synchronize `CHANGELOG.md`, analytics, and status docs to `ADR-395` (`386` ADRs, `456` verified Markdown docs, `snap-0002-adr-395`).

## Consequences

- Environment detection, HTML accessibility tokenization, CSS scoping, protocol header error sanitization, and OpenAPI schema property validation are hardened against throwing/non-own/control-char inputs with reduced per-tag allocation and zero extra dependencies.
- External gates (`gitAvailable: false`, `pnpm` / Yarn Modern PnP, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live external provider credentials, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra/valdevra.js` vs `valdevra-studio/valdevra.js` `repository.url` mismatch) remain honestly open.
