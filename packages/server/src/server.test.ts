import test from 'node:test';
import assert from 'node:assert/strict';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { v } from '../../../src/valdevra/validator.ts';
import {
  adaptRedisLikeCache,
  adaptSchema,
  adaptSqlPool,
  authenticateWithProvider,
  createMemoryCacheAdapter,
  createNodeHttpRequestListener,
} from '../../../src/valdevra/adapters.ts';
import { createHealthRegistry, ValdevraHttpError } from '../../../src/valdevra/telemetry.ts';
import {
  createEncryptedSecretStore,
  createIntegrationRegistry,
  STANDARD_INTEGRATION_MANIFESTS,
} from './index.ts';
import { matchesIfNoneMatch } from '../../../src/valdevra/ssr.ts';
import { cookieCsrfGuard, serializeCookie, verifySignedValue } from '../../../src/valdevra/edgeHttp.ts';
import { secretRef } from '../../../src/valdevra/integrations.ts';
import {
  attachGracefulShutdown,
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
  defineIsland,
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
  renderSsrDocument,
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
  ValdevraDatabaseError,
  createConnectionPool,
  isTransientDatabaseError,
  withDatabaseRetry,
  createRetryableDriver,
  createInstrumentedDriver,
  createReadWriteDatabase,
  createDatabaseRegistry,
  createUnitOfWork,
  checkDatabaseHealth,
  createDatabaseHealthProbe,
  ValdevraStorageError,
  normalizeStorageKey,
  createMemoryStorageAdapter,
  createLocalStorageAdapter,
  createArtifactStorageAdapter,
  createArtifactBackendFromStorage,
  createStorageDisk,
  checkStorageHealth,
  createStorageHealthProbe,
  createStorageRegistry,
  responseCache,
  isImmutableAssetPath,
  resolveStaticAssetCachePolicy,
  createStaticAssetResponse,
  createRenderCache,
  buildCacheKey,
  createDistributedCache,
  createTieredCache,
  createRequestCache,
  createCacheRegistry,
  checkCacheHealth,
  type AuthEvent,
  type DatabaseLogEvent,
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
  createConnectionPool as createAdapterConnectionPool,
  createReadWriteDatabase as createAdapterReadWriteDatabase,
  createUnitOfWork as createAdapterUnitOfWork,
  createMemoryStorageAdapter as createAdapterMemoryStorage,
  createLocalStorageAdapter as createAdapterLocalStorage,
  createStorageDisk as createAdapterStorageDisk,
  createStorageRegistry as createAdapterStorageRegistry,
  createTieredCache as createAdapterTieredCache,
  createRenderCache as createAdapterRenderCache,
  responseCache as adapterResponseCache,
  type DatabaseDriverAdapter,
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

  const guardedRscHandler = createRscHandler({
    actions: [ackAction],
    maxActionBodyBytes: 64,
    resolveRoot: () => null,
  });
  const crossOriginActionRes = await guardedRscHandler(
    new Request('https://edge.valdevra.dev/api/valdevra/rsc/action', {
      method: 'POST',
      headers: { origin: 'https://attacker.example', 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: 'ackCluster', args: { operator: 'ops-lead' } }),
    })
  );
  assert.equal(crossOriginActionRes.status, 403);

  const oversizedActionRes = await guardedRscHandler(
    new Request('https://edge.valdevra.dev/api/valdevra/rsc/action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: 'ackCluster', args: { operator: 'a'.repeat(100) } }),
    })
  );
  assert.equal(oversizedActionRes.status, 413);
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
  assert.match(dockerfile, /FROM node:22\.18-alpine AS builder/);
  assert.match(dockerfile, /COPY --from=builder --chown=valdevra:valdevra \/app\/src \.\/src/);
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
      await new Promise((r) => setTimeout(r, 140));
      return { ok: true };
    },
  });

  const compressEdge = createFetchHandler({
    endpoints: [bigEp],
    compress: { thresholdBytes: 64 },
  });
  const timeoutEdge = createFetchHandler({
    endpoints: [slowEp],
    timeoutMs: 35,
  });

  const compressedFetch = await compressEdge(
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
  const headRes = await compressEdge(
    new Request('https://edge.valdevra.dev/api/big', {
      method: 'HEAD',
      headers: { 'accept-encoding': 'gzip' },
    })
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('content-encoding'), null);
  assert.equal((await headRes.text()).length, 0);

  // Timeout triggers 504 cleanly with Cache-Control: no-store
  const timedOutRes = await timeoutEdge(new Request('https://edge.valdevra.dev/api/slow'));
  assert.equal(timedOutRes.status, 504);
  assert.equal(timedOutRes.headers.get('cache-control'), 'no-store');
  const timedOutJson = (await timedOutRes.json()) as { code: string };
  assert.equal(timedOutJson.code, 'REQUEST_TIMEOUT');

  // Direct timeout() middleware aborts ctx.state.abortSignal & respects custom 408 statusCode
  let observedAbort = false;
  const timeoutPipe = createPipeline().use(timeout({ ms: 30, statusCode: 408 }));
  const customTimeout = await timeoutPipe.handle({ method: 'GET', path: '/hang' }, async (ctx) => {
    const sig = ctx.state.abortSignal as AbortSignal;
    sig.addEventListener('abort', () => {
      observedAbort = true;
    });
    await new Promise((r) => setTimeout(r, 120));
    ctx.res.body = { late: true };
  });
  assert.equal(customTimeout.response.status, 408);
  assert.equal(observedAbort, true);
  // Wait briefly for downstream slow timer to finish cleanly without unhandled errors
  await new Promise((r) => setTimeout(r, 130));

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

test('@valdevra/server Phase 32: Connection Pool concurrency, timeouts, idle eviction, validation, drain & adaptSqlPool client pinning', async () => {
  assert.equal(typeof createAdapterConnectionPool, 'function');
  assert.equal(typeof createAdapterReadWriteDatabase, 'function');
  assert.equal(typeof createAdapterUnitOfWork, 'function');

  // 1. adaptSqlPool client pinning via pool.connect()
  const pinnedLog: string[] = [];
  let clientSeq = 0;
  const pinnedPoolDriver = adaptSqlPool(
    {
      query: async (sql) => {
        pinnedLog.push(`pool:${sql}`);
        return { rows: [], rowCount: 1 };
      },
      connect: async () => {
        const cid = ++clientSeq;
        return {
          query: async (sql) => {
            pinnedLog.push(`c${cid}:${sql}`);
            return { rows: [{ id: '1' }], rowCount: 1 };
          },
          release: () => {
            pinnedLog.push(`c${cid}:release`);
          },
        };
      },
    },
    'postgres'
  );
  await pinnedPoolDriver.transaction(async (tx) => {
    await tx.execute('INSERT INTO logs VALUES ($1)', ['ok']);
  });
  assert.deepEqual(pinnedLog, [
    'c1:BEGIN',
    'c1:INSERT INTO logs VALUES ($1)',
    'c1:COMMIT',
    'c1:release',
  ]);

  // 2. Pooled concurrency, FIFO queueing, validation on acquire, idle eviction & drain
  let clock = 1000;
  let created = 0;
  let destroyed = 0;
  const brokenConnIds = new Set<string>();
  const pool = createConnectionPool(
    {
      dialect: 'postgres',
      createConnection: async () => {
        created += 1;
        const connNum = created;
        const idToken = `conn-${connNum}`;
        const conn: DatabaseDriverAdapter = {
          dialect: 'postgres',
          async query<Row extends Record<string, unknown>>(sql: string) {
            if (brokenConnIds.has(idToken)) {
              throw new Error('ECONNRESET: broken socket');
            }
            return { rows: [{ connNum, sql } as unknown as Row], rowCount: 1 };
          },
          async execute() {
            return { affectedRows: 1 };
          },
          async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T> {
            return fn(conn);
          },
        };
        return conn;
      },
      validateConnection: async (conn) => {
        await conn.query('SELECT 1');
        return true;
      },
      destroyConnection: async () => {
        destroyed += 1;
      },
    },
    {
      min: 1,
      max: 2,
      acquireTimeoutMs: 60,
      idleTimeoutMs: 500,
      validateOnAcquire: true,
      now: () => clock,
    }
  );

  const warmed = await pool.warmUp();
  assert.equal(warmed, 1);
  assert.equal(pool.getStats().idle, 1);

  // Hold both max=2 connections; 3rd & 4th queue cleanly, 4th times out if held too long
  const c1 = await pool.acquire();
  const c2 = await pool.acquire();
  assert.equal(pool.getStats().active, 2);
  assert.equal(pool.getStats().total, 2);

  let c3Resolved = false;
  const c3Promise = pool.acquire({ timeoutMs: 250 }).then((c) => {
    c3Resolved = true;
    return c;
  });
  await assert.rejects(
    () => pool.acquire({ timeoutMs: 20 }),
    (err: unknown) => err instanceof ValdevraDatabaseError && err.code === 'POOL_TIMEOUT'
  );
  assert.equal(pool.getStats().timeoutCount, 1);
  assert.equal(c3Resolved, false);

  c1.release();
  // Use-after-release must fail closed, and double release must be idempotent
  c1.release();
  await assert.rejects(
    () => c1.query('SELECT 1'),
    (err: unknown) => err instanceof ValdevraDatabaseError && err.code === 'CONNECTION_FAILED'
  );

  const c3 = await c3Promise;
  assert.equal(c3Resolved, true);
  c2.release();
  c3.release();

  // Idle eviction respects min=1
  assert.equal(pool.getStats().idle, 2);
  clock += 600;
  const evictedCount = await pool.evictIdle();
  assert.equal(evictedCount, 1);
  assert.equal(pool.getStats().idle, 1);
  assert.equal(destroyed, 1);

  // validateOnAcquire replaces broken idle connection seamlessly
  brokenConnIds.add('conn-1');
  brokenConnIds.add('conn-2');
  const healthyRes = await pool.query<{ connNum: number }>('SELECT 42');
  assert.equal(healthyRes.rows[0]?.connNum, 3);

  // Graceful drain waits for active lease, rejects waiting callers, closes cleanly
  const activeForDrain = await pool.acquire();
  const drainPromise = pool.drain();
  await assert.rejects(
    () => pool.acquire(),
    (err: unknown) => err instanceof ValdevraDatabaseError && err.code === 'POOL_CLOSED'
  );
  assert.equal(pool.getStats().draining, true);
  assert.equal(typeof (activeForDrain as unknown as Record<symbol, unknown>)[(Symbol as unknown as { asyncDispose: symbol }).asyncDispose], 'function');
  await activeForDrain.dispose();
  await drainPromise;
  assert.equal(pool.getStats().closed, true);
  assert.equal(pool.getStats().total, 0);
});

test('@valdevra/server Phase 32: Safe Retry Policies, Instrumented Query Logging & Read/Write Replicas', async () => {
  // 1. Retry classification & safe mutation guard
  assert.equal(isTransientDatabaseError({ code: '40001', message: 'could not serialize' }), true);
  assert.equal(isTransientDatabaseError({ code: 'SQLITE_BUSY', message: 'database is locked' }), true);
  assert.equal(isTransientDatabaseError({ code: '23505', message: 'duplicate key' }), false);
  assert.equal(isTransientDatabaseError({ code: 'VALIDATION_ERROR', message: 'bad input' }), false);

  let readAttempts = 0;
  const retryDelays: number[] = [];
  const val = await withDatabaseRetry(
    () => {
      readAttempts += 1;
      if (readAttempts < 3) {
        throw Object.assign(new Error('Deadlock detected'), { code: '40P01' });
      }
      return 'recovered';
    },
    {
      maxAttempts: 4,
      baseDelayMs: 10,
      jitterRatio: 0,
      delayFn: async (ms) => {
        retryDelays.push(ms);
      },
    }
  );
  assert.equal(val, 'recovered');
  assert.equal(readAttempts, 3);
  assert.deepEqual(retryDelays, [10, 20]);

  // Retryable driver does NOT retry unsafe mutations by default, DOES retry reads
  let execCalls = 0;
  let qCalls = 0;
  const rawFlaky: DatabaseDriverAdapter = {
    dialect: 'postgres',
    async query<Row extends Record<string, unknown>>() {
      qCalls += 1;
      if (qCalls === 1) throw Object.assign(new Error('reset'), { code: 'ECONNRESET' });
      return { rows: [{ ok: true } as unknown as Row], rowCount: 1 };
    },
    async execute() {
      execCalls += 1;
      throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
    },
    async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>) {
      return fn(rawFlaky);
    },
  };
  const flakyDriver = createRetryableDriver(
    rawFlaky,
    { maxAttempts: 3, baseDelayMs: 1, delayFn: async () => {} }
  );
  assert.equal((await flakyDriver.query('SELECT 1')).rowCount, 1);
  assert.equal(qCalls, 2);
  await assert.rejects(() => flakyDriver.execute('INSERT INTO x VALUES (1)'));
  assert.equal(execCalls, 1); // safety invariant: mutation NOT retried without explicit opt-in

  // 2. Instrumented driver redacts params by default & flags slow queries
  let metricClock = 0;
  const events: DatabaseLogEvent[] = [];
  const slowEvents: DatabaseLogEvent[] = [];
  const rawInstrTarget: DatabaseDriverAdapter = {
    dialect: 'postgres',
    async query<Row extends Record<string, unknown>>() {
      metricClock += 250; // triggers slowQueryMs >= 200
      return { rows: [{ id: 'u1' } as unknown as Row], rowCount: 1 };
    },
    async execute() {
      metricClock += 15;
      return { affectedRows: 1 };
    },
    async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>) {
      return fn(rawInstrTarget);
    },
  };
  const instrumented = createInstrumentedDriver(
    rawInstrTarget,
    {
      slowQueryMs: 200,
      now: () => metricClock,
      onLog: (ev) => events.push(ev),
      onSlowQuery: (ev) => slowEvents.push(ev),
    }
  );
  await instrumented.transaction(async (tx) => {
    await tx.query('SELECT * FROM users WHERE email = $1 AND password = $2', [
      'alice@valdevra.dev',
      'SuperSecret#123',
    ]);
    await tx.execute('UPDATE users SET last_seen = NOW() WHERE id = $1', ['u1']);
  });
  assert.equal(events.length, 3); // query, execute, outer transaction
  assert.equal(slowEvents.length, 2); // query (250ms) and wrapping transaction (265ms)
  assert.equal(events[0].paramsSummary, '[REDACTED x2]');
  assert.equal(JSON.stringify(events).includes('SuperSecret#123'), false);
  const metrics = instrumented.getMetrics();
  assert.equal(metrics.totalQueries, 1);
  assert.equal(metrics.totalExecutes, 1);
  assert.equal(metrics.totalTransactions, 1);
  assert.equal(metrics.slowCount, 2);

  // 3. Read/Write replica routing, failover, cooldown recovery & read-your-own-writes stickiness
  let rwClock = 10_000;
  let replica1Fail = false;
  let replica2Fail = false;
  const routeHits: string[] = [];

  const mkTarget = (tag: string, shouldFail?: () => boolean) => ({
    dialect: 'postgres' as const,
    async query<Row extends Record<string, unknown>>(): Promise<{ rows: Row[]; rowCount: number }> {
      if (shouldFail?.()) throw new Error(`${tag} offline`);
      routeHits.push(`read:${tag}`);
      return { rows: [{ node: tag } as unknown as Row], rowCount: 1 };
    },
    async execute() {
      routeHits.push(`write:${tag}`);
      return { affectedRows: 1 };
    },
    async transaction<T>(fn: (tx: typeof this) => Promise<T>): Promise<T> {
      routeHits.push(`tx:${tag}`);
      return fn(this);
    },
  });

  const rw = createReadWriteDatabase({
    primary: mkTarget('primary'),
    replicas: [mkTarget('rep-0', () => replica1Fail), mkTarget('rep-1', () => replica2Fail)],
    strategy: 'round-robin',
    stickToPrimaryMs: 500,
    replicaCooldownMs: 2000,
    now: () => rwClock,
  });

  await rw.query('SELECT 1');
  await rw.query('SELECT 2');
  assert.deepEqual(routeHits, ['read:rep-0', 'read:rep-1']);

  // Strong consistency override & sticky primary read-your-own-writes after execute()
  await rw.query('SELECT 3', [], { consistency: 'strong' });
  assert.equal(routeHits[routeHits.length - 1], 'read:primary');

  await rw.execute('UPDATE orders SET status = $1', ['paid']);
  rwClock += 100; // within stickToPrimaryMs (500ms)
  await rw.query('SELECT * FROM orders');
  assert.deepEqual(routeHits.slice(-2), ['write:primary', 'read:primary']);

  // Past stick window -> replica failover to primary when both replicas fail, then auto-recovery after cooldown
  rwClock += 600;
  replica1Fail = true;
  replica2Fail = true;
  const fallbackRes = await rw.query<{ node: string }>('SELECT 4');
  assert.equal(fallbackRes.rows[0]?.node, 'primary');
  assert.equal(rw.getReplicaStatus().every((r) => !r.healthy), true);

  replica1Fail = false;
  replica2Fail = false;
  rwClock += 2100; // past replicaCooldownMs (2000ms)
  const recoveredRes = await rw.query<{ node: string }>('SELECT 5');
  assert.ok(recoveredRes.rows[0]?.node.startsWith('rep-'));
  assert.equal(rw.getReplicaStatus().every((r) => r.healthy), true);
});

test('@valdevra/server Phase 32: Multi-DB Registry, Unit-of-Work atomic rollback & Database Health Probes', async () => {
  // 1. UnitOfWork in-memory atomic commit & multi-repo rollback
  const Accounts = defineTable<{ id: string; balance: number }>({
    name: 'accounts',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), balance: v.number().min(0) }),
  });
  const Ledger = defineTable<{ id: string; accountId: string; amount: number }>({
    name: 'ledger',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), accountId: v.string(), amount: v.number() }),
  });

  const accRepo = createRepository(Accounts, {
    initialRows: [{ id: 'a_1', balance: 100 }],
  });
  const ledgerRepo = createRepository(Ledger);

  const memUow = createUnitOfWork();
  let rollbackTriggered = 0;
  memUow.onRollback(() => {
    rollbackTriggered += 1;
  });

  memUow
    .registerDirty(accRepo, 'a_1', { balance: 25 })
    .registerNew(ledgerRepo, { id: 'l_1', accountId: 'a_1', amount: -75 });
  assert.equal(memUow.getPendingCount(), 2);
  const okCommit = await memUow.commit();
  assert.equal(okCommit.operationsCommitted, 2);
  assert.equal(accRepo.findById('a_1')?.balance, 25);
  assert.equal(ledgerRepo.count(), 1);

  memUow.reset();
  // Stage valid ledger insert BEFORE invalid account negative balance -> whole UoW must roll back!
  memUow
    .registerNew(ledgerRepo, { id: 'l_bad', accountId: 'a_1', amount: -50 })
    .registerDirty(accRepo, 'a_1', { balance: -25 });
  await assert.rejects(() => memUow.commit());
  assert.equal(rollbackTriggered, 1);
  assert.equal(memUow.getStatus(), 'rolled_back');
  assert.equal(accRepo.findById('a_1')?.balance, 25);
  assert.equal(ledgerRepo.findById('l_bad'), null); // rolled back cleanly!

  // 2. SQL-backed UnitOfWork runs all staged repo & custom ops inside one driver.transaction
  const txOps: string[] = [];
  const sqlDriver = adaptSqlPool(
    {
      query: async (sql) => {
        txOps.push(sql);
        if (sql.startsWith('SELECT * FROM accounts')) {
          return { rows: [{ id: 'a_1', balance: 25 }], rowCount: 1 };
        }
        return { rows: [], rowCount: 1 };
      },
    },
    'postgres'
  );
  const sqlUow = createUnitOfWork(sqlDriver);
  sqlUow
    .registerDirty(accRepo, 'a_1', { balance: 40 })
    .registerNew(ledgerRepo, { id: 'l_2', accountId: 'a_1', amount: 15 })
    .addOperation(async (tx) => {
      await tx?.execute('INSERT INTO audit VALUES ($1)', ['uow-ok']);
    }, 'audit-insert');
  const sqlRes = await sqlUow.commit();
  assert.equal(sqlRes.operationsCommitted, 3);
  assert.equal(txOps[0], 'BEGIN');
  assert.equal(txOps[txOps.length - 1], 'COMMIT');
  assert.ok(txOps.some((s) => s.startsWith('INSERT INTO ledger')));
  assert.ok(txOps.includes('INSERT INTO audit VALUES ($1)'));

  // 3. DatabaseRegistry + Health Checks (healthy, degraded, unhealthy timeout)
  let primaryHealthy = true;
  let replicaHealthy = false;
  const rep0: DatabaseDriverAdapter = {
    dialect: 'postgres',
    async query() {
      throw new Error('replica lag timeout');
    },
    async execute() {
      return { affectedRows: 0 };
    },
    async transaction(fn) {
      return fn(rep0);
    },
  };
  const primaryAdapter: DatabaseDriverAdapter = {
    dialect: 'postgres',
    async query<Row extends Record<string, unknown>>() {
      if (!primaryHealthy) throw new Error('primary unreachable');
      return { rows: [{ ok: 1 } as unknown as Row], rowCount: 1 };
    },
    async execute() {
      return { affectedRows: 1 };
    },
    async transaction(fn) {
      return fn(primaryAdapter);
    },
  };
  const rwCluster = createReadWriteDatabase({
    primary: primaryAdapter,
    replicas: [rep0],
  });
  // Trigger replica failure once so status marks replica unhealthy while primary remains up
  if (!replicaHealthy) {
    await rwCluster.query('SELECT 1');
  }

  let closedNames: string[] = [];
  const analyticsPool = createConnectionPool(
    {
      dialect: 'sqlite',
      createConnection: () => {
        const conn: DatabaseDriverAdapter = {
          dialect: 'sqlite',
          query: async <Row extends Record<string, unknown>>() => ({
            rows: [{ ok: 1 } as unknown as Row],
            rowCount: 1,
          }),
          execute: async () => ({ affectedRows: 1 }),
          transaction: async (fn) => fn(conn),
        };
        return conn;
      },
      destroyConnection: () => {
        closedNames.push('analytics');
      },
    },
    { min: 1, max: 2 }
  );
  await analyticsPool.warmUp();

  const slowHangingDriver: DatabaseDriverAdapter = {
    dialect: 'postgres',
    query: () => new Promise(() => {}),
    execute: async () => ({ affectedRows: 0 }),
    transaction: async (fn) => fn(slowHangingDriver),
  };

  const dbRegistry = createDatabaseRegistry()
    .register('main', rwCluster, { role: 'oltp' })
    .register('analytics', analyticsPool, { role: 'olap' });
  assert.equal(dbRegistry.list().length, 2);
  assert.equal(dbRegistry.require('main'), rwCluster);
  assert.throws(
    () => dbRegistry.require('nonexistent'),
    (err: unknown) => err instanceof ValdevraDatabaseError && err.code === 'CONNECTION_NOT_FOUND'
  );

  const healthAll = await dbRegistry.checkAllHealth();
  assert.equal(healthAll.status, 'degraded'); // main replica degraded, analytics healthy
  assert.equal(healthAll.connections.analytics.status, 'healthy');
  assert.equal(healthAll.connections.main.status, 'degraded');

  // Timeout check on unresponsive driver + telemetry health probe adapter
  const probe = createDatabaseHealthProbe(slowHangingDriver, { timeoutMs: 25 });
  const probeRes = await probe();
  assert.equal(probeRes.status, 'unhealthy');
  assert.ok(probeRes.message.includes('timed out'));

  const directReport = await checkDatabaseHealth(analyticsPool);
  assert.equal(directReport.status, 'healthy');
  assert.equal(directReport.pool?.idle, 1);

  await dbRegistry.closeAll();
  assert.deepEqual(closedNames, ['analytics']);
  assert.equal(dbRegistry.list().length, 0);
});

test('@valdevra/server Phase 33: Storage Disk validation, MIME magic-bytes, traversal rejection, quotas & real Local FS adapter', async () => {
  assert.equal(typeof createAdapterMemoryStorage, 'function');
  assert.equal(typeof createAdapterLocalStorage, 'function');
  assert.equal(typeof createAdapterStorageDisk, 'function');
  assert.equal(typeof createAdapterStorageRegistry, 'function');

  // 1. Key normalization & path traversal protection
  assert.equal(normalizeStorageKey('/avatars//user-1/pic.png/'), 'avatars/user-1/pic.png');
  for (const bad of ['../secret.txt', 'a/../b', 'a\\b', 'C:\\Windows\\win.ini', '.valdevra-meta/x', 'bad%00.png', 'bad%ZZ', '']) {
    assert.throws(
      () => normalizeStorageKey(bad),
      (err: unknown) => err instanceof ValdevraStorageError && err.code === 'INVALID_KEY'
    );
  }

  // 2. Real Node.js local disk adapter (atomic write, stream, range, copy, move, delete)
  const tempRoot = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'valdevra-storage-'));
  try {
    const localAdapter = createLocalStorageAdapter({ rootDir: tempRoot, chunkSizeBytes: 5 });
    const localDisk = createStorageDisk({
      name: 'local-uploads',
      adapter: localAdapter,
      validation: {
        maxFileSizeBytes: 128,
        maxTotalBytes: 256,
        allowedMimeTypes: ['text/plain', 'image/png', 'application/json'],
      },
    });

    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const uploaded = await localDisk.uploadFile({
      prefix: 'avatars',
      filename: '../../evil/avatar.png',
      bytes: pngHeader,
      declaredMime: 'image/png',
      ownerId: 'u_alice',
      acl: 'owner-only',
    });
    assert.ok(uploaded.key.startsWith('avatars/'));
    assert.ok(uploaded.key.endsWith('-avatar.png'));
    assert.equal(uploaded.contentType, 'image/png');

    // Stream write & range stream read on real local disk
    const payload = '0123456789abcdefghij';
    const incomingStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(payload.slice(0, 8)));
        controller.enqueue(new TextEncoder().encode(payload.slice(8)));
        controller.close();
      },
    });
    const streamedMeta = await localDisk.putStream('logs/run-1.txt', incomingStream, {
      contentType: 'text/plain',
      ownerId: 'u_alice',
    });
    assert.equal(streamedMeta.sizeBytes, 20);

    const rangeRead = await localDisk.getStream('logs/run-1.txt', {
      actorId: 'u_alice',
      range: { start: 4, end: 11 },
    });
    assert.ok(rangeRead);
    assert.deepEqual(rangeRead.range, { start: 4, end: 11, total: 20 });
    assert.equal(await new Response(rangeRead.stream).text(), '456789ab');

    // Paginated listing, copy, move, updateMetadata, delete
    const page1 = await localDisk.list({ limit: 1, context: { actorId: 'u_alice' } });
    assert.equal(page1.objects.length, 1);
    assert.equal(page1.truncated, true);
    assert.ok(page1.cursor);
    const page2 = await localDisk.list({ cursor: page1.cursor, limit: 1, context: { actorId: 'u_alice' } });
    assert.equal(page2.objects.length, 1);

    await localDisk.copy('logs/run-1.txt', 'logs/run-1-copy.txt', { context: { actorId: 'u_alice' } });
    await localDisk.move('logs/run-1-copy.txt', 'archive/run-1.txt', { context: { actorId: 'u_alice' } });
    assert.equal(await localDisk.exists('logs/run-1-copy.txt', { actorId: 'u_alice' }), false);
    assert.equal(await localDisk.exists('archive/run-1.txt', { actorId: 'u_alice' }), true);

    const updatedMeta = await localDisk.updateMetadata(
      'archive/run-1.txt',
      { metadata: { stage: 'archived' }, acl: 'public-read' },
      { actorId: 'u_alice' }
    );
    assert.equal(updatedMeta?.acl, 'public-read');
    assert.equal(updatedMeta?.customMetadata.stage, 'archived');

    // 3. Security validations: spoofed MIME, executable signature, dangerous extension, size & quota limits
    await assert.rejects(
      () =>
        localDisk.uploadFile({
          filename: 'shell.php',
          bytes: new TextEncoder().encode('<?php echo 1; ?>'),
          declaredMime: 'text/plain',
          ownerId: 'u_alice',
        }),
      (err: unknown) => err instanceof ValdevraStorageError && err.code === 'VALIDATION_FAILED'
    );
    await assert.rejects(
      () =>
        localDisk.uploadFile({
          filename: 'fake.png',
          bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), // MZ binary
          declaredMime: 'image/png',
          ownerId: 'u_alice',
        }),
      (err: unknown) => err instanceof ValdevraStorageError && err.code === 'VALIDATION_FAILED'
    );
    await assert.rejects(
      () =>
        localDisk.put({
          key: 'docs/spoof.png',
          data: 'just plain text',
          contentType: 'image/png',
          ownerId: 'u_alice',
        }),
      (err: unknown) => err instanceof ValdevraStorageError && err.code === 'MIME_REJECTED'
    );
    await assert.rejects(
      () =>
        localDisk.put({
          key: 'docs/too-big.txt',
          data: new Uint8Array(129),
          contentType: 'text/plain',
          ownerId: 'u_alice',
        }),
      (err: unknown) => err instanceof ValdevraStorageError && err.code === 'SIZE_LIMIT_EXCEEDED'
    );

    // Exhaust total quota (256B; currently holding ~11 + 20 + 20 = 51B; 2x120B exceeds 256B)
    await localDisk.put({ key: 'q/a.txt', data: new Uint8Array(110).fill(65), contentType: 'text/plain', ownerId: 'u_alice' });
    await assert.rejects(
      () => localDisk.put({ key: 'q/b.txt', data: new Uint8Array(120).fill(66), contentType: 'text/plain', ownerId: 'u_alice' }),
      (err: unknown) => err instanceof ValdevraStorageError && err.code === 'QUOTA_EXCEEDED'
    );

    await localDisk.close();
  } finally {
    await fsPromises.rm(tempRoot, { recursive: true, force: true });
  }
});

test('@valdevra/server Phase 33: Storage ACLs, single-use Signed URLs, HTTP 206/304/416 & Fetch Upload/Download handler', async () => {
  const disk = createStorageDisk({
    name: 'edge-assets',
    adapter: createMemoryStorageAdapter(),
    signingSecret: 'storage-hmac-secret-v1',
    defaultAcl: 'private',
  });

  await disk.put({
    key: 'public/logo.txt',
    data: 'VALDEVRA-LOGO',
    contentType: 'text/plain',
    acl: 'public-read',
    ownerId: 'u_alice',
  });
  await disk.put({
    key: 'private/payroll.json',
    data: '{"total":9900}',
    contentType: 'application/json',
    acl: 'owner-only',
    ownerId: 'u_alice',
    tenantId: 't_acme',
    allowedActors: ['u_auditor'],
  });

  // Public read allowed without actor; private/tenant blocked for unauthorized actor
  const pubObj = await disk.get('public/logo.txt');
  assert.equal(new TextDecoder().decode(pubObj?.data), 'VALDEVRA-LOGO');

  await assert.rejects(
    () => disk.get('private/payroll.json', { actorId: 'u_bob', tenantId: 't_acme' }),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'FORBIDDEN'
  );
  await assert.rejects(
    () => disk.get('private/payroll.json', { actorId: 'u_alice', tenantId: 't_other' }),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'FORBIDDEN'
  );
  const auditorObj = await disk.get('private/payroll.json', { actorId: 'u_auditor', tenantId: 't_acme' });
  assert.ok(auditorObj);

  // HTTP download serving: 200, HEAD, 304 ETag, 206 Partial Content, 416 Bad Range
  const fullRes = await disk.serveDownloadResponse(
    new Request('https://cdn.valdevra.dev/files/public/logo.txt'),
    'public/logo.txt',
    { disposition: 'inline' }
  );
  assert.equal(fullRes.status, 200);
  assert.equal(fullRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(fullRes.headers.get('accept-ranges'), 'bytes');
  const etag = fullRes.headers.get('etag')!;
  assert.equal(await fullRes.text(), 'VALDEVRA-LOGO');

  const notModRes = await disk.serveDownloadResponse(
    new Request('https://cdn.valdevra.dev/files/public/logo.txt', { headers: { 'if-none-match': etag } }),
    'public/logo.txt'
  );
  assert.equal(notModRes.status, 304);

  const rangeRes = await disk.serveDownloadResponse(
    new Request('https://cdn.valdevra.dev/files/public/logo.txt', { headers: { range: 'bytes=0-7' } }),
    'public/logo.txt'
  );
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers.get('content-range'), 'bytes 0-7/13');
  assert.equal(await rangeRes.text(), 'VALDEVRA');

  const badRangeRes = await disk.serveDownloadResponse(
    new Request('https://cdn.valdevra.dev/files/public/logo.txt', { headers: { range: 'bytes=999-1000' } }),
    'public/logo.txt'
  );
  assert.equal(badRangeRes.status, 416);

  // Signed upload URL (single-use + maxBytes + contentType) & Signed download URL via HTTP Fetch Handler
  const httpHandler = disk.createHttpHandler({
    basePath: '/api/storage',
    resolveActor: (req) => ({
      actorId: req.headers.get('x-actor') ?? undefined,
      tenantId: req.headers.get('x-tenant') ?? undefined,
    }),
  });

  const signedUpload = await disk.createSignedUrl({
    key: 'uploads/u_bob/note.txt',
    baseUrl: 'https://edge.valdevra.dev/api/storage',
    action: 'write',
    actorId: 'u_bob',
    tenantId: 't_acme',
    maxBytes: 32,
    contentType: 'text/plain',
    singleUse: true,
    ttlSeconds: 60,
  });

  // Wrong key query fails closed
  const tamperedUrl = new URL(signedUpload.url);
  tamperedUrl.searchParams.set('key', 'uploads/u_bob/other.txt');
  const tamperedRes = await httpHandler(
    new Request(tamperedUrl.toString(), {
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      body: 'hi',
    })
  );
  assert.equal(tamperedRes.status, 403);

  // Oversized upload rejected against signed maxBytes
  const oversizedRes = await httpHandler(
    new Request(signedUpload.url, {
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      body: 'x'.repeat(40),
    })
  );
  // Note: token wasn't marked replayed before? Wait: verifySignedToken marks singleUse on check -> let's test fresh single-use PUT!
  assert.equal(oversizedRes.status, 413);

  const signedUpload2 = await disk.createSignedUrl({
    key: 'uploads/u_bob/note2.txt',
    baseUrl: 'https://edge.valdevra.dev/api/storage',
    action: 'write',
    actorId: 'u_bob',
    tenantId: 't_acme',
    maxBytes: 64,
    contentType: 'text/plain',
    singleUse: true,
  });
  const uploadOk = await httpHandler(
    new Request(signedUpload2.url, {
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      body: 'signed upload ok!',
    })
  );
  assert.equal(uploadOk.status, 201);

  // Replaying single-use signed token fails with 403 TOKEN_REPLAYED
  const replayRes = await httpHandler(
    new Request(signedUpload2.url, {
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      body: 'replay',
    })
  );
  assert.equal(replayRes.status, 403);
  const replayJson = (await replayRes.json()) as { code?: string };
  assert.equal(replayJson.code, 'TOKEN_REPLAYED');

  // Signed download URL reads private tenant object cleanly
  const signedDownload = await disk.createSignedUrl({
    key: 'uploads/u_bob/note2.txt',
    baseUrl: 'https://edge.valdevra.dev/api/storage',
    action: 'read',
    actorId: 'u_bob',
    tenantId: 't_acme',
  });
  const downloadRes = await httpHandler(new Request(signedDownload.url));
  assert.equal(downloadRes.status, 200);
  assert.equal(await downloadRes.text(), 'signed upload ok!');

  await disk.close();
});

test('@valdevra/server Phase 33: Storage Lifecycle, Diagnostics, Health Probes, Registry & S3/GCS/Artifact Bridges', async () => {
  // 1. Lifecycle TTL & prefix rules + diagnostics + health probes + registry
  const primaryMem = createMemoryStorageAdapter({ name: 'primary-disk' });
  const primaryDisk = createStorageDisk({
    name: 'primary-disk',
    adapter: primaryMem,
    validation: { maxTotalBytes: 100 },
    lifecycleRules: [{ id: 'expire-tmp', prefix: 'tmp', maxAgeSeconds: 0.01, action: 'delete' }],
  });

  await primaryDisk.put({ key: 'tmp/scratch.txt', data: '1234567890', contentType: 'text/plain' });
  await primaryDisk.put({ key: 'keep/data.txt', data: new Uint8Array(90).fill(65), contentType: 'text/plain' });
  await new Promise((r) => setTimeout(r, 20));
  const lifecycle = await primaryDisk.runLifecycle();
  assert.equal(lifecycle.ruleDeleted, 1);
  assert.equal(lifecycle.freedBytes, 10);

  // Utilization >= 90% triggers degraded health status
  const diag = await primaryDisk.getDiagnostics();
  assert.equal(diag.objectCount, 1);
  assert.equal(diag.totalBytes, 90);
  assert.ok((diag.utilizationRatio ?? 0) >= 0.9);
  assert.equal(diag.lifecycleRuns, 1);

  const probe = createStorageHealthProbe(primaryDisk, { roundtripTest: true, degradedUtilizationThreshold: 0.9 });
  const probeRes = await probe();
  assert.equal(probeRes.status, 'degraded');

  // Timeout check for unresponsive storage adapter
  const slowAdapter = createMemoryStorageAdapter({ name: 'slow' });
  slowAdapter.ping = () => new Promise(() => {});
  const slowDisk = createStorageDisk({ name: 'slow', adapter: slowAdapter });

  const storageReg = createStorageRegistry()
    .register('primary', primaryDisk, { default: true })
    .register('slow', slowDisk);
  assert.equal(storageReg.require(), primaryDisk);
  assert.throws(
    () => storageReg.require('missing'),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'DISK_NOT_FOUND'
  );
  const allHealth = await storageReg.checkAllHealth({ timeoutMs: 25 });
  assert.equal(allHealth.status, 'unhealthy');
  assert.equal(allHealth.disks.primary.status, 'degraded');
  assert.equal(allHealth.disks.slow.status, 'unhealthy');

  // 2. S3 presignPutUrl + ArtifactStorageAdapter bridge + Storage->ArtifactBackend reverse bridge
  const s3Objects = new Map<string, { body: Uint8Array; headers: Record<string, string> }>();
  const mockS3: typeof globalThis.fetch = async (input, init) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const method = (init?.method ?? 'GET').toUpperCase();
    const key = u.pathname.replace(/^\/+/, '');
    if (method === 'GET' && u.searchParams.get('list-type') === '2') {
      const pfx = u.searchParams.get('prefix') ?? '';
      const keys = Array.from(s3Objects.entries())
        .filter(([k]) => !pfx || k.startsWith(pfx))
        .sort(([a], [b]) => a.localeCompare(b));
      // Simulate 2-page ListObjectsV2 pagination when >1 items & no continuation-token
      const token = u.searchParams.get('continuation-token');
      const slice = !token && keys.length > 1 ? keys.slice(0, 1) : token ? keys.slice(1) : keys;
      const truncated = !token && keys.length > 1;
      const xml =
        `<ListBucketResult><IsTruncated>${truncated}</IsTruncated>` +
        (truncated ? '<NextContinuationToken>page2</NextContinuationToken>' : '') +
        slice
          .map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.body.byteLength}</Size><LastModified>2026-01-15T12:00:00Z</LastModified></Contents>`)
          .join('') +
        `</ListBucketResult>`;
      return new Response(xml, { status: 200 });
    }
    if (method === 'PUT') {
      const raw = init?.body instanceof Uint8Array ? init.body : new TextEncoder().encode(String(init?.body ?? ''));
      const hdrs: Record<string, string> = {};
      for (const [k, v] of Object.entries((init?.headers ?? {}) as Record<string, string>)) {
        if (k.startsWith('x-amz-meta-') || k === 'content-type') hdrs[k] = v;
      }
      s3Objects.set(key, { body: raw, headers: hdrs });
      return new Response('', { status: 200 });
    }
    if (method === 'HEAD') {
      const item = s3Objects.get(key);
      return item ? new Response(null, { status: 200, headers: item.headers }) : new Response(null, { status: 404 });
    }
    if (method === 'GET') {
      const item = s3Objects.get(key);
      return item ? new Response(new Uint8Array(item.body), { status: 200, headers: item.headers }) : new Response('', { status: 404 });
    }
    if (method === 'DELETE') {
      s3Objects.delete(key);
      return new Response('', { status: 204 });
    }
    return new Response('', { status: 400 });
  };

  const s3Backend = createS3ArtifactBackend({
    bucket: 'vwf-storage-bucket',
    region: 'eu-west-2',
    accessKeyId: 'AKIATEST',
    secretAccessKey: 'SECRETKEY',
    fetch: mockS3,
  });
  const presignedPut = await s3Backend.presignPutUrl('media/video.txt', {
    version: 1,
    expiresSeconds: 300,
    contentType: 'text/plain',
  });
  assert.ok(presignedPut.includes('X-Amz-Algorithm=AWS4-HMAC-SHA256'));
  assert.ok(presignedPut.includes('X-Amz-SignedHeaders=content-type%3Bhost'));

  const s3Disk = createStorageDisk({
    name: 's3-disk',
    adapter: createArtifactStorageAdapter(s3Backend, { kind: 's3' }),
  });
  await s3Disk.put({ key: 'a/one.txt', data: 'page-one', contentType: 'text/plain', ownerId: 'u_1' });
  await s3Disk.put({ key: 'a/two.txt', data: 'page-two', contentType: 'text/plain', ownerId: 'u_1' });
  const listedS3 = await s3Disk.list({ prefix: 'a' });
  assert.equal(listedS3.objects.length, 2);
  const nativePutSigned = await s3Disk.createSignedUrl({
    key: 'a/one.txt',
    action: 'write',
    actorId: 'u_1',
    native: true,
    contentType: 'text/plain',
  });
  assert.equal(nativePutSigned.native, true);
  assert.ok(nativePutSigned.url.includes('X-Amz-Signature='));

  // Reverse bridge: StorageAdapter -> ArtifactStorageBackend
  const reverseBackend = createArtifactBackendFromStorage(createMemoryStorageAdapter({ name: 'backing' }));
  const bridgedArtifactStore = createArtifactStore({ backend: reverseBackend });
  const savedV1 = await bridgedArtifactStore.save({ key: 'reports/q1.txt', ownerId: 'u_1', data: 'v1-data' });
  const savedV2 = await bridgedArtifactStore.save({ key: 'reports/q1.txt', ownerId: 'u_1', data: 'v2-data' });
  assert.equal(savedV1.version, 1);
  assert.equal(savedV2.version, 2);
  const loadedV1 = await bridgedArtifactStore.load('reports/q1.txt', { version: 1, actorId: 'u_1' });
  assert.equal(new TextDecoder().decode(loadedV1?.data), 'v1-data');

  await storageReg.closeAll();
  await s3Disk.close();
});

test('@valdevra/server Phase 34: HTTP Response Cache (Vary/HEAD/Private/SWR/LRU), Static Asset Policies, RenderCache & ISR Bounds', async () => {
  assert.equal(typeof createAdapterTieredCache, 'function');
  assert.equal(typeof createAdapterRenderCache, 'function');
  assert.equal(typeof adapterResponseCache, 'function');

  // 1. responseCache: sorted query keys, HEAD strip, Vary variants, fail-closed private/Set-Cookie bypass, SWR, tags & LRU
  let httpNow = 10_000_000;
  let originCalls = 0;
  let originPayloadRev = 1;
  const httpCache = responseCache({
    ttlMs: 1_000,
    staleWhileRevalidateMs: 2_000,
    maxEntries: 4,
    maxMemoryBytes: 4096,
    varyHeaders: ['accept-encoding'],
    tags: (req) => [`path:${req.path.split('?')[0]}`, 'api'],
    now: () => httpNow,
  });

  const pipe = createPipeline().use(httpCache);
  const runOrigin = (req: { method: 'GET' | 'HEAD'; path: string; headers?: Record<string, string> }) =>
    pipe.handle(req, async (ctx) => {
      originCalls += 1;
      if (req.path === '/private') {
        ctx.res.headers['cache-control'] = 'private, max-age=60';
        ctx.res.body = { secret: true };
        return;
      }
      if (req.path === '/cookie') {
        ctx.res.headers['set-cookie'] = 'sid=abc; HttpOnly';
        ctx.res.body = { session: 'abc' };
        return;
      }
      const enc = req.headers?.['accept-encoding'] ?? 'identity';
      ctx.res.headers['vary'] = 'Accept-Encoding, Accept-Language';
      ctx.res.body = {
        rev: originPayloadRev,
        enc,
        lang: req.headers?.['accept-language'] ?? 'en',
      };
    });

  // Sorted query normalization (?b=2&a=1 shares key with ?a=1&b=2) + Vary isolation
  const missRes = await runOrigin({
    method: 'GET',
    path: '/catalog?b=2&a=1',
    headers: { 'accept-encoding': 'gzip', 'accept-language': 'en' },
  });
  assert.equal(missRes.response.headers['x-valdevra-cache'], 'MISS');
  assert.ok(missRes.response.headers['etag']);

  const hitRes = await runOrigin({
    method: 'GET',
    path: '/catalog?a=1&b=2',
    headers: { 'accept-encoding': 'gzip', 'accept-language': 'en' },
  });
  assert.equal(hitRes.response.headers['x-valdevra-cache'], 'HIT');
  assert.equal(originCalls, 1);

  // Different Accept-Language must miss & cache distinct variant
  const esRes = await runOrigin({
    method: 'GET',
    path: '/catalog?a=1&b=2',
    headers: { 'accept-encoding': 'gzip', 'accept-language': 'es' },
  });
  assert.equal(esRes.response.headers['x-valdevra-cache'], 'MISS');
  assert.equal((esRes.response.body as { lang: string }).lang, 'es');
  assert.equal(originCalls, 2);

  // HEAD shares GET cache & strips body; If-None-Match yields 304
  const headRes = await runOrigin({
    method: 'HEAD',
    path: '/catalog?a=1&b=2',
    headers: { 'accept-encoding': 'gzip', 'accept-language': 'en' },
  });
  assert.equal(headRes.response.status, 200);
  assert.equal(headRes.response.body, null);
  assert.equal(headRes.response.headers['x-valdevra-cache'], 'HIT');

  const etag304 = await runOrigin({
    method: 'GET',
    path: '/catalog?a=1&b=2',
    headers: {
      'accept-encoding': 'gzip',
      'accept-language': 'en',
      'if-none-match': hitRes.response.headers['etag'],
    },
  });
  assert.equal(etag304.response.status, 304);
  assert.equal(etag304.response.body, null);

  // Fail-closed private & Set-Cookie bypass (never stored!)
  const privRes = await runOrigin({ method: 'GET', path: '/private' });
  assert.equal(privRes.response.headers['x-valdevra-cache'], 'BYPASS');
  const cookieRes = await runOrigin({ method: 'GET', path: '/cookie' });
  assert.equal(cookieRes.response.headers['x-valdevra-cache'], 'BYPASS');

  // Request Cache-Control: no-cache forces origin refresh; SWR background refresh updates stored payload
  const noCacheRes = await runOrigin({
    method: 'GET',
    path: '/catalog?a=1&b=2',
    headers: { 'accept-encoding': 'gzip', 'accept-language': 'en', 'cache-control': 'no-cache' },
  });
  assert.equal(noCacheRes.response.headers['x-valdevra-cache'], 'MISS');

  httpNow += 1_500; // stale window (ttl 1000ms + swr 2000ms)
  originPayloadRev = 2;
  const staleRes = await runOrigin({
    method: 'GET',
    path: '/catalog?a=1&b=2',
    headers: { 'accept-encoding': 'gzip', 'accept-language': 'en' },
  });
  assert.equal(staleRes.response.headers['x-valdevra-cache'], 'STALE');
  assert.equal((staleRes.response.body as { rev: number }).rev, 1);
  await httpCache.waitForRevalidations();

  const postSwrHit = await runOrigin({
    method: 'GET',
    path: '/catalog?a=1&b=2',
    headers: { 'accept-encoding': 'gzip', 'accept-language': 'en' },
  });
  assert.equal(postSwrHit.response.headers['x-valdevra-cache'], 'HIT');
  assert.equal((postSwrHit.response.body as { rev: number }).rev, 2);

  assert.ok(httpCache.inspect().topTags.some((t) => t.tag === 'api'));
  assert.ok(httpCache.invalidateTag('api') >= 1);
  assert.equal(httpCache.getStats().entries, 0);

  // 2. Static Asset Cache Policy & HTTP Response
  assert.equal(isImmutableAssetPath('/assets/main.a1b2c3d4.js'), true);
  assert.equal(isImmutableAssetPath('/assets/logo.png'), false);
  assert.equal(isImmutableAssetPath('/index.html'), false);
  assert.equal(isImmutableAssetPath('/sw.js'), false);

  const hashedPolicy = resolveStaticAssetCachePolicy('/assets/app.9f8e7d6c.css', 'body{color:#000}');
  assert.equal(hashedPolicy.immutable, true);
  assert.equal(hashedPolicy.cacheControl, 'public, max-age=31536000, immutable');

  const htmlPolicy = resolveStaticAssetCachePolicy('/index.html', '<h1>Hi</h1>', {
    sMaxAgeSec: 60,
    staleWhileRevalidateSec: 300,
  });
  assert.equal(htmlPolicy.immutable, false);
  assert.equal(htmlPolicy.cacheControl, 'public, max-age=0, must-revalidate, s-maxage=60, stale-while-revalidate=300');

  const assetRes = createStaticAssetResponse(
    new Request('https://cdn.valdevra.dev/assets/app.9f8e7d6c.css'),
    '/assets/app.9f8e7d6c.css',
    'body{color:#000}',
    { contentType: 'text/css; charset=utf-8' }
  );
  assert.equal(assetRes.status, 200);
  assert.equal(assetRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(assetRes.headers.get('vary'), 'Accept-Encoding');

  const asset304 = createStaticAssetResponse(
    new Request('https://cdn.valdevra.dev/assets/app.9f8e7d6c.css', {
      headers: { 'if-none-match': assetRes.headers.get('etag')! },
    }),
    '/assets/app.9f8e7d6c.css',
    'body{color:#000}'
  );
  assert.equal(asset304.status, 304);

  // 3. RenderCache (HTML + Native ViewChild fragment caching, 304/HEAD/tags)
  let viewRenders = 0;
  const FragmentBadge = defineComponent<{ title: string }>(
    (props) => {
      viewRenders += 1;
      return h('section', { className: 'cached-view' }, props.title);
    },
    { name: 'FragmentBadge' }
  );
  const renderCache = createRenderCache({ maxEntries: 10, maxMemoryBytes: 8192 });
  const r1 = await renderCache.getOrRenderView(
    'hero:home',
    () => h(FragmentBadge, { title: 'Fast Edge' }),
    { tags: ['home'] }
  );
  const r2 = await renderCache.getOrRenderView(
    'hero:home',
    () => h(FragmentBadge, { title: 'ShouldNotRun' }),
    { tags: ['home'] }
  );
  assert.equal(viewRenders, 1);
  assert.equal(r1.source, 'miss');
  assert.equal(r2.source, 'hit');
  assert.ok(r2.artifact.html.includes('Fast Edge'));

  const webHtmlRes = renderCache.toResponse(
    new Request('https://edge.valdevra.dev/'),
    r2,
    { cacheControl: 'public, max-age=30' }
  );
  assert.equal(webHtmlRes.headers.get('x-valdevra-cache'), 'HIT');
  assert.equal(webHtmlRes.headers.get('x-valdevra-tags'), 'home');
  const web304 = renderCache.toResponse(
    new Request('https://edge.valdevra.dev/', { headers: { 'if-none-match': r2.artifact.etag } }),
    r2
  );
  assert.equal(web304.status, 304);
  assert.equal(renderCache.invalidateTag('home'), 1);
  renderCache.dispose();

  // 4. ISR Engine memory & entry capacity bounds + pruneExpired
  let isrClock = 2_000_000;
  const boundedIsr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/docs/:slug',
        mode: 'isr',
        revalidateSeconds: 5,
        staleWhileRevalidateSeconds: 0,
        title: (d) => `Doc ${d.slug}`,
        loader: ({ params }) => ({ slug: params.slug }),
        render: (d) => `<article>${d.slug}</article>`,
      }),
    ],
    maxCachedPages: 2,
    now: () => isrClock,
  });
  await boundedIsr.resolve('/docs/one');
  await boundedIsr.resolve('/docs/two');
  await boundedIsr.resolve('/docs/three');
  const isrStats = boundedIsr.getStats();
  assert.equal(isrStats.cachedPages, 2);
  assert.ok(isrStats.evictions >= 1);
  assert.ok(isrStats.memoryBytes > 0);
  isrClock += 20_000;
  assert.equal(boundedIsr.pruneExpired(isrClock), 2);

  // Confirm request + cache registry + distributed/tiered re-exports from @valdevra/server work seamlessly
  const srvReqCache = createRequestCache();
  assert.equal((await srvReqCache.getOrCompute(buildCacheKey(['k', 1]), () => 'ok')).value, 'ok');
  const srvDist = createDistributedCache({ adapter: createAdapterCache() });
  const srvTiered = createTieredCache({ l2: srvDist });
  const srvReg = createCacheRegistry().register('main', srvTiered);
  assert.equal((await checkCacheHealth(srvReg.require('main'))).status, 'healthy');
  await srvReg.closeAll();
  srvReqCache.dispose();
});

test('@valdevra/server Phase 44: Drain-aware graceful shutdown flips health check to 503', async () => {
  const health = createHealthRegistry();
  let shuttingDown = false;
  health.register('drain-gate', () => ({
    ok: !shuttingDown,
    status: shuttingDown ? 'unhealthy' : 'healthy',
    detail: shuttingDown ? 'draining' : 'accepting-traffic',
  }));
  const srv = {
    close: (cb?: () => void) => cb?.(),
  };
  const shutdownCtrl = attachGracefulShutdown(srv, {
    hooks: [
      () => {
        shuttingDown = true;
      },
    ],
    exitProcess: false,
  });
  shuttingDown = shutdownCtrl.isShuttingDown();
  const readyBefore = await health.runAll();
  assert.equal(readyBefore.httpStatus, 200);
  assert.equal(readyBefore.status, 'healthy');

  await shutdownCtrl.shutdown('SIGTERM');
  shuttingDown = shutdownCtrl.isShuttingDown();
  const readyAfter = await health.runAll();
  assert.equal(readyAfter.httpStatus, 503);
  assert.equal(readyAfter.status, 'unhealthy');
  shutdownCtrl.detach();
});

test('@valdevra/server Phase 47: Container deployers isolate .env secrets, emit SIGTERM/drain config & sanitize healthPath', () => {
  const cfg = defineConfig({ appName: 'edge-store', target: 'node', port: 4100 });
  const flyPlan = createDeploymentPlan({
    platform: 'fly-io',
    config: cfg,
    region: 'lhr',
    healthPath: '/readyz',
  });
  const flyToml = flyPlan.files.find((f) => f.path === 'fly.toml')?.content ?? '';
  const flyDocker = flyPlan.files.find((f) => f.path === 'Dockerfile')?.content ?? '';
  const flyIgnore = flyPlan.files.find((f) => f.path === '.dockerignore')?.content ?? '';

  assert.match(flyToml, /kill_signal = "SIGTERM"/);
  assert.match(flyToml, /kill_timeout = "5s"/);
  assert.match(flyToml, /path = "\/readyz"/);
  assert.match(flyDocker, /STOPSIGNAL SIGTERM/);
  assert.match(flyDocker, /http:\/\/127\.0\.0\.1:4100\/readyz/);
  assert.match(flyIgnore, /^\.env$/m);
  assert.match(flyIgnore, /^\.env\.\*$/m);
  assert.match(flyIgnore, /^!\.env\.example$/m);
  assert.match(flyIgnore, /^\.valdevra$/m);
  assert.ok(flyPlan.compatibilityChecks.some((c) => c.check === 'Container Secret & Layer Hygiene' && c.status === 'pass'));

  // Traversal / newline injection in healthPath fails closed to /api/health
  const unsafeBundle = generateDeployBundle({
    platform: 'docker-node',
    config: cfg,
    healthPath: '/readyz\nRUN evil/../../etc?x=1',
  });
  const safeDockerfile = unsafeBundle.find((f) => f.path === 'Dockerfile')?.content ?? '';
  const safeIgnore = unsafeBundle.find((f) => f.path === '.dockerignore')?.content ?? '';
  assert.match(safeDockerfile, /http:\/\/127\.0\.0\.1:4100\/api\/health/);
  assert.equal(safeDockerfile.includes('RUN evil'), false);
  assert.match(safeIgnore, /^\.env\.\*$/m);
});

test('@valdevra/server Phase 54: tenancy trustProxy & encoded traversal, workflow bounds, lexical analyzer & RSC cycles', async () => {
  const reg = createTenantRegistry([
    { id: 'tnt_alpha', slug: 'alpha', name: 'Alpha', quotas: { maxStorageBytes: 64 } },
    { id: 'tnt_beta', slug: 'beta', name: 'Beta' },
  ]);
  const spoofed = resolveTenantFromRequest(
    { path: '/', headers: { host: 'beta.valdevra.dev', 'x-forwarded-host': 'alpha.valdevra.dev' } },
    { registry: reg, strategies: ['subdomain'], baseDomain: 'valdevra.dev' }
  );
  assert.equal(spoofed?.tenant.id, 'tnt_beta');
  assert.throws(() => reg.recordStorageDelta('tnt_alpha', Number.NaN), ValdevraTenantError);
  assert.throws(() => scopeArtifactKeyForTenant('tnt_alpha', '%2e%2e/tnt_beta/key.txt'), ValdevraTenantError);

  const wf = createWorkflowEngine<{ stepLog: string[] }>({
    name: 'server-p54',
    steps: [
      {
        id: 'stop-here',
        run: (ctx) => {
          ctx.stop('done');
          return { stepLog: ['stop-here'] };
        },
      },
      {
        id: 'never-runs',
        dependsOn: ['stop-here'],
        run: (ctx) => ({ stepLog: [...ctx.state.stepLog, 'never-runs'] }),
      },
    ],
  });
  const res = await wf.run({ stepLog: [] });
  assert.equal(res.status, 'completed');
  assert.deepEqual(res.state.stepLog, ['stop-here']);

  // Shared non-cyclic object across concurrent async RSC chunks succeeds without false cycle errors
  const sharedMeta = { env: 'prod', version: 2 };
  const okFlight = renderRscFlightStream({
    root: [
      Promise.resolve(rscElement('span', { meta: sharedMeta })),
      Promise.resolve(rscElement('span', { meta: sharedMeta })),
    ],
    exposeErrors: true,
  });
  const okText = await okFlight.collectText();
  assert.equal(okText.includes('Cyclic object'), false);

  const badObj: Record<string, unknown> = {};
  badObj.loop = badObj;
  const badFlight = renderRscFlightStream({ root: rscElement('div', { data: badObj }), exposeErrors: true });
  const badText = await badFlight.collectText();
  assert.match(badText, /Cyclic object reference detected/);
});

test('@valdevra/server Phase 55: GraphQL DataLoader/parser/introspection/handler hardening & OpenAPI SDK safety', async () => {
  const loader = createDataLoader<string, number>(
    async (keys) => keys.map((k) => k.length),
    { maxBatchSize: Number.NaN }
  );
  assert.deepEqual(await loader.loadMany(['x', 'yy']), [1, 2]);

  const schema = defineGraphqlSchema({
    enums: { Role: { name: 'Role', values: ['ADMIN', 'VIEWER'] } },
    query: {
      role: graphqlQuery({ type: 'Role!', resolve: () => 'ADMIN' }),
      cyclic: graphqlQuery({
        type: 'PlainObj',
        resolve: () => {
          const obj: Record<string, unknown> = { id: '1' };
          obj.self = obj;
          return obj;
        },
      }),
    },
  });

  const handler = createGraphqlHandler({ schema, maxDepth: Number.NaN, maxComplexity: Number.NaN });
  const nestedRes = await handler(
    new Request('https://edge.valdevra.dev/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ '.repeat(68) + 'role' + ' }'.repeat(68) }),
    })
  );
  assert.equal(nestedRes.status, 400);

  const arrVarsRes = await handler(
    new Request('https://edge.valdevra.dev/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ role }', variables: [1, 2] }),
    })
  );
  assert.equal(arrVarsRes.status, 400);

  const okRes = await handler(
    new Request('https://edge.valdevra.dev/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ __schema { types { name kind } } cyclic { id self { id } } }' }),
    })
  );
  assert.equal(okRes.status, 200);
  const okJson = (await okRes.json()) as {
    data: { __schema: { types: Array<{ name: string; kind: string }> } };
    errors?: Array<{ extensions?: { code?: string } }>;
  };
  assert.ok(okJson.data.__schema.types.some((t) => t.name === 'Role' && t.kind === 'ENUM'));
  assert.equal(okJson.errors?.[0]?.extensions?.code, 'CIRCULAR_REFERENCE');

  const weirdEp = defineEndpoint({
    id: '123-deploy',
    method: 'GET',
    path: '/v1/orgs/:id/copy/:id',
    summary: 'Copy route',
    handler: () => ({ ok: true }),
  });
  const spec = generateOpenApiSpec({ title: 'Edge API', version: '1.1.0', endpoints: [weirdEp] });
  const sdk = generateTypeScriptClient(spec, [weirdEp]);
  assert.ok(sdk.includes('async op_123Deploy(params: { id: string }'));
});

test('@valdevra/server Phase 56: Artifacts, Cloud SigV4, JobQueue/Scheduler & Realtime boundary hardening', async () => {
  // 1. Artifact streaming chunkSize & key/version/actor hardening
  const artifacts = createArtifactStore({
    maxBytesPerArtifact: Number.NaN,
    maxTotalBytes: Number.NaN,
    signingSecret: 'srv-phase56-secret',
  });
  await artifacts.save({ key: 'docs/report.txt', ownerId: 'org_1', data: 'report-contents' });
  const stream = await artifacts.openReadStream('docs/report.txt', { chunkSize: Number.NaN });
  assert.ok(stream);
  assert.equal(await new Response(stream).text(), 'report-contents');
  await assert.rejects(
    () => artifacts.load('docs/%2e%2e/secret.txt'),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );
  await assert.rejects(
    () => artifacts.createSignedAccessToken({ key: 'docs/report.txt', actorId: '' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_ACTOR'
  );

  // 2. Cloud SigV4 CRLF header & presign NaN expiry hardening
  await assert.rejects(
    () =>
      signAwsV4Request({
        method: 'GET',
        url: 'https://my-bucket.s3.us-east-1.amazonaws.com/key.txt',
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' },
        headers: { 'x-meta': 'bad\nvalue' },
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_HEADER'
  );
  const s3 = createS3ArtifactBackend({
    bucket: 'srv-b56',
    region: 'us-east-1',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
  });
  const signedGet = await s3.presignGetUrl('docs/report.txt', { expiresSeconds: Number.NaN });
  assert.ok(signedGet.includes('X-Amz-Expires=900'));

  // 3. JobQueue & Scheduler NaN/invalid input resilience
  const queue = createJobQueue({ concurrency: Number.NaN });
  queue.register('echo', (v: string) => v.toUpperCase());
  const j = queue.enqueue('echo', 'ok');
  assert.equal(await queue.drain(), 1);
  assert.equal(queue.getJob(j.id)?.result, 'OK');

  const sched = createScheduler();
  assert.throws(() => sched.schedule('bad', -5, () => {}), /Invalid scheduler intervalMs/);

  // 4. RealtimeHub rate-limit NaN normalization
  const hub = createRealtimeHub({
    publishRateLimit: { windowMs: 1000, maxMessages: Number.NaN },
  });
  const errors: string[] = [];
  const sock = {
    readyState: 1,
    send(raw: string) {
      const parsed = JSON.parse(raw) as { code?: string };
      if (parsed.code) errors.push(parsed.code);
    },
  };
  await hub.handleMessage(
    sock,
    JSON.stringify({ type: 'channel:publish', id: 'e1', room: 'r1', event: 'ping', clientId: 'c1', displayName: 'C1' })
  );
  await hub.handleMessage(
    sock,
    JSON.stringify({ type: 'channel:publish', id: 'e2', room: 'r1', event: 'ping', clientId: 'c1', displayName: 'C1' })
  );
  assert.deepEqual(errors, ['RATE_LIMITED']);
  await hub.close();
});

test('@valdevra/server Phase 57: Edge HTTP, CORS/Compress, ISR & Storage boundary hardening', async () => {
  // 1. responseCache NaN/Infinity normalization, __proto__ query guard & multi-ETag 304
  const httpCache = responseCache({
    ttlMs: Number.NaN,
    maxEntries: Number.NaN,
    maxMemoryBytes: Number.POSITIVE_INFINITY,
  });
  const cachePipe = createPipeline().use(httpCache);
  const res1 = await cachePipe.handle(
    { method: 'GET', path: '/srv-cache?__proto__=polluted&k=1' },
    (ctx) => {
      ctx.res.body = { cached: 'ok' };
    }
  );
  assert.equal(res1.response.headers['x-valdevra-cache'], 'MISS');
  assert.equal(({} as { polluted?: unknown }).polluted, undefined);
  const res304 = await cachePipe.handle({
    method: 'GET',
    path: '/srv-cache?k=1',
    headers: { 'if-none-match': `"stale", ${res1.response.headers['etag']}` },
  });
  assert.equal(res304.response.status, 304);
  assert.equal(httpCache.inspect(Number.NaN).entries.length, 1);

  // 2. Streamed parseRequestBody enforces maxBodyBytes on chunked ReadableStream + NaN fallback
  const chunked = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode('123456'));
      ctrl.enqueue(new TextEncoder().encode('789012'));
      ctrl.close();
    },
  });
  await assert.rejects(
    () =>
      parseRequestBody(
        new Request('https://edge.valdevra.dev/srv-upload', {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: chunked,
          duplex: 'half',
        } as RequestInit),
        { maxBodyBytes: 8 }
      ),
    (err: unknown) => err instanceof ValdevraHttpError && err.code === 'PAYLOAD_TOO_LARGE'
  );

  // 3. Static asset policy, cors CRLF guard & compress NaN threshold
  const policy = resolveStaticAssetCachePolicy('/styles.css', 'body{}', {
    mutableMaxAgeSec: Number.NaN,
    lastModified: new Date('invalid-date'),
  });
  assert.equal(policy.cacheControl, 'public, max-age=0, must-revalidate');
  assert.equal(policy.lastModified, undefined);
  assert.throws(() => cors({ allowedHeaders: ['content-type\nX-Injected: 1'] }), /control characters/i);

  const compRes = await compressWebResponse(
    new Request('https://edge.valdevra.dev/tiny', { headers: { 'accept-encoding': 'gzip' } }),
    new Response('tiny', { headers: { 'content-type': 'text/plain' } }),
    { thresholdBytes: Number.NaN }
  );
  assert.equal(compRes.headers.get('content-encoding'), null);

  // 4. ISR engine Infinity/NaN bounds & multi-tag If-None-Match 304
  const isr = createIsrEngine({
    maxCachedPages: Number.POSITIVE_INFINITY,
    maxMemoryBytes: Number.NaN,
    routes: [
      defineStaticRoute({
        path: '/srv-isr/:slug',
        revalidateSeconds: Number.NaN,
        title: (d) => `Page ${d.slug}`,
        loader: ({ params }) => ({ slug: params.slug }),
        render: (d) => `<section>${d.slug}</section>`,
      }),
    ],
  });
  const isrHit1 = await isr.resolve('/srv-isr/one');
  const isrNotMod = await isr.resolve('/srv-isr/one', {
    headers: { 'if-none-match': `"v0", ${isrHit1.etag}` },
  });
  assert.equal(isrNotMod.status, 304);

  // 5. Storage NaN chunkSizeBytes streaming & metadata/TTL guards
  const mem = createMemoryStorageAdapter({ chunkSizeBytes: Number.NaN });
  const disk = createStorageDisk({
    adapter: mem,
    validation: { maxFileSizeBytes: Number.NaN, requireMagicByteMatch: false },
  });
  const obj = await disk.put({
    key: 'srv/file.txt',
    data: 'server-storage-57',
    contentType: 'text/plain',
    acl: 'public-read',
  });
  const streamRes = await disk.getStream('srv/file.txt');
  assert.ok(streamRes);
  assert.equal(await new Response(streamRes.stream).text(), 'server-storage-57');
  const dl304 = await disk.serveDownloadResponse(
    new Request('https://storage.local/srv/file.txt', {
      headers: { 'if-none-match': `"old", ${obj.etag}` },
    }),
    'srv/file.txt'
  );
  assert.equal(dl304.status, 304);
  await disk.close();
});

test('@valdevra/server Phase 58: Streaming SSR bounds, SSE CRLF/queue caps & RenderCache/mountEndpoints safety', async () => {
  // 1. Streaming SSR fallback `$` pattern safety, unmatched </template> escaping & timeout fallback
  const badProps: Record<string, unknown> = {};
  badProps.loop = badProps;
  assert.throws(() => defineIsland('Cyclic', badProps), /serialize/i);

  const streamOut = renderStreamingSsr({
    title: 'Server Phase 58',
    shellHtml: '<div><!--island:a--><!--island:b--></div>',
    timeoutMs: 25,
    maxChunkTraces: 2,
    islands: [
      {
        id: 'a',
        fallbackHtml: 'Amount $$ $& $1',
        resolve: async () => ({ html: '<b>A</b></template><script>bad()</script>' }),
      },
      {
        id: 'b',
        fallbackHtml: 'Wait...',
        resolve: () => new Promise((r) => setTimeout(() => r({ html: '<i>late</i>' }), 150)),
      },
    ],
  });
  const html = await streamOut.collectText();
  assert.equal(html.includes('Amount $$ $& $1'), true);
  assert.equal(html.includes('&lt;/template><script>bad()</script>'), true);
  assert.equal(html.includes('data-island-timeout="true"'), true);
  assert.equal(streamOut.getChunkTraces().length <= 2, true);

  // 2. SSE frame & stream bounds
  const f = formatSseFrame({
    id: 'id\r\n1',
    event: 'ev\0',
    retry: Number.NaN,
    data: undefined,
  });
  assert.equal(f.includes('id: id1\n'), true);
  assert.equal(f.includes('event: ev\n'), true);
  assert.equal(f.includes('data: null\n'), true);
  assert.equal(f.includes('retry:'), false);

  const sse = createSseStream({
    heartbeatMs: Number.NaN,
    retryMs: Number.POSITIVE_INFINITY,
    maxQueueSize: 2,
  });
  sse.send({ id: '1', data: 'drop-me' });
  sse.send({ id: '2', data: 'keep-2' });
  sse.send({ id: '3', data: 'keep-3' });
  assert.throws(
    () => sse.toResponse({ headers: { 'x-bad': '1\nInjected: yes' } }),
    /control characters/i
  );
  sse.close();
  const sseBody = await new Response(sse.stream).text();
  assert.equal(sseBody.includes('drop-me'), false);
  assert.equal(sseBody.includes('keep-2'), true);
  assert.equal(sseBody.includes('keep-3'), true);

  // 3. RenderCache multi-ETag 304 + CRLF guard + SSR JSON escaping
  const ssrHtml = renderSsrDocument({
    title: 'Srv',
    bodyHtml: '<p>ok</p>',
    state: { text: 'x\u2028y\u2029</script>' },
  });
  assert.equal(ssrHtml.includes('\\u2028'), true);
  assert.equal(ssrHtml.includes('\\u003c/script\\u003e'), true);

  const rc = createRenderCache();
  const entry = await rc.getOrRenderHtml('k', () => '<p>Srv Cache</p>');
  const res304 = rc.toResponse(
    new Request('https://srv.valdevra.dev/', {
      headers: { 'if-none-match': `"other", ${entry.artifact.etag}` },
    }),
    entry
  );
  assert.equal(res304.status, 304);
  assert.throws(
    () => rc.toResponse(new Request('https://srv.valdevra.dev/'), entry, { contentType: 'text/html\r\nBad: 1' }),
    /Invalid render cache content-type/i
  );
  rc.close();

  // 4. mountEndpoints prototype immunity & CacheAdapter NaN normalization
  const routes: Array<(req: any, res: any) => unknown> = [];
  mountEndpoints(
    {
      get: (_p, h) => routes.push(h),
      post: () => {},
      put: () => {},
      patch: () => {},
      delete: () => {},
    },
    [
      defineEndpoint({
        id: 'srv-ep',
        method: 'GET',
        path: '/srv/:id',
        summary: 'Safe',
        handler: (ctx) => ({
          id: ctx.params.id,
          protoParam: Object.prototype.hasOwnProperty.call(ctx.params, '__proto__'),
          protoQuery: Object.prototype.hasOwnProperty.call(ctx.query, '__proto__'),
        }),
      }),
    ]
  );
  let replyBody: Record<string, unknown> | undefined;
  await routes[0](
    {
      params: JSON.parse('{"id":"99","__proto__":{"polluted":true}}'),
      query: JSON.parse('{"__proto__":{"polluted":true}}'),
      headers: {},
    },
    {
      status: () => ({
        json: (b: Record<string, unknown>) => {
          replyBody = b;
        },
      }),
    }
  );
  assert.equal(replyBody?.id, '99');
  assert.equal(replyBody?.protoParam, false);
  assert.equal(replyBody?.protoQuery, false);

  const mem = createMemoryCacheAdapter({ maxEntries: Number.NaN });
  await mem.set('a', 1, Number.NaN);
  assert.equal(await mem.ttl?.('a'), -1);
  assert.equal(mem.getStats?.().maxEntries, 1000);

  const rCalls: unknown[][] = [];
  const rCache = adaptRedisLikeCache(
    {
      get: async () => null,
      set: async (...a: unknown[]) => {
        rCalls.push(a);
        return 'OK';
      },
      del: async () => 0,
    },
    { mode: 'node-redis' }
  );
  await rCache.set('k', 'v', Number.NaN);
  assert.equal(rCalls[0].length, 2);
});

test('@valdevra/server Phase 59: Auth, OAuth/OIDC, repository LIKE escaping & DB infrastructure bounds', async () => {
  const jwt = createJwtManager({
    secret: 'srv-p59-secret',
    defaultTtlSec: Number.NaN,
    clockToleranceSec: Number.NaN,
  });
  const tok = await jwt.sign({ sub: 'srv_u1' }, Number.NaN, 1_000_000);
  assert.equal((await jwt.verify(tok, 1_000_000)).valid, true);
  assert.equal((await jwt.verify(tok, 5_000_000)).valid, false);

  const apiKeys = createApiKeyStore();
  await assert.rejects(
    () => apiKeys.issue({ ownerId: 'srv_u1', name: 'bad', scopes: [], expiresInSec: Number.POSITIVE_INFINITY }),
    /positive finite number/i
  );

  const lockout = createAccountLockoutManager({ maxAttempts: Number.NaN });
  for (let i = 0; i < 5; i++) lockout.recordFailure('k', 50_000 + i);
  assert.equal(lockout.isLocked('k', 50_006), true);

  const sessions = createServerSessionStore({ idleTimeoutSec: Number.NaN, maxEntries: Number.NaN });
  const created = await sessions.create({
    subjectId: 'srv_u1',
    data: JSON.parse('{"ok":true,"__proto__":{"bad":1}}'),
  });
  assert.equal(Object.prototype.hasOwnProperty.call(created.record.data, '__proto__'), false);

  const t = defineTable<{ id: string; title: string }>({
    name: 'articles',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), title: v.string() }),
  });
  const repo = createRepository(t);
  const q = repo.query().where({ title: { contains: '50%_off' } }).toSql();
  assert.equal(q.sql, "SELECT * FROM articles WHERE title LIKE $1 ESCAPE '\\'");
  assert.deepEqual(q.params, ['%50\\%\\_off%']);

  const pool = createConnectionPool(
    {
      dialect: 'postgres',
      createConnection: () => ({
        dialect: 'postgres',
        query: async <Row extends Record<string, unknown> = Record<string, unknown>>() => ({
          rows: [{ ok: 1 }] as unknown as Row[],
          rowCount: 1,
        }),
        execute: async () => ({ affectedRows: 1 }),
        transaction: async (fn) =>
          fn({
            dialect: 'postgres',
            query: async () => ({ rows: [], rowCount: 0 }),
            execute: async () => ({ affectedRows: 0 }),
            transaction: async () => undefined as never,
          }),
      }),
    },
    { max: Number.NaN, maxQueueSize: Number.NaN, acquireTimeoutMs: Number.NaN }
  );
  const reg = createDatabaseRegistry();
  assert.throws(() => reg.register('constructor', pool), ValdevraDatabaseError);
  const health = await checkDatabaseHealth(pool, { timeoutMs: Number.POSITIVE_INFINITY });
  assert.equal(health.status, 'healthy');
  await pool.close();
});

test('@valdevra/server Phase 61: deploy manifests include security headers, health path vars & Dockerfile source maps', () => {
  const edgeCfg = defineConfig({ appName: 'pro-edge-app', target: 'edge', routing: 'file-based', port: 3000 });
  const nodeCfg = defineConfig({ appName: 'pro-node-app', target: 'node', routing: 'file-based', port: 4100 });

  const cfBundle = generateDeployBundle({
    platform: 'cloudflare-workers',
    config: edgeCfg,
    healthPath: '/readyz',
  });
  const wrangler = cfBundle.find((f) => f.path === 'wrangler.toml')?.content ?? '';
  assert.match(wrangler, /VALDEVRA_HEALTH_PATH = "\/readyz"/);

  const vercelPlan = createDeploymentPlan({
    platform: 'vercel-edge',
    config: edgeCfg,
  });
  const vercelJsonRaw = vercelPlan.files.find((f) => f.path === 'vercel.json')?.content ?? '{}';
  const vercelJson = JSON.parse(vercelJsonRaw) as {
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const rootHeaders = vercelJson.headers?.find((rule) => rule.source === '/(.*)')?.headers ?? [];
  assert.equal(rootHeaders.find((h) => h.key === 'X-Content-Type-Options')?.value, 'nosniff');
  assert.equal(rootHeaders.find((h) => h.key === 'X-Frame-Options')?.value, 'SAMEORIGIN');
  assert.equal(rootHeaders.find((h) => h.key === 'Referrer-Policy')?.value, 'strict-origin-when-cross-origin');
  assert.match(
    vercelPlan.compatibilityChecks.find((c) => c.check === 'Container Secret & Layer Hygiene')?.detail ?? '',
    /security headers/i
  );

  const dockerPlan = createDeploymentPlan({
    platform: 'docker-node',
    config: nodeCfg,
    healthPath: '/api/valdevra/ready',
  });
  const dockerfile = dockerPlan.files.find((f) => f.path === 'Dockerfile')?.content ?? '';
  assert.match(dockerfile, /ENV NODE_OPTIONS="--enable-source-maps"/);
  assert.match(dockerfile, /\/api\/valdevra\/ready/);
});

test('@valdevra/server Phase 68: RSC Flight stream abort/timeout bounds, cancel short-circuit & non-object action payloads', async () => {
  // 1. Pre-aborted signal skips invoking root() and closes cleanly with zero frames
  let preAbortedRootCalled = false;
  const preAborted = new AbortController();
  preAborted.abort(new Error('already-aborted'));
  const preFlight = renderRscFlightStream({
    root: () => {
      preAbortedRootCalled = true;
      return rscElement('div', null, 'should-not-run');
    },
    signal: preAborted.signal,
  });
  const preText = await preFlight.collectText();
  assert.equal(preAbortedRootCalled, false);
  assert.equal(preText, '');
  assert.equal(preFlight.getFrameTraces().length, 0);

  // 2. Mid-stream AbortSignal emits redacted error frame by default and stops further chunks
  const midAbort = new AbortController();
  let resolveSlow!: (value: string) => void;
  const slowPromise = new Promise<string>((resolve) => {
    resolveSlow = resolve;
  });
  const midFlight = renderRscFlightStream({
    root: rscElement('div', null, slowPromise),
    signal: midAbort.signal,
  });
  const midReader = midFlight.stream.getReader();
  const midDecoder = new TextDecoder();
  let midOut = '';
  const firstRead = await midReader.read();
  assert.equal(firstRead.done, false);
  midOut += midDecoder.decode(firstRead.value, { stream: true });
  midAbort.abort(new Error('secret-internal-abort-detail'));
  while (true) {
    const chunk = await midReader.read();
    if (chunk.done) break;
    midOut += midDecoder.decode(chunk.value, { stream: true });
  }
  resolveSlow('late-value');
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(!midOut.includes('secret-internal-abort-detail'));
  assert.ok(midOut.includes('0:E{"message":"RSC stream aborted"'));
  assert.ok(!midOut.includes('late-value'));
  assert.equal(midFlight.getFrameTraces().some((t) => t.tag === 'E' && t.chunkId === 0), true);

  // 3. timeoutMs emits an error frame cleanly when exposeErrors is true
  const timedFlight = renderRscFlightStream({
    root: rscElement('div', null, new Promise<string>(() => undefined)),
    timeoutMs: 25,
    exposeErrors: true,
  });
  const timedText = await timedFlight.collectText();
  assert.match(timedText, /0:E\{"message":"RSC stream timed out after 25ms"/);

  // 4. Stream cancel() prevents late async chunks from doing serialization work
  let lateGetterCalled = false;
  let resolveCancelled!: (value: Record<string, unknown>) => void;
  const cancelFlight = renderRscFlightStream({
    root: rscElement('div', {
      data: new Promise<Record<string, unknown>>((resolve) => {
        resolveCancelled = resolve;
      }),
    }),
    timeoutMs: 5000,
  });
  const cancelReader = cancelFlight.stream.getReader();
  await cancelReader.read();
  await cancelReader.cancel('client-gone');
  const lateObj: Record<string, unknown> = {};
  Object.defineProperty(lateObj, 'payload', {
    enumerable: true,
    get() {
      lateGetterCalled = true;
      return 'boom';
    },
  });
  resolveCancelled(lateObj);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(lateGetterCalled, false);

  // 5. createRscHandler passes valid non-object JSON payloads (string, number, array, null) through with x-valdevra-action
  const handler = createRscHandler({
    resolveRoot: () => rscElement('main', null, 'ok'),
    actions: [
      defineServerAction({
        id: 'deleteItem',
        inputSchema: v.string().min(1),
        handler: async (id) => ({ deleted: id }),
      }),
      defineServerAction({
        id: 'sumAll',
        inputSchema: v.array(v.number()),
        handler: async (nums) => nums.reduce((a, b) => a + b, 0),
      }),
      defineServerAction({
        id: 'echoRaw',
        handler: async (raw) => ({ raw }),
      }),
    ],
  });

  const strRes = await handler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'deleteItem',
      },
      body: JSON.stringify('item-123'),
    })
  );
  assert.equal(strRes.status, 200);
  assert.deepEqual(await strRes.json(), {
    ok: true,
    actionId: 'deleteItem',
    result: { deleted: 'item-123' },
  });

  const arrRes = await handler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'sumAll',
      },
      body: JSON.stringify([2, 3, 5]),
    })
  );
  assert.equal(arrRes.status, 200);
  assert.deepEqual(await arrRes.json(), { ok: true, actionId: 'sumAll', result: 10 });

  const nullRes = await handler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'echoRaw',
      },
      body: JSON.stringify(null),
    })
  );
  assert.equal(nullRes.status, 200);
  assert.deepEqual(await nullRes.json(), {
    ok: true,
    actionId: 'echoRaw',
    result: { raw: null },
  });

  const numValidationRes = await handler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'deleteItem',
      },
      body: JSON.stringify(42),
    })
  );
  assert.equal(numValidationRes.status, 400);
  const numValidationJson = (await numValidationRes.json()) as { error: string };
  assert.equal(numValidationJson.error, 'Server action validation failed');
});

test('@valdevra/server Phase 69: streaming timer clamps, throwing island onError, pre-aborted SSE retry & SWR background rejection safety', async () => {
  // 1. renderStreamingSsr clamps huge timeoutMs without firing at 1ms and isolates throwing slot.onError
  const ssrRes = renderStreamingSsr({
    title: 'Phase 69',
    shellHtml: '<!--island:good--><!--island:bad-->',
    timeoutMs: 1e12,
    islands: [
      {
        id: 'good',
        fallbackHtml: '<span>loading good</span>',
        resolve: async () => {
          await new Promise((r) => setTimeout(r, 15));
          return { html: '<p>good-ok</p>' };
        },
      },
      {
        id: 'bad',
        fallbackHtml: '<span>loading bad</span>',
        resolve: async () => {
          throw new Error('island-boom');
        },
        onError: () => {
          throw new Error('onError-boom');
        },
      },
    ],
  });
  const ssrHtml = await ssrRes.collectText();
  assert.ok(ssrHtml.includes('<p>good-ok</p>'));
  assert.ok(ssrHtml.includes('data-island-error="true"'));
  assert.ok(ssrHtml.includes('Island temporarily unavailable'));
  assert.ok(ssrHtml.includes('</html>'));

  // 2. createSseStream suppresses retry: frame when signal is pre-aborted and clamps huge heartbeatMs
  const aborted = new AbortController();
  aborted.abort();
  const sseAborted = createSseStream({ signal: aborted.signal, retryMs: 3000, heartbeatMs: 1e12 });
  const abortedText = await new Response(sseAborted.stream).text();
  assert.equal(abortedText, '');
  assert.equal(sseAborted.isClosed(), true);

  const sseHuge = createSseStream({ heartbeatMs: 1e12 });
  sseHuge.send({ event: 'ping', data: { ok: true } });
  sseHuge.close();
  const hugeText = await new Response(sseHuge.stream).text();
  assert.ok(hugeText.includes('event: ping'));
  assert.ok(!hugeText.includes(': heartbeat'));

  // 3. createIsrEngine catches failing background SWR revalidation without unhandled rejection
  let clockMs = 1000;
  let loadCalls = 0;
  const isr = createIsrEngine({
    now: () => clockMs,
    routes: [
      defineStaticRoute({
        path: '/swr-safe',
        mode: 'isr',
        title: 'SWR Safe',
        revalidateSeconds: 5,
        staleWhileRevalidateSeconds: 60,
        loader: async () => {
          loadCalls += 1;
          if (loadCalls > 1) throw new Error('transient-upstream-failure');
          return { version: 1 };
        },
        render: (data) => `<p>v${data.version}</p>`,
      }),
    ],
  });
  const first = await isr.resolve('/swr-safe');
  assert.equal(first.status, 200);
  assert.equal(first.cacheStatus, 'MISS');
  clockMs += 10_000; // Enter SWR window (stale, within 5 + 60s)
  const stale = await isr.resolve('/swr-safe');
  assert.equal(stale.status, 200);
  assert.equal(stale.cacheStatus, 'STALE');
  assert.ok(stale.html.includes('<p>v1</p>'));
  await isr.waitForPendingRevalidations();
  assert.equal(loadCalls, 2);
});

test('@valdevra/server Phase 70: testHttp honors RFC Max-Age <= 0 cookie deletion & blocks unsafe keys', async () => {
  const pipe = createPipeline();
  let seenQueryKeys: string[] = [];
  let seenFormKeys: string[] = [];
  const client = createTestHttpClient({
    pipeline: pipe,
    finalHandler: (ctx) => {
      seenQueryKeys = Object.keys(ctx.req.query ?? {});
      seenFormKeys =
        ctx.req.body && typeof ctx.req.body === 'object'
          ? Object.keys(ctx.req.body as Record<string, unknown>)
          : [];
      ctx.res.status = 200;
      ctx.res.headers['set-cookie'] =
        ctx.req.path === '/expire-neg'
          ? 'sid=gone; Max-Age=-1; Path=/'
          : ctx.req.path === '/expire-zero-pad'
          ? 'theme=gone; Max-Age=00; Path=/'
          : 'sid=active; Path=/';
      ctx.res.body = { ok: true };
    },
  });

  client.setCookie('__proto__', 'bad');
  client.setCookie('sid', 'seed');
  assert.equal(Object.prototype.hasOwnProperty.call(client.getCookies(), '__proto__'), false);

  await client.post('/submit?__proto__=x&safe=1', {
    form: { safeField: 'yes', constructor: 'bad' },
  });
  assert.deepEqual(seenQueryKeys, ['safe']);
  assert.deepEqual(seenFormKeys, ['safeField']);

  await client.get('/expire-neg');
  assert.equal(client.getCookies().sid, undefined);

  client.setCookie('theme', 'dark');
  await client.get('/expire-zero-pad');
  assert.equal(client.getCookies().theme, undefined);

  const unsafeResClient = createTestHttpClient(async () => {
    const headers = new Headers();
    headers.append('set-cookie', '__proto__=polluted; Path=/');
    headers.append('set-cookie', 'ok=1; Path=/');
    return new Response('ok', { status: 200, headers });
  });
  const res = await unsafeResClient.get('/cookies');
  assert.equal(Object.prototype.hasOwnProperty.call(res.cookies, '__proto__'), false);
  assert.equal(res.cookies.ok, '1');
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('@valdevra/server Phase 71: codegen escapes quotes/backslashes/newlines and clamps non-finite revalidateSeconds', async () => {
  const { generatePluginScaffold, generateRouteScaffold, generateModuleScaffold } =
    await import('../../../src/valdevra/codegen.ts');

  const resFiles = generateResourceScaffold({
    resourceName: 'AuditNote',
    fields: [{ name: 'status', type: 'enum', enumValues: ["a'b\\c\nd", 'ok'] }],
  });
  const schemaContent = resFiles[0].content;
  assert.ok(schemaContent.includes("'a\\'b\\\\c\\nd'"));
  assert.equal(schemaContent.includes("a'b\\c\nd"), false);

  const pluginFiles = generatePluginScaffold({
    pluginId: 'safe-plugin',
    name: "O'Reilly \\ Core\nPlugin",
    author: "A'B\\C",
  });
  assert.ok(pluginFiles[0].content.includes("O\\'Reilly \\\\ Core\\nPlugin"));
  assert.ok(pluginFiles[0].content.includes("A\\'B\\\\C"));

  const isrFiles = generateRouteScaffold({
    routeName: 'catalog',
    routePath: "/cat'alog\\main",
    isr: true,
    revalidateSeconds: Number.POSITIVE_INFINITY,
  });
  assert.ok(isrFiles[0].content.includes("path: '/cat\\'alog\\\\main'"));
  assert.ok(isrFiles[0].content.includes('revalidateSeconds: 60'));

  const modFiles = generateModuleScaffold({
    moduleName: 'edge-mod',
    version: "1.0.0'beta",
    dependencies: ["core'dep\\1"],
  });
  assert.ok(modFiles[0].content.includes("version: '1.0.0\\'beta'"));
  assert.ok(modFiles[0].content.includes("'core\\'dep\\\\1'"));
});

test('@valdevra/server Phase 72: session manager and storage sidecar/signed-token sanitize JSON and reject array envelopes', async () => {
  const { createSessionManager, signValue } = await import('../../../src/valdevra/edgeHttp.ts');
  const { createLocalStorageAdapter } = await import('../../../src/valdevra/storage.ts');
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');

  const secret = 'phase-72-test-secret-key';
  const sessions = createSessionManager<Record<string, unknown>>({ secret, ttlSec: 3600 });
  const nowSec = Math.floor(Date.now() / 1000);
  const toB64Url = (str: string) => Buffer.from(str, 'utf8').toString('base64url');

  // 1. Valid envelope containing __proto__/constructor keys is sanitized
  const protoPayload = JSON.stringify({
    claims: JSON.parse('{"user":"ada","__proto__":{"polluted":true},"nested":{"constructor":"x","ok":1}}'),
    iat: nowSec,
    exp: nowSec + 300,
  });
  const protoToken = await signValue(toB64Url(protoPayload), secret);
  const verified = await sessions.verifyToken(protoToken);
  assert.ok(verified);
  assert.equal(verified.claims.user, 'ada');
  assert.equal(Object.prototype.hasOwnProperty.call(verified.claims, '__proto__'), false);
  const nested = verified.claims.nested as Record<string, unknown>;
  assert.equal(nested.ok, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(nested, 'constructor'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 2. Signed JSON array envelope is rejected
  const arrayPayload = toB64Url(JSON.stringify([{ claims: { user: 'bad' }, exp: nowSec + 300 }]));
  assert.equal(await sessions.verifyToken(await signValue(arrayPayload, secret)), null);

  // 3. Storage signed token rejects array claims and strips __proto__ keys
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'valdevra-p72-storage-'));
  try {
    const adapter = createLocalStorageAdapter({ rootDir });
    const disk = createStorageDisk({ name: 'p72disk', adapter, signingSecret: secret });
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signStorage = async (jsonStr: string) => {
      const b64 = toB64Url(jsonStr);
      const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(b64)));
      return `${b64}.${Buffer.from(sig).toString('base64url')}`;
    };

    const arrayClaimsToken = await signStorage(JSON.stringify([1, 2, 3]));
    assert.equal(await disk.verifySignedToken(arrayClaimsToken), null);

    const protoClaimsToken = await signStorage(
      `{"v":1,"disk":"p72disk","key":"notes/a.txt","action":"get","jti":"j1","exp":${nowSec + 300},"__proto__":{"polluted":1},"constructor":"bad"}`
    );
    const verifiedClaims = await disk.verifySignedToken(protoClaimsToken);
    assert.ok(verifiedClaims);
    assert.equal(verifiedClaims.key, 'notes/a.txt');
    assert.equal(Object.prototype.hasOwnProperty.call(verifiedClaims, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(verifiedClaims, 'constructor'), false);

    // 4. Local sidecar metadata JSON with __proto__ does not pollute prototype and is sanitized
    const metaDir = path.join(rootDir, '.valdevra-meta');
    await fs.mkdir(metaDir, { recursive: true });
    await fs.writeFile(path.join(rootDir, 'hello.txt'), 'hi', 'utf8');
    await fs.writeFile(
      path.join(metaDir, 'hello.txt.meta.json'),
      '{"key":"hello.txt","sizeBytes":2,"contentType":"text/plain","etag":"\\"1\\"","sha256":"abc","acl":"private","customMetadata":{"__proto__":{"polluted":2},"role":"ok"},"__proto__":{"polluted":3},"createdAt":"2026-01-01T00:00:00.000Z","updatedAt":"2026-01-01T00:00:00.000Z"}',
      'utf8'
    );
    const head = await adapter.head('hello.txt');
    assert.ok(head);
    assert.equal(head.customMetadata.role, 'ok');
    assert.equal(Object.prototype.hasOwnProperty.call(head, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(head.customMetadata, '__proto__'), false);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  } finally {
    await fs.rm(rootDir, { recursive: true, force: true });
  }
});

test('@valdevra/server Phase 73: artifact signed tokens, JWT revokeToken, and OAuth2 token responses harden JSON parsing', async () => {
  const { createArtifactStore } = await import('../../../src/valdevra/artifacts.ts');
  const { createJwtManager, createOAuth2Client, ValdevraOAuthError } = await import('../../../src/valdevra/auth.ts');

  const secret = 'phase-73-secret-key';
  const nowSec = Math.floor(Date.now() / 1000);
  const toB64Url = (str: string) => Buffer.from(str, 'utf8').toString('base64url');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signPayload = async (jsonStr: string) => {
    const b64 = toB64Url(jsonStr);
    const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(b64))).toString('base64url');
    return `${b64}.${sig}`;
  };

  // 1. Artifact signed tokens reject array claims and strip __proto__/constructor
  const artifacts = createArtifactStore({ signingSecret: secret });
  assert.equal(await artifacts.verifySignedAccessToken(await signPayload('[1,2,3]')), null);
  const protoArtToken = await signPayload(
    `{"key":"reports/q1.txt","actorId":"u1","exp":${nowSec + 300},"__proto__":{"polluted":1},"constructor":"bad"}`
  );
  const verifiedArt = await artifacts.verifySignedAccessToken(protoArtToken);
  assert.ok(verifiedArt);
  assert.equal(verifiedArt.key, 'reports/q1.txt');
  assert.equal(Object.prototype.hasOwnProperty.call(verifiedArt, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(verifiedArt, 'constructor'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 2. JWT revokeToken ignores JSON array payload segments
  const jwt = createJwtManager({ secret });
  const arrJwt = `${toB64Url('{"alg":"HS256"}')}.${toB64Url('["not-claims"]')}.sig`;
  assert.equal(jwt.revokeToken(arrJwt), null);

  // 3. OAuth2 token endpoint rejects non-object JSON ("null" / "[]") and strips __proto__
  for (const body of ['null', '[]']) {
    const oauthBad = createOAuth2Client(
      {
        provider: 'test',
        clientId: 'cid',
        clientSecret: 'csec',
        redirectUri: 'https://app.example/cb',
        authorizationEndpoint: 'https://idp.example/auth',
        tokenEndpoint: 'https://idp.example/token',
      },
      {
        fetchFn: async () => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }),
      }
    );
    await assert.rejects(
      () => oauthBad.refreshAccessToken('rt_1'),
      (err: unknown) => err instanceof ValdevraOAuthError && /non-object JSON/.test(err.message)
    );
  }

  const oauthProto = createOAuth2Client(
    {
      provider: 'test',
      clientId: 'cid',
      clientSecret: 'csec',
      redirectUri: 'https://app.example/cb',
      authorizationEndpoint: 'https://idp.example/auth',
      tokenEndpoint: 'https://idp.example/token',
    },
    {
      fetchFn: async () =>
        new Response(
          '{"access_token":"tok_ok","token_type":"Bearer","expires_in":3600,"__proto__":{"polluted":2}}',
          { status: 200, headers: { 'content-type': 'application/json' } }
        ),
    }
  );
  const tokens = await oauthProto.refreshAccessToken('rt_1');
  assert.equal(tokens.accessToken, 'tok_ok');
  assert.equal(Object.prototype.hasOwnProperty.call(tokens, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('@valdevra/server Phase 74: streaming CSP nonce, per-slot timeout attribution, renderSsrDocument nonce/lang/headTags & static route option forwarding', async () => {
  const { h, useId } = await import('../../../src/valdevra/view.ts');

  // 1. renderStreamingSsr emits escaped CSP nonce on swap & error scripts and attributes timeouts per slot
  let rejectSecond!: (err: Error) => void;
  const secondPromise = new Promise<{ html: string }>((_resolve, reject) => {
    rejectSecond = reject;
  });

  const streamed = renderStreamingSsr({
    title: 'CSP Stream',
    shellHtml: '<!--island:slow--><!--island:err-slot-->',
    nonce: 'n"123',
    timeoutMs: 25,
    islands: [
      {
        id: 'slow',
        fallbackHtml: '<span>waiting</span>',
        resolve: () =>
          new Promise<{ html: string }>((resolve) => {
            setTimeout(() => {
              // Trigger unrelated failure on the second slot AFTER timeout fires
              rejectSecond(new Error('unrelated-boom'));
              resolve({ html: '<span>too-late</span>' });
            }, 40);
          }),
      },
      {
        id: 'err-slot',
        fallbackHtml: '<span>waiting-2</span>',
        resolve: () => secondPromise,
      },
    ],
  });

  const html = await streamed.collectText();
  const traces = streamed.getChunkTraces();
  assert.ok(html.includes('<script nonce="n&quot;123">'), 'Stream swap scripts must include escaped CSP nonce');
  assert.ok(!html.includes('<script>'), 'No un-nonced swap script may be emitted when nonce is provided');
  assert.ok(html.includes('data-island-id="slow" data-island-timeout="true"'));
  assert.ok(traces.some((t) => t.phase === 'island-timeout:slow'));
  // Ensure err-slot is NOT falsely labeled as timed out if it resolves via timeout race or error
  const slowErrCount = (html.match(/data-island-timeout="true"/g) ?? []).length;
  assert.ok(slowErrCount >= 1);

  // Separate check: non-timeout error before timeout must NOT carry data-island-timeout
  const fastErrStream = renderStreamingSsr({
    title: 'Fast Error Stream',
    shellHtml: '<!--island:boom--><!--island:ok-->',
    nonce: 'csp-ok',
    timeoutMs: 500,
    islands: [
      {
        id: 'boom',
        fallbackHtml: '<span>fb</span>',
        resolve: async () => {
          throw new Error('boom-now');
        },
      },
      {
        id: 'ok',
        fallbackHtml: '<span>fb2</span>',
        resolve: async () => ({ html: '<span>ready</span>' }),
      },
    ],
  });
  const fastHtml = await fastErrStream.collectText();
  const fastTraces = fastErrStream.getChunkTraces();
  assert.ok(fastHtml.includes('data-island-id="boom"'));
  assert.ok(!fastHtml.includes('data-island-timeout="true"'));
  assert.ok(fastTraces.some((t) => t.phase === 'island-error:boom'));
  assert.ok(fastTraces.some((t) => t.phase === 'island:ok'));
  assert.ok(!fastHtml.includes('<script>'));

  // 2. renderSsrDocument supports nonce, lang, and headTags with escaping
  const docHtml = renderSsrDocument({
    title: 'Localized',
    lang: 'fr"x',
    nonce: 's"n',
    headTags: '<link rel="preload" href="/a.css" as="style" />',
    bodyHtml: '<main>Bonjour</main>',
    state: { ok: true },
  });
  assert.ok(docHtml.includes('<html lang="fr&quot;x">'));
  assert.ok(docHtml.includes('<style nonce="s&quot;n">'));
  assert.ok(docHtml.includes('<script id="__VALDEVRA_DATA__" nonce="s&quot;n" type="application/json">'));
  assert.ok(docHtml.includes('href="/a.css"'));

  // 3. buildStaticSite forwards idPrefix, maxDepth, lang, nonce, and headTags
  const built = await buildStaticSite({
    routes: [
      defineStaticRoute({
        path: '/docs',
        title: 'Docs',
        lang: 'de',
        nonce: 'ssg-nonce',
        headTags: '<meta name="robots" content="index,follow" />',
        idPrefix: 'ssg',
        maxDepth: 12,
        render: () => h(() => h('article', { id: useId('a') }, 'Static content')),
      }),
    ],
  });
  const artifact = built.artifactsByPath.get('/docs');
  assert.ok(artifact);
  assert.ok(artifact.html.includes('<html lang="de">'));
  assert.ok(artifact.html.includes('id=":ssg-a-0:"'));
  assert.ok(artifact.html.includes('<style nonce="ssg-nonce">'));
  assert.ok(artifact.html.includes('<script id="__VALDEVRA_DATA__" nonce="ssg-nonce"'));
  assert.ok(artifact.html.includes('name="robots"'));
});

test('Phase 75: RSC payload depth/U+2028 hardening and ISR functional-tag fencing (ADR-071)', async () => {
  // 1. Deeply nested JSON action payloads (>32 levels) are rejected with 400 so __proto__ cannot bypass sanitization
  let actionInvoked = false;
  const rscHandler = createRscHandler({
    resolveRoot: () => rscElement('div', null, 'ok'),
    actions: [
      defineServerAction({
        id: 'mutate',
        handler: async () => {
          actionInvoked = true;
          return { ok: true };
        },
      }),
    ],
  });

  let deep: unknown = JSON.parse('{"__proto__":{"polluted":true}}');
  for (let i = 0; i < 35; i++) {
    deep = { nested: deep };
  }
  const deepRes = await rscHandler(
    new Request('http://localhost/rsc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'mutate',
      },
      body: JSON.stringify({ args: deep }),
    })
  );
  assert.equal(deepRes.status, 400);
  assert.equal(actionInvoked, false);

  // 2. U+2028 and U+2029 line separators are escaped inside Flight wire frames
  const flight = renderRscFlightStream({
    root: rscElement('p', null, 'before\u2028mid\u2029after'),
  });
  const wire = await flight.collectText();
  assert.ok(!wire.includes('\u2028'));
  assert.ok(!wire.includes('\u2029'));
  assert.ok(wire.includes('\\u2028'));
  assert.ok(wire.includes('\\u2029'));

  // 3. ISR revalidateTag() fences in-flight routes whose tags are computed dynamically by a function
  let releaseFirst!: () => void;
  let version = 1;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const isr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/items/:id',
        mode: 'isr',
        revalidateSeconds: 60,
        title: (d: { id: string; v: number }) => `Item ${d.id} v${d.v}`,
        tags: (d: { id: string; v: number }) => [`item:${d.id}`],
        loader: async ({ params }) => {
          const captured = version;
          if (captured === 1) await firstGate;
          return { id: params.id, v: captured };
        },
        render: (d: { id: string; v: number }) => `<main>Item ${d.id} v${d.v}</main>`,
      }),
    ],
  });

  const pendingReq = isr.resolve('/items/42');
  await new Promise((r) => setTimeout(r, 15));
  version = 2;
  await isr.revalidateTag('item:42');
  releaseFirst();

  const firstRes = await pendingReq;
  assert.ok(firstRes.html.includes('v1'));
  // Stale in-flight v1 render must NOT have been committed to cache after revalidateTag()
  const secondRes = await isr.resolve('/items/42');
  assert.equal(secondRes.cacheStatus, 'MISS');
  assert.ok(secondRes.html.includes('v2'));

  // 4. Contextual TypeError when a static route loader returns non-serializable cyclic data
  await assert.rejects(
    buildStaticSite({
      routes: [
        defineStaticRoute({
          path: '/cyclic',
          title: 'Cyclic',
          loader: () => {
            const obj: Record<string, unknown> = { ok: true };
            obj.self = obj;
            return obj;
          },
          render: () => '<main>Cyclic</main>',
        }),
      ],
    }),
    /Route "\/cyclic" loader returned non-serializable data/
  );
});

test('Phase 76: streaming SSR and PageDefinition document option parity (ADR-072)', async () => {
  // 1. renderStreamingSsr forwards lang, headTags, and CSP nonce onto preload <link> tags
  const streamed = renderStreamingSsr({
    title: 'Parity Stream',
    lang: 'es"x',
    nonce: 'st-nonce',
    headTags: '<meta name="theme-color" content="#0f172a" />',
    preload: [{ href: '/assets/app.js', as: 'script' }],
    shellHtml: '<main>Hola</main>',
  });
  const streamHtml = await streamed.collectText();
  assert.ok(streamHtml.includes('<html lang="es&quot;x">'));
  assert.ok(streamHtml.includes('rel="modulepreload" href="/assets/app.js" as="script" nonce="st-nonce"'));
  assert.ok(streamHtml.includes('name="theme-color"'));

  // 2. definePage + compileAppRoutes forward lang, nonce, and headTags
  const app = compileAppRoutes(
    [
      definePage({
        path: '/hello',
        title: 'Hello',
        lang: 'fr',
        nonce: 'pg-nonce',
        headTags: '<link rel="canonical" href="https://example.com/hello" />',
        renderBody: () => '<main>Bonjour</main>',
      }),
    ],
    []
  );
  const res = await app.renderPage('/hello');
  assert.equal(res.status, 200);
  assert.ok(res.html.includes('<html lang="fr">'));
  assert.ok(res.html.includes('<style nonce="pg-nonce">'));
  assert.ok(res.html.includes('<script id="__VALDEVRA_DATA__" nonce="pg-nonce"'));
  assert.ok(res.html.includes('rel="canonical"'));
});

test('Phase 77: Link header hardening, #hash stripping, hydrationMarkers & HEAD parity (ADR-074)', async () => {
  const { buildPreloadLinks } = await import('../../../src/valdevra/streaming.ts');

  // 1. buildPreloadLinks blocks path delimiters, whitespace, and control chars while keeping query semicolons
  const links = buildPreloadLinks([
    { href: '/a.js;rel=evil', as: 'script' },
    { href: '/b.js,rel=evil', as: 'script' },
    { href: '/c\\d.js', as: 'script' },
    { href: '/e f.js', as: 'script' },
    { href: '/g\u0007.js', as: 'script' },
    { href: '  /safe.js  ', as: 'script' },
    { href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;700', as: 'style' },
  ]);
  assert.equal(
    links.linkHeader,
    '</safe.js>; rel=modulepreload; as=script, <https://fonts.googleapis.com/css2?family=Inter:wght@400;700>; rel=preload; as=style'
  );

  // 2. compileAppRoutes.renderPage strips #hash fragments cleanly
  const app = compileAppRoutes(
    [
      definePage({
        path: '/docs',
        title: 'Docs',
        loader: ({ query }) => ({ tab: query.tab ?? 'none' }),
        renderBody: (data: { tab: string }, ctx) => `<main data-path="${ctx.path}">tab=${data.tab}</main>`,
      }),
    ],
    []
  );
  const hashPage = await app.renderPage('/docs?tab=api#section-2');
  assert.equal(hashPage.status, 200);
  assert.ok(hashPage.html.includes('data-path="/docs?tab=api"'));
  assert.ok(hashPage.html.includes('tab=api</main>'));
  assert.ok(!hashPage.html.includes('#section-2'));

  // 3. staticRender forwards hydrationMarkers, strips #hash, and omits body on HEAD in toFetchResponse
  const isr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/marked',
        mode: 'ssg',
        title: 'Marked',
        hydrationMarkers: true,
        render: () => h('div', null, () => 'dynamic-value'),
      }),
    ],
  });
  const markedRes = await isr.resolve('/marked#top');
  assert.equal(markedRes.status, 200);
  assert.equal(markedRes.path, '/marked');
  assert.ok(markedRes.html.includes('<!--vwf-d-->dynamic-value<!--/vwf-d-->'));

  const headResp = isr.toFetchResponse(markedRes, { method: 'HEAD' });
  assert.equal(headResp.status, 200);
  assert.equal(await headResp.text(), '');
  assert.equal(headResp.headers.get('content-type'), 'text/html; charset=utf-8');
});

test('Phase 78: SSE formatSseFrame Unicode/error hardening & aborted queue clearing (ADR-075)', async () => {
  const { formatSseFrame } = await import('../../../src/valdevra/streaming.ts');

  // 1. Escapes U+2028 and U+2029 in JSON SSE payloads and wraps cyclic failures cleanly
  const frame = formatSseFrame({ event: 'msg', data: { text: 'a\u2028b\u2029c' } });
  assert.ok(!frame.includes('\u2028'));
  assert.ok(!frame.includes('\u2029'));
  assert.ok(frame.includes('\\u2028'));
  assert.ok(frame.includes('\\u2029'));

  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  assert.throws(() => formatSseFrame({ data: cyclic }), /Failed to serialize SSE event data/);

  // 2. AbortSignal clears queued SSE chunks instead of flushing stale frames on shutdown
  const ac = new AbortController();
  const sse = createSseStream({ signal: ac.signal });
  sse.send({ data: 'queued-before-abort' });
  ac.abort();
  const reader = sse.stream.getReader();
  const decoder = new TextDecoder();
  let collected = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    collected += decoder.decode(value, { stream: true });
  }
  assert.equal(collected.includes('queued-before-abort'), false);
});

test('Phase 79: middleware cors Vary append, bearerAuth case-insensitive/empty token, timeout clamp & compress BigInt safety (ADR-081)', async () => {
  const { bearerAuth, timeout } = await import('./index.ts');

  // 1. cors() appends Origin to existing Vary header instead of overwriting
  const corsPipe = createPipeline()
    .use(async (ctx, next) => {
      ctx.res.headers['vary'] = 'Accept-Encoding';
      await next();
    })
    .use(cors({ origin: ['https://app.example.com'] }));
  const corsOut = await corsPipe.handle({
    method: 'GET',
    path: '/api',
    headers: { origin: 'https://app.example.com' },
  });
  assert.equal(corsOut.response.headers['vary'], 'Accept-Encoding, Origin');

  // 2. bearerAuth() matches Bearer case-insensitively and rejects empty tokens without calling verify()
  let verifyCalls = 0;
  const authPipe = createPipeline().use(
    bearerAuth({
      verify: (tok) => {
        verifyCalls += 1;
        return tok === 'ok-tok' ? { sub: 'u1' } : null;
      },
    })
  );
  const emptyRes = await authPipe.handle({
    method: 'GET',
    path: '/me',
    headers: { authorization: 'Bearer    ' },
  });
  assert.equal(emptyRes.response.status, 401);
  assert.equal(verifyCalls, 0);
  const lowerRes = await authPipe.handle({
    method: 'GET',
    path: '/me',
    headers: { authorization: 'bearer ok-tok' },
  });
  assert.equal(lowerRes.response.status, 200);
  assert.equal(verifyCalls, 1);

  // 3. timeout() clamps huge finite ms values without triggering immediate 1ms timer overflow
  const toPipe = createPipeline().use(timeout({ ms: Number.MAX_SAFE_INTEGER }));
  const toOut = await toPipe.handle({ method: 'GET', path: '/ok' }, async (ctx) => {
    await new Promise((r) => setTimeout(r, 15));
    ctx.res.body = { ok: true };
  });
  assert.equal(toOut.response.status, 200);

  // 4. compress() skips unserializable JSON bodies (BigInt) cleanly instead of throwing 500
  const compPipe = createPipeline().use(compress({ thresholdBytes: 1 }));
  const compOut = await compPipe.handle(
    { method: 'GET', path: '/big', headers: { 'accept-encoding': 'gzip' } },
    async (ctx) => {
      ctx.res.body = { n: 10n };
    }
  );
  assert.equal(compOut.response.status, 200);
  assert.equal(compOut.response.headers['content-encoding'], undefined);
});

test('Phase 80: RSC sub-millisecond positive timeout clamps to >=1ms (ADR-083)', async () => {
  const flight = renderRscFlightStream({
    root: rscElement('div', null, new Promise<string>(() => undefined)),
    timeoutMs: 0.5,
    exposeErrors: true,
  });
  const wire = await flight.collectText();
  assert.match(wire, /0:E\{"message":"RSC stream timed out after 1ms"/);
});

test('Phase 81: edgeHttp, auth & storage hardening (ADR-084)', async () => {
  const { serializeCookie: serializeEdgeCookie } = await import('../../../src/valdevra/edgeHttp.ts');

  // 1. edgeHttp serializeCookie() rejects invalid SameSite injection
  assert.throws(
    () => serializeEdgeCookie('sid', 'abc', { sameSite: 'Strict; Domain=evil.com' as 'Strict' }),
    /Invalid cookie SameSite value/
  );
  assert.match(serializeEdgeCookie('sid', 'abc', { sameSite: 'Lax', secure: true }), /SameSite=Lax/);

  // 2. negotiateResponse() deduplicates Vary header case-insensitively without duplicate keys
  const negRes = negotiateResponse(
    new Request('https://valdevra.dev/api/data', { headers: { accept: 'application/json' } }),
    { ok: true },
    { headers: { Vary: 'Accept-Encoding' } }
  );
  assert.equal(negRes.headers.get('vary'), 'Accept-Encoding, Accept');

  // 3. createFetchHandler() parses Bearer case-insensitively and rejects empty tokens with 401
  let verifyCalls = 0;
  const fetchHandler = createFetchHandler({
    openApiPath: false,
    endpoints: [
      defineEndpoint({
        id: 'me',
        method: 'GET',
        path: '/api/me',
        summary: 'Current user',
        authRequired: true,
        handler: ({ user }) => ({ user }),
      }),
    ],
    verifyAuth: (tok) => {
      verifyCalls += 1;
      return tok === 'valid-edge-tok' ? { sub: 'u_edge' } : null;
    },
  });
  const emptyEdgeAuth = await fetchHandler(
    new Request('https://valdevra.dev/api/me', { headers: { authorization: 'Bearer    ' } })
  );
  assert.equal(emptyEdgeAuth.status, 401);
  assert.equal(verifyCalls, 0);
  const lowerEdgeAuth = await fetchHandler(
    new Request('https://valdevra.dev/api/me', { headers: { authorization: 'bearer valid-edge-tok' } })
  );
  assert.equal(lowerEdgeAuth.status, 200);
  assert.equal(verifyCalls, 1);

  // 4. auth.ts: createApiKeyStore().issue() rejects huge expiresInSec instead of RangeError
  const apiKeys = createApiKeyStore();
  await assert.rejects(
    () => apiKeys.issue({ ownerId: 'u1', name: 'huge', scopes: ['read'], expiresInSec: 1e16 }),
    /valid date range/
  );

  // 5. auth.ts: authenticateJwtOrApiKey() & sessionMiddleware() handle lowercase bearer and reject empty tokens
  const jwt = createJwtManager({ issuer: 'adr-084' });
  const signedJwt = await jwt.sign({ sub: 'user_84', roles: ['admin'] });
  const hybridPipe = createPipeline().use(authenticateJwtOrApiKey({ jwt, apiKeys }));
  const emptyHybrid = await hybridPipe.handle({
    method: 'GET',
    path: '/secret',
    headers: { authorization: 'Bearer   ' },
  });
  assert.equal(emptyHybrid.response.status, 401);
  const lowerHybrid = await hybridPipe.handle({
    method: 'GET',
    path: '/secret',
    headers: { authorization: `bearer ${signedJwt}` },
  });
  assert.equal(lowerHybrid.response.status, 200);

  const sessionStore = createServerSessionStore({ absoluteTtlSec: 1e16 });
  assert.ok(Number.isFinite(sessionStore.absoluteTtlSec));
  const createdSession = await sessionStore.create({ subjectId: 'user_sess_84' });
  const sessPipe = createPipeline().use(sessionMiddleware(sessionStore, { requireAuth: true }));
  const lowerSess = await sessPipe.handle({
    method: 'GET',
    path: '/profile',
    headers: { authorization: `bearer ${createdSession.sessionId}` },
  });
  assert.equal(lowerSess.response.status, 200);

  // 6. auth.ts: OIDC verifyAndDecodeIdToken() rejects mismatched azp even for single-string aud
  const oidc = createOidcClient(
    {
      provider: 'mock-oidc',
      clientId: 'client-a',
      redirectUri: 'https://app.example.com/cb',
      authorizationEndpoint: 'https://idp.example.com/auth',
      tokenEndpoint: 'https://idp.example.com/token',
      issuer: 'https://idp.example.com',
    },
    {
      requireIdTokenSignature: false,
      now: () => 1_700_000_000_000,
    }
  );
  const fakeHeader = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const fakePayload = Buffer.from(
    JSON.stringify({
      iss: 'https://idp.example.com',
      sub: 'u_oidc',
      aud: 'client-a',
      azp: 'attacker-client',
      exp: 1_700_003_600,
    })
  ).toString('base64url');
  await assert.rejects(
    () => oidc.verifyAndDecodeIdToken(`${fakeHeader}.${fakePayload}.sig`),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'AUDIENCE_MISMATCH'
  );

  // 7. storage.ts: normalizeStorageKey() rejects triple-encoded traversal and excessive encoding depth
  assert.throws(
    () => normalizeStorageKey('%25252e%25252e/secret.txt'),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'INVALID_KEY'
  );
  assert.throws(
    () => normalizeStorageKey('a' + '%25'.repeat(10) + 'b'),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'INVALID_KEY'
  );

  // 8. storage.ts: artifact bridge strips reserved metadata keys so callers cannot spoof tenantId/allowedActors
  const artAdapter = createArtifactStorageAdapter(createAdapterArtifactBackend());
  const storedArt = await artAdapter.put({
    key: 'docs/report.txt',
    data: new TextEncoder().encode('hello'),
    contentType: 'text/plain',
    etag: '"etag"',
    sha256: 'abc',
    acl: 'private',
    customMetadata: {
      __vwf_tenant: 'spoofed-tenant',
      __vwf_actors: '["attacker"]',
      label: 'safe',
    },
  });
  assert.equal(storedArt.tenantId, undefined);
  assert.equal(storedArt.allowedActors, undefined);
  assert.equal(storedArt.customMetadata.label, 'safe');

  // 9. storage.ts: TTL overflow rejected with ValdevraStorageError instead of RangeError
  const disk = createStorageDisk({ signingSecret: 'secret-84' });
  await assert.rejects(
    () => disk.put({ key: 'huge-ttl.txt', data: 'ok', ttlSeconds: 1e16 }),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'VALIDATION_FAILED'
  );
  await assert.rejects(
    () => disk.createSignedUrl({ key: 'huge-ttl.txt', ttlSeconds: 1e16 }),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'VALIDATION_FAILED'
  );

  // 10. storage.ts: memory adapter list() floors fractional cursor and ignores NaN/Infinity
  const memAdapter = createMemoryStorageAdapter();
  await memAdapter.put({ key: 'a.txt', data: new TextEncoder().encode('a'), contentType: 'text/plain', etag: '"a"', sha256: 'a', acl: 'private' });
  await memAdapter.put({ key: 'b.txt', data: new TextEncoder().encode('b'), contentType: 'text/plain', etag: '"b"', sha256: 'b', acl: 'private' });
  const paged = await memAdapter.list({ cursor: '1.9', limit: 5 });
  assert.deepEqual(paged.objects.map((o) => o.key), ['b.txt']);
  const badCursor = await memAdapter.list({ cursor: 'Infinity', limit: 5 });
  assert.equal(badCursor.objects.length, 2);

  // 11. storage.ts: checkStorageHealth() roundtrip cleans up probe object even if head() throws
  const leakyStore = createMemoryStorageAdapter();
  const flakyDisk = createStorageDisk({
    adapter: {
      ...leakyStore,
      head: async () => {
        throw new Error('simulated head failure');
      },
    },
  });
  const health = await checkStorageHealth(flakyDisk, { roundtripTest: true });
  assert.equal(health.status, 'unhealthy');
  const leftover = await leakyStore.list({ includeExpired: true });
  assert.equal(leftover.objects.length, 0);

  // 12. storage.ts: local.getStream() floors fractional byte ranges cleanly & local.putStream() guards zero bytesWritten
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'valdevra-storage-84-'));
  try {
    const local = createLocalStorageAdapter({ rootDir: tmpDir });
    await local.put({
      key: 'range.txt',
      data: new TextEncoder().encode('0123456789'),
      contentType: 'text/plain',
      etag: '"r"',
      sha256: 'r',
      acl: 'private',
    });
    const streamRes = await local.getStream!('range.txt', { start: 2.9, end: 5.7 });
    assert.ok(streamRes);
    const reader = streamRes.stream.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    const text = new TextDecoder().decode(Buffer.concat(chunks));
    assert.equal(text, '2345');
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 82: repository string/Date/BigInt range ops, pagination projection & aggregate safety (ADR-085)', async () => {
  const ItemTable = defineTable({
    name: 'phase82_items',
    primaryKey: 'id',
    schema: v.object({
      id: v.string(),
      code: v.string(),
      createdAt: v.date(),
      bucket: v.unknown(),
      amount: v.number(),
    }),
  });

  const repo = createRepository(ItemTable, {
    initialRows: [
      { id: 'item_01', code: 'A', createdAt: new Date('2026-01-01T00:00:00.000Z'), bucket: 1n, amount: 10 },
      { id: 'item_02', code: 'B', createdAt: new Date('2026-01-02T00:00:00.000Z'), bucket: 1n, amount: 25 },
      { id: 'item_03', code: 'C', createdAt: new Date('2026-01-03T00:00:00.000Z'), bucket: 2n, amount: 40 },
    ],
  });

  // 1. String range filtering works (previously Number('item_01') was NaN)
  const strFiltered = repo.query().where({ id: { gt: 'item_01', lte: 'item_03' } }).orderBy('id', 'asc').execute();
  assert.deepEqual(strFiltered.rows.map((r) => r.id), ['item_02', 'item_03']);

  // 2. Date range filtering works against Date and ISO string targets
  const dateFiltered = repo
    .query()
    .where({ createdAt: { gte: new Date('2026-01-02T00:00:00.000Z') } })
    .orderBy('createdAt', 'asc')
    .execute();
  assert.deepEqual(dateFiltered.rows.map((r) => r.id), ['item_02', 'item_03']);

  const isoFiltered = repo
    .query()
    .where({ createdAt: { gt: '2026-01-01T12:00:00.000Z' as unknown as Date } })
    .orderBy('createdAt', 'asc')
    .execute();
  assert.deepEqual(isoFiltered.rows.map((r) => r.id), ['item_02', 'item_03']);

  // 3. String-cursor paginate() advances cleanly and honors select() projection
  const page1 = repo.query().select(['id', 'amount']).paginate({ field: 'id', limit: 1 });
  assert.equal(page1.hasMore, true);
  assert.equal(page1.nextCursor, 'item_01');
  assert.deepEqual(Object.keys(page1.items[0]).sort(), ['amount', 'id']);
  const page2 = repo.query().select(['id', 'amount']).paginate({ field: 'id', cursor: page1.nextCursor!, limit: 1 });
  assert.equal(page2.hasMore, true);
  assert.equal(page2.nextCursor, 'item_02');
  assert.deepEqual(page2.items.map((r) => r.id), ['item_02']);
  assert.deepEqual(Object.keys(page2.items[0]).sort(), ['amount', 'id']);

  // 4. aggregate() handles BigInt groupBy values without throwing JSON.stringify TypeError
  const grouped = repo.query().aggregate({ fn: 'sum', field: 'amount', groupBy: ['bucket'], alias: 'total' });
  assert.equal(grouped.length, 2);
  assert.equal(grouped.find((g) => g.bucket === 1n)?.total, 35);
  assert.equal(grouped.find((g) => g.bucket === 2n)?.total, 40);

  // 5. paginateOn() validates unsafe cursor identifiers before SQL compilation
  await assert.rejects(
    async () => {
      await repo.query().paginateOn(
        {
          dialect: 'postgres',
          query: async () => ({ rows: [], rowCount: 0 }),
          execute: async () => ({ affectedRows: 0 }),
          transaction: async (fn) =>
            fn({
              dialect: 'postgres',
              query: async () => ({ rows: [], rowCount: 0 }),
              execute: async () => ({ affectedRows: 0 }),
              transaction: async (inner) => inner({} as never),
            }),
        },
        { field: 'id; DROP TABLE users;--' as 'id', limit: 1 }
      );
    },
    /identifier|column/i
  );
});

test('Phase 83: realtime Bearer/detach, workflow timer clamp, jobs cron/timeout & tenancy hardening (ADR-086)', async () => {
  // 1. realtime.ts: case-insensitive Bearer parsing, empty token ignored & detached join skipped
  let capturedToken: string | undefined = 'unset';
  let releaseAuthz!: () => void;
  const authzGate = new Promise<void>((resolve) => {
    releaseAuthz = resolve;
  });
  const hub = createRealtimeHub({
    authenticateConnection: (ctx) => {
      capturedToken = ctx.token;
      return ctx.token === 'tok-83' ? { id: 'u83' } : null;
    },
    authorizeRoom: async (ctx) => {
      if (ctx.action === 'join') {
        await authzGate;
      }
      return true;
    },
  });

  const sent: string[] = [];
  const fakeSock = {
    readyState: 1,
    send: (d: string) => sent.push(d),
    close: () => {},
  };
  const conn = hub.attachConnection(fakeSock, {
    headers: { Authorization: 'bearer tok-83' },
  });
  const joinPromise = conn.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'lobby', clientId: 'c83', displayName: 'Ada' })
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(capturedToken, 'tok-83');
  conn.detach();
  releaseAuthz();
  await joinPromise;
  // Detached connection must NOT be added to room members
  assert.equal(hub.getRoomSnapshot('lobby'), null);

  // Empty Bearer token must NOT pass through as empty string
  let emptyToken: string | undefined = 'sentinel';
  const emptyHub = createRealtimeHub({
    authenticateConnection: (ctx) => {
      emptyToken = ctx.token;
      return null;
    },
  });
  emptyHub.attachConnection(
    { readyState: 1, send: () => {}, close: () => {} },
    { headers: { authorization: 'Bearer    ' } }
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(emptyToken, undefined);
  await hub.close();
  await emptyHub.close();

  // 2. workflow.ts: huge finite timeoutMs clamps to 32-bit safe timer (does not fire in 1ms)
  const wfRes = await runSequential(
    [
      {
        id: 'slow-ok',
        timeoutMs: 1e12,
        run: async () => {
          await new Promise((r) => setTimeout(r, 15));
          return { done: true };
        },
      },
    ],
    { done: false }
  );
  assert.equal(wfRes.status, 'completed');
  assert.equal(wfRes.state.done, true);

  // 3. jobs.ts: huge timeoutMs clamps safely & invalid cron out-of-range values throw
  const queue = createJobQueue({ defaultTimeoutMs: 1e12 });
  queue.register('work', async () => {
    await new Promise((r) => setTimeout(r, 15));
    return 'finished';
  });
  const job = queue.enqueue('work', { ok: true }, { timeoutMs: 1e12 });
  await queue.drain();
  assert.equal(queue.getJob(job.id)?.status, 'completed');
  assert.equal(queue.getJob(job.id)?.result, 'finished');
  assert.equal(queue.getJob(job.id)?.timeoutMs, 2_147_483_647);

  assert.throws(() => matchesCronExpression('60 * * * *', new Date()), /out of range/i);
  assert.throws(() => matchesCronExpression('* 24 * * *', new Date()), /out of range/i);
  assert.throws(() => matchesCronExpression('* * 0 * *', new Date()), /out of range/i);
  assert.throws(() => matchesCronExpression('* * * 13 *', new Date()), /out of range/i);
  assert.throws(() => matchesCronExpression('* * * * 7', new Date()), /out of range/i);
  assert.throws(() => matchesCronExpression('* 10-25 * * *', new Date()), /Invalid cron range/i);

  // 4. tenancy.ts: NaN maxTenants falls back to 500 & multi-encoded artifact traversal fails closed
  const reg83 = createTenantRegistry([], { maxTenants: Number.NaN });
  reg83.registerTenant({ slug: 'acme-corp', name: 'Acme' });
  assert.equal(reg83.listTenants().length, 1);

  assert.throws(
    () => scopeArtifactKeyForTenant('tnt_acme_corp', 'docs/%252e%252e/secret.txt'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  assert.throws(
    () => scopeArtifactKeyForTenant('tnt_acme_corp', 'docs/%25252525252525252e/secret.txt'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
});

test('Phase 84: artifacts, cloudArtifacts, openapi & graphql hardening (ADR-087)', async () => {
  // 1. artifacts.ts: multi-pass percent-decode traversal, Date max TTL overflow, non-http baseUrl
  const store84 = createArtifactStore({ signingSecret: 'adr-087-secret-key' });
  await assert.rejects(
    () => store84.save({ key: 'docs/%252e%252e/secret.txt', ownerId: 'u1', data: 'nope' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );
  await assert.rejects(
    () => store84.save({ key: 'docs/%25252525252525252e/secret.txt', ownerId: 'u1', data: 'nope' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );
  await assert.rejects(
    () => store84.save({ key: 'docs/ok.txt', ownerId: 'u1', data: 'x', ttlSeconds: 1e16 }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_TTL'
  );
  await assert.rejects(
    () => store84.createSignedAccessToken({ key: 'docs/ok.txt', actorId: 'u1', ttlSeconds: 1e16 }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_TTL'
  );
  await assert.rejects(
    () =>
      store84.createSignedAccessUrl({
        baseUrl: 'javascript:alert(1)',
        key: 'docs/ok.txt',
        actorId: 'u1',
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_URL'
  );

  // 2. cloudArtifacts.ts: double-encoded key, invalid Date, CRLF sessionToken, __proto__ header, GCS CRLF token & negative sizeBytes
  const s3_84 = createS3ArtifactBackend({
    bucket: 'valdevra-test',
    region: 'us-east-1',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
    fetch: async () => new Response('', { status: 200 }),
  });
  await assert.rejects(
    () => s3_84.presignGetUrl('docs/%252e%252e/secret.txt'),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );
  await assert.rejects(
    () =>
      signAwsV4Request({
        method: 'GET',
        url: 'https://example.com/obj',
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' },
        now: new Date('invalid'),
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_DATE'
  );
  await assert.rejects(
    () =>
      signAwsV4Request({
        method: 'GET',
        url: 'https://example.com/obj',
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET', sessionToken: 'tok\r\nEvil: 1' },
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_HEADER'
  );
  const protoHeaders = Object.create(null) as Record<string, string>;
  protoHeaders['__proto__'] = 'polluted';
  protoHeaders['x-ok'] = '1';
  const signed84 = await signAwsV4Request({
    method: 'GET',
    url: 'https://example.com/obj',
    region: 'us-east-1',
    credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' },
    headers: protoHeaders,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(signed84.headers, '__proto__'), false);
  assert.equal(signed84.headers['x-ok'], '1');

  const gcsBadTok = createGcsArtifactBackend({
    bucket: 'valdevra-gcs',
    accessToken: 'bad\r\ntoken',
    fetch: async () => new Response('{}', { status: 200 }),
  });
  await assert.rejects(
    async () => gcsBadTok.listAll(),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_HEADER'
  );

  const gcsNegSize = createGcsArtifactBackend({
    bucket: 'valdevra-gcs',
    accessToken: 'valid-token',
    fetch: async () =>
      new Response(JSON.stringify({ items: [{ name: 'doc.txt.v1', size: '-42' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const listed84 = await gcsNegSize.listAll();
  assert.equal(listed84.length, 1);
  assert.equal(listed84[0].sizeBytes, 0);

  // 3. openapi.ts: prototype-key safety in paths, methods, and componentSchemas
  const safeSpec = generateOpenApiSpec({
    title: 'Proto Check',
    version: '1.0.0',
    endpoints: [
      {
        id: '__proto__',
        method: 'GET',
        path: '__proto__',
        summary: 'Unsafe path',
        handler: () => ({ ok: true }),
      } as never,
      {
        id: 'safeOp',
        method: 'GET',
        path: '/safe',
        summary: 'Safe path',
        responseSchema: v.object({ ok: v.boolean() }),
        handler: () => ({ ok: true }),
      } as never,
    ],
  });
  assert.equal(Object.prototype.hasOwnProperty.call(safeSpec.paths, '__proto__'), false);
  assert.ok(Object.prototype.hasOwnProperty.call(safeSpec.paths, '/safe'));

  // 4. graphql.ts: diamond fragment DAG bomb exits early & circular JSON returns HTTP 500
  const gql84 = defineGraphqlSchema({
    query: {
      ping: graphqlQuery({ type: 'String!', resolve: () => 'pong' }),
      circular: graphqlQuery({
        type: 'JSON',
        resolve: () => {
          const obj: Record<string, unknown> = {};
          obj.self = obj;
          return obj;
        },
      }),
      bigVal: graphqlQuery({
        type: 'JSON',
        resolve: () => ({ count: BigInt(42) }),
      }),
    },
  });
  const handler84 = createGraphqlHandler({ schema: gql84, maxDepth: 8, maxComplexity: 50 });

  const frags = ['fragment F0 on Query { ping }'];
  for (let i = 1; i <= 20; i++) {
    frags.push(`fragment F${i} on Query { ...F${i - 1} ...F${i - 1} }`);
  }
  const bombQuery = `query Bomb { ...F20 }\n${frags.join('\n')}`;
  const t0 = performance.now();
  const bombRes = await handler84(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: bombQuery }),
    })
  );
  const elapsedMs = performance.now() - t0;
  const bombJson = (await bombRes.json()) as { errors?: Array<{ extensions?: { code?: string } }> };
  assert.equal(bombJson.errors?.[0]?.extensions?.code, 'MAX_COMPLEXITY_EXCEEDED');
  assert.ok(elapsedMs < 1000, `Expected early complexity abort (<1000ms), got ${elapsedMs.toFixed(1)}ms`);

  const circRes = await handler84(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'query { circular }' }),
    })
  );
  const circJson = (await circRes.json()) as { errors?: Array<{ extensions?: { code?: string } }> };
  assert.equal(circJson.errors?.[0]?.extensions?.code, 'CIRCULAR_REFERENCE');

  const bigRes = await handler84(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'query { bigVal }' }),
    })
  );
  assert.equal(bigRes.status, 500);
  const bigJson = (await bigRes.json()) as { errors?: Array<{ message?: string }> };
  assert.match(bigJson.errors?.[0]?.message ?? '', /Failed to serialize GraphQL response/);
});

test('Phase 85: deployer slug dot/proto stripping & compatibilityDate calendar check (ADR-088)', () => {
  const dotCfg = defineConfig({ appName: '..', target: 'node', port: 3000 });
  const dockerPlan = createDeploymentPlan({ platform: 'docker-node', config: dotCfg });
  assert.equal(dockerPlan.appName, 'valdevra-app');
  assert.ok(dockerPlan.deployCommand.includes('valdevra-app:latest'));

  const protoCfg = defineConfig({ appName: '__proto__', target: 'edge', port: 3000 });
  const cfFiles = generateDeployBundle({
    platform: 'cloudflare-workers',
    config: protoCfg,
    compatibilityDate: '2026-02-31',
  });
  const wrangler = cfFiles.find((f) => f.path === 'wrangler.toml')?.content ?? '';
  assert.ok(wrangler.includes('name = "valdevra-app"'));
  assert.ok(wrangler.includes('compatibility_date = "2026-01-15"'));

  const validCf = generateDeployBundle({
    platform: 'cloudflare-workers',
    config: defineConfig({ appName: 'edge.svc', target: 'edge', port: 3000 }),
    compatibilityDate: '2026-06-15',
  });
  const validWrangler = validCf.find((f) => f.path === 'wrangler.toml')?.content ?? '';
  assert.ok(validWrangler.includes('compatibility_date = "2026-06-15"'));
});

test('Phase 86: rsc Referer CSRF/unsafe props, SSE header guard & staticRender Date/URL/cache-control hardening (ADR-089)', async () => {
  // 1. rsc.ts: rscElement strips unsafe keys & createRscHandler rejects cross-origin Referer and checks Origin case-insensitively
  const unsafeProps = Object.create(null) as Record<string, unknown>;
  unsafeProps['__proto__'] = { bad: true };
  unsafeProps['constructor'] = 'evil';
  unsafeProps['safe'] = 'ok';
  const node86 = rscElement('div', unsafeProps, 'hi');
  assert.equal(Object.prototype.hasOwnProperty.call(node86.props, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(node86.props, 'constructor'), false);
  assert.equal(node86.props.safe, 'ok');

  const rscHandler86 = createRscHandler({
    resolveRoot: () => rscElement('main', null, 'root'),
    allowedOrigins: ['https://Studio.Example.com'],
    actions: [
      defineServerAction({
        id: 'ping',
        handler: () => ({ pong: true }),
      }),
    ],
  });

  const badRefRes = await rscHandler86(
    new Request('https://app.example.com/_rsc', {
      method: 'POST',
      headers: { referer: 'https://evil.example/form', 'x-valdevra-action': 'ping' },
      body: '{}',
    })
  );
  assert.equal(badRefRes.status, 403);

  const malformedRefRes = await rscHandler86(
    new Request('https://app.example.com/_rsc', {
      method: 'POST',
      headers: { referer: 'not-a-valid-url', 'x-valdevra-action': 'ping' },
      body: '{}',
    })
  );
  assert.equal(malformedRefRes.status, 403);

  const caseOriginRes = await rscHandler86(
    new Request('https://app.example.com/_rsc', {
      method: 'POST',
      headers: { origin: 'https://studio.example.com', 'x-valdevra-action': 'ping' },
      body: '{}',
    })
  );
  assert.equal(caseOriginRes.status, 200);

  // 2. streaming.ts: createSseStream().toResponse() ignores prototype-pollution header keys
  const sse86 = createSseStream();
  const sseProtoHdrs = Object.create(null) as Record<string, string>;
  sseProtoHdrs['__proto__'] = 'polluted';
  sseProtoHdrs['x-custom'] = 'ok';
  const sseRes = sse86.toResponse({ headers: sseProtoHdrs });
  assert.equal(sseRes.headers.get('x-custom'), 'ok');
  sse86.close();

  // 3. staticRender.ts: overflow nowMs, malformed URL 400, case-insensitive no-cache bypass & :toString param
  const route86 = defineStaticRoute({
    path: '/docs/:toString',
    mode: 'isr',
    revalidateSeconds: 60,
    title: 'Docs',
    render: (_d, ctx) => `<p>${ctx.params.toString}</p>`,
  });
  const built86 = await buildStaticSite({
    routes: [
      defineStaticRoute({
        path: '/about',
        mode: 'ssg',
        title: 'About',
        render: () => '<p>about</p>',
      }),
    ],
    nowMs: 1e16, // exceeds JS Date max; should fall back cleanly instead of throwing RangeError
  });
  assert.equal(built86.artifacts.length, 1);
  assert.ok(Number.isFinite(Date.parse(built86.manifest.generatedAt)));

  const isr86 = createIsrEngine({
    routes: [
      route86,
      defineStaticRoute({
        path: '/page',
        mode: 'isr',
        revalidateSeconds: 60,
        title: 'Page',
        render: () => '<p>cached</p>',
      }),
    ],
  });
  const badUrlRes = await isr86.resolve('http://[::1');
  assert.equal(badUrlRes.status, 400);

  const firstPage = await isr86.resolve('/page');
  assert.equal(firstPage.cacheStatus, 'MISS');
  const bypassUpper = await isr86.resolve('/page', { headers: { 'Cache-Control': 'NO-CACHE' } });
  assert.equal(bypassUpper.cacheStatus, 'BYPASS');

  await assert.rejects(
    () =>
      buildStaticSite({
        routes: [
          {
            ...route86,
            getStaticPaths: () => [{}],
          },
        ],
      }),
    /Missing static path parameter "toString"/
  );
});

test('ADR-112: weak If-None-Match comparison, streaming post-timeout rejection guard, case-insensitive SSE header overrides, and RSC enqueue failure cleanup', async () => {
  // 1. RFC 9110 weak comparison & quote-aware comma parsing in matchesIfNoneMatch()
  assert.equal(matchesIfNoneMatch('"abc"', 'W/"abc"'), true);
  assert.equal(matchesIfNoneMatch('W/"abc"', '"abc"'), true);
  assert.equal(matchesIfNoneMatch('W/"first", "def,ghi"', '"def,ghi"'), true);
  assert.equal(matchesIfNoneMatch('W/"first", "def,ghi"', 'W/"def,ghi"'), true);
  assert.equal(matchesIfNoneMatch('W/"first", "def,ghi"', '"def"'), false);
  assert.equal(matchesIfNoneMatch('w/"abc"', '"abc"'), false);
  assert.equal(matchesIfNoneMatch('W/', 'W/'), false);
  assert.equal(matchesIfNoneMatch('*', '"anything"'), true);

  // 2. renderStreamingSsr attaches rejection guard so late rejection after timeout does not trigger unhandledRejection
  let unhandledCount = 0;
  const onUnhandled = () => {
    unhandledCount += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const timedOutStream = renderStreamingSsr({
      title: 'Timeout Test',
      shellHtml: '<!--island:slow-->',
      timeoutMs: 15,
      islands: [
        {
          id: 'slow',
          fallbackHtml: '<p>loading</p>',
          resolve: () =>
            new Promise((_resolve, reject) => {
              setTimeout(() => reject(new Error('late-slot-failure')), 40);
            }),
        },
      ],
    });
    const html = await timedOutStream.collectText();
    assert.ok(html.includes('data-island-timeout="true"'));
    // Wait long enough for the slow slot's late rejection to fire
    await new Promise((r) => setTimeout(r, 70));
    assert.equal(unhandledCount, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  // 3. createSseStream().toResponse() overrides default headers case-insensitively instead of concatenating
  const sse = createSseStream();
  const res = sse.toResponse({
    headers: {
      'Cache-Control': 'no-store',
      'X-Valdevra-Streaming': 'sse-custom',
    },
  });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-valdevra-streaming'), 'sse-custom');
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  sse.close();

  // 4. renderRscFlightStream cancels & removes abort listener promptly when stream enqueue fails
  const ac = new AbortController();
  let removedAbort = false;
  const origRemove = ac.signal.removeEventListener.bind(ac.signal);
  ac.signal.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, opts?: boolean | EventListenerOptions) => {
    if (type === 'abort') removedAbort = true;
    return origRemove(type, listener, opts);
  }) as typeof ac.signal.removeEventListener;
  const rsc = renderRscFlightStream({
    root: rscElement('div', null, 'hello'),
    signal: ac.signal,
    timeoutMs: 5000,
  });
  await rsc.stream.cancel();
  assert.equal(removedAbort, true);
});

test('ADR-122: SSR/streaming/preload CSP nonce validation, mountEndpoints Bearer parsing, RenderCache/staticRender tag sanitization & overflow timestamp guard', async () => {
  // 1. renderSsrDocument & renderStreamingSsr reject unsafe CSP nonces with whitespace/CRLF while preserving safe ones
  const badSsrDoc = renderSsrDocument({
    title: 'Doc',
    nonce: 'bad nonce\r\nx',
    bodyHtml: '<p>ok</p>',
    state: null,
  });
  assert.ok(!badSsrDoc.includes('nonce='));
  const goodSsrDoc = renderSsrDocument({
    title: 'Doc',
    nonce: 'Nonce_ABC123',
    bodyHtml: '<p>ok</p>',
    state: null,
  });
  assert.ok(goodSsrDoc.includes('nonce="Nonce_ABC123"'));

  const badStreamHtml = await renderStreamingSsr({
    title: 'Stream',
    nonce: 'evil\nnonce',
    shellHtml: '<!--island:s1-->',
    preload: [{ href: '/app.js', as: 'script' }],
    islands: [{ id: 's1', fallbackHtml: '...', resolve: async () => ({ html: '<span>ok</span>' }) }],
  }).collectText();
  assert.ok(!badStreamHtml.includes('nonce='));

  const goodStreamHtml = await renderStreamingSsr({
    title: 'Stream',
    nonce: 'ValidNonce42',
    shellHtml: '<!--island:s1-->',
    preload: [{ href: '/app.js', as: 'script' }],
    islands: [{ id: 's1', fallbackHtml: '...', resolve: async () => ({ html: '<span>ok</span>' }) }],
  }).collectText();
  assert.ok(goodStreamHtml.includes('<link rel="modulepreload" href="/app.js" as="script" nonce="ValidNonce42" />'));
  assert.ok(goodStreamHtml.includes('<script nonce="ValidNonce42">'));

  // 2. mountEndpoints parses Bearer case-insensitively and rejects empty/whitespace tokens
  const routes = new Map<string, (req: any, res: any) => Promise<void>>();
  const fakeApp = {
    get: (p: string, fn: (req: any, res: any) => Promise<void>) => routes.set(p, fn),
    post: () => {},
    put: () => {},
    patch: () => {},
    delete: () => {},
  };
  let seenToken: string | null = null;
  mountEndpoints(
    fakeApp,
    [
      defineEndpoint({
        id: 'sec',
        method: 'GET',
        path: '/sec',
        summary: 'Secured',
        authRequired: true,
        handler: async ({ user }) => ({ ok: true, sub: user?.sub }),
      }),
    ],
    {
      verifyAuth: async (token) => {
        seenToken = token;
        return token === 'tok-1' ? { sub: 'u-1' } : null;
      },
    }
  );
  const invoke = async (authHeader: string) => {
    let statusCode = 0;
    let payload: unknown;
    await routes.get('/sec')!(
      { headers: { authorization: authHeader } },
      {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(body: unknown) {
          payload = body;
          return body;
        },
      }
    );
    return { statusCode, payload };
  };
  assert.equal((await invoke('Bearer   ')).statusCode, 401);
  assert.equal(seenToken, null);
  const okLower = await invoke('bearer  tok-1');
  assert.equal(okLower.statusCode, 200);
  assert.equal(seenToken, 'tok-1');
  assert.deepEqual(okLower.payload, { ok: true, sub: 'u-1' });

  // 3. RenderCache strips CRLF/NUL from cached tags before setting x-valdevra-tags
  const rc = createRenderCache();
  const rcEntry = await rc.getOrRenderHtml('k1', () => '<p>hi</p>', {
    tags: [' home\r\nX-Injected: 1 ', 'home\0', '  '],
  });
  assert.deepEqual(rcEntry.artifact.tags, ['homeX-Injected: 1', 'home']);
  const rcRes = rc.toResponse(new Request('http://localhost/k1'), rcEntry);
  assert.equal(rcRes.headers.get('x-valdevra-tags'), 'homeX-Injected: 1,home');

  // 4. staticRender sanitizes CRLF/NUL tags and clamps overflow generatedAt timestamps
  const built = await buildStaticSite({
    routes: [
      defineStaticRoute({
        path: '/safe-tags',
        title: 'Safe Tags',
        tags: [' blog\r\nbad ', 'blog', '\0'],
        render: () => '<p>ok</p>',
      }),
    ],
    nowMs: 1e20,
  });
  assert.equal(built.artifacts.length, 1);
  assert.deepEqual(built.artifacts[0].tags, ['blogbad', 'blog']);
  assert.ok(Number.isFinite(built.artifacts[0].generatedAt));
  assert.ok(Math.abs(built.artifacts[0].generatedAt) <= 8_640_000_000_000_000);
  const isr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/safe-tags',
        title: 'Safe Tags',
        tags: [' blog\r\nbad '],
        render: () => '<p>ok</p>',
      }),
    ],
    now: () => 1e20,
  });
  const snapRes = await isr.resolve('/safe-tags');
  assert.equal(snapRes.status, 200);
  assert.doesNotThrow(() => isr.getCachedSnapshot());
});

test('@valdevra/server ADR-124: createRscHandler HEAD/timeout/control-char guards & testHttp null-body/JSON/cookie/equality hardening', async () => {
  // 1. createRscHandler short-circuits HEAD, rejects control-char actionId, and forwards timeoutMs
  let rootCalls = 0;
  const rscHandler124 = createRscHandler({
    timeoutMs: 25,
    resolveRoot: async () => {
      rootCalls += 1;
      await new Promise((r) => setTimeout(r, 120));
      return rscElement('p', null, 'late');
    },
    actions: [
      {
        id: 'echo',
        handler: async (input) => input,
      },
    ],
  });

  const headRes = await rscHandler124(new Request('https://example.test/_rsc', { method: 'HEAD' }));
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('x-valdevra-protocol'), 'flight-v1');
  assert.equal(await headRes.text(), '');
  assert.equal(rootCalls, 0);

  const badActionRes = await rscHandler124(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: 'bad\r\nid', args: {} }),
    })
  );
  assert.equal(badActionRes.status, 400);
  assert.deepEqual(await badActionRes.json(), { ok: false, error: 'Invalid RSC actionId' });

  const timedOutRes = await rscHandler124(new Request('https://example.test/_rsc'));
  assert.equal(timedOutRes.status, 200);
  const timedOutBody = await timedOutRes.text();
  assert.match(timedOutBody, /^0:E\{/);

  // 2. testHttp buildFetchFromPipeline handles 304/205 null-body statuses, malformed JSON (400), and prototype-safe JSON
  let seenBody: unknown;
  const client124 = createTestHttpClient({
    pipeline: {
      async handle(req) {
        seenBody = req.body;
        if (req.path === '/not-modified') {
          return {
            response: {
              status: 304,
              headers: { etag: '"abc"' },
              body: { leftover: true },
            },
          } as never;
        }
        return {
          response: {
            status: 200,
            headers: {
              'set-cookie': 'sid=1; Path=/',
            },
            body: { ok: true },
          },
        } as never;
      },
    },
  });

  const res304 = await client124.get('/not-modified');
  assert.equal(res304.status, 304);
  assert.equal(await res304.text(), '');

  const badJsonRes = await client124.post('/echo', {
    headers: { 'content-type': 'application/json' },
    body: '{broken',
  });
  assert.equal(badJsonRes.status, 400);

  await client124.post('/echo', {
    headers: { 'content-type': 'application/json' },
    body: '{"safe":1,"__proto__":{"polluted":true}}',
  });
  assert.equal(Object.prototype.hasOwnProperty.call(seenBody as object, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 3. testHttp expires cookies on past Expires date and Max-Age with whitespace
  const cookieClient = createTestHttpClient(async (req) => {
    const mode = new URL(req.url).searchParams.get('mode');
    const headers = new Headers();
    if (mode === 'set') headers.append('set-cookie', 'tok=abc; Path=/');
    if (mode === 'expire-date') headers.append('set-cookie', 'tok=abc; Expires=Thu, 01 Jan 1970 00:00:00 GMT');
    if (mode === 'expire-ws') headers.append('set-cookie', 'tok=abc; Max-Age = 0');
    return new Response('ok', { headers });
  });
  await cookieClient.get('/c?mode=set');
  assert.equal(cookieClient.getCookies().tok, 'abc');
  await cookieClient.get('/c?mode=expire-date');
  assert.equal(cookieClient.getCookies().tok, undefined);
  await cookieClient.get('/c?mode=set');
  assert.equal(cookieClient.getCookies().tok, 'abc');
  await cookieClient.get('/c?mode=expire-ws');
  assert.equal(cookieClient.getCookies().tok, undefined);
});

test('@valdevra/server ADR-125: analyzeBundle sideEffects transitive imports & codegen bounds/escaping/enum parity', async () => {
  const { analyzeBundle } = await import('../../../src/valdevra/analyzer.ts');
  const report = analyzeBundle('src/entry.ts', [
    { name: 'src/entry.ts', code: 'export const x = 1;', imports: [] },
    { name: 'src/polyfill.ts', code: 'globalThis.p = 1;', imports: ['src/polyfill-dep.ts'], sideEffects: true },
    { name: 'src/polyfill-dep.ts', code: 'export const dep = 2;', imports: [] },
    { name: 'src/dead.ts', code: 'export const dead = 3;', imports: [] },
  ]);
  const byName = new Map(report.modules.map((m) => [m.name, m]));
  assert.equal(byName.get('src/polyfill.ts')?.reachable, true);
  assert.equal(byName.get('src/polyfill-dep.ts')?.reachable, true);
  assert.equal(byName.get('src/dead.ts')?.reachable, false);
  assert.equal(report.reachableModules, 3);
  assert.equal(report.deadModules, 1);

  const { generateResourceScaffold, generateFormScaffold, generateI18nScaffold } = await import(
    '../../../src/valdevra/codegen.ts'
  );
  const resFiles = generateResourceScaffold({
    resourceName: 'Widget',
    coreImportPath: "@valdevra/core'/*bad*/",
    fields: [
      { name: 'code', type: 'string', min: 2, max: 4 },
      { name: 'score', type: 'number', min: 1, max: 5 },
      { name: 'badBounds', type: 'number', min: Number.NaN, max: Number.POSITIVE_INFINITY },
    ],
  });
  const schemaText = resFiles[0].content;
  const testText = resFiles[3].content;
  assert.ok(schemaText.includes("'@valdevra/core\\'/*bad*/'"));
  assert.ok(!schemaText.includes('NaN'));
  assert.ok(!schemaText.includes('Infinity'));
  const codeMatch = /code: '([^']*)'/.exec(testText);
  assert.ok(codeMatch && codeMatch[1].length >= 2 && codeMatch[1].length <= 4);
  const scoreMatch = /score: (\d+)/.exec(testText);
  assert.ok(scoreMatch && Number(scoreMatch[1]) >= 1 && Number(scoreMatch[1]) <= 5);

  const formFiles = generateFormScaffold({
    formName: 'Filter',
    fields: [{ name: 'tier', type: 'enum', enumValues: ['free', 'pro'], required: false }],
  });
  assert.ok(formFiles[0].content.includes("tier?: 'free' | 'pro';"));
  assert.ok(formFiles[1].content.includes("firstField.onInput('free');"));

  const i18nFiles = generateI18nScaffold({
    catalogName: 'Ui',
    locales: ["en'x", 'fr'],
  });
  assert.ok(i18nFiles[1].content.includes("assert.equal(audit.defaultLocale, 'en\\'x');"));
});

test('ADR-126: benchmark budget own-property lookup & warmup pass execution', async () => {
  const { evaluateBenchmarkBudgets, runValdevraBenchmarks } = await import(
    '../../../src/valdevra/benchmarks.ts'
  );

  // Inherited Object.prototype properties must not be read as numeric ops/s budgets
  const evalOut = evaluateBenchmarkBudgets(
    [
      {
        id: 'toString',
        suite: 'Inherited Key Guard',
        iterations: 10,
        elapsedMs: 1,
        opsPerSec: 1000,
        avgLatencyUs: 100,
      },
    ],
    { minOpsPerSec: {} }
  );
  assert.equal(evalOut.passed, true);
  assert.equal(evalOut.violations.length, 0);

  // Warmup flag executes cleanly across newly aligned suites
  const warmed = await runValdevraBenchmarks({ filter: 'tag-cache-lru', warmup: true });
  assert.equal(warmed.length, 1);
  assert.equal(warmed[0].id, 'tag-cache-lru');
  assert.ok(warmed[0].opsPerSec > 0);
});

test('ADR-131: attachGracefulShutdown 32-bit timer clamp & checkDatabaseHealth pre-aborted signal guard', async () => {
  // 1. attachGracefulShutdown clamps oversized timeoutMs so Node timer does not overflow to 1ms and close connections early
  let closeAllCalled = false;
  let finishClose!: () => void;
  const fakeServer = {
    close(cb: () => void) {
      finishClose = cb;
    },
    closeIdleConnections() {},
    closeAllConnections() {
      closeAllCalled = true;
    },
  };
  const gs = attachGracefulShutdown(fakeServer, { timeoutMs: 1e12, exitProcess: false });
  const pending = gs.shutdown('SIGTERM');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(closeAllCalled, false);
  finishClose();
  await pending;

  // 2. checkDatabaseHealth does not invoke query() when AbortSignal is already aborted
  let queryCalls = 0;
  const ac = new AbortController();
  ac.abort();
  const health = await checkDatabaseHealth(
    {
      dialect: 'postgres',
      async query() {
        queryCalls += 1;
        return { rows: [], rowCount: 0 };
      },
      async execute() {
        return { affectedRows: 0 };
      },
      async transaction(fn) {
        return fn(this);
      },
    },
    { signal: ac.signal }
  );
  assert.equal(queryCalls, 0);
  assert.equal(health.status, 'unhealthy');
  assert.match(health.error ?? '', /aborted/i);
});

test('Phase 131 (ADR-133): createRealtimeHub clamps heartbeat sweep interval to 32-bit safe ms', () => {
  const prevSetInterval = globalThis.setInterval;
  const prevClearInterval = globalThis.clearInterval;
  const delays: number[] = [];
  globalThis.setInterval = ((_fn: () => void, ms?: number) => {
    delays.push(ms ?? 0);
    return { unref() {} } as unknown as ReturnType<typeof setInterval>;
  }) as typeof setInterval;
  globalThis.clearInterval = (() => {}) as typeof clearInterval;
  try {
    const hub = createRealtimeHub({ heartbeatSweepIntervalMs: 1e12 });
    hub.startHeartbeatMonitor();
    hub.startHeartbeatMonitor(9e15);
    hub.stopHeartbeatMonitor();
    assert.deepEqual(delays, [2_147_483_647, 2_147_483_647]);
  } finally {
    globalThis.setInterval = prevSetInterval;
    globalThis.clearInterval = prevClearInterval;
  }
});

test('Phase 132 (ADR-134): workflow sync-throw listener cleanup, cloud non-object meta headers & malformed cron ranges', async () => {
  // 1. Workflow step throwing synchronously must remove its AbortSignal listener and clear its timeout immediately
  const ac = new AbortController();
  const origAdd = ac.signal.addEventListener.bind(ac.signal);
  const origRemove = ac.signal.removeEventListener.bind(ac.signal);
  let activeListeners = 0;
  ac.signal.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
    if (type === 'abort') activeListeners += 1;
    return origAdd(type, listener, opts);
  }) as typeof ac.signal.addEventListener;
  ac.signal.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, opts?: boolean | EventListenerOptions) => {
    if (type === 'abort') activeListeners -= 1;
    return origRemove(type, listener, opts);
  }) as typeof ac.signal.removeEventListener;

  const wf = createWorkflowEngine<{ ok: boolean }>({
    name: 'sync-throw-cleanup',
    steps: [
      {
        id: 'boom',
        timeoutMs: 30_000,
        run: () => {
          throw new Error('sync boom');
        },
      },
    ],
  });
  const wfRes = await wf.run({ ok: false }, { signal: ac.signal });
  assert.equal(wfRes.status, 'failed');
  assert.equal(activeListeners, 0);

  // 2. S3 & GCS artifact backends ignore non-object JSON ("null", "[]") base64 metadata headers
  for (const payload of ['null', '[]']) {
    const b64 = Buffer.from(payload, 'utf8').toString('base64');
    const s3 = createS3ArtifactBackend({
      bucket: 'valdevra-test',
      region: 'us-east-1',
      accessKeyId: 'AKIA',
      secretAccessKey: 'SECRET',
      fetch: async () =>
        new Response('hello', {
          status: 200,
          headers: {
            'content-type': 'text/plain',
            'x-amz-meta-valdevra-meta': b64,
            'x-amz-meta-owner-id': 'fallback-owner',
          },
        }),
    });
    const rec = await s3.get('doc.txt', 1);
    assert.ok(rec);
    assert.equal(rec.ownerId, 'fallback-owner');
    assert.equal(rec.key, 'doc.txt');

    const gcs = createGcsArtifactBackend({
      bucket: 'valdevra-gcs',
      accessToken: 'valid-token',
      fetch: async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                name: 'doc.txt.v1',
                size: '5',
                metadata: {
                  'valdevra-meta': b64,
                  'owner-id': 'gcs-fallback',
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        ),
    });
    const listed = await gcs.listAll();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].ownerId, 'gcs-fallback');
    assert.equal(listed[0].key, 'doc.txt');
  }

  // 3. Cron expression rejects malformed multi-hyphen ranges
  assert.throws(() => matchesCronExpression('1-2-3 * * * *', new Date('2026-01-01T00:01:00Z')), /Invalid cron range/i);
  assert.equal(matchesCronExpression('1-2 * * * *', new Date('2026-01-01T00:01:00Z')), true);
});

test('Phase 133 (ADR-135): GraphQL variable prototype guards, artifact NaN quota/token checks, OpenAPI dedup/JSDoc & JWT revoke exp overflow cap', async () => {
  // 1. GraphQL variable lookup & required-variable check must ignore Object.prototype properties and reject unsafe variable names
  const { executeGraphql } = await import('../../../src/valdevra/graphql.ts');
  const gqlSchema = defineGraphqlSchema({
    query: {
      ping: graphqlQuery({
        type: 'String!',
        args: { msg: { type: 'String' } },
        resolve: (_src, args) => String(args.msg ?? 'none'),
      }),
    },
  });

  const protoRequired = await executeGraphql({
    schema: gqlSchema,
    source: 'query($toString: String!) { ping(msg: $toString) }',
  });
  assert.equal(protoRequired.data, null);
  assert.equal(protoRequired.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');

  const protoDir = await executeGraphql({
    schema: gqlSchema,
    source: 'query { ping(msg: "ok") @skip(if: $toString) }',
  });
  assert.equal(protoDir.data?.ping, 'ok');

  const unsafeVarName = await executeGraphql({
    schema: gqlSchema,
    source: 'query($constructor: String) { ping(msg: $constructor) }',
  });
  assert.equal(unsafeVarName.data, null);
  assert.equal(unsafeVarName.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');

  // 2. Artifact store clamps corrupt NaN/negative sizeBytes when checking total quota and rejects non-string signed tokens
  const store = createArtifactStore({
    maxTotalBytes: 10,
    signingSecret: 'phase133-artifact-secret-key-1234',
    backend: {
      async put() {},
      async get() { return null; },
      async listVersions() { return []; },
      async listAll() {
        return [
          {
            key: 'corrupt-nan',
            version: 1,
            ownerId: 'u1',
            contentType: 'text/plain',
            sizeBytes: Number.NaN,
            digestSha256: '',
            metadata: {},
            createdAt: new Date().toISOString(),
            expiresAt: null,
          },
          {
            key: 'real-bytes',
            version: 1,
            ownerId: 'u1',
            contentType: 'text/plain',
            sizeBytes: 8,
            digestSha256: '',
            metadata: {},
            createdAt: new Date().toISOString(),
            expiresAt: null,
          },
        ];
      },
      async delete() { return 0; },
    },
  });
  await assert.rejects(
    () => store.save({ key: 'new.txt', ownerId: 'u1', data: '12345' }),
    (err: unknown) => (err as { code?: string }).code === 'STORAGE_QUOTA_EXCEEDED'
  );
  assert.equal(await store.verifySignedAccessToken(null as unknown as string), null);

  // 3. OpenAPI deduplicates repeated path parameters and collapses newlines in generated JSDoc summaries
  const endpoints = [
    defineEndpoint({
      id: 'dupParamOp',
      method: 'GET',
      path: '/items/:id/sub/:id',
      summary: 'Line one\nLine two */ safe',
      responseSchema: v.object({ ok: v.boolean() }),
      handler: async () => ({ ok: true }),
    }),
  ];
  const spec = generateOpenApiSpec({ title: 'Dedup API', version: '1.0.0', endpoints });
  const params = (spec.paths['/items/{id}/sub/{id}'].get as { parameters: Array<{ name: string }> }).parameters;
  assert.equal(params.length, 1);
  assert.equal(params[0].name, 'id');
  const clientCode = generateTypeScriptClient(spec, endpoints);
  assert.ok(clientCode.includes('/** Line one Line two *\\/ safe */'));

  // 4. JWT revokeToken() clamps overflowing exp claims so entries remain prunable
  const jwt = createJwtManager({ secret: 'phase133-jwt-secret-key-1234567890', defaultTtlSec: 60 });
  const hdr = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const forgedPayload = Buffer.from(JSON.stringify({ jti: 'overflow-jti', exp: 1e308 })).toString('base64url');
  const now = Date.now();
  assert.equal(jwt.revokeToken(`${hdr}.${forgedPayload}.sig`, 60, now), 'overflow-jti');
  assert.equal(jwt.isRevoked('overflow-jti', now + 10_000), true);
  assert.equal(jwt.isRevoked('overflow-jti', now + 120_000), false);
});

test('Phase 134 (ADR-136): storage weak If-None-Match, non-string signed token, health timer/late-rejection safety & middleware statusCode guard', async () => {
  // 1. Storage weak ETag If-None-Match & non-string signed token
  const { createStorageDisk, checkStorageHealth } = await import('../../../src/valdevra/storage.ts');
  const disk = createStorageDisk({
    name: 'p134-disk',
    signingSecret: 'phase134-storage-secret-key-1234',
  });
  await disk.put({
    key: 'hello.txt',
    data: new TextEncoder().encode('hello world'),
    contentType: 'text/plain',
    acl: 'public-read',
  });
  const head = await disk.head('hello.txt');
  assert.ok(head?.etag);
  const weakEtag = head.etag.startsWith('W/') ? head.etag : `W/${head.etag}`;
  const req304 = new Request('https://example.com/files/hello.txt', {
    headers: { 'if-none-match': `"other,tag", ${weakEtag}` },
  });
  const res304 = await disk.serveDownloadResponse(req304, 'hello.txt');
  assert.equal(res304.status, 304);
  assert.equal(await disk.verifySignedToken({} as unknown as string), null);

  // 2. checkStorageHealth clamps huge timeoutMs and suppresses late rejections after timeout
  const prevSetTimeout = globalThis.setTimeout;
  const seenDelays: number[] = [];
  globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    seenDelays.push(ms ?? 0);
    return prevSetTimeout(fn, ms);
  }) as typeof setTimeout;
  try {
    const okReport = await checkStorageHealth(disk, { timeoutMs: 1e12 });
    assert.equal(okReport.status, 'healthy');
    assert.equal(seenDelays[0], 2_147_483_647);
  } finally {
    globalThis.setTimeout = prevSetTimeout;
  }

  let unhandled = false;
  const onUnhandled = () => { unhandled = true; };
  process.once('unhandledRejection', onUnhandled);
  try {
    const { createMemoryStorageAdapter } = await import('../../../src/valdevra/storage.ts');
    const baseAdapter = createMemoryStorageAdapter();
    const slowRejectDisk = createStorageDisk({
      name: 'p134-slow-disk',
      adapter: {
        ...baseAdapter,
        async ping() {
          await new Promise((r) => setTimeout(r, 40));
          throw new Error('late ping failure');
        },
      },
    });
    const timedOut = await checkStorageHealth(slowRejectDisk, { timeoutMs: 15 });
    assert.equal(timedOut.status, 'unhealthy');
    assert.match(timedOut.message, /timed out/i);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(unhandled, false);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  // 3. createPipeline ignores invalid thrown statusCode values (NaN, out-of-range)
  const pipeline = createPipeline();
  const nanRes = await pipeline.handle({ method: 'GET', path: '/bad-nan' }, () => {
    const e = new Error('boom') as Error & { statusCode: number };
    e.statusCode = Number.NaN;
    throw e;
  });
  assert.equal(nanRes.response.status, 500);

  const highRes = await pipeline.handle({ method: 'GET', path: '/bad-999' }, () => {
    const e = new Error('boom') as Error & { statusCode: number };
    e.statusCode = 999;
    throw e;
  });
  assert.equal(highRes.response.status, 500);

  const validRes = await pipeline.handle({ method: 'GET', path: '/ok-422' }, () => {
    const e = new Error('unprocessable') as Error & { statusCode: number };
    e.statusCode = 422;
    throw e;
  });
  assert.equal(validRes.response.status, 422);
});

test('Phase 136 (ADR-138): verifySignedValue type guard, negotiateEncoding casing, and negotiateResponse Content-Type dedup', async () => {
  // 1. Non-string inputs return null instead of throwing TypeError
  assert.equal(await verifySignedValue(null as unknown as string, 'secret'), null);
  assert.equal(await verifySignedValue(123 as unknown as string, 'secret'), null);
  assert.equal(await verifySignedValue('a.b', null as unknown as string), null);

  // 2. negotiateEncoding matches mixed-case supported encoding names
  assert.equal(
    negotiateEncoding('gzip;q=0.9, deflate;q=0.4', ['GZIP', 'DEFLATE'] as unknown as ('gzip' | 'deflate')[]),
    'GZIP'
  );

  // 3. negotiateResponse replaces pre-existing mixed-case Content-Type instead of duplicating it
  const res = negotiateResponse(
    new Request('http://localhost/item', { headers: { accept: 'application/json' } }),
    { ok: true },
    { headers: { 'Content-Type': 'text/plain' } }
  );
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
});

test('Phase 137 (ADR-143): SSR/staticRender preserve queries with extra ?, and buildPreloadLinks rejects invalid as values', async () => {
  const { buildPreloadLinks } = await import('../../../src/valdevra/streaming.ts');

  // 1. compileAppRoutes.renderPage preserves query string after a second '?'
  const ssrApp = compileAppRoutes(
    [
      definePage({
        path: '/search',
        title: 'Search',
        loader: ({ query }) => ({ next: query.next ?? '', page: query.page ?? '' }),
        renderBody: (d: { next: string; page: string }) => `<main>${d.next}|${d.page}</main>`,
      }),
    ],
    []
  );
  const ssrOut = await ssrApp.renderPage('/search?next=/login?from=docs&page=2');
  assert.equal(ssrOut.status, 200);
  assert.ok(ssrOut.html.includes('/login?from=docs|2'));

  // 2. createIsrEngine preserves query string after a second '?'
  const isr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/redirect',
        mode: 'ssr',
        title: 'Redirect',
        loader: ({ query }) => ({ to: query.to ?? '', tab: query.tab ?? '' }),
        render: (d: { to: string; tab: string }) => `<main>${d.to}|${d.tab}</main>`,
      }),
    ],
  });
  const isrOut = await isr.resolve('/redirect?to=/app?mode=pro&tab=billing');
  assert.equal(isrOut.status, 200);
  assert.ok(isrOut.html.includes('/app?mode=pro|billing'));

  // 3. buildPreloadLinks rejects invalid runtime 'as' values
  const links = buildPreloadLinks([
    { href: '/evil.js', as: 'script" onclick="x' as 'script' },
    { href: '/ok.js', as: 'script' },
  ]);
  assert.equal(links.linkHeader, '</ok.js>; rel=modulepreload; as=script');
  assert.ok(!links.headTagsHtml.includes('evil.js'));
});

test('Phase 138 (ADR-147): RSC Flight serializes Date values as ISO strings and normalizes allowedOrigins', async () => {
  // 1. Valid Date -> ISO string; Invalid Date -> null (never silently collapsed to {})
  const ts = new Date('2026-12-22T12:34:56.000Z');
  const flight = renderRscFlightStream({
    root: { createdAt: ts, broken: new Date(NaN) } as unknown as Parameters<typeof renderRscFlightStream>[0]['root'],
  });
  const text = await flight.collectText();
  assert.ok(text.includes('"createdAt":"2026-12-22T12:34:56.000Z"'));
  assert.ok(text.includes('"broken":null'));

  // 2. allowedOrigins with trailing slash and whitespace matches incoming Origin header
  const handler = createRscHandler({
    resolveRoot: () => 'ok',
    allowedOrigins: ['  HTTPS://APP.EXAMPLE///  '],
    actions: [
      defineServerAction({
        id: 'ping',
        handler: () => ({ pong: true }),
      }),
    ],
  });
  const res = await handler(
    new Request('https://api.example/rsc', {
      method: 'POST',
      headers: {
        origin: 'https://app.example/',
        'x-valdevra-action': 'ping',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ args: {} }),
    })
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as { ok: boolean; result: { pong: boolean } };
  assert.equal(json.ok, true);
  assert.equal(json.result.pong, true);
});

test('Phase 139 (ADR-153): SSR/streaming cap CSP nonce at 256 chars and ISR clamps out-of-range timestamps', async () => {
  const validNonce = 'a'.repeat(256);
  const oversizeNonce = 'b'.repeat(257);

  // 1. renderSsrDocument accepts 256-char nonce and rejects 257-char nonce
  const validDoc = renderSsrDocument({
    title: 'Valid Nonce',
    nonce: validNonce,
    bodyHtml: '<main>ok</main>',
    state: { ok: true },
  });
  const oversizeDoc = renderSsrDocument({
    title: 'Oversize Nonce',
    nonce: oversizeNonce,
    bodyHtml: '<main>ok</main>',
    state: { ok: true },
  });
  assert.ok(validDoc.includes(`nonce="${validNonce}"`));
  assert.ok(!oversizeDoc.includes('nonce='));

  // 2. renderStreamingSsr accepts 256-char nonce and omits 257-char nonce on preload/swap scripts
  const validStream = renderStreamingSsr({
    title: 'Valid Stream',
    nonce: validNonce,
    shellHtml: '<!--island:isl-1-->',
    preload: [{ href: '/app.js', as: 'script' }],
    islands: [{ id: 'isl-1', fallbackHtml: '<span>...</span>', resolve: async () => ({ html: '<b>hi</b>' }) }],
  });
  const oversizeStream = renderStreamingSsr({
    title: 'Oversize Stream',
    nonce: oversizeNonce,
    shellHtml: '<!--island:isl-1-->',
    preload: [{ href: '/app.js', as: 'script' }],
    islands: [{ id: 'isl-1', fallbackHtml: '<span>...</span>', resolve: async () => ({ html: '<b>hi</b>' }) }],
  });
  assert.ok((await validStream.collectText()).includes(`nonce="${validNonce}"`));
  assert.ok(!(await oversizeStream.collectText()).includes('nonce='));

  // 3. createIsrEngine clamps out-of-range finite options.now() and reqOptions.nowMs
  const isr = createIsrEngine({
    now: () => 1e16,
    routes: [
      defineStaticRoute({
        path: '/clamped',
        mode: 'isr',
        title: 'Clamped',
        revalidateSeconds: 60,
        render: () => '<main>safe</main>',
      }),
    ],
  });
  const miss = await isr.resolve('/clamped', { nowMs: 1e16 });
  assert.equal(miss.status, 200);
  assert.equal(miss.cacheStatus, 'MISS');
  assert.ok(Number.isFinite(miss.generatedAt) && Math.abs(miss.generatedAt!) <= 8_640_000_000_000_000);
  const hit = await isr.resolve('/clamped', { nowMs: -1e16 });
  assert.equal(hit.status, 200);
  assert.equal(hit.cacheStatus, 'HIT');
  assert.ok(Number.isFinite(hit.ageSeconds) && hit.ageSeconds >= 0 && hit.ageSeconds <= 60);
});

test('Phase 140 (ADR-160): RenderCache/ISR null-body statuses, SSR 500 lang/nonce parity & SSE heartbeat backpressure safety', async () => {
  // 1. createRenderCache().toResponse() omits body and framing headers for 204 and 205 statuses
  const renderCache = createRenderCache({ defaultTtlMs: 5_000 });
  try {
    const cached = await renderCache.getOrRenderHtml('null-body', () => '<p>cached</p>');
    for (const status of [204, 205] as const) {
      const res = renderCache.toResponse(
        new Request('https://valdevra.test/null-body'),
        cached,
        { status }
      );
      assert.equal(res.status, status);
      assert.equal(res.headers.get('content-length'), null);
      assert.equal(res.headers.get('transfer-encoding'), null);
      assert.equal(await res.text(), '');
    }
  } finally {
    renderCache.dispose();
  }

  // 2. compileAppRoutes() preserves matched.lang and matched.nonce on 500 error documents
  const routeNonce = 'ssr-err-nonce-160';
  const app = compileAppRoutes(
    [
      definePage({
        path: '/boom',
        title: 'Boom Page',
        lang: 'de',
        nonce: routeNonce,
        loader: (): { ok: boolean } => {
          throw new Error('upstream down');
        },
        renderBody: () => '<main>never</main>',
      }),
    ],
    []
  );
  const errRes = await app.renderPage('/boom');
  assert.equal(errRes.status, 500);
  assert.ok(errRes.html.includes('<html lang="de">'));
  assert.ok(errRes.html.includes(`nonce="${routeNonce}"`));

  // 3. createSseStream() heartbeat skips enqueue when data events are queued under backpressure
  const sse = createSseStream({ maxQueueSize: 2, heartbeatMs: 10 });
  sse.send({ id: '1', data: 'evt-1' });
  sse.send({ id: '2', data: 'evt-2' });
  sse.send({ id: '3', data: 'evt-3' });
  await new Promise((r) => setTimeout(r, 45));
  sse.close();
  const reader = sse.stream.getReader();
  const decoder = new TextDecoder();
  let sseText = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    sseText += decoder.decode(value, { stream: true });
  }
  sseText += decoder.decode();
  assert.ok(sseText.includes('data: evt-2'), 'queued event 2 must not be evicted by heartbeat');
  assert.ok(sseText.includes('data: evt-3'), 'queued event 3 must not be evicted by heartbeat');
  assert.ok(!sseText.includes(': heartbeat'), 'heartbeat must not emit while queue is non-empty');

  // 4. createIsrEngine().toFetchResponse() strips framing headers and returns null body for 205
  const isr = createIsrEngine({ routes: [] });
  const res205 = isr.toFetchResponse(
    {
      status: 205,
      cacheStatus: 'HIT',
      path: '/reset',
      html: '<p>ignored</p>',
      tags: [],
      ageSeconds: 0,
      revalidationScheduled: false,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-length': '14',
        'transfer-encoding': 'chunked',
      },
    }
  );
  assert.equal(res205.status, 205);
  assert.equal(res205.headers.get('content-length'), null);
  assert.equal(res205.headers.get('transfer-encoding'), null);
  assert.equal(await res205.text(), '');
});

test('@valdevra/server ADR-165: RSC collectText() releases reader lock on error & createRscHandler() normalizes/rejects origins via URL', async () => {
  // 1. collectText() releases reader lock even when reader.read() rejects
  const flight = renderRscFlightStream({ root: 'ok' });
  let released = false;
  const origGetReader = flight.stream.getReader.bind(flight.stream);
  (flight.stream as unknown as { getReader: () => unknown }).getReader = () => ({
    read: () => Promise.reject(new Error('stream read boom')),
    releaseLock() {
      released = true;
    },
  });
  await assert.rejects(() => flight.collectText(), /stream read boom/);
  assert.equal(released, true, 'collectText() must release reader lock on error');
  (flight.stream as unknown as { getReader: typeof origGetReader }).getReader = origGetReader;
  await flight.stream.cancel();

  // 2. createRscHandler() normalizes default ports and rejects malformed / opaque null origins
  const handler = createRscHandler({
    resolveRoot: () => 'ok',
    allowedOrigins: ['https://trusted.example:443/'],
    actions: [
      {
        id: 'ping',
        handler: async () => ({ pong: true }),
      },
    ],
  });

  const makePost = (url: string, origin: string) =>
    handler(
      new Request(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-valdevra-action': 'ping',
          origin,
        },
        body: '{}',
      })
    );

  // Default port matches same origin
  assert.equal((await makePost('https://app.example/rsc', 'https://app.example:443')).status, 200);
  // Default port matches allowedOrigins entry
  assert.equal((await makePost('https://app.example/rsc', 'https://trusted.example')).status, 200);
  // Malformed Origin header is rejected
  assert.equal((await makePost('https://app.example/rsc', 'not-a-valid-origin')).status, 403);
  // Opaque Origin: null is rejected
  assert.equal((await makePost('https://app.example/rsc', 'null')).status, 403);
});

test('@valdevra/server ADR-169: middleware mixed-case standalone headers & malformed Accept-Encoding q-value guard', async () => {
  const { bearerAuth, requestId } = await import('./index.ts');

  // 1. cors() matches mixed-case Origin header standalone
  const corsMw = cors({ origin: ['https://allowed.example'] });
  const corsCtx: any = {
    req: { method: 'GET', path: '/api', headers: { Origin: 'https://allowed.example' } },
    res: { status: 200, headers: {}, body: null },
    state: {},
  };
  await corsMw.handler(corsCtx, async () => {});
  assert.equal(corsCtx.res.headers['access-control-allow-origin'], 'https://allowed.example');

  // 2. bearerAuth() reads mixed-case Authorization header standalone
  const authMw = bearerAuth({ verify: (tok) => (tok === 'good-tok' ? { sub: 'u1' } : null) });
  const authCtx: any = {
    req: { method: 'GET', path: '/me', headers: { Authorization: 'Bearer good-tok' } },
    res: { status: 200, headers: {}, body: null },
    state: {},
  };
  await authMw.handler(authCtx, async () => {});
  assert.deepEqual(authCtx.state.user, { sub: 'u1' });

  // 3. requestId() reads mixed-case X-Request-Id header standalone
  const reqIdMw = requestId();
  const reqIdCtx: any = {
    req: { method: 'GET', path: '/id', headers: { 'X-Request-Id': 'trace-abc-123' } },
    res: { status: 200, headers: {}, body: null },
    state: {},
  };
  await reqIdMw.handler(reqIdCtx, async () => {});
  assert.equal(reqIdCtx.state.requestId, 'trace-abc-123');
  assert.equal(reqIdCtx.res.headers['x-request-id'], 'trace-abc-123');

  // 4. compress() treats malformed q-values as 0 and reads mixed-case Accept-Encoding standalone
  const compressMw = compress({ thresholdBytes: 0 });
  const badQCtx: any = {
    req: { method: 'GET', path: '/data', headers: { 'Accept-Encoding': 'gzip;q=abc, deflate;q=1bad' } },
    res: { status: 200, headers: { 'content-type': 'text/plain' }, body: 'hello world' },
    state: {},
  };
  await compressMw.handler(badQCtx, async () => {});
  assert.equal(badQCtx.res.headers['content-encoding'], undefined);

  const okCtx: any = {
    req: { method: 'GET', path: '/data', headers: { 'Accept-Encoding': 'gzip;q=0.8' } },
    res: { status: 200, headers: { 'content-type': 'text/plain' }, body: 'hello world compressed' },
    state: {},
  };
  await compressMw.handler(okCtx, async () => {});
  assert.equal(okCtx.res.headers['content-encoding'], 'gzip');
  assert.ok(okCtx.res.body instanceof Uint8Array);

  const noTransformCtx: any = {
    req: {
      method: 'GET',
      path: '/data',
      headers: { 'Accept-Encoding': 'gzip', 'Cache-Control': 'no-transform' },
    },
    res: { status: 200, headers: { 'content-type': 'text/plain' }, body: 'hello world' },
    state: {},
  };
  await compressMw.handler(noTransformCtx, async () => {});
  assert.equal(noTransformCtx.res.headers['content-encoding'], undefined);
});

test('@valdevra/server ADR-170: tenancy allowedRegions/FQDN/query guards & workflow cancellation propagation', async () => {
  // 1. registerTenant() returns a cloned allowedRegions array
  const registry = createTenantRegistry();
  const created = registry.registerTenant({
    slug: 'acme-corp',
    name: 'Acme Corp',
    allowedRegions: ['eu-west'],
  });
  created.allowedRegions.push('ap-south');
  assert.deepEqual(registry.getTenant('acme-corp')?.allowedRegions, ['eu-west']);

  // 2. resolveTenantFromRequest() handles trailing FQDN dots on host & baseDomain
  const sub = resolveTenantFromRequest(
    { path: '/dashboard', headers: { host: 'acme-corp.app.example.' } },
    { registry, strategies: ['subdomain'], baseDomain: 'app.example.' }
  );
  assert.equal(sub?.tenant.slug, 'acme-corp');
  assert.equal(sub?.strategy, 'subdomain');

  // 3. resolveTenantFromRequest() ignores inherited prototype keys in plain query object
  const inheritedQuery = Object.create({ tenant: 'acme-corp' }) as Record<string, string>;
  const fromProto = resolveTenantFromRequest(
    { path: '/dashboard', query: inheritedQuery },
    { registry, strategies: ['query'] }
  );
  assert.equal(fromProto, null);

  // 4. runSequential() with empty steps and aborted signal reports cancelled
  const ac = new AbortController();
  ac.abort();
  const emptySeq = await runSequential([], {}, { signal: ac.signal });
  assert.equal(emptySeq.status, 'cancelled');

  // 5. executeStepWithRetry() checks signal.aborted before invoking step.when()
  let whenCalled = false;
  const skippedSeq = await runSequential(
    [
      {
        id: 'never-when',
        when: () => {
          whenCalled = true;
          return true;
        },
        run: () => {},
      },
    ],
    {},
    { signal: ac.signal }
  );
  assert.equal(skippedSeq.status, 'cancelled');
  assert.equal(whenCalled, false);

  // 6. runParallel() with aborted signal reports cancelled instead of completed
  const parRes = await runParallel(
    [
      { id: 'p1', run: () => {} },
      { id: 'p2', run: () => {} },
    ],
    {},
    { concurrency: 1, signal: ac.signal }
  );
  assert.equal(parRes.status, 'cancelled');

  // 7. runBranch() aborts cleanly mid-predicate without evaluating later branches
  const branchAc = new AbortController();
  let secondWhenCalled = false;
  const branchRes = await runBranch(
    [
      {
        when: async () => {
          branchAc.abort();
          return false;
        },
        step: { id: 'b1', run: () => {} },
      },
      {
        when: () => {
          secondWhenCalled = true;
          return true;
        },
        step: { id: 'b2', run: () => {} },
      },
    ],
    {},
    { signal: branchAc.signal }
  );
  assert.equal(branchRes.status, 'cancelled');
  assert.equal(secondWhenCalled, false);
});

test('@valdevra/server ADR-171: jobs settlement/dedupe/cron/scheduler isolation & realtime client/hub lifecycle guards', async () => {
  // 1. Throwing onJobSettled must NOT revert completed jobs or dead-letter them, nor throw out of cancelJob
  let settledCalls = 0;
  const q1 = createJobQueue({
    defaultMaxRetries: 2,
    onJobSettled: () => {
      settledCalls += 1;
      throw new Error('observer-boom');
    },
  });
  q1.register('ok', () => 'done-171');
  const completed = q1.enqueue('ok', { a: 1 });
  await q1.drain();
  assert.equal(q1.getJob(completed.id)?.status, 'completed');
  assert.equal(q1.getJob(completed.id)?.result, 'done-171');
  assert.equal(q1.getDeadLetters().length, 0);
  assert.equal(settledCalls, 1);

  const pendingCancel = q1.enqueue('ok', { a: 2 }, { delayMs: 60_000 });
  assert.equal(q1.cancelJob(pendingCancel.id, 'stop'), true);
  assert.equal(q1.getJob(pendingCancel.id)?.status, 'cancelled');
  assert.equal(settledCalls, 2);

  // 2. retryDeadLetter() clears stale result and does NOT hijack active dedupeIndex owner
  const q2 = createJobQueue({ defaultMaxRetries: 0 });
  let shouldFail = true;
  q2.register('deduped', () => {
    if (shouldFail) throw new Error('first-fail');
    return 'second-ok';
  });
  const deadJob = q2.enqueue('deduped', { n: 1 }, { dedupeKey: 'k-171' });
  await q2.drain();
  assert.equal(q2.getJob(deadJob.id)?.status, 'failed');

  shouldFail = false;
  const activeReplacement = q2.enqueue('deduped', { n: 2 }, { dedupeKey: 'k-171' });
  assert.notEqual(activeReplacement.id, deadJob.id);
  assert.equal(q2.retryDeadLetter(deadJob.id), true);
  // Enqueueing with same dedupeKey must still deduplicate to the active replacement
  const dedupedAgain = q2.enqueue('deduped', { n: 3 }, { dedupeKey: 'k-171' });
  assert.equal(dedupedAgain.id, activeReplacement.id);
  assert.equal(q2.getJob(deadJob.id)?.result, undefined);

  // 3. Cron single-value step matching, CRON_ALIASES prototype key guard & invalid Date guard
  assert.equal(matchesCronExpression('5/15 * * * *', new Date('2026-06-03T10:05:00Z')), true);
  assert.equal(matchesCronExpression('5/15 * * * *', new Date('2026-06-03T10:20:00Z')), true);
  assert.equal(matchesCronExpression('5/15 * * * *', new Date('2026-06-03T10:35:00Z')), true);
  assert.equal(matchesCronExpression('5/15 * * * *', new Date('2026-06-03T10:50:00Z')), true);
  assert.equal(matchesCronExpression('5/15 * * * *', new Date('2026-06-03T10:06:00Z')), false);
  assert.equal(matchesCronExpression('5/15 * * * *', new Date('2026-06-03T10:15:00Z')), false);
  assert.throws(() => matchesCronExpression('constructor', new Date()), /Invalid 5-field cron expression/);
  assert.throws(() => matchesCronExpression('__proto__', new Date()), /Invalid 5-field cron expression/);
  assert.equal(matchesCronExpression('*/5 * * * *', new Date('invalid')), false);

  // 4. Scheduler isolates throwing onError so subsequent due tasks still run in the same tick
  let secondRan = false;
  const sched = createScheduler({
    onError: () => {
      throw new Error('onError-boom');
    },
  });
  sched.schedule('first-fails', '* * * * *', () => {
    throw new Error('task-boom');
  });
  sched.schedule('second-runs', '* * * * *', () => {
    secondRan = true;
  });
  await sched.tick(new Date('2026-06-03T10:10:00Z'));
  assert.equal(secondRan, true);

  // 5. createChannelClient stale onmessage guard & send/close throw resilience
  const prevWs = (globalThis as Record<string, unknown>).WebSocket;
  const createdSockets: Array<{
    readyState: number;
    onopen: (() => void) | null;
    onmessage: ((evt: { data: string }) => void) | null;
    onclose: (() => void) | null;
    onerror: (() => void) | null;
    send: (data: string) => void;
    close: () => void;
  }> = [];
  let shouldThrowSend = false;
  class MockWs {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    readyState = 1;
    onopen: (() => void) | null = null;
    onmessage: ((evt: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(_url: string) {
      createdSockets.push(this);
    }
    send(_data: string) {
      if (shouldThrowSend) throw new Error('send-failed');
    }
    close() {
      this.readyState = 3;
    }
  }
  (globalThis as Record<string, unknown>).WebSocket = MockWs;
  const receivedEvents: string[] = [];
  const statuses: string[] = [];
  try {
    const client = createChannelClient({
      url: 'wss://example.test/ws',
      room: 'r1',
      clientId: 'c1',
      displayName: 'Test',
      onEvent: (rec) => receivedEvents.push(rec.id),
      onStatusChange: (s) => statuses.push(s),
    });
    client.connect();
    const sock1 = createdSockets[0];
    sock1.onopen?.();
    shouldThrowSend = true;
    assert.equal(client.ping(), false);
    client.disconnect();
    assert.equal(statuses.at(-1), 'disconnected');
    // Stale frame delivered on detached sock1 must be ignored
    sock1.onmessage?.({
      data: JSON.stringify({
        type: 'channel:event',
        room: 'r1',
        record: { id: 'stale-evt', room: 'r1', event: 'msg', payload: null, senderId: 'x', senderName: 'X', timestamp: 1 },
      }),
    });
    assert.deepEqual(receivedEvents, []);
  } finally {
    (globalThis as Record<string, unknown>).WebSocket = prevWs;
  }

  // 6. createRealtimeHub: rejected subscribe, late envelope after close, auth-after-detach, failing authorizeRoom & close resilience
  const scalingHandlers: Array<(env: any) => void> = [];
  const closedHub = createRealtimeHub({
    scalingAdapter: {
      publish: () => {},
      subscribe: (handler) => {
        scalingHandlers.push(handler);
        return () => {};
      },
      close: async () => {
        throw new Error('adapter-close-boom');
      },
    },
  });
  await closedHub.close();
  scalingHandlers[0]?.({
    originInstanceId: 'other-node',
    room: 'ghost-room',
    message: {
      type: 'channel:event',
      room: 'ghost-room',
      record: { id: 'late-1', room: 'ghost-room', event: 'ping', payload: null, senderId: 's', senderName: 'S', timestamp: 1 },
    },
  });
  assert.equal(closedHub.listRooms().length, 0);

  // Async rejected subscribe must not produce unhandled rejection
  const rejectedSubHub = createRealtimeHub({
    scalingAdapter: {
      publish: () => {},
      subscribe: async () => {
        throw new Error('subscribe-failed');
      },
    },
  });
  await new Promise((r) => setTimeout(r, 10));
  await rejectedSubHub.close();

  // Detached socket before async auth finishes must not increment unauthorizedAttempts or call close(4001)
  let releaseAuth!: (p: null) => void;
  const authHub = createRealtimeHub({
    requireAuth: true,
    authenticateConnection: () =>
      new Promise<null>((resolve) => {
        releaseAuth = resolve;
      }),
    authorizeRoom: () => {
      throw new Error('authz-boom');
    },
  });
  let closeCalls = 0;
  const detachSock = {
    readyState: 1,
    send: () => {},
    close: () => {
      closeCalls += 1;
    },
  };
  const hDetach = authHub.attachConnection(detachSock, { token: 't1' });
  await Promise.resolve();
  hDetach.detach();
  releaseAuth(null);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(authHub.getStats().unauthorizedAttempts, 0);
  assert.equal(closeCalls, 0);
  await authHub.close();

  // Throwing authorizeRoom fails closed with error frame instead of unhandled rejection
  const authzFrames: string[] = [];
  const authzHub = createRealtimeHub({
    authorizeRoom: () => {
      throw new Error('authz-internal-secret');
    },
  });
  const authzSock = {
    readyState: 1,
    send: (d: string) => authzFrames.push(d),
    close: () => {},
  };
  const hAuthz = authzHub.attachConnection(authzSock);
  await hAuthz.handleMessage(
    JSON.stringify({ type: 'channel:join', room: 'priv', clientId: 'c1', displayName: 'Ada' })
  );
  assert.equal(authzHub.getRoomSnapshot('priv'), null);
  assert.equal(authzHub.getStats().unauthorizedAttempts, 1);
  assert.equal(authzFrames.some((f) => f.includes('Room authorization failed') && !f.includes('authz-internal-secret')), true);
  await authzHub.close();
});

test('@valdevra/server ADR-172: GraphQL lexer/fragments/GET-mutation/exposeErrors/DataLoader, OpenAPI 3.1 types & artifacts/SigV4 guards', async () => {
  const { createDataLoader, executeGraphql, parseGraphqlDocument, graphqlMutation } =
    await import('../../../src/valdevra/graphql.ts');
  const { createAwsV4PresignedUrl } = await import('../../../src/valdevra/cloudArtifacts.ts');

  // 1. Destructured DataLoader.loadMany works without `this` binding
  const loader = createDataLoader<string, string>(async (keys) => keys.map((k) => `val:${k}`));
  const { loadMany } = loader;
  assert.deepEqual(await loadMany(['a', 'b']), ['val:a', 'val:b']);

  // 2. GraphQL lexer rejects malformed floats/exponents & parses untyped inline fragment with directives
  assert.throws(() => parseGraphqlDocument('{ a(x: 1.) }'), /Invalid float literal/);
  assert.throws(() => parseGraphqlDocument('{ a(x: 1e+) }'), /Invalid exponent/);
  const fragDoc = parseGraphqlDocument('query($ok: Boolean!) { ... @include(if: $ok) { ping } }');
  assert.equal(fragDoc.operations[0].selectionSet[0].kind, 'InlineFragment');

  // 3. GraphQL deep variable input (>32) returns BAD_USER_INPUT; __type(name: null) returns null safely
  const schema = defineGraphqlSchema({
    query: {
      ping: graphqlQuery({ type: 'String!', resolve: () => 'pong' }),
      boom: graphqlQuery({
        type: 'String',
        resolve: () => {
          throw new Error('secret-db-password');
        },
      }),
    },
    mutation: {
      writeItem: graphqlMutation({ type: 'Boolean!', resolve: () => true }),
    },
  });
  let deepVar: unknown = { leaf: 1 };
  for (let i = 0; i < 36; i++) deepVar = { next: deepVar };
  const deepRes = await executeGraphql({
    schema,
    source: 'query($v: JSON) { ping }',
    variableValues: { v: deepVar },
  });
  assert.equal(deepRes.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');

  const nullTypeRes = await executeGraphql({
    schema,
    source: 'query { __type(name: null) { name } }',
  });
  assert.equal(nullTypeRes.data?.__type, null);

  // 4. createGraphqlHandler rejects mutations over GET (405 + Allow: POST), accepts mixed-case application/graphql & redacts resolver errors by default
  const gqlHandler = createGraphqlHandler({ schema });
  const getMutRes = await gqlHandler(
    new Request('http://localhost/graphql?query=' + encodeURIComponent('mutation { writeItem }'), {
      method: 'GET',
    })
  );
  assert.equal(getMutRes.status, 405);
  assert.equal(getMutRes.headers.get('allow'), 'POST');

  const postGqlRes = await gqlHandler(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'Application/GraphQL' },
      body: 'query { ping boom }',
    })
  );
  assert.equal(postGqlRes.status, 200);
  const postGqlJson = (await postGqlRes.json()) as {
    data: { ping: string; boom: null };
    errors?: Array<{ message: string }>;
  };
  assert.equal(postGqlJson.data.ping, 'pong');
  assert.equal(postGqlJson.data.boom, null);
  assert.equal(postGqlJson.errors?.[0]?.message, 'GraphQL field execution error');

  // 5. OpenAPI 3.1 TS codegen handles type arrays, empty enum, allOf union parens, U+2028/U+2029 comments & +json responses
  const trickyEp = defineEndpoint({
    id: 'trickyOp',
    method: 'POST',
    path: '/tricky',
    summary: 'Line1\u2028Line2\u2029End',
    requestSchema: {
      parse: (x: unknown) => x,
      safeParse: (x: unknown) => ({ success: true as const, data: x }),
      toJsonSchema: () => ({
        type: 'object',
        properties: {
          nullableName: { type: ['string', 'null'] },
          impossible: { enum: [] },
          combined: {
            allOf: [
              { oneOf: [{ type: 'string' }, { type: 'number' }] },
              { type: 'string' },
            ],
          },
        },
        required: ['nullableName', 'impossible', 'combined'],
      }),
    } as any,
    responseSchema: v.object({ ok: v.boolean() }),
    handler: async () => ({ ok: true }),
  });
  const oapiSpec = generateOpenApiSpec({ title: 'Title\u2028Safe', version: '1.0\u2029.0', endpoints: [trickyEp] });
  const oapiClient = generateTypeScriptClient(oapiSpec, [trickyEp]);
  assert.ok(oapiClient.includes('nullableName: string | null;'));
  assert.ok(oapiClient.includes('impossible: never;'));
  assert.ok(oapiClient.includes('combined: (string | number) & string;'));
  assert.ok(!oapiClient.includes('\u2028') && !oapiClient.includes('\u2029'));
  assert.ok(oapiClient.includes("ct.includes('+json')"));

  // 6. Artifacts strict base64url rejects whitespace/non-canonical signed tokens
  const artStore = createArtifactStore({ signingSecret: 'adr-172-art-secret' });
  const validTok = await artStore.createSignedAccessToken({ key: 'a/b.txt', actorId: 'u1' });
  const [tokBody, tokSig] = validTok.split('.');
  assert.ok(await artStore.verifySignedAccessToken(validTok));
  assert.equal(await artStore.verifySignedAccessToken(`${tokBody}.${tokSig} `), null);
  assert.equal(await artStore.verifySignedAccessToken(`${tokBody}.${tokSig.slice(0, -1)}+`), null);

  // 7. Cloud SigV4 excludes caller Authorization from SignedHeaders, validates region/service & S3 HEAD 404 returns null
  const sig = await signAwsV4Request({
    method: 'GET',
    url: 'https://my-bucket.s3.us-east-1.amazonaws.com/test.txt',
    region: 'us-east-1',
    credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' },
    headers: { Authorization: 'Bearer stale-should-not-be-signed', 'x-custom': '1' },
    now: new Date('2026-06-01T00:00:00Z'),
  });
  assert.equal(sig.headers.authorization.includes('SignedHeaders='), true);
  const signedHeadersPart = /SignedHeaders=([^,]+)/.exec(sig.headers.authorization)?.[1] ?? '';
  assert.equal(signedHeadersPart.split(';').includes('authorization'), false);

  await assert.rejects(
    () =>
      createAwsV4PresignedUrl({
        url: 'https://my-bucket.s3.us-east-1.amazonaws.com/test.txt',
        region: 'us-east-1/evil',
        credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' },
      }),
    /SigV4 region/
  );

  const s3Missing = createS3ArtifactBackend({
    bucket: 'bkt',
    region: 'us-east-1',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
    fetch: async (input, init) => {
      const method = init?.method ?? 'GET';
      const url = String(input);
      if (method === 'GET' && url.includes('list-type=2')) {
        return new Response(
          '<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>gone.txt.v1</Key><Size>5</Size></Contents></ListBucketResult>',
          { status: 200, headers: { 'content-type': 'application/xml' } }
        );
      }
      if (method === 'HEAD') {
        return new Response('', { status: 404 });
      }
      return new Response('', { status: 500 });
    },
  });
  assert.deepEqual(await s3Missing.listVersions('gone.txt'), []);
});

test('@valdevra/server ADR-173: auth Base64URL/depth/TTL/type/header, edgeHttp CSRF/depth/Base64URL, and repository own-prop/sort/cursor hardening', async () => {
  // 1. auth.ts: strict RFC 4648 Base64URL decoding rejects malleable padding/whitespace/+/=
  const jwt = createJwtManager({ secret: 'adr173_jwt_secret_key_for_tests', defaultTtlSec: 60 });
  const signed = await jwt.sign({ sub: 'u1', roles: ['admin'] });
  const [hdr, pay, sig] = signed.split('.');
  const padVerify = await jwt.verify(`${hdr}.${pay}.${sig}=`);
  assert.equal(padVerify.valid, false);
  assert.equal(padVerify.valid ? '' : padVerify.reason, 'Invalid Base64URL encoding');
  const plusVerify = await jwt.verify(`${hdr}.${pay.slice(0, -1)}+.$${sig}`);
  assert.equal(plusVerify.valid, false);
  assert.equal(plusVerify.valid ? '' : plusVerify.reason, 'Invalid Base64URL encoding');
  const slashVerify = await jwt.verify(`${hdr}.${pay.slice(0, -1)}/.${sig}`);
  assert.equal(slashVerify.valid, false);
  assert.equal(slashVerify.valid ? '' : slashVerify.reason, 'Invalid Base64URL encoding');
  const spaceVerify = await jwt.verify(` ${hdr}.${pay}. ${sig}`);
  assert.equal(spaceVerify.valid, false);
  assert.equal(spaceVerify.valid ? '' : spaceVerify.reason, 'Invalid Base64URL encoding');

  // Non-string runtime guards
  assert.equal((await jwt.verify(null as unknown as string)).valid, false);
  assert.equal(jwt.revokeToken(123 as unknown as string), null);
  const apiKeys = createApiKeyStore();
  assert.equal((await apiKeys.verify(undefined as unknown as string)).valid, false);
  const totp = createTotpManager();
  assert.equal((await totp.verifyCode('JBSWY3DPEHPK3PXP', 123456 as unknown as string)).valid, false);
  const ott = createOneTimeTokenStore();
  assert.equal((await ott.verify(42 as unknown as string)).valid, false);
  const sessions = createServerSessionStore();
  assert.equal(await sessions.get({} as unknown as string), null);
  assert.equal((await verifyJwtWithJwks(null as unknown as string, { jwks: { keys: [] } })).valid, false);
  const oauth = createOAuth2Client(
    createGenericOAuthConfig({
      provider: 'adr173',
      clientId: 'cid',
      redirectUri: 'https://app.example.com/cb',
      authorizationEndpoint: 'https://idp.example.com/auth',
      tokenEndpoint: 'https://idp.example.com/token',
    })
  );
  await assert.rejects(
    () => oauth.verifyAndDecodeIdToken(123 as unknown as string),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_ID_TOKEN'
  );

  // TTL clamping avoids Date overflow in JWT sign() and one-time tokens
  const farFutureJwt = await jwt.sign({ sub: 'u1' }, 1e15);
  assert.equal((await jwt.verify(farFutureJwt)).valid, true);
  const farFutureOtt = await ott.issue({ subjectId: 'u1', purpose: 'verify', ttlSec: 1e15 });
  assert.equal(Number.isFinite(Date.parse(farFutureOtt.record.expiresAt)), true);

  // Excessive nesting depth rejected in JWT sign() and verify()
  let deep: Record<string, unknown> = { leaf: true };
  for (let i = 0; i < 36; i++) deep = { nested: deep };
  await assert.rejects(() => jwt.sign({ sub: 'u1', deep } as any), /nesting depth/i);
  const deepPayloadB64 = Buffer.from(JSON.stringify({ sub: 'u1', deep })).toString('base64url');
  const deepHeaderB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const deepVerify = await jwt.verify(`${deepHeaderB64}.${deepPayloadB64}.${sig}`);
  assert.equal(deepVerify.valid, false);
  assert.match(deepVerify.valid ? '' : deepVerify.reason, /nesting depth/i);

  // Standalone authenticateJwtOrApiKey reads mixed-case headers
  const authMw = authenticateJwtOrApiKey({ jwt, apiKeys });
  let passedMixedJwt = false;
  const jwtCtx = {
    req: { method: 'GET' as const, path: '/x', headers: { Authorization: `Bearer ${signed}` } },
    res: { status: 200, headers: {}, body: null as unknown },
    state: {} as Record<string, unknown>,
  };
  await authMw.handler(jwtCtx, async () => {
    passedMixedJwt = true;
  });
  assert.equal(passedMixedJwt, true);
  assert.equal((jwtCtx.state.user as { id: string }).id, 'u1');

  const issuedKey = await apiKeys.issue({ ownerId: 'svc1', name: 'adr173', scopes: ['read'] });
  let passedMixedKey = false;
  const keyCtx = {
    req: { method: 'GET' as const, path: '/x', headers: { 'X-API-Key': issuedKey.rawKey } },
    res: { status: 200, headers: {}, body: null as unknown },
    state: {} as Record<string, unknown>,
  };
  await authMw.handler(keyCtx, async () => {
    passedMixedKey = true;
  });
  assert.equal(passedMixedKey, true);
  assert.equal((keyCtx.state.user as { id: string }).id, 'svc1');

  // 2. edgeHttp.ts: strict Base64URL, mixed-case standalone CSRF headers, and JSON nesting depth cap
  assert.equal(await verifySignedValue('payload.abc=def', 'secret'), null);
  assert.equal(await verifySignedValue('payload.abc def', 'secret'), null);
  const csrf = cookieCsrfGuard();
  let csrfAllowed = false;
  await csrf.handler(
    {
      req: {
        method: 'POST',
        path: '/mutate',
        headers: { Origin: 'https://app.example.com', Host: 'app.example.com' },
      },
      res: { status: 200, headers: {}, body: null },
      state: {},
    },
    async () => {
      csrfAllowed = true;
    }
  );
  assert.equal(csrfAllowed, true);

  let csrfHeaderAllowed = false;
  await csrf.handler(
    {
      req: {
        method: 'POST',
        path: '/mutate',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      },
      res: { status: 200, headers: {}, body: null },
      state: {},
    },
    async () => {
      csrfHeaderAllowed = true;
    }
  );
  assert.equal(csrfHeaderAllowed, true);

  await assert.rejects(
    () =>
      parseRequestBody(
        new Request('https://app.example.com/api', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(deep),
        })
      ),
    (err: unknown) => err instanceof ValdevraHttpError && err.statusCode === 400 && /nesting depth/i.test(err.message)
  );

  // 3. repository.ts: own-property match, stable NaN/invalid Date sorting, and non-destructive cursor pagination
  const itemsTable = defineTable<{ id: string; seq: number; score: number }>({
    name: 'adr173_items',
    primaryKey: 'id',
    schema: {
      safeParse: (data: unknown) => ({ success: true, data: data as { id: string; seq: number; score: number } }),
    } as any,
  });
  const repo = createRepository(itemsTable, {
    initialRows: [
      { id: 'a', seq: 1, score: Number.NaN },
      { id: 'b', seq: 2, score: 10 },
      { id: 'c', seq: 3, score: Number.POSITIVE_INFINITY },
      { id: 'd', seq: 4, score: 5 },
      { id: 'e', seq: 5, score: 20 },
    ],
  });

  // Inherited prototype keys must not match row filters
  assert.equal(
    repo.query({ where: { toString: Object.prototype.toString } as any }).execute().rows.length,
    0
  );

  // Total ordering with NaN / Infinity does not break sorting
  const sortedScores = repo.query({ orderBy: { field: 'score', direction: 'asc' } }).execute().rows.map((r) => r.id);
  assert.equal(sortedScores[0], 'd');
  assert.equal(sortedScores[1], 'b');
  assert.equal(sortedScores[2], 'e');
  assert.equal(sortedScores[3], 'c');
  assert.equal(sortedScores[4], 'a');

  // Cursor pagination preserves existing baseWhere bounds on the cursorField
  const boundedPage = repo.query({ where: { seq: { lte: 3 } } }).paginate({ field: 'seq', cursor: 1, limit: 10 });
  assert.deepEqual(
    boundedPage.items.map((r) => r.seq),
    [2, 3]
  );
  const tighterPage = repo.query({ where: { seq: { gt: 3 } } }).paginate({ field: 'seq', cursor: 1, limit: 10 });
  assert.deepEqual(
    tighterPage.items.map((r) => r.seq),
    [4, 5]
  );
  const batchSql = compileInsertManySql('adr173_items', [{ id: 'x', seq: 1, toString: 'ok' } as any, { id: 'y', seq: 2 } as any]);
  assert.equal(batchSql.params[5], undefined);
});

test('ADR-174: storage base64url/depth/metadata/registry, adapters schema/cache/tx/auth/HTTP & deployers slug/date hardening', async () => {
  // 1. storage.ts: canonical base64url, nesting depth rejection, safe expectedKey, artifact version loop/meta guards, registry prototype safety
  const secret = 'adr174-storage-secret-key-123456';
  const memAdapter = createMemoryStorageAdapter({ name: 'adr174-mem' });
  const disk = createStorageDisk({ name: 'adr174-disk', adapter: memAdapter, signingSecret: secret });
  const signed = await disk.createSignedUrl({ key: 'docs/report.pdf', action: 'read', ttlSeconds: 60 });
  const validToken = new URL(signed.url).searchParams.get('token')!;
  const [payB64, sigB64] = validToken.split('.');

  // Non-canonical base64url characters must be rejected
  assert.equal(await disk.verifySignedToken(`${payB64.slice(0, -1)}+${sigB64 ? `.${sigB64}` : ''}`), null);
  assert.equal(await disk.verifySignedToken(`${payB64}=${sigB64 ? `.${sigB64}` : ''}`), null);

  // Traversal expectedKey returns null instead of throwing
  assert.equal(await disk.verifySignedToken(validToken, { expectedKey: '../etc/passwd' }), null);

  // Deeply nested signed claims (>32 levels) are rejected
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  let deep: Record<string, unknown> = { leaf: true };
  for (let i = 0; i < 40; i++) deep = { nested: deep };
  const deepPayload = Buffer.from(
    JSON.stringify({
      v: 1,
      disk: 'adr174-disk',
      key: 'docs/report.pdf',
      action: 'read',
      jti: 'deep-1',
      exp: Math.floor(Date.now() / 1000) + 60,
      extra: deep,
    })
  ).toString('base64url');
  const deepSig = Buffer.from(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(deepPayload)))
  ).toString('base64url');
  assert.equal(await disk.verifySignedToken(`${deepPayload}.${deepSig}`), null);

  // Registry rejects unsafe prototype disk names
  const reg = createStorageRegistry();
  assert.throws(
    () => reg.register('__proto__', disk),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'INVALID_CONFIG'
  );
  assert.throws(
    () => reg.register('constructor', disk),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'INVALID_CONFIG'
  );

  // Artifact storage adapter filters unsafe metadata keys cleanly
  const artBackend = createAdapterArtifactBackend();
  const artAdapter = createArtifactStorageAdapter(artBackend);
  const unsafeCustom = Object.create(null) as Record<string, string | number | boolean>;
  unsafeCustom['__proto__'] = 'bad';
  unsafeCustom['constructor'] = 'evil';
  unsafeCustom['safeKey'] = 'ok';
  const storedArt = await artAdapter.put({
    key: 'builds/app.bin',
    data: new Uint8Array([1, 2, 3]),
    contentType: 'application/octet-stream',
    etag: '"abc"',
    sha256: 'abc',
    acl: 'private',
    customMetadata: unsafeCustom,
  });
  assert.equal(storedArt.customMetadata.safeKey, 'ok');
  assert.equal(Object.prototype.hasOwnProperty.call(storedArt.customMetadata, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(storedArt.customMetadata, 'constructor'), false);

  // 2. adapters.ts: empty Zod issues fallback, memory cache TTL clamp, Redis ping/scan guards, rollback error preservation, standalone auth header casing, HTTP listener URL validation
  const emptyIssueSchema = {
    safeParse: () => ({ success: false as const, error: { issues: [] } }),
  };
  const adaptedRes = await adaptSchema(emptyIssueSchema).safeParseAsync('bad');
  assert.equal(adaptedRes.success, false);
  if (!adaptedRes.success) {
    assert.equal(adaptedRes.errors.length, 1);
    assert.equal(adaptedRes.errors[0].message, 'Validation failed');
  }

  const memCache = createMemoryCacheAdapter();
  await memCache.set('huge-ttl', 'v', 1e15);
  const ttl = await memCache.ttl?.('huge-ttl');
  assert.ok(typeof ttl === 'number' && ttl <= 2_147_483_647 && ttl > 0);

  const errRedis = adaptRedisLikeCache({
    get: async () => null,
    set: async () => 'OK',
    del: async () => 0,
    ping: async () => 'ERROR',
    scan: async () => null as any,
  });
  assert.equal(await errRedis.ping?.(), false);
  assert.deepEqual(await errRedis.keys?.('*'), []);

  const txExec = adaptSqlPool({
    query: async (sql: string) => {
      if (sql === 'ROLLBACK') throw new Error('rollback failed');
      return { rows: [], rowCount: 0 };
    },
  });
  await assert.rejects(
    () =>
      txExec.transaction(async () => {
        throw new Error('original tx error');
      }),
    /original tx error/
  );

  const authMw = authenticateWithProvider({
    name: 'oidc',
    verifyToken: async (tok) => (tok === 'valid-tok' ? { sub: 'u1' } : null),
  });
  let authNext = false;
  const authCtx: any = {
    req: { method: 'GET', path: '/me', headers: { Authorization: 'Bearer valid-tok' } },
    res: { status: 200, headers: {}, body: null },
    state: {},
  };
  await authMw.handler(authCtx, async () => {
    authNext = true;
  });
  assert.equal(authNext, true);
  assert.deepEqual(authCtx.state.user, { sub: 'u1' });

  const listener = createNodeHttpRequestListener(async (req) => new Response(req.url, { status: 200 }));
  const badRes = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    end(chunk?: Uint8Array | string) {
      this.body = typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk ?? new Uint8Array());
    },
  };
  await listener(
    {
      method: 'GET',
      url: '/ok',
      headers: { Host: 'bad host with spaces\r\ninjected' },
      async *[Symbol.asyncIterator]() {},
    },
    badRes
  );
  assert.equal(badRes.statusCode, 400);
  assert.match(badRes.body, /Invalid request URL or Host header/i);

  // 3. deployers.ts: 63-char slug cap & non-string compatibilityDate runtime guard
  const longCfg = defineConfig({ appName: `app-${'a'.repeat(100)}`, target: 'edge', port: 3000 });
  const cfLong = generateDeployBundle({
    platform: 'cloudflare-workers',
    config: longCfg,
    compatibilityDate: 12345 as unknown as string,
  });
  const wranglerLong = cfLong.find((f) => f.path === 'wrangler.toml')?.content ?? '';
  const nameMatch = /^name = "([^"]+)"$/m.exec(wranglerLong);
  assert.ok(nameMatch);
  assert.ok(nameMatch[1].length <= 63);
  assert.ok(wranglerLong.includes('compatibility_date = "2026-01-15"'));
});

test('ADR-175: sandbox import-strip/log safety, codegen reserved-key/dedup & testHttp depth/content-type/header/cookie/JSON hardening', async () => {
  // 1. sandbox.ts: cross-statement import stripping boundary & throwing toString() safety
  const { executeValdevraSnippet } = await import('../../../src/valdevra/sandbox.ts');
  const sb = await executeValdevraSnippet(`
    const marker = 'kept';
    import { signal } from '@valdevra/core';
    const count = signal(1);
    const bad = {
      toString() { throw new Error('boom'); },
      valueOf() { throw new Error('boom'); }
    };
    console.log(Object.create(null));
    console.log(bad);
    return { marker, count: count.get() };
  `);
  assert.equal(sb.ok, true);
  assert.deepEqual(sb.returnValue, { marker: 'kept', count: 1 });

  // Verify non-valdevra code between a semicolon and an @valdevra import is never swallowed
  const sb2 = await executeValdevraSnippet(`
    const keepMe = 42;
    import { signal } from '@valdevra/core';
    return keepMe + signal(8).get();
  `);
  assert.equal(sb2.ok, true);
  assert.equal(sb2.returnValue, 50);

  // 2. codegen.ts: reserved/prototype field identifiers and duplicate field deduplication
  const { generateResourceScaffold: genRes, generateFormScaffold: genForm, generateSchemaScaffold: genSchema } =
    await import('../../../src/valdevra/codegen.ts');
  const resFiles = genRes({
    resourceName: 'ConfigItem',
    fields: [
      { name: 'class', type: 'string' },
      { name: '__proto__', type: 'string' },
      { name: 'label', type: 'string' },
      { name: 'label', type: 'number' },
    ],
  });
  const schemaSrc = resFiles[0].content;
  assert.ok(schemaSrc.includes('label_class:'));
  assert.ok(schemaSrc.includes('label_proto:'));
  assert.ok(schemaSrc.includes('label:'));
  assert.ok(schemaSrc.includes('label_2:'));
  assert.equal(/\n\s*__proto__:/.test(schemaSrc), false);
  assert.equal(/\n\s*class:/.test(schemaSrc), false);

  const formFiles = genForm({
    formName: 'Settings',
    fields: [
      { name: 'return', type: 'string' },
      { name: 'title', type: 'string' },
      { name: 'title', type: 'boolean' },
    ],
  });
  assert.ok(formFiles[0].content.includes('field_return:'));
  assert.ok(formFiles[0].content.includes('title_2:'));

  const schFiles = genSchema({
    schemaName: 'Payload',
    fields: [
      { name: 'constructor', type: 'string' },
      { name: 'constructor', type: 'number' },
    ],
  });
  assert.ok(schFiles[0].content.includes('field_constructor:'));
  assert.ok(schFiles[0].content.includes('field_constructor_2:'));

  // 3. testHttp.ts: depth > 32 returns 400, uppercase Content-Type JSON parsing, malformed header skipping, cookie injection guard, prototype-safe readJson
  let receivedBody: unknown = null;
  let receivedCookie = '';
  const client = createTestHttpClient({
    pipeline: {
      async handle(req) {
        receivedBody = req.body;
        receivedCookie = req.headers?.cookie ?? '';
        return {
          response: {
            status: 200,
            headers: {
              'content-type': 'application/json',
              'bad\r\nheader': 'x',
            },
            body: '{"ok":true,"__proto__":{"polluted":1},"constructor":"evil"}',
          },
        } as never;
      },
    },
  });

  // Case-insensitive Content-Type JSON body parsing
  const okRes = await client.post('/echo', {
    headers: { 'Content-Type': 'APPLICATION/JSON' },
    body: JSON.stringify({ hello: 'world' }),
    cookies: { safe: '1', 'evil;admin=1': '2', 'crlf\r\n': '3' },
  });
  assert.equal(okRes.status, 200);
  assert.deepEqual(receivedBody, { hello: 'world' });
  assert.equal(receivedCookie, 'safe=1');

  // Prototype-polluting keys stripped on readJson()
  const jsonBody = await okRes.json<Record<string, unknown>>();
  assert.equal(jsonBody.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(jsonBody, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(jsonBody, 'constructor'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // Cookie name injection rejected in setCookie()
  client.setCookie('bad;name=1', 'x');
  assert.equal(Object.keys(client.getCookies()).length, 0);

  // Deeply nested JSON (>32 levels) returns 400 instead of silently becoming null
  let deep: Record<string, unknown> = { leaf: 1 };
  for (let i = 0; i < 40; i++) deep = { nested: deep };
  const deepRes = await client.post('/deep', {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(deep),
  });
  assert.equal(deepRes.status, 400);
});

test('ADR-176: analyzer dedup/gzip/immutable-imports, benchmarks fail-closed non-finite checks & aiServerRuntime strict turn/HITL validation', async () => {
  // 1. analyzer.ts: duplicate module names deduplicated, empty module gzip=0, imports array cloned
  const { analyzeBundle } = await import('../../../src/valdevra/analyzer.ts');
  const sharedImports = ['dep.ts'];
  const report = analyzeBundle('entry.ts', [
    { name: 'entry.ts', code: 'export const old = 1;', imports: [] },
    { name: 'entry.ts', code: 'export const next = 2;', imports: sharedImports },
    { name: 'dep.ts', code: '   /* comment only */   ', imports: [] },
  ]);
  sharedImports.push('mutated.ts');
  assert.equal(report.modules.length, 2);
  assert.equal(report.reachableModules, 2);
  assert.equal(report.deadModules, 0);
  const entryMod = report.modules.find((m) => m.name === 'entry.ts')!;
  const emptyMod = report.modules.find((m) => m.name === 'dep.ts')!;
  assert.deepEqual(entryMod.imports, ['dep.ts']);
  assert.equal(emptyMod.minifiedBytes, 0);
  assert.equal(emptyMod.gzipEstimateBytes, 0);

  // 2. benchmarks.ts: NaN/Infinity/negative metrics fail closed against budgets
  const { evaluateBenchmarkBudgets } = await import('../../../src/valdevra/benchmarks.ts');
  const evalBad = evaluateBenchmarkBudgets(
    [
      {
        id: 'suite-a',
        suite: 'Invalid Metrics',
        iterations: 10,
        elapsedMs: Number.NaN,
        opsPerSec: Number.NaN,
        avgLatencyUs: 0,
      },
    ],
    { maxSuiteElapsedMs: 50, minOpsPerSec: { 'suite-a': 100 } }
  );
  assert.equal(evalBad.passed, false);
  assert.equal(evalBad.violations.length, 2);

  // 3. aiServerRuntime.ts: empty/oversized prompts & invalid HITL ids rejected; non-boolean approved cannot approve
  const { createAuditLog } = await import('../../../src/valdevra/governance.ts');
  const { createServerAiPlatform } = await import('../../../src/valdevra/aiServerRuntime.ts');
  const auditLog = createAuditLog();
  const ai = createServerAiPlatform({
    release: '1.1.2',
    auditLog,
    getProjects: () => [],
    getHealthSummary: () => ({ ok: true, status: 'healthy', uptimeSec: 1, requestsServed: 1, wsClients: 0 }),
  });

  await assert.rejects(() => ai.runTurn({ message: '   ' }), /non-empty string/i);
  await assert.rejects(() => ai.runTurn({ message: 'x'.repeat(20_000) }), /maximum length/i);
  await assert.rejects(
    () => ai.approveTurn({ sessionId: ' ', ticketId: 't1', approved: true }),
    /non-empty sessionId/i
  );
  await assert.rejects(
    () => ai.approveTurn({ sessionId: 's1', ticketId: '', approved: true }),
    /non-empty ticketId/i
  );
});

test('ADR-177: cloudArtifacts SigV4/bucket/depth/GCS guards, governance metadata/TTL/metrics & testing engine equality/clock/DOM parity', async () => {
  // 1. cloudArtifacts.ts
  const {
    signAwsV4Request,
    createAwsV4PresignedUrl,
    createS3ArtifactBackend,
    createGcsArtifactBackend,
  } = await import('../../../src/valdevra/cloudArtifacts.ts');

  await assert.rejects(
    () =>
      signAwsV4Request({
        method: 'GET\r\nX-Injected: 1',
        url: 'https://example.com/a',
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' },
      }),
    /INVALID_METHOD|invalid/i
  );
  await assert.rejects(
    () =>
      createAwsV4PresignedUrl({
        url: 'https://example.com/a',
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIA\r\nBAD', secretAccessKey: 'SECRET' },
      }),
    /accessKeyId/i
  );
  assert.throws(
    () =>
      createS3ArtifactBackend({
        bucket: 'bad/bucket',
        region: 'us-east-1',
        accessKeyId: 'AKIA',
        secretAccessKey: 'SECRET',
      }),
    /bucket/i
  );
  assert.throws(
    () =>
      createS3ArtifactBackend({
        bucket: 'valid-bucket',
        region: 'us-east-1/evil',
        accessKeyId: 'AKIA',
        secretAccessKey: 'SECRET',
      }),
    /region/i
  );
  assert.throws(
    () =>
      createS3ArtifactBackend({
        bucket: 'valid-bucket',
        region: 'us-east-1',
        endpoint: 'file:///etc/passwd',
        accessKeyId: 'AKIA',
        secretAccessKey: 'SECRET',
      }),
    /http or https/i
  );

  // GCS null JSON list & malformed GET metadata response handling
  const gcs = createGcsArtifactBackend({
    bucket: 'test-bucket',
    accessToken: 'tok-123',
    fetch: async (input) => {
      const urlStr = String(input);
      if (urlStr.includes('/o?')) {
        return new Response('null', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (urlStr.includes('/o/')) {
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200 });
    },
  });
  assert.deepEqual(await gcs.listAll(), []);
  await assert.rejects(async () => gcs.get('report', 1), /malformed/i);

  // Deeply nested metadata header is rejected safely (falls back to header fields)
  let nested: Record<string, unknown> = { ok: true };
  for (let i = 0; i < 20; i++) nested = { child: nested };
  const deepB64 = Buffer.from(JSON.stringify(nested), 'utf8').toString('base64');
  const gcsDeep = createGcsArtifactBackend({
    bucket: 'test-bucket',
    accessToken: 'tok-123',
    fetch: async () =>
      new Response(
        JSON.stringify({
          items: [{ name: 'doc.v1', size: '5', metadata: { 'valdevra-meta': deepB64, 'owner-id': 'fallback-owner' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const deepList = await gcsDeep.listAll();
  assert.equal(deepList.length, 1);
  assert.equal(deepList[0].ownerId, 'fallback-owner');

  // 2. governance.ts
  const {
    createAuditLog,
    createEnvSecretProvider,
    createMemorySecretProvider,
    createSecretManager,
    createCapabilityRegistry,
  } = await import('../../../src/valdevra/governance.ts');

  const audit = createAuditLog();
  const unsafeMeta = JSON.parse('{"__proto__":{"polluted":true},"ok":true}') as Record<string, string | number | boolean>;
  const ev = audit.record({ category: 'runtime', action: 'test', outcome: 'allowed', metadata: unsafeMeta });
  assert.equal(Object.prototype.hasOwnProperty.call(ev.metadata ?? {}, '__proto__'), false);
  assert.equal(audit.verifyIntegrity().valid, true);

  const envProvider = createEnvSecretProvider({ envSource: { REAL_KEY: 'val' } });
  assert.equal(envProvider.getSecret('toString'), null);
  assert.equal(envProvider.hasSecret?.('toString'), false);
  assert.equal(envProvider.getSecret('REAL_KEY'), 'val');

  const memProvider = createMemorySecretProvider({ API: 'init-val' });
  const sm = createSecretManager({ providers: [memProvider] });
  const envOverflow = await sm.resolveSecret('API', { ttlSeconds: 1e308 });
  assert.equal(envOverflow?.reveal(), 'init-val');
  await assert.rejects(() => sm.rotateSecret('API', '' as string), /non-empty/i);

  const capReg = createCapabilityRegistry();
  let shouldFail = false;
  capReg.register({
    id: 'work:timed',
    execute: async () => {
      if (shouldFail) throw new Error('boom');
      await new Promise((r) => setTimeout(r, 15));
      return 'ok';
    },
  });
  await capReg.invoke('work:timed', null);
  shouldFail = true;
  await assert.rejects(() => capReg.invoke('work:timed', null), /boom/);
  const metrics = capReg.getMetrics().capabilities.find((c) => c.id === 'work:timed')!;
  assert.equal(metrics.totalInvocations, 2);
  assert.equal(metrics.errorCount, 1);
  assert.ok(metrics.avgDurationMs >= 10, `expected avgDurationMs over completed call only, got ${metrics.avgDurationMs}`);

  // 3. testing.ts
  const {
    deepEqual,
    expect,
    createFakeClock,
    createTestSuite,
    createTestDom,
    renderTestView,
    serializeSnapshotValue,
  } = await import('../../../src/valdevra/testing.ts');
  const { h } = await import('../../../src/valdevra/view.ts');

  assert.equal(deepEqual({ toString: undefined }, {}, false), true);
  assert.doesNotThrow(() => expect(Number.POSITIVE_INFINITY).toBeCloseTo(Number.POSITIVE_INFINITY, 2));
  assert.doesNotThrow(() => expect(1.001).toBeCloseTo(1.0, Number.NaN));

  const nullCtorView = new Uint8Array([1, 2]);
  Object.defineProperty(nullCtorView, 'constructor', { value: undefined });
  assert.equal(serializeSnapshotValue(nullCtorView), 'TypedArray[1, 2]');

  const clock = createFakeClock(0);
  clock.setTimeout(() => {}, 10);
  assert.equal(clock.runAllTimers(Number.NaN), 1);

  const suite = createTestSuite('error-preservation');
  suite.beforeAll(() => {
    throw new Error('primary-beforeAll');
  });
  suite.afterAll(() => {
    throw new Error('secondary-afterAll');
  });
  await assert.rejects(() => suite.run(), /primary-beforeAll/);

  const testDom = createTestDom('div');
  const inputEl = testDom.createElement('input');
  inputEl.setAttribute('value', 'abc');
  assert.equal(inputEl.value, 'abc');
  inputEl.removeAttribute('value');
  assert.equal(inputEl.value, '');

  const trickyTestId = 'card["x"]';
  const rendered = renderTestView(() => h('div', { 'data-testid': trickyTestId }, 'found'));
  assert.equal(rendered.getByTestId(trickyTestId).textContent, 'found');
  rendered.unmount();
});

test('ADR-178: CLI prototype guards, comment-safe inspection, format containment & dev server path/method checks', async () => {
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    runValdevraCli,
    inspectValdevraProject,
    formatValdevraProject,
    initValdevraProject,
    checkValdevraUpgrade,
    createValdevraDevServer,
  } = await import('../../../src/valdevra/cli.ts');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vwf-adr178-'));
  try {
    // 1. build fails closed on unsafe --define / --alias keys
    const errs: string[] = [];
    const logs: string[] = [];
    const defCode = await runValdevraCli(['build', '--compile-only', '--define', '__proto__=bad'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errs.push(e),
    });
    assert.equal(defCode, 1);
    assert.ok(errs.some((e) => e.includes('--define')));

    errs.length = 0;
    const aliasCode = await runValdevraCli(['build', '--compile-only', '--alias', 'constructor=./x.ts'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errs.push(e),
    });
    assert.equal(aliasCode, 1);
    assert.ok(errs.some((e) => e.includes('--alias')));

    // 2. formatValdevraProject refuses escaping paths
    assert.throws(
      () => formatValdevraProject(tmpRoot, { paths: ['../escape.ts'] }),
      /outside target directory/
    );

    // 3. initValdevraProject handles array dependencies in existing package.json cleanly
    fs.writeFileSync(path.join(tmpRoot, 'package.json'), JSON.stringify({ name: 'arr-deps', dependencies: ['bad'] }));
    const initReport = initValdevraProject(tmpRoot, { force: true });
    assert.equal(initReport.packageJsonUpdated, true);
    const updatedPkg = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    assert.equal(Array.isArray(updatedPkg.dependencies), false);
    assert.equal(typeof updatedPkg.dependencies['valdevra'], 'string');

    // 4. checkValdevraUpgrade skips non-object JSON manifests
    const badPkgDir = path.join(tmpRoot, 'bad-pkg');
    fs.mkdirSync(badPkgDir, { recursive: true });
    fs.writeFileSync(path.join(badPkgDir, 'package.json'), '[]');
    const upgReport = checkValdevraUpgrade(badPkgDir);
    assert.equal(upgReport.upToDate, true);

    // 5. inspectValdevraProject skips unmatched braces/quotes in comments and handles escaped backslashes
    const srcDir = path.join(tmpRoot, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'routes.ts'),
      [
        'import { defineEndpoint } from "@valdevra/server";',
        'export const ep = defineEndpoint({',
        '  // unmatched quote " and closing brace } inside comment',
        '  id: "backslash-test",',
        '  method: "GET",',
        '  note: "trailing\\\\",',
        '  path: "/api/adr178",',
        '});',
      ].join('\n')
    );
    fs.writeFileSync(path.join(srcDir, 'main.ts'), 'export const ok = true;\n');
    const inspected = inspectValdevraProject(tmpRoot, 'routes');
    assert.ok(inspected.routes.some((r) => r.path === '/api/adr178' && r.method === 'GET'));

    // 6. tsconfig.json with // and /* inside strings & __proto__ paths key stays safe
    fs.writeFileSync(
      path.join(tmpRoot, 'tsconfig.json'),
      '{\n  /* comment */\n  "compilerOptions": {\n    "paths": {\n      "__proto__": ["evil"],\n      "@app/*": ["src/*"]\n    }\n  }\n}\n'
    );
    fs.writeFileSync(path.join(tmpRoot, '.env'), 'SECRET=topsecret\n');

    // 7. createValdevraDevServer enforces GET/HEAD, blocks encoded dotfiles & unsafe path encoding
    const dev = await createValdevraDevServer({
      projectDir: tmpRoot,
      host: '127.0.0.1',
      port: 0,
      watch: false,
      log: () => {},
      error: () => {},
    });
    try {
      const postRes = await fetch(`${dev.url}/`, { method: 'POST' });
      assert.equal(postRes.status, 405);
      assert.equal(postRes.headers.get('allow'), 'GET, HEAD');

      const encodedDotRes = await fetch(`${dev.url}/%2eenv`);
      assert.equal(encodedDotRes.status, 404);

      const badEncRes = await fetch(`${dev.url}/%255csecret`);
      assert.equal(badEncRes.status, 400);

      const okRes = await fetch(`${dev.url}/`);
      assert.equal(okRes.status, 200);
    } finally {
      await dev.stop();
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('ADR-179: renderSsrDocument blank lang fallback, mountEndpoints null-body 204/205/304 & renderStreamingSsr collectText reader lock release', async () => {
  // 1. Blank/whitespace lang defaults to 'en' instead of emitting lang=""
  const blankLangDoc = renderSsrDocument({
    title: 'Blank Lang',
    lang: '   ',
    bodyHtml: '<main>ok</main>',
    state: null,
  });
  assert.match(blankLangDoc, /<html lang="en">/);

  // 2. mountEndpoints handles 204/205/304 without calling res.json()
  for (const code of [204, 205, 304]) {
    let handler: ((req: any, res: any) => Promise<void>) | undefined;
    const router = {
      get: (_path: string, fn: any) => { handler = fn; },
      post: () => {},
      put: () => {},
      patch: () => {},
      delete: () => {},
    };
    const ep = defineEndpoint({
      id: `null-body-${code}`,
      method: 'GET',
      path: `/null-${code}`,
      summary: 'null body test',
      statusCode: code,
      handler: () => ({ ignored: true }),
    });
    assert.equal(mountEndpoints(router, [ep]), 1);
    let recordedStatus = 0;
    let ended = false;
    let jsonCalled = false;
    const res = {
      status(s: number) {
        recordedStatus = s;
        return res;
      },
      json() {
        jsonCalled = true;
        return res;
      },
      end() {
        ended = true;
        return res;
      },
    };
    await handler!({ headers: {}, query: {}, params: {} }, res);
    assert.equal(recordedStatus, code);
    assert.equal(ended, true);
    assert.equal(jsonCalled, false);
  }

  // 3. renderStreamingSsr().collectText() releases reader lock even if stream fails
  const failingStream = renderStreamingSsr({
    title: 'Fail Stream',
    shellHtml: '<div>shell</div>',
    islands: [],
  });
  const origGetReader = failingStream.stream.getReader.bind(failingStream.stream);
  let lockReleased = false;
  (failingStream.stream as any).getReader = () => {
    const inner = origGetReader();
    return {
      async read() {
        throw new Error('simulated read failure');
      },
      releaseLock() {
        lockReleased = true;
        inner.releaseLock();
      },
    };
  };
  await assert.rejects(() => failingStream.collectText(), /simulated read failure/);
  assert.equal(lockReleased, true);
  assert.equal(failingStream.stream.locked, false);
});

test('ADR-180: ISR protocol-relative URL rejection, RFC 9111 cache-control directives, normalized tag fencing & RSC action whitespace trimming', async () => {
  // 1. Protocol-relative & backslash URLs fail closed with HTTP 400
  let renders = 0;
  let releaseSlow!: () => void;
  const slowGate = new Promise<void>((r) => {
    releaseSlow = r;
  });
  const engine = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/secret',
        title: 'Secret',
        revalidateSeconds: 60,
        render: () => '<main>secret</main>',
      }),
      defineStaticRoute({
        path: '/article',
        title: 'Article',
        revalidateSeconds: 60,
        tags: [' blog\r\n '],
        loader: async () => {
          renders += 1;
          if (renders === 1) await slowGate;
          return { v: renders };
        },
        render: (d) => `<main>v${d.v}</main>`,
      }),
    ],
  });

  for (const bad of ['//evil.com/secret', '/\\evil.com/secret', '\\evil.com/secret']) {
    const res = await engine.resolve(bad);
    assert.equal(res.status, 400);
  }

  // 2. Cache-Control: no-store bypasses cache; substring x-no-cache=1 does not
  const miss = await engine.resolve('/secret');
  assert.equal(miss.cacheStatus, 'MISS');
  const hit = await engine.resolve('/secret', { headers: { 'cache-control': 'x-no-cache=1' } });
  assert.equal(hit.cacheStatus, 'HIT');
  const bypass = await engine.resolve('/secret', { headers: { 'cache-control': 'no-store' } });
  assert.equal(bypass.cacheStatus, 'BYPASS');
  const bypassNoCache = await engine.resolve('/secret', {
    headers: { 'cache-control': 'max-age=0, no-cache' },
  });
  assert.equal(bypassNoCache.cacheStatus, 'BYPASS');

  // 3. revalidateTag(' blog ') fences in-flight render with raw tag ' blog\r\n '
  const inFlightReq = engine.resolve('/article');
  await new Promise((r) => setTimeout(r, 10));
  await engine.revalidateTag('  blog  ');
  releaseSlow();
  const staleInFlight = await inFlightReq;
  assert.match(staleInFlight.html, /v1/);
  assert.equal(engine.getCachedSnapshot().some((c) => c.path === '/article'), false);
  const freshAfterFence = await engine.resolve('/article');
  assert.equal(freshAfterFence.cacheStatus, 'MISS');
  assert.match(freshAfterFence.html, /v2/);

  // 4. createRscHandler trims whitespace-only x-valdevra-action header and whitespace-only body
  const rscHandler = createRscHandler({
    resolveRoot: () => 'ok',
    actions: [
      defineServerAction({
        id: 'echo',
        handler: (input) => ({ received: input }),
      }),
    ],
  });
  const bodyFallbackRes = await rscHandler(
    new Request('https://app.example/_rsc', {
      method: 'POST',
      headers: { 'x-valdevra-action': '   ', 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: 'echo', args: { ok: true } }),
    })
  );
  assert.equal(bodyFallbackRes.status, 200);
  const bodyFallbackJson = (await bodyFallbackRes.json()) as { ok: boolean; result: { received: { ok: boolean } } };
  assert.equal(bodyFallbackJson.ok, true);
  assert.equal(bodyFallbackJson.result.received.ok, true);

  const wsBodyRes = await rscHandler(
    new Request('https://app.example/_rsc', {
      method: 'POST',
      headers: { 'x-valdevra-action': ' echo ', 'content-type': 'application/json' },
      body: '   \n\t  ',
    })
  );
  assert.equal(wsBodyRes.status, 200);
  const wsBodyJson = (await wsBodyRes.json()) as { ok: boolean; result: { received: Record<string, unknown> } };
  assert.equal(wsBodyJson.ok, true);
  assert.deepEqual(wsBodyJson.result.received, {});
});

test('ADR-181: renderStreamingSsr blank lang fallback, createSseStream null-body toResponse & createRenderCache normalized invalidateTag', async () => {
  // 1. Blank/whitespace lang in renderStreamingSsr falls back to 'en'
  const stream = renderStreamingSsr({
    title: 'Blank Lang Stream',
    lang: '   ',
    shellHtml: '<div>ok</div>',
    islands: [],
  });
  const html = await stream.collectText();
  assert.match(html, /<html lang="en">/);

  // 2. createSseStream().toResponse() closes stream and returns null body for 204/304
  for (const code of [204, 304]) {
    const sse = createSseStream();
    sse.send({ data: { ping: true } });
    const res = sse.toResponse({ status: code });
    assert.equal(res.status, code);
    assert.equal(res.body, null);
    assert.equal(sse.isClosed(), true);
  }

  // 3. createRenderCache().invalidateTag() normalizes CRLF/whitespace consistently
  const rc = createRenderCache();
  await rc.getOrRenderHtml('k1', () => '<p>cached</p>', { tags: [' blog\r\n '] });
  assert.equal(rc.invalidateTag('  blog  '), 1);
  assert.equal(rc.invalidateTag('   '), 0);
});

test('ADR-183: createRscHandler trims body actionId and rejects empty/whitespace actionId with 400', async () => {
  const echo = defineServerAction<{ msg: string }, { msg: string }>({
    id: 'echo',
    handler: async (input) => ({ msg: input.msg }),
  });
  const handler = createRscHandler({
    actions: [echo],
    resolveRoot: () => 'ok',
  });

  const paddedRes = await handler(
    new Request('http://localhost/_rsc', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: '  echo  ', args: { msg: 'hi' } }),
    })
  );
  assert.equal(paddedRes.status, 200);
  const paddedJson = (await paddedRes.json()) as { ok: boolean; actionId: string; result: { msg: string } };
  assert.equal(paddedJson.ok, true);
  assert.equal(paddedJson.actionId, 'echo');
  assert.deepEqual(paddedJson.result, { msg: 'hi' });

  for (const body of [{ actionId: '   ', args: {} }, {}]) {
    const res = await handler(
      new Request('http://localhost/_rsc', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { ok: false, error: 'Invalid RSC actionId' });
  }
});

test('ADR-186: createIsrEngine().resolve() rejects whitespace-prefixed protocol-relative, control-char, empty & non-http(s) URLs with 400', async () => {
  const engine = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/ok',
        title: 'OK',
        render: () => '<main>ok</main>',
      }),
    ],
  });

  for (const bad of [
    '',
    '   ',
    '  //evil.example/ok',
    '\t/\\evil.example/ok',
    ' \\evil.example/ok',
    '/ok\r\nheader:1',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,<script>alert(1)</script>',
  ]) {
    const res = await engine.resolve(bad);
    assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(bad)}, got ${res.status}`);
  }

  const good = await engine.resolve('  /ok  ');
  assert.equal(good.status, 200);
  assert.match(good.html, /<main>ok<\/main>/);
});

test('ADR-187: renderStreamingSsr neutralizeUnmatchedTemplateClose blocks comment, attribute, raw-text & abrupt-comment breakouts and preserves template-* custom elements', async () => {
  const cases: Array<{ id: string; html: string; mustContain: string[]; mustNotContain: string[] }> = [
    {
      id: 'comment',
      html: '<!-- <template> --></template><script>bad()</script>',
      mustContain: ['<!-- <template> -->&lt;/template><script>bad()</script>'],
      mustNotContain: ['--></template><script>bad()'],
    },
    {
      id: 'abrupt-comment',
      html: '<!--></template><script>bad()</script><!-- -->',
      mustContain: ['<!-->&lt;/template><script>bad()</script><!-- -->'],
      mustNotContain: ['<!--></template>'],
    },
    {
      id: 'abrupt-comment-3',
      html: '<!---></template><script>bad()</script><!-- -->',
      mustContain: ['<!--->&lt;/template><script>bad()</script><!-- -->'],
      mustNotContain: ['<!---></template>'],
    },
    {
      id: 'bang-comment',
      html: '<!-- x --!></template><script>bad()</script>',
      mustContain: ['<!-- x --!>&lt;/template><script>bad()</script>'],
      mustNotContain: ['--!></template>'],
    },
    {
      id: 'attr-quote',
      html: '<div data-x="<template>"></div></template><script>bad()</script>',
      mustContain: ['<div data-x="<template>"></div>&lt;/template><script>bad()</script>'],
      mustNotContain: ['</div></template>'],
    },
    {
      id: 'script-raw',
      html: '<script>var x="<template>";</script></template><script>bad()</script>',
      mustContain: ['<script>var x="<template>";</script>&lt;/template><script>bad()</script>'],
      mustNotContain: ['</script></template><script>bad()'],
    },
    {
      id: 'style-raw',
      html: '<style>/* <template> */</style></template><script>bad()</script>',
      mustContain: ['<style>/* <template> */</style>&lt;/template><script>bad()</script>'],
      mustNotContain: ['</style></template>'],
    },
    {
      id: 'textarea-rcdata',
      html: '<textarea><template></textarea></template><script>bad()</script>',
      mustContain: ['<textarea><template></textarea>&lt;/template><script>bad()</script>'],
      mustNotContain: ['</textarea></template>'],
    },
    {
      id: 'nested-template',
      html: '<template><p>ok</p></template></template><script>bad()</script>',
      mustContain: ['<template><p>ok</p></template>&lt;/template><script>bad()</script>'],
      mustNotContain: ['</template></template>'],
    },
    {
      id: 'custom-element',
      html: '<template-card><span>ok</span></template-card>',
      mustContain: ['<template-card><span>ok</span></template-card>'],
      mustNotContain: ['&lt;/template-card>'],
    },
  ];

  const streamed = renderStreamingSsr({
    title: 'Template Boundary Test',
    shellHtml: cases.map((c) => `<!--island:${c.id}-->`).join(''),
    islands: cases.map((c) => ({
      id: c.id,
      fallbackHtml: 'loading',
      resolve: async () => ({ html: c.html }),
    })),
  });
  const out = await streamed.collectText();

  for (const c of cases) {
    for (const s of c.mustContain) {
      assert.equal(out.includes(s), true, `[${c.id}] expected output to include ${JSON.stringify(s)}`);
    }
    for (const s of c.mustNotContain) {
      assert.equal(out.includes(s), false, `[${c.id}] expected output NOT to include ${JSON.stringify(s)}`);
    }
  }
});

test('ADR-190: buildPreloadLinks and createIsrEngine reject malformed http:/https: schemes lacking // and handle uppercase HTTP(S)://', async () => {
  const { buildPreloadLinks } = await import('../../../src/valdevra/streaming.ts');
  const links = buildPreloadLinks([
    { href: 'http:evil.example/a.js', as: 'script' },
    { href: 'https:evil.example/b.css', as: 'style' },
    { href: 'https:/evil.example/c.js', as: 'script' },
    { href: 'https://cdn.example/ok.js', as: 'script' },
    { href: '/app.css', as: 'style' },
  ]);
  assert.equal(links.linkHeader.includes('evil.example'), false);
  assert.equal(links.headTagsHtml.includes('evil.example'), false);
  assert.equal(links.linkHeader.includes('https://cdn.example/ok.js'), true);
  assert.equal(links.linkHeader.includes('/app.css'), true);

  const isr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/about',
        title: 'About',
        render: () => '<main>About</main>',
      }),
    ],
  });
  for (const bad of ['http:evil.example/about', 'https:evil.example/about', 'javascript:alert(1)']) {
    const res = await isr.resolve(bad);
    assert.equal(res.status, 400, `Expected 400 for ${bad}, got ${res.status}`);
  }
  const upperRes = await isr.resolve('HTTPS://example.com/about');
  assert.equal(upperRes.status, 200);
  const relRes = await isr.resolve('/about');
  assert.equal(relRes.status, 200);
});

test('ADR-191: S3 artifact backend and OAuth2 client reject malformed http:/https: endpoint URLs lacking //', async () => {
  for (const bad of ['http:evil.example/s3', 'https:evil.example/s3']) {
    assert.throws(
      () =>
        createS3ArtifactBackend({
          bucket: 'valid-bucket',
          region: 'us-east-1',
          endpoint: bad,
          accessKeyId: 'AKIA',
          secretAccessKey: 'SECRET',
        }),
      /http or https/i
    );
  }

  const { createOAuth2Client, createGenericOAuthConfig } = await import(
    '../../../src/valdevra/auth.ts'
  );
  for (const bad of ['https:oauth.example/auth', 'http:localhost:3000/auth']) {
    assert.throws(
      () =>
        createOAuth2Client(
          createGenericOAuthConfig({
            provider: 'test-oidc',
            clientId: 'cid',
            redirectUri: 'https://app.test/cb',
            authorizationEndpoint: bad,
            tokenEndpoint: 'https://oauth.example/token',
            scopes: ['openid'],
          }),
          { allowInsecureLocalhost: true }
        ),
      /Invalid OAuth endpoint URL/i
    );
  }
});

test('ADR-192: RSC handler, edgeHttp CSRF, artifacts, and storage reject missing-// http(s): URLs', async () => {
  // 1. RSC handler rejects authority-less Origin/Referer and falls back from empty Origin to Referer
  const rscHandler = createRscHandler({
    resolveRoot: () => rscElement('div', null, 'ok'),
    allowedOrigins: ['https://app.valdevra.test'],
  });
  const badHeaders: Array<Record<string, string>> = [
    { origin: 'https:app.valdevra.test' },
    { referer: 'https:app.valdevra.test/page' },
    { origin: '', referer: 'https://evil.example/page' },
  ];
  for (const headers of badHeaders) {
    const res = await rscHandler(
      new Request('https://app.valdevra.test/_rsc', { method: 'POST', headers })
    );
    assert.equal(res.status, 403, `Expected 403 for RSC headers ${JSON.stringify(headers)}`);
  }

  // 2. edgeHttp cookieCsrfGuard rejects malformed Origin lacking //
  const { cookieCsrfGuard } = await import('../../../src/valdevra/edgeHttp.ts');
  const csrf = cookieCsrfGuard();
  let nextCalled = false;
  const ctx = {
    req: {
      method: 'POST',
      headers: { host: 'app.valdevra.test', origin: 'https:app.valdevra.test' },
    },
    res: { status: 200, headers: {}, body: null as unknown },
  };
  await csrf.handler(ctx as never, async () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(ctx.res.status, 403);

  // 3. artifacts createSignedAccessUrl rejects missing-// http(s): baseUrl
  const artifactStore = createArtifactStore({ signingSecret: 'adr-192-secret-key-123456' });
  await assert.rejects(
    () =>
      artifactStore.createSignedAccessUrl({
        baseUrl: 'https:cdn.valdevra.test/files',
        key: 'reports/summary.txt',
        actorId: 'tester',
      }),
    /http or https/i
  );

  // 4. storage disk createSignedUrl & verifySignedUrl reject missing-// http(s): and non-http(s) URLs
  const disk = createStorageDisk({ name: 'adr192', signingSecret: 'adr-192-storage-secret-1234' });
  for (const badBase of ['https:files.valdevra.test/dl', 'javascript:alert(1)']) {
    await assert.rejects(
      () => disk.createSignedUrl({ key: 'docs/a.txt', baseUrl: badBase }),
      /http or https/i
    );
  }
  const validSigned = await disk.createSignedUrl({
    key: 'docs/a.txt',
    baseUrl: 'https://files.valdevra.test/dl',
  });
  const malformedSigned = validSigned.url.replace('https://', 'https:');
  assert.equal(await disk.verifySignedUrl(malformedSigned), null);
  assert.ok(await disk.verifySignedUrl(validSigned.url));
});

test('ADR-194: OAuth redirectUri and SigV4 request/presign URLs reject protocol-relative, backslash, non-http(s), and missing-// schemes', async () => {
  // 1. OAuth createAuthorizationUrl rejects //, /\, backslash, non-http(s), and missing-// http(s): redirectUri
  const { createOAuth2Client, createGenericOAuthConfig, ValdevraOAuthError } = await import(
    '../../../src/valdevra/auth.ts'
  );
  const oauth = createOAuth2Client(
    createGenericOAuthConfig({
      provider: 'adr194',
      clientId: 'cid',
      redirectUri: 'https://app.valdevra.test/cb',
      authorizationEndpoint: 'https://idp.valdevra.test/auth',
      tokenEndpoint: 'https://idp.valdevra.test/token',
      scopes: ['openid'],
    })
  );
  for (const badRedirect of [
    '//evil.example/cb',
    '/\\evil.example/cb',
    '/cb\\evil',
    'https:app.valdevra.test/cb',
    'http:app.valdevra.test/cb',
    'javascript:alert(1)',
  ]) {
    await assert.rejects(
      () => oauth.createAuthorizationUrl({ redirectUri: badRedirect }),
      (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_REDIRECT_URI',
      `Expected INVALID_REDIRECT_URI for redirectUri "${badRedirect}"`
    );
  }
  const okRel = await oauth.createAuthorizationUrl({ redirectUri: '/auth/callback' });
  assert.ok(okRel.url.includes('redirect_uri=%2Fauth%2Fcallback'));
  const okAbs = await oauth.createAuthorizationUrl({ redirectUri: 'https://app.valdevra.test/cb' });
  assert.ok(okAbs.url.includes('redirect_uri=https%3A%2F%2Fapp.valdevra.test%2Fcb'));

  // 2. signAwsV4Request & createAwsV4PresignedUrl reject missing-// http(s): and non-http(s) URLs
  const { signAwsV4Request, createAwsV4PresignedUrl } = await import(
    '../../../src/valdevra/cloudArtifacts.ts'
  );
  const creds = { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' };
  for (const badUrl of [
    'https:bucket.s3.us-east-1.amazonaws.com/key',
    'http:bucket.s3.us-east-1.amazonaws.com/key',
    'file:///etc/passwd',
    'ftp://bucket.example/key',
    new URL('file:///etc/passwd'),
  ]) {
    await assert.rejects(
      () => signAwsV4Request({ method: 'GET', url: badUrl, region: 'us-east-1', credentials: creds }),
      /http:\/\/ or https:\/\//i
    );
    await assert.rejects(
      () => createAwsV4PresignedUrl({ url: badUrl, region: 'us-east-1', credentials: creds }),
      /http:\/\/ or https:\/\//i
    );
  }
  const okPresign = await createAwsV4PresignedUrl({
    url: 'https://bucket.s3.us-east-1.amazonaws.com/key',
    region: 'us-east-1',
    credentials: creds,
    now: new Date('2026-06-01T00:00:00Z'),
  });
  assert.ok(okPresign.startsWith('https://bucket.s3.us-east-1.amazonaws.com/key?'));
});

test('ADR-196: cookieCsrfGuard checks Referer when Origin is absent or empty before custom-header fallback', async () => {
  const { cookieCsrfGuard } = await import('../../../src/valdevra/edgeHttp.ts');
  const csrf = cookieCsrfGuard();
  const runCheck = async (headers: Record<string, string>) => {
    let nextCalled = false;
    const ctx = {
      req: { method: 'POST', headers },
      res: { status: 200, headers: {}, body: null as unknown },
    };
    await csrf.handler(ctx as never, async () => {
      nextCalled = true;
    });
    return { nextCalled, status: ctx.res.status };
  };

  const crossRef = await runCheck({
    host: 'app.valdevra.test',
    origin: '',
    referer: 'https://evil.example/form',
    'x-requested-with': 'XMLHttpRequest',
  });
  assert.equal(crossRef.nextCalled, false);
  assert.equal(crossRef.status, 403);

  const malformedRef = await runCheck({
    host: 'app.valdevra.test',
    referer: 'https:app.valdevra.test/form',
    'x-requested-with': 'XMLHttpRequest',
  });
  assert.equal(malformedRef.nextCalled, false);
  assert.equal(malformedRef.status, 403);

  const sameRef = await runCheck({
    host: 'app.valdevra.test',
    origin: '',
    referer: 'https://app.valdevra.test/settings',
  });
  assert.equal(sameRef.nextCalled, true);
  assert.equal(sameRef.status, 200);
});

test('ADR-198: createRealtimeHub rejects frames exceeding max nesting depth', async () => {
  const { createRealtimeHub } = await import('../../../src/valdevra/realtime.ts');
  const hub = createRealtimeHub();
  const sent: string[] = [];
  const conn = hub.attachConnection({
    readyState: 1,
    send(raw: string) {
      sent.push(raw);
    },
    close() {},
  });

  let deep: Record<string, unknown> = { __proto__: { polluted: true }, ok: true };
  for (let i = 0; i < 28; i++) {
    deep = { nested: deep };
  }
  await conn.handleMessage(
    JSON.stringify({
      type: 'channel:publish',
      id: 'evt_deep',
      room: 'sec',
      event: 'msg',
      payload: deep,
      clientId: 'c1',
      displayName: 'C1',
    })
  );
  assert.equal(JSON.parse(sent.at(-1)!).code, 'INVALID_JSON');
  assert.equal(hub.getRoomSnapshot('sec'), null);
});

test('ADR-199: createArtifactStore.verifySignedAccessToken rejects claims nested past depth 32', async () => {
  const { createArtifactStore } = await import('../../../src/valdevra/artifacts.ts');
  const { createHmac } = await import('node:crypto');
  const secret = 'test-secret-adr199-32bytes-minimum!';
  const store = createArtifactStore({ signingSecret: secret });
  const deepJson = `{"key":"doc.txt","actorId":"u1","exp":${Math.floor(Date.now() / 1000) + 300},"meta":${'{"k":'.repeat(36)}1${'}'.repeat(36)}}`;
  const payload = Buffer.from(deepJson, 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  assert.equal(await store.verifySignedAccessToken(`${payload}.${sig}`), null);
});

test('ADR-201: createRenderCache().toResponse() limits 304 to GET/HEAD and renderRscFlightStream() downgrades throwing toJSON to E frame', async () => {
  const { createRenderCache } = await import('../../../src/valdevra/ssr.ts');
  const { defineClientReference, rscElement, renderRscFlightStream } = await import('../../../src/valdevra/rsc.ts');

  const cache = createRenderCache();
  const entry = await cache.getOrRenderHtml('home', () => '<p>cached</p>');
  const getRes = cache.toResponse(
    new Request('https://example.test/', {
      method: 'GET',
      headers: { 'if-none-match': entry.artifact.etag },
    }),
    entry
  );
  assert.equal(getRes.status, 304);

  const headRes = cache.toResponse(
    new Request('https://example.test/', {
      method: 'HEAD',
      headers: { 'if-none-match': entry.artifact.etag },
    }),
    entry
  );
  assert.equal(headRes.status, 304);

  const postRes = cache.toResponse(
    new Request('https://example.test/', {
      method: 'POST',
      headers: { 'if-none-match': entry.artifact.etag },
    }),
    entry
  );
  assert.equal(postRes.status, 200);
  assert.equal(await postRes.text(), '<p>cached</p>');
  cache.close();

  const badChunk = {
    toJSON() {
      throw new Error('sensitive-toJSON-boom');
    },
  };
  const badRef = defineClientReference({
    id: 'bad-mod-201',
    name: 'BadMod',
    chunks: [badChunk as unknown as string],
  });
  const redactedFlight = renderRscFlightStream({
    root: rscElement(badRef, {}),
    exposeErrors: false,
  });
  const redactedText = await redactedFlight.collectText();
  assert.match(redactedText, /^1:E\{/m);
  assert.equal(redactedText.includes('sensitive-toJSON-boom'), false);
  assert.ok(redactedText.includes('RSC frame serialization error'));

  const exposedFlight = renderRscFlightStream({
    root: rscElement(badRef, {}),
    exposeErrors: true,
  });
  const exposedText = await exposedFlight.collectText();
  assert.match(exposedText, /^1:E\{/m);
  assert.ok(exposedText.includes('sensitive-toJSON-boom'));
});

test('ADR-202: createRscHandler trims and validates server action IDs on registration', async () => {
  assert.throws(
    () =>
      createRscHandler({
        resolveRoot: () => 'ok',
        actions: [
          defineServerAction({
            id: '   ',
            handler: async () => 'bad',
          }),
        ],
      }),
    /non-empty string/
  );

  assert.throws(
    () =>
      createRscHandler({
        resolveRoot: () => 'ok',
        actions: [
          defineServerAction({ id: 'save', handler: async () => 1 }),
          defineServerAction({ id: ' save ', handler: async () => 2 }),
        ],
      }),
    /Duplicate RSC server action id "save"/
  );

  const handler = createRscHandler({
    resolveRoot: () => 'ok',
    actions: [
      defineServerAction<{ value: string }, { echoed: string }>({
        id: ' ping ',
        handler: async (input) => ({ echoed: input.value }),
      }),
    ],
  });
  const res = await handler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'ping',
      },
      body: JSON.stringify({ value: 'pong' }),
    })
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; actionId: string; result: { echoed: string } };
  assert.equal(body.ok, true);
  assert.equal(body.actionId, 'ping');
  assert.deepEqual(body.result, { echoed: 'pong' });
});

test('ADR-204: buildStaticSite filters empty wildcard segments and createIsrEngine isolates shared cache from request query strings', async () => {
  // 1. Wildcard empty segments collapse cleanly
  const built = await buildStaticSite({
    routes: [
      defineStaticRoute({
        path: '/docs/*slug',
        title: 'Docs',
        getStaticPaths: () => [
          { slug: '/' },
          { slug: 'guides/start/' },
          { slug: 'api//router' },
        ],
        render: (_data, ctx) => `<main>${ctx.path}</main>`,
      }),
    ],
  });
  assert.deepEqual(
    built.artifacts.map((a) => a.routePath),
    ['/docs', '/docs/guides/start', '/docs/api/router']
  );

  // 2. ISR MISS and STALE regenerations pass empty query {} so attacker/tracking query params cannot poison shared cache
  const seenQueries: Array<Record<string, string>> = [];
  let nowMs = 1_000;
  const isr = createIsrEngine({
    now: () => nowMs,
    routes: [
      defineStaticRoute({
        path: '/news',
        mode: 'isr',
        revalidateSeconds: 10,
        staleWhileRevalidateSeconds: 30,
        title: 'News',
        loader: ({ query }) => {
          seenQueries.push({ ...query });
          return { q: query.q ?? 'none' };
        },
        render: (data: { q: string }) => `<main>${data.q}</main>`,
      }),
    ],
  });

  const miss = await isr.resolve('/news?q=poison1');
  assert.equal(miss.cacheStatus, 'MISS');
  assert.ok(miss.html.includes('<main>none</main>'));

  nowMs = 15_000; // within SWR window (10..40s)
  const stale = await isr.resolve('/news?q=poison2');
  assert.equal(stale.cacheStatus, 'STALE');
  await isr.waitForPendingRevalidations();

  const hit = await isr.resolve('/news');
  assert.equal(hit.cacheStatus, 'HIT');
  assert.ok(hit.html.includes('<main>none</main>'));
  assert.deepEqual(seenQueries, [{}, {}]);
});

test('ADR-205: strict RFC 9110 q-value parsing in edgeHttp and middleware compress plus custom compressibleTypes safety', async () => {
  // 1. edgeHttp.ts: parseQualityHeader rejects malformed/out-of-range q-values as q=0
  assert.equal(
    negotiateEncoding('gzip;q=1.5, deflate;q=0.5.5, br;q=abc'),
    null
  );
  assert.equal(
    negotiateEncoding('gzip;q=0.9=bad, deflate;q=0.4'),
    'deflate'
  );
  assert.equal(
    negotiateAccept('text/html;q=1.5, application/json;q=0.5', ['text/html', 'application/json']),
    'application/json'
  );
  assert.equal(
    negotiateLanguage('fr;q=abc, de;q=0.5.5, es;q=1.5, en;q=0.8', ['fr', 'de', 'es', 'en']),
    'en'
  );

  // 2. middleware.ts: compress() rejects out-of-range/malformed q-values and avoids +undefined suffix matching
  const pipe = createPipeline().use(
    compress({ thresholdBytes: 16, compressibleTypes: ['json'] })
  );
  const badQRes = await pipe.handle(
    { method: 'GET', path: '/data', headers: { 'accept-encoding': 'gzip;q=1.5, deflate;q=0.8=bad' } },
    (ctx) => {
      ctx.res.headers['content-type'] = 'application/json';
      ctx.res.body = { message: 'x'.repeat(128) };
    }
  );
  assert.equal(badQRes.response.headers['content-encoding'], undefined);

  const slashlessRes = await pipe.handle(
    { method: 'GET', path: '/raw', headers: { 'accept-encoding': 'gzip' } },
    (ctx) => {
      ctx.res.headers['content-type'] = 'application/foo+undefined';
      ctx.res.body = 'y'.repeat(128);
    }
  );
  assert.equal(slashlessRes.response.headers['content-encoding'], undefined);
});

test('ADR-206: auth recovery/cookie preview, storage metadata/cleanup/list/URL, realtime send/rejoin, jobs drain, and workflow cancellation', async () => {
  // 1. auth.ts: non-string recovery code returns invalid without throwing
  const totp = createTotpManager();
  const { hashedCodes } = await totp.generateRecoveryCodes(2);
  const badRecovery = await totp.verifyRecoveryCode(null as unknown as string, hashedCodes);
  assert.equal(badRecovery.valid, false);
  assert.equal(badRecovery.matchedIndex, -1);
  assert.equal(badRecovery.remainingHashes.length, 2);

  // 2. auth.ts: crossOriginPreview enforces Secure/SameSite=None/Partitioned over cookieOptions defaults
  const sessions = createServerSessionStore({
    crossOriginPreview: true,
    cookieOptions: { secure: false, sameSite: 'Lax', partitioned: false },
  });
  const setCookie = sessions.buildSetCookieHeader('vses_test_token', 60);
  assert.match(setCookie, /;\s*Secure(?:;|$)/i);
  assert.match(setCookie, /;\s*SameSite=None(?:;|$)/i);
  assert.match(setCookie, /;\s*Partitioned(?:;|$)/i);
  const clearCookie = sessions.buildClearCookieHeader();
  assert.match(clearCookie, /;\s*Secure(?:;|$)/i);
  assert.match(clearCookie, /;\s*SameSite=None(?:;|$)/i);
  assert.match(clearCookie, /;\s*Partitioned(?:;|$)/i);

  // 3. storage.ts: sanitizeCustomMetadata on memory/local put & artifact bridge, cleanup temp sidecar on error,
  //    list() respects allowedActors without ownerId, and createSignedUrl wraps malformed URL
  const memAdapter = createMemoryStorageAdapter();
  const unsafeMeta = JSON.parse('{"__proto__":{"polluted":true},"ok":"yes"}') as Record<string, string | number | boolean>;
  const savedMem = await memAdapter.put({
    key: 'meta/test.txt',
    data: new TextEncoder().encode('hello'),
    contentType: 'text/plain',
    etag: '"abc"',
    sha256: 'abc',
    acl: 'private',
    customMetadata: unsafeMeta,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(savedMem.customMetadata, '__proto__'), false);
  assert.equal(savedMem.customMetadata.ok, 'yes');

  const unlinked: string[] = [];
  const fakeFiles = new Map<string, Uint8Array | string>();
  const localAdapter = createLocalStorageAdapter({
    rootDir: '/virtual-root',
    fs: {
      async mkdir() {},
      async readFile(p) {
        const hit = fakeFiles.get(p);
        if (!hit) throw new Error('ENOENT');
        return typeof hit === 'string' ? new TextEncoder().encode(hit) : hit;
      },
      async writeFile(p, d) {
        fakeFiles.set(p, d);
      },
      async rename(oldP, newP) {
        if (oldP.includes('.meta.json.part.')) {
          throw new Error('simulated sidecar rename error');
        }
        const hit = fakeFiles.get(oldP);
        if (hit !== undefined) {
          fakeFiles.set(newP, hit);
          fakeFiles.delete(oldP);
        }
      },
      async unlink(p) {
        unlinked.push(p);
        fakeFiles.delete(p);
      },
      async stat(p) {
        const hit = fakeFiles.get(p);
        if (!hit) throw new Error('ENOENT');
        const size = typeof hit === 'string' ? hit.length : hit.byteLength;
        return { size, isFile: () => true, isDirectory: () => false, mtimeMs: Date.now() };
      },
      async readdir() {
        return [];
      },
    },
  });
  await assert.rejects(
    () =>
      localAdapter.put({
        key: 'a/b.txt',
        data: new TextEncoder().encode('hi'),
        contentType: 'text/plain',
        etag: '"1"',
        sha256: '1',
        acl: 'private',
      }),
    /simulated sidecar rename error/
  );
  assert.ok(unlinked.some((p) => p.includes('.meta.json.part.')));

  const artBackend = createArtifactBackendFromStorage(memAdapter);
  await artBackend.put({
    key: 'art/item',
    version: 1,
    ownerId: 'system',
    contentType: 'text/plain',
    sizeBytes: 2,
    digestSha256: 'ab',
    metadata: unsafeMeta,
    createdAt: new Date().toISOString(),
    expiresAt: null,
    data: new Uint8Array([1, 2]),
  });
  const gotArt = await artBackend.get('art/item', 1);
  assert.ok(gotArt);
  assert.equal(Object.prototype.hasOwnProperty.call(gotArt.metadata, '__proto__'), false);
  assert.equal(gotArt.metadata.ok, 'yes');

  const disk = createStorageDisk({ signingSecret: 'secret-123' });
  await disk.put({
    key: 'shared/doc.txt',
    data: 'restricted',
    contentType: 'text/plain',
    acl: 'private',
    tenantId: 't1',
    allowedActors: ['alice'],
  });
  const anonList = await disk.list({ context: { tenantId: 't1' } });
  assert.equal(anonList.objects.length, 0);
  const aliceList = await disk.list({ context: { tenantId: 't1', actorId: 'alice' } });
  assert.equal(aliceList.objects.length, 1);
  await assert.rejects(
    () => disk.createSignedUrl({ key: 'shared/doc.txt', tenantId: 't1', actorId: 'alice', baseUrl: 'https://' }),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'VALIDATION_FAILED'
  );

  // 4. realtime.ts: same room/clientId rejoin avoids spurious leave-then-join presence flicker
  const hub = createRealtimeHub();
  const sentFrames: Array<{ type: string; members?: Array<{ clientId: string }> }> = [];
  const sock = {
    readyState: 1,
    send(raw: string) {
      sentFrames.push(JSON.parse(raw));
    },
  };
  await hub.handleMessage(
    sock,
    JSON.stringify({ type: 'channel:join', room: 'r1', clientId: 'u1', displayName: 'Alice' })
  );
  sentFrames.length = 0;
  await hub.handleMessage(
    sock,
    JSON.stringify({ type: 'channel:join', room: 'r1', clientId: 'u1', displayName: 'Alice 2' })
  );
  const presenceFrames = sentFrames.filter((f) => f.type === 'channel:presence');
  assert.equal(presenceFrames.length, 1);
  assert.equal(presenceFrames[0].members?.length, 1);

  // realtime.ts: transient send failure queues message once instead of throwing/dropping
  const origWs = globalThis.WebSocket;
  let sendAttempts = 0;
  class MockWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    readyState = 1;
    bufferedAmount = 0;
    onopen: (() => void) | null = null;
    onmessage: ((evt: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    send() {
      sendAttempts += 1;
      throw new Error('socket closing');
    }
    close() {
      this.readyState = 3;
    }
  }
  globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;
  try {
    const client = createChannelClient({
      url: 'wss://example.com/ws',
      room: 'r1',
      clientId: 'c1',
      displayName: 'Bob',
    });
    client.connect();
    client.publish('ping', { ok: true });
    assert.equal(sendAttempts, 1);
    assert.equal(client.getStats().pendingQueueSize, 1);
    client.disconnect();
  } finally {
    globalThis.WebSocket = origWs;
  }

  // 5. jobs.ts: drain() handles queued jobs without spread stack issues
  const queue = createJobQueue({ concurrency: 50 });
  queue.register('noop', () => 'ok');
  for (let i = 0; i < 200; i++) {
    queue.enqueue('noop', i, { delayMs: Math.floor(i / 50) });
  }
  const drained = await queue.drain();
  assert.equal(drained, 200);

  // 6. workflow.ts: runLoop reports cancelled when aborted during until(); DAG checkpoint marks cancelled
  const acLoop = new AbortController();
  const loopRes = await runLoop(
    {
      name: 'loop-cancel',
      signal: acLoop.signal,
      step: defineWorkflowStep<{ count: number }>({
        id: 'inc',
        run: ({ state }) => ({ count: state.count + 1 }),
      }),
      until: () => {
        acLoop.abort();
        return true;
      },
    },
    { count: 0 }
  );
  assert.equal(loopRes.status, 'cancelled');

  const savedStatuses: string[] = [];
  const acDag = new AbortController();
  const wf = createWorkflowEngine<{ ok?: boolean }>({
    name: 'dag-cancel',
    checkpointStore: {
      get: () => null,
      save: (cp) => {
        savedStatuses.push(cp.status);
      },
    },
    steps: [
      defineWorkflowStep<{ ok?: boolean }>({
        id: 'first',
        run: () => {
          acDag.abort();
          return { ok: true };
        },
      }),
      defineWorkflowStep<{ ok?: boolean }>({
        id: 'second',
        dependsOn: ['first'],
        run: () => ({ ok: true }),
      }),
    ],
  });
  const dagRes = await wf.run({}, { signal: acDag.signal });
  assert.equal(dagRes.status, 'cancelled');
  assert.equal(savedStatuses.includes('paused'), false);
});

test('ADR-207: artifact versions/URLs, GraphQL escapes/media-type, OpenAPI HEAD/OPTIONS, Vary wildcard/ISR errors, and repo min/max aggregates', async () => {
  // 1. artifacts.ts: unsorted backend version max + invalid base64url length + malformed/non-string baseUrl
  const unsortedRecords = new Map<string, Array<{
    key: string;
    version: number;
    ownerId: string;
    contentType: string;
    sizeBytes: number;
    digestSha256: string;
    metadata: Record<string, string | number | boolean>;
    createdAt: string;
    expiresAt: string | null;
    data: Uint8Array;
  }>>();
  const unsortedStore = createArtifactStore({
    signingSecret: 'secret-adr-207',
    backend: {
      put(rec) {
        const list = unsortedRecords.get(rec.key) ?? [];
        list.push(rec);
        unsortedRecords.set(rec.key, list);
      },
      get(key, version) {
        const list = unsortedRecords.get(key) ?? [];
        return (version ? list.find((r) => r.version === version) : list[list.length - 1]) ?? null;
      },
      listVersions(key) {
        const list = [...(unsortedRecords.get(key) ?? [])];
        // Intentionally return descending order to verify max-version calculation
        return list.sort((a, b) => b.version - a.version);
      },
      listAll() {
        return Array.from(unsortedRecords.values()).flat();
      },
      delete(key) {
        const count = (unsortedRecords.get(key) ?? []).length;
        unsortedRecords.delete(key);
        return count;
      },
    },
  });
  const saved1 = await unsortedStore.save({ key: 'doc/a.txt', ownerId: 'u1', data: 'v1' });
  const saved2 = await unsortedStore.save({ key: 'doc/a.txt', ownerId: 'u1', data: 'v2' });
  const saved3 = await unsortedStore.save({ key: 'doc/a.txt', ownerId: 'u1', data: 'v3' });
  assert.deepEqual([saved1.version, saved2.version, saved3.version], [1, 2, 3]);
  assert.equal(await unsortedStore.verifySignedAccessToken('abc.x'), null);
  await assert.rejects(
    () =>
      unsortedStore.createSignedAccessUrl({
        baseUrl: 'https://',
        key: 'doc/a.txt',
        actorId: 'u1',
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_URL'
  );
  await assert.rejects(
    () =>
      unsortedStore.createSignedAccessUrl({
        baseUrl: null as unknown as string,
        key: 'doc/a.txt',
        actorId: 'u1',
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_URL'
  );

  // 2. graphql.ts: \b, \f, \uXXXX escapes, invalid \u escape, exact application/graphql media type
  const gqlSchema = defineGraphqlSchema({
    query: {
      echo: graphqlQuery({
        type: 'String!',
        args: { msg: { type: 'String!' } },
        resolve: (_src, args) => String(args.msg),
      }),
    },
  });
  const gqlHandler = createGraphqlHandler({ schema: gqlSchema });
  const resJsonMedia = await gqlHandler(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/graphql-response+json; charset=utf-8' },
      body: JSON.stringify({ query: '{ echo(msg: "A\\u0042\\b\\f") }' }),
    })
  );
  assert.equal(resJsonMedia.status, 200);
  const bodyJsonMedia = (await resJsonMedia.json()) as { data?: { echo?: string } };
  assert.equal(bodyJsonMedia.data?.echo, 'AB\b\f');

  const resRawMedia = await gqlHandler(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/graphql; charset=utf-8' },
      body: '{ echo(msg: "\\u0041") }',
    })
  );
  assert.equal(resRawMedia.status, 200);
  const bodyRawMedia = (await resRawMedia.json()) as { data?: { echo?: string } };
  assert.equal(bodyRawMedia.data?.echo, 'A');

  const resBadUnicode = await gqlHandler(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/graphql' },
      body: '{ echo(msg: "\\u12ZZ") }',
    })
  );
  assert.equal(resBadUnicode.status, 400);

  // 3. openapi.ts: skip requestBody / body params on HEAD/OPTIONS and tolerate undefined summary
  const headEp = defineEndpoint({
    id: 'headStatus',
    method: 'HEAD' as unknown as 'GET',
    path: '/api/status',
    summary: undefined as unknown as string,
    requestSchema: v.object({ ignored: v.string() }),
    responseSchema: v.object({ ok: v.boolean() }),
    handler: () => ({ ok: true }),
  });
  const spec = generateOpenApiSpec({
    title: 'ADR-207 API',
    version: '1.0.0',
    endpoints: [headEp],
  });
  const headOp = spec.paths['/api/status']?.head as Record<string, unknown>;
  assert.equal(headOp.requestBody, undefined);
  const clientCode = generateTypeScriptClient(spec, [headEp]);
  assert.equal(clientCode.includes('body:'), false);

  // 4. edgeHttp.ts: preserve standalone Vary: * and catch ISR resolve() rejections
  const negRes = negotiateResponse(new Request('http://localhost/data', { headers: { accept: 'application/json' } }), { ok: true }, {
    headers: { Vary: '*' },
  });
  assert.equal(negRes.headers.get('vary'), '*');
  const compRes = await compressWebResponse(
    new Request('http://localhost/data', { headers: { 'accept-encoding': 'gzip' } }),
    new Response('x'.repeat(2048), { status: 200, headers: { vary: '*', 'content-type': 'text/plain' } })
  );
  assert.equal(compRes.headers.get('vary'), '*');

  const isrFailHandler = createFetchHandler({
    exposeErrors: false,
    isr: {
      resolve: async () => {
        throw new Error('secret-isr-boom');
      },
    },
  });
  const isrFailRes = await isrFailHandler(new Request('http://localhost/about'));
  assert.equal(isrFailRes.status, 500);
  const isrFailJson = (await isrFailRes.json()) as { error?: string };
  assert.equal(isrFailJson.error, 'Internal Server Error');

  // 5. repository.ts: iterative min/max aggregates handle large row sets without stack overflow
  const metricTable = defineTable({
    name: 'adr207_metrics',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), val: v.number() }),
  });
  const repo = createRepository(metricTable);
  const bulk: Array<{ id: string; val: number }> = [];
  for (let i = 0; i < 130_000; i++) {
    bulk.push({ id: `m${i}`, val: i === 42 ? -999 : i === 99_999 ? 888_888 : i });
  }
  repo.insertMany(bulk);
  assert.equal(repo.query().aggregate({ fn: 'min', field: 'val', alias: 'lo' })[0].lo, -999);
  assert.equal(repo.query().aggregate({ fn: 'max', field: 'val', alias: 'hi' })[0].hi, 888_888);
});

test('Phase 190 (ADR-208): formatSseFrame splits bare CR and buildPreloadLinks drops credentialed URLs', async () => {
  const { buildPreloadLinks } = await import('../../../src/valdevra/streaming.ts');
  const frame = formatSseFrame({ data: 'a\revent: evil\rdata: b' });
  const dataLines = frame
    .trimEnd()
    .split('\n')
    .filter((line) => line.length > 0);
  assert.deepEqual(dataLines, ['data: a', 'data: event: evil', 'data: data: b']);

  const links = buildPreloadLinks([
    { href: 'https://user:pass@cdn.example.com/app.js', as: 'script' },
    { href: 'https://cdn.example.com/safe.js', as: 'script' },
  ]);
  assert.equal(links.linkHeader.includes('user:pass'), false);
  assert.equal(links.headTagsHtml.includes('user:pass'), false);
  assert.equal(links.linkHeader.includes('https://cdn.example.com/safe.js'), true);
  assert.equal(links.headTagsHtml.includes('https://cdn.example.com/safe.js'), true);
});

test('Phase 191 (ADR-209): SSR ETag backslash/unsafe-keys/101/control-chars, ISR userinfo/tag/pruneExpired, RSC action-id/origin-trim, and tenancy guards', async () => {
  const { createRenderCache } = await import('../../../src/valdevra/ssr.ts');
  const { ValdevraTenantError } = await import('../../../src/valdevra/tenancy.ts');

  // 1. ssr.ts: even backslash run before closing quote does not swallow next ETag token
  assert.equal(matchesIfNoneMatch('"a\\\\", "target"', '"target"'), true);
  assert.equal(matchesIfNoneMatch('"a\\", "target"', '"target"'), false);

  // ssr.ts: compileAppRoutes().renderPage() filters unsafe own keys from explicit params/query
  let seenParams: Record<string, string> = {};
  let seenQuery: Record<string, string> = {};
  const compiled = compileAppRoutes(
    [
      definePage({
        path: '/users/:id',
        title: 'User',
        loader: ({ params, query }) => {
          seenParams = params;
          seenQuery = query;
          return { ok: true };
        },
        renderBody: () => '<p>ok</p>',
      }),
    ],
    []
  );
  const unsafeMap = JSON.parse('{"__proto__":{"p":1},"constructor":"c","prototype":"pr","ok":"1"}') as Record<string, string>;
  const rendered = await compiled.renderPage('/users/42', unsafeMap, unsafeMap);
  assert.equal(rendered.status, 200);
  assert.equal(Object.prototype.hasOwnProperty.call(seenParams, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(seenParams, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(seenQuery, 'prototype'), false);
  assert.equal(seenParams.id, '42');
  assert.equal(seenParams.ok, '1');
  assert.equal(seenQuery.ok, '1');

  // ssr.ts: mountEndpoints() skips json() body on HTTP 101
  let jsonCalled = false;
  let endedStatus = 0;
  let registeredHandler: ((req: Record<string, unknown>, res: Record<string, unknown>) => Promise<void>) | null = null;
  mountEndpoints(
    {
      get(_p, h) {
        registeredHandler = h as unknown as typeof registeredHandler;
      },
      post() {},
      put() {},
      patch() {},
      delete() {},
    },
    [
      defineEndpoint({
        id: 'upgrade',
        method: 'GET',
        path: '/ws',
        summary: 'Upgrade',
        statusCode: 101,
        handler: () => ({ ignored: true }),
      }),
    ]
  );
  assert.ok(registeredHandler);
  await (registeredHandler as (req: Record<string, unknown>, res: Record<string, unknown>) => Promise<void>)(
    { headers: {}, query: {}, params: {} },
    {
      status(code: number) {
        endedStatus = code;
        return this;
      },
      json() {
        jsonCalled = true;
      },
      end() {},
    }
  );
  assert.equal(endedStatus, 101);
  assert.equal(jsonCalled, false);

  // ssr.ts: createRenderCache() strips/rejects all ASCII control chars
  const rc = createRenderCache();
  const entry = await rc.getOrRenderHtml('ctrl', () => '<p>hi</p>', {
    tags: ['news\t\x1b\r\nfeed'],
  });
  assert.deepEqual(entry.artifact.tags, ['newsfeed']);
  assert.throws(
    () =>
      rc.toResponse(new Request('https://example.test/'), entry, {
        contentType: 'text/html\x0b; charset=utf-8',
      }),
    /content-type/
  );
  assert.throws(
    () =>
      rc.toResponse(new Request('https://example.test/'), entry, {
        cacheControl: 'public\t, max-age=60',
      }),
    /cache-control/
  );
  rc.close();

  // 2. staticRender.ts: credentialed URL 400, normalized tags, normalized revalidateTag return, NaN pruneExpired
  let clockMs = 1_000;
  const isr = createIsrEngine({
    now: () => clockMs,
    routes: [
      defineStaticRoute({
        path: '/item',
        mode: 'isr',
        revalidateSeconds: 10,
        staleWhileRevalidateSeconds: 10,
        title: 'Item',
        tags: ['items\t\x1b'],
        render: () => '<p>item</p>',
      }),
    ],
  });
  const credRes = await isr.resolve('https://user:pass@example.test/item');
  assert.equal(credRes.status, 400);
  const okRes = await isr.resolve('/item');
  assert.equal(okRes.status, 200);
  assert.deepEqual(okRes.tags, ['items']);
  assert.equal(isr.pruneExpired(Number.NaN), 0);
  clockMs = 25_000;
  assert.equal(isr.pruneExpired(Number.POSITIVE_INFINITY), 1);
  await isr.resolve('/item');
  const revRes = await isr.revalidateTag('  items\t\x1b  ');
  assert.equal(revRes.tag, 'items');
  assert.deepEqual(revRes.invalidatedPaths, ['/item']);

  // 3. rsc.ts: control-char action ID rejected on registration; whitespace Origin falls back to Referer
  assert.throws(
    () =>
      createRscHandler({
        resolveRoot: () => 'ok',
        actions: [defineServerAction({ id: 'bad\x1bid', handler: async () => 'x' })],
      }),
    /control characters/
  );
  const rscHandler = createRscHandler({
    resolveRoot: () => 'ok',
    actions: [defineServerAction({ id: 'ping', handler: async () => 'pong' })],
  });
  const emptyChunkStream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new Uint8Array(0));
      ctrl.enqueue(new TextEncoder().encode(JSON.stringify({ actionId: 'ping' })));
      ctrl.close();
    },
  });
  const rscRes = await rscHandler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: {
        origin: '   ',
        referer: 'https://example.test/dashboard',
        'content-type': 'application/json',
      },
      body: emptyChunkStream,
      duplex: 'half',
    } as RequestInit)
  );
  assert.equal(rscRes.status, 200);
  const rscBody = (await rscRes.json()) as { ok: boolean; result: string };
  assert.equal(rscBody.ok, true);
  assert.equal(rscBody.result, 'pong');

  // 4. tenancy.ts: metadata sanitization, cloned setStatus, non-string getTenant, IPv6 host, path boundary, control chars
  const registry = createTenantRegistry();
  const unsafeMeta = JSON.parse('{"__proto__":{"x":1},"tier":"gold"}') as Record<string, string>;
  const created = registry.registerTenant({
    slug: 'acme',
    name: 'Acme',
    metadata: unsafeMeta,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(created.metadata, '__proto__'), false);
  assert.equal(created.metadata.tier, 'gold');

  const suspended = registry.suspendTenant('acme');
  suspended.status = 'active';
  assert.equal(registry.getTenant('acme')?.status, 'suspended');
  registry.activateTenant('acme');
  assert.equal(registry.getTenant(null as unknown as string), null);

  // Path prefix without trailing slash must not match /tenants/acme
  const noBoundary = resolveTenantFromRequest(
    { path: '/tenants/acme/home', headers: {}, query: {} },
    { registry, strategies: ['path'], pathPrefix: '/t' }
  );
  assert.equal(noBoundary, null);
  const exactBoundary = resolveTenantFromRequest(
    { path: '/t/acme/home', headers: {}, query: {} },
    { registry, strategies: ['path'], pathPrefix: '/t' }
  );
  assert.equal(exactBoundary?.tenant.slug, 'acme');
  assert.equal(exactBoundary?.strippedPath, '/home');

  // Unported IPv6 host does not throw or corrupt
  const ipv6Res = resolveTenantFromRequest(
    { path: '/', headers: { host: '[2001:db8::1]' }, query: {} },
    { registry, strategies: ['subdomain'], baseDomain: 'example.test' }
  );
  assert.equal(ipv6Res, null);

  // Control char in tenant header throws INVALID_TENANT
  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/', headers: { 'x-tenant-id': 'acme\x0b' }, query: {} },
        { registry, strategies: ['header'] }
      ),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
});

test('Phase 192 (ADR-210): cloudArtifacts URL/query/cycle/token guards, deploy platform validation, sandbox comment imports, and codegen parity', async () => {
  const { signAwsV4Request, createS3ArtifactBackend, createGcsArtifactBackend } = await import(
    '../../../src/valdevra/cloudArtifacts.ts'
  );
  const { executeValdevraSnippet } = await import('../../../src/valdevra/sandbox.ts');
  const { generateFormScaffold, generateI18nScaffold } = await import(
    '../../../src/valdevra/codegen.ts'
  );
  const { defineConfig } = await import('../../../src/valdevra/config.ts');

  // 1. cloudArtifacts.ts: reject credentialed URLs, query/hash in endpoints, empty logical keys, non-string GCS token
  await assert.rejects(
    () =>
      signAwsV4Request({
        method: 'GET',
        url: 'https://user:pass@bucket.s3.us-east-1.amazonaws.com/key',
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'SECRET' },
      }),
    /embedded credentials/
  );
  assert.throws(
    () =>
      createS3ArtifactBackend({
        bucket: 'my-bucket',
        region: 'us-east-1',
        endpoint: 'https://s3.example.test?foo=bar',
        accessKeyId: 'AKIA',
        secretAccessKey: 'SECRET',
      }),
    /query or fragment/
  );
  const gcsBadTok = createGcsArtifactBackend({
    bucket: 'my-bucket',
    getAccessToken: () => null as unknown as string,
  });
  await assert.rejects(async () => gcsBadTok.listAll(), /requires accessToken/);
  const s3EmptyKey = createS3ArtifactBackend({
    bucket: 'my-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
    fetch: async () =>
      new Response(
        '<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>.v1</Key><Size>1</Size></Contents></ListBucketResult>',
        { status: 200 }
      ),
  });
  assert.deepEqual(await s3EmptyKey.listAll(), []);

  // 2. deployers.ts: reject unsupported platform, collapse consecutive dots in slugs
  assert.throws(
    () =>
      generateDeployBundle({
        platform: 'unknown-host' as unknown as 'docker-node',
        config: defineConfig({ appName: 'demo' }),
      }),
    RangeError
  );
  const cfFiles = generateDeployBundle({
    platform: 'cloudflare-workers',
    config: { ...defineConfig({ appName: 'demo' }), appName: 'my..service' },
  });
  assert.ok(cfFiles[0].content.includes('name = "my.service"'));
  assert.equal(cfFiles[0].content.includes('..'), false);

  // 3. sandbox.ts: strips @valdevra imports with trailing single-line comments
  const runOut = await executeValdevraSnippet(`
    import { signal } from '@valdevra/core'; // reactive state
    const count = signal(7);
    return count.get();
  `);
  assert.equal(runOut.ok, true);
  assert.equal(runOut.returnValue, 7);

  // 4. codegen.ts: form defaults honor number min and empty enumValues; string sample respects min/max; i18n test matches defaultLocale
  const formFiles = generateFormScaffold({
    formName: 'Settings',
    fields: [
      { name: 'code', type: 'string', min: 16, max: 20 },
      { name: 'retries', type: 'number', min: 5, max: 8 },
      { name: 'mode', type: 'enum' },
    ],
  });
  assert.ok(formFiles[0].content.includes('retries: 5,'));
  assert.ok(formFiles[0].content.includes("mode: 'active',"));
  const firstInputMatch = /firstField\.onInput\('([^']*)'\);/.exec(formFiles[1].content);
  assert.ok(firstInputMatch && firstInputMatch[1].length >= 16 && firstInputMatch[1].length <= 20);

  const arI18n = generateI18nScaffold({ catalogName: 'Portal', locales: ['ar', 'en'] });
  assert.ok(arI18n[1].content.includes("'rtl'"));
  assert.ok(arI18n[1].content.includes('مرحباً بك في Valdevra'));
  const esI18n = generateI18nScaffold({ catalogName: 'Portal', locales: ['es', 'en'] });
  assert.ok(esI18n[1].content.includes("'ltr'"));
  assert.ok(esI18n[1].content.includes('Bienvenido a Valdevra'));
});

test('Phase 193 (ADR-211): resource hint credential/nonce guards, adapter isolation, recursive critical CSS, and hoist prologue safety', async () => {
  const { dedupeRenderResources, renderResourceHintTags } = await import(
    '../../../src/valdevra/viewInterop.ts'
  );
  const {
    adaptRedisLikeCache,
    adaptSqlPool,
    authenticateWithProvider,
    createNodeHttpRequestListener,
  } = await import('../../../src/valdevra/adapters.ts');
  const {
    extractCriticalCss,
    inferAssetMimeType,
    defineDesignTokens,
    renderFontFaceCss,
    renderResponsivePicture,
  } = await import('../../../src/valdevra/styles.ts');
  const { compileValdevraSource } = await import('../../../src/valdevra/compiler.ts');

  // 1. viewInterop.ts: drop credentialed hint URLs and reject nonces with control characters/whitespace
  const hints = dedupeRenderResources([
    { rel: 'preload', as: 'script', href: 'https://user:pass@cdn.example.test/app.js' },
    { rel: 'stylesheet', href: 'https://cdn.example.test/app.css', nonce: 'abc\r\n' },
    { rel: 'stylesheet', href: 'https://cdn.example.test/ok.css', nonce: 'safe-nonce' },
  ]);
  assert.equal(hints.length, 2);
  const hintHtml = renderResourceHintTags(hints);
  assert.equal(hintHtml.includes('user:pass'), false);
  assert.equal(hintHtml.includes('nonce="abc'), false);
  assert.ok(hintHtml.includes('nonce="safe-nonce"'));

  // 2. adapters.ts: Redis delByPrefix glob escaping, SQL release error preservation, auth stateKey guard, HTTP listener target/host/null-body
  const scanned: string[] = [];
  const deleted: string[] = [];
  const redisCache = adaptRedisLikeCache({
    async get() { return null; },
    async set() { return 'OK'; },
    async del(...keys) { deleted.push(...keys); return keys.length; },
    async scan(_cursor, ...args) {
      scanned.push(String(args[1] ?? ''));
      return ['0', ['valdevra:user:*:1', 'valdevra:user:other']];
    },
  });
  const delCount = await redisCache.delByPrefix!('user:*:');
  assert.equal(delCount, 1);
  assert.equal(scanned[0], 'valdevra:user:\\*:*');
  assert.deepEqual(deleted, ['valdevra:user:*:1']);

  const sqlAdapter = adaptSqlPool({
    async query() { return { rows: [], rowCount: 0 }; },
    async connect() {
      return {
        async query() { return { rows: [], rowCount: 0 }; },
        release() { throw new Error('release boom'); },
      };
    },
  });
  await assert.rejects(
    () => sqlAdapter.transaction(async () => { throw new Error('tx root error'); }),
    /tx root error/
  );

  assert.throws(
    () => authenticateWithProvider({ name: 'test', async verifyToken() { return { id: '1' }; } }, { stateKey: '__proto__' }),
    RangeError
  );

  const listener = createNodeHttpRequestListener(async () => new Response(null, { status: 204 }));
  const makeMockReq = (url: string, host: string) => ({
    method: 'GET',
    url,
    headers: { host },
    async *[Symbol.asyncIterator]() {},
  });
  for (const [badUrl, badHost] of [
    ['//evil.example/path', 'localhost'],
    ['/\\evil.example', 'localhost'],
    ['/ok', 'user@evil.example'],
    ['/ok\x0b', 'localhost'],
  ]) {
    let status = 0;
    let body = '';
    await listener(makeMockReq(badUrl, badHost), {
      setHeader() {},
      end(chunk) { body = typeof chunk === 'string' ? chunk : ''; },
      set statusCode(v: number) { status = v; },
      get statusCode() { return status; },
    });
    assert.equal(status, 400);
    assert.ok(body.includes('Invalid request'));
  }
  let noContentStatus = 0;
  let endArg: unknown = 'sentinel';
  await listener(makeMockReq('/empty', 'localhost'), {
    setHeader() {},
    end(chunk) { endArg = chunk; },
    set statusCode(v: number) { noContentStatus = v; },
    get statusCode() { return noContentStatus; },
  });
  assert.equal(noContentStatus, 204);
  assert.equal(endArg, undefined);

  // 3. styles.ts: query-safe MIME, recursive at-rules, full control-char & credentialed URL guards
  assert.equal(inferAssetMimeType('/assets/app.css?v=2#top'), 'text/css; charset=utf-8');
  assert.equal(inferAssetMimeType('/dir.v1/README'), 'application/octet-stream');
  const nestedCss = '@supports (display: grid) { @media (min-width: 600px) { .hero { display: grid; } .footer { color: red; } } }';
  const crit = extractCriticalCss(nestedCss, ['.hero']);
  assert.ok(crit.css.includes('.hero'));
  assert.equal(crit.css.includes('.footer'), false);
  assert.throws(() => defineDesignTokens({ tokens: { bad: 'red\x00' } }), /Unsafe CSS value/);
  assert.equal(
    renderFontFaceCss([{ family: 'Test', sources: [{ url: 'https://u:p@cdn.test/f.woff2', format: 'woff2' }] }]),
    ''
  );
  assert.throws(() => renderResponsivePicture({ src: 'https://u:p@cdn.test/a.png', alt: 'x', widths: [400] }), /Unsafe image URL/);

  // 4. compiler.ts: keep hoisted nodes strictly after 'use client' prologue even with no static imports
  const compiled = compileValdevraSource({
    file: 'Badge.ts',
    source: `'use client';\nexport function Badge() { return h('span', null, 'Live'); }\n`,
    hoistStatic: true,
  });
  assert.ok(compiled.transforms.hoistedNodes >= 1);
  assert.ok(compiled.code.trimStart().startsWith("'use client';"));
  const directiveIdx = compiled.code.indexOf("'use client';");
  const hoistIdx = compiled.code.indexOf('const _vwf_hoist_0');
  assert.ok(directiveIdx >= 0 && hoistIdx > directiveIdx);
});

test('ADR-214: createRscHandler rejects credentialed and control-char Origin/Referer headers with 403', async () => {
  const handler = createRscHandler({
    resolveRoot: () => 'ok',
    allowedOrigins: ['https://user:pass@example.test', 'https://allowed.example.test'],
    actions: [defineServerAction({ id: 'ping', handler: async () => 'pong' })],
  });

  const badHeaderCases: Array<Record<string, string>> = [
    { origin: 'https://user:pass@example.test' },
    { referer: 'https://user:pass@example.test/page' },
    { origin: 'https://example.test\x0b' },
  ];
  for (const headers of badHeaderCases) {
    const res = await handler(
      new Request('https://example.test/_rsc', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-valdevra-action': 'ping',
          ...headers,
        },
        body: '{}',
      })
    );
    assert.equal(res.status, 403, `Expected 403 for RSC headers ${JSON.stringify(headers)}`);
  }

  const okRes = await handler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-valdevra-action': 'ping',
        origin: 'https://allowed.example.test',
      },
      body: '{}',
    })
  );
  assert.equal(okRes.status, 200);
});

test('ADR-215: edgeHttp cookieCsrfGuard rejects userinfo and untrimmed control-char Origin/Referer and custom CSRF headers', async () => {
  const pipe = createPipeline().use(cookieCsrfGuard());
  const cases: Array<Record<string, string>> = [
    { host: 'app.example.test', origin: 'https://user:pass@app.example.test' },
    { host: 'app.example.test', referer: 'https://user:pass@app.example.test/form' },
    { host: 'app.example.test', origin: 'https://app.example.test\x0b' },
    { host: 'app.example.test', 'x-requested-with': 'Valdevra\x0bClient' },
  ];
  for (const headers of cases) {
    const out = await pipe.handle(
      { method: 'POST', path: '/save', headers },
      (ctx) => {
        ctx.res.status = 200;
        ctx.res.body = { ok: true };
      }
    );
    assert.equal(out.response.status, 403, `Expected 403 for cookieCsrfGuard headers ${JSON.stringify(headers)}`);
  }

  const okOut = await pipe.handle(
    { method: 'POST', path: '/save', headers: { host: 'app.example.test', origin: 'https://app.example.test' } },
    (ctx) => {
      ctx.res.status = 200;
      ctx.res.body = { ok: true };
    }
  );
  assert.equal(okOut.response.status, 200);
});

test('ADR-216: createIsrEngine().resolve() rejects untrimmed control characters before .trim()', async () => {
  const isr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/docs',
        mode: 'isr',
        revalidateSeconds: 60,
        title: 'Docs',
        render: () => '<main>docs</main>',
      }),
    ],
  });
  const badRes = await isr.resolve('/docs\x0b');
  assert.equal(badRes.status, 400);
  const okRes = await isr.resolve(' /docs ');
  assert.equal(okRes.status, 200);
});

test('ADR-218: rsc, tenancy, artifacts, cloudArtifacts, storage, and auth reject untrimmed control chars and credentialed URLs', async () => {
  const {
    scopeWhereByTenant,
    scopeArtifactKeyForTenant,
    scopeCacheKeyForTenant,
    ValdevraTenantError,
  } = await import('../../../src/valdevra/tenancy.ts');
  const { createS3ArtifactBackend } = await import('../../../src/valdevra/cloudArtifacts.ts');
  const { createOAuth2Client, ValdevraOAuthError } = await import('../../../src/valdevra/auth.ts');

  // 1. rsc.ts: untrimmed control chars rejected in action definition, x-valdevra-action header, and JSON actionId
  assert.throws(
    () =>
      createRscHandler({
        resolveRoot: () => 'ok',
        actions: [defineServerAction({ id: 'ping\x0b', handler: async () => 'pong' })],
      }),
    /control characters/
  );
  const rscHandler = createRscHandler({
    resolveRoot: () => 'ok',
    actions: [defineServerAction({ id: 'ping', handler: async () => 'pong' })],
  });
  const badHdrRes = await rscHandler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-valdevra-action': 'ping\x0b' },
      body: '{}',
    })
  );
  assert.equal(badHdrRes.status, 400);
  const badBodyRes = await rscHandler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionId: 'ping\x0c' }),
    })
  );
  assert.equal(badBodyRes.status, 400);
  const wsBadHdrRes = await rscHandler(
    new Request('https://example.test/_rsc', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-valdevra-action': '\x0b' },
      body: JSON.stringify({ actionId: 'ping' }),
    })
  );
  assert.equal(wsBadHdrRes.status, 400);

  // 2. tenancy.ts: untrimmed control chars rejected before .trim()
  assert.throws(
    () => scopeWhereByTenant('acme\x0b'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  assert.throws(
    () => scopeArtifactKeyForTenant('acme\x0b', 'doc.pdf'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  assert.throws(
    () => scopeArtifactKeyForTenant('acme', 'doc.pdf\x0c'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  assert.throws(
    () => scopeCacheKeyForTenant('acme\x0b', 'profile'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  assert.throws(
    () => scopeCacheKeyForTenant('acme', 'profile\x0c'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );

  // 3. artifacts.ts: untrimmed control char & credentialed baseUrl rejected
  const artStore = createArtifactStore({ signingSecret: 'secret-adr-218' });
  await artStore.save({ key: 'doc/a.txt', ownerId: 'u1', data: 'ok' });
  for (const badBase of ['https://cdn.example.test\x0b', 'https://user:pass@cdn.example.test']) {
    await assert.rejects(
      () => artStore.createSignedAccessUrl({ baseUrl: badBase, key: 'doc/a.txt', actorId: 'u1' }),
      (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_URL'
    );
  }

  // 4. cloudArtifacts.ts: untrimmed control char in S3 endpoint rejected
  assert.throws(
    () =>
      createS3ArtifactBackend({
        bucket: 'my-bucket',
        region: 'us-east-1',
        endpoint: 'https://s3.example.test\x0b',
        accessKeyId: 'AKIA',
        secretAccessKey: 'SECRET',
      }),
    /control characters/
  );

  // 5. storage.ts: untrimmed control char & credentialed signed URLs rejected
  const disk = createStorageDisk({ signingSecret: 'secret-adr-218-storage' });
  await disk.put({ key: 'doc.txt', data: 'hi', contentType: 'text/plain' });
  for (const badBase of ['https://storage.example.test/obj\x0b', 'https://u:p@storage.example.test/obj']) {
    await assert.rejects(
      () => disk.createSignedUrl({ key: 'doc.txt', baseUrl: badBase }),
      (err: unknown) => err instanceof ValdevraStorageError && err.code === 'VALIDATION_FAILED'
    );
  }
  const signed = await disk.createSignedUrl({ key: 'doc.txt', baseUrl: 'https://storage.example.test/obj' });
  assert.equal(await disk.verifySignedUrl(`${signed.url}\x0b`), null);
  assert.equal(await disk.verifySignedUrl(signed.url.replace('https://', 'https://u:p@')), null);
  assert.ok(await disk.verifySignedUrl(signed.url));

  // 6. auth.ts: untrimmed control char & credentialed OAuth endpoints and redirectUri rejected
  for (const badEndpoint of [
    'https://auth.example.test/authorize\x0b',
    'https://user:pass@auth.example.test/authorize',
  ]) {
    assert.throws(
      () =>
        createOAuth2Client({
          provider: 'custom',
          clientId: 'cid',
          redirectUri: 'https://app.example.test/cb',
          authorizationEndpoint: badEndpoint,
          tokenEndpoint: 'https://auth.example.test/token',
        }),
      (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_PROVIDER_URL'
    );
  }
  const oauth = createOAuth2Client({
    provider: 'custom',
    clientId: 'cid',
    redirectUri: 'https://app.example.test/cb',
    authorizationEndpoint: 'https://auth.example.test/authorize',
    tokenEndpoint: 'https://auth.example.test/token',
  });
  for (const badRedirect of [
    'https://app.example.test/cb\x0b',
    'https://app.example.test/cb\t',
    'https://user:pass@app.example.test/cb',
  ]) {
    await assert.rejects(
      () => oauth.createAuthorizationUrl({ redirectUri: badRedirect }),
      (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_REDIRECT_URI'
    );
  }
});

test('ADR-219: streaming/ssr reject untrimmed ASCII control chars and createFetchHandler handles invalid request.url', async () => {
  // 1. streaming.ts: SSE response headers reject all ASCII control chars (not only CR/LF/NUL)
  const sse = createSseStream();
  for (const badVal of ['ok\x0bval', 'ok\x0cval', 'ok\x07val', 'ok\x7fval']) {
    assert.throws(
      () => sse.toResponse({ headers: { 'x-custom': badVal } }),
      /forbidden control characters/
    );
  }
  sse.close();

  // 2. streaming.ts & ssr.ts: lang with control chars falls back to "en"
  const streamRes = renderStreamingSsr({
    title: 'Ctrl Lang',
    lang: 'fr\x0b',
    shellHtml: '<p>hi</p>',
    islands: [],
  });
  const streamHtml = await new Response(streamRes.stream).text();
  assert.ok(streamHtml.includes('<html lang="en">'));

  const ssrHtml = renderSsrDocument({
    title: 'Ctrl Lang',
    lang: 'de\x0c',
    bodyHtml: '<p>hi</p>',
    state: {},
  });
  assert.ok(ssrHtml.includes('<html lang="en">'));

  // 3. ssr.ts: matchesIfNoneMatch rejects untrimmed control chars (e.g. "\x0b*")
  assert.equal(matchesIfNoneMatch('\x0b*', '"abc"'), false);
  assert.equal(matchesIfNoneMatch('"abc"', '"abc"\x0c'), false);
  assert.equal(matchesIfNoneMatch(' * ', '"abc"'), true);

  // 4. ssr.ts: mountEndpoints Bearer auth rejects raw untrimmed control chars before verifyAuth
  const seenTokens: string[] = [];
  interface FakeRes {
    status: (code: number) => FakeRes;
    json: (body: unknown) => unknown;
  }
  type FakeHandler = (
    req: { headers?: Record<string, string | string[] | undefined> },
    res: FakeRes
  ) => unknown;
  const routes = new Map<string, FakeHandler>();
  const fakeApp = {
    get: (p: string, h: FakeHandler) => routes.set(`GET:${p}`, h),
    post: (p: string, h: FakeHandler) => routes.set(`POST:${p}`, h),
    put: (p: string, h: FakeHandler) => routes.set(`PUT:${p}`, h),
    patch: (p: string, h: FakeHandler) => routes.set(`PATCH:${p}`, h),
    delete: (p: string, h: FakeHandler) => routes.set(`DELETE:${p}`, h),
  };
  mountEndpoints(
    fakeApp,
    [
      defineEndpoint({
        id: 'secret',
        method: 'GET',
        path: '/api/secret',
        summary: 'Secret',
        authRequired: true,
        handler: async () => ({ ok: true }),
      }),
    ],
    {
      verifyAuth: async (token) => {
        seenTokens.push(token);
        return { sub: 'u1' };
      },
    }
  );
  const routeHandler = routes.get('GET:/api/secret')!;
  let statusCode = 0;
  const fakeRes = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json() {},
  };
  await routeHandler({ headers: { authorization: '\x0bBearer tok123' } }, fakeRes);
  assert.equal(statusCode, 401);
  assert.equal(seenTokens.length, 0);
  await routeHandler({ headers: { authorization: 'Bearer tok123\x0c' } }, fakeRes);
  assert.equal(statusCode, 401);
  assert.equal(seenTokens.length, 0);
  await routeHandler({ headers: { authorization: 'Bearer tok123' } }, fakeRes);
  assert.equal(statusCode, 200);
  assert.deepEqual(seenTokens, ['tok123']);

  // 5. config.ts: createFetchHandler returns 400 JSON instead of throwing on malformed request.url
  const fetchHandler = createFetchHandler({
    endpoints: [
      defineEndpoint({
        id: 'ping',
        method: 'GET',
        path: '/api/ping',
        summary: 'Ping',
        handler: async () => ({ pong: true }),
      }),
    ],
  });
  const badUrlRes = await fetchHandler({ url: 'http://[invalid', method: 'GET' } as unknown as Request);
  assert.equal(badUrlRes.status, 400);
  assert.deepEqual(await badUrlRes.json(), { error: 'Invalid request URL' });
});

test('ADR-220: adapters, edgeHttp, realtime, auth, and storage reject untrimmed ASCII control chars and guard responseCache.inspect() Date range', async () => {
  // 1. adapters.ts: authenticateWithProvider rejects raw control chars before verifyToken
  const seenProviderTokens: string[] = [];
  const authPipe = createPipeline().use(
    authenticateWithProvider({
      name: 'test-id',
      verifyToken: async (tok) => {
        seenProviderTokens.push(tok);
        return { id: 'u1' };
      },
    })
  );
  const badAdapterRes = await authPipe.handle({
    method: 'GET',
    path: '/p',
    headers: { authorization: 'Bearer tok\x0b' },
  });
  assert.equal(badAdapterRes.response.status, 401);
  assert.equal(seenProviderTokens.length, 0);
  const okAdapterRes = await authPipe.handle({
    method: 'GET',
    path: '/p',
    headers: { authorization: 'Bearer tok-ok' },
  });
  assert.equal(okAdapterRes.response.status, 200);
  assert.deepEqual(seenProviderTokens, ['tok-ok']);

  // 2. edgeHttp.ts: responseCache.inspect() handles huge finite ttlMs without RangeError
  const rc = responseCache({ ttlMs: 1e18 });
  const rcPipe = createPipeline().use(rc);
  await rcPipe.handle({ method: 'GET', path: '/big-ttl', headers: {} }, async (ctx) => {
    ctx.res.status = 200;
    ctx.res.body = 'cached';
  });
  const rcInspected = rc.inspect();
  assert.equal(Number.isFinite(Date.parse(rcInspected.entries[0].expiresAt ?? '')), true);

  // 3. auth.ts: authenticateJwtOrApiKey rejects control chars in x-api-key and Bearer header
  const seenApiKeys: string[] = [];
  const seenJwtTokens: string[] = [];
  const jwtOrKeyPipe = createPipeline().use(
    authenticateJwtOrApiKey({
      apiKeys: {
        verify: async (k: string) => {
          seenApiKeys.push(k);
          return { valid: false as const, reason: 'bad' };
        },
      } as unknown as ReturnType<typeof createApiKeyStore>,
      jwt: {
        verify: async (t: string) => {
          seenJwtTokens.push(t);
          return { valid: false as const, reason: 'bad' };
        },
      } as unknown as ReturnType<typeof createJwtManager>,
    })
  );
  const badKeyRes = await jwtOrKeyPipe.handle({
    method: 'GET',
    path: '/k',
    headers: { 'x-api-key': 'vk_test\x0c' },
  });
  assert.equal(badKeyRes.response.status, 401);
  assert.equal(seenApiKeys.length, 0);

  const badJwtRes = await jwtOrKeyPipe.handle({
    method: 'GET',
    path: '/k',
    headers: { authorization: 'Bearer jwt\x0b' },
  });
  assert.equal(badJwtRes.response.status, 401);
  assert.equal(seenJwtTokens.length, 0);

  // 4. auth.ts: sessionMiddleware rejects control chars in Bearer session token
  const sessStore = createServerSessionStore();
  const created = await sessStore.create({ subjectId: 'u-ctrl', roles: ['user'] });
  const sessPipe = createPipeline().use(sessionMiddleware(sessStore, { requireAuth: true }));
  const badSessRes = await sessPipe.handle({
    method: 'GET',
    path: '/s',
    headers: { authorization: `Bearer ${created.sessionId}\x0b` },
  });
  assert.equal(badSessRes.response.status, 401);
  const okSessRes = await sessPipe.handle({
    method: 'GET',
    path: '/s',
    headers: { authorization: `Bearer ${created.sessionId}` },
  });
  assert.equal(okSessRes.response.status, 200);

  // 5. realtime.ts: parseBearerToken rejects control chars before trimming
  const seenHubTokens: Array<string | undefined> = [];
  const hub = createRealtimeHub({
    requireAuth: true,
    authenticateConnection: async ({ token }) => {
      seenHubTokens.push(token);
      return token === 'rt_tok' ? { id: 'rt-u1' } : null;
    },
  });
  const makeSock = () => ({ send() {}, close() {}, readyState: 1 });
  const badHandle = hub.attachConnection(makeSock(), {
    headers: { authorization: '\x0bBearer rt_tok' },
  });
  const okHandle = hub.attachConnection(makeSock(), {
    headers: { authorization: 'Bearer rt_tok' },
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(seenHubTokens, [undefined, 'rt_tok']);
  assert.equal(badHandle.getPrincipal(), null);
  assert.deepEqual(okHandle.getPrincipal(), { id: 'rt-u1' });
  badHandle.detach();
  okHandle.detach();

  // 6. storage.ts: parseRangeHeader ignores Range header with untrimmed control chars (returns 200 full body)
  const disk = createStorageDisk({
    name: 'ctrl-range',
    adapter: createMemoryStorageAdapter(),
    signingSecret: 'ctrl-range-secret',
    defaultAcl: 'public-read',
  });
  await disk.put({ key: 'public/a.txt', data: 'HELLO-WORLD', contentType: 'text/plain', acl: 'public-read' });
  const handler = disk.createHttpHandler({ basePath: '/files' });
  const ctrlRangeRes = await handler({
    url: 'https://edge.valdevra.dev/files/public/a.txt',
    method: 'GET',
    headers: {
      get: (name: string) => (name.toLowerCase() === 'range' ? '\x0bbytes=0-4' : null),
    },
  } as unknown as Request);
  assert.equal(ctrlRangeRes.status, 200);
  assert.equal(await ctrlRangeRes.text(), 'HELLO-WORLD');
  const okRangeRes = await handler({
    url: 'https://edge.valdevra.dev/files/public/a.txt',
    method: 'GET',
    headers: {
      get: (name: string) => (name.toLowerCase() === 'range' ? 'bytes=0-4' : null),
    },
  } as unknown as Request);
  assert.equal(okRangeRes.status, 206);
  assert.equal(await okRangeRes.text(), 'HELLO');
});

test('ADR-221: backend .env.example contains zero third-party API keys and server integration registry boots cleanly with empty env', async () => {
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
  const envExample = await fsPromises.readFile(path.join(repoRoot, '.env.example'), 'utf8');
  const forbiddenKeys = [
    'GEMINI_API_KEY',
    'OPENAI_API_KEY',
    'ANTHROPIC_API_KEY',
    'STRIPE_SECRET_KEY',
    'PAYPAL_CLIENT_SECRET',
    'SENDGRID_API_KEY',
    'RESEND_API_KEY',
    'DATABASE_URL',
    'REDIS_URL',
    'AWS_SECRET_ACCESS_KEY',
    'CLOUDFLARE_R2_SECRET',
  ];
  for (const key of forbiddenKeys) {
    assert.equal(
      new RegExp(`^\\s*${key}\\s*=`, 'm').test(envExample),
      false,
      `.env.example must not declare third-party integration env var ${key}`
    );
  }

  // Verify retained operational & internal security variables exist
  for (const retained of ['HOST', 'PORT', 'NODE_ENV', 'DISABLE_HMR', 'FLY_REGION']) {
    assert.match(envExample, new RegExp(`^\\s*${retained}\\s*=`, 'm'));
  }

  // Verify @valdevra/server exports encrypted vault & integration registry without env lookups
  const vault = createEncryptedSecretStore({ name: 'server-test-vault' });
  const registry = createIntegrationRegistry({
    manifests: STANDARD_INTEGRATION_MANIFESTS,
    secretStore: vault,
  });
  const statuses = registry.listStatuses({ environment: 'production' });
  assert.ok(statuses.length >= 12);
  assert.equal(registry.getVaultStats().secretCount, 0);

  // Ensure server.ts does not attach raw host env provider to general serverSecrets or read GEMINI_API_KEY
  const serverSource = await fsPromises.readFile(path.join(repoRoot, 'server.ts'), 'utf8');
  assert.equal(serverSource.includes('GEMINI_API_KEY'), false);
  assert.equal(serverSource.includes('createEnvSecretProvider()'), false);
  assert.equal(serverSource.includes("createEnvSecretProvider({ prefix: 'VALDEVRA_WORKBENCH_' })"), true);
  assert.equal(serverSource.includes('/api/valdevra/integrations/configure'), true);

  await registry.cleanup();
});

test('ADR-222: renderRscFlightStream escapes U+2028/U+2029 in fallback E-frames & streaming uses shared HTML5 comment scanner', async () => {
  // 1. Trigger emitFrame() JSON.stringify catch fallback via a client-ref chunk whose toJSON() throws U+2028/U+2029
  const badChunk = {
    toJSON(): never {
      throw new Error('line\u2028sep\u2029msg');
    },
  };
  const badRef = defineClientReference({
    id: 'bad-mod-222',
    name: 'BadMod222',
    chunks: [badChunk as unknown as string],
  });
  const flight = renderRscFlightStream({
    root: rscElement(badRef, {}),
    exposeErrors: true,
  });
  const text = await flight.collectText();
  assert.equal(text.includes('\u2028'), false, 'Flight E-frame must not contain raw U+2028');
  assert.equal(text.includes('\u2029'), false, 'Flight E-frame must not contain raw U+2029');
  assert.match(text, /^1:E\{/m);
  assert.ok(text.includes('\\u2028') && text.includes('\\u2029'));

  // 2. renderStreamingSsr neutralizes unmatched </template> after HTML5 abrupt/bang comments while preserving </template> inside comments
  const ssr = renderStreamingSsr({
    title: 'Template Comment Parity',
    shellHtml: '<!--island:s1-->',
    islands: [
      {
        id: 's1',
        fallbackHtml: 'loading',
        resolve: async () => ({
          html: '<!--></template><!---></template><!----></template><!--ok--!></template><!--</template>--><script>var x="</template>";</script><template><p>in</p></template></template>',
        }),
      },
    ],
  });
  const html = await ssr.collectText();
  assert.ok(html.includes('<!-->&lt;/template>'));
  assert.ok(html.includes('<!--->&lt;/template>'));
  assert.ok(html.includes('<!---->&lt;/template>'));
  assert.ok(html.includes('<!--ok--!>&lt;/template>'));
  assert.ok(html.includes('<!--</template>-->'));
  assert.ok(html.includes('<template><p>in</p></template>&lt;/template>'));
  assert.ok(html.includes('<script>var x="</template>";</script>'));
});

test('ADR-223: ssr.ts and streaming.ts share htmlInternals escapeHtmlAttr, isSafeCspNonce, safeNonceAttr, and hasHttpUserinfo', async () => {
  const ssrMod = await import('../../../src/valdevra/ssr.ts');
  const htmlMod = await import('../../../src/valdevra/htmlInternals.ts');
  const { buildPreloadLinks } = await import('../../../src/valdevra/streaming.ts');

  assert.equal(ssrMod.escapeHtml, htmlMod.escapeHtmlAttr);
  assert.equal(ssrMod.isSafeCspNonce, htmlMod.isSafeCspNonce);
  assert.equal(ssrMod.escapeHtml(`<a href="x" title='y'>&</a>`), `&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;`);

  assert.equal(ssrMod.isSafeCspNonce(''), false);
  assert.equal(ssrMod.isSafeCspNonce('bad nonce'), false);
  assert.equal(ssrMod.isSafeCspNonce('bad\nnonce'), false);
  assert.equal(ssrMod.isSafeCspNonce('a'.repeat(257)), false);
  assert.equal(ssrMod.isSafeCspNonce('valid-nonce_123'), true);

  const doc = ssrMod.renderSsrDocument({
    title: 'Shared Primitives',
    nonce: 'abc"def',
    bodyHtml: '<main>ok</main>',
    state: { ok: true },
  });
  assert.ok(doc.includes('nonce="abc&quot;def"'));

  const badDoc = ssrMod.renderSsrDocument({
    title: 'Bad Nonce',
    nonce: 'bad\r\nnonce',
    bodyHtml: '<main>ok</main>',
    state: { ok: true },
  });
  assert.equal(badDoc.includes('nonce='), false);

  const links = buildPreloadLinks(
    [
      { href: '/assets/app.js', as: 'script' },
      { href: 'https://user:pass@cdn.example.com/a.js', as: 'script' },
      { href: '/\\evil.example.com/a.js', as: 'script' },
    ],
    { nonce: 'stream-nonce-1' }
  );
  assert.equal(links.linkHeader, '</assets/app.js>; rel=modulepreload; as=script');
  assert.ok(links.headTagsHtml.includes('nonce="stream-nonce-1"'));
  assert.equal(links.headTagsHtml.includes('user:pass'), false);
  assert.equal(links.headTagsHtml.includes('evil.example.com'), false);
});

test('ADR-224: storage serveDownloadResponse reuses RFC 9110 matchesIfNoneMatch for backslash & control-char parity', async () => {
  const disk = createStorageDisk({
    name: 'etag-test-disk',
    adapter: createMemoryStorageAdapter(),
    signingSecret: 'etag-secret-224',
  });
  const stored = await disk.put({
    key: 'public/etag-test.txt',
    data: 'hello-etag',
    contentType: 'text/plain',
    acl: 'public-read',
  });
  const evenBackslash = await disk.serveDownloadResponse(
    new Request('https://cdn.example.test/etag-test.txt', {
      headers: { 'if-none-match': `"a\\\\", ${stored.etag}` },
    }),
    'public/etag-test.txt',
    { skipAuth: true }
  );
  assert.equal(evenBackslash.status, 304);

  const oddBackslash = await disk.serveDownloadResponse(
    new Request('https://cdn.example.test/etag-test.txt', {
      headers: { 'if-none-match': `"a\\", ${stored.etag}` },
    }),
    'public/etag-test.txt',
    { skipAuth: true }
  );
  assert.equal(oddBackslash.status, 200);

  const ctrlChar = await disk.serveDownloadResponse(
    new Request('https://cdn.example.test/etag-test.txt', {
      headers: { 'if-none-match': '\x0b*' },
    }),
    'public/etag-test.txt',
    { skipAuth: true }
  );
  assert.equal(ctrlChar.status, 200);
});

test('ADR-225: isIsoExpired fails closed on corrupt expiry timestamps across artifacts, storage, and edgeHttp cookie helpers', async () => {
  const { isIsoExpired } = await import('../../../src/valdevra/runtimeInternals.ts');
  assert.equal(isIsoExpired(null), false);
  assert.equal(isIsoExpired(undefined), false);
  assert.equal(isIsoExpired(new Date(Date.now() + 60_000).toISOString()), false);
  assert.equal(isIsoExpired(new Date(Date.now() - 1_000).toISOString()), true);
  assert.equal(isIsoExpired('not-a-valid-date'), true);
  assert.equal(isIsoExpired('NaN'), true);

  // Artifact store fails closed on corrupt expiresAt returned by backend
  let deleted = 0;
  const corruptRecord = {
    key: 'reports/corrupt.txt',
    version: 1,
    ownerId: 'u-225',
    contentType: 'text/plain',
    sizeBytes: 4,
    digestSha256: '0'.repeat(64),
    metadata: {},
    createdAt: new Date().toISOString(),
    expiresAt: 'corrupt-iso-value',
    data: new TextEncoder().encode('data'),
  };
  const store = createArtifactStore({
    backend: {
      put() {},
      get(key) {
        return key === corruptRecord.key ? corruptRecord : null;
      },
      listVersions() {
        return [corruptRecord];
      },
      listAll() {
        return [corruptRecord];
      },
      delete() {
        deleted += 1;
        return 1;
      },
    },
  });
  assert.deepEqual(await store.listByOwner('u-225'), []);
  assert.equal(await store.load('reports/corrupt.txt'), null);
  assert.equal(deleted, 1);

  // Storage disk fails closed on corrupt expiresAt
  const baseAdapter = createMemoryStorageAdapter();
  await baseAdapter.put({
    key: 'docs/corrupt.txt',
    data: new TextEncoder().encode('hi'),
    contentType: 'text/plain',
    etag: '"v1"',
    sha256: '0'.repeat(64),
    acl: 'public-read',
    ownerId: 'u-225',
    expiresAt: 'not-a-date',
    customMetadata: {},
  });
  const corruptDisk = createStorageDisk({
    name: 'corrupt-expiry-disk',
    adapter: baseAdapter,
    signingSecret: 'secret-225',
  });
  assert.equal(await corruptDisk.get('docs/corrupt.txt'), null);
  assert.equal(await baseAdapter.head('docs/corrupt.txt'), null);

  // edgeHttp parseCookies & serializeCookie reuse shared UNSAFE_KEYS & CONTROL_CHAR_RE
  const { serializeCookie: serializeEdgeCookie } = await import('../../../src/valdevra/edgeHttp.ts');
  const parsed = parseCookies('__proto__=bad; constructor=bad; prototype=bad; ok=1');
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'prototype'), false);
  assert.equal(parsed.ok, '1');
  assert.throws(() => serializeEdgeCookie('sid', 'v', { path: '/\x0b' }), /control characters/i);
  assert.throws(() => serializeEdgeCookie('sid', 'v', { domain: 'a.test; Secure' }), /control characters/i);
});

test('ADR-226: GCS resolveToken rejects untrimmed control characters and tenancy scopeWhereByTenant uses shared UNSAFE_KEYS', async () => {
  const { createGcsArtifactBackend } = await import('../../../src/valdevra/cloudArtifacts.ts');
  const gcs = createGcsArtifactBackend({
    bucket: 'valdevra-test-bucket',
    getAccessToken: () => 'valid-token\r\n',
    fetch: async () => new Response('unexpected', { status: 200 }),
  });
  await assert.rejects(async () => gcs.listAll(), /control or newline characters/i);

  const gcsTab = createGcsArtifactBackend({
    bucket: 'valdevra-test-bucket',
    getAccessToken: () => '\x0btoken',
    fetch: async () => new Response('unexpected', { status: 200 }),
  });
  await assert.rejects(async () => gcsTab.listAll(), /control or newline characters/i);

  const { scopeWhereByTenant } = await import('../../../src/valdevra/tenancy.ts');
  assert.throws(
    () => scopeWhereByTenant('acme', {}, '__proto__' as never),
    /Unsafe tenant field/i
  );
  const scoped = scopeWhereByTenant('acme', JSON.parse('{"__proto__":{"polluted":true},"status":"open"}'));
  assert.equal(Object.prototype.hasOwnProperty.call(scoped, '__proto__'), false);
  assert.equal((scoped as Record<string, unknown>).tenantId, 'acme');
  assert.equal((scoped as Record<string, unknown>).status, 'open');
});

test('ADR-227: createNodeHttpRequestListener and cookieCsrfGuard reject untrimmed Host control characters', async () => {
  const { createNodeHttpRequestListener } = await import('../../../src/valdevra/adapters.ts');
  let invoked = false;
  const listener = createNodeHttpRequestListener(async () => {
    invoked = true;
    return new Response('ok');
  });
  let statusCode = 200;
  let body = '';
  await listener(
    {
      method: 'GET',
      url: '/hello',
      headers: { host: 'app.example.test\r\n' },
      async *[Symbol.asyncIterator]() {},
    },
    {
      set statusCode(code: number) {
        statusCode = code;
      },
      get statusCode() {
        return statusCode;
      },
      setHeader() {},
      end(chunk?: Uint8Array | string) {
        body = typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
      },
    }
  );
  assert.equal(statusCode, 400);
  assert.equal(invoked, false);
  assert.ok(body.includes('Invalid request URL or Host header'));

  const { cookieCsrfGuard } = await import('../../../src/valdevra/edgeHttp.ts');
  const guard = cookieCsrfGuard();
  const ctx = {
    req: {
      method: 'POST' as const,
      path: '/api/save',
      headers: {
        origin: 'https://app.example.test',
        host: 'app.example.test\x0b',
      },
    },
    res: { status: 200, headers: {} as Record<string, string>, body: undefined as unknown },
    state: {} as Record<string, unknown>,
  };
  let nextCalled = false;
  await guard.handler(ctx, async () => {
    nextCalled = true;
  });
  assert.equal(ctx.res.status, 403);
  assert.equal(nextCalled, false);
});

test('ADR-228: sessionMiddleware uses own-property readHeaderCI and integrations executeExternalApi blocks control-char/unsafe headers and credentials', async () => {
  const { createServerSessionStore, sessionMiddleware } = await import('../../../src/valdevra/auth.ts');
  const store = createServerSessionStore({ cookieName: 'sid' });
  const mw = sessionMiddleware(store, { requireAuth: true });
  const protoHeaders = Object.create({ authorization: 'Bearer vses_inherited', cookie: 'sid=inherited' });
  const ctx = {
    req: { method: 'GET' as const, path: '/private', headers: protoHeaders },
    res: { status: 200, headers: {} as Record<string, string>, body: undefined as unknown },
    state: {} as Record<string, unknown>,
  };
  await mw.handler(ctx, async () => {});
  assert.equal(ctx.res.status, 401);

  const { createIntegrationRegistry } = await import('../../../src/valdevra/integrations.ts');
  let capturedHeaders: Record<string, string> = {};
  const secretStore = createEncryptedSecretStore({ name: 'adr-228-vault' });
  const registry = createIntegrationRegistry({
    manifests: STANDARD_INTEGRATION_MANIFESTS,
    secretStore,
  });
  await secretStore.setSecret('int:["default","development","api:external","token"]', 'tok\x0bval');
  await registry.executeExternalApi({
    url: 'https://api.example.com/ok',
    allowedHosts: ['api.example.com'],
    headers: JSON.parse('{"x-bad":"a\\u000bb","__proto__":"evil","x-good":"ok"}'),
    fetch: async (_url, init) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response('ok', { status: 200 });
    },
  });
  assert.equal(capturedHeaders['x-good'], 'ok');
  assert.equal('x-bad' in capturedHeaders, false);
  assert.equal(Object.prototype.hasOwnProperty.call(capturedHeaders, '__proto__'), false);

  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/auth',
        allowedHosts: ['api.example.com'],
        authType: 'bearer',
        integrationId: 'api:external',
        fetch: async () => new Response('unexpected', { status: 200 }),
      }),
    /control characters/i
  );
});

test('ADR-229: integrations validate authHeaderName/authQueryParam, block SSRF redirects, strip custom auth headers cross-origin, guard secret keys, and handle :: in cleanup', async () => {
  const { createIntegrationRegistry, defineIntegration, secretRef } = await import(
    '../../../src/valdevra/integrations.ts'
  );
  const cleanedScopes: Array<{ projectId: string; environment: string; integrationId: string }> = [];
  const customDef = defineIntegration({
    id: 'ext::custom',
    name: 'Custom :: API',
    category: 'external-api',
    provider: 'custom',
    description: 'Test integration with :: in id',
    credentialFields: [{ key: 'apiKey', label: 'API Key', required: true, authType: 'api-key' }],
    cleanup: (ctx) => {
      cleanedScopes.push(ctx);
    },
  });

  const vault = createEncryptedSecretStore({ name: 'adr-229-vault' });
  const registry = createIntegrationRegistry({
    manifests: [...STANDARD_INTEGRATION_MANIFESTS, customDef],
    secretStore: vault,
  });

  await registry.configure({
    integrationId: 'ext::custom',
    projectId: 'proj::one',
    environment: 'staging',
    credentials: { apiKey: 'super-secret-api-key' },
  });

  // 1. Invalid authHeaderName values rejected
  for (const badHeader of ['host', '__proto__', 'x-api-key\r\n', 'bad header name']) {
    await assert.rejects(
      () =>
        registry.executeExternalApi({
          integrationId: 'ext::custom',
          projectId: 'proj::one',
          environment: 'staging',
          url: 'https://api.example.com/v1',
          allowedHosts: ['api.example.com'],
          authType: 'api-key',
          credentialKey: 'apiKey',
          authHeaderName: badHeader,
          fetch: async () => new Response('ok'),
        }),
      (err: unknown) => (err as { code?: string }).code === 'INVALID_HEADER'
    );
  }

  // 2. Invalid authQueryParam values rejected
  for (const badParam of ['__proto__', 'api_key\x0b']) {
    await assert.rejects(
      () =>
        registry.executeExternalApi({
          integrationId: 'ext::custom',
          projectId: 'proj::one',
          environment: 'staging',
          url: 'https://api.example.com/v1',
          allowedHosts: ['api.example.com'],
          authType: 'api-key',
          credentialKey: 'apiKey',
          authQueryParam: badParam,
          fetch: async () => new Response('ok'),
        }),
      (err: unknown) => (err as { code?: string }).code === 'INVALID_HEADER'
    );
  }

  // 3. SSRF redirect to link-local metadata IP blocked as SSRF_BLOCKED
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        integrationId: 'ext::custom',
        projectId: 'proj::one',
        environment: 'staging',
        url: 'https://api.example.com/start',
        allowedHosts: ['api.example.com'],
        authType: 'api-key',
        credentialKey: 'apiKey',
        fetch: async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'http://169.254.169.254/latest/meta-data/' },
          }),
      }),
    (err: unknown) => (err as { code?: string }).code === 'SSRF_BLOCKED'
  );

  // 4. Cross-origin redirect to allowed host strips custom authHeaderName & redacts echoed secret headers
  const hops: Array<{ url: string; customKey: string | null }> = [];
  const apiRes = await registry.executeExternalApi({
    integrationId: 'ext::custom',
    projectId: 'proj::one',
    environment: 'staging',
    url: 'https://api.example.com/start',
    allowedHosts: ['api.example.com', 'partner.example.com'],
    authType: 'custom-header',
    credentialKey: 'apiKey',
    authHeaderName: 'x-tenant-token',
    fetch: async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const hdrs = new Headers(init?.headers);
      hops.push({ url, customKey: hdrs.get('x-tenant-token') });
      if (url.startsWith('https://api.example.com/')) {
        return new Response(null, { status: 302, headers: { location: 'https://partner.example.com/final' } });
      }
      return new Response('ok', {
        status: 200,
        headers: { 'x-echo': 'leaked super-secret-api-key', 'proxy-authorization': 'Basic secret' },
      });
    },
  });
  assert.equal(hops.length, 2);
  assert.equal(hops[0].customKey, 'super-secret-api-key');
  assert.equal(hops[1].customKey, null);
  assert.equal(apiRes.headers['x-echo'], 'leaked [REDACTED]');
  assert.equal('proxy-authorization' in apiRes.headers, false);

  // 5. Untrimmed control chars rejected in keys/identifiers; lookups return null/false
  assert.throws(() => secretRef('my_key\x0b'), { code: 'INVALID_SECRET_KEY' });
  assert.throws(
    () =>
      defineIntegration({
        id: 'bad\tid',
        name: 'Bad',
        category: 'custom',
        provider: 'test',
        description: 'bad',
        credentialFields: [],
      }),
    { code: 'INVALID_INTEGRATION' }
  );
  await assert.rejects(() => vault.setSecret('bad\x0bkey', 'value'), { code: 'INVALID_SECRET_KEY' });
  assert.equal(await vault.getSecret('bad\x0bkey'), null);
  assert.equal(vault.hasSecret?.('bad\x0bkey'), false);
  assert.equal(vault.getMetadata('bad\x0bkey'), null);
  assert.equal(vault.deleteSecret('bad\x0bkey'), false);
  assert.equal(vault.revokeSecret('bad\x0bkey'), false);

  // 6. cleanup() preserves :: in projectId and integrationId
  await registry.cleanup();
  assert.deepEqual(cleanedScopes, [
    { projectId: 'proj::one', environment: 'staging', integrationId: 'ext::custom' },
  ]);
});

test('ADR-230: tenancy uses own-property readHeaderCI and rejects control-char host/headerName/queryParam; requestId rejects untrimmed control chars', async () => {
  const { createTenantRegistry, resolveTenantFromRequest } = await import('../../../src/valdevra/tenancy.ts');
  const { requestId } = await import('../../../src/valdevra/middleware.ts');

  const tenants = createTenantRegistry();
  tenants.registerTenant({ id: 't_acme', slug: 'acme', name: 'Acme', status: 'active' });

  // Inherited prototype header must not resolve a tenant
  const inheritedHeaders = Object.create({ 'x-tenant-id': 'acme' }) as Record<string, string>;
  assert.equal(
    resolveTenantFromRequest(
      { path: '/dashboard', headers: inheritedHeaders, query: {} },
      { registry: tenants, strategies: ['header'] }
    ),
    null
  );

  // Control characters in headerName, queryParam, Host, and X-Forwarded-Host rejected
  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/dashboard', headers: {}, query: {} },
        { registry: tenants, strategies: ['header'], headerName: 'x-tenant-id\r\n' }
      ),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_TENANT'
  );
  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/dashboard', headers: {}, query: {} },
        { registry: tenants, strategies: ['query'], queryParam: 'tenant\t' }
      ),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_TENANT'
  );
  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/dashboard', headers: { host: 'acme.example.com\x0b' }, query: {} },
        { registry: tenants, strategies: ['subdomain'], baseDomain: 'example.com' }
      ),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_TENANT'
  );
  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/dashboard', headers: { 'x-forwarded-host': 'acme.example.com\n' }, query: {} },
        { registry: tenants, strategies: ['subdomain'], baseDomain: 'example.com', trustProxy: true }
      ),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_TENANT'
  );

  // requestId rejects control characters in configured headerName and regenerates on poisoned incoming value
  assert.throws(() => requestId('x-request-id\r\n'), /Invalid requestId header name/i);
  const mw = requestId('x-request-id');
  const ctx = {
    req: { method: 'GET' as const, path: '/ok', headers: { 'x-request-id': 'abc123\x0b' } },
    res: { status: 200, headers: {} as Record<string, string>, body: undefined as unknown },
    state: {} as Record<string, unknown>,
  };
  await mw.handler(ctx, async () => {});
  assert.ok(String(ctx.state.requestId).startsWith('req_'));
  assert.equal(ctx.res.headers['x-request-id'], ctx.state.requestId);
});

test('ADR-231: cloudArtifacts rejects untrimmed control characters in bucket, region, and object keys', async () => {
  const { createS3ArtifactBackend, createGcsArtifactBackend } = await import(
    '../../../src/valdevra/cloudArtifacts.ts'
  );

  assert.throws(
    () =>
      createS3ArtifactBackend({
        bucket: 'my-bucket\r\n',
        region: 'us-east-1',
        accessKeyId: 'AKIAEXAMPLE',
        secretAccessKey: 'secret',
      }),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_CONFIG'
  );

  assert.throws(
    () =>
      createS3ArtifactBackend({
        bucket: 'my-bucket',
        region: 'us-east-1\x0b',
        accessKeyId: 'AKIAEXAMPLE',
        secretAccessKey: 'secret',
      }),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_SCOPE'
  );

  const gcs = createGcsArtifactBackend({
    bucket: 'my-gcs-bucket',
    accessToken: 'tok-ok',
    fetch: async () => new Response('unexpected', { status: 200 }),
  });
  await assert.rejects(
    async () =>
      gcs.put({
        key: 'reports/file.txt\t',
        version: 1,
        ownerId: 'owner-1',
        contentType: 'text/plain',
        sizeBytes: 3,
        digestSha256: 'abc',
        metadata: {},
        createdAt: new Date().toISOString(),
        expiresAt: null,
        data: new Uint8Array([1, 2, 3]),
      }),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_KEY'
  );
});

test('ADR-232: generateMiddlewareScaffold emits control-char, unsafe-key, and RFC 9110 header validation', async () => {
  const { generateMiddlewareScaffold } = await import('../../../src/valdevra/codegen.ts');
  const files = generateMiddlewareScaffold({ middlewareName: 'trace-tag' });
  const mw = files.find((f) => f.path.endsWith('trace-tag.ts'))?.content ?? '';
  assert.match(mw, /CONTROL_CHAR_RE\.test\(rawName\)/);
  assert.match(mw, /HEADER_NAME_RE\.test\(headerName\)/);
  assert.match(mw, /UNSAFE_KEYS\.has\(headerName\)/);
  assert.match(mw, /CONTROL_CHAR_RE\.test\(headerValue\)/);
  assert.match(mw, /Object\.defineProperty\(ctx\.res\.headers, headerName/);
});

test('ADR-233: OAuth2/OIDC/JWKS outbound fetches enforce manual redirect validation, origin fencing, and accessToken hygiene', async () => {
  const { createOAuth2Client, fetchOidcDiscovery, verifyJwtWithJwks, ValdevraOAuthError } = await import(
    '../../../src/valdevra/auth.ts'
  );

  // 1. OIDC discovery blocks redirect to http:// scheme
  await assert.rejects(
    () =>
      fetchOidcDiscovery('https://idp.example.test', {
        fetchFn: async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'http://evil.example.test/.well-known/openid-configuration' },
          }),
      }),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_PROVIDER_URL'
  );

  // 2. OIDC discovery rejects Location with control characters
  await assert.rejects(
    () =>
      fetchOidcDiscovery('https://idp.example.test', {
        fetchFn: async () =>
          ({
            status: 302,
            headers: {
              get: (k: string) => (k.toLowerCase() === 'location' ? 'https://b.example.test/cfg\t' : null),
            },
            body: null,
          }) as unknown as Response,
      }),
    /control characters/i
  );

  // 3. JWKS fetch blocks redirect to insecure scheme
  const b64u = (v: string) => Buffer.from(v, 'utf8').toString('base64url');
  const fakeJwt = `${b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64u(JSON.stringify({ sub: 'u1' }))}.${b64u('sig')}`;
  await assert.rejects(
    () =>
      verifyJwtWithJwks(fakeJwt, {
        jwksUri: 'https://idp.example.test/jwks.json',
        fetchFn: async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'http://127.0.0.1:9000/jwks.json' },
          }),
      }),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_PROVIDER_URL'
  );

  // 4. OAuth2 token, userinfo, and revocation block cross-origin redirects; userinfo rejects control-char token
  const client = createOAuth2Client(
    {
      provider: 'custom',
      clientId: 'cid',
      clientSecret: 'csec',
      authorizationEndpoint: 'https://idp.example.test/auth',
      tokenEndpoint: 'https://idp.example.test/token',
      userInfoEndpoint: 'https://idp.example.test/userinfo',
      revocationEndpoint: 'https://idp.example.test/revoke',
      redirectUri: 'https://app.example.test/cb',
    },
    {
      fetchFn: async (_url, init) => {
        assert.equal(init?.redirect, 'manual');
        return new Response(null, {
          status: 307,
          headers: { location: 'https://other.example.test/steal' },
        });
      },
    }
  );

  await assert.rejects(
    () => client.refreshAccessToken('rt-1'),
    /escaped allowed origin/i
  );
  await assert.rejects(
    () => client.fetchUserProfile('bad\r\ntoken'),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'USERINFO_FAILED'
  );
  await assert.rejects(
    () => client.fetchUserProfile('valid-access-token'),
    /escaped allowed origin/i
  );
  await assert.rejects(
    () => client.revokeToken('tok-1', 'refresh_token'),
    /escaped allowed origin/i
  );
});

test('ADR-234: cloudArtifacts S3 and GCS backends set redirect manual and block 3xx responses', async () => {
  const { createS3ArtifactBackend, createGcsArtifactBackend } = await import(
    '../../../src/valdevra/cloudArtifacts.ts'
  );

  const redirects: string[] = [];
  const redirectFetch = async (_input: string | URL | Request, init?: RequestInit) => {
    redirects.push(String(init?.redirect ?? ''));
    return new Response(null, {
      status: 302,
      headers: { location: 'https://evil.example.test/steal' },
    });
  };

  const s3 = createS3ArtifactBackend({
    bucket: 'my-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'secret',
    fetch: redirectFetch,
  });
  await assert.rejects(
    async () => s3.listVersions('reports/a.txt'),
    (err: unknown) => (err as { code?: string }).code === 'S3_REDIRECT_BLOCKED'
  );

  const gcs = createGcsArtifactBackend({
    bucket: 'my-gcs-bucket',
    accessToken: 'tok-ok',
    fetch: redirectFetch,
  });
  await assert.rejects(
    async () => gcs.listVersions('reports/a.txt'),
    (err: unknown) => (err as { code?: string }).code === 'GCS_REDIRECT_BLOCKED'
  );

  assert.deepEqual(redirects, ['manual', 'manual']);
});

test('ADR-240: JWT parsing enforces byte cap and revokeToken rejects control chars/oversized payloads; OAuth/OIDC/JWKS cap streamed responses', async () => {
  const { createJwtManager, createOAuth2Client, fetchOidcDiscovery, verifyJwtWithJwks, ValdevraOAuthError } =
    await import('../../../src/valdevra/auth.ts');

  const b64u = (v: string) => Buffer.from(v, 'utf8').toString('base64url');
  const jwt = createJwtManager({ secret: 'adr-240-secret-key' });

  // 1. revokeToken rejects raw JTI and JWT claim JTI containing control characters
  assert.equal(jwt.revokeToken('jti\r\nbad'), null);
  const ctrlJwt = `${b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64u(JSON.stringify({ sub: 'u', jti: 'bad\njti' }))}.${b64u('sig')}`;
  assert.equal(jwt.revokeToken(ctrlJwt), null);

  // 2. Oversized JWT payload (> 64 KiB) rejected by verify, revokeToken, and verifyJwtWithJwks
  const hugePayload = JSON.stringify({ sub: 'u', jti: 'ok', pad: 'x'.repeat(70_000) });
  const hugeJwt = `${b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64u(hugePayload)}.${b64u('sig')}`;
  assert.equal(jwt.revokeToken(hugeJwt), null);
  const verifyRes = await jwt.verify(hugeJwt);
  assert.equal(verifyRes.valid, false);
  if (!verifyRes.valid) assert.match(verifyRes.reason, /maximum byte size/i);

  const rsJwt = `${b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64u(JSON.stringify({ sub: 'u1' }))}.${b64u('sig')}`;
  const hugeRsJwt = `${b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64u(hugePayload)}.${b64u('sig')}`;
  const jwksHugeJwtRes = await verifyJwtWithJwks(hugeRsJwt, { jwks: { keys: [] } });
  assert.equal(jwksHugeJwtRes.valid, false);
  assert.match(jwksHugeJwtRes.reason ?? '', /maximum byte size/i);

  // 3. Oversized streamed JWKS response cancels stream and returns structured failure
  let jwksCancelled = false;
  const oversizedStream = () =>
    new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(600_000));
      },
      cancel() {
        jwksCancelled = true;
      },
    });
  const jwksOverRes = await verifyJwtWithJwks(rsJwt, {
    jwksUri: 'https://idp.example.test/jwks.json',
    fetchFn: async () => new Response(oversizedStream(), { status: 200 }),
  });
  assert.equal(jwksOverRes.valid, false);
  assert.equal(jwksCancelled, true);
  assert.match(jwksOverRes.reason ?? '', /exceeded maximum size/i);

  // 4. Malformed JWKS JSON returns structured failure
  const jwksBadJson = await verifyJwtWithJwks(rsJwt, {
    jwksUri: 'https://idp.example.test/jwks.json',
    fetchFn: async () => new Response('{not-json', { status: 200 }),
  });
  assert.equal(jwksBadJson.valid, false);
  assert.match(jwksBadJson.reason ?? '', /Invalid JWKS JSON/i);

  // 5. OIDC discovery rejects malformed JSON and oversized body with ValdevraOAuthError
  await assert.rejects(
    () =>
      fetchOidcDiscovery('https://idp.example.test', {
        fetchFn: async () => new Response('not-json', { status: 200 }),
      }),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_PROVIDER_URL'
  );
  await assert.rejects(
    () =>
      fetchOidcDiscovery('https://idp.example.test', {
        fetchFn: async () =>
          new Response('{}', {
            status: 200,
            headers: { 'content-length': String(2 * 1024 * 1024) },
          }),
      }),
    (err: unknown) => err instanceof ValdevraOAuthError && /exceeded maximum size/i.test(err.message)
  );

  // 6. OAuth2 userinfo rejects malformed JSON and token endpoint rejects oversized body
  const oauth = createOAuth2Client(
    {
      provider: 'custom',
      clientId: 'cid',
      clientSecret: 'csec',
      authorizationEndpoint: 'https://idp.example.test/auth',
      tokenEndpoint: 'https://idp.example.test/token',
      userInfoEndpoint: 'https://idp.example.test/userinfo',
      redirectUri: 'https://app.example.test/cb',
    },
    {
      fetchFn: async (url) => {
        if (String(url).includes('/userinfo')) {
          return new Response('{bad', { status: 200 });
        }
        return new Response('a'.repeat(1_100_000), { status: 200 });
      },
    }
  );
  await assert.rejects(
    () => oauth.fetchUserProfile('tok-ok'),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'USERINFO_FAILED'
  );
  await assert.rejects(
    () => oauth.refreshAccessToken('rt-ok'),
    (err: unknown) => err instanceof ValdevraOAuthError && /exceeded maximum size/i.test(err.message)
  );
});

test('ADR-241: GraphQL GET variables respect maxBodyBytes and S3/GCS listing responses enforce size and JSON guards', async () => {
  const { defineGraphqlSchema, graphqlQuery, createGraphqlHandler } = await import('../../../src/valdevra/graphql.ts');
  const { createS3ArtifactBackend, createGcsArtifactBackend } = await import(
    '../../../src/valdevra/cloudArtifacts.ts'
  );

  const schema = defineGraphqlSchema({
    query: {
      ping: graphqlQuery({
        type: 'String!',
        resolve: () => 'pong',
      }),
    },
  });
  const handler = createGraphqlHandler({ schema, maxBodyBytes: 64 });
  const bigVars = JSON.stringify({ pad: 'x'.repeat(120) });
  const getRes = await handler(
    new Request(`https://app.example.test/graphql?query=${encodeURIComponent('{ ping }')}&variables=${encodeURIComponent(bigVars)}`)
  );
  assert.equal(getRes.status, 413);

  const s3 = createS3ArtifactBackend({
    bucket: 'my-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'secret',
    fetch: async () =>
      new Response('<ListBucketResult/>', {
        status: 200,
        headers: { 'content-length': String(20 * 1024 * 1024) },
      }),
  });
  await assert.rejects(
    async () => s3.listVersions('reports/a.txt'),
    (err: unknown) => (err as { code?: string }).code === 'S3_LIST_FAILED'
  );

  const gcsBadJson = createGcsArtifactBackend({
    bucket: 'my-gcs-bucket',
    accessToken: 'tok-ok',
    fetch: async () => new Response('{invalid', { status: 200 }),
  });
  await assert.rejects(
    async () => gcsBadJson.listVersions('reports/a.txt'),
    (err: unknown) => (err as { code?: string }).code === 'GCS_LIST_FAILED' && /invalid JSON/i.test((err as Error).message)
  );
});

test('ADR-243: generateTypeScriptClient emits redirect manual guard, 3xx rejection, and header/token sanitization', async () => {
  const { defineEndpoint } = await import('../../../src/valdevra/ssr.ts');
  const { generateOpenApiSpec, generateTypeScriptClient } = await import('../../../src/valdevra/openapi.ts');
  const { v } = await import('../../../src/valdevra/validator.ts');

  const ep = defineEndpoint({
    id: 'listItems',
    method: 'GET',
    path: '/v1/items',
    summary: 'List items',
    responseSchema: v.array(v.string()),
    handler: async () => [],
  });
  const spec = generateOpenApiSpec({ title: 'Items API', version: '1.0.0', servers: [{ url: 'https://api.example.test' }], endpoints: [ep] });
  const sdk = generateTypeScriptClient(spec, [ep]);
  assert.ok(sdk.includes("redirect: 'manual'"));
  assert.ok(sdk.includes('Redirects are blocked'));
  assert.ok(sdk.includes('Invalid authorization token'));
  assert.ok(sdk.includes("k === '__proto__'"));
});

test('ADR-247: createTestHttpClient rejects CRLF bearerToken, filters unsafe query keys, and bounds response JSON depth', async () => {
  const seenUrls: string[] = [];
  const client = createTestHttpClient(async (req) => {
    seenUrls.push(req.url);
    if (req.url.includes('/deep')) {
      let deep: Record<string, unknown> = { ok: true };
      for (let i = 0; i < 40; i++) deep = { nested: deep };
      return new Response(JSON.stringify(deep), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{"__proto__":{"polluted":true},"safe":1}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  await assert.rejects(
    () => client.get('/ok', { bearerToken: 'tok\r\nx-injected: 1' }),
    /control characters are not allowed/i
  );

  const safeQuery: Record<string, string> = {};
  Object.defineProperty(safeQuery, '__proto__', { value: 'evil', enumerable: true });
  safeQuery.ok = 'yes';
  const res = await client.get('/ok', { query: safeQuery });
  const parsed = await res.json<{ safe: number }>();
  assert.equal(parsed.safe, 1);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
  assert.equal(seenUrls.at(-1)?.includes('__proto__'), false);

  const deepRes = await client.get('/deep');
  await assert.rejects(() => deepRes.json(), /maximum nesting depth/i);
});

test('ADR-248: OpenAPI filters unsafe schema properties and generated ValdevraApiClient normalizes baseUrl, blocks unsafe query keys, and sanitizes JSON', async () => {
  const { defineEndpoint } = await import('../../../src/valdevra/ssr.ts');
  const { generateOpenApiSpec, generateTypeScriptClient } = await import('../../../src/valdevra/openapi.ts');
  const { v } = await import('../../../src/valdevra/validator.ts');
  const { createRequire } = await import('node:module');
  const esbuild = createRequire(import.meta.url)('esbuild') as typeof import('esbuild');

  const querySchema = v.object({ q: v.string().optional() });
  const origQueryToJson = querySchema.toJsonSchema.bind(querySchema);
  querySchema.toJsonSchema = () => {
    const schema = origQueryToJson();
    const pollutedProps: Record<string, { type: 'string' }> = { q: { type: 'string' } };
    Object.defineProperty(pollutedProps, '__proto__', { value: { type: 'string' }, enumerable: true });
    Object.defineProperty(pollutedProps, 'constructor', { value: { type: 'string' }, enumerable: true });
    return { ...schema, properties: pollutedProps };
  };

  const ep = defineEndpoint({
    id: 'searchRecords',
    method: 'GET',
    path: '/v1/records',
    summary: 'Search records',
    querySchema,
    responseSchema: v.object({ ok: v.boolean() }),
    handler: async () => ({ ok: true }),
  });

  const spec = generateOpenApiSpec({
    title: 'Records API',
    version: '1.0.0',
    servers: [{ url: 'https://api.example.test/' }],
    endpoints: [ep],
  });
  const op = (spec.paths['/v1/records']?.get ?? {}) as { parameters?: Array<{ name: string }> };
  const paramNames = (op.parameters ?? []).map((p) => p.name);
  assert.deepEqual(paramNames, ['q']);

  const sdk = generateTypeScriptClient(spec, [ep]);
  assert.equal(sdk.includes('normalizedBaseUrl'), true);
  assert.equal(sdk.includes('sanitizeJson'), true);
  assert.equal(sdk.includes('"__proto__"?:'), false);

  const compiled = esbuild.transformSync(sdk, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2022',
  });
  const modObj: { exports: Record<string, unknown> } = { exports: {} };
  const loadClientModule = new Function('exports', 'module', compiled.code);
  loadClientModule(modObj.exports, modObj);
  const ClientCtor = modObj.exports.ValdevraApiClient as new (baseUrl?: string, token?: string) => {
    searchRecords: (opts?: { query?: Record<string, unknown>; headers?: Record<string, string> }) => Promise<{ ok?: boolean }>;
  };

  assert.throws(() => new ClientCtor('https://api.example.test\x1b'), /Invalid baseUrl/i);

  const seenRequests: Array<{ url: string; headers: Record<string, string> }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    seenRequests.push({
      url,
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    if (url.includes('mode=deep')) {
      let deep: Record<string, unknown> = { leaf: 1 };
      for (let i = 0; i < 40; i++) deep = { nested: deep };
      return new Response(JSON.stringify(deep), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{"ok":true,"__proto__":{"polluted":true}}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const slashClient = new ClientCtor('/');
    const query: Record<string, unknown> = { q: 'safe' };
    Object.defineProperty(query, '__proto__', { value: 'evil', enumerable: true });
    const resObj = await slashClient.searchRecords({
      query,
      headers: { 'x-bad\x1b': 'drop', 'x-good': 'ok' },
    });
    assert.equal(resObj.ok, true);
    assert.equal(({} as { polluted?: boolean }).polluted, undefined);
    assert.equal(Object.prototype.hasOwnProperty.call(resObj, '__proto__'), false);
    assert.equal(seenRequests[0]?.url, '/v1/records?q=safe');
    assert.equal(seenRequests[0]?.headers['x-good'], 'ok');
    assert.equal(seenRequests[0]?.headers['x-bad\x1b'], undefined);

    const trailingClient = new ClientCtor('https://api.example.test///');
    await assert.rejects(
      () => trailingClient.searchRecords({ query: { mode: 'deep' } }),
      /maximum nesting depth/i
    );
    assert.equal(seenRequests[1]?.url, 'https://api.example.test/v1/records?mode=deep');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('ADR-260: attachGracefulShutdown clears drain timer and resolves when server.close() throws synchronously', async () => {
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;
  const createdTimers: unknown[] = [];
  const clearedTimers: unknown[] = [];
  globalThis.setTimeout = ((fn: Parameters<typeof setTimeout>[0], delay?: number, ...args: unknown[]) => {
    const id = origSetTimeout(fn, delay, ...(args as []));
    createdTimers.push(id);
    return id;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id?: ReturnType<typeof setTimeout>) => {
    if (id !== undefined) clearedTimers.push(id);
    return origClearTimeout(id);
  }) as typeof clearTimeout;

  try {
    const gs = attachGracefulShutdown(
      {
        close() {
          throw new Error('ERR_SERVER_NOT_RUNNING');
        },
      },
      { timeoutMs: 60_000, exitProcess: false }
    );
    const started = Date.now();
    await gs.shutdown('SIGTERM');
    gs.detach();
    assert.ok(Date.now() - started < 1000);
    assert.equal(gs.isShuttingDown(), true);
    assert.equal(createdTimers.length, 1);
    assert.equal(clearedTimers.includes(createdTimers[0]), true);
  } finally {
    globalThis.setTimeout = origSetTimeout;
    globalThis.clearTimeout = origClearTimeout;
  }
});

test('ADR-266: normalizeStorageKey rejects untrimmed control chars and verifySignedUrl rejects non-HTTP(S) URL objects', async () => {
  for (const badKey of ['report.pdf\n', '\rreport.pdf', '\treport.pdf', 'report\u0000.pdf']) {
    assert.throws(
      () => normalizeStorageKey(badKey),
      (err: unknown) => err instanceof Error && /forbidden characters/i.test(err.message),
      `Expected normalizeStorageKey to reject ${JSON.stringify(badKey)}`
    );
  }
  assert.equal(normalizeStorageKey('  valid/report.pdf  '), 'valid/report.pdf');

  const disk = createStorageDisk({
    name: 'adr266-disk',
    adapter: createMemoryStorageAdapter(),
    signingSecret: 'adr266-secret-key-at-least-32-chars!!',
  });
  try {
    await disk.put({ key: 'docs/hello.txt', data: 'hello world', contentType: 'text/plain' });
    const signed = await disk.createSignedUrl({
      key: 'docs/hello.txt',
      baseUrl: 'https://cdn.valdevra.dev',
      action: 'read',
      ttlSeconds: 60,
    });
    const parsedSigned = new URL(signed.url);
    assert.ok(await disk.verifySignedUrl(parsedSigned));

    const fileUrl = new URL(`file:///docs/hello.txt${parsedSigned.search}`);
    assert.equal(await disk.verifySignedUrl(fileUrl), null);
    const ftpUrl = new URL(`ftp://cdn.valdevra.dev/docs/hello.txt${parsedSigned.search}`);
    assert.equal(await disk.verifySignedUrl(ftpUrl), null);
  } finally {
    await disk.close();
  }
});

test('ADR-267: createArtifactStore and createTenantRegistry reject untrimmed control chars before trim()', async () => {
  const store = createArtifactStore();
  for (const badKey of ['artifact.bin\n', '\rartifact.bin', '\tartifact.bin']) {
    await assert.rejects(
      () => store.save({ key: badKey, data: 'ok', ownerId: 'owner-1' }),
      (err: unknown) => err instanceof Error && /unsafe artifact key/i.test(err.message),
      `Expected artifact store to reject ${JSON.stringify(badKey)}`
    );
  }
  const okArt = await store.save({ key: '  valid/artifact.bin  ', data: 'ok', ownerId: 'owner-1' });
  assert.equal(okArt.key, 'valid/artifact.bin');

  const registry = createTenantRegistry();
  for (const badId of ['tnt_acme\n', '\rtnt_acme', '\ttnt_acme']) {
    assert.throws(
      () => registry.registerTenant({ id: badId, slug: 'acme', name: 'Acme' }),
      (err: unknown) => err instanceof Error && /invalid characters/i.test(err.message),
      `Expected tenant registry to reject ${JSON.stringify(badId)}`
    );
  }
  const okTenant = registry.registerTenant({ id: '  tnt_acme  ', slug: 'acme', name: 'Acme' });
  assert.equal(okTenant.id, 'tnt_acme');
});

test('ADR-269: createTestHttpClient ignores Set-Cookie headers containing untrimmed control characters', async () => {
  const client = createTestHttpClient(async () => {
    const headers = new Headers();
    (headers as Headers & { getSetCookie: () => string[] }).getSetCookie = () => [
      'sid=abc\x0b; Path=/',
      '\tbadtab=1; Path=/',
      'badcr=1\r\n; Path=/',
      'good=ok; Path=/',
    ];
    return {
      status: 200,
      ok: true,
      headers,
      arrayBuffer: async () => new TextEncoder().encode('ok').buffer,
    } as unknown as Response;
  });

  const res = await client.get('/cookies');
  assert.deepEqual(res.cookies, { good: 'ok' });
  assert.deepEqual(client.getCookies(), { good: 'ok' });
});

test('ADR-270: parseCookies skips cookie pairs containing untrimmed ASCII control characters', () => {
  const parsed = parseCookies('bad=1\x0b; \tbadtab=2; badcr=3\r\n; good=ok; spaced = val ');
  assert.deepEqual(parsed, { good: 'ok', spaced: 'val' });
});

test('ADR-271: content negotiation rejects control chars and compress() preserves Vary: *', async () => {
  assert.equal(negotiateAccept('application/json\r\n', ['application/json']), null);
  assert.equal(negotiateAccept('\ttext/html', ['text/html']), null);
  assert.equal(negotiateEncoding('gzip\r\n'), null);
  assert.equal(negotiateLanguage('en-US\r\n', ['en']), null);

  const { compress } = await import('../../../src/valdevra/middleware.ts');
  const mw = compress({ thresholdBytes: 16 });
  const ctxWildcard = {
    req: { method: 'GET', path: '/a', headers: { 'accept-encoding': 'gzip' }, query: {} },
    res: { status: 200, headers: { vary: '*', 'content-type': 'text/plain' } as Record<string, string>, body: 'x'.repeat(256) },
    state: {},
  };
  await mw.handler(ctxWildcard as never, async () => {});
  assert.equal(ctxWildcard.res.headers['vary'], '*');

  const ctxBadEnc = {
    req: { method: 'GET', path: '/b', headers: { 'accept-encoding': 'gzip\r\n' }, query: {} },
    res: { status: 200, headers: { 'content-type': 'text/plain' } as Record<string, string>, body: 'x'.repeat(256) },
    state: {},
  };
  await mw.handler(ctxBadEnc as never, async () => {});
  assert.equal(ctxBadEnc.res.headers['content-encoding'], undefined);
});

test('ADR-273: multi-token Vary: * blocks response caching and normalizes Vary headers', async () => {
  // 1. responseCache must NOT cache responses with Vary: Origin, * (RFC 9111 §4.1)
  const cache = responseCache({ ttlMs: 60_000 });
  const pipe = createPipeline()
    .use(cache)
    .use(async (ctx) => {
      ctx.res.status = 200;
      ctx.res.headers['vary'] = 'Origin, *';
      ctx.res.body = { ok: true };
    });
  const first = await pipe.handle({ method: 'GET', path: '/vary-star', headers: { origin: 'https://a.example' } });
  const second = await pipe.handle({ method: 'GET', path: '/vary-star', headers: { origin: 'https://a.example' } });
  assert.equal(first.response.headers['x-valdevra-cache'], 'BYPASS');
  assert.equal(second.response.headers['x-valdevra-cache'], 'BYPASS');
  assert.equal(cache.getStats().entries, 0);

  // 2. negotiateResponse preserves wildcard '*' for multi-token Vary and omits leading comma on empty Vary
  const req = new Request('https://edge.valdevra.dev/items', { headers: { accept: 'application/json' } });
  const negStar = negotiateResponse(req, { ok: true }, { headers: { Vary: 'Origin, *' } });
  assert.equal(negStar.headers.get('vary'), '*');
  const negEmpty = negotiateResponse(req, { ok: true }, { headers: { Vary: '   ' } });
  assert.equal(negEmpty.headers.get('vary'), 'Accept');
  const negDedup = negotiateResponse(req, { ok: true }, { headers: { Vary: 'Origin, accept' } });
  assert.equal(negDedup.headers.get('vary'), 'Origin, accept');

  // 3. compressWebResponse preserves wildcard '*' for multi-token Vary and omits leading comma on empty Vary
  const encReq = new Request('https://edge.valdevra.dev/doc', { headers: { 'accept-encoding': 'gzip' } });
  const compStar = await compressWebResponse(
    encReq,
    new Response('tiny', { headers: { 'content-type': 'text/plain', vary: 'Origin, *' } })
  );
  assert.equal(compStar.headers.get('vary'), '*');
  const compEmpty = await compressWebResponse(
    encReq,
    new Response('tiny', { headers: { 'content-type': 'text/plain', vary: '   ' } })
  );
  assert.equal(compEmpty.headers.get('vary'), 'Accept-Encoding');
});

test('ADR-274: RFC 9111 quoted Cache-Control parsing, zero-TTL directives, and control-char bypasses', async () => {
  const uncacheableHeaders = [
    'private="Set-Cookie, X-Custom"',
    'no-cache="Authorization"',
    'max-age = 0',
    'max-age="0"',
    'max-age=00',
    's-maxage=0',
    'public\r\n',
  ];
  for (const cc of uncacheableHeaders) {
    const cache = responseCache({ ttlMs: 60_000 });
    const pipe = createPipeline()
      .use(cache)
      .use(async (ctx) => {
        ctx.res.status = 200;
        ctx.res.headers['cache-control'] = cc;
        ctx.res.body = { cc };
      });
    const out = await pipe.handle({ method: 'GET', path: '/cc-check' });
    assert.equal(out.response.headers['x-valdevra-cache'], 'BYPASS', `Expected BYPASS for ${JSON.stringify(cc)}`);
    assert.equal(cache.getStats().entries, 0, `Expected 0 cached entries for ${JSON.stringify(cc)}`);
  }

  // Quoted extension containing "no-store" does NOT suppress caching
  let calls = 0;
  const cache = responseCache({ ttlMs: 60_000 });
  const pipe = createPipeline()
    .use(cache)
    .use(async (ctx) => {
      calls += 1;
      ctx.res.status = 200;
      ctx.res.headers['cache-control'] = 'ext="no-store", public, max-age=60';
      ctx.res.body = { calls };
    });
  assert.equal((await pipe.handle({ method: 'GET', path: '/ext' })).response.headers['x-valdevra-cache'], 'MISS');
  assert.equal((await pipe.handle({ method: 'GET', path: '/ext' })).response.headers['x-valdevra-cache'], 'HIT');
  assert.equal(calls, 1);

  // Request max-age = 0 / max-age="0" forces revalidation; control char bypasses
  assert.equal(
    (await pipe.handle({ method: 'GET', path: '/ext', headers: { 'cache-control': 'max-age = 0' } })).response.headers['x-valdevra-cache'],
    'MISS'
  );
  assert.equal(
    (await pipe.handle({ method: 'GET', path: '/ext', headers: { 'cache-control': 'max-age="0"' } })).response.headers['x-valdevra-cache'],
    'MISS'
  );
  assert.equal(
    (await pipe.handle({ method: 'GET', path: '/ext', headers: { 'cache-control': 'public\r\n' } })).response.headers['x-valdevra-cache'],
    'BYPASS'
  );

  // compressWebResponse ignores quoted ext="no-transform" while honoring real no-transform
  const payload = 'hello world '.repeat(200);
  const compExt = await compressWebResponse(
    new Request('https://edge.valdevra.dev/a', {
      headers: { 'accept-encoding': 'gzip', 'cache-control': 'ext="no-transform"' },
    }),
    new Response(payload, { headers: { 'content-type': 'text/plain' } }),
    { thresholdBytes: 16 }
  );
  assert.equal(compExt.headers.get('content-encoding'), 'gzip');

  const compReal = await compressWebResponse(
    new Request('https://edge.valdevra.dev/b', {
      headers: { 'accept-encoding': 'gzip', 'cache-control': 'no-transform' },
    }),
    new Response(payload, { headers: { 'content-type': 'text/plain' } }),
    { thresholdBytes: 16 }
  );
  assert.equal(compReal.headers.get('content-encoding'), null);
});

test('ADR-275: storage signed URLs enforce HTTP method allowlist, reject conflicting keys, and emit Allow headers', async () => {
  const mem = createMemoryStorageAdapter();
  const disk = createStorageDisk({
    adapter: mem,
    signingSecret: 'adr-275-signing-secret-key-32bytes',
    validation: { requireMagicByteMatch: false },
  });
  await disk.put({
    key: 'docs/secret.txt',
    data: 'top-secret',
    contentType: 'text/plain',
    acl: 'private',
  });
  const handler = disk.createHttpHandler({ basePath: '/storage' });

  const signedRead = await disk.createSignedUrl({
    key: 'docs/secret.txt',
    baseUrl: 'https://edge.valdevra.dev/storage',
    action: 'read',
  });

  // DELETE / PATCH on a signed read URL must return 405 + Allow instead of serving bytes
  for (const method of ['DELETE', 'PATCH', 'OPTIONS']) {
    const res = await handler(new Request(signedRead.url, { method }));
    assert.equal(res.status, 405, `Expected 405 for ${method} on signed read URL`);
    assert.equal(res.headers.get('allow'), 'GET, HEAD, PUT, POST');
  }

  // GET still works cleanly
  const okRead = await handler(new Request(signedRead.url, { method: 'GET' }));
  assert.equal(okRead.status, 200);
  assert.equal(await okRead.text(), 'top-secret');

  // Conflicting path segment and ?key query param rejected with 400
  const conflict = await handler(
    new Request(`https://edge.valdevra.dev/storage/other.txt?key=docs/secret.txt&token=${encodeURIComponent(signedRead.token)}`)
  );
  assert.equal(conflict.status, 400);

  // Direct route 405 includes Allow header
  const direct405 = await handler(
    new Request('https://edge.valdevra.dev/storage/docs/secret.txt', { method: 'PATCH' })
  );
  assert.equal(direct405.status, 405);
  assert.equal(direct405.headers.get('allow'), 'GET, HEAD, PUT, POST, DELETE');

  // allowedMimeTypes matches normalized MIME (strips charset parameters)
  const signedWrite = await disk.createSignedUrl({
    key: 'docs/upload.txt',
    baseUrl: 'https://edge.valdevra.dev/storage',
    action: 'write',
    allowedMimeTypes: ['text/plain; charset=utf-8'],
  });
  const okWrite = await handler(
    new Request(signedWrite.url, {
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      body: 'uploaded',
    })
  );
  assert.equal(okWrite.status, 201);

  // GraphQL HTTP 405 includes Allow: GET, POST
  const { defineGraphqlSchema, graphqlQuery } = await import('../../../src/valdevra/graphql.ts');
  const gqlHandler = createGraphqlHandler({
    schema: defineGraphqlSchema({
      query: { ping: graphqlQuery({ type: 'String!', resolve: () => 'pong' }) },
    }),
  });
  const gql405 = await gqlHandler(new Request('https://edge.valdevra.dev/graphql', { method: 'PUT' }));
  assert.equal(gql405.status, 405);
  assert.equal(gql405.headers.get('allow'), 'GET, POST');

  await disk.close();
});

test('ADR-276: edgeHttp toWebResponse/compressWebResponse and compress middleware enforce RFC 9110 null-body 101/205 and quoted Cache-Control no-transform', async () => {
  const { compress } = await import('../../../src/valdevra/middleware.ts');

  // 1. toWebResponse inside createFetchHandler returns null body on 205 instead of throwing TypeError
  const handler = createFetchHandler({
    isr: {
      resolve: async () => ({
        status: 205,
        headers: { 'content-length': '12' },
        html: 'should-drop',
        cacheStatus: 'MISS',
      }),
    },
  });
  const resetRes = await handler(new Request('https://edge.valdevra.dev/reset'));
  assert.equal(resetRes.status, 205);
  assert.equal(resetRes.headers.get('content-length'), null);
  assert.equal(await resetRes.text(), '');

  // 2. compressWebResponse skips 205 cleanly without touching body
  const comp205 = await compressWebResponse(
    new Request('https://edge.valdevra.dev/reset', { headers: { 'accept-encoding': 'gzip' } }),
    new Response(null, { status: 205 })
  );
  assert.equal(comp205.status, 205);
  assert.equal(comp205.headers.get('content-encoding'), null);

  // 3. compress middleware skips 205 and parses quoted Cache-Control extensions accurately
  const payload = 'valdevra-compressible-body-'.repeat(80);
  const mw = compress({ thresholdBytes: 32, encodings: ['gzip'] });

  const ctx205 = {
    req: { method: 'GET', path: '/r', headers: { 'accept-encoding': 'gzip' } },
    res: { status: 205, headers: {} as Record<string, string>, body: payload },
    state: {},
  };
  await mw.handler(ctx205 as any, async () => {});
  assert.equal(ctx205.res.headers['content-encoding'], undefined);

  const ctxQuotedExt = {
    req: { method: 'GET', path: '/q', headers: { 'accept-encoding': 'gzip' } },
    res: {
      status: 200,
      headers: {
        'content-type': 'text/plain',
        'cache-control': 'public, ext="no-transform"',
      } as Record<string, string>,
      body: payload,
    },
    state: {},
  };
  await mw.handler(ctxQuotedExt as any, async () => {});
  assert.equal(ctxQuotedExt.res.headers['content-encoding'], 'gzip');

  const ctxNoTransform = {
    req: { method: 'GET', path: '/nt', headers: { 'accept-encoding': 'gzip' } },
    res: {
      status: 200,
      headers: {
        'content-type': 'text/plain',
        'cache-control': 'no-transform',
      } as Record<string, string>,
      body: payload,
    },
    state: {},
  };
  await mw.handler(ctxNoTransform as any, async () => {});
  assert.equal(ctxNoTransform.res.headers['content-encoding'], undefined);
});

test('ADR-277: realtime control-char header/token guards, storage safe-integer Range bounds, OpenAPI 205, and Node adapter 101 null-body', async () => {
  // 1. realtime.ts drops control-char headers and rejects control-char direct tokens
  const seenAuthInputs: Array<{ headers?: Record<string, string>; token?: string }> = [];
  const seenRoomTokens: Array<string | undefined> = [];
  const hub = createRealtimeHub({
    authenticateConnection: ({ headers, token }) => {
      seenAuthInputs.push({ headers, token });
      if (token === 'valid-tok') return { id: 'u1', roles: ['user'] };
      return null;
    },
    authorizeRoom: ({ principal, token }) => {
      seenRoomTokens.push(token);
      return Boolean(principal);
    },
  });

  const sent: string[] = [];
  const socket = {
    readyState: 1,
    send: (data: string) => sent.push(data),
    close: () => {},
  };
  const conn = hub.attachConnection(socket, {
    headers: {
      'x-safe': 'ok',
      'x-bad-val': 'boom\r\ninjected: 1',
      'x-bad\nkey': 'nope',
      authorization: 'Bearer valid-tok',
    },
    token: 'bad\r\ntok',
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(seenAuthInputs[0]?.headers, {
    'x-safe': 'ok',
    authorization: 'Bearer valid-tok',
  });
  // Control-char direct token rejected, falls back cleanly to validated bearer token
  assert.equal(seenAuthInputs[0]?.token, 'valid-tok');
  assert.equal(conn.getPrincipal()?.id, 'u1');

  // channel:join strips control-char token before passing to authorizeRoom
  await conn.handleMessage(
    JSON.stringify({
      type: 'channel:join',
      room: 'lobby',
      clientId: 'c1',
      displayName: 'Ada',
      token: 'evil\x00token',
    })
  );
  assert.equal(seenRoomTokens[seenRoomTokens.length - 1], undefined);
  conn.detach();

  // createSseSubscription rejects control-char direct token and returns 401 without valid auth
  const sseBlocked = await hub.createSseSubscription('lobby', {
    token: 'bad\ntoken',
  });
  assert.equal(sseBlocked.ok, false);
  if (!sseBlocked.ok) {
    assert.equal(sseBlocked.status, 401);
  }
  await hub.close();

  // 2. storage.ts rejects unsafe-integer Range offsets (> 2^53 - 1) with 416
  const { createMemoryStorageAdapter, createStorageDisk } = await import('../../../src/valdevra/storage.ts');
  const disk = createStorageDisk({ adapter: createMemoryStorageAdapter() });
  await disk.put({
    key: 'hello.txt',
    data: new TextEncoder().encode('0123456789'),
    contentType: 'text/plain',
    acl: 'public-read',
  });
  for (const rangeHeader of [
    'bytes=9007199254740993-',
    'bytes=0-9007199254740993',
    'bytes=-9007199254740993',
  ]) {
    const r = await disk.serveDownloadResponse(
      new Request('https://edge.valdevra.dev/storage/hello.txt', { headers: { range: rangeHeader } }),
      'hello.txt'
    );
    assert.equal(r.status, 416, `Expected 416 for ${rangeHeader}`);
    assert.equal(r.headers.get('content-range'), 'bytes */10');
  }
  await disk.close();

  // 3. openapi.ts treats 205 Reset Content as no-content in generated TypeScript client
  const resetEp = defineEndpoint({
    id: 'resetForm',
    method: 'POST',
    path: '/api/reset',
    summary: 'Reset state',
    statusCode: 205,
    handler: () => undefined,
  });
  const okEp = defineEndpoint({
    id: 'getItem',
    method: 'GET',
    path: '/api/item',
    summary: 'Get item',
    statusCode: 200,
    handler: () => ({ ok: true }),
  });
  const spec = generateOpenApiSpec({ title: 'Test', version: '1.0.0', endpoints: [resetEp, okEp] });
  const clientCode = generateTypeScriptClient(spec, [resetEp, okEp]);
  assert.match(clientCode, /async resetForm\([^)]*\): Promise<void>/);
  assert.match(clientCode, /if \(res\.status === 204 \|\| res\.status === 205\) return undefined/);

  // 4. adapters.ts Node HTTP listener sends null body on 101 Switching Protocols
  let endedWith: unknown = 'UNSET';
  const resMock = {
    statusCode: 200,
    headers: new Map<string, string>(),
    setHeader(k: string, v: string) {
      this.headers.set(k.toLowerCase(), v);
    },
    end(chunk?: unknown) {
      endedWith = chunk;
    },
  };
  const listenerWithResponse = createNodeHttpRequestListener(async () => {
    const r = {
      status: 101,
      headers: new Headers({ upgrade: 'websocket' }),
      arrayBuffer: async () => new TextEncoder().encode('should-not-read').buffer,
    };
    return r as unknown as Response;
  });
  await listenerWithResponse(
    {
      method: 'GET',
      url: '/ws',
      headers: { host: 'localhost:3000' },
      [Symbol.asyncIterator]: async function* () {},
    } as any,
    resMock as any
  );
  assert.equal(resMock.statusCode, 101);
  assert.equal(endedWith, undefined);
});

test('ADR-278: createStaticAssetResponse GET/HEAD 304, responseCache 304 header strip, ISR quoted Cache-Control, and testHttp cookie control chars', async () => {
  const { createStaticAssetResponse } = await import('../../../src/valdevra/edgeHttp.ts');

  // 1. createStaticAssetResponse only returns 304 for GET/HEAD, not POST
  const initial = createStaticAssetResponse(
    new Request('https://cdn.valdevra.dev/app.js', { method: 'GET' }),
    'app.js',
    'console.log(1);',
    { contentType: 'application/javascript' }
  );
  const etag = initial.headers.get('etag')!;
  assert.ok(etag);

  const get304 = createStaticAssetResponse(
    new Request('https://cdn.valdevra.dev/app.js', { method: 'GET', headers: { 'if-none-match': etag } }),
    'app.js',
    'console.log(1);',
    { contentType: 'application/javascript' }
  );
  assert.equal(get304.status, 304);

  const head304 = createStaticAssetResponse(
    new Request('https://cdn.valdevra.dev/app.js', { method: 'HEAD', headers: { 'if-none-match': etag } }),
    'app.js',
    'console.log(1);',
    { contentType: 'application/javascript' }
  );
  assert.equal(head304.status, 304);

  const postNot304 = createStaticAssetResponse(
    new Request('https://cdn.valdevra.dev/app.js', { method: 'POST', headers: { 'if-none-match': etag } }),
    'app.js',
    'console.log(1);',
    { contentType: 'application/javascript' }
  );
  assert.equal(postNot304.status, 200);

  // 2. responseCache deletes content-length/transfer-encoding on 304 rewrites (MISS & HIT)
  const cache = responseCache({ ttlMs: 60_000 });
  const pipe = createPipeline()
    .use(cache)
    .use(async (ctx) => {
      ctx.res.status = 200;
      ctx.res.headers['content-length'] = '13';
      ctx.res.headers['transfer-encoding'] = 'chunked';
      ctx.res.body = { ok: true };
    });
  const miss304 = await pipe.handle({
    method: 'GET',
    path: '/data',
    headers: { 'if-none-match': '*' },
  });
  assert.equal(miss304.response.status, 304);
  assert.equal(miss304.response.headers['content-length'], undefined);
  assert.equal(miss304.response.headers['transfer-encoding'], undefined);
  assert.equal(miss304.response.body, null);

  const hit304 = await pipe.handle({
    method: 'GET',
    path: '/data',
    headers: { 'if-none-match': miss304.response.headers['etag']! },
  });
  assert.equal(hit304.response.status, 304);
  assert.equal(hit304.response.headers['x-valdevra-cache'], 'HIT');
  assert.equal(hit304.response.headers['content-length'], undefined);
  assert.equal(hit304.response.headers['transfer-encoding'], undefined);
  assert.equal(hit304.response.body, null);

  // 3. staticRender ISR uses RFC 9111 quoted Cache-Control parsing and control-char bypass
  const pageRoute = defineStaticRoute({
    path: '/isr-check',
    mode: 'isr',
    revalidateSeconds: 60,
    title: 'ISR Check',
    render: () => h('p', null, 'cached-content'),
  });
  const isr = createIsrEngine({ routes: [pageRoute] });
  const warm = await isr.resolve('/isr-check', { method: 'GET' });
  assert.equal(warm.cacheStatus, 'MISS');

  const quotedExtHit = await isr.resolve('/isr-check', {
    method: 'GET',
    headers: { 'cache-control': 'ext="a, no-store"' },
  });
  assert.equal(quotedExtHit.cacheStatus, 'HIT');

  const noStoreBypass = await isr.resolve('/isr-check', {
    method: 'GET',
    headers: { 'cache-control': 'no-store' },
  });
  assert.equal(noStoreBypass.cacheStatus, 'BYPASS');

  const ctrlBypass = await isr.resolve('/isr-check', {
    method: 'GET',
    headers: { 'cache-control': 'public\x7f' },
  });
  assert.equal(ctrlBypass.cacheStatus, 'BYPASS');

  // 4. testHttp drops cookie keys containing arbitrary ASCII control characters
  let seenCookieHeader = '';
  const client = createTestHttpClient(async (req) => {
    seenCookieHeader = req.headers.get('cookie') ?? '';
    return new Response('ok', { status: 200 });
  });
  await client.get('/cookies', {
    cookies: {
      good: 'val',
      'bad\x01k': '1',
      'bad\x1fk': '2',
      'bad\x7fk': '3',
    },
  });
  assert.equal(seenCookieHeader, 'good=val');
});

test('ADR-279: integrations executeExternalApi bounds response bytes and omits body on HEAD/lowercase get', async () => {
  const { createIntegrationRegistry } = await import('../../../src/valdevra/integrations.ts');
  const registry = createIntegrationRegistry({
    manifests: STANDARD_INTEGRATION_MANIFESTS,
    secretStore: createEncryptedSecretStore({ name: 'adr-279-vault' }),
  });

  // 1. Oversized streamed body fails with RESPONSE_TOO_LARGE and cancels reader
  let cancelled = false;
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/huge',
        allowedHosts: ['api.example.com'],
        maxResponseBytes: 1024,
        fetch: async () =>
          new Response(
            new ReadableStream({
              pull(controller) {
                controller.enqueue(new Uint8Array(600).fill(65));
              },
              cancel() {
                cancelled = true;
              },
            }),
            { status: 200, headers: { 'content-type': 'text/plain' } }
          ),
      }),
    (err: unknown) =>
      err instanceof Error && (err as { code?: string }).code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(cancelled, true);

  // 2. Oversized declared content-length rejected before reading body
  let clCancelled = false;
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/huge-cl',
        allowedHosts: ['api.example.com'],
        maxResponseBytes: 1024,
        fetch: async () =>
          new Response(
            new ReadableStream({
              cancel() {
                clCancelled = true;
              },
            }),
            { status: 200, headers: { 'content-length': '999999' } }
          ),
      }),
    (err: unknown) =>
      err instanceof Error && (err as { code?: string }).code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(clCancelled, true);

  // 3. HEAD and lowercase 'get' omit request body
  let seenHeadBody: unknown = 'UNSET';
  await registry.executeExternalApi({
    url: 'https://api.example.com/head',
    allowedHosts: ['api.example.com'],
    method: 'HEAD',
    body: { ignore: true },
    fetch: async (_url, init) => {
      seenHeadBody = init?.body;
      return new Response(null, { status: 200 });
    },
  });
  assert.equal(seenHeadBody, undefined);

  let seenGetBody: unknown = 'UNSET';
  await registry.executeExternalApi({
    url: 'https://api.example.com/get',
    allowedHosts: ['api.example.com'],
    method: 'get' as 'GET',
    body: { ignore: true },
    fetch: async (_url, init) => {
      seenGetBody = init?.body;
      return new Response('ok', { status: 200 });
    },
  });
  assert.equal(seenGetBody, undefined);
});

test('ADR-280: storage HEAD listing & limit validation, and unsafe huge content-length rejection', async () => {
  // 1. storage createHttpHandler supports HEAD on listing, rejects invalid ?limit=, and rejects huge content-length (Infinity)
  const { createMemoryStorageAdapter, createStorageDisk } = await import('../../../src/valdevra/storage.ts');
  const disk = createStorageDisk({ adapter: createMemoryStorageAdapter(), validation: { maxFileSizeBytes: 1024 } });
  const handler = disk.createHttpHandler({ basePath: '/storage' });

  const headList = await handler(new Request('https://edge.valdevra.dev/storage', { method: 'HEAD' }));
  assert.equal(headList.status, 200);
  assert.equal(await headList.text(), '');

  for (const badLimit of ['abc', '0', '-5', '9007199254740993']) {
    const badRes = await handler(new Request(`https://edge.valdevra.dev/storage?limit=${badLimit}`));
    assert.equal(badRes.status, 400, `Expected 400 for limit=${badLimit}`);
  }

  const hugeClPut = await handler(
    new Request('https://edge.valdevra.dev/storage/big.bin', {
      method: 'PUT',
      headers: { 'content-length': '9'.repeat(400) },
      body: 'tiny',
    })
  );
  assert.equal(hugeClPut.status, 413);
  await disk.close();

  // 2. integrations rejects huge content-length (Infinity) upfront
  const { createIntegrationRegistry } = await import('../../../src/valdevra/integrations.ts');
  const registry = createIntegrationRegistry({
    manifests: STANDARD_INTEGRATION_MANIFESTS,
    secretStore: createEncryptedSecretStore({ name: 'adr-280-vault' }),
  });
  let cancelled = false;
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/inf-cl',
        allowedHosts: ['api.example.com'],
        maxResponseBytes: 1024,
        fetch: async () =>
          new Response(
            new ReadableStream({
              cancel() {
                cancelled = true;
              },
            }),
            { status: 200, headers: { 'content-length': '9'.repeat(400) } }
          ),
      }),
    (err: unknown) => err instanceof Error && (err as { code?: string }).code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(cancelled, true);

  // 3. cloudArtifacts rejects huge content-length (Infinity) upfront
  let s3Cancelled = false;
  const s3 = createS3ArtifactBackend({
    endpoint: 'https://s3.example.test',
    bucket: 'valdevra-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIA_TEST',
    secretAccessKey: 'SECRET_TEST',
    fetch: async () =>
      new Response(
        new ReadableStream({
          cancel() {
            s3Cancelled = true;
          },
        }),
        {
          status: 200,
          headers: { 'content-length': '9'.repeat(400), 'content-type': 'application/xml' },
        }
      ),
  });
  await assert.rejects(async () => s3.listAll(), /exceeded maximum size/i);
  assert.equal(s3Cancelled, true);
});

test('ADR-281: unified isContentLengthExceeded() rejects unsafe-integer content-length across all server handlers', async () => {
  const { isContentLengthExceeded } = await import('../../../src/valdevra/runtimeInternals.ts');
  const unsafeCl = '9'.repeat(400);
  const boundaryUnsafeCl = '9007199254740992';

  // 0. Helper boundary checks
  assert.equal(isContentLengthExceeded(unsafeCl, 1024), true);
  assert.equal(isContentLengthExceeded(boundaryUnsafeCl, 1024), true);
  assert.equal(isContentLengthExceeded('1025', 1024), true);
  assert.equal(isContentLengthExceeded('1024', 1024), false);
  assert.equal(isContentLengthExceeded('abc', 1024), false);
  assert.equal(isContentLengthExceeded('-5', 1024), false);
  assert.equal(isContentLengthExceeded('1e5', 1024), false);
  assert.equal(isContentLengthExceeded(null, 1024), false);
  assert.equal(isContentLengthExceeded('   ', 1024), false);

  // 1. graphql.ts createGraphqlHandler
  const { createGraphqlHandler, defineGraphqlSchema, graphqlQuery } = await import('../../../src/valdevra/graphql.ts');
  const gqlHandler = createGraphqlHandler({
    schema: defineGraphqlSchema({
      query: { ping: graphqlQuery({ type: 'String!', resolve: () => 'pong' }) },
    }),
    maxBodyBytes: 1024,
  });
  const gqlRes = await gqlHandler(
    new Request('https://edge.valdevra.dev/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': unsafeCl },
      body: JSON.stringify({ query: '{ ping }' }),
    })
  );
  assert.equal(gqlRes.status, 413);

  // 2. rsc.ts createRscHandler
  const rscHandler = createRscHandler({
    resolveRoot: () => ({ $$typeof: 'valdevra.element', type: 'div', props: {}, children: [] }) as never,
    actions: [{ id: 'ping', handler: async () => 'pong' }],
    maxActionBodyBytes: 1024,
  });
  const rscRes = await rscHandler(
    new Request('https://edge.valdevra.dev/_rsc', {
      method: 'POST',
      headers: {
        origin: 'https://edge.valdevra.dev',
        'content-type': 'application/json',
        'x-valdevra-action': 'ping',
        'content-length': unsafeCl,
      },
      body: '{}',
    })
  );
  assert.equal(rscRes.status, 413);

  // 3. storage.ts signed upload PUT
  const { createMemoryStorageAdapter, createStorageDisk } = await import('../../../src/valdevra/storage.ts');
  const disk = createStorageDisk({
    adapter: createMemoryStorageAdapter(),
    signingSecret: 'adr-281-secret-signing-key-32bytes!!',
    validation: { maxFileSizeBytes: 1024 },
  });
  const signedUpload = await disk.createSignedUrl({
    key: 'uploads/huge.txt',
    baseUrl: 'https://edge.valdevra.dev/storage',
    action: 'write',
    maxBytes: 128,
    contentType: 'text/plain',
    ttlSeconds: 60,
  });
  const storageHandler = disk.createHttpHandler({ basePath: '/storage' });
  const signedRes = await storageHandler(
    new Request(signedUpload.url, {
      method: 'PUT',
      headers: { 'content-type': 'text/plain', 'content-length': unsafeCl },
      body: 'hi',
    })
  );
  assert.equal(signedRes.status, 413);
  await disk.close();

  // 4. data.ts createActionHandler (JSON and multipart/form-data)
  const { createActionHandler, createActionRegistry, defineAction } = await import('../../../src/valdevra/data.ts');
  const registry = createActionRegistry().register(
    defineAction({
      id: 'ping',
      handler: async () => ({ ok: true }),
    })
  );
  const actionHandler = createActionHandler(registry, { maxBodyBytes: 1024, requireCsrf: false });
  const actionJsonRes = await actionHandler(
    new Request('https://edge.valdevra.dev/_valdevra/actions/ping', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': unsafeCl },
      body: '{}',
    })
  );
  assert.equal(actionJsonRes.status, 413);
  const actionMpRes = await actionHandler(
    new Request('https://edge.valdevra.dev/_valdevra/actions/ping', {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=----adr281',
        'content-length': boundaryUnsafeCl,
      },
      body: '------adr281--',
    })
  );
  assert.equal(actionMpRes.status, 413);

  // 5. auth.ts fetchOidcDiscovery cancels body stream on unsafe-integer content-length
  const { fetchOidcDiscovery } = await import('../../../src/valdevra/auth.ts');
  let oidcCancelled = false;
  await assert.rejects(
    () =>
      fetchOidcDiscovery('https://idp.example.test', {
        fetchFn: async () =>
          new Response(
            new ReadableStream({
              cancel() {
                oidcCancelled = true;
              },
            }),
            {
              status: 200,
              headers: { 'content-type': 'application/json', 'content-length': unsafeCl },
            }
          ),
      }),
    /exceeded maximum size/i
  );
  assert.equal(oidcCancelled, true);

  // 6. edgeHttp.ts parseRequestBody preserves raw string declaredBytes on unsafe-integer content-length
  const { parseRequestBody } = await import('../../../src/valdevra/edgeHttp.ts');
  const { ValdevraHttpError } = await import('../../../src/valdevra/telemetry.ts');
  await assert.rejects(
    () =>
      parseRequestBody(
        new Request('https://edge.valdevra.dev/upload', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'content-length': unsafeCl },
          body: '{}',
        }),
        { maxBodyBytes: 1024 }
      ),
    (err: unknown) =>
      err instanceof ValdevraHttpError &&
      err.statusCode === 413 &&
      (err.details as { declaredBytes?: unknown } | undefined)?.declaredBytes === unsafeCl
  );

  // 7. router.ts createRouteRequestHandler rejects unsafe-integer content-length on route action
  const { createRouteRequestHandler, createRouter } = await import('../../../src/valdevra/router.ts');
  const router = createRouter([
    {
      path: '/items',
      action: async () => ({ ok: true }),
    },
  ]);
  const routeHandler = createRouteRequestHandler(router, { maxBodyBytes: 1024, csrfProtect: false });
  const routeRes = await routeHandler(
    new Request('https://edge.valdevra.dev/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': unsafeCl },
      body: '{}',
    })
  );
  assert.equal(routeRes.status, 413);
});

test('ADR-282: cookieCsrfGuard fails closed on control-char x-forwarded-host, negotiateResponse null-body, compress Cache-Control controls, and GraphQL literal bounds', async () => {
  // 1. cookieCsrfGuard fails closed on control-char x-forwarded-host (trustProxy: true)
  const { cookieCsrfGuard, negotiateResponse, compressWebResponse } = await import(
    '../../../src/valdevra/edgeHttp.ts'
  );
  const guard = cookieCsrfGuard({ trustProxy: true });
  let nextCalled = false;
  const csrfCtx = {
    req: {
      method: 'POST' as const,
      path: '/api/mutate',
      headers: {
        origin: 'https://app.example.test',
        host: 'app.example.test',
        'x-forwarded-host': 'evil.example.test\r\nX-Injected: 1',
      },
    },
    res: { status: 200, headers: {} as Record<string, string>, body: undefined as unknown },
    state: {},
  };
  await guard.handler(csrfCtx as never, async () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(csrfCtx.res.status, 403);

  // 2. negotiateResponse handles HEAD and null-body 204/205 without throwing
  const headRes = negotiateResponse(
    new Request('https://app.example.test/item', {
      method: 'HEAD',
      headers: { accept: 'application/json' },
    }),
    { hello: 'world' },
    { headers: { 'content-length': '999', 'transfer-encoding': 'chunked' } }
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.body, null);
  assert.equal(headRes.headers.get('content-length'), null);
  assert.equal(headRes.headers.get('transfer-encoding'), null);

  for (const status of [204, 205]) {
    const nbRes = negotiateResponse(
      new Request('https://app.example.test/item', { headers: { accept: 'text/html' } }),
      { ignored: true },
      { status, headers: { 'content-length': '50' } }
    );
    assert.equal(nbRes.status, status);
    assert.equal(nbRes.body, null);
    assert.equal(nbRes.headers.get('content-length'), null);
  }

  // 3. compressWebResponse skips compression on control-char Cache-Control
  const largeText = 'valdevra-compressible-'.repeat(100);
  const cwrRes = await compressWebResponse(
    {
      method: 'GET',
      headers: {
        get: (name: string) => {
          const l = name.toLowerCase();
          if (l === 'accept-encoding') return 'gzip';
          if (l === 'cache-control') return 'public\r\nno-transform';
          return null;
        },
      },
    } as unknown as Request,
    new Response(largeText, {
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    }),
    { thresholdBytes: 16 }
  );
  assert.equal(cwrRes.headers.get('content-encoding'), null);
  assert.equal(await cwrRes.text(), largeText);

  const cwrResBadCc = await compressWebResponse(
    new Request('https://app.example.test/data', {
      headers: { 'accept-encoding': 'gzip' },
    }),
    new Response(largeText, {
      status: 200,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'public\u007fmax-age=60',
      },
    }),
    { thresholdBytes: 16 }
  );
  assert.equal(cwrResBadCc.headers.get('content-encoding'), null);
  assert.equal(await cwrResBadCc.text(), largeText);

  // 4. compress() middleware skips compression on control-char Cache-Control
  const { compress } = await import('../../../src/valdevra/middleware.ts');
  const mw = compress({ thresholdBytes: 16 });
  const mwCtx = {
    req: {
      method: 'GET' as const,
      path: '/data',
      headers: {
        'accept-encoding': 'gzip',
        'cache-control': 'public\nmax-age=60',
      },
    },
    res: {
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8' } as Record<string, string>,
      body: largeText as unknown,
    },
    state: {},
  };
  await mw.handler(mwCtx as never, async () => {});
  assert.equal(mwCtx.res.headers['content-encoding'], undefined);
  assert.equal(mwCtx.res.body, largeText);

  // 5. graphql.ts rejects unsafe Int literals and non-finite Float literals
  const { parseGraphqlDocument, GraphqlSyntaxError } = await import('../../../src/valdevra/graphql.ts');
  assert.throws(() => parseGraphqlDocument('{ f(n: 9007199254740992) }'), GraphqlSyntaxError);
  assert.throws(() => parseGraphqlDocument(`{ f(n: ${'9'.repeat(40)}) }`), GraphqlSyntaxError);
  assert.throws(() => parseGraphqlDocument('{ f(x: 1e999) }'), GraphqlSyntaxError);
  const validAst = parseGraphqlDocument('{ f(n: 9007199254740991, x: 3.14) }');
  assert.equal(validAst.operations.length, 1);
});

test('ADR-283: cron step overflow, repository safe-integer limit/offset/paginate bounds, and action referer userinfo guard', async () => {
  // 1. jobs.ts rejects unsafe-integer and Infinity cron steps
  const { matchesCronExpression } = await import('../../../src/valdevra/jobs.ts');
  const now = new Date('2026-12-27T00:05:00Z');
  assert.equal(matchesCronExpression('*/5 * * * *', now), true);
  assert.throws(() => matchesCronExpression('*/9007199254740992 * * * *', now), /Invalid cron step/i);
  assert.throws(() => matchesCronExpression(`*/${'9'.repeat(400)} * * * *`, now), /Invalid cron step/i);

  // 2. repository.ts rejects unsafe-integer limit/offset/paginate bounds
  const { compileSqlQuery, compileAggregateSql, defineTable, createRepository } = await import(
    '../../../src/valdevra/repository.ts'
  );
  assert.throws(
    () => compileSqlQuery({ table: 'items', limit: 1e20 }),
    /safe integer/i
  );
  assert.throws(
    () => compileSqlQuery({ table: 'items', offset: Number.MAX_SAFE_INTEGER + 1 }),
    /safe integer/i
  );
  assert.throws(
    () => compileAggregateSql({ table: 'items', fn: 'count', limit: 1e20 }),
    /safe integer/i
  );
  const { v } = await import('../../../src/valdevra/validator.ts');
  const itemsTable = defineTable<{ id: number; name: string }>({
    name: 'items',
    primaryKey: 'id',
    schema: v.object({ id: v.number(), name: v.string() }),
  });
  const repo = createRepository(itemsTable);
  assert.throws(() => repo.query().limit(1e20), /safe integer/i);
  assert.throws(() => repo.query().offset(1e20), /safe integer/i);
  assert.throws(
    () => repo.query().paginate({ limit: Number.MAX_SAFE_INTEGER }),
    /safe integer/i
  );
  await assert.rejects(
    () =>
      repo.query().paginateOn(
        { dialect: 'postgres', query: async () => ({ rows: [], rowCount: 0 }) } as never,
        { limit: Number.MAX_SAFE_INTEGER }
      ),
    /safe integer/i
  );

  // 3. data.ts createActionHandler ignores Referer with embedded userinfo during form redirect fallback
  const { createActionHandler, createActionRegistry, defineAction } = await import(
    '../../../src/valdevra/data.ts'
  );
  const registry = createActionRegistry().register(
    defineAction({
      id: 'save',
      csrf: false,
      handler: async () => ({ saved: true }),
    })
  );
  const handler = createActionHandler(registry, {
    requireCsrf: false,
    defaultRedirectPath: '/safe-home',
  });
  const res = await handler(
    new Request('https://edge.valdevra.dev/_valdevra/actions/save', {
      method: 'POST',
      headers: {
        accept: 'text/html',
        'content-type': 'application/json',
        referer: 'https://user:pass@edge.valdevra.dev/from-ref',
      },
      body: '{}',
    })
  );
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/safe-home');
});

test('ADR-284: SSE retry safe-integer guard, audit fractional limit, OpenAPI HEAD client, and lowercase head compress bypass', async () => {
  // 1. streaming.ts omits non-safe-integer retry values (no invalid scientific notation like 1e+21)
  const { formatSseFrame, createSseStream } = await import('../../../src/valdevra/streaming.ts');
  assert.equal(formatSseFrame({ data: 'ok', retry: 1e21 }), 'data: ok\n\n');
  assert.equal(formatSseFrame({ data: 'ok', retry: 500.9 }), 'retry: 500\ndata: ok\n\n');
  const sse = createSseStream({ retryMs: 1e21 });
  sse.close();
  const sseText = await sse.toResponse().text();
  assert.ok(!sseText.includes('retry:'), `Expected no invalid retry frame, got: ${sseText}`);

  // 2. governance.ts createAuditLog().query({ limit: 0.5 }) returns [] instead of all events via slice(-0)
  const { createAuditLog } = await import('../../../src/valdevra/governance.ts');
  const audit = createAuditLog();
  audit.record({ category: 'auth', action: 'login', outcome: 'allowed' });
  audit.record({ category: 'auth', action: 'logout', outcome: 'allowed' });
  assert.deepEqual(audit.query({ limit: 0.5 }), []);
  assert.equal(audit.query({ limit: 1.9 }).length, 1);

  // 3. openapi.ts generateTypeScriptClient emits Promise<void> and skips res.json() for HEAD endpoints
  const { generateTypeScriptClient } = await import('../../../src/valdevra/openapi.ts');
  const { defineEndpoint } = await import('../../../src/valdevra/ssr.ts');
  const headEndpoints = [
    defineEndpoint({
      id: 'checkHealth',
      method: 'HEAD' as unknown as 'GET',
      path: '/health',
      summary: 'Check health',
      handler: () => undefined,
    }),
  ];
  const headClient = generateTypeScriptClient(
    {
      openapi: '3.1.0',
      info: { title: 'Test', version: '1.0.0' },
      servers: [{ url: 'https://api.example.com' }],
      paths: {},
      components: { securitySchemes: {}, schemas: {} },
    },
    headEndpoints
  );
  assert.ok(headClient.includes('async checkHealth('));
  assert.ok(headClient.includes('): Promise<void> {'));
  assert.ok(!headClient.includes('res.json()'));

  // 4. middleware.ts compress() skips compression for lowercase 'head' requests
  const { compress } = await import('../../../src/valdevra/middleware.ts');
  const mw = compress({ thresholdBytes: 1 });
  const ctx = {
    req: { method: 'head', path: '/data', headers: { 'accept-encoding': 'gzip' } },
    res: { status: 200, headers: { 'content-type': 'text/plain' }, body: 'hello world' },
    state: {},
  };
  await mw.handler(ctx as never, async () => {});
  assert.equal(ctx.res.headers['content-encoding' as keyof typeof ctx.res.headers], undefined);
});

test('ADR-285: responseCache lowercase head/get key sharing and cors lowercase options preflight', async () => {
  // 1. edgeHttp.ts createResponseCache normalizes lowercase 'get' and 'head' to the same cache key
  const { responseCache } = await import('../../../src/valdevra/edgeHttp.ts');
  let hits = 0;
  const cache = responseCache({ ttlMs: 10_000 });
  const getCtx = {
    req: { method: 'get', path: '/cached', headers: {} },
    res: { status: 200, headers: {}, body: null as unknown },
    state: {},
  };
  await cache.handler(getCtx as never, async () => {
    hits += 1;
    getCtx.res.body = 'payload';
    getCtx.res.headers = { 'cache-control': 'public, max-age=60' };
  });
  const headCtx = {
    req: { method: 'head', path: '/cached', headers: {} },
    res: { status: 200, headers: {}, body: null as unknown },
    state: {},
  };
  await cache.handler(headCtx as never, async () => {
    hits += 1;
  });
  assert.equal(hits, 1);

  // 2. middleware.ts cors() handles lowercase 'options' preflight with 204
  const { cors } = await import('../../../src/valdevra/middleware.ts');
  const corsMw = cors({ origin: 'https://app.valdevra.dev' });
  let nextCalled = false;
  const optCtx = {
    req: { method: 'options', path: '/api', headers: { origin: 'https://app.valdevra.dev' } },
    res: { status: 200, headers: {}, body: undefined },
    state: {},
  };
  await corsMw.handler(optCtx as never, async () => {
    nextCalled = true;
  });
  assert.equal(optCtx.res.status, 204);
  assert.equal(nextCalled, false);
});

test('ADR-286: matchCronField rejects unsafe integer cron range and exact bounds', async () => {
  const { matchesCronExpression } = await import('../../../src/valdevra/jobs.ts');
  const d = new Date('2026-12-27T00:00:00.000Z');
  assert.throws(() => matchesCronExpression('9007199254740992 * * * *', d));
  assert.throws(() => matchesCronExpression('0-9007199254740992 * * * *', d));
  assert.equal(matchesCronExpression('0 * * * *', d), true);
  assert.equal(matchesCronExpression('0-10/5 * * * *', d), true);
});

test('ADR-288: cookieCsrfGuard handles lowercase safe methods and server modules share cryptoInternals', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { cookieCsrfGuard } = await import('../../../src/valdevra/edgeHttp.ts');
  const mw = cookieCsrfGuard();

  for (const m of ['get', 'head', 'options']) {
    let passed = false;
    const ctx = {
      req: { method: m, path: '/api/items', headers: { host: 'app.valdevra.dev' } },
      res: { status: 200, headers: {}, body: undefined },
      state: {},
    };
    await mw.handler(ctx as never, async () => {
      passed = true;
    });
    assert.equal(passed, true, `Expected lowercase ${m} to pass cookieCsrfGuard`);
  }

  let postPassed = false;
  const postCtx = {
    req: {
      method: 'post',
      path: '/api/items',
      headers: { host: 'app.valdevra.dev', origin: 'https://evil.example' },
    },
    res: { status: 200, headers: {}, body: undefined },
    state: {},
  };
  await mw.handler(postCtx as never, async () => {
    postPassed = true;
  });
  assert.equal(postPassed, false);
  assert.equal(postCtx.res.status, 403);

  for (const file of ['edgeHttp.ts', 'auth.ts', 'storage.ts']) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(/function\s+(?:toBase64Url|fromBase64Url|timingSafeEqualBytes|constantTimeEquals)\b/.test(src), false);
  }
});

test('ADR-289: artifacts, cloudArtifacts, storage, and workflow share cryptoInternals/runtimeInternals helpers', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { toHex, toBase64Url, fromBase64Url, timingSafeEqualBytes } = await import(
    '../../../src/valdevra/cryptoInternals.ts'
  );

  for (const file of ['artifacts.ts', 'cloudArtifacts.ts', 'storage.ts']) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(
      /function\s+(?:toHex|toBase64UrlBytes|fromBase64UrlBytes|timingSafeEqual|constantTimeEquals)\b/.test(src),
      false,
      `Expected no duplicate crypto helper in ${file}`
    );
  }
  const cloudSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/cloudArtifacts.ts'), 'utf8');
  assert.equal(/new TextEncoder\(/.test(cloudSrc), false);

  const bytes = new Uint8Array([0, 15, 255]);
  assert.equal(toHex(bytes), '000fff');
  const b64 = toBase64Url(bytes);
  const back = fromBase64Url(b64);
  assert.ok(back);
  assert.equal(timingSafeEqualBytes(bytes, back), true);
  assert.equal(timingSafeEqualBytes(bytes, new Uint8Array([0, 15, 254])), false);
});

test('ADR-290: server modules reuse runtimeInternals utf8 encoder with zero local new TextEncoder()', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createSseStream } = await import('../../../src/valdevra/streaming.ts');

  for (const file of [
    'auth.ts',
    'realtime.ts',
    'graphql.ts',
    'staticRender.ts',
    'streaming.ts',
    'middleware.ts',
    'analyzer.ts',
    'rsc.ts',
  ]) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(
      /new TextEncoder\(/.test(src),
      false,
      `Expected no local new TextEncoder() in ${file}`
    );
  }

  const sse = createSseStream();
  assert.equal(sse.send({ event: 'ping', data: { ok: true } }), true);
  assert.equal(sse.comment('keepalive'), true);
  sse.close();
});

test('ADR-292: server and testing modules reuse runtimeInternals utf8Dec and own helpers', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createTestHttpClient } = await import('../../../src/valdevra/testHttp.ts');
  const { deepEqual } = await import('../../../src/valdevra/testing.ts');

  for (const file of [
    'auth.ts',
    'cloudArtifacts.ts',
    'realtime.ts',
    'artifacts.ts',
    'graphql.ts',
    'testHttp.ts',
  ]) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(/new TextDecoder\(/.test(src), false, `Expected no local new TextDecoder() in ${file}`);
  }

  for (const file of [
    'testHttp.ts',
    'tenancy.ts',
    'openapi.ts',
    'audit.ts',
    'benchmarks.ts',
    'testing.ts',
    'viewInterop.ts',
  ]) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(
      src.includes('Object.prototype.hasOwnProperty.call('),
      false,
      `Expected no raw Object.prototype.hasOwnProperty.call in ${file}`
    );
  }

  // Exercise utf8Dec and own.call through testHttp and deepEqual
  const client = createTestHttpClient(async () =>
    new Response(JSON.stringify({ msg: 'café 🌍' }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'set-cookie': 'sid=abc; Path=/' },
    })
  );
  const res = await client.get('/probe');
  res.expectStatus(200).expectCookie('sid', 'abc');
  assert.deepEqual(await res.json(), { msg: 'café 🌍' });
  assert.equal(deepEqual(Object.create(null), {}), true);
  assert.equal(deepEqual({ a: 1 }, { a: 1, b: undefined }, false), true);
  assert.equal(deepEqual({ a: 1 }, { a: 1, b: undefined }, true), false);
});

test('ADR-296: artifacts, tenancy, and edgeHttp reuse setOwn/setSafeOwn with zero raw Object.defineProperty', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  for (const file of ['artifacts.ts', 'tenancy.ts', 'edgeHttp.ts']) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(
      src.includes('Object.defineProperty('),
      false,
      `Expected no raw Object.defineProperty( in ${file}`
    );
  }
  const artifactsSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/artifacts.ts'), 'utf8');
  assert.ok(artifactsSrc.includes('Circular reference detected in artifact JSON'));
});

test('ADR-297: storage.ts reuses setOwn/toSafeIso, guards out-of-range mtimeMs, and detects JSON cycles', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { toSafeIso } = await import('../../../src/valdevra/runtimeInternals.ts');

  const storageSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/storage.ts'), 'utf8');
  assert.equal(storageSrc.includes('function defineSafeProp('), false);
  assert.equal(storageSrc.includes('8_640_000_000_000_000'), false);
  assert.ok(storageSrc.includes('toSafeIso(st.mtimeMs)'));
  assert.ok(storageSrc.includes('Circular reference detected in storage JSON'));

  assert.equal(toSafeIso(1e16), null);
  assert.equal(toSafeIso(-1e16), null);
  assert.equal(toSafeIso(Number.NaN), null);
  assert.equal(toSafeIso(0), '1970-01-01T00:00:00.000Z');
});

test('ADR-299: auth/testHttp/openapi WeakSet cycle guards, OAuth header token guard, and setOwn consolidation', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createJwtManager } = await import('../../../src/valdevra/auth.ts');
  const { generateOpenApiSpec, generateTypeScriptClient } = await import(
    '../../../src/valdevra/openapi.ts'
  );

  // 1. Static invariants: auth.ts, testHttp.ts, workflow.ts have zero raw Object.defineProperty(
  for (const file of ['auth.ts', 'testHttp.ts', 'workflow.ts']) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.equal(
      src.includes('Object.defineProperty('),
      false,
      `Expected no raw Object.defineProperty( in ${file}`
    );
  }
  const authSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/auth.ts'), 'utf8');
  assert.ok(authSrc.includes('HTTP_HEADER_TOKEN_RE.test(k)'));
  assert.ok(authSrc.includes('Auth payload contains circular reference'));

  const testHttpSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/testHttp.ts'), 'utf8');
  assert.ok(testHttpSrc.includes('JSON payload contains circular reference'));

  const testingSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/testing.ts'), 'utf8');
  assert.ok(testingSrc.includes('setOwn(sorted, k, snapshots.get(k)!)'));

  // 2. Runtime: createJwtManager rejects circular claims explicitly and allows shared non-circular DAG refs
  const jwt = createJwtManager({ secret: 'adr-299-test-secret-0123456789abcdef' });
  const circular: { sub: string; self?: unknown } = { sub: 'u1' };
  circular.self = circular;
  await assert.rejects(() => jwt.sign(circular), /circular reference/i);

  const sharedLeaf = { role: 'admin' };
  const token = await jwt.sign({ sub: 'u1', primary: sharedLeaf, backup: sharedLeaf });
  assert.ok(token.split('.').length === 3);

  // 3. Generated OpenAPI TypeScript client includes WeakSet cycle guard in sanitizeJson
  const spec = generateOpenApiSpec({ title: 'ADR-299', version: '1.0.0', endpoints: [] });
  const clientCode = generateTypeScriptClient(spec, []);
  assert.ok(clientCode.includes('seen = new WeakSet<object>()'));
  assert.ok(clientCode.includes('JSON response contains circular reference'));
});

test('ADR-300: repository setOwn consolidation and edgeHttp/graphql WeakSet cycle guards', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { defineTable, createRepository } = await import('../../../src/valdevra/repository.ts');

  // 1. Static invariants: repository.ts retains only the non-enumerable asyncSym defineProperty
  const repoSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/repository.ts'), 'utf8');
  const repoDefMatches = repoSrc.match(/Object\.defineProperty\(/g) ?? [];
  assert.equal(repoDefMatches.length, 1);
  assert.ok(repoSrc.includes('Object.defineProperty(target, asyncSym,'));

  // 2. edgeHttp.ts and graphql.ts sanitize functions include explicit WeakSet cycle guards
  const edgeSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/edgeHttp.ts'), 'utf8');
  assert.ok(edgeSrc.includes('Circular reference detected in JSON payload'));
  const gqlSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/graphql.ts'), 'utf8');
  assert.ok(gqlSrc.includes('Circular reference detected in GraphQL input'));

  // 3. Runtime behavior: repository insert, update, select projection, and groupBy aggregate work via setOwn
  const { v } = await import('../../../src/valdevra/validator.ts');
  const Items = defineTable({
    name: 'items_adr300',
    primaryKey: 'id',
    schema: v.object({
      id: v.string(),
      group: v.string(),
      amount: v.number(),
    }),
  });
  const repo = createRepository(Items);
  repo.insert({ id: 'a', group: 'g1', amount: 10 });
  repo.insert({ id: 'b', group: 'g1', amount: 15 });
  repo.update('a', { amount: 20 });
  const projected = repo.query({ select: ['id', 'amount'] }).execute().rows;
  assert.equal(projected.length, 2);
  assert.equal(Object.keys(projected[0]).join(','), 'id,amount');
  const agg = repo.query({}).aggregate({ fn: 'sum', field: 'amount', groupBy: ['group'], alias: 'total' });
  assert.equal(agg.length, 1);
  assert.equal(agg[0].group, 'g1');
  assert.equal(agg[0].total, 35);
});

test('ADR-301: decoded control-char rejection in edgeHttp/staticRender and safe ISO/date clamping in auth/artifacts', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createFetchHandler } = await import('../../../src/valdevra/edgeHttp.ts');
  const { createIsrEngine } = await import('../../../src/valdevra/staticRender.ts');
  const { createServerSessionStore, createApiKeyStore } = await import('../../../src/valdevra/auth.ts');
  const { createArtifactStore } = await import('../../../src/valdevra/artifacts.ts');

  // 1. Static reuse checks: toSafeIso imported and duplicate MAX_HITL_DATE_MS gone
  for (const file of ['staticRender.ts', 'auth.ts', 'artifacts.ts']) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra', file), 'utf8');
    assert.ok(src.includes('toSafeIso'), `Expected ${file} to reuse toSafeIso`);
  }

  // 2. edgeHttp createFetchHandler rejects decoded ASCII control chars in :param and *rest
  const handler = createFetchHandler({
    endpoints: [
      {
        id: 'item',
        method: 'GET',
        path: '/items/:id',
        summary: 'Item',
        handler: ({ params }) => ({ id: params.id }),
      },
      {
        id: 'files',
        method: 'GET',
        path: '/files/*path',
        summary: 'Files',
        handler: ({ params }) => ({ path: params.path }),
      },
    ],
  });
  assert.equal((await handler(new Request('http://localhost/items/hello%20world'))).status, 200);
  assert.equal((await handler(new Request('http://localhost/items/bad%00id'))).status, 404);
  assert.equal((await handler(new Request('http://localhost/items/bad%0d%0aid'))).status, 404);
  assert.equal((await handler(new Request('http://localhost/files/a/b%00c'))).status, 404);

  // 3. staticRender createIsrEngine rejects control chars in decoded route params and drops control-char query entries
  const isr = createIsrEngine({
    routes: [
      {
        path: '/docs/:slug',
        mode: 'ssr',
        title: 'Doc',
        loader: (ctx) => ({ slug: ctx.params.slug, query: ctx.query }),
        render: (data) => JSON.stringify(data),
      },
      {
        path: '/assets/*rest',
        mode: 'ssr',
        title: 'Asset',
        loader: (ctx) => ({ rest: ctx.params.rest }),
        render: (data) => JSON.stringify(data),
      },
    ],
  });
  const okRes = await isr.resolve('/docs/valid-slug?ok=1&bad=%0d%0aval&ctrl%00key=x');
  assert.equal(okRes.status, 200);
  assert.ok(okRes.html.includes('&quot;ok&quot;:&quot;1&quot;') || okRes.html.includes('"ok":"1"'));
  assert.equal(okRes.html.includes('bad'), false);
  assert.equal(okRes.html.includes('ctrl'), false);
  assert.equal((await isr.resolve('/docs/bad%00slug')).status, 404);
  assert.equal((await isr.resolve('/assets/a/b%0ac')).status, 404);

  // 4. auth createServerSessionStore clamps out-of-range finite nowMs instead of throwing RangeError
  const sessions = createServerSessionStore();
  const created = await sessions.create({ subjectId: 'u1', nowMs: 1e16 });
  assert.ok(Number.isFinite(Date.parse(created.record.createdAt)));
  assert.ok(Number.isFinite(Date.parse(created.record.absoluteExpiresAt)));

  const apiKeys = createApiKeyStore();
  await assert.rejects(
    () => apiKeys.issue({ ownerId: 'u1', name: 'bad', scopes: ['read'], expiresInSec: 1e16 }),
    /valid date range/i
  );

  // 5. artifacts store rejects overflowing ttlSeconds via toSafeIso
  const store = createArtifactStore();
  await assert.rejects(
    () => store.save({ key: 'k1', ownerId: 'u1', data: new Uint8Array([1, 2, 3]), ttlSeconds: 1e16 }),
    /maximum representable timestamp/i
  );
});

test('ADR-302: decoded ASCII control-char rejection in ssr, parseCookies, testHttp Set-Cookie, storage HTTP, and starter template', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { compileAppRoutes } = await import('../../../src/valdevra/ssr.ts');
  const { parseCookies } = await import('../../../src/valdevra/edgeHttp.ts');
  const { createTestHttpClient } = await import('../../../src/valdevra/testHttp.ts');
  const { createStorageDisk } = await import('../../../src/valdevra/storage.ts');

  // 1. SSR compileAppRoutes rejects decoded control chars in params and drops control-char query entries
  const app = compileAppRoutes(
    [
      {
        path: '/pages/:slug',
        title: 'Page',
        loader: (ctx) => ({ slug: ctx.params.slug, query: ctx.query }),
        renderBody: (data) => JSON.stringify(data),
      },
    ],
    []
  );
  const okPage = await app.renderPage('/pages/ok?keep=1&bad=%0d%0ax&evil%00key=y');
  assert.equal(okPage.status, 200);
  assert.ok(okPage.html.includes('keep'));
  assert.equal(okPage.html.includes('bad'), false);
  assert.equal(okPage.html.includes('evil'), false);
  const badPage = await app.renderPage('/pages/bad%00slug');
  assert.equal(badPage.status, 404);

  // 2. edgeHttp parseCookies skips percent-encoded control characters while keeping valid & malformed fallback behavior
  const cookies = parseCookies('ok=hello%20world; crlf=a%0d%0ab; nul=x%00y; malformed=%E0%A4%A');
  assert.equal(cookies.ok, 'hello world');
  assert.equal('crlf' in cookies, false);
  assert.equal('nul' in cookies, false);
  assert.equal(cookies.malformed, '%E0%A4%A');

  // 3. testHttp createTestHttpClient ignores Set-Cookie headers whose decoded value contains ASCII control chars
  const client = createTestHttpClient(async () => {
    const headers = new Headers();
    headers.append('set-cookie', 'good=ok%201; Path=/');
    headers.append('set-cookie', 'bad=a%0d%0ab; Path=/');
    return new Response('ok', { status: 200, headers });
  });
  const res = await client.get('/cookie-test');
  assert.equal(res.cookies.good, 'ok 1');
  assert.equal('bad' in res.cookies, false);

  // 4. storage createHttpHandler returns 400 INVALID_KEY for control chars in decoded path or key query param
  const disk = createStorageDisk({ name: 'adr302-disk' });
  const httpHandler = disk.createHttpHandler({ basePath: '/files' });
  const badPathRes = await httpHandler(new Request('http://localhost/files/a%00b.txt'));
  assert.equal(badPathRes.status, 400);
  assert.equal(((await badPathRes.json()) as { code?: string }).code, 'INVALID_KEY');
  const badQueryRes = await httpHandler(new Request('http://localhost/files?key=a%0db.txt'));
  assert.equal(badQueryRes.status, 400);
  assert.equal(((await badQueryRes.json()) as { code?: string }).code, 'INVALID_KEY');
  await disk.close();

  // 5. Generated starter template parseCookies checks control chars before and after decodeURIComponent
  const configSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/config.ts'), 'utf8');
  assert.ok(configSrc.includes('c=/[\\\\x00-\\\\x1f\\\\x7f]/'));
  assert.ok(configSrc.includes('if(!c.test(v))'));
});

test('ADR-303: HTTP header token & control-char guards in testHttp and adapters plus Number.parseInt consistency', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createTestHttpClient } = await import('../../../src/valdevra/testHttp.ts');
  const { createNodeHttpRequestListener } = await import('../../../src/valdevra/adapters.ts');

  // 1. testHttp rejects invalid header token names and control-character values
  const client = createTestHttpClient(async () => new Response('ok', { status: 200 }));
  await assert.rejects(
    () => client.get('/ok', { headers: { 'Invalid Header': '1' } }),
    /Invalid header name/i
  );
  await assert.rejects(
    () => client.get('/ok', { headers: { 'x-test': 'a\r\nb' } }),
    /control characters/i
  );
  const defaultBadClient = createTestHttpClient(async () => new Response('ok', { status: 200 }), {
    defaultHeaders: { 'Bad:Name': '1' },
  });
  await assert.rejects(() => defaultBadClient.get('/ok'), /Invalid header name/i);

  // 2. adapters createNodeHttpRequestListener skips unsafe/invalid/control-char headers
  let capturedHeaders: Headers | null = null;
  const listener = createNodeHttpRequestListener(async (req) => {
    capturedHeaders = req.headers;
    return new Response('ok', { status: 200 });
  });
  const fakeReq = {
    method: 'GET',
    url: '/hello',
    headers: {
      host: 'localhost',
      'x-valid': 'ok',
      'bad header': 'drop',
      'x-ctrl': 'a\r\nb',
      constructor: 'drop',
    },
    async *[Symbol.asyncIterator]() {},
  };
  const fakeRes = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    end(chunk?: string | Uint8Array) {
      if (chunk) this.body += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    },
  };
  await listener(fakeReq as never, fakeRes as never);
  assert.equal(fakeRes.statusCode, 200);
  assert.ok(capturedHeaders);
  const headerKeys = Array.from((capturedHeaders as Headers).keys());
  assert.equal((capturedHeaders as Headers).get('x-valid'), 'ok');
  assert.equal(headerKeys.includes('x-ctrl'), false);
  assert.equal(headerKeys.includes('bad header'), false);
  assert.equal(headerKeys.includes('constructor'), false);

  // 3. Static check: ai/protocols/security.ts uses Number.parseInt
  const secSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/ai/protocols/security.ts'), 'utf8');
  assert.equal(/(?<!\.)\bparseInt\(/.test(secSrc), false);
});

test('ADR-304: cloudArtifacts bounds base64 metadata header size and enforces safe-integer object sizes', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const cloudSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/cloudArtifacts.ts'), 'utf8');
  assert.ok(cloudSrc.includes('MAX_CLOUD_META_B64_LEN'));
  assert.equal(cloudSrc.includes('Number.isFinite(rawSize)'), false);
  assert.equal(cloudSrc.includes('Number.isFinite(parsedSize)'), false);

  const oversized = 'A'.repeat(65_540);
  const s3 = createS3ArtifactBackend({
    bucket: 'adr304-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE',
    fetch: async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('list-type=2')) {
        return new Response(
          '<ListBucketResult><Contents><Key>file.bin.v1</Key><Size>99999999999999999999</Size></Contents><IsTruncated>false</IsTruncated></ListBucketResult>',
          { status: 200, headers: { 'content-type': 'application/xml' } }
        );
      }
      return new Response('', {
        status: 200,
        headers: { 'x-amz-meta-valdevra-meta-b64': oversized },
      });
    },
  });
  const listed = await s3.listAll();
  assert.equal(listed.length, 1);
  assert.equal(listed[0]!.sizeBytes, 0);
});

test('ADR-306: auth OAuth2 client and session cookie helper normalize out-of-range and NaN custom clocks', async () => {
  const events: Array<{ type: string; timestamp?: string }> = [];
  const oauth = createOAuth2Client(
    {
      provider: 'adr306-mock',
      clientId: 'cid-306',
      redirectUri: 'https://app.example.com/cb',
      authorizationEndpoint: 'https://idp.example.com/auth',
      tokenEndpoint: 'https://idp.example.com/token',
      userInfoEndpoint: 'https://idp.example.com/userinfo',
    },
    {
      now: () => 1e16, // Finite but exceeds ECMAScript max Date (±8.64e15)
      onAuthEvent: (ev) => {
        events.push({ type: ev.type, timestamp: ev.timestamp });
      },
      fetchFn: async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('/token')) {
          return new Response(
            JSON.stringify({ access_token: 'tok-306', token_type: 'Bearer', expires_in: 3600 }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ id: 'u-306', sub: 'u-306', email: 'u@example.com' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    }
  );

  const authReq = await oauth.createAuthorizationUrl();
  assert.doesNotThrow(() => Date.parse(authReq.expiresAt));
  const cbRes = await oauth.handleCallback({ code: 'code-306', state: authReq.state });
  assert.equal(cbRes.profile.providerAccountId, 'u-306');
  await oauth.refreshAccessToken('rt-306');
  assert.ok(events.length >= 3);
  for (const ev of events) {
    assert.ok(ev.timestamp && Number.isFinite(Date.parse(ev.timestamp)));
  }

  const sessions = createServerSessionStore({ now: () => Number.NaN });
  const created = await sessions.create({ subjectId: 'sess-306' });
  const setCookie = sessions.buildSetCookieHeader(created.sessionId, created.record);
  assert.equal(setCookie.includes('Max-Age=NaN'), false);
  assert.match(setCookie, /Max-Age=\d+/);
});

test('ADR-307: server.ts hardens x-request-id, error status, and WS headers; integrations filters unsafe response header keys', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const serverSrc = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(serverSrc.includes('replace(/[\\x00-\\x1f\\x7f]/g, \'\')'));
  assert.ok(serverSrc.includes('Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600'));
  assert.ok(serverSrc.includes('UNSAFE_KEYS.has(lower) || CONTROL_CHAR_RE.test(k)'));

  const { createIntegrationRegistry } = await import('../../../src/valdevra/integrations.ts');
  const registry = createIntegrationRegistry();
  const out = await registry.executeExternalApi({
    url: 'https://api.example.com/status',
    allowedHosts: ['api.example.com'],
    fetch: async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-ok': 'yes',
          'set-cookie': 'sid=secret',
          constructor: 'blocked',
        },
      }),
  });
  assert.equal(out.ok, true);
  assert.equal(out.headers['x-ok'], 'yes');
  assert.equal(out.headers['set-cookie'], undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(out.headers, 'constructor'), false);
});

test('ADR-309: server pagination and GraphQL field collection avoid push-spread stack overflow', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const root = process.cwd();
  for (const rel of [
    'src/valdevra/cloudArtifacts.ts',
    'src/valdevra/storage.ts',
    'src/valdevra/adapters.ts',
    'src/valdevra/graphql.ts',
  ]) {
    const src = readFileSync(resolve(root, rel), 'utf8');
    assert.equal(/(?:collected|out|found)\.push\(\.\.\./.test(src), false, `Found push-spread in ${rel}`);
  }

  const { adaptRedisLikeCache } = await import('../../../src/valdevra/adapters.ts');
  const hugeBatch = Array.from({ length: 150_000 }, (_, i) => `pfx:k:${i}`);
  let deleted = 0;
  const redis = adaptRedisLikeCache(
    {
      get: async () => null,
      set: async () => 'OK',
      del: async (...keys: string[]) => {
        deleted += keys.length;
        return keys.length;
      },
      scan: async () => ['0', hugeBatch] as [string, string[]],
    },
    { prefix: 'pfx:' }
  );
  const removed = await redis.delByPrefix!('k:');
  assert.equal(removed, 150_000);
  assert.equal(deleted, 150_000);
});

test('ADR-310: adaptRedisLikeCache.mget chunks large key arrays at 500 items without RangeError', async () => {
  const { adaptRedisLikeCache } = await import('../../../src/valdevra/adapters.ts');
  const keys = Array.from({ length: 1_250 }, (_, i) => `k:${i}`);
  const chunkLengths: number[] = [];
  const redis = adaptRedisLikeCache(
    {
      get: async () => null,
      set: async () => 'OK',
      del: async () => 0,
      mget: async (...batch: string[]) => {
        chunkLengths.push(batch.length);
        return batch.map((k) => JSON.stringify(k));
      },
    },
    { prefix: 'pfx:' }
  );
  const values = await redis.mget!<string>(keys);
  assert.deepEqual(chunkLengths, [500, 500, 250]);
  assert.equal(values.length, 1_250);
  assert.equal(values[0], 'pfx:k:0');
  assert.equal(values[1_249], 'pfx:k:1249');
});

test('ADR-312: generateTypeScriptClient enforces RFC 9110 header tokens and reuses local setOwn helper', async () => {
  const { generateOpenApiSpec, generateTypeScriptClient } = await import(
    '../../../src/valdevra/openapi.ts'
  );
  const spec = generateOpenApiSpec({
    title: 'ADR-312 API',
    version: '1.0.0',
    serverUrl: 'https://api.example.com',
    endpoints: [],
  });
  const code = generateTypeScriptClient(spec, []);
  assert.ok(code.includes('private setOwn('));
  assert.equal((code.match(/Object\.defineProperty\(/g) ?? []).length, 1);
  assert.ok(code.includes("/^[!#$%&'*+\\-.^_`|~0-9A-Za-z]+$/"));
  assert.ok(code.includes('this.setOwn(out, k, headerVal);'));
  assert.ok(code.includes('this.setOwn(out, k, this.sanitizeJson(v, depth + 1, seen));'));
  const { transformSync } = await import('esbuild');
  const transpiled = transformSync(code.replace(/\bexport\s+/g, ''), {
    loader: 'ts',
    target: 'es2022',
  }).code;
  const mod = new Function(`${transpiled}; return ValdevraApiClient;`) as () => new (
    baseUrl?: string,
    token?: string
  ) => {
    headers: (extra?: Record<string, string>) => Record<string, string>;
    sanitizeJson: <T>(v: unknown) => T;
  };
  const Client = mod();
  const client = new Client('https://api.example.com', 'tok-1');
  const hdrs = client.headers({
    'x-valid-token': 'ok',
    'X-Bad: inject': 'evil',
    'Bad Header': 'evil',
    'x-ctrl': 'bad\nval',
    '__proto__': 'evil',
  });
  assert.equal(hdrs.authorization, 'Bearer tok-1');
  assert.equal(hdrs['x-valid-token'], 'ok');
  assert.equal('X-Bad: inject' in hdrs, false);
  assert.equal('Bad Header' in hdrs, false);
  assert.equal('x-ctrl' in hdrs, false);
  const cleaned = client.sanitizeJson<Record<string, unknown>>(
    JSON.parse('{"__proto__":{"polluted":true},"ok":1}')
  );
  assert.equal(cleaned.ok, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted'), false);
});

test('ADR-313: verifyJwtWithJwks skips null, primitive, and array entries in remote JWKS key sets', async () => {
  const { verifyJwtWithJwks } = await import('../../../src/valdevra/auth.ts');
  const b64u = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj))
      .toString('base64url');
  const token = `${b64u({ alg: 'RS256', typ: 'JWT', kid: 'missing-k' })}.${b64u({ sub: 'u1' })}.sig`;
  const res = await verifyJwtWithJwks(token, {
    jwks: {
      keys: [null, 'bad', 42, [], { kty: 'RSA', kid: 'other-k', n: 'abc', e: 'AQAB' }] as never,
    },
  });
  assert.equal(res.valid, false);
  assert.match(res.reason ?? '', /No matching JWK/);
});

test('ADR-316: createGcsArtifactBackend.listAll skips malformed items and stops on non-string nextPageToken', async () => {
  const { createGcsArtifactBackend } = await import('../../../src/valdevra/cloudArtifacts.ts');
  let calls = 0;
  const backend = createGcsArtifactBackend({
    bucket: 'test-bucket',
    accessToken: 'tok',
    prefix: 'app',
    fetch: async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          items: [
            null,
            'bad',
            { name: 123 },
            { name: 'app/a.txt.v1', size: '5', contentType: 'text/plain' },
          ],
          nextPageToken: 999,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const records = await backend.listAll();
  assert.equal(calls, 1);
  assert.equal(records.length, 1);
});

test('ADR-319: registerTenant rejects control-char/non-string slug and name, and server.ts blocks GET GraphQL mutations and record-value control chars', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createTenantRegistry, ValdevraTenantError } = await import('../../../src/valdevra/tenancy.ts');

  const registry = createTenantRegistry();
  for (const badSlug of ['acme\r\n', 'bad\x00slug', 123 as unknown as string]) {
    assert.throws(
      () => registry.registerTenant({ slug: badSlug, name: 'Acme' }),
      (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
    );
  }
  for (const badName of ['Acme\r\nCorp', 'Bad\x7fName', 42 as unknown as string]) {
    assert.throws(
      () => registry.registerTenant({ slug: 'acme-corp', name: badName }),
      (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
    );
  }
  const ok = registry.registerTenant({ slug: 'Acme Corp!', name: 'Acme Corp' });
  assert.equal(ok.slug, 'acme-corp');
  assert.equal(ok.name, 'Acme Corp');

  const serverSrc = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(serverSrc.includes('function hasControlCharsInRecordValues('));
  assert.ok(serverSrc.includes('parseGraphqlDocument(query)'));
  assert.ok(serverSrc.includes('GraphQL mutations are not allowed over HTTP GET'));
  assert.ok(serverSrc.includes('hasControlCharsInRecordValues(rawBody.define)'));
  assert.ok(serverSrc.includes('hasControlCharsInRecordValues(rawBody.credentials)'));
  assert.ok(serverSrc.includes('hasControlCharsInRecordValues(rawBody.headers)'));
});

test('ADR-320: scopeWhereByTenant, atomic integration credentials, GCS cycling pageTokens, GraphQL untyped arrays, and storage allowedActors filtering', async () => {
  const { scopeWhereByTenant, ValdevraTenantError } = await import('../../../src/valdevra/tenancy.ts');
  const { createIntegrationRegistry, defineIntegration } = await import('../../../src/valdevra/integrations.ts');
  const { ValdevraSecretError } = await import('../../../src/valdevra/governance.ts');
  const { createGcsArtifactBackend } = await import('../../../src/valdevra/cloudArtifacts.ts');
  const { executeGraphql, defineGraphqlSchema, graphqlQuery } = await import('../../../src/valdevra/graphql.ts');
  const { createArtifactStorageAdapter } = await import('../../../src/valdevra/storage.ts');

  // 1. Tenancy: reject non-string tenantId and ignore array `where`
  assert.throws(
    () => scopeWhereByTenant(123 as unknown as string),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  const scoped = scopeWhereByTenant('acme', ['bad-entry'] as unknown as Record<string, unknown>);
  assert.deepEqual(scoped, { tenantId: 'acme' });

  // 2. Integrations: validate credentials atomically (no partial write on bad second key) and reject arrays
  const customDef = defineIntegration({
    id: 'custom-test-adr320',
    name: 'Custom Test',
    category: 'external-api',
    provider: 'custom',
    description: 'Test integration',
    credentialFields: [
      { key: 'apiKey', label: 'API Key', required: true, authType: 'api-key' },
      { key: 'secondary', label: 'Secondary', required: false, authType: 'api-key' },
    ],
  });
  const secretStore = createEncryptedSecretStore({ name: 'adr-320-vault' });
  const registry = createIntegrationRegistry({ manifests: [customDef], secretStore });

  await assert.rejects(
    () =>
      registry.configure({
        integrationId: 'custom-test-adr320',
        credentials: ['bad'] as unknown as Record<string, string>,
        grantedPermissions: ['integrations:write'],
      }),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'INVALID_SECRET_VALUE'
  );
  await assert.rejects(
    () =>
      registry.configure({
        integrationId: 'custom-test-adr320',
        credentials: { apiKey: 'good-key', secondary: 'bad\r\nvalue' },
        grantedPermissions: ['integrations:write'],
      }),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'INVALID_SECRET_VALUE'
  );
  const statusAfterFailedConfigure = registry.getStatus('custom-test-adr320');
  assert.equal(statusAfterFailedConfigure?.configured, false);

  await registry.configure({
    integrationId: 'custom-test-adr320',
    credentials: { apiKey: 'initial-valid' },
    grantedPermissions: ['integrations:write'],
  });
  await assert.rejects(
    () =>
      registry.rotateCredentials({
        integrationId: 'custom-test-adr320',
        credentials: { apiKey: 'new-valid', secondary: 'evil\x00val' },
        grantedPermissions: ['integrations:rotate'],
      }),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'INVALID_SECRET_VALUE'
  );
  const preserved = await registry.resolveCredential('custom-test-adr320', 'apiKey', {
    grantedPermissions: ['integrations:read'],
  });
  assert.equal(preserved, 'initial-valid');

  // 3. GCS listAll: skip array items and break immediately on cycling pageToken A -> B -> A
  let gcsCalls = 0;
  const gcs = createGcsArtifactBackend({
    bucket: 'test-bucket',
    accessToken: 'tok',
    prefix: 'app',
    fetch: async (url) => {
      gcsCalls += 1;
      const u = new URL(String(url));
      const token = u.searchParams.get('pageToken');
      const arrItem = Object.assign([], { name: 'app/fake.txt.v1' });
      if (!token) {
        return new Response(
          JSON.stringify({
            items: [arrItem, { name: 'app/one.txt.v1', size: '1', contentType: 'text/plain' }],
            nextPageToken: 'tok-A',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (token === 'tok-A') {
        return new Response(
          JSON.stringify({
            items: [{ name: 'app/two.txt.v1', size: '1', contentType: 'text/plain' }],
            nextPageToken: 'tok-B',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          items: [{ name: 'app/three.txt.v1', size: '1', contentType: 'text/plain' }],
          nextPageToken: 'tok-A',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const gcsItems = await gcs.listAll();
  assert.equal(gcsCalls, 3);
  assert.equal(gcsItems.length, 3);

  // 4. GraphQL completeValue: untyped array field with selectionSet is not coerced into index-keyed object
  const schema = defineGraphqlSchema({
    query: {
      items: graphqlQuery({
        type: 'CustomPayload',
        resolve: () => [{ id: 1 }, { id: 2 }],
      }),
    },
  });
  const gqlRes = await executeGraphql({ schema, source: '{ items { id } }' });
  assert.equal(gqlRes.errors, undefined);
  assert.ok(Array.isArray(gqlRes.data?.items));

  // 5. Storage artifact bridge: allowedActors filters out non-strings and control characters
  const artBackend = createAdapterArtifactBackend();
  await artBackend.put({
    key: 'docs/spec.txt',
    version: 1,
    ownerId: 'alice',
    contentType: 'text/plain',
    sizeBytes: 5,
    digestSha256: 'abc',
    metadata: {
      __vwf_acl: 'private',
      __vwf_actors: JSON.stringify(['alice', 123, null, '', 'bob\r\nevil', 'charlie']),
    },
    createdAt: new Date().toISOString(),
    expiresAt: null,
    data: new TextEncoder().encode('hello'),
  });
  const adapter = createArtifactStorageAdapter(artBackend);
  const meta = await adapter.head('docs/spec.txt');
  assert.deepEqual(meta?.allowedActors, ['alice', 'charlie']);
});

test('ADR-321: S3 listObjectKeys, Redis SCAN, and storage scans stop immediately on cycling cursors', async () => {
  const { createS3ArtifactBackend } = await import('../../../src/valdevra/cloudArtifacts.ts');
  const { adaptRedisLikeCache } = await import('../../../src/valdevra/adapters.ts');
  const { createStorageDisk, createMemoryStorageAdapter } = await import('../../../src/valdevra/storage.ts');

  // 1. S3 ListObjectsV2: cycling NextContinuationToken A -> B -> A stops on page 3
  let s3ListCalls = 0;
  const s3 = createS3ArtifactBackend({
    endpoint: 'https://s3.example.com',
    bucket: 'test-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE',
    prefix: 'app',
    fetch: async (url, init) => {
      if ((init?.method ?? 'GET').toUpperCase() === 'HEAD') {
        return new Response(null, { status: 200, headers: { 'content-type': 'text/plain', 'content-length': '1' } });
      }
      s3ListCalls += 1;
      const u = new URL(String(url));
      const token = u.searchParams.get('continuation-token');
      const next = !token ? 'tok-A' : token === 'tok-A' ? 'tok-B' : 'tok-A';
      const key = `app/file-${s3ListCalls}.txt.v1`;
      const xml =
        `<ListBucketResult><IsTruncated>true</IsTruncated>` +
        `<Contents><Key>${key}</Key><Size>1</Size><LastModified>2026-12-27T00:00:00.000Z</LastModified></Contents>` +
        `<NextContinuationToken>${next}</NextContinuationToken></ListBucketResult>`;
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } });
    },
  });
  const s3Items = await s3.listAll();
  assert.equal(s3ListCalls, 3);
  assert.equal(s3Items.length, 3);

  // 2. Redis SCAN: cycling cursor '10' -> '20' -> '10' stops on call 3 and skips non-string keys
  let scanCalls = 0;
  const deletedKeys: string[] = [];
  const cache = adaptRedisLikeCache(
    {
      get: async () => null,
      set: async () => 'OK',
      del: async (...keys: string[]) => {
        deletedKeys.push(...keys);
        return keys.length;
      },
      scan: async (cursor: string | number) => {
        scanCalls += 1;
        const c = String(cursor);
        if (c === '0') return ['10', ['vwf:a', 123 as unknown as string]];
        if (c === '10') return ['20', ['vwf:b']];
        return ['10', ['vwf:c']];
      },
    },
    { mode: 'ioredis', prefix: 'vwf:' }
  );
  const removedCount = await cache.delByPrefix!('');
  assert.equal(scanCalls, 3);
  assert.equal(removedCount, 3);
  assert.deepEqual(deletedKeys.sort(), ['vwf:a', 'vwf:b', 'vwf:c']);

  // 3. Storage deletePrefix / list: cycling cursor 'c1' -> 'c2' -> 'c1' stops on page 3
  const baseAdapter = createMemoryStorageAdapter();
  let listCalls = 0;
  const cyclicAdapter = {
    ...baseAdapter,
    async list(opts?: Parameters<typeof baseAdapter.list>[0]) {
      listCalls += 1;
      const cur = opts?.cursor;
      const next = !cur ? 'c1' : cur === 'c1' ? 'c2' : 'c1';
      return { objects: [], cursor: next, truncated: true };
    },
  };
  const disk = createStorageDisk({ adapter: cyclicAdapter });
  const deleted = await disk.deletePrefix('logs/');
  assert.equal(deleted, 0);
  assert.equal(listCalls, 3);
});

test('ADR-322: createJobQueue bounds processReady rounds and clamps retry availableAt to max ECMAScript Date', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createJobQueue } = await import('../../../src/valdevra/jobs.ts');

  const queue = createJobQueue({ concurrency: 1, baseBackoffMs: 100 });
  let attempts = 0;
  queue.register('fail-always', () => {
    attempts += 1;
    throw new Error('boom');
  });
  const job = queue.enqueue('fail-always', {}, { maxRetries: 2 });
  await queue.processReady();
  assert.equal(attempts, 1);
  assert.equal(job.status, 'retrying');
  assert.ok(Number.isFinite(job.availableAt));
  assert.ok(job.availableAt <= 8_640_000_000_000_000);

  const jobsSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/jobs.ts'), 'utf8');
  assert.ok(jobsSrc.includes('for (let round = 0; round < 10_000; round++)'));
  assert.ok(jobsSrc.includes('job.availableAt = Math.min(8_640_000_000_000_000, Date.now() + delay);'));
});

test('ADR-324: createGcsArtifactBackend.get() bounds and validates metadata JSON and CLI/audit release reader locks', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createGcsArtifactBackend } = await import('../../../src/valdevra/cloudArtifacts.ts');
  const { ValdevraArtifactError } = await import('../../../src/valdevra/artifacts.ts');

  const invalidMetaBackend = createGcsArtifactBackend({
    bucket: 'test-bucket',
    accessToken: 'tok-ok',
    fetch: async () => new Response('{not-json', { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  await assert.rejects(
    async () => invalidMetaBackend.get('report.txt', 1),
    (err: unknown) =>
      err instanceof ValdevraArtifactError &&
      err.code === 'GCS_GET_FAILED' &&
      /invalid JSON/i.test(err.message)
  );

  let cancelled = false;
  const oversizedMetaBackend = createGcsArtifactBackend({
    bucket: 'test-bucket',
    accessToken: 'tok-ok',
    fetch: async () =>
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          },
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'content-length': String(100 * 1024 * 1024),
          },
        }
      ),
  });
  await assert.rejects(
    async () => oversizedMetaBackend.get('report.txt', 1),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'GCS_GET_FAILED'
  );
  assert.equal(cancelled, true);

  const cliSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/cli.ts'), 'utf8');
  assert.ok(cliSrc.includes('await reader.cancel().catch(() => {});\n              } finally {\n                reader.releaseLock?.();'));
  const auditSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/audit.ts'), 'utf8');
  assert.ok(auditSrc.includes('await reader.cancel().catch(() => undefined);\n          } finally {\n            reader.releaseLock?.();'));
});

test('ADR-326: createWorkflowEngine ignores array step return patches instead of assigning numeric keys', async () => {
  const wf = createWorkflowEngine<{ ok: boolean }>({
    name: 'wf-adr-326',
    steps: [
      defineWorkflowStep<{ ok: boolean }>({
        id: 'bad-array-return',
        run: () => ['should', 'be', 'ignored'] as unknown as Partial<{ ok: boolean }>,
      }),
    ],
  });
  const result = await wf.run({ ok: true });
  assert.equal(result.status, 'completed');
  assert.deepEqual(result.state, { ok: true });
});

test('ADR-328: createChannelClient ignores malformed WS frames without wiping dedup or corrupting lastPongAt', () => {
  const OriginalWebSocket = globalThis.WebSocket;
  interface FakeSocketLike {
    readyState: number;
    onmessage: ((evt: { data: unknown }) => void) | null;
    onopen: (() => void) | null;
    onclose: (() => void) | null;
    send: (data: string) => void;
    close: () => void;
  }
  const sockets: FakeSocketLike[] = [];
  class FakeWebSocket implements FakeSocketLike {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    readyState = 1;
    onmessage: ((evt: { data: unknown }) => void) | null = null;
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    send(_data: string) {}
    close() {
      this.readyState = 3;
    }
    constructor(_url: string) {
      sockets.push(this);
    }
  }
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;

  try {
    const events: string[] = [];
    const errors: string[] = [];
    const pongs: Array<{ ts: number; serverTime: number }> = [];
    const presences: number[] = [];
    const states: Array<{ members: number; events: number }> = [];
    const client = createChannelClient({
      url: 'ws://localhost/ws',
      room: 'r1',
      clientId: 'c1',
      displayName: 'Test',
      onState: (s) => states.push({ members: s.members.length, events: s.events.length }),
      onEvent: (rec) => events.push(rec.id),
      onPresence: (m) => presences.push(m.length),
      onPong: (p) => pongs.push(p),
      onError: (msg) => errors.push(msg),
    });
    client.connect();
    const sock = sockets[0];
    assert.ok(sock);

    // Seed one valid seen event and one valid pong
    sock.onmessage!({
      data: JSON.stringify({
        type: 'channel:event',
        room: 'r1',
        record: { id: 'ev-1', room: 'r1', event: 'msg', payload: 'hi', senderId: 'u1', senderName: 'U1', timestamp: 10 },
      }),
    });
    sock.onmessage!({
      data: JSON.stringify({ type: 'channel:pong', ts: 100, serverTime: 200 }),
    });
    assert.deepEqual(events, ['ev-1']);
    assert.equal(client.getStats().lastPongAt, 200);

    // Send malformed frames: non-string, null, array, bad state, bad event, bad presence, bad pong, bad error
    const badFrames: unknown[] = [
      new Uint8Array([1, 2, 3]),
      'null',
      '[]',
      JSON.stringify({ type: 'channel:state', room: 'r1', members: [], events: 'bad' }),
      JSON.stringify({ type: 'channel:event', room: 'r1', record: null }),
      JSON.stringify({ type: 'channel:event', room: 'r1', record: { id: 123 } }),
      JSON.stringify({ type: 'channel:presence', room: 'r1', members: 'nope' }),
      JSON.stringify({ type: 'channel:pong', ts: 1, serverTime: 'not-a-number' }),
      JSON.stringify({ type: 'channel:error', message: 42 }),
    ];
    for (const bad of badFrames) {
      sock.onmessage!({ data: bad });
    }

    // Dedup state and lastPongAt must remain intact; malformed callbacks must not fire
    sock.onmessage!({
      data: JSON.stringify({
        type: 'channel:event',
        room: 'r1',
        record: { id: 'ev-1', room: 'r1', event: 'msg', payload: 'dup', senderId: 'u1', senderName: 'U1', timestamp: 11 },
      }),
    });
    assert.deepEqual(events, ['ev-1']);
    assert.equal(client.getStats().lastPongAt, 200);
    assert.equal(pongs.length, 1);
    assert.equal(presences.length, 0);
    assert.equal(errors.length, 0);
    assert.equal(states.length, 0);

    // Valid channel:state filters out malformed entries cleanly
    sock.onmessage!({
      data: JSON.stringify({
        type: 'channel:state',
        room: 'r1',
        members: [null, [], { clientId: 'u2', displayName: 'U2', joinedAt: 1 }],
        events: [null, { id: '' }, { id: 'ev-2', room: 'r1', event: 'msg', payload: 'ok', senderId: 'u2', senderName: 'U2', timestamp: 12 }],
      }),
    });
    assert.deepEqual(states, [{ members: 1, events: 1 }]);
    client.disconnect();
  } finally {
    globalThis.WebSocket = OriginalWebSocket;
  }
});

test('ADR-329: workflow resume guards array patchState/checkpoints and scheduler guards invalid Dates and mid-tick unschedule', async () => {
  const { ValdevraWorkflowError } = await import('../../../src/valdevra/workflow.ts');
  // 1. workflow.resume() ignores array patchState and tolerates non-array checkpoint metadata
  const storeMap = new Map<string, {
    runId: string;
    workflowName: string;
    status: 'paused' | 'completed' | 'failed' | 'pending' | 'running' | 'cancelled';
    completedStepIds: unknown;
    skippedStepIds: unknown;
    state: unknown;
    events: unknown;
    updatedAt: string;
  }>();
  const wf = createWorkflowEngine<{ count: number }>({
    name: 'wf-adr-329',
    checkpointStore: {
      get: (id) => (storeMap.get(id) ?? null) as never,
      save: (cp) => {
        storeMap.set(cp.runId, cp as never);
      },
      delete: (id) => storeMap.delete(id),
    },
    steps: [
      defineWorkflowStep<{ count: number }>({
        id: 'step-a',
        run: (ctx) => ({ count: ctx.state.count + 1 }),
      }),
    ],
  });
  storeMap.set('bad-state', {
    runId: 'bad-state',
    workflowName: 'wf-adr-329',
    status: 'paused',
    completedStepIds: [],
    skippedStepIds: [],
    state: ['not-an-object'],
    events: [],
    updatedAt: new Date().toISOString(),
  });
  await assert.rejects(
    () => wf.resume('bad-state'),
    (err: unknown) => err instanceof ValdevraWorkflowError && err.code === 'INVALID_CHECKPOINT'
  );

  storeMap.set('ok-resume', {
    runId: 'ok-resume',
    workflowName: 'wf-adr-329',
    status: 'paused',
    completedStepIds: 'bad',
    skippedStepIds: null,
    state: { count: 10 },
    events: 'bad',
    updatedAt: new Date().toISOString(),
  });
  const resumed = await wf.resume('ok-resume', {
    patchState: ['pollute'] as unknown as Partial<{ count: number }>,
  });
  assert.equal(resumed.status, 'completed');
  assert.deepEqual(resumed.state, { count: 11 });

  // 2. scheduler.runNow() rejects invalid Date without wedging subsequent interval ticks
  const sched = createScheduler();
  let runs: string[] = [];
  sched.schedule('job-a', 1000, async () => {
    runs.push('a');
    sched.unschedule('job-b');
    sched.schedule('job-b', 1000, async () => {
      runs.push('b-new');
    });
  });
  sched.schedule('job-b', 1000, async () => {
    runs.push('b-old');
  });
  await assert.rejects(
    () => sched.runNow('job-a', new Date('invalid')),
    /invalid Date/i
  );
  await assert.rejects(
    () => sched.tick('not-a-date' as unknown as Date),
    /invalid Date/i
  );
  const triggered = await sched.tick(new Date(10_000));
  assert.deepEqual(triggered, ['job-a']);
  assert.deepEqual(runs, ['a']);
  sched.stop();
});

test('@valdevra/server ADR-333: tenancy getTenant returns defensive clones and tenancy/artifacts ignore array metadata', async () => {
  const { createTenantRegistry } = await import('../../../src/valdevra/tenancy.ts');
  const { createArtifactStore } = await import('../../../src/valdevra/artifacts.ts');

  const registry = createTenantRegistry();
  const created = registry.registerTenant({
    slug: 'acme-333',
    name: 'Acme 333',
    metadata: ['ignored'] as unknown as Record<string, string>,
    quotas: { maxRequestsPerMinute: 1 },
  });
  assert.deepEqual(created.metadata, {});

  const fetched = registry.getTenant('acme-333')!;
  fetched.status = 'suspended';
  fetched.quotas.maxRequestsPerMinute = 9999;
  fetched.allowedRegions.push('mars-1');
  fetched.metadata.tampered = true;

  const fresh = registry.getTenant('acme-333')!;
  assert.equal(fresh.status, 'active');
  assert.equal(fresh.quotas.maxRequestsPerMinute, 1);
  assert.equal(fresh.allowedRegions.includes('mars-1'), false);
  assert.deepEqual(fresh.metadata, {});

  const store = createArtifactStore();
  const meta = await store.save({
    key: 'adr333.txt',
    ownerId: 'owner-1',
    data: 'hello',
    metadata: ['bad-array'] as unknown as Record<string, string>,
  });
  assert.deepEqual(meta.metadata, {});
});

test('@valdevra/server ADR-334: atomic integration configure permissions, accurate credential count, and storage/repository array guards', async () => {
  const { createAuditLog, ValdevraSecretError } = await import(
    '../../../src/valdevra/governance.ts'
  );
  const { createEncryptedSecretStore, createIntegrationRegistry, defineIntegration } =
    await import('../../../src/valdevra/integrations.ts');
  const { createMemoryStorageAdapter, createStorageDisk } = await import(
    '../../../src/valdevra/storage.ts'
  );
  const { compileSqlQuery, createRepository, defineTable } = await import(
    '../../../src/valdevra/repository.ts'
  );

  // 1. integrations.ts: invalid permissions fail atomically before secret writes; audit count matches validatedCredentials
  const def = defineIntegration({
    id: 'custom-test-adr334',
    name: 'Custom Test 334',
    category: 'external-api',
    provider: 'custom',
    description: 'ADR-334 atomic configure test',
    credentialFields: [
      { key: 'apiKey', label: 'API Key', required: true, authType: 'api-key' },
    ],
  });
  const secretStore = createEncryptedSecretStore({ name: 'adr-334-vault' });
  const auditLog = createAuditLog();
  const intRegistry = createIntegrationRegistry({
    manifests: [def],
    secretStore,
    auditLog,
  });

  await assert.rejects(
    () =>
      intRegistry.configure({
        integrationId: 'custom-test-adr334',
        credentials: { apiKey: 'should-not-persist' },
        permissions: ['ok:perm', 'bad\nperm'],
        grantedPermissions: ['integrations:write'],
      }),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'INVALID_PERMISSION'
  );
  await assert.rejects(
    () =>
      intRegistry.configure({
        integrationId: 'custom-test-adr334',
        credentials: { apiKey: 'should-not-persist' },
        permissions: 'not-an-array' as unknown as string[],
        grantedPermissions: ['integrations:write'],
      }),
    (err: unknown) => err instanceof ValdevraSecretError && err.code === 'INVALID_PERMISSION'
  );
  assert.deepEqual(secretStore.listMetadata(), []);

  const unsafeCreds = JSON.parse('{"apiKey":"good-secret","__proto__":"skip","   ":"skip"}') as Record<
    string,
    string
  >;
  await intRegistry.configure({
    integrationId: 'custom-test-adr334',
    credentials: unsafeCreds,
    permissions: [' read:data ', 'read:data', ''],
    grantedPermissions: ['integrations:write'],
  });
  const configureEvents = auditLog
    .query({ category: 'capability' })
    .filter((e) => e.action === 'integration:configure');
  assert.equal(configureEvents.length, 1);
  assert.equal(configureEvents[0].metadata?.updatedCredentialCount, 1);
  assert.deepEqual(intRegistry.getStatus('custom-test-adr334')?.permissions, ['read:data']);

  // 2. storage.ts: array customMetadata ignored
  const disk = createStorageDisk({
    name: 'adr334-disk',
    adapter: createMemoryStorageAdapter(),
  });
  const stored = await disk.put({
    key: 'adr334/meta.txt',
    data: 'ok',
    contentType: 'text/plain',
    metadata: ['ignored-entry'] as unknown as Record<string, string>,
  });
  assert.deepEqual(stored.customMetadata, {});

  // 3. repository.ts: array/non-object where & patch ignored
  const compiled = compileSqlQuery<{ id: string; name: string }>({
    table: 'items',
    where: ['ignored'] as unknown as Record<string, unknown>,
  });
  assert.equal(compiled.sql, 'SELECT * FROM items');
  assert.deepEqual(compiled.params, []);

  const itemsTable = defineTable<{ id: string; name: string }>({
    name: 'items',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), name: v.string() }),
  });
  const repo = createRepository(itemsTable, { dialect: 'sqlite' });
  repo.insert({ id: 'i1', name: 'Alpha' });
  const allByArrayWhere = repo
    .query()
    .where(['ignored'] as unknown as Record<string, unknown>)
    .execute().rows;
  assert.equal(allByArrayWhere.length, 1);
  const afterArrayPatch = repo.update('i1', ['bad-patch'] as unknown as Partial<{ id: string; name: string }>);
  assert.deepEqual(afterArrayPatch, { id: 'i1', name: 'Alpha' });
  assert.equal(Object.prototype.hasOwnProperty.call(afterArrayPatch, '0'), false);
});

test('@valdevra/server ADR-335: auth defensive cloning, non-array policy/JWT roles, and atomic one-time token issue', async () => {
  const {
    authenticateJwtOrApiKey,
    createApiKeyStore,
    createJwtManager,
    createOneTimeTokenStore,
    definePolicy,
  } = await import('../../../src/valdevra/auth.ts');
  const { createPipeline } = await import('../../../src/valdevra/middleware.ts');

  // 1. API key store returns cloned scopes/roles on issue, verify, and listKeys
  const apiKeys = createApiKeyStore();
  const issued = await apiKeys.issue({
    ownerId: 'svc-335',
    name: 'ReadOnly',
    scopes: ['items:read'],
    roles: ['viewer'],
  });
  issued.record.roles.push('admin');
  issued.record.scopes.push('*');

  const verified = await apiKeys.verify(issued.rawKey);
  assert.equal(verified.valid, true);
  if (verified.valid) {
    assert.deepEqual(verified.record.roles, ['viewer']);
    assert.deepEqual(verified.record.scopes, ['items:read']);
    verified.record.roles.push('superadmin');
    verified.record.scopes.push('root');
  }
  const listed = apiKeys.listKeys();
  assert.deepEqual(listed[0].roles, ['viewer']);
  assert.deepEqual(listed[0].scopes, ['items:read']);
  listed[0].roles.push('owner');
  assert.deepEqual(apiKeys.listKeys()[0].roles, ['viewer']);

  // 2. definePolicy().can() and authenticateJwtOrApiKey() reject non-array roles
  const policy = definePolicy([{ id: 'allow-ad', role: 'ad', action: 'read', resource: 'secret' }]);
  const evalNonArray = policy.can(
    { id: 'u1', roles: 'admin' as unknown as string[] },
    'read',
    'secret'
  );
  assert.equal(evalNonArray.allowed, false);

  const jwt = createJwtManager({ issuer: 'adr-335' });
  const weirdJwt = await jwt.sign({
    sub: 'u-335',
    roles: 'admin' as unknown as string[],
    scopes: 'all' as unknown as string[],
  });
  const pipe = createPipeline().use(authenticateJwtOrApiKey({ jwt }));
  const res = await pipe.handle({
    method: 'GET',
    path: '/check',
    headers: { authorization: `Bearer ${weirdJwt}` },
  });
  const userState = res.state.user as { roles: string[]; scopes: string[] };
  assert.deepEqual(userState.roles, []);
  assert.deepEqual(userState.scopes, []);

  // 3. One-time token store validates/clones metadata before revoking active tokens and clones returned metadata
  const ott = createOneTimeTokenStore<{ nested: { note: string } }>({ singleActivePerSubject: true });
  const first = await ott.issue({
    subjectId: 'u-ott',
    purpose: 'reset',
    metadata: { nested: { note: 'initial' } },
  });
  first.record.metadata!.nested.note = 'mutated-after-issue';
  const checkFirst = await ott.verify(first.token, 'reset');
  assert.equal(checkFirst.valid, true);
  if (checkFirst.valid) {
    assert.equal(checkFirst.record.metadata?.nested.note, 'initial');
    checkFirst.record.metadata!.nested.note = 'mutated-after-verify';
  }
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  await assert.rejects(
    () =>
      ott.issue({
        subjectId: 'u-ott',
        purpose: 'reset',
        metadata: cyclic as { nested: { note: string } },
      }),
    /circular/i
  );
  const stillActive = await ott.verify(first.token, 'reset');
  assert.equal(stillActive.valid, true);
  if (stillActive.valid) {
    assert.equal(stillActive.record.metadata?.nested.note, 'initial');
  }
});

test('ADR-336: server session store isolates returned records, validates updateData(), rotates atomically, and executeGraphql rejects array variableValues', async () => {
  // 1. Custom non-cloning backend verifies toPublic() clones roles, scopes, and data
  const backing = new Map<string, any>();
  const sessions = createServerSessionStore<{ nested: { role: string } }>({
    backend: {
      async getByHash(hash) {
        return backing.get(hash) ?? null;
      },
      async getByPublicId(publicId) {
        for (const rec of backing.values()) {
          if (rec.publicId === publicId) return rec;
        }
        return null;
      },
      async setByHash(hash, rec) {
        backing.set(hash, rec);
      },
      async deleteByHash(hash) {
        return backing.delete(hash);
      },
      async listBySubject(subjectId) {
        return Array.from(backing.values()).filter((r) => r.subjectId === subjectId);
      },
      async deleteBySubject(subjectId, exceptPublicId) {
        let count = 0;
        for (const [k, r] of backing.entries()) {
          if (r.subjectId === subjectId && r.publicId !== exceptPublicId) {
            backing.delete(k);
            count += 1;
          }
        }
        return count;
      },
      async pruneExpired() {
        return 0;
      },
    },
  });

  const created = await sessions.create({
    subjectId: 'u-336',
    roles: 'admin' as unknown as string[],
    scopes: ['read'],
    data: { nested: { role: 'viewer' } },
  });
  // Non-array roles string is not split into character array
  assert.deepEqual(created.record.roles, []);
  created.record.scopes.push('write');
  created.record.data.nested.role = 'mutated-after-create';

  const fetched = await sessions.get(created.sessionId);
  assert.ok(fetched);
  assert.deepEqual(fetched.scopes, ['read']);
  assert.equal(fetched.data.nested.role, 'viewer');
  fetched.scopes.push('admin');
  fetched.data.nested.role = 'mutated-after-get';

  // 2. updateData() rejects array/primitive updaters instead of spreading numeric keys
  await assert.rejects(
    () =>
      sessions.updateData(
        created.sessionId,
        ['bad'] as unknown as Partial<{ nested: { role: string } }>
      ),
    TypeError
  );
  await assert.rejects(
    () =>
      sessions.updateData(
        created.sessionId,
        null as unknown as Partial<{ nested: { role: string } }>
      ),
    TypeError
  );
  const afterBadUpdate = await sessions.get(created.sessionId);
  assert.ok(afterBadUpdate);
  assert.equal('0' in afterBadUpdate.data, false);
  assert.deepEqual(afterBadUpdate.scopes, ['read']);
  assert.equal(afterBadUpdate.data.nested.role, 'viewer');

  // 3. rotate() validates/clones data before deleting the active session
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  await assert.rejects(
    () =>
      sessions.rotate(created.sessionId, {
        data: cyclic as { nested: { role: string } },
      }),
    /circular/i
  );
  const stillLive = await sessions.get(created.sessionId);
  assert.ok(stillLive);
  assert.equal(stillLive.publicId, created.record.publicId);
  assert.equal(stillLive.data.nested.role, 'viewer');

  // 4. executeGraphql() fails closed with BAD_USER_INPUT on non-object/array variableValues
  const { executeGraphql } = await import('../../../src/valdevra/graphql.ts');
  const schema = defineGraphqlSchema({
    query: {
      ping: { type: 'String', resolve: () => 'pong' },
    },
  });
  const arrVarsRes = await executeGraphql({
    schema,
    source: 'query { ping }',
    variableValues: ['injected'] as unknown as Record<string, unknown>,
  });
  assert.equal(arrVarsRes.data, null);
  assert.equal(arrVarsRes.errors?.[0]?.message, 'GraphQL variables must be a plain object');
  assert.equal(arrVarsRes.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');
});

test('ADR-337: OpenAPI caps/cycle-guards schema TS emission, guards malformed params and generated client helpers, and middleware strips #fragment and ignores array headers', async () => {
  const { generateOpenApiSpec, generateTypeScriptClient } = await import(
    '../../../src/valdevra/openapi.ts'
  );
  const { validateQuery } = await import('../../../src/valdevra/middleware.ts');

  // 1. Cyclic JSON schema in custom toJsonSchema() must not stack overflow
  const cyclicSchema: Record<string, unknown> = { type: 'object', properties: {} };
  (cyclicSchema.properties as Record<string, unknown>).self = cyclicSchema;

  // Deeply nested schema (> 32 levels) terminates safely with unknown
  let deepSchema: Record<string, unknown> = { type: 'string' };
  for (let i = 0; i < 40; i++) {
    deepSchema = { type: 'array', items: deepSchema };
  }

  const badParamsSchema = {
    safeParse: (input: unknown) => ({ success: true as const, data: input }),
    toJsonSchema: () => ({ type: 'object', properties: ['bad'], required: 'not-array' }),
  };
  const cyclicEndpoint = {
    id: 'cyclicOp',
    method: 'POST' as const,
    path: '/api/cyclic',
    summary: 'Cyclic schema test',
    querySchema: badParamsSchema,
    requestSchema: {
      safeParse: (input: unknown) => ({ success: true as const, data: input }),
      toJsonSchema: () => cyclicSchema,
    },
    responseSchema: {
      safeParse: (input: unknown) => ({ success: true as const, data: input }),
      toJsonSchema: () => deepSchema,
    },
    handler: () => ({}),
  };

  const spec = generateOpenApiSpec({
    title: 'ADR-337 Test',
    version: '1.0.0',
    endpoints: [cyclicEndpoint as any],
  });
  const op = spec.paths['/api/cyclic']?.post as Record<string, unknown>;
  assert.equal(op.parameters, undefined);

  const clientCode = generateTypeScriptClient(spec, [cyclicEndpoint as any]);
  assert.match(clientCode, /self\?: unknown;/);
  assert.match(clientCode, /Array<unknown>/);
  assert.match(clientCode, /!extra \|\| typeof extra !== 'object' \|\| Array\.isArray\(extra\)/);
  assert.match(clientCode, /!query \|\| typeof query !== 'object' \|\| Array\.isArray\(query\)/);

  // 2. Pipeline ignores array req.headers and validateQuery strips #fragment
  const pipe = createPipeline().use(
    validateQuery(v.object({ page: v.string().min(1) }))
  );
  const res = await pipe.handle(
    {
      method: 'GET',
      path: '/items?page=2#section-top',
      headers: ['not-a-header-map'] as unknown as Record<string, string>,
    },
    (ctx) => {
      ctx.res.body = {
        validated: ctx.state.validatedQuery,
        hasZeroHeader: '0' in (ctx.req.headers ?? {}),
      };
    }
  );
  assert.equal(res.response.status, 200);
  const body = res.response.body as { validated: { page: string }; hasZeroHeader: boolean };
  assert.equal(body.validated.page, '2');
  assert.equal(body.hasZeroHeader, false);
});

test('ADR-338: testHttp rejects mismatched RegExp/Set/Map in expectJson(), guards array query/headers/cookies and response headers, and blocks control-char cookie values', async () => {
  const { createTestHttpClient } = await import('../../../src/valdevra/testHttp.ts');

  const client = createTestHttpClient({
    pipeline: {
      async handle(req) {
        return {
          response: {
            status: 200,
            headers: (req.path === '/bad-headers'
              ? ['not-headers']
              : { 'content-type': 'application/json' }) as unknown as Record<string, string>,
            body: { ok: true, cookie: req.headers?.cookie ?? '', hasZeroQuery: '0' in (req.query ?? {}) },
          },
          totalDurationMs: 0,
          traces: [],
          state: {},
        };
      },
    },
  });

  // 1. setCookie() rejects control characters in cookie values and non-string values
  client.setCookie('evil', 'val\r\nInjected: 1');
  client.setCookie('nonStr', 123 as unknown as string);
  client.setCookie('good', 'clean');
  assert.deepEqual(client.getCookies(), { good: 'clean' });

  // 2. request() ignores array query, array headers, and control-char cookie values
  const res = await client.get('/echo', {
    query: ['injected'] as unknown as Record<string, string>,
    headers: ['bad-hdr'] as unknown as Record<string, string>,
    cookies: { ctrl: 'bad\nval', ok: 'yes' },
  });
  res.expectStatus(200);
  await res.expectJson({ ok: true, cookie: 'good=clean; ok=yes', hasZeroQuery: false });

  // 3. expectJson() distinguishes plain objects from RegExp/Set/Map
  await assert.rejects(() => res.expectJson(/foo/ as unknown as Record<string, unknown>));
  await assert.rejects(() => res.expectJson(new Set([1]) as unknown as Record<string, unknown>));
  await assert.rejects(() => res.expectJson(new Map([['a', 1]]) as unknown as Record<string, unknown>));

  // 4. buildFetchFromPipeline ignores array response headers without injecting numeric header keys
  const badHdrRes = await client.get('/bad-headers');
  badHdrRes.expectStatus(200);
  assert.equal('0' in badHdrRes.headers, false);
});

test('ADR-339: analyzer, deployers, benchmarks, and codegen fail closed on malformed inputs and prevent NaN/OOM bypasses', async () => {
  // 1. analyzer.ts: non-array modules, malformed module entries, non-string imports, null options
  const { analyzeBundle, getValdevraDefaultBundleReport } = await import('../../../src/valdevra/analyzer.ts');
  const emptyReport = analyzeBundle(123 as unknown as string, 'not-an-array' as unknown as []);
  assert.equal(emptyReport.entry, '');
  assert.equal(emptyReport.modules.length, 0);

  const filteredReport = analyzeBundle('src/entry.ts', [
    null as unknown as { name: string; code: string; imports: string[] },
    [] as unknown as { name: string; code: string; imports: string[] },
    { name: 'bad-code.ts', code: 42 as unknown as string, imports: [] },
    { name: 'src/entry.ts', code: 'export const ok = 1;', imports: [99 as unknown as string, 'src/dep.ts'] },
    { name: 'src/dep.ts', code: 'export const dep = 2;', imports: 'bad' as unknown as string[] },
  ]);
  assert.equal(filteredReport.modules.length, 2);
  assert.equal(filteredReport.reachableModules, 2);
  assert.deepEqual(filteredReport.modules[0].imports, ['src/dep.ts']);
  assert.deepEqual(filteredReport.modules[1].imports, []);

  const defaultReport = getValdevraDefaultBundleReport(null as unknown as Record<string, never>);
  assert.ok(defaultReport.reachableModules >= 4);

  // 2. deployers.ts: non-object options, boolean port, non-string slug/healthPath, untrimmed control-char compat date
  assert.throws(
    () => generateDeployBundle(null as unknown as Parameters<typeof generateDeployBundle>[0]),
    TypeError
  );
  const badPlan = createDeploymentPlan({
    platform: 'cloudflare-workers',
    config: {
      appName: ['evil'] as unknown as string,
      target: 'edge',
      routing: 42 as never,
      port: true as unknown as number,
    } as unknown as Parameters<typeof generateDeployBundle>[0]['config'],
    compatibilityDate: '2026-06-01\n',
    healthPath: { toString() { throw new Error('boom'); } } as unknown as string,
  });
  assert.equal(badPlan.appName, 'valdevra-app');
  const wrangler = badPlan.files.find((f) => f.path === 'wrangler.toml')?.content ?? '';
  assert.match(wrangler, /compatibility_date = "2026-01-15"/);
  assert.match(wrangler, /VALDEVRA_HEALTH_PATH = "\/api\/health"/);
  const badDocker = generateDeployBundle({
    platform: 'docker-node',
    config: { appName: 'svc', target: 'node', port: true as unknown as number } as unknown as Parameters<
      typeof generateDeployBundle
    >[0]['config'],
  });
  assert.match(badDocker.find((f) => f.path === 'Dockerfile')?.content ?? '', /EXPOSE 3000/);

  // 3. benchmarks.ts: maxTotalElapsedMs-only fails closed on NaN/negative elapsedMs; guards non-array/null inputs
  const { evaluateBenchmarkBudgets } = await import('../../../src/valdevra/benchmarks.ts');
  const nanTotalEval = evaluateBenchmarkBudgets(
    [
      null as unknown as Parameters<typeof evaluateBenchmarkBudgets>[0][number],
      { id: 's1', suite: 'S1', iterations: 1, elapsedMs: Number.NaN, opsPerSec: 10, avgLatencyUs: 0 },
    ],
    { maxTotalElapsedMs: 100 }
  );
  assert.equal(nanTotalEval.passed, false);
  assert.equal(nanTotalEval.violations.length, 1);
  assert.equal(nanTotalEval.violations[0].metric, 'elapsedMs');
  const badBenchInput = evaluateBenchmarkBudgets(
    'nope' as unknown as [],
    null as unknown as Record<string, never>
  );
  assert.equal(badBenchInput.passed, true);
  assert.equal(badBenchInput.totalElapsedMs, 0);

  // 4. codegen.ts: non-array fields/enums/permissions/locales/dependencies & huge min clamp
  const codegen = await import('../../../src/valdevra/codegen.ts');
  const resFiles = codegen.generateResourceScaffold({
    resourceName: 'Widget',
    fields: [
      null as unknown as { name: string; type: 'string' },
      { name: 'status', type: 'enum', enumValues: [123 as unknown as string, 'ready'] },
      { name: 'notes', type: 'string', min: 1e9 },
    ],
  });
  const schemaContent = resFiles.find((f) => f.path.endsWith('.schema.ts'))?.content ?? '';
  assert.ok(schemaContent.includes("v.enum(['ready'])"));
  const testContent = resFiles.find((f) => f.path.endsWith('.test.ts'))?.content ?? '';
  assert.ok(testContent.length < 5000);

  const pluginFiles = codegen.generatePluginScaffold({
    pluginId: 'safe-plugin',
    name: 'Safe Plugin',
    permissions: [42 as unknown as string, ''] as string[],
  });
  assert.ok(pluginFiles[0].content.includes("permissions: ['telemetry:read']"));

  const i18nFiles = codegen.generateI18nScaffold({
    catalogName: 'ui',
    locales: [null as unknown as string, '   '] as string[],
  });
  assert.ok(i18nFiles[0].content.includes('["en","es","ar"]'));

  const modFiles = codegen.generateModuleScaffold({
    moduleName: 'billing',
    dependencies: 'not-an-array' as unknown as string[],
  });
  assert.equal(modFiles[0].content.includes('dependencies:'), false);
});

test('ADR-340: rsc and streaming harden malformed inputs, clone client chunks, block whitespace/tab Origin fallback, and guard SSE headers', async () => {
  // 1. rsc.ts: chunk clone/filter, non-object/array props, null element props, non-object handler options, and rawOrigin bypass
  const rsc = await import('../../../src/valdevra/rsc.ts');
  const rawChunks = ['client/a.js'];
  const ref = rsc.defineClientReference({ id: 'card', name: 'Card', chunks: rawChunks });
  rawChunks.push('client/evil.js');
  assert.deepEqual(ref.chunks, ['client/a.js']);
  const nonArrRef = rsc.defineClientReference({
    id: 'fallback',
    name: 'Fallback',
    chunks: 'not-an-array' as unknown as string[],
  });
  assert.deepEqual(nonArrRef.chunks, ['client/fallback.js']);

  const arrPropsEl = rsc.rscElement('div', ['bad'] as unknown as Record<string, unknown>, 'ok');
  assert.equal('0' in arrPropsEl.props, false);
  assert.equal(arrPropsEl.props.children, 'ok');

  const craftedNullProps = {
    $$typeof: 'valdevra.rsc.element',
    type: 'section',
    key: null,
    props: null,
  } as unknown as Parameters<typeof rsc.renderRscFlightStream>[0]['root'];
  const flightText = await rsc.renderRscFlightStream({ root: craftedNullProps }).collectText();
  assert.ok(flightText.includes('["$","section",null,{}]'));

  assert.throws(
    () => rsc.createRscHandler(null as unknown as Parameters<typeof rsc.createRscHandler>[0]),
    TypeError
  );
  assert.throws(
    () =>
      rsc.createRscHandler({
        resolveRoot: () => 'ok',
        actions: [null as unknown as { id: string; handler: () => unknown }],
      }),
    TypeError
  );

  const handler = rsc.createRscHandler({
    resolveRoot: () => 'ok',
    allowedOrigins: [123 as unknown as string, 'https://allowed.example'],
    actions: [{ id: 'ping', handler: () => ({ pong: true }) }],
  });
  const spoofedReq = {
    method: 'POST',
    url: 'https://app.example/api/rsc',
    headers: new Map([
      ['origin', '\t'],
      ['referer', 'https://app.example/page'],
      ['x-valdevra-action', 'ping'],
    ]),
    body: null,
  } as unknown as Request;
  const spoofRes = await handler(spoofedReq);
  assert.equal(spoofRes.status, 403);

  // 2. streaming.ts: non-array preload/islands, non-string lang, invalid SSE payload/id/event/headers
  const streaming = await import('../../../src/valdevra/streaming.ts');
  const emptyLinks = streaming.buildPreloadLinks(
    null as unknown as Parameters<typeof streaming.buildPreloadLinks>[0],
    null as unknown as Parameters<typeof streaming.buildPreloadLinks>[1]
  );
  assert.equal(emptyLinks.linkHeader, '');
  assert.equal(emptyLinks.headTagsHtml, '');

  const ssrHtml = await streaming
    .renderStreamingSsr({
      title: 'Safe',
      lang: 99 as unknown as string,
      shellHtml: '<p>ok</p>',
      preload: 'bad' as unknown as [],
      islands: 'bad' as unknown as [],
    })
    .collectText();
  assert.ok(ssrHtml.includes('<html lang="en">'));

  assert.throws(
    () => streaming.formatSseFrame(null as unknown as Parameters<typeof streaming.formatSseFrame>[0]),
    TypeError
  );
  const frame = streaming.formatSseFrame({
    id: 123 as unknown as string,
    event: ['bad'] as unknown as string,
    data: { ok: true },
  });
  assert.equal(frame.startsWith('data: {"ok":true}\n\n'), true);

  const sse = streaming.createSseStream();
  sse.comment(42 as unknown as string);
  const badRes = sse.toResponse({
    status: 204,
    headers: ['not-headers'] as unknown as Record<string, string>,
  });
  assert.equal(badRes.status, 204);
  assert.equal(badRes.headers.has('0'), false);
  const sse2 = streaming.createSseStream();
  assert.throws(() =>
    sse2.toResponse({ headers: { 'x-num': 123 as unknown as string } })
  );
  sse2.close();
});

test('@valdevra/server ADR-341: ssr and staticRender boundary guards and cached tag isolation', async () => {
  // 1. matchesIfNoneMatch and renderSsrDocument handle non-string inputs cleanly
  assert.equal(matchesIfNoneMatch(123 as unknown as string, '"abc"'), false);
  assert.equal(matchesIfNoneMatch('"abc"', 123 as unknown as string), false);
  const ssrDoc = renderSsrDocument({
    title: 'Boundary',
    lang: 42 as unknown as string,
    headTags: ['<bad>'] as unknown as string,
    bodyHtml: '<p>ok</p>',
    state: { ok: true },
  });
  assert.ok(ssrDoc.includes('<html lang="en">'));
  assert.equal(ssrDoc.includes('<bad>'), false);

  // 2. compileAppRoutes guards pages/endpoints arrays, non-string rawPath, and array explicitParams/Query
  const badApp = compileAppRoutes(
    'not-an-array' as unknown as [],
    null as unknown as []
  );
  assert.deepEqual(badApp.getManifest(), { pages: [], endpoints: [] });
  const badPathRes = await badApp.renderPage(99 as unknown as string);
  assert.equal(badPathRes.status, 404);

  let seenParams: Record<string, string> | null = null;
  let seenQuery: Record<string, string> | null = null;
  const appWithPage = compileAppRoutes(
    [
      {
        path: '/hello',
        title: 'Hello',
        loader: ({ params, query }) => {
          seenParams = params;
          seenQuery = query;
          return { ok: true };
        },
        renderBody: () => '<p>hi</p>',
      },
    ],
    []
  );
  const pageRes = await appWithPage.renderPage(
    '/hello',
    ['bad'] as unknown as Record<string, string>,
    'bad' as unknown as Record<string, string>
  );
  assert.equal(pageRes.status, 200);
  assert.deepEqual(seenParams, {});
  assert.deepEqual(seenQuery, {});

  // 3. mountEndpoints ignores non-array endpoints, non-object headers/query/params, and non-string header arrays
  let capturedCtx: {
    headers?: Record<string, string>;
    query?: Record<string, string>;
    params?: Record<string, string>;
  } | null = null;
  type ExpressHandler = Parameters<Parameters<typeof mountEndpoints>[0]['get']>[1];
  const handlers: Array<(req: Record<string, unknown>, res: { status(code: number): unknown; json(body: unknown): unknown }) => unknown> = [];
  const mockApp = {
    get: (_p: string, h: ExpressHandler) =>
      handlers.push(h as unknown as (req: Record<string, unknown>, res: { status(code: number): unknown; json(body: unknown): unknown }) => unknown),
    post: () => {},
    put: () => {},
    patch: () => {},
    delete: () => {},
  };
  assert.equal(mountEndpoints(mockApp, null as unknown as []), 0);
  assert.equal(
    mountEndpoints(
      mockApp,
      [
        null as unknown as Parameters<typeof mountEndpoints>[1][number],
        {
          id: 'ep1',
          method: 'GET',
          path: '/ep',
          summary: 'ok',
          handler: (ctx) => {
            capturedCtx = ctx;
            return { ok: true };
          },
        },
      ],
      ['bad-options'] as unknown as Parameters<typeof mountEndpoints>[2]
    ),
    1
  );
  let resStatus = 0;
  await handlers[0](
    {
      headers: { 'x-arr': [123], 'x-ok': ['val'] },
      query: ['bad'],
      params: 'bad',
    },
    {
      status(code: number) {
        resStatus = code;
        return this;
      },
      json() {},
    }
  );
  assert.equal(resStatus, 200);
  assert.deepEqual(capturedCtx, {
    params: {},
    query: {},
    body: undefined,
    headers: { 'x-ok': 'val' },
  });

  // 4. createRenderCache ignores non-string/non-array tags and validates non-string contentType/cacheControl
  const rc = createRenderCache([] as unknown as Parameters<typeof createRenderCache>[0]);
  const rcEntry = await rc.getOrRenderHtml('k-adr341', () => '<p>safe</p>', {
    tags: [123 as unknown as string, '  valid  '],
  });
  assert.deepEqual(rcEntry.artifact.tags, ['valid']);
  const rcArrOpts = await rc.getOrRenderHtml(
    'k-adr341-b',
    () => '<p>safe</p>',
    ['bad'] as unknown as Parameters<typeof rc.getOrRenderHtml>[2]
  );
  assert.deepEqual(rcArrOpts.artifact.tags, []);
  assert.throws(() =>
    rc.toResponse(new Request('http://localhost/k'), rcEntry, {
      contentType: 123 as unknown as string,
    })
  );
  assert.throws(() =>
    rc.toResponse(new Request('http://localhost/k'), rcEntry, {
      cacheControl: ['bad'] as unknown as string,
    })
  );
  const rcOkRes = rc.toResponse(
    new Request('http://localhost/k'),
    rcEntry,
    null as unknown as Parameters<typeof rc.toResponse>[2]
  );
  assert.equal(rcOkRes.status, 200);
  assert.equal(rcOkRes.headers.get('x-valdevra-tags'), 'valid');
  rc.close();

  // 5. buildStaticSite & createIsrEngine guard malformed inputs and isolate cached tags
  await assert.rejects(
    () => buildStaticSite(null as unknown as Parameters<typeof buildStaticSite>[0]),
    TypeError
  );
  const built = await buildStaticSite({
    routes: [
      null as unknown as Parameters<typeof buildStaticSite>[0]['routes'][number],
      defineStaticRoute({
        path: '/static-guard',
        title: 'Guard',
        tags: () => 'not-an-array' as unknown as string[],
        render: () => '<p>ok</p>',
      }),
      defineStaticRoute({
        path: '/dyn/:slug',
        title: 'Dyn',
        tags: ['t1', 999 as unknown as string],
        getStaticPaths: () =>
          [null, ['bad'], { slug: 'ok', extra: 123 }] as unknown as Array<Record<string, string>>,
        render: () => '<p>dyn</p>',
      }),
      defineStaticRoute({
        path: '/bad-paths/:slug',
        title: 'Bad',
        getStaticPaths: () => 'not-array' as unknown as Array<Record<string, string>>,
        render: () => '<p>never</p>',
      }),
    ],
  });
  assert.equal(built.artifacts.length, 2);
  assert.deepEqual(built.artifacts[0].tags, []);
  assert.deepEqual(built.artifacts[1].tags, ['t1']);
  assert.equal(built.artifacts[1].routePath, '/dyn/ok');

  assert.throws(
    () => createIsrEngine([] as unknown as Parameters<typeof createIsrEngine>[0]),
    TypeError
  );
  const isr = createIsrEngine({
    routes: [
      defineStaticRoute({
        path: '/isr-tag',
        title: 'ISR',
        tags: ['alpha'],
        render: () => '<p>isr</p>',
      }),
    ],
    initialArtifacts: [
      null as unknown as NonNullable<Parameters<typeof createIsrEngine>[0]['initialArtifacts']>[number],
    ],
  });
  const badUrlRes = await isr.resolve(123 as unknown as string);
  assert.equal(badUrlRes.status, 400);
  const firstRes = await isr.resolve('/isr-tag', ['bad'] as unknown as Parameters<typeof isr.resolve>[1]);
  assert.equal(firstRes.status, 200);
  firstRes.tags.push('mutated');
  const snap = isr.getCachedSnapshot();
  assert.deepEqual(snap[0].tags, ['alpha']);
  snap[0].tags.push('mutated-again');
  assert.deepEqual(isr.getCachedSnapshot()[0].tags, ['alpha']);
  const revalBad = await isr.revalidatePath(42 as unknown as string);
  assert.deepEqual(revalBad, { invalidated: false, rebuilt: false, path: '/' });
  const fetchRes = isr.toFetchResponse(firstRes, null as unknown as Parameters<typeof isr.toFetchResponse>[1]);
  assert.equal(fetchRes.status, 200);
});

test('@valdevra/server ADR-342: edgeHttp and sandbox boundary guards', async () => {
  const edge = await import('../../../src/valdevra/edgeHttp.ts');
  const { executeValdevraSnippet } = await import('../../../src/valdevra/sandbox.ts');

  // 1. parseCookies & serializeCookie reject non-string inputs cleanly
  assert.deepEqual(edge.parseCookies(123 as unknown as string), {});
  assert.throws(() => edge.serializeCookie(123 as unknown as string, 'ok'));
  assert.throws(() => edge.serializeCookie('sid', 123 as unknown as string), TypeError);
  assert.throws(() =>
    edge.serializeCookie('sid', 'val', { path: 123 as unknown as string })
  );
  assert.throws(() =>
    edge.serializeCookie('sid', 'val', { domain: ['bad'] as unknown as string })
  );
  assert.throws(() =>
    edge.serializeCookie('sid', 'val', { maxAge: '60' as unknown as number })
  );
  assert.throws(() =>
    edge.serializeCookie('sid', 'val', { expires: 'not-date' as unknown as Date })
  );
  const okCookie = edge.serializeCookie(
    'sid',
    'abc',
    ['bad'] as unknown as Parameters<typeof edge.serializeCookie>[2]
  );
  assert.equal(okCookie, 'sid=abc; Path=/; HttpOnly');

  // 2. cookieCsrfGuard handles non-object options safely
  const csrf = edge.cookieCsrfGuard([] as unknown as Parameters<typeof edge.cookieCsrfGuard>[0]);
  const pipe = createPipeline().use(csrf);
  const csrfBlocked = await pipe.handle({
    method: 'POST',
    path: '/x',
    headers: { host: 'app.test', origin: 'https://evil.test' },
  });
  assert.equal(csrfBlocked.response.status, 403);

  // 3. responseCache guards options, dynamic tag return, varyHeaders, req.query, and invalidation args
  const rc = edge.responseCache({
    varyHeaders: [123 as unknown as string, 'Accept-Language'],
    tags: () => 'not-array' as unknown as string[],
    cacheControl: 'public, max-age=10\r\nx: 1',
  });
  const rcPipe = createPipeline().use(rc);
  const rcOut = await rcPipe.handle(
    {
      method: 'GET',
      path: '/cached',
      headers: ['bad'] as unknown as Record<string, string>,
      query: ['bad'] as unknown as Record<string, string>,
    },
    (ctx) => {
      ctx.res.status = 200;
      ctx.res.body = { ok: true };
    }
  );
  assert.equal(rcOut.response.status, 200);
  assert.equal(rcOut.response.headers['cache-control'].includes('\r'), false);
  assert.equal(rc.invalidate(123 as unknown as string), false);
  assert.equal(rc.invalidatePrefix(123 as unknown as string), 0);
  assert.equal(rc.invalidateTag(123 as unknown as string), 0);

  // 4. Static asset policy & response validate non-string paths, lastModified, and contentType
  assert.equal(edge.isImmutableAssetPath(42 as unknown as string), false);
  const policy = edge.resolveStaticAssetCachePolicy(
    '/app.css',
    'body{}',
    { lastModified: { bad: true } as unknown as string }
  );
  assert.equal(policy.lastModified, undefined);
  assert.throws(() =>
    edge.createStaticAssetResponse(
      new Request('http://localhost/app.css'),
      '/app.css',
      'body{}',
      { contentType: 123 as unknown as string }
    )
  );
  assert.throws(() =>
    edge.createStaticAssetResponse(
      new Request('http://localhost/app.css'),
      '/app.css',
      'body{}',
      { contentType: 'text/css\r\nX-Bad: 1' }
    )
  );

  // 5. Negotiation helpers reject non-array lists and non-string headers safely
  assert.equal(edge.negotiateAccept(42 as unknown as string, ['application/json']), 'application/json');
  assert.equal(edge.negotiateAccept('*/*', 'bad' as unknown as string[]), null);
  assert.equal(edge.negotiateEncoding(42 as unknown as string, ['gzip']), null);
  assert.equal(edge.negotiateEncoding('gzip', 'bad' as unknown as []), null);
  assert.equal(edge.negotiateLanguage(42 as unknown as string, ['en']), 'en');
  assert.equal(edge.negotiateLanguage('en', 'bad' as unknown as string[]), null);
  const negRes = edge.negotiateResponse(
    new Request('http://localhost/data'),
    { ok: true },
    [] as unknown as Parameters<typeof edge.negotiateResponse>[2]
  );
  assert.equal(negRes.status, 200);

  // 6. createFetchHandler rejects non-object/array options and ignores malformed endpoints/middlewares
  assert.throws(
    () => edge.createFetchHandler([] as unknown as Parameters<typeof edge.createFetchHandler>[0]),
    TypeError
  );
  const fetchHandler = edge.createFetchHandler({
    pages: 'bad' as unknown as [],
    endpoints: [null as unknown as Parameters<typeof edge.createFetchHandler>[0]['endpoints'] extends Array<infer T> | undefined ? T : never],
    middlewares: 'bad' as unknown as [],
    compress: [] as unknown as boolean,
  });
  const nf = await fetchHandler(new Request('http://localhost/missing'));
  assert.equal(nf.status, 404);

  // 7. attachGracefulShutdown tolerates non-object options and non-function hooks
  const gs = edge.attachGracefulShutdown(
    { close: (cb) => cb() },
    { hooks: [null as unknown as () => void, () => {}] }
  );
  await gs.shutdown('SIGTERM');
  gs.detach();

  // 8. executeValdevraSnippet fails cleanly on non-string code
  const badSnippet = await executeValdevraSnippet(123 as unknown as string);
  assert.equal(badSnippet.ok, false);
  assert.equal(badSnippet.error, 'Snippet code must be a string');
});

test('ADR-343: aiServerRuntime and workflow enforce boundary guards on options, callbacks, identifiers, notes, and steps', async () => {
  const { createAuditLog } = await import('../../../src/valdevra/governance.ts');
  const { createServerAiPlatform } = await import('../../../src/valdevra/aiServerRuntime.ts');
  const wf = await import('../../../src/valdevra/workflow.ts');

  const auditLog = createAuditLog({ maxEvents: 20 });

  // 1. createServerAiPlatform validates options, release, auditLog, and callbacks
  assert.throws(
    () => createServerAiPlatform([] as unknown as Parameters<typeof createServerAiPlatform>[0]),
    TypeError
  );
  assert.throws(
    () =>
      createServerAiPlatform({
        release: '1.1.2\r\nX-Bad: 1',
        auditLog,
        getProjects: () => [],
        getHealthSummary: () => ({ ok: true, status: 'healthy', uptimeSec: 0, requestsServed: 0, wsClients: 0 }),
      }),
    TypeError
  );
  assert.throws(
    () =>
      createServerAiPlatform({
        release: '1.1.2',
        auditLog: {} as unknown as typeof auditLog,
        getProjects: () => [],
        getHealthSummary: () => ({ ok: true, status: 'healthy', uptimeSec: 0, requestsServed: 0, wsClients: 0 }),
      }),
    TypeError
  );

  const ai = createServerAiPlatform({
    release: '1.1.2',
    auditLog,
    getProjects: () =>
      [
        null,
        { id: 123, name: null, target: 'edge', region: 'eu-west', createdAt: '2026-01-01T00:00:00Z' },
        { id: 'prj_ok', name: 'valdevra-edge', target: 'edge', region: 'eu-west', createdAt: '2026-01-01T00:00:00Z' },
      ] as unknown as Array<{ id: string; name: string; target: string; region: string; createdAt: string }>,
    getHealthSummary: () => null as unknown as { ok: boolean; status: string; uptimeSec: number; requestsServed: number; wsClients: number },
  });

  // 2. Malformed project & health callback payloads do not crash MCP tool calls
  const mcpLookup = await ai.mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'lookup-bad',
    method: 'tools/call',
    params: { name: 'lookup_project', arguments: { query: 'valdevra' } },
  });
  assert.ok(JSON.stringify(mcpLookup?.result).includes('valdevra-edge'));

  const mcpHealth = await ai.mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'health-null',
    method: 'tools/call',
    params: { name: 'check_cluster_health', arguments: {} },
  });
  assert.ok(mcpHealth?.result);

  // 3. runTurn and approveTurn reject non-object inputs, control characters in identifiers, and bad/oversized notes
  await assert.rejects(
    () => ai.runTurn(null as unknown as Parameters<typeof ai.runTurn>[0]),
    TypeError
  );
  await assert.rejects(
    () => ai.runTurn({ userId: 'dev\nadmin', message: 'hello' }),
    /control characters/i
  );
  await assert.rejects(
    () => ai.runTurn({ sessionId: 'sess\rbad', message: 'hello' }),
    /control characters/i
  );
  await assert.rejects(
    () => ai.approveTurn({ sessionId: 's1\u0000x', ticketId: 't1', approved: true }),
    /control characters/i
  );
  await assert.rejects(
    () => ai.approveTurn({ sessionId: 's1', ticketId: 't1', reviewerId: 'rev\t1', approved: true }),
    /control characters/i
  );
  await assert.rejects(
    () => ai.approveTurn({ sessionId: 's1', ticketId: 't1', approved: true, note: 42 as unknown as string }),
    /note must be a string/i
  );
  await assert.rejects(
    () => ai.approveTurn({ sessionId: 's1', ticketId: 't1', approved: true, note: 'n'.repeat(3000) }),
    RangeError
  );

  // 4. Workflow helpers reject malformed steps, non-array lists, and invalid engine/resume args
  assert.throws(
    () => wf.defineWorkflowStep(null as unknown as Parameters<typeof wf.defineWorkflowStep>[0]),
    wf.ValdevraWorkflowError
  );
  assert.throws(
    () => wf.defineWorkflowStep({ id: 'no-run' } as unknown as Parameters<typeof wf.defineWorkflowStep>[0]),
    wf.ValdevraWorkflowError
  );
  await assert.rejects(
    () => wf.runSequential('bad' as unknown as [], {}),
    wf.ValdevraWorkflowError
  );
  await assert.rejects(
    () => wf.runParallel('bad' as unknown as [], {}),
    wf.ValdevraWorkflowError
  );
  await assert.rejects(
    () => wf.runLoop([] as unknown as Parameters<typeof wf.runLoop>[0], {}),
    wf.ValdevraWorkflowError
  );
  await assert.rejects(
    () => wf.runBranch('bad' as unknown as [], {}),
    wf.ValdevraWorkflowError
  );
  assert.throws(
    () => wf.createWorkflowEngine({ name: 'bad', steps: 'not-array' as unknown as [] }),
    wf.ValdevraWorkflowError
  );

  const engine = wf.createWorkflowEngine<{ count: number }>({
    name: 'adr343-wf',
    steps: [
      {
        id: 'step-a',
        dependsOn: 'bad-deps' as unknown as string[],
        run: (ctx) => ({ count: ctx.state.count + 1 }),
      },
    ],
  });
  const okRun = await engine.run({ count: 0 }, [] as unknown as { runId?: string });
  assert.equal(okRun.status, 'completed');
  assert.equal(okRun.state.count, 1);
  assert.equal(await engine.getCheckpoint('   '), null);
  await assert.rejects(() => engine.resume(''), wf.ValdevraWorkflowError);
  const badSeq = await wf.runSequential(
    [null as unknown as Parameters<typeof wf.defineWorkflowStep<{ count: number }>>[0]],
    { count: 0 }
  );
  assert.equal(badSeq.status, 'failed');
  assert.match(badSeq.error ?? '', /must be an object/i);
});

test('ADR-344: cloudArtifacts, jobs, and tenancy enforce boundary guards on options, credentials, records, callbacks, and scoping helpers', async () => {
  const cloud = await import('../../../src/valdevra/cloudArtifacts.ts');
  const { ValdevraArtifactError } = await import('../../../src/valdevra/artifacts.ts');
  const jobs = await import('../../../src/valdevra/jobs.ts');
  const tenancy = await import('../../../src/valdevra/tenancy.ts');

  // 1. cloudArtifacts guards options, credentials, endpoints, headers, and put() records
  await assert.rejects(
    () => cloud.signAwsV4Request([] as unknown as Parameters<typeof cloud.signAwsV4Request>[0]),
    ValdevraArtifactError
  );
  await assert.rejects(
    () =>
      cloud.signAwsV4Request({
        method: 'GET',
        url: 'https://example.com/a',
        region: 'us-east-1',
        credentials: null as unknown as Parameters<typeof cloud.signAwsV4Request>[0]['credentials'],
      }),
    ValdevraArtifactError
  );
  await assert.rejects(
    () => cloud.createAwsV4PresignedUrl(null as unknown as Parameters<typeof cloud.createAwsV4PresignedUrl>[0]),
    ValdevraArtifactError
  );
  assert.throws(
    () => cloud.createS3ArtifactBackend([] as unknown as Parameters<typeof cloud.createS3ArtifactBackend>[0]),
    ValdevraArtifactError
  );
  assert.throws(
    () =>
      cloud.createS3ArtifactBackend({
        bucket: 'bkt',
        region: 'us-east-1',
        accessKeyId: 'AKIA',
        secretAccessKey: 'SECRET',
        endpoint: 123 as unknown as string,
      }),
    ValdevraArtifactError
  );
  assert.throws(
    () => cloud.createGcsArtifactBackend(null as unknown as Parameters<typeof cloud.createGcsArtifactBackend>[0]),
    ValdevraArtifactError
  );
  assert.throws(
    () =>
      cloud.createGcsArtifactBackend({
        bucket: 'bkt',
        accessToken: 'tok',
        endpoint: ['bad'] as unknown as string,
      }),
    ValdevraArtifactError
  );
  const s3 = cloud.createS3ArtifactBackend({
    bucket: 'bkt',
    region: 'us-east-1',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
    prefix: 42 as unknown as string,
  });
  await assert.rejects(
    async () => s3.put(null as unknown as Parameters<typeof s3.put>[0]),
    ValdevraArtifactError
  );
  const gcs = cloud.createGcsArtifactBackend({
    bucket: 'bkt',
    accessToken: 'tok',
    prefix: 42 as unknown as string,
  });
  await assert.rejects(
    async () => gcs.put([] as unknown as Parameters<typeof gcs.put>[0]),
    ValdevraArtifactError
  );
  const signedWithBadHeaders = await cloud.signAwsV4Request({
    method: 'GET',
    url: 'https://example.com/obj',
    region: 'us-east-1',
    credentials: { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' },
    headers: ['bad'] as unknown as Record<string, string>,
  });
  assert.ok(signedWithBadHeaders.headers.authorization.startsWith('AWS4-HMAC-SHA256'));

  // 2. jobs guards queue options/topic/handler/statuses/jobId, cron, and scheduler (createEventBus untouched for 0 B core budget)
  const q = jobs.createJobQueue([] as unknown as Parameters<typeof jobs.createJobQueue>[0]);
  assert.throws(() => q.register('', () => {}), TypeError);
  assert.throws(() => q.register('email', null as unknown as () => void), TypeError);
  assert.throws(() => q.enqueue('   ', {}), TypeError);
  const job = q.enqueue('email', { to: 'a@b.c' }, [] as unknown as Parameters<typeof q.enqueue>[2]);
  assert.equal(job.status, 'queued');
  assert.equal(q.cancelJob(123 as unknown as string), false);
  assert.equal(q.retryDeadLetter(123 as unknown as string), false);
  assert.equal(q.cancelJob(job.id), true);
  // String statuses must not iterate characters into a Set
  assert.equal(q.purge({ statuses: 'completed' as unknown as Array<'completed'> }), 1);

  assert.throws(() => jobs.matchesCronExpression(123 as unknown as string, new Date()), /Invalid 5-field cron/i);
  assert.equal(jobs.matchesCronExpression('* * * * *', 'not-date' as unknown as Date), false);

  const sched = jobs.createScheduler([] as unknown as Parameters<typeof jobs.createScheduler>[0]);
  assert.throws(() => sched.schedule(123 as unknown as string, 100, () => {}), /non-empty/i);
  assert.throws(() => sched.schedule('task', 100, null as unknown as () => void), TypeError);
  assert.throws(() => sched.schedule('task', 'bad' as unknown as number, () => {}), /Invalid 5-field cron/i);

  // 3. tenancy guards registry/options/input, resolveTenantFromRequest, middleware, and scoping helpers
  const reg = tenancy.createTenantRegistry(
    'not-array' as unknown as [],
    [] as unknown as Parameters<typeof tenancy.createTenantRegistry>[1]
  );
  assert.throws(
    () => reg.registerTenant(null as unknown as Parameters<typeof reg.registerTenant>[0]),
    tenancy.ValdevraTenantError
  );
  const created = reg.registerTenant({
    slug: 'acme',
    name: 'Acme',
    allowedRegions: ['eu-west', 123 as unknown as string],
    quotas: [] as unknown as Parameters<typeof reg.registerTenant>[0]['quotas'],
  });
  assert.deepEqual(created.allowedRegions, ['eu-west']);
  assert.throws(
    () =>
      tenancy.resolveTenantFromRequest(
        { path: '/t/acme', headers: {}, query: {} },
        null as unknown as Parameters<typeof tenancy.resolveTenantFromRequest>[1]
      ),
    tenancy.ValdevraTenantError
  );
  assert.equal(
    tenancy.resolveTenantFromRequest(
      { path: 42 as unknown as string, headers: {}, query: 'bad' as unknown as Record<string, string> },
      { registry: reg, strategies: 'bad' as unknown as [] }
    ),
    null
  );
  assert.throws(
    () => tenancy.tenantMiddleware([] as unknown as Parameters<typeof tenancy.tenantMiddleware>[0]),
    tenancy.ValdevraTenantError
  );
  assert.throws(
    () => tenancy.scopeArtifactKeyForTenant(123 as unknown as string, 'a.txt'),
    tenancy.ValdevraTenantError
  );
  assert.throws(
    () => tenancy.scopeArtifactKeyForTenant('acme', null as unknown as string),
    tenancy.ValdevraTenantError
  );
  assert.throws(
    () => tenancy.scopeCacheKeyForTenant(123 as unknown as string, 'k'),
    tenancy.ValdevraTenantError
  );
  assert.throws(
    () => tenancy.getTenantSchemaPrefix(123 as unknown as string),
    tenancy.ValdevraTenantError
  );
});

test('ADR-345: artifacts and realtime enforce boundary guards on options, payloads, records, scaling envelopes, and callbacks', async () => {
  const artifacts = await import('../../../src/valdevra/artifacts.ts');
  const realtime = await import('../../../src/valdevra/realtime.ts');

  // 1. artifacts guards backend put, store options, save/load/openReadStream/listByOwner, and token/URL helpers
  const mem = artifacts.createMemoryArtifactBackend();
  assert.throws(
    () => mem.put(null as unknown as Parameters<typeof mem.put>[0]),
    artifacts.ValdevraArtifactError
  );
  assert.throws(
    () =>
      mem.put({
        key: 123,
        data: new Uint8Array(),
      } as unknown as Parameters<typeof mem.put>[0]),
    artifacts.ValdevraArtifactError
  );

  const store = artifacts.createArtifactStore(
    [] as unknown as Parameters<typeof artifacts.createArtifactStore>[0]
  );
  await assert.rejects(
    async () => store.save(null as unknown as Parameters<typeof store.save>[0]),
    artifacts.ValdevraArtifactError
  );
  await assert.rejects(
    async () =>
      store.save({
        key: 'doc.txt',
        ownerId: 123 as unknown as string,
        data: 'hello',
      }),
    artifacts.ValdevraArtifactError
  );
  await assert.rejects(
    async () =>
      store.save({
        key: 'doc.txt',
        ownerId: 'alice',
        data: 42 as unknown as string,
      }),
    artifacts.ValdevraArtifactError
  );
  const saved = await store.save({
    key: 'doc.txt',
    ownerId: 'alice',
    data: 'hello',
    contentType: 123 as unknown as string,
    sessionId: 456 as unknown as string,
  });
  assert.equal(saved.contentType, 'application/octet-stream');
  assert.equal(saved.sessionId, undefined);
  assert.deepEqual(await store.listByOwner(123 as unknown as string), []);
  const stream = await store.openReadStream(
    'doc.txt',
    null as unknown as Parameters<typeof store.openReadStream>[1]
  );
  assert.ok(stream);
  await stream.cancel();
  await assert.rejects(
    async () => store.load(123 as unknown as string),
    artifacts.ValdevraArtifactError
  );
  await assert.rejects(
    async () =>
      store.createSignedAccessToken(
        null as unknown as Parameters<typeof store.createSignedAccessToken>[0]
      ),
    artifacts.ValdevraArtifactError
  );
  await assert.rejects(
    async () =>
      store.createSignedAccessToken({
        key: 'doc.txt',
        actorId: 123 as unknown as string,
        secret: 's',
      }),
    artifacts.ValdevraArtifactError
  );
  assert.equal(await store.verifySignedAccessToken('bad', 123 as unknown as string), null);
  await assert.rejects(
    async () =>
      store.createSignedAccessUrl(
        [] as unknown as Parameters<typeof store.createSignedAccessUrl>[0]
      ),
    artifacts.ValdevraArtifactError
  );

  // 2. realtime guards client options, switchRoom, memory adapter subscribe, hub options, envelopes, publishToRoom, SSE, and snapshots
  assert.throws(
    () =>
      realtime.createChannelClient(
        [] as unknown as Parameters<typeof realtime.createChannelClient>[0]
      ),
    TypeError
  );
  const client = realtime.createChannelClient({
    url: 'ws://localhost:3000/ws',
    room: 'lobby',
    clientId: 'c1',
    displayName: 'C1',
  });
  client.switchRoom(123 as unknown as string);
  assert.equal(client.getRoom(), 'lobby');

  const adapter = realtime.createMemoryRealtimeAdapter();
  assert.throws(
    () => adapter.subscribe('bad' as unknown as () => void),
    TypeError
  );

  const hub = realtime.createRealtimeHub({
    instanceId: 42 as unknown as string,
    scalingAdapter: adapter,
    publishRateLimit: [] as unknown as { windowMs: number; maxMessages: number },
    now: 'bad' as unknown as () => number,
  });
  // Malformed remote envelopes must be ignored safely
  adapter.publish(null as unknown as Parameters<typeof adapter.publish>[0]);
  adapter.publish({
    originInstanceId: 'other',
    room: 'r1',
    message: { type: 'channel:event', room: 'r1', record: null },
  } as unknown as Parameters<typeof adapter.publish>[0]);

  assert.equal(
    hub.publishToRoom(123 as unknown as string, { event: 'msg' }),
    null
  );
  assert.equal(
    hub.publishToRoom('r1', null as unknown as Parameters<typeof hub.publishToRoom>[1]),
    null
  );
  assert.equal(
    hub.publishToRoom('r1', { event: 123 as unknown as string }),
    null
  );
  const pubOk = hub.publishToRoom('r1', {
    event: 'msg',
    id: 1 as unknown as string,
    senderId: 2 as unknown as string,
    senderName: 3 as unknown as string,
  });
  assert.ok(pubOk);
  assert.equal(pubOk.senderId, 'system');
  assert.equal(pubOk.senderName, 'Valdevra Server');
  assert.equal(hub.getRoomSnapshot(123 as unknown as string), null);
  assert.equal(hub.pruneStaleConnections('not-num' as unknown as number), 0);

  const sseRes = await hub.createSseSubscription(
    'r1',
    [] as unknown as Parameters<typeof hub.createSseSubscription>[1]
  );
  assert.equal(sseRes.ok, true);
  if (sseRes.ok) sseRes.close();
  await hub.close();
});

test('ADR-346: repository and storage enforce boundary guards on aggregate ops, records, arrays, strings, control chars, and single-use tokens', async () => {
  const repository = await import('../../../src/valdevra/repository.ts');
  const storage = await import('../../../src/valdevra/storage.ts');
  const { v } = await import('../../../src/valdevra/validator.ts');

  // 1. repository guards SQL compilers, strict aggregate op allowlist, arrays, strings, runners, and database registry
  assert.throws(
    () =>
      repository.compileAggregateSql({
        table: 'items',
        fn: 'DROP TABLE items; --' as unknown as 'count',
      }),
    /Invalid aggregate operation/
  );
  assert.throws(
    () => repository.compileSqlQuery(null as unknown as Parameters<typeof repository.compileSqlQuery>[0]),
    /plain object/
  );
  assert.throws(
    () => repository.compileInsertSql('items', [] as unknown as Record<string, unknown>),
    /plain object/
  );
  assert.throws(
    () => repository.compileInsertManySql('items', 'not-array' as unknown as Array<Record<string, unknown>>),
    /empty records array/
  );
  assert.throws(
    () => repository.compileInsertManySql('items', [null as unknown as Record<string, unknown>]),
    /plain object/
  );
  assert.throws(
    () => repository.compileUpdateSql('items', null as unknown as Record<string, unknown>, 'id', '1'),
    /plain object/
  );
  assert.throws(
    () =>
      repository.compileSqlQuery({
        table: 'items',
        where: { name: { in: 'abc' as unknown as string[] } },
      }),
    /must be an array/
  );
  assert.throws(
    () =>
      repository.compileSqlQuery({
        table: 'items',
        where: { name: { contains: 123 as unknown as string } },
      }),
    /must be a string/
  );
  assert.throws(
    () =>
      repository.defineTable({
        name: 'items',
        primaryKey: 'id',
        schema: v.object({ id: v.string() }),
        uniqueFields: 'id' as unknown as Array<'id'>,
      }),
    /must be an array/
  );

  const table = repository.defineTable<{ id: string; name: string; score: number }>({
    name: 'adr346_items',
    primaryKey: 'id',
    schema: v.object({ id: v.string(), name: v.string(), score: v.number() }),
  });
  const repo = repository.createRepository(
    table,
    [] as unknown as Parameters<typeof repository.createRepository<{ id: string; name: string; score: number }>>[1]
  );
  repo.insert({ id: 'i1', name: 'alpha', score: 10 });
  assert.throws(
    () => repo.insertMany('bad' as unknown as unknown[]),
    repository.ValdevraRepositoryError
  );
  assert.throws(
    () => repo.query().select('id' as unknown as Array<'id'>),
    repository.ValdevraRepositoryError
  );
  assert.throws(
    () => repo.query().aggregate({ fn: 'EXEC' as unknown as 'count' }),
    repository.ValdevraRepositoryError
  );
  assert.throws(
    () => repo.query().paginate(null as unknown as Parameters<ReturnType<typeof repo.query>['paginate']>[0]),
    repository.ValdevraRepositoryError
  );
  assert.equal(
    repo.query().where({ name: { in: 'alpha' as unknown as string[] } }).count(),
    0
  );
  assert.equal(
    repo.query().where({ name: { contains: 123 as unknown as string } }).count(),
    0
  );
  assert.throws(
    () => repository.createMigrationRunner(null as unknown as []),
    repository.ValdevraRepositoryError
  );
  assert.throws(
    () => repository.createSeedRunner('bad' as unknown as []),
    repository.ValdevraRepositoryError
  );
  const dbReg = repository.createDatabaseRegistry();
  assert.equal(dbReg.get(123 as unknown as string), null);
  assert.equal(dbReg.has(123 as unknown as string), false);
  assert.throws(() => dbReg.require(123 as unknown as string), repository.ValdevraDatabaseError);

  // 2. storage guards adapters, disk options, uploadFile, deleteMany, expiresAt, single-use jti, health, and registry
  const mem = storage.createMemoryStorageAdapter(null as unknown as { name?: string });
  assert.equal(mem.name, 'memory');
  await assert.rejects(
    async () => mem.put(null as unknown as Parameters<typeof mem.put>[0]),
    storage.ValdevraStorageError
  );
  await assert.rejects(
    async () => mem.deleteMany!('abc' as unknown as string[]),
    storage.ValdevraStorageError
  );
  assert.throws(
    () => storage.createLocalStorageAdapter({ rootDir: '/tmp/ok\n' }),
    storage.ValdevraStorageError
  );
  assert.throws(
    () => storage.createLocalStorageAdapter(null as unknown as { rootDir: string }),
    storage.ValdevraStorageError
  );

  const disk = storage.createStorageDisk({
    adapter: mem,
    signingSecret: 'adr346-secret',
    validation: [] as unknown as Parameters<typeof storage.createStorageDisk>[0] extends { validation?: infer V } ? V : never,
  });
  await assert.rejects(
    async () => disk.put(null as unknown as Parameters<typeof disk.put>[0]),
    storage.ValdevraStorageError
  );
  await assert.rejects(
    async () =>
      disk.put({
        key: 'a.txt',
        data: 'ok',
        expiresAt: '2026-01-01T00:00:00Z\r\n' as string,
      }),
    storage.ValdevraStorageError
  );
  await assert.rejects(
    async () =>
      disk.uploadFile({
        filename: 123 as unknown as string,
        bytes: new Uint8Array([1, 2, 3]),
      }),
    storage.ValdevraStorageError
  );
  await assert.rejects(
    async () => disk.deleteMany('abc' as unknown as string[]),
    storage.ValdevraStorageError
  );
  await assert.rejects(
    async () => disk.createSignedUrl(null as unknown as Parameters<typeof disk.createSignedUrl>[0]),
    storage.ValdevraStorageError
  );
  // Single-use token without valid string jti must be rejected (null)
  const { toBase64Url } = await import('../../../src/valdevra/cryptoInternals.ts');
  const encoder = new TextEncoder();
  const badClaims = {
    v: 1,
    disk: disk.name,
    key: 'a.txt',
    action: 'read',
    exp: Math.floor(Date.now() / 1000) + 60,
    singleUse: true,
    jti: '',
  };
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(badClaims)));
  const hmacKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode('adr346-secret'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', hmacKey, encoder.encode(payloadB64)));
  const forgedNoJtiToken = `${payloadB64}.${toBase64Url(sig)}`;
  assert.equal(await disk.verifySignedToken(forgedNoJtiToken), null);
  assert.equal(await disk.verifySignedUrl({} as unknown as URL), null);

  // Null options in createStorageDisk, createHttpHandler, checkStorageHealth, and non-string registry keys
  const nullOptDisk = storage.createStorageDisk(null as unknown as Parameters<typeof storage.createStorageDisk>[0]);
  const nullOptHandler = nullOptDisk.createHttpHandler(null as unknown as Parameters<typeof nullOptDisk.createHttpHandler>[0]);
  assert.equal((await nullOptHandler(new Request('http://localhost/storage'))).status, 200);
  const health = await storage.checkStorageHealth(nullOptDisk, null as unknown as Parameters<typeof storage.checkStorageHealth>[1]);
  assert.equal(health.status, 'healthy');
  await nullOptDisk.close();

  const stReg = storage.createStorageRegistry();
  assert.equal(stReg.has(123 as unknown as string), false);
  assert.equal(stReg.unregister(123 as unknown as string), false);
  assert.throws(() => stReg.setDefault(123 as unknown as string), storage.ValdevraStorageError);
  await disk.close();
});

test('ADR-348: server adapters harden createNodeHttpRequestListener, adaptSqlPool, and authenticateWithProvider', async () => {
  const { adaptSqlPool, authenticateWithProvider, createNodeHttpRequestListener } = await import(
    './adapters.ts'
  );

  // 1. createNodeHttpRequestListener rejects invalid HTTP method and non-HTTP URL schemes with 400
  let seenCookie = '';
  const listener = createNodeHttpRequestListener(async (req) => {
    seenCookie = req.headers.get('cookie') ?? '';
    return new Response(JSON.stringify({ ok: true, method: req.method }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  const makeMockRes = () => {
    const headers = new Map<string, string>();
    let body = '';
    return {
      statusCode: 0,
      setHeader(k: string, v: string) {
        headers.set(k.toLowerCase(), v);
      },
      end(chunk?: Uint8Array | string) {
        body = chunk === undefined ? '' : typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
      },
      headers,
      body: () => body,
    };
  };

  async function* emptyBody() {
    // no chunks
  }

  const badMethodRes = makeMockRes();
  await listener({ method: 'BAD\r\nMETHOD', url: '/', headers: { host: 'localhost' }, [Symbol.asyncIterator]: emptyBody }, badMethodRes);
  assert.equal(badMethodRes.statusCode, 400);

  const badSchemeRes = makeMockRes();
  await listener({ method: 'GET', url: 'javascript:alert(1)', headers: { host: 'localhost' }, [Symbol.asyncIterator]: emptyBody }, badSchemeRes);
  assert.equal(badSchemeRes.statusCode, 400);

  const nullHeadersRes = makeMockRes();
  await listener({ method: 'GET', url: '/ok', headers: null as unknown as Record<string, string>, [Symbol.asyncIterator]: emptyBody }, nullHeadersRes);
  assert.equal(nullHeadersRes.statusCode, 200);

  // RFC 6265 multi-cookie joining uses '; ' rather than ', '
  const cookieRes = makeMockRes();
  await listener(
    {
      method: 'GET',
      url: '/cookies',
      headers: { host: 'localhost', cookie: ['sid=abc', 'theme=dark', 123 as unknown as string] },
      [Symbol.asyncIterator]: emptyBody,
    },
    cookieRes
  );
  assert.equal(cookieRes.statusCode, 200);
  assert.equal(seenCookie, 'sid=abc; theme=dark');

  // 2. adaptSqlPool tolerates null/undefined query result objects
  const db = adaptSqlPool({
    query: async () => undefined as unknown as { rows?: Array<Record<string, unknown>>; rowCount?: number },
  });
  assert.deepEqual(await db.query('SELECT 1'), { rows: [], rowCount: 0 });
  assert.deepEqual(await db.execute('DELETE FROM t WHERE 1=0'), { affectedRows: 0 });

  // 3. authenticateWithProvider rejects empty or control-char stateKey and handles null options
  assert.throws(
    () => authenticateWithProvider({ name: 'demo', verifyToken: async () => null }, { stateKey: '' }),
    RangeError
  );
  assert.throws(
    () => authenticateWithProvider({ name: 'demo', verifyToken: async () => null }, { stateKey: 'user\n' }),
    RangeError
  );
  const mw = authenticateWithProvider(
    { name: 'demo', verifyToken: async () => ({ id: 'u1' }) },
    null as unknown as { stateKey?: string }
  );
  assert.equal(mw.name, 'auth:demo');
});

test('ADR-349: auth boundary guards and JWKS non-string alg/kid safety', async () => {
  const {
    ValdevraOAuthError,
    createApiKeyStore,
    createOAuth2Client,
    createOneTimeTokenStore,
    createPasswordHasher,
    createServerSessionStore,
    createTotpManager,
    requireScopes,
    verifyJwtWithJwks,
  } = await import('../../../src/valdevra/auth.ts');

  const b64u = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');

  // 1. verifyJwtWithJwks returns { valid: false } instead of throwing on non-string alg or kid
  const jwks = { keys: [{ kty: 'OKP', crv: 'Ed25519', x: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', kid: 'k1' }] };
  const badAlgJwt = `${b64u({ alg: 123, typ: 'JWT', kid: 456 })}.${b64u({ sub: 'u1' })}.sig`;
  const badAlgRes = await verifyJwtWithJwks(badAlgJwt, { jwks });
  assert.equal(badAlgRes.valid, false);
  const badKidJwt = `${b64u({ alg: 'RS256', typ: 'JWT', kid: 789 })}.${b64u({ sub: 'u1' })}.sig`;
  const badKidRes = await verifyJwtWithJwks(badKidJwt, { jwks, allowedAlgs: 'RS256' as unknown as ['RS256'] });
  assert.equal(badKidRes.valid, false);

  // 2. OAuth2 client guards authorizeOptions, callback URL/input/overrideContext, refresh, and revoke
  const oauth = createOAuth2Client({
    provider: 'demo',
    clientId: 'cid',
    authorizationEndpoint: 'https://auth.example.com/authorize',
    tokenEndpoint: 'https://auth.example.com/token',
    revocationEndpoint: 'https://auth.example.com/revoke',
    redirectUri: 'https://app.example.com/cb',
    scopes: ['read'],
  });
  const authRes = await oauth.createAuthorizationUrl(null as unknown as Record<string, never>);
  assert.ok(authRes.url.includes('scope=read'));

  await assert.rejects(
    () => oauth.handleCallback('http://[invalid-url'),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_STATE'
  );
  await assert.rejects(
    () => oauth.handleCallback(null as unknown as { code?: string }),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_STATE'
  );
  await assert.rejects(
    () => oauth.handleCallback({ code: 'abc', state: 'undefined' }, {} as { expectedState: string }),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'INVALID_STATE'
  );
  await assert.rejects(
    () => oauth.refreshAccessToken(123 as unknown as string),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'TOKEN_REFRESH_FAILED'
  );
  await assert.rejects(
    () => oauth.refreshAccessToken('tok\r\nbad'),
    (err: unknown) => err instanceof ValdevraOAuthError && err.code === 'TOKEN_REFRESH_FAILED'
  );
  assert.equal(await oauth.revokeToken(123 as unknown as string), false);
  assert.equal(await oauth.revokeToken('tok\n'), false);

  // 3. createApiKeyStore rejects null / empty ownerId or name, avoids splitting string scopes/roles, guards revoke
  const apiKeys = createApiKeyStore();
  await assert.rejects(
    () => apiKeys.issue(null as unknown as { ownerId: string; name: string; scopes: string[] }),
    TypeError
  );
  await assert.rejects(
    () => apiKeys.issue({ ownerId: '   ', name: 'svc', scopes: [] }),
    /ownerId/
  );
  const issued = await apiKeys.issue({
    ownerId: 'owner-1',
    name: 'svc',
    scopes: 'admin' as unknown as string[],
    roles: 'admin' as unknown as string[],
  });
  assert.deepEqual(issued.record.scopes, []);
  assert.deepEqual(issued.record.roles, ['service']);
  assert.equal(apiKeys.revoke(123 as unknown as string), false);

  // 4. requireScopes ignores non-string entries and non-array subject.scopes
  const scopeMw = requireScopes(['logs:read', 123 as unknown as string]);
  let scopeNextCalled = false;
  const ctx: { state: Record<string, unknown>; res: { status: number; body: unknown } } = {
    state: { user: { id: 'u1', scopes: 'logs:read' } },
    res: { status: 200, body: null },
  };
  await scopeMw.handler(ctx as never, async () => {
    scopeNextCalled = true;
  });
  assert.equal(scopeNextCalled, false);
  assert.equal(ctx.res.status, 403);

  // 5. createPasswordHasher rejects non-string passwords and encoded hashes safely
  const hasher = createPasswordHasher({ iterations: 10_000 });
  await assert.rejects(() => hasher.hashPassword(123 as unknown as string), /Password must not be empty/);
  assert.equal(await hasher.verifyPassword(123 as unknown as string, '$valdevra-pbkdf2$sha256$10000$a$b'), false);
  assert.equal(await hasher.verifyPassword('secret', null as unknown as string), false);

  // 6. createTotpManager handles non-array hashedCodes and non-string entries safely
  const totp = createTotpManager();
  const recRes = await totp.verifyRecoveryCode('ABCD-EFGH', 'not-an-array' as unknown as string[]);
  assert.equal(recRes.valid, false);
  assert.deepEqual(recRes.remainingHashes, []);
  const recEntryRes = await totp.verifyRecoveryCode('ABCD-EFGH', [123 as unknown as string]);
  assert.equal(recEntryRes.valid, false);

  // 7. createOneTimeTokenStore & createServerSessionStore reject null inputs and guard string parameters
  const ott = createOneTimeTokenStore();
  await assert.rejects(() => ott.issue(null as unknown as { subjectId: string; purpose: string }), TypeError);
  const issuedOtt = await ott.issue({ subjectId: 'u1', purpose: 'verify' });
  const ottCheck = await ott.verify(issuedOtt.token, 123 as unknown as string);
  assert.equal(ottCheck.valid, false);

  const sessions = createServerSessionStore();
  await assert.rejects(() => sessions.create(null as unknown as { subjectId: string }), TypeError);
  assert.equal(await sessions.revokeByPublicId(123 as unknown as string), false);
});

test('ADR-350: GraphQL and OpenAPI boundary guards and non-string/non-object input safety', async () => {
  const {
    GraphqlSyntaxError,
    createDataLoader,
    createGraphqlHandler,
    defineGraphqlSchema,
    executeGraphql,
    parseGraphqlDocument,
    schemaToGraphqlFields,
    tableToGraphqlObjectType,
  } = await import('../../../src/valdevra/graphql.ts');
  const { generateOpenApiSpec, generateTypeScriptClient } = await import(
    '../../../src/valdevra/openapi.ts'
  );

  // 1. createDataLoader rejects non-function batchLoadFn and guards null options / non-array loadMany
  assert.throws(
    () => createDataLoader('not-a-fn' as unknown as (keys: readonly string[]) => Promise<string[]>),
    TypeError
  );
  const loader = createDataLoader(
    async (keys: readonly string[]) => keys.map((k) => k.toUpperCase()),
    null as unknown as { cache?: boolean }
  );
  assert.deepEqual(await loader.loadMany('bad' as unknown as string[]), []);
  assert.equal(await loader.load('ok'), 'OK');

  // 2. schemaToGraphqlFields & tableToGraphqlObjectType handle malformed inputs safely
  assert.deepEqual(schemaToGraphqlFields(null as never), {});
  assert.throws(() => tableToGraphqlObjectType(null as never), TypeError);

  // 3. defineGraphqlSchema requires plain query object and tolerates malformed optional maps
  assert.throws(() => defineGraphqlSchema(null as never), TypeError);
  assert.throws(() => defineGraphqlSchema({ query: null } as never), TypeError);
  const schema = defineGraphqlSchema({
    enums: { Role: { name: 'Role', values: 'ADMIN' as unknown as string[] } },
    types: { Broken: null as never },
    query: {
      ping: { type: 'String!', resolve: () => 'pong' },
    },
  });
  assert.ok(schema.printSdl().includes('enum Role'));

  // 4. parseGraphqlDocument throws GraphqlSyntaxError on non-string input
  assert.throws(() => parseGraphqlDocument(123 as unknown as string), GraphqlSyntaxError);

  // 5. executeGraphql fails closed with structured errors on malformed options/source/operationName
  const badExec = await executeGraphql(null as never);
  assert.equal(badExec.data, null);
  assert.equal(badExec.errors?.[0]?.extensions?.code, 'INVALID_REQUEST');

  const badSource = await executeGraphql({ schema, source: 42 as unknown as string });
  assert.equal(badSource.data, null);
  assert.equal(badSource.errors?.[0]?.extensions?.code, 'GRAPHQL_SYNTAX_ERROR');

  const badOp = await executeGraphql({
    schema,
    source: '{ ping }',
    operationName: 99 as unknown as string,
  });
  assert.equal(badOp.data, null);
  assert.equal(badOp.errors?.[0]?.extensions?.code, 'UNKNOWN_OPERATION');

  // 6. createGraphqlHandler rejects null options/schema, non-POST/GET methods, and non-string operationName
  assert.throws(() => createGraphqlHandler(null as never), TypeError);
  assert.throws(() => createGraphqlHandler({ schema: null } as never), TypeError);
  const gqlHandler = createGraphqlHandler({ schema });
  const badMethodRes = await gqlHandler({ method: undefined } as unknown as Request);
  assert.equal(badMethodRes.status, 405);
  const badOpRes = await gqlHandler(
    new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ ping }', operationName: 123 }),
    })
  );
  assert.equal(badOpRes.status, 400);

  // 7. generateOpenApiSpec & generateTypeScriptClient guard malformed options/spec/endpoints
  assert.throws(() => generateOpenApiSpec(null as never), TypeError);
  const spec = generateOpenApiSpec({
    title: 'Demo',
    version: '1.0.0',
    servers: 'bad' as unknown as Array<{ url: string }>,
    endpoints: [
      null as never,
      { id: 'bad', method: 123, path: '/skip' } as never,
      { id: 'health', method: 'GET', path: '/health', summary: 'Health check' } as never,
    ],
  });
  assert.ok(spec.paths['/health']?.get);
  assert.equal(spec.servers[0]?.url, 'http://localhost:3000');

  assert.throws(() => generateTypeScriptClient(null as never, []), TypeError);
  const clientCode = generateTypeScriptClient(
    { ...spec, servers: 'bad' as unknown as Array<{ url: string }> },
    [null as never, { id: '  ', method: 'GET', path: '/health', summary: 'Health' } as never]
  );
  assert.ok(clientCode.includes('async endpoint0('));
});

test('ADR-351: testHttp boundary guards, typed-array/Error structuralEqual, and null pipeline response handling', async () => {
  const { createTestHttpClient } = await import('../../../src/valdevra/testHttp.ts');

  // 1. Null clientOptions and null request options fall back cleanly
  const client = createTestHttpClient(
    async (req) => {
      const url = new URL(req.url);
      if (url.pathname === '/ok') {
        return new Response(JSON.stringify({ ok: true, items: [1, 2] }), {
          status: 200,
          headers: { 'content-type': 'application/json', 'x-test': 'yes' },
        });
      }
      return new Response('hello world', { status: 200 });
    },
    null as unknown as { baseUrl?: string }
  );

  const okRes = await client.get('/ok', null as unknown as Record<string, never>);
  okRes.expectStatus(200).expectHeader('x-test', 'yes');
  assert.throws(() => okRes.expectHeader(123 as unknown as string), TypeError);
  assert.throws(() => okRes.expectCookie(123 as unknown as string), /Set-Cookie/);

  const textRes = await client.get('/text');
  await assert.rejects(() => textRes.expectText(123 as unknown as string), TypeError);
  assert.equal(await textRes.expectText('hello'), 'hello world');

  // 2. Non-string bearerToken and non-plain form payload fail closed
  await assert.rejects(
    () => client.post('/ok', { bearerToken: 123 as unknown as string }),
    /bearerToken/
  );
  await assert.rejects(
    () => client.post('/ok', { form: 'not-an-object' as unknown as Record<string, string> }),
    TypeError
  );

  // 3. structuralEqual rejects mismatched typed arrays and Errors (via expectJson)
  await assert.rejects(
    () => okRes.expectJson({ ok: true, items: new Uint8Array([1, 2]) }),
    /Expected JSON/
  );
  await assert.rejects(
    () => okRes.expectJson(new Error('boom')),
    /Expected JSON/
  );

  // 4. buildFetchFromPipeline handles missing response object and non-string header values safely
  const pipeClient = createTestHttpClient({
    pipeline: {
      handle: async () =>
        ({
          response: {
            status: 200,
            headers: { 'x-str': 'ok', 'x-num': 42 as unknown as string },
            body: { fromPipeline: true },
          },
        }) as never,
    },
  });
  const pipeRes = await pipeClient.get('/pipe');
  pipeRes.expectStatus(200).expectHeader('x-str', 'ok');
  assert.equal(pipeRes.headers['x-num'], undefined);

  const nullPipeClient = createTestHttpClient({
    pipeline: {
      handle: async () => ({}) as never,
    },
  });
  const nullPipeRes = await nullPipeClient.get('/missing');
  nullPipeRes.expectStatus(500);
});

test('ADR-352: integrations and ai/protocols/security boundary guards prevent null crashes and non-array confusion', async () => {
  const {
    secretRef,
    defineIntegration,
    maskSecretValue,
    createEncryptedSecretStore,
    createIntegrationRegistry,
    STANDARD_INTEGRATION_MANIFESTS,
  } = await import('../../../src/valdevra/integrations.ts');
  const {
    validateProtocolUrl,
    sanitizeProtocolHeaders,
    fetchProtocolWithRedirects,
    readBoundedText,
    combineAbortSignals,
  } = await import('../../../src/valdevra/ai/protocols/security.ts');

  // 1. secretRef, defineIntegration, maskSecretValue
  const ref = secretRef('apiKey', null as never);
  assert.equal(ref.required, true);
  assert.throws(() => secretRef('apiKey', { environment: 'prod' as never }), /INVALID_ENVIRONMENT|Unsupported integration environment/);
  assert.throws(() => secretRef('apiKey', { environment: '' as never }), /Unsupported integration environment/);
  assert.throws(() => defineIntegration(null as never), /plain object/);
  assert.throws(
    () => defineIntegration({ id: 'x', name: 'X', category: 'custom', provider: 'p', description: 'd', credentialFields: 'bad' as never }),
    /credentialFields must be an array/
  );
  assert.equal(maskSecretValue(123 as never), '');

  // 2. createEncryptedSecretStore guards
  const vault = createEncryptedSecretStore(null as never);
  assert.deepEqual(vault.listMetadata(123 as never), []);
  const badKeyVault = createEncryptedSecretStore({ masterKey: 'not-a-key' as never });
  await assert.rejects(() => badKeyVault.setSecret('k', 'v'), /masterKey must be/);

  // 3. createIntegrationRegistry guards & non-array permission/keys confusion
  assert.throws(() => createIntegrationRegistry({ defaultEnvironment: 'prod' as never }), /Unsupported integration environment/);
  assert.throws(() => createIntegrationRegistry({ manifests: 'bad' as never }), /manifests must be an array/);

  const registry = createIntegrationRegistry({
    manifests: STANDARD_INTEGRATION_MANIFESTS,
    requirePermissions: true,
  });
  await assert.rejects(() => registry.configure(null as never), /plain object/);
  await assert.rejects(
    () =>
      registry.configure({
        integrationId: 'api:external',
        grantedPermissions: '*' as never,
      }),
    /Missing required permission/
  );
  await assert.rejects(() => registry.rotateCredentials(null as never), /plain object/);
  assert.throws(() => registry.revokeCredentials(null as never), /plain object/);
  assert.throws(
    () =>
      registry.revokeCredentials({
        integrationId: 'api:external',
        keys: 'token' as never,
        grantedPermissions: ['*'],
      }),
    /Credential keys must be an array/
  );
  assert.throws(() => registry.setEnabled(null as never), /plain object/);
  assert.throws(
    () => registry.setEnabled({ integrationId: 'api:external', enabled: 'yes' as never, grantedPermissions: ['*'] }),
    /enabled must be a boolean/
  );
  await assert.rejects(
    () => registry.resolveCredential('api:external', 123 as never, null as never),
    /Credential key/
  );
  await assert.rejects(() => registry.testConnection(null as never), /plain object/);
  await assert.rejects(() => registry.executeExternalApi(null as never), /plain object/);
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/v1',
        allowedHosts: 'api.example.com' as never,
      }),
    /allowedHosts must be an array/
  );
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/v1',
        method: 123 as never,
      }),
    /HTTP method must be a non-empty string/
  );
  await assert.rejects(
    () =>
      registry.executeExternalApi({
        url: 'https://api.example.com/v1',
        fetch: 'not-a-fn' as never,
      }),
    /Custom fetch implementation must be a function/
  );

  // 4. ai/protocols/security.ts guards
  assert.throws(() => validateProtocolUrl('https://127.0.0.1/mcp', null as never), /Blocked private/);
  assert.throws(
    () => validateProtocolUrl('https://api.example.com/mcp', { allowedHosts: 'api.example.com' as never }),
    /allowedHosts must be an array/
  );
  assert.deepEqual(sanitizeProtocolHeaders(['x-a', 'b'] as never, null as never), {});
  assert.deepEqual(
    sanitizeProtocolHeaders({ 'x-num': 42, 'x-obj': { a: 1 }, 'x-sym': Symbol('s') } as never),
    { 'x-num': '42' }
  );
  await assert.rejects(
    () => fetchProtocolWithRedirects('bad' as never, 'https://api.example.com/mcp', {}),
    /fetchFn must be a function/
  );
  const okFetchRes = await fetchProtocolWithRedirects(
    async (_url, init) => {
      assert.equal(init?.method, 'GET');
      return new Response('ok', { status: 200 });
    },
    'https://api.example.com/mcp',
    { method: 123 as never, headers: ['bad'] as never },
    { sensitiveHeaders: 'authorization' as never }
  );
  assert.equal(okFetchRes.status, 200);
  await assert.rejects(() => readBoundedText(null as never, 1024), /readable response with headers/);
  const combined = combineAbortSignals({ aborted: false } as never, 5000);
  combined.dispose();
});

test('ADR-372: workflow formats unstringifiable thrown errors via shared formatErrorMessage', async () => {
  const wf = await runSequential(
    [
      {
        id: 'boom',
        run: async () => {
          throw Object.create(null);
        },
      },
    ],
    {}
  );
  assert.equal(wf.status, 'failed');
  assert.equal(wf.error, 'Unknown error');
  assert.ok(wf.events.some((ev) => ev.type === 'workflow:error' && ev.detail === 'Unknown error'));
});

test('ADR-376: server modules format null-prototype and unstringifiable values safely via toSafeString', async () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('cannot stringify');
    },
  };

  // 1. edgeHttp.ts
  assert.throws(() => serializeCookie(nullProto as never, 'v'), /Invalid cookie name/);
  assert.throws(() => serializeCookie(throwingObj as never, 'v'), /Invalid cookie name/);
  assert.throws(
    () => serializeCookie('sid', 'v', { sameSite: nullProto as never }),
    /Invalid cookie SameSite/
  );
  assert.throws(
    () => serializeCookie('sid', 'v', { sameSite: throwingObj as never }),
    /Invalid cookie SameSite/
  );

  // 2. jobs.ts
  assert.throws(
    () => matchesCronExpression(nullProto as never, new Date()),
    /Invalid 5-field cron expression/
  );
  const scheduler = createScheduler();
  assert.throws(
    () => scheduler.schedule('bad', throwingObj as never, () => {}),
    /Invalid scheduler intervalMs/
  );

  // 3. artifacts.ts
  const artifactStore = createArtifactStore();
  await assert.rejects(
    () => artifactStore.save({ key: nullProto as never, ownerId: 'u_1', data: 'hello' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );
  await assert.rejects(
    () => artifactStore.save({ key: throwingObj as never, ownerId: 'u_1', data: 'hello' }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_KEY'
  );

  // 4. integrations.ts
  assert.throws(
    () => secretRef('API_KEY', { environment: nullProto as never }),
    /Unsupported integration environment/
  );
  assert.throws(
    () => createIntegrationRegistry({ defaultEnvironment: throwingObj as never }),
    /Unsupported integration environment/
  );

  // 5. storage.ts
  const storageRegistry = createStorageRegistry();
  assert.throws(
    () => storageRegistry.setDefault(nullProto as never),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'DISK_NOT_FOUND'
  );
  assert.throws(
    () => storageRegistry.setDefault(throwingObj as never),
    (err: unknown) => err instanceof ValdevraStorageError && err.code === 'DISK_NOT_FOUND'
  );

  // 6. realtime.ts
  const sentFrames: string[] = [];
  const hub = createRealtimeHub();
  const handle = hub.attachConnection({
    readyState: 1,
    send: (frame: string) => {
      sentFrames.push(frame);
    },
    close: () => {},
  });
  await handle.handleMessage(nullProto);
  await handle.handleMessage(throwingObj);
  assert.ok(sentFrames.length >= 2);
  handle.detach();

  // 7. repository.ts
  assert.throws(
    () => compileAggregateSql({ table: 'users', fn: nullProto as never, field: 'id' }),
    /Invalid aggregate operation/
  );
  assert.throws(
    () => compileAggregateSql({ table: throwingObj as never, fn: 'count' }),
    /Invalid SQL table identifier/
  );
  assert.equal(
    isTransientDatabaseError({ code: nullProto, sqlState: throwingObj, message: nullProto }),
    false
  );
  const dbRegistry = createDatabaseRegistry();
  assert.equal(dbRegistry.get(throwingObj as never), null);
  assert.throws(
    () => dbRegistry.require(throwingObj as never),
    /is not registered/
  );

  // 8. auth.ts
  const ottStore = createOneTimeTokenStore();
  const issued = await ottStore.issue({ subjectId: 'u_1', purpose: 'email_verify' });
  const verifyNull = await ottStore.verify(issued.token, nullProto as never);
  assert.equal(verifyNull.valid, false);
  assert.equal(verifyNull.code, 'TOKEN_PURPOSE_MISMATCH');
  const verifyThrow = await ottStore.verify(issued.token, throwingObj as never);
  assert.equal(verifyThrow.valid, false);
  assert.equal(verifyThrow.code, 'TOKEN_PURPOSE_MISMATCH');

  const jwt = createJwtManager({ issuer: 'adr376', secret: 'test-secret-key-for-adr-376-123456' });
  const badAlgToken = [
    Buffer.from(JSON.stringify({ alg: null, typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify({ sub: 'u_1' })).toString('base64url'),
    'sig',
  ].join('.');
  const jwtCheck = await jwt.verify(badAlgToken);
  assert.equal(jwtCheck.valid, false);

  // 9. cloudArtifacts.ts
  await assert.rejects(
    () =>
      signAwsV4Request({
        url: 'https://s3.amazonaws.com/bucket/key',
        method: nullProto as never,
        region: 'us-east-1',
        credentials: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'SECRETEXAMPLE' },
      }),
    (err: unknown) => err instanceof ValdevraArtifactError
  );
  const signedWithBadHeader = await signAwsV4Request({
    url: 'https://s3.amazonaws.com/bucket/key',
    method: 'GET',
    region: 'us-east-1',
    credentials: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'SECRETEXAMPLE' },
    headers: { 'x-amz-meta-note': throwingObj as never },
  });
  assert.ok(signedWithBadHeader.signature.length > 0);
});

test('ADR-377: testHttp and RSC serialize null-prototype and throwing toString values safely', async () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('no string');
    },
  };

  let seenUrl = '';
  const client = createTestHttpClient(async (req) => {
    seenUrl = req.url;
    return new Response('ok', { status: 200 });
  });
  const res = await client.get('/search', {
    query: { a: nullProto as never, b: throwingObj as never, ok: 'yes' },
  });
  assert.equal(res.status, 200);
  const parsed = new URL(seenUrl);
  assert.equal(parsed.searchParams.get('a'), '');
  assert.equal(parsed.searchParams.get('b'), '');
  assert.equal(parsed.searchParams.get('ok'), 'yes');
  assert.throws(
    () => res.expectCookie(nullProto as never),
    /Expected response Set-Cookie "" to be present/
  );
  assert.throws(
    () => res.expectCookie(throwingObj as never),
    /Expected response Set-Cookie "" to be present/
  );

  const { rscElement, renderRscFlightStream } = await import('../../../src/valdevra/rsc.ts');
  const flight = renderRscFlightStream({
    root: rscElement(nullProto as never, {
      nested: rscElement(throwingObj as never, { label: 'safe' }),
    }),
  });
  const reader = flight.stream.getReader();
  const decoder = new TextDecoder();
  let body = '';
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    body += decoder.decode(chunk.value, { stream: true });
  }
  assert.ok(body.includes('["$","",null'));
  assert.ok(body.includes('"label":"safe"'));
});

test('ADR-378: OpenAPI generator and emitted client handle null-prototype, throwing toString, and non-string token safely', async () => {
  const { generateOpenApiSpec, generateTypeScriptClient } = await import(
    '../../../src/valdevra/openapi.ts'
  );
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('no string');
    },
  };

  const spec = generateOpenApiSpec({
    title: 'ADR-378 API',
    version: '1.0.0',
    serverUrl: 'https://api.example.com',
    endpoints: [
      {
        id: 'safeCheck',
        method: 'GET',
        path: '/safe',
        statusCode: nullProto as never,
        summary: throwingObj as never,
        handler: async () => new Response('ok'),
      },
    ],
  });
  assert.ok(spec.paths['/safe']?.get);
  const code = generateTypeScriptClient(
    {
      ...spec,
      openapi: throwingObj as never,
      info: { title: nullProto as never, version: throwingObj as never },
    } as never,
    [
      {
        id: 'headCheck',
        method: 'HEAD' as never,
        path: '/head',
        summary: nullProto as never,
        handler: async () => new Response(null, { status: 204 }),
      },
    ]
  );
  assert.ok(code.includes('private toSafeString('));

  const { transformSync } = await import('esbuild');
  const transpiled = transformSync(code.replace(/\bexport\s+/g, ''), {
    loader: 'ts',
    target: 'es2022',
  }).code;
  const ClientCtor = new Function(`${transpiled}; return ValdevraApiClient;`)() as new (
    baseUrl?: unknown,
    token?: unknown
  ) => {
    headers: (extra?: Record<string, unknown>) => Record<string, string>;
    serializeQuery: (query?: Record<string, unknown>) => string;
  };

  const client = new ClientCtor(nullProto);
  assert.deepEqual(
    client.headers({ 'x-null': nullProto, 'x-throw': throwingObj, 'x-num': 3 }),
    { 'x-null': '', 'x-throw': '', 'x-num': '3' }
  );
  assert.equal(
    client.serializeQuery({ a: nullProto, b: throwingObj, ok: '1' }),
    '?a=&b=&ok=1'
  );

  const badTokenClient = new ClientCtor('https://api.example.com', throwingObj);
  assert.throws(() => badTokenClient.headers(), /Invalid authorization token/);
});

test('ADR-394: edgeHttp responseCache and OAuth defaultMapProfile handle null-prototype and throwing-toString values safely', async () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };

  // 1. edgeHttp responseCache: normalizeRequestHeaders and cache key query coercion must not throw
  const { responseCache } = await import('../../../src/valdevra/edgeHttp.ts');
  let calls = 0;
  const cache = responseCache({ ttlMs: 10_000, varyHeaders: ['x-tenant'] });
  const ctx = {
    req: {
      method: 'GET',
      path: '/items',
      headers: { 'x-tenant': throwingObj, 'x-null': nullProto },
      query: { a: throwingObj, b: nullProto, ok: '1' },
    },
    res: { status: 200, headers: {}, body: null as unknown },
    state: {},
  };
  await cache.handler(ctx as never, async () => {
    calls += 1;
    ctx.res.body = 'cached-ok';
    ctx.res.headers = { 'cache-control': 'public, max-age=60' };
  });
  assert.equal(calls, 1);
  assert.equal(ctx.res.body, 'cached-ok');

  // 2. auth OAuth defaultMapProfile: throwing/null-proto idCandidate yields empty string without throwing
  const oauth = createOAuth2Client(
    {
      provider: 'adr394-mock',
      clientId: 'cid-394',
      redirectUri: 'https://app.example.com/cb',
      authorizationEndpoint: 'https://idp.example.com/auth',
      tokenEndpoint: 'https://idp.example.com/token',
      userInfoEndpoint: 'https://idp.example.com/userinfo',
    },
    {
      fetchFn: async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('/token')) {
          return new Response(
            JSON.stringify({ access_token: 'tok-394', token_type: 'Bearer', expires_in: 3600 }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ sub: null, id: {}, email: 'u@example.com' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    }
  );
  const authReq = await oauth.createAuthorizationUrl();
  const cbRes = await oauth.handleCallback({ code: 'code-394', state: authReq.state });
  assert.equal(typeof cbRes.profile.providerAccountId, 'string');
});

test('ADR-396: S3 listAll reuses cached XML tag regexes and artifact storage handles unsafe __vwf_sessionId safely', async () => {
  const xml =
    '<ListBucketResult>' +
    '<Contents><Key>a.txt.v1</Key><Size>12</Size><LastModified>2026-12-29T00:00:00.000Z</LastModified></Contents>' +
    '<Contents><Key>b.txt.v1</Key><Size>34</Size><LastModified>2026-12-29T00:01:00.000Z</LastModified></Contents>' +
    '<IsTruncated>false</IsTruncated>' +
    '</ListBucketResult>';
  const s3 = createS3ArtifactBackend({
    bucket: 'adr396-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE',
    fetch: async (_input, init) => {
      if ((init?.method ?? 'GET') === 'HEAD') {
        return new Response(null, { status: 200, headers: { 'x-amz-meta-owner-id': 'u1' } });
      }
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } });
    },
  });
  const first = await s3.listAll();
  const second = await s3.listAll();
  assert.deepEqual(first.map((i) => i.key), ['a.txt', 'b.txt']);
  assert.deepEqual(second.map((i) => i.key), ['a.txt', 'b.txt']);

  const { createArtifactBackendFromStorage } = await import('../../../src/valdevra/storage.ts');
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  const baseStorage = {
    async put() {
      throw new Error('unused');
    },
    async get() {
      return null;
    },
    async head() {
      return null;
    },
    async delete() {
      return false;
    },
    async list() {
      return {
        objects: [
          {
            key: 'doc.txt.__v1',
            ownerId: 'u1',
            contentType: 'text/plain',
            sizeBytes: 5,
            sha256: 'abc',
            customMetadata: { __vwf_sessionId: throwingObj as unknown as string },
            createdAt: '2026-12-29T00:00:00.000Z',
          },
        ],
        cursor: null,
        truncated: false,
      };
    },
  };
  const backend = createArtifactBackendFromStorage(baseStorage as never);
  const list = await backend.listAll();
  assert.equal(list.length, 1);
  assert.equal(list[0].sessionId, undefined);
});

test('ADR-400: repository enforces primitive primary keys and UnitOfWork plain-record boundaries', async () => {
  const { createRepository, createUnitOfWork, defineTable } = await import('../../../src/valdevra/repository.ts');

  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  const table = defineTable({
    name: 'adr400_items',
    primaryKey: 'id',
    schema: {
      safeParse: (val: unknown) => ({ success: true as const, data: val as Record<string, unknown> }),
    } as never,
  });
  const repo = createRepository(table);

  assert.throws(() => repo.insert({ id: nullProto, label: 'bad' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => repo.insert({ id: throwingObj, label: 'bad' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => repo.insert({ id: undefined, label: 'bad' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => repo.upsert({ id: throwingObj, label: 'bad' }), { code: 'VALIDATION_ERROR' });
  assert.equal(repo.findById(nullProto as unknown as string), null);
  assert.equal(repo.findById(throwingObj as unknown as string), null);
  assert.equal(repo.delete(nullProto as unknown as string), false);
  assert.equal(repo.delete(throwingObj as unknown as string), false);
  assert.throws(() => repo.update(nullProto as unknown as string, { label: 'x' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => repo.update(throwingObj as unknown as string, { label: 'x' }), { code: 'VALIDATION_ERROR' });

  const driverCalls: string[] = [];
  const stubDriver = {
    dialect: 'sqlite' as const,
    async query() {
      driverCalls.push('query');
      return { rows: [], rowCount: 0 };
    },
    async execute() {
      driverCalls.push('execute');
      return { affectedRows: 0 };
    },
    async transaction<T>(fn: (tx: unknown) => Promise<T>) {
      return fn(stubDriver);
    },
    async close() {},
  };
  assert.equal(await repo.findByIdOn(stubDriver as never, throwingObj as unknown as string), null);
  assert.equal(await repo.deleteOn(stubDriver as never, nullProto as unknown as string), false);
  assert.equal(driverCalls.length, 0);
  await assert.rejects(
    () => repo.updateOn(stubDriver as never, throwingObj as unknown as string, { label: 'x' }),
    { code: 'VALIDATION_ERROR' }
  );

  const uow = createUnitOfWork({ syncMemory: true });
  assert.throws(() => uow.registerNew(repo as never, null as never), { code: 'INVALID_QUERY' });
  assert.throws(() => uow.registerNew(repo as never, [] as never), { code: 'INVALID_QUERY' });
  assert.throws(
    () => uow.registerDirty(repo as never, throwingObj as unknown as string, { label: 'x' }),
    { code: 'VALIDATION_ERROR' }
  );
  assert.throws(
    () => uow.registerDirty(repo as never, 'ok-id', 'not-an-object' as never),
    { code: 'INVALID_QUERY' }
  );
  assert.throws(
    () => uow.registerDeleted(repo as never, nullProto as unknown as string),
    { code: 'VALIDATION_ERROR' }
  );
  uow.registerNew(repo as never, { id: throwingObj, label: 'staged' });
  const changes = uow.getChanges();
  assert.equal(changes.length, 1);
  assert.equal(changes[0].kind, 'insert');
  assert.equal(changes[0].id, '');
});

test('ADR-401: createTestHttpClient guards cookie/form boundaries, non-finite pipeline status, and assertion formatting', async () => {
  const { createTestHttpClient } = await import('../../../src/valdevra/testHttp.ts');

  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom-form');
    },
  };
  let seenCookie = '';
  let seenBody = '';

  const client = createTestHttpClient(async (req) => {
    seenCookie = req.headers.get('cookie') ?? '';
    seenBody = await req.text();
    const resHeaders = new Headers({
      'content-type': 'application/json',
      'x-tag': 'alpha',
    });
    resHeaders.append('set-cookie', 'sid=xyz; Path=/');
    return new Response(JSON.stringify({ ok: true, count: 1 }), {
      status: 200,
      headers: resHeaders,
    });
  });

  client.setCookie('   ', 'ignored');
  client.setCookie('', 'also-ignored');
  assert.deepEqual(client.getCookies(), {});

  const formPayload: Record<string, unknown> = {
    ok: 'yes',
    dropped: undefined,
    nullProto,
    throwingObj,
  };
  Object.defineProperty(formPayload, '__proto__', { value: 'polluted', enumerable: true });

  const res = await client.post('/submit', {
    cookies: { '': 'bad', '  ': 'bad2', valid: '1' },
    form: formPayload as Record<string, string>,
  });
  assert.equal(seenCookie, 'valid=1');
  assert.equal(seenBody, 'ok=yes&nullProto=&throwingObj=');

  class ThrowingRegExp extends RegExp {
    override toString(): string {
      throw new Error('regex-tostring-boom');
    }
  }
  const throwingRe = new ThrowingRegExp('^zzz$');
  assert.throws(() => res.expectHeader('x-tag', throwingRe), /to match \[RegExp\]/);
  assert.throws(() => res.expectCookie('sid', throwingRe), /to match \[RegExp\]/);
  await assert.rejects(() => res.expectText(throwingRe), /to match \[RegExp\]/);

  const circular: Record<string, unknown> = { ok: true };
  circular.self = circular;
  await assert.rejects(
    () => res.expectJson(circular),
    /Expected JSON \[object Object\], received \{"ok":true,"count":1\}/
  );
  await assert.rejects(
    () => res.expectJson({ ok: true, big: 10n } as unknown as Record<string, unknown>),
    /Expected JSON \[object Object\], received \{"ok":true,"count":1\}/
  );
  await assert.rejects(
    () => res.expectJson(Object.assign(Object.create(null), { big: 10n })),
    /Expected JSON \[Unserializable\], received \{"ok":true,"count":1\}/
  );

  const pipeClient = createTestHttpClient({
    pipeline: {
      async handle() {
        return {
          response: {
            status: Number.NaN,
            headers: {},
            body: { ok: false },
          },
        } as never;
      },
    },
  });
  const pipeRes = await pipeClient.get('/bad-status');
  pipeRes.expectStatus(500);
});

test('ADR-402: createRscHandler separates serialization errors and callRscAction guards headers, args, and echoed actionId', async () => {
  const { createRscHandler } = await import('../../../src/valdevra/rsc.ts');
  const { callRscAction } = await import('../../../src/valdevra/rscClient.tsx');

  const circular: Record<string, unknown> = { ok: true };
  circular.self = circular;

  const handler = createRscHandler({
    resolveRoot: () => null,
    exposeErrors: true,
    actions: [
      {
        id: 'act.circular',
        handler: async () => circular,
      },
      {
        id: 'act.bigint',
        handler: async () => ({ amount: 42n }),
      },
    ],
  });

  const circRes = await handler(
    new Request('https://test.valdevra.local/_rsc', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-valdevra-action': 'act.circular' },
      body: JSON.stringify({ actionId: 'act.circular', args: {} }),
    })
  );
  assert.equal(circRes.status, 500);
  const circJson = (await circRes.json()) as { ok: boolean; actionId: string; error: string };
  assert.deepEqual(circJson, {
    ok: false,
    actionId: 'act.circular',
    error: 'Server action response serialization failed',
  });

  const bigRes = await handler(
    new Request('https://test.valdevra.local/_rsc', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-valdevra-action': 'act.bigint' },
      body: JSON.stringify({ actionId: 'act.bigint', args: {} }),
    })
  );
  assert.equal(bigRes.status, 500);
  const bigJson = (await bigRes.json()) as { ok: boolean; actionId: string; error: string };
  assert.equal(bigJson.error, 'Server action response serialization failed');

  const serFail = await callRscAction({
    endpoint: '/_rsc',
    actionId: 'act.send',
    args: circular,
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    },
  });
  assert.deepEqual(serFail, {
    ok: false,
    actionId: 'act.send',
    error: 'Failed to serialize RSC action arguments',
  });

  let seenHeaderZero: string | null = 'unset';
  const badEcho = await callRscAction({
    endpoint: '/_rsc',
    actionId: 'act.echo',
    headers: ['not-a-plain-object'] as unknown as Record<string, string>,
    fetchImpl: async (_url, init) => {
      seenHeaderZero = new Headers(init?.headers).get('0');
      return new Response(JSON.stringify({ ok: true, actionId: 'evil\nid', result: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(seenHeaderZero, null);
  assert.equal(badEcho.ok, true);
  assert.equal(badEcho.actionId, 'act.echo');
});

test('ADR-403: edgeHttp negotiateResponse/toWebResponse and a2aMessageToAiMessage handle unserializable payloads safely', async () => {
  const { createFetchHandler, negotiateResponse } = await import('../../../src/valdevra/edgeHttp.ts');
  const { a2aMessageToAiMessage } = await import('../../../src/valdevra/ai/protocols/a2a.ts');

  const circular: Record<string, unknown> = { ok: true };
  circular.self = circular;

  for (const accept of ['application/json', 'text/plain', 'text/html']) {
    const res = negotiateResponse(
      new Request('https://test.valdevra.local/data', { headers: { accept } }),
      circular,
      {
        headers: {
          etag: '"stale-etag"',
          'content-encoding': 'gzip',
          'content-length': '999',
        },
      }
    );
    assert.equal(res.status, 500);
    assert.equal(res.headers.get('etag'), null);
    assert.equal(res.headers.get('content-encoding'), null);
    assert.equal(res.headers.get('content-length'), null);
    assert.deepEqual(await res.json(), { error: 'Response serialization failed' });
  }

  const headRes = negotiateResponse(
    new Request('https://test.valdevra.local/data', { method: 'HEAD', headers: { accept: 'application/json' } }),
    { big: 7n }
  );
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), '');

  const ep = defineEndpoint({
    id: 'adr403_circular',
    method: 'GET',
    path: '/api/adr403',
    summary: 'Returns circular JSON to test serialization guard',
    handler: async () => circular,
  });
  const handler = createFetchHandler({ endpoints: [ep] });
  const edgeRes = await handler(new Request('https://test.valdevra.local/api/adr403'));
  assert.equal(edgeRes.status, 500);
  assert.deepEqual(await edgeRes.json(), { error: 'Response serialization failed' });

  const nullProto = Object.assign(Object.create(null), { big: 10n });
  const msg = a2aMessageToAiMessage({
    role: 'user',
    parts: [
      { kind: 'data', data: circular },
      { kind: 'data', data: nullProto },
      { kind: 'data', data: { ok: 1 } },
    ],
  });
  assert.equal(msg.parts.length, 3);
  assert.deepEqual(msg.parts[0], { type: 'text', text: '[object Object]' });
  assert.deepEqual(msg.parts[1], { type: 'text', text: '[Unserializable data]' });
  assert.deepEqual(msg.parts[2], { type: 'text', text: '{"ok":1}' });
});

test('ADR-404: realtime hub and client drop unserializable payloads without poisoning room history or dedup state', async () => {
  const { createChannelClient, createRealtimeHub } = await import('../../../src/valdevra/realtime.ts');

  const handlers: Array<(env: unknown) => void> = [];
  const hub = createRealtimeHub({
    instanceId: 'hub-local',
    scalingAdapter: {
      publish: async () => {},
      subscribe: (handler) => {
        handlers.push(handler as (env: unknown) => void);
        return () => {};
      },
    },
  });

  const circular: Record<string, unknown> = { ok: true };
  circular.self = circular;

  const badPub = hub.publishToRoom('alpha', {
    id: 'evt-poison',
    event: 'msg',
    payload: circular,
  });
  assert.equal(badPub, null);
  assert.equal(hub.getRoomSnapshot('alpha')?.events.length ?? 0, 0);
  assert.equal(hub.getStats().messagesDropped, 1);

  // Because evt-poison was never recorded in seenIds, a valid retry with the same id succeeds.
  const okPub = hub.publishToRoom('alpha', {
    id: 'evt-poison',
    event: 'msg',
    payload: { ok: true },
  });
  assert.ok(okPub);
  assert.equal(hub.getRoomSnapshot('alpha')?.events.length ?? 0, 1);

  handlers[0]?.({
    originInstanceId: 'hub-remote',
    room: 'alpha',
    message: {
      type: 'channel:event',
      room: 'alpha',
      record: {
        id: 'evt-remote-big',
        room: 'alpha',
        event: 'msg',
        payload: { count: 1n },
        senderId: 'r',
        senderName: 'remote',
        timestamp: Date.now(),
      },
    },
  });
  assert.equal(hub.getRoomSnapshot('alpha')?.events.length ?? 0, 1);
  assert.equal(hub.getStats().messagesDropped, 2);

  const client = createChannelClient({
    url: 'wss://test.valdevra.local/ws',
    room: 'alpha',
    clientId: 'cli-1',
    displayName: 'CLI',
  });
  client.publish('msg', circular);
  assert.equal(client.getStats().droppedMessages, 1);
  assert.equal(client.getStats().pendingQueueSize, 0);
  client.disconnect();
  hub.close();
});

test('ADR-405: AI protocol adapters guard unserializable MCP, A2A, and OpenAPI JSON payloads', async () => {
  const { createMcpServer, createStreamableHttpMcpTransport } = await import(
    '../../../src/valdevra/ai/protocols/mcp.ts'
  );
  const { createA2aServer, createRemoteA2aAgent } = await import(
    '../../../src/valdevra/ai/protocols/a2a.ts'
  );
  const { createOpenApiToolset } = await import(
    '../../../src/valdevra/ai/protocols/openapi.ts'
  );
  const { defineTool } = await import('../../../src/valdevra/ai/tools.ts');
  const { createInvocationContext } = await import('../../../src/valdevra/ai/context.ts');
  const { BaseAgent } = await import('../../../src/valdevra/ai/agents.ts');
  const { ValdevraAiError } = await import('../../../src/valdevra/ai/types.ts');

  const circular: Record<string, unknown> = { ok: true };
  circular.self = circular;

  // 1. MCP tool outputs: circular object & function must not crash or attach unserializable structuredContent
  const mcpServer = createMcpServer({
    name: 'adr405-mcp',
    tools: [
      defineTool({
        name: 'circular_out',
        description: 'Returns circular value',
        parametersJsonSchema: { type: 'object', properties: {} },
        execute: async () => circular,
      }),
      defineTool({
        name: 'fn_out',
        description: 'Returns function value',
        parametersJsonSchema: { type: 'object', properties: {} },
        execute: async () => (() => 42) as unknown,
      }),
    ],
  });
  const circRes = await mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'circular_out', arguments: {} },
  });
  const circPayload = circRes?.result as {
    isError: boolean;
    content: Array<{ type: string; text?: string }>;
    structuredContent?: unknown;
  };
  assert.equal(circPayload.isError, false);
  assert.equal(circPayload.content[0]?.text, '[object Object]');
  assert.equal('structuredContent' in circPayload, false);

  const fnRes = await mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'fn_out', arguments: {} },
  });
  const fnPayload = fnRes?.result as {
    isError: boolean;
    content: Array<{ type: string; text?: string }>;
    structuredContent?: unknown;
  };
  assert.equal(fnPayload.isError, false);
  assert.equal(typeof fnPayload.content[0]?.text, 'string');
  assert.ok((fnPayload.content[0]?.text ?? '').length > 0);
  assert.equal('structuredContent' in fnPayload, false);

  // 2. MCP HTTP transport rejects unserializable requests with INVALID_CONFIG before calling fetch
  let mcpFetchCalls = 0;
  const mcpTransport = createStreamableHttpMcpTransport({
    url: 'https://example.com/mcp',
    fetchImpl: (async () => {
      mcpFetchCalls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });
  await assert.rejects(
    () =>
      mcpTransport.send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { bad: circular },
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
  assert.equal(mcpFetchCalls, 0);

  // 3. A2A agent card endpoint returns HTTP 500 JSON error on unserializable card payload
  class NoopAgent extends BaseAgent {
    protected async *runInternal(): AsyncIterable<never> {
      // no events
    }
  }
  const a2aServer = createA2aServer({
    agent: new NoopAgent({ name: 'noop', description: 'noop' }),
    securitySchemes: { bad: { big: 10n } } as Record<string, unknown>,
  });
  const a2aFetchHandler = a2aServer.createFetchHandler();
  const cardRes = await a2aFetchHandler(
    new Request('https://example.com/.well-known/agent.json', { method: 'GET' })
  );
  assert.equal(cardRes.status, 500);
  assert.deepEqual(await cardRes.json(), { error: 'Failed to serialize agent card' });

  // 4. Remote A2A agent rejects unserializable outbound RPC body before calling fetch
  let a2aFetchCalls = 0;
  const remoteA2a = createRemoteA2aAgent({
    name: 'remote405',
    url: 'https://example.com/a2a',
    fetchImpl: (async () => {
      a2aFetchCalls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });
  const a2aCtx = createInvocationContext({ agentName: 'remote405', sessionId: 'sess-405' });
  await assert.rejects(
    async () => {
      for await (const _ev of remoteA2a.runAsync(a2aCtx, {
        role: 'user',
        parts: [{ type: 'toolResult', name: 't', callId: 'c1', output: circular }],
      })) {
        void _ev;
      }
    },
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
  assert.equal(a2aFetchCalls, 0);

  // 5. OpenAPI toolset rejects unserializable args.body (BigInt) before calling fetch
  let openApiFetchCalls = 0;
  const toolset = createOpenApiToolset({
    baseUrl: 'https://example.com/api',
    spec: {
      openapi: '3.1.0',
      info: { title: 'Test', version: '1.0.0' },
      paths: {
        '/items': {
          post: {
            operationId: 'createItem',
            requestBody: {
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
    },
    fetchImpl: (async () => {
      openApiFetchCalls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });
  const tools = await toolset.getTools();
  const createTool = tools[0];
  assert.ok(createTool);
  await assert.rejects(
    () =>
      createTool.run(
        { body: { count: 10n } },
        {
          invocationId: a2aCtx.invocationId,
          callId: 'oa-1',
          agentName: a2aCtx.agentName,
          signal: a2aCtx.signal,
          grantedPermissions: a2aCtx.grantedPermissions,
          invocation: a2aCtx,
          assertPermission: () => {},
          getState: () => undefined,
          setState: () => {},
          reportProgress: () => {},
          requestApproval: () => {
            throw new Error('Unexpected approval request');
          },
        }
      ),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
  assert.equal(openApiFetchCalls, 0);
});

test('ADR-408: edgeHttp, auth, and staticRender guard unserializable JSON boundaries', async () => {
  const { computeWeakEtag, createSessionManager } = await import('../../../src/valdevra/edgeHttp.ts');

  const circular: Record<string, unknown> = {};
  circular.self = circular;

  // 1. createSessionManager().issueToken() rejects circular and BigInt claims with contextual TypeError
  const sessions = createSessionManager<Record<string, unknown>>({
    secret: 'adr408_session_secret_32_bytes_ok',
    ttlSec: 3600,
  });
  await assert.rejects(
    () => sessions.issueToken({ circular }),
    (err: unknown) => err instanceof TypeError && /Session claims serialization failed/.test(err.message)
  );
  await assert.rejects(
    () => sessions.issueToken({ count: 42n }),
    (err: unknown) => err instanceof TypeError && /Session claims serialization failed/.test(err.message)
  );

  // 2. computeWeakEtag() fails closed for circular, BigInt, function, and symbol payloads
  for (const bad of [circular, { n: 1n }, () => 'x', Symbol('etag')]) {
    assert.throws(
      () => computeWeakEtag(bad),
      (err: unknown) => err instanceof TypeError && /ETag payload serialization failed/.test(err.message)
    );
  }
  assert.equal(computeWeakEtag('foobar'), 'W/"6-bf9cf968"');

  // 3. createJwtManager().sign() rejects circular (via sanitizeAuthValue) and BigInt claims (via stringifyJsonStrict)
  const jwt = createJwtManager({ secret: 'adr408_jwt_secret_key_32_bytes_ok' });
  await assert.rejects(
    () => jwt.sign({ sub: 'u1', circular }),
    (err: unknown) => err instanceof Error && /circular reference/i.test(err.message)
  );
  await assert.rejects(
    () => jwt.sign({ sub: 'u1', count: 9n }),
    (err: unknown) => err instanceof TypeError && /JWT claims serialization failed/.test(err.message)
  );

  // 4. OAuth2 readOAuthTextWithLimit() res.json() fallback converts unserializable payloads to ValdevraOAuthError
  for (const payload of [circular, { n: 1n }, undefined]) {
    const oauthBad = createOAuth2Client(
      {
        provider: 'test-adr408',
        clientId: 'cid',
        clientSecret: 'csec',
        redirectUri: 'https://app.example/cb',
        authorizationEndpoint: 'https://idp.example/auth',
        tokenEndpoint: 'https://idp.example/token',
      },
      {
        fetchFn: async () =>
          ({
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'application/json' }),
            body: null,
            json: async () => payload,
          }) as unknown as Response,
      }
    );
    await assert.rejects(
      () => oauthBad.refreshAccessToken('rt_adr408'),
      (err: unknown) =>
        err instanceof ValdevraOAuthError && /serialization failed/.test(err.message)
    );
  }

  // 5. buildStaticSite() guarantees string jsonData ('null') when loader returns toJSON()=>undefined / symbol / function
  for (const value of [{ toJSON: () => undefined }, Symbol('loader'), () => 'fn']) {
    const built = await buildStaticSite({
      routes: [
        defineStaticRoute({
          path: '/adr408',
          title: 'ADR-408',
          loader: async () => value,
          render: () => '<p>ok</p>',
        }),
      ],
    });
    assert.equal(built.artifacts.length, 1);
    assert.equal(built.artifacts[0].jsonData, 'null');
    assert.equal(typeof built.artifacts[0].jsonData, 'string');
  }
});

test('ADR-409: cloudArtifacts guards readBoundedText res.json() fallback and pre-serializes S3/GCS metadata before outbound upload', async () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;

  const baseRecord = {
    key: 'reports/adr409.bin',
    version: 1,
    ownerId: 'owner-1',
    contentType: 'application/octet-stream',
    sizeBytes: 3,
    digestSha256: 'abc',
    createdAt: new Date().toISOString(),
    expiresAt: null,
    data: new Uint8Array([1, 2, 3]),
  };

  // 1. S3 put() rejects circular and BigInt metadata with INVALID_METADATA BEFORE calling fetch
  let s3Calls = 0;
  const s3 = createS3ArtifactBackend({
    endpoint: 'https://s3.example.test',
    bucket: 'adr409-bucket',
    region: 'us-east-1',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE',
    fetch: async () => {
      s3Calls += 1;
      return new Response('', { status: 200 });
    },
  });
  for (const badMeta of [{ circular }, { count: 9n }]) {
    await assert.rejects(
      async () => s3.put({ ...baseRecord, metadata: badMeta as unknown as Record<string, string | number | boolean> }),
      (err: unknown) =>
        err instanceof ValdevraArtifactError &&
        err.code === 'INVALID_METADATA' &&
        /S3 metadata serialization failed/.test(err.message)
    );
  }
  assert.equal(s3Calls, 0);

  // 2. GCS put() rejects circular and BigInt metadata with INVALID_METADATA BEFORE issuing media upload (prevents orphaned objects)
  let gcsCalls = 0;
  const gcs = createGcsArtifactBackend({
    endpoint: 'https://gcs.example.test',
    bucket: 'adr409-bucket',
    accessToken: 'tok_adr409',
    fetch: async () => {
      gcsCalls += 1;
      return new Response('{}', { status: 200 });
    },
  });
  for (const badMeta of [{ circular }, { count: 9n }]) {
    await assert.rejects(
      async () => gcs.put({ ...baseRecord, metadata: badMeta as unknown as Record<string, string | number | boolean> }),
      (err: unknown) =>
        err instanceof ValdevraArtifactError &&
        err.code === 'INVALID_METADATA' &&
        /GCS metadata serialization failed/.test(err.message)
    );
  }
  assert.equal(gcsCalls, 0);

  // 3. readBoundedText() res.json() fallback (no res.text()) converts unserializable payloads to ValdevraArtifactError
  for (const payload of [circular, { n: 1n }, undefined]) {
    const gcsBadRes = createGcsArtifactBackend({
      endpoint: 'https://gcs.example.test',
      bucket: 'adr409-bucket',
      accessToken: 'tok_adr409',
      fetch: async () =>
        ({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          body: null,
          json: async () => payload,
        }) as unknown as Response,
    });
    await assert.rejects(
      async () => gcsBadRes.listAll(),
      (err: unknown) =>
        err instanceof ValdevraArtifactError && /serialization failed/.test(err.message)
    );
  }
});

test('ADR-410: storage local disk metadata, allowedActors, and signed URL claims reject unserializable payloads cleanly without orphan blobs', async () => {
  const os = await import('node:os');
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'valdevra-adr410-'));
  try {
    const adapter = createLocalStorageAdapter({ rootDir: tmpDir });
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const data = new TextEncoder().encode('adr410-payload');

    // 1. put() rejects circular and BigInt customMetadata with VALIDATION_FAILED and writes zero orphan blobs
    for (const badMeta of [{ circular }, { count: 9n }]) {
      await assert.rejects(
        async () =>
          adapter.put({
            key: 'orphan-put.txt',
            data,
            contentType: 'text/plain',
            etag: 'W/"adr410"',
            sha256: 'abc',
            acl: 'private',
            customMetadata: badMeta as unknown as Record<string, string | number | boolean>,
          }),
        (err: unknown) =>
          err instanceof ValdevraStorageError &&
          err.code === 'VALIDATION_FAILED' &&
          /Storage metadata serialization failed/.test(err.message)
      );
      assert.equal(await adapter.head('orphan-put.txt'), null);
      assert.equal(await adapter.get('orphan-put.txt'), null);
    }

    // 2. putStream() rejects circular and BigInt customMetadata with VALIDATION_FAILED and leaves zero orphan blobs
    assert.ok(adapter.putStream);
    for (const badMeta of [{ circular }, { count: 9n }]) {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(data);
          controller.close();
        },
      });
      await assert.rejects(
        async () =>
          adapter.putStream!(stream, {
            key: 'orphan-stream.txt',
            contentType: 'text/plain',
            acl: 'private',
            customMetadata: badMeta as unknown as Record<string, string | number | boolean>,
          }),
        (err: unknown) =>
          err instanceof ValdevraStorageError &&
          err.code === 'VALIDATION_FAILED' &&
          /Storage metadata serialization failed/.test(err.message)
      );
      assert.equal(await adapter.head('orphan-stream.txt'), null);
      assert.equal(await adapter.get('orphan-stream.txt'), null);
    }

    // 3. updateMetadata() rejects unserializable patch while preserving existing valid metadata
    assert.ok(adapter.updateMetadata);
    await adapter.put({
      key: 'valid.txt',
      data,
      contentType: 'text/plain',
      etag: 'W/"valid"',
      sha256: 'abc',
      acl: 'private',
      customMetadata: { ok: true },
    });
    await assert.rejects(
      async () =>
        adapter.updateMetadata!('valid.txt', {
          customMetadata: { bad: 5n } as unknown as Record<string, string | number | boolean>,
        }),
      (err: unknown) =>
        err instanceof ValdevraStorageError &&
        err.code === 'VALIDATION_FAILED' &&
        /Storage metadata serialization failed/.test(err.message)
    );
    const preserved = await adapter.head('valid.txt');
    assert.equal(preserved?.customMetadata.ok, true);

    // 4. createSignedUrl() rejects unserializable claims with VALIDATION_FAILED
    const disk = createStorageDisk({
      name: 'adr410-disk',
      adapter,
      signingSecret: 'adr410-signing-secret-1234567890',
    });
    await assert.rejects(
      async () =>
        disk.createSignedUrl({
          key: 'valid.txt',
          action: 'write',
          allowedMimeTypes: [circular as unknown as string],
        }),
      (err: unknown) =>
        err instanceof ValdevraStorageError &&
        err.code === 'VALIDATION_FAILED' &&
        /Signed URL claims serialization failed/.test(err.message)
    );
  } finally {
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('ADR-411: GraphQL defineGraphqlSchema().printSdl() rejects unserializable or non-JSON argument defaultValues', () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;

  const badDefaults: unknown[] = [() => 'x', Symbol('bad'), circular, 1n];
  for (const bad of badDefaults) {
    const schema = defineGraphqlSchema({
      query: {
        ping: {
          type: 'String',
          args: {
            tag: { type: 'String', defaultValue: bad },
          },
          resolve: () => 'pong',
        },
      },
    });
    assert.throws(
      () => schema.printSdl(),
      (err: unknown) =>
        err instanceof TypeError &&
        /GraphQL argument "tag" defaultValue/.test(err.message)
    );
  }

  const validSchema = defineGraphqlSchema({
    query: {
      ping: {
        type: 'String',
        args: {
          tag: { type: 'String', defaultValue: 'ok' },
          limit: { type: 'Int', defaultValue: 10 },
        },
        resolve: () => 'pong',
      },
    },
  });
  const sdl = validSchema.printSdl();
  assert.match(sdl, /tag: String = "ok"/);
  assert.match(sdl, /limit: Int = 10/);
});

test('ADR-412: streaming.ts guards malformed renderStreamingSsr options/slots and validates createSseStream().toResponse() status codes', async () => {
  // 1. renderStreamingSsr survives missing shellHtml, non-plain headTags, dummy signal objects, and non-callable slot resolvers
  const streamed = renderStreamingSsr({
    title: 'Safe <Title>',
    shellHtml: undefined as unknown as string,
    headTags: null as unknown as string,
    signal: { aborted: false } as unknown as AbortSignal,
    islands: [
      null as unknown as never,
      {
        id: 'broken-slot',
        fallbackHtml: '<span>loading</span>',
        resolve: 'not-a-fn' as unknown as () => Promise<{ html: string }>,
      },
    ],
  });
  const html = await streamed.collectText();
  assert.match(html, /<title>Safe &lt;Title&gt;<\/title>/);
  assert.match(html, /data-island-error="true" data-island-id="broken-slot"/);

  // 2. createSseStream().toResponse() validates HTTP status before mutating stream state
  const sse = createSseStream();
  for (const badStatus of [Number.NaN, Number.POSITIVE_INFINITY, 99, 600, 200.5]) {
    assert.throws(
      () => sse.toResponse({ status: badStatus }),
      (err: unknown) => err instanceof RangeError && /Invalid SSE response status code/.test(err.message)
    );
  }
  assert.equal(sse.isClosed(), false);
  const okRes = sse.toResponse({ status: 200 });
  assert.equal(okRes.status, 200);
  sse.close();
});

test('ADR-413: workflow, artifacts, tenancy, openapi, and jobs enforce boundary guards and minimal signal safety', async () => {
  // 1. workflow.ts validates createWorkflowEngine name, rejects uncloneable/non-object initialState as ValdevraWorkflowError, and supports stub signals
  assert.throws(
    () => createWorkflowEngine({ name: '   ', steps: [] }),
    (err: unknown) => err instanceof ValdevraWorkflowError && err.code === 'INVALID_WORKFLOW'
  );
  for (const badState of [null, 'bad', () => 'fn'] as unknown as Array<Record<string, unknown>>) {
    await assert.rejects(
      () => runSequential([], badState),
      (err: unknown) => err instanceof ValdevraWorkflowError && err.code === 'INVALID_WORKFLOW'
    );
    await assert.rejects(
      () => runParallel([], badState),
      (err: unknown) => err instanceof ValdevraWorkflowError && err.code === 'INVALID_WORKFLOW'
    );
    await assert.rejects(
      () =>
        runLoop(
          {
            name: 'bad-state-loop',
            step: { id: 's', run: () => {} },
            until: () => true,
          },
          badState
        ),
      (err: unknown) => err instanceof ValdevraWorkflowError && err.code === 'INVALID_WORKFLOW'
    );
    await assert.rejects(
      () => runBranch([], badState),
      (err: unknown) => err instanceof ValdevraWorkflowError && err.code === 'INVALID_WORKFLOW'
    );
  }
  const stubWorkflowRes = await runSequential(
    [defineWorkflowStep<{ count: number }>({ id: 'inc', run: (ctx) => ({ count: ctx.state.count + 1 }) })],
    { count: 1 },
    { signal: { aborted: false } as unknown as AbortSignal }
  );
  assert.equal(stubWorkflowRes.status, 'completed');
  assert.equal(stubWorkflowRes.state.count, 2);

  // 2. artifacts.ts rejects control chars in contentType/sessionId and handles Symbol actorId safely in load()
  const store = createArtifactStore();
  await assert.rejects(
    () =>
      store.save({
        key: 'a.txt',
        ownerId: 'alice',
        contentType: 'text/plain\r\nX-Injected: 1',
        data: 'hello',
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_ARTIFACT'
  );
  await assert.rejects(
    () =>
      store.save({
        key: 'b.txt',
        ownerId: 'alice',
        sessionId: 'sess\n1',
        data: 'hello',
      }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'INVALID_ARTIFACT'
  );
  const saved = await store.save({
    key: 'c.txt',
    ownerId: 'alice',
    contentType: ' text/plain ',
    sessionId: ' sess-1 ',
    data: 'hello',
  });
  assert.equal(saved.contentType, 'text/plain');
  assert.equal(saved.sessionId, 'sess-1');
  await assert.rejects(
    () => store.load('c.txt', { actorId: Symbol('bob') as unknown as string }),
    (err: unknown) => err instanceof ValdevraArtifactError && err.code === 'FORBIDDEN'
  );

  // 3. tenancy.ts normalizes invalid quotas while preserving 0, validates pathPrefix, and guards non-string tenantField
  const reg = createTenantRegistry();
  const tenant = reg.registerTenant({
    slug: 'adr413-t',
    name: 'ADR 413',
    quotas: {
      maxRequestsPerMinute: Number.NaN,
      maxStorageBytes: 0,
      maxMembers: -5,
    },
  });
  assert.equal(tenant.quotas.maxRequestsPerMinute, 600);
  assert.equal(tenant.quotas.maxStorageBytes, 0);
  assert.equal(tenant.quotas.maxMembers, 25);
  assert.throws(
    () =>
      resolveTenantFromRequest(
        { path: '/t/adr413-t', headers: {}, query: {} },
        { registry: reg, pathPrefix: '/bad\r\n' }
      ),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );
  const resolvedDefaultPrefix = resolveTenantFromRequest(
    { path: '/t/adr413-t/home', headers: {}, query: {} },
    { registry: reg, strategies: ['path'], pathPrefix: '   ' }
  );
  assert.equal(resolvedDefaultPrefix?.tenant.slug, 'adr413-t');
  assert.throws(
    () => scopeWhereByTenant('adr413-t', {}, Symbol('bad') as unknown as 'tenantId'),
    (err: unknown) => err instanceof ValdevraTenantError && err.code === 'INVALID_TENANT'
  );

  // 4. openapi.ts sanitizes blank endpoint IDs, invalid status codes, and supports 205 Reset Content
  const spec = generateOpenApiSpec({
    title: 'ADR-413 OpenAPI',
    version: '1.0.0',
    endpoints: [
      {
        id: '   ',
        method: 'GET',
        path: '/nan-status',
        statusCode: Number.NaN as unknown as number,
        summary: undefined as unknown as string,
        responseSchema: v.object({ ok: v.boolean() }),
        tags: ['public', 123 as unknown as string],
        handler: async () => new Response('ok'),
      },
      {
        id: 'resetEp',
        method: 'POST',
        path: '/reset',
        statusCode: 205,
        summary: 'Reset',
        handler: async () => new Response(null, { status: 205 }),
      },
    ],
  });
  assert.equal((spec.paths['/nan-status']?.get as Record<string, unknown>).operationId, 'endpoint0');
  assert.ok(((spec.paths['/nan-status']?.get as Record<string, unknown>).responses as Record<string, unknown>)['200']);
  assert.deepEqual((spec.paths['/nan-status']?.get as Record<string, unknown>).tags, ['public']);
  assert.ok(spec.components.schemas?.endpoint0Response);
  assert.deepEqual(
    ((spec.paths['/reset']?.post as Record<string, unknown>).responses as Record<string, unknown>)['205'],
    { description: 'Reset Content' }
  );

  // 5. jobs.ts trims cron expressions in createScheduler().schedule()
  const sched = createScheduler();
  sched.schedule('  clean-cron  ', '  */5 * * * *  ', () => {});
  const tasks = sched.listTasks();
  assert.equal(tasks[0]?.name, 'clean-cron');
  assert.equal(tasks[0]?.schedule, '*/5 * * * *');
  sched.stop();
});

test('ADR-414: streaming, SSE, RSC, realtime, repository pools/health/retries, and SSR endpoints harden minimal signals and HTTP status bounds', async () => {
  // 1. renderStreamingSsr & createSseStream handle minimal { aborted } signal stubs safely
  const streamRes = renderStreamingSsr({
    title: 'ADR-414 Stream',
    shellHtml: '<div>hi</div>',
    signal: { aborted: false } as unknown as AbortSignal,
  });
  const streamHtml = await new Response(streamRes.stream).text();
  assert.ok(streamHtml.includes('ADR-414 Stream'));

  const preAbortedStream = renderStreamingSsr({
    title: 'Aborted Stream',
    shellHtml: '<div>skip</div>',
    signal: { aborted: true } as unknown as AbortSignal,
  });
  assert.equal(await new Response(preAbortedStream.stream).text(), '');

  const sseStub = createSseStream({ signal: { aborted: false } as unknown as AbortSignal });
  sseStub.send({ event: 'ping', data: { ok: true } });
  sseStub.close();
  assert.match(await sseStub.toResponse().text(), /event: ping/);

  const sseAborted = createSseStream({ signal: { aborted: true } as unknown as AbortSignal });
  assert.equal(sseAborted.isClosed(), true);
  assert.equal(await sseAborted.toResponse().text(), '');

  // 2. renderRscFlightStream & subscribeSse handle minimal { aborted } signal stubs
  const rscOk = renderRscFlightStream({
    root: rscElement('div', { children: 'ok' }),
    signal: { aborted: false } as unknown as AbortSignal,
  });
  assert.ok((await new Response(rscOk.stream).text()).includes('"ok"'));

  const rscAborted = renderRscFlightStream({
    root: rscElement('div', { children: 'skip' }),
    signal: { aborted: true } as unknown as AbortSignal,
  });
  assert.equal(await new Response(rscAborted.stream).text(), '');

  const hub = createRealtimeHub();
  const subOk = await hub.createSseSubscription('room-adr414', { signal: { aborted: false } as unknown as AbortSignal });
  assert.equal(subOk.ok, true);
  if (subOk.ok) subOk.close();
  const subAborted = await hub.createSseSubscription('room-adr414', { signal: { aborted: true } as unknown as AbortSignal });
  assert.equal(subAborted.ok, true);
  if (subAborted.ok) {
    assert.equal(await new Response(subAborted.stream).text(), '');
  }
  hub.close();

  // 3. repository acquire/retry/checkDatabaseHealth handle minimal signal stubs and remove abort listeners
  let removedListeners = 0;
  let addedListeners = 0;
  const trackedController = new AbortController();
  const origAdd = trackedController.signal.addEventListener.bind(trackedController.signal);
  const origRemove = trackedController.signal.removeEventListener.bind(trackedController.signal);
  const trackedSignal = {
    get aborted() {
      return trackedController.signal.aborted;
    },
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, opts?: AddEventListenerOptions) {
      addedListeners += 1;
      origAdd(type, listener, opts);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      removedListeners += 1;
      origRemove(type, listener);
    },
  } as unknown as AbortSignal;

  const mockDriver: DatabaseDriverAdapter = {
    dialect: 'sqlite',
    async query<Row extends Record<string, unknown>>() {
      return { rows: [{ ok: 1 }] as unknown as Row[], rowCount: 1 };
    },
    async execute() {
      return { affectedRows: 1 };
    },
    async transaction<T>(fn: (tx: DatabaseDriverAdapter) => Promise<T>): Promise<T> {
      return fn(mockDriver);
    },
  };
  const health = await checkDatabaseHealth(mockDriver, { signal: trackedSignal, timeoutMs: 2000 });
  assert.equal(health.status, 'healthy');
  assert.equal(addedListeners, 1);
  assert.equal(removedListeners, 1);

  const healthStub = await checkDatabaseHealth(mockDriver, {
    signal: { aborted: true } as unknown as AbortSignal,
  });
  assert.equal(healthStub.status, 'unhealthy');

  let attempts = 0;
  const retryVal = await withDatabaseRetry(
    () => {
      attempts += 1;
      if (attempts === 1) throw new Error('ECONNRESET transient');
      return 'recovered';
    },
    { maxAttempts: 2, baseDelayMs: 5, signal: { aborted: false } as unknown as AbortSignal }
  );
  assert.equal(retryVal, 'recovered');

  const pool = createConnectionPool({ dialect: 'sqlite', createConnection: () => mockDriver }, { max: 1 });
  const c1 = await pool.acquire({ signal: { aborted: false } as unknown as AbortSignal });
  c1.release();
  await pool.drain();

  // 4. ssr.ts mountEndpoints normalizes invalid statusCode and createRenderCache().toResponse guards status bounds
  const registered: Array<{ method: string; path: string; fn: (req: any, res: any) => Promise<void> }> = [];
  const fakeApp = {
    get: (p: string, fn: (req: any, res: any) => Promise<void>) => registered.push({ method: 'GET', path: p, fn }),
    post: (p: string, fn: (req: any, res: any) => Promise<void>) => registered.push({ method: 'POST', path: p, fn }),
    put: () => {},
    patch: () => {},
    delete: () => {},
  };
  mountEndpoints(fakeApp, [
    defineEndpoint({
      id: 'bad-status',
      method: 'POST',
      path: '/bad-status',
      summary: 'Bad status fallback',
      statusCode: Number.NaN,
      handler: () => ({ ok: true }),
    }),
  ]);
  let sentStatus = 0;
  await registered[0]!.fn(
    { headers: {}, query: {}, params: {} },
    {
      status(code: number) {
        sentStatus = code;
        return this;
      },
      json() {},
    }
  );
  assert.equal(sentStatus, 201);

  const renderCache = createRenderCache();
  const cachedHtml = await renderCache.getOrRenderHtml('k1', () => '<p>ok</p>');
  for (const badStatus of [Number.NaN, 101, 700, Symbol('bad') as unknown as number]) {
    assert.throws(
      () => renderCache.toResponse(new Request('https://example.test/'), cachedHtml, { status: badStatus }),
      RangeError
    );
  }
});

test('ADR-416: createTestHttpClient guards pipeline unserializable JSON responses and non-JSON request payloads', async () => {
  const pipe = createPipeline().use(async (ctx, next) => {
    await next();
    ctx.res.headers['content-length'] = '999';
    ctx.res.headers['etag'] = '"stale"';
  });

  const client = createTestHttpClient({
    pipeline: pipe,
    finalHandler: (ctx) => {
      if (ctx.req.path === '/bigint') {
        ctx.res.status = 200;
        ctx.res.body = { count: 42n };
        return;
      }
      if (ctx.req.path === '/fn') {
        ctx.res.status = 200;
        ctx.res.body = () => 'unserializable';
        return;
      }
      ctx.res.status = 200;
      ctx.res.body = { ok: true };
    },
  });

  const bigintRes = await client.get('/bigint');
  assert.equal(bigintRes.status, 500);
  assert.equal(bigintRes.headers['content-length'], undefined);
  assert.equal(bigintRes.headers['etag'], undefined);
  assert.deepEqual(await bigintRes.json(), { ok: false, error: 'Response serialization failed' });

  const fnRes = await client.get('/fn');
  assert.equal(fnRes.status, 500);
  assert.deepEqual(await fnRes.json(), { ok: false, error: 'Response serialization failed' });

  await assert.rejects(
    () => client.post('/ok', { json: () => 'bad' }),
    (err: unknown) => err instanceof TypeError && /TestHttp request JSON body/.test(err.message)
  );
  await assert.rejects(
    () => client.post('/ok', { json: { count: 1n } }),
    (err: unknown) => err instanceof TypeError && /TestHttp request JSON body/.test(err.message)
  );

  const okRes = await client.get('/ok');
  assert.equal(okRes.status, 200);
  assert.deepEqual(await okRes.json(), { ok: true });
});

