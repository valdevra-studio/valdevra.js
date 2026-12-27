# ADR-304: Sticky Regex Redaction Bypass Fixes (`guardrails`, `governance`) & Cloud Artifact Metadata/Size Bounds

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `SECURE`, `STABILITY`, `PERFORMANCE`, `LIGHTWEIGHT`

## Context

Under **Master Engineering Directive V8.0**, a cross-repository audit of dynamic `RegExp` flag handling, `atob()` decoders, and numeric bounds surfaced three concrete issues:

1. **`src/valdevra/ai/evals/guardrails.ts` (`redactWithRules` / `createPiiRedactionGuardrail`):** When a custom PII rule used a sticky regex (`/pattern/y` or `/pattern/gy`), `flags.includes('g') ? flags : flags + 'g'` preserved the `y` flag. Calling `String.prototype.replace()` on a `/gy` regex only matches starting at index `0`, silently leaking sensitive tokens anywhere later in the text. It also recompiled `new RegExp(...)` on every single input/output/tool string instead of once at guardrail construction.
2. **`src/valdevra/governance.ts` (`createSecretManager` / `redactText`):** Had the identical sticky-flag redaction bypass when callers passed `/secret/y` or `/secret/gy` in `options.redactPatterns`, and recompiled non-global patterns on every `redactText()` call.
3. **`src/valdevra/cloudArtifacts.ts` (`fromBase64Utf8`, `listObjectKeys`, `itemToMeta`):** Passed external S3/GCS base64 metadata header strings straight to `atob()` with no upper length bound, and validated `<Size>` / `item.size` with `Number.isFinite()` instead of `Number.isSafeInteger()`.

## Decision

1. **`src/valdevra/ai/evals/guardrails.ts`:** Normalize and precompile every PII rule once inside `createPiiRedactionGuardrail()` with `rule.pattern.flags.replace(/[gy]/g, '') + 'g'` (stripping sticky `y`, enforcing global `g`, and leaving the caller's `RegExp.lastIndex` untouched). Simplify `redactWithRules()` to reuse `rule.pattern` directly without per-string recompilation.
2. **`src/valdevra/governance.ts`:** Clone and normalize `options.redactPatterns` once at construction time (`new RegExp(p.source, \`\${p.flags.replace(/[gy]/g, '')}g\`)`), drop redundant `Array.from()` around `DEFAULT_SENSITIVE_KEYS`, merge the `requireSecretKey()` guard, and reuse compiled patterns directly in `redactText()` (preserving caller `RegExp.lastIndex` and keeping `@valdevra/core` and `@valdevra/valdevra` under their `153,600 B` gzip budget).
3. **`src/valdevra/cloudArtifacts.ts`:** Add `MAX_CLOUD_META_B64_LEN = 65_536` guard in `fromBase64Utf8()` before `atob()`, and switch S3 `<Size>` and GCS `item.size` checks from `Number.isFinite()` to `Number.isSafeInteger()`.

## Verification

- Added regression tests in `packages/ai-evals/src/ai-evals.test.ts` (sticky `/y` and `/gy` PII redaction + caller `lastIndex` preservation), `packages/core/src/core.test.ts` (sticky `redactPatterns` in `createSecretManager`), and `packages/server/src/server.test.ts` (`cloudArtifacts` base64 length bound and safe-integer S3 size check).
- Workspace suite reaches **`499`** tests (`468` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), **`295`** ADRs, and **`365`** Markdown docs.
