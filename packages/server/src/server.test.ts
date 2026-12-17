import test from 'node:test';
import assert from 'node:assert/strict';
import { v } from '../../../src/valdevra/validator.ts';
import { adaptSqlPool } from '../../../src/valdevra/adapters.ts';
import { ValdevraHttpError } from '../../../src/valdevra/telemetry.ts';
import {
  authenticateJwtOrApiKey,
  buildHref,
  buildStaticSite,
  compileAggregateSql,
  compileAppRoutes,
  compileDeleteWhereSql,
  compileFileRoutes,
  compileInsertManySql,
  compileUpdateWhereSql,
  compileUpsertSql,
  compress,
  compressWebResponse,
  cors,
  createApiKeyStore,
  createArtifactStore,
  createChannelClient,
  createDataLoader,
  createDeploymentPlan,
  createEventBus,
  createFetchHandler,
  createGcsArtifactBackend,
  createGraphqlHandler,
  createIsrEngine,
  createJobQueue,
  createJwtManager,
  createAccountLockoutManager,
  createMemoryCheckpointStore,
  createMemoryRealtimeAdapter,
  createMemorySessionBackend,
  createMigrationRunner,
  createOAuth2Client,
  createOidcClient,
  createOneTimeTokenStore,
  createPasswordHasher,
  createPipeline,
  createRealtimeHub,
  createRepository,
  createRouter,
  createRscHandler,
  createS3ArtifactBackend,
  createScheduler,
  createSeedRunner,
  createServerSessionStore,
  createSseStream,
  createTagCache,
  createTenantRegistry,
  createTotpManager,
  createWorkflowEngine,
  createGenericOAuthConfig,
  createGitHubOAuthConfig,
  createGoogleOidcConfig,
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
  fetchOidcDiscovery,
  For,
  formatSseFrame,
  Fragment,
  generateDeployBundle,
  generateOpenApiSpec,
  generateResourceScaffold,
  generateTypeScriptClient,
  graphqlMutation,
  graphqlQuery,
  h,
  lazyComponent,
  matchesCronExpression,
  mountEndpoints,
  negotiateAccept,
  negotiateEncoding,
  negotiateLanguage,
  negotiateResponse,
  parseCookies,
  parseRequestBody,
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
  sessionMiddleware,
  Show,
  signAwsV4Request,
  Suspense,
  tenantMiddleware,
  timeout,
  ValdevraArtifactError,
  ValdevraOAuthError,
  ValdevraSecurityError,
  ValdevraTenantError,
  ValdevraWorkflowError,
  validateBody,
  validateOutboundUrl,
  verifyJwtWithJwks,
  createTestHttpClient,
  type AuthEvent,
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
  createTestHttpClient as createAdapterTestHttpClient,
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
    const pongs: Array<{ ts: number; serverTime: number }> = [];

    const client = createChannelClient({
      url: 'wss://valdevra.test/ws/channels',
      room: 'room-a',
      clientId: 'cli_stress',
      displayName: 'StressUser',
      token: 'client-jwt-token',
      maxPendingQueue: 4,
      maxBufferedAmountBytes: 2048,
      maxSeenEvents: 16,
      reconnectBaseDelayMs: 15,
      reconnectMaxDelayMs: 40,
      onStatusChange: (s) => statuses.push(s),
      onEvent: (rec) => receivedEvents.push(rec.id),
      onPong: (info) => pongs.push(info),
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
    assert.equal(JSON.parse(sock1.sent[0]).token, 'client-jwt-token');
    assert.equal(client.getStats().pendingQueueSize, 4);

    // Client ping & server channel:pong handling
    assert.equal(client.ping(), true);
    assert.equal(JSON.parse(sock1.sent[1]).type, 'channel:ping');
    sock1.onmessage?.({ data: JSON.stringify({ type: 'channel:pong', ts: 777, serverTime: 1700000001234 }) });
    assert.equal(pongs.length, 1);
    assert.equal(pongs[0]?.serverTime, 1700000001234);
    assert.equal(client.getStats().lastPongAt, 1700000001234);

    // Drain once socket buffer clears
    sock1.bufferedAmount = 0;
    client.flushQueue();
    assert.equal(sock1.sent.length, 6);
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

test('@valdevra/server Phase 21: Edge multi-format body parsing, upload security & RFC content negotiation', async () => {
  // 1. application/x-www-form-urlencoded + prototype-pollution guard + Edge Fetch endpoint integration
  const formEp = defineEndpoint({
    id: 'form-submit',
    method: 'POST',
    path: '/api/contact',
    summary: 'Form submit',
    requestSchema: v.object({
      email: v.string().email(),
      topic: v.string(),
    }),
    handler: ({ body }) => ({ accepted: true, body }),
  });

  // 2. multipart/form-data upload endpoint with security validation & path sanitization
  const uploadEp = defineEndpoint<{ title?: string }>({
    id: 'upload-asset',
    method: 'POST',
    path: '/api/upload',
    summary: 'Multipart upload',
    handler: ({ body, files }) => ({
      title: body.title,
      files: (files ?? []).map((f) => ({
        fieldName: f.fieldName,
        name: f.name,
        originalName: f.originalName,
        detectedMime: f.detectedMime,
        size: f.size,
      })),
    }),
  });

  // 3. text/plain endpoint
  const textEp = defineEndpoint<string>({
    id: 'ingest-log',
    method: 'POST',
    path: '/api/logs',
    summary: 'Text ingest',
    handler: ({ body }) => ({ chars: body.length, line: body }),
  });

  const handler = createFetchHandler({
    endpoints: [formEp, uploadEp, textEp],
    maxBodyBytes: 64 * 1024,
    maxUploadFiles: 2,
    allowedUploadMimes: ['image/png', 'text/plain'],
  });

  const urlEncodedRes = await handler(
    new Request('https://edge.valdevra.dev/api/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'email=ops%40valdevra.dev&topic=edge&__proto__=polluted',
    })
  );
  assert.equal(urlEncodedRes.status, 201);
  const urlEncodedJson = (await urlEncodedRes.json()) as { accepted: boolean; body: Record<string, unknown> };
  assert.equal(urlEncodedJson.accepted, true);
  assert.equal(urlEncodedJson.body.email, 'ops@valdevra.dev');
  assert.equal(Object.prototype.hasOwnProperty.call(urlEncodedJson.body, '__proto__'), false);

  // Valid PNG magic bytes with traversal filename -> sanitized filename, accepted
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const goodForm = new FormData();
  goodForm.append('title', 'Release Banner');
  goodForm.append('avatar', new File([pngBytes], '../../secrets/banner.png', { type: 'image/png' }));

  const goodUploadRes = await handler(
    new Request('https://edge.valdevra.dev/api/upload', {
      method: 'POST',
      body: goodForm,
    })
  );
  assert.equal(goodUploadRes.status, 201);
  const goodUploadJson = (await goodUploadRes.json()) as {
    title: string;
    files: Array<{ name: string; detectedMime: string; size: number }>;
  };
  assert.equal(goodUploadJson.title, 'Release Banner');
  assert.equal(goodUploadJson.files[0].name, 'banner.png');
  assert.equal(goodUploadJson.files[0].detectedMime, 'image/png');
  assert.equal(goodUploadJson.files[0].size, pngBytes.byteLength);

  // Spoofed Windows PE executable disguised as image/png -> fail-closed 400 INVALID_UPLOAD
  const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);
  const evilForm = new FormData();
  evilForm.append('title', 'Trojan');
  evilForm.append('avatar', new File([exeBytes], 'logo.png', { type: 'image/png' }));
  const spoofedRes = await handler(
    new Request('https://edge.valdevra.dev/api/upload', {
      method: 'POST',
      body: evilForm,
    })
  );
  assert.equal(spoofedRes.status, 400);
  const spoofedJson = (await spoofedRes.json()) as { code: string };
  assert.equal(spoofedJson.code, 'INVALID_UPLOAD');

  // Text & binary direct parseRequestBody checks + chunked maxBodyBytes enforcement
  const textRes = await handler(
    new Request('https://edge.valdevra.dev/api/logs', {
      method: 'POST',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: 'READY worker-1',
    })
  );
  assert.equal(textRes.status, 201);
  assert.deepEqual(await textRes.json(), { chars: 14, line: 'READY worker-1' });

  const binParsed = await parseRequestBody(
    new Request('https://edge.valdevra.dev/bin', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array([10, 20, 30]),
    })
  );
  assert.equal(binParsed.kind, 'binary');
  assert.deepEqual(Array.from(binParsed.body as Uint8Array), [10, 20, 30]);

  await assert.rejects(
    () =>
      parseRequestBody(
        new Request('https://edge.valdevra.dev/form', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: 'a=1&b=2&c=3',
        }),
        { maxFields: 2 }
      ),
    (err: unknown) => err instanceof ValdevraHttpError && err.code === 'TOO_MANY_FIELDS'
  );

  // 4. Content negotiation (Accept, Accept-Encoding, Accept-Language, 406 Not Acceptable)
  assert.equal(
    negotiateAccept('text/html;q=0.7, application/json;q=0.95, */*;q=0.1', ['text/html', 'application/json']),
    'application/json'
  );
  assert.equal(
    negotiateAccept('text/html;q=0, */*;q=0.8', ['text/html', 'text/plain']),
    'text/plain'
  );
  assert.equal(
    negotiateAccept('application/xml', ['application/json', 'text/html']),
    null
  );
  assert.equal(
    negotiateEncoding('br, deflate;q=0.9, gzip;q=0.6'),
    'deflate'
  );
  assert.equal(
    negotiateEncoding('gzip;q=0, *;q=0.5', ['gzip', 'deflate']),
    'deflate'
  );
  assert.equal(
    negotiateLanguage('es-MX, en-US;q=0.8, *;q=0.1', ['en', 'fr', 'es']),
    'es'
  );

  const htmlNeg = negotiateResponse(
    new Request('https://edge.valdevra.dev/item', { headers: { accept: 'text/html' } }),
    { ok: true },
    { htmlRenderer: () => '<h1>Item OK</h1>' }
  );
  assert.equal(htmlNeg.status, 200);
  assert.equal(htmlNeg.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(htmlNeg.headers.get('vary'), 'Accept');
  assert.equal(await htmlNeg.text(), '<h1>Item OK</h1>');

  const notAcc = negotiateResponse(
    new Request('https://edge.valdevra.dev/item', { headers: { accept: 'application/pdf' } }),
    { ok: true },
    { strict: true }
  );
  assert.equal(notAcc.status, 406);
});

test('@valdevra/server Phase 21: Web CompressionStream gzip/deflate middleware, HEAD & AbortSignal timeout middleware', async () => {
  // 1. compress() middleware inside createPipeline() & createFetchHandler({ compress, timeoutMs })
  const bigMessage = 'valdevra-edge-payload-'.repeat(40);
  const compPipe = createPipeline().use(compress({ thresholdBytes: 64 }));

  const gzPipeRes = await compPipe.handle(
    { method: 'GET', path: '/big', headers: { 'accept-encoding': 'gzip, deflate' } },
    (ctx) => {
      ctx.res.body = { message: bigMessage };
    }
  );
  assert.equal(gzPipeRes.response.headers['content-encoding'], 'gzip');
  assert.ok(gzPipeRes.response.headers['vary']?.includes('Accept-Encoding'));
  assert.ok(gzPipeRes.response.body instanceof Uint8Array);

  // Decompress via Web DecompressionStream to confirm valid RFC 1952 gzip bytes
  const decompressedStream = new Blob([new Uint8Array(gzPipeRes.response.body as Uint8Array)])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  const decodedJson = JSON.parse(await new Response(decompressedStream).text()) as { message: string };
  assert.equal(decodedJson.message, bigMessage);

  // Respect Cache-Control: no-transform & below threshold
  const noTransformRes = await compPipe.handle(
    {
      method: 'GET',
      path: '/no-transform',
      headers: { 'accept-encoding': 'gzip', 'cache-control': 'no-transform' },
    },
    (ctx) => {
      ctx.res.body = { message: bigMessage };
    }
  );
  assert.equal(noTransformRes.response.headers['content-encoding'], undefined);

  // End-to-end Edge Fetch handler with compression, HEAD semantics & timeout
  const bigEp = defineEndpoint({
    id: 'big-ep',
    method: 'GET',
    path: '/api/big',
    summary: 'Big compressed payload',
    handler: () => ({ message: bigMessage }),
  });
  const slowEp = defineEndpoint({
    id: 'slow-ep',
    method: 'GET',
    path: '/api/slow',
    summary: 'Slow route',
    handler: async () => {
      await new Promise((r) => setTimeout(r, 80));
      return { ok: true };
    },
  });

  const edge = createFetchHandler({
    endpoints: [bigEp, slowEp],
    compress: { thresholdBytes: 64 },
    timeoutMs: 25,
  });

  const compressedFetch = await edge(
    new Request('https://edge.valdevra.dev/api/big', {
      headers: { 'accept-encoding': 'deflate' },
    })
  );
  assert.equal(compressedFetch.status, 200);
  assert.equal(compressedFetch.headers.get('content-encoding'), 'deflate');
  const deflatedBody = new Uint8Array(await compressedFetch.arrayBuffer());
  const inflated = await new Response(
    new Blob([deflatedBody]).stream().pipeThrough(new DecompressionStream('deflate'))
  ).json();
  assert.deepEqual(inflated, { message: bigMessage });

  // HEAD request preserves headers & omits body
  const headRes = await edge(
    new Request('https://edge.valdevra.dev/api/big', {
      method: 'HEAD',
      headers: { 'accept-encoding': 'gzip' },
    })
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('content-encoding'), null);
  assert.equal((await headRes.text()).length, 0);

  // Timeout triggers 504 cleanly with Cache-Control: no-store
  const timedOutRes = await edge(new Request('https://edge.valdevra.dev/api/slow'));
  assert.equal(timedOutRes.status, 504);
  assert.equal(timedOutRes.headers.get('cache-control'), 'no-store');
  const timedOutJson = (await timedOutRes.json()) as { code: string };
  assert.equal(timedOutJson.code, 'REQUEST_TIMEOUT');

  // Direct timeout() middleware aborts ctx.state.abortSignal & respects custom 408 statusCode
  let observedAbort = false;
  const timeoutPipe = createPipeline().use(timeout({ ms: 15, statusCode: 408 }));
  const customTimeout = await timeoutPipe.handle({ method: 'GET', path: '/hang' }, async (ctx) => {
    const sig = ctx.state.abortSignal as AbortSignal;
    sig.addEventListener('abort', () => {
      observedAbort = true;
    });
    await new Promise((r) => setTimeout(r, 60));
    ctx.res.body = { late: true };
  });
  assert.equal(customTimeout.response.status, 408);
  assert.equal(observedAbort, true);
  // Wait briefly for downstream slow timer to finish cleanly without unhandled errors
  await new Promise((r) => setTimeout(r, 70));

  // Direct compressWebResponse() streaming Response wrapper
  const rawStreamRes = new Response('streaming-'.repeat(30), {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
  const compressedStreamRes = await compressWebResponse(
    new Request('https://edge.valdevra.dev/stream', { headers: { 'accept-encoding': 'gzip' } }),
    rawStreamRes,
    { thresholdBytes: 32 }
  );
  assert.equal(compressedStreamRes.headers.get('content-encoding'), 'gzip');
  const gzBytes = new Uint8Array(await compressedStreamRes.arrayBuffer());
  const roundtripText = await new Response(
    new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  ).text();
  assert.equal(roundtripText, 'streaming-'.repeat(30));
});

test('Phase 22: RFC 6238 TOTP MFA, salted recovery codes & single-use one-time token store', async () => {
  // 1. RFC 6238 Appendix B SHA-1 8-digit test vectors (ASCII "12345678901234567890")
  const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const rfcTotp = createTotpManager({
    algorithm: 'SHA-1',
    digits: 8,
    periodSec: 30,
    preventReplay: false,
  });
  assert.equal(await rfcTotp.generateCode(rfcSecret, 59_000), '94287082');
  assert.equal(await rfcTotp.generateCode(rfcSecret, 1_111_111_109_000), '07081804');

  // 2. SHA-256 6-digit TOTP flow, otpauth URI, clock-skew window, and replay prevention
  const mfa = createTotpManager({
    issuer: 'Valdevra Cloud',
    algorithm: 'SHA-256',
    digits: 6,
    periodSec: 30,
    window: 1,
    preventReplay: true,
  });
  const enrolled = mfa.generateSecret('alice@valdevra.dev');
  assert.ok(enrolled.secret.length >= 26);
  assert.ok(enrolled.uri.startsWith('otpauth://totp/Valdevra%20Cloud:alice%40valdevra.dev?'));
  assert.ok(enrolled.uri.includes(`secret=${enrolled.secret}`));
  assert.ok(enrolled.uri.includes('algorithm=SHA256&digits=6&period=30'));

  const step0Ms = 1_700_000_010_000;
  const codeAtStep0 = await mfa.generateCode(enrolled.secret, step0Ms);
  assert.match(codeAtStep0, /^\d{6}$/);

  // Accepted within +1 window step (verify at step0 + 30s -> delta -1)
  const skewOk = await mfa.verifyCode(enrolled.secret, codeAtStep0, {
    nowMs: step0Ms + 30_000,
    subjectId: 'user-alice',
  });
  assert.equal(skewOk.valid, true);
  assert.equal(skewOk.delta, -1);

  // Replay at the same or earlier time step is rejected when preventReplay is enabled
  const replayBlocked = await mfa.verifyCode(enrolled.secret, codeAtStep0, {
    nowMs: step0Ms + 30_000,
    subjectId: 'user-alice',
  });
  assert.equal(replayBlocked.valid, false);
  assert.match(replayBlocked.reason ?? '', /replay/i);

  // Next time step succeeds (delta +1)
  const step2Ms = step0Ms + 60_000;
  const codeAtStep2 = await mfa.generateCode(enrolled.secret, step2Ms);
  const nextStepOk = await mfa.verifyCode(enrolled.secret, codeAtStep2, {
    nowMs: step0Ms + 30_000,
    subjectId: 'user-alice',
  });
  assert.equal(nextStepOk.valid, true);
  assert.equal(nextStepOk.delta, 1);

  // Malformed codes rejected cleanly
  const badDigits = await mfa.verifyCode(enrolled.secret, '12345', { nowMs: step2Ms });
  assert.equal(badDigits.valid, false);

  // 3. Salted single-use recovery codes
  const recovery = await mfa.generateRecoveryCodes(8);
  assert.equal(recovery.plaintextCodes.length, 8);
  assert.equal(recovery.hashedCodes.length, 8);
  assert.match(recovery.plaintextCodes[0], /^[A-Z2-7]{4}-[A-Z2-7]{4}$/);

  const wrongRecovery = await mfa.verifyRecoveryCode('ZZZZ-ZZZZ', recovery.hashedCodes);
  assert.equal(wrongRecovery.valid, false);
  assert.equal(wrongRecovery.remainingHashes.length, 8);

  const normalizedInput = recovery.plaintextCodes[3].toLowerCase().replace('-', ' ');
  const usedRecovery = await mfa.verifyRecoveryCode(normalizedInput, recovery.hashedCodes);
  assert.equal(usedRecovery.valid, true);
  assert.equal(usedRecovery.matchedIndex, 3);
  assert.equal(usedRecovery.remainingHashes.length, 7);

  const reusedRecovery = await mfa.verifyRecoveryCode(
    recovery.plaintextCodes[3],
    usedRecovery.remainingHashes
  );
  assert.equal(reusedRecovery.valid, false);
  assert.equal(reusedRecovery.remainingHashes.length, 7);

  // 4. Single-use expiring verification & password-reset token store
  const tokenStore = createOneTimeTokenStore<{ ip: string }>({
    defaultTtlSec: 600,
    singleActivePerSubject: true,
  });

  const baseNow = 1_700_000_000_000;
  const emailVerify = await tokenStore.issue({
    subjectId: 'user-alice',
    purpose: 'email-verify',
    metadata: { ip: '203.0.113.10' },
    nowMs: baseNow,
  });
  assert.ok(emailVerify.token.startsWith('vwt_'));
  assert.equal('tokenHash' in emailVerify.record, false);
  assert.equal(emailVerify.record.purpose, 'email-verify');

  const reset1 = await tokenStore.issue({
    subjectId: 'user-alice',
    purpose: 'password-reset',
    ttlSec: 300,
    nowMs: baseNow,
  });
  // Issuing a second password-reset token revokes reset1 without touching email-verify
  const reset2 = await tokenStore.issue({
    subjectId: 'user-alice',
    purpose: 'password-reset',
    ttlSec: 300,
    nowMs: baseNow + 1000,
  });

  const revokedCheck = await tokenStore.verify(reset1.token, 'password-reset', baseNow + 2000);
  assert.equal(revokedCheck.valid, false);
  if (!revokedCheck.valid) assert.equal(revokedCheck.code, 'TOKEN_REVOKED');

  const mismatchCheck = await tokenStore.verify(
    emailVerify.token,
    'password-reset',
    baseNow + 2000
  );
  assert.equal(mismatchCheck.valid, false);
  if (!mismatchCheck.valid) assert.equal(mismatchCheck.code, 'TOKEN_PURPOSE_MISMATCH');

  // Non-destructive verify keeps emailVerify usable; atomic consume burns it once
  const verifyOk = await tokenStore.verify(emailVerify.token, 'email-verify', baseNow + 2000);
  assert.equal(verifyOk.valid, true);

  const consumeOk = await tokenStore.consume(emailVerify.token, 'email-verify', baseNow + 3000);
  assert.equal(consumeOk.valid, true);
  if (consumeOk.valid) {
    assert.ok(consumeOk.record.consumedAt !== null);
    assert.equal(consumeOk.record.metadata?.ip, '203.0.113.10');
  }

  const consumeAgain = await tokenStore.consume(emailVerify.token, 'email-verify', baseNow + 4000);
  assert.equal(consumeAgain.valid, false);
  if (!consumeAgain.valid) assert.equal(consumeAgain.code, 'TOKEN_ALREADY_USED');

  // Expiration enforcement & pruneExpired()
  const expiredCheck = await tokenStore.consume(
    reset2.token,
    'password-reset',
    baseNow + 1000 + 301_000
  );
  assert.equal(expiredCheck.valid, false);
  if (!expiredCheck.valid) assert.equal(expiredCheck.code, 'TOKEN_EXPIRED');

  const pruned = tokenStore.pruneExpired(baseNow + 1_000_000);
  assert.ok(pruned >= 2);

  // Malformed & missing tokens + manual subject revocation
  const malformed = await tokenStore.verify('invalid-raw-token');
  assert.equal(malformed.valid, false);
  if (!malformed.valid) assert.equal(malformed.code, 'TOKEN_MALFORMED');

  const missing = await tokenStore.verify('vwt_not_stored_anywhere');
  assert.equal(missing.valid, false);
  if (!missing.valid) assert.equal(missing.code, 'TOKEN_NOT_FOUND');

  const activeTok = await tokenStore.issue({
    subjectId: 'user-bob',
    purpose: 'mfa-stepup',
    nowMs: baseNow,
  });
  assert.equal(tokenStore.revokeForSubject('user-bob', 'mfa-stepup', baseNow + 500), 1);
  const afterRevoke = await tokenStore.consume(activeTok.token, 'mfa-stepup', baseNow + 600);
  assert.equal(afterRevoke.valid, false);
  if (!afterRevoke.valid) assert.equal(afterRevoke.code, 'TOKEN_REVOKED');
});

test('@valdevra/server Phase 24: OpenAPI 3.1 query/header validation, custom status codes & typed SDK parity', async () => {
  const jwt = createJwtManager({ issuer: 'openapi-parity-test' });
  const bearer = await jwt.sign({ sub: 'user_ops', roles: ['admin'] });

  const deployQueueEndpoint = defineEndpoint({
    id: 'queueDeploy',
    method: 'POST',
    path: '/api/orgs/:orgId/deployments',
    summary: 'Queue deployment */ safely',
    description: 'Enqueues a rolling deployment with validated query and tenant header.',
    tags: ['deployments'],
    deprecated: true,
    statusCode: 202,
    authRequired: true,
    querySchema: v.object({
      limit: v.coerce.number().int().min(1).max(50),
      channel: v.enum(['canary', 'stable']).optional(),
    }),
    headersSchema: v.object({
      'x-tenant-id': v.string().min(2),
    }),
    requestSchema: v.object({
      releaseTag: v.string().min(2),
      dryRun: v.boolean().optional(),
    }),
    responseSchema: v.object({
      deploymentId: v.string(),
      orgId: v.string(),
      tenantId: v.string(),
      limit: v.number(),
      channel: v.string(),
      releaseTag: v.string(),
    }),
    handler: ({ params, query, headers, body }) => ({
      deploymentId: 'dep_202',
      orgId: params.orgId,
      tenantId: headers?.['x-tenant-id'] ?? '',
      limit: query.limit,
      channel: query.channel ?? 'stable',
      releaseTag: body.releaseTag,
    }),
  });

  const purgeDeploymentEndpoint = defineEndpoint({
    id: 'purgeDeployment',
    method: 'DELETE',
    path: '/api/orgs/:orgId/deployments/:deployId',
    summary: 'Purge deployment',
    statusCode: 204,
    handler: () => undefined,
  });

  const handler = createFetchHandler({
    endpoints: [deployQueueEndpoint, purgeDeploymentEndpoint],
    verifyAuth: async (token) => {
      const res = await jwt.verify(token);
      return res.valid ? (res.claims as Record<string, unknown>) : null;
    },
  });

  // 1. Edge runtime querySchema validation -> 400 Query validation failed
  const badQueryRes = await handler(
    new Request('https://edge.valdevra.dev/api/orgs/org_1/deployments?limit=0', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': 'application/json',
        'x-tenant-id': 'tnt_acme',
      },
      body: JSON.stringify({ releaseTag: 'v2.4.0' }),
    })
  );
  assert.equal(badQueryRes.status, 400);
  const badQueryJson = (await badQueryRes.json()) as { error: string };
  assert.equal(badQueryJson.error, 'Query validation failed');

  // 2. Edge runtime headersSchema validation -> 400 Header validation failed
  const badHeaderRes = await handler(
    new Request('https://edge.valdevra.dev/api/orgs/org_1/deployments?limit=10', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': 'application/json',
        'x-tenant-id': 'x',
      },
      body: JSON.stringify({ releaseTag: 'v2.4.0' }),
    })
  );
  assert.equal(badHeaderRes.status, 400);
  const badHeaderJson = (await badHeaderRes.json()) as { error: string };
  assert.equal(badHeaderJson.error, 'Header validation failed');

  // 3. Valid Edge request returns custom 202 status + coerced numeric query + validated header
  const okRes = await handler(
    new Request('https://edge.valdevra.dev/api/orgs/org_1/deployments?limit=25&channel=canary', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': 'application/json',
        'x-tenant-id': 'tnt_acme',
      },
      body: JSON.stringify({ releaseTag: 'v2.4.0' }),
    })
  );
  assert.equal(okRes.status, 202);
  const okJson = (await okRes.json()) as {
    deploymentId: string;
    orgId: string;
    tenantId: string;
    limit: number;
    channel: string;
    releaseTag: string;
  };
  assert.deepEqual(okJson, {
    deploymentId: 'dep_202',
    orgId: 'org_1',
    tenantId: 'tnt_acme',
    limit: 25,
    channel: 'canary',
    releaseTag: 'v2.4.0',
  });

  // 4. DELETE endpoint with statusCode: 204 yields empty body
  const delRes = await handler(
    new Request('https://edge.valdevra.dev/api/orgs/org_1/deployments/dep_202', {
      method: 'DELETE',
    })
  );
  assert.equal(delRes.status, 204);
  assert.equal(await delRes.text(), '');

  // 5. mountEndpoints parity (Express-like adapter validates query/headers and respects 202/204)
  type ExpressHandler = (
    req: {
      headers?: Record<string, string | string[] | undefined>;
      body?: unknown;
      query?: Record<string, unknown>;
      params?: Record<string, string>;
    },
    res: {
      status(code: number): typeof res;
      json(body: unknown): unknown;
      end(): unknown;
    }
  ) => unknown;
  const routes = new Map<string, ExpressHandler>();
  const mockExpressApp = {
    get: (p: string, hFn: ExpressHandler) => routes.set(`GET:${p}`, hFn),
    post: (p: string, hFn: ExpressHandler) => routes.set(`POST:${p}`, hFn),
    put: (p: string, hFn: ExpressHandler) => routes.set(`PUT:${p}`, hFn),
    patch: (p: string, hFn: ExpressHandler) => routes.set(`PATCH:${p}`, hFn),
    delete: (p: string, hFn: ExpressHandler) => routes.set(`DELETE:${p}`, hFn),
  };
  const mountedCount = mountEndpoints(mockExpressApp, [deployQueueEndpoint, purgeDeploymentEndpoint], {
    verifyAuth: async (token) => {
      const res = await jwt.verify(token);
      return res.valid ? (res.claims as Record<string, unknown>) : null;
    },
  });
  assert.equal(mountedCount, 2);

  const postHandler = routes.get('POST:/api/orgs/:orgId/deployments')!;
  let capturedStatus = 0;
  let capturedBody: unknown = null;
  await postHandler(
    {
      params: { orgId: 'org_node' },
      query: { limit: '15' },
      headers: {
        Authorization: `Bearer ${bearer}`,
        'X-Tenant-Id': ['tnt_node'],
      },
      body: { releaseTag: 'v3.0.0' },
    },
    {
      status(code) {
        capturedStatus = code;
        return this;
      },
      json(body) {
        capturedBody = body;
        return this;
      },
      end() {
        return this;
      },
    }
  );
  assert.equal(capturedStatus, 202);
  assert.equal((capturedBody as { limit: number; tenantId: string }).limit, 15);
  assert.equal((capturedBody as { limit: number; tenantId: string }).tenantId, 'tnt_node');

  const deleteHandler = routes.get('DELETE:/api/orgs/:orgId/deployments/:deployId')!;
  let ended = false;
  let delStatus = 0;
  await deleteHandler(
    { params: { orgId: 'org_node', deployId: 'dep_202' } },
    {
      status(code) {
        delStatus = code;
        return this;
      },
      json() {
        return this;
      },
      end() {
        ended = true;
        return this;
      },
    }
  );
  assert.equal(delStatus, 204);
  assert.equal(ended, true);

  // 6. OpenAPI 3.1.0 specification parity
  const spec = generateOpenApiSpec({
    title: 'Valdevra Control Plane',
    version: '2.4.0',
    endpoints: [deployQueueEndpoint, purgeDeploymentEndpoint],
  });
  assert.equal(spec.openapi, '3.1.0');
  const postOp = spec.paths['/api/orgs/{orgId}/deployments']?.post as {
    deprecated?: boolean;
    description?: string;
    parameters?: Array<{ name: string; in: string; required: boolean }>;
    responses: Record<string, unknown>;
  };
  assert.equal(postOp.deprecated, true);
  assert.ok(postOp.description?.includes('validated query and tenant header'));
  assert.ok(postOp.parameters?.some((p) => p.in === 'path' && p.name === 'orgId' && p.required));
  assert.ok(postOp.parameters?.some((p) => p.in === 'query' && p.name === 'limit' && p.required));
  assert.ok(postOp.parameters?.some((p) => p.in === 'query' && p.name === 'channel' && !p.required));
  assert.ok(postOp.parameters?.some((p) => p.in === 'header' && p.name === 'x-tenant-id' && p.required));
  assert.ok(postOp.responses['202']);
  assert.ok(postOp.responses['400']);
  assert.ok(postOp.responses['401']);
  assert.ok(postOp.responses['403']);
  assert.ok(spec.components.schemas?.queueDeployRequest);
  assert.ok(spec.components.schemas?.queueDeployResponse);

  const deleteOp = spec.paths['/api/orgs/{orgId}/deployments/{deployId}']?.delete as {
    responses: Record<string, { description: string; content?: unknown }>;
  };
  assert.equal(deleteOp.responses['204']?.description, 'No Content');
  assert.equal(deleteOp.responses['204']?.content, undefined);

  // 7. Typed TypeScript SDK generation parity
  const sdk = generateTypeScriptClient(spec, [deployQueueEndpoint, purgeDeploymentEndpoint]);
  assert.ok(sdk.includes('export class ValdevraClientError extends Error'));
  assert.ok(sdk.includes('/** Queue deployment *\\/ safely @deprecated */'));
  assert.ok(sdk.includes('async queueDeploy(params: { orgId: string }, body:'));
  assert.ok(sdk.includes('"x-tenant-id": string;'));
  assert.ok(sdk.includes('channel?: "canary" | "stable";'));
  assert.ok(sdk.includes('signal?: AbortSignal'));
  assert.ok(sdk.includes('Promise<void>'));
  assert.ok(sdk.includes('private serializeQuery(query?: Record<string, unknown>): string'));
});

test('@valdevra/server Phase 25: EventBus emitSettled, JobQueue timeouts/AbortSignal/dedupe/cancel & Scheduler resilience', async () => {
  // 1. EventBus emitSettled & scoped clear(event)
  const bus = createEventBus<{ alpha: { n: number }; beta: { ok: boolean } }>();
  const delivered: string[] = [];
  bus.on('alpha', () => {
    throw new Error('Listener 1 failed');
  });
  bus.on('alpha', (p) => {
    delivered.push(`alpha:${p.n}`);
  });
  bus.on('beta', (p) => {
    delivered.push(`beta:${p.ok}`);
  });
  const anyTraces: string[] = [];
  bus.onAny((trace) => {
    anyTraces.push(`${String(trace.event)}:${trace.listenersInvoked}`);
  });

  const settled = await bus.emitSettled('alpha', { n: 42 });
  assert.equal(settled.invoked, 2);
  assert.equal(settled.fulfilled, 1);
  assert.equal(settled.rejected, 1);
  assert.equal(settled.errors.length, 1);
  assert.deepEqual(delivered, ['alpha:42']);
  assert.deepEqual(anyTraces, ['alpha:2']);

  bus.clear('alpha');
  assert.equal(bus.listenerCount('alpha'), 0);
  assert.equal(bus.listenerCount('beta'), 1);

  // 2. JobQueue dedupeKey, AbortSignal timeout, cancelJob, bounded retention, purge & concurrent processReady safety
  const settledIds: string[] = [];
  const queue = createJobQueue({
    concurrency: 2,
    defaultMaxRetries: 0,
    baseBackoffMs: 1,
    maxRetainedJobs: 4,
    onJobSettled: (job) => settledIds.push(`${job.id}:${job.status}`),
  });

  let hangAborted = false;
  queue.register('slow-hang', (_payload, _job, ctx) => {
    return new Promise((_resolve, reject) => {
      ctx.signal.addEventListener('abort', () => {
        hangAborted = true;
        reject(ctx.signal.reason instanceof Error ? ctx.signal.reason : new Error('aborted'));
      });
    });
  });

  let cancellableAborted = false;
  queue.register('cancellable', (_payload, _job, ctx) => {
    return new Promise((resolve) => {
      ctx.signal.addEventListener('abort', () => {
        cancellableAborted = true;
        resolve('stopped');
      });
    });
  });

  let workCount = 0;
  queue.register('fast-echo', async (payload: { v: number }) => {
    workCount += 1;
    await new Promise((r) => setTimeout(r, 5));
    return payload.v * 2;
  });

  // Dedupe active jobs with identical dedupeKey
  const d1 = queue.enqueue('fast-echo', { v: 7 }, { dedupeKey: 'sync:org_1' });
  const d2 = queue.enqueue('fast-echo', { v: 99 }, { dedupeKey: 'sync:org_1' });
  assert.equal(d1.id, d2.id);

  // Concurrent processReady() claims job atomically once only
  await Promise.all([queue.processReady(), queue.processReady()]);
  assert.equal(workCount, 1);
  assert.equal(d1.status, 'completed');
  assert.equal(d1.result, 14);

  // Once settled, same dedupeKey allows new enqueue
  const d3 = queue.enqueue('fast-echo', { v: 8 }, { dedupeKey: 'sync:org_1' });
  assert.notEqual(d3.id, d1.id);
  await queue.drain();
  assert.equal(d3.result, 16);

  // Per-job timeoutMs triggers AbortSignal & fails/dead-letters cleanly
  const timeoutJob = queue.enqueue('slow-hang', {}, { timeoutMs: 25, maxRetries: 0 });
  await queue.drain();
  assert.equal(hangAborted, true);
  assert.equal(timeoutJob.status, 'failed');
  assert.ok(timeoutJob.lastError?.includes('timed out after 25ms'));

  // cancelJob() on queued job and active job
  const queuedCancel = queue.enqueue('fast-echo', { v: 100 });
  assert.equal(queue.cancelJob(queuedCancel.id, 'User aborted'), true);
  assert.equal(queuedCancel.status, 'cancelled');

  const activeCancel = queue.enqueue('cancellable', {}, { timeoutMs: 5000 });
  const processingActive = queue.processReady();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(queue.cancelJob(activeCancel.id, 'Graceful cancel'), true);
  await processingActive;
  assert.equal(cancellableAborted, true);
  assert.equal(activeCancel.status, 'cancelled');

  // Bounded retention (maxRetainedJobs: 4) + explicit purge()
  for (let i = 0; i < 4; i += 1) {
    queue.enqueue('fast-echo', { v: i });
  }
  await queue.drain();
  assert.ok(queue.listJobs().length <= 4);
  const purged = queue.purge({ statuses: ['completed', 'failed', 'cancelled'] });
  assert.ok(purged > 0);
  assert.equal(queue.listJobs().length, 0);
  assert.ok(settledIds.length >= 4);

  // 3. Scheduler strict cron syntax, pause/resume/unschedule/runNow & error isolation
  assert.throws(() => matchesCronExpression('*/0 * * * *', new Date()), /Invalid cron step/);

  const schedErrors: string[] = [];
  const sched = createScheduler({
    onError: (taskName) => schedErrors.push(taskName),
  });
  const ran: string[] = [];

  sched.schedule('failing-job', '* * * * *', () => {
    throw new Error('Boom during cron');
  });
  sched.schedule('healthy-job', '* * * * *', () => {
    ran.push('healthy');
  });
  sched.schedule('paused-job', '* * * * *', () => {
    ran.push('paused');
  });

  assert.equal(sched.pause('paused-job'), true);
  const triggered = await sched.tick(new Date('2026-07-01T08:00:00Z'));
  assert.deepEqual(triggered, ['failing-job', 'healthy-job']);
  assert.deepEqual(schedErrors, ['failing-job']);
  assert.deepEqual(ran, ['healthy']);

  const taskInfos = sched.listTasks();
  const failInfo = taskInfos.find((t) => t.name === 'failing-job')!;
  assert.equal(failInfo.lastStatus, 'error');
  assert.equal(failInfo.lastError, 'Boom during cron');

  assert.equal(sched.resume('paused-job'), true);
  assert.equal(await sched.runNow('paused-job'), true);
  assert.deepEqual(ran, ['healthy', 'paused']);
  assert.equal(sched.unschedule('failing-job'), true);
  assert.equal(sched.listTasks().some((t) => t.name === 'failing-job'), false);
});

test('@valdevra/server Phase 26: SQL Repository aggregates, batch insertMany, upsert, cursor pagination, soft deletes & WHERE operators', async () => {
  type InvoiceRow = {
    id: string;
    org: string;
    region: string;
    amount: number;
    seq: number;
    deletedAt?: string | null;
  };

  const invoicesTable = defineTable<InvoiceRow>({
    name: 'invoices',
    primaryKey: 'id',
    uniqueFields: ['seq'],
    softDeleteField: 'deletedAt',
    schema: v.object({
      id: v.string(),
      org: v.string().min(2),
      region: v.string(),
      amount: v.number().min(0),
      seq: v.number().int().min(1),
      deletedAt: v.string().nullable().optional(),
    }),
  });

  const repo = createRepository(invoicesTable, { dialect: 'postgres' });

  // 1. Atomic insertMany rollback on duplicate unique field
  assert.throws(
    () =>
      repo.insertMany([
        { id: 'inv_bad_1', org: 'acme-one', region: 'eu', amount: 10, seq: 1 },
        { id: 'inv_bad_2', org: 'acme-two', region: 'eu', amount: 20, seq: 1 },
      ]),
    /Duplicate unique value/
  );
  assert.equal(repo.count(), 0);

  const inserted = repo.insertMany([
    { id: 'inv_1', org: 'acme-eu', region: 'eu', amount: 100, seq: 1, deletedAt: null },
    { id: 'inv_2', org: 'acme-eu', region: 'eu', amount: 250, seq: 2, deletedAt: null },
    { id: 'inv_3', org: 'beta-us', region: 'us', amount: 400, seq: 3, deletedAt: null },
    { id: 'inv_4', org: 'beta_ops', region: 'us', amount: 150, seq: 4, deletedAt: null },
  ]);
  assert.equal(inserted.length, 4);

  // 2. upsert updates existing PK cleanly and preserves unique checks
  const upserted = repo.upsert({
    id: 'inv_2',
    org: 'acme-eu',
    region: 'eu',
    amount: 300,
    seq: 2,
    deletedAt: null,
  });
  assert.equal(upserted.amount, 300);
  assert.equal(repo.findById('inv_2')?.amount, 300);

  // 3. Extended WHERE predicates: startsWith, endsWith, notIn, isNull
  const startsWithBeta = repo.query().where({ org: { startsWith: 'beta' } }).execute();
  assert.equal(startsWithBeta.rows.length, 2);
  const notEu = repo.query().where({ region: { notIn: ['eu'] } }).execute();
  assert.equal(notEu.rows.length, 2);
  assert.ok(notEu.sql.includes('region NOT IN'));
  const likeEscapeSql = repo.query().where({ org: { startsWith: 'beta_ops' } }).toSql();
  assert.ok(likeEscapeSql.sql.includes("ESCAPE '\\'"));
  assert.equal(likeEscapeSql.params[0], 'beta\\_ops%');

  // 4. Aggregates & GROUP BY (in-memory + SQL compiler)
  const grouped = repo
    .query()
    .aggregate({ fn: 'sum', field: 'amount', groupBy: ['region'], alias: 'totalAmount' });
  const euGroup = grouped.find((g) => g.region === 'eu')!;
  const usGroup = grouped.find((g) => g.region === 'us')!;
  assert.equal(euGroup.totalAmount, 400);
  assert.equal(usGroup.totalAmount, 550);

  const aggSql = compileAggregateSql<InvoiceRow>({
    table: 'invoices',
    fn: 'avg',
    field: 'amount',
    groupBy: ['region'],
    where: { deletedAt: { isNull: true } },
    alias: 'avg_amount',
    dialect: 'postgres',
  });
  assert.equal(
    aggSql.sql,
    'SELECT region, AVG(amount) AS avg_amount FROM invoices WHERE deletedAt IS NULL GROUP BY region'
  );

  // 5. Cursor / keyset pagination
  const page1 = repo.query().paginate({ field: 'seq', limit: 2, direction: 'asc' });
  assert.equal(page1.items.length, 2);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.nextCursor, 2);

  const page2 = repo.query().paginate({ field: 'seq', cursor: page1.nextCursor, limit: 2, direction: 'asc' });
  assert.equal(page2.items.length, 2);
  assert.equal(page2.hasMore, false);
  assert.equal(page2.nextCursor, null);
  assert.deepEqual(
    page2.items.map((r) => r.seq),
    [3, 4]
  );

  // 6. Soft delete, default active filtering, withTrashed(), and restore
  repo.softDelete('inv_1');
  assert.equal(repo.query().count(), 3);
  assert.equal(repo.query().withTrashed().count(), 4);
  assert.equal(repo.query().first()?.id !== undefined, true);
  repo.restore('inv_1');
  assert.equal(repo.query().count(), 4);

  // 7. updateWhere & deleteWhere + exists
  assert.equal(repo.exists({ region: 'eu', amount: { gte: 300 } }), true);
  const updatedBatch = repo.updateWhere({ region: 'eu' }, { region: 'emea' });
  assert.equal(updatedBatch.length, 2);
  assert.equal(repo.count({ region: 'emea' }), 2);
  assert.equal(repo.deleteWhere({ region: 'emea' }), 2);
  assert.equal(repo.count(), 2);

  // 8. SQL Driver integration (insertManyOn, upsertOn, aggregateOn, paginateOn, updateWhereOn, deleteWhereOn)
  const executedSql: Array<{ sql: string; params?: readonly unknown[] }> = [];
  const mockDriver = adaptSqlPool(
    {
      query: async (sql, params) => {
        executedSql.push({ sql, params });
        if (sql.includes('COUNT(*) AS total')) return { rows: [{ total: 2 }], rowCount: 1 };
        if (sql.includes('SUM(amount)')) return { rows: [{ region: 'us', totalAmount: 550 }], rowCount: 1 };
        return {
          rows: [
            { id: 'inv_3', org: 'beta-us', region: 'us', amount: 400, seq: 3, deletedAt: null },
            { id: 'inv_4', org: 'beta_ops', region: 'us', amount: 150, seq: 4, deletedAt: null },
            { id: 'inv_5', org: 'gamma', region: 'us', amount: 50, seq: 5, deletedAt: null },
          ],
          rowCount: 3,
        };
      },
    },
    'sqlite'
  );

  await repo.insertManyOn(mockDriver, [
    { id: 'inv_5', org: 'gamma', region: 'us', amount: 50, seq: 5, deletedAt: null },
    { id: 'inv_6', org: 'delta', region: 'us', amount: 75, seq: 6, deletedAt: null },
  ]);
  await repo.upsertOn(mockDriver, {
    id: 'inv_5',
    org: 'gamma',
    region: 'us',
    amount: 60,
    seq: 5,
    deletedAt: null,
  });
  const driverAgg = await repo
    .query()
    .aggregateOn(mockDriver, { fn: 'sum', field: 'amount', groupBy: ['region'], alias: 'totalAmount' });
  assert.equal(driverAgg.rows[0].totalAmount, 550);

  const driverPage = await repo.query().paginateOn(mockDriver, { field: 'seq', cursor: 2, limit: 2 });
  assert.equal(driverPage.items.length, 2);
  assert.equal(driverPage.hasMore, true);
  assert.equal(driverPage.nextCursor, 4);

  assert.equal(await repo.existsOn(mockDriver, { region: 'us' }), true);
  await repo.updateWhereOn(mockDriver, { region: 'us' }, { region: 'na' });
  await repo.deleteWhereOn(mockDriver, { region: 'na' });

  const batchSql = compileInsertManySql('invoices', [{ id: 'a', org: 'x' }, { id: 'b', org: 'y' }], 'sqlite');
  assert.equal(batchSql.sql, 'INSERT INTO invoices (id, org) VALUES (?, ?), (?, ?)');
  const upsertSql = compileUpsertSql('invoices', { id: 'a', org: 'x', amount: 10 }, 'id', 'postgres');
  assert.ok(upsertSql.sql.includes('ON CONFLICT (id) DO UPDATE SET org = EXCLUDED.org, amount = EXCLUDED.amount'));
  const updWhereSql = compileUpdateWhereSql('invoices', { region: 'na' }, { region: 'us' }, 'id', 'postgres');
  assert.equal(updWhereSql.sql, 'UPDATE invoices SET region = $1 WHERE region = $2');
  const delWhereSql = compileDeleteWhereSql('invoices', { region: 'na' }, 'sqlite');
  assert.equal(delWhereSql.sql, 'DELETE FROM invoices WHERE region = ?');
  assert.ok(executedSql.some((e) => e.sql.includes('ON CONFLICT (id) DO UPDATE SET')));
});

test('@valdevra/server Phase 28: createRealtimeHub auth/RBAC, ping/pong heartbeats, rate limits, scaling adapter & SSE channel bridge', async () => {
  interface FakeHubSocket {
    readyState: number;
    sent: string[];
    closedWith: Array<{ code?: number; reason?: string }>;
    send(data: string): void;
    close(code?: number, reason?: string): void;
  }

  function makeSocket(): FakeHubSocket {
    const sock: FakeHubSocket = {
      readyState: 1,
      sent: [],
      closedWith: [],
      send(data: string) {
        this.sent.push(data);
      },
      close(code?: number, reason?: string) {
        this.readyState = 3;
        this.closedWith.push({ code, reason });
      },
    };
    return sock;
  }

  let clock = 1_700_000_000_000;
  const scalingAdapter = createMemoryRealtimeAdapter();

  const hubA = createRealtimeHub({
    instanceId: 'node_a',
    maxRooms: 8,
    maxMembersPerRoom: 2,
    maxHistoryPerRoom: 5,
    maxSeenIdsPerRoom: 32,
    maxPayloadBytes: 2048,
    heartbeatTimeoutMs: 5_000,
    requireAuth: true,
    publishRateLimit: { windowMs: 1_000, maxMessages: 3 },
    scalingAdapter,
    now: () => clock,
    authenticateConnection: async ({ token }) => {
      await new Promise((r) => setTimeout(r, 5));
      if (token === 'alice-token') return { id: 'usr_alice', roles: ['editor'] };
      if (token === 'bob-token') return { id: 'usr_bob', roles: ['viewer'] };
      if (token === 'carol-token') return { id: 'usr_carol', roles: ['editor'] };
      return null;
    },
    authorizeRoom: ({ room, action, principal }) => {
      if (!principal) return false;
      if (room === 'admin-only' && !principal.roles?.includes('admin')) {
        return { allow: false, reason: 'Admin role required' };
      }
      if (action === 'publish' && !principal.roles?.includes('editor')) {
        return { allow: false, reason: 'Read-only viewer cannot publish' };
      }
      return true;
    },
  });

  const hubB = createRealtimeHub({
    instanceId: 'node_b',
    scalingAdapter,
    now: () => clock,
  });

  // 1. Unauthenticated connection fails closed with UNAUTHORIZED + 4001
  const unauthSock = makeSocket();
  const unauthConn = hubA.attachConnection(unauthSock, { headers: {} });
  await unauthConn.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'general', clientId: 'c0', displayName: 'Anon' })
  );
  assert.equal(unauthSock.readyState, 3);
  assert.equal(unauthSock.closedWith[0]?.code, 4001);
  assert.equal(JSON.parse(unauthSock.sent[0]).code, 'UNAUTHORIZED');

  // 2. Async auth gate orders before immediate channel:join, plus room authorization & publish ACL
  const aliceSock = makeSocket();
  const aliceConn = hubA.attachConnection(aliceSock, {
    headers: { Authorization: 'Bearer alice-token' },
  });
  // Send join immediately while async authenticateConnection is still pending
  await aliceConn.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'admin-only', clientId: 'c_alice', displayName: 'Alice' })
  );
  assert.equal(JSON.parse(aliceSock.sent[0]).code, 'FORBIDDEN');
  assert.equal(JSON.parse(aliceSock.sent[0]).message, 'Admin role required');

  await aliceConn.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'deployments', clientId: 'c_alice', displayName: 'Alice' })
  );
  assert.equal(JSON.parse(aliceSock.sent[1]).type, 'channel:state');
  assert.equal(JSON.parse(aliceSock.sent[2]).type, 'channel:presence');

  const bobSock = makeSocket();
  const bobConn = hubA.attachConnection(bobSock, { token: 'bob-token' });
  await bobConn.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'deployments', clientId: 'c_bob', displayName: 'Bob' })
  );
  // Bob is viewer -> publish denied
  await bobConn.handleMessage(
    JSON.stringify({
      type: 'channel:publish',
      id: 'evt_denied',
      room: 'deployments',
      event: 'deploy:kick',
      payload: {},
      clientId: 'c_bob',
      displayName: 'Bob',
    })
  );
  assert.equal(JSON.parse(bobSock.sent.at(-1)!).code, 'FORBIDDEN');

  // 3. Room member capacity guard (maxMembersPerRoom = 2)
  const carolSock = makeSocket();
  const carolConn = hubA.attachConnection(carolSock, { token: 'carol-token' });
  await carolConn.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'deployments', clientId: 'c_carol', displayName: 'Carol' })
  );
  assert.equal(JSON.parse(carolSock.sent[0]).code, 'ROOM_FULL');

  // 4. Cross-instance fanout (hubA -> scalingAdapter -> hubB) + SSE subscriber + idempotency + rate limit
  const hubBSock = makeSocket();
  const hubBConn = hubB.attachConnection(hubBSock);
  await hubBConn.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'deployments', clientId: 'c_edge_b', displayName: 'EdgeB' })
  );

  const sseAc = new AbortController();
  const sseSub = await hubA.createSseSubscription('deployments', {
    signal: sseAc.signal,
    token: 'bob-token',
  });
  assert.equal(sseSub.ok, true);
  if (!sseSub.ok) throw new Error('Expected SSE subscription to succeed');
  const sseReader = sseSub.stream.getReader();
  const sseRetryFrame = new TextDecoder().decode((await sseReader.read()).value);
  assert.ok(sseRetryFrame.includes('retry:'));
  const firstSseFrame = new TextDecoder().decode((await sseReader.read()).value);
  assert.ok(firstSseFrame.includes('event: channel:state'));

  // Alice publishes valid event (1/3 in window) + duplicate idempotency check (2/3)
  const pubFrame = JSON.stringify({
    type: 'channel:publish',
    id: 'evt_dep_1',
    room: 'deployments',
    event: 'deploy:started',
    payload: { sha: 'abc123' },
    clientId: 'c_alice',
    displayName: 'Alice',
  });
  await aliceConn.handleMessage(pubFrame);
  await aliceConn.handleMessage(pubFrame); // duplicate id ignored
  assert.equal(hubA.getRoomSnapshot('deployments')?.events.length, 1);

  // SSE stream receives channel:event
  const sseEventChunk = new TextDecoder().decode((await sseReader.read()).value);
  assert.ok(sseEventChunk.includes('event: channel:event'));
  assert.ok(sseEventChunk.includes('evt_dep_1'));

  // HubB receives replicated event via scalingAdapter (without duplicating back to HubA)
  const hubBReceived = hubBSock.sent.map((raw) => JSON.parse(raw) as { type: string; record?: { id: string } });
  assert.ok(hubBReceived.some((m) => m.type === 'channel:event' && m.record?.id === 'evt_dep_1'));

  // Second distinct publish succeeds (3/3 in window), third triggers RATE_LIMITED
  await aliceConn.handleMessage(
    JSON.stringify({
      type: 'channel:publish',
      id: 'evt_dep_2',
      room: 'deployments',
      event: 'deploy:done',
      payload: { ok: true },
      clientId: 'c_alice',
      displayName: 'Alice',
    })
  );
  assert.equal(hubA.getRoomSnapshot('deployments')?.events.length, 2);
  await aliceConn.handleMessage(
    JSON.stringify({
      type: 'channel:publish',
      id: 'evt_dep_3',
      room: 'deployments',
      event: 'deploy:extra',
      payload: {},
      clientId: 'c_alice',
      displayName: 'Alice',
    })
  );
  assert.equal(JSON.parse(aliceSock.sent.at(-1)!).code, 'RATE_LIMITED');

  // Oversized frame rejected before JSON parse
  await aliceConn.handleMessage('x'.repeat(3000));
  assert.equal(JSON.parse(aliceSock.sent.at(-1)!).code, 'PAYLOAD_TOO_LARGE');

  // 5. Heartbeat channel:ping -> channel:pong and stale connection pruning
  await aliceConn.handleMessage(JSON.stringify({ type: 'channel:ping', ts: 12345 }));
  const pongFrame = JSON.parse(aliceSock.sent.at(-1)!) as { type: string; ts: number; serverTime: number };
  assert.equal(pongFrame.type, 'channel:pong');
  assert.equal(pongFrame.ts, 12345);
  assert.equal(pongFrame.serverTime, clock);

  // Advance clock past heartbeatTimeoutMs (5000ms) -> Alice, Bob, Carol sockets pruned cleanly
  clock += 6_000;
  const pruned = hubA.pruneStaleConnections(clock);
  assert.equal(pruned, 3);
  assert.equal(hubA.getStats().activeConnections, 0);
  assert.equal(hubA.getStats().heartbeatsPruned, 3);
  assert.equal(hubA.getStats().rateLimitedCount, 1);

  sseAc.abort();
  await hubA.close();
  await hubB.close();
});

test('@valdevra/server Phase 29: server session store, rotation/revocation, middleware & auth events', async () => {
  let clock = 1_700_000_000_000;
  const events: AuthEvent[] = [];
  const backend = createMemorySessionBackend<{ theme: string; mfaVerified?: boolean }>({ maxEntries: 64 });
  const store = createServerSessionStore<{ theme: string; mfaVerified?: boolean }>({
    backend,
    cookieName: 'vwf_sid',
    idleTimeoutSec: 30,
    absoluteTtlSec: 90,
    sliding: true,
    crossOriginPreview: true,
    now: () => clock,
    onAuthEvent: (ev) => {
      events.push(ev);
    },
  });

  // 1. Create session: raw vses_* token is NOT stored in backend (SHA-256 digest only)
  const s1 = await store.create({
    subjectId: 'usr_101',
    roles: ['member'],
    scopes: ['projects:read'],
    data: { theme: 'dark' },
  });
  assert.ok(s1.sessionId.startsWith('vses_'));
  assert.equal(await backend.getByHash(s1.sessionId), null);
  assert.equal((s1.record as unknown as { tokenHash?: string }).tokenHash, undefined);
  assert.equal(events.at(-1)?.type, 'session:created');

  // 2. Sliding idle expiration advances, capped strictly at absoluteTtlSec (90s)
  clock += 20_000; // +20s -> still active, idle advances to +50s
  const touched = await store.get(s1.sessionId);
  assert.ok(touched);
  assert.equal(touched.expiresAtMs, 1_700_000_050_000);

  clock += 25_000; // +45s total -> within +50s idle, idle advances to +75s
  const touched2 = await store.get(s1.sessionId);
  assert.ok(touched2);
  assert.equal(touched2.expiresAtMs, 1_700_000_075_000);

  clock += 25_000; // +70s total -> within +75s idle, idle capped at +90s absolute deadline
  const capped = await store.get(s1.sessionId);
  assert.ok(capped);
  assert.equal(capped.expiresAtMs, capped.absoluteExpiresAtMs);

  // 3. Rotation prevents session fixation & invalidates previous token
  const rotated = await store.rotate(s1.sessionId, {
    roles: ['admin'],
    data: { theme: 'dark', mfaVerified: true },
  });
  assert.ok(rotated);
  assert.notEqual(rotated.sessionId, s1.sessionId);
  assert.equal(await store.get(s1.sessionId), null);
  assert.equal(rotated.record.data.mfaVerified, true);
  assert.deepEqual(rotated.record.roles, ['admin']);
  assert.equal(events.at(-1)?.type, 'session:rotated');

  // 4. Multi-device listing and "sign out other devices" revocation
  const s2 = await store.create({ subjectId: 'usr_101', roles: ['member'], data: { theme: 'light' } });
  const activeSessions = await store.listSubjectSessions('usr_101');
  assert.equal(activeSessions.length, 2);

  const revokedOthers = await store.revokeSubjectSessions('usr_101', {
    exceptPublicId: rotated.record.publicId,
  });
  assert.equal(revokedOthers, 1);
  assert.equal(await store.get(s2.sessionId), null);
  assert.ok(await store.get(rotated.sessionId));

  // 5. sessionMiddleware integrates with Cookie + Bearer and cross-origin attributes
  const pipeline = createPipeline()
    .use(sessionMiddleware(store, { requireAuth: true }))
    .use('profile', async (ctx) => {
      ctx.res.status = 200;
      ctx.res.body = { user: ctx.state.user, session: ctx.state.session };
    });

  const unauthRes = await pipeline.handle({
    method: 'GET',
    path: '/me',
    headers: {},
  });
  assert.equal(unauthRes.response.status, 401);

  const cookieRes = await pipeline.handle({
    method: 'GET',
    path: '/me',
    headers: { Cookie: `vwf_sid=${encodeURIComponent(rotated.sessionId)}` },
  });
  assert.equal(cookieRes.response.status, 200);
  assert.equal((cookieRes.response.body as { user: { id: string } }).user.id, 'usr_101');
  assert.ok(cookieRes.response.headers['set-cookie'].includes('HttpOnly'));
  assert.ok(cookieRes.response.headers['set-cookie'].includes('SameSite=None'));
  assert.ok(cookieRes.response.headers['set-cookie'].includes('Partitioned'));

  const bearerRes = await pipeline.handle({
    method: 'GET',
    path: '/me',
    headers: { authorization: `Bearer ${rotated.sessionId}` },
  });
  assert.equal(bearerRes.response.status, 200);
  assert.equal((bearerRes.response.body as { user: { id: string } }).user.id, 'usr_101');

  // 6. Expiry after absolute TTL emits session:expired
  clock += 25_000; // +95s -> past +90s absolute deadline
  assert.equal(await store.get(rotated.sessionId), null);
  assert.equal(events.at(-1)?.type, 'session:expired');
});

test('@valdevra/server Phase 29: OAuth2 / OIDC PKCE adapters, RS256 JWKS verification & replay guards', async () => {
  function b64u(bytes: Uint8Array): string {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  // Generate real RS256 keypair for deterministic offline OIDC id_token signing + JWKS verification
  const kp = await globalThis.crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const pubJwk = (await globalThis.crypto.subtle.exportKey('jwk', kp.publicKey)) as Record<string, unknown>;
  const jwks = {
    keys: [
      {
        ...(pubJwk as { kty: string; n?: string; e?: string }),
        kid: 'key-2026-01',
        alg: 'RS256',
        use: 'sig',
      },
    ],
  };

  async function signRs256Jwt(claims: Record<string, unknown>, headerOverrides?: Record<string, unknown>): Promise<string> {
    const header = { alg: 'RS256', typ: 'JWT', kid: 'key-2026-01', ...(headerOverrides ?? {}) };
    const signingInput = `${b64u(new TextEncoder().encode(JSON.stringify(header)))}.${b64u(
      new TextEncoder().encode(JSON.stringify(claims))
    )}`;
    const sig = await globalThis.crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      kp.privateKey,
      new TextEncoder().encode(signingInput)
    );
    return `${signingInput}.${b64u(new Uint8Array(sig))}`;
  }

  // Reject unsafe non-HTTPS provider URLs
  assert.throws(
    () =>
      createOAuth2Client(
        createGenericOAuthConfig({
          provider: 'bad',
          clientId: 'c1',
          redirectUri: 'https://app.test/cb',
          authorizationEndpoint: 'http://insecure.example.com/auth',
          tokenEndpoint: 'https://secure.example.com/token',
        })
      ),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_PROVIDER_URL'
  );

  // Reject alg: 'none' downgrade attacks in verifyJwtWithJwks
  const algNoneToken = `${b64u(new TextEncoder().encode(JSON.stringify({ alg: 'none', typ: 'JWT' })))}.${b64u(
    new TextEncoder().encode(JSON.stringify({ sub: 'attacker' }))
  )}.`;
  const algNoneResult = await verifyJwtWithJwks(algNoneToken, { jwks });
  assert.equal(algNoneResult.valid, false);

  // OIDC Discovery + Google OIDC PKCE + RS256 JWKS verification + UserInfo + Refresh + Revoke
  let clock = 1_700_000_000_000;
  let capturedNonce = '';
  let capturedCodeVerifier = '';
  const authEvents: AuthEvent[] = [];

  const mockFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (urlStr.endsWith('/.well-known/openid-configuration')) {
      return new Response(
        JSON.stringify({
          issuer: 'https://accounts.google.com',
          authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
          token_endpoint: 'https://oauth2.googleapis.com/token',
          userinfo_endpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
          jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
          revocation_endpoint: 'https://oauth2.googleapis.com/revoke',
          scopes_supported: ['openid', 'email', 'profile'],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }

    if (urlStr === 'https://www.googleapis.com/oauth2/v3/certs') {
      return new Response(JSON.stringify(jwks), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (urlStr === 'https://oauth2.googleapis.com/token') {
      const form = new URLSearchParams(String(init?.body ?? ''));
      if (form.get('grant_type') === 'authorization_code') {
        capturedCodeVerifier = form.get('code_verifier') ?? '';
        const idToken = await signRs256Jwt({
          iss: 'https://accounts.google.com',
          sub: 'google-sub-999',
          aud: 'google-client-id',
          exp: Math.floor(clock / 1000) + 3600,
          iat: Math.floor(clock / 1000),
          nonce: capturedNonce,
          email: 'ada@valdevra.dev',
          email_verified: true,
        });
        return new Response(
          JSON.stringify({
            access_token: 'ya29.mock-access',
            refresh_token: '1//mock-refresh',
            token_type: 'Bearer',
            expires_in: 3600,
            id_token: idToken,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (form.get('grant_type') === 'refresh_token') {
        return new Response(
          JSON.stringify({
            access_token: 'ya29.refreshed-access',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
    }

    if (urlStr === 'https://openidconnect.googleapis.com/v1/userinfo') {
      return new Response(
        JSON.stringify({
          sub: 'google-sub-999',
          email: 'ada@valdevra.dev',
          email_verified: true,
          name: 'Ada Lovelace',
          picture: 'https://cdn.valdevra.dev/ada.png',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }

    if (urlStr === 'https://oauth2.googleapis.com/revoke') {
      return new Response('', { status: 200 });
    }

    return new Response('Not Found', { status: 404 });
  };

  const discovery = await fetchOidcDiscovery('https://accounts.google.com', { fetchFn: mockFetch });
  assert.equal(discovery.issuer, 'https://accounts.google.com');

  const googleCfg = createGoogleOidcConfig({
    clientId: 'google-client-id',
    clientSecret: 'google-client-secret',
    redirectUri: 'https://app.valdevra.dev/auth/google/callback',
  });
  const oidcClient = createOidcClient(googleCfg, {
    fetchFn: mockFetch,
    now: () => clock,
    onAuthEvent: (ev) => {
      authEvents.push(ev);
    },
  });

  const authz = await oidcClient.createAuthorizationUrl({
    loginHint: 'ada@valdevra.dev',
    metadata: { returnTo: '/studio' },
  });
  const authUrl = new URL(authz.url);
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(authUrl.searchParams.get('code_challenge'));
  assert.ok(authz.codeVerifier);
  assert.ok(authz.nonce);
  capturedNonce = authz.nonce;

  // Verify PKCE S256 challenge matches verifier
  const expectedChallengeBuf = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(authz.codeVerifier)
  );
  assert.equal(authUrl.searchParams.get('code_challenge'), b64u(new Uint8Array(expectedChallengeBuf)));

  const callbackResult = await oidcClient.handleCallback(
    `https://app.valdevra.dev/auth/google/callback?code=auth_code_1&state=${encodeURIComponent(authz.state)}`
  );
  assert.equal(capturedCodeVerifier, authz.codeVerifier);
  assert.equal(callbackResult.profile.provider, 'google');
  assert.equal(callbackResult.profile.providerAccountId, 'google-sub-999');
  assert.equal(callbackResult.profile.email, 'ada@valdevra.dev');
  assert.equal(callbackResult.profile.emailVerified, true);
  assert.equal(callbackResult.profile.name, 'Ada Lovelace');
  assert.deepEqual(callbackResult.metadata, { returnTo: '/studio' });

  // Single-use state replay must fail closed
  await assert.rejects(
    () =>
      oidcClient.handleCallback(
        `https://app.valdevra.dev/auth/google/callback?code=auth_code_1&state=${encodeURIComponent(authz.state)}`
      ),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_STATE'
  );

  // Wrong nonce in stateless overrideContext mode must fail with NONCE_MISMATCH
  const authz2 = await oidcClient.createAuthorizationUrl();
  capturedNonce = authz2.nonce!;
  await assert.rejects(
    () =>
      oidcClient.handleCallback(
        { code: 'auth_code_2', state: authz2.state },
        {
          expectedState: authz2.state,
          codeVerifier: authz2.codeVerifier,
          expectedNonce: 'tampered-nonce',
        }
      ),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'NONCE_MISMATCH'
  );

  // Refresh & revoke token
  const refreshed = await oidcClient.refreshAccessToken(callbackResult.tokens.refreshToken!);
  assert.equal(refreshed.accessToken, 'ya29.refreshed-access');
  assert.equal(await oidcClient.revokeToken(refreshed.accessToken, 'access_token'), true);
  assert.ok(authEvents.some((e) => e.type === 'oauth:callback_success'));
  assert.ok(authEvents.some((e) => e.type === 'oauth:callback_failed'));
  assert.ok(authEvents.some((e) => e.type === 'oauth:token_refreshed'));

  // GitHub OAuth2 preset (non-OIDC + URL-encoded or JSON token payload)
  const githubClient = createOAuth2Client(
    createGitHubOAuthConfig({
      clientId: 'gh-client',
      clientSecret: 'gh-secret',
      redirectUri: 'https://app.valdevra.dev/auth/github/callback',
    }),
    {
      fetchFn: async (input) => {
        const u = String(input);
        if (u === 'https://github.com/login/oauth/access_token') {
          return new Response(JSON.stringify({ access_token: 'gho_123', token_type: 'bearer' }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            id: 42,
            login: 'octocat',
            email: 'octo@github.com',
            avatar_url: 'https://avatars.githubusercontent.com/u/42',
          }),
          { status: 200 }
        );
      },
    }
  );
  const ghAuth = await githubClient.createAuthorizationUrl();
  const ghRes = await githubClient.handleCallback({ code: 'gh_code', state: ghAuth.state });
  assert.equal(ghRes.profile.provider, 'github');
  assert.equal(ghRes.profile.providerAccountId, '42');
  assert.equal(ghRes.profile.name, 'octocat');
});

test('@valdevra/server Phase 30: createTestHttpClient endpoint, cookie jar & pipeline integration harness', async () => {
  const sessions = createServerSessionStore<{ tier: string }>({
    cookieName: 'vwf_test_sid',
    idleTimeoutSec: 600,
    absoluteTtlSec: 3600,
  });

  const echoEndpoint = defineEndpoint({
    id: 'testEcho',
    method: 'GET',
    path: '/api/echo',
    summary: 'Echo query and header',
    querySchema: v.object({ tag: v.string().min(2) }),
    handler: ({ query }) => ({ ok: true, tag: query.tag }),
  });

  // 1. Direct Fetch handler target + cookie jar & logout deletion
  const authApiHandler = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const cookies = parseCookies(req.headers.get('cookie'));
    const sid = cookies.vwf_test_sid;

    if (req.method === 'POST' && url.pathname === '/auth/login') {
      const body = (await req.json()) as { user: string };
      const issued = await sessions.create({ subjectId: body.user, data: { tier: 'pro' } });
      return new Response(JSON.stringify({ signedIn: body.user }), {
        status: 201,
        headers: {
          'content-type': 'application/json',
          'set-cookie': sessions.buildSetCookieHeader(issued.sessionId),
          'x-auth-flow': 'issued',
        },
      });
    }
    if (req.method === 'GET' && url.pathname === '/auth/me') {
      const record = sid ? await sessions.get(sid) : null;
      if (!record) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ subjectId: record.subjectId, data: record.data }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (req.method === 'POST' && url.pathname === '/auth/logout') {
      if (sid) await sessions.revoke(sid);
      return new Response(JSON.stringify({ loggedOut: true }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'set-cookie': sessions.buildClearCookieHeader(),
        },
      });
    }
    return new Response('Not Found', { status: 404 });
  };

  const client = createTestHttpClient(authApiHandler);
  const unauthRes = await client.get('/auth/me');
  unauthRes.expectStatus(401);

  const loginRes = await client.post('/auth/login', { json: { user: 'usr_tester' } });
  loginRes
    .expectStatus(201)
    .expectHeader('x-auth-flow', 'issued')
    .expectCookie('vwf_test_sid');
  await loginRes.expectJson({ signedIn: 'usr_tester' });
  assert.ok(client.getCookies().vwf_test_sid);

  const meRes = await client.get('/auth/me');
  meRes.expectStatus(200);
  await meRes.expectJson((data: { subjectId: string; data: { tier: string } }) => {
    assert.equal(data.subjectId, 'usr_tester');
    assert.equal(data.data.tier, 'pro');
  });

  const logoutRes = await client.post('/auth/logout');
  logoutRes.expectStatus(200);
  assert.equal(client.getCookies().vwf_test_sid, undefined);
  (await client.get('/auth/me')).expectStatus(401);

  // 2. FetchHandlerOptions target
  const epClient = createAdapterTestHttpClient({ endpoints: [echoEndpoint] });
  const echoRes = await epClient.get('/api/echo', { query: { tag: 'v1.0' } });
  echoRes.expectStatus(200);
  await echoRes.expectJson({ ok: true, tag: 'v1.0' });

  // 3. MiddlewarePipeline target
  const pipe = createPipeline().use(validateBody(v.object({ name: v.string().trim().min(2) })));
  const pipeClient = createTestHttpClient({
    pipeline: pipe,
    finalHandler: (ctx) => {
      ctx.res.status = 201;
      ctx.res.body = { created: ctx.state.validatedBody };
    },
  });
  const pipeOk = await pipeClient.post('/items', {
    json: { name: '  Widget  ' },
    bearerToken: 'tok_demo',
  });
  pipeOk.expectStatus(201);
  await pipeOk.expectJson({ created: { name: 'Widget' } });

  const pipeBad = await pipeClient.post('/items', { json: { name: 'x' } });
  pipeBad.expectStatus(400);
  await pipeBad.expectText('Validation failed');
});



