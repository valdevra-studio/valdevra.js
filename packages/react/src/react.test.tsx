import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createToken } from '../../../src/valdevra/di.ts';
import { createValdevraApp } from '../../../src/valdevra/runtime.ts';
import { signal } from '../../../src/valdevra/signals.ts';
import {
  useService,
  useSignal,
  useValdevraApp,
  ValdevraIsland,
  ValdevraProvider,
  VwfErrorBoundary,
  VwfSuspenseBoundary,
} from './index.tsx';
import { renderReactElementToSsrDocument } from './server.tsx';

test('@valdevra/react: Provider, DI service hooks, signal hooks, ErrorBoundary, Island & React SSR', async () => {
  const EnvToken = createToken<{ region: string }>('Region');
  const app = createValdevraApp({ config: { appName: 'react-smoke' } });
  app.container.registerValue(EnvToken, { region: 'eu-west-2' });
  await app.start();

  const counter = signal(42);

  function DemoPanel() {
    const runtime = useValdevraApp();
    const env = useService(EnvToken);
    const [count] = useSignal(counter);
    return (
      <ValdevraIsland name="StatusCard" props={{ count, region: env.region }}>
        <span>{runtime.config.appName}</span>
        <strong>{env.region}</strong>
        <em>{count}</em>
      </ValdevraIsland>
    );
  }

  const markup = renderToStaticMarkup(
    <ValdevraProvider app={app}>
      <VwfErrorBoundary fallback={<p>Recovered</p>}>
        <VwfSuspenseBoundary fallback={<p>Loading...</p>}>
          <DemoPanel />
        </VwfSuspenseBoundary>
      </VwfErrorBoundary>
    </ValdevraProvider>
  );

  assert.ok(markup.includes('data-valdevra-island="StatusCard"'));
  assert.ok(markup.includes('react-smoke'));
  assert.ok(markup.includes('eu-west-2'));
  assert.ok(markup.includes('42'));

  const ssrHtml = renderReactElementToSsrDocument({
    element: (
      <ValdevraProvider app={app}>
        <DemoPanel />
      </ValdevraProvider>
    ),
    title: 'React SSR <Pro>',
    state: { count: 42 },
  });
  assert.ok(ssrHtml.includes('React SSR &lt;Pro&gt;'));
  assert.ok(ssrHtml.includes('__VALDEVRA_DATA__'));

  await app.stop();
});
