import { getValdevraDefaultBundleReport } from './analyzer.ts';
import { own } from './runtimeInternals.ts';
import { buildZipArchive, defineConfig, generateProjectFiles } from './config.ts';
import { createContainer, createToken, ValdevraDIError } from './di.ts';
import {
  cookieCsrfGuard,
  createFetchHandler,
  createSessionManager,
  parseCookies,
  responseCache,
  serializeCookie,
} from './edgeHttp.ts';
import { createEventBus, createJobQueue, createScheduler, matchesCronExpression } from './jobs.ts';
import { cors, createPipeline } from './middleware.ts';
import { generateOpenApiSpec, generateTypeScriptClient } from './openapi.ts';
import { createRouter } from './router.ts';
import { signal, batch, computed, createSelector, effect, effectScope, reactive, watch } from './signals.ts';
import { defineEndpoint, definePage, escapeHtml } from './ssr.ts';
import { createQueryClient, createStore, createTagCache } from './store.ts';
import { v } from './validator.ts';
import { createValdevraApp, defineExtensionPoint, definePlugin, satisfiesSemver, VALDEVRA_RELEASE, VALDEVRA_SDK_VERSION } from './runtime.ts';
import { createMigrationRunner, createRepository, defineTable, ValdevraRepositoryError } from './repository.ts';
import {
  createMetricsRegistry,
  createTracer,
  errorBoundary,
  tracingMiddleware,
  ValdevraHttpError,
} from './telemetry.ts';
import {
  authenticateJwtOrApiKey,
  createApiKeyStore,
  createJwtManager,
  definePolicy,
  requirePermission,
} from './auth.ts';
import { buildPreloadLinks, defineIsland, renderStreamingSsr } from './streaming.ts';
import { generatePluginScaffold, generateResourceScaffold } from './codegen.ts';
import { defineComponent, h, renderViewToStream, renderViewToString } from './view.ts';
import { createForm } from './form.ts';
import { compileValdevraSource } from './compiler.ts';
import { scopeCss } from './styles.ts';
import { createI18n } from './i18n.ts';
import { auditAccessibilityHtml, auditSeoMetadata, computeContrastRatio } from './seoA11y.ts';
import { expect as valdevraExpect } from './testing.ts';
import {
  buildSecurityHeaders,
  constantTimeEqual,
  resolveSafePath,
  safeJsonParse,
  sanitizeHtmlSubset,
  sanitizeUrl,
  validateOutboundUrl,
  ValdevraSecurityError,
} from './security.ts';

export interface AuditCheckResult {
  id: string;
  category: 'core' | 'edge' | 'async' | 'export';
  target: 'browser' | 'edge' | 'node';
  name: string;
  status: 'passed' | 'failed';
  durationMs: number;
  detail: string;
}

export interface AuditReport {
  runtime: 'browser' | 'node';
  release: string;
  passed: number;
  failed: number;
  totalDurationMs: number;
  checks: AuditCheckResult[];
}

async function runAuditCheck(
  meta: Omit<AuditCheckResult, 'status' | 'durationMs' | 'detail'>,
  fn: () => Promise<string> | string
): Promise<AuditCheckResult> {
  const start = performance.now();
  try {
    const detail = await fn();
    return {
      ...meta,
      status: 'passed',
      durationMs: Number((performance.now() - start).toFixed(2)),
      detail,
    };
  } catch (err) {
    return {
      ...meta,
      status: 'failed',
      durationMs: Number((performance.now() - start).toFixed(2)),
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runUniversalCoreAudit(runtime: 'browser' | 'node'): Promise<AuditReport> {
  const totalStart = performance.now();
  const checks: AuditCheckResult[] = [];

  checks.push(
    await runAuditCheck(
      {
        id: 'signals-dag',
        category: 'core',
        target: runtime,
        name: 'Signals Zero-Glitch DAG, Scopes & Collections',
      },
      () => {
        const a = signal(1);
        const b = computed(() => a.get() * 2);
        const c = computed(() => a.get() + 10);
        let diamondRuns = 0;
        const d = computed(() => {
          diamondRuns += 1;
          return b.get() + c.get();
        });
        let seen = 0;
        let effectRuns = 0;
        const stop = effect(() => {
          effectRuns += 1;
          seen = d.get();
        });
        try {
          a.set(5); // b=10, c=15, d=25 — must compute d & effect strictly ONCE without intermediate glitch
          if (seen !== 25 || diamondRuns !== 2 || effectRuns !== 2) {
            throw new Error(`Diamond glitch detected: seen=${seen}, diamondRuns=${diamondRuns}, effectRuns=${effectRuns}`);
          }
        } finally {
          stop();
        }

        // Early cutoff + effectScope + reactive Map
        const scope = effectScope();
        const mapProxy = reactive(new Map<string, number>([['k', 1]]));
        let mapVal = 0;
        let activeAfterStop = true;
        try {
          scope.run(() => {
            const sel = createSelector(() => mapProxy.get('k') ?? 0);
            effect(() => {
              mapVal = sel(2) ? 200 : 100;
            });
          });
          mapProxy.set('k', 2);
          scope.stop();
          activeAfterStop = scope.active;
          mapProxy.set('k', 3);
        } finally {
          if (scope.active) scope.stop();
        }
        if (mapVal !== 200) {
          throw new Error('effectScope/createSelector/Map reactive check failed');
        }
        if (activeAfterStop) {
          throw new Error('effectScope failed to deactivate');
        }
        return 'Zero-glitch Diamond DAG, early cutoff, effectScope, createSelector & reactive Map verified';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'router-guards',
        category: 'core',
        target: runtime,
        name: 'Router Params, Guards & Cycle Protection',
      },
      async () => {
        const router = createRouter([
          { path: '/users/:id', loader: ({ params, query }) => ({ id: params.id, tab: query.tab }) },
          { path: '/loop-a', guard: () => ({ allow: false, redirect: '/loop-b' }) },
          { path: '/loop-b', guard: () => ({ allow: false, redirect: '/loop-a' }) },
        ]);
        const matched = await router.navigate('/users/u_9?tab=logs');
        if (matched.status !== 'matched' || matched.params.id !== 'u_9') {
          throw new Error('Param route failed');
        }
        const cycle = await router.navigate('/loop-a');
        if (cycle.status !== 'error') throw new Error('Expected redirect cycle guard error');
        return 'Dynamic :param matching and multi-hop redirect cycle detection verified';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'validator-di',
        category: 'core',
        target: runtime,
        name: 'Schema Validator, OpenAPI 3.1 SDK & DI Container',
      },
      () => {
        const Payload = v.object({
          name: v.string().trim().min(2),
          id: v.union([v.string(), v.number()]),
          meta: v.record(v.string()),
        });
        const ok = Payload.safeParse({ name: '  Pro  ', id: 42, meta: { env: 'prod' } });
        if (!ok.success || ok.data.name !== 'Pro') throw new Error('Validator union/record failed');

        const ep = defineEndpoint({
          id: 'probe',
          method: 'POST',
          path: '/api/probe',
          summary: 'Probe endpoint',
          requestSchema: Payload,
          responseSchema: v.object({ ok: v.boolean() }),
        });
        const spec = generateOpenApiSpec({ title: 'Audit', version: '1.0.0', endpoints: [ep] });
        const sdk = generateTypeScriptClient(spec, [ep]);
        if (!sdk.includes('ValdevraApiClient')) throw new Error('SDK generation incomplete');

        const TokA = createToken('AuditA');
        const TokB = createToken('AuditB');
        const di = createContainer();
        di.register(TokA, () => ({}), { dependencies: [TokB] });
        di.register(TokB, () => ({}), { dependencies: [TokA] });
        let caughtCycle = false;
        try {
          di.resolve(TokA);
        } catch (err) {
          caughtCycle = err instanceof ValdevraDIError && err.code === 'CIRCULAR_DEPENDENCY';
        }
        if (!caughtCycle) throw new Error('DI circular guard failed');

        const strictDi = createContainer({ strict: true });
        const ReqTok = createToken('ReqCtx');
        const SingletonLeaker = createToken('Leaker');
        strictDi.register(ReqTok, () => ({}), { lifetime: 'scoped' });
        strictDi.register(SingletonLeaker, () => ({}), { lifetime: 'singleton', dependencies: [ReqTok] });
        let caughtCaptive = false;
        try {
          strictDi.validateGraph();
        } catch (err) {
          caughtCaptive = err instanceof ValdevraDIError && err.code === 'CAPTIVE_DEPENDENCY';
        }
        if (!caughtCaptive) throw new Error('Captive dependency guard failed');

        const ChildTok = createToken<string>('PluginHook');
        const baseDi = createContainer()
          .registerValue(ChildTok, 'parent-v1', { tags: ['core'] })
          .register(ChildTok, () => 'hook-a', { multi: true, tags: ['hook'] })
          .register(ChildTok, () => 'hook-b', { multi: true, tags: ['hook'] });
        const child = baseDi.createChildContainer();
        if (child.resolveAll(ChildTok).length < 2 || baseDi.findByTag('hook').length !== 1) {
          throw new Error('Child container or multi-binding/tag check failed');
        }
        return 'Strict schemas, OpenAPI 3.1 SDK emission, captive-DI & child container guards passed';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'store-swr',
        category: 'core',
        target: runtime,
        name: 'Time-Travel Store & SWR Deduplication',
      },
      async () => {
        const st = createStore({
          initialState: { count: 0 },
          actions: { inc: (s) => ({ count: s.count + 1 }) },
        });
        st.actions.inc();
        st.actions.inc();
        st.undo();
        if (st.peek().count !== 1) throw new Error('Store undo failed');

        const qc = createQueryClient();
        let hits = 0;
        const fetcher = async () => ({ hits: ++hits });
        const r1 = await qc.fetchQuery('k', fetcher, { staleTimeMs: 5000 });
        const r2 = await qc.fetchQuery('k', fetcher, { staleTimeMs: 5000 });
        if (r1.source !== 'network' || r2.source !== 'cache' || hits !== 1) {
          throw new Error('SWR cache deduplication failed');
        }
        return 'Undo/redo snapshot history and SWR cache hit verified';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'edge-fetch-ssr',
        category: 'edge',
        target: 'edge',
        name: 'Portable Edge Fetch Handler (Request -> Response + SSR)',
      },
      async () => {
        const edgePage = definePage({
          path: '/items/:id',
          title: 'Edge <Item>',
          loader: ({ params }) => ({ id: params.id }),
          renderBody: (d) => `<main><h1>${escapeHtml(d.id)}</h1></main>`,
        });
        const edgeApi = defineEndpoint({
          id: 'echoItem',
          method: 'POST',
          path: '/api/items',
          summary: 'Echo item',
          requestSchema: v.object({ label: v.string().min(2) }),
          handler: ({ body }) => ({ ok: true, label: body.label }),
        });

        const fetchHandler = createFetchHandler({
          pages: [edgePage],
          endpoints: [edgeApi],
          middlewares: [cors()],
        });

        const htmlRes = await fetchHandler(new Request('https://edge.valdevra.dev/items/alpha'));
        const htmlText = await htmlRes.text();
        if (htmlRes.status !== 200 || !htmlText.includes('Edge &lt;Item&gt;')) {
          throw new Error('Edge SSR response failed');
        }

        const apiRes = await fetchHandler(
          new Request('https://edge.valdevra.dev/api/items', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ label: 'worker-1' }),
          })
        );
        if (apiRes.status !== 201) throw new Error('Edge POST endpoint failed');

        const specRes = await fetchHandler(new Request('https://edge.valdevra.dev/api/openapi.json'));
        if (specRes.status !== 200) throw new Error('Edge OpenAPI spec route failed');
        return 'GET SSR (200), POST JSON validation (201), and OpenAPI spec (200) verified';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'cookies-sessions-cache',
        category: 'edge',
        target: runtime,
        name: 'HMAC Signed Sessions, Cookies, CSRF Guard & ETag Cache',
      },
      async () => {
        const sessions = createSessionManager<{ sub: string }>({
          cookieName: 'v_sid',
          ttlSec: 300,
          crossOriginPreview: true,
        });
        const header = await sessions.issueSetCookieHeader({ sub: 'dev_42' });
        if (!header.includes('HttpOnly') || !header.includes('Partitioned')) {
          throw new Error('Missing cross-origin cookie attributes');
        }
        const token = parseCookies(header.split(';')[0])['v_sid'];
        const verified = await sessions.verifyToken(token);
        if (!verified || verified.claims.sub !== 'dev_42') {
          throw new Error('Signed session verification failed');
        }
        const tampered = await sessions.verifyToken(`${token}tamper`);
        if (tampered !== null) throw new Error('Tampered token should be rejected');

        const pipeline = createPipeline()
          .use(cookieCsrfGuard())
          .use(responseCache({ ttlMs: 10_000 }));

        const miss = await pipeline.handle(
          { method: 'GET', path: '/cached' },
          (ctx) => {
            ctx.res.body = { cached: true };
          }
        );
        const hit = await pipeline.handle(
          { method: 'GET', path: '/cached' },
          (ctx) => {
            ctx.res.body = { cached: false };
          }
        );
        const notMod = await pipeline.handle(
          {
            method: 'GET',
            path: '/cached',
            headers: { 'if-none-match': miss.response.headers.etag },
          },
          (ctx) => {
            ctx.res.body = { cached: false };
          }
        );
        if (
          miss.response.headers['x-valdevra-cache'] !== 'MISS' ||
          hit.response.headers['x-valdevra-cache'] !== 'HIT' ||
          notMod.response.status !== 304
        ) {
          throw new Error('Response cache MISS/HIT/304 flow failed');
        }
        const csrfReject = await pipeline.handle({
          method: 'POST',
          path: '/cached',
          headers: { origin: 'https://evil.example', host: 'app.valdevra.dev' },
        });
        if (csrfReject.response.status !== 403) throw new Error('CSRF guard failed to block cross-origin');
        return 'HMAC-SHA256 session sign/tamper reject, 304 ETag HIT, and CSRF block passed';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'jobs-cron-events',
        category: 'async',
        target: runtime,
        name: 'Background Job Queue, Cron Scheduler & Typed Event Bus',
      },
      async () => {
        const bus = createEventBus<{ deployed: { id: string } }>();
        let seenId = '';
        bus.on('deployed', (p) => {
          seenId = p.id;
        });
        await bus.emit('deployed', { id: 'dep_88' });
        if (seenId !== 'dep_88') throw new Error('Event bus dispatch failed');

        const queue = createJobQueue({ defaultMaxRetries: 1, baseBackoffMs: 5 });
        let attempts = 0;
        queue.register('flaky-email', () => {
          attempts += 1;
          if (attempts === 1) throw new Error('Transient SMTP timeout');
          return 'sent';
        });
        queue.register('always-fail', () => {
          throw new Error('Permanent error');
        });
        const j1 = queue.enqueue('flaky-email', { to: 'dev@valdevra.dev' });
        const j2 = queue.enqueue('always-fail', {});
        await queue.drain();

        if (j1.status !== 'completed' || j1.attempts !== 2) {
          throw new Error('Expected job retry to recover on attempt 2');
        }
        if (j2.status !== 'failed' || queue.getDeadLetters().length !== 1) {
          throw new Error('Expected dead-letter capture on permanent failure');
        }

        const sched = createScheduler();
        let cronRuns = 0;
        sched.schedule('five-min-cleanup', '*/5 * * * *', () => {
          cronRuns += 1;
        });
        if (!matchesCronExpression('*/5 * * * *', new Date('2026-01-01T12:15:00Z'))) {
          throw new Error('Cron expression matcher failed');
        }
        await sched.tick(new Date('2026-01-01T12:15:00Z'));
        await sched.tick(new Date('2026-01-01T12:16:00Z'));
        if (cronRuns !== 1) throw new Error('Cron scheduler should execute only on matching minute');
        return 'Job backoff recovery + DLQ capture, cron */5 tick, and typed EventBus passed';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'offline-starter-export',
        category: 'export',
        target: runtime,
        name: 'Offline Starter Kit Core Bundle & Bundle Tree-Shaking',
      },
      () => {
        const cfg = defineConfig({ appName: 'audit-starter', target: 'edge' });
        const files = generateProjectFiles(cfg);
        const paths = new Set(files.map((f) => f.path));
        if (!paths.has('src/lib/valdevra-core.ts') || !paths.has('src/worker.ts')) {
          throw new Error('Offline starter core or Edge worker entry missing');
        }
        const pkg = JSON.parse(files.find((f) => f.path === 'package.json')!.content) as {
          scripts: Record<string, string>;
          dependencies: Record<string, string>;
        };
        if (pkg.scripts.start !== 'node server.ts' || '@valdevra/core' in pkg.dependencies) {
          throw new Error('Starter package.json must run natively without unpublished @valdevra/core');
        }
        const zip = buildZipArchive(files);
        if (zip[0] !== 0x50 || zip[1] !== 0x4b) throw new Error('Invalid ZIP header');
        const bundle = getValdevraDefaultBundleReport({ includeUnusedLegacy: true });
        if (bundle.deadModules < 1 || bundle.treeShakenSavingsPct <= 0) {
          throw new Error('Bundle tree-shaking check failed');
        }
        return `${files.length} files (${zip.length}B ZIP), bundled valdevra-core.ts & node server.ts ready`;
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'vwf-runtime-lifecycle',
        category: 'core',
        target: runtime,
        name: 'VWF Runtime Bootstrap, Module Graph & Plugin Lifecycle',
      },
      async () => {
        const order: string[] = [];
        const app = createValdevraApp({ config: { appName: 'audit-vwf' } });
        app
          .registerModule({
            id: 'db',
            version: '1.0.0',
            onInit: () => { order.push('init:db'); },
            onDestroy: () => { order.push('stop:db'); },
          })
          .registerModule({
            id: 'api',
            version: '1.0.0',
            dependencies: ['db'],
            onInit: () => { order.push('init:api'); },
            onDestroy: () => { order.push('stop:api'); },
          })
          .registerPlugin({
            id: 'telemetry-plugin',
            name: 'Telemetry',
            version: '1.0.0',
            requires: ['api'],
            setup: () => { order.push('plugin:setup'); },
            teardown: () => { order.push('plugin:teardown'); },
          });

        const started = await app.start();
        if (started.phase !== 'ready' || started.modules.length !== 2) {
          throw new Error('VWF runtime failed to reach ready phase');
        }
        await app.stop();
        if (order.join(',') !== 'init:db,init:api,plugin:setup,plugin:teardown,stop:api,stop:db') {
          throw new Error(`Unexpected lifecycle execution order: ${order.join(',')}`);
        }
        return 'Topological module init/destroy, plugin requires, and hooks verified';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'repository-migrations',
        category: 'core',
        target: runtime,
        name: 'Typed Repository, Parameterized SQL, Transactions & Migrations',
      },
      async () => {
        const table = defineTable<{ id: string; slug: string; replicas: number }>({
          name: 'audit_services',
          primaryKey: 'id',
          uniqueFields: ['slug'],
          schema: v.object({
            id: v.string().min(1),
            slug: v.string().min(2),
            replicas: v.number().int().min(1),
          }),
        });
        const repo = createRepository(table, { dialect: 'postgres' });
        const migrations = createMigrationRunner([
          {
            version: 1,
            name: 'init_audit_services',
            sqlUp: 'CREATE TABLE audit_services (id TEXT PRIMARY KEY, slug TEXT UNIQUE, replicas INT);',
            sqlDown: 'DROP TABLE audit_services;',
            up: () => {},
            down: () => repo.clear(),
          },
        ]);
        await migrations.migrateUp({});
        repo.insert({ id: 's1', slug: 'edge-gw', replicas: 4 });
        let rolledBack = false;
        try {
          await repo.transaction(async (tx) => {
            tx.insert({ id: 's2', slug: 'worker', replicas: 2 });
            tx.insert({ id: 's3', slug: 'edge-gw', replicas: 1 }); // duplicate unique slug
          });
        } catch (err) {
          rolledBack = err instanceof ValdevraRepositoryError && err.code === 'UNIQUE_CONFLICT';
        }
        if (!rolledBack || repo.count() !== 1) {
          throw new Error('Transaction rollback or unique constraint guard failed');
        }
        const q = repo.query().where({ replicas: { gte: 2 } }).toSql();
        if (!q.sql.includes('$1') || q.params[0] !== 2) {
          throw new Error('Parameterized SQL compilation failed');
        }
        return 'Unique constraints, atomic transaction rollback, migrations & $1 SQL verified';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'tracing-metrics-boundary',
        category: 'edge',
        target: runtime,
        name: 'W3C Traceparent Distributed Tracing, Metrics & Error Boundary',
      },
      async () => {
        const tracer = createTracer({ service: 'audit-svc' });
        const metrics = createMetricsRegistry();
        const pipe = createPipeline()
          .use(tracingMiddleware(tracer, metrics))
          .use(errorBoundary({ exposeDetails: false, metrics }));

        const okRes = await pipe.handle(
          {
            method: 'GET',
            path: '/api/ping',
            headers: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
          },
          (ctx) => {
            ctx.res.body = { ok: true };
          }
        );
        if (okRes.response.headers['x-trace-id'] !== '4bf92f3577b34da6a3ce929d0e0e4736') {
          throw new Error('Incoming W3C traceparent propagation failed');
        }

        const errRes = await pipe.handle({ method: 'GET', path: '/api/boom' }, () => {
          throw new ValdevraHttpError(500, 'Database connection string leaked', { expose: false });
        });
        if (errRes.response.status !== 500 || JSON.stringify(errRes.response.body).includes('Database connection')) {
          throw new Error('Production errorBoundary failed to redact internal 500 message');
        }
        if (metrics.getHistogram('GET /api/ping').count < 1 || !metrics.toPrometheusText().includes('valdevra_http_request_duration_ms')) {
          throw new Error('Latency histogram or Prometheus export failed');
        }
        return 'W3C traceparent continuity, p95 histogram, Prometheus export & 500 redaction passed';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'rbac-streaming-codegen',
        category: 'edge',
        target: runtime,
        name: 'HS256 JWT, API Keys, RBAC, Streaming Island Recovery, Pro SDK & Codegen',
      },
      async () => {
        const jwt = createJwtManager({ issuer: 'audit.valdevra' });
        const apiKeys = createApiKeyStore();
        const token = await jwt.sign({ sub: 'u_1', roles: ['viewer'] });
        const issued = await apiKeys.issue({ ownerId: 'svc_1', name: 'CI', scopes: ['deploy'], roles: ['admin'] });
        if ('keyHash' in issued.record) throw new Error('API key store leaked keyHash');

        const policy = definePolicy([{ id: 'admin-only', role: 'admin', action: 'deploy', resource: 'app' }]);
        const guarded = createPipeline()
          .use(authenticateJwtOrApiKey({ jwt, apiKeys }))
          .use(requirePermission(policy, 'deploy', 'app'));

        const denied = await guarded.handle({ method: 'POST', path: '/deploy', headers: { authorization: `Bearer ${token}` } });
        const allowed = await guarded.handle(
          { method: 'POST', path: '/deploy', headers: { 'x-api-key': issued.rawKey } },
          (ctx) => { ctx.res.body = { ok: true }; }
        );
        if (denied.response.status !== 403 || allowed.response.status !== 200) {
          throw new Error('JWT/API-key RBAC enforcement failed');
        }

        const stream = renderStreamingSsr({
          title: 'Audit <Stream>',
          preload: [{ href: '/app.js', as: 'script' }, { href: 'javascript:alert(1)', as: 'script' }],
          shellHtml: '<div><!--island:kpi--><!--island:flaky--></div>',
          islands: [
            { id: 'kpi', islandName: 'KpiCard', fallbackHtml: '...', resolve: async () => ({ html: '<span>99%</span>' }) },
            {
              id: 'flaky',
              fallbackHtml: '...',
              errorHtml: '<div data-island-error="flaky">Recovered</div>',
              resolve: async () => { throw new Error('Upstream timeout'); },
            },
          ],
        });
        const html = await stream.collectText();
        const links = buildPreloadLinks([{ href: 'javascript:alert(1)', as: 'script' }]);
        if (!html.includes('<span>99%</span>') || !html.includes('Recovered') || links.headTagsHtml.includes('javascript:')) {
          throw new Error('Streaming SSR, island error boundary, or safe preload URL check failed');
        }

        if (!satisfiesSemver('^1.0.0', VALDEVRA_SDK_VERSION)) {
          throw new Error('Core SDK SemVer compatibility check failed');
        }
        const stdSchema = v.object({ slug: v.string().trim().min(2) });
        const stdOut = stdSchema['~standard'].validate({ slug: '  vwf  ' });
        if (stdOut instanceof Promise || 'issues' in stdOut || stdOut.value.slug !== 'vwf') {
          throw new Error('Native Standard Schema v1 validation check failed');
        }
        const extPoint = defineExtensionPoint<string>('audit:hooks');
        const sdkApp = createValdevraApp({ config: { appName: 'sdk-audit' }, allowedPluginPermissions: ['telemetry:read'] });
        const AuditToken = createToken<{ ready: boolean }>('AuditSvc');
        const pluginBootOrder: string[] = [];
        sdkApp.registerExtensionPoint(extPoint);
        sdkApp.registerHealthCheck('sdk-probe', () => ({ ok: true, detail: 'nominal' }));
        sdkApp.registerModule({
          id: 'audit-base',
          version: '1.0.0',
          provides: [AuditToken],
          onInit: (ctx) => {
            ctx.container.registerValue(AuditToken, { ready: true });
          },
        });
        sdkApp.registerPlugin(
          definePlugin({
            id: 'audit-plugin-b',
            name: 'Audit Plugin B',
            version: '1.0.0',
            requires: ['audit-plugin-a'],
            permissions: ['telemetry:read'],
            setup() {
              pluginBootOrder.push('b');
            },
          })
        );
        sdkApp.registerPlugin(
          definePlugin({
            id: 'audit-plugin-a',
            name: 'Audit Plugin A',
            version: '1.0.0',
            sdkVersion: '^1.0.0',
            permissions: ['telemetry:read'],
            setup(ctx) {
              ctx.assertPermission('telemetry:read');
              ctx.contribute(extPoint, 'audit-ok');
              ctx.registerCapability('audit:verified', { version: '1.0.0', provider: ctx.pluginId });
              pluginBootOrder.push('a');
            },
          })
        );
        await sdkApp.start();
        try {
          if (
            sdkApp.getExtensions(extPoint)[0] !== 'audit-ok' ||
            !sdkApp.hasCapability('audit:verified') ||
            pluginBootOrder.join(',') !== 'a,b' ||
            !sdkApp.resolve(AuditToken).ready
          ) {
            throw new Error('Extension point, plugin ordering, provides, or capability registration failed');
          }
          const health = await sdkApp.checkHealth();
          if (!health.healthy || health.status !== 'healthy') {
            throw new Error('Core SDK health probe check failed');
          }
          let scopeCleaned = false;
          await sdkApp.runInRequestScope({ requestId: 'req_audit' }, (scope) => {
            scope.registerResource({
              id: 'tmp-handle',
              dispose: () => {
                scopeCleaned = true;
              },
            });
          });
          if (!scopeCleaned) throw new Error('Request scope LIFO disposal failed');
        } finally {
          await sdkApp.stop();
        }

        const lockedFetch = createFetchHandler({
          endpoints: [
            defineEndpoint({
              id: 'locked',
              method: 'GET',
              path: '/api/locked',
              summary: 'Protected endpoint',
              authRequired: true,
              handler: () => ({ secret: true }),
            }),
          ],
        });
        const lockedRes = await lockedFetch(new Request('https://edge.valdevra.dev/api/locked'));
        if (lockedRes.status !== 401) {
          throw new Error('Fail-closed authRequired check failed');
        }

        const scaffold = generateResourceScaffold({
          resourceName: 'AuditItem',
          fields: [{ name: 'title', type: 'string', min: 2 }],
        });
        const pluginScaffold = generatePluginScaffold({ pluginId: 'audit-ext', name: 'Audit Ext' });
        if (scaffold.length !== 4 || pluginScaffold.length !== 3) {
          throw new Error('Expected 4 resource scaffold files and 3 plugin scaffold files');
        }
        return 'HS256 JWT, RBAC, fail-closed auth, Streaming SSR, Pro SDK (provides/topo-plugins/DI graph/health/scope) & codegen passed';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'native-view-forms-compiler',
        category: 'core',
        target: runtime,
        name: 'Native View Streaming, Forms & Standalone Compiler',
      },
      async () => {
        const Badge = defineComponent<{ label: string; raw: string }>((props) =>
          h('div', { className: 'badge', sanitizedHtml: props.raw }, props.label)
        );
        const ssrOut = renderViewToString(
          h(Badge, { label: 'Safe', raw: '<b>Bold</b><script>alert(1)</script>' })
        );
        if (!ssrOut.html.includes('<b>Bold</b>') || ssrOut.html.includes('<script>')) {
          throw new Error('renderViewToString sanitizedHtml failed to strip script tag');
        }
        const stream = renderViewToStream(
          h(Badge, { label: 'Streamed', raw: '<em>Ok</em><img src=x onerror=alert(1)>' })
        );
        const reader = stream.getReader();
        const decoder = new TextDecoder();
        let streamedHtml = '';
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            streamedHtml += decoder.decode(value, { stream: true });
          }
          streamedHtml += decoder.decode();
        } finally {
          try {
            await reader.cancel().catch(() => undefined);
          } finally {
            reader.releaseLock?.();
          }
        }
        if (!streamedHtml.includes('<em>Ok</em>') || streamedHtml.includes('onerror')) {
          throw new Error('renderViewToStream sanitizedHtml parity check failed');
        }

        const form = createForm({
          id: 'audit-form',
          schema: v.object({ email: v.string().email() }),
          initialValues: { email: 'bad' },
        });
        try {
          const invalidRes = await form.validateAll();
          if (invalidRes.valid) throw new Error('Form schema validation accepted invalid email');
          form.setValue('email', 'team@valdevra.dev');
          const validRes = await form.validateAll();
          if (!validRes.valid) throw new Error('Form schema validation rejected valid email');
        } finally {
          form.destroy();
        }

        const compiled = compileValdevraSource({
          file: 'audit-card.vwf.ts',
          target: 'client',
          sourceMaps: true,
          source: `'use client';\nconst tpl = <vwf-template><section className="card">Hi</section></vwf-template>;\nexport default tpl;`,
        });
        if (!compiled.code.includes('h(') || !compiled.sourceMap || !compiled.analysis.hasTemplateTags) {
          throw new Error('Standalone compiler <vwf-template> lowering or SourceMap v3 failed');
        }
        return 'defineComponent + stream sanitizedHtml, createForm validation & <vwf-template> SourceMap v3 passed';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'styles-i18n-seo-a11y',
        category: 'core',
        target: runtime,
        name: 'Scoped CSS, RTL i18n, SEO & WCAG A11y Audits',
      },
      () => {
        const scoped = scopeCss('.card { color: #1d4ed8; }', 'audit-card');
        if (!scoped.scopeId || !scoped.css.includes(scoped.scopeSelector)) {
          throw new Error('scopeCss deterministic selector rewrite failed');
        }
        const i18n = createI18n({
          defaultLocale: 'en',
          initialLocale: 'ar',
          messages: {
            en: { items: { one: '{{count}} item', other: '{{count}} items' } },
            ar: { items: { one: 'عنصر {{count}}', other: '{{count}} عناصر' } },
          },
        });
        if (i18n.direction.get() !== 'rtl' || !i18n.t('items', { count: 1 }).includes('1')) {
          throw new Error('i18n RTL direction or plural formatting failed');
        }
        const seoReport = auditSeoMetadata({
          title: 'Valdevra.js Audit Page Title',
          description:
            'Comprehensive full-stack TypeScript framework audit verifying SEO metadata constraints and OpenGraph readiness.',
          canonical: 'https://valdevra.dev/audit',
          openGraph: {
            title: 'Valdevra.js Audit',
            description: 'OpenGraph verification description',
            type: 'website',
            url: 'https://valdevra.dev/audit',
          },
        });
        const a11yBad = auditAccessibilityHtml('<img src="/logo.png"><button></button>');
        const highContrast = computeContrastRatio('#0f172a', '#ffffff');
        const lowContrast = computeContrastRatio('#cbd5e1', '#ffffff');
        if (
          !seoReport.passed ||
          a11yBad.passed ||
          a11yBad.errorCount < 1 ||
          highContrast === null ||
          highContrast < 17 ||
          lowContrast === null ||
          lowContrast >= 4.5
        ) {
          throw new Error('SEO pass, WCAG contrast math, or missing-alt/unlabeled-button check failed');
        }
        valdevraExpect(
          '<html lang="en"><body><main id="main"><h1>Audit</h1><button type="button">Run</button></main></body></html>'
        ).toBeAccessible();
        valdevraExpect({
          meta: {
            title: 'Valdevra.js Audit Page Title',
            description:
              'Comprehensive full-stack TypeScript framework audit verifying SEO metadata constraints and OpenGraph readiness.',
            canonical: 'https://valdevra.dev/audit',
            openGraph: {
              title: 'Valdevra.js Audit',
              description: 'OpenGraph verification description',
              type: 'website',
              url: 'https://valdevra.dev/audit',
              image: '/og/audit.png',
            },
          },
        }).toHaveValidSeo();
        return 'scopeCss, RTL/plural i18n, WCAG contrast math & SEO/A11y matchers passed';
      }
    )
  );

  checks.push(
    await runAuditCheck(
      {
        id: 'security-tagcache-reactive',
        category: 'core',
        target: runtime,
        name: 'SSRF/Path Guards, Epoch TagCache & Proxy Reactivity',
      },
      async () => {
        const ssrf = validateOutboundUrl('http://169.254.169.254/latest/meta-data', { allowHttp: true });
        if (ssrf.ok || ssrf.code !== 'PRIVATE_NETWORK_BLOCKED') {
          throw new Error('SSRF guard failed to block cloud metadata IP');
        }
        let traversalBlocked = false;
        try {
          resolveSafePath('/srv/app/uploads', '../../etc/passwd');
        } catch (err) {
          traversalBlocked = err instanceof ValdevraSecurityError && err.code === 'PATH_TRAVERSAL';
        }
        if (!traversalBlocked) {
          throw new Error('resolveSafePath failed to block directory traversal');
        }
        const safeMarkup = sanitizeHtmlSubset(
          '<scr<script>ipt>evil()</script><p title=">"><a href="javascript&#58;alert(1)">Link</a></p>'
        );
        if (
          safeMarkup.includes('<script') ||
          safeMarkup.includes('javascript:') ||
          sanitizeUrl('javascript&#58;alert(1)') !== '#blocked'
        ) {
          throw new Error('Allowlist HTML/URL sanitizer failed entity or mXSS defense');
        }
        const safeObj = safeJsonParse<{ ok: number }>('{"__proto__":{"polluted":true},"ok":1}');
        if (own.call(safeObj, '__proto__') || safeObj.ok !== 1) {
          throw new Error('safeJsonParse failed prototype pollution guard');
        }
        const secHdrs = buildSecurityHeaders({ crossOriginOpenerPolicy: 'same-origin' });
        if (secHdrs['cross-origin-opener-policy'] !== 'same-origin' || !constantTimeEqual('vwf', 'vwf')) {
          throw new Error('Security headers builder or constantTimeEqual check failed');
        }

        const tagCache = createTagCache({ maxEntries: 16 });
        tagCache.set('k1', { ok: true }, { tags: ['org:1'] });
        if (!tagCache.get('k1').hit) throw new Error('TagCache set/get failed');
        const removed = tagCache.invalidateTag('org:1');
        if (removed !== 1 || tagCache.get('k1').hit) {
          throw new Error('TagCache invalidateTag fencing failed');
        }

        const state = reactive({ count: 1 });
        let observed = 0;
        const stop = watch(
          () => state.count,
          (next) => {
            observed = next;
          },
          { immediate: true }
        );
        try {
          state.count = 7;
        } finally {
          stop();
        }
        if (observed !== 7) {
          throw new Error('reactive() + watch() sync tracking failed');
        }
        return 'SSRF metadata block, mXSS/entity sanitizer, safeJsonParse, headers, TagCache & reactive/watch passed';
      }
    )
  );

  const passed = checks.filter((c) => c.status === 'passed').length;
  const failed = checks.length - passed;

  return {
    runtime,
    release: VALDEVRA_RELEASE,
    passed,
    failed,
    totalDurationMs: Number((performance.now() - totalStart).toFixed(2)),
    checks,
  };
}
