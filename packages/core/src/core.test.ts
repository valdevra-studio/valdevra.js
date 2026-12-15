import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptLogger,
  adaptSchema,
  batch,
  computed,
  createAuditLog,
  createCapabilityRegistry,
  createContainer,
  createContextKey,
  createEnvSecretProvider,
  createMemoryCacheAdapter,
  createMemorySecretProvider,
  createMetricsRegistry,
  createScopedStateManager,
  createSecretManager,
  createToken,
  createTracer,
  createValdevraApp,
  defineCapability,
  defineExtensionPoint,
  definePlugin,
  detectRuntimeEnvironment,
  satisfiesSemver,
  signal,
  v,
  ValdevraCapabilityError,
  ValdevraSecretError,
  VALDEVRA_SDK_VERSION,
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
