import test from 'node:test';
import assert from 'node:assert/strict';
import { v } from '../../../src/valdevra/validator.ts';
import {
  authenticateJwtOrApiKey,
  createApiKeyStore,
  createFetchHandler,
  createJwtManager,
  createPipeline,
  createRepository,
  defineEndpoint,
  definePolicy,
  defineTable,
  generateResourceScaffold,
  renderStreamingSsr,
  requirePermission,
} from './index.ts';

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
  const tok = await jwt.sign({ sub: 'u1', roles: ['admin'] });
  const policy = definePolicy([{ id: 'allow-admin', role: 'admin', action: 'read', resource: 'logs' }]);
  const pipe = createPipeline()
    .use(authenticateJwtOrApiKey({ jwt, apiKeys }))
    .use(requirePermission(policy, 'read', 'logs'));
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
