export type RequirementStatus =
  | 'MISSING'
  | 'PLANNED'
  | 'IN DESIGN'
  | 'IN PROGRESS'
  | 'PARTIAL'
  | 'IMPLEMENTED'
  | 'INTEGRATION'
  | 'TESTING'
  | 'VERIFIED'
  | 'BLOCKED'
  | 'DEPRECATED';

export type EvidenceFlag =
  | 'DOCUMENTED'
  | 'IMPLEMENTED'
  | 'UNIT_TESTED'
  | 'INTEGRATION_TESTED'
  | 'BROWSER_TESTED'
  | 'SECURITY_VERIFIED'
  | 'PERFORMANCE_VERIFIED'
  | 'COMPATIBILITY_VERIFIED'
  | 'PRODUCTION_VERIFIED';

export type ProMaturityLevel =
  | 'PRO-0'
  | 'PRO-1'
  | 'PRO-2'
  | 'PRO-3'
  | 'PRO-4'
  | 'PRO-5'
  | 'PRO-6';

export type PriorityTier = 'P0' | 'P1' | 'P2' | 'P3';

export type RequirementKind = 'functionality' | 'pro';

export type HierarchyNodeType =
  | 'framework'
  | 'domain'
  | 'category'
  | 'subsystem'
  | 'module'
  | 'component'
  | 'subcomponent';

export type SnapshotChangeKind =
  | 'ADDED'
  | 'IMPROVED'
  | 'FIXED'
  | 'NEWLY_VERIFIED'
  | 'REMOVED'
  | 'DEPRECATED'
  | 'REGRESSED'
  | 'UNCHANGED'
  | 'BLOCKED'
  | 'REOPENED';

export interface WeightBreakdown {
  /** Relative scale 1..100 */
  readonly importance: number;
  /** Relative scale 1..100 */
  readonly complexity: number;
  /** Relative scale 1..100 */
  readonly risk: number;
  /** Relative scale 1..100 */
  readonly dependency: number;
  /** Relative scale 1..100 */
  readonly userValue: number;
}

export const WEIGHTING_POLICY = Object.freeze({
  importance: 0.35,
  complexity: 0.2,
  risk: 0.2,
  dependency: 0.15,
  userValue: 0.1,
} as const);

export interface FrameworkRequirementRecord {
  readonly id: string;
  readonly domainId: string;
  readonly parentId: string;
  readonly kind: RequirementKind;
  readonly priority: PriorityTier;
  readonly title: string;
  readonly objective: string;
  readonly userBehavior: string;
  readonly apiContract: string;
  readonly expectedInputs: string;
  readonly expectedOutputs: string;
  readonly failureBehavior: string;
  readonly boundaryCases: string;
  readonly securityConstraints: string;
  readonly performanceExpectations: string;
  readonly compatibilityRequirements: string;
  readonly lifecycleCleanup: string;
  readonly testScenarios: readonly string[];
  readonly acceptanceCriteria: readonly string[];
  readonly requiredEvidence: readonly EvidenceFlag[];
  readonly actualEvidence: readonly EvidenceFlag[];
  readonly status: RequirementStatus;
  readonly weights: WeightBreakdown;
  readonly sourceFiles: readonly string[];
  readonly testFiles: readonly string[];
  readonly blockers: readonly string[];
}

export interface ScoredRequirement extends FrameworkRequirementRecord {
  readonly rawWeight: number;
  readonly normalizedWeight: number;
  readonly implementationPct: number;
  readonly verificationPct: number;
  readonly integrationPct: number;
  readonly qualityPct: number;
  readonly readinessPct: number;
  readonly proLevel: ProMaturityLevel;
  readonly gatedByBlocker: boolean;
}

export interface ComponentNodeDefinition {
  readonly id: string;
  readonly parentId: string;
  readonly domainId: string;
  readonly nodeType: HierarchyNodeType;
  readonly kind: 'rendering-primitive' | 'core-ui' | 'pro-ui' | 'subsystem';
  readonly name: string;
  readonly exportPackage: string;
  readonly sourcePath: string;
  readonly subcomponents: readonly string[];
  readonly functionalityRequirements: readonly string[];
  readonly proRequirements: readonly string[];
  readonly evidence: readonly EvidenceFlag[];
  readonly knownLimitations: readonly string[];
  readonly lastVerifiedRef: string;
  readonly mandatoryPendingCount: number;
}

export interface ScoredComponentNode extends ComponentNodeDefinition {
  readonly proMaturity: ProMaturityLevel;
  readonly functionalCompletenessPct: number;
  readonly implementationPct: number;
  readonly verificationPct: number;
  readonly integrationPct: number;
  readonly qualityPct: number;
  readonly readinessPct: number;
  readonly remainingCount: number;
}

export interface DomainDefinition {
  readonly id: string;
  readonly number: number;
  readonly name: string;
  readonly categoryCrosswalk: string;
  readonly primaryModules: readonly string[];
  readonly status: RequirementStatus;
  readonly blockers: readonly string[];
  readonly architectureNotes: string;
}

export interface DomainScoreSummary extends DomainDefinition {
  readonly functionalCompletenessPct: number;
  readonly proImplementationPct: number;
  readonly proVerificationPct: number;
  readonly proIntegrationPct: number;
  readonly proQualityPct: number;
  readonly proReadinessPct: number;
  readonly proLevel: ProMaturityLevel;
  readonly requirementCount: number;
  readonly proRequirementCount: number;
  readonly verifiedCount: number;
  readonly blockedCount: number;
}

export interface CrossSubsystemIntegration {
  readonly id: string;
  readonly workflow: string;
  readonly involvedDomains: readonly string[];
  readonly status: 'VERIFIED' | 'PARTIAL' | 'MISSING';
  readonly testEvidence: readonly string[];
  readonly openGap: string | null;
}

export interface RepositoryStateMetadata {
  readonly repository: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly parentSha: string;
  readonly gitAvailable: boolean;
  readonly releaseVersion: string;
  readonly latestAdr: string;
  readonly adrCount: number;
  readonly nodeVersion: string;
  readonly auditTimestamp: string;
}

export interface VerificationEvidenceSummary {
  readonly scope: 'local-workspace' | 'hosted-ci';
  readonly typecheckStrictPassed: boolean | null;
  readonly declarationsPassed: boolean | null;
  readonly rootTestsCount: number;
  readonly rootTestsPassed: number;
  readonly workspaceTestsCount: number;
  readonly workspaceTestsPassed: number;
  readonly compatibilityTestsCount: number;
  readonly compatibilityTestsPassed: number;
  readonly docsTestsPassed: number;
  readonly workflowTestsPassed: number;
  readonly packCheckPassed: boolean | null;
  readonly productionSmokePassed: boolean | null;
  readonly browserAuditPassed: boolean | null;
  readonly hostedCiVerified: boolean;
  readonly npmPublished: boolean;
}

export interface GlobalFrameworkMetrics {
  readonly totalDomains: number;
  readonly totalSubsystems: number;
  readonly totalModules: number;
  readonly totalNativeUiComponents: number;
  readonly coreUiComponents: number;
  readonly proUiComponents: number;
  readonly coreRenderingPrimitives: number;
  readonly totalFunctionalityRequirements: number;
  readonly totalProRequirements: number;
  readonly implementedRequirements: number;
  readonly verifiedRequirements: number;
  readonly integratedRequirements: number;
  readonly productionReadyRequirements: number;
  readonly blockedRequirements: number;
  readonly remainingRequirements: number;
  readonly functionalCompletenessPct: number;
  readonly frameworkVerificationPct: number;
  readonly frameworkIntegrationPct: number;
  readonly frameworkProductionReadinessPct: number;
  readonly proImplementationPct: number;
  readonly proVerificationPct: number;
  readonly proIntegrationPct: number;
  readonly proEngineeringQualityPct: number;
  readonly proProductionReadinessPct: number;
}

export interface AnalyticsSnapshot {
  readonly snapshotId: string;
  readonly sequence: number;
  readonly label: string;
  readonly timestamp: string;
  readonly repository: RepositoryStateMetadata;
  readonly verification: VerificationEvidenceSummary;
  readonly globalMetrics: GlobalFrameworkMetrics;
  readonly domainProDistribution: Readonly<Record<ProMaturityLevel, number>>;
  readonly proDistribution: Readonly<Record<ProMaturityLevel, number>>;
  readonly priorityDistribution: Readonly<Record<PriorityTier, number>>;
  readonly domains: readonly DomainScoreSummary[];
  readonly components: readonly ScoredComponentNode[];
  readonly requirements: readonly ScoredRequirement[];
  readonly integrations: readonly CrossSubsystemIntegration[];
}

export interface RequirementChangeEntry {
  readonly requirementId: string;
  readonly domainId: string;
  readonly title: string;
  readonly kind: RequirementKind;
  readonly priority: PriorityTier;
  readonly classification: SnapshotChangeKind;
  readonly previousScore: number | null;
  readonly currentScore: number | null;
  readonly scoreDelta: number;
  readonly previousStatus: RequirementStatus | null;
  readonly currentStatus: RequirementStatus | null;
  readonly sourceFilesChanged: readonly string[];
  readonly commitRef: string;
  readonly testEvidence: readonly string[];
  readonly reason: string;
}

export interface SnapshotDiffReport {
  readonly previousSnapshotId: string;
  readonly currentSnapshotId: string;
  readonly previousTimestamp: string;
  readonly currentTimestamp: string;
  readonly counts: Readonly<Record<SnapshotChangeKind, number>>;
  readonly metricDeltas: {
    readonly functionalCompletenessDelta: number;
    readonly proImplementationDelta: number;
    readonly proVerificationDelta: number;
    readonly proIntegrationDelta: number;
    readonly proQualityDelta: number;
    readonly proReadinessDelta: number;
  };
  readonly regressions: readonly RequirementChangeEntry[];
  readonly newBlockers: readonly string[];
  readonly resolvedBlockers: readonly string[];
  readonly changes: readonly RequirementChangeEntry[];
}
