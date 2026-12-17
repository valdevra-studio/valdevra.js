# ADR-033: Reactive Forms Engine, Schema Combinators, Bidirectional FormData & React Form Hooks

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-035`, `src/valdevra/validator.ts`, `src/valdevra/form.ts`, `src/valdevra/adapters.ts`, `src/valdevra/react.tsx`, `packages/types/src/index.ts`, `packages/core/src/{validator,form,adapters,core.test}.ts`, `packages/react/src/{index,react.test}.tsx`, `src/components/ProWorkbenches.tsx`, `server.ts`, `scripts/verify-pack.mjs`

## 1. Context

Audit of **Phase 15** reactive forms (`@valdevra/core/form`), zero-dependency schema validation (`@valdevra/core/validator`), and `@valdevra/react` form integration identified key completeness gaps for multi-step production forms, server-validated `FormData` endpoints, and async validation flows:
- **Validator Async & Combinator Gaps**: `validator.ts` lacked native `safeParseAsync()` / `parseAsync()`, `.refineAsync()`, multi-issue `.superRefine()`, `v.discriminatedUnion()`, `v.tuple()`, `v.intersection()`, extended string/number/object/array combinators (`.nonempty()`, `.length()`, `.startsWith()`, `.endsWith()`, `.uuid()`, `.toLowerCase()`, `.toUpperCase()`, `.nonnegative()`, `.finite()`, `.multipleOf()`, `.merge()`, `.passthrough()`, `.catchall()`, `.getShape()`), and async `StandardSchemaV1` (`~standard`) propagation.
- **Form Path, Submission & Field Array Ergonomics**: `createForm()` needed unified bracket/dot path normalization (`canonicalizeFormPath('team[0].email') === 'team.0.email'`), fail-closed prototype-pollution path guards (`UNSAFE_PATH_KEYS`), bidirectional `FormData` serialization/hydration (`toFormData()`, `parseFormData()`, `fromFormData()`), complete field array operations (`prepend`, `swap`, `move`, `insert`, `replace`, `.length`), granular state mutators (`clearErrors`, `resetField`, `unregister`, `setValues`, `setInitialValues`, `validateFields`, overloaded `watch`), concurrent submission policies (`submitPolicy`: `'ignore-while-submitting' | 'abort-previous' | 'allow'`), uncontrolled HTML DOM element binding (`bindFormElement()`, `field.bind()`, `focusOnError`, `getFirstErrorField()`, `focus()`), and debounced `persistDraft` storage (`createMemoryFormDraftStorage()`, `saveDraft()`, `restoreDraft()`, `clearDraft()`).
- **React 18/19 Form Hooks**: `@valdevra/react` lacked first-class SSR-safe form hooks (`useForm()`, `useFormField()`, `useFieldArray()`) backed by `useSyncExternalStore` with cached snapshot memoization.

## 2. Decision

1. **Async Validation Pipeline & Combinators (`@valdevra/core/validator`, `@valdevra/core/adapters`)**:
   - Add `_isAsync` propagation, `safeParseAsync()`, `parseAsync()`, `.refineAsync()`, `.superRefine()`, `DiscriminatedUnionSchema` (`v.discriminatedUnion`), `TupleSchema` (`v.tuple`), and `IntersectionSchema` (`v.intersection`), plus extended string/number/object/array combinators (`nonempty`, `length`, `startsWith`, `endsWith`, `uuid`, `toLowerCase`, `toUpperCase`, `nonnegative`, `finite`, `multipleOf`, `merge`, `passthrough`, `catchall`, `getShape`, custom `ArraySchema` min/max messages).
   - Return native `Promise` or synchronous results on `~standard.validate` cleanly based on `_isAsync`, and add `safeParseAsync`/`parseAsync` delegation in `adaptSchema()`.
2. **Bidirectional `FormData`, Uncontrolled DOM Binding, Concurrency Policy & Draft Persistence (`@valdevra/core/form`)**:
   - Unify dot/bracket path handling (`canonicalizeFormPath()`), fail closed on `__proto__`/`constructor`/`prototype` segments (`UNSAFE_PATH_KEYS`), and add bidirectional `parseFormData()` + `form.fromFormData()` (with bracketed keys, numeric coercion, file grouping, and array/FormData discrimination).
   - Add `syncOwnedErrors` reconciliation across schema + async validation, synchronous `isSubmitting` / `submitAbortController` locking *prior* to `validateAll()` to make `submitPolicy` race-free, uncontrolled DOM wiring (`bindFormElement()`, `field.bind()`, `focusOnError`, `getFirstErrorField()`, `focus()`), `clearErrors()`, `resetField()`, `unregister()`, `setValues()`, `setInitialValues()`, `validateFields()`, overloaded `watch()`, full `fieldArray()` operations, and debounced `persistDraft` lifecycle helpers (`saveDraft()`, `restoreDraft()`, `clearDraft()`).
3. **Zero-Leakage `@valdevra/react` Form Hooks (`src/valdevra/react.tsx`)**:
   - Implement `useForm()`, `useFormField()`, and `useFieldArray()` over `useSyncExternalStore` using cached snapshot comparison for tear-free SSR + React 18/19 concurrent rendering.
   - Refactor `FormsCompilerWorkbench` in `src/components/ProWorkbenches.tsx` and `/api/valdevra/forms/submit` in `server.ts` onto the shared schema (including nested `team` array rules + cross-field `.superRefine()` static replica caps), `useForm()`, `useFieldArray()`, `Prepend Member`, and `Save Draft` / `Restore Draft` controls.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external runtime deps, zero React/`node:*` in `@valdevra/core`; `@valdevra/core/validator` compiles to **`22.97 KB` (`5,221 B` gzip)**, `@valdevra/core/form` to **`29.43 KB` (`10,351 B` gzip)**, and `@valdevra/react` to **`15.89 KB` (`5,850 B` gzip)**. |
| **Independent** | Self-contained schema combinators, async validation, `FormData` codec, DOM element binding, and signal form state engine with zero Zod/React-Hook-Form dependencies. |
| **Compatible** | Preserves sync `Schema.safeParse()`/`parse()`, backward-compatible `StandardSchemaV1` (`~standard`) contracts, progressive `<form action method>` enhancement, and full `@valdevra/types` parity. |
| **Professional** | Complete enterprise form workflows including field-array reordering, cross-field `.superRefine()`, async availability debouncing, uncontrolled DOM binding, focus-on-error ARIA recovery, and debounced draft persistence. |
| **Performance** | O(1) signal subscriptions, debounced async checks + `AbortController` race cancellation, shallow cached snapshots in `useForm()`/`useFormField()`, and synchronous submit locking. |
| **Secure** | Fail-closed prototype-pollution path blocking (`UNSAFE_PATH_KEYS`), sanitized HTML/ARIA bindings, validated upload file rules, and shared client/server `WorkspaceOnboardingFormSchema` verification. |
| **Fast** | Avoids redundant React re-renders via cached `useSyncExternalStore` snapshots while evaluating sync combinators immediately before firing debounced async predicates. |
| **Stability** | Race-free `submitPolicy` locking prevents double submissions, `ownedError` tracking avoids stomping manual server errors during keystrokes, and `destroy()` cleans timers/abort signals cleanly. |
