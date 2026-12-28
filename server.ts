import crypto from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import {
  attachGracefulShutdown,
  auditAccessibilityHtml,
  auditSecurityConfig,
  auditSeoMetadata,
  buildAssetManifest,
  buildAssetManifestAsync,
  buildCspHeader,
  buildSecurityHeaders,
  buildHreflangAlternates,
  buildStaticSite,
  captureBenchmarkSnapshot,
  compileAppRoutes,
  compileCssModule,
  compileFileRoutes,
  compileValdevraProject,
  compileValdevraSource,
  createAuditLog,
  createBreadcrumbJsonLd,
  createCapabilityRegistry,
  createContainer,
  createCsrfTokenManager,
  createDataLoader,
  createDeploymentPlan,
  createEnvSecretProvider,
  createEventBus,
  createForm,
  createI18n,
  createIsrEngine,
  createJobQueue,
  createLogger,
  createMetricsRegistry,
  createMigrationRunner,
  createOrganizationJsonLd,
  createPasswordHasher,
  createPipeline,
  createRepository,
  createRequestSigner,
  createRouter,
  createScheduler,
  createSecretManager,
  createStyleRegistry,
  createTagCache,
  createTenantRegistry,
  createToken,
  createTracer,
  createValdevraApp,
  defineCapability,
  defineClientReference,
  defineComponent,
  defineConfig,
  defineCssPlugin,
  defineDesignTokens,
  defineEndpoint,
  defineEnv,
  defineExtensionPoint,
  defineGraphqlSchema,
  definePage,
  defineServerAction,
  defineStaticRoute,
  detectLocaleFromRequest,
  escapeHtml,
  executeGraphql,
  extractCriticalCss,
  For,
  generateCspNonce,
  generateOpenApiSpec,
  generateRobotsTxt,
  generateSitemapIndexXml,
  generateSitemapXml,
  generateTypeScriptClient,
  graphqlMutation,
  graphqlQuery,
  h,
  mergePageMetadata,
  mountEndpoints,
  normalizeCanonicalUrl,
  processCss,
  renderAssetPreloadTags,
  renderRscFlightStream,
  renderSeoHeadTags,
  renderStreamingSsr,
  renderValdevraPage,
  renderViewToString,
  resolveSafePath,
  resolveTenantFromRequest,
  rscElement,
  rscSuspense,
  runBuiltInFrameworkTests,
  runUniversalCoreAudit,
  safeJsonParse,
  sanitizeHtmlSubset,
  sanitizeObjectKeys,
  sanitizeUrl,
  scopeCss,
  Show,
  validateOutboundUrl,
  validateUploadFile,
  ValdevraCapabilityError,
  ValdevraHttpError,
  ValdevraSecurityError,
  ValdevraTenantError,
  VALDEVRA_RELEASE,
  v,
  validateFormFiles,
  createRealtimeHub,
  type CompilerDefineValue,
  type CompilerTarget,
  type DataLoader,
  type DeployPlatform,
  type FormFileInputLike,
  type ProjectModuleInput,
  type TenantRecord,
} from './src/valdevra/index.ts';
import { createServerAiPlatform } from './src/valdevra/aiServerRuntime.ts';
import {
  createEncryptedSecretStore,
  createIntegrationRegistry,
  INTEGRATION_CATEGORIES,
  INTEGRATION_ENVIRONMENTS,
  STANDARD_INTEGRATION_MANIFESTS,
  type IntegrationCategory,
  type IntegrationEnvironment,
} from './src/valdevra/integrations.ts';
import { createAnalyticsDashboardService } from './src/valdevra/analytics/index.ts';
import { parseGraphqlDocument } from './src/valdevra/graphql.ts';
import { CONTROL_CHAR_RE, hasHttpUserinfo, UNSAFE_KEYS } from './src/valdevra/htmlInternals.ts';
import { formatErrorMessage, setOwn } from './src/valdevra/runtimeInternals.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = defineEnv({
  HOST: v.string().min(1).default('0.0.0.0'),
  PORT: v.number().int().min(1).max(65535).default(3000),
  NODE_ENV: v.enum(['development', 'production', 'test']).default('development'),
  FLY_REGION: v.string().default('local-node'),
});
const HOST = env.HOST;
const PORT = env.PORT;
const IS_PROD = env.NODE_ENV === 'production';
const logger = createLogger({ service: 'valdevra-pro-server', minLevel: 'info' });

function resolveSafeOrigin(req: express.Request, fallbackPort: number): string {
  const rawHost = (req.get('host') ?? '').trim();
  const hostMatch = /^((?:[a-zA-Z0-9.-]+|\[[0-9a-fA-F:]+\]))(?::(\d{1,5}))?$/.exec(rawHost);
  const rawPort = hostMatch?.[2];
  const portNum = rawPort !== undefined ? Number(rawPort) : undefined;
  const isPortValid =
    portNum === undefined || (portNum >= 1 && portNum <= 65535 && !rawPort!.startsWith('0'));
  const safeHost = hostMatch && isPortValid ? rawHost : `localhost:${fallbackPort}`;
  const protocol = req.protocol === 'https' ? 'https' : 'http';
  return `${protocol}://${safeHost}`;
}

function sanitizeIncomingHeaders(rawHeaders: http.IncomingHttpHeaders): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [k, val] of Object.entries(rawHeaders)) {
    const lower = k.toLowerCase();
    if (UNSAFE_KEYS.has(lower) || CONTROL_CHAR_RE.test(k)) continue;
    const joined = typeof val === 'string' ? val : Array.isArray(val) ? val.join(', ') : '';
    if (!joined || CONTROL_CHAR_RE.test(joined)) continue;
    setOwn(headers, lower, joined);
  }
  return headers;
}

function sanitizeRequestPathForLog(rawUrl: unknown, maxLen = 256): string {
  if (typeof rawUrl !== 'string') return '/';
  return rawUrl.replace(/[\x00-\x1f\x7f]/g, '').slice(0, maxLen) || '/';
}

function sanitizeTraceLabel(method: string, originalUrl: unknown): string {
  const safeMethod = method.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 16) || 'REQUEST';
  return `${safeMethod} ${sanitizeRequestPathForLog(originalUrl)}`;
}

function isValidHttpUrl(raw: string): boolean {
  if (typeof raw !== 'string' || CONTROL_CHAR_RE.test(raw)) return false;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed) || hasHttpUserinfo(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function isValidCanonicalUrl(raw: string): boolean {
  if (typeof raw !== 'string' || CONTROL_CHAR_RE.test(raw)) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  return isValidHttpUrl(trimmed);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasControlCharsInStringFields(
  record: Record<string, unknown>,
  keys: readonly string[]
): boolean {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === 'string' && CONTROL_CHAR_RE.test(val)) {
      return true;
    }
    if (Array.isArray(val) && val.some((item) => typeof item === 'string' && CONTROL_CHAR_RE.test(item))) {
      return true;
    }
  }
  return false;
}

function hasControlCharsInRecordKeys(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  return Object.keys(value).some((key) => CONTROL_CHAR_RE.test(key));
}

function hasControlCharsInRecordValues(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  return Object.values(value).some((val) => typeof val === 'string' && CONTROL_CHAR_RE.test(val));
}

function asyncRoute(
  handler: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

let entityIdSeq = 0;
function nextEntityId(prefix: string): string {
  entityIdSeq = (entityIdSeq + 1) % 1_679_616;
  return `${prefix}_${Date.now().toString(36)}_${entityIdSeq.toString(36)}`;
}

function resolveMetricRouteLabel(req: express.Request): string {
  const matchedRoute = req.route as { path?: unknown } | undefined;
  if (matchedRoute && typeof matchedRoute.path === 'string') {
    return `${req.method} ${req.baseUrl}${matchedRoute.path}`;
  }
  return `${req.method} :unmatched`;
}

async function pipeWebStreamToResponse(
  stream: ReadableStream<Uint8Array>,
  res: express.Response,
  options: { signal?: AbortSignal; onFinally?: () => void } = {}
): Promise<void> {
  const reader = stream.getReader();
  let closed = res.destroyed || res.writableEnded || Boolean(options.signal?.aborted);
  const cancelReader = () => {
    closed = true;
    void reader.cancel().catch(() => undefined);
  };
  const onClose = () => cancelReader();
  res.on('close', onClose);
  options.signal?.addEventListener('abort', cancelReader, { once: true });

  try {
    while (!closed && !res.writableEnded && !res.destroyed) {
      const { value, done } = await reader.read();
      if (done || closed || res.writableEnded || res.destroyed) break;
      const canContinue = res.write(value);
      if (!canContinue && !closed && !res.writableEnded && !res.destroyed) {
        await Promise.race([
          once(res, 'drain').catch(() => undefined),
          once(res, 'close').catch(() => undefined),
        ]);
      }
    }
  } finally {
    res.off('close', onClose);
    options.signal?.removeEventListener('abort', cancelReader);
    options.onFinally?.();
    await reader.cancel().catch(() => undefined);
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
}

// 1. DI Service Container backed by @valdevra/core
interface RuntimeTelemetryService {
  getUptimeSec(): number;
  incrementRequests(): number;
  getRequestCount(): number;
}

const TelemetryToken = createToken<RuntimeTelemetryService>('RuntimeTelemetry');
const RegistryMetaToken = createToken<{ framework: string; release: string; region: string }>(
  'RegistryMeta'
);

const serverStartMs = Date.now();
let totalApiRequests = 0;

const serverEventBus = createEventBus<{
  'project:registered': { id: string; name: string; target: string };
}>();

const serverJobQueue = createJobQueue({ concurrency: 2, defaultMaxRetries: 2, baseBackoffMs: 25 });
serverJobQueue.register<{ id: string; name: string }>('warm-edge-cache', async (payload) => {
  return { warmed: payload.name, id: payload.id, completedAt: new Date().toISOString() };
});
serverJobQueue.start(500);

const serverScheduler = createScheduler();
serverScheduler.schedule('heartbeat-sweep', 30_000, () => {
  // Periodic telemetry maintenance sweep
});
serverScheduler.start(5000);

const serverTracer = createTracer({ service: 'valdevra-pro-server', maxTraces: 60 });
const serverMetrics = createMetricsRegistry({ maxSamplesPerMetric: 300 });

const ServerChannelsPoint = defineExtensionPoint<{ transport: string; path: string }>(
  'vwf:channels',
  'Real-time transport endpoints contributed by server plugins'
);

let isServerShuttingDown: () => boolean = () => false;

const vwfApp = createValdevraApp({
  config: { appName: 'valdevra-pro-studio', target: 'node' },
  logLevel: 'warn',
  allowedPluginPermissions: ['ws:channels'],
});
vwfApp
  .registerExtensionPoint(ServerChannelsPoint)
  .registerCapability('runtime:vwf-kernel', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('observability:w3c-tracing', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('observability:prometheus', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('ai:agents-runtime', { version: VALDEVRA_RELEASE, provider: '@valdevra/ai-agents' })
  .registerCapability('ai:mcp-server', { version: VALDEVRA_RELEASE, provider: '@valdevra/ai-protocols' })
  .registerCapability('ai:a2a-protocol', { version: VALDEVRA_RELEASE, provider: '@valdevra/ai-protocols' })
  .registerCapability('ai:guardrails-evals', { version: VALDEVRA_RELEASE, provider: '@valdevra/ai-evals' })
  .registerCapability('tenancy:multi-tenant-engine', { version: VALDEVRA_RELEASE, provider: '@valdevra/server' })
  .registerCapability('artifacts:cloud-s3-gcs', { version: VALDEVRA_RELEASE, provider: '@valdevra/server' })
  .registerCapability('deploy:edge-platforms', { version: VALDEVRA_RELEASE, provider: '@valdevra/cli' })
  .registerCapability('graphql:api-engine', { version: VALDEVRA_RELEASE, provider: '@valdevra/server' })
  .registerCapability('react:rsc-flight', { version: VALDEVRA_RELEASE, provider: '@valdevra/react' })
  .registerCapability('core:native-view', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('routing:ssg-isr', { version: VALDEVRA_RELEASE, provider: '@valdevra/server' })
  .registerCapability('forms:reactive', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('compiler:pipeline', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('styles:scoped-assets', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('i18n:localization', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('seo:a11y-diagnostics', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('security:core-engine', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('observability:pro-analytics', { version: VALDEVRA_RELEASE, provider: '@valdevra/server' })
  .registerHealthCheck('kernel-lifecycle', () => ({
    ok: vwfApp.getPhase() === 'ready',
    detail: `phase=${vwfApp.getPhase()}`,
  }))
  .registerHealthCheck('drain-readiness', () => {
    const draining = isServerShuttingDown();
    return {
      ok: !draining,
      status: draining ? 'unhealthy' : 'healthy',
      detail: draining ? 'draining' : 'accepting-traffic',
    };
  })
  .registerHealthCheck('telemetry-registry', () => ({
    ok: true,
    detail: `traces=${serverTracer.getTraces().length}`,
  }))
  .registerHealthCheck('ws-realtime-hub', () => {
    const rt = realtimeHub.getStats();
    return {
      ok: true,
      detail: `rooms=${rt.activeRooms},connections=${rt.activeConnections},sse=${rt.sseSubscribers}`,
    };
  }, { critical: false })
  .registerModule({ id: 'core-kernel', version: VALDEVRA_RELEASE, sdkVersion: '^1.0.0' })
  .registerModule({ id: 'telemetry-engine', version: VALDEVRA_RELEASE, sdkVersion: '^1.0.0', dependencies: ['core-kernel'] })
  .registerPlugin({
    id: 'ws-realtime-hub',
    name: 'WebSocket Pub-Sub Hub',
    version: VALDEVRA_RELEASE,
    sdkVersion: '^1.0.0',
    requires: ['core-kernel'],
    permissions: ['ws:channels'],
    setup: (ctx) => {
      ctx.assertPermission('ws:channels');
      ctx.contribute(ServerChannelsPoint, { transport: 'ws', path: '/ws/channels' });
      ctx.registerCapability('realtime:ws-pubsub', { version: VALDEVRA_RELEASE, provider: ctx.pluginId });
    },
  });
await vwfApp.start();

const serverAuditLog = createAuditLog({ maxEvents: 120 });
const serverEncryptedVault = createEncryptedSecretStore({
  name: 'encrypted-vault',
  auditLog: serverAuditLog,
});
const serverSecrets = createSecretManager({
  providers: [serverEncryptedVault],
  auditLog: serverAuditLog,
});
const internalWorkbenchSecrets = createSecretManager({
  providers: [createEnvSecretProvider({ prefix: 'VALDEVRA_WORKBENCH_' })],
  auditLog: serverAuditLog,
});
const serverIntegrations = createIntegrationRegistry({
  manifests: STANDARD_INTEGRATION_MANIFESTS,
  secretStore: serverEncryptedVault,
  auditLog: serverAuditLog,
  defaultProjectId: 'valdevra-studio',
  defaultEnvironment: 'development',
});
const serverCapabilities = createCapabilityRegistry({
  auditLog: serverAuditLog,
  maxConcurrentTotal: 32,
});
const serverAnalytics = createAnalyticsDashboardService();
const analyticsSseCleanups = new Set<() => void>();

const serverTenants = createTenantRegistry([
  {
    id: 'tnt_acme_cloud',
    slug: 'acme-cloud',
    name: 'Acme Cloud Systems',
    plan: 'enterprise',
    isolationMode: 'shared-row',
    allowedRegions: ['eu-west', 'us-east'],
    quotas: { maxRequestsPerMinute: 1200, maxStorageBytes: 100 * 1024 * 1024, maxMembers: 100 },
  },
  {
    id: 'tnt_northstar_edge',
    slug: 'northstar-edge',
    name: 'Northstar Edge Labs',
    plan: 'pro',
    isolationMode: 'schema-prefix',
    allowedRegions: ['eu-west'],
    quotas: { maxRequestsPerMinute: 600, maxStorageBytes: 50 * 1024 * 1024, maxMembers: 25 },
  },
]);

serverAuditLog.record({
  category: 'runtime',
  action: 'kernel:boot',
  outcome: 'allowed',
  actorId: 'system',
  resource: vwfApp.config.appName,
  detail: `Valdevra.js Pro v${VALDEVRA_RELEASE} kernel ready`,
});

serverCapabilities.register(
  defineCapability({
    id: 'runtime:health-check',
    namespace: 'runtime',
    version: VALDEVRA_RELEASE,
    description: 'Evaluate live Valdevra kernel and subsystem health checks',
    requiredPermissions: ['runtime:read'],
    inputSchema: v.object({ includeChecks: v.boolean().default(true) }),
    outputSchema: v.object({
      healthy: v.boolean(),
      status: v.string(),
      phase: v.string(),
      checkedAt: v.string(),
      checksCount: v.number(),
    }),
    timeoutMs: 3000,
    execute: async (input, ctx) => {
      ctx.reportProgress(35, 'Probing kernel health checks');
      const health = await vwfApp.checkHealth();
      ctx.reportProgress(100, `Health ${health.status}`);
      return {
        healthy: health.healthy,
        status: health.status,
        phase: health.phase,
        checkedAt: health.timestamp,
        checksCount: input.includeChecks ? Object.keys(health.checks).length : 0,
      };
    },
  })
);

serverCapabilities.register(
  defineCapability({
    id: 'runtime:audit-snapshot',
    namespace: 'runtime',
    version: VALDEVRA_RELEASE,
    description: 'Verify tamper-evident audit hash chain and summarize recent events',
    requiredPermissions: ['audit:read'],
    inputSchema: v.object({ limit: v.number().int().min(1).max(100).default(20) }),
    outputSchema: v.object({
      valid: v.boolean(),
      checkedCount: v.number(),
      recentCount: v.number(),
    }),
    timeoutMs: 2000,
    execute: async (input, ctx) => {
      ctx.reportProgress(50, 'Verifying audit chain integrity');
      const integrity = serverAuditLog.verifyIntegrity();
      const recent = serverAuditLog.query({ limit: input.limit });
      ctx.reportProgress(100, 'Audit snapshot verified');
      return {
        valid: integrity.valid,
        checkedCount: integrity.checkedCount,
        recentCount: recent.length,
      };
    },
  })
);

serverCapabilities.register(
  defineCapability({
    id: 'openapi:build-summary',
    namespace: 'openapi',
    version: VALDEVRA_RELEASE,
    description: 'Compile OpenAPI 3.1 route inventory and schema count',
    requiredPermissions: ['runtime:read'],
    inputSchema: v.object({ title: v.string().default('Valdevra.js Pro Full-Stack API') }),
    outputSchema: v.object({
      title: v.string(),
      endpointsCount: v.number(),
      pathsCount: v.number(),
    }),
    timeoutMs: 2000,
    execute: async (input, ctx) => {
      ctx.reportProgress(50, 'Compiling OpenAPI route inventory');
      const spec = generateOpenApiSpec({
        title: input.title,
        version: VALDEVRA_RELEASE,
        endpoints,
      });
      ctx.reportProgress(100, 'OpenAPI summary ready');
      return {
        title: input.title,
        endpointsCount: endpoints.length,
        pathsCount: Object.keys(spec.paths).length,
      };
    },
  })
);

const container = createContainer()
  .registerValue(RegistryMetaToken, {
    framework: 'Valdevra.js Pro',
    release: VALDEVRA_RELEASE,
    region: env.FLY_REGION,
  })
  .register(
    TelemetryToken,
    () => ({
      getUptimeSec: () => Math.round((Date.now() - serverStartMs) / 1000),
      incrementRequests: () => {
        totalApiRequests += 1;
        return totalApiRequests;
      },
      getRequestCount: () => totalApiRequests,
    }),
    { lifetime: 'singleton', dependencies: [RegistryMetaToken] }
  );

// 2. Compiled Full-Stack Endpoints & SSR Pages (Single Source of Truth)
const HealthResponseSchema = v.object({
  ok: v.boolean(),
  status: v.enum(['healthy', 'degraded', 'unhealthy']).optional(),
  framework: v.string(),
  uptimeSec: v.number(),
  requestsServed: v.number(),
  wsClients: v.number(),
  activeRooms: v.number(),
  capabilities: v.array(v.string()).optional(),
  checks: v.unknown().optional(),
});

const ProjectCreateSchema = v.object({
  name: v.string().trim().min(2).max(50),
  target: v.enum(['edge', 'node', 'static']),
  region: v.enum(['us-east', 'eu-west', 'ap-south']).default('eu-west'),
});

const ProjectResponseSchema = v.object({
  id: v.string(),
  name: v.string(),
  target: v.string(),
  region: v.string(),
  createdAt: v.string(),
});

interface ProvisionedProject {
  id: string;
  name: string;
  target: 'edge' | 'node' | 'static';
  region: 'us-east' | 'eu-west' | 'ap-south';
  createdAt: string;
}

const provisionedProjects: ProvisionedProject[] = [
  {
    id: 'prj_core_01',
    name: 'valdevra-edge-gateway',
    target: 'edge',
    region: 'eu-west',
    createdAt: new Date(serverStartMs).toISOString(),
  },
];

const realtimeHub = createRealtimeHub({
  maxRooms: 200,
  maxMembersPerRoom: 250,
  maxHistoryPerRoom: 50,
  maxSeenIdsPerRoom: 500,
  heartbeatTimeoutMs: 60_000,
});
realtimeHub.startHeartbeatMonitor(30_000);

const serverAi = createServerAiPlatform({
  release: VALDEVRA_RELEASE,
  auditLog: serverAuditLog,
  capabilities: serverCapabilities,
  getProjects: () => provisionedProjects,
  getHealthSummary: async () => {
    const telemetry = container.resolve(TelemetryToken);
    const health = await vwfApp.checkHealth();
    return {
      ok: health.healthy,
      status: health.status,
      uptimeSec: telemetry.getUptimeSec(),
      requestsServed: telemetry.getRequestCount(),
      wsClients: realtimeHub.getStats().activeConnections,
    };
  },
});
await serverAi.seed();

const endpoints = [
  defineEndpoint({
    id: 'getHealth',
    method: 'GET',
    path: '/api/valdevra/health',
    summary: 'Inspect live Valdevra.js server telemetry and WebSocket status',
    tags: ['Runtime'],
    responseSchema: HealthResponseSchema,
    handler: async () => {
      const telemetry = container.resolve(TelemetryToken);
      const meta = container.resolve(RegistryMetaToken);
      const health = await vwfApp.checkHealth();
      const rt = realtimeHub.getStats();
      return {
        ok: health.healthy,
        status: health.status,
        framework: meta.framework,
        uptimeSec: telemetry.getUptimeSec(),
        requestsServed: telemetry.getRequestCount(),
        wsClients: rt.activeConnections,
        activeRooms: rt.activeRooms,
        capabilities: vwfApp.getCapabilities().map((c) => c.id),
        checks: health.checks,
      };
    },
  }),
  defineEndpoint({
    id: 'listProjects',
    method: 'GET',
    path: '/api/valdevra/projects',
    summary: 'List provisioned projects registered in the runtime',
    tags: ['Projects'],
    responseSchema: v.object({
      projects: v.array(ProjectResponseSchema),
    }),
    handler: () => ({ projects: provisionedProjects }),
  }),
  defineEndpoint({
    id: 'createProject',
    method: 'POST',
    path: '/api/valdevra/projects',
    summary: 'Validate and register a new deployment target',
    tags: ['Projects'],
    authRequired: false,
    requestSchema: ProjectCreateSchema,
    responseSchema: ProjectResponseSchema,
    handler: ({ body }) => {
      const created: ProvisionedProject = {
        id: nextEntityId('prj'),
        name: body.name,
        target: body.target,
        region: body.region,
        createdAt: new Date().toISOString(),
      };
      provisionedProjects.unshift(created);
      if (provisionedProjects.length > 25) provisionedProjects.pop();
      serverAuditLog.record({
        category: 'runtime',
        action: 'project:register',
        outcome: 'allowed',
        resource: created.id,
        detail: `${created.name} (${created.target}/${created.region})`,
      });
      serverJobQueue.enqueue('warm-edge-cache', { id: created.id, name: created.name });
      void serverEventBus.emit('project:registered', {
        id: created.id,
        name: created.name,
        target: created.target,
      });
      return created;
    },
  }),
  defineEndpoint({
    id: 'runSelfTests',
    method: 'GET',
    path: '/api/valdevra/tests',
    summary: 'Execute @valdevra/core built-in verification test suite on the Node.js server',
    tags: ['Quality'],
    responseSchema: v.object({
      suiteName: v.string(),
      passed: v.number(),
      failed: v.number(),
      totalDurationMs: v.number(),
    }),
    handler: async () => runBuiltInFrameworkTests(),
  }),
  defineEndpoint({
    id: 'runServerAudit',
    method: 'GET',
    path: '/api/valdevra/audit',
    summary: 'Execute full-stack Node.js, Edge Fetch, and Async Pro core audit suite',
    tags: ['Quality'],
    responseSchema: v.object({
      runtime: v.string(),
      release: v.string(),
      nodeVersion: v.string(),
      passed: v.number(),
      failed: v.number(),
      totalDurationMs: v.number(),
      checks: v.array(v.unknown()),
      serverRuntime: v.object({
        jobStats: v.unknown(),
        scheduledTasks: v.array(v.unknown()),
        eventBusEmissions: v.number(),
        diServices: v.number(),
        wsClients: v.number(),
        vwfPhase: v.string(),
        metrics: v.unknown(),
      }),
    }),
    handler: async () => {
      const report = await runUniversalCoreAudit('node');
      serverAuditLog.record({
        category: 'runtime',
        action: 'audit:universal',
        outcome: report.failed === 0 ? 'allowed' : 'error',
        resource: 'universal-pro-audit',
        metadata: { passed: report.passed, failed: report.failed },
      });
      return {
        ...report,
        nodeVersion: process.version,
        serverRuntime: {
          jobStats: serverJobQueue.getStats(),
          scheduledTasks: serverScheduler.listTasks(),
          eventBusEmissions: serverEventBus.getEmittedCount(),
          diServices: container.inspectGraph().length,
          wsClients: realtimeHub.getStats().activeConnections,
          vwfPhase: vwfApp.getPhase(),
          metrics: serverMetrics.snapshot(),
        },
      };
    },
  }),
  defineEndpoint({
    id: 'invokeCapability',
    method: 'POST',
    path: '/api/valdevra/capabilities/invoke',
    summary: 'Invoke a registered typed capability with schema validation and permission boundaries',
    tags: ['Runtime'],
    requestSchema: v.object({
      id: v.string().trim().min(1),
      input: v.unknown().optional(),
      permissions: v.array(v.string()).optional(),
    }),
    responseSchema: v.object({
      invocationId: v.string(),
      capabilityId: v.string(),
      durationMs: v.number(),
      output: v.unknown(),
      progressEvents: v.array(v.unknown()),
    }),
    handler: async ({ body }) => {
      try {
        return await serverCapabilities.invoke(body.id, body.input ?? {}, {
          actorId: 'studio-inspector',
          grantedPermissions: body.permissions ?? ['runtime:read', 'audit:read'],
        });
      } catch (err) {
        if (err instanceof ValdevraCapabilityError) {
          const status =
            err.code === 'CAPABILITY_NOT_FOUND'
              ? 404
              : err.code === 'PERMISSION_DENIED'
              ? 403
              : err.code === 'QUOTA_EXCEEDED'
              ? 429
              : err.code === 'INVALID_INPUT' || err.code === 'INVALID_OUTPUT'
              ? 400
              : 500;
          throw new ValdevraHttpError(status, err.message, { code: err.code, expose: true });
        }
        throw err;
      }
    },
  }),
  defineEndpoint({
    id: 'getAiStatus',
    method: 'GET',
    path: '/api/valdevra/ai/status',
    summary: 'Inspect server AI coordinator agents, MCP tools, A2A agent card, memory, and traces',
    tags: ['AI Platform'],
    responseSchema: v.object({
      release: v.string(),
      agents: v.array(v.unknown()),
      tools: v.array(v.string()),
      mcpTools: v.array(v.unknown()),
      a2aAgentCard: v.unknown(),
      memoryEntries: v.number(),
      tracesRecorded: v.number(),
      guardrails: v.array(v.string()),
    }),
    handler: async () => serverAi.getStatus(),
  }),
  defineEndpoint({
    id: 'runServerAiTurn',
    method: 'POST',
    path: '/api/valdevra/ai/run',
    summary: 'Execute a live AI agent turn with guardrails, tool execution, memory, and HITL gating',
    tags: ['AI Platform'],
    requestSchema: v.object({
      message: v.string().trim().min(1).max(2000),
      userId: v.string().trim().min(1).max(80).optional(),
      sessionId: v.string().trim().min(1).max(120).optional(),
    }),
    responseSchema: v.object({
      appName: v.string(),
      userId: v.string(),
      sessionId: v.string(),
      invocationId: v.string(),
      events: v.array(v.unknown()),
      finalText: v.string(),
      pendingApprovals: v.array(v.unknown()),
      usage: v.unknown(),
      state: v.record(v.unknown()),
    }),
    handler: async ({ body }) =>
      serverAi.runTurn({
        message: body.message,
        userId: body.userId,
        sessionId: body.sessionId,
      }),
  }),
  defineEndpoint({
    id: 'approveServerAiTool',
    method: 'POST',
    path: '/api/valdevra/ai/approve',
    summary: 'Resume a pending server AI Human-in-the-Loop approval gate',
    tags: ['AI Platform'],
    requestSchema: v.object({
      sessionId: v.string().trim().min(1),
      ticketId: v.string().trim().min(1),
      approved: v.boolean(),
      userId: v.string().trim().min(1).optional(),
      reviewerId: v.string().trim().min(1).optional(),
      note: v.string().max(400).optional(),
    }),
    responseSchema: v.object({
      appName: v.string(),
      userId: v.string(),
      sessionId: v.string(),
      invocationId: v.string(),
      events: v.array(v.unknown()),
      finalText: v.string(),
      pendingApprovals: v.array(v.unknown()),
      usage: v.unknown(),
      state: v.record(v.unknown()),
    }),
    handler: async ({ body }) =>
      serverAi.approveTurn({
        sessionId: body.sessionId,
        ticketId: body.ticketId,
        approved: body.approved,
        userId: body.userId,
        reviewerId: body.reviewerId,
        note: body.note,
      }),
  }),
  defineEndpoint({
    id: 'listTenants',
    method: 'GET',
    path: '/api/valdevra/tenants',
    summary: 'List registered multi-tenant workspaces and quota utilization',
    tags: ['Multi-Tenancy'],
    responseSchema: v.object({
      tenants: v.array(v.unknown()),
      total: v.number(),
    }),
    handler: () => {
      const list = serverTenants.listTenants().map((t) => ({
        ...t,
        usage: serverTenants.getUsage(t.id),
      }));
      return { tenants: list, total: list.length };
    },
  }),
  defineEndpoint({
    id: 'registerOrResolveTenant',
    method: 'POST',
    path: '/api/valdevra/tenants',
    summary: 'Register a tenant workspace, toggle isolation status, or test request resolution',
    tags: ['Multi-Tenancy'],
    requestSchema: v.object({
      action: v.enum(['register', 'resolve', 'suspend', 'activate']).default('register'),
      slug: v.string().trim().min(2).max(64).optional(),
      name: v.string().trim().min(2).max(80).optional(),
      plan: v.enum(['free', 'pro', 'enterprise']).optional(),
      isolationMode: v.enum(['shared-row', 'schema-prefix', 'isolated-store']).optional(),
      headerTenant: v.string().optional(),
      requestPath: v.string().optional(),
      host: v.string().optional(),
    }),
    responseSchema: v.object({
      ok: v.boolean(),
      tenant: v.unknown().optional(),
      resolution: v.unknown().optional(),
      tenants: v.array(v.unknown()).optional(),
    }),
    handler: ({ body }) => {
      try {
        if (body.action === 'suspend' && body.slug) {
          const tenant = serverTenants.suspendTenant(body.slug);
          return { ok: true, tenant, resolution: undefined, tenants: serverTenants.listTenants() };
        }
        if (body.action === 'activate' && body.slug) {
          const tenant = serverTenants.activateTenant(body.slug);
          return { ok: true, tenant, resolution: undefined, tenants: serverTenants.listTenants() };
        }
        if (body.action === 'resolve') {
          const resolution = resolveTenantFromRequest(
            {
              path: body.requestPath ?? '/',
              headers: {
                ...(body.headerTenant ? { 'x-tenant-id': body.headerTenant } : {}),
                ...(body.host ? { host: body.host } : {}),
              },
            },
            { registry: serverTenants, baseDomain: 'valdevra.dev' }
          );
          if (!resolution) {
            throw new ValdevraTenantError('TENANT_REQUIRED', 'No tenant matched header, subdomain, or path', 400);
          }
          return { ok: true, tenant: undefined, resolution, tenants: undefined };
        }
        const slug = body.slug || 'demo-tenant';
        const tenant = serverTenants.registerTenant({
          slug,
          name: body.name || slug,
          plan: body.plan ?? 'pro',
          isolationMode: body.isolationMode ?? 'shared-row',
        });
        serverAuditLog.record({
          category: 'permission',
          action: 'tenant:register',
          outcome: 'allowed',
          resource: tenant.id,
          metadata: { slug: tenant.slug, isolationMode: tenant.isolationMode },
        });
        return { ok: true, tenant, resolution: undefined, tenants: serverTenants.listTenants() };
      } catch (err) {
        if (err instanceof ValdevraTenantError) {
          throw new ValdevraHttpError(err.statusCode, err.message, { code: err.code, expose: true });
        }
        throw err;
      }
    },
  }),
  defineEndpoint({
    id: 'previewDeployBundle',
    method: 'POST',
    path: '/api/valdevra/deploy/preview',
    summary: 'Compile production Edge or Node deployment manifests (Cloudflare, Vercel, Deno, Fly, Docker)',
    tags: ['Deployment'],
    requestSchema: v.object({
      platform: v.enum(['cloudflare-workers', 'vercel-edge', 'deno-deploy', 'fly-io', 'docker-node']),
      appName: v.string().trim().min(2).max(60).default('valdevra-edge-app'),
      target: v.enum(['edge', 'node', 'static']).default('edge'),
      port: v.number().int().min(1024).max(65535).default(3000),
      region: v.string().trim().min(2).max(24).default('iad'),
    }),
    responseSchema: v.object({
      platform: v.string(),
      appName: v.string(),
      targetRuntime: v.string(),
      deployCommand: v.string(),
      compatibilityChecks: v.array(v.unknown()),
      files: v.array(v.unknown()),
    }),
    handler: ({ body }) => {
      const cfg = defineConfig({
        appName: body.appName,
        target: body.target,
        port: body.port,
      });
      return createDeploymentPlan({
        platform: body.platform as DeployPlatform,
        config: cfg,
        region: body.region,
      });
    },
  }),
];

const ssrPages = [
  definePage({
    path: '/',
    title: 'Valdevra.js SSR — Workspace Overview',
    description: 'Server-rendered workspace summary compiled by Valdevra.js Pro',
    loader: async () => {
      const telemetry = container.resolve(TelemetryToken);
      return {
        uptimeSec: telemetry.getUptimeSec(),
        requestsServed: telemetry.getRequestCount(),
        projectsCount: provisionedProjects.length,
      };
    },
    renderBody: (data) => `<main>
      <h1>Valdevra.js SSR Workspace</h1>
      <p>Compiled directly on the Node.js runtime with serialized hydration state.</p>
      <p>Uptime: <code>${data.uptimeSec}s</code> · Requests Served: <code>${data.requestsServed}</code> · Projects: <code>${data.projectsCount}</code></p>
    </main>`,
  }),
  definePage({
    path: '/projects/:id',
    title: 'Valdevra.js SSR — Project Detail',
    description: 'Dynamic parameterized SSR route',
    loader: async ({ params }) => {
      const found = provisionedProjects.find((p) => p.id === params.id) ?? provisionedProjects[0];
      return { project: found, requestedId: params.id };
    },
    renderBody: (data) => `<main>
      <h1>Project: ${escapeHtml(data.project.name)}</h1>
      <p>Target: <code>${escapeHtml(data.project.target)}</code> · Region: <code>${escapeHtml(data.project.region)}</code></p>
      <p>Requested Route Param: <code>${escapeHtml(data.requestedId)}</code></p>
    </main>`,
  }),
  definePage({
    path: '/status',
    title: 'Valdevra.js SSR — Cluster Status',
    loader: async () => ({
      healthy: true,
      timestamp: new Date().toISOString(),
      diNodes: container.inspectGraph().length,
    }),
    renderBody: (data) => `<main>
      <h1>Cluster Nominal</h1>
      <p>DI Container Services: <code>${data.diNodes}</code> · Timestamp: <code>${escapeHtml(data.timestamp)}</code></p>
    </main>`,
  }),
];

const appCompiler = compileAppRoutes(ssrPages, endpoints);

// 3. Authoritative Real-Time Pub-Sub Hub powered by @valdevra/server createRealtimeHub()

// 4. Express App & API Routes
async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  if (IS_PROD) {
    const prodHeaders = buildSecurityHeaders({
      frameOptions: 'SAMEORIGIN',
      referrerPolicy: 'strict-origin-when-cross-origin',
      crossOriginOpenerPolicy: 'same-origin',
    });
    app.use((_req, res, next) => {
      for (const [k, value] of Object.entries(prodHeaders)) {
        res.setHeader(k, value);
      }
      next();
    });
  }

  app.use('/api/valdevra', (req, res, next) => {
    container.resolve(TelemetryToken).incrementRequests();
    const trace = serverTracer.startTrace(
      sanitizeTraceLabel(req.method, req.originalUrl),
      typeof req.headers['traceparent'] === 'string' ? req.headers['traceparent'] : null
    );
    const reqStart = performance.now();
    res.setHeader('x-powered-by', 'Valdevra.js Pro');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('traceparent', trace.traceparent);
    res.setHeader('x-trace-id', trace.traceId);
    const rawReqId = req.headers['x-request-id'];
    const rawReqIdStr = Array.isArray(rawReqId) ? rawReqId[0] : rawReqId;
    if (typeof rawReqIdStr === 'string') {
      const safeReqId = rawReqIdStr.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 128);
      if (safeReqId) {
        res.setHeader('x-request-id', safeReqId);
      }
    }
    res.on('finish', () => {
      const elapsed = Number((performance.now() - reqStart).toFixed(3));
      const failed = res.statusCode >= 500;
      trace.end(failed ? 'error' : 'ok', failed ? `HTTP ${res.statusCode}` : undefined);
      serverMetrics.increment('http.requests');
      serverMetrics.increment(`http.status.${Math.floor(res.statusCode / 100)}xx`);
      serverMetrics.observeLatency(resolveMetricRouteLabel(req), elapsed);
    });
    next();
  });

  // Mount all typed defineEndpoint() routes directly onto Express
  const mountedCount = mountEndpoints(app, endpoints, {
    exposeInternalErrors: !IS_PROD,
  });

  app.get('/api/valdevra/telemetry', (_req, res) => {
    res.json({
      service: serverTracer.service,
      metrics: serverMetrics.snapshot(),
      recentTraces: serverTracer.getTraces().slice(0, 15),
    });
  });

  app.get('/api/valdevra/metrics', (req, res) => {
    if (req.query.format === 'json') {
      res.json(serverMetrics.snapshot());
      return;
    }
    res.setHeader('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(serverMetrics.toPrometheusText());
  });

  const benchmarkInFlight = new Map<
    boolean,
    Promise<Awaited<ReturnType<typeof captureBenchmarkSnapshot>>>
  >();

  app.get('/api/valdevra/benchmarks', asyncRoute(async (req, res) => {
    const warmup = req.query.warmup !== '0' && req.query.warmup !== 'false';
    let pending = benchmarkInFlight.get(warmup);
    if (!pending) {
      let current!: Promise<Awaited<ReturnType<typeof captureBenchmarkSnapshot>>>;
      current = new Promise<void>((resolve) => {
        const startTimer = setTimeout(resolve, 15);
        startTimer.unref?.();
      })
        .then(() => captureBenchmarkSnapshot({ warmup }))
        .finally(() => {
          // Keep the settled promise briefly so requests buffered during the sync CPU loop reuse it.
          const clearTimer = setTimeout(() => {
            if (benchmarkInFlight.get(warmup) === current) {
              benchmarkInFlight.delete(warmup);
            }
          }, 0);
          clearTimer.unref?.();
        });
      pending = current;
      benchmarkInFlight.set(warmup, current);
    }
    const snapshot = await pending;
    res.setHeader('cache-control', 'no-store');
    res.json({
      ok: true,
      runtime: 'node',
      nodeVersion: process.version,
      ...snapshot,
    });
  }));

  app.get('/api/valdevra/realtime/stats', (_req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.json({
      ok: true,
      stats: realtimeHub.getStats(),
      rooms: realtimeHub.listRooms(),
    });
  });

  app.get('/api/valdevra/channels/:room/events', asyncRoute(async (req, res) => {
    const rawRoom = typeof req.params.room === 'string' ? req.params.room : '';
    if (CONTROL_CHAR_RE.test(rawRoom)) {
      res.status(400).json({ ok: false, error: 'Invalid room name' });
      return;
    }
    const roomName = rawRoom.trim();
    if (!roomName || roomName.length > 64) {
      res.status(400).json({ ok: false, error: 'Invalid room name' });
      return;
    }
    const ac = new AbortController();
    req.on('close', () => ac.abort());
    res.on('close', () => ac.abort());

    const sub = await realtimeHub.createSseSubscription(roomName, {
      signal: ac.signal,
      heartbeatMs: 15_000,
      headers: sanitizeIncomingHeaders(req.headers),
      url: req.originalUrl,
    });
    if (!sub.ok) {
      res.status(sub.status).json({ ok: false, error: sub.error });
      return;
    }

    res.status(200);
    for (const [k, val] of Object.entries(sub.headers)) {
      res.setHeader(k, val);
    }
    res.setHeader('connection', 'close');
    res.flushHeaders?.();
    await pipeWebStreamToResponse(sub.stream, res, {
      signal: ac.signal,
      onFinally: () => sub.close(),
    });
  }));

  app.get('/api/valdevra/runtime', (_req, res) => {
    res.json({
      ...vwfApp.diagnose(),
      routes: appCompiler.getManifest(),
      typedCapabilities: serverCapabilities.list(),
      auditEvents: serverAuditLog.query({ limit: 40 }).reverse(),
      auditIntegrity: serverAuditLog.verifyIntegrity(),
      secretProviders: serverSecrets.listProviders(),
      diServices: container.inspectGraph(),
    });
  });

  app.get('/api/valdevra/stream-demo', asyncRoute(async (_req, res) => {
    const streamResult = renderStreamingSsr({
      title: 'Valdevra.js Live Streamed SSR',
      preload: [{ href: '/assets/client-island.js', as: 'script' }],
      shellHtml: `<main><h1>Valdevra Streaming Edge Response</h1><p>Instant shell flushed first, islands hydrated inline.</p><!--island:live-status--></main>`,
      islands: [
        {
          id: 'live-status',
          islandName: 'ServerStatusIsland',
          fallbackHtml: '<p>Streaming live server status...</p>',
          resolve: async () => ({
            html: `<p>Node ${escapeHtml(process.version)} · VWF Phase: ${escapeHtml(vwfApp.getPhase())} · Requests: ${container.resolve(TelemetryToken).getRequestCount()}</p>`,
            props: { phase: vwfApp.getPhase(), requests: container.resolve(TelemetryToken).getRequestCount() },
          }),
        },
      ],
    });

    res.status(200);
    for (const [k, v] of Object.entries(streamResult.headers)) {
      res.setHeader(k, v);
    }
    await pipeWebStreamToResponse(streamResult.stream, res);
  }));

  // 4b. GraphQL API Engine & DataLoader Endpoint + SDL
  interface ServerGqlContext {
    tenantLoader: DataLoader<string, TenantRecord | null>;
  }

  const serverGraphqlSchema = defineGraphqlSchema<ServerGqlContext>({
    types: {
      Tenant: {
        name: 'Tenant',
        fields: {
          id: { type: 'ID!' },
          slug: { type: 'String!' },
          name: { type: 'String!' },
          plan: { type: 'String!' },
          status: { type: 'String!' },
        },
      },
      Project: {
        name: 'Project',
        fields: {
          id: { type: 'ID!' },
          name: { type: 'String!' },
          target: { type: 'String!' },
          region: { type: 'String!' },
          createdAt: { type: 'String!' },
          ownerTenant: {
            type: 'Tenant',
            resolve: (project: ProvisionedProject, _args, ctx) => {
              const slug = project.region === 'us-east' ? 'northstar-edge' : 'acme-cloud';
              return ctx.tenantLoader.load(slug);
            },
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
      projects: graphqlQuery({
        type: '[Project!]!',
        args: { limit: { type: 'Int', defaultValue: 10 } },
        resolve: (_src, args) => {
          const rawLimit = Number(args.limit ?? 10);
          const safeLimit = Number.isFinite(rawLimit)
            ? Math.max(0, Math.min(100, Math.trunc(rawLimit)))
            : 10;
          return provisionedProjects.slice(0, safeLimit);
        },
      }),
      project: graphqlQuery({
        type: 'Project',
        args: { id: { type: 'ID!' } },
        resolve: (_src, args) => provisionedProjects.find((p) => p.id === args.id) ?? null,
      }),
      tenants: graphqlQuery({
        type: '[Tenant!]!',
        resolve: () => serverTenants.listTenants(),
      }),
      runtimeStats: graphqlQuery({
        type: 'RuntimeStats!',
        resolve: () => ({
          release: VALDEVRA_RELEASE,
          phase: vwfApp.getPhase(),
          projectsCount: provisionedProjects.length,
          tenantsCount: serverTenants.listTenants().length,
        }),
      }),
    },
    mutation: {
      registerProject: graphqlMutation({
        type: 'Project!',
        args: {
          name: { type: 'String!' },
          target: { type: 'String!' },
          region: { type: 'String', defaultValue: 'eu-west' },
        },
        resolve: (_src, args) => {
          if (typeof args.name !== 'string') {
            throw new Error('Project name must be a string between 2 and 50 characters.');
          }
          const trimmedName = args.name.trim();
          if (trimmedName.length < 2 || trimmedName.length > 50) {
            throw new Error('Project name must be between 2 and 50 characters.');
          }
          const project: ProvisionedProject = {
            id: nextEntityId('prj'),
            name: trimmedName,
            target:
              args.target === 'node' || args.target === 'static' ? args.target : 'edge',
            region:
              args.region === 'us-east' || args.region === 'ap-south' ? args.region : 'eu-west',
            createdAt: new Date().toISOString(),
          };
          provisionedProjects.unshift(project);
          if (provisionedProjects.length > 25) provisionedProjects.pop();
          return project;
        },
      }),
    },
  });

  app.get('/api/graphql/sdl', (_req, res) => {
    res.type('text/plain; charset=utf-8').send(serverGraphqlSchema.printSdl());
  });

  const handleServerGraphql = async (
    query: string,
    variableValues?: Record<string, unknown>,
    operationName?: string
  ) => {
    const tenantLoader = createDataLoader<string, TenantRecord | null>(async (slugs) =>
      slugs.map((slug) => serverTenants.getTenant(slug) ?? null)
    );
    const result = await executeGraphql({
      schema: serverGraphqlSchema,
      source: query,
      variableValues,
      operationName,
      contextValue: { tenantLoader },
    });
    return {
      ...result,
      extensions: {
        ...result.extensions,
        dataLoader: tenantLoader.getStats(),
      },
    };
  };

  app.get('/api/graphql', asyncRoute(async (req, res) => {
    const query = typeof req.query.query === 'string' ? req.query.query : '';
    if (!query.trim()) {
      res.status(400).json({ errors: [{ message: 'Missing GraphQL query parameter' }] });
      return;
    }
    const rawOpName = req.query.operationName;
    if (rawOpName !== undefined && (typeof rawOpName !== 'string' || CONTROL_CHAR_RE.test(rawOpName))) {
      res.status(400).json({ errors: [{ message: 'Invalid GraphQL operationName parameter' }] });
      return;
    }
    let variables: Record<string, unknown> | undefined;
    if (typeof req.query.variables === 'string' && req.query.variables.trim()) {
      try {
        const parsedVars = safeJsonParse(req.query.variables, { maxDepth: 16 });
        if (!isPlainRecord(parsedVars)) {
          res.status(400).json({ errors: [{ message: 'GraphQL variables must be a JSON object' }] });
          return;
        }
        variables = parsedVars;
      } catch (err) {
        res.status(400).json({
          errors: [
            {
              message:
                err instanceof ValdevraSecurityError
                  ? err.message
                  : 'Invalid JSON in variables parameter',
            },
          ],
        });
        return;
      }
    }
    const opName = typeof rawOpName === 'string' ? rawOpName : undefined;
    try {
      const parsedDoc = parseGraphqlDocument(query);
      const targetOp = opName
        ? parsedDoc.operations.find((op) => op.name === opName)
        : parsedDoc.operations.length === 1
          ? parsedDoc.operations[0]
          : undefined;
      if (targetOp?.operation === 'mutation') {
        res.setHeader('allow', 'POST');
        res.setHeader('cache-control', 'no-store');
        res.status(405).json({
          errors: [
            {
              message: 'GraphQL mutations are not allowed over HTTP GET',
              extensions: { code: 'METHOD_NOT_ALLOWED' },
            },
          ],
        });
        return;
      }
    } catch {
      // Syntax errors handled consistently by executeGraphql below
    }
    const out = await handleServerGraphql(query, variables, opName);
    res.setHeader('cache-control', 'no-store');
    res.status(200).json(out);
  }));

  app.post('/api/graphql', asyncRoute(async (req, res) => {
    if (!isPlainRecord(req.body)) {
      res.status(400).json({ errors: [{ message: 'GraphQL JSON body must be an object' }] });
      return;
    }
    const body = req.body as {
      query?: unknown;
      variables?: unknown;
      operationName?: unknown;
    };
    const query = typeof body.query === 'string' ? body.query : '';
    if (!query.trim()) {
      res.status(400).json({ errors: [{ message: 'Missing GraphQL query string' }] });
      return;
    }
    if (
      body.operationName !== undefined &&
      body.operationName !== null &&
      (typeof body.operationName !== 'string' || CONTROL_CHAR_RE.test(body.operationName))
    ) {
      res.status(400).json({ errors: [{ message: 'Invalid GraphQL operationName' }] });
      return;
    }
    let variables: Record<string, unknown> | undefined;
    if (body.variables !== undefined) {
      if (!isPlainRecord(body.variables)) {
        res.status(400).json({ errors: [{ message: 'GraphQL variables must be a JSON object' }] });
        return;
      }
      try {
        variables = sanitizeObjectKeys(body.variables, { maxDepth: 16 });
      } catch (err) {
        res.status(400).json({
          errors: [
            {
              message:
                err instanceof ValdevraSecurityError
                  ? err.message
                  : 'Invalid GraphQL variables payload',
            },
          ],
        });
        return;
      }
    }
    const opName =
      typeof body.operationName === 'string' ? body.operationName : undefined;
    const out = await handleServerGraphql(query, variables, opName);
    res.status(200).json(out);
  }));

  // 4c. React Server Components (Flight Wire Protocol) & Server Actions
  const ServerMetricBadgeRef = defineClientReference<{ label: string; count: number; status: string }>({
    id: 'valdevra.client.MetricBadge',
    name: 'MetricBadge',
    chunks: ['/assets/rsc-metric-badge.js'],
  });

  const serverRscActions = new Map([
    [
      'acknowledgeCluster',
      defineServerAction({
        id: 'acknowledgeCluster',
        inputSchema: v.object({
          operator: v.string().trim().min(1).max(60).default('studio-admin'),
          note: v.string().trim().min(1).max(200),
        }),
        handler: (input) => {
          serverAuditLog.record({
            category: 'runtime',
            action: 'rsc:server-action',
            outcome: 'allowed',
            actorId: input.operator,
            detail: input.note,
          });
          return {
            acknowledgedAt: new Date().toISOString(),
            operator: input.operator,
            note: input.note,
            phase: vwfApp.getPhase(),
          };
        },
      }),
    ],
  ]);

  app.get('/api/valdevra/rsc/flight', asyncRoute(async (_req, res) => {
    const telemetry = container.resolve(TelemetryToken);
    const flight = renderRscFlightStream({
      root: () =>
        rscElement(
          'div',
          { className: 'space-y-3' },
          rscElement(
            'div',
            { className: 'flex items-center justify-between border-b border-slate-200 pb-2' },
            rscElement('strong', { className: 'text-sm text-slate-900' }, 'RSC Flight Root Shell'),
            rscElement(
              'span',
              { className: 'font-mono text-xs text-slate-500' },
              `Release ${VALDEVRA_RELEASE}`
            )
          ),
          rscSuspense({
            fallback: rscElement('p', { className: 'text-xs text-slate-500' }, 'Loading async telemetry island...'),
            children: rscElement(
              async () => {
                await new Promise((r) => setTimeout(r, 8));
                return rscElement(ServerMetricBadgeRef, {
                  label: 'Active Edge Runtime',
                  count: provisionedProjects.length + telemetry.getRequestCount(),
                  status: vwfApp.getPhase(),
                });
              },
              null
            ),
          })
        ),
    });

    res.status(200);
    for (const [k, v] of Object.entries(flight.headers)) {
      res.setHeader(k, v);
    }
    await pipeWebStreamToResponse(flight.stream, res);
  }));

  app.post('/api/valdevra/rsc/action', asyncRoute(async (req, res) => {
    const headerAction = req.get('x-valdevra-action');
    if (typeof headerAction === 'string' && CONTROL_CHAR_RE.test(headerAction)) {
      res.status(400).json({ ok: false, error: 'Invalid RSC action identifier' });
      return;
    }
    const trimmedHeader = typeof headerAction === 'string' ? headerAction.trim() : '';
    const body = (isPlainRecord(req.body) ? req.body : {}) as { actionId?: string; args?: unknown };
    const bodyAction = typeof body.actionId === 'string' ? body.actionId : '';
    if (bodyAction && CONTROL_CHAR_RE.test(bodyAction)) {
      res.status(400).json({ ok: false, error: 'Invalid RSC action identifier' });
      return;
    }
    const actionId = trimmedHeader || bodyAction.trim();
    if (!actionId || actionId.length > 128 || CONTROL_CHAR_RE.test(actionId)) {
      res.status(400).json({ ok: false, error: 'Invalid RSC action identifier' });
      return;
    }
    const action = serverRscActions.get(actionId);
    if (!action) {
      res.status(404).json({ ok: false, error: `Unknown RSC action "${actionId}"` });
      return;
    }
    let sanitizedArgs: unknown = body.args ?? {};
    if (isPlainRecord(sanitizedArgs) || Array.isArray(sanitizedArgs)) {
      try {
        sanitizedArgs = sanitizeObjectKeys(sanitizedArgs, { maxDepth: 12 });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid RSC action arguments',
        });
        return;
      }
    }
    const parsed = action.inputSchema?.safeParse(sanitizedArgs);
    if (parsed && !parsed.success) {
      res.status(400).json({ ok: false, error: 'Validation failed', issues: parsed.errors });
      return;
    }
    const result = await action.handler(parsed ? parsed.data : (sanitizedArgs as never), {});
    res.status(200).json({ ok: true, actionId, result });
  }));

  const NativeClusterStatusView = defineComponent<{
    release: string;
    phase: string;
    projects: ProvisionedProject[];
  }>(
    (props) =>
      h(
        'section',
        { className: 'vwf-native-shell', 'data-engine': 'valdevra-native-view' },
        h('h2', null, `Valdevra Native View Engine (${props.release})`),
        h('p', null, `Kernel phase: ${props.phase} · Zero external React/VDOM runtime`),
        h(Show, {
          when: props.projects.length > 0,
          fallback: h('p', null, 'No provisioned projects yet.'),
          children: h(
            'ul',
            null,
            h(For<ProvisionedProject>, {
              each: props.projects,
              keyFn: (p) => p.id,
              children: (p) =>
                h('li', { 'data-project': p.id }, `${p.name} [${p.target} · ${p.region}]`),
            })
          ),
        })
      ),
    { name: 'NativeClusterStatusView', island: true }
  );

  app.get('/api/valdevra/native-view', (req, res) => {
    const props = {
      release: VALDEVRA_RELEASE,
      phase: vwfApp.getPhase(),
      projects: provisionedProjects,
    };
    const rootEl = h(NativeClusterStatusView, props);
    const rendered = renderViewToString(rootEl);
    const documentHtml = renderValdevraPage({
      title: 'Valdevra Native View SSR',
      description: 'Independent zero-React component SSR output',
      body: rootEl,
      state: { release: VALDEVRA_RELEASE, projectCount: provisionedProjects.length },
    });

    if (req.query.format === 'json' || req.accepts(['html', 'json']) === 'json') {
      res.status(200).json({
        framework: 'valdevra-native-view',
        reactDependency: false,
        durationMs: rendered.durationMs,
        islands: rendered.islands,
        html: rendered.html,
        documentHtml,
      });
      return;
    }

    res.status(200).type('html').send(documentHtml);
  });

  // 4d. Static Site Generation (SSG), Incremental Static Regeneration (ISR) & File Routing Compiler
  let isrRenderSequence = 0;
  const serverStaticRoutes = [
    defineStaticRoute({
      path: '/(marketing)/overview',
      mode: 'ssg',
      tags: ['marketing', 'docs'],
      title: 'Valdevra.js SSG Marketing Overview',
      loader: () => ({
        headline: 'Zero-overhead static delivery from @valdevra/server',
        projectsCount: provisionedProjects.length,
        builtAt: new Date().toISOString(),
      }),
      render: (data) =>
        h(
          'section',
          { 'data-render-mode': 'ssg' },
          h('h1', null, data.headline),
          h('p', null, `Projects indexed: ${data.projectsCount} · Built at ${data.builtAt}`)
        ),
    }),
    defineStaticRoute({
      path: '/releases/:version?',
      mode: 'isr',
      revalidateSeconds: 15,
      staleWhileRevalidateSeconds: 30,
      tags: ['releases'],
      fallback: 'blocking',
      getStaticPaths: () => [{ version: VALDEVRA_RELEASE }, {}],
      title: (_d, ctx) => `Release Notes ${ctx.params.version ?? 'latest'}`,
      loader: async ({ params }) => {
        isrRenderSequence += 1;
        return {
          version: params.version ?? 'latest',
          sequence: isrRenderSequence,
          projectsCount: provisionedProjects.length,
          renderedAt: new Date().toISOString(),
        };
      },
      render: (data) =>
        h(
          'article',
          { 'data-render-mode': 'isr' },
          h('h1', null, `Valdevra Release ${data.version}`),
          h('p', null, `Generation #${data.sequence} · Active Projects: ${data.projectsCount} · Rendered ${data.renderedAt}`)
        ),
    }),
  ];

  const initialStaticBuild = await buildStaticSite({ routes: serverStaticRoutes });
  const serverIsrEngine = createIsrEngine({
    routes: serverStaticRoutes,
    initialArtifacts: initialStaticBuild.artifacts,
  });

  app.get('/api/valdevra/isr-demo', asyncRoute(async (req, res) => {
    if (typeof req.query.path === 'string' && CONTROL_CHAR_RE.test(req.query.path)) {
      res.status(400).json({ ok: false, error: 'Invalid ISR path' });
      return;
    }
    const rawTarget = typeof req.query.path === 'string' && req.query.path.trim()
      ? req.query.path.trim()
      : `/releases/${VALDEVRA_RELEASE}`;
    const headers: Record<string, string> = {};
    if (typeof req.headers['if-none-match'] === 'string') {
      headers['if-none-match'] = req.headers['if-none-match'];
    }
    if (typeof req.headers['cache-control'] === 'string') {
      headers['cache-control'] = req.headers['cache-control'];
    }

    const resolved = await serverIsrEngine.resolve(rawTarget, { headers });

    if (req.query.format === 'json' || req.accepts(['html', 'json']) === 'json') {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('x-valdevra-cache', resolved.cacheStatus);
      res.setHeader('x-valdevra-render-mode', resolved.headers['x-valdevra-render-mode'] ?? 'isr');
      res.status(200).json({
        cacheStatus: resolved.cacheStatus,
        path: resolved.path,
        ageSeconds: resolved.ageSeconds,
        generationCount: resolved.generationCount ?? 0,
        etag: resolved.etag ?? null,
        tags: resolved.tags,
        revalidationScheduled: resolved.revalidationScheduled,
        stats: serverIsrEngine.getStats(),
        manifest: initialStaticBuild.manifest,
        cachedEntries: serverIsrEngine.getCachedSnapshot(),
        htmlPreview: resolved.html,
      });
      return;
    }

    for (const [k, val] of Object.entries(resolved.headers)) {
      res.setHeader(k, val);
    }

    if (resolved.status === 304) {
      res.status(304).end();
      return;
    }
    res.status(resolved.status).type('html').send(resolved.html);
  }));

  app.post('/api/valdevra/isr/revalidate', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody) || hasControlCharsInStringFields(rawBody, ['path', 'tag'])) {
      res.status(400).json({ ok: false, error: 'Validation failed' });
      return;
    }
    const schema = v.object({
      path: v.string().trim().optional(),
      tag: v.string().trim().optional(),
      immediate: v.boolean().default(true),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Validation failed', issues: parsed.errors });
      return;
    }
    const { path: targetPath, tag, immediate } = parsed.data;
    if (!targetPath && !tag) {
      res.status(400).json({ ok: false, error: 'Specify either "path" or "tag" to revalidate' });
      return;
    }

    let result: unknown;
    if (tag) {
      result = await serverIsrEngine.revalidateTag(tag, { immediate });
    } else if (targetPath) {
      result = await serverIsrEngine.revalidatePath(targetPath, { immediate });
    }

    serverAuditLog.record({
      category: 'runtime',
      action: 'isr:revalidate',
      outcome: 'allowed',
      resource: tag ? `tag:${tag}` : targetPath ?? 'unknown',
      metadata: { immediate },
    });

    res.status(200).json({
      ok: true,
      result,
      stats: serverIsrEngine.getStats(),
      cachedEntries: serverIsrEngine.getCachedSnapshot(),
    });
  }));

  app.post('/api/valdevra/routing/compile', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['files', 'rootPrefix'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid file route list' });
      return;
    }
    const schema = v.object({
      files: v.array(v.string().trim().min(1)).min(1).max(100),
      rootPrefix: v.string().default('src/routes'),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid file route list', issues: parsed.errors });
      return;
    }
    const compiledFiles = compileFileRoutes(parsed.data.files, parsed.data.rootPrefix);
    res.status(200).json({
      ok: true,
      count: compiledFiles.length,
      routes: compiledFiles,
    });
  });

  // 4e. Phase 15 & Phase 38 Reactive Forms Validation & Standalone Compiler Endpoints
  const WorkspaceOnboardingFormSchema = v
    .object({
      workspaceName: v.string().trim().min(3).max(48),
      ownerEmail: v.string().trim().email(),
      target: v.enum(['edge', 'node', 'static']),
      replicas: v.number().int().min(1).max(32),
      team: v
        .array(
          v.object({
            email: v.string().trim().email('Enter a valid collaborator email address.'),
            role: v.enum(['owner', 'developer', 'viewer']),
          })
        )
        .min(1, 'At least one collaborator is required.'),
    })
    .superRefine((values, ctx) => {
      if (values.target === 'static' && values.replicas > 2) {
        ctx.addIssue({
          path: 'replicas',
          code: 'static_replica_limit',
          message: 'Static CDN deployments allow at most 2 edge PoP replicas.',
        });
      }
    });

  app.post('/api/valdevra/forms/submit', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody) || hasControlCharsInStringFields(rawBody, ['workspaceName', 'ownerEmail', 'target'])) {
      res.status(400).json({
        ok: false,
        formError: 'Invalid form payload or control characters in form fields',
        fieldErrors: {},
      });
      return;
    }
    let body: Record<string, unknown> = {};
    try {
      body = sanitizeObjectKeys(rawBody, { maxDepth: 8 });
    } catch (err) {
      res.status(400).json({
        ok: false,
        formError: err instanceof Error ? err.message : 'Invalid form payload',
        fieldErrors: {},
      });
      return;
    }
    const reservedNames = new Set(['admin', 'root', 'system', 'reserved']);
    const teamRaw = Array.isArray(body.team) ? body.team.slice(0, 50) : [];
    if (
      teamRaw.some(
        (member) =>
          isPlainRecord(member) && hasControlCharsInStringFields(member, ['email', 'role'])
      )
    ) {
      res.status(400).json({
        ok: false,
        formError: 'Control characters are not allowed in collaborator fields',
        fieldErrors: {},
      });
      return;
    }
    const attachmentsRaw = Array.isArray(body.attachments)
      ? (body.attachments.slice(0, 10) as FormFileInputLike[])
      : [];

    const rawWorkspaceName = body.workspaceName;
    const rawOwnerEmail = body.ownerEmail;
    const rawReplicas = body.replicas;
    if (
      (rawWorkspaceName !== undefined && typeof rawWorkspaceName !== 'string') ||
      (rawOwnerEmail !== undefined && typeof rawOwnerEmail !== 'string') ||
      (rawReplicas !== undefined && typeof rawReplicas !== 'number' && typeof rawReplicas !== 'string')
    ) {
      res.status(400).json({
        ok: false,
        formError: 'Invalid form field types.',
        fieldErrors: {},
      });
      return;
    }

    const serverForm = createForm<{
      workspaceName: string;
      ownerEmail: string;
      target: 'edge' | 'node' | 'static';
      replicas: number;
      team: unknown[];
    }>({
      id: 'server-onboarding-form',
      schema: WorkspaceOnboardingFormSchema,
      initialValues: {
        workspaceName: rawWorkspaceName ?? '',
        ownerEmail: rawOwnerEmail ?? '',
        target:
          body.target === 'node' || body.target === 'static' ? body.target : 'edge',
        replicas: rawReplicas === undefined ? 1 : Number(rawReplicas),
        team: teamRaw,
      },
      validate: (values) => {
        const errs: Record<string, string | undefined> = {};
        if (reservedNames.has(String(values.workspaceName).trim().toLowerCase())) {
          errs.workspaceName = `Workspace name "${values.workspaceName}" is reserved by platform policy.`;
        }
        return errs;
      },
    });

    const validationResult = await serverForm.validateAll();
    const fileError =
      attachmentsRaw.length > 0
        ? validateFormFiles(attachmentsRaw, {
            accept: ['image/*', '.json', '.txt', '.md'],
            maxBytesPerFile: 512 * 1024,
            maxTotalBytes: 2 * 1024 * 1024,
            maxFiles: 5,
          })
        : undefined;

    if (fileError) {
      serverForm.setError('attachments', fileError);
    }

    const errors = serverForm.fieldErrors.get();
    if (!validationResult.valid || Boolean(fileError)) {
      serverForm.destroy();
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({
        ok: false,
        fieldErrors: errors,
        formError: 'Validation failed on server form processor.',
      });
      return;
    }

    const values = serverForm.values.get();
    serverForm.destroy();

    const submissionId = nextEntityId('sub');
    serverAuditLog.record({
      category: 'runtime',
      action: 'form:submit',
      outcome: 'allowed',
      actorId: String(values.ownerEmail),
      resource: String(values.workspaceName),
      metadata: { target: values.target, replicas: values.replicas, attachments: attachmentsRaw.length },
    });

    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      submissionId,
      acceptedAt: new Date().toISOString(),
      receipt: {
        workspaceName: values.workspaceName,
        ownerEmail: values.ownerEmail,
        target: values.target,
        replicas: values.replicas,
        teamCount: Array.isArray(values.team) ? values.team.length : 0,
        attachmentsCount: attachmentsRaw.length,
      },
    });
  }));

  app.post('/api/valdevra/compiler/compile', (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody)) {
      res.status(400).json({ ok: false, error: 'Invalid compiler request or control characters detected' });
      return;
    }
    const hasBadModuleFile =
      Array.isArray(rawBody.modules) &&
      rawBody.modules.some(
        (m: unknown) => isPlainRecord(m) && typeof m.file === 'string' && CONTROL_CHAR_RE.test(m.file)
      );
    const hasBadAliasValue =
      isPlainRecord(rawBody.aliases) &&
      Object.values(rawBody.aliases).some((val) => typeof val === 'string' && CONTROL_CHAR_RE.test(val));
    if (
      hasControlCharsInStringFields(rawBody, ['file', 'entry']) ||
      hasControlCharsInRecordKeys(rawBody.define) ||
      hasControlCharsInRecordValues(rawBody.define) ||
      hasControlCharsInRecordKeys(rawBody.aliases) ||
      hasBadModuleFile ||
      hasBadAliasValue
    ) {
      res.status(400).json({ ok: false, error: 'Invalid compiler request or control characters detected' });
      return;
    }
    const defineValueSchema = v.union([v.string(), v.number(), v.boolean()]).nullable();
    const schema = v.object({
      mode: v.enum(['source', 'project']).default('source'),
      file: v.string().trim().min(1).max(200).default('src/App.tsx'),
      source: v.string().max(200_000).optional(),
      entry: v.string().trim().min(1).max(200).default('src/main.ts'),
      modules: v.array(v.object({
        file: v.string().trim().min(1).max(200),
        source: v.string().max(200_000),
        sideEffects: v.boolean().optional(),
      })).max(100).optional(),
      target: v.enum(['client', 'server', 'edge']).default('client'),
      minify: v.boolean().default(false),
      sourceMaps: v.boolean().default(true),
      eliminateDeadBranches: v.boolean().optional(),
      treeShakeExports: v.boolean().optional(),
      splitSharedChunks: v.boolean().optional(),
      define: v.record(defineValueSchema).optional(),
      aliases: v.record(v.string()).optional(),
    });

    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid compiler request', issues: parsed.errors });
      return;
    }

    const data = parsed.data;
    const compilerTarget = data.target as CompilerTarget;
    const defineMap = data.define as Record<string, CompilerDefineValue> | undefined;
    res.setHeader('cache-control', 'no-store');

    if (data.mode === 'project' || (data.modules && data.modules.length > 0)) {
      const modules: ProjectModuleInput[] =
        data.modules && data.modules.length > 0
          ? data.modules
          : [{ file: data.file, source: data.source ?? '' }];
      const projectOut = compileValdevraProject({
        entry: data.entry,
        modules,
        target: compilerTarget,
        minify: data.minify,
        sourceMaps: data.sourceMaps,
        eliminateDeadBranches: data.eliminateDeadBranches,
        treeShakeExports: data.treeShakeExports,
        splitSharedChunks: data.splitSharedChunks,
        define: defineMap,
        aliases: data.aliases,
      });
      res.status(200).json({
        ok: true,
        mode: 'project',
        manifest: projectOut.manifest,
        assets: projectOut.assets,
        cacheStats: projectOut.cacheStats,
        durationMs: projectOut.durationMs,
      });
      return;
    }

    const compiled = compileValdevraSource({
      file: data.file,
      source: data.source ?? '',
      target: compilerTarget,
      minify: data.minify,
      sourceMaps: data.sourceMaps,
      eliminateDeadBranches: data.eliminateDeadBranches,
      define: defineMap,
      aliases: data.aliases,
    });
    res.status(200).json({
      ok: true,
      mode: 'source',
      result: compiled,
    });
  });

  app.post('/api/valdevra/compiler/bundle', (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody)) {
      res.status(400).json({ ok: false, error: 'Invalid bundle request or control characters detected' });
      return;
    }
    const hasBadModuleFile =
      Array.isArray(rawBody.modules) &&
      rawBody.modules.some(
        (m: unknown) => isPlainRecord(m) && typeof m.file === 'string' && CONTROL_CHAR_RE.test(m.file)
      );
    const hasBadAliasValue =
      isPlainRecord(rawBody.aliases) &&
      Object.values(rawBody.aliases).some((val) => typeof val === 'string' && CONTROL_CHAR_RE.test(val));
    if (
      hasControlCharsInStringFields(rawBody, ['entry']) ||
      hasControlCharsInRecordKeys(rawBody.define) ||
      hasControlCharsInRecordValues(rawBody.define) ||
      hasControlCharsInRecordKeys(rawBody.aliases) ||
      hasBadModuleFile ||
      hasBadAliasValue
    ) {
      res.status(400).json({ ok: false, error: 'Invalid bundle request or control characters detected' });
      return;
    }
    const defineValueSchema = v.union([v.string(), v.number(), v.boolean()]).nullable();
    const schema = v.object({
      entry: v.string().trim().min(1).max(200).default('src/main.ts'),
      modules: v.array(v.object({
        file: v.string().trim().min(1).max(200),
        source: v.string().max(200_000),
        sideEffects: v.boolean().optional(),
      })).min(1).max(100),
      target: v.enum(['client', 'server', 'edge']).default('client'),
      minify: v.boolean().default(true),
      sourceMaps: v.boolean().default(true),
      eliminateDeadBranches: v.boolean().optional(),
      treeShakeExports: v.boolean().optional(),
      splitSharedChunks: v.boolean().optional(),
      define: v.record(defineValueSchema).optional(),
      aliases: v.record(v.string()).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid bundle request', issues: parsed.errors });
      return;
    }
    const bundle = compileValdevraProject({
      entry: parsed.data.entry,
      modules: parsed.data.modules,
      target: parsed.data.target as CompilerTarget,
      minify: parsed.data.minify,
      sourceMaps: parsed.data.sourceMaps,
      eliminateDeadBranches: parsed.data.eliminateDeadBranches,
      treeShakeExports: parsed.data.treeShakeExports,
      splitSharedChunks: parsed.data.splitSharedChunks,
      define: parsed.data.define as Record<string, CompilerDefineValue> | undefined,
      aliases: parsed.data.aliases,
    });
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, ...bundle });
  });

  // 4f. Phase 16 Scoped CSS, Assets, i18n, SEO & A11y Endpoints
  const serverI18nCatalog = {
    en: {
      brand: 'Valdevra.js Pro',
      hero: {
        title: 'Build with {{locale}} speed',
        subtitle: 'Edge and Node.js TypeScript runtime',
      },
      deployments: {
        zero: 'No active deployments',
        one: '1 active deployment',
        other: '{{count}} active deployments',
      },
    },
    es: {
      brand: 'Valdevra.js Pro',
      hero: {
        title: 'Construye con velocidad {{locale}}',
        subtitle: 'Entorno TypeScript para Edge y Node.js',
      },
      deployments: {
        zero: 'Sin despliegues activos',
        one: '1 despliegue activo',
        other: '{{count}} despliegues activos',
      },
    },
    ar: {
      brand: 'Valdevra.js Pro',
      hero: {
        title: 'ابنِ تطبيقاتك بسرعة {{locale}}',
        subtitle: 'بيئة تشغيل تايب سكريبت للخادم والحافة',
      },
      deployments: {
        zero: 'لا توجد عمليات نشر نشطة',
        one: 'عملية نشر واحدة نشطة',
        two: 'عمليتا نشر نشطتان',
        few: '{{count}} عمليات نشر نشطة',
        many: '{{count}} عملية نشر نشطة',
        other: '{{count}} عملية نشر نشطة',
      },
    },
    ja: {
      brand: 'Valdevra.js Pro',
      hero: {
        title: '{{locale}} の高速ビルド',
        subtitle: 'Edge と Node.js 向け TypeScript ランタイム',
      },
      deployments: {
        other: '{{count}} 件のアクティブなデプロイ',
      },
    },
  };

  app.post('/api/valdevra/styles/scope', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['componentName', 'usedSelectors'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid styles request' });
      return;
    }
    const schema = v.object({
      componentName: v.string().trim().min(1).max(120).default('WorkspaceCard'),
      css: v.string().min(1).max(50_000),
      mode: v.enum(['attribute', 'class']).default('attribute'),
      minify: v.boolean().default(false),
      vendorPrefix: v.boolean().default(true),
      usedSelectors: v.array(v.string().max(120)).max(100).default(['.card', '.title']),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid styles request', issues: parsed.errors });
      return;
    }
    const scoped = scopeCss(parsed.data.css, parsed.data.componentName, {
      mode: parsed.data.mode,
      minify: parsed.data.minify,
    });
    const processed = processCss(parsed.data.css, {
      componentName: parsed.data.componentName,
      mode: parsed.data.mode,
      minify: parsed.data.minify,
      vendorPrefix: parsed.data.vendorPrefix,
      plugins: [
        defineCssPlugin({
          name: 'vwf-edge-audit',
          order: 'post',
          transform: (css) => css,
        }),
      ],
    });
    const designTokens = defineDesignTokens({
      prefix: 'vwf',
      tokens: {
        surface: '#ffffff',
        accent: '#4f46e5',
        border: '#e2e8f0',
        radius: '0.75rem',
      },
      themes: {
        dark: {
          surface: '#0f172a',
          accent: '#818cf8',
          border: '#1e293b',
        },
      },
      prefersDarkTheme: 'dark',
      minify: parsed.data.minify,
    });
    const cssModule = compileCssModule(parsed.data.css, `${parsed.data.componentName}.module.css`, {
      minify: parsed.data.minify,
      camelCaseLocals: true,
    });
    const critical = extractCriticalCss(scoped.css, parsed.data.usedSelectors);
    const assets = await buildAssetManifestAsync([
      {
        path: `${parsed.data.componentName}.css`,
        content: processed.css,
        preload: true,
        preloadAs: 'style',
        fetchPriority: 'high',
        crossOrigin: 'anonymous',
      },
      {
        path: 'fonts/plus-jakarta-sans.woff2',
        content: 'woff2-font-binary-seed',
        preload: true,
        preloadAs: 'font',
        crossOrigin: 'anonymous',
      },
      {
        path: 'images/hero-blocks.webp',
        content: 'webp-hero-image-seed',
        preload: true,
        preloadAs: 'image',
        fetchPriority: 'high',
      },
    ]);
    const registry = createStyleRegistry();
    registry.register('tokens:vwf', designTokens.css, { layer: 'tokens' });
    registry.register(`component:${parsed.data.componentName}`, processed.css, { layer: 'component' });
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      scoped,
      processed,
      designTokens: {
        css: designTokens.css,
        cssVars: designTokens.cssVars,
        themes: designTokens.themes,
      },
      styleRegistryTag: registry.toStyleTag({
        nonce: 'vwf-ssr-nonce',
        minify: parsed.data.minify,
      }),
      cssModule,
      critical,
      assetManifest: assets,
      preloadTags: renderAssetPreloadTags(assets),
    });
  }));

  app.post('/api/valdevra/i18n/translate', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['locale', 'currency', 'acceptLanguage', 'requestUrl'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid i18n request' });
      return;
    }
    const schema = v.object({
      locale: v.string().trim().min(2).default('en'),
      count: v.number().int().min(0).max(999999).default(3),
      amount: v.number().min(0).default(1499.5),
      currency: v.string().trim().min(3).max(3).default('USD'),
      acceptLanguage: v.string().optional(),
      requestUrl: v.string().optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid i18n request', issues: parsed.errors });
      return;
    }
    const engine = createI18n({
      defaultLocale: 'en',
      supportedLocales: ['en', 'es', 'ar', 'ja'],
      initialLocale: parsed.data.locale,
      messages: serverI18nCatalog,
    });
    const negotiated =
      parsed.data.acceptLanguage || parsed.data.requestUrl
        ? detectLocaleFromRequest(
            {
              url: parsed.data.requestUrl,
              headers: parsed.data.acceptLanguage
                ? { 'accept-language': parsed.data.acceptLanguage }
                : undefined,
            },
            { supportedLocales: ['en', 'es', 'ar', 'ja'], defaultLocale: 'en' }
          )
        : { locale: engine.locale.get(), source: 'query' as const, direction: engine.direction.get() };

    const active = parsed.data.locale;
    engine.setLocale(active);
    let formattedCurrency: string;
    try {
      formattedCurrency = engine.formatCurrency(parsed.data.amount, parsed.data.currency);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid currency code',
      });
      return;
    }
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      locale: engine.locale.get(),
      direction: engine.direction.get(),
      documentAttrs: engine.getDocumentAttributes(),
      negotiated,
      translations: {
        title: engine.t('hero.title', { locale: active }),
        subtitle: engine.t('hero.subtitle'),
        deployments: engine.t('deployments', { count: parsed.data.count }),
        formattedCurrency,
        formattedDate: engine.formatDate(Date.UTC(2026, 11, 16), { dateStyle: 'long' }, undefined, 'UTC'),
        relativeTime: engine.formatRelativeTime(-2, 'day'),
        formattedList: engine.formatList(['Edge', 'Node', 'Browser']),
      },
      hreflangAlternates: buildHreflangAlternates({
        baseUrl: 'https://valdevra.dev',
        path: '/architecture',
        locales: ['en', 'es', 'ar', 'ja'],
        defaultLocale: 'en',
      }),
      catalogDiagnostic: engine.validateCatalogCompleteness(),
    });
  });

  app.post('/api/valdevra/seo/sitemap', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['baseUrl', 'title', 'description', 'canonical', 'ogImage'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid SEO request' });
      return;
    }
    const schema = v.object({
      baseUrl: v.string().trim().min(8).max(500).default('https://valdevra.dev'),
      title: v.string().trim().max(300).default('Valdevra.js Pro Architecture'),
      description: v.string().trim().max(1_000).default('Full-stack TypeScript framework with native components, SSR, SSG/ISR, and zero dependencies.'),
      canonical: v.string().trim().max(500).default('https://valdevra.dev/architecture'),
      ogImage: v.string().trim().max(500).optional(),
      html: v.string().max(200_000).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid SEO request', issues: parsed.errors });
      return;
    }

    if (!isValidHttpUrl(parsed.data.baseUrl)) {
      res.status(400).json({ ok: false, error: 'baseUrl must be a valid http:// or https:// URL' });
      return;
    }
    if (!isValidCanonicalUrl(parsed.data.canonical)) {
      res.status(400).json({
        ok: false,
        error: 'canonical must be a valid http:// or https:// URL or root-relative path',
      });
      return;
    }
    if (parsed.data.ogImage && !isValidCanonicalUrl(parsed.data.ogImage)) {
      res.status(400).json({
        ok: false,
        error: 'ogImage must be a valid http:// or https:// URL or root-relative path',
      });
      return;
    }

    const base = parsed.data.baseUrl.replace(/\/+$/, '');
    let normalizedCanonical = parsed.data.canonical;
    try {
      normalizedCanonical = normalizeCanonicalUrl(parsed.data.canonical, {
        stripTrackingParams: true,
        stripHash: true,
      });
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid canonical URL format' });
      return;
    }

    try {
      const resolvedOgImage =
        parsed.data.ogImage !== undefined
          ? parsed.data.ogImage || undefined
          : `${base}/og-card.png`;
      const alternates = buildHreflangAlternates({
        baseUrl: base,
        path: '/architecture',
        locales: ['en', 'es', 'ar'],
        defaultLocale: 'en',
        strategy: 'prefix-always',
        includeXDefault: false,
      });
      const mergedMeta = mergePageMetadata(
        {
          titleTemplate: '%s | Valdevra.js',
          keywords: ['Valdevra', 'TypeScript', 'Edge'],
          openGraph: {
            siteName: 'Valdevra Framework',
            type: 'website',
            ...(resolvedOgImage ? { image: resolvedOgImage } : {}),
          },
          twitter: { card: 'summary_large_image', site: '@valdevra' },
        },
        {
          title: parsed.data.title,
          description: parsed.data.description,
          canonical: normalizedCanonical,
          alternates,
          jsonLd: [
            createOrganizationJsonLd({ name: 'Valdevra Framework', url: base }),
            createBreadcrumbJsonLd([
              { name: 'Home', url: `${base}/` },
              { name: 'Architecture', url: normalizedCanonical },
            ]),
          ],
        }
      );

      const headTags = renderSeoHeadTags(mergedMeta);
      const sitemapXml = generateSitemapXml([
        {
          loc: `${base}/`,
          lastmod: '2026-12-16',
          changefreq: 'daily',
          priority: 1.0,
          alternates: mergedMeta.alternates,
        },
        {
          loc: `${base}/architecture`,
          lastmod: '2026-12-16',
          changefreq: 'weekly',
          priority: 0.8,
        },
      ]);
      const sitemapIndexXml = generateSitemapIndexXml([
        { loc: `${base}/sitemap-pages.xml`, lastmod: '2026-12-16' },
        { loc: `${base}/sitemap-docs.xml`, lastmod: '2026-12-16' },
      ]);
      const robotsTxt = generateRobotsTxt({
        rules: [{ userAgent: '*', allow: ['/'], disallow: ['/api/internal'] }],
        sitemaps: [`${base}/sitemap.xml`],
      });
      const seoAudit = auditSeoMetadata(mergedMeta, parsed.data.html);

      res.setHeader('cache-control', 'no-store');
      res.status(200).json({
        ok: true,
        normalizedCanonical,
        headTags,
        sitemapXml,
        sitemapIndexXml,
        robotsTxt,
        seoAudit,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid SEO sitemap input',
      });
    }
  });

  app.post('/api/valdevra/a11y/audit', (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody)) {
      res.status(400).json({ ok: false, error: 'Invalid accessibility audit payload' });
      return;
    }
    const schema = v.object({
      html: v.string().min(1).max(200_000),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Missing HTML payload for accessibility audit' });
      return;
    }
    const report = auditAccessibilityHtml(parsed.data.html);
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, report });
  });

  // 4g. Phase 17 Security Engine & Tag-Based Bounded LRU Cache Endpoints
  const serverTagCache = createTagCache({ maxEntries: 6, defaultTtlMs: 30_000 });
  serverTagCache.set('catalog:home', { items: 18, region: 'eu-west' }, { tags: ['catalog', 'home'], namespace: 'edge' });
  serverTagCache.set('catalog:featured', { items: 4, promo: true }, { tags: ['catalog', 'promo'], namespace: 'edge' });
  serverTagCache.set('profile:dev_1', { role: 'admin', plan: 'pro' }, { tags: ['user:dev_1'], namespace: 'auth' });

  const defaultAuditSampleSecret = crypto.randomBytes(24).toString('hex');
  app.post('/api/valdevra/security/audit', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['corsOrigin', 'sessionSecret'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid security audit payload' });
      return;
    }
    const schema = v.object({
      corsOrigin: v.string().default('https://valdevra.dev'),
      sessionSecret: v.string().default(defaultAuditSampleSecret),
      cookieSecure: v.boolean().default(true),
      cookieHttpOnly: v.boolean().default(true),
      csrfEnabled: v.boolean().default(true),
      rateLimitEnabled: v.boolean().default(true),
      cspEnabled: v.boolean().default(true),
      exposeStackTraces: v.boolean().default(false),
      httpsEnforced: v.boolean().default(true),
      hidePoweredBy: v.boolean().optional(),
      coop: v.boolean().optional(),
      corp: v.boolean().optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid security audit payload', issues: parsed.errors });
      return;
    }
    const nonce = generateCspNonce(16);
    const directives = {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'", 'https://api.valdevra.dev'],
      imgSrc: ["'self'", 'data:', 'https:'],
    };
    const cspHeader = buildCspHeader(directives, nonce);
    const securityHeadersMap = buildSecurityHeaders({
      contentSecurityPolicy: { directives, nonce },
      strictTransportSecurity: parsed.data.httpsEnforced
        ? { maxAgeSec: 31_536_000, includeSubDomains: true }
        : false,
      crossOriginOpenerPolicy: parsed.data.coop === false ? false : 'same-origin',
      crossOriginResourcePolicy: parsed.data.corp === false ? false : 'same-origin',
      dnsPrefetchControl: 'off',
      originAgentCluster: true,
    });
    const report = auditSecurityConfig({
      corsOrigin: parsed.data.corsOrigin === '*' ? '*' : [parsed.data.corsOrigin],
      sessionSecret: parsed.data.sessionSecret,
      cookieSecure: parsed.data.cookieSecure,
      cookieHttpOnly: parsed.data.cookieHttpOnly,
      csrfEnabled: parsed.data.csrfEnabled,
      rateLimitEnabled: parsed.data.rateLimitEnabled,
      cspEnabled: parsed.data.cspEnabled,
      exposeStackTraces: parsed.data.exposeStackTraces,
      httpsEnforced: parsed.data.httpsEnforced,
      ...(parsed.data.hidePoweredBy !== undefined ? { hidePoweredBy: parsed.data.hidePoweredBy } : {}),
      ...(parsed.data.coop === false ? { coop: false } : {}),
      ...(parsed.data.corp === false ? { corp: false } : {}),
    });
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, nonce, cspHeader, securityHeaders: securityHeadersMap, report });
  });

  app.post('/api/valdevra/security/sanitize', (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody)) {
      res.status(400).json({ ok: false, error: 'Invalid sanitize payload' });
      return;
    }
    const schema = v.object({
      html: v.string().max(50_000).default(''),
      url: v.string().max(2_048).default('https://valdevra.dev'),
      json: v.string().max(50_000).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid sanitize payload', issues: parsed.errors });
      return;
    }
    const sanitizedHtml = sanitizeHtmlSubset(parsed.data.html);
    const sanitizedUrl = sanitizeUrl(parsed.data.url);
    let sanitizedJson: unknown = null;
    if (parsed.data.json !== undefined) {
      try {
        sanitizedJson = safeJsonParse(parsed.data.json, { maxDepth: 16 });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid JSON',
          code: err instanceof ValdevraSecurityError ? err.code : 'JSON_ERROR',
        });
        return;
      }
    }
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, sanitizedHtml, sanitizedUrl, sanitizedJson });
  });

  const resolvedCsrfSecret = await internalWorkbenchSecrets.resolveSecret('CSRF_SECRET', {
    actorId: 'system:security-bootstrap',
  });
  const resolvedWebhookSecret = await internalWorkbenchSecrets.resolveSecret('WEBHOOK_SECRET', {
    actorId: 'system:security-bootstrap',
  });
  const workbenchCsrf = createCsrfTokenManager({
    secret: resolvedCsrfSecret?.reveal() || crypto.randomBytes(32).toString('hex'),
  });
  const workbenchWebhookSigner = createRequestSigner({
    secret: resolvedWebhookSecret?.reveal() || crypto.randomBytes(32).toString('hex'),
    toleranceMs: 300_000,
  });

  app.post('/api/valdevra/security/webhook-verify', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody) || hasControlCharsInStringFields(rawBody, ['subject'])) {
      res.status(400).json({ ok: false, error: 'Invalid webhook-verify payload' });
      return;
    }
    const schema = v.object({
      payload: v.string().min(1).max(20_000).default('{"event":"deploy.ready","id":"rel_41"}'),
      subject: v.string().min(1).max(120).default('studio_user'),
      tamper: v.boolean().default(false),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid webhook-verify payload', issues: parsed.errors });
      return;
    }
    const signed = await workbenchWebhookSigner.sign(parsed.data.payload);
    const candidatePayload = parsed.data.tamper ? `${parsed.data.payload} ` : parsed.data.payload;
    const webhookVerify = await workbenchWebhookSigner.verify({
      payload: candidatePayload,
      headerValue: signed.headerValue,
    });
    const csrfIssued = await workbenchCsrf.issueToken(parsed.data.subject);
    const csrfVerify = await workbenchCsrf.verifyToken(
      csrfIssued.token,
      parsed.data.tamper ? `${csrfIssued.token}x` : csrfIssued.token
    );
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      headerValue: signed.headerValue,
      webhookVerify,
      csrfTokenPreview: `${csrfIssued.token.slice(0, 24)}...`,
      csrfVerify,
    });
  }));

  app.post('/api/valdevra/security/ssrf-check', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['url', 'rootDir', 'untrustedPath', 'allowedHosts'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid SSRF/path payload' });
      return;
    }
    const schema = v.object({
      url: v.string().min(1).max(500),
      allowedHosts: v.array(v.string()).optional(),
      allowHttp: v.boolean().default(false),
      allowPrivateIps: v.boolean().default(false),
      rootDir: v.string().default('/srv/uploads'),
      untrustedPath: v.string().default('avatars/user-01.png'),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid SSRF/path payload', issues: parsed.errors });
      return;
    }
    const urlCheck = validateOutboundUrl(parsed.data.url, {
      allowedHosts: parsed.data.allowedHosts,
      allowHttp: parsed.data.allowHttp,
      allowPrivateIps: parsed.data.allowPrivateIps,
    });
    let pathCheck: { ok: boolean; safeRelativePath?: string; resolvedPath?: string; code?: string; error?: string };
    try {
      const resolved = resolveSafePath(parsed.data.rootDir, parsed.data.untrustedPath);
      pathCheck = { ok: true, ...resolved };
    } catch (err) {
      pathCheck = {
        ok: false,
        code: err instanceof ValdevraSecurityError ? err.code : 'PATH_ERROR',
        error: err instanceof Error ? err.message : 'Path rejected',
      };
    }
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, urlCheck, pathCheck });
  });

  app.post('/api/valdevra/security/upload-validate', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['filename', 'declaredMime', 'allowedMimes'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid upload validation payload' });
      return;
    }
    const schema = v.object({
      filename: v.string().min(1).max(200),
      declaredMime: v.string().max(120).optional(),
      base64Bytes: v.string().max(262_144),
      maxBytes: v.number().int().min(1).max(10_485_760).default(1_048_576),
      allowedMimes: v.array(v.string()).default(['image/png', 'image/jpeg', 'application/pdf', 'application/json']),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid upload validation payload', issues: parsed.errors });
      return;
    }
    const compactB64 = parsed.data.base64Bytes.replace(/\s+/g, '');
    if (
      compactB64.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(compactB64)
    ) {
      res.status(400).json({ ok: false, error: 'Invalid Base64 upload byte stream' });
      return;
    }
    const rawBuf = Buffer.from(compactB64, 'base64');
    const result = validateUploadFile({
      filename: parsed.data.filename,
      declaredMime: parsed.data.declaredMime,
      bytes: new Uint8Array(rawBuf),
      maxBytes: parsed.data.maxBytes,
      allowedMimes: parsed.data.allowedMimes,
    });
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, result });
  });

  app.post('/api/valdevra/cache/tag-demo', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['key', 'namespace', 'tag', 'tags'])
    ) {
      res.status(400).json({ ok: false, error: 'Invalid cache action' });
      return;
    }
    const schema = v.object({
      action: v.enum(['inspect', 'set', 'get', 'invalidateTag', 'invalidateNamespace', 'reset']).default('inspect'),
      key: v.string().default('catalog:home'),
      namespace: v.string().default('edge'),
      tag: v.string().default('catalog'),
      tags: v.array(v.string()).optional(),
      value: v.unknown().optional(),
      ttlMs: v.number().int().min(100).max(3_600_000).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid cache action', issues: parsed.errors });
      return;
    }
    let detail: unknown = null;
    const d = parsed.data;
    if (d.action === 'set') {
      serverTagCache.set(d.key, d.value ?? { updatedAt: new Date().toISOString() }, {
        namespace: d.namespace,
        tags: d.tags ?? [d.tag],
        ttlMs: d.ttlMs ?? 30_000,
      });
      detail = { stored: `${d.namespace}:${d.key}` };
    } else if (d.action === 'get') {
      detail = serverTagCache.get(d.key, { namespace: d.namespace });
    } else if (d.action === 'invalidateTag') {
      detail = { invalidatedCount: serverTagCache.invalidateTag(d.tag), tag: d.tag };
    } else if (d.action === 'invalidateNamespace') {
      detail = { invalidatedCount: serverTagCache.invalidateNamespace(d.namespace), namespace: d.namespace };
    } else if (d.action === 'reset') {
      serverTagCache.clear();
      serverTagCache.set('catalog:home', { items: 18, region: 'eu-west' }, { tags: ['catalog', 'home'], namespace: 'edge' });
      serverTagCache.set('catalog:featured', { items: 4, promo: true }, { tags: ['catalog', 'promo'], namespace: 'edge' });
      detail = { reset: true };
    }
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      detail,
      stats: serverTagCache.getStats(),
      keys: serverTagCache.listKeys(),
    });
  });

  // 4h. Pro Studio Integration Configuration & Credential Management APIs
  // Zero third-party credentials come from backend process.env; all secrets are
  // AES-256-GCM encrypted in-vault and never returned in raw form.
  const IntegrationEnvSchema = v.enum(['development', 'testing', 'staging', 'production']);
  const IntegrationCategorySchema = v.enum(INTEGRATION_CATEGORIES);
  const handleIntegrationError = (res: express.Response, err: unknown) => {
    const code = (err as { code?: string })?.code ?? 'INTEGRATION_ERROR';
    const message = err instanceof Error ? err.message : 'Integration operation failed';
    const status =
      code === 'INTEGRATION_NOT_FOUND'
        ? 404
        : code === 'PERMISSION_DENIED'
        ? 403
        : code === 'SSRF_BLOCKED' ||
          code === 'INVALID_ENDPOINT' ||
          code === 'INVALID_OPTIONS' ||
          code === 'INVALID_SECRET_VALUE' ||
          code === 'INVALID_ENVIRONMENT' ||
          code === 'INVALID_HEADER' ||
          code === 'INVALID_SECRET_KEY' ||
          code === 'INVALID_SCOPE'
        ? 400
        : 500;
    res.setHeader('cache-control', 'no-store');
    res.status(status).json({ ok: false, code, error: serverSecrets.redactText(message) });
  };

  app.get('/api/valdevra/integrations', (req, res) => {
    try {
      if (req.query.environment !== undefined && typeof req.query.environment !== 'string') {
        res.setHeader('cache-control', 'no-store');
        res.status(400).json({ ok: false, error: 'Invalid environment parameter' });
        return;
      }
      const envParam = typeof req.query.environment === 'string' ? req.query.environment : 'development';
      const parsedEnv = IntegrationEnvSchema.safeParse(envParam);
      if (!parsedEnv.success) {
        res.setHeader('cache-control', 'no-store');
        res.status(400).json({ ok: false, error: 'Invalid environment parameter' });
        return;
      }
      if (
        req.query.projectId !== undefined &&
        (typeof req.query.projectId !== 'string' || CONTROL_CHAR_RE.test(req.query.projectId))
      ) {
        res.setHeader('cache-control', 'no-store');
        res.status(400).json({ ok: false, error: 'Invalid projectId parameter' });
        return;
      }
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : 'valdevra-studio';

      let categoryFilter: IntegrationCategory | undefined;
      if (req.query.category !== undefined) {
        if (typeof req.query.category !== 'string' || CONTROL_CHAR_RE.test(req.query.category)) {
          res.setHeader('cache-control', 'no-store');
          res.status(400).json({ ok: false, error: 'Invalid category parameter' });
          return;
        }
        const trimmedCategory = req.query.category.trim();
        if (trimmedCategory) {
          const parsedCategory = IntegrationCategorySchema.safeParse(trimmedCategory);
          if (!parsedCategory.success) {
            res.setHeader('cache-control', 'no-store');
            res.status(400).json({ ok: false, error: 'Invalid category parameter' });
            return;
          }
          categoryFilter = parsedCategory.data;
        }
      }

      const statuses = serverIntegrations.listStatuses({
        projectId,
        environment: parsedEnv.data as IntegrationEnvironment,
        ...(categoryFilter ? { category: categoryFilter } : {}),
      });
      res.setHeader('cache-control', 'no-store');
      res.status(200).json({
        ok: true,
        projectId,
        environment: parsedEnv.data,
        environments: INTEGRATION_ENVIRONMENTS,
        vault: serverIntegrations.getVaultStats(),
        integrations: statuses,
      });
    } catch (err) {
      handleIntegrationError(res, err);
    }
  });

  app.post('/api/valdevra/integrations/configure', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['integrationId', 'projectId', 'permissions', 'endpoint']) ||
      hasControlCharsInRecordKeys(rawBody.credentials) ||
      hasControlCharsInRecordValues(rawBody.credentials) ||
      hasControlCharsInRecordKeys(rawBody.options)
    ) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid integration configuration payload' });
      return;
    }
    const schema = v.object({
      integrationId: v.string().trim().min(1).max(120),
      projectId: v.string().trim().min(1).max(120).default('valdevra-studio'),
      environment: IntegrationEnvSchema.default('development'),
      enabled: v.boolean().optional(),
      endpoint: v.string().max(500).nullable().optional(),
      options: v.record(v.unknown()).optional(),
      credentials: v.record(v.string()).optional(),
      permissions: v.array(v.string().trim().min(1).max(120)).max(32).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid integration configuration payload', issues: parsed.errors });
      return;
    }
    try {
      const status = await serverIntegrations.configure({
        integrationId: parsed.data.integrationId,
        projectId: parsed.data.projectId,
        environment: parsed.data.environment as IntegrationEnvironment,
        enabled: parsed.data.enabled,
        endpoint: parsed.data.endpoint,
        options: parsed.data.options,
        credentials: parsed.data.credentials,
        permissions: parsed.data.permissions,
        actorId: 'pro-studio',
      });
      res.setHeader('cache-control', 'no-store');
      res.status(200).json({ ok: true, integration: status });
    } catch (err) {
      handleIntegrationError(res, err);
    }
  }));

  app.post('/api/valdevra/integrations/rotate', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['integrationId', 'projectId']) ||
      hasControlCharsInRecordKeys(rawBody.credentials) ||
      hasControlCharsInRecordValues(rawBody.credentials)
    ) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid credential rotation payload' });
      return;
    }
    const schema = v.object({
      integrationId: v.string().trim().min(1).max(120),
      projectId: v.string().trim().min(1).max(120).default('valdevra-studio'),
      environment: IntegrationEnvSchema.default('development'),
      credentials: v.record(v.string().min(1)),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid credential rotation payload', issues: parsed.errors });
      return;
    }
    try {
      const status = await serverIntegrations.rotateCredentials({
        integrationId: parsed.data.integrationId,
        projectId: parsed.data.projectId,
        environment: parsed.data.environment as IntegrationEnvironment,
        credentials: parsed.data.credentials,
        actorId: 'pro-studio',
      });
      res.setHeader('cache-control', 'no-store');
      res.status(200).json({ ok: true, integration: status });
    } catch (err) {
      handleIntegrationError(res, err);
    }
  }));

  app.post('/api/valdevra/integrations/revoke', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['integrationId', 'projectId', 'keys'])
    ) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid revocation payload' });
      return;
    }
    const schema = v.object({
      integrationId: v.string().trim().min(1).max(120),
      projectId: v.string().trim().min(1).max(120).default('valdevra-studio'),
      environment: IntegrationEnvSchema.default('development'),
      keys: v.array(v.string().trim().min(1).max(120)).max(32).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid revocation payload', issues: parsed.errors });
      return;
    }
    try {
      const status = serverIntegrations.revokeCredentials({
        integrationId: parsed.data.integrationId,
        projectId: parsed.data.projectId,
        environment: parsed.data.environment as IntegrationEnvironment,
        keys: parsed.data.keys,
        actorId: 'pro-studio',
      });
      res.setHeader('cache-control', 'no-store');
      res.status(200).json({ ok: true, integration: status });
    } catch (err) {
      handleIntegrationError(res, err);
    }
  });

  app.post('/api/valdevra/integrations/toggle', (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['integrationId', 'projectId'])
    ) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid toggle payload' });
      return;
    }
    const schema = v.object({
      integrationId: v.string().trim().min(1).max(120),
      projectId: v.string().trim().min(1).max(120).default('valdevra-studio'),
      environment: IntegrationEnvSchema.default('development'),
      enabled: v.boolean(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid toggle payload', issues: parsed.errors });
      return;
    }
    try {
      const status = serverIntegrations.setEnabled({
        integrationId: parsed.data.integrationId,
        projectId: parsed.data.projectId,
        environment: parsed.data.environment as IntegrationEnvironment,
        enabled: parsed.data.enabled,
        actorId: 'pro-studio',
      });
      res.setHeader('cache-control', 'no-store');
      res.status(200).json({ ok: true, integration: status });
    } catch (err) {
      handleIntegrationError(res, err);
    }
  });

  app.post('/api/valdevra/integrations/test', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['integrationId', 'projectId'])
    ) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid test payload' });
      return;
    }
    const schema = v.object({
      integrationId: v.string().trim().min(1).max(120),
      projectId: v.string().trim().min(1).max(120).default('valdevra-studio'),
      environment: IntegrationEnvSchema.default('development'),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid test payload', issues: parsed.errors });
      return;
    }
    try {
      const result = await serverIntegrations.testConnection({
        integrationId: parsed.data.integrationId,
        projectId: parsed.data.projectId,
        environment: parsed.data.environment as IntegrationEnvironment,
        actorId: 'pro-studio',
      });
      const integration = serverIntegrations.getStatus(parsed.data.integrationId, {
        projectId: parsed.data.projectId,
        environment: parsed.data.environment as IntegrationEnvironment,
      });
      res.setHeader('cache-control', 'no-store');
      res.status(200).json({ ok: true, result, integration });
    } catch (err) {
      handleIntegrationError(res, err);
    }
  }));

  app.post('/api/valdevra/integrations/api-proxy', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, [
        'integrationId',
        'projectId',
        'url',
        'credentialKey',
        'authHeaderName',
        'allowedHosts',
      ]) ||
      hasControlCharsInRecordKeys(rawBody.headers) ||
      hasControlCharsInRecordValues(rawBody.headers)
    ) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid external API proxy payload' });
      return;
    }
    const schema = v.object({
      integrationId: v.string().trim().min(1).max(120).default('api:external'),
      projectId: v.string().trim().min(1).max(120).default('valdevra-studio'),
      environment: IntegrationEnvSchema.default('development'),
      url: v.string().trim().min(8).max(2048),
      method: v.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('GET'),
      authType: v.enum(['none', 'bearer', 'api-key', 'oauth', 'custom-header']).default('none'),
      credentialKey: v.string().trim().min(1).max(120).optional(),
      authHeaderName: v.string().trim().min(1).max(120).optional(),
      headers: v.record(v.string()).optional(),
      body: v.unknown().optional(),
      allowedHosts: v.array(v.string().trim().min(1).max(255)).max(32).optional(),
      timeoutMs: v.number().int().min(100).max(15000).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid external API proxy payload', issues: parsed.errors });
      return;
    }
    try {
      const response = await serverIntegrations.executeExternalApi({
        ...parsed.data,
        environment: parsed.data.environment as IntegrationEnvironment,
        actorId: 'pro-studio',
        allowHttp: false,
        allowPrivateIps: false,
      });
      res.setHeader('cache-control', 'no-store');
      res.status(200).json({ ok: true, response });
    } catch (err) {
      handleIntegrationError(res, err);
    }
  }));

  // 4i. PRO Maturity Analytics & Immutable Snapshot Store APIs (Zero @valdevra/core runtime overhead)
  app.get('/api/valdevra/analytics/overview', (req, res) => {
    const rawFormat = req.query.format;
    if (rawFormat !== undefined) {
      if (typeof rawFormat !== 'string' || CONTROL_CHAR_RE.test(rawFormat)) {
        res.setHeader('cache-control', 'no-store');
        res.status(400).json({ ok: false, error: 'Invalid analytics format parameter' });
        return;
      }
      const normFormat = rawFormat.trim().toLowerCase();
      if (normFormat === 'markdown' || normFormat === 'md') {
        res.setHeader('cache-control', 'no-store');
        res.status(200).type('text/markdown; charset=utf-8').send(serverAnalytics.formatMarkdownSummary());
        return;
      }
      if (normFormat !== 'json' && normFormat !== '') {
        res.setHeader('cache-control', 'no-store');
        res.status(400).json({ ok: false, error: 'Unsupported analytics format; expected "json" or "markdown"' });
        return;
      }
    }
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      ...serverAnalytics.getOverview(),
    });
  });

  const MAX_ANALYTICS_SSE_CLIENTS = 64;

  app.get('/api/valdevra/analytics/snapshots', (req, res) => {
    const all = serverAnalytics.store.getAll();
    const rawFrom = typeof req.query.from === 'string' ? req.query.from : '';
    const rawTo = typeof req.query.to === 'string' ? req.query.to : '';
    if (
      CONTROL_CHAR_RE.test(rawFrom) ||
      CONTROL_CHAR_RE.test(rawTo) ||
      rawFrom.length > 128 ||
      rawTo.length > 128
    ) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid snapshot comparison identifier' });
      return;
    }
    const fromId = rawFrom.trim();
    const toId = rawTo.trim();
    if ((fromId && !toId) || (!fromId && toId)) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Both "from" and "to" snapshot identifiers are required' });
      return;
    }
    const diff =
      fromId && toId
        ? serverAnalytics.compareSnapshots(fromId, toId)
        : serverAnalytics.store.getLatestDiff();

    if (fromId && toId && !diff) {
      res.setHeader('cache-control', 'no-store');
      res.status(404).json({ ok: false, error: 'Snapshot comparison target not found' });
      return;
    }

    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      count: all.length,
      snapshots: all.map((snap) => ({
        snapshotId: snap.snapshotId,
        sequence: snap.sequence,
        label: snap.label,
        timestamp: snap.timestamp,
        repository: snap.repository,
        globalMetrics: snap.globalMetrics,
        domainProDistribution: snap.domainProDistribution,
        proDistribution: snap.proDistribution,
        priorityDistribution: snap.priorityDistribution,
      })),
      diff,
    });
  });

  app.post('/api/valdevra/analytics/snapshots', (req, res) => {
    const rawBody = req.body ?? {};
    if (!isPlainRecord(rawBody) || (typeof rawBody.label === 'string' && CONTROL_CHAR_RE.test(rawBody.label))) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Snapshot payload invalid or contains control characters' });
      return;
    }
    const schema = v.object({
      label: v.string().trim().min(1).max(160).optional(),
    });
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      res.setHeader('cache-control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid snapshot payload', issues: parsed.errors });
      return;
    }
    const { snapshot, diff } = serverAnalytics.captureNewSnapshot({
      label: parsed.data.label ?? `Manual Studio Snapshot (${new Date().toISOString()})`,
    });
    serverAuditLog.record({
      category: 'runtime',
      action: 'analytics:snapshot-captured',
      outcome: 'allowed',
      resource: snapshot.snapshotId,
      metadata: {
        sequence: snapshot.sequence,
        proReadinessPct: snapshot.globalMetrics.proProductionReadinessPct,
        regressions: diff?.regressions.length ?? 0,
      },
    });
    res.setHeader('cache-control', 'no-store');
    res.status(201).json({
      ok: true,
      snapshot: {
        snapshotId: snapshot.snapshotId,
        sequence: snapshot.sequence,
        label: snapshot.label,
        timestamp: snapshot.timestamp,
        repository: snapshot.repository,
        globalMetrics: snapshot.globalMetrics,
        domainProDistribution: snapshot.domainProDistribution,
        proDistribution: snapshot.proDistribution,
        priorityDistribution: snapshot.priorityDistribution,
      },
      diff,
    });
  });

  app.get('/api/valdevra/analytics/events', (req, res) => {
    if (analyticsSseCleanups.size >= MAX_ANALYTICS_SSE_CLIENTS) {
      res.setHeader('cache-control', 'no-store');
      res.status(503).json({ ok: false, error: 'Too many active analytics streams' });
      return;
    }
    res.status(200);
    res.setHeader('content-type', 'text/event-stream; charset=utf-8');
    res.setHeader('cache-control', 'no-cache, no-transform');
    res.setHeader('x-accel-buffering', 'no');
    res.setHeader('connection', 'close');
    res.flushHeaders?.();

    const writeEvent = (event: string, payload: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const initialOverview = serverAnalytics.getOverview();
    writeEvent('analytics-sync', {
      snapshotId: initialOverview.snapshotId,
      snapshotCount: initialOverview.snapshotCount,
      lastSyncTimestamp: initialOverview.lastSyncTimestamp,
      collectorActive: initialOverview.collectorActive,
      continuousMonitoring: initialOverview.continuousMonitoring,
      globalMetrics: initialOverview.globalMetrics,
    });

    const unsub = serverAnalytics.store.subscribe(({ snapshot, diff }) => {
      writeEvent('snapshot-recorded', {
        snapshotId: snapshot.snapshotId,
        sequence: snapshot.sequence,
        label: snapshot.label,
        timestamp: snapshot.timestamp,
        globalMetrics: snapshot.globalMetrics,
        regressions: diff?.regressions.length ?? 0,
      });
    });

    const heartbeatTimer = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(': heartbeat\n\n');
      }
    }, 15_000);
    heartbeatTimer.unref?.();

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearInterval(heartbeatTimer);
      unsub();
      analyticsSseCleanups.delete(cleanup);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    };

    analyticsSseCleanups.add(cleanup);
    req.on('close', cleanup);
    res.on('close', cleanup);
  });

  app.get('/robots.txt', (req, res) => {
    const origin = resolveSafeOrigin(req, PORT);
    res.type('text/plain').send(
      generateRobotsTxt({
        rules: [{ userAgent: '*', allow: ['/'], disallow: ['/api/valdevra/secrets', '/api/valdevra/integrations'] }],
        sitemaps: [`${origin}/sitemap.xml`],
      })
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const base = resolveSafeOrigin(req, PORT);
    res.type('application/xml').send(
      generateSitemapXml([
        { loc: `${base}/`, lastmod: '2026-12-16', changefreq: 'daily', priority: 1.0 },
        { loc: `${base}/api/valdevra/openapi.json`, lastmod: '2026-12-16', changefreq: 'weekly', priority: 0.5 },
      ])
    );
  });

  app.post('/api/valdevra/ai/mcp', asyncRoute(async (req, res) => {
    const rpcRes = await serverAi.mcpServer.handleJsonRpc(req.body, {
      actorId: 'studio-mcp-client',
      grantedPermissions: ['runtime:read'],
    });
    if (rpcRes === null) {
      res.status(204).end();
      return;
    }
    res.json(rpcRes);
  }));

  app.get('/.well-known/agent.json', (req, res) => {
    const origin = resolveSafeOrigin(req, PORT);
    res.json(serverAi.a2aServer.getAgentCard(origin));
  });

  app.post('/api/valdevra/a2a', asyncRoute(async (req, res) => {
    const rpcRes = await serverAi.a2aServer.handleJsonRpc(req.body, {
      userId: 'a2a-client',
      actorId: 'a2a-client',
      grantedPermissions: ['runtime:read'],
    });
    res.json(rpcRes);
  }));

  app.get('/api/valdevra/manifest', (_req, res) => {
    res.json({
      manifest: appCompiler.getManifest(),
      diGraph: container.inspectGraph(),
      mountedEndpoints: mountedCount,
    });
  });

  const handleLivenessProbe = (_req: express.Request, res: express.Response) => {
    const telemetry = container.resolve(TelemetryToken);
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      status: 'alive',
      framework: 'Valdevra Web Framework Pro',
      version: VALDEVRA_RELEASE,
      uptimeSec: telemetry.getUptimeSec(),
    });
  };
  app.get('/livez', handleLivenessProbe);
  app.get('/api/valdevra/live', handleLivenessProbe);

  const handleReadinessProbe = asyncRoute(async (_req, res) => {
    const draining = isServerShuttingDown();
    const health = await vwfApp.checkHealth();
    const ready = !draining && health.healthy;
    res.setHeader('cache-control', 'no-store');
    res.status(ready ? 200 : 503).json({
      ok: ready,
      status: draining ? 'draining' : ready ? 'ready' : health.status,
      shuttingDown: draining,
      phase: vwfApp.getPhase(),
      checks: health.checks,
    });
  });
  app.get('/readyz', handleReadinessProbe);
  app.get('/api/valdevra/ready', handleReadinessProbe);
  app.get('/api/health', handleReadinessProbe);

  const SsrRequestSchema = v.object({
    path: v.string().trim().min(1).max(120),
    paramId: v.string().trim().max(64).optional(),
  });

  app.post('/api/valdevra/ssr', asyncRoute(async (req, res) => {
    const rawBody = req.body ?? {};
    if (
      !isPlainRecord(rawBody) ||
      hasControlCharsInStringFields(rawBody, ['path', 'paramId'])
    ) {
      res.status(400).json({ error: 'Invalid SSR request' });
      return;
    }
    const parsed = SsrRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid SSR request', issues: parsed.errors });
      return;
    }
    const params: Record<string, string> = parsed.data.paramId
      ? { id: parsed.data.paramId }
      : {};
    const rendered = await appCompiler.renderPage(parsed.data.path, params);
    res.json(rendered);
  }));

  app.get('/api/valdevra/openapi.json', (req, res) => {
    const origin = resolveSafeOrigin(req, PORT);
    const spec = generateOpenApiSpec({
      title: 'Valdevra.js Pro Full-Stack API',
      version: VALDEVRA_RELEASE,
      serverUrl: origin,
      endpoints,
    });
    res.json(spec);
  });

  app.get('/api/valdevra/sdk.ts', (req, res) => {
    const origin = resolveSafeOrigin(req, PORT);
    const spec = generateOpenApiSpec({
      title: 'Valdevra.js Pro Full-Stack API',
      version: VALDEVRA_RELEASE,
      serverUrl: origin,
      endpoints,
    });
    res.type('text/plain').send(generateTypeScriptClient(spec, endpoints));
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use('/assets', (_req, res) => {
      res.setHeader('cache-control', 'no-store');
      res.status(404).type('text/plain').send('Asset not found');
    });
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('cache-control', 'no-cache');
          }
        },
      })
    );
    app.use('/api', (req, res) => {
      res.status(404).json({
        error: 'Not Found',
        path: sanitizeRequestPathForLog(req.originalUrl),
      });
    });
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      res.setHeader('cache-control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const errObj =
        typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
      const errType = typeof errObj?.type === 'string' ? errObj.type : '';
      const rawStatus =
        err instanceof ValdevraHttpError
          ? err.statusCode
          : typeof errObj?.statusCode === 'number'
          ? errObj.statusCode
          : typeof errObj?.status === 'number'
          ? errObj.status
          : 500;
      const status =
        Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;

      if (errType === 'entity.parse.failed' || (err instanceof SyntaxError && status === 400)) {
        res.status(400).json({ ok: false, error: 'Malformed JSON request body' });
        return;
      }
      if (errType === 'entity.too.large' || status === 413) {
        res.status(413).json({ ok: false, error: 'Request payload exceeds 256kb limit' });
        return;
      }

      const exposeMessage =
        err instanceof ValdevraHttpError ? err.expose : !IS_PROD && status < 500;
      const message =
        exposeMessage && err instanceof Error
          ? err.message
          : status >= 500
          ? 'Internal server error'
          : 'Bad request';

      if (status >= 500) {
        logger.error('Unhandled Express server error', {
          status,
          message: formatErrorMessage(err),
        });
      }
      res.status(status).json({ ok: false, error: message });
    }
  );

  const server = http.createServer(app);

  // 5. Mount Real-Time WebSocket Server on same HTTP port 3000 via createRealtimeHub()
  const wss = new WebSocketServer({ server, path: '/ws/channels' });
  wss.on('connection', (sock, req) => {
    const headers = sanitizeIncomingHeaders(req.headers);
    const conn = realtimeHub.attachConnection(sock, {
      headers,
      url: req.url,
    });
    sock.on('message', (raw) => {
      void conn.handleMessage(raw);
    });
    sock.on('close', () => {
      conn.detach();
    });
    sock.on('error', () => {
      conn.detach();
    });
  });

  const shutdownHandle = attachGracefulShutdown(server, {
    wsServer: wss,
    hooks: [
      () => realtimeHub.close(),
      () => {
        for (const closeAnalyticsSse of [...analyticsSseCleanups]) {
          closeAnalyticsSse();
        }
      },
      () => serverScheduler.stop(),
      () => serverJobQueue.stop(),
      () => serverAi.mcpServer.close(),
      () => serverIntegrations.cleanup(),
      () => vwfApp.stop(),
    ],
    onLog: (msg) => logger.info(msg),
    exitProcess: true,
  });
  isServerShuttingDown = shutdownHandle.isShuttingDown;

  server.listen(PORT, HOST, () => {
    logger.info(`Valdevra.js Pro Full-Stack Server listening on http://${HOST}:${PORT}`, {
      host: HOST,
      port: PORT,
      region: env.FLY_REGION,
      endpoints: mountedCount,
    });
  });
}

startServer().catch((err) => {
  logger.error('Fatal server startup error', {
    message: formatErrorMessage(err),
  });
  process.exitCode = 1;
});
