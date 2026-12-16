import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  authenticateJwtOrApiKey,
  buildHref,
  buildPreloadLinks,
  buildStaticSite,
  compileFileRoutes,
  compileSqlQuery,
  compileValdevraProject,
  compileValdevraSource,
  createApiKeyStore,
  createAwsV4PresignedUrl,
  createDataLoader,
  createDeploymentPlan,
  createForm,
  createJwtManager,
  createMetricsRegistry,
  createMigrationRunner,
  createPipeline,
  createRepository,
  createRouter,
  createTenantRegistry,
  createTracer,
  createValdevraApp,
  defineConfig,
  defineExtensionPoint,
  defineGraphqlSchema,
  definePolicy,
  defineRoute,
  defineStaticRoute,
  defineTable,
  errorBoundary,
  escapeHtml,
  executeGraphql,
  generatePluginScaffold,
  generateResourceScaffold,
  graphqlQuery,
  renderRscFlightStream,
  renderStreamingSsr,
  requirePermission,
  rscElement,
  rscSuspense,
  defineClientReference,
  defineComponent,
  ErrorBoundary,
  For,
  h,
  mountView,
  provideContext,
  renderViewToString,
  scopeArtifactKeyForTenant,
  scopeWhereByTenant,
  Show,
  signal,
  tenantMiddleware,
  tracingMiddleware,
  useComponentContext,
  createComponentContext,
  v,
  ValdevraHttpError,
  type ApiKeyPublicRecord,
  type CompilerTarget,
  type CompileProjectResult,
  type CompileSourceResult,
  type DeployPlatform,
  type DeploymentPlan,
  type FileRouteEntry,
  type FormSnapshot,
  type GeneratedScaffoldFile,
  type LatencyHistogram,
  type ProjectModuleInput,
  type RouterState,
  type SqlDialect,
  type StaticBuildManifest,
  type StreamChunkTrace,
  type TenantRecord,
  type TraceRecord,
  type ValdevraForm,
  type VwfDiagnosticsReport,
} from '../valdevra';
import {
  callRscAction,
  consumeRscFlightStream,
  decodeRscFlightText,
  ValdevraRscOutlet,
  type DecodedRscPayload,
} from '../valdevra/react';

type ServiceRecord = {
  id: string;
  slug: string;
  region: 'us-east' | 'eu-west' | 'ap-south';
  replicas: number;
};

const ServiceTableDef = defineTable<ServiceRecord>({
  name: 'edge_services',
  primaryKey: 'id',
  uniqueFields: ['slug'],
  schema: v.object({
    id: v.string().min(1),
    slug: v.string().trim().min(2),
    region: v.enum(['us-east', 'eu-west', 'ap-south']),
    replicas: v.number().int().min(1).max(64),
  }),
});

function toSafePreviewHtml(rawHtml: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return rawHtml;
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  doc.querySelectorAll('script, link[rel="preload"], link[rel="modulepreload"]').forEach((el) => {
    el.remove();
  });
  doc.querySelectorAll('template[id^="v-chunk-"]').forEach((tpl) => {
    const slotId = tpl.id.replace('v-chunk-', 'v-slot-');
    const slot = doc.getElementById(slotId);
    if (slot && tpl instanceof HTMLTemplateElement) {
      slot.replaceWith(tpl.content.cloneNode(true));
    }
    tpl.remove();
  });
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

export function RuntimeLifecycleWorkbench() {
  const [serverDiag, setServerDiag] = useState<VwfDiagnosticsReport | null>(null);
  const [localDiag, setLocalDiag] = useState<VwfDiagnosticsReport | null>(null);
  const [lifecycleLog, setLifecycleLog] = useState<string[]>([]);
  const [cycleError, setCycleError] = useState<string | null>(null);

  const loadServerRuntime = async () => {
    try {
      const res = await fetch('/api/valdevra/runtime');
      if (res.ok) {
        setServerDiag((await res.json()) as VwfDiagnosticsReport);
      }
    } catch {
      // Ignore transient offline error
    }
  };

  useEffect(() => {
    void loadServerRuntime();
  }, []);

  const runSandboxLifecycle = async (simulateCycle: boolean) => {
    setCycleError(null);
    const trace: string[] = [];
    const app = createValdevraApp({
      config: { appName: 'vwf-sandbox-kernel', target: 'edge' },
      logLevel: 'warn',
    });

    app.onHook('beforeInit', () => { trace.push('hook:beforeInit'); });
    app.onHook('afterInit', () => { trace.push('hook:afterInit'); });
    app.onHook('onReady', () => { trace.push('hook:onReady'); });

    app.registerModule({
      id: 'core-config',
      version: '1.0.0',
      onInit: () => { trace.push('init:core-config'); },
      onReady: () => { trace.push('ready:core-config'); },
    });

    if (simulateCycle) {
      app.registerModule({
        id: 'mod-alpha',
        version: '1.0.0',
        dependencies: ['mod-beta'],
      });
      app.registerModule({
        id: 'mod-beta',
        version: '1.0.0',
        dependencies: ['mod-alpha'],
      });
    } else {
      const MiddlewareExtPoint = defineExtensionPoint<{ name: string }>('vwf:middleware');
      app.registerExtensionPoint(MiddlewareExtPoint);
      app.registerHealthCheck('sandbox-db', () => ({ ok: true, detail: 'pool ready' }));
      app.registerModule({
        id: 'data-repository',
        version: '1.0.0',
        sdkVersion: '^1.0.0',
        dependencies: ['core-config'],
        onInit: () => { trace.push('init:data-repository'); },
        onReady: () => { trace.push('ready:data-repository'); },
      });
      app.registerPlugin({
        id: 'rbac-guard',
        name: 'RBAC Policy Engine',
        version: '1.0.0',
        sdkVersion: '^1.0.0',
        requires: ['data-repository'],
        permissions: ['policy:enforce'],
        setup: (ctx) => {
          ctx.assertPermission('policy:enforce');
          ctx.contribute(MiddlewareExtPoint, { name: 'rbacPolicyMiddleware' });
          ctx.registerCapability('security:rbac', { version: '1.0.0', provider: ctx.pluginId });
          trace.push('plugin:setup(rbac-guard)');
        },
      });
    }

    try {
      const diag = await app.start();
      if (!simulateCycle) {
        const health = await app.checkHealth();
        trace.push(`health:${health.status} (${Object.keys(health.checks).length} checks)`);
        await app.runInRequestScope({ requestId: 'req_ui_demo' }, (scope) => {
          trace.push(`scope:${scope.requestId} (caps=${app.getCapabilities().length})`);
        });
      }
      setLocalDiag(diag);
      setLifecycleLog(trace);
    } catch (err) {
      setCycleError(err instanceof Error ? err.message : String(err));
      setLocalDiag(app.diagnose());
      setLifecycleLog(trace);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
            VWF Application Kernel &amp; Module Lifecycle
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect the live Node.js VWF runtime (<code className="font-mono text-xs">/api/valdevra/runtime</code>) and test topological module resolution.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void runSandboxLifecycle(false)}
            className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 dark:bg-blue-600"
          >
            Boot Kernel Graph
          </button>
          <button
            type="button"
            onClick={() => void runSandboxLifecycle(true)}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Test Cycle Guard
          </button>
        </div>
      </div>

      {serverDiag && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Live Server Kernel: {serverDiag.appName} (SDK v{serverDiag.sdkVersion})
            </span>
            <span className="text-emerald-700 dark:text-emerald-400">
              phase: {serverDiag.phase} · modules: {serverDiag.modules.length} · plugins: {serverDiag.plugins.length} · caps: {serverDiag.capabilities?.length ?? 0} · ext points: {serverDiag.extensionPoints.length}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {serverDiag.modules.map((m) => (
              <div key={m.id} className="rounded border border-slate-200 bg-white p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="font-semibold text-slate-900 dark:text-slate-100">{m.id}@{m.version}</p>
                <p className="mt-1 text-slate-500">
                  status: {m.status} · deps: {m.dependencies.length > 0 ? m.dependencies.join(', ') : 'none'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {cycleError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-3 font-mono text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {cycleError}
        </div>
      )}

      {localDiag && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Execution Sequence ({lifecycleLog.length} steps)
            </p>
            <ol className="mt-2 space-y-1 font-mono text-xs text-slate-700 dark:text-slate-300">
              {lifecycleLog.map((step, i) => (
                <li key={`${step}-${i}`}>
                  {i + 1}. {step}
                </li>
              ))}
            </ol>
          </div>
          <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
            {JSON.stringify(localDiag, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

export function RepositoryWorkbench() {
  const [dialect, setDialect] = useState<SqlDialect>('postgres');
  const [repo] = useState(() =>
    createRepository<ServiceRecord>(ServiceTableDef, {
      dialect: 'postgres',
      initialRows: [
        { id: 'svc_1', slug: 'edge-gateway', region: 'eu-west', replicas: 6 },
        { id: 'svc_2', slug: 'auth-broker', region: 'us-east', replicas: 3 },
      ],
    })
  );
  const [migrations] = useState(() =>
    createMigrationRunner([
      {
        version: 1,
        name: 'create_edge_services',
        sqlUp: 'CREATE TABLE edge_services (id TEXT PRIMARY KEY, slug TEXT UNIQUE, region TEXT, replicas INT);',
        sqlDown: 'DROP TABLE edge_services;',
        up: () => {},
        down: () => {},
      },
      {
        version: 2,
        name: 'add_region_idx',
        sqlUp: 'CREATE INDEX idx_edge_services_region ON edge_services(region);',
        sqlDown: 'DROP INDEX idx_edge_services_region;',
        up: () => {},
        down: () => {},
      },
    ])
  );

  const [slugInput, setSlugInput] = useState('billing-worker');
  const [regionInput, setRegionInput] = useState<'us-east' | 'eu-west' | 'ap-south'>('eu-west');
  const [replicasInput, setReplicasInput] = useState(4);
  const [filterRegion, setFilterRegion] = useState<'all' | 'us-east' | 'eu-west' | 'ap-south'>('all');
  const [minReplicas, setMinReplicas] = useState(1);
  const [repoStatus, setRepoStatus] = useState<string | null>(null);
  const [migStatus, setMigStatus] = useState(() => migrations.status());
  const [tick, setTick] = useState(0);

  const builder = repo.query().orderBy('replicas', 'desc').limit(10);
  const filteredBuilder =
    filterRegion === 'all'
      ? builder.where({ replicas: { gte: minReplicas } })
      : builder.where({ region: filterRegion, replicas: { gte: minReplicas } });
  const queryOut = filteredBuilder.execute();
  const compiledDialectSql =
    dialect === 'postgres'
      ? queryOut.sql
      : queryOut.sql.replace(/\$\d+/g, '?');

  const handleInsert = (e: React.FormEvent) => {
    e.preventDefault();
    setRepoStatus(null);
    try {
      const inserted = repo.insert({
        id: `svc_${Date.now().toString(36).slice(-4)}`,
        slug: slugInput,
        region: regionInput,
        replicas: Number(replicasInput),
      });
      setRepoStatus(`Inserted ${inserted.slug} (${inserted.id})`);
      setTick((t) => t + 1);
    } catch (err) {
      setRepoStatus(err instanceof Error ? err.message : 'Insert error');
    }
  };

  const handleTestRollback = async () => {
    setRepoStatus(null);
    try {
      await repo.transaction((tx) => {
        tx.insert({ id: `tx_${Date.now().toString(36)}`, slug: 'temp-canary', region: 'ap-south', replicas: 2 });
        tx.insert({ id: `tx_dup_${Date.now().toString(36)}`, slug: 'edge-gateway', region: 'eu-west', replicas: 1 });
      });
    } catch (err) {
      setRepoStatus(
        `Atomic rollback succeeded (${err instanceof Error ? err.message : 'conflict'}). Count remains ${repo.count()}.`
      );
      setTick((t) => t + 1);
    }
  };

  return (
    <div className="space-y-6" data-render-tick={tick}>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
            Typed Repository, Parameterized SQL &amp; Migrations
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Schema-enforced CRUD, unique slug guards, atomic rollback transactions, and dialect-safe SQL compilation.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setDialect('postgres')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              dialect === 'postgres'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            PostgreSQL ($1)
          </button>
          <button
            type="button"
            onClick={() => setDialect('sqlite')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              dialect === 'sqlite'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            SQLite (?)
          </button>
        </div>
      </div>

      <form onSubmit={handleInsert} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="sm:col-span-4">
          <label htmlFor="repo-slug" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Unique Slug
          </label>
          <input
            id="repo-slug"
            type="text"
            value={slugInput}
            onChange={(e) => setSlugInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="repo-region" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Region
          </label>
          <select
            id="repo-region"
            value={regionInput}
            onChange={(e) => setRegionInput(e.target.value as 'us-east' | 'eu-west' | 'ap-south')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="eu-west">eu-west</option>
            <option value="us-east">us-east</option>
            <option value="ap-south">ap-south</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="repo-replicas" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Replicas
          </label>
          <input
            id="repo-replicas"
            type="number"
            min={1}
            max={64}
            value={replicasInput}
            onChange={(e) => setReplicasInput(Number(e.target.value) || 1)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="flex items-end gap-2 sm:col-span-3">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap dark:bg-blue-600"
          >
            Insert
          </button>
          <button
            type="button"
            onClick={() => void handleTestRollback()}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Test Rollback
          </button>
        </div>
      </form>

      {repoStatus && (
        <p className="font-mono text-xs font-medium text-blue-700 dark:text-blue-400">{repoStatus}</p>
      )}

      <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="repo-filter-region" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Filter Region:
          </label>
          <select
            id="repo-filter-region"
            value={filterRegion}
            onChange={(e) => setFilterRegion(e.target.value as 'all' | 'us-east' | 'eu-west' | 'ap-south')}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">all</option>
            <option value="eu-west">eu-west</option>
            <option value="us-east">us-east</option>
            <option value="ap-south">ap-south</option>
          </select>

          <label htmlFor="repo-min-replicas" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Min Replicas &ge;
          </label>
          <input
            id="repo-min-replicas"
            type="number"
            min={1}
            max={64}
            value={minReplicas}
            onChange={(e) => setMinReplicas(Number(e.target.value) || 1)}
            className="w-16 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        <pre className="overflow-auto rounded border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
          {`${compiledDialectSql}\n-- params: ${JSON.stringify(queryOut.params)}`}
        </pre>

        <div className="overflow-x-auto rounded border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Slug</th>
                <th className="px-3 py-2">Region</th>
                <th className="px-3 py-2 text-right">Replicas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {queryOut.rows.map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-2 font-mono">{row.id}</td>
                  <td className="px-3 py-2 font-mono font-semibold">{row.slug}</td>
                  <td className="px-3 py-2 font-mono">{row.region}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{row.replicas}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ordered Migration Runner */}
      <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Ordered Schema Migrations
          </h3>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                await migrations.migrateUp({});
                setMigStatus(migrations.status());
              }}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap dark:bg-slate-100 dark:text-slate-900"
            >
              Migrate Up
            </button>
            <button
              type="button"
              onClick={async () => {
                await migrations.rollback(1, {});
                setMigStatus(migrations.status());
              }}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium whitespace-nowrap dark:border-slate-700"
            >
              Rollback 1
            </button>
          </div>
        </div>
        <ul className="divide-y divide-slate-200 text-xs font-mono dark:divide-slate-800">
          {migStatus.map((m) => (
            <li key={m.version} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                v{m.version} · {m.name}
              </span>
              <span className={m.status === 'applied' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
                {m.status.toUpperCase()}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function TelemetryWorkbench() {
  const [telemetryData, setTelemetryData] = useState<{
    service: string;
    metrics: { counters: Record<string, number>; histograms: LatencyHistogram[] };
    recentTraces: TraceRecord[];
  } | null>(null);
  const [exposeDetails, setExposeDetails] = useState(false);
  const [boundaryResult, setBoundaryResult] = useState<unknown>(null);

  const fetchServerTelemetry = async () => {
    try {
      const res = await fetch('/api/valdevra/telemetry');
      if (res.ok) {
        setTelemetryData(await res.json());
      }
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    void fetchServerTelemetry();
  }, []);

  const runBoundaryProbe = async (shouldThrow500: boolean) => {
    const tracer = createTracer({ service: 'sandbox-probe' });
    const metrics = createMetricsRegistry();
    const pipe = createPipeline()
      .use(tracingMiddleware(tracer, metrics))
      .use(errorBoundary({ exposeDetails, metrics }));

    const result = await pipe.handle(
      {
        method: 'GET',
        path: shouldThrow500 ? '/api/internal-crash' : '/api/healthy',
        headers: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
      },
      (ctx) => {
        if (shouldThrow500) {
          throw new ValdevraHttpError(500, 'postgres://prod-secret:password@10.0.1.9/db', { expose: false });
        }
        ctx.res.body = { ok: true, traceId: ctx.state.traceId };
      }
    );
    setBoundaryResult(result.response);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
            Distributed W3C Tracing, Metrics &amp; Error Boundaries
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Live p50/p95/p99 histograms and W3C <code className="font-mono text-xs">traceparent</code> spans collected from Express API calls.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchServerTelemetry()}
          className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 dark:bg-blue-600"
        >
          Refresh Live Telemetry
        </button>
      </div>

      {telemetryData && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <th className="px-3 py-2">Route</th>
                  <th className="px-3 py-2 text-right">Count</th>
                  <th className="px-3 py-2 text-right">p50 (ms)</th>
                  <th className="px-3 py-2 text-right">p95 (ms)</th>
                  <th className="px-3 py-2 text-right">p99 (ms)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {telemetryData.metrics.histograms.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-slate-500">
                      Refresh telemetry after invoking an API route to view latency histograms.
                    </td>
                  </tr>
                ) : (
                  telemetryData.metrics.histograms.map((h) => (
                    <tr key={h.key}>
                      <td className="px-3 py-2 font-mono">{h.key}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{h.count}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{h.p50Ms}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{h.p95Ms}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{h.p99Ms}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Recent Server W3C Traces ({telemetryData.recentTraces.length})
            </p>
            <ul className="mt-2 space-y-1 font-mono text-xs text-slate-600 dark:text-slate-300">
              {telemetryData.recentTraces.slice(0, 5).map((tr) => (
                <li key={`${tr.traceId}-${tr.startedAt}`} className="flex flex-wrap justify-between gap-2">
                  <span>{tr.rootName}</span>
                  <span className="tabular-nums text-slate-500">
                    {tr.traceId.slice(0, 12)} · {tr.totalDurationMs} ms · {tr.status.toUpperCase()}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Production-Safe Error Boundary Simulator
          </h3>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={exposeDetails}
              onChange={(e) => setExposeDetails(e.target.checked)}
              className="accent-blue-700"
            />
            <span>Expose internal 500 error details (dev mode)</span>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void runBoundaryProbe(false)}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap dark:bg-slate-100 dark:text-slate-900"
          >
            Simulate 200 Trace
          </button>
          <button
            type="button"
            onClick={() => void runBoundaryProbe(true)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Simulate DB Crash (500)
          </button>
        </div>
        {boundaryResult !== null && (
          <pre className="overflow-auto rounded bg-slate-950 p-3 font-mono text-xs text-slate-100">
            {JSON.stringify(boundaryResult, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}

export function AuthRbacWorkbench() {
  const [jwt] = useState(() => createJwtManager({ issuer: 'valdevra.pro', audience: 'studio' }));
  const [apiKeys] = useState(() => createApiKeyStore({ keyPrefix: 'vld_pro' }));
  const [role, setRole] = useState<'admin' | 'developer' | 'viewer'>('developer');
  const [issuedJwt, setIssuedJwt] = useState('');
  const [issuedRawKey, setIssuedRawKey] = useState('');
  const [keyList, setKeyList] = useState<ApiKeyPublicRecord[]>([]);
  const [guardOut, setGuardOut] = useState<unknown>(null);

  const policy = definePolicy([
    { id: 'allow-admin-all', role: 'admin', action: '*', resource: 'cluster' },
    { id: 'allow-dev-read', role: 'developer', action: 'read', resource: 'cluster' },
  ]);

  const handleMintJwt = async () => {
    const token = await jwt.sign({ sub: 'usr_studio', roles: [role], scopes: ['cluster:read'] });
    setIssuedJwt(token);
  };

  const handleIssueApiKey = async () => {
    const res = await apiKeys.issue({
      ownerId: 'svc_ci',
      name: `CI (${role})`,
      scopes: ['cluster:deploy'],
      roles: [role],
    });
    setIssuedRawKey(res.rawKey);
    setKeyList(apiKeys.listKeys());
  };

  const runGuardCheck = async (mode: 'jwt' | 'api-key', action: 'read' | 'deploy') => {
    const pipe = createPipeline()
      .use(authenticateJwtOrApiKey({ jwt, apiKeys }))
      .use(requirePermission(policy, action, 'cluster'));

    const headers: Record<string, string> = {};
    if (mode === 'jwt' && issuedJwt) headers.authorization = `Bearer ${issuedJwt}`;
    if (mode === 'api-key' && issuedRawKey) headers['x-api-key'] = issuedRawKey;

    const out = await pipe.handle({ method: 'POST', path: `/api/cluster/${action}`, headers }, (ctx) => {
      ctx.res.body = { granted: true, actor: ctx.state.user, decision: ctx.state.policyDecision };
    });
    setGuardOut(out.response);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
          HS256 JWT, Hashed API Keys &amp; RBAC Policy Guards
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Issue Web Crypto HS256 tokens and SHA-256 hashed API keys, then test declarative <code className="font-mono text-xs">definePolicy()</code> guards.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="rbac-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Subject Role
          </label>
          <select
            id="rbac-role"
            value={role}
            onChange={(e) => setRole(e.target.value as 'admin' | 'developer' | 'viewer')}
            className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="admin">admin (read + deploy)</option>
            <option value="developer">developer (read only)</option>
            <option value="viewer">viewer (denied)</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => void handleMintJwt()}
          className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap dark:bg-blue-600"
        >
          Mint HS256 JWT
        </button>
        <button
          type="button"
          onClick={() => void handleIssueApiKey()}
          className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap dark:bg-slate-100 dark:text-slate-900"
        >
          Issue API Key
        </button>
      </div>

      {issuedJwt && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs break-all dark:border-slate-800 dark:bg-slate-950">
          <span className="font-semibold text-slate-700 dark:text-slate-300">JWT: </span>
          {issuedJwt}
        </div>
      )}

      {issuedRawKey && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs break-all dark:border-slate-800 dark:bg-slate-950">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Raw Key (shown once): </span>
          {issuedRawKey}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runGuardCheck('jwt', 'read')}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Test JWT -&gt; read:cluster
        </button>
        <button
          type="button"
          onClick={() => void runGuardCheck('jwt', 'deploy')}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Test JWT -&gt; deploy:cluster
        </button>
        <button
          type="button"
          onClick={() => void runGuardCheck('api-key', 'deploy')}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Test API Key -&gt; deploy:cluster
        </button>
      </div>

      {guardOut !== null && (
        <pre className="overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
          {JSON.stringify(guardOut, null, 2)}
        </pre>
      )}

      {keyList.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <th className="px-3 py-2">Prefix</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Roles</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {keyList.map((k) => (
                <tr key={k.id}>
                  <td className="px-3 py-2 font-mono">{k.prefix}</td>
                  <td className="px-3 py-2">{k.name}</td>
                  <td className="px-3 py-2 font-mono">{k.roles.join(', ')}</td>
                  <td className="px-3 py-2 font-mono">{k.revokedAt ? 'REVOKED' : 'ACTIVE'}</td>
                  <td className="px-3 py-2 text-right">
                    {!k.revokedAt && (
                      <button
                        type="button"
                        onClick={() => {
                          apiKeys.revoke(k.id);
                          setKeyList(apiKeys.listKeys());
                        }}
                        className="rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100 dark:border-slate-700"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function StreamingWorkbench() {
  const [chunks, setChunks] = useState<StreamChunkTrace[]>([]);
  const [rawHtml, setRawHtml] = useState('');
  const [preloadHeader, setPreloadHeader] = useState('');
  const [liveHtml, setLiveHtml] = useState('');

  const runStreamRender = async () => {
    const preload = buildPreloadLinks([
      { href: '/assets/app.js', as: 'script' },
      { href: '/assets/ui.css', as: 'style' },
      { href: 'javascript:alert(1)', as: 'script' },
    ]);
    setPreloadHeader(preload.linkHeader);

    const streamRes = renderStreamingSsr({
      title: 'Valdevra Streaming Workspace',
      preload: [
        { href: '/assets/app.js', as: 'script' },
        { href: '/assets/ui.css', as: 'style' },
      ],
      shellHtml: `<main style="font-family:system-ui,sans-serif;padding:16px"><h1>Streaming SSR Shell</h1><p>Initial shell streamed before async island resolution.</p><!--island:cluster--></main>`,
      islands: [
        {
          id: 'cluster',
          islandName: 'ClusterHealthIsland',
          fallbackHtml: '<p>Resolving cluster telemetry...</p>',
          resolve: async () => ({
            html: '<p style="color:#047857;font-weight:600">Island Hydrated: 24 Edge Workers Online · 99.99% SLA</p>',
            props: { workers: 24 },
          }),
        },
      ],
    });

    const collected = await streamRes.collectText();
    setRawHtml(collected);
    setChunks(streamRes.getChunkTraces());
  };

  const fetchLiveServerStream = async () => {
    const res = await fetch('/api/valdevra/stream-demo');
    if (res.ok) {
      setLiveHtml(await res.text());
    }
  };

  useEffect(() => {
    void runStreamRender();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
            Streaming SSR, Async Islands &amp; Preload Hints
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Flush HTML shells immediately over <code className="font-mono text-xs">ReadableStream&lt;Uint8Array&gt;</code> and stream async island fragments inline.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void runStreamRender()}
            className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap dark:bg-blue-600"
          >
            Re-Stream Local SSR
          </button>
          <button
            type="button"
            onClick={() => void fetchLiveServerStream()}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Fetch /api/valdevra/stream-demo
          </button>
        </div>
      </div>

      {preloadHeader && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950">
          <span className="font-semibold text-slate-700 dark:text-slate-300">RFC 8288 Link Header (unsafe URLs filtered): </span>
          {preloadHeader}
        </div>
      )}

      {chunks.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <th className="px-3 py-2">Chunk Phase</th>
                <th className="px-3 py-2 text-right">Offset (ms)</th>
                <th className="px-3 py-2 text-right">Bytes</th>
                <th className="px-3 py-2">Wire Preview</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {chunks.map((c, idx) => (
                <tr key={`${c.phase}-${idx}`}>
                  <td className="px-3 py-2 font-mono font-semibold">{c.phase}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{c.elapsedMs}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{c.bytes}</td>
                  <td className="px-3 py-2 font-mono text-slate-500 break-all">{c.preview}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Sandboxed Stream Preview
          </span>
          <iframe
            title="Streaming SSR Sandboxed Preview"
            srcDoc={toSafePreviewHtml(liveHtml || rawHtml)}
            sandbox=""
            className="h-52 w-full rounded-lg border border-slate-200 bg-white dark:border-slate-800"
          />
        </div>
        <div className="space-y-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Raw Chunked Wire HTML
          </span>
          <pre className="h-52 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
            {liveHtml || rawHtml}
          </pre>
        </div>
      </div>
    </div>
  );
}

export function CodegenWorkbench() {
  const [mode, setMode] = useState<'resource' | 'plugin'>('resource');
  const [resourceName, setResourceName] = useState('Invoice');
  const [authRequired, setAuthRequired] = useState(true);
  const [pluginId, setPluginId] = useState('rate-quota');
  const [files, setFiles] = useState<GeneratedScaffoldFile[]>(() =>
    generateResourceScaffold({
      resourceName: 'Invoice',
      authRequired: true,
      fields: [
        { name: 'customerEmail', type: 'string', min: 5 },
        { name: 'amountCents', type: 'number', min: 100 },
        { name: 'status', type: 'enum', enumValues: ['draft', 'paid', 'void'] },
      ],
    })
  );
  const [selectedPath, setSelectedPath] = useState(files[0]?.path ?? '');

  const regenerate = (nextMode: 'resource' | 'plugin', name: string, auth: boolean, pId: string) => {
    const generated =
      nextMode === 'plugin'
        ? generatePluginScaffold({
            pluginId: pId.trim() || 'custom-plugin',
            name: (pId.trim() || 'Custom Plugin')
              .split(/[-_]/)
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(' '),
            permissions: ['telemetry:read'],
            extensionPointId: 'vwf:middleware',
          })
        : generateResourceScaffold({
            resourceName: name.trim() || 'Resource',
            authRequired: auth,
            fields: [
              { name: 'title', type: 'string', min: 2 },
              { name: 'priority', type: 'number', min: 1, max: 10 },
              { name: 'status', type: 'enum', enumValues: ['active', 'archived'] },
            ],
          });
    setFiles(generated);
    setSelectedPath(generated[0]?.path ?? '');
  };

  const active = files.find((f) => f.path === selectedPath) ?? files[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
            CLI Resource &amp; Plugin SDK Scaffolder
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Generates strict TypeScript resource schemas, repositories, REST endpoints, or @valdevra/core SDK plugins with native Node tests.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 p-1 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('resource');
              regenerate('resource', resourceName, authRequired, pluginId);
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              mode === 'resource'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Resource CRUD
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('plugin');
              regenerate('plugin', resourceName, authRequired, pluginId);
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              mode === 'plugin'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Plugin SDK
          </button>
        </div>
      </div>

      {mode === 'resource' ? (
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="codegen-resource-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Resource Name
            </label>
            <input
              id="codegen-resource-name"
              type="text"
              value={resourceName}
              onChange={(e) => {
                setResourceName(e.target.value);
                regenerate('resource', e.target.value, authRequired, pluginId);
              }}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 pb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={authRequired}
              onChange={(e) => {
                setAuthRequired(e.target.checked);
                regenerate('resource', resourceName, e.target.checked, pluginId);
              }}
              className="accent-blue-700"
            />
            <span>Require Auth on Endpoints</span>
          </label>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="codegen-plugin-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Plugin ID (@valdevra/core SDK)
            </label>
            <input
              id="codegen-plugin-id"
              type="text"
              value={pluginId}
              onChange={(e) => {
                setPluginId(e.target.value);
                regenerate('plugin', resourceName, authRequired, e.target.value);
              }}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-slate-200 md:grid-cols-12 dark:border-slate-800">
        <div className="border-b border-slate-200 p-3 md:col-span-4 md:border-r md:border-b-0 dark:border-slate-800">
          <ul className="space-y-1">
            {files.map((f) => (
              <li key={f.path}>
                <button
                  type="button"
                  onClick={() => setSelectedPath(f.path)}
                  className={`w-full rounded px-2.5 py-2 text-left font-mono text-xs ${
                    active?.path === f.path
                      ? 'bg-blue-50 font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {f.path}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-slate-950 p-4 text-slate-100 md:col-span-8">
          <pre className="max-h-80 overflow-auto font-mono text-xs leading-relaxed">
            <code>{active?.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}

export function MultiTenancyCloudWorkbench() {
  const [registry] = useState(() =>
    createTenantRegistry([
      {
        id: 'tnt_acme',
        slug: 'acme-cloud',
        name: 'Acme Cloud Corp',
        plan: 'enterprise',
        isolationMode: 'shared-row',
        quotas: { maxRequestsPerMinute: 1200, maxStorageBytes: 100 * 1024 * 1024 },
      },
      {
        id: 'tnt_suspended_co',
        slug: 'suspended-co',
        name: 'Suspended Trial Org',
        status: 'suspended',
        plan: 'free',
        isolationMode: 'schema-prefix',
        quotas: { maxRequestsPerMinute: 60, maxStorageBytes: 1024 * 1024 },
      },
    ])
  );
  const [tenants, setTenants] = useState<TenantRecord[]>(() => registry.listTenants());
  const [probeTenant, setProbeTenant] = useState('acme-cloud');
  const [probeResult, setProbeResult] = useState<{
    status: number;
    sql: string;
    sqlParams: unknown[];
    s3PresignedUrl: string;
    scopedArtifactKey: string;
    body: unknown;
  } | null>(null);
  const [cloudProvider, setCloudProvider] = useState<'s3' | 'gcs'>('s3');
  const [deployPlatform, setDeployPlatform] = useState<DeployPlatform>('cloudflare-workers');
  const [deployPlan, setDeployPlan] = useState<DeploymentPlan>(() =>
    createDeploymentPlan({
      platform: 'cloudflare-workers',
      config: defineConfig({ appName: 'valdevra-tenant-edge', target: 'edge', port: 3000 }),
      region: 'iad',
    })
  );

  const runTenantIsolationProbe = async (targetSlug = probeTenant) => {
    const pipe = createPipeline().use(
      tenantMiddleware({
        registry,
        strategies: ['header', 'subdomain', 'path'],
        baseDomain: 'valdevra.dev',
      })
    );
    const res = await pipe.handle(
      {
        method: 'GET',
        path: '/api/invoices',
        headers: { 'x-tenant-id': targetSlug },
      },
      (ctx) => {
        ctx.res.body = {
          isolated: true,
          tenantId: ctx.state.tenantId,
          strategy: (ctx.state.tenantResolution as { strategy?: string } | undefined)?.strategy,
        };
      }
    );

    const activeId = (res.state.tenantId as string | undefined) ?? `tnt_${targetSlug.replace(/-/g, '_')}`;
    const compiled = compileSqlQuery<{ id: string; tenantId: string; total: number }>({
      table: 'invoices',
      where: scopeWhereByTenant(activeId, { total: { gte: 100 } }),
      dialect: 'postgres',
    });

    const artifactKey = scopeArtifactKeyForTenant(activeId, 'exports/monthly.json');
    const url =
      cloudProvider === 's3'
        ? await createAwsV4PresignedUrl({
            url: `https://valdevra-artifacts.s3.eu-west-2.amazonaws.com/${artifactKey}.v1`,
            region: 'eu-west-2',
            credentials: {
              accessKeyId: 'AKIAEXAMPLE123456',
              secretAccessKey: 'demo-signing-key-only',
            },
            expiresSeconds: 900,
          })
        : `https://storage.googleapis.com/storage/v1/b/valdevra-gcs-artifacts/o/${encodeURIComponent(
            `${artifactKey}.v1`
          )}?alt=media`;

    setTenants(registry.listTenants());
    setProbeResult({
      status: res.response.status,
      sql: compiled.sql,
      sqlParams: compiled.params,
      s3PresignedUrl: url,
      scopedArtifactKey: artifactKey,
      body: res.response.body,
    });
  };

  useEffect(() => {
    void runTenantIsolationProbe('acme-cloud');
  }, [cloudProvider]);

  const handlePlatformChange = (nextPlatform: DeployPlatform) => {
    setDeployPlatform(nextPlatform);
    const isNode = nextPlatform === 'fly-io' || nextPlatform === 'docker-node';
    setDeployPlan(
      createDeploymentPlan({
        platform: nextPlatform,
        config: defineConfig({
          appName: 'valdevra-tenant-edge',
          target: isNode ? 'node' : 'edge',
          port: 3000,
        }),
        region: 'iad',
      })
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
            Multi-Tenancy, Cloud Storage (S3 / GCS) &amp; Edge Deployers
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Resolve isolated tenant contexts, sign Web Crypto AWS SigV4 / GCS object URLs, and compile target-ready deployment manifests.
          </p>
        </div>
        <div className="inline-flex shrink-0 self-start rounded-lg border border-slate-200 p-1 dark:border-slate-800">
          {(['s3', 'gcs'] as const).map((provider) => (
            <button
              key={provider}
              type="button"
              onClick={() => setCloudProvider(provider)}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold uppercase ${
                cloudProvider === provider
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {provider === 's3' ? 'AWS S3 / R2' : 'Google GCS'}
            </button>
          ))}
        </div>
      </div>

      {/* Tenant Isolation Probe */}
      <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {tenants.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setProbeTenant(t.slug);
                  void runTenantIsolationProbe(t.slug);
                }}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  probeTenant === t.slug
                    ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {t.slug} ({t.status})
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void runTenantIsolationProbe(probeTenant)}
            className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap dark:bg-blue-600"
          >
            Run Isolation Probe
          </button>
        </div>

        {probeResult && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-100">
              <p className="text-slate-400">Middleware Status: HTTP {probeResult.status}</p>
              <p className="mt-1 text-emerald-400 break-all">{probeResult.sql}</p>
              <p className="mt-1 text-slate-400">Params: {JSON.stringify(probeResult.sqlParams)}</p>
              <pre className="mt-2 overflow-auto text-slate-200">{JSON.stringify(probeResult.body, null, 2)}</pre>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Scoped Artifact Key: {probeResult.scopedArtifactKey}
              </p>
              <p className="mt-2 text-slate-500 dark:text-slate-400">
                {cloudProvider === 's3' ? 'Web Crypto AWS SigV4 Presigned URL:' : 'Google Cloud Storage Object Endpoint:'}
              </p>
              <p className="mt-1 break-all text-blue-700 dark:text-blue-400">
                {probeResult.s3PresignedUrl}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Edge Platform Deployer Preview */}
      <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Edge &amp; Cloud Platform CLI Deployer
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              CLI:{' '}<code className="font-mono">npx valdevra deploy {deployPlatform} --write</code>
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                'cloudflare-workers',
                'vercel-edge',
                'deno-deploy',
                'fly-io',
                'docker-node',
              ] as DeployPlatform[]
            ).map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => handlePlatformChange(plat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  deployPlatform === plat
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {plat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {deployPlan.files.map((file) => (
            <div key={file.path} className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                {file.path}
              </div>
              <pre className="max-h-52 overflow-auto bg-slate-950 p-3 font-mono text-xs text-slate-200">
                <code>{file.content}</code>
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const GQL_PRESETS: Record<string, { label: string; query: string }> = {
  projects: {
    label: 'Projects + DataLoader',
    query: `query WorkspaceTopology {
  runtimeStats {
    release
    phase
    projectsCount
    tenantsCount
  }
  projects(limit: 4) {
    id
    name
    target
    region
    ownerTenant {
      slug
      plan
    }
  }
}`,
  },
  introspection: {
    label: 'Introspection (__schema)',
    query: `query SchemaTypes {
  __schema {
    queryType {
      name
    }
    types {
      name
      kind
    }
  }
}`,
  },
  mutation: {
    label: 'Register Project (Mutation)',
    query: `mutation CreateEdgeGateway {
  registerProject(name: "valdevra-gql-mesh", target: "edge", region: "eu-west") {
    id
    name
    target
    region
  }
}`,
  },
};

function ClientMetricBadge({
  label,
  count,
  status,
}: {
  label: string;
  count: number;
  status: string;
}) {
  const [bumps, setBumps] = useState(0);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 dark:border-blue-900/60 dark:bg-blue-950/30">
      <div>
        <p className="text-xs font-semibold text-blue-950 dark:text-blue-100">{label}</p>
        <p className="font-mono text-xs text-blue-800 dark:text-blue-300">
          status={status} · events={count + bumps}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setBumps((b) => b + 1)}
        className="whitespace-nowrap rounded-md bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800"
      >
        Client Hydrate (+1)
      </button>
    </div>
  );
}

export function GraphqlRscWorkbench() {
  const [activeTab, setActiveTab] = useState<'graphql' | 'rsc'>('graphql');
  const [presetKey, setPresetKey] = useState<string>('projects');
  const [queryText, setQueryText] = useState<string>(GQL_PRESETS.projects.query);
  const [gqlOutput, setGqlOutput] = useState<string>('');
  const [gqlSdl, setGqlSdl] = useState<string>('');
  const [showSdl, setShowSdl] = useState<boolean>(false);
  const [runningGql, setRunningGql] = useState<boolean>(false);

  const [flightText, setFlightText] = useState<string>('');
  const [decodedRsc, setDecodedRsc] = useState<DecodedRscPayload | null>(null);
  const [actionResult, setActionResult] = useState<string>('');
  const [streamingRsc, setStreamingRsc] = useState<boolean>(false);

  const runGraphqlQuery = async (overrideQuery?: string) => {
    const src = overrideQuery ?? queryText;
    setRunningGql(true);
    try {
      const res = await fetch('/api/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: src }),
      });
      if (res.ok) {
        const json = await res.json();
        setGqlOutput(JSON.stringify(json, null, 2));
        setRunningGql(false);
        return;
      }
    } catch {
      // Fallback to zero-dep client-side GraphQL executor if server is offline
    }

    const fallbackLoader = createDataLoader(async (keys: readonly string[]) =>
      keys.map((slug) => ({ id: `tnt_${slug}`, slug, name: slug, plan: 'pro', status: 'active' }))
    );
    const localSchema = defineGraphqlSchema({
      types: {
        Tenant: {
          name: 'Tenant',
          fields: {
            id: { type: 'ID!' },
            slug: { type: 'String!' },
            plan: { type: 'String!' },
          },
        },
        Project: {
          name: 'Project',
          fields: {
            id: { type: 'ID!' },
            name: { type: 'String!' },
            target: { type: 'String!' },
            region: { type: 'String!' },
            ownerTenant: {
              type: 'Tenant',
              resolve: (p: { region: string }) =>
                fallbackLoader.load(p.region === 'us-east' ? 'northstar-edge' : 'acme-cloud'),
            },
          },
        },
        RuntimeStats: {
          name: 'RuntimeStats',
          fields: {
            release: { type: 'String!' },
            phase: { type: 'String!' },
            projectsCount: { type: 'Int!' },
            tenantsCount: { type: 'Int!' },
          },
        },
      },
      query: {
        runtimeStats: graphqlQuery({
          type: 'RuntimeStats!',
          resolve: () => ({ release: '1.0.0', phase: 'ready', projectsCount: 1, tenantsCount: 2 }),
        }),
        projects: graphqlQuery({
          type: '[Project!]!',
          resolve: () => [
            { id: 'prj_core_01', name: 'valdevra-edge-gateway', target: 'edge', region: 'eu-west' },
          ],
        }),
      },
    });
    const out = await executeGraphql({ schema: localSchema, source: src });
    setGqlSdl(localSchema.printSdl());
    setGqlOutput(JSON.stringify({ ...out, extensions: { ...out.extensions, dataLoader: fallbackLoader.getStats() } }, null, 2));
    setRunningGql(false);
  };

  const loadSdl = async () => {
    try {
      const res = await fetch('/api/graphql/sdl');
      if (res.ok) {
        setGqlSdl(await res.text());
        return;
      }
    } catch {
      // Keep default SDL when offline
    }
  };

  const runFlightStream = async () => {
    setStreamingRsc(true);
    try {
      const res = await fetch('/api/valdevra/rsc/flight');
      if (res.ok && res.body) {
        const cloned = res.clone();
        const [decoded, raw] = await Promise.all([
          consumeRscFlightStream(res.body),
          cloned.text(),
        ]);
        setFlightText(raw.trim());
        setDecodedRsc(decoded);
        setStreamingRsc(false);
        return;
      }
    } catch {
      // Fallback to local Flight stream generator in browser/SSR environments
    }

    const BadgeRef = defineClientReference<{ label: string; count: number; status: string }>({
      id: 'valdevra.client.MetricBadge',
      name: 'MetricBadge',
    });
    const localFlight = renderRscFlightStream({
      root: () =>
        rscElement(
          'div',
          { className: 'space-y-3' },
          rscElement('strong', { className: 'text-sm text-slate-900' }, 'RSC Flight Root Shell'),
          rscSuspense({
            fallback: rscElement('p', null, 'Streaming...'),
            children: rscElement(
              async () =>
                rscElement(BadgeRef, {
                  label: 'Active Edge Runtime',
                  count: 3,
                  status: 'ready',
                }),
              null
            ),
          })
        ),
    });
    const text = await localFlight.collectText();
    setFlightText(text.trim());
    setDecodedRsc(decodeRscFlightText(text));
    setStreamingRsc(false);
  };

  const triggerRscServerAction = async () => {
    try {
      const res = await callRscAction({
        endpoint: '/api/valdevra/rsc/action',
        actionId: 'acknowledgeCluster',
        args: {
          operator: 'studio-operator',
          note: 'Verified Flight wire & Server Action roundtrip',
        },
      });
      setActionResult(JSON.stringify(res, null, 2));
    } catch (err) {
      setActionResult(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Action failed' }, null, 2));
    }
  };

  useEffect(() => {
    void runGraphqlQuery(GQL_PRESETS.projects.query);
    void loadSdl();
    void runFlightStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
            GraphQL API Engine &amp; React Server Components (Flight Wire)
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Execute schema-compiled GraphQL queries with DataLoader N+1 batching or stream chunked Flight wire frames with live Server Actions.
          </p>
        </div>
        <div className="inline-flex shrink-0 self-start rounded-lg border border-slate-200 p-1 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('graphql')}
            className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold ${
              activeTab === 'graphql'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            GraphQL Engine
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rsc')}
            className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold ${
              activeTab === 'rsc'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            RSC Flight Wire
          </button>
        </div>
      </div>

      {activeTab === 'graphql' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {Object.entries(GQL_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setPresetKey(key);
                    setQueryText(preset.query);
                    void runGraphqlQuery(preset.query);
                  }}
                  className={`whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium ${
                    presetKey === key
                      ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSdl((s) => !s)}
                className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                {showSdl ? 'Hide SDL' : 'Inspect SDL'}
              </button>
              <button
                type="button"
                onClick={() => void runGraphqlQuery()}
                disabled={runningGql}
                className="whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {runningGql ? 'Executing...' : 'Execute GraphQL'}
              </button>
            </div>
          </div>

          {showSdl && gqlSdl && (
            <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              <code>{gqlSdl}</code>
            </pre>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="valdevra-gql-editor"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                GraphQL Operation (POST /api/graphql)
              </label>
              <textarea
                id="valdevra-gql-editor"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                rows={12}
                spellCheck={false}
                className="w-full rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Execution Response &amp; DataLoader Telemetry
              </span>
              <pre className="h-[268px] overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300 dark:border-slate-800">
                <code>{gqlOutput || 'Execute a GraphQL query to inspect response JSON.'}</code>
              </pre>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'rsc' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
              Endpoint: GET /api/valdevra/rsc/flight (text/x-component)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runFlightStream()}
                disabled={streamingRsc}
                className="whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {streamingRsc ? 'Streaming...' : 'Stream Flight Payload'}
              </button>
              <button
                type="button"
                onClick={() => void triggerRscServerAction()}
                className="whitespace-nowrap rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Invoke Server Action
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Raw Flight Wire Frames (M / S / J Chunks)
              </span>
              <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
                <code>{flightText || 'Streaming Flight wire frames...'}</code>
              </pre>
            </div>
            <div className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Reconstructed Client RSC Outlet (&lt;ValdevraRscOutlet /&gt;)
              </span>
              {decodedRsc ? (
                <ValdevraRscOutlet
                  payload={decodedRsc}
                  clientRegistry={{
                    'valdevra.client.MetricBadge': ClientMetricBadge,
                    MetricBadge: ClientMetricBadge,
                  }}
                />
              ) : (
                <p className="text-xs text-slate-500">Decoding Flight stream...</p>
              )}

              {actionResult && (
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  <code>{actionResult}</code>
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type NativePresetId = 'counter' | 'list' | 'boundary' | 'context';

const ThemeCtx = createComponentContext<{ badge: string }>({ badge: 'emerald' }, 'ThemeCtx');

const NativeBadgeCard = defineComponent<{ label: string }>(
  (props) => {
    const theme = useComponentContext(ThemeCtx);
    return h(
      'div',
      {
        className:
          'rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200',
      },
      `${props.label} · context=${theme.badge}`
    );
  },
  { name: 'NativeBadgeCard' }
);

export function NativeViewWorkbench() {
  const [preset, setPreset] = useState<NativePresetId>('counter');
  const [domStats, setDomStats] = useState({ nodesCreated: 0, reactiveUpdates: 0, activeDisposers: 0 });
  const [ssrPreview, setSsrPreview] = useState('');
  const [serverSnapshot, setServerSnapshot] = useState('');
  const sandboxRef = useRef<HTMLDivElement | null>(null);

  const loadServerNativeView = async () => {
    try {
      const res = await fetch('/api/valdevra/native-view?format=json', {
        headers: { accept: 'application/json' },
      });
      if (res.ok) {
        const json = await res.json();
        setServerSnapshot(JSON.stringify(json, null, 2));
        return;
      }
    } catch {
      // Fallback below during unit SSR
    }
    const local = renderViewToString(
      h('section', { 'data-engine': 'valdevra-native-view' }, h('h2', null, 'Native SSR Snapshot'))
    );
    setServerSnapshot(JSON.stringify({ framework: 'valdevra-native-view', reactDependency: false, ...local }, null, 2));
  };

  useEffect(() => {
    void loadServerNativeView();
  }, []);

  useEffect(() => {
    const host = sandboxRef.current;
    if (!host) return;

    const count = signal(1);
    const items = signal<string[]>(['edge-router', 'signal-dom']);
    const shouldFail = signal(false);

    const buildTree = () => {
      if (preset === 'counter') {
        const IslandCounter = defineComponent<{ initial: number }>(
          (props) =>
            h(
              'div',
              { className: 'space-y-3' },
              h('p', { className: 'text-sm font-semibold text-slate-900 dark:text-slate-100' }, () => `Signal Counter: ${count.get()} (O(1) TextNode mutation)`),
              h(
                'div',
                { className: 'flex flex-wrap gap-2' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800',
                    onClick: () => count.set((n) => n + 1),
                  },
                  'Increment Signal (+1)'
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200',
                    onClick: () => count.set(props.initial),
                  },
                  'Reset'
                )
              )
            ),
          { name: 'IslandCounter', island: true }
        );
        return h(IslandCounter, { initial: 1 });
      }

      if (preset === 'list') {
        return h(
          'div',
          { className: 'space-y-3' },
          h(
            'div',
            { className: 'flex items-center justify-between gap-2' },
            h('span', { className: 'text-xs font-semibold text-slate-800 dark:text-slate-200' }, () => `Active Nodes: ${items.get().length}`),
            h(
              'button',
              {
                type: 'button',
                className: 'rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800',
                onClick: () => items.set((arr) => [...arr, `worker-0${arr.length + 1}`]),
              },
              'Add Keyed Node'
            )
          ),
          h(
            'ul',
            { className: 'space-y-1.5 text-xs font-mono text-slate-700 dark:text-slate-300' },
            h(For<string>, {
              each: () => items.get(),
              keyFn: (item) => item,
              children: (item, idx) =>
                h('li', { className: 'rounded border border-slate-200 px-2.5 py-1.5 dark:border-slate-800' }, `#${idx + 1} ${item}`),
            })
          )
        );
      }

      if (preset === 'boundary') {
        const RiskyWidget = defineComponent(
          () => {
            if (shouldFail.get()) {
              throw new Error('Simulated native component fault');
            }
            return h('p', { className: 'text-xs text-emerald-700 dark:text-emerald-400' }, 'Healthy native subtree rendering normally.');
          },
          { name: 'RiskyWidget' }
        );
        return h(
          'div',
          { className: 'space-y-3' },
          h(
            'button',
            {
              type: 'button',
              className: 'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200',
              onClick: () => shouldFail.set((f) => !f),
            },
            'Toggle Render Error'
          ),
          () => {
            shouldFail.get();
            return h(ErrorBoundary, {
              fallback: (err) =>
                h(
                  'div',
                  { className: 'rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800' },
                  `ErrorBoundary recovered: ${err.message}`
                ),
              children: h(RiskyWidget, null),
            });
          }
        );
      }

      const ContextProviderDemo = defineComponent(
        () => {
          provideContext(ThemeCtx, { badge: 'native-edge-pro' });
          return h(
            'div',
            { className: 'space-y-2' },
            h(Show, {
              when: true,
              children: h(NativeBadgeCard, { label: 'Scoped Context & Show' }),
            })
          );
        },
        { name: 'ContextProviderDemo' }
      );
      return h(ContextProviderDemo, null);
    };

    const tree = buildTree();
    const ssr = renderViewToString(tree);
    setSsrPreview(ssr.html);

    const handle = mountView(host as any, tree);
    setDomStats(handle.getStats());

    const timer = window.setInterval(() => {
      setDomStats(handle.getStats());
    }, 120);

    return () => {
      window.clearInterval(timer);
      handle.unmount();
    };
  }, [preset]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
            Valdevra Native Component &amp; Independent Rendering Engine
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Mounts signal-driven components directly onto DOM nodes with zero React VDOM overhead, plus independent SSR HTML generation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadServerNativeView()}
          className="whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
        >
          Fetch Server SSR
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['counter', 'Counter Island (O(1))'],
            ['list', 'Keyed List (<For>)'],
            ['boundary', 'ErrorBoundary Recovery'],
            ['context', 'Context & Show'],
          ] as Array<[NativePresetId, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPreset(id)}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              preset === id
                ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Live Native DOM Mount (mountView)
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              nodes={domStats.nodesCreated} · updates={domStats.reactiveUpdates}
            </span>
          </div>
          <div
            ref={sandboxRef}
            data-native-sandbox="true"
            className="min-h-[112px] rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
          />
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Client SSR Snapshot (renderViewToString)
            </span>
            <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-slate-950 p-2.5 font-mono text-xs text-emerald-300 dark:border-slate-800">
              <code>{ssrPreview || 'Rendering...'}</code>
            </pre>
          </div>
        </div>

        <div className="min-w-0 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Live Node Server SSR (GET /api/valdevra/native-view)
          </span>
          <pre className="h-[268px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
            <code>{serverSnapshot || 'Fetching /api/valdevra/native-view...'}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}

const DEFAULT_FILE_ROUTES = [
  'src/routes/(marketing)/_layout.ts',
  'src/routes/(marketing)/overview.ts',
  'src/routes/(marketing)/releases/[[version]].ts',
  'src/routes/(auth)/_layout.ts',
  'src/routes/(auth)/settings/[section].ts',
  'src/routes/docs/[...slug].ts',
  'src/routes/_error.ts',
  'src/routes/_404.ts',
].join('\n');

interface LiveIsrResponsePayload {
  cacheStatus: string;
  path: string;
  ageSeconds: number;
  generationCount: number;
  etag: string | null;
  tags: string[];
  revalidationScheduled: boolean;
  stats: {
    cachedPages: number;
    hits: number;
    staleHits: number;
    misses: number;
    bypasses: number;
    revalidationsCompleted: number;
    inFlightRevalidations: number;
    onDemandInvalidations: number;
  };
  manifest: StaticBuildManifest;
  cachedEntries: Array<{
    path: string;
    mode: string;
    etag: string;
    tags: string[];
    generatedAt: string;
    generationCount: number;
    ageSeconds: number;
    revalidateSeconds: number | null;
    staleWhileRevalidateSeconds: number;
    byteSize: number;
  }>;
  htmlPreview: string;
}

export function LayoutsSsgWorkbench() {
  const [activeTab, setActiveTab] = useState<'routing' | 'isr'>('routing');
  const [fileInput, setFileInput] = useState(DEFAULT_FILE_ROUTES);
  const [compiledRoutes, setCompiledRoutes] = useState<FileRouteEntry[]>(() =>
    compileFileRoutes(DEFAULT_FILE_ROUTES.split('\n'))
  );
  const [compileSource, setCompileSource] = useState<'local' | 'server'>('local');

  const releaseStarsRef = useRef(12);
  const routerRef = useRef<ReturnType<typeof createRouter> | null>(null);
  if (!routerRef.current) {
    routerRef.current = createRouter([
      defineRoute({
        path: '/(marketing)',
        name: 'marketing-layout',
        layout: true,
        meta: { section: 'marketing', cacheControl: 'public, s-maxage=60' },
        loader: async () => ({ navBrand: 'Valdevra Cloud', stars: releaseStarsRef.current }),
        renderLayout: ({ data, childrenHtml }) =>
          `<div data-layout="marketing" data-stars="${escapeHtml(String((data as { stars: number }).stars))}">${childrenHtml}</div>`,
        children: [
          defineRoute({
            path: '/overview',
            name: 'marketing-overview',
            meta: { title: 'Framework Overview' },
            loader: async () => ({ headline: 'Zero-config edge & Node runtime' }),
            renderPage: ({ data }) =>
              `<main><h1>${escapeHtml((data as { headline: string }).headline)}</h1></main>`,
          }),
          defineRoute({
            path: '/releases/:version?',
            name: 'marketing-releases',
            meta: { title: 'Release Notes' },
            actionSchema: v.object({ delta: v.number().int().min(1).max(10) }),
            loader: async ({ params }) => ({
              version: params.version ?? 'latest',
              stars: releaseStarsRef.current,
            }),
            action: async ({ payload }) => {
              releaseStarsRef.current += payload.delta;
              return { updatedStars: releaseStarsRef.current };
            },
            renderPage: ({ data }) => {
              const d = data as { version: string; stars: number };
              return `<article><h1>Release ${escapeHtml(d.version)}</h1><p>Stars: ${d.stars}</p></article>`;
            },
          }),
        ],
      }),
      defineRoute({
        path: '/(auth)',
        name: 'auth-layout',
        layout: true,
        guard: () => ({ allow: true }),
        loader: async () => ({ workspace: 'Acme Platform' }),
        renderLayout: ({ data, childrenHtml }) =>
          `<section data-layout="auth" data-workspace="${escapeHtml((data as { workspace: string }).workspace)}">${childrenHtml}</section>`,
        children: [
          defineRoute({
            path: '/settings/:section',
            name: 'auth-settings',
            meta: { title: 'Workspace Settings', auth: true },
            paramsSchema: v.object({ section: v.string().min(2) }),
            loader: async ({ params }) => ({ section: params.section }),
            renderPage: ({ data }) =>
              `<main><h1>Settings: ${escapeHtml((data as { section: string }).section)}</h1></main>`,
          }),
        ],
      }),
      defineRoute({
        path: '/docs/*slug',
        name: 'docs-catchall',
        meta: { title: 'Documentation' },
        loader: async ({ params }) => ({ slug: params.slug || 'index' }),
        renderPage: ({ data }) =>
          `<article><h1>Docs/${escapeHtml((data as { slug: string }).slug)}</h1></article>`,
      }),
      defineRoute({
        path: '*',
        name: 'global-404',
        isNotFound: true,
        meta: { title: '404 Not Found' },
        renderPage: ({ path }) => `<main><h1>404: ${escapeHtml(path)}</h1></main>`,
      }),
    ]);
  }

  const [routerState, setRouterState] = useState<RouterState>(() => routerRef.current!.current.peek());
  const [prefetchStats, setPrefetchStats] = useState(() => routerRef.current!.getPrefetchStats());
  const [lastActionMsg, setLastActionMsg] = useState<string>('No route action submitted yet');

  const [isrTargetPath, setIsrTargetPath] = useState<string>('/releases/2.4.0');
  const [isrPayload, setIsrPayload] = useState<LiveIsrResponsePayload | null>(null);
  const [isrBusy, setIsrBusy] = useState<boolean>(false);
  const [isrStatusMsg, setIsrStatusMsg] = useState<string>('');
  const [localBuildManifest, setLocalBuildManifest] = useState<StaticBuildManifest | null>(null);

  useEffect(() => {
    let active = true;
    void routerRef.current!.navigate('/releases/2.4.0').then((state) => {
      if (active) {
        setRouterState(state);
        setPrefetchStats(routerRef.current!.getPrefetchStats());
      }
    });

    const sampleStatic = [
      defineStaticRoute({
        path: '/(marketing)/overview',
        mode: 'ssg',
        title: 'Valdevra Static Overview',
        render: () => h('section', null, h('h1', null, 'Valdevra SSG Overview')),
      }),
      defineStaticRoute({
        path: '/releases/:version?',
        mode: 'isr',
        revalidateSeconds: 15,
        tags: ['releases'],
        getStaticPaths: () => [{ version: '2.4.0' }, {}],
        title: (_d, ctx) => `Release ${ctx.params.version ?? 'latest'}`,
        render: (_d, ctx) => h('article', null, h('h1', null, `Release ${ctx.params.version ?? 'latest'}`)),
      }),
    ];
    void buildStaticSite({ routes: sampleStatic }).then((res) => {
      if (active) setLocalBuildManifest(res.manifest);
    });

    return () => {
      active = false;
    };
  }, []);

  async function handleCompileFiles() {
    const files = fileInput
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (files.length === 0) return;
    try {
      const res = await fetch('/api/valdevra/routing/compile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ files, rootPrefix: 'src/routes' }),
      });
      if (res.ok) {
        const json = (await res.json()) as { routes: FileRouteEntry[] };
        setCompiledRoutes(json.routes);
        setCompileSource('server');
        return;
      }
    } catch {
      // Fallback cleanly when running outside live Node dev server (e.g. SSR unit tests)
    }
    setCompiledRoutes(compileFileRoutes(files, 'src/routes'));
    setCompileSource('local');
  }

  async function handleNavigate(target: string) {
    const state = await routerRef.current!.navigate(target);
    setRouterState(state);
    setPrefetchStats(routerRef.current!.getPrefetchStats());
  }

  async function handlePrefetch(target: string) {
    await routerRef.current!.prefetch(target, { ttlMs: 15000 });
    setPrefetchStats(routerRef.current!.getPrefetchStats());
    setLastActionMsg(`Prefetched ${target} into router loader cache`);
  }

  async function handleSubmitAction() {
    const res = await routerRef.current!.submitAction<{ updatedStars: number }>(
      '/releases/2.4.0',
      { delta: 1 }
    );
    if (res.ok && res.revalidated) {
      setRouterState(res.revalidated);
      setPrefetchStats(routerRef.current!.getPrefetchStats());
      setLastActionMsg(`Action succeeded (updatedStars=${res.data?.updatedStars}); active route revalidated`);
    } else {
      setLastActionMsg(res.error ?? 'Action failed');
    }
  }

  async function fetchLiveIsr(pathToFetch: string) {
    setIsrBusy(true);
    setIsrStatusMsg('');
    try {
      const res = await fetch(`/api/valdevra/isr-demo?path=${encodeURIComponent(pathToFetch)}&format=json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as LiveIsrResponsePayload;
      setIsrPayload(json);
      setIsrStatusMsg(`GET ${json.path} -> ${json.cacheStatus} (gen #${json.generationCount})`);
    } catch (err) {
      setIsrStatusMsg(err instanceof Error ? err.message : 'ISR request failed');
    } finally {
      setIsrBusy(false);
    }
  }

  async function triggerRevalidate(immediate: boolean) {
    setIsrBusy(true);
    setIsrStatusMsg('');
    try {
      const body = isrTargetPath.startsWith('/releases')
        ? { tag: 'releases', immediate }
        : { path: isrTargetPath, immediate };
      const res = await fetch('/api/valdevra/isr/revalidate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchLiveIsr(isrTargetPath);
      setIsrStatusMsg(
        immediate
          ? `Revalidated and rebuilt ${isrTargetPath} immediately`
          : `Invalidated cache for ${isrTargetPath} (next request regenerates on demand)`
      );
    } catch (err) {
      setIsrStatusMsg(err instanceof Error ? err.message : 'Revalidation failed');
      setIsrBusy(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'isr' && !isrPayload && typeof window !== 'undefined') {
      void fetchLiveIsr(isrTargetPath);
    }
  }, [activeTab]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
            Nested Layouts, Route Groups, Actions &amp; SSG/ISR Engine
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Compile file-based route conventions with transparent (group) segments, execute route mutations with loader revalidation, and inspect live Node.js SSG/ISR caching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('routing')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${
              activeTab === 'routing'
                ? 'bg-blue-700 text-white'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Layouts, Groups &amp; Actions
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('isr')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${
              activeTab === 'isr'
                ? 'bg-blue-700 text-white'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            SSG Build &amp; Live ISR Cache
          </button>
        </div>
      </div>

      {activeTab === 'routing' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="vwf-file-routes" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  File-Based Routes Source ({compileSource === 'server' ? 'Node Compiled' : 'Local Compiler'})
                </label>
                <button
                  type="button"
                  onClick={() => void handleCompileFiles()}
                  className="whitespace-nowrap rounded-md bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Compile File Routes
                </button>
              </div>
              <textarea
                id="vwf-file-routes"
                value={fileInput}
                onChange={(e) => setFileInput(e.target.value)}
                rows={8}
                className="w-full rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none dark:border-slate-800"
              />

              <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <th className="px-3 py-2 whitespace-nowrap">Public Path</th>
                      <th className="px-3 py-2 whitespace-nowrap">Groups</th>
                      <th className="px-3 py-2 whitespace-nowrap">Kind</th>
                      <th className="px-3 py-2 text-right whitespace-nowrap">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {compiledRoutes.map((entry) => (
                      <tr key={entry.file}>
                        <td className="px-3 py-2 font-mono text-slate-900 dark:text-slate-100">
                          {entry.publicPattern}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400">
                          {entry.groups.length > 0 ? entry.groups.join(', ') : '-'}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap dark:text-slate-400">
                          {entry.isLayout
                            ? 'layout'
                            : entry.isErrorBoundary
                              ? 'error'
                              : entry.isNotFound
                                ? 'not-found'
                                : 'page'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {entry.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Interactive Nested Layout, Prefetch &amp; Action Runner
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  cache={prefetchStats.cachedEntries} · hits={prefetchStats.hits}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  '/overview',
                  '/releases',
                  buildHref('/releases/:version?', { version: '2.4.0' }),
                  '/settings/security',
                  '/docs/guides/isr',
                  '/unknown-route',
                ].map((target) => (
                  <button
                    key={target}
                    type="button"
                    onClick={() => void handleNavigate(target)}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 font-mono text-xs ${
                      routerState.path === target
                        ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {target}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handlePrefetch('/overview')}
                  className="whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Prefetch /overview
                </button>
                <button
                  type="button"
                  onClick={() => void handleSubmitAction()}
                  className="whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950"
                >
                  Submit Route Action (+1 Star)
                </button>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400">{lastActionMsg}</p>

              <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-md border border-slate-200 bg-slate-50 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950">
                <div className="p-3">
                  <p className="text-slate-500">Matched Status &amp; Groups</p>
                  <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {routerState.status} · {(routerState.groups ?? []).join('/') || 'root'}
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-slate-500">Nested Layouts Active</p>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {(routerState.layouts ?? []).map((l) => l.name ?? l.path).join(' -> ') || 'none'}
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Composed Nested Layout HTML Output
                </span>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300 dark:border-slate-800">
                  <code>{routerState.renderedHtml ?? JSON.stringify(routerState.data, null, 2)}</code>
                </pre>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center gap-2">
              {['/overview', '/releases/2.4.0', '/releases/canary', '/releases'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setIsrTargetPath(p);
                    void fetchLiveIsr(p);
                  }}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 font-mono text-xs ${
                    isrTargetPath === p
                      ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isrBusy}
                onClick={() => void fetchLiveIsr(isrTargetPath)}
                className="whitespace-nowrap rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                Request Live Route
              </button>
              <button
                type="button"
                disabled={isrBusy}
                onClick={() => void triggerRevalidate(true)}
                className="whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                On-Demand Revalidate
              </button>
            </div>
          </div>

          {isrStatusMsg && (
            <p className="font-mono text-xs text-blue-700 dark:text-blue-400">{isrStatusMsg}</p>
          )}

          {isrPayload && (
            <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              <div className="p-4">
                <p className="text-xs text-slate-500">X-Valdevra-Cache</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-950 dark:text-slate-50">
                  {isrPayload.cacheStatus}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Generation Count</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                  #{isrPayload.generationCount}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Cache Hits / Misses</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                  {isrPayload.stats.hits} / {isrPayload.stats.misses}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Revalidations</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                  {isrPayload.stats.onDemandInvalidations}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Static Build Manifest ({(isrPayload?.manifest ?? localBuildManifest)?.totalPages ?? 0} prerendered pages)
              </span>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <th className="px-3 py-2 whitespace-nowrap">Path</th>
                      <th className="px-3 py-2 whitespace-nowrap">Mode</th>
                      <th className="px-3 py-2 whitespace-nowrap">ETag</th>
                      <th className="px-3 py-2 text-right whitespace-nowrap">Bytes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {(isrPayload?.manifest.routes ?? localBuildManifest?.routes ?? []).map((r) => (
                      <tr key={r.path}>
                        <td className="px-3 py-2 font-mono text-slate-900 dark:text-slate-100">{r.path}</td>
                        <td className="px-3 py-2 font-mono uppercase text-slate-600 dark:text-slate-400">{r.mode}</td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400">{r.etag}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {r.byteSize} B
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Live Node Server Rendered Document ({isrPayload?.path ?? isrTargetPath})
              </span>
              <pre className="h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
                <code>{isrPayload?.htmlPreview ?? 'Click "Request Live Route" to inspect live Node.js ISR HTML...'}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface OnboardingMember {
  email: string;
  role: 'owner' | 'developer' | 'viewer';
}

interface OnboardingFormValues extends Record<string, unknown> {
  workspaceName: string;
  ownerEmail: string;
  target: 'edge' | 'node' | 'static';
  replicas: number;
  team: OnboardingMember[];
}

const ONBOARDING_CLIENT_SCHEMA = v.object({
  workspaceName: v.string().trim().min(3).max(48),
  ownerEmail: v.string().trim().email(),
  target: v.enum(['edge', 'node', 'static']),
  replicas: v.number().int().min(1).max(32),
});

const INITIAL_COMPILER_MODULES: ProjectModuleInput[] = [
  {
    file: 'src/main.ts',
    source: `import { WorkspaceView } from './View';\nexport const ttlMs = 1000 * 60;\nexport function boot() {\n  if (import.meta.env.SSR) {\n    return 'ssr-mode';\n  }\n  return [WorkspaceView, () => import('./ChartIsland')];\n}`,
  },
  {
    file: 'src/View.tsx',
    source: `import { h, signal } from '@valdevra/core';\nconst status = signal('Nominal');\nexport function WorkspaceView() {\n  return <vwf-template><section className="panel"><h2>Valdevra Workspace</h2><span>{status()}</span></section></vwf-template>;\n}`,
  },
  {
    file: 'src/actions.ts',
    source: `'use server';\nimport fs from 'node:fs';\nexport async function saveWorkspace(input: { id: string }) {\n  return { saved: true, pid: process.pid, id: input.id, hasFs: Boolean(fs) };\n}`,
  },
  {
    file: 'src/ChartIsland.tsx',
    source: `import { defineComponent, h } from '@valdevra/core';\nexport const ChartIsland = defineComponent(() => h('div', { className: 'chart' }, 'Edge Latency Histogram'), { name: 'ChartIsland', island: true });`,
  },
  {
    file: 'src/unusedHelper.ts',
    source: `export const deadHelperValue = 21 * 2;\nexport function deadFunction() { return 'unreachable'; }`,
  },
];

export function FormsCompilerWorkbench() {
  const [activeTab, setActiveTab] = useState<'forms' | 'compiler'>('forms');

  const formRef = useRef<ValdevraForm<OnboardingFormValues, Record<string, unknown>> | null>(null);
  if (!formRef.current) {
    formRef.current = createForm<OnboardingFormValues, Record<string, unknown>>({
      id: 'onboarding-studio',
      action: '/api/valdevra/forms/submit',
      method: 'POST',
      schema: ONBOARDING_CLIENT_SCHEMA,
      initialValues: {
        workspaceName: 'acme-edge',
        ownerEmail: 'ops@valdevra.dev',
        target: 'edge',
        replicas: 2,
        team: [
          { email: 'lead@valdevra.dev', role: 'owner' },
          { email: 'sre@valdevra.dev', role: 'developer' },
        ],
      },
      validate: (values) => {
        const errs: Record<string, string | undefined> = {};
        if (values.target === 'static' && Number(values.replicas) > 2) {
          errs.replicas = 'Static CDN deployments allow at most 2 edge PoP replicas.';
        }
        if (Array.isArray(values.team)) {
          values.team.forEach((m, idx) => {
            if (!m?.email || !String(m.email).includes('@')) {
              errs[`team.${idx}.email`] = 'Valid member email required.';
            }
          });
        }
        return errs;
      },
      asyncValidators: {
        workspaceName: {
          debounceMs: 90,
          validate: async (value, _vals, signalObj) => {
            await new Promise((resolve) => setTimeout(resolve, 40));
            if (signalObj.aborted) return null;
            const slug = String(value ?? '').trim().toLowerCase();
            if (slug === 'taken-org' || slug === 'admin' || slug === 'root') {
              return `Workspace slug "${slug}" is unavailable.`;
            }
            return null;
          },
        },
      },
      onSubmit: async (values, ctx) => {
        const attachments = ctx.files.attachments ?? [];
        const res = await fetch('/api/valdevra/forms/submit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...values,
            attachments,
          }),
        });
        const json = (await res.json()) as {
          ok: boolean;
          fieldErrors?: Record<string, string>;
          formError?: string;
          submissionId?: string;
          receipt?: unknown;
        };
        if (!res.ok || !json.ok) {
          if (json.fieldErrors) {
            for (const [field, msg] of Object.entries(json.fieldErrors)) {
              if (msg) ctx.setError(field, msg);
            }
          }
          if (json.formError) ctx.setFormError(json.formError);
          throw new Error(json.formError ?? 'Server form rejection');
        }
        return json;
      },
    });
  }

  const form = formRef.current;
  const [formSnap, setFormSnap] = useState<FormSnapshot<OnboardingFormValues, Record<string, unknown>>>(() =>
    form.snapshot()
  );
  const [serverReceipt, setServerReceipt] = useState<string>('Not submitted to Node server yet.');

  useEffect(() => {
    const unsub = form.subscribe((snap) => setFormSnap(snap));
    return () => {
      unsub();
    };
  }, [form]);

  const workspaceField = form.register('workspaceName', { required: true });
  const ownerEmailField = form.register('ownerEmail', { required: true });
  const targetField = form.register('target');
  const replicasField = form.register('replicas', {
    transform: (raw) => (raw === '' ? 0 : Number(raw)),
  });
  const attachmentsField = form.register('attachments', {
    fileRules: {
      accept: ['image/*', '.json', '.txt', '.md'],
      maxBytesPerFile: 512 * 1024,
      maxTotalBytes: 2 * 1024 * 1024,
      maxFiles: 5,
    },
  });
  const teamArray = form.fieldArray<OnboardingMember>('team');
  const teamEntries = formSnap.values.team ?? [];
  const attachedFiles = formSnap.files.attachments ?? [];

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    const res = await form.handleSubmit();
    if (res.ok) {
      const result = form.submitResult.get() as { submissionId?: string } | null;
      setServerReceipt(`Accepted by Node server (${result?.submissionId ?? 'ok'})`);
    } else {
      setServerReceipt(form.formError.get() ?? 'Validation blocked submission — inspect field errors.');
    }
  }

  const [compilerTarget, setCompilerTarget] = useState<CompilerTarget>('client');
  const [minifyOutput, setMinifyOutput] = useState(false);
  const [modules, setModules] = useState<ProjectModuleInput[]>(INITIAL_COMPILER_MODULES);
  const [selectedFile, setSelectedFile] = useState<string>('src/View.tsx');
  const [sourceCompileResult, setSourceCompileResult] = useState<CompileSourceResult>(() =>
    compileValdevraSource({
      file: INITIAL_COMPILER_MODULES[1].file,
      source: INITIAL_COMPILER_MODULES[1].source,
      target: 'client',
      minify: false,
    })
  );
  const [projectCompileResult, setProjectCompileResult] = useState<CompileProjectResult>(() =>
    compileValdevraProject({
      entry: 'src/main.ts',
      modules: INITIAL_COMPILER_MODULES,
      target: 'client',
      minify: false,
    })
  );
  const [compileSourceOrigin, setCompileSourceOrigin] = useState<'local' | 'server'>('local');
  const [compiling, setCompiling] = useState(false);

  const activeModule = modules.find((m) => m.file === selectedFile) ?? modules[0];

  function updateActiveModuleSource(nextSrc: string) {
    setModules((prev) =>
      prev.map((m) => (m.file === activeModule.file ? { ...m, source: nextSrc } : m))
    );
  }

  async function runCompilerPipeline(nextTarget = compilerTarget, nextMinify = minifyOutput) {
    setCompiling(true);
    const localSingle = compileValdevraSource({
      file: activeModule.file,
      source: activeModule.source,
      target: nextTarget,
      minify: nextMinify,
    });
    setSourceCompileResult(localSingle);

    try {
      const res = await fetch('/api/valdevra/compiler/compile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'project',
          entry: 'src/main.ts',
          modules,
          target: nextTarget,
          minify: nextMinify,
          sourceMaps: true,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          ok: boolean;
          manifest: CompileProjectResult['manifest'];
          assets: CompileProjectResult['assets'];
          cacheStats: CompileProjectResult['cacheStats'];
          durationMs: number;
        };
        if (json.ok && json.manifest) {
          setProjectCompileResult({
            manifest: json.manifest,
            assets: json.assets,
            cacheStats: json.cacheStats,
            durationMs: json.durationMs,
          });
          setCompileSourceOrigin('server');
          setCompiling(false);
          return;
        }
      }
    } catch {
      // Fall back locally in non-server environments (e.g., SSR unit tests)
    }

    setProjectCompileResult(
      compileValdevraProject({
        entry: 'src/main.ts',
        modules,
        target: nextTarget,
        minify: nextMinify,
      })
    );
    setCompileSourceOrigin('local');
    setCompiling(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
            Reactive Form Engine &amp; Standalone Compiler
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Signal-backed forms with async AbortController validation, field arrays, and native template/server-strip compilation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('forms')}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold ${
              activeTab === 'forms'
                ? 'bg-blue-700 text-white'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Reactive Forms Engine
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('compiler')}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold ${
              activeTab === 'compiler'
                ? 'bg-blue-700 text-white'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Compiler &amp; Bundle Pipeline
          </button>
        </div>
      </div>

      {activeTab === 'forms' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            <div className="p-4">
              <p className="text-xs text-slate-500">Validation Status</p>
              <p
                className={`mt-1 font-mono text-base font-bold ${
                  formSnap.isValid
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {formSnap.isValidating ? 'VALIDATING' : formSnap.isValid ? 'VALID' : 'INVALID'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Dirty State</p>
              <p className="mt-1 font-mono text-base font-bold text-slate-950 dark:text-slate-50">
                {formSnap.isDirty ? 'MODIFIED' : 'PRISTINE'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Collaborators</p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {teamEntries.length} members
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Submit Count</p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-slate-50">
                #{formSnap.submitCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={(e) => void handleFormSubmit(e)}
              action={form.formProps.action}
              method={form.formProps.method}
              className="space-y-4 rounded-lg border border-slate-200 p-4 lg:col-span-7 dark:border-slate-800"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={workspaceField.id}
                      className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      Workspace Slug (async check)
                    </label>
                    {workspaceField.isValidating() && (
                      <span className="font-mono text-xs text-blue-700 dark:text-blue-400">
                        Checking...
                      </span>
                    )}
                  </div>
                  <input
                    {...workspaceField.getA11yProps()}
                    type="text"
                    value={String(formSnap.values.workspaceName ?? '')}
                    onChange={(e) => workspaceField.onInput(e)}
                    onBlur={() => workspaceField.onBlur()}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {formSnap.fieldErrors.workspaceName && (
                    <p
                      id={workspaceField.errorId}
                      role="alert"
                      className="mt-1 text-xs text-red-600 dark:text-red-400"
                    >
                      {formSnap.fieldErrors.workspaceName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={ownerEmailField.id}
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Owner Email
                  </label>
                  <input
                    {...ownerEmailField.getA11yProps()}
                    type="email"
                    value={String(formSnap.values.ownerEmail ?? '')}
                    onChange={(e) => ownerEmailField.onInput(e)}
                    onBlur={() => ownerEmailField.onBlur()}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {formSnap.fieldErrors.ownerEmail && (
                    <p
                      id={ownerEmailField.errorId}
                      role="alert"
                      className="mt-1 text-xs text-red-600 dark:text-red-400"
                    >
                      {formSnap.fieldErrors.ownerEmail}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={targetField.id}
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Runtime Target
                  </label>
                  <select
                    {...targetField.getA11yProps()}
                    value={formSnap.values.target}
                    onChange={(e) => targetField.onChange(e)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="edge">edge</option>
                    <option value="node">node</option>
                    <option value="static">static (max 2 replicas)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={replicasField.id}
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    PoP Replicas
                  </label>
                  <input
                    {...replicasField.getA11yProps()}
                    type="number"
                    min={1}
                    max={32}
                    value={Number(formSnap.values.replicas ?? 1)}
                    onChange={(e) => replicasField.onInput(e)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {formSnap.fieldErrors.replicas && (
                    <p
                      id={replicasField.errorId}
                      role="alert"
                      className="mt-1 text-xs text-red-600 dark:text-red-400"
                    >
                      {formSnap.fieldErrors.replicas}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Field Array: Collaborators ({teamEntries.length})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        teamArray.append({
                          email: `member${teamEntries.length + 1}@valdevra.dev`,
                          role: 'developer',
                        })
                      }
                      className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Append Member
                    </button>
                    <button
                      type="button"
                      disabled={teamEntries.length < 2}
                      onClick={() => teamArray.swap(0, 1)}
                      className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Swap 0 &lt;-&gt; 1
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {teamArray.fields.get().map((item) => {
                    const emailPath = `team.${item.index}.email`;
                    const errMsg = formSnap.fieldErrors[emailPath];
                    return (
                      <div
                        key={item.key}
                        className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <span className="font-mono text-xs tabular-nums text-slate-500">
                          #{item.index}
                        </span>
                        <input
                          type="email"
                          aria-label={`Collaborator ${item.index + 1} email`}
                          value={item.value.email}
                          onChange={(e) => form.setValue(emailPath, e.target.value)}
                          className="min-w-[180px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <select
                          aria-label={`Collaborator ${item.index + 1} role`}
                          value={item.value.role}
                          onChange={(e) => form.setValue(`team.${item.index}.role`, e.target.value)}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          <option value="owner">owner</option>
                          <option value="developer">developer</option>
                          <option value="viewer">viewer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => teamArray.remove(item.index)}
                          className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-slate-700 dark:text-red-400"
                        >
                          Remove
                        </button>
                        {errMsg && (
                          <p className="w-full text-xs text-red-600 dark:text-red-400">{errMsg}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={attachmentsField.id}
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    File Metadata Validation (image/*, .json, max 512 KB)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        form.setFiles('attachments', [
                          { name: 'architecture-diagram.png', size: 24576, type: 'image/png' },
                        ])
                      }
                      className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Attach Valid PNG
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        form.setFiles('attachments', [
                          {
                            name: 'payload-overflow.exe',
                            size: 920 * 1024,
                            type: 'application/x-msdownload',
                          },
                        ])
                      }
                      className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Test Oversized EXE
                    </button>
                    <button
                      type="button"
                      onClick={() => form.setFiles('attachments', [])}
                      className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Clear Files
                    </button>
                  </div>
                </div>
                <input
                  id={attachmentsField.id}
                  name={attachmentsField.name}
                  type="file"
                  multiple
                  onChange={(e) => attachmentsField.onFileChange(e)}
                  className="block w-full text-xs text-slate-600 dark:text-slate-400"
                />
                {attachedFiles.length > 0 && (
                  <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    {attachedFiles
                      .map((f) => `${f.name} (${Math.round(f.size / 1024)} KB)`)
                      .join(', ')}
                  </p>
                )}
                {formSnap.fieldErrors.attachments && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {formSnap.fieldErrors.attachments}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={formSnap.isSubmitting}
                  className="whitespace-nowrap shrink-0 rounded-md bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {formSnap.isSubmitting ? 'Submitting...' : 'Submit to Node Server'}
                </button>
                <button
                  type="button"
                  onClick={() => void form.validateAll()}
                  className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Validate All Fields
                </button>
                <button
                  type="button"
                  onClick={() => {
                    form.reset();
                    setServerReceipt('Form reset to initial baseline.');
                  }}
                  className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Reset Form
                </button>
              </div>
              <p className="font-mono text-xs text-blue-700 dark:text-blue-400">{serverReceipt}</p>
            </form>

            <div className="space-y-3 lg:col-span-5">
              <div className="rounded-lg border border-slate-200 bg-slate-950 p-3 dark:border-slate-800">
                <p className="mb-2 text-xs font-semibold text-slate-300">
                  Live Reactive Form Snapshot &amp; ARIA Map
                </p>
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-emerald-300">
                  <code>
                    {JSON.stringify(
                      {
                        isValid: formSnap.isValid,
                        isDirty: formSnap.isDirty,
                        isValidating: formSnap.isValidating,
                        fieldErrors: formSnap.fieldErrors,
                        a11yWorkspace: workspaceField.getA11yProps(),
                        values: formSnap.values,
                        submitResult: formSnap.submitResult,
                      },
                      null,
                      2
                    )}
                  </code>
                </pre>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center gap-2">
              {(['client', 'server', 'edge'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setCompilerTarget(t);
                    void runCompilerPipeline(t, minifyOutput);
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 font-mono text-xs uppercase ${
                    compilerTarget === t
                      ? 'bg-blue-700 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const next = !minifyOutput;
                  setMinifyOutput(next);
                  void runCompilerPipeline(compilerTarget, next);
                }}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 font-mono text-xs ${
                  minifyOutput
                    ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Minify: {minifyOutput ? 'ON' : 'OFF'}
              </button>
            </div>

            <button
              type="button"
              disabled={compiling}
              onClick={() => void runCompilerPipeline()}
              className="whitespace-nowrap shrink-0 rounded-md bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {compiling ? 'Compiling...' : 'Compile & Build Manifest'}
            </button>
          </div>

          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            <div className="p-4">
              <p className="text-xs text-slate-500">Templates Compiled</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {sourceCompileResult.transforms.templatesCompiled}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Static h() Hoists</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {sourceCompileResult.transforms.hoistedNodes}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Server Strips ({compilerTarget})</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {sourceCompileResult.transforms.strippedServerBlocks}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Project DCE Savings</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {projectCompileResult.manifest.dceReport.savingsPct}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Project Modules ({modules.length})
                </span>
                <span className="font-mono text-xs text-slate-500">
                  Pipeline: {compileSourceOrigin === 'server' ? 'Node Server' : 'Core Browser'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {modules.map((m) => (
                  <button
                    key={m.file}
                    type="button"
                    onClick={() => {
                      setSelectedFile(m.file);
                      setSourceCompileResult(
                        compileValdevraSource({
                          file: m.file,
                          source: m.source,
                          target: compilerTarget,
                          minify: minifyOutput,
                        })
                      );
                    }}
                    className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 font-mono text-xs ${
                      activeModule.file === m.file
                        ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m.file}
                  </button>
                ))}
              </div>
              <textarea
                aria-label="Active compiler module source"
                value={activeModule.source}
                onChange={(e) => updateActiveModuleSource(e.target.value)}
                rows={9}
                className="w-full rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none dark:border-slate-800"
              />
              <p className="font-mono text-xs text-slate-500">
                VLQ SourceMap v3 mappings ({sourceCompileResult.sourceMap?.mappings.length ?? 0} chars):{' '}
                {sourceCompileResult.sourceMap?.mappings || '(disabled)'}
              </p>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Compiled ESM Output ({activeModule.file})
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {sourceCompileResult.metrics.compiledBytes} B / gzip ~
                  {sourceCompileResult.metrics.gzipEstimateBytes} B
                </span>
              </div>
              <pre className="h-56 overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300 dark:border-slate-800">
                <code>{sourceCompileResult.code}</code>
              </pre>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Eliminated Dead Modules:{' '}
                <code className="font-mono">
                  {projectCompileResult.manifest.dceReport.eliminatedModules.join(', ') || 'none'}
                </code>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <th className="px-3 py-2 whitespace-nowrap">Chunk File</th>
                  <th className="px-3 py-2 whitespace-nowrap">Kind</th>
                  <th className="px-3 py-2 whitespace-nowrap">Modules</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">Compiled</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">Gzip Est.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {projectCompileResult.manifest.chunks.map((chk) => (
                  <tr key={chk.fileName}>
                    <td className="px-3 py-2 font-mono text-slate-900 dark:text-slate-100">
                      {chk.fileName}
                    </td>
                    <td className="px-3 py-2 font-mono uppercase text-slate-600 dark:text-slate-400">
                      {chk.kind}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400">
                      {chk.modules.join(', ')}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {chk.compiledBytes} B
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {chk.gzipEstimateBytes} B
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}



