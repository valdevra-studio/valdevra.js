import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import {
  createAuditLog,
  createCapabilityRegistry,
  defineCapability,
  v,
  type AuditEventRecord,
  type CapabilitySummary,
} from '../valdevra';

type RuntimeFilter = 'all' | 'capabilities' | 'modules' | 'routes' | 'audit';

interface RuntimeSnapshotResponse {
  framework?: string;
  release?: string;
  sdkVersion?: string;
  appName?: string;
  phase?: string;
  uptimeMs?: number;
  servicesCount?: number;
  modules?: Array<{
    id: string;
    version: string;
    dependencies: string[];
    status: string;
  }>;
  plugins?: Array<{
    id: string;
    name: string;
    version: string;
    requires: string[];
    permissions: string[];
    status: string;
  }>;
  capabilities?: Array<{
    id: string;
    version?: string;
    provider?: string;
  }>;
  typedCapabilities?: CapabilitySummary[];
  routes?: {
    pages?: Array<{ path: string; title: string }>;
    endpoints?: Array<{ id: string; method: string; path: string; authRequired?: boolean }>;
  };
  auditEvents?: AuditEventRecord[];
  auditIntegrity?: { valid: boolean; checkedCount: number; brokenAtSeq?: number };
  secretProviders?: string[];
}

interface ProbeState {
  status: 'idle' | 'running' | 'success' | 'error';
  source?: 'server' | 'local';
  capabilityId?: string;
  durationMs?: number;
  summary?: string;
  progressSteps?: string[];
  error?: string;
}

export function RuntimeInspectorPanel() {
  const [snapshot, setSnapshot] = useState<RuntimeSnapshotResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RuntimeFilter>('all');
  const [search, setSearch] = useState('');
  const [probe, setProbe] = useState<ProbeState>({ status: 'idle' });
  const [localAuditEvents, setLocalAuditEvents] = useState<AuditEventRecord[]>([]);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const runtimeRes = await fetch('/api/valdevra/runtime');
      if (!runtimeRes.ok) {
        throw new Error(`HTTP ${runtimeRes.status} from /api/valdevra/runtime`);
      }
      const runtimeData = (await runtimeRes.json()) as RuntimeSnapshotResponse;

      if (!runtimeData.routes) {
        try {
          const manifestRes = await fetch('/api/valdevra/manifest');
          if (manifestRes.ok) {
            const manifestJson = (await manifestRes.json()) as {
              manifest?: RuntimeSnapshotResponse['routes'];
            };
            if (manifestJson.manifest) {
              runtimeData.routes = manifestJson.manifest;
            }
          }
        } catch {
          // Manifest enrichment is optional
        }
      }

      setSnapshot(runtimeData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load runtime snapshot');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleRunProbe = async () => {
    setProbe({ status: 'running', capabilityId: 'runtime:health-check' });
    try {
      const res = await fetch('/api/valdevra/capabilities/invoke', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: 'runtime:health-check',
          input: { includeChecks: true },
          permissions: ['runtime:read'],
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          invocationId: string;
          capabilityId: string;
          durationMs: number;
          output: Record<string, unknown>;
          progressEvents?: Array<{ percent: number; message?: string }>;
        };
        setProbe({
          status: 'success',
          source: 'server',
          capabilityId: data.capabilityId,
          durationMs: data.durationMs,
          summary: `${data.invocationId} · ${JSON.stringify(data.output)}`,
          progressSteps: (data.progressEvents ?? []).map(
            (ev) => `${ev.percent}%${ev.message ? ` ${ev.message}` : ''}`
          ),
        });
        await loadSnapshot();
        return;
      }

      // Clean fallback if server process predates POST /api/valdevra/capabilities/invoke
      const healthRes = await fetch('/api/valdevra/health');
      const healthJson = healthRes.ok ? ((await healthRes.json()) as Record<string, unknown>) : null;
      const localAudit = createAuditLog({ maxEvents: 20 });
      const localCaps = createCapabilityRegistry({ auditLog: localAudit });
      localCaps.register(
        defineCapability({
          id: 'runtime:health-check',
          namespace: 'runtime',
          requiredPermissions: ['runtime:read'],
          inputSchema: v.object({ includeChecks: v.boolean().default(true) }),
          execute: async (_input, ctx) => {
            ctx.reportProgress(50, 'Evaluated server health endpoint');
            ctx.reportProgress(100, 'Capability probe complete');
            return {
              healthy: Boolean(healthJson?.ok ?? true),
              status: String(healthJson?.status ?? 'healthy'),
              runtime: 'browser-core',
            };
          },
        })
      );
      const localRes = await localCaps.invoke(
        'runtime:health-check',
        { includeChecks: true },
        { actorId: 'studio-inspector', grantedPermissions: ['runtime:read'] }
      );
      setLocalAuditEvents((prev) => [...localAudit.query().reverse(), ...prev].slice(0, 20));
      setProbe({
        status: 'success',
        source: 'local',
        capabilityId: localRes.capabilityId,
        durationMs: localRes.durationMs,
        summary: `${localRes.invocationId} · ${JSON.stringify(localRes.output)}`,
        progressSteps: localRes.progressEvents.map(
          (ev) => `${ev.percent}%${ev.message ? ` ${ev.message}` : ''}`
        ),
      });
    } catch (err) {
      setProbe({
        status: 'error',
        capabilityId: 'runtime:health-check',
        error: err instanceof Error ? err.message : 'Capability probe failed',
      });
    }
  };

  const queryNorm = search.trim().toLowerCase();

  const mergedTypedCaps = useMemo(() => {
    if (snapshot?.typedCapabilities && snapshot.typedCapabilities.length > 0) {
      return snapshot.typedCapabilities;
    }
    return (snapshot?.capabilities ?? []).map(
      (cap): CapabilitySummary => ({
        id: cap.id,
        namespace: cap.id.includes(':') ? cap.id.split(':')[0] : 'core',
        version: cap.version ?? '1.0.0',
        description: cap.provider ? `Registered by ${cap.provider}` : undefined,
        requiredPermissions: [],
        hasInputSchema: false,
        hasOutputSchema: false,
        activeInvocations: 0,
        totalInvocations: 0,
      })
    );
  }, [snapshot]);

  const filteredCapabilities = useMemo(() => {
    if (!queryNorm) return mergedTypedCaps;
    return mergedTypedCaps.filter(
      (c) =>
        c.id.toLowerCase().includes(queryNorm) ||
        c.namespace.toLowerCase().includes(queryNorm) ||
        (c.description?.toLowerCase().includes(queryNorm) ?? false)
    );
  }, [mergedTypedCaps, queryNorm]);

  const filteredModules = useMemo(() => {
    const mods = snapshot?.modules ?? [];
    if (!queryNorm) return mods;
    return mods.filter(
      (m) => m.id.toLowerCase().includes(queryNorm) || m.status.toLowerCase().includes(queryNorm)
    );
  }, [snapshot, queryNorm]);

  const filteredPlugins = useMemo(() => {
    const plugs = snapshot?.plugins ?? [];
    if (!queryNorm) return plugs;
    return plugs.filter(
      (p) =>
        p.id.toLowerCase().includes(queryNorm) ||
        p.name.toLowerCase().includes(queryNorm) ||
        p.permissions.some((perm) => perm.toLowerCase().includes(queryNorm))
    );
  }, [snapshot, queryNorm]);

  const routeRows = useMemo(() => {
    const endpoints = (snapshot?.routes?.endpoints ?? []).map((ep) => ({
      kind: 'endpoint' as const,
      method: ep.method,
      path: ep.path,
      label: ep.id,
      access: ep.authRequired ? 'Auth' : 'Public',
    }));
    const pages = (snapshot?.routes?.pages ?? []).map((pg) => ({
      kind: 'page' as const,
      method: 'SSR',
      path: pg.path,
      label: pg.title,
      access: 'Public',
    }));
    const all = [...endpoints, ...pages];
    if (!queryNorm) return all;
    return all.filter(
      (r) =>
        r.path.toLowerCase().includes(queryNorm) ||
        r.method.toLowerCase().includes(queryNorm) ||
        r.label.toLowerCase().includes(queryNorm)
    );
  }, [snapshot, queryNorm]);

  const auditRows = useMemo(() => {
    const base = snapshot?.auditEvents ?? [];
    const combined = base.length > 0 ? base : localAuditEvents;
    if (!queryNorm) return combined;
    return combined.filter(
      (ev) =>
        ev.action.toLowerCase().includes(queryNorm) ||
        ev.category.toLowerCase().includes(queryNorm) ||
        (ev.resource?.toLowerCase().includes(queryNorm) ?? false) ||
        (ev.detail?.toLowerCase().includes(queryNorm) ?? false)
    );
  }, [snapshot, localAuditEvents, queryNorm]);

  const showCapabilities = filter === 'all' || filter === 'capabilities';
  const showModules = filter === 'all' || filter === 'modules';
  const showRoutes = filter === 'all' || filter === 'routes';
  const showAudit = filter === 'all' || filter === 'audit';

  const visibleCount =
    (showCapabilities ? filteredCapabilities.length : 0) +
    (showModules ? filteredModules.length + filteredPlugins.length : 0) +
    (showRoutes ? routeRows.length : 0) +
    (showAudit ? auditRows.length : 0);

  return (
    <div className="space-y-4">
      {/* Unboxed Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
          <span>
            Phase:{' '}
            <strong className="font-semibold text-slate-900 dark:text-slate-100">
              {snapshot?.phase ?? (loading ? 'loading' : 'unknown')}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>{mergedTypedCaps.length} capabilities</span>
          <span aria-hidden="true">·</span>
          <span>{(snapshot?.modules?.length ?? 0)} modules</span>
          <span aria-hidden="true">·</span>
          <span>{(snapshot?.plugins?.length ?? 0)} plugins</span>
          <span aria-hidden="true">·</span>
          <span>
            {(snapshot?.routes?.endpoints?.length ?? 0) + (snapshot?.routes?.pages?.length ?? 0)} routes
          </span>
          {snapshot?.auditIntegrity && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={
                  snapshot.auditIntegrity.valid
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }
              >
                Chain {snapshot.auditIntegrity.valid ? 'verified' : 'broken'} ({snapshot.auditIntegrity.checkedCount})
              </span>
            </>
          )}
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="runtime-inspector-search" className="sr-only">
            Filter runtime registry items
          </label>
          <input
            id="runtime-inspector-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by id, path, or action..."
            className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRunProbe()}
            disabled={probe.status === 'running'}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{probe.status === 'running' ? 'Probing...' : 'Run Probe'}</span>
          </button>
        </div>

        <div className="vwf-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0" role="group" aria-label="Filter runtime sections">
          {(
            [
              ['all', 'All'],
              ['capabilities', 'Capabilities'],
              ['modules', 'Modules & Plugins'],
              ['routes', 'Routes'],
              ['audit', 'Audit'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                filter === id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Capability Probe Output Strip */}
      {probe.status !== 'idle' && (
        <div
          role={probe.status === 'error' ? 'alert' : 'status'}
          aria-live={probe.status === 'error' ? 'assertive' : 'polite'}
          className={`rounded-lg border px-3 py-2.5 text-xs ${
            probe.status === 'error'
              ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
              : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold">{probe.capabilityId}</span>
            {probe.durationMs !== undefined && (
              <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                {probe.durationMs} ms · {probe.source === 'server' ? 'Server Registry' : 'Local Runtime'}
              </span>
            )}
          </div>
          {probe.error && <p className="mt-1 font-mono">{probe.error}</p>}
          {probe.summary && <p className="mt-1 break-all font-mono text-slate-600 dark:text-slate-300">{probe.summary}</p>}
          {probe.progressSteps && probe.progressSteps.length > 0 && (
            <p className="mt-1 font-mono text-slate-500 dark:text-slate-400">
              Progress: {probe.progressSteps.join(' -> ')}
            </p>
          )}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="rounded-md border border-red-400 px-2.5 py-1 font-semibold hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-red-800 dark:hover:bg-red-900/50 dark:focus-visible:outline-blue-400"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !snapshot && (
        <div className="space-y-2 py-2" aria-label="Loading runtime snapshot">
          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-8 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-8 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
        </div>
      )}

      {/* Empty Filtered State */}
      {!loading && snapshot && !error && visibleCount === 0 && (
        <div className="border-t border-slate-200 py-8 text-center dark:border-slate-800">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            No runtime entries match your current filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearch('');
            }}
            className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            Clear Filters
          </button>
        </div>
      )}

      {/* Typed Capabilities Table */}
      {snapshot && showCapabilities && filteredCapabilities.length > 0 && (
        <div>
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Capabilities ({filteredCapabilities.length})
          </h2>
          <div className="mt-1.5 overflow-x-auto">
            <table aria-label="Runtime capabilities" className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-3 font-medium">ID</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Permissions</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Calls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredCapabilities.map((cap) => (
                  <tr key={cap.id}>
                    <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {cap.id}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-400">
                      {cap.requiredPermissions.length > 0 ? cap.requiredPermissions.join(', ') : 'public'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {cap.totalInvocations}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modules & Plugins Table */}
      {snapshot && showModules && (filteredModules.length > 0 || filteredPlugins.length > 0) && (
        <div>
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Modules &amp; Plugins ({filteredModules.length + filteredPlugins.length})
          </h2>
          <div className="mt-1.5 overflow-x-auto">
            <table aria-label="Runtime modules and plugins" className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-3 font-medium">Identifier</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Kind</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredModules.map((mod) => (
                  <tr key={`mod-${mod.id}`}>
                    <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {mod.id}
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                      Module v{mod.version}
                    </td>
                    <td className="py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {mod.status}
                    </td>
                  </tr>
                ))}
                {filteredPlugins.map((plug) => (
                  <tr key={`plug-${plug.id}`}>
                    <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {plug.id}
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                      Plugin · {plug.permissions.join(', ') || 'no perms'}
                    </td>
                    <td className="py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {plug.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Compiled Routes Table */}
      {snapshot && showRoutes && routeRows.length > 0 && (
        <div>
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Routes ({routeRows.length})
          </h2>
          <div className="mt-1.5 overflow-x-auto">
            <table aria-label="Registered runtime routes" className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-3 font-medium">Method</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Path</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {routeRows.map((route) => (
                  <tr key={`${route.kind}-${route.method}-${route.path}`}>
                    <td className="py-2 pr-3 font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {route.method}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-900 dark:text-slate-100">
                      {route.path}
                    </td>
                    <td className="py-2 text-right font-mono text-slate-600 dark:text-slate-400">
                      {route.access}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tamper-Evident Audit Stream */}
      {snapshot && showAudit && (
        <div>
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Audit Log ({auditRows.length})
          </h2>
          {auditRows.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              No audit events recorded yet. Click Run Probe to generate a verifiable security trace.
            </p>
          ) : (
            <div className="mt-1.5 overflow-x-auto">
              <table aria-label="Security audit log" className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th scope="col" className="py-1.5 pr-2 font-medium">#</th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">Action</th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">Resource</th>
                    <th scope="col" className="py-1.5 text-right font-medium">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {auditRows.map((ev) => (
                    <tr key={`${ev.seq}-${ev.hash}`}>
                      <td className="py-2 pr-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {ev.seq}
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-900 dark:text-slate-100">
                        {ev.action}
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-400">
                        {ev.resource ?? '—'}
                      </td>
                      <td
                        className={`py-2 text-right font-mono ${
                          ev.outcome === 'allowed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {ev.outcome}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
