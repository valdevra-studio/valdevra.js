export * from './types.ts';
export * from './scoring.ts';
export * from './registry.ts';
export * from './snapshots.ts';

import {
  reconcileInventoryCounts,
} from './registry.ts';
import {
  createAnalyticsSnapshotStore,
  diffAnalyticsSnapshots,
  type AnalyticsSnapshotStore,
  type CaptureSnapshotOptions,
} from './snapshots.ts';
import type {
  AnalyticsSnapshot,
  DomainScoreSummary,
  ScoredComponentNode,
  ScoredRequirement,
  SnapshotDiffReport,
} from './types.ts';

export interface AnalyticsOverviewPayload {
  readonly collectorActive: boolean;
  readonly continuousMonitoring: boolean;
  readonly lastSyncTimestamp: string;
  readonly snapshotId: string;
  readonly snapshotCount: number;
  readonly repository: AnalyticsSnapshot['repository'];
  readonly verification: AnalyticsSnapshot['verification'];
  readonly globalMetrics: AnalyticsSnapshot['globalMetrics'];
  readonly domainProDistribution: AnalyticsSnapshot['domainProDistribution'];
  readonly proDistribution: AnalyticsSnapshot['proDistribution'];
  readonly priorityDistribution: AnalyticsSnapshot['priorityDistribution'];
  readonly reconciliation: ReturnType<typeof reconcileInventoryCounts>;
  readonly domains: readonly DomainScoreSummary[];
  readonly components: readonly ScoredComponentNode[];
  readonly requirements: readonly ScoredRequirement[];
  readonly integrations: AnalyticsSnapshot['integrations'];
  readonly latestDiff: SnapshotDiffReport | null;
}

export function formatAnalyticsOverviewMarkdown(ov: AnalyticsOverviewPayload): string {
  const m = ov.globalMetrics;
  const openGates = (ov.requirements ?? []).filter(
    (r) => r.blockers.length > 0 || r.status === 'BLOCKED' || r.status === 'PARTIAL'
  );
  const lines: string[] = [
    `# Valdevra.js Analytics Snapshot (${ov.snapshotId})`,
    '',
    `- **Timestamp:** ${ov.lastSyncTimestamp}`,
    `- **Release:** ${ov.repository.releaseVersion} (${ov.repository.latestAdr}, ${ov.repository.adrCount} ADRs)`,
    `- **Repository:** ${ov.repository.repository} (\`branch=${ov.repository.branch}\`, \`sha=${ov.repository.commitSha}\`)`,
    `- **Functional Completeness:** ${m.functionalCompletenessPct}%`,
    `- **PRO Implementation / Verification / Integration:** ${m.proImplementationPct}% / ${m.proVerificationPct}% / ${m.proIntegrationPct}%`,
    `- **PRO Engineering Quality / Production Readiness:** ${m.proEngineeringQualityPct}% / ${m.proProductionReadinessPct}%`,
    `- **Components:** ${m.totalNativeUiComponents} UI (${m.coreUiComponents} core + ${m.proUiComponents} pro) + ${m.coreRenderingPrimitives} rendering primitives`,
    `- **Domain PRO Maturity Distribution:** PRO-5=${ov.domainProDistribution['PRO-5']}, PRO-4=${ov.domainProDistribution['PRO-4']}, PRO-3=${ov.domainProDistribution['PRO-3']}, PRO-2=${ov.domainProDistribution['PRO-2']}, PRO-1=${ov.domainProDistribution['PRO-1']}, PRO-0=${ov.domainProDistribution['PRO-0']}`,
    `- **Component Tree PRO Distribution:** PRO-5=${ov.proDistribution['PRO-5']}, PRO-4=${ov.proDistribution['PRO-4']}, PRO-3=${ov.proDistribution['PRO-3']}, PRO-2=${ov.proDistribution['PRO-2']}, PRO-1=${ov.proDistribution['PRO-1']}, PRO-0=${ov.proDistribution['PRO-0']}`,
    `- **Hosted CI / npm Verified:** hostedCiVerified=${ov.verification.hostedCiVerified}, npmPublished=${ov.verification.npmPublished}`,
  ];
  if (openGates.length > 0) {
    lines.push('', `## Open External & Operational Gates (${openGates.length})`);
    for (const gate of openGates) {
      lines.push(
        `- \`${gate.id}\` [${gate.priority}] (${gate.domainId}, ${gate.status}, ${gate.readinessPct}%): ${gate.blockers.join('; ') || gate.title}`
      );
    }
  }
  return lines.join('\n');
}

export interface AnalyticsDashboardService {
  readonly store: AnalyticsSnapshotStore;
  getOverview(): AnalyticsOverviewPayload;
  captureNewSnapshot(
    options?: Omit<CaptureSnapshotOptions, 'sequence'>
  ): { snapshot: AnalyticsSnapshot; diff: SnapshotDiffReport | null };
  compareSnapshots(fromId: string, toId: string): SnapshotDiffReport | null;
  formatMarkdownSummary(): string;
}

export function createAnalyticsDashboardService(
  store: AnalyticsSnapshotStore = createAnalyticsSnapshotStore()
): AnalyticsDashboardService {
  function getOverview(): AnalyticsOverviewPayload {
    const latest = store.getLatest();
    return {
      collectorActive: true,
      continuousMonitoring: false,
      lastSyncTimestamp: latest.timestamp,
      snapshotId: latest.snapshotId,
      snapshotCount: store.getAll().length,
      repository: latest.repository,
      verification: latest.verification,
      globalMetrics: latest.globalMetrics,
      domainProDistribution: latest.domainProDistribution,
      proDistribution: latest.proDistribution,
      priorityDistribution: latest.priorityDistribution,
      reconciliation: reconcileInventoryCounts(),
      domains: latest.domains,
      components: latest.components,
      requirements: latest.requirements,
      integrations: latest.integrations,
      latestDiff: store.getLatestDiff(),
    };
  }

  function formatMarkdownSummary(): string {
    return formatAnalyticsOverviewMarkdown(getOverview());
  }

  return {
    store,
    getOverview,
    captureNewSnapshot: (opts) => store.record(opts),
    compareSnapshots: (fromId, toId) => {
      const a = store.getById(fromId);
      const b = store.getById(toId);
      return a && b ? diffAnalyticsSnapshots(a, b) : null;
    },
    formatMarkdownSummary,
  };
}
