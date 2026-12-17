import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  A11yAuditReport,
  ActionClientRef,
  ActionDefinition,
  ActionExecutionResult,
  ActionRunner,
  AuthProviderAdapter,
  BrowserRouterBinding,
  CacheAdapter,
  CacheHealthReport,
  CspDirectives,
  DataClient,
  DataLoaderDefinition,
  DataQueryHandle,
  DatabaseDriverAdapter,
  DeferredDataEnvelope,
  ExtractRouteParams,
  HttpServerAdapter,
  I18nCatalogDiagnostic,
  NavigationTransitionState,
  RemoteRoutePayload,
  ResponseCacheStats,
  RouteManifest,
  ScopedCssResult,
  SecurityAuditReport,
  SeoAuditReport,
  SeoPageMetadata,
  SignalSnapshot,
  StandardSchemaV1,
  StaticAssetCachePolicy,
  TagCacheStats,
  TestRunnerAdapter,
  TypedRouteDefinition,
  ValdevraLoggerAdapter,
  VwfDiagnosticsReport,
  VwfSubsystemStatus,
  WirePayloadEnvelope,
} from './index.ts';

test('@valdevra/types pure contract compatibility & zero-runtime overhead', async () => {
  const status: VwfSubsystemStatus = 'TESTED';
  assert.equal(status, 'TESTED');

  const logger: ValdevraLoggerAdapter = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  };

  const cache: CacheAdapter = {
    provider: 'contract-memory',
    async get<T = unknown>(_key: string): Promise<T | null> {
      return null;
    },
    async set(_key: string, _value: unknown): Promise<void> {},
    async del(_key: string): Promise<boolean> {
      return true;
    },
    async has(_key: string): Promise<boolean> {
      return false;
    },
  };

  const schema: StandardSchemaV1<string> = {
    '~standard': {
      version: 1,
      vendor: 'valdevra-types-test',
      validate(value: unknown) {
        return typeof value === 'string'
          ? { value }
          : { issues: [{ message: 'Expected string' }] };
      },
    },
  };

  const db: DatabaseDriverAdapter = {
    dialect: 'postgres',
    async query() {
      return { rows: [], rowCount: 0 };
    },
    async execute() {
      return { affectedRows: 0 };
    },
    async transaction(fn) {
      return fn(this);
    },
  };

  const auth: AuthProviderAdapter<{ id: string; roles: string[] }> = {
    name: 'contract-auth',
    async verifyToken(token: string) {
      return token === 'valid' ? { id: 'u1', roles: ['viewer'] } : null;
    },
  };

  const httpAdapter: HttpServerAdapter = {
    name: 'contract-http',
    handleRequest: async () => new Response('ok', { status: 200 }),
  };

  const recorded: Array<{ name: string; fn: () => Promise<void> | void }> = [];
  const testRunner: TestRunnerAdapter = {
    runner: 'contract-test',
    test(name, fn) {
      recorded.push({ name, fn });
    },
    async runAll() {
      return recorded.map((c) => ({ name: c.name, passed: true, durationMs: 0 }));
    },
  };
  testRunner.test('smoke', () => {});

  const report: VwfDiagnosticsReport = {
    framework: 'Valdevra Web Framework Pro (VWF)',
    release: '1.0.0',
    sdkVersion: '1.0.0',
    appName: 'types-check',
    phase: 'ready',
    uptimeMs: 12,
    modules: [],
    plugins: [],
    extensionPoints: [],
    capabilities: [],
    servicesCount: 0,
    registeredHooks: {
      beforeInit: 0,
      afterInit: 0,
      onReady: 0,
      beforeStop: 0,
      afterStop: 0,
      onError: 0,
    },
  };

  logger.info('verified');
  assert.equal(await cache.get('missing'), null);
  assert.deepEqual(schema['~standard'].validate('ok'), { value: 'ok' });
  assert.equal((await db.query('SELECT 1')).rowCount, 0);
  assert.equal((await auth.verifyToken('valid'))?.id, 'u1');
  assert.equal((await httpAdapter.handleRequest(new Request('https://example.com'))).status, 200);
  assert.equal((await testRunner.runAll())[0]?.passed, true);
  assert.equal(report.phase, 'ready');

  const sigSnap: SignalSnapshot = { id: 'sig-1', name: 'count', value: 1, subscribers: 0, updates: 1, kind: 'signal' };
  const tagStats: TagCacheStats = {
    entries: 1,
    maxEntries: 10,
    tagsTracked: 1,
    hits: 1,
    misses: 0,
    staleHits: 0,
    evictions: 0,
    tagInvalidations: 0,
    memoryBytes: 64,
    maxMemoryBytes: 1024,
    hitRate: 1,
    revalidations: 0,
    revalidationErrors: 0,
    inflight: 0,
    lastPrunedAt: null,
  };
  const cacheHealth: CacheHealthReport = { name: 'primary', provider: 'tiered', status: 'healthy', ok: true, latencyMs: 0.4 };
  const respCacheStats: ResponseCacheStats = {
    entries: 0,
    maxEntries: 100,
    memoryBytes: 0,
    maxMemoryBytes: null,
    hits: 0,
    staleHits: 0,
    misses: 0,
    bypasses: 0,
    evictions: 0,
    tagInvalidations: 0,
    revalidations: 0,
    revalidationErrors: 0,
    inflightRevalidations: 0,
  };
  const assetPolicy: StaticAssetCachePolicy = { immutable: true, cacheControl: 'public, max-age=31536000, immutable', vary: 'Accept-Encoding', etag: 'W/"1-1"' };
  assert.equal(cacheHealth.ok, true);
  assert.equal(respCacheStats.maxEntries, 100);
  assert.equal(assetPolicy.immutable, true);
  const cssRes: ScopedCssResult = {
    scopeId: 'vwf-12345678',
    scopeAttr: 'data-vwf-12345678',
    scopeSelector: '[data-vwf-12345678]',
    css: '.card[data-vwf-12345678]{color:red}',
    keyframesMap: {},
    selectorsRewritten: 1,
    rawBytes: 20,
    compiledBytes: 36,
    diagnostics: [],
  };
  const seoMeta: SeoPageMetadata = { title: 'Valdevra Pro', description: 'Zero-dep framework' };
  const seoReport: SeoAuditReport = { passed: true, score: 100, errorCount: 0, warningCount: 0, issues: [] };
  const a11yReport: A11yAuditReport = { passed: true, score: 100, errorCount: 0, warningCount: 0, checkedElements: 4, issues: [] };
  const csp: CspDirectives = { defaultSrc: ["'self'"], upgradeInsecureRequests: true };
  const secReport: SecurityAuditReport = { passed: true, score: 100, errorCount: 0, warningCount: 0, issues: [] };
  const i18nDiag: I18nCatalogDiagnostic = {
    defaultLocale: 'en',
    defaultKeyCount: 1,
    locales: { en: { direction: 'ltr', presentKeys: 1, missingKeys: [], extraKeys: [], coveragePct: 100 } },
    missingLookupCount: 0,
    recentMissingLookups: [],
  };
  assert.equal(sigSnap.name, 'count');
  assert.equal(tagStats.hits, 1);
  assert.equal(cssRes.selectorsRewritten, 1);
  assert.equal(seoMeta.title, 'Valdevra Pro');
  assert.equal(seoReport.score, 100);
  assert.equal(a11yReport.passed, true);
  assert.equal(csp.upgradeInsecureRequests, true);
  assert.equal(secReport.passed, true);
  assert.equal(i18nDiag.defaultLocale, 'en');

  type _TeamParams = ExtractRouteParams<'/(app)/teams/:teamId/members/:memberId?'>;
  const teamParams: _TeamParams = { teamId: 't_1' };
  const typedDef: TypedRouteDefinition<'/teams/:teamId', { ok: boolean }> = {
    path: '/teams/:teamId',
    pattern: '/teams/:teamId',
    href: (p) => `/teams/${p?.teamId ?? 'default'}`,
  };
  const navTransition: NavigationTransitionState = {
    isNavigating: false,
    isSubmitting: false,
    phase: 'idle',
    fromPath: '/',
    targetPath: null,
    startedAt: null,
  };
  const routeManifest: RouteManifest = {
    version: 1,
    basePath: '',
    generatedAt: '2026-12-17T00:00:00.000Z',
    routes: [],
    notFoundDefined: false,
    stats: { totalRoutes: 0, staticRoutes: 0, dynamicRoutes: 0, layoutsCount: 0, redirectsCount: 0 },
  };
  const remotePayload: RemoteRoutePayload<{ ok: boolean }> = {
    status: 200,
    path: '/teams/t_1',
    params: { teamId: 't_1' },
    query: {},
    data: { ok: true },
  };
  const bindingCheck: Pick<BrowserRouterBinding, 'unbind'> = { unbind: () => {} };
  assert.equal(teamParams.teamId, 't_1');
  assert.equal(typedDef.href({ teamId: 't_2' }), '/teams/t_2');
  assert.equal(navTransition.phase, 'idle');
  assert.equal(routeManifest.version, 1);
  assert.equal(remotePayload.data.ok, true);
  assert.equal(typeof bindingCheck.unbind, 'function');

  const wireEnv: WirePayloadEnvelope = { $vwf: 1, pool: [{ __vwfType: 'undefined' }] };
  const loaderContract: DataLoaderDefinition<{ id: string }, { title: string }> = {
    $$typeof: 'valdevra.data.loader',
    id: 'contract.loader',
    run: ({ input }) => ({ title: input.id }),
  };
  const deferContract: DeferredDataEnvelope<{ ok: boolean }, { stats: Promise<number> }> = {
    $$typeof: 'valdevra.deferred.data',
    critical: { ok: true },
    deferred: { stats: Promise.resolve(42) },
  };
  const actionRefContract: ActionClientRef<{ name: string }, { id: string }> = {
    $$typeof: 'valdevra.action.ref',
    id: 'contract.act',
    path: '/_valdevra/actions/contract.act',
    method: 'POST',
  };
  const actionDefContract: ActionDefinition<{ name: string }, { id: string }> = {
    $$typeof: 'valdevra.action.definition',
    id: 'contract.act',
    handler: (input) => ({ id: input.name }),
  };
  const actionResultContract: ActionExecutionResult<{ id: string }> = {
    ok: true,
    actionId: 'contract.act',
    status: 200,
    data: { id: '1' },
    revalidatedTags: [],
  };
  type _DataClientMethod = DataClient['fetchLoader'];
  type _QueryHandleKey = DataQueryHandle<string>['key'];
  type _ActionRunnerId = ActionRunner<unknown, string>['actionId'];
  const _handleKey: _QueryHandleKey = 'k';
  const _runnerId: _ActionRunnerId = 'act';
  const _hasFetch: boolean = (null as _DataClientMethod | null) === null;
  assert.equal(wireEnv.$vwf, 1);
  assert.equal(loaderContract.id, 'contract.loader');
  assert.equal(deferContract.$$typeof, 'valdevra.deferred.data');
  assert.equal(actionRefContract.method, 'POST');
  assert.equal(actionDefContract.id, 'contract.act');
  assert.equal(actionResultContract.ok, true);
  assert.equal(_handleKey, 'k');
  assert.equal(_runnerId, 'act');
  assert.equal(_hasFetch, true);
});

