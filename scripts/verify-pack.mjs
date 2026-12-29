import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as esbuild from 'esbuild';
import { execNpm } from './npm-cli.mjs';

const rootDir = process.cwd();
const packRoot = path.join(rootDir, '.tmp-pack');
const tarballsDir = path.join(packRoot, 'tarballs');
const consumerDir = path.join(packRoot, 'consumer');
const pkgNames = ['types', 'core', 'ai-core', 'ai-models', 'ai-agents', 'ai-memory', 'ai-protocols', 'ai-evals', 'react', 'server', 'cli'];

async function main() {
  fs.rmSync(packRoot, { recursive: true, force: true });
  try {
  fs.mkdirSync(tarballsDir, { recursive: true });
  fs.mkdirSync(path.join(consumerDir, 'node_modules', '@valdevra'), { recursive: true });

  const packedFiles = {};
  let expectedVersion = null;
  for (const name of pkgNames) {
    const pkgDir = path.join(rootDir, 'packages', name);
    const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    if (expectedVersion === null) {
      expectedVersion = pkgJson.version;
    } else {
      assert.equal(pkgJson.version, expectedVersion, `Version mismatch on @valdevra/${name}`);
    }
    if (pkgJson.peerDependencies?.['@valdevra/types']) {
      assert.equal(pkgJson.peerDependencies['@valdevra/types'], `^${expectedVersion}`);
    }
    if (pkgJson.peerDependencies?.['@valdevra/core']) {
      assert.equal(pkgJson.peerDependencies['@valdevra/core'], `^${expectedVersion}`);
    }
    if (pkgJson.peerDependencies?.['@valdevra/server']) {
      assert.equal(pkgJson.peerDependencies['@valdevra/server'], `^${expectedVersion}`);
    }

    const out = execNpm(['pack', '--pack-destination', tarballsDir, '--json'], {
      cwd: pkgDir,
      encoding: 'utf8',
    });
    const jsonStart = out.indexOf('[\n');
    const parsed = JSON.parse(jsonStart >= 0 ? out.slice(jsonStart) : out);
    const info = parsed[0];
    assert.ok(info?.filename, `npm pack failed for @valdevra/${name}`);
    const files = info.files.map((f) => f.path);
    assert.ok(files.includes('package.json'), `@valdevra/${name} tarball missing package.json`);
    assert.ok(files.includes('README.md'), `@valdevra/${name} tarball missing README.md`);
    assert.ok(files.includes('LICENSE'), `@valdevra/${name} tarball missing LICENSE`);
    assert.ok(files.includes('dist/index.js'), `@valdevra/${name} tarball missing dist/index.js`);
    assert.ok(files.includes('dist/index.d.ts'), `@valdevra/${name} tarball missing dist/index.d.ts`);
    assert.equal(
      files.some((f) => f.includes('.test.')),
      false,
      `@valdevra/${name} tarball must exclude test files`
    );

    if (name === 'core') {
      for (const sub of [
        'adapters',
        'signals',
        'validator',
        'di',
        'runtime',
        'store',
        'telemetry',
        'governance',
        'view',
        'ui',
        'form',
        'compiler',
        'styles',
        'i18n',
        'seo',
        'security',
        'testing',
        'config',
        'router',
        'data',
        'integrations',
      ]) {
        assert.ok(files.includes(`dist/${sub}.js`), `@valdevra/core tarball missing dist/${sub}.js`);
        assert.ok(files.includes(`dist/${sub}.d.ts`), `@valdevra/core tarball missing dist/${sub}.d.ts`);
      }
    }
    if (name === 'server') {
      assert.ok(files.includes('dist/adapters.js'), '@valdevra/server tarball missing dist/adapters.js');
      assert.ok(files.includes('dist/adapters.d.ts'), '@valdevra/server tarball missing dist/adapters.d.ts');
    }
    if (name === 'ai-core') {
      assert.ok(files.includes('dist/contracts.js'), '@valdevra/ai-core tarball missing dist/contracts.js');
      assert.ok(files.includes('dist/contracts.d.ts'), '@valdevra/ai-core tarball missing dist/contracts.d.ts');
      assert.ok(files.includes('dist/tools.js'), '@valdevra/ai-core tarball missing dist/tools.js');
      assert.ok(files.includes('dist/tools.d.ts'), '@valdevra/ai-core tarball missing dist/tools.d.ts');
    }
    if (name === 'ai-models') {
      for (const sub of ['openai', 'anthropic', 'gemini', 'ollama', 'router']) {
        assert.ok(files.includes(`dist/${sub}.js`), `@valdevra/ai-models tarball missing dist/${sub}.js`);
        assert.ok(files.includes(`dist/${sub}.d.ts`), `@valdevra/ai-models tarball missing dist/${sub}.d.ts`);
      }
    }
    if (name === 'ai-agents') {
      for (const sub of ['session', 'planner', 'runner', 'orchestration']) {
        assert.ok(files.includes(`dist/${sub}.js`), `@valdevra/ai-agents tarball missing dist/${sub}.js`);
        assert.ok(files.includes(`dist/${sub}.d.ts`), `@valdevra/ai-agents tarball missing dist/${sub}.d.ts`);
      }
    }
    if (name === 'ai-memory') {
      for (const sub of ['rag', 'artifacts', 'tools']) {
        assert.ok(files.includes(`dist/${sub}.js`), `@valdevra/ai-memory tarball missing dist/${sub}.js`);
        assert.ok(files.includes(`dist/${sub}.d.ts`), `@valdevra/ai-memory tarball missing dist/${sub}.d.ts`);
      }
    }
    if (name === 'ai-protocols') {
      for (const sub of ['mcp', 'openapi', 'a2a']) {
        assert.ok(files.includes(`dist/${sub}.js`), `@valdevra/ai-protocols tarball missing dist/${sub}.js`);
        assert.ok(files.includes(`dist/${sub}.d.ts`), `@valdevra/ai-protocols tarball missing dist/${sub}.d.ts`);
      }
    }
    if (name === 'ai-evals') {
      for (const sub of ['observability', 'guardrails', 'replay', 'eval']) {
        assert.ok(files.includes(`dist/${sub}.js`), `@valdevra/ai-evals tarball missing dist/${sub}.js`);
        assert.ok(files.includes(`dist/${sub}.d.ts`), `@valdevra/ai-evals tarball missing dist/${sub}.d.ts`);
      }
    }
    if (name === 'react') {
      assert.ok(files.includes('dist/server.js'), '@valdevra/react tarball missing dist/server.js');
      assert.ok(files.includes('dist/server.d.ts'), '@valdevra/react tarball missing dist/server.d.ts');
    }
    if (name === 'cli') {
      assert.ok(files.includes('dist/bin.js'), '@valdevra/cli tarball missing dist/bin.js');
      assert.equal(
        pkgJson.peerDependencies?.['@valdevra/server'],
        `^${expectedVersion}`,
        '@valdevra/cli must declare @valdevra/server peerDependency'
      );
    }

    const extractDir = path.join(consumerDir, 'node_modules', '@valdevra', name);
    fs.mkdirSync(extractDir, { recursive: true });
    execFileSync('tar', ['-xzf', path.join(tarballsDir, info.filename), '--strip-components=1', '-C', extractDir], {
      stdio: 'inherit',
    });
    packedFiles[name] = { size: info.size, unpackedSize: info.unpackedSize, count: files.length };
  }

  // Use copies when the host does not permit directory symlinks.
  for (const dep of ['react', 'react-dom', '@types']) {
    const srcDep = path.join(rootDir, 'node_modules', dep);
    const dstDep = path.join(consumerDir, 'node_modules', dep);
    if (fs.existsSync(srcDep)) {
      try {
        fs.symlinkSync(srcDep, dstDep, process.platform === 'win32' ? 'junction' : 'dir');
      } catch (error) {
        if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(error?.code)) throw error;
        fs.cpSync(srcDep, dstDep, { recursive: true, dereference: true });
      }
    }
  }

  fs.writeFileSync(
    path.join(consumerDir, 'package.json'),
    JSON.stringify({ name: 'valdevra-pack-consumer', private: true, type: 'module' }, null, 2),
    'utf8'
  );

  // Strict TypeScript config WITH allowImportingTsExtensions: false (default external consumer config!)
  fs.writeFileSync(
    path.join(consumerDir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          jsx: 'react-jsx',
          strict: true,
          skipLibCheck: false,
          noEmit: true,
        },
        include: ['smoke.ts', 'smoke-react.tsx'],
      },
      null,
      2
    ),
    'utf8'
  );

  fs.writeFileSync(
    path.join(consumerDir, 'smoke.ts'),
    `import type { VwfApplication, ScopedCssResult, SecurityAuditReport, SecurityHeadersConfig, HtmlSanitizeOptions, CsrfVerifyResult, RequestVerifyResult, I18nInstance, SeoAuditReport, DesignTokensResult, LocaleDetectionSource, FocusTrapOptions, EffectScope, WritableComputedSignal } from '@valdevra/types';
import { createValdevraApp, createToken, v, ValdevraValidationError, createCapabilityRegistry, defineCapability, createAuditLog, defineComponent, h, renderViewToString, createForm, compileValdevraSource, compileValdevraProject, scopeCss, compileCssModule, createI18n, generateSitemapXml, auditAccessibilityHtml, auditSecurityConfig, validateOutboundUrl, resolveSafePath, createTagCache, reactive, watch } from '@valdevra/core';
import { createMemoryCacheAdapter, createMemorySecretProvider } from '@valdevra/core/adapters';
import { signal as coreSubSignal, computed as coreSubComputed, writableComputed as coreSubWritableComputed, effect as coreSubEffect, effectScope as coreSubEffectScope, onScopeDispose as coreSubOnScopeDispose, createSelector as coreSubCreateSelector, readonly as coreSubReadonly, shallowReactive as coreSubShallowReactive } from '@valdevra/core/signals';
import { v as subV } from '@valdevra/core/validator';
import { createToken as subCreateToken, createContainer as subCreateContainer } from '@valdevra/core/di';
import { defineComponent as subDefineComponent, h as subH, renderViewToString as subRenderViewToString, renderValdevraPage as subRenderValdevraPage, Slot as subSlot, Portal as subPortal, memoComponent as subMemoComponent, useId as subUseId, hydrateView as subHydrateView, type HydrateViewOptions, type MountStats } from '@valdevra/core/view';
import { ProgressRing as subProgressRing, MultiSelect as subMultiSelect, Checklist as subChecklist, StatusDot as subStatusDot, JsonViewer as subJsonViewer, Sparkline as subSparkline, computeProgressRingMetrics as subComputeRing, toggleMultiSelectValue as subToggleMulti, computeChecklistProgress as subComputeChecklist, safeFormatJson as subSafeFormatJson } from '@valdevra/core/ui';
import { createForm as subCreateForm, parseFormData as subParseFormData, createMemoryFormDraftStorage as subCreateDraftStorage, canonicalizeFormPath as subCanonFormPath } from '@valdevra/core/form';
import { compileValdevraSource as subCompileSource, compileValdevraDualTarget as subCompileDualTarget, defineCompilerPlugin as subDefineCompilerPlugin } from '@valdevra/core/compiler';
import { scopeCss as subScopeCss, defineDesignTokens as subDefineDesignTokens, processCss as subProcessCss, createStyleRegistry as subCreateStyleRegistry, buildAssetManifestAsync as subBuildAssetManifestAsync } from '@valdevra/core/styles';
import { createI18n as subCreateI18n, buildHreflangAlternates as subBuildHreflangAlternates, detectLocaleFromRequest as subDetectLocale } from '@valdevra/core/i18n';
import { auditSeoMetadata as subAuditSeo, createFocusTrap as subCreateFocusTrap, normalizeCanonicalUrl as subNormalizeCanonicalUrl, generateSitemapIndexXml as subGenerateSitemapIndexXml } from '@valdevra/core/seo';
import { auditSecurityConfig as subAuditSec, buildSecurityHeaders as subBuildSecHeaders, sanitizeUrl as subSanitizeUrl, sanitizeHtmlSubset as subSanitizeHtml, safeJsonParse as subSafeJsonParse, createCsrfTokenManager as subCreateCsrf, createRequestSigner as subCreateReqSigner, createRateLimiter as subCreateRateLimiter, validateOutboundUrlAsync as subValidateOutboundAsync, constantTimeEqual as subConstEq } from '@valdevra/core/security';
import { createTestSuite as subCreateTestSuite, expect as subExpect, createSpy as subCreateSpy, createFakeClock as subCreateFakeClock, createSnapshotStore as subCreateSnapshotStore, renderTestView as subRenderTestView } from '@valdevra/core/testing';
import { defineConfigSchema as subDefineConfigSchema, parseDotEnv as subParseDotEnv, loadEnvHierarchy as subLoadEnvHierarchy, pickClientEnv as subPickClientEnv } from '@valdevra/core/config';
import { createTagCache as subCreateTagCache, buildCacheKey as subBuildCacheKey, createDistributedCache as subCreateDistributedCache, createTieredCache as subCreateTieredCache, createRequestCache as subCreateRequestCache, createCacheRegistry as subCreateCacheRegistry, checkCacheHealth as subCheckCacheHealth } from '@valdevra/core/store';
import { createTracer as subCreateTracer } from '@valdevra/core/telemetry';
import { createAuditLog as subCreateAuditLog } from '@valdevra/core/governance';
import { defineConfig as subDefineConfig } from '@valdevra/core/runtime';
import { defineTypedRoute as subDefineTypedRoute, createRouter as subCreateRouter, generateRouteManifest as subGenerateRouteManifest, createRouteRequestHandler as subCreateRouteRequestHandler, createRemoteRouteClient as subCreateRemoteRouteClient, bindBrowserRouter as subBindBrowserRouter, type TypedRouteDefinition, type RouteManifest, type NavigationTransitionState } from '@valdevra/core/router';
import { serializeWireData as subSerializeWire, deserializeWireData as subDeserializeWire, defineDataLoader as subDefineDataLoader, createDataClient as subCreateDataClient, defineAction as subDefineAction, createActionRegistry as subCreateActionRegistry, createActionHandler as subCreateActionHandler, createActionClient as subCreateActionClient, deferData as subDeferData, streamDeferredData as subStreamDeferredData, consumeDeferredStream as subConsumeDeferredStream, type DataClient, type ActionRunner } from '@valdevra/core/data';
import { createIntegrationRegistry as subCreateIntegrationRegistry, secretRef as subSecretRef, isSecretRef as subIsSecretRef, maskSecretValue as subMaskSecretValue } from '@valdevra/core/integrations';
import { createFetchHandler, defineEndpoint, validateBody, compileFileRoutes, buildHref, defineStaticRoute, buildStaticSite, createIsrEngine, createPasswordHasher, createSeedRunner, createTestHttpClient, createConnectionPool, createReadWriteDatabase, createDatabaseRegistry, createUnitOfWork, checkDatabaseHealth, createStorageDisk, createStorageRegistry, checkStorageHealth, responseCache, createRenderCache, resolveStaticAssetCachePolicy } from '@valdevra/server';
import { createMemoryArtifactBackend, createInstrumentedDriver, createRetryableDriver, createMemoryStorageAdapter, createArtifactStorageAdapter, createTieredCache as serverCreateTieredCache, createActionHandler as serverCreateActionHandler, createDataLoaderHandler as serverCreateDataLoaderHandler } from '@valdevra/server/adapters';
import { createModelRegistry, createMockModel, defineTool, createInvocationContext, createSimpleTextAgent } from '@valdevra/ai-core';
import { createAgentTool, createApprovalManager, createApprovalTool, createToolExecutor } from '@valdevra/ai-core/tools';
import type { AiModelAdapter } from '@valdevra/ai-core/contracts';
import { generateStructuredObject, createModelRouter } from '@valdevra/ai-models';
import { createOpenAiCompatibleModel } from '@valdevra/ai-models/openai';
import { createLlmAgent, createRunner } from '@valdevra/ai-agents';
import { createMemorySessionService } from '@valdevra/ai-agents/session';
import { createPlanReActPlanner } from '@valdevra/ai-agents/planner';
import { createSequentialAgent } from '@valdevra/ai-agents/orchestration';
import { createMemoryService } from '@valdevra/ai-memory';
import { createInMemoryVectorStore } from '@valdevra/ai-memory/rag';
import { createMemoryArtifactAccessor } from '@valdevra/ai-memory/artifacts';
import { createLoadMemoryTool } from '@valdevra/ai-memory/tools';
import { createMcpServer, createMcpClient, createInMemoryMcpTransport } from '@valdevra/ai-protocols/mcp';
import { createOpenApiToolset } from '@valdevra/ai-protocols/openapi';
import { createA2aServer, createRemoteA2aAgent } from '@valdevra/ai-protocols/a2a';
import { createAiObservabilityPlugin } from '@valdevra/ai-evals/observability';
import { createPromptInjectionGuardrail } from '@valdevra/ai-evals/guardrails';
import { createRecordingPlugin } from '@valdevra/ai-evals/replay';
import { defineEvalDataset, runAgentEvaluation } from '@valdevra/ai-evals/eval';
import { runValdevraCli, lintValdevraProject, inspectValdevraCache } from '@valdevra/cli';

const Token = createToken<string>('greeting');
const ExtSchemaPoint = subCreateContainer;
void ExtSchemaPoint;
const app: VwfApplication = createValdevraApp({ config: { appName: 'pack-smoke' }, strictDi: true });
app.container.registerValue(Token, 'hello-npm', { tags: ['boot'] });
const childDi = app.container.createChildContainer();
if (childDi.resolve(Token) !== 'hello-npm' || !childDi.hasTag('boot')) {
  throw new Error('Child DI resolution or tag lookup failed');
}
await app.start();
if (app.resolve(Token) !== 'hello-npm') throw new Error('DI failed');

const audit = createAuditLog({ signingSecret: 'pack-hmac-secret' });
await audit.recordAsync({ category: 'runtime', action: 'pack:boot', outcome: 'allowed' });
const cryptoCheck = await audit.verifyCryptographicIntegrity();
if (!cryptoCheck.valid || cryptoCheck.signedCount !== 1) throw new Error('HMAC audit check failed');

const caps = createCapabilityRegistry({ auditLog: audit });
caps.register(defineCapability({ id: 'smoke:ping', rateLimit: { maxCalls: 5, windowMs: 10_000 }, execute: () => ({ pong: true }) }));
const capRes = await caps.invoke('smoke:ping', {});
if (!(capRes.output as { pong: boolean }).pong || caps.getMetrics().totalInvocations !== 1) throw new Error('Capability failed');
const SmokeIsland = defineComponent<{ label: string }>(
  (props) => subH('span', { className: 'pack-badge', id: subUseId('pack') }, subH(subSlot, { fallback: props.label })),
  { name: 'SmokeIsland', island: true }
);
const MemoSmoke = subMemoComponent(SmokeIsland);
const nativeViewRes = renderViewToString(h(MemoSmoke, { label: 'ZeroReact' }), { idPrefix: 'pk' });
const nativePageHtml = subRenderValdevraPage({ title: 'Pack', body: subH('main', null, subH(subPortal, { target: null, ssrFallback: 'OK' })), nonce: 'pk-nonce' });
const checkHydrateOpts: HydrateViewOptions = { onMismatchStrategy: 'recover' };
const checkStatsShape: Partial<MountStats> = { nodesAdopted: 0 };
if (!nativeViewRes.html.includes('data-vwf-island="Memo(SmokeIsland)"') || !nativeViewRes.html.includes(':pk-pack-0:') || !nativePageHtml.includes('nonce="pk-nonce"') || typeof subHydrateView !== 'function' || !checkHydrateOpts || !checkStatsShape) {
  throw new Error('Native view SSR failed');
}
const memCache = createMemoryCacheAdapter();
await memCache.set('k', 'v');
const secProv = createMemorySecretProvider({ TOKEN: 'sec' });
if (secProv.getSecret('TOKEN') !== 'sec') throw new Error('Secret provider failed');
const artBackend = createMemoryArtifactBackend();
if (typeof artBackend.put !== 'function') throw new Error('Server adapter failed');

const mockModel: AiModelAdapter = createMockModel({ id: 'pack-mock', responses: ['{"ok":true}'] });
const aiModels = createModelRegistry().register(mockModel);
const structuredRes = await generateStructuredObject({
  model: mockModel,
  schema: v.object({ ok: v.boolean() }),
  request: { messages: [{ role: 'user', parts: [{ type: 'text', text: 'check' }] }] },
});
if (!structuredRes.data.ok) throw new Error('AI Models structured smoke failed');
const routedModel = createModelRouter({ models: [mockModel, createOpenAiCompatibleModel({ model: 'gpt-4o-mini', apiKey: 'k' })] });
if (routedModel.provider !== 'router') throw new Error('AI Models router failed');
const aiTool = defineTool({
  name: 'echo_tool',
  description: 'Echo label',
  parameters: v.object({ label: v.string() }),
  execute: ({ label }) => ({ echoed: label }),
});
const workerAgent = createSimpleTextAgent({ name: 'pack_worker', handler: () => 'worker-ok' });
const agentToolInst = createAgentTool({ agent: workerAgent });
const approvalMgr = createApprovalManager({ auditLog: audit });
const hitlTool = createApprovalTool({
  name: 'danger_op',
  description: 'Requires human sign-off',
  execute: () => ({ applied: true }),
});
const aiCtx = createInvocationContext({ agentName: 'pack_agent', models: aiModels, auditLog: audit });
const toolExec = createToolExecutor({ tools: [aiTool, agentToolInst, hitlTool], approvalManager: approvalMgr });
const aiExecOut = await toolExec.execute({ name: 'echo_tool', args: { label: 'vwf' }, invocation: aiCtx });
if ((aiExecOut.output as { echoed: string }).echoed !== 'vwf') throw new Error('AI Core ToolExecutor failed');
const agentExecOut = await toolExec.execute({ name: 'pack_worker', args: { request: 'run' }, invocation: aiCtx });
if ((agentExecOut.output as { text: string }).text !== 'worker-ok') throw new Error('AI Core AgentTool failed');
const aiSessions = createMemorySessionService();
const packLlm = createLlmAgent({ name: 'pack_llm', model: mockModel, planner: createPlanReActPlanner() });
const packSeq = createSequentialAgent({ name: 'pack_seq', subAgents: [workerAgent, packLlm] });
const packRunner = createRunner({ appName: 'pack', agent: packSeq, sessionService: aiSessions });
const runnerOut = await packRunner.run({ userId: 'u_pack', message: 'hi' });
if (!runnerOut.finalText.includes('true')) throw new Error('AI Agents Orchestration Runner failed');
const packMem = createMemoryService();
await packMem.addEntry({ appName: 'pack', userId: 'u_pack', content: 'Valdevra hybrid memory check' });
const packMemHits = await packMem.search('hybrid memory');
if (packMemHits.length !== 1) throw new Error('AI Memory search failed');
const packVec = createInMemoryVectorStore();
await packVec.upsertDocuments([{ id: 'd1', content: 'RAG check content' }]);
const packArt = createMemoryArtifactAccessor({ ownerId: 'u_pack' });
await packArt.save({ key: 'k.txt', data: 'ok' });
if (createLoadMemoryTool().name !== 'load_memory') throw new Error('AI Memory tool failed');

const mcpSrv = createMcpServer({ name: 'pack-mcp', tools: [aiTool] });
const mcpCli = createMcpClient({ transport: createInMemoryMcpTransport(mcpSrv) });
const mcpTools = await mcpCli.listTools();
if (mcpTools[0]?.name !== 'echo_tool') throw new Error('AI Protocols MCP failed');
const oapiTs = createOpenApiToolset({
  spec: {
    openapi: '3.1.0',
    servers: [{ url: 'https://api.example.test' }],
    paths: { '/ping': { get: { operationId: 'pingOp', summary: 'Ping' } } },
  },
});
if (oapiTs.listOperations().length !== 1) throw new Error('AI Protocols OpenAPI failed');
const a2aSrv = createA2aServer({ agent: workerAgent, url: 'https://agent.example.test/a2a' });
const remoteWorker = createRemoteA2aAgent({ name: 'remote_worker', inMemoryServer: a2aSrv, url: 'https://agent.example.test/a2a' });
const a2aRunner = createRunner({ appName: 'a2a-pack', agent: remoteWorker, sessionService: aiSessions });
const a2aRes = await a2aRunner.run({ userId: 'u_pack', message: 'hi' });
if (a2aRes.finalText !== 'worker-ok') throw new Error('AI Protocols A2A failed');

const obsPlugin = createAiObservabilityPlugin();
const recSession = createRecordingPlugin();
const evalGuard = createPromptInjectionGuardrail();
if (!evalGuard.id) throw new Error('AI Evals guardrail failed');
const evalDataset = defineEvalDataset({
  id: 'ds-pack',
  name: 'Pack Eval',
  cases: [{ id: 'c1', turns: ['hello'], expectedContains: ['worker-ok'] }],
});
const evalReport = await runAgentEvaluation({
  dataset: evalDataset,
  runner: createRunner({ appName: 'eval-pack', agent: workerAgent, plugins: [obsPlugin.plugin, recSession.plugin] }),
});
if (evalReport.passedCases !== 1 || obsPlugin.getTraces().length < 1 || recSession.getRecording().events.length === 0) {
  throw new Error('AI Evals smoke failed');
}

const schema = v.object({ name: v.string().min(2) });
const ep = defineEndpoint({
  id: 'hello-ep',
  summary: 'Hello endpoint',
  method: 'POST',
  path: '/api/hello',
  requestSchema: schema,
  handler: ({ body }) => ({ ok: true, name: body.name }),
});
const handler = createFetchHandler({ endpoints: [ep] });
const res = await handler(
  new Request('https://example.test/api/hello', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Valdevra' }),
  })
);
if (res.status !== 201) throw new Error('Expected 201');
const mw = validateBody(schema);
if (typeof mw.name !== 'string') throw new Error('Middleware missing');
if (typeof ValdevraValidationError !== 'function') throw new Error('Error class missing');
if (typeof runValdevraCli !== 'function') throw new Error('CLI missing');

const compiledFileEntries = compileFileRoutes(['src/routes/(marketing)/releases/[[version]].ts']);
if (compiledFileEntries[0]?.publicPattern !== '/releases/:version?') throw new Error('compileFileRoutes pack smoke failed');
if (buildHref('/releases/:version?', { version: '1.0.0' }) !== '/releases/1.0.0') throw new Error('buildHref pack smoke failed');
const packSsg = await buildStaticSite({
  routes: [defineStaticRoute({ path: '/hello', mode: 'isr', revalidateSeconds: 30, title: 'Hello', render: () => '<p>Hello</p>' })],
});
const packIsr = createIsrEngine({ routes: [defineStaticRoute({ path: '/hello', mode: 'isr', revalidateSeconds: 30, title: 'Hello', render: () => '<p>Hello</p>' })], initialArtifacts: packSsg.artifacts });
const packIsrHit = await packIsr.resolve('/hello');
if (packIsrHit.cacheStatus !== 'HIT') throw new Error('createIsrEngine pack smoke failed');

const packForm = createForm<{ slug: string; tags: Array<{ label: string }> }>({
  id: 'pack-form',
  schema: v
    .object({ slug: v.string().min(3), tags: v.array(v.object({ label: v.string().min(1) })) })
    .superRefine((vals, ctx) => {
      if (vals.slug === 'blocked') ctx.addIssue({ path: 'slug', message: 'Blocked slug' });
    }),
  persistDraft: { key: 'pack-draft', storage: subCreateDraftStorage(), debounceMs: 5 },
  initialValues: { slug: 'ok-app', tags: [{ label: 'v1' }] },
});
packForm.fieldArray<{ label: string }>('tags').append({ label: 'v2' });
const packFormRes = await packForm.validateAll();
const packParsedFd = subParseFormData([['slug', 'fd-app'], ['tags[0].label', 'v1']]);
if (!packFormRes.valid || packForm.values.get().tags.length !== 2 || packParsedFd.values.slug !== 'fd-app' || subCanonFormPath('tags.0.label') !== 'tags[0].label') {
  throw new Error('createForm pack smoke failed');
}
const asyncPackCheck = subV.string().refineAsync(async (s) => s.length >= 2, 'too short');
if (!(await asyncPackCheck.safeParseAsync('ok')).success) {
  throw new Error('Validator refineAsync pack smoke failed');
}
packForm.destroy();

const packCompiled = compileValdevraSource({
  file: 'PackView.tsx',
  source: \`export function PackView() { return <vwf-template><div><span>Hi</span></div></vwf-template>; }\`,
  target: 'client',
});
if (packCompiled.transforms.templatesCompiled !== 1 || !packCompiled.sourceMap?.mappings) {
  throw new Error('compileValdevraSource pack smoke failed');
}
const packBundle = compileValdevraProject({
  entry: 'src/main.ts',
  aliases: { '@/*': 'src/*' },
  plugins: [subDefineCompilerPlugin({ name: 'pack-plug' })],
  modules: [
    { file: 'src/main.ts', source: "export const ok = [() => import('@/a'), () => import('@/b')];" },
    { file: 'src/a.ts', source: "import { sh } from './sh'; export const a = sh(1);" },
    { file: 'src/b.ts', source: "import { sh } from './sh'; export const b = sh(2);" },
    { file: 'src/sh.ts', source: 'export const sh = (n: number) => n + 1; export const unusedPack = 0;' },
  ],
  treeShakeExports: true,
});
const packDual = subCompileDualTarget({
  entry: 'src/main.ts',
  modules: [{ file: 'src/main.ts', source: 'export const ok = 1;' }],
});
if (
  !packBundle.manifest.chunks.some((c) => c.kind === 'shared') ||
  (packBundle.manifest.dceReport.treeShakenExports ?? 0) < 1 ||
  packDual.server.manifest.target !== 'server'
) {
  throw new Error('compileValdevraProject Phase 39 pack smoke failed');
}

const packScopedCss = scopeCss('.box { color: blue; & .inner { gap: 4px; } }', 'PackCard');
if (!packScopedCss.css.includes(packScopedCss.scopeAttr) || !packScopedCss.css.includes('.inner')) throw new Error('scopeCss pack smoke failed');
const packTokens: DesignTokensResult<{ accent: string }> = subDefineDesignTokens({ prefix: 'pk', tokens: { accent: '#4f46e5' } });
const packProc = subProcessCss('.btn { user-select: none; }', { componentName: 'PackBtn', vendorPrefix: true, minify: true });
const packStyleReg = subCreateStyleRegistry();
packStyleReg.register('t', packTokens.css, { layer: 'tokens' });
const packSriManifest = await subBuildAssetManifestAsync([{ path: 'btn.css', content: packProc.css, preload: true, preloadAs: 'style', fetchPriority: 'high' }]);
const packCssMod = compileCssModule('.pill { padding: 4px; }', 'Pack.module.css');
if (!packCssMod.classes.pill?.startsWith('pill__') || !packProc.css.includes('-webkit-user-select:none') || !packStyleReg.toStyleTag({ nonce: 'n' }).includes('nonce="n"') || !packSriManifest.entries['btn.css']?.integrity?.startsWith('sha256-')) {
  throw new Error('Phase 40 styles pack smoke failed');
}
const packI18n = createI18n({
  defaultLocale: 'en',
  supportedLocales: ['en', 'ar'],
  initialLocale: 'ar',
  messages: { en: { hi: 'Hi' }, ar: { hi: 'مرحباً' } },
});
const packLocaleSrc: LocaleDetectionSource = subDetectLocale({ url: 'https://valdevra.dev/ar/docs', headers: {} }, { supportedLocales: ['en', 'ar'], defaultLocale: 'en' }).source;
const packHreflangs = subBuildHreflangAlternates({ baseUrl: 'https://valdevra.dev', path: '/docs', locales: ['en', 'ar'], defaultLocale: 'en' });
if (packI18n.direction.get() !== 'rtl' || packI18n.t('hi') !== 'مرحباً' || packLocaleSrc !== 'path' || packHreflangs.length !== 3) {
  throw new Error('Phase 40 i18n pack smoke failed');
}
const packSitemap = generateSitemapXml([{ loc: 'https://valdevra.dev/' }]);
const packSmIndex = subGenerateSitemapIndexXml([{ loc: 'https://valdevra.dev/sitemap.xml' }]);
const packCanon = subNormalizeCanonicalUrl('https://valdevra.dev/docs/?utm_source=pack#h', { trailingSlash: 'strip' });
const packTrapOpts: FocusTrapOptions = { initialId: 'b1' };
const packTrap = subCreateFocusTrap(['b1', 'b2'], packTrapOpts);
if (!packSitemap.includes('<loc>https://valdevra.dev/</loc>') || !packSmIndex.includes('<sitemapindex') || packCanon !== 'https://valdevra.dev/docs' || packTrap.handleKeyDown('Tab').nextId !== 'b2') {
  throw new Error('Phase 40 SEO/FocusTrap pack smoke failed');
}
const packA11y = auditAccessibilityHtml('<html lang="en"><body><main><h1>OK</h1></main></body></html>');
if (!packA11y.passed) throw new Error('auditAccessibilityHtml pack smoke failed');

if (validateOutboundUrl('http://127.0.0.1', { allowHttp: true }).ok) throw new Error('validateOutboundUrl pack smoke failed');
if (resolveSafePath('/srv', 'a/b.txt').safeRelativePath !== 'a/b.txt') throw new Error('resolveSafePath pack smoke failed');
if (auditSecurityConfig({ corsOrigin: '*' }).passed) throw new Error('auditSecurityConfig pack smoke failed');
const packSecHdrsCfg: SecurityHeadersConfig = { crossOriginOpenerPolicy: 'same-origin', crossOriginResourcePolicy: 'same-origin' };
const packSecHdrs = subBuildSecHeaders(packSecHdrsCfg);
const packSanOpts: HtmlSanitizeOptions = { allowDataImages: false };
const packHtmlCleaned = subSanitizeHtml('<scr<script>ipt>evil()</script><a href="javascript&#58;alert(1)">ok</a>', packSanOpts);
const packProtoObj = subSafeJsonParse<{ ok: number }>('{"__proto__":{"x":1},"ok":41}');
const packCsrfMgr = subCreateCsrf({ secret: 'pack_csrf_secret_32_bytes_minimum_key' });
const packCsrfIssued = await packCsrfMgr.issueToken('u1');
const packCsrfCheck: CsrfVerifyResult = await packCsrfMgr.verifyToken(packCsrfIssued.token, packCsrfIssued.token);
const packReqSigner = subCreateReqSigner({ secret: 'pack_hmac_secret_32_bytes_minimum' });
const packSig = await packReqSigner.sign('{"v":41}');
const packSigCheck: RequestVerifyResult = await packReqSigner.verify({ payload: '{"v":41}', headerValue: packSig.headerValue });
const packRateLim = subCreateRateLimiter({ windowMs: 1000, max: 2 });
const packDnsBlocked = await subValidateOutboundAsync('https://rebind.valdevra.dev', { resolveDns: async () => ['169.254.169.254'] });
if (
  packSecHdrs['cross-origin-opener-policy'] !== 'same-origin' ||
  packHtmlCleaned.includes('<script') ||
  subSanitizeUrl('javascript&#58;alert(1)') !== '#blocked' ||
  Object.prototype.hasOwnProperty.call(packProtoObj, '__proto__') ||
  !packCsrfCheck.valid ||
  !packSigCheck.valid ||
  !packRateLim.consume('k').allowed ||
  packDnsBlocked.ok ||
  !subConstEq('vwf41', 'vwf41')
) {
  throw new Error('Phase 41 @valdevra/core/security pack smoke failed');
}
const packTagCache = createTagCache({ maxEntries: 4 });
packTagCache.set('k', 1, { tags: ['t'] });
if (packTagCache.invalidateTag('t') !== 1) throw new Error('createTagCache pack smoke failed');
const packProxy = reactive({ n: 1 });
let packWatched = 0;
const stopPackWatch = watch(() => packProxy.n, (vNext) => { packWatched = vNext; });
packProxy.n = 7;
stopPackWatch();
if (packWatched !== 7) throw new Error('reactive/watch pack smoke failed');
const packHasher = createPasswordHasher({ iterations: 10_000 });
const packHash = await packHasher.hashPassword('ValdevraPack#1');
if (!(await packHasher.verifyPassword('ValdevraPack#1', packHash))) throw new Error('createPasswordHasher pack smoke failed');
const packSeeds = createSeedRunner([{ id: 's1', run: () => 1 }]);
if ((await packSeeds.run({}))[0]?.status !== 'seeded') throw new Error('createSeedRunner pack smoke failed');
const packIntReg = subCreateIntegrationRegistry();
const packRef = subSecretRef('api_key');
if (!packIntReg || !subIsSecretRef(packRef) || subMaskSecretValue('sk_test_1234567890') === 'sk_test_1234567890') {
  throw new Error('@valdevra/core/integrations pack smoke failed');
}

// Verify modular @valdevra/core/* subpaths share the exact reactive signal graph
const subCount = coreSubSignal(3);
const subDoubled = coreSubComputed(() => subCount.get() * 2);
let subObserved = 0;
const stopSubEff = coreSubEffect(() => {
  subObserved = subDoubled.get();
});
subCount.set(5);
stopSubEff();
if (subObserved !== 10 || subV.string().safeParse('ok').success !== true) throw new Error('Core subpaths failed');

// Phase 42 zero-glitch Diamond DAG, effectScope, writableComputed, createSelector, readonly & reactive Map smoke
const dSrc = coreSubSignal(2);
const dLeft = coreSubComputed(() => dSrc.get() * 2);
const dRight = coreSubComputed(() => dSrc.get() + 10);
let dRuns = 0;
const dSum = coreSubComputed(() => {
  dRuns += 1;
  return dLeft.get() + dRight.get();
});
const rwNum: WritableComputedSignal<number> = coreSubWritableComputed({
  get: () => dSrc.get() * 10,
  set: (val) => dSrc.set(Math.floor(val / 10)),
});
let scopeCleanups = 0;
const pkScope: EffectScope = coreSubEffectScope();
const pkMap = reactive(new Map<string, number>([['active', 1]]));
const pkSelector = coreSubCreateSelector(() => pkMap.get('active') ?? 0);
let selHitRuns = 0;
pkScope.run(() => {
  coreSubOnScopeDispose(() => { scopeCleanups += 1; });
  coreSubEffect(() => {
    if (pkSelector(2)) selHitRuns += 1;
  });
});
rwNum.set(40); // dSrc=4 -> dLeft=8, dRight=14 -> dSum=22 without glitch
pkMap.set('active', 2);
pkScope.stop();
const roObj = coreSubReadonly({ nested: { v: 1 } });
const shObj = coreSubShallowReactive({ nested: { v: 1 } });
if (
  dSum.get() !== 22 ||
  dRuns !== 2 ||
  scopeCleanups !== 1 ||
  selHitRuns !== 1 ||
  isNaN(roObj.nested.v) ||
  shObj.nested.v !== 1
) {
  throw new Error('Phase 42 @valdevra/core/signals pack smoke failed');
}

const subAppView = subRenderViewToString(subH(subDefineComponent(() => subH('p', null, () => String(subCount.get()))), null));
const subUiView = subRenderViewToString(subH(subProgressRing, { label: 'Pack Progress', value: 50 }));
if (!subUiView.html.includes('role="progressbar"') || subComputeRing(50).percent !== 50 || subToggleMulti(['a'], 'b').length !== 2 || subComputeChecklist([{ checked: true }]).percent !== 100 || !subSafeFormatJson({ n: 1n }).includes('1n') || typeof subMultiSelect !== 'function' || typeof subChecklist !== 'function' || typeof subStatusDot !== 'function' || typeof subJsonViewer !== 'function' || typeof subSparkline !== 'function') throw new Error('Packed @valdevra/core/ui smoke failed');
if (!subAppView.html.includes('5')) throw new Error('Cross-subpath view reactivity failed');
const subCssRes: ScopedCssResult = subScopeCss('.x{color:red}', 'SubCard');
const subSecRes: SecurityAuditReport = subAuditSec({ corsOrigin: ['https://valdevra.dev'] });
const subSeoRes: SeoAuditReport = subAuditSeo({ title: 'Valdevra Pro Subpath', description: 'Modular subpath verification for SEO diagnostics check.' });
const subI18nInst: I18nInstance = subCreateI18n({ defaultLocale: 'en', messages: { en: { ok: 'OK' } } });
const subDiTok = subCreateToken<number>('SubDi');
const subDi = subCreateContainer().registerValue(subDiTok, 42);
const subForm = subCreateForm({ id: 'sub-f', initialValues: { a: '1' } });
subForm.destroy();
if (!subCssRes.scopeAttr || subSecRes.score < 0 || !subSeoRes || subI18nInst.t('ok') !== 'OK' || subDi.resolve(subDiTok) !== 42 || typeof subCompileSource !== 'function' || typeof subCreateTagCache !== 'function' || typeof subCreateTracer !== 'function' || typeof subCreateAuditLog !== 'function' || typeof subDefineConfig !== 'function') {
  throw new Error('Modular @valdevra/core/* subpath sanity failed');
}

if (typeof lintValdevraProject !== 'function' || typeof inspectValdevraCache !== 'function') {
  throw new Error('CLI lint/cache API missing');
}
const cliCacheCheck = inspectValdevraCache('.');
if (cliCacheCheck.totalFiles !== 0) {
  throw new Error('inspectValdevraCache pack smoke failed');
}

const testPackSuite = subCreateTestSuite('Pack Testing Smoke');
const packSnapStore = subCreateSnapshotStore();
testPackSuite.it('verifies spies, fake clock, snapshots, and Native View testing', () => {
  const clock = subCreateFakeClock(1000);
  const fn = subCreateSpy((n: number) => n * 2);
  subExpect(fn(4)).toBe(8);
  subExpect(fn).toHaveBeenCalledWith(4);
  clock.tick(250);
  subExpect(clock.now()).toBe(1250);
  subExpect({ ok: true, at: 1250 }).toMatchSnapshot('pack-snap', packSnapStore);
  const viewRes = subRenderTestView(subH(SmokeIsland, { label: 'ViewTest' }));
  subExpect(viewRes.text()).toContain('ViewTest');
  viewRes.unmount();
});
const testPackRep = await testPackSuite.run({ snapshotStore: packSnapStore });
if (testPackRep.passed !== 1 || testPackRep.failed !== 0) {
  throw new Error('@valdevra/core/testing pack smoke failed');
}
const httpPackClient = createTestHttpClient(handler);
const httpPackRes = await httpPackClient.post('/api/hello', { json: { name: 'Tester' } });
httpPackRes.expectStatus(201);
await httpPackRes.expectJson({ ok: true, name: 'Tester' });

const packDbPool = createConnectionPool({
  dialect: 'postgres',
  createConnection: () => ({
    dialect: 'postgres',
    query: async <Row extends Record<string, unknown> = Record<string, unknown>>() => ({
      rows: [{ ok: 1 }] as unknown as Row[],
      rowCount: 1,
    }),
    execute: async () => ({ affectedRows: 1 }),
    transaction: async (fn) => fn(packDbPool),
  }),
}, { min: 1, max: 2 });
await packDbPool.warmUp();
const packInstrDb = createInstrumentedDriver(createRetryableDriver(packDbPool));
const packRwDb = createReadWriteDatabase({ primary: packInstrDb });
const packDbReg = createDatabaseRegistry().register('primary', packRwDb);
const packUow = createUnitOfWork();
const packHealth = await checkDatabaseHealth(packDbReg.require('primary'));
if (packHealth.status !== 'healthy' || packUow.getPendingCount() !== 0) {
  throw new Error('Phase 32 DB infrastructure pack smoke failed');
}
await packDbReg.closeAll();

const packDisk = createStorageDisk({
  name: 'pack-uploads',
  adapter: createMemoryStorageAdapter(),
  signingSecret: 'pack-storage-secret',
});
const packStoredObj = await packDisk.put({
  key: 'docs/hello.txt',
  data: 'hello storage!',
  contentType: 'text/plain',
  ownerId: 'u_pack',
});
const packSignedUrl = await packDisk.createSignedUrl({
  key: 'docs/hello.txt',
  baseUrl: 'https://cdn.valdevra.dev/storage',
  actorId: 'u_pack',
});
const packSignedClaims = await packDisk.verifySignedUrl(packSignedUrl.url);
const packStorageReg = createStorageRegistry().register('uploads', packDisk, { default: true });
const packStorageHealth = await checkStorageHealth(packStorageReg.require());
const packBridge = createArtifactStorageAdapter(createMemoryArtifactBackend());
if (!packStoredObj.etag || packSignedClaims?.key !== 'docs/hello.txt' || packStorageHealth.status !== 'healthy' || packBridge.kind !== 'artifact-bridge') {
  throw new Error('Phase 33 Storage Infrastructure pack smoke failed');
}
await packStorageReg.closeAll();

const packCacheKey = subBuildCacheKey(['user', { b: 2, a: 1 }], { namespace: 'api', version: '1' });
const packMemAdapter = createMemoryCacheAdapter({ maxEntries: 16, maxMemoryBytes: 32_768 });
const packDistCache = subCreateDistributedCache({ adapter: packMemAdapter, namespace: 'dist' });
const packTieredCache = serverCreateTieredCache({ l2: packDistCache, namespace: 'tiered' });
await packTieredCache.set(packCacheKey, { ok: true }, { tags: ['profile:1'] });
const packTierHit = await packTieredCache.get<{ ok: boolean }>(packCacheKey);
const packReqCache = subCreateRequestCache();
const packReqComputed = await packReqCache.getOrCompute('req:k', () => 99);
const packCacheReg = subCreateCacheRegistry().register('tiered', packTieredCache);
const packCacheHealth = await subCheckCacheHealth(packCacheReg.require('tiered'));
const packHttpCache = responseCache({ ttlMs: 5000, varyHeaders: ['accept-encoding'] });
const packRenderCache = createRenderCache({ maxEntries: 8 });
const packRenderRes = await packRenderCache.getOrRenderHtml('/frag', () => '<p>Cached</p>', { tags: ['frag'] });
const packAssetPolicy = resolveStaticAssetCachePolicy('/assets/app.a1b2c3d4.js', 'console.log(1);');
if (!packTierHit.hit || packReqComputed.value !== 99 || packCacheHealth.status !== 'healthy' || typeof packHttpCache.inspect !== 'function' || packRenderRes.artifact.etag === '' || !packAssetPolicy.immutable) {
  throw new Error('Phase 34 Caching Infrastructure pack smoke failed');
}
packReqCache.dispose();
packRenderCache.dispose();
await packCacheReg.closeAll();
if (typeof subCreateTieredCache !== 'function') throw new Error('subCreateTieredCache missing');

const packEnvParsed = subParseDotEnv('PORT=4100\\nVALDEVRA_PUBLIC_SITE=https://valdevra.dev\\nAPI_SECRET=topsecret');
const packEnvLoaded = subLoadEnvHierarchy({ '.env': 'BASE=hello\\nURL=\${BASE}/v1' }, { mode: 'production' });
const packClientEnv = subPickClientEnv(packEnvParsed, { stripPrefix: true });
const packCfgDef = subDefineConfigSchema(subV.object({ port: subV.number().int(), public: subV.object({ site: subV.string() }), secretKey: subV.string() }), {
  port: 3000,
  public: { site: 'http://localhost' },
  secretKey: 'dev-secret',
});
const packCfgStore = packCfgDef.createStore({
  envBindings: { port: { env: 'PORT', parser: 'integer' } },
  envSource: packEnvParsed,
});
if (packEnvLoaded.env.URL !== 'hello/v1' || packClientEnv.SITE !== 'https://valdevra.dev' || packCfgStore.get().port !== 4100 || packCfgStore.toSafeJson().secretKey !== '[REDACTED]') {
  throw new Error('@valdevra/core/config pack smoke failed');
}

const packTypedRoute: TypedRouteDefinition<'/projects/:projectId', { title: string }> = subDefineTypedRoute({
  path: '/projects/:projectId',
  name: 'project-detail',
  loader: ({ params }) => ({ title: 'Project ' + params.projectId }),
});
const packManifest: RouteManifest = subGenerateRouteManifest([packTypedRoute]);
const packRouter = subCreateRouter([packTypedRoute]);
const packTransition: NavigationTransitionState = packRouter.transition.get();
const packNavState = await packRouter.navigate(packTypedRoute.href({ projectId: 'vwf' }, { tab: 'routes' }));
const packRouteFetch = subCreateRouteRequestHandler(packRouter);
const packRemoteClient = subCreateRemoteRouteClient({
  fetch: (input, init) => packRouteFetch(new Request(input, init)),
});
const packRemoteRes = await packRemoteClient.load<{ title: string }>('/projects/alpha');
if (
  packManifest.stats.totalRoutes !== 1 ||
  packTransition.phase !== 'idle' ||
  packNavState.query.tab !== 'routes' ||
  packRemoteRes.data.title !== 'Project alpha' ||
  typeof subBindBrowserRouter !== 'function'
) {
  throw new Error('@valdevra/core/router pack smoke failed');
}

const wireEncoded = subSerializeWire({ when: new Date('2026-12-17T00:00:00.000Z'), count: 42n, missing: undefined });
const wireDecoded = subDeserializeWire<{ when: Date; count: bigint; missing: undefined }>(wireEncoded);
if (!(wireDecoded.when instanceof Date) || wireDecoded.count !== 42n) {
  throw new Error('SafeWire pack smoke failed');
}
const packDataLoader = subDefineDataLoader({
  id: 'pack.projects',
  tags: ['projects'],
  run: () => ({ items: ['Alpha'] }),
});
const packDataCli: DataClient = subCreateDataClient();
const packLoaded = await packDataCli.fetchLoader(packDataLoader);
const packDefer = subDeferData({ critical: 'ready' }, { details: Promise.resolve('streamed') });
const packStreamed = subStreamDeferredData(packDefer);
const packConsumed = await subConsumeDeferredStream(packStreamed.stream);
await packConsumed.done;
const packAct = subDefineAction<{ title: string }, { created: string }>({
  id: 'pack.create',
  inputSchema: subV.object({ title: subV.string().min(2) }),
  tags: ['projects'],
  handler: (input) => ({ created: input.title }),
});
const packActReg = subCreateActionRegistry({ actions: [packAct] });
const packActHandler = subCreateActionHandler(packActReg, { requireCsrf: false });
const packActClient = subCreateActionClient({
  dataClient: packDataCli,
  fetch: (u, i) => packActHandler(new Request(u, i)),
});
const packActRunner: ActionRunner<{ title: string }, { created: string }> = packActClient.createRunner(packAct);
const packActRes = await packActRunner.run({ title: 'Valdevra Data' });
const packLoaderSrv = serverCreateDataLoaderHandler([packDataLoader]);
const packLoaderRes = await packLoaderSrv(new Request('https://example.test/_valdevra/data/pack.projects'));
if (
  packLoaded.data.items[0] !== 'Alpha' ||
  packConsumed.critical.critical !== 'ready' ||
  packConsumed.slots.details.get().data !== 'streamed' ||
  !packActRes.ok ||
  packActRes.data?.created !== 'Valdevra Data' ||
  packLoaderRes.status !== 200 ||
  typeof serverCreateActionHandler !== 'function'
) {
  throw new Error('@valdevra/core/data pack smoke failed');
}

await app.stop();
console.log('PACK_SMOKE_OK');
`,
    'utf8'
  );

  fs.writeFileSync(
    path.join(consumerDir, 'smoke-react.tsx'),
    `import React from 'react';
import { ValdevraProvider, useService, useDataQuery, useServerAction, useForm, useFormField, useFieldArray } from '@valdevra/react';
import { renderReactElementToSsrDocument } from '@valdevra/react/server';
import { createValdevraApp, createToken } from '@valdevra/core';
import { createDataClient, defineDataLoader, createActionClient, defineAction } from '@valdevra/core/data';
import { createForm } from '@valdevra/core/form';

const Label = createToken<string>('label');
const app = createValdevraApp({ config: { appName: 'react-pack-smoke' } });
app.container.registerValue(Label, 'Pro');
await app.start();

const pingLoader = defineDataLoader({ id: 'react.ping', run: () => ({ ok: true }) });
const pingAction = defineAction({ id: 'react.act', handler: () => ({ done: true }) });
const dataCli = createDataClient();
dataCli.setQueryData(pingLoader, { ok: true });
const dataHandle = dataCli.query(pingLoader, undefined, { immediate: false });
const actionRunner = createActionClient().createRunner(pingAction);
const packForm = createForm<{ slug: string; items: Array<{ name: string }> }>({
  id: 'react-pack-form',
  initialValues: { slug: 'vwf-app', items: [{ name: 'edge' }] },
});

function Badge() {
  const txt = useService(Label);
  const q = useDataQuery(dataHandle);
  const a = useServerAction(actionRunner);
  const f = useForm(packForm);
  const slugField = useFormField(packForm, 'slug');
  const itemsArr = useFieldArray(packForm, 'items');
  return <span>{[txt, q.data?.ok ? 'loaded' : 'wait', a.status, String(slugField.value), String(itemsArr.length), f.isValid ? 'valid' : 'bad'].join(':')}</span>;
}

const html = renderReactElementToSsrDocument({
  title: 'Pack Test',
  element: (
    <ValdevraProvider app={app}>
      <Badge />
    </ValdevraProvider>
  ),
});
if (!html.includes('<span>Pro:loaded:idle:vwf-app:1:valid</span>')) throw new Error('React SSR failed');
packForm.destroy();
dataHandle.dispose();
await app.stop();
console.log('REACT_PACK_SMOKE_OK');
`,
    'utf8'
  );

  // 1. Verify TypeScript compilation against packed .d.ts with skipLibCheck: false and NodeNext!
  const tscEntry = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tscEntry)) {
    throw new Error(`Missing TypeScript compiler entrypoint at ${tscEntry}`);
  }
  const runTsc = (args, opts) => execFileSync(process.execPath, [tscEntry, ...args], opts);
  runTsc(['-p', path.join(consumerDir, 'tsconfig.json')], {
    cwd: consumerDir,
    stdio: 'inherit',
  });

  // 2. Verify runtime execution of bundled dist/index.js & React SSR dist/server.js via Node + tsx
  const tsxEntry = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (!fs.existsSync(tsxEntry)) {
    throw new Error(`Missing tsx CLI entrypoint at ${tsxEntry}`);
  }
  const runTsx = (args, opts) => execFileSync(process.execPath, [tsxEntry, ...args], opts);
  const outTs = runTsx([path.join(consumerDir, 'smoke.ts')], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(outTs.includes('PACK_SMOKE_OK'));

  const outReact = runTsx([path.join(consumerDir, 'smoke-react.tsx')], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(outReact.includes('REACT_PACK_SMOKE_OK'));

  // 3. Verify compiled CLI bin.js works directly with plain node (no tsx!) and externalizes @valdevra/core & @valdevra/server
  const cliDir = path.join(consumerDir, 'node_modules', '@valdevra', 'cli');
  const cliBin = path.join(cliDir, 'dist', 'bin.js');
  const cliBinHead = fs.readFileSync(cliBin, 'utf8').slice(0, 128);
  assert.ok(cliBinHead.startsWith('#!/usr/bin/env node\n'), '@valdevra/cli dist/bin.js missing shebang');
  const cliBundleTexts = [
    fs.readFileSync(path.join(cliDir, 'dist', 'index.js'), 'utf8'),
    ...(fs.existsSync(path.join(cliDir, 'dist', 'chunks'))
      ? fs
          .readdirSync(path.join(cliDir, 'dist', 'chunks'))
          .filter((f) => f.endsWith('.js'))
          .map((f) => fs.readFileSync(path.join(cliDir, 'dist', 'chunks', f), 'utf8'))
      : []),
  ].join('\n');
  assert.ok(
    /['"]@valdevra\/core['"]/.test(cliBundleTexts) && /['"]@valdevra\/server['"]/.test(cliBundleTexts),
    '@valdevra/cli must externalize @valdevra/core and @valdevra/server'
  );
  const cliVer = execFileSync(process.execPath, [cliBin, '--version'], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(cliVer.includes(expectedVersion));
  const cliDoctor = execFileSync(process.execPath, [cliBin, 'doctor'], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(cliDoctor.includes('15/15 checks passed'));
  const cliCacheStats = JSON.parse(
    execFileSync(process.execPath, [cliBin, 'cache', 'stats', '--json'], {
      cwd: consumerDir,
      encoding: 'utf8',
    })
  );
  assert.equal(cliCacheStats.action, 'stats');
  const cliBenchOut = JSON.parse(
    execFileSync(process.execPath, [cliBin, 'bench', '--json'], {
      cwd: consumerDir,
      encoding: 'utf8',
    })
  );
  assert.equal(cliBenchOut.benchmarks.length, 12);
  const cliLintOut = JSON.parse(
    execFileSync(process.execPath, [cliBin, 'lint', '--json'], {
      cwd: consumerDir,
      encoding: 'utf8',
    })
  );
  assert.equal(cliLintOut.passed, true);
  const cliDeployOut = JSON.parse(
    execFileSync(process.execPath, [cliBin, 'deploy', 'docker-node', '--dry-run', '--json'], {
      cwd: consumerDir,
      encoding: 'utf8',
    })
  );
  assert.ok(cliDeployOut.files.some((f) => f.path === 'Dockerfile' && f.content.includes('node:22.18-alpine')));
  const cliSecOut = JSON.parse(
    execFileSync(process.execPath, [cliBin, 'audit', 'security', '--json'], {
      cwd: consumerDir,
      encoding: 'utf8',
    })
  );
  assert.equal(cliSecOut.passed, true);
  assert.equal(cliSecOut.score, 100);

  // 4. Verify unpacked @valdevra/core & @valdevra/react tarballs bundle cleanly for browser without Node/SSR leaks
  const coreBrowserOut = await esbuild.build({
    entryPoints: [path.join(consumerDir, 'node_modules', '@valdevra', 'core', 'dist', 'index.js')],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    metafile: true,
    write: false,
    logLevel: 'silent',
  });
  assert.ok(coreBrowserOut.outputFiles[0].text.length > 0);
  assert.equal(
    Object.values(coreBrowserOut.metafile.outputs).some((out) =>
      out.imports.some((imp) => /^(?:node:|react-dom)/.test(imp.path))
    ),
    false,
    '@valdevra/core browser bundle must not import node:* or react-dom'
  );

  for (const sub of [
    'adapters',
    'signals',
    'validator',
    'di',
    'runtime',
    'store',
    'telemetry',
    'governance',
    'view',
    'ui',
    'form',
    'compiler',
    'styles',
    'i18n',
    'seo',
    'security',
    'testing',
    'config',
    'router',
    'data',
    'integrations',
  ]) {
    const subOut = await esbuild.build({
      entryPoints: [path.join(consumerDir, 'node_modules', '@valdevra', 'core', 'dist', `${sub}.js`)],
      bundle: true,
      platform: 'browser',
      format: 'esm',
      minify: true,
      metafile: true,
      write: false,
      logLevel: 'silent',
    });
    assert.ok(subOut.outputFiles[0].text.length > 0, `@valdevra/core/${sub} browser bundle empty`);
    assert.equal(
      Object.values(subOut.metafile.outputs).some((out) =>
        out.imports.some((imp) => /^(?:node:|react-dom)/.test(imp.path))
      ),
      false,
      `@valdevra/core/${sub} leaked Node/React import`
    );
    if (sub !== 'runtime' && sub !== 'compiler') {
      assert.equal(/['"`]node:|react-dom/.test(subOut.outputFiles[0].text), false, `@valdevra/core/${sub} leaked Node/React`);
    }
  }

  const browserChecks = [
    {
      label: '@valdevra/react',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'react', 'dist', 'index.js'),
      external: ['react', 'react-dom', '@valdevra/core'],
      forbiddenPattern: /react-dom\/server|node:/,
    },
    {
      label: '@valdevra/ai-core',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-core', 'dist', 'index.js'),
      external: ['@valdevra/core'],
      forbiddenPattern: /node:|react-dom/,
    },
    {
      label: '@valdevra/ai-core/tools',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-core', 'dist', 'tools.js'),
      external: ['@valdevra/core'],
      forbiddenPattern: /node:|react-dom/,
    },
    {
      label: '@valdevra/ai-models',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-models', 'dist', 'index.js'),
      external: ['@valdevra/core', '@valdevra/ai-core'],
      forbiddenPattern: /node:|react-dom/,
    },
    {
      label: '@valdevra/ai-agents',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-agents', 'dist', 'index.js'),
      external: ['@valdevra/core', '@valdevra/ai-core'],
      forbiddenPattern: /node:|react-dom/,
    },
    {
      label: '@valdevra/ai-agents/orchestration',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-agents', 'dist', 'orchestration.js'),
      external: ['@valdevra/core', '@valdevra/ai-core'],
      forbiddenPattern: /node:|react-dom/,
    },
    {
      label: '@valdevra/ai-memory',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-memory', 'dist', 'index.js'),
      external: ['@valdevra/core', '@valdevra/ai-core'],
      forbiddenPattern: /node:|react-dom/,
    },
    {
      label: '@valdevra/ai-protocols',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-protocols', 'dist', 'index.js'),
      external: ['@valdevra/core', '@valdevra/ai-core'],
      forbiddenPattern: /node:|react-dom/,
    },
    {
      label: '@valdevra/ai-evals',
      entry: path.join(consumerDir, 'node_modules', '@valdevra', 'ai-evals', 'dist', 'index.js'),
      external: ['@valdevra/core', '@valdevra/ai-core'],
      forbiddenPattern: /node:|react-dom/,
    },
  ];
  for (const check of browserChecks) {
    const out = await esbuild.build({
      entryPoints: [check.entry],
      bundle: true,
      platform: 'browser',
      format: 'esm',
      external: check.external,
      metafile: true,
      write: false,
      logLevel: 'silent',
    });
    assert.ok(out.outputFiles[0].text.length > 0, `${check.label} browser bundle empty`);
    assert.equal(
      Object.values(out.metafile.outputs).some((o) =>
        o.imports.some((imp) => /^(?:node:|react-dom)/.test(imp.path))
      ),
      false,
      `${check.label} metafile leaked node:* or react-dom import`
    );
    assert.equal(
      check.forbiddenPattern.test(out.outputFiles[0].text),
      false,
      `${check.label} browser bundle matched forbidden pattern`
    );
  }

  // 5. Verify CommonJS require() interop on Node 22+
  const [majorNode] = process.versions.node.split('.').map(Number);
  if (majorNode >= 22) {
    const cjsOut = execFileSync(
      process.execPath,
      [
        '-e',
        `const { createRequire } = require('node:module'); const r = createRequire(${JSON.stringify(path.join(consumerDir, 'package.json'))}); const core = r('@valdevra/core'); const sigs = r('@valdevra/core/signals'); const valSub = r('@valdevra/core/validator'); const diSub = r('@valdevra/core/di'); const secSub = r('@valdevra/core/security'); const formSub = r('@valdevra/core/form'); const stylesSub = r('@valdevra/core/styles'); const i18nSub = r('@valdevra/core/i18n'); const seoSub = r('@valdevra/core/seo'); const viewSub = r('@valdevra/core/view'); const uiSub = r('@valdevra/core/ui'); const testSub = r('@valdevra/core/testing'); const cfgSub = r('@valdevra/core/config'); const rtrSub = r('@valdevra/core/router'); const dataSub = r('@valdevra/core/data'); const intSub = r('@valdevra/core/integrations'); const srv = r('@valdevra/server'); const ai = r('@valdevra/ai-core'); const aiTools = r('@valdevra/ai-core/tools'); const models = r('@valdevra/ai-models'); const agents = r('@valdevra/ai-agents'); const orch = r('@valdevra/ai-agents/orchestration'); const mem = r('@valdevra/ai-memory'); const proto = r('@valdevra/ai-protocols'); const evals = r('@valdevra/ai-evals'); if (typeof core.createValdevraApp !== 'function' || typeof sigs.signal !== 'function' || typeof valSub.v?.string !== 'function' || typeof diSub.createContainer !== 'function' || typeof secSub.buildSecurityHeaders !== 'function' || typeof formSub.createForm !== 'function' || typeof stylesSub.scopeCss !== 'function' || typeof i18nSub.createI18n !== 'function' || typeof seoSub.auditSeoMetadata !== 'function' || typeof viewSub.renderViewToString !== 'function' || typeof uiSub.ProgressRing !== 'function' || typeof uiSub.MultiSelect !== 'function' || typeof uiSub.JsonViewer !== 'function' || typeof testSub.createTestSuite !== 'function' || typeof cfgSub.createConfigStore !== 'function' || typeof rtrSub.createRouter !== 'function' || typeof dataSub.createDataClient !== 'function' || typeof intSub.createIntegrationRegistry !== 'function' || typeof srv.createFetchHandler !== 'function' || typeof ai.createModelRegistry !== 'function' || typeof aiTools.createToolExecutor !== 'function' || typeof models.createModelRouter !== 'function' || typeof agents.createRunner !== 'function' || typeof orch.createGraphAgent !== 'function' || typeof mem.createMemoryService !== 'function' || typeof proto.createMcpServer !== 'function' || typeof evals.runAgentEvaluation !== 'function') process.exit(1); console.log('CJS_OK');`,
      ],
      { cwd: consumerDir, encoding: 'utf8' }
    );
    assert.ok(cjsOut.includes('CJS_OK'));
  }

  // 6. Verify unified unscoped `valdevra` tarball completely standalone (ZERO sibling @valdevra/* packages!)
  {
    const unifiedDir = path.join(rootDir, 'packages', 'valdevra');
    const unifiedPkg = JSON.parse(fs.readFileSync(path.join(unifiedDir, 'package.json'), 'utf8'));
    assert.equal(unifiedPkg.name, 'valdevra');
    assert.equal(unifiedPkg.version, expectedVersion, 'Version mismatch on valdevra');
    assert.equal(Boolean(unifiedPkg.private), false, 'valdevra must not be private');
    assert.equal(unifiedPkg.publishConfig?.access, 'public');
    assert.equal(unifiedPkg.bin?.valdevra, 'dist/cli/bin.js');
    assert.equal(unifiedPkg.exports?.['./package.json'], './package.json');
    assert.deepEqual(Object.keys(unifiedPkg.dependencies ?? {}), []);

    for (const internalName of pkgNames) {
      const internalPkg = JSON.parse(
        fs.readFileSync(path.join(rootDir, 'packages', internalName, 'package.json'), 'utf8')
      );
      assert.equal(
        internalPkg.private,
        true,
        `Internal workspace @valdevra/${internalName} must remain "private": true`
      );
    }

    const out = execNpm(['pack', '--pack-destination', tarballsDir, '--json'], {
      cwd: unifiedDir,
      encoding: 'utf8',
    });
    const jsonStart = out.indexOf('[\n');
    const parsed = JSON.parse(jsonStart >= 0 ? out.slice(jsonStart) : out);
    const info = parsed[0];
    assert.ok(info?.filename, 'npm pack failed for valdevra');
    assert.equal(info.filename, `valdevra-${expectedVersion}.tgz`, 'Unexpected tarball filename');
    const files = info.files.map((f) => f.path);
    for (const required of ['package.json', 'README.md', 'LICENSE', 'dist/index.js', 'dist/index.d.ts', 'dist/cli/bin.js']) {
      assert.ok(files.includes(required), `valdevra tarball missing ${required}`);
    }
    assert.equal(
      files.some((f) => f.includes('.test.')),
      false,
      'valdevra tarball must exclude test files'
    );

    const unifiedConsumerDir = path.join(packRoot, 'unified-consumer');
    const unifiedExtractDir = path.join(unifiedConsumerDir, 'node_modules', 'valdevra');
    fs.mkdirSync(unifiedExtractDir, { recursive: true });
    execFileSync('tar', ['-xzf', path.join(tarballsDir, info.filename), '--strip-components=1', '-C', unifiedExtractDir], {
      stdio: 'inherit',
    });

    for (const dep of ['react', 'react-dom', '@types']) {
      const srcDep = path.join(rootDir, 'node_modules', dep);
      const dstDep = path.join(unifiedConsumerDir, 'node_modules', dep);
      if (fs.existsSync(srcDep)) {
        try {
          fs.symlinkSync(srcDep, dstDep, process.platform === 'win32' ? 'junction' : 'dir');
        } catch (error) {
          if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(error?.code)) throw error;
          fs.cpSync(srcDep, dstDep, { recursive: true, dereference: true });
        }
      }
    }

    fs.writeFileSync(
      path.join(unifiedConsumerDir, 'package.json'),
      JSON.stringify({ name: 'valdevra-unified-consumer', private: true, type: 'module' }, null, 2),
      'utf8'
    );
    fs.writeFileSync(
      path.join(unifiedConsumerDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: 'NodeNext',
            moduleResolution: 'NodeNext',
            jsx: 'react-jsx',
            strict: true,
            skipLibCheck: false,
            noEmit: true,
          },
          include: ['smoke-unified.ts', 'smoke-unified-react.tsx'],
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(unifiedConsumerDir, 'smoke-unified.ts'),
      `import { createValdevraApp, createToken, signal as rootSignal, computed, effect, v } from 'valdevra';
import { createValdevraApp as coreCreateApp } from 'valdevra/core';
import type { VwfApplication } from 'valdevra/types';
import { signal as subSignal } from 'valdevra/signals';
import { v as subV } from 'valdevra/validator';
import { ProgressRing, computeProgressRingMetrics } from 'valdevra/ui';
import { createIntegrationRegistry, secretRef, isSecretRef } from 'valdevra/integrations';
import { createModelRegistry, createMockModel, createSimpleTextAgent, createRunner, createMemoryService, createMcpServer, defineEvalDataset } from 'valdevra/ai';
import { defineTool } from 'valdevra/ai/core';
import { createModelRouter } from 'valdevra/ai/models';
import { createMemorySessionService } from 'valdevra/ai/agents';
import { createInMemoryVectorStore } from 'valdevra/ai/memory';
import { createMcpClient, createInMemoryMcpTransport } from 'valdevra/ai/protocols';
import { createPromptInjectionGuardrail } from 'valdevra/ai/evals';
import { createFetchHandler, defineEndpoint } from 'valdevra/server';
import { createMemoryArtifactBackend } from 'valdevra/server/adapters';
import { runValdevraCli } from 'valdevra/cli';

if (rootSignal !== subSignal) throw new Error('Shared signal graph broken between root and ./signals');
if (createValdevraApp !== coreCreateApp) throw new Error('Root and ./core createValdevraApp diverged');
if (subV.string().safeParse('ok').success !== true) throw new Error('./validator failed');

const count = rootSignal(2);
const doubled = computed(() => count.get() * 2);
let seen = 0;
const stop = effect(() => { seen = doubled.get(); });
count.set(7);
stop();
if (seen !== 14) throw new Error('Unified reactivity failed');

const Tok = createToken<string>('tok');
const app: VwfApplication = createValdevraApp({ config: { appName: 'unified-pack' } });
app.container.registerValue(Tok, 'yes');
await app.start();
if (app.resolve(Tok) !== 'yes') throw new Error('Unified DI failed');
await app.stop();

if (typeof ProgressRing !== 'function' || computeProgressRingMetrics(50).percent !== 50) throw new Error('./ui failed');
if (!createIntegrationRegistry() || !isSecretRef(secretRef('SECRET_KEY'))) throw new Error('./integrations failed');

const mock = createMockModel({ id: 'u-mock', responses: ['ok'] });
if (!createModelRegistry().register(mock) || createModelRouter({ models: [mock] }).provider !== 'router') throw new Error('./ai/models failed');
const agent = createSimpleTextAgent({ name: 'u_agent', handler: () => 'u-ok' });
const runner = createRunner({ appName: 'u', agent, sessionService: createMemorySessionService() });
if ((await runner.run({ userId: 'u1', message: 'hi' })).finalText !== 'u-ok') throw new Error('./ai/agents failed');
const mem = createMemoryService();
await mem.addEntry({ appName: 'u', userId: 'u1', content: 'unified mem' });
if ((await mem.search('unified mem')).length !== 1 || !createInMemoryVectorStore()) throw new Error('./ai/memory failed');
const tool = defineTool({ name: 't', description: 't', parameters: v.object({}), execute: () => ({ ok: true }) });
const mcp = createMcpServer({ name: 'u-mcp', tools: [tool] });
if ((await createMcpClient({ transport: createInMemoryMcpTransport(mcp) }).listTools()).length !== 1) throw new Error('./ai/protocols failed');
if (!createPromptInjectionGuardrail().id || defineEvalDataset({ id: 'd', name: 'D', cases: [] }).id !== 'd') throw new Error('./ai/evals failed');
if (typeof createMemoryArtifactBackend().put !== 'function') throw new Error('./server/adapters failed');

const handler = createFetchHandler({
  endpoints: [
    defineEndpoint({
      id: 'u-ping',
      summary: 'Ping',
      method: 'POST',
      path: '/api/ping',
      requestSchema: v.object({ name: v.string() }),
      handler: ({ body }) => ({ ok: true, name: body.name }),
    }),
  ],
});
const res = await handler(
  new Request('https://example.test/api/ping', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Valdevra' }),
  })
);
if (res.status !== 201 || typeof runValdevraCli !== 'function') throw new Error('./server or ./cli failed');
console.log('UNIFIED_PACK_SMOKE_OK');
`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(unifiedConsumerDir, 'smoke-unified-react.tsx'),
      `import React from 'react';
import { createValdevraApp, createToken } from 'valdevra';
import { ValdevraProvider, useService } from 'valdevra/react';
import { renderReactElementToSsrDocument } from 'valdevra/react/server';

const Label = createToken<string>('label');
const app = createValdevraApp({ config: { appName: 'unified-react-pack' } });
app.container.registerValue(Label, 'Unified');
await app.start();
function Badge() { return <span>{useService(Label)}</span>; }
const html = renderReactElementToSsrDocument({
  title: 'Unified',
  element: <ValdevraProvider app={app}><Badge /></ValdevraProvider>,
});
if (!html.includes('<span>Unified</span>')) throw new Error('Unified React SSR failed');
await app.stop();
console.log('UNIFIED_REACT_SMOKE_OK');
`,
      'utf8'
    );

    runTsc(['-p', path.join(unifiedConsumerDir, 'tsconfig.json')], {
      cwd: unifiedConsumerDir,
      stdio: 'inherit',
    });
    const unifiedOut = runTsx([path.join(unifiedConsumerDir, 'smoke-unified.ts')], {
      cwd: unifiedConsumerDir,
      encoding: 'utf8',
    });
    assert.ok(unifiedOut.includes('UNIFIED_PACK_SMOKE_OK'));
    const unifiedReactOut = runTsx(
      [path.join(unifiedConsumerDir, 'smoke-unified-react.tsx')],
      { cwd: unifiedConsumerDir, encoding: 'utf8' }
    );
    assert.ok(unifiedReactOut.includes('UNIFIED_REACT_SMOKE_OK'));

    // CLI binary from standalone valdevra tarball (plain node, no tsx!)
    const unifiedCliBin = path.join(unifiedExtractDir, 'dist', 'cli', 'bin.js');
    assert.ok(fs.readFileSync(unifiedCliBin, 'utf8').startsWith('#!/usr/bin/env node\n'));
    const unifiedCliVer = execFileSync(process.execPath, [unifiedCliBin, '--version'], {
      cwd: unifiedConsumerDir,
      encoding: 'utf8',
    });
    assert.ok(unifiedCliVer.includes(expectedVersion));

    // Verify portable subpaths bundle for browser with zero node:* / react-dom / express / ws / valdevra / @valdevra/* imports
    for (const sub of [
      'index.js',
      'core.js',
      'adapters.js',
      'signals.js',
      'validator.js',
      'di.js',
      'runtime.js',
      'store.js',
      'telemetry.js',
      'governance.js',
      'view.js',
      'ui.js',
      'form.js',
      'compiler.js',
      'styles.js',
      'i18n.js',
      'seo.js',
      'security.js',
      'testing.js',
      'config.js',
      'router.js',
      'data.js',
      'integrations.js',
      'ai/index.js',
      'ai/core.js',
      'ai/models.js',
      'ai/agents.js',
      'ai/memory.js',
      'ai/protocols.js',
      'ai/evals.js',
      'react/index.js',
    ]) {
      const bOut = await esbuild.build({
        entryPoints: [path.join(unifiedExtractDir, 'dist', sub)],
        bundle: true,
        platform: 'browser',
        format: 'esm',
        external: sub === 'react/index.js' ? ['react', 'react-dom'] : [],
        metafile: true,
        write: false,
        logLevel: 'silent',
      });
      assert.ok(bOut.outputFiles[0].text.length > 0, `valdevra/${sub} browser bundle empty`);
      const leaked = Object.values(bOut.metafile.outputs).some((o) =>
        o.imports.some((imp) => /^(?:node:|react-dom\/server|express$|ws$|valdevra(?:\/|$)|@valdevra\/)/.test(imp.path))
      );
      assert.equal(leaked, false, `valdevra/${sub} leaked Node/SSR/server/valdevra/@valdevra/* import`);
    }

    // Verify Node/Server/CLI entries have zero real valdevra/@valdevra/* external imports (only relative dist imports + optional peers)
    for (const nodeSub of ['server/index.js', 'server/adapters.js', 'cli/index.js']) {
      const nOut = await esbuild.build({
        entryPoints: [path.join(unifiedExtractDir, 'dist', nodeSub)],
        bundle: true,
        platform: 'node',
        format: 'esm',
        external: ['express', 'ws', 'node:*'],
        metafile: true,
        write: false,
        logLevel: 'silent',
      });
      const leakedPkg = Object.values(nOut.metafile.outputs).some((o) =>
        o.imports.some((imp) => /^(?:valdevra(?:\/|$)|@valdevra\/)/.test(imp.path))
      );
      assert.equal(leakedPkg, false, `valdevra/${nodeSub} leaked real valdevra/@valdevra/* import`);
    }

    if (majorNode >= 22) {
      const uCjsOut = execFileSync(
        process.execPath,
        [
          '-e',
          `const { createRequire } = require('node:module'); const r = createRequire(${JSON.stringify(path.join(unifiedConsumerDir, 'package.json'))}); const pkg = r('valdevra/package.json'); if (pkg.name !== 'valdevra') process.exit(1); const root = r('valdevra'); const sigs = r('valdevra/signals'); const ai = r('valdevra/ai'); const srv = r('valdevra/server'); const cli = r('valdevra/cli'); if (root.signal !== sigs.signal || typeof ai.createRunner !== 'function' || typeof srv.createFetchHandler !== 'function' || typeof cli.runValdevraCli !== 'function') process.exit(1); console.log('UNIFIED_CJS_OK');`,
        ],
        { cwd: unifiedConsumerDir, encoding: 'utf8' }
      );
      assert.ok(uCjsOut.includes('UNIFIED_CJS_OK'));
    }

    // 7. Real isolated `npm install <tarball>` in a clean temp directory OUTSIDE the repo (ZERO optional peers!)
    const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-npm-install-'));
    try {
      const tarballPath = path.join(tarballsDir, info.filename);
      fs.writeFileSync(
        path.join(isolatedDir, 'package.json'),
        JSON.stringify({ name: 'external-valdevra-consumer', private: true, type: 'module' }, null, 2),
        'utf8'
      );
      execNpm(['install', '--no-audit', '--no-fund', '--ignore-scripts', tarballPath], {
        cwd: isolatedDir,
        stdio: 'inherit',
      });

      const installedPkgJson = JSON.parse(
        fs.readFileSync(path.join(isolatedDir, 'node_modules', 'valdevra', 'package.json'), 'utf8')
      );
      assert.equal(installedPkgJson.name, 'valdevra');
      assert.equal(installedPkgJson.version, expectedVersion);

      const binPath = path.join(isolatedDir, 'node_modules', '.bin', process.platform === 'win32' ? 'valdevra.cmd' : 'valdevra');
      assert.ok(fs.existsSync(binPath), 'npm install did not create node_modules/.bin/valdevra');

      const cliVer = execFileSync(process.execPath, [path.join(isolatedDir, 'node_modules', 'valdevra', 'dist', 'cli', 'bin.js'), '--version'], {
        cwd: isolatedDir,
        encoding: 'utf8',
      });
      assert.ok(cliVer.includes(expectedVersion), `Expected version ${expectedVersion} from installed bin, got: ${cliVer}`);

      const cliInfo = execFileSync(process.execPath, [path.join(isolatedDir, 'node_modules', 'valdevra', 'dist', 'cli', 'bin.js'), 'info'], {
        cwd: isolatedDir,
        encoding: 'utf8',
      });
      assert.ok(cliInfo.toLowerCase().includes('valdevra'), `Unexpected valdevra info output: ${cliInfo}`);

      const initDir = path.join(isolatedDir, 'scaffolded-app');
      fs.mkdirSync(initDir, { recursive: true });
      execFileSync(
        process.execPath,
        [path.join(isolatedDir, 'node_modules', 'valdevra', 'dist', 'cli', 'bin.js'), 'init', '.', '--target', 'edge'],
        { cwd: initDir, stdio: 'inherit' }
      );
      const scaffoldPkg = JSON.parse(fs.readFileSync(path.join(initDir, 'package.json'), 'utf8'));
      assert.ok(
        scaffoldPkg.dependencies?.valdevra,
        `Scaffolded app package.json should depend on unscoped "valdevra", got: ${JSON.stringify(scaffoldPkg.dependencies)}`
      );

      const esmVerify = `
import { createRequire } from 'node:module';
import { createValdevraApp, signal } from 'valdevra';
import { signal as subSignal } from 'valdevra/signals';
import { createRunner } from 'valdevra/ai';
import { createFetchHandler } from 'valdevra/server';
import { runValdevraCli } from 'valdevra/cli';
const require = createRequire(import.meta.url);
const pkg = require('valdevra/package.json');
if (pkg.name !== 'valdevra' || pkg.version !== ${JSON.stringify(expectedVersion)}) {
  throw new Error('Unexpected valdevra/package.json');
}
if (signal !== subSignal) throw new Error('Shared signal graph mismatch');
if (typeof createValdevraApp !== 'function' || typeof createRunner !== 'function' || typeof createFetchHandler !== 'function' || typeof runValdevraCli !== 'function') {
  throw new Error('Missing expected exports');
}
console.log('ISOLATED_NPM_INSTALL_OK');
`;
      const esmOut = execFileSync(process.execPath, ['--input-type=module', '-e', esmVerify], {
        cwd: isolatedDir,
        encoding: 'utf8',
      });
      assert.ok(esmOut.includes('ISOLATED_NPM_INSTALL_OK'));
      if (majorNode >= 22) {
        const cjsExtOut = execFileSync(
          process.execPath,
          [
            '-e',
            `const v = require('valdevra'); const s = require('valdevra/signals'); if (v.signal !== s.signal) process.exit(1); console.log('ISOLATED_CJS_OK');`,
          ],
          { cwd: isolatedDir, encoding: 'utf8' }
        );
        assert.ok(cjsExtOut.includes('ISOLATED_CJS_OK'));
      }
    } finally {
      fs.rmSync(isolatedDir, { recursive: true, force: true });
    }

    // 8. Isolated Bun & Yarn Classic tarball consumer checks when installed on PATH
    const verifiedExtraPms = [];
    for (const pm of ['bun', 'yarn']) {
      let pmVersion = null;
      try {
        pmVersion = execFileSync(pm, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      } catch {
        pmVersion = null;
      }
      if (!pmVersion) continue;
      const pmDir = fs.mkdtempSync(path.join(os.tmpdir(), `valdevra-${pm}-install-`));
      try {
        const tarballPath = path.join(tarballsDir, info.filename);
        fs.writeFileSync(
          path.join(pmDir, 'package.json'),
          JSON.stringify({ name: `external-valdevra-${pm}-consumer`, private: true, type: 'module' }, null, 2),
          'utf8'
        );
        const installArgs =
          pm === 'bun'
            ? ['add', '--no-save', tarballPath]
            : ['add', '--non-interactive', '--ignore-scripts', `file:${tarballPath}`];
        execFileSync(pm, installArgs, { cwd: pmDir, stdio: 'pipe' });

        const binRel = path.join(pmDir, 'node_modules', 'valdevra', 'dist', 'cli', 'bin.js');
        assert.ok(fs.existsSync(binRel), `${pm} install missing dist/cli/bin.js`);
        const runnerExe = pm === 'bun' ? pm : process.execPath;
        const cliVer = execFileSync(runnerExe, [binRel, '--version'], { cwd: pmDir, encoding: 'utf8' });
        assert.ok(cliVer.includes(expectedVersion), `${pm} CLI version mismatch: ${cliVer}`);

        const runtimeArgs =
          pm === 'bun'
            ? ['-e']
            : ['--input-type=module', '-e'];
        const runtimeCheck = execFileSync(
          runnerExe,
          [
            ...runtimeArgs,
            `import { createValdevraApp, signal } from 'valdevra'; import { signal as subSignal } from 'valdevra/signals'; import { createFetchHandler } from 'valdevra/server'; import { runValdevraCli } from 'valdevra/cli'; if (signal !== subSignal || typeof createValdevraApp !== 'function' || typeof createFetchHandler !== 'function' || typeof runValdevraCli !== 'function') process.exit(2); console.log('ISOLATED_${pm.toUpperCase()}_OK');`,
          ],
          { cwd: pmDir, encoding: 'utf8' }
        );
        assert.ok(runtimeCheck.includes(`ISOLATED_${pm.toUpperCase()}_OK`), `${pm} runtime check failed`);
        verifiedExtraPms.push(`${pm}@${pmVersion}`);
      } finally {
        fs.rmSync(pmDir, { recursive: true, force: true });
      }
    }

    packedFiles.valdevra = { size: info.size, unpackedSize: info.unpackedSize, count: files.length };
    if (verifiedExtraPms.length > 0) {
      console.log(`Verified isolated extra package managers: ${verifiedExtraPms.join(', ')}`);
    }
  }

  console.log('Verified npm tarballs & isolated consumer install:', JSON.stringify(packedFiles));
  } finally {
    fs.rmSync(packRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
