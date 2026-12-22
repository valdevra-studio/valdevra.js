# ADR-134: Validator `multipleOf` Guards, Workflow Cleanup Safety, Cloud Metadata Validation & Cron Range Check

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 132

## Context
Targeted cross-subsystem audits of `src/valdevra/validator.ts`, `src/valdevra/workflow.ts`, `src/valdevra/cloudArtifacts.ts`, and `src/valdevra/jobs.ts` uncovered four concrete correctness and resource-safety defects:
1. **Non-finite `multipleOf` & ratio overflow (`validator.ts`)**: `NumberSchema.multipleOf()` did not guard non-finite `step` values or non-finite `val / step` ratios (e.g., `1e308 / 1e-308 === Infinity`, where `Infinity - Infinity` yields `NaN` and silently passes `Math.abs(NaN) > 1e-9`), and `toJsonSchema()` emitted invalid non-finite or non-positive `multipleOf` values.
2. **Synchronous throw leak in `runWithTimeoutAndAbort()` (`workflow.ts`)**: Because `fn()` was invoked synchronously before `Promise.resolve(...)` returned, a synchronous throw bypassed `.then(...)` error handling and left the `AbortSignal` listener and `setTimeout` timer attached.
3. **Non-object cloud metadata JSON (`cloudArtifacts.ts`)**: Both S3/R2 `decodeMetaHeader()` and GCS metadata decoding could accept valid JSON primitives such as `null` or arrays `[]` in `valdevra-meta` headers instead of falling back to canonical header/object fields.
4. **Defense-in-depth multi-hyphen cron ranges (`jobs.ts`)**: `matchCronField()` destructured `[loRaw, hiRaw] = rangePart.split('-')` without verifying `rangeSegs.length === 2`, risking silent truncation of malformed `'1-2-3'` inputs if ever called directly.

## Decision
1. Added `!Number.isFinite(step) || step <= 0 || !Number.isFinite(val)` and `!Number.isFinite(ratio)` rejection guards in `NumberSchema.multipleOf()`, and only emit `multipleOf` in `toJsonSchema()` when finite and strictly positive.
2. Wrapped `Promise.resolve(fn()).then(...)` inside `try/catch` in `runWithTimeoutAndAbort()`, ensuring synchronous throws call `cleanup()` immediately and reject once.
3. Verified `parsed && typeof parsed === 'object' && !Array.isArray(parsed)` in both S3/R2 `decodeMetaHeader()` and GCS metadata decoding before sanitizing and returning metadata records.
4. Verified `rangePart.split('-').length === 2` in `matchCronField()` to match `validateCronFieldSyntax()`.

## Consequences
- `NumberSchema.multipleOf()` rejects invalid steps and overflowing division ratios cleanly and keeps emitted JSON Schema valid.
- Synchronously throwing workflow steps immediately detach abort listeners and clear timeout timers.
- Corrupt S3/R2 or GCS `valdevra-meta` payloads safely fall back to canonical object metadata instead of returning `null` or array records.
- Cron field matching strictly rejects malformed multi-hyphen ranges.
