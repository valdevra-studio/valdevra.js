import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptLogger,
  adaptSchema,
  batch,
  computed,
  createContainer,
  createMemoryCacheAdapter,
  createMetricsRegistry,
  createToken,
  createTracer,
  createValdevraApp,
  defineExtensionPoint,
  definePlugin,
  satisfiesSemver,
  signal,
  v,
  VALDEVRA_SDK_VERSION,
} from './index.ts';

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
