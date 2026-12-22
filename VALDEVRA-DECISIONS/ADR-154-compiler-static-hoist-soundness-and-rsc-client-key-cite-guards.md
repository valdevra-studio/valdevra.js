# ADR-154: Compiler Static Hoisting Soundness & RSC Client `key`/`cite`/`on*` Guards

- **Status**: Accepted & Verified
- **Date**: 2026-12-22
- **Phase**: Rendering Engine `R14` (Compiler Soundness & Flight Wire Security Parity)

## Context
A targeted audit of `src/valdevra/compiler.ts` and `src/valdevra/rscClient.tsx` uncovered two real correctness and defense-in-depth issues:

1. **Unsound static hoisting (`src/valdevra/compiler.ts`)**: `isStaticHInvocation()` only rejected arrow functions and a small hardcoded identifier list (`props|ctx|signal|computed|effect|form|onClick|onInput|onChange|onSubmit`). Any `h()` call referencing local variables (e.g., `h('div', { 'data-ttl': ttl }, 'ssr')`), shorthand props (`{ ttl }`), member accesses (`props.label`), other event handlers (`onKeyDown: handleKey`), or helper calls (`getLabel()`) was falsely hoisted to module top level, causing a runtime `ReferenceError`.
2. **Flight wire prop edge cases (`src/valdevra/rscClient.tsx`)**:
   - `URL_BEARING_PROPS` omitted `cite` (allowing `javascript:`/`vbscript:`/`data:` URLs on `<blockquote>`, `<q>`, `<del>`, `<ins>`).
   - `reconstructFlightNode()` did not skip `k === 'key'` when copying `rawProps` onto `cleanProps`, letting crafted Flight payloads overwrite the reconstructed element's `key`.
   - The non-function `on*` event guard (`/^on[A-Za-z]/`) did not cover bare `on` or case-insensitive variants consistently with `src/valdevra/view.ts`.

## Decision
1. Replace the blocklist regex in `isStaticHInvocation()` with a masked identifier scan that permits only literal keywords (`true`, `false`, `null`, `undefined`), nested `h(...)` calls, and plain object property keys (`key: value` preceded by `{` or `,`), while rejecting `=>`, `?`, `${`, member accesses (`.foo`), shorthand properties, and all free identifiers.
2. Add `'cite'` to `URL_BEARING_PROPS`, skip `k === 'key'` when rebuilding `cleanProps`, and widen the non-function event guard to `/^on(?:$|[A-Za-z])/i` in `src/valdevra/rscClient.tsx`.
3. Add regression tests in `packages/core/src/core.test.ts` (`Phase 148 (ADR-154)`) and `packages/react/src/react.test.tsx` (`ADR-154`).

## Consequences
- Zero runtime bundle size increase on `@valdevra/core`, `@valdevra/core/view`, or `@valdevra/core/ui`.
- Eliminates a class of runtime `ReferenceError` bugs produced by `hoistStatic: true` in `@valdevra/compiler`.
- Closes `cite` URL, `key` overwrite, and bare/lowercase `on*` parity gaps in `<ValdevraRscOutlet />`.
