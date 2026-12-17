# ADR-025: Unified Testing Engine, Spies, Fake Clocks, Snapshots & HTTP/View Harnesses

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-027`, `src/valdevra/testing.ts`, `src/valdevra/testRunner.ts`, `src/valdevra/testHttp.ts`, `packages/core/src/testing.ts`, `packages/server/src/index.ts`, `packages/types/src/index.ts`

## 1. Context

Category 29 (Testing Infrastructure) of the Valdevra.js Master Project Prompt requires cohesive, zero-dependency testing primitives across core unit logic, Native View rendering, and HTTP/middleware integration endpoints. Previously:
- `src/valdevra/testRunner.ts` only exposed a minimal 6-matcher `expect()` (using naive `JSON.stringify` equality) and a bare `createTestSuite()` without lifecycle hooks, `.skip`/`.only`/`.todo`/`.each`, timeouts, spies/mocks, fake clocks, snapshots, or fixtures.
- `testRunner.ts` imported `createRouter` from `./router.ts` solely for `runBuiltInFrameworkTests()`, preventing `@valdevra/core` from exporting testing primitives cleanly without pulling server routing into browser bundles.
- No first-party HTTP/cookie/pipeline integration test client or reusable Native View DOM test harness existed, forcing tests to hand-roll mock DOM adapters inline.

## 2. Decision

1. **Portable Testing Core (`src/valdevra/testing.ts`, exported as `@valdevra/core/testing`)**:
   - Isolate browser/edge/node portable testing utilities in `src/valdevra/testing.ts` with zero `node:*`, `react`, or `router.ts` imports, preserving `@valdevra/core` runtime bundle size (`0` bytes added to `@valdevra/core` root) while exposing granular subpath `@valdevra/core/testing`.
   - Unify `src/valdevra/testRunner.ts` onto `testing.ts` while retaining `runBuiltInFrameworkTests()` for framework self-verification.
   - Implement `expect()` with structural circular-safe `deepEqual()` (supporting `Date`, `RegExp`, `Error`, `Map`, `Set`, `TypedArray`, key-order-agnostic plain objects, `.toStrictEqual`), `.not` negation, `.resolves`/`.rejects` async matchers, spy matchers (`toHaveBeenCalled*`, `toHaveReturnedWith`), `toHaveProperty`, `toMatchObject`, `toBeCloseTo`, and `toMatchSnapshot()`.
   - Provide `createSpy()` / `spyOn()` (with `.mockImplementationOnce`, `.mockResolvedValue`, `.mockRestore`), deterministic `createFakeClock()` (`tick`, `tickAsync`, `runAllTimers`, `install`/`uninstall`), JSON-serializable `createSnapshotStore()`, `createTestFixture()`, `adaptTestSuite()` (`TestRunnerAdapter`), and upgraded `createTestSuite()` (`describe`, `beforeAll`, `afterAll`, `beforeEach`, `afterEach`, `onTestFinished`, `it.skip`, `it.only`, `it.todo`, `it.each`, `AbortController` timeouts).
   - Add zero-jsdom Native View testing via `createTestDom()` and `renderTestView()` (`getByTestId`, `queryByText`, `click`, `input`, `ssrHtml`, `unmount`).
2. **Server HTTP & Middleware Test Client (`src/valdevra/testHttp.ts`, exported via `@valdevra/server` & `@valdevra/server/adapters`)**:
   - Implement `createTestHttpClient()` targeting Web Fetch handlers, `FetchHandlerOptions`, or `createPipeline()` middleware stacks.
   - Support automatic `cookieJar` (`Set-Cookie` tracking + `Max-Age=0` removal), query/JSON/form/Bearer helpers, and fluent response assertions (`expectStatus`, `expectHeader`, `expectCookie`, `expectJson`, `expectText`).

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies (`vitest`/`jest`/`jsdom`/`supertest` not required); isolated on `@valdevra/core/testing` (`34,530 B` minified browser) with `0` byte growth on `@valdevra/core` root runtime. |
| **Independent** | Bridges cleanly with `node:test`, `TestRunnerAdapter`, or standalone browsers/edge workers via portable Web Fetch and `DomDocumentAdapter`. |
| **Compatible** | Preserves existing `createTestSuite`/`expect`/`runBuiltInFrameworkTests` signatures while supporting Jest/Vitest-ergonomic matchers, spies, clocks, snapshots, and HTTP assertions. |
| **Professional** | Complete TypeScript exports (`@valdevra/types`, `skipLibCheck: false`, `NodeNext` verified), structured `TestRunReport` formatting, and deterministic snapshot ordering. |
| **Performance** | Zero-spawn in-memory Fetch/Pipeline execution and O(1) DOM node harness complete full verification in milliseconds. |
| **Secure** | Prototype-traversal guarded `toHaveProperty` path resolution, bounded `FakeClock` loop guards (`10,000` ticks), and cookie-jar parity checking real `Set-Cookie` headers. |
| **Fast** | Native ESM subpaths with shared chunks and zero AST/process overhead per test case. |
| **Stability** | Isolated `afterEach`/`onTestFinished` LIFO cleanup guarantees teardown execution even on failing or timed-out tests. |
