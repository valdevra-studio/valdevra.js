import { useEffect, useState } from 'react';
import {
  authenticateJwtOrApiKey,
  buildPreloadLinks,
  createApiKeyStore,
  createJwtManager,
  createMetricsRegistry,
  createMigrationRunner,
  createPipeline,
  createRepository,
  createTracer,
  createValdevraApp,
  defineExtensionPoint,
  definePolicy,
  defineTable,
  errorBoundary,
  generatePluginScaffold,
  generateResourceScaffold,
  renderStreamingSsr,
  requirePermission,
  tracingMiddleware,
  v,
  ValdevraHttpError,
  type ApiKeyPublicRecord,
  type GeneratedScaffoldFile,
  type LatencyHistogram,
  type SqlDialect,
  type StreamChunkTrace,
  type TraceRecord,
  type VwfDiagnosticsReport,
} from '../valdevra';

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
