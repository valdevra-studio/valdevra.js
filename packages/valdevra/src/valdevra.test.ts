import test from 'node:test';
import assert from 'node:assert/strict';
import { createValdevraApp, createToken, signal as rootSignal, computed as rootComputed, effect as rootEffect, v } from './index.ts';
import { createValdevraApp as coreCreateApp } from './core.ts';
import { signal as subSignal } from './signals.ts';
import { ProgressRing, computeProgressRingMetrics } from './ui.ts';
import { createIntegrationRegistry, secretRef, isSecretRef } from './integrations.ts';
import { createModelRegistry, createMockModel, createSimpleTextAgent, createRunner, createMemoryService, createMcpServer, defineEvalDataset } from './ai/index.ts';
import { createModelRouter } from './ai/models.ts';
import { createMemorySessionService } from './ai/agents.ts';
import { createInMemoryVectorStore } from './ai/memory.ts';
import { createInMemoryMcpTransport, createMcpClient } from './ai/protocols.ts';
import { createPromptInjectionGuardrail } from './ai/evals.ts';
import { ValdevraProvider } from './react/index.tsx';
import { renderReactElementToSsrDocument } from './react/server.tsx';
import { createFetchHandler, defineEndpoint } from './server/index.ts';
import { createMemoryArtifactBackend } from './server/adapters.ts';
import { runValdevraCli } from './cli/index.ts';
import type { VwfApplication } from './types.ts';

test('unified package root, ./core, and ./signals share one reactive graph and app runtime', async () => {
  const count = rootSignal(1);
  const doubled = rootComputed(() => count.get() * 2);
  let seen = 0;
  const stop = rootEffect(() => {
    seen = doubled.get();
  });
  count.set(4);
  stop();
  assert.equal(seen, 8);
  assert.equal(rootSignal, subSignal);
  assert.equal(createValdevraApp, coreCreateApp);

  const Greeting = createToken<string>('greeting');
  const app: VwfApplication = createValdevraApp({ config: { appName: 'unified-test' } });
  app.container.registerValue(Greeting, 'ok');
  await app.start();
  assert.equal(app.resolve(Greeting), 'ok');
  await app.stop();
});

test('unified package exposes modular UI, integrations, AI, server, React, and CLI subpaths', async () => {
  assert.equal(typeof ProgressRing, 'function');
  assert.equal(computeProgressRingMetrics(40).percent, 40);

  const integrations = createIntegrationRegistry();
  assert.ok(integrations);
  assert.equal(isSecretRef(secretRef('MY_KEY')), true);

  const model = createMockModel({ id: 'mock-unified', responses: ['hello'] });
  const registry = createModelRegistry().register(model);
  assert.ok(registry);
  assert.equal(createModelRouter({ models: [model] }).provider, 'router');

  const agent = createSimpleTextAgent({ name: 'unified_agent', handler: () => 'unified-ok' });
  const runner = createRunner({ appName: 'unified', agent, sessionService: createMemorySessionService() });
  const result = await runner.run({ userId: 'u1', message: 'ping' });
  assert.equal(result.finalText, 'unified-ok');

  const mem = createMemoryService();
  await mem.addEntry({ appName: 'unified', userId: 'u1', content: 'single package' });
  assert.equal((await mem.search('single package')).length, 1);
  assert.ok(createInMemoryVectorStore());

  const mcp = createMcpServer({ name: 'unified-mcp', tools: [] });
  assert.deepEqual(await createMcpClient({ transport: createInMemoryMcpTransport(mcp) }).listTools(), []);
  assert.ok(createPromptInjectionGuardrail().id);
  assert.equal(defineEvalDataset({ id: 'ds', name: 'DS', cases: [] }).id, 'ds');

  assert.equal(typeof ValdevraProvider, 'function');
  assert.equal(typeof renderReactElementToSsrDocument, 'function');
  assert.equal(typeof createMemoryArtifactBackend().put, 'function');

  const handler = createFetchHandler({
    endpoints: [
      defineEndpoint({
        id: 'ping',
        summary: 'Ping',
        method: 'POST',
        path: '/ping',
        requestSchema: v.object({ msg: v.string() }),
        handler: ({ body }) => ({ ok: true, msg: body.msg }),
      }),
    ],
  });
  const res = await handler(
    new Request('https://example.test/ping', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ msg: 'hi' }),
    })
  );
  assert.equal(res.status, 201);

  const exitCode = await runValdevraCli(['--version']);
  assert.equal(exitCode, 0);
});
