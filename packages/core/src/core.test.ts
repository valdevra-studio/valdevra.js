import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEncryptedSecretStore,
  createIntegrationRegistry,
  defineIntegration,
  isSecretRef,
  maskSecretValue,
  secretRef,
  STANDARD_INTEGRATION_MANIFESTS,
} from './integrations.ts';
import {
  adaptLogger,
  adaptRedisLikeCache,
  adaptSchema,
  analyzeValdevraSource,
  auditAccessibilityHtml,
  auditSecurityConfig,
  auditSeoMetadata,
  batch,
  buildAssetManifest,
  buildCacheKey,
  buildCspHeader,
  buildJsonLdScript,
  buildResponsiveSrcSet,
  buildSourceMapV3,
  buildZipArchive,
  checkCacheHealth,
  compileCssModule,
  compileValdevraDualTarget,
  compileValdevraProject,
  compileValdevraSource,
  computeContrastRatio,
  computeVirtualWindow,
  computed,
  createAuditLog,
  createAsyncResource,
  createCacheHealthProbe,
  createCacheRegistry,
  createCapabilityRegistry,
  createCompilerCache,
  createComponentContext,
  createContainer,
  createContextKey,
  createDistributedCache,
  createEnvSecretProvider,
  createForm,
  createHealthRegistry,
  createI18n,
  createIncrementalCompiler,
  createLiveReloadScript,
  createMemoryCacheAdapter,
  createMemorySecretProvider,
  createMetricsRegistry,
  createRef,
  createRenderHost,
  createRenderScheduler,
  createRequestCache,
  createRovingTabindex,
  createSafeFetch,
  createScopeId,
  createScopedStateManager,
  createSecretManager,
  createSelector,
  createStore,
  createTagCache,
  createTieredCache,
  createToken,
  createTraceparent,
  createTracer,
  createValdevraApp,
  defineCapability,
  defineCompilerPlugin,
  defineComponent,
  defineExtensionPoint,
  definePlugin,
  detectCircularModuleDependencies,
  detectLocaleFromRequest,
  detectRuntimeEnvironment,
  Dynamic,
  effect,
  effectScope,
  errorBoundary,
  ErrorBoundary,
  estimateCacheEntryBytes,
  extractCriticalCss,
  For,
  formatAriaLiveRegion,
  formatFormPath,
  formatTracestate,
  Fragment,
  generateConfigSource,
  generateCspNonce,
  generateProjectFiles,
  generateRobotsTxt,
  generateSitemapXml,
  getCurrentScope,
  getFormPathValue,
  getLocaleDirection,
  h,
  healthMiddleware,
  hydrateIslands,
  hydrateView,
  inferAssetMimeType,
  injectLiveReloadHtml,
  inspectRenderTree,
  isProxy,
  isReactive,
  isReadonly,
  isRtlLocale,
  isShallow,
  lazyComponent,
  localizePath,
  markRaw,
  MATHML_NAMESPACE,
  memoComponent,
  mergePageMetadata,
  minifyCss,
  mountView,
  nextTick,
  normalizeChildren,
  normalizeLocale,
  onCleanup,
  onErrorCaptured,
  onMount,
  onReactiveTrace,
  onScopeDispose,
  orderStyleLayers,
  parseAcceptLanguageHeader,
  parseFormPath,
  parseTraceparent,
  parseTraceparentDetailed,
  parseTracestate,
  Portal,
  provideContext,
  reactive,
  readonly,
  renderAssetPreloadTags,
  renderSeoHeadTags,
  renderValdevraPage,
  renderViewToStream,
  renderViewToString,
  resolveAssetUrl,
  resolveElementNamespace,
  resolveSafePath,
  sanitizeFilename,
  sanitizeHtmlSubset,
  satisfiesSemver,
  scopeCss,
  setFormPathValue,
  shallowEqualProps,
  shallowReactive,
  shallowReadonly,
  Show,
  signal,
  Slot,
  stripLocalePrefix,
  Suspense,
  SVG_NAMESPACE,
  toRaw,
  tracingMiddleware,
  untrack,
  useComponentContext,
  useId,
  useSlots,
  v,
  ValdevraCapabilityError,
  ValdevraDIError,
  ValdevraSecretError,
  ValdevraSecurityError,
  ValdevraSignalError,
  ValdevraViewError,
  validateFormFiles,
  validateOutboundUrl,
  validateUploadFile,
  VALDEVRA_SDK_VERSION,
  VwfLifecycleError,
  watch,
  watchEffect,
  writableComputed,
  type ComputedSignal,
  type DomDocumentAdapter,
  type DomElementLike,
  type DomTextLike,
  type HydrationMismatchInfo,
  type MountStats,
} from './index.ts';
import { createMemorySecretProvider as createAdapterMemorySecretProvider } from './adapters.ts';
import {
  auditEnvParity,
  createConfigStore,
  defineConfig,
  defineConfigSchema,
  defineEnv,
  detectAppEnvironment,
  diffConfig,
  interpolateEnv,
  isDevelopmentEnv,
  isProductionEnv,
  isSensitiveEnvKey,
  isStagingEnv,
  isTestEnv,
  loadEnvHierarchy,
  mergeConfigLayers,
  parseDotEnv,
  parseDotEnvDetailed,
  pickClientEnv,
  redactEnvValues,
  resolveEnvFilesForMode,
  ValdevraConfigError,
  ValdevraEnvError,
} from './config.ts';
import {
  bindBrowserRouter,
  buildHref,
  createRemoteRouteClient,
  createRouteRequestHandler,
  createRouter,
  defineTypedRoute,
  flattenSearchParams,
  generateRouteManifest,
  isSafeRedirectTarget,
  normalizeBasePath,
  parseSearchParams,
  resolveRouteHref,
  serializeSearchParams,
  stripBasePath,
  withBasePath,
  type BrowserElementLike,
  type BrowserMouseEventLike,
  type BrowserWindowLike,
  type ExtractRouteParams,
} from './router.ts';
import {
  adaptTestSuite,
  createFakeClock,
  createSnapshotStore,
  createSpy,
  createTestDom,
  createTestFixture,
  createTestSuite,
  deepEqual,
  expect,
  formatTestReport,
  renderTestView,
  runTestSuites,
  spyOn,
} from './testing.ts';
import {
  consumeDeferredStream,
  createActionClient,
  createActionCsrfManager,
  createActionHandler,
  createActionRef,
  createActionRegistry,
  createDataClient,
  createDataLoaderHandler,
  deferData,
  defineAction,
  defineDataLoader,
  deserializeWireData,
  isDeferredDataEnvelope,
  loadParallel,
  loadSequential,
  serializeWireData,
  serializeWireDataForHtml,
  streamDeferredData,
  ValdevraDataError,
} from './data.ts';
import {
  canonicalizeFormPath,
  createMemoryFormDraftStorage,
  parseFormData,
  type FormControlElementLike,
  type FormDomElementLike,
} from './form.ts';
import {
  buildAssetManifestAsync,
  computeSriSha256,
  createStyleRegistry,
  defineCssPlugin,
  defineDesignTokens,
  processCss,
  renderFontFaceCss,
  renderResponsivePicture,
} from './styles.ts';
import {
  buildHreflangAlternates,
  serializeLocaleCookie,
} from './i18n.ts';
import {
  createArticleJsonLd,
  createBreadcrumbJsonLd,
  createFocusTrap,
  createOrganizationJsonLd,
  createProductJsonLd,
  generateSitemapIndexXml,
  normalizeCanonicalUrl,
} from './seo.ts';
import {
  buildSecurityHeaders,
  constantTimeEqual,
  createCsrfTokenManager,
  createRateLimiter,
  createRequestSigner,
  detectMimeFromMagicBytes as detectSecurityMime,
  safeJsonParse,
  sanitizeObjectKeys,
  sanitizeUrl,
  validateOutboundUrlAsync,
} from './security.ts';
import {
  Accordion,
  Alert,
  auditRenderTreeA11y,
  Breadcrumb,
  Checkbox,
  Combobox,
  computePaginationRange,
  createRenderDiagnosticsSession,
  createRenderer,
  createToastStore,
  DataTable,
  type DataTableSortState,
  dedupeRenderResources,
  defineCustomElement,
  Dialog,
  Drawer,
  DropdownMenu,
  filterComboboxOptions,
  isValidCustomElementTag,
  LiveRegion,
  Pagination,
  ProgressBar,
  RadioGroup,
  renderResourceHintTags,
  resolveNextEnabledIndex,
  runViewTransition,
  Select,
  Skeleton,
  Switch,
  Tabs,
  ToastRegion,
  Tooltip,
  VirtualList,
  VisuallyHidden,
} from './view.ts';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Banner,
  Card,
  Checklist,
  clampBarPercent,
  clampNumberInputValue,
  clampRatingValue,
  clampSliderValue,
  clampSplitRatio,
  CodeBlock,
  Collapsible,
  ColorSwatchPicker,
  CommandList,
  computeAvatarInitials,
  computeChecklistProgress,
  computeProgressRingMetrics,
  computeSparklineGeometry,
  CopyButton,
  DescriptionList,
  EmptyState,
  FileDropzone,
  FilterChips,
  filterCommandItems,
  findDuplicateKeys,
  flattenVisibleTreeNodes,
  InlineAlert,
  JsonViewer,
  Kbd,
  KeyValueEditor,
  MeterBar,
  MultiSelect,
  normalizePinCode,
  normalizeTag,
  NumberInput,
  PasswordInput,
  PinInput,
  Popover,
  ProgressRing,
  Rating,
  safeFormatJson,
  scorePasswordStrength,
  SearchField,
  SegmentedControl,
  Separator,
  Slider,
  Sparkline,
  SplitPane,
  StatCard,
  StatusDot,
  Stepper,
  TagInput,
  Textarea,
  Timeline,
  toggleMultiSelectValue,
  ToggleButton,
  TreeView,
  validateDroppedFiles,
} from './ui.ts';

test('@valdevra/core workspace package: Pro SDK, signals, validator, DI, telemetry & adapters', async () => {
  assert.equal(satisfiesSemver('^1.0.0', VALDEVRA_SDK_VERSION), true);
  assert.equal(satisfiesSemver('^2.0.0', VALDEVRA_SDK_VERSION), false);

  const customLogs: string[] = [];
  const logger = adaptLogger(
    {
      level: 'info',
      debug: (_o: Record<string, unknown> | string, m?: string) => customLogs.push(String(m ?? '')),
      info: (_o: Record<string, unknown> | string, m?: string) => customLogs.push(String(m ?? '')),
      warn: (_o: Record<string, unknown> | string, m?: string) => customLogs.push(String(m ?? '')),
      error: (_o: Record<string, unknown> | string, m?: string) => customLogs.push(String(m ?? '')),
    },
    { style: 'pino' }
  );
  const cache = createMemoryCacheAdapter();
  const app = createValdevraApp({
    config: { appName: 'pkg-core-smoke' },
    logger,
    cache,
    allowedPluginPermissions: ['telemetry:read'],
  });

  const HooksPoint = defineExtensionPoint<{ hook: string }>('core:hooks', 'Lifecycle hook contributions');
  app.registerExtensionPoint(HooksPoint);

  const CfgToken = createToken<{ region: string }>('Cfg');
  app.registerModule({
    id: 'core-module',
    version: '1.0.0',
    sdkVersion: '^1.0.0',
    onInit: (ctx) => {
      ctx.container.registerValue(CfgToken, { region: 'eu-west-2' });
      ctx.logger.info('module-init', { module: 'core-module' });
    },
  });

  app.registerHealthCheck('core-ready', () => ({ ok: true, detail: 'nominal' }));

  app.registerPlugin(
    definePlugin({
      id: 'telemetry-ext',
      name: 'Telemetry Extension',
      version: '1.0.0',
      sdkVersion: '^1.0.0',
      permissions: ['telemetry:read'],
      setup(ctx) {
        ctx.assertPermission('telemetry:read');
        ctx.contribute(HooksPoint, { hook: 'trace-span' });
        ctx.registerCapability('telemetry:hooks', { version: '1.0.0', provider: ctx.pluginId });
      },
    })
  );

  const diag = await app.start();
  assert.equal(diag.phase, 'ready');
  assert.equal(diag.sdkVersion, VALDEVRA_SDK_VERSION);
  assert.equal(app.getExtensions(HooksPoint).length, 1);
  assert.equal(app.hasCapability('telemetry:hooks'), true);
  const health = await app.checkHealth();
  assert.equal(health.status, 'healthy');
  assert.equal(app.container.resolve(CfgToken).region, 'eu-west-2');
  assert.deepEqual(customLogs, ['module-init']);
  await app.cache.set('k1', 'v1', 30);
  assert.equal(await app.cache.get('k1'), 'v1');

  let disposedScope = false;
  await app.runInRequestScope({ requestId: 'req_core_1' }, (scope) => {
    scope.registerResource({ id: 'res-1', dispose: () => { disposedScope = true; } });
  });
  assert.equal(disposedScope, true);

  const schema = v.object({ name: v.string().trim().min(2) });
  const stdVal = schema['~standard'].validate({ name: '  VWF  ' });
  assert.equal('issues' in stdVal, false);
  const adapted = adaptSchema(v.string().trim().min(2));
  const adaptedRes = await adapted.safeParseAsync('  ok  ');
  assert.equal(adaptedRes.success, true);

  const a = signal(2);
  const b = signal(5);
  const sum = computed(() => a.get() + b.get());
  batch(() => {
    a.set(10);
    b.set(20);
  });
  assert.equal(sum.get(), 30);

  const parsed = schema.safeParse({ name: '  VWF  ' });
  assert.equal(parsed.success, true);

  const di = createContainer().registerValue(CfgToken, { region: 'us-east-1' });
  assert.equal(di.resolve(CfgToken).region, 'us-east-1');
  assert.equal(di.tryResolve(createToken<string>('OptionalMissing')), undefined);
  assert.equal(di.validateGraph().length, 1);

  const tracer = createTracer({ service: 'pkg-core' });
  const metrics = createMetricsRegistry();
  const tr = tracer.startTrace('GET /health');
  metrics.observeLatency('GET /health', 4.2);
  tr.end('ok');
  assert.equal(tracer.getTraces().length, 1);
  assert.equal(metrics.getHistogram('GET /health').count, 1);
  assert.ok(metrics.toPrometheusText().includes('valdevra_http_request_duration_ms'));

  await app.stop();
});

test('@valdevra/core Pro SDK v2 guarantees: Symbol DI tokens, scoped asyncDispose, concurrent start/stop & schema composition', async () => {
  // Distinct tokens sharing display name do not false-positive circular detection
  const RepoA = createToken<{ tag: string }>('Repo');
  const RepoB = createToken<{ tag: string; inner: string }>('Repo');
  let scopedClosed = false;
  const ScopedAsync = createToken<{ ok: boolean }>('ScopedAsync');

  const app = createValdevraApp({ config: { appName: 'pro-core-v2' } });
  app.container
    .register(RepoA, () => ({ tag: 'A' }))
    .register(RepoB, (a: { tag: string }) => ({ tag: 'B', inner: a.tag }), {
      dependencies: [RepoA],
    })
    .register(
      ScopedAsync,
      () => ({
        ok: true,
        async [Symbol.asyncDispose]() {
          scopedClosed = true;
        },
      }),
      { lifetime: 'scoped' }
    );

  assert.equal(app.container.resolve(RepoB).inner, 'A');

  app.registerHealthCheck('temp', () => true);
  assert.equal(app.unregisterHealthCheck('temp'), true);

  // Coalesced concurrent start() runs initialization once
  let initCalls = 0;
  app.registerModule({
    id: 'concurrent-mod',
    version: '1.0.0',
    onInit: async () => {
      initCalls += 1;
      await new Promise((r) => setTimeout(r, 10));
    },
  });
  const [d1, d2] = await Promise.all([app.start(), app.start()]);
  assert.equal(d1.phase, 'ready');
  assert.equal(d2.phase, 'ready');
  assert.equal(initCalls, 1);

  const expectedRuntime = typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined' ? 'bun' : 'node';
  assert.equal(detectRuntimeEnvironment(), expectedRuntime);
  assert.equal(app.context.runtime, expectedRuntime);
  const TenantKey = createContextKey<{ id: string; tier: 'free' | 'pro' }>('tenant', {
    id: 'default',
    tier: 'free',
  });

  await app.runInRequestScope({ requestId: 'req_sym' }, (scope) => {
    assert.equal(scope.container.resolve(ScopedAsync).ok, true);
    assert.equal(scope.get(TenantKey)?.tier, 'free');
    scope.set(TenantKey, { id: 't_1', tier: 'pro' });
    assert.equal(scope.get(TenantKey)?.id, 't_1');
  });
  assert.equal(scopedClosed, true);
  assert.equal(app.container.unregister(RepoB), true);

  // Validator: coerce, date, refine, pick, omit, extend
  const QuerySchema = v.object({
    limit: v.coerce.number().int().min(1).max(100),
    active: v.coerce.boolean(),
    tag: v.coerce.string().trim(),
    since: v.date(),
  });
  const qOk = QuerySchema.safeParse({
    limit: '25',
    active: 'true',
    tag: 404,
    since: '2026-06-01T00:00:00.000Z',
  });
  assert.equal(qOk.success, true);
  if (qOk.success) {
    assert.equal(qOk.data.limit, 25);
    assert.equal(qOk.data.active, true);
    assert.equal(qOk.data.tag, '404');
    assert.equal(qOk.data.since instanceof Date, true);
  }
  assert.equal(v.coerce.number().safeParse('').success, false);
  assert.equal(v.coerce.boolean().safeParse('maybe').success, false);

  const Entity = v.object({ id: v.string(), min: v.number(), max: v.number() });
  const CreateDto = Entity.omit(['id']).extend({ label: v.string().min(2) }).refine(
    (x) => x.min <= x.max,
    'min must be <= max'
  );
  assert.equal(CreateDto.safeParse({ min: 10, max: 5, label: 'ok' }).success, false);
  assert.equal(CreateDto.safeParse({ min: 1, max: 5, label: 'ok' }).success, true);
  const Picked = Entity.pick(['id']);
  assert.deepEqual(Picked.toJsonSchema().required, ['id']);

  await Promise.all([app.stop(), app.stop()]);
  assert.equal(app.getPhase(), 'stopped');
});

test('@valdevra/core scoped state manager & plugin/hook priority ordering', async () => {
  const scopedState = createScopedStateManager({ maxHistory: 20 });

  scopedState.set('app', 'global', 'maintenance', false);
  scopedState.set('user', 'u_1', 'theme', { mode: 'dark' });
  scopedState.set('user', 'u_2', 'theme', { mode: 'light' });
  scopedState.set('session', 's_1', 'cursor', 42);
  scopedState.set('request', 'r_1', 'trace', 't_1');
  scopedState.set('temp', 'r_1', 'ephemeral', 'expires-soon', 0.01);

  assert.equal(scopedState.get<boolean>('app', 'global', 'maintenance'), false);
  assert.deepEqual(scopedState.get<{ mode: string }>('user', 'u_1', 'theme'), { mode: 'dark' });
  assert.deepEqual(scopedState.get<{ mode: string }>('user', 'u_2', 'theme'), { mode: 'light' });

  // Verify structuredClone isolation (mutating returned object does not mutate stored copy)
  const themeCopy = scopedState.get<{ mode: string }>('user', 'u_1', 'theme')!;
  themeCopy.mode = 'mutated';
  assert.deepEqual(scopedState.get<{ mode: string }>('user', 'u_1', 'theme'), { mode: 'dark' });

  // Verify TTL expiration on temp scope
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(scopedState.get('temp', 'r_1', 'ephemeral'), undefined);

  assert.deepEqual(scopedState.snapshotScope('session', 's_1'), { cursor: 42 });
  assert.equal(scopedState.delete('request', 'r_1', 'trace'), true);
  assert.equal(scopedState.clearScope('user', 'u_1'), 1);
  assert.equal(scopedState.get('user', 'u_1', 'theme'), undefined);
  assert.ok(scopedState.getHistory().length >= 6);

  // Plugin priority & onHook priority ordering
  const order: string[] = [];
  const hookOrder: string[] = [];
  const pApp = createValdevraApp({ config: { appName: 'priority-test' } });

  pApp.registerPlugin(
    definePlugin({
      id: 'low-priority',
      name: 'Low',
      version: '1.0.0',
      priority: 1,
      setup: () => {
        order.push('low');
      },
    })
  );
  pApp.registerPlugin(
    definePlugin({
      id: 'high-priority',
      name: 'High',
      version: '1.0.0',
      priority: 100,
      setup: () => {
        order.push('high');
      },
    })
  );
  pApp.registerPlugin(
    definePlugin({
      id: 'dependent-high',
      name: 'Dependent High',
      version: '1.0.0',
      priority: 999,
      requires: ['low-priority'],
      setup: () => {
        order.push('dependent');
      },
    })
  );

  pApp.onHook('beforeInit', () => {
    hookOrder.push('hook-low');
  }, { priority: 5 });
  pApp.onHook('beforeInit', () => {
    hookOrder.push('hook-high');
  }, { priority: 50 });

  await pApp.start();
  assert.deepEqual(order, ['high', 'low', 'dependent']);
  assert.deepEqual(hookOrder, ['hook-high', 'hook-low']);
  await pApp.stop();
});

test('@valdevra/core governance: tamper-evident audit log, secret providers & redaction, and typed capability registry', async () => {
  // 1. Audit log chaining and tamper detection
  const auditLog = createAuditLog({ maxEvents: 50 });
  const ev1 = auditLog.record({
    category: 'runtime',
    action: 'kernel:boot',
    outcome: 'allowed',
    actorId: 'system',
    resource: 'app',
  });
  const ev2 = auditLog.record({
    category: 'capability',
    action: 'capability:invoke',
    outcome: 'allowed',
    actorId: 'alice',
    resource: 'math:add',
    metadata: { ms: 2 },
  });
  assert.equal(ev1.seq, 1);
  assert.equal(ev2.previousHash, ev1.hash);
  assert.deepEqual(auditLog.verifyIntegrity(), { valid: true, checkedCount: 2 });
  assert.equal(auditLog.query({ actorId: 'alice' }).length, 1);

  // Tampering a queried copy does not corrupt internal chain
  const copy = auditLog.query();
  copy[0].action = 'tampered';
  assert.equal(auditLog.verifyIntegrity().valid, true);

  // 2. Secret providers, TTL cache, redaction & fail-closed requireSecret
  const memSecrets = createAdapterMemorySecretProvider({ API_SECRET: 'super-secret-xyz' });
  const envSecrets = createEnvSecretProvider({
    prefix: 'VWF_',
    envSource: { VWF_DB_PASS: 'pg-secret-999' },
  });
  const secrets = createSecretManager({
    providers: [memSecrets, envSecrets],
    defaultTtlSeconds: 60,
    auditLog,
  });

  const envWrap = await secrets.requireSecret('DB_PASS', { actorId: 'worker-1' });
  assert.equal(envWrap.provider, 'env:VWF_');
  assert.equal(envWrap.reveal(), 'pg-secret-999');
  assert.equal(String(envWrap), '[REDACTED]');
  assert.equal(JSON.stringify(envWrap), '"[REDACTED]"');

  const apiWrap = await secrets.resolveSecret('API_SECRET', { actorId: 'worker-1' });
  assert.equal(apiWrap?.reveal(), 'super-secret-xyz');
  assert.equal(
    secrets.redactText('Error connecting with super-secret-xyz and pg-secret-999'),
    'Error connecting with [REDACTED] and [REDACTED]'
  );

  await assert.rejects(
    () => secrets.requireSecret('MISSING_KEY'),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'SECRET_NOT_FOUND'
  );

  // 3. Typed capability registry: IO schemas, progress, permissions, quotas, cancel/timeout & cleanup
  let cleanedCount = 0;
  const registry = createCapabilityRegistry({ auditLog, maxConcurrentTotal: 3 });

  registry.register(
    defineCapability({
      id: 'math:add',
      description: 'Add two numbers with progress notifications',
      requiredPermissions: ['math:exec'],
      inputSchema: v.object({ a: v.number(), b: v.number() }),
      outputSchema: v.object({ sum: v.number() }),
      cleanup: () => {
        cleanedCount += 1;
      },
      execute: (input, ctx) => {
        ctx.assertPermission('math:exec');
        ctx.reportProgress(50, 'Adding inputs');
        ctx.reportProgress(100, 'Done');
        return { sum: input.a + input.b };
      },
    })
  );

  assert.equal(registry.list('math').length, 1);

  const progressSteps: number[] = [];
  const res = await registry.invoke(
    'math:add',
    { a: 19, b: 23 },
    {
      actorId: 'user-1',
      grantedPermissions: ['math:exec'],
      onProgress: (ev) => progressSteps.push(ev.percent),
    }
  );
  assert.deepEqual(res.output, { sum: 42 });
  assert.deepEqual(progressSteps, [50, 100]);
  assert.equal(cleanedCount, 1);

  // Missing permission fails closed
  await assert.rejects(
    () => registry.invoke('math:add', { a: 1, b: 2 }, { grantedPermissions: [] }),
    (err: unknown) => err instanceof ValdevraCapabilityError && err.code === 'PERMISSION_DENIED'
  );

  // Invalid input rejects cleanly
  await assert.rejects(
    () =>
      registry.invoke(
        'math:add',
        { a: 'bad' as unknown as number, b: 2 },
        { grantedPermissions: ['math:exec'] }
      ),
    (err: unknown) => err instanceof ValdevraCapabilityError && err.code === 'INVALID_INPUT'
  );

  // Per-capability maxConcurrent quota enforcement & timeout + cleanup
  let slowCleaned = false;
  registry.register(
    defineCapability({
      id: 'io:slow',
      maxConcurrent: 1,
      timeoutMs: 30,
      cleanup: () => {
        slowCleaned = true;
      },
      execute: async () => {
        await new Promise((r) => setTimeout(r, 120));
        return { ok: true };
      },
    })
  );

  const slowPromise = registry.invoke('io:slow', {});
  await assert.rejects(
    () => registry.invoke('io:slow', {}),
    (err: unknown) => err instanceof ValdevraCapabilityError && err.code === 'QUOTA_EXCEEDED'
  );
  await assert.rejects(
    () => slowPromise,
    (err: unknown) => err instanceof ValdevraCapabilityError && err.code === 'CAPABILITY_TIMEOUT'
  );
  assert.equal(slowCleaned, true);

  // AbortSignal cancellation
  const ac = new AbortController();
  const cancelCap = defineCapability({
    id: 'io:cancellable',
    execute: async () => {
      await new Promise((r) => setTimeout(r, 200));
      return { ok: true };
    },
  });
  registry.register(cancelCap);
  const cancelPromise = registry.invoke('io:cancellable', {}, { signal: ac.signal });
  setTimeout(() => ac.abort(), 15);
  await assert.rejects(
    () => cancelPromise,
    (err: unknown) => err instanceof ValdevraCapabilityError && err.code === 'CAPABILITY_CANCELLED'
  );

  assert.equal(auditLog.verifyIntegrity().valid, true);
});

function createMockDom() {
  type MockNode = MockElement | MockText;
  class MockText implements DomTextLike {
    nodeType: number;
    data: string;
    parentNode: MockElement | null = null;
    constructor(data: string, nodeType = 3) {
      this.data = data;
      this.nodeType = nodeType;
    }
    remove() {
      this.parentNode?.removeChild(this);
    }
  }
  class MockElement implements DomElementLike {
    nodeType = 1;
    tagName: string;
    childNodes: MockNode[] = [];
    attributes = new Map<string, string>();
    listeners = new Map<string, Array<(ev: unknown) => void>>();
    parentNode: MockElement | null = null;
    innerHTML = '';
    value = '';
    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
    }
    get children(): MockElement[] {
      return this.childNodes.filter((n): n is MockElement => n instanceof MockElement);
    }
    get textContent(): string {
      return this.childNodes
        .map((n) => (n instanceof MockText ? (n.nodeType === 3 ? n.data : '') : n.textContent))
        .join('');
    }
    set textContent(val: string) {
      for (const child of this.childNodes) child.parentNode = null;
      this.childNodes = [];
      if (val) {
        this.appendChild(new MockText(val));
      }
    }
    setAttribute(name: string, value: string) {
      this.attributes.set(name, value);
    }
    removeAttribute(name: string) {
      this.attributes.delete(name);
    }
    getAttribute(name: string): string | null {
      return this.attributes.get(name) ?? null;
    }
    appendChild<T extends DomElementLike | DomTextLike>(node: T): T {
      const mNode = node as unknown as MockNode;
      if (mNode.parentNode) mNode.parentNode.removeChild(mNode);
      mNode.parentNode = this;
      this.childNodes.push(mNode);
      return node;
    }
    insertBefore<T extends DomElementLike | DomTextLike>(
      node: T,
      ref: DomElementLike | DomTextLike | null
    ): T {
      const mNode = node as unknown as MockNode;
      if (mNode.parentNode) mNode.parentNode.removeChild(mNode);
      const idx = ref ? this.childNodes.indexOf(ref as unknown as MockNode) : -1;
      mNode.parentNode = this;
      if (idx >= 0) {
        this.childNodes.splice(idx, 0, mNode);
      } else {
        this.childNodes.push(mNode);
      }
      return node;
    }
    removeChild(node: DomElementLike | DomTextLike) {
      const idx = this.childNodes.indexOf(node as unknown as MockNode);
      if (idx >= 0) {
        this.childNodes.splice(idx, 1);
        (node as unknown as MockNode).parentNode = null;
      }
    }
    addEventListener(type: string, listener: (ev: unknown) => void) {
      const list = this.listeners.get(type) ?? [];
      list.push(listener);
      this.listeners.set(type, list);
    }
    removeEventListener(type: string, listener: (ev: unknown) => void) {
      const list = this.listeners.get(type) ?? [];
      this.listeners.set(
        type,
        list.filter((fn) => fn !== listener)
      );
    }
    dispatch(type: string, ev: unknown = {}) {
      for (const fn of this.listeners.get(type) ?? []) {
        fn(ev);
      }
    }
    querySelectorAll(selector: string): MockElement[] {
      const out: MockElement[] = [];
      const attrMatch = selector.match(/^\[([^\]]+)\]$/);
      const visit = (el: MockElement) => {
        for (const child of el.children) {
          if (attrMatch && child.attributes.has(attrMatch[1])) {
            out.push(child);
          }
          visit(child);
        }
      };
      visit(this);
      return out;
    }
  }

  const adapter: DomDocumentAdapter = {
    createElement: (tag) => new MockElement(tag),
    createTextNode: (text) => new MockText(text, 3),
    createComment: (data) => new MockText(data, 8),
  };

  return { MockElement, adapter };
}

test('@valdevra/core Phase 13: Independent Component System & Rendering Engine', async () => {
  // 1. defineComponent defaults, prop validation, Fragment & ref
  const Badge = defineComponent<{ label: string; tone?: string }>(
    (props) => h('span', { className: `badge-${props.tone}` }, props.label),
    {
      name: 'StatusBadge',
      defaultProps: { tone: 'emerald' },
      propsSchema: v.object({ label: v.string().min(2), tone: v.string() }),
      island: true,
    }
  );
  const badgeRes = renderViewToString(h(Badge, { label: 'Edge <Online>' }));
  assert.ok(badgeRes.html.includes('class="badge-emerald"'));
  assert.ok(badgeRes.html.includes('Edge &lt;Online&gt;'));
  assert.ok(badgeRes.html.includes('data-vwf-island="StatusBadge"'));
  assert.equal(badgeRes.islands.length, 1);
  assert.equal(badgeRes.islands[0].props.tone, 'emerald');

  assert.throws(
    () => renderViewToString(h(Badge, { label: 'x' })),
    (err: unknown) => err instanceof ValdevraViewError && err.code === 'INVALID_COMPONENT_PROPS'
  );

  // 2. Context, Show, For, Dynamic, ErrorBoundary & void HTML5 tags
  const ThemeCtx = createComponentContext({ palette: 'slate' }, 'ThemeCtx');
  const Consumer = defineComponent(() => {
    const theme = useComponentContext(ThemeCtx);
    return h('em', null, theme.palette);
  });
  const ProviderDemo = defineComponent(() => {
    provideContext(ThemeCtx, { palette: 'cobalt' });
    return h(
      Fragment,
      null,
      h('img', { src: '/logo.png', alt: 'Valdevra "Pro"' }),
      h(Show, {
        when: true,
        children: h(Consumer, null),
      }),
      h(For<string>, {
        each: ['a', 'b'],
        keyFn: (item) => item,
        children: (item) => h('li', null, item),
      }),
      h(Dynamic, { component: 'strong', children: 'DynTag' }),
      h(ErrorBoundary, {
        fallback: (err) => h('p', { className: 'recovered' }, `Caught: ${err.message}`),
        children: () => {
          throw new Error('boom-ssr');
        },
      })
    );
  });
  const complexSsr = renderViewToString(h(ProviderDemo, null));
  assert.ok(complexSsr.html.includes('<img src="/logo.png" alt="Valdevra &quot;Pro&quot;">'));
  assert.equal(complexSsr.html.includes('</img>'), false);
  assert.ok(complexSsr.html.includes('<em>cobalt</em>'));
  assert.ok(complexSsr.html.includes('<li>a</li><li>b</li>'));
  assert.ok(complexSsr.html.includes('<strong>DynTag</strong>'));
  assert.ok(complexSsr.html.includes('Caught: boom-ssr'));
  assert.equal(complexSsr.errorCount, 1);

  // 3. renderValdevraPage escaping + streaming <template> progressive Suspense swap with lazyComponent
  const pageHtml = renderValdevraPage({
    title: 'Native <View>',
    body: h('main', null, h(Badge, { label: 'Ready' })),
    state: { xss: '</script>' },
  });
  assert.ok(pageHtml.includes('<title>Native &lt;View&gt;</title>'));
  assert.ok(pageHtml.includes('\\u003c/script\\u003e'));

  const LazyPanel = lazyComponent<{ status: string }>(
    async () => {
      await new Promise((r) => setTimeout(r, 10));
      return defineComponent((props) => h('section', null, `Lazy:${props.status}`), { name: 'LazyPanel' });
    },
    { name: 'LazyPanel' }
  );
  const stream = renderViewToStream(
    h(Suspense, {
      fallback: h('span', null, 'Loading...'),
      children: h(LazyPanel, { status: 'Nominal' }),
    })
  );
  const reader = stream.getReader();
  let streamed = '';
  const dec = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    streamed += dec.decode(value, { stream: true });
  }
  assert.ok(streamed.includes('Loading...'));
  assert.ok(streamed.includes('<template id="vwf-t-1"><section>Lazy:Nominal</section></template>'));

  // 4. Fine-grained O(1) DOM mountView, attribute signal, onMount/onCleanup, ref & hydrateIslands
  const { MockElement, adapter } = createMockDom();
  const rootEl = new MockElement('div');
  const count = signal(1);
  const active = signal(false);
  const btnRef = createRef<DomElementLike>();
  let mounted = 0;
  let cleaned = 0;

  const CounterView = defineComponent(() => {
    onMount(() => {
      mounted += 1;
      return () => {
        cleaned += 1;
      };
    });
    onCleanup(() => {
      cleaned += 1;
    });
    return h(
      'div',
      null,
      h('p', null, () => `Count:${count.get()}`),
      h(
        'button',
        {
          ref: btnRef,
          'data-active': () => (active.get() ? 'yes' : 'no'),
          onClick: () => {
            count.set((n) => n + 1);
            active.set((a) => !a);
          },
        },
        'Bump'
      )
    );
  });

  const handle = mountView(rootEl, h(CounterView, null), { document: adapter });
  assert.equal(mounted, 1);
  assert.ok(btnRef.current !== null);
  assert.equal(btnRef.current?.getAttribute?.('data-active'), 'no');
  assert.ok(rootEl.textContent.includes('Count:1'));

  const nodesBefore = handle.getStats().nodesCreated;
  (btnRef.current as InstanceType<typeof MockElement>).dispatch('click');
  assert.ok(rootEl.textContent.includes('Count:2'));
  assert.equal(btnRef.current?.getAttribute?.('data-active'), 'yes');
  // O(1) surgical mutation creates zero extra DOM nodes for text/attr updates
  assert.equal(handle.getStats().nodesCreated, nodesBefore);
  assert.ok(handle.getStats().reactiveUpdates >= 2);

  handle.unmount();
  assert.equal(cleaned, 2);
  assert.equal(btnRef.current, null);

  // hydrateIslands mounts onto serialized [data-vwf-island] placeholders
  const ssrHost = new MockElement('div');
  const islandSlot = new MockElement('div');
  islandSlot.setAttribute('data-vwf-island', 'StatusBadge');
  islandSlot.setAttribute('data-vwf-props', JSON.stringify({ label: 'Hydrated', tone: 'blue' }));
  ssrHost.appendChild(islandSlot);

  const hydratedHandles = hydrateIslands(ssrHost, { StatusBadge: Badge }, { document: adapter });
  assert.equal(hydratedHandles.length, 1);
  assert.ok(islandSlot.textContent.includes('Hydrated'));
  assert.equal(islandSlot.children[0].getAttribute('class'), 'badge-blue');
  hydratedHandles[0].unmount();
});

test('@valdevra/core Phase 15A: Reactive Form Engine (schema, cross-field, async AbortController, arrays, files & ARIA)', async () => {
  // Path helpers & prototype pollution defense
  assert.deepEqual(parseFormPath('team[0].email'), ['team', 0, 'email']);
  assert.equal(formatFormPath(['team', 0, 'email']), 'team[0].email');
  assert.throws(() => setFormPathValue({}, '__proto__.polluted', true), /unsafe/i);
  assert.equal(getFormPathValue({ nested: { list: ['ok'] } }, 'nested.list[0]'), 'ok');

  const asyncCalls: string[] = [];
  const abortedInputs: string[] = [];

  const FormSchema = v.object({
    username: v.string().trim().min(3),
    password: v.string().min(6),
    confirmPassword: v.string().min(6),
  });

  const routerCalls: Array<{ path: string; body: unknown }> = [];
  const mockRouter = {
    async submitAction<T = unknown>(actionPath: string, body?: unknown) {
      routerCalls.push({ path: actionPath, body });
      return {
        ok: true,
        path: actionPath,
        data: { saved: body } as T,
      };
    },
  };

  const form = createForm<{
    username: string;
    password: string;
    confirmPassword: string;
    team: Array<{ email: string }>;
  }>({
    id: 'signup-test',
    action: '/signup',
    method: 'POST',
    schema: FormSchema,
    router: mockRouter,
    initialValues: {
      username: 'ada',
      password: 'secret123',
      confirmPassword: 'mismatch',
      team: [{ email: 'first@valdevra.dev' }],
    },
    validate: (vals) => {
      if (vals.password !== vals.confirmPassword) {
        return { confirmPassword: 'Passwords must match.' };
      }
      return {};
    },
    asyncValidators: {
      username: {
        debounceMs: 25,
        validate: async (value, _all, sig) => {
          const val = String(value);
          asyncCalls.push(val);
          await new Promise((r) => setTimeout(r, 40));
          if (sig.aborted) {
            abortedInputs.push(val);
            return null;
          }
          return val === 'taken' ? 'Username already claimed' : null;
        },
      },
    },
  });

  const snapshots: number[] = [];
  const unsub = form.subscribe((s) => snapshots.push(s.submitCount));

  // Initial cross-field check rejects confirmPassword mismatch
  const initialCheck = await form.validateAll();
  assert.equal(initialCheck.valid, false);
  const confirmField = form.register('confirmPassword', { required: true });
  assert.equal(confirmField.getError(), 'Passwords must match.');
  assert.equal(confirmField.getA11yProps()['aria-invalid'], 'true');
  assert.equal(confirmField.getA11yProps()['aria-required'], 'true');
  assert.equal(confirmField.getA11yProps()['aria-describedby'], confirmField.errorId);

  // Fix cross-field & trigger rapid async validation where first check is aborted
  confirmField.onInput('secret123');
  const userField = form.register('username');
  userField.onInput('taken');
  await new Promise((r) => setTimeout(r, 35)); // Let 'taken' start in-flight
  userField.onInput('grace'); // Must abort 'taken' and resolve clean 'grace'
  await new Promise((r) => setTimeout(r, 95));
  assert.ok(abortedInputs.includes('taken'));
  assert.equal(userField.getError(), undefined);

  // FieldArray operations (append, prepend, insert, swap, move, remove, replace)
  const team = form.fieldArray<{ email: string }>('team');
  team.append({ email: 'second@valdevra.dev' });
  team.prepend({ email: 'zero@valdevra.dev' });
  team.insert(1, { email: 'inserted@valdevra.dev' });
  assert.equal(team.fields.get().length, 4);
  team.swap(0, 1);
  assert.equal(team.fields.get()[0].value.email, 'inserted@valdevra.dev');
  team.move(3, 0);
  assert.equal(team.fields.get()[0].value.email, 'second@valdevra.dev');
  team.remove(1);
  assert.equal(team.fields.get().length, 3);
  team.replace([{ email: 'solo@valdevra.dev' }]);
  assert.equal(team.fields.get().length, 1);

  // File metadata rules & FormData serialization
  const badFileErr = validateFormFiles(
    [{ name: 'virus.exe', size: 2_000_000, type: 'application/octet-stream' }],
    { accept: ['image/*', '.json'], maxBytesPerFile: 100_000 }
  );
  assert.ok(badFileErr && badFileErr.length > 0);
  const attachField = form.register('attachments', {
    fileRules: { accept: ['image/*'], maxBytesPerFile: 50_000, maxFiles: 2 },
  });
  form.setFiles('attachments', [{ name: 'logo.png', size: 4096, type: 'image/png' }]);
  assert.equal(attachField.getError(), undefined);
  const fd = form.toFormData();
  assert.equal(fd.get('username'), 'grace');

  // Submit delegates to FormRouterAdapter submitAction cleanly
  const submitRes = await form.handleSubmit();
  assert.equal(submitRes.ok, true);
  assert.equal(form.submitCount.get(), 1);
  assert.equal(routerCalls.length, 1);
  assert.equal(routerCalls[0].path, '/signup');
  assert.ok(snapshots.length >= 2);

  // Reset restores baseline
  form.reset();
  assert.equal(form.isDirty.get(), false);
  assert.equal(form.values.get().username, 'ada');

  unsub();
  form.destroy();
});

test('@valdevra/core Phase 15B: Standalone compiler (<vwf-template>, static hoist, client strip, Source Map v3, cycles & chunks)', () => {
  const viewSrc = `import { h, signal } from '@valdevra/core';
const count = signal(1);
const unusedConst = 999;
export function CounterCard({ onBump }: { onBump: () => void }) {
  const ttl = 1000 * 60;
  if (import.meta.env.SSR) {
    return h('div', { 'data-ttl': ttl }, 'ssr');
  }
  return <vwf-template><section className="card"><h2>Header</h2><button onClick={onBump}>{count()}</button></section></vwf-template>;
}`;

  const compiledClient = compileValdevraSource({
    file: 'src/CounterCard.tsx',
    source: viewSrc,
    target: 'client',
    minify: false,
  });

  assert.equal(compiledClient.transforms.templatesCompiled, 1);
  assert.ok(compiledClient.transforms.hoistedNodes >= 1);
  assert.ok(compiledClient.code.includes('/*#__PURE__*/ h("h2", null, "Header")'));
  assert.ok(compiledClient.code.includes('_vwf_hoist_0'));
  assert.ok(compiledClient.code.includes('60000'));
  assert.ok(compiledClient.code.includes('if (false)'));
  assert.ok(compiledClient.analysis.unusedLocalSymbols.includes('unusedConst'));
  assert.ok(compiledClient.sourceMap && compiledClient.sourceMap.version === 3);
  assert.ok((compiledClient.sourceMap?.mappings.length ?? 0) > 0);

  // Server stripping with inline TS parameter object types
  const serverActionSrc = `'use server';
import fs from 'node:fs';
export async function persistWorkspace(input: { id: string; force?: boolean }) {
  return { ok: true, bytes: fs.statSync(input.id).size };
}`;
  const strippedClient = compileValdevraSource({
    file: 'src/actions.ts',
    source: serverActionSrc,
    target: 'client',
  });
  assert.equal(strippedClient.transforms.strippedServerBlocks, 1);
  assert.equal(strippedClient.code.includes('node:fs'), false);
  assert.ok(strippedClient.code.includes('__vwfServerAction'));
  assert.ok(strippedClient.code.includes('createActionClient.call(action, input)'));
  assert.ok(strippedClient.code.includes('Object.assign(persistWorkspace, { id: "persistWorkspace"'));

  const preservedServer = compileValdevraSource({
    file: 'src/actions.ts',
    source: serverActionSrc,
    target: 'server',
  });
  assert.equal(preservedServer.transforms.strippedServerBlocks, 0);
  assert.ok(preservedServer.code.includes('node:fs'));

  // Directive conflict + cycle diagnostics + multi-module chunk manifest + incremental cache
  const conflictAnalysis = analyzeValdevraSource(
    'src/Bad.tsx',
    `'use client';\n'use server';\nimport fs from 'node:fs';\nexport const x = fs;`
  );
  assert.ok(conflictAnalysis.diagnostics.some((d) => d.code === 'VWF_DIRECTIVE_CONFLICT'));
  assert.ok(conflictAnalysis.diagnostics.some((d) => d.code === 'VWF_NODE_BUILTIN_IN_CLIENT'));

  const vlqMap = buildSourceMapV3({ file: 'a.js', source: 'const a = 1;\nconst b = 2;', compiled: 'const a = 1;\nconst b = 2;' });
  assert.equal(vlqMap.mappings.split(';').length, 2);

  const cycleEdges = new Map<string, string[]>([
    ['a.ts', ['b.ts']],
    ['b.ts', ['a.ts']],
  ]);
  assert.equal(detectCircularModuleDependencies(cycleEdges).length, 1);

  const cache = createCompilerCache();
  const projectModules = [
    {
      file: 'src/main.ts',
      source: `import { CounterCard } from './CounterCard';\nexport function boot() { return [CounterCard, () => import('./LazyIsland')]; }`,
    },
    { file: 'src/CounterCard.tsx', source: viewSrc },
    {
      file: 'src/LazyIsland.tsx',
      source: `import { defineComponent, h } from '@valdevra/core';\nexport const LazyIsland = defineComponent(() => h('div', null, 'Lazy'), { name: 'LazyIsland', island: true });`,
    },
    {
      file: 'src/dead.ts',
      source: `export const unreachable = 'should-be-eliminated';`,
    },
  ];

  const firstBuild = compileValdevraProject({
    entry: 'src/main.ts',
    modules: projectModules,
    target: 'client',
    cache,
  });
  assert.equal(firstBuild.manifest.chunks.length, 2);
  assert.ok(firstBuild.manifest.chunks.some((c) => c.kind === 'island'));
  assert.deepEqual(firstBuild.manifest.dceReport.eliminatedModules, ['src/dead.ts']);
  assert.equal(firstBuild.manifest.preloadLinks.length, 1);
  assert.equal(firstBuild.cacheStats.misses, 4);

  const secondBuild = compileValdevraProject({
    entry: 'src/main.ts',
    modules: projectModules,
    target: 'client',
    cache,
  });
  assert.ok(secondBuild.cacheStats.hits >= 4);
});

test('@valdevra/core Phase 16A: Scoped CSS, CSS Modules, critical extraction, style layers & hashed asset manifests', () => {
  const seed = createScopeId('HeroCard');
  assert.match(seed, /^vwf-[0-9a-f]{8}$/);

  const rawCss = `@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.card:hover { color: red; animation: fadeIn 0.2s ease; }
:global(.dark) .badge { background: black; }
:host(.panel) > .title { font-weight: 700; }
@media (min-width: 768px) { .card { padding: 16px; } }`;

  const attrScoped = scopeCss(rawCss, 'HeroCard', { mode: 'attribute', minify: false });
  assert.ok(attrScoped.scopeAttr.startsWith('data-vwf-'));
  assert.ok(attrScoped.css.includes(`.card[${attrScoped.scopeAttr}]:hover`));
  assert.ok(attrScoped.css.includes(`.dark .badge[${attrScoped.scopeAttr}]`));
  assert.ok(attrScoped.css.includes(`.panel[${attrScoped.scopeAttr}] > .title[${attrScoped.scopeAttr}]`));
  assert.ok(attrScoped.css.includes(`animation: ${attrScoped.keyframesMap.fadeIn}`));
  assert.equal(attrScoped.diagnostics.length, 0);

  const classScoped = scopeCss('.btn { display: flex; }', 'HeroBtn', { mode: 'class', minify: true });
  assert.ok(classScoped.css.includes(`.btn.${classScoped.scopeId}{display:flex}`));
  assert.equal(minifyCss('.a { color: red; } /* strip */'), '.a{color:red}');

  const unclosed = scopeCss('.broken { color: red;', 'BrokenCss');
  assert.ok(unclosed.diagnostics.some((d) => d.code === 'CSS_UNCLOSED_BLOCK'));

  const mod = compileCssModule('.pill { border-radius: 4px; } .muted { opacity: 0.6; }', 'Card.module.css');
  assert.ok(mod.classes.pill?.startsWith('pill__'));
  assert.ok(mod.css.includes(`.${mod.classes.pill}`));

  const crit = extractCriticalCss('.hero { color: navy; } .footer { color: gray; }', ['.hero']);
  assert.equal(crit.matchedRules, 1);
  assert.equal(crit.totalRules, 2);
  assert.ok(crit.css.includes('.hero'));
  assert.equal(crit.css.includes('.footer'), false);

  const layered = orderStyleLayers([
    { id: 'override', layer: 'override', css: '.x { color: red; }' },
    { id: 'base', layer: 'base', css: 'body { margin: 0; }' },
    { id: 'tokens', layer: 'tokens', css: ':root { --accent: blue; }' },
  ]);
  assert.ok(layered.indexOf('layer:base') < layered.indexOf('layer:tokens'));
  assert.ok(layered.indexOf('layer:tokens') < layered.indexOf('layer:override'));

  assert.equal(inferAssetMimeType('font.woff2'), 'font/woff2');
  assert.throws(() => buildAssetManifest([{ path: '../secret.txt', content: 'nope' }]), /traversal/i);

  const manifest = buildAssetManifest([
    { path: 'app.css', content: classScoped.css, preload: true, preloadAs: 'style' },
    { path: 'fonts/inter.woff2', content: 'font-bytes', preload: true },
  ]);
  assert.ok(resolveAssetUrl(manifest, 'app.css').startsWith('/assets/app.'));
  assert.ok(renderAssetPreloadTags(manifest).includes('crossorigin="anonymous"'));

  const srcset = buildResponsiveSrcSet('/images/banner.png', [1280, 640], { format: 'webp' });
  assert.equal(srcset.srcSet, '/images/banner-640w.webp 640w, /images/banner-1280w.webp 1280w');
});

test('@valdevra/core Phase 16B: Reactive i18n, plurals, RTL, request negotiation, async loader & catalog parity', async () => {
  assert.equal(normalizeLocale('en_us'), 'en-US');
  assert.equal(isRtlLocale('ar-EG'), true);
  assert.equal(getLocaleDirection('ar'), 'rtl');
  assert.equal(getLocaleDirection('en-US'), 'ltr');

  const weighted = parseAcceptLanguageHeader('fr-CH, fr;q=0.8, ar;q=0.9');
  assert.equal(weighted[0]?.locale, 'fr-CH');
  assert.equal(weighted[1]?.locale, 'ar');

  const detectedHeader = detectLocaleFromRequest(
    { headers: { 'accept-language': 'es-MX;q=0.9, en;q=0.5' } },
    { supportedLocales: ['en', 'es', 'ar'], defaultLocale: 'en' }
  );
  assert.deepEqual(detectedHeader, { locale: 'es', source: 'header', direction: 'ltr' });

  const detectedQuery = detectLocaleFromRequest(
    { url: 'https://valdevra.dev/docs?locale=ar', headers: { cookie: 'vwf_locale=es' } },
    { supportedLocales: ['en', 'es', 'ar'], defaultLocale: 'en' }
  );
  assert.deepEqual(detectedQuery, { locale: 'ar', source: 'query', direction: 'rtl' });

  assert.equal(localizePath('/pricing', 'en', 'en', 'prefix-except-default'), '/pricing');
  assert.equal(localizePath('/pricing', 'ar', 'en', 'prefix-except-default'), '/ar/pricing');
  assert.deepEqual(stripLocalePrefix('/ar/pricing', ['en', 'es', 'ar']), { locale: 'ar', path: '/pricing' });

  const missingEvents: string[] = [];
  const i18n = createI18n({
    defaultLocale: 'en',
    fallbackLocale: 'en',
    supportedLocales: ['en', 'es', 'ar'],
    messages: {
      en: {
        hero: { title: 'Hello {{name}}' },
        items: { zero: 'No items', one: '1 item', other: '{{count}} items' },
      },
      es: {
        hero: { title: 'Hola {{name}}' },
      },
    },
    onMissingTranslation: (ev) => missingEvents.push(`${ev.locale}:${ev.key}`),
  });

  assert.equal(i18n.t('hero.title', { name: 'Ada' }), 'Hello Ada');
  assert.equal(i18n.t('items', { count: 0 }), 'No items');
  assert.equal(i18n.t('items', { count: 1 }), '1 item');
  assert.equal(i18n.t('items', { count: 5 }), '5 items');
  assert.equal(i18n.t('__proto__.polluted'), '__proto__.polluted');
  assert.ok(missingEvents.includes('en:__proto__.polluted'));

  i18n.setLocale('es');
  assert.equal(i18n.t('hero.title', { name: 'Ada' }), 'Hola Ada');
  assert.equal(i18n.t('items', { count: 2 }), '2 items'); // falls back to en

  let loaderCalls = 0;
  await Promise.all([
    i18n.loadLocale('ar', async () => {
      loaderCalls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return {
        hero: { title: 'مرحباً {{name}}' },
        items: { zero: 'لا عناصر', one: 'عنصر واحد', two: 'عنصران', few: '{{count}} عناصر', many: '{{count}} عنصراً', other: '{{count}} عنصر' },
      };
    }),
    i18n.loadLocale('ar', async () => {
      loaderCalls += 1;
      return {};
    }),
  ]);
  assert.equal(loaderCalls, 1);

  i18n.setLocale('ar');
  assert.equal(i18n.direction.get(), 'rtl');
  assert.equal(i18n.t('items', { count: 2 }), 'عنصران');
  assert.ok(i18n.formatCurrency(1200, 'USD', 'en-US').includes('1,200'));
  assert.ok(i18n.formatDate(Date.UTC(2026, 0, 5), { dateStyle: 'short' }, 'en-US', 'UTC').length > 0);
  assert.ok(i18n.formatRelativeTime(-1, 'day', 'en').toLowerCase().includes('yesterday'));

  const parity = i18n.validateCatalogCompleteness();
  assert.ok(parity.locales.es.missingKeys.includes('items'));
  assert.equal(parity.locales.ar.direction, 'rtl');
});

test('@valdevra/core Phase 16C: SEO metadata merge, XSS-safe JSON-LD, sitemap/robots, WCAG A11y audit & roving tabindex', () => {
  const merged = mergePageMetadata(
    { titleTemplate: '%s | Valdevra', keywords: ['VWF'], openGraph: { siteName: 'Valdevra', image: 'https://valdevra.dev/og.png' } },
    {
      title: 'Docs',
      description: 'Complete Valdevra.js documentation covering routing, components, and security.',
      canonical: 'https://valdevra.dev/docs',
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: '</script><script>alert(1)</script>' }],
    }
  );
  assert.equal(merged.title, 'Docs | Valdevra');

  const jsonLdTag = buildJsonLdScript({ name: '</script><alert>&' });
  assert.equal(jsonLdTag.includes('</script><alert>'), false);
  assert.ok(jsonLdTag.includes('\\u003c/script\\u003e'));

  const headTags = renderSeoHeadTags({
    ...merged,
    alternates: [
      { hreflang: 'en', href: 'https://valdevra.dev/en/docs' },
      { hreflang: 'bad', href: 'javascript:alert(1)' },
    ],
  });
  assert.ok(headTags.includes('<title>Docs | Valdevra</title>'));
  assert.ok(headTags.includes('hreflang="en"'));
  assert.equal(headTags.includes('javascript:alert(1)'), false);

  assert.throws(() => generateSitemapXml([{ loc: 'javascript:alert(1)' }]), /http/i);
  const sitemap = generateSitemapXml([
    { loc: 'https://valdevra.dev/', priority: 1.5, alternates: [{ hreflang: 'ar', href: 'https://valdevra.dev/ar' }] },
  ]);
  assert.ok(sitemap.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'));
  assert.ok(sitemap.includes('<priority>1.0</priority>'));

  const robots = generateRobotsTxt({
    rules: [{ userAgent: '*', allow: ['/'], disallow: ['/admin'] }],
    sitemaps: ['https://valdevra.dev/sitemap.xml'],
  });
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Sitemap: https://valdevra.dev/sitemap.xml'));

  const seoOk = auditSeoMetadata(merged, '<main><h1>Docs</h1></main>');
  assert.equal(seoOk.passed, true);

  const a11yGood = auditAccessibilityHtml(
    '<html lang="en"><body><main><h1>Title</h1><img src="/a.png" alt="Hero" /><label for="n">Name</label><input id="n" /><button type="button">Save</button></main></body></html>'
  );
  assert.equal(a11yGood.passed, true);
  assert.equal(a11yGood.errorCount, 0);

  const a11yBad = auditAccessibilityHtml(
    '<html><body><h1>One</h1><h3>Skipped</h3><img src="/x.png" /><input id="d" /><div id="d" onclick="x()" tabindex="3">Click</div><button></button></body></html>'
  );
  assert.equal(a11yBad.passed, false);
  const codes = new Set(a11yBad.issues.map((i) => i.code));
  for (const expectedCode of [
    'A11Y_IMG_MISSING_ALT',
    'A11Y_BUTTON_NAME',
    'A11Y_FORM_LABEL',
    'A11Y_HEADING_ORDER',
    'A11Y_HTML_LANG',
    'A11Y_LANDMARK_MAIN',
    'A11Y_CLICKABLE_NON_SEMANTIC',
    'A11Y_POSITIVE_TABINDEX',
    'A11Y_DUPLICATE_ID',
  ]) {
    assert.ok(codes.has(expectedCode), `Expected WCAG code ${expectedCode}`);
  }

  const roving = createRovingTabindex(3, 0);
  assert.equal(roving.onKeyDown('ArrowRight'), 1);
  assert.equal(roving.getTabIndex(1), 0);
  assert.equal(roving.getTabIndex(0), -1);
  assert.equal(roving.onKeyDown('End'), 2);
  assert.equal(roving.onKeyDown('Home'), 0);

  const live = formatAriaLiveRegion('Saved', 'assertive');
  assert.equal(live.role, 'alert');
  assert.equal(live['aria-live'], 'assertive');
});

test('@valdevra/core Phase 17A: Security Engine (CSP nonce, path traversal, SSRF, safeFetch, magic-byte upload, HTML sanitize & config audit)', async () => {
  const nonce = generateCspNonce(16);
  assert.ok(nonce.length >= 16);
  const csp = buildCspHeader({ scriptSrc: ["'self'"], connectSrc: ["'self'", 'https://api.valdevra.dev'] }, nonce);
  assert.ok(csp.includes(`'nonce-${nonce}'`));
  assert.ok(csp.includes("object-src 'none'"));
  assert.throws(() => buildCspHeader({ scriptSrc: ["'self'; evil"] }), ValdevraSecurityError);

  const safePath = resolveSafePath('/srv/uploads', 'team/avatars/photo_01.png');
  assert.equal(safePath.safeRelativePath, 'team/avatars/photo_01.png');
  assert.equal(safePath.resolvedPath, '/srv/uploads/team/avatars/photo_01.png');
  assert.throws(() => resolveSafePath('/srv/uploads', '%2e%2e/%2e%2e/etc/passwd'), ValdevraSecurityError);
  assert.throws(() => resolveSafePath('/srv/uploads', 'avatar.png%00.jpg'), ValdevraSecurityError);
  assert.throws(() => resolveSafePath('/srv/uploads', '\\\\server\\share\\secret'), ValdevraSecurityError);

  assert.equal(validateOutboundUrl('http://127.0.0.1:8080/admin', { allowHttp: true }).ok, false);
  assert.equal(validateOutboundUrl('http://169.254.169.254/latest/meta-data/', { allowHttp: true }).code, 'PRIVATE_NETWORK_BLOCKED');
  assert.equal(validateOutboundUrl('http://[::1]:3000/', { allowHttp: true }).ok, false);
  assert.equal(validateOutboundUrl('https://user:pass@api.valdevra.dev/').code, 'CREDENTIALS_FORBIDDEN');
  assert.equal(validateOutboundUrl('https://api.valdevra.dev/v1/hooks', { allowedHosts: ['*.valdevra.dev'] }).ok, true);

  const safeFetch = createSafeFetch({
    fetchImpl: async (url) => {
      if (String(url).startsWith('https://public.valdevra.dev/redirect-ssrf')) {
        return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
      }
      return new Response('ok', { status: 200 });
    },
  });
  const okResp = await safeFetch('https://public.valdevra.dev/ping');
  assert.equal(okResp.status, 200);
  await assert.rejects(() => safeFetch('https://public.valdevra.dev/redirect-ssrf'), ValdevraSecurityError);

  assert.equal(sanitizeFilename('../../my report?.png'), 'my_report_.png');
  const validPng = validateUploadFile({
    filename: 'avatar.png',
    declaredMime: 'image/png',
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]),
    allowedMimes: ['image/png'],
  });
  assert.equal(validPng.valid, true);
  assert.equal(validPng.detectedMime, 'image/png');

  const spoofedExe = validateUploadFile({
    filename: '../../evil.png',
    declaredMime: 'image/png',
    bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
    allowedMimes: ['image/png'],
  });
  assert.equal(spoofedExe.valid, false);
  assert.equal(spoofedExe.detectedMime, 'application/x-msdownload');

  const cleanedHtml = sanitizeHtmlSubset('<p onclick="alert(1)"><a href="javascript:steal()">go</a><script>xss()</script>OK</p>');
  assert.equal(cleanedHtml.includes('<script'), false);
  assert.equal(cleanedHtml.includes('onclick'), false);
  assert.equal(cleanedHtml.includes('javascript:'), false);

  const badAudit = auditSecurityConfig({ corsOrigin: '*', sessionSecret: 'tiny', cookieHttpOnly: false, csrfEnabled: false, exposeStackTraces: true });
  assert.equal(badAudit.passed, false);
  assert.ok(badAudit.errorCount >= 4);
  const goodAudit = auditSecurityConfig({
    corsOrigin: ['https://valdevra.dev'],
    sessionSecret: 'valdevra_super_secret_key_32_bytes_min',
    cookieHttpOnly: true,
    cookieSecure: true,
    csrfEnabled: true,
    rateLimitEnabled: true,
    cspEnabled: true,
    exposeStackTraces: false,
    httpsEnforced: true,
  });
  assert.equal(goodAudit.passed, true);
  assert.equal(goodAudit.score, 100);
});

test('@valdevra/core Phase 17B: Tag LRU Cache, Reactive Proxy, watch(), nextTick() & AsyncResource cancellation', async () => {
  const cache = createTagCache({ maxEntries: 4, defaultTtlMs: 1000 });
  cache.set('k1', 'v1', { namespace: 'n1', tags: ['t1'] });
  cache.set('k2', 'v2', { namespace: 'n1', tags: ['t1', 't2'] });
  cache.set('k3', 'v3', { namespace: 'n2', tags: ['t2'] });
  cache.set('k4', 'v4', { namespace: 'n1', tags: ['t3'] });
  assert.equal(cache.get('k1', { namespace: 'n1' }).hit, true); // k1 becomes MRU; k2 is LRU
  cache.set('k5', 'v5', { namespace: 'n1', tags: ['t4'] });
  assert.equal(cache.get('k2', { namespace: 'n1' }).hit, false); // evicted LRU
  assert.equal(cache.get('k1', { namespace: 'n1' }).hit, true);

  let loads = 0;
  const swrRes = await Promise.all([
    cache.getOrSet('inflight', async () => {
      loads += 1;
      await new Promise((r) => setTimeout(r, 10));
      return { n: loads };
    }, { tags: ['batch'] }),
    cache.getOrSet('inflight', async () => {
      loads += 1;
      return { n: loads };
    }, { tags: ['batch'] }),
  ]);
  assert.equal(loads, 1);
  assert.ok(swrRes.some((r) => r.source === 'deduped'));

  const invalidated = cache.invalidateTag('t1');
  assert.equal(invalidated, 1); // only k1 remains with t1
  const adapter = cache.asCacheAdapter('adapted');
  await adapter.set('hello', 42, 10);
  assert.equal(await adapter.get<number>('hello'), 42);
  assert.ok(cache.getStats().evictions >= 1);

  const traceEvents: string[] = [];
  const stopTrace = onReactiveTrace((ev) => traceEvents.push(`${ev.type}:${ev.name}`));
  const state = reactive({ count: 1, nested: { label: 'init' } });
  assert.equal(isReactive(state), true);
  assert.equal((toRaw(state) as { count: number }).count, 1);

  const transitions: string[] = [];
  let cleanupRuns = 0;
  const stopWatch = watch(
    () => `${state.count}-${state.nested.label}`,
    (next, prev, onCleanupCb) => {
      transitions.push(`${prev ?? 'start'}->${next}`);
      onCleanupCb(() => {
        cleanupRuns += 1;
      });
    },
    { immediate: true }
  );
  state.count = 2;
  state.nested.label = 'ready';
  await nextTick();
  assert.ok(transitions.length >= 2);
  assert.ok(cleanupRuns >= 1);
  assert.ok(traceEvents.length >= 2);
  stopWatch();
  stopTrace();

  const query = signal('first');
  let abortedCount = 0;
  const resource = createAsyncResource(
    (key, { signal: abortSig }) =>
      new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => resolve(`resolved:${key}`), 20);
        abortSig.addEventListener('abort', () => {
          abortedCount += 1;
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      }),
    { source: () => query.get() }
  );
  query.set('second');
  query.set('third');
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(resource.data.get(), 'resolved:third');
  assert.ok(abortedCount >= 1);
  resource.dispose();
});

test('@valdevra/core Modular Subpaths: granular tree-shakeable entrypoints share reactive graph cleanly', async () => {
  const sigMod = await import('./signals.ts');
  const valMod = await import('./validator.ts');
  const diMod = await import('./di.ts');
  const viewMod = await import('./view.ts');
  const formMod = await import('./form.ts');
  const compMod = await import('./compiler.ts');
  const stylesMod = await import('./styles.ts');
  const i18nMod = await import('./i18n.ts');
  const seoMod = await import('./seo.ts');
  const secMod = await import('./security.ts');
  const storeMod = await import('./store.ts');
  const telMod = await import('./telemetry.ts');
  const govMod = await import('./governance.ts');
  const rtMod = await import('./runtime.ts');
  const routerMod = await import('./router.ts');
  const dataMod = await import('./data.ts');

  // Shared reactive signal created via ./signals must drive ./view, ./form, and ./router reactivity
  const count = sigMod.signal(2);
  const Card = viewMod.defineComponent(() => viewMod.h('span', null, () => `Sub:${count.get()}`));
  assert.equal(viewMod.renderViewToString(viewMod.h(Card, null)).html, '<span>Sub:2</span>');
  count.set(9);
  assert.equal(viewMod.renderViewToString(viewMod.h(Card, null)).html, '<span>Sub:9</span>');

  const form = formMod.createForm({
    id: 'sub-form',
    schema: valMod.v.object({ title: valMod.v.string().min(2) }),
    initialValues: { title: 'ok' },
  });
  assert.equal((await form.validateAll()).valid, true);
  form.destroy();

  const tok = diMod.createToken<string>('SubToken');
  assert.equal(diMod.createContainer().registerValue(tok, 'ready').resolve(tok), 'ready');
  assert.equal(typeof compMod.compileValdevraSource, 'function');
  assert.equal(typeof stylesMod.scopeCss, 'function');
  assert.equal(typeof i18nMod.createI18n, 'function');
  assert.equal(typeof seoMod.auditSeoMetadata, 'function');
  assert.equal(typeof secMod.auditSecurityConfig, 'function');
  assert.equal(typeof storeMod.createTagCache, 'function');
  assert.equal(typeof telMod.createTracer, 'function');
  assert.equal(typeof govMod.createAuditLog, 'function');
  assert.equal(typeof rtMod.createValdevraApp, 'function');
  assert.equal(typeof routerMod.createRouter, 'function');
  assert.equal(typeof dataMod.createDataClient, 'function');
  assert.equal(typeof dataMod.defineAction, 'function');
});

test('@valdevra/core view stream parity: renderViewToStream supports trustedHtml and sanitizedHtml', async () => {
  const Card = defineComponent<{ safe: string; raw: string }>((props) =>
    h(
      'article',
      { className: 'stream-card' },
      h('div', { className: 'trusted', trustedHtml: props.safe }),
      h('div', { className: 'cleaned', sanitizedHtml: props.raw })
    )
  );

  const stream = renderViewToStream(
    h(Card, {
      safe: '<strong>Trusted</strong>',
      raw: '<p>Clean</p><script>evil()</script><a href="javascript:alert(1)" onclick="hack()">link</a>',
    })
  );

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let html = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }

  assert.match(html, /<div class="trusted"><strong>Trusted<\/strong><\/div>/);
  assert.match(html, /<div class="cleaned"><p>Clean<\/p>/);
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('onclick='), false);
  assert.equal(html.includes('javascript:'), false);
});

test('@valdevra/core Phase 23: createIncrementalCompiler cache-hit rebuilds & live-reload HTML injection', () => {
  const session = createIncrementalCompiler({
    entry: 'src/main.ts',
    target: 'client',
    minify: false,
    modules: [
      {
        file: 'src/main.ts',
        source: `import { label } from './util';\nexport const out = label();`,
      },
      {
        file: 'src/util.ts',
        source: `export function label() { return 'v1'; }`,
      },
    ],
  });

  const rev1 = session.compile();
  assert.equal(rev1.revision, 1);
  assert.equal(rev1.kind, 'initial');
  assert.equal(rev1.errorCount, 0);
  assert.equal(rev1.cacheStats.misses, 2);

  // Modify only util.ts -> main.ts stays cached
  const rev2 = session.updateModule({
    file: 'src/util.ts',
    source: `export function label() { return 'v2'; }`,
  });
  assert.equal(rev2.revision, 2);
  assert.equal(rev2.kind, 'js-update');
  assert.deepEqual(rev2.changedFiles, ['src/util.ts']);
  assert.equal(rev2.cacheStats.hits, 1);
  assert.equal(rev2.cacheStats.misses, 1);

  // Inject directive conflict -> produces diagnostic error update
  const rev3 = session.updateModule({
    file: 'src/util.ts',
    source: `'use client';\n'use server';\nexport function label() { return 'bad'; }`,
  });
  assert.equal(rev3.revision, 3);
  assert.equal(rev3.kind, 'error');
  assert.ok(rev3.errorCount >= 1);

  // Remove broken module via syncModules -> removes dead file cleanly
  const rev4 = session.syncModules([
    {
      file: 'src/main.ts',
      source: `export const out = 'standalone';`,
    },
  ]);
  assert.equal(rev4.revision, 4);
  assert.equal(rev4.errorCount, 0);
  assert.equal(rev4.kind, 'full-reload');
  assert.deepEqual(rev4.removedFiles, ['src/util.ts']);

  // Live reload script & idempotent HTML injection (uses textContent, zero innerHTML)
  const script = createLiveReloadScript({ ssePath: '/__valdevra/hmr' });
  assert.ok(script.includes('EventSource'));
  assert.ok(script.includes('css-update'));
  assert.equal(script.includes('innerHTML'), false);

  const injected = injectLiveReloadHtml('<html><body><main>Ok</main></body></html>');
  assert.ok(injected.includes('data-valdevra-hmr="1"'));
  assert.equal(injectLiveReloadHtml(injected), injected);
});

test('@valdevra/core Phase 27: Observability OTLP export, trace.end() idempotency, Prometheus gauges/labels & composable health probes', async () => {
  // 1. W3C traceparent / tracestate parsing & formatting
  const tp = parseTraceparent('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01');
  assert.deepEqual(tp, {
    traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
    parentSpanId: '00f067aa0ba902b7',
  });
  const detailed = parseTraceparentDetailed('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-00');
  assert.equal(detailed?.sampled, false);
  assert.equal(parseTraceparent('ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'), null);
  assert.equal(
    createTraceparent('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b7', false),
    '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-00'
  );

  const stateEntries = parseTracestate('rojo=00f067aa0ba902b7, congo=t61rcWkgMzE');
  assert.equal(stateEntries.length, 2);
  assert.equal(formatTracestate(stateEntries), 'rojo=00f067aa0ba902b7,congo=t61rcWkgMzE');

  // 2. Tracer idempotency bug fix, child spans, events & OTLP/JSON export
  const tracer = createTracer({ service: 'billing-api', serviceVersion: '2.4.0' });
  const traceA = tracer.startTrace(
    'GET /invoices',
    '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    'vendor=valdevra'
  );
  const parentSpan = traceA.startSpan('db.query', { system: 'postgres', retries: 2, cached: false });
  parentSpan.setAttribute('latency.budget', 12.5);
  parentSpan.addEvent('pool.acquired', { pool: 'primary' });
  const childSpan = parentSpan.startChild('sql.parse', { dialect: 'postgres' });
  childSpan.end('ok');
  parentSpan.end('ok');
  const firstEndA = traceA.end('ok');

  const traceB = tracer.startTrace('POST /refunds');
  const failSpan = traceB.startSpan('stripe.refund');
  failSpan.end('error', 'Gateway timeout');
  traceB.end('error', 'Gateway timeout');

  // Calling traceA.end() again after traceB completes must still return traceA's own record
  const secondEndA = traceA.end('error', 'should-be-ignored');
  assert.equal(secondEndA.traceId, firstEndA.traceId);
  assert.equal(secondEndA.rootName, 'GET /invoices');
  assert.equal(secondEndA.status, 'ok');
  assert.equal(secondEndA.tracestate, 'vendor=valdevra');

  const otlp = tracer.toOtlpJson({ traces: [firstEndA, traceB.end()] });
  assert.equal(otlp.resourceSpans.length, 1);
  const resAttrs = otlp.resourceSpans[0].resource.attributes;
  assert.ok(resAttrs.some((a) => a.key === 'service.name' && a.value.stringValue === 'billing-api'));
  const exportedSpans = otlp.resourceSpans[0].scopeSpans[0].spans;
  assert.equal(exportedSpans.length, 5);
  const otlpChild = exportedSpans.find((s) => s.name === 'sql.parse')!;
  assert.equal(otlpChild.parentSpanId, parentSpan.spanId);
  const otlpDb = exportedSpans.find((s) => s.name === 'db.query')!;
  assert.equal(otlpDb.events?.[0]?.name, 'pool.acquired');
  assert.ok(otlpDb.attributes.some((a) => a.key === 'retries' && a.value.intValue === '2'));
  assert.ok(otlpDb.attributes.some((a) => a.key === 'latency.budget' && a.value.doubleValue === 12.5));
  assert.ok(otlpDb.attributes.some((a) => a.key === 'cached' && a.value.boolValue === false));
  const otlpFail = exportedSpans.find((s) => s.name === 'stripe.refund')!;
  assert.equal(otlpFail.status.code, 2);
  assert.equal(otlpFail.status.message, 'Gateway timeout');

  // 3. Metrics registry: gauges, labeled counters/gauges & Prometheus exposition grouping
  const metrics = createMetricsRegistry();
  metrics.increment('http.requests');
  metrics.increment('http.requests', 2, { method: 'GET', status: 200 });
  metrics.increment('http.requests', 1, { method: 'POST', status: 201 });
  metrics.setGauge('queue.depth', 14);
  metrics.incrementGauge('queue.depth', -4);
  metrics.setGauge('workers.busy', 3, { pool: 'pdf' });

  const snap = metrics.snapshot();
  assert.equal(snap.counters['http.requests'], 1);
  assert.equal(snap.gauges['queue.depth'], 10);
  assert.equal(snap.labeledCounters.length, 2);
  assert.equal(snap.labeledGauges[0]?.value, 3);

  const prom = metrics.toPrometheusText();
  assert.equal((prom.match(/# TYPE valdevra_http_requests_total counter/g) ?? []).length, 1);
  assert.ok(prom.includes('valdevra_http_requests_total{method="GET",status="200"} 2'));
  assert.ok(prom.includes('# TYPE valdevra_queue_depth gauge\nvaldevra_queue_depth 10'));
  assert.ok(prom.includes('valdevra_workers_busy{pool="pdf"} 3'));

  // 4. Composable health/readiness probes with timeouts, critical/degraded & middleware
  const health = createHealthRegistry({ defaultTimeoutMs: 200 });
  let slowAborted = false;
  health.register('db', async () => ({ ok: true, detail: 'postgres nominal', metadata: { pool: 4 } }), {
    critical: true,
    tags: ['readiness'],
  });
  health.register('cache', async () => ({ ok: false, status: 'degraded', detail: 'cache miss spike' }), {
    critical: false,
    tags: ['readiness'],
  });
  health.register(
    'slow-upstream',
    ({ signal }) =>
      new Promise<boolean>((resolve) => {
        signal.addEventListener('abort', () => {
          slowAborted = true;
          resolve(false);
        });
      }),
    { critical: true, timeoutMs: 25, tags: ['deep'] }
  );

  const readinessReport = await health.runAll({ tag: 'readiness' });
  assert.equal(readinessReport.status, 'degraded');
  assert.equal(readinessReport.httpStatus, 200);
  assert.equal(readinessReport.checks.length, 2);

  const strictReadiness = await health.runAll({ tag: 'readiness', failOnDegraded: true });
  assert.equal(strictReadiness.httpStatus, 503);

  const fullReport = await health.runAll();
  assert.equal(fullReport.status, 'unhealthy');
  assert.equal(fullReport.httpStatus, 503);
  assert.equal(slowAborted, true);
  assert.ok(
    fullReport.checks.find((c) => c.name === 'slow-upstream')?.detail?.includes('timed out')
  );

  assert.equal(health.unregister('slow-upstream'), true);
  const mw = healthMiddleware(health, { tag: 'readiness' });
  const healthCtx = {
    req: { method: 'GET', path: '/readyz', headers: {} },
    res: { status: 200, headers: {} as Record<string, string>, body: undefined as unknown },
    state: {} as Record<string, unknown>,
  };
  await mw.handler(healthCtx as never, async () => {});
  assert.equal(healthCtx.res.status, 200);
  assert.equal(healthCtx.res.headers['cache-control'], 'no-store');
  assert.equal((healthCtx.res.body as { status: string }).status, 'degraded');

  // 5. errorBoundary onError hook + tracingMiddleware correlation
  const caughtErrors: string[] = [];
  const traceMw = tracingMiddleware(tracer, metrics);
  const errMw = errorBoundary({
    exposeDetails: false,
    metrics,
    onError: async (err, c) => {
      caughtErrors.push(`${c.state.traceId}:${err instanceof Error ? err.message : 'unknown'}`);
      throw new Error('hook-failure-must-not-break-response');
    },
  });
  const errCtx = {
    req: { method: 'GET', path: '/boom', headers: { tracestate: 'alpha=1' } },
    res: { status: 200, headers: {} as Record<string, string>, body: undefined as unknown },
    state: {} as Record<string, unknown>,
  };
  await traceMw.handler(errCtx as never, async () => {
    await errMw.handler(errCtx as never, async () => {
      throw new Error('secret-db-password-leak');
    });
  });
  assert.equal(errCtx.res.status, 500);
  assert.equal((errCtx.res.body as { error: string }).error, 'Internal Server Error');
  assert.equal(typeof (errCtx.res.body as { traceId: string }).traceId, 'string');
  assert.equal(errCtx.res.headers['tracestate'], 'alpha=1');
  assert.equal(caughtErrors.length, 1);
  assert.ok(caughtErrors[0].includes('secret-db-password-leak'));
});

test('@valdevra/core Phase 30: Unified testing engine, rich sync/async matchers, spies, fake clock, snapshots, fixtures & View test harness', async () => {
  // 1. Deep equality & rich sync/negated/async matchers
  const circularA: Record<string, unknown> = { a: 1 };
  circularA.self = circularA;
  const circularB: Record<string, unknown> = { a: 1 };
  circularB.self = circularB;
  assert.equal(deepEqual(circularA, circularB), true);

  expect({ b: 2, a: 1, dt: new Date(1000), tags: new Set(['x', 'y']) }).toEqual({
    a: 1,
    b: 2,
    dt: new Date(1000),
    tags: new Set(['y', 'x']),
  });
  expect({ a: 1, opt: undefined }).toEqual({ a: 1 });
  expect(() => expect({ a: 1, opt: undefined }).toStrictEqual({ a: 1 })).toThrow();
  expect(0.1 + 0.2).toBeCloseTo(0.3, 5);
  expect({ nested: { list: [{ code: 'VWF-1' }] } }).toHaveProperty('nested.list[0].code', 'VWF-1');
  expect({ id: 7, role: 'admin', extra: true }).toMatchObject({ id: 7, role: 'admin' });
  expect([{ id: 1 }, { id: 2 }]).toContainEqual({ id: 2 });
  expect(new Set(['alpha', 'beta'])).toContain('alpha');
  expect('valdevra-pro').toMatch(/^valdevra-/);
  expect(null).toBeNull();
  expect(undefined).toBeUndefined();
  expect(Number.NaN).toBeNaN();
  expect(42).not.toBe(99);
  expect([1, 2]).toHaveLength(2);
  expect(() => {
    throw new TypeError('invalid payload');
  }).toThrow(TypeError);

  await expect(Promise.resolve({ ok: true, count: 3 })).resolves.toMatchObject({ ok: true });
  await expect(Promise.resolve('hello')).resolves.not.toBe('world');
  await expect(Promise.reject(new RangeError('out of bounds'))).rejects.toThrow(/bounds/);
  await expect(Promise.reject(new Error('boom'))).rejects.not.toThrow('different');

  // 2. Spies & spyOn with restore
  const calc = {
    multiply(a: number, b: number) {
      return a * b;
    },
  };
  const mulSpy = spyOn(calc, 'multiply');
  mulSpy.mockImplementationOnce((a, b) => a + b);
  expect(calc.multiply(2, 3)).toBe(5);
  expect(calc.multiply(2, 3)).toBe(6);
  expect(mulSpy).toHaveBeenCalled();
  expect(mulSpy).toHaveBeenCalledTimes(2);
  expect(mulSpy).toHaveBeenCalledWith(2, 3);
  expect(mulSpy).toHaveLastCalledWith(2, 3);
  expect(mulSpy).toHaveReturnedWith(5);
  expect(mulSpy).toHaveReturnedWith(6);
  mulSpy.mockRestore();
  expect(calc.multiply(4, 5)).toBe(20);

  const standalone = createSpy<[string], Promise<string>>().mockResolvedValue('async-ok');
  await expect(standalone('q')).resolves.toBe('async-ok');
  standalone.mockRejectedValue(new Error('async-fail'));
  await expect(standalone('q')).rejects.toThrow('async-fail');

  // 3. Deterministic FakeClock
  const clock = createFakeClock(Date.UTC(2026, 5, 1, 0, 0, 0));
  clock.install();
  try {
    const events: string[] = [];
    const tId = setTimeout(() => events.push('timeout'), 150);
    const iId = setInterval(() => events.push('interval'), 100);
    expect(clock.pendingTimersCount()).toBe(2);
    await clock.tickAsync(250);
    expect(events).toEqual(['interval', 'timeout', 'interval']);
    clearTimeout(tId);
    clearInterval(iId);
    expect(clock.pendingTimersCount()).toBe(0);
    expect(Date.now()).toBe(Date.UTC(2026, 5, 1, 0, 0, 0) + 250);
  } finally {
    clock.uninstall();
  }

  // 4. Portable SnapshotStore
  const snapStore = createSnapshotStore();
  expect({ z: 2, a: 1 }).toMatchSnapshot('sorted-obj', snapStore);
  expect({ a: 1, z: 2 }).toMatchSnapshot('sorted-obj', snapStore);
  expect(() => expect({ a: 1, z: 999 }).toMatchSnapshot('sorted-obj', snapStore)).toThrow(/mismatch/i);
  const exported = snapStore.exportJson();
  const rehydrated = createSnapshotStore({ updateSnapshots: true });
  rehydrated.importJson(exported);
  expect({ a: 1, z: 999 }).toMatchSnapshot('sorted-obj', rehydrated);
  expect(rehydrated.getStats().updated).toBe(1);

  // 5. Fixtures with guaranteed teardown even on error
  let fixtureCleaned = false;
  const dbFixture = createTestFixture({
    setup: () => ({ conn: 'mem-db' }),
    teardown: () => {
      fixtureCleaned = true;
    },
  });
  await expect(
    dbFixture.use((db) => {
      expect(db.conn).toBe('mem-db');
      throw new Error('use-failure');
    })
  ).rejects.toThrow('use-failure');
  expect(fixtureCleaned).toBe(true);

  // 6. TestSuite lifecycle, nested describe, onTestFinished, .skip/.todo/.each/.only & timeouts
  const log: string[] = [];
  const suite = createTestSuite('Phase 30 Suite', { snapshotStore: rehydrated });
  suite.beforeAll(() => {
    log.push('beforeAll');
  });
  suite.afterAll(() => {
    log.push('afterAll');
  });
  suite.describe('math', () => {
    suite.beforeEach(() => {
      log.push('beforeEach:math');
    });
    suite.afterEach(() => {
      log.push('afterEach:math');
    });
    suite.it.each([
      { a: 1, b: 2, sum: 3 },
      { a: 4, b: 5, sum: 9 },
    ])('adds $a + $b = $sum', (row, ctx) => {
      ctx.onTestFinished(() => {
        log.push(`cleanup:${row.sum}`);
      });
      expect(row.a + row.b).toBe(row.sum);
    });
    suite.it.skip('skipped test', () => {
      throw new Error('must not run');
    });
    suite.it.todo('pending feature');
    suite.it(
      'times out cleanly',
      async () => {
        await new Promise((r) => setTimeout(r, 120));
      },
      { timeoutMs: 20 }
    );
  });

  const report = await suite.run();
  expect(report.passed).toBe(2);
  expect(report.failed).toBe(1);
  expect(report.skipped).toBe(1);
  expect(report.todo).toBe(1);
  expect(log[0]).toBe('beforeAll');
  expect(log[log.length - 1]).toBe('afterAll');
  expect(log).toContain('cleanup:3');
  expect(formatTestReport(report)).toContain('[PASS]');

  // Only mode + TestRunnerAdapter + batch runner
  const onlySuite = createTestSuite('Only Filter Suite');
  onlySuite.it('ignored', () => {
    throw new Error('should be skipped by .only');
  });
  onlySuite.it.only('focused', () => {
    expect(1 + 1).toBe(2);
  });
  const batch = await runTestSuites([onlySuite]);
  expect(batch.totalPassed).toBe(1);
  expect(batch.totalSkipped).toBe(1);

  const adapterSuite = createTestSuite('Adapter Bridge');
  const bridged = adaptTestSuite(adapterSuite);
  bridged.test('adapter-case', () => {
    expect('vwf').toBe('vwf');
  });
  const adaptedOut = await bridged.runAll();
  expect(adaptedOut).toHaveLength(1);
  expect(adaptedOut[0]?.passed).toBe(true);

  // 7. Native View test harness (zero jsdom)
  const testDom = createTestDom();
  expect(testDom.root.tagName).toBe('DIV');

  const Counter = defineComponent<{ initial: number }>(
    (props) => {
      const count = signal(props.initial);
      const text = signal('');
      return h(
        'section',
        { 'data-testid': 'card' },
        h('span', { 'data-testid': 'val' }, () => `Count:${count.get()}`),
        h(
          'button',
          {
            'data-testid': 'inc',
            onClick: () => count.set((n) => n + 1),
          },
          '+'
        ),
        h('input', {
          'data-testid': 'note',
          onInput: (ev: { target?: { value?: string } }) => text.set(String(ev?.target?.value ?? '')),
        }),
        h('em', { 'data-testid': 'echo' }, () => text.get())
      );
    },
    { name: 'TestCounter' }
  );

  const view = renderTestView(Counter, { initial: 10 });
  expect(view.ssrHtml).toContain('Count:10');
  expect(view.getByTestId('val').textContent).toBe('Count:10');
  view.click('[data-testid="inc"]');
  expect(view.getByTestId('val').textContent).toBe('Count:11');
  view.input('[data-testid="note"]', 'ready');
  expect(view.queryByText('ready')?.textContent).toBe('ready');
  view.unmount();
});

test('Phase 31 Configuration & Environment Management: DotEnv parser, interpolation, mode hierarchy, pickClientEnv, schema config layers, atomic overrides, freeze & redacted diagnostics', () => {
  // 1. Backward-compatible defineConfig + detectAppEnvironment helpers
  const baseZeroCfg = defineConfig({ appName: 'VWF App' });
  expect(baseZeroCfg.appName).toBe('vwf-app');
  expect(baseZeroCfg.port).toBe(3000);
  expect(detectAppEnvironment({ VALDEVRA_ENV: 'prod' })).toBe('production');
  expect(detectAppEnvironment({ NODE_ENV: 'stage' })).toBe('staging');
  expect(detectAppEnvironment({ NODE_ENV: 'dev' })).toBe('development');
  expect(isDevelopmentEnv('development')).toBe(true);
  expect(isTestEnv('test')).toBe(true);
  expect(isStagingEnv('staging')).toBe(true);
  expect(isProductionEnv('production')).toBe(true);

  // 2. DotEnv parsing: comments, export prefix, single/double/backtick quotes, multiline, escape sequences, __proto__ defense
  const dotEnvRaw = [
    '# Lead comment',
    'export HOST=api.valdevra.dev # inline comment',
    'QUOTED="line1\\nline2 # preserved"',
    "SINGLE_LITERAL='raw ${HOST} not expanded'",
    'BACKTICK=`multi',
    'line`',
    '__proto__=polluted',
    'PORT=8080',
  ].join('\n');
  const detailed = parseDotEnvDetailed(dotEnvRaw);
  expect(detailed.values.HOST).toBe('api.valdevra.dev');
  expect(detailed.values.QUOTED).toBe('line1\nline2 # preserved');
  expect(detailed.values.SINGLE_LITERAL).toBe('raw ${HOST} not expanded');
  expect(detailed.values.BACKTICK).toBe('multi\nline');
  expect(Object.prototype.hasOwnProperty.call(detailed.values, '__proto__')).toBe(false);
  expect(detailed.meta.SINGLE_LITERAL?.quoted).toBe('single');

  // 3. Variable interpolation (${VAR}, :-, -, :?, escaped \$) + cycle detection
  const interpolated = interpolateEnv(
    {
      HOST: 'valdevra.dev',
      EMPTY: '',
      API_URL: 'https://${HOST}/v1',
      FALLBACK_EMPTY: '${EMPTY:-default-val}',
      UNSET_DASH: '${MISSING-none}',
      ESCAPED: '\\$literal',
      SINGLE_LITERAL: detailed.values.SINGLE_LITERAL,
    },
    { meta: detailed.meta }
  );
  expect(interpolated.API_URL).toBe('https://valdevra.dev/v1');
  expect(interpolated.FALLBACK_EMPTY).toBe('default-val');
  expect(interpolated.UNSET_DASH).toBe('none');
  expect(interpolated.ESCAPED).toBe('$literal');
  expect(interpolated.SINGLE_LITERAL).toBe('raw ${HOST} not expanded');

  expect(() => interpolateEnv({ REQ: '${MISSING_VAR:?must set MISSING_VAR}' })).toThrow(ValdevraEnvError);
  expect(() => interpolateEnv({ A: '${B}', B: '${A}' })).toThrow('Circular environment variable interpolation');

  // 4. Multi-environment file hierarchy & test isolation (.env.local skipped in test by default)
  expect(resolveEnvFilesForMode('test')).toEqual(['.env', '.env.test', '.env.test.local']);
  expect(resolveEnvFilesForMode('staging')).toEqual(['.env', '.env.local', '.env.staging', '.env.staging.local']);

  const envFiles = {
    '.env': 'APP=core\nDB_URL=postgres://base\nGREET="hi ${APP}"',
    '.env.local': 'DB_URL=postgres://local-override',
    '.env.test': 'APP=core-test\nDB_URL=postgres://test',
    '.env.staging': 'APP=core-staging',
    '.env.production': 'APP=core-prod',
  };
  const testHierarchy = loadEnvHierarchy(envFiles, { mode: 'test', processEnv: { RUNTIME_FLAG: '1' } });
  expect(testHierarchy.loadedFiles).toEqual(['.env', '.env.test']);
  expect(testHierarchy.env.DB_URL).toBe('postgres://test');
  expect(testHierarchy.env.GREET).toBe('hi core-test');
  expect(testHierarchy.provenance.RUNTIME_FLAG).toBe('process.env');

  const prodHierarchy = loadEnvHierarchy(envFiles, { mode: 'production' });
  expect(prodHierarchy.warnings.length).toBe(1);
  expect(prodHierarchy.env.APP).toBe('core-prod');

  // 5. Client/public env prefix guard, redaction & parity check + enhanced defineEnv array/object coercion
  expect(isSensitiveEnvKey('JWT_SECRET')).toBe(true);
  expect(isSensitiveEnvKey('APP_TITLE')).toBe(false);
  const redacted = redactEnvValues({ APP_TITLE: 'Studio', DATABASE_URL: 'pg://user:pass@h', API_TOKEN: 'abc' });
  expect(redacted.APP_TITLE).toBe('Studio');
  expect(redacted.API_TOKEN).toBe('[REDACTED]');

  const safeClient = pickClientEnv(
    { VALDEVRA_PUBLIC_API_URL: 'https://api.valdevra.dev', SERVER_SECRET: 'xyz' },
    { stripPrefix: true }
  );
  expect(safeClient).toEqual({ API_URL: 'https://api.valdevra.dev' });
  expect(() => pickClientEnv({ VALDEVRA_PUBLIC_API_SECRET: 'oops' })).toThrow(ValdevraEnvError);

  const parity = auditEnvParity(['PORT', 'API_KEY', 'OPTIONAL_FLAG'], { PORT: '3000', API_KEY: '' });
  expect(parity.valid).toBe(false);
  expect(parity.missingKeys).toEqual(['OPTIONAL_FLAG']);
  expect(parity.emptyKeys).toEqual(['API_KEY']);

  const parsedEnv = defineEnv(
    {
      PORT: v.number().int().min(1),
      DEBUG: v.boolean(),
      ORIGINS: v.array(v.string()),
      LIMITS: v.object({ rpm: v.number().int() }),
    },
    {
      PORT: '4200',
      DEBUG: 'yes',
      ORIGINS: 'https://a.dev, https://b.dev',
      LIMITS: '{"rpm":120}',
    }
  );
  expect(parsedEnv).toEqual({
    PORT: 4200,
    DEBUG: true,
    ORIGINS: ['https://a.dev', 'https://b.dev'],
    LIMITS: { rpm: 120 },
  });

  // 6. Schema-validated ConfigStore: inheritance, environment layers, envBindings, public/build/server split, atomic overrides, freeze & provenance
  const AppSchema = v.object({
    appName: v.string().min(2),
    server: v.object({
      port: v.number().int().min(1000).max(65535),
      corsOrigins: v.array(v.string()),
    }),
    public: v.object({
      siteName: v.string(),
      analyticsEnabled: v.boolean(),
    }),
    auth: v.object({
      jwtSecret: v.string().min(8),
      tokenTtlSec: v.number().int().default(3600),
    }),
    flags: v.record(v.boolean()),
  });

  const configDef = defineConfigSchema(AppSchema, {
    appName: 'valdevra-default',
    server: { port: 3000, corsOrigins: ['http://localhost:3000'] },
    public: { siteName: 'Valdevra Default', analyticsEnabled: false },
    auth: { jwtSecret: 'default_secret_123', tokenTtlSec: 1800 },
    flags: { darkMode: true },
  });

  const envUpdates: number[] = [];
  const store = configDef.createStore({
    environment: 'staging',
    extends: [{ public: { siteName: 'Valdevra Preset' }, flags: { betaNav: false } }],
    base: { appName: 'valdevra-cloud' },
    build: { public: { analyticsEnabled: true } },
    environments: {
      staging: {
        server: { port: 4000, corsOrigins: ['https://staging.valdevra.dev'] },
        flags: { betaNav: true },
      },
      production: {
        server: { port: 8443, corsOrigins: ['https://valdevra.dev'] },
      },
    },
    envBindings: {
      'server.port': { env: 'PORT', parser: 'integer' },
      'server.corsOrigins': { env: 'CORS_ORIGINS', parser: 'csv' },
      'auth.jwtSecret': { env: 'JWT_SECRET', secret: true },
    },
    envSource: {
      PORT: '4500',
      JWT_SECRET: 'staging_super_secret_key',
    },
    publicPaths: ['appName'],
  });

  const stopSub = store.subscribe((next) => {
    envUpdates.push(next.server.port);
  });

  expect(store.environment).toBe('staging');
  expect(store.get().server.port).toBe(4500);
  expect(store.get().flags).toEqual({ darkMode: true, betaNav: true });
  expect(store.getAt<string>('appName')).toBe('valdevra-cloud');

  // Public vs build vs secret redaction
  const pubCfg = store.getPublicConfig() as { appName: string; public: { siteName: string; analyticsEnabled: boolean }; auth?: unknown };
  expect(pubCfg.appName).toBe('valdevra-cloud');
  expect(pubCfg.public.siteName).toBe('Valdevra Preset');
  expect(pubCfg.public.analyticsEnabled).toBe(true);
  expect(pubCfg.auth).toBeUndefined();
  expect(store.getBuildConfig()).toEqual({ public: { analyticsEnabled: true } });

  const safeSnapshot = store.toSafeJson() as { auth: { jwtSecret: string; tokenTtlSec: number } };
  expect(safeSnapshot.auth.jwtSecret).toBe('[REDACTED]');
  expect(safeSnapshot.auth.tokenTtlSec).toBe(1800);

  // Layer provenance explanation
  const portExplain = store.explain('server.port');
  expect(portExplain?.source).toBe('env-var');
  expect(portExplain?.envVar).toBe('PORT');
  expect(portExplain?.value).toBe(4500);
  const secretExplain = store.explain('auth.jwtSecret');
  expect(secretExplain?.secret).toBe(true);
  expect(secretExplain?.value).toBe('[REDACTED]');

  // Atomic validation rollback on invalid override
  expect(() => store.setOverride('server.port', 80)).toThrow(ValdevraConfigError);
  expect(store.get().server.port).toBe(4500);

  // Valid runtime override + diffConfig redaction + reload + reset + freeze
  const beforeCfg = store.get();
  const afterOverride = store.setOverride('server.port', 4600);
  expect(afterOverride.server.port).toBe(4600);
  expect(envUpdates).toEqual([4600]);

  const diffs = diffConfig(beforeCfg, { ...afterOverride, auth: { ...afterOverride.auth, jwtSecret: 'rotated_secret_999' } }, ['auth.jwtSecret']);
  expect(diffs).toHaveLength(2);
  const secDiff = diffs.find((d) => d.path === 'auth.jwtSecret');
  expect(secDiff?.secret).toBe(true);
  expect(secDiff?.after).toBe('[REDACTED]');

  store.resetOverrides();
  expect(store.get().server.port).toBe(4500);

  store.reload({ PORT: '4700', CORS_ORIGINS: 'https://edge1.dev, https://edge2.dev', JWT_SECRET: 'reloaded_secret_key' });
  expect(store.get().server.port).toBe(4700);
  expect(store.get().server.corsOrigins).toEqual(['https://edge1.dev', 'https://edge2.dev']);
  stopSub();

  const diag = store.diagnose();
  expect(diag.valid).toBe(true);
  expect(diag.secretPaths).toContain('auth.jwtSecret');
  expect(diag.publicPaths).toContain('appName');

  // Freeze blocks subsequent mutations
  store.freeze();
  expect(store.isFrozen()).toBe(true);
  expect(() => store.setOverride('server.port', 5000)).toThrow(ValdevraConfigError);

  // Public secret-leak barrier
  const leakyStore = createConfigStore({
    schema: v.object({ apiSecret: v.string() }),
    base: { apiSecret: 'topsecret' },
    publicPaths: ['apiSecret'],
    secretPaths: ['apiSecret'],
  });
  expect(leakyStore.diagnose().warningCount).toBe(1);
  expect(() => leakyStore.getPublicConfig()).toThrow(ValdevraConfigError);

  // Production unfrozen warning & prototype-pollution safe mergeConfigLayers
  const prodStore = createConfigStore({
    schema: v.object({ name: v.string() }),
    environment: 'production',
    base: { name: 'prod-service' },
  });
  expect(prodStore.diagnose().warnings.some((w) => w.code === 'CFG_UNFROZEN_IN_PROD')).toBe(true);
  const merged = mergeConfigLayers({ a: { x: 1 }, list: [1, 2] }, JSON.parse('{"a":{"y":2},"__proto__":{"evil":true},"list":[3]}'));
  expect(merged).toEqual({ a: { x: 1, y: 2 }, list: [3] });
  expect(({} as Record<string, unknown>).evil).toBeUndefined();

  // StandardSchemaV1 compatibility check
  const stdSchema = {
    '~standard': {
      version: 1 as const,
      vendor: 'custom-standard',
      validate: (raw: unknown) => {
        const obj = raw as { port?: number; envName?: string } | null;
        if (!obj || typeof obj.port !== 'number' || typeof obj.envName !== 'string') {
          return { issues: [{ message: 'Expected { port, envName }', path: ['port'] }] };
        }
        return { value: { port: obj.port, envName: obj.envName } };
      },
    },
  };
  const stdStore = createConfigStore({
    schema: stdSchema,
    base: { port: 3001, envName: 'std' },
  });
  expect(stdStore.get()).toEqual({ port: 3001, envName: 'std' });
});

test('@valdevra/core Phase 34: Caching Infrastructure (LRU memory adapter, Redis scan/O(1) tags, tiered L1/L2, sliding TTL, request memoization, registry & health)', async () => {
  // 1. Memory CacheAdapter: true LRU promotion, maxMemoryBytes cap, clone isolation, mget/mset/keys/delByPrefix/ttl
  let clockMs = 100_000;
  const mem = createMemoryCacheAdapter({
    maxEntries: 3,
    maxMemoryBytes: 512,
    cloneValues: true,
    now: () => clockMs,
  });
  await mem.set('a', { count: 1 }, 10);
  await mem.set('b', { count: 2 }, 10);
  await mem.set('c', { count: 3 }, 10);

  // Access 'a' -> promotes to MRU so 'b' becomes LRU
  const gotA = await mem.get<{ count: number }>('a');
  assert.deepEqual(gotA, { count: 1 });
  gotA!.count = 999; // cloneValues protects stored entry
  assert.equal((await mem.get<{ count: number }>('a'))?.count, 1);

  await mem.set('d', { count: 4 }, 10);
  assert.equal(await mem.has('b'), false); // LRU evicted
  assert.equal(await mem.has('a'), true);

  // Oversized single entry skips storage without polluting or breaking cache
  await mem.set('huge', 'x'.repeat(1000));
  assert.equal(await mem.has('huge'), false);

  await mem.mset?.([
    { key: 'user:1', value: 'Ada', ttlSeconds: 5 },
    { key: 'user:2', value: 'Grace', ttlSeconds: 15 },
  ]);
  const multi = await mem.mget?.(['user:1', 'missing', 'user:2']);
  assert.deepEqual(multi, ['Ada', null, 'Grace']);
  assert.equal(await mem.ttl?.('user:1'), 5);
  assert.deepEqual(await mem.keys?.('user:*'), ['user:1', 'user:2']);
  assert.equal(await mem.delByPrefix?.('user:'), 2);
  clockMs += 20_000;
  assert.equal(await mem.get('c'), null);
  assert.equal(await mem.ping?.(), true);
  assert.ok((mem.getStats?.().evictions ?? 0) >= 2);
  await mem.close?.();

  // 2. RedisLikeClient adapter: scan cursor loop, mget/mset, delByPrefix, keys, ttl, ping, quit
  const redisMap = new Map<string, { val: string; ttlSec: number }>();
  const redisSetCalls: unknown[][] = [];
  const mockRedis = adaptRedisLikeCache(
    {
      async get(key) {
        return redisMap.get(key)?.val ?? null;
      },
      async set(key, value, ...args) {
        redisSetCalls.push([key, ...args]);
        const exIdx = args.indexOf('EX');
        const ttlSec = exIdx >= 0 ? Number(args[exIdx + 1]) : -1;
        redisMap.set(key, { val: value, ttlSec });
        return 'OK';
      },
      async del(...keys) {
        let count = 0;
        for (const k of keys) {
          if (redisMap.delete(k)) count += 1;
        }
        return count;
      },
      async mget(...keys) {
        return keys.map((k) => redisMap.get(k)?.val ?? null);
      },
      async scan(cursor) {
        const allKeys = Array.from(redisMap.keys());
        const mid = Math.ceil(allKeys.length / 2);
        if (String(cursor) === '0') {
          return allKeys.length > 1 ? ['1', allKeys.slice(0, mid)] : ['0', allKeys];
        }
        return ['0', allKeys.slice(mid)];
      },
      async ttl(key) {
        return redisMap.has(key) ? redisMap.get(key)!.ttlSec : -2;
      },
      async ping() {
        return 'PONG';
      },
      async quit() {
        return 'OK';
      },
    },
    { prefix: 'vwf:', mode: 'ioredis' }
  );
  await mockRedis.mset?.([
    { key: 'ns:1', value: { v: 1 }, ttlSeconds: 30 },
    { key: 'ns:2', value: { v: 2 }, ttlSeconds: 30 },
    { key: 'other', value: { v: 3 } },
  ]);
  assert.deepEqual(await mockRedis.mget?.(['ns:1', 'ns:2', 'none']), [{ v: 1 }, { v: 2 }, null]);
  assert.equal(await mockRedis.ttl?.('ns:1'), 30);
  assert.equal(await mockRedis.ttl?.('none'), null);
  assert.equal(await mockRedis.ping?.(), true);
  assert.equal((await mockRedis.keys?.('ns:*'))?.length, 3);
  assert.ok((await mockRedis.delByPrefix?.('ns:'))! >= 1);
  assert.ok(redisSetCalls.some((c) => c.includes('EX')));

  // 3. Deterministic canonical buildCacheKey & cycle-safe estimateCacheEntryBytes
  const k1 = buildCacheKey(['users', { b: 2, a: 1, dt: new Date('2026-01-01T00:00:00Z') }, new Uint8Array([1, 2, 3])], {
    namespace: 'api',
    version: '2',
  });
  const k2 = buildCacheKey(['users', { a: 1, dt: new Date('2026-01-01T00:00:00Z'), b: 2 }, new Uint8Array([1, 2, 3])], {
    namespace: 'api',
    version: '2',
  });
  assert.equal(k1, k2);
  assert.ok(k1.startsWith('api:v2:users:'));
  const cyc: Record<string, unknown> = { label: 'loop' };
  cyc.self = cyc;
  assert.ok(estimateCacheEntryBytes(cyc) > 32);

  // 4. TagCache upgrades: sliding TTL, clone isolation, memory cap, onEvict, pruneExpired, tracked SWR, inspect
  let tagNow = 50_000;
  const evictions: Array<{ key: string; reason: string }> = [];
  const tagCache = createTagCache({
    maxEntries: 5,
    maxMemoryBytes: 600,
    defaultTtlMs: 1_000,
    ttlStrategy: 'sliding',
    cloneOnRead: true,
    cloneOnWrite: true,
    now: () => tagNow,
    onEvict: ({ key, reason }) => evictions.push({ key, reason }),
  });
  const origObj = { nested: { ok: true } };
  tagCache.set('slide', origObj, { tags: ['t:slide'] });
  origObj.nested.ok = false; // cloneOnWrite shields stored object
  tagNow += 700; // within 1000ms -> sliding read extends deadline to +1000ms
  const read1 = tagCache.get<{ nested: { ok: boolean } }>('slide');
  assert.equal(read1.hit, true);
  assert.equal(read1.value?.nested.ok, true);
  tagNow += 600; // 1300ms total since write, 600ms since read -> still alive because sliding!
  assert.equal(tagCache.get('slide').hit, true);
  tagNow += 1_500;
  assert.equal(tagCache.pruneExpired(), 1);
  assert.ok(evictions.some((e) => e.key === 'default:slide' && e.reason === 'expired'));

  // Tracked SWR + waitForRevalidations + inspect
  let bgRev = 1;
  tagCache.set('swr-item', { rev: 1 }, { ttlMs: 100, swrMs: 500, tags: ['swr-tag'] });
  tagNow += 200; // expired into SWR window
  const swrCall = await tagCache.getOrSet(
    'swr-item',
    async () => {
      bgRev += 1;
      await new Promise((r) => setTimeout(r, 10));
      return { rev: bgRev };
    },
    { ttlMs: 1000, swrMs: 500, tags: ['swr-tag'] }
  );
  assert.equal(swrCall.source, 'swr');
  assert.equal(swrCall.value.rev, 1);
  await tagCache.waitForRevalidations();
  const refreshed = tagCache.get<{ rev: number }>('swr-item');
  assert.equal(refreshed.hit, true);
  assert.equal(refreshed.value?.rev, 2);
  const tagInspect = tagCache.inspect();
  assert.equal(tagInspect.kind, 'tag-lru');
  assert.equal(tagInspect.topTags[0]?.tag, 'swr-tag');
  tagCache.dispose();

  // 5. DistributedCache: O(1) distributed tag & namespace invalidation + SWR + inspect
  const sharedMem = createMemoryCacheAdapter({ maxEntries: 100 });
  const distA = createDistributedCache({ adapter: sharedMem, namespace: 'catalog', defaultTtlMs: 5_000, defaultSwrMs: 2_000 });
  const distB = createDistributedCache({ adapter: sharedMem, namespace: 'catalog', defaultTtlMs: 5_000, defaultSwrMs: 2_000 });

  await distA.set('item:42', { price: 19 }, { tags: ['product:42', 'dept:shoes'] });
  assert.deepEqual((await distB.get<{ price: number }>('item:42')).value, { price: 19 });

  // Node B bumps tag version once -> Node A's subsequent get rejects stale envelope without key scanning!
  await distB.invalidateTag('dept:shoes');
  assert.equal((await distA.get('item:42')).hit, false);
  await distA.set('item:99', { price: 50 }, { tags: ['dept:hats'] });
  await distB.invalidateNamespace('catalog');
  assert.equal((await distA.get('item:99')).hit, false);

  // 6. TieredCache: L1 -> L2 read-through, L2->L1 backfill & synchronized invalidation
  const tiered = createTieredCache({
    l1Options: { maxEntries: 8, cloneOnRead: true },
    l2: sharedMem,
    l1TtlMs: 5_000,
    namespace: 'profiles',
  });
  let dbReads = 0;
  const firstRead = await tiered.getOrSet(
    'u:1',
    async () => {
      dbReads += 1;
      return { id: 'u_1', role: 'admin' };
    },
    { ttlMs: 30_000, tags: ['user:1'] }
  );
  assert.equal(firstRead.source, 'miss');
  assert.equal((await tiered.getOrSet('u:1', async () => ({ id: 'x', role: 'x' }))).source, 'l1');

  // Drop L1 only -> must transparently read from L2 and backfill L1
  tiered.l1.clear();
  const l2Fallback = await tiered.getOrSet('u:1', async () => {
    dbReads += 1;
    return { id: 'x', role: 'x' };
  });
  assert.equal(l2Fallback.source, 'l2');
  assert.equal(dbReads, 1);
  assert.equal((await tiered.get('u:1')).tier, 'l1');

  await tiered.invalidateTag('user:1');
  assert.equal((await tiered.get('u:1')).hit, false);

  // 7. RequestCache: single-request loader deduplication + dispose
  const reqCache = createRequestCache({ cloneValues: true });
  let reqLoads = 0;
  const [rc1, rc2] = await Promise.all([
    reqCache.getOrCompute(['user', { id: 7 }], async () => {
      reqLoads += 1;
      await new Promise((r) => setTimeout(r, 10));
      return { id: 7, name: 'Ada' };
    }),
    reqCache.getOrCompute(['user', { id: 7 }], async () => {
      reqLoads += 1;
      return { id: 7, name: 'Nope' };
    }),
  ]);
  assert.equal(reqLoads, 1);
  assert.equal(rc1.source === 'miss' && rc2.source === 'deduped', true);
  assert.equal((await reqCache.getOrCompute(['user', { id: 7 }], () => ({ id: 0, name: '' }))).source, 'hit');
  reqCache.dispose();

  // 8. CacheRegistry + Health Probes (healthy / degraded / unhealthy)
  const nearFullL1 = createTagCache({ maxEntries: 10, maxMemoryBytes: 200 });
  nearFullL1.set('k', 'x'.repeat(40)); // ~146B / 200B = 73% >= 70%
  const failingAdapter = createMemoryCacheAdapter();
  failingAdapter.ping = async () => false;

  const registry = createCacheRegistry();
  registry.register('primary', tiered);
  registry.register('nearFull', nearFullL1);
  registry.register('broken', failingAdapter);
  assert.equal(registry.require('primary'), tiered);
  assert.equal((await checkCacheHealth(tiered, { name: 'primary' })).status, 'healthy');
  const degradedReport = await checkCacheHealth(nearFullL1, { name: 'nearFull', maxMemoryRatio: 0.7 });
  assert.equal(degradedReport.status, 'degraded');

  const allHealth = await registry.checkAllHealth();
  assert.equal(allHealth.status, 'unhealthy');
  assert.equal(allHealth.ok, false);
  const healthProbe = createCacheHealthProbe(tiered, { name: 'tiered-probe' });
  assert.equal((await healthProbe()).ok, true);
  assert.ok(Object.keys(await registry.inspectAll()).length === 3);
  await registry.invalidateTagAll('any');
  await registry.closeAll();
});

test('@valdevra/core Phase 35: Typed routes, query state, middleware, lazy retry, SWR tag cache, optimistic rollback, bindBrowserRouter & Fetch dispatcher', async () => {
  // 1. Typed route params extraction, basePath & search param engine
  type ProjectRouteParams = ExtractRouteParams<'/(workspace)/orgs/:orgId/projects/:projectId/[[...slug]]'>;
  type EditParams = ExtractRouteParams<'/(dashboard)/orgs/:orgId/items/:itemId?'>;
  const _checkEdit: EditParams = { orgId: 'acme' };
  assert.equal(_checkEdit.orgId, 'acme');
  const _unusedSlugCheck: keyof ProjectRouteParams = 'orgId';
  assert.equal(_unusedSlugCheck, 'orgId');

  const userRoute = defineTypedRoute({
    path: '/(admin)/users/:userId',
    name: 'admin-user',
    meta: { title: 'User Profile' },
    loader: ({ params }) => ({ userId: params.userId }),
  });
  assert.equal(userRoute.pattern, '/(admin)/users/:userId');
  assert.equal(userRoute.href({ userId: 'u 42' }, { tab: ['roles', 'audit'], page: 2 }), '/users/u%2042?tab=roles&tab=audit&page=2');
  assert.equal(resolveRouteHref(userRoute, { userId: 'u7' }, { view: 'full' }, { basePath: '/console/' }), '/console/users/u7?view=full');

  const parsedQs = parseSearchParams('?tag=alpha&tag=beta&q=hello+world');
  assert.deepEqual(parsedQs, { tag: ['alpha', 'beta'], q: 'hello world' });
  assert.deepEqual(flattenSearchParams(parsedQs), { tag: 'beta', q: 'hello world' });
  assert.equal(serializeSearchParams({ b: 2, a: ['x', 'y'], skip: undefined }, { sort: true }), 'a=x&a=y&b=2');

  assert.equal(normalizeBasePath('/app///'), '/app');
  assert.deepEqual(stripBasePath('/app/users/1?x=1', '/app'), { path: '/users/1?x=1', matchedBasePath: true });
  assert.equal(withBasePath('/users/1', '/app'), '/app/users/1');

  assert.equal(isSafeRedirectTarget('/dashboard'), true);
  assert.equal(isSafeRedirectTarget('//evil.example/phish'), false);
  assert.equal(isSafeRedirectTarget('javascript:alert(1)'), false);
  assert.equal(isSafeRedirectTarget('https://trusted.valdevra.dev/ok', { allowedOrigins: ['https://trusted.valdevra.dev'] }), true);
  assert.equal(isSafeRedirectTarget('https://untrusted.example/x'), false);

  // 2. Onion middleware, open redirect blocking, lazy route hydration retry, loader dedupe & retry, SWR + tags, optimistic rollback
  let nowMs = 10_000;
  let lazyAttempts = 0;
  let itemLoaderCalls = 0;
  let dashboardLoaderCalls = 0;
  let serverTitle = 'Initial Title';

  const mwEvents: string[] = [];
  const dashboardRoute = defineTypedRoute({
    path: '/dashboard',
    name: 'dashboard',
    meta: { title: 'Dashboard', tags: ['app'] },
    middleware: [
      async (ctx, next) => {
        mwEvents.push('outer:before');
        ctx.locals.role = 'admin';
        const res = await next();
        mwEvents.push('outer:after');
        return res;
      },
      async (ctx, next) => {
        if (ctx.query.block === '1') return ctx.block('Blocked by middleware');
        if (ctx.query.redir === 'evil') return ctx.redirect('//evil.example');
        if (ctx.query.redir === 'users') return ctx.redirect('/users/99', 302);
        mwEvents.push('inner:run');
        return next();
      },
    ],
    loader: async ({ locals, query }) => {
      dashboardLoaderCalls += 1;
      await new Promise((r) => setTimeout(r, 8));
      return { role: locals?.role, filter: query.filter ?? 'all', title: serverTitle, loads: dashboardLoaderCalls };
    },
    action: async ({ payload }) => {
      const body = payload as { fail?: boolean; nextTitle?: string };
      if (body.fail) {
        throw new Error('Action persistence error');
      }
      if (body.nextTitle) serverTitle = body.nextTitle;
      return { updated: true, title: serverTitle };
    },
  });

  const retryItemRoute = defineTypedRoute({
    path: '/items/:id',
    name: 'item-detail',
    cache: {
      ttlMs: 100,
      staleWhileRevalidateMs: 500,
      tags: ({ params }) => ['items', `item:${params.id}`],
    },
    retry: { maxAttempts: 2, delayMs: 2 },
    lazy: async () => {
      lazyAttempts += 1;
      if (lazyAttempts === 1) {
        throw new Error('Transient chunk fetch failure');
      }
      return {
        default: {
          meta: { title: 'Item Detail' },
          loader: async ({ params }) => {
            itemLoaderCalls += 1;
            if (itemLoaderCalls === 1) {
              throw new Error('Transient backend hiccup');
            }
            return { id: params.id, rev: itemLoaderCalls };
          },
        },
      };
    },
  });

  const routes = [
    dashboardRoute,
    userRoute,
    retryItemRoute,
    defineTypedRoute({ path: '/old', name: 'old-alias', redirectTo: { to: '/dashboard', status: 301 } }),
  ];

  const manifest = generateRouteManifest(routes, { basePath: '/app' });
  assert.equal(manifest.basePath, '/app');
  assert.equal(manifest.stats.totalRoutes, 4);
  assert.equal(manifest.stats.redirectsCount, 1);
  assert.ok(manifest.routes.some((r) => r.name === 'item-detail' && r.hasLazy && r.publicPath === '/app/items/:id'));

  const router = createRouter(routes, {
    basePath: '/app',
    maxPrefetchEntries: 3,
    dedupeLoaders: true,
    now: () => nowMs,
  });

  const phasesObserved: string[] = [];
  const unsubTransition = router.onTransition((t) => phasesObserved.push(t.phase));

  // Initial lazy load fails once, second call must retry lazy hydration cleanly and retry loader failure once
  const firstLazyFail = await router.navigate('/items/7');
  assert.equal(firstLazyFail.status, 'error');
  assert.match(firstLazyFail.error ?? '', /Transient chunk fetch failure/);

  const recoveredItem = await router.navigate('/items/7');
  assert.equal(recoveredItem.status, 'matched');
  assert.equal((recoveredItem.data as { rev: number }).rev, 2);
  assert.equal(recoveredItem.metaTitle, 'Item Detail');
  assert.ok(phasesObserved.includes('resolving'));
  assert.ok(phasesObserved.includes('loading'));
  assert.ok(phasesObserved.includes('idle'));

  // SWR hit when elapsed between 100ms (ttl) and 600ms (ttl + swr), then background revalidation updates rev
  nowMs += 150;
  const swrHit = await router.navigate('/items/7');
  assert.equal(swrHit.fromCache, true);
  assert.equal((swrHit.data as { rev: number }).rev, 2);
  await router.waitForBackgroundRevalidations();
  const refreshedCache = await router.navigate('/items/7');
  assert.equal((refreshedCache.data as { rev: number }).rev, 3);

  // Tag invalidation purges tagged cache entries
  assert.equal(router.invalidateTag('item:7'), 1);
  const afterInvalidate = await router.navigate('/items/7');
  assert.equal((afterInvalidate.data as { rev: number }).rev, 4);

  // Bounded LRU cache eviction check (maxPrefetchEntries = 3)
  await router.prefetch('/users/1');
  await router.prefetch('/users/2');
  await router.prefetch('/users/3');
  assert.ok(router.getPrefetchStats().cachedEntries <= 3);
  assert.ok(router.getPrefetchStats().evictions >= 1);

  // Middleware locals, redirect, block, and open-redirect rejection
  const dashState = await router.navigate('/dashboard?filter=active');
  assert.equal(dashState.status, 'matched');
  assert.equal((dashState.data as { role: string }).role, 'admin');
  assert.deepEqual(mwEvents, ['outer:before', 'inner:run', 'outer:after']);

  const mwRedirected = await router.navigate('/dashboard?redir=users');
  assert.equal(mwRedirected.path, '/users/99');
  assert.equal(mwRedirected.redirectStatus, 302);

  const mwBlocked = await router.navigate('/dashboard?block=1');
  assert.equal(mwBlocked.status, 'blocked');

  const mwUnsafe = await router.navigate('/dashboard?redir=evil');
  assert.equal(mwUnsafe.status, 'error');
  assert.match(mwUnsafe.error ?? '', /unsafe/i);

  // Reactive query updates
  await router.navigate('/dashboard?filter=open');
  await router.patchQuery({ page: 3, filter: 'closed' });
  assert.equal(router.query.get().page, '3');
  assert.equal(router.query.get().filter, 'closed');
  await router.setQuery({ tab: 'metrics' }, { replace: true });
  assert.deepEqual(router.query.get(), { tab: 'metrics' });

  // Named route lookup + basePath href
  assert.equal(router.findRoute('admin-user')?.name, 'admin-user');
  assert.equal(router.href('admin-user', { userId: 'alice' }, { view: '1' }, { includeBasePath: true }), '/app/users/alice?view=1');

  // Optimistic update + automatic rollback on failure
  let rolledBackCalled = false;
  const baselineTitle = (router.current.get().data as { title: string }).title;
  const failedAction = await router.submitAction(
    '/dashboard',
    { fail: true },
    {
      optimistic: (curr) => ({ ...(curr.data as Record<string, unknown>), title: 'Optimistic Temp' }),
      onRollback: () => {
        rolledBackCalled = true;
      },
    }
  );
  assert.equal(failedAction.ok, false);
  assert.equal(failedAction.rolledBack, true);
  assert.equal(rolledBackCalled, true);
  assert.equal((router.current.get().data as { title: string }).title, baselineTitle);

  // Successful optimistic mutation + active route revalidation
  const okAction = await router.submitAction('/dashboard', { nextTitle: 'Committed Title' });
  assert.equal(okAction.ok, true);
  assert.equal((router.current.get().data as { title: string }).title, 'Committed Title');
  unsubTransition();

  // 3. Browser History & Link Interception Adapter (`bindBrowserRouter`)
  const winListeners = new Map<string, Set<(ev: any) => void>>();
  const docListeners = new Map<string, Set<(ev: any) => void>>();
  const historyRecords: Array<{ mode: 'push' | 'replace'; state: unknown; url: string }> = [];
  const scrollCalls: Array<{ x: number; y: number }> = [];
  const mockLocation = { pathname: '/app/dashboard', search: '', hash: '', origin: 'https://valdevra.test' };
  const mockHistory = {
    state: null as unknown,
    pushState(data: unknown, _u: string, url?: string | URL | null) {
      this.state = data;
      const u = String(url ?? '/');
      const [pAndQ, hPart] = u.split('#');
      const [pPart, qPart] = pAndQ.split('?');
      mockLocation.pathname = pPart;
      mockLocation.search = qPart ? `?${qPart}` : '';
      mockLocation.hash = hPart ? `#${hPart}` : '';
      historyRecords.push({ mode: 'push', state: data, url: u });
    },
    replaceState(data: unknown, _u: string, url?: string | URL | null) {
      this.state = data;
      const u = String(url ?? '/');
      const [pAndQ, hPart] = u.split('#');
      const [pPart, qPart] = pAndQ.split('?');
      mockLocation.pathname = pPart;
      mockLocation.search = qPart ? `?${qPart}` : '';
      mockLocation.hash = hPart ? `#${hPart}` : '';
      historyRecords.push({ mode: 'replace', state: data, url: u });
    },
    back() {},
    forward() {},
  };
  const mockDoc = {
    title: '',
    addEventListener(type: string, fn: (ev: any) => void) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      docListeners.get(type)?.delete(fn);
    },
  };
  const mockWin: BrowserWindowLike = {
    location: mockLocation,
    history: mockHistory,
    document: mockDoc,
    navigator: { connection: { saveData: false } },
    scrollX: 0,
    scrollY: 240,
    scrollTo(x: number, y: number) {
      mockWin.scrollX = x;
      mockWin.scrollY = y;
      scrollCalls.push({ x, y });
    },
    addEventListener(type: string, fn: (ev: any) => void) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      winListeners.get(type)?.delete(fn);
    },
  };

  function makeAnchor(attrs: Record<string, string | null>): BrowserElementLike {
    const el: BrowserElementLike = {
      tagName: 'A',
      getAttribute: (name) => (name in attrs ? attrs[name] : null),
      hasAttribute: (name) => name in attrs && attrs[name] !== null,
      closest: () => el,
    };
    return el;
  }

  const browserBinding = bindBrowserRouter(router, {
    window: mockWin,
    prefetchOn: 'intent',
    scrollRestoration: 'auto',
  });
  const firstEntryState = mockHistory.state as { __vwfEntryId: number };
  assert.equal(typeof firstEntryState.__vwfEntryId, 'number');

  // Hovering link with data-valdevra-prefetch pre-warms route cache
  const prefLink = makeAnchor({ href: '/app/users/501', 'data-valdevra-prefetch': '' });
  for (const fn of docListeners.get('mouseover') ?? []) {
    fn({ target: prefLink });
  }
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(browserBinding.getStats().prefetches, 1);

  // SaveData mode skips prefetching
  mockWin.navigator!.connection!.saveData = true;
  for (const fn of docListeners.get('mouseover') ?? []) {
    fn({ target: makeAnchor({ href: '/app/users/502', 'data-valdevra-prefetch': '' }) });
  }
  assert.equal(browserBinding.getStats().prefetches, 1);

  // Clicking internal link prevents default, navigates, pushes history & updates document.title
  let prevented = false;
  const clickEv: BrowserMouseEventLike = {
    button: 0,
    target: prefLink,
    preventDefault() {
      prevented = true;
    },
  };
  for (const fn of docListeners.get('click') ?? []) fn(clickEv);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(prevented, true);
  assert.equal(browserBinding.getStats().linkClicks, 1);
  assert.equal(mockLocation.pathname, '/app/users/501');
  assert.equal(mockDoc.title, 'User Profile');
  assert.equal(browserBinding.getScrollPosition(firstEntryState.__vwfEntryId)?.y, 240);

  // External / target=_blank / ctrl+click / download links must NOT be intercepted
  for (const skipAnchor of [
    makeAnchor({ href: 'https://other.example/out' }),
    makeAnchor({ href: '/app/dashboard', target: '_blank' }),
    makeAnchor({ href: '/app/dashboard', download: 'file.csv' }),
    makeAnchor({ href: '/app/dashboard', rel: 'external' }),
  ]) {
    let skippedPrevented = false;
    for (const fn of docListeners.get('click') ?? []) {
      fn({ button: 0, target: skipAnchor, preventDefault: () => { skippedPrevented = true; } });
    }
    assert.equal(skippedPrevented, false);
  }
  let modPrevented = false;
  for (const fn of docListeners.get('click') ?? []) {
    fn({ button: 0, metaKey: true, target: prefLink, preventDefault: () => { modPrevented = true; } });
  }
  assert.equal(modPrevented, false);

  // Popstate restores original scroll coordinate
  mockLocation.pathname = '/app/dashboard';
  for (const fn of winListeners.get('popstate') ?? []) {
    fn({ state: firstEntryState });
  }
  await new Promise((r) => setTimeout(r, 25));
  assert.ok(scrollCalls.some((c) => c.y === 240));
  assert.equal(browserBinding.getStats().popstates, 1);

  browserBinding.unbind();
  assert.equal(winListeners.get('popstate')?.size ?? 0, 0);

  // 4. Web Fetch Route Request Handler & Concurrent Stateless Server Isolation + Remote Client
  let concurrentPeak = 0;
  let concurrentActive = 0;
  const ssrRouter = createRouter(
    [
      defineTypedRoute({
        path: '/ssr/:id',
        meta: { title: 'SSR Page', cacheControl: 'public, max-age=60' },
        loader: async ({ params }) => {
          concurrentActive += 1;
          concurrentPeak = Math.max(concurrentPeak, concurrentActive);
          await new Promise((r) => setTimeout(r, 15));
          concurrentActive -= 1;
          return { id: params.id };
        },
        action: async ({ params, payload }) => {
          const body = payload as { op?: string; to?: string };
          if (body.op === 'go') {
            return { redirectTo: body.to ?? `/ssr/${params.id}` } as unknown as { ok: boolean };
          }
          return { savedId: params.id, payload: body };
        },
        renderPage: ({ data }) => `<section>SSR:${(data as { id: string }).id}</section>`,
      }),
      defineTypedRoute({ path: '/legacy', redirectTo: { to: '/ssr/migrated', status: 301 } }),
      defineTypedRoute({ path: '/locked', guard: () => ({ allow: false, reason: 'Forbidden area' }) }),
    ],
    { basePath: '/web' }
  );

  const handler = createRouteRequestHandler(ssrRouter);

  // Concurrent SSR requests must both resolve cleanly without aborting each other
  const [r1, r2] = await Promise.all([
    handler(new Request('https://valdevra.test/web/ssr/one')),
    handler(new Request('https://valdevra.test/web/ssr/two')),
  ]);
  assert.equal(concurrentPeak, 2);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r1.headers.get('cache-control'), 'public, max-age=60');
  const html1 = await r1.text();
  const html2 = await r2.text();
  assert.ok(html1.includes('<section>SSR:one</section>'));
  assert.ok(html2.includes('<section>SSR:two</section>'));

  // HEAD request preserves headers & empty body
  const headRes = await handler(new Request('https://valdevra.test/web/ssr/one', { method: 'HEAD' }));
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), '');

  // Redirect, 403 blocked, 404 not found, 405 unsupported method
  const redirRes = await handler(new Request('https://valdevra.test/web/legacy'));
  assert.equal(redirRes.status, 301);
  assert.equal(redirRes.headers.get('location'), '/web/ssr/migrated');

  assert.equal((await handler(new Request('https://valdevra.test/web/locked'))).status, 403);
  assert.equal((await handler(new Request('https://valdevra.test/web/missing-route'))).status, 404);
  assert.equal((await handler(new Request('https://valdevra.test/web/ssr/one', { method: 'OPTIONS' }))).status, 405);

  const formActionRes = await handler(
    new Request('https://valdevra.test/web/ssr/form-item', {
      method: 'POST',
      headers: {
        origin: 'https://valdevra.test',
        host: 'valdevra.test',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: 'op=formSave&note=hello',
    })
  );
  assert.equal(formActionRes.status, 200);
  const formActionJson = (await formActionRes.json()) as { ok: boolean; data: { payload: { op: string; note: string } } };
  assert.equal(formActionJson.ok, true);
  assert.equal(formActionJson.data.payload.note, 'hello');

  const unsupportedRes = await handler(
    new Request('https://valdevra.test/web/ssr/one', {
      method: 'POST',
      headers: {
        origin: 'https://valdevra.test',
        host: 'valdevra.test',
        'content-type': 'application/xml',
      },
      body: '<xml />',
    })
  );
  assert.equal(unsupportedRes.status, 415);

  // CSRF rejects cross-site POST without same-origin or custom header
  const crossOriginPost = await handler(
    new Request('https://valdevra.test/web/ssr/one', {
      method: 'POST',
      headers: { origin: 'https://attacker.example', host: 'valdevra.test', 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'save' }),
    })
  );
  assert.equal(crossOriginPost.status, 403);

  // RemoteRouteClient performs deduped GET + CSRF-protected POST & JSON redirect handling
  let fetchCount = 0;
  const remoteClient = createRemoteRouteClient({
    baseUrl: 'https://valdevra.test',
    basePath: '/web',
    fetch: (input, init) => {
      fetchCount += 1;
      return handler(new Request(input, init));
    },
  });

  const [remA, remB] = await Promise.all([
    remoteClient.load<{ id: string }>('/ssr/shared'),
    remoteClient.load<{ id: string }>('/ssr/shared'),
  ]);
  assert.equal(fetchCount, 1);
  assert.equal(remA.data.id, 'shared');
  assert.equal(remB.data.id, 'shared');

  const actionSave = await remoteClient.submitAction<{ savedId: string }>('/ssr/9', { op: 'save' });
  assert.equal(actionSave.ok, true);
  assert.equal(actionSave.data?.savedId, '9');

  const actionRedir = await remoteClient.submitAction('/ssr/9', { op: 'go', to: '/ssr/next' });
  assert.equal(actionRedir.redirectTo, '/web/ssr/next');
});

test('@valdevra/core Phase 36: SafeWire serialization, parallel/deferred loaders, SWR reactive DataClient, RBAC/CSRF Actions & Forms bridge', async () => {
  // 1. SafeWire serialization + deserialization fidelity + security boundaries
  const sharedObj = { tag: 'shared-ref' };
  const cyclic: Record<string, unknown> = {
    undef: undefined,
    negZero: -0,
    notANum: Number.NaN,
    inf: Number.POSITIVE_INFINITY,
    negInf: Number.NEGATIVE_INFINITY,
    big: 90071992547409931234n,
    dt: new Date('2026-12-17T08:30:00.000Z'),
    url: new URL('https://valdevra.dev/docs?q=wire#top'),
    regex: /valdevra-\d+/gi,
    bytes: new Uint8Array([1, 2, 255]),
    map: new Map<unknown, unknown>([['a', sharedObj], [123, 'num']]),
    set: new Set<unknown>(['x', sharedObj]),
    scriptAttack: '</script><script>alert(1)</script>',
  };
  cyclic.self = cyclic;

  const wireStr = serializeWireData(cyclic);
  const decoded = deserializeWireData<Record<string, unknown>>(wireStr);
  assert.equal('undef' in decoded && decoded.undef, undefined);
  assert.equal(Object.is(decoded.negZero, -0), true);
  assert.equal(Number.isNaN(decoded.notANum as number), true);
  assert.equal(decoded.inf, Number.POSITIVE_INFINITY);
  assert.equal(decoded.negInf, Number.NEGATIVE_INFINITY);
  assert.equal(decoded.big, 90071992547409931234n);
  assert.equal((decoded.dt as Date).toISOString(), '2026-12-17T08:30:00.000Z');
  assert.equal((decoded.url as URL).href, 'https://valdevra.dev/docs?q=wire#top');
  assert.equal((decoded.regex as RegExp).source, 'valdevra-\\d+');
  assert.equal((decoded.regex as RegExp).flags, 'gi');
  assert.deepEqual(Array.from(decoded.bytes as Uint8Array), [1, 2, 255]);
  assert.equal(decoded.self, decoded);
  assert.equal((decoded.map as Map<unknown, unknown>).get(123), 'num');
  const setRef = Array.from((decoded.set as Set<unknown>).values()).find(
    (entry) => typeof entry === 'object' && entry !== null
  );
  assert.equal((decoded.map as Map<unknown, unknown>).get('a'), setRef);

  const htmlSafeWire = serializeWireDataForHtml({ xss: '</script><img src=x onerror=alert(1)>' });
  assert.equal(htmlSafeWire.includes('</script>'), false);
  assert.ok(deserializeWireData<{ xss: string }>(htmlSafeWire).xss.includes('</script>'));

  // Reject unserializable functions/symbols by default & block prototype pollution + depth/node bounds
  assert.throws(() => serializeWireData({ bad: () => 1 }), ValdevraDataError);
  assert.throws(
    () => deserializeWireData('{"$vwf":1,"pool":[["$Obj",[["__proto__",1]]],["$Obj",[["polluted",2]]],true]}'),
    /unsafe/i
  );
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.throws(() => serializeWireData({ a: { b: { c: 1 } } }, { maxDepth: 2 }), /maxDepth/i);
  assert.throws(() => serializeWireData([1, 2, 3, 4, 5], { maxNodes: 3 }), /maxNodes/i);

  // 2. Typed Loaders: loadParallel with shared AbortController propagation + loadSequential waterfall
  const outerAbort = new AbortController();
  let abortedObserved = false;
  await assert.rejects(
    () =>
      loadParallel(
        {
          fast: async () => 'ok',
          slow: async ({ signal: loaderSig }) => {
            loaderSig.addEventListener('abort', () => {
              abortedObserved = true;
            });
            await new Promise((r) => setTimeout(r, 60));
            return 'late';
          },
          boom: async () => {
            await new Promise((r) => setTimeout(r, 10));
            throw new Error('parallel-boom');
          },
        },
        { signal: outerAbort.signal }
      ),
    /parallel-boom/
  );
  assert.equal(abortedObserved, true);

  const waterfall = await loadSequential(
    [
      (acc) => ({ userId: `u_${acc.workspace}` }),
      (acc) => ({ greeting: `Hi ${acc.userId} @ ${acc.workspace}` }),
    ],
    { initial: { workspace: 'acme' } }
  );
  assert.equal(waterfall.greeting, 'Hi u_acme @ acme');

  // 3. Out-of-order Deferred Streaming (`deferData`, `streamDeferredData`, `consumeDeferredStream`)
  const env = deferData(
    { project: 'Valdevra Data', generatedAt: new Date('2026-12-17T00:00:00.000Z') },
    {
      slowOk: (async () => {
        await new Promise((r) => setTimeout(r, 25));
        return { score: 99, updated: new Date('2026-12-17T01:00:00.000Z') };
      })(),
      fastOk: (async () => {
        await new Promise((r) => setTimeout(r, 5));
        return ['fast-item'];
      })(),
      chunkErr: (async () => {
        await new Promise((r) => setTimeout(r, 12));
        throw new Error('Sensitive DB password leak');
      })(),
    }
  );
  assert.equal(isDeferredDataEnvelope(env), true);

  const streamedDef = streamDeferredData(env, { exposeErrors: false });
  const arrivalOrder: string[] = [];
  const consumed = await consumeDeferredStream<
    { project: string; generatedAt: Date },
    { slowOk: { score: number; updated: Date }; fastOk: string[]; chunkErr: unknown }
  >(streamedDef.stream, {
    onChunk: (key) => arrivalOrder.push(key),
  });
  assert.equal(consumed.critical.project, 'Valdevra Data');
  assert.equal(consumed.critical.generatedAt instanceof Date, true);
  assert.equal(consumed.slots.slowOk.get().status, 'pending');
  const summary = await consumed.done;
  assert.equal(arrivalOrder[0], 'fastOk'); // Fast finishes before slow!
  assert.deepEqual(consumed.slots.fastOk.get().data, ['fast-item']);
  assert.equal(consumed.slots.slowOk.get().status, 'resolved');
  assert.equal(consumed.slots.slowOk.get().data?.score, 99);
  assert.equal(consumed.slots.slowOk.get().data?.updated instanceof Date, true);
  assert.equal(consumed.slots.chunkErr.get().status, 'error');
  assert.equal(consumed.slots.chunkErr.get().error?.message.includes('password'), false);
  assert.deepEqual(summary.failedKeys, ['chunkErr']);

  // 4. Reactive DataClient: dedupe, retry, TTL+SWR, LRU cap, tag invalidation, optimistic rollback, SSR hydrate
  let clockMs = 50_000;
  let loaderHits = 0;
  const projectLoader = defineDataLoader<{ id: string }, { id: string; rev: number; ts: Date }>({
    id: 'project.detail',
    inputSchema: v.object({ id: v.string().min(1) }),
    cache: { ttlMs: 100, staleWhileRevalidateMs: 500 },
    retry: { maxAttempts: 2, delayMs: 2 },
    tags: (inp, out) => ['projects', `project:${inp.id}`, `rev:${out.rev}`],
    run: async ({ input }) => {
      loaderHits += 1;
      if (loaderHits === 1) {
        throw new Error('Transient read failure');
      }
      await new Promise((r) => setTimeout(r, 8));
      return { id: input.id, rev: loaderHits, ts: new Date(clockMs) };
    },
  });

  const dataClient = createDataClient({ maxEntries: 3, now: () => clockMs });
  // In-flight deduplication + automatic retry recovery
  const [f1, f2] = await Promise.all([
    dataClient.fetchLoader(projectLoader, { id: 'p1' }),
    dataClient.fetchLoader(projectLoader, { id: 'p1' }),
  ]);
  assert.equal(f1.data.rev, 2);
  assert.equal(f2.source, 'deduped');

  // Fresh cache hit
  const hitRes = await dataClient.fetchLoader(projectLoader, { id: 'p1' });
  assert.equal(hitRes.source, 'cache');

  // SWR hit + background revalidation updates active reactive handle
  const qHandle = dataClient.query(projectLoader, { id: 'p1' });
  assert.equal(qHandle.data.get()?.rev, 2);
  clockMs += 150;
  const swrRes = await dataClient.fetchLoader(projectLoader, { id: 'p1' });
  assert.equal(swrRes.source, 'swr');
  await dataClient.waitForBackgroundRevalidations();
  assert.equal(qHandle.data.get()?.rev, 3);
  assert.equal(qHandle.isStale.get(), false);

  // Optimistic update + rollback preserves snapshot cleanly
  const opt = dataClient.optimisticUpdate(
    projectLoader,
    (prev) => ({ ...(prev!), rev: 999 }),
    { input: { id: 'p1' } }
  );
  assert.equal(qHandle.data.get()?.rev, 999);
  opt.rollback();
  assert.equal(qHandle.data.get()?.rev, 3);

  // Tag invalidation live-revalidates active query handles, and purges unmounted cache entries
  assert.equal(await dataClient.invalidateTag('project:p1'), 1);
  assert.equal(qHandle.data.get()?.rev, 4);
  qHandle.dispose();
  assert.equal(await dataClient.invalidateTag('project:p1'), 1);
  assert.equal(dataClient.getQueryData(projectLoader, { id: 'p1' }), undefined);

  // Bounded LRU eviction (maxEntries = 3)
  const simpleLoader = defineDataLoader<{ k: string }, string>({
    id: 'simple.kv',
    cache: { ttlMs: 5000 },
    run: ({ input }) => `val:${input.k}`,
  });
  await dataClient.fetchLoader(simpleLoader, { k: 'a' });
  await dataClient.fetchLoader(simpleLoader, { k: 'b' });
  await dataClient.fetchLoader(simpleLoader, { k: 'c' });
  await dataClient.fetchLoader(simpleLoader, { k: 'd' });
  assert.ok(dataClient.getStats().entries <= 3);
  assert.ok(dataClient.getStats().evictions >= 1);

  // SSR SafeWire dehydrate & hydrate into fresh client preserving Date instance
  dataClient.setQueryData('hydrated:test', { when: new Date('2026-12-17T12:00:00.000Z') }, { tags: ['hyd'] });
  const dehydrated = dataClient.dehydrate();
  const browserDataClient = createDataClient({ now: () => clockMs });
  assert.ok(browserDataClient.hydrate(dehydrated) >= 1);
  const hydratedObj = browserDataClient.getQueryData<{ when: Date }>('hydrated:test');
  assert.equal(hydratedObj?.when instanceof Date, true);
  qHandle.dispose();

  // 5. Server Actions: CSRF HMAC, Request-Scoped DI disposal, Auth/RBAC, Input/Output Schemas, Open-Redirect Defense
  let actionScopeDisposed = false;
  const DbRepoToken = createToken<{ save(name: string): { id: string; name: string } }>('DbRepo');
  const app = createValdevraApp({ config: { appName: 'phase36-actions' } });
  app.container.register(
    DbRepoToken,
    () => ({
      save: (name: string) => ({ id: 'doc_1', name }),
      dispose: () => {
        actionScopeDisposed = true;
      },
    }),
    { lifetime: 'scoped' }
  );
  await app.start();

  const csrfMgr = createActionCsrfManager({ secret: 'phase36-csrf-secret', ttlSec: 60 });
  const csrfToken = await csrfMgr.issueToken('u_admin');
  assert.equal(await csrfMgr.verifyToken(csrfToken), true);
  assert.equal(await csrfMgr.verifyToken(`${csrfToken}tamper`), false);

  const createProjectRef = createActionRef<{ name: string; next?: string }, { id: string; name: string; savedAt: Date }>(
    'projects.create'
  );
  const createProjectAction = defineAction<{ name: string; next?: string }, { id: string; name: string; savedAt: Date }>({
    id: createProjectRef.id,
    inputSchema: v.object({
      name: v.string().trim().min(3),
      next: v.string().optional(),
    }),
    outputSchema: v.object({
      id: v.string(),
      name: v.string(),
      savedAt: v.date(),
    }),
    authRequired: true,
    requiredPermissions: ['projects:write'],
    tags: ['projects'],
    handler: (input, ctx) => {
      if (input.next) {
        return ctx.redirect(input.next, 303);
      }
      const repo = ctx.container!.resolve(DbRepoToken);
      const saved = repo.save(input.name);
      return { ...saved, savedAt: new Date(clockMs) };
    },
  });

  let currentUser: { id?: string; permissions?: string[] } | null = {
    id: 'u_admin',
    permissions: ['projects:write'],
  };

  const registry = createActionRegistry({
    actions: [createProjectAction],
    authenticate: () => currentUser,
  });
  // Direct registry execution verifies validation, auth, RBAC, and open-redirect defense
  const invalidReg = await registry.execute('projects.create', { name: 'x' }, { user: currentUser ?? undefined });
  assert.equal(invalidReg.ok, false);
  assert.equal(invalidReg.status, 400);
  assert.ok(typeof invalidReg.fieldErrors?.name === 'string');

  currentUser = null;
  assert.equal((await registry.execute('projects.create', { name: 'Valid' })).status, 401);

  currentUser = { id: 'u_viewer', permissions: ['projects:read'] };
  assert.equal((await registry.execute('projects.create', { name: 'Valid' })).status, 403);

  currentUser = { id: 'u_admin', permissions: ['projects:write'] };
  const openRedirBlocked = await registry.execute('projects.create', {
    name: 'Valid',
    next: '//attacker.example/steal',
  });
  assert.equal(openRedirBlocked.ok, false);
  assert.equal(openRedirBlocked.status, 400);

  // Scoped DI container attached & disposed cleanly through actionRegistry
  const appScopedRegistry = createActionRegistry({
    actions: [createProjectAction],
    authenticate: () => currentUser,
    createScope: () => app.container.createScope(),
  });

  const revalidated: string[] = [];
  const actionHandler = createActionHandler(appScopedRegistry, {
    basePath: '/_valdevra/actions',
    csrfManager: csrfMgr,
    requireCsrf: true,
    onRevalidateTag: (tag) => {
      revalidated.push(tag);
    },
  });

  // Cross-origin + missing CSRF rejected with 403
  const csrfReject = await actionHandler(
    new Request('https://valdevra.test/_valdevra/actions/projects.create', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Acme' }),
    })
  );
  assert.equal(csrfReject.status, 403);

  // Oversized body -> 413
  const smallCapHandler = createActionHandler(appScopedRegistry, { maxBodyBytes: 16, requireCsrf: false });
  const tooLargeRes = await smallCapHandler(
    new Request('https://valdevra.test/_valdevra/actions/projects.create', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'WayTooLongPayloadBody' }),
    })
  );
  assert.equal(tooLargeRes.status, 413);

  // Unsupported content-type -> 415
  const unsupCtRes = await smallCapHandler(
    new Request('https://valdevra.test/_valdevra/actions/projects.create', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'text/plain' },
      body: 'raw',
    })
  );
  assert.equal(unsupCtRes.status, 415);

  // Progressive non-JS HTML <form> POST without Accept: application/json -> 303 See Other redirect
  const formBody = new URLSearchParams({
    __valdevra_csrf: csrfToken,
    name: 'Progressive Form Project',
    next: '/projects/doc_1',
  });
  const progressiveFormRes = await actionHandler(
    new Request('https://valdevra.test/_valdevra/actions/projects.create', {
      method: 'POST',
      headers: {
        origin: 'https://valdevra.test',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: formBody.toString(),
    })
  );
  assert.equal(progressiveFormRes.status, 303);
  assert.equal(progressiveFormRes.headers.get('location'), '/projects/doc_1');

  // ActionClient using SafeWire protocol + ActionRunner + DataClient tag invalidation + optimistic rollback + Forms bridge
  await dataClient.fetchLoader(projectLoader, { id: 'p2' });
  assert.ok(dataClient.getQueryData(projectLoader, { id: 'p2' }));

  const actionClient = createActionClient({
    baseOrigin: 'https://valdevra.test',
    csrfToken,
    dataClient,
    useWireProtocol: true,
    fetch: (url, init) => actionHandler(new Request(url, init)),
  });

  const runner = actionClient.createRunner(createProjectRef);
  let rolledBack = false;
  const failRun = await runner.run(
    { name: 'no' }, // violates min(3)
    {
      onOptimistic: () => () => {
        rolledBack = true;
      },
    }
  );
  assert.equal(failRun.ok, false);
  assert.equal(rolledBack, true);
  assert.equal(runner.status.get(), 'error');
  assert.ok(typeof runner.fieldErrors.get().name === 'string');

  const okRun = await runner.run({ name: 'Atlas Platform' });
  assert.equal(okRun.ok, true);
  assert.equal(okRun.data?.id, 'doc_1');
  assert.equal(okRun.data?.savedAt instanceof Date, true);
  assert.equal(runner.status.get(), 'success');

  const generatedActionRef = Object.assign(
    async (_input: { name: string }): Promise<{ id: string }> => {
      throw new Error('Client action references must use createActionClient');
    },
    { id: 'projects.create' }
  );
  const generatedRefResult = await actionClient.call(generatedActionRef, { name: 'Generated ref' });
  assert.equal(generatedRefResult.ok, true);
  assert.equal(generatedRefResult.data?.id, 'doc_1');

  assert.equal(actionScopeDisposed, true);
  assert.ok(revalidated.includes('projects'));
  assert.equal(dataClient.getQueryData(projectLoader, { id: 'p2' }), undefined);

  // Forms Engine bridge (`toFormRouterAdapter`) submits typed server action seamlessly
  const form = createForm<{ name: string }>({
    id: 'project-create-form',
    action: '/_valdevra/actions/projects.create',
    schema: v.object({ name: v.string().min(3) }),
    router: actionClient.toFormRouterAdapter(),
    initialValues: { name: 'Valdevra Bridge' },
  });
  const formSubRes = await form.handleSubmit();
  assert.equal(formSubRes.ok, true);
  form.destroy();

  // 6. HTTP DataLoader Handler (SafeWire + Deferred NDJSON over Request/Response)
  const deferredEndpointLoader = defineDataLoader<void, ReturnType<typeof deferData>>({
    id: 'dashboard.summary',
    run: () => deferData({ ready: true }, { metrics: Promise.resolve({ activeUsers: 42 }) }),
  });
  const dataHandler = createDataLoaderHandler([projectLoader, deferredEndpointLoader]);
  const wireLoaderHttp = await dataHandler(
    new Request('https://valdevra.test/_valdevra/data/project.detail?input=' + encodeURIComponent(JSON.stringify({ id: 'p9' })), {
      headers: { accept: 'application/vnd.valdevra.wire+json' },
    })
  );
  assert.equal(wireLoaderHttp.status, 200);
  const wireHttpBody = deserializeWireData<{ ok: boolean; data: { id: string; ts: Date } }>(
    await wireLoaderHttp.text()
  );
  assert.equal(wireHttpBody.data.id, 'p9');
  assert.equal(wireHttpBody.data.ts instanceof Date, true);

  const ndjsonHttp = await dataHandler(
    new Request('https://valdevra.test/_valdevra/data/dashboard.summary')
  );
  assert.equal(ndjsonHttp.status, 200);
  const streamedHttp = await consumeDeferredStream<{ ready: boolean }, { metrics: { activeUsers: number } }>(
    ndjsonHttp
  );
  await streamedHttp.done;
  assert.equal(streamedHttp.critical.ready, true);
  assert.equal(streamedHttp.slots.metrics.get().data?.activeUsers, 42);

  await app.stop();
});

test('@valdevra/core Phase 37: Native Component System & Rendering Engine (Slots, useId, Memo, Portal, Keyed LIS For, ErrorBoundary Reset, Non-Destructive Hydration & Security)', async () => {
  const { MockElement, adapter } = createMockDom();

  // 1. Named & Scoped Slots, Fallback Slots, normalizeChildren & deterministic useId()
  assert.deepEqual(normalizeChildren(['a', [null, false, ['b', 2]], undefined]), ['a', 'b', 2]);

  const Card = defineComponent<{ heading?: string; slots?: Record<string, any> }>(
    (props) => {
      const slots = useSlots();
      const inputId = useId('field');
      return h(
        'article',
        { 'data-has-footer': slots.has('footer') ? 'yes' : 'no', 'data-field-id': inputId },
        h('header', null, h(Slot, { name: 'header', fallback: h('h2', null, props.heading ?? 'Untitled') })),
        h('label', { htmlFor: inputId }, h(Slot, { slotProps: { fieldId: inputId } })),
        h('footer', null, h(Slot, { name: 'footer', fallback: 'No Footer' }))
      );
    },
    { name: 'Card' }
  );

  const cardTree = () =>
    h(
      Card,
      {
        heading: 'DefaultHeading',
        slots: {
          header: h('h1', null, 'Custom Header'),
          footer: h('small', null, 'Footer OK'),
        },
      },
      ((ctx: { fieldId: string }) => `Bound:${ctx.fieldId}`) as unknown as string
    );

  const ssrCard = renderViewToString(cardTree(), { idPrefix: 'v37' });
  assert.ok(ssrCard.html.includes('data-has-footer="yes"'));
  assert.ok(ssrCard.html.includes('data-field-id=":v37-field-0:"'));
  assert.ok(ssrCard.html.includes('<label for=":v37-field-0:">Bound::v37-field-0:</label>'));
  assert.ok(ssrCard.html.includes('<h1>Custom Header</h1>'));
  assert.ok(ssrCard.html.includes('<small>Footer OK</small>'));

  // Stream SSR emits identical deterministic useId() & fallback Slot
  const fallbackCardStream = renderViewToStream(
    h(Card, { heading: 'FallbackTitle' }, 'BodyContent'),
    { idPrefix: 'v37' }
  );
  const dec = new TextDecoder();
  let streamCardHtml = '';
  const cardReader = fallbackCardStream.getReader();
  while (true) {
    const { done, value } = await cardReader.read();
    if (done) break;
    streamCardHtml += dec.decode(value, { stream: true });
  }
  assert.ok(streamCardHtml.includes('data-has-footer="no"'));
  assert.ok(streamCardHtml.includes('data-field-id=":v37-field-0:"'));
  assert.ok(streamCardHtml.includes('<h2>FallbackTitle</h2>'));
  assert.ok(streamCardHtml.includes('<footer>No Footer</footer>'));

  // 2. memoComponent skips DOM re-creation when shallow props are unchanged
  let memoRenders = 0;
  const MemoBadge = memoComponent(
    defineComponent<{ label: string; count?: number }>((props) => {
      memoRenders += 1;
      return h('span', { className: 'memo-badge' }, `${props.label}:${props.count ?? 0}`);
    })
  );
  assert.equal(shallowEqualProps({ a: 1, b: 'x' }, { a: 1, b: 'x' }), true);
  assert.equal(shallowEqualProps({ a: 1 }, { a: 2 }), false);

  const memoTrigger = signal(0);
  const memoLabel = signal('Alpha');
  const memoHost = new MockElement('div');
  const memoHandle = mountView(
    memoHost,
    h('div', null, () => {
      memoTrigger.get();
      return h(MemoBadge, { label: memoLabel.get(), count: 1 });
    }),
    { document: adapter }
  );
  assert.equal(memoRenders, 1);
  const firstBadgeEl = memoHost.children[0].children[0];
  memoTrigger.set(1); // label stayed 'Alpha' -> memo skips re-render & keeps DOM node
  assert.equal(memoRenders, 1);
  assert.equal(memoHost.children[0].children[0], firstBadgeEl);
  memoLabel.set('Beta');
  assert.equal(memoRenders, 2);
  assert.ok(memoHost.textContent.includes('Beta:1'));
  memoHandle.unmount();

  // 3. Portal mounts into external DOM target, keeps SSR clean, and cleans up target on unmount
  const portalTarget = new MockElement('div');
  const portalParent = new MockElement('div');
  const portalText = signal('Modal v1');
  const portalSsr = renderViewToString(
    h(Portal, {
      target: portalTarget,
      ssrFallback: h('span', null, 'SSR Placeholder'),
      children: h('div', { className: 'modal-box' }, () => portalText.get()),
    })
  );
  assert.equal(portalSsr.html, '<span>SSR Placeholder</span>');

  const portalHandle = mountView(
    portalParent,
    h(
      'section',
      null,
      h('p', null, 'MainHost'),
      h(Portal, {
        target: portalTarget,
        children: h('div', { className: 'modal-box' }, () => portalText.get()),
      })
    ),
    { document: adapter }
  );
  assert.equal(portalParent.textContent, 'MainHost');
  assert.equal(portalTarget.children.length, 1);
  assert.equal(portalTarget.children[0].getAttribute('class'), 'modal-box');
  assert.equal(portalTarget.textContent, 'Modal v1');
  portalText.set('Modal v2');
  assert.equal(portalTarget.textContent, 'Modal v2');
  portalHandle.unmount();
  assert.equal(portalTarget.children.length, 0);

  // 4. Keyed LIS Reconciliation (<For>) preserves DOM node identity, minimizes moves, handles duplicates & fallback
  const listSignal = signal<Array<{ id: string; text: string }>>([
    { id: 'a', text: 'A' },
    { id: 'b', text: 'B' },
    { id: 'c', text: 'C' },
    { id: 'd', text: 'D' },
  ]);
  const listCleanedIds: string[] = [];
  let listMountedCount = 0;
  const RowItem = defineComponent<{ id: string; text: string }>(
    (props) => {
      onMount(() => {
        listMountedCount += 1;
        return () => listCleanedIds.push(props.id);
      });
      return h('li', { 'data-key': props.id }, props.text);
    },
    { name: 'RowItem' }
  );

  const listHost = new MockElement('ul');
  const listHandle = mountView(
    listHost,
    h(For<{ id: string; text: string }>, {
      each: () => listSignal.get(),
      keyFn: (item) => item.id,
      fallback: h('li', { className: 'empty-row' }, 'No items'),
      children: (item) => h(RowItem, { id: item.id, text: item.text }),
    }),
    { document: adapter }
  );
  assert.equal(listMountedCount, 4);
  const elA = listHost.children[0];
  const elB = listHost.children[1];
  const elC = listHost.children[2];
  const elD = listHost.children[3];
  const nodesAfterInitialList = listHandle.getStats().nodesCreated;

  // Move D before B, keep B, C, prepend Z -> LIS preserves A/B/C/D instances and minimizes moves
  listSignal.set([
    { id: 'd', text: 'D' },
    { id: 'a', text: 'A' },
    { id: 'b', text: 'B' },
    { id: 'c', text: 'C' },
  ]);
  assert.deepEqual(
    listHost.children.map((c) => c.getAttribute('data-key')),
    ['d', 'a', 'b', 'c']
  );
  assert.equal(listHost.children[0], elD);
  assert.equal(listHost.children[1], elA);
  assert.equal(listHost.children[2], elB);
  assert.equal(listHost.children[3], elC);
  assert.equal(listHandle.getStats().nodesCreated, nodesAfterInitialList);
  assert.equal(listHandle.getStats().nodesMoved, 1); // Only D moved thanks to LIS (A,B,C stayed in place!)
  assert.ok(listHandle.getStats().nodesReused >= 4);

  // Remove 'b' and add 'e'
  listSignal.set([
    { id: 'd', text: 'D' },
    { id: 'e', text: 'E' },
    { id: 'a', text: 'A' },
    { id: 'c', text: 'C' },
  ]);
  assert.deepEqual(listCleanedIds, ['b']);
  assert.deepEqual(
    listHost.children.map((c) => c.getAttribute('data-key')),
    ['d', 'e', 'a', 'c']
  );
  assert.equal(listHost.children[2], elA);

  // Empty triggers fallback, then non-empty tears down fallback
  listSignal.set([]);
  assert.equal(listHost.children.length, 1);
  assert.equal(listHost.children[0].getAttribute('class'), 'empty-row');
  listSignal.set([
    { id: 'dup', text: 'First' },
    { id: 'dup', text: 'Second' },
  ]);
  assert.equal(listHost.children.length, 2);
  assert.equal(listHost.textContent, 'FirstSecond');
  listHandle.unmount();

  // 5. Reactive ErrorBoundary + reset() + onErrorCaptured()
  const shouldThrow = signal(false);
  let capturedHookMsg = '';
  const ebCapture: { resetFn: (() => void) | null; err: Error | null } = {
    resetFn: null,
    err: null,
  };

  const FaultyChild = defineComponent(() => {
    return () => {
      if (shouldThrow.get()) {
        throw new Error('ReactiveBoom!');
      }
      return h('span', { className: 'ok-child' }, 'HealthySubtree');
    };
  });

  const InterceptParent = defineComponent((props: { children?: any }) => {
    onErrorCaptured((err) => {
      capturedHookMsg = err.message;
      // return undefined to allow ErrorBoundary ancestor to handle UI fallback
    });
    return props.children;
  });

  const ebHost = new MockElement('div');
  const ebHandle = mountView(
    ebHost,
    h(ErrorBoundary, {
      onError: (err) => {
        ebCapture.err = err;
      },
      fallback: (err, reset) => {
        ebCapture.resetFn = reset;
        return h('div', { className: 'eb-fallback' }, `Err:${err.message}`);
      },
      children: h(InterceptParent, null, h(FaultyChild, null)),
    }),
    { document: adapter }
  );
  assert.equal(ebHost.textContent, 'HealthySubtree');

  // Trigger reactive fault inside effect
  shouldThrow.set(true);
  assert.equal(capturedHookMsg, 'ReactiveBoom!');
  assert.equal(ebCapture.err?.message, 'ReactiveBoom!');
  assert.ok(ebHost.textContent.includes('Err:ReactiveBoom!'));
  assert.ok(ebHandle.getStats().errorsRecovered >= 1);

  // Recover and call reset()
  shouldThrow.set(false);
  assert.ok(ebCapture.resetFn !== null);
  ebCapture.resetFn();
  assert.equal(ebHost.textContent, 'HealthySubtree');

  // Stop propagation when onErrorCaptured returns false
  let innerCaptured = false;
  let outerBoundaryHit = false;
  const SwallowingParent = defineComponent(() => {
    onErrorCaptured(() => {
      innerCaptured = true;
      return false;
    });
    return () => {
      throw new Error('Swallowed');
    };
  });
  const swallowHost = new MockElement('div');
  const swallowHandle = mountView(
    swallowHost,
    h(ErrorBoundary, {
      onError: () => {
        outerBoundaryHit = true;
      },
      fallback: 'Fallback',
      children: h(SwallowingParent, null),
    }),
    { document: adapter }
  );
  assert.equal(innerCaptured, true);
  assert.equal(outerBoundaryHit, false);
  swallowHandle.unmount();
  ebHandle.unmount();

  // 6. Non-destructive hydrateView() (markerless + marked SSR) & mismatch handling + hydrateIslands(mode: 'auto')
  const buildSsrCardDom = (marked: boolean, initialCount: number, listItems: string[]) => {
    const container = new MockElement('div');
    const wrap = new MockElement('section');
    wrap.setAttribute('class', 'hydrated-card');
    wrap.setAttribute('data-id', ':hdr-uid-0:');
    const p = new MockElement('p');
    const countTxt = adapter.createTextNode(String(initialCount));
    if (marked) {
      p.appendChild(adapter.createTextNode('Count:'));
      p.appendChild(adapter.createComment!('vwf-d'));
      p.appendChild(countTxt);
      p.appendChild(adapter.createComment!('/vwf-d'));
    } else {
      const mergedOrSplit = adapter.createTextNode(`Count:${initialCount}`);
      // Match template structure where static text node + dynamic text node are separate
      p.appendChild(adapter.createTextNode('Count:'));
      p.appendChild(countTxt);
      void mergedOrSplit;
    }
    const ul = new MockElement('ul');
    const liNodes: InstanceType<typeof MockElement>[] = [];
    if (marked) ul.appendChild(adapter.createComment!('vwf-for'));
    for (const item of listItems) {
      const li = new MockElement('li');
      li.appendChild(adapter.createTextNode(item));
      ul.appendChild(li);
      liNodes.push(li);
    }
    if (marked) ul.appendChild(adapter.createComment!('/vwf-for'));
    const btn = new MockElement('button');
    btn.appendChild(adapter.createTextNode('Inc'));
    wrap.appendChild(p);
    wrap.appendChild(ul);
    wrap.appendChild(btn);
    container.appendChild(wrap);
    return { container, wrap, p, countTxt, ul, liNodes, btn };
  };

  for (const marked of [false, true]) {
    const sigCount = signal(5);
    const sigList = signal(['x', 'y']);
    const ssrDom = buildSsrCardDom(marked, 5, ['x', 'y']);
    const mismatches: HydrationMismatchInfo[] = [];

    const HydratableApp = defineComponent(() => {
      const uid = useId('uid');
      return h(
        'section',
        { className: 'hydrated-card', 'data-id': uid },
        h('p', null, 'Count:', () => String(sigCount.get())),
        h(
          'ul',
          null,
          h(For<string>, {
            each: () => sigList.get(),
            keyFn: (x) => x,
            children: (x) => h('li', null, x),
          })
        ),
        h(
          'button',
          {
            onClick: () => sigCount.set((n) => n + 1),
          },
          'Inc'
        )
      );
    });

    const hydHandle = hydrateView(ssrDom.container, h(HydratableApp, null), {
      document: adapter,
      idPrefix: 'hdr',
      onMismatch: (m) => mismatches.push(m),
    });
    assert.equal(mismatches.length, 0);
    // Non-destructive: exact SSR element & text instances remain attached!
    assert.equal(ssrDom.container.children[0], ssrDom.wrap);
    assert.equal(ssrDom.wrap.children[0], ssrDom.p);
    assert.equal(ssrDom.wrap.children[1], ssrDom.ul);
    assert.equal(ssrDom.wrap.children[2], ssrDom.btn);
    assert.equal(ssrDom.ul.children[0], ssrDom.liNodes[0]);
    assert.equal(ssrDom.ul.children[1], ssrDom.liNodes[1]);
    const hStatsInitial: MountStats = hydHandle.getStats();
    assert.ok(hStatsInitial.nodesAdopted >= 8);
    assert.equal(hStatsInitial.hydrationMismatches, 0);

    // Clicking adopted button updates adopted text node in-place without recreating DOM nodes
    const createdBeforeClick = hStatsInitial.nodesCreated;
    ssrDom.btn.dispatch('click');
    assert.equal(ssrDom.countTxt.data, '6');
    assert.equal(hydHandle.getStats().nodesCreated, createdBeforeClick);

    // Reordering hydrated <For> reuses existing <li> nodes!
    sigList.set(['y', 'x']);
    assert.equal(ssrDom.ul.children[0], ssrDom.liNodes[1]);
    assert.equal(ssrDom.ul.children[1], ssrDom.liNodes[0]);
    assert.ok(hydHandle.getStats().nodesReused >= 2);
    hydHandle.unmount();
  }

  // Hydration mismatch recovery & 'throw' mode
  const badContainer = new MockElement('div');
  const badSpan = new MockElement('span');
  badSpan.appendChild(adapter.createTextNode('WrongTag'));
  badContainer.appendChild(badSpan);
  const recordedMismatches: HydrationMismatchInfo[] = [];
  const recHandle = hydrateView(badContainer, h('div', null, 'Recovered'), {
    document: adapter,
    onMismatch: (m) => recordedMismatches.push(m),
    onMismatchStrategy: 'recover',
  });
  assert.equal(recordedMismatches[0]?.reason, 'tag-mismatch');
  assert.equal(badContainer.children[0].tagName, 'DIV');
  assert.equal(badContainer.textContent, 'Recovered');
  recHandle.unmount();

  const strictBadContainer = new MockElement('div');
  strictBadContainer.appendChild(new MockElement('span'));
  assert.throws(
    () =>
      hydrateView(strictBadContainer, h('div', null, 'Strict'), {
        document: adapter,
        onMismatchStrategy: 'throw',
      }),
    (err: unknown) => err instanceof ValdevraViewError && err.code === 'HYDRATION_MISMATCH'
  );

  // hydrateIslands(mode: 'auto') non-destructively hydrates pre-rendered island DOM
  const islandBadge = defineComponent<{ label: string }>(
    (props) => h('span', { className: 'badge-isl' }, props.label),
    { name: 'HydIsland', island: true }
  );
  const islandHost = new MockElement('div');
  const populatedIsland = new MockElement('div');
  populatedIsland.setAttribute('data-vwf-island', 'HydIsland');
  populatedIsland.setAttribute('data-vwf-props', JSON.stringify({ label: 'Preserved' }));
  const preRenderedSpan = new MockElement('span');
  preRenderedSpan.setAttribute('class', 'badge-isl');
  preRenderedSpan.appendChild(adapter.createTextNode('Preserved'));
  populatedIsland.appendChild(preRenderedSpan);
  islandHost.appendChild(populatedIsland);

  const islandHandles = hydrateIslands(islandHost, { HydIsland: islandBadge }, { document: adapter });
  assert.equal(islandHandles.length, 1);
  assert.equal(populatedIsland.children[0], preRenderedSpan);
  assert.ok(islandHandles[0].getStats().nodesAdopted >= 2);
  islandHandles[0].unmount();

  // 7. Streaming Suspense timeout, AbortSignal, Island parity & CSP Nonce + XSS URL/Attr hardening
  const neverResolves = new Promise<any>(() => {});
  const SlowLazy = lazyComponent(() => neverResolves, { name: 'SlowLazy' });
  const StreamIsland = defineComponent<{ name: string }>(
    (p) => h('strong', null, p.name),
    { name: 'StreamIsland', island: true }
  );
  const timeoutStream = renderViewToStream(
    h(
      Fragment,
      null,
      h(StreamIsland, { name: 'Edge' }),
      h(Suspense, {
        fallback: h('span', null, 'Pending...'),
        children: h(SlowLazy, null),
      })
    ),
    { timeoutMs: 15, nonce: 'csp-nonce-37' }
  );
  let timeoutOut = '';
  const tReader = timeoutStream.getReader();
  while (true) {
    const { done, value } = await tReader.read();
    if (done) break;
    timeoutOut += dec.decode(value, { stream: true });
  }
  assert.ok(timeoutOut.includes('data-vwf-island="StreamIsland"'));
  assert.ok(timeoutOut.includes('data-vwf-stream-timeout="true"'));
  assert.ok(timeoutOut.includes('<script nonce="csp-nonce-37">'));

  const abortCtrl = new AbortController();
  abortCtrl.abort();
  const abortedStream = renderViewToStream(h('p', null, 'NeverEmitted'), { signal: abortCtrl.signal });
  let abortedOut = '';
  const aReader = abortedStream.getReader();
  while (true) {
    const { done, value } = await aReader.read();
    if (done) break;
    abortedOut += dec.decode(value, { stream: true });
  }
  assert.equal(abortedOut, '');

  const noncePage = renderValdevraPage({
    title: 'CSP Page',
    body: h('main', null, 'Safe'),
    styles: 'body{margin:0}',
    nonce: 'nonce-abc',
  });
  assert.ok(noncePage.includes('<style nonce="nonce-abc">'));
  assert.ok(noncePage.includes('<script id="__VALDEVRA_STATE__" nonce="nonce-abc"'));

  // XSS URL & inline event attribute blocking + prototype pollution resistance
  const xssAttempt = renderViewToString(
    h('a', {
      href: '  JaVaScRiPt:alert(1)',
      onclick: 'alert(1)',
      'data-safe': 'ok',
    } as any, 'Click')
  );
  assert.equal(xssAttempt.html.includes('javascript:'), false);
  assert.equal(xssAttempt.html.includes('onclick='), false);
  assert.ok(xssAttempt.html.includes('data-safe="ok"'));
  const xssDataUrl = renderViewToString(h('img', { src: 'data:text/html,<script>1</script>', alt: 'safe' }));
  assert.equal(xssDataUrl.html.includes('data:text/html'), false);

  const safeDataImg = renderViewToString(h('img', { src: 'data:image/png;base64,AAAA', alt: 'img' }));
  assert.ok(safeDataImg.html.includes('data:image/png'));

  const pollutedProps = JSON.parse('{"__proto__":{"polluted":"yes"},"title":"clean"}');
  const protoSsr = renderViewToString(h('div', pollutedProps, 'Safe'));
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.ok(protoSsr.html.includes('title="clean"'));
});

test('@valdevra/core Phase 38A: Validator combinators, superRefine, refineAsync, Standard Schema async & JSON Schema parity', async () => {
  // 1. String & Number combinators + Object merge/passthrough/catchall
  const idSchema = v.string().trim().uuid().toLowerCase();
  assert.equal(
    idSchema.parse('  550E8400-E29B-41D4-A716-446655440000  '),
    '550e8400-e29b-41d4-a716-446655440000'
  );
  assert.equal(v.string().nonempty().length(4).startsWith('vw').endsWith('38').safeParse('vw38').success, true);
  assert.equal(v.string().startsWith('vw').safeParse('bad').success, false);
  assert.equal(v.number().nonnegative().finite().multipleOf(5).safeParse(15).success, true);
  assert.equal(v.number().multipleOf(5).safeParse(12).success, false);
  assert.equal(v.number().nonnegative().safeParse(-1).success, false);

  const mergedObj = v
    .object({ host: v.string().min(1) })
    .merge(v.object({ port: v.number().int().min(1) }))
    .passthrough();
  assert.deepEqual(mergedObj.parse({ host: 'localhost', port: 3000, extra: 'kept' }), {
    host: 'localhost',
    port: 3000,
    extra: 'kept',
  });
  const catchallObj = v.object({ id: v.string() }).catchall(v.number().int());
  assert.equal(catchallObj.safeParse({ id: 'a', count: 2 }).success, true);
  assert.equal(catchallObj.safeParse({ id: 'a', count: 'bad' }).success, false);

  // 2. DiscriminatedUnion, Tuple, Intersection & JSON Schema generation
  const eventSchema = v.discriminatedUnion('kind', [
    v.object({ kind: v.literal('click'), x: v.number(), y: v.number() }),
    v.object({ kind: v.literal('key'), code: v.string().min(1) }),
  ]);
  assert.deepEqual(eventSchema.parse({ kind: 'click', x: 10, y: 20 }), { kind: 'click', x: 10, y: 20 });
  const badDisc = eventSchema.safeParse({ kind: 'scroll' });
  assert.equal(badDisc.success, false);
  assert.equal(badDisc.errors[0]?.code, 'invalid_union_discriminator');
  assert.equal(eventSchema.toJsonSchema().discriminator?.propertyName, 'kind');

  const coordTuple = v.tuple([v.string().min(1), v.number().int(), v.boolean().default(true)]);
  assert.deepEqual(coordTuple.parse(['eu-west', 3, undefined]), ['eu-west', 3, true]);
  assert.equal(coordTuple.safeParse(['eu-west']).success, false);
  assert.equal(coordTuple.toJsonSchema().prefixItems?.length, 3);

  const combined = v.intersection(
    v.object({ workspace: v.string().min(2) }),
    v.object({ replicas: v.number().int().min(1) })
  );
  assert.deepEqual(combined.parse({ workspace: 'edge', replicas: 2 }), {
    workspace: 'edge',
    replicas: 2,
  });
  assert.equal(combined.toJsonSchema().allOf?.length, 2);

  // 3. superRefine multi-issue sub-paths + refineAsync + nested async + Standard Schema v1
  const signupSchema = v
    .object({
      password: v.string().min(6),
      confirm: v.string(),
    })
    .superRefine((val, ctx) => {
      if (val.password !== val.confirm) {
        ctx.addIssue({
          path: 'confirm',
          code: 'password_mismatch',
          message: 'Passwords do not match',
        });
      }
    });
  const signupFail = signupSchema.safeParse({ password: 'secret123', confirm: 'other' });
  assert.equal(signupFail.success, false);
  assert.equal(signupFail.errors[0]?.path, 'confirm');
  assert.equal(signupFail.errors[0]?.code, 'password_mismatch');

  const asyncSlugSchema = v
    .object({
      slug: v.string().min(3).refineAsync(
        async (val) => {
          await new Promise((r) => setTimeout(r, 8));
          return val !== 'reserved-slug';
        },
        'Slug already claimed',
        'slug_taken'
      ),
      tags: v.array(v.string().min(1)),
    });
  // Sync safeParse rejects async-only refinement clearly instead of skipping silently
  const syncAttempt = asyncSlugSchema.safeParse({ slug: 'valid-slug', tags: ['v1'] });
  assert.equal(syncAttempt.success, false);
  assert.equal(syncAttempt.errors[0]?.code, 'async_refinement_requires_async');

  const asyncOk = await asyncSlugSchema.safeParseAsync({ slug: 'valid-slug', tags: ['v1'] });
  assert.equal(asyncOk.success, true);
  const asyncFail = await asyncSlugSchema.safeParseAsync({ slug: 'reserved-slug', tags: ['v1'] });
  assert.equal(asyncFail.success, false);
  assert.equal(asyncFail.errors[0]?.path, 'slug');
  assert.equal(asyncFail.errors[0]?.code, 'slug_taken');

  // Standard Schema v1 async delegation + adaptSchema()
  const stdAsyncResult = await asyncSlugSchema['~standard'].validate({
    slug: 'reserved-slug',
    tags: ['v1'],
  });
  assert.equal(stdAsyncResult.issues?.[0]?.message, 'Slug already claimed');
  const adaptedAsync = adaptSchema(asyncSlugSchema);
  assert.equal((await adaptedAsync.safeParseAsync({ slug: 'clean-slug', tags: ['a'] })).success, true);
});

test('@valdevra/core Phase 38B: Form canonical paths, FormData round-trip, DOM binding, drafts, watch & submit policies', async () => {
  // 1. Path canonicalization + cross-field stale error clearing + field/selector watch
  assert.equal(canonicalizeFormPath('team.0.email'), 'team[0].email');
  assert.equal(canonicalizeFormPath('a[0].b.1[c]'), 'a[0].b[1].c');

  const draftStorage = createMemoryFormDraftStorage();
  const focusedFields: string[] = [];

  const form = createForm<{
    workspaceName: string;
    target: 'edge' | 'static';
    replicas: number;
    ownerEmail: string;
    secret: string;
    team: Array<{ email: string; role: string }>;
  }>({
    id: 'phase38-form',
    schema: v
      .object({
        workspaceName: v.string().min(3),
        target: v.enum(['edge', 'static']),
        replicas: v.number().int().min(1).max(32),
        ownerEmail: v.string().email(),
        secret: v.string(),
        team: v.array(
          v.object({
            email: v.string().email(),
            role: v.string().min(1),
          })
        ),
      })
      .superRefine((vals, ctx) => {
        if (vals.target === 'static' && vals.replicas > 2) {
          ctx.addIssue({
            path: 'replicas',
            message: 'Static max 2 replicas',
          });
        }
      }),
    focusOnError: true,
    onFocusField: (name) => focusedFields.push(name),
    persistDraft: {
      key: 'p38-draft',
      storage: draftStorage,
      debounceMs: 10,
      exclude: ['secret'],
    },
    initialValues: {
      workspaceName: 'alpha',
      target: 'edge',
      replicas: 2,
      ownerEmail: 'ops@valdevra.dev',
      secret: 'top-secret',
      team: [{ email: 'one@valdevra.dev', role: 'owner' }],
    },
  });

  const targetChanges: string[] = [];
  const stopFieldWatch = form.watch('target', (next, prev) => {
    targetChanges.push(`${prev ?? ''}->${next}`);
  });
  const sliceChanges: string[] = [];
  const stopSliceWatch = form.watch(
    (vals) => `${vals.target}:${vals.replicas}`,
    (next) => sliceChanges.push(String(next))
  );

  // Manual error on unrelated field stays while dependent cross-field error clears cleanly
  form.setError('team.0.email', 'Check alias');
  assert.equal(form.getError('team[0].email'), 'Check alias');
  form.setValue('target', 'static', { validate: true });
  form.setValue('replicas', 5, { validate: true });
  assert.equal(form.getError('replicas'), 'Static max 2 replicas');
  form.setValue('replicas', 2, { validate: true });
  assert.equal(form.getError('replicas'), undefined);
  assert.equal(form.getError('team[0].email'), 'Check alias');
  form.clearErrors(['team.0.email']);
  assert.equal(form.getError('team[0].email'), undefined);
  assert.deepEqual(targetChanges, ['edge->static']);
  assert.ok(sliceChanges.includes('static:5') && sliceChanges.includes('static:2'));
  stopFieldWatch();
  stopSliceWatch();

  // Draft save excludes sensitive keys and restores cleanly
  form.setValue('workspaceName', 'beta-edge');
  assert.equal(form.saveDraft(), true);
  const rawSaved = JSON.parse(draftStorage.getItem('p38-draft') ?? '{}') as Record<string, unknown>;
  assert.equal('secret' in rawSaved, false);
  form.setValue('workspaceName', 'temporary');
  assert.equal(form.restoreDraft(), true);
  assert.equal(form.getValue('workspaceName'), 'beta-edge');

  // setInitialValues({ keepDirtyValues }) + resetField + validateFields
  form.setValue('ownerEmail', 'custom@valdevra.dev');
  form.setInitialValues(
    {
      workspaceName: 'fresh-initial',
      target: 'edge',
      replicas: 1,
      ownerEmail: 'baseline@valdevra.dev',
      secret: 's2',
      team: [{ email: 'one@valdevra.dev', role: 'owner' }],
    },
    { keepDirtyValues: true, resetErrors: true }
  );
  assert.equal(form.getValue('ownerEmail'), 'custom@valdevra.dev');
  form.resetField('ownerEmail');
  assert.equal(form.getValue('ownerEmail'), 'baseline@valdevra.dev');

  // 2. Bidirectional FormData parsing + prototype pollution protection + form.fromFormData()
  assert.throws(
    () => parseFormData([['__proto__.polluted', 'evil']]),
    /Unsafe form path segment/
  );
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  const parsedFd = parseFormData(
    [
      ['workspaceName', 'edge-prod'],
      ['replicas', '4'],
      ['enabled', 'true'],
      ['tags[]', 'fast'],
      ['team[0].email', 'lead@valdevra.dev'],
      ['team.1.email', 'sre@valdevra.dev'],
      ['uploads', { name: 'spec.json', size: 128, type: 'application/json' }],
    ],
    { coercePrimitives: true }
  );
  assert.equal(parsedFd.values.replicas, 4);
  assert.equal(parsedFd.values.enabled, true);
  assert.deepEqual(parsedFd.values.tags, ['fast']);
  assert.equal(
    ((parsedFd.values.team as Array<Record<string, unknown>>)[1] as Record<string, unknown>).email,
    'sre@valdevra.dev'
  );
  assert.equal(parsedFd.files.uploads?.[0]?.name, 'spec.json');

  const wireFd = form.toFormData();
  const decoded = form.fromFormData(wireFd, { coercePrimitives: true });
  assert.equal(decoded.values.workspaceName, 'beta-edge');

  // 3. Uncontrolled DOM binding & focusOnError
  const listeners: Record<string, Array<(ev: unknown) => void>> = {};
  const nameCtrlListeners: Record<string, Array<(ev: unknown) => void>> = {};
  let focusedEl = false;
  const mockInput: FormControlElementLike = {
    name: 'workspaceName',
    type: 'text',
    value: '',
    setAttribute() {},
    removeAttribute() {},
    addEventListener(type, fn) {
      nameCtrlListeners[type] = nameCtrlListeners[type] ?? [];
      nameCtrlListeners[type].push(fn);
    },
    removeEventListener() {},
    focus() {
      focusedEl = true;
    },
  };
  const mockFormEl: FormDomElementLike = {
    setAttribute() {},
    querySelectorAll: () => [mockInput],
    addEventListener(type, fn) {
      listeners[type] = listeners[type] ?? [];
      listeners[type].push(fn);
    },
    removeEventListener() {},
  };
  const unbindDom = form.bindFormElement(mockFormEl);
  mockInput.value = 'x';
  nameCtrlListeners.input?.forEach((fn) => fn({ target: mockInput }));
  assert.equal(form.getValue('workspaceName'), 'x');
  await form.handleSubmit();
  assert.equal(form.getFirstErrorField(), 'workspaceName');
  assert.equal(focusedEl, true);
  assert.ok(focusedFields.includes('workspaceName'));
  unbindDom();
  form.destroy();

  // 4. Submit concurrency policies ('ignore-while-submitting' & 'abort-previous')
  let callCount = 0;
  let abortedFirst = false;
  const concurrentForm = createForm<{ name: string }, { run: number }>({
    id: 'concurrent-form',
    submitPolicy: 'abort-previous',
    initialValues: { name: 'ok' },
    onSubmit: async (_vals, ctx) => {
      const idx = ++callCount;
      await new Promise((resolve) => setTimeout(resolve, idx === 1 ? 35 : 5));
      if (ctx.signal.aborted) {
        abortedFirst = true;
        throw new Error('aborted');
      }
      return { run: idx };
    },
  });
  const firstSubmitPromise = concurrentForm.handleSubmit();
  await new Promise((resolve) => setTimeout(resolve, 6));
  const secondSubmitPromise = concurrentForm.handleSubmit();
  const [r1, r2] = await Promise.all([firstSubmitPromise, secondSubmitPromise]);
  assert.equal(abortedFirst, true);
  assert.equal(r1.aborted, true);
  assert.equal(r2.ok, true);
  assert.equal(r2.result?.run, 2);
  concurrentForm.destroy();

  const ignoreForm = createForm<{ name: string }, number>({
    id: 'ignore-form',
    submitPolicy: 'ignore-while-submitting',
    initialValues: { name: 'ok' },
    onSubmit: async () => {
      await new Promise((r) => setTimeout(r, 25));
      return 1;
    },
  });
  const [i1, i2] = await Promise.all([ignoreForm.handleSubmit(), ignoreForm.handleSubmit()]);
  assert.equal(i1.ok, true);
  assert.equal(i2.aborted, true);
  assert.equal(ignoreForm.isSubmitted.get(), true);
  ignoreForm.destroy();
});

test('@valdevra/core Phase 39: Compiler lexical safety, define/DCE, VLQ names, shared chunks, plugins, dual-target & transitive HMR', () => {
  // 1. Lexical comment/string/regex/template isolation & prologue directive discipline
  const trickySrc = `// import('./fake-comment-dynamic')
import * as nsUtils from './nsUtils';
import './styles/theme.module.css';
export * from './reexportTarget';
export { helperFn as aliasedHelper } from './helperMod';
const fakeTpl = "string literal <vwf-template><a>nope</a></vwf-template> and import('./fake-str')";
const regexKeep = /\\s+keep\\/slash\\//gi;
const spacedLiteral = '   preserve  /* inside */  // spaces  ';
export function realView(flag: boolean) {
  // h('div', null, 'commented-out')
  const laterDir = () => {
    'use server';
    return 'not-module-prologue';
  };
  if (process.env.NODE_ENV === 'production' && !__DEV__) {
    console.log('strip-this-log', { nested: [1, 2] });
    return [nsUtils, fakeTpl, regexKeep, spacedLiteral, laterDir];
  } else {
    const devOnly = { deep: { level2: 'dead-branch' } };
    return devOnly;
  }
}`;

  const trickyAnalysis = analyzeValdevraSource('src/tricky.tsx', trickySrc);
  assert.equal(trickyAnalysis.directives.length, 0);
  assert.equal(trickyAnalysis.dynamicSplits.length, 0);
  assert.ok(trickyAnalysis.imports.some((i) => i.specifier === './nsUtils' && i.namespace === true && i.bindings.includes('*')));
  assert.ok(trickyAnalysis.imports.some((i) => i.specifier === './styles/theme.module.css' && i.sideEffectOnly));
  assert.ok(trickyAnalysis.styleImports.includes('./styles/theme.module.css'));
  assert.ok(trickyAnalysis.reexports.some((r) => r.specifier === './reexportTarget' && r.exportedNames === '*'));
  assert.ok(
    trickyAnalysis.reexports.some(
      (r) => r.specifier === './helperMod' && Array.isArray(r.exportedNames) && r.exportedNames.includes('helperFn')
    )
  );
  assert.ok(trickyAnalysis.exports.some((e) => e.name === 'aliasedHelper' && e.kind === 'reexport'));

  // 2. Define folding, boolean/branch DCE (balanced nested braces), dropConsole & string/regex-safe minify
  const compiledProd = compileValdevraSource({
    file: 'src/tricky.tsx',
    source: trickySrc,
    target: 'client',
    minify: true,
    eliminateDeadBranches: true,
    dropConsole: true,
    define: {
      'process.env.NODE_ENV': 'production',
      __DEV__: false,
    },
  });
  assert.ok(compiledProd.transforms.definedReplacements >= 2);
  assert.ok(compiledProd.transforms.foldedBranches >= 1);
  assert.equal(compiledProd.transforms.droppedConsoleCalls, 1);
  assert.equal(compiledProd.code.includes('strip-this-log'), false);
  assert.equal(compiledProd.code.includes('dead-branch'), false);
  assert.equal(compiledProd.code.includes('   preserve  /* inside */  // spaces  '), true);
  assert.equal(compiledProd.code.includes('/\\s+keep\\/slash\\//gi'), true);
  assert.equal(compiledProd.code.includes('commented-out'), false);
  assert.equal(compiledProd.transforms.templatesCompiled, 0);

  // Balanced nested defineServerAction stripping with nested objects/strings
  const actionWrapSrc = `import { defineServerAction } from '@valdevra/core';
export const saveCfg = defineServerAction({
  id: 'cfg.save',
  handler: async (input) => {
    const nested = { ok: true, msg: "brace } in string" };
    return { nested, input };
  },
});`;
  const strippedAction = compileValdevraSource({
    file: 'src/clientActions.ts',
    source: actionWrapSrc,
    target: 'client',
  });
  assert.equal(strippedAction.transforms.strippedServerBlocks, 1);
  assert.ok(strippedAction.code.includes('__vwfClientRpcStub: true'));
  assert.equal(strippedAction.code.includes('brace } in string'), false);

  // 3. Monotonic multi-segment Source Map v3 with symbol `names`
  const sm = buildSourceMapV3({
    file: 'src/Counter.ts',
    source: 'export function Counter(step) {\n  const doubled = step + step;\n  return doubled;\n}',
    compiled: 'export function Counter(step) { const doubled = step + step; return doubled; }',
    names: ['Counter', 'step', 'doubled'],
  });
  assert.ok((sm.names ?? []).includes('Counter'));
  assert.ok(sm.mappings.includes(','));

  // 4. Project bundling: tsconfig aliases, plugins, shared common chunk splitting, tree-shaking & CSS metadata
  const pluginEvents: string[] = [];
  const demoPlugin = defineCompilerPlugin({
    name: 'vwf-test-plugin',
    enforce: 'pre',
    resolveId(spec) {
      if (spec === 'virtual:env') return 'src/virtualEnv.ts';
      return null;
    },
    transform(code, file) {
      if (file === 'src/virtualEnv.ts') {
        pluginEvents.push(`transform:${file}`);
        return code.replace('__PLUGIN_TOKEN__', '"verified"');
      }
      return null;
    },
    transformChunk(code, meta) {
      pluginEvents.push(`chunk:${meta.kind}:${meta.id}`);
      return `/* plugin:${meta.kind} */\n${code}`;
    },
    generateBundle(manifest) {
      pluginEvents.push(`bundle:${manifest.chunks.length}`);
    },
  });

  const sharedMods = [
    {
      file: 'src/main.ts',
      source: `import './app.css';
import { vTag } from 'virtual:env';
export const boot = () => [vTag, () => import('@/routes/alpha'), () => import('@/routes/beta')];`,
    },
    { file: 'src/virtualEnv.ts', source: `export const vTag = __PLUGIN_TOKEN__;` },
    { file: 'src/app.css', source: `.shell { display: grid; }` },
    {
      file: 'src/routes/alpha.ts',
      source: `import { formatCost } from '../shared/math';
export const AlphaRoute = () => formatCost(10);`,
    },
    {
      file: 'src/routes/beta.ts',
      source: `import { formatCost } from '../shared/math';
import { reexportedVal } from '../shared/barrel';
export const BetaRoute = () => [formatCost(25), reexportedVal];`,
    },
    {
      file: 'src/shared/math.ts',
      source: `export const formatCost = (n: number) => '$' + n;
export const unusedExportFlag = 42;
export function unusedExportFn() { return 'prune-me'; }`,
    },
    {
      file: 'src/shared/barrel.ts',
      source: `export * from './wildcardTarget';`,
    },
    {
      file: 'src/shared/wildcardTarget.ts',
      source: `export const reexportedVal = 'kept-via-export-star';`,
    },
  ];

  const bundle = compileValdevraProject({
    entry: 'src/main.ts',
    modules: sharedMods,
    aliases: { '@/*': 'src/*' },
    plugins: [demoPlugin],
    splitSharedChunks: true,
    treeShakeExports: true,
  });

  const sharedChunkMeta = bundle.manifest.chunks.find((c) => c.kind === 'shared');
  assert.ok(sharedChunkMeta, 'Expected shared common chunk to be extracted');
  assert.ok(sharedChunkMeta.modules.includes('src/shared/math.ts'));
  assert.ok((bundle.manifest.dceReport.sharedChunksCount ?? 0) >= 1);
  assert.ok((bundle.manifest.dceReport.treeShakenExports ?? 0) >= 2);
  const sharedAsset = bundle.assets.find((a) => a.kind === 'shared');
  assert.ok(sharedAsset);
  assert.equal(sharedAsset.code.includes('unusedExportFlag'), false);
  assert.equal(sharedAsset.code.includes('unusedExportFn'), false);
  assert.ok(sharedAsset.code.includes('/* plugin:shared */'));
  assert.ok(
    bundle.manifest.chunks
      .filter((c) => c.id === 'alpha' || c.id === 'beta')
      .every((c) => c.imports.includes(sharedChunkMeta.fileName))
  );
  assert.equal(
    bundle.manifest.dceReport.eliminatedModules.includes('src/shared/wildcardTarget.ts'),
    false
  );
  assert.ok(bundle.manifest.styleAssets?.some((s) => s.file === 'src/app.css'));
  assert.ok(pluginEvents.includes('transform:src/virtualEnv.ts'));
  assert.ok(pluginEvents.some((e) => e.startsWith('bundle:')));

  // Unresolved local import -> warning by default, error with strictImports
  const unresolvedMods = [
    { file: 'src/main.ts', source: `import { x } from './doesNotExist';\nexport const y = x;` },
  ];
  const warnBuild = compileValdevraProject({ entry: 'src/main.ts', modules: unresolvedMods });
  assert.ok(warnBuild.manifest.diagnostics.some((d) => d.code === 'VWF_UNRESOLVED_IMPORT' && d.severity === 'warning'));
  const strictBuild = compileValdevraProject({
    entry: 'src/main.ts',
    modules: unresolvedMods,
    strictImports: true,
  });
  assert.ok(strictBuild.manifest.diagnostics.some((d) => d.code === 'VWF_UNRESOLVED_IMPORT' && d.severity === 'error'));

  // 5. Coordinated Dual-Target Build (Client + Server/Edge)
  const dual = compileValdevraDualTarget({
    entry: 'src/main.ts',
    modules: [
      {
        file: 'src/main.ts',
        source: `import { saveData } from './actions';\nexport const boot = () => [saveData, () => import('./ChartIsland')];`,
      },
      {
        file: 'src/actions.ts',
        source: `'use server';\nexport async function saveData(x: string) { return { saved: x }; }`,
      },
      {
        file: 'src/ChartIsland.tsx',
        source: `import { defineComponent, h } from '@valdevra/core';\nexport const ChartIsland = defineComponent(() => h('div', null, 'chart'), { name: 'ChartIsland', island: true });`,
      },
    ],
  });
  assert.equal(dual.client.manifest.target, 'client');
  assert.equal(dual.server.manifest.target, 'server');
  assert.ok(dual.sharedActionIds.includes('saveData'));
  assert.equal(dual.islandChunks.length, 1);
  assert.ok(dual.ssrPreloadLinks.length >= 1);

  // 6. Incremental compiler transitive affectedFiles tracking
  const inc = createIncrementalCompiler({
    entry: 'src/main.ts',
    modules: [
      { file: 'src/main.ts', source: `import { mid } from './mid';\nexport const out = mid();` },
      { file: 'src/mid.ts', source: `import { leaf } from './leaf';\nexport const mid = () => leaf();` },
      { file: 'src/leaf.ts', source: `export const leaf = () => 'v1';` },
    ],
  });
  inc.compile();
  const revLeaf = inc.updateModule({ file: 'src/leaf.ts', source: `export const leaf = () => 'v2';` });
  assert.ok(revLeaf.affectedFiles.includes('src/leaf.ts'));
  assert.ok(revLeaf.affectedFiles.includes('src/mid.ts'));
  assert.ok(revLeaf.affectedFiles.includes('src/main.ts'));
});

test('@valdevra/core Phase 40A: Styles Hardening — escaped utilities, CSS nesting, CSS Modules composes, design tokens, plugins, StyleRegistry, font-face, responsive picture & SRI', async () => {
  // 1. Escaped utility selectors & CSS Nesting expansion in scopeCss
  const nestedCss = `.card {
  padding: 8px;
  & .title:hover { color: red; }
  > .badge { color: blue; }
  @media (min-width: 768px) {
    .inner { gap: 4px; }
  }
}
.md\\:flex:hover { display: flex; }
[data-attr="a.b"] { border: 1px solid #000; }`;

  const scoped = scopeCss(nestedCss, 'Phase40Card', { mode: 'attribute', minify: false });
  assert.equal(scoped.css.includes(`.md\\:flex[${scoped.scopeAttr}]:hover`), true);
  assert.equal(scoped.css.includes(`.md[${scoped.scopeAttr}]\\:flex`), false);
  assert.equal(scoped.css.includes(`.card[${scoped.scopeAttr}] .title[${scoped.scopeAttr}]:hover`), true);
  assert.equal(scoped.css.includes(`.card[${scoped.scopeAttr}] > .badge[${scoped.scopeAttr}]`), true);
  assert.equal(scoped.css.includes(`@media (min-width: 768px)`), true);
  assert.equal(scoped.css.includes(`.inner[${scoped.scopeAttr}]`), true);
  assert.equal(scoped.css.includes(`[data-attr="a.b"][${scoped.scopeAttr}]`), true);

  // 2. CSS Modules composes:, :local(), quote/bracket safety, camelCaseLocals
  const mod = compileCssModule(
    `:local(.base-btn) { padding: 4px; }
.primary-btn {
  composes: base-btn;
  color: white;
}
[data-cls="foo.bar"] { margin: 0; }`,
    'Buttons.module.css',
    { camelCaseLocals: true }
  );
  assert.ok(mod.classes['base-btn']?.startsWith('base-btn__'));
  assert.ok(mod.classes.baseBtn?.startsWith('base-btn__'));
  assert.ok(mod.classes.primaryBtn?.includes('primary-btn__'));
  assert.ok(mod.classes.primaryBtn?.includes(mod.classes['base-btn'] ?? 'missing'));
  assert.deepEqual(mod.composedFrom['primary-btn'], ['base-btn']);
  assert.equal(mod.css.includes('composes:'), false);
  assert.equal(mod.css.includes(':local('), false);
  assert.equal(mod.css.includes('[data-cls="foo.bar"]'), true);

  // 3. Design tokens + themes + prefers-color-scheme: dark
  const tokens = defineDesignTokens({
    prefix: 'vwf',
    tokens: { surface: '#ffffff', accent: '#4f46e5', spaceMd: 16 },
    themes: { dark: { surface: '#0f172a', accent: '#818cf8' } },
    prefersDarkTheme: 'dark',
  });
  assert.equal(tokens.cssVars.accent, '--vwf-accent');
  assert.equal(tokens.varRef('accent', '#000'), 'var(--vwf-accent, #000)');
  assert.ok(tokens.css.includes('--vwf-space-md: 16;'));
  assert.ok(tokens.css.includes('[data-theme="dark"], .theme-dark'));
  assert.ok(tokens.css.includes('@media (prefers-color-scheme: dark)'));

  // 4. processCss plugins + vendor prefixes + minify
  const processed = processCss('.panel { user-select: none; backdrop-filter: blur(8px); }', {
    componentName: 'Panel',
    vendorPrefix: true,
    minify: true,
    plugins: [
      defineCssPlugin({
        name: 'banner-post',
        order: 'post',
        transform: (css) => `${css}\n.vwf-post { opacity: 1; }`,
      }),
    ],
  });
  assert.deepEqual(processed.pluginsApplied, ['banner-post']);
  assert.ok(processed.css.includes('-webkit-user-select:none'));
  assert.ok(processed.css.includes('-webkit-backdrop-filter:blur(8px)'));
  assert.ok(processed.css.includes('.vwf-post{opacity:1}'));

  // 5. StyleRegistry dedupe + CSP nonce + </style> escape
  const registry = createStyleRegistry();
  assert.equal(registry.register('b', '.b{color:red}', { layer: 'component' }), true);
  assert.equal(registry.register('b', '.b{color:blue}', { layer: 'component' }), false);
  assert.equal(registry.register('a', ':root{--x:1}', { layer: 'tokens' }), true);
  assert.equal(registry.register('x', '.x{content:"</style>"}', { layer: 'override' }), true);
  assert.equal(registry.size(), 3);
  const styleTag = registry.toStyleTag({ nonce: 'n-123' });
  assert.ok(styleTag.includes('nonce="n-123"'));
  assert.equal(styleTag.indexOf(':root{--x:1}') < styleTag.indexOf('.b{color:red}'), true);
  assert.equal(styleTag.includes('"</style>"'), false);
  assert.ok(styleTag.includes('<\\/style'));

  // 6. @font-face, responsive <picture>, SRI & fetchpriority
  const fontCss = renderFontFaceCss([
    { family: 'Plus Jakarta Sans', sources: [{ url: '/fonts/pjs.woff2', format: 'woff2' }], weight: 600 },
  ]);
  assert.ok(fontCss.includes('font-family: "Plus Jakarta Sans";'));
  assert.ok(fontCss.includes('font-display: swap;'));

  const picHtml = renderResponsivePicture({
    src: '/img/hero.png',
    alt: 'Valdevra Hero',
    widths: [640, 1280],
    sources: [{ format: 'avif', widths: [640, 1280] }, { format: 'webp', widths: [640, 1280] }],
    fetchPriority: 'high',
    loading: 'eager',
  });
  assert.ok(picHtml.includes('<picture>') && picHtml.includes('type="image/avif"') && picHtml.includes('fetchpriority="high"'));

  const sri = await computeSriSha256('body{margin:0}');
  assert.ok(sri.startsWith('sha256-'));
  const asyncManifest = await buildAssetManifestAsync([
    { path: 'app.css', content: 'body{margin:0}', preload: true, preloadAs: 'style', fetchPriority: 'high', crossOrigin: 'anonymous' },
  ]);
  const preloadTags = renderAssetPreloadTags(asyncManifest);
  assert.ok(preloadTags.includes('fetchpriority="high"'));
  assert.ok(preloadTags.includes(`integrity="${asyncManifest.entries['app.css']?.integrity}"`));
});

test('@valdevra/core Phase 40B: i18n Hardening — path detection, malformed cookies, tStrict, preloadLocales, formatList & hreflang', async () => {
  const fromPath = detectLocaleFromRequest(
    { url: 'https://valdevra.dev/ar/pricing', headers: { cookie: 'vwf_locale=%E0%A4%A', 'accept-language': 'es-MX' } },
    { supportedLocales: ['en', 'es', 'ar'], defaultLocale: 'en' }
  );
  assert.deepEqual(fromPath, { locale: 'ar', source: 'path', direction: 'rtl' });

  const fromQueryOverPath = detectLocaleFromRequest(
    { url: 'https://valdevra.dev/es/pricing?locale=ar', headers: {} },
    { supportedLocales: ['en', 'es', 'ar'], defaultLocale: 'en' }
  );
  assert.deepEqual(fromQueryOverPath, { locale: 'ar', source: 'query', direction: 'rtl' });

  const i18n = createI18n({
    defaultLocale: 'en',
    supportedLocales: ['en', 'ar', 'fr'],
    messages: { en: { greeting: 'Hello {{name}}' } },
  });
  assert.equal(i18n.isLocaleLoaded('en'), true);
  assert.equal(i18n.isLocaleLoaded('fr'), false);
  assert.equal(i18n.tStrict('greeting', { name: 'Valdevra' }), 'Hello Valdevra');
  assert.throws(() => i18n.tStrict('missing.key'), /Missing i18n translation/);

  const preloaded = await i18n.preloadLocales({
    fr: async () => ({ greeting: 'Bonjour {{name}}' }),
    ar: async () => ({ greeting: 'مرحباً {{name}}' }),
  });
  assert.deepEqual(preloaded, ['fr', 'ar']);
  assert.deepEqual(i18n.loadingLocales.get(), []);
  assert.equal(i18n.isLocaleLoaded('fr'), true);

  i18n.setLocale('ar');
  assert.deepEqual(i18n.getDocumentAttributes(), { lang: 'ar', dir: 'rtl' });
  assert.ok(i18n.formatList(['Edge', 'Node', 'Browser']).length > 0);

  const alternates = buildHreflangAlternates({
    baseUrl: 'https://valdevra.dev',
    path: '/docs',
    locales: ['en', 'ar'],
    defaultLocale: 'en',
  });
  assert.equal(alternates.length, 3);
  assert.equal(alternates[0]?.href, 'https://valdevra.dev/docs');
  assert.equal(alternates[1]?.href, 'https://valdevra.dev/ar/docs');
  assert.equal(alternates[2]?.hreflang, 'x-default');

  const cookie = serializeLocaleCookie('ar-EG', { sameSite: 'Strict', maxAgeSeconds: 3600 });
  assert.ok(cookie.includes('vwf_locale=ar-EG'));
  assert.ok(cookie.includes('SameSite=Strict'));
  assert.ok(cookie.includes('Secure'));
});

test('@valdevra/core Phase 40C: SEO & A11y Hardening — quote/comment-safe DOM tokenizer, WCAG 2.1 rules, FocusTrap, Canonical & Schema.org', () => {
  // Quote & comment resilience: > inside attribute and invalid tags in comments/script must not false-positive
  const cleanHtml = `<html lang="en">
    <head>
      <title>Phase 40 Clean</title>
      <meta name="description" content="Resilient HTML tokenization check for accessibility audits." />
    </head>
    <body>
      <!-- <img src="/ignored-in-comment.png"> -->
      <script>const html = "<img src='/ignored-in-script.png'>";</script>
      <main>
        <h1>Overview</h1>
        <button type="button" title="1 > 0 check">Run Check</button>
      </main>
    </body>
  </html>`;
  const cleanA11y = auditAccessibilityHtml(cleanHtml);
  assert.equal(cleanA11y.passed, true);
  assert.equal(cleanA11y.errorCount, 0);

  const expandedBadHtml = `<html lang="ar">
    <head>
      <title>One</title><title>Two</title>
      <meta name="description" content="First" />
      <meta name="description" content="Second" />
      <meta name="viewport" content="width=device-width, user-scalable=no" />
      <meta name="robots" content="noindex, nofollow" />
    </head>
    <body>
      <main>
        <h1 aria-labelledby="missing-heading-ref">Title</h1>
        <fieldset><input id="f1" type="text" aria-label="Field" /></fieldset>
        <div role="button" onclick="go()">Clickable Role</div>
        <div aria-hidden="true"><button type="button">HiddenBtn</button></div>
      </main>
    </body>
  </html>`;
  const badA11y = auditAccessibilityHtml(expandedBadHtml);
  const badCodes = new Set(badA11y.issues.map((i) => i.code));
  for (const expectedCode of [
    'A11Y_ARIA_HIDDEN_FOCUSABLE',
    'A11Y_BROKEN_ARIA_REF',
    'A11Y_VIEWPORT_ZOOM_LOCK',
    'A11Y_RTL_DIR_MISSING',
    'A11Y_FIELDSET_MISSING_LEGEND',
    'A11Y_CLICKABLE_NO_TABINDEX',
  ]) {
    assert.ok(badCodes.has(expectedCode), `Expected WCAG 2.1 code ${expectedCode}`);
  }

  const trap = createFocusTrap(['btn-1', 'btn-2', 'btn-3'], { initialId: 'btn-1', restoreTargetId: 'trigger' });
  assert.equal(trap.getActiveId(), 'btn-1');
  assert.equal(trap.handleKeyDown('Tab', true).nextId, 'btn-3');
  assert.equal(trap.handleKeyDown('Tab', false).nextId, 'btn-1');
  const esc = trap.handleKeyDown('Escape');
  assert.equal(esc.escaped, true);
  assert.equal(esc.nextId, 'trigger');
  assert.equal(trap.isActive(), false);

  assert.equal(
    normalizeCanonicalUrl('https://valdevra.dev/docs/?utm_source=x&fbclid=1&tab=api#sec', { trailingSlash: 'strip' }),
    'https://valdevra.dev/docs?tab=api'
  );
  const orgLd = createOrganizationJsonLd({ name: 'Valdevra', url: 'https://valdevra.dev', sameAs: ['https://github.com/valdevra'] });
  const bcLd = createBreadcrumbJsonLd([{ name: 'Home', url: 'https://valdevra.dev/' }, { name: 'Docs', url: 'https://valdevra.dev/docs' }]);
  const artLd = createArticleJsonLd({ headline: 'Phase 40', datePublished: '2026-12-17', authorName: 'Valdevra' });
  const prodLd = createProductJsonLd({ name: 'Valdevra Pro', price: 0, currency: 'USD' });
  assert.equal(orgLd['@type'], 'Organization');
  assert.equal((bcLd.itemListElement as unknown[]).length, 2);
  assert.equal(artLd['@type'], 'Article');
  assert.equal(prodLd['@type'], 'Product');

  const smIndex = generateSitemapIndexXml([{ loc: 'https://valdevra.dev/sitemap-1.xml', lastmod: '2026-12-17' }]);
  assert.ok(smIndex.includes('<sitemapindex') && smIndex.includes('sitemap-1.xml'));

  const seoBad = auditSeoMetadata(
    { title: 'One | Valdevra', description: 'Short valid description for auditing duplicate title and noindex tags cleanly.' },
    expandedBadHtml
  );
  const seoCodes = new Set(seoBad.issues.map((i) => i.code));
  assert.ok(seoCodes.has('SEO_DUPLICATE_TITLE'));
  assert.ok(seoCodes.has('SEO_DUPLICATE_DESCRIPTION'));
  assert.ok(seoCodes.has('SEO_NOINDEX_DIRECTIVE'));
});

test('Phase 41: Security Infrastructure Hardening (HTML/URL Allowlist, DNS-Rebinding SSRF, Prototype Guards, CSRF, HMAC & Headers)', async () => {
  // 1. Constant-time comparison
  assert.equal(constantTimeEqual('abc123', 'abc123'), true);
  assert.equal(constantTimeEqual('abc123', 'abc124'), false);
  assert.equal(constantTimeEqual('short', 'much-longer-string'), false);
  assert.equal(constantTimeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);

  // 2. Entity/control-obfuscated URLs & quote/comment-safe allowlist HTML sanitization
  assert.equal(sanitizeUrl('javascript&#58;alert(1)'), '#blocked');
  assert.equal(sanitizeUrl('jav&#x09;ascript:alert(1)'), '#blocked');
  assert.equal(sanitizeUrl('vbscript:msgbox(1)'), '#blocked');
  assert.equal(sanitizeUrl('https://evil.test\\path'), '#blocked');
  assert.equal(sanitizeUrl('//evil.test/steal'), '#blocked');
  assert.equal(sanitizeUrl('//cdn.valdevra.dev/app.js', { allowProtocolRelative: true }), '//cdn.valdevra.dev/app.js');
  assert.equal(sanitizeUrl('https://valdevra.dev/docs?q=1'), 'https://valdevra.dev/docs?q=1');
  assert.equal(sanitizeUrl('/dashboard#overview'), '/dashboard#overview');

  const mXssSample = [
    '<p title="1 > 0" onclick="alert(1)">Hello <strong>World</strong></p>',
    '<ScRiPt>evil()</ScRiPt>',
    '<scr<script>ipt>mXssMarker()</script>',
    '<svg><onload=alert(1)><circle /></svg>',
    '<style>body{background:url(javascript:alert(1))}</style>',
    '<textarea><script>bad()</script></textarea>',
    '<a href="jav&#x09;ascript&#58;alert(1)" target="_blank">BadLink</a>',
    '<a href="https://docs.valdevra.dev" target="_blank">SafeDocs</a>',
    '<img src="https://cdn.valdevra.dev/a.png" srcset="javascript:alert(1) 1x, https://cdn.valdevra.dev/a@2x.png 2x" onerror="x()">',
    '<!-- hidden comment -->',
  ].join('');
  const cleanHtml = sanitizeHtmlSubset(mXssSample);
  assert.ok(cleanHtml.includes('<p title="1 &gt; 0">Hello <strong>World</strong></p>'));
  assert.ok(!cleanHtml.includes('<script'));
  assert.ok(!cleanHtml.toLowerCase().includes('<scr'));
  assert.ok(!cleanHtml.includes('evil()'));
  assert.ok(!cleanHtml.includes('<svg'));
  assert.ok(!cleanHtml.includes('background:url'));
  assert.ok(!cleanHtml.includes('<textarea'));
  assert.ok(!cleanHtml.includes('onclick='));
  assert.ok(!cleanHtml.includes('onerror='));
  assert.ok(!cleanHtml.includes('hidden comment'));
  assert.ok(cleanHtml.includes('href="#blocked"'));
  assert.ok(cleanHtml.includes('<a href="https://docs.valdevra.dev/" target="_blank" rel="noopener noreferrer">SafeDocs</a>'));
  assert.ok(!cleanHtml.includes('javascript:'));
  assert.ok(cleanHtml.includes('srcset="https://cdn.valdevra.dev/a@2x.png 2x"'));

  const withComments = sanitizeHtmlSubset('<p>Hi</p><!-- keep --!> me -->', { preserveComments: true });
  assert.ok(withComments.includes('<p>Hi</p>'));
  assert.ok(!withComments.includes('--!>'));

  // 3. BOM-prefixed MIME detection & path traversal control char defense
  const bomSvg = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')]);
  assert.equal(detectSecurityMime(bomSvg), 'image/svg+xml');
  assert.throws(() => resolveSafePath('/uploads', 'ok\x07bad.txt'), { code: 'PATH_NULL_BYTE' });

  // 4. Extended IPv6/CGNAT SSRF, DNS-rebinding gate & cross-origin redirect credential stripping
  for (const ssrfTarget of [
    'https://[fd00:ec2::254]/latest/meta-data/',
    'https://[fe80::1%25eth0]/admin',
    'https://[64:ff9b::127.0.0.1]/metrics',
    'https://[2002:7f00:0001::1]/internal',
    'https://100.100.100.200/latest/meta-data',
    'https://127.1/admin',
    'https://metadata.goog/computeMetadata/v1/',
    'https://api.example.com\\@127.0.0.1/',
  ]) {
    const blocked = validateOutboundUrl(ssrfTarget);
    assert.equal(blocked.ok, false, `Expected SSRF block for ${ssrfTarget}`);
  }

  const rebindBlocked = await validateOutboundUrlAsync('https://rebind.valdevra.test/hook', {
    resolveDns: async () => ['169.254.169.254'],
  });
  assert.equal(rebindBlocked.ok, false);
  assert.equal(rebindBlocked.code, 'PRIVATE_NETWORK_BLOCKED');

  const rebindEmpty = await validateOutboundUrlAsync('https://missing.valdevra.test/hook', {
    resolveDns: async () => [],
  });
  assert.equal(rebindEmpty.ok, false);

  const observedRedirectHeaders: Array<{ url: string; auth: string | null; cookie: string | null }> = [];
  const redirectSafeFetch = createSafeFetch({
    resolveDns: async () => ['93.184.216.34'],
    fetchImpl: async (input, init) => {
      const h = new Headers(init?.headers);
      observedRedirectHeaders.push({
        url: String(input),
        auth: h.get('authorization'),
        cookie: h.get('cookie'),
      });
      if (String(input).startsWith('https://origin-a.test')) {
        return new Response(null, { status: 302, headers: { location: 'https://origin-b.test/final' } });
      }
      return new Response('ok', { status: 200 });
    },
  });
  const redirectRes = await redirectSafeFetch('https://origin-a.test/start', {
    headers: { authorization: 'Bearer super-secret', cookie: 'sid=abc' },
  });
  assert.equal(redirectRes.status, 200);
  assert.equal(observedRedirectHeaders[0]?.auth, 'Bearer super-secret');
  assert.equal(observedRedirectHeaders[0]?.cookie, 'sid=abc');
  assert.equal(observedRedirectHeaders[1]?.auth, null);
  assert.equal(observedRedirectHeaders[1]?.cookie, null);

  // 5. Prototype-pollution-safe JSON parse & object sanitization
  const maliciousJson = '{"user":{"name":"Ada"},"__proto__":{"polluted":true},"constructor":{"x":1},"prototype":{"y":2}}';
  const cleanPayload = safeJsonParse<{ user: { name: string } }>(maliciousJson);
  assert.equal(cleanPayload.user.name, 'Ada');
  assert.equal(Object.prototype.hasOwnProperty.call(cleanPayload, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleanPayload, 'constructor'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.deepEqual(sanitizeObjectKeys({ keep: 1, __proto__: { bad: 2 }, stripMe: 3 } as Record<string, unknown>, { stripKeys: ['stripMe'] }), { keep: 1 });
  assert.throws(() => safeJsonParse('{"a":{"b":{"c":1}}}', { maxDepth: 2 }), { code: 'MAX_DEPTH_EXCEEDED' });
  assert.throws(() => safeJsonParse('{"a":"longpayload"}', { maxBytes: 8 }), { code: 'JSON_PAYLOAD_TOO_LARGE' });

  // 6. Web Crypto double-submit CSRF & HMAC request/webhook signer
  const csrf = createCsrfTokenManager({ secret: 'phase41-csrf-secret-key-min-32chars', ttlMs: 10_000 });
  const issuedCsrf = await csrf.issueToken('u_41', 1_000);
  assert.equal((await csrf.verifyToken(issuedCsrf.token, issuedCsrf.token, 5_000)).valid, true);
  assert.equal((await csrf.verifyToken(issuedCsrf.token, 'wrong', 5_000)).valid, false);
  assert.equal((await csrf.verifyToken(issuedCsrf.token, `${issuedCsrf.token}tamper`, 5_000)).valid, false);
  assert.equal((await csrf.verifyToken(issuedCsrf.token, issuedCsrf.token, 20_000)).valid, false);
  const csrfCookie = csrf.issueCookieHeader(issuedCsrf.token, { sameSite: 'Strict' });
  assert.ok(csrfCookie.includes('vwf_csrf=') && csrfCookie.includes('SameSite=Strict') && csrfCookie.includes('Secure'));

  const signer = createRequestSigner({ secret: 'webhook-signing-secret-phase41', toleranceMs: 60_000 });
  const signed = await signer.sign('{"event":"deploy.done"}', 100_000);
  assert.equal((await signer.verify({ payload: '{"event":"deploy.done"}', headerValue: signed.headerValue, nowMs: 120_000 })).valid, true);
  assert.equal((await signer.verify({ payload: '{"event":"tampered"}', headerValue: signed.headerValue, nowMs: 120_000 })).valid, false);
  assert.equal((await signer.verify({ payload: '{"event":"deploy.done"}', headerValue: signed.headerValue, nowMs: 200_000 })).valid, false);

  // 7. Bounded rate limiter
  const limiter = createRateLimiter({ windowMs: 1_000, max: 2, maxEntries: 16 });
  assert.equal(limiter.consume('ip:1', 1, 100).allowed, true);
  assert.equal(limiter.consume('ip:1', 1, 200).allowed, true);
  const blockedRate = limiter.consume('ip:1', 1, 300);
  assert.equal(blockedRate.allowed, false);
  assert.equal(blockedRate.retryAfterMs, 800);
  assert.equal(limiter.consume('ip:1', 1, 1_200).allowed, true);

  // 8. Unified security headers builder + CRLF injection block + expanded auditSecurityConfig
  const secHeaders = buildSecurityHeaders({
    contentSecurityPolicy: { directives: { scriptSrc: ["'self'"] }, nonce: 'nonce41', reportOnly: true },
    strictTransportSecurity: { maxAgeSec: 31_536_000, includeSubDomains: true, preload: true },
    permissionsPolicy: { camera: [], geolocation: ['self'] },
    crossOriginOpenerPolicy: 'same-origin',
    crossOriginEmbedderPolicy: 'credentialless',
    crossOriginResourcePolicy: 'same-origin',
    dnsPrefetchControl: 'off',
    originAgentCluster: true,
    permittedCrossDomainPolicies: 'none',
  });
  assert.equal(secHeaders['x-content-type-options'], 'nosniff');
  assert.equal(secHeaders['x-frame-options'], 'DENY');
  assert.ok(secHeaders['content-security-policy-report-only']?.includes("'nonce-nonce41'"));
  assert.equal(secHeaders['strict-transport-security'], 'max-age=31536000; includeSubDomains; preload');
  assert.equal(secHeaders['permissions-policy'], 'camera=(), geolocation=(self)');
  assert.equal(secHeaders['cross-origin-opener-policy'], 'same-origin');
  assert.equal(secHeaders['cross-origin-embedder-policy'], 'credentialless');
  assert.equal(secHeaders['cross-origin-resource-policy'], 'same-origin');
  assert.equal(secHeaders['origin-agent-cluster'], '?1');
  assert.throws(() => buildSecurityHeaders({ referrerPolicy: 'no-referrer\r\nx-injected: 1' }), { code: 'HEADER_INJECTION' });

  const expandedAudit = auditSecurityConfig({
    corsOrigin: ['https://valdevra.dev'],
    sessionSecret: 'super-strong-session-secret-32chars!!',
    jwtSecret: 'super-strong-jwt-secret-key-32chars!!',
    cookieSecure: true,
    cookieHttpOnly: true,
    cookieSameSite: 'Lax',
    csrfEnabled: true,
    rateLimitEnabled: true,
    cspEnabled: true,
    cspDirectives: { scriptSrc: ["'self'", "'unsafe-eval'", "'unsafe-inline'"] },
    exposeStackTraces: false,
    httpsEnforced: true,
    hstsMaxAge: 3600,
    hidePoweredBy: false,
    coop: false,
    corp: false,
    webhookSignatureRequired: false,
  });
  const secCodes = new Set(expandedAudit.issues.map((i) => i.code));
  for (const code of [
    'SEC_CSP_UNSAFE_EVAL',
    'SEC_CSP_WEAK_SCRIPT_SRC',
    'SEC_HSTS_SHORT_MAX_AGE',
    'SEC_POWERED_BY_EXPOSED',
    'SEC_COOP_DISABLED',
    'SEC_CORP_DISABLED',
    'SEC_WEBHOOK_UNSIGNED',
  ]) {
    assert.ok(secCodes.has(code), `Expected expanded security code ${code}`);
  }
});

test('Phase 42: Reactive Signals Push-Pull Zero-Glitch DAG, EffectScope, createSelector, Collections & Watchers', async () => {
  // 1. Zero-glitch Diamond DAG (A -> B & C -> D -> effect) & per-listener batched subscribe coalescing
  const a = signal(1, { name: 'dag.a' });
  const b = computed(() => a.get() * 2, { name: 'dag.b' });
  const c = computed(() => a.get() + 10, { name: 'dag.c' });
  let dComputes = 0;
  const d = computed(
    () => {
      dComputes += 1;
      return b.get() + c.get();
    },
    { name: 'dag.d' }
  );
  const observedD: number[] = [];
  const stopDagEffect = effect(() => {
    observedD.push(d.get());
  });
  const subValues: number[] = [];
  const unsubA = a.subscribe((vNext) => subValues.push(vNext));

  assert.deepEqual(observedD, [13]);
  assert.equal(dComputes, 1);

  a.set(5); // Must run d ONCE and effect ONCE with final coherent value 25 (no 21 or 17 intermediate glitch)
  assert.deepEqual(observedD, [13, 25]);
  assert.equal(dComputes, 2);

  batch(() => {
    a.set(6);
    a.set(10);
  });
  assert.deepEqual(observedD, [13, 25, 40]);
  assert.deepEqual(subValues, [1, 5, 10]);
  unsubA();
  stopDagEffect();
  a.dispose();
  b.dispose();
  c.dispose();
  d.dispose();

  // 2. Early cutoff memoization & dynamic conditional branch tracking
  const toggle = signal(true);
  const hotBranch = signal('hot-1');
  const coldBranch = signal('cold-1');
  let dynEffectRuns = 0;
  let lastBranchVal = '';
  const stopDyn = effect(() => {
    dynEffectRuns += 1;
    lastBranchVal = toggle.get() ? hotBranch.get() : coldBranch.get();
  });
  assert.equal(lastBranchVal, 'hot-1');
  coldBranch.set('cold-2'); // coldBranch not currently tracked -> must NOT re-run effect!
  assert.equal(dynEffectRuns, 1);
  toggle.set(false);
  assert.equal(lastBranchVal, 'cold-2');
  assert.equal(dynEffectRuns, 2);
  hotBranch.set('hot-2'); // hotBranch now unsubscribed -> must NOT re-run effect!
  assert.equal(dynEffectRuns, 2);
  stopDyn();

  const numSig = signal(1);
  const isPositive = computed(() => numSig.get() > 0);
  const labelFromSign = computed(() => (isPositive.get() ? 'pos' : 'neg'));
  let cutoffEffectRuns = 0;
  const stopCutoff = effect(() => {
    cutoffEffectRuns += 1;
    void labelFromSign.get();
  });
  assert.equal(cutoffEffectRuns, 1);
  numSig.set(2);
  numSig.set(99);
  // isPositive remains true across 1 -> 2 -> 99, so labelFromSign & effect are skipped completely!
  assert.equal(cutoffEffectRuns, 1);
  numSig.set(-1);
  assert.equal(cutoffEffectRuns, 2);
  stopCutoff();

  // 3. Lazy computed, writableComputed, circular computed & infinite effect loop guard
  let lazyRuns = 0;
  const baseCount = signal(3);
  const lazyQuad = computed(
    () => {
      lazyRuns += 1;
      return baseCount.get() * 4;
    },
    { lazy: true }
  );
  assert.equal(lazyRuns, 0);
  assert.equal(lazyQuad.get(), 12);
  assert.equal(lazyRuns, 1);

  const rwPercent = writableComputed({
    get: () => baseCount.get() * 10,
    set: (pct) => baseCount.set(Math.floor(pct / 10)),
  });
  rwPercent.set(70);
  assert.equal(baseCount.get(), 7);
  assert.equal(rwPercent.get(), 70);

  let selfRef!: ComputedSignal<number>;
  selfRef = computed(() => selfRef.get() + 1, { lazy: true });
  assert.throws(() => selfRef.get(), (err) => err instanceof ValdevraSignalError && err.code === 'CIRCULAR_DEPENDENCY');

  const ping = signal(0);
  const pong = signal(0);
  const loopScope = effectScope();
  assert.throws(
    () => {
      loopScope.run(() => {
        effect(() => {
          pong.set(ping.get() + 1);
        });
        effect(() => {
          ping.set(pong.get() + 1);
        });
      });
    },
    (err) => err instanceof ValdevraSignalError && err.code === 'INFINITE_EFFECT_LOOP'
  );
  loopScope.stop();

  // 4. effectScope (nested, detached, LIFO cleanups, pause/resume) & createSelector O(1)
  const parentScope = effectScope();
  const childScope = effectScope(); // detached or nested? Created outside right now; let's nest inside parentScope
  void childScope.stop();
  const cleanupOrder: string[] = [];
  const scopedCount = signal(1);
  let scopedObserved = 0;
  let nestedChildScope!: ReturnType<typeof effectScope>;
  let detachedScope!: ReturnType<typeof effectScope>;

  parentScope.run(() => {
    assert.equal(getCurrentScope(), parentScope);
    onScopeDispose(() => cleanupOrder.push('parent-1'));
    nestedChildScope = effectScope();
    nestedChildScope.run(() => {
      onScopeDispose(() => cleanupOrder.push('child-1'));
      effect(() => {
        scopedObserved = scopedCount.get() * 10;
      });
    });
    detachedScope = effectScope(true);
    detachedScope.run(() => {
      onScopeDispose(() => cleanupOrder.push('detached-1'));
    });
    onScopeDispose(() => cleanupOrder.push('parent-2'));
  });

  assert.equal(scopedObserved, 10);
  parentScope.pause();
  assert.equal(parentScope.paused, true);
  assert.equal(nestedChildScope.paused, true);
  scopedCount.set(4);
  assert.equal(scopedObserved, 10); // paused: deferred
  parentScope.resume();
  assert.equal(scopedObserved, 40); // resumed: flushed

  parentScope.stop();
  assert.equal(parentScope.active, false);
  assert.equal(nestedChildScope.active, false);
  assert.equal(detachedScope.active, true); // detached survives parent stop
  scopedCount.set(9);
  assert.equal(scopedObserved, 40); // stopped
  // Children tear down first, followed by parent cleanups in strict LIFO order
  assert.deepEqual(cleanupOrder, ['child-1', 'parent-2', 'parent-1']);
  detachedScope.stop();
  assert.deepEqual(cleanupOrder, ['child-1', 'parent-2', 'parent-1', 'detached-1']);

  const selectedId = signal(1);
  const isRowSelected = createSelector(() => selectedId.get());
  const rowChecks = [0, 0, 0, 0];
  const selScope = effectScope();
  selScope.run(() => {
    for (let id = 0; id < 4; id++) {
      effect(() => {
        rowChecks[id] += 1;
        void isRowSelected(id);
      });
    }
  });
  assert.deepEqual(rowChecks, [1, 1, 1, 1]);
  selectedId.set(3); // ONLY row 1 (deselected) and row 3 (selected) should re-run!
  assert.deepEqual(rowChecks, [1, 2, 1, 2]);
  selScope.stop();

  // 5. Reactive Map, Set, Array batched mutators + toRaw identity, shallowReactive, readonly, shallowReadonly, markRaw
  const rMap = reactive(new Map<string, { score: number }>([['alpha', { score: 10 }], ['beta', { score: 20 }]]));
  let alphaRuns = 0;
  let alphaScore = 0;
  let mapSizeRuns = 0;
  const stopMapEff = effect(() => {
    alphaRuns += 1;
    alphaScore = rMap.get('alpha')?.score ?? 0;
  });
  const stopMapSize = effect(() => {
    mapSizeRuns += 1;
    void rMap.size;
  });
  rMap.set('beta', { score: 25 }); // Same size & different key: must NOT re-run alphaRuns or mapSizeRuns!
  assert.equal(alphaRuns, 1);
  assert.equal(mapSizeRuns, 1);
  rMap.get('alpha')!.score = 42;
  assert.equal(alphaScore, 42);
  assert.equal(alphaRuns, 2);
  rMap.set('gamma', { score: 30 });
  assert.equal(mapSizeRuns, 2);
  stopMapEff();
  stopMapSize();

  const rSet = reactive(new Set<string>(['init']));
  let hasProdRuns = 0;
  let hasProdVal = false;
  const stopSetEff = effect(() => {
    hasProdRuns += 1;
    hasProdVal = rSet.has('prod');
  });
  rSet.add('dev'); // unrelated item -> has('prod') effect should NOT re-run
  assert.equal(hasProdRuns, 1);
  rSet.add('prod');
  assert.equal(hasProdRuns, 2);
  assert.equal(hasProdVal, true);
  stopSetEff();

  const rawItem = { id: 'x' };
  const rArr = reactive([rawItem]);
  let arrPushRuns = 0;
  const stopArrEff = effect(() => {
    arrPushRuns += 1;
    void rArr.length;
  });
  rArr.push({ id: 'y' }, { id: 'z' }); // batched -> only 1 effect re-run
  assert.equal(arrPushRuns, 2);
  assert.equal(rArr.includes(rawItem), true);
  assert.equal(rArr.includes(rArr[0]), true);
  assert.equal(rArr.indexOf(rawItem), 0);
  stopArrEff();

  const shState = shallowReactive({ top: 1, nested: { deep: 10 } });
  assert.equal(isShallow(shState), true);
  assert.equal(isReactive(shState.nested), false);
  let shRuns = 0;
  const stopShEff = effect(() => {
    shRuns += 1;
    void shState.top;
    void shState.nested.deep;
  });
  shState.nested.deep = 20; // shallow: nested mutation is non-reactive
  assert.equal(shRuns, 1);
  shState.top = 2;
  assert.equal(shRuns, 2);
  stopShEff();

  const roDeep = readonly({ cfg: { mode: 'strict' }, list: new Map([['a', 1]]) });
  assert.equal(isReadonly(roDeep), true);
  assert.equal(isReadonly(roDeep.cfg), true);
  assert.equal(isProxy(roDeep), true);
  assert.throws(() => {
    (roDeep.cfg as { mode: string }).mode = 'loose';
  });
  assert.throws(() => {
    (roDeep.list as Map<string, number>).set('a', 2);
  }, { code: 'READONLY_MUTATION' });
  const roShallow = shallowReadonly({ inner: { mutable: 1 } });
  assert.equal(isReadonly(roShallow.inner), false);

  const nonReactiveRaw = markRaw({ heavyBuffer: new Uint8Array([1, 2, 3]) });
  const holder = reactive({ raw: nonReactiveRaw });
  assert.equal(isReactive(holder.raw), false);
  assert.equal(holder.raw, nonReactiveRaw);

  // 6. Multi-source, deep (with cyclic safety), once, flush: 'microtask' watch() & watchEffect()
  const wA = signal(1);
  const wB = signal('a');
  const multiLog: string[] = [];
  const stopMulti = watch([wA, wB], ([na, nb], prevTuple) => {
    multiLog.push(`${prevTuple?.[0] ?? 0}:${prevTuple?.[1] ?? 'init'}->${na}:${nb}`);
  });
  wA.set(2);
  wB.set('b');
  assert.deepEqual(multiLog, ['1:a->2:a', '2:a->2:b']);
  stopMulti();

  const cyclicObj: { count: number; self?: unknown } = { count: 1 };
  cyclicObj.self = cyclicObj;
  const rDeep = reactive(cyclicObj);
  let deepHits = 0;
  const stopDeepWatch = watch(
    rDeep,
    () => {
      deepHits += 1;
    },
    { once: true, flush: 'microtask' }
  );
  rDeep.count = 2;
  rDeep.count = 3; // Coalesced in microtask & triggered once with { once: true }
  assert.equal(deepHits, 0);
  await nextTick();
  assert.equal(deepHits, 1);
  rDeep.count = 4; // once: true disposed after firing once
  await nextTick();
  assert.equal(deepHits, 1);
  stopDeepWatch();

  const weSrc = signal(10);
  const weLog: number[] = [];
  const weCleanups: number[] = [];
  const stopWe = watchEffect(
    (onCleanupCb) => {
      const snap = weSrc.get();
      weLog.push(snap);
      onCleanupCb(() => weCleanups.push(snap));
    },
    { flush: 'microtask' }
  );
  assert.deepEqual(weLog, [10]); // initial sync collection
  weSrc.set(20);
  weSrc.set(30);
  assert.deepEqual(weLog, [10]); // deferred until microtask
  await nextTick();
  assert.deepEqual(weLog, [10, 30]);
  assert.deepEqual(weCleanups, [10]);
  stopWe();
  assert.deepEqual(weCleanups, [10, 30]);
});

test('@valdevra/core Phase 43 DI: captive dependency guard, child containers, multi-binding, async factories, tags & transient disposal', async () => {
  // 1. Conflict policies ('throw' | 'keep' | 'replace') + error codes
  const CfgTok = createToken<string>('Cfg');
  const dupDi = createContainer().registerValue(CfgTok, 'v1', { tags: ['config', 'boot'] });
  assert.throws(
    () => dupDi.registerValue(CfgTok, 'v2', { ifRegistered: 'throw' }),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'DUPLICATE_SERVICE'
  );
  dupDi.registerValue(CfgTok, 'v2', { ifRegistered: 'keep' });
  assert.equal(dupDi.resolve(CfgTok), 'v1');
  assert.equal(dupDi.hasTag('boot'), true);
  assert.equal(dupDi.findByTag('config').length, 1);

  // 2. Captive dependency detection (singleton -> scoped / transient)
  const ScopedCtxTok = createToken<{ reqId: string }>('ReqCtx');
  const TransientTok = createToken<{ tick: number }>('TransientTick');
  const LeakySingleton = createToken('Leaky');
  const strictDi = createContainer({ strict: true })
    .register(ScopedCtxTok, () => ({ reqId: 'r1' }), { lifetime: 'scoped' })
    .register(TransientTok, () => ({ tick: 1 }), { lifetime: 'transient' })
    .register(LeakySingleton, () => ({}), {
      lifetime: 'singleton',
      dependencies: [ScopedCtxTok],
    });
  assert.equal(strictDi.detectCaptiveDependencies().length, 1);
  assert.throws(
    () => strictDi.validateGraph(),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CAPTIVE_DEPENDENCY'
  );

  // 3. Hierarchical child containers & isolated overrides + disposal
  const ParentOnlyTok = createToken<string>('ParentSvc');
  let parentDisposed = false;
  let childDisposed = false;
  const root = createContainer()
    .registerValue(CfgTok, 'root-cfg')
    .register(ParentOnlyTok, () => 'parent-inst')
    .register(
      createToken('DisposableRoot'),
      () => ({
        dispose: () => {
          parentDisposed = true;
        },
      }),
      { lifetime: 'singleton' }
    );
  const child = root.createChildContainer();
  const ChildOnlyTok = createToken<{ dispose: () => void }>('ChildSvc');
  child
    .registerValue(CfgTok, 'child-cfg')
    .register(
      ChildOnlyTok,
      () => ({
        dispose: () => {
          childDisposed = true;
        },
      }),
      { lifetime: 'singleton' }
    );
  assert.equal(child.resolve(CfgTok), 'child-cfg');
  assert.equal(root.resolve(CfgTok), 'root-cfg');
  assert.equal(child.resolve(ParentOnlyTok), 'parent-inst');
  child.resolve(ChildOnlyTok);
  await child.dispose();
  assert.equal(childDisposed, true);
  assert.equal(parentDisposed, false);
  assert.throws(
    () => child.resolve(CfgTok),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CONTAINER_DISPOSED'
  );

  // 4. Multi-binding & async singleton coalescing + sync guard
  const HookTok = createToken<string>('Hook');
  const AsyncDbTok = createToken<{ connected: boolean }>('AsyncDb');
  let asyncFactoryRuns = 0;
  const appDi = createContainer()
    .register(HookTok, () => 'first', { multi: true, tags: ['hook'] })
    .register(HookTok, () => 'second', { multi: true, tags: ['hook'] })
    .registerAsync(AsyncDbTok, async () => {
      asyncFactoryRuns += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { connected: true };
    });
  assert.deepEqual(appDi.resolveAll(HookTok), ['first', 'second']);
  assert.throws(
    () => appDi.resolve(AsyncDbTok),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'ASYNC_RESOLUTION_REQUIRED'
  );
  const [db1, db2] = await Promise.all([
    appDi.resolveAsync(AsyncDbTok),
    appDi.resolveAsync(AsyncDbTok),
  ]);
  assert.equal(db1 === db2, true);
  assert.equal(asyncFactoryRuns, 1);

  // 5. Transient disposable tracking & post-dispose scope safety
  let transientDisposedCount = 0;
  const TempResTok = createToken<{ dispose: () => void }>('TempRes');
  appDi.register(
    TempResTok,
    () => ({
      dispose: () => {
        transientDisposedCount += 1;
      },
    }),
    { lifetime: 'transient' }
  );
  const scope = appDi.createScope();
  scope.resolve(TempResTok);
  scope.resolve(TempResTok);
  assert.equal(transientDisposedCount, 0);
  await scope.dispose();
  assert.equal(transientDisposedCount, 2);
  assert.equal(scope.isDisposed(), true);
  assert.throws(
    () => scope.resolve(TempResTok),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CONTAINER_DISPOSED'
  );
  await appDi.dispose();
  assert.equal(appDi.isDisposed(), true);
});

test('@valdevra/core Phase 43 Governance & Runtime: HMAC audit log anchors, deep secret redaction, rate-limited capabilities & parallel health timeouts', async () => {
  // 1. Audit log ring-buffer eviction anchor & Web Crypto HMAC-SHA256 verification
  const audit = createAuditLog({ maxEvents: 10, signingSecret: 'phase43-hmac-key' });
  for (let i = 0; i < 14; i++) {
    await audit.recordAsync({
      category: 'auth',
      action: `login:${i}`,
      outcome: 'allowed',
      actorId: `u_${i}`,
    });
  }
  assert.equal(audit.count(), 10);
  const status = audit.getChainStatus();
  assert.equal(status.prunedCount, 4);
  assert.equal(status.totalRecorded, 14);
  assert.ok(status.anchorHash && status.anchorHash !== '0000000000000000');
  assert.equal(audit.verifyIntegrity().valid, true);
  const cryptoOk = await audit.verifyCryptographicIntegrity();
  assert.equal(cryptoOk.valid, true);
  assert.equal(cryptoOk.signedCount, 10);
  assert.equal(cryptoOk.prunedCount, 4);
  const ndjsonLines = audit.exportNdjson().trim().split('\n');
  assert.equal(ndjsonLines.length, 10);
  const wrongSecret = await audit.verifyCryptographicIntegrity({ signingSecret: 'wrong-key' });
  assert.equal(wrongSecret.valid, false);
  assert.equal(wrongSecret.reason, 'invalid_hmac');

  // 2. Deep circular-safe redactObject, patterns & secret rotation
  const memProvider = createMemorySecretProvider({ DB_PASS: 'ultra-secret-pw' });
  const secrets = createSecretManager({
    providers: [memProvider],
    auditLog: audit,
    redactPatterns: [/sk_live_[a-zA-Z0-9]+/],
  });
  await secrets.requireSecret('DB_PASS', { actorId: 'svc' });
  const cyclicPayload: Record<string, unknown> = {
    msg: 'Failed with ultra-secret-pw and sk_live_abc123XYZ',
    nested: { apiKey: 'raw-key-value', err: new Error('leak ultra-secret-pw') },
  };
  cyclicPayload.self = cyclicPayload;
  const redacted = secrets.redactObject(cyclicPayload) as Record<string, unknown>;
  assert.equal(redacted.msg, 'Failed with [REDACTED] and [REDACTED]');
  assert.equal((redacted.nested as { apiKey: string }).apiKey, '[REDACTED]');
  assert.equal((redacted.nested as { err: Error }).err.message, 'leak [REDACTED]');
  assert.equal(redacted.self, redacted);

  const rotated = await secrets.rotateSecret('DB_PASS', 'rotated-pw-999', { actorId: 'admin' });
  assert.equal(rotated.reveal(), 'rotated-pw-999');
  assert.equal((await secrets.requireSecret('DB_PASS')).reveal(), 'rotated-pw-999');

  // 3. Capability rate limiting, dry-run validateInput, hooks & metrics
  const hookEvents: string[] = [];
  const caps = createCapabilityRegistry({
    auditLog: audit,
    hooks: {
      beforeInvoke: ({ capabilityId }) => {
        hookEvents.push(`before:${capabilityId}`);
      },
      afterInvoke: ({ capabilityId }) => {
        hookEvents.push(`after:${capabilityId}`);
      },
    },
  });
  caps.register(
    defineCapability({
      id: 'ai:summarize',
      inputSchema: v.object({ text: v.string().min(3) }),
      rateLimit: { maxCalls: 2, windowMs: 60_000 },
      execute: ({ text }) => ({ len: text.length }),
    })
  );
  const dryBad = await caps.validateInput('ai:summarize', { text: 'no' });
  assert.equal(dryBad.valid, false);
  await caps.invoke('ai:summarize', { text: 'hello' }, { actorId: 'u1' });
  await caps.invoke('ai:summarize', { text: 'world' }, { actorId: 'u1' });
  await assert.rejects(
    () => caps.invoke('ai:summarize', { text: 'third' }, { actorId: 'u1' }),
    (err: unknown) => err instanceof ValdevraCapabilityError && err.code === 'RATE_LIMIT_EXCEEDED'
  );
  assert.equal(caps.getMetrics().totalInvocations, 2);
  assert.deepEqual(hookEvents, [
    'before:ai:summarize',
    'after:ai:summarize',
    'before:ai:summarize',
    'after:ai:summarize',
  ]);

  // 4. Runtime strictDi captive dep guard, schema extension points, timeout health checks, scope tracking & restart
  const MenuItemExt = defineExtensionPoint<{ label: string; order: number }>('menu:items', {
    description: 'Schema-validated navigation items',
    schema: v.object({ label: v.string().min(2), order: v.number().int() }),
  });
  const app = createValdevraApp({
    config: { appName: 'phase43-kernel' },
    strictDi: true,
    healthCheckTimeoutMs: 40,
  });
  app.registerExtensionPoint(MenuItemExt);
  app.contributeExtension(MenuItemExt, { label: 'Home', order: 1 });
  assert.throws(
    () => app.contributeExtension(MenuItemExt, { label: '', order: 2 }),
    (err: unknown) =>
      err instanceof VwfLifecycleError && err.code === 'INVALID_EXTENSION_CONTRIBUTION'
  );

  app.registerHealthCheck('fast', () => true);
  app.registerHealthCheck('slow', async () => {
    await new Promise((r) => setTimeout(r, 200));
    return true;
  }, { critical: false, timeoutMs: 25 });

  await app.start();
  const health = await app.checkHealth();
  assert.equal(health.status, 'degraded');
  assert.equal(health.checks.fast.ok, true);
  assert.equal(health.checks.slow.ok, false);
  assert.equal(health.checks.slow.timedOut, true);

  const danglingScope = app.createRequestScope({ requestId: 'req_dangling' });
  assert.equal(app.getActiveRequestCount(), 1);
  await app.stop();
  assert.equal(app.getActiveRequestCount(), 0);
  assert.equal(danglingScope.container.isDisposed(), true);

  // Restartability check
  await app.start();
  assert.equal(app.getPhase(), 'ready');
  await app.stop();
});

test('@valdevra/core exports hardened project generator and zip builder', () => {
  const cfg = defineConfig({ appName: 'edge-starter', target: 'edge' });
  const cfgSrc = generateConfigSource(cfg);
  assert.ok(cfgSrc.includes("appName: 'edge-starter'"));
  const files = generateProjectFiles(cfg);
  const coreTemplate = files.find((f) => f.path === 'src/lib/valdevra-core.ts');
  assert.ok(files.some((f) => f.path === 'valdevra.config.ts'));
  assert.ok(coreTemplate?.content.includes("key === '__proto__'"));
  const zipBytes = buildZipArchive(files);
  assert.equal(zipBytes[0], 0x50); // 'P'
  assert.equal(zipBytes[1], 0x4b); // 'K'
});

test('@valdevra/core Phase 44: expect().toBeAccessible() matchers and dialog/table WCAG diagnostics', async () => {
  const goodHtml = `<!doctype html><html lang="en"><body><main><h1>Orders</h1><table aria-label="Recent orders"><thead><tr><th scope="col">ID</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table><dialog aria-label="Order details"><button type="button">Close</button></dialog></main></body></html>`;
  expect(goodHtml).toBeAccessible();
  await expect(Promise.resolve(goodHtml)).resolves.toBeAccessible();

  const AccessibleCard = defineComponent((props: { title: string }) =>
    h('main', { className: 'card' }, h('h1', null, props.title), h('button', { type: 'button' }, 'Save'))
  );
  const ssrRendered = renderViewToString(h(AccessibleCard, { title: 'Billing' }));
  expect(ssrRendered).toBeAccessible();

  const testView = renderTestView(AccessibleCard, { title: 'Billing' });
  expect(testView).toBeAccessible();
  testView.unmount();

  const unlabeledDialog = '<main><h1>Modal</h1><dialog><button type="button">Ok</button></dialog></main>';
  expect(unlabeledDialog).not.toBeAccessible();
  assert.throws(
    () => expect(unlabeledDialog).toBeAccessible(),
    (err: unknown) => err instanceof Error && err.message.includes('A11Y_DIALOG_NAME')
  );
  expect(unlabeledDialog).toBeAccessible({ ignoreCodes: ['A11Y_DIALOG_NAME'] });

  const tableWarnings = '<main><h1>Grid</h1><table><thead><tr><th>Name</th></tr></thead></table></main>';
  const tableAudit = auditAccessibilityHtml(tableWarnings);
  assert.ok(tableAudit.issues.some((i) => i.code === 'A11Y_TABLE_NAME'));
  assert.ok(tableAudit.issues.some((i) => i.code === 'A11Y_TH_SCOPE'));
  expect(tableWarnings).toBeAccessible({ allowWarnings: true });
  expect(tableWarnings).not.toBeAccessible();

  const presentationTable = '<main><h1>Layout</h1><table role="presentation"><tr><th>Col</th></tr></table></main>';
  assert.ok(!auditAccessibilityHtml(presentationTable).issues.some((i) => i.code === 'A11Y_TABLE_NAME'));

  const untitledIframe = '<main><h1>Embed</h1><iframe src="/widget"></iframe></main>';
  assert.ok(auditAccessibilityHtml(untitledIframe).issues.some((i) => i.code === 'A11Y_IFRAME_TITLE'));
  expect(untitledIframe).not.toBeAccessible();
  expect('<main><h1>Embed</h1><iframe src="/widget" title="Metrics widget"></iframe></main>').toBeAccessible();
  expect('<main><h1>Embed</h1><iframe src="/pixel" aria-hidden="true"></iframe></main>').toBeAccessible();

  const metaRefresh = '<main><h1>Redirect</h1><meta http-equiv="refresh" content="5;url=/next"></main>';
  assert.ok(auditAccessibilityHtml(metaRefresh).issues.some((i) => i.code === 'A11Y_META_REFRESH'));
  expect(metaRefresh).not.toBeAccessible();

  const unnamedMultiNav = '<main><nav><a href="/a">A</a></nav><nav><a href="/b">B</a></nav></main>';
  assert.ok(auditAccessibilityHtml(unnamedMultiNav).issues.some((i) => i.code === 'A11Y_NAV_LABEL'));
  expect(unnamedMultiNav).not.toBeAccessible();
  expect('<main><nav><a href="/a">A</a></nav></main>').toBeAccessible();
  expect(
    '<main><nav aria-label="Main menu"><a href="/a">A</a></nav><nav aria-label="Breadcrumbs"><a href="/b">B</a></nav></main>'
  ).toBeAccessible();

  const dupMain = '<main><h1>One</h1></main><main><h2>Two</h2></main>';
  assert.ok(auditAccessibilityHtml(dupMain).issues.some((i) => i.code === 'A11Y_DUPLICATE_MAIN'));
  expect(dupMain).not.toBeAccessible();

  const emptyHeading = '<main><h1> <span> </span> </h1></main>';
  assert.ok(auditAccessibilityHtml(emptyHeading).issues.some((i) => i.code === 'A11Y_EMPTY_HEADING'));
  expect(emptyHeading).not.toBeAccessible();
  expect('<main><h1 aria-label="Dashboard"></h1></main>').toBeAccessible();

  const nestedControl = '<main><h1>Menu</h1><a href="/dash"><button type="button">Open</button></a></main>';
  assert.ok(auditAccessibilityHtml(nestedControl).issues.some((i) => i.code === 'A11Y_NESTED_INTERACTIVE'));
  expect(nestedControl).not.toBeAccessible();
  expect('<main><h1>Menu</h1><button type="button">Save</button><a href="/dash">Open</a></main>').toBeAccessible();

  const marqueeHtml = '<main><h1>Feed</h1><marquee>Live</marquee></main>';
  assert.ok(auditAccessibilityHtml(marqueeHtml).issues.some((i) => i.code === 'A11Y_MARQUEE_BLINK'));
  expect(marqueeHtml).not.toBeAccessible();

  const badRoleImg = '<main><h1>Chart</h1><div role="img"></div></main>';
  assert.ok(auditAccessibilityHtml(badRoleImg).issues.some((i) => i.code === 'A11Y_ROLE_IMG_ALT'));
  expect(badRoleImg).not.toBeAccessible();
  expect('<main><h1>Chart</h1><div role="img" aria-label="CPU gauge"></div></main>').toBeAccessible();

  const badTabpanel = '<main><h1 id="tab-a">View</h1><div role="tabpanel">Content</div></main>';
  assert.ok(auditAccessibilityHtml(badTabpanel).issues.some((i) => i.code === 'A11Y_TABPANEL_LABEL'));
  expect(badTabpanel).not.toBeAccessible();
  expect('<main><h1 id="tab-a">View</h1><div role="tabpanel" aria-labelledby="tab-a">Content</div></main>').toBeAccessible();
});

test('@valdevra/core Phase 45: expect().toHaveValidSeo() matchers and OG image / JSON-LD validation', async () => {
  const validDoc = `<!doctype html>
  <html lang="en">
    <head>
      <title>Valdevra Orders Dashboard</title>
      <meta name="description" content="Real-time order tracking and fulfillment analytics powered by Valdevra.js." />
      <link rel="canonical" href="https://valdevra.dev/orders" />
      <meta property="og:image" content="/og/orders.png" />
      ${buildJsonLdScript({ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Orders' })}
    </head>
    <body>
      <main><h1>Orders</h1></main>
    </body>
  </html>`;

  expect(validDoc).toHaveValidSeo();
  await expect(Promise.resolve(validDoc)).resolves.toHaveValidSeo();

  const SeoView = defineComponent((props: { heading: string }) =>
    h('main', null, h('h1', null, props.heading))
  );
  const ssrRes = renderViewToString(h(SeoView, { heading: 'Billing Overview' }));
  expect(ssrRes).toHaveValidSeo({
    meta: {
      title: 'Valdevra Billing Overview',
      description: 'Manage workspace invoices, payment methods, and usage telemetry in Valdevra.js.',
      canonical: 'https://valdevra.dev/billing',
      openGraph: { image: '/og/billing.png' },
    },
  });

  const tv = renderTestView(SeoView, { heading: 'Billing Overview' });
  expect(tv).toHaveValidSeo({
    allowWarnings: true,
    meta: {
      title: 'Valdevra Billing',
      description: 'Inspect invoices, receipts, and subscription billing status in Valdevra.js.',
    },
  });
  tv.unmount();

  const unsafeOgReport = auditSeoMetadata({
    title: 'Valdevra Unsafe OG Image Test',
    description: 'Verifies that javascript: or protocol-relative og:image URLs fail validation.',
    canonical: 'https://valdevra.dev/test',
    openGraph: { image: 'javascript:alert(1)' },
  });
  assert.equal(unsafeOgReport.passed, false);
  assert.ok(unsafeOgReport.issues.some((i) => i.code === 'SEO_INVALID_OG_IMAGE'));
  expect({
    html: '<main><h1>Test</h1></main>',
    meta: {
      title: 'Valdevra Unsafe OG Image Test',
      description: 'Verifies that javascript: or protocol-relative og:image URLs fail validation.',
      canonical: 'https://valdevra.dev/test',
      openGraph: { image: 'javascript:alert(1)' },
    },
  }).not.toHaveValidSeo();

  const badJsonLdDoc = `<!doctype html>
  <html lang="en">
    <head>
      <title>Valdevra Malformed Structured Data</title>
      <meta name="description" content="Verifies that malformed application/ld+json script blocks are rejected as SEO errors." />
      <link rel="canonical" href="https://valdevra.dev/ld" />
      <meta property="og:image" content="/og/ld.png" />
      <script type="application/ld+json">{ "@type": "WebPage", invalid }</script>
    </head>
    <body><main><h1>LD</h1></main></body>
  </html>`;
  const badLdAudit = auditSeoMetadata({}, badJsonLdDoc);
  assert.ok(badLdAudit.issues.some((i) => i.code === 'SEO_INVALID_JSON_LD'));
  expect(badJsonLdDoc).not.toHaveValidSeo({ allowWarnings: true });
  assert.throws(
    () => expect(badJsonLdDoc).toHaveValidSeo({ allowWarnings: true }),
    (err: unknown) => err instanceof Error && err.message.includes('SEO_INVALID_JSON_LD')
  );
  expect(badJsonLdDoc).toHaveValidSeo({
    allowWarnings: true,
    ignoreCodes: ['SEO_INVALID_JSON_LD'],
  });
});

test('@valdevra/core Phase 46: exact title extraction, JSON-LD arrays & OpenGraph/Twitter URL validation', async () => {
  const { extractSeoMetadataFromHtml } = await import('../../../src/valdevra/seoA11y.ts');

  const shortTitleDoc = `<!doctype html>
  <html lang="en">
    <head>
      <title>Valdevra Studio &amp; &#x27;Edge&#x27;</title>
      <meta name="description" content="Complete zero-dependency web framework for edge, server, and reactive browser runtimes." />
      <link rel="canonical" href="https://valdevra.dev/studio" />
      <meta property="og:image" content="https://valdevra.dev/og.png" />
      <meta property="og:url" content="https://valdevra.dev/studio" />
      <meta name="twitter:image" content="/tw/studio.png" />
      <script type="application/ld+json">
        [
          { "@context": "https://schema.org", "@type": "Organization", "name": "Valdevra" },
          { "@context": "https://schema.org", "@type": "WebSite", "name": "Studio" }
        ]
      </SCRIPT >
    </head>
    <body><main><h1>Studio</h1></main></body>
  </html>`;

  const extracted = extractSeoMetadataFromHtml(shortTitleDoc);
  assert.equal(extracted.title, "Valdevra Studio & 'Edge'");
  assert.equal(extracted.jsonLd?.length, 2);
  assert.equal(extracted.jsonLd?.[0]?.['@type'], 'Organization');
  assert.equal(extracted.jsonLd?.[1]?.['@type'], 'WebSite');
  expect(shortTitleDoc).toHaveValidSeo();

  const unsafeOgUrl = auditSeoMetadata({
    title: 'Valdevra Safe Title Here',
    description: 'Verifies that javascript: or data: URLs on openGraph.url and twitter.image are rejected.',
    canonical: 'https://valdevra.dev/safe',
    openGraph: { image: '/ok.png', url: 'javascript:alert(1)' },
    twitter: { image: 'data:text/html,<script>1</script>' },
  });
  assert.equal(unsafeOgUrl.passed, false);
  assert.ok(unsafeOgUrl.issues.some((i) => i.code === 'SEO_INVALID_OG_URL'));
  assert.ok(unsafeOgUrl.issues.some((i) => i.code === 'SEO_INVALID_TWITTER_IMAGE'));
});

test('@valdevra/core Phase 48: WCAG 2.1 computeContrastRatio, inline contrast errors, autofocus & generic link warnings', () => {
  assert.equal(computeContrastRatio('#000000', '#ffffff'), 21);
  assert.equal(computeContrastRatio('black', 'white'), 21);
  const slateRatio = computeContrastRatio('#94a3b8', '#ffffff');
  assert.ok(slateRatio !== null && slateRatio < 3.0);
  const highRatio = computeContrastRatio('#0f172a', 'rgb(255 255 255)');
  assert.ok(highRatio !== null && highRatio >= 17);
  const alphaFgRatio = computeContrastRatio('rgba(0, 0, 0, 0.5)', '#ffffff');
  assert.ok(alphaFgRatio !== null && alphaFgRatio > 3.5 && alphaFgRatio < 6);
  assert.equal(computeContrastRatio('#000000', 'transparent'), null);

  const contrastFailHtml = `<html lang="en"><body><main>
    <h1>Release Notes</h1>
    <p style="color: #94a3b8; background-color: #ffffff;">Low contrast inline text</p>
    <input aria-label="Search" autofocus />
    <a href="/next">click here</a>
  </main></body></html>`;

  const report = auditAccessibilityHtml(contrastFailHtml);
  assert.equal(report.passed, false);
  assert.ok(report.issues.some((i) => i.code === 'A11Y_LOW_CONTRAST' && i.level === 'error'));
  assert.ok(report.issues.some((i) => i.code === 'A11Y_AUTOFOCUS' && i.level === 'warning'));
  assert.ok(report.issues.some((i) => i.code === 'A11Y_GENERIC_LINK_TEXT' && i.level === 'warning'));

  expect(contrastFailHtml).not.toBeAccessible();

  // Large bold 19px text with ~4.0:1 ratio (#767676 on #ffffff is 4.54:1; #808080 on #ffffff is 3.95:1 >= 3.0)
  const largeTextPassHtml = `<html lang="en"><body><main>
    <h1 style="font-size: 24px; color: #808080; background-color: #ffffff;">Large Heading</h1>
    <a href="/docs" aria-label="Read Valdevra framework documentation">Read more</a>
  </main></body></html>`;
  expect(largeTextPassHtml).toBeAccessible();
});

test('@valdevra/core Phase 49: WCAG 2.1 broken skip links, orphan label[for], missing h1, interactive role names & input[type=image]', () => {
  const brokenHtml = `<html lang="en"><body>
    <a href="#main-content">Skip to main content</a>
    <main>
      <label for="missing-email">Email</label>
      <div role="switch"></div>
      <input type="image" src="/go.png" />
    </main>
  </body></html>`;

  const report = auditAccessibilityHtml(brokenHtml);
  assert.equal(report.passed, false);
  assert.ok(report.issues.some((i) => i.code === 'A11Y_BROKEN_SKIP_LINK' && i.level === 'warning'));
  assert.ok(report.issues.some((i) => i.code === 'A11Y_ORPHAN_LABEL_FOR' && i.level === 'warning'));
  assert.ok(report.issues.some((i) => i.code === 'A11Y_MISSING_H1' && i.level === 'warning'));
  assert.ok(report.issues.some((i) => i.code === 'A11Y_ROLE_INTERACTIVE_NAME' && i.level === 'error'));
  assert.ok(report.issues.some((i) => i.code === 'A11Y_IMG_MISSING_ALT' && i.tag === 'input'));

  const validHtml = `<html lang="en"><body>
    <a href="#main-content">Skip to main content</a>
    <main id="main-content">
      <h1>Dashboard</h1>
      <label for="user-email">Email</label>
      <input id="user-email" type="email" />
      <div role="switch" aria-label="Dark mode"></div>
      <input type="image" src="/go.png" alt="Submit query" />
    </main>
  </body></html>`;

  const validReport = auditAccessibilityHtml(validHtml);
  assert.equal(validReport.passed, true);
  assert.equal(validReport.errorCount, 0);
  assert.equal(validReport.warningCount, 0);
  expect(validHtml).toBeAccessible();
});

test('@valdevra/core Phase 55: createCapabilityRegistry normalizes NaN and non-positive concurrency bounds', async () => {
  let releaseFirst!: () => void;
  let resolveEntered!: () => void;
  const firstEntered = new Promise<void>((resolve) => {
    resolveEntered = resolve;
  });
  const capReg = createCapabilityRegistry({ maxConcurrentTotal: Number.NaN });
  capReg.register(
    defineCapability({
      id: 'slow:cap',
      maxConcurrent: 0,
      execute: async () => {
        resolveEntered();
        await new Promise<void>((r) => {
          releaseFirst = r;
        });
        return { ok: true };
      },
    })
  );
  const p1 = capReg.invoke('slow:cap', undefined);
  await firstEntered;
  await assert.rejects(
    () => capReg.invoke('slow:cap', undefined),
    (err: unknown) => err instanceof Error && (err as { code?: string }).code === 'QUOTA_EXCEEDED'
  );
  releaseFirst();
  await p1;
});

test('@valdevra/core Phase 60: Store/telemetry NaN & Infinity timer bounds, data streaming caps & router prototype safety', async () => {
  const tagCache = createTagCache({
    maxEntries: Number.NaN,
    maxMemoryBytes: Number.NaN,
    defaultTtlMs: Number.NaN,
  });
  tagCache.set('item', { ok: true }, { namespace: '__proto__', tags: ['__proto__', 'catalog'] });
  assert.equal(Object.prototype.hasOwnProperty.call(tagCache.inspect().namespaces, '__proto__'), false);
  assert.equal(tagCache.get<{ ok: boolean }>('item', { namespace: '__proto__' }).value?.ok, true);
  assert.equal(tagCache.pruneExpired(Number.NaN), 0);

  const healthCheck = await checkCacheHealth(tagCache, { pingTimeoutMs: Number.POSITIVE_INFINITY });
  assert.equal(healthCheck.status, 'healthy');

  const tracer = createTracer({ service: 'core-60', maxTraces: Number.NaN });
  const span = tracer.startTrace('core:op');
  span.setAttribute('__proto__', 'bad');
  span.end('ok');
  assert.equal(tracer.getTraces().length, 1);

  const metrics = createMetricsRegistry({ maxSamplesPerMetric: Number.NaN });
  metrics.increment('hits', Number.NaN);
  metrics.increment('hits', 3);
  metrics.observeLatency('GET /a\r\nBad: 1', 2.5);
  const prom = metrics.toPrometheusText();
  assert.match(prom, /valdevra_hits_total 3/);
  assert.equal(prom.includes('\r'), false);

  const health = createHealthRegistry({ defaultTimeoutMs: Number.POSITIVE_INFINITY });
  health.register('mem', async () => true);
  assert.equal((await health.runAll()).status, 'healthy');

  const wire = serializeWireData({ payload: new Uint8Array([9, 8]) }, { maxDepth: Number.NaN });
  assert.deepEqual(Array.from(deserializeWireData<{ payload: Uint8Array }>(wire).payload), [9, 8]);
  assert.throws(
    () => deserializeWireData({ $vwf: 1, pool: [['$Bytes', '@@bad@@']] }),
    (err: unknown) => err instanceof ValdevraDataError && err.code === 'WIRE_DECODE_ERROR'
  );

  const router = createRouter(
    [
      defineTypedRoute({
        path: '/safe',
        meta: JSON.parse('{"title":"Safe","__proto__":{"p":1}}'),
        loader: () => ({ ok: true }),
      }),
    ],
    { maxPrefetchEntries: Number.NaN, maxTraces: Number.NaN }
  );
  const routeRes = await router.resolveRequest('/safe');
  assert.equal(routeRes.status, 'matched');
  assert.equal(({} as { p?: number }).p, undefined);
});

test('@valdevra/core Phase 61: WAI-ARIA 1.2 combobox attributes & nested interactive role="option|tab|menuitem" diagnostics', () => {
  const brokenComboboxHtml = `<html lang="en"><body><main>
    <h1>Command Launcher</h1>
    <input type="text" role="combobox" aria-label="Search commands" />
    <ul role="listbox">
      <li role="option" aria-selected="true"><button type="button">Overview</button></li>
    </ul>
    <div role="tablist" aria-label="Sections">
      <div role="tab" aria-selected="true"><a href="/first">First tab</a></div>
    </div>
  </main></body></html>`;

  const brokenReport = auditAccessibilityHtml(brokenComboboxHtml);
  assert.equal(brokenReport.passed, false);
  assert.ok(brokenReport.issues.some((i) => i.code === 'A11Y_COMBOBOX_ATTRS' && i.level === 'error'));
  assert.ok(brokenReport.issues.filter((i) => i.code === 'A11Y_NESTED_INTERACTIVE').length >= 2);
  expect(brokenComboboxHtml).not.toBeAccessible();

  const validComboboxHtml = `<html lang="en"><body><main>
    <h1>Command Launcher</h1>
    <input type="text" role="combobox" aria-label="Search commands" aria-expanded="true" aria-haspopup="listbox" aria-controls="cmd-list" />
    <ul id="cmd-list" role="listbox" aria-label="Command results">
      <li role="none"><button type="button" role="option" aria-selected="true">Overview</button></li>
    </ul>
  </main></body></html>`;

  const validReport = auditAccessibilityHtml(validComboboxHtml);
  assert.equal(validReport.passed, true);
  assert.equal(validReport.errorCount, 0);
  expect(validComboboxHtml).toBeAccessible();

  const staleActiveDescendantHtml = `<html lang="en"><body><main>
    <h1>Command Launcher</h1>
    <input type="text" role="combobox" aria-label="Search" aria-expanded="true" aria-controls="opts" aria-activedescendant="opt-missing" />
    <ul id="opts" role="listbox" aria-label="Options"><li role="none"><button id="opt-1" type="button" role="option" aria-selected="true">One</button></li></ul>
  </main></body></html>`;
  const staleDescReport = auditAccessibilityHtml(staleActiveDescendantHtml);
  assert.ok(
    staleDescReport.issues.some(
      (i) => i.code === 'A11Y_BROKEN_ARIA_REF' && i.message.includes('aria-activedescendant="opt-missing"')
    )
  );
  const validDescReport = auditAccessibilityHtml(
    staleActiveDescendantHtml.replace('aria-activedescendant="opt-missing"', 'aria-activedescendant="opt-1"')
  );
  assert.equal(validDescReport.score, 100);
});

test('@valdevra/core Phase 63: Core foundation security, i18n, styles, DI multi-binding/async disposal, and timer/numeric bounds', async () => {
  // 1. Security: NaN nonce, HSTS max-age, filename, maxDepth + cycle, maxBytes, CSRF CRLF/NaN, RequestSigner NaN, RateLimiter NaN, SafeFetch listener cleanup
  const nonce = generateCspNonce(Number.NaN);
  assert.ok(nonce.length >= 16);

  const secHeaders = buildSecurityHeaders({
    strictTransportSecurity: { maxAgeSec: Number.NaN },
  });
  assert.match(secHeaders['strict-transport-security'], /max-age=31536000/);

  assert.equal(sanitizeFilename('report.pdf', Number.NaN), 'report.pdf');

  const cleanedNested = sanitizeObjectKeys({ a: { b: { c: 1 } } }, { maxDepth: Number.NaN });
  assert.deepEqual(cleanedNested, { a: { b: { c: 1 } } });
  const cyclic: Record<string, unknown> = { ok: true };
  cyclic.self = cyclic;
  assert.throws(
    () => sanitizeObjectKeys(cyclic, { maxDepth: Number.NaN }),
    (err: unknown) => err instanceof ValdevraSecurityError && err.code === 'CIRCULAR_REFERENCE'
  );

  assert.equal(safeJsonParse<{ k: string }>('{"k":"value"}', { maxBytes: Number.NaN }).k, 'value');
  assert.throws(
    () => safeJsonParse('{"k":"this is longer than 10 bytes"}', { maxBytes: 10 }),
    (err: unknown) => err instanceof ValdevraSecurityError && err.code === 'JSON_PAYLOAD_TOO_LARGE'
  );

  assert.throws(
    () => createCsrfTokenManager({ cookieName: 'bad;name' }),
    (err: unknown) => err instanceof ValdevraSecurityError && err.code === 'COOKIE_INJECTION'
  );
  const csrf = createCsrfTokenManager({ secret: 'super-secret-csrf-key-12345', ttlMs: Number.NaN });
  const csrfIssued = await csrf.issueToken('u1', Number.NaN);
  assert.ok(Number.isFinite(csrfIssued.expiresAt));
  assert.equal(csrf.issueCookieHeader(csrfIssued.token).includes('Max-Age=NaN'), false);
  assert.throws(
    () => csrf.issueCookieHeader(csrfIssued.token, { path: '/\r\nSet-Cookie: evil=1' }),
    (err: unknown) => err instanceof ValdevraSecurityError && err.code === 'COOKIE_INJECTION'
  );
  assert.equal((await csrf.verifyToken(csrfIssued.token, csrfIssued.token, Number.NaN)).valid, false);

  const signer = createRequestSigner({ secret: 'super-secret-signing-key-67890', toleranceMs: Number.NaN });
  await assert.rejects(
    () => signer.sign('body', Number.NaN),
    (err: unknown) => err instanceof ValdevraSecurityError && err.code === 'INVALID_TIMESTAMP'
  );
  const signed = await signer.sign('body', 1_000_000);
  assert.equal((await signer.verify({ payload: 'body', headerValue: signed.headerValue, nowMs: Number.NaN })).valid, false);
  assert.equal((await signer.verify({ payload: 'body', headerValue: signed.headerValue, nowMs: 1_005_000 })).valid, true);

  const limiter = createRateLimiter({ windowMs: Number.NaN, max: Number.NaN, maxEntries: Number.NaN });
  const nanDecision = limiter.consume('ip:1', Number.NaN, 1000);
  assert.equal(nanDecision.allowed, false);
  const okDecision = limiter.consume('ip:1', 1, 1000);
  assert.equal(okDecision.allowed, true);
  assert.equal(limiter.consume('ip:1', 1, 1001).allowed, false);

  const callerController = new AbortController();
  let addCount = 0;
  let removeCount = 0;
  const origAdd = callerController.signal.addEventListener.bind(callerController.signal);
  const origRemove = callerController.signal.removeEventListener.bind(callerController.signal);
  callerController.signal.addEventListener = ((...args: Parameters<typeof origAdd>) => {
    addCount += 1;
    return origAdd(...args);
  }) as typeof callerController.signal.addEventListener;
  callerController.signal.removeEventListener = ((...args: Parameters<typeof origRemove>) => {
    removeCount += 1;
    return origRemove(...args);
  }) as typeof callerController.signal.removeEventListener;
  const safeFetch = createSafeFetch({
    timeoutMs: Number.POSITIVE_INFINITY,
    maxRedirects: Number.NaN,
    fetchImpl: async () => new Response('ok', { status: 200 }),
  });
  const fetchRes = await safeFetch('https://example.com/data', { signal: callerController.signal });
  assert.equal(fetchRes.status, 200);
  assert.equal(addCount, 1);
  assert.equal(removeCount, 1);

  // 2. i18n: CRLF/semicolon cookie guards, non-finite maxAge, unsafe catalog keys
  assert.throws(() => serializeLocaleCookie('en', { path: '/; HttpOnly' }));
  assert.throws(() => serializeLocaleCookie('en', { sameSite: 'Invalid' as 'Lax' }));
  assert.equal(serializeLocaleCookie('en', { maxAgeSeconds: Number.NaN }).includes('Max-Age=NaN'), false);
  const i18n = createI18n({
    defaultLocale: 'en',
    messages: JSON.parse('{"en":{"hello":"Hello"},"__proto__":{"polluted":"yes"}}'),
  });
  assert.equal(i18n.hasKey('polluted', '__proto__'), false);
  assert.equal(i18n.t('hello'), 'Hello');

  // 3. styles: non-finite width/height skipped in renderResponsivePicture
  const pic = renderResponsivePicture({
    src: '/img/hero.png',
    alt: 'Hero',
    widths: [400],
    width: Number.NaN,
    height: Number.POSITIVE_INFINITY,
  });
  assert.equal(pic.includes('NaN'), false);
  assert.equal(pic.includes('Infinity'), false);

  // 4. DI: multi-binding captive/missing/circular validation, async resolve-after-dispose cleanup, resilient disposal, parent scope propagation
  const T_MISSING = createToken<string>('MissingDep');
  const T_REQ = createToken<{ id: string }>('ReqDep');
  const T_PLUGIN = createToken<string>('PluginMulti');
  const multiContainer = createContainer({ strict: true });
  multiContainer.register(T_REQ, () => ({ id: 'req' }), { lifetime: 'scoped' });
  multiContainer.register(T_PLUGIN, () => 'bad-first', {
    lifetime: 'singleton',
    dependencies: [T_REQ],
    multi: true,
  });
  multiContainer.register(T_PLUGIN, () => 'clean-second', {
    lifetime: 'singleton',
    multi: true,
  });
  assert.equal(multiContainer.detectCaptiveDependencies().length, 1);
  assert.throws(
    () => multiContainer.validateGraph({ checkCaptiveDependencies: true }),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CAPTIVE_DEPENDENCY'
  );

  const missingMultiContainer = createContainer();
  missingMultiContainer.register(T_PLUGIN, () => 'bad-missing', {
    dependencies: [T_MISSING],
    multi: true,
  });
  missingMultiContainer.register(T_PLUGIN, () => 'clean-second', { multi: true });
  assert.throws(
    () => missingMultiContainer.validateGraph(),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'MISSING_SERVICE'
  );

  const asyncContainer = createContainer();
  const T_SLOW = createToken<{ dispose(): void }>('SlowSvc');
  let slowDisposed = false;
  let releaseFactory!: () => void;
  const factoryStarted = new Promise<void>((resolve) => {
    asyncContainer.registerAsync(T_SLOW, async () => {
      resolve();
      await new Promise<void>((r) => {
        releaseFactory = r;
      });
      return {
        dispose() {
          slowDisposed = true;
        },
      };
    });
  });
  const pendingResolve = asyncContainer.resolveAsync(T_SLOW);
  await factoryStarted;
  await asyncContainer.dispose();
  releaseFactory();
  await assert.rejects(
    () => pendingResolve,
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CONTAINER_DISPOSED'
  );
  assert.equal(slowDisposed, true);

  const resilientContainer = createContainer();
  const T_A = createToken<{ dispose(): void }>('SvcA');
  const T_B = createToken<{ dispose(): void }>('SvcB');
  const disposedOrder: string[] = [];
  resilientContainer.register(T_A, () => ({
    dispose() {
      disposedOrder.push('A');
    },
  }));
  resilientContainer.register(T_B, () => ({
    dispose() {
      disposedOrder.push('B');
      throw new Error('boom-B');
    },
  }));
  resilientContainer.resolve(T_A);
  resilientContainer.resolve(T_B);
  const childScope = resilientContainer.createScope();
  assert.equal(childScope.isDisposed(), false);
  await assert.rejects(() => resilientContainer.dispose(), /boom-B/);
  assert.deepEqual(disposedOrder, ['B', 'A']);
  assert.equal(childScope.isDisposed(), true);

  // 5. form: NaN file size rejected in validateFormFiles; non-finite size normalized
  const nanFileErr = validateFormFiles(
    [{ name: 'bad.bin', size: Number.NaN, type: 'application/octet-stream' }],
    { maxBytesPerFile: 100 }
  );
  assert.match(nanFileErr ?? '', /invalid file size/i);
  const form = createForm({
    initialValues: { name: 'Ada' },
    persistDraft: { key: 'phase63-draft', debounceMs: Number.POSITIVE_INFINITY },
  });
  form.destroy();

  // 6. view & runtime: non-finite / huge timeoutMs clamped safely without overflow
  const stream = renderViewToStream(h('div', null, 'hello'), { timeoutMs: Number.POSITIVE_INFINITY });
  const reader = stream.getReader();
  let html = '';
  const dec = new TextDecoder();
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    html += dec.decode(chunk.value);
  }
  assert.match(html, /hello/);

  const app = createValdevraApp({ healthCheckTimeoutMs: Number.POSITIVE_INFINITY });
  app.registerHealthCheck('ok-probe', async () => true);
  const report = await app.checkHealth();
  assert.equal(report.healthy, true);
  await app.stop();
});

test('@valdevra/core Phase 64 (ADR-059): Rendering engine namespaces (SVG/MathML), host adapter, form properties, event options, SSR guards, progressive islands, scheduler, virtualization & tree inspector', async () => {
  // 1. Namespaces & createElementNS via RenderHostAdapter
  assert.equal(resolveElementNamespace('svg', 'html'), 'svg');
  assert.equal(resolveElementNamespace('path', 'svg'), 'svg');
  assert.equal(resolveElementNamespace('foreignObject', 'svg'), 'html');
  assert.equal(resolveElementNamespace('math', 'html'), 'mathml');
  assert.equal(resolveElementNamespace('mi', 'mathml'), 'mathml');

  type MockEl = DomElementLike & {
    attrs: Map<string, string>;
    listeners: Array<{ type: string; fn: (ev: any) => void; opts?: boolean | AddEventListenerOptions }>;
    removedListeners: Array<{ type: string; fn: (ev: any) => void; opts?: boolean | EventListenerOptions }>;
    childrenList: Array<DomElementLike | DomTextLike>;
    tag: string;
  };
  const makeEl = (tag: string, namespaceURI: string | null = null): MockEl => {
    const attrs = new Map<string, string>();
    const listeners: MockEl['listeners'] = [];
    const removedListeners: MockEl['removedListeners'] = [];
    const childrenList: Array<DomElementLike | DomTextLike> = [];
    const el: MockEl = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      tag,
      namespaceURI,
      textContent: '',
      childNodes: childrenList,
      childrenList,
      attrs,
      listeners,
      removedListeners,
      parentNode: null,
      setAttribute(name, value) {
        attrs.set(name, value);
      },
      removeAttribute(name) {
        attrs.delete(name);
      },
      getAttribute(name) {
        return attrs.has(name) ? attrs.get(name)! : null;
      },
      appendChild(node) {
        childrenList.push(node);
        node.parentNode = el;
        return node;
      },
      insertBefore(node, ref) {
        const idx = ref ? childrenList.indexOf(ref) : -1;
        if (idx >= 0) childrenList.splice(idx, 0, node);
        else childrenList.push(node);
        node.parentNode = el;
        return node;
      },
      removeChild(node) {
        const idx = childrenList.indexOf(node);
        if (idx >= 0) childrenList.splice(idx, 1);
        node.parentNode = null;
      },
      addEventListener(type, fn, opts) {
        listeners.push({ type, fn, opts });
      },
      removeEventListener(type, fn, opts) {
        removedListeners.push({ type, fn, opts });
      },
    };
    return el;
  };
  const createdNS: Array<{ ns: string; tag: string }> = [];
  const doc: DomDocumentAdapter = {
    createElement: (tag) => makeEl(tag, null),
    createElementNS: (ns, tag) => {
      createdNS.push({ ns, tag });
      return makeEl(tag, ns);
    },
    createTextNode: (text) => ({ nodeType: 3, data: text, parentNode: null }),
  };

  const host = createRenderHost(doc);
  const directSvg = host.createElement('svg', 'svg');
  assert.equal(directSvg.namespaceURI, SVG_NAMESPACE);
  assert.equal(host.createElement('math', 'mathml').namespaceURI, MATHML_NAMESPACE);

  const rootEl = makeEl('div');
  const checkedSig = signal(true);
  const valSig = signal<string | null>('hello');
  let wheelHits = 0;
  const wheelHandler = () => {
    wheelHits += 1;
  };
  const handle = mountView(
    rootEl,
    h(
      'div',
      null,
      h(
        'svg',
        null,
        h('path', { d: 'M0 0' }),
        h('foreignObject', null, h('div', { id: 'fo' }, 'html-in-svg'))
      ),
      h('math', null, h('mi', null, 'x')),
      h('input', {
        type: 'checkbox',
        checked: () => checkedSig.get(),
        value: () => valSig.get(),
        disabled: true,
        onWheel: { handler: wheelHandler, passive: true, capture: true, once: true },
      })
    ),
    { document: doc }
  );
  assert.ok(createdNS.some((c) => c.ns === SVG_NAMESPACE && c.tag === 'svg'));
  assert.ok(createdNS.some((c) => c.ns === SVG_NAMESPACE && c.tag === 'path'));
  assert.ok(createdNS.some((c) => c.ns === MATHML_NAMESPACE && c.tag === 'mi'));
  const wrapper = rootEl.childrenList[0] as MockEl;
  const svgEl = wrapper.childrenList[0] as MockEl;
  const foreignObj = svgEl.childrenList[1] as MockEl;
  assert.equal((foreignObj.childrenList[0] as MockEl).namespaceURI, null);

  const inputEl = wrapper.childrenList[2] as MockEl;
  assert.equal(inputEl.checked, true);
  assert.equal(inputEl.disabled, true);
  assert.equal(inputEl.value, 'hello');
  assert.deepEqual(inputEl.listeners[0].opts, { capture: true, once: true, passive: true });
  checkedSig.set(false);
  valSig.set(null);
  assert.equal(inputEl.checked, false);
  assert.equal(inputEl.value, '');
  handle.unmount();
  assert.deepEqual(inputEl.removedListeners[0].opts, { capture: true });
  assert.equal(wheelHits, 0);

  // 2. SSR maxDepth clamping & page state/style breakout guards
  const ssrRes = renderViewToString(h('p', null, 'safe'), { maxDepth: Number.NaN });
  assert.equal(ssrRes.html, '<p>safe</p>');
  const pageHtml = renderValdevraPage({
    title: 'Test',
    body: h('div', null, 'ok'),
    state: { sep: 'a\u2028b\u2029c' },
    styles: 'body{color:red}</style><script>alert(1)</script>',
  });
  assert.equal(pageHtml.includes('\u2028'), false);
  assert.equal(pageHtml.includes('\u2029'), false);
  assert.equal(pageHtml.includes('</style><script>'), false);
  const cyclicState: Record<string, unknown> = {};
  cyclicState.self = cyclicState;
  assert.throws(
    () => renderValdevraPage({ title: 'Bad', body: h('div'), state: cyclicState }),
    (err: unknown) => err instanceof ValdevraViewError && err.code === 'STATE_SERIALIZATION_ERROR'
  );

  // 3. Progressive hydrateIslands (interaction trigger + unmount cancellation)
  const islandActive = makeEl('div');
  islandActive.setAttribute('data-vwf-island', 'Counter');
  islandActive.setAttribute('data-vwf-hydrate', 'interaction');
  islandActive.setAttribute('data-vwf-props', '{"label":"Live"}');
  const islandCancelled = makeEl('div');
  islandCancelled.setAttribute('data-vwf-island', 'Counter');
  islandCancelled.setAttribute('data-vwf-hydrate', 'interaction');
  let islandRenders = 0;
  const Counter = defineComponent<{ label?: string }>(
    (props) => {
      islandRenders += 1;
      return h('button', null, props.label ?? 'Btn');
    },
    { name: 'Counter', island: true }
  );
  const hostRoot = makeEl('div');
  hostRoot.querySelectorAll = () => [islandActive, islandCancelled];
  const islandHandles = hydrateIslands(hostRoot, { Counter }, { document: doc });
  assert.equal(islandHandles.length, 2);
  assert.equal(islandRenders, 0);
  // Cancel second before interaction
  islandHandles[1].unmount();
  assert.ok(islandCancelled.removedListeners.length >= 1);
  // Trigger first via click listener
  const clickEntry = islandActive.listeners.find((l) => l.type === 'click');
  assert.ok(clickEntry);
  clickEntry.fn({});
  assert.equal(islandRenders, 1);
  assert.equal(islandHandles[0].getStats().nodesCreated >= 1, true);
  islandHandles[0].unmount();

  // 4. Priority Render Scheduler
  const scheduler = createRenderScheduler();
  const order: string[] = [];
  scheduler.schedule(() => order.push('sync'), { priority: 'sync' });
  scheduler.schedule(() => order.push('old'), { key: 'k', priority: 'microtask' });
  scheduler.schedule(() => order.push('new'), { key: 'k', priority: 'microtask' });
  const cancelFrame = scheduler.schedule(() => order.push('cancelled'), { priority: 'frame' });
  cancelFrame();
  scheduler.flush();
  assert.deepEqual(order, ['sync', 'new']);
  assert.equal(scheduler.getStats().deduplicated, 1);
  assert.equal(scheduler.getStats().cancelled, 1);
  scheduler.dispose();

  // 5. Virtual Window Calculator (fixed + dynamic + NaN bounds)
  const fixedWin = computeVirtualWindow({
    itemCount: 1000,
    scrollTop: 500,
    viewportHeight: 200,
    itemHeight: 50,
    overscan: 1,
  });
  assert.equal(fixedWin.totalHeight, 50_000);
  assert.equal(fixedWin.startIndex, 9);
  assert.equal(fixedWin.endIndex, 15);
  assert.equal(fixedWin.offsetTop, 450);

  const dynWin = computeVirtualWindow({
    itemCount: 5,
    scrollTop: 60,
    viewportHeight: 100,
    itemHeight: (i) => (i % 2 === 0 ? 40 : 60),
    overscan: 0,
  });
  assert.equal(dynWin.totalHeight, 240);
  assert.equal(dynWin.startIndex, 1);
  assert.equal(dynWin.endIndex, 4);

  const nanWin = computeVirtualWindow({
    itemCount: Number.NaN,
    scrollTop: Number.NaN,
    viewportHeight: Number.NaN,
    itemHeight: Number.NaN,
  });
  assert.equal(nanWin.totalHeight, 0);
  assert.equal(nanWin.visibleCount, 0);

  // 6. Render Tree Inspector (counts, warnings & cycle safety)
  const inspection = inspectRenderTree(
    h(
      'main',
      null,
      h(Counter, { label: 'One' }),
      h('img', { src: '/a.png' }),
      For({ each: [1, 2], children: (n) => h('li', null, String(n)) })
    )
  );
  assert.equal(inspection.componentCount, 1);
  assert.equal(inspection.islandCount, 1);
  assert.equal(inspection.forRegionCount, 1);
  assert.ok(inspection.components.includes('Counter'));
  assert.ok(inspection.warnings.some((w) => w.includes('missing an alt')));
  assert.ok(inspection.warnings.some((w) => w.includes('Unkeyed <For>')));
});

test('@valdevra/core Phase 65 (ADR-060): View transitions, custom elements interop & render diagnostics', async () => {
  // 1. runViewTransition fallback & native invocation
  const fb = runViewTransition(() => 42, { document: {} });
  assert.equal(fb.supported, false);
  assert.equal(await fb.finished, 42);

  const disabledRes = runViewTransition(() => 'sync', {
    disabled: true,
    document: { startViewTransition: () => ({ finished: Promise.resolve() }) },
  });
  assert.equal(disabledRes.supported, false);
  assert.equal(await disabledRes.finished, 'sync');

  const aborted = new AbortController();
  aborted.abort();
  let abortRan = false;
  const abortRes = runViewTransition(() => {
    abortRan = true;
    return 'nope';
  }, { signal: aborted.signal });
  assert.equal(abortRan, false);
  assert.equal(await abortRes.finished, undefined);

  let skipped = false;
  const liveAc = new AbortController();
  let capturedErr: unknown = null;
  const vt = runViewTransition(
    () => 'transitioned',
    {
      signal: liveAc.signal,
      document: {
        startViewTransition(cb) {
          return {
            finished: Promise.resolve().then(() => cb()),
            skipTransition() {
              skipped = true;
            },
          };
        },
      },
      onError(err) {
        capturedErr = err;
      },
    }
  );
  assert.equal(vt.supported, true);
  assert.equal(await vt.finished, 'transitioned');
  assert.equal(capturedErr, null);
  liveAc.abort();
  assert.equal(skipped, false);

  // 2. isValidCustomElementTag & defineCustomElement SSR/mock registration
  assert.equal(isValidCustomElementTag('vwf-counter'), true);
  assert.equal(isValidCustomElementTag('Counter'), false);
  assert.equal(isValidCustomElementTag('counter'), false);

  const Badge = defineComponent<{ label?: string }>((props) => h('span', null, () => String(props.label ?? '')), {
    name: 'Badge',
  });
  assert.throws(() => defineCustomElement('invalid', Badge), /Invalid custom element tag/);

  const definedMap = new Map<string, CustomElementConstructor>();
  const mockRegistry = {
    get: (name: string) => definedMap.get(name),
    define: (name: string, ctor: CustomElementConstructor) => {
      definedMap.set(name, ctor);
    },
  };

  class MockNode {
    nodeType = 1;
    tagName = 'DIV';
    childNodes: MockNode[] = [];
    parentNode: MockNode | null = null;
    textContent: string | null = '';
    data = '';
    attrs = new Map<string, string>();
    constructor(tag = 'DIV') {
      this.tagName = tag.toUpperCase();
    }
    setAttribute(k: string, v: string) {
      this.attrs.set(k, v);
    }
    removeAttribute(k: string) {
      this.attrs.delete(k);
    }
    getAttribute(k: string) {
      return this.attrs.get(k) ?? null;
    }
    appendChild<T extends MockNode>(n: T): T {
      n.parentNode = this;
      this.childNodes.push(n);
      return n;
    }
    removeChild(n: MockNode) {
      const i = this.childNodes.indexOf(n);
      if (i >= 0) this.childNodes.splice(i, 1);
      n.parentNode = null;
    }
    addEventListener() {}
    removeEventListener() {}
  }

  const mockDoc = {
    createElement: (tag: string) => new MockNode(tag),
    createTextNode: (text: string) => {
      const n = new MockNode('#text');
      n.nodeType = 3;
      n.data = text;
      return n;
    },
    createComment: (data: string) => {
      const n = new MockNode('#comment');
      n.nodeType = 8;
      n.data = data;
      return n;
    },
  };

  class MockHost extends MockNode {
    shadowRoot: MockNode | null = null;
    attachShadow() {
      this.shadowRoot = new MockNode('#shadow');
      return this.shadowRoot;
    }
  }

  const reg = defineCustomElement('vwf-badge', Badge, {
    observedAttributes: ['label'],
    styles: 'span{color:blue}</style><script>alert(1)</script>',
    registry: mockRegistry,
    baseClass: MockHost as unknown as new (...args: any[]) => HTMLElement,
    document: mockDoc as any,
  });
  assert.equal(reg.registered, true);
  assert.equal(reg.alreadyDefined, false);

  const dupReg = defineCustomElement('vwf-badge', Badge, {
    registry: mockRegistry,
    baseClass: MockHost as unknown as new (...args: any[]) => HTMLElement,
  });
  assert.equal(dupReg.registered, false);
  assert.equal(dupReg.alreadyDefined, true);

  const ElCtor = reg.elementClass as unknown as {
    new (): MockHost & {
      connectedCallback(): void;
      attributeChangedCallback(name: string, o: string | null, n: string | null): void;
      disconnectedCallback(): void;
      getValdevraStats(): { activeDisposers: number } | null;
    };
    observedAttributes: string[];
  };
  assert.deepEqual(ElCtor.observedAttributes, ['label']);
  const inst = new ElCtor();
  inst.setAttribute('label', 'Alpha');
  inst.connectedCallback();
  const shadow = inst.shadowRoot!;
  assert.equal(shadow.childNodes.length, 2);
  assert.ok(!String(shadow.childNodes[0].textContent).includes('</style><script>'));
  const mountDiv = shadow.childNodes[1];
  const findText = (n: MockNode): string =>
    n.nodeType === 3 ? n.data : n.childNodes.map(findText).join('');
  assert.equal(findText(mountDiv), 'Alpha');
  inst.attributeChangedCallback('label', 'Alpha', 'Beta');
  assert.equal(findText(mountDiv), 'Beta');
  assert.ok((inst.getValdevraStats()?.activeDisposers ?? 0) > 0);
  inst.disconnectedCallback();
  assert.equal(inst.getValdevraStats(), null);

  // 3. createRenderDiagnosticsSession ring buffer & clamping
  const diag = createRenderDiagnosticsSession({ maxEvents: 2 });
  diag.record({ kind: 'mount', component: 'App', durationMs: 2 });
  diag.record({ kind: 'hydrate', component: 'Hero', durationMs: Number.NaN });
  diag.record({ kind: 'update', component: 'List', durationMs: 4 });
  const sum = diag.getSummary();
  assert.equal(sum.totalEvents, 3);
  assert.equal(sum.mounts, 1);
  assert.equal(sum.hydrations, 1);
  assert.equal(sum.updates, 1);
  assert.equal(sum.avgDurationMs, 2);
  assert.equal(sum.maxDurationMs, 4);
  assert.equal(sum.recent.length, 2);
  assert.equal(sum.recent[0].component, 'Hero');
  diag.reset();
  assert.equal(diag.getSummary().totalEvents, 0);
});

test('@valdevra/core Phase 66 (ADR-061): runViewTransition reports errors once & defineCustomElement filters unsafe attributes', async () => {
  let onErrorCount = 0;
  const failDoc = {
    startViewTransition(cb: () => void | Promise<void>) {
      const p = Promise.resolve().then(() => cb());
      return { finished: p, skipTransition() {} };
    },
  };
  const vtHandle = runViewTransition(
    () => {
      throw new Error('vt-boom');
    },
    {
      document: failDoc,
      onError: () => {
        onErrorCount += 1;
      },
    }
  );
  await assert.rejects(() => vtHandle.finished, /vt-boom/);
  assert.equal(onErrorCount, 1);

  const regMap = new Map<string, CustomElementConstructor>();
  const mockRegistry = {
    get: (name: string) => regMap.get(name),
    define: (name: string, ctor: CustomElementConstructor) => {
      regMap.set(name, ctor);
    },
  };
  class BaseEl {
    attachShadow() {
      return { appendChild() {} };
    }
  }
  const SafeComp = defineComponent(() => h('span', null, 'ok'), { name: 'SafeComp' });
  const reg = defineCustomElement('vwf-safe-el', SafeComp, {
    observedAttributes: ['label', '__proto__', 'constructor', 'prototype', ''],
    shadow: 'invalid' as any,
    registry: mockRegistry,
    baseClass: BaseEl as unknown as new (...args: any[]) => HTMLElement,
  });
  assert.equal(reg.registered, true);
  assert.deepEqual(
    (reg.elementClass as unknown as { observedAttributes: string[] }).observedAttributes,
    ['label']
  );
  // Missing document should gracefully fall back without throwing during connectedCallback
  const el = new (reg.elementClass as unknown as new () => {
    connectedCallback(): void;
    disconnectedCallback(): void;
    appendChild(): void;
    removeChild(): void;
    insertBefore(): void;
    addEventListener(): void;
    removeEventListener(): void;
    childNodes: unknown[];
  })();
  el.childNodes = [];
  el.appendChild = () => {};
  el.removeChild = () => {};
  el.insertBefore = () => {};
  el.addEventListener = () => {};
  el.removeEventListener = () => {};
  assert.doesNotThrow(() => {
    el.connectedCallback();
    el.disconnectedCallback();
  });
});

test('@valdevra/core Phase 67: Rendering engine security, stream parity, Suspense context/idScope, caret stability & custom element guard', async () => {
  // 1. SSR blocks srcdoc, SVG xlink:href javascript:, and background javascript:
  const unsafeHtml = renderViewToString(
    h(
      'div',
      null,
      h('iframe', { srcdoc: '<script>alert(1)</script>', title: 'Frame' }),
      h('a', { 'xlink:href': 'javascript:alert(1)' }, 'SVG Link'),
      h('div', { background: 'javascript:alert(1)' }, 'Bg'),
      h('a', { 'xlink:href': '#safe-ref' }, 'Safe SVG Ref')
    )
  ).html;
  assert.ok(!unsafeHtml.includes('srcdoc'));
  assert.ok(!unsafeHtml.includes('javascript:alert'));
  assert.ok(unsafeHtml.includes('xlink:href="#safe-ref"'));

  // 2. DOM binding removes stale href on unsafe reactive URL update & skips redundant input.value writes
  const linkUrl = signal('https://example.com');
  const inputVal = signal('hello');
  let valueWriteCount = 0;
  const attrs = new Map<string, string>();
  const makeTestDoc = () => {
    const createEl = (tag: string): any => {
      let _value = '';
      const node: any = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        childNodes: [] as any[],
        textContent: '',
        parentNode: null,
        setAttribute(k: string, v: string) {
          if (tag.toLowerCase() === 'a') attrs.set(k, v);
          node[`attr:${k}`] = v;
        },
        removeAttribute(k: string) {
          if (tag.toLowerCase() === 'a') attrs.delete(k);
          delete node[`attr:${k}`];
        },
        getAttribute(k: string) {
          return node[`attr:${k}`] ?? null;
        },
        appendChild(c: any) {
          c.parentNode = node;
          node.childNodes.push(c);
          return c;
        },
        insertBefore(c: any, ref: any) {
          c.parentNode = node;
          const idx = ref ? node.childNodes.indexOf(ref) : -1;
          if (idx >= 0) node.childNodes.splice(idx, 0, c);
          else node.childNodes.push(c);
          return c;
        },
        removeChild(c: any) {
          const idx = node.childNodes.indexOf(c);
          if (idx >= 0) node.childNodes.splice(idx, 1);
          c.parentNode = null;
        },
        addEventListener() {},
        removeEventListener() {},
      };
      if (tag.toLowerCase() === 'input') {
        Object.defineProperty(node, 'value', {
          get() {
            return _value;
          },
          set(next: string) {
            valueWriteCount += 1;
            _value = next;
          },
        });
      }
      return node;
    };
    return {
      createElement: createEl,
      createElementNS: (_ns: string, tag: string) => createEl(tag),
      createTextNode: (text: string) => ({ nodeType: 3, data: text, parentNode: null }),
      createComment: (data: string) => ({ nodeType: 8, data, parentNode: null }),
    };
  };

  const doc = makeTestDoc();
  const rootEl = doc.createElement('div');
  const mountHandle = mountView(
    rootEl,
    h(
      'div',
      null,
      h('a', { href: () => linkUrl.get() }, 'Go'),
      h('input', { type: 'text', value: () => inputVal.get() })
    ),
    { document: doc }
  );
  assert.equal(attrs.get('href'), 'https://example.com');
  assert.equal(valueWriteCount, 1);

  // Setting same input value through external sync + triggering update should not rewrite matching value
  linkUrl.set('javascript:alert(1)');
  assert.equal(attrs.has('href'), false);
  const inputNode = rootEl.childNodes[0].childNodes[1];
  inputNode.value = 'typed';
  valueWriteCount = 0;
  inputVal.set('typed');
  assert.equal(valueWriteCount, 0);
  mountHandle.unmount();

  // 3. renderViewToStream parity: context + idScope in async Suspense, template close neutralization, EB markers, onErrorCaptured
  const ThemeCtx = createComponentContext('light', 'StreamTheme');
  let ready = false;
  let resolveGate!: () => void;
  const gate = new Promise<void>((resolve) => {
    resolveGate = resolve;
  });
  const streamCapturedErrors: string[] = [];

  const AsyncLeaf = defineComponent(() => {
    if (!ready) throw gate;
    const theme = useComponentContext(ThemeCtx);
    const id = useId('leaf');
    return h('p', { id, 'data-theme': theme, trustedHtml: 'ok</template><script>bad()</script>' });
  });

  const StreamBoundaryHost = defineComponent(() => {
    return h(ErrorBoundary, {
      fallback: (err) => h('span', null, `Recovered:${err.message}`),
      children: h(Suspense, {
        fallback: h('span', null, 'Loading...'),
        children: h(AsyncLeaf, null),
      }),
    });
  });

  const CapturedStreamComp = defineComponent(() => {
    onErrorCaptured((err) => {
      streamCapturedErrors.push(err.message);
      return false;
    });
    throw new Error('stream-capture');
  });

  const StreamApp = defineComponent(() => {
    provideContext(ThemeCtx, 'obsidian');
    return h(StreamBoundaryHost, null);
  });

  const stream = renderViewToStream(h(StreamApp, null), {
    hydrationMarkers: true,
    idPrefix: 'st',
  });
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let streamed = '';
  const firstChunk = await reader.read();
  assert.equal(firstChunk.done, false);
  streamed += decoder.decode(firstChunk.value, { stream: true });
  assert.ok(streamed.includes('<!--vwf-eb-->'));
  assert.ok(streamed.includes('Loading...'));

  ready = true;
  resolveGate();
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    streamed += decoder.decode(next.value, { stream: true });
  }
  streamed += decoder.decode();
  assert.ok(streamed.includes('data-theme="obsidian"'));
  assert.ok(streamed.includes('id=":st-s1-leaf-0:"'));
  assert.ok(streamed.includes('ok&lt;/template><script>bad()</script>'));

  const throwingStream = renderViewToStream(h(CapturedStreamComp, null));
  await assert.rejects(() => throwingStream.getReader().read(), /stream-capture/);
  assert.deepEqual(streamCapturedErrors, ['stream-capture']);

  // 4. Client Suspense restores ancestor context after async resolution
  let clientReady = false;
  let resolveClientGate!: () => void;
  const clientGate = new Promise<void>((resolve) => {
    resolveClientGate = resolve;
  });
  const ClientLeaf = defineComponent(() => {
    if (!clientReady) throw clientGate;
    return h('span', null, `ctx=${useComponentContext(ThemeCtx)}`);
  });
  const ClientApp = defineComponent(() => {
    provideContext(ThemeCtx, 'cobalt');
    return h(Suspense, {
      fallback: h('span', null, 'pending'),
      children: h(ClientLeaf, null),
    });
  });
  const clientDoc = makeTestDoc();
  const clientRoot = clientDoc.createElement('div');
  const clientHandle = mountView(clientRoot, h(ClientApp, null), { document: clientDoc });
  const textOf = (n: any): string =>
    n.nodeType === 3 ? n.data : (n.childNodes ?? []).map(textOf).join('');
  assert.equal(textOf(clientRoot), 'pending');
  clientReady = true;
  resolveClientGate();
  await clientGate;
  await Promise.resolve();
  assert.equal(textOf(clientRoot), 'ctx=cobalt');
  clientHandle.unmount();

  // 5. defineCustomElement ignores unsafe attributeChangedCallback keys
  const regMap = new Map<string, CustomElementConstructor>();
  const seenAttrs: string[] = [];
  class AttrBaseEl {
    attachShadow() {
      return { appendChild() {} };
    }
  }
  const AttrComp = defineComponent((props: Record<string, unknown>) => {
    seenAttrs.push(...Object.keys(props));
    return h('span', null, 'safe');
  });
  const reg = defineCustomElement('vwf-attr-guard', AttrComp, {
    observedAttributes: ['title'],
    registry: {
      get: (name) => regMap.get(name),
      define: (name, ctor) => {
        regMap.set(name, ctor);
      },
    },
    baseClass: AttrBaseEl as unknown as new (...args: any[]) => HTMLElement,
    document: clientDoc,
  });
  const ce = new (reg.elementClass as unknown as new () => {
    attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null): void;
  })();
  ce.attributeChangedCallback('__proto__', null, 'polluted');
  ce.attributeChangedCallback('constructor', null, 'polluted');
  ce.attributeChangedCallback('prototype', null, 'polluted');
  ce.attributeChangedCallback('', null, 'empty');
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 6. Phase 69: runViewTransition fallback path invokes onError on async rejection
  const fallbackErrors: string[] = [];
  const asyncFallbackHandle = runViewTransition(
    async () => {
      throw new Error('async-fallback-boom');
    },
    {
      disabled: true,
      onError: (err) => {
        fallbackErrors.push(err instanceof Error ? err.message : String(err));
      },
    }
  );
  assert.equal(asyncFallbackHandle.supported, false);
  await assert.rejects(() => asyncFallbackHandle.finished, /async-fallback-boom/);
  assert.deepEqual(fallbackErrors, ['async-fallback-boom']);
});

test('@valdevra/core Phase 70: finite env coercion, JSON prototype stripping & own-property env lookups', () => {
  // 1. defineEnv rejects Infinity / -Infinity strings for number/integer schemas
  assert.throws(
    () => defineEnv({ PORT: v.number() }, { PORT: 'Infinity' }),
    ValdevraEnvError
  );
  assert.throws(
    () => defineEnv({ LIMIT: v.number() }, { LIMIT: '-Infinity' }),
    ValdevraEnvError
  );

  // 2. defineEnv strips __proto__/constructor/prototype keys from JSON env values and ignores inherited keys
  const parsedEnv = defineEnv(
    {
      CFG: v.object({ name: v.string() }),
      MISSING_TO_STRING: v.string().default('safe-default'),
    },
    {
      CFG: '{"name":"ok","__proto__":{"polluted":true}}',
    }
  );
  assert.equal(parsedEnv.CFG.name, 'ok');
  assert.equal(Object.prototype.hasOwnProperty.call(parsedEnv.CFG, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(parsedEnv.MISSING_TO_STRING, 'safe-default');

  // 3. interpolateEnv does not leak inherited prototype properties from baseEnv
  const expanded = interpolateEnv({ VAL: '${toString}' }, { baseEnv: {} });
  assert.equal(expanded.VAL, '');

  // 4. createConfigStore rejects Infinity number bindings and strips prototype keys from JSON bindings
  assert.throws(
    () =>
      createConfigStore({
        schema: v.object({ port: v.number() }),
        envBindings: { port: { env: 'APP_PORT', parser: 'number' } },
        envSource: { APP_PORT: 'Infinity' },
      }),
    ValdevraConfigError
  );
  const store = createConfigStore({
    schema: v.object({ meta: v.object({ env: v.string() }) }),
    envBindings: { meta: { env: 'APP_META', parser: 'json' } },
    envSource: { APP_META: '{"env":"prod","__proto__":{"polluted":true}}' },
  });
  assert.equal(store.get().meta.env, 'prod');
  assert.equal(Object.prototype.hasOwnProperty.call(store.get().meta, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('@valdevra/core Phase 71: own-property config env lookups, safe Fetch handler & snapshot store JSON safety', async () => {
  // 1. createConfigStore ignores inherited prototype properties on environments and envBindings
  const cfgStore = createConfigStore({
    schema: v.object({ flag: v.string().default('safe-default') }),
    environment: 'toString',
    environments: {},
    envBindings: { flag: { env: 'toString', parser: 'string' } },
    envSource: {},
  });
  assert.equal(cfgStore.get().flag, 'safe-default');

  // 2. Generated starter valdevra-core.ts createFetchHandler is self-contained, strips __proto__ JSON/query keys, and returns 413 on oversized bodies
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const coreFile = generateProjectFiles(defineConfig({ appName: 'p71-starter', target: 'edge' })).find(
    (f) => f.path === 'src/lib/valdevra-core.ts'
  )!;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-p71-'));
  try {
    const modPath = path.join(tmpDir, 'valdevra-core.ts');
    fs.writeFileSync(modPath, coreFile.content, 'utf8');
    const starterCore = (await import(pathToFileURL(modPath).href)) as {
      createFetchHandler: (opts: { endpoints: unknown[] }) => (req: Request) => Promise<Response>;
      defineEndpoint: (def: {
        id: string;
        method: 'POST';
        path: string;
        summary: string;
        handler: (ctx: { params: Record<string, string>; query: Record<string, string>; body: unknown }) => unknown;
      }) => unknown;
    };
    let seenBodyKeys: string[] = [];
    let seenQueryKeys: string[] = [];
    const coreHandler = starterCore.createFetchHandler({
      endpoints: [
        starterCore.defineEndpoint({
          id: 'echoSafe',
          method: 'POST',
          path: '/echo',
          summary: 'Echo sanitized JSON and query keys',
          handler: ({ body, query }) => {
            seenBodyKeys = Object.keys((body ?? {}) as Record<string, unknown>);
            seenQueryKeys = Object.keys(query);
            return { ok: true };
          },
        }),
      ],
    });
    const okRes = await coreHandler(
      new Request('https://example.test/echo?safe=1&__proto__=x&constructor=y', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"ok":true,"__proto__":{"polluted":true}}',
      })
    );
    assert.equal(okRes.status, 201);
    assert.deepEqual(seenBodyKeys, ['ok']);
    assert.deepEqual(seenQueryKeys, ['safe']);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);

    const bigRes = await coreHandler(
      new Request('https://example.test/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pad: 'x'.repeat(1_100_000) }),
      })
    );
    assert.equal(bigRes.status, 413);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 3. createSnapshotStore rejects non-object JSON without clearing existing snapshots and ignores unsafe keys
  const snap = createSnapshotStore();
  snap.set('keep', 'hello');
  assert.throws(() => snap.importJson('null'), TypeError);
  assert.throws(() => snap.importJson('["a","b"]'), TypeError);
  assert.equal(snap.get('keep'), 'hello');

  snap.importJson('{"__proto__":"evil","constructor":"evil","valid":"snap-ok"}');
  assert.equal(snap.get('valid'), 'snap-ok');
  assert.equal(snap.has('__proto__'), false);
  assert.equal(snap.has('constructor'), false);

  snap.set('__proto__', 'data-prop');
  const exported = snap.exportJson();
  assert.ok(exported.includes('"__proto__": "data-prop"'));
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('@valdevra/core Phase 73: Redis cache, deferred stream frames, CSRF token, and remote route/action clients sanitize JSON and reject non-object frames', async () => {
  const { adaptRedisLikeCache } = await import('../../../src/valdevra/adapters.ts');
  const { createActionCsrfManager } = await import('../../../src/valdevra/data.ts');

  // 1. adaptRedisLikeCache strips prototype-polluting keys on get()
  const kv = new Map<string, string>();
  const redisCache = adaptRedisLikeCache({
    async get(key) {
      return kv.get(key) ?? null;
    },
    async set(key, value) {
      kv.set(key, value);
    },
    async del(...keys) {
      let n = 0;
      for (const k of keys) if (kv.delete(k)) n++;
      return n;
    },
  });
  kv.set('valdevra:user', '{"name":"Ada","__proto__":{"polluted":1},"nested":{"constructor":"x","ok":true}}');
  const cached = await redisCache.get<Record<string, unknown>>('user');
  assert.ok(cached);
  assert.equal(cached.name, 'Ada');
  assert.equal(Object.prototype.hasOwnProperty.call(cached, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cached.nested as Record<string, unknown>, 'constructor'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 2. consumeDeferredStream rejects non-object NDJSON frame ("null" / "[]") with STREAM_PROTOCOL_ERROR
  for (const badFrame of ['null\n', '[]\n']) {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(badFrame));
        controller.close();
      },
    });
    await assert.rejects(
      () => consumeDeferredStream(new Response(body)),
      (err: unknown) => err instanceof Error && /Malformed deferred stream NDJSON frame/.test(err.message)
    );
  }

  // 3. createActionCsrfManager rejects valid HMAC-signed JSON array payload
  const csrf = createActionCsrfManager({ secret: 'p73-csrf-secret' });
  const nowSec = Math.floor(Date.now() / 1000);
  const badBody = Buffer.from(JSON.stringify([{ sub: 'u1', exp: nowSec + 300 }]), 'utf8').toString('base64url');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode('p73-csrf-secret'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(badBody))).toString('base64url');
  assert.equal(await csrf.verifyToken(`${badBody}.${sig}`, 'u1'), false);

  // 4. createRemoteRouteClient strips __proto__ from load() and submitAction() JSON payloads
  const remoteClient = createRemoteRouteClient({
    baseUrl: 'https://example.test',
    fetch: async () =>
      new Response('{"ok":true,"data":{"title":"Hi","__proto__":{"polluted":2}},"__proto__":{"polluted":3}}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const loaded = await remoteClient.load<Record<string, unknown>>('/docs');
  assert.equal(Object.prototype.hasOwnProperty.call(loaded, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(loaded.data as Record<string, unknown>, '__proto__'), false);
  const acted = await remoteClient.submitAction<Record<string, unknown>>('/docs', { save: 1 });
  assert.equal(Object.prototype.hasOwnProperty.call(acted, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('@valdevra/core Phase 74: RenderHostAdapter wiring, CSS style hardening, resource hints, createRenderer(), and auditRenderTreeA11y()', async () => {
  const {
    auditRenderTreeA11y,
    createRenderer,
    dedupeRenderResources,
    renderResourceHintTags,
    renderValdevraPage,
    useId,
  } = await import('./view.ts');

  // Lightweight in-memory node tree with NO DomDocumentAdapter passed to mountView/hydrateView
  interface MiniNode {
    nodeType: number;
    parentNode: MiniEl | null;
    data?: string;
    remove(): void;
  }
  interface MiniText extends MiniNode {
    data: string;
  }
  interface MiniEl extends MiniNode {
    tagName: string;
    childNodes: MiniNode[];
    attrs: Map<string, string>;
    listeners: Map<string, Array<{ fn: (ev: unknown) => void }>>;
    textContent: string;
    value?: string;
    appendChild(n: MiniNode): MiniNode;
    insertBefore(n: MiniNode, ref: MiniNode | null): MiniNode;
    removeChild(n: MiniNode): MiniNode;
    setAttribute(k: string, v: string): void;
    removeAttribute(k: string): void;
    getAttribute(k: string): string | null;
    addEventListener(type: string, fn: (ev: unknown) => void): void;
    removeEventListener(type: string, fn: (ev: unknown) => void): void;
    querySelectorAll(selector: string): MiniEl[];
  }

  const makeText = (nodeType: number, data: string): MiniText => {
    const t: MiniText = {
      nodeType,
      data,
      parentNode: null,
      remove() {
        t.parentNode?.removeChild(t);
      },
    };
    return t;
  };

  const makeEl = (tag: string): MiniEl => {
    const el: MiniEl = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      parentNode: null,
      childNodes: [],
      attrs: new Map(),
      listeners: new Map(),
      get textContent() {
        return el.childNodes
          .map((c) => (c.nodeType === 3 ? (c as MiniText).data : c.nodeType === 1 ? (c as MiniEl).textContent : ''))
          .join('');
      },
      set textContent(v: string) {
        for (const c of el.childNodes) c.parentNode = null;
        el.childNodes = [];
        if (v) el.appendChild(makeText(3, v));
      },
      appendChild(n) {
        n.parentNode?.removeChild(n);
        n.parentNode = el;
        el.childNodes.push(n);
        return n;
      },
      insertBefore(n, ref) {
        if (!ref) return el.appendChild(n);
        n.parentNode?.removeChild(n);
        const idx = el.childNodes.indexOf(ref);
        if (idx < 0) return el.appendChild(n);
        n.parentNode = el;
        el.childNodes.splice(idx, 0, n);
        return n;
      },
      removeChild(n) {
        const idx = el.childNodes.indexOf(n);
        if (idx >= 0) {
          el.childNodes.splice(idx, 1);
          n.parentNode = null;
        }
        return n;
      },
      setAttribute(k, v) {
        el.attrs.set(k, v);
      },
      removeAttribute(k) {
        el.attrs.delete(k);
      },
      getAttribute(k) {
        return el.attrs.has(k) ? el.attrs.get(k)! : null;
      },
      addEventListener(type, fn) {
        const list = el.listeners.get(type) ?? [];
        list.push({ fn });
        el.listeners.set(type, list);
      },
      removeEventListener(type, fn) {
        const list = el.listeners.get(type);
        if (!list) return;
        const idx = list.findIndex((item) => item.fn === fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      querySelectorAll(selector) {
        const found: MiniEl[] = [];
        const matchAttr = selector === '[data-vwf-island]';
        const visit = (node: MiniEl) => {
          for (const child of node.childNodes) {
            if (child.nodeType === 1) {
              const ce = child as MiniEl;
              if (matchAttr && ce.attrs.has('data-vwf-island')) found.push(ce);
              visit(ce);
            }
          }
        };
        visit(el);
        return found;
      },
      remove() {
        el.parentNode?.removeChild(el);
      },
    };
    return el;
  };

  const hostOps = {
    createElement: 0,
    createTextNode: 0,
    createComment: 0,
    setText: 0,
    setAttribute: 0,
    removeAttribute: 0,
  };
  const customHost = {
    createElement(tag: string) {
      hostOps.createElement += 1;
      return makeEl(tag);
    },
    createTextNode(text: string) {
      hostOps.createTextNode += 1;
      return makeText(3, text);
    },
    createComment(data: string) {
      hostOps.createComment += 1;
      return makeText(8, data);
    },
    insertNode(parent: any, node: any, beforeRef: any) {
      parent.insertBefore(node, beforeRef);
    },
    removeNode(node: any, parent?: any) {
      const p = node.parentNode ?? parent;
      if (p) p.removeChild(node);
    },
    setAttribute(el: any, name: string, value: string) {
      hostOps.setAttribute += 1;
      el.setAttribute(name, value);
    },
    removeAttribute(el: any, name: string) {
      hostOps.removeAttribute += 1;
      el.removeAttribute(name);
    },
    setText(node: any, value: string) {
      hostOps.setText += 1;
      node.data = value;
    },
    addEventListener(el: any, type: string, listener: (ev: any) => void) {
      el.addEventListener(type, listener);
    },
    removeEventListener(el: any, type: string, listener: (ev: any) => void) {
      el.removeEventListener(type, listener);
    },
  };

  // 1. mountView, reactive updates, hydrateView, mismatch recovery, and hydrateIslands work with ONLY `host`
  const count = signal(1);
  const rootEl = makeEl('div');
  const mHandle = mountView(rootEl as any, h('p', null, 'Count: ', () => count.get()), { host: customHost as any });
  assert.ok(hostOps.createTextNode >= 2, 'Static and reactive text nodes must go through host.createTextNode');
  assert.equal(rootEl.textContent, 'Count: 1');
  count.set(2);
  assert.ok(hostOps.setText >= 1, 'Reactive text update must go through host.setText');
  assert.equal(rootEl.textContent, 'Count: 2');
  mHandle.unmount();

  const hydrateContainer = makeEl('div');
  const ssrP = makeEl('p');
  ssrP.appendChild(makeText(3, 'stale'));
  hydrateContainer.appendChild(ssrP);
  const prevSetText = hostOps.setText;
  const mismatches: string[] = [];
  const hHandle = hydrateView(
    hydrateContainer as any,
    h('p', null, () => 'fresh'),
    { host: customHost as any, onMismatch: (info) => mismatches.push(info.reason) }
  );
  assert.deepEqual(mismatches, ['text-mismatch']);
  assert.ok(hostOps.setText > prevSetText, 'Hydration mismatch text patch must go through host.setText');
  assert.equal(hydrateContainer.textContent, 'fresh');
  hHandle.unmount();

  const islandsRoot = makeEl('div');
  const islandEl = makeEl('div');
  islandEl.setAttribute('data-vwf-island', 'Badge');
  islandEl.setAttribute('data-vwf-props', JSON.stringify({ label: 'Live' }));
  islandsRoot.appendChild(islandEl);
  const islandHandles = hydrateIslands(
    islandsRoot as any,
    { Badge: (props: { label: string }) => h('span', null, props.label) },
    { host: customHost as any }
  );
  assert.equal(islandHandles.length, 1);
  assert.equal(islandEl.textContent, 'Live');
  islandHandles[0].unmount();

  // 2. Inline CSS style hardening (SSR & DOM)
  const ssrStyle = renderViewToString(
    h('div', {
      style: {
        color: 'red',
        '--accent': '#2563eb',
        background: 'url(javascript:alert(1))',
        width: 'expression(alert(1))',
        height: '10px;background:url(vbscript:x)',
        border: '1px solid red</style><script>alert(1)</script>',
        'bad prop': '1px',
        padding: '4px\u0000',
        backgroundImage: 'url(data:image/png;base64,AAAA)',
      },
    })
  );
  assert.ok(ssrStyle.html.includes('color:red'));
  assert.ok(ssrStyle.html.includes('--accent:#2563eb'));
  assert.ok(ssrStyle.html.includes('background-image:url(data:image/png;base64,AAAA)'));
  assert.ok(!ssrStyle.html.includes('javascript:'));
  assert.ok(!ssrStyle.html.includes('vbscript:'));
  assert.ok(!ssrStyle.html.includes('expression('));
  assert.ok(!ssrStyle.html.includes('</style'));
  assert.ok(!ssrStyle.html.includes('bad prop'));

  const ssrStyleStr = renderViewToString(
    h('div', {
      style: 'color: navy; behavior: url(evil.htc); background: url(data:image/svg+xml;base64,AAA); bad: expression(1); font-size: 14px',
    })
  );
  assert.ok(ssrStyleStr.html.includes('color:navy'));
  assert.ok(ssrStyleStr.html.includes('font-size:14px'));
  assert.ok(ssrStyleStr.html.includes('data:image/svg+xml;base64,AAA'));
  assert.ok(!ssrStyleStr.html.includes('behavior'));
  assert.ok(!ssrStyleStr.html.includes('expression('));

  const domStyleRoot = makeEl('div');
  const styleHandle = mountView(
    domStyleRoot as any,
    h('span', { style: 'color: teal; background: url(javascript:alert(1))' }),
    { host: customHost as any }
  );
  const styledSpan = domStyleRoot.childNodes[0] as MiniEl;
  assert.equal(styledSpan.getAttribute('style'), 'color:teal');
  styleHandle.unmount();

  const domDropStyleRoot = makeEl('div');
  const dropHandle = mountView(
    domDropStyleRoot as any,
    h('span', { style: 'background: url(javascript:alert(1))' }),
    { host: customHost as any }
  );
  assert.equal((domDropStyleRoot.childNodes[0] as MiniEl).getAttribute('style'), null);
  dropHandle.unmount();

  // 3. Resource hint coordination + renderValdevraPage forwarding
  const rawHints = [
    { rel: 'preload' as const, href: '/app.js', as: 'script', fetchpriority: 'high' as const },
    { rel: 'preload' as const, href: '/app.js', as: 'script', fetchpriority: 'high' as const },
    { rel: 'stylesheet' as const, href: '/app.css', media: 'screen' },
    { rel: 'preload' as const, href: 'javascript:alert(1)', as: 'script' },
    { rel: 'icon' as any, href: '/favicon.ico' },
    { rel: 'preconnect' as const, href: 'https://cdn.example.com', crossorigin: 'anonymous' as const },
  ];
  const deduped = dedupeRenderResources(rawHints);
  assert.equal(deduped.length, 3);
  const hintTags = renderResourceHintTags(rawHints, { nonce: 'n0nce' });
  assert.ok(hintTags.includes('rel="preload" href="/app.js" as="script" fetchpriority="high" nonce="n0nce"'));
  assert.ok(hintTags.includes('rel="stylesheet" href="/app.css" media="screen" nonce="n0nce"'));
  assert.ok(hintTags.includes('rel="preconnect" href="https://cdn.example.com" crossorigin="anonymous"'));
  assert.ok(!hintTags.includes('javascript:'));
  assert.ok(!hintTags.includes('rel="icon"'));

  const pageHtml = renderValdevraPage({
    title: 'Valdevra Page',
    nonce: 'csp-123',
    idPrefix: 'pg',
    maxDepth: 16,
    headTags: renderResourceHintTags(rawHints, { nonce: 'csp-123' }),
    body: () => h('div', { id: useId('box') }, 'Hello'),
  });
  assert.ok(pageHtml.includes('nonce="csp-123"'));
  assert.ok(pageHtml.includes('id=":pg-box-0:"'));
  assert.ok(pageHtml.includes('rel="preload" href="/app.js"'));
  assert.ok(!pageHtml.includes('javascript:'));

  // 4. createRenderer() unified coordinator, transaction batching, diagnostics & idempotent dispose
  const renderer = createRenderer({ host: customHost as any, idPrefix: 'r1' });
  const a = signal(1);
  const b = signal(2);
  let effectRuns = 0;
  const rContainer = makeEl('div');
  const rHandle = renderer.mount(
    rContainer as any,
    h('div', null, () => {
      effectRuns += 1;
      return `${a.get() + b.get()}`;
    })
  );
  assert.equal(rContainer.textContent, '3');
  assert.equal(effectRuns, 1);

  renderer.transaction(() => {
    a.set(10);
    b.set(20);
  });
  assert.equal(rContainer.textContent, '30');
  assert.equal(effectRuns, 2, 'transaction() must batch reactive writes into a single update');

  assert.throws(() => renderer.transaction(() => { throw new Error('tx-boom'); }), /tx-boom/);

  const ssrOut = renderer.renderToString(h('span', { id: 'ssr-id' }, 'ok'));
  assert.ok(ssrOut.html.includes('ok'));
  const stream = renderer.renderToStream(h('span', null, 'streamed'));
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let streamed = '';
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    streamed += decoder.decode(chunk.value, { stream: true });
  }
  streamed += decoder.decode();
  assert.ok(streamed.includes('streamed'));

  let scheduledRan = false;
  renderer.schedule(() => {
    scheduledRan = true;
  }, { priority: 'sync' });
  assert.equal(scheduledRan, true);

  const statsBefore = renderer.getStats();
  assert.equal(statsBefore.activeMounts, 1);
  assert.equal(statsBefore.totalMounts, 1);
  assert.equal(statsBefore.totalTransactions, 2);
  assert.equal(statsBefore.disposed, false);
  assert.ok(statsBefore.diagnostics.errors >= 1);

  renderer.dispose();
  renderer.dispose(); // idempotent
  assert.equal(renderer.getStats().activeMounts, 0);
  assert.equal(renderer.getStats().totalUnmounts, 1);
  assert.equal(renderer.getStats().disposed, true);
  assert.throws(() => renderer.transaction(() => 1), /dispose/i);
  assert.throws(() => renderer.mount(rContainer as any, h('div')), /dispose/i);
  rHandle.unmount(); // safe after renderer.dispose()

  // 5. auditRenderTreeA11y() static tree accessibility audit
  const cleanTree = h(
    'main',
    null,
    h('img', { src: '/hero.png', alt: 'Hero diagram' }),
    h('img', { src: '/spacer.png', alt: '' }),
    h('button', { type: 'button' }, 'Save'),
    h('button', { type: 'button', 'aria-label': 'Close' }),
    h('a', { href: '/docs' }, 'Docs'),
    h('label', { htmlFor: 'email-field' }, 'Email'),
    h('input', { id: 'email-field', type: 'email' }),
    h('label', null, 'Name', h('input', { type: 'text' })),
    h('input', { type: 'hidden', name: 'csrf' }),
    h('div', { 'aria-hidden': 'true' }, h('button', { tabIndex: -1, disabled: true }, 'Hidden'))
  );
  const cleanReport = auditRenderTreeA11y(cleanTree);
  assert.equal(cleanReport.passed, true);
  assert.equal(cleanReport.issues.length, 0);
  assert.ok(cleanReport.checkedNodes > 0);

  const dirtyTree = h(
    'div',
    null,
    h('img', { src: '/no-alt.png' }),
    h('button', { id: 'dup' }),
    h('a', { href: '/empty', id: 'dup' }),
    h('input', { type: 'text' }),
    h('div', { 'aria-hidden': 'true' }, h('a', { href: '/trap' }, 'Trap'))
  );
  const dirtyReport = auditRenderTreeA11y(dirtyTree);
  assert.equal(dirtyReport.passed, false);
  const codes = new Set(dirtyReport.issues.map((i) => i.code));
  assert.ok(codes.has('IMG_MISSING_ALT'));
  assert.ok(codes.has('BUTTON_MISSING_NAME'));
  assert.ok(codes.has('LINK_MISSING_NAME'));
  assert.ok(codes.has('INPUT_MISSING_LABEL'));
  assert.ok(codes.has('DUPLICATE_ID'));
  assert.ok(codes.has('INVALID_ARIA_HIDDEN_FOCUSABLE'));

  // Cycle and depth safety
  const cyclic = h('div', null) as any;
  cyclic.props.children = cyclic;
  const cyclicReport = auditRenderTreeA11y(cyclic, { maxDepth: 8, maxNodes: 20 });
  assert.equal(cyclicReport.passed, true);
  assert.ok(cyclicReport.checkedNodes <= 20);
});

test('@valdevra/core Phase 75: Suspense hydration recovery, onMount throw cleanup safety, idempotent unmount, safe island JSON props & renderer.renderPage()', async () => {
  const { createRenderer, onCleanup, onMount, Suspense, useId } = await import('./view.ts');

  interface MiniNode {
    nodeType: number;
    parentNode: MiniEl | null;
    data?: string;
    remove(): void;
  }
  interface MiniText extends MiniNode {
    data: string;
  }
  interface MiniEl extends MiniNode {
    tagName: string;
    childNodes: MiniNode[];
    attrs: Map<string, string>;
    textContent: string;
    appendChild(n: MiniNode): MiniNode;
    insertBefore(n: MiniNode, ref: MiniNode | null): MiniNode;
    removeChild(n: MiniNode): MiniNode;
    setAttribute(k: string, v: string): void;
    removeAttribute(k: string): void;
    getAttribute(k: string): string | null;
    addEventListener(): void;
    removeEventListener(): void;
    querySelectorAll(selector: string): MiniEl[];
  }
  const makeText = (nodeType: number, data: string): MiniText => {
    const t: MiniText = { nodeType, data, parentNode: null, remove() { t.parentNode?.removeChild(t); } };
    return t;
  };
  const makeEl = (tag: string): MiniEl => {
    const el: MiniEl = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      parentNode: null,
      childNodes: [],
      attrs: new Map(),
      get textContent() {
        return el.childNodes
          .map((c) => (c.nodeType === 3 ? (c as MiniText).data : c.nodeType === 1 ? (c as MiniEl).textContent : ''))
          .join('');
      },
      set textContent(v: string) {
        for (const c of el.childNodes) c.parentNode = null;
        el.childNodes = [];
        if (v) el.appendChild(makeText(3, v));
      },
      appendChild(n) {
        n.parentNode?.removeChild(n);
        n.parentNode = el;
        el.childNodes.push(n);
        return n;
      },
      insertBefore(n, ref) {
        if (!ref) return el.appendChild(n);
        n.parentNode?.removeChild(n);
        const idx = el.childNodes.indexOf(ref);
        if (idx < 0) return el.appendChild(n);
        n.parentNode = el;
        el.childNodes.splice(idx, 0, n);
        return n;
      },
      removeChild(n) {
        const idx = el.childNodes.indexOf(n);
        if (idx >= 0) {
          el.childNodes.splice(idx, 1);
          n.parentNode = null;
        }
        return n;
      },
      setAttribute(k, v) { el.attrs.set(k, v); },
      removeAttribute(k) { el.attrs.delete(k); },
      getAttribute(k) { return el.attrs.has(k) ? el.attrs.get(k)! : null; },
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll(selector) {
        const out: MiniEl[] = [];
        const match = selector === '[data-vwf-island]';
        const visit = (n: MiniEl) => {
          for (const c of n.childNodes) {
            if (c.nodeType === 1) {
              const ce = c as MiniEl;
              if (match && ce.attrs.has('data-vwf-island')) out.push(ce);
              visit(ce);
            }
          }
        };
        visit(el);
        return out;
      },
      remove() { el.parentNode?.removeChild(el); },
    };
    return el;
  };
  const host = {
    createElement: (tag: string) => makeEl(tag),
    createTextNode: (text: string) => makeText(3, text),
    createComment: (data: string) => makeText(8, data),
    insertNode: (p: any, n: any, ref: any) => p.insertBefore(n, ref),
    removeNode: (n: any, p?: any) => (n.parentNode ?? p)?.removeChild(n),
    setAttribute: (el: any, k: string, v: string) => el.setAttribute(k, v),
    removeAttribute: (el: any, k: string) => el.removeAttribute(k),
    setText: (n: any, v: string) => { n.data = v; },
    addEventListener() {},
    removeEventListener() {},
  };

  // 1. Suspense hydration adopts streamed vwf-b-* placeholder, preserves sibling, and swaps when resolved
  let ready = false;
  let resolveAsync!: () => void;
  const pendingPromise = new Promise<void>((resolve) => {
    resolveAsync = () => {
      ready = true;
      resolve();
    };
  });
  const AsyncChild = () => {
    if (!ready) throw pendingPromise;
    return h('span', null, 'loaded');
  };

  const suspContainer = makeEl('div');
  const placeholder = makeEl('div');
  placeholder.setAttribute('id', 'vwf-b-1');
  placeholder.appendChild(makeEl('span'));
  (placeholder.childNodes[0] as MiniEl).appendChild(makeText(3, 'loading...'));
  const trailing = makeEl('footer');
  trailing.appendChild(makeText(3, '|tail'));
  suspContainer.appendChild(placeholder);
  suspContainer.appendChild(trailing);

  const sHandle = hydrateView(
    suspContainer as any,
    h(
      Fragment,
      null,
      h(Suspense, { fallback: h('span', null, 'loading...') }, h(AsyncChild, null)),
      h('footer', null, '|tail')
    ),
    { host: host as any }
  );
  assert.equal(suspContainer.textContent, 'loading...|tail');
  assert.equal(sHandle.getStats().nodesAdopted >= 2, true);

  resolveAsync();
  await pendingPromise;
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(suspContainer.textContent, 'loaded|tail');
  sHandle.unmount();

  // 2. Suspense hydration with synchronous child adopts in-place cleanly
  const syncSusp = makeEl('div');
  const syncSpan = makeEl('span');
  syncSpan.appendChild(makeText(3, 'sync-ok'));
  syncSusp.appendChild(syncSpan);
  const syncHandle = hydrateView(
    syncSusp as any,
    h(Suspense, { fallback: h('span', null, 'fb') }, h('span', null, 'sync-ok')),
    { host: host as any }
  );
  assert.equal(syncSusp.textContent, 'sync-ok');
  assert.equal(syncHandle.getStats().hydrationMismatches, 0);
  syncHandle.unmount();

  // 3. onMount() throwing automatically disposes earlier cleanups & reactive effects
  let cleaned = 0;
  let effectRuns = 0;
  const trigger = signal(0);
  const Leaky = () => {
    onCleanup(() => {
      cleaned += 1;
    });
    onMount(() => {
      return () => {
        cleaned += 10;
      };
    });
    onMount(() => {
      throw new Error('mount-boom');
    });
    return h('div', null, () => {
      trigger.get();
      effectRuns += 1;
      return 'x';
    });
  };
  const leakRoot = makeEl('div');
  assert.throws(() => mountView(leakRoot as any, h(Leaky, null), { host: host as any }), /mount-boom/);
  assert.equal(cleaned, 11, 'onCleanup (+1) and prior onMount cleanup (+10) must run when mount throws');
  const runsAfterThrow = effectRuns;
  trigger.set(1);
  assert.equal(effectRuns, runsAfterThrow, 'Reactive effect inside failed mount must be disposed');

  // Idempotent unmount must not wipe out a subsequent mount in the same container
  const okRoot = makeEl('div');
  const h1 = mountView(okRoot as any, h('p', null, 'v1'), { host: host as any });
  h1.unmount();
  const h2 = mountView(okRoot as any, h('p', null, 'v2'), { host: host as any });
  assert.equal(okRoot.textContent, 'v2');
  h1.unmount();
  assert.equal(okRoot.textContent, 'v2');
  h2.unmount();
  assert.equal(okRoot.textContent, '');

  // 4. hydrateIslands() ignores non-object JSON props and forwards idPrefix
  const islandHost = makeEl('div');
  const badPropsIsland = makeEl('div');
  badPropsIsland.setAttribute('data-vwf-island', 'Widget');
  badPropsIsland.setAttribute('data-vwf-props', '[1,2,3]');
  islandHost.appendChild(badPropsIsland);
  const iHandles = hydrateIslands(
    islandHost as any,
    {
      Widget: (props: Record<string, unknown>) =>
        h('span', { id: useId('w') }, Object.keys(props).length === 0 ? 'empty-ok' : 'bad'),
    },
    { host: host as any, idPrefix: 'isl' }
  );
  assert.equal(iHandles.length, 1);
  assert.equal(badPropsIsland.textContent, 'empty-ok');
  assert.equal((badPropsIsland.childNodes[0] as MiniEl).getAttribute('id'), ':isl-w-0:');
  iHandles[0].unmount();

  // 5. createRenderer().renderPage() integrates resource hints, CSP nonce, idPrefix & diagnostics
  const renderer = createRenderer({ host: host as any, idPrefix: 'rp' });
  const page = renderer.renderPage({
    title: 'Phase 75',
    nonce: 'sec-nonce',
    resources: [
      { rel: 'modulepreload', href: '/entry.js' },
      { rel: 'modulepreload', href: '/entry.js' },
      { rel: 'preload', href: 'javascript:alert(1)', as: 'script' },
    ],
    headTags: '<meta name="theme-color" content="#0f172a" />',
    body: () => h('main', { id: useId('m') }, 'Ready'),
  });
  assert.ok(page.includes('<title>Phase 75</title>'));
  assert.ok(page.includes('id=":rp-m-0:"'));
  assert.ok(page.includes('rel="modulepreload" href="/entry.js" nonce="sec-nonce"'));
  assert.ok(page.includes('name="theme-color"'));
  assert.ok(!page.includes('javascript:'));
  assert.ok(renderer.getDiagnostics().updates >= 1);
  renderer.dispose();
});

test('Phase 76: defineCustomElement supports RenderHostAdapter without global document (ADR-071)', () => {
  interface HostNode {
    nodeType: number;
    nodeName: string;
    tagName?: string;
    data?: string;
    textContent: string;
    attrs: Map<string, string>;
    childNodes: HostNode[];
    parentNode: HostNode | null;
    appendChild(child: HostNode): HostNode;
    insertBefore(child: HostNode, ref: HostNode | null): HostNode;
    removeChild(child: HostNode): HostNode;
    setAttribute(k: string, v: string): void;
    getAttribute(k: string): string | null;
    removeAttribute(k: string): void;
    addEventListener(): void;
    removeEventListener(): void;
  }

  const makeHostNode = (tag: string, nodeType = 1): HostNode => {
    const node: HostNode = {
      nodeType,
      nodeName: nodeType === 3 ? '#text' : nodeType === 8 ? '#comment' : tag.toUpperCase(),
      tagName: nodeType === 1 ? tag.toUpperCase() : undefined,
      data: nodeType === 3 || nodeType === 8 ? '' : undefined,
      textContent: '',
      attrs: new Map(),
      childNodes: [],
      parentNode: null,
      appendChild(child) {
        return node.insertBefore(child, null);
      },
      insertBefore(child, ref) {
        if (child.parentNode) child.parentNode.removeChild(child);
        const idx = ref ? node.childNodes.indexOf(ref) : -1;
        if (idx >= 0) node.childNodes.splice(idx, 0, child);
        else node.childNodes.push(child);
        child.parentNode = node;
        syncText(node);
        return child;
      },
      removeChild(child) {
        const idx = node.childNodes.indexOf(child);
        if (idx >= 0) node.childNodes.splice(idx, 1);
        child.parentNode = null;
        syncText(node);
        return child;
      },
      setAttribute(k, v) {
        node.attrs.set(k, v);
      },
      getAttribute(k) {
        return node.attrs.get(k) ?? null;
      },
      removeAttribute(k) {
        node.attrs.delete(k);
      },
      addEventListener() {},
      removeEventListener() {},
    };
    return node;
  };

  const syncText = (n: HostNode) => {
    if (n.nodeType === 1) {
      n.textContent = n.childNodes
        .map((c) => (c.nodeType === 3 ? (c.data ?? '') : c.nodeType === 1 ? c.textContent : ''))
        .join('');
    }
    if (n.parentNode) syncText(n.parentNode);
  };

  const hostOps = {
    createElement: (tag: string) => makeHostNode(tag, 1),
    createTextNode: (text: string) => {
      const n = makeHostNode('#text', 3);
      n.data = text;
      n.textContent = text;
      return n;
    },
    createComment: (data: string) => {
      const n = makeHostNode('#comment', 8);
      n.data = data;
      return n;
    },
    insertNode: (parent: HostNode, node: HostNode, beforeRef: HostNode | null) => {
      parent.insertBefore(node, beforeRef);
    },
    removeNode: (node: HostNode, parent?: HostNode | null) => {
      (parent ?? node.parentNode)?.removeChild(node);
    },
    setAttribute: (el: HostNode, name: string, value: string) => el.setAttribute(name, value),
    removeAttribute: (el: HostNode, name: string) => el.removeAttribute(name),
    setText: (node: HostNode, value: string) => {
      node.data = value;
      node.textContent = value;
      if (node.parentNode) syncText(node.parentNode);
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const shadowRoot = makeHostNode('#shadow-root', 11);
  let createdStyles = 0;
  const origCreateElement = hostOps.createElement;
  hostOps.createElement = (tag: string) => {
    if (tag === 'style') createdStyles += 1;
    return origCreateElement(tag);
  };

  class MockBaseElement {
    shadowRoot: HostNode | null = null;
    #attrs = new Map<string, string>();
    getAttribute(name: string) {
      return this.#attrs.get(name) ?? null;
    }
    setAttribute(name: string, val: string) {
      const prev = this.getAttribute(name);
      this.#attrs.set(name, val);
      (this as any).attributeChangedCallback?.(name, prev, val);
    }
    attachShadow() {
      this.shadowRoot = shadowRoot;
      return shadowRoot;
    }
  }

  const registryMap = new Map<string, CustomElementConstructor>();
  const reg = defineCustomElement('vwf-host-card', (props: { label?: string }) =>
    h('span', { class: 'card-label' }, String(props.label ?? 'empty')), {
    observedAttributes: ['label'],
    styles: '.card-label{font-weight:600}</style><script>bad</script>',
    host: hostOps as any,
    baseClass: MockBaseElement as any,
    registry: {
      get: (n) => registryMap.get(n),
      define: (n, c) => {
        registryMap.set(n, c);
      },
    },
  });

  assert.equal(reg.registered, true);
  assert.ok(reg.elementClass);

  const el = new (reg.elementClass as any)();
  el.setAttribute('label', 'Alpha');
  el.connectedCallback();
  assert.equal(createdStyles, 1);
  assert.ok(shadowRoot.childNodes[0].textContent.includes('<\\/style'));
  assert.equal(shadowRoot.childNodes[1].textContent, 'Alpha');

  el.setAttribute('label', 'Beta');
  assert.equal(shadowRoot.childNodes[1].textContent, 'Beta');

  el.disconnectedCallback();
  assert.equal(el.getValdevraStats(), null);
});

test('Phase 77: createRenderer().hydrateIslands() forwards idPrefix and records errors (ADR-072)', async () => {
  const { createRenderer, useId } = await import('./view.ts');
  interface NodeLike {
    nodeType: number;
    nodeName: string;
    tagName?: string;
    data?: string;
    textContent: string;
    attrs: Map<string, string>;
    childNodes: NodeLike[];
    parentNode: NodeLike | null;
    firstChild: NodeLike | null;
    nextSibling: NodeLike | null;
    appendChild(child: NodeLike): NodeLike;
    insertBefore(child: NodeLike, ref: NodeLike | null): NodeLike;
    removeChild(child: NodeLike): NodeLike;
    setAttribute(k: string, v: string): void;
    getAttribute(k: string): string | null;
    removeAttribute(k: string): void;
    addEventListener(): void;
    removeEventListener(): void;
    querySelectorAll(sel: string): NodeLike[];
  }

  const sync = (n: NodeLike) => {
    for (let i = 0; i < n.childNodes.length; i++) {
      n.childNodes[i].nextSibling = n.childNodes[i + 1] ?? null;
    }
    n.firstChild = n.childNodes[0] ?? null;
    if (n.nodeType === 1) {
      n.textContent = n.childNodes
        .map((c) => (c.nodeType === 3 ? (c.data ?? '') : c.nodeType === 1 ? c.textContent : ''))
        .join('');
    }
    if (n.parentNode) sync(n.parentNode);
  };

  const makeNode = (tag: string, nodeType = 1): NodeLike => {
    const node: NodeLike = {
      nodeType,
      nodeName: nodeType === 3 ? '#text' : nodeType === 8 ? '#comment' : tag.toUpperCase(),
      tagName: nodeType === 1 ? tag.toUpperCase() : undefined,
      data: nodeType === 3 || nodeType === 8 ? '' : undefined,
      textContent: '',
      attrs: new Map(),
      childNodes: [],
      parentNode: null,
      firstChild: null,
      nextSibling: null,
      appendChild(child) {
        return node.insertBefore(child, null);
      },
      insertBefore(child, ref) {
        if (child.parentNode) child.parentNode.removeChild(child);
        const idx = ref ? node.childNodes.indexOf(ref) : -1;
        if (idx >= 0) node.childNodes.splice(idx, 0, child);
        else node.childNodes.push(child);
        child.parentNode = node;
        sync(node);
        return child;
      },
      removeChild(child) {
        const idx = node.childNodes.indexOf(child);
        if (idx >= 0) node.childNodes.splice(idx, 1);
        child.parentNode = null;
        sync(node);
        return child;
      },
      setAttribute(k, v) {
        node.attrs.set(k, v);
      },
      getAttribute(k) {
        return node.attrs.get(k) ?? null;
      },
      removeAttribute(k) {
        node.attrs.delete(k);
      },
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll(sel) {
        if (sel !== '[data-vwf-island]') return [];
        const out: NodeLike[] = [];
        const walk = (curr: NodeLike) => {
          for (const c of curr.childNodes) {
            if (c.nodeType === 1 && c.attrs.has('data-vwf-island')) out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      },
    };
    return node;
  };

  const host = {
    createElement: (tag: string) => makeNode(tag, 1),
    createTextNode: (text: string) => {
      const n = makeNode('#text', 3);
      n.data = text;
      n.textContent = text;
      return n;
    },
    createComment: (data: string) => {
      const n = makeNode('#comment', 8);
      n.data = data;
      return n;
    },
    insertNode: (p: NodeLike, n: NodeLike, ref: NodeLike | null) => p.insertBefore(n, ref),
    removeNode: (n: NodeLike, p?: NodeLike | null) => (p ?? n.parentNode)?.removeChild(n),
    setAttribute: (el: NodeLike, k: string, v: string) => el.setAttribute(k, v),
    removeAttribute: (el: NodeLike, k: string) => el.removeAttribute(k),
    setText: (n: NodeLike, v: string) => {
      n.data = v;
      n.textContent = v;
      if (n.parentNode) sync(n.parentNode);
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const renderer = createRenderer({ host: host as any, idPrefix: 'rnd' });

  // 1. idPrefix is forwarded to hydrated islands
  const root = makeNode('div');
  const island = makeNode('div');
  island.setAttribute('data-vwf-island', 'Badge');
  root.appendChild(island);
  const handles = renderer.hydrateIslands(root as any, {
    Badge: () => h('span', { id: useId('b') }, 'ok'),
  });
  assert.equal(handles.length, 1);
  assert.equal(island.childNodes[0].getAttribute('id'), ':rnd-b-0:');

  // 2. Thrown error during hydrateIslands() is recorded in diagnostics
  const badRoot = makeNode('div');
  const badIsland = makeNode('div');
  badIsland.setAttribute('data-vwf-island', 'Boom');
  badRoot.appendChild(badIsland);
  assert.throws(() => {
    renderer.hydrateIslands(badRoot as any, {
      Boom: () => {
        throw new Error('island init boom');
      },
    });
  }, /island init boom/);
  assert.equal(renderer.getDiagnostics().errors, 1);
  renderer.dispose();
});

test('@valdevra/core Phase 78: Compiler tree-shake internal-reference guard, live-reload XSS/CSP nonce hardening & $-pattern-safe HTML injection', async () => {
  const { compileValdevraProject } = await import('./compiler.ts');

  // 1. treeShakeExports preserves internally referenced exports while pruning truly dead exports
  const project = compileValdevraProject({
    entry: 'src/main.ts',
    treeShakeExports: true,
    modules: [
      {
        file: 'src/main.ts',
        source: `import { getEndpoint } from './shared';\nexport const result = getEndpoint();\n`,
      },
      {
        file: 'src/shared.ts',
        source: [
          `export const API_VERSION = 'v2';`,
          `export function formatPath(p: string) /* { brace in comment */ { return p; }`,
          `export const UNUSED_CONST = 'drop-me';`,
          `export function unusedHelper() { return 42; }`,
          `export function getEndpoint() { return formatPath('/api/' + API_VERSION); }`,
        ].join('\n'),
      },
    ],
  });
  const sharedAsset = project.assets.find((a) => a.code.includes('getEndpoint'));
  assert.ok(sharedAsset, 'expected compiled bundle containing getEndpoint');
  assert.ok(sharedAsset.code.includes('API_VERSION'), 'internally referenced export const must be preserved');
  assert.ok(sharedAsset.code.includes('formatPath'), 'internally referenced export function must be preserved');
  assert.equal(sharedAsset.code.includes('UNUSED_CONST'), false, 'truly unused export const should be pruned');
  assert.equal(sharedAsset.code.includes('unusedHelper'), false, 'truly unused export function should be pruned');

  // 2. createLiveReloadScript escapes script breakout, Unicode line separators, and applies CSP nonce
  const evilTitle = '</script><script>alert("xss")</script>&\u2028\u2029';
  const script = createLiveReloadScript({
    ssePath: '/__hmr?a=1&b=</script>',
    bannerTitle: evilTitle,
    nonce: 'abc"def<g>',
  });
  assert.ok(script.startsWith('<script data-valdevra-hmr="1" nonce="abc&quot;def&lt;g&gt;">'));
  assert.equal(script.includes('</script><script>'), false);
  assert.ok(script.includes('\\u003c/script\\u003e'));
  assert.ok(script.includes('\\u0026'));
  assert.ok(script.includes('\\u2028'));
  assert.ok(script.includes('\\u2029'));
  assert.ok(script.includes('/^data:/i.test(href)'));
  assert.ok(script.includes('href.indexOf("#")'));

  // 3. injectLiveReloadHtml does not interpret $-replacement patterns inside bannerTitle/ssePath
  const dollarHtml = injectLiveReloadHtml('<html><body><p>hi</p></body></html>', {
    bannerTitle: 'Price $& $` $\' $$',
    ssePath: '/__hmr/$&',
  });
  assert.ok(dollarHtml.includes('Price $\\u0026 $` $\' $$'));
  assert.ok(dollarHtml.includes('/__hmr/$\\u0026'));
  assert.ok(dollarHtml.endsWith('</script>\n</body></html>'));
  assert.equal(dollarHtml.includes('</body></body>'), false);
});

test('@valdevra/core Phase 79: island prop serialization errors, marker-missing diagnostics, tree inspector/a11y parity & hint hardening (ADR-074)', async () => {
  const {
    ValdevraViewError,
    Portal,
    Suspense,
    renderViewToString,
  } = await import('./view.ts');
  const {
    auditRenderTreeA11y,
    dedupeRenderResources,
  } = await import('../../../src/valdevra/viewInterop.ts');

  // 1. wrapIslandHtml throws ValdevraViewError(STATE_SERIALIZATION_ERROR) on cyclic / BigInt props
  const CyclicIsland = defineComponent(() => h('span', null, 'island'), {
    name: 'CyclicIsland',
    island: true,
  });
  const cyclic: Record<string, unknown> = { ok: true };
  cyclic.self = cyclic;
  assert.throws(
    () => renderViewToString(h(CyclicIsland, { data: cyclic } as any)),
    (err: unknown) => err instanceof ValdevraViewError && err.code === 'STATE_SERIALIZATION_ERROR' && /CyclicIsland/.test(err.message)
  );
  assert.throws(
    () => renderViewToString(h(CyclicIsland, { count: 10n } as any)),
    (err: unknown) => err instanceof ValdevraViewError && err.code === 'STATE_SERIALIZATION_ERROR'
  );
  const safeIsland = renderViewToString(h(CyclicIsland, { text: 'a<b\u2028c\u2029d' } as any));
  assert.ok(!safeIsland.html.includes('\u2028'));
  assert.ok(!safeIsland.html.includes('\u2029'));
  assert.ok(safeIsland.html.includes('\\u003c'));

  // 2. hydrateView emits marker-missing mismatch for unclosed vwf-d, vwf-for, and vwf-eb comment markers
  interface MiniNode {
    nodeType: number;
    tagName: string;
    data: string;
    textContent: string;
    parentNode: MiniNode | null;
    childNodes: MiniNode[];
    attributes: Map<string, string>;
    appendChild(n: MiniNode): MiniNode;
    insertBefore(n: MiniNode, ref: MiniNode | null): MiniNode;
    removeChild(n: MiniNode): MiniNode;
    getAttribute(k: string): string | null;
    setAttribute(k: string, v: string): void;
    removeAttribute(k: string): void;
  }
  const mkNode = (nodeType: number, tagName: string, data = ''): MiniNode => {
    const n: MiniNode = {
      nodeType,
      tagName,
      data,
      textContent: data,
      parentNode: null,
      childNodes: [],
      attributes: new Map(),
      appendChild(c) {
        if (c.parentNode) c.parentNode.removeChild(c);
        c.parentNode = n;
        n.childNodes.push(c);
        return c;
      },
      insertBefore(c, ref) {
        if (c.parentNode) c.parentNode.removeChild(c);
        c.parentNode = n;
        if (!ref) {
          n.childNodes.push(c);
        } else {
          const i = n.childNodes.indexOf(ref);
          if (i >= 0) n.childNodes.splice(i, 0, c);
          else n.childNodes.push(c);
        }
        return c;
      },
      removeChild(c) {
        const i = n.childNodes.indexOf(c);
        if (i >= 0) n.childNodes.splice(i, 1);
        c.parentNode = null;
        return c;
      },
      getAttribute(k) {
        return n.attributes.get(k) ?? null;
      },
      setAttribute(k, v) {
        n.attributes.set(k, v);
      },
      removeAttribute(k) {
        n.attributes.delete(k);
      },
    };
    return n;
  };
  const host = {
    createElement: (tag: string) => mkNode(1, tag.toUpperCase()),
    createElementNS: (_ns: string, tag: string) => mkNode(1, tag.toUpperCase()),
    createTextNode: (text: string) => mkNode(3, '#text', text),
    createComment: (data: string) => mkNode(8, '#comment', data),
    insertNode: (p: MiniNode, n: MiniNode, ref: MiniNode | null) => p.insertBefore(n, ref),
    removeNode: (n: MiniNode, p?: MiniNode | null) => (p ?? n.parentNode)?.removeChild(n),
    setAttribute: (el: MiniNode, k: string, v: string) => el.setAttribute(k, v),
    removeAttribute: (el: MiniNode, k: string) => el.removeAttribute(k),
    setText: (n: MiniNode, v: string) => {
      n.data = v;
      n.textContent = v;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  for (const [marker, view] of [
    ['vwf-d', () => 'hi'],
    ['vwf-for', h(For, { each: ['a'], keyFn: (x: unknown) => String(x), children: (x: unknown) => h('span', null, String(x)) })],
    ['vwf-eb', h(ErrorBoundary, { fallback: 'err', children: h('span', null, 'ok') })],
  ] as const) {
    const root = mkNode(1, 'DIV');
    root.appendChild(mkNode(8, '#comment', marker));
    const mismatches: Array<{ reason: string; expected?: string }> = [];
    const handle = hydrateView(root as any, view, {
      host: host as any,
      onMismatch: (info) => mismatches.push({ reason: info.reason, expected: info.expected }),
    });
    assert.ok(
      mismatches.some((m) => m.reason === 'marker-missing' && m.expected === `<!--/${marker}-->`),
      `expected marker-missing mismatch for unclosed ${marker}`
    );
    handle.unmount();
  }

  // 3. inspectRenderTree recognizes direct Fragment, For, Portal, ErrorBoundary, and Suspense
  const tree = h(
    Fragment,
    null,
    h(For, {
      each: ['x'],
      fallback: h('img', { src: '/empty.png' }),
      children: (x: unknown) => h('li', null, String(x)),
    }),
    h(Portal, { target: null, children: h('div', null, 'p') }),
    h(ErrorBoundary, { fallback: h('img', { src: '/err.png' }), children: h('span', null, 'ok') }),
    h(Suspense, { fallback: h('img', { src: '/wait.png' }), children: h('span', null, 'done') })
  );
  const inspected = inspectRenderTree(tree);
  assert.equal(inspected.forRegionCount, 1);
  assert.equal(inspected.portalCount, 1);
  assert.ok(inspected.components.includes('ErrorBoundary'));
  assert.ok(inspected.components.includes('Suspense'));
  assert.equal(inspected.warnings.filter((w) => w.includes('missing an alt attribute')).length, 3);

  // 4. auditRenderTreeA11y traverses For, Portal, ErrorBoundary fallback, and Suspense fallback
  const a11yReport = auditRenderTreeA11y(
    h(
      Fragment,
      null,
      h(For, {
        each: ['a'],
        fallback: h('img', { src: '/fb.png' }),
        children: () => h('button', null),
      }),
      h(Portal, { target: null, children: h('a', { href: '/x' }) }),
      h(ErrorBoundary, { fallback: h('img', { src: '/eb.png' }), children: h('span', null, 'ok') }),
      h(Suspense, { fallback: h('img', { src: '/sp.png' }), children: h('span', null, 'ok') })
    )
  );
  assert.equal(a11yReport.passed, false);
  const codes = a11yReport.issues.map((i) => i.code);
  assert.equal(codes.filter((c) => c === 'IMG_MISSING_ALT').length, 3);
  assert.ok(codes.includes('BUTTON_MISSING_NAME'));
  assert.ok(codes.includes('LINK_MISSING_NAME'));

  // 5. dedupeRenderResources blocks protocol-relative // and data:image/svg+xml while keeping safe hints
  const safeHints = dedupeRenderResources([
    { rel: 'preload', href: '//evil.example/a.js', as: 'script' },
    { rel: 'preload', href: 'data:image/svg+xml,<svg onload=alert(1)>', as: 'image' },
    { rel: 'preload', href: 'data:image/png;base64,iVBOR', as: 'image' },
    { rel: 'stylesheet', href: '/assets/app.css' },
  ]);
  assert.deepEqual(
    safeHints.map((hItem) => hItem.href),
    ['data:image/png;base64,iVBOR', '/assets/app.css']
  );
});

test('@valdevra/core Phase 80: ADR-076 styles, asset manifest & SEO hardening', () => {
  // 1. defineDesignTokens rejects CSS injection delimiters in token values, theme overrides & fallback
  assert.throws(
    () => defineDesignTokens({ tokens: { accent: '#fff; background: red' } }),
    /Unsafe CSS value/i
  );
  assert.throws(
    () => defineDesignTokens({ tokens: { accent: '#fff' }, themes: { dark: { accent: 'red } body{display:none' } } }),
    /Unsafe CSS value/i
  );
  const safeTokens = defineDesignTokens({
    tokens: { accent: '#4f46e5' },
    themes: { 'hi"there\\x': { accent: '#818cf8' } },
  });
  assert.throws(() => safeTokens.varRef('accent', '#000; }'), /Unsafe CSS value/i);
  assert.ok(safeTokens.css.includes('[data-theme="hi\\"there\\\\x"]'));

  // 2. renderFontFaceCss blocks unsafe schemes & strips delimiter breakout while keeping safe font sources
  const blockedFonts = renderFontFaceCss([
    {
      family: 'BadFont',
      sources: [
        { url: 'javascript:alert(1)', format: 'woff2' },
        { url: 'data:text/html,<script>alert(1)</script>', format: 'woff2' },
      ],
    },
  ]);
  assert.equal(blockedFonts, '');

  const hardenedFont = renderFontFaceCss([
    {
      family: 'Safe"\\Sans\n',
      sources: [
        { url: 'javascript:alert(1)', format: 'woff2' },
        { url: 'data:font/woff2;base64,AAAA', format: 'woff2' },
        { url: '/fonts/safe.woff2', format: 'woff2' },
      ],
      weight: '400; color: red',
      style: 'normal\n}' as 'normal',
      display: 'swap</style>' as 'swap',
      unicodeRange: 'U+000-5FF; }',
    },
  ]);
  assert.equal(hardenedFont.includes('javascript:'), false);
  assert.equal(hardenedFont.includes('</style>'), false);
  assert.ok(hardenedFont.includes('font-family: "Safe\\"\\\\Sans";'));
  assert.ok(hardenedFont.includes('url("data:font/woff2;base64,AAAA")'));
  assert.ok(hardenedFont.includes('url("/fonts/safe.woff2")'));
  assert.ok(hardenedFont.includes('font-weight: 400 color: red;'));
  assert.ok(hardenedFont.includes('font-style: normal;'));

  // 3. renderResponsivePicture blocks unsafe image URL schemes
  for (const badSrc of [
    'javascript:alert(1)',
    'vbscript:msgbox(1)',
    'data:image/svg+xml,<svg onload=alert(1)>',
    '//evil.example/a.png',
  ]) {
    assert.throws(
      () => renderResponsivePicture({ src: badSrc, alt: 'bad', widths: [400] }),
      /Unsafe image URL/i
    );
  }

  // 4. buildAssetManifest allows double-dot filenames while blocking traversal, backslashes & encoded traversal
  const doubleDotManifest = buildAssetManifest([{ path: 'images/hero..v2.png', content: 'png-bytes' }]);
  assert.ok(doubleDotManifest.entries['images/hero..v2.png']);
  for (const badPath of ['../secret.txt', 'a/../b.css', 'a\\..\\b.css', '%2e%2e/secret.txt', 'ok%00.css', '%E0%A4%A.css']) {
    assert.throws(() => buildAssetManifest([{ path: badPath, content: 'x' }]), /traversal/i);
  }

  // 5. mergePageMetadata treats $-patterns in titles literally
  const dollarMeta = mergePageMetadata(
    { titleTemplate: '%s | Valdevra' },
    { title: 'Save $& and $` now' }
  );
  assert.equal(dollarMeta.title, 'Save $& and $` now | Valdevra');

  // 6. buildJsonLdScript & renderSeoHeadTags guard unserializable payloads and emit CSP nonce
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  assert.throws(() => buildJsonLdScript(cyclic), TypeError);
  assert.throws(() => buildJsonLdScript(undefined as unknown as Record<string, unknown>), TypeError);
  const nonceJsonLd = buildJsonLdScript({ '@type': 'WebPage' }, { nonce: 'n"1' });
  assert.ok(nonceJsonLd.includes('nonce="n&quot;1"'));
  const nonceHead = renderSeoHeadTags(
    { title: 'Nonce Page', jsonLd: [{ '@type': 'WebPage' }] },
    { nonce: 'abc-123' }
  );
  assert.ok(nonceHead.includes('<script type="application/ld+json" nonce="abc-123">'));

  // 7. generateSitemapXml & generateRobotsTxt omit non-finite priority/crawlDelay
  const sitemapXml = generateSitemapXml([
    { loc: 'https://valdevra.dev/a', priority: Number.NaN },
    { loc: 'https://valdevra.dev/b', priority: Number.POSITIVE_INFINITY },
    { loc: 'https://valdevra.dev/c', priority: 0.7 },
  ]);
  assert.equal(sitemapXml.includes('NaN'), false);
  assert.equal(sitemapXml.includes('Infinity'), false);
  assert.ok(sitemapXml.includes('<priority>0.7</priority>'));

  const robotsTxt = generateRobotsTxt({
    rules: [
      { userAgent: '*', crawlDelay: Number.POSITIVE_INFINITY },
      { userAgent: 'Bot', crawlDelay: Number.NaN },
      { userAgent: 'GoodBot', crawlDelay: 2.9 },
    ],
  });
  assert.equal(robotsTxt.includes('Infinity'), false);
  assert.equal(robotsTxt.includes('NaN'), false);
  assert.ok(robotsTxt.includes('Crawl-delay: 2'));

  // 8. normalizeCanonicalUrl does not treat protocol-relative URLs as root-relative paths
  assert.equal(
    normalizeCanonicalUrl('//evil.example/docs/?utm_source=x#top'),
    'https://evil.example/docs/'
  );
  assert.equal(
    normalizeCanonicalUrl('/docs/?utm_source=x#top', { trailingSlash: 'strip' }),
    '/docs'
  );

  // 9. renderSeoHeadTags blocks URLs containing control characters
  const ctrlHead = renderSeoHeadTags({
    canonical: 'https://valdevra.dev/ok\nfoo',
    openGraph: { image: '/img/ok\u0000.png' },
  });
  assert.equal(ctrlHead.includes('rel="canonical"'), false);
  assert.equal(ctrlHead.includes('og:image'), false);
});

test('@valdevra/core Phase 81: ADR-077 viewInterop & i18n hardening', async () => {
  const { createRenderer, auditRenderTreeA11y, defineCustomElement: defineCE } = await import('./view.ts');

  // 1. defineCustomElement calls parseAttribute once per attributeChangedCallback on uninitialized signal
  const parseCalls: Array<{ name: string; val: string | null }> = [];
  const regMap = new Map<string, CustomElementConstructor>();
  class MockBaseEl {
    attrs = new Map<string, string>();
    getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  }
  const ceReg = defineCE('vwf-phase81-ce', (props: { count?: number }) => h('span', null, String(props.count ?? 0)), {
    observedAttributes: ['count'],
    shadow: false,
    registry: { get: (n) => regMap.get(n), define: (n, c) => { regMap.set(n, c); } },
    baseClass: MockBaseEl as unknown as new (...args: unknown[]) => HTMLElement,
    parseAttribute: (name, val) => {
      parseCalls.push({ name, val });
      return Number(val ?? 0);
    },
  });
  assert.equal(ceReg.registered, true);
  const inst = new (ceReg.elementClass as unknown as new () => {
    attributeChangedCallback(n: string, o: string | null, v: string | null): void;
  })();
  inst.attributeChangedCallback('count', null, '7');
  assert.deepEqual(parseCalls, [{ name: 'count', val: '7' }]);

  // 2. createRenderer records SSR errors, runs both mismatch handlers, and disposes scheduler on unmount throw
  const scheduler = createRenderScheduler();
  const renderer = createRenderer({ scheduler });
  assert.throws(
    () => renderer.renderToString(() => { throw new Error('ssr-boom'); }),
    /ssr-boom/
  );
  assert.throws(
    () =>
      renderer.renderPage({
        title: 'Fail',
        body: () => { throw new Error('page-boom'); },
      }),
    /page-boom/
  );
  const diag = renderer.getDiagnostics();
  assert.equal(diag.errors, 2);

  let parentMismatchCalled = false;
  const mismatchRenderer = createRenderer({
    onMismatch: () => { parentMismatchCalled = true; },
  });
  const mkNode = (nodeType: number, nodeName: string, val = ''): any => {
    const node: any = {
      nodeType,
      nodeName,
      tagName: nodeType === 1 ? nodeName : undefined,
      nodeValue: nodeType === 3 || nodeType === 8 ? val : null,
      textContent: nodeType === 3 ? val : '',
      parentNode: null,
      childNodes: [] as any[],
      attributes: new Map<string, string>(),
      get firstChild() { return node.childNodes[0] ?? null; },
      get nextSibling() {
        if (!node.parentNode) return null;
        const idx = node.parentNode.childNodes.indexOf(node);
        return idx >= 0 ? (node.parentNode.childNodes[idx + 1] ?? null) : null;
      },
      appendChild(c: any) { c.parentNode = node; node.childNodes.push(c); return c; },
      insertBefore(c: any, ref: any) {
        c.parentNode = node;
        const idx = ref ? node.childNodes.indexOf(ref) : -1;
        if (idx >= 0) node.childNodes.splice(idx, 0, c);
        else node.childNodes.push(c);
        return c;
      },
      removeChild(c: any) {
        const idx = node.childNodes.indexOf(c);
        if (idx >= 0) node.childNodes.splice(idx, 1);
        c.parentNode = null;
        return c;
      },
      setAttribute(k: string, v: string) { node.attributes.set(k, v); },
      getAttribute(k: string) { return node.attributes.get(k) ?? null; },
      removeAttribute(k: string) { node.attributes.delete(k); },
      addEventListener() {},
      removeEventListener() {},
    };
    return node;
  };
  const mockHost: any = {
    createElement: (tag: string) => mkNode(1, tag.toUpperCase()),
    createElementNS: (_ns: string, tag: string) => mkNode(1, tag.toUpperCase()),
    createTextNode: (t: string) => mkNode(3, '#text', t),
    createComment: (t: string) => mkNode(8, '#comment', t),
    insertNode: (p: any, c: any, ref: any) => p.insertBefore(c, ref ?? null),
    removeNode: (n: any, p?: any) => (n.parentNode ?? p)?.removeChild(n),
    setText: (n: any, t: string) => { n.nodeValue = t; n.textContent = t; },
    setAttribute: (el: any, k: string, v: string) => el.setAttribute(k, v),
    removeAttribute: (el: any, k: string) => el.removeAttribute(k),
    addEventListener: () => () => {},
    getFirstChild: (n: any) => n.firstChild,
    getNextSibling: (n: any) => n.nextSibling,
    getParent: (n: any) => n.parentNode,
    getAttribute: (n: any, k: string) => n.getAttribute(k),
    isElement: (n: any) => n?.nodeType === 1,
    isText: (n: any) => n?.nodeType === 3,
    isComment: (n: any) => n?.nodeType === 8,
  };
  const hydrateContainer = mkNode(1, 'DIV');
  hydrateContainer.appendChild(mkNode(1, 'P'));
  assert.throws(
    () =>
      mismatchRenderer.hydrate(hydrateContainer, h('span', null, 'ok'), {
        host: mockHost,
        onMismatch: () => { throw new Error('override-boom'); },
      }),
    /override-boom/
  );
  assert.equal(parentMismatchCalled, true);

  let secondUnmounted = false;
  const throwContainer: any = mkNode(1, 'DIV');
  Object.defineProperty(throwContainer, 'textContent', {
    get: () => '',
    set: () => { throw new Error('unmount-boom'); },
  });
  const disposingRenderer = createRenderer({ host: mockHost });
  const { onCleanup } = await import('./view.ts');
  const SecondOk = () => {
    onCleanup(() => { secondUnmounted = true; });
    return h('span', null, 'ok');
  };
  disposingRenderer.mount(throwContainer, h('span', null, 'throw'), { clearContainer: false });
  disposingRenderer.mount(mkNode(1, 'DIV'), h(SecondOk, null));
  assert.throws(() => disposingRenderer.dispose(), /unmount-boom/);
  assert.equal(secondUnmounted, true);
  assert.equal(disposingRenderer.getStats().activeMounts, 0);
  assert.equal(disposingRenderer.getStats().disposed, true);
  renderer.dispose();
  mismatchRenderer.dispose();
  scheduler.dispose();

  // 3. auditRenderTreeA11y / extractStaticAccessibleText traverses For, Portal, ErrorBoundary & Suspense
  const a11yOk = auditRenderTreeA11y(
    h(
      Fragment,
      null,
      h('button', null, h(Suspense, { fallback: 'Loading', children: h('span', null, 'Save') })),
      h('button', null, h(ErrorBoundary, { fallback: 'Retry', children: h('span', null, 'Run') })),
      h('a', { href: '/docs' }, h(For, { each: ['Docs'], children: (x: unknown) => h('span', null, String(x)) })),
      h('a', { href: '/modal' }, h(Portal, { target: null, children: h('span', null, 'Open') }))
    )
  );
  assert.equal(a11yOk.passed, true);
  assert.deepEqual(a11yOk.issues, []);

  // 4. stripLocalePrefix handles ?query, #hash, and trailing slash inside query params
  assert.deepEqual(stripLocalePrefix('/ar?plan=pro', ['en', 'ar']), { locale: 'ar', path: '/?plan=pro' });
  assert.deepEqual(stripLocalePrefix('/ar#faq', ['en', 'ar']), { locale: 'ar', path: '/#faq' });
  assert.deepEqual(stripLocalePrefix('/en/docs/?next=/', ['en']), { locale: 'en', path: '/docs?next=/' });

  // 5. serializeLocaleCookie rejects ASCII control characters
  assert.throws(() => serializeLocaleCookie('en', { path: '/ok\tbad' }));
  assert.throws(() => serializeLocaleCookie('en', { path: '/ok\x1fbad' }));

  // 6. createI18n: '' / boolean count does not trigger zero plural; missingLookupCount is monotonic; loadLocale skips unsafe keys
  const i18n = createI18n({
    defaultLocale: 'en',
    messages: {
      en: {
        items: { zero: 'Zero', one: 'One', other: '{{count}} items' },
      },
    },
  });
  assert.equal(i18n.t('items', { count: '' as unknown as number }), 'One');
  assert.equal(i18n.t('items', { count: false as unknown as number }), 'One');
  assert.equal(i18n.t('items', { count: 0 }), 'Zero');

  for (let i = 0; i < 60; i++) {
    i18n.t(`missing.key.${i}`);
  }
  const report = i18n.validateCatalogCompleteness();
  assert.equal(report.missingLookupCount, 60);
  assert.equal(report.recentMissingLookups.length, 50);

  let unsafeLoaderRan = false;
  await i18n.loadLocale('__proto__', async () => {
    unsafeLoaderRan = true;
    return { x: 'bad' };
  });
  assert.equal(unsafeLoaderRan, false);
});

test('@valdevra/core Phase 82: ADR-078 form draft exclusion, syncOwnedErrors remap & destroy cleanup', async () => {
  const { createForm: mkForm, createMemoryFormDraftStorage } = await import('./form.ts');

  // 1. saveDraft() truly strips excluded fields (incl. nested secrets) from persisted JSON
  const storage = createMemoryFormDraftStorage();
  const f = mkForm({
    initialValues: { email: 'ada@valdevra.dev', password: 'initial-password', secrets: { token: 't0' } },
    persistDraft: { key: 'phase82-draft', storage, exclude: ['password', 'secrets.token'], debounceMs: 500 },
  });
  f.setValue('email', 'grace@valdevra.dev');
  f.setValue('password', 'super-secret');
  f.setValue('secrets.token', 'live-secret');
  assert.equal(f.saveDraft(), true);
  const rawSaved = storage.getItem('phase82-draft')!;
  assert.equal(rawSaved.includes('super-secret'), false);
  assert.equal(rawSaved.includes('live-secret'), false);
  assert.equal(rawSaved.includes('grace@valdevra.dev'), true);
  f.destroy();

  // 2. restoreDraft() ignores tampered excluded fields and preserves baseline / absent keys
  storage.setItem(
    'phase82-draft',
    JSON.stringify({
      version: 1,
      values: { email: 'restored@valdevra.dev', password: 'injected-password', secrets: { token: 'injected-tok' } },
    })
  );
  const f2 = mkForm({
    initialValues: { email: '', password: 'baseline-password', secrets: {} as { token?: string } },
    persistDraft: { key: 'phase82-draft', storage, exclude: ['password', 'secrets.token'], debounceMs: 500 },
  });
  assert.equal(f2.getValue('email'), 'restored@valdevra.dev');
  assert.equal(f2.getValue('password'), 'baseline-password');
  assert.equal(f2.getValue('secrets.token'), undefined);
  f2.destroy();

  // 3. saveDraft() returns false instead of throwing when storage.setItem fails (e.g. QuotaExceededError)
  const quotaForm = mkForm({
    initialValues: { note: 'hi' },
    persistDraft: {
      key: 'quota-draft',
      storage: {
        getItem: () => null,
        setItem: () => { throw new Error('QuotaExceededError'); },
        removeItem: () => {},
      },
      debounceMs: 500,
    },
  });
  assert.equal(quotaForm.saveDraft(), false);
  quotaForm.destroy();

  // 4. subscribe() & bind() watchers are cleaned up on destroy()
  let subCalls = 0;
  let domSyncCalls = 0;
  const subForm = mkForm({ initialValues: { title: 'a' } });
  subForm.subscribe(() => { subCalls += 1; });
  subForm.register('title').bind({
    type: 'text',
    value: 'a',
    setAttribute: () => { domSyncCalls += 1; },
    removeAttribute: () => {},
  });
  const beforeSub = subCalls;
  const beforeDom = domSyncCalls;
  subForm.destroy();
  subForm.setValue('title', 'b');
  assert.equal(subCalls, beforeSub);
  assert.equal(domSyncCalls, beforeDom);

  // 5. fieldArray.insert() handles non-finite index safely (appends) & remapArrayPathState remaps syncOwnedErrors
  const arrForm = mkForm({
    initialValues: { items: ['alpha', 'beta'] },
    validateOn: 'submit',
    validate: (vals) => (vals.items[0] === 'alpha' ? { 'items[0]': 'first-bad' } : undefined),
  });
  await arrForm.validateAll();
  assert.equal(arrForm.getError('items[0]'), 'first-bad');
  const arr = arrForm.fieldArray<string>('items');
  arr.prepend('zero');
  // Error moved from items[0] -> items[1] and remains managed by syncOwnedErrors
  assert.equal(arrForm.getError('items[1]'), 'first-bad');
  // Explicit sync validation clears stale remapped sync error on items[1]
  arrForm.setValue('items[1]', 'fixed', { validate: true });
  assert.equal(arrForm.getError('items[1]'), undefined);
  arr.insert(Number.NaN, 'tail');
  assert.deepEqual(arrForm.getValue('items'), ['zero', 'fixed', 'beta', 'tail']);
  arrForm.destroy();
});

test('@valdevra/core Phase 83: ADR-079 signals cleanup safety & store/cache stale-flight fencing', async () => {
  const {
    effectScope: mkScope,
    onScopeDispose: mkOnScopeDispose,
    signal: mkSignal,
    watch: mkWatch,
    watchEffect: mkWatchEffect,
  } = await import('./signals.ts');
  const {
    createStore: mkStore,
    createQueryClient: mkQueryClient,
    createScopedStateManager: mkScopedState,
    createTagCache: mkTagCache,
    createDistributedCache: mkDistCache,
    createTieredCache: mkTieredCache,
    createRequestCache: mkReqCache,
    createCacheRegistry: mkCacheRegistry,
  } = await import('./store.ts');
  const { createMemoryCacheAdapter: mkMemAdapter } = await import('./adapters.ts');

  const deferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
      resolve = res;
    });
    return { promise, resolve };
  };

  // 1. effectScope.stop() runs all remaining cleanups and clears effects even if one throws
  const scopeLog: string[] = [];
  const sc = mkScope();
  const s = mkSignal(0);
  let effRuns = 0;
  sc.run(() => {
    effect(() => {
      s.get();
      effRuns += 1;
    });
    mkOnScopeDispose(() => {
      scopeLog.push('first');
    });
    mkOnScopeDispose(() => {
      scopeLog.push('boom');
      throw new Error('cleanup-boom');
    });
    mkOnScopeDispose(() => {
      scopeLog.push('last');
    });
  });
  assert.throws(() => sc.stop(), /cleanup-boom/);
  assert.deepEqual(scopeLog, ['last', 'boom', 'first']);
  const runsAfterStop = effRuns;
  s.set(1);
  assert.equal(effRuns, runsAfterStop);

  // 2. watch() & watchEffect() still stop underlying effect when user cleanup throws, and remain idempotent
  const wSrc = mkSignal(1);
  let wCalls = 0;
  const stopW = mkWatch(wSrc, (_next, _prev, onCleanup) => {
    wCalls += 1;
    onCleanup(() => {
      throw new Error('watch-cleanup-boom');
    });
  }, { immediate: true });
  assert.throws(() => stopW(), /watch-cleanup-boom/);
  const wAfterStop = wCalls;
  wSrc.set(2);
  assert.equal(wCalls, wAfterStop);
  assert.doesNotThrow(() => stopW());

  const weSrc = mkSignal(1);
  let weCalls = 0;
  const stopWe = mkWatchEffect((onCleanup) => {
    weSrc.get();
    weCalls += 1;
    onCleanup(() => {
      throw new Error('we-cleanup-boom');
    });
  });
  assert.throws(() => stopWe(), /we-cleanup-boom/);
  const weAfterStop = weCalls;
  weSrc.set(2);
  assert.equal(weCalls, weAfterStop);
  assert.doesNotThrow(() => stopWe());

  // 3. createStore().reset() tolerates throwing storage.removeItem()
  const st = mkStore({
    initialState: { count: 0 },
    persistKey: 'p83-store',
    storage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {
        throw new Error('SecurityError');
      },
    },
    actions: {
      inc: (state) => ({ count: state.count + 1 }),
    },
  });
  st.actions.inc();
  assert.equal(st.peek().count, 1);
  assert.doesNotThrow(() => st.reset());
  assert.equal(st.peek().count, 0);

  // 4. createScopedStateManager().set() ignores unsafe keys
  const scoped = mkScopedState();
  scoped.set('user', 'u1', '__proto__', { polluted: true });
  scoped.set('user', 'u1', 'constructor', { bad: true });
  scoped.set('user', 'u1', 'theme', 'dark');
  assert.equal(scoped.get('user', 'u1', '__proto__'), undefined);
  assert.equal(scoped.get('user', 'u1', 'constructor'), undefined);
  assert.equal(scoped.get('user', 'u1', 'theme'), 'dark');

  // 5. createQueryClient() fences stale in-flight fetch after invalidate()
  const qc = mkQueryClient();
  const qOld = deferred<string>();
  const oldFetch = qc.fetchQuery('user:1', () => qOld.promise);
  qc.invalidate('user:');
  const freshRes = await qc.fetchQuery('user:1', async () => 'fresh-user');
  assert.equal(freshRes.data, 'fresh-user');
  qOld.resolve('stale-user');
  await oldFetch;
  assert.equal(qc.peek('user:1'), 'fresh-user');

  // 6. createTagCache().set() fences older in-flight getOrSet()
  const tagCache = mkTagCache({ maxEntries: 10 });
  const tOld = deferred<string>();
  const tFlight = tagCache.getOrSet('item:1', () => tOld.promise);
  tagCache.set('item:1', 'manual-new');
  tOld.resolve('stale-old');
  await tFlight;
  assert.equal(tagCache.get('item:1').value, 'manual-new');

  // 7. createDistributedCache() fences stale in-flight getOrSet() across set/invalidateTag/invalidateNamespace/clear
  const dist = mkDistCache({ adapter: mkMemAdapter(), namespace: 'ns1' });
  const dOld1 = deferred<string>();
  const dFlight1 = dist.getOrSet('k1', () => dOld1.promise, { tags: ['prod'] });
  await dist.set('k1', 'manual-dist', { tags: ['prod'] });
  dOld1.resolve('stale-dist-1');
  await dFlight1;
  assert.equal((await dist.get('k1')).value, 'manual-dist');

  const dOld2 = deferred<string>();
  const dFlight2 = dist.getOrSet('k2', () => dOld2.promise, { tags: ['prod'] });
  await dist.invalidateTag('prod');
  dOld2.resolve('stale-dist-2');
  await dFlight2;
  assert.equal((await dist.get('k2')).hit, false);

  const dOld3 = deferred<string>();
  const dFlight3 = dist.getOrSet('k3', () => dOld3.promise, { namespace: 'ns2' });
  await dist.invalidateNamespace('ns2');
  dOld3.resolve('stale-dist-3');
  await dFlight3;
  assert.equal((await dist.get('k3', { namespace: 'ns2' })).hit, false);

  const dOld4 = deferred<string>();
  const dFlight4 = dist.getOrSet('k4', () => dOld4.promise);
  await dist.clear();
  dOld4.resolve('stale-dist-4');
  await dFlight4;
  assert.equal((await dist.get('k4')).hit, false);

  // 8. createTieredCache() fences stale in-flight getOrSet() across set/del/invalidateTag/clear
  const tiered = mkTieredCache({ l2: mkMemAdapter(), namespace: 'tier' });
  const rOld1 = deferred<string>();
  const rFlight1 = tiered.getOrSet('a', () => rOld1.promise, { tags: ['t1'] });
  await tiered.set('a', 'tier-new', { tags: ['t1'] });
  rOld1.resolve('tier-stale');
  await rFlight1;
  assert.equal((await tiered.get('a')).value, 'tier-new');

  const rOld2 = deferred<string>();
  const rFlight2 = tiered.getOrSet('b', () => rOld2.promise, { tags: ['t1'] });
  await tiered.invalidateTag('t1');
  rOld2.resolve('tier-stale-tag');
  await rFlight2;
  assert.equal((await tiered.get('b')).hit, false);

  // 9. createRequestCache() fences stale in-flight getOrCompute() across set/del/clear
  const reqCache = mkReqCache();
  const qReqOld = deferred<string>();
  const qReqFlight = reqCache.getOrCompute('rk', () => qReqOld.promise);
  reqCache.set('rk', 'req-manual');
  qReqOld.resolve('req-stale');
  await qReqFlight;
  assert.equal(reqCache.get('rk'), 'req-manual');

  const qReqOld2 = deferred<string>();
  const qReqFlight2 = reqCache.getOrCompute('rk2', () => qReqOld2.promise);
  reqCache.delete('rk2');
  qReqOld2.resolve('req-stale-2');
  await qReqFlight2;
  assert.equal(reqCache.get('rk2'), undefined);

  // 10. createCacheRegistry().closeAll() closes remaining caches when one throws
  let secondClosed = false;
  const reg = mkCacheRegistry();
  reg.register('first', {
    provider: 'mock-1',
    get: async () => null,
    set: async () => {},
    del: async () => false,
    has: async () => false,
    close: () => {
      throw new Error('close-boom');
    },
  });
  reg.register('second', {
    provider: 'mock-2',
    get: async () => null,
    set: async () => {},
    del: async () => false,
    has: async () => false,
    close: () => {
      secondClosed = true;
    },
  });
  await assert.rejects(() => reg.closeAll(), /close-boom/);
  assert.equal(secondClosed, true);
});

test('@valdevra/core Phase 84: ADR-080 DI disposeEpoch fencing, scope.clear() multi isolation & runtime guards', async () => {
  const { createContainer: mkContainer, createToken: mkToken, ValdevraDIError } = await import('./di.ts');
  const { createValdevraApp: mkApp, VwfLifecycleError } = await import('./runtime.ts');

  // 1. Async singleton resolving after dispose({ keepAlive: true }) is disposed and rejected with CONTAINER_DISPOSED
  const svcTok = mkToken<{ disposed: boolean; id: number }>('async-svc');
  let resolveSlow!: (v: { disposed: boolean; id: number }) => void;
  let seq = 0;
  const staleInstance = { disposed: false, id: 0 };
  const c = mkContainer();
  c.registerAsync(svcTok, () => {
    seq += 1;
    if (seq === 1) {
      return new Promise<{ disposed: boolean; id: number }>((res) => {
        resolveSlow = res;
      });
    }
    return Promise.resolve({ disposed: false, id: seq });
  });
  const pending = c.resolveAsync(svcTok);
  await c.dispose({ keepAlive: true });
  resolveSlow(staleInstance);
  await assert.rejects(
    () => pending,
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CONTAINER_DISPOSED'
  );
  // Stale instance was not cached; next resolution produces a fresh instance
  const fresh = await c.resolveAsync(svcTok);
  assert.equal(fresh.id, 2);
  await c.dispose();

  // 2. scope.clear() isolates multi-registered scoped instances via fresh Map identity
  const multiTok = mkToken<{ n: number }>('multi-scoped');
  let multiSeq = 0;
  const mc = mkContainer();
  mc.register(multiTok, () => ({ n: ++multiSeq }), { lifetime: 'scoped', multi: true });
  const sc = mc.createScope();
  const firstBatch = sc.resolveAll(multiTok);
  assert.equal(firstBatch[0].n, 1);
  sc.clear();
  const secondBatch = sc.resolveAll(multiTok);
  assert.equal(secondBatch[0].n, 2);
  await sc.dispose();
  await mc.dispose();

  // 3. registerHealthCheck() rejects unsafe prototype keys
  const app = mkApp({ config: { appName: 'phase84-guards' } });
  for (const badName of ['__proto__', 'constructor', 'prototype']) {
    assert.throws(
      () => app.registerHealthCheck(badName, () => true),
      (err: unknown) => err instanceof VwfLifecycleError && err.code === 'INVALID_HEALTH_CHECK'
    );
  }

  // 4. createRequestScopeMiddleware() sanitizes CRLF/oversized x-request-id headers
  const mw = app.createRequestScopeMiddleware();
  const runMw = async (rawId: string) => {
    const ctx = {
      req: { method: 'GET', path: '/', headers: { 'x-request-id': rawId }, query: {}, body: undefined },
      res: { status: 200, headers: {} as Record<string, string>, body: undefined },
      state: {} as Record<string, unknown>,
    };
    await mw.handler(ctx as never, async () => {});
    return ctx.res.headers['x-request-id'];
  };
  const safeEcho = await runMw('req-valid-123');
  assert.equal(safeEcho, 'req-valid-123');
  const crlfOut = await runMw('evil\r\nX-Injected: 1');
  assert.equal(crlfOut.includes('\r'), false);
  assert.equal(crlfOut.includes('\n'), false);
  assert.notEqual(crlfOut, 'evil\r\nX-Injected: 1');
  const longOut = await runMw('a'.repeat(200));
  assert.ok(longOut.length < 128);
  await app.stop();

  // 5. stop() does not invoke onDestroy() twice on rolled-back modules or at all on uninitialized modules
  const destroyCounts = { a: 0, b: 0, c: 0 };
  const partialApp = mkApp({ config: { appName: 'phase84-partial' } });
  partialApp.registerModule({
    id: 'mod-a',
    version: '1.0.0',
    onInit: () => {},
    onDestroy: () => { destroyCounts.a += 1; },
  });
  partialApp.registerModule({
    id: 'mod-b',
    version: '1.0.0',
    dependencies: ['mod-a'],
    onInit: () => { throw new Error('boom-b'); },
    onDestroy: () => { destroyCounts.b += 1; },
  });
  partialApp.registerModule({
    id: 'mod-c',
    version: '1.0.0',
    dependencies: ['mod-b'],
    onInit: () => {},
    onDestroy: () => { destroyCounts.c += 1; },
  });
  await assert.rejects(() => partialApp.start(), /boom-b/);
  await partialApp.stop();
  assert.deepEqual(destroyCounts, { a: 1, b: 1, c: 0 });
});

test('@valdevra/core Phase 85: ADR-081 validator edge-case hardening', async () => {
  const { v: val } = await import('./validator.ts');

  // 1. ObjectSchema strict() rejects inherited prototype keys like toString
  const strictObj = val.object({ name: val.string() }).strict();
  const inheritedRes = strictObj.safeParse({ name: 'Ada', toString: 'evil' });
  assert.equal(inheritedRes.success, false);
  if (!inheritedRes.success) {
    assert.equal(inheritedRes.errors[0].code, 'unrecognized_key');
  }
  const inheritedAsyncRes = await strictObj.safeParseAsync({ name: 'Ada', toString: 'evil' });
  assert.equal(inheritedAsyncRes.success, false);

  // 2. DateSchema custom min/max messages are preserved
  const dateSchema = val.date()
    .min(new Date('2025-01-01T00:00:00Z'), 'too-early')
    .max(new Date('2026-01-01T00:00:00Z'), 'too-late');
  const early = dateSchema.safeParse('2024-06-01T00:00:00Z');
  assert.equal(early.success, false);
  if (!early.success) assert.equal(early.errors[0].message, 'too-early');
  const late = dateSchema.safeParse('2027-06-01T00:00:00Z');
  assert.equal(late.success, false);
  if (!late.success) assert.equal(late.errors[0].message, 'too-late');

  // 3. NumberSchema.positive() accepts floats and does not emit minimum: 1
  const posNum = val.number().positive();
  assert.equal(posNum.safeParse(0.5).success, true);
  assert.equal(posNum.toJsonSchema().minimum, undefined);

  // 4. IntersectionSchema preserves matching Date instances instead of spreading into {}
  const dateInter = val.intersection(
    val.date().min(new Date('2025-01-01T00:00:00Z')),
    val.date().max(new Date('2026-01-01T00:00:00Z'))
  );
  const dateInterRes = dateInter.safeParse('2025-06-15T12:00:00Z');
  assert.equal(dateInterRes.success, true);
  if (dateInterRes.success) {
    assert.ok(dateInterRes.data instanceof Date);
    assert.equal(dateInterRes.data.toISOString(), '2025-06-15T12:00:00.000Z');
  }
});

test('@valdevra/core Phase 86: ADR-082 adapters & config hardening', async () => {
  const { adaptSqlPool, adaptRedisLikeCache, authenticateWithProvider } = await import('./adapters.ts');

  // 1. adaptSqlPool releases client when BEGIN throws without issuing ROLLBACK
  const sqlCalls: string[] = [];
  let released = 0;
  const failingBeginPool = {
    query: async () => ({ rows: [], rowCount: 0 }),
    connect: async () => ({
      query: async (sql: string) => {
        sqlCalls.push(sql);
        if (sql === 'BEGIN') throw new Error('begin-boom');
        return { rows: [], rowCount: 0 };
      },
      release: async () => {
        released += 1;
      },
    }),
  };
  const db = adaptSqlPool(failingBeginPool, 'postgres');
  await assert.rejects(() => db.transaction(async () => 'ok'), /begin-boom/);
  assert.deepEqual(sqlCalls, ['BEGIN']);
  assert.equal(released, 1);

  // 2. authenticateWithProvider matches Bearer case-insensitively and rejects empty tokens
  let verifyCalls = 0;
  const mw = authenticateWithProvider({
    name: 'test-idp',
    verifyToken: async (tok) => {
      verifyCalls += 1;
      return tok === 'valid-123' ? { id: 'u1' } : null;
    },
  });
  const emptyCtx: any = { req: { headers: { authorization: 'Bearer    ' } }, res: { status: 200 }, state: {} };
  await mw.handler(emptyCtx, async () => { emptyCtx.nextCalled = true; });
  assert.equal(emptyCtx.res.status, 401);
  assert.equal(verifyCalls, 0);
  assert.equal(emptyCtx.nextCalled, undefined);

  const lowerCtx: any = { req: { headers: { authorization: 'bearer valid-123' } }, res: { status: 200 }, state: {} };
  await mw.handler(lowerCtx, async () => { lowerCtx.nextCalled = true; });
  assert.equal(lowerCtx.res.status, 200);
  assert.equal(verifyCalls, 1);
  assert.deepEqual(lowerCtx.state.user, { id: 'u1' });
  assert.equal(lowerCtx.nextCalled, true);

  // 3. adaptRedisLikeCache.set serializes undefined as 'null' instead of passing undefined
  const stored = new Map<string, unknown>();
  const redisCache = adaptRedisLikeCache({
    get: async (k) => (stored.has(k) ? (stored.get(k) as string) : null),
    set: async (k, val) => { stored.set(k, val); },
    del: async (k) => (stored.delete(k) ? 1 : 0),
  });
  await redisCache.set('k-undef', undefined);
  assert.equal(stored.get('valdevra:k-undef'), 'null');

  // 4. generateConfigSource and generateProjectFiles escape quotes, backslashes, and newlines
  const evilCfg = { ...defineConfig({ target: 'node' }), appName: "app'\\n\"evil" };
  const escapedName = "'app\\'\\\\n\"evil'";
  const cfgSrc = generateConfigSource(evilCfg);
  assert.ok(cfgSrc.includes(`appName: ${escapedName}`));
  const files = generateProjectFiles(evilCfg);
  const coreBundle = files.find((f) => f.path === 'src/lib/valdevra-core.ts')!;
  assert.ok(coreBundle.content.includes('Object.prototype.hasOwnProperty.call(record, k)'));
  assert.ok(coreBundle.content.includes('rawPath.split(/[?#]/, 1)'));
  const routeFile = files.find((f) => f.path === 'src/routes/index.ts')!;
  assert.ok(routeFile.content.includes(`app: ${escapedName}`));
  const testFile = files.find((f) => f.path === 'src/app.test.ts')!;
  assert.ok(testFile.content.includes(`test('app\\'\\\\n"evil: portable Edge Fetch and health endpoint work offline'`));

  // 5. buildZipArchive sets general-purpose UTF-8 flag bit 11 (0x0800) in local & central headers
  const zip = buildZipArchive([{ path: 'notes/café.txt', content: 'hi' }]);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  assert.equal(dv.getUint16(6, true), 0x0800);
  // Locate central directory header signature 0x02014b50
  let cdOffset = -1;
  for (let i = 0; i < zip.length - 4; i++) {
    if (dv.getUint32(i, true) === 0x02014b50) {
      cdOffset = i;
      break;
    }
  }
  assert.ok(cdOffset > 0);
  assert.equal(dv.getUint16(cdOffset + 8, true), 0x0800);
});

test('Phase 87: security, governance, telemetry & env hardening (ADR-083)', async () => {
  const { createLogger } = await import('./config.ts');

  // 1. permissionsPolicy rejects embedded double quotes
  assert.throws(
    () => buildSecurityHeaders({ permissionsPolicy: { camera: ['https://a.example" *'] } }),
    { code: 'HEADER_INJECTION' }
  );

  // 2. resolveSafePath rejects >8 layers of nested percent-encoding
  const deepEncoded = '%2525252525252525252e%2525252525252525252e/secret';
  assert.throws(() => resolveSafePath('/srv/assets', deepEncoded), { code: 'PATH_MALFORMED_ENCODING' });

  // 3. sanitizeHtmlSubset hardens entity-encoded target="_blank" and merges existing rel tokens
  const encodedBlank = sanitizeHtmlSubset('<a href="https://example.com" target="&#95;blank">Go</a>');
  assert.ok(encodedBlank.includes('rel="noopener noreferrer"'), `Expected rel="noopener noreferrer", got: ${encodedBlank}`);
  const mergedRel = sanitizeHtmlSubset('<a href="https://example.com" target="_blank" rel="author opener">Go</a>');
  assert.ok(mergedRel.includes('rel="author noopener noreferrer"'), `Expected merged rel, got: ${mergedRel}`);
  assert.ok(!mergedRel.includes(' opener'));

  // 4. createCsrfTokenManager rejects non-integer expiry tokens & createRateLimiter.peek guards NaN nowMs
  const csrf = createCsrfTokenManager({ secret: 'phase87-csrf-secret-key-min-32chars', ttlMs: 10_000 });
  const issued = await csrf.issueToken('user-1', 1_000);
  const parts = issued.token.split('.');
  const sciToken = `${parts[0]}.1e9.${parts[2]}.${parts[3]}`;
  const csrfCheck = await csrf.verifyToken(sciToken, sciToken, 1_000);
  assert.equal(csrfCheck.valid, false);

  const limiter = createRateLimiter({ windowMs: 1_000, max: 2 });
  const peeked = limiter.peek('ip-1', Number.NaN);
  assert.equal(Number.isFinite(peeked.resetAt), true);
  assert.equal(peeked.allowed, true);

  // 5. createAuditLog serializes concurrent recordAsync calls and guards NaN maxEvents & Infinity query limit
  const audit = createAuditLog({ maxEvents: Number.NaN, signingSecret: 'phase87-audit-secret-key' });
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, (_, idx) =>
      audit.recordAsync({ category: 'runtime', action: `op-${idx}`, outcome: 'allowed' })
    )
  );
  assert.deepEqual(
    concurrent.map((e) => e.seq),
    [1, 2, 3, 4, 5]
  );
  const cryptoVerify = await audit.verifyCryptographicIntegrity({ requireSignatures: true });
  assert.equal(cryptoVerify.valid, true);
  assert.equal(cryptoVerify.signedCount, 5);
  assert.equal(audit.query({ limit: Number.POSITIVE_INFINITY }).length, 5);

  // 6. createSecretManager redactObject preserves prototype safety on JSON.parse('{"__proto__":...}')
  const secrets = createSecretManager({ providers: [createMemorySecretProvider({ API_KEY: 'top-secret-999' })] });
  await secrets.resolveSecret('API_KEY');
  const protoInput = JSON.parse('{"__proto__":{"polluted":true},"note":"top-secret-999"}') as Record<string, unknown>;
  const redacted = secrets.redactObject(protoInput);
  assert.equal(redacted.note, '[REDACTED]');
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(redacted, '__proto__'), true);

  // 7. createCapabilityRegistry clamps huge timeoutMs, rejects NaN rate-limit bypass, and handles abort during beforeInvoke
  const ac = new AbortController();
  let executedAfterAbort = false;
  const caps = createCapabilityRegistry({
    hooks: {
      beforeInvoke: async () => {
        ac.abort();
      },
    },
  });
  caps.register(
    defineCapability({
      id: 'cap:abort-race',
      timeoutMs: Number.MAX_SAFE_INTEGER,
      rateLimit: { maxCalls: Number.NaN, windowMs: Number.NaN },
      execute: () => {
        executedAfterAbort = true;
        return 'should-not-run';
      },
    })
  );
  await assert.rejects(() => caps.invoke('cap:abort-race', {}, { signal: ac.signal }), {
    code: 'CAPABILITY_CANCELLED',
  });
  assert.equal(executedAfterAbort, false);

  const safeCaps = createCapabilityRegistry();
  safeCaps.register(
    defineCapability({
      id: 'cap:huge-timeout',
      timeoutMs: 1e12,
      execute: async () => {
        await new Promise((r) => setTimeout(r, 15));
        return { ok: true };
      },
    })
  );
  const capRes = await safeCaps.invoke('cap:huge-timeout', {});
  assert.deepEqual(capRes.output, { ok: true });

  // 8. formatTracestate filters header-injection/delimiter characters
  assert.equal(
    formatTracestate([
      { key: 'good', value: 'abc' },
      { key: 'bad\r\nx', value: '1' },
      { key: 'comma', value: 'a,b' },
      { key: 'eq', value: 'a=b' },
    ]),
    'good=abc'
  );

  // 9. tracingMiddleware records 5xx when next() throws with default 200 status & Prometheus sum avoids drift
  const tracer = createTracer({ service: 'phase87' });
  const metrics = createMetricsRegistry();
  const mw = tracingMiddleware(tracer, metrics);
  const errCtx: any = { req: { method: 'GET', path: '/boom', headers: {} }, res: { status: 200, headers: {} }, state: {} };
  await assert.rejects(async () => { await mw.handler(errCtx, async () => { throw new Error('boom'); }); }, /boom/);
  const snap = metrics.snapshot();
  assert.equal(snap.counters['http.status.5xx'], 1);
  assert.equal(snap.counters['http.status.2xx'], undefined);

  metrics.observeLatency('GET /sum', 0.333);
  metrics.observeLatency('GET /sum', 0.333);
  metrics.observeLatency('GET /sum', 0.333);
  assert.ok(metrics.toPrometheusText().includes('valdevra_http_request_duration_ms_sum{route="GET /sum"} 0.999'));

  // 10. defineConfig clamps invalid/overflow ports; diffConfig & createLogger tolerate BigInt/circular values
  assert.equal(defineConfig({ port: Number.POSITIVE_INFINITY }).port, 3000);
  assert.equal(defineConfig({ port: 99999 }).port, 3000);
  assert.equal(defineConfig({ port: 8080 }).port, 8080);

  const diffs = diffConfig({ big: 1n }, { big: 2n });
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].kind, 'changed');

  const logs: string[] = [];
  const logger = createLogger({ format: 'json', sink: (_entry, formatted) => logs.push(formatted) });
  const cyclic: Record<string, unknown> = { count: 42n };
  cyclic.self = cyclic;
  logger.info('safe-log', cyclic);
  assert.equal(logs.length, 1);
  assert.ok(logs[0].includes('[Circular]'));
  assert.ok(logs[0].includes('__bigint__:42'));
});

test('Phase 88: router open-redirect, cache epoch, cycle guard, CSRF & data action hardening (ADR-085)', async () => {
  // 1. isSafeRedirectTarget blocks slash-backslash and control characters
  assert.equal(isSafeRedirectTarget('/\\evil.example/phish'), false);
  assert.equal(isSafeRedirectTarget('/ok\x07path'), false);
  assert.equal(isSafeRedirectTarget('/ok\x7fpath'), false);
  assert.equal(isSafeRedirectTarget('/safe/path?next=1#top'), true);

  // 2. invalidatePrefetch() bumps cacheEpochs so in-flight SWR revalidation cannot repopulate stale data
  let loaderCall = 0;
  let releaseSecondLoad!: () => void;
  const secondLoadGate = new Promise<void>((resolve) => {
    releaseSecondLoad = resolve;
  });
  let clock = 1000;
  const swrRouter = createRouter(
    [
      {
        path: '/item',
        cache: { ttlMs: 100, staleWhileRevalidateMs: 500 },
        loader: async () => {
          loaderCall += 1;
          if (loaderCall === 2) {
            await secondLoadGate;
            return { version: 'stale-inflight' };
          }
          return { version: `v${loaderCall}` };
        },
      },
    ],
    { now: () => clock }
  );
  await swrRouter.navigate('/item');
  clock = 1200; // within SWR window
  await swrRouter.navigate('/item'); // kicks off bg revalidation (loaderCall === 2)
  assert.equal(swrRouter.getPrefetchStats().cachedEntries, 1);
  swrRouter.invalidatePrefetch(); // must bump epoch!
  releaseSecondLoad();
  await swrRouter.waitForBackgroundRevalidations();
  assert.equal(swrRouter.getPrefetchStats().cachedEntries, 0);

  // 3. onBeforeNavigate redirect loops terminate cleanly with redirect cycle error
  const loopRouter = createRouter([{ path: '/a' }, { path: '/b' }]);
  loopRouter.onBeforeNavigate(({ to }) => ({ redirect: to === '/a' ? '/b' : '/a' }));
  const loopRes = await loopRouter.navigate('/a');
  assert.equal(loopRes.status, 'error');
  assert.match(String(loopRes.error), /Redirect cycle/i);

  // 4. createRouteRequestHandler fails closed on X-Forwarded-Host unless trustProxy: true, checks Referer before x-requested-with, and rejects blank custom headers
  const csrfRouteRouter = createRouter([
    {
      path: '/mutate',
      action: async () => ({ saved: true }),
    },
  ]);
  const routeHandler = createRouteRequestHandler(csrfRouteRouter);
  const trustedProxyHandler = createRouteRequestHandler(csrfRouteRouter, { trustProxy: true });
  const spoofedFwdHostBlocked = await routeHandler(
    new Request('http://internal/mutate', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        'x-forwarded-host': 'evil.example',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(spoofedFwdHostBlocked.status, 403);

  const blankCustomBlocked = await routeHandler(
    new Request('https://app.example.com/mutate', {
      method: 'POST',
      headers: {
        'x-requested-with': '   ',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(blankCustomBlocked.status, 403);

  const fwdHostOk = await trustedProxyHandler(
    new Request('http://internal/mutate', {
      method: 'POST',
      headers: {
        origin: 'https://APP.example.com',
        'x-forwarded-host': 'app.example.com, proxy.internal',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(fwdHostOk.status, 200);

  const crossRefererBlocked = await routeHandler(
    new Request('https://app.example.com/mutate', {
      method: 'POST',
      headers: {
        referer: 'https://evil.example/form',
        'x-requested-with': 'valdevra',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(crossRefererBlocked.status, 403);

  // 5. createActionHandler rejects cross-origin Origin even when csrfManager is omitted
  const noMgrRegistry = createActionRegistry({
    actions: [
      defineAction({
        id: 'items.tag',
        handler: () => ({
          $$typeof: 'valdevra.action.outcome' as const,
          ok: true,
          status: 200,
          data: { tagged: true },
          revalidatedTags: ['  posts  ', '', '   ', 'feed'],
        }),
      }),
    ],
  });
  const noMgrHandler = createActionHandler(noMgrRegistry, { requireCsrf: true });
  const crossOriginRes = await noMgrHandler(
    new Request('https://app.example.com/_valdevra/actions/items.tag', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(crossOriginRes.status, 403);

  // 6. Action outcome revalidatedTags are trimmed and empties skipped
  const sameOriginRes = await noMgrHandler(
    new Request('https://app.example.com/_valdevra/actions/items.tag', {
      method: 'POST',
      headers: {
        origin: 'https://app.example.com',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(sameOriginRes.status, 200);
  const tagPayload = (await sameOriginRes.json()) as { ok: boolean; revalidatedTags: string[] };
  assert.equal(tagPayload.ok, true);
  assert.deepEqual(tagPayload.revalidatedTags, ['posts', 'feed']);

  // 7. createActionHandler with csrfManager still rejects cross-origin Origin even with a valid token
  const csrfMgr88 = createActionCsrfManager({ secret: 'phase88-secret' });
  const validTok = await csrfMgr88.issueToken();
  const withMgrHandler = createActionHandler(noMgrRegistry, { csrfManager: csrfMgr88, requireCsrf: true });
  const tokenCrossOrigin = await withMgrHandler(
    new Request('https://app.example.com/_valdevra/actions/items.tag', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        'x-valdevra-csrf': validTok,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(tokenCrossOrigin.status, 403);
});

test('Phase 89: compiler regex-safe balancing, LRU cache bounds & template prototype guard (ADR-088)', () => {
  // 1. Dead branch containing regex literal with `}` balances cleanly using pre-masked scan
  const branchCompiled = compileValdevraSource({
    file: 'src/regex-branch.ts',
    target: 'client',
    eliminateDeadBranches: true,
    source: `
if (false) {
  const r = /}/;
  console.log(r);
}
export const kept = 42;
`,
  });
  assert.ok(branchCompiled.code.includes('dead branch eliminated'));
  assert.ok(branchCompiled.code.includes('export const kept = 42'));

  // 2. dropConsole handles regex literal containing `)` inside argument list
  const dropRes = compileValdevraSource({
    file: 'src/regex-console.ts',
    target: 'client',
    dropConsole: true,
    source: `console.log(/a)/, 'x'); export const ok = true;`,
  });
  assert.equal(dropRes.transforms.droppedConsoleCalls, 1);
  assert.ok(dropRes.code.includes('void 0;'));
  assert.ok(dropRes.code.includes('export const ok = true'));

  // 3. createCompilerCache guards NaN/0 maxEntries & performs LRU eviction on hits
  const nanCache = createCompilerCache(Number.NaN);
  assert.equal(nanCache.getStats().entries, 0);
  const sampleRes = compileValdevraSource({ file: 'a.ts', source: 'export const a = 1;' });
  nanCache.set('a', sampleRes);
  assert.equal(nanCache.size(), 1);

  const lruCache = createCompilerCache(2);
  lruCache.set('k1', sampleRes);
  lruCache.set('k2', sampleRes);
  assert.ok(lruCache.get('k1')); // promote k1 to MRU
  lruCache.set('k3', sampleRes); // should evict k2, keeping k1 and k3
  assert.equal(lruCache.get('k2'), undefined);
  assert.ok(lruCache.get('k1'));
  assert.ok(lruCache.get('k3'));

  // 4. <vwf-template> strips unsafe prototype attribute keys
  const tplRes = compileValdevraSource({
    file: 'src/Tpl.tsx',
    target: 'client',
    source: `export function T() { return <vwf-template><div __proto__="bad" constructor="bad" className="ok">hi</div></vwf-template>; }`,
  });
  assert.ok(!tplRes.code.includes('__proto__'));
  assert.ok(!tplRes.code.includes('constructor'));
  assert.ok(tplRes.code.includes('className: "ok"'));
});

test('Phase 90: native Pro UI components & viewInterop a11y/resource hardening (ADR-092)', async () => {
  // 1. VisuallyHidden & LiveRegion SSR
  const vhHtml = renderViewToString(h(VisuallyHidden, { children: 'Screen reader label' })).html;
  assert.ok(vhHtml.includes('position:absolute'));
  assert.ok(vhHtml.includes('Screen reader label'));

  const livePolite = renderViewToString(h(LiveRegion, { politeness: 'polite', children: 'Saved' })).html;
  assert.ok(livePolite.includes('role="status"'));
  assert.ok(livePolite.includes('aria-live="polite"'));
  const liveAlert = renderViewToString(h(LiveRegion, { politeness: 'assertive', children: 'Error!' })).html;
  assert.ok(liveAlert.includes('role="alert"'));
  assert.ok(liveAlert.includes('aria-live="assertive"'));

  // 2. VirtualList SSR windowing & scroll signal reactivity
  const items = Array.from({ length: 100 }, (_, i) => `item-${i}`);
  const scrollSig = signal(0);
  const vlTree = h(VirtualList<string>, {
    items,
    itemHeight: 20,
    viewportHeight: 60,
    overscan: 1,
    scrollTop: scrollSig,
    ariaLabel: 'Items list',
    renderItem: (item, idx) => `${idx}:${item}`,
  });
  const vlSsr = renderViewToString(vlTree).html;
  assert.ok(vlSsr.includes('role="region"'));
  assert.ok(vlSsr.includes('aria-label="Items list"'));
  assert.ok(vlSsr.includes('height:2000px'));
  assert.ok(vlSsr.includes('0:item-0'));
  assert.ok(!vlSsr.includes('50:item-50'));

  const vlDom = createTestDom();
  const vlHost = vlDom.document.createElement('div');
  const vlMount = mountView(vlHost as unknown as DomElementLike, vlTree, {
    document: vlDom.document as unknown as DomDocumentAdapter,
  });
  assert.ok(vlHost.textContent?.includes('0:item-0'));
  scrollSig.set(1000);
  await nextTick();
  assert.ok(vlHost.textContent?.includes('50:item-50'));
  assert.ok(!vlHost.textContent?.includes('0:item-0'));
  vlMount.unmount();

  // 3. Tabs keyboard navigation helper & WAI-ARIA SSR/mount
  const tabDefs = [
    { id: 'one', label: 'One', content: 'Panel One' },
    { id: 'two', label: 'Two', disabled: true, content: 'Panel Two' },
    { id: 'three', label: 'Three', content: 'Panel Three' },
  ];
  assert.equal(resolveNextEnabledIndex(tabDefs, 0, 'ArrowRight', 'horizontal'), 2);
  assert.equal(resolveNextEnabledIndex(tabDefs, 2, 'ArrowRight', 'horizontal'), 0);
  assert.equal(resolveNextEnabledIndex(tabDefs, 0, 'ArrowLeft', 'horizontal'), 2);
  assert.equal(resolveNextEnabledIndex(tabDefs, 0, 'End', 'horizontal'), 2);
  assert.equal(resolveNextEnabledIndex(tabDefs, 2, 'Home', 'horizontal'), 0);
  assert.equal(resolveNextEnabledIndex(tabDefs, 0, 'ArrowDown', 'vertical'), 2);

  const activeTab = signal('one');
  const tabsTree = h(Tabs, {
    items: tabDefs,
    activeId: activeTab,
    ariaLabel: 'Section tabs',
    idPrefix: 't90',
  });
  const tabsSsr = renderViewToString(tabsTree).html;
  assert.ok(tabsSsr.includes('role="tablist"'));
  assert.ok(tabsSsr.includes('role="tab"'));
  assert.ok(tabsSsr.includes('role="tabpanel"'));
  assert.ok(tabsSsr.includes('aria-selected="true"'));
  assert.ok(tabsSsr.includes('Panel One'));
  assert.ok(!tabsSsr.includes('Panel Three'));
  assert.equal(auditRenderTreeA11y(tabsTree).passed, true);

  const tabsKeepSsr = renderViewToString(
    h(Tabs, { items: tabDefs, activeId: 'one', keepMounted: true, idPrefix: 'tk90' })
  ).html;
  assert.ok(tabsKeepSsr.includes('Panel One'));
  assert.ok(tabsKeepSsr.includes('Panel Three'));
  assert.ok(tabsKeepSsr.includes('hidden'));

  // 4. Accordion single & multi disclosure
  const accTree = h(Accordion, {
    defaultExpandedIds: ['a'],
    idPrefix: 'acc90',
    items: [
      { id: 'a', title: 'Alpha', content: 'Alpha body' },
      { id: 'b', title: 'Beta', content: 'Beta body' },
    ],
  });
  const accSsr = renderViewToString(accTree).html;
  assert.ok(accSsr.includes('aria-expanded="true"'));
  assert.ok(accSsr.includes('aria-expanded="false"'));
  assert.ok(accSsr.includes('Alpha body'));
  assert.ok(!accSsr.includes('Beta body'));
  assert.equal(auditRenderTreeA11y(accTree).passed, true);

  // 5. Dialog SSR closed/open (default Portal omits from main stream; ssrInline emits markup) & a11y compliance
  const dlgClosed = renderViewToString(
    h(Dialog, { open: false, title: 'Settings', idPrefix: 'd90', children: 'Body' })
  ).html;
  assert.equal(dlgClosed, '');

  const dlgPortalDefault = renderViewToString(
    h(Dialog, { open: true, title: 'Settings', idPrefix: 'd90', children: 'Body' })
  ).html;
  assert.equal(dlgPortalDefault, '');

  const dlgOpenTree = h(Dialog, {
    open: true,
    ssrInline: true,
    title: 'Settings',
    description: 'Configure workspace',
    idPrefix: 'd90',
    children: h('button', { type: 'button' }, 'Save'),
  });
  const dlgOpenSsr = renderViewToString(dlgOpenTree).html;
  assert.ok(dlgOpenSsr.includes('role="dialog"'));
  assert.ok(dlgOpenSsr.includes('aria-modal="true"'));
  assert.ok(dlgOpenSsr.includes('aria-labelledby="'));
  assert.ok(dlgOpenSsr.includes('aria-describedby="'));
  assert.equal(auditRenderTreeA11y(dlgOpenTree).passed, true);

  const dlgDom = createTestDom();
  const dlgMountRoot = dlgDom.document.createElement('div');
  const dlgPortalHost = dlgDom.document.createElement('div');
  const dlgOpenSig = signal(false);
  const dlgHandle = mountView(
    dlgMountRoot as unknown as DomElementLike,
    h(Dialog, {
      open: dlgOpenSig,
      title: 'Portal Modal',
      portalTarget: dlgPortalHost as unknown as HTMLElement,
      idPrefix: 'dm90',
      children: 'Mounted in portal host',
    }),
    { document: dlgDom.document as unknown as DomDocumentAdapter }
  );
  assert.equal(dlgPortalHost.textContent?.includes('Portal Modal'), false);
  dlgOpenSig.set(true);
  await nextTick();
  assert.equal(dlgPortalHost.textContent?.includes('Portal Modal'), true);
  assert.equal(dlgMountRoot.textContent?.includes('Portal Modal'), false);
  dlgOpenSig.set(false);
  await nextTick();
  assert.equal(dlgPortalHost.textContent?.includes('Portal Modal'), false);
  dlgHandle.unmount();

  // 6. ToastStore eviction, urgency roles & disposal
  const toastStore = createToastStore({ maxToasts: 2, defaultDurationMs: 0 });
  const id1 = toastStore.push({ title: 'First', tone: 'info' });
  toastStore.push({ title: 'Second', tone: 'warning' });
  const id3 = toastStore.push({ title: 'Third', tone: 'error' });
  assert.equal(toastStore.toasts.get().length, 2);
  assert.equal(toastStore.toasts.get().some((t) => t.id === id1), false);
  const toastHtml = renderViewToString(h(ToastRegion, { store: toastStore })).html;
  assert.ok(toastHtml.includes('role="alert"'));
  assert.ok(toastHtml.includes('aria-live="assertive"'));
  assert.ok(toastHtml.includes('Dismiss Third'));
  toastStore.dismiss(id3);
  assert.equal(toastStore.toasts.get().length, 1);
  toastStore.dispose();
  assert.equal(toastStore.toasts.get().length, 0);
  assert.equal(toastStore.push({ title: 'After dispose' }), '');

  // 7. auditRenderTreeA11y flags unnamed dialogs & tabpanels
  const badDialog = h('div', { role: 'dialog' }, 'No name');
  const badPanel = h('div', { role: 'tabpanel' }, 'No label');
  const badReport = auditRenderTreeA11y(h(Fragment, null, badDialog, badPanel));
  assert.equal(badReport.passed, false);
  const badCodes = badReport.issues.map((i) => i.code);
  assert.ok(badCodes.includes('DIALOG_MISSING_NAME'));
  assert.ok(badCodes.includes('TABPANEL_MISSING_NAME'));

  // 8. Resource hint hardening: reject preload without `as`, whitespace href, invalid SRI & control-char media
  const deduped = dedupeRenderResources([
    { rel: 'preload', href: '/assets/no-as.js' },
    { rel: 'preload', href: '/assets/with space.js', as: 'script' },
    { rel: 'preload', href: '/assets/ok.js', as: 'script' },
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].href, '/assets/ok.js');

  const hintHtml = renderResourceHintTags([
    {
      rel: 'stylesheet',
      href: '/assets/app.css',
      integrity: 'not-valid-sri',
      media: 'screen\r\nmalicious',
    },
    {
      rel: 'stylesheet',
      href: '/assets/safe.css',
      integrity: 'sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC',
      media: 'screen and (min-width: 640px)',
    },
  ]);
  assert.ok(!hintHtml.includes('not-valid-sri'));
  assert.ok(!hintHtml.includes('malicious'));
  assert.ok(hintHtml.includes('integrity="sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC"'));
  assert.ok(hintHtml.includes('media="screen and (min-width: 640px)"'));
});

test('Phase 91: native Pro data & control components (ADR-093)', async () => {
  // 1. Switch controlled signal & disabled guard
  const swSig = signal(false);
  const swEvents: boolean[] = [];
  const swTree = h(Switch, {
    checked: swSig,
    label: 'Canary',
    checkedClassName: 'on',
    uncheckedClassName: 'off',
    onChange: (next) => swEvents.push(next),
  });
  const swSsr = renderViewToString(swTree).html;
  assert.ok(swSsr.includes('role="switch"'));
  assert.ok(swSsr.includes('aria-checked="false"'));
  assert.ok(swSsr.includes('off'));

  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (sel: string) => TestDomEl | null;
    querySelectorAll: (sel: string) => TestDomEl[];
    dispatch: (type: string, ev?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const swDom = createTestDom();
  const swHost = swDom.document.createElement('div') as unknown as TestDomEl;
  const swMount = mountView(swHost, swTree, {
    document: swDom.document as unknown as DomDocumentAdapter,
  });
  const swBtn = swHost.querySelector('button')!;
  swBtn.dispatch('click');
  await nextTick();
  assert.equal(swSig.get(), true);
  assert.deepEqual(swEvents, [true]);
  assert.equal(swBtn.getAttribute('aria-checked'), 'true');
  swMount.unmount();

  const swDisabledSig = signal(false);
  const swDisabledTree = h(Switch, { checked: swDisabledSig, disabled: true, label: 'Locked' });
  const swDisHost = swDom.document.createElement('div') as unknown as TestDomEl;
  const swDisMount = mountView(swDisHost, swDisabledTree, {
    document: swDom.document as unknown as DomDocumentAdapter,
  });
  const swDisBtn = swDisHost.querySelector('button')!;
  swDisBtn.dispatch('click');
  await nextTick();
  assert.equal(swDisabledSig.get(), false);
  swDisMount.unmount();

  // 2. ProgressBar clamping, indeterminate & valueText
  const pbSsr = renderViewToString(
    h(ProgressBar, { value: 150, min: 0, max: 100, ariaLabel: 'Upload', valueText: 'Complete', fillClassName: 'fill' })
  ).html;
  assert.ok(pbSsr.includes('role="progressbar"'));
  assert.ok(pbSsr.includes('aria-valuenow="100"'));
  assert.ok(pbSsr.includes('aria-valuetext="Complete"'));
  assert.ok(pbSsr.includes('width:100%'));

  const pbNanSsr = renderViewToString(
    h(ProgressBar, { value: Number.NaN, min: 10, max: 50, ariaLabel: 'Bad num' })
  ).html;
  assert.ok(pbNanSsr.includes('aria-valuenow="10"'));

  const pbIndetSsr = renderViewToString(
    h(ProgressBar, { indeterminate: true, ariaLabel: 'Loading', fillClassName: 'fill' })
  ).html;
  assert.ok(pbIndetSsr.includes('role="progressbar"'));
  assert.ok(!pbIndetSsr.includes('aria-valuenow'));
  assert.ok(pbIndetSsr.includes('width:35%'));

  // 3. Breadcrumb semantic landmark, aria-current & URL sanitization
  const bcTree = h(Breadcrumb, {
    items: [
      { label: 'Home', href: '/' },
      { label: 'Evil', href: 'javascript:alert(1)' },
      { label: 'Metrics' },
    ],
  });
  const bcSsr = renderViewToString(bcTree).html;
  assert.ok(bcSsr.includes('aria-label="Breadcrumb"'));
  assert.ok(bcSsr.includes('<ol'));
  assert.ok(bcSsr.includes('aria-current="page"'));
  assert.ok(!bcSsr.includes('javascript:alert'));

  // 4. computePaginationRange() & Pagination component
  assert.deepEqual(computePaginationRange(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(computePaginationRange(1, 10, 1), [1, 2, 3, 4, 5, 'ellipsis', 10]);
  assert.deepEqual(computePaginationRange(5, 10, 1), [1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
  assert.deepEqual(computePaginationRange(10, 10, 1), [1, 'ellipsis', 6, 7, 8, 9, 10]);
  assert.deepEqual(computePaginationRange(Number.NaN, Number.POSITIVE_INFINITY), [1]);

  const pageSig = signal(1);
  const pgTree = h(Pagination, { page: pageSig, totalPages: 8 });
  const pgSsr = renderViewToString(pgTree).html;
  assert.ok(pgSsr.includes('aria-label="Pagination"'));
  assert.ok(pgSsr.includes('aria-current="page"'));
  assert.ok(pgSsr.includes('Previous page'));
  assert.ok(pgSsr.includes('Next page'));

  // 5. DataTable<T> sorting, own-property safety, empty state & a11y audit
  interface NodeRow {
    id: string;
    region: string;
    p95: number;
  }
  const sortSig = signal<DataTableSortState | null>(null);
  const rowsSig = signal<NodeRow[]>([
    { id: 'n1', region: 'eu-west-2', p95: 18 },
    { id: 'n2', region: 'us-east-1', p95: 9 },
    { id: 'n3', region: 'ap-south-1', p95: 28 },
  ]);
  const dtTree = h(DataTable<NodeRow>, {
    rows: rowsSig,
    sortState: sortSig,
    keyFn: (r) => r.id,
    caption: 'Cluster latency',
    ariaLabel: 'Cluster latency table',
    columns: [
      { key: 'region', header: 'Region', sortable: true },
      { key: 'p95', header: 'p95 (ms)', sortable: true },
      { key: 'toString', header: 'Proto' },
    ],
  });
  const dtSsr = renderViewToString(dtTree).html;
  assert.ok(dtSsr.includes('<caption'));
  assert.ok(dtSsr.includes('scope="col"'));
  assert.ok(dtSsr.includes('aria-sort="none"'));
  assert.ok(!dtSsr.includes('[object Object]'));
  assert.equal(auditRenderTreeA11y(dtTree).passed, true);

  const dtDom = createTestDom();
  const dtHost = dtDom.document.createElement('div') as unknown as TestDomEl;
  const dtMount = mountView(dtHost, dtTree, {
    document: dtDom.document as unknown as DomDocumentAdapter,
  });
  const p95Btn = dtHost.querySelectorAll('button')[1]!;
  p95Btn.dispatch('click');
  await nextTick();
  assert.deepEqual(sortSig.get(), { key: 'p95', dir: 'asc' });
  const ascFirstCell = dtHost.querySelectorAll('tr')[1]?.textContent ?? '';
  assert.ok(ascFirstCell.includes('us-east-1'));
  p95Btn.dispatch('click');
  await nextTick();
  assert.deepEqual(sortSig.get(), { key: 'p95', dir: 'desc' });
  const descFirstCell = dtHost.querySelectorAll('tr')[1]?.textContent ?? '';
  assert.ok(descFirstCell.includes('ap-south-1'));
  rowsSig.set([]);
  await nextTick();
  assert.ok(dtHost.textContent?.includes('No records.'));
  dtMount.unmount();

  // 6. DropdownMenu SSR closed state & ARIA attributes
  const menuTree = h(DropdownMenu, {
    label: 'Actions',
    idPrefix: 'm91',
    items: [
      { id: 'boost', label: 'Boost' },
      { id: 'locked', label: 'Locked', disabled: true },
    ],
  });
  const menuSsr = renderViewToString(menuTree).html;
  assert.ok(menuSsr.includes('aria-haspopup="menu"'));
  assert.ok(menuSsr.includes('aria-expanded="false"'));
  assert.ok(menuSsr.includes('aria-controls=":m91-') && menuSsr.includes('-list"'));
  assert.ok(!menuSsr.includes('role="menu"'));
  assert.equal(auditRenderTreeA11y(menuTree).passed, true);
});

test('Phase 92: native Pro Alert, Skeleton, Tooltip, Drawer & Combobox components (ADR-094)', async () => {
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (sel: string) => TestDomEl | null;
    querySelectorAll: (sel: string) => TestDomEl[];
    dispatch: (type: string, ev?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };

  // 1. Alert tone roles & dismiss
  const alertInfo = renderViewToString(
    h(Alert, { tone: 'info', title: 'Heads up', description: 'Ready', dismissible: true })
  ).html;
  assert.ok(alertInfo.includes('role="status"'));
  assert.ok(alertInfo.includes('aria-live="polite"'));
  assert.ok(alertInfo.includes('Dismiss Heads up'));

  const alertErr = renderViewToString(h(Alert, { tone: 'error', title: 'Boom' })).html;
  assert.ok(alertErr.includes('role="alert"'));
  assert.ok(alertErr.includes('aria-live="assertive"'));

  let dismissed = false;
  const dom = createTestDom();
  const alertHost = dom.document.createElement('div') as unknown as TestDomEl;
  const alertMount = mountView(
    alertHost,
    h(Alert, { tone: 'success', title: 'Done', dismissible: true, onDismiss: () => { dismissed = true; } }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  alertHost.querySelector('button')!.dispatch('click');
  await nextTick();
  assert.equal(dismissed, true);
  assert.equal(alertHost.textContent?.includes('Done'), false);
  alertMount.unmount();

  // 2. Skeleton bounded lines & accessible status
  const skSsr = renderViewToString(h(Skeleton, { lines: 50, label: 'Loading rows' })).html;
  assert.ok(skSsr.includes('role="status"'));
  assert.ok(skSsr.includes('aria-busy="true"'));
  assert.ok(skSsr.includes('Loading rows'));
  const hiddenLines = (skSsr.match(/aria-hidden="true"/g) ?? []).length;
  assert.equal(hiddenLines, 20);

  // 3. Tooltip SSR closed & focus show/hide
  const tipTree = h(
    Tooltip,
    { content: 'Copy token', idPrefix: 'tip92' },
    h('button', { type: 'button' }, 'Copy')
  );
  const tipSsr = renderViewToString(tipTree).html;
  assert.ok(!tipSsr.includes('role="tooltip"'));
  assert.ok(tipSsr.includes('Copy'));

  const tipHost = dom.document.createElement('div') as unknown as TestDomEl;
  const tipMount = mountView(tipHost, tipTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const tipWrap = tipHost.querySelector('span')!;
  tipWrap.dispatch('focusin');
  await nextTick();
  assert.ok(tipHost.textContent?.includes('Copy token'));
  assert.ok((tipWrap.getAttribute('aria-describedby') ?? '').startsWith(':tip92-'));
  tipWrap.dispatch('focusout');
  await nextTick();
  assert.equal(tipHost.textContent?.includes('Copy token'), false);
  tipMount.unmount();

  // 4. Drawer delegates to Dialog with data-side & Portal
  const drawerTree = h(Drawer, {
    open: true,
    side: 'left',
    ssrInline: true,
    title: 'Nav Drawer',
    idPrefix: 'dr92',
    children: h('button', { type: 'button' }, 'Home'),
  });
  const drawerSsr = renderViewToString(drawerTree).html;
  assert.ok(drawerSsr.includes('role="dialog"'));
  assert.ok(drawerSsr.includes('data-side="left"'));
  assert.ok(drawerSsr.includes('Close drawer'));
  assert.equal(auditRenderTreeA11y(drawerTree).passed, true);

  // 5. filterComboboxOptions & Combobox WAI-ARIA 1.2 contract
  const opts = [
    { value: 'eu', label: 'London (eu-west-2)' },
    { value: 'us', label: 'Virginia (us-east-1)' },
    { value: 'lk', label: 'Locked (test)', disabled: true },
  ];
  assert.deepEqual(filterComboboxOptions(opts, 'london').map((o) => o.value), ['eu']);
  assert.deepEqual(filterComboboxOptions(opts, '.*').length, 0);
  assert.deepEqual(filterComboboxOptions(opts, '').length, 3);

  const cbSig = signal('eu');
  const cbTree = h(Combobox, {
    options: opts,
    value: cbSig,
    ariaLabel: 'Edge region',
    idPrefix: 'cb92',
  });
  const cbSsr = renderViewToString(cbTree).html;
  assert.ok(cbSsr.includes('role="combobox"'));
  assert.ok(cbSsr.includes('aria-autocomplete="list"'));
  assert.ok(cbSsr.includes('aria-expanded="false"'));
  assert.ok(cbSsr.includes('aria-controls=":cb92-'));
  assert.ok(!cbSsr.includes('role="listbox"'));
  assert.equal(auditRenderTreeA11y(cbTree).passed, true);

  const cbHost = dom.document.createElement('div') as unknown as TestDomEl;
  const cbMount = mountView(cbHost, cbTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const cbInput = cbHost.querySelector('input')!;
  cbInput.dispatch('focus');
  await nextTick();
  assert.equal(cbInput.getAttribute('aria-expanded'), 'true');
  assert.ok(cbHost.textContent?.includes('Virginia (us-east-1)'));
  cbInput.dispatch('keydown', { key: 'ArrowDown', preventDefault: () => {} });
  cbInput.dispatch('keydown', { key: 'ArrowDown', preventDefault: () => {} });
  cbInput.dispatch('keydown', { key: 'Enter', preventDefault: () => {} });
  await nextTick();
  assert.equal(cbSig.get(), 'us');
  assert.equal(cbInput.getAttribute('aria-expanded'), 'false');
  cbMount.unmount();
});

test('Phase 93: native Pro Checkbox, RadioGroup, Select & WAI-ARIA 1.2 tree audit rules (ADR-095)', async () => {
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (sel: string) => TestDomEl | null;
    querySelectorAll: (sel: string) => TestDomEl[];
    dispatch: (type: string, ev?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };

  // 1. Checkbox label association, description aria-describedby & reactive toggle
  const chkSig = signal(false);
  const chkTree = h(Checkbox, {
    id: 'chk93',
    label: 'Enable strict mode',
    description: 'Blocks unverified deploys',
    checked: chkSig,
  });
  const chkSsr = renderViewToString(chkTree).html;
  assert.ok(chkSsr.includes('type="checkbox"'));
  assert.ok(chkSsr.includes('for="chk93"'));
  assert.ok(chkSsr.includes('aria-describedby="chk93-desc"'));
  assert.equal(auditRenderTreeA11y(chkTree).passed, true);

  const dom = createTestDom();
  const chkHost = dom.document.createElement('div') as unknown as TestDomEl;
  const chkMount = mountView(chkHost, chkTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  chkHost.querySelector('input')!.dispatch('change', { target: { checked: true } });
  await nextTick();
  assert.equal(chkSig.get(), true);
  chkMount.unmount();

  // 2. RadioGroup semantic fieldset/legend & reactive selection
  const rgSig = signal('free');
  const rgTree = h(RadioGroup, {
    legend: 'Plan tier',
    name: 'plan',
    value: rgSig,
    description: 'Choose billing tier',
    options: [
      { value: 'free', label: 'Core' },
      { value: 'pro', label: 'Pro' },
      { value: 'ent', label: 'Enterprise', disabled: true },
    ],
  });
  const rgSsr = renderViewToString(rgTree).html;
  assert.ok(rgSsr.includes('<fieldset'));
  assert.ok(rgSsr.includes('<legend'));
  assert.ok(rgSsr.includes('type="radio"'));
  assert.ok(rgSsr.includes('name="plan"'));
  assert.equal(auditRenderTreeA11y(rgTree).passed, true);

  const rgHost = dom.document.createElement('div') as unknown as TestDomEl;
  const rgMount = mountView(rgHost, rgTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  rgHost.querySelectorAll('input')[1]!.dispatch('change');
  await nextTick();
  assert.equal(rgSig.get(), 'pro');
  rgHost.querySelectorAll('input')[2]!.dispatch('change');
  await nextTick();
  assert.equal(rgSig.get(), 'pro');
  rgMount.unmount();

  // 3. Select label association, placeholder & error aria-invalid/role=alert
  const selSig = signal('staging');
  const errSig = signal('Required region');
  const selTree = h(Select, {
    id: 'sel93',
    label: 'Target env',
    placeholder: 'Pick env',
    value: selSig,
    error: errSig,
    options: [
      { value: 'staging', label: 'Staging' },
      { value: 'prod', label: 'Production' },
    ],
  });
  const selSsr = renderViewToString(selTree).html;
  assert.ok(selSsr.includes('for="sel93"'));
  assert.ok(selSsr.includes('aria-invalid="true"'));
  assert.ok(selSsr.includes('aria-describedby="sel93-err"'));
  assert.ok(selSsr.includes('role="alert"'));
  assert.ok(selSsr.includes('Required region'));
  assert.equal(auditRenderTreeA11y(selTree).passed, true);

  const selHost = dom.document.createElement('div') as unknown as TestDomEl;
  const selMount = mountView(selHost, selTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  selHost.querySelector('select')!.dispatch('change', { target: { value: 'prod' } });
  await nextTick();
  assert.equal(selSig.get(), 'prod');
  errSig.set('');
  await nextTick();
  assert.equal(selHost.textContent?.includes('Required region'), false);
  selMount.unmount();

  // 4. Expanded auditRenderTreeA11y WAI-ARIA 1.2 checks
  const badTree = h(
    Fragment,
    null,
    h('input', { type: 'text', role: 'combobox', 'aria-label': 'Broken combobox' }),
    h('div', { role: 'progressbar' }),
    h('button', { type: 'button', role: 'switch' }, 'Toggle'),
    h('div', { role: 'listbox' })
  );
  const badReport = auditRenderTreeA11y(badTree);
  assert.equal(badReport.passed, false);
  const badCodes = badReport.issues.map((i) => i.code);
  assert.ok(badCodes.includes('COMBOBOX_MISSING_CONTROLS'));
  assert.ok(badCodes.includes('PROGRESSBAR_MISSING_LABEL'));
  assert.ok(badCodes.includes('SWITCH_MISSING_CHECKED'));
  assert.ok(badCodes.includes('LISTBOX_MISSING_LABEL'));
});

test('Phase 94: @valdevra/core/ui subpath Badge, Card, Avatar, Textarea, Slider & Popover (ADR-096)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    value?: string;
    focus?: () => void;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Badge & Card semantic rendering + a11y
  const badgeCardTree = h(
    Card,
    {
      as: 'article',
      ariaLabel: 'Deployment status card',
      header: h(Badge, { tone: 'success', dot: true }, 'Live'),
      footer: h('span', null, 'v1.1.1'),
    },
    h('p', null, 'All edge nodes healthy.')
  );
  const bcSsr = renderViewToString(badgeCardTree).html;
  assert.ok(bcSsr.includes('<article'));
  assert.ok(bcSsr.includes('data-vwf-badge="success"'));
  assert.ok(bcSsr.includes('aria-hidden="true"'));
  assert.ok(bcSsr.includes('All edge nodes healthy.'));
  assert.equal(auditRenderTreeA11y(badgeCardTree).passed, true);

  // 2. Avatar initials helper + URL sanitization + presence status
  assert.equal(computeAvatarInitials('Valdevra Core'), 'VC');
  assert.equal(computeAvatarInitials('ada'), 'AD');
  assert.equal(computeAvatarInitials('  '), '?');
  assert.equal(computeAvatarInitials('Alpha Beta Gamma', 3), 'ABG');

  const unsafeAvatar = h(Avatar, {
    name: 'Ada Lovelace',
    src: 'javascript:alert(1)',
    status: 'online',
  });
  const unsafeSsr = renderViewToString(unsafeAvatar).html;
  assert.equal(unsafeSsr.includes('javascript:'), false);
  assert.equal(unsafeSsr.includes('<img'), false);
  assert.ok(unsafeSsr.includes('>AL<'));
  assert.ok(unsafeSsr.includes('data-vwf-avatar-status="online"'));

  const svgDataAvatar = h(Avatar, {
    name: 'Grace Hopper',
    src: 'data:image/svg+xml;base64,PHN2Zz4=',
  });
  assert.equal(renderViewToString(svgDataAvatar).html.includes('<img'), false);

  const safeAvatar = h(Avatar, {
    name: 'Grace Hopper',
    src: 'https://example.com/grace.png',
    alt: 'Grace Hopper portrait',
  });
  const safeSsr = renderViewToString(safeAvatar).html;
  assert.ok(safeSsr.includes('src="https://example.com/grace.png"'));
  assert.ok(safeSsr.includes('alt="Grace Hopper portrait"'));
  assert.equal(auditRenderTreeA11y(safeAvatar).passed, true);

  // 3. Textarea controlled value, maxLength clamp, live count & error alert
  const noteSig = signal('Init');
  const noteErr = signal('Too short');
  const taTree = h(Textarea, {
    id: 'ta94',
    label: 'Release notes',
    value: noteSig,
    maxLength: 8,
    showCount: true,
    description: 'Short summary',
    error: noteErr,
  });
  const taSsr = renderViewToString(taTree).html;
  assert.ok(taSsr.includes('for="ta94"'));
  assert.ok(taSsr.includes('4/8'));
  assert.ok(taSsr.includes('aria-invalid="true"'));
  assert.ok(taSsr.includes('aria-describedby="ta94-desc ta94-err"'));
  assert.ok(taSsr.includes('role="alert"'));
  assert.equal(auditRenderTreeA11y(taTree).passed, true);

  const taHost = dom.document.createElement('div') as unknown as TestDomEl;
  const taMount = mountView(taHost, taTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  taHost.querySelector('textarea')!.dispatch('input', { target: { value: '1234567890' } });
  await nextTick();
  assert.equal(noteSig.get(), '12345678');
  assert.ok(taHost.textContent?.includes('8/8'));
  noteErr.set('');
  await nextTick();
  assert.equal(taHost.textContent?.includes('Too short'), false);
  taMount.unmount();

  // 4. Slider clamping helper + reactive <output>
  assert.equal(clampSliderValue(150, 0, 100, 10), 100);
  assert.equal(clampSliderValue(-5, 0, 100, 10), 0);
  assert.equal(clampSliderValue(24, 0, 100, 10), 20);
  assert.equal(clampSliderValue(Number.NaN, 10, 50, 5), 10);
  assert.equal(clampSliderValue(0.34, 0, 1, 0.1), 0.3);

  const sliderSig = signal(40);
  const sliderTree = h(Slider, {
    id: 'sl94',
    label: 'Traffic split',
    value: sliderSig,
    min: 0,
    max: 100,
    step: 10,
    formatValue: (v) => `${v}%`,
  });
  const sliderSsr = renderViewToString(sliderTree).html;
  assert.ok(sliderSsr.includes('for="sl94"'));
  assert.ok(sliderSsr.includes('<output'));
  assert.ok(sliderSsr.includes('40%'));
  assert.equal(auditRenderTreeA11y(sliderTree).passed, true);

  const slHost = dom.document.createElement('div') as unknown as TestDomEl;
  const slMount = mountView(slHost, sliderTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  slHost.querySelector('input')!.dispatch('input', { target: { value: '73' } });
  await nextTick();
  assert.equal(sliderSig.get(), 70);
  assert.ok(slHost.textContent?.includes('70%'));
  slMount.unmount();

  // 5. Popover click toggle + Escape focus restoration + aria wiring
  const popOpen = signal(false);
  const popTree = h(
    Popover,
    {
      open: popOpen,
      triggerLabel: 'More info',
      placement: 'bottom-end',
      ariaLabel: 'Info popover',
    },
    h('p', null, 'Popover body copy')
  );
  const popSsr = renderViewToString(popTree).html;
  assert.ok(popSsr.includes('aria-expanded="false"'));
  assert.ok(popSsr.includes('aria-haspopup="dialog"'));
  assert.ok(popSsr.includes('data-vwf-popover="bottom-end"'));
  assert.equal(auditRenderTreeA11y(popTree).passed, true);

  const popHost = dom.document.createElement('div') as unknown as TestDomEl;
  const popMount = mountView(popHost, popTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const popBtn = popHost.querySelector('button')!;
  popBtn.dispatch('click');
  await nextTick();
  assert.equal(popOpen.get(), true);
  assert.equal(popBtn.getAttribute('aria-expanded'), 'true');
  assert.ok(popHost.textContent?.includes('Popover body copy'));
  popBtn.dispatch('click');
  await nextTick();
  assert.equal(popOpen.get(), false);
  assert.equal(popBtn.getAttribute('aria-expanded'), 'false');
  popMount.unmount();
});

test('Phase 95: @valdevra/core/ui Separator, Collapsible, NumberInput, TagInput & Stepper (ADR-097)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Separator (semantic vs decorative)
  const sepSem = renderViewToString(h(Separator, { orientation: 'vertical' })).html;
  assert.ok(sepSem.includes('role="separator"'));
  assert.ok(sepSem.includes('aria-orientation="vertical"'));
  const sepDec = renderViewToString(h(Separator, { decorative: true })).html;
  assert.ok(sepDec.includes('role="none"'));
  assert.ok(sepDec.includes('aria-hidden="true"'));

  // 2. Collapsible controlled open/close & aria-controls
  const colOpen = signal(false);
  const colTree = h(
    Collapsible,
    { id: 'col95', open: colOpen, triggerLabel: 'Details' },
    h('p', null, 'Expanded content')
  );
  const colSsr = renderViewToString(colTree).html;
  assert.ok(colSsr.includes('aria-expanded="false"'));
  assert.ok(colSsr.includes('aria-controls="col95-panel"'));
  assert.equal(colSsr.includes('Expanded content'), false);
  assert.equal(auditRenderTreeA11y(colTree).passed, true);

  const colHost = dom.document.createElement('div') as unknown as TestDomEl;
  const colMount = mountView(colHost, colTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  colHost.querySelector('button')!.dispatch('click');
  await nextTick();
  assert.equal(colOpen.get(), true);
  assert.ok(colHost.textContent?.includes('Expanded content'));
  colMount.unmount();

  // 3. NumberInput clamping + increment/decrement + keyboard ArrowUp/End/Home
  assert.equal(clampNumberInputValue(15, 1, 10, 1), 10);
  assert.equal(clampNumberInputValue(-2, 1, 10, 1), 1);
  assert.equal(clampNumberInputValue(Number.NaN, 5, 10, 1), 5);
  assert.equal(clampNumberInputValue(1.234, 0, 5, 0.1), 1.2);

  const numSig = signal(2);
  const numTree = h(NumberInput, { id: 'num95', label: 'Replicas', value: numSig, min: 1, max: 4, step: 1 });
  assert.equal(auditRenderTreeA11y(numTree).passed, true);
  const numHost = dom.document.createElement('div') as unknown as TestDomEl;
  const numMount = mountView(numHost, numTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const numBtns = numHost.querySelectorAll('button');
  numBtns[1]!.dispatch('click');
  await nextTick();
  assert.equal(numSig.get(), 3);
  const numInput = numHost.querySelector('input')!;
  numInput.dispatch('keydown', { key: 'End', preventDefault: () => {} });
  await nextTick();
  assert.equal(numSig.get(), 4);
  numInput.dispatch('keydown', { key: 'Home', preventDefault: () => {} });
  await nextTick();
  assert.equal(numSig.get(), 1);
  numBtns[0]!.dispatch('click');
  await nextTick();
  assert.equal(numSig.get(), 1);
  numMount.unmount();

  // 4. TagInput normalize helper, duplicate guard, add/remove & Backspace
  assert.equal(normalizeTag('  Edge   SSR  '), 'Edge SSR');
  assert.equal(normalizeTag('abcdef', 3), 'abc');
  assert.equal(normalizeTag('   '), '');

  const tagsSig = signal(['edge']);
  const tagTree = h(TagInput, { id: 'tag95', label: 'Labels', tags: tagsSig, maxTags: 3 });
  assert.equal(auditRenderTreeA11y(tagTree).passed, true);
  const tagHost = dom.document.createElement('div') as unknown as TestDomEl;
  const tagMount = mountView(tagHost, tagTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const tagInput = tagHost.querySelector('input')!;
  tagInput.dispatch('input', { target: { value: 'ssr,EDGE,' } });
  await nextTick();
  assert.deepEqual(tagsSig.get(), ['edge', 'ssr']);
  tagInput.dispatch('keydown', { key: 'Backspace' });
  await nextTick();
  assert.deepEqual(tagsSig.get(), ['edge']);
  tagHost.querySelector('button')!.dispatch('click');
  await nextTick();
  assert.deepEqual(tagsSig.get(), []);
  tagMount.unmount();

  // 5. Stepper aria-current="step", states & click navigation
  const stepSig = signal(1);
  const stepTree = h(Stepper, {
    ariaLabel: 'Pipeline steps',
    activeIndex: stepSig,
    allowClick: true,
    steps: [
      { id: 'build', label: 'Build' },
      { id: 'verify', label: 'Verify' },
      { id: 'ship', label: 'Ship', disabled: true },
    ],
  });
  const stepSsr = renderViewToString(stepTree).html;
  assert.ok(stepSsr.includes('aria-current="step"'));
  assert.ok(stepSsr.includes('data-state="completed"'));
  assert.ok(stepSsr.includes('data-state="upcoming"'));
  assert.equal(auditRenderTreeA11y(stepTree).passed, true);

  const stepHost = dom.document.createElement('div') as unknown as TestDomEl;
  const stepMount = mountView(stepHost, stepTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const stepBtns = stepHost.querySelectorAll('button');
  stepBtns[2]!.dispatch('click');
  await nextTick();
  assert.equal(stepSig.get(), 1);
  stepBtns[0]!.dispatch('click');
  await nextTick();
  assert.equal(stepSig.get(), 0);
  stepMount.unmount();
});

test('Phase 96: @valdevra/core/ui EmptyState, CopyButton, Rating, CommandList & SplitPane (ADR-098)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Pure helpers
  assert.equal(clampRatingValue(Number.NaN, 5), 0);
  assert.equal(clampRatingValue(7.2, 5), 5);
  assert.equal(clampRatingValue(-3, 5), 0);
  assert.equal(clampRatingValue(3.6, 5), 4);
  assert.equal(clampRatingValue(9, 20), 9);

  assert.equal(clampSplitRatio(Number.NaN, 20, 80), 50);
  assert.equal(clampSplitRatio(10, 30, 70), 30);
  assert.equal(clampSplitRatio(99, 30, 70), 70);
  assert.equal(clampSplitRatio(42.36, 20, 80), 42.4);

  const cmdItems = [
    { id: 'build', label: 'Build packages', group: 'CLI', keywords: ['compile', 'dist'] },
    { id: 'doctor', label: 'Run doctor', group: 'Audit', disabled: true },
    { id: 'deploy', label: 'Deploy edge', group: 'Release', keywords: ['ship'] },
  ];
  assert.equal(filterCommandItems(cmdItems, '').length, 3);
  assert.deepEqual(filterCommandItems(cmdItems, 'COMP').map((i) => i.id), ['build']);
  assert.deepEqual(filterCommandItems(cmdItems, 'audit').map((i) => i.id), ['doctor']);
  assert.equal(filterCommandItems(cmdItems, 'nomatch').length, 0);

  // 2. EmptyState SSR & live region
  const emptyTree = h(EmptyState, {
    live: true,
    headingTag: 'h2',
    title: 'No results',
    description: 'Try a broader search term.',
    icon: '[]',
    actions: h('button', { type: 'button' }, 'Reset'),
  });
  const emptySsr = renderViewToString(emptyTree).html;
  assert.ok(emptySsr.includes('role="status"'));
  assert.ok(emptySsr.includes('aria-live="polite"'));
  assert.ok(emptySsr.includes('<h2>No results</h2>'));
  assert.equal(auditRenderTreeA11y(emptyTree).passed, true);

  // 3. CopyButton copies text via clipboard API, reports copied/error, and cleans up timer
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let copiedText = '';
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (text: string) => {
          copiedText = text;
        },
      },
    },
  });
  try {
    const copyTree = h(CopyButton, {
      value: 'npm run doctor',
      label: 'Copy cmd',
      copiedLabel: 'Copied cmd',
      resetMs: 5000,
    });
    const copyHost = dom.document.createElement('div') as unknown as TestDomEl;
    const copyMount = mountView(copyHost, copyTree, {
      document: dom.document as unknown as DomDocumentAdapter,
    });
    const copyBtn = copyHost.querySelector('button')!;
    assert.equal(copyBtn.getAttribute('aria-live'), 'polite');
    copyBtn.dispatch('click');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(copiedText, 'npm run doctor');
    assert.equal(copyBtn.getAttribute('data-vwf-copy-button'), 'copied');
    assert.equal(copyBtn.getAttribute('aria-label'), 'Copied cmd');
    copyMount.unmount();

    // Unavailable clipboard triggers failed state without throwing
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
    let copyErrSeen = false;
    const failHost = dom.document.createElement('div') as unknown as TestDomEl;
    const failMount = mountView(
      failHost,
      h(CopyButton, {
        value: 'x',
        resetMs: 0,
        onCopyError: () => {
          copyErrSeen = true;
        },
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    failHost.querySelector('button')!.dispatch('click');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(copyErrSeen, true);
    assert.equal(failHost.querySelector('button')!.getAttribute('data-vwf-copy-button'), 'failed');
    failMount.unmount();
  } finally {
    if (prevDescriptor) Object.defineProperty(globalThis, 'navigator', prevDescriptor);
    else delete (globalThis as Record<string, unknown>).navigator;
  }

  // 4. Rating radiogroup keyboard & readOnly guards
  const ratingSig = signal(2);
  const ratingTree = h(Rating, { label: 'Confidence', value: ratingSig, max: 5 });
  const ratingSsr = renderViewToString(ratingTree).html;
  assert.ok(ratingSsr.includes('role="radiogroup"'));
  assert.ok(ratingSsr.includes('aria-checked="true"'));
  assert.equal(auditRenderTreeA11y(ratingTree).passed, true);

  const ratingHost = dom.document.createElement('div') as unknown as TestDomEl;
  const ratingMount = mountView(ratingHost, ratingTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const stars = ratingHost.querySelectorAll('button');
  assert.equal(stars.length, 5);
  stars[1]!.dispatch('keydown', { key: 'ArrowRight' });
  await nextTick();
  assert.equal(ratingSig.get(), 3);
  stars[2]!.dispatch('keydown', { key: 'End' });
  await nextTick();
  assert.equal(ratingSig.get(), 5);
  stars[4]!.dispatch('keydown', { key: 'Home' });
  await nextTick();
  assert.equal(ratingSig.get(), 1);
  ratingMount.unmount();

  // Read-only rating ignores clicks
  const roSig = signal(4);
  const roHost = dom.document.createElement('div') as unknown as TestDomEl;
  const roMount = mountView(
    roHost,
    h(Rating, { label: 'Frozen rating', value: roSig, readOnly: true }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  roHost.querySelectorAll('button')[0]!.dispatch('click');
  await nextTick();
  assert.equal(roSig.get(), 4);
  roMount.unmount();

  // 5. CommandList filtering, disabled-skipping & Enter selection
  let selectedId = '';
  const cmdTree = h(CommandList, {
    label: 'Commands',
    items: cmdItems,
    onSelect: (item) => {
      selectedId = item.id;
    },
  });
  assert.equal(auditRenderTreeA11y(cmdTree).passed, true);
  const cmdHost = dom.document.createElement('div') as unknown as TestDomEl;
  const cmdMount = mountView(cmdHost, cmdTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const cmdInput = cmdHost.querySelector('input')!;
  assert.equal(cmdInput.getAttribute('role'), 'combobox');
  cmdInput.dispatch('keydown', { key: 'ArrowDown' });
  await nextTick();
  // Should skip disabled index 1 ('doctor') and land on index 2 ('deploy')
  cmdInput.dispatch('keydown', { key: 'Enter' });
  await nextTick();
  assert.equal(selectedId, 'deploy');

  cmdInput.dispatch('input', { target: { value: 'zzzz' } });
  await nextTick();
  assert.ok(cmdHost.textContent?.includes('No matching commands.'));
  cmdMount.unmount();

  // 6. SplitPane separator ARIA & keyboard resizing
  const splitSig = signal(50);
  const splitTree = h(SplitPane, {
    orientation: 'horizontal',
    ratio: splitSig,
    minRatio: 30,
    maxRatio: 70,
    step: 5,
    ariaLabel: 'Resize panes',
    primary: h('div', null, 'Left'),
    secondary: h('div', null, 'Right'),
  });
  const splitSsr = renderViewToString(splitTree).html;
  assert.ok(splitSsr.includes('role="separator"'));
  assert.ok(splitSsr.includes('aria-valuenow="50"'));
  assert.equal(auditRenderTreeA11y(splitTree).passed, true);

  const splitHost = dom.document.createElement('div') as unknown as TestDomEl;
  const splitMount = mountView(splitHost, splitTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const sep = splitHost.querySelector('[role="separator"]')!;
  sep.dispatch('keydown', { key: 'ArrowRight' });
  await nextTick();
  assert.equal(splitSig.get(), 55);
  assert.equal(sep.getAttribute('aria-valuenow'), '55');
  sep.dispatch('keydown', { key: 'End' });
  await nextTick();
  assert.equal(splitSig.get(), 70);
  sep.dispatch('keydown', { key: 'Home' });
  await nextTick();
  assert.equal(splitSig.get(), 30);
  splitMount.unmount();
});

test('Phase 97: @valdevra/core/ui SegmentedControl, StatCard, Timeline, FileDropzone & PasswordInput (ADR-099)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Pure helpers: validateDroppedFiles & scorePasswordStrength
  const files = [
    { name: 'ok.json', size: 120, type: 'application/json' },
    { name: 'big.json', size: 9999, type: 'application/json' },
    { name: 'bad.exe', size: 100, type: 'application/octet-stream' },
    { name: 'extra.json', size: 50, type: 'application/json' },
    { name: 'neg.json', size: -5, type: 'application/json' },
  ];
  const dropRes = validateDroppedFiles(files, { accept: '.json,image/*', maxFiles: 1, maxSizeBytes: 500 });
  assert.deepEqual(dropRes.accepted.map((f) => f.name), ['ok.json']);
  assert.deepEqual(
    dropRes.rejected.map((r) => [r.file.name, r.reason]),
    [
      ['big.json', 'size'],
      ['bad.exe', 'type'],
      ['extra.json', 'count'],
      ['neg.json', 'size'],
    ]
  );

  assert.equal(scorePasswordStrength('').score, 0);
  assert.equal(scorePasswordStrength('').label, 'Empty');
  assert.equal(scorePasswordStrength('abc').label, 'Weak');
  assert.equal(scorePasswordStrength('abc123').label, 'Weak');
  assert.equal(scorePasswordStrength('Abcdef12').label, 'Fair');
  assert.equal(scorePasswordStrength('Abcdef1234').label, 'Good');
  assert.equal(scorePasswordStrength('Abcdef1234!').label, 'Strong');

  // 2. SegmentedControl radiogroup keyboard nav & disabled skipping
  const segSig = signal('24h');
  const segTree = h(SegmentedControl, {
    label: 'Window',
    value: segSig,
    options: [
      { value: '24h', label: '24h' },
      { value: 'locked', label: 'Locked', disabled: true },
      { value: '7d', label: '7d' },
      { value: '30d', label: '30d' },
    ],
  });
  const segSsr = renderViewToString(segTree).html;
  assert.ok(segSsr.includes('role="radiogroup"'));
  assert.ok(segSsr.includes('aria-checked="true"'));
  assert.equal(auditRenderTreeA11y(segTree).passed, true);

  const segHost = dom.document.createElement('div') as unknown as TestDomEl;
  const segMount = mountView(segHost, segTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const segBtns = segHost.querySelectorAll('button');
  assert.equal(segBtns.length, 4);
  // ArrowRight from index 0 skips disabled index 1 -> lands on index 2 ('7d')
  segBtns[0]!.dispatch('keydown', { key: 'ArrowRight' });
  await nextTick();
  assert.equal(segSig.get(), '7d');
  assert.equal(segBtns[2]!.getAttribute('aria-checked'), 'true');
  segBtns[2]!.dispatch('keydown', { key: 'End' });
  await nextTick();
  assert.equal(segSig.get(), '30d');
  segBtns[3]!.dispatch('keydown', { key: 'Home' });
  await nextTick();
  assert.equal(segSig.get(), '24h');
  segMount.unmount();

  // 3. StatCard semantic SSR & accessible trend text
  const statVal = signal('99.4%');
  const statTree = h(StatCard, {
    label: 'Edge cache hit rate',
    value: statVal,
    trend: 'up',
    delta: '+0.6%',
    description: 'Rolling 7-day average',
  });
  const statSsr = renderViewToString(statTree).html;
  assert.ok(statSsr.includes('data-trend="up"'));
  assert.ok(statSsr.includes('aria-label="Increased by +0.6%"'));
  assert.ok(statSsr.includes('99.4%'));
  assert.equal(auditRenderTreeA11y(statTree).passed, true);

  // 4. Timeline semantic <ol>, aria-current="step", control-char dateTime guard
  const timelineTree = h(Timeline, {
    ariaLabel: 'Release events',
    items: [
      { id: '1', title: 'Built', timestamp: '09:00', dateTime: '2026-12-21T09:00Z', status: 'complete' },
      { id: '2', title: 'Verifying', timestamp: '09:05', dateTime: 'bad\nvalue', status: 'active' },
      { id: '3', title: 'Publish', status: 'pending' },
    ],
  });
  const tlSsr = renderViewToString(timelineTree).html;
  assert.ok(tlSsr.includes('<ol'));
  assert.ok(tlSsr.includes('aria-current="step"'));
  assert.ok(tlSsr.includes('datetime="2026-12-21T09:00Z"') || tlSsr.includes('dateTime="2026-12-21T09:00Z"'));
  assert.equal(tlSsr.includes('bad\nvalue'), false);
  assert.equal(auditRenderTreeA11y(timelineTree).passed, true);

  // 5. FileDropzone accepted/rejected handling & zero nested interactive a11y
  let acceptedNames: string[] = [];
  let rejectedCount = 0;
  const dropTree = h(FileDropzone, {
    id: 'dz97',
    label: 'Pick JSON',
    accept: '.json',
    maxFiles: 1,
    maxSizeBytes: 500,
    hint: 'Up to 500 bytes',
    onFilesAccepted: (list) => {
      acceptedNames = list.map((f) => f.name);
    },
    onFilesRejected: (rej) => {
      rejectedCount = rej.length;
    },
  });
  assert.equal(auditRenderTreeA11y(dropTree).passed, true);
  const dropHost = dom.document.createElement('div') as unknown as TestDomEl;
  const dropMount = mountView(dropHost, dropTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const dropRoot = dropHost.querySelector('[data-vwf-file-dropzone]')!;
  dropRoot.dispatch('dragover', { preventDefault: () => {} });
  await nextTick();
  assert.equal(dropRoot.getAttribute('data-dragging'), 'true');
  dropRoot.dispatch('drop', {
    preventDefault: () => {},
    dataTransfer: {
      files: [
        { name: 'cfg.json', size: 100, type: 'application/json' },
        { name: 'bad.sh', size: 50, type: 'text/plain' },
      ],
    },
  });
  await nextTick();
  assert.equal(dropRoot.getAttribute('data-dragging'), 'false');
  assert.deepEqual(acceptedNames, ['cfg.json']);
  assert.equal(rejectedCount, 1);
  assert.equal(dropHost.querySelector('#dz97-status')!.getAttribute('role'), 'alert');
  dropMount.unmount();

  // 6. PasswordInput toggle visibility, strength progressbar & error alert
  const pwSig = signal('abc');
  const pwTree = h(PasswordInput, {
    id: 'pw97',
    label: 'Token',
    value: pwSig,
    showStrength: true,
    error: 'Too short',
  });
  assert.equal(auditRenderTreeA11y(pwTree).passed, true);
  const pwHost = dom.document.createElement('div') as unknown as TestDomEl;
  const pwMount = mountView(pwHost, pwTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const pwInput = pwHost.querySelector('input')!;
  const pwToggle = pwHost.querySelector('button')!;
  const pwBar = pwHost.querySelector('[role="progressbar"]')!;
  assert.equal(pwInput.getAttribute('type'), 'password');
  assert.equal(pwInput.getAttribute('aria-invalid'), 'true');
  assert.equal(pwBar.getAttribute('aria-valuetext'), 'Weak');
  pwToggle.dispatch('click');
  await nextTick();
  assert.equal(pwInput.getAttribute('type'), 'text');
  assert.equal(pwToggle.getAttribute('aria-pressed'), 'true');
  pwInput.dispatch('input', { target: { value: 'StrongPass123!' } });
  await nextTick();
  assert.equal(pwBar.getAttribute('aria-valuetext'), 'Strong');
  assert.equal(pwBar.getAttribute('aria-valuenow'), '4');
  pwMount.unmount();
});

test('Phase 98: @valdevra/core/ui Kbd, Banner, AvatarGroup, CodeBlock & TreeView (ADR-100)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Kbd string & array forms
  const kbdStr = renderViewToString(h(Kbd, { keys: 'Ctrl+Shift+P' })).html;
  assert.ok(kbdStr.includes('<kbd>Ctrl</kbd>'));
  assert.ok(kbdStr.includes('<kbd>Shift</kbd>'));
  assert.ok(kbdStr.includes('<kbd>P</kbd>'));
  const kbdArr = renderViewToString(h(Kbd, { keys: ['⌘', 'K'], separator: '' })).html;
  assert.ok(kbdArr.includes('<kbd>⌘</kbd><kbd>K</kbd>'));

  // 2. Banner tones & dismissal
  const openSig = signal(true);
  let dismissed = false;
  const bannerTree = h(Banner, {
    tone: 'warning',
    title: 'Maintenance:',
    message: 'Rolling restart in progress.',
    open: openSig,
    dismissible: true,
    onDismiss: () => {
      dismissed = true;
    },
  });
  const bannerSsr = renderViewToString(bannerTree).html;
  assert.ok(bannerSsr.includes('role="alert"'));
  assert.ok(bannerSsr.includes('Maintenance:'));
  assert.equal(auditRenderTreeA11y(bannerTree).passed, true);

  const bHost = dom.document.createElement('div') as unknown as TestDomEl;
  const bMount = mountView(bHost, bannerTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  bHost.querySelector('button')!.dispatch('click');
  await nextTick();
  assert.equal(openSig.get(), false);
  assert.equal(dismissed, true);
  bMount.unmount();

  // 3. AvatarGroup max clamping & overflow indicator
  const grpTree = h(AvatarGroup, {
    max: 2,
    label: 'Team',
    items: [
      { name: 'Ada Lovelace' },
      { name: 'Grace Hopper' },
      { name: 'Alan Turing' },
      { name: 'Linus Torvalds' },
    ],
  });
  const grpSsr = renderViewToString(grpTree).html;
  assert.ok(grpSsr.includes('role="group"'));
  assert.ok(grpSsr.includes('+2'));
  assert.ok(grpSsr.includes('2 more members'));
  assert.equal(auditRenderTreeA11y(grpTree).passed, true);

  // 4. CodeBlock XSS-safe plain text, line numbers & CopyButton
  const codeTree = h(CodeBlock, {
    filename: 'xss.ts',
    language: 'ts',
    showLineNumbers: true,
    code: '<script>alert(1)</script>\nexport const safe = true;',
  });
  const codeSsr = renderViewToString(codeTree).html;
  assert.ok(codeSsr.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(codeSsr.includes('<script>alert(1)</script>'), false);
  assert.ok(codeSsr.includes('data-vwf-copy-button'));
  assert.equal(auditRenderTreeA11y(codeTree).passed, true);

  // 5. flattenVisibleTreeNodes helper + TreeView keyboard expand/collapse/select
  const treeData = [
    {
      id: 'core',
      label: '@valdevra/core',
      children: [
        { id: 'ui', label: 'ui.ts' },
        { id: 'view', label: 'view.ts' },
      ],
    },
    { id: 'server', label: '@valdevra/server' },
  ];
  assert.deepEqual(
    flattenVisibleTreeNodes(treeData, new Set()).map((x) => [x.node.id, x.level, x.setSize, x.posInSet]),
    [
      ['core', 1, 2, 1],
      ['server', 1, 2, 2],
    ]
  );
  assert.deepEqual(
    flattenVisibleTreeNodes(treeData, new Set(['core'])).map((x) => [x.node.id, x.level]),
    [
      ['core', 1],
      ['ui', 2],
      ['view', 2],
      ['server', 1],
    ]
  );

  const selectedSig = signal('');
  const tvTree = h(TreeView, {
    ariaLabel: 'Files',
    items: treeData,
    selectedId: selectedSig,
  });
  assert.equal(auditRenderTreeA11y(tvTree).passed, true);
  const tvHost = dom.document.createElement('div') as unknown as TestDomEl;
  const tvMount = mountView(tvHost, tvTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  let items = tvHost.querySelectorAll('[role="treeitem"]');
  assert.equal(items.length, 2);
  assert.equal(items[0]!.getAttribute('aria-expanded'), 'false');
  items[0]!.dispatch('keydown', { key: 'ArrowRight' });
  await nextTick();
  items = tvHost.querySelectorAll('[role="treeitem"]');
  assert.equal(items.length, 4);
  assert.equal(items[0]!.getAttribute('aria-expanded'), 'true');
  items[1]!.dispatch('keydown', { key: 'Enter' });
  await nextTick();
  assert.equal(selectedSig.get(), 'ui');
  items[1]!.dispatch('keydown', { key: 'ArrowLeft' });
  await nextTick();
  items[0]!.dispatch('keydown', { key: 'ArrowLeft' });
  await nextTick();
  items = tvHost.querySelectorAll('[role="treeitem"]');
  assert.equal(items.length, 2);
  tvMount.unmount();
});

test('Phase 99: @valdevra/core/ui DescriptionList, FilterChips, ColorSwatchPicker, MeterBar & PinInput (ADR-101)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Pure helpers
  assert.equal(clampBarPercent(Number.NaN, 100), 0);
  assert.equal(clampBarPercent(-10, 100), 0);
  assert.equal(clampBarPercent(45, 90), 50);
  assert.equal(clampBarPercent(120, 90), 100);
  assert.equal(normalizePinCode('12a-34b56', 4, 'numeric'), '1234');
  assert.equal(normalizePinCode('a1-b2c3', 4, 'alphanumeric'), 'A1B2');

  // 2. DescriptionList semantic <dl>/<dt>/<dd>
  const dlTree = h(DescriptionList, {
    ariaLabel: 'Release details',
    columns: 2,
    items: [
      { term: 'Version', description: '1.1.1' },
      { term: 'Components', description: '52' },
    ],
  });
  const dlSsr = renderViewToString(dlTree).html;
  assert.ok(dlSsr.includes('<dl'));
  assert.ok(dlSsr.includes('<dt>Version</dt>'));
  assert.ok(dlSsr.includes('<dd'));
  assert.equal(auditRenderTreeA11y(dlTree).passed, true);

  // 3. FilterChips multi-select toggle & maxSelected cap
  const chipSig = signal(['ssr']);
  const chipTree = h(FilterChips, {
    label: 'Targets',
    selected: chipSig,
    maxSelected: 2,
    options: [
      { value: 'ssr', label: 'SSR' },
      { value: 'edge', label: 'Edge' },
      { value: 'isr', label: 'ISR' },
    ],
  });
  assert.equal(auditRenderTreeA11y(chipTree).passed, true);
  const chipHost = dom.document.createElement('div') as unknown as TestDomEl;
  const chipMount = mountView(chipHost, chipTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const chips = chipHost.querySelectorAll('button');
  assert.equal(chips[0]!.getAttribute('aria-pressed'), 'true');
  chips[1]!.dispatch('click');
  await nextTick();
  assert.deepEqual(chipSig.get(), ['ssr', 'edge']);
  // maxSelected = 2 prevents adding a third chip
  chips[2]!.dispatch('click');
  await nextTick();
  assert.deepEqual(chipSig.get(), ['ssr', 'edge']);
  // toggling off allows selecting another
  chips[0]!.dispatch('click');
  await nextTick();
  assert.deepEqual(chipSig.get(), ['edge']);
  chipMount.unmount();

  // 4. ColorSwatchPicker filters unsafe CSS colors & supports ArrowRight
  const colorSig = signal('#2563eb');
  const swatchTree = h(ColorSwatchPicker, {
    label: 'Theme accent',
    value: colorSig,
    options: [
      { value: '#2563eb', label: 'Blue' },
      { value: 'url(javascript:alert(1))', label: 'Evil' },
      { value: '#059669', label: 'Emerald' },
    ],
  });
  assert.equal(auditRenderTreeA11y(swatchTree).passed, true);
  const swHost = dom.document.createElement('div') as unknown as TestDomEl;
  const swMount = mountView(swHost, swatchTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const swatches = swHost.querySelectorAll('button');
  assert.equal(swatches.length, 2); // unsafe color filtered out
  swatches[0]!.dispatch('keydown', { key: 'ArrowRight' });
  await nextTick();
  assert.equal(colorSig.get(), '#059669');
  assert.equal(swatches[1]!.getAttribute('aria-checked'), 'true');
  swMount.unmount();

  // 5. MeterBar progressbar ARIA & dynamic signal update
  const meterVal = signal(45);
  const meterTree = h(MeterBar, { label: 'Budget', value: meterVal, max: 90, unit: ' KB' });
  assert.equal(auditRenderTreeA11y(meterTree).passed, true);
  const mHost = dom.document.createElement('div') as unknown as TestDomEl;
  const mMount = mountView(mHost, meterTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const bar = mHost.querySelector('[role="progressbar"]')!;
  assert.equal(bar.getAttribute('aria-valuenow'), '45');
  assert.equal(bar.getAttribute('aria-valuetext'), '45 KB of 90 KB');
  meterVal.set(60);
  await nextTick();
  assert.equal(bar.getAttribute('aria-valuenow'), '60');
  mMount.unmount();

  // 6. PinInput paste distribution & onComplete callback
  let completed = '';
  const pinSig = signal('');
  const pinTree = h(PinInput, {
    id: 'pin99',
    label: 'OTP',
    length: 4,
    value: pinSig,
    onComplete: (code) => {
      completed = code;
    },
  });
  assert.equal(auditRenderTreeA11y(pinTree).passed, true);
  const pinHost = dom.document.createElement('div') as unknown as TestDomEl;
  const pinMount = mountView(pinHost, pinTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const pinSlots = pinHost.querySelectorAll('input');
  assert.equal(pinSlots.length, 4);
  pinSlots[0]!.dispatch('input', { target: { value: '98-76' } });
  await nextTick();
  assert.equal(pinSig.get(), '9876');
  assert.equal(completed, '9876');
  pinMount.unmount();
});

test('Phase 100: auditRenderTreeA11y 17-rule WAI-ARIA 1.2 verification across @valdevra/core/ui (ADR-102)', () => {
  // 1. Negative checks: each new rule detects missing required ARIA semantics
  const rgBad = auditRenderTreeA11y(h('div', { role: 'radiogroup' }));
  assert.equal(rgBad.passed, false);
  assert.ok(rgBad.issues.some((i) => i.code === 'RADIOGROUP_MISSING_LABEL'));

  const treeBad = auditRenderTreeA11y(h('div', { role: 'tree' }));
  assert.equal(treeBad.passed, false);
  assert.ok(treeBad.issues.some((i) => i.code === 'TREE_MISSING_LABEL'));

  const treeItemBad = auditRenderTreeA11y(
    h('div', { role: 'tree', 'aria-label': 'Files' }, h('button', { type: 'button', role: 'treeitem' }, 'a.ts'))
  );
  assert.equal(treeItemBad.passed, false);
  assert.ok(treeItemBad.issues.some((i) => i.code === 'TREEITEM_MISSING_SELECTED'));

  const sepBad = auditRenderTreeA11y(h('div', { role: 'separator', tabIndex: 0 }));
  assert.equal(sepBad.passed, false);
  assert.ok(sepBad.issues.some((i) => i.code === 'SEPARATOR_MISSING_VALUENOW'));

  const meterBad = auditRenderTreeA11y(h('div', { role: 'meter' }));
  assert.equal(meterBad.passed, false);
  assert.ok(meterBad.issues.some((i) => i.code === 'METER_MISSING_LABEL'));

  // 2. Non-focusable decorative separator does NOT trigger SEPARATOR_MISSING_VALUENOW
  assert.equal(auditRenderTreeA11y(h(Separator, { orientation: 'horizontal' })).passed, true);

  // 3. Valid real @valdevra/core/ui components pass all 17 static WAI-ARIA 1.2 rules
  const kitCheck = [
    h(Rating, { label: 'Score', defaultValue: 3 }),
    h(SegmentedControl, { label: 'View', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }),
    h(ColorSwatchPicker, { label: 'Accent', options: [{ value: '#2563eb', label: 'Blue' }] }),
    h(TreeView, { ariaLabel: 'Packages', items: [{ id: 'c', label: 'core' }] }),
    h(SplitPane, { ariaLabel: 'Split', primary: h('p', null, 'L'), secondary: h('p', null, 'R') }),
    h(MeterBar, { label: 'Quota', value: 40, max: 100 }),
  ];
  for (const node of kitCheck) {
    const res = auditRenderTreeA11y(node);
    assert.equal(res.passed, true, `Unexpected A11y issues: ${JSON.stringify(res.issues)}`);
  }
});

test('Phase 101: @valdevra/core/ui Sparkline, InlineAlert, ToggleButton, SearchField & KeyValueEditor (ADR-103)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Pure helpers
  const emptyGeom = computeSparklineGeometry([Number.NaN, Number.POSITIVE_INFINITY]);
  assert.equal(emptyGeom.count, 0);
  assert.equal(emptyGeom.points, '');
  const singleGeom = computeSparklineGeometry([42], 120, 30);
  assert.equal(singleGeom.count, 1);
  assert.equal(singleGeom.latest, 42);
  const seriesGeom = computeSparklineGeometry([10, 20, 30], 100, 40, 4);
  assert.equal(seriesGeom.count, 3);
  assert.equal(seriesGeom.min, 10);
  assert.equal(seriesGeom.max, 30);
  assert.equal(seriesGeom.latest, 30);
  assert.ok(seriesGeom.points.split(' ').length === 3);

  assert.deepEqual(
    findDuplicateKeys([
      { key: ' API_KEY ' },
      { key: 'api_key' },
      { key: '' },
      { key: '   ' },
      { key: 'MODE' },
    ]),
    ['api_key']
  );

  // 2. Sparkline SVG rendering, unsafe stroke fallback & reactive updates
  const sparkSig = signal([10, 25, 15]);
  const sparkTree = h(Sparkline, {
    label: 'Throughput',
    values: sparkSig,
    stroke: 'url(javascript:alert(1))',
    showArea: true,
  });
  assert.equal(auditRenderTreeA11y(sparkTree).passed, true);
  const sparkSsr = renderViewToString(sparkTree).html;
  assert.ok(sparkSsr.includes('role="img"'));
  assert.ok(sparkSsr.includes('stroke="#2563eb"'));
  assert.ok(sparkSsr.includes('3 points, min 10, max 25, latest 15'));
  const sparkHost = dom.document.createElement('div') as unknown as TestDomEl;
  const sparkMount = mountView(sparkHost, sparkTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const svgEl = sparkHost.querySelector('svg')!;
  sparkSig.set([5, 50]);
  await nextTick();
  assert.ok(String(svgEl.getAttribute('aria-label')).includes('2 points, min 5, max 50, latest 50'));
  assert.ok(svgEl.querySelector('polyline')?.getAttribute('points')?.length);
  sparkMount.unmount();

  // 2b. Regression: reactive Show inside <svg> preserves SVG_NAMESPACE on updates
  const svgToggle = signal(true);
  const createdNS: Array<{ ns: string; tag: string }> = [];
  const nsDoc = {
    ...(dom.document as unknown as DomDocumentAdapter),
    createElementNS: (ns: string, tag: string) => {
      createdNS.push({ ns, tag });
      const el = dom.document.createElement(tag) as unknown as TestDomEl & { namespaceURI?: string };
      el.namespaceURI = ns;
      return el;
    },
  };
  const svgDynHost = dom.document.createElement('div') as unknown as TestDomEl;
  const svgDynMount = mountView(
    svgDynHost,
    h(
      'svg',
      { viewBox: '0 0 10 10', role: 'img', 'aria-label': 'Indicator' },
      Show({
        when: () => svgToggle.get(),
        children: () => h('circle', { cx: '5', cy: '5', r: '3' }),
        fallback: () => h('rect', { x: '2', y: '2', width: '6', height: '6' }),
      })
    ),
    { document: nsDoc }
  );
  svgToggle.set(false);
  await nextTick();
  const rectEl = svgDynHost.querySelector('rect') as unknown as { namespaceURI?: string } | null;
  assert.ok(rectEl);
  assert.equal(rectEl.namespaceURI, 'http://www.w3.org/2000/svg');
  assert.ok(createdNS.some((e) => e.tag === 'rect' && e.ns === 'http://www.w3.org/2000/svg'));
  svgDynMount.unmount();

  // 3. InlineAlert status vs alert semantics & action callback
  let retried = 0;
  const infoAlert = h(InlineAlert, { tone: 'info', title: 'Sync', message: 'Up to date' });
  const warnAlert = h(InlineAlert, {
    tone: 'danger',
    title: 'Error',
    message: 'Failed',
    actionLabel: 'Retry',
    onAction: () => {
      retried++;
    },
  });
  assert.ok(renderViewToString(infoAlert).html.includes('role="status"'));
  assert.ok(renderViewToString(warnAlert).html.includes('role="alert"'));
  assert.equal(auditRenderTreeA11y(warnAlert).passed, true);
  const iaHost = dom.document.createElement('div') as unknown as TestDomEl;
  const iaMount = mountView(iaHost, warnAlert, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  iaHost.querySelector('button')!.dispatch('click');
  assert.equal(retried, 1);
  iaMount.unmount();

  // 4. ToggleButton aria-pressed state & disabled guard
  const tSig = signal(false);
  const toggleTree = h(ToggleButton, {
    label: 'Watch mode',
    pressedLabel: 'Watching',
    unpressedLabel: 'Off',
    pressed: tSig,
  });
  assert.equal(auditRenderTreeA11y(toggleTree).passed, true);
  const tHost = dom.document.createElement('div') as unknown as TestDomEl;
  const tMount = mountView(tHost, toggleTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const tBtn = tHost.querySelector('button')!;
  assert.equal(tBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(tBtn.textContent, 'Off');
  tBtn.dispatch('click');
  await nextTick();
  assert.equal(tSig.get(), true);
  assert.equal(tBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(tBtn.textContent, 'Watching');
  tMount.unmount();

  // 5. SearchField landmark, Escape-to-clear, clear button & live match count
  const qSig = signal('edge');
  const sTree = h(SearchField, {
    label: 'Filter routes',
    value: qSig,
    resultCount: () => (qSig.get() ? 1 : 3),
  });
  assert.equal(auditRenderTreeA11y(sTree).passed, true);
  const sHost = dom.document.createElement('div') as unknown as TestDomEl;
  const sMount = mountView(sHost, sTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const sInput = sHost.querySelector('input')!;
  assert.equal(sHost.querySelector('[role="status"]')?.textContent, '1 match');
  sInput.dispatch('keydown', { key: 'Escape', preventDefault() {} });
  await nextTick();
  assert.equal(qSig.get(), '');
  assert.equal(sHost.querySelector('[role="status"]')?.textContent, '3 matches');
  sMount.unmount();

  // 6. KeyValueEditor add, duplicate-key alert, remove & maxRows guard
  const kvSig = signal([
    { id: 'r1', key: 'HOST', value: 'localhost' },
    { id: 'r2', key: 'host', value: '0.0.0.0' },
  ]);
  const kvTree = h(KeyValueEditor, { label: 'Env vars', rows: kvSig, maxRows: 3 });
  assert.equal(auditRenderTreeA11y(kvTree).passed, true);
  const kvHost = dom.document.createElement('div') as unknown as TestDomEl;
  const kvMount = mountView(kvHost, kvTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  assert.ok(kvHost.querySelector('[role="alert"]')?.textContent?.includes('host'));
  const buttons = kvHost.querySelectorAll('button');
  const addBtn = buttons[buttons.length - 1]!;
  addBtn.dispatch('click');
  await nextTick();
  assert.equal(kvSig.get().length, 3);
  assert.equal(addBtn.getAttribute('disabled'), '');
  // Remove first duplicate row
  kvHost.querySelector('button')!.dispatch('click');
  await nextTick();
  assert.equal(kvSig.get().length, 2);
  assert.equal(kvHost.querySelector('[role="alert"]'), null);
  kvMount.unmount();
});

test('Phase 102: @valdevra/core/ui ProgressRing, MultiSelect, Checklist, StatusDot & JsonViewer (ADR-104)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Pure helpers
  const ring = computeProgressRingMetrics(50, 100, 48, 4);
  assert.equal(ring.percent, 50);
  assert.ok(ring.dashOffset > 0 && ring.dashOffset < ring.circumference);
  assert.deepEqual(toggleMultiSelectValue(['a', 'a'], 'b', 2), ['a', 'b']);
  assert.deepEqual(toggleMultiSelectValue(['a', 'b'], 'c', 2), ['a', 'b']); // capped at maxSelected
  assert.deepEqual(toggleMultiSelectValue(['a', 'b'], 'a', 2), ['b']);
  assert.deepEqual(
    computeChecklistProgress([{ checked: true }, { checked: false }, { checked: true }]),
    { done: 2, total: 3, percent: 67 }
  );

  const cyclic: Record<string, unknown> = { count: 42n, ok: true };
  cyclic.self = cyclic;
  const formatted = safeFormatJson(cyclic, 3);
  assert.ok(formatted.includes('"42n"'));
  assert.ok(formatted.includes('"[Circular]"'));

  // 2. ProgressRing ARIA + unsafe color fallback + reactive dashoffset
  const pctSig = signal(25);
  const prTree = h(ProgressRing, {
    label: 'Build progress',
    value: pctSig,
    color: 'url(javascript:alert(1))',
  });
  assert.equal(auditRenderTreeA11y(prTree).passed, true);
  assert.ok(renderViewToString(prTree).html.includes('stroke="#2563eb"'));
  const prHost = dom.document.createElement('div') as unknown as TestDomEl;
  const prMount = mountView(prHost, prTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const prEl = prHost.querySelector('[role="progressbar"]')!;
  assert.equal(prEl.getAttribute('aria-valuenow'), '25');
  pctSig.set(80);
  await nextTick();
  assert.equal(prEl.getAttribute('aria-valuenow'), '80');
  assert.equal(prEl.getAttribute('aria-valuetext'), '80%');
  prMount.unmount();

  // 3. MultiSelect open, toggle, maxSelected & Escape close
  const msSig = signal<string[]>(['ssr']);
  const msTree = h(MultiSelect, {
    label: 'Targets',
    selected: msSig,
    maxSelected: 2,
    options: [
      { value: 'ssr', label: 'SSR' },
      { value: 'edge', label: 'Edge' },
      { value: 'isr', label: 'ISR' },
    ],
  });
  assert.equal(auditRenderTreeA11y(msTree).passed, true);
  const msHost = dom.document.createElement('div') as unknown as TestDomEl;
  const msMount = mountView(msHost, msTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  const trigger = msHost.querySelector('button')!;
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  trigger.dispatch('click');
  await nextTick();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  const opts = msHost.querySelectorAll('[role="option"]');
  assert.equal(opts.length, 3);
  opts[1]!.dispatch('click');
  await nextTick();
  assert.deepEqual(msSig.get(), ['ssr', 'edge']);
  opts[2]!.dispatch('click');
  await nextTick();
  assert.deepEqual(msSig.get(), ['ssr', 'edge']); // capped at 2
  msHost.querySelector('[data-vwf-multiselect]')!.dispatch('keydown', { key: 'Escape', preventDefault() {} });
  await nextTick();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  msMount.unmount();

  // 4. Checklist completion toggle & live status
  const clSig = signal([
    { id: '1', label: 'Tests', checked: true },
    { id: '2', label: 'Deploy', checked: false },
  ]);
  const clTree = h(Checklist, { label: 'Gates', items: clSig });
  assert.equal(auditRenderTreeA11y(clTree).passed, true);
  const clHost = dom.document.createElement('div') as unknown as TestDomEl;
  const clMount = mountView(clHost, clTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  assert.equal(clHost.querySelector('[role="status"]')?.textContent, '1 of 2 done (50%)');
  const checks = clHost.querySelectorAll('input');
  checks[1]!.dispatch('change');
  await nextTick();
  assert.equal(clHost.querySelector('[role="status"]')?.textContent, '2 of 2 done (100%)');
  clMount.unmount();

  // 5. StatusDot & JsonViewer (XSS-safe escaping + collapse toggle)
  const dotTree = h(StatusDot, { tone: 'online', label: 'Healthy' });
  assert.equal(auditRenderTreeA11y(dotTree).passed, true);
  assert.ok(renderViewToString(dotTree).html.includes('role="status"'));

  const jvTree = h(JsonViewer, {
    label: 'Payload',
    defaultOpen: false,
    data: { xss: '<script>alert(1)</script>', n: 9n },
  });
  assert.equal(auditRenderTreeA11y(jvTree).passed, true);
  const jvHost = dom.document.createElement('div') as unknown as TestDomEl;
  const jvMount = mountView(jvHost, jvTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });
  assert.equal(jvHost.querySelector('pre'), null);
  jvHost.querySelector('button')!.dispatch('click');
  await nextTick();
  assert.ok(jvHost.querySelector('pre')?.textContent?.includes('"9n"'));
  assert.ok(jvHost.querySelector('pre')?.textContent?.includes('<script>alert(1)</script>'));
  jvMount.unmount();
});

test('Phase 103: MultiSelect WAI-ARIA 1.2 listbox keyboard navigation (ArrowDown/ArrowUp/Home/End/Escape)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const nextTick = () => new Promise<void>((r) => setTimeout(r, 0));
  const focused: string[] = [];

  const attachFocusSpy = (el: TestDomEl, tag: string) => {
    (el as unknown as { focus: () => void }).focus = () => {
      focused.push(tag);
    };
  };

  const msTree = h(MultiSelect, {
    label: 'Regions',
    options: [
      { value: 'ssr', label: 'SSR' },
      { value: 'blocked', label: 'Blocked', disabled: true },
      { value: 'edge', label: 'Edge' },
      { value: 'isr', label: 'ISR' },
    ],
  });
  const host = dom.document.createElement('div') as unknown as TestDomEl;
  const mount = mountView(host, msTree, {
    document: dom.document as unknown as DomDocumentAdapter,
  });

  const root = host.querySelector('[data-vwf-multiselect]')!;
  const trigger = host.querySelector('button')!;
  attachFocusSpy(trigger, 'trigger');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');

  // ArrowDown on closed trigger opens listbox and focuses first enabled option
  root.dispatch('keydown', { key: 'ArrowDown', target: trigger, preventDefault() {} });
  await nextTick();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  const opts = host.querySelectorAll('[role="option"]');
  assert.equal(opts.length, 4);
  attachFocusSpy(opts[0]!, 'SSR');
  attachFocusSpy(opts[1]!, 'Blocked');
  attachFocusSpy(opts[2]!, 'Edge');
  attachFocusSpy(opts[3]!, 'ISR');
  focused.length = 0;

  // ArrowDown from SSR skips disabled "Blocked" and focuses "Edge"
  root.dispatch('keydown', { key: 'ArrowDown', target: opts[0], preventDefault() {} });
  // End focuses "ISR"
  root.dispatch('keydown', { key: 'End', target: opts[2], preventDefault() {} });
  // ArrowDown from last enabled wraps to "SSR"
  root.dispatch('keydown', { key: 'ArrowDown', target: opts[3], preventDefault() {} });
  // ArrowUp from first enabled wraps to "ISR"
  root.dispatch('keydown', { key: 'ArrowUp', target: opts[0], preventDefault() {} });
  // Home focuses "SSR"
  root.dispatch('keydown', { key: 'Home', target: opts[3], preventDefault() {} });

  assert.deepEqual(focused, ['Edge', 'ISR', 'SSR', 'ISR', 'SSR']);

  // Escape closes listbox and restores focus to trigger
  root.dispatch('keydown', { key: 'Escape', target: opts[0], preventDefault() {} });
  await nextTick();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(focused[focused.length - 1], 'trigger');

  // ArrowUp on closed trigger opens listbox cleanly
  root.dispatch('keydown', { key: 'ArrowUp', target: trigger, preventDefault() {} });
  await nextTick();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');

  mount.unmount();
});

test('Phase 104: onCleanup() inside onMount(), canonical HTML attr SSR/DOM parity, readOnly sync, resolveNextEnabledIndex(-1), DropdownMenu & Popover Escape scoping (ADR-106)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    readOnly?: boolean;
  };
  const docListeners = new Map<string, Set<(ev: any) => void>>();
  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    body: { nodeType: 1 },
    documentElement: { nodeType: 1 },
    activeElement: null,
    addEventListener(type: string, fn: (ev: any) => void) {
      let s = docListeners.get(type);
      if (!s) {
        s = new Set();
        docListeners.set(type, s);
      }
      s.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      docListeners.get(type)?.delete(fn);
    },
    createElement: (tag: string) => dom.document.createElement(tag),
    createTextNode: (text: string) => dom.document.createTextNode(text),
    createComment: (text: string) => dom.document.createComment?.(text),
  };

  try {
    // 1. onCleanup() called INSIDE onMount() actually executes on unmount()
    let nestedCleanupRan = 0;
    const NestedCleanupComp = defineComponent(() => {
      onMount(() => {
        onCleanup(() => {
          nestedCleanupRan += 1;
        });
      });
      return h('div', null, 'mounted');
    });
    const ncHost = dom.document.createElement('div') as unknown as TestDomEl;
    const ncMount = mountView(ncHost, h(NestedCleanupComp, null), {
      document: dom.document as unknown as DomDocumentAdapter,
    });
    assert.equal(nestedCleanupRan, 0);
    ncMount.unmount();
    assert.equal(nestedCleanupRan, 1);

    // 2. Popover detaches document listeners cleanly on unmount (no leak)
    const popOpen = signal(true);
    const popHost = dom.document.createElement('div') as unknown as TestDomEl;
    const popMount = mountView(
      popHost,
      h(Popover, { open: popOpen, triggerLabel: 'Info', ariaLabel: 'Info popover' }, h('p', null, 'Body')),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    assert.equal(docListeners.get('keydown')?.size ?? 0, 1);
    assert.equal(docListeners.get('pointerdown')?.size ?? 0, 1);

    // 3. Popover ignores Escape & does NOT stopPropagation when focus is outside root
    const popRoot = popHost.querySelector('[data-vwf-popover]')! as any;
    const popTrigger = popRoot.querySelector('button')!;
    popRoot.contains = (target: any) => target === popRoot || target === popTrigger;
    const outsideEl = { nodeType: 1 };
    (globalThis as any).document.activeElement = outsideEl;
    let stopped = false;
    for (const fn of docListeners.get('keydown') ?? []) {
      fn({ key: 'Escape', stopPropagation: () => { stopped = true; } });
    }
    assert.equal(popOpen.get(), true, 'Popover must stay open when Escape originates outside');
    assert.equal(stopped, false, 'Popover must not swallow Escape from unrelated outside element');

    // When activeElement is inside the Popover, Escape closes it and stops propagation
    (globalThis as any).document.activeElement = popTrigger;
    for (const fn of docListeners.get('keydown') ?? []) {
      fn({ key: 'Escape', stopPropagation: () => { stopped = true; } });
    }
    assert.equal(popOpen.get(), false);
    assert.equal(stopped, true);

    popMount.unmount();
    assert.equal(docListeners.get('keydown')?.size ?? 0, 0, 'Popover must detach keydown listener on unmount');
    assert.equal(docListeners.get('pointerdown')?.size ?? 0, 0, 'Popover must detach pointerdown listener on unmount');

    // 4. Canonical HTML attribute normalization in SSR & DOM + reactive el.readOnly sync
    const ssrHtml = renderViewToString(
      h('input', {
        tabIndex: -1,
        readOnly: true,
        maxLength: 6,
        autoComplete: 'one-time-code',
        inputMode: 'numeric',
      })
    ).html;
    assert.ok(ssrHtml.includes('tabindex="-1"'));
    assert.ok(ssrHtml.includes(' readonly'));
    assert.ok(ssrHtml.includes('maxlength="6"'));
    assert.ok(ssrHtml.includes('autocomplete="one-time-code"'));
    assert.ok(ssrHtml.includes('inputmode="numeric"'));
    assert.equal(ssrHtml.includes('tabIndex='), false);
    assert.equal(ssrHtml.includes('readOnly'), false);

    const roSig = signal(true);
    const roHost = dom.document.createElement('div') as unknown as TestDomEl;
    const roMount = mountView(
      roHost,
      h('input', { tabIndex: 0, readOnly: () => roSig.get(), maxLength: 10 }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const roInput = roHost.querySelector('input')!;
    assert.equal(roInput.getAttribute('tabindex'), '0');
    assert.equal(roInput.getAttribute('maxlength'), '10');
    assert.equal(roInput.getAttribute('readonly'), '');
    assert.equal(roInput.readOnly, true);
    roSig.set(false);
    await nextTick();
    assert.equal(roInput.getAttribute('readonly'), null);
    assert.equal(roInput.readOnly, false);
    roMount.unmount();

    // 5. resolveNextEnabledIndex(-1, ...) lands on first/last enabled item
    const menuItems = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B', disabled: true },
      { id: 'c', label: 'C' },
    ];
    assert.equal(resolveNextEnabledIndex(menuItems, -1, 'ArrowDown', 'vertical'), 0);
    assert.equal(resolveNextEnabledIndex(menuItems, -1, 'ArrowUp', 'vertical'), 2);

    // 6. DropdownMenu trigger opens with ArrowDown/ArrowUp and closes with Escape
    const ddHost = dom.document.createElement('div') as unknown as TestDomEl;
    const ddMount = mountView(
      ddHost,
      h(DropdownMenu, { label: 'Actions', items: menuItems }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const ddTrigger = ddHost.querySelector('button')!;
    assert.equal(ddTrigger.getAttribute('aria-expanded'), 'false');
    ddTrigger.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
    await nextTick();
    assert.equal(ddTrigger.getAttribute('aria-expanded'), 'true');
    ddTrigger.dispatch('keydown', { key: 'Escape', preventDefault() {} });
    await nextTick();
    assert.equal(ddTrigger.getAttribute('aria-expanded'), 'false');
    ddTrigger.dispatch('keydown', { key: 'ArrowUp', preventDefault() {} });
    await nextTick();
    assert.equal(ddTrigger.getAttribute('aria-expanded'), 'true');
    ddMount.unmount();
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Phase 105: Dialog LIFO nested-modal stack & ref-counted scroll lock, Combobox filtered aria-activedescendant parity & CommandList query reset (ADR-107)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };
  const docListeners = new Map<string, Set<(ev: any) => void>>();
  const prevDoc = (globalThis as any).document;
  const mockBody = { nodeType: 1, style: { overflow: 'auto' }, appendChild: () => {}, removeChild: () => {} };
  (globalThis as any).document = {
    body: mockBody,
    documentElement: { nodeType: 1 },
    activeElement: null,
    addEventListener(type: string, fn: (ev: any) => void) {
      let s = docListeners.get(type);
      if (!s) {
        s = new Set();
        docListeners.set(type, s);
      }
      s.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      docListeners.get(type)?.delete(fn);
    },
    createElement: (tag: string) => dom.document.createElement(tag),
    createTextNode: (text: string) => dom.document.createTextNode(text),
    createComment: (text: string) => dom.document.createComment?.(text),
  };

  try {
    // 1. Nested Dialogs dismiss in LIFO order and restore body.style.overflow only when last modal closes
    const openA = signal(true);
    const openB = signal(false);
    const portalA = dom.document.createElement('div') as unknown as TestDomEl;
    const portalB = dom.document.createElement('div') as unknown as TestDomEl;
    const dlgHost = dom.document.createElement('div') as unknown as TestDomEl;
    const dlgMount = mountView(
      dlgHost,
      h(
        'div',
        null,
        h(Dialog, { open: openA, title: 'Dialog A', portalTarget: portalA as any }, h('p', null, 'A')),
        h(Dialog, { open: openB, title: 'Dialog B', portalTarget: portalB as any }, h('p', null, 'B'))
      ),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    assert.equal(mockBody.style.overflow, 'hidden');

    openB.set(true);
    await nextTick();
    assert.equal(mockBody.style.overflow, 'hidden');

    const fireEsc = () => {
      for (const fn of Array.from(docListeners.get('keydown') ?? [])) {
        fn({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
      }
    };
    fireEsc();
    await nextTick();
    assert.equal(openB.get(), false, 'Top modal B must close first on Escape');
    assert.equal(openA.get(), true, 'Background modal A must remain open when B handles Escape');
    assert.equal(mockBody.style.overflow, 'hidden', 'Scroll must remain locked while modal A is open');

    fireEsc();
    await nextTick();
    assert.equal(openA.get(), false, 'Modal A closes on second Escape');
    assert.equal(mockBody.style.overflow, 'auto', 'Original body overflow must restore when last modal closes');

    // Out-of-order close safety (A closes before B)
    openA.set(true);
    await nextTick();
    openB.set(true);
    await nextTick();
    openA.set(false);
    await nextTick();
    assert.equal(mockBody.style.overflow, 'hidden');
    openB.set(false);
    await nextTick();
    assert.equal(mockBody.style.overflow, 'auto');
    dlgMount.unmount();

    // 2. Combobox aria-activedescendant & active class stay synced after filtering keyed <For> options
    const cbHost = dom.document.createElement('div') as unknown as TestDomEl;
    const cbMount = mountView(
      cbHost,
      h(Combobox, {
        ariaLabel: 'Framework feature',
        activeOptionClassName: 'is-active',
        options: [
          { value: 'alpha', label: 'Alpha' },
          { value: 'beta', label: 'Beta' },
          { value: 'gamma', label: 'Gamma' },
        ],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const cbInput = cbHost.querySelector('input')!;
    cbInput.dispatch('focus', {});
    await nextTick();
    cbInput.dispatch('input', { target: { value: 'beta' } });
    await nextTick();
    cbInput.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
    await nextTick();
    const activeDesc = cbInput.getAttribute('aria-activedescendant');
    const filteredOpts = cbHost.querySelectorAll('[role="option"]');
    assert.equal(filteredOpts.length, 1);
    assert.ok(activeDesc, 'aria-activedescendant must be set');
    assert.equal(filteredOpts[0]!.getAttribute('id'), activeDesc, 'option DOM id must match aria-activedescendant after filtering');
    assert.ok(
      (filteredOpts[0]!.getAttribute('class') ?? '').includes('is-active'),
      'filtered active option must receive activeOptionClassName'
    );
    cbMount.unmount();

    // 3. CommandList resets activeIndex to 0 when search query changes
    const cmdHost = dom.document.createElement('div') as unknown as TestDomEl;
    const cmdMount = mountView(
      cmdHost,
      h(CommandList, {
        label: 'Commands',
        items: [
          { id: 'c1', label: 'Build App' },
          { id: 'c2', label: 'Build Docs' },
          { id: 'c3', label: 'Build Server' },
        ],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const cmdInput = cmdHost.querySelector('input')!;
    cmdInput.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
    cmdInput.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
    await nextTick();
    assert.ok(cmdInput.getAttribute('aria-activedescendant')?.endsWith('-opt-2'));
    cmdInput.dispatch('input', { target: { value: 'Build' } });
    await nextTick();
    assert.ok(
      cmdInput.getAttribute('aria-activedescendant')?.endsWith('-opt-0'),
      'CommandList must highlight first matching result after typing query'
    );
    cmdMount.unmount();
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Phase 106: TreeView disabled-node keyboard skipping & roving tabindex fallback, Tabs unmatched activeId & disabled click guard (ADR-108)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    focus?: () => void;
  };

  // 1. TreeView skips disabled nodes on ArrowDown/ArrowUp/Home/End and sets tabindex=0 on first enabled node
  const selectedIds: string[] = [];
  const treeHost = dom.document.createElement('div') as unknown as TestDomEl;
  const treeMount = mountView(
    treeHost,
    h(TreeView, {
      ariaLabel: 'Files',
      onSelect: (n) => selectedIds.push(n.id),
      items: [
        { id: 'disabled-first', label: 'Locked', disabled: true },
        { id: 'src', label: 'src' },
        { id: 'disabled-mid', label: 'Secret', disabled: true },
        { id: 'readme', label: 'README.md' },
      ],
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );

  const focused: string[] = [];
  const treeItems = treeHost.querySelectorAll('[role="treeitem"]');
  assert.equal(treeItems.length, 4);
  assert.equal(treeItems[0]!.getAttribute('tabindex'), '-1', 'disabled first node must not receive roving tabindex=0');
  assert.equal(treeItems[1]!.getAttribute('tabindex'), '0', 'first enabled node must receive roving tabindex=0');

  treeItems.forEach((el, i) => {
    el.focus = () => focused.push(String(i));
  });

  // Enter on disabled node does not select it
  treeItems[0]!.dispatch('keydown', { key: 'Enter', preventDefault() {} });
  assert.deepEqual(selectedIds, []);

  // ArrowDown from 'src' (index 1) skips disabled 'Secret' (index 2) and focuses 'README.md' (index 3)
  treeItems[1]!.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
  // ArrowUp from 'README.md' (index 3) skips disabled 'Secret' (index 2) and focuses 'src' (index 1)
  treeItems[3]!.dispatch('keydown', { key: 'ArrowUp', preventDefault() {} });
  // Home skips disabled 'Locked' (index 0) and focuses 'src' (index 1)
  treeItems[3]!.dispatch('keydown', { key: 'Home', preventDefault() {} });
  // End focuses 'README.md' (index 3)
  treeItems[1]!.dispatch('keydown', { key: 'End', preventDefault() {} });
  assert.deepEqual(focused, ['3', '1', '1', '3']);
  treeMount.unmount();

  // 2. Tabs handles unmatched activeId on ArrowRight (lands on tab 0) and ignores click on disabled tab
  const activeTab = signal('missing');
  const tabsHost = dom.document.createElement('div') as unknown as TestDomEl;
  const tabsMount = mountView(
    tabsHost,
    h(Tabs, {
      ariaLabel: 'Sections',
      activeId: activeTab,
      items: [
        { id: 'overview', label: 'Overview', content: 'Overview body' },
        { id: 'locked', label: 'Locked', disabled: true, content: 'Locked body' },
        { id: 'settings', label: 'Settings', content: 'Settings body' },
      ],
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const tabList = tabsHost.querySelector('[role="tablist"]')!;
  const tabButtons = tabsHost.querySelectorAll('[role="tab"]');
  tabButtons[1]!.dispatch('click', {});
  assert.equal(activeTab.get(), 'missing', 'clicking disabled tab must not activate it');
  tabList.dispatch('keydown', { key: 'ArrowRight', preventDefault() {} });
  assert.equal(activeTab.get(), 'overview', 'ArrowRight with unmatched activeId must select first enabled tab');
  tabsMount.unmount();
});

test('Phase 107: DataTable NaN-safe numeric sorting & SplitPane pointercancel listener cleanup (ADR-109)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };

  // 1. DataTable sorts NaN numeric values deterministically last in both asc and desc
  const sortState = signal<{ key: string; dir: 'asc' | 'desc' } | null>({ key: 'score', dir: 'asc' });
  const dtHost = dom.document.createElement('div') as unknown as TestDomEl;
  const dtMount = mountView(
    dtHost,
    h(DataTable<{ id: string; score: number }>, {
      ariaLabel: 'Scores',
      sortState,
      keyFn: (r) => r.id,
      rows: [
        { id: 'nan1', score: Number.NaN },
        { id: 'mid', score: 50 },
        { id: 'low', score: 10 },
        { id: 'high', score: 90 },
      ],
      columns: [
        { key: 'id', header: 'ID', render: (r) => r.id },
        { key: 'score', header: 'Score', sortable: true, render: (r) => String(r.score) },
      ],
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const readOrder = () =>
    dtHost.querySelector('tbody')!.querySelectorAll('tr').map((tr) => tr.querySelectorAll('td')[0]?.textContent);
  assert.deepEqual(readOrder(), ['low', 'mid', 'high', 'nan1']);
  sortState.set({ key: 'score', dir: 'desc' });
  await nextTick();
  assert.deepEqual(readOrder(), ['high', 'mid', 'low', 'nan1']);
  dtMount.unmount();

  // 2. SplitPane detaches pointermove/pointerup/pointercancel on window pointercancel
  const prevWin = (globalThis as any).window;
  const winListeners = new Map<string, Set<(ev: any) => void>>();
  (globalThis as any).window = {
    addEventListener(type: string, fn: (ev: any) => void) {
      let s = winListeners.get(type);
      if (!s) {
        s = new Set();
        winListeners.set(type, s);
      }
      s.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      winListeners.get(type)?.delete(fn);
    },
  };
  try {
    const spHost = dom.document.createElement('div') as unknown as TestDomEl;
    const spMount = mountView(
      spHost,
      h(SplitPane, {
        ariaLabel: 'Split',
        primary: h('div', null, 'Left'),
        secondary: h('div', null, 'Right'),
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const divider = spHost.querySelector('[role="separator"]')!;
    divider.dispatch('pointerdown', { preventDefault() {} });
    assert.equal(winListeners.get('pointermove')?.size ?? 0, 1);
    assert.equal(winListeners.get('pointerup')?.size ?? 0, 1);
    assert.equal(winListeners.get('pointercancel')?.size ?? 0, 1);

    for (const fn of Array.from(winListeners.get('pointercancel') ?? [])) {
      fn({});
    }
    assert.equal(winListeners.get('pointermove')?.size ?? 0, 0);
    assert.equal(winListeners.get('pointerup')?.size ?? 0, 0);
    assert.equal(winListeners.get('pointercancel')?.size ?? 0, 0);
    spMount.unmount();
  } finally {
    (globalThis as any).window = prevWin;
  }
});

test('Phase 108: Checkbox reactive indeterminate, DropdownMenu cleanup, KeyValueEditor reactivity & disabled guards (ADR-110)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    indeterminate?: boolean;
    value?: string;
    contains?: (node: unknown) => boolean;
    focus?: () => void;
  };

  // 1. Checkbox keeps input.indeterminate reactively synchronized with Signal<boolean>
  const indet = signal(true);
  const chkHost = dom.document.createElement('div') as unknown as TestDomEl;
  const chkMount = mountView(
    chkHost,
    h(Checkbox, { label: 'Select all', indeterminate: indet }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const chkInput = chkHost.querySelector('input')!;
  assert.equal(chkInput.indeterminate, true);
  indet.set(false);
  await nextTick();
  assert.equal(chkInput.indeterminate, false);
  chkMount.unmount();
  // Stopped effect must not overwrite after unmount
  indet.set(true);
  await nextTick();
  assert.equal(chkInput.indeterminate, false);

  // 2. DropdownMenu runs cleanly in headless DOM without .focus() / .contains() and detaches keydown/mousedown on close
  const prevDoc = (globalThis as any).document;
  const docListeners = new Map<string, Set<(ev: any) => void>>();
  (globalThis as any).document = {
    activeElement: null,
    addEventListener(type: string, fn: (ev: any) => void) {
      let s = docListeners.get(type);
      if (!s) {
        s = new Set();
        docListeners.set(type, s);
      }
      s.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      docListeners.get(type)?.delete(fn);
    },
  };
  try {
    const dmHost = dom.document.createElement('div') as unknown as TestDomEl;
    const dmMount = mountView(
      dmHost,
      h(DropdownMenu, {
        label: 'Actions',
        items: [
          { id: 'edit', label: 'Edit' },
          { id: 'del', label: 'Delete' },
        ],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const dmTrigger = dmHost.querySelector('button')!;
    dmTrigger.dispatch('click', {});
    await nextTick();
    const menuEl = dmHost.querySelector('[role="menu"]')!;
    assert.ok(menuEl);
    assert.equal(docListeners.get('mousedown')?.size ?? 0, 1);
    // mousedown without .contains() on wrapper must not throw
    for (const fn of Array.from(docListeners.get('mousedown') ?? [])) {
      fn({ target: {} });
    }
    // ArrowDown in headless DOM without .focus() must not throw
    menuEl.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
    // Escape closes menu and cleans up listeners
    menuEl.dispatch('keydown', { key: 'Escape', preventDefault() {} });
    await nextTick();
    assert.equal(dmHost.querySelector('[role="menu"]'), null);
    assert.equal(docListeners.get('mousedown')?.size ?? 0, 0);
    dmMount.unmount();
  } finally {
    (globalThis as any).document = prevDoc;
  }

  // 3. KeyValueEditor reacts to external row value changes & renumbers aria-labels after deletion
  const kvRows = signal([
    { id: 'r1', key: 'API_URL', value: 'https://a.test' },
    { id: 'r2', key: 'TIMEOUT', value: '3000' },
  ]);
  const kvHost = dom.document.createElement('div') as unknown as TestDomEl;
  const kvMount = mountView(
    kvHost,
    h(KeyValueEditor, { label: 'Env', rows: kvRows }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  kvRows.set([
    { id: 'r1', key: 'API_URL', value: 'https://b.test' },
    { id: 'r2', key: 'TIMEOUT', value: '3000' },
  ]);
  await nextTick();
  const inputsAfterUpdate = kvHost.querySelectorAll('input');
  assert.equal(inputsAfterUpdate[1]?.value, 'https://b.test');
  assert.equal(inputsAfterUpdate[2]?.getAttribute('aria-label'), 'Env key 2');

  kvRows.set([{ id: 'r2', key: 'TIMEOUT', value: '3000' }]);
  await nextTick();
  const inputsAfterDelete = kvHost.querySelectorAll('input');
  assert.equal(inputsAfterDelete[0]?.getAttribute('aria-label'), 'Env key 1');
  assert.equal(inputsAfterDelete[1]?.getAttribute('aria-label'), 'Env value 1');
  kvMount.unmount();

  // 4. Checklist ignores synthetic change on disabled item without calling onChange
  let clCalls = 0;
  const clHost = dom.document.createElement('div') as unknown as TestDomEl;
  const clMount = mountView(
    clHost,
    h(Checklist, {
      label: 'Checks',
      defaultItems: [{ id: 'locked', label: 'Locked step', checked: false, disabled: true }],
      onChange: () => {
        clCalls += 1;
      },
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  clHost.querySelector('input')!.dispatch('change', {});
  assert.equal(clCalls, 0);
  clMount.unmount();

  // 5. PasswordInput ignores synthetic input when disabled
  const pwVal = signal('secret');
  let pwCalls = 0;
  const pwHost = dom.document.createElement('div') as unknown as TestDomEl;
  const pwMount = mountView(
    pwHost,
    h(PasswordInput, {
      label: 'Password',
      value: pwVal,
      disabled: true,
      onChange: () => {
        pwCalls += 1;
      },
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  pwHost.querySelector('input')!.dispatch('input', { target: { value: 'hacked' } });
  assert.equal(pwVal.get(), 'secret');
  assert.equal(pwCalls, 0);
  pwMount.unmount();
});

test('Phase 109: SVG data URI attr guard, initial ErrorBoundary fallback forwarding, bare on prop, unclosed hydration marker, and sync view transition abort', async () => {
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    listeners?: Map<string, unknown[]>;
  };

  // 1. data:image/svg+xml blocked on navigable/executable attributes while preserving CSS url(...) / img src
  const ssrRes = renderViewToString(
    h('div', null,
      h('a', { href: 'data:image/svg+xml;base64,PHN2Zy8+' }, 'link'),
      h('a', { 'xlink:href': 'data:image/svg+xml,<svg></svg>' }, 'xlink'),
      h('form', { action: 'data:image/svg+xml;base64,PHN2Zy8+' }),
      h('button', { formaction: 'data:image/svg+xml;base64,PHN2Zy8+' }, 'go'),
      h('object', { data: 'data:image/svg+xml;base64,PHN2Zy8+' }),
      h('img', { src: 'data:image/svg+xml;base64,AAA' }),
      h('div', { style: 'background: url(data:image/svg+xml;base64,AAA)' })
    )
  );
  const ssrHtml = ssrRes.html;
  assert.ok(!ssrHtml.includes('href="data:image/svg+xml'), 'href must strip data:image/svg+xml');
  assert.ok(!ssrHtml.includes('xlink:href="data:image/svg+xml'), 'xlink:href must strip data:image/svg+xml');
  assert.ok(!ssrHtml.includes('action="data:image/svg+xml'), 'action must strip data:image/svg+xml');
  assert.ok(!ssrHtml.includes('formaction="data:image/svg+xml'), 'formaction must strip data:image/svg+xml');
  assert.ok(!ssrHtml.includes('data="data:image/svg+xml'), 'data must strip data:image/svg+xml');
  assert.ok(ssrHtml.includes('src="data:image/svg+xml;base64,AAA"'), 'img src stays compatible');
  assert.ok(ssrHtml.includes('background:url(data:image/svg+xml;base64,AAA)'), 'CSS url stays compatible');

  // 2. Nested ErrorBoundary catches a fallback thrown synchronously during inner initial mount
  const dom = createTestDom();
  const ebHost = dom.document.createElement('div') as unknown as TestDomEl;
  const outerErrors: string[] = [];
  const innerErrors: string[] = [];
  const ebMount = mountView(
    ebHost,
    h(
      ErrorBoundary,
      {
        onError: (e: Error) => outerErrors.push(e.message),
        fallback: (e: Error) => h('p', { 'data-testid': 'outer-fb' }, `outer:${e.message}`),
      },
      h(
        ErrorBoundary,
        {
          onError: (e: Error) => innerErrors.push(e.message),
          fallback: () => {
            throw new Error('inner-fallback-boom');
          },
        },
        () => {
          throw new Error('inner-child-boom');
        }
      )
    ),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  assert.deepEqual(innerErrors, ['inner-child-boom']);
  assert.deepEqual(outerErrors, ['inner-fallback-boom']);
  assert.equal(ebHost.querySelector('[data-testid="outer-fb"]')?.textContent, 'outer:inner-fallback-boom');
  ebMount.unmount();

  // 3. Bare `on` prop does not register an empty "" event listener or run callback as attribute getter
  let bareOnCalls = 0;
  const bareOnSsr = renderViewToString(
    h('button', {
      on: () => {
        bareOnCalls += 1;
        return 'bad';
      },
    }, 'ok')
  ).html;
  assert.equal(bareOnCalls, 0);
  assert.ok(!bareOnSsr.includes('on="bad"'));
  const onHost = dom.document.createElement('div') as unknown as TestDomEl;
  const onMount = mountView(
    onHost,
    h('button', {
      on: () => {
        bareOnCalls += 1;
      },
    }, 'ok'),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const btn = onHost.querySelector('button')!;
  assert.equal(btn.listeners?.has('') ?? false, false);
  assert.equal(bareOnCalls, 0);
  onMount.unmount();

  // 4. Unclosed comment marker in hydrateView removes orphaned open marker and advances cursor
  const hydHost = dom.document.createElement('div') as unknown as TestDomEl;
  const strayComment = dom.document.createComment!('vwf-d');
  const siblingP = dom.document.createElement('p');
  siblingP.appendChild(dom.document.createTextNode('after'));
  hydHost.appendChild(strayComment);
  hydHost.appendChild(siblingP);
  const hydMismatches: Array<{ reason: string; expected?: string }> = [];
  const hydMount = hydrateView(
    hydHost,
    h(Fragment, null, () => 'hi', h('p', null, 'after')),
    {
      document: dom.document as unknown as DomDocumentAdapter,
      onMismatch: (m) => hydMismatches.push({ reason: m.reason, expected: m.expected }),
    }
  );
  assert.ok(hydMismatches.some((m) => m.reason === 'marker-missing' && m.expected === '<!--/vwf-d-->'));
  const hasStrayOpen = Array.from(hydHost.childNodes ?? []).some(
    (n) => n.nodeType === 8 && (n as unknown as { data: string }).data === 'vwf-d'
  );
  assert.equal(hasStrayOpen, false, 'orphaned open comment marker must be removed');
  assert.equal(hydHost.querySelector('p')?.textContent, 'after');
  hydMount.unmount();

  // 5. runViewTransition calls skipTransition when AbortController aborts synchronously inside startViewTransition
  let skipCount = 0;
  const ac = new AbortController();
  const fakeDoc = {
    startViewTransition(cb: () => Promise<void>) {
      ac.abort();
      const finished = Promise.resolve().then(cb);
      return {
        finished,
        skipTransition() {
          skipCount += 1;
        },
      };
    },
  };
  const vt = runViewTransition(() => 'done', { document: fakeDoc as unknown as Document, signal: ac.signal });
  assert.equal(vt.supported, true);
  assert.equal(skipCount, 1);
  assert.equal(await vt.finished, 'done');
});

test('Phase 110: watch immediate+once TDZ fix, createAsyncResource mutate cancellation, vendor prefix guard, asset manifest unsafe keys & srcset path handling (ADR-113)', async () => {
  // 1. watch({ immediate: true, once: true }) fires once immediately without TDZ ReferenceError and stops cleanly
  const count = signal(1);
  const seen: number[] = [];
  const stopOnce = watch(
    count,
    (v) => {
      seen.push(v);
    },
    { immediate: true, once: true }
  );
  count.set(2);
  count.set(3);
  stopOnce();
  assert.deepEqual(seen, [1]);

  // 2. createAsyncResource.mutate() aborts in-flight fetch, clears loading, and prevents stale overwrite
  let resolveFetch!: (val: string) => void;
  let capturedSignal!: AbortSignal;
  const resource = createAsyncResource<string>(
    (_key, ctx) => {
      capturedSignal = ctx.signal;
      return new Promise<string>((resolve) => {
        resolveFetch = resolve;
      });
    },
    { immediate: true }
  );
  assert.equal(resource.loading.get(), true);
  assert.equal(resource.status.get(), 'pending');
  resource.mutate('optimistic');
  assert.equal(capturedSignal.aborted, true);
  assert.equal(resource.data.get(), 'optimistic');
  assert.equal(resource.loading.get(), false);
  assert.equal(resource.status.get(), 'ready');
  resolveFetch('stale-server');
  await nextTick();
  assert.equal(resource.data.get(), 'optimistic');
  resource.dispose();

  // 3. processCss({ vendorPrefix: true }) does not double-prefix already-prefixed declarations
  const prefixed = processCss('.box { -webkit-user-select: none; user-select: text; -webkit-backdrop-filter: blur(4px); }', {
    vendorPrefix: true,
    minify: true,
  });
  assert.ok(!prefixed.css.includes('-webkit--webkit-'));
  assert.ok(prefixed.css.includes('-webkit-user-select:none'));
  assert.ok(prefixed.css.includes('-webkit-user-select:text'));
  assert.ok(prefixed.css.includes('user-select:text'));

  // 4. buildAssetManifest rejects unsafe prototype keys & resolveAssetUrl uses own-property lookup
  for (const bad of ['__proto__', 'constructor', 'prototype']) {
    assert.throws(() => buildAssetManifest([{ path: bad, content: 'x' }]), /traversal/i);
  }
  const cleanManifest = buildAssetManifest([{ path: 'main.css', content: 'body{}' }]);
  assert.equal(resolveAssetUrl(cleanManifest, 'toString'), '/assets/toString');
  assert.ok(resolveAssetUrl(cleanManifest, 'main.css').startsWith('/assets/main.'));

  // 5. buildResponsiveSrcSet preserves directory dots and query/hash suffixes
  const srcsetQuery = buildResponsiveSrcSet('/v1.2/hero.png?v=3#top', [400, 800], { format: 'webp' });
  assert.equal(srcsetQuery.srcSet, '/v1.2/hero-400w.webp?v=3#top 400w, /v1.2/hero-800w.webp?v=3#top 800w');
  const srcsetNoExt = buildResponsiveSrcSet('/v1.2/photo?sig=abc', [600]);
  assert.equal(srcsetNoExt.srcSet, '/v1.2/photo-600w.webp?sig=abc 600w');
});

test('Phase 111: DI async unregister/replace race guard, i18n unsafe locale filtering, robots.txt control-char stripping & a11y nesting fixes (ADR-114)', async () => {
  // 1. DI stale async singleton resolution does not poison replacement registration or delete replacement promise
  const ServiceTok = createToken<string>('AsyncRaceSvc');
  let resolveOld!: (v: string) => void;
  let resolveNew!: (v: string) => void;
  const di = createContainer();
  di.registerAsync(
    ServiceTok,
    () =>
      new Promise<string>((resolve) => {
        resolveOld = resolve;
      })
  );
  const oldCall = di.resolveAsync(ServiceTok);
  await Promise.resolve();
  di.registerAsync(
    ServiceTok,
    () =>
      new Promise<string>((resolve) => {
        resolveNew = resolve;
      })
  );
  const newCall = di.resolveAsync(ServiceTok);
  await Promise.resolve();
  resolveOld('stale-v1');
  assert.equal(await oldCall, 'stale-v1');
  const concurrentNewCall = di.resolveAsync(ServiceTok);
  resolveNew('fresh-v2');
  assert.equal(await newCall, 'fresh-v2');
  assert.equal(await concurrentNewCall, 'fresh-v2');
  assert.equal(await di.resolveAsync(ServiceTok), 'fresh-v2');

  // Unregister mid-flight must not repopulate singleton cache
  let resolveRemoved!: (v: string) => void;
  di.registerAsync(
    ServiceTok,
    () =>
      new Promise<string>((resolve) => {
        resolveRemoved = resolve;
      })
  );
  const removedCall = di.resolveAsync(ServiceTok);
  await Promise.resolve();
  assert.equal(di.unregister(ServiceTok), true);
  resolveRemoved('ghost');
  assert.equal(await removedCall, 'ghost');
  assert.equal(di.tryResolve(ServiceTok), undefined);

  // Also ensure a stale failing factory does not delete a replacement in-flight promise
  let rejectOld!: (err: Error) => void;
  let resolveReplacement!: (v: string) => void;
  di.registerAsync(
    ServiceTok,
    () =>
      new Promise<string>((_resolve, reject) => {
        rejectOld = reject;
      })
  );
  const failingOld = di.resolveAsync(ServiceTok);
  await Promise.resolve();
  di.registerAsync(
    ServiceTok,
    () =>
      new Promise<string>((resolve) => {
        resolveReplacement = resolve;
      })
  );
  const replacementPending = di.resolveAsync(ServiceTok);
  await Promise.resolve();
  rejectOld(new Error('old-failed'));
  await assert.rejects(failingOld, /old-failed/);
  const joinedReplacement = di.resolveAsync(ServiceTok);
  resolveReplacement('survived-v3');
  assert.equal(await replacementPending, 'survived-v3');
  assert.equal(await joinedReplacement, 'survived-v3');

  // 2. i18n preloadLocales skips unsafe keys and validateCatalogCompleteness ignores prototype/unsafe keys
  const i18n = createI18n({
    defaultLocale: 'en',
    supportedLocales: ['en', 'fr'],
    messages: {
      en: { hello: 'Hello' },
      fr: { hello: 'Bonjour' },
    },
  });
  const preloaded = await i18n.preloadLocales({
    '__proto__': () => ({ polluted: 'no' }),
    'constructor': () => ({ polluted: 'no' }),
    ' de ': () => ({ hello: 'Hallo' }),
  } as unknown as Record<string, () => Record<string, string>>);
  assert.deepEqual(preloaded, ['de']);
  const diag = i18n.validateCatalogCompleteness();
  assert.equal(Object.prototype.hasOwnProperty.call(diag.locales, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(diag.locales, 'constructor'), false);
  assert.equal(diag.locales.de?.coveragePct, 100);

  // 3. generateRobotsTxt strips ASCII control chars beyond CR/LF
  const robots = generateRobotsTxt({
    rules: [
      {
        userAgent: 'Bot\u0000\r\nName\t1',
        allow: ['/ok\u0007\n/path'],
        disallow: ['/priv\u001f\r/ate'],
      },
    ],
    host: 'example.com\u0000\u007f',
  });
  assert.equal(/[\u0000-\u0008\u000b-\u001f\u007f]/.test(robots), false);
  assert.ok(robots.includes('User-agent: BotName1'));
  assert.ok(robots.includes('Allow: /ok/path'));
  assert.ok(robots.includes('Disallow: /priv/ate'));
  assert.ok(robots.includes('Host: example.com'));

  // 4. auditAccessibilityHtml tracks nested fieldset depth for legend and ignores self-closing label
  const nestedFieldsetAudit = auditAccessibilityHtml(
    '<fieldset><fieldset><legend>Inner</legend><input aria-label="In" /></fieldset></fieldset>'
  );
  assert.equal(
    nestedFieldsetAudit.issues.filter((i) => i.code === 'A11Y_FIELDSET_MISSING_LEGEND').length,
    1
  );
  const selfClosingLabelAudit = auditAccessibilityHtml('<label /><input type="text" />');
  assert.equal(
    selfClosingLabelAudit.issues.some((i) => i.code === 'A11Y_FORM_LABEL'),
    true
  );
});

test('Phase 112: form manual error preservation & non-integer fieldArray guards, router superseded race guards, href trim & remote client dedupe safety (ADR-115)', async () => {
  // 1. validateField preserves unrelated manual server errors
  const form = createForm({
    initialValues: { name: '', email: '' },
  });
  form.register('name', { required: true });
  form.register('email');
  form.setError('email', 'Already registered');
  const nameErr = await form.validateField('name');
  assert.ok(nameErr);
  assert.equal(form.getError('email'), 'Already registered');
  form.setValue('name', 'Alice');
  assert.equal(await form.validateField('name'), undefined);
  assert.equal(form.getError('email'), 'Already registered');

  // 2. fieldArray remove/move/swap ignore NaN, Infinity, and fractional indices
  const itemsForm = createForm({
    initialValues: { items: ['a', 'b', 'c'] },
  });
  const arr = itemsForm.fieldArray<string>('items');
  arr.remove(Number.NaN);
  arr.remove(Number.POSITIVE_INFINITY);
  arr.remove(0.5);
  arr.move(Number.NaN, 1);
  arr.move(0, 1.5);
  arr.swap(Number.NaN, 2);
  arr.swap(0, 1.2);
  assert.deepEqual(itemsForm.getValue('items'), ['a', 'b', 'c']);
  form.destroy();
  itemsForm.destroy();

  // 3. Router ignores stale 404 loader, stale lazy module rejection, and stale loader rejection after superseding nav
  let resolve404!: (val: string) => void;
  let rejectLazy!: (err: Error) => void;
  let rejectSlow!: (err: Error) => void;
  let signalSlowStarted!: () => void;
  const slowStarted = new Promise<void>((r) => {
    signalSlowStarted = r;
  });
  const errorEvents: string[] = [];
  const afterEvents: string[] = [];

  const router = createRouter([
    {
      path: '/fast',
      loader: async () => 'fast-data',
    },
    {
      path: '/lazy-fail',
      lazy: () =>
        new Promise((_, reject) => {
          rejectLazy = reject;
        }),
    },
    {
      path: '/slow-fail',
      loader: () => {
        signalSlowStarted();
        return new Promise((_, reject) => {
          rejectSlow = reject;
        });
      },
    },
    {
      path: '/404',
      isNotFound: true,
      loader: () =>
        new Promise<string>((resolve) => {
          resolve404 = resolve;
        }),
    },
  ]);
  router.onNavigateError((err) => {
    errorEvents.push(err.message);
  });
  router.onAfterNavigate((st) => {
    afterEvents.push(st.path);
  });

  const nav404 = router.navigate('/missing-page');
  await Promise.resolve();
  const navFast1 = await router.navigate('/fast');
  resolve404('late-404');
  const res404 = await nav404;
  assert.equal(res404.status, 'cancelled');
  assert.equal(navFast1.path, '/fast');
  assert.equal(router.current.peek().path, '/fast');

  const navLazy = router.navigate('/lazy-fail');
  await Promise.resolve();
  await router.navigate('/fast');
  rejectLazy(new Error('stale-lazy-boom'));
  const resLazy = await navLazy;
  assert.equal(resLazy.status, 'cancelled');
  assert.equal(router.current.peek().path, '/fast');

  const navSlow = router.navigate('/slow-fail');
  await slowStarted;
  await router.navigate('/fast');
  rejectSlow(new Error('stale-loader-boom'));
  const resSlow = await navSlow;
  assert.equal(resSlow.status, 'cancelled');
  assert.equal(router.current.peek().path, '/fast');
  assert.deepEqual(errorEvents, []);
  assert.equal(afterEvents.includes('/missing-page'), false);

  // 4. bindBrowserRouter trims leading whitespace and rejects control-char/external hrefs
  const listeners = new Map<string, Array<(ev: unknown) => void>>();
  const doc = {
    title: '',
    addEventListener(type: string, fn: (ev: unknown) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((item) => item !== fn)
      );
    },
  };
  const win = {
    location: { pathname: '/', search: '', hash: '', origin: 'https://app.example.com' },
    history: {
      state: null as unknown,
      pushState: () => {},
      replaceState: () => {},
      back: () => {},
      forward: () => {},
    },
    document: doc,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const binding = bindBrowserRouter(router, { window: win });
  const clicks = listeners.get('click') ?? [];
  const makeLinkEv = (href: string) => {
    let prevented = false;
    return {
      button: 0,
      defaultPrevented: false,
      target: {
        tagName: 'A',
        getAttribute: (name: string) => (name === 'href' ? href : null),
      },
      preventDefault() {
        prevented = true;
      },
      wasPrevented: () => prevented,
    };
  };
  const wsExternal = makeLinkEv('   https://evil.example.com/steal');
  const ctrlLocal = makeLinkEv('/fast\u0000evil');
  const wsValid = makeLinkEv('  /fast  ');
  for (const fn of clicks) {
    fn(wsExternal);
    fn(ctrlLocal);
    fn(wsValid);
  }
  assert.equal(wsExternal.wasPrevented(), false);
  assert.equal(ctrlLocal.wasPrevented(), false);
  assert.equal(wsValid.wasPrevented(), true);
  binding.unbind();

  // 5. createRemoteRouteClient does not let a signal-bearing request delete a concurrent deduped GET
  let resolveDeduped!: (res: Response) => void;
  let resolveSignaled!: (res: Response) => void;
  let fetchCalls = 0;
  const client = createRemoteRouteClient({
    baseUrl: 'https://api.example.com',
    fetch: (_input, init) => {
      fetchCalls += 1;
      return new Promise<Response>((resolve) => {
        if (init?.signal) resolveSignaled = resolve;
        else resolveDeduped = resolve;
      });
    },
  });
  const ac = new AbortController();
  const dedupedA = client.load('/items');
  const signaled = client.load('/items', { signal: ac.signal });
  resolveSignaled(
    new Response(
      JSON.stringify({ status: 200, path: '/items', params: {}, query: {}, data: 'signaled' }),
      { status: 200 }
    )
  );
  assert.equal((await signaled).data, 'signaled');
  const dedupedB = client.load('/items');
  assert.equal(fetchCalls, 2);
  resolveDeduped(
    new Response(
      JSON.stringify({ status: 200, path: '/items', params: {}, query: {}, data: 'deduped' }),
      { status: 200 }
    )
  );
  assert.equal((await dedupedA).data, 'deduped');
  assert.equal((await dedupedB).data, 'deduped');
});

test('Phase 113: pro view primitives — Show zero-remount/hydration, reactive Portal, lazyComponent retries/timeout/reset, ErrorBoundary resetKeys/onReset, Suspense epoch/hooks/timeout, own-property slots & cleanup-on-throw (ADR-116)', async () => {
  // 1. Show: static children preserve DOM identity across truthy->truthy updates; keyed remounts
  const session = signal<{ id: number } | null>({ id: 1 });
  let staticMounts = 0;
  let keyedMounts = 0;
  const StaticDash = defineComponent(() => {
    staticMounts += 1;
    return h('section', null, 'Dash');
  });
  const KeyedDash = defineComponent(() => {
    keyedMounts += 1;
    return h('section', null, 'Keyed');
  });
  const dom1 = createMockDom();
  const showHandle = mountView(
    dom1.adapter.createElement('div'),
    h(
      Fragment,
      null,
      h(Show, { when: () => session.get(), children: h(StaticDash, null) }),
      h(Show, { when: () => session.get(), keyed: true, children: h(KeyedDash, null) })
    ),
    { document: dom1.adapter }
  );
  assert.equal(staticMounts, 1);
  assert.equal(keyedMounts, 1);
  session.set({ id: 2 });
  assert.equal(staticMounts, 1);
  assert.equal(keyedMounts, 2);
  session.set(null);
  session.set({ id: 3 });
  assert.equal(staticMounts, 2);
  assert.equal(keyedMounts, 3);
  showHandle.unmount();

  // Marked SSR hydration of Show
  const hDom = createMockDom();
  const hRoot = hDom.adapter.createElement('div');
  const hP = hDom.adapter.createElement('p');
  hP.appendChild(hDom.adapter.createTextNode('Hyd'));
  hRoot.appendChild(hDom.adapter.createComment!('vwf-d'));
  hRoot.appendChild(hP);
  hRoot.appendChild(hDom.adapter.createComment!('/vwf-d'));
  const hFlag = signal<{ v: number } | null>({ v: 1 });
  let hMounts = 0;
  let hMismatches = 0;
  const hShow = hydrateView(
    hRoot,
    h(Show, {
      when: () => hFlag.get(),
      children: h(defineComponent(() => {
        hMounts += 1;
        return h('p', null, 'Hyd');
      }), null),
    }),
    { document: hDom.adapter, onMismatch: () => { hMismatches += 1; } }
  );
  assert.equal(hMismatches, 0);
  assert.equal(hMounts, 1);
  hFlag.set({ v: 2 });
  assert.equal(hMounts, 1);
  hShow.unmount();

  // 2. Portal: reactive target transitions null -> A -> A (no-op) -> B -> unmount
  const pDom = createMockDom();
  const targetA = pDom.adapter.createElement('div');
  const targetB = pDom.adapter.createElement('div');
  const pTarget = signal<DomElementLike | null>(null);
  let pMounts = 0;
  let pCleanups = 0;
  const pHandle = mountView(
    pDom.adapter.createElement('div'),
    Portal({
      target: () => pTarget.get(),
      children: h(defineComponent(() => {
        pMounts += 1;
        onCleanup(() => { pCleanups += 1; });
        return h('span', null, 'Overlay');
      }), null),
    }),
    { document: pDom.adapter }
  );
  assert.equal(pMounts, 0);
  pTarget.set(targetA);
  assert.equal(pMounts, 1);
  assert.equal(targetA.textContent, 'Overlay');
  pTarget.set(targetA);
  assert.equal(pMounts, 1);
  pTarget.set(targetB);
  assert.equal(pMounts, 2);
  assert.equal(pCleanups, 1);
  assert.equal(targetA.textContent, '');
  assert.equal(targetB.textContent, 'Overlay');
  pHandle.unmount();
  assert.equal(pCleanups, 2);
  assert.equal(targetB.textContent, '');

  // 3. lazyComponent: retries, timeoutMs & reset() recovery
  let attempts = 0;
  const RetryingLazy = lazyComponent(
    async () => {
      attempts += 1;
      if (attempts < 3) throw new Error(`transient-${attempts}`);
      return defineComponent(() => h('span', null, 'LoadedOk'));
    },
    { name: 'RetryingLazy', retries: 2, retryDelayMs: 5 }
  );
  const retryComp = await RetryingLazy.preload();
  assert.equal(attempts, 3);
  assert.ok(renderViewToString(h(retryComp, {})).html.includes('LoadedOk'));

  const TimedLazy = lazyComponent(() => new Promise<never>(() => {}), { name: 'TimedLazy', timeoutMs: 15 });
  await assert.rejects(
    () => TimedLazy.preload(),
    (err: unknown) => err instanceof ValdevraViewError && err.code === 'LAZY_COMPONENT_TIMEOUT'
  );

  let resetCalls = 0;
  const ResetLazy = lazyComponent(async () => {
    resetCalls += 1;
    if (resetCalls === 1) throw new Error('first-fail');
    return defineComponent(() => h('span', null, 'ResetOk'));
  });
  await assert.rejects(() => ResetLazy.preload(), /first-fail/);
  ResetLazy.reset();
  const resetComp = await ResetLazy.preload();
  assert.ok(renderViewToString(h(resetComp, {})).html.includes('ResetOk'));

  // 4. ErrorBoundary: resetKeys auto-reset & onReset reasons
  const shouldThrow = signal(true);
  const routeKey = signal('a');
  const resets: Array<{ reason: string; message: string }> = [];
  let manualReset: (() => void) | null = null;
  const ebDom = createMockDom();
  const ebRoot = ebDom.adapter.createElement('div');
  const ebHandle = mountView(
    ebRoot,
    h(ErrorBoundary, {
      resetKeys: () => [routeKey.get()],
      onReset: ({ reason, error }) => resets.push({ reason, message: error.message }),
      fallback: (_err, reset) => {
        manualReset = reset;
        return h('p', null, 'Fallback');
      },
      children: h(defineComponent(() => {
        if (shouldThrow.get()) throw new Error('eb-boom');
        return h('p', null, 'Recovered');
      }), null),
    }),
    { document: ebDom.adapter }
  );
  assert.equal(ebRoot.textContent, 'Fallback');
  shouldThrow.set(false);
  routeKey.set('b');
  assert.equal(ebRoot.textContent, 'Recovered');
  shouldThrow.set(true);
  assert.equal(ebRoot.textContent, 'Fallback');
  shouldThrow.set(false);
  assert.ok(manualReset);
  (manualReset as () => void)();
  assert.equal(ebRoot.textContent, 'Recovered');
  assert.deepEqual(resets, [
    { reason: 'resetKeys', message: 'eb-boom' },
    { reason: 'manual', message: 'eb-boom' },
  ]);
  ebHandle.unmount();

  // 5. Suspense: onPending/onResolve & stale-promise epoch fence + timeoutMs
  let pendCount = 0;
  let resCount = 0;
  let resolveStale!: () => void;
  let resolveFresh!: () => void;
  const staleP = new Promise<void>((r) => { resolveStale = r; });
  const freshP = new Promise<void>((r) => { resolveFresh = r; });
  const phase = signal<'stale' | 'fresh' | 'done'>('stale');
  let childEvaluations = 0;
  const spDom = createMockDom();
  const spRoot = spDom.adapter.createElement('div');
  const spHandle = mountView(
    spRoot,
    h(Suspense, {
      fallback: h('p', null, 'Loading'),
      onPending: () => { pendCount += 1; },
      onResolve: () => { resCount += 1; },
      children: h(defineComponent(() => {
        childEvaluations += 1;
        const p = phase.get();
        if (p === 'stale') throw staleP;
        if (p === 'fresh') throw freshP;
        return h('p', null, 'Done');
      }), null),
    }),
    { document: spDom.adapter }
  );
  assert.equal(spRoot.textContent, 'Loading');
  assert.equal(pendCount, 1);
  phase.set('fresh');
  const evalsBeforeStale = childEvaluations;
  resolveStale();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(childEvaluations, evalsBeforeStale); // stale promise fenced!
  phase.set('done');
  resolveFresh();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(spRoot.textContent, 'Done');
  assert.equal(resCount, 1);
  spHandle.unmount();

  let timeoutMsg = '';
  const stDom = createMockDom();
  const stHandle = mountView(
    stDom.adapter.createElement('div'),
    h(ErrorBoundary, {
      fallback: (err) => {
        timeoutMsg = err.message;
        return h('p', null, 'TimedOut');
      },
      children: h(Suspense, {
        fallback: h('p', null, 'Wait'),
        timeoutMs: 15,
        children: () => {
          throw new Promise(() => {});
        },
      }),
    }),
    { document: stDom.adapter }
  );
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(timeoutMsg.includes('timed out'));
  stHandle.unmount();

  // 6. useSlots().has() ignores null & inherited prototype keys
  let slotChecks: boolean[] = [];
  const slotSsr = renderViewToString(
    h(defineComponent(() => {
      const slots = useSlots();
      slotChecks = [
        slots.has('header'),
        slots.has('empty'),
        slots.has('toString'),
        slots.has('constructor'),
      ];
      return slots.render('header', undefined, 'fallback');
    }), { slots: { header: h('h2', null, 'Hdr'), empty: null } })
  );
  assert.ok(slotSsr.html.includes('<h2>Hdr</h2>'));
  assert.deepEqual(slotChecks, [true, false, false, false]);

  // 7. runComponent() flushes pre-registered onCleanup callbacks on throw
  let cleanedOnThrow = false;
  const throwDom = createMockDom();
  assert.throws(
    () => mountView(
      throwDom.adapter.createElement('div'),
      h(defineComponent(() => {
        onCleanup(() => { cleanedOnThrow = true; });
        throw new Error('render-throw-cleanup');
      }), null),
      { document: throwDom.adapter }
    ),
    /render-throw-cleanup/
  );
  assert.equal(cleanedOnThrow, true);
});

test('Phase 114 (ADR-117): data layer prototype-safe props, NDJSON stream abort/cancel & duplicate critical frame hardening', async () => {
  // 1. issuesToFieldErrors preserves inherited Object.prototype keys (toString/valueOf) as own props while blocking __proto__
  const client = createDataClient();
  const validatedLoader = defineDataLoader({
    id: 'adr117-field-errors',
    inputSchema: {
      safeParse: () => ({
        success: false as const,
        error: {
          issues: [
            { path: ['toString'], message: 'Invalid toString' },
            { path: ['valueOf'], message: 'Invalid valueOf' },
            { path: ['valueOf'], message: 'Second valueOf ignored' },
            { path: ['__proto__'], message: 'Blocked proto' },
            { path: ['constructor'], message: 'Blocked ctor' },
          ],
        },
      }),
    },
    run: () => 'never',
  });
  let caughtErr: ValdevraDataError | null = null;
  try {
    await client.fetchLoader(validatedLoader, {} as any);
  } catch (err) {
    caughtErr = err as ValdevraDataError;
  }
  assert.ok(caughtErr instanceof ValdevraDataError);
  assert.equal(caughtErr.code, 'LOADER_VALIDATION_ERROR');
  const fe = caughtErr.fieldErrors ?? {};
  assert.equal(Object.prototype.hasOwnProperty.call(fe, 'toString'), true);
  assert.equal(fe.toString, 'Invalid toString');
  assert.equal(Object.prototype.hasOwnProperty.call(fe, 'valueOf'), true);
  assert.equal(fe.valueOf, 'Invalid valueOf');
  assert.equal(Object.prototype.hasOwnProperty.call(fe, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(fe, 'constructor'), false);

  // 2. loadSequential sanitizes initial & step patches without polluting Object.prototype
  const initialObj = JSON.parse('{"base":1,"__proto__":{"pollutedInitial":true}}');
  const patchObj = JSON.parse('{"next":2,"__proto__":{"pollutedPatch":true},"constructor":"bad"}');
  const seqOut = await loadSequential(
    [() => patchObj],
    { initial: initialObj }
  );
  assert.equal(seqOut.base, 1);
  assert.equal(seqOut.next, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(seqOut, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(seqOut, 'constructor'), false);
  assert.equal((Object.prototype as Record<string, unknown>).pollutedInitial, undefined);
  assert.equal((Object.prototype as Record<string, unknown>).pollutedPatch, undefined);

  // 3. streamDeferredData().abort() closes the underlying ReadableStream cleanly
  let resolveSlowAbort!: (v: string) => void;
  const slowAbortPromise = new Promise<string>((r) => { resolveSlowAbort = r; });
  const abortable = streamDeferredData(deferData({ ok: true }, { slow: slowAbortPromise }));
  const abortReader = abortable.stream.getReader();
  const firstRead = await abortReader.read();
  assert.equal(firstRead.done, false);
  abortable.abort();
  const afterAbort = await abortReader.read();
  assert.equal(afterAbort.done, true);
  resolveSlowAbort('late');
  await new Promise((r) => setTimeout(r, 10));

  // 4. streamDeferredData() consumer reader.cancel() mid-stream causes no unhandled error when deferred settles
  let resolveLate!: (v: string) => void;
  let rejectLate!: (e: Error) => void;
  const cancellable = streamDeferredData(
    deferData(
      { page: 'home' },
      {
        a: new Promise<string>((r) => { resolveLate = r; }),
        b: new Promise<string>((_, rej) => { rejectLate = rej; }),
      }
    ),
    { exposeErrors: true }
  );
  const cancelReader = cancellable.stream.getReader();
  const critRead = await cancelReader.read();
  assert.equal(critRead.done, false);
  await cancelReader.cancel('client-gone');
  resolveLate('settled-after-cancel');
  rejectLate(new Error('rejected-after-cancel'));
  await new Promise((r) => setTimeout(r, 15));

  // 5. consumeDeferredStream ignores duplicate critical frames & rejects malformed NDJSON
  const enc = new TextEncoder();
  const dupStream = new ReadableStream<Uint8Array>({
    start(controller) {
      const f1 = JSON.stringify({ type: 'critical', ok: true, wire: serializeWireData({ version: 'first' }) });
      const f2 = JSON.stringify({ type: 'critical', ok: true, wire: serializeWireData({ version: 'second' }) });
      const f3 = JSON.stringify({ type: 'chunk', key: 'item', ok: true, wire: serializeWireData(42) });
      const f4 = JSON.stringify({ type: 'done', completedKeys: ['item'], failedKeys: [] });
      controller.enqueue(enc.encode(`${f1}\n${f2}\n${f3}\n${f4}\n`));
      controller.close();
    },
  });
  const consumed = await consumeDeferredStream<{ version: string }, { item: number }>(dupStream);
  const doneSummary = await consumed.done;
  assert.deepEqual(consumed.critical, { version: 'first' });
  assert.equal(consumed.slots.item.peek().data, 42);
  assert.deepEqual(doneSummary, { completedKeys: ['item'], failedKeys: [] });

  const badStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(enc.encode('{not-valid-json\n'));
      controller.close();
    },
  });
  await assert.rejects(
    () => consumeDeferredStream(badStream),
    (err: unknown) => err instanceof ValdevraDataError && err.code === 'STREAM_PROTOCOL_ERROR'
  );
});

test('Phase 115 (ADR-118): data client epoch fencing, idle rollback, wire $Map guard & loader wire POST parity', async () => {
  // 1. Stale-flight epoch fencing on invalidateTag() + force bypass of stale inflight dedupe
  let callNum = 0;
  let resolveFlight1!: (v: string) => void;
  let resolveFlight2!: (v: string) => void;
  const fencedLoader = defineDataLoader<void, string>({
    id: 'adr118.fenced',
    tags: ['items'],
    cache: { ttlMs: 60_000 },
    run: () => {
      callNum += 1;
      if (callNum === 1) return new Promise<string>((r) => { resolveFlight1 = r; });
      if (callNum === 2) return new Promise<string>((r) => { resolveFlight2 = r; });
      return Promise.resolve(`v${callNum}`);
    },
  });
  const dc = createDataClient();
  const f1Promise = dc.fetchLoader(fencedLoader);
  // Force fetch must NOT dedupe onto f1Promise
  const f2Promise = dc.fetchLoader(fencedLoader, undefined, { force: true });
  assert.equal(callNum, 2);
  // Resolve f2 first (fresh), then f1 (stale from earlier flight? same epoch so check invalidateKey fencing below)
  resolveFlight2('fresh-2');
  const f2Res = await f2Promise;
  assert.equal(f2Res.source, 'fresh');
  assert.equal(f2Res.data, 'fresh-2');
  // Invalidate key before f1 settles -> f1 must NOT overwrite cache
  await dc.invalidateKey(f2Res.key);
  resolveFlight1('stale-1');
  await f1Promise;
  assert.equal(dc.getQueryData(fencedLoader), undefined);

  // 2. clear() fences in-flight fetch so cache stays empty after clear
  let resolveCleared!: (v: string) => void;
  const clearLoader = defineDataLoader<void, string>({
    id: 'adr118.clear',
    cache: { ttlMs: 60_000 },
    run: () => new Promise<string>((r) => { resolveCleared = r; }),
  });
  const clearFlight = dc.fetchLoader(clearLoader);
  dc.clear();
  resolveCleared('should-not-stick');
  await clearFlight;
  assert.equal(dc.getQueryData(clearLoader), undefined);

  // 3. setQueryData / query.mutate() fences in-flight refetch and updates handle cleanly
  let resolveMutRace!: (v: string) => void;
  const mutLoader = defineDataLoader<void, string>({
    id: 'adr118.mutate',
    cache: { ttlMs: 60_000 },
    run: () => new Promise<string>((r) => { resolveMutRace = r; }),
  });
  const mutHandle = dc.query(mutLoader);
  assert.equal(mutHandle.isFetching.peek(), true);
  mutHandle.mutate('manual-win');
  assert.equal(mutHandle.status.peek(), 'success');
  assert.equal(mutHandle.data.peek(), 'manual-win');
  assert.equal(mutHandle.isFetching.peek(), false);
  resolveMutRace('stale-refetch-lose');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(mutHandle.data.peek(), 'manual-win');
  assert.equal(dc.getQueryData(mutLoader), 'manual-win');
  mutHandle.dispose();

  // 4. optimisticUpdate().rollback() on empty key resets active handle to idle (not success/undefined)
  const emptyLoader = defineDataLoader<void, string>({
    id: 'adr118.empty',
    cache: { ttlMs: 60_000 },
    run: () => 'loaded',
  });
  const idleHandle = dc.query(emptyLoader, undefined, { immediate: false });
  assert.equal(idleHandle.status.peek(), 'idle');
  const optEmpty = dc.optimisticUpdate(emptyLoader, 'temp-val');
  assert.equal(idleHandle.status.peek(), 'success');
  assert.equal(idleHandle.data.peek(), 'temp-val');
  optEmpty.rollback();
  assert.equal(idleHandle.status.peek(), 'idle');
  assert.equal(idleHandle.data.peek(), undefined);
  assert.equal(idleHandle.updatedAt.peek(), null);
  assert.equal(dc.getQueryData(emptyLoader), undefined);
  idleHandle.dispose();

  // 5. deserializeWireData rejects malformed $Map entries with typed WIRE_DECODE_ERROR
  assert.throws(
    () => deserializeWireData(JSON.stringify({ $vwf: 1, pool: [['$Map', [null]]] })),
    (err: unknown) => err instanceof ValdevraDataError && err.code === 'WIRE_DECODE_ERROR' && err.status === 400
  );

  // 6. createDataLoaderHandler decodes application/vnd.valdevra.wire+json POST payloads
  const echoLoader = defineDataLoader<{ at: Date; big: bigint }, { iso: string; bigStr: string }>({
    id: 'adr118.wireEcho',
    run: ({ input }) => ({
      iso: input.at instanceof Date ? input.at.toISOString() : 'not-date',
      bigStr: typeof input.big === 'bigint' ? input.big.toString() : 'not-bigint',
    }),
  });
  const loaderHandler = createDataLoaderHandler([echoLoader]);
  const wireResp = await loaderHandler(
    new Request('http://valdevra.local/_valdevra/data/adr118.wireEcho', {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.valdevra.wire+json' },
      body: serializeWireData({ at: new Date('2026-12-22T01:00:00.000Z'), big: 90071992547409931n }),
    })
  );
  assert.equal(wireResp.status, 200);
  const wireJson = await wireResp.json() as { ok: boolean; data: { iso: string; bigStr: string } };
  assert.equal(wireJson.ok, true);
  assert.deepEqual(wireJson.data, { iso: '2026-12-22T01:00:00.000Z', bigStr: '90071992547409931' });
});

test('Phase 116 (ADR-119): viewInterop resource security, dedupe normalization, a11y audit & diagnostics hardening', () => {
  // 1. isSafeHintHref blocks /\ protocol-relative backslash, \host, file:, ftp:, SVG data: while keeping safe URLs
  const filteredHints = dedupeRenderResources([
    { rel: 'stylesheet', href: '/\\evil.com/x.css' },
    { rel: 'stylesheet', href: '\\evil.com/x.css' },
    { rel: 'stylesheet', href: 'file:///etc/passwd' },
    { rel: 'stylesheet', href: 'ftp://example.com/a.css' },
    { rel: 'preload', as: 'image', href: 'data:image/svg+xml,<svg/>' },
    { rel: 'preload', as: 'FONT', href: '/fonts/inter.woff2', crossorigin: 'ANONYMOUS' as 'anonymous', media: ' screen ' },
    { rel: 'preload', as: 'font', href: '/fonts/inter.woff2', crossorigin: 'anonymous', media: 'screen' },
    { rel: 'preload', as: 'image', href: 'data:image/png;base64,iVBORw0KGgo=' },
    { rel: 'stylesheet', href: 'https://cdn.example.com/app.css' },
  ]);
  assert.equal(filteredHints.length, 3);
  assert.equal(filteredHints[0].as, 'font');
  assert.equal(filteredHints[0].crossorigin, 'anonymous');
  assert.equal(filteredHints[0].media, 'screen');
  assert.equal(filteredHints[1].href, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(filteredHints[2].href, 'https://cdn.example.com/app.css');

  // 2. renderResourceHintTags rejects control/whitespace CSP nonces and preserves safe nonces
  const badNonceHtml = renderResourceHintTags(
    [{ rel: 'stylesheet', href: '/app.css' }],
    { nonce: 'bad nonce\r\nx' }
  );
  assert.ok(!badNonceHtml.includes('nonce='));
  const goodNonceHtml = renderResourceHintTags(
    [{ rel: 'stylesheet', href: '/app.css' }],
    { nonce: 'abc123XYZ' }
  );
  assert.ok(goodNonceHtml.includes('nonce="abc123XYZ"'));

  // 3. auditRenderTreeA11y: <label for> inside aria-hidden must NOT silence INPUT_MISSING_LABEL
  const hiddenLabelTree = h('div', null,
    h('div', { 'aria-hidden': 'true' }, h('label', { htmlFor: 'email-fld' }, 'Email')),
    h('input', { id: 'email-fld', type: 'text' })
  );
  const hiddenLabelReport = auditRenderTreeA11y(hiddenLabelTree);
  assert.equal(hiddenLabelReport.passed, false);
  assert.ok(hiddenLabelReport.issues.some((i) => i.code === 'INPUT_MISSING_LABEL'));

  // 4. auditRenderTreeA11y: whitespace-only <a href="   "> is not flagged focusable inside aria-hidden, real href is
  const blankHrefReport = auditRenderTreeA11y(
    h('div', { 'aria-hidden': 'true' }, h('a', { href: '   ' }, 'spacer'))
  );
  assert.equal(blankHrefReport.issues.some((i) => i.code === 'INVALID_ARIA_HIDDEN_FOCUSABLE'), false);
  const realHrefReport = auditRenderTreeA11y(
    h('div', { 'aria-hidden': 'true' }, h('a', { href: '/go' }, 'go'))
  );
  assert.ok(realHrefReport.issues.some((i) => i.code === 'INVALID_ARIA_HIDDEN_FOCUSABLE'));

  // 5. auditRenderTreeA11y: own-property readStaticProp ignores inherited Object.prototype properties
  const protoTitle = Object.create({ title: 'inherited-title' }) as Record<string, unknown>;
  const protoBtnReport = auditRenderTreeA11y(h('button', protoTitle));
  assert.ok(protoBtnReport.issues.some((i) => i.code === 'BUTTON_MISSING_NAME'));

  // 6. createRenderDiagnosticsSession().record() handles null-prototype detail safely
  const diagSession = createRenderDiagnosticsSession();
  diagSession.record({
    kind: 'error',
    component: 'Test',
    durationMs: 1.5,
    detail: Object.create(null) as unknown as string,
  });
  const summary = diagSession.getSummary();
  assert.equal(summary.errors, 1);
  assert.equal(summary.recent[0].detail, '[unserializable]');
});

test('Phase 117 (ADR-120): viewComponents Escape isolation, selector escaping, Tabs tabindex fallback & headless DOM guards', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    focus?: () => void;
    contains?: (node: unknown) => boolean;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Tabs: roving tabindex falls back to first enabled tab when defaultActiveId is disabled or unmatched
  const tabsHost = dom.document.createElement('div') as unknown as TestDomEl;
  const tabsMount = mountView(
    tabsHost,
    h(Tabs, {
      idPrefix: 't120',
      defaultActiveId: 'dis',
      items: [
        { id: 'dis', label: 'Disabled', disabled: true, content: 'd' },
        { id: 'a\\b"c', label: 'Special', content: 's' },
        { id: 'last', label: 'Last', content: 'l' },
      ],
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const tabButtons = tabsHost.querySelectorAll('[role="tab"]');
  assert.equal(tabButtons.length, 3);
  assert.equal(tabButtons[0].getAttribute('tabindex'), '-1');
  assert.equal(tabButtons[1].getAttribute('tabindex'), '0');
  assert.equal(tabButtons[2].getAttribute('tabindex'), '-1');

  // Selector escaping: ArrowRight from disabled tab focuses tab with backslash & quote id without throwing
  const tabList = tabsHost.querySelector('[role="tablist"]')!;
  let capturedSelector = '';
  const origQs = tabList.querySelector.bind(tabList);
  tabList.querySelector = (sel: string) => {
    capturedSelector = sel;
    return origQs(sel);
  };
  tabList.dispatch('keydown', { key: 'ArrowRight', preventDefault() {} });
  await nextTick();
  assert.ok(capturedSelector.includes('data-vwf-tab-id='));
  assert.ok(capturedSelector.includes('\\\\') && capturedSelector.includes('\\"'));
  tabsMount.unmount();

  // 2. Tabs: when all items are disabled, no tab receives tabindex="0"
  const allDisHost = dom.document.createElement('div') as unknown as TestDomEl;
  const allDisMount = mountView(
    allDisHost,
    h(Tabs, {
      idPrefix: 'td120',
      items: [
        { id: 'x', label: 'X', disabled: true, content: 'x' },
        { id: 'y', label: 'Y', disabled: true, content: 'y' },
      ],
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  for (const btn of allDisHost.querySelectorAll('[role="tab"]')) {
    assert.equal(btn.getAttribute('tabindex'), '-1');
  }
  allDisMount.unmount();

  // 3. Nested overlay Escape isolation & headless DOM guards
  const prevDoc = (globalThis as any).document;
  const docListeners = new Map<string, Set<(ev: any) => void>>();
  const fakeBody = dom.document.createElement('div') as unknown as TestDomEl & {
    style: { overflow: string };
  };
  fakeBody.style = { overflow: '' };
  (globalThis as any).document = {
    activeElement: null,
    body: fakeBody,
    addEventListener(type: string, fn: (ev: any) => void) {
      let s = docListeners.get(type);
      if (!s) {
        s = new Set();
        docListeners.set(type, s);
      }
      s.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      docListeners.get(type)?.delete(fn);
    },
  };
  try {
    // 3a. DropdownMenu Escape calls stopPropagation on menu surface & open trigger
    const dmHost = dom.document.createElement('div') as unknown as TestDomEl;
    const dmMount = mountView(
      dmHost,
      h(DropdownMenu, {
        label: 'More',
        items: [{ id: 'a\\b"c', label: 'Escaped' }],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const dmTrigger = dmHost.querySelector('button')!;
    dmTrigger.dispatch('click', {});
    await nextTick();
    const menuEl = dmHost.querySelector('[role="menu"]')!;
    let menuStopped = false;
    let menuPrevented = false;
    menuEl.dispatch('keydown', {
      key: 'Escape',
      preventDefault() {
        menuPrevented = true;
      },
      stopPropagation() {
        menuStopped = true;
      },
    });
    await nextTick();
    assert.equal(menuPrevented, true);
    assert.equal(menuStopped, true);

    dmTrigger.dispatch('click', {});
    await nextTick();
    let triggerStopped = false;
    dmTrigger.dispatch('keydown', {
      key: 'Escape',
      preventDefault() {},
      stopPropagation() {
        triggerStopped = true;
      },
    });
    await nextTick();
    assert.equal(triggerStopped, true);
    dmMount.unmount();

    // 3b. Combobox Escape stops propagation ONLY when open, and mousedown without .contains() does not throw
    const cbHost = dom.document.createElement('div') as unknown as TestDomEl;
    const cbMount = mountView(
      cbHost,
      h(Combobox, {
        ariaLabel: 'Region',
        options: [{ value: 'us', label: 'US' }],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const cbInput = cbHost.querySelector('input')!;
    // Closed Escape must NOT stop propagation (lets parent Dialog handle Escape)
    let closedStopped = false;
    cbInput.dispatch('keydown', {
      key: 'Escape',
      preventDefault() {},
      stopPropagation() {
        closedStopped = true;
      },
    });
    assert.equal(closedStopped, false);
    // Open via ArrowDown, then Escape MUST stop propagation and preventDefault
    cbInput.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
    await nextTick();
    let openStopped = false;
    let openPrevented = false;
    cbInput.dispatch('keydown', {
      key: 'Escape',
      preventDefault() {
        openPrevented = true;
      },
      stopPropagation() {
        openStopped = true;
      },
    });
    assert.equal(openPrevented, true);
    assert.equal(openStopped, true);
    // Headless mousedown without .contains() must not throw
    for (const fn of Array.from(docListeners.get('mousedown') ?? [])) {
      fn({ target: {} });
    }
    cbMount.unmount();

    // 3c. Dialog Tab handling without .contains() or .focus() on headless DOM does not throw
    const dlgOpen = signal(true);
    const dlgHost = dom.document.createElement('div') as unknown as TestDomEl;
    const dlgMount = mountView(
      dlgHost,
      h(Dialog, {
        open: dlgOpen,
        onClose: () => dlgOpen.set(false),
        title: 'Headless',
        ssrInline: true,
        children: h('button', { type: 'button' }, 'Ok'),
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    await nextTick();
    const dlgPanel = fakeBody.querySelector('[role="dialog"]')!;
    assert.ok(dlgPanel);
    delete dlgPanel.contains;
    delete dlgPanel.focus;
    for (const btn of dlgPanel.querySelectorAll('button')) {
      delete btn.focus;
    }
    for (const fn of Array.from(docListeners.get('keydown') ?? [])) {
      fn({ key: 'Tab', shiftKey: false, preventDefault() {}, stopPropagation() {} });
      fn({ key: 'Tab', shiftKey: true, preventDefault() {}, stopPropagation() {} });
    }
    dlgMount.unmount();
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Phase 118 (ADR-121): viewProComponents Avatar backslash guard, CopyButton dispose guard, prototype-safe tone/trend, Escape isolation & MultiSelect headless guard', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    value?: string;
    contains?: (node: unknown) => boolean;
    focus?: () => void;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 1. Avatar blocks /\ and \ protocol-relative backslash URLs (falls back to initials)
  const badAvatar1 = renderViewToString(h(Avatar, { name: 'Ada Lovelace', src: '/\\evil.com/a.png' })).html;
  assert.ok(!badAvatar1.includes('<img'));
  assert.ok(badAvatar1.includes('AL'));
  const badAvatar2 = renderViewToString(h(Avatar, { name: 'Ada Lovelace', src: '\\evil.com/a.png' })).html;
  assert.ok(!badAvatar2.includes('<img'));
  assert.ok(badAvatar2.includes('AL'));

  // 2. StatusDot & StatCard ignore Object.prototype keys ('toString' / 'constructor')
  const protoDot = renderViewToString(
    h(StatusDot, { label: 'Node', tone: 'toString' as unknown as 'online' })
  ).html;
  assert.ok(protoDot.includes('data-vwf-status-dot="neutral"'));
  assert.ok(protoDot.includes('#94a3b8'));
  const protoStat = renderViewToString(
    h(StatCard, { label: 'RPS', value: 42, delta: '10%', trend: 'constructor' as unknown as 'up' })
  ).html;
  assert.ok(protoStat.includes('data-trend="flat"'));
  assert.ok(protoStat.includes('Unchanged at 10%'));

  // 3. TagInput ignores synthetic input events while disabled
  const tagHost = dom.document.createElement('div') as unknown as TestDomEl;
  const tagSig = signal<string[]>([]);
  const tagMount = mountView(
    tagHost,
    h(TagInput, { label: 'Tags', tags: tagSig, disabled: true }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const tagInput = tagHost.querySelector('input')!;
  tagInput.dispatch('input', { target: { value: 'one,two' } });
  assert.deepEqual(tagSig.get(), []);
  tagMount.unmount();

  // 4. CopyButton does not fire onCopy/onCopyError after unmount while clipboard promise is pending
  const prevClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator ?? {}, 'clipboard');
  let resolveWrite: (() => void) | undefined;
  let onCopyCalled = false;
  let onCopyErrCalled = false;
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: () =>
        new Promise<void>((resolve) => {
          resolveWrite = resolve;
        }),
    },
  });
  try {
    const cbHost = dom.document.createElement('div') as unknown as TestDomEl;
    const cbMount = mountView(
      cbHost,
      h(CopyButton, {
        value: 'secret-token',
        resetMs: 50,
        onCopy: () => {
          onCopyCalled = true;
        },
        onCopyError: () => {
          onCopyErrCalled = true;
        },
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    cbHost.querySelector('button')!.dispatch('click', {});
    cbMount.unmount();
    if (resolveWrite) resolveWrite();
    await nextTick();
    assert.equal(onCopyCalled, false);
    assert.equal(onCopyErrCalled, false);
  } finally {
    if (prevClipboard) Object.defineProperty(globalThis.navigator, 'clipboard', prevClipboard);
    else delete (globalThis.navigator as unknown as Record<string, unknown>).clipboard;
  }

  // 5. SearchField stops Escape propagation ONLY when query is non-empty
  const sfHost = dom.document.createElement('div') as unknown as TestDomEl;
  const sfVal = signal('valdevra');
  const sfMount = mountView(
    sfHost,
    h(SearchField, { label: 'Search', value: sfVal }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const sfInput = sfHost.querySelector('input')!;
  let nonEmptyStopped = false;
  sfInput.dispatch('keydown', {
    key: 'Escape',
    preventDefault() {},
    stopPropagation() {
      nonEmptyStopped = true;
    },
  });
  assert.equal(nonEmptyStopped, true);
  assert.equal(sfVal.get(), '');
  let emptyStopped = false;
  sfInput.dispatch('keydown', {
    key: 'Escape',
    preventDefault() {},
    stopPropagation() {
      emptyStopped = true;
    },
  });
  assert.equal(emptyStopped, false);
  sfMount.unmount();

  // 6. MultiSelect stops Escape propagation when open & stays open on headless pointerdown without .contains()
  const prevDoc = (globalThis as any).document;
  const docListeners = new Map<string, Set<(ev: any) => void>>();
  (globalThis as any).document = {
    activeElement: null,
    addEventListener(type: string, fn: (ev: any) => void) {
      let s = docListeners.get(type);
      if (!s) {
        s = new Set();
        docListeners.set(type, s);
      }
      s.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      docListeners.get(type)?.delete(fn);
    },
  };
  try {
    const msHost = dom.document.createElement('div') as unknown as TestDomEl;
    const msMount = mountView(
      msHost,
      h(MultiSelect, {
        label: 'Regions',
        options: [
          { value: 'us', label: 'US' },
          { value: 'eu', label: 'EU' },
        ],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const msTrigger = msHost.querySelector('button')!;
    msTrigger.dispatch('click', {});
    await nextTick();
    assert.ok(msHost.querySelector('[role="listbox"]'));
    // Strip .contains on root to simulate minimal/headless DOM
    const msRoot = msHost.querySelector('[data-vwf-multiselect]')!;
    delete msRoot.contains;
    for (const fn of Array.from(docListeners.get('pointerdown') ?? [])) {
      fn({ target: {} });
    }
    await nextTick();
    assert.ok(msHost.querySelector('[role="listbox"]'));

    let msStopped = false;
    msRoot.dispatch('keydown', {
      key: 'Escape',
      preventDefault() {},
      stopPropagation() {
        msStopped = true;
      },
    });
    await nextTick();
    assert.equal(msStopped, true);
    assert.equal(msHost.querySelector('[role="listbox"]'), null);
    msMount.unmount();
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Phase 119 (ADR-127): testing.ts cyclic Set/Map deepEqual, DAG toMatchObject, RegExp flags, async toHaveProperty(undefined), minScore, FakeClock, afterAll & TestDom parity', async () => {
  const {
    createFakeClock,
    createSnapshotStore,
    createTestDom,
    createTestSuite,
    deepEqual,
    expect,
    renderTestView,
  } = await import('./testing.ts');

  // 1. Cyclic Set/Map deepEqual does not stack-overflow
  const s1 = new Set<unknown>();
  s1.add(s1);
  const s2 = new Set<unknown>();
  s2.add(s2);
  assert.equal(deepEqual(s1, s2), true);

  const m1 = new Map<unknown, unknown>();
  m1.set('self', m1);
  const m2 = new Map<unknown, unknown>();
  m2.set('self', m2);
  assert.equal(deepEqual(m1, m2), true);

  // 2. Shared non-cyclic reference in toMatchObject validates every branch
  const shared = { role: 'admin' };
  assert.throws(() => {
    expect({ a: { role: 'admin' }, b: { role: 'viewer' } }).toMatchObject({
      a: shared,
      b: shared,
    });
  });

  // 3. Stateful /g and /y RegExp flags do not flake toThrow() or queryByText()
  const globalErrRe = /boom/g;
  expect(() => {
    throw new Error('boom happened');
  }).toThrow(globalErrRe);
  expect(() => {
    throw new Error('boom happened');
  }).toThrow(globalErrRe);

  const stickyRe = /Ready/y;
  const view = renderTestView(() => h('div', null, h('span', null, 'Ready')));
  assert.ok(view.queryByText(stickyRe));
  assert.ok(view.queryByText(stickyRe));
  view.unmount();

  // 4. Snapshot initial seed filters unsafe prototype keys & non-strings
  const initObj = Object.create(null) as Record<string, string>;
  initObj['__proto__'] = '"evil"';
  initObj['constructor'] = '"evil"';
  initObj['ok'] = '"good"';
  const snapStore = createSnapshotStore({ initial: initObj });
  assert.equal(snapStore.has('__proto__'), false);
  assert.equal(snapStore.has('constructor'), false);
  assert.equal(snapStore.get('ok'), '"good"');

  // 5. Async .resolves.toHaveProperty preserves explicit undefined expected value
  await assert.rejects(
    async () => {
      await expect(Promise.resolve({ a: 1 })).resolves.toHaveProperty('a', undefined);
    },
    /Expected property "a" to equal undefined/
  );
  await expect(Promise.resolve({ a: undefined })).resolves.toHaveProperty('a', undefined);

  // 6. toBeAccessible respects explicit minScore even when allowWarnings is true
  assert.throws(() => {
    expect('<html lang="en"><body><main><img src="a.png" alt="ok" /><a href="/x">click here</a></main></body></html>').toBeAccessible({
      allowWarnings: true,
      minScore: 100,
    });
  });

  // 7. FakeClock rejects invalid timestamps and normalizes NaN intervals to 1ms
  assert.throws(() => createFakeClock(Number.NaN), /valid finite timestamp/);
  const clock = createFakeClock(0);
  assert.throws(() => clock.setSystemTime(new Date('invalid')), /valid finite timestamp/);
  let ticks = 0;
  const ivId = clock.setInterval(() => {
    ticks += 1;
  }, Number.NaN);
  clock.tick(3);
  clock.clearInterval(ivId);
  assert.equal(ticks, 3);

  // 8. TestSuite formatEachTitle handles BigInt/cyclic %j, clamps huge timeoutMs, and runs all afterAll hooks
  const order: string[] = [];
  const suite = createTestSuite('ADR-127 Suite');
  suite.afterAll(() => {
    order.push('afterAll-1');
  });
  suite.afterAll(() => {
    order.push('afterAll-2');
    throw new Error('teardown-boom');
  });
  const cyclicRow: Record<string, unknown> = { ok: true };
  cyclicRow.self = cyclicRow;
  suite.it.each([cyclicRow])('handles cyclic %j', (row) => {
    expect(row.ok).toBe(true);
  }, { timeoutMs: 1e12 });
  await assert.rejects(() => suite.run(), /teardown-boom/);
  assert.deepEqual(order, ['afterAll-2', 'afterAll-1']);

  // 9. TestDom supports remove(), capture/once options, and duplicate listener deduplication
  const dom = createTestDom('div');
  const btn = dom.createElement('button');
  dom.root.appendChild(btn);
  let hits = 0;
  const onClick = () => {
    hits += 1;
  };
  btn.addEventListener('click', onClick, { capture: false });
  btn.addEventListener('click', onClick, { capture: false });
  btn.addEventListener('click', onClick, { capture: true, once: true });
  btn.dispatch('click');
  assert.equal(hits, 2); // 1 bubble + 1 capture(once)
  btn.dispatch('click');
  assert.equal(hits, 3); // capture(once) auto-removed
  btn.removeEventListener('click', onClick, { capture: false });
  btn.dispatch('click');
  assert.equal(hits, 3);
  btn.remove();
  assert.equal(dom.root.children.length, 0);
});

test('Phase 120 (ADR-129): env/config DAG serialization, Error/RegExp diffing, logger & unsafe binding guards', async () => {
  const { createLogger } = await import('./config.ts');

  // 1. diffConfig treats shared non-cyclic references identically to structurally equal objects
  const shared = { host: 'db.local', port: 5432 };
  assert.deepEqual(
    diffConfig({ a: shared, b: shared }, { a: { host: 'db.local', port: 5432 }, b: { host: 'db.local', port: 5432 } }),
    []
  );

  // 2. diffConfig detects RegExp and Error changes instead of collapsing both to "{}"
  const reDiffs = diffConfig({ pattern: /alpha/i }, { pattern: /beta/g });
  assert.equal(reDiffs.length, 1);
  assert.equal(reDiffs[0].kind, 'changed');
  const errDiffs = diffConfig({ lastErr: new Error('timeout') }, { lastErr: new Error('denied') });
  assert.equal(errDiffs.length, 1);
  assert.equal(errDiffs[0].kind, 'changed');

  // 3. createLogger preserves shared non-cyclic refs and emits structured Error/RegExp fields
  const logs: string[] = [];
  const logger = createLogger({ format: 'json', sink: (_entry, formatted) => logs.push(formatted) });
  const leaf = { id: 'svc-1' };
  const cyclic: Record<string, unknown> = { ok: true };
  cyclic.self = cyclic;
  logger.error('dag-check', { first: leaf, second: leaf, err: new TypeError('bad-arg'), re: /ok/, cyclic });
  const parsed = JSON.parse(logs[0] ?? '{}');
  assert.deepEqual(parsed.context.first, { id: 'svc-1' });
  assert.deepEqual(parsed.context.second, { id: 'svc-1' });
  assert.deepEqual(parsed.context.err, { name: 'TypeError', message: 'bad-arg' });
  assert.equal(parsed.context.re, '/ok/');
  assert.equal(parsed.context.cyclic.self, '[Circular]');

  // 4. createConfigStore skips unsafe dot-path envBindings so provenance/diagnostics never report applied: true
  const store = createConfigStore({
    schema: v.object({ name: v.string() }),
    defaults: { name: 'ok' },
    envSource: { BAD_VAL: '1' },
    envBindings: {
      'safe.__proto__.polluted': { env: 'BAD_VAL', secret: true },
    },
  });
  const diag = store.diagnose();
  assert.equal(diag.envBindingsApplied.length, 0);
  assert.equal(store.explain('safe.__proto__.polluted'), null);

  // 5. interpolateEnv handles inherited prototype keys on meta safely
  const expanded = interpolateEnv({ VAL: '${toString}' }, { baseEnv: {}, meta: {} });
  assert.equal(expanded.VAL, '');
});

test('Phase 121 (ADR-132): AuditLog recordAsync linearization against concurrent sync writes & non-finite HSTS guard', async () => {
  // 1. Concurrent sync record() during async HMAC signing must not fork the audit hash chain
  const audit = createAuditLog({ signingSecret: 'super-secret-signing-key-123456' });
  const asyncPromises = [
    audit.recordAsync({ category: 'auth', action: 'login:async-1', outcome: 'allowed' }),
    audit.recordAsync({ category: 'auth', action: 'login:async-2', outcome: 'allowed' }),
  ];
  audit.record({ category: 'runtime', action: 'sync:interleave', outcome: 'allowed' });
  await Promise.all(asyncPromises);
  assert.equal(audit.count(), 3);
  const chainCheck = audit.verifyIntegrity();
  assert.equal(chainCheck.valid, true);
  assert.equal(chainCheck.checkedCount, 3);
  const cryptoCheck = await audit.verifyCryptographicIntegrity({ requireSignatures: false });
  assert.equal(cryptoCheck.valid, true);
  assert.equal(cryptoCheck.signedCount, 2);

  // 2. Non-finite hstsMaxAge is flagged instead of silently bypassing SEC_HSTS_SHORT_MAX_AGE
  const report = auditSecurityConfig({ hstsMaxAge: Number.NaN });
  assert.ok(report.issues.some((i) => i.code === 'SEC_HSTS_SHORT_MAX_AGE'));
});

test('Phase 122 (ADR-133): CSS keyframe ident boundaries, roving tabindex NaN guards & chunked Redis delByPrefix', async () => {
  // 1. scopeCss keyframe renaming must preserve hyphenated names, rewrite duplicates, and stay prototype-safe
  const scoped = scopeCss(
    `
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      .a { animation: fade-in 1s, fade 0.5s; }
      .b { animation-name: spin, spin; }
    `,
    'AnimCard',
    { mode: 'attribute', minify: true }
  );
  assert.ok(scoped.css.includes('fade-in 1s'), `hyphenated animation name must not be corrupted: ${scoped.css}`);
  const fadeScoped = scoped.css.match(/@keyframes\s+(fade_[^\s{]+)/)?.[1];
  const spinScoped = scoped.css.match(/@keyframes\s+(spin_[^\s{]+)/)?.[1];
  assert.ok(fadeScoped, 'expected scoped fade keyframe');
  assert.ok(spinScoped, 'expected scoped spin keyframe');
  assert.ok(scoped.css.includes(`${fadeScoped} 0.5s`), 'expected standalone fade reference to be scoped');
  assert.ok(
    scoped.css.includes(`animation-name:${spinScoped},${spinScoped}`) ||
      scoped.css.includes(`animation-name: ${spinScoped}, ${spinScoped}`),
    `expected both duplicate spin references to be scoped: ${scoped.css}`
  );

  // 2. createRovingTabindex must never poison active index to NaN
  const rovingNan = createRovingTabindex(3, Number.NaN);
  assert.equal(rovingNan.getActiveIndex(), 0);
  assert.equal(rovingNan.getTabIndex(0), 0);
  assert.equal(rovingNan.setActiveIndex(Number.NaN), 0);
  assert.equal(rovingNan.setActiveIndex(Number.POSITIVE_INFINITY), 0);
  assert.equal(rovingNan.setActiveIndex(2.9), 2);
  assert.equal(rovingNan.reset(), 0);
  const rovingBadCount = createRovingTabindex(Number.NaN, 5);
  assert.equal(rovingBadCount.getActiveIndex(), 0);
  assert.equal(rovingBadCount.onKeyDown('ArrowDown'), 0);

  // 3. adaptRedisLikeCache chunks delByPrefix into batches of 500 and clamps EX TTL
  const allKeys = Array.from({ length: 1205 }, (_, i) => `k:${i}`);
  const batchSizes: number[] = [];
  const recordedTtls: number[] = [];
  const adapter = adaptRedisLikeCache(
    {
      async get() { return null; },
      async set(_k: string, _v: string, _mode?: unknown, ttl?: unknown) {
        if (typeof ttl === 'number') recordedTtls.push(ttl);
      },
      async del(...keys: string[]) {
        batchSizes.push(keys.length);
        return keys.length;
      },
      async keys() { return allKeys; },
    },
    { mode: 'ioredis' }
  );
  await adapter.set('big', 'val', 1e12);
  assert.equal(recordedTtls[0], 2_147_483_647);
  const deleted = await adapter.delByPrefix!('k:');
  assert.equal(deleted, 1205);
  assert.deepEqual(batchSizes, [500, 500, 205]);
});

test('Phase 123 (ADR-134): NumberSchema.multipleOf() rejects non-finite steps and ratio overflow and omits invalid JSON Schema', () => {
  const nanStep = v.number().multipleOf(Number.NaN);
  assert.equal(nanStep.safeParse(10).success, false);
  assert.equal(nanStep.toJsonSchema().multipleOf, undefined);

  const infStep = v.number().multipleOf(Number.POSITIVE_INFINITY);
  assert.equal(infStep.safeParse(0).success, false);
  assert.equal(infStep.toJsonSchema().multipleOf, undefined);

  const negStep = v.number().multipleOf(-2);
  assert.equal(negStep.safeParse(4).success, false);
  assert.equal(negStep.toJsonSchema().multipleOf, undefined);

  const overflowRatio = v.number().multipleOf(1e-308);
  assert.equal(overflowRatio.safeParse(1e308).success, false);
  assert.equal(overflowRatio.toJsonSchema().multipleOf, 1e-308);

  const valid = v.number().multipleOf(0.5);
  assert.equal(valid.safeParse(2.5).success, true);
  assert.equal(valid.safeParse(2.3).success, false);
  assert.equal(valid.toJsonSchema().multipleOf, 0.5);
});

test('Phase 124 (ADR-137): createHealthRegistry suppresses unhandled rejections when a probe fails after timeout', async () => {
  let unhandled = false;
  const onUnhandled = () => { unhandled = true; };
  process.once('unhandledRejection', onUnhandled);
  try {
    const registry = createHealthRegistry({ defaultTimeoutMs: 15 });
    registry.register('late-fail', async () => {
      await new Promise((r) => setTimeout(r, 40));
      throw new Error('late failure after timeout');
    });
    const report = await registry.runAll();
    assert.equal(report.status, 'unhealthy');
    assert.match(report.checks[0]?.detail ?? '', /timed out/i);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(unhandled, false);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('Phase 137 (ADR-139): buildHref own-property lookup, malformed multipart 400, query-only redirects, and NaN sharedChunkMinRefs guard', async () => {
  // 1. Prototype keys must not resolve from Object.prototype in buildHref()
  assert.throws(
    () => buildHref('/users/:toString', {}),
    /Missing required route parameter "toString"/
  );
  assert.equal(buildHref('/files/*constructor', {}), '/files');
  assert.equal(buildHref('/docs/:valueOf?', {}), '/docs');

  // 2. Malformed multipart/form-data action POST returns 400 instead of crashing to 500
  const router = createRouter([
    defineTypedRoute({
      path: '/upload',
      action: async ({ payload }) => ({ ok: true, payload }),
    }),
    defineTypedRoute({
      path: '/search',
      redirectTo: { to: '/search?tab=all', status: 302 },
    }),
  ]);
  const handler = createRouteRequestHandler(router);

  const badMultipart = await handler(
    new Request('https://valdevra.test/upload', {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=valdevra-missing',
        origin: 'https://valdevra.test',
        host: 'valdevra.test',
      },
      body: 'not-a-valid-multipart-body',
    })
  );
  assert.equal(badMultipart.status, 400);
  const badBody = (await badMultipart.json()) as { error?: string };
  assert.match(badBody.error ?? '', /multipart\/form-data/i);

  // 3. Query-only redirect (/search -> /search?tab=all) emits 302 with Location
  const queryRedirect = await handler(new Request('https://valdevra.test/search'));
  assert.equal(queryRedirect.status, 302);
  assert.equal(queryRedirect.headers.get('location'), '/search?tab=all');

  // 4. NaN sharedChunkMinRefs falls back to 2 instead of disabling shared chunk splitting
  const compiled = compileValdevraProject({
    entry: 'src/main.ts',
    splitSharedChunks: true,
    sharedChunkMinRefs: Number.NaN,
    modules: [
      {
        file: 'src/main.ts',
        source: `export const loadA = () => import('./a.ts');\nexport const loadB = () => import('./b.ts');\n`,
      },
      {
        file: 'src/a.ts',
        source: `import { sharedVal } from './shared.ts';\nexport const a = sharedVal + 1;\n`,
      },
      {
        file: 'src/b.ts',
        source: `import { sharedVal } from './shared.ts';\nexport const b = sharedVal + 2;\n`,
      },
      {
        file: 'src/shared.ts',
        source: `export const sharedVal = 40;\n`,
      },
    ],
  });
  assert.ok(
    compiled.manifest.dceReport.sharedChunksCount >= 1,
    `Expected shared chunk with NaN sharedChunkMinRefs fallback, got ${compiled.manifest.dceReport.sharedChunksCount}`
  );
});

test('Phase 138 (ADR-142): Portal ssrFallback hydration, Show unclosed marker cleanup, runComponent mount-throw disposal, hydrateIslands guards, and scheduler error resilience', () => {
  const makeNode = (nodeType: number, tagOrData: string) => {
    const attrs = new Map<string, string>();
    const listeners: Array<{ type: string; fn: (ev: any) => void }> = [];
    const node: any = {
      nodeType,
      tagName: nodeType === 1 ? tagOrData.toUpperCase() : '',
      data: nodeType === 3 || nodeType === 8 ? tagOrData : '',
      textContent: nodeType === 3 ? tagOrData : '',
      parentNode: null as any,
      childNodes: [] as any[],
      setAttribute(k: string, v: string) { attrs.set(k, v); },
      removeAttribute(k: string) { attrs.delete(k); },
      getAttribute(k: string) { return attrs.get(k) ?? null; },
      appendChild(child: any) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = node;
        node.childNodes.push(child);
        return child;
      },
      insertBefore(child: any, ref: any) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = node;
        const idx = ref ? node.childNodes.indexOf(ref) : -1;
        if (idx >= 0) node.childNodes.splice(idx, 0, child);
        else node.childNodes.push(child);
        return child;
      },
      removeChild(child: any) {
        const idx = node.childNodes.indexOf(child);
        if (idx >= 0) {
          node.childNodes.splice(idx, 1);
          child.parentNode = null;
        }
      },
      addEventListener(type: string, fn: (ev: any) => void) { listeners.push({ type, fn }); },
      removeEventListener(type: string, fn: (ev: any) => void) {
        const idx = listeners.findIndex((l) => l.type === type && l.fn === fn);
        if (idx >= 0) listeners.splice(idx, 1);
      },
      querySelectorAll() { return []; },
    };
    return node;
  };
  const doc = {
    createElement: (tag: string) => makeNode(1, tag),
    createTextNode: (text: string) => makeNode(3, text),
    createComment: (data: string) => makeNode(8, data),
  };

  // 1. Portal ssrFallback is consumed cleanly during hydrateView without extra-nodes mismatch
  const portalTarget = makeNode(1, 'div');
  const portalContainer = makeNode(1, 'div');
  const ssrSpan = makeNode(1, 'span');
  ssrSpan.appendChild(makeNode(3, 'SSR Fallback'));
  const ssrAfter = makeNode(1, 'p');
  ssrAfter.appendChild(makeNode(3, 'After'));
  portalContainer.appendChild(ssrSpan);
  portalContainer.appendChild(ssrAfter);
  const mismatches: string[] = [];
  const portalHandle = hydrateView(
    portalContainer,
    h(
      Fragment,
      null,
      h(Portal, {
        target: portalTarget,
        ssrFallback: h('span', null, 'SSR Fallback'),
        children: h('em', null, 'Portaled'),
      }),
      h('p', null, 'After')
    ),
    {
      document: doc,
      onMismatch: (info) => mismatches.push(`${info.path}:${info.reason}`),
    }
  );
  assert.deepEqual(mismatches, []);
  assert.equal(portalTarget.childNodes.length, 1);
  assert.equal(portalTarget.childNodes[0].tagName, 'EM');
  assert.equal(portalContainer.childNodes.filter((n: any) => n.nodeType === 1).length, 1);
  assert.equal(portalContainer.childNodes.filter((n: any) => n.nodeType === 1)[0], ssrAfter);
  portalHandle.unmount();

  // 2. Show with an unclosed <!--vwf-d--> marker reuses its anchor instead of leaking an orphan marker
  const showContainer = makeNode(1, 'div');
  showContainer.appendChild(makeNode(8, 'vwf-d'));
  const showFlag = signal(true);
  const showMismatches: string[] = [];
  const showHandle = hydrateView(
    showContainer,
    h(Show, { when: () => showFlag.get(), children: h('b', null, 'Shown') }),
    {
      document: doc,
      onMismatch: (info) => showMismatches.push(info.reason),
    }
  );
  assert.deepEqual(showMismatches, ['marker-missing', 'missing-node']);
  const commentNodes = showContainer.childNodes.filter((n: any) => n.nodeType === 8);
  assert.equal(commentNodes.length, 1);
  assert.equal(commentNodes[0].data, 'vwf-show');
  showFlag.set(false);
  assert.equal(showContainer.childNodes.filter((n: any) => n.nodeType === 1).length, 0);
  showHandle.unmount();

  // 3. runComponent cleans up compDisposers & onCleanup callbacks when mountRendered throws
  let cleanedUp = 0;
  const ChildCrash = defineComponent(() => {
    throw new Error('child-mount-boom');
  });
  const ParentWithCleanup = defineComponent(() => {
    onCleanup(() => {
      cleanedUp += 1;
    });
    return h(ChildCrash, null);
  });
  const crashContainer = makeNode(1, 'div');
  assert.throws(
    () => mountView(crashContainer, h(ParentWithCleanup, null), { document: doc }),
    /child-mount-boom/
  );
  assert.equal(cleanedUp, 1);

  // 4. hydrateIslands ignores prototype names (toString) and supports legacy matchMedia.addListener
  const protoIsland = makeNode(1, 'div');
  protoIsland.setAttribute('data-vwf-island', 'toString');
  const mediaIsland = makeNode(1, 'div');
  mediaIsland.setAttribute('data-vwf-island', 'MediaWidget');
  mediaIsland.setAttribute('data-vwf-hydrate', 'media');
  mediaIsland.setAttribute('data-vwf-media', '(min-width: 900px)');
  const rootHost = makeNode(1, 'div');
  rootHost.querySelectorAll = () => [protoIsland, mediaIsland];

  let mediaRenders = 0;
  const MediaWidget = defineComponent(
    () => {
      mediaRenders += 1;
      return h('span', null, 'MediaReady');
    },
    { name: 'MediaWidget', island: true }
  );
  const legacyListeners: Array<(ev: { matches: boolean }) => void> = [];
  let legacyRemoved = 0;
  const prevMatchMedia = (globalThis as any).matchMedia;
  (globalThis as any).matchMedia = () => ({
    matches: false,
    addListener(cb: (ev: { matches: boolean }) => void) { legacyListeners.push(cb); },
    removeListener() { legacyRemoved += 1; legacyListeners.length = 0; },
  });
  try {
    const handles = hydrateIslands(rootHost, { MediaWidget }, { document: doc });
    assert.equal(handles.length, 1);
    assert.equal(mediaRenders, 0);
    assert.equal(legacyListeners.length, 1);
    legacyListeners[0]({ matches: true });
    assert.equal(mediaRenders, 1);
    assert.equal(legacyRemoved, 1);
    handles.forEach((hd) => hd.unmount());
  } finally {
    if (prevMatchMedia === undefined) delete (globalThis as any).matchMedia;
    else (globalThis as any).matchMedia = prevMatchMedia;
  }

  // 5. createRenderScheduler executes remaining queued tasks and rethrows the first error
  const scheduler = createRenderScheduler();
  const executed: string[] = [];
  scheduler.schedule(() => { executed.push('first-ok'); }, { priority: 'microtask' });
  scheduler.schedule(() => { executed.push('boom'); throw new Error('sched-boom'); }, { priority: 'microtask' });
  scheduler.schedule(() => { executed.push('after-boom'); }, { priority: 'microtask' });
  assert.throws(() => scheduler.flush('microtask'), /sched-boom/);
  assert.deepEqual(executed, ['first-ok', 'boom', 'after-boom']);
  assert.equal(scheduler.getStats().executed, 3);
  scheduler.dispose();
});

test('Phase 139 (ADR-143): createRenderer displayName, auditRenderTreeA11y empty/boolean tabindex, and resource hint normalization', async () => {
  const { createRenderer } = await import('./view.ts');

  // 1. createRenderer() uses component.displayName in diagnostics instead of wrapper fn.name
  const NamedDashboard = defineComponent(() => h('div', null, 'ok'), { name: 'NamedDashboard' });
  const renderer = createRenderer();
  renderer.renderToString(h(NamedDashboard, null));
  const lastEvent = renderer.getDiagnostics().recent.at(-1);
  assert.equal(lastEvent?.component, 'SSR:NamedDashboard');
  renderer.dispose();

  // 2. auditRenderTreeA11y() does not coerce tabindex="", "   ", or false to 0
  const a11y = auditRenderTreeA11y(
    h(
      'div',
      null,
      h('div', { 'aria-hidden': 'true', tabindex: '' }, 'blank'),
      h('div', { 'aria-hidden': 'true', tabindex: '   ' }, 'spaces'),
      h('div', { 'aria-hidden': 'true', tabindex: false }, 'bool-false'),
      h('div', { 'aria-hidden': 'true', tabindex: '0' }, 'actually-focusable')
    )
  );
  const focusIssues = a11y.issues.filter((i) => i.code === 'INVALID_ARIA_HIDDEN_FOCUSABLE');
  assert.equal(focusIssues.length, 1);

  // 3. dedupeRenderResources() / renderResourceHintTags() normalize type whitespace and fetchpriority case
  const deduped = dedupeRenderResources([
    { rel: 'preload', href: '/hero.webp', as: ' IMAGE ', type: ' image/webp ', fetchpriority: ' HIGH ' as any },
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].type, 'image/webp');
  assert.equal(deduped[0].fetchpriority, 'high');
  const html = renderResourceHintTags(deduped);
  assert.ok(html.includes('as="image"'));
  assert.ok(html.includes('type="image/webp"'));
  assert.ok(html.includes('fetchpriority="high"'));
});

test('Phase 140 (ADR-145): compiler <vwf-template> on* prop guard, side-effect node:* strip, cache signature parity & incremental removal tracking', () => {
  // 1. <vwf-template> compiles data props starting with "on" (e.g., online, one) as reactive getters, not event handlers
  const tplRes = compileValdevraSource({
    file: 'src/Status.tsx',
    source: `export function Status() { return <vwf-template><div online={isOnline()} onClick={handleClick}>ok</div></vwf-template>; }`,
    target: 'client',
    hoistStatic: false,
  });
  assert.ok(tplRes.code.includes('online: () => (isOnline())'));
  assert.ok(tplRes.code.includes('onClick: handleClick'));

  // 2. Client build strips side-effect-only node:* imports while keeping safe imports
  const nodeStripRes = compileValdevraSource({
    file: 'src/client.ts',
    source: `import 'node:crypto';\nimport { signal } from '@valdevra/core';\nimport fs from 'node:fs';\nexport const count = signal(0);\nexport const hasFs = Boolean(fs);`,
    target: 'client',
    hoistStatic: false,
  });
  assert.ok(!nodeStripRes.code.includes('node:crypto'));
  assert.ok(!nodeStripRes.code.includes('node:fs'));
  assert.ok(nodeStripRes.code.includes("import { signal } from '@valdevra/core'"));
  assert.equal(nodeStripRes.transforms.strippedServerBlocks, 2);

  // 3. Shared CompilerCache separates entries when hoistStatic or foldConstants change
  const sharedCache = createCompilerCache(32);
  const projectMods = [
    {
      file: 'src/index.ts',
      source: `import { h } from '@valdevra/core';\nexport const ttl = 1000 * 60;\nexport const View = () => h('span', null, 'static');`,
    },
  ];
  const withOpts = compileValdevraProject({
    entry: 'src/index.ts',
    modules: projectMods,
    cache: sharedCache,
    hoistStatic: true,
    foldConstants: true,
  });
  const withoutOpts = compileValdevraProject({
    entry: 'src/index.ts',
    modules: projectMods,
    cache: sharedCache,
    hoistStatic: false,
    foldConstants: false,
  });
  assert.ok(withOpts.assets[0].code.includes('_vwf_hoist_0'));
  assert.ok(withOpts.assets[0].code.includes('60000'));
  assert.ok(!withoutOpts.assets[0].code.includes('_vwf_hoist_0'));
  assert.ok(withoutOpts.assets[0].code.includes('1000 * 60'));

  // 4. createIncrementalCompiler.removeModule() reports importers from pre-deletion reverseDeps in affectedFiles
  const inc = createIncrementalCompiler({
    entry: 'src/main.ts',
    modules: [
      { file: 'src/main.ts', source: `import { helper } from './helper.ts';\nexport const out = helper();` },
      { file: 'src/helper.ts', source: `export const helper = () => 42;` },
    ],
  });
  const initUpdate = inc.compile();
  assert.equal(initUpdate.kind, 'initial');
  const removeUpdate = inc.removeModule('src/helper.ts');
  assert.ok(removeUpdate.affectedFiles.includes('src/helper.ts'));
  assert.ok(removeUpdate.affectedFiles.includes('src/main.ts'));
});

test('Phase 141 (ADR-146): DropdownMenu ArrowUp last-item focus, Combobox preventDefault guard, FilterChips dedup, PinInput overwrite, Sparkline non-array & safeFormatJson built-ins', async () => {
  const dom = createTestDom();
  type TestEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestEl | null;
    querySelectorAll: (selector: string) => TestEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    focus?: () => void;
    value?: string;
  };
  const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

  // 1. DropdownMenu ArrowUp opens focusing last enabled item & tolerates events without preventDefault
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  let focusedItemId = '';
  (globalThis as any).document = {
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
  };
  (globalThis as any).window = { setTimeout, clearTimeout };
  try {
    const menuHost = dom.document.createElement('div') as unknown as TestEl;
    const menuMount = mountView(
      menuHost,
      h(DropdownMenu, {
        label: 'Actions',
        idPrefix: 'm146',
        items: [
          { id: 'first', label: 'First' },
          { id: 'last', label: 'Last' },
          { id: 'off', label: 'Off', disabled: true },
        ],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const trigger = menuHost.querySelector('button')!;
    trigger.dispatch('keydown', { key: 'ArrowUp' });
    await nextTick();
    const menu = menuHost.querySelector('[role="menu"]');
    assert.ok(menu, 'ArrowUp should open DropdownMenu');
    const lastBtn = menuHost.querySelector('[data-vwf-menu-item="last"]');
    assert.ok(lastBtn);
    lastBtn!.focus = () => {
      focusedItemId = 'last';
    };
    await nextTick();
    // Re-open via ArrowUp with focus spies attached directly on menu buttons
    trigger.dispatch('keydown', { key: 'Escape' });
    await nextTick();
    trigger.dispatch('keydown', { key: 'ArrowUp' });
    const reopenedItems = menuHost.querySelectorAll('[role="menuitem"]');
    assert.equal(reopenedItems.length, 3);
    reopenedItems.forEach((btn) => {
      const id = btn.getAttribute('data-vwf-menu-item') ?? '';
      btn.focus = () => {
        focusedItemId = id;
      };
    });
    await nextTick();
    assert.equal(focusedItemId, 'last');
    // Synthetic event without preventDefault should not throw in MenuSurface
    const reopenedMenu = menuHost.querySelector('[role="menu"]')!;
    assert.doesNotThrow(() => reopenedMenu.dispatch('keydown', { key: 'ArrowDown' }));
    assert.doesNotThrow(() => reopenedMenu.dispatch('keydown', { key: 'Escape' }));
    menuMount.unmount();
  } finally {
    if (prevDoc === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = prevDoc;
    if (prevWin === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWin;
  }

  // 2. Combobox ArrowDown/Enter tolerates synthetic events without preventDefault
  let cbSelected = '';
  const cbHost = dom.document.createElement('div') as unknown as TestEl;
  const cbMount = mountView(
    cbHost,
    h(Combobox, {
      options: [{ value: 'a', label: 'Alpha' }],
      onSelect: (opt) => {
        cbSelected = opt.value;
      },
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const cbInput = cbHost.querySelector('input')!;
  assert.doesNotThrow(() => cbInput.dispatch('keydown', { key: 'ArrowDown' }));
  assert.doesNotThrow(() => cbInput.dispatch('keydown', { key: 'Enter' }));
  assert.equal(cbSelected, 'a');
  cbMount.unmount();

  // 3. FilterChips deduplicates initial/controlled selections so duplicates don't block maxSelected
  let chipNext: string[] = [];
  const chipHost = dom.document.createElement('div') as unknown as TestEl;
  const chipMount = mountView(
    chipHost,
    h(FilterChips, {
      label: 'Tags',
      options: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
      ],
      defaultSelected: ['a', 'a'],
      maxSelected: 2,
      onChange: (next) => {
        chipNext = next;
      },
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const chipButtons = chipHost.querySelectorAll('button');
  chipButtons[1].dispatch('click');
  assert.deepEqual(chipNext, ['a', 'b']);
  chipMount.unmount();

  // 4. PinInput replaces an existing slot digit when typing a new digit instead of pasting across slots
  let latestPin = '';
  const pinHost = dom.document.createElement('div') as unknown as TestEl;
  const pinMount = mountView(
    pinHost,
    h(PinInput, {
      label: 'OTP',
      length: 4,
      defaultValue: '1984',
      onChange: (code) => {
        latestPin = code;
      },
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const slots = pinHost.querySelectorAll('input');
  slots[0].dispatch('input', { target: { value: '12' } });
  assert.equal(latestPin, '2984');
  slots[1].dispatch('input', { target: { value: '79' } });
  assert.equal(latestPin, '2784');
  pinMount.unmount();

  // 5. computeSparklineGeometry handles non-array input gracefully
  assert.deepEqual(computeSparklineGeometry(null as unknown as number[]), {
    points: '',
    areaPoints: '',
    count: 0,
    min: 0,
    max: 0,
    latest: 0,
  });

  // 6. safeFormatJson formats Error, RegExp, Map, and Set without collapsing to {}
  const formatted = safeFormatJson(
    {
      re: /valdevra/gi,
      err: new Error('boom', { cause: new Error('root') }),
      map: new Map([['k', 1]]),
      set: new Set(['x', 'y']),
    },
    6,
    0
  );
  const parsed = JSON.parse(formatted);
  assert.equal(parsed.re, '/valdevra/gi');
  assert.equal(parsed.err.name, 'Error');
  assert.equal(parsed.err.message, 'boom');
  assert.equal(parsed.err.cause.message, 'root');
  assert.deepEqual(parsed.map, [['k', 1]]);
  assert.deepEqual(parsed.set, ['x', 'y']);
});

test('Phase 142 (ADR-147): form Date equality, fieldArray async cancellation & fromFormData replace/touch semantics', async () => {
  // 1. deepEqual inside createForm: Invalid Date matches Invalid Date (not dirty) and Date does not match {}
  const dateForm = createForm<{ when: Date | Record<string, never> }>({
    initialValues: { when: new Date(NaN) },
  });
  assert.equal(dateForm.isFieldDirty('when'), false);
  dateForm.setValue('when', {});
  assert.equal(dateForm.isFieldDirty('when'), true);
  dateForm.destroy();

  // 2. fieldArray.remove() aborts and invalidates in-flight async validator for mutated array rows
  let aborted = false;
  let resolveSlow!: (msg: string | undefined) => void;
  const arrForm = createForm<{ items: Array<{ email: string }> }>({
    initialValues: { items: [{ email: 'a@b.com' }, { email: 'c@d.com' }] },
    asyncValidators: {
      'items[1].email': {
        validate: (_val, _all, sig) =>
          new Promise<string | undefined>((resolve) => {
            resolveSlow = resolve;
            sig.addEventListener('abort', () => {
              aborted = true;
            });
          }),
      },
    },
  });
  const pending = arrForm.validateField('items[1].email', { includeAsync: true });
  const itemsArr = arrForm.fieldArray<{ email: string }>('items');
  itemsArr.remove(0);
  assert.equal(aborted, true, 'removing row 0 should abort in-flight async validator on items[1].email');
  resolveSlow('stale error');
  await pending;
  assert.equal(arrForm.getError('items[1].email'), undefined);
  assert.equal(arrForm.getError('items[0].email'), undefined);
  arrForm.destroy();

  // 3. fromFormData({ replace: true }) clears stale fileMetadata & respects touch flag
  const fileForm = createForm<{ title: string; doc?: unknown }>({
    initialValues: { title: 'init' },
  });
  fileForm.setFiles('doc', [{ name: 'old.pdf', size: 12, type: 'application/pdf' }]);
  fileForm.setTouched('doc', false);
  assert.ok(fileForm.fileMetadata.get().doc?.length === 1);
  fileForm.fromFormData([['title', 'replaced']], { replace: true });
  assert.equal(fileForm.fileMetadata.get().doc, undefined);
  assert.equal(fileForm.getValue('title'), 'replaced');
  assert.equal(fileForm.isFieldTouched('title'), false);
  fileForm.fromFormData(
    [['newDoc', { name: 'new.txt', size: 5, type: 'text/plain' }]],
    { replace: true }
  );
  assert.equal(fileForm.fileMetadata.get().newDoc?.[0]?.name, 'new.txt');
  assert.equal(fileForm.isFieldTouched('newDoc'), false);
  fileForm.destroy();
});

test('Phase 143 (ADR-148): router redirect origins, cache epoch fencing, SWR TTL preservation, grouped invalidation, multi-value history URLs & data SWR inflight errors/hydrate/CSRF', async () => {
  // 1. isSafeRedirectTarget normalizes allowedOrigins (case + trailing slash)
  assert.equal(
    isSafeRedirectTarget('https://trusted.valdevra.dev/next', {
      allowedOrigins: ['  https://TRUSTED.valdevra.dev///  '],
    }),
    true
  );

  // 2. Router stale prefetch/miss cache write blocked by clearAllCache / invalidateTag + SWR preserves prefetch TTL + grouped named route invalidation
  let nowMs = 1000;
  let loadCount = 0;
  let releaseSlow!: (val: string) => void;
  let markSlowStarted!: () => void;
  const slowStarted = new Promise<void>((resolve) => {
    markSlowStarted = resolve;
  });
  const router = createRouter(
    [
      {
        path: '/(app)/slow',
        name: 'slowPage',
        cache: { ttlMs: 5000, staleWhileRevalidateMs: 5000, tags: ['slow'] },
        loader: () =>
          new Promise<string>((resolve) => {
            releaseSlow = resolve;
            markSlowStarted();
          }),
      },
      {
        path: '/(app)/swr-prefetched',
        name: 'swrPrefetched',
        loader: async () => `v${++loadCount}`,
      },
      {
        path: '/search',
        name: 'search',
        loader: async () => 'ok',
      },
    ],
    { now: () => nowMs }
  );

  const pendingPrefetch = router.prefetch('/slow');
  await slowStarted;
  router.invalidatePrefetch(); // bumps globalCacheEpoch while /slow miss is in flight
  releaseSlow('stale-value');
  const prefetchRes = await pendingPrefetch;
  assert.equal(prefetchRes.cached, false);
  assert.equal(router.getPrefetchStats().cachedEntries, 0);

  // SWR refresh preserves original prefetch TTL/SWR durations when route defines no cache policy
  const pref = await router.prefetch('/swr-prefetched', {
    ttlMs: 1000,
    staleWhileRevalidateMs: 5000,
  });
  assert.equal(pref.cached, true);
  nowMs = 2500; // stale but within SWR window
  const staleNav = await router.navigate('/swr-prefetched');
  assert.equal(staleNav.data, 'v1');
  await router.waitForBackgroundRevalidations();
  nowMs = 3000; // must still be fresh (2500 + 1000 = 3500)
  const freshNav = await router.navigate('/swr-prefetched');
  assert.equal(freshNav.data, 'v2');
  assert.equal(freshNav.fromCache, true);
  assert.equal(loadCount, 2);

  // invalidateRoute by name invalidates route inside route group (app)
  assert.equal(router.invalidateRoute('swrPrefetched'), 1);

  // 3. bindBrowserRouter preserves multi-value query params in pushState URL
  const pushedUrls: string[] = [];
  const docListeners = new Map<string, Set<(ev: unknown) => void>>();
  const fakeWin = {
    location: { pathname: '/', search: '', hash: '', origin: 'http://localhost' },
    history: {
      state: null as unknown,
      pushState(_d: unknown, _u: string, url?: string | URL | null) {
        if (url != null) pushedUrls.push(String(url));
      },
      replaceState() {},
      back() {},
      forward() {},
    },
    document: {
      title: '',
      addEventListener(type: string, fn: (ev: unknown) => void) {
        let s = docListeners.get(type);
        if (!s) docListeners.set(type, (s = new Set()));
        s.add(fn);
      },
      removeEventListener(type: string, fn: (ev: unknown) => void) {
        docListeners.get(type)?.delete(fn);
      },
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const binding = bindBrowserRouter(router, { window: fakeWin, prefetchOn: 'none' });
  await router.navigate('/search?tag=a&tag=b');
  assert.equal(pushedUrls[pushedUrls.length - 1], '/search?tag=a&tag=b');
  binding.unbind();

  // 4. DataClient SWR background revalidation failure rejects concurrent deduped callers instead of returning undefined
  let dClock = 0;
  let dAttempt = 0;
  let rejectBg!: (err: Error) => void;
  const failingSwrLoader = defineDataLoader<void, string>({
    id: 'swrFail',
    cache: { ttlMs: 100, staleWhileRevalidateMs: 1000 },
    run: () => {
      dAttempt += 1;
      if (dAttempt === 1) return Promise.resolve('initial');
      return new Promise<string>((_resolve, reject) => {
        rejectBg = reject;
      });
    },
  });
  const dc = createDataClient({ now: () => dClock });
  const first = await dc.fetchLoader(failingSwrLoader, undefined);
  assert.equal(first.data, 'initial');
  dClock = 200; // stale window -> triggers background revalidation
  const staleRes = await dc.fetchLoader(failingSwrLoader, undefined);
  assert.equal(staleRes.source, 'swr');
  assert.equal(staleRes.data, 'initial');
  // Concurrent caller joining in-flight SWR promise after cache removal must reject with real error
  dClock = 2000; // past SWR window so it enters inflight dedupe path
  const dedupedPromise = dc.fetchLoader(failingSwrLoader, undefined);
  rejectBg(new Error('bg boom'));
  await assert.rejects(dedupedPromise, /bg boom/);
  await dc.waitForBackgroundRevalidations();

  // 5. DataClient hydrate() fences older in-flight loader fetches
  let releaseHydrateRace!: (val: string) => void;
  const raceLoader = defineDataLoader<string, string>({
    id: 'raceKey',
    cache: { ttlMs: 10_000 },
    run: () =>
      new Promise<string>((resolve) => {
        releaseHydrateRace = resolve;
      }),
  });
  const inflightRace = dc.fetchLoader(raceLoader, 'x');
  const snapshot = createDataClient();
  snapshot.setQueryData(raceLoader, 'hydrated-fresh', { input: 'x' });
  dc.hydrate(snapshot.dehydrate());
  releaseHydrateRace('stale-network');
  await inflightRace;
  assert.equal(dc.getQueryData(raceLoader, 'x'), 'hydrated-fresh');

  // 6. createActionHandler normalizes allowedOrigins (trailing slash + case) for CSRF checks
  const reg = createActionRegistry({
    actions: [
      defineAction({
        id: 'ping',
        handler: async () => ({ ok: true }),
      }),
    ],
  });
  const handler = createActionHandler(reg, {
    allowedOrigins: ['  https://APP.Valdevra.dev///  '],
  });
  const res = await handler(
    new Request('https://api.valdevra.dev/_valdevra/actions/ping', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        origin: 'https://app.valdevra.dev',
      },
      body: '{}',
    })
  );
  assert.equal(res.status, 200);
});

test('Phase 144 (ADR-149): reactive set trap untracks writes, styles minifier/scoping/manifest edge cases, and i18n case-insensitive plain headers', () => {
  // 1. Writing to a reactive object inside an effect must NOT register a read dependency
  const state = reactive({ count: 0, trigger: 0 });
  let effectRuns = 0;
  const stop = effect(() => {
    void state.trigger;
    effectRuns++;
    state.count = state.trigger + 1;
  });
  assert.equal(effectRuns, 1);
  assert.equal(state.count, 1);
  state.count = 42;
  assert.equal(effectRuns, 1);
  state.trigger = 2;
  assert.equal(effectRuns, 2);
  assert.equal(state.count, 3);
  stop();

  // 2. minifyCss preserves quoted strings (including comments/colons) and descendant space before ':'
  assert.equal(
    minifyCss('.card :hover { content: "a /* keep */ : b"; color : red; } /* drop */'),
    '.card :hover{content:"a /* keep */ : b";color:red}'
  );
  assert.equal(
    minifyCss('.btn { content: "x\\" : y"; }'),
    '.btn{content:"x\\" : y"}'
  );
  assert.equal(
    minifyCss('@media (min-width: 600px) { .a :is(.b, .c) { color: blue; } }'),
    '@media (min-width:600px){.a :is(.b,.c){color:blue}}'
  );

  // 3. scopeCss must NOT rewrite custom properties whose names end in animation or animation-name
  const scoped = scopeCss(
    '@keyframes fade { from { opacity: 0; } to { opacity: 1; } } .box { --my-animation: fade; --custom-animation-name: fade; animation: fade 1s; animation-name: fade; }',
    'adr149-box'
  );
  assert.match(scoped.css, /--my-animation:\s*fade;/);
  assert.match(scoped.css, /--custom-animation-name:\s*fade;/);
  assert.match(scoped.css, new RegExp(`animation:\\s*${scoped.keyframesMap.fade} 1s;`));
  assert.match(scoped.css, new RegExp(`animation-name:\\s*${scoped.keyframesMap.fade};`));

  // 4. compileCssModule camelCaseLocals does not collide with Object.prototype keys like toString
  const mod = compileCssModule('.to-string { color: teal; }', 'Proto.module.css', {
    camelCaseLocals: true,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(mod.classes, 'toString'), true);
  assert.equal(mod.classes.toString, mod.classes['to-string']);

  // 5. buildAssetManifest does not treat directory dots or dotfiles as file extensions
  const manifest = buildAssetManifest([
    { path: 'v1.0/app', content: 'console.log(1)' },
    { path: 'dir/.htaccess', content: 'Deny from all' },
    { path: 'v1.0/app.js', content: 'console.log(2)' },
  ]);
  const appNoExt = manifest.entries['v1.0/app'];
  assert.equal(appNoExt.hashedPath, `/assets/v1.0/app.${appNoExt.hash}`);
  const dotfile = manifest.entries['dir/.htaccess'];
  assert.equal(dotfile.hashedPath, `/assets/dir/.htaccess.${dotfile.hash}`);
  const appJs = manifest.entries['v1.0/app.js'];
  assert.equal(appJs.hashedPath, `/assets/v1.0/app.${appJs.hash}.js`);

  // 6. detectLocaleFromRequest reads title-cased / mixed-case plain header records
  const detectedLang = detectLocaleFromRequest(
    { headers: { 'Accept-Language': 'fr-FR,en;q=0.5' } },
    { supportedLocales: ['en', 'fr', 'de'], defaultLocale: 'en' }
  );
  assert.equal(detectedLang.locale, 'fr');
  assert.equal(detectedLang.source, 'header');

  const detectedCookie = detectLocaleFromRequest(
    { headers: { Cookie: 'vwf_locale=de' } },
    { supportedLocales: ['en', 'fr', 'de'], defaultLocale: 'en' }
  );
  assert.equal(detectedCookie.locale, 'de');
  assert.equal(detectedCookie.source, 'cookie');
});

test('Phase 145 (ADR-150): tiered cache L1 backfill fencing, HTML/URL entity & tag prototype guards, and a11y audit edge cases', async () => {
  // 1. createTieredCache().get() must NOT backfill L1 if invalidated while L2 read is in flight
  const l2Adapter = createMemoryCacheAdapter();
  let releaseL2!: () => void;
  let l2ReadStarted!: () => void;
  const l2Started = new Promise<void>((r) => {
    l2ReadStarted = r;
  });
  const baseGet = l2Adapter.get.bind(l2Adapter);
  const slowL2 = {
    ...l2Adapter,
    async get<T>(key: string): Promise<T | null> {
      const val = await baseGet<T>(key);
      if (key.includes('item')) {
        l2ReadStarted();
        await new Promise<void>((r) => {
          releaseL2 = r;
        });
      }
      return val;
    },
  };
  const tiered = createTieredCache({ l2: slowL2, namespace: 'app' });
  await tiered.set('item', 'stale-v1', { namespace: 'app' });
  tiered.l1.delete('item', 'app'); // force L2 read path

  const readPromise = tiered.get<string>('item', { namespace: 'app' });
  await l2Started;
  await tiered.delete('item', 'app'); // concurrent invalidation while L2 read is pending
  releaseL2();
  await readPromise;
  assert.equal(tiered.l1.get('item', { namespace: 'app' }).hit, false);

  // 2. security decodeHtmlEntities & sanitizeUrl do not resolve Object.prototype keys as named entities
  assert.equal(sanitizeHtmlSubset('<p>&toString; &constructor;</p>'), '<p>&amp;toString; &amp;constructor;</p>');
  assert.equal(sanitizeUrl('https://example.com/?x=&toString;'), 'https://example.com/?x=&toString;');

  // 3. sanitizeHtmlSubset handles allowedTags colliding with Object.prototype keys without throwing
  assert.equal(
    sanitizeHtmlSubset('<tostring>ok</tostring><constructor>no</constructor>', {
      allowedTags: ['tostring', 'constructor'],
    }),
    '<tostring>ok</tostring><constructor>no</constructor>'
  );

  // 4. seoA11y computeContrastRatio rejects prototype property names like "toString"
  assert.equal(computeContrastRatio('toString', '#ffffff'), null);
  assert.equal(computeContrastRatio('#000000', 'constructor'), null);

  // 5. auditAccessibilityHtml: duplicate attrs honor first value (HTML5), hidden <main> does not satisfy landmark,
  //    disabled controls inside aria-hidden are ignored, and img role="none" is decorative
  const hiddenMainReport = auditAccessibilityHtml(
    '<html lang="en"><body><h1>Title</h1><main hidden>Hidden</main></body></html>'
  );
  assert.equal(hiddenMainReport.issues.some((i) => i.code === 'A11Y_LANDMARK_MAIN'), true);

  const dupImgReport = auditAccessibilityHtml(
    '<img alt="First" alt="">'
  );
  assert.equal(dupImgReport.issues.some((i) => i.code === 'A11Y_IMG_MISSING_ALT'), false);

  const roleNoneImgReport = auditAccessibilityHtml(
    '<img src="/x.png" role="none">'
  );
  assert.equal(roleNoneImgReport.issues.some((i) => i.code === 'A11Y_IMG_MISSING_ALT'), false);

  const disabledHiddenReport = auditAccessibilityHtml(
    '<div aria-hidden="true"><button disabled>Nope</button><input disabled type="text"></div>'
  );
  assert.equal(
    disabledHiddenReport.issues.some((i) => i.code === 'A11Y_ARIA_HIDDEN_FOCUSABLE'),
    false
  );

  const protoAttrReport = auditAccessibilityHtml(
    '<div __proto__="polluted" style="__proto__: bad; color: #000; background: #fff">Safe</div>'
  );
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(protoAttrReport.passed, true);
});

test('Phase 146 (ADR-151): view.ts bare on*, prototype attr alias guard, CSP nonce validation, stream non-Error parity, and island key stripping', async () => {
  // 1. Bare `on` and `on*` string props are omitted during SSR while normal attrs remain
  const bareOnHtml = renderViewToString(
    h('div', { on: 'alert(1)', onClick: 'bad()', id: 'ok' }, 'hi')
  ).html;
  assert.equal(bareOnHtml, '<div id="ok">hi</div>');

  // 2. Prototype property names in attrs do not traverse Object.prototype via HTML_ATTR_ALIASES
  const protoAttrHtml = renderViewToString(
    h('div', { toString: 'safe', valueOf: 'ok', hasOwnProperty: 'yes' }, 'hi')
  ).html;
  assert.equal(protoAttrHtml, '<div toString="safe" valueOf="ok" hasOwnProperty="yes">hi</div>');

  // 3. renderValdevraPage validates CSP nonces (rejects whitespace/control chars/>256, keeps valid)
  const invalidPage = renderValdevraPage({
    title: 'T',
    body: h('p', null, 'B'),
    styles: 'a{color:red}',
    nonce: 'bad nonce\r\nx',
  });
  assert.equal(invalidPage.includes('nonce='), false);

  const oversizedPage = renderValdevraPage({
    title: 'T',
    body: h('p', null, 'B'),
    styles: 'a{}',
    nonce: 'n'.repeat(257),
  });
  assert.equal(oversizedPage.includes('nonce='), false);

  const validPage = renderValdevraPage({
    title: 'T',
    body: h('p', null, 'B'),
    styles: 'a{}',
    nonce: 'valid-nonce_123',
  });
  assert.equal(validPage.includes('<style nonce="valid-nonce_123">'), true);
  assert.equal(
    validPage.includes('<script id="__VALDEVRA_STATE__" nonce="valid-nonce_123"'),
    true
  );

  // 4. renderViewToStream validates CSP nonce and preserves non-Error string throw messages via toErrObj()
  const readStreamText = async (stream: ReadableStream<Uint8Array>): Promise<string> => {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let out = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }
    return out + decoder.decode();
  };

  let attemptInvalid = 0;
  const AsyncThrowInvalid = defineComponent(() => {
    attemptInvalid += 1;
    if (attemptInvalid === 1) throw Promise.resolve('ready');
    throw 'custom-stream-err';
  });
  const capturedErrors: string[] = [];
  const invalidStreamHtml = await readStreamText(
    renderViewToStream(
      h(Suspense, { fallback: h('span', null, 'loading') }, h(AsyncThrowInvalid, null)),
      {
        nonce: 'bad nonce\n',
        onError: (err) => capturedErrors.push(err.message),
      }
    )
  );
  assert.equal(invalidStreamHtml.includes('nonce='), false);
  assert.equal(
    invalidStreamHtml.includes('<div data-vwf-stream-error="true">custom-stream-err</div>'),
    true
  );
  assert.deepEqual(capturedErrors, ['custom-stream-err']);

  let attemptValid = 0;
  const AsyncResolveValid = defineComponent(() => {
    attemptValid += 1;
    if (attemptValid === 1) throw Promise.resolve('ready');
    return h('span', null, 'resolved');
  });
  const validStreamHtml = await readStreamText(
    renderViewToStream(
      h(Suspense, { fallback: h('span', null, 'loading') }, h(AsyncResolveValid, null)),
      { nonce: 'stream-ok' }
    )
  );
  assert.equal(validStreamHtml.includes('<script nonce="stream-ok">'), true);
  assert.equal(validStreamHtml.includes('<span>resolved</span>'), true);

  // 5. Island serialization strips `key` along with other reserved prop keys
  const DemoIsland = defineComponent<{ label: string; key?: string }>(
    (props) => h('span', null, props.label),
    { name: 'DemoIsland', island: true }
  );
  const islandRes = renderViewToString(
    h(DemoIsland, { label: 'hello', key: 'row-1' })
  );
  assert.equal(islandRes.islands.length, 1);
  assert.equal('key' in islandRes.islands[0].props, false);
  assert.deepEqual(islandRes.islands[0].props, { label: 'hello' });
  assert.equal(islandRes.html.includes('&quot;key&quot;'), false);

  // 6. Restored @valdevra/core/ui exports (SkipLink, Spinner, formatRelativeTime/TimeAgo, ScrollArea, ConfirmDialog)
  const uiMod = await import('./ui.ts');
  assert.equal(
    renderViewToString(h(uiMod.SkipLink, { targetId: 'bad id/xss' })).html.includes('href="#main-content"'),
    true
  );
  const spinnerHtml = renderViewToString(
    h(uiMod.Spinner, { label: 'Syncing', size: 16, color: 'javascript:bad' })
  ).html;
  assert.equal(spinnerHtml.includes('role="status"'), true);
  assert.equal(spinnerHtml.includes('stroke="currentColor"'), true);
  assert.equal(uiMod.formatRelativeTime(1000, 1000 + 120_000), '2m ago');
  assert.equal(uiMod.formatRelativeTime('invalid-date'), '');
  assert.equal(
    renderViewToString(h(uiMod.TimeAgo, { value: 1000, now: 1000 + 300_000 })).html.includes('5m ago'),
    true
  );
  const scrollHtml = renderViewToString(
    h(uiMod.ScrollArea, { label: 'Logs', maxHeight: '120px' }, 'ok')
  ).html;
  assert.equal(scrollHtml.includes('role="region"') && scrollHtml.includes('max-height:120px'), true);
  const confirmHtml = renderViewToString(
    h(uiMod.ConfirmDialog, {
      open: true,
      title: 'Delete',
      tone: 'danger',
      ssrInline: true,
      pending: true,
    })
  ).html;
  assert.equal(
    confirmHtml.includes('role="alertdialog"') && confirmHtml.includes('aria-busy="true"'),
    true
  );
});

test('Phase 147 (ADR-152): PinInput disabled/dedup onComplete/Home+End, MultiSelect focusout/disabled guard, audit displayName path, and preload `as` allowlist', async () => {
  const { auditRenderTreeA11y, dedupeRenderResources, mountView } = await import('./view.ts');
  const { MultiSelect, PinInput } = await import('./ui.ts');
  const { createTestDom } = await import('./testing.ts');

  // 1. auditRenderTreeA11y uses component displayName in issue paths
  const NamedWidget = defineComponent(() => h('button', null), { name: 'NamedWidget' });
  const a11yReport = auditRenderTreeA11y(h(NamedWidget, null));
  assert.equal(a11yReport.passed, false);
  assert.equal(a11yReport.issues[0].path.includes('NamedWidget'), true);

  // 2. dedupeRenderResources rejects non-standard preload `as` destinations while keeping valid ones
  const hints = dedupeRenderResources([
    { rel: 'preload', href: '/bad.bin', as: 'bogus' },
    { rel: 'preload', href: '/app.js', as: 'script' },
    { rel: 'preload', href: '/hero.webp', as: 'image' },
    { rel: 'preload', href: '/data.json', as: 'fetch' },
  ]);
  assert.deepEqual(
    hints.map((item) => item.href),
    ['/app.js', '/hero.webp', '/data.json']
  );

  // 3. PinInput Home/End slot navigation and duplicate onComplete suppression
  const dom = createTestDom();
  const root = dom.document.createElement('div');
  const completed: string[] = [];
  const pinVal = signal('1234');
  const pinHandle = mountView(
    root as unknown as DomElementLike,
    h(PinInput, {
      label: 'Code',
      length: 4,
      value: pinVal,
      onComplete: (code) => completed.push(code),
    }),
    { document: dom.document }
  );
  const inputs = Array.from(root.querySelectorAll?.('input') ?? []) as unknown as Array<{
    value: string;
    focus: () => void;
    dispatch: (type: string, ev?: Record<string, unknown>) => void;
  }>;
  assert.equal(inputs.length, 4);
  const focused: number[] = [];
  inputs.forEach((el, idx) => {
    const orig = el.focus?.bind(el);
    el.focus = () => {
      focused.push(idx);
      orig?.();
    };
  });
  inputs[2].dispatch('keydown', { key: 'Home', preventDefault() {} });
  inputs[0].dispatch('keydown', { key: 'End', preventDefault() {} });
  assert.deepEqual(focused, [0, 3]);
  // Re-entering same code '4' in slot 3 yields '1234' === prev, so onComplete must not fire
  inputs[3].value = '4';
  inputs[3].dispatch('input', { target: inputs[3] });
  assert.equal(completed.length, 0);
  // Entering new digit '9' changes code to '1239', firing onComplete once
  inputs[3].value = '9';
  inputs[3].dispatch('input', { target: inputs[3] });
  assert.deepEqual(completed, ['1239']);
  pinHandle.unmount();

  // 4. MultiSelect closes on focusout outside root and blocks option clicks while disabled
  const msRoot = dom.document.createElement('div');
  const outsideEl = dom.document.createElement('button');
  const msSelected = signal<string[]>([]);
  const msHandle = mountView(
    msRoot as unknown as DomElementLike,
    h(MultiSelect, {
      label: 'Regions',
      options: [
        { value: 'us', label: 'US' },
        { value: 'eu', label: 'EU' },
      ],
      selected: msSelected,
    }),
    { document: dom.document }
  );
  const msWrap = msRoot.childNodes?.[0] as unknown as {
    contains?: (n: unknown) => boolean;
    dispatch: (type: string, ev?: Record<string, unknown>) => void;
  };
  const trigger = msRoot.querySelectorAll?.('button')[0] as unknown as {
    getAttribute: (n: string) => string | null;
    dispatch: (type: string, ev?: Record<string, unknown>) => void;
  };
  trigger.dispatch('click');
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  // Focus moving outside closes dropdown
  msWrap.contains = (n: unknown) => n === trigger;
  msWrap.dispatch('focusout', { relatedTarget: outsideEl });
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  msHandle.unmount();

  // Disabled MultiSelect ignores trigger/option clicks
  const msDisRoot = dom.document.createElement('div');
  const msDisSel = signal<string[]>([]);
  const msDisHandle = mountView(
    msDisRoot as unknown as DomElementLike,
    h(MultiSelect, {
      label: 'Locked',
      options: [{ value: 'us', label: 'US' }],
      selected: msDisSel,
      disabled: true,
    }),
    { document: dom.document }
  );
  const disTrigger = msDisRoot.querySelectorAll?.('button')[0] as unknown as {
    getAttribute: (n: string) => string | null;
    dispatch: (type: string, ev?: Record<string, unknown>) => void;
  };
  disTrigger.dispatch('click');
  assert.equal(disTrigger.getAttribute('aria-expanded'), 'false');
  assert.deepEqual(msDisSel.get(), []);
  msDisHandle.unmount();
});

test('Phase 148 (ADR-154): compiler static hoisting rejects free identifiers, member accesses, shorthand props & dynamic calls', () => {
  const source = `import { h } from '@valdevra/core';
export function Panel(props: { label: string; onKeyDown: () => void }) {
  const ttl = 60;
  const a = h('div', { 'data-ttl': ttl }, 'unsafe-local');
  const b = h('button', { onKeyDown: props.onKeyDown }, 'unsafe-handler');
  const c = h('span', { title: props.label }, 'unsafe-member');
  const d = h('div', { ttl }, 'unsafe-shorthand');
  const e = h('p', { className: 'ok', style: { gap: 4 } }, h('strong', null, 'pure-static'));
  return [a, b, c, d, e];
}`;
  const res = compileValdevraSource({
    file: 'src/Panel.ts',
    source,
    target: 'client',
    minify: false,
    hoistStatic: true,
  });
  assert.equal(res.transforms.hoistedNodes, 1);
  assert.ok(res.code.includes('/*#__PURE__*/ h(\'p\', { className: \'ok\', style: { gap: 4 } }, h(\'strong\', null, \'pure-static\'))'));
  assert.ok(!res.code.includes('/*#__PURE__*/ h(\'div\', { \'data-ttl\': ttl }'));
  assert.ok(!res.code.includes('/*#__PURE__*/ h(\'button\', { onKeyDown:'));
  assert.ok(!res.code.includes('/*#__PURE__*/ h(\'span\', { title:'));
  assert.ok(!res.code.includes('/*#__PURE__*/ h(\'div\', { ttl }'));
});

test('Phase 149 (ADR-155): compiler flags node:* re-exports in use client modules and validates live-reload CSP nonces', () => {
  // 1. Both `export * from "node:fs"` and `export { readFile } from "node:fs/promises"` emit VWF_NODE_BUILTIN_IN_CLIENT
  const analysis = analyzeValdevraSource(
    'src/ClientLeak.ts',
    `'use client';
export * from 'node:fs';
export { readFile } from 'node:fs/promises';
export type { Dirent } from 'node:fs';
`
  );
  const nodeErrors = analysis.diagnostics.filter((d) => d.code === 'VWF_NODE_BUILTIN_IN_CLIENT');
  assert.equal(nodeErrors.length, 2);
  assert.ok(nodeErrors.some((d) => d.message.includes('node:fs')));
  assert.ok(nodeErrors.some((d) => d.message.includes('node:fs/promises')));

  // 2. createLiveReloadScript rejects whitespace, control chars, empty, and >256-char nonces; keeps valid nonce
  assert.ok(!createLiveReloadScript({ nonce: 'bad nonce' }).includes('nonce='));
  assert.ok(!createLiveReloadScript({ nonce: 'bad\nnonce' }).includes('nonce='));
  assert.ok(!createLiveReloadScript({ nonce: '' }).includes('nonce='));
  assert.ok(!createLiveReloadScript({ nonce: 'x'.repeat(257) }).includes('nonce='));
  assert.ok(createLiveReloadScript({ nonce: 'a'.repeat(256) }).includes(`nonce="${'a'.repeat(256)}"`));
});

test('Phase 150 (ADR-156): style/SEO CSP nonce validation, CSS module prototype-key safety & whitespace img alt a11y check', () => {
  // 1. Style registry CSP nonce validation parity
  const reg = createStyleRegistry();
  reg.register('base', '.card { color: red; }');
  assert.ok(!reg.toStyleTag({ nonce: '' }).includes('nonce='));
  assert.ok(!reg.toStyleTag({ nonce: 'bad nonce' }).includes('nonce='));
  assert.ok(!reg.toStyleTag({ nonce: 'bad\nnonce' }).includes('nonce='));
  assert.ok(!reg.toStyleTag({ nonce: 'x'.repeat(257) }).includes('nonce='));
  const validStyleNonce = 's'.repeat(256);
  assert.ok(reg.toStyleTag({ nonce: validStyleNonce }).includes(`nonce="${validStyleNonce}"`));

  // 2. CSS module prototype-key safety (.toString / .constructor / composes: toString)
  const mod = compileCssModule(
    `.base { padding: 4px; }
.toString { composes: base; color: red; }
.constructor { composes: toString; margin: 0; }`,
    'Proto.module.css'
  );
  const cls = mod.classes as unknown as Record<string, string>;
  const comp = mod.composedFrom as unknown as Record<string, string[]>;
  assert.equal(typeof cls['toString'], 'string');
  assert.ok(cls['toString'].startsWith('toString__'));
  assert.ok(cls['toString'].includes(cls['base']));
  assert.equal(typeof cls['constructor'], 'string');
  assert.ok(cls['constructor'].startsWith('constructor__'));
  assert.ok(comp['toString']?.includes('base'));
  assert.ok(comp['constructor']?.includes('toString'));

  // 3. SEO JSON-LD & head tag CSP nonce validation parity
  const payload = { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Home' };
  assert.ok(!buildJsonLdScript(payload, { nonce: '' }).includes('nonce='));
  assert.ok(!buildJsonLdScript(payload, { nonce: 'bad nonce' }).includes('nonce='));
  assert.ok(!buildJsonLdScript(payload, { nonce: 'bad\tnonce' }).includes('nonce='));
  assert.ok(!buildJsonLdScript(payload, { nonce: 'y'.repeat(257) }).includes('nonce='));
  const validSeoNonce = 'n'.repeat(256);
  assert.ok(buildJsonLdScript(payload, { nonce: validSeoNonce }).includes(`nonce="${validSeoNonce}"`));
  assert.ok(!renderSeoHeadTags({ jsonLd: [payload] }, { nonce: 'bad nonce' }).includes('nonce='));
  assert.ok(renderSeoHeadTags({ jsonLd: [payload] }, { nonce: validSeoNonce }).includes(`nonce="${validSeoNonce}"`));

  // 4. Whitespace-only img alt inside heading/button/link does not count as an accessible label
  const a11y = auditAccessibilityHtml(
    '<html><head><title>T</title></head><body><main><h1><img src="/a.png" alt="   " /></h1><button><img src="/b.png" alt="  " /></button><a href="/x"><img src="/c.png" alt=" " /></a></main></body></html>'
  );
  assert.ok(a11y.issues.some((i) => i.code === 'A11Y_EMPTY_HEADING'));
  assert.ok(a11y.issues.some((i) => i.code === 'A11Y_BUTTON_NAME'));
  assert.ok(a11y.issues.some((i) => i.code === 'A11Y_LINK_NAME'));
});

test('Phase 151 (ADR-157): reactive array length truncation & prototype-key form field safety', async () => {
  // 1. Reactive array truncation updates tracked index signals to undefined
  const arr = reactive([10, 20, 30]);
  const observed: Array<number | undefined> = [];
  const stop = effect(() => {
    observed.push(arr[2]);
  });
  assert.deepEqual(observed, [30]);
  arr.length = 1;
  assert.deepEqual(observed, [30, undefined]);
  stop();

  // 2. Form fields named after Object.prototype keys (toString, valueOf) work cleanly
  const form = createForm<Record<string, unknown>>({
    initialValues: { toString: '', valueOf: '' },
  });
  const tsField = form.register('toString', { required: true });
  assert.equal(form.getError('toString'), undefined);
  assert.equal(tsField.getError(), undefined);
  assert.equal(form.getFieldState('toString').a11y['aria-invalid'], 'false');
  assert.equal(form.getFirstErrorField(), null);

  const res = await form.validateAll();
  assert.equal(res.valid, false);
  assert.equal(form.getError('toString'), 'toString is required');
  assert.equal(form.getFieldState('toString').a11y['aria-invalid'], 'true');
  assert.equal(form.getFirstErrorField(), 'toString');

  form.clearErrors('toString');
  assert.equal(form.getError('toString'), undefined);
  assert.equal(form.getFieldState('toString').a11y['aria-invalid'], 'false');
  form.destroy();
});

test('Phase 152 (ADR-158): router & data byte bounds, prototype-safe layout data, abort isolation & epoch fencing', async () => {
  // 1. Router layout named "toString" without a loader receives undefined (not Object.prototype.toString)
  let capturedLayoutData: unknown = 'sentinel';
  let clock = 1000;
  const r = createRouter(
    [
      {
        path: '/proto',
        name: 'toString',
        renderLayout: ({ data, childrenHtml }) => {
          capturedLayoutData = data;
          return `<section>${childrenHtml}</section>`;
        },
        children: [
          {
            path: 'leaf',
            renderPage: () => '<p>ok</p>',
            cache: { ttlMs: 500 },
            loader: async () => {
              clock += 400; // loader takes 400ms of a 500ms TTL
              return { loaded: true };
            },
          },
          {
            path: 'unsafe-act',
            middleware: [() => ({ allow: false, redirect: 'javascript:alert(1)' })],
            action: () => ({ ok: true }),
          },
          {
            path: 'unsafe-guard',
            guard: () => ({ allow: false, redirect: 'javascript:alert(1)' }),
            action: () => ({ ok: true }),
          },
          {
            path: 'self',
            redirectTo: '/proto/self',
          },
        ],
      },
    ],
    { now: () => clock }
  );

  const resolved = await r.resolveRequest('/proto/leaf');
  assert.equal(resolved.status, 'matched');
  assert.equal(capturedLayoutData, undefined);

  // 2. Slow prefetch stamps storedAt/expiresAt AFTER the loader completes (so entry is still fresh at t=1450)
  clock = 1000;
  const pref = await r.prefetch('/proto/leaf');
  assert.equal(pref.cached, true);
  clock = 1600; // 200ms after loader finished at 1400 (within 500ms post-load TTL; would fail pre-load TTL of 1500)
  const nav = await r.navigate('/proto/leaf');
  assert.equal(nav.fromCache, true);

  // 3. executeAction blocks unsafe middleware & guard redirect targets directly
  const actRes = await r.executeAction('/proto/unsafe-act', {});
  assert.equal(actRes.ok, false);
  assert.equal(actRes.status, 400);
  const guardActRes = await r.executeAction('/proto/unsafe-guard', {});
  assert.equal(guardActRes.ok, false);
  assert.equal(guardActRes.status, 400);

  // 4. Self-redirect is caught immediately
  const selfRes = await r.resolveRequest('/proto/self');
  assert.equal(selfRes.status, 'error');
  assert.match(String(selfRes.error), /cycle/i);

  // 5. Deferred stream enforces maxBufferBytes in UTF-8 bytes (3-byte CJK chars cannot bypass byte limit)
  const cjkPayload = '中'.repeat(400); // 400 UTF-16 code units, 1200 UTF-8 bytes (> 1024)
  const cjkStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(JSON.stringify({ type: 'critical', wire: cjkPayload })));
      controller.close();
    },
  });
  await assert.rejects(
    () => consumeDeferredStream(cjkStream, { maxBufferBytes: 1024 }),
    (err: unknown) => err instanceof ValdevraDataError && err.code === 'STREAM_PROTOCOL_ERROR'
  );

  // 6. Abort-scoped fetchLoader does not poison concurrent non-aborted caller on same key
  let loaderCalls = 0;
  let resolveSlow!: (v: string) => void;
  const sharedLoader = defineDataLoader<void, string>({
    id: 'adr158-shared',
    cache: { ttlMs: 10_000 },
    run: ({ signal }) => {
      loaderCalls += 1;
      const callNum = loaderCalls;
      return new Promise<string>((res, rej) => {
        signal.addEventListener('abort', () => rej(new Error('aborted')), { once: true });
        if (callNum === 1) {
          // caller A's abortable fetch
        } else {
          resolveSlow = res;
        }
      });
    },
  });
  const dc = createDataClient();
  const acA = new AbortController();
  const pA = dc.fetchLoader(sharedLoader, undefined, { signal: acA.signal });
  const pB = dc.fetchLoader(sharedLoader, undefined);
  acA.abort();
  await assert.rejects(() => pA);
  resolveSlow('winner');
  const resB = await pB;
  assert.equal(resB.data, 'winner');

  // 7. Stale query refetch does not overwrite newer setQueryData update
  let resolveStale!: (v: string) => void;
  const fenceLoader = defineDataLoader<void, string>({
    id: 'adr158-fence',
    run: () =>
      new Promise<string>((res) => {
        resolveStale = res;
      }),
  });
  const q = dc.query(fenceLoader, undefined, { immediate: false });
  const refetchP = q.refetch({ force: true });
  dc.setQueryData(fenceLoader, 'fresh-manual');
  resolveStale('stale-network');
  await refetchP;
  assert.equal(q.data.peek(), 'fresh-manual');
  q.dispose();

  // 8. Concurrent action runner aborts ALL active runs and keeps status==='pending' while any run is in flight
  let abortedSignals = 0;
  const pendingResolvers: Array<(r: Response) => void> = [];
  const acClient = createActionClient({
    fetch: async (_url, init) =>
      new Promise<Response>((res, rej) => {
        init?.signal?.addEventListener('abort', () => {
          abortedSignals += 1;
          rej(new Error('aborted'));
        }, { once: true });
        pendingResolvers.push(res);
      }),
  });
  const runner = acClient.createRunner('adr158.act');
  const r1 = runner.run({});
  const r2 = runner.run({});
  assert.equal(runner.pendingCount.peek(), 2);
  pendingResolvers[0](new Response(JSON.stringify({ ok: true, actionId: 'adr158.act', status: 200, data: 1, revalidatedTags: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
  await r1;
  assert.equal(runner.pendingCount.peek(), 1);
  assert.equal(runner.status.peek(), 'pending');
  pendingResolvers[1](new Response(JSON.stringify({ ok: true, actionId: 'adr158.act', status: 200, data: 2, revalidatedTags: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
  await r2;
  assert.equal(runner.pendingCount.peek(), 0);
  assert.equal(runner.status.peek(), 'success');

  const r3 = runner.run({});
  const r4 = runner.run({});
  runner.abort();
  await Promise.all([r3, r4]);
  assert.equal(abortedSignals, 2);

  // 9. Multipart action handler counts UTF-8 bytes rather than UTF-16 code units
  const actReg = createActionRegistry({
    actions: [defineAction({ id: 'mp', csrf: false, handler: (input) => input })],
  });
  const mpHandler = createActionHandler(actReg, { requireCsrf: false, maxBodyBytes: 100 });
  const fd = new FormData();
  fd.set('bio', '中'.repeat(50)); // 50 chars, 150 UTF-8 bytes (> 100)
  const mpResp = await mpHandler(new Request('http://valdevra.local/_valdevra/actions/mp', { method: 'POST', body: fd }));
  assert.equal(mpResp.status, 413);
});

test('Phase 153 (ADR-159): Dynamic/Suspense node order in keyed For, host wiring, rAF ID 0, sync stream onError, Portal fallback hydration & a11y slot/context scope', async () => {
  // 1. Keyed <For> reordering of reactive accessor items preserves [content, anchor] DOM order & updates in-place
  const dom1 = createTestDom();
  const listHost = dom1.document.createElement('div');
  const aLabel = signal('alpha');
  const bLabel = signal('beta');
  const rows = signal([
    { id: 'a', label: aLabel },
    { id: 'b', label: bLabel },
  ]);
  const listHandle = mountView(
    listHost as unknown as DomElementLike,
    h(For<{ id: string; label: typeof aLabel }>, {
      each: () => rows.get(),
      keyFn: (r) => r.id,
      children: (r) => (() => r.label.get()),
    }),
    { document: dom1.document as unknown as DomDocumentAdapter }
  );
  assert.equal(listHost.textContent, 'alphabeta');
  // Reorder [a, b] -> [b, a] via keyed LIS reconciliation
  rows.set([
    { id: 'b', label: bLabel },
    { id: 'a', label: aLabel },
  ]);
  await nextTick();
  assert.equal(listHost.textContent, 'betaalpha');
  // Verify anchor markers stay AFTER their corresponding content text nodes
  const childTypes = Array.from(listHost.childNodes ?? []).map(
    (n) => `${n.nodeType}:${(n as { data?: string }).data ?? ''}`
  );
  assert.equal(childTypes[0], '3:beta');
  assert.equal(childTypes[1], '8:vwf-dyn');
  assert.equal(childTypes[2], '3:alpha');
  assert.equal(childTypes[3], '8:vwf-dyn');
  // Subsequent reactive text updates remain correctly ordered
  aLabel.set('ALPHA');
  bLabel.set('BETA');
  await nextTick();
  assert.equal(listHost.textContent, 'BETAALPHA');
  listHandle.unmount();

  // 2. Custom RenderHostAdapter receives insertNode & removeNode for Show, text, element, dynamic & region disposal
  const dom2 = createTestDom();
  const baseHost = createRenderHost(dom2.document as unknown as DomDocumentAdapter);
  let insertCount = 0;
  let removeCount = 0;
  const trackingHost = {
    ...baseHost,
    insertNode: (p: DomElementLike, n: any, ref: any) => {
      insertCount += 1;
      baseHost.insertNode(p, n, ref);
    },
    removeNode: (n: any, p?: DomElementLike | null) => {
      removeCount += 1;
      baseHost.removeNode(n, p);
    },
  };
  const showFlag = signal(true);
  const hostEl = dom2.document.createElement('div');
  const hostHandle = mountView(
    hostEl as unknown as DomElementLike,
    h('div', null, 'static', () => (showFlag.get() ? 'dyn' : ''), h(Show, { when: () => showFlag.get(), children: h('span', null, 'shown') })),
    { host: trackingHost }
  );
  assert.ok(insertCount >= 6, `expected >=6 insertNode calls, got ${insertCount}`);
  hostHandle.unmount();
  assert.ok(removeCount >= 3, `expected >=3 removeNode calls, got ${removeCount}`);

  // 3. createRenderScheduler does not double-schedule when requestAnimationFrame returns numeric ID 0
  const prevRaf = (globalThis as any).requestAnimationFrame;
  const prevCaf = (globalThis as any).cancelAnimationFrame;
  let rafCalls = 0;
  const rafQueue: Array<() => void> = [];
  (globalThis as any).requestAnimationFrame = (cb: () => void) => {
    rafCalls += 1;
    rafQueue.push(cb);
    return 0; // spec-valid ID 0
  };
  (globalThis as any).cancelAnimationFrame = () => {};
  try {
    const sched = createRenderScheduler();
    sched.schedule(() => {}, { key: 'a', priority: 'frame' });
    sched.schedule(() => {}, { key: 'b', priority: 'frame' });
    assert.equal(rafCalls, 1);
    sched.dispose();
  } finally {
    (globalThis as any).requestAnimationFrame = prevRaf;
    (globalThis as any).cancelAnimationFrame = prevCaf;
  }

  // 4. renderViewToStream calls onError on synchronous initial render throw & createRenderer records it
  const streamErrs: Error[] = [];
  const badStream = renderViewToStream(
    h(() => {
      throw new Error('sync-root-boom');
    }),
    { onError: (err) => streamErrs.push(err) }
  );
  await assert.rejects(async () => {
    const reader = badStream.getReader();
    await reader.read();
  }, /sync-root-boom/);
  assert.equal(streamErrs.length, 1);
  assert.equal(streamErrs[0].message, 'sync-root-boom');

  const renderer = createRenderer();
  const badRendererStream = renderer.renderToStream(
    h(() => {
      throw new Error('renderer-sync-boom');
    })
  );
  await assert.rejects(async () => {
    const reader = badRendererStream.getReader();
    await reader.read();
  }, /renderer-sync-boom/);
  assert.equal(renderer.getDiagnostics().errors, 1);
  renderer.dispose();

  // 5. Portal hydration skips component & reactive accessor ssrFallback without extra-nodes mismatch
  const FallbackComp = defineComponent(() => h('p', null, h(Slot)), { name: 'PortalFallbackComp' });
  const dom3 = createTestDom();
  const portalContainer = dom3.document.createElement('div');
  const portalTarget = dom3.document.createElement('div');
  const ssrFallbackTree = h(FallbackComp, null, 'ssr-only-fallback');
  const ssrP = dom3.document.createElement('p');
  ssrP.appendChild(dom3.document.createTextNode('ssr-only-fallback'));
  portalContainer.appendChild(ssrP);
  const mismatches: string[] = [];
  const pHandle = hydrateView(
    portalContainer as unknown as DomElementLike,
    h(Portal, {
      target: portalTarget as unknown as DomElementLike,
      ssrFallback: () => ssrFallbackTree,
      children: h('div', null, 'live-portal'),
    }),
    {
      document: dom3.document as unknown as DomDocumentAdapter,
      onMismatch: (m) => mismatches.push(m.reason),
    }
  );
  assert.deepEqual(mismatches, []);
  assert.equal(portalContainer.textContent, '');
  assert.equal(portalTarget.textContent, 'live-portal');
  pHandle.unmount();

  // 6. auditRenderTreeA11y preserves component slot & context scopes
  const LabelCtx = createComponentContext<string>('', 'A11yLabelCtx');
  const SlottedBtn = defineComponent(() => h('button', { type: 'button' }, h(Slot)), { name: 'SlottedBtn' });
  const CtxProvider = defineComponent((props: { label: string; children?: any }) => {
    provideContext(LabelCtx, props.label);
    return props.children ?? null;
  }, { name: 'CtxProvider' });
  const CtxConsumerBtn = defineComponent(() => h('button', { type: 'button' }, useComponentContext(LabelCtx)), {
    name: 'CtxConsumerBtn',
  });

  const slottedOk = auditRenderTreeA11y(h(SlottedBtn, null, 'Save changes'));
  assert.equal(slottedOk.passed, true);

  const slottedBadImg = auditRenderTreeA11y(h(SlottedBtn, null, h('img', { src: '/icon.png' })));
  assert.equal(slottedBadImg.passed, false);
  assert.ok(slottedBadImg.issues.some((i) => i.code === 'IMG_MISSING_ALT'));

  const ctxOk = auditRenderTreeA11y(h(CtxProvider, { label: 'Apply' }, h(CtxConsumerBtn)));
  assert.equal(ctxOk.passed, true);
});

test('Phase 154 (ADR-161): compiler hoist guards, styles prototype & multi-decode safety, a11y hidden/nested label tracking & i18n unsafe locale filtering', () => {
  // 1. compiler.ts hoistStaticCalls ignores obj.h(...), obj?.h(...), function h(...), and new h(...) while hoisting standalone h(...)
  const hoistSource = `import { h } from '@valdevra/core';
export function Example(obj: { h: (...args: any[]) => any }) {
  function h(tag: string, props: any, text: string) { return { tag, props, text }; }
  const m1 = obj.h('div', null, 'member');
  const m2 = obj?.h('span', null, 'optional');
  const ctor = new h('div', null, 'constructed');
  const pure = h('p', null, 'standalone');
  return [m1, m2, ctor, pure];
}`;
  const hoistRes = compileValdevraSource({
    file: 'src/HoistGuard.ts',
    source: hoistSource,
    target: 'client',
    minify: false,
    hoistStatic: true,
  });
  assert.equal(hoistRes.transforms.hoistedNodes, 1);
  assert.ok(hoistRes.code.includes("obj.h('div', null, 'member')"));
  assert.ok(hoistRes.code.includes("obj?.h('span', null, 'optional')"));
  assert.ok(hoistRes.code.includes("new h('div', null, 'constructed')"));
  assert.ok(hoistRes.code.includes("function h(tag: string, props: any, text: string)"));
  assert.ok(hoistRes.code.includes("/*#__PURE__*/ h('p', null, 'standalone')"));

  // 2. styles.ts defineDesignTokens uses hasOwn checks for cssVars in theme overrides and varRef()
  const tokens = defineDesignTokens({
    tokens: { accent: '#0055ff' },
    themes: {
      dark: {
        accent: '#66aaff',
        toString: '#112233',
      } as Record<string, string>,
    },
  });
  assert.ok(tokens.css.includes('--vwf-to-string: #112233;'));
  assert.ok(!tokens.css.includes('function toString'));
  assert.equal(tokens.varRef('toString' as never), 'var(--vwf-to-string)');

  // 3. styles.ts buildAssetManifest rejects protocol-relative basePath, double-encoded traversal & non-converging multi-encoding
  assert.throws(
    () => buildAssetManifest([{ path: 'icons/logo.png', content: 'png' }], { basePath: '//evil.com' }),
    /basePath/i
  );
  assert.throws(
    () => buildAssetManifest([{ path: 'icons/%252e%252e/secret.png', content: 'x' }]),
    /traversal/i
  );
  let deepEncoded = 'a b';
  for (let i = 0; i < 10; i++) deepEncoded = encodeURIComponent(deepEncoded);
  assert.throws(
    () => buildAssetManifest([{ path: `icons/${deepEncoded}.png`, content: 'x' }]),
    /traversal/i
  );
  const okManifest = buildAssetManifest(
    [{ path: 'icons/logo.png', content: 'ok' }],
    { basePath: '/assets' }
  );
  assert.ok(okManifest.entries['icons/logo.png']?.hashedPath.startsWith('/assets/icons/logo.'));

  // 4. seoA11y.ts auditAccessibilityHtml skips hidden/aria-hidden form controls and tracks nested <label> via openTagStack
  const hiddenAndNestedOk = auditAccessibilityHtml(
    `<html lang="en"><head><title>Form</title></head><body><main>
      <h1>Form</h1>
      <input hidden name="h1" />
      <div aria-hidden="true"><input name="h2" /><select name="s1"><option>A</option></select></div>
      <label>Outer <label>Inner</label><input name="nested" /></label>
    </main></body></html>`
  );
  assert.equal(
    hiddenAndNestedOk.issues.filter((issue) => issue.code === 'A11Y_FORM_LABEL').length,
    0
  );
  const trulyUnlabeled = auditAccessibilityHtml(
    `<html lang="en"><head><title>Form</title></head><body><main>
      <h1>Form</h1>
      <label>Inner</label>
      <input name="orphan" />
    </main></body></html>`
  );
  assert.equal(
    trulyUnlabeled.issues.filter((issue) => issue.code === 'A11Y_FORM_LABEL').length,
    1
  );

  // 5. i18n.ts createI18n filters UNSAFE_KEYS from supportedLocales
  const i18n = createI18n({
    defaultLocale: 'en',
    supportedLocales: ['en', '__proto__', 'constructor', 'prototype', 'fr'],
    messages: { en: { hello: 'Hello' }, fr: { hello: 'Bonjour' } },
  });
  assert.deepEqual(i18n.supportedLocales, ['en', 'fr']);
});

test('Phase 155 (ADR-162): form async cancellation on sync errors, prototype-key safety, clearDraft resilience & viewInterop a11y parity', async () => {
  // 1. parseFormData handles file field named "toString" without hitting Object.prototype.toString
  const parsed = parseFormData([
    ['toString', { name: 'doc.txt', size: 12, type: 'text/plain', lastModified: 1 }],
  ]);
  const toStringFiles = Object.prototype.hasOwnProperty.call(parsed.files, 'toString')
    ? (parsed.files as Record<string, Array<{ name: string }>>)['toString']
    : undefined;
  assert.equal(toStringFiles?.length, 1);
  assert.equal(toStringFiles?.[0].name, 'doc.txt');

  // 2. getFieldState('toString') reports touched=false and dirty=false on clean form
  const cleanForm = createForm({ initialValues: { email: 'a@b.com' } });
  const protoState = cleanForm.getFieldState('toString');
  assert.equal(protoState.touched, false);
  assert.equal(protoState.dirty, false);

  // 3. Stale in-flight async validator is cancelled when sync validation fails (setValue / validateField / validateFields / validateAll)
  let resolveAsync!: (val: string | null) => void;
  let aborted = false;
  const form = createForm({
    initialValues: { username: 'valid' },
    asyncValidators: {
      username: {
        validate: (_val, _vals, sig) =>
          new Promise<string | null>((resolve) => {
            sig.addEventListener('abort', () => {
              aborted = true;
              resolve(null);
            });
            resolveAsync = resolve;
          }),
      },
    },
  });
  form.register('username', {
    validate: (v) => (String(v ?? '').length < 3 ? 'Too short' : null),
  });
  const pendingAsync = form.validateField('username');
  await Promise.resolve();
  form.setValue('username', 'x'); // fails sync validation -> must cancel pending async
  assert.equal(aborted, true);
  assert.equal(form.getError('username'), 'Too short');
  assert.equal(form.isValidating.get(), false);
  resolveAsync(null);
  await pendingAsync;
  assert.equal(form.getError('username'), 'Too short');

  // 4. Async schema error on prototype-named field "toString" is preserved via hasOwn check
  const asyncSchemaForm = createForm({
    initialValues: { name: 'ok' },
    schema: {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: async () => ({
          issues: [{ message: 'Reserved name error', path: ['toString'] }],
        }),
      },
    },
  });
  const asyncRes = await asyncSchemaForm.validateAll();
  assert.equal(asyncRes.valid, false);
  assert.equal(asyncRes.fieldErrors.toString, 'Reserved name error');

  // 5. clearDraft() swallows restricted storage removeItem errors
  const throwingStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  const draftForm = createForm({
    initialValues: { title: 'hi' },
    persistDraft: { key: 'k', storage: throwingStorage, restoreOnInit: false },
  });
  assert.doesNotThrow(() => draftForm.clearDraft());
  draftForm.destroy();

  // 6. auditRenderTreeA11y() resolves <For each={[]} fallback="..."> accessible text for <button>
  const emptyForBtn = auditRenderTreeA11y(
    h(
      'button',
      { type: 'button' },
      h(For<string>, {
        each: () => [] as string[],
        keyFn: (x) => x,
        fallback: 'No items',
        children: (x) => h('span', null, x),
      })
    )
  );
  assert.equal(emptyForBtn.passed, true);

  // 7. isFocusableElement() still flags non-native <a href disabled> inside aria-hidden="true"
  const hiddenDisabledLink = auditRenderTreeA11y(
    h('div', { 'aria-hidden': 'true' }, h('a', { href: '/docs', disabled: true }, 'Docs'))
  );
  assert.ok(hiddenDisabledLink.issues.some((i) => i.code === 'INVALID_ARIA_HIDDEN_FOCUSABLE'));
});

test('@valdevra/core Phase 156 (ADR-163): signals listener/length/cleanup/abort & router basePath/query/history/entryId/multipart UTF-8 guards', async () => {
  // 1. Reactive array sparse/append index assignment notifies length observers
  const arr = reactive(['a', 'b']);
  const lengths: number[] = [];
  const stopLen = effect(() => {
    lengths.push(arr.length);
  });
  arr[5] = 'f';
  assert.deepEqual(lengths, [2, 6]);
  stopLen();

  // 2. effect() stop() still removes effect from ownerScope even when cleanup throws
  const scope = effectScope();
  let innerStop!: () => void;
  scope.run(() => {
    innerStop = effect(() => () => {
      throw new Error('cleanup boom');
    });
  });
  const scopeEffects = (scope as unknown as { effects: Set<unknown> }).effects;
  assert.equal(scopeEffects.size, 1);
  assert.throws(() => innerStop(), /cleanup boom/);
  assert.equal(scopeEffects.size, 0);
  scope.stop();

  // 3. Queued direct listeners in batch() skip listeners unsubscribed or disposed before flush
  const sig = signal(0);
  const seen: number[] = [];
  const unsub = sig.subscribe((v) => seen.push(v));
  seen.length = 0;
  batch(() => {
    sig.set(1);
    unsub();
  });
  assert.deepEqual(seen, []);

  const sig2 = signal(0);
  const seen2: number[] = [];
  sig2.subscribe((v) => seen2.push(v));
  seen2.length = 0;
  batch(() => {
    sig2.set(2);
    sig2.dispose();
  });
  assert.deepEqual(seen2, []);

  // 4. createAsyncResource().abort() bumps requestSeq so a late non-aborting promise cannot overwrite state
  let resolveStale!: (v: string) => void;
  const res = createAsyncResource<string, undefined>(
    () =>
      new Promise<string>((resolve) => {
        resolveStale = resolve;
      }),
    { initialData: 'init', immediate: false }
  );
  const inflight = res.refetch();
  res.abort();
  resolveStale('stale');
  await inflight;
  assert.equal(res.data.peek(), 'init');
  assert.equal(res.loading.peek(), false);
  res.dispose();

  // 5. withBasePath() preserves hash suffix without doubling basePath
  assert.equal(withBasePath('/app#top', '/app'), '/app#top');
  assert.equal(withBasePath('/app?a=1', '/app'), '/app?a=1');
  assert.equal(withBasePath('/app/docs', '/app'), '/app/docs');

  // 6. serializeSearchParams() skips unsafe prototype keys
  const polluted: Record<string, string> = { safe: '1' };
  Object.defineProperty(polluted, '__proto__', { value: 'bad', enumerable: true });
  Object.defineProperty(polluted, 'constructor', { value: 'bad', enumerable: true });
  Object.defineProperty(polluted, 'prototype', { value: 'bad', enumerable: true });
  assert.equal(serializeSearchParams(polluted), 'safe=1');

  // 7. router.back() / forward() restore historyIndex when beforeNavigate cancels
  const router = createRouter([
    defineTypedRoute({ path: '/', loader: () => 'home' }),
    defineTypedRoute({ path: '/about', loader: () => 'about' }),
  ]);
  await router.navigate('/');
  await router.navigate('/about');
  assert.equal(router.canGoBack(), true);
  assert.equal(router.canGoForward(), false);
  let blockNav = true;
  const offBefore = router.onBeforeNavigate(() => (blockNav ? { cancel: true, reason: 'blocked' } : undefined));
  const cancelledBack = await router.back();
  assert.equal(cancelledBack?.status, 'cancelled');
  assert.equal(router.canGoBack(), true);
  assert.equal(router.canGoForward(), false);
  blockNav = false;
  const realBack = await router.back();
  assert.equal(realBack?.status, 'matched');
  assert.equal(realBack?.path, '/');
  assert.equal(router.canGoForward(), true);
  blockNav = true;
  const cancelledFwd = await router.forward();
  assert.equal(cancelledFwd?.status, 'cancelled');
  assert.equal(router.canGoForward(), true);
  offBefore();

  // 8. bindBrowserRouter() ignores non-integer / negative __vwfEntryId values
  const winListeners = new Map<string, Set<(ev: unknown) => void>>();
  let stampedState: unknown = null;
  const fakeWin: BrowserWindowLike = {
    location: { pathname: '/', search: '', hash: '', origin: 'http://localhost' },
    history: {
      state: { __vwfEntryId: Number.NaN },
      pushState(s) {
        stampedState = s;
      },
      replaceState(s) {
        stampedState = s;
      },
      back() {},
      forward() {},
    },
    scrollX: 0,
    scrollY: 0,
    scrollTo() {},
    addEventListener(type, fn) {
      let set = winListeners.get(type);
      if (!set) {
        set = new Set();
        winListeners.set(type, set);
      }
      set.add(fn as (ev: unknown) => void);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn as (ev: unknown) => void);
    },
  };
  const binding = bindBrowserRouter(router, { window: fakeWin });
  assert.equal(typeof (stampedState as { __vwfEntryId?: unknown })?.__vwfEntryId, 'number');
  assert.ok(Number.isInteger((stampedState as { __vwfEntryId: number }).__vwfEntryId));
  assert.ok((stampedState as { __vwfEntryId: number }).__vwfEntryId >= 1);
  const validInitialId = (stampedState as { __vwfEntryId: number }).__vwfEntryId;
  for (const fn of winListeners.get('popstate') ?? []) {
    fn({ state: { __vwfEntryId: Infinity } });
    fn({ state: { __vwfEntryId: -3 } });
  }
  await router.navigate('/about', { replace: true });
  assert.equal((stampedState as { __vwfEntryId: number }).__vwfEntryId, validInitialId);
  binding.unbind();

  // 9. Multipart route action enforces UTF-8 byte limit rather than UTF-16 code-unit length
  const actionRouter = createRouter([
    defineTypedRoute({
      path: '/upload',
      action: async ({ payload }) => ({ ok: true, payload }),
    }),
  ]);
  const handler = createRouteRequestHandler(actionRouter, { maxBodyBytes: 1024, csrfProtect: false });
  const fd = new FormData();
  fd.set('note', '🚀'.repeat(300)); // 600 UTF-16 chars, 1200 UTF-8 bytes
  const mpRes = await handler(new Request('http://localhost/upload', { method: 'POST', body: fd }));
  assert.equal(mpRes.status, 413);
});

test('@valdevra/core Phase 157 (ADR-164): store stale L2 backfill/version coercion/revalidation metrics & data refetch/tag/413/reset guards', async () => {
  // 1. TieredCache does not backfill stale L2 hits into L1 as fresh
  let nowMs = 1_000;
  const memMap = new Map<string, unknown>();
  const rawAdapter = {
    provider: 'mem-test',
    async get<T = unknown>(k: string): Promise<T | null> {
      return (memMap.has(k) ? (memMap.get(k) as T) : null);
    },
    async set<T = unknown>(k: string, v: T): Promise<void> {
      memMap.set(k, v);
    },
    async del(k: string): Promise<boolean> {
      return memMap.delete(k);
    },
    async has(k: string): Promise<boolean> {
      return memMap.has(k);
    },
  };
  const l1 = createTagCache({ now: () => nowMs, defaultTtlMs: 60_000 });
  const l2 = createDistributedCache({ adapter: rawAdapter, now: () => nowMs, defaultTtlMs: 1_000, defaultSwrMs: 5_000 });
  await l2.set('doc', 'old-val', { ttlMs: 1_000, swrMs: 5_000 });
  nowMs = 2_500; // expired in L2, within SWR window
  const tiered = createTieredCache({ l1, l2, l1TtlMs: 60_000 });
  const staleRes = await tiered.get<string>('doc', { allowStale: true });
  assert.equal(staleRes.hit, true);
  assert.equal(staleRes.stale, true);
  assert.equal(staleRes.tier, 'l2');
  assert.equal(l1.get('doc').hit, false);

  // 2. DistributedCache invalidateTag / invalidateNamespace coerce corrupt version strings to 0
  memMap.set('__vwf_tag_ver__:users', 'corrupt');
  memMap.set('__vwf_ns_ver__:default', Number.NaN);
  assert.equal(await l2.invalidateTag('users'), 1);
  assert.equal(await l2.invalidateNamespace('default'), 1);
  assert.equal(memMap.get('__vwf_tag_ver__:users'), 1);
  assert.equal(memMap.get('__vwf_ns_ver__:default'), 1);

  // 3. TagCache & DistributedCache do not count discarded stale background revalidations
  let resolveTagBg!: (v: string) => void;
  const tagCache = createTagCache({ now: () => nowMs, defaultTtlMs: 100 });
  tagCache.set('k', 'v1', { ttlMs: 100, swrMs: 500 });
  nowMs += 200;
  const tagSwr = await tagCache.getOrSet(
    'k',
    () => new Promise<string>((r) => { resolveTagBg = r; }),
    { ttlMs: 100, swrMs: 500 }
  );
  assert.equal(tagSwr.source, 'swr');
  tagCache.delete('k');
  resolveTagBg('stale-write');
  await tagCache.waitForRevalidations();
  assert.equal(tagCache.get('k').hit, false);
  assert.equal(tagCache.getStats().revalidations, 0);

  let resolveDistBg!: (v: string) => void;
  await l2.set('dk', 'v1', { ttlMs: 100, swrMs: 500 });
  nowMs += 200;
  const distSwr = await l2.getOrSet(
    'dk',
    () => new Promise<string>((r) => { resolveDistBg = r; }),
    { ttlMs: 100, swrMs: 500 }
  );
  assert.equal(distSwr.source, 'swr');
  await l2.delete('dk');
  resolveDistBg('stale-write');
  await l2.waitForRevalidations();
  assert.equal(l2.getStats().revalidations, 0);

  // 4. DataClient query().refetch() ignores stale rejections after mutate() bumps epoch
  let rejectOld!: (e: Error) => void;
  const loader = defineDataLoader<void, string>({
    id: 'profile',
    run: () => new Promise<string>((_res, rej) => { rejectOld = rej; }),
  });
  const dataClient = createDataClient({ now: () => nowMs });
  const q = dataClient.query(loader, undefined, { immediate: false });
  const p = q.refetch();
  q.mutate('fresh-manual');
  rejectOld(new Error('late boom'));
  await p.catch(() => {});
  assert.equal(q.data.peek(), 'fresh-manual');
  assert.equal(q.status.peek(), 'success');
  assert.equal(q.error.peek(), null);
  q.dispose();

  // 5. DataClient setQueryData() trims tags before indexing
  dataClient.setQueryData('tagged-key', 'hello', { tags: ['  users  ', ''] });
  assert.equal(await dataClient.invalidateTag('users'), 1);
  assert.equal(dataClient.getQueryData('tagged-key'), undefined);

  // 6. createDataLoaderHandler() surfaces ValdevraDataError.message on 413 payload overflow
  const echoLoader = defineDataLoader({ id: 'echo', run: ({ input }) => input });
  const loaderHandler = createDataLoaderHandler([echoLoader]);
  const bigRes = await loaderHandler(
    new Request('http://localhost/_valdevra/data/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '2000000' },
      body: '{}',
    })
  );
  assert.equal(bigRes.status, 413);
  const bigJson = (await bigRes.json()) as { error: string };
  assert.match(bigJson.error, /maxBodyBytes/i);

  // 7. ActionRunner.reset() fences in-flight run() rejections from overwriting idle state
  let rejectAction!: (e: Error) => void;
  const actClient = createActionClient({
    fetch: () => new Promise<Response>((_res, rej) => { rejectAction = rej; }),
  });
  const runner = actClient.createRunner('save');
  const runPromise = runner.run({ ok: true });
  assert.equal(runner.status.peek(), 'pending');
  runner.reset();
  assert.equal(runner.status.peek(), 'idle');
  rejectAction(new Error('aborted late'));
  await runPromise;
  assert.equal(runner.status.peek(), 'idle');
  assert.equal(runner.error.peek(), null);
  assert.equal(runner.pendingCount.peek(), 0);
});

test('Phase 158 (ADR-165): Dialog invalid portalTarget fallback & Combobox outside-click activeIdx reset', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
    contains?: (target: unknown) => boolean;
  };
  const docListeners = new Map<string, Set<(ev: any) => void>>();
  const prevDoc = (globalThis as any).document;
  const mockBody = {
    nodeType: 1,
    style: { overflow: 'auto' },
    children: [] as unknown[],
    appendChild(child: unknown) {
      this.children.push(child);
      return child;
    },
    insertBefore(child: unknown) {
      this.children.push(child);
      return child;
    },
    removeChild(child: unknown) {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
      return child;
    },
  };
  (globalThis as any).document = {
    body: mockBody,
    documentElement: { nodeType: 1 },
    activeElement: null,
    querySelector(sel: string) {
      if (sel.includes('[')) {
        throw new SyntaxError(`Invalid selector: ${sel}`);
      }
      return null;
    },
    addEventListener(type: string, fn: (ev: any) => void) {
      let s = docListeners.get(type);
      if (!s) {
        s = new Set();
        docListeners.set(type, s);
      }
      s.add(fn);
    },
    removeEventListener(type: string, fn: (ev: any) => void) {
      docListeners.get(type)?.delete(fn);
    },
    createElement: (tag: string) => dom.document.createElement(tag),
    createTextNode: (text: string) => dom.document.createTextNode(text),
    createComment: (text: string) => dom.document.createComment?.(text),
  };

  try {
    // 1. Dialog with invalid CSS selector portalTarget falls back safely to document.body
    const dlgHost = dom.document.createElement('div') as unknown as TestDomEl;
    const dlgMount = mountView(
      dlgHost,
      h(Dialog, { open: true, title: 'Fallback', portalTarget: 'div[[[invalid' }, h('p', null, 'Safe')),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    await nextTick();
    assert.ok(mockBody.children.length > 0, 'Dialog must fall back to document.body on invalid selector');
    dlgMount.unmount();

    // 2. Combobox resets activeIdx on outside mousedown so ArrowUp selects the last option on reopen
    const cbHost = dom.document.createElement('div') as unknown as TestDomEl;
    const cbMount = mountView(
      cbHost,
      h(Combobox, {
        ariaLabel: 'Regions',
        options: [
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
          { value: 'c', label: 'Gamma' },
        ],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const wrap = cbHost.querySelector('div') as TestDomEl;
    wrap.contains = (target: unknown) => target === wrap;
    const input = cbHost.querySelector('input')!;
    input.dispatch('focus', {});
    await nextTick();
    input.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });
    await nextTick();
    const firstId = input.getAttribute('aria-activedescendant');
    assert.ok(firstId, 'First ArrowDown should highlight Alpha');

    // Simulate outside click
    for (const fn of Array.from(docListeners.get('mousedown') ?? [])) {
      fn({ target: { nodeType: 1 } });
    }
    await nextTick();
    assert.equal(input.getAttribute('aria-expanded'), 'false');

    // Reopen with ArrowUp — must land on Gamma (last option), not wrap from stale index 0
    input.dispatch('keydown', { key: 'ArrowUp', preventDefault() {} });
    await nextTick();
    const opts = cbHost.querySelectorAll('[role="option"]');
    assert.equal(opts.length, 3);
    assert.equal(
      input.getAttribute('aria-activedescendant'),
      opts[2]!.getAttribute('id'),
      'ArrowUp after outside click must select the last option'
    );
    cbMount.unmount();
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Phase 159 (ADR-166): trailing-dot SSRF host guard, malformed redirect Location & DI multi-singleton/scope fencing', async () => {
  // 1. validateOutboundUrl() strips trailing FQDN dots before blockedHosts/allowedHosts matching
  const blockedTrailing = validateOutboundUrl('https://evil.example./secret', {
    blockedHosts: ['evil.example'],
  });
  assert.equal(blockedTrailing.ok, false);
  assert.equal(blockedTrailing.code, 'HOST_NOT_ALLOWED');

  const allowedTrailing = validateOutboundUrl('https://api.example./v1', {
    allowedHosts: ['api.example'],
  });
  assert.equal(allowedTrailing.ok, true);
  assert.equal(allowedTrailing.hostname, 'api.example');

  // 2. createSafeFetch() converts malformed redirect Location into ValdevraSecurityError('INVALID_URL')
  const safeFetch = createSafeFetch({
    fetchImpl: async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://[bad-ipv6' },
      }),
  });
  await assert.rejects(
    () => safeFetch('https://api.example/start'),
    (err: unknown) => err instanceof ValdevraSecurityError && err.code === 'INVALID_URL' && err.statusCode === 400
  );

  // 3. container.dispose({ keepAlive: true }) clears multi-singleton cache so fresh instances are created
  let multiSeq = 0;
  let multiDisposed = 0;
  const PluginToken = createToken<{ id: number; dispose: () => void }>('Plugin');
  const container = createContainer();
  container.register(
    PluginToken,
    () => ({
      id: ++multiSeq,
      dispose() {
        multiDisposed += 1;
      },
    }),
    { lifetime: 'singleton', multi: true }
  );
  const firstPlugins = container.resolveAll(PluginToken);
  assert.equal(firstPlugins.length, 1);
  assert.equal(firstPlugins[0]!.id, 1);
  await container.dispose({ keepAlive: true });
  assert.equal(multiDisposed, 1);
  const secondPlugins = container.resolveAll(PluginToken);
  assert.equal(secondPlugins.length, 1);
  assert.equal(secondPlugins[0]!.id, 2, 'resolveAll() after keepAlive dispose must construct a fresh multi-singleton');

  // 4. scope.clear() fences in-flight async scoped resolution and disposes the late instance
  let resolveScoped!: (v: { tag: string; dispose: () => void }) => void;
  let staleDisposed = 0;
  const ScopedToken = createToken<{ tag: string; dispose: () => void }>('ScopedAsync');
  container.registerAsync(
    ScopedToken,
    () => new Promise<{ tag: string; dispose: () => void }>((r) => { resolveScoped = r; }),
    { lifetime: 'scoped' }
  );
  const scope = container.createScope();
  const pending = scope.resolveAsync(ScopedToken);
  await Promise.resolve();
  scope.clear();
  resolveScoped({
    tag: 'stale',
    dispose() {
      staleDisposed += 1;
    },
  });
  await assert.rejects(
    () => pending,
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CONTAINER_DISPOSED'
  );
  assert.equal(staleDisposed, 1, 'Late in-flight scoped instance after scope.clear() must be disposed');
  await scope.dispose();
  await container.dispose();
});

test('Phase 160 (ADR-167): validator JSON Schema bounds & proto guards, runtime SemVer prerelease, shutdown resource & probe timeout guards', async () => {
  // 1. NumberSchema preserves strictest min/max/nonnegative bounds in toJsonSchema()
  const numSchema = v.number().min(10).nonnegative().min(5).max(50).max(100);
  const numJson = numSchema.toJsonSchema();
  assert.equal(numJson.minimum, 10);
  assert.equal(numJson.maximum, 50);

  // 2. ObjectSchema.toJsonSchema() omits unsafe prototype keys & DiscriminatedUnion ignores inherited keys
  const protoShape: Record<string, typeof numSchema> = { ok: numSchema };
  Object.defineProperty(protoShape, '__proto__', { value: v.string(), enumerable: true });
  const objJson = v.object(protoShape).toJsonSchema();
  assert.ok(objJson.properties && !Object.prototype.hasOwnProperty.call(objJson.properties, '__proto__'));
  assert.ok(objJson.required && !objJson.required.includes('__proto__'));
  const badDisc = v.discriminatedUnion('toString', [v.object({ kind: v.literal('a') })]);
  assert.equal(badDisc.safeParse({ kind: 'a' }).success, false);

  // 3. satisfiesSemver() honors SemVer 2.0 prerelease precedence
  assert.equal(satisfiesSemver('>=1.1.1', '1.1.1-alpha.1'), false);
  assert.equal(satisfiesSemver('^1.1.1', '1.1.1-rc.1'), false);
  assert.equal(satisfiesSemver('1.1.1', '1.1.1-alpha.1'), false);
  assert.equal(satisfiesSemver('>=1.1.1-alpha.2', '1.1.1-alpha.10'), true);
  assert.equal(satisfiesSemver('>=1.1.1-alpha.1', '1.1.1'), true);

  // 4. registerResource() rejects registration during shutting_down
  const app = createValdevraApp({ healthCheckTimeoutMs: 40 });
  let shutdownEntered = false;
  app.onHook('beforeStop', () => {
    shutdownEntered = true;
    assert.throws(
      () => app.registerResource({ id: 'late', dispose() {} }),
      (err: unknown) => err instanceof VwfLifecycleError && err.code === 'INVALID_PHASE'
    );
  });
  // 5. executeSingleProbe() falls back to defaultHealthTimeoutMs on NaN/0 timeoutMs instead of hanging
  app.registerHealthCheck(
    'nan-timeout',
    () => new Promise<boolean>(() => {}),
    { timeoutMs: Number.NaN }
  );
  await app.start();
  const health = await app.checkHealth({ timeoutMs: 0 });
  assert.equal(health.checks['nan-timeout']?.ok, false);
  assert.equal(health.checks['nan-timeout']?.timedOut, true);
  await app.stop();
  assert.equal(shutdownEntered, true);
});

test('Phase 161: telemetry tracestate/OTLP/middleware & config bundle validator hardening (ADR-168)', async () => {
  // 1. parseTracestate() drops entries whose value contains CR/LF/NUL/comma/equals
  const parsedState = parseTracestate('ok=v1,bad_cr=a\rb,bad_lf=a\nb,bad_nul=a\x00b,bad_eq=a=b,good=v2');
  assert.deepEqual(parsedState, [
    { key: 'ok', value: 'v1' },
    { key: 'good', value: 'v2' },
  ]);

  // 2. toOtlpJson() encodes NaN/Infinity/-Infinity attributes as stringValue
  const tracer = createTracer({ service: 'phase161' });
  const t = tracer.startTrace('otlp-non-finite');
  t.setAttribute('n_nan', Number.NaN);
  t.setAttribute('n_pos_inf', Number.POSITIVE_INFINITY);
  t.setAttribute('n_neg_inf', Number.NEGATIVE_INFINITY);
  t.setAttribute('n_int', 7);
  t.setAttribute('n_float', 1.5);
  const otlp = tracer.toOtlpJson({ traces: [t.end()] });
  const attrs = otlp.resourceSpans[0].scopeSpans[0].spans[0].attributes;
  const byKey = Object.fromEntries(attrs.map((a) => [a.key, a.value]));
  assert.deepEqual(byKey['n_nan'], { stringValue: 'NaN' });
  assert.deepEqual(byKey['n_pos_inf'], { stringValue: 'Infinity' });
  assert.deepEqual(byKey['n_neg_inf'], { stringValue: '-Infinity' });
  assert.deepEqual(byKey['n_int'], { intValue: '7' });
  assert.deepEqual(byKey['n_float'], { doubleValue: 1.5 });

  // 3. tracingMiddleware() reads mixed-case Traceparent/Tracestate headers and records http.status_code on throw
  const traceId = '0123456789abcdef0123456789abcdef';
  const spanId = '0123456789abcdef';
  const mw = tracingMiddleware(tracer);
  const ctx: any = {
    req: {
      method: 'POST',
      path: '/fail-trace',
      headers: {
        Traceparent: `00-${traceId}-${spanId}-01`,
        Tracestate: 'vendor=abc',
      },
    },
    res: { status: 200, headers: {} },
    state: {},
  };
  await assert.rejects(
    async () => {
      await mw.handler(ctx, async () => {
        throw new Error('downstream crash');
      });
    },
    /downstream crash/
  );
  assert.equal(ctx.state.traceId, traceId);
  assert.equal(ctx.res.headers['tracestate'], 'vendor=abc');
  const recent = tracer.getTraces().find((r) => r.traceId === traceId)!;
  assert.equal(recent.traceId, traceId);
  assert.equal(recent.status, 'error');
  assert.equal(recent.spans[0].attributes['http.status_code'], 500);

  // 4. generateProjectFiles() embedded valdevra-core.ts preserves strictest chained min/max bounds & skips unsafe keys
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const coreFile = generateProjectFiles(defineConfig({ appName: 'p161-starter', target: 'edge' })).find(
    (f) => f.path === 'src/lib/valdevra-core.ts'
  )!;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-p161-'));
  try {
    const modPath = path.join(tmpDir, 'valdevra-core.ts');
    fs.writeFileSync(modPath, coreFile.content, 'utf8');
    const starterCore = (await import(pathToFileURL(modPath).href)) as {
      v: {
        string(): { min(n: number): any; max(n: number): any; safeParse(x: unknown): any };
        number(): { min(n: number): any; max(n: number): any; safeParse(x: unknown): any };
        object(shape: Record<string, any>): { safeParse(x: unknown): any };
      };
    };
    const strSchema = starterCore.v.string().min(6).min(2).max(8).max(12);
    assert.equal(strSchema.safeParse('abc').success, false);
    assert.equal(strSchema.safeParse('abcdefghij').success, false);
    assert.equal(strSchema.safeParse('abcdefg').success, true);

    const numSchema = starterCore.v.number().min(10).min(2).max(20).max(50);
    assert.equal(numSchema.safeParse(5).success, false);
    assert.equal(numSchema.safeParse(30).success, false);
    assert.equal(numSchema.safeParse(15).success, true);

    const badShape: Record<string, any> = { safe: starterCore.v.string() };
    Object.defineProperty(badShape, '__proto__', {
      value: starterCore.v.string(),
      enumerable: true,
    });
    const objRes = starterCore.v.object(badShape).safeParse({ safe: 'ok' });
    assert.equal(objRes.success, true);
    assert.deepEqual(Object.keys(objRes.data), ['safe']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 162: env cycle guards, pickClientEnv split-prefix & normalized secret dot paths (ADR-169)', () => {
  // 1. pickClientEnv() checks full key so custom prefix cannot hide sensitive suffix
  assert.throws(
    () => pickClientEnv({ VALDEVRA_PUBLIC_API_KEY: 'sk-live' }, { prefix: 'VALDEVRA_PUBLIC_API_' }),
    ValdevraEnvError
  );

  // 2. mergeConfigLayers() / createConfigStore() tolerate cyclic objects without stack overflow
  const cyclic: Record<string, unknown> = { label: 'loop' };
  cyclic.self = cyclic;
  const merged = mergeConfigLayers({ base: cyclic });
  const mergedBase = merged.base as Record<string, unknown>;
  assert.equal(mergedBase.label, 'loop');
  assert.equal(mergedBase.self, mergedBase);

  // 3. createConfigStore() normalizes secretPaths, publicPaths & envBindings dot paths
  const store = createConfigStore({
    schema: v.object({ api: v.object({ secretKey: v.string() }), public: v.object({ title: v.string() }) }),
    defaults: { api: { secretKey: 'fallback' }, public: { title: 'App' } },
    envBindings: {
      '..api..secretKey': { env: 'RAW_SECRET', secret: true },
    },
    envSource: { RAW_SECRET: 'super-secret-value' },
    secretPaths: ['..api..secretKey'],
    publicPaths: ['..public..title'],
  });
  assert.equal(store.getAt('api.secretKey'), 'super-secret-value');
  assert.equal((store.toSafeJson().api as Record<string, unknown>).secretKey, '[REDACTED]');
  assert.equal(store.explain('api.secretKey')?.secret, true);
  assert.equal(store.explain('api.secretKey')?.value, '[REDACTED]');
  assert.deepEqual(store.getPublicConfig(), { public: { title: 'App' } });
});

test('Phase 163: Portal a11y scope isolation, MIME-type hint dedupe, preload as allowlist & scheduler timer cancellation (ADR-179)', () => {
  // 1. <Portal> resets inherited aria-hidden and label ancestor scopes in auditRenderTreeA11y()
  const portalInHidden = h(
    'div',
    { 'aria-hidden': 'true' },
    h(Portal, { target: null, children: h('button', { type: 'button' }, 'Dialog Action') })
  );
  const hiddenReport = auditRenderTreeA11y(portalInHidden);
  assert.equal(
    hiddenReport.issues.some((i) => i.code === 'INVALID_ARIA_HIDDEN_FOCUSABLE'),
    false
  );

  const portalInLabel = h(
    'label',
    null,
    'Outer label',
    h(Portal, { target: null, children: h('input', { type: 'text', id: 'portaled-input' }) })
  );
  const labelReport = auditRenderTreeA11y(portalInLabel);
  assert.equal(
    labelReport.issues.some((i) => i.code === 'INPUT_MISSING_LABEL'),
    true
  );

  // 2. dedupeRenderResources() preserves distinct MIME types (case-insensitively deduping identical ones)
  const deduped = dedupeRenderResources([
    { rel: 'preload', href: '/hero', as: 'image', type: 'image/avif' },
    { rel: 'preload', href: '/hero', as: 'image', type: 'image/webp' },
    { rel: 'preload', href: '/hero', as: 'image', type: 'IMAGE/AVIF' },
  ]);
  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((r) => r.type),
    ['image/avif', 'image/webp']
  );

  // 3. renderResourceHintTags() enforces ALLOWED_PRELOAD_AS on non-preload rels
  const hintHtml = renderResourceHintTags([
    { rel: 'prefetch', href: '/next', as: 'bogusdest' },
    { rel: 'prefetch', href: '/next-ok', as: 'document' },
  ]);
  assert.equal(hintHtml.includes('as="bogusdest"'), false);
  assert.equal(hintHtml.includes('as="document"'), true);

  // 4. createRenderScheduler() cancels exact matching timer on flush() and dispose() (incl. rAF id 0)
  const g = globalThis as {
    requestAnimationFrame?: (cb: () => void) => number;
    cancelAnimationFrame?: (id: number) => void;
  };
  const prevRaf = g.requestAnimationFrame;
  const prevCancel = g.cancelAnimationFrame;
  const cancelledIds: number[] = [];
  const callbacks: Array<() => void> = [];
  g.requestAnimationFrame = (cb) => {
    const id = callbacks.length;
    callbacks.push(cb);
    return id;
  };
  g.cancelAnimationFrame = (id) => {
    cancelledIds.push(id);
  };
  try {
    const sched = createRenderScheduler();
    let ran = 0;
    sched.schedule(() => {
      ran += 1;
    }, { priority: 'frame' });
    assert.equal(sched.flush('frame'), 1);
    assert.equal(ran, 1);
    assert.deepEqual(cancelledIds, [0]);

    sched.schedule(() => {
      ran += 1;
    }, { priority: 'frame' });
    sched.dispose();
    assert.deepEqual(cancelledIds, [0, 1]);
    callbacks.forEach((cb) => cb());
    assert.equal(ran, 1);
  } finally {
    if (prevRaf === undefined) delete g.requestAnimationFrame;
    else g.requestAnimationFrame = prevRaf;
    if (prevCancel === undefined) delete g.cancelAnimationFrame;
    else g.cancelAnimationFrame = prevCancel;
  }
});

test('Phase 164: createLiveReloadScript preserves non-v stylesheet query parameters (ADR-181)', () => {
  const script = createLiveReloadScript({ ssePath: '/__valdevra/hmr' });
  const match = /function refreshStyles\(rev\)\{([\s\S]*?)\n  \}/.exec(script);
  assert.ok(match, 'expected refreshStyles helper');
  const setCalls: string[] = [];
  const fakeLinks = [
    { getAttribute: () => '/app.css', setAttribute: (_k: string, v: string) => setCalls.push(v) },
    { getAttribute: () => '/app.css?v=1', setAttribute: (_k: string, v: string) => setCalls.push(v) },
    { getAttribute: () => '/fonts.css?family=Inter&v=1#top', setAttribute: (_k: string, v: string) => setCalls.push(v) },
    { getAttribute: () => '/app.css?v=1&v=2&dev=1', setAttribute: (_k: string, v: string) => setCalls.push(v) },
  ];
  const fn = new Function('document', 'rev', match[1]);
  fn({ querySelectorAll: () => fakeLinks }, 42);
  assert.deepEqual(setCalls, [
    '/app.css?v=42',
    '/app.css?v=42',
    '/fonts.css?family=Inter&v=42#top',
    '/app.css?dev=1&v=42',
  ]);
});

test('Phase 165: DataTable Infinity-safe numeric sorting & headless DOM listener guards (ADR-182)', async () => {
  const dom = createTestDom();
  type TestDomEl = Omit<DomElementLike, 'querySelectorAll'> & {
    querySelector: (selector: string) => TestDomEl | null;
    querySelectorAll: (selector: string) => TestDomEl[];
    dispatch: (type: string, event?: Record<string, unknown>) => void;
    getAttribute: (name: string) => string | null;
  };

  // 1. DataTable sorts equal Infinity / -Infinity values deterministically without NaN
  const sortState = signal<{ key: string; dir: 'asc' | 'desc' } | null>({ key: 'score', dir: 'asc' });
  const dtHost = dom.document.createElement('div') as unknown as TestDomEl;
  const dtMount = mountView(
    dtHost,
    h(DataTable<{ id: string; score: number }>, {
      ariaLabel: 'Extreme scores',
      sortState,
      keyFn: (r) => r.id,
      rows: [
        { id: 'posInfA', score: Infinity },
        { id: 'negInfA', score: -Infinity },
        { id: 'nan1', score: Number.NaN },
        { id: 'posInfB', score: Infinity },
        { id: 'mid', score: 10 },
        { id: 'negInfB', score: -Infinity },
      ],
      columns: [
        { key: 'id', header: 'ID', render: (r) => r.id },
        { key: 'score', header: 'Score', sortable: true, render: (r) => String(r.score) },
      ],
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const readOrder = () =>
    dtHost.querySelector('tbody')!.querySelectorAll('tr').map((tr) => tr.querySelectorAll('td')[0]?.textContent);
  assert.deepEqual(readOrder(), ['negInfA', 'negInfB', 'mid', 'posInfA', 'posInfB', 'nan1']);
  sortState.set({ key: 'score', dir: 'desc' });
  await nextTick();
  assert.deepEqual(readOrder(), ['posInfA', 'posInfB', 'mid', 'negInfA', 'negInfB', 'nan1']);
  dtMount.unmount();

  // 2. Dialog, DropdownMenu, Combobox, MultiSelect, and SplitPane safely handle minimal headless globals
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  (globalThis as any).document = { activeElement: null };
  (globalThis as any).window = {};
  try {
    const dlgHost = dom.document.createElement('div') as unknown as TestDomEl;
    const dlgMount = mountView(
      dlgHost,
      h(Dialog, {
        open: signal(true),
        title: 'Headless Dialog',
        ssrInline: true,
        children: 'Body',
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    dlgMount.unmount();

    const menuHost = dom.document.createElement('div') as unknown as TestDomEl;
    const menuMount = mountView(
      menuHost,
      h(DropdownMenu, {
        label: 'Actions',
        items: [{ id: 'a', label: 'Edit', onSelect: () => {} }],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    menuHost.querySelector('button')?.dispatch('click');
    await nextTick();
    menuMount.unmount();

    const cbHost = dom.document.createElement('div') as unknown as TestDomEl;
    const cbMount = mountView(
      cbHost,
      h(Combobox, {
        ariaLabel: 'Pick',
        options: [{ value: '1', label: 'One' }],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    cbMount.unmount();

    const msHost = dom.document.createElement('div') as unknown as TestDomEl;
    const msMount = mountView(
      msHost,
      h(MultiSelect, {
        label: 'Tags',
        options: [{ value: 'a', label: 'Alpha' }],
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    msMount.unmount();

    const spHost = dom.document.createElement('div') as unknown as TestDomEl;
    const spMount = mountView(
      spHost,
      h(SplitPane, {
        primary: 'Left',
        secondary: 'Right',
      }),
      { document: dom.document as unknown as DomDocumentAdapter }
    );
    const sep = spHost.querySelector('[role="separator"]');
    sep?.dispatch('pointerdown', { preventDefault: () => {} });
    spMount.unmount();
  } finally {
    if (prevDoc === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = prevDoc;
    if (prevWin === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWin;
  }
});

test('Phase 166: Backslash protocol-relative URL guards & root basePath asset manifest joining (ADR-184)', () => {
  // 1. seoA11y rejects /\evil.com in head tags, SEO audit, and canonical normalization
  const head = renderSeoHeadTags({
    title: 'Docs',
    canonical: '/\\evil.example/path',
    openGraph: { image: '/\\evil.example/og.png', url: '/\\evil.example/page' },
    twitter: { card: 'summary_large_image', image: '/\\evil.example/tw.png' },
    alternates: [{ hreflang: 'en', href: '/\\evil.example/alt' }],
  });
  assert.ok(!head.includes('evil.example'));

  const seoReport = auditSeoMetadata({
    title: 'Valid Page Title',
    description: 'A sufficiently long valid meta description for SEO verification.',
    canonical: '/\\evil.example/canon',
    openGraph: { image: '/\\evil.example/og.png', url: '/\\evil.example/url' },
    twitter: { card: 'summary', image: '/\\evil.example/tw.png' },
  });
  assert.equal(seoReport.passed, false);
  assert.ok(seoReport.issues.some((i) => i.code === 'SEO_INVALID_CANONICAL'));
  assert.ok(seoReport.issues.some((i) => i.code === 'SEO_INVALID_OG_IMAGE'));
  assert.ok(seoReport.issues.some((i) => i.code === 'SEO_INVALID_OG_URL'));
  assert.ok(seoReport.issues.some((i) => i.code === 'SEO_INVALID_TWITTER_IMAGE'));

  assert.equal(normalizeCanonicalUrl('/\\evil.example/x'), 'https://evil.example/x');

  // 2. styles rejects /\ and \ prefixes in renderFontFaceCss and renderResponsivePicture
  const fonts = renderFontFaceCss([
    {
      family: 'BadFont',
      sources: [
        { url: '/\\evil.example/f.woff2', format: 'woff2' },
        { url: '\\evil.example/f.woff2', format: 'woff2' },
        { url: 'https://cdn.example/ok.woff2', format: 'woff2' },
      ],
    },
  ]);
  assert.ok(!fonts.includes('evil.example'));
  assert.ok(fonts.includes('https://cdn.example/ok.woff2'));

  assert.throws(
    () => renderResponsivePicture({ src: '/\\evil.example/hero.png', alt: 'Hero', widths: [400] }),
    /disallowed scheme/i
  );
  assert.throws(
    () => renderResponsivePicture({ src: '\\evil.example/hero.png', alt: 'Hero', widths: [400] }),
    /disallowed scheme/i
  );

  // 3. buildAssetManifest and resolveAssetUrl with basePath: '/' never emit protocol-relative '//' paths
  const rootManifest = buildAssetManifest([{ path: 'app.css', content: 'body{}' }], { basePath: '/' });
  assert.ok(rootManifest.entries['app.css'].hashedPath.startsWith('/app.'));
  assert.ok(!rootManifest.entries['app.css'].hashedPath.startsWith('//'));
  assert.equal(resolveAssetUrl(rootManifest, 'app.css'), rootManifest.entries['app.css'].hashedPath);
  assert.equal(resolveAssetUrl(rootManifest, 'missing.js'), '/missing.js');
});

test('Phase 167: view srcset/imagesrcset & backslash URL guards and sanitizeSrcset data:image preservation (ADR-185)', async () => {
  // 1. SSR blocks /\ and leading \ URLs, unsafe srcset/imagesrcset candidates, and SVG data URIs outside src
  const { html: ssrHtml } = renderViewToString(
    h(
      'div',
      null,
      h('a', { href: '/\\evil.example/path' }, 'bad-href'),
      h('img', { src: '\\evil.example/a.png', alt: 'bad-src' }),
      h('img', { srcset: 'https://cdn.example/a.png 1x, javascript:alert(1) 2x', alt: 'bad-js-srcset' }),
      h('img', { srcset: 'data:image/svg+xml,<svg/> 1x', alt: 'bad-svg-srcset' }),
      h('link', { rel: 'preload', as: 'image', imagesrcset: '/\\evil.example/a.webp 1x' }),
      h('img', {
        srcset: 'data:image/png;base64,iVBORw0KGgo= 1x, https://cdn.example/b.png 2x',
        alt: 'ok-data-srcset',
      }),
      h('img', { src: 'data:image/svg+xml;base64,PHN2Zz4=', alt: 'ok-svg-src' }),
      h('img', { src: '//cdn.example/ok.png', alt: 'ok-proto-rel' })
    )
  );
  assert.ok(!ssrHtml.includes('evil.example'));
  assert.ok(!ssrHtml.includes('javascript:alert'));
  assert.ok(!ssrHtml.includes('data:image/svg+xml,<svg'));
  assert.ok(ssrHtml.includes('srcset="data:image/png;base64,iVBORw0KGgo= 1x, https://cdn.example/b.png 2x"'));
  assert.ok(ssrHtml.includes('src="data:image/svg+xml;base64,PHN2Zz4="'));
  assert.ok(ssrHtml.includes('src="//cdn.example/ok.png"'));

  // 2. DOM mount and reactive attribute updates remove unsafe href / srcset / imagesrcset dynamically
  const { createTestDom } = await import('./testing.ts');
  const dom = createTestDom();
  const host = dom.document.createElement('div');
  const hrefSig = signal('https://example.com/ok');
  const srcsetSig = signal('data:image/png;base64,iVBORw0KGgo= 1x, https://cdn.example/b.png 2x');
  const imgSrcSetSig = signal('https://cdn.example/a.webp 1x');
  const mounted = mountView(
    host,
    h(
      'div',
      null,
      h('a', { href: () => hrefSig.get() }, 'link'),
      h('img', { srcset: () => srcsetSig.get(), alt: 'img' }),
      h('link', { rel: 'preload', as: 'image', imagesrcset: () => imgSrcSetSig.get() })
    ),
    { document: dom.document }
  );
  const root = host.children?.[0] as unknown as {
    children: Array<{ getAttribute: (n: string) => string | null }>;
  };
  const [aEl, imgEl, linkEl] = root.children;
  assert.equal(aEl.getAttribute('href'), 'https://example.com/ok');
  assert.equal(
    imgEl.getAttribute('srcset'),
    'data:image/png;base64,iVBORw0KGgo= 1x, https://cdn.example/b.png 2x'
  );
  assert.equal(linkEl.getAttribute('imagesrcset'), 'https://cdn.example/a.webp 1x');

  hrefSig.set('/\\evil.example/bounce');
  srcsetSig.set('https://cdn.example/a.png 1x, data:image/svg+xml,<svg/> 2x');
  imgSrcSetSig.set('\\evil.example/a.webp 1x');
  assert.equal(aEl.getAttribute('href'), null);
  assert.equal(imgEl.getAttribute('srcset'), null);
  assert.equal(linkEl.getAttribute('imagesrcset'), null);
  mounted.unmount();

  // 3. sanitizeHtmlSubset preserves comma-bearing data:image/png;base64,... srcset candidates when allowDataImages: true
  const sanitized = sanitizeHtmlSubset(
    '<img srcset="data:image/png;base64,iVBORw0KGgo= 1x, javascript:alert(1) 2x, data:image/svg+xml,<svg/> 3x, vbscript:msgbox(1) 4x, https://cdn.example/b.png 5x" alt="pic">',
    { allowDataImages: true }
  );
  assert.ok(sanitized.includes('data:image/png;base64,iVBORw0KGgo= 1x'));
  assert.ok(sanitized.includes('https://cdn.example/b.png 5x'));
  assert.ok(!sanitized.includes('javascript:'));
  assert.ok(!sanitized.includes('vbscript:'));
  assert.ok(!sanitized.includes('svg+xml'));
});

test('Phase 168: renderResponsivePicture enum allowlists and buildAssetManifest basePath trim guard (ADR-186)', () => {
  // 1. renderResponsivePicture drops unsafe/invalid loading, decoding, and fetchPriority values
  const unsafePic = renderResponsivePicture({
    src: 'https://cdn.example/hero.png',
    alt: 'Hero',
    widths: [400],
    loading: 'lazy" onload="alert(1)' as 'lazy',
    decoding: 'async" data-x="1' as 'async',
    fetchPriority: 'high" onmouseover="alert(1)' as 'high',
  });
  assert.ok(!unsafePic.includes('onload='));
  assert.ok(!unsafePic.includes('data-x='));
  assert.ok(!unsafePic.includes('onmouseover='));
  assert.ok(!unsafePic.includes('loading='));
  assert.ok(!unsafePic.includes('decoding='));
  assert.ok(!unsafePic.includes('fetchpriority='));

  const validPic = renderResponsivePicture({
    src: 'https://cdn.example/hero.png',
    alt: 'Hero',
    widths: [400],
    loading: 'lazy',
    decoding: 'async',
    fetchPriority: 'high',
  });
  assert.ok(validPic.includes('loading="lazy"'));
  assert.ok(validPic.includes('decoding="async"'));
  assert.ok(validPic.includes('fetchpriority="high"'));

  // 2. buildAssetManifest trims basePath before rejecting protocol-relative // or normalizing paths
  assert.throws(
    () => buildAssetManifest([{ path: 'app.css', content: 'body{}' }], { basePath: '  //evil.example' }),
    /Invalid asset basePath/
  );
  assert.throws(
    () => buildAssetManifest([{ path: 'app.css', content: 'body{}' }], { basePath: '\t/\\evil.example' }),
    /Invalid asset basePath/
  );
  const trimmedManifest = buildAssetManifest([{ path: 'app.css', content: 'body{}' }], {
    basePath: '  /static/  ',
  });
  assert.equal(trimmedManifest.basePath, '/static');
  assert.ok(trimmedManifest.entries['app.css'].hashedPath.startsWith('/static/app.'));
});

test('Phase 170: sanitizeHtmlSubset HTML5 comment terminators and renderValdevraPage blank lang parity (ADR-188)', () => {
  // 1. HTML5 abrupt/bang comment terminators cannot bypass sanitization with preserveComments true or false
  for (const preserveComments of [false, true]) {
    const abruptImg = sanitizeHtmlSubset('<!--><img src="x" onerror="alert(1)">-->', {
      preserveComments,
    });
    assert.ok(!abruptImg.includes('onerror'), `preserveComments=${preserveComments}: ${abruptImg}`);
    assert.ok(!abruptImg.includes('<!-->'), `preserveComments=${preserveComments}: ${abruptImg}`);

    const abrupt3 = sanitizeHtmlSubset('<!---><script>bad()</script>-->', {
      preserveComments,
    });
    assert.ok(!abrupt3.includes('<script'), `preserveComments=${preserveComments}: ${abrupt3}`);
    assert.ok(!abrupt3.includes('bad()'), `preserveComments=${preserveComments}: ${abrupt3}`);
    assert.ok(!abrupt3.includes('<!--->'), `preserveComments=${preserveComments}: ${abrupt3}`);

    const bangClose = sanitizeHtmlSubset('<!-- x --!><script>bad()</script>-->', {
      preserveComments,
    });
    assert.ok(!bangClose.includes('<script'), `preserveComments=${preserveComments}: ${bangClose}`);
    assert.ok(!bangClose.includes('bad()'), `preserveComments=${preserveComments}: ${bangClose}`);
    assert.ok(!bangClose.includes('--!>'), `preserveComments=${preserveComments}: ${bangClose}`);

    const multiDash = sanitizeHtmlSubset('<!--a---->', { preserveComments });
    assert.ok(!multiDash.includes('---->'), `preserveComments=${preserveComments}: ${multiDash}`);
    if (preserveComments) {
      assert.equal(multiDash, '<!--a-->');
    } else {
      assert.equal(multiDash, '');
    }
  }

  // Legitimate comments survive safely when preserveComments is enabled
  assert.equal(sanitizeHtmlSubset('<!-- ok --><p>hi</p>', { preserveComments: true }), '<!-- ok --><p>hi</p>');
  const dashLead = sanitizeHtmlSubset('<!---bar--><p>hi</p>', { preserveComments: true });
  assert.equal(dashLead, '<!---bar--><p>hi</p>');
  assert.equal(sanitizeHtmlSubset('<!-- ok --><p>hi</p>', { preserveComments: false }), '<p>hi</p>');

  // 2. renderValdevraPage trims blank/whitespace lang to 'en' (parity with ssr.ts and streaming.ts)
  const wsLangPage = renderValdevraPage({
    title: 'Blank Lang',
    lang: '   ',
    body: h('p', null, 'hello'),
  });
  assert.ok(wsLangPage.includes('<html lang="en">'));

  const emptyLangPage = renderValdevraPage({
    title: 'Empty Lang',
    lang: '',
    body: h('p', null, 'hello'),
  });
  assert.ok(emptyLangPage.includes('<html lang="en">'));

  const customLangPage = renderValdevraPage({
    title: 'French',
    lang: '  fr  ',
    body: h('p', null, 'bonjour'),
  });
  assert.ok(customLangPage.includes('<html lang="fr">'));
});

test('Phase 171: view.ts HTML5 template-close scanner and viewInterop.ts observedAttributes/hint URL guards (ADR-189)', async () => {
  const collectStream = async (view: unknown): Promise<string> => {
    const stream = renderViewToStream(view as Parameters<typeof renderViewToStream>[0]);
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let out = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }
    return out + decoder.decode();
  };

  const streamPayload = async (rawHtml: string): Promise<string> => {
    const Lazy = lazyComponent(
      () => Promise.resolve(defineComponent(() => h('div', { trustedHtml: rawHtml }), { name: 'RawPayload' })),
      { name: 'LazyRawPayload' }
    );
    return collectStream(
      h(Suspense, {
        fallback: h('span', null, 'loading'),
        children: h(Lazy, null),
      })
    );
  };

  const getChunkInner = (full: string): string => {
    const m = full.match(/<template id="vwf-t-[^"]+">([\s\S]*?)<\/template><script/);
    assert.ok(m, `Expected deferred template chunk in: ${full}`);
    return m[1];
  };

  // 1. Unmatched </template> is neutralized; balanced <template> and custom elements survive
  assert.ok(
    getChunkInner(await streamPayload('<p>a</p></template><p>b</p>')).includes('&lt;/template>')
  );
  const balanced = getChunkInner(await streamPayload('<template><p>ok</p></template>'));
  assert.ok(balanced.includes('<template><p>ok</p></template>'));
  assert.ok(!balanced.includes('&lt;/template>'));

  const customEl = getChunkInner(await streamPayload('<template-card>hi</template-card>'));
  assert.ok(customEl.includes('<template-card>hi</template-card>'));
  assert.ok(!customEl.includes('&lt;/template-card>'));

  // 2. HTML comments (standard, abrupt, bang), quoted attributes, CDATA cannot spoof open <template>
  const trickOpeners = [
    '<!-- <template> -->x</template>',
    '<!-->x--></template>',
    '<!--->x--></template>',
    '<!-- c --!>x</template>',
    '<div data-x="<template>">ok</div></template>',
    '<![CDATA[<template>]]>x</template>',
  ];
  for (const snippet of trickOpeners) {
    const inner = getChunkInner(await streamPayload(snippet));
    assert.ok(inner.endsWith('&lt;/template></div>'), `Expected trailing </template> neutralized for: ${snippet} -> ${inner}`);
  }

  // 3. Raw-text / RCData elements cannot spoof open <template> before a trailing </template>
  for (const rawTag of ['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes', 'iframe']) {
    const snippet = `<${rawTag}><template></${rawTag}></template>`;
    const inner = getChunkInner(await streamPayload(snippet));
    assert.ok(inner.endsWith('&lt;/template></div>'), `Expected trailing </template> neutralized after <${rawTag}>: ${inner}`);
  }

  // 4. defineCustomElement().elementClass.observedAttributes returns a defensive copy
  const defined = new Map<string, CustomElementConstructor>();
  class MockCeHost {
    attachShadow() { return { appendChild() {}, childNodes: [], textContent: '' }; }
  }
  const CardComp = defineComponent<{ label?: string }>((props) => h('span', null, props.label ?? ''), {
    name: 'Adr189Card',
  });
  const reg = defineCustomElement('vwf-adr189-card', CardComp, {
    observedAttributes: ['label', 'tone'],
    registry: {
      get: (n: string) => defined.get(n),
      define: (n: string, ctor: CustomElementConstructor) => { defined.set(n, ctor); },
    },
    baseClass: MockCeHost as unknown as new (...args: any[]) => HTMLElement,
  });
  const Ctor = reg.elementClass as unknown as { observedAttributes: string[] };
  assert.ok(Ctor);
  const attrs1 = Ctor.observedAttributes;
  attrs1.push('mutated');
  assert.deepEqual(Ctor.observedAttributes, ['label', 'tone']);

  // 5. dedupeRenderResources / renderResourceHintTags reject malformed http:/https:/\ schemes
  const hints = dedupeRenderResources([
    { rel: 'preload', href: 'http:evil.example/a.css', as: 'style' },
    { rel: 'preload', href: 'https:/\\evil.example/b.js', as: 'script' },
    { rel: 'preload', href: 'https://cdn.example/ok.css', as: 'style' },
    { rel: 'preload', href: '/app.js', as: 'script' },
  ]);
  const renderedHints = renderResourceHintTags(hints);
  assert.ok(!renderedHints.includes('evil.example'));
  assert.ok(renderedHints.includes('https://cdn.example/ok.css'));
  assert.ok(renderedHints.includes('/app.js'));
});

test('Phase 172: security.ts and seoA11y.ts require explicit http:// or https:// authority delimiters (ADR-190)', () => {
  // 1. validateOutboundUrl rejects malformed http:/https: without // while preserving PROTOCOL_FORBIDDEN for non-http(s)
  const badHttp = validateOutboundUrl('http:evil.example/api', { allowHttp: true });
  assert.equal(badHttp.ok, false);
  assert.equal(badHttp.code, 'INVALID_URL');
  const badHttps = validateOutboundUrl('https:evil.example/api');
  assert.equal(badHttps.ok, false);
  assert.equal(badHttps.code, 'INVALID_URL');
  const badSlash = validateOutboundUrl('https:/evil.example/api');
  assert.equal(badSlash.ok, false);
  assert.equal(badSlash.code, 'INVALID_URL');
  const badProto = validateOutboundUrl('ftp://example.com/file');
  assert.equal(badProto.ok, false);
  assert.equal(badProto.code, 'PROTOCOL_BLOCKED');
  assert.equal(validateOutboundUrl('https://api.example.com/v1').ok, true);

  // 2. sanitizeUrl blocks http:host, https:/host, and embedded control/tab obfuscation
  assert.equal(sanitizeUrl('http:evil.example/path'), '#blocked');
  assert.equal(sanitizeUrl('https:/evil.example/path'), '#blocked');
  assert.equal(sanitizeUrl('https:\t//evil.example/path'), '#blocked');
  assert.equal(sanitizeUrl('https://ok.example/path'), 'https://ok.example/path');
  assert.equal(sanitizeUrl('/safe/path'), '/safe/path');

  // 3. auditSeoMetadata flags malformed http:/https: URLs lacking //
  const report = auditSeoMetadata({
    title: 'Valid Page Title For Testing',
    description: 'A valid and descriptive meta description long enough to satisfy SEO audit requirements.',
    canonical: 'https:evil.example/page',
    openGraph: { image: 'http:evil.example/og.png' },
    twitter: { image: 'https:/evil.example/tw.png' },
  });
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('SEO_INVALID_CANONICAL'), `Expected SEO_INVALID_CANONICAL in ${[...codes]}`);
  assert.ok(codes.has('SEO_INVALID_OG_IMAGE'), `Expected SEO_INVALID_OG_IMAGE in ${[...codes]}`);
  assert.ok(codes.has('SEO_INVALID_TWITTER_IMAGE'), `Expected SEO_INVALID_TWITTER_IMAGE in ${[...codes]}`);
});

test('Phase 173: router, Avatar, and action CSRF guards require explicit http(s):// authority delimiters (ADR-191)', async () => {
  // 1. isSafeRedirectTarget rejects http:/https: without // even when allowExternal or allowedOrigins matches
  assert.equal(isSafeRedirectTarget('http:evil.example/cb', { allowExternal: true }), false);
  assert.equal(isSafeRedirectTarget('https:evil.example/cb', { allowExternal: true }), false);
  assert.equal(
    isSafeRedirectTarget('https:trusted.valdevra.dev/ok', {
      allowedOrigins: ['https://trusted.valdevra.dev'],
    }),
    false
  );
  assert.equal(
    isSafeRedirectTarget('HTTPS://trusted.valdevra.dev/ok', {
      allowedOrigins: ['https://trusted.valdevra.dev'],
    }),
    true
  );

  // 2. Avatar sanitizeAvatarSrc rejects http:/https: without // and falls back to initials
  for (const bad of ['http:evil.example/a.png', 'https:evil.example/a.png']) {
    const html = renderViewToString(h(Avatar, { name: 'Grace Hopper', src: bad })).html;
    assert.equal(html.includes('<img'), false, `Avatar must reject ${bad}`);
    assert.ok(html.includes('GH'));
  }
  const okAvatar = renderViewToString(
    h(Avatar, { name: 'Grace Hopper', src: 'HTTPS://cdn.example/a.png' })
  ).html;
  assert.ok(okAvatar.includes('<img'));

  // 3. data.ts createActionHandler rejects malformed Origin/Referer lacking //
  const { createActionRegistry } = await import('../../../src/valdevra/data.ts');
  const reg = createActionRegistry({
    actions: [
      defineAction({
        id: 'ping191',
        handler: async () => ({ pong: true }),
      }),
    ],
  });
  const dataHandler = createActionHandler(reg, { requireCsrf: true });
  for (const [hdrName, hdrVal] of [
    ['origin', 'https:app.valdevra.test'],
    ['referer', 'https:app.valdevra.test/form'],
  ] as const) {
    const res = await dataHandler(
      new Request('https://app.valdevra.test/_valdevra/actions/ping191', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', [hdrName]: hdrVal },
        body: JSON.stringify({}),
      })
    );
    const body = (await res.json()) as { ok: boolean; status: number };
    assert.equal(body.ok, false);
    assert.equal(body.status, 403, `Expected 403 for malformed ${hdrName}: ${hdrVal}`);
  }

  // 4. router.ts createRouteRequestHandler rejects malformed CSRF Origin/Referer lacking //
  const { createRouter, defineRoute, createRouteRequestHandler } = await import(
    '../../../src/valdevra/router.ts'
  );
  const r = createRouter([
    defineRoute({
      path: '/form',
      action: async () => ({ ok: true }),
    }),
  ]);
  const routeHandler = createRouteRequestHandler(r, { csrfProtect: true });
  for (const [hdrName, hdrVal] of [
    ['origin', 'https:app.valdevra.test'],
    ['referer', 'https:app.valdevra.test/form'],
  ] as const) {
    const res = await routeHandler(
      new Request('https://app.valdevra.test/form', {
        method: 'POST',
        headers: {
          host: 'app.valdevra.test',
          'content-type': 'application/json',
          accept: 'application/json',
          [hdrName]: hdrVal,
        },
        body: JSON.stringify({}),
      })
    );
    assert.equal(res.status, 403, `Expected 403 for malformed route ${hdrName}: ${hdrVal}`);
  }
});

test('Phase 174: view.ts and viewInterop.ts reject missing-// http(s): and bare data:image/svg URLs (ADR-192)', () => {
  // 1. view.ts isSafeAttrUrl rejects http:/https: without // and bare data:image/svg on non-src attrs
  const badHref = renderViewToString(h('a', { href: 'http:evil.example/a' }, 'bad')).html;
  assert.equal(badHref.includes('evil.example'), false);
  const badHrefHttps = renderViewToString(h('a', { href: 'https:evil.example/b' }, 'bad')).html;
  assert.equal(badHrefHttps.includes('evil.example'), false);
  const badSvgHref = renderViewToString(h('a', { href: 'data:image/svg,<svg/>' }, 'bad')).html;
  assert.equal(badSvgHref.includes('data:image/svg'), false);
  const badSvgSrcSet = renderViewToString(h('img', { srcset: 'data:image/svg,<svg/> 1x', alt: 'x' })).html;
  assert.equal(badSvgSrcSet.includes('data:image/svg'), false);
  const okHref = renderViewToString(h('a', { href: 'https://valdevra.dev/docs' }, 'ok')).html;
  assert.ok(okHref.includes('https://valdevra.dev/docs'));
  const okSvgImgSrc = renderViewToString(h('img', { src: 'data:image/svg+xml,<svg/>', alt: 'icon' })).html;
  assert.ok(okSvgImgSrc.includes('data:image/svg+xml'));

  // 2. viewInterop.ts dedupeRenderResources rejects bare data:image/svg preload hints
  const hints = dedupeRenderResources([
    { rel: 'preload', as: 'image', href: 'data:image/svg,<svg/>' },
    { rel: 'preload', as: 'image', href: 'data:image/png;base64,iVBORw0KGgo=' },
  ]);
  assert.equal(hints.length, 1);
  assert.equal(hints[0].href, 'data:image/png;base64,iVBORw0KGgo=');
});

test('Phase 175: styles, seoA11y, validator, and SafeWire reject missing-// http(s): and bare SVG data URLs (ADR-193)', async () => {
  // 1. styles.ts isSafeAssetScheme + renderResponsivePicture reject missing-// http(s): and bare data:image/svg
  for (const badSrc of [
    'http:evil.example/hero.png',
    'https:evil.example/hero.png',
    'data:image/svg,<svg/>',
    'data:image/svg+xml,<svg/>',
  ]) {
    assert.throws(
      () => renderResponsivePicture({ src: badSrc, alt: 'bad', widths: [400] }),
      /Unsafe image URL/i
    );
  }
  const okPic = renderResponsivePicture({
    src: 'HTTPS://cdn.example/hero.png',
    alt: 'hero',
    widths: [400],
  });
  assert.ok(okPic.includes('HTTPS://cdn.example/hero.png'));

  // 2. seoA11y.ts normalizeCanonicalUrl rejects missing-// http(s):
  assert.throws(() => normalizeCanonicalUrl('https:valdevra.dev/docs'), TypeError);
  assert.throws(() => normalizeCanonicalUrl('http:valdevra.dev/docs'), TypeError);
  assert.equal(normalizeCanonicalUrl('https://valdevra.dev/docs#sec'), 'https://valdevra.dev/docs');

  // 3. validator.ts v.string().url() rejects missing-// http(s): while allowing other schemes
  const urlSchema = v.string().url();
  assert.equal(urlSchema.safeParse('http:evil.example/a').success, false);
  assert.equal(urlSchema.safeParse('https:evil.example/b').success, false);
  assert.equal(urlSchema.safeParse('https://valdevra.dev/docs').success, true);
  assert.equal(urlSchema.safeParse('mailto:team@valdevra.dev').success, true);

  // 4. data.ts deserializeWireData rejects missing-// http(s): in $URL frames
  const { deserializeWireData, serializeWireData } = await import('../../../src/valdevra/data.ts');
  assert.throws(
    () => deserializeWireData(JSON.stringify({ $vwf: 1, root: 0, pool: [['$URL', 'https:evil.example/a']] })),
    /Invalid wire URL value/i
  );
  const decoded = deserializeWireData<URL>(serializeWireData(new URL('https://valdevra.dev/docs')));
  assert.equal(decoded.href, 'https://valdevra.dev/docs');

  // 5. router.ts bindBrowserRouter ignores clicks on missing-// http(s): and backslash hrefs
  const { createRouter, defineRoute, bindBrowserRouter } = await import('../../../src/valdevra/router.ts');
  const navRouter = createRouter([defineRoute({ path: '/about', loader: () => 'about' })]);
  let clickHandler: ((e: unknown) => void) | null = null;
  const fakeWin = {
    location: { origin: 'https://app.valdevra.test', pathname: '/', search: '', hash: '' },
    history: {
      length: 1,
      state: null,
      pushState() {},
      replaceState() {},
    },
    document: {
      addEventListener(type: string, fn: (e: unknown) => void) {
        if (type === 'click') clickHandler = fn;
      },
      removeEventListener() {},
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const binding = bindBrowserRouter(navRouter, {
    window: fakeWin as unknown as NonNullable<Parameters<typeof bindBrowserRouter>[1]>['window'],
  });
  try {
    assert.ok(clickHandler);
    for (const href of ['https:app.valdevra.test/about', 'http:app.valdevra.test/about', '\\evil.example/about']) {
      let prevented = false;
      (clickHandler as (e: unknown) => void)({
        button: 0,
        defaultPrevented: false,
        target: {
          closest: () => ({
            tagName: 'A',
            getAttribute: (name: string) => (name === 'href' ? href : null),
            hasAttribute: () => false,
          }),
        },
        preventDefault() {
          prevented = true;
        },
      });
      assert.equal(prevented, false, `Router must not intercept malformed href: ${href}`);
    }
  } finally {
    binding.unbind();
  }
});

test('Phase 178: createActionHandler rejects whitespace-only x-requested-with CSRF fallback (ADR-196)', async () => {
  const registry = createActionRegistry({
    actions: [
      defineAction({
        id: 'items.ping',
        handler: () => ({ $$typeof: 'valdevra.action.outcome' as const, ok: true, status: 200, data: { pong: true } }),
      }),
    ],
  });
  const handler = createActionHandler(registry);
  const blankRes = await handler(
    new Request('https://app.valdevra.test/_valdevra/actions', {
      method: 'POST',
      headers: {
        'x-valdevra-action': 'items.ping',
        'x-requested-with': '   ',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(blankRes.status, 403);

  const okRes = await handler(
    new Request('https://app.valdevra.test/_valdevra/actions', {
      method: 'POST',
      headers: {
        'x-valdevra-action': 'items.ping',
        'x-requested-with': 'ValdevraActionClient',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(okRes.status, 200);
});

test('Phase 181: router and data action handlers reject JSON nesting depth > 32 (ADR-199)', async () => {
  const deepJson = `${'{"a":'.repeat(36)}1${'}'.repeat(36)}`;

  const deepRouter = createRouter([
    {
      path: '/deep',
      action: async () => ({ ok: true }),
    },
  ]);
  const routeHandler = createRouteRequestHandler(deepRouter, { trustProxy: false });
  const routeRes = await routeHandler(
    new Request('https://app.valdevra.test/deep', {
      method: 'POST',
      headers: {
        host: 'app.valdevra.test',
        origin: 'https://app.valdevra.test',
        'content-type': 'application/json',
      },
      body: deepJson,
    })
  );
  assert.equal(routeRes.status, 400);

  const registry = createActionRegistry({
    actions: [
      defineAction({
        id: 'items.deep',
        handler: () => ({ $$typeof: 'valdevra.action.outcome' as const, ok: true, status: 200, data: true }),
      }),
    ],
  });
  const actionHandler = createActionHandler(registry);
  const actionRes = await actionHandler(
    new Request('https://app.valdevra.test/_valdevra/actions', {
      method: 'POST',
      headers: {
        'x-valdevra-action': 'items.deep',
        'x-requested-with': 'ValdevraActionClient',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: deepJson,
    })
  );
  assert.equal(actionRes.status, 400);
});

test('Phase 182: hydrateIslands deep/depth sanitization, lazyComponent retry cancel/reset guard, stream timeout onError & custom element reconnect sync (ADR-200)', async () => {
  // 1. hydrateIslands recursively strips nested unsafe keys and fails closed past depth 32
  const receivedProps: Array<Record<string, unknown>> = [];
  const IslandTarget = defineComponent<Record<string, unknown>>((props) => {
    receivedProps.push(props);
    return h('span', null, String((props.nested as { label?: string } | undefined)?.label ?? 'empty'));
  }, { name: 'IslandTarget', island: true });

  const nestedUnsafeJson = '{"nested":{"label":"ok","__proto__":{"pollutedNested":1},"constructor":{"x":2}}}';
  const deepUnsafeJson = `${'{"a":'.repeat(36)}1${'}'.repeat(36)}`;
  const dom = createMockDom();
  const makeIslandNode = (propsJson: string) => {
    const el = dom.adapter.createElement('div');
    el.setAttribute('data-vwf-island', 'IslandTarget');
    el.setAttribute('data-vwf-props', propsJson);
    return el;
  };
  const root = dom.adapter.createElement('section');
  const elNested = makeIslandNode(nestedUnsafeJson);
  const elDeep = makeIslandNode(deepUnsafeJson);
  root.appendChild(elNested);
  root.appendChild(elDeep);
  (root as unknown as { querySelectorAll: (s: string) => unknown[] }).querySelectorAll = () => [elNested, elDeep];

  const handles = hydrateIslands(root, { IslandTarget }, { document: dom.adapter, mode: 'remount' });
  assert.equal(handles.length, 2);
  const nested = receivedProps[0].nested as Record<string, unknown>;
  assert.equal(nested.label, 'ok');
  assert.equal(Object.prototype.hasOwnProperty.call(nested, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(nested, 'constructor'), false);
  assert.equal(({} as { pollutedNested?: number }).pollutedNested, undefined);
  assert.deepEqual(Object.keys(receivedProps[1]), []);
  for (const hd of handles) hd.unmount();

  // 2. lazyComponent.reset() cancels pending retryDelay timer immediately and guards preload()
  let tries = 0;
  const CancelLazy = lazyComponent(
    async () => {
      tries += 1;
      throw new Error(`fail-${tries}`);
    },
    { name: 'CancelLazy', retries: 3, retryDelayMs: 60_000 }
  );
  const startMs = Date.now();
  const pendingPreload = CancelLazy.preload();
  await new Promise((r) => setTimeout(r, 10));
  CancelLazy.reset();
  await assert.rejects(
    () => pendingPreload,
    (err: unknown) => err instanceof ValdevraViewError && err.code === 'LAZY_COMPONENT_RESET'
  );
  assert.ok(Date.now() - startMs < 2000, 'reset() must cancel long retryDelay timer immediately');

  // 3. renderViewToStream notifies onError when a Suspense boundary hits timeoutMs
  const streamErrors: Error[] = [];
  const ForeverLazy = lazyComponent(() => new Promise<never>(() => {}), { name: 'ForeverLazy' });
  const stream = renderViewToStream(
    h(Suspense, { fallback: h('span', null, 'loading'), children: h(ForeverLazy, null) }),
    { timeoutMs: 15, onError: (err) => streamErrors.push(err) }
  );
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let html = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    html += dec.decode(value, { stream: true });
  }
  assert.ok(html.includes('data-vwf-stream-timeout="true"'));
  assert.equal(streamErrors.length, 1);
  assert.equal((streamErrors[0] as ValdevraViewError).code, 'STREAM_TIMEOUT');

  // 4. defineCustomElement re-syncs observed attributes mutated while disconnected
  const regMap = new Map<string, CustomElementConstructor>();
  const parseCalls: Array<string | null> = [];
  class MockEl {
    attrs = new Map<string, string>();
    childNodes: unknown[] = [];
    textContent: string | null = '';
    getAttribute(name: string) { return this.attrs.get(name) ?? null; }
    setAttribute(name: string, val: string) { this.attrs.set(name, val); }
    removeAttribute(name: string) { this.attrs.delete(name); }
    appendChild(node: unknown) { this.childNodes.push(node); return node; }
    removeChild(node: unknown) {
      const idx = this.childNodes.indexOf(node);
      if (idx >= 0) this.childNodes.splice(idx, 1);
    }
    addEventListener() {}
    removeEventListener() {}
  }
  const ceReg = defineCustomElement(
    'vwf-phase182-reconnect',
    (props: { label?: string }) => h('span', null, String(props.label ?? '')),
    {
      observedAttributes: ['label'],
      shadow: false,
      document: dom.adapter,
      registry: { get: (n) => regMap.get(n), define: (n, c) => { regMap.set(n, c); } },
      baseClass: MockEl as unknown as new (...args: unknown[]) => HTMLElement,
      parseAttribute: (_name, val) => {
        parseCalls.push(val);
        return val ?? '';
      },
    }
  );
  const el = new (ceReg.elementClass as unknown as new () => MockEl & {
    connectedCallback(): void;
    disconnectedCallback(): void;
  })();
  el.attrs.set('label', 'first');
  el.connectedCallback();
  assert.deepEqual(parseCalls, ['first']);
  el.disconnectedCallback();
  // Mutate attribute directly without attributeChangedCallback, then reconnect
  el.attrs.set('label', 'second');
  el.connectedCallback();
  assert.deepEqual(parseCalls, ['first', 'second']);
  // Reconnecting again with unchanged attribute does not re-parse
  el.disconnectedCallback();
  el.connectedCallback();
  assert.deepEqual(parseCalls, ['first', 'second']);
  el.disconnectedCallback();
});

test('Phase 183: Tooltip cancels pending delayMs reveal timer on Escape in headless DOM (ADR-201)', async () => {
  const dom = createTestDom();
  type DispatchableEl = DomElementLike & {
    querySelector(sel: string): DispatchableEl | null;
    dispatch(event: string, init?: { key?: string }): void;
  };
  const host = dom.document.createElement('div') as unknown as DispatchableEl;
  const handle = mountView(
    host,
    h(
      Tooltip,
      { content: 'Delayed tip', delayMs: 40, idPrefix: 'tip183' },
      h('button', { type: 'button' }, 'Hover me')
    ),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  const tipWrap = host.querySelector('span')!;
  tipWrap.dispatch('focusin');
  // Press Escape without stopPropagation while reveal timer is still pending
  tipWrap.dispatch('keydown', { key: 'Escape' });
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(host.textContent?.includes('Delayed tip'), false);
  handle.unmount();
});

test('Phase 184: compiler <vwf-template> quoted "true" attrs, string/template braces, and MultiSelect options guard (ADR-202)', () => {
  const compiled = compileValdevraSource({
    file: 'tpl184.ts',
    target: 'client',
    hoistStatic: false,
    source: `export function Tpl() { return <vwf-template><div value="true" disabled title={label ?? '}'} onClick={() => emit(\`ok-\${a ? '}' : '{'}\`)}>{val ?? 'fallback }'}</div></vwf-template>; }`,
  });
  assert.ok(compiled.code.includes('value: "true"'), `expected string "true" value, got: ${compiled.code}`);
  assert.ok(compiled.code.includes('disabled: true'), `expected boolean shorthand disabled: true, got: ${compiled.code}`);
  assert.ok(compiled.code.includes(`title: () => (label ?? '}')`), `expected balanced title expr, got: ${compiled.code}`);
  assert.ok(
    compiled.code.includes(`onClick: () => emit(\`ok-\${a ? '}' : '{'}\`)`),
    `expected balanced template-literal onClick expr, got: ${compiled.code}`
  );
  assert.ok(
    compiled.code.includes(`() => (val ?? 'fallback }')`),
    `expected balanced child expr with closing brace in string, got: ${compiled.code}`
  );

  const dom = createTestDom();
  type DispatchableEl = DomElementLike & {
    querySelector(sel: string): DispatchableEl | null;
    dispatch(event: string): void;
  };
  const host = dom.document.createElement('div') as unknown as DispatchableEl;
  const handle = mountView(
    host,
    h(MultiSelect, {
      label: 'Tags',
      options: null as unknown as ReadonlyArray<{ value: string; label: string }>,
      defaultSelected: ['alpha'],
    }),
    { document: dom.document as unknown as DomDocumentAdapter }
  );
  assert.ok(host.textContent?.includes('alpha'));
  const trigger = host.querySelector('button')!;
  trigger.dispatch('click');
  assert.equal(trigger.getAttribute?.('aria-expanded'), 'true');
  handle.unmount();
});

test('Phase 185: seoA11y numeric aria-hidden tabindex, i18n malformed q-values, CSS Module quoted semicolons & token empty slug (ADR-203)', () => {
  // 1. seoA11y: positive and padded tabindex inside aria-hidden are flagged; padded negative tabindex is excluded
  const report = auditAccessibilityHtml(
    `<html lang="en"><body><main><h1>Title</h1><div aria-hidden="true"><div tabindex="2">a</div><div tabindex=" 0 ">b</div><button tabindex=" -1 ">c</button></div></main></body></html>`
  );
  const focusableIssues = report.issues.filter((i) => i.code === 'A11Y_ARIA_HIDDEN_FOCUSABLE');
  assert.equal(focusableIssues.length, 2);
  assert.deepEqual(
    focusableIssues.map((i) => i.tag),
    ['div', 'div']
  );

  // 2. i18n: malformed q-values are dropped instead of defaulting to q=1
  const parsedLangs = parseAcceptLanguageHeader('fr;q=abc, de;q=0.5.5, es;q=1.5, en;q=0.8, ja');
  assert.deepEqual(parsedLangs, [
    { locale: 'ja', q: 1 },
    { locale: 'en', q: 0.8 },
  ]);

  // 3. styles: compileCssModule preserves semicolons inside quoted CSS strings during composes extraction
  const mod = compileCssModule(
    `.base { padding: 4px; }\n.chip { composes: base; content: "a;b"; }`,
    'chip.module.css'
  );
  assert.ok(mod.css.includes('content: "a;b";'), `expected intact quoted semicolon, got: ${mod.css}`);
  assert.equal(mod.css.includes('composes:'), false);
  assert.ok(mod.classes.chip.includes(mod.classes.base));

  // 4. styles: defineDesignTokens omits trailing empty .theme- selector for symbol-only theme names
  const tokens = defineDesignTokens({
    tokens: { bg: '#fff' },
    themes: { '!!!': { bg: '#000' }, dark: { bg: '#111' } },
  });
  assert.equal(tokens.css.includes('.theme-,'), false);
  assert.equal(/\.theme-\s*\{/.test(tokens.css), false);
  assert.ok(tokens.css.includes('[data-theme="!!!"] {'));
  assert.ok(tokens.css.includes('[data-theme="dark"], .theme-dark {'));
});

test('Phase 186: form computed disposal, store localStorage guard & tiered L1 TTL cap, NDJSON byte drift, and buildHref wildcard filtering (ADR-204)', async () => {
  // 1. form.ts: bind(), watch(name), and subscribe() dispose internal computed nodes from signal registry
  const { getSignalSnapshots: readSigs } = await import('./signals.ts');
  const form = createForm({
    id: 'adr204_form',
    initialValues: { email: 'a@example.com', name: 'Alice' },
  });
  const countFormWatchers = () =>
    readSigs().filter((s) => s.name.startsWith('adr204_form.') && s.kind === 'computed' && (s.name.includes('.bind(') || s.name.includes('.watch(') || s.name.endsWith('.watcher'))).length;

  assert.equal(countFormWatchers(), 0);
  const el = {
    name: 'email',
    type: 'text',
    value: '',
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    removeAttribute() {},
  };
  const unbind = form.register('email').bind(el);
  const unwatch = form.watch('email', () => {});
  const unsub = form.subscribe(() => {});
  assert.equal(countFormWatchers(), 3);
  unbind();
  unwatch();
  unsub();
  assert.equal(countFormWatchers(), 0);

  // destroy() also disposes any still-active watchers
  form.watch('name', () => {});
  form.subscribe(() => {});
  assert.equal(countFormWatchers(), 2);
  form.destroy();
  assert.equal(countFormWatchers(), 0);

  // 2. store.ts: createStore() without persistKey skips touching throwing globalThis.localStorage getter
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let localStorageReads = 0;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      localStorageReads += 1;
      throw new Error('SecurityError: localStorage denied');
    },
  });
  try {
    const localOnly = createStore({
      initialState: { count: 1 },
      actions: { inc: (s: { count: number }) => ({ count: s.count + 1 }) },
    });
    assert.equal(localOnly.actions.inc().count, 2);
    assert.equal(localStorageReads, 0);

    const persisted = createStore({
      persistKey: 'adr204_safe',
      initialState: { count: 5 },
      actions: {},
    });
    assert.equal(persisted.getState().count, 5);
    assert.equal(localStorageReads, 1);
  } finally {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }

  // 3. store.ts: createTieredCache() caps L1 TTL to positive l1TtlMs even when ttlMs: 0 is passed
  let clock = 1_000;
  const l1 = createTagCache({ now: () => clock });
  const l2 = createMemoryCacheAdapter();
  const tiered = createTieredCache({ l1, l2, l1TtlMs: 500 });
  await tiered.set('cfg', { ok: true }, { ttlMs: 0 });
  clock = 1_400;
  assert.equal(l1.get('cfg').hit, true);
  clock = 1_600;
  assert.equal(l1.get('cfg').hit, false);
  await tiered.close();

  // 4. data.ts: consumeDeferredStream() handles invalid UTF-8 bytes without bufBytes drift and enforces maxBufferBytes
  const encoder = new TextEncoder();
  const frameHead = encoder.encode('{"type":"critical","ok":true,"note":"');
  const invalidUtf8 = new Uint8Array(200).fill(0xff); // 200 raw bytes -> 600 UTF-8 bytes as U+FFFD
  const frameTail = encoder.encode(`","wire":${JSON.stringify(serializeWireData({ ready: true }))}}\n`);
  const chunk1 = new Uint8Array(frameHead.length + invalidUtf8.length + frameTail.length + 600);
  chunk1.set(frameHead, 0);
  chunk1.set(invalidUtf8, frameHead.length);
  chunk1.set(frameTail, frameHead.length + invalidUtf8.length);
  chunk1.fill(0x61, frameHead.length + invalidUtf8.length + frameTail.length); // 600-byte partial trailing line
  const chunk2 = new Uint8Array(500).fill(0x62); // 600 + 500 = 1100 > maxBufferBytes (1024)
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(chunk1);
      controller.enqueue(chunk2);
      controller.close();
    },
  });
  await assert.rejects(
    async () => {
      const consumed = await consumeDeferredStream<{ ready: boolean }>(stream, { maxBufferBytes: 1024 });
      await consumed.done;
    },
    (err: unknown) =>
      err instanceof ValdevraDataError &&
      err.code === 'STREAM_PROTOCOL_ERROR' &&
      /buffer exceeds limit/i.test(err.message)
  );

  // 5. router.ts: buildHref() strips empty wildcard segments
  assert.equal(buildHref('/docs/*slug', { slug: '/' }), '/docs');
  assert.equal(buildHref('/docs/*slug', { slug: 'a/b/' }), '/docs/a/b');
  assert.equal(buildHref('/docs/*slug', { slug: 'guides//intro' }), '/docs/guides/intro');
});

test('Phase 187: action post-commit rollback guard, DateSchema bounds, ObjectSchema unsafe keys, upload maxBytes, and DI multi inheritance validation (ADR-205)', async () => {
  // 1. data.ts: createActionClient().call() does not roll back optimistic state on post-commit navigation failure
  let undoCount = 0;
  let rollbackCount = 0;
  const postCommitClient = createActionClient({
    fetch: async () =>
      new Response(
        JSON.stringify({ ok: true, actionId: 'save', status: 200, data: { saved: true }, redirectTo: '/done', revalidatedTags: [] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
    router: {
      invalidateTag: () => 0,
      navigate: async () => {
        throw new Error('post-commit navigation failure');
      },
    },
  });
  await assert.rejects(
    () =>
      postCommitClient.call(
        'save',
        { name: 'Ada' },
        {
          onOptimistic: () => () => {
            undoCount += 1;
          },
          onRollback: () => {
            rollbackCount += 1;
          },
        }
      ),
    /post-commit navigation failure/
  );
  assert.equal(undoCount, 0);
  assert.equal(rollbackCount, 0);

  // 2. validator.ts: DateSchema clones bounds and preserves tighter chained min()/max()
  const minBound = new Date('2025-06-01T00:00:00.000Z');
  const maxBound = new Date('2025-12-31T00:00:00.000Z');
  const dateSchema = v
    .date()
    .min(minBound)
    .min(new Date('2024-01-01T00:00:00.000Z'))
    .max(maxBound)
    .max(new Date('2026-01-01T00:00:00.000Z'));
  minBound.setUTCFullYear(2020);
  maxBound.setUTCFullYear(2030);
  assert.equal(dateSchema.safeParse('2025-05-01T00:00:00.000Z').success, false);
  assert.equal(dateSchema.safeParse('2026-01-01T00:00:00.000Z').success, false);
  assert.equal(dateSchema.safeParse('2025-08-15T00:00:00.000Z').success, true);

  // 3. validator.ts: ObjectSchema skips unsafe keys in shape during sync and async parsing
  const unsafeShape: Record<string, typeof v.string extends () => infer R ? R : never> = { name: v.string() };
  Object.defineProperty(unsafeShape, '__proto__', { value: v.string(), enumerable: true, configurable: true });
  const objSchema = v.object(unsafeShape);
  const inputPayload = JSON.parse('{"name":"ok","__proto__":"evil"}') as Record<string, unknown>;
  const syncParsed = objSchema.safeParse(inputPayload);
  const asyncParsed = await objSchema.safeParseAsync(inputPayload);
  assert.equal(syncParsed.success, true);
  assert.equal(asyncParsed.success, true);
  if (syncParsed.success) assert.equal(Object.prototype.hasOwnProperty.call(syncParsed.data, '__proto__'), false);
  if (asyncParsed.success) assert.equal(Object.prototype.hasOwnProperty.call(asyncParsed.data, '__proto__'), false);

  // 4. security.ts: validateUploadFile() sanitizes NaN and negative maxBytes
  const bytes = new Uint8Array([0x48, 0x69]);
  assert.equal(
    validateUploadFile({ filename: 'note.txt', bytes, maxBytes: -1 }).valid,
    false
  );
  assert.equal(
    validateUploadFile({ filename: 'note.txt', bytes, maxBytes: Number.NaN }).valid,
    true
  );
  assert.equal(
    validateUploadFile({ filename: 'note.txt', bytes, maxBytes: 1 }).valid,
    false
  );

  // 5. di.ts: child container multi registration retains inherited parent non-multi entry during graph validation
  const T_HOOK = createToken<string>('Hook');
  const T_SCOPED_DEP = createToken<{ id: string }>('ScopedDep');
  const parentDi = createContainer();
  parentDi.register(T_SCOPED_DEP, () => ({ id: 's' }), { lifetime: 'scoped' });
  parentDi.register(T_HOOK, () => 'parent-hook', {
    lifetime: 'singleton',
    dependencies: [T_SCOPED_DEP],
  });
  const childDi = parentDi.createChildContainer();
  childDi.register(T_HOOK, () => 'child-hook', { lifetime: 'singleton', multi: true });
  assert.equal(childDi.resolveAll(T_HOOK).length, 2);
  assert.equal(childDi.detectCaptiveDependencies().length, 1);
  assert.throws(
    () => childDi.validateGraph({ checkCaptiveDependencies: true }),
    (err: unknown) => err instanceof ValdevraDIError && err.code === 'CAPTIVE_DEPENDENCY'
  );
});

test('Phase 190 (ADR-208): SemVer build metadata, runtime health/request-id, tracestate/Prometheus/health guards, and ZIP/starter handler hardening', async () => {
  // 1. runtime.ts: SemVer 2.0.0 build metadata, strict health probe ok, mixed-case x-request-id
  assert.equal(satisfiesSemver('^1.0.0', '1.2.3+build.42'), true);
  assert.equal(satisfiesSemver('^1.0.0', '1.2.3-alpha.1+exp.sha.5114f85'), true);

  const rtApp = createValdevraApp({ config: { appName: 'adr208-runtime' } });
  rtApp.registerHealthCheck('bad-string-ok', () => ({ ok: 'yes' }) as unknown as { ok: boolean });
  rtApp.registerHealthCheck('null-probe', () => null as unknown as boolean);
  const rtHealth = await rtApp.checkHealth();
  assert.equal(rtHealth.checks['bad-string-ok'].ok, false);
  assert.equal(rtHealth.checks['null-probe'].ok, false);

  const scopeMw = rtApp.createRequestScopeMiddleware();
  const scopeCtx = {
    req: {
      method: 'GET',
      url: '/ping',
      path: '/ping',
      query: {},
      params: {},
      headers: { 'X-Request-Id': 'MixedCase-Req-42' },
    },
    res: { status: 200, headers: {} as Record<string, string>, body: null },
    state: {} as Record<string, unknown>,
  };
  await scopeMw.handler(scopeCtx as Parameters<typeof scopeMw.handler>[0], async () => {});
  assert.equal(scopeCtx.state.requestId, 'MixedCase-Req-42');
  assert.equal(scopeCtx.res.headers['x-request-id'], 'MixedCase-Req-42');

  // 2. telemetry.ts: tracestate control chars & 32-member cap, Prometheus sanitized series aggregation, health guards
  const manyEntries = Array.from({ length: 40 }, (_, i) => `v${i}=val${i}`).join(',');
  const parsedMany = parseTracestate(
    `badtab=a\tb,badesc=a\x1b[31m,${manyEntries}`
  );
  assert.equal(parsedMany.length, 32);
  assert.equal(parsedMany.some((e) => e.key === 'badtab' || e.key === 'badesc'), false);
  const formattedState = formatTracestate([
    { key: 'ok1', value: 'v1' },
    { key: 'ctrl\tkey', value: 'v2' },
    { key: 'ok2', value: 'bad\x1bval' },
  ]);
  assert.equal(formattedState, 'ok1=v1');

  const metrics = createMetricsRegistry();
  metrics.increment('http.requests', 2, { method: 'GET' });
  metrics.increment('http_requests', 5, { method: 'GET' });
  const promText = metrics.toPrometheusText();
  const matchedLines = promText
    .split('\n')
    .filter((l) => l.startsWith('valdevra_http_requests_total{method="GET"}'));
  assert.equal(matchedLines.length, 1);
  assert.equal(matchedLines[0], 'valdevra_http_requests_total{method="GET"} 7');

  const health = createHealthRegistry({ defaultTimeoutMs: 200 });
  assert.throws(() => health.register('   ', () => true));
  health.register('contradictory-crit', () => ({ ok: false, status: 'healthy' }), { critical: true });
  health.register('contradictory-soft', () => ({ ok: false, status: 'healthy' }), { critical: false });
  const report = await health.runAll();
  const critCheck = report.checks.find((c) => c.name === 'contradictory-crit');
  const softCheck = report.checks.find((c) => c.name === 'contradictory-soft');
  assert.equal(critCheck?.status, 'unhealthy');
  assert.equal(softCheck?.status, 'degraded');

  // 3. config.ts: ZIP zip-slip rejection & starter createFetchHandler HEAD/OPTIONS/depth-32 guards
  assert.throws(() => buildZipArchive([{ path: '../evil.txt', content: 'x' }]));
  assert.throws(() => buildZipArchive([{ path: '/abs.txt', content: 'x' }]));
  assert.throws(() => buildZipArchive([{ path: 'a\\b.txt', content: 'x' }]));
  assert.throws(() => buildZipArchive([{ path: 'a\0b.txt', content: 'x' }]));

  const starterFiles = generateProjectFiles(
    defineConfig({ appName: 'adr208-starter', target: 'edge' })
  );
  const coreSource = starterFiles.find((f) => f.path.endsWith('valdevra-core.ts'))?.content ?? '';
  assert.match(coreSource, /if\(d>32\)throw new RangeError\('Max JSON depth'\)/);
  assert.match(coreSource, /method!=='HEAD'&&method!=='DELETE'&&method!=='OPTIONS'/);
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const urlMod = await import('node:url');
  const tmpDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'valdevra-adr208-'));
  try {
    const tmpFile = pathMod.join(tmpDir, 'valdevra-core.ts');
    fsMod.writeFileSync(tmpFile, coreSource, 'utf8');
    const mod = (await import(urlMod.pathToFileURL(tmpFile).href)) as {
      createFetchHandler: (opts: {
        endpoints: Array<{
          method: string;
          path: string;
          handler: (ctx: { params: Record<string, string>; query: Record<string, string>; body: unknown }) => unknown;
        }>;
      }) => (req: Request) => Promise<Response>;
    };
    const starterHandler = mod.createFetchHandler({
      endpoints: [
        { method: 'HEAD', path: '/h', handler: () => ({ ok: true }) },
        { method: 'OPTIONS', path: '/o', handler: () => ({ ok: true }) },
        { method: 'POST', path: '/p', handler: ({ body }) => ({ body }) },
      ],
    });
    const headRes = await starterHandler(new Request('http://localhost/h', { method: 'HEAD' }));
    assert.equal(headRes.status, 200);
    const optRes = await starterHandler(new Request('http://localhost/o', { method: 'OPTIONS' }));
    assert.equal(optRes.status, 200);
    let deepJson = '{"a":1}';
    for (let i = 0; i < 34; i++) deepJson = `{"n":${deepJson}}`;
    const deepRes = await starterHandler(
      new Request('http://localhost/p', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: deepJson,
      })
    );
    assert.equal(deepRes.status, 400);
  } finally {
    fsMod.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ADR-212: view.ts blocks credentialed http(s) URLs in attrs/srcset/style and rejects tags without leading ASCII letter', () => {
  const rendered = renderViewToString(
    h('div', null,
      h('a', { href: 'https://user:pass@evil.example/path' }, 'cred-a'),
      h('img', { src: 'http://admin:pw@evil.example/x.png', srcSet: 'https://u:p@evil.example/1x.png 1x', alt: 'x' }),
      h('span', { style: 'color:green;background:url(https://u:p@evil.example/bg.png)' }, 'styled'),
      h('a', { href: 'https://cdn.example/ok' }, 'safe-a'),
      h('123bad', null, 'drop-num'),
      h('-bad', null, 'drop-dash')
    )
  );
  assert.equal(rendered.html.includes('evil.example'), false);
  assert.equal(rendered.html.includes('<123bad'), false);
  assert.equal(rendered.html.includes('<-bad'), false);
  assert.ok(rendered.html.includes('href="https://cdn.example/ok"'));
  assert.ok(rendered.html.includes('color:green'));
});

test('ADR-213: seoA11y rejects credentialed/non-http(s) URLs & bare % colors, and Avatar rejects credentialed src URLs', () => {
  assert.throws(
    () => generateSitemapXml([{ loc: 'https://user:pass@evil.example/page' }]),
    /Invalid sitemap URL/
  );
  const robots = generateRobotsTxt({
    rules: [{ userAgent: '*', allow: ['/'] }],
    sitemaps: ['https://u:p@evil.example/sitemap.xml', 'https://cdn.example/sitemap.xml'],
  });
  assert.equal(robots.includes('evil.example'), false);
  assert.ok(robots.includes('Sitemap: https://cdn.example/sitemap.xml'));

  const metaHtml = renderSeoHeadTags({
    canonical: 'https://u:p@evil.example/post',
    openGraph: {
      title: 'Post',
      url: 'https://u:p@evil.example/og',
      image: 'http://admin:pw@evil.example/og.png',
    },
    twitter: { card: 'summary_large_image', image: 'https://u:p@evil.example/tw.png' },
  });
  assert.equal(metaHtml.includes('evil.example'), false);

  assert.throws(() => normalizeCanonicalUrl('https://u:p@evil.example/page'), TypeError);
  assert.throws(() => normalizeCanonicalUrl('javascript:alert(1)'), TypeError);
  assert.throws(() => normalizeCanonicalUrl('data:text/html,hi'), TypeError);
  assert.throws(() => normalizeCanonicalUrl('https://cdn.example/a\nb'), TypeError);
  assert.equal(normalizeCanonicalUrl('https://cdn.example/docs?utm_source=x#top'), 'https://cdn.example/docs');

  assert.equal(computeContrastRatio('rgb(%, 0, 0)', '#ffffff'), null);
  assert.equal(computeContrastRatio('rgb(0 0 0 / %)', '#ffffff'), null);
  assert.equal(computeContrastRatio('rgb(0%, 0%, 0%)', '#ffffff'), 21);

  const credAvatar = renderViewToString(
    h(Avatar, { name: 'Ada Lovelace', src: 'https://user:pass@evil.example/avatar.png' })
  ).html;
  assert.equal(credAvatar.includes('<img'), false);
  assert.ok(credAvatar.includes('AL'));

  const safeAvatar = renderViewToString(
    h(Avatar, { name: 'Ada Lovelace', src: 'https://cdn.example/avatar.png' })
  ).html;
  assert.ok(safeAvatar.includes('src="https://cdn.example/avatar.png"'));
});

test('ADR-214: security/router reject credentialed URLs, escape single quotes in attrs, and harden CSRF Origin/Referer/x-requested-with headers', async () => {
  assert.equal(sanitizeUrl('https://user:pass@evil.example/path'), '#blocked');
  assert.equal(sanitizeUrl('http://admin@evil.example/path'), '#blocked');
  assert.equal(sanitizeUrl('https://cdn.example/ok'), 'https://cdn.example/ok');

  const escapedAttrHtml = sanitizeHtmlSubset(`<a href="https://cdn.example/ok" title="Bob's &quot;link&quot;">go</a>`);
  assert.ok(escapedAttrHtml.includes('&#39;') || escapedAttrHtml.includes('&#x27;'), `expected escaped single quote in: ${escapedAttrHtml}`);

  assert.equal(isSafeRedirectTarget('https://user:pass@evil.example/x', { allowExternal: true }), false);
  assert.equal(
    isSafeRedirectTarget('https://user:pass@trusted.valdevra.dev/ok', {
      allowedOrigins: ['https://trusted.valdevra.dev'],
    }),
    false
  );
  assert.equal(
    isSafeRedirectTarget('https://trusted.valdevra.dev/ok', {
      allowedOrigins: ['https://trusted.valdevra.dev'],
    }),
    true
  );

  const r = createRouter([
    {
      path: '/submit',
      action: async () => ({ ok: true }),
    },
  ]);
  const routeHandler = createRouteRequestHandler(r, { csrfProtect: true });
  const badHeaderCases: Array<Record<string, string>> = [
    { host: 'app.valdevra.test', origin: 'https://user:pass@app.valdevra.test' },
    { host: 'app.valdevra.test', referer: 'https://user:pass@app.valdevra.test/submit' },
    { host: 'app.valdevra.test', origin: 'https://app.valdevra.test\x0b' },
    { host: 'app.valdevra.test', 'x-requested-with': 'Valdevra\x0bClient' },
  ];
  for (const headers of badHeaderCases) {
    const res = await routeHandler(
      new Request('https://app.valdevra.test/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
        body: '{}',
      })
    );
    assert.equal(res.status, 403, `Expected 403 for headers ${JSON.stringify(headers)}`);
  }

  const okRes = await routeHandler(
    new Request('https://app.valdevra.test/submit', {
      method: 'POST',
      headers: {
        host: 'app.valdevra.test',
        origin: 'https://app.valdevra.test',
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(okRes.status, 200);
});

test('ADR-215: data action CSRF rejects userinfo/control-char headers & viewInterop drops untrimmed control-char hint href/media', async () => {
  const registry = createActionRegistry({
    actions: [
      defineAction({
        id: 'items.csrf215',
        handler: () => ({ $$typeof: 'valdevra.action.outcome' as const, ok: true, status: 200, data: true }),
      }),
    ],
  });
  const actionHandler = createActionHandler(registry);
  const badHeadersList: Array<Record<string, string>> = [
    { origin: 'https://user:pass@app.valdevra.test' },
    { referer: 'https://user:pass@app.valdevra.test/form' },
    { origin: 'https://app.valdevra.test\x0b' },
    { 'x-requested-with': 'Valdevra\x0bClient' },
  ];
  for (const extra of badHeadersList) {
    const res = await actionHandler(
      new Request('https://app.valdevra.test/_valdevra/actions', {
        method: 'POST',
        headers: {
          'x-valdevra-action': 'items.csrf215',
          accept: 'application/json',
          'content-type': 'application/json',
          ...extra,
        },
        body: '{}',
      })
    );
    assert.equal(res.status, 403, `Expected 403 for action headers ${JSON.stringify(extra)}`);
  }

  const okActionRes = await actionHandler(
    new Request('https://app.valdevra.test/_valdevra/actions', {
      method: 'POST',
      headers: {
        'x-valdevra-action': 'items.csrf215',
        origin: 'https://app.valdevra.test',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(okActionRes.status, 200);

  const hints = dedupeRenderResources([
    { rel: 'preload', as: 'script', href: 'https://cdn.example.test/bad.js\x0b' },
    { rel: 'stylesheet', href: 'https://cdn.example.test/ok.css', media: 'screen\x0b' },
  ]);
  assert.equal(hints.length, 1);
  assert.equal(hints[0].href, 'https://cdn.example.test/ok.css');
  assert.equal(hints[0].media, undefined);
  const tagHtml = renderResourceHintTags(hints);
  assert.equal(tagHtml.includes('bad.js'), false);
  assert.equal(tagHtml.includes('media='), false);
});

test('ADR-216: styles rejects untrimmed control characters in asset URLs and manifest basePath', () => {
  assert.throws(
    () => renderResponsivePicture({ src: 'https://cdn.example/hero.png\x0b', alt: 'Hero', widths: [400] }),
    /Unsafe image URL/
  );
  assert.equal(
    renderFontFaceCss([{ family: 'Inter', sources: [{ url: 'https://cdn.example/f.woff2\x0b', format: 'woff2' }] }]),
    ''
  );
  assert.throws(
    () => buildAssetManifest([{ path: 'app.css', content: 'body{}' }], { basePath: '/static\x0b' }),
    /Invalid asset basePath/
  );
  const okManifest = buildAssetManifest([{ path: 'app.css', content: 'body{}' }], { basePath: ' /static/ ' });
  assert.equal(okManifest.basePath, '/static');
});

test('ADR-217: router, security, seoA11y & Avatar reject untrimmed control characters before .trim()', () => {
  assert.equal(isSafeRedirectTarget('/dashboard\x0b'), false);
  assert.equal(isSafeRedirectTarget('https://trusted.valdevra.dev/ok\x0c', { allowedOrigins: ['https://trusted.valdevra.dev'] }), false);
  assert.equal(isSafeRedirectTarget(' /dashboard '), true);

  assert.equal(validateOutboundUrl('https://api.example.com/v1\x0b').ok, false);
  assert.equal(validateOutboundUrl('https://api.example.com/v1').ok, true);

  assert.throws(() => normalizeCanonicalUrl('https://cdn.example/page\x0b'), TypeError);
  assert.throws(() => generateSitemapXml([{ loc: 'https://cdn.example/page\x0b' }]), /Invalid sitemap URL/);
  const seoHtml = renderSeoHeadTags({
    canonical: 'https://cdn.example/post\x0b',
    openGraph: { title: 'Post', image: 'https://cdn.example/og.png\x0c' },
  });
  assert.equal(seoHtml.includes('cdn.example'), false);

  const badAvatar = renderViewToString(
    h(Avatar, { name: 'Grace Hopper', src: 'https://cdn.example/avatar.png\x0b' })
  ).html;
  assert.equal(badAvatar.includes('<img'), false);
  assert.ok(badAvatar.includes('GH'));
});

test('ADR-219: store guards out-of-range Date/Infinity TTL overflow & form handles circular values and Invalid Date', async () => {
  const hugeNow = 8_640_000_000_000_001;
  const tagCache = createTagCache({ now: () => hugeNow });
  tagCache.set('k', 'v', { ttlMs: 1000 });
  assert.equal(tagCache.pruneExpired(hugeNow), 0);
  const inspected = tagCache.inspect();
  assert.equal(inspected.entries[0].expiresAt, null);

  const overflowCache = createTagCache({ now: () => 1_700_000_000_000 });
  overflowCache.set('ov', 'val', { ttlMs: Number.MAX_VALUE, swrMs: Number.MAX_VALUE });
  const ovInspected = overflowCache.inspect();
  assert.equal(ovInspected.entries[0].expiresAt, null);

  const seenTtls: Array<number | undefined> = [];
  const baseAdapter = createMemoryCacheAdapter();
  const wrappedAdapter = {
    ...baseAdapter,
    set: async <T>(key: string, value: T, ttlSeconds?: number) => {
      seenTtls.push(ttlSeconds);
      return baseAdapter.set(key, value, ttlSeconds);
    },
  };
  const distCache = createDistributedCache({
    adapter: wrappedAdapter,
    now: () => 1_700_000_000_000,
  });
  await distCache.set('dist-ov', 'ok', { ttlMs: Number.MAX_VALUE, swrMs: Number.MAX_VALUE });
  assert.equal(Number.isFinite(seenTtls[0]), true);

  const cyclic: Record<string, unknown> = {
    name: 'Ada',
    invalidDate: new Date('not-a-date'),
    validDate: new Date('2026-01-02T03:04:05.000Z'),
  };
  cyclic.self = cyclic;
  const form = createForm({ initialValues: cyclic });
  const snap = form.snapshot();
  assert.equal(snap.values.name, 'Ada');
  assert.equal((snap.values.self as Record<string, unknown>).name, 'Ada');
  assert.equal(snap.isDirty, false);
  const fd = form.toFormData();
  assert.equal(fd.get('name'), 'Ada');
  assert.equal(fd.get('invalidDate'), null);
  assert.equal(fd.get('validDate'), '2026-01-02T03:04:05.000Z');
  form.destroy();
});

test('ADR-220: generateRouteManifest guards out-of-range custom clock timestamps', () => {
  const routes = [{ path: '/home', component: () => 'home' }];
  const m1 = generateRouteManifest(routes, { now: () => 8_640_000_000_000_001 });
  assert.equal(Number.isFinite(Date.parse(m1.generatedAt)), true);
  const m2 = generateRouteManifest(routes, { now: () => Number.NaN });
  assert.equal(Number.isFinite(Date.parse(m2.generatedAt)), true);
  const m3 = generateRouteManifest(routes, { now: () => 1_700_000_000_000 });
  assert.equal(m3.generatedAt, new Date(1_700_000_000_000).toISOString());
});

test('ADR-221: createEncryptedSecretStore encrypts at rest, rotates, revokes, and redacts', async () => {
  const audit = createAuditLog({ maxEvents: 50 });
  const vault = createEncryptedSecretStore({ auditLog: audit });
  assert.equal(vault.toJSON(), '[ENCRYPTED_SECRET_STORE]');
  assert.equal(maskSecretValue('short'), '••••••');
  assert.equal(maskSecretValue('sk_test_1234567890abcd'), '••••abcd');

  const meta1 = await vault.setSecret('int:p1:development:ai:openai:apiKey', 'sk_test_secret_alpha');
  assert.equal(meta1.version, 1);
  assert.equal(meta1.maskedPreview, '••••lpha');
  assert.equal(meta1.revoked, false);
  assert.equal(await vault.getSecret('int:p1:development:ai:openai:apiKey'), 'sk_test_secret_alpha');

  const meta2 = await vault.rotateSecret('int:p1:development:ai:openai:apiKey', 'sk_test_secret_beta');
  assert.equal(meta2.version, 2);
  assert.equal(meta2.maskedPreview, '••••beta');
  assert.ok(meta2.rotatedAt);
  assert.equal(await vault.getSecret('int:p1:development:ai:openai:apiKey'), 'sk_test_secret_beta');

  assert.equal(vault.revokeSecret('int:p1:development:ai:openai:apiKey'), true);
  assert.equal(await vault.getSecret('int:p1:development:ai:openai:apiKey'), null);
  assert.equal(vault.hasSecret?.('int:p1:development:ai:openai:apiKey'), false);
  const revokedMeta = vault.getMetadata('int:p1:development:ai:openai:apiKey');
  assert.equal(revokedMeta?.revoked, true);
  assert.equal(revokedMeta?.maskedPreview, '[REVOKED]');

  const serializedMeta = JSON.stringify(vault.listMetadata());
  assert.equal(serializedMeta.includes('sk_test_secret_alpha'), false);
  assert.equal(serializedMeta.includes('sk_test_secret_beta'), false);
  assert.equal(audit.verifyIntegrity().valid, true);
});

test('ADR-221: createIntegrationRegistry isolates environments/projects, enforces lazy resolution & RBAC, and executes external APIs safely', async () => {
  const audit = createAuditLog({ maxEvents: 100 });
  const registry = createIntegrationRegistry({
    manifests: STANDARD_INTEGRATION_MANIFESTS,
    auditLog: audit,
    requirePermissions: true,
    defaultProjectId: 'proj-a',
    defaultEnvironment: 'development',
  });

  // 1. All standard Pro Module manifests register cleanly with zero credentials configured
  const initial = registry.listStatuses();
  assert.ok(initial.length >= 12);
  assert.equal(initial.every((s) => s.status === 'unconfigured'), true);

  // 2. Credential reference contract
  const ref = secretRef('apiKey', { integrationId: 'ai:gemini', environment: 'development' });
  assert.equal(isSecretRef(ref), true);
  assert.equal(isSecretRef({ key: 'fake' }), false);

  // 3. Configure Gemini in development only; production remains isolated & unconfigured
  const devSecret = 'gem_dev_secret_value_9999';
  const configured = await registry.configure({
    integrationId: 'ai:gemini',
    projectId: 'proj-a',
    environment: 'development',
    enabled: true,
    credentials: { apiKey: devSecret },
    grantedPermissions: ['integrations:write'],
  });
  assert.equal(configured.status, 'ready');
  assert.equal(JSON.stringify(configured).includes(devSecret), false);
  assert.equal(configured.credentials[0].maskedPreview, '••••9999');

  const prodStatus = registry.getStatus('ai:gemini', { projectId: 'proj-a', environment: 'production' });
  assert.equal(prodStatus.status, 'unconfigured');
  assert.equal(prodStatus.configured, false);

  const otherProjStatus = registry.getStatus('ai:gemini', { projectId: 'proj-b', environment: 'development' });
  assert.equal(otherProjStatus.status, 'unconfigured');

  // 4. RBAC blocks unauthorized secret resolution
  await assert.rejects(
    () =>
      registry.resolveRef(ref, {
        projectId: 'proj-a',
        environment: 'development',
        grantedPermissions: ['other:read'],
      }),
    /Missing required permission/
  );

  // Authorized lazy resolution works
  const resolved = await registry.resolveRef(ref, {
    projectId: 'proj-a',
    environment: 'development',
    grantedPermissions: ['integrations:ai:invoke'],
  });
  assert.equal(resolved, devSecret);

  // 5. Disabled integration refuses credential resolution
  registry.setEnabled({
    integrationId: 'ai:gemini',
    projectId: 'proj-a',
    environment: 'development',
    enabled: false,
    grantedPermissions: ['integrations:write'],
  });
  await assert.rejects(
    () =>
      registry.resolveRef(ref, {
        projectId: 'proj-a',
        environment: 'development',
        grantedPermissions: ['integrations:ai:invoke'],
      }),
    /disabled/
  );

  // 6. Interactive External API executes server-side, blocks SSRF, and redacts echoed secrets
  const apiToken = 'ext_api_tok_secret_7777';
  await registry.configure({
    integrationId: 'api:external',
    projectId: 'proj-a',
    environment: 'development',
    enabled: true,
    credentials: { token: apiToken },
    grantedPermissions: ['integrations:write'],
  });

  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'http://127.0.0.1:8080/internal',
        authType: 'bearer',
        grantedPermissions: ['integrations:api:invoke'],
      }),
    /Outbound API request rejected/
  );

  let seenAuth = '';
  const apiRes = await registry.executeExternalApi({
    url: 'https://api.example.com/v1/status',
    method: 'GET',
    authType: 'bearer',
    allowedHosts: ['api.example.com'],
    grantedPermissions: ['integrations:api:invoke'],
    fetch: async (_input, init) => {
      seenAuth = String((init?.headers as Record<string, string>)?.authorization ?? '');
      return new Response(JSON.stringify({ ok: true, echoed: apiToken }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(seenAuth, `Bearer ${apiToken}`);
  assert.equal(apiRes.ok, true);
  assert.equal(apiRes.bodyText.includes(apiToken), false);
  assert.equal((apiRes.bodyJson as { echoed: string }).echoed, '[REDACTED]');

  // 7. Revoke clears access and disables integration; audit chain remains tamper-evident
  const revoked = registry.revokeCredentials({
    integrationId: 'api:external',
    projectId: 'proj-a',
    environment: 'development',
    grantedPermissions: ['integrations:revoke'],
  });
  assert.equal(revoked.enabled, false);
  assert.equal(revoked.credentials.every((c) => !c.configured), true);
  assert.equal(audit.verifyIntegrity().valid, true);

  await registry.cleanup();
  assert.equal(registry.getVaultStats().secretCount, 0);
});

test('ADR-222: renderValdevraPage lang control-char fallback, CSR/SSR invalid tag parity & scheduler clear() timer cancellation', () => {
  // 1. renderValdevraPage rejects ASCII control characters in lang (matching ssr.ts and streaming.ts)
  const badLangHtml = renderValdevraPage({
    title: 'Control Lang',
    lang: 'fr\n',
    body: h('p', null, 'hello'),
  });
  assert.ok(badLangHtml.includes('<html lang="en">'));
  const nulLangHtml = renderValdevraPage({
    title: 'NUL Lang',
    lang: 'de\u0000',
    body: h('p', null, 'hello'),
  });
  assert.ok(nulLangHtml.includes('<html lang="en">'));
  const goodLangHtml = renderValdevraPage({
    title: 'Valid Lang',
    lang: ' fr-CA ',
    body: h('p', null, 'bonjour'),
  });
  assert.ok(goodLangHtml.includes('<html lang="fr-CA">'));

  // 2. CSR appendChildView skips non-letter-leading tag names identically to SSR renderOpeningTag
  const invalidTags = ['123div', '-bad', ':colon'];
  const dom = createTestDom();
  for (const tag of invalidTags) {
    assert.equal(renderViewToString(h(tag, null, 'nope')).html, '');
    const host = dom.document.createElement('div');
    const handle = mountView(host, h(tag, null, 'nope'), {
      document: dom.document as unknown as DomDocumentAdapter,
    });
    assert.equal(host.childNodes?.length ?? 0, 0, `CSR must skip invalid tag "${tag}" matching SSR`);
    handle.unmount();
  }

  // 3. createRenderScheduler().clear() cancels pending frame and idle timers while staying reusable
  const g = globalThis as {
    requestAnimationFrame?: (cb: () => void) => number;
    cancelAnimationFrame?: (id: number) => void;
    requestIdleCallback?: (cb: () => void) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  const origRaf = g.requestAnimationFrame;
  const origCaf = g.cancelAnimationFrame;
  const origRic = g.requestIdleCallback;
  const origCic = g.cancelIdleCallback;
  const rafCancelled: number[] = [];
  const ricCancelled: number[] = [];
  let nextId = 1;
  g.requestAnimationFrame = () => nextId++;
  g.cancelAnimationFrame = (id) => { rafCancelled.push(id); };
  g.requestIdleCallback = () => nextId++;
  g.cancelIdleCallback = (id) => { ricCancelled.push(id); };
  try {
    const scheduler = createRenderScheduler();
    let ran = 0;
    scheduler.schedule(() => { ran += 1; }, { priority: 'frame', key: 'f1' });
    scheduler.schedule(() => { ran += 1; }, { priority: 'idle', key: 'i1' });
    assert.equal(scheduler.getStats().pending, 2);
    scheduler.clear();
    assert.equal(scheduler.getStats().pending, 0);
    assert.equal(scheduler.getStats().cancelled, 2);
    assert.equal(rafCancelled.length, 1);
    assert.equal(ricCancelled.length, 1);
    // Scheduler remains usable after clear()
    scheduler.schedule(() => { ran += 1; }, { priority: 'frame', key: 'f2' });
    assert.equal(scheduler.flush('frame'), 1);
    assert.equal(ran, 1);
    scheduler.dispose();
  } finally {
    g.requestAnimationFrame = origRaf;
    g.cancelAnimationFrame = origCaf;
    g.requestIdleCallback = origRic;
    g.cancelIdleCallback = origCic;
  }
});

test('ADR-224: router defaultRouteDocumentHtml escapes <, >, &, U+2028, and U+2029 via shared escapeJsonForScript', async () => {
  const { createRouter, createRouteRequestHandler } = await import('../../../src/valdevra/router.ts');
  const router = createRouter([
    {
      path: '/safe',
      loader: () => ({ text: '<script>&\u2028\u2029</script>' }),
    },
  ]);
  const handler = createRouteRequestHandler(router);
  const res = await handler(new Request('https://app.example.test/safe', { headers: { accept: 'text/html' } }));
  assert.equal(res.status, 200);
  const html = await res.text();
  const scriptMatch = html.match(/<script id="__VALDEVRA_ROUTE_STATE__" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'Expected __VALDEVRA_ROUTE_STATE__ script tag');
  const scriptJson = scriptMatch[1];
  assert.equal(scriptJson.includes('\u2028'), false);
  assert.equal(scriptJson.includes('\u2029'), false);
  assert.ok(scriptJson.includes('\\u003cscript\\u003e\\u0026\\u2028\\u2029\\u003c/script\\u003e'));
});

test('ADR-226: TimeAgo guards out-of-range finite timestamps against RangeError', async () => {
  const { TimeAgo } = await import('../../../src/valdevra/viewProComponents.ts');
  const { html } = renderViewToString(h(TimeAgo, { value: 1e16, now: 1_700_000_000_000 }));
  assert.ok(html.includes('data-vwf-time-ago'));
  assert.equal(html.includes('datetime='), false);
  assert.equal(html.includes('title='), false);
});

test('ADR-227: bearerAuth and buildSecurityHeaders reject ASCII control characters', async () => {
  const { bearerAuth } = await import('../../../src/valdevra/middleware.ts');
  let called = false;
  const mw = bearerAuth({
    verify: () => {
      called = true;
      return { id: 'u1' };
    },
  });
  const ctx = {
    req: { method: 'GET' as const, path: '/me', headers: { authorization: 'Bearer tok\x0b' } },
    res: { status: 200, headers: {} as Record<string, string>, body: undefined as unknown },
    state: {} as Record<string, unknown>,
  };
  await mw.handler(ctx, async () => {});
  assert.equal(ctx.res.status, 401);
  assert.equal(called, false);

  assert.throws(
    () => buildSecurityHeaders({ referrerPolicy: 'no-referrer\x0b' }),
    { code: 'HEADER_INJECTION' }
  );
  assert.throws(
    () => buildSecurityHeaders({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'\x0c"] } } }),
    { code: 'CSP_INJECTION' }
  );
});

test('ADR-228: createActionHandler rejects untrimmed Referer control characters before redirect fallback', async () => {
  const { createActionRegistry, createActionHandler, defineAction } = await import('../../../src/valdevra/data.ts');
  const registry = createActionRegistry();
  registry.register(
    defineAction({
      id: 'items.save',
      handler: () => ({ saved: true }),
    })
  );
  const handler = createActionHandler(registry, { defaultRedirectPath: '/fallback' });
  const res = await handler(
    new Request('https://app.valdevra.test/_valdevra/actions', {
      method: 'POST',
      headers: {
        accept: 'text/html',
        'content-type': 'application/json',
        origin: 'https://app.valdevra.test',
        referer: 'https://app.valdevra.test/from-ref\x0b',
        'x-valdevra-action': 'items.save',
      },
      body: JSON.stringify({}),
    })
  );
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/fallback');
});

test('ADR-229: createSafeFetch strips sensitiveRedirectHeaders on cross-origin redirects and rejects control-char Location', async () => {
  const seen: { url: string; apiKey: string | null; auth: string | null }[] = [];
  const safeFetch = createSafeFetch({
    allowedHosts: ['a.example.com', 'b.example.com'],
    sensitiveRedirectHeaders: ['x-api-key'],
    fetchImpl: async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const hdrs = new Headers(init?.headers);
      seen.push({ url, apiKey: hdrs.get('x-api-key'), auth: hdrs.get('authorization') });
      if (url.startsWith('https://a.example.com/')) {
        return new Response(null, { status: 302, headers: { location: 'https://b.example.com/next' } });
      }
      return new Response('done', { status: 200 });
    },
  });
  const res = await safeFetch('https://a.example.com/start', {
    headers: { authorization: 'Bearer tok', 'x-api-key': 'secret-key' },
  });
  assert.equal(res.status, 200);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].apiKey, 'secret-key');
  assert.equal(seen[1].apiKey, null);
  assert.equal(seen[1].auth, null);

  const badRedirectFetch = createSafeFetch({
    allowedHosts: ['a.example.com'],
    fetchImpl: async () =>
      ({
        status: 302,
        headers: { get: (k: string) => (k.toLowerCase() === 'location' ? 'https://a.example.com/next\t' : null) },
        text: async () => '',
      }) as unknown as Response,
  });
  await assert.rejects(
    () => badRedirectFetch('https://a.example.com/start'),
    /control characters/i
  );
});

test('ADR-235: createActionClient and createRemoteRouteClient reject control characters and block 3xx redirects', async () => {
  const actionRedirects: string[] = [];
  const actionClient = createActionClient({
    baseOrigin: 'https://app.example.test',
    fetch: async (_url, init) => {
      actionRedirects.push(String(init?.redirect ?? ''));
      return new Response(null, {
        status: 307,
        headers: { location: 'https://evil.example.test/action' },
      });
    },
  });
  await assert.rejects(
    () => actionClient.call('saveItem', { ok: true }, { csrfToken: 'tok\r\n' }),
    /control characters/i
  );
  await assert.rejects(
    () => actionClient.call('saveItem\x0b', { ok: true }),
    /control characters/i
  );
  await assert.rejects(
    () => actionClient.call('saveItem', { ok: true }),
    /redirect/i
  );
  assert.deepEqual(actionRedirects, ['manual']);

  const routeRedirects: string[] = [];
  const routeClient = createRemoteRouteClient({
    baseUrl: 'https://app.example.test',
    fetch: async (_url, init) => {
      routeRedirects.push(String(init?.redirect ?? ''));
      return new Response(null, {
        status: 302,
        headers: { location: 'https://evil.example.test/route' },
      });
    },
  });
  await assert.rejects(
    () => routeClient.load('/dashboard\r\n'),
    /control characters/i
  );
  await assert.rejects(
    () => routeClient.submitAction('/items', { name: 'a' }),
    /redirect/i
  );
  assert.deepEqual(routeRedirects, ['manual']);
});

test('ADR-236: integration vault isolates delimiter collisions, runs full cleanup on hook throw, strips echoed auth headers, redacts encoded secrets, and parses JSON safely', async () => {
  const shortVault = createEncryptedSecretStore({ masterKey: new Uint8Array(16) });
  await assert.rejects(() => shortVault.setSecret('k', 'v'), /32 bytes/i);

  const vault = createEncryptedSecretStore();
  await vault.setSecret('k', 'v1');
  await vault.rotateSecret('k', 'v2');
  assert.equal(await vault.getSecret('k'), 'v2');
  assert.equal(vault.deleteSecret('k'), true);
  assert.equal(vault.deleteSecret('k'), false);
  assert.equal(await vault.getSecret('k'), null);

  const cleaned: string[] = [];
  const registry = createIntegrationRegistry({
    manifests: [
      defineIntegration({
        id: 'b:c',
        name: 'Colon Integration',
        category: 'custom',
        provider: 'test',
        description: 'Colon integration test fixture',
        credentialFields: [
          { key: 'd', label: 'D', required: true },
          { key: '__proto__', label: 'Unsafe', required: false },
        ],
        cleanup: () => {
          cleaned.push('b:c');
          throw new Error('hook boom');
        },
        validate: (_opts, present) => {
          assert.equal(Object.prototype.hasOwnProperty.call(present, '__proto__'), false);
          return { ok: true, errors: [] };
        },
      }),
      defineIntegration({
        id: 'c',
        name: 'Plain Integration',
        category: 'custom',
        provider: 'test',
        description: 'Plain integration test fixture',
        credentialFields: [{ key: 'd', label: 'D', required: true }],
        cleanup: () => {
          cleaned.push('c');
        },
      }),
      defineIntegration({
        id: 'api:query',
        name: 'Query Auth API',
        category: 'external-api',
        provider: 'test',
        description: 'Query auth API test fixture',
        credentialFields: [{ key: 'apiKey', label: 'API Key', required: true }],
      }),
    ],
  });

  await registry.configure({
    integrationId: 'b:c',
    projectId: 'a',
    environment: 'production',
    credentials: { d: 'secret-one' },
  });
  await registry.configure({
    integrationId: 'c',
    projectId: 'a:b',
    environment: 'production',
    credentials: { d: 'secret-two' },
  });
  assert.equal(
    await registry.resolveCredential('b:c', 'd', { projectId: 'a', environment: 'production' }),
    'secret-one'
  );
  assert.equal(
    await registry.resolveCredential('c', 'd', { projectId: 'a:b', environment: 'production' }),
    'secret-two'
  );

  await assert.rejects(
    () =>
      registry.configure({
        integrationId: 'c',
        projectId: 'a:b',
        environment: 'production',
        permissions: ['integrations:read\r\n'],
      }),
    /control characters/i
  );
  assert.throws(
    () =>
      registry.revokeCredentials({
        integrationId: 'c',
        projectId: 'a:b',
        environment: 'production',
        keys: ['d\x00'],
      }),
    /control characters/i
  );
  const testRes = await registry.testConnection({
    integrationId: 'b:c',
    projectId: 'a',
    environment: 'production',
  });
  assert.equal(testRes.ok, true);

  const rawSecret = 'tok+/=secret&value';
  const encodedSecret = encodeURIComponent(rawSecret);
  await registry.configure({
    integrationId: 'api:query',
    projectId: 'a',
    environment: 'production',
    credentials: { apiKey: rawSecret },
  });
  const apiRes = await registry.executeExternalApi({
    integrationId: 'api:query',
    projectId: 'a',
    environment: 'production',
    url: 'https://api.example.test/data',
    allowedHosts: ['api.example.test'],
    authType: 'api-key',
    authQueryParam: 'key',
    fetch: async () =>
      new Response(
        `{"echo":"${encodedSecret}","__proto__":{"polluted":true},"nested":{"ok":true}}`,
        {
          status: 200,
          headers: {
            'Content-Type': 'Application/JSON; charset=utf-8',
            Cookie: 'sid=abc',
            'X-Api-Key': rawSecret,
            'X-Echo': encodedSecret,
            'X-Custom-Auth': 'keep-me',
          },
        }
      ),
  });
  assert.equal(apiRes.bodyText.includes(encodedSecret), false);
  assert.equal(apiRes.bodyText.includes(rawSecret), false);
  assert.equal(apiRes.headers.cookie, undefined);
  assert.equal(apiRes.headers['x-api-key'], undefined);
  assert.equal(apiRes.headers['x-echo'], '[REDACTED]');
  assert.equal(apiRes.headers['x-custom-auth'], 'keep-me');
  assert.equal(Object.prototype.hasOwnProperty.call(apiRes.bodyJson as object, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.deepEqual((apiRes.bodyJson as { nested: { ok: boolean } }).nested, { ok: true });

  await assert.rejects(() => registry.cleanup(), /hook boom/i);
  assert.deepEqual(cleaned.sort(), ['b:c', 'c']);
  assert.equal(registry.getVaultStats().secretCount, 0);
  assert.equal(registry.getVaultStats().configuredScopes, 0);
});

test('ADR-237: governance isolates audit listeners, enforces TTL=0 no-cache & invalidate(""), rejects control-char secret keys, isolates capability rate-limit buckets, and prevents async quota race', async () => {
  // 1. Audit listener mutation cannot corrupt the retained tamper-evident chain
  const audit = createAuditLog({ maxEvents: 10, signingSecret: 'adr237-hmac-secret' });
  audit.onEvent((ev) => {
    ev.action = 'tampered';
    if (ev.metadata) ev.metadata.role = 'evil';
  });
  audit.record({
    category: 'auth',
    action: 'login',
    outcome: 'allowed',
    metadata: { role: 'user' },
  });
  const asyncEv = await audit.recordAsync({
    category: 'auth',
    action: 'token',
    outcome: 'allowed',
    metadata: { role: 'user' },
  });
  assert.equal(audit.verifyIntegrity().valid, true);
  const cryptoRes = await audit.verifyCryptographicIntegrity({ requireSignatures: false });
  assert.equal(cryptoRes.valid, true);
  assert.equal(cryptoRes.signedCount, 1);
  const retained = audit.query();
  assert.equal(retained[0].action, 'login');
  assert.equal(retained[0].metadata?.role, 'user');
  assert.equal(asyncEv.action, 'token');

  // 2. defaultTtlSeconds: 0 never caches plaintext secrets; invalidate('') preserves cache; control chars rejected
  let reads = 0;
  const noCacheSecrets = createSecretManager({
    defaultTtlSeconds: 0,
    providers: [
      {
        name: 'counting',
        getSecret: () => {
          reads += 1;
          return `secret-v${reads}`;
        },
      },
    ],
  });
  assert.equal((await noCacheSecrets.resolveSecret('API_KEY'))?.reveal(), 'secret-v1');
  assert.equal((await noCacheSecrets.resolveSecret('API_KEY'))?.reveal(), 'secret-v2');
  assert.equal(noCacheSecrets.getStats().cachedCount, 0);
  assert.equal(noCacheSecrets.redactText('leaked secret-v1 and secret-v2'), 'leaked [REDACTED] and [REDACTED]');
  await assert.rejects(() => noCacheSecrets.resolveSecret('API_KEY\r\n'), /control characters/i);

  const cachedSecrets = createSecretManager({
    defaultTtlSeconds: 60,
    providers: [
      {
        name: 'static',
        getSecret: (k) => `val-${k}`,
      },
    ],
  });
  await cachedSecrets.resolveSecret('A');
  assert.equal(cachedSecrets.getStats().cachedCount, 1);
  cachedSecrets.invalidate('');
  assert.equal(cachedSecrets.getStats().cachedCount, 1);
  cachedSecrets.invalidate('   ');
  assert.equal(cachedSecrets.getStats().cachedCount, 1);
  cachedSecrets.invalidate();
  assert.equal(cachedSecrets.getStats().cachedCount, 0);

  // 3. Capability rate-limit key collision isolation & exact unregister bucket cleanup
  const caps = createCapabilityRegistry();
  caps.register({
    id: 'a',
    rateLimit: { maxCalls: 1, windowMs: 60_000 },
    execute: async () => 'a-ok',
  });
  caps.register({
    id: 'a:b',
    rateLimit: { maxCalls: 1, windowMs: 60_000 },
    execute: async () => 'ab-ok',
  });
  assert.equal((await caps.invoke('a', null, { actorId: 'b:c' })).output, 'a-ok');
  assert.equal((await caps.invoke('a:b', null, { actorId: 'c' })).output, 'ab-ok');
  await assert.rejects(() => caps.invoke('a:b', null, { actorId: 'c' }), /rate limit/i);
  caps.unregister('a');
  await assert.rejects(() => caps.invoke('a:b', null, { actorId: 'c' }), /rate limit/i);

  // 4. Async inputSchema validation cannot bypass maxConcurrent quota
  const asyncSchema = {
    '~standard': {
      version: 1 as const,
      vendor: 'test',
      validate: async (value: unknown) => {
        await new Promise((r) => setTimeout(r, 15));
        return { value };
      },
    },
  };
  let releaseExec!: () => void;
  const execGate = new Promise<void>((r) => {
    releaseExec = r;
  });
  caps.register({
    id: 'async:limited',
    maxConcurrent: 1,
    inputSchema: asyncSchema,
    execute: async () => {
      await execGate;
      return 'done';
    },
  });
  const p1 = caps.invoke('async:limited', { n: 1 });
  const p2 = caps.invoke('async:limited', { n: 2 });
  const settledPromise = Promise.allSettled([p1, p2]);
  await new Promise((r) => setTimeout(r, 40));
  releaseExec();
  const settled = await settledPromise;
  const fulfilled = settled.filter((s) => s.status === 'fulfilled');
  const rejected = settled.filter((s) => s.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(String((rejected[0] as PromiseRejectedResult).reason), /concurrency quota/i);
});

test('ADR-238: env/config normalizes secret paths in explain() & diffConfig(), guards UNSAFE_KEYS in interpolateEnv(), and enforces bounded safeJsonParse()', () => {
  // 1. explain() cannot bypass secretPaths redaction via leading/trailing/repeated dots
  const store = createConfigStore({
    schema: v.object({
      custom: v.object({ value: v.string() }),
      meta: v.object({}).passthrough().optional(),
    }),
    defaults: { custom: { value: 'super-secret-value' } },
    secretPaths: ['custom.value'],
    envBindings: {
      meta: { env: 'META_JSON', parser: 'json' },
    },
  });
  for (const variant of ['custom.value', '.custom.value', 'custom..value', 'custom.value.']) {
    const info = store.explain(variant);
    assert.ok(info, `expected explain entry for ${variant}`);
    assert.equal(info.path, 'custom.value');
    assert.equal(info.secret, true);
    assert.equal(info.value, '[REDACTED]');
    assert.equal(info.source, 'default');
  }
  assert.equal(store.explain('custom.__proto__'), null);

  // 2. diffConfig() normalizes secretPaths so '.custom..value' still redacts
  const diffs = diffConfig(
    { custom: { value: 'old-secret' } },
    { custom: { value: 'new-secret' } },
    ['.custom..value']
  );
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].secret, true);
  assert.equal(diffs[0].before, '[REDACTED]');
  assert.equal(diffs[0].after, '[REDACTED]');

  // 3. interpolateEnv() skips unsafe keys and does not resolve __proto__ references
  const unsafeInput = JSON.parse('{"__proto__":{"polluted":true},"SAFE":"ok-${__proto__}"}') as Record<string, string>;
  const interpolated = interpolateEnv(unsafeInput);
  assert.equal(Object.prototype.hasOwnProperty.call(interpolated, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(interpolated.SAFE, 'ok-');

  // 4. Deeply nested JSON env payloads are rejected fail-closed by safeJsonParse()
  const deepJson = `${'{"a":'.repeat(80)}1${'}'.repeat(80)}`;
  assert.throws(() => store.reload({ META_JSON: deepJson }), /invalid JSON/i);
  assert.throws(
    () => defineEnv({ META: v.object({}) }, { META: deepJson }),
    /Invalid environment configuration/i
  );
});

test('ADR-239: adaptRedisLikeCache uses bounded safeJsonParse and strips prototype keys', async () => {
  const store = new Map<string, string>();
  const cache = adaptRedisLikeCache({
    get: async (k) => store.get(k) ?? null,
    set: async (k, v) => {
      store.set(k, v);
    },
    del: async (...keys) => {
      let n = 0;
      for (const k of keys) if (store.delete(k)) n += 1;
      return n;
    },
  });
  store.set('valdevra:safe', '{"ok":true,"__proto__":{"polluted":true}}');
  const parsed = await cache.get<Record<string, unknown>>('safe');
  assert.equal(parsed?.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed ?? {}, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  const deepJson = `${'{"a":'.repeat(80)}1${'}'.repeat(80)}`;
  store.set('valdevra:deep', deepJson);
  assert.equal(await cache.get('deep'), deepJson);
});

test('ADR-240: registerHealthCheck rejects control characters and restoreDraft ignores oversized payloads', () => {
  const app = createValdevraApp({ config: { appName: 'adr-240-app' } });
  assert.throws(
    () => app.registerHealthCheck('db\r\nprobe', async () => ({ ok: true })),
    /non-empty and safe/i
  );

  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };
  mem.set('big-draft', JSON.stringify({ values: { note: 'x'.repeat(1_100_000) } }));
  const form = createForm<{ note: string }>({
    initialValues: { note: 'initial' },
    persistDraft: { key: 'big-draft', storage },
  });
  assert.equal(form.restoreDraft(), false);
  assert.equal(form.getValue('note'), 'initial');
});

test('ADR-241: createRemoteRouteClient().load() blocks 3xx redirects and createStore() caps persisted hydration size', async () => {
  let seenRedirect: RequestRedirect | undefined;
  let cancelled = false;
  const remote = createRemoteRouteClient({
    baseUrl: 'https://app.example.test',
    fetch: async (_url, init) => {
      seenRedirect = init?.redirect;
      return new Response(
        new ReadableStream<Uint8Array>({
          cancel() {
            cancelled = true;
          },
        }),
        { status: 302, headers: { location: 'https://evil.example.test/steal' } }
      );
    },
  });
  await assert.rejects(() => remote.load('/secret'), /Route data redirect \(302\)/i);
  assert.equal(seenRedirect, 'manual');
  assert.equal(cancelled, true);

  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };
  mem.set('big-store', JSON.stringify({ note: 'x'.repeat(1_100_000) }));
  const store = createStore({
    initialState: { note: 'baseline' },
    persistKey: 'big-store',
    storage,
    actions: {
      setNote: (_state, note: string) => ({ note }),
    },
  });
  assert.equal(store.getState().note, 'baseline');
});

test('ADR-246: boundary sibling cleanup, Suspense stream rejection safety, script JSON escaping & percent-encoded fragment scroll', async () => {
  // 1. SiblingBefore inside ErrorBoundary and Suspense leaves zero orphaned nodes on throw/suspend/reset/resolve
  const ebDom = createTestDom();
  const ebHost = ebDom.document.createElement('div') as unknown as DomElementLike;
  const ebFail = signal(true);
  const Thrower = () => {
    if (ebFail.get()) throw new Error('boom-sibling');
    return h('span', null, 'RecoveredChild');
  };
  const mountedEb = mountView(
    ebHost,
    h(
      ErrorBoundary,
      { fallback: (err) => h('p', { 'data-eb': '1' }, `Err:${err.message}`) },
      h('span', null, 'SiblingBefore'),
      h(Thrower, null)
    ),
    { document: ebDom.document as unknown as DomDocumentAdapter }
  );
  assert.equal(ebHost.textContent, 'Err:boom-sibling');
  ebFail.set(false);
  mountedEb.unmount();
  assert.equal(ebHost.childNodes?.length ?? 0, 0);

  const spDom = createTestDom();
  const spHost = spDom.document.createElement('div') as unknown as DomElementLike;
  let resolveSusp!: () => void;
  const pendingPromise = new Promise<void>((res) => {
    resolveSusp = res;
  });
  let suspended = true;
  const Suspender = () => {
    if (suspended) throw pendingPromise;
    return h('span', null, 'ResolvedChild');
  };
  const mountedSp = mountView(
    spHost,
    h(
      Suspense,
      { fallback: h('p', null, 'LoadingSp') },
      h('span', null, 'SiblingBefore'),
      h(Suspender, null)
    ),
    { document: spDom.document as unknown as DomDocumentAdapter }
  );
  assert.equal(spHost.textContent, 'LoadingSp');
  suspended = false;
  resolveSusp();
  await pendingPromise;
  await nextTick();
  assert.equal(spHost.textContent, 'SiblingBeforeResolvedChild');
  mountedSp.unmount();
  assert.equal(spHost.childNodes?.length ?? 0, 0);

  // Throwing initial Show cleans partial component siblings & disposers without leaks
  let leakedDispose = 0;
  const failShowDom = createTestDom();
  const failShowHost = failShowDom.document.createElement('div') as unknown as DomElementLike;
  const PartialShowChild = () => {
    onCleanup(() => {
      leakedDispose += 1;
    });
    return h('span', null, 'PartialShow');
  };
  assert.throws(() => {
    mountView(
      failShowHost,
      h(Show, {
        when: () => true,
        children: [
          h(PartialShowChild, null),
          h(() => {
            throw new Error('show-init-fail');
          }, null),
        ],
      }),
      { document: failShowDom.document as unknown as DomDocumentAdapter }
    );
  }, /show-init-fail/);
  assert.equal(failShowHost.childNodes?.length ?? 0, 0);
  assert.equal(leakedDispose, 1);

  // Keyed <For> LIS new-item throw cleans newly created items cleanly inside ErrorBoundary
  const forDom = createTestDom();
  const forHost = forDom.document.createElement('div') as unknown as DomElementLike;
  const listSig = signal<Array<{ id: string; text: string }>>([
    { id: 'a', text: 'Alpha' },
    { id: 'b', text: 'Beta' },
  ]);
  const mountedFor = mountView(
    forHost,
    h(
      ErrorBoundary,
      { fallback: (err) => h('p', null, `Caught:${err.message}`) },
      h(For<{ id: string; text: string }>, {
        each: () => listSig.get(),
        keyFn: (item) => item.id,
        children: (item) => {
          if (item.id === 'fail') throw new Error('item-create-fail');
          return h('span', null, item.text);
        },
      })
    ),
    { document: forDom.document as unknown as DomDocumentAdapter }
  );
  assert.equal(forHost.textContent, 'AlphaBeta');
  listSig.set([
    { id: 'new1', text: 'NewBefore' },
    { id: 'a', text: 'Alpha' },
    { id: 'fail', text: 'ShouldThrow' },
  ]);
  assert.equal(forHost.textContent, 'Caught:item-create-fail');
  mountedFor.unmount();
  assert.equal(forHost.childNodes?.length ?? 0, 0);

  // 2. renderViewToStream & renderViewToString handle rejecting Suspense without UnhandledPromiseRejection
  let unhandledCount = 0;
  const onUnhandled = () => {
    unhandledCount += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const streamErrors: string[] = [];
    const rejectingPromise = Promise.reject(new Error('stream-boundary-failed'));
    const RejectingView = () => {
      throw rejectingPromise;
    };

    const ssrSync = renderViewToString(
      h(Suspense, { fallback: h('span', null, 'SyncFallback') }, h(RejectingView, null))
    );
    assert.equal(ssrSync.html, '<span>SyncFallback</span>');

    const stream = renderViewToStream(
      h(Suspense, { fallback: h('span', null, 'Wait') }, h(RejectingView, null)),
      {
        onError: (err) => streamErrors.push(err.message),
      }
    );
    const reader = stream.getReader();
    let streamedHtml = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      streamedHtml += new TextDecoder().decode(value);
    }
    assert.ok(streamedHtml.includes('data-vwf-stream-error="true"'));
    assert.ok(streamedHtml.includes('stream-boundary-failed'));
    assert.equal(streamedHtml.includes('[object Promise]'), false);
    assert.deepEqual(streamErrors, ['stream-boundary-failed']);

    // Also verify early stream cancellation on rejecting boundary never leaks UnhandledPromiseRejection
    let triggerLateReject!: (err: Error) => void;
    const lateReject = new Promise<never>((_res, rej) => {
      triggerLateReject = rej;
    });
    const cancelledStream = renderViewToStream(
      h(
        Suspense,
        { fallback: h('span', null, 'CancelWait') },
        h(() => {
          throw lateReject;
        }, null)
      )
    );
    const cancelReader = cancelledStream.getReader();
    await cancelReader.read();
    await cancelReader.cancel('consumer-aborted');
    triggerLateReject(new Error('late-cancel-rejection'));
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandledCount, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  // 3. renderValdevraPage, renderSsrDocument, and defineIsland script JSON escaping parity
  const { renderSsrDocument } = await import('../../../src/valdevra/ssr.ts');
  const { defineIsland } = await import('../../../src/valdevra/streaming.ts');
  const payload = { danger: '</script>&\u2028\u2029' };
  const pageHtml = renderValdevraPage({
    title: 'Escape Parity',
    body: h('p', null, 'ok'),
    state: payload,
  });
  const docHtml = renderSsrDocument({
    title: 'SSR Parity',
    bodyHtml: '<p>ok</p>',
    state: payload,
  });
  const islandHtml = defineIsland('EscIsland', payload, '<span>fb</span>').html;
  for (const html of [pageHtml, docHtml]) {
    assert.ok(html.includes('\\u003c/script\\u003e\\u0026\\u2028\\u2029'));
    assert.equal(html.includes('danger":"</script>'), false);
  }
  assert.ok(islandHtml.includes('\\u003c/script\\u003e'));
  assert.ok(islandHtml.includes('\\u0026'));

  // 4. bindBrowserRouter decodes percent-encoded fragment hashes safely and ignores malformed encodings
  const routerMod = await import('../../../src/valdevra/router.ts');
  const scrolledTargets: string[] = [];
  const windowScrolls: Array<[number, number]> = [];
  const docClickListeners: Array<(ev: BrowserMouseEventLike) => void> = [];
  const fakeWin: BrowserWindowLike = {
    location: {
      origin: 'https://app.example.test',
      pathname: '/',
      search: '',
      hash: '',
    },
    history: {
      state: null,
      pushState: () => {},
      replaceState: () => {},
      back: () => {},
      forward: () => {},
    },
    document: {
      title: '',
      getElementById: (id: string) =>
        id === 'section one'
          ? {
              tagName: 'DIV',
              scrollIntoView: () => scrolledTargets.push(id),
              getAttribute: () => null,
            }
          : null,
      addEventListener: (type, listener) => {
        if (type === 'click') docClickListeners.push(listener as (ev: BrowserMouseEventLike) => void);
      },
      removeEventListener: () => {},
    },
    scrollX: 0,
    scrollY: 0,
    scrollTo: (x: number, y: number) => windowScrolls.push([x, y]),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const hashRouter = routerMod.createRouter([
    routerMod.defineTypedRoute({ path: '/' }),
    routerMod.defineTypedRoute({ path: '/docs' }),
  ]);
  const routerBinding = routerMod.bindBrowserRouter(hashRouter, { window: fakeWin });
  const clickLink = (href: string) => {
    for (const listener of docClickListeners) {
      listener({
        button: 0,
        defaultPrevented: false,
        preventDefault: () => {},
        target: {
          tagName: 'A',
          getAttribute: (name: string) => (name === 'href' ? href : null),
        },
      });
    }
  };
  clickLink('/docs#section%20one');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(scrolledTargets, ['section one']);
  clickLink('/#%E0%A4%A');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(windowScrolls.length >= 1, true);
  routerBinding.unbind();
});

test('@valdevra/core ADR-248: compiler skips unsafe define/alias entries & CSRF/upload-mime guards enforce control-char and whitespace rules', () => {
  const unsafeDefine: Record<string, string> = {};
  Object.defineProperty(unsafeDefine, '__proto__', { value: 'evil()', enumerable: true });
  unsafeDefine['__VWF_SAFE__'] = 'ok';
  unsafeDefine['BAD\r\nKEY'] = 'evil';

  const compiled = compileValdevraSource({
    file: 'src/app.ts',
    source: 'export const a = __VWF_SAFE__; export const p = __proto__;',
    define: unsafeDefine,
  });
  assert.ok(compiled.code.includes('"ok"'));
  assert.equal(compiled.code.includes('evil()'), false);

  const unsafeAliases: Record<string, string> = {};
  Object.defineProperty(unsafeAliases, '__proto__', { value: './evil-proto', enumerable: true });
  unsafeAliases['@bad\n'] = './evil-control';
  unsafeAliases['@good/*'] = './lib/*';
  const proj = compileValdevraProject({
    entry: 'src/main.ts',
    aliases: unsafeAliases,
    modules: [
      { file: 'src/main.ts', source: `import { v } from '@good/util'; import { b } from '@bad\\n'; export const out = [v, b];` },
      { file: 'src/lib/util.ts', source: `export const v = 42;` },
    ],
  });
  const combinedAssetCode = proj.assets.map((a) => a.code).join('\n');
  assert.equal(proj.manifest.entry, 'src/main.ts');
  assert.equal(
    proj.manifest.diagnostics.some((d) => d.code === 'VWF_UNRESOLVED_IMPORT'),
    false
  );
  assert.equal(combinedAssetCode.includes('evil-control'), false);
  assert.equal(combinedAssetCode.includes('evil-proto'), false);

  assert.throws(
    () => createCsrfTokenManager({ cookieName: 'csrf\x1fbad' }),
    ValdevraSecurityError
  );
  const csrf = createCsrfTokenManager({ secret: 'secret_0123456789abcdef0123456789ab' });
  assert.throws(
    () => csrf.issueCookieHeader('tok.1.sub.sig', { path: '/app\x08evil' }),
    ValdevraSecurityError
  );

  const pngValid = validateUploadFile({
    filename: 'logo.png',
    declaredMime: 'image/png',
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    allowedMimes: ['  image/png  '],
  });
  assert.equal(pngValid.valid, true);
});

test('@valdevra/core ADR-258: unwrapped Suspense timeout renders alert instead of uncaught async throw', async () => {
  const dom = createTestDom();
  let resolveLate!: () => void;
  const gate = new Promise<void>((resolve) => {
    resolveLate = resolve;
  });
  let ready = false;
  const PendingChild = defineComponent(() => {
    if (!ready) throw gate;
    return h('span', null, 'late-resolved');
  });

  const uncaught: unknown[] = [];
  const onUncaught = (err: unknown) => {
    uncaught.push(err);
  };
  process.on('uncaughtException', onUncaught);

  const handle = mountView(
    dom.root,
    h(Suspense, {
      timeoutMs: 15,
      fallback: h('span', null, 'loading'),
      children: h(PendingChild, null),
    }),
    { document: dom.document }
  );

  try {
    await new Promise((resolve) => setTimeout(resolve, 60));
    const alertEl = dom.root.querySelector('[data-vwf-suspense-timeout="true"]');
    assert.equal(uncaught.length, 0);
    assert.ok(alertEl, `Expected alert element, got text: ${dom.root.textContent}`);
    assert.equal(alertEl.getAttribute?.('role'), 'alert');
    assert.ok(
      alertEl.textContent.includes('Suspense boundary timed out after 15ms'),
      alertEl.textContent
    );

    // Late promise settlement after timeout must not overwrite the alert state.
    ready = true;
    resolveLate();
    await gate;
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(dom.root.textContent.includes('late-resolved'), false);
    assert.ok(dom.root.querySelector('[data-vwf-suspense-timeout="true"]'));
  } finally {
    process.removeListener('uncaughtException', onUncaught);
    handle.unmount();
  }
});

test('@valdevra/core ADR-258: renderViewToStream cancel() wakes pending boundary timers immediately', async () => {
  const never = new Promise<void>(() => {});
  const NeverChild = defineComponent(() => {
    throw never;
  });
  const errors: unknown[] = [];
  const stream = renderViewToStream(
    h(Suspense, {
      fallback: h('span', null, 'pending'),
      children: h(NeverChild, null),
    }),
    {
      timeoutMs: 60_000,
      onError: (err) => errors.push(err),
    }
  );
  const reader = stream.getReader();
  const firstChunk = await reader.read();
  assert.equal(firstChunk.done, false);
  const initialHtml = new TextDecoder().decode(firstChunk.value);
  assert.ok(initialHtml.includes('pending'), initialHtml);

  const startedAt = Date.now();
  await reader.cancel('consumer-gone');
  const elapsedMs = Date.now() - startedAt;
  assert.ok(elapsedMs < 1000, `Expected immediate cancel, took ${elapsedMs}ms`);
  assert.equal(errors.length, 0);

  // Confirm reader is terminated after cancel
  const afterCancel = await reader.read();
  assert.equal(afterCancel.done, true);
});

test('@valdevra/core ADR-259: createTestSuite floors fractional timeoutMs and clamps oversized timeouts', async () => {
  const suite = createTestSuite('ADR-259 Timeout Suite');
  suite.test(
    'fractional timeout floors to integer ms',
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    },
    { timeoutMs: 15.9 }
  );
  const report = await suite.run();
  assert.equal(report.failed, 1);
  const errMsg = report.cases[0]?.error ?? '';
  assert.ok(errMsg.includes('Test timed out after 15ms'), errMsg);

  const origSetTimeout = globalThis.setTimeout;
  const delays: number[] = [];
  globalThis.setTimeout = ((fn: Parameters<typeof setTimeout>[0], delay?: number, ...args: unknown[]) => {
    delays.push(delay ?? 0);
    return origSetTimeout(fn, delay, ...(args as []));
  }) as typeof setTimeout;
  try {
    const bigSuite = createTestSuite('ADR-259 Clamp Suite');
    bigSuite.test('oversized timeout clamps', () => {}, { timeoutMs: 9_999_999_999.4 });
    const bigReport = await bigSuite.run();
    assert.equal(bigReport.passed, 1);
    assert.deepEqual(delays, [2_147_483_647]);
  } finally {
    globalThis.setTimeout = origSetTimeout;
  }
});

test('@valdevra/core ADR-262: htmlInternals.ts owns the sole 3-key UNSAFE_KEYS Set across src/valdevra/', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { UNSAFE_KEYS } = await import('../../../src/valdevra/htmlInternals.ts');

  assert.deepEqual([...UNSAFE_KEYS], ['__proto__', 'constructor', 'prototype']);
  assert.equal(UNSAFE_KEYS.has('__proto__'), true);
  assert.equal(UNSAFE_KEYS.has('constructor'), true);
  assert.equal(UNSAFE_KEYS.has('prototype'), true);
  assert.equal(UNSAFE_KEYS.has('host'), false);

  const rootDir = fileURLToPath(new URL('../../../src/valdevra', import.meta.url));
  const exactThreeKeyMatches: string[] = [];
  const allMatches: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
        const text = fs.readFileSync(fullPath, 'utf8');
        const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
        if (/new\s+Set\(\s*\[[^\]]*['"]__proto__['"][^\]]*\]\s*\)/.test(text)) {
          allMatches.push(rel);
        }
        if (
          /new\s+Set\(\s*\[\s*['"]__proto__['"]\s*,\s*['"]constructor['"]\s*,\s*['"]prototype['"]\s*,?\s*\]\s*\)/.test(
            text
          )
        ) {
          exactThreeKeyMatches.push(rel);
        }
      }
    }
  };
  walk(rootDir);
  allMatches.sort();
  exactThreeKeyMatches.sort();
  assert.deepEqual(exactThreeKeyMatches, ['htmlInternals.ts']);
  assert.deepEqual(allMatches, ['codegen.ts', 'htmlInternals.ts', 'openapi.ts']);
});

test('@valdevra/core ADR-263: registerHealthCheck rejects untrimmed control chars and htmlInternals owns shared RFC/CSS regexes', async () => {
  const app = createValdevraApp({ config: { appName: 'adr-263-health-guard' } });
  for (const badName of ['db\n', '\rdb', '\tdb', 'db\u0000', '  ', '__proto__', 'constructor', 'prototype']) {
    assert.throws(
      () => app.registerHealthCheck(badName, () => true),
      (err: unknown) => err instanceof VwfLifecycleError && err.code === 'INVALID_HEALTH_CHECK',
      `Expected registerHealthCheck to reject ${JSON.stringify(badName)}`
    );
  }
  app.registerHealthCheck('  db-ready  ', () => true);

  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { HTTP_HEADER_TOKEN_RE, CSS_PROP_NAME_RE, UNSAFE_CSS_RE, CONTROL_CHAR_RE } = await import(
    '../../../src/valdevra/htmlInternals.ts'
  );
  assert.equal(HTTP_HEADER_TOKEN_RE.test('x-valdevra-key'), true);
  assert.equal(HTTP_HEADER_TOKEN_RE.test('bad header'), false);
  assert.equal(CSS_PROP_NAME_RE.test('--accent-1'), true);
  assert.equal(CSS_PROP_NAME_RE.test('color;bad'), false);
  assert.equal(UNSAFE_CSS_RE.test('expression(alert(1))'), true);
  assert.equal(UNSAFE_CSS_RE.test('#fff'), false);
  assert.equal(CONTROL_CHAR_RE.test('ok'), false);
  assert.equal(CONTROL_CHAR_RE.test('bad\n'), true);

  const rootDir = fileURLToPath(new URL('../../../src/valdevra', import.meta.url));
  const reOwners: string[] = [];
  const inlineProtoChecks: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
        const text = fs.readFileSync(fullPath, 'utf8');
        const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
        if (
          /const\s+[A-Z0-9_]*(?:HTTP_HEADER_TOKEN|UNSAFE_[A-Z_]*CSS|CSS_PROP_NAME|CONTROL_CHAR)[A-Z0-9_]*_RE\s*=/.test(
            text
          )
        ) {
          reOwners.push(rel);
        }
        if (/===\s*['"]__proto__['"]/.test(text)) {
          inlineProtoChecks.push(rel);
        }
      }
    }
  };
  walk(rootDir);
  reOwners.sort();
  inlineProtoChecks.sort();
  assert.deepEqual(reOwners, ['codegen.ts', 'htmlInternals.ts']);
  assert.deepEqual(inlineProtoChecks, ['codegen.ts', 'config.ts', 'openapi.ts']);
});

test('ADR-264: SafeWire deserializeWireData validates scalar tags strictly and blocks untrimmed URL control chars & oversized BigInt/RegExp', () => {
  // Valid roundtrip still works
  const encoded = serializeWireData({
    big: 12345678901234567890n,
    when: new Date('2026-12-26T00:00:00.000Z'),
    url: new URL('https://valdevra.dev/docs'),
    re: /^valdevra$/i,
    bytes: new Uint8Array([1, 2, 3]),
  });
  const decoded = deserializeWireData<{
    big: bigint;
    when: Date;
    url: URL;
    re: RegExp;
    bytes: Uint8Array;
  }>(encoded);
  assert.equal(decoded.big, 12345678901234567890n);
  assert.equal(decoded.url.href, 'https://valdevra.dev/docs');
  assert.equal(decoded.re.test('VALDEVRA'), true);
  assert.deepEqual(Array.from(decoded.bytes), [1, 2, 3]);

  const expectDecodeError = (pool: unknown[]) => {
    assert.throws(
      () => deserializeWireData({ $vwf: 1, pool }),
      (err: unknown) => err instanceof ValdevraDataError && err.code === 'WIRE_DECODE_ERROR'
    );
  };

  // Untrimmed control chars in $URL and non-string $URL
  expectDecodeError([['$URL', 'https://valdevra.dev/\n']]);
  expectDecodeError([['$URL', '\thttps://valdevra.dev/']]);
  expectDecodeError([['$URL', 12345]]);
  // Oversized or non-string $BigInt
  expectDecodeError([['$BigInt', '9'.repeat(1025)]]);
  expectDecodeError([['$BigInt', 42]]);
  // Non-string $Date and $Bytes
  expectDecodeError([['$Date', 1700000000]]);
  expectDecodeError([['$Bytes', 1234]]);
  // Oversized, non-string, or bad-flags $RegExp
  expectDecodeError([['$RegExp', 'a'.repeat(2049), '']]);
  expectDecodeError([['$RegExp', 123, '']]);
  expectDecodeError([['$RegExp', 'abc', 'zz']]);
  expectDecodeError([['$RegExp', 'abc', 123]]);
});

test('ADR-265: createLiveReloadScript closes EventSource on pagehide and extractSeoMetadataFromHtml sanitizes JSON-LD', async () => {
  const hmrScript = createLiveReloadScript({ ssePath: '/__valdevra/hmr' });
  assert.ok(hmrScript.includes('window.addEventListener("pagehide",function(){es.close();});'));

  const { extractSeoMetadataFromHtml } = await import('../../../src/valdevra/seoA11y.ts');
  const htmlWithUnsafeJsonLd = [
    '<!doctype html><html><head>',
    '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Safe","__proto__":{"polluted":true},"nested":{"constructor":{"prototype":{"x":1}}}}</script>',
    `<script type="application/ld+json">${'{"a":'.repeat(35)}1${'}'.repeat(35)}</script>`,
    '</head><body></body></html>',
  ].join('');
  const extracted = extractSeoMetadataFromHtml(htmlWithUnsafeJsonLd);
  assert.equal(extracted.jsonLd?.length, 1);
  const entry = extracted.jsonLd![0] as Record<string, unknown>;
  assert.equal(entry.headline, 'Safe');
  assert.equal(Object.prototype.hasOwnProperty.call(entry, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(
    Object.prototype.hasOwnProperty.call(entry.nested as Record<string, unknown>, 'constructor'),
    false
  );
});

test('ADR-269: parseTracestate and formatTracestate reject untrimmed control characters before trim()', () => {
  assert.deepEqual(parseTracestate('vendor=ok\r\n'), []);
  assert.deepEqual(parseTracestate('\tvendor=ok,bad=\x0bval,bad2=v\n,good=v2'), [
    { key: 'good', value: 'v2' },
  ]);
  assert.equal(
    formatTracestate([
      { key: 'vendor\r\n', value: '1' },
      { key: 'ok', value: 'v\n' },
      { key: '\ttab', value: '1' },
      { key: ' bad ', value: '1\x0b' },
      { key: ' good ', value: ' 2 ' },
    ]),
    'good=2'
  );
});

test('ADR-270: parseTraceparentDetailed, createRequestSigner.verify, and router CSRF reject untrimmed control chars', async () => {
  const validTp = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
  assert.ok(parseTraceparentDetailed(validTp));
  assert.equal(parseTraceparentDetailed(`${validTp}\r\n`), null);
  assert.equal(parseTraceparentDetailed(`\t${validTp}`), null);

  const signer = createRequestSigner({ secret: 'adr270-signing-secret-at-least-32!!', toleranceMs: 60_000 });
  const nowMs = Date.now();
  const signed = await signer.sign('hello', nowMs);
  assert.equal((await signer.verify({ payload: 'hello', headerValue: signed.headerValue, nowMs })).valid, true);
  const badSig = await signer.verify({
    payload: 'hello',
    headerValue: `${signed.headerValue}\r\n`,
    nowMs,
  });
  assert.equal(badSig.valid, false);
  assert.match(badSig.reason ?? '', /invalid signature header/i);

  const csrfRouter = createRouter([{ path: '/act', action: async () => ({ ok: true }) }]);
  const handler = createRouteRequestHandler(csrfRouter, { trustProxy: true });
  const fakeReq = {
    url: 'https://app.example/act',
    method: 'POST',
    headers: {
      get: (k: string) => {
        const lower = k.toLowerCase();
        if (lower === 'origin') return 'https://app.example';
        if (lower === 'x-forwarded-host') return 'app.example\r\n';
        if (lower === 'accept') return 'application/json';
        return null;
      },
    },
  } as unknown as Request;
  const blocked = await handler(fakeReq);
  assert.equal(blocked.status, 403);
});

test('ADR-273: isSafeRedirectTarget ignores allowedOrigins entries containing control chars', () => {
  assert.equal(
    isSafeRedirectTarget('https://trusted.valdevra.dev/cb', {
      allowedOrigins: ['https://trusted.valdevra.dev\r\n'],
    }),
    false
  );
  assert.equal(
    isSafeRedirectTarget('https://trusted.valdevra.dev/cb', {
      allowedOrigins: ['\thttps://trusted.valdevra.dev'],
    }),
    false
  );
  assert.equal(
    isSafeRedirectTarget('https://trusted.valdevra.dev/cb', {
      allowedOrigins: [' https://trusted.valdevra.dev/ '],
    }),
    true
  );
});

test('ADR-276: createActionHandler emits Allow on 405 and ignores control-char allowedOrigins', async () => {
  const act = defineAction({
    id: 'updateItem',
    method: 'PUT',
    handler: async () => ({ updated: true }),
  });
  const registry = createActionRegistry({
    actions: [act],
  });
  const handler = createActionHandler(registry, {
    allowedOrigins: ['https://trusted.valdevra.dev\r\n', ' https://ok.valdevra.dev/ '],
  });

  const methodMismatch = await handler(
    new Request('https://app.valdevra.dev/_valdevra/actions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'updateItem',
        origin: 'https://app.valdevra.dev',
      },
      body: '{}',
    })
  );
  assert.equal(methodMismatch.status, 405);
  assert.equal(methodMismatch.headers.get('allow'), 'PUT');

  const blockedOrigin = await handler(
    new Request('https://app.valdevra.dev/_valdevra/actions', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'updateItem',
        origin: 'https://trusted.valdevra.dev',
      },
      body: '{}',
    })
  );
  assert.equal(blockedOrigin.status, 403);

  const allowedOrigin = await handler(
    new Request('https://app.valdevra.dev/_valdevra/actions', {
      method: 'PUT',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-valdevra-action': 'updateItem',
        origin: 'https://ok.valdevra.dev',
      },
      body: '{}',
    })
  );
  assert.equal(allowedOrigin.status, 200);
});

test('ADR-287: createRouteRequestHandler emits Allow: GET, HEAD on 405 when route lacks action', async () => {
  const r = createRouter([
    defineTypedRoute({
      path: '/read-only',
      loader: async () => ({ ok: true }),
      renderPage: () => '<p>Read only</p>',
    }),
  ]);
  const handler = createRouteRequestHandler(r);
  const res = await handler(
    new Request('https://valdevra.test/read-only', {
      method: 'POST',
      headers: {
        origin: 'https://valdevra.test',
        host: 'valdevra.test',
        'content-type': 'application/json',
      },
      body: '{}',
    })
  );
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
});

test('ADR-288: createActionHandler serves HEAD on manifest route and includes HEAD in 405 Allow', async () => {
  const registry = createActionRegistry({
    actions: [
      defineAction({
        id: 'ping',
        handler: async () => ({ ok: true }),
      }),
    ],
  });
  const handler = createActionHandler(registry);

  const headRes = await handler(
    new Request('https://app.valdevra.dev/_valdevra/actions', { method: 'HEAD' })
  );
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), '');
  assert.equal(headRes.headers.get('cache-control'), 'no-store');
  assert.match(headRes.headers.get('content-type') ?? '', /application\/json/i);

  const optRes = await handler(
    new Request('https://app.valdevra.dev/_valdevra/actions', { method: 'OPTIONS' })
  );
  assert.equal(optRes.status, 405);
  assert.equal(optRes.headers.get('allow'), 'GET, HEAD, POST, PUT, PATCH, DELETE');
});

test('ADR-289: tracingMiddleware normalizes lowercase HTTP method casing', async () => {
  const { tracingMiddleware } = await import('../../../src/valdevra/telemetry.ts');
  const tracer = createTracer();
  const metrics = createMetricsRegistry();
  const mw = tracingMiddleware(tracer, metrics);
  const ctx = {
    req: { method: 'get', path: '/items', headers: {} },
    res: { status: 200, headers: {}, body: undefined },
    state: {} as Record<string, unknown>,
  };
  await mw.handler(ctx as never, async () => {});
  const recent = tracer.getTraces().find((r) => r.traceId === ctx.state.traceId)!;
  assert.ok(recent);
  assert.equal(recent.spans[0].name, 'GET /items');
  assert.equal(recent.spans[0].attributes['http.method'], 'GET');
  assert.ok(metrics.getHistogram('GET /items').count >= 1);
});

test('ADR-293: request signer headers, SRI integrity, and currency codes reject untrimmed control chars and smuggling', async () => {
  const signer = createRequestSigner({ secret: 'adr-293-signing-secret', toleranceMs: 60_000 });
  const now = 1_700_000_000_000;
  const payload = '{"event":"ok"}';
  const signed = await signer.sign(payload, now);

  assert.equal((await signer.verify({ payload, headerValue: signed.headerValue, nowMs: now })).valid, true);

  const badHeaders = [
    `${signed.headerValue}\n`,
    `\r${signed.headerValue}`,
    `t=${now}\0,v1=${signed.signature}`,
    `t=,v1=${signed.signature}`,
    `t=0x${now.toString(16)},v1=${signed.signature}`,
    `t=1e12,v1=${signed.signature}`,
    `t=${now},t=${now},v1=${signed.signature}`,
    `t=${now},v1=${signed.signature},v1=${signed.signature}`,
    `t=${now},v1=`,
    `t=9999999999999999999999,v1=${signed.signature}`,
  ];
  for (const headerValue of badHeaders) {
    const res = await signer.verify({ payload, headerValue, nowMs: now });
    assert.equal(res.valid, false, `Expected invalid for header: ${JSON.stringify(headerValue)}`);
    assert.equal(res.reason, 'Invalid signature header');
  }
  const nonStringHeader = await signer.verify({
    payload,
    headerValue: 123 as unknown as string,
    nowMs: now,
  });
  assert.equal(nonStringHeader.valid, false);
  assert.equal(nonStringHeader.reason, 'Invalid signature header');

  const validSri = 'sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC';
  const hintTags = renderResourceHintTags([
    { rel: 'preload', href: '/app.js', as: 'script', integrity: validSri },
    { rel: 'preload', href: '/bad1.js', as: 'script', integrity: `${validSri}\n` },
    { rel: 'preload', href: '/bad2.js', as: 'script', integrity: `\r${validSri}` },
  ]);
  const tagLines = hintTags.split('\n').map((l) => l.trim());
  assert.ok(tagLines[0].includes(`integrity="${validSri}"`));
  assert.ok(tagLines[1].includes('href="/bad1.js"') && !tagLines[1].includes('integrity='));
  assert.ok(tagLines[2].includes('href="/bad2.js"') && !tagLines[2].includes('integrity='));

  const i18n = createI18n({ defaultLocale: 'en', messages: { en: { hello: 'Hello' } } });
  assert.ok(i18n.formatCurrency(10, 'USD', 'en-US').includes('10'));
  assert.throws(() => i18n.formatCurrency(10, 'USD\n', 'en-US'), RangeError);
  assert.throws(() => i18n.formatCurrency(10, '\rEUR', 'en-US'), RangeError);
  assert.throws(() => i18n.formatCurrency(10, 123 as unknown as string, 'en-US'), RangeError);
});

test('ADR-294: shared FNV-1a helpers, preload SRI validation, and normalizeLocale control-char hardening', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fnv1a, fnv1aHex } = await import('../../../src/valdevra/runtimeInternals.ts');
  const { buildAssetManifest, renderAssetPreloadTags } = await import('../../../src/valdevra/styles.ts');
  const { normalizeLocale } = await import('../../../src/valdevra/i18n.ts');
  const { computeWeakEtag } = await import('../../../src/valdevra/edgeHttp.ts');

  // fnv1a / fnv1aHex match exact known test vectors for both string and Uint8Array
  assert.equal(fnv1aHex(''), '811c9dc5');
  assert.equal(fnv1aHex('foobar'), 'bf9cf968');
  assert.equal(fnv1aHex(new TextEncoder().encode('foobar')), 'bf9cf968');
  assert.equal(fnv1a('foobar'), 0xbf9cf968);
  assert.equal(computeWeakEtag('foobar'), 'W/"6-bf9cf968"');

  // renderAssetPreloadTags omits invalid or control-char integrity attributes and trims valid SRI
  const validSri = 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=';
  const manifest = buildAssetManifest([
    { path: 'ok.css', content: 'a{}', preload: true, integrity: ` ${validSri} ` },
    { path: 'bad-ctrl.css', content: 'b{}', preload: true, integrity: `${validSri}\n` },
    { path: 'bad-algo.css', content: 'c{}', preload: true, integrity: 'fnv1a-12345678' },
  ]);
  const preloadLines = renderAssetPreloadTags(manifest).split('\n');
  assert.equal(preloadLines.length, 3);
  assert.ok(preloadLines[0].includes(`integrity="${validSri}"`));
  assert.ok(!preloadLines[1].includes('integrity='));
  assert.ok(!preloadLines[2].includes('integrity='));

  // normalizeLocale rejects non-string and embedded ASCII control characters
  assert.equal(normalizeLocale('pt_br'), 'pt-BR');
  assert.equal(normalizeLocale('en\x00-US'), 'en');
  assert.equal(normalizeLocale('fr\r\nX-Inject: 1'), 'en');
  assert.equal(normalizeLocale(123 as unknown as string), 'en');

  // Single-source invariants: no duplicate inline FNV-1a loops outside runtimeInternals.ts
  const root = process.cwd();
  const dedupedFiles = [
    'src/valdevra/styles.ts',
    'src/valdevra/ssr.ts',
    'src/valdevra/edgeHttp.ts',
    'src/valdevra/rsc.ts',
    'src/valdevra/store.ts',
    'src/valdevra/staticRender.ts',
  ];
  for (const rel of dedupedFiles) {
    const src = fs.readFileSync(path.resolve(root, rel), 'utf8');
    assert.ok(!/2166136261|0x811c9dc5|16777619|0x01000193/.test(src), `Found inline FNV-1a constant in ${rel}`);
  }
  const rscSrc = fs.readFileSync(path.resolve(root, 'src/valdevra/rsc.ts'), 'utf8');
  assert.ok(!/function setProp\(/.test(rscSrc), 'rsc.ts should reuse setOwn from runtimeInternals.ts');
});

test('ADR-295: shared setSafeOwn consolidation, strict action CSRF base64url decoding, and cloudArtifacts base64 reuse', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { setSafeOwn } = await import('../../../src/valdevra/runtimeInternals.ts');
  const { createActionCsrfManager } = await import('../../../src/valdevra/data.ts');

  // setSafeOwn ignores empty and prototype-polluting keys while defining safe own keys
  const target: Record<string, unknown> = {};
  setSafeOwn(target, '', 'empty');
  setSafeOwn(target, '__proto__', { polluted: true });
  setSafeOwn(target, 'constructor', 'bad');
  setSafeOwn(target, 'prototype', 'bad');
  setSafeOwn(target, 'ok', 'value');
  assert.deepEqual(Object.keys(target), ['ok']);
  assert.equal(target.ok, 'value');
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // createActionCsrfManager rejects malleated base64url tokens containing standard base64 chars or whitespace
  const csrf = createActionCsrfManager({ secret: 'adr-295-csrf-secret', ttlSec: 300 });
  let tokenUserId = 'user-1';
  let token = await csrf.issueToken(tokenUserId);
  assert.equal(await csrf.verifyToken(token, tokenUserId), true);
  let [body, sig] = token.split('.');
  for (let i = 0; i < 64 && !/[-_]/.test(sig); i++) {
    tokenUserId = `user-${i + 2}`;
    token = await csrf.issueToken(tokenUserId);
    [body, sig] = token.split('.');
  }
  assert.equal(await csrf.verifyToken(token, tokenUserId), true);
  assert.equal(await csrf.verifyToken(`${body}.${sig}=`, tokenUserId), false);
  assert.equal(await csrf.verifyToken(`${body}.${sig} `, tokenUserId), false);
  assert.ok(/[-_]/.test(sig), 'Expected at least one URL-safe signature containing - or _');
  assert.equal(await csrf.verifyToken(`${body}.${sig.replace(/-/g, '+').replace(/_/g, '/')}`, tokenUserId), false);
  assert.equal(await csrf.verifyToken(`${body} .${sig}`, tokenUserId), false);
  assert.equal(await csrf.verifyToken(`a.${sig}`, tokenUserId), false);
  // Guarantee a token with + or / normalization cannot pass even when constructed directly
  assert.equal(await csrf.verifyToken(`${body}+.${sig}`, tokenUserId), false);

  // Single-source invariants across the 6 refactored modules
  const root = process.cwd();
  const dedupedSetSafe = [
    'src/valdevra/ssr.ts',
    'src/valdevra/testHttp.ts',
    'src/valdevra/graphql.ts',
    'src/valdevra/edgeHttp.ts',
    'src/valdevra/staticRender.ts',
    'src/valdevra/cloudArtifacts.ts',
  ];
  for (const rel of dedupedSetSafe) {
    const src = fs.readFileSync(path.resolve(root, rel), 'utf8');
    assert.ok(
      !/function (setSafeStringProp|setSafeTestHttpProp|setSafeGraphqlField|setSafeEdgeProperty|setSafeStaticRecord|setSafeCloudHeader)\(/.test(src),
      `Found duplicate setSafe* helper in ${rel}`
    );
  }
  const cloudSrc = fs.readFileSync(path.resolve(root, 'src/valdevra/cloudArtifacts.ts'), 'utf8');
  assert.ok(cloudSrc.includes('encodeBytesToBase64(utf8.encode(str))'), 'cloudArtifacts.ts should reuse encodeBytesToBase64');
});

test('ADR-304: governance createSecretManager redacts sticky (/y and /gy) patterns after index 0', async () => {
  const { createSecretManager } = await import('../../../src/valdevra/governance.ts');
  const sticky = /sk_sticky_[a-z0-9]+/y;
  const stickyGlobal = /sk_gy_[a-z0-9]+/gy;
  const secrets = createSecretManager({ redactPatterns: [sticky, stickyGlobal] });
  const redacted = secrets.redactText('prefix sk_sticky_abc123 mid sk_gy_xyz789 end sk_sticky_def456');
  assert.equal(redacted, 'prefix [REDACTED] mid [REDACTED] end [REDACTED]');
});

test('ADR-305: router/data reject decoded control characters and compiler strips sticky regex flags', async () => {
  // 1. router parseSearchParams rejects ASCII control characters in both raw and URLSearchParams inputs
  const parsedRaw = parseSearchParams('ok=yes&bad%0akey=1&badval=hi%00there&tab=a%09b');
  assert.deepEqual(parsedRaw, { ok: 'yes' });
  const parsedObj = parseSearchParams(new URLSearchParams([['ok', '1'], ['bad\n', '2'], ['v', 'x\x00y']]));
  assert.deepEqual(parsedObj, { ok: '1' });

  // 2. router route matching rejects decoded control characters in :param, :opt?, and *wildcard
  const r = createRouter([
    defineTypedRoute({ path: '/users/:id', loader: () => ({ view: 'u' }) }),
    defineTypedRoute({ path: '/docs/:slug?', loader: () => ({ view: 'd' }) }),
    defineTypedRoute({ path: '/files/*rest', loader: () => ({ view: 'f' }) }),
  ]);
  assert.equal((await r.resolveRequest('/users/alice%00bob')).status, 'not_found');
  assert.equal((await r.resolveRequest('/docs/page%0aname')).status, 'not_found');
  assert.equal((await r.resolveRequest('/files/dir/file%0d.txt')).status, 'not_found');
  assert.equal((await r.resolveRequest('/users/alice')).status, 'matched');

  // 3. data safeDecodeUriSegment rejects decoded control characters in action handler path routing
  const actReg = createActionRegistry({
    actions: [defineAction({ id: 'okAct', method: 'POST', handler: async () => ({ ok: true }) })],
  });
  const actHandler = createActionHandler(actReg, { requireCsrf: false });
  const ctrlActRes = await actHandler(
    new Request('https://app.valdevra.dev/_valdevra/actions/okAct%00evil', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
  );
  assert.ok(ctrlActRes.status === 400 || ctrlActRes.status === 404);

  // 4. compiler replaceMatchedMaskPositions strips sticky y flag
  const fs = await import('node:fs');
  const path = await import('node:path');
  const compilerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/valdevra/compiler.ts'), 'utf8');
  assert.ok(compilerSrc.includes("pattern.flags.replace(/[gy]/g, '')}g"));
});

test('ADR-306: createJobQueue clamps huge finite delayMs to ECMAScript max Date range', async () => {
  const { createJobQueue } = await import('../../../src/valdevra/jobs.ts');
  const queue = createJobQueue();
  const job = queue.enqueue('email', { to: 'a@example.com' }, { delayMs: 9_000_000_000_000_000 });
  assert.equal(job.availableAt, 8_640_000_000_000_000);
  assert.doesNotThrow(() => new Date(job.availableAt).toISOString());
  const infJob = queue.enqueue('email', { to: 'b@example.com' }, { delayMs: Number.POSITIVE_INFINITY });
  assert.ok(Number.isFinite(infJob.availableAt));
});

test('ADR-308: computeSparklineGeometry handles 150,000 points without RangeError', async () => {
  const { computeSparklineGeometry } = await import('../../../src/valdevra/viewProComponents.ts');
  const series = new Array<number>(150_000);
  for (let i = 0; i < series.length; i++) {
    series[i] = i === 123_456 ? 999 : i === 42 ? -250 : i % 100;
  }
  const geom = computeSparklineGeometry(series, 200, 50, 4);
  assert.equal(geom.count, 150_000);
  assert.equal(geom.min, -250);
  assert.equal(geom.max, 999);
  assert.equal(geom.latest, 149_999 % 100);
  assert.ok(geom.points.length > 0);
});

test('ADR-348: testing matchObjectSubset built-in guards, safe it.each formatting, SnapshotStore/TestSuite guards, and core adapter guards', async () => {
  // 1. matchObjectSubset must not falsely pass on Set, Map, Error, or TypedArray subsets
  assert.throws(() => expect({ a: 1 }).toMatchObject(new Set(['missing']) as unknown as Record<string, unknown>));
  assert.throws(() => expect({ a: 1 }).toMatchObject(new Map([['x', 1]]) as unknown as Record<string, unknown>));
  assert.throws(() => expect({ a: 1 }).toMatchObject(new Error('boom') as unknown as Record<string, unknown>));
  assert.throws(() => expect({ a: 1 }).toMatchObject(new Uint8Array([1, 2]) as unknown as Record<string, unknown>));
  expect(new Set([1, 2, 3])).toMatchObject(new Set([1, 3]) as unknown as Record<string, unknown>);
  assert.throws(() => expect(new Set([1, 2])).toMatchObject(new Set([1, 4]) as unknown as Record<string, unknown>));
  expect(new Map([['user', { id: 1, role: 'admin' }], ['extra', { ok: true }]])).toMatchObject(
    new Map([['user', { id: 1 }]]) as unknown as Record<string, unknown>
  );
  assert.throws(() =>
    expect(new Map([['user', { id: 1 }]])).toMatchObject(
      new Map([['user', { id: 2 }]]) as unknown as Record<string, unknown>
    )
  );
  expect(new Error('exact')).toMatchObject(new Error('exact') as unknown as Record<string, unknown>);
  assert.throws(() => expect(new Error('one')).toMatchObject(new Error('two') as unknown as Record<string, unknown>));

  // 2. SnapshotStore guards invalid options and non-string/empty names
  const snaps = createSnapshotStore(null as unknown as Record<string, unknown>);
  assert.throws(() => snaps.match(123 as unknown as string, { ok: true }), /Snapshot name/i);
  assert.throws(() => snaps.set('   ', 'val'), /Snapshot name/i);
  assert.equal(snaps.match('valid', { ok: true }).created, true);

  // 3. createTestSuite guards null/array options, non-array tags/rows, and null-prototype rows in it.each
  const suite = createTestSuite('adr-348', null as unknown as Record<string, unknown>);
  const nullProto = Object.create(null) as Record<string, unknown>;
  nullProto.label = 'alpha';
  suite.it.each('bad-rows' as unknown as unknown[])('ignored %s', () => {});
  suite.it.each([nullProto])('row %s $label', () => {}, { tags: 'not-array' as unknown as string[] });
  const report = await suite.run(null as unknown as Record<string, unknown>);
  assert.equal(report.passed, 1);
  assert.equal(report.failed, 0);

  // 4. adapters.ts guards adaptLogger, adaptSchema, createMemoryCacheAdapter, adaptRedisLikeCache
  assert.throws(() => adaptLogger(null as unknown as Parameters<typeof adaptLogger>[0]), TypeError);
  assert.throws(() => adaptSchema(null as unknown as Parameters<typeof adaptSchema>[0]), TypeError);
  assert.throws(() => adaptSchema({} as unknown as Parameters<typeof adaptSchema>[0]), TypeError);
  const badStd = adaptSchema({
    '~standard': { version: 1, vendor: 'bad', validate: () => null as unknown as { value: unknown } },
  });
  assert.equal((await badStd.safeParseAsync('x')).success, false);
  const badZod = adaptSchema({ safeParse: () => null as unknown as { success: true; data: unknown } });
  assert.equal((await badZod.safeParseAsync('x')).success, false);

  const mem = createMemoryCacheAdapter();
  assert.deepEqual(await mem.mget!('bad' as unknown as string[]), []);
  await mem.mset!('bad' as unknown as Array<{ key: string; value: unknown }>);
  assert.equal(await mem.delByPrefix!(123 as unknown as string), 0);

  const redis = adaptRedisLikeCache({
    get: async () => null,
    set: async () => 'OK',
    del: async () => 0,
    keys: async () => 'not-array' as unknown as string[],
  });
  assert.deepEqual(await redis.keys!('*'), []);
  assert.deepEqual(await redis.mget!('bad' as unknown as string[]), []);
  await redis.mset!('bad' as unknown as Array<{ key: string; value: unknown }>);
});

test('ADR-373: zero raw String(err) fallbacks remain and null-prototype/throwing errors format safely', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createTestSuite, expect } = await import('./testing.ts');
  const { createAsyncResource } = await import('./signals.ts');

  const files = [
    'sandbox.ts',
    'governance.ts',
    'data.ts',
    'store.ts',
    'testing.ts',
    'seoA11y.ts',
    'runtime.ts',
    'streaming.ts',
    'react.tsx',
    'viewInterop.ts',
    'integrations.ts',
    'view.ts',
    'signals.ts',
    'graphql.ts',
  ];
  for (const file of files) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(
      /instanceof Error \? .* : String\(|new Error\(String\(/.test(src),
      false,
      `Unexpected raw String(err) fallback in ${file}`
    );
  }

  // Null-prototype thrown value must not crash matchesThrownError or test runner
  const unstringifiable = Object.create(null);
  expect(() => {
    throw unstringifiable;
  }).toThrow('Unknown error');

  const suite = createTestSuite('adr373-null-proto');
  suite.it('throws null-prototype value', () => {
    throw unstringifiable;
  });
  const report = await suite.run();
  assert.equal(report.failed, 1);
  assert.equal(report.cases[0]?.error, 'Unknown error');

  // createAsyncResource must normalize thrown null-prototype object safely
  const res = createAsyncResource(async () => {
    throw unstringifiable;
  }, { immediate: false });
  await res.refetch();
  assert.equal(res.status.get(), 'error');
  assert.equal(res.error.get()?.message, 'Unknown error');
  res.dispose();
});

test('ADR-374: toSafeString prevents null-prototype and throwing-object crashes across core modules', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { toSafeString } = await import('../../../src/valdevra/runtimeInternals.ts');
  const { serializeSearchParams, buildHref } = await import('./router.ts');
  const { createI18n } = await import('./i18n.ts');
  const { createTracer } = await import('./telemetry.ts');
  const { diffConfig } = await import('../../../src/valdevra/env.ts');
  const { createToastStore } = await import('../../../src/valdevra/viewComponents.ts');

  const nullProto = Object.create(null) as Record<string, unknown>;
  const throwingObj = {
    toString() {
      throw new Error('boom toString');
    },
    toJSON() {
      throw new Error('boom toJSON');
    },
  };

  assert.equal(toSafeString('hello'), 'hello');
  assert.equal(toSafeString(Symbol('s')), 'Symbol(s)');
  assert.equal(toSafeString(nullProto), '');
  assert.equal(toSafeString(nullProto, '[Unserializable]'), '[Unserializable]');
  assert.equal(toSafeString(throwingObj), '');

  // router: serializeSearchParams & buildHref must not throw
  assert.equal(
    serializeSearchParams({ a: nullProto as unknown as string, b: 'ok', c: [throwingObj as unknown as string, 'x'] }),
    'b=ok&c=x'
  );
  assert.equal(
    buildHref('/items/:id/*rest', { id: nullProto as unknown as string, rest: throwingObj as unknown as string }),
    '/items/'
  );

  // i18n: interpolateTemplate must not throw
  const i18n = createI18n({
    defaultLocale: 'en',
    messages: { en: { greeting: 'Hi {{name}}!' } },
  });
  assert.equal(i18n.t('greeting', { name: nullProto as unknown as string }), 'Hi !');

  // telemetry: OTLP export must serialize unstringifiable attribute safely
  const tracer = createTracer({ service: 'adr374-svc' });
  const tr = tracer.startTrace('req');
  tr.setAttribute('bad', nullProto as unknown as string);
  tr.end('ok');
  const otlp = tracer.toOtlpJson();
  const badAttr = otlp.resourceSpans[0]?.scopeSpans[0]?.spans[0]?.attributes.find((a) => a.key === 'bad');
  assert.equal(badAttr?.value.stringValue, '[Unserializable]');

  // env: diffConfig catch fallback must not throw when both JSON.stringify and String fail
  class ThrowingLeaf {
    toString(): string {
      throw new Error('boom toString');
    }
    toJSON(): unknown {
      throw new Error('boom toJSON');
    }
  }
  const diffs = diffConfig(
    { bad: new ThrowingLeaf() },
    { bad: new ThrowingLeaf() }
  );
  assert.equal(diffs.length, 0);

  // viewComponents: createToastStore must not throw on unstringifiable title/description
  const toasts = createToastStore({ defaultDurationMs: 0 });
  toasts.push({
    title: nullProto as unknown as string,
    description: throwingObj as unknown as string,
  });
  assert.equal(toasts.toasts.get()[0]?.title, 'Notification');
  assert.equal(toasts.toasts.get()[0]?.description, '');
  toasts.dispose();

  // sandbox.ts must reuse shared toSafeString helper instead of local duplicate
  const sandboxSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/sandbox.ts'), 'utf8');
  assert.equal(/function safeToString\(/.test(sandboxSrc), false);
});

test('ADR-375: complete audit hardens signals/view/i18n/adapters against null-proto and throwing objects and adds sanitizeFiniteInt max bound', async () => {
  const { createSelector, reactive, signal } = await import('../../../src/valdevra/signals.ts');
  const { sanitizeFiniteInt } = await import('../../../src/valdevra/runtimeInternals.ts');
  const { createI18n, serializeLocaleCookie } = await import('../../../src/valdevra/i18n.ts');
  const { adaptSchema } = await import('../../../src/valdevra/adapters.ts');
  const { h, renderViewToString } = await import('../../../src/valdevra/view.ts');
  const { Kbd } = await import('../../../src/valdevra/viewProComponents.ts');
  const { evaluateBenchmarkBudgets } = await import('../../../src/valdevra/benchmarks.ts');

  const nullProto = Object.create(null) as Record<string, unknown>;
  const throwingObj = {
    toString() {
      throw new Error('boom toString');
    },
  };

  // sanitizeFiniteInt upper-bound max parameter
  assert.equal(sanitizeFiniteInt(99, 2, 1, 12), 12);
  assert.equal(sanitizeFiniteInt(-5, 2, 1, 12), 1);
  assert.equal(sanitizeFiniteInt(3.9, 2, 1, 12), 3);
  assert.equal(sanitizeFiniteInt(Number.NaN, 2, 1, 12), 2);

  // signals: createSelector, reactive Map, and reactive Set must not crash on null-proto / throwing keys
  const sel = createSelector(signal<unknown>('a'));
  assert.equal(sel(nullProto), false);
  assert.equal(sel(throwingObj), false);
  sel.dispose();

  const rMap = reactive(new Map<unknown, number>());
  rMap.set(nullProto, 42);
  assert.equal(rMap.get(nullProto), 42);
  assert.equal(rMap.get(throwingObj), undefined);

  const rSet = reactive(new Set<unknown>());
  rSet.add(nullProto);
  assert.equal(rSet.has(nullProto), true);
  assert.equal(rSet.has(throwingObj), false);

  // view: renderViewToString and Kbd must not throw on non-element null-proto / throwing children
  assert.equal(renderViewToString(h('div', null, nullProto as unknown as string)).html, '<div></div>');
  assert.equal(renderViewToString(h('div', null, throwingObj as unknown as string)).html, '<div></div>');
  assert.equal(renderViewToString(h(Kbd, { keys: [nullProto as unknown as string, 'Enter'] })).html.includes('Enter'), true);

  // adapters: formatStandardPath must not crash on null-proto / throwing path segments
  const adapter = adaptSchema({
    '~standard': {
      version: 1,
      vendor: 'custom',
      validate: () => ({
        issues: [{ message: 'bad', path: [nullProto as unknown as PropertyKey, { key: throwingObj as unknown as PropertyKey }] }],
      }),
    },
  });
  const parsed = await adapter.safeParseAsync({});
  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.equal(parsed.errors[0]?.path, '.');
  }

  // i18n: invalid sameSite and defaultLocale must not throw raw TypeError
  assert.throws(
    () => serializeLocaleCookie('en', { sameSite: nullProto as unknown as 'Lax' }),
    /Invalid locale cookie SameSite attribute/
  );
  const i18n = createI18n({
    defaultLocale: nullProto as unknown as string,
    messages: { en: { hi: 'Hello' } },
  });
  assert.equal(typeof i18n.locale.get(), 'string');

  // benchmarks: invalid metric diagnostics must not crash on null-proto objects
  const report = evaluateBenchmarkBudgets(
    [{ id: 's1', suite: 'S1', iterations: 1, elapsedMs: nullProto as unknown as number, opsPerSec: throwingObj as unknown as number, avgLatencyUs: 0 }],
    { maxSuiteElapsedMs: 100, minOpsPerSec: { s1: 10 } }
  );
  assert.equal(report.passed, false);
  assert.equal(report.violations.length, 2);
});

test('ADR-393: parseSearchParams handles null-prototype and throwing-toString inputs safely', () => {
  const nullProto = Object.create(null) as unknown as string;
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  } as unknown as string;
  assert.deepEqual(parseSearchParams(nullProto), {});
  assert.deepEqual(parseSearchParams(throwingObj), {});
  assert.deepEqual(parseSearchParams('?ok=1&q=hello+world'), { ok: '1', q: 'hello world' });
});

test('ADR-394: router cache tags/cacheControl and data action permissions reject non-string/throwing values safely', async () => {
  const { createRouter, defineRoute, createRouteRequestHandler } = await import('../../../src/valdevra/router.ts');
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  const spoofPerm = {
    toString() {
      return 'admin:write';
    },
  };

  // 1. router: throwing/null-proto tags, non-array dynamic tags, and throwing/control-char cacheControl
  const router = createRouter([
    defineRoute({
      path: '/bad-cc',
      meta: {
        tags: ['valid-tag', nullProto as unknown as string, throwingObj as unknown as string, ''],
        cacheControl: throwingObj as unknown as string,
      },
      cache: {
        ttlMs: 1_000,
        tags: (() => 'not-an-array') as unknown as () => string[],
      },
      loader: async () => ({ ok: true }),
    }),
    defineRoute({
      path: '/ctrl-cc',
      meta: {
        cacheControl: 'public, max-age=60\r\nX-Inject: 1',
      },
      loader: async () => ({ ok: true }),
    }),
  ]);
  const routeHandler = createRouteRequestHandler(router);
  const res1 = await routeHandler(new Request('https://app.valdevra.test/bad-cc', { headers: { accept: 'application/json' } }));
  assert.equal(res1.status, 200);
  assert.equal(res1.headers.get('cache-control'), null);
  const payload1 = (await res1.json()) as { meta?: { tags?: string[] } };
  assert.deepEqual(payload1.meta?.tags, ['valid-tag']);

  const res2 = await routeHandler(new Request('https://app.valdevra.test/ctrl-cc', { headers: { accept: 'application/json' } }));
  assert.equal(res2.status, 200);
  assert.equal(res2.headers.get('cache-control'), null);

  // 2. data: requiredPermissions rejects throwing/spoofed non-string permissions with clean 403
  const actionReg = createActionRegistry({
    actions: [
      defineAction({
        id: 'admin-op',
        csrf: false,
        requiredPermissions: ['admin:write'],
        handler: async () => ({ secret: true }),
      }),
    ],
  });
  const denied = await actionReg.execute('admin-op', {}, {
    user: { id: 'u1', permissions: [throwingObj, spoofPerm] as unknown as string[] },
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 403);
  const allowed = await actionReg.execute('admin-op', {}, {
    user: { id: 'u1', permissions: ['admin:write'] },
  });
  assert.equal(allowed.ok, true);
});

test('ADR-395: detectAppEnvironment guards unsafe/control-char values, seoA11y skips script/style, and scopeCss escapes regex tokens', () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  assert.equal(detectAppEnvironment({ NODE_ENV: nullProto as unknown as string }), 'development');
  assert.equal(detectAppEnvironment({ NODE_ENV: throwingObj as unknown as string }), 'development');
  assert.equal(detectAppEnvironment({ NODE_ENV: 'prod\r\n' }), 'development');
  assert.equal(detectAppEnvironment({ VALDEVRA_ENV: 'prod\u0000' }), 'development');
  assert.equal(detectAppEnvironment({ VALDEVRA_ENV: 'prod' }), 'production');

  const a11y = auditAccessibilityHtml(
    '<html lang="en"><head><title>Safe</title><style>.x{content:"<img src=a>"}</style></head><body><main><h1>Hi</h1><script>const s = "<img src=b>";</script></main></body></html>'
  );
  assert.equal(a11y.issues.some((i) => i.code === 'A11Y_IMG_ALT'), false);

  const scoped = scopeCss(
    '@keyframes fade-in { from { opacity: 0; } to { opacity: 1; } } .card { animation: fade-in 1s; &:hover { color: red; } & .title { font-weight: 700; } }',
    'Adr395Card',
    { mode: 'attribute', minify: false }
  );
  assert.ok(scoped.css.includes(`@keyframes ${scoped.keyframesMap['fade-in']}`));
  assert.ok(scoped.css.includes(`animation: ${scoped.keyframesMap['fade-in']} 1s`));
  assert.ok(scoped.css.includes(':hover'));
  assert.ok(scoped.css.includes('.title'));
});

test('ADR-396: parseFormData handles null-prototype and throwing-toString iterable entries safely', () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  const parsed = parseFormData(
    [
      [nullProto, 'ignored'],
      [throwingObj, 'ignored'],
      ['safeKey', throwingObj],
      ['nullVal', nullProto],
      ['ok', 'yes'],
    ] as unknown as Iterable<[string, string]>
  );
  assert.equal((parsed.values as Record<string, unknown>).ok, 'yes');
  assert.equal((parsed.values as Record<string, unknown>).safeKey, '');
  assert.equal((parsed.values as Record<string, unknown>).nullVal, '');
});

test('ADR-397: testing matchers and spyOn format null-prototype and throwing-toString inputs safely', () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  assert.throws(() => expect(throwingObj).toBeGreaterThan(1), /Expected .* to be > 1/);
  assert.throws(() => expect(nullProto).toBeLessThan(10), /Expected .* to be < 10/);
  assert.throws(() => expect(throwingObj).toBeCloseTo(1.5), /Expected .* to be close to 1.5/);
  assert.throws(() => expect(throwingObj).toMatch(/abc/), /Expected .* to match \/abc\//);
  assert.throws(() => expect({}).toHaveProperty(throwingObj as unknown as string), /Expected object to have property/);
  assert.throws(() => spyOn({}, throwingObj as unknown as never), /spyOn\(\) requires "" to be a method/);
});

test('ADR-398: hoisted compiler regexes, CSS module composes/token guards, and safe form coercion', () => {
  const analysis1 = analyzeValdevraSource(
    'a.ts',
    `import { signal, computed } from 'valdevra';\nconst count = signal(0);\nconst doubled = computed(() => count() * 2);`
  );
  const analysis2 = analyzeValdevraSource(
    'b.ts',
    `import { effect, batch } from 'valdevra';\neffect(() => batch(() => {}));`
  );
  assert.equal(analysis1.imports.length, 1);
  assert.ok(analysis1.reactivePrimitives.includes('signal'));
  assert.ok(analysis1.reactivePrimitives.includes('computed'));
  assert.equal(analysis2.imports.length, 1);
  assert.ok(analysis2.reactivePrimitives.includes('effect'));
  assert.ok(analysis2.reactivePrimitives.includes('batch'));

  const cssMod = compileCssModule(
    `.base { color: red; }\n.primary { composes: base; font-weight: 700; }`,
    'Adr398.module.css'
  );
  assert.ok(cssMod.classes.primary.includes(cssMod.classes.base));
  assert.deepEqual(cssMod.composedFrom.primary, ['base']);

  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  const unsafeTokens = JSON.parse('{"__proto__":"red","accent":"#123456"}') as Record<string, string>;
  const tokens = defineDesignTokens({
    tokens: unsafeTokens,
    themes: {
      dark: JSON.parse('{"__proto__":"blue","accent":"#654321"}') as Record<string, string>,
    },
  });
  assert.equal(Object.prototype.hasOwnProperty.call(tokens.cssVars, '__proto__'), false);
  assert.equal(tokens.css.includes('__proto__'), false);
  assert.equal(tokens.varRef(throwingObj as unknown as never, '#000'), 'var(--vwf-, #000)');
  assert.equal(tokens.varRef('accent', throwingObj as unknown as never), 'var(--vwf-accent, )');

  const form = createForm<{ items: Array<{ name: string }>; raw: unknown }>({
    initialValues: { items: [{ name: 'a' }, { name: 'b' }], raw: 'ok' },
    validateOn: 'input',
  });
  form.setError('items[0].name', 'first error');
  form.setError('items[1].name', 'second error');
  form.fieldArray('items').remove(0);
  assert.equal(form.getError('items[0].name'), 'second error');
  form.setValue('raw', Symbol('adr398'));
  const fd = form.toFormData();
  assert.equal(fd.get('raw'), 'Symbol(adr398)');
  form.setFiles('items', [{ name: throwingObj, size: 12, type: throwingObj }] as unknown as never);
  assert.equal(form.fileMetadata.peek().items?.[0]?.name, 'unnamed');
  assert.equal(form.fileMetadata.peek().items?.[0]?.type, 'application/octet-stream');
});

test('ADR-399: security, data, router, telemetry, and viewInterop handle null-prototype/throwing inputs and strip CSRF error control chars', () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };

  assert.equal(validateOutboundUrl(nullProto as unknown as string).code, 'INVALID_URL');
  assert.equal(validateOutboundUrl(throwingObj as unknown as string).code, 'INVALID_URL');
  assert.equal(sanitizeFilename(nullProto as unknown as string), 'upload.bin');
  assert.equal(sanitizeFilename(throwingObj as unknown as string), 'upload.bin');
  assert.equal(sanitizeUrl(nullProto as unknown as string), '#blocked');
  assert.equal(sanitizeUrl(throwingObj as unknown as string, { fallback: '#safe' }), '#safe');
  assert.equal(sanitizeHtmlSubset(nullProto as unknown as string), '');
  assert.equal(sanitizeHtmlSubset(throwingObj as unknown as string), '');
  assert.throws(() => safeJsonParse(throwingObj as unknown as string), { code: 'JSON_PARSE_ERROR' });

  assert.throws(
    () => createCsrfTokenManager({ cookieName: 'bad\r\nname' }),
    (err: unknown) =>
      (err as { code?: string; message?: string }).code === 'COOKIE_INJECTION' &&
      !/[\r\n]/.test((err as { message?: string }).message ?? '')
  );
  assert.throws(
    () => createCsrfTokenManager({ cookieName: throwingObj as unknown as string }),
    { code: 'COOKIE_INJECTION' }
  );
  const csrf = createCsrfTokenManager({ secret: 'adr399-secret' });
  assert.throws(
    () => csrf.issueCookieHeader('tok', { path: '/ok\r\nX-Evil: 1' }),
    (err: unknown) =>
      (err as { code?: string; message?: string }).code === 'COOKIE_INJECTION' &&
      !/[\r\n]/.test((err as { message?: string }).message ?? '')
  );
  assert.throws(
    () => csrf.issueCookieHeader('tok', { sameSite: throwingObj as unknown as 'Lax' }),
    { code: 'COOKIE_INJECTION' }
  );
  assert.throws(
    () => csrf.issueCookieHeader('tok', { sameSite: 'Bad\r\nVal' as unknown as 'Lax' }),
    (err: unknown) =>
      (err as { code?: string; message?: string }).code === 'COOKIE_INJECTION' &&
      !/[\r\n]/.test((err as { message?: string }).message ?? '')
  );

  assert.deepEqual(
    flattenSearchParams({
      a: [throwingObj as unknown as string],
      b: nullProto as unknown as string,
      c: 'ok',
    }),
    { a: '', b: '', c: 'ok' }
  );

  const metrics = createMetricsRegistry();
  metrics.increment('adr399.hits', 1, {
    bad: throwingObj as unknown as string,
    empty: nullProto as unknown as string,
  });
  const prom = metrics.toPrometheusText();
  assert.ok(prom.includes('bad="[Unserializable]"'));
  assert.ok(prom.includes('empty="[Unserializable]"'));

  const dc = createDataClient({ now: () => 1000 });
  const hydrated = dc.hydrate(
    serializeWireData({
      version: 1,
      entries: [
        {
          key: 'adr399:item',
          loaderId: undefined,
          value: 'ok',
          updatedAt: 1000,
          ttlMs: 5000,
          swrMs: 5000,
          tags: ['alpha', 42],
        },
      ],
    })
  );
  assert.equal(hydrated, 1);

  const a11y = auditRenderTreeA11y(
    h(
      'div',
      { role: throwingObj as unknown as string },
      h('input', { type: nullProto as unknown as string })
    )
  );
  assert.ok(Array.isArray(a11y.issues));
  assert.equal(a11y.issues.some((i) => i.code === 'INPUT_MISSING_LABEL'), true);
});

test('ADR-407: integrations, adapters, router, and data guard JSON serialization boundaries', async () => {
  const { createIntegrationRegistry, STANDARD_INTEGRATION_MANIFESTS, createEncryptedSecretStore } =
    await import('../../../src/valdevra/integrations.ts');
  const { ValdevraSecretError } = await import('../../../src/valdevra/governance.ts');
  const { createMemoryCacheAdapter, adaptRedisLikeCache } = await import(
    '../../../src/valdevra/adapters.ts'
  );
  const { createRemoteRouteClient } = await import('../../../src/valdevra/router.ts');
  const { createActionRegistry, createActionHandler, createActionClient, defineAction, ValdevraDataError } =
    await import('../../../src/valdevra/data.ts');

  const circular: Record<string, unknown> = {};
  circular.self = circular;

  // 1. integrations.ts rejects circular and function bodies BEFORE touching vault/fetch
  let intFetchCalls = 0;
  let secretLookups = 0;
  const vault = createEncryptedSecretStore({ name: 'adr407-vault' });
  const origGet = vault.getSecret.bind(vault);
  vault.getSecret = async (...args) => {
    secretLookups += 1;
    return origGet(...args);
  };
  const registry = createIntegrationRegistry({
    manifests: STANDARD_INTEGRATION_MANIFESTS,
    secretStore: vault,
  });
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/hook',
        method: 'POST',
        authType: 'bearer',
        integrationId: 'openai',
        allowedHosts: ['api.example.com'],
        body: circular,
        fetch: async () => {
          intFetchCalls += 1;
          return new Response('{}', { status: 200 });
        },
      }),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'INVALID_BODY'
  );
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/hook',
        method: 'POST',
        allowedHosts: ['api.example.com'],
        body: (() => 'fn') as unknown,
        fetch: async () => {
          intFetchCalls += 1;
          return new Response('{}', { status: 200 });
        },
      }),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'INVALID_BODY'
  );
  assert.equal(secretLookups, 0);
  assert.equal(intFetchCalls, 0);
  await registry.cleanup();

  // 2. adapters.ts handles function values in memory cache and rejects circular values cleanly in Redis adapter
  const mem = createMemoryCacheAdapter({ maxEntries: 10, cloneValues: false });
  await mem.set('fnKey', () => 1);
  assert.equal(mem.getStats?.().entries, 1);

  const redisCache = adaptRedisLikeCache({
    get: async () => null,
    set: async () => 'OK',
    del: async () => 1,
  });
  await assert.rejects(
    () => redisCache.set('circ', circular),
    (err: unknown) =>
      err instanceof TypeError &&
      err.message.includes('Redis serialize failed for "circ"')
  );

  // 3. router.ts submitAction rejects unserializable payloads before calling fetch
  let routerFetchCalls = 0;
  const routeClient = createRemoteRouteClient({
    baseUrl: 'http://127.0.0.1:9999',
    fetch: async () => {
      routerFetchCalls += 1;
      return new Response('{}', { status: 200 });
    },
  });
  await assert.rejects(
    () => routeClient.submitAction('/items', { bad: 1n }),
    (err: unknown) =>
      err instanceof TypeError && err.message.includes('Action payload')
  );
  assert.equal(routerFetchCalls, 0);

  // 4. data.ts respondJson returns HTTP 500 JSON fallback on circular action output, and action client fails pre-fetch
  const actionReg = createActionRegistry();
  const badOutputAction = defineAction({
    id: 'adr407:circular-output',
    handler: () => circular,
  });
  actionReg.register(badOutputAction);
  const actionHandler = createActionHandler(actionReg, {
    requireCsrf: false,
  });
  const res = await actionHandler(
    new Request('http://localhost/_valdevra/actions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        origin: 'http://localhost',
        'x-valdevra-action': badOutputAction.id,
      },
      body: '{}',
    })
  );
  assert.equal(res.status, 500);
  const errBody = (await res.json()) as { ok: boolean; error: string; status: number; revalidatedTags: string[] };
  assert.equal(errBody.ok, false);
  assert.equal(errBody.status, 500);
  assert.equal(errBody.error, 'Action serialize failed');
  assert.deepEqual(errBody.revalidatedTags, []);

  let actionFetchCalls = 0;
  const actionClient = createActionClient({
    fetch: async () => {
      actionFetchCalls += 1;
      return new Response('{}', { status: 200 });
    },
  });
  await assert.rejects(
    () => actionClient.call(badOutputAction, { bad: 1n }),
    (err: unknown) => err instanceof ValdevraDataError && err.code === 'ACTION_EXECUTION_ERROR' && err.status === 400
  );
  assert.equal(actionFetchCalls, 0);
});

test('ADR-411: createAuditLog().record() keeps sequence numbers contiguous and chain valid when metadata serialization fails', () => {
  const audit = createAuditLog({ maxEvents: 10 });
  const first = audit.record({
    category: 'permission',
    action: 'policy.check',
    outcome: 'allowed',
    resource: '/api/items',
    metadata: { step: 1 },
  });
  assert.equal(first.seq, 1);

  const circular: Record<string, unknown> = {};
  circular.self = circular;

  for (const badMeta of [
    circular,
    { count: 1n },
  ] as Array<Record<string, string | number | boolean>>) {
    assert.throws(
      () =>
        audit.record({
          category: 'permission',
          action: 'policy.bad',
          outcome: 'denied',
          resource: '/api/items',
          metadata: badMeta,
        }),
      TypeError
    );
  }

  assert.equal(audit.getChainStatus().totalRecorded, 1);
  assert.equal(audit.getChainStatus().retainedCount, 1);

  const second = audit.record({
    category: 'permission',
    action: 'policy.check',
    outcome: 'allowed',
    resource: '/api/items',
    metadata: { step: 2 },
  });
  assert.equal(second.seq, 2);
  assert.equal(audit.getChainStatus().totalRecorded, 2);
  assert.equal(audit.verifyIntegrity().valid, true);
});

test('ADR-412: store buildCacheKey distinguishes bigint/RegExp/Set/Map and data streamDeferredData emits typed critical error frames', async () => {
  // 1. buildCacheKey prevents collisions across bigint/number, RegExp, Set, and Map parts + handles null options
  assert.notEqual(buildCacheKey([10]), buildCacheKey([10n]));
  assert.notEqual(buildCacheKey([{ id: 10 }]), buildCacheKey([{ id: 10n }]));
  assert.notEqual(buildCacheKey([/foo/i]), buildCacheKey([/bar/i]));
  assert.notEqual(buildCacheKey([new Set([1, 2])]), buildCacheKey([new Set([2, 3])]));
  assert.notEqual(buildCacheKey([new Map([['a', 1]])]), buildCacheKey([new Map([['a', 2]])]));
  assert.equal(buildCacheKey(['k', 1, true], null as unknown as { namespace?: string }), 'k:1:true');

  // 2. streamDeferredData catches critical serialization errors (without unhandled rejection) and consumeDeferredStream rejects cleanly
  const unserializableCritical = deferData(
    { fn: () => 'cannot-cross-wire' },
    { later: Promise.reject(new Error('should-not-unhandled-reject')) }
  );
  const errStream = streamDeferredData(unserializableCritical, { exposeErrors: true });
  await assert.rejects(
    () => consumeDeferredStream(errStream.stream),
    (err: unknown) =>
      err instanceof ValdevraDataError &&
      err.code === 'STREAM_PROTOCOL_ERROR' &&
      /Cannot serialize function/.test(err.message)
  );
});

test('ADR-413: view, viewInterop, governance, and router handle minimal signal stubs and deduped loads cleanly', async () => {
  // 1. renderViewToStream handles minimal signal stubs lacking addEventListener
  let releasePending!: () => void;
  let resolved = false;
  const pendingGate = new Promise<void>((resolve) => {
    releasePending = () => {
      resolved = true;
      resolve();
    };
  });
  const AsyncChild = defineComponent(() => {
    if (!resolved) throw pendingGate;
    return h('span', null, 'ready-after-stub');
  });
  const stream = renderViewToStream(
    h(Suspense, {
      fallback: h('span', null, 'loading'),
      children: h(AsyncChild, null),
    }),
    { signal: { aborted: false } as unknown as AbortSignal }
  );
  const reader = stream.getReader();
  const first = await reader.read();
  assert.equal(first.done, false);
  releasePending();
  const chunks = [new TextDecoder().decode(first.value)];
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    chunks.push(new TextDecoder().decode(next.value));
  }
  assert.ok(chunks.join('').includes('ready-after-stub'));

  // 2. runViewTransition handles minimal { aborted } stubs lacking addEventListener (upfront and mid-transition)
  let skippedCount = 0;
  const stubSignal = { aborted: false };
  const fakeDoc = {
    startViewTransition(cb: () => Promise<void> | void) {
      stubSignal.aborted = true;
      return {
        finished: Promise.resolve(cb()),
        skipTransition() {
          skippedCount += 1;
        },
      };
    },
  } as unknown as Document;
  const preAborted = runViewTransition(() => 'should-skip', {
    document: fakeDoc,
    signal: { aborted: true } as unknown as AbortSignal,
  });
  assert.equal(preAborted.supported, false);
  assert.equal(await preAborted.finished, undefined);
  assert.equal(
    await runViewTransition(() => 'ok-mid-stub', {
      document: fakeDoc,
      signal: stubSignal as unknown as AbortSignal,
    }).finished,
    'ok-mid-stub'
  );
  assert.equal(skippedCount, 1);

  // 3. createCapabilityRegistry().invoke() handles minimal signal stubs lacking addEventListener
  const caps = createCapabilityRegistry();
  caps.register(
    defineCapability({
      id: 'cap:adr413',
      execute: (_input, ctx) => ({ aborted: ctx.signal.aborted }),
    })
  );
  const capOk = await caps.invoke('cap:adr413', {}, { signal: { aborted: false } as unknown as AbortSignal });
  assert.deepEqual(capOk.output, { aborted: false });
  await assert.rejects(
    () => caps.invoke('cap:adr413', {}, { signal: { aborted: true } as unknown as AbortSignal }),
    { code: 'CAPABILITY_CANCELLED' }
  );

  // 4. createRouter() dedupes concurrent prefetch + navigate cleanly without dead abort listeners
  let loadCalls = 0;
  const router = createRouter([
    {
      path: '/adr413',
      loader: async () => {
        loadCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { ok: true };
      },
    },
  ]);
  const [prefetched, navigated] = await Promise.all([
    router.prefetch('/adr413'),
    router.navigate('/adr413'),
  ]);
  assert.equal(prefetched.cached, true);
  assert.equal(navigated.status, 'matched');
  assert.equal(loadCalls, 1);
});

test('ADR-414: createScopedStateManager guards options/TTL/keys cleanly and i18n sanitizes error messages and cookie options', () => {
  const scoped = createScopedStateManager(null as unknown as { maxHistory?: number });
  scoped.set('request', 'r1', 'safe', { label: 'ready' }, 1e308);
  assert.deepEqual(scoped.get('request', 'r1', 'safe'), { label: 'ready' });
  scoped.set('request', 'r1', 123 as unknown as string, 'ignored');
  assert.equal(scoped.get('request', 'r1', 123 as unknown as string), undefined);
  assert.throws(() => scoped.set('request', 'r1', 'badFn', () => 'nope'));
  assert.deepEqual(scoped.snapshotScope('request', 'r1'), { safe: { label: 'ready' } });

  assert.throws(
    () => serializeLocaleCookie('en', { path: '/ok\r\nSet-Cookie: evil=1' }),
    (err: unknown) => err instanceof Error && !/[\r\n]/.test(err.message)
  );
  assert.throws(
    () => serializeLocaleCookie('en', { path: 123 as unknown as string }),
    (err: unknown) => err instanceof Error && /Invalid locale cookie path/.test(err.message)
  );
  assert.match(serializeLocaleCookie('en', { cookieName: 42 as unknown as string }), /^vwf_locale=en;/);

  const i18n = createI18n({
    defaultLocale: 'en',
    messages: { en: { hello: 'Hello' } },
  });
  assert.throws(
    () => i18n.tStrict('missing\r\nkey'),
    (err: unknown) => err instanceof Error && !/[\r\n]/.test(err.message)
  );
  assert.throws(
    () => i18n.formatCurrency(10, 'U\r\nSD'),
    (err: unknown) => err instanceof RangeError && !/[\r\n]/.test(err.message)
  );
});

test('ADR-416: compileValdevraProject, createLiveReloadScript, and createSnapshotStore guard malformed inputs and serialization boundaries', () => {
  assert.throws(() => compileValdevraProject(null as never), /plain object/);
  assert.throws(() => compileValdevraProject({ entry: 'a.ts', modules: 'bad' as never }), /modules must be an array/);

  const circularDefine: Record<string, unknown> = { FLAG: 'enabled' };
  circularDefine.self = circularDefine;
  const projectRes = compileValdevraProject({
    entry: 'src/main.ts',
    modules: [
      null as never,
      { file: 'src/main.ts', source: 'export const v = FLAG;' },
    ],
    plugins: [null as never],
    define: circularDefine as never,
  });
  assert.equal(projectRes.manifest.diagnostics.length, 0);
  assert.ok(projectRes.assets.length >= 1);

  const script = createLiveReloadScript({
    ssePath: Symbol('sse') as unknown as string,
    bannerTitle: { toString() { throw new Error('boom'); } } as unknown as string,
  });
  assert.ok(script.includes('data-valdevra-hmr="1"'));
  assert.ok(script.includes('/__valdevra/hmr'));

  const snapStore = createSnapshotStore();
  assert.throws(() => snapStore.set('s1', 123 as never), /serialized value must be a string/);
  snapStore.set('s1', '"ok"');
  assert.equal(snapStore.get('s1'), '"ok"');
});

