# ADR-157: Reactive Array Truncation Notification & Form Prototype-Key Safety

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: `core.test.ts` Phase 151 (`ADR-157`)
- **Files**: `src/valdevra/signals.ts`, `src/valdevra/form.ts`, `packages/core/src/core.test.ts`

## Context
A read-only audit of `src/valdevra/rsc.ts`, `src/valdevra/signals.ts`, and `src/valdevra/form.ts` uncovered two runtime bugs plus one redundant branch:
1. In `src/valdevra/signals.ts`, shrinking a reactive array via direct `arr.length = n` assignment bumped `keysVersion` and updated the `'length'` signal, but left tracked numeric index signals (`propSignals.get('1')`, `propSignals.get('2')`, ...) stuck at their previous values instead of updating to `undefined`. Additionally, `effect.execute()` had a duplicate upstream-change guard with identical conditions.
2. In `src/valdevra/form.ts`, plain-object lookups across `fieldErrors`, `sync.errors`, `schemaFieldErrors`, `fileMetadata`, `validatingFields`, `dirtyFields`, `touchedFields`, `options.fileRules`, and `options.asyncValidators` used `key in obj` and unguarded bracket reads (`obj[key]`). For legitimate field names matching `Object.prototype` members (such as `toString` or `valueOf`), `getError()` returned `Object.prototype.toString`, `getFieldState().a11y['aria-invalid']` falsely evaluated to `'true'`, `getFirstErrorField()` returned `'toString'` on an empty error map, and `required` validation errors were silently skipped.

## Decision
1. In `src/valdevra/signals.ts`, update all tracked numeric index signals with index `>= obj.length` to `undefined` when `Array.isArray(obj) && prop === 'length'` in the `reactive()` Proxy `set` trap, and remove the redundant first `!hasAnySourceChanged(node)` guard in `effect.execute()`.
2. In `src/valdevra/form.ts`, introduce shared `hasOwn` (`Object.prototype.hasOwnProperty`) and `ownGet()` helpers and replace all `in` checks and direct bracket reads on plain-object form maps with own-property-guarded lookups.

## Verification
- Added `Phase 151 (ADR-157)` unit test in `packages/core/src/core.test.ts` covering reactive array `.length` truncation notifications and `toString`/`valueOf` form field error/a11y/validation/clear lifecycle.
- Verified with `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run pack:check`, `compile_applet`, `lint_applet`, and `npm run test:production-server`.
