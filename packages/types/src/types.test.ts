import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  AuthProviderAdapter,
  CacheAdapter,
  DatabaseDriverAdapter,
  HttpServerAdapter,
  StandardSchemaV1,
  TestRunnerAdapter,
  ValdevraLoggerAdapter,
  VwfDiagnosticsReport,
  VwfSubsystemStatus,
} from './index.ts';

test('@valdevra/types pure contract compatibility & zero-runtime overhead', async () => {
  const status: VwfSubsystemStatus = 'TESTED';
  assert.equal(status, 'TESTED');

  const logger: ValdevraLoggerAdapter = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  };

  const cache: CacheAdapter = {
    provider: 'contract-memory',
    async get<T = unknown>(_key: string): Promise<T | null> {
      return null;
    },
    async set(_key: string, _value: unknown): Promise<void> {},
    async del(_key: string): Promise<boolean> {
      return true;
    },
    async has(_key: string): Promise<boolean> {
      return false;
    },
  };

  const schema: StandardSchemaV1<string> = {
    '~standard': {
      version: 1,
      vendor: 'valdevra-types-test',
      validate(value: unknown) {
        return typeof value === 'string'
          ? { value }
          : { issues: [{ message: 'Expected string' }] };
      },
    },
  };

  const db: DatabaseDriverAdapter = {
    dialect: 'postgres',
    async query() {
      return { rows: [], rowCount: 0 };
    },
    async execute() {
      return { affectedRows: 0 };
    },
    async transaction(fn) {
      return fn(this);
    },
  };

  const auth: AuthProviderAdapter<{ id: string; roles: string[] }> = {
    name: 'contract-auth',
    async verifyToken(token: string) {
      return token === 'valid' ? { id: 'u1', roles: ['viewer'] } : null;
    },
  };

  const httpAdapter: HttpServerAdapter = {
    name: 'contract-http',
    handleRequest: async () => new Response('ok', { status: 200 }),
  };

  const recorded: Array<{ name: string; fn: () => Promise<void> | void }> = [];
  const testRunner: TestRunnerAdapter = {
    runner: 'contract-test',
    test(name, fn) {
      recorded.push({ name, fn });
    },
    async runAll() {
      return recorded.map((c) => ({ name: c.name, passed: true, durationMs: 0 }));
    },
  };
  testRunner.test('smoke', () => {});

  const report: VwfDiagnosticsReport = {
    framework: 'Valdevra Web Framework Pro (VWF)',
    release: '1.0.0',
    sdkVersion: '1.0.0',
    appName: 'types-check',
    phase: 'ready',
    uptimeMs: 12,
    modules: [],
    plugins: [],
    extensionPoints: [],
    capabilities: [],
    servicesCount: 0,
    registeredHooks: {
      beforeInit: 0,
      afterInit: 0,
      onReady: 0,
      beforeStop: 0,
      afterStop: 0,
      onError: 0,
    },
  };

  logger.info('verified');
  assert.equal(await cache.get('missing'), null);
  assert.deepEqual(schema['~standard'].validate('ok'), { value: 'ok' });
  assert.equal((await db.query('SELECT 1')).rowCount, 0);
  assert.equal((await auth.verifyToken('valid'))?.id, 'u1');
  assert.equal((await httpAdapter.handleRequest(new Request('https://example.com'))).status, 200);
  assert.equal((await testRunner.runAll())[0]?.passed, true);
  assert.equal(report.phase, 'ready');
});
