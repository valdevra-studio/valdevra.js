# ADR-183: RSC `srcSet` Candidate Validation, `actionId` Normalization & `useDataQuery` Key Safety

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/rscClient.tsx`, `src/valdevra/rsc.ts`, `src/valdevra/react.tsx`

## Context
During the `ADR-183` audit of the React adapter and RSC Flight client/server boundary, three concrete gaps were identified:
1. **Unvalidated `srcSet` / `imageSrcSet` in `ValdevraRscOutlet` (`rscClient.tsx`)**: `URL_BEARING_PROPS` checked single-URL props (`href`, `src`, `action`, `cite`, etc.) but did not validate comma-separated candidate URLs in `srcSet` / `imageSrcSet`, allowing unsafe schemes (`javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml`, `/\...`) through Flight payloads.
2. **Inconsistent `actionId` trimming & blank rejection (`rscClient.tsx`, `rsc.ts`)**: `createRscHandler()` trimmed the `x-valdevra-action` header (`ADR-180`), but did not trim body `record.actionId` or reject blank/whitespace-only `actionId` with HTTP `400`. `callRscAction()` likewise forwarded untrimmed/empty `actionId` values.
3. **`useDataQuery` input serialization fallback (`react.tsx`)**: When `input` contained a `BigInt` or circular reference, `JSON.stringify()` threw and fell back to `String(input)` (`"[object Object]"`), collapsing distinct inputs into the same memo key.

## Decision
1. Added `SRCSET_PROPS` (`srcset`, `imagesrcset`) and `isSafeFlightSrcSet()` in `rscClient.tsx` to validate every candidate URL with `isSafeFlightUrl()` (preserving comma-bearing `data:image/*` payloads such as `data:image/png;base64,...`) and drop the prop fail-closed if any candidate is unsafe.
2. Normalized `actionId` with `.trim()` and rejected empty/whitespace-only or control-character `actionId` values in both `callRscAction()` (client) and `createRscHandler()` (server HTTP `400`).
3. Reused `safeInspectorJson(input ?? null)` inside `useDataQuery()` so `BigInt` and circular inputs produce deterministic, collision-free memo keys.

## Verification
- Added `ADR-183` regression tests in `packages/react/src/react.test.tsx` (`ValdevraRscOutlet` `srcSet`/`imageSrcSet` filtering + `data:image/png;base64` allow, `callRscAction` trim/blank rejection, `useDataQuery` `BigInt`/circular input) and `packages/server/src/server.test.ts` (`createRscHandler` body `actionId` trim + HTTP `400` on blank/missing `actionId`).
