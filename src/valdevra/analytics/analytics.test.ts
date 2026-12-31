import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateDomainScores,
  captureAnalyticsSnapshot,
  classifyProLevel,
  COMPONENT_TREE_DEFINITIONS,
  computeGlobalMetrics,
  computeRequirementWeight,
  CORE_RENDERING_PRIMITIVE_DEFS,
  createAnalyticsDashboardService,
  createAnalyticsSnapshotStore,
  createBaselineAnalyticsSnapshot,
  DEFAULT_VERIFICATION_EVIDENCE,
  diffAnalyticsSnapshots,
  formatAnalyticsOverviewMarkdown,
  FRAMEWORK_REQUIREMENTS,
  NATIVE_CORE_UI_COMPONENT_NAMES,
  NATIVE_PRO_UI_COMPONENT_NAMES,
  normalizeWeights,
  reconcileInventoryCounts,
  resolveHonestRepositoryMetadata,
  scoreComponentTree,
  scoreRequirements,
  WEIGHTING_POLICY,
} from './index.ts';
import type { FrameworkRequirementRecord } from './types.ts';

function makeRequirement(
  overrides: Partial<FrameworkRequirementRecord> = {}
): FrameworkRequirementRecord {
  return {
    id: 'REQ-TEST-1',
    domainId: 'DOM-01',
    parentId: 'VALDEVRA-CORE',
    kind: 'functionality',
    priority: 'P1',
    title: 'Test Requirement',
    objective: 'Verify scoring invariants',
    userBehavior: 'Returns deterministic percentage score',
    apiContract: 'scoreRequirements()',
    expectedInputs: 'FrameworkRequirementRecord[]',
    expectedOutputs: 'ScoredRequirement[]',
    failureBehavior: 'Never exceeds 100% or claims readiness while blocked',
    boundaryCases: 'Zero weight, open blockers, missing evidence',
    securityConstraints: 'Immutable outputs',
    performanceExpectations: 'O(N) aggregation',
    compatibilityRequirements: 'Node 20+ & ESM browsers',
    lifecycleCleanup: 'Stateless pure functions',
    testScenarios: ['unit check'],
    acceptanceCriteria: ['deterministic output'],
    requiredEvidence: ['DOCUMENTED', 'IMPLEMENTED', 'UNIT_TESTED', 'INTEGRATION_TESTED'],
    actualEvidence: ['DOCUMENTED', 'IMPLEMENTED', 'UNIT_TESTED', 'INTEGRATION_TESTED'],
    status: 'VERIFIED',
    weights: { importance: 80, complexity: 60, risk: 40, dependency: 50, userValue: 70 },
    sourceFiles: ['packages/core/src/index.ts'],
    testFiles: ['packages/core/src/core.test.ts'],
    blockers: [],
    ...overrides,
  };
}

test('weighting policy uses exact 35/20/20/15/10 coefficients and normalizes cleanly', () => {
  const sum =
    WEIGHTING_POLICY.importance +
    WEIGHTING_POLICY.complexity +
    WEIGHTING_POLICY.risk +
    WEIGHTING_POLICY.dependency +
    WEIGHTING_POLICY.userValue;
  assert.ok(Math.abs(sum - 1) < 1e-9);

  const w = computeRequirementWeight({
    importance: 100,
    complexity: 100,
    risk: 100,
    dependency: 100,
    userValue: 100,
  });
  assert.equal(w, 100);

  const weights = normalizeWeights([40, 60]);
  assert.deepEqual(weights, [0.4, 0.6]);

  const equalFallback = normalizeWeights([0, 0, 0]);
  assert.equal(equalFallback.length, 3);
  const totalFallback = equalFallback.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(totalFallback - 1) < 1e-9);
});

test('zero-credit rule for unimplemented items and strict P0/P1 blocker gating', () => {
  const unimplemented = makeRequirement({
    id: 'REQ-MISSING',
    status: 'MISSING',
    actualEvidence: ['DOCUMENTED'],
  });
  const blockedVerified = makeRequirement({
    id: 'REQ-BLOCKED',
    status: 'BLOCKED',
    blockers: ['Mandatory P0 gate failed'],
  });
  const verifiedOpenBlocker = makeRequirement({
    id: 'REQ-OPEN-BLOCKER',
    status: 'VERIFIED',
    blockers: ['Unresolved parity issue'],
  });

  const scored = scoreRequirements([
    unimplemented,
    blockedVerified,
    verifiedOpenBlocker,
  ]);

  assert.equal(scored[0].implementationPct, 0);
  assert.equal(scored[0].readinessPct, 0);
  assert.equal(scored[0].proLevel, 'PRO-0');

  assert.equal(scored[1].gatedByBlocker, true);
  assert.ok(scored[1].readinessPct < 80);
  assert.notEqual(scored[1].proLevel, 'PRO-5');

  assert.equal(scored[2].gatedByBlocker, true);
  assert.ok(scored[2].readinessPct < 100);
});

test('classifyProLevel caps PRO-5 when open blockers or missing production evidence exist', () => {
  assert.equal(classifyProLevel(100, 100, false, true), 'PRO-5');
  assert.equal(classifyProLevel(100, 100, true, true), 'PRO-4');
  assert.equal(classifyProLevel(96, 100, false, true), 'PRO-4');
  assert.equal(classifyProLevel(100, 100, false, false), 'PRO-4');
  assert.equal(classifyProLevel(55, 75, false, false), 'PRO-3');
  assert.equal(classifyProLevel(0, 0, false, false), 'PRO-0');
});

test('reconcileInventoryCounts verifies exact 38 domains, 67 native UI components, and 12 rendering primitives', () => {
  const counts = reconcileInventoryCounts();
  assert.equal(counts.domainsCount, 38);
  assert.equal(counts.coreUiComponents, 21);
  assert.equal(counts.proUiComponents, 46);
  assert.equal(counts.totalNativeUiComponents, 67);
  assert.equal(counts.coreRenderingPrimitives, 12);
  assert.equal(counts.integrationManifestsCount, 12);
  assert.equal(counts.crossSubsystemWorkflowsCount, 8);

  const scoredReqs = scoreRequirements(FRAMEWORK_REQUIREMENTS);
  const domains = aggregateDomainScores(
    [
      {
        id: 'DOM-01',
        number: 1,
        name: 'Project Foundation & Governance',
        categoryCrosswalk: '01 Project Foundation & Governance',
        primaryModules: ['package.json'],
        status: 'VERIFIED',
        blockers: [],
        architectureNotes: 'Verified governance',
      },
    ],
    scoredReqs
  );
  assert.ok(domains[0].functionalCompletenessPct >= 95);
  const components = scoreComponentTree(COMPONENT_TREE_DEFINITIONS, scoredReqs);
  assert.equal(components.length, 79);
  const globals = computeGlobalMetrics(domains, components, scoredReqs, {
    totalSubsystems: 29,
    totalModules: 58,
  });
  assert.equal(globals.globalMetrics.totalNativeUiComponents, 67);
  assert.equal(globals.globalMetrics.coreRenderingPrimitives, 12);
});

test('honest git metadata marks missing .git directory cleanly and snapshots are deeply frozen at array/object boundaries', () => {
  const repo = resolveHonestRepositoryMetadata();
  assert.equal(repo.gitAvailable, false);
  assert.equal(repo.branch, 'unavailable (no .git metadata in workspace)');
  assert.equal(repo.commitSha, 'unavailable');
  assert.equal(repo.parentSha, 'unavailable');

  const snap = captureAnalyticsSnapshot({
    sequence: 9,
    label: 'Unit Frozen Snapshot',
    timestamp: '2026-12-25T01:30:00.000Z',
  });
  assert.ok(Object.isFrozen(snap));
  assert.ok(Object.isFrozen(snap.globalMetrics));
  assert.ok(Object.isFrozen(snap.domains));
  assert.ok(Object.isFrozen(snap.components));
  assert.ok(Object.isFrozen(snap.requirements));
  assert.equal(snap.verification.hostedCiVerified, false);
  assert.equal(snap.verification.npmPublished, false);
});

test('diffAnalyticsSnapshots classifies ADDED, REMOVED, FIXED, NEWLY_VERIFIED, REGRESSED, REOPENED, BLOCKED, DEPRECATED', () => {
  const rFixed = makeRequirement({ id: 'REQ-A', status: 'BLOCKED', blockers: ['old'] });
  const rRegressed = makeRequirement({ id: 'REQ-B', status: 'VERIFIED' });
  const rReopened = makeRequirement({ id: 'REQ-C', status: 'VERIFIED' });
  const rRemoved = makeRequirement({ id: 'REQ-D', status: 'VERIFIED' });
  const rDeprecated = makeRequirement({ id: 'REQ-E', status: 'VERIFIED' });
  const rNewVerif = makeRequirement({
    id: 'REQ-F',
    status: 'IMPLEMENTED',
    actualEvidence: ['DOCUMENTED', 'IMPLEMENTED'],
  });

  const prev = captureAnalyticsSnapshot({
    sequence: 1,
    timestamp: '2026-12-25T00:00:00.000Z',
    requirements: [rFixed, rRegressed, rReopened, rRemoved, rDeprecated, rNewVerif],
  });

  const curr = captureAnalyticsSnapshot({
    sequence: 2,
    timestamp: '2026-12-25T01:00:00.000Z',
    requirements: [
      makeRequirement({ id: 'REQ-A', status: 'VERIFIED', blockers: [] }),
      makeRequirement({
        id: 'REQ-B',
        status: 'BLOCKED',
        blockers: ['regression blocker'],
      }),
      makeRequirement({
        id: 'REQ-C',
        status: 'PARTIAL',
        actualEvidence: ['DOCUMENTED', 'IMPLEMENTED'],
      }),
      makeRequirement({ id: 'REQ-E', status: 'DEPRECATED' }),
      makeRequirement({ id: 'REQ-F', status: 'VERIFIED' }),
      makeRequirement({ id: 'REQ-G', status: 'VERIFIED' }),
    ],
  });

  const diff = diffAnalyticsSnapshots(prev, curr);
  assert.equal(diff.counts.FIXED, 1);
  assert.equal(diff.counts.BLOCKED, 1);
  assert.equal(diff.counts.REOPENED, 1);
  assert.equal(diff.counts.REMOVED, 1);
  assert.equal(diff.counts.DEPRECATED, 1);
  assert.equal(diff.counts.NEWLY_VERIFIED, 1);
  assert.equal(diff.counts.ADDED, 1);
  assert.ok(diff.regressions.length >= 2);
});

test('analytics store records ADR-243 -> ADR-416 progression and notifies SSE listeners', async () => {
  const baseline = createBaselineAnalyticsSnapshot();
  assert.equal(baseline.repository.latestAdr, 'ADR-243');
  assert.equal(baseline.repository.releaseVersion, '1.1.1');

  const store = createAnalyticsSnapshotStore();
  assert.ok(store.getLatest().label.includes(store.getLatest().repository.latestAdr));
  const initialDiff = store.getLatestDiff();
  assert.ok(initialDiff);
  assert.equal(initialDiff.previousSnapshotId, 'snap-0001-adr-243');
  assert.equal(initialDiff.currentSnapshotId, 'snap-0002-adr-416');
  assert.equal(initialDiff.regressions.length, 0);
  assert.ok(initialDiff.metricDeltas.proReadinessDelta > 0);

  let notified = 0;
  const unsub = store.subscribe(() => {
    notified += 1;
  });

  const svc = createAnalyticsDashboardService(store);
  const overview = svc.getOverview();
  const expectedRelease = JSON.parse(
    (await import('node:fs')).readFileSync(
      (await import('node:path')).resolve(process.cwd(), 'packages/valdevra/package.json'),
      'utf8'
    )
  ).version;
  assert.equal(overview.repository.releaseVersion, expectedRelease);
  assert.equal(overview.domainProDistribution['PRO-5'], 30);
  assert.equal(overview.domainProDistribution['PRO-4'], 8);
  assert.equal(overview.proDistribution['PRO-5'], 10);
  assert.equal(overview.proDistribution['PRO-4'], 69);
  assert.equal(overview.requirements.length, 53);

  const recorded = svc.captureNewSnapshot({ label: 'Post-Verification Check' });
  assert.equal(notified, 1);
  assert.equal(recorded.snapshot.sequence, 3);

  unsub();
  svc.captureNewSnapshot({ label: 'After Unsub' });
  assert.equal(notified, 1);

  const summaryMd = svc.formatMarkdownSummary();
  assert.ok(summaryMd.includes('67 UI (21 core + 46 pro)'));
  assert.ok(summaryMd.includes('Domain PRO Maturity Distribution:'));
  assert.ok(summaryMd.includes('PRO-5=30, PRO-4=8'));
  assert.ok(summaryMd.includes('unavailable (no .git metadata in workspace)'));
});

test('compareSnapshots handles missing IDs safely and store enforces 50-snapshot retention cap', () => {
  const store = createAnalyticsSnapshotStore();
  const svc = createAnalyticsDashboardService(store);

  assert.equal(svc.compareSnapshots('missing-id', 'snap-0002-adr-416'), null);
  assert.equal(svc.compareSnapshots('snap-0001-adr-243', 'missing-id'), null);

  const pairDiff = svc.compareSnapshots('snap-0001-adr-243', 'snap-0002-adr-416');
  assert.ok(pairDiff);
  assert.equal(pairDiff.counts.NEWLY_VERIFIED, 3);
  assert.equal(pairDiff.regressions.length, 0);

  for (let i = 0; i < 55; i++) {
    svc.captureNewSnapshot({ label: `Burst ${i}` });
  }
  assert.equal(store.getAll().length, 50);
  assert.equal(store.getLatest().sequence, 57);
});

test('root tsconfig enables strict typechecking and shared CONTROL_CHAR_RE rejects control characters', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { CONTROL_CHAR_RE } = await import('../htmlInternals.ts');

  const rootTsconfig = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'tsconfig.json'), 'utf8')
  ) as { compilerOptions?: { strict?: boolean; strictNullChecks?: boolean } };

  assert.equal(rootTsconfig.compilerOptions?.strict, true);
  assert.equal(rootTsconfig.compilerOptions?.strictNullChecks, true);

  assert.equal(CONTROL_CHAR_RE.test('snap-0001-adr-243'), false);
  assert.equal(CONTROL_CHAR_RE.test('bad\nid'), true);
  assert.equal(CONTROL_CHAR_RE.test('bad\u0000id'), true);
  assert.equal(CONTROL_CHAR_RE.test('bad\u007fid'), true);
});

test('runtime UI component registry and integration categories reconcile 1:1 with live exports', async () => {
  const viewComponents = await import('../viewComponents.ts');
  const viewProComponents = await import('../viewProComponents.ts');
  const coreView = await import('../../../packages/core/src/view.ts');
  const coreUi = await import('../../../packages/core/src/ui.ts');
  const integrations = await import('../integrations.ts');

  for (const name of NATIVE_CORE_UI_COMPONENT_NAMES) {
    assert.equal(typeof (viewComponents as Record<string, unknown>)[name], 'function', `Missing viewComponents.${name}`);
    assert.equal(typeof (coreView as Record<string, unknown>)[name], 'function', `Missing @valdevra/core/view.${name}`);
    assert.equal(typeof (coreUi as Record<string, unknown>)[name], 'function', `Missing @valdevra/core/ui.${name}`);
  }
  for (const name of NATIVE_PRO_UI_COMPONENT_NAMES) {
    assert.equal(typeof (viewProComponents as Record<string, unknown>)[name], 'function', `Missing viewProComponents.${name}`);
    assert.equal(typeof (coreUi as Record<string, unknown>)[name], 'function', `Missing @valdevra/core/ui.${name}`);
  }

  assert.equal(CORE_RENDERING_PRIMITIVE_DEFS.length, 12);
  assert.equal(integrations.INTEGRATION_CATEGORIES.length, 9);
  assert.equal(integrations.STANDARD_INTEGRATION_MANIFESTS.length, 12);
});

test('verification evidence counts and ADR inventory align with measured workspace suites', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  const adrFiles = fs
    .readdirSync(path.resolve(process.cwd(), 'VALDEVRA-DECISIONS'))
    .filter((f) => /^ADR-\d+.*\.md$/.test(f));
  const repo = resolveHonestRepositoryMetadata();

  const unifiedPkg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'packages/valdevra/package.json'), 'utf8')
  ) as { version: string };
  assert.equal(repo.latestAdr, 'ADR-416');
  assert.equal(repo.releaseVersion, unifiedPkg.version);
  assert.equal(repo.adrCount, adrFiles.length);
  assert.equal(DEFAULT_VERIFICATION_EVIDENCE.rootTestsCount, 71);
  assert.equal(DEFAULT_VERIFICATION_EVIDENCE.rootTestsPassed, 71);
  assert.equal(DEFAULT_VERIFICATION_EVIDENCE.workflowTestsPassed, 13);
  assert.equal(DEFAULT_VERIFICATION_EVIDENCE.workspaceTestsCount, 641);
});

test('analytics overview exposes all 53 scored requirements with exact P0/P1/P2 open gate contracts', () => {
  const svc = createAnalyticsDashboardService();
  const overview = svc.getOverview();
  assert.equal(overview.requirements.length, 53);

  const openGates = overview.requirements.filter(
    (req) => req.status !== 'VERIFIED' || req.blockers.length > 0
  );
  assert.equal(openGates.length, 8);
  assert.equal(openGates.filter((req) => req.priority === 'P0').length, 0);
  assert.equal(openGates.filter((req) => req.priority === 'P1').length, 5);
  assert.equal(openGates.filter((req) => req.priority === 'P2').length, 3);

  for (const gate of openGates) {
    const missingEvidence = gate.requiredEvidence.filter((e) => !gate.actualEvidence.includes(e));
    assert.ok(gate.blockers.length > 0, `Expected explicit blocker note on open gate ${gate.id}`);
    assert.ok(missingEvidence.length > 0, `Expected missingEvidence on open gate ${gate.id}`);
    assert.notEqual(gate.proLevel, 'PRO-5');
  }
});

test('formatAnalyticsOverviewMarkdown includes open P1/P2 external gates and honest repository/CI boundaries', () => {
  const svc = createAnalyticsDashboardService();
  const overview = svc.getOverview();
  const md = formatAnalyticsOverviewMarkdown(overview);

  assert.ok(md.includes('## Open External & Operational Gates (8)'));
  assert.ok(md.includes('`REQ-05-PRO` [P1] (DOM-05, PARTIAL, 77.5%)'));
  assert.ok(md.includes('`REQ-36-PRO` [P2] (DOM-36, PARTIAL, 77.5%)'));
  assert.ok(md.includes('hostedCiVerified=false, npmPublished=false'));
  assert.ok(md.includes('unavailable (no .git metadata in workspace)'));
});
