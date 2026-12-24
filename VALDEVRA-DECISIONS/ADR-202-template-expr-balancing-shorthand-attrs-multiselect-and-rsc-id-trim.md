# ADR-202: `<vwf-template>` Shorthand Booleans & Balanced Expressions, `MultiSelect` Options Guard & RSC Action ID Trimming

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 184

## Context

Continuing the rendering engine audit across the standalone compiler (`src/valdevra/compiler.ts`), remaining pro UI components (`src/valdevra/viewProComponents.ts`), and React Server Components handler (`src/valdevra/rsc.ts`) identified four real correctness defects:

1. `parseTemplateMarkup()` in `src/valdevra/compiler.ts` stored valueless shorthand attributes (e.g., `<input disabled />`) identically to quoted `"true"` attributes (e.g., `<div value="true">`), causing `templateNodesToHCode()` to emit bare boolean `true` instead of string `"true"` for quoted attributes.
2. Balanced `{...}` expression scanning in `parseTemplateMarkup()` counted raw `{` and `}` characters without skipping quoted string literals, template literals (including `${...}` interpolation), or comments, truncating valid expressions such as `{label ?? '}'}` or `onClick={() => emit(\`ok-\${a ? '}' : '{'}\`)}` and emitting broken JavaScript.
3. `MultiSelect` in `src/valdevra/viewProComponents.ts` invoked `props.options.find(...)` in `summaryText()` and `props.options.map(...)` in listbox rendering without an `Array.isArray(props.options)` guard, unlike sibling components (`TreeView`, `DescriptionList`, `FilterChips`).
4. `createRscHandler()` in `src/valdevra/rsc.ts` registered server actions under raw `action.id` while incoming `actionId` values from headers and JSON bodies were trimmed, allowing empty/whitespace-only IDs, duplicate trimmed IDs, and unreachable actions registered with accidental padding.

## Decision

- **`src/valdevra/compiler.ts`**:
  - Add `shorthand?: boolean` to `ParsedTemplateNode['attrs']`, set `shorthand: true` only for valueless attributes, and emit bare `true` in `templateNodesToHCode()` exclusively when `info.shorthand === true`.
  - Extract `readBalancedTemplateExpr()` to scan balanced `{...}` expressions while skipping single-/double-quoted strings, backslash escapes, template literals with nested `${...}` stacks, and `//` / `/* */` comments.
- **`src/valdevra/viewProComponents.ts` (`MultiSelect`)**:
  - Hoist `const safeOptions = Array.isArray(props.options) ? props.options : [];` and reuse it in both `summaryText()` and listbox option rendering.
- **`src/valdevra/rsc.ts` (`createRscHandler()`)**:
  - Trim `action.id` during action registration, reject empty/whitespace-only IDs, and detect duplicates and store entries under the normalized trimmed ID.

## Consequences

- Quoted `"true"` attributes in `<vwf-template>` compile to string literals (`"true"`), while valueless attributes continue compiling to boolean `true`.
- Expressions containing braces inside strings, template literals, or comments compile intact inside `<vwf-template>` attributes and children.
- `MultiSelect` degrades cleanly when passed non-array `options` values instead of throwing `TypeError`.
- `createRscHandler()` enforces consistent trimmed server action IDs across registration and dispatch.
- Verified with regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`242/242` passed), `npm run typecheck:strict`, `npm run docs:check`, `compile_applet`, and `lint_applet`.
