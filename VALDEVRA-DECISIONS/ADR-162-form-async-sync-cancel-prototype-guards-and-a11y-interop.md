# ADR-162: Form Async-Sync Cancellation Race Fix, Prototype-Key Safety, Safe Draft Removal & View Interop A11y Parity

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: Phase 156

## Context
A follow-up audit of the reactive form engine (`src/valdevra/form.ts`) and view interoperability / static accessibility auditor (`src/valdevra/viewInterop.ts`) uncovered concrete correctness and safety defects:

1. **Stale async validators clobbering synchronous form errors (`src/valdevra/form.ts`)**: When a field with an in-flight or debounced async validator failed synchronous validation in `setValue()`, `validateField()`, `validateFields()`, or `validateAll()`, the previous async run was skipped instead of cancelled. When it later resolved `null`/`undefined`, it cleared the active synchronous error.
2. **Prototype-chain collisions in `form.ts`**:
   - `parseFormData()` checked `!files[canonPath]` without `hasOwn.call`, throwing `TypeError` when a file field was named `toString`.
   - `resolveSchemaErrorsAsync()` used `!(p in schemaFieldErrors)`, silently dropping async schema errors for prototype-named fields such as `toString`.
   - `setInitialValues()` read `dirtySnapshot[ck]` and `getFieldState()` read `touchedFields.get()[key]` / `dirtyFields.get()[key]` without own-property guards, reporting `true` for prototype keys.
3. **Uncaught storage error in `clearDraft()` (`src/valdevra/form.ts`)**: Unlike `saveDraft()` and `restoreDraft()`, `clearDraft()` invoked `draftStorage.removeItem()` without `try/catch`, risking uncaught exceptions in restricted storage environments during `handleSubmit()`.
4. **Empty `<For>` fallback ignored in `extractStaticAccessibleText()` (`src/valdevra/viewInterop.ts`)**: Checking `Array.isArray(eachRaw)` without `eachRaw.length > 0` skipped `props.fallback`, misreporting `<button><For each={[]} fallback="No items">...</For></button>` as missing an accessible name.
5. **Over-broad `disabled` focus suppression in `isFocusableElement()` (`src/valdevra/viewInterop.ts`)**: Browsers ignore `disabled` on non-native elements such as `<a href="/docs" disabled>` or `<div disabled tabindex="0">`, so suppressing focusability outside native controls (`button`, `input`, `select`, `textarea`) masked real `INVALID_ARIA_HIDDEN_FOCUSABLE` violations.

## Decision
- Add `cancelAsyncField(key)` inside `createForm()` to clear timers, abort the active `AbortController`, increment `asyncSeq`, and delete `validatingFields[key]`. Call it whenever sync validation fails on a field with an async validator in `setValue()`, `validateField()`, `validateFields()`, and `validateAll()`, and reuse it in `resetField()` and `remapArrayPathState()`.
- Guard `parseFormData()` (`!hasOwn.call(files, canonPath)`), `resolveSchemaErrorsAsync()` (`!hasOwn.call(schemaFieldErrors, p)`), `setInitialValues()` (`ownGet(dirtySnapshot, ck)`), and `getFieldState()` (`ownGet(touchedFields.get(), key)` / `ownGet(dirtyFields.get(), key)`).
- Wrap `draftStorage.removeItem()` in `try/catch` inside `clearDraft()`.
- Require `eachRaw.length > 0` before taking the non-empty `<For>` branch in `extractStaticAccessibleText()`.
- Restrict `disabled` focus suppression in `isFocusableElement()` to `button`, `input`, `select`, and `textarea`.

## Consequences
- Zero new runtime dependencies and `@valdevra/core` remains within its minified browser ESM bundle budget.
- Synchronous validation errors can never be erased by stale in-flight or debounced async validators.
- Form parsing, async schema mapping, initial-value preservation, and field state inspection are immune to `Object.prototype` key collisions.
- `clearDraft()` matches `saveDraft()`/`restoreDraft()` resilience in restricted browser storage contexts.
- Static render-tree accessibility checks match real browser focusability and `<For>` empty-fallback rendering.
