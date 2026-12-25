import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import {
  createAnalyticsDashboardService,
  type AnalyticsOverviewPayload,
  type DomainScoreSummary,
  type ProMaturityLevel,
  type ScoredComponentNode,
  type SnapshotDiffReport,
} from '../valdevra/analytics/index';

type AnalyticsSubView = 'domains' | 'components' | 'snapshots' | 'integrations';
type AnalyticsSortKey = 'id' | 'readiness-desc' | 'readiness-asc' | 'functional-desc';

interface SnapshotSummaryItem {
  snapshotId: string;
  sequence: number;
  label: string;
  timestamp: string;
  globalMetrics: AnalyticsOverviewPayload['globalMetrics'];
  domainProDistribution: AnalyticsOverviewPayload['domainProDistribution'];
  proDistribution: AnalyticsOverviewPayload['proDistribution'];
  priorityDistribution: AnalyticsOverviewPayload['priorityDistribution'];
}

function formatMaturityTone(level: ProMaturityLevel): string {
  switch (level) {
    case 'PRO-5':
    case 'PRO-6':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'PRO-4':
      return 'text-blue-700 dark:text-blue-400';
    case 'PRO-3':
      return 'text-amber-700 dark:text-amber-400';
    default:
      return 'text-red-700 dark:text-red-400';
  }
}

export function AnalyticsPanel() {
  const [localService] = useState(() => createAnalyticsDashboardService());
  const [overview, setOverview] = useState<AnalyticsOverviewPayload>(() => localService.getOverview());
  const [snapshots, setSnapshots] = useState<SnapshotSummaryItem[]>(() =>
    localService.store.getAll().map((snap) => ({
      snapshotId: snap.snapshotId,
      sequence: snap.sequence,
      label: snap.label,
      timestamp: snap.timestamp,
      globalMetrics: snap.globalMetrics,
      domainProDistribution: snap.domainProDistribution,
      proDistribution: snap.proDistribution,
      priorityDistribution: snap.priorityDistribution,
    }))
  );
  const [latestDiff, setLatestDiff] = useState<SnapshotDiffReport | null>(
    () => localService.getOverview().latestDiff
  );
  const [subView, setSubView] = useState<AnalyticsSubView>('domains');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<AnalyticsSortKey>('id');
  const [expandedDomainId, setExpandedDomainId] = useState<string | null>(null);
  const [expandedComponentId, setExpandedComponentId] = useState<string | null>(null);
  const [compareFromId, setCompareFromId] = useState<string>('');
  const [compareToId, setCompareToId] = useState<string>('');
  const compareFromRef = useRef<string>('');
  const compareToRef = useRef<string>('');
  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const [loading, setLoading] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [streamStatus, setStreamStatus] = useState<'local' | 'connecting' | 'live'>('local');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (fromOverride?: string, toOverride?: string) => {
    if (typeof fetch !== 'function') return;
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    const fromVal = fromOverride !== undefined ? fromOverride : compareFromRef.current;
    const toVal = toOverride !== undefined ? toOverride : compareToRef.current;
    const snapQuery =
      fromVal && toVal
        ? `?from=${encodeURIComponent(fromVal)}&to=${encodeURIComponent(toVal)}`
        : '';
    try {
      const [ovRes, snapRes] = await Promise.all([
        fetch('/api/valdevra/analytics/overview'),
        fetch(`/api/valdevra/analytics/snapshots${snapQuery}`),
      ]);
      if (!ovRes.ok) {
        throw new Error(`HTTP ${ovRes.status} from /api/valdevra/analytics/overview`);
      }
      const ovJson = (await ovRes.json()) as AnalyticsOverviewPayload & { ok?: boolean };
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setOverview(ovJson);
      setLatestDiff(ovJson.latestDiff ?? null);

      if (snapRes.ok) {
        const snapJson = (await snapRes.json()) as {
          snapshots?: SnapshotSummaryItem[];
          diff?: SnapshotDiffReport | null;
        };
        if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
        if (snapJson.snapshots) {
          setSnapshots(snapJson.snapshots);
        }
        if (snapJson.diff !== undefined) {
          setLatestDiff(snapJson.diff);
        }
      }
    } catch (err) {
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load PRO analytics');
    } finally {
      if (isMountedRef.current && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadAnalytics();

    if (typeof EventSource === 'undefined') {
      return () => {
        isMountedRef.current = false;
      };
    }
    setStreamStatus('connecting');
    const es = new EventSource('/api/valdevra/analytics/events');
    const onSync = () => {
      if (isMountedRef.current) setStreamStatus('live');
    };
    const onRecorded = () => {
      if (!isMountedRef.current) return;
      setStreamStatus('live');
      void loadAnalytics();
    };
    es.addEventListener('analytics-sync', onSync);
    es.addEventListener('snapshot-recorded', onRecorded);
    es.onerror = () => {
      if (isMountedRef.current) setStreamStatus('local');
    };
    return () => {
      isMountedRef.current = false;
      es.removeEventListener('analytics-sync', onSync);
      es.removeEventListener('snapshot-recorded', onRecorded);
      es.close();
    };
  }, [loadAnalytics]);

  const handleCaptureSnapshot = async () => {
    setCapturing(true);
    setError(null);
    setStatusMessage(null);
    const label = `Studio Inspection (${new Date().toISOString()})`;
    try {
      const res = await fetch('/api/valdevra/analytics/snapshots', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ label }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} capturing analytics snapshot`);
      }
      const data = (await res.json()) as {
        snapshot: SnapshotSummaryItem;
        diff: SnapshotDiffReport | null;
      };
      if (!isMountedRef.current) return;
      compareFromRef.current = '';
      compareToRef.current = '';
      setCompareFromId('');
      setCompareToId('');
      setStatusMessage(
        `Captured immutable snapshot ${data.snapshot.snapshotId} (PRO Readiness ${data.snapshot.globalMetrics.proProductionReadinessPct}%).`
      );
      await loadAnalytics('', '');
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to capture snapshot');
    } finally {
      if (isMountedRef.current) setCapturing(false);
    }
  };

  const queryNorm = search.trim().toLowerCase();

  const filteredDomains = useMemo<DomainScoreSummary[]>(() => {
    const base = overview.domains.filter((dom) => {
      if (statusFilter !== 'all') {
        if (statusFilter === 'PRO-5' || statusFilter === 'PRO-4' || statusFilter === 'PRO-3') {
          if (dom.proLevel !== statusFilter) return false;
        } else if (statusFilter === 'BLOCKED') {
          if (dom.blockers.length === 0 && dom.blockedCount === 0) return false;
        } else if (dom.status !== statusFilter) {
          return false;
        }
      }
      if (!queryNorm) return true;
      return (
        dom.id.toLowerCase().includes(queryNorm) ||
        dom.name.toLowerCase().includes(queryNorm) ||
        dom.categoryCrosswalk.toLowerCase().includes(queryNorm) ||
        dom.primaryModules.some((m) => m.toLowerCase().includes(queryNorm))
      );
    });

    return [...base].sort((a, b) => {
      if (sortBy === 'readiness-desc') return b.proReadinessPct - a.proReadinessPct || a.number - b.number;
      if (sortBy === 'readiness-asc') return a.proReadinessPct - b.proReadinessPct || a.number - b.number;
      if (sortBy === 'functional-desc') return b.functionalCompletenessPct - a.functionalCompletenessPct || a.number - b.number;
      return a.number - b.number;
    });
  }, [overview.domains, queryNorm, statusFilter, sortBy]);

  const filteredComponents = useMemo<ScoredComponentNode[]>(() => {
    const base = overview.components.filter((comp) => {
      if (statusFilter !== 'all') {
        if (
          statusFilter === 'core-ui' ||
          statusFilter === 'pro-ui' ||
          statusFilter === 'rendering-primitive'
        ) {
          if (comp.kind !== statusFilter) return false;
        } else if (statusFilter === 'PRO-5' || statusFilter === 'PRO-4' || statusFilter === 'PRO-3') {
          if (comp.proMaturity !== statusFilter) return false;
        }
      }
      if (!queryNorm) return true;
      return (
        comp.id.toLowerCase().includes(queryNorm) ||
        comp.name.toLowerCase().includes(queryNorm) ||
        comp.exportPackage.toLowerCase().includes(queryNorm) ||
        comp.domainId.toLowerCase().includes(queryNorm)
      );
    });

    return [...base].sort((a, b) => {
      if (sortBy === 'readiness-desc') return b.readinessPct - a.readinessPct || a.id.localeCompare(b.id);
      if (sortBy === 'readiness-asc') return a.readinessPct - b.readinessPct || a.id.localeCompare(b.id);
      if (sortBy === 'functional-desc') {
        return b.functionalCompletenessPct - a.functionalCompletenessPct || a.id.localeCompare(b.id);
      }
      return a.id.localeCompare(b.id);
    });
  }, [overview.components, queryNorm, statusFilter, sortBy]);

  const filteredSnapshots = useMemo<SnapshotSummaryItem[]>(() => {
    if (!queryNorm) return snapshots;
    return snapshots.filter(
      (s) =>
        s.snapshotId.toLowerCase().includes(queryNorm) ||
        s.label.toLowerCase().includes(queryNorm)
    );
  }, [snapshots, queryNorm]);

  const filteredIntegrations = useMemo(() => {
    if (!queryNorm) return overview.integrations;
    return overview.integrations.filter(
      (item) =>
        item.id.toLowerCase().includes(queryNorm) ||
        item.workflow.toLowerCase().includes(queryNorm) ||
        item.testEvidence.some((e) => e.toLowerCase().includes(queryNorm))
    );
  }, [overview.integrations, queryNorm]);

  const m = overview.globalMetrics;
  const openBlockersCount = m.blockedRequirements;
  const regressionsCount = latestDiff?.regressions.length ?? 0;

  return (
    <div className="space-y-4">
      {/* Header Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
          <span>
            Snapshot:{' '}
            <strong className="font-semibold text-slate-900 dark:text-slate-100">
              {overview.snapshotId}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Stream:{' '}
            <span
              className={
                streamStatus === 'live'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-700 dark:text-slate-300'
              }
            >
              {streamStatus === 'live' ? 'SSE live' : streamStatus === 'connecting' ? 'SSE connecting' : 'local'}
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            CI Watch: {overview.continuousMonitoring ? 'active' : 'local-only'}
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          {overview.repository.latestAdr} · {overview.repository.releaseVersion}
        </span>
      </div>

      {/* Dual Score Cards: Functional Completeness vs PRO Production Readiness */}
      <div>
        <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Framework Completeness vs. PRO Maturity
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Functional Completeness</p>
            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {m.functionalCompletenessPct}%
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">PRO Production Readiness</p>
            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-blue-700 dark:text-blue-400">
              {m.proProductionReadinessPct}%
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">PRO Implementation</p>
            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {m.proImplementationPct}%
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">PRO Verification</p>
            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {m.proVerificationPct}%
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">PRO Quality Score</p>
            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {m.proEngineeringQualityPct}%
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Open Blockers / Regressions</p>
            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {openBlockersCount} / {regressionsCount}
            </p>
          </div>
        </div>

        {/* Reconciliation & PRO Distribution Strip */}
        <p className="mt-2 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
          <span className="whitespace-nowrap">
            {m.totalDomains} domains (PRO-5:{overview.domainProDistribution['PRO-5']} · PRO-4:{overview.domainProDistribution['PRO-4']})
          </span>{' '}
          ·{' '}
          <span className="whitespace-nowrap">
            {m.totalNativeUiComponents} UI ({m.coreUiComponents} core + {m.proUiComponents} pro)
          </span>{' '}
          · <span className="whitespace-nowrap">{m.coreRenderingPrimitives} rendering nodes</span> ·{' '}
          <span className="whitespace-nowrap">
            Tree nodes: PRO-5:{overview.proDistribution['PRO-5']} PRO-4:{overview.proDistribution['PRO-4']} PRO-3:{overview.proDistribution['PRO-3']}
          </span>
        </p>
      </div>

      {/* Controls Toolbar */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="analytics-search" className="sr-only">
            Filter domains or components
          </label>
          <input
            id="analytics-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by ID, domain, component, module..."
            className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCaptureSnapshot()}
            disabled={capturing}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{capturing ? 'Capturing...' : 'Capture Snapshot'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="vwf-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0" role="group" aria-label="Analytics sections">
            {(
              [
                ['domains', `Domains (${overview.domains.length})`],
                ['components', `Components (${overview.components.length})`],
                ['snapshots', `Snapshots (${snapshots.length})`],
                ['integrations', `E2E Matrix (${overview.integrations.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={subView === key}
                onClick={() => {
                  setSubView(key);
                  setStatusFilter('all');
                }}
                className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:focus-visible:outline-blue-400 ${
                  subView === key
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {(subView === 'domains' || subView === 'components') && (
            <div className="flex items-center gap-2">
              <label htmlFor="analytics-status-filter" className="sr-only">
                Filter by maturity or kind
              </label>
              <select
                id="analytics-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">All</option>
                <option value="PRO-5">PRO-5</option>
                <option value="PRO-4">PRO-4</option>
                <option value="PRO-3">PRO-3</option>
                {subView === 'domains' && <option value="BLOCKED">Has Gaps/Blockers</option>}
                {subView === 'components' && (
                  <>
                    <option value="core-ui">Core UI ({overview.globalMetrics.coreUiComponents})</option>
                    <option value="pro-ui">Pro UI ({overview.globalMetrics.proUiComponents})</option>
                    <option value="rendering-primitive">Rendering Core ({overview.globalMetrics.coreRenderingPrimitives})</option>
                  </>
                )}
              </select>

              <label htmlFor="analytics-sort-select" className="sr-only">
                Sort items
              </label>
              <select
                id="analytics-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as AnalyticsSortKey)}
                className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="id">Sort: ID</option>
                <option value="readiness-desc">PRO Readiness (High-Low)</option>
                <option value="readiness-asc">PRO Readiness (Low-High)</option>
                <option value="functional-desc">Functional (High-Low)</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          {statusMessage}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {/* SubView 1: 38 Canonical Domains */}
      {subView === 'domains' && (
        <div>
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Domain Maturity Matrix ({filteredDomains.length})
          </h3>
          <div className="mt-1.5 overflow-x-auto">
            <table aria-label="PRO maturity across 38 domains" className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-2 font-medium">Domain</th>
                  <th scope="col" className="py-1.5 pr-2 text-right font-medium">Func</th>
                  <th scope="col" className="py-1.5 pr-2 text-right font-medium">PRO</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredDomains.map((dom) => {
                  const isOpen = expandedDomainId === dom.id;
                  return (
                    <tr key={dom.id}>
                      <td className="py-2 pr-2 align-top">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setExpandedDomainId(isOpen ? null : dom.id)}
                          className="inline-flex items-start gap-1 text-left font-medium text-slate-900 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:text-slate-100 dark:hover:text-blue-400"
                        >
                          {isOpen ? (
                            <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            <span className="font-mono text-slate-500 dark:text-slate-400">{dom.id}</span>{' '}
                            {dom.name}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="mt-1.5 space-y-1 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                            <p>Crosswalk: {dom.categoryCrosswalk}</p>
                            <p className="font-mono">Modules: {dom.primaryModules.join(', ')}</p>
                            <p>
                              PRO Breakdown: Impl {dom.proImplementationPct}% · Verif {dom.proVerificationPct}% · Integ {dom.proIntegrationPct}% · Qual {dom.proQualityPct}%
                            </p>
                            <p>{dom.architectureNotes}</p>
                            {dom.blockers.length > 0 && (
                              <p className="text-amber-700 dark:text-amber-400">
                                Open Scope Note: {dom.blockers.join('; ')}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-right align-top font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {dom.functionalCompletenessPct}%
                      </td>
                      <td className="py-2 pr-2 text-right align-top font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {dom.proReadinessPct}%
                      </td>
                      <td className={`py-2 text-right align-top font-mono font-semibold ${formatMaturityTone(dom.proLevel)}`}>
                        {dom.proLevel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubView 2: Hierarchical Component Tree (79 nodes) */}
      {subView === 'components' && (
        <div>
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Component &amp; Subsystem Tree ({filteredComponents.length})
          </h3>
          <div className="mt-1.5 overflow-x-auto">
            <table aria-label="Component PRO tree nodes" className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-2 font-medium">Component</th>
                  <th scope="col" className="py-1.5 pr-2 font-medium">Kind</th>
                  <th scope="col" className="py-1.5 pr-2 text-right font-medium">Ready</th>
                  <th scope="col" className="py-1.5 text-right font-medium">PRO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredComponents.map((comp) => {
                  const isOpen = expandedComponentId === comp.id;
                  return (
                    <tr key={comp.id}>
                      <td className="py-2 pr-2 align-top">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setExpandedComponentId(isOpen ? null : comp.id)}
                          className="inline-flex items-start gap-1 text-left font-mono font-medium text-slate-900 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:text-slate-100 dark:hover:text-blue-400"
                        >
                          {isOpen ? (
                            <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{comp.name}</span>
                        </button>
                        {isOpen && (
                          <div className="mt-1.5 space-y-1 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                            <p className="font-mono">
                              ID: {comp.id} · Parent: {comp.parentId} · Domain: {comp.domainId}
                            </p>
                            <p className="font-mono">
                              Export: {comp.exportPackage} ({comp.sourcePath})
                            </p>
                            <p>Subcomponents: {comp.subcomponents.join(', ')}</p>
                            <p>Evidence: {comp.evidence.join(', ')}</p>
                            {comp.knownLimitations.length > 0 && (
                              <p className="text-amber-700 dark:text-amber-400">
                                Limitations: {comp.knownLimitations.join('; ')}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-2 align-top font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {comp.kind}
                      </td>
                      <td className="py-2 pr-2 text-right align-top font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {comp.readinessPct}%
                      </td>
                      <td className={`py-2 text-right align-top font-mono font-semibold ${formatMaturityTone(comp.proMaturity)}`}>
                        {comp.proMaturity}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubView 3: Immutable Snapshot History & Diff Engine */}
      {subView === 'snapshots' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Immutable Snapshots ({filteredSnapshots.length})
            </h3>
            {snapshots.length >= 2 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <label htmlFor="snapshot-compare-from" className="text-slate-500 dark:text-slate-400">
                  Compare
                </label>
                <select
                  id="snapshot-compare-from"
                  value={compareFromId || snapshots[Math.max(0, snapshots.length - 2)].snapshotId}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    const nextTo = compareToRef.current || snapshots[snapshots.length - 1].snapshotId;
                    compareFromRef.current = nextFrom;
                    compareToRef.current = nextTo;
                    setCompareFromId(nextFrom);
                    setCompareToId(nextTo);
                    void loadAnalytics(nextFrom, nextTo);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  {snapshots.map((snap) => (
                    <option key={snap.snapshotId} value={snap.snapshotId}>
                      {snap.snapshotId}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true" className="text-slate-400">{'->'}</span>
                <label htmlFor="snapshot-compare-to" className="sr-only">
                  Compare to snapshot
                </label>
                <select
                  id="snapshot-compare-to"
                  value={compareToId || snapshots[snapshots.length - 1].snapshotId}
                  onChange={(e) => {
                    const nextTo = e.target.value;
                    const nextFrom = compareFromRef.current || snapshots[Math.max(0, snapshots.length - 2)].snapshotId;
                    compareFromRef.current = nextFrom;
                    compareToRef.current = nextTo;
                    setCompareFromId(nextFrom);
                    setCompareToId(nextTo);
                    void loadAnalytics(nextFrom, nextTo);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  {snapshots.map((snap) => (
                    <option key={snap.snapshotId} value={snap.snapshotId}>
                      {snap.snapshotId}
                    </option>
                  ))}
                </select>
                {(compareFromId || compareToId) && (
                  <button
                    type="button"
                    onClick={() => {
                      compareFromRef.current = '';
                      compareToRef.current = '';
                      setCompareFromId('');
                      setCompareToId('');
                      void loadAnalytics('', '');
                    }}
                    className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Latest diff
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table aria-label="Immutable analytics snapshots" className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-2 font-medium">ID</th>
                  <th scope="col" className="py-1.5 pr-2 font-medium">Label</th>
                  <th scope="col" className="py-1.5 pr-2 text-right font-medium">Func</th>
                  <th scope="col" className="py-1.5 text-right font-medium">PRO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredSnapshots.map((snap) => (
                  <tr key={snap.snapshotId}>
                    <td className="py-2 pr-2 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {snap.snapshotId}
                    </td>
                    <td className="py-2 pr-2 text-slate-600 dark:text-slate-400">
                      {snap.label}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {snap.globalMetrics.functionalCompletenessPct}%
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      {snap.globalMetrics.proProductionReadinessPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {latestDiff && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-800 dark:text-slate-200">
                  Diff: {latestDiff.previousSnapshotId} {'->'} {latestDiff.currentSnapshotId}
                </h3>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  Regressions: {latestDiff.regressions.length}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                FIXED={latestDiff.counts.FIXED} · NEWLY_VERIFIED={latestDiff.counts.NEWLY_VERIFIED} · IMPROVED={latestDiff.counts.IMPROVED} · REGRESSED={latestDiff.counts.REGRESSED} · UNCHANGED={latestDiff.counts.UNCHANGED}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                Deltas: Func {latestDiff.metricDeltas.functionalCompletenessDelta >= 0 ? '+' : ''}{latestDiff.metricDeltas.functionalCompletenessDelta}% · PRO Readiness {latestDiff.metricDeltas.proReadinessDelta >= 0 ? '+' : ''}{latestDiff.metricDeltas.proReadinessDelta}%
              </p>
              {latestDiff.changes.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                  {latestDiff.changes.map((chg) => (
                    <li key={chg.requirementId} className="font-mono">
                      [{chg.classification}] {chg.requirementId}: {chg.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            <p className="font-semibold text-slate-800 dark:text-slate-200">Repository &amp; Hosted Verification Truth</p>
            <p className="mt-1 font-mono">
              Repo: {overview.repository.repository} · Git: {overview.repository.branch} · Commit: {overview.repository.commitSha}
            </p>
            <p className="mt-0.5 font-mono">
              Hosted CI Verified: {String(overview.verification.hostedCiVerified)} · npm Published: {String(overview.verification.npmPublished)}
            </p>
          </div>
        </div>
      )}

      {/* SubView 4: Cross-Subsystem E2E Matrix */}
      {subView === 'integrations' && (
        <div>
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Cross-Subsystem E2E Workflows ({filteredIntegrations.length})
          </h3>
          <div className="mt-1.5 overflow-x-auto">
            <table aria-label="Cross-subsystem end-to-end integration matrix" className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-2 font-medium">Workflow</th>
                  <th scope="col" className="py-1.5 pr-2 font-medium">Evidence</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredIntegrations.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2 pr-2 align-top text-slate-900 dark:text-slate-100">
                      <span className="font-mono font-semibold">{item.id}</span> · {item.workflow}
                    </td>
                    <td className="py-2 pr-2 align-top font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {item.testEvidence.join(', ')}
                    </td>
                    <td
                      className={`py-2 text-right align-top font-mono font-semibold ${
                        item.status === 'VERIFIED'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.status}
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
