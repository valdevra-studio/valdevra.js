# Get Started with Valdevra.js

This guide helps you choose a runtime, install the packages you need, and build a small portable HTTP handler. Use the linked package guides for detailed API references.

## 1. Choose a starting point

- **Portable server or Edge API:** use `@valdevra/core` and `@valdevra/server`.
- **React UI:** add `@valdevra/react` and compatible `react` / `react-dom` 18 or 19 peer dependencies.
- **AI features:** add only the `@valdevra/ai-*` packages your application needs. Keep provider credentials on the server; do not put secrets in browser bundles.
- **Scaffold a full application:** use `@valdevra/cli`. The generated Node starter requires Node.js `>=22.18.0` because it runs TypeScript directly with Node's native type stripping.

The framework repository itself supports Node.js `^20.19.0 || >=22.12.0`. A package's version in a source checkout does not guarantee that version is already published; check the npm registry before depending on a newly prepared release.

## 2. Install the portable server packages

```bash
npm install @valdevra/core @valdevra/server
```

## 3. Define a validated endpoint

The Fetch handler accepts standard Web `Request` objects and returns standard `Response` objects, so the same endpoint logic can be mounted in a Node adapter or an Edge runtime.

```ts
import { v } from '@valdevra/core';
import { createFetchHandler, defineEndpoint } from '@valdevra/server';

const createTask = defineEndpoint({
  id: 'create-task',
  summary: 'Create a task',
  method: 'POST',
  path: '/api/tasks',
  requestSchema: v.object({ title: v.string().min(1) }),
  handler: ({ body }) => ({ task: { title: body.title } }),
});

const handleRequest = createFetchHandler({ endpoints: [createTask] });

const response = await handleRequest(
  new Request('https://app.example/api/tasks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Review the release' }),
  })
);

if (!response.ok) {
  throw new Error(`Request failed with status ${response.status}`);
}

const result: unknown = await response.json();
console.log(result);
```

Add authentication, authorization, rate limits, and persistence according to your application's threat model. A schema validates input shape; it does not replace authorization or business-rule checks.

## 4. Add optional integrations

Install React bindings only in applications that use React. The browser-safe entry point is `@valdevra/react`; server rendering helpers are isolated in `@valdevra/react/server`.

Install AI packages individually. Provider adapters use Web `fetch`, but provider API keys must remain in trusted server-side code or a secret manager. See each package README for its exports and capabilities.

## 5. Test accessibility, SEO, and server probes

Use `@valdevra/core/testing` and `@valdevra/core/view` to assert semantic accessibility rules (headings, landmarks, forms, dialogs, tables, iframes, and meta-refresh guards) and SEO metadata/JSON-LD validity in unit tests alongside your endpoints:

```ts
import { expect, renderTestView } from '@valdevra/core/testing';
import { defineComponent, h } from '@valdevra/core/view';

const StatusBanner = defineComponent((props: { heading: string }) =>
  h('main', null, h('h1', null, props.heading), h('button', { type: 'button' }, 'Acknowledge'))
);

const rendered = renderTestView(StatusBanner, { heading: 'Release Ready' });
expect(rendered).toBeAccessible();
expect(rendered).toHaveValidSeo({
  meta: {
    title: 'Valdevra Release Ready',
    description: 'Check live service status, readiness probes, and release validation notes.',
    canonical: 'https://valdevra.dev/status',
    openGraph: { image: '/og/status.png' },
  },
});
rendered.unmount();
```

In Node.js production mode (`npm run build && npm run start`), the server also exposes cache-disabled `/livez` and drain-aware `/readyz` probes (switching to HTTP `503` while `SIGTERM` drains sockets) and can be verified end-to-end with `npm run test:production-server`.

## 6. Develop and verify

For a CLI-generated project (verified end-to-end by `npm run docs:check`):

```bash
npx @valdevra/cli create demo-app --target node --port 4321
cd demo-app
npx @valdevra/cli generate resource Task --fields title:string,done:boolean
npx @valdevra/cli generate view TaskCard
npx @valdevra/cli lint --json
npx @valdevra/cli build --target client --compile-only --json
npx @valdevra/cli preview --smoke --json
npx @valdevra/cli audit security --json
```

To run the generated server locally with Node.js `>=22.18.0`, install dependencies inside the starter and launch `npm run dev` (or `npm test` for its built-in Node test).

For changes to the Valdevra.js repository, install its locked dependencies and run the relevant package tests. Before preparing a release, run the full local gate:

```bash
npm run typecheck:strict
npm run test:workspaces
npm run test:compatibility
npm run docs:check
npm run release:dry-run
```

`release:dry-run` builds and verifies the packages and Studio application; it does not publish to npm. CI and the package-publishing workflow also run `bun audit`. See [Contributing](../CONTRIBUTING.md), the [Compatibility Matrix](../COMPATIBILITY.md), and the [Core SDK specification](CORE_SDK.md) for additional requirements.
