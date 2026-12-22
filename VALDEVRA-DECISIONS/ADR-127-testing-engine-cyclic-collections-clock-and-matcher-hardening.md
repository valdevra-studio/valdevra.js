# ADR-127: Testing Engine Cyclic Collections, Matcher Parity, FakeClock Bounds & Teardown Safety

## Status
Accepted

## Context
Auditing `@valdevra/core/testing` (`src/valdevra/testing.ts`) surfaced several subtle correctness and resilience bugs:
1. `deepEqualInternal()` passed a fresh `new WeakMap()` when recursing into `Set` and `Map` entries, dropping ancestor cycle state and causing `RangeError: Maximum call stack size exceeded` on cyclic `Set`/`Map` structures.
2. `matchObjectSubset()` added shared non-cyclic subset nodes to a `WeakSet` without deleting them on exit, causing repeated shared references (`{ a: ref, b: ref }`) to skip validating the second occurrence.
3. `matchesThrownError()` and `renderTestView().queryByText()` tested user-supplied `RegExp` instances directly without stripping `g`/`y` flags, causing stateful `lastIndex` flakiness across repeated calls.
4. `createSnapshotStore()` copied `options.initial` via `Object.entries()` without filtering `__proto__`, `constructor`, and `prototype` keys (unlike `importJson()`).
5. `toBeAccessible()` ignored an explicit `options.minScore` when `allowWarnings: true` or `ignoreCodes` was also specified (diverging from `toHaveValidSeo()`).
6. Async `.resolves.toHaveProperty(path, undefined)` and `.rejects.toHaveProperty(path, undefined)` dropped the explicit `undefined` argument because they checked `expectedValue !== undefined` instead of forwarding argument count.
7. `createFakeClock()` did not validate finite initial/system timestamps and allowed `setInterval(..., NaN)` to produce `runAt = NaN` timers that never fired or cleared.
8. `formatEachTitle()` threw on cyclic objects or `BigInt` values when formatting `%j`, `runWithTimeout()` did not clamp timeouts to the 32-bit timer limit (`2_147_483_647` ms), and `createTestSuite().run()` aborted remaining `afterAll` hooks if an earlier teardown hook threw.
9. `TestDomElementImpl` lacked `.remove()`, `capture`/`once` event-listener option parity, and duplicate-listener deduplication.

## Decision
1. **Cycle-safe `deepEqual()` & DAG-safe `matchObjectSubset()`**: Switched `deepEqualInternal()` tracking from `WeakMap` to per-call `Map<object, object>` so speculative `Set`/`Map` candidate checks clone ancestor state via `new Map(seen)`. Removed subset nodes from `seen` inside a `finally` block in `matchObjectSubset()`.
2. **Stateless regex matching**: Stripped `g` and `y` flags when testing `RegExp` values inside `matchesThrownError()` and `renderTestView().queryByText()`.
3. **Matcher & snapshot parity**: Filtered unsafe keys (`__proto__`, `constructor`, `prototype`) and non-string entries in `createSnapshotStore()` `initial` seeds; aligned `toBeAccessible()` `minScore` precedence with `toHaveValidSeo()`; forwarded `...propArgs` in async `toHaveProperty()` so explicit `undefined` is preserved.
4. **FakeClock & runner hardening**: Validated finite timestamps in `createFakeClock()` and `setSystemTime()`; normalized `setInterval()` delays `< 1` or non-finite to `1`; fell back to `serializeSnapshotValue()` for `%j` in `formatEachTitle()`; clamped `runWithTimeout()` to `[1, 2_147_483_647]` ms; ran all remaining `afterAll` hooks even if one throws, then rethrew the first teardown error.
5. **TestDOM parity**: Added `remove()`, `capture`/`once` option handling, and duplicate-listener deduplication on `TestDomElementImpl`.

## Consequences
- Cyclic `Set`/`Map` values compare deterministically without stack overflow.
- Shared object references in `toMatchObject()` are validated at every branch.
- `FakeClock`, `toBeAccessible()`, `.resolves.toHaveProperty()`, `afterAll`, and `TestDom` behave consistently under edge inputs.
- Zero impact on `@valdevra/core` root or `@valdevra/core/view` browser bundle budgets (`src/valdevra/testing.ts` lives solely in `@valdevra/core/testing`).

## Verification
- Added `Phase 119 (ADR-127)` regression test in `packages/core/src/core.test.ts` covering every fix above.
- Verified with `test:workspaces`, `test:compatibility`, `docs:check`, `workflows:check`, CLI `lint`/`audit --strict`/`doctor`, `pack:check`, `compile_applet`, and `lint_applet`.
