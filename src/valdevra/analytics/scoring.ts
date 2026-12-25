import {
  WEIGHTING_POLICY,
  type ComponentNodeDefinition,
  type DomainDefinition,
  type DomainScoreSummary,
  type EvidenceFlag,
  type FrameworkRequirementRecord,
  type GlobalFrameworkMetrics,
  type PriorityTier,
  type ProMaturityLevel,
  type ScoredComponentNode,
  type ScoredRequirement,
  type WeightBreakdown,
} from './types.ts';

function roundPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Number(value.toFixed(1))));
}

export function computeRequirementWeight(weights: WeightBreakdown): number {
  const weighted =
    weights.importance * WEIGHTING_POLICY.importance +
    weights.complexity * WEIGHTING_POLICY.complexity +
    weights.risk * WEIGHTING_POLICY.risk +
    weights.dependency * WEIGHTING_POLICY.dependency +
    weights.userValue * WEIGHTING_POLICY.userValue;
  return Number.isFinite(weighted) && weighted > 0 ? weighted : 1;
}

export function normalizeWeights(rawWeights: readonly number[]): number[] {
  if (rawWeights.length === 0) return [];
  const clean = rawWeights.map((w) => (Number.isFinite(w) && w > 0 ? w : 1));
  const total = clean.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return clean.map(() => 1 / clean.length);
  return clean.map((w) => w / total);
}

export function classifyProLevel(
  readinessPct: number,
  implementationPct: number,
  hasOpenMandatoryBlocker: boolean,
  hasProductionEvidence: boolean
): ProMaturityLevel {
  if (implementationPct <= 0) return 'PRO-0';
  if (implementationPct < 20) return 'PRO-1';
  if (readinessPct < 40) return 'PRO-2';
  if (readinessPct < 60) return 'PRO-3';
  if (readinessPct < 80) return 'PRO-4';
  if (!hasOpenMandatoryBlocker && hasProductionEvidence && readinessPct >= 100) {
    return 'PRO-5';
  }
  return 'PRO-4';
}

function evidenceRatio(
  required: readonly EvidenceFlag[],
  actual: readonly EvidenceFlag[],
  subset: readonly EvidenceFlag[]
): number {
  const target = required.filter((flag) => subset.includes(flag));
  if (target.length === 0) return 100;
  const actualSet = new Set(actual);
  const satisfied = target.filter((flag) => actualSet.has(flag)).length;
  return roundPct((satisfied / target.length) * 100);
}

export function scoreRequirements(
  records: readonly FrameworkRequirementRecord[]
): ScoredRequirement[] {
  const rawWeights = records.map((r) => computeRequirementWeight(r.weights));
  const normalized = normalizeWeights(rawWeights);

  return records.map((req, idx) => {
    const actualSet = new Set(req.actualEvidence);
    const hasImpl = actualSet.has('IMPLEMENTED');
    const isBlocked = req.status === 'BLOCKED' || req.blockers.length > 0;

    let implementationPct = 0;
    if (req.status === 'MISSING' || req.status === 'PLANNED' || req.status === 'IN DESIGN') {
      implementationPct = 0;
    } else if (!hasImpl) {
      implementationPct = 0;
    } else if (req.status === 'IN PROGRESS' || req.status === 'PARTIAL') {
      const nonProdTotal = Math.max(
        1,
        req.requiredEvidence.filter((f) => f !== 'PRODUCTION_VERIFIED').length
      );
      const nonProdDone = req.requiredEvidence.filter(
        (f) => f !== 'PRODUCTION_VERIFIED' && actualSet.has(f)
      ).length;
      implementationPct = Math.min(90, Math.max(35, roundPct((nonProdDone / nonProdTotal) * 100)));
    } else {
      implementationPct = 100;
    }

    const verificationPct =
      implementationPct <= 0
        ? 0
        : evidenceRatio(req.requiredEvidence, req.actualEvidence, [
            'UNIT_TESTED',
            'INTEGRATION_TESTED',
            'BROWSER_TESTED',
            'SECURITY_VERIFIED',
            'PERFORMANCE_VERIFIED',
            'COMPATIBILITY_VERIFIED',
          ]);

    const integrationPct =
      implementationPct <= 0
        ? 0
        : evidenceRatio(req.requiredEvidence, req.actualEvidence, [
            'INTEGRATION_TESTED',
            'COMPATIBILITY_VERIFIED',
          ]);

    const docQuality = evidenceRatio(req.requiredEvidence, req.actualEvidence, [
      'DOCUMENTED',
      'SECURITY_VERIFIED',
      'COMPATIBILITY_VERIFIED',
    ]);
    const qualityPct =
      implementationPct <= 0
        ? 0
        : roundPct(implementationPct * 0.35 + verificationPct * 0.35 + docQuality * 0.3);

    const hasProd = actualSet.has('PRODUCTION_VERIFIED');
    const requiresProd = req.requiredEvidence.includes('PRODUCTION_VERIFIED');

    let readinessPct =
      implementationPct <= 0
        ? 0
        : roundPct(
            implementationPct * 0.25 +
              verificationPct * 0.35 +
              integrationPct * 0.2 +
              (requiresProd ? (hasProd ? 100 : 0) : 100) * 0.2
          );

    // Gating rule: never show 100% readiness if any blocker or missing mandatory evidence exists
    if (isBlocked || req.status === 'PARTIAL' || req.status === 'MISSING') {
      readinessPct = Math.min(readinessPct, isBlocked ? 79.9 : 85);
    }

    const gatedByBlocker =
      isBlocked ||
      ((req.priority === 'P0' || req.priority === 'P1') && readinessPct < 100);

    const proLevel = classifyProLevel(
      readinessPct,
      implementationPct,
      isBlocked || req.priority === 'P0' || req.priority === 'P1' ? gatedByBlocker : false,
      !requiresProd || hasProd
    );

    return {
      ...req,
      rawWeight: roundPct(rawWeights[idx]),
      normalizedWeight: Number(normalized[idx].toFixed(6)),
      implementationPct,
      verificationPct,
      integrationPct,
      qualityPct,
      readinessPct,
      proLevel,
      gatedByBlocker,
    };
  });
}

function weightedAverage<T extends { rawWeight: number }>(
  items: readonly T[],
  picker: (item: T) => number
): number {
  if (items.length === 0) return 0;
  let weightSum = 0;
  let scoreSum = 0;
  for (const item of items) {
    const w = item.rawWeight > 0 ? item.rawWeight : 1;
    weightSum += w;
    scoreSum += picker(item) * w;
  }
  return weightSum <= 0 ? 0 : roundPct(scoreSum / weightSum);
}

export function aggregateDomainScores(
  domains: readonly DomainDefinition[],
  scoredRequirements: readonly ScoredRequirement[]
): DomainScoreSummary[] {
  return domains.map((domain) => {
    const domainReqs = scoredRequirements.filter((r) => r.domainId === domain.id);
    const funcReqs = domainReqs.filter((r) => r.kind === 'functionality');
    const proReqs = domainReqs.filter((r) => r.kind === 'pro');
    const proPool = proReqs.length > 0 ? proReqs : domainReqs;

    const functionalCompletenessPct =
      funcReqs.length > 0
        ? weightedAverage(funcReqs, (r) => r.implementationPct)
        : weightedAverage(domainReqs, (r) => r.implementationPct);

    const proImplementationPct = weightedAverage(proPool, (r) => r.implementationPct);
    const proVerificationPct = weightedAverage(proPool, (r) => r.verificationPct);
    const proIntegrationPct = weightedAverage(proPool, (r) => r.integrationPct);
    const proQualityPct = weightedAverage(proPool, (r) => r.qualityPct);
    let proReadinessPct = weightedAverage(proPool, (r) => r.readinessPct);

    const mandatoryIncomplete = domainReqs.some(
      (r) =>
        (r.priority === 'P0' || r.priority === 'P1') &&
        (r.status === 'MISSING' ||
          r.status === 'BLOCKED' ||
          r.blockers.length > 0 ||
          r.readinessPct < 100)
    );
    const hasBlockers = domain.blockers.length > 0 || mandatoryIncomplete;

    if (hasBlockers && proReadinessPct >= 100) {
      proReadinessPct = 85;
    }

    const hasProd = proPool.every(
      (r) =>
        !r.requiredEvidence.includes('PRODUCTION_VERIFIED') ||
        r.actualEvidence.includes('PRODUCTION_VERIFIED')
    );

    const proLevel = classifyProLevel(
      proReadinessPct,
      proImplementationPct,
      hasBlockers,
      hasProd
    );

    return {
      ...domain,
      functionalCompletenessPct,
      proImplementationPct,
      proVerificationPct,
      proIntegrationPct,
      proQualityPct,
      proReadinessPct,
      proLevel,
      requirementCount: funcReqs.length,
      proRequirementCount: proReqs.length,
      verifiedCount: domainReqs.filter((r) => r.status === 'VERIFIED').length,
      blockedCount: domainReqs.filter(
        (r) => r.status === 'BLOCKED' || r.blockers.length > 0
      ).length,
    };
  });
}

export function scoreComponentTree(
  components: readonly ComponentNodeDefinition[],
  scoredRequirements: readonly ScoredRequirement[]
): ScoredComponentNode[] {
  const byId = new Map(scoredRequirements.map((r) => [r.id, r]));

  return components.map((comp) => {
    const funcReqs = comp.functionalityRequirements
      .map((id) => byId.get(id))
      .filter((r): r is ScoredRequirement => Boolean(r));
    const proReqs = comp.proRequirements
      .map((id) => byId.get(id))
      .filter((r): r is ScoredRequirement => Boolean(r));

    const allReqs = [...funcReqs, ...proReqs];
    const hasEvidence = new Set(comp.evidence);

    const functionalCompletenessPct =
      funcReqs.length > 0
        ? weightedAverage(funcReqs, (r) => r.implementationPct)
        : hasEvidence.has('IMPLEMENTED')
          ? 100
          : 0;

    const implementationPct =
      proReqs.length > 0
        ? weightedAverage(proReqs, (r) => r.implementationPct)
        : functionalCompletenessPct;
    const verificationPct =
      allReqs.length > 0
        ? weightedAverage(allReqs, (r) => r.verificationPct)
        : hasEvidence.has('UNIT_TESTED')
          ? 100
          : 0;
    const integrationPct =
      allReqs.length > 0
        ? weightedAverage(allReqs, (r) => r.integrationPct)
        : hasEvidence.has('INTEGRATION_TESTED')
          ? 100
          : 0;
    const qualityPct =
      allReqs.length > 0 ? weightedAverage(allReqs, (r) => r.qualityPct) : 85;
    let readinessPct =
      allReqs.length > 0 ? weightedAverage(allReqs, (r) => r.readinessPct) : 80;

    const hasPendingMandatory =
      comp.mandatoryPendingCount > 0 ||
      comp.knownLimitations.length > 0 ||
      allReqs.some((r) => r.gatedByBlocker);

    if (hasPendingMandatory && readinessPct >= 100) {
      readinessPct = 85;
    }

    const proMaturity = classifyProLevel(
      readinessPct,
      implementationPct,
      hasPendingMandatory,
      hasEvidence.has('PRODUCTION_VERIFIED')
    );

    const remainingCount =
      comp.mandatoryPendingCount +
      allReqs.filter((r) => r.readinessPct < 100 || r.status !== 'VERIFIED').length;

    return {
      ...comp,
      proMaturity,
      functionalCompletenessPct,
      implementationPct,
      verificationPct,
      integrationPct,
      qualityPct,
      readinessPct,
      remainingCount,
    };
  });
}

export function computeGlobalMetrics(
  domains: readonly DomainScoreSummary[],
  components: readonly ScoredComponentNode[],
  requirements: readonly ScoredRequirement[],
  counts: { totalSubsystems: number; totalModules: number }
): {
  globalMetrics: GlobalFrameworkMetrics;
  domainProDistribution: Record<ProMaturityLevel, number>;
  proDistribution: Record<ProMaturityLevel, number>;
  priorityDistribution: Record<PriorityTier, number>;
} {
  const funcReqs = requirements.filter((r) => r.kind === 'functionality');
  const proReqs = requirements.filter((r) => r.kind === 'pro');

  const coreUi = components.filter((c) => c.kind === 'core-ui').length;
  const proUi = components.filter((c) => c.kind === 'pro-ui').length;
  const primitives = components.filter((c) => c.kind === 'rendering-primitive').length;

  const domainProDistribution: Record<ProMaturityLevel, number> = {
    'PRO-0': 0,
    'PRO-1': 0,
    'PRO-2': 0,
    'PRO-3': 0,
    'PRO-4': 0,
    'PRO-5': 0,
    'PRO-6': 0,
  };
  for (const d of domains) {
    domainProDistribution[d.proLevel] += 1;
  }

  const proDistribution: Record<ProMaturityLevel, number> = {
    'PRO-0': 0,
    'PRO-1': 0,
    'PRO-2': 0,
    'PRO-3': 0,
    'PRO-4': 0,
    'PRO-5': 0,
    'PRO-6': 0,
  };
  for (const c of components) {
    proDistribution[c.proMaturity] += 1;
  }

  const priorityDistribution: Record<PriorityTier, number> = {
    P0: 0,
    P1: 0,
    P2: 0,
    P3: 0,
  };
  for (const r of requirements) {
    if (r.readinessPct < 100 || r.status !== 'VERIFIED') {
      priorityDistribution[r.priority] += 1;
    }
  }

  const implementedRequirements = requirements.filter((r) => r.implementationPct === 100).length;
  const verifiedRequirements = requirements.filter((r) => r.status === 'VERIFIED').length;
  const integratedRequirements = requirements.filter((r) => r.integrationPct === 100).length;
  const productionReadyRequirements = requirements.filter(
    (r) => r.readinessPct === 100 && !r.gatedByBlocker
  ).length;
  const blockedRequirements = requirements.filter(
    (r) => r.status === 'BLOCKED' || r.blockers.length > 0
  ).length;
  const remainingRequirements = requirements.length - productionReadyRequirements;

  return {
    globalMetrics: {
      totalDomains: domains.length,
      totalSubsystems: counts.totalSubsystems,
      totalModules: counts.totalModules,
      totalNativeUiComponents: coreUi + proUi,
      coreUiComponents: coreUi,
      proUiComponents: proUi,
      coreRenderingPrimitives: primitives,
      totalFunctionalityRequirements: funcReqs.length,
      totalProRequirements: proReqs.length,
      implementedRequirements,
      verifiedRequirements,
      integratedRequirements,
      productionReadyRequirements,
      blockedRequirements,
      remainingRequirements,
      functionalCompletenessPct: weightedAverage(funcReqs, (r) => r.implementationPct),
      frameworkVerificationPct: weightedAverage(funcReqs, (r) => r.verificationPct),
      frameworkIntegrationPct: weightedAverage(funcReqs, (r) => r.integrationPct),
      frameworkProductionReadinessPct: weightedAverage(funcReqs, (r) => r.readinessPct),
      proImplementationPct: weightedAverage(proReqs, (r) => r.implementationPct),
      proVerificationPct: weightedAverage(proReqs, (r) => r.verificationPct),
      proIntegrationPct: weightedAverage(proReqs, (r) => r.integrationPct),
      proEngineeringQualityPct: weightedAverage(proReqs, (r) => r.qualityPct),
      proProductionReadinessPct: weightedAverage(proReqs, (r) => r.readinessPct),
    },
    domainProDistribution,
    proDistribution,
    priorityDistribution,
  };
}
