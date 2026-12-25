import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  adaptLogger,
  adaptRedisLikeCache,
  adaptSchema,
  adaptSqlPool,
  analyzeBundle,
  attachGracefulShutdown,
  authenticateJwtOrApiKey,
  authenticateWithProvider,
  batch,
  bearerAuth,
  buildPreloadLinks,
  buildZipArchive,
  checkDatabaseHealth,
  clearSignalRegistry,
  compileAppRoutes,
  compileDeleteSql,
  compileInsertSql,
  compileSqlQuery,
  compileUpdateSql,
  computed,
  consumeDeferredStream,
  cookieCsrfGuard,
  cors,
  createAccountLockoutManager,
  createActionClient,
  createActionCsrfManager,
  createActionHandler,
  createActionRegistry,
  createApiKeyStore,
  createAuditLog,
  createCapabilityRegistry,
  createConnectionPool,
  createContainer,
  createDataClient,
  createDataLoaderHandler,
  createDatabaseRegistry,
  createEventBus,
  createFetchHandler,
  createInstrumentedDriver,
  createJobQueue,
  createJwtManager,
  createLogger,
  createMemoryCacheAdapter,
  createMemorySecretProvider,
  createMetricsRegistry,
  createMigrationRunner,
  createNodeHttpRequestListener,
  createOAuth2Client,
  createOneTimeTokenStore,
  createPasswordHasher,
  createPipeline,
  createQueryClient,
  createReadWriteDatabase,
  createRemoteRouteClient,
  createRenderCache,
  createRepository,
  createRouteRequestHandler,
  createRouter,
  createScheduler,
  createSecretManager,
  createSelector,
  createServerSessionStore,
  createSessionManager,
  createSseStream,
  createStore,
  createTestHttpClient,
  createToken,
  createTotpManager,
  createTracer,
  createUnitOfWork,
  createValdevraApp,
  defineAction,
  defineCapability,
  defineConfig,
  defineDataLoader,
  defineEndpoint,
  defineEnv,
  defineExtensionPoint,
  defineIsland,
  defineModule,
  definePage,
  definePlugin,
  definePolicy,
  defineTable,
  defineTypedRoute,
  deferData,
  deserializeWireData,
  effect,
  effectScope,
  errorBoundary,
  escapeHtml,
  formatSseFrame,
  generateModuleScaffold,
  generateOpenApiSpec,
  generatePluginScaffold,
  generateProjectFiles,
  generateResourceScaffold,
  generateRouteManifest,
  generateTypeScriptClient,
  getSignalSnapshots,
  getValdevraDefaultBundleReport,
  JoinMessageSchema,
  LeaveMessageSchema,
  matchesCronExpression,
  mountEndpoints,
  onScopeDispose,
  parseCookies,
  parseTraceparent,
  PublishMessageSchema,
  rateLimit,
  reactive,
  renderSsrDocument,
  renderStreamingSsr,
  requestId,
  requirePermission,
  requireScopes,
  responseCache,
  runBuiltInFrameworkTests,
  runUniversalCoreAudit,
  runValdevraBenchmarks,
  satisfiesSemver,
  securityHeaders,
  serializeCookie,
  signal,
  tracingMiddleware,
  createI18n,
  createTenantRegistry,
  resolveTenantFromRequest,
  untrack,
  v,
  validateBody,
  validateQuery,
  VALDEVRA_SDK_VERSION,
  ValdevraCapabilityError,
  ValdevraDatabaseError,
  ValdevraDIError,
  ValdevraEnvError,
  ValdevraHttpError,
  ValdevraOAuthError,
  ValdevraRepositoryError,
  ValdevraTenantError,
  ValdevraValidationError,
  VwfLifecycleError,
  withDatabaseRetry,
  writableComputed,
  type StandardSchemaV1,
} from './index.ts';

test('Signals: reactive dependency tracking, computed, batching, and untrack', () => {
  clearSignalRegistry();
  const count = signal(2, { name: 'count' });
  const multiplier = signal(3, { name: 'multiplier' });
  const product = computed(() => count.get() * multiplier.get(), { name: 'product' });

  assert.equal(product.get(), 6);

  let effectRuns = 0;
  let lastObserved = 0;
  const stop = effect(() => {
    effectRuns += 1;
    lastObserved = product.get() + untrack(() => multiplier.get());
  });

  assert.equal(effectRuns, 1);
  assert.equal(lastObserved, 9);

  // Batch updates so effect only re-runs once
  batch(() => {
    count.set(4);
    multiplier.set(5);
  });

  assert.equal(product.get(), 20);
  assert.equal(effectRuns, 2);
  assert.equal(lastObserved, 25);

  const snapshots = getSignalSnapshots();
  assert.equal(snapshots.length, 3);
  stop();
});

test('Validator: schema parsing, transforms, defaults, strict objects, and JSON Schema export', () => {
  const UserSchema = v
    .object({
      name: v.string().trim().min(2),
      email: v.string().email(),
      age: v.number().int().min(18),
      role: v.enum(['admin', 'developer']).default('developer'),
      tags: v.array(v.string().min(1)).min(1),
    })
    .strict();

  const valid = UserSchema.safeParse({
    name: '  Elena Vance  ',
    email: 'elena@valdevra.dev',
    age: 29,
    tags: ['runtime', 'edge'],
  });

  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, 'Elena Vance');
    assert.equal(valid.data.role, 'developer');
  }

  const invalid = UserSchema.safeParse({
    name: 'A',
    email: 'not-an-email',
    age: 15.5,
    tags: [],
    extraField: true,
  });

  assert.equal(invalid.success, false);
  if (!invalid.success) {
    const paths = invalid.errors.map((e) => e.path);
    assert.ok(paths.includes('name'));
    assert.ok(paths.includes('email'));
    assert.ok(paths.includes('age'));
    assert.ok(paths.includes('tags'));
    assert.ok(paths.includes('extraField'));
  }

  assert.throws(() => UserSchema.parse({}), ValdevraValidationError);

  const jsonSchema = UserSchema.toJsonSchema();
  assert.equal(jsonSchema.type, 'object');
  assert.ok(jsonSchema.properties?.email);
  assert.equal(jsonSchema.properties?.email.format, 'email');
  assert.equal(jsonSchema.properties?.age.type, 'integer');
  assert.deepEqual(jsonSchema.properties?.role.enum, ['admin', 'developer']);
});

test('Router: specificity matching, dynamic params, wildcards, guards, loaders, and history', async () => {
  let authed = false;
  const router = createRouter([
    {
      path: '/',
      meta: { title: 'Home' },
      loader: () => ({ page: 'home' }),
    },
    {
      path: '/users/:id',
      loader: ({ params, query }) => ({ userId: params.id, tab: query.tab ?? 'overview' }),
    },
    {
      path: '/admin',
      guard: () => (authed ? { allow: true } : { allow: false, redirect: '/login', reason: 'Auth required' }),
    },
    {
      path: '/login',
      loader: () => ({ prompt: 'Please sign in' }),
    },
    {
      path: '/docs/*slug',
      loader: ({ params }) => ({ slug: params.slug }),
    },
  ]);

  const userRes = await router.navigate('/users/dev_42?tab=metrics');
  assert.equal(userRes.status, 'matched');
  assert.deepEqual(userRes.params, { id: 'dev_42' });
  assert.deepEqual(userRes.data, { userId: 'dev_42', tab: 'metrics' });

  const redirected = await router.navigate('/admin');
  assert.equal(redirected.path, '/login');

  authed = true;
  const adminRes = await router.navigate('/admin');
  assert.equal(adminRes.path, '/admin');
  assert.equal(adminRes.status, 'matched');

  const docsRes = await router.navigate('/docs/guides/getting-started');
  assert.deepEqual(docsRes.data, { slug: 'guides/getting-started' });

  const backRes = await router.back();
  assert.equal(backRes?.path, '/admin');

  const missing = await router.navigate('/unknown/route');
  assert.equal(missing.status, 'not_found');
});

test('Store & QueryClient: actions, undo/redo time-travel, persistence, and SWR caching', async () => {
  const memMap = new Map<string, string>();
  const memoryStorage = {
    getItem: (k: string) => memMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memMap.set(k, v);
    },
    removeItem: (k: string) => {
      memMap.delete(k);
    },
  };

  const store = createStore({
    name: 'cart',
    persistKey: 'valdevra_test_cart',
    storage: memoryStorage,
    initialState: { items: 0, total: 0 },
    actions: {
      addItem: (s, price: number) => ({ items: s.items + 1, total: s.total + price }),
    },
  });

  store.actions.addItem(25);
  store.actions.addItem(15);
  assert.deepEqual(store.peek(), { items: 2, total: 40 });
  assert.equal(memMap.get('valdevra_test_cart'), JSON.stringify({ items: 2, total: 40 }));

  assert.equal(store.undo(), true);
  assert.deepEqual(store.peek(), { items: 1, total: 25 });
  assert.equal(store.redo(), true);
  assert.deepEqual(store.peek(), { items: 2, total: 40 });

  const qc = createQueryClient();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return { status: 'ok', n: calls };
  };

  const first = await qc.fetchQuery('health', fetcher, { staleTimeMs: 5000 });
  const second = await qc.fetchQuery('health', fetcher, { staleTimeMs: 5000 });
  assert.equal(first.source, 'network');
  assert.equal(second.source, 'cache');
  assert.equal(calls, 1);

  qc.invalidate('health');
  const third = await qc.fetchQuery('health', fetcher, { staleTimeMs: 5000 });
  assert.equal(third.source, 'network');
  assert.equal(calls, 2);
});

test('Middleware Pipeline: cors, bearerAuth, validateBody, rateLimit, and traces', async () => {
  const PayloadSchema = v.object({ title: v.string().min(3) });
  const pipeline = createPipeline()
    .use(cors({ origin: 'https://valdevra.dev' }))
    .use(rateLimit({ windowMs: 10_000, max: 2 }))
    .use(bearerAuth({ verify: (tok) => (tok === 'secret_pro_token' ? { role: 'pro' } : null) }))
    .use(validateBody(PayloadSchema));

  // Missing auth
  const unauth = await pipeline.handle({ method: 'POST', path: '/items', body: { title: 'Test' } });
  assert.equal(unauth.response.status, 401);

  // Invalid body with valid auth
  const badBody = await pipeline.handle({
    method: 'POST',
    path: '/items',
    headers: { Authorization: 'Bearer secret_pro_token' },
    body: { title: 'Hi' },
  });
  assert.equal(badBody.response.status, 400);

  // Rate limit exceeded on 3rd request from same IP
  const limited = await pipeline.handle({
    method: 'POST',
    path: '/items',
    headers: { Authorization: 'Bearer secret_pro_token' },
    body: { title: 'Valid Item' },
  });
  assert.equal(limited.response.status, 429);

  // Fresh IP succeeds
  const ok = await pipeline.handle(
    {
      method: 'POST',
      path: '/items',
      ip: '10.0.0.2',
      headers: { Authorization: 'Bearer secret_pro_token' },
      body: { title: 'Valdevra Release' },
    },
    (ctx) => {
      ctx.res.status = 201;
      ctx.res.body = { created: ctx.state.validatedBody, user: ctx.state.user };
    }
  );

  assert.equal(ok.response.status, 201);
  assert.equal(ok.response.headers['access-control-allow-origin'], 'https://valdevra.dev');
  assert.ok(ok.traces.length >= 4);
});

test('DI Container: singleton, scoped, transient lifetimes, graph inspection, and circular guard', () => {
  const Cfg = createToken<{ region: string }>('Cfg');
  const SingletonSvc = createToken<{ id: string; region: string }>('SingletonSvc');
  const ScopedSvc = createToken<{ uid: string }>('ScopedSvc');
  const TransientSvc = createToken<{ uid: string }>('TransientSvc');

  let seq = 0;
  const container = createContainer()
    .registerValue(Cfg, { region: 'eu-west-2' })
    .register(
      SingletonSvc,
      (cfg: { region: string }) => ({ id: `sg_${++seq}`, region: cfg.region }),
      { lifetime: 'singleton', dependencies: [Cfg] }
    )
    .register(ScopedSvc, () => ({ uid: `sc_${++seq}` }), { lifetime: 'scoped' })
    .register(TransientSvc, () => ({ uid: `tr_${++seq}` }), { lifetime: 'transient' });

  const sA = container.resolve(SingletonSvc);
  const sB = container.resolve(SingletonSvc);
  assert.equal(sA, sB);
  assert.equal(sA.region, 'eu-west-2');

  const scope1 = container.createScope();
  const scope2 = container.createScope();
  assert.equal(scope1.resolve(ScopedSvc), scope1.resolve(ScopedSvc));
  assert.notEqual(scope1.resolve(ScopedSvc), scope2.resolve(ScopedSvc));

  assert.notEqual(container.resolve(TransientSvc), container.resolve(TransientSvc));

  const graph = container.inspectGraph();
  assert.equal(graph.length, 4);

  const CycleA = createToken('CycleA');
  const CycleB = createToken('CycleB');
  container.register(CycleA, () => ({}), { dependencies: [CycleB] });
  container.register(CycleB, () => ({}), { dependencies: [CycleA] });
  assert.throws(() => container.resolve(CycleA), ValdevraDIError);
});

test('SSR Compiler & OpenAPI / SDK Generator: HTML escaping, 200/404 renders, OpenAPI 3.1, and TS client', async () => {
  assert.equal(escapeHtml('<script>"alert"</script>'), '&lt;script&gt;&quot;alert&quot;&lt;/script&gt;');

  const home = definePage({
    path: '/',
    title: 'Home <Pro>',
    loader: async () => ({ region: 'us-east', payload: '</script>' }),
    renderBody: (d) => `<main><h1>${escapeHtml(d.region)}</h1></main>`,
  });

  const createProject = defineEndpoint({
    id: 'createProject',
    method: 'POST',
    path: '/api/projects/:orgId',
    summary: 'Create deployment',
    authRequired: true,
    requestSchema: v.object({ name: v.string().min(2), replicas: v.number().int().min(1) }),
    responseSchema: v.object({ id: v.string(), ok: v.boolean() }),
  });

  const app = compileAppRoutes([home], [createProject]);
  const hit = await app.renderPage('/');
  assert.equal(hit.status, 200);
  assert.ok(hit.html.includes('Home &lt;Pro&gt;'));
  assert.ok(hit.html.includes('\\u003c/script\\u003e'));

  const miss = await app.renderPage('/non-existent');
  assert.equal(miss.status, 404);

  const manifest = app.getManifest();
  assert.equal(manifest.pages.length, 1);
  assert.equal(manifest.endpoints.length, 1);

  const spec = generateOpenApiSpec({
    title: 'Valdevra API',
    version: '1.0.0',
    endpoints: [createProject],
  });
  assert.equal(spec.openapi, '3.1.0');
  assert.ok(spec.paths['/api/projects/{orgId}']?.post);
  assert.ok(spec.components.securitySchemes.bearerAuth);

  const sdk = generateTypeScriptClient(spec, [createProject]);
  assert.ok(sdk.includes('export class ValdevraApiClient'));
  assert.ok(sdk.includes('async createProject(params: { orgId: string }, body:'));
});

test('Bundle Analyzer, Built-in Test Runner, and Realtime Message Schemas', async () => {
  const deadBundle = getValdevraDefaultBundleReport({ includeUnusedLegacy: true });
  assert.equal(deadBundle.deadModules, 1);
  assert.ok(deadBundle.treeShakenSavingsPct > 0);

  const customBundle = analyzeBundle('entry.ts', [
    { name: 'entry.ts', code: 'import "./a";', imports: ['./a'] },
    { name: './a', code: 'export const x = 1;', imports: [] },
    { name: './unused', code: 'export const y = 2;', imports: [] },
  ]);
  assert.equal(customBundle.reachableModules, 2);
  assert.equal(customBundle.deadModules, 1);

  const suiteReport = await runBuiltInFrameworkTests();
  assert.equal(suiteReport.failed, 0);
  assert.equal(suiteReport.passed, 5);

  assert.equal(
    JoinMessageSchema.safeParse({
      type: 'channel:join',
      room: 'deploy-feed',
      clientId: 'cli_1',
      displayName: 'Elena',
    }).success,
    true
  );
  assert.equal(
    LeaveMessageSchema.safeParse({
      type: 'channel:leave',
      room: 'deploy-feed',
      clientId: 'cli_1',
    }).success,
    true
  );
  assert.equal(
    PublishMessageSchema.safeParse({
      type: 'channel:publish',
      id: 'evt_1',
      room: 'deploy-feed',
      event: 'deploy:started',
      clientId: 'cli_1',
      displayName: 'Elena',
    }).success,
    true
  );
  assert.equal(
    PublishMessageSchema.safeParse({
      type: 'channel:publish',
      id: '',
      room: '',
      event: 'deploy:started',
      clientId: 'cli_1',
      displayName: 'Elena',
    }).success,
    false
  );
});

test('Config, Project Scaffolder, ZIP Archive, and Live Benchmarks', async () => {
  const cfg = defineConfig({
    appName: 'My Edge App',
    target: 'edge',
    plugins: { auth: true, realtime: true, openapi: true, di: true },
  });
  assert.equal(cfg.appName, 'my-edge-app');
  assert.equal(cfg.port, 3000);
  assert.equal(cfg.plugins.auth, true);
  assert.equal(cfg.plugins.realtime, true);

  const files = generateProjectFiles(cfg);
  assert.ok(files.some((f) => f.path === 'valdevra.config.ts'));
  assert.ok(files.some((f) => f.path === 'package.json'));
  assert.ok(files.some((f) => f.path === 'server.ts'));
  assert.ok(files.some((f) => f.path === 'src/lib/valdevra-core.ts'));
  assert.ok(files.some((f) => f.path === 'src/worker.ts'));
  assert.ok(files.some((f) => f.path === '.env.example'));
  assert.ok(files.some((f) => f.path === 'src/app.test.ts'));
  const starterPkg = JSON.parse(files.find((f) => f.path === 'package.json')!.content) as {
    scripts: Record<string, string>;
    dependencies: Record<string, string>;
    engines: { node: string };
  };
  assert.equal(starterPkg.scripts.start, 'node server.ts');
  assert.equal(starterPkg.scripts.test, 'node --test src/app.test.ts');
  assert.equal(starterPkg.engines.node, '>=22.18.0');
  assert.equal('@valdevra/core' in starterPkg.dependencies, false);
  assert.ok(files.find((f) => f.path === 'README.md')?.content.includes('Quick Start (Node.js 22.18+)'));

  const zip = buildZipArchive(files);
  // PK\x03\x04 local file header signature
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[2], 0x03);
  assert.equal(zip[3], 0x04);

  const bench = await runValdevraBenchmarks();
  assert.equal(bench.length, 12);
  assert.ok(bench.every((b) => b.opsPerSec > 0));
  for (const id of ['view-ssr', 'view-virtual-window', 'view-tree-inspect', 'compiler-transform', 'compiler-cache', 'tag-cache-lru', 'isr-engine-hit']) {
    assert.ok(bench.some((b) => b.id === id), `Missing benchmark suite ${id}`);
  }
});

test('Pro Completeness: union/record/unknown schemas, redirect cycle guard, SSR param matching, mountEndpoints, defineEnv, and logger', async () => {
  // 1. Advanced Validator types + JSON Schema + TS SDK mapping
  const UnionOrRecord = v.object({
    id: v.union([v.string(), v.number()]),
    labels: v.record(v.string()),
    meta: v.unknown().optional(),
  });
  assert.equal(
    UnionOrRecord.safeParse({ id: 42, labels: { env: 'prod' }, meta: { ok: true } }).success,
    true
  );
  assert.equal(UnionOrRecord.safeParse({ id: true, labels: { env: 123 } }).success, false);
  const schemaJson = UnionOrRecord.toJsonSchema();
  assert.ok(schemaJson.properties?.id.oneOf);
  assert.ok(schemaJson.properties?.labels.additionalProperties);

  const ep = defineEndpoint({
    id: 'upsertItem',
    method: 'POST',
    path: '/api/items/:id',
    summary: 'Upsert item',
    authRequired: true,
    requestSchema: UnionOrRecord,
    responseSchema: v.object({ saved: v.boolean(), itemId: v.string() }),
    handler: ({ params }) => ({ saved: true, itemId: params.id }),
  });

  const spec = generateOpenApiSpec({ title: 'Pro Test', version: '1.0.0', endpoints: [ep] });
  const sdk = generateTypeScriptClient(spec, [ep]);
  assert.ok(sdk.includes('string | number'));
  assert.ok(sdk.includes('Record<string, string>'));

  // 2. Router multi-hop redirect cycle guard
  const cyclicRouter = createRouter([
    { path: '/a', guard: () => ({ allow: false, redirect: '/b' }) },
    { path: '/b', guard: () => ({ allow: false, redirect: '/a' }) },
  ]);
  const cycleRes = await cyclicRouter.navigate('/a');
  assert.equal(cycleRes.status, 'error');
  assert.ok(cycleRes.error?.includes('Redirect cycle detected'));

  // 3. SSR dynamic :param + ?query matching
  const ssrCompiler = compileAppRoutes(
    [
      definePage({
        path: '/projects/:id',
        title: 'Project Detail',
        loader: ({ params, query }) => ({ id: params.id, tab: query.tab ?? 'overview' }),
        renderBody: (d) => `<main><h1>${escapeHtml(d.id)}:${escapeHtml(d.tab)}</h1></main>`,
      }),
    ],
    [ep]
  );
  const dynamicSsr = await ssrCompiler.renderPage('/projects/prj_99?tab=metrics');
  assert.equal(dynamicSsr.status, 200);
  assert.ok(dynamicSsr.html.includes('prj_99:metrics'));

  // 4. mountEndpoints Express route binder (auth, validation, handler execution)
  type MockReq = { headers?: Record<string, string | string[] | undefined>; params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown };
  type MockRes = { status(code: number): MockRes; json(data: unknown): unknown };
  const handlers: Record<string, (req: MockReq, res: MockRes) => unknown> = {};
  const mockExpress = {
    get: (p: string, h: (req: MockReq, res: MockRes) => unknown) => { handlers[`GET ${p}`] = h; },
    post: (p: string, h: (req: MockReq, res: MockRes) => unknown) => { handlers[`POST ${p}`] = h; },
    put: (p: string, h: (req: MockReq, res: MockRes) => unknown) => { handlers[`PUT ${p}`] = h; },
    patch: (p: string, h: (req: MockReq, res: MockRes) => unknown) => { handlers[`PATCH ${p}`] = h; },
    delete: (p: string, h: (req: MockReq, res: MockRes) => unknown) => { handlers[`DELETE ${p}`] = h; },
  };
  const mounted = mountEndpoints(mockExpress, [ep], {
    verifyAuth: (tok) => (tok === 'valid_tok' ? { sub: 'u1' } : null),
  });
  assert.equal(mounted, 1);

  const makeMockRes = () => {
    const out: { statusCode: number; payload: unknown } = { statusCode: 200, payload: null };
    return {
      out,
      status(code: number) {
        out.statusCode = code;
        return this;
      },
      json(data: unknown) {
        out.payload = data;
        return this;
      },
    };
  };

  const unauthRes = makeMockRes();
  await handlers['POST /api/items/:id']({ headers: {}, params: { id: 'i1' }, body: {} }, unauthRes);
  assert.equal(unauthRes.out.statusCode, 401);

  const badBodyRes = makeMockRes();
  await handlers['POST /api/items/:id'](
    { headers: { authorization: 'Bearer valid_tok' }, params: { id: 'i1' }, body: { id: false } },
    badBodyRes
  );
  assert.equal(badBodyRes.out.statusCode, 400);

  const okRes = makeMockRes();
  await handlers['POST /api/items/:id'](
    {
      headers: { authorization: 'Bearer valid_tok' },
      params: { id: 'i1' },
      query: {},
      body: { id: 'abc', labels: { tier: 'pro' } },
    },
    okRes
  );
  assert.equal(okRes.out.statusCode, 201);
  assert.deepEqual(okRes.out.payload, { saved: true, itemId: 'i1' });

  // 5. defineEnv + createLogger + requestId/securityHeaders middleware
  const envCfg = defineEnv(
    {
      PORT: v.number().int().default(3000),
      DEBUG_MODE: v.boolean().default(false),
      API_KEY: v.string().min(4),
    },
    { PORT: '4500', DEBUG_MODE: 'true', API_KEY: 'valdevra_key' }
  );
  assert.equal(envCfg.PORT, 4500);
  assert.equal(envCfg.DEBUG_MODE, true);
  assert.throws(() => defineEnv({ SECRET: v.string().min(8) }, { SECRET: '123' }), ValdevraEnvError);

  const capturedLogs: string[] = [];
  const log = createLogger({
    service: 'audit',
    minLevel: 'warn',
    sink: (_entry, formatted) => capturedLogs.push(formatted),
  });
  log.info('ignored');
  log.child({ reqId: 'r1' }).warn('elevated latency');
  assert.equal(capturedLogs.length, 1);
  assert.ok(capturedLogs[0].includes('r1'));

  const secPipe = createPipeline().use(requestId()).use(securityHeaders());
  const secRes = await secPipe.handle({ method: 'GET', path: '/ping' });
  assert.ok(secRes.response.headers['x-request-id']?.startsWith('req_'));
  assert.equal(secRes.response.headers['x-content-type-options'], 'nosniff');
  assert.equal(secRes.response.headers['x-frame-options'], 'DENY');
});

test('Sandbox: all Studio presets execute cleanly against @valdevra/core', async () => {
  const { executeValdevraSnippet, STUDIO_PRESETS } = await import('./sandbox.ts');
  assert.equal(STUDIO_PRESETS.length, 12);
  for (const preset of STUDIO_PRESETS) {
    const res = await executeValdevraSnippet(preset.code);
    assert.equal(res.ok, true, `Preset ${preset.id} failed: ${res.error}`);
    assert.ok(res.logs.length > 0, `Preset ${preset.id} should emit logs`);
  }
});

test('Edge Fetch Adapter, Signed Cookies/Sessions, CSRF Guard, Response Cache & Graceful Shutdown', async () => {
  // Cookies & HMAC-SHA256 Sessions
  const rawSetCookie = serializeCookie('pref', 'dark mode', {
    httpOnly: true,
    secure: true,
    sameSite: 'None',
    partitioned: true,
    maxAge: 600,
  });
  assert.ok(rawSetCookie.includes('HttpOnly; Secure; SameSite=None; Partitioned'));
  assert.equal(parseCookies('pref=dark%20mode; theme=slate').pref, 'dark mode');

  const sessions = createSessionManager<{ userId: string }>({
    cookieName: 'valdevra_sid',
    ttlSec: 120,
    crossOriginPreview: true,
  });
  const setCookie = await sessions.issueSetCookieHeader({ userId: 'usr_pro_1' }, 1_000_000);
  const readBack = await sessions.readFromCookieHeader(setCookie.split(';')[0], 1_050_000);
  assert.equal(readBack?.claims.userId, 'usr_pro_1');
  // Expired session rejected
  const expired = await sessions.readFromCookieHeader(setCookie.split(';')[0], 1_200_000);
  assert.equal(expired, null);
  // Tampered cookie rejected
  const tampered = await sessions.readFromCookieHeader(`${setCookie.split(';')[0]}X`, 1_050_000);
  assert.equal(tampered, null);

  // Response Cache + ETag 304 + CSRF Guard inside Edge Fetch Handler
  let originInvocations = 0;
  const cachedEndpoint = defineEndpoint({
    id: 'getMetrics',
    method: 'GET',
    path: '/api/metrics',
    summary: 'Metrics with ETag caching',
    handler: () => {
      originInvocations += 1;
      return { nodes: 8, hits: originInvocations };
    },
  });
  const protectedPost = defineEndpoint({
    id: 'createDeploy',
    method: 'POST',
    path: '/api/deploy/:env',
    summary: 'Deploy endpoint',
    authRequired: true,
    requestSchema: v.object({ service: v.string().min(2) }),
    handler: ({ params, body }) => ({ env: params.env, service: body.service }),
  });

  const handler = createFetchHandler({
    pages: [
      definePage({
        path: '/hello/:name',
        title: 'Hello <Edge>',
        loader: ({ params }) => ({ name: params.name }),
        renderBody: (d) => `<main><h1>${escapeHtml(d.name)}</h1></main>`,
      }),
    ],
    endpoints: [cachedEndpoint, protectedPost],
    middlewares: [cors(), cookieCsrfGuard(), responseCache({ ttlMs: 10_000 })],
    verifyAuth: (tok) => (tok === 'edge_ok' ? { role: 'admin' } : null),
  });

  const ssrRes = await handler(new Request('https://edge.valdevra.dev/hello/World'));
  assert.equal(ssrRes.status, 200);
  assert.ok((await ssrRes.text()).includes('Hello &lt;Edge&gt;'));

  const m1 = await handler(new Request('https://edge.valdevra.dev/api/metrics'));
  const m2 = await handler(new Request('https://edge.valdevra.dev/api/metrics'));
  assert.equal(m1.headers.get('x-valdevra-cache'), 'MISS');
  assert.equal(m2.headers.get('x-valdevra-cache'), 'HIT');
  assert.equal(originInvocations, 1);

  const etag = m1.headers.get('etag')!;
  const m304 = await handler(
    new Request('https://edge.valdevra.dev/api/metrics', { headers: { 'if-none-match': etag } })
  );
  assert.equal(m304.status, 304);

  // CSRF rejects cross-origin POST
  const csrfBlocked = await handler(
    new Request('https://edge.valdevra.dev/api/deploy/prod', {
      method: 'POST',
      headers: { origin: 'https://attacker.test', host: 'edge.valdevra.dev' },
      body: JSON.stringify({ service: 'api' }),
    })
  );
  assert.equal(csrfBlocked.status, 403);

  // Authorized same-origin POST validates body and returns 201
  const postOk = await handler(
    new Request('https://edge.valdevra.dev/api/deploy/prod', {
      method: 'POST',
      headers: {
        origin: 'https://edge.valdevra.dev',
        host: 'edge.valdevra.dev',
        authorization: 'Bearer edge_ok',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ service: 'gateway' }),
    })
  );
  assert.equal(postOk.status, 201);
  assert.deepEqual(await postOk.json(), { env: 'prod', service: 'gateway' });

  // Graceful shutdown closes WS sockets, drains idle connections, isolates hook failures, and enforces timeouts
  const closedEvents: string[] = [];
  const shutdownCtrl = attachGracefulShutdown(
    {
      close: (cb) => {
        closedEvents.push('http.close');
        cb();
      },
      closeIdleConnections: () => {
        closedEvents.push('http.closeIdle');
      },
    },
    {
      wsServer: {
        clients: [{ close: (code) => closedEvents.push(`ws.client.${code}`) }],
        close: (cb) => {
          closedEvents.push('ws.close');
          cb?.();
        },
      },
      hooks: [
        () => {
          closedEvents.push('hook.fail');
          throw new Error('simulated teardown error');
        },
        () => void closedEvents.push('hook.stop'),
      ],
    }
  );
  await shutdownCtrl.shutdown('SIGTERM');
  shutdownCtrl.detach();
  assert.deepEqual(closedEvents, [
    'ws.client.1001',
    'ws.close',
    'hook.fail',
    'hook.stop',
    'http.close',
    'http.closeIdle',
  ]);

  const timeoutEvents: string[] = [];
  const hangingShutdown = attachGracefulShutdown(
    {
      close: () => {
        timeoutEvents.push('http.closeCalled');
      },
      closeIdleConnections: () => {
        timeoutEvents.push('http.closeIdle');
      },
      closeAllConnections: () => {
        timeoutEvents.push('http.closeAllFallback');
      },
    },
    { timeoutMs: 15 }
  );
  await hangingShutdown.shutdown('SIGTERM');
  hangingShutdown.detach();
  assert.deepEqual(timeoutEvents, [
    'http.closeCalled',
    'http.closeIdle',
    'http.closeAllFallback',
  ]);
});

test('Background Job Queue, Cron Scheduler, Typed Event Bus & Universal Pro Audit', async () => {
  const bus = createEventBus<{ 'build:ready': { id: string } }>();
  const traces: string[] = [];
  bus.on('build:ready', (d) => void traces.push(`on:${d.id}`));
  bus.onAny((t) => void traces.push(`any:${String(t.event)}`));
  await bus.emit('build:ready', { id: 'b_1' });
  assert.deepEqual(traces, ['on:b_1', 'any:build:ready']);

  const queue = createJobQueue({ concurrency: 2, defaultMaxRetries: 1, baseBackoffMs: 1 });
  let flakyRuns = 0;
  queue.register('flaky', () => {
    flakyRuns += 1;
    if (flakyRuns === 1) throw new Error('Transient');
    return 'ok';
  });
  queue.register('broken', () => {
    throw new Error('Fatal');
  });

  const rec1 = queue.enqueue('flaky', { n: 1 }, { priority: 10 });
  const rec2 = queue.enqueue('broken', { n: 2 });
  await queue.drain();
  assert.equal(rec1.status, 'completed');
  assert.equal(rec1.attempts, 2);
  assert.equal(rec2.status, 'failed');
  assert.equal(queue.getDeadLetters().length, 1);

  assert.equal(queue.retryDeadLetter(rec2.id), true);
  assert.equal(queue.getDeadLetters().length, 0);

  assert.equal(matchesCronExpression('*/15 9-17 * * 1-5', new Date('2026-06-03T10:30:00Z')), true);
  assert.equal(matchesCronExpression('*/15 9-17 * * 1-5', new Date('2026-06-03T10:31:00Z')), false);

  const scheduler = createScheduler();
  let tickHits = 0;
  scheduler.schedule('cleanup', '0 12 * * *', () => {
    tickHits += 1;
  });
  await scheduler.tick(new Date('2026-06-03T12:00:00Z'));
  await scheduler.tick(new Date('2026-06-03T12:00:30Z')); // same minute bucket ignored
  assert.equal(tickHits, 1);

  const audit = await runUniversalCoreAudit('node');
  assert.equal(audit.failed, 0);
  assert.equal(audit.passed, 15);
});

test('VWF Runtime Engine: topological module init, plugin requirements, hooks & cycle guard', async () => {
  const seq: string[] = [];
  const app = createValdevraApp({ config: { appName: 'Vwf Core Test', target: 'node' } });

  app.onHook('beforeInit', () => { seq.push('hook:beforeInit'); });
  app.onHook('afterInit', () => { seq.push('hook:afterInit'); });
  app.onHook('onReady', () => { seq.push('hook:onReady'); });
  app.onHook('beforeStop', () => { seq.push('hook:beforeStop'); });
  app.onHook('afterStop', () => { seq.push('hook:afterStop'); });

  app
    .registerModule({
      id: 'core',
      version: '1.0.0',
      onInit: () => { seq.push('mod:core:init'); },
      onReady: () => { seq.push('mod:core:ready'); },
      onDestroy: () => { seq.push('mod:core:destroy'); },
    })
    .registerModule({
      id: 'auth',
      version: '1.0.0',
      dependencies: ['core'],
      onInit: () => { seq.push('mod:auth:init'); },
      onReady: () => { seq.push('mod:auth:ready'); },
      onDestroy: () => { seq.push('mod:auth:destroy'); },
    })
    .registerPlugin({
      id: 'jwt-plugin',
      name: 'JWT Auth',
      version: '1.0.0',
      requires: ['auth'],
      setup: () => { seq.push('plugin:jwt:setup'); },
      teardown: () => { seq.push('plugin:jwt:teardown'); },
    });

  const diag = await app.start();
  assert.equal(diag.phase, 'ready');
  assert.equal(diag.modules.every((m) => m.status === 'ready'), true);
  assert.equal(diag.plugins[0]?.status, 'active');

  const stopDiag = await app.stop();
  assert.equal(stopDiag.phase, 'stopped');
  assert.deepEqual(seq, [
    'hook:beforeInit',
    'mod:core:init',
    'mod:auth:init',
    'plugin:jwt:setup',
    'hook:afterInit',
    'mod:core:ready',
    'mod:auth:ready',
    'hook:onReady',
    'hook:beforeStop',
    'plugin:jwt:teardown',
    'mod:auth:destroy',
    'mod:core:destroy',
    'hook:afterStop',
  ]);

  const cyclicApp = createValdevraApp();
  cyclicApp.registerModule({ id: 'a', version: '1.0.0', dependencies: ['b'] });
  cyclicApp.registerModule({ id: 'b', version: '1.0.0', dependencies: ['a'] });
  await assert.rejects(() => cyclicApp.start(), VwfLifecycleError);
});

test('Typed Repository, Parameterized SQL Compiler, Rollback Transactions & Migrations', async () => {
  type ServiceRow = { id: string; slug: string; region: 'us-east' | 'eu-west'; replicas: number };
  const table = defineTable<ServiceRow>({
    name: 'services',
    primaryKey: 'id',
    uniqueFields: ['slug'],
    schema: v.object({
      id: v.string().min(1),
      slug: v.string().trim().min(2),
      region: v.enum(['us-east', 'eu-west']),
      replicas: v.number().int().min(1),
    }),
  });

  const repo = createRepository<ServiceRow>(table, { dialect: 'postgres' });
  const migrations = createMigrationRunner([
    {
      version: 2,
      name: 'add_region_index',
      sqlUp: 'CREATE INDEX idx_services_region ON services(region);',
      sqlDown: 'DROP INDEX idx_services_region;',
      up: () => {},
      down: () => {},
    },
    {
      version: 1,
      name: 'create_services',
      sqlUp: 'CREATE TABLE services (id TEXT PRIMARY KEY, slug TEXT UNIQUE, region TEXT, replicas INT);',
      sqlDown: 'DROP TABLE services;',
      up: () => {},
      down: () => repo.clear(),
    },
  ]);

  const applied = await migrations.migrateUp({});
  assert.deepEqual(applied.map((a) => a.version), [1, 2]);

  repo.insert({ id: 'svc_1', slug: 'edge-api', region: 'eu-west', replicas: 5 });
  repo.insert({ id: 'svc_2', slug: 'auth-gw', region: 'us-east', replicas: 2 });

  // Unique constraint guard + rollback
  await assert.rejects(
    () =>
      repo.transaction((tx) => {
        tx.insert({ id: 'svc_3', slug: 'billing', region: 'eu-west', replicas: 3 });
        tx.insert({ id: 'svc_4', slug: 'edge-api', region: 'us-east', replicas: 1 });
      }),
    ValdevraRepositoryError
  );
  assert.equal(repo.count(), 2);

  const qPg = compileSqlQuery<ServiceRow>({
    table: 'services',
    where: { region: 'eu-west', replicas: { gte: 3 } },
    orderBy: { field: 'replicas', direction: 'desc' },
    limit: 5,
    dialect: 'postgres',
  });
  assert.equal(qPg.sql, 'SELECT * FROM services WHERE region = $1 AND replicas >= $2 ORDER BY replicas DESC LIMIT $3');
  assert.deepEqual(qPg.params, ['eu-west', 3, 5]);

  const qSqlite = repo.query().where({ slug: { contains: 'edge' } }).toSql();
  assert.ok(qSqlite.sql.includes('LIKE $1'));
  const ins = compileInsertSql('services', { id: 'svc_9', slug: 'worker', region: 'eu-west', replicas: 1 }, 'sqlite');
  assert.equal(ins.sql, 'INSERT INTO services (id, slug, region, replicas) VALUES (?, ?, ?, ?)');
  assert.throws(() => compileSqlQuery({ table: 'services; DROP TABLE users;--' }), /Invalid SQL table identifier/);
});

test('Telemetry Tracer, Latency Histograms, Production ErrorBoundary & JWT/API-Key/RBAC', async () => {
  const tracer = createTracer({ service: 'pro-api' });
  const metrics = createMetricsRegistry();
  assert.equal(parseTraceparent('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01')?.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');

  const jwt = createJwtManager({ issuer: 'valdevra.pro', audience: 'api' });
  const apiKeys = createApiKeyStore();
  const token = await jwt.sign({ sub: 'dev_1', roles: ['developer'] });
  const adminKey = await apiKeys.issue({ ownerId: 'ops_1', name: 'Ops Automation', scopes: ['cluster:write'], roles: ['admin'] });
  assert.equal('keyHash' in adminKey.record, false);

  const policy = definePolicy([
    { id: 'deny-suspended', role: 'suspended', action: '*', resource: '*', effect: 'deny' },
    { id: 'allow-admin-deploy', role: 'admin', action: 'deploy', resource: 'cluster' },
  ]);

  const pipe = createPipeline()
    .use(tracingMiddleware(tracer, metrics))
    .use(errorBoundary({ exposeDetails: false, metrics }))
    .use(authenticateJwtOrApiKey({ jwt, apiKeys }))
    .use(requirePermission(policy, 'deploy', 'cluster'));

  // Developer JWT lacks deploy permission -> 403
  const forbidden = await pipe.handle({
    method: 'POST',
    path: '/api/deploy',
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(forbidden.response.status, 403);
  assert.ok(forbidden.response.headers['x-trace-id']);

  // Admin API key allowed -> 200; internal thrown error redacted by errorBoundary -> 500
  const allowed = await pipe.handle(
    { method: 'POST', path: '/api/deploy', headers: { 'x-api-key': adminKey.rawKey } },
    (ctx) => {
      ctx.res.body = { ok: true, actor: ctx.state.user };
    }
  );
  assert.equal(allowed.response.status, 200);

  const crash = await pipe.handle(
    { method: 'POST', path: '/api/deploy', headers: { 'x-api-key': adminKey.rawKey } },
    () => {
      throw new ValdevraHttpError(500, 'postgres://admin:supersecret@db/prod', { expose: false });
    }
  );
  assert.equal(crash.response.status, 500);
  assert.equal(JSON.stringify(crash.response.body).includes('supersecret'), false);
  assert.equal(metrics.getHistogram('POST /api/deploy').count, 3);
});

test('Streaming SSR, Safe Preload Links, Islands & CLI Resource Codegen', async () => {
  const preload = buildPreloadLinks([
    { href: '/assets/main.js', as: 'script' },
    { href: 'javascript:alert(1)', as: 'script' },
    { href: '//evil.example/x.js', as: 'script' },
  ]);
  assert.ok(preload.headTagsHtml.includes('/assets/main.js'));
  assert.equal(preload.headTagsHtml.includes('javascript:'), false);
  assert.equal(preload.headTagsHtml.includes('evil.example'), false);

  const island = defineIsland('MetricsChart', { workers: 8, evil: '</script>' }, '<p>Skeleton</p>');
  assert.ok(island.html.includes('data-island="MetricsChart"'));
  assert.equal(island.html.includes('</script>'), false);

  const stream = renderStreamingSsr({
    title: 'Stream <Pro>',
    preload: [{ href: '/assets/main.js', as: 'script' }],
    shellHtml: '<main><h1>Shell</h1><!--island:kpis--></main>',
    islands: [
      {
        id: 'kpis',
        islandName: 'KpiStrip',
        fallbackHtml: '<p>Loading...</p>',
        resolve: async () => ({ html: '<p>99.98% Uptime</p>', props: { uptime: 99.98 } }),
      },
    ],
  });
  const html = await stream.collectText();
  assert.equal(stream.headers['x-valdevra-streaming'], 'chunked');
  assert.ok(html.includes('Stream &lt;Pro&gt;'));
  assert.ok(html.includes('99.98% Uptime'));
  assert.equal(stream.getChunkTraces().length, 3);

  const scaffold = generateResourceScaffold({
    resourceName: 'AuditLog',
    fields: [
      { name: 'actor', type: 'string', min: 2 },
      { name: 'status', type: 'enum', enumValues: ['ok', 'denied'] },
    ],
    authRequired: true,
  });
  assert.equal(scaffold.length, 4);
  assert.ok(scaffold.some((f) => f.path === 'src/schemas/audit-log.schema.ts'));
  assert.ok(scaffold.some((f) => f.path === 'src/repositories/audit-log.repo.ts'));
  assert.ok(scaffold.some((f) => f.path === 'src/routes/api/audit-log.ts'));
  assert.ok(scaffold.some((f) => f.path === 'src/tests/audit-log.test.ts'));
});

test('Ecosystem Adapters: Pino/Winston logging, Standard Schema v1 (Zod/Valibot), Redis cache, SQL pool, Auth & Node HTTP', async () => {
  // 1. Pino & Winston logger adapters injected into Core Kernel
  const pinoLogs: Array<{ objOrMsg: unknown; msg?: string }> = [];
  const pinoAdapter = adaptLogger(
    {
      level: 'info',
      debug: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: o, msg: m }),
      info: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: o, msg: m }),
      warn: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: o, msg: m }),
      error: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: o, msg: m }),
      child: (bindings) => ({
        level: 'info',
        debug: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: { bindings, o }, msg: m }),
        info: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: { bindings, o }, msg: m }),
        warn: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: { bindings, o }, msg: m }),
        error: (o: Record<string, unknown> | string, m?: string) => pinoLogs.push({ objOrMsg: { bindings, o }, msg: m }),
      }),
    },
    { style: 'pino' }
  );

  const winstonLogs: Array<{ level: string; message: string; meta?: Record<string, unknown> }> = [];
  const winstonAdapter = adaptLogger({
    log: (level, message, meta) => winstonLogs.push({ level, message, meta }),
  });

  const memCache = createMemoryCacheAdapter({ maxEntries: 50 });
  const app = createValdevraApp({
    config: { appName: 'adapter-app' },
    logger: pinoAdapter,
    cache: memCache,
  });
  await app.start();
  app.context.logger.info('Booted with Pino', { port: 3000 });
  winstonAdapter.warn('Winston warning', { code: 'W_01' });
  await app.cache.set('session:1', { user: 'ada' }, 60);
  assert.deepEqual(await app.cache.get('session:1'), { user: 'ada' });
  assert.deepEqual(pinoLogs[0], { objOrMsg: { port: 3000 }, msg: 'Booted with Pino' });
  assert.deepEqual(winstonLogs[0], { level: 'warn', message: 'Winston warning', meta: { code: 'W_01' } });
  await app.stop();

  // 2. Standard Schema v1 (Zod 3.24+ / Valibot 1.0+ contract) + Zod .safeParse() duck-type
  const stdSchema = {
    '~standard': {
      version: 1 as const,
      vendor: 'valibot',
      validate: (input: unknown) => {
        if (typeof input === 'object' && input !== null && 'email' in input && typeof (input as { email: unknown }).email === 'string') {
          return { value: { email: (input as { email: string }).email.toLowerCase() } };
        }
        return { issues: [{ path: ['email'], message: 'Valid email string required' }] };
      },
    },
  };
  const adaptedStd = adaptSchema<{ email: string }>(stdSchema);
  assert.equal(adaptedStd.vendor, 'valibot');
  const stdOk = await adaptedStd.safeParseAsync({ email: 'DEV@VALDEVRA.IO' });
  assert.equal(stdOk.success, true);
  if (stdOk.success) assert.equal(stdOk.data.email, 'dev@valdevra.io');
  const stdBad = await adaptedStd.safeParseAsync({});
  assert.equal(stdBad.success, false);
  if (!stdBad.success) assert.equal(stdBad.errors[0].path, 'email');

  const zodLike = adaptSchema({
    safeParse: (input: unknown) =>
      typeof input === 'number'
        ? { success: true as const, data: input }
        : { success: false as const, error: { issues: [{ path: ['count'], message: 'Expected number' }] } },
  });
  assert.equal((await zodLike.safeParseAsync('bad')).success, false);

  // 3. Redis-like Cache Adapter (ioredis / node-redis modes)
  const kv = new Map<string, string>();
  const redisCache = adaptRedisLikeCache(
    {
      get: async (k) => kv.get(k) ?? null,
      set: async (k, val) => {
        kv.set(k, val);
        return 'OK';
      },
      del: async (k) => (kv.delete(k) ? 1 : 0),
    },
    { prefix: 'vwf:', mode: 'node-redis' }
  );
  await redisCache.set('token:u1', { role: 'admin' }, 120);
  assert.deepEqual(await redisCache.get('token:u1'), { role: 'admin' });
  assert.equal(kv.has('vwf:token:u1'), true);
  assert.equal(await redisCache.del('token:u1'), true);

  // 4. SQL Pool Adapter with atomic rollback
  const executedSql: string[] = [];
  const sqlAdapter = adaptSqlPool({
    query: async (sql) => {
      executedSql.push(sql);
      return { rows: [{ id: 1 } as Record<string, unknown>], rowCount: 1 };
    },
  });
  await assert.rejects(() =>
    sqlAdapter.transaction(async (tx) => {
      await tx.execute('INSERT INTO audit VALUES ($1)', ['ok']);
      throw new Error('Abort TX');
    })
  );
  assert.deepEqual(executedSql, ['BEGIN', 'INSERT INTO audit VALUES ($1)', 'ROLLBACK']);

  // 5. Auth Provider & Structural Node HTTP Fetch Bridge
  const authPipe = createPipeline().use(
    authenticateWithProvider({
      name: 'oidc-demo',
      verifyToken: async (tok) => (tok === 'good-jwt' ? { sub: 'u_99' } : null),
    })
  );
  assert.equal((await authPipe.handle({ method: 'GET', path: '/me' })).response.status, 401);
  assert.equal(
    (await authPipe.handle({ method: 'GET', path: '/me', headers: { authorization: 'Bearer good-jwt' } }, (c) => {
      c.res.body = c.state.user;
    })).response.status,
    200
  );

  const listener = createNodeHttpRequestListener(async (req) => new Response(`Echo:${new URL(req.url).pathname}`, { status: 200 }));
  const mockRes = { statusCode: 0, headers: {} as Record<string, string>, body: '' };
  await listener(
    {
      method: 'GET',
      url: '/hello',
      headers: { host: 'localhost:3000' },
      async *[Symbol.asyncIterator]() {},
    },
    {
      get statusCode() {
        return mockRes.statusCode;
      },
      set statusCode(code: number) {
        mockRes.statusCode = code;
      },
      setHeader(name, val) {
        mockRes.headers[name] = val;
      },
      end(chunk) {
        mockRes.body = chunk instanceof Uint8Array ? new TextDecoder().decode(chunk) : String(chunk ?? '');
      },
    }
  );
  assert.equal(mockRes.statusCode, 200);
  assert.equal(mockRes.body, 'Echo:/hello');
});

test('Clean Architecture Boundaries: @valdevra/core isolates React & Node built-ins', () => {
  const coreBarrel = fs.readFileSync(path.resolve('packages/core/src/index.ts'), 'utf8');
  const exportMatches = [...coreBarrel.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.ok(exportMatches.length >= 9);

  for (const relPath of exportMatches) {
    const abs = path.resolve('packages/core/src', relPath);
    const source = fs.readFileSync(abs, 'utf8');
    const importHeader = source.split(/\n(?:export|function|class|const|let|var|interface|type)\s/)[0];
    assert.equal(
      /\bfrom\s+['"]react(?:-dom)?(?:\/[^'"]*)?['"]/.test(importHeader),
      false,
      `${relPath} in @valdevra/core must not import React`
    );
    assert.equal(
      /\bfrom\s+['"]node:/.test(importHeader),
      false,
      `${relPath} in @valdevra/core runtime must not import Node-only built-ins`
    );
  }

  // Verify packages/react separates browser bindings (.) from react-dom/server (./server)
  const reactIndex = fs.readFileSync(path.resolve('packages/react/src/index.tsx'), 'utf8');
  const reactRuntime = fs.readFileSync(path.resolve('src/valdevra/react.tsx'), 'utf8');
  assert.equal(/react-dom\/server|node:/.test(reactIndex), false);
  assert.equal(/react-dom\/server|node:/.test(reactRuntime), false);

  const reactPkg = JSON.parse(fs.readFileSync(path.resolve('packages/react/package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    exports?: Record<string, unknown>;
  };
  assert.equal(Object.keys(reactPkg.dependencies ?? {}).length, 0);
  assert.ok(reactPkg.peerDependencies?.react);
  assert.ok(reactPkg.peerDependencies?.['react-dom']);
  assert.ok(reactPkg.exports?.['./server']);

  const corePkg = JSON.parse(fs.readFileSync(path.resolve('packages/core/package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    sideEffects?: boolean;
  };
  assert.equal(Object.keys(corePkg.dependencies ?? {}).length, 0);
  assert.equal(corePkg.sideEffects, false);

  // Verify no workspace uses pnpm-only workspace:* protocol, internal workspaces remain private,
  // and @valdevra/valdevra is the sole unified public npm package.
  for (const pkgName of ['types', 'core', 'ai-core', 'ai-models', 'ai-agents', 'ai-memory', 'ai-protocols', 'ai-evals', 'react', 'server', 'cli', 'valdevra']) {
    const rawPkg = fs.readFileSync(path.resolve(`packages/${pkgName}/package.json`), 'utf8');
    assert.equal(rawPkg.includes('workspace:'), false, `packages/${pkgName}/package.json must not lock out npm with workspace:*`);
    const parsedPkg = JSON.parse(rawPkg) as {
      private?: boolean;
      license?: string;
      main?: string;
      types?: string;
      files?: string[];
      publishConfig?: { access?: string };
      repository?: { url?: string; directory?: string };
    };
    if (pkgName === 'valdevra') {
      assert.notEqual(parsedPkg.private, true, 'packages/valdevra must not be private');
      assert.equal(parsedPkg.publishConfig?.access, 'public');
    } else {
      assert.equal(parsedPkg.private, true, `internal workspace packages/${pkgName} must be private`);
    }
    assert.equal(parsedPkg.license, 'MIT');
    assert.equal(parsedPkg.main, './dist/index.js');
    assert.equal(parsedPkg.types, './dist/index.d.ts');
    assert.ok(parsedPkg.files?.includes('dist'));
    assert.ok(parsedPkg.files?.includes('README.md'));
    assert.ok(parsedPkg.files?.includes('LICENSE'));
    assert.equal(parsedPkg.repository?.directory, `packages/${pkgName}`);
  }
  assert.equal(fs.existsSync(path.resolve('.github/workflows/ci.yml')), true);
  assert.equal(fs.existsSync(path.resolve('.github/workflows/release.yml')), true);
  assert.equal(fs.existsSync(path.resolve('.github/workflows/publish.yml')), true);
});

test('Security & Isolation: Plugin input schema & permission allowlist validation + workspace specifier resolution', async () => {
  const securedApp = createValdevraApp({
    config: { appName: 'policy-app' },
    allowedPluginPermissions: ['telemetry:read'],
  });

  // 1. Rejects undeclared/disallowed plugin permissions
  assert.throws(
    () =>
      securedApp.registerPlugin({
        id: 'unsafe-plugin',
        name: 'Unsafe',
        version: '1.0.0',
        permissions: ['fs:write'],
        setup: () => {},
      }),
    (err: unknown) => err instanceof VwfLifecycleError && err.code === 'PLUGIN_PERMISSION_DENIED'
  );

  // 2. Validates plugin optionsSchema before setup
  assert.throws(
    () =>
      securedApp.registerPlugin(
        {
          id: 'metrics-plugin',
          name: 'Metrics',
          version: '1.0.0',
          permissions: ['telemetry:read'],
          optionsSchema: v.object({ sampleRate: v.number().min(0).max(1) }),
          setup: () => {},
        },
        { sampleRate: 5 }
      ),
    (err: unknown) => err instanceof VwfLifecycleError && err.code === 'INVALID_PLUGIN_OPTIONS'
  );

  // 3. Accepts valid schema + allowed permission and surfaces permissions in diagnostics
  securedApp.registerPlugin(
    {
      id: 'metrics-plugin',
      name: 'Metrics',
      version: '1.0.0',
      permissions: ['telemetry:read'],
      optionsSchema: v.object({ sampleRate: v.number().min(0).max(1) }),
      setup: () => {},
    },
    { sampleRate: 0.5 }
  );
  const diag = await securedApp.start();
  assert.deepEqual(diag.plugins[0].permissions, ['telemetry:read']);
  await securedApp.stop();

  // 4. Real workspace specifier dynamic import & CJS require compatibility in Node
  const corePkgMod = await import('@valdevra/core');
  assert.equal(typeof corePkgMod.createValdevraApp, 'function');
  assert.equal(typeof corePkgMod.adaptSchema, 'function');

  const serverPkgMod = await import('@valdevra/server');
  assert.equal(typeof serverPkgMod.createFetchHandler, 'function');
  assert.equal(typeof serverPkgMod.createRepository, 'function');

  // 5. No global object or native prototype mutations after importing and executing Valdevra Core
  assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(), [
    '__defineGetter__',
    '__defineSetter__',
    '__lookupGetter__',
    '__lookupSetter__',
    '__proto__',
    'constructor',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
    'toString',
    'valueOf',
  ]);
  assert.equal(typeof globalThis.fetch, 'function');
  assert.equal(typeof globalThis.Request, 'function');
  assert.equal(typeof globalThis.Response, 'function');
});

test('Pro Core SDK: SemVer guard, Extension Points, PluginContext permissions, Startup Rollback, Island Error Boundary, Prometheus & Plugin Codegen', async () => {
  // 1. SemVer range evaluation & SDK_VERSION_INCOMPATIBLE rejection
  assert.equal(satisfiesSemver('^1.0.0', VALDEVRA_SDK_VERSION), true);
  assert.equal(satisfiesSemver('~1.0.0', '1.0.4'), true);
  assert.equal(satisfiesSemver('>=1.0.0', '1.1.0'), true);
  assert.equal(satisfiesSemver('^2.0.0', VALDEVRA_SDK_VERSION), false);

  const sdkApp = createValdevraApp({
    config: { appName: 'pro-sdk-test' },
    allowedPluginPermissions: ['telemetry:read', 'routes:register'],
  });

  assert.throws(
    () =>
      sdkApp.registerPlugin({
        id: 'legacy-plugin',
        name: 'Legacy Plugin',
        version: '0.9.0',
        sdkVersion: '^0.9.0',
        setup: () => {},
      }),
    (err: unknown) => err instanceof VwfLifecycleError && err.code === 'SDK_VERSION_INCOMPATIBLE'
  );

  // 2. Typed Extension Points + scoped PluginContext capability checks
  const RoutesPoint = defineExtensionPoint<{ method: string; path: string }>('http:routes', 'Plugin route hooks');
  sdkApp.registerExtensionPoint(RoutesPoint);

  const rollbackLog: string[] = [];
  sdkApp.registerModule(
    defineModule({
      id: 'core-db',
      version: '1.0.0',
      sdkVersion: '^1.0.0',
      onInit: () => { rollbackLog.push('mod:init'); },
      onDestroy: () => { rollbackLog.push('mod:destroy'); },
    })
  );

  sdkApp.registerPlugin(
    definePlugin({
      id: 'good-plugin',
      name: 'Good Plugin',
      version: '1.0.0',
      sdkVersion: '^1.0.0',
      permissions: ['routes:register'],
      setup(ctx) {
        assert.equal(ctx.pluginId, 'good-plugin');
        assert.equal(ctx.hasPermission('routes:register'), true);
        assert.equal(ctx.hasPermission('db:drop'), false);
        ctx.assertPermission('routes:register');
        ctx.contribute(RoutesPoint, { method: 'GET', path: '/api/plugin-health' });
        rollbackLog.push('plugin1:setup');
      },
      teardown: () => { rollbackLog.push('plugin1:teardown'); },
    })
  );

  // Register a failing second plugin to prove atomic startup rollback
  sdkApp.registerPlugin(
    definePlugin({
      id: 'failing-plugin',
      name: 'Failing Plugin',
      version: '1.0.0',
      sdkVersion: '^1.0.0',
      permissions: ['telemetry:read'],
      setup(ctx) {
        // Attempting to assert undeclared permission throws PLUGIN_PERMISSION_DENIED
        ctx.assertPermission('routes:register');
      },
    })
  );

  await assert.rejects(
    () => sdkApp.start(),
    (err: unknown) => err instanceof VwfLifecycleError && err.code === 'PLUGIN_PERMISSION_DENIED'
  );
  assert.equal(sdkApp.getPhase(), 'error');
  assert.deepEqual(rollbackLog, ['mod:init', 'plugin1:setup', 'plugin1:teardown', 'mod:destroy']);

  // Extension point still clean when testing a healthy app
  const healthyApp = createValdevraApp({
    config: { appName: 'healthy-sdk' },
    allowedPluginPermissions: ['routes:register'],
  });
  healthyApp.registerExtensionPoint(RoutesPoint);
  const disposedOrder: string[] = [];
  healthyApp.registerPlugin(
    definePlugin({
      id: 'routes-ext',
      name: 'Routes Ext',
      version: '1.0.0',
      sdkVersion: '^1.0.0',
      permissions: ['routes:register'],
      setup(ctx) {
        ctx.contribute(RoutesPoint, { method: 'GET', path: '/ext' });
        ctx.registerResource({ id: 'res-first', dispose: () => { disposedOrder.push('first'); } });
        ctx.registerResource({ id: 'res-second', dispose: () => { disposedOrder.push('second'); } });
      },
    })
  );
  const diag = await healthyApp.start();
  assert.equal(diag.sdkVersion, VALDEVRA_SDK_VERSION);
  assert.equal(diag.extensionPoints[0].id, 'http:routes');
  assert.equal(diag.extensionPoints[0].contributionsCount, 1);
  assert.deepEqual(healthyApp.getExtensions(RoutesPoint), [{ method: 'GET', path: '/ext' }]);
  await healthyApp.stop();
  assert.deepEqual(disposedOrder, ['second', 'first']);

  // 3. Streaming SSR per-island Error Boundary recovery
  const stream = renderStreamingSsr({
    title: 'Resilient Stream',
    shellHtml: '<div><!--island:ok--><!--island:broken--></div>',
    islands: [
      { id: 'ok', fallbackHtml: '...', resolve: async () => ({ html: '<b>Healthy</b>' }) },
      {
        id: 'broken',
        fallbackHtml: '...',
        onError: (err) => `<div data-island-error="true">${escapeHtml(err instanceof Error ? err.message : 'err')}</div>`,
        resolve: async () => { throw new Error('Redis offline'); },
      },
    ],
  });
  const streamedHtml = await stream.collectText();
  assert.ok(streamedHtml.includes('<b>Healthy</b>'));
  assert.ok(streamedHtml.includes('data-island-error="true">Redis offline</div>'));
  assert.ok(streamedHtml.includes('</html>'));

  // 4. Prometheus metrics exposition
  const metrics = createMetricsRegistry();
  metrics.increment('http.requests', 3);
  metrics.observeLatency('GET /health', 4.5);
  const promText = metrics.toPrometheusText();
  assert.ok(promText.includes('# TYPE valdevra_http_requests_total counter'));
  assert.ok(promText.includes('valdevra_http_requests_total 3'));
  assert.ok(promText.includes('valdevra_http_request_duration_ms{route="GET /health",quantile="0.95"}'));

  // 5. Codegen coreImportPath consistency + Plugin SDK Scaffold generator
  const resourceWithCorePkg = generateResourceScaffold({
    resourceName: 'BillingPlan',
    fields: [{ name: 'tier', type: 'enum', enumValues: ['free', 'pro'] }],
    coreImportPath: '@valdevra/core',
  });
  const routeFile = resourceWithCorePkg.find((f) => f.path === 'src/routes/api/billing-plan.ts')!;
  assert.ok(routeFile.content.includes("from '@valdevra/core'"));

  const metricsMod = generateModuleScaffold({ moduleName: 'MetricsFeed' });
  const modDef = metricsMod.find((f) => f.path === 'src/modules/metrics-feed.module.ts');
  assert.ok(modDef);
  assert.ok(modDef.content.includes('MetricsFeedServiceToken'));
  assert.ok(modDef.content.includes('metricsFeedModule'));

  const pluginFiles = generatePluginScaffold({
    pluginId: 'rate-quota',
    name: 'Rate Quota',
    permissions: ['telemetry:read'],
    extensionPointId: 'vwf:middleware',
  });
  assert.equal(pluginFiles.length, 3);
  assert.ok(pluginFiles[0].content.includes('VALDEVRA_SDK_VERSION'));
  assert.ok(pluginFiles[1].content.includes('definePlugin'));
  assert.ok(pluginFiles[2].content.includes('createValdevraApp'));
});

test('Pro Core SDK v2: Standard Schema v1 bi-directional, Capabilities Registry, Health Probes & Request Scope Isolation', async () => {
  // 1. Every v.* schema natively implements Standard Schema v1 (~standard)
  const OrderSchema = v.object({
    id: v.string().trim().min(2),
    quantity: v.number().int().min(1),
  });
  assert.equal(OrderSchema['~standard'].version, 1);
  assert.equal(OrderSchema['~standard'].vendor, 'valdevra');
  const validStd = OrderSchema['~standard'].validate({ id: '  ord_1  ', quantity: 3 });
  assert.equal(validStd instanceof Promise, false);
  assert.equal('issues' in validStd, false);
  if (!(validStd instanceof Promise) && !('issues' in validStd)) {
    assert.deepEqual(validStd.value, { id: 'ord_1', quantity: 3 });
  }
  const invalidStd = OrderSchema['~standard'].validate({ id: 'x', quantity: 0 });
  assert.equal(invalidStd instanceof Promise, false);
  assert.equal('issues' in invalidStd, true);
  if (!(invalidStd instanceof Promise) && 'issues' in invalidStd && invalidStd.issues) {
    assert.equal(invalidStd.issues.length, 2);
  }
  const bridged = adaptSchema(OrderSchema['~standard'] ? OrderSchema : OrderSchema);
  assert.equal((await bridged.safeParseAsync({ id: 'ord_2', quantity: 2 })).success, true);

  // 2. Capabilities Registry + Health Probes (healthy -> degraded -> unhealthy)
  const app = createValdevraApp({
    config: { appName: 'pro-v2-core' },
    allowedPluginPermissions: ['telemetry:read'],
  });
  let nonCriticalHealthy = true;
  let criticalHealthy = true;

  app
    .registerCapability('cache:in-memory', { version: '1.0.0', provider: '@valdevra/core' })
    .registerHealthCheck('db-primary', () => ({ ok: criticalHealthy, detail: 'primary-pool' }), { critical: true })
    .registerHealthCheck('metrics-sink', () => ({ ok: nonCriticalHealthy, detail: 'prom-sink' }), { critical: false })
    .registerPlugin({
      id: 'telemetry-cap',
      name: 'Telemetry Capability',
      version: '1.0.0',
      permissions: ['telemetry:read'],
      setup(ctx) {
        ctx.registerCapability('telemetry:prometheus', { version: '1.0.0', provider: ctx.pluginId });
      },
    });

  const diag = await app.start();
  assert.equal(app.hasCapability('cache:in-memory'), true);
  assert.equal(app.hasCapability('telemetry:prometheus'), true);
  assert.equal(diag.capabilities.length, 2);

  const healthyReport = await app.checkHealth();
  assert.equal(healthyReport.healthy, true);
  assert.equal(healthyReport.status, 'healthy');
  assert.equal(healthyReport.checks['db-primary'].ok, true);

  nonCriticalHealthy = false;
  const degradedReport = await app.checkHealth();
  assert.equal(degradedReport.healthy, true);
  assert.equal(degradedReport.status, 'degraded');

  criticalHealthy = false;
  const unhealthyReport = await app.checkHealth();
  assert.equal(unhealthyReport.healthy, false);
  assert.equal(unhealthyReport.status, 'unhealthy');

  // 3. Request Scope Isolation: isolated DI scoped services + LIFO disposal even when throwing
  const RequestCtxToken = createToken<{ reqId: string }>('RequestCtx');
  let scopedCreations = 0;
  app.container.register(
    RequestCtxToken,
    () => {
      scopedCreations += 1;
      return { reqId: `instance_${scopedCreations}` };
    },
    { lifetime: 'scoped' }
  );

  const cleanupOrder: string[] = [];
  await assert.rejects(
    () =>
      app.runInRequestScope({ requestId: 'req_fail_1', traceId: 'trace_abc' }, (scope) => {
        const a = scope.container.resolve(RequestCtxToken);
        const b = scope.container.resolve(RequestCtxToken);
        assert.equal(a, b);
        scope.registerResource({ id: 'lock-1', dispose: () => { cleanupOrder.push('lock-1'); } });
        scope.registerResource({ id: 'conn-2', dispose: () => { cleanupOrder.push('conn-2'); } });
        throw new Error('Handler failed midway');
      }),
    /Handler failed midway/
  );
  assert.deepEqual(cleanupOrder, ['conn-2', 'lock-1']);

  const pipe = createPipeline().use(app.createRequestScopeMiddleware());
  const pipeRes = await pipe.handle(
    { method: 'GET', path: '/scoped', headers: { 'x-request-id': 'req_pipe_42' } },
    (ctx) => {
      const scope = ctx.state.vwfScope as { requestId: string; container: { resolve: typeof app.container.resolve } };
      const instance = scope.container.resolve(RequestCtxToken);
      ctx.res.body = { requestId: scope.requestId, instance };
    }
  );
  assert.equal(pipeRes.response.headers['x-request-id'], 'req_pipe_42');
  assert.equal(scopedCreations, 2);

  await app.stop();
});

test('Pro Core SDK: cleanup failures are aggregated without masking primary failures or skipping cleanup', async () => {
  const requestApp = createValdevraApp({ config: { appName: 'request-cleanup-errors' } });
  const requestCleanupError = new Error('request resource close failed');
  const requestCleanupOrder: string[] = [];

  await assert.rejects(
    () =>
      requestApp.runInRequestScope({ requestId: 'req_cleanup_1' }, (scope) => {
        scope.registerResource({ id: 'older', dispose: () => { requestCleanupOrder.push('older'); } });
        scope.registerResource({
          id: 'newer',
          dispose: () => {
            requestCleanupOrder.push('newer');
            throw requestCleanupError;
          },
        });
      }),
    (error: unknown) =>
      error instanceof AggregateError &&
      error.errors.length === 1 &&
      (error.errors[0] as Error).cause === requestCleanupError
  );
  assert.deepEqual(requestCleanupOrder, ['newer', 'older']);
  assert.equal(requestApp.getActiveRequestCount(), 0);

  const disposedScope = requestApp.createRequestScope({ requestId: 'req_already_disposed' });
  await disposedScope.dispose();
  assert.throws(
    () => disposedScope.registerResource({ id: 'late-resource', dispose: () => {} }),
    (error: unknown) => error instanceof VwfLifecycleError && error.code === 'INVALID_PHASE'
  );

  const idleStopApp = createValdevraApp({ config: { appName: 'idle-stop-cleanup' } });
  let idleAppResourceDisposed = false;
  let idleScopeResourceDisposed = false;
  let idleModuleDestroyed = false;
  let idlePluginTornDown = false;
  idleStopApp.registerResource({
    id: 'idle-app-resource',
    dispose: () => { idleAppResourceDisposed = true; },
  });
  idleStopApp.registerModule({
    id: 'never-started-module',
    version: '1.0.0',
    onDestroy: () => { idleModuleDestroyed = true; },
  });
  idleStopApp.registerPlugin({
    id: 'never-started-plugin',
    name: 'Never Started Plugin',
    version: '1.0.0',
    setup: () => {},
    teardown: () => { idlePluginTornDown = true; },
  });
  const idleScope = idleStopApp.createRequestScope({ requestId: 'req_before_start' });
  idleScope.registerResource({
    id: 'idle-scope-resource',
    dispose: () => { idleScopeResourceDisposed = true; },
  });
  await idleStopApp.stop();
  assert.equal(idleAppResourceDisposed, true);
  assert.equal(idleScopeResourceDisposed, true);
  assert.equal(idleModuleDestroyed, false);
  assert.equal(idlePluginTornDown, false);
  assert.equal(idleStopApp.getPhase(), 'stopped');

  const requestOperationError = new Error('request handler failed');
  await assert.rejects(
    () =>
      requestApp.runInRequestScope({ requestId: 'req_cleanup_2' }, (scope) => {
        scope.registerResource({ id: 'failing-close', dispose: () => { throw requestCleanupError; } });
        throw requestOperationError;
      }),
    (error: unknown) =>
      error instanceof AggregateError &&
      error.errors[0] === requestOperationError &&
      error.errors[1] instanceof AggregateError
  );

  const partialInitError = new Error('module initialization failed');
  const partialRollbackError = new Error('partial module rollback failed');
  let partialRollbackCalled = false;
  const partialStartupApp = createValdevraApp({ config: { appName: 'partial-startup-errors' } });
  partialStartupApp.registerModule({
    id: 'partial-module',
    version: '1.0.0',
    onInit: () => { throw partialInitError; },
    onDestroy: () => {
      partialRollbackCalled = true;
      throw partialRollbackError;
    },
  });
  await assert.rejects(
    () => partialStartupApp.start(),
    (error: unknown) =>
      error instanceof AggregateError &&
      error.errors[0] === partialInitError &&
      error.errors[1] instanceof AggregateError &&
      error.errors[1].errors.some(
        (failure: unknown) => failure instanceof Error && failure.cause === partialRollbackError
      )
  );
  assert.equal(partialRollbackCalled, true);

  const startupError = new Error('plugin setup failed');
  const rollbackError = new Error('module rollback failed');
  const pluginRollbackError = new Error('partial plugin rollback failed');
  let partialPluginRollbackCalled = false;
  const startupApp = createValdevraApp({ config: { appName: 'startup-cleanup-errors' } });
  startupApp.registerModule({
    id: 'rollback-module',
    version: '1.0.0',
    onDestroy: () => { throw rollbackError; },
  });
  startupApp.registerPlugin({
    id: 'failing-startup-plugin',
    name: 'Failing Startup Plugin',
    version: '1.0.0',
    setup: () => { throw startupError; },
    teardown: () => {
      partialPluginRollbackCalled = true;
      throw pluginRollbackError;
    },
  });
  await assert.rejects(
    () => startupApp.start(),
    (error: unknown) =>
      error instanceof AggregateError &&
      error.errors[0] === startupError &&
      error.errors[1] instanceof AggregateError &&
      error.errors[1].errors.some(
        (failure: unknown) => failure instanceof Error && failure.cause === pluginRollbackError
      ) &&
      error.errors[1].errors.some(
        (failure: unknown) => failure instanceof Error && failure.cause === rollbackError
      )
  );
  assert.equal(partialPluginRollbackCalled, true);
  assert.equal(startupApp.getPhase(), 'error');

  const shutdownApp = createValdevraApp({ config: { appName: 'shutdown-cleanup-errors' } });
  const shutdownCleanupError = new Error('application resource close failed');
  const shutdownCleanupOrder: string[] = [];
  let scopeDuringShutdownRejected = false;
  shutdownApp.onHook('beforeStop', () => {
    try {
      shutdownApp.createRequestScope({ requestId: 'req_during_shutdown' });
    } catch (error) {
      scopeDuringShutdownRejected = error instanceof VwfLifecycleError && error.code === 'INVALID_PHASE';
    }
  });
  shutdownApp.registerResource({ id: 'older', dispose: () => { shutdownCleanupOrder.push('older'); } });
  shutdownApp.registerResource({
    id: 'newer',
    dispose: () => {
      shutdownCleanupOrder.push('newer');
      throw shutdownCleanupError;
    },
  });
  await shutdownApp.start();
  let shutdownFailure: unknown;
  await assert.rejects(
    () => shutdownApp.stop(),
    (error: unknown) => {
      shutdownFailure = error;
      return error instanceof AggregateError &&
        error.errors.some(
          (failure: unknown) =>
            failure instanceof Error &&
            failure.cause instanceof AggregateError &&
            failure.cause.errors.some(
              (resourceFailure: unknown) =>
                resourceFailure instanceof Error && resourceFailure.cause === shutdownCleanupError
            )
        );
    }
  );
  assert.deepEqual(shutdownCleanupOrder, ['newer', 'older']);
  assert.equal(scopeDuringShutdownRejected, true);
  assert.equal(shutdownApp.getPhase(), 'stopped');
  assert.throws(
    () => shutdownApp.createRequestScope({ requestId: 'req_after_shutdown' }),
    (error: unknown) => error instanceof VwfLifecycleError && error.code === 'INVALID_PHASE'
  );
  assert.throws(
    () => shutdownApp.registerResource({ id: 'late-app-resource', dispose: () => {} }),
    (error: unknown) => error instanceof VwfLifecycleError && error.code === 'INVALID_PHASE'
  );
  await assert.rejects(() => shutdownApp.stop(), (error: unknown) => error === shutdownFailure);

  const teardownApp = createValdevraApp({ config: { appName: 'teardown-errors' } });
  const teardownOrder: string[] = [];
  teardownApp.registerModule({
    id: 'teardown-module',
    version: '1.0.0',
    onDestroy: () => {
      teardownOrder.push('module');
      throw new Error('module teardown failed');
    },
  });
  teardownApp.registerPlugin({
    id: 'teardown-plugin',
    name: 'Teardown Plugin',
    version: '1.0.0',
    setup: () => {},
    teardown: () => {
      teardownOrder.push('plugin');
      throw new Error('plugin teardown failed');
    },
  });
  teardownApp.onHook('beforeStop', () => {
    teardownOrder.push('beforeStop');
    throw new Error('beforeStop failed');
  });
  teardownApp.onHook('afterStop', () => {
    teardownOrder.push('afterStop');
    throw new Error('afterStop failed');
  });
  teardownApp.registerResource({ id: 'teardown-resource', dispose: () => { teardownOrder.push('resource'); } });
  await teardownApp.start();
  await assert.rejects(
    () => teardownApp.stop(),
    (error: unknown) => error instanceof AggregateError && error.errors.length === 4
  );
  assert.deepEqual(teardownOrder, ['beforeStop', 'plugin', 'module', 'resource', 'afterStop']);
});

test('Pro Completeness v3: DI graph validation/dispose, topo plugins, provides enforcement, fail-closed auth & SQL adapter bridge', async () => {
  // 1. DI static validateGraph, tryResolve, and singleton dispose()
  const BaseTok = createToken<{ closeCount: number; dispose: () => void }>('BaseResource');
  const MissingTok = createToken<string>('UnregisteredService');
  const ApiTok = createToken<{ ok: boolean }>('ApiSvc');

  let disposedCount = 0;
  const di = createContainer()
    .register(BaseTok, () => ({
      closeCount: 1,
      dispose: () => {
        disposedCount += 1;
      },
    }))
    .register(ApiTok, (base) => ({ ok: Boolean(base) }), { dependencies: [BaseTok] });

  assert.equal(di.tryResolve(MissingTok), undefined);
  assert.equal(di.validateGraph().length, 2);
  assert.equal(di.resolve(ApiTok).ok, true);
  await di.dispose();
  assert.equal(disposedCount, 1);

  const brokenDi = createContainer().register(ApiTok, () => ({ ok: false }), {
    dependencies: [MissingTok],
  });
  assert.throws(() => brokenDi.validateGraph(), /unregistered service "UnregisteredService"/);

  // 2. Module provides[] enforcement & rollback + Topological Plugin Sorting + PLUGIN_CYCLE
  const PromisedTok = createToken<string>('PromisedService');
  const brokenModuleApp = createValdevraApp();
  brokenModuleApp.registerModule({
    id: 'broken-mod',
    version: '1.0.0',
    provides: [PromisedTok],
    onInit: () => {
      // Intentionally forgets to register PromisedTok
    },
  });
  await assert.rejects(() => brokenModuleApp.start(), (err) => err instanceof VwfLifecycleError && err.code === 'MISSING_PROVIDED_SERVICE');

  const pluginSeq: string[] = [];
  const topoApp = createValdevraApp();
  topoApp
    .registerPlugin({
      id: 'plugin-child',
      name: 'Child Plugin',
      version: '1.0.0',
      requires: ['plugin-parent'],
      setup: () => { pluginSeq.push('setup:child'); },
      teardown: () => { pluginSeq.push('stop:child'); },
    })
    .registerPlugin({
      id: 'plugin-parent',
      name: 'Parent Plugin',
      version: '1.0.0',
      setup: () => { pluginSeq.push('setup:parent'); },
      teardown: () => { pluginSeq.push('stop:parent'); },
    });
  await topoApp.start();
  await topoApp.stop();
  assert.deepEqual(pluginSeq, ['setup:parent', 'setup:child', 'stop:child', 'stop:parent']);

  const cyclicPluginApp = createValdevraApp();
  cyclicPluginApp
    .registerPlugin({ id: 'p1', name: 'P1', version: '1.0.0', requires: ['p2'], setup: () => {} })
    .registerPlugin({ id: 'p2', name: 'P2', version: '1.0.0', requires: ['p1'], setup: () => {} });
  await assert.rejects(() => cyclicPluginApp.start(), (err) => err instanceof VwfLifecycleError && err.code === 'PLUGIN_CYCLE');

  // 3. Fail-closed authRequired on both createFetchHandler & mountEndpoints + user forwarding
  const protectedEp = defineEndpoint({
    id: 'whoAmI',
    method: 'GET',
    path: '/api/me',
    summary: 'Protected identity route',
    authRequired: true,
    handler: ({ user }) => ({ user }),
  });

  const noAuthFetch = createFetchHandler({ endpoints: [protectedEp] });
  assert.equal((await noAuthFetch(new Request('https://edge.valdevra.dev/api/me'))).status, 401);

  const authedFetch = createFetchHandler({
    endpoints: [protectedEp],
    verifyAuth: (tok) => (tok === 'good-tok' ? { sub: 'u_99', role: 'admin' } : null),
  });
  const authedRes = await authedFetch(
    new Request('https://edge.valdevra.dev/api/me', {
      headers: { authorization: 'Bearer good-tok' },
    })
  );
  assert.equal(authedRes.status, 200);
  assert.deepEqual(await authedRes.json(), { user: { sub: 'u_99', role: 'admin' } });

  // mountEndpoints fail-closed check
  const mockRoutes = new Map<string, (req: any, res: any) => unknown>();
  mountEndpoints(
    {
      get: (p, h) => mockRoutes.set(`GET ${p}`, h),
      post: (p, h) => mockRoutes.set(`POST ${p}`, h),
      put: (p, h) => mockRoutes.set(`PUT ${p}`, h),
      patch: (p, h) => mockRoutes.set(`PATCH ${p}`, h),
      delete: (p, h) => mockRoutes.set(`DELETE ${p}`, h),
    },
    [protectedEp]
  );
  let capturedStatus = 0;
  await mockRoutes.get('GET /api/me')!(
    { headers: {}, query: {}, params: {} },
    {
      status(code: number) {
        capturedStatus = code;
        return this;
      },
      json() {},
    }
  );
  assert.equal(capturedStatus, 401);

  // 4. validateBody + validateQuery with Standard Schema v1 & configurable securityHeaders
  const stdInputSchema: StandardSchemaV1<unknown, { label: string }> = {
    '~standard': {
      version: 1,
      vendor: 'valibot-sim',
      validate: (input) => {
        const obj = input as { label?: unknown };
        if (typeof obj?.label === 'string' && obj.label.length >= 2) {
          return { value: { label: obj.label } };
        }
        return { issues: [{ path: ['label'], message: 'Too short' }] };
      },
    },
  };
  const pipe = createPipeline()
    .use(securityHeaders({ contentSecurityPolicy: "default-src 'self'", strictTransportSecurity: 'max-age=31536000' }))
    .use(validateQuery(v.object({ env: v.enum(['prod', 'staging']) })))
    .use(validateBody(stdInputSchema));
  const okBody = await pipe.handle(
    { method: 'POST', path: '/items', query: { env: 'prod' }, body: { label: 'pro' } },
    (ctx) => {
      ctx.res.body = {
        body: ctx.state.validatedBody,
        query: ctx.state.validatedQuery,
      };
    }
  );
  assert.equal(okBody.response.status, 200);
  assert.equal(okBody.response.headers['content-security-policy'], "default-src 'self'");
  assert.equal(okBody.response.headers['strict-transport-security'], 'max-age=31536000');
  assert.deepEqual(okBody.response.body, { body: { label: 'pro' }, query: { env: 'prod' } });
  const badQuery = await pipe.handle({ method: 'POST', path: '/items', query: { env: 'dev' }, body: { label: 'pro' } });
  assert.equal(badQuery.response.status, 400);
  const badBody = await pipe.handle({ method: 'POST', path: '/items', query: { env: 'prod' }, body: { label: 'x' } });
  assert.equal(badBody.response.status, 400);

  // 5. Repository + DatabaseDriverAdapter live SQL bridge
  const tbl = defineTable<{ id: string; slug: string }>({
    name: 'tenants',
    primaryKey: 'id',
    schema: v.object({ id: v.string().min(1), slug: v.string().min(2) }),
  });
  const sqlCalls: Array<{ sql: string; params: readonly unknown[] }> = [];
  const driver = adaptSqlPool(
    {
      query: async (sql, params = []) => {
        sqlCalls.push({ sql, params });
        return { rows: [{ id: 't_1', slug: 'acme' }], rowCount: 1 };
      },
    },
    'postgres'
  );
  const tenantRepo = createRepository(tbl, { dialect: 'postgres' });
  await tenantRepo.insertOn(driver, { id: 't_1', slug: 'acme' });
  const qRes = await tenantRepo.query().where({ slug: 'acme' }).executeOn(driver);
  assert.equal(qRes.rows[0]?.slug, 'acme');
  assert.equal(sqlCalls.length, 2);
  assert.ok(sqlCalls[0].sql.startsWith('INSERT INTO tenants'));
  assert.ok(sqlCalls[1].sql.startsWith('SELECT * FROM tenants WHERE slug = $1'));
});

test('Pro Completeness v4: Symbol DI cycle precision, Validator coerce/pick/omit, Edge 413/Error safety, Scopes & SQL CRUD compilers', async () => {
  const Tok1 = createToken<{ v: number }>('DuplicateName');
  const Tok2 = createToken<{ v: number }>('DuplicateName');
  let scopeDisposed = false;
  const ScopedRes = createToken<{ id: string }>('ScopedRes');
  const di = createContainer()
    .register(Tok1, () => ({ v: 1 }))
    .register(Tok2, (t: { v: number }) => ({ v: t.v + 1 }), { dependencies: [Tok1] })
    .register(ScopedRes, () => ({ id: 's1', dispose: () => { scopeDisposed = true; } }), { lifetime: 'scoped' });

  assert.equal(di.resolve(Tok2).v, 2);
  const scope = di.createScope();
  assert.equal(scope.resolve(ScopedRes).id, 's1');
  await scope.dispose();
  assert.equal(scopeDisposed, true);

  const CoercedQuery = v.object({
    page: v.coerce.number().int().min(1).default(1),
    verbose: v.coerce.boolean().default(false),
    from: v.date().optional(),
  });
  const pipe = createPipeline().use(validateQuery(CoercedQuery));
  const qRes = await pipe.handle(
    { method: 'GET', path: '/items?page=3&verbose=yes&from=2026-01-01T00:00:00Z' },
    (ctx) => { ctx.res.body = ctx.state.validatedQuery; }
  );
  assert.equal(qRes.response.status, 200);
  const parsedQ = qRes.response.body as { page: number; verbose: boolean; from: Date };
  assert.equal(parsedQ.page, 3);
  assert.equal(parsedQ.verbose, true);
  assert.equal(parsedQ.from instanceof Date, true);

  const upd = compileUpdateSql('tenants', { slug: 'next-acme' }, 'id', 't_1', 'postgres');
  assert.equal(upd.sql, 'UPDATE tenants SET slug = $1 WHERE id = $2');
  const del = compileDeleteSql('tenants', 'id', 't_1', 'sqlite');
  assert.equal(del.sql, 'DELETE FROM tenants WHERE id = ?');

  const jwt = createJwtManager({ secret: 'v4_secret', clockToleranceSec: 5 });
  const tok = await jwt.sign({ sub: 'u_v4', scopes: ['deploy:write'] });
  const scopedPipe = createPipeline()
    .use(authenticateJwtOrApiKey({ jwt }))
    .use(requireScopes(['deploy:write', 'billing:admin'], 'all'));
  const scopeDenied = await scopedPipe.handle({
    method: 'POST',
    path: '/deploy',
    headers: { authorization: `Bearer ${tok}` },
  });
  assert.equal(scopeDenied.response.status, 403);
});

test('Phase 35 End-to-End: defineTypedRoute, middleware, generateRouteManifest, createRouteRequestHandler & RemoteRouteClient', async () => {
  const workspaceRoute = defineTypedRoute({
    path: '/(console)/workspaces/:wsId',
    name: 'workspace-home',
    meta: { title: 'Workspace Home' },
    middleware: [
      async (ctx, next) => {
        ctx.locals.tenant = ctx.params.wsId;
        return next();
      },
    ],
    loader: ({ params, locals }) => ({
      wsId: params.wsId,
      tenant: locals?.tenant,
    }),
    action: async ({ params, payload }) => ({
      renamed: true,
      wsId: params.wsId,
      title: (payload as { title: string }).title,
    }),
    renderPage: ({ data }) => `<main><h1>${escapeHtml(String((data as { tenant: string }).tenant))}</h1></main>`,
  });

  const router = createRouter([workspaceRoute], { basePath: '/app' });
  const manifest = generateRouteManifest([workspaceRoute], { basePath: '/app' });
  assert.equal(manifest.routes[0]?.publicPath, '/app/workspaces/:wsId');
  assert.equal(manifest.routes[0]?.hasMiddleware, true);

  const routeFetch = createRouteRequestHandler(router);
  const http = createTestHttpClient(routeFetch, { baseUrl: 'https://app.valdevra.test' });
  const ssrRes = await http.get('/app/workspaces/acme');
  ssrRes.expectStatus(200);
  ssrRes.expectText(/<h1>acme<\/h1>/);

  const remote = createRemoteRouteClient({
    baseUrl: 'https://app.valdevra.test',
    basePath: '/app',
    fetch: (input, init) => routeFetch(new Request(input, init)),
  });
  const dataPayload = await remote.load<{ wsId: string; tenant: string }>('/workspaces/acme');
  assert.equal(dataPayload.data.tenant, 'acme');
  const actionRedir = await remote.submitAction<{ renamed: boolean; title: string }>(
    workspaceRoute.href({ wsId: 'acme' }),
    { title: 'Acme HQ' }
  );
  assert.equal(actionRedir.ok, true);
  assert.equal(actionRedir.data?.title, 'Acme HQ');
});

test('Phase 36 End-to-End: createValdevraApp scoped DI, SafeWire Data Loaders, Deferred NDJSON Streaming, CSRF Actions & TestHttpClient', async () => {
  const AuditStoreToken = createToken<{ entries: string[] }>('Phase36AuditStore');
  let scopedCleanupCount = 0;
  const app = createValdevraApp({ config: { appName: 'phase36-e2e' } });
  const sharedEntries: string[] = [];
  app.container.register(
    AuditStoreToken,
    () => ({
      entries: sharedEntries,
      dispose: () => {
        scopedCleanupCount += 1;
      },
    }),
    { lifetime: 'scoped' }
  );
  await app.start();

  const workspaceSummaryLoader = defineDataLoader<void, ReturnType<typeof deferData>>({
    id: 'workspace.summary',
    run: () =>
      deferData(
        { workspace: 'valdevra-cloud', bootedAt: new Date('2026-12-17T09:00:00.000Z') },
        {
          activity: Promise.resolve(['deploy#1', 'deploy#2']),
        }
      ),
  });

  const renameWorkspaceAction = defineAction<{ name: string }, { name: string; updatedAt: Date }>({
    id: 'workspace.rename',
    inputSchema: v.object({ name: v.string().trim().min(3) }),
    tags: ['workspace'],
    handler: (input, ctx) => {
      const store = ctx.container!.resolve(AuditStoreToken);
      store.entries.push(input.name);
      return { name: input.name, updatedAt: new Date('2026-12-17T09:05:00.000Z') };
    },
  });

  const csrf = createActionCsrfManager({ secret: 'e2e-action-secret' });
  const csrfToken = await csrf.issueToken('u_e2e');

  const actReg = createActionRegistry({
    actions: [renameWorkspaceAction],
    createScope: () => app.container.createScope(),
  });

  const actHandler = createActionHandler(actReg, { csrfManager: csrf, requireCsrf: true });
  const wireEchoLoader = defineDataLoader<void, { serverTime: Date }>({
    id: 'workspace.clock',
    run: () => ({ serverTime: new Date('2026-12-17T09:10:00.000Z') }),
  });
  const dataHandler = createDataLoaderHandler([workspaceSummaryLoader, wireEchoLoader]);

  const dataClient = createDataClient();
  const actionClient = createActionClient({
    csrfToken,
    dataClient,
    useWireProtocol: true,
    fetch: (u, i) => actHandler(new Request(u, i)),
  });

  const actionRes = await actionClient.call(renameWorkspaceAction, { name: 'Valdevra Enterprise' });
  assert.equal(actionRes.ok, true);
  assert.equal(actionRes.data?.name, 'Valdevra Enterprise');
  assert.equal(actionRes.data?.updatedAt instanceof Date, true);
  assert.deepEqual(sharedEntries, ['Valdevra Enterprise']);
  assert.equal(scopedCleanupCount, 1);

  const httpData = createTestHttpClient(dataHandler);
  const wireClockRes = await httpData.get('/_valdevra/data/workspace.clock', {
    headers: { accept: 'application/vnd.valdevra.wire+json' },
  });
  wireClockRes.expectStatus(200);
  const wireClockPayload = deserializeWireData<{ ok: boolean; data: { serverTime: Date } }>(
    await wireClockRes.text()
  );
  assert.equal(wireClockPayload.data.serverTime instanceof Date, true);

  const ndjsonRes = await httpData.get('/_valdevra/data/workspace.summary');
  ndjsonRes.expectStatus(200);
  const consumed = await consumeDeferredStream<
    { workspace: string; bootedAt: Date },
    { activity: string[] }
  >(ndjsonRes.raw);
  await consumed.done;
  assert.equal(consumed.critical.workspace, 'valdevra-cloud');
  assert.equal(consumed.critical.bootedAt instanceof Date, true);
  assert.deepEqual(consumed.slots.activity.get().data, ['deploy#1', 'deploy#2']);

  await app.stop();
});

test('Phase 41 End-to-End: Hardened securityHeaders middleware, hidePoweredBy, rateLimit 429 & 15/15 Universal Core Audit', async () => {
  const secPipe = createPipeline()
    .use(
      securityHeaders({
        contentSecurityPolicy: { directives: { scriptSrc: ["'self'"] }, nonce: 'vwf41' },
        strictTransportSecurity: { maxAgeSec: 31_536_000, includeSubDomains: true },
        crossOriginOpenerPolicy: 'same-origin',
        crossOriginResourcePolicy: 'same-origin',
        hidePoweredBy: true,
      })
    )
    .use(rateLimit({ windowMs: 10_000, max: 2, keyGenerator: (ctx) => ctx.req.ip ?? 'client-a' }));

  const r1 = await secPipe.handle({ method: 'GET', path: '/health', ip: '10.0.0.5' }, (ctx) => {
    ctx.res.body = { ok: true };
  });
  assert.equal(r1.response.status, 200);
  assert.equal(r1.response.headers['x-powered-by'], undefined);
  assert.equal(r1.response.headers['cross-origin-opener-policy'], 'same-origin');
  assert.equal(r1.response.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(r1.response.headers['strict-transport-security'], 'max-age=31536000; includeSubDomains');
  assert.ok(r1.response.headers['content-security-policy']?.includes("'nonce-vwf41'"));

  const r2 = await secPipe.handle({ method: 'GET', path: '/health', ip: '10.0.0.5' });
  assert.equal(r2.response.status, 200);

  const r3 = await secPipe.handle({ method: 'GET', path: '/health', ip: '10.0.0.5' });
  assert.equal(r3.response.status, 429);
  assert.ok(Number(r3.response.headers['retry-after']) >= 1);

  const audit = await runUniversalCoreAudit('node');
  assert.equal(audit.failed, 0);
  assert.equal(audit.passed, 15);
  assert.equal(audit.checks.length, 15);
  assert.equal(audit.checks.find((c) => c.id === 'security-tagcache-reactive')?.status, 'passed');
});

test('Phase 42 End-to-End: Signals Zero-Glitch DAG, EffectScope, createSelector, Benchmarks & 15/15 Core Audit', async () => {
  const base = signal(2);
  const doubled = writableComputed({
    get: () => base.get() * 2,
    set: (vNext) => base.set(vNext / 2),
  });
  const plusFive = computed(() => base.get() + 5);
  let diamondComputes = 0;
  const total = computed(() => {
    diamondComputes += 1;
    return doubled.get() + plusFive.get();
  });

  const storeMap = reactive(new Map<string, number>([['tab', 1]]));
  const isTab = createSelector(() => storeMap.get('tab') ?? 0);
  let tab1Runs = 0;
  let tab2Checks = 0;
  let tab2SelectedHits = 0;
  let tab3Checks = 0;
  let cleaned = false;

  const scope = effectScope();
  scope.run(() => {
    onScopeDispose(() => {
      cleaned = true;
    });
    effect(() => {
      void total.get();
    });
    effect(() => {
      if (isTab(1)) tab1Runs += 1;
    });
    effect(() => {
      tab2Checks += 1;
      if (isTab(2)) tab2SelectedHits += 1;
    });
    effect(() => {
      tab3Checks += 1;
      void isTab(3);
    });
  });

  doubled.set(12); // base=6, doubled=12, plusFive=11 -> total=23 with strictly 1 recompute (total runs=2)
  assert.equal(total.get(), 23);
  assert.equal(diamondComputes, 2);

  storeMap.set('tab', 2);
  assert.equal(tab1Runs, 1);
  assert.equal(tab2Checks, 2);
  assert.equal(tab2SelectedHits, 1);
  assert.equal(tab3Checks, 1); // O(1) selection: unselected key 3 was NEVER notified!
  scope.stop();
  assert.equal(cleaned, true);

  const benchSuite = await runValdevraBenchmarks();
  assert.ok(benchSuite.length >= 4);
  const sigBench = benchSuite.find((r) => r.id === 'signals-propagation');
  assert.ok(sigBench && sigBench.opsPerSec > 0);

  const audit = await runUniversalCoreAudit('node');
  assert.equal(audit.failed, 0);
  assert.equal(audit.passed, 15);
  assert.equal(audit.checks.find((c) => c.id === 'signals-dag')?.status, 'passed');
});

test('Phase 43 End-to-End: Child DI Tenant Isolation, Captive Guard, Signed Audit Chain, Rate-Limited Capabilities & 15/15 Core Audit', async () => {
  const TenantCfgToken = createToken<{ tenant: string }>('TenantCfg');
  const AsyncAdapterToken = createToken<{ connectedAt: string }>('AsyncAdapter');

  const app = createValdevraApp({
    config: { appName: 'phase43-e2e' },
    strictDi: true,
    healthCheckTimeoutMs: 50,
  });

  app.registerModule({
    id: 'tenant-core',
    version: '1.0.0',
    provides: [TenantCfgToken],
    onInit: (ctx) => {
      ctx.container
        .registerValue(TenantCfgToken, { tenant: 'default' }, { tags: ['tenant'] })
        .registerAsync(AsyncAdapterToken, async () => ({
          connectedAt: new Date().toISOString(),
        }));
    },
  });

  await app.start();
  const childA = app.container.createChildContainer().registerValue(TenantCfgToken, { tenant: 'acme' });
  const childB = app.container.createChildContainer().registerValue(TenantCfgToken, { tenant: 'northstar' });
  assert.equal(childA.resolve(TenantCfgToken).tenant, 'acme');
  assert.equal(childB.resolve(TenantCfgToken).tenant, 'northstar');
  assert.equal((await childA.resolveAsync(AsyncAdapterToken)).connectedAt.length > 0, true);
  await childA.dispose();
  await childB.dispose();

  const auditLog = createAuditLog({ maxEvents: 10, signingSecret: 'e2e-audit-secret' });
  const secrets = createSecretManager({
    providers: [createMemorySecretProvider({ API_TOKEN: 'tok_secret_e2e' })],
    auditLog,
  });
  await secrets.requireSecret('API_TOKEN', { actorId: 'system' });
  const scrubbed = secrets.redactObject({
    error: 'Failed auth tok_secret_e2e',
    password: 'hidden',
  });
  assert.equal(scrubbed.error, 'Failed auth [REDACTED]');
  assert.equal(scrubbed.password, '[REDACTED]');

  const caps = createCapabilityRegistry({ auditLog });
  caps.register(
    defineCapability({
      id: 'tenant:ping',
      rateLimit: { maxCalls: 1, windowMs: 10_000 },
      execute: () => ({ ok: true }),
    })
  );
  const okRes = await caps.invoke('tenant:ping', {}, { actorId: 't1' });
  assert.equal((okRes.output as { ok: boolean }).ok, true);
  await assert.rejects(
    () => caps.invoke('tenant:ping', {}, { actorId: 't1' }),
    (err: unknown) => err instanceof ValdevraCapabilityError && err.code === 'RATE_LIMIT_EXCEEDED'
  );
  await auditLog.recordAsync({ category: 'runtime', action: 'phase43:verify', outcome: 'allowed' });
  assert.equal((await auditLog.verifyCryptographicIntegrity({ requireSignatures: false })).valid, true);

  await app.stop();

  const coreAudit = await runUniversalCoreAudit('node');
  assert.equal(coreAudit.failed, 0);
  assert.equal(coreAudit.passed, 15);
  assert.equal(coreAudit.checks.find((c) => c.id === 'validator-di')?.status, 'passed');
});

test('mountEndpoints preserves ValdevraHttpError status codes and redacts unexposed 5xx errors', async () => {
  const routes = new Map<string, (req: any, res: any) => Promise<void> | unknown>();
  const mockApp = {
    get: (p: string, h: (req: any, res: any) => unknown) => routes.set(`GET ${p}`, h),
    post: (p: string, h: (req: any, res: any) => unknown) => routes.set(`POST ${p}`, h),
    put: (p: string, h: (req: any, res: any) => unknown) => routes.set(`PUT ${p}`, h),
    patch: (p: string, h: (req: any, res: any) => unknown) => routes.set(`PATCH ${p}`, h),
    delete: (p: string, h: (req: any, res: any) => unknown) => routes.set(`DELETE ${p}`, h),
  };

  const ep = defineEndpoint({
    id: 'errorModes',
    method: 'POST',
    path: '/api/error-modes/:kind',
    summary: 'Exercise HTTP error preservation and redaction',
    handler: ({ params }) => {
      if (params.kind === 'forbidden') {
        throw new ValdevraHttpError(403, 'Missing capability permission', {
          code: 'PERMISSION_DENIED',
          expose: true,
        });
      }
      if (params.kind === 'secret500') {
        throw new ValdevraHttpError(500, 'postgres://secret:pass@db/prod', {
          code: 'DB_DOWN',
          expose: false,
        });
      }
      throw new Error('Unhandled internal stack leak');
    },
  });

  mountEndpoints(mockApp, [ep], { exposeInternalErrors: false });
  const handler = routes.get('POST /api/error-modes/:kind')!;

  const invoke = async (kind: string) => {
    let statusCode = 200;
    let body: unknown = null;
    await handler(
      { params: { kind }, headers: {}, query: {} },
      {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          body = payload;
          return this;
        },
      }
    );
    return { statusCode, body: body as Record<string, unknown> };
  };

  const forbidden = await invoke('forbidden');
  assert.equal(forbidden.statusCode, 403);
  assert.equal(forbidden.body.error, 'Missing capability permission');
  assert.equal(forbidden.body.code, 'PERMISSION_DENIED');

  const secret500 = await invoke('secret500');
  assert.equal(secret500.statusCode, 500);
  assert.equal(secret500.body.error, 'Internal endpoint execution error');
  assert.equal(secret500.body.code, 'DB_DOWN');

  const generic500 = await invoke('boom');
  assert.equal(generic500.statusCode, 500);
  assert.equal(generic500.body.error, 'Internal endpoint execution error');
});

test('Edge HTTP OPTIONS preflight, malformed percent-URI guards, cookie sanitization, i18n currency validation & tenant capacity', async () => {
  // 1. createFetchHandler invokes CORS middleware on OPTIONS preflight
  const fetchHandler = createFetchHandler({
    middlewares: [cors({ origin: 'https://studio.valdevra.dev', methods: ['GET', 'POST'] })],
    endpoints: [
      defineEndpoint({
        id: 'ping',
        method: 'GET',
        path: '/api/ping',
        summary: 'Ping',
        handler: () => ({ ok: true }),
      }),
    ],
  });
  const preflight = await fetchHandler(
    new Request('http://localhost/api/ping', {
      method: 'OPTIONS',
      headers: { origin: 'https://studio.valdevra.dev' },
    })
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://studio.valdevra.dev');

  // 2. createActionHandler & createDataLoaderHandler return 400 cleanly on malformed percent encodings
  const actRegistry = createActionRegistry();
  const actHandler = createActionHandler(actRegistry, { requireCsrf: false });
  const badActionRes = await actHandler(
    new Request('http://localhost/_valdevra/actions/%ZZ', { method: 'POST' })
  );
  assert.equal(badActionRes.status, 400);

  const loaderHandler = createDataLoaderHandler([]);
  const badLoaderRes = await loaderHandler(
    new Request('http://localhost/_valdevra/data/%ZZ', { method: 'GET' })
  );
  assert.equal(badLoaderRes.status, 400);

  // 3. parseCookies handles malformed encoding safely and blocks prototype keys
  const parsedCookies = parseCookies('bad=%E0%A4%A; __proto__=polluted; session=ok');
  assert.equal(parsedCookies.bad, '%E0%A4%A');
  assert.equal(parsedCookies.session, 'ok');
  assert.equal(Object.prototype.hasOwnProperty.call(parsedCookies, '__proto__'), false);

  // 4. i18n formatCurrency rejects malformed/non-alpha currency codes explicitly
  const i18n = createI18n({ defaultLocale: 'en', messages: { en: { hello: 'Hello' } } });
  assert.equal(i18n.formatCurrency(12.5, 'usd').includes('12.50'), true);
  assert.throws(() => i18n.formatCurrency(10, 'US1'), RangeError);
  assert.throws(() => i18n.formatCurrency(10, 'INVALID'), RangeError);

  // 5. Tenant path decode guard + maxTenants capacity bound
  const registry = createTenantRegistry(
    [{ slug: 'alpha', name: 'Alpha' }, { slug: 'beta', name: 'Beta' }],
    { maxTenants: 2 }
  );
  assert.throws(
    () => registry.registerTenant({ slug: 'gamma', name: 'Gamma' }),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'TENANT_QUOTA_EXCEEDED' && err.statusCode === 429
  );
  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/t/%E0%A4%A/dashboard', headers: {}, query: {} },
        { registry, strategies: ['path'] }
      ),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT' && err.statusCode === 400
  );
});

test('Phase 44 End-to-End: Integrated expect().toBeAccessible() matchers, WCAG dialog/table diagnostics & drain-aware shutdown', async () => {
  const { expect, renderTestView } = await import('./testing.ts');
  const { defineComponent, h } = await import('./view.ts');
  const Panel = defineComponent((props: { heading: string }) =>
    h(
      'main',
      null,
      h('h1', null, props.heading),
      h(
        'table',
        { 'aria-label': 'Cluster status' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Node'))),
        h('tbody', null, h('tr', null, h('td', null, 'eu-west-2')))
      )
    )
  );
  const rv = renderTestView(Panel, { heading: 'Clusters' });
  expect(rv).toBeAccessible();
  await expect(Promise.resolve(rv.ssrHtml)).resolves.toBeAccessible();
  rv.unmount();

  const badDialog = '<main><h1>Confirm</h1><div role="dialog"><button type="button">Cancel</button></div></main>';
  expect(badDialog).not.toBeAccessible();

  const badFrame = '<main><h1>Preview</h1><iframe src="/preview"></iframe></main>';
  expect(badFrame).not.toBeAccessible();
  const goodFrame = '<main><h1>Preview</h1><iframe src="/preview" title="Live preview"></iframe></main>';
  expect(goodFrame).toBeAccessible();

  const metaRefresh = '<main><h1>Moved</h1><meta http-equiv="refresh" content="0;url=/new"></main>';
  expect(metaRefresh).not.toBeAccessible();

  expect('<main><nav><a href="/home">Home</a></nav><h1>Single Nav</h1></main>').toBeAccessible();
  const multiNavUnnamed = '<main><nav><a href="/a">A</a></nav><nav><a href="/b">B</a></nav></main>';
  expect(multiNavUnnamed).not.toBeAccessible();
  expect(multiNavUnnamed).toBeAccessible({ ignoreCodes: ['A11Y_NAV_LABEL'] });
  expect(
    '<main><nav aria-label="Primary"><a href="/a">A</a></nav><nav aria-label="Footer"><a href="/b">B</a></nav></main>'
  ).toBeAccessible();

  expect('<main><h1>First</h1></main><main><h2>Second</h2></main>').not.toBeAccessible();
  expect('<main><h1></h1></main>').not.toBeAccessible();
  expect('<main><h1 aria-label="Overview"></h1></main>').toBeAccessible();
  expect('<main><h1>Actions</h1><button type="button"><a href="/go">Nested</a></button></main>').not.toBeAccessible();
  expect('<main><h1>Actions</h1><button type="button" aria-label="Close"><svg aria-hidden="true"></svg></button></main>').toBeAccessible();
  expect('<main><h1>Status</h1><marquee>Notice</marquee></main>').not.toBeAccessible();
  expect('<main><h1>Status</h1><div role="img"></div></main>').not.toBeAccessible();
  expect('<main><h1>Status</h1><div role="img" aria-label="Latency chart"></div></main>').toBeAccessible();
  expect('<main><h1 id="t1">Tab</h1><div role="tabpanel">Body</div></main>').not.toBeAccessible();
  expect('<main><h1 id="t1">Tab</h1><div role="tabpanel" aria-labelledby="t1">Body</div></main>').toBeAccessible();

  let hookRan = false;
  const fakeHttpServer = {
    close: (cb?: () => void) => cb?.(),
    closeIdleConnections: () => {},
  };
  const shutdownHandle = attachGracefulShutdown(fakeHttpServer, {
    hooks: [
      () => {
        hookRan = true;
      },
    ],
    exitProcess: false,
  });
  assert.equal(shutdownHandle.isShuttingDown(), false);
  await shutdownHandle.shutdown('SIGTERM');
  assert.equal(shutdownHandle.isShuttingDown(), true);
  assert.equal(hookRan, true);
  shutdownHandle.detach();

  const { captureBenchmarkSnapshot } = await import('./benchmarks.ts');
  const snapshot = await captureBenchmarkSnapshot();
  assert.equal(snapshot.benchmarks.length, 12);
  assert.equal(Number.isNaN(Date.parse(snapshot.measuredAt)), false);
  for (const row of snapshot.benchmarks) {
    assert.equal(row.opsPerSec > 0, true);
    assert.equal(row.avgLatencyUs >= 0, true);
  }
});

test('Phase 45 End-to-End: Integrated expect().toHaveValidSeo() matchers & JSON-LD / OG image security diagnostics', async () => {
  const { expect, renderTestView } = await import('./testing.ts');
  const { buildJsonLdScript, auditSeoMetadata } = await import('./seoA11y.ts');
  const { defineComponent, h } = await import('./view.ts');

  const Page = defineComponent((props: { heading: string }) =>
    h('main', null, h('h1', null, props.heading), h('p', null, 'Full-stack SEO diagnostics'))
  );
  const rv = renderTestView(Page, { heading: 'Release Notes' });
  expect(rv).toHaveValidSeo({
    meta: {
      title: 'Valdevra.js Release Notes',
      description: 'Read verified framework changelogs, compatibility baselines, and migration notes.',
      canonical: 'https://valdevra.dev/releases',
      openGraph: { image: '/og/releases.png' },
    },
  });
  rv.unmount();

  const validDoc = `<!doctype html><html lang="en"><head><title>Valdevra.js Studio Overview</title><meta name="description" content="Explore modular signals, SSR, OpenAPI, and WebSockets in the interactive Studio." /><link rel="canonical" href="https://valdevra.dev/" /><meta property="og:image" content="/og/home.png" />${buildJsonLdScript({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Valdevra.js' })}</head><body><main><h1>Studio</h1></main></body></html>`;
  expect(validDoc).toHaveValidSeo();
  await expect(Promise.resolve(validDoc)).resolves.toHaveValidSeo();

  const badLd = validDoc.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    '<script type="application/ld+json">{ bad json }</script>'
  );
  assert.ok(auditSeoMetadata({}, badLd).issues.some((i) => i.code === 'SEO_INVALID_JSON_LD'));
  expect(badLd).not.toHaveValidSeo({ allowWarnings: true });

  const badOg = validDoc.replace('/og/home.png', 'data:text/html,<script>alert(1)</script>');
  expect(badOg).not.toHaveValidSeo({ allowWarnings: true });
});

test('Phase 46 End-to-End: SEO extraction fidelity (no title slice loss, array JSON-LD) & strict OG/Twitter checks', async () => {
  const { expect } = await import('./testing.ts');
  const { extractSeoMetadataFromHtml } = await import('./seoA11y.ts');

  const exactHtml = `<!doctype html><html lang="en"><head><title>Valdevra Studio</title><meta name="description" content="Zero-dependency full-stack TypeScript runtime with fine-grained signals and SSR." /><link rel="canonical" href="https://valdevra.dev/" /><meta property="og:image" content="/og.png" /><script type="application/ld+json">[{"@context":"https://schema.org","@type":"Organization","name":"Valdevra"}]</script></head><body><main><h1>Valdevra Studio</h1></main></body></html>`;
  const parsed = extractSeoMetadataFromHtml(exactHtml);
  assert.equal(parsed.title, 'Valdevra Studio');
  assert.equal(parsed.jsonLd?.length, 1);
  assert.equal(parsed.jsonLd?.[0]?.['@type'], 'Organization');
  expect(exactHtml).toHaveValidSeo();
  expect({
    html: '<main><h1>Check</h1></main>',
    meta: {
      title: 'Valdevra Security Guard',
      description: 'Validates that unsafe javascript: openGraph.url and twitter.image URLs are blocked.',
      canonical: 'https://valdevra.dev/guard',
      openGraph: { image: '/og.png', url: 'javascript:alert(1)' },
      twitter: { image: 'javascript:alert(2)' },
    },
  }).not.toHaveValidSeo({ allowWarnings: true });
});

test('Phase 47 End-to-End: Container deploy plans enforce .env* isolation, SIGTERM drain, and sanitized /readyz probe', async () => {
  const { createDeploymentPlan } = await import('./deployers.ts');
  const { defineConfig } = await import('./config.ts');

  const plan = createDeploymentPlan({
    platform: 'fly-io',
    config: defineConfig({ appName: 'edge-commerce', target: 'node', port: 3000 }),
    region: 'fra',
    healthPath: '/readyz',
  });
  assert.ok(plan.compatibilityChecks.some((c) => c.check === 'Container Secret & Layer Hygiene' && c.status === 'pass'));
  assert.ok(plan.compatibilityChecks.some((c) => c.detail.includes('/readyz')));
  const flyIgnore = plan.files.find((f) => f.path === '.dockerignore')?.content ?? '';
  const flyToml = plan.files.find((f) => f.path === 'fly.toml')?.content ?? '';
  assert.match(flyIgnore, /^\.env$/m);
  assert.match(flyIgnore, /^!\.env\.example$/m);
  assert.match(flyToml, /path = "\/readyz"/);
});

test('Phase 48 End-to-End: WCAG contrast audit, generic link/autofocus rules & filtered benchmark snapshots', async () => {
  const { auditAccessibilityHtml, computeContrastRatio } = await import('./seoA11y.ts');
  const { captureBenchmarkSnapshot } = await import('./benchmarks.ts');

  assert.equal(computeContrastRatio('#000000', '#ffffff'), 21);
  const a11y = auditAccessibilityHtml(
    '<html lang="en"><body><main><h1>Docs</h1><p style="color:#94a3b8;background:#ffffff">Muted</p><a href="/a">read more</a></main></body></html>'
  );
  assert.equal(a11y.passed, false);
  assert.ok(a11y.issues.some((i) => i.code === 'A11Y_LOW_CONTRAST'));
  assert.ok(a11y.issues.some((i) => i.code === 'A11Y_GENERIC_LINK_TEXT'));

  const snap = await captureBenchmarkSnapshot({ filter: 'router' });
  assert.equal(snap.filter, 'router');
  assert.equal(snap.benchmarks.length, 1);
  assert.equal(snap.benchmarks[0]?.id, 'router-match');
});

test('Audit Hardening Regression: GraphQL, RSC, Data, EdgeHTTP, SSR, Router, Storage & Auth security invariants', async () => {
  const { defineGraphqlSchema, executeGraphql, createGraphqlHandler } = await import('./graphql.ts');
  const { rscElement, renderRscFlightStream, createRscHandler } = await import('./rsc.ts');
  const { compileAppRoutes, definePage } = await import('./ssr.ts');
  const { parseSearchParams, flattenSearchParams } = await import('./router.ts');
  const { createMemoryStorageAdapter, createLocalStorageAdapter, createStorageDisk } = await import('./storage.ts');
  const { createOAuth2Client } = await import('./auth.ts');

  // 1. GraphQL prototype safety, body limit (413), and context redaction
  const gqlSchema = defineGraphqlSchema({
    query: {
      echo: {
        type: 'JSON',
        args: { input: { type: 'JSON' } },
        resolve: (_src, args) => args.input,
      },
      secretObj: {
        type: 'PlainObj',
        resolve: () => ({ ok: 'safe' }),
      },
    },
  });

  const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"ok":1}');
  const gqlExecRes = await executeGraphql({
    schema: gqlSchema,
    source: 'query($v: JSON) { __proto__: echo(input: { normal: 1 }) echo(input: $v) secretObj { ok constructor toString } }',
    variableValues: { v: protoPayload },
  });
  assert.equal(Object.prototype.hasOwnProperty.call(gqlExecRes.data ?? {}, '__proto__'), false);
  const echoObj = (gqlExecRes.data as Record<string, unknown>).echo as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(echoObj, '__proto__'), false);
  assert.equal(echoObj.ok, 1);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
  const projected = (gqlExecRes.data as Record<string, unknown>).secretObj as Record<string, unknown>;
  assert.equal(projected.ok, 'safe');
  assert.equal(Object.prototype.hasOwnProperty.call(projected, 'constructor'), false);
  assert.equal(projected.toString, null);

  const gqlSizeHandler = createGraphqlHandler({ schema: gqlSchema, maxBodyBytes: 1024 });
  const oversizedGqlRes = await gqlSizeHandler(
    new Request('https://app.test/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: `{ echo(input: "${'x'.repeat(2048)}") }` }),
    })
  );
  assert.equal(oversizedGqlRes.status, 413);

  const gqlCtxHandler = createGraphqlHandler({
    schema: gqlSchema,
    createContext: () => {
      throw new Error('sensitive db password leak');
    },
  });
  const redactedGqlCtxRes = await gqlCtxHandler(
    new Request('https://app.test/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ echo }' }),
    })
  );
  assert.equal(redactedGqlCtxRes.status, 500);
  const redactedGqlJson = (await redactedGqlCtxRes.json()) as { errors: Array<{ message: string }> };
  assert.equal(redactedGqlJson.errors[0].message, 'GraphQL context initialization failed');

  // 2. RSC cancellation safety & context error redaction
  let resolveDelayed!: (val: string) => void;
  const delayedPromise = new Promise<string>((resolve) => {
    resolveDelayed = resolve;
  });
  const flight = renderRscFlightStream({
    root: rscElement('div', protoPayload, delayedPromise),
  });
  await flight.stream.cancel('client aborted');
  resolveDelayed('late resolution after cancel');
  await new Promise((r) => setTimeout(r, 15));

  const rscErrHandler = createRscHandler({
    resolveRoot: () => rscElement('div', null, 'ok'),
    createContext: () => {
      throw new Error('internal rsc secret');
    },
  });
  const rscCtxRes = await rscErrHandler(new Request('https://app.test/rsc'));
  assert.equal(rscCtxRes.status, 500);
  const rscCtxBody = (await rscCtxRes.json()) as { error: string };
  assert.equal(rscCtxBody.error, 'RSC context initialization failed');

  // 3. Data wire decode validation + prototype-safe action/loader handlers
  assert.throws(
    () => deserializeWireData({ $vwf: 1, pool: [['$BigInt', 'not-a-bigint']] }),
    (err: unknown) => (err as { code?: string; status?: number }).code === 'WIRE_DECODE_ERROR'
  );
  assert.throws(
    () => deserializeWireData({ $vwf: 1, pool: [['$URL', ':::bad-url']] }),
    (err: unknown) => (err as { code?: string; status?: number }).code === 'WIRE_DECODE_ERROR'
  );
  assert.throws(
    () => deserializeWireData({ $vwf: 1, pool: [['$RegExp', '[unclosed', '']] }),
    (err: unknown) => (err as { code?: string; status?: number }).code === 'WIRE_DECODE_ERROR'
  );

  let receivedActionInput: Record<string, unknown> | undefined;
  const actRegistry = createActionRegistry({
    allowedRedirectOrigins: ['https://trusted.example.test'],
  });
  actRegistry.register(
    defineAction({
      id: 'saveItem',
      handler: async (input, ctx) => {
        receivedActionInput = input as Record<string, unknown>;
        return ctx.redirect('https://trusted.example.test/done');
      },
    })
  );
  const actHandler = createActionHandler(actRegistry, {
    allowedOrigins: ['https://trusted.example.test'],
  });
  const actFormRes = await actHandler(
    new Request('https://app.test/_valdevra/actions/saveItem', {
      method: 'POST',
      headers: {
        origin: 'https://app.test',
        'content-type': 'application/json',
      },
      body: '{"__proto__":{"polluted":true},"title":"clean"}',
    })
  );
  assert.equal(actFormRes.status, 303);
  assert.equal(actFormRes.headers.get('location'), 'https://trusted.example.test/done');
  assert.equal(Object.prototype.hasOwnProperty.call(receivedActionInput ?? {}, '__proto__'), false);
  assert.equal(receivedActionInput?.title, 'clean');

  // 4. SSR, EdgeHTTP & Router query/body prototype isolation
  const ssrRouter = compileAppRoutes(
    [
      definePage({
        path: '/users/:id',
        title: 'User',
        loader: async ({ params, query }) => ({ params, query }),
        renderBody: (d) => `<p>${d.params.id}</p>`,
      }),
    ],
    []
  );
  const ssrOut = await ssrRouter.renderPage('/users/u1?__proto__=bad&constructor=bad&tab=info');
  const ssrData = ssrOut.initialData as { params: Record<string, string>; query: Record<string, string> };
  assert.equal(ssrData.params.id, 'u1');
  assert.equal(Object.prototype.hasOwnProperty.call(ssrData.query, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ssrData.query, 'constructor'), false);
  assert.equal(ssrData.query.tab, 'info');

  const parsedQ = parseSearchParams('__proto__=evil&prototype=evil&ok=yes');
  assert.equal(Object.prototype.hasOwnProperty.call(parsedQ, '__proto__'), false);
  assert.equal(flattenSearchParams(parsedQ).ok, 'yes');

  const edgeHandler = createFetchHandler({
    endpoints: [
      defineEndpoint({
        id: 'echoEndpoint',
        summary: 'Echo body and query for security regression check',
        method: 'POST',
        path: '/api/echo',
        handler: ({ body, query }) => ({ body, query }),
      }),
    ],
  });
  const edgeRes = await edgeHandler(
    new Request('https://app.test/api/echo?__proto__=1&ok=2', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"__proto__":{"evil":1},"name":"safe"}',
    })
  );
  assert.equal(edgeRes.status, 201);
  const edgeBody = (await edgeRes.json()) as { body: Record<string, unknown>; query: Record<string, unknown> };
  assert.equal(Object.prototype.hasOwnProperty.call(edgeBody.body, '__proto__'), false);
  assert.equal(edgeBody.body.name, 'safe');
  assert.equal(Object.prototype.hasOwnProperty.call(edgeBody.query, '__proto__'), false);
  assert.equal(edgeBody.query.ok, '2');

  // 5. Storage custom metaDirName block & HTTP upload Content-Length pre-check
  const localAdapter = createLocalStorageAdapter({
    rootDir: '/virtual-root',
    metaDirName: '.custom-meta',
    fs: {
      mkdir: async () => undefined,
      writeFile: async () => undefined,
      readFile: async () => new Uint8Array(),
      stat: async () => ({ size: 0, mtimeMs: 0, isFile: () => false, isDirectory: () => false }),
      unlink: async () => undefined,
      readdir: async () => [],
      rename: async () => undefined,
    },
  });
  await assert.rejects(
    () =>
      localAdapter.put({
        key: '.custom-meta/secret.json',
        data: new Uint8Array([1, 2, 3]),
        contentType: 'application/json',
        etag: 'e1',
        sha256: 'h1',
        acl: 'private',
      }),
    /Reserved metadata path segment/
  );

  const memStorage = createStorageDisk({
    adapter: createMemoryStorageAdapter(),
    validation: { maxFileSizeBytes: 128 },
    signingSecret: 'storage-test-secret-32-chars-minimum',
  });
  const storageHttp = memStorage.createHttpHandler();
  const signedPut = await memStorage.createSignedUrl({
    key: 'docs/small.txt',
    action: 'write',
    maxBytes: 128,
  });
  const oversizedUploadRes = await storageHttp(
    new Request(`https://app.test${signedPut.url}`, {
      method: 'PUT',
      headers: { 'content-length': '999999', 'content-type': 'text/plain' },
      body: 'hi',
    })
  );
  assert.equal(oversizedUploadRes.status, 413);
  await memStorage.close();

  // 6. OAuth2 redirectUri safety
  const oauthClient = createOAuth2Client({
    provider: 'custom',
    clientId: 'cid',
    authorizationEndpoint: 'https://auth.example.test/authorize',
    tokenEndpoint: 'https://auth.example.test/token',
    redirectUri: 'https://app.test/callback',
  });
  await assert.rejects(
    () => oauthClient.createAuthorizationUrl({ redirectUri: 'javascript:alert(1)' }),
    /Disallowed OAuth redirectUri/
  );
  await assert.rejects(
    () => oauthClient.createAuthorizationUrl({ redirectUri: 'https://app.test/cb\r\nX-Injected: 1' }),
    /control characters/
  );
});

test('Audit Round 2 Regression: Streaming cancel/CRLF, View stream abort, Form draft & Store prototype isolation', async () => {
  const { h, Suspense, renderViewToStream, mountView } = await import('./view.ts');
  const { createForm, createMemoryFormDraftStorage } = await import('./form.ts');
  const { createScopedStateManager } = await import('./store.ts');

  // 1. Preload Link header CRLF/delimiter rejection
  const preload = buildPreloadLinks([
    { href: '/assets/app.js', as: 'script' },
    { href: '/assets/bad.js\r\nX-Injected: 1', as: 'script' },
    { href: 'https://cdn.example.test/font.woff2><script>', as: 'font' },
    { href: '//evil.example.test/leak.js', as: 'script' },
  ]);
  assert.equal(preload.linkHeader.includes('\r'), false);
  assert.equal(preload.linkHeader.includes('\n'), false);
  assert.equal(preload.linkHeader.includes('evil.example.test'), false);
  assert.equal(preload.linkHeader.includes('/assets/app.js'), true);

  // 2. renderStreamingSsr early cancel does not throw when island resolves later
  let resolveIsland!: (v: { html: string }) => void;
  const pendingIsland = new Promise<{ html: string }>((r) => {
    resolveIsland = r;
  });
  const streamed = renderStreamingSsr({
    title: 'Cancel Test',
    shellHtml: '<!--island:late-->',
    islands: [
      {
        id: 'late',
        fallbackHtml: 'loading',
        resolve: () => pendingIsland,
      },
    ],
  });
  const reader = streamed.stream.getReader();
  const firstRead = await reader.read();
  assert.equal(firstRead.done, false);
  await reader.cancel('consumer disconnected');
  resolveIsland({ html: '<p>too late</p>' });
  await new Promise((r) => setTimeout(r, 15));

  // 3. renderViewToStream early cancel & AbortController cleanup
  let resolveSuspense!: () => void;
  const suspPromise = new Promise<void>((r) => {
    resolveSuspense = r;
  });
  const ac = new AbortController();
  const SuspendedChild = () => {
    throw suspPromise;
  };
  const viewStream = renderViewToStream(
    h(Suspense, { fallback: h('span', null, 'loading'), children: h(SuspendedChild, null) }),
    { signal: ac.signal }
  );
  const vReader = viewStream.getReader();
  const vFirst = await vReader.read();
  assert.equal(vFirst.done, false);
  await vReader.cancel('client aborted view stream');
  resolveSuspense();
  await new Promise((r) => setTimeout(r, 15));

  // Dom tag sanitization skips empty invalid tags safely
  const createdTags: string[] = [];
  const fakeDoc = {
    createElement(tag: string) {
      createdTags.push(tag);
      return {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        textContent: '',
        childNodes: [],
        setAttribute() {},
        removeAttribute() {},
        appendChild<T>(n: T): T {
          return n;
        },
        removeChild() {},
        addEventListener() {},
        removeEventListener() {},
      };
    },
    createTextNode(text: string) {
      return { nodeType: 3, data: text, parentNode: null };
    },
  };
  const mounted = mountView(fakeDoc.createElement('div'), h('div<evil>', null, h('   ', null, 'skip')), {
    document: fakeDoc,
  });
  assert.ok(createdTags.includes('divevil'));
  assert.equal(createdTags.includes('   '), false);
  mounted.unmount();

  // 4. Form draft restoration strips unsafe keys inside nested arrays & rejects array roots
  const draftStorage = createMemoryFormDraftStorage();
  draftStorage.setItem(
    'draft_unsafe',
    JSON.stringify({
      version: 1,
      values: {
        name: 'Alice',
        items: [JSON.parse('{"__proto__":{"polluted":true},"label":"ok"}')],
      },
    })
  );
  const form = createForm({
    initialValues: { name: '', items: [] as Array<Record<string, unknown>> },
    persistDraft: { key: 'draft_unsafe', storage: draftStorage },
  });
  const vals = form.values.peek();
  assert.equal(vals.name, 'Alice');
  assert.equal(Object.prototype.hasOwnProperty.call(vals.items[0] ?? {}, '__proto__'), false);
  assert.equal((vals.items[0] as Record<string, unknown>).label, 'ok');
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
  draftStorage.setItem('draft_array_bad', JSON.stringify({ version: 1, values: [1, 2, 3] }));
  const badDraftForm = createForm({
    initialValues: { name: 'safe' },
    persistDraft: { key: 'draft_array_bad', storage: draftStorage },
  });
  assert.equal(badDraftForm.values.peek().name, 'safe');
  form.destroy();
  badDraftForm.destroy();

  // 5. Store hydration & scoped state snapshot strip unsafe prototype keys
  const memMap = new Map<string, string>();
  memMap.set('store_k', '{"__proto__":{"polluted":true},"constructor":"bad","count":7}');
  const memStorage = {
    getItem: (k: string) => memMap.get(k) ?? null,
    setItem: (k: string, val: string) => void memMap.set(k, val),
    removeItem: (k: string) => void memMap.delete(k),
  };
  const store = createStore({
    initialState: { count: 0 },
    persistKey: 'store_k',
    storage: memStorage,
    actions: {
      inc: (s) => ({ count: s.count + 1 }),
    },
  });
  const st = store.peek();
  assert.equal(st.count, 7);
  assert.equal(Object.prototype.hasOwnProperty.call(st, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(st, 'constructor'), false);
  store.setState(JSON.parse('{"__proto__":{"x":1},"count":9}') as Partial<{ count: number }>);
  assert.equal(store.peek().count, 9);
  assert.equal(Object.prototype.hasOwnProperty.call(store.peek(), '__proto__'), false);

  const scoped = createScopedStateManager();
  scoped.set('request', 'r1', '__proto__', { bad: true });
  scoped.set('request', 'r1', 'safeKey', 'ok');
  const snap = scoped.snapshotScope('request', 'r1');
  assert.equal(Object.prototype.hasOwnProperty.call(snap, '__proto__'), false);
  assert.equal(snap.safeKey, 'ok');
});

test('Audit Round 3 Regression: Validator record guard, Storage streaming/CSP/basePath, Tenancy, Artifacts, Workflow, Jobs & Realtime', async () => {
  const { createStorageDisk, createMemoryStorageAdapter } = await import('./storage.ts');
  const { createTenantRegistry, resolveTenantFromRequest, scopeArtifactKeyForTenant, scopeWhereByTenant } =
    await import('./tenancy.ts');
  const { createArtifactStore } = await import('./artifacts.ts');
  const { createS3ArtifactBackend } = await import('./cloudArtifacts.ts');
  const { runLoop, runSequential } = await import('./workflow.ts');
  const { createRealtimeHub } = await import('./realtime.ts');

  // 1. v.record() blocks __proto__ / constructor / prototype pollution (sync & async)
  const recSchema = v.record(v.number().min(1));
  const pollutedJson = JSON.parse('{"__proto__":{"polluted":true},"constructor":99,"ok":5}') as unknown;
  const parsedRec = recSchema.safeParse(pollutedJson);
  assert.equal(parsedRec.success, true);
  if (parsedRec.success) {
    assert.equal(parsedRec.data.ok, 5);
    assert.equal(Object.prototype.hasOwnProperty.call(parsedRec.data, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(parsedRec.data, 'constructor'), false);
  }
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
  const asyncRecSchema = v.record(v.number().refineAsync(async (n) => n > 0, 'positive'));
  const parsedAsyncRec = await asyncRecSchema.safeParseAsync(
    JSON.parse('{"__proto__":1,"prototype":2,"valid":10}')
  );
  assert.equal(parsedAsyncRec.success, true);
  if (parsedAsyncRec.success) {
    assert.equal(parsedAsyncRec.data.valid, 10);
    assert.equal(Object.prototype.hasOwnProperty.call(parsedAsyncRec.data, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(parsedAsyncRec.data, 'prototype'), false);
  }

  // 2. Storage streaming size limit (chunked without content-length), basePath boundary, inline active-content CSP, finite TTL
  const storage = createStorageDisk({
    adapter: createMemoryStorageAdapter(),
    validation: { maxFileSizeBytes: 32, allowedMimeTypes: ['text/html', 'text/plain'] },
    signingSecret: 'round3-storage-secret-32-chars-ok',
  });
  const handler = storage.createHttpHandler({
    basePath: '/storage',
    resolveActor: () => ({ actorId: 'u_r3', tenantId: 't_r3' }),
  });
  const chunkedOversize = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode('12345678901234567890'));
      ctrl.enqueue(new TextEncoder().encode('abcdefghijklmnopqrst'));
      ctrl.close();
    },
  });
  const stream413 = await handler(
    new Request('https://app.test/storage/big.txt', {
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      body: chunkedOversize,
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })
  );
  assert.equal(stream413.status, 413);

  const outsideBaseRes = await handler(new Request('https://app.test/storage-evil/secret.txt', { method: 'GET' }));
  assert.equal(outsideBaseRes.status, 404);

  await storage.put({
    key: 'pages/xss.html',
    data: '<script>alert(1)</script>',
    contentType: 'text/html',
    ownerId: 'u_r3',
    tenantId: 't_r3',
    actorId: 'u_r3',
  });
  const signedHtml = await storage.createSignedUrl({
    key: 'pages/xss.html',
    action: 'read',
    actorId: 'u_r3',
    tenantId: 't_r3',
    contentDisposition: 'inline',
  });
  const htmlRes = await handler(new Request(`https://app.test${signedHtml.url}`, { method: 'GET' }));
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.headers.get('content-security-policy') ?? '', /sandbox/);
  await assert.rejects(
    () => storage.createSignedUrl({ key: 'pages/xss.html', ttlSeconds: Number.NaN }),
    /finite/i
  );
  await storage.close();

  // 3. Tenancy traversal rejection, comma-separated proxy host, slug cleanup, prototype-safe where
  const registry = createTenantRegistry([{ id: 'tnt_alpha', slug: 'alpha', name: 'Alpha' }]);
  assert.throws(() => scopeArtifactKeyForTenant('tnt_alpha', '../tnt_beta/secret.json'), /Unsafe artifact key/);
  assert.throws(() => scopeArtifactKeyForTenant('../bad', 'file.json'), /Invalid tenant/);
  assert.throws(() => scopeWhereByTenant('tnt_alpha', {}, '__proto__' as unknown as string), /Unsafe tenant field/);
  const proxyResolved = resolveTenantFromRequest(
    {
      path: '/orders',
      headers: { 'x-forwarded-host': 'alpha.app.valdevra.dev:8443, edge.internal' },
      query: {},
    },
    { registry, strategies: ['subdomain'], baseDomain: 'app.valdevra.dev', trustProxy: true }
  );
  assert.equal(proxyResolved?.tenant.id, 'tnt_alpha');
  registry.registerTenant({ id: 'tnt_alpha', slug: 'alpha-new', name: 'Alpha New' });
  assert.equal(registry.getTenant('alpha'), null);
  assert.equal(registry.getTenant('alpha-new')?.id, 'tnt_alpha');

  // 4. Artifacts key validation & finite TTL + CloudArtifacts listVersions traversal check
  const artifacts = createArtifactStore({ signingSecret: 'artifact-round3-secret-key' });
  await assert.rejects(
    () => artifacts.save({ key: 'a/../b.txt', ownerId: 'u1', data: 'bad' }),
    /unsafe path segments/i
  );
  await assert.rejects(
    () => artifacts.save({ key: 'ok.txt', ownerId: 'u1', data: 'ok', ttlSeconds: Number.POSITIVE_INFINITY }),
    /finite/i
  );
  const s3Backend = createS3ArtifactBackend({
    bucket: 'bucket-r3',
    region: 'us-east-1',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
    fetch: async () => new Response('<ListBucketResult></ListBucketResult>', { status: 200 }),
  });
  await assert.rejects(async () => await s3Backend.listVersions('../escape.txt'), /unsafe/i);

  // 5. Workflow runLoop cancellation status + AbortSignal backoff cleanup
  const loopController = new AbortController();
  const loopResult = await runLoop(
    {
      name: 'cancel-loop',
      step: {
        id: 'retry-step',
        retries: 3,
        retryDelayMs: 5000,
        run: async () => {
          setTimeout(() => loopController.abort(), 15);
          throw new Error('transient');
        },
      },
      until: () => false,
      signal: loopController.signal,
    },
    { count: 0 }
  );
  assert.equal(loopResult.status, 'cancelled');
  const seqRes = await runSequential(
    [
      {
        id: 'patch',
        run: () => JSON.parse('{"__proto__":{"pollutedWf":true},"ok":true}') as Record<string, unknown>,
      },
    ],
    {} as Record<string, unknown>
  );
  assert.equal(seqRes.status, 'completed');
  assert.equal(({} as { pollutedWf?: boolean }).pollutedWf, undefined);

  // 6. Jobs retryDeadLetter restores retention-evicted failed job + timeout rejection is caught cleanly
  const queue = createJobQueue({ maxRetainedJobs: 2, defaultMaxRetries: 0 });
  queue.register('flaky', () => {
    throw new Error('boom');
  });
  queue.register('ok', () => 'done');
  queue.register('slow-reject', async () => {
    await new Promise((r) => setTimeout(r, 25));
    throw new Error('late rejection');
  });
  const failedJob = queue.enqueue('flaky', { id: 1 });
  await queue.processReady();
  assert.equal(queue.getJob(failedJob.id)?.status, 'failed');
  // Enqueue and process 3 jobs to evict failedJob from retained jobs map
  queue.enqueue('ok', { n: 1 });
  queue.enqueue('ok', { n: 2 });
  queue.enqueue('ok', { n: 3 });
  await queue.processReady();
  assert.equal(queue.getJob(failedJob.id), undefined);
  assert.equal(queue.retryDeadLetter(failedJob.id), true);
  assert.equal(queue.getJob(failedJob.id)?.status, 'queued');
  const timedJob = queue.enqueue('slow-reject', {}, { timeoutMs: 5 });
  await queue.processReady();
  assert.equal(queue.getJob(timedJob.id)?.status, 'failed');
  await new Promise((r) => setTimeout(r, 40));

  // 7. Realtime async scalingAdapter unsubscribe on immediate close & pre-aborted SSE cleanup
  let unsubscribed = false;
  const hub = createRealtimeHub({
    scalingAdapter: {
      publish: () => {},
      subscribe: async () => () => {
        unsubscribed = true;
      },
    },
  });
  await hub.close();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(unsubscribed, true);

  const hub2 = createRealtimeHub();
  const preAborted = new AbortController();
  preAborted.abort();
  const sseSub = await hub2.createSseSubscription('room-1', { signal: preAborted.signal });
  assert.equal(sseSub.ok, true);
  assert.equal(hub2.getRoomSnapshot('room-1')?.sseSubscribers ?? 0, 0);
  await hub2.close();
});

test('Audit Round 4 Regression: ToolExecutor, HITL bounds, Repository safety, Middleware hardening & Sandbox safe logging', async () => {
  const { createApprovalManager } = await import('./ai/hitl.ts');
  const { createAgentTool, createToolExecutor } = await import('./ai/toolExecutor.ts');
  const { defineTool } = await import('./ai/tools.ts');
  const { createInvocationContext } = await import('./ai/context.ts');
  const { defineTable, createRepository, compileSqlQuery } = await import('./repository.ts');
  const { timeout } = await import('./middleware.ts');
  const { executeValdevraSnippet } = await import('./sandbox.ts');

  // 1. HITL finite TTL rejection & maxTickets pruning
  assert.throws(
    () => createApprovalManager({ defaultTtlMs: Number.POSITIVE_INFINITY }),
    /finite/i
  );
  const hitl = createApprovalManager({ maxTickets: 2 });
  assert.throws(
    () =>
      hitl.request({
        toolName: 't1',
        callId: 'c1',
        invocationId: 'inv1',
        args: {},
        ttlMs: Number.NaN,
      }),
    /finite/i
  );
  const tA = hitl.request({ toolName: 't', callId: 'cA', invocationId: 'i1', args: {} });
  hitl.approve(tA.ticketId, 'admin');
  hitl.consumeApproved(tA.ticketId, 't');
  const tB = hitl.request({ toolName: 't', callId: 'cB', invocationId: 'i1', args: {} });
  const tC = hitl.request({ toolName: 't', callId: 'cC', invocationId: 'i1', args: {} });
  assert.equal(hitl.get(tA.ticketId), null); // consumed ticket pruned first
  assert.ok(hitl.get(tB.ticketId));
  assert.ok(hitl.get(tC.ticketId));

  // 2. toolExecutor pre-abort check before tool.run + createAgentTool prototype-safe stateDelta
  let toolInvoked = false;
  const sideEffectTool = defineTool({
    name: 'side_effect',
    description: 'Should not start if aborted',
    execute: () => {
      toolInvoked = true;
      return { ok: true };
    },
  });
  const executor = createToolExecutor({ tools: [sideEffectTool] });
  const abortCtrl = new AbortController();
  abortCtrl.abort();
  const invAborted = createInvocationContext({
    appName: 'r4-app',
    agentName: 'r4-agent',
    signal: abortCtrl.signal,
  });
  await assert.rejects(
    () => executor.execute({ name: 'side_effect', args: {}, invocation: invAborted }),
    /cancelled/i
  );
  assert.equal(toolInvoked, false);

  const subTool = createAgentTool({
    agent: {
      name: 'sub_proto',
      description: 'Emits prototype key in stateDelta',
      subAgents: [],
      plugins: [],
      guardrails: [],
      findAgent: () => undefined,
      async *runAsync() {
        yield {
          id: 'ev_1',
          invocationId: 'inv_sub',
          sessionId: 's1',
          timestamp: new Date().toISOString(),
          author: 'sub_proto',
          kind: 'model_response' as const,
          partial: false,
          turnComplete: true,
          content: { role: 'assistant' as const, parts: [{ type: 'text' as const, text: 'done' }] },
          actions: {
            stateDelta: JSON.parse('{"__proto__":{"pollutedDelta":true},"safe":"yes"}') as Record<
              string,
              unknown
            >,
          },
        };
      },
    },
  });
  const invParent = createInvocationContext({ appName: 'p', agentName: 'parent' });
  const parentExec = createToolExecutor({ tools: [subTool] });
  const agentToolOut = await parentExec.execute({
    name: 'sub_proto',
    args: { request: 'hi' },
    invocation: invParent,
  });
  const outObj = agentToolOut.output as { stateDelta: Record<string, unknown> };
  assert.equal(outObj.stateDelta.safe, 'yes');
  assert.equal(Object.prototype.hasOwnProperty.call(outObj.stateDelta, '__proto__'), false);
  assert.equal(({} as { pollutedDelta?: boolean }).pollutedDelta, undefined);

  // 3. Repository finite bounds, aggregate identifier guard & patch prototype safety
  assert.throws(() => compileSqlQuery({ table: 'users', limit: Number.NaN }), /finite/i);
  assert.throws(() => compileSqlQuery({ table: 'users', offset: Number.POSITIVE_INFINITY }), /finite/i);
  const tbl = defineTable({
    name: 'r4_items',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), qty: v.number() }),
  });
  const repo = createRepository(tbl);
  repo.insert({ id: 'i1', qty: 10 });
  assert.throws(() => repo.query().limit(Number.NaN), /finite/i);
  assert.throws(() => repo.query().offset(Number.POSITIVE_INFINITY), /finite/i);
  assert.throws(() => repo.query().paginate({ limit: Number.NaN }), /finite/i);
  assert.throws(
    () => repo.query().aggregate({ fn: 'count', alias: '__proto__' }),
    /unsafe|invalid/i
  );
  repo.update('i1', JSON.parse('{"__proto__":{"pollutedRepo":true},"qty":20}') as { qty: number });
  assert.equal(repo.findById('i1')?.qty, 20);
  assert.equal(({} as { pollutedRepo?: boolean }).pollutedRepo, undefined);

  // 4. Middleware hardening: timeout finiteness, validateQuery __proto__ guard, requestId sanitization
  assert.throws(() => timeout(Number.NaN), /finite/i);
  const pipe = createPipeline()
    .use(requestId())
    .use(validateQuery(v.object({ q: v.string() })));
  const mwRes = await pipe.handle(
    {
      method: 'GET',
      path: '/search?__proto__=evil&q=ok',
      headers: { 'x-request-id': 'bad\r\nInjected: yes' },
    },
    (ctx) => {
      ctx.res.body = {
        rid: ctx.state.requestId,
        q: ctx.state.validatedQuery,
      };
    }
  );
  assert.equal(mwRes.response.status, 200);
  assert.equal(/[\r\n]/.test(mwRes.response.headers['x-request-id'] ?? ''), false);
  assert.equal(mwRes.response.headers['x-request-id']?.startsWith('req_'), true);

  // 5. Sandbox circular & BigInt safe console logging + AI package import stripping
  const sbRes = await executeValdevraSnippet(`
    import { createMcpServer } from '@valdevra/ai-protocols';
    const obj = { n: 7n };
    obj.self = obj;
    console.log(obj);
    return typeof createMcpServer === 'undefined';
  `);
  assert.equal(sbRes.ok, true);
  assert.match(sbRes.logs[0] ?? '', /\[Circular\]/);
});

test('Phase 49 end-to-end: starter drain-aware readiness, Dockerfile pruning, WCAG checks & audit suite matchers', async () => {
  const { createDeploymentPlan } = await import('./deployers.ts');
  const { auditAccessibilityHtml } = await import('./seoA11y.ts');

  const cfg = defineConfig({
    appName: 'p49-svc',
    target: 'node',
    port: 4410,
    plugins: { realtime: false },
  });
  const files = generateProjectFiles(cfg);
  const serverFile = files.find((f) => f.path === 'server.ts');
  const coreBundle = files.find((f) => f.path === 'src/lib/valdevra-core.ts');
  assert.ok(serverFile?.content.includes("'/livez'"));
  assert.ok(serverFile?.content.includes("'/readyz'"));
  assert.ok(serverFile?.content.includes('isShuttingDown()'));
  assert.ok(coreBundle?.content.includes('isShuttingDown: () => closing'));

  const plan = createDeploymentPlan({
    platform: 'docker-node',
    config: cfg,
    healthPath: '/readyz',
  });
  const dockerfile = plan.files.find((f) => f.path === 'Dockerfile');
  assert.ok(dockerfile?.content.includes('npm run build && npm prune --omit=dev'));
  assert.ok(
    plan.compatibilityChecks.some(
      (c) => c.check === 'Container Secret & Layer Hygiene' && c.detail.includes('npm prune --omit=dev')
    )
  );

  const a11yReport = auditAccessibilityHtml(
    '<html lang="en"><body><a href="#missing">Skip</a><main><div role="tab"></div><input type="image" src="/x.png"></main></body></html>'
  );
  assert.equal(a11yReport.passed, false);
  assert.ok(a11yReport.issues.some((i) => i.code === 'A11Y_BROKEN_SKIP_LINK'));
  assert.ok(a11yReport.issues.some((i) => i.code === 'A11Y_MISSING_H1'));
  assert.ok(a11yReport.issues.some((i) => i.code === 'A11Y_ROLE_INTERACTIVE_NAME'));
  assert.ok(a11yReport.issues.some((i) => i.code === 'A11Y_IMG_MISSING_ALT' && i.tag === 'input'));

  const audit = await runUniversalCoreAudit('node');
  const seoA11yCheck = audit.checks.find((c) => c.id === 'styles-i18n-seo-a11y');
  assert.equal(seoA11yCheck?.status, 'passed');
});

test('Phase 50 end-to-end: lexical scanner helpers preserve line offsets across URLs, division, block comments & templates', async () => {
  const { scanLexicalMask, stripCommentsLexical } = await import('./compiler.ts');
  const sample = [
    'const url = "https://example.com/a"; const bad = eval(x);',
    'const ratio = a / b; eval(y); const z = c / d;',
    '/* line 1',
    '   line 2 */ const after = eval(z);',
    'const tpl = `prefix ${eval(w)} suffix`; // comment eval(ignored)',
  ].join('\n');

  const { masked, spans } = scanLexicalMask(sample);
  const maskedLines = masked.split('\n');
  assert.equal(maskedLines.length, 5);
  assert.match(maskedLines[0], /\beval\(x\)/);
  assert.match(maskedLines[1], /\beval\(y\)/);
  assert.match(maskedLines[3], /\beval\(z\)/);
  assert.match(maskedLines[4], /\beval\(w\)/);
  assert.doesNotMatch(maskedLines[4], /ignored/);
  assert.ok(spans.some((s) => s.kind === 'block-comment'));
  assert.ok(spans.some((s) => s.kind === 'line-comment'));

  const stripped = stripCommentsLexical(sample);
  const strippedLines = stripped.split('\n');
  assert.equal(strippedLines.length, 5);
  assert.ok(strippedLines[0].includes('https://example.com/a'));
  assert.doesNotMatch(strippedLines[2], /line 1/);
  assert.match(strippedLines[3], /const after = eval\(z\)/);
  assert.doesNotMatch(strippedLines[4], /ignored/);
});

test('Phase 54 end-to-end: tenancy trustProxy & quota bounds, workflow stop/concurrency, lexical analyzer & RSC cycle guards', async () => {
  const {
    createTenantRegistry,
    resolveTenantFromRequest,
    scopeArtifactKeyForTenant,
    scopeCacheKeyForTenant,
    ValdevraTenantError,
  } = await import('./tenancy.ts');
  const { createWorkflowEngine, runParallel, runLoop, runBranch } = await import('./workflow.ts');
  const { analyzeBundle } = await import('./analyzer.ts');
  const { rscElement, renderRscFlightStream } = await import('./rsc.ts');

  const reg = createTenantRegistry([
    { id: 'tnt_acme', slug: 'acme', name: 'Acme', quotas: { maxStorageBytes: 50, maxRequestsPerMinute: 2 } },
    { id: 'tnt_beta', slug: 'beta', name: 'Beta' },
  ]);

  // Default trustProxy=false ignores spoofed X-Forwarded-Host header
  const spoofAttempt = resolveTenantFromRequest(
    {
      path: '/',
      headers: {
        host: 'beta.app.valdevra.dev',
        'x-forwarded-host': 'acme.app.valdevra.dev',
      },
    },
    { registry: reg, strategies: ['subdomain'], baseDomain: 'app.valdevra.dev' }
  );
  assert.equal(spoofAttempt?.tenant.id, 'tnt_beta');

  // Opt-in trustProxy=true honors verified reverse proxy header
  const trustedProxy = resolveTenantFromRequest(
    {
      path: '/',
      headers: {
        host: 'internal.local',
        'x-forwarded-host': 'acme.app.valdevra.dev, proxy1',
      },
    },
    { registry: reg, strategies: ['subdomain'], baseDomain: 'app.valdevra.dev', trustProxy: true }
  );
  assert.equal(trustedProxy?.tenant.id, 'tnt_acme');

  // Reject NaN storage delta, encoded traversal, and cache-key namespace delimiter
  assert.throws(
    () => reg.recordStorageDelta('tnt_acme', Number.NaN),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  assert.throws(() => scopeArtifactKeyForTenant('tnt_acme', 'dir/%2e%2e/tnt_beta/secret.json'), /INVALID_TENANT|valid/i);
  assert.throws(() => scopeCacheKeyForTenant('tnt_acme:evil', 'session'), /valid/i);

  // Workflow DAG honors ctx.stop(), NaN concurrency/iterations normalize safely, runBranch returns failed status on throw
  const dag = createWorkflowEngine<{ steps: string[] }>({
    name: 'p54-stop',
    concurrency: Number.NaN,
    steps: [
      {
        id: 'first',
        run: (ctx) => {
          ctx.stop('short-circuit');
          return { steps: [...ctx.state.steps, 'first'] };
        },
      },
      {
        id: 'second',
        dependsOn: ['first'],
        run: (ctx) => ({ steps: [...ctx.state.steps, 'second'] }),
      },
    ],
  });
  const stoppedRun = await dag.run({ steps: [] });
  assert.equal(stoppedRun.status, 'completed');
  assert.deepEqual(stoppedRun.state.steps, ['first']);

  const parRes = await runParallel(
    [{ id: 'p1', run: () => ({ ok: true }) }],
    { ok: false },
    { concurrency: Number.NaN }
  );
  assert.equal(parRes.status, 'completed');
  assert.equal(parRes.state.ok, true);

  const loopRes = await runLoop(
    {
      name: 'p54-loop',
      maxIterations: Number.NaN,
      step: { id: 'tick', run: (ctx) => ({ count: ctx.state.count + 1 }) },
      until: (s) => s.count >= 2,
    },
    { count: 0 }
  );
  assert.equal(loopRes.status, 'completed');
  assert.equal(loopRes.state.count, 2);

  const branchErr = await runBranch(
    [
      {
        when: async () => {
          throw new Error('predicate boom');
        },
        step: { id: 'unreachable', run: () => undefined },
      },
    ],
    { ok: true }
  );
  assert.equal(branchErr.status, 'failed');
  assert.match(branchErr.error ?? '', /predicate boom/);

  // Bundle analyzer preserves string URLs with '//' while stripping real JS comments
  const bundleReport = analyzeBundle('entry.ts', [
    {
      name: 'entry.ts',
      imports: [],
      code: '/* block comment */ export const endpoint = "https://api.valdevra.dev/v1"; // trailing comment',
    },
  ]);
  assert.ok(bundleReport.totalMinifiedBytes > 'export const endpoint = "https://api.valdevra.dev/v1";'.length - 4);

  // RSC Flight stream rejects cyclic objects with clean E-frame instead of stack overflow
  const cyclic: Record<string, unknown> = { label: 'node' };
  cyclic.self = cyclic;
  const cyclicFlight = renderRscFlightStream({
    root: rscElement('div', { data: cyclic }),
    exposeErrors: true,
  });
  const text = await cyclicFlight.collectText();
  assert.match(text, /^0:E\{"message":"Cyclic object reference detected/m);
});

test('Phase 55 end-to-end: GraphQL DataLoader/parser/introspection/handler hardening, OpenAPI TS client sanitization & concurrency bounds', async () => {
  const { createDataLoader, defineGraphqlSchema, executeGraphql, createGraphqlHandler } = await import('./graphql.ts');

  // 1. DataLoader normalizes NaN / non-positive maxBatchSize instead of hanging
  const batches: string[][] = [];
  const loader = createDataLoader<string, string>(
    async (keys) => {
      batches.push([...keys]);
      return keys.map((k) => `v:${k}`);
    },
    { maxBatchSize: Number.NaN }
  );
  const loaded = await Promise.all([loader.load('a'), loader.load('b')]);
  assert.deepEqual(loaded, ['v:a', 'v:b']);
  assert.equal(batches.length, 1);

  // 2. Parser rejects excessive nesting cleanly with GraphqlSyntaxError
  const deepSelection = '{ '.repeat(70) + 'status' + ' }'.repeat(70);
  const syntaxSchema = defineGraphqlSchema({
    enums: {
      Status: { name: 'Status', values: ['OK', 'WARN'] },
    },
    query: {
      status: { type: 'Status!', resolve: () => 'OK' },
      rawCyclicJson: {
        type: 'JSON',
        resolve: () => {
          const j: Record<string, unknown> = { ok: true };
          j.self = j;
          return j;
        },
      },
      node: { type: 'PlainObj', resolve: () => {
        const loop: Record<string, unknown> = { label: 'root' };
        loop.self = loop;
        return { loop };
      } },
    },
  });
  const deepParseRes = await executeGraphql({ schema: syntaxSchema, source: deepSelection });
  assert.equal(deepParseRes.errors?.[0]?.extensions?.code, 'GRAPHQL_SYNTAX_ERROR');

  // 3. NaN maxDepth still enforces default max depth (8) & __schema includes enums
  const tenLevels = '{ a { b { c { d { e { f { g { h { i { j } } } } } } } } } }';
  const depthRes = await executeGraphql({ schema: syntaxSchema, source: tenLevels, maxDepth: Number.NaN });
  assert.equal(depthRes.errors?.[0]?.extensions?.code, 'MAX_DEPTH_EXCEEDED');

  const introRes = await executeGraphql({
    schema: syntaxSchema,
    source: '{ __schema { types { name kind } } }',
  });
  const schemaTypes = ((introRes.data as Record<string, any>).__schema.types ?? []) as Array<{ name: string; kind: string }>;
  assert.ok(schemaTypes.some((t) => t.name === 'Status' && t.kind === 'ENUM'));

  // 4. Cyclic plain object projection & cyclic JSON scalar emit structured errors instead of crashing
  const cyclicRes = await executeGraphql({
    schema: syntaxSchema,
    source: '{ node { loop { label self { label } } } rawCyclicJson }',
  });
  assert.equal(cyclicRes.errors?.[0]?.extensions?.code, 'CIRCULAR_REFERENCE');
  assert.equal(cyclicRes.errors?.[1]?.extensions?.code, 'CIRCULAR_REFERENCE');

  // 5. GraphQL HTTP handler rejects array/primitive variables with 400 and allows variables: null
  const handler = createGraphqlHandler({ schema: syntaxSchema });
  const getBadVars = await handler(
    new Request('https://valdevra.test/graphql?query={status}&variables=[1,2]')
  );
  assert.equal(getBadVars.status, 400);

  const postBadVars = await handler(
    new Request('https://valdevra.test/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ status }', variables: 'not-an-object' }),
    })
  );
  assert.equal(postBadVars.status, 400);

  const postNullVars = await handler(
    new Request('https://valdevra.test/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ status }', variables: null }),
    })
  );
  assert.equal(postNullVars.status, 200);

  // 6. OpenAPI TS client sanitizes hyphenated/reserved IDs, repeated path params, and template syntax
  const edgeEp = defineEndpoint({
    id: 'get-item',
    method: 'GET',
    path: '/api/`raw`/${unsafe}/:orgId/mirrors/:orgId',
    summary: 'Fetch item',
    handler: () => ({ ok: true }),
  });
  const ctorEp = defineEndpoint({
    id: 'constructor',
    method: 'GET',
    path: '/api/meta',
    summary: 'Metadata',
    handler: () => ({ ok: true }),
  });
  const spec = generateOpenApiSpec({ title: 'Safe\nAPI', version: '1.0\n.0', endpoints: [edgeEp, ctorEp] });
  const sdk = generateTypeScriptClient(spec, [edgeEp, ctorEp]);
  assert.ok(sdk.includes('async getItem(params: { orgId: string }'));
  assert.ok(sdk.includes('async constructorOp('));
  assert.ok(sdk.includes('\\`raw\\`'));
  assert.ok(sdk.includes('\\${unsafe}'));
  assert.ok(sdk.includes('// Auto-generated typed client for Safe API (1.0 .0)'));
});

test('Phase 56: Artifacts, Cloud SigV4, JobQueue/Scheduler & Realtime boundary hardening', async () => {
  const { createArtifactStore, ValdevraArtifactError } = await import('./artifacts.ts');
  const {
    createAwsV4PresignedUrl,
    createGcsArtifactBackend,
    createS3ArtifactBackend,
    signAwsV4Request,
  } = await import('./cloudArtifacts.ts');
  const { createRealtimeHub } = await import('./realtime.ts');

  // 1. Artifacts: non-finite quota normalization, NaN chunkSize streaming, encoded traversal, metadata proto & actorId/version checks
  const artifacts = createArtifactStore({
    maxBytesPerArtifact: Number.NaN,
    maxTotalBytes: Number.NaN,
    signingSecret: 'phase56-artifact-secret',
  });
  const saved = await artifacts.save({
    key: 'bundles/phase56.txt',
    ownerId: 'owner_56',
    data: 'hello artifact stream',
    metadata: JSON.parse('{"__proto__":{"pollutedArt":true},"tag":"safe"}') as Record<string, string>,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(saved.metadata, '__proto__'), false);
  assert.equal(saved.metadata.tag, 'safe');

  const stream = await artifacts.openReadStream('bundles/phase56.txt', { chunkSize: Number.NaN });
  assert.ok(stream);
  assert.equal(await new Response(stream).text(), 'hello artifact stream');

  await assert.rejects(
    () => artifacts.save({ key: 'a/%2e%2e/secret.txt', ownerId: 'owner_56', data: 'bad' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );
  await assert.rejects(
    () => artifacts.save({ key: 'neg-ttl.txt', ownerId: 'owner_56', data: 'bad', ttlSeconds: -5 }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_TTL'
  );
  await assert.rejects(
    () => artifacts.load('bundles/phase56.txt', { version: 0 }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_VERSION'
  );
  await assert.rejects(
    () => artifacts.createSignedAccessToken({ key: 'bundles/phase56.txt', actorId: '   ' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_ACTOR'
  );

  // 2. CloudArtifacts: NaN presigned expiry fallback, SigV4 CRLF guard, encoded key & version checks
  const presigned = await createAwsV4PresignedUrl({
    url: 'https://bucket.s3.us-east-1.amazonaws.com/file.txt',
    region: 'us-east-1',
    credentials: { accessKeyId: 'AKIA56', secretAccessKey: 'SECRET56' },
    expiresSeconds: Number.NaN,
    now: new Date('2026-07-01T00:00:00Z'),
  });
  assert.ok(presigned.includes('X-Amz-Expires=900'));

  await assert.rejects(
    () =>
      signAwsV4Request({
        method: 'GET',
        url: 'https://bucket.s3.us-east-1.amazonaws.com/file.txt',
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIA56', secretAccessKey: 'SECRET56' },
        headers: { 'x-test': 'ok\r\nx-injected: evil' },
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_HEADER'
  );

  const s3 = createS3ArtifactBackend({
    bucket: 'b56',
    region: 'us-east-1',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
    fetch: async () => new Response('', { status: 404 }),
  });
  const gcs = createGcsArtifactBackend({
    bucket: 'g56',
    accessToken: 'tok',
    fetch: async () => new Response('{}', { status: 404 }),
  });
  await assert.rejects(
    async () => await s3.get('safe/%2e%2e/key.txt'),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );
  await assert.rejects(
    async () => await gcs.get('ok.txt', Number.NaN),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_VERSION'
  );

  // 3. Jobs & Scheduler: NaN concurrency no longer hangs; purge & scheduler reject non-finite inputs cleanly
  const queue = createJobQueue({ concurrency: Number.NaN, defaultMaxRetries: Number.NaN, maxRetainedJobs: Number.NaN });
  queue.register('work', async (n: number) => n + 1);
  const job = queue.enqueue('work', 41);
  const drained = await queue.drain();
  assert.equal(drained, 1);
  assert.equal(queue.getJob(job.id)?.result, 42);
  assert.throws(() => queue.purge({ maxAgeMs: Number.NaN }), /finite number/i);

  const scheduler = createScheduler();
  assert.throws(() => scheduler.schedule('   ', 100, () => {}), /non-empty/);
  assert.throws(() => scheduler.schedule('bad-interval', Number.NaN, () => {}), /Invalid scheduler intervalMs/);
  await assert.rejects(() => scheduler.tick(new Date('invalid-date')), /invalid Date/i);

  // 4. RealtimeHub: NaN maxPayloadBytes & NaN rate limits cannot bypass protections; NaN heartbeat sweep is safe
  const hub = createRealtimeHub({
    maxPayloadBytes: Number.NaN,
    maxRooms: Number.NaN,
    publishRateLimit: { windowMs: 1000, maxMessages: Number.NaN },
  });
  const sentFrames: Array<{ type: string; code?: string }> = [];
  const fakeSocket = {
    readyState: 1,
    send(payload: string) {
      sentFrames.push(JSON.parse(payload) as { type: string; code?: string });
    },
  };
  const conn = hub.attachConnection(fakeSocket);
  await conn.handleMessage(JSON.stringify(['array-frame']));
  assert.equal(sentFrames.some((f) => f.code === 'INVALID_PAYLOAD'), true);

  await conn.handleMessage(
    JSON.stringify({
      type: 'channel:publish',
      id: 'm1',
      room: 'room-56',
      event: 'msg',
      clientId: 'c1',
      displayName: 'User 1',
    })
  );
  await conn.handleMessage(
    JSON.stringify({
      type: 'channel:publish',
      id: 'm2',
      room: 'room-56',
      event: 'msg',
      clientId: 'c1',
      displayName: 'User 1',
    })
  );
  assert.equal(sentFrames.some((f) => f.code === 'RATE_LIMITED'), true);
  hub.startHeartbeatMonitor(Number.NaN);
  hub.stopHeartbeatMonitor();
  await hub.close();
});

test('Phase 57: Edge HTTP, Cookie/CSRF/CORS, Static/ISR & Storage bounds hardening', async () => {
  const {
    parseRequestBody,
    resolveStaticAssetCachePolicy,
    createStaticAssetResponse,
    compressWebResponse,
  } = await import('./edgeHttp.ts');
  const { createIsrEngine, defineStaticRoute } = await import('./staticRender.ts');
  const { compress } = await import('./middleware.ts');
  const { createMemoryStorageAdapter, createStorageDisk } = await import('./storage.ts');

  // 1. Cookie CRLF/semicolon/NaN guards & Session NaN ttlSec
  assert.throws(() => serializeCookie('sid', 'abc', { path: '/\r\nSet-Cookie: evil=1' }), /control characters/i);
  assert.throws(() => serializeCookie('sid', 'abc', { domain: 'a.com; Secure' }), /control characters/i);
  assert.throws(() => serializeCookie('sid', 'abc', { maxAge: Number.NaN }), /finite number/i);
  assert.throws(() => serializeCookie('sid', 'abc', { expires: new Date('invalid-date') }), /Invalid cookie Expires/i);

  const sessions = createSessionManager<{ sub: string }>({ ttlSec: Number.NaN });
  assert.equal(sessions.ttlSec, 3600);
  const tok = await sessions.issueToken({ sub: 'u_57' }, Number.NaN);
  const verified = await sessions.verifyToken(tok);
  assert.equal(verified?.claims.sub, 'u_57');

  // 2. cookieCsrfGuard fail-closed x-forwarded-host by default, allowed with trustProxy: true
  const strictCsrfPipe = createPipeline().use(cookieCsrfGuard());
  const spoofedCsrf = await strictCsrfPipe.handle({
    method: 'POST',
    path: '/mutate',
    headers: {
      origin: 'https://evil.example',
      host: 'app.valdevra.dev',
      'x-forwarded-host': 'evil.example',
    },
  });
  assert.equal(spoofedCsrf.response.status, 403);

  const trustedProxyPipe = createPipeline().use(cookieCsrfGuard({ trustProxy: true }));
  const trustedProxyOk = await trustedProxyPipe.handle(
    {
      method: 'POST',
      path: '/mutate',
      headers: {
        origin: 'https://edge.valdevra.dev',
        host: 'internal-origin:3000',
        'x-forwarded-host': 'edge.valdevra.dev, proxy.internal',
      },
    },
    (ctx) => {
      ctx.res.body = { ok: true };
    }
  );
  assert.equal(trustedProxyOk.response.status, 200);

  // 3. responseCache NaN/Infinity normalization, __proto__ query safety, inspect(NaN), comma If-None-Match 304 & 204 header strip
  const httpCache = responseCache({
    ttlMs: Number.NaN,
    maxEntries: Number.NaN,
    maxMemoryBytes: Number.POSITIVE_INFINITY,
  });
  const cachePipe = createPipeline().use(httpCache);
  const firstRes = await cachePipe.handle(
    { method: 'GET', path: '/items?__proto__=polluted&tag=a' },
    (ctx) => {
      ctx.res.body = { ok: true };
    }
  );
  assert.equal(firstRes.response.headers['x-valdevra-cache'], 'MISS');
  assert.equal(({} as { polluted?: unknown }).polluted, undefined);
  const multiEtag304 = await cachePipe.handle({
    method: 'GET',
    path: '/items?tag=a',
    headers: { 'if-none-match': `"other", ${firstRes.response.headers['etag']}` },
  });
  assert.equal(multiEtag304.response.status, 304);
  const inspected = httpCache.inspect(Number.NaN);
  assert.equal(inspected.entries.length, 1);
  assert.ok(
    inspected.entries[0].expiresAt !== null &&
      Number.isFinite(Date.parse(inspected.entries[0].expiresAt))
  );

  // 4. Streamed parseRequestBody enforces maxBodyBytes even on chunked streams & NaN limits
  const hugeChunks = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('abcdefghij'));
      controller.enqueue(new TextEncoder().encode('klmnopqrst'));
      controller.close();
    },
  });
  await assert.rejects(
    () =>
      parseRequestBody(
        new Request('https://edge.valdevra.dev/upload', {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: hugeChunks,
          duplex: 'half',
        } as RequestInit),
        { maxBodyBytes: 12 }
      ),
    (err: unknown) => err instanceof ValdevraHttpError && err.code === 'PAYLOAD_TOO_LARGE'
  );

  const nanLimitParsed = await parseRequestBody(
    new Request('https://edge.valdevra.dev/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hello: 'world' }),
    }),
    { maxBodyBytes: Number.NaN, maxFields: Number.NaN }
  );
  assert.deepEqual(nanLimitParsed.body, { hello: 'world' });

  // 5. Static asset cache policy & compressed response NaN threshold normalization
  const policy = resolveStaticAssetCachePolicy('/index.html', '<h1>VWF</h1>', {
    mutableMaxAgeSec: Number.NaN,
    sMaxAgeSec: Number.NaN,
    lastModified: new Date('invalid-date'),
  });
  assert.equal(policy.cacheControl, 'public, max-age=0, must-revalidate');
  assert.equal(policy.lastModified, undefined);
  const asset304 = createStaticAssetResponse(
    new Request('https://cdn.valdevra.dev/index.html', {
      headers: { 'if-none-match': `"stale", ${policy.etag}` },
    }),
    '/index.html',
    '<h1>VWF</h1>'
  );
  assert.equal(asset304.status, 304);

  const webComp = await compressWebResponse(
    new Request('https://cdn.valdevra.dev/small.txt', { headers: { 'accept-encoding': 'gzip' } }),
    new Response('tiny', { headers: { 'content-type': 'text/plain' } }),
    { thresholdBytes: Number.NaN }
  );
  assert.equal(webComp.headers.get('content-encoding'), null);

  // 6. CORS CRLF/control-char guards & compress NaN threshold
  assert.throws(() => cors({ origin: 'https://ok.dev\r\nX-Evil: 1' }), /control characters/i);
  const compPipe = createPipeline().use(compress({ thresholdBytes: Number.NaN }));
  const smallComp = await compPipe.handle(
    { method: 'GET', path: '/small', headers: { 'accept-encoding': 'gzip' } },
    (ctx) => {
      ctx.res.body = { ok: true };
    }
  );
  assert.equal(smallComp.response.headers['content-encoding'], undefined);

  // 7. ISR engine NaN bounds, prototype query guard, comma If-None-Match 304 & safe clock
  const isr = createIsrEngine({
    maxCachedPages: Number.POSITIVE_INFINITY,
    maxMemoryBytes: Number.NaN,
    now: () => Number.NaN,
    routes: [
      defineStaticRoute({
        path: '/articles/:slug',
        mode: 'isr',
        revalidateSeconds: Number.NaN,
        title: (d) => `Article ${d.slug}`,
        loader: ({ params, query }) => ({ slug: params.slug, q: query.filter ?? '' }),
        render: (d) => `<main><h1>${d.slug}</h1><p>${d.q}</p></main>`,
      }),
    ],
  });
  const isrFirst = await isr.resolve('/articles/hello?__proto__=bad&filter=top');
  assert.equal(({} as { polluted?: unknown }).polluted, undefined);
  assert.equal(isr.getCachedSnapshot()[0]?.revalidateSeconds, null);
  const isrNotMod = await isr.resolve('/articles/hello', {
    headers: { 'if-none-match': `W/"0-0", ${isrFirst.etag}` },
  });
  assert.equal(isrNotMod.status, 304);
  const isrWeb304 = isr.toFetchResponse(isrNotMod);
  assert.equal(isrWeb304.status, 304);

  // 8. Storage streaming NaN chunkSizeBytes (no infinite loop), NaN list limit, prototype metadata & multi-ETag 304
  const memAdapter = createMemoryStorageAdapter({ chunkSizeBytes: Number.NaN });
  const disk = createStorageDisk({
    adapter: memAdapter,
    validation: { maxFileSizeBytes: Number.NaN, requireMagicByteMatch: false },
  });
  const stored = await disk.put({
    key: 'files/hello.txt',
    data: 'storage-payload-57',
    contentType: 'text/plain',
    acl: 'public-read',
    metadata: JSON.parse('{"safe":"ok","__proto__":{"polluted":true}}') as Record<string, string>,
  });
  assert.equal(({} as { polluted?: unknown }).polluted, undefined);
  assert.equal(stored.customMetadata.safe, 'ok');
  const streamed = await disk.getStream('files/hello.txt');
  assert.ok(streamed);
  assert.equal(await new Response(streamed.stream).text(), 'storage-payload-57');
  const listed = await disk.list({ limit: Number.NaN });
  assert.equal(listed.objects.length, 1);
  const dl304 = await disk.serveDownloadResponse(
    new Request('https://storage.local/files/hello.txt', {
      headers: { 'if-none-match': `"other", ${stored.etag}` },
    }),
    'files/hello.txt'
  );
  assert.equal(dl304.status, 304);
  await assert.rejects(
    () =>
      disk.put({
        key: 'files/bad-ttl.txt',
        data: 'bad',
        ttlSeconds: Number.NaN,
      }),
    /finite/i
  );
  await disk.close();
});

test('Phase 58: Streaming SSR, SSE framing, RenderCache RFC, mountEndpoints & CacheAdapter bounds', async () => {
  // 1. Streaming SSR: literal `$&`/`$1` replacement safety, unmatched </template> breakout guard, timeout & trace cap
  const circularProps: Record<string, unknown> = {};
  circularProps.self = circularProps;
  assert.throws(() => defineIsland('BadIsland', circularProps), /serialize/i);

  const slowAbort = new AbortController();
  const ssrStream = renderStreamingSsr({
    title: 'Phase 58 Stream',
    shellHtml: '<div><!--island:fast--><!--island:slow--></div>',
    timeoutMs: 25,
    maxChunkTraces: 2,
    islands: [
      {
        id: 'fast',
        fallbackHtml: 'Price $& $1 $\' pending',
        resolve: async () => ({ html: '<span>ok</span></template><script>evil()</script>' }),
      },
      {
        id: 'slow',
        fallbackHtml: 'Loading...',
        resolve: () => new Promise((resolve) => setTimeout(() => resolve({ html: '<p>late</p>' }), 150)),
      },
    ],
  });
  const streamedHtml = await ssrStream.collectText();
  assert.equal(streamedHtml.includes("Price $& $1 $' pending"), true);
  assert.equal(streamedHtml.includes('&lt;/template><script>evil()</script>'), true);
  assert.equal(streamedHtml.includes('data-island-timeout="true"'), true);
  assert.equal(ssrStream.getChunkTraces().length <= 2, true);
  slowAbort.abort();

  // 2. SSE framing + createSseStream queue cap, NaN timer guard & header CRLF checks
  const frame = formatSseFrame({
    id: 'evt-1\r\nbad: x',
    event: 'ping\0frame',
    retry: Number.NaN,
    data: undefined,
  });
  assert.equal(frame.includes('id: evt-1bad: x\n'), true);
  assert.equal(frame.includes('event: pingframe\n'), true);
  assert.equal(frame.includes('retry:'), false);
  assert.equal(frame.includes('data: null\n'), true);

  const sse = createSseStream({
    heartbeatMs: Number.NaN,
    retryMs: Number.POSITIVE_INFINITY,
    maxQueueSize: 2,
  });
  sse.send({ id: '1', data: 'first-dropped' });
  sse.send({ id: '2', data: 'second-kept' });
  sse.send({ id: '3', data: 'third-kept' });
  assert.throws(
    () => sse.toResponse({ headers: { 'x-custom': 'ok\r\nX-Injected: 1' } }),
    /control characters/i
  );
  sse.close();
  const sseText = await new Response(sse.stream).text();
  assert.equal(sseText.includes('first-dropped'), false);
  assert.equal(sseText.includes('second-kept'), true);
  assert.equal(sseText.includes('third-kept'), true);

  // 3. SSR state serialization (\u2028/\u2029) & RenderCache multi-ETag 304 + CRLF guards
  const docHtml = renderSsrDocument({
    title: 'Doc',
    bodyHtml: '<main>ok</main>',
    state: { line: 'a\u2028b\u2029</script>' },
  });
  assert.equal(docHtml.includes('\\u2028'), true);
  assert.equal(docHtml.includes('\\u2029'), true);
  assert.equal(docHtml.includes('\\u003c/script\\u003e'), true);

  const rc = createRenderCache();
  const rendered = await rc.getOrRenderHtml('home', () => '<p>Hello Cache</p>', { tags: ['home'] });
  const rc304 = rc.toResponse(
    new Request('https://valdevra.dev/', {
      headers: { 'if-none-match': `"stale", ${rendered.artifact.etag}` },
    }),
    rendered
  );
  assert.equal(rc304.status, 304);
  assert.equal(rc304.headers.get('content-length'), null);
  assert.throws(
    () =>
      rc.toResponse(new Request('https://valdevra.dev/'), rendered, {
        cacheControl: 'public\r\nEvil: 1',
      }),
    /Invalid render cache cache-control/i
  );
  rc.close();

  // 4. mountEndpoints prototype-pollution immunity
  const registered: Array<{ path: string; handler: (req: any, res: any) => Promise<void> | void }> = [];
  const fakeApp = {
    get: (p: string, h: any) => registered.push({ path: p, handler: h }),
    post: () => {},
    put: () => {},
    patch: () => {},
    delete: () => {},
  };
  mountEndpoints(fakeApp, [
    defineEndpoint({
      id: 'ep-safe',
      method: 'GET',
      path: '/safe/:id',
      summary: 'Safe endpoint',
      handler: (ctx) => ({
        hasProtoQuery: Object.prototype.hasOwnProperty.call(ctx.query, '__proto__'),
        hasProtoParam: Object.prototype.hasOwnProperty.call(ctx.params, '__proto__'),
        hasProtoHeader: Object.prototype.hasOwnProperty.call(ctx.headers ?? {}, '__proto__'),
        id: ctx.params.id,
        q: ctx.query.ok,
      }),
    }),
  ]);
  let epOut: { status: number; body: Record<string, unknown> } | undefined;
  await registered[0].handler(
    {
      params: JSON.parse('{"id":"42","__proto__":{"p":1}}'),
      query: JSON.parse('{"ok":"yes","__proto__":{"q":1}}'),
      headers: JSON.parse('{"x-test":"1","__proto__":{"h":1}}'),
    },
    {
      status(code: number) {
        return {
          json(body: Record<string, unknown>) {
            epOut = { status: code, body };
          },
        };
      },
    }
  );
  assert.equal(epOut?.status, 200);
  assert.equal(epOut?.body.hasProtoQuery, false);
  assert.equal(epOut?.body.hasProtoParam, false);
  assert.equal(epOut?.body.hasProtoHeader, false);
  assert.equal(epOut?.body.id, '42');
  assert.equal(epOut?.body.q, 'yes');
  assert.equal(({} as { p?: unknown }).p, undefined);

  // 5. CacheAdapter NaN/Infinity normalization
  const memCache = createMemoryCacheAdapter({
    maxEntries: Number.NaN,
    maxMemoryBytes: Number.POSITIVE_INFINITY,
  });
  await memCache.set('k-inf', { v: 1 }, Number.POSITIVE_INFINITY);
  assert.equal(await memCache.ttl?.('k-inf'), -1);
  assert.equal(memCache.getStats?.().maxEntries, 1000);
  assert.equal(memCache.getStats?.().maxMemoryBytes, undefined);

  const redisSetCalls: unknown[][] = [];
  const redisCache = adaptRedisLikeCache(
    {
      async get() {
        return null;
      },
      async set(...args: unknown[]) {
        redisSetCalls.push(args);
        return 'OK';
      },
      async del() {
        return 0;
      },
    },
    { mode: 'ioredis' }
  );
  await redisCache.set('item', { ok: true }, Number.POSITIVE_INFINITY);
  assert.equal(redisSetCalls[0].length, 2);
});

test('Phase 59: Auth, session, OAuth2/OIDC, repository SQL/pool & DB resilience hardening', async () => {
  // 1. JWT NaN TTL/clockTolerance normalization & prototype-key claim immunity
  const jwt = createJwtManager({
    secret: 'phase59-jwt-secret',
    defaultTtlSec: Number.NaN,
    clockToleranceSec: Number.NaN,
  });
  const protoClaim = JSON.parse('{"sub":"u_59","__proto__":{"polluted":true}}') as { sub: string };
  const signed = await jwt.sign(protoClaim, Number.NaN, 1_000_000);
  const verified = await jwt.verify(signed, 1_000_000);
  assert.equal(verified.valid, true);
  if (verified.valid) {
    assert.equal(Object.prototype.hasOwnProperty.call(verified.claims, '__proto__'), false);
    assert.equal(Number.isFinite(verified.claims.exp), true);
  }
  const expired = await jwt.verify(signed, 1_000_000 + 3_700_000);
  assert.equal(expired.valid, false);

  // 2. API Key finite positive expiry & Password Hasher NaN fallback
  const apiKeys = createApiKeyStore();
  await assert.rejects(
    () => apiKeys.issue({ ownerId: 'u_1', name: 'k', scopes: ['read'], expiresInSec: Number.NaN }),
    /positive finite number/i
  );
  await assert.rejects(
    () => apiKeys.issue({ ownerId: 'u_1', name: 'k', scopes: ['read'], expiresInSec: -1 }),
    /positive finite number/i
  );

  const hasher = createPasswordHasher({
    iterations: Number.NaN,
    saltBytes: Number.NaN,
    derivedKeyBytes: Number.NaN,
  });
  const hash = await hasher.hashPassword('correct horse battery staple');
  assert.equal(await hasher.verifyPassword('correct horse battery staple', hash), true);

  // 3. Lockout, TOTP, OneTimeToken & ServerSession NaN normalization + prototype isolation
  const lockout = createAccountLockoutManager({
    maxAttempts: Number.NaN,
    windowMs: Number.NaN,
    lockoutMs: Number.NaN,
  });
  for (let i = 0; i < 4; i++) {
    assert.equal(lockout.recordFailure('user@example.com', 10_000 + i).locked, false);
  }
  assert.equal(lockout.recordFailure('user@example.com', 10_005).locked, true);

  const totp = createTotpManager({ periodSec: Number.NaN, window: Number.NaN, secretBytes: Number.NaN });
  const totpSecret = totp.generateSecret('u59@valdevra.dev');
  const code = await totp.generateCode(totpSecret.secret, 1_700_000_000_000);
  const totpRes = await totp.verifyCode(totpSecret.secret, code, {
    nowMs: 1_700_000_000_000,
    window: Number.NaN,
    subjectId: 'u59',
  });
  assert.equal(totpRes.valid, true);
  assert.equal((await totp.generateRecoveryCodes(Number.NaN)).plaintextCodes.length, 10);

  const ott = createOneTimeTokenStore({ defaultTtlSec: Number.NaN, maxEntries: Number.NaN });
  const issuedOtt = await ott.issue({
    subjectId: 'u59',
    purpose: 'reset',
    ttlSec: Number.NaN,
    metadata: JSON.parse('{"tag":"ok","__proto__":{"p":1}}'),
  });
  assert.equal(Object.prototype.hasOwnProperty.call(issuedOtt.record.metadata, '__proto__'), false);

  const sessions = createServerSessionStore({
    idleTimeoutSec: Number.NaN,
    absoluteTtlSec: Number.NaN,
    maxEntries: Number.NaN,
  });
  const createdSess = await sessions.create({
    subjectId: 'u59',
    data: JSON.parse('{"theme":"dark","__proto__":{"evil":1}}'),
    idleTimeoutSec: Number.NaN,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(createdSess.record.data, '__proto__'), false);
  assert.ok(sessions.buildSetCookieHeader(createdSess.sessionId, Number.NaN).includes('Max-Age=1800'));

  // 4. OAuth2 NaN TTL/clockTolerance normalization & id_token finite expiry guard
  const oauth = createOAuth2Client(
    {
      provider: 'custom',
      clientId: 'cli_59',
      redirectUri: 'https://app.example.com/cb',
      authorizationEndpoint: 'https://idp.example.com/auth',
      tokenEndpoint: 'https://idp.example.com/token',
      issuer: 'https://idp.example.com',
    },
    {
      stateTtlSec: Number.NaN,
      clockToleranceSec: Number.NaN,
      requireIdTokenSignature: false,
    }
  );
  const authReq = await oauth.createAuthorizationUrl();
  assert.ok(authReq.expiresAt);
  const toB64Url = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  const badExpJwt = `${toB64Url({ alg: 'RS256' })}.${toB64Url({
    iss: 'https://idp.example.com',
    sub: 's1',
    aud: 'cli_59',
    exp: null,
  })}.sig`;
  await assert.rejects(
    () => oauth.verifyAndDecodeIdToken(badExpJwt),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'ID_TOKEN_EXPIRED'
  );

  // 5. Repository SQL LIKE contains escaping, cursor/migration bounds, pool/retry/replicas/registry/health
  const itemsTable = defineTable<{ id: string; slug: string }>({
    name: 'items',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), slug: v.string() }),
  });
  const itemRepo = createRepository(itemsTable);
  const likeSql = compileSqlQuery<{ id: string; slug: string }>({
    table: 'items',
    where: { slug: { contains: '100%_a\\b' } },
  });
  assert.equal(likeSql.sql, "SELECT * FROM items WHERE slug LIKE $1 ESCAPE '\\'");
  assert.deepEqual(likeSql.params, ['%100\\%\\_a\\\\b%']);
  assert.throws(() => itemRepo.query().paginate({ limit: 5, field: '__proto__' as 'id' }), /Invalid SQL cursor column/i);

  const migs = createMigrationRunner([
    {
      version: 1,
      name: 'init',
      sqlUp: 'SELECT 1',
      sqlDown: 'SELECT 1',
      up: () => {},
      down: () => {},
    },
  ]);
  await assert.rejects(() => migs.rollback(Number.NaN), ValdevraRepositoryError);

  let connSeq = 0;
  const pool = createConnectionPool(
    {
      dialect: 'postgres',
      createConnection: () => ({
        dialect: 'postgres',
        query: async <Row extends Record<string, unknown> = Record<string, unknown>>() => ({
          rows: [{ ok: ++connSeq }] as unknown as Row[],
          rowCount: 1,
        }),
        execute: async () => ({ affectedRows: 1 }),
        transaction: async (fn) =>
          fn({
            dialect: 'postgres',
            query: async () => ({ rows: [], rowCount: 0 }),
            execute: async () => ({ affectedRows: 0 }),
            transaction: async () => undefined as never,
          }),
      }),
    },
    { max: Number.NaN, min: Number.NaN, maxQueueSize: Number.NaN, acquireTimeoutMs: Number.POSITIVE_INFINITY }
  );
  const health = await checkDatabaseHealth(pool, { timeoutMs: Number.POSITIVE_INFINITY });
  assert.equal(health.status, 'healthy');
  const inst = createInstrumentedDriver(pool, { slowQueryMs: Number.NaN, maxLogSqlLength: Number.NaN });
  await inst.query('SELECT 1');
  assert.equal(inst.getMetrics().totalQueries, 1);

  let retryTries = 0;
  const retryVal = await withDatabaseRetry(
    async () => {
      retryTries += 1;
      if (retryTries < 2) throw { code: 'ECONNRESET', message: 'reset' };
      return 'recovered';
    },
    { maxAttempts: Number.NaN, baseDelayMs: 0, maxDelayMs: Number.POSITIVE_INFINITY }
  );
  assert.equal(retryVal, 'recovered');

  let rwClock = 1_000;
  let replicaDown = true;
  const rwDb = createReadWriteDatabase({
    primary: pool,
    replicas: [
      {
        dialect: 'postgres',
        query: async <Row extends Record<string, unknown> = Record<string, unknown>>() => {
          if (replicaDown) throw new Error('replica down');
          return { rows: [{ src: 'replica' }] as unknown as Row[], rowCount: 1 };
        },
        execute: async () => ({ affectedRows: 0 }),
        transaction: async () => undefined as never,
      },
    ],
    replicaCooldownMs: Number.NaN,
    now: () => rwClock,
  });
  await rwDb.query('SELECT 1');
  replicaDown = false;
  rwClock += 20_000;
  const repStatus = rwDb.getReplicaStatus();
  assert.equal(repStatus[0].healthy, true);

  const dbReg = createDatabaseRegistry();
  assert.throws(() => dbReg.register('__proto__', pool), ValdevraDatabaseError);

  const uow = createUnitOfWork();
  uow.addOperation(async () => {
    await assert.rejects(() => uow.rollback(), ValdevraDatabaseError);
  });
  await uow.commit();
  await pool.close();
});

test('Phase 60: Store, telemetry, data & router finite bounds, prototype safety, streaming caps & timer overflow', async () => {
  const {
    createTagCache,
    createDistributedCache,
    createCacheRegistry,
    checkCacheHealth,
  } = await import('./store.ts');
  const { createTracer, createMetricsRegistry, createHealthRegistry } = await import('./telemetry.ts');
  const {
    serializeWireData,
    deserializeWireData,
    consumeDeferredStream,
    createActionCsrfManager,
    createActionHandler,
    createActionRegistry,
    defineAction,
    ValdevraDataError,
  } = await import('./data.ts');
  const { createRouter, defineTypedRoute, createRouteRequestHandler } = await import('./router.ts');

  // 1. Store/Cache finite bounds, prototype isolation & Infinity timer safety
  const tagCache = createTagCache({
    maxEntries: Number.NaN,
    maxMemoryBytes: Number.NaN,
    defaultTtlMs: Number.NaN,
  });
  tagCache.set('k1', { ok: true }, { tags: ['__proto__', 'products'] });
  tagCache.set('k2', { ok: true }, { namespace: '__proto__', tags: ['constructor'] });
  assert.equal(tagCache.pruneExpired(Number.NaN), 0);
  const tagInspection = tagCache.inspect();
  assert.equal(Object.prototype.hasOwnProperty.call(tagInspection.namespaces, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(tagInspection.namespaces, 'constructor'), false);
  assert.equal(tagCache.get<{ ok: boolean }>('k1').value?.ok, true);

  const distCache = createDistributedCache({
    adapter: tagCache.asCacheAdapter(),
    defaultTtlMs: Number.NaN,
    defaultSwrMs: Number.NaN,
  });
  await distCache.set('dk1', { v: 1 }, { namespace: '__proto__', tags: ['__proto__', 'safe-tag'] });
  const distInspect = await distCache.inspect();
  assert.equal(Object.prototype.hasOwnProperty.call(distInspect.namespaces, '__proto__'), false);
  assert.equal((await distCache.get<{ v: number }>('dk1', { namespace: '__proto__' })).value?.v, 1);

  const cacheReg = createCacheRegistry();
  assert.throws(() => cacheReg.register('__proto__', tagCache), /safe/i);
  const cacheHealth = await checkCacheHealth(tagCache, { pingTimeoutMs: Number.POSITIVE_INFINITY });
  assert.equal(cacheHealth.status, 'healthy');

  // 2. Telemetry NaN bounds, Prometheus escaping, __proto__ labels & Infinity health timeout safety
  const tracer = createTracer({ service: 'phase60', maxTraces: Number.NaN });
  const tr = tracer.startTrace('op');
  tr.setAttribute('__proto__', 'evil');
  tr.addEvent('evt', JSON.parse('{"__proto__":{"polluted":1},"ok":true}'));
  tr.end('ok');
  assert.equal(tracer.getTraces().length, 1);
  assert.equal(({} as { polluted?: number }).polluted, undefined);

  const metrics = createMetricsRegistry({ maxSamplesPerMetric: Number.NaN });
  metrics.increment('req_count', Number.NaN);
  metrics.increment('req_count', 2);
  metrics.setGauge('mem_gauge', Number.POSITIVE_INFINITY);
  metrics.observeLatency('GET /items\r\nInjected: 1', 12.5);
  const promText = metrics.toPrometheusText();
  assert.match(promText, /valdevra_req_count_total 2/);
  assert.equal(promText.includes('\r'), false);
  assert.match(promText, /route="GET \/items\\r\\nInjected: 1"/);

  const healthReg = createHealthRegistry({ defaultTimeoutMs: Number.POSITIVE_INFINITY });
  healthReg.register('db', async () => {
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, detail: 'alive' };
  });
  const healthSummary = await healthReg.runAll();
  assert.equal(healthSummary.status, 'healthy');

  // 3. Data wire NaN bounds, malformed $Bytes, stream buffer cap & streaming action body limit
  const wire = serializeWireData({ buf: new Uint8Array([1, 2, 3]) }, { maxDepth: Number.NaN, maxNodes: Number.NaN });
  const decodedWire = deserializeWireData<{ buf: Uint8Array }>(wire, {
    maxDepth: Number.NaN,
    maxNodes: Number.NaN,
  });
  assert.deepEqual(Array.from(decodedWire.buf), [1, 2, 3]);
  assert.throws(
    () => deserializeWireData({ $vwf: 1, pool: [['$Bytes', '***not-base64***']] }),
    (err: unknown) => err instanceof ValdevraDataError && err.code === 'WIRE_DECODE_ERROR'
  );

  const oversizedNdjson = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode(`{"type":"critical","ok":true,"wire":{"$vwf":1,"pool":["${'a'.repeat(2048)}"]}}`));
      ctrl.close();
    },
  });
  await assert.rejects(
    () => consumeDeferredStream(oversizedNdjson, { maxBufferBytes: 1024 }),
    (err: unknown) => err instanceof ValdevraDataError && err.code === 'STREAM_PROTOCOL_ERROR'
  );

  const csrf = createActionCsrfManager({ ttlSec: Number.NaN });
  const tok = await csrf.issueToken();
  assert.equal(await csrf.verifyToken(tok), true);

  const actReg = createActionRegistry();
  actReg.register(defineAction({ id: 'echo', handler: (v: unknown) => v }));
  const actHandler = createActionHandler(actReg, { requireCsrf: false, maxBodyBytes: 64 });
  const chunkedActionBody = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode('{"a":"' + 'x'.repeat(40) + '",'));
      ctrl.enqueue(new TextEncoder().encode('"b":"' + 'y'.repeat(40) + '"}'));
      ctrl.close();
    },
  });
  const actRes413 = await actHandler(
    new Request('https://app.test/_valdevra/actions/echo', {
      method: 'POST',
      headers: { origin: 'https://app.test', 'content-type': 'application/json' },
      body: chunkedActionBody,
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })
  );
  assert.equal(actRes413.status, 413);

  // 4. Router NaN bounds, __proto__ meta/query stripping, streaming action body cap & HTML line-separator escape
  const router = createRouter(
    [
      defineTypedRoute({
        path: '/doc',
        meta: JSON.parse('{"title":"Docs","__proto__":{"pollutedMeta":true}}'),
        loader: () => ({ sep: 'a\u2028b</script>' }),
        renderPage: () => '<main>docs</main>',
      }),
    ],
    { maxPrefetchEntries: Number.NaN, maxTraces: Number.NaN }
  );
  const resolved = await router.resolveRequest('/doc');
  assert.equal(resolved.status, 'matched');
  assert.equal(({} as { pollutedMeta?: boolean }).pollutedMeta, undefined);
  const routeHandler = createRouteRequestHandler(router, { csrfProtect: false, maxBodyBytes: 1024 });
  const htmlRes = await routeHandler(
    new Request('https://app.test/doc', { headers: { accept: 'text/html' } })
  );
  const htmlText = await htmlRes.text();
  assert.equal(htmlText.includes('\u2028'), false);
  assert.ok(htmlText.includes('\\u2028'));
  assert.ok(htmlText.includes('\\u003c/script\\u003e'));

  const chunkedRouteAction = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode('x='.repeat(400)));
      ctrl.enqueue(new TextEncoder().encode('y='.repeat(400)));
      ctrl.close();
    },
  });
  const route413 = await routeHandler(
    new Request('https://app.test/doc', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: chunkedRouteAction,
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })
  );
  assert.equal(route413.status, 413);
});

test('Phase 62 End-to-End: Warmup-stabilized benchmark snapshots & evaluateBenchmarkBudgets thresholds', async () => {
  const { captureBenchmarkSnapshot, evaluateBenchmarkBudgets } = await import('./benchmarks.ts');

  const snap = await captureBenchmarkSnapshot({ filter: 'signals', warmup: true });
  assert.equal(snap.warmup, true);
  assert.equal(snap.filter, 'signals');
  assert.equal(snap.benchmarks.length, 2);
  assert.ok(snap.benchmarks.every((b) => b.opsPerSec > 0));

  const passingEval = evaluateBenchmarkBudgets(snap.benchmarks, {
    maxTotalElapsedMs: 60_000,
    maxSuiteElapsedMs: 60_000,
    minOpsPerSec: { 'signals-propagation': 100 },
  });
  assert.equal(passingEval.passed, true);
  assert.equal(passingEval.violations.length, 0);

  const failingEval = evaluateBenchmarkBudgets(snap.benchmarks, {
    maxTotalElapsedMs: 0.001,
    minOpsPerSec: { 'signals-propagation': 999_999_999 },
  });
  assert.equal(failingEval.passed, false);
  assert.ok(failingEval.violations.some((v) => v.metric === 'totalElapsedMs'));
  assert.ok(failingEval.violations.some((v) => v.metric === 'opsPerSec' && v.suiteId === 'signals-propagation'));
});

test('Phase 63: sandbox console log truncation & preview safety (ADR-088)', async () => {
  const { executeValdevraSnippet } = await import('./sandbox.ts');
  const res = await executeValdevraSnippet(`
    for (let i = 0; i < 650; i++) {
      console.log('line-' + i);
    }
    return 'done';
  `);
  assert.equal(res.ok, true);
  assert.equal(res.returnValue, 'done');
  assert.equal(res.logs.length, 501);
  assert.match(res.logs[500] ?? '', /Log output truncated at 500 entries/);
});

test('Phase 64: sandbox DAG log serialization, Error/Symbol/console parity & audit cleanup (ADR-128)', async () => {
  const { executeValdevraSnippet } = await import('./sandbox.ts');
  const res = await executeValdevraSnippet(`
    import { createElement } from '@valdevra/react';
    import { format } from '@valdevra/cli';
    const shared = { ok: true, id: 42 };
    const cyclic = { name: 'root' };
    cyclic.self = cyclic;
    console.log({ first: shared, second: shared });
    console.log(cyclic);
    console.info(new TypeError('top-err'));
    console.debug({ err: new Error('nested-err'), sym: Symbol('tok') });
    return typeof createElement === 'function' || typeof format === 'function' || true;
  `);
  assert.equal(res.ok, true, res.error);
  assert.equal(res.logs.length, 4);

  const sharedParsed = JSON.parse(res.logs[0] ?? '{}');
  assert.deepEqual(sharedParsed.first, { ok: true, id: 42 });
  assert.deepEqual(sharedParsed.second, { ok: true, id: 42 });

  const cyclicParsed = JSON.parse(res.logs[1] ?? '{}');
  assert.equal(cyclicParsed.name, 'root');
  assert.equal(cyclicParsed.self, '[Circular]');

  assert.equal(res.logs[2], '[info] TypeError: top-err');
  assert.equal(res.logs[3], '[debug] {"err":"Error: nested-err","sym":"Symbol(tok)"}');

  const audit = await runUniversalCoreAudit('node');
  assert.equal(audit.failed, 0);
  assert.equal(audit.passed, audit.checks.length);
  assert.ok(audit.checks.some((c) => c.id === 'signals-dag' && c.status === 'passed'));
});

