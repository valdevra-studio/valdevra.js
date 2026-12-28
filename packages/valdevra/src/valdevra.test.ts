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

test('unified package portable core subpaths cooperate on one shared runtime contract', async () => {
  const [
    adapters,
    storeMod,
    telemetryMod,
    governanceMod,
    runtimeMod,
    diMod,
    viewMod,
    formMod,
    compilerMod,
    stylesMod,
    i18nMod,
    seoMod,
    securityMod,
    testingMod,
    configMod,
    routerMod,
    dataMod,
  ] = await Promise.all([
    import('./adapters.ts'),
    import('./store.ts'),
    import('./telemetry.ts'),
    import('./governance.ts'),
    import('./runtime.ts'),
    import('./di.ts'),
    import('./view.ts'),
    import('./form.ts'),
    import('./compiler.ts'),
    import('./styles.ts'),
    import('./i18n.ts'),
    import('./seo.ts'),
    import('./security.ts'),
    import('./testing.ts'),
    import('./config.ts'),
    import('./router.ts'),
    import('./data.ts'),
  ]);

  assert.equal(typeof adapters.createMemoryCacheAdapter, 'function');
  assert.equal(typeof storeMod.createStore, 'function');
  assert.equal(typeof telemetryMod.createTracer, 'function');
  assert.equal(typeof governanceMod.createCapabilityRegistry, 'function');
  assert.equal(typeof runtimeMod.createValdevraApp, 'function');
  assert.equal(typeof diMod.createContainer, 'function');
  assert.equal(typeof viewMod.renderViewToString, 'function');
  assert.equal(typeof formMod.createForm, 'function');
  assert.equal(typeof compilerMod.compileValdevraSource, 'function');
  assert.equal(typeof stylesMod.scopeCss, 'function');
  assert.equal(typeof i18nMod.createI18n, 'function');
  assert.equal(typeof seoMod.auditSeoMetadata, 'function');
  assert.equal(typeof securityMod.buildSecurityHeaders, 'function');
  assert.equal(typeof testingMod.createTestSuite, 'function');
  assert.equal(typeof configMod.createConfigStore, 'function');
  assert.equal(typeof routerMod.createRouter, 'function');
  assert.equal(typeof dataMod.createDataClient, 'function');

  // Spot-check cohesive runtime interaction across ./router, ./view, ./security, and ./data
  assert.equal(createValdevraApp, runtimeMod.createValdevraApp);
  const router = routerMod.createRouter([{ path: '/hello/:name', name: 'hello' }]);
  const matched = router.match('/hello/valdevra');
  assert.equal(matched?.params.name, 'valdevra');
  const headers = securityMod.buildSecurityHeaders();
  assert.equal(headers['x-content-type-options'], 'nosniff');
  const rendered = viewMod.renderViewToString(viewMod.h('span', { className: 'ok' }, 'Unified'));
  assert.equal(rendered.html, '<span class="ok">Unified</span>');
  assert.equal(rendered.errorCount, 0);
});

test('unified package manifest declares zero runtime deps, public access, valid dist exports, and CLI shebang', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const pkgRoot = path.resolve(import.meta.dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8')) as {
    name: string;
    private?: boolean;
    publishConfig?: { access?: string };
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    bin?: Record<string, string>;
    exports: Record<string, Record<string, string>>;
  };

  assert.equal(pkg.name, 'valdevra');
  assert.equal(Boolean(pkg.private), false);
  assert.equal(pkg.publishConfig?.access, 'public');
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  for (const [dep, range] of Object.entries(pkg.peerDependencies ?? {})) {
    assert.equal(range.startsWith('workspace:'), false, `Unexpected workspace: range on peer ${dep}`);
  }
  assert.equal(pkg.bin?.valdevra, 'dist/cli/bin.js');

  const exportKeys = Object.keys(pkg.exports);
  assert.equal(exportKeys.length, 37);
  assert.equal((pkg.exports as Record<string, unknown>)['./package.json'], './package.json');
  const hasDist = fs.existsSync(path.join(pkgRoot, 'dist', 'index.js'));
  if (hasDist) {
    for (const [subpath, targets] of Object.entries(pkg.exports)) {
      if (typeof targets === 'string') {
        assert.equal(fs.existsSync(path.join(pkgRoot, targets)), true, `Missing export target ${subpath} -> ${targets}`);
        continue;
      }
      for (const [cond, relPath] of Object.entries(targets)) {
        const full = path.join(pkgRoot, relPath);
        assert.equal(fs.existsSync(full), true, `Missing export target ${subpath}[${cond}] -> ${relPath}`);
      }
    }
    const binHead = fs.readFileSync(path.join(pkgRoot, 'dist', 'cli', 'bin.js'), 'utf8').slice(0, 64);
    assert.equal(binHead.startsWith('#!/usr/bin/env node\n'), true);
  }
});

test('ADR-268/368: sandbox presets use unscoped valdevra and strip root, subpath, nested, and legacy @valdevra/* imports', async () => {
  const { executeValdevraSnippet, STUDIO_PRESETS } = await import('../../../src/valdevra/sandbox.ts');
  assert.equal(STUDIO_PRESETS.length, 12);
  for (const preset of STUDIO_PRESETS) {
    assert.equal(
      preset.code.includes('@valdevra/core') || preset.code.includes('@valdevra/valdevra'),
      false,
      `Preset "${preset.id}" still references scoped @valdevra/* package`
    );
    assert.equal(
      /from ['"]valdevra(?:\/|['"])/.test(preset.code),
      true,
      `Preset "${preset.id}" must import from public valdevra`
    );
  }

  const unifiedRes = await executeValdevraSnippet(`
    import { signal } from 'valdevra';
    import { scopeCss } from 'valdevra/styles';
    import type { Runner } from 'valdevra/ai/agents';
    import { createMemoryArtifactBackend } from 'valdevra/server/adapters';
    const count = signal(7);
    const scoped = scopeCss('.box { color: red; }', 'Box');
    return { count: count.get(), scopeId: scoped.scopeId };
  `);
  assert.equal(unifiedRes.ok, true, unifiedRes.error);
  assert.equal((unifiedRes.returnValue as { count: number }).count, 7);

  const legacyUnifiedRes = await executeValdevraSnippet(`
    import { signal } from '@valdevra/valdevra';
    return signal(21).get();
  `);
  assert.equal(legacyUnifiedRes.ok, true, legacyUnifiedRes.error);
  assert.equal(legacyUnifiedRes.returnValue, 21);

  const legacyCoreRes = await executeValdevraSnippet(`
    import { signal } from '@valdevra/core';
    return signal(42).get();
  `);
  assert.equal(legacyCoreRes.ok, true, legacyCoreRes.error);
  assert.equal(legacyCoreRes.returnValue, 42);

  const externalRes = await executeValdevraSnippet(`
    import fs from 'node:fs';
    return typeof fs;
  `);
  assert.equal(externalRes.ok, false);
});


