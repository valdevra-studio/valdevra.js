import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { SelectSheet } from './SelectSheet';
import {
  auditAccessibilityHtml,
  auditSecurityConfig,
  auditSeoMetadata,
  authenticateJwtOrApiKey,
  buildAssetManifest,
  buildAssetManifestAsync,
  buildCspHeader,
  buildHref,
  buildHreflangAlternates,
  buildPreloadLinks,
  buildSecurityHeaders,
  buildStaticSite,
  compileCssModule,
  compileFileRoutes,
  compileSqlQuery,
  compileValdevraProject,
  compileValdevraSource,
  computeContrastRatio,
  computed,
  createAccountLockoutManager,
  createApiKeyStore,
  createAsyncResource,
  createSelector,
  createAwsV4PresignedUrl,
  createBreadcrumbJsonLd,
  createCsrfTokenManager,
  createDataLoader,
  createDeploymentPlan,
  createI18n,
  createJwtManager,
  createMetricsRegistry,
  createMigrationRunner,
  createOrganizationJsonLd,
  createPasswordHasher,
  createPipeline,
  createRepository,
  createRequestSigner,
  createRouter,
  createStyleRegistry,
  createTagCache,
  createTenantRegistry,
  createTracer,
  createValdevraApp,
  defineConfig,
  defineCssPlugin,
  defineDesignTokens,
  defineExtensionPoint,
  defineGraphqlSchema,
  definePolicy,
  defineRoute,
  defineStaticRoute,
  defineTable,
  detectLocaleFromRequest,
  effect,
  effectScope,
  errorBoundary,
  escapeHtml,
  executeGraphql,
  extractCriticalCss,
  generateCspNonce,
  generatePluginScaffold,
  generateResourceScaffold,
  generateRobotsTxt,
  generateSitemapIndexXml,
  generateSitemapXml,
  graphqlQuery,
  mergePageMetadata,
  nextTick,
  normalizeCanonicalUrl,
  onReactiveTrace,
  onScopeDispose,
  processCss,
  reactive,
  renderAssetPreloadTags,
  renderRscFlightStream,
  renderSeoHeadTags,
  renderStreamingSsr,
  requirePermission,
  resolveSafePath,
  rscElement,
  rscSuspense,
  sanitizeFilename,
  sanitizeHtmlSubset,
  sanitizeUrl,
  scopeCss,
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
  validateOutboundUrl,
  validateUploadFile,
  ValdevraHttpError,
  ValdevraSecurityError,
  VALDEVRA_RELEASE,
  watch,
  type A11yAuditReport,
  type ApiKeyPublicRecord,
  type AssetManifest,
  type CompilerTarget,
  type CompileProjectResult,
  type CompileSourceResult,
  type CriticalCssResult,
  type CssModuleResult,
  type DeployPlatform,
  type DeploymentPlan,
  type FileRouteEntry,
  type GeneratedScaffoldFile,
  type I18nCatalogDiagnostic,
  type LatencyHistogram,
  type LocaleDetectionSource,
  type LockoutStatus,
  type MountStats,
  type OutboundUrlValidationResult,
  type ProcessedCssResult,
  type ProjectModuleInput,
  type RouterState,
  type ScopedCssResult,
  type SecurityAuditReport,
  type SeoAuditReport,
  type SqlDialect,
  type StaticBuildManifest,
  type StreamChunkTrace,
  type TagCacheStats,
  type TenantRecord,
  type TraceRecord,
  type UploadValidationResult,
  type VwfDiagnosticsReport,
} from '../valdevra';
import {
  callRscAction,
  consumeRscFlightStream,
  decodeRscFlightText,
  useFieldArray,
  useForm,
  ValdevraRscOutlet,
  type DecodedRscPayload,
} from '../valdevra/react';
import { computeVirtualWindow, inspectRenderTree } from '../valdevra/view';
import {
  auditRenderTreeA11y,
  createRenderDiagnosticsSession,
  renderResourceHintTags,
  runViewTransition,
} from '../valdevra/viewInterop';
import {
  Accordion,
  Alert,
  Breadcrumb,
  Checkbox,
  Combobox,
  createToastStore,
  DataTable,
  Dialog,
  Drawer,
  DropdownMenu,
  Pagination,
  ProgressBar,
  RadioGroup,
  Select,
  Skeleton,
  Switch,
  Tabs,
  ToastRegion,
  Tooltip,
  VirtualList,
} from '../valdevra/viewComponents';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Banner,
  Card,
  Checklist,
  CodeBlock,
  Collapsible,
  ColorSwatchPicker,
  CommandList,
  ConfirmDialog,
  CopyButton,
  DescriptionList,
  EmptyState,
  FileDropzone,
  FilterChips,
  InlineAlert,
  JsonViewer,
  Kbd,
  KeyValueEditor,
  MeterBar,
  MultiSelect,
  NumberInput,
  PasswordInput,
  PinInput,
  Popover,
  ProgressRing,
  Rating,
  ScrollArea,
  SearchField,
  SegmentedControl,
  Separator,
  SkipLink,
  Slider,
  Sparkline,
  Spinner,
  SplitPane,
  StatCard,
  StatusDot,
  Stepper,
  TagInput,
  Textarea,
  TimeAgo,
  Timeline,
  ToggleButton,
  TreeView,
} from '../valdevra/viewProComponents';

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
          <label htmlFor="repo-region" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Region
          </label>
          <SelectSheet
            id="repo-region"
            title="Region"
            value={regionInput}
            mono
            size="compact"
            options={[
              { value: 'eu-west', label: 'eu-west', description: 'Europe (Dublin)' },
              { value: 'us-east', label: 'us-east', description: 'US East (Virginia)' },
              { value: 'ap-south', label: 'ap-south', description: 'Asia Pacific (Mumbai)' },
            ]}
            onChange={(next) => setRegionInput(next as 'us-east' | 'eu-west' | 'ap-south')}
          />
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
          <div className="w-36">
            <SelectSheet
              id="repo-filter-region"
              title="Filter by Region"
              value={filterRegion}
              mono
              size="compact"
              options={[
                { value: 'all', label: 'all', description: 'Show all regions' },
                { value: 'eu-west', label: 'eu-west' },
                { value: 'us-east', label: 'us-east' },
                { value: 'ap-south', label: 'ap-south' },
              ]}
              onChange={(next) => setFilterRegion(next as 'all' | 'us-east' | 'eu-west' | 'ap-south')}
            />
          </div>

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
          <table aria-label="Repository query results" className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <th scope="col" className="px-3 py-2">ID</th>
                <th scope="col" className="px-3 py-2">Slug</th>
                <th scope="col" className="px-3 py-2">Region</th>
                <th scope="col" className="px-3 py-2 text-right">Replicas</th>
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
            <table aria-label="Route latency histograms" className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <th scope="col" className="px-3 py-2">Route</th>
                  <th scope="col" className="px-3 py-2 text-right">Count</th>
                  <th scope="col" className="px-3 py-2 text-right">p50 (ms)</th>
                  <th scope="col" className="px-3 py-2 text-right">p95 (ms)</th>
                  <th scope="col" className="px-3 py-2 text-right">p99 (ms)</th>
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
        <div className="w-full sm:w-56">
          <label htmlFor="rbac-role" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Subject Role
          </label>
          <SelectSheet
            id="rbac-role"
            title="Subject Role"
            subtitle="Role claim embedded in the signed JWT."
            value={role}
            mono
            size="compact"
            options={[
              { value: 'admin', label: 'admin', description: 'Read + deploy permissions' },
              { value: 'developer', label: 'developer', description: 'Read-only access' },
              { value: 'viewer', label: 'viewer', description: 'Denied by policy guard' },
            ]}
            onChange={(next) => setRole(next as 'admin' | 'developer' | 'viewer')}
          />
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
          <table aria-label="API key registry" className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <th scope="col" className="px-3 py-2">Prefix</th>
                <th scope="col" className="px-3 py-2">Name</th>
                <th scope="col" className="px-3 py-2">Roles</th>
                <th scope="col" className="px-3 py-2">Status</th>
                <th scope="col" className="px-3 py-2 text-right">Action</th>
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
          <table aria-label="Streaming SSR chunk trace" className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <th scope="col" className="px-3 py-2">Chunk Phase</th>
                <th scope="col" className="px-3 py-2 text-right">Offset (ms)</th>
                <th scope="col" className="px-3 py-2 text-right">Bytes</th>
                <th scope="col" className="px-3 py-2">Wire Preview</th>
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
            Generates strict TypeScript resource schemas, repositories, REST endpoints, or @valdevra/valdevra SDK plugins with native Node tests.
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
              Plugin ID (@valdevra/valdevra SDK)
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
  const [deployHealthPath, setDeployHealthPath] = useState<'/api/health' | '/readyz'>('/api/health');
  const [deployPlan, setDeployPlan] = useState<DeploymentPlan>(() =>
    createDeploymentPlan({
      platform: 'cloudflare-workers',
      config: defineConfig({ appName: 'valdevra-tenant-edge', target: 'edge', port: 3000 }),
      region: 'iad',
      healthPath: '/api/health',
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

  const handlePlatformChange = (
    nextPlatform: DeployPlatform,
    nextHealthPath: '/api/health' | '/readyz' = deployHealthPath
  ) => {
    setDeployPlatform(nextPlatform);
    setDeployHealthPath(nextHealthPath);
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
        healthPath: nextHealthPath,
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
              <span>CLI:</span>
              <code className="ml-1.5 font-mono">
                npx @valdevra/valdevra deploy {deployPlatform}
                {deployPlatform === 'fly-io' || deployPlatform === 'docker-node'
                  ? ` --health-path ${deployHealthPath}`
                  : ''}{' '}
                --write
              </code>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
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
                aria-pressed={deployPlatform === plat}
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
            {(deployPlatform === 'fly-io' || deployPlatform === 'docker-node') && (
              <div className="w-36">
                <SelectSheet
                  ariaLabel="Container health probe path"
                  title="Health Probe Path"
                  value={deployHealthPath}
                  mono
                  size="compact"
                  options={[
                    { value: '/api/health', label: '/api/health', description: 'JSON liveness probe' },
                    { value: '/readyz', label: '/readyz', description: '503 drain readiness' },
                  ]}
                  onChange={(next) =>
                    handlePlatformChange(deployPlatform, next as '/api/health' | '/readyz')
                  }
                />
              </div>
            )}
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

  const queryTextRef = useRef(queryText);
  queryTextRef.current = queryText;

  const runGraphqlQuery = useCallback(async (overrideQuery?: string) => {
    const src = overrideQuery ?? queryTextRef.current;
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
          resolve: () => ({ release: VALDEVRA_RELEASE, phase: 'ready', projectsCount: 1, tenantsCount: 2 }),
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
  }, []);

  const loadSdl = useCallback(async () => {
    try {
      const res = await fetch('/api/graphql/sdl');
      if (res.ok) {
        setGqlSdl(await res.text());
        return;
      }
    } catch {
      // Keep default SDL when offline
    }
  }, []);

  const runFlightStream = useCallback(async () => {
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
  }, []);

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
  }, [runGraphqlQuery, loadSdl, runFlightStream]);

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

type NativePresetId = 'counter' | 'list' | 'boundary' | 'context' | 'svg-virtual' | 'pro-components' | 'diagnostics';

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
  const [domStats, setDomStats] = useState<MountStats>({
    nodesCreated: 0,
    nodesAdopted: 0,
    nodesReused: 0,
    nodesMoved: 0,
    nodesRemoved: 0,
    reactiveUpdates: 0,
    activeDisposers: 0,
    errorsRecovered: 0,
    hydrationMismatches: 0,
  });
  const [ssrPreview, setSsrPreview] = useState('');
  const [serverSnapshot, setServerSnapshot] = useState('');
  const [diagnosticsSummary, setDiagnosticsSummary] = useState('');
  const sandboxRef = useRef<HTMLDivElement | null>(null);
  const diagSessionRef = useRef<ReturnType<typeof createRenderDiagnosticsSession> | null>(null);
  if (!diagSessionRef.current) {
    diagSessionRef.current = createRenderDiagnosticsSession({ maxEvents: 25 });
  }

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
    const diagHook: { bump?: () => void } = {};
    const extraCleanups: Array<() => void> = [];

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
            { className: 'flex flex-wrap items-center justify-between gap-2' },
            h('span', { className: 'text-xs font-semibold text-slate-800 dark:text-slate-200' }, () => `Active Nodes: ${items.get().length}`),
            h(
              'div',
              { className: 'flex flex-wrap gap-2' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200',
                  onClick: () => items.set((arr) => [...arr].reverse()),
                },
                'Reverse Keyed Order'
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800',
                  onClick: () => items.set((arr) => [...arr, `worker-0${arr.length + 1}`]),
                },
                'Add Keyed Node'
              )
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
          () =>
            h('span', null, () => {
              if (shouldFail.get()) {
                throw new Error('Simulated native component fault');
              }
              return 'Healthy native subtree rendering normally.';
            }),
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
              onClick: () => shouldFail.set(true),
            },
            'Trigger Render Error'
          ),
          h(ErrorBoundary, {
            fallback: (err, reset) =>
              h(
                'div',
                { className: 'flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200' },
                h('span', null, `ErrorBoundary recovered: ${err.message}`),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'rounded border border-red-400 bg-white px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-100',
                    onClick: () => {
                      shouldFail.set(false);
                      reset();
                    },
                  },
                  'Reset Boundary'
                )
              ),
            children: h(
              'p',
              { className: 'text-xs text-emerald-700 dark:text-emerald-400' },
              h(RiskyWidget, null)
            ),
          })
        );
      }

      if (preset === 'svg-virtual') {
        const scrollTop = signal(320);
        const totalItems = 10_000;
        const itemHeight = 32;
        const viewportHeight = 160;
        const series = [18, 34, 29, 48, 41, 63, 57, 74, 68, 86];
        const polylinePoints = series
          .map((val, idx) => `${idx * 24 + 8},${56 - Math.round((val / 100) * 44)}`)
          .join(' ');
        const SvgVirtualDemo = defineComponent(
          () =>
            h(
              'div',
              { className: 'space-y-3' },
              h(
                'div',
                { className: 'flex flex-wrap items-center justify-between gap-2' },
                h('span', { className: 'text-xs font-semibold text-slate-800 dark:text-slate-200' }, 'Native SVG Namespace & 10k Virtual Window'),
                h(
                  'svg',
                  {
                    width: '232',
                    height: '60',
                    viewBox: '0 0 232 60',
                    role: 'img',
                    'aria-label': 'Native SVG throughput sparkline',
                    className: 'rounded border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                  },
                  h('polyline', {
                    fill: 'none',
                    stroke: '#1d4ed8',
                    'stroke-width': '2.5',
                    'stroke-linecap': 'round',
                    'stroke-linejoin': 'round',
                    points: polylinePoints,
                  }),
                  ...series.map((val, idx) =>
                    h('circle', {
                      cx: String(idx * 24 + 8),
                      cy: String(56 - Math.round((val / 100) * 44)),
                      r: '2.5',
                      fill: '#2563eb',
                    })
                  )
                )
              ),
              h(
                'label',
                { className: 'block space-y-1 text-xs text-slate-700 dark:text-slate-300' },
                h('span', null, () => {
                  const win = computeVirtualWindow({
                    itemCount: totalItems,
                    itemHeight,
                    viewportHeight,
                    scrollTop: scrollTop.get(),
                    overscan: 1,
                  });
                  return `Scroll offset: ${scrollTop.get()}px · rows ${win.startIndex}–${win.endIndex} of ${totalItems.toLocaleString()} (offsetTop=${win.offsetTop}px, total=${win.totalHeight.toLocaleString()}px)`;
                }),
                h('input', {
                  type: 'range',
                  min: '0',
                  max: String(totalItems * itemHeight - viewportHeight),
                  step: String(itemHeight),
                  value: () => String(scrollTop.get()),
                  'aria-label': 'Virtual window scroll offset',
                  className: 'w-full accent-blue-700',
                  onInput: (ev: Event) => {
                    const next = Number((ev.target as HTMLInputElement)?.value ?? 0);
                    if (Number.isFinite(next)) scrollTop.set(next);
                  },
                })
              ),
              h(
                'ul',
                { className: 'space-y-1 font-mono text-xs text-slate-700 dark:text-slate-300' },
                h(For<number>, {
                  each: () => {
                    const win = computeVirtualWindow({
                      itemCount: totalItems,
                      itemHeight,
                      viewportHeight,
                      scrollTop: scrollTop.get(),
                      overscan: 1,
                    });
                    const indices: number[] = [];
                    for (let i = win.startIndex; i < Math.min(win.endIndex, win.startIndex + 4); i += 1) {
                      indices.push(i);
                    }
                    return indices;
                  },
                  keyFn: (i) => i,
                  children: (i) =>
                    h(
                      'li',
                      { className: 'rounded border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-800 dark:bg-slate-900' },
                      `row[${i}] · y=${i * itemHeight}px · edge-worker-${String(i % 64).padStart(2, '0')}`
                    ),
                })
              )
            ),
          { name: 'SvgVirtualDemo', island: true }
        );
        return h(SvgVirtualDemo, null);
      }

      if (preset === 'pro-components') {
        const dialogOpen = signal(false);
        const drawerOpen = signal(false);
        const toastStore = createToastStore({ maxToasts: 3, defaultDurationMs: 5000 });
        extraCleanups.push(() => toastStore.dispose());
        const rows = Array.from({ length: 1000 }, (_, i) => `edge-node-${String(i).padStart(4, '0')}`);

        const ProKitDemo = defineComponent(
          () =>
            h(
              'div',
              { className: 'space-y-3' },
              h(Tabs, {
                ariaLabel: 'Native Pro Component tabs',
                tabListClassName: 'flex flex-wrap gap-1 border-b border-slate-200 pb-2 dark:border-slate-800',
                tabClassName: 'whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors',
                activeTabClassName: 'bg-blue-700 text-white dark:bg-blue-600 dark:text-white',
                inactiveTabClassName: 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                panelClassName: 'pt-2',
                items: [
                  {
                    id: 'controls',
                    label: 'Overlays',
                    content: () =>
                      h(
                        'div',
                        { className: 'space-y-2' },
                        h(
                          'div',
                          { className: 'flex flex-wrap gap-2' },
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'rounded-md bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800',
                              onClick: () => dialogOpen.set(true),
                            },
                            'Open Dialog'
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
                              onClick: () => drawerOpen.set(true),
                            },
                            'Open Drawer'
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
                              onClick: () =>
                                toastStore.push({
                                  title: 'Edge deploy ready',
                                  description: 'Native ToastRegion (zero React).',
                                  tone: 'success',
                                }),
                            },
                            'Push Toast'
                          )
                        ),
                        h(ToastRegion, {
                          store: toastStore,
                          className: 'space-y-1.5',
                          itemClassName: 'flex items-center justify-between gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200',
                          dismissClassName: 'rounded px-1.5 py-0.5 text-sm font-bold hover:bg-emerald-200/70 dark:hover:bg-emerald-900/70',
                        })
                      ),
                  },
                  {
                    id: 'accordion',
                    label: 'FAQ',
                    content: () =>
                      h(Accordion, {
                        defaultExpandedIds: ['render'],
                        className: 'space-y-1.5',
                        itemClassName: 'rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                        triggerClassName: 'w-full px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/60',
                        panelClassName: 'border-t border-slate-200 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300',
                        items: [
                          {
                            id: 'render',
                            title: 'Zero-React Direct DOM',
                            content: 'Updates only bound text nodes and keyed LIS list positions.',
                          },
                          {
                            id: 'a11y',
                            title: 'WAI-ARIA 1.2 Semantics',
                            content: 'Roving tabindex, Escape dismissal, focus trapping, and live regions included.',
                          },
                        ],
                      }),
                  },
                  {
                    id: 'virtual',
                    label: 'List',
                    content: () =>
                      h(VirtualList<string>, {
                        items: rows,
                        itemHeight: 28,
                        viewportHeight: 112,
                        overscan: 2,
                        ariaLabel: 'Virtualized 1,000 edge nodes',
                        className: 'rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                        itemClassName: 'flex items-center border-b border-slate-100 px-2.5 font-mono text-xs text-slate-700 dark:border-slate-800/60 dark:text-slate-300',
                        renderItem: (item, idx) => `#${idx} · ${item}`,
                      }),
                  },
                  {
                    id: 'data-controls',
                    label: 'Data',
                    content: () => {
                      const canaryEnabled = signal(true);
                      const pageSig = signal(2);
                      const progressSig = signal(72);
                      const tableRows = [
                        { id: 'n1', region: 'eu-west-2', p95Ms: 14, status: 'Healthy' },
                        { id: 'n2', region: 'us-east-1', p95Ms: 9, status: 'Healthy' },
                        { id: 'n3', region: 'ap-south-1', p95Ms: 28, status: 'Warm' },
                      ];
                      return h(
                        'div',
                        { className: 'space-y-2.5 text-xs' },
                        h(Breadcrumb, {
                          ariaLabel: 'Demo breadcrumb',
                          listClassName: 'flex flex-wrap items-center gap-1.5 text-slate-600 dark:text-slate-400',
                          itemClassName: 'inline-flex items-center gap-1.5',
                          linkClassName: 'underline hover:text-slate-900 dark:hover:text-slate-100',
                          currentClassName: 'font-semibold text-slate-900 dark:text-slate-100',
                          items: [
                            { label: 'Valdevra', href: '#overview' },
                            { label: 'Pro Kit', href: '#pro-kit' },
                            { label: 'Data & Controls' },
                          ],
                        }),
                        h(
                          'div',
                          { className: 'flex flex-wrap items-center justify-between gap-2' },
                          h(Switch, {
                            checked: canaryEnabled,
                            label: 'Canary Traffic',
                            className: 'inline-flex items-center gap-2 rounded-md border px-2.5 py-1 font-medium transition-colors',
                            checkedClassName: 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200',
                            uncheckedClassName: 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                            thumbClassName: 'inline-block h-2.5 w-2.5 rounded-full transition-colors',
                            checkedThumbClassName: 'bg-emerald-600 dark:bg-emerald-400',
                            uncheckedThumbClassName: 'bg-slate-400 dark:bg-slate-500',
                            onChange: (next) => progressSig.set(next ? 72 : 18),
                          }),
                          h(DropdownMenu, {
                            label: 'Actions',
                            className: 'relative inline-block',
                            triggerClassName: 'rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
                            menuClassName: 'absolute right-0 z-20 mt-1 min-w-[140px] rounded-md border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900',
                            itemClassName: 'block w-full rounded px-2 py-1 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800',
                            items: [
                              { id: 'boost', label: 'Boost to 100%', onSelect: () => progressSig.set(100) },
                              { id: 'reset', label: 'Reset to 50%', onSelect: () => progressSig.set(50) },
                              { id: 'locked', label: 'Locked Action', disabled: true },
                            ],
                          })
                        ),
                        h(ProgressBar, {
                          value: progressSig,
                          min: 0,
                          max: 100,
                          ariaLabel: 'Rollout progress',
                          valueText: () => `${progressSig.get()}% complete`,
                          trackClassName: 'h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800',
                          fillClassName: 'h-full rounded-full bg-blue-700 transition-all dark:bg-blue-500',
                        }),
                        h(DataTable<typeof tableRows[number]>, {
                          rows: tableRows,
                          keyFn: (r) => r.id,
                          ariaLabel: 'Edge cluster latency',
                          tableClassName: 'w-full border-collapse text-left font-mono text-xs',
                          headerCellClassName: 'border-b border-slate-200 px-2 py-1.5 font-sans font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-300',
                          cellClassName: 'border-b border-slate-100 px-2 py-1 text-slate-800 dark:border-slate-800/60 dark:text-slate-200',
                          columns: [
                            { key: 'region', header: 'Region', sortable: true },
                            { key: 'p95Ms', header: 'p95 (ms)', sortable: true, sortValue: (r) => r.p95Ms },
                            { key: 'status', header: 'Status' },
                          ],
                        }),
                        h(Pagination, {
                          page: pageSig,
                          totalPages: 8,
                          className: 'flex flex-wrap items-center gap-1 pt-1',
                          buttonClassName: 'rounded border px-2 py-0.5 text-xs font-medium disabled:opacity-40',
                          inactiveButtonClassName: 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
                          activeButtonClassName: 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800 dark:border-blue-500 dark:bg-blue-600 dark:text-white',
                        })
                      );
                    },
                  },
                  {
                    id: 'inputs',
                    label: 'Inputs',
                    content: () => {
                      const regionSig = signal('eu-west-2');
                      const showSkeleton = signal(false);
                      const strictMode = signal(true);
                      const tierSig = signal('pro');
                      const envSig = signal('production');
                      return h(
                        'div',
                        { className: 'space-y-2.5 text-xs' },
                        h(
                          'div',
                          { className: 'flex flex-wrap items-center justify-between gap-2' },
                          h(Combobox, {
                            value: regionSig,
                            ariaLabel: 'Select edge region',
                            placeholder: 'Filter regions...',
                            className: 'relative w-48',
                            inputClassName: 'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
                            listboxClassName: 'absolute left-0 right-0 z-20 mt-1 max-h-36 overflow-auto rounded-md border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900',
                            optionClassName: 'block w-full rounded px-2 py-1 text-left text-xs disabled:opacity-40',
                            activeOptionClassName: 'bg-blue-700 text-white',
                            inactiveOptionClassName: 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                            options: [
                              { value: 'eu-west-2', label: 'London (eu-west-2)' },
                              { value: 'us-east-1', label: 'Virginia (us-east-1)' },
                              { value: 'ap-south-1', label: 'Mumbai (ap-south-1)' },
                              { value: 'eu-north-1', label: 'Stockholm (locked)', disabled: true },
                            ],
                          }),
                          h(
                            Tooltip,
                            {
                              content: 'Keyboard-linked via aria-describedby',
                              className: 'relative inline-block',
                              tooltipClassName: 'absolute right-0 bottom-full z-30 mb-1.5 w-44 rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-md dark:bg-slate-100 dark:text-slate-900',
                            },
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
                                onClick: () => showSkeleton.set((v) => !v),
                              },
                              () => (showSkeleton.get() ? 'Hide Skeleton' : 'Toggle Skeleton')
                            )
                          )
                        ),
                        h(
                          'div',
                          { className: 'grid grid-cols-1 gap-3 rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2' },
                          h(Select, {
                            label: 'Environment',
                            value: envSig,
                            labelClassName: 'block font-medium text-slate-700 dark:text-slate-300 mb-1',
                            selectClassName: 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                            options: [
                              { value: 'production', label: 'Production' },
                              { value: 'staging', label: 'Staging' },
                              { value: 'preview', label: 'Preview' },
                            ],
                          }),
                          h(RadioGroup, {
                            legend: 'Tier',
                            value: tierSig,
                            legendClassName: 'font-medium text-slate-700 dark:text-slate-300 mb-1',
                            listClassName: 'flex flex-wrap items-center gap-3 py-1 text-slate-700 dark:text-slate-300',
                            optionClassName: 'inline-flex items-center gap-1 cursor-pointer',
                            options: [
                              { value: 'free', label: 'Core' },
                              { value: 'pro', label: 'Pro' },
                            ],
                          })
                        ),
                        h(Checkbox, {
                          label: 'Strict audit gating',
                          checked: strictMode,
                          labelClassName: 'inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 cursor-pointer',
                        }),
                        h(Alert, {
                          tone: 'info',
                          title: 'Selected config',
                          description: 'Zero-dep Alert with role="status" and dismissal.',
                          dismissible: true,
                          className: 'flex items-start justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-2 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200',
                          dismissClassName: 'rounded px-1.5 text-sm font-bold hover:bg-blue-200/70 dark:hover:bg-blue-900/70',
                          children: h(
                            'p',
                            { className: 'mt-0.5 font-mono text-[11px]' },
                            () => `region=${regionSig.get()} env=${envSig.get()} tier=${tierSig.get()} strict=${strictMode.get()}`
                          ),
                        }),
                        h(Show, {
                          when: () => showSkeleton.get(),
                          children: h(Skeleton, {
                            lines: 3,
                            label: 'Loading cluster metrics',
                            className: 'space-y-1.5 rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900',
                            lineClassName: 'h-2.5 animate-pulse rounded bg-slate-200 dark:bg-slate-700',
                          }),
                        })
                      );
                    },
                  },
                  {
                    id: 'uikit',
                    label: 'UI Kit',
                    content: () => {
                      const noteSig = signal('Rollout window cleared for edge clusters.');
                      const rateSig = signal(40);
                      const popOpen = signal(false);
                      const stepSig = signal(1);
                      const replicasSig = signal(3);
                      const tagsSig = signal(['edge', 'ssr']);
                      const advOpen = signal(false);
                      const ratingSig = signal(4);
                      const splitSig = signal(45);
                      const cmdSelected = signal('none');
                      const rangeSig = signal('7d');
                      const pwSig = signal('Valdevra99!');
                      const uploadNote = signal('0 files selected');
                      const bannerOpen = signal(true);
                      const treeNodeSig = signal('core/ui.ts');
                      const chipSig = signal(['ssr', 'edge']);
                      const swatchSig = signal('#2563eb');
                      const pinSig = signal('42');
                      const searchSig = signal('');
                      const watchSig = signal(true);
                      const sparkSig = signal<number[]>([22, 28, 25, 34, 31, 42, 39, 48]);
                      const kvSig = signal([
                        { id: 'kv-1', key: 'TARGET', value: 'edge' },
                        { id: 'kv-2', key: 'MODE', value: 'ssr' },
                      ]);
                      const multiSig = signal<string[]>(['ssr', 'edge']);
                      const checkSig = signal([
                        { id: 'c-1', label: 'Run unit tests', checked: true },
                        { id: 'c-2', label: 'Verify Chromium UI', checked: true },
                        { id: 'c-3', label: 'Publish release', checked: false },
                      ]);
                      const confirmOpen = signal(false);
                      const confirmStatus = signal('Idle');
                      const sampleDeployMs = Date.now() - 12 * 60 * 1000;
                      return h(
                        'div',
                        { className: 'space-y-2.5' },
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Pro UI Kit showcase',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            headerClassName: 'mb-2 flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800',
                            bodyClassName: 'space-y-2.5',
                            footerClassName: 'mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400',
                            header: h(
                              'div',
                              { className: 'flex w-full items-center justify-between gap-2' },
                              h(
                                'div',
                                { className: 'flex items-center gap-2' },
                                h(Avatar, {
                                  name: 'Valdevra Core',
                                  status: 'online',
                                  statusLabel: 'Valdevra Core online',
                                  className: 'relative inline-flex h-7 w-7 items-center justify-center rounded-full bg-blue-700 text-[11px] font-semibold text-white',
                                  statusClassName: 'absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900',
                                }),
                                h(
                                  'div',
                                  null,
                                  h('p', { className: 'font-semibold text-slate-900 dark:text-slate-100' }, 'Release Ops'),
                                  h(
                                    Badge,
                                    {
                                      tone: 'success',
                                      dot: true,
                                      className: 'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                                      dotClassName: 'h-1.5 w-1.5 rounded-full bg-emerald-500',
                                    },
                                    'Ready'
                                  )
                                )
                              ),
                              h(Popover, {
                                open: popOpen,
                                triggerLabel: 'Details',
                                placement: 'bottom-end',
                                ariaLabel: 'Release policy details',
                                className: 'relative',
                                triggerClassName: 'rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200',
                                panelClassName: 'absolute right-0 z-20 mt-1.5 w-48 rounded-md border border-slate-200 bg-white p-2.5 text-[11px] text-slate-700 shadow-lg dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200',
                                children: h(
                                  'p',
                                  null,
                                  'Loaded from optional @valdevra/valdevra/ui (zero runtime deps). Press Escape to dismiss.'
                                ),
                              })
                            ),
                            footer: h(
                              'span',
                              { className: 'font-mono' },
                              () => `rollout=${rateSig.get()}% · notes=${noteSig.get().length} chars`
                            ),
                            children: [
                              h(Slider, {
                                label: 'Canary rollout',
                                value: rateSig,
                                min: 0,
                                max: 100,
                                step: 10,
                                formatValue: (v) => `${v}%`,
                                ariaValueText: (v) => `${v} percent traffic`,
                                headerClassName: 'mb-1 flex items-center justify-between',
                                labelClassName: 'font-medium text-slate-700 dark:text-slate-300',
                                outputClassName: 'font-mono text-[11px] text-blue-700 dark:text-blue-400',
                                inputClassName: 'w-full accent-blue-700 dark:accent-blue-500',
                              }),
                              h(Textarea, {
                                label: 'Release note',
                                value: noteSig,
                                rows: 2,
                                maxLength: 120,
                                showCount: true,
                                metaClassName: 'mb-1 flex items-center justify-between',
                                labelClassName: 'font-medium text-slate-700 dark:text-slate-300',
                                countClassName: 'font-mono text-[10px] text-slate-500 dark:text-slate-400',
                                textareaClassName: 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                              }),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Release workflow controls',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(Stepper, {
                                ariaLabel: 'Deployment pipeline steps',
                                activeIndex: stepSig,
                                allowClick: true,
                                listClassName: 'flex flex-wrap items-center gap-1.5',
                                stepClassName: 'rounded px-2 py-1 text-[11px] font-medium transition-colors',
                                activeStepClassName: 'bg-blue-700 text-white dark:bg-blue-600 dark:text-white',
                                completedStepClassName: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                                upcomingStepClassName: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                                steps: [
                                  { id: 'build', label: 'Build' },
                                  { id: 'verify', label: 'Verify' },
                                  { id: 'ship', label: 'Ship' },
                                ],
                              }),
                              h(
                                'div',
                                { className: 'grid grid-cols-1 gap-2.5 sm:grid-cols-2' },
                                h(NumberInput, {
                                  label: 'Replicas',
                                  value: replicasSig,
                                  min: 1,
                                  max: 12,
                                  step: 1,
                                  labelClassName: 'mb-1 block font-medium text-slate-700 dark:text-slate-300',
                                  controlClassName: 'inline-flex items-center rounded border border-slate-300 dark:border-slate-700',
                                  buttonClassName: 'px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800',
                                  inputClassName: 'w-12 border-x border-slate-300 bg-white px-1.5 py-1 text-center text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                                }),
                                h(TagInput, {
                                  label: 'Labels',
                                  tags: tagsSig,
                                  maxTags: 5,
                                  placeholder: 'Add tag...',
                                  labelClassName: 'mb-1 block font-medium text-slate-700 dark:text-slate-300',
                                  containerClassName: 'flex flex-wrap items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-1 dark:border-slate-700 dark:bg-slate-950',
                                  tagClassName: 'inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-100',
                                  removeButtonClassName: 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                  inputClassName: 'min-w-[64px] flex-1 bg-transparent text-xs text-slate-900 outline-none dark:text-slate-100',
                                })
                              ),
                              h(
                                Collapsible,
                                {
                                  open: advOpen,
                                  triggerLabel: 'Advanced config',
                                  triggerClassName: 'w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-left text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300',
                                  panelClassName: 'mt-1.5 rounded border border-slate-200 px-2 py-1.5 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:text-slate-300',
                                },
                                () => `step=${stepSig.get()} · replicas=${replicasSig.get()} · tags=${tagsSig.get().join(',') || 'none'}`
                              ),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Interactive workspace utilities',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(Rating, {
                                  label: 'Release confidence rating',
                                  value: ratingSig,
                                  max: 5,
                                  className: 'inline-flex items-center gap-0.5',
                                  itemClassName: 'rounded px-1 py-0.5 text-sm leading-none transition-colors',
                                  activeItemClassName: 'text-amber-500 dark:text-amber-400',
                                  inactiveItemClassName: 'text-slate-300 dark:text-slate-600',
                                }),
                                h(CopyButton, {
                                  value: () => `valdevra deploy --replicas=${replicasSig.get()} --rating=${ratingSig.get()}`,
                                  label: 'Copy CLI',
                                  copiedLabel: 'Copied CLI',
                                  className: 'rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100',
                                  copiedClassName: 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300',
                                })
                              ),
                              h(SplitPane, {
                                orientation: 'horizontal',
                                ratio: splitSig,
                                minRatio: 30,
                                maxRatio: 70,
                                step: 5,
                                ariaLabel: 'Resize command and preview panes',
                                className: 'overflow-hidden rounded border border-slate-200 dark:border-slate-800',
                                paneClassName: 'p-2',
                                dividerClassName: 'w-1.5 shrink-0 cursor-col-resize bg-slate-200 hover:bg-blue-500 focus:bg-blue-600 focus:outline-none dark:bg-slate-700',
                                primary: h(CommandList, {
                                  label: 'Quick workspace commands',
                                  placeholder: 'Filter commands...',
                                  className: 'space-y-1.5',
                                  inputClassName: 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                                  listClassName: 'space-y-0.5',
                                  optionClassName: 'flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                                  activeOptionClassName: 'bg-blue-50 font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-200',
                                  shortcutClassName: 'font-mono text-[10px] text-slate-500 dark:text-slate-400',
                                  emptyClassName: 'py-1.5 text-[11px] text-slate-500 dark:text-slate-400',
                                  items: [
                                    { id: 'build', label: 'Build packages', group: 'CLI', shortcut: '⌘B', keywords: ['compile', 'dist'] },
                                    { id: 'doctor', label: 'Run doctor', group: 'Audit', shortcut: '⌘D', keywords: ['health', 'check'] },
                                    { id: 'publish', label: 'Dry-run publish', group: 'Release', keywords: ['npm', 'pack'] },
                                  ],
                                  onSelect: (item) => cmdSelected.set(item.id),
                                }),
                                secondary: h(EmptyState, {
                                  live: true,
                                  headingTag: 'p',
                                  title: 'Preview Pane',
                                  description: 'Drag or use Arrow keys on the divider.',
                                  className: 'flex h-full flex-col items-center justify-center rounded bg-slate-50 p-2 text-center dark:bg-slate-950',
                                  titleClassName: 'text-[11px] font-semibold text-slate-800 dark:text-slate-200',
                                  descriptionClassName: 'mt-0.5 text-[10px] text-slate-500 dark:text-slate-400',
                                  actions: h(
                                    'span',
                                    { className: 'mt-1 inline-block font-mono text-[10px] text-blue-700 dark:text-blue-300' },
                                    () => `split=${Math.round(splitSig.get())}% · cmd=${cmdSelected.get()}`
                                  ),
                                }),
                              }),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Metrics, timeline, upload and password controls',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(SegmentedControl, {
                                  label: 'Telemetry window',
                                  value: rangeSig,
                                  options: [
                                    { value: '24h', label: '24h' },
                                    { value: '7d', label: '7d' },
                                    { value: '30d', label: '30d' },
                                  ],
                                  className: 'inline-flex rounded border border-slate-300 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950',
                                  itemClassName: 'rounded px-2 py-0.5 text-[11px] font-medium transition-colors',
                                  activeItemClassName: 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100',
                                  inactiveItemClassName: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                }),
                                h(StatCard, {
                                  label: 'Edge cache hit rate',
                                  value: () => (rangeSig.get() === '24h' ? '99.4%' : rangeSig.get() === '7d' ? '98.7%' : '97.9%'),
                                  trend: 'up',
                                  delta: '+0.6%',
                                  className: 'flex min-w-[160px] flex-1 flex-col gap-0.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950',
                                  labelClassName: 'flex items-center justify-between text-[10px] font-medium text-slate-500 dark:text-slate-400',
                                  valueClassName: 'font-mono text-sm font-semibold text-slate-900 dark:text-slate-100',
                                  deltaClassName: 'text-[10px] font-medium text-emerald-700 dark:text-emerald-400',
                                })
                              ),
                              h(
                                'div',
                                { className: 'grid grid-cols-1 gap-2 sm:grid-cols-2' },
                                h(Timeline, {
                                  ariaLabel: 'Release pipeline activity',
                                  className: 'space-y-1.5 border-l border-slate-200 pl-3 dark:border-slate-700',
                                  itemClassName: 'relative text-[11px]',
                                  markerClassName: 'absolute -left-[15px] top-1 h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400',
                                  titleClassName: 'font-medium text-slate-800 dark:text-slate-200',
                                  timeClassName: 'block font-mono text-[10px] text-slate-500 dark:text-slate-400',
                                  descriptionClassName: 'text-[10px] text-slate-600 dark:text-slate-400',
                                  items: [
                                    { id: 't1', title: 'Packages built', timestamp: '09:40 UTC', status: 'complete' },
                                    { id: 't2', title: 'Chromium check', timestamp: '09:42 UTC', status: 'active', description: 'Desktop & mobile sweeps' },
                                    { id: 't3', title: 'Publish release', status: 'pending' },
                                  ],
                                }),
                                h(
                                  'div',
                                  { className: 'space-y-2' },
                                  h(PasswordInput, {
                                    id: 'uikit-token-pw',
                                    label: 'Deploy token',
                                    value: pwSig,
                                    showStrength: true,
                                    className: 'space-y-1',
                                    labelClassName: 'block text-[11px] font-medium text-slate-700 dark:text-slate-300',
                                    inputClassName: 'min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                                    toggleClassName: 'shrink-0 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
                                    meterClassName: 'flex items-center gap-2 text-[10px] text-slate-600 dark:text-slate-400',
                                    meterBarClassName: 'h-1.5 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-800 [&_div]:bg-emerald-600 dark:[&_div]:bg-emerald-500',
                                  }),
                                  h(FileDropzone, {
                                    id: 'uikit-bundle-drop',
                                    label: 'Select config bundle',
                                    accept: '.json,.toml,application/json',
                                    maxFiles: 2,
                                    maxSizeBytes: 512_000,
                                    hint: 'JSON or TOML up to 500 KB',
                                    className: 'rounded border border-dashed border-slate-300 bg-slate-50 p-2 text-center dark:border-slate-700 dark:bg-slate-950',
                                    activeClassName: 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30',
                                    buttonClassName: 'rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100',
                                    hintClassName: 'mt-1 text-[10px] text-slate-500 dark:text-slate-400',
                                    statusClassName: 'mt-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300',
                                    onFilesAccepted: (files) => uploadNote.set(`${files.length} accepted`),
                                    onFilesRejected: (rej) => uploadNote.set(`${rej.length} rejected`),
                                  })
                                )
                              ),
                              h(
                                'p',
                                { className: 'font-mono text-[10px] text-slate-500 dark:text-slate-400' },
                                () => `window=${rangeSig.get()} · upload=${uploadNote.get()}`
                              ),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Code, banner, avatars, shortcuts and tree view',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(Banner, {
                                tone: 'info',
                                title: 'ADR-118 ready:',
                                message: '67 native zero-dependency UI components available.',
                                open: bannerOpen,
                                dismissible: true,
                                className: 'flex items-center justify-between gap-2 rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200',
                                dismissClassName: 'rounded px-1.5 py-0.5 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900',
                              }),
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(AvatarGroup, {
                                  label: 'Release maintainers',
                                  max: 3,
                                  className: 'gap-1',
                                  avatarClassName: 'inline-flex h-6 w-6 items-center justify-center rounded-full border border-white bg-slate-800 text-[10px] font-semibold text-white dark:border-slate-900 dark:bg-slate-200 dark:text-slate-900',
                                  overflowClassName: 'inline-flex h-6 items-center justify-center rounded-full bg-slate-200 px-1.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                  items: [
                                    { name: 'Ada Lovelace', status: 'online' },
                                    { name: 'Grace Hopper', status: 'online' },
                                    { name: 'Alan Turing', status: 'away' },
                                    { name: 'Linus Torvalds' },
                                    { name: 'Margaret Hamilton' },
                                  ],
                                }),
                                h(
                                  'div',
                                  { className: 'flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400' },
                                  'Quick jump:',
                                  h(Kbd, {
                                    keys: ['⌘', 'K'],
                                    className: 'inline-flex items-center gap-0.5',
                                    keyClassName: 'rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
                                  })
                                )
                              ),
                              h(
                                'div',
                                { className: 'grid grid-cols-1 gap-2 sm:grid-cols-2' },
                                h(TreeView, {
                                  ariaLabel: 'Package file tree',
                                  selectedId: treeNodeSig,
                                  defaultExpandedIds: ['core'],
                                  className: 'rounded border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950',
                                  itemClassName: 'rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800',
                                  selectedItemClassName: 'bg-blue-100 font-medium text-blue-900 dark:bg-blue-950 dark:text-blue-200',
                                  items: [
                                    {
                                      id: 'core',
                                      label: '@valdevra/valdevra',
                                      children: [
                                        { id: 'core/ui.ts', label: 'ui.ts' },
                                        { id: 'core/view.ts', label: 'view.ts' },
                                      ],
                                    },
                                    {
                                      id: 'server',
                                      label: '@valdevra/valdevra/server',
                                      children: [{ id: 'server/ssr.ts', label: 'ssr.ts' }],
                                    },
                                  ],
                                }),
                                h(CodeBlock, {
                                  filename: 'app.ts',
                                  language: 'ts',
                                  showLineNumbers: true,
                                  code: `import { TreeView, Kbd } from '@valdevra/valdevra/ui';\nexport const ok = true;`,
                                  className: 'overflow-hidden rounded border border-slate-200 bg-slate-950 text-[10px] text-slate-100 dark:border-slate-700',
                                  headerClassName: 'border-b border-slate-800 px-2 py-1 text-slate-300',
                                  metaClassName: 'font-mono text-[10px]',
                                  copyButtonClassName: 'rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-800',
                                  preClassName: 'overflow-x-auto p-2 font-mono leading-relaxed',
                                  lineNumberClassName: 'text-slate-500',
                                })
                              ),
                              h(
                                'p',
                                { className: 'font-mono text-[10px] text-slate-500 dark:text-slate-400' },
                                () => `tree=${treeNodeSig.get()} · banner=${bannerOpen.get() ? 'open' : 'dismissed'}`
                              ),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Filters, swatches, metadata, meter and OTP input',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(FilterChips, {
                                  label: 'Runtime targets',
                                  selected: chipSig,
                                  options: [
                                    { value: 'ssr', label: 'SSR' },
                                    { value: 'edge', label: 'Edge' },
                                    { value: 'isr', label: 'ISR' },
                                    { value: 'rsc', label: 'RSC' },
                                  ],
                                  chipClassName: 'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                                  activeChipClassName: 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500',
                                  inactiveChipClassName: 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300',
                                }),
                                h(ColorSwatchPicker, {
                                  label: 'Accent color',
                                  value: swatchSig,
                                  swatchClassName: 'h-5 w-5 rounded-full border border-slate-300 transition-transform dark:border-slate-600',
                                  activeSwatchClassName: 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white dark:ring-offset-slate-900',
                                  options: [
                                    { value: '#2563eb', label: 'Blue' },
                                    { value: '#059669', label: 'Emerald' },
                                    { value: '#d97706', label: 'Amber' },
                                    { value: '#e11d48', label: 'Rose' },
                                  ],
                                })
                              ),
                              h(MeterBar, {
                                label: 'Browser ESM budget (@valdevra/valdevra/ui)',
                                value: 89.7,
                                max: 90,
                                unit: ' KB',
                                className: 'space-y-1',
                                labelClassName: 'text-[10px] font-medium text-slate-600 dark:text-slate-400',
                                trackClassName: 'h-1.5 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800',
                                fillClassName: 'bg-blue-600 dark:bg-blue-400',
                              }),
                              h(
                                'div',
                                { className: 'grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-center' },
                                h(DescriptionList, {
                                  ariaLabel: 'Release summary',
                                  columns: 2,
                                  className: 'rounded border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950',
                                  termClassName: 'text-[10px] font-medium text-slate-500 dark:text-slate-400',
                                  descriptionClassName: 'font-mono text-[11px] text-slate-900 dark:text-slate-100',
                                  items: [
                                    { term: 'Components', description: '67' },
                                    { term: 'Accent', description: () => swatchSig.get() },
                                  ],
                                }),
                                h(
                                  'div',
                                  { className: 'space-y-1' },
                                  h(
                                    'span',
                                    { className: 'block text-[10px] font-medium text-slate-600 dark:text-slate-400' },
                                    'MFA Verification Code'
                                  ),
                                  h(PinInput, {
                                    label: 'Verification code',
                                    length: 4,
                                    value: pinSig,
                                    slotClassName: 'h-8 w-8 rounded border border-slate-300 bg-white text-center font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                                  })
                                )
                              ),
                              h(
                                'p',
                                { className: 'font-mono text-[10px] text-slate-500 dark:text-slate-400' },
                                () => `chips=${chipSig.get().join(',') || 'none'} · pin=${pinSig.get() || 'empty'}`
                              ),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Sparkline, inline alert, toggle, search and key-value editor',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(Sparkline, {
                                  label: 'Edge throughput trend',
                                  values: sparkSig,
                                  width: 168,
                                  height: 36,
                                  stroke: '#059669',
                                  showArea: true,
                                  className: 'rounded border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950',
                                }),
                                h(
                                  'div',
                                  { className: 'flex items-center gap-1.5' },
                                  h(ToggleButton, {
                                    label: 'Watch mode',
                                    pressedLabel: 'Watching',
                                    unpressedLabel: 'Watch off',
                                    pressed: watchSig,
                                    className: 'rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                                    pressedClassName: 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500',
                                    unpressedClassName: 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300',
                                  }),
                                  h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800',
                                      onClick: () => {
                                        const curr = sparkSig.get();
                                        const last = curr[curr.length - 1] ?? 30;
                                        sparkSig.set([...curr.slice(-7), last >= 55 ? 24 : last + 7]);
                                      },
                                    },
                                    'Sample +1'
                                  )
                                )
                              ),
                              h(InlineAlert, {
                                tone: 'success',
                                title: 'Healthy:',
                                message: () =>
                                  `67 native components ready · watch=${watchSig.get() ? 'on' : 'off'}`,
                                className: 'rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
                              }),
                              h(SearchField, {
                                label: 'Filter environment variables',
                                placeholder: 'Search keys (Esc clears)...',
                                value: searchSig,
                                resultCount: () => {
                                  const q = searchSig.get().trim().toLowerCase();
                                  const rows = kvSig.get();
                                  if (!q) return rows.length;
                                  return rows.filter(
                                    (r) =>
                                      r.key.toLowerCase().includes(q) ||
                                      r.value.toLowerCase().includes(q)
                                  ).length;
                                },
                                inputClassName: 'rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                                clearButtonClassName: 'rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                                countClassName: 'font-mono text-[10px] text-slate-500 dark:text-slate-400',
                              }),
                              h(KeyValueEditor, {
                                label: 'Runtime env',
                                rows: kvSig,
                                keyPlaceholder: 'ENV_KEY',
                                valuePlaceholder: 'value',
                                maxRows: 6,
                                inputClassName: 'rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                                addButtonClassName: 'rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800',
                                removeButtonClassName: 'rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                                warningClassName: 'text-[10px] font-medium text-amber-700 dark:text-amber-400',
                              }),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Progress ring, multi-select, checklist, status dot and JSON viewer',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(
                                  'div',
                                  { className: 'flex items-center gap-2.5' },
                                  h(ProgressRing, {
                                    label: 'Release checklist completion',
                                    size: 44,
                                    strokeWidth: 4,
                                    color: '#10b981',
                                    trackColor: '#64748b',
                                    value: () => {
                                      const list = checkSig.get();
                                      if (list.length === 0) return 0;
                                      return Math.round(
                                        (list.filter((i) => i.checked).length / list.length) * 100
                                      );
                                    },
                                    textClassName: 'text-slate-900 dark:text-slate-100',
                                  }),
                                  h(
                                    'div',
                                    { className: 'space-y-0.5' },
                                    h(StatusDot, {
                                      tone: 'online',
                                      label: 'Edge runtime healthy',
                                      labelClassName: 'text-[11px] font-medium text-slate-700 dark:text-slate-200',
                                    }),
                                    h(
                                      'p',
                                      { className: 'font-mono text-[10px] text-slate-500 dark:text-slate-400' },
                                      () => `targets=${multiSig.get().join(',') || 'none'}`
                                    )
                                  )
                                ),
                                h(MultiSelect, {
                                  label: 'Deploy regions',
                                  selected: multiSig,
                                  placeholder: 'Pick targets...',
                                  options: [
                                    { value: 'ssr', label: 'Node SSR' },
                                    { value: 'edge', label: 'Edge Worker' },
                                    { value: 'static', label: 'Static SSG' },
                                    { value: 'isr', label: 'ISR Cache' },
                                  ],
                                  triggerClassName: 'rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800',
                                  listboxClassName: 'w-40 rounded-md border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900',
                                  optionClassName: 'rounded px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                                  selectedOptionClassName: 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-200',
                                })
                              ),
                              h(Checklist, {
                                label: 'Release gates',
                                items: checkSig,
                                className: 'rounded border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950',
                                headerClassName: 'text-[10px] font-medium text-slate-600 dark:text-slate-400',
                                itemClassName: 'text-[11px] text-slate-800 dark:text-slate-200',
                                checkedLabelClassName: 'text-slate-400 dark:text-slate-500',
                              }),
                              h(JsonViewer, {
                                label: 'Release manifest',
                                defaultOpen: false,
                                data: () => ({
                                  release: VALDEVRA_RELEASE,
                                  components: 67,
                                  targets: multiSig.get(),
                                  done: checkSig.get().filter((i) => i.checked).length,
                                }),
                                className: 'overflow-hidden rounded border border-slate-200 bg-slate-950 text-[10px] text-slate-100 dark:border-slate-700',
                                headerClassName: 'border-b border-slate-800 px-2 py-1 text-slate-200',
                                buttonClassName: 'rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-800',
                                preClassName: 'p-2 font-mono leading-relaxed text-emerald-300',
                              }),
                            ],
                          }
                        ),
                        h(Separator, {
                          orientation: 'horizontal',
                          className: 'h-px w-full bg-slate-200 dark:bg-slate-800',
                        }),
                        h(
                          Card,
                          {
                            as: 'section',
                            ariaLabel: 'Essential accessibility and modal utilities',
                            className: 'rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900',
                            bodyClassName: 'space-y-2.5',
                            children: [
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(
                                  'div',
                                  { className: 'flex items-center gap-2' },
                                  h(Spinner, {
                                    label: 'Syncing deployment state',
                                    size: 16,
                                    color: '#2563eb',
                                    className: 'shrink-0',
                                  }),
                                  h(
                                    'span',
                                    { className: 'text-[11px] font-medium text-slate-700 dark:text-slate-200' },
                                    'Last deploy: ',
                                    h(TimeAgo, {
                                      value: sampleDeployMs,
                                      className: 'font-mono text-slate-500 dark:text-slate-400',
                                    })
                                  )
                                ),
                                h(SkipLink, {
                                  targetId: 'vwf-kit-scroll',
                                  label: 'Jump to log',
                                  className: 'rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200',
                                })
                              ),
                              h(
                                'div',
                                { id: 'vwf-kit-scroll' },
                                h(
                                  ScrollArea,
                                  {
                                    label: 'Recent deploy events',
                                    maxHeight: '84px',
                                    className: 'rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] leading-relaxed text-slate-700 focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300',
                                  },
                                  h('p', null, '12:04:11 [edge] bundle verified (0 node:* leaks)'),
                                  h('p', null, '12:04:14 [ssr] streaming shell flushed in 3.2ms'),
                                  h('p', null, '12:04:18 [ui] 67 native components ready'),
                                  h('p', null, '12:04:22 [a11y] WAI-ARIA 1.2 contract checks green'),
                                  h('p', null, '12:04:29 [cache] warm snapshot committed')
                                )
                              ),
                              h(
                                'div',
                                { className: 'flex flex-wrap items-center justify-between gap-2' },
                                h(
                                  'span',
                                  {
                                    role: 'status',
                                    'aria-live': 'polite',
                                    className: 'font-mono text-[10px] text-slate-600 dark:text-slate-400',
                                  },
                                  () => `action=${confirmStatus.get()}`
                                ),
                                h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/60',
                                    onClick: () => confirmOpen.set(true),
                                  },
                                  'Rollback release...'
                                )
                              ),
                              h(ConfirmDialog, {
                                open: confirmOpen,
                                title: 'Rollback Canary Release',
                                description: 'Revert edge traffic back to the previous verified snapshot.',
                                tone: 'danger',
                                confirmLabel: 'Confirm rollback',
                                cancelLabel: 'Keep canary',
                                backdropClassName: 'fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4',
                                className: 'w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
                                headerClassName: 'flex items-start justify-between gap-3 border-b border-slate-200 pb-3 text-sm font-semibold dark:border-slate-800 [&>div>p]:mt-1 [&>div>p]:text-xs [&>div>p]:font-normal [&>div>p]:text-slate-600 dark:[&>div>p]:text-slate-400',
                                bodyClassName: 'pt-2 text-xs text-slate-600 dark:text-slate-300',
                                closeButtonClassName: 'rounded-md px-2 py-0.5 text-lg font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                cancelClassName: 'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                                confirmClassName: 'rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800',
                                onConfirm: () => {
                                  confirmStatus.set('Rollback confirmed');
                                  confirmOpen.set(false);
                                },
                                onCancel: () => {
                                  confirmStatus.set('Cancelled');
                                },
                              }),
                            ],
                          }
                        )
                      );
                    },
                  },
                ],
              }),
              h(Drawer, {
                open: drawerOpen,
                side: 'right',
                title: 'Native Slide-Over Drawer',
                description: 'Built directly on Dialog + Portal with full focus trap and Escape close.',
                backdropClassName: 'fixed inset-0 z-[80] flex justify-end bg-slate-950/45',
                className: 'flex h-full w-full max-w-xs flex-col border-l border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
                headerClassName: 'flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800',
                bodyClassName: 'pt-3 text-sm text-slate-600 dark:text-slate-300',
                closeButtonClassName: 'rounded-md px-2 py-1 text-lg font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                children: h('p', null, 'Press Escape or click outside to close and restore focus to the trigger.'),
              }),
              h(Dialog, {
                open: dialogOpen,
                title: 'Native Valdevra Portal Dialog',
                description: 'Rendered directly into document.body with focus wraparound and Escape close.',
                backdropClassName: 'fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4',
                className: 'w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
                headerClassName: 'flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800',
                bodyClassName: 'pt-3 text-sm text-slate-600 dark:text-slate-300',
                closeButtonClassName: 'rounded-md px-2 py-1 text-lg font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                children: h(
                  'div',
                  { className: 'space-y-3' },
                  h('p', null, 'Press Escape or click the close button to dismiss and restore focus to the trigger.'),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800',
                      onClick: () => dialogOpen.set(false),
                    },
                    'Done'
                  )
                ),
              })
            ),
          { name: 'ProKitDemo', island: true }
        );
        return h(ProKitDemo, null);
      }

      if (preset === 'diagnostics') {
        const phase = signal<'idle' | 'active'>('idle');
        const diagRev = signal(0);
        diagHook.bump = () => diagRev.set((r) => r + 1);
        const session = diagSessionRef.current!;
        const DiagnosticsDemo = defineComponent(
          () =>
            h(
              'div',
              { className: 'space-y-3' },
              h(
                'div',
                { className: 'flex flex-wrap items-center gap-2' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800',
                    onClick: () => {
                      const t0 = performance.now();
                      void runViewTransition(() => {
                        phase.set((p) => (p === 'idle' ? 'active' : 'idle'));
                      }).finished.finally(() => {
                        session.record({
                          kind: 'update',
                          component: 'DiagnosticsDemo',
                          durationMs: Math.max(0.01, performance.now() - t0),
                          detail: `phase=${phase.get()}`,
                        });
                        diagRev.set((r) => r + 1);
                        setDiagnosticsSummary(JSON.stringify(session.getSummary(), null, 2));
                      });
                    },
                  },
                  'Run View Transition'
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200',
                    onClick: () => {
                      session.reset();
                      diagRev.set((r) => r + 1);
                      setDiagnosticsSummary(JSON.stringify(session.getSummary(), null, 2));
                    },
                  },
                  'Reset Diagnostics'
                )
              ),
              h(
                'p',
                { className: 'rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200' },
                () => {
                  diagRev.get();
                  return `Transition state: ${phase.get()} · recorded events in session: ${session.getSummary().totalEvents}`;
                }
              )
            ),
          { name: 'DiagnosticsDemo', island: true }
        );
        return h(DiagnosticsDemo, null);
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

    const t0 = performance.now();
    const tree = buildTree();
    const ssr = renderViewToString(tree);
    setSsrPreview(ssr.html);

    const handle = mountView(host as any, tree);
    const session = diagSessionRef.current!;
    session.record({
      kind: 'mount',
      component: preset,
      durationMs: Math.max(0.01, performance.now() - t0),
    });
    diagHook.bump?.();
    const treeReport = inspectRenderTree(tree);
    const a11yReport = auditRenderTreeA11y(tree);
    const headHintSample = renderResourceHintTags(
      [
        { rel: 'preload', href: '/assets/app.js', as: 'script' },
        { rel: 'preload', href: '/assets/app.js', as: 'script' },
        { rel: 'preload', href: 'javascript:alert(1)', as: 'script' },
        { rel: 'stylesheet', href: '/assets/app.css', integrity: 'sha384-abc123==' },
      ],
      { nonce: 'demo-nonce' }
    );
    setDiagnosticsSummary(
      JSON.stringify({ tree: treeReport, a11y: a11yReport, resourceHints: headHintSample, session: session.getSummary() }, null, 2)
    );

    let lastKey = '';
    const syncStats = () => {
      const next = handle.getStats();
      const key = `${next.nodesCreated}|${next.nodesAdopted}|${next.nodesReused}|${next.nodesMoved}|${next.nodesRemoved}|${next.reactiveUpdates}|${next.activeDisposers}|${next.errorsRecovered}|${next.hydrationMismatches}`;
      if (key !== lastKey) {
        lastKey = key;
        setDomStats(next);
      }
    };
    syncStats();

    const timer = window.setInterval(syncStats, 150);

    return () => {
      window.clearInterval(timer);
      for (const cleanup of extraCleanups) cleanup();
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
            ['counter', 'Counter Island'],
            ['list', 'Keyed List (<For>)'],
            ['boundary', 'ErrorBoundary'],
            ['context', 'Context & Show'],
            ['svg-virtual', 'SVG & Virtual'],
            ['pro-components', 'Pro Components'],
            ['diagnostics', 'Diagnostics'],
          ] as Array<[NativePresetId, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={preset === id}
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
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="whitespace-nowrap text-xs font-semibold text-slate-700 dark:text-slate-300">
              Live Native DOM Mount (mountView)
            </span>
            <span className="whitespace-nowrap font-mono text-xs tabular-nums text-slate-500">
              nodes={domStats.nodesCreated} · reused={domStats.nodesReused} · updates={domStats.reactiveUpdates}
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

        <div className="min-w-0 space-y-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {preset === 'diagnostics' ? 'Tree Inspector & Diagnostics Session' : 'Live Node Server SSR (GET /api/valdevra/native-view)'}
            </span>
            <pre className="h-[268px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 dark:border-slate-800">
              <code>{preset === 'diagnostics' ? (diagnosticsSummary || 'Collecting diagnostics...') : (serverSnapshot || 'Fetching /api/valdevra/native-view...')}</code>
            </pre>
          </div>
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
                <table aria-label="Compiled file-based routes" className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <th scope="col" className="px-3 py-2 whitespace-nowrap">Public Path</th>
                      <th scope="col" className="px-3 py-2 whitespace-nowrap">Groups</th>
                      <th scope="col" className="px-3 py-2 whitespace-nowrap">Kind</th>
                      <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">Score</th>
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
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-800">
              <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
                <p className="text-xs text-slate-500">X-Valdevra-Cache</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-950 dark:text-slate-50">
                  {isrPayload.cacheStatus}
                </p>
              </div>
              <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Generation Count</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                  #{isrPayload.generationCount}
                </p>
              </div>
              <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Cache Hits / Misses</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                  {isrPayload.stats.hits} / {isrPayload.stats.misses}
                </p>
              </div>
              <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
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
                <table aria-label="Static build manifest" className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <th scope="col" className="px-3 py-2 whitespace-nowrap">Path</th>
                      <th scope="col" className="px-3 py-2 whitespace-nowrap">Mode</th>
                      <th scope="col" className="px-3 py-2 whitespace-nowrap">ETag</th>
                      <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">Bytes</th>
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

const ONBOARDING_CLIENT_SCHEMA = v
  .object({
    workspaceName: v.string().trim().min(3).max(48),
    ownerEmail: v.string().trim().email(),
    target: v.enum(['edge', 'node', 'static']),
    replicas: v.number().int().min(1).max(32),
    team: v
      .array(
        v.object({
          email: v.string().trim().email('Valid member email required.'),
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

const INITIAL_COMPILER_MODULES: ProjectModuleInput[] = [
  {
    file: 'src/main.ts',
    source: `import { WorkspaceView } from './View';\nimport './styles/workspace.css';\nexport const ttlMs = 1000 * 60;\nexport function boot() {\n  const mode = process.env.NODE_ENV;\n  if (import.meta.env.SSR) {\n    return 'ssr-mode';\n  }\n  return [mode, WorkspaceView, () => import('./ChartIsland'), () => import('./LogsPanel')];\n}`,
  },
  {
    file: 'src/View.tsx',
    source: `import { h, signal } from '@valdevra/valdevra';\nconst status = signal('Nominal');\n// ignore dynamic import("./not-real")\nexport function WorkspaceView() {\n  return <vwf-template><section className="panel"><h2>Valdevra Workspace</h2><span>{status()}</span></section></vwf-template>;\n}`,
  },
  {
    file: 'src/actions.ts',
    source: `'use server';\nimport fs from 'node:fs';\nexport async function saveWorkspace(input: { id: string }) {\n  return { saved: true, pid: process.pid, id: input.id, hasFs: Boolean(fs) };\n}`,
  },
  {
    file: 'src/ChartIsland.tsx',
    source: `import { defineComponent, h } from '@valdevra/valdevra';\nimport { formatMetric } from './sharedFormat';\nexport const ChartIsland = defineComponent(() => h('div', { className: 'chart' }, formatMetric(42)), { name: 'ChartIsland', island: true });`,
  },
  {
    file: 'src/LogsPanel.tsx',
    source: `import { h } from '@valdevra/valdevra';\nimport { formatMetric } from './sharedFormat';\nexport function LogsPanel() {\n  return h('pre', null, formatMetric(99));\n}`,
  },
  {
    file: 'src/sharedFormat.ts',
    source: `export function formatMetric(ms: number) { return ms + 'ms'; }\nexport const unusedFormatFlag = 'dead-export';`,
  },
  {
    file: 'src/unusedHelper.ts',
    source: `export const deadHelperValue = 21 * 2;\nexport function deadFunction() { return 'unreachable'; }`,
  },
];

export function FormsCompilerWorkbench() {
  const [activeTab, setActiveTab] = useState<'forms' | 'compiler'>('forms');

  const formSnap = useForm<OnboardingFormValues, Record<string, unknown>>(
    {
      id: 'onboarding-studio',
      action: '/api/valdevra/forms/submit',
      method: 'POST',
      schema: ONBOARDING_CLIENT_SCHEMA,
      persistDraft: {
        key: 'vwf:studio:onboarding-draft',
        debounceMs: 250,
        exclude: ['attachments'],
      },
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
          signal: ctx.signal,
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
    },
    { destroyOnUnmount: false }
  );

  const form = formSnap.form;
  const teamArray = useFieldArray<OnboardingFormValues, OnboardingMember>(form, 'team');
  const [serverReceipt, setServerReceipt] = useState<string>('Not submitted to Node server yet.');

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
  const [splitSharedChunks, setSplitSharedChunks] = useState(true);
  const [treeShakeExports, setTreeShakeExports] = useState(true);
  const [defineNodeEnv, setDefineNodeEnv] = useState<'production' | 'development'>('production');
  const [modules, setModules] = useState<ProjectModuleInput[]>(INITIAL_COMPILER_MODULES);
  const [selectedFile, setSelectedFile] = useState<string>('src/main.ts');
  const [sourceCompileResult, setSourceCompileResult] = useState<CompileSourceResult>(() =>
    compileValdevraSource({
      file: INITIAL_COMPILER_MODULES[0].file,
      source: INITIAL_COMPILER_MODULES[0].source,
      target: 'client',
      minify: false,
      define: { 'process.env.NODE_ENV': 'production' },
    })
  );
  const [projectCompileResult, setProjectCompileResult] = useState<CompileProjectResult>(() =>
    compileValdevraProject({
      entry: 'src/main.ts',
      modules: INITIAL_COMPILER_MODULES,
      target: 'client',
      minify: false,
      splitSharedChunks: true,
      treeShakeExports: true,
      define: { 'process.env.NODE_ENV': 'production' },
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

  async function runCompilerPipeline(
    nextTarget = compilerTarget,
    nextMinify = minifyOutput,
    nextSplitShared = splitSharedChunks,
    nextTreeShake = treeShakeExports,
    nextNodeEnv = defineNodeEnv
  ) {
    setCompiling(true);
    const defineMap = { 'process.env.NODE_ENV': nextNodeEnv };
    const localSingle = compileValdevraSource({
      file: activeModule.file,
      source: activeModule.source,
      target: nextTarget,
      minify: nextMinify,
      define: defineMap,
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
          splitSharedChunks: nextSplitShared,
          treeShakeExports: nextTreeShake,
          define: defineMap,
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
        splitSharedChunks: nextSplitShared,
        treeShakeExports: nextTreeShake,
        define: defineMap,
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
            Signal-backed forms with superRefine combinators, async AbortController validation, field arrays, FormData parity, and native compiler transforms.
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
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-800">
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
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
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Dirty State</p>
              <p className="mt-1 font-mono text-base font-bold text-slate-950 dark:text-slate-50">
                {formSnap.isDirty ? 'MODIFIED' : 'PRISTINE'}
              </p>
            </div>
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Collaborators</p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {teamArray.length} members
              </p>
            </div>
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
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
                    className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Runtime Target
                  </label>
                  <SelectSheet
                    id={targetField.id}
                    ariaInvalid={targetField.getA11yProps()['aria-invalid']}
                    ariaDescribedBy={targetField.getA11yProps()['aria-describedby']}
                    title="Runtime Target"
                    value={formSnap.values.target}
                    mono
                    size="compact"
                    options={[
                      { value: 'edge', label: 'edge', description: 'Global edge worker pool' },
                      { value: 'node', label: 'node', description: 'Standard Node.js runtime' },
                      { value: 'static', label: 'static', description: 'Static output (max 2 replicas)' },
                    ]}
                    onChange={(next) => form.setValue('target', next as 'edge' | 'node' | 'static')}
                  />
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
                    Field Array: Collaborators ({teamArray.length})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        teamArray.prepend({
                          email: `lead${teamEntries.length + 1}@valdevra.dev`,
                          role: 'owner',
                        })
                      }
                      className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Prepend Member
                    </button>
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

                {formSnap.fieldErrors.team && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {formSnap.fieldErrors.team}
                  </p>
                )}

                <div className="space-y-2">
                  {teamArray.fields.map((item) => {
                    const emailPath = `${item.path}.email`;
                    const errMsg = form.getError(emailPath);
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
                          className="min-h-[40px] min-w-0 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-base text-slate-900 sm:min-h-0 sm:min-w-[180px] sm:w-auto sm:flex-1 sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <div className="w-full sm:w-32">
                          <SelectSheet
                            ariaLabel={`Collaborator ${item.index + 1} role`}
                            title="Collaborator Role"
                            value={item.value.role}
                            mono
                            size="compact"
                            options={[
                              { value: 'owner', label: 'owner', description: 'Full workspace control' },
                              { value: 'developer', label: 'developer', description: 'Edit & deploy access' },
                              { value: 'viewer', label: 'viewer', description: 'Read-only access' },
                            ]}
                            onChange={(next) => form.setValue(`${item.path}.role`, next)}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => teamArray.remove(item.index)}
                          className="min-h-[40px] whitespace-nowrap shrink-0 rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 sm:min-h-0 sm:px-2 dark:border-slate-700 dark:text-red-400"
                        >
                          Remove
                        </button>
                        {errMsg && (
                          <p role="alert" className="w-full text-xs text-red-600 dark:text-red-400">{errMsg}</p>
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

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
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
                    form.saveDraft();
                    setServerReceipt('Saved form draft to browser storage.');
                  }}
                  className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ok = form.restoreDraft();
                    setServerReceipt(ok ? 'Restored saved form draft.' : 'No saved draft found.');
                  }}
                  className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Restore Draft
                </button>
                <button
                  type="button"
                  onClick={() => {
                    form.clearDraft();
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
                        isSubmitted: formSnap.isSubmitted,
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
        <div className="min-w-0 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center gap-2">
              {(['client', 'server', 'edge'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setCompilerTarget(t);
                    void runCompilerPipeline(t, minifyOutput, splitSharedChunks, treeShakeExports, defineNodeEnv);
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
                  void runCompilerPipeline(compilerTarget, next, splitSharedChunks, treeShakeExports, defineNodeEnv);
                }}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 font-mono text-xs ${
                  minifyOutput
                    ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Minify: {minifyOutput ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !splitSharedChunks;
                  setSplitSharedChunks(next);
                  void runCompilerPipeline(compilerTarget, minifyOutput, next, treeShakeExports, defineNodeEnv);
                }}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 font-mono text-xs ${
                  splitSharedChunks
                    ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Shared Chunks: {splitSharedChunks ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !treeShakeExports;
                  setTreeShakeExports(next);
                  void runCompilerPipeline(compilerTarget, minifyOutput, splitSharedChunks, next, defineNodeEnv);
                }}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 font-mono text-xs ${
                  treeShakeExports
                    ? 'border border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Tree-Shake: {treeShakeExports ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = defineNodeEnv === 'production' ? 'development' : 'production';
                  setDefineNodeEnv(next);
                  void runCompilerPipeline(compilerTarget, minifyOutput, splitSharedChunks, treeShakeExports, next);
                }}
                className="whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                NODE_ENV={defineNodeEnv}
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

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-3 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-800">
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Templates / Hoists</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {sourceCompileResult.transforms.templatesCompiled} / {sourceCompileResult.transforms.hoistedNodes}
              </p>
            </div>
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Define Folds</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {sourceCompileResult.transforms.definedReplacements + sourceCompileResult.transforms.foldedConstants}
              </p>
            </div>
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Shared Chunks</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {projectCompileResult.manifest.dceReport.sharedChunksCount}
              </p>
            </div>
            <div className="bg-white p-3.5 sm:p-4 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Tree-Shaken Exports</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-slate-50">
                {projectCompileResult.manifest.dceReport.treeShakenExports}
              </p>
            </div>
            <div className="col-span-2 bg-white p-3.5 sm:col-span-1 sm:p-4 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Project DCE Savings</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {projectCompileResult.manifest.dceReport.savingsPct}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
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
                          define: { 'process.env.NODE_ENV': defineNodeEnv },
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
              <p className="break-all font-mono text-xs text-slate-500">
                VLQ SourceMap v3 mappings ({sourceCompileResult.sourceMap?.mappings.length ?? 0} chars):{' '}
                {sourceCompileResult.sourceMap?.mappings || '(disabled)'}
              </p>
            </div>

            <div className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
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
              <div className="min-w-0 space-y-1 break-words text-xs text-slate-600 dark:text-slate-400">
                <div>
                  Eliminated Dead Modules:{' '}
                  <code className="break-all font-mono">
                    {projectCompileResult.manifest.dceReport.eliminatedModules.join(', ') || 'none'}
                  </code>
                </div>
                <div>
                  Style Assets &amp; Dead Exports:{' '}
                  <code className="break-all font-mono">
                    styles={projectCompileResult.manifest.styleAssets.map((s) => s.file).join(', ') || 'none'} ·
                    deadExports={projectCompileResult.manifest.dceReport.deadExports.map((d) => `${d.file}#${d.exportName}`).join(', ') || 'none'}
                  </code>
                </div>
              </div>
            </div>
          </div>

          <div className="min-w-0 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table aria-label="Compiled chunk bundle manifest" className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <th scope="col" className="px-3 py-2 whitespace-nowrap">Chunk File</th>
                  <th scope="col" className="px-3 py-2 whitespace-nowrap">Kind</th>
                  <th scope="col" className="px-3 py-2 whitespace-nowrap">Modules</th>
                  <th scope="col" className="px-3 py-2 whitespace-nowrap">Imports / CSS</th>
                  <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">Compiled</th>
                  <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">Gzip Est.</th>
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
                    <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400">
                      {[...chk.imports, ...chk.styleImports].join(', ') || '—'}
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

const DEFAULT_SCOPED_CSS = `@keyframes pulseGlow {
  0% { opacity: 0.85; }
  100% { opacity: 1; }
}

.card {
  display: grid;
  gap: 0.75rem;
  padding: 1rem;
  user-select: none;
  border: 1px solid var(--vwf-border, #e2e8f0);
  animation: pulseGlow 1.5s ease-in-out infinite alternate;
  & .title:hover {
    color: var(--vwf-accent, #4f46e5);
  }
}

.md\\:flex:hover {
  display: flex;
}

:global(.vwf-theme-dark) .badge {
  background: #1e293b;
}

@media (min-width: 768px) {
  .card {
    padding: 1.5rem;
  }
}`;

const ACCESSIBLE_SAMPLE_HTML = `<html lang="en">
  <head>
    <title>Valdevra.js Edge Commerce</title>
    <meta name="description" content="High-speed scoped CSS, multi-locale routing, and accessible storefronts on Valdevra.js." />
  </head>
  <body>
    <main>
      <h1>Edge Storefront</h1>
      <img src="/hero.webp" alt="Valdevra architecture overview" />
      <label for="email">Work Email</label>
      <input id="email" type="email" />
      <button type="submit" title="Latency 1 > 0 check">Deploy Storefront</button>
    </main>
  </body>
</html>`;

const BROKEN_SAMPLE_HTML = `<html lang="ar">
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />
  </head>
  <body>
    <h1>Broken Audit Fixture</h1>
    <h4>Skipped Heading Level</h4>
    <img src="/missing-alt.png" />
    <input id="dup" type="text" aria-describedby="missing-help" />
    <div id="dup" onclick="handleClick()" tabindex="4">Non-semantic clickable</div>
    <div aria-hidden="true"><a href="/hidden-focus">Hidden Focusable</a></div>
    <button type="button"></button>
  </body>
</html>`;

const LOCAL_I18N_MESSAGES = {
  en: {
    brand: 'Valdevra.js Pro',
    hero: {
      title: 'Build fast with {{locale}}',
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
      title: 'Construye rápido con {{locale}}',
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

const STYLES_I18N_SEO_TABS = [
  { id: 'styles', label: 'Scoped CSS & Assets' },
  { id: 'i18n', label: 'i18n & RTL Engine' },
  { id: 'seo-a11y', label: 'SEO & A11y Diagnostics' },
] as const;
type StylesI18nSeoTab = (typeof STYLES_I18N_SEO_TABS)[number]['id'];

export function StylesI18nSeoWorkbench({
  initialTab = 'styles',
}: {
  initialTab?: StylesI18nSeoTab;
} = {}) {
  const [activeTab, setActiveTab] = useState<StylesI18nSeoTab>(initialTab);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (currentIndex + 1) % STYLES_I18N_SEO_TABS.length;
        break;
      case 'ArrowLeft':
        nextIndex = (currentIndex - 1 + STYLES_I18N_SEO_TABS.length) % STYLES_I18N_SEO_TABS.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = STYLES_I18N_SEO_TABS.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    setActiveTab(STYLES_I18N_SEO_TABS[nextIndex].id);
  };

  // Tab 1: Scoped CSS & Assets state
  const [componentName, setComponentName] = useState('WorkspaceCard');
  const [scopeMode, setScopeMode] = useState<'attribute' | 'class'>('attribute');
  const [minifyOutput, setMinifyOutput] = useState(false);
  const [cssInput, setCssInput] = useState(DEFAULT_SCOPED_CSS);
  const [scopedResult, setScopedResult] = useState<ScopedCssResult>(() =>
    scopeCss(DEFAULT_SCOPED_CSS, 'WorkspaceCard', { mode: 'attribute', minify: false })
  );
  const [processedResult, setProcessedResult] = useState<ProcessedCssResult>(() =>
    processCss(DEFAULT_SCOPED_CSS, {
      componentName: 'WorkspaceCard',
      mode: 'attribute',
      minify: false,
      vendorPrefix: true,
      plugins: [defineCssPlugin({ name: 'vwf-edge-audit', order: 'post', transform: (c) => c })],
    })
  );
  const [designTokensCss, setDesignTokensCss] = useState<string>(() =>
    defineDesignTokens({
      prefix: 'vwf',
      tokens: { surface: '#ffffff', accent: '#4f46e5', border: '#e2e8f0', radius: '0.75rem' },
      themes: { dark: { surface: '#0f172a', accent: '#818cf8', border: '#1e293b' } },
      prefersDarkTheme: 'dark',
    }).css
  );
  const [cssModuleResult, setCssModuleResult] = useState<CssModuleResult>(() =>
    compileCssModule(DEFAULT_SCOPED_CSS, 'WorkspaceCard.module.css', { minify: false, camelCaseLocals: true })
  );
  const [criticalResult, setCriticalResult] = useState<CriticalCssResult>(() =>
    extractCriticalCss(
      scopeCss(DEFAULT_SCOPED_CSS, 'WorkspaceCard', { mode: 'attribute', minify: false }).css,
      ['.card', '.title']
    )
  );
  const [assetManifest, setAssetManifest] = useState<AssetManifest>(() =>
    buildAssetManifest([
      {
        path: 'WorkspaceCard.css',
        content: scopeCss(DEFAULT_SCOPED_CSS, 'WorkspaceCard').css,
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
    ])
  );
  const [preloadTagsText, setPreloadTagsText] = useState<string>(() =>
    renderAssetPreloadTags(
      buildAssetManifest([
        {
          path: 'WorkspaceCard.css',
          content: scopeCss(DEFAULT_SCOPED_CSS, 'WorkspaceCard').css,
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
      ])
    )
  );
  const [stylesStatus, setStylesStatus] = useState('Local Core Preview');
  const [stylesBusy, setStylesBusy] = useState(false);

  // Tab 2: i18n & RTL state
  const [activeLocale, setActiveLocale] = useState<'en' | 'es' | 'ar' | 'ja'>('en');
  const [pluralCount, setPluralCount] = useState(3);
  const [currencyAmount, setCurrencyAmount] = useState(1499.5);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [acceptHeader, setAcceptHeader] = useState('ar-EG,ar;q=0.9,es;q=0.7,en;q=0.5');
  const [i18nSourceLabel, setI18nSourceLabel] = useState('Local Core Preview');
  const [i18nBusy, setI18nBusy] = useState(false);

  const computeLocalI18n = (
    loc: 'en' | 'es' | 'ar' | 'ja',
    cnt: number,
    amt: number,
    cur: string,
    acceptHdr: string
  ) => {
    const engine = createI18n({
      defaultLocale: 'en',
      supportedLocales: ['en', 'es', 'ar', 'ja'],
      initialLocale: loc,
      messages: LOCAL_I18N_MESSAGES,
    });
    const negotiated = detectLocaleFromRequest(
      { headers: { 'accept-language': acceptHdr } },
      { supportedLocales: ['en', 'es', 'ar', 'ja'], defaultLocale: 'en' }
    );
    return {
      locale: engine.locale.get(),
      direction: engine.direction.get(),
      documentAttrs: engine.getDocumentAttributes(),
      negotiated,
      translations: {
        title: engine.t('hero.title', { locale: loc }),
        subtitle: engine.t('hero.subtitle'),
        deployments: engine.t('deployments', { count: cnt }),
        formattedCurrency: engine.formatCurrency(amt, cur),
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
    };
  };

  const [i18nOutput, setI18nOutput] = useState(() =>
    computeLocalI18n('en', 3, 1499.5, 'USD', 'ar-EG,ar;q=0.9,es;q=0.7,en;q=0.5')
  );

  // Tab 3: SEO & A11y Diagnostics state
  const [seoTitle, setSeoTitle] = useState('Valdevra.js Pro Architecture');
  const [seoDesc, setSeoDesc] = useState(
    'Full-stack TypeScript framework with native components, SSR, SSG/ISR, and zero dependencies.'
  );
  const [seoCanonical, setSeoCanonical] = useState('https://valdevra.dev/architecture?utm_source=docs#top');
  const [seoOgImage, setSeoOgImage] = useState('https://valdevra.dev/og-card.png');
  const [auditHtml, setAuditHtml] = useState(ACCESSIBLE_SAMPLE_HTML);
  const [headTagsOut, setHeadTagsOut] = useState(() => {
    const cleanCanon = normalizeCanonicalUrl('https://valdevra.dev/architecture?utm_source=docs#top');
    const meta = mergePageMetadata(
      {
        titleTemplate: '%s | Valdevra.js',
        keywords: ['Valdevra', 'TypeScript', 'Edge'],
        openGraph: { siteName: 'Valdevra Framework', type: 'website', image: 'https://valdevra.dev/og-card.png' },
        twitter: { card: 'summary_large_image', site: '@valdevra' },
      },
      {
        title: 'Valdevra.js Pro Architecture',
        description: 'Full-stack TypeScript framework with native components, SSR, SSG/ISR, and zero dependencies.',
        canonical: cleanCanon,
        alternates: buildHreflangAlternates({
          baseUrl: 'https://valdevra.dev',
          path: '/architecture',
          locales: ['en', 'es', 'ar'],
          defaultLocale: 'en',
          strategy: 'prefix-always',
          includeXDefault: false,
        }),
        jsonLd: [
          createOrganizationJsonLd({ name: 'Valdevra Framework', url: 'https://valdevra.dev' }),
          createBreadcrumbJsonLd([
            { name: 'Home', url: 'https://valdevra.dev/' },
            { name: 'Architecture', url: cleanCanon },
          ]),
        ],
      }
    );
    return renderSeoHeadTags(meta);
  });
  const [sitemapOut, setSitemapOut] = useState(() =>
    generateSitemapXml([
      {
        loc: 'https://valdevra.dev/',
        lastmod: '2026-12-16',
        changefreq: 'daily',
        priority: 1.0,
        alternates: [
          { hreflang: 'en', href: 'https://valdevra.dev/en' },
          { hreflang: 'ar', href: 'https://valdevra.dev/ar' },
        ],
      },
      { loc: 'https://valdevra.dev/architecture', lastmod: '2026-12-16', changefreq: 'weekly', priority: 0.8 },
    ])
  );
  const [sitemapIndexOut, setSitemapIndexOut] = useState(() =>
    generateSitemapIndexXml([
      { loc: 'https://valdevra.dev/sitemap-pages.xml', lastmod: '2026-12-16' },
      { loc: 'https://valdevra.dev/sitemap-docs.xml', lastmod: '2026-12-16' },
    ])
  );
  const [robotsOut, setRobotsOut] = useState(() =>
    generateRobotsTxt({
      rules: [{ userAgent: '*', allow: ['/'], disallow: ['/api/internal'] }],
      sitemaps: ['https://valdevra.dev/sitemap.xml'],
    })
  );
  const [seoAudit, setSeoAudit] = useState<SeoAuditReport>(() =>
    auditSeoMetadata(
      {
        title: 'Valdevra.js Pro Architecture | Valdevra.js',
        description: 'Full-stack TypeScript framework with native components, SSR, SSG/ISR, and zero dependencies.',
        canonical: 'https://valdevra.dev/architecture',
        openGraph: { image: 'https://valdevra.dev/og-card.png' },
      },
      ACCESSIBLE_SAMPLE_HTML
    )
  );
  const [a11yReport, setA11yReport] = useState<A11yAuditReport>(() =>
    auditAccessibilityHtml(ACCESSIBLE_SAMPLE_HTML)
  );
  const [seoStatus, setSeoStatus] = useState('Local Core Preview');
  const [seoBusy, setSeoBusy] = useState(false);
  const [contrastFg, setContrastFg] = useState('#0f172a');
  const [contrastBg, setContrastBg] = useState('#ffffff');
  const contrastRatio = computeContrastRatio(contrastFg, contrastBg);

  const runStylesCompile = async (
    nextMode: 'attribute' | 'class' = scopeMode,
    nextMinify: boolean = minifyOutput,
    useServer = true
  ) => {
    const localScoped = scopeCss(cssInput, componentName, { mode: nextMode, minify: nextMinify });
    const localProcessed = processCss(cssInput, {
      componentName,
      mode: nextMode,
      minify: nextMinify,
      vendorPrefix: true,
      plugins: [defineCssPlugin({ name: 'vwf-edge-audit', order: 'post', transform: (c) => c })],
    });
    const localTokens = defineDesignTokens({
      prefix: 'vwf',
      tokens: { surface: '#ffffff', accent: '#4f46e5', border: '#e2e8f0', radius: '0.75rem' },
      themes: { dark: { surface: '#0f172a', accent: '#818cf8', border: '#1e293b' } },
      prefersDarkTheme: 'dark',
      minify: nextMinify,
    });
    const localMod = compileCssModule(cssInput, `${componentName}.module.css`, {
      minify: nextMinify,
      camelCaseLocals: true,
    });
    const localCrit = extractCriticalCss(localScoped.css, ['.card', '.title']);
    const localManifest = await buildAssetManifestAsync([
      {
        path: `${componentName}.css`,
        content: localProcessed.css,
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
    const reg = createStyleRegistry();
    reg.register('tokens', localTokens.css, { layer: 'tokens' });
    reg.register(componentName, localProcessed.css, { layer: 'component' });
    setScopedResult(localScoped);
    setProcessedResult(localProcessed);
    setDesignTokensCss(localTokens.css);
    setCssModuleResult(localMod);
    setCriticalResult(localCrit);
    setAssetManifest(localManifest);
    setPreloadTagsText(renderAssetPreloadTags(localManifest));

    if (!useServer) {
      setStylesStatus('Local Core Compiled');
      return;
    }

    setStylesBusy(true);
    try {
      const resp = await fetch('/api/valdevra/styles/scope', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          componentName,
          css: cssInput,
          mode: nextMode,
          minify: nextMinify,
          vendorPrefix: true,
          usedSelectors: ['.card', '.title'],
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        ok: boolean;
        scoped: ScopedCssResult;
        processed?: ProcessedCssResult;
        designTokens?: { css: string };
        cssModule: CssModuleResult;
        critical: CriticalCssResult;
        assetManifest: AssetManifest;
        preloadTags: string;
      };
      if (data.ok) {
        setScopedResult(data.scoped);
        if (data.processed) setProcessedResult(data.processed);
        if (data.designTokens) setDesignTokensCss(data.designTokens.css);
        setCssModuleResult(data.cssModule);
        setCriticalResult(data.critical);
        setAssetManifest(data.assetManifest);
        setPreloadTagsText(data.preloadTags);
        setStylesStatus('Verified on Node Server');
      }
    } catch {
      setStylesStatus('Compiled locally (server offline)');
    } finally {
      setStylesBusy(false);
    }
  };

  const applyLocaleAndEvaluate = async (
    nextLocale: 'en' | 'es' | 'ar' | 'ja',
    useServer = false
  ) => {
    setActiveLocale(nextLocale);
    setI18nOutput(
      computeLocalI18n(nextLocale, pluralCount, currencyAmount, currencyCode, acceptHeader)
    );
    if (!useServer) {
      setI18nSourceLabel('Local Core Engine');
      return;
    }
    setI18nBusy(true);
    try {
      const resp = await fetch('/api/valdevra/i18n/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          locale: nextLocale,
          count: pluralCount,
          amount: currencyAmount,
          currency: currencyCode,
          acceptLanguage: acceptHeader,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        ok: boolean;
        locale: string;
        direction: 'ltr' | 'rtl';
        documentAttrs: { lang: string; dir: 'ltr' | 'rtl' };
        negotiated: { locale: string; source: LocaleDetectionSource; direction: 'ltr' | 'rtl' };
        translations: {
          title: string;
          subtitle: string;
          deployments: string;
          formattedCurrency: string;
          formattedDate: string;
          relativeTime: string;
          formattedList: string;
        };
        hreflangAlternates: Array<{ hreflang: string; href: string }>;
        catalogDiagnostic: I18nCatalogDiagnostic;
      };
      if (data.ok) {
        setI18nOutput({
          locale: data.locale,
          direction: data.direction,
          documentAttrs: data.documentAttrs,
          negotiated: data.negotiated,
          translations: data.translations,
          hreflangAlternates: data.hreflangAlternates,
          catalogDiagnostic: data.catalogDiagnostic,
        });
        setI18nSourceLabel('Verified on Node Server');
      }
    } catch {
      setI18nSourceLabel('Evaluated locally');
    } finally {
      setI18nBusy(false);
    }
  };

  const runSeoAndA11yDiagnostics = async (
    targetHtml: string = auditHtml,
    useServer = true,
    targetOgImage: string = seoOgImage
  ) => {
    let cleanCanon = seoCanonical;
    try {
      cleanCanon = normalizeCanonicalUrl(seoCanonical, { stripTrackingParams: true, stripHash: true });
    } catch {
      cleanCanon = seoCanonical;
    }
    const trimmedOgImage = targetOgImage.trim();
    const mergedMeta = mergePageMetadata(
      {
        titleTemplate: '%s | Valdevra.js',
        keywords: ['Valdevra', 'TypeScript', 'Edge'],
        openGraph: {
          siteName: 'Valdevra Framework',
          type: 'website',
          ...(trimmedOgImage ? { image: trimmedOgImage } : {}),
        },
        twitter: { card: 'summary_large_image', site: '@valdevra' },
      },
      {
        title: seoTitle,
        description: seoDesc,
        canonical: cleanCanon,
        alternates: buildHreflangAlternates({
          baseUrl: 'https://valdevra.dev',
          path: '/architecture',
          locales: ['en', 'es', 'ar'],
          defaultLocale: 'en',
          strategy: 'prefix-always',
          includeXDefault: false,
        }),
        jsonLd: [
          createOrganizationJsonLd({ name: 'Valdevra Framework', url: 'https://valdevra.dev' }),
          createBreadcrumbJsonLd([
            { name: 'Home', url: 'https://valdevra.dev/' },
            { name: 'Architecture', url: cleanCanon },
          ]),
        ],
      }
    );
    setHeadTagsOut(renderSeoHeadTags(mergedMeta));
    setSeoAudit(auditSeoMetadata(mergedMeta, targetHtml));
    setA11yReport(auditAccessibilityHtml(targetHtml));

    if (!useServer) {
      setSeoStatus('Audited Locally');
      return;
    }

    setSeoBusy(true);
    try {
      const [seoRes, a11yRes] = await Promise.all([
        fetch('/api/valdevra/seo/sitemap', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            baseUrl: 'https://valdevra.dev',
            title: seoTitle,
            description: seoDesc,
            canonical: seoCanonical,
            ogImage: trimmedOgImage,
            html: targetHtml,
          }),
        }),
        fetch('/api/valdevra/a11y/audit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ html: targetHtml }),
        }),
      ]);
      if (seoRes.ok) {
        const seoJson = (await seoRes.json()) as {
          ok: boolean;
          headTags: string;
          sitemapXml: string;
          sitemapIndexXml?: string;
          robotsTxt: string;
          seoAudit: SeoAuditReport;
        };
        if (seoJson.ok) {
          setHeadTagsOut(seoJson.headTags);
          setSitemapOut(seoJson.sitemapXml);
          if (seoJson.sitemapIndexXml) setSitemapIndexOut(seoJson.sitemapIndexXml);
          setRobotsOut(seoJson.robotsTxt);
          setSeoAudit(seoJson.seoAudit);
        }
      }
      if (a11yRes.ok) {
        const a11yJson = (await a11yRes.json()) as { ok: boolean; report: A11yAuditReport };
        if (a11yJson.ok) {
          setA11yReport(a11yJson.report);
        }
      }
      setSeoStatus('Verified on Node Server');
    } catch {
      setSeoStatus('Audited locally (server offline)');
    } finally {
      setSeoBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Scoped CSS, Assets, i18n, SEO &amp; Accessibility
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Browser/Edge-portable style scoping, content-hashed asset manifests, reactive plural/RTL i18n, sitemap/JSON-LD builders, and WCAG diagnostics.
            </p>
          </div>
          <span className="font-mono text-xs px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300">
            @valdevra/valdevra · zero deps
          </span>
        </div>

        <div
          className="mt-4 flex flex-wrap gap-2"
          role="tablist"
          aria-label="CSS, i18n, and SEO tabs"
          aria-orientation="horizontal"
        >
          {STYLES_I18N_SEO_TABS.map((t, index) => (
            <button
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              key={t.id}
              type="button"
              id={`styles-i18n-seo-tab-${t.id}`}
              role="tab"
              aria-selected={activeTab === t.id}
              aria-controls={`styles-i18n-seo-panel-${t.id}`}
              tabIndex={activeTab === t.id ? 0 : -1}
              onClick={() => setActiveTab(t.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 text-sm font-medium rounded-md border transition-colors ${
                activeTab === t.id
                  ? 'bg-blue-700 border-blue-700 text-white dark:bg-blue-600 dark:border-blue-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        id="styles-i18n-seo-panel-styles"
        role="tabpanel"
        aria-labelledby="styles-i18n-seo-tab-styles"
        tabIndex={0}
        hidden={activeTab !== 'styles'}
      >
      {activeTab === 'styles' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="vwf-style-comp"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Component Seed
                </label>
                <input
                  id="vwf-style-comp"
                  type="text"
                  value={componentName}
                  onChange={(e) => setComponentName(e.target.value)}
                  className="px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Scoping Mode
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('attribute');
                      void runStylesCompile('attribute', minifyOutput, true);
                    }}
                    className={`whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium rounded border ${
                      scopeMode === 'attribute'
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    mode=attribute
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('class');
                      void runStylesCompile('class', minifyOutput, true);
                    }}
                    className={`whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium rounded border ${
                      scopeMode === 'class'
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    mode=class
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 pb-1.5">
                <input
                  type="checkbox"
                  checked={minifyOutput}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setMinifyOutput(next);
                    void runStylesCompile(scopeMode, next, true);
                  }}
                />
                Minify CSS
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                {stylesStatus}
              </span>
              <button
                type="button"
                disabled={stylesBusy}
                onClick={() => void runStylesCompile(scopeMode, minifyOutput, true)}
                className="whitespace-nowrap shrink-0 px-3.5 py-1.5 text-xs font-semibold rounded bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-60"
              >
                {stylesBusy ? 'Compiling...' : 'Compile & Hash Assets'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">Scope Token</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                {scopedResult.scopeSelector}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">Selectors Rewritten</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {scopedResult.selectorsRewritten}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">Critical CSS Savings</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {criticalResult.savingsPct}% ({criticalResult.criticalBytes} B)
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">Hashed Assets</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {Object.keys(assetManifest.entries).length} files ({assetManifest.totalBytes} B)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
              <label
                htmlFor="vwf-css-input"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Source Component CSS (Nesting + Escaped Utility)
              </label>
              <textarea
                id="vwf-css-input"
                rows={12}
                value={cssInput}
                onChange={(e) => setCssInput(e.target.value)}
                className="w-full p-3 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Scoped Output, Vendor Prefixing &amp; Keyframes Rewrite
              </div>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto max-h-72">
                {processedResult.css}
              </pre>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                CSS Modules Class Map ({cssModuleResult.moduleName})
              </div>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto max-h-40">
                {JSON.stringify(cssModuleResult.classes, null, 2)}
              </pre>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 pt-2">
                Design Tokens &amp; Dark Theme Custom Properties
              </div>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto max-h-36">
                {designTokensCss}
              </pre>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 pt-2">
                Preload Link Hints (SRI + fetchpriority)
              </div>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto">
                {preloadTagsText}
              </pre>
            </div>

            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Content-Hashed Asset Manifest
              </div>
              <div className="overflow-x-auto">
                <table aria-label="Content-hashed asset manifest" className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                      <th scope="col" className="py-2 pr-2 font-medium">Logical Path</th>
                      <th scope="col" className="py-2 pr-2 font-medium">Hashed URL</th>
                      <th scope="col" className="py-2 pr-2 font-medium">Priority / SRI</th>
                      <th scope="col" className="py-2 text-right font-medium whitespace-nowrap">Bytes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {Object.values(assetManifest.entries).map((entry) => (
                      <tr key={entry.logicalPath}>
                        <td className="py-2 pr-2 font-mono text-[11px] break-all text-slate-900 dark:text-slate-100">
                          {entry.logicalPath}
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px] break-all text-blue-700 dark:text-blue-400">
                          {entry.hashedPath}
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px] break-all text-slate-600 dark:text-slate-400">
                          {(entry.fetchPriority ?? 'auto')}
                          {entry.integrity ? ` · ${entry.integrity.slice(0, 14)}…` : ''}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {entry.bytes} B
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      </div>

      <div
        id="styles-i18n-seo-panel-i18n"
        role="tabpanel"
        aria-labelledby="styles-i18n-seo-tab-i18n"
        tabIndex={0}
        hidden={activeTab !== 'i18n'}
      >
      {activeTab === 'i18n' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Active Locale
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'en', label: 'en (LTR)' },
                      { id: 'es', label: 'es (LTR)' },
                      { id: 'ar', label: 'ar (RTL)' },
                      { id: 'ja', label: 'ja (LTR)' },
                    ] as const
                  ).map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => void applyLocaleAndEvaluate(loc.id, true)}
                      className={`whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium rounded border ${
                        activeLocale === loc.id
                          ? 'bg-blue-700 border-blue-700 text-white dark:bg-blue-600 dark:border-blue-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {loc.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="vwf-i18n-count"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Plural Count
                </label>
                <input
                  id="vwf-i18n-count"
                  type="number"
                  min={0}
                  max={999}
                  value={pluralCount}
                  onChange={(e) => {
                    const next = Number(e.target.value) || 0;
                    setPluralCount(next);
                    setI18nOutput(
                      computeLocalI18n(activeLocale, next, currencyAmount, currencyCode, acceptHeader)
                    );
                  }}
                  className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="vwf-i18n-amount"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Amount
                </label>
                <input
                  id="vwf-i18n-amount"
                  type="number"
                  value={currencyAmount}
                  onChange={(e) => {
                    const next = Number(e.target.value) || 0;
                    setCurrencyAmount(next);
                    setI18nOutput(
                      computeLocalI18n(activeLocale, pluralCount, next, currencyCode, acceptHeader)
                    );
                  }}
                  className="min-h-[40px] w-28 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-base tabular-nums text-slate-900 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="vwf-i18n-currency"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Currency
                </label>
                <div className="w-28">
                  <SelectSheet
                    id="vwf-i18n-currency"
                    title="Currency"
                    value={currencyCode}
                    mono
                    size="compact"
                    options={[
                      { value: 'USD', label: 'USD', description: 'US Dollar' },
                      { value: 'EUR', label: 'EUR', description: 'Euro' },
                      { value: 'SAR', label: 'SAR', description: 'Saudi Riyal' },
                      { value: 'JPY', label: 'JPY', description: 'Japanese Yen' },
                    ]}
                    onChange={(next) => {
                      setCurrencyCode(next);
                      setI18nOutput(
                        computeLocalI18n(activeLocale, pluralCount, currencyAmount, next, acceptHeader)
                      );
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                {i18nSourceLabel}
              </span>
              <button
                type="button"
                disabled={i18nBusy}
                onClick={() => void applyLocaleAndEvaluate(activeLocale, true)}
                className="min-h-[40px] whitespace-nowrap shrink-0 rounded bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 sm:min-h-0 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {i18nBusy ? 'Negotiating...' : 'Evaluate on Node Server'}
              </button>
            </div>
          </div>

          <div
            dir={i18nOutput.direction}
            data-testid="vwf-i18n-preview-card"
            className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
              <span dir="ltr" className="font-mono text-xs text-slate-500 dark:text-slate-400">
                lang=&quot;{i18nOutput.documentAttrs.lang}&quot; dir=&quot;{i18nOutput.documentAttrs.dir}&quot;
              </span>
              <span dir="ltr" className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Accept-Language -&gt; {i18nOutput.negotiated.locale} ({i18nOutput.negotiated.source})
              </span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {i18nOutput.translations.title}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {i18nOutput.translations.subtitle} · {i18nOutput.translations.formattedList}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <div className="min-w-0 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">Plural Rule Output</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {i18nOutput.translations.deployments}
                </div>
              </div>
              <div className="min-w-0 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">Currency Format</div>
                <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {i18nOutput.translations.formattedCurrency}
                </div>
              </div>
              <div className="min-w-0 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">Localized Date</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {i18nOutput.translations.formattedDate}
                </div>
              </div>
              <div className="min-w-0 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">Relative Time</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {i18nOutput.translations.relativeTime}
                </div>
              </div>
            </div>
            <div dir="ltr" className="pt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
              hreflang: {i18nOutput.hreflangAlternates.map((a) => `${a.hreflang}=${a.href}`).join(' · ')}
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Catalog Completeness &amp; Missing-Key Parity Audit
              </div>
              <input
                aria-label="Accept-Language Header"
                type="text"
                value={acceptHeader}
                onChange={(e) => setAcceptHeader(e.target.value)}
                className="px-2.5 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 w-72 max-w-full"
              />
            </div>
            <div className="overflow-x-auto">
              <table aria-label="i18n locale catalog coverage" className="min-w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                    <th scope="col" className="py-2 pr-3 font-medium">Locale</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Direction</th>
                    <th scope="col" className="py-2 pr-3 font-medium text-right">Keys</th>
                    <th scope="col" className="py-2 pr-3 font-medium text-right">Coverage</th>
                    <th scope="col" className="py-2 font-medium">Missing Keys</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {Object.entries(i18nOutput.catalogDiagnostic.locales).map(([loc, info]) => (
                    <tr key={loc}>
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {loc}
                      </td>
                      <td className="py-2 pr-3 font-mono uppercase text-slate-600 dark:text-slate-400">
                        {info.direction}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {info.presentKeys}/{i18nOutput.catalogDiagnostic.defaultKeyCount}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {info.coveragePct}%
                      </td>
                      <td className="py-2 font-mono text-slate-600 dark:text-slate-400">
                        {info.missingKeys.length > 0 ? info.missingKeys.join(', ') : 'None (100% parity)'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      </div>

      <div
        id="styles-i18n-seo-panel-seo-a11y"
        role="tabpanel"
        aria-labelledby="styles-i18n-seo-tab-seo-a11y"
        tabIndex={0}
        hidden={activeTab !== 'seo-a11y'}
      >
      {activeTab === 'seo-a11y' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const defaultOg = 'https://valdevra.dev/og-card.png';
                  setSeoOgImage(defaultOg);
                  setAuditHtml(ACCESSIBLE_SAMPLE_HTML);
                  void runSeoAndA11yDiagnostics(ACCESSIBLE_SAMPLE_HTML, true, defaultOg);
                }}
                className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium rounded border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Load Accessible Page
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuditHtml(BROKEN_SAMPLE_HTML);
                  void runSeoAndA11yDiagnostics(BROKEN_SAMPLE_HTML, true);
                }}
                className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium rounded border border-rose-600 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Load Broken Markup
              </button>
              <button
                type="button"
                onClick={() => {
                  const fg = '#94a3b8';
                  const bg = '#ffffff';
                  setContrastFg(fg);
                  setContrastBg(bg);
                  const contrastSample = `<html lang="en"><body><main><h1>Valdevra Release</h1><p style="color:${fg};background-color:${bg}">Muted release summary with insufficient contrast.</p><a href="/releases">click here</a></main></body></html>`;
                  setAuditHtml(contrastSample);
                  void runSeoAndA11yDiagnostics(contrastSample, true);
                }}
                className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium rounded border border-amber-600 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Load Contrast Issue
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                {seoStatus}
              </span>
              <button
                type="button"
                disabled={seoBusy}
                onClick={() => void runSeoAndA11yDiagnostics(auditHtml, true)}
                className="whitespace-nowrap shrink-0 px-3.5 py-1.5 text-xs font-semibold rounded bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {seoBusy ? 'Auditing...' : 'Run Server SEO & A11y Audit'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">A11y WCAG Status</div>
              <div
                className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                  a11yReport.passed
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {a11yReport.passed ? 'PASS' : 'FAIL'} · {a11yReport.score}/100
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">A11y Errors / Warnings</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {a11yReport.errorCount} err / {a11yReport.warningCount} warn
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">SEO Audit Score</div>
              <div
                className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                  seoAudit.passed
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {seoAudit.passed ? 'PASS' : 'FAIL'} · {seoAudit.score}/100
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs text-slate-500 dark:text-slate-400">Scanned DOM Nodes</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {a11yReport.checkedElements} elements
              </div>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="vwf-contrast-fg"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Foreground Color
                </label>
                <input
                  id="vwf-contrast-fg"
                  type="text"
                  value={contrastFg}
                  onChange={(e) => setContrastFg(e.target.value)}
                  className="w-32 px-2.5 py-1.5 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="vwf-contrast-bg"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Background Color
                </label>
                <input
                  id="vwf-contrast-bg"
                  type="text"
                  value={contrastBg}
                  onChange={(e) => setContrastBg(e.target.value)}
                  className="w-32 px-2.5 py-1.5 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                WCAG Ratio: {contrastRatio !== null ? `${contrastRatio}:1` : 'Invalid color'}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span
                className={
                  contrastRatio !== null && contrastRatio >= 4.5
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-semibold text-rose-700 dark:text-rose-400'
                }
              >
                AA Normal (4.5:1): {contrastRatio !== null && contrastRatio >= 4.5 ? 'PASS' : 'FAIL'}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span
                className={
                  contrastRatio !== null && contrastRatio >= 3.0
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-semibold text-amber-700 dark:text-amber-400'
                }
              >
                AA Large (3.0:1): {contrastRatio !== null && contrastRatio >= 3.0 ? 'PASS' : 'FAIL'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label
                    htmlFor="vwf-seo-title"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Page Title
                  </label>
                  <input
                    id="vwf-seo-title"
                    type="text"
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="vwf-seo-canonical"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Canonical URL (auto-normalized)
                  </label>
                  <input
                    id="vwf-seo-canonical"
                    type="text"
                    value={seoCanonical}
                    onChange={(e) => setSeoCanonical(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label
                    htmlFor="vwf-seo-desc"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Meta Description
                  </label>
                  <input
                    id="vwf-seo-desc"
                    type="text"
                    value={seoDesc}
                    onChange={(e) => setSeoDesc(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="vwf-seo-og-image"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Open Graph Image URL
                  </label>
                  <input
                    id="vwf-seo-og-image"
                    type="text"
                    value={seoOgImage}
                    onChange={(e) => setSeoOgImage(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="vwf-a11y-html"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  HTML Markup Under WCAG Audit
                </label>
                <textarea
                  id="vwf-a11y-html"
                  rows={8}
                  value={auditHtml}
                  onChange={(e) => setAuditHtml(e.target.value)}
                  className="w-full p-2.5 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                WCAG &amp; SEO Findings ({a11yReport.issues.length + seoAudit.issues.length})
              </div>
              {a11yReport.issues.length === 0 && seoAudit.issues.length === 0 ? (
                <div className="p-4 rounded border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
                  Zero accessibility or SEO defects detected. Semantic landmarks, alt attributes, heading hierarchy, and labels pass WCAG inspection.
                </div>
              ) : (
                <ul className="space-y-2 max-h-72 overflow-y-auto">
                  {[...a11yReport.issues, ...seoAudit.issues].map((issue, idx) => (
                    <li
                      key={`${issue.code}-${idx}`}
                      className={`p-2.5 rounded border text-xs ${
                        issue.level === 'error'
                          ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                          : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono font-semibold">
                        <span className="break-all">{issue.code}</span>
                        <span>
                          {issue.level.toUpperCase()}
                          {issue.wcag ? ` · WCAG ${issue.wcag}` : ''}
                          {issue.line ? ` · L${issue.line}` : ''}
                        </span>
                      </div>
                      <div className="mt-1">{issue.message}</div>
                      <div className="mt-0.5 text-[11px] opacity-85">
                        Fix: {issue.remediation}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Generated Head Tags, Open Graph &amp; JSON-LD
              </div>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto max-h-56">
                {headTagsOut}
              </pre>
            </div>
            <div className="min-w-0 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                sitemap.xml, Sitemap Index &amp; robots.txt Output
              </div>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto max-h-36">
                {sitemapOut}
              </pre>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto max-h-28">
                {sitemapIndexOut}
              </pre>
              <pre className="p-3 font-mono text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-x-auto">
                {robotsOut}
              </pre>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

const PNG_MAGIC_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const EXE_MAGIC_BYTES = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);

function bytesToBase64Ui(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function SecurityCacheWorkbench() {
  const [activeTab, setActiveTab] = useState<'security' | 'auth-cache' | 'reactivity'>('security');
  const [serverSecurityReady, setServerSecurityReady] = useState(false);

  // Tab 1: CSP, SSRF, Path Traversal, Upload Spoofing & Security Audit
  const [cspNonce, setCspNonce] = useState(() => generateCspNonce(16));
  const [cspHeader, setCspHeader] = useState(() =>
    buildCspHeader(
      {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'", 'https://api.valdevra.dev'],
        imgSrc: ["'self'", 'data:', 'https:'],
      },
      'demo-initial-nonce'
    )
  );
  const [corsOrigin, setCorsOrigin] = useState('https://valdevra.dev');
  const [sessionSecret, setSessionSecret] = useState(() => generateCspNonce(24));
  const [cookieSecure, setCookieSecure] = useState(true);
  const [cookieHttpOnly, setCookieHttpOnly] = useState(true);
  const [csrfEnabled, setCsrfEnabled] = useState(true);
  const [exposeStackTraces, setExposeStackTraces] = useState(false);
  const [auditReport, setAuditReport] = useState<SecurityAuditReport>(() =>
    auditSecurityConfig({
      corsOrigin: ['https://valdevra.dev'],
      sessionSecret: generateCspNonce(24),
      cookieSecure: true,
      cookieHttpOnly: true,
      csrfEnabled: true,
      rateLimitEnabled: true,
      cspEnabled: true,
      exposeStackTraces: false,
      httpsEnforced: true,
    })
  );

  const [ssrfUrl, setSsrfUrl] = useState('http://169.254.169.254/latest/meta-data/');
  const [ssrfResult, setSsrfResult] = useState<OutboundUrlValidationResult>(() =>
    validateOutboundUrl('http://169.254.169.254/latest/meta-data/')
  );
  const [untrustedPath, setUntrustedPath] = useState('avatars/user-01.png');
  const [pathOutcome, setPathOutcome] = useState<{ ok: boolean; detail: string }>(() => {
    const res = resolveSafePath('/srv/uploads', 'avatars/user-01.png');
    return { ok: true, detail: res.resolvedPath };
  });

  const [uploadScenario, setUploadScenario] = useState<'valid-png' | 'spoofed-exe' | 'html-xss'>('spoofed-exe');
  const [uploadResult, setUploadResult] = useState<UploadValidationResult>(() =>
    validateUploadFile({
      filename: '../../avatar.png',
      declaredMime: 'image/png',
      bytes: EXE_MAGIC_BYTES,
      allowedMimes: ['image/png', 'image/jpeg', 'application/pdf'],
    })
  );
  const [sanitizedHtml, setSanitizedHtml] = useState(() =>
    sanitizeHtmlSubset(
      '<scr<script>ipt>evil()</script><p title=">"><a href="javascript&#58;steal()" target="_blank">link</a></p>'
    )
  );
  const [hardenedHeaders] = useState(() =>
    buildSecurityHeaders({
      crossOriginOpenerPolicy: 'same-origin',
      crossOriginResourcePolicy: 'same-origin',
      strictTransportSecurity: { maxAgeSec: 31_536_000, includeSubDomains: true },
      dnsPrefetchControl: 'off',
      originAgentCluster: true,
    })
  );
  const [webhookStatus, setWebhookStatus] = useState('Click Verify HMAC & CSRF to sign and verify a live payload');
  const [guardStatus, setGuardStatus] = useState('Core Local Runtime');

  // Tab 2: PBKDF2, Lockout, JWT jti Rotation/Revocation & Bounded Tag LRU Cache
  const [hasher] = useState(() => createPasswordHasher({ iterations: 50_000 }));
  const [lockoutMgr] = useState(() =>
    createAccountLockoutManager({ maxAttempts: 3, windowMs: 60_000, lockoutMs: 120_000 })
  );
  const [jwtMgr] = useState(() =>
    createJwtManager({
      secret: generateCspNonce(24),
      issuer: 'valdevra.dev',
      audience: 'studio',
      defaultTtlSec: 300,
    })
  );
  const [passwordInput, setPasswordInput] = useState('Vwf#Secure2026!');
  const [passwordHash, setPasswordHash] = useState('');
  const [passwordVerifyLabel, setPasswordVerifyLabel] = useState('Click Hash & Verify');
  const [lockoutStatus, setLockoutStatus] = useState<LockoutStatus>(() =>
    lockoutMgr.getStatus('dev_user@valdevra.dev')
  );
  const [jwtState, setJwtState] = useState<{
    token: string;
    jti: string;
    status: string;
  }>({
    token: '',
    jti: 'not-issued',
    status: 'Issue a signed JWT to inspect jti rotation & revocation',
  });

  const [tagCache] = useState(() => {
    const cache = createTagCache({ maxEntries: 4, defaultTtlMs: 30_000 });
    cache.set('catalog:home', { items: 18, region: 'eu-west' }, { namespace: 'edge', tags: ['catalog', 'home'] });
    cache.set('catalog:promo', { banner: 'Spring' }, { namespace: 'edge', tags: ['catalog', 'promo'] });
    cache.set('session:u1', { role: 'admin' }, { namespace: 'auth', tags: ['user:1'] });
    return cache;
  });
  const [cacheStats, setCacheStats] = useState<TagCacheStats>(() => tagCache.getStats());
  const [cacheKeys, setCacheKeys] = useState(() => tagCache.listKeys());
  const [cacheLog, setCacheLog] = useState('Initialized bounded LRU cache (maxEntries: 4)');
  const [cacheCounter, setCacheCounter] = useState(1);

  // Tab 3: Reactive Proxy, watch(), nextTick & AsyncResource cancellation
  const [reactiveState] = useState(() =>
    reactive({ service: 'edge-gateway', replicas: 2, flags: { canary: false } })
  );
  const [reactiveSnapshot, setReactiveSnapshot] = useState(() => ({
    service: 'edge-gateway',
    replicas: 2,
    canary: false,
  }));
  const [watchHistory, setWatchHistory] = useState<string[]>([]);
  const [traceCount, setTraceCount] = useState(0);
  const [tickNote, setTickNote] = useState('Microtask batching idle');
  const [dagReport, setDagReport] = useState<{
    diamondValue: number;
    diamondComputes: number;
    effectRuns: number;
    earlyCutoffSkipped: boolean;
    mapKeyValue: number;
    selectorNotifications: number;
    scopeDisposed: boolean;
  } | null>(null);
  const resourceRef = useRef<ReturnType<typeof createAsyncResource<{ query: string; fetchedAt: string; latencyMs: number }, string>> | null>(null);
  const querySigRef = useRef(signal('valdevra-edge', { name: 'workbench.resource.query' }));
  const [resourceView, setResourceView] = useState<{
    status: string;
    loading: boolean;
    data: string;
    abortCount: number;
  }>({
    status: 'idle',
    loading: false,
    data: 'Click "Trigger Rapid Switch" to test AbortController superseding.',
    abortCount: 0,
  });

  useEffect(() => {
    let active = true;
    fetch('/api/valdevra/health', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { capabilities?: string[] } | null) => {
        if (!active || !payload?.capabilities) return;
        const ready = payload.capabilities.includes('security:core-engine');
        setServerSecurityReady(ready);
        if (ready) {
          setGuardStatus('Live Server + Core Parity Ready');
        }
      })
      .catch(() => {
        // Fallback smoothly to browser-local core execution
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const stopTrace = onReactiveTrace(() => {
      setTraceCount((n) => n + 1);
    });
    const stopWatch = watch(
      () => `${reactiveState.service}#${reactiveState.replicas}:${reactiveState.flags.canary ? 'canary' : 'stable'}`,
      (nextVal, prevVal) => {
        setWatchHistory((prev) => [`${prevVal ?? 'init'} -> ${nextVal}`, ...prev].slice(0, 6));
        setReactiveSnapshot({
          service: reactiveState.service,
          replicas: reactiveState.replicas,
          canary: reactiveState.flags.canary,
        });
      },
      { immediate: true }
    );

    const res = createAsyncResource(
      (queryKey, { signal: abortSignal }) =>
        new Promise<{ query: string; fetchedAt: string; latencyMs: number }>((resolve, reject) => {
          const started = performance.now();
          const timer = setTimeout(() => {
            if (abortSignal.aborted) return;
            resolve({
              query: queryKey,
              fetchedAt: new Date().toISOString(),
              latencyMs: Math.round(performance.now() - started),
            });
          }, 120);
          abortSignal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              setResourceView((prev) => ({ ...prev, abortCount: prev.abortCount + 1 }));
              reject(new DOMException('Superseded fetch aborted', 'AbortError'));
            },
            { once: true }
          );
        }),
      { source: () => querySigRef.current.get(), immediate: true }
    );
    resourceRef.current = res;

    const uStatus = res.status.subscribe((st) => {
      setResourceView((prev) => ({
        ...prev,
        status: st,
        loading: res.loading.peek(),
        data: res.data.peek() ? `${res.data.peek()!.query} (${res.data.peek()!.latencyMs}ms)` : prev.data,
      }));
    });
    const uData = res.data.subscribe((d) => {
      if (!d) return;
      setResourceView((prev) => ({
        ...prev,
        status: res.status.peek(),
        loading: res.loading.peek(),
        data: `${d.query} (${d.latencyMs}ms @ ${d.fetchedAt.slice(11, 19)})`,
      }));
    });

    return () => {
      stopTrace();
      stopWatch();
      uStatus();
      uData();
      res.dispose();
    };
  }, [reactiveState]);

  const runSecurityAuditAndGuards = async (overrides?: {
    url?: string;
    path?: string;
    cors?: string;
    secret?: string;
    httpOnly?: boolean;
    csrf?: boolean;
    stack?: boolean;
  }) => {
    const nextUrl = overrides?.url ?? ssrfUrl;
    const nextPath = overrides?.path ?? untrustedPath;
    const nextCors = overrides?.cors ?? corsOrigin;
    const nextSecret = overrides?.secret ?? sessionSecret;
    const nextHttpOnly = overrides?.httpOnly ?? cookieHttpOnly;
    const nextCsrf = overrides?.csrf ?? csrfEnabled;
    const nextStack = overrides?.stack ?? exposeStackTraces;

    const nonce = generateCspNonce(16);
    const header = buildCspHeader(
      {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'", 'https://api.valdevra.dev'],
        imgSrc: ["'self'", 'data:', 'https:'],
      },
      nonce
    );
    setCspNonce(nonce);
    setCspHeader(header);

    const localReport = auditSecurityConfig({
      corsOrigin: nextCors === '*' ? '*' : [nextCors],
      sessionSecret: nextSecret,
      cookieSecure,
      cookieHttpOnly: nextHttpOnly,
      csrfEnabled: nextCsrf,
      rateLimitEnabled: true,
      cspEnabled: true,
      exposeStackTraces: nextStack,
      httpsEnforced: true,
    });
    setAuditReport(localReport);
    setSsrfResult(validateOutboundUrl(nextUrl));

    try {
      const safe = resolveSafePath('/srv/uploads', nextPath);
      setPathOutcome({ ok: true, detail: safe.resolvedPath });
    } catch (err) {
      setPathOutcome({
        ok: false,
        detail: `${err instanceof ValdevraSecurityError ? err.code : 'ERR'}: ${err instanceof Error ? err.message : 'Rejected'}`,
      });
    }

    if (serverSecurityReady) {
      try {
        const [auditRes, ssrfRes] = await Promise.all([
          fetch('/api/valdevra/security/audit', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              corsOrigin: nextCors,
              sessionSecret: nextSecret,
              cookieSecure,
              cookieHttpOnly: nextHttpOnly,
              csrfEnabled: nextCsrf,
              exposeStackTraces: nextStack,
            }),
          }),
          fetch('/api/valdevra/security/ssrf-check', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              url: nextUrl,
              rootDir: '/srv/uploads',
              untrustedPath: nextPath,
            }),
          }),
        ]);
        if (auditRes.ok && ssrfRes.ok) {
          const aJson = (await auditRes.json()) as { nonce: string; cspHeader: string; report: SecurityAuditReport };
          const sJson = (await ssrfRes.json()) as {
            urlCheck: OutboundUrlValidationResult;
            pathCheck: { ok: boolean; resolvedPath?: string; code?: string; error?: string };
          };
          setCspNonce(aJson.nonce);
          setCspHeader(aJson.cspHeader);
          setAuditReport(aJson.report);
          setSsrfResult(sJson.urlCheck);
          setPathOutcome({
            ok: sJson.pathCheck.ok,
            detail: sJson.pathCheck.ok
              ? sJson.pathCheck.resolvedPath ?? ''
              : `${sJson.pathCheck.code ?? 'BLOCKED'}: ${sJson.pathCheck.error ?? 'Rejected'}`,
          });
          setGuardStatus('Verified Live via Server Security Engine');
          return;
        }
      } catch {
        // Fallback to local result already set
      }
    }
    setGuardStatus('Verified via @valdevra/valdevra Browser Security Engine');
  };

  const runUploadScenario = async (scenario: 'valid-png' | 'spoofed-exe' | 'html-xss') => {
    setUploadScenario(scenario);
    const payload =
      scenario === 'valid-png'
        ? { filename: 'team/avatar_01.png', declaredMime: 'image/png', bytes: PNG_MAGIC_BYTES }
        : scenario === 'spoofed-exe'
        ? { filename: '../../evil.png', declaredMime: 'image/png', bytes: EXE_MAGIC_BYTES }
        : {
            filename: 'note.html',
            declaredMime: 'text/html',
            bytes: new TextEncoder().encode('<script>alert(1)</script><p>Hi</p>'),
          };

    const local = validateUploadFile({
      ...payload,
      allowedMimes: ['image/png', 'image/jpeg', 'application/pdf'],
    });
    setUploadResult(local);
    setSanitizedHtml(
      sanitizeHtmlSubset('<div onclick="pwn()">Safe text <a href="javascript:alert(1)">Link</a><script>xss()</script></div>')
    );

    if (serverSecurityReady) {
      try {
        const res = await fetch('/api/valdevra/security/upload-validate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            filename: payload.filename,
            declaredMime: payload.declaredMime,
            base64Bytes: bytesToBase64Ui(payload.bytes),
            allowedMimes: ['image/png', 'image/jpeg', 'application/pdf'],
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as { result: UploadValidationResult };
          setUploadResult(json.result);
        }
      } catch {
        // Keep local result
      }
    }
  };

  const handleHashAndVerify = async () => {
    const encoded = await hasher.hashPassword(passwordInput);
    const okMatch = await hasher.verifyPassword(passwordInput, encoded);
    const okWrong = await hasher.verifyPassword(`${passwordInput}_wrong`, encoded);
    setPasswordHash(encoded);
    setPasswordVerifyLabel(
      okMatch && !okWrong
        ? 'PASS · Correct password verified & wrong password rejected'
        : 'FAIL'
    );
  };

  const handleJwtIssue = async () => {
    const token = await jwtMgr.sign({ sub: 'usr_901', role: 'admin' }, 300);
    const verified = await jwtMgr.verify(token);
    setJwtState({
      token,
      jti: verified.valid ? verified.claims.jti ?? 'none' : 'err',
      status: verified.valid ? `Issued active JWT (jti=${verified.claims.jti})` : 'Failed',
    });
  };

  const handleJwtRotate = async () => {
    if (!jwtState.token) return;
    const rotated = await jwtMgr.rotateToken(jwtState.token, 300);
    if (!rotated.ok) {
      setJwtState((s) => ({ ...s, status: `Rotation blocked: ${rotated.reason}` }));
      return;
    }
    const oldCheck = await jwtMgr.verify(jwtState.token);
    const newCheck = await jwtMgr.verify(rotated.token);
    setJwtState({
      token: rotated.token,
      jti: newCheck.valid ? newCheck.claims.jti ?? 'none' : 'err',
      status: `Rotated! Old jti check=${oldCheck.valid ? 'valid' : oldCheck.reason}; new jti active=${newCheck.valid}`,
    });
  };

  const handleJwtRevoke = async () => {
    if (!jwtState.token) return;
    const revokedJti = jwtMgr.revokeToken(jwtState.token, 300);
    const check = await jwtMgr.verify(jwtState.token);
    setJwtState((s) => ({
      ...s,
      status: `Revoked ${revokedJti ?? 'token'} · verify() => ${check.valid ? 'valid' : check.reason}`,
    }));
  };

  const syncTagCacheUi = (msg: string) => {
    setCacheStats(tagCache.getStats());
    setCacheKeys(tagCache.listKeys());
    setCacheLog(msg);
  };

  const handleCacheInsertNew = async () => {
    const nextNum = cacheCounter;
    setCacheCounter((n) => n + 1);
    const key = `product:${nextNum}`;
    tagCache.set(key, { id: nextNum, sku: `VWF-${nextNum}` }, { namespace: 'edge', tags: ['catalog', `item:${nextNum}`] });
    let serverNote = '';
    if (serverSecurityReady) {
      try {
        const res = await fetch('/api/valdevra/cache/tag-demo', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'set', key, namespace: 'edge', tags: ['catalog', `item:${nextNum}`] }),
        });
        if (!res.ok) {
          serverNote = ` · server sync HTTP ${res.status}`;
        }
      } catch (err) {
        serverNote = ` · server sync error: ${err instanceof Error ? err.message : 'network failure'}`;
      }
    }
    syncTagCacheUi(`Inserted edge:${key} (tags: catalog, item:${nextNum}) · LRU capacity=4${serverNote}`);
  };

  const handleCacheInvalidateCatalog = async () => {
    const count = tagCache.invalidateTag('catalog');
    let serverNote = '';
    if (serverSecurityReady) {
      try {
        const res = await fetch('/api/valdevra/cache/tag-demo', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'invalidateTag', tag: 'catalog' }),
        });
        if (!res.ok) {
          serverNote = ` · server sync HTTP ${res.status}`;
        }
      } catch (err) {
        serverNote = ` · server sync error: ${err instanceof Error ? err.message : 'network failure'}`;
      }
    }
    syncTagCacheUi(`Invalidated tag "catalog" -> purged ${count} entries across namespaces${serverNote}`);
  };

  const handleTriggerRapidSwitch = async () => {
    querySigRef.current.set('alpha-fast');
    await Promise.resolve();
    querySigRef.current.set('beta-superseded');
    await Promise.resolve();
    querySigRef.current.set(`gamma-final-${Math.floor(Math.random() * 90 + 10)}`);
  };

  const handleNextTickDemo = async () => {
    reactiveState.replicas += 1;
    reactiveState.flags.canary = !reactiveState.flags.canary;
    setTickNote(`Mutated before tick -> replicas=${reactiveState.replicas}`);
    await nextTick();
    setTickNote(`nextTick() settled · watchHistory=${watchHistory.length + 1} transitions`);
  };

  const handleRunDagScopeCheck = () => {
    const src = signal(2);
    const left = computed(() => src.get() * 2);
    const right = computed(() => src.get() + 10);
    let diamondComputes = 0;
    const sum = computed(() => {
      diamondComputes += 1;
      return left.get() + right.get();
    });
    const parity = computed(() => src.get() % 2);
    let parityEffects = 0;
    let effectRuns = 0;
    let latestSum = 0;

    const scope = effectScope();
    const mapStore = reactive(new Map<string, number>([['selected', 1]]));
    const isSelected = createSelector(() => mapStore.get('selected') ?? 0);
    let selRuns = 0;
    let cleanedUp = false;

    scope.run(() => {
      onScopeDispose(() => {
        cleanedUp = true;
      });
      effect(() => {
        effectRuns += 1;
        latestSum = sum.get();
      });
      effect(() => {
        parityEffects += 1;
        void parity.get();
      });
      effect(() => {
        if (isSelected(3)) {
          selRuns += 1;
        }
      });
    });

    src.set(4); // parity stays 0 (2%2 === 4%2), so parityEffects stays 1! Diamond computes & effect run 2 times total.
    mapStore.set('unrelated', 99);
    mapStore.set('selected', 3);
    const mapVal = mapStore.get('selected') ?? 0;
    scope.stop();
    src.set(6); // Must NOT increment effectRuns after scope.stop()

    setDagReport({
      diamondValue: latestSum,
      diamondComputes,
      effectRuns,
      earlyCutoffSkipped: parityEffects === 1,
      mapKeyValue: mapVal,
      selectorNotifications: selRuns,
      scopeDisposed: cleanedUp && !scope.active,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50">
            27. Security Engine, Auth Hardening, Bounded Tag Cache &amp; Watch Primitives
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Zero-dependency SSRF, path traversal, magic-byte MIME, CSP nonces, PBKDF2 hashing, lockout, JWT jti revocation, LRU tag cache, and reactive proxy/watch controls.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{guardStatus}</span>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['security', 'Security Engine & Guards'],
            ['auth-cache', 'Auth Hardening & Tag LRU Cache'],
            ['reactivity', 'Reactive Proxy, Watch & AsyncResource'],
          ] as const
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            onClick={() => setActiveTab(tabId)}
            className={`whitespace-nowrap shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === tabId
                ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-600 dark:bg-blue-600'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'security' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* CSP + Security Config Audit */}
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  CSP Nonce &amp; Hardening Audit
                </span>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    auditReport.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {auditReport.passed ? 'PASS' : 'FAIL'} · {auditReport.score}/100
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  CORS Origin
                  <input
                    type="text"
                    value={corsOrigin}
                    onChange={(e) => setCorsOrigin(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  Session Secret ({sessionSecret.length} chars)
                  <input
                    type="text"
                    value={sessionSecret}
                    onChange={(e) => setSessionSecret(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-3 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={cookieHttpOnly} onChange={(e) => setCookieHttpOnly(e.target.checked)} />
                  HttpOnly
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={cookieSecure} onChange={(e) => setCookieSecure(e.target.checked)} />
                  Secure
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={csrfEnabled} onChange={(e) => setCsrfEnabled(e.target.checked)} />
                  CSRF Guard
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={exposeStackTraces} onChange={(e) => setExposeStackTraces(e.target.checked)} />
                  Expose Stack Traces
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void runSecurityAuditAndGuards()}
                  className="whitespace-nowrap shrink-0 rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  Audit &amp; Rotate Nonce
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCorsOrigin('*');
                    setSessionSecret('short');
                    setCookieHttpOnly(false);
                    setCsrfEnabled(false);
                    setExposeStackTraces(true);
                    void runSecurityAuditAndGuards({
                      cors: '*',
                      secret: 'short',
                      httpOnly: false,
                      csrf: false,
                      stack: true,
                    });
                  }}
                  className="whitespace-nowrap shrink-0 rounded border border-rose-600 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                >
                  Simulate Insecure Config
                </button>
              </div>

              <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] break-all text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <div>Nonce: {cspNonce}</div>
                <div className="mt-1">CSP: {cspHeader}</div>
              </div>

              {auditReport.issues.length > 0 && (
                <ul className="space-y-1.5 text-xs">
                  {auditReport.issues.map((issue) => (
                    <li
                      key={issue.code}
                      className="rounded border border-rose-200 bg-rose-50 p-2 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"
                    >
                      <span className="font-mono font-semibold">{issue.code}</span> · {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* SSRF, Path Traversal & Magic Byte Upload Guard */}
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                SSRF, Path Traversal &amp; Upload Magic-Byte Inspector
              </div>

              <div className="space-y-2">
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  Outbound Fetch URL (SSRF Validator)
                  <input
                    type="text"
                    value={ssrfUrl}
                    onChange={(e) => setSsrfUrl(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const u = 'http://169.254.169.254/latest/meta-data/';
                      setSsrfUrl(u);
                      void runSecurityAuditAndGuards({ url: u });
                    }}
                    className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Test Cloud Metadata SSRF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const u = 'https://api.valdevra.dev/v1/webhooks';
                      setSsrfUrl(u);
                      void runSecurityAuditAndGuards({ url: u });
                    }}
                    className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Test Safe HTTPS URL
                  </button>
                </div>
                <div
                  className={`rounded border p-2 font-mono text-xs break-all ${
                    ssrfResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
                  }`}
                >
                  {ssrfResult.ok
                    ? `ALLOWED: ${ssrfResult.normalizedUrl}`
                    : `BLOCKED (${ssrfResult.code}): ${ssrfResult.reason}`}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  Untrusted Storage Path (Root: /srv/uploads)
                  <input
                    type="text"
                    value={untrustedPath}
                    onChange={(e) => setUntrustedPath(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const p = '%2e%2e/%2e%2e/etc/passwd';
                      setUntrustedPath(p);
                      void runSecurityAuditAndGuards({ path: p });
                    }}
                    className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Test Encoded Traversal
                  </button>
                  <button
                    type="button"
                    onClick={() => void runSecurityAuditAndGuards()}
                    className="whitespace-nowrap shrink-0 rounded bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                  >
                    Resolve Safe Path
                  </button>
                </div>
                <div
                  className={`rounded border p-2 font-mono text-xs break-all ${
                    pathOutcome.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
                  }`}
                >
                  {pathOutcome.ok ? `RESOLVED: ${pathOutcome.detail}` : pathOutcome.detail}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void runUploadScenario('valid-png')}
                    className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium ${
                      uploadScenario === 'valid-png'
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Valid PNG Bytes
                  </button>
                  <button
                    type="button"
                    onClick={() => void runUploadScenario('spoofed-exe')}
                    className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium ${
                      uploadScenario === 'spoofed-exe'
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Spoofed MZ EXE
                  </button>
                  <button
                    type="button"
                    onClick={() => void runUploadScenario('html-xss')}
                    className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium ${
                      uploadScenario === 'html-xss'
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    HTML/XSS Payload
                  </button>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                  <div>
                    Upload: {uploadResult.valid ? 'VALID' : 'REJECTED'} · file="{uploadResult.sanitizedFilename}" · magic=
                    {uploadResult.detectedMime ?? 'unknown'}
                  </div>
                  {uploadResult.errors.length > 0 && (
                    <div className="mt-1 text-rose-700 dark:text-rose-400">{uploadResult.errors.join(' | ')}</div>
                  )}
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 break-all">
                    Sanitized HTML (mXSS/entity-safe): {sanitizedHtml}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      const signer = createRequestSigner({
                        secret: generateCspNonce(24),
                        toleranceMs: 300_000,
                      });
                      const csrf = createCsrfTokenManager({
                        secret: generateCspNonce(24),
                      });
                      const payload = '{"event":"deploy.ready","id":"rel_41"}';
                      const sig = await signer.sign(payload);
                      const okVerify = await signer.verify({ payload, headerValue: sig.headerValue });
                      const issuedCsrf = await csrf.issueToken('studio');
                      const okCsrf = await csrf.verifyToken(issuedCsrf.token, issuedCsrf.token);
                      const blockedUrl = sanitizeUrl('jav&#x09;ascript:alert(1)');
                      setWebhookStatus(
                        `HMAC=${okVerify.valid ? 'VALID' : 'FAIL'} · CSRF=${okCsrf.valid ? 'VALID' : 'FAIL'} · URL=${blockedUrl} · COOP=${hardenedHeaders['cross-origin-opener-policy']}`
                      );
                    }}
                    className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Verify HMAC, CSRF &amp; COOP Headers
                  </button>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all">
                    {webhookStatus}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'auth-cache' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* PBKDF2 + Lockout + JWT jti */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Web Crypto PBKDF2, Account Lockout &amp; JWT Rotation
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                aria-label="Password Input"
                type="text"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="min-w-0 flex-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => void handleHashAndVerify()}
                className="whitespace-nowrap shrink-0 rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                Hash &amp; Verify PBKDF2
              </button>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] break-all text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <div>Status: {passwordVerifyLabel}</div>
              {passwordHash && <div className="mt-1">Digest: {passwordHash}</div>}
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  Lockout: {lockoutStatus.locked ? 'LOCKED' : 'OPEN'} · failures={lockoutStatus.failures}/3 · remaining=
                  {lockoutStatus.attemptsRemaining}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setLockoutStatus(lockoutMgr.recordFailure('dev_user@valdevra.dev'))}
                    className="whitespace-nowrap shrink-0 rounded border border-rose-600 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-400"
                  >
                    Record Failed Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      lockoutMgr.reset('dev_user@valdevra.dev');
                      setLockoutStatus(lockoutMgr.getStatus('dev_user@valdevra.dev'));
                    }}
                    className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    Reset Lockout
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleJwtIssue()}
                  className="whitespace-nowrap shrink-0 rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                >
                  Issue JWT (auto jti)
                </button>
                <button
                  type="button"
                  onClick={() => void handleJwtRotate()}
                  className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Rotate Token
                </button>
                <button
                  type="button"
                  onClick={() => void handleJwtRevoke()}
                  className="whitespace-nowrap shrink-0 rounded border border-rose-600 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400"
                >
                  Revoke Token
                </button>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs break-all text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <div>jti: {jwtState.jti}</div>
                <div className="mt-1">{jwtState.status}</div>
              </div>
            </div>
          </div>

          {/* Bounded Tag LRU Cache */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Bounded Tag-Indexed LRU Cache (max 4)
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                {cacheStats.entries}/{cacheStats.maxEntries} · evicted {cacheStats.evictions}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCacheInsertNew()}
                className="whitespace-nowrap shrink-0 rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                Set Tagged Entry
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = tagCache.get('catalog:home', { namespace: 'edge' });
                  syncTagCacheUi(res.hit ? 'Hit edge:catalog:home (promoted to MRU)' : 'Miss on edge:catalog:home');
                }}
                className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Promote catalog:home
              </button>
              <button
                type="button"
                onClick={() => void handleCacheInvalidateCatalog()}
                className="whitespace-nowrap shrink-0 rounded border border-rose-600 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400"
              >
                Invalidate Tag "catalog"
              </button>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              {cacheLog}
            </div>

            <div className="grid grid-cols-1 gap-2 font-mono text-xs tabular-nums sm:grid-cols-3">
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Hits / Misses</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {cacheStats.hits} / {cacheStats.misses}
                </div>
              </div>
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">LRU Evictions</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{cacheStats.evictions}</div>
              </div>
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Tag Invalidations</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{cacheStats.tagInvalidations}</div>
              </div>
            </div>

            <div className="space-y-1.5">
              {cacheKeys.length === 0 ? (
                <div className="rounded border border-slate-200 p-3 text-xs text-slate-500 dark:border-slate-800">
                  Cache empty. Click "Set Tagged Entry" to populate.
                </div>
              ) : (
                cacheKeys.map((entry) => (
                  <div
                    key={entry.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{entry.key}</span>
                    <span className="text-slate-600 dark:text-slate-400">
                      tags: [{entry.tags.join(', ')}]
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'reactivity' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                reactive() Proxy, watch() &amp; nextTick()
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                traces: {traceCount}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 font-mono text-xs sm:grid-cols-3">
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Service</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{reactiveSnapshot.service}</div>
              </div>
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Replicas</div>
                <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {reactiveSnapshot.replicas}
                </div>
              </div>
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Canary</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {reactiveSnapshot.canary ? 'ON' : 'OFF'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleNextTickDemo()}
                className="whitespace-nowrap shrink-0 rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                Mutate Proxy &amp; Await nextTick()
              </button>
              <button
                type="button"
                onClick={() => {
                  reactiveState.service =
                    reactiveState.service === 'edge-gateway' ? 'billing-api' : 'edge-gateway';
                }}
                className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Toggle Service Name
              </button>
              <button
                type="button"
                onClick={handleRunDagScopeCheck}
                className="whitespace-nowrap shrink-0 rounded border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
              >
                Verify Zero-Glitch DAG &amp; Map Scope
              </button>
            </div>

            {dagReport && (
              <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5 font-mono text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                <div>
                  Diamond A-&gt;B/C-&gt;D={dagReport.diamondValue} (computes={dagReport.diamondComputes}, effects={dagReport.effectRuns}, earlyCutoff={dagReport.earlyCutoffSkipped ? 'SKIPPED' : 'ran'})
                </div>
                <div className="mt-0.5">
                  Map[selected]={dagReport.mapKeyValue} · selectorRuns={dagReport.selectorNotifications} · effectScope.disposed={dagReport.scopeDisposed ? 'true' : 'false'}
                </div>
              </div>
            )}

            <div className="rounded border border-slate-200 bg-slate-50 p-2 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              {tickNote}
            </div>

            <ul className="space-y-1 font-mono text-xs text-slate-700 dark:text-slate-300">
              {watchHistory.map((item, idx) => (
                <li
                  key={`${item}-${idx}`}
                  className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-900"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              createAsyncResource() with AbortController Deduplication
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleTriggerRapidSwitch()}
                className="whitespace-nowrap shrink-0 rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                Trigger Rapid 3-Query Switch
              </button>
              <button
                type="button"
                onClick={() => resourceRef.current?.refetch('manual-refresh')}
                className="whitespace-nowrap shrink-0 rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Refetch
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 font-mono text-xs tabular-nums sm:grid-cols-3">
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Status</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{resourceView.status}</div>
              </div>
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Loading</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {resourceView.loading ? 'true' : 'false'}
                </div>
              </div>
              <div className="min-w-0 rounded border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="text-slate-500">Aborted Stale</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{resourceView.abortCount}</div>
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-3 font-mono text-xs break-all text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Latest Resolved Payload: {resourceView.data}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}





