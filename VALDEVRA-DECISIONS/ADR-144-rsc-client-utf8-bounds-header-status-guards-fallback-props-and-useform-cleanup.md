# ADR-144: RSC Flight Client UTF-8 Bounds, Action Header/Status Guards, Client-Ref `fallback` Prop Parity & `useForm` Cleanup

- **Date**: 2026-12-22
- **Status**: Accepted
- **Related**: `ADR-075`, `ADR-123`, `ADR-124`, `ADR-143`

## Context

Auditing Valdevra's optional React/RSC adapter (`src/valdevra/rscClient.tsx` and `src/valdevra/react.tsx`) surfaced five targeted correctness and hardening defects:

1. **`consumeRscFlightStream()` UTF-16 vs. UTF-8 buffer limit**: `maxBufferBytes` compared `buffer.length` (UTF-16 code units) rather than UTF-8 byte length, allowing multi-byte payloads (e.g., CJK text) to exceed `maxBufferBytes` by up to `3×`.
2. **`callRscAction()` mixed-case header override**: Spreading `options.headers` after `'content-type'` and `'x-valdevra-action'` let mixed-case caller headers (e.g., `X-Valdevra-Action` or `Content-Type`) duplicate or override protocol headers.
3. **`callRscAction()` non-2xx HTTP status masking**: Computing `ok: Boolean(parsed.ok ?? res.ok)` allowed a non-2xx response (e.g., HTTP `403` or `500`) carrying JSON `{ ok: true }` to report `ok: true`.
4. **`reconstructFlightNode()` dropping client component `fallback` props**: Stripping `fallback` unconditionally removed legitimate `fallback` props from registered client component references (`$L<id>`), even though `react.suspense` is already handled before prop filtering.
5. **`useForm()` cleanup closure & `useAiAgentRun()` reset session**:
   - In `useForm()`, the cleanup effect called `ownedRef.current?.form.destroy()`. When `hookOptions.key` changed, render replaced `ownedRef.current.form` with the new instance before the previous effect's cleanup ran, destroying the newly created form instead of the superseded one.
   - In `useAiAgentRun()`, `reset()` did not restore `activeSessionIdRef.current` back to `sessionId ?? 'studio-session'`.

## Decision

1. **`src/valdevra/rscClient.tsx`**:
   - Reuse a single `TextEncoder` inside `consumeRscFlightStream()` and enforce `maxBufferBytes` against UTF-8 byte length with an ASCII fast path (`buffer.length > maxBufferBytes || (buffer.length * 3 > maxBufferBytes && encoder.encode(buffer).byteLength > maxBufferBytes)`).
   - Construct request headers in `callRscAction()` via `new Headers(options.headers)` and explicitly `.set('content-type', 'application/json')` and `.set('x-valdevra-action', options.actionId)`.
   - Compute `ok: res.ok && Boolean(parsed.ok ?? true)` so non-2xx responses never report `ok: true`.
   - Restrict `fallback` prop stripping in `reconstructFlightNode()` to non-client-reference elements (`!isClientRef && k === 'fallback'`).
2. **`src/valdevra/react.tsx`**:
   - Capture the effect-scoped `form` instance in `useForm()` cleanup (`form.destroy()`) so changing `hookOptions.key` never destroys the newly created form.
   - Restore `activeSessionIdRef.current = sessionId ?? 'studio-session'` inside `useAiAgentRun().reset()`.

## Verification

- Added `ADR-144` regression test in `packages/react/src/react.test.tsx`.
- Verified `@valdevra/core` root browser bundle size is untouched (changes live exclusively in `@valdevra/react`).
- Run `compile_applet`, `lint_applet`, focused `@valdevra/react` tests, and full `npm run release:dry-run` (all 12 gates).
