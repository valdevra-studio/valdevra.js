# ADR-186: ISR URL Whitespace/Protocol Hardening & `styles.ts` Picture Enum / `basePath` Trim Guards

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/staticRender.ts`, `src/valdevra/styles.ts`

## Context
During the `ADR-186` audit of Valdevra's ISR request resolution and responsive image / asset-manifest helpers, three concrete edge-case vulnerabilities were found:
1. **Whitespace-prefixed protocol-relative & non-`http(s)` URLs (`staticRender.ts`)**: `createIsrEngine().resolve()` checked raw `rawUrl.startsWith('//' | '/\\' | '\\')`, allowing leading whitespace such as `' //evil.example'` or `'\t/\\evil.example'` to bypass the check because WHATWG `new URL()` trims leading ASCII whitespace silently. Non-`http:`/`https:` schemes (`javascript:`, `file:`, `data:`) also parsed cleanly against the base URL and fell through as `404` instead of failing closed with `400`.
2. **Unescaped enum attributes in `renderResponsivePicture()` (`styles.ts`)**: `options.loading`, `options.decoding`, and `options.fetchPriority` were interpolated directly into HTML attribute strings without escaping or allowlisting, unlike every other attribute emitted by the helper.
3. **Untrimmed `basePath` in `buildAssetManifest()` (`styles.ts`)**: Leading/trailing whitespace on `options.basePath` (such as `'  //evil.example'`) bypassed `startsWith('//')` and produced malformed `'/ //evil.example/...'` URLs.

## Decision
1. Updated `createIsrEngine().resolve()` in `src/valdevra/staticRender.ts` to trim `rawUrl`, reject empty strings, C0/DEL control characters, `//`, `/\`, and `\`, and require `urlObj.protocol === 'http:' || urlObj.protocol === 'https:'` (returning HTTP `400`).
2. Allowlisted `loading` (`eager`/`lazy`), `decoding` (`async`/`sync`/`auto`), and `fetchPriority` (`high`/`low`/`auto`) in `renderResponsivePicture()` (`src/valdevra/styles.ts`), and trimmed `options.basePath` before trailing-slash stripping and validation in `buildAssetManifest()`.

## Verification
- Added `ADR-186` regression tests in `packages/server/src/server.test.ts` and `Phase 168` in `packages/core/src/core.test.ts`.
