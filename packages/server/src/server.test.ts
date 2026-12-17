import test from 'node:test';
import assert from 'node:assert/strict';
import { v } from '../../../src/valdevra/validator.ts';
import { adaptSqlPool } from '../../../src/valdevra/adapters.ts';
import { ValdevraHttpError } from '../../../src/valdevra/telemetry.ts';
import {
  authenticateJwtOrApiKey,
  buildHref,
  buildStaticSite,
  compileAppRoutes,
  compileFileRoutes,
  cors,
  createApiKeyStore,
  createArtifactStore,
  createChannelClient,
  createDataLoader,
  createDeploymentPlan,
  createFetchHandler,
  createGcsArtifactBackend,
  createGraphqlHandler,
  createIsrEngine,
  createJwtManager,
  createAccountLockoutManager,
  createMemoryCheckpointStore,
  createMigrationRunner,
  createPasswordHasher,
  createPipeline,
  createRepository,
  createRouter,
  createRscHandler,
  createS3ArtifactBackend,
  createSeedRunner,
  createSseStream,
  createTagCache,
  createTenantRegistry,
  createWorkflowEngine,
  defineClientReference,
  defineComponent,
  defineEndpoint,
  defineGraphqlSchema,
  definePage,
  definePolicy,
  defineRoute,
  defineServerAction,
  defineStaticRoute,
  defineTable,
  defineWorkflowStep,
  Dynamic,
  ErrorBoundary,
  For,
  formatSseFrame,
  Fragment,
  generateDeployBundle,
  generateResourceScaffold,
  graphqlMutation,
  graphqlQuery,
  h,
  lazyComponent,
  rateLimit,
  renderRscFlightStream,
  renderStreamingSsr,
  renderValdevraPage,
  renderViewToStream,
  renderViewToString,
  requirePermission,
  requireScopes,
  resolveTenantFromRequest,
  rscElement,
  rscSuspense,
  runBranch,
  runLoop,
  runParallel,
  runSequential,
  schemaToGraphqlFields,
  scopeArtifactKeyForTenant,
  scopeWhereByTenant,
  Show,
  signAwsV4Request,
  Suspense,
  tenantMiddleware,
  ValdevraArtifactError,
  ValdevraSecurityError,
  ValdevraTenantError,
  ValdevraWorkflowError,
  validateOutboundUrl,
} from './index.ts';
import {
  createDataLoader as createAdapterDataLoader,
  createFetchHandler as createAdapterFetchHandler,
  createGcsArtifactBackend as createAdapterGcsBackend,
  createGraphqlHandler as createAdapterGraphqlHandler,
  createMemoryArtifactBackend as createAdapterArtifactBackend,
  createMemoryCacheAdapter as createAdapterCache,
  createRscHandler as createAdapterRscHandler,
  createS3ArtifactBackend as createAdapterS3Backend,
  renderRscFlightStream as renderAdapterRscFlightStream,
} from './adapters.ts';
import { defineConfig } from '../../../src/valdevra/config.ts';

test('@valdevra/server workspace package: Edge Fetch, Repository, JWT/RBAC, Streaming SSR & Codegen', async () => {
  const table = defineTable<{ id: string; name: string }>({
    name: 'projects',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), name: v.string().min(2) }),
  });
  const repo = createRepository(table, { dialect: 'sqlite' });
  repo.insert({ id: 'p_1', name: 'Valdevra Cloud' });
  assert.equal(repo.query().toSql().sql, 'SELECT * FROM projects');

  const ep = defineEndpoint({
    id: 'ping',
    method: 'GET',
    path: '/api/ping',
    summary: 'Ping',
    handler: () => ({ ok: true, count: repo.count() }),
  });
  const handler = createFetchHandler({ endpoints: [ep] });
  const res = await handler(new Request('https://edge.valdevra.dev/api/ping'));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, count: 1 });

  const jwt = createJwtManager({ issuer: 'server-pkg' });
  const apiKeys = createApiKeyStore();
  const tok = await jwt.sign({ sub: 'u1', roles: ['admin'], scopes: ['logs:read'] });
  const policy = definePolicy([{ id: 'allow-admin', role: 'admin', action: 'read', resource: 'logs' }]);
  const pipe = createPipeline()
    .use(authenticateJwtOrApiKey({ jwt, apiKeys }))
    .use(requirePermission(policy, 'read', 'logs'))
    .use(requireScopes(['logs:read']));
  const authRes = await pipe.handle(
    { method: 'GET', path: '/logs', headers: { authorization: `Bearer ${tok}` } },
    (ctx) => { ctx.res.body = { ok: true }; }
  );
  assert.equal(authRes.response.status, 200);

  const lockedEp = defineEndpoint({
    id: 'secret',
    method: 'GET',
    path: '/api/secret',
    summary: 'Protected route',
    authRequired: true,
    handler: () => ({ ok: true }),
  });
  const failClosedHandler = createFetchHandler({ endpoints: [lockedEp] });
  assert.equal((await failClosedHandler(new Request('https://edge.valdevra.dev/api/secret'))).status, 401);

  const stream = renderStreamingSsr({
    title: 'Pkg Server Stream',
    shellHtml: '<div><!--island:badge--></div>',
    islands: [{ id: 'badge', fallbackHtml: '...', resolve: async () => ({ html: '<span>Live</span>' }) }],
  });
  assert.ok((await stream.collectText()).includes('<span>Live</span>'));

  const scaffold = generateResourceScaffold({
    resourceName: 'Task',
    fields: [{ name: 'title', type: 'string', min: 2 }],
  });
  assert.equal(scaffold.length, 4);
});

test('@valdevra/server hardening: CORS allowlist, 413 body cap, SSR ranking/error recovery, key rotation, scopes & SQL CRUD', async () => {
  // 1. CORS allowlist & rateLimit bounded bucket
  const secPipe = createPipeline()
    .use(cors({ origin: ['https://app.valdevra.dev'], credentials: true, maxAge: 600 }))
    .use(rateLimit({ windowMs: 60_000, max: 1, maxEntries: 2 }));

  const allowedCors = await secPipe.handle({
    method: 'GET',
    path: '/ok',
    ip: '1.1.1.1',
    headers: { origin: 'https://app.valdevra.dev' },
  });
  assert.equal(allowedCors.response.headers['access-control-allow-origin'], 'https://app.valdevra.dev');
  assert.equal(allowedCors.response.headers['access-control-allow-credentials'], 'true');
  assert.equal(allowedCors.response.headers['vary'], 'Origin');

  const blockedCors = await secPipe.handle({
    method: 'GET',
    path: '/ok',
    ip: '2.2.2.2',
    headers: { origin: 'https://evil.example' },
  });
  assert.equal(blockedCors.response.headers['access-control-allow-origin'], undefined);

  const rateLimited = await secPipe.handle({ method: 'GET', path: '/ok', ip: '1.1.1.1' });
  assert.equal(rateLimited.response.status, 429);
  assert.ok(rateLimited.response.headers['retry-after']);

  // 2. Edge 413 payload limit + malformed URI protection + SSR ranking & loader error boundary
  const echoEp = defineEndpoint({
    id: 'echo',
    method: 'POST',
    path: '/api/echo',
    summary: 'Echo',
    requestSchema: v.object({ msg: v.string() }),
    handler: ({ body }) => body,
  });
  const ssrPages = [
    definePage({ path: '/docs/*slug', title: 'Wildcard', renderBody: (_d, c) => `<main>${c.path}</main>` }),
    definePage({ path: '/docs/intro', title: 'Static Intro', renderBody: () => '<main>Intro</main>' }),
    definePage<unknown>({
      path: '/boom',
      title: 'Boom',
      loader: () => { throw new Error('DB down'); },
      renderBody: () => '<main>never</main>',
    }),
  ];
  const edge = createFetchHandler({
    pages: ssrPages,
    endpoints: [echoEp],
    maxBodyBytes: 32,
  });

  const tooBig = await edge(
    new Request('https://edge.valdevra.dev/api/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ msg: 'x'.repeat(80) }),
    })
  );
  assert.equal(tooBig.status, 413);

  const staticWins = await edge(new Request('https://edge.valdevra.dev/docs/intro'));
  assert.ok((await staticWins.text()).includes('Static Intro'));

  const ssrBoom = await edge(new Request('https://edge.valdevra.dev/boom'));
  assert.equal(ssrBoom.status, 500);
  assert.equal(ssrBoom.headers.get('x-valdevra-ssr'), 'error');

  const compiler = compileAppRoutes(ssrPages, []);
  const badPct = await compiler.renderPage('/docs/%E0%A4%A');
  assert.equal(badPct.status, 404);

  // 3. JWT key rotation + nbf + requireScopes
  const oldJwt = createJwtManager({ secret: 'old_secret_12345' });
  const newJwt = createJwtManager({ secret: 'new_secret_67890', rotatedSecrets: ['old_secret_12345'], clockToleranceSec: 5 });
  const rotatedTok = await oldJwt.sign({ sub: 'u_rot', scopes: ['read:metrics'] });
  const verifiedRotated = await newJwt.verify(rotatedTok);
  assert.equal(verifiedRotated.valid, true);

  const futureTok = await newJwt.sign({ sub: 'u_fut', nbf: Math.floor(Date.now() / 1000) + 120 });
  const earlyCheck = await newJwt.verify(futureTok);
  assert.equal(earlyCheck.valid, false);

  const scopePipe = createPipeline()
    .use(authenticateJwtOrApiKey({ jwt: newJwt }))
    .use(requireScopes(['admin:write']));
  const scopeDeny = await scopePipe.handle({
    method: 'POST',
    path: '/admin',
    headers: { authorization: `Bearer ${rotatedTok}` },
  });
  assert.equal(scopeDeny.response.status, 403);

  // 4. Repository SQL CRUD (findByIdOn, updateOn, deleteOn) & migrateUpOn
  const tbl = defineTable<{ id: string; title: string }>({
    name: 'tasks',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), title: v.string().min(2) }),
  });
  const sqlLog: string[] = [];
  const driver = adaptSqlPool(
    {
      query: async (sql) => {
        sqlLog.push(sql);
        if (sql.includes('_valdevra_migrations')) return { rows: [], rowCount: 0 };
        if (sql.startsWith('SELECT * FROM tasks')) return { rows: [{ id: 't1', title: 'Old' }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      },
    },
    'postgres'
  );
  const taskRepo = createRepository(tbl, { dialect: 'postgres' });
  const updated = await taskRepo.updateOn(driver, 't1', { title: 'Updated' });
  assert.equal(updated.title, 'Updated');
  assert.equal(await taskRepo.deleteOn(driver, 't1'), true);
  const runner = createMigrationRunner([
    { version: 1, name: 'init_tasks', sqlUp: 'CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT)', sqlDown: 'DROP TABLE tasks', up: () => {}, down: () => {} },
  ]);
  const applied = await runner.migrateUpOn(driver);
  assert.equal(applied.length, 1);
  assert.ok(sqlLog.some((s) => s.startsWith('UPDATE tasks SET title = $1 WHERE id = $2')));
  assert.ok(sqlLog.some((s) => s.startsWith('DELETE FROM tasks WHERE id = $1')));

  // 5. Pipeline ValdevraHttpError handling & 5xx redaction
  const errPipe = createPipeline();
  const notFoundRes = await errPipe.handle({ method: 'GET', path: '/missing' }, () => {
    throw new ValdevraHttpError(404, 'Item missing', { code: 'ITEM_NOT_FOUND' });
  });
  assert.equal(notFoundRes.response.status, 404);
  assert.equal((notFoundRes.response.body as { code: string }).code, 'ITEM_NOT_FOUND');

  const internalRes = await errPipe.handle({ method: 'GET', path: '/secret-err' }, () => {
    throw new ValdevraHttpError(503, 'Internal DB password leaked');
  });
  assert.equal(internalRes.response.status, 503);
  assert.equal((internalRes.response.body as { error: string }).error, 'Internal Server Error');
});

test('@valdevra/server workflow engine: sequential stop, parallel concurrency, loop, branch, DAG cycle/resume & cancel', async () => {
  // 1. Sequential with retry + early stop
  let retryAttempt = 0;
  const seqRes = await runSequential<{ log: string[]; sum: number }>(
    [
      defineWorkflowStep({
        id: 'flaky-add',
        retries: 1,
        retryDelayMs: 5,
        run: (ctx) => {
          retryAttempt += 1;
          if (retryAttempt === 1) throw new Error('transient');
          ctx.state.log.push('first');
          return { sum: ctx.state.sum + 10 };
        },
      }),
      defineWorkflowStep({
        id: 'early-stop',
        run: (ctx) => {
          ctx.state.log.push('second');
          ctx.stop('done early');
          return { sum: ctx.state.sum + 5 };
        },
      }),
      defineWorkflowStep({
        id: 'skipped-after-stop',
        run: (ctx) => {
          ctx.state.log.push('third');
        },
      }),
    ],
    { log: [], sum: 0 }
  );
  assert.equal(seqRes.status, 'completed');
  assert.deepEqual(seqRes.state.log, ['first', 'second']);
  assert.equal(seqRes.state.sum, 15);
  assert.ok(seqRes.events.some((e) => e.type === 'step:retry'));

  // 2. Parallel with bounded concurrency
  let active = 0;
  let maxObserved = 0;
  const parRes = await runParallel<{ completed: string[] }>(
    ['a', 'b', 'c', 'd'].map((id) =>
      defineWorkflowStep({
        id,
        run: async (ctx) => {
          active += 1;
          maxObserved = Math.max(maxObserved, active);
          await new Promise((r) => setTimeout(r, 10));
          ctx.state.completed.push(id);
          active -= 1;
        },
      })
    ),
    { completed: [] },
    { concurrency: 2 }
  );
  assert.equal(parRes.status, 'completed');
  assert.equal(maxObserved, 2);
  assert.equal(parRes.state.completed.length, 4);

  // 3. Loop & Branch
  const loopRes = await runLoop(
    {
      name: 'counter-loop',
      maxIterations: 10,
      until: (s) => s.count >= 3,
      step: defineWorkflowStep<{ count: number }>({
        id: 'inc',
        run: (ctx) => ({ count: ctx.state.count + 1 }),
      }),
    },
    { count: 0 }
  );
  assert.equal(loopRes.status, 'completed');
  assert.equal(loopRes.iterations, 3);
  assert.equal(loopRes.state.count, 3);

  const branchRes = await runBranch<{ tier: string; discount: number }>(
    [
      {
        when: (s) => s.tier === 'enterprise',
        step: defineWorkflowStep({ id: 'ent', run: () => ({ discount: 25 }) }),
      },
    ],
    { tier: 'starter', discount: 0 },
    {
      fallback: defineWorkflowStep({ id: 'std', run: () => ({ discount: 5 }) }),
    }
  );
  assert.equal(branchRes.state.discount, 5);

  // 4. DAG cycle detection
  assert.throws(
    () =>
      createWorkflowEngine({
        name: 'cyclic',
        steps: [
          { id: 'a', dependsOn: ['b'], run: () => {} },
          { id: 'b', dependsOn: ['a'], run: () => {} },
        ],
      }),
    (err: unknown) => err instanceof ValdevraWorkflowError && err.code === 'WORKFLOW_CYCLE'
  );

  // 5. DAG checkpointed execution + resume
  let failFinalize = true;
  let setupCalls = 0;
  const store = createMemoryCheckpointStore<{ steps: string[] }>();
  const dag = createWorkflowEngine<{ steps: string[] }>({
    name: 'deploy-pipeline',
    checkpointStore: store,
    steps: [
      {
        id: 'build',
        run: (ctx) => {
          setupCalls += 1;
          ctx.state.steps.push('build');
        },
      },
      {
        id: 'skip-lint',
        dependsOn: ['build'],
        when: () => false,
        run: (ctx) => {
          ctx.state.steps.push('skip-lint');
        },
      },
      {
        id: 'publish',
        dependsOn: ['build', 'skip-lint'],
        run: (ctx) => {
          if (failFinalize) throw new Error('registry unavailable');
          ctx.state.steps.push('publish');
        },
      },
    ],
  });

  const firstRun = await dag.run({ steps: [] }, { runId: 'run_resume_1' });
  assert.equal(firstRun.status, 'failed');
  assert.deepEqual(firstRun.completedStepIds, ['build']);
  assert.deepEqual(firstRun.skippedStepIds, ['skip-lint']);

  failFinalize = false;
  const resumed = await dag.resume('run_resume_1');
  assert.equal(resumed.status, 'completed');
  assert.equal(setupCalls, 1); // build was not re-executed
  assert.deepEqual(resumed.state.steps, ['build', 'publish']);

  // 6. AbortSignal cancellation
  const ac = new AbortController();
  ac.abort();
  const cancelledRun = await dag.run({ steps: [] }, { signal: ac.signal });
  assert.equal(cancelledRun.status, 'cancelled');
  assert.ok(cancelledRun.events.some((e) => e.type === 'workflow:cancelled'));
});

test('@valdevra/server artifact store: versioning, SHA-256 digest, streaming, owner isolation, quotas & TTL', async () => {
  const artifacts = createArtifactStore({
    maxBytesPerArtifact: 64,
    maxTotalBytes: 80,
  });

  const v1 = await artifacts.save({
    key: 'reports/build.txt',
    ownerId: 'user_alice',
    contentType: 'text/plain',
    data: 'build v1 payload',
    metadata: { env: 'staging' },
  });
  assert.equal(v1.version, 1);
  assert.equal(v1.digestSha256.length, 64);

  const v2 = await artifacts.save({
    key: 'reports/build.txt',
    ownerId: 'user_alice',
    contentType: 'text/plain',
    data: 'build v2 payload!!',
  });
  assert.equal(v2.version, 2);
  assert.equal((await artifacts.listVersions('reports/build.txt')).length, 2);

  // Owner isolation check
  await assert.rejects(
    () => artifacts.load('reports/build.txt', { actorId: 'user_bob' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'FORBIDDEN'
  );

  // Streaming read check
  const stream = await artifacts.openReadStream('reports/build.txt', {
    version: 1,
    actorId: 'user_alice',
    chunkSize: 4,
  });
  assert.ok(stream);
  const decoded = await new Response(stream).text();
  assert.equal(decoded, 'build v1 payload');

  // Quota enforcement
  await assert.rejects(
    () =>
      artifacts.save({
        key: 'reports/huge.bin',
        ownerId: 'user_alice',
        data: new Uint8Array(65),
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'ARTIFACT_TOO_LARGE'
  );
  await assert.rejects(
    () =>
      artifacts.save({
        key: 'reports/exceed-total.bin',
        ownerId: 'user_alice',
        data: new Uint8Array(60),
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'STORAGE_QUOTA_EXCEEDED'
  );

  // TTL expiry & purge
  await artifacts.save({
    key: 'temp/ephemeral.txt',
    ownerId: 'user_alice',
    data: 'bye',
    ttlSeconds: 0.01,
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(await artifacts.load('temp/ephemeral.txt', { actorId: 'user_alice' }), null);
  assert.equal((await artifacts.listByOwner('user_alice')).length, 2);
  assert.equal(await artifacts.purgeExpired(), 0); // load already cleaned up expired version

  // Signed artifact access URLs & tamper verification
  const signedStore = createArtifactStore({ signingSecret: 'artifact-signing-secret-v1' });
  await signedStore.save({
    key: 'bundles/app.json',
    ownerId: 'user_alice',
    contentType: 'application/json',
    data: '{"ok":true}',
  });
  const signedUrl = await signedStore.createSignedAccessUrl({
    baseUrl: 'https://cdn.valdevra.dev/download',
    key: 'bundles/app.json',
    actorId: 'user_alice',
    version: 1,
    ttlSeconds: 60,
  });
  const parsedUrl = new URL(signedUrl);
  const tok = parsedUrl.searchParams.get('token')!;
  assert.ok(tok);
  const loadedFromToken = await signedStore.loadWithToken(tok);
  assert.equal(new TextDecoder().decode(loadedFromToken?.data), '{"ok":true}');

  // Tampered token must fail closed
  await assert.rejects(
    () => signedStore.loadWithToken(`${tok}tamper`),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_TOKEN'
  );
});

test('@valdevra/server SSE stream helper: RFC frames, newline injection safety, Response & AbortSignal close', async () => {
  const frame = formatSseFrame({
    id: 'evt-1\r\nevil: header',
    event: 'progress\nfake',
    retry: 1500,
    data: { pct: 50, msg: 'line1\nline2' },
  });
  assert.ok(frame.startsWith('id: evt-1evil: header\nevent: progressfake\nretry: 1500\ndata: '));

  const ac = new AbortController();
  const sse = createSseStream({ signal: ac.signal, retryMs: 2000 });
  sse.comment('connected');
  sse.send({ id: '1', event: 'tick', data: { count: 1 } });
  sse.send({ id: '2', event: 'done', data: 'finished\ncleanly' });
  sse.close();
  assert.equal(sse.isClosed(), true);

  const res = sse.toResponse();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const body = await res.text();
  assert.ok(body.includes('retry: 2000\n\n'));
  assert.ok(body.includes(': connected\n\n'));
  assert.ok(body.includes('event: tick\ndata: {"count":1}\n\n'));
  assert.ok(body.includes('data: finished\ndata: cleanly\n\n'));
});

test('@valdevra/server/adapters subpath export smoke check', async () => {
  const cache = createAdapterCache();
  await cache.set('adapter-k', { ok: true }, 30);
  assert.deepEqual(await cache.get('adapter-k'), { ok: true });
  const backend = createAdapterArtifactBackend();
  assert.equal(typeof backend.put, 'function');
  const ep = defineEndpoint({
    id: 'adapter-ep',
    method: 'GET',
    path: '/api/adapter-ping',
    summary: 'Adapter subpath ping',
    handler: () => ({ adapter: true }),
  });
  const handler = createAdapterFetchHandler({ endpoints: [ep] });
  const res = await handler(new Request('https://edge.valdevra.dev/api/adapter-ping'));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { adapter: true });
  assert.equal(typeof createAdapterS3Backend, 'function');
  assert.equal(typeof createAdapterGcsBackend, 'function');
});

test('@valdevra/server Phase 11: Multi-Tenancy Engine, S3 SigV4 / GCS Cloud Artifacts & Edge Deployers', async () => {
  // 1. Multi-Tenancy Registry, Header/Subdomain/Path Resolution & Fail-Closed Isolation
  const registry = createTenantRegistry([
    {
      id: 'tnt_acme',
      slug: 'acme-cloud',
      name: 'Acme Cloud',
      plan: 'enterprise',
      isolationMode: 'shared-row',
      quotas: { maxRequestsPerMinute: 2, maxStorageBytes: 100 },
    },
    {
      id: 'tnt_frozen',
      slug: 'frozen-org',
      name: 'Frozen Org',
      status: 'suspended',
      quotas: { maxRequestsPerMinute: 10 },
    },
  ]);

  const bySubdomain = resolveTenantFromRequest(
    new Request('https://acme-cloud.valdevra.dev/api/projects'),
    { registry, baseDomain: 'valdevra.dev' }
  );
  assert.equal(bySubdomain?.tenant.id, 'tnt_acme');
  assert.equal(bySubdomain?.strategy, 'subdomain');

  const byPath = resolveTenantFromRequest(
    { path: '/t/acme-cloud/billing/invoices', headers: {} },
    { registry }
  );
  assert.equal(byPath?.tenant.slug, 'acme-cloud');
  assert.equal(byPath?.strippedPath, '/billing/invoices');

  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/api/data', headers: { 'x-tenant-id': 'frozen-org' } },
        { registry }
      ),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'TENANT_SUSPENDED'
  );

  const pipe = createPipeline().use(tenantMiddleware({ registry, enforceRateLimit: true }));
  const r1 = await pipe.handle(
    { method: 'GET', path: '/items', headers: { 'x-tenant-id': 'acme-cloud' } },
    (ctx) => {
      ctx.res.body = { tenantId: ctx.state.tenantId };
    }
  );
  assert.equal(r1.response.status, 200);
  assert.equal(r1.response.headers['x-valdevra-tenant'], 'tnt_acme');
  await pipe.handle({ method: 'GET', path: '/items', headers: { 'x-tenant-id': 'acme-cloud' } });
  const r3Limited = await pipe.handle({ method: 'GET', path: '/items', headers: { 'x-tenant-id': 'acme-cloud' } });
  assert.equal(r3Limited.response.status, 429);

  const scopedWhere = scopeWhereByTenant<{ id: string; tenantId: string; amount: number }>(
    'tnt_acme',
    { amount: { gt: 10 } }
  );
  assert.equal(scopedWhere.tenantId, 'tnt_acme');
  assert.equal(scopeArtifactKeyForTenant('tnt_acme', 'exports/q1.csv'), 'tenants/tnt_acme/exports/q1.csv');

  // 2. AWS S3 SigV4 Artifact Backend & Presigned URL over In-Memory Web Fetch Transport
  const sig = await signAwsV4Request({
    method: 'PUT',
    url: 'https://my-bucket.s3.eu-west-2.amazonaws.com/test.txt',
    region: 'eu-west-2',
    credentials: { accessKeyId: 'AKIATEST', secretAccessKey: 'SECRETTEST' },
    body: 'hello-s3',
    now: new Date('2026-01-15T12:00:00Z'),
  });
  assert.ok(sig.headers['authorization'].startsWith('AWS4-HMAC-SHA256 Credential=AKIATEST/20260115/eu-west-2/s3/aws4_request'));
  assert.ok(sig.headers['x-amz-content-sha256']);

  const s3StoreMap = new Map<string, { body: Uint8Array; headers: Record<string, string> }>();
  const mockS3Fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const method = (init?.method ?? 'GET').toUpperCase();
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization ?? '';
    assert.ok(auth.includes('AWS4-HMAC-SHA256'));

    const objKey = url.pathname.replace(/^\/+/, '');
    if (method === 'GET' && url.searchParams.get('list-type') === '2') {
      const pfx = url.searchParams.get('prefix') ?? '';
      const contents = Array.from(s3StoreMap.entries())
        .filter(([k]) => !pfx || k.startsWith(pfx))
        .map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.body.byteLength}</Size><LastModified>2026-01-15T12:00:00Z</LastModified></Contents>`)
        .join('');
      return new Response(`<ListBucketResult>${contents}</ListBucketResult>`, { status: 200 });
    }
    if (method === 'PUT') {
      const raw = init?.body instanceof Uint8Array ? init.body : new TextEncoder().encode(String(init?.body ?? ''));
      const hdrs: Record<string, string> = {};
      for (const [k, val] of Object.entries((init?.headers ?? {}) as Record<string, string>)) {
        if (k.startsWith('x-amz-meta-') || k === 'content-type') hdrs[k] = val;
      }
      s3StoreMap.set(objKey, { body: raw, headers: hdrs });
      return new Response('', { status: 200 });
    }
    if (method === 'HEAD') {
      const entry = s3StoreMap.get(objKey);
      return entry ? new Response(null, { status: 200, headers: entry.headers }) : new Response(null, { status: 404 });
    }
    if (method === 'GET') {
      const entry = s3StoreMap.get(objKey);
      return entry ? new Response(new Uint8Array(entry.body), { status: 200, headers: entry.headers }) : new Response('', { status: 404 });
    }
    if (method === 'DELETE') {
      s3StoreMap.delete(objKey);
      return new Response('', { status: 204 });
    }
    return new Response('Unsupported', { status: 400 });
  };

  const s3Backend = createS3ArtifactBackend({
    bucket: 'valdevra-prod-artifacts',
    region: 'eu-west-2',
    accessKeyId: 'AKIATESTKEY1234',
    secretAccessKey: 'super-secret-signing-key',
    prefix: 'prod',
    fetch: mockS3Fetch,
  });
  const s3Artifacts = createArtifactStore({ backend: s3Backend });
  const savedS3 = await s3Artifacts.save({
    key: 'tenants/tnt_acme/report.json',
    ownerId: 'tnt_acme',
    contentType: 'application/json',
    data: '{"revenue":4200}',
  });
  assert.equal(savedS3.version, 1);
  const loadedS3 = await s3Artifacts.load('tenants/tnt_acme/report.json', { actorId: 'tnt_acme' });
  assert.equal(new TextDecoder().decode(loadedS3?.data), '{"revenue":4200}');
  const presignedUrl = await s3Backend.presignGetUrl('tenants/tnt_acme/report.json', { version: 1, expiresSeconds: 300 });
  assert.ok(presignedUrl.includes('X-Amz-Algorithm=AWS4-HMAC-SHA256'));
  assert.ok(presignedUrl.includes('X-Amz-Signature='));

  // 3. Google Cloud Storage (GCS) Backend over Mock Web Fetch
  const gcsMap = new Map<string, { body: Uint8Array; contentType: string; metadata: Record<string, string> }>();
  const mockGcsFetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const method = (init?.method ?? 'GET').toUpperCase();
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization ?? '';
    assert.equal(auth, 'Bearer ya29.test-gcs-token');

    if (method === 'POST' && url.pathname.includes('/upload/storage/v1/')) {
      const name = url.searchParams.get('name') ?? '';
      const raw = init?.body instanceof Uint8Array ? init.body : new TextEncoder().encode(String(init?.body ?? ''));
      gcsMap.set(name, { body: raw, contentType: 'text/plain', metadata: {} });
      return new Response(JSON.stringify({ name }), { status: 200 });
    }
    if (url.pathname.endsWith('/o') && method === 'GET') {
      const pfx = url.searchParams.get('prefix') ?? '';
      const items = Array.from(gcsMap.entries())
        .filter(([k]) => !pfx || k.startsWith(pfx))
        .map(([name, entry]) => ({
          name,
          size: String(entry.body.byteLength),
          contentType: entry.contentType,
          metadata: entry.metadata,
        }));
      return new Response(JSON.stringify({ items }), { status: 200 });
    }
    const objName = decodeURIComponent(url.pathname.split('/o/')[1] ?? '');
    if (method === 'PATCH') {
      const patch = JSON.parse(String(init?.body ?? '{}')) as { contentType?: string; metadata?: Record<string, string> };
      const existing = gcsMap.get(objName);
      if (existing) {
        if (patch.contentType) existing.contentType = patch.contentType;
        if (patch.metadata) existing.metadata = { ...existing.metadata, ...patch.metadata };
      }
      return new Response(JSON.stringify({ name: objName }), { status: 200 });
    }
    if (method === 'GET') {
      const existing = gcsMap.get(objName);
      if (!existing) return new Response('{}', { status: 404 });
      if (url.searchParams.get('alt') === 'media') {
        return new Response(new Uint8Array(existing.body), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          name: objName,
          size: String(existing.body.byteLength),
          contentType: existing.contentType,
          metadata: existing.metadata,
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const gcsBackend = createGcsArtifactBackend({
    bucket: 'valdevra-gcs-bucket',
    getAccessToken: async () => 'ya29.test-gcs-token',
    fetch: mockGcsFetch,
  });
  const gcsArtifacts = createArtifactStore({ backend: gcsBackend });
  await gcsArtifacts.save({
    key: 'logs/build.log',
    ownerId: 'tnt_acme',
    contentType: 'text/plain',
    data: 'GCS artifact verified!',
  });
  const loadedGcs = await gcsArtifacts.load('logs/build.log', { actorId: 'tnt_acme' });
  assert.equal(new TextDecoder().decode(loadedGcs?.data), 'GCS artifact verified!');

  // 4. Edge Platform CLI Deployers
  const edgeCfg = defineConfig({ appName: 'edge-tenant-api', target: 'edge', port: 3000 });
  const cfPlan = createDeploymentPlan({ platform: 'cloudflare-workers', config: edgeCfg });
  assert.equal(cfPlan.targetRuntime, 'edge-worker');
  assert.ok(cfPlan.files.some((f) => f.path === 'wrangler.toml' && f.content.includes('edge-tenant-api')));
  const flyPlan = createDeploymentPlan({ platform: 'fly-io', config: defineConfig({ appName: 'node-api', target: 'node' }), region: 'lhr' });
  assert.equal(flyPlan.targetRuntime, 'node-container');
  assert.ok(flyPlan.files.some((f) => f.path === 'fly.toml' && f.content.includes('primary_region = "lhr"')));
  assert.ok(flyPlan.files.some((f) => f.path === 'Dockerfile' && f.content.includes('USER valdevra')));
});

test('@valdevra/server Phase 12: GraphQL API Engine, DataLoader & React Server Components Flight Wire', async () => {
  // 1. Subpath adapter re-exports
  assert.equal(typeof createAdapterGraphqlHandler, 'function');
  assert.equal(typeof createAdapterDataLoader, 'function');
  assert.equal(typeof createAdapterRscHandler, 'function');
  assert.equal(typeof renderAdapterRscFlightStream, 'function');

  // 2. DataLoader microtask batching & cache hit tracking
  const dispatchedBatches: string[][] = [];
  const standaloneLoader = createDataLoader<string, { id: string; slug: string }>(async (keys) => {
    dispatchedBatches.push([...keys]);
    return keys.map((id) => ({ id, slug: `slug-${id}` }));
  });
  const [a, b, aCached] = await Promise.all([
    standaloneLoader.load('t1'),
    standaloneLoader.load('t2'),
    standaloneLoader.load('t1'),
  ]);
  assert.equal(a.slug, 'slug-t1');
  assert.equal(b.slug, 'slug-t2');
  assert.equal(aCached.id, 't1');
  assert.equal(dispatchedBatches.length, 1);
  assert.deepEqual(dispatchedBatches[0], ['t1', 't2']);
  assert.equal(standaloneLoader.getStats().batchCount, 1);
  assert.equal(standaloneLoader.getStats().cacheHits, 1);

  // 3. Schema compilation, SDL & GraphQL Web Fetch handler
  const itemSchema = v.object({
    id: v.string(),
    name: v.string(),
    tenantId: v.string(),
    priority: v.number().int(),
  });
  const records = [
    { id: 'p1', name: 'Edge Router', tenantId: 't1', priority: 1 },
    { id: 'p2', name: 'Flight Worker', tenantId: 't2', priority: 2 },
  ];
  const mutOrder: string[] = [];

  const gqlSchema = defineGraphqlSchema<{
    tenantLoader: ReturnType<typeof createDataLoader<string, { id: string; slug: string }>>;
  }>({
    types: {
      Tenant: {
        name: 'Tenant',
        fields: {
          id: { type: 'ID!' },
          slug: { type: 'String!' },
        },
      },
      Project: {
        name: 'Project',
        fields: {
          ...schemaToGraphqlFields(itemSchema),
          ownerTenant: {
            type: 'Tenant',
            resolve: (src: { tenantId: string }, _args, ctx) => ctx.tenantLoader.load(src.tenantId),
          },
        },
      },
    },
    query: {
      projects: graphqlQuery({
        type: '[Project!]!',
        args: { limit: { type: 'Int', defaultValue: 10 } },
        resolve: (_src, args) => records.slice(0, Number(args.limit ?? 10)),
      }),
    },
    mutation: {
      bump: graphqlMutation({
        type: 'String!',
        args: { label: { type: 'String!' } },
        resolve: (_src, args) => {
          mutOrder.push(String(args.label));
          return `ok:${String(args.label)}`;
        },
      }),
    },
  });

  const sdl = gqlSchema.printSdl();
  assert.ok(sdl.includes('type Project'));
  assert.ok(sdl.includes('priority: Int!'));
  assert.ok(sdl.includes('type Tenant'));

  let activeRequestLoader: ReturnType<typeof createDataLoader<string, { id: string; slug: string }>> | null = null;
  const gqlHandler = createGraphqlHandler({
    schema: gqlSchema,
    maxDepth: 5,
    maxComplexity: 25,
    createContext: () => {
      activeRequestLoader = createDataLoader<string, { id: string; slug: string }>(async (keys) =>
        keys.map((k) => ({ id: k, slug: `tenant-${k}` }))
      );
      return { tenantLoader: activeRequestLoader };
    },
  });

  // Query with variables, alias, fragment, @include directive & DataLoader N+1 batching
  const queryRes = await gqlHandler(
    new Request('https://edge.valdevra.dev/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        query: `
          fragment ProjectCore on Project {
            id
            projectName: name
            priority @include(if: $withPriority)
          }
          query LoadProjects($lim: Int = 2, $withPriority: Boolean!) {
            items: projects(limit: $lim) {
              ...ProjectCore
              ownerTenant {
                slug
              }
            }
          }
        `,
        variables: { withPriority: false },
      }),
    })
  );
  assert.equal(queryRes.status, 200);
  const queryJson = (await queryRes.json()) as {
    data: { items: Array<{ id: string; projectName: string; priority?: number; ownerTenant: { slug: string } }> };
    errors?: unknown[];
  };
  assert.equal(queryJson.errors, undefined);
  assert.equal(queryJson.data.items.length, 2);
  assert.equal(queryJson.data.items[0].projectName, 'Edge Router');
  assert.equal(queryJson.data.items[0].priority, undefined);
  assert.equal(queryJson.data.items[1].ownerTenant.slug, 'tenant-t2');
  assert.equal(activeRequestLoader!.getStats().batchCount, 1);

  // Serial mutations
  const mutRes = await gqlHandler(
    new Request('https://edge.valdevra.dev/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        query: 'mutation { first: bump(label: "alpha") second: bump(label: "beta") }',
      }),
    })
  );
  const mutJson = (await mutRes.json()) as { data: { first: string; second: string } };
  assert.deepEqual(mutOrder, ['alpha', 'beta']);
  assert.equal(mutJson.data.second, 'ok:beta');

  // Introspection (__schema & __type)
  const introRes = await gqlHandler(
    new Request('https://edge.valdevra.dev/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ __schema { queryType { name } types { name } } }' }),
    })
  );
  const introJson = (await introRes.json()) as {
    data: { __schema: { queryType: { name: string }; types: Array<{ name: string }> } };
  };
  assert.equal(introJson.data.__schema.queryType.name, 'Query');
  assert.ok(introJson.data.__schema.types.some((t) => t.name === 'Project'));

  // Complexity / Depth limit guard
  const deepRes = await gqlHandler(
    new Request('https://edge.valdevra.dev/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        query:
          '{ a: projects { id } b: projects { id } c: projects { id } d: projects { id } e: projects { id } f: projects { id } g: projects { id } h: projects { id } i: projects { id } j: projects { id } k: projects { id } l: projects { id } m: projects { id } n: projects { id } }',
      }),
    })
  );
  const deepJson = (await deepRes.json()) as { data: unknown; errors: Array<{ extensions?: { code?: string } }> };
  assert.equal(deepJson.data, null);
  assert.ok(deepJson.errors.some((e) => e.extensions?.code === 'MAX_COMPLEXITY_EXCEEDED'));

  // 4. React Server Components Flight Wire v1 & Server Actions
  const MetricBadgeRef = defineClientReference<{ title: string; count: number }>({
    id: 'valdevra.client.MetricBadge',
    name: 'MetricBadge',
  });

  const flight = renderRscFlightStream({
    exposeErrors: false,
    root: rscElement(
      'section',
      { className: 'flight-root' },
      rscElement('h1', null, 'Server Shell'),
      rscSuspense({
        fallback: rscElement('p', null, 'Loading metrics...'),
        children: rscElement(
          async () => {
            await new Promise((r) => setTimeout(r, 10));
            return rscElement(MetricBadgeRef, { title: 'Active Nodes', count: 12 });
          },
          null
        ),
      }),
      rscElement(
        () => {
          throw new Error('secret database password should never leak');
        },
        null
      )
    ),
  });

  const flightText = await flight.collectText();
  assert.equal(flight.headers['content-type'], 'text/x-component; charset=utf-8');
  assert.ok(flightText.includes(':M{"id":"valdevra.client.MetricBadge"'));
  assert.ok(flightText.includes(':S"react.suspense"'));
  assert.ok(flightText.includes(':E{"message":"Server component render error","digest":"VWF-RSC-'));
  assert.equal(flightText.includes('secret database password'), false);

  const ackAction = defineServerAction({
    id: 'ackCluster',
    inputSchema: v.object({ operator: v.string().min(2) }),
    handler: ({ operator }) => ({ acknowledgedBy: operator, status: 'ready' }),
  });

  const rscHandler = createRscHandler({
    actions: [ackAction],
    resolveRoot: () => rscElement('div', null, rscElement(MetricBadgeRef, { title: 'Edge', count: 3 })),
  });

  const rscGet = await rscHandler(new Request('https://edge.valdevra.dev/api/valdevra/rsc/flight'));
  assert.equal(rscGet.status, 200);
  assert.equal(rscGet.headers.get('content-type'), 'text/x-component; charset=utf-8');
  assert.ok((await rscGet.text()).includes('MetricBadge'));

  const badActionRes = await rscHandler(
    new Request('https://edge.valdevra.dev/api/valdevra/rsc/action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: 'ackCluster', args: { operator: 'x' } }),
    })
  );
  assert.equal(badActionRes.status, 400);

  const okActionRes = await rscHandler(
    new Request('https://edge.valdevra.dev/api/valdevra/rsc/action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: 'ackCluster', args: { operator: 'ops-lead' } }),
    })
  );
  assert.equal(okActionRes.status, 200);
  const okActionJson = (await okActionRes.json()) as {
    ok: boolean;
    result: { acknowledgedBy: string; status: string };
  };
  assert.equal(okActionJson.ok, true);
  assert.equal(okActionJson.result.acknowledgedBy, 'ops-lead');
});

test('@valdevra/server Phase 13: Native View SSR, Streaming Suspense & Page Document Exports', async () => {
  const StatusView = defineComponent<{ region: string; healthy: boolean }>(
    (props) =>
      h(
        Fragment,
        null,
        h(
          'section',
          { className: 'srv-status' },
          h(Show, {
            when: props.healthy,
            fallback: h('p', null, 'Degraded'),
            children: h('p', null, `Cluster nominal in ${props.region}`),
          }),
          h(For<string>, {
            each: ['api', 'ws'],
            keyFn: (k) => k,
            children: (svc) => h('li', null, svc),
          }),
          h(Dynamic, { component: 'small', children: 'v1' })
        )
      ),
    { name: 'StatusView', island: true }
  );

  const ssr = renderViewToString(h(StatusView, { region: 'eu-west-2', healthy: true }));
  assert.ok(ssr.html.includes('Cluster nominal in eu-west-2'));
  assert.ok(ssr.html.includes('data-vwf-island="StatusView"'));
  assert.equal(ssr.islands.length, 1);

  const fullDoc = renderValdevraPage({
    title: 'Server Native View',
    body: h(StatusView, { region: 'us-east-1', healthy: true }),
    state: { region: 'us-east-1' },
  });
  assert.ok(fullDoc.includes('<!doctype html>'));
  assert.ok(fullDoc.includes('data-vwf-ssr="native"'));

  const LazyWidget = lazyComponent(async () =>
    defineComponent(() => h('div', { className: 'ready' }, 'Loaded async'))
  );
  const stream = renderViewToStream(
    h(
      ErrorBoundary,
      { fallback: h('p', null, 'Failed') },
      h(Suspense, {
        fallback: h('p', null, 'Warming...'),
        children: h(LazyWidget, null),
      })
    )
  );
  const htmlStream = await new Response(stream).text();
  assert.ok(htmlStream.includes('Warming...'));
  assert.ok(htmlStream.includes('Loaded async'));
});

test('@valdevra/server Phase 14: Nested Layouts, Route Groups, Optional Params, Actions, Prefetch, SSG & ISR', async () => {
  // 1. File-based route compiler with (group), [id], [[optional]], [...catchAll], _layout, _error, _404
  const compiled = compileFileRoutes([
    'src/routes/(marketing)/_layout.ts',
    'src/routes/(marketing)/index.ts',
    'src/routes/(marketing)/releases/[[version]].ts',
    'src/routes/(auth)/settings/[section].ts',
    'src/routes/docs/[...slug].ts',
    'src/routes/_error.ts',
    'src/routes/_404.ts',
  ]);
  const indexEntry = compiled.find((e) => e.file.endsWith('index.ts'));
  assert.equal(indexEntry?.publicPattern, '/');
  assert.deepEqual(indexEntry?.groups, ['marketing']);
  const optEntry = compiled.find((e) => e.file.includes('[[version]]'));
  assert.equal(optEntry?.publicPattern, '/releases/:version?');
  assert.deepEqual(optEntry?.optionalParams, ['version']);
  assert.equal(compiled.find((e) => e.isErrorBoundary)?.publicPattern, '/');
  assert.equal(compiled.find((e) => e.isNotFound)?.isNotFound, true);

  assert.equal(
    buildHref('/(marketing)/releases/:version?', { version: '2.4.0' }, { tab: 'changelog' }),
    '/releases/2.4.0?tab=changelog'
  );
  assert.equal(buildHref('/(marketing)/releases/:version?', {}), '/releases');

  // 2. Nested layouts, route groups, parallel loaders, schema validation, error boundary, actions, prefetch & cancellation
  let stars = 5;
  let blockAuth = false;
  let loaderOrder: string[] = [];

  const router = createRouter([
    defineRoute({
      path: '/(marketing)',
      name: 'marketing-root',
      layout: true,
      meta: { section: 'marketing', cacheControl: 'public, max-age=60' },
      loader: async () => {
        loaderOrder.push('layout-start');
        await new Promise((r) => setTimeout(r, 10));
        loaderOrder.push('layout-end');
        return { brand: 'Valdevra', stars };
      },
      renderLayout: ({ data, childrenHtml }) =>
        `<div data-layout="marketing" data-stars="${(data as { stars: number }).stars}">${childrenHtml}</div>`,
      errorBoundary: ({ error }) => ({ caught: error.message }),
      children: [
        defineRoute({
          path: '/releases/:version?',
          name: 'releases',
          meta: { title: 'Releases' },
          actionSchema: v.object({ delta: v.number().int().min(1) }),
          loader: async ({ params }) => {
            loaderOrder.push('leaf-start');
            await new Promise((r) => setTimeout(r, 10));
            loaderOrder.push('leaf-end');
            return { version: params.version ?? 'latest', stars };
          },
          action: async ({ payload }) => {
            stars += payload.delta;
            return { stars };
          },
          renderPage: ({ data }) => {
            const d = data as { version: string; stars: number };
            return `<main>Release ${d.version} (${d.stars})</main>`;
          },
        }),
        defineRoute({
          path: '/boom',
          name: 'boom',
          loader: async () => {
            throw new Error('Loader exploded');
          },
        }),
      ],
    }),
    defineRoute({
      path: '/(auth)',
      name: 'auth-group',
      layout: true,
      guard: () => (blockAuth ? { allow: false, redirect: '/releases', reason: 'Auth required' } : { allow: true }),
      children: [
        defineRoute({
          path: '/account/:tab',
          name: 'account-tab',
          paramsSchema: v.object({ tab: v.enum(['profile', 'keys']) }),
          loader: async ({ params }) => ({ tab: params.tab }),
        }),
      ],
    }),
    defineRoute({
      path: '/slow/:id',
      name: 'slow-route',
      loader: async ({ params, signal: abortSig }) => {
        await new Promise((resolve) => setTimeout(resolve, 40));
        return { id: params.id, aborted: abortSig?.aborted ?? false };
      },
    }),
  ]);

  // Optional param omitted + parallel layout/leaf execution
  const omittedRes = await router.navigate('/releases');
  assert.equal(omittedRes.status, 'matched');
  assert.deepEqual(omittedRes.groups, ['marketing']);
  assert.equal(omittedRes.meta?.section, 'marketing');
  assert.equal(omittedRes.meta?.title, 'Releases');
  assert.equal(omittedRes.layouts?.length, 1);
  assert.equal((omittedRes.data as { version: string }).version, 'latest');
  assert.equal(omittedRes.renderedHtml, '<div data-layout="marketing" data-stars="5"><main>Release latest (5)</main></div>');
  assert.ok(loaderOrder.indexOf('leaf-start') < loaderOrder.indexOf('layout-end'));

  // Optional param provided + prefetch cache hit
  await router.prefetch('/releases/2.4.0');
  const prefetchedRes = await router.navigate('/releases/2.4.0');
  assert.equal(prefetchedRes.fromPrefetch, true);
  assert.equal((prefetchedRes.data as { version: string }).version, '2.4.0');
  assert.equal(router.getPrefetchStats().hits, 1);

  // Route action validation + mutation + active route revalidation
  const badAct = await router.submitAction('/releases/2.4.0', { delta: 0 });
  assert.equal(badAct.ok, false);
  const okAct = await router.submitAction<{ stars: number }>('/releases/2.4.0', { delta: 3 });
  assert.equal(okAct.ok, true);
  assert.equal(okAct.data?.stars, 8);
  assert.equal((okAct.revalidated?.data as { stars: number }).stars, 8);
  assert.ok(okAct.revalidated?.renderedHtml?.includes('Release 2.4.0 (8)'));

  // Params schema failure + nearest ancestor errorBoundary recovery
  const invalidParam = await router.navigate('/account/invalid');
  assert.equal(invalidParam.status, 'error');
  const boomRes = await router.navigate('/boom');
  assert.equal(boomRes.status, 'error');
  assert.deepEqual(boomRes.errorBoundaryResult, { caught: 'Loader exploded' });

  // Group guard redirect
  blockAuth = true;
  const blockedRes = await router.navigate('/account/keys');
  assert.equal(blockedRes.path, '/releases');
  assert.equal(blockedRes.status, 'matched');

  // Navigation cancellation via superseded navigation
  const firstNav = router.navigate('/slow/one');
  const secondNav = router.navigate('/slow/two');
  const [rSlow1, rSlow2] = await Promise.all([firstNav, secondNav]);
  assert.equal(rSlow1.status, 'cancelled');
  assert.equal(rSlow2.status, 'matched');
  assert.equal((rSlow2.data as { id: string }).id, 'two');

  // 3. Static Site Generation (buildStaticSite) + ISR Engine + Edge HTTP integration
  let nowMs = 1_700_000_000_000;
  let buildRev = 0;

  const staticRoutes = [
    defineStaticRoute({
      path: '/(marketing)/about',
      mode: 'ssg',
      title: 'About Valdevra',
      render: () => h('section', null, h('h1', null, 'About VWF')),
    }),
    defineStaticRoute({
      path: '/posts/:slug?',
      mode: 'isr',
      revalidateSeconds: 10,
      staleWhileRevalidateSeconds: 20,
      tags: (_d, params) => ['posts', `post:${params.slug ?? 'index'}`],
      fallback: 'blocking',
      getStaticPaths: () => [{ slug: 'hello' }],
      title: (_d, ctx) => `Post: ${ctx.params.slug ?? 'index'}`,
      loader: async ({ params }) => {
        buildRev += 1;
        return { slug: params.slug ?? 'index', rev: buildRev };
      },
      render: (data) => `<article><h1>${data.slug}</h1><p>rev:${data.rev}</p></article>`,
    }),
    defineStaticRoute({
      path: '/locked/:id',
      mode: 'ssg',
      fallback: false,
      getStaticPaths: () => [{ id: '1' }],
      title: (_d, ctx) => `Locked ${ctx.params.id}`,
      render: (_d, ctx) => `<p>Locked ${ctx.params.id}</p>`,
    }),
  ];

  const ssg = await buildStaticSite({ routes: staticRoutes, now: () => nowMs });
  assert.equal(ssg.manifest.totalPages, 3);
  assert.ok(ssg.artifactsByPath.has('/about'));
  assert.ok(ssg.artifactsByPath.has('/posts/hello'));
  assert.ok(ssg.artifactsByPath.get('/about')?.html.includes('<h1>About VWF</h1>'));

  const isr = createIsrEngine({
    routes: staticRoutes,
    initialArtifacts: ssg.artifacts,
    now: () => nowMs,
  });

  // Fresh HIT + ETag 304
  const hit1 = await isr.resolve('/posts/hello');
  assert.equal(hit1.cacheStatus, 'HIT');
  assert.equal(hit1.generationCount, 1);
  assert.ok(hit1.etag);
  const notMod = await isr.resolve('/posts/hello', { headers: { 'if-none-match': hit1.etag! } });
  assert.equal(notMod.status, 304);

  // Security bypass when Authorization/Cookie present
  const bypass = await isr.resolve('/posts/hello', { headers: { authorization: 'Bearer secret' } });
  assert.equal(bypass.cacheStatus, 'BYPASS');

  // Stale-While-Revalidate + single-flight deduplication
  nowMs += 15_000; // age 15s (between 10s revalidate and 10+20=30s SWR window)
  const [swrA, swrB] = await Promise.all([isr.resolve('/posts/hello'), isr.resolve('/posts/hello')]);
  assert.equal(swrA.cacheStatus, 'STALE');
  assert.equal(swrA.generationCount, 1);
  assert.equal(swrA.revalidationScheduled || swrB.revalidationScheduled, true);
  assert.equal(swrA.revalidationScheduled && swrB.revalidationScheduled, false); // coalesced single-flight
  await isr.waitForPendingRevalidations();

  const afterSwr = await isr.resolve('/posts/hello');
  assert.equal(afterSwr.cacheStatus, 'HIT');
  assert.equal(afterSwr.generationCount, 2);

  // On-demand tag revalidation + blocking fallback + fallback: false 404
  const tagReval = await isr.revalidateTag('posts', { immediate: false });
  assert.deepEqual(tagReval.invalidatedPaths, ['/posts/hello']);
  const missAfterInvalidation = await isr.resolve('/posts/hello');
  assert.equal(missAfterInvalidation.cacheStatus, 'MISS');

  const blockingMiss = await isr.resolve('/posts/new-post');
  assert.equal(blockingMiss.cacheStatus, 'MISS');
  assert.ok(blockingMiss.html.includes('new-post'));

  const strict404 = await isr.resolve('/locked/999');
  assert.equal(strict404.status, 404);
  assert.equal(strict404.cacheStatus, 'NOT_FOUND');

  // Edge Fetch Handler integration with ISR
  const edgeFetch = createFetchHandler({ isr });
  const edgeRes = await edgeFetch(new Request('https://edge.valdevra.dev/posts/new-post'));
  assert.equal(edgeRes.status, 200);
  assert.equal(edgeRes.headers.get('x-valdevra-cache'), 'HIT');
});

test('@valdevra/server Phase 17: PBKDF2 hashing, Account Lockout, JWT jti revocation/rotation & idempotent SeedRunner', async () => {
  const hasher = createPasswordHasher({ iterations: 15_000 });
  const hashed = await hasher.hashPassword('Valdevra#2026!');
  assert.ok(hashed.startsWith('$valdevra-pbkdf2$sha256$15000$'));
  assert.equal(await hasher.verifyPassword('Valdevra#2026!', hashed), true);
  assert.equal(await hasher.verifyPassword('wrong-password', hashed), false);

  const lockout = createAccountLockoutManager({ maxAttempts: 2, windowMs: 10_000, lockoutMs: 5_000 });
  const t0 = 1_000_000;
  assert.equal(lockout.isLocked('alice@valdevra.dev', t0), false);
  const f1 = lockout.recordFailure('alice@valdevra.dev', t0 + 100);
  assert.equal(f1.locked, false);
  assert.equal(f1.attemptsRemaining, 1);
  const f2 = lockout.recordFailure('alice@valdevra.dev', t0 + 200);
  assert.equal(f2.locked, true);
  assert.equal(lockout.isLocked('alice@valdevra.dev', t0 + 1000), true);
  assert.equal(lockout.isLocked('alice@valdevra.dev', t0 + 6000), false); // lockout expired

  const jwt = createJwtManager({ secret: 'server_phase17_jwt_secret_key_32bytes', defaultTtlSec: 120 });
  const tok1 = await jwt.sign({ sub: 'usr_1', roles: ['admin'] });
  const ver1 = await jwt.verify(tok1);
  assert.equal(ver1.valid, true);
  assert.ok(ver1.valid && ver1.claims.jti);

  const rotated = await jwt.rotateToken(tok1, 120);
  assert.equal(rotated.ok, true);
  if (!rotated.ok) throw new Error('Rotation failed');
  const checkOld = await jwt.verify(tok1);
  assert.equal(checkOld.valid, false);
  assert.equal(checkOld.valid ? '' : checkOld.reason, 'JWT token revoked');
  const checkNew = await jwt.verify(rotated.token);
  assert.equal(checkNew.valid, true);
  jwt.revokeToken(rotated.token, 120);
  assert.equal((await jwt.verify(rotated.token)).valid, false);

  const seededRoles: string[] = [];
  const runner = createSeedRunner([
    {
      id: '001_roles',
      check: () => seededRoles.length > 0,
      run: () => {
        seededRoles.push('admin', 'editor');
        return 2;
      },
    },
  ]);
  const run1 = await runner.run({});
  assert.equal(run1[0].status, 'seeded');
  assert.equal(run1[0].recordsAffected, 2);
  const run2 = await runner.run({});
  assert.equal(run2[0].status, 'skipped');
  const forced = await runner.run({}, { force: true });
  assert.equal(forced[0].status, 'seeded');
  assert.equal(runner.status()[0].seeded, true);

  // Confirm @valdevra/server re-exports security & cache cleanly
  assert.equal(validateOutboundUrl('http://10.0.0.5', { allowHttp: true }).ok, false);
  assert.equal(typeof ValdevraSecurityError, 'function');
  const tagCache = createTagCache({ maxEntries: 8 });
  tagCache.set('srv:1', { ok: true }, { tags: ['srv'] });
  assert.equal(tagCache.invalidateTag('srv'), 1);
});

test('@valdevra/server Phase 18C: WS reconnect/backpressure, ISR thundering-herd & invalidation fence, TagCache race & SQL rollbackOn', async () => {
  // 1. WebSocket Channel Client reconnect, bufferedAmount backpressure, room switch & bounded seenEventIds
  interface FakeSocketInstance {
    url: string;
    readyState: number;
    bufferedAmount: number;
    sent: string[];
    onopen: (() => void) | null;
    onmessage: ((evt: { data: string }) => void) | null;
    onclose: (() => void) | null;
    onerror: (() => void) | null;
    send(data: string): void;
    close(): void;
  }

  const sockets: FakeSocketInstance[] = [];
  class MockWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    url: string;
    readyState = MockWebSocket.CONNECTING;
    bufferedAmount = 0;
    sent: string[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((evt: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(url: string) {
      this.url = url;
      sockets.push(this);
    }
    send(data: string) {
      this.sent.push(data);
    }
    close() {
      this.readyState = MockWebSocket.CLOSED;
    }
  }

  const origWs = (globalThis as { WebSocket?: unknown }).WebSocket;
  (globalThis as { WebSocket?: unknown }).WebSocket = MockWebSocket;
  try {
    const statuses: string[] = [];
    const dropped: string[] = [];
    const receivedEvents: string[] = [];

    const client = createChannelClient({
      url: 'wss://valdevra.test/ws/channels',
      room: 'room-a',
      clientId: 'cli_stress',
      displayName: 'StressUser',
      maxPendingQueue: 4,
      maxBufferedAmountBytes: 2048,
      maxSeenEvents: 16,
      reconnectBaseDelayMs: 15,
      reconnectMaxDelayMs: 40,
      onStatusChange: (s) => statuses.push(s),
      onEvent: (rec) => receivedEvents.push(rec.id),
      onBackpressureDrop: (raw) => dropped.push(raw),
    });

    // Offline switchRoom must not emit duplicate channel:join frames; queue caps at 4
    client.switchRoom('room-b');
    for (let i = 0; i < 7; i++) {
      client.publish('tick', { seq: i });
    }
    const preStats = client.getStats();
    assert.equal(preStats.pendingQueueSize, 4);
    assert.equal(preStats.droppedMessages, 3);
    assert.equal(dropped.length, 3);
    assert.equal(client.getRoom(), 'room-b');

    client.connect();
    assert.equal(sockets.length, 1);
    const sock1 = sockets[0];
    // Simulate congested socket buffer before open -> join sends directly, queued publishes pause under backpressure
    sock1.bufferedAmount = 4096;
    sock1.readyState = MockWebSocket.OPEN;
    sock1.onopen?.();
    assert.equal(sock1.sent.length, 1);
    assert.equal(JSON.parse(sock1.sent[0]).room, 'room-b');
    assert.equal(client.getStats().pendingQueueSize, 4);

    // Drain once socket buffer clears
    sock1.bufferedAmount = 0;
    client.flushQueue();
    assert.equal(sock1.sent.length, 5);
    assert.equal(client.getStats().pendingQueueSize, 0);

    // Verify bounded seenEventIds eviction (16 cap across 24 distinct inbound events + duplicate rejection)
    for (let i = 0; i < 24; i++) {
      const rec = {
        id: `ev_${i}`,
        room: 'room-b',
        event: 'tick',
        payload: i,
        senderId: 'other',
        senderName: 'Other',
        timestamp: Date.now(),
      };
      sock1.onmessage?.({ data: JSON.stringify({ type: 'channel:event', room: 'room-b', record: rec }) });
      // Duplicate immediate delivery must be ignored
      sock1.onmessage?.({ data: JSON.stringify({ type: 'channel:event', room: 'room-b', record: rec }) });
    }
    assert.equal(receivedEvents.length, 24);
    assert.equal(client.getStats().seenEventsCount, 16);

    // Drop connection -> exponential backoff reconnect -> second socket connects
    sock1.readyState = MockWebSocket.CLOSED;
    sock1.onclose?.();
    assert.equal(statuses.at(-1), 'reconnecting');
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(sockets.length, 2);
    const sock2 = sockets[1];
    sock2.readyState = MockWebSocket.OPEN;
    sock2.onopen?.();
    assert.equal(client.getStats().status, 'connected');
    assert.equal(JSON.parse(sock2.sent[0]).type, 'channel:join');

    client.disconnect();
    assert.equal(client.getStats().status, 'disconnected');
  } finally {
    (globalThis as { WebSocket?: unknown }).WebSocket = origWs;
  }

  // 2. ISR Single-Flight Thundering Herd & Concurrent Invalidation Fence
  let isrDataRev = 1;
  let loaderInvocations = 0;
  const herdRoutes = [
    defineStaticRoute({
      path: '/posts/:slug',
      mode: 'isr',
      revalidateSeconds: 5,
      staleWhileRevalidateSeconds: 15,
      tags: ['herd-posts'],
      title: (data) => `Post ${data.slug}`,
      loader: async ({ params }) => {
        loaderInvocations += 1;
        const capturedRev = isrDataRev;
        await new Promise((r) => setTimeout(r, 25));
        return { slug: params.slug, rev: capturedRev };
      },
      render: (data) => `<article data-rev="${data.rev}">${data.slug}:v${data.rev}</article>`,
    }),
  ];

  const isrEngine = createIsrEngine({ routes: herdRoutes });
  // 40-way cold thundering herd -> exactly 1 loader invocation
  const herdResults = await Promise.all(Array.from({ length: 40 }, () => isrEngine.resolve('/posts/stress')));
  assert.equal(loaderInvocations, 1);
  assert.ok(herdResults.every((r) => r.status === 200 && r.html.includes('stress:v1')));

  // Race: trigger miss regeneration while v1 is in-flight, invalidate mid-flight after switching source to v2
  await isrEngine.revalidatePath('/posts/stress');
  isrDataRev = 1;
  const staleInFlightPromise = isrEngine.resolve('/posts/stress');
  await new Promise((r) => setTimeout(r, 5));
  isrDataRev = 2;
  await isrEngine.revalidatePath('/posts/stress'); // bumps invalidation epoch while v1 is still running!
  const staleResolved = await staleInFlightPromise;
  assert.ok(staleResolved.html.includes('stress:v1'));

  // Cache MUST NOT contain v1 stale write-back; next resolve builds fresh v2!
  const postInvalidation = await isrEngine.resolve('/posts/stress');
  assert.equal(postInvalidation.cacheStatus, 'MISS');
  assert.ok(postInvalidation.html.includes('stress:v2'));

  // Same race check for revalidateTag while flight is running
  await isrEngine.revalidatePath('/posts/tagged');
  isrDataRev = 10;
  const tagFlightPromise = isrEngine.resolve('/posts/tagged');
  await new Promise((r) => setTimeout(r, 5));
  isrDataRev = 11;
  await isrEngine.revalidateTag('herd-posts');
  await tagFlightPromise;
  const freshAfterTagRace = await isrEngine.resolve('/posts/tagged');
  assert.ok(freshAfterTagRace.html.includes('tagged:v11'));

  // 3. TagCache concurrent getOrSet stampede & invalidation race fence
  const tagCacheStress = createTagCache({ maxEntries: 16 });
  let cacheFetchCount = 0;
  let cacheBackendVersion = 1;
  const stampede = await Promise.all(
    Array.from({ length: 30 }, () =>
      tagCacheStress.getOrSet(
        'hot-key',
        async () => {
          cacheFetchCount += 1;
          const vSnap = cacheBackendVersion;
          await new Promise((r) => setTimeout(r, 15));
          return { v: vSnap };
        },
        { tags: ['hot-tag'] }
      )
    )
  );
  assert.equal(cacheFetchCount, 1);
  assert.equal(stampede.filter((s) => s.source === 'miss').length, 1);
  assert.equal(stampede.filter((s) => s.source === 'deduped').length, 29);

  // Invalidate mid-flight -> stale v1 must NOT persist in cache
  tagCacheStress.invalidateTag('hot-tag');
  cacheBackendVersion = 1;
  const midFlightGetOrSet = tagCacheStress.getOrSet(
    'race-key',
    async () => {
      const snap = cacheBackendVersion;
      await new Promise((r) => setTimeout(r, 25));
      return { v: snap };
    },
    { tags: ['race-tag'] }
  );
  // Register tag entry cleanly then start another fetch to race invalidateTag
  await midFlightGetOrSet;
  tagCacheStress.delete('race-key');
  cacheBackendVersion = 1;
  const racingSet = tagCacheStress.getOrSet(
    'race-key',
    async () => {
      const snap = cacheBackendVersion;
      await new Promise((r) => setTimeout(r, 25));
      return { v: snap };
    },
    { tags: ['race-tag'] }
  );
  await new Promise((r) => setTimeout(r, 5));
  cacheBackendVersion = 2;
  tagCacheStress.delete('race-key');
  await racingSet;
  assert.equal(tagCacheStress.get('race-key').hit, false);
  const recovered = await tagCacheStress.getOrSet(
    'race-key',
    async () => ({ v: cacheBackendVersion }),
    { tags: ['race-tag'] }
  );
  assert.equal(recovered.source, 'miss');
  assert.equal(recovered.value.v, 2);

  // 4. Transactional SQL migration apply & rollbackOn(driver) + failure rollback guard
  const appliedMigRows: Array<{ version: number; name: string; applied_at: string }> = [];
  const sqlLog: string[] = [];
  let failNextDown = false;
  const sqlDriver = adaptSqlPool(
    {
      query: async (sql, params = []) => {
        sqlLog.push(sql);
        if (sql.includes('SELECT version, name, applied_at') && sql.includes('ORDER BY version DESC')) {
          return { rows: [...appliedMigRows].sort((a, b) => b.version - a.version) as Array<Record<string, unknown>>, rowCount: appliedMigRows.length };
        }
        if (sql.includes('SELECT version, name, applied_at')) {
          return { rows: [...appliedMigRows].sort((a, b) => a.version - b.version) as Array<Record<string, unknown>>, rowCount: appliedMigRows.length };
        }
        if (sql.startsWith('INSERT INTO _valdevra_migrations')) {
          appliedMigRows.push({
            version: Number(params[0]),
            name: String(params[1]),
            applied_at: String(params[2]),
          });
        }
        if (sql.startsWith('DELETE FROM _valdevra_migrations')) {
          const targetVer = Number(params[0]);
          const idx = appliedMigRows.findIndex((r) => r.version === targetVer);
          if (idx >= 0) appliedMigRows.splice(idx, 1);
        }
        if (sql === 'DROP INDEX idx_orders_org;' && failNextDown) {
          throw new Error('Lock timeout during DROP INDEX');
        }
        return { rows: [], rowCount: 1 };
      },
    },
    'postgres'
  );

  const migRunner = createMigrationRunner([
    {
      version: 1,
      name: 'create_orders',
      sqlUp: 'CREATE TABLE orders (id TEXT PRIMARY KEY, org_id TEXT);',
      sqlDown: 'DROP TABLE orders;',
      up: () => {},
      down: () => {},
    },
    {
      version: 2,
      name: 'add_orders_idx',
      sqlUp: 'CREATE INDEX idx_orders_org ON orders(org_id);',
      sqlDown: 'DROP INDEX idx_orders_org;',
      up: () => {},
      down: () => {},
    },
  ]);

  const upRes = await migRunner.migrateUpOn(sqlDriver);
  assert.deepEqual(upRes.map((r) => r.version), [1, 2]);
  assert.equal(appliedMigRows.length, 2);

  // Failed rollback transaction keeps migration record intact!
  failNextDown = true;
  await assert.rejects(() => migRunner.rollbackOn(sqlDriver, 1), /Lock timeout/);
  assert.equal(appliedMigRows.length, 2);
  assert.ok(sqlLog.includes('ROLLBACK'));

  // Healthy rollback executes sqlDown & deletes version 2 cleanly inside transaction
  failNextDown = false;
  const downRes = await migRunner.rollbackOn(sqlDriver, 1);
  assert.deepEqual(downRes.map((r) => r.version), [2]);
  assert.deepEqual(appliedMigRows.map((r) => r.version), [1]);
});

test('@valdevra/server deployers: sanitizes TOML, JSON, Dockerfile & shell values against malformed inputs', () => {
  const dirtyConfig = defineConfig({
    appName: 'Acme "API"\n$(whoami)',
    target: 'edge',
    routing: 'file-based"\nfoo' as never,
    port: 99999, // out of 1-65535 -> clamps to 3000
  });

  const cfFiles = generateDeployBundle({
    platform: 'cloudflare-workers',
    config: dirtyConfig,
    compatibilityDate: 'invalid-date"; rm -rf /',
  });
  const wrangler = cfFiles.find((f) => f.path === 'wrangler.toml')?.content ?? '';
  assert.match(wrangler, /name = "acme-api-whoami"/);
  assert.match(wrangler, /compatibility_date = "2026-01-15"/);
  assert.equal(wrangler.includes('$(whoami)'), false);
  assert.equal(wrangler.includes('rm -rf'), false);

  const flyPlan = createDeploymentPlan({
    platform: 'fly-io',
    config: dirtyConfig,
    region: 'ord"\n[env]\nEVIL="1',
  });
  const flyToml = flyPlan.files.find((f) => f.path === 'fly.toml')?.content ?? '';
  const dockerfile = flyPlan.files.find((f) => f.path === 'Dockerfile')?.content ?? '';
  assert.match(flyToml, /app = "acme-api-whoami"/);
  assert.match(flyToml, /primary_region = "ord-env-evil-1"/);
  assert.match(flyToml, /internal_port = 3000/);
  assert.match(dockerfile, /EXPOSE 3000/);

  const dockerPlan = createDeploymentPlan({
    platform: 'docker-node',
    config: dirtyConfig,
  });
  assert.equal(dockerPlan.appName, 'acme-api-whoami');
  assert.match(dockerPlan.deployCommand, /^docker build -t acme-api-whoami:latest \. && docker run -p 3000:3000/);
});
