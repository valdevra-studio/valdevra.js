import * as valdevraCore from './index.ts';

export interface SandboxPreset {
  id: string;
  title: string;
  subtitle: string;
  filename: string;
  code: string;
}

export interface SandboxExecutionResult {
  ok: boolean;
  logs: string[];
  returnValue: unknown;
  signals: valdevraCore.SignalSnapshot[];
  durationMs: number;
  error?: string;
}

export const STUDIO_PRESETS: SandboxPreset[] = [
  {
    id: 'signals-store',
    title: 'Reactive Store & Signals',
    subtitle: 'Fine-grained DAG updates with time-travel undo/redo',
    filename: 'src/cart.ts',
    code: `import { signal, computed, createStore, batch } from '@valdevra/valdevra';

const taxRate = signal(0.08, { name: 'taxRate' });

const cartStore = createStore({
  name: 'pro-cart',
  initialState: { items: 2, subtotal: 98 },
  actions: {
    addLicense: (state, price) => ({
      items: state.items + 1,
      subtotal: state.subtotal + price,
    }),
    applyCredit: (state, credit) => ({
      subtotal: Math.max(0, state.subtotal - credit),
    }),
  },
});

const totalWithTax = computed(() => {
  const { subtotal } = cartStore.getState();
  return Number((subtotal * (1 + taxRate.get())).toFixed(2));
}, { name: 'totalWithTax' });

cartStore.actions.addLicense(49);
batch(() => {
  cartStore.actions.applyCredit(15);
  taxRate.set(0.1);
});

console.log('Current Cart:', cartStore.peek());
console.log('Total with 10% tax:', totalWithTax.get());

cartStore.undo();
console.log('After undo():', cartStore.peek());

return {
  cart: cartStore.peek(),
  totalWithTax: totalWithTax.get(),
  canUndo: cartStore.canUndo(),
  canRedo: cartStore.canRedo(),
};`,
  },
  {
    id: 'router-guards',
    title: 'Zero-Config Router & Guards',
    subtitle: 'Parametric resolution, wildcards, guards, and loaders',
    filename: 'src/routes.ts',
    code: `import { createRouter, defineRoute } from '@valdevra/valdevra';

let hasSession = false;

const router = createRouter([
  defineRoute({
    path: '/',
    meta: { title: 'Workspace Home' },
    loader: () => ({ welcome: 'Valdevra.js Pro' }),
  }),
  defineRoute({
    path: '/projects/:projectId/builds/:buildId',
    loader: ({ params, query }) => ({
      project: params.projectId,
      build: params.buildId,
      region: query.region ?? 'eu-west-2',
    }),
  }),
  defineRoute({
    path: '/settings/billing',
    guard: () =>
      hasSession
        ? { allow: true }
        : { allow: false, redirect: '/login', reason: 'Session required' },
  }),
  defineRoute({
    path: '/login',
    loader: () => ({ status: 'Sign in required' }),
  }),
]);

const buildState = await router.navigate('/projects/core-api/builds/b_904?region=us-east-1');
console.log('Matched build route:', buildState.params, buildState.data);

const blocked = await router.navigate('/settings/billing');
console.log('Unauthenticated guard redirected to:', blocked.path);

hasSession = true;
const allowed = await router.navigate('/settings/billing');
console.log('Authenticated route status:', allowed.status);

return {
  finalPath: allowed.path,
  buildParams: buildState.params,
  traces: router.getTraces(),
};`,
  },
  {
    id: 'pipeline-validator',
    title: 'Edge Pipeline & Validator',
    subtitle: 'CORS, bearerAuth, rateLimit, and zero-dep schema parsing',
    filename: 'src/api/deploy.ts',
    code: `import { createPipeline, cors, bearerAuth, validateBody, v } from '@valdevra/valdevra';

const DeploySchema = v.object({
  service: v.string().trim().min(3),
  region: v.enum(['us-east', 'eu-west', 'ap-south']),
  replicas: v.number().int().min(1).max(32),
});

const api = createPipeline()
  .use(cors({ origin: 'https://studio.valdevra.dev' }))
  .use(bearerAuth({
    verify: (token) => (token === 'valdevra_pro_key' ? { org: 'acme-cloud' } : null),
  }))
  .use(validateBody(DeploySchema));

const invalidReq = await api.handle({
  method: 'POST',
  path: '/api/deploy',
  headers: { Authorization: 'Bearer valdevra_pro_key' },
  body: { service: 'x', region: 'mars', replicas: 0 },
});
console.log('Invalid payload status:', invalidReq.response.status);

const validReq = await api.handle(
  {
    method: 'POST',
    path: '/api/deploy',
    headers: { Authorization: 'Bearer valdevra_pro_key' },
    body: { service: '  edge-gateway  ', region: 'eu-west', replicas: 4 },
  },
  (ctx) => {
    ctx.res.status = 201;
    ctx.res.body = {
      deployed: ctx.state.validatedBody,
      owner: ctx.state.user,
    };
  }
);

console.log('Valid deploy response:', validReq.response.status, validReq.response.body);
return {
  invalidStatus: invalidReq.response.status,
  validResponse: validReq.response,
  traces: validReq.traces,
};`,
  },
  {
    id: 'swr-cache',
    title: 'SWR Query Cache & Config',
    subtitle: 'Request deduplication, staleTimeMs, and defineConfig',
    filename: 'src/cache.ts',
    code: `import { createQueryClient, defineConfig } from '@valdevra/valdevra';

const config = defineConfig({
  appName: 'Edge Telemetry API',
  target: 'edge',
  plugins: { cache: true, validation: true },
});

const queryClient = createQueryClient();
let originHits = 0;

const fetchMetrics = async () => {
  originHits += 1;
  return { region: 'eu-west-2', activeWorkers: 18, originHits };
};

const first = await queryClient.fetchQuery('metrics:eu', fetchMetrics, { staleTimeMs: 10_000 });
const second = await queryClient.fetchQuery('metrics:eu', fetchMetrics, { staleTimeMs: 10_000 });

console.log('First call source:', first.source);
console.log('Second call source:', second.source);
console.log('Stats:', queryClient.getStats());

return {
  config: { appName: config.appName, target: config.target, port: config.port },
  firstSource: first.source,
  secondSource: second.source,
  stats: queryClient.getStats(),
};`,
  },
  {
    id: 'di-container',
    title: 'DI Container & Service Graph',
    subtitle: 'Singleton, scoped, and transient service resolution',
    filename: 'src/services/container.ts',
    code: `import { createContainer, createToken } from '@valdevra/valdevra';

const ConfigToken = createToken('Config');
const LoggerToken = createToken('Logger');
const AuthServiceToken = createToken('AuthService');

const container = createContainer()
  .registerValue(ConfigToken, { env: 'production', region: 'eu-west-2' })
  .register(LoggerToken, (cfg) => ({
    log: (msg) => \`[\${cfg.region}] \${msg}\`,
  }), { lifetime: 'singleton', dependencies: [ConfigToken] })
  .register(AuthServiceToken, (logger) => ({
    verify: (user) => logger.log(\`Verified \${user}\`),
    requestId: Math.random().toString(36).slice(2, 7),
  }), { lifetime: 'scoped', dependencies: [LoggerToken] });

const reqScope1 = container.createScope();
const reqScope2 = container.createScope();

const s1 = reqScope1.resolve(AuthServiceToken);
const s2 = reqScope2.resolve(AuthServiceToken);

console.log('Scope 1:', s1.verify('elena@valdevra.dev'), 'id=', s1.requestId);
console.log('Scope 2:', s2.verify('alex@valdevra.dev'), 'id=', s2.requestId);

return {
  graph: container.inspectGraph(),
  sameInstanceAcrossScopes: s1 === s2,
};`,
  },
  {
    id: 'openapi-sdk',
    title: 'OpenAPI 3.1 & SDK Compiler',
    subtitle: 'Generate OpenAPI spec and typed Fetch SDK from schemas',
    filename: 'src/api/openapi.ts',
    code: `import { defineEndpoint, generateOpenApiSpec, generateTypeScriptClient, v } from '@valdevra/valdevra';

const CreateProjectReq = v.object({
  name: v.string().min(2),
  target: v.enum(['edge', 'node', 'static']),
});

const CreateProjectRes = v.object({
  id: v.string(),
  name: v.string(),
  deployedUrl: v.string().url(),
});

const createProject = defineEndpoint({
  id: 'createProject',
  method: 'POST',
  path: '/api/projects',
  summary: 'Provision a new Valdevra.js deployment',
  authRequired: true,
  requestSchema: CreateProjectReq,
  responseSchema: CreateProjectRes,
});

const spec = generateOpenApiSpec({
  title: 'Valdevra Cloud API',
  version: '1.0.0',
  endpoints: [createProject],
});

const sdk = generateTypeScriptClient(spec, [createProject]);
console.log('Generated OpenAPI paths:', Object.keys(spec.paths));
console.log('SDK length (chars):', sdk.length);

return { spec, sdkPreview: sdk };`,
  },
  {
    id: 'ssr-compiler',
    title: 'SSR & Test Suite Compiler',
    subtitle: 'Compile HTML SSR output and run built-in assertions',
    filename: 'src/ssr/app.ts',
    code: `import { definePage, compileAppRoutes, createTestSuite, expect } from '@valdevra/valdevra';

const homePage = definePage({
  path: '/',
  title: 'Valdevra.js SSR Preview',
  loader: async () => ({ region: 'eu-west-2', activeNodes: 16 }),
  renderBody: (data) => \`<main><h1>Edge Cluster</h1><p>Region: \${data.region} (\${data.activeNodes} nodes)</p></main>\`,
});

const app = compileAppRoutes([homePage], []);
const rendered = await app.renderPage('/');

const suite = createTestSuite('SSR Smoke Check');
suite.it('renders status 200 with hydrated state', () => {
  expect(rendered.status).toBe(200);
  expect(rendered.html).toContain('__VALDEVRA_DATA__');
});
const testReport = await suite.run();

console.log('SSR render time (ms):', rendered.renderDurationMs);
console.log('Tests passed:', testReport.passed, '/', testReport.cases.length);

return {
  status: rendered.status,
  initialData: rendered.initialData,
  testReport,
};`,
  },
  {
    id: 'edge-jobs-sessions',
    title: 'Edge Fetch, Sessions & Jobs',
    subtitle: 'Web Request/Response adapter, HMAC cookies, ETag cache & job retries',
    filename: 'src/worker.ts',
    code: `import {
  createFetchHandler,
  defineEndpoint,
  responseCache,
  createSessionManager,
  createJobQueue,
  createScheduler,
  createEventBus,
  v,
} from '@valdevra/valdevra';

const sessions = createSessionManager({ ttlSec: 900, crossOriginPreview: true });
const cookieHeader = await sessions.issueSetCookieHeader({ sub: 'dev_99', plan: 'pro' });
console.log('Signed Set-Cookie:', cookieHeader.slice(0, 64) + '...');

const bus = createEventBus();
bus.on('job:done', (e) => console.log('EventBus notification:', e));

const queue = createJobQueue({ defaultMaxRetries: 1, baseBackoffMs: 5 });
let tries = 0;
queue.register('sync-index', async (payload) => {
  tries += 1;
  if (tries === 1) throw new Error('Temporary lock');
  await bus.emit('job:done', { item: payload.item, attempt: tries });
  return { indexed: true };
});
const job = queue.enqueue('sync-index', { item: 'docs-v2' });
await queue.drain();

const pingEndpoint = defineEndpoint({
  id: 'edgePing',
  method: 'GET',
  path: '/api/ping',
  summary: 'Cached Edge endpoint',
  responseSchema: v.object({ ok: v.boolean(), runtime: v.string() }),
  handler: () => ({ ok: true, runtime: 'edge-worker' }),
});

const fetchHandler = createFetchHandler({
  endpoints: [pingEndpoint],
  middlewares: [responseCache({ ttlMs: 30_000 })],
});

const r1 = await fetchHandler(new Request('https://edge.valdevra.dev/api/ping'));
const r2 = await fetchHandler(new Request('https://edge.valdevra.dev/api/ping'));
console.log('Edge cache states:', r1.headers.get('x-valdevra-cache'), '->', r2.headers.get('x-valdevra-cache'));

const sched = createScheduler();
sched.schedule('hourly-gc', '@hourly', () => {});
await sched.tick(new Date('2026-06-01T14:00:00Z'));

return {
  jobStatus: job.status,
  jobAttempts: job.attempts,
  firstCache: r1.headers.get('x-valdevra-cache'),
  secondCache: r2.headers.get('x-valdevra-cache'),
  scheduledTasks: sched.listTasks(),
};`,
  },
  {
    id: 'repo-telemetry',
    title: 'Typed Repository, SQL & Tracing',
    subtitle: 'Schema-validated CRUD, parameterized SQL, migrations & W3C traceparent metrics',
    filename: 'src/data/deployments.ts',
    code: `import {
  defineTable,
  createRepository,
  createMigrationRunner,
  createTracer,
  createMetricsRegistry,
  tracingMiddleware,
  errorBoundary,
  createPipeline,
  v,
} from '@valdevra/valdevra';

const DeploymentTable = defineTable({
  name: 'deployments',
  primaryKey: 'id',
  uniqueFields: ['slug'],
  schema: v.object({
    id: v.string(),
    slug: v.string().min(2),
    region: v.enum(['us-east', 'eu-west', 'ap-south']),
    replicas: v.number().int().min(1),
  }),
});

const repo = createRepository(DeploymentTable, { dialect: 'postgres' });
const migrations = createMigrationRunner([
  {
    version: 1,
    name: 'create_deployments_table',
    sqlUp: 'CREATE TABLE deployments (id TEXT PRIMARY KEY, slug TEXT UNIQUE, region TEXT, replicas INT);',
    sqlDown: 'DROP TABLE deployments;',
    up: () => {},
    down: () => repo.clear(),
  },
]);
await migrations.migrateUp({});

repo.insert({ id: 'dep_1', slug: 'edge-gateway', region: 'eu-west', replicas: 6 });
repo.insert({ id: 'dep_2', slug: 'billing-worker', region: 'us-east', replicas: 3 });

const queryResult = repo
  .query()
  .where({ region: 'eu-west', replicas: { gte: 2 } })
  .orderBy('replicas', 'desc')
  .limit(10)
  .execute();

console.log('Compiled SQL:', queryResult.sql, queryResult.params);

const tracer = createTracer({ service: 'edge-api' });
const metrics = createMetricsRegistry();
const pipe = createPipeline()
  .use(tracingMiddleware(tracer, metrics))
  .use(errorBoundary({ metrics }));

const traced = await pipe.handle(
  { method: 'GET', path: '/api/deployments' },
  (ctx) => {
    ctx.res.body = { count: queryResult.totalCount };
  }
);
console.log('Trace ID:', traced.response.headers['x-trace-id']);

return {
  rows: queryResult.rows,
  sql: queryResult.sql,
  params: queryResult.params,
  metrics: metrics.snapshot(),
  traces: tracer.getTraces().length,
};`,
  },
  {
    id: 'auth-streaming',
    title: 'VWF Runtime, JWT/RBAC, SSR Stream & Codegen',
    subtitle: 'Kernel lifecycle, HS256 JWT + RBAC guards, chunked SSR islands & CLI scaffolding',
    filename: 'src/security/auth-stream.ts',
    code: `import {
  createValdevraApp,
  createJwtManager,
  createApiKeyStore,
  definePolicy,
  authenticateJwtOrApiKey,
  requirePermission,
  createPipeline,
  renderStreamingSsr,
  generateResourceScaffold,
} from '@valdevra/valdevra';

const app = createValdevraApp({ config: { appName: 'vwf-edge-pro', target: 'edge' } });
app.registerModule({ id: 'auth-module', version: '1.0.0' });
app.registerPlugin({
  id: 'rbac-plugin',
  name: 'RBAC Guard',
  version: '1.0.0',
  requires: ['auth-module'],
  setup: () => {},
});
const diag = await app.start();
console.log('VWF phase:', diag.phase, 'Modules:', diag.modules.length);

const jwt = createJwtManager({ issuer: 'valdevra.pro' });
const apiKeys = createApiKeyStore();
const token = await jwt.sign({ sub: 'usr_90', roles: ['admin'], scopes: ['deploy:write'] });
const { rawKey } = await apiKeys.issue({ ownerId: 'svc_ci', name: 'GitHub Deploy', scopes: ['deploy:write'], roles: ['deployer'] });

const policy = definePolicy([
  { id: 'allow-admin', role: 'admin', action: 'deploy', resource: 'cluster' },
  { id: 'allow-deployer', role: 'deployer', action: 'deploy', resource: 'cluster' },
]);

const secured = createPipeline()
  .use(authenticateJwtOrApiKey({ jwt, apiKeys }))
  .use(requirePermission(policy, 'deploy', 'cluster'));

const resJwt = await secured.handle(
  { method: 'POST', path: '/api/deploy', headers: { authorization: \`Bearer \${token}\` } },
  (ctx) => { ctx.res.body = { ok: true, actor: ctx.state.user }; }
);
const resKey = await secured.handle(
  { method: 'POST', path: '/api/deploy', headers: { 'x-api-key': rawKey } },
  (ctx) => { ctx.res.body = { ok: true, actor: ctx.state.user }; }
);

const stream = renderStreamingSsr({
  title: 'Valdevra Streaming Workspace',
  preload: [{ href: '/assets/app.js', as: 'script' }],
  shellHtml: '<main><h1>Streaming Edge Shell</h1><!--island:stats--></main>',
  islands: [
    {
      id: 'stats',
      islandName: 'ClusterMetrics',
      fallbackHtml: '<p>Loading metrics...</p>',
      resolve: async () => ({ html: '<p>24 Active Workers · 99.99% SLA</p>', props: { workers: 24 } }),
    },
  ],
});
const html = await stream.collectText();

const scaffold = generateResourceScaffold({
  resourceName: 'AuditEvent',
  fields: [{ name: 'actor', type: 'string', min: 2 }, { name: 'severity', type: 'enum', enumValues: ['info', 'critical'] }],
  authRequired: true,
});

console.log('JWT status:', resJwt.response.status, 'API Key status:', resKey.response.status);
console.log('Stream chunks:', stream.getChunkTraces().length, 'Scaffold files:', scaffold.map((f) => f.path));

await app.stop();

return {
  vwfPhase: diag.phase,
  jwtActor: resJwt.response.body,
  apiKeyActor: resKey.response.body,
  streamChunks: stream.getChunkTraces().length,
  streamedHtmlLength: html.length,
  scaffoldFiles: scaffold.map((f) => f.path),
};`,
  },
  {
    id: 'native-view-forms-compiler',
    title: 'Native View, Reactive Form & Compiler',
    subtitle: 'Zero-React defineComponent(), signal createForm(), and <vwf-template> SourceMap v3 compilation',
    filename: 'src/ui/checkout.tsx',
    code: `import { defineComponent, h, Show, For, renderViewToString } from '@valdevra/valdevra/view';
import { createForm } from '@valdevra/valdevra/form';
import { compileValdevraSource } from '@valdevra/valdevra/compiler';
import { v } from '@valdevra/valdevra/validator';

const SummaryView = defineComponent(
  (props) =>
    h(
      'section',
      { className: 'summary-card' },
      h('h2', null, props.title),
      h(Show, {
        when: props.items.length > 0,
        fallback: h('p', null, 'Empty cart'),
        children: h(
          'ul',
          null,
          h(For, {
            each: props.items,
            keyFn: (x) => x,
            children: (x) => h('li', null, x),
          })
        ),
      })
    ),
  { name: 'SummaryView', island: true }
);

const viewOut = renderViewToString(h(SummaryView, { title: 'Edge Plan', items: ['Workers', 'KV', 'Islands'] }));
console.log('Native View SSR HTML chars:', viewOut.html.length, 'Islands:', viewOut.islands.length);

const form = createForm({
  initialValues: { email: 'ops@valdevra.dev', seats: 3 },
  schema: v.object({ email: v.string().email(), seats: v.number().int().min(1) }),
});
form.setValue('seats', 5);
const validation = await form.validateAll();

const compiled = compileValdevraSource({
  file: 'src/Badge.tsx',
  target: 'client',
  sourceMaps: true,
  source: \`export function Badge() {
  return <vwf-template><span className="tag">Ready</span></vwf-template>;
}\`,
});
console.log('Form valid:', validation.valid, 'Compiled directives:', compiled.analysis.directives);

return {
  nativeViewHtml: viewOut.html,
  formValues: form.values.get(),
  formValid: validation.valid,
  compiledCode: compiled.code,
  hasSourceMap: Boolean(compiled.sourceMap),
};`,
  },
  {
    id: 'styles-i18n-security',
    title: 'Scoped CSS, i18n, Security & Tag Cache',
    subtitle: 'Deterministic style scoping, RTL localization, SSRF checks & bounded tag LRU invalidation',
    filename: 'src/platform/hardening.ts',
    code: `import { scopeCss } from '@valdevra/valdevra/styles';
import { createI18n } from '@valdevra/valdevra/i18n';
import { validateOutboundUrl, resolveSafePath, generateCspNonce } from '@valdevra/valdevra/security';
import { createTagCache } from '@valdevra/valdevra/store';

const scoped = scopeCss('.panel { padding: 12px; }', 'DeployPanel');
const i18n = createI18n({
  defaultLocale: 'en',
  supportedLocales: ['en', 'ar'],
  messages: {
    en: { status: { one: '1 region live', other: '{{count}} regions live' } },
    ar: { status: { one: 'منطقة واحدة نشطة', other: '{{count}} مناطق نشطة' } },
  },
});
i18n.setLocale('ar');

const ssrfBlocked = validateOutboundUrl('http://169.254.169.254/latest/meta-data');
const safePath = resolveSafePath('/srv/uploads', 'releases/v1.json');

const cache = createTagCache({ maxEntries: 16 });
cache.set('edge:config', { region: 'eu-west' }, { tags: ['config', 'edge'] });
const invalidated = cache.invalidateTag('edge');

console.log('Scoped attribute:', scoped.scopeId, 'RTL direction:', i18n.direction.get());
console.log('SSRF blocked reason:', ssrfBlocked.reason, 'Invalidated entries:', invalidated);

return {
  scopeId: scoped.scopeId,
  arabicLabel: i18n.t('status', { count: 4 }),
  direction: i18n.direction.get(),
  cspNonceLength: generateCspNonce().length,
  ssrfAllowed: ssrfBlocked.ok,
  safePath: safePath.safeRelativePath,
  cacheStats: cache.getStats(),
};`,
  },
];

function stripImportsForSandbox(source: string): string {
  return source
    .replace(
      /^\s*import\s+(?:type\s+)?(?:[^;'"]*?\s+from\s+)?['"]@valdevra\/(?:valdevra|core|server|types|react|cli|ai-core|ai-models|ai-memory|ai-agents|ai-evals|ai-protocols)(?:\/[a-z0-9-]+){0,2}['"];?(?:[ \t]*\/\/[^\r\n]*)?\s*$/gm,
      ''
    )
    .trim();
}

function safeToString(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[Unserializable]';
  }
}

function formatSandboxLogArg(arg: unknown, pretty = false): string {
  if (typeof arg === 'string') return arg;
  if (typeof arg === 'bigint' || typeof arg === 'symbol') return arg.toString();
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
  const stack: object[] = [];
  try {
    const serialized = JSON.stringify(
      arg,
      function (this: unknown, _key: string, val: unknown) {
        if (typeof val === 'bigint' || typeof val === 'symbol') return val.toString();
        if (val instanceof Error) return `${val.name}: ${val.message}`;
        if (typeof val === 'object' && val !== null) {
          while (stack.length > 0 && stack[stack.length - 1] !== this) {
            stack.pop();
          }
          if (stack.includes(val)) return '[Circular]';
          stack.push(val);
        }
        return val;
      },
      pretty ? 2 : undefined
    );
    return serialized ?? safeToString(arg);
  } catch {
    return safeToString(arg);
  }
}

export async function executeValdevraSnippet(code: string): Promise<SandboxExecutionResult> {
  const logs: string[] = [];
  const start = performance.now();
  if (typeof code !== 'string') {
    return {
      ok: false,
      logs,
      returnValue: null,
      signals: [],
      durationMs: Number((performance.now() - start).toFixed(2)),
      error: 'Snippet code must be a string',
    };
  }
  valdevraCore.clearSignalRegistry();

  const MAX_SANDBOX_LOGS = 500;
  let logsTruncated = false;
  const pushLog = (line: string) => {
    if (logs.length >= MAX_SANDBOX_LOGS) {
      if (!logsTruncated) {
        logsTruncated = true;
        logs.push(`[warn] Log output truncated at ${MAX_SANDBOX_LOGS} entries.`);
      }
      return;
    }
    logs.push(line);
  };

  const customConsole = {
    log: (...args: unknown[]) => {
      pushLog(args.map((arg) => formatSandboxLogArg(arg, true)).join(' '));
    },
    info: (...args: unknown[]) => {
      pushLog('[info] ' + args.map((arg) => formatSandboxLogArg(arg, true)).join(' '));
    },
    debug: (...args: unknown[]) => {
      pushLog('[debug] ' + args.map((arg) => formatSandboxLogArg(arg, false)).join(' '));
    },
    warn: (...args: unknown[]) => {
      pushLog('[warn] ' + args.map((arg) => formatSandboxLogArg(arg, false)).join(' '));
    },
    error: (...args: unknown[]) => {
      pushLog('[error] ' + args.map((arg) => formatSandboxLogArg(arg, false)).join(' '));
    },
  };

  try {
    const body = stripImportsForSandbox(code);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
      ...args: string[]
    ) => (...fnArgs: unknown[]) => Promise<unknown>;

    const runner = new AsyncFunction(
      'signal',
      'computed',
      'effect',
      'batch',
      'untrack',
      'v',
      'createRouter',
      'defineRoute',
      'createStore',
      'createQueryClient',
      'createTagCache',
      'createPipeline',
      'cors',
      'rateLimit',
      'bearerAuth',
      'validateBody',
      'requestId',
      'securityHeaders',
      'defineConfig',
      'defineEnv',
      'createLogger',
      'createContainer',
      'createToken',
      'defineEndpoint',
      'definePage',
      'compileAppRoutes',
      'generateOpenApiSpec',
      'generateTypeScriptClient',
      'analyzeBundle',
      'createTestSuite',
      'expect',
      'createFetchHandler',
      'parseCookies',
      'serializeCookie',
      'createSessionManager',
      'cookieCsrfGuard',
      'responseCache',
      'createJobQueue',
      'createScheduler',
      'createEventBus',
      'createValdevraApp',
      'VwfLifecycleError',
      'defineTable',
      'createRepository',
      'compileSqlQuery',
      'compileInsertSql',
      'createMigrationRunner',
      'ValdevraRepositoryError',
      'createTracer',
      'parseTraceparent',
      'createMetricsRegistry',
      'ValdevraHttpError',
      'errorBoundary',
      'tracingMiddleware',
      'createJwtManager',
      'createApiKeyStore',
      'definePolicy',
      'authenticateJwtOrApiKey',
      'requirePermission',
      'renderStreamingSsr',
      'defineIsland',
      'buildPreloadLinks',
      'generateResourceScaffold',
      'defineComponent',
      'h',
      'Show',
      'For',
      'renderViewToString',
      'createForm',
      'compileValdevraSource',
      'scopeCss',
      'createI18n',
      'validateOutboundUrl',
      'resolveSafePath',
      'generateCspNonce',
      'reactive',
      'watch',
      'createSpy',
      'spyOn',
      'createFakeClock',
      'createSnapshotStore',
      'createTestFixture',
      'renderTestView',
      'createTestHttpClient',
      'parseDotEnv',
      'loadEnvHierarchy',
      'pickClientEnv',
      'defineConfigSchema',
      'createConfigStore',
      'console',
      body
    );

    const returnValue = await runner(
      valdevraCore.signal,
      valdevraCore.computed,
      valdevraCore.effect,
      valdevraCore.batch,
      valdevraCore.untrack,
      valdevraCore.v,
      valdevraCore.createRouter,
      valdevraCore.defineRoute,
      valdevraCore.createStore,
      valdevraCore.createQueryClient,
      valdevraCore.createTagCache,
      valdevraCore.createPipeline,
      valdevraCore.cors,
      valdevraCore.rateLimit,
      valdevraCore.bearerAuth,
      valdevraCore.validateBody,
      valdevraCore.requestId,
      valdevraCore.securityHeaders,
      valdevraCore.defineConfig,
      valdevraCore.defineEnv,
      valdevraCore.createLogger,
      valdevraCore.createContainer,
      valdevraCore.createToken,
      valdevraCore.defineEndpoint,
      valdevraCore.definePage,
      valdevraCore.compileAppRoutes,
      valdevraCore.generateOpenApiSpec,
      valdevraCore.generateTypeScriptClient,
      valdevraCore.analyzeBundle,
      valdevraCore.createTestSuite,
      valdevraCore.expect,
      valdevraCore.createFetchHandler,
      valdevraCore.parseCookies,
      valdevraCore.serializeCookie,
      valdevraCore.createSessionManager,
      valdevraCore.cookieCsrfGuard,
      valdevraCore.responseCache,
      valdevraCore.createJobQueue,
      valdevraCore.createScheduler,
      valdevraCore.createEventBus,
      valdevraCore.createValdevraApp,
      valdevraCore.VwfLifecycleError,
      valdevraCore.defineTable,
      valdevraCore.createRepository,
      valdevraCore.compileSqlQuery,
      valdevraCore.compileInsertSql,
      valdevraCore.createMigrationRunner,
      valdevraCore.ValdevraRepositoryError,
      valdevraCore.createTracer,
      valdevraCore.parseTraceparent,
      valdevraCore.createMetricsRegistry,
      valdevraCore.ValdevraHttpError,
      valdevraCore.errorBoundary,
      valdevraCore.tracingMiddleware,
      valdevraCore.createJwtManager,
      valdevraCore.createApiKeyStore,
      valdevraCore.definePolicy,
      valdevraCore.authenticateJwtOrApiKey,
      valdevraCore.requirePermission,
      valdevraCore.renderStreamingSsr,
      valdevraCore.defineIsland,
      valdevraCore.buildPreloadLinks,
      valdevraCore.generateResourceScaffold,
      valdevraCore.defineComponent,
      valdevraCore.h,
      valdevraCore.Show,
      valdevraCore.For,
      valdevraCore.renderViewToString,
      valdevraCore.createForm,
      valdevraCore.compileValdevraSource,
      valdevraCore.scopeCss,
      valdevraCore.createI18n,
      valdevraCore.validateOutboundUrl,
      valdevraCore.resolveSafePath,
      valdevraCore.generateCspNonce,
      valdevraCore.reactive,
      valdevraCore.watch,
      valdevraCore.createSpy,
      valdevraCore.spyOn,
      valdevraCore.createFakeClock,
      valdevraCore.createSnapshotStore,
      valdevraCore.createTestFixture,
      valdevraCore.renderTestView,
      valdevraCore.createTestHttpClient,
      valdevraCore.parseDotEnv,
      valdevraCore.loadEnvHierarchy,
      valdevraCore.pickClientEnv,
      valdevraCore.defineConfigSchema,
      valdevraCore.createConfigStore,
      customConsole
    );

    return {
      ok: true,
      logs,
      returnValue,
      signals: valdevraCore.getSignalSnapshots(),
      durationMs: Number((performance.now() - start).toFixed(2)),
    };
  } catch (err) {
    return {
      ok: false,
      logs,
      returnValue: null,
      signals: valdevraCore.getSignalSnapshots(),
      durationMs: Number((performance.now() - start).toFixed(2)),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
