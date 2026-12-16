import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptLogger,
  adaptSchema,
  analyzeValdevraSource,
  batch,
  buildSourceMapV3,
  compileValdevraProject,
  compileValdevraSource,
  computed,
  createAuditLog,
  createCapabilityRegistry,
  createCompilerCache,
  createComponentContext,
  createContainer,
  createContextKey,
  createEnvSecretProvider,
  createForm,
  createMemoryCacheAdapter,
  createMemorySecretProvider,
  createMetricsRegistry,
  createRef,
  createScopedStateManager,
  createSecretManager,
  createToken,
  createTracer,
  createValdevraApp,
  defineCapability,
  defineComponent,
  defineExtensionPoint,
  definePlugin,
  detectCircularModuleDependencies,
  detectRuntimeEnvironment,
  Dynamic,
  ErrorBoundary,
  For,
  formatFormPath,
  Fragment,
  getFormPathValue,
  h,
  hydrateIslands,
  lazyComponent,
  mountView,
  onCleanup,
  onMount,
  parseFormPath,
  provideContext,
  renderValdevraPage,
  renderViewToStream,
  renderViewToString,
  satisfiesSemver,
  setFormPathValue,
  Show,
  signal,
  Suspense,
  useComponentContext,
  v,
  ValdevraCapabilityError,
  ValdevraSecretError,
  ValdevraViewError,
  validateFormFiles,
  VALDEVRA_SDK_VERSION,
  type DomDocumentAdapter,
  type DomElementLike,
  type DomTextLike,
} from './index.ts';
import { createMemorySecretProvider as createAdapterMemorySecretProvider } from './adapters.ts';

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

  assert.equal(detectRuntimeEnvironment(), 'node');
  assert.equal(app.context.runtime, 'node');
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
  assert.ok(pageHtml.includes('\\u003c/script>'));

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


