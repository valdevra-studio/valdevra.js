import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expectedRelease = JSON.parse(
  await fs.readFile(path.join(rootDir, 'packages', 'valdevra', 'package.json'), 'utf8')
).version;
await Promise.all([
  fs.access(path.join(rootDir, '.server.mjs')),
  fs.access(path.join(rootDir, 'dist', 'index.html')),
]);

const reservation = net.createServer();
await new Promise((resolve, reject) => {
  reservation.once('error', reject);
  reservation.listen(0, '127.0.0.1', resolve);
});
const port = reservation.address().port;
await new Promise((resolve, reject) => {
  reservation.close((error) => (error ? reject(error) : resolve()));
});

const child = spawn(process.execPath, [path.join(rootDir, 'scripts', 'start-server.mjs')], {
  cwd: rootDir,
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    NODE_ENV: 'development',
    PORT: String(port),
  },
  stdio: 'ignore',
});
const childExit = new Promise((resolve) => {
  child.once('exit', (code, signal) => resolve({ code, signal }));
});

try {
  let response;
  let lastError;
  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Production server exited before becoming ready (code ${child.exitCode}).`);
    }

    try {
      response = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(1_500),
      });
      break;
    } catch (error) {
      lastError = error;
      await delay(250);
    }
  }

  if (!response) {
    throw new Error(`Production server did not become ready: ${lastError?.message ?? 'timeout'}`);
  }
  if (response.status !== 200) {
    throw new Error(`Production server returned HTTP ${response.status} for /.`);
  }
  if (!response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('Production server root response was not HTML.');
  }
  if (response.headers.get('x-powered-by')?.includes('Express')) {
    throw new Error('Production server leaked default X-Powered-By: Express header.');
  }
  if (response.headers.get('x-content-type-options') !== 'nosniff') {
    throw new Error('Production HTML missing x-content-type-options: nosniff header.');
  }
  if (response.headers.get('x-frame-options') !== 'SAMEORIGIN') {
    throw new Error('Production HTML missing x-frame-options: SAMEORIGIN header.');
  }
  if (!response.headers.get('cache-control')?.includes('no-cache')) {
    throw new Error(`Production HTML missing no-cache policy (got "${response.headers.get('cache-control')}").`);
  }

  const html = await response.text();
  if (!html.toLowerCase().includes('<!doctype html')) {
    throw new Error('Production server root response did not contain the built HTML document.');
  }
  if (html.includes('/@vite/client')) {
    throw new Error('Production server served Vite development middleware instead of built assets.');
  }

  const scriptAsset = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/i)?.[1];
  if (!scriptAsset) {
    throw new Error('Production HTML did not reference a built JavaScript asset.');
  }
  const assetResponse = await fetch(new URL(scriptAsset, `http://127.0.0.1:${port}`), {
    signal: AbortSignal.timeout(1_500),
  });
  if (assetResponse.status !== 200) {
    throw new Error(`Production server returned HTTP ${assetResponse.status} for ${scriptAsset}.`);
  }
  if (assetResponse.headers.get('x-content-type-options') !== 'nosniff') {
    throw new Error('Production JS asset missing x-content-type-options: nosniff header.');
  }
  if (!assetResponse.headers.get('cache-control')?.includes('immutable')) {
    throw new Error(`Production JS asset missing immutable cache-control policy (got "${assetResponse.headers.get('cache-control')}").`);
  }
  const assetBytes = (await assetResponse.arrayBuffer()).byteLength;
  if (assetBytes === 0) {
    throw new Error(`Production server returned an empty asset for ${scriptAsset}.`);
  }
  if (assetBytes > 500_000) {
    throw new Error(
      `Production entry JS asset ${scriptAsset} exceeded 500,000 B eager-split budget (${assetBytes} B).`
    );
  }

  const concurrentResponses = await Promise.all(
    Array.from({ length: 16 }, async () => {
      const asset = await fetch(new URL(scriptAsset, `http://127.0.0.1:${port}`), {
        signal: AbortSignal.timeout(3_000),
      });
      return { status: asset.status, bytes: (await asset.arrayBuffer()).byteLength };
    })
  );
  const failedResponse = concurrentResponses.find(
    (asset) => asset.status !== 200 || asset.bytes === 0
  );
  if (failedResponse) {
    throw new Error(`Concurrent production asset request returned HTTP ${failedResponse.status}.`);
  }

  const healthRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/health`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (healthRes.status !== 200 || !healthRes.headers.get('content-type')?.includes('application/json')) {
    throw new Error(`Unexpected /api/valdevra/health status (${healthRes.status}) or content-type.`);
  }
  const healthJson = await healthRes.json();
  if (healthJson?.ok !== true || healthJson?.status !== 'healthy') {
    throw new Error(`Production server reported unhealthy status: ${JSON.stringify(healthJson)}`);
  }

  for (const livePath of ['/livez', '/api/valdevra/live']) {
    const liveRes = await fetch(`http://127.0.0.1:${port}${livePath}`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (
      liveRes.status !== 200 ||
      !liveRes.headers.get('cache-control')?.includes('no-store') ||
      !liveRes.headers.get('content-type')?.includes('application/json')
    ) {
      throw new Error(`Unexpected ${livePath} response (${liveRes.status}).`);
    }
    const liveJson = await liveRes.json();
    if (liveJson?.ok !== true || liveJson?.status !== 'alive') {
      throw new Error(`Unexpected ${livePath} payload: ${JSON.stringify(liveJson)}`);
    }
  }

  for (const readyPath of ['/readyz', '/api/valdevra/ready', '/api/health']) {
    const readyRes = await fetch(`http://127.0.0.1:${port}${readyPath}`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (
      readyRes.status !== 200 ||
      !readyRes.headers.get('cache-control')?.includes('no-store') ||
      !readyRes.headers.get('content-type')?.includes('application/json')
    ) {
      throw new Error(`Unexpected ${readyPath} response (${readyRes.status}).`);
    }
    const readyJson = await readyRes.json();
    if (readyJson?.ok !== true || readyJson?.shuttingDown !== false) {
      throw new Error(`Unexpected ${readyPath} payload: ${JSON.stringify(readyJson)}`);
    }
  }

  const runtimeRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/runtime`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (runtimeRes.status !== 200 || !runtimeRes.headers.get('content-type')?.includes('application/json')) {
    throw new Error(`Unexpected /api/valdevra/runtime status (${runtimeRes.status}) or content-type.`);
  }
  const runtimeJson = await runtimeRes.json();
  if (
    !Array.isArray(runtimeJson?.routes?.pages) ||
    !Array.isArray(runtimeJson?.routes?.endpoints) ||
    !Array.isArray(runtimeJson?.capabilities) ||
    runtimeJson?.auditIntegrity?.valid !== true
  ) {
    throw new Error('Production /api/valdevra/runtime payload missing valid routes, capabilities, or audit integrity.');
  }

  const openApiRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/openapi.json`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (openApiRes.status !== 200) {
    throw new Error(`Unexpected /api/valdevra/openapi.json status (${openApiRes.status}).`);
  }
  const openApiJson = await openApiRes.json();
  if (!String(openApiJson?.openapi ?? '').startsWith('3.1')) {
    throw new Error(`Unexpected OpenAPI spec version: ${openApiJson?.openapi}`);
  }

  const agentCardRes = await fetch(`http://127.0.0.1:${port}/.well-known/agent.json`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (agentCardRes.status !== 200) {
    throw new Error(`Unexpected /.well-known/agent.json status (${agentCardRes.status}).`);
  }
  const agentCard = await agentCardRes.json();
  if (!agentCard?.name || !agentCard?.url) {
    throw new Error('Production /.well-known/agent.json missing required fields.');
  }

  const robotsRes = await fetch(`http://127.0.0.1:${port}/robots.txt`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (robotsRes.status !== 200 || !robotsRes.headers.get('content-type')?.includes('text/plain')) {
    throw new Error(`Unexpected /robots.txt status (${robotsRes.status}) or content-type.`);
  }
  const robotsText = await robotsRes.text();
  if (!robotsText.includes('User-agent: *') || !robotsText.includes(`Sitemap: http://127.0.0.1:${port}/sitemap.xml`)) {
    throw new Error(`Production /robots.txt missing expected directives: ${robotsText}`);
  }

  const sitemapRes = await fetch(`http://127.0.0.1:${port}/sitemap.xml`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (sitemapRes.status !== 200 || !sitemapRes.headers.get('content-type')?.includes('application/xml')) {
    throw new Error(`Unexpected /sitemap.xml status (${sitemapRes.status}) or content-type.`);
  }
  const sitemapXml = await sitemapRes.text();
  if (!sitemapXml.includes('<urlset') || !sitemapXml.includes(`<loc>http://127.0.0.1:${port}/</loc>`)) {
    throw new Error('Production /sitemap.xml missing expected <urlset> root entry.');
  }

  const canonicalMatch = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i)?.[1];
  const descriptionMatch = html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1];
  if (!canonicalMatch || !descriptionMatch || descriptionMatch.trim().length < 50) {
    throw new Error('Production HTML missing required canonical link or >=50 char meta description.');
  }

  const ldJsonRaw = html.match(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!ldJsonRaw) {
    throw new Error('Production HTML missing <script type="application/ld+json"> structured data.');
  }
  let parsedLd;
  try {
    parsedLd = JSON.parse(ldJsonRaw);
  } catch (err) {
    throw new Error(`Production HTML <script type="application/ld+json"> failed JSON.parse: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (parsedLd?.['@type'] !== 'WebApplication' || parsedLd?.name !== 'Valdevra.js') {
    throw new Error(`Unexpected JSON-LD payload in production HTML: ${JSON.stringify(parsedLd)}`);
  }

  const ogImagePath = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1];
  if (!ogImagePath) {
    throw new Error('Production HTML missing <meta property="og:image"> tag.');
  }
  if (ogImagePath.startsWith('/')) {
    const ogRes = await fetch(new URL(ogImagePath, `http://127.0.0.1:${port}`), {
      signal: AbortSignal.timeout(2_000),
    });
    if (ogRes.status !== 200 || !ogRes.headers.get('content-type')?.startsWith('image/')) {
      throw new Error(`OpenGraph image ${ogImagePath} failed to serve cleanly (${ogRes.status}).`);
    }
    if ((await ogRes.arrayBuffer()).byteLength === 0) {
      throw new Error(`OpenGraph image ${ogImagePath} served empty response.`);
    }
  }

  const missingAssetRes = await fetch(`http://127.0.0.1:${port}/assets/__missing_valdevra_chunk__.js`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (
    missingAssetRes.status !== 404 ||
    missingAssetRes.headers.get('content-type')?.includes('text/html')
  ) {
    throw new Error(
      `Missing /assets/* file did not fail closed with 404 (status ${missingAssetRes.status}, content-type ${missingAssetRes.headers.get('content-type')}).`
    );
  }

  const missingApiRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/__nonexistent__`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (missingApiRes.status !== 404 || !missingApiRes.headers.get('content-type')?.includes('application/json')) {
    throw new Error(`Unknown /api/* route did not fail closed with 404 JSON (status ${missingApiRes.status}).`);
  }

  const metricsTextRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/metrics`, {
    signal: AbortSignal.timeout(2_000),
  });
  const metricsText = await metricsTextRes.text();
  if (
    metricsTextRes.status !== 200 ||
    !metricsTextRes.headers.get('content-type')?.includes('text/plain') ||
    !metricsText.includes('http_requests')
  ) {
    throw new Error(`Unexpected Prometheus /api/valdevra/metrics output (${metricsTextRes.status}).`);
  }

  const metricsJsonRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/metrics?format=json`, {
    signal: AbortSignal.timeout(2_000),
  });
  const metricsJson = await metricsJsonRes.json();
  if (metricsJsonRes.status !== 200 || typeof metricsJson?.counters?.['http.requests'] !== 'number') {
    throw new Error(`Unexpected JSON /api/valdevra/metrics output (${metricsJsonRes.status}).`);
  }

  const auditRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/audit`, {
    signal: AbortSignal.timeout(5_000),
  });
  if (auditRes.status !== 200) {
    throw new Error(`Unexpected /api/valdevra/audit status (${auditRes.status}).`);
  }
  const auditJson = await auditRes.json();
  if (auditJson?.failed !== 0 || (auditJson?.passed ?? 0) < 15) {
    throw new Error(`Production /api/valdevra/audit reported failures: ${JSON.stringify(auditJson)}`);
  }

  const benchRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/benchmarks`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (benchRes.status !== 200) {
    throw new Error(`Unexpected /api/valdevra/benchmarks status (${benchRes.status}).`);
  }
  const benchJson = await benchRes.json();
  if (!Array.isArray(benchJson?.benchmarks) || benchJson.benchmarks.length < 12) {
    throw new Error(`Production /api/valdevra/benchmarks missing suite results: ${JSON.stringify(benchJson)}`);
  }

  const sdkRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/sdk.ts`, {
    signal: AbortSignal.timeout(2_000),
  });
  const sdkText = await sdkRes.text();
  if (sdkRes.status !== 200 || !sdkText.includes('ValdevraClientError')) {
    throw new Error(`Unexpected /api/valdevra/sdk.ts status (${sdkRes.status}) or generated client code.`);
  }

  const ssrRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/ssr`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: '/projects/:id', paramId: '<script>alert(1)</script>' }),
    signal: AbortSignal.timeout(2_000),
  });
  const ssrJson = await ssrRes.json();
  if (
    ssrRes.status !== 200 ||
    typeof ssrJson?.html !== 'string' ||
    !ssrJson.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;') ||
    ssrJson.html.includes('<script>alert(1)</script>')
  ) {
    throw new Error(`Production POST /api/valdevra/ssr failed escaping check: ${JSON.stringify(ssrJson)}`);
  }

  const invalidSsrRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/ssr`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: '' }),
    signal: AbortSignal.timeout(2_000),
  });
  if (invalidSsrRes.status !== 400) {
    throw new Error(`Invalid POST /api/valdevra/ssr did not reject with 400 (got ${invalidSsrRes.status}).`);
  }

  const badProjectRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'x', target: 'edge' }),
    signal: AbortSignal.timeout(2_000),
  });
  if (badProjectRes.status !== 400) {
    throw new Error(`Invalid POST /api/valdevra/projects did not reject with 400 (got ${badProjectRes.status}).`);
  }

  const createdProjectName = `smoke-prod-${Date.now().toString(36)}`;
  const createProjRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: createdProjectName, target: 'edge', region: 'eu-west' }),
    signal: AbortSignal.timeout(2_000),
  });
  const createProjJson = await createProjRes.json();
  if (createProjRes.status < 200 || createProjRes.status >= 300 || createProjJson?.name !== createdProjectName) {
    throw new Error(`Valid POST /api/valdevra/projects failed (${createProjRes.status}).`);
  }

  const listProjRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/projects`, {
    signal: AbortSignal.timeout(2_000),
  });
  const listProjJson = await listProjRes.json();
  if (!Array.isArray(listProjJson?.projects) || !listProjJson.projects.some((p) => p.name === createdProjectName)) {
    throw new Error('Created production project did not persist in GET /api/valdevra/projects.');
  }

  const sseAc = new AbortController();
  const sseRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/channels/prod-smoke/events`, {
    headers: { accept: 'text/event-stream' },
    signal: sseAc.signal,
  });
  if (sseRes.status !== 200 || !sseRes.headers.get('content-type')?.includes('text/event-stream') || !sseRes.body) {
    throw new Error(`Unexpected SSE channel subscription response (${sseRes.status}).`);
  }
  const sseReader = sseRes.body.getReader();
  const sseDecoder = new TextDecoder();

  const publishedEventId = `evt_${Date.now().toString(36)}`;
  const waitForSseEvent = (async () => {
    let buffer = '';
    const deadline = Date.now() + 4_000;
    while (Date.now() < deadline) {
      const { value, done } = await sseReader.read();
      if (done) break;
      buffer += sseDecoder.decode(value, { stream: true });
      if (buffer.includes(publishedEventId) && buffer.includes('smoke:ping')) {
        return;
      }
    }
    throw new Error('SSE bridge did not receive published WebSocket channel event before timeout.');
  })();

  await new Promise((resolve, reject) => {
    const clientId = `smoke_ws_${Date.now().toString(36)}`;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/channels`);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // Ignore close errors on timeout
      }
      reject(new Error('Production /ws/channels pub-sub round-trip timed out.'));
    }, 4_000);

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          type: 'channel:join',
          room: 'prod-smoke',
          clientId,
          displayName: 'smoke-probe',
        })
      );
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'channel:state') {
          ws.send(
            JSON.stringify({
              type: 'channel:publish',
              id: publishedEventId,
              room: 'prod-smoke',
              event: 'smoke:ping',
              payload: { ok: true },
              clientId,
              displayName: 'smoke-probe',
            })
          );
          return;
        }
        if (msg?.type === 'channel:event' && msg?.record?.id === publishedEventId && msg?.record?.senderId === clientId) {
          clearTimeout(timer);
          ws.close();
          resolve();
        }
      } catch (err) {
        clearTimeout(timer);
        ws.close();
        reject(err);
      }
    });
  });

  await waitForSseEvent;
  sseAc.abort();
  await sseReader.cancel().catch(() => undefined);

  // ADR-126: concurrent benchmark coalescing, unique project IDs, GraphQL bounds & RSC actionId validation
  const [benchA, benchB] = await Promise.all([
    fetch(`http://127.0.0.1:${port}/api/valdevra/benchmarks?warmup=0`, { signal: AbortSignal.timeout(10_000) }),
    fetch(`http://127.0.0.1:${port}/api/valdevra/benchmarks?warmup=0`, { signal: AbortSignal.timeout(10_000) }),
  ]);
  const [benchAJson, benchBJson] = await Promise.all([benchA.json(), benchB.json()]);
  if (benchA.status !== 200 || benchB.status !== 200 || benchAJson.measuredAt !== benchBJson.measuredAt) {
    throw new Error(
      `Concurrent /api/valdevra/benchmarks requests did not coalesce into a single flight (${benchA.status}:${benchAJson.measuredAt} vs ${benchB.status}:${benchBJson.measuredAt}).`
    );
  }

  const [projA, projB] = await Promise.all([
    fetch(`http://127.0.0.1:${port}/api/valdevra/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'uniq-proj-a', target: 'edge', region: 'eu-west' }),
      signal: AbortSignal.timeout(2_000),
    }).then((r) => r.json()),
    fetch(`http://127.0.0.1:${port}/api/valdevra/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'uniq-proj-b', target: 'edge', region: 'eu-west' }),
      signal: AbortSignal.timeout(2_000),
    }).then((r) => r.json()),
  ]);
  if (!projA?.id || !projB?.id || projA.id === projB.id) {
    throw new Error(`Concurrent POST /api/valdevra/projects collided IDs: ${projA?.id} vs ${projB?.id}`);
  }

  const gqlNegRes = await fetch(`http://127.0.0.1:${port}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'query { projects(limit: -1) { id } }' }),
    signal: AbortSignal.timeout(2_000),
  });
  const gqlNegJson = await gqlNegRes.json();
  if (gqlNegRes.status !== 200 || !Array.isArray(gqlNegJson?.data?.projects) || gqlNegJson.data.projects.length !== 0) {
    throw new Error(`GraphQL projects(limit: -1) did not clamp to empty list: ${JSON.stringify(gqlNegJson)}`);
  }

  const gqlBadNameRes = await fetch(`http://127.0.0.1:${port}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'mutation { registerProject(name: "x", target: "edge") { id } }' }),
    signal: AbortSignal.timeout(2_000),
  });
  const gqlBadNameJson = await gqlBadNameRes.json();
  if (!Array.isArray(gqlBadNameJson?.errors) || gqlBadNameJson.errors.length === 0) {
    throw new Error(`GraphQL registerProject accepted invalid 1-char name: ${JSON.stringify(gqlBadNameJson)}`);
  }

  const gqlNonStringNameRes = await fetch(`http://127.0.0.1:${port}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: 'mutation($n: String!) { registerProject(name: $n, target: "edge") { id } }',
      variables: { n: { nested: true } },
    }),
    signal: AbortSignal.timeout(2_000),
  });
  const gqlNonStringNameJson = await gqlNonStringNameRes.json();
  if (!Array.isArray(gqlNonStringNameJson?.errors) || gqlNonStringNameJson.errors.length === 0) {
    throw new Error(`GraphQL registerProject accepted non-string object name: ${JSON.stringify(gqlNonStringNameJson)}`);
  }

  const badFormTypeRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/forms/submit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ workspaceName: { bad: true }, ownerEmail: 'a@b.dev', replicas: 2 }),
    signal: AbortSignal.timeout(2_000),
  });
  if (badFormTypeRes.status !== 400) {
    throw new Error(`/api/valdevra/forms/submit non-string workspaceName did not reject with 400 (got ${badFormTypeRes.status}).`);
  }

  const rscBadIdRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/rsc/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ actionId: 'bad\r\nid', args: {} }),
    signal: AbortSignal.timeout(2_000),
  });
  if (rscBadIdRes.status !== 400) {
    throw new Error(`RSC action with control-char actionId did not reject with 400 (got ${rscBadIdRes.status}).`);
  }

  // V2 PRO Analytics API + SSE verification
  const analyticsOverviewRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/analytics/overview`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (analyticsOverviewRes.status !== 200) {
    throw new Error(`Unexpected /api/valdevra/analytics/overview status (${analyticsOverviewRes.status}).`);
  }
  const analyticsOverview = await analyticsOverviewRes.json();
  const openGateReqs = Array.isArray(analyticsOverview?.requirements)
    ? analyticsOverview.requirements.filter((r) => r.status !== 'VERIFIED' || (r.blockers?.length ?? 0) > 0)
    : [];
  if (
    analyticsOverview?.ok !== true ||
    analyticsOverview?.reconciliation?.totalNativeUiComponents !== 67 ||
    analyticsOverview?.domains?.length !== 38 ||
    analyticsOverview?.components?.length !== 79 ||
    analyticsOverview?.requirements?.length !== 53 ||
    openGateReqs.length !== 8 ||
    analyticsOverview?.domainProDistribution?.['PRO-5'] !== 30 ||
    analyticsOverview?.domainProDistribution?.['PRO-4'] !== 8 ||
    analyticsOverview?.repository?.releaseVersion !== expectedRelease ||
    analyticsOverview?.verification?.hostedCiVerified !== false
  ) {
    throw new Error(`Unexpected PRO Analytics overview payload: ${JSON.stringify(analyticsOverview?.reconciliation)}`);
  }

  const analyticsMdRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/analytics/overview?format=markdown`, {
    signal: AbortSignal.timeout(2_000),
  });
  const analyticsMdText = analyticsMdRes.status === 200 ? await analyticsMdRes.text() : '';
  if (
    analyticsMdRes.status !== 200 ||
    !analyticsMdRes.headers.get('content-type')?.includes('text/markdown') ||
    !analyticsMdText.includes('## Open External & Operational Gates (8)')
  ) {
    throw new Error(`Unexpected /api/valdevra/analytics/overview?format=markdown response (${analyticsMdRes.status}).`);
  }

  for (const badFormatQuery of ['invalid', 'json%0a']) {
    const badFormatRes = await fetch(
      `http://127.0.0.1:${port}/api/valdevra/analytics/overview?format=${badFormatQuery}`,
      { signal: AbortSignal.timeout(2_000) }
    );
    if (badFormatRes.status !== 400) {
      throw new Error(`Invalid analytics overview format '${badFormatQuery}' did not reject with 400 (got ${badFormatRes.status}).`);
    }
  }

  const analyticsPostRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/analytics/snapshots`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ label: 'Production Smoke Snapshot' }),
    signal: AbortSignal.timeout(2_000),
  });
  if (analyticsPostRes.status !== 201) {
    throw new Error(`POST /api/valdevra/analytics/snapshots returned ${analyticsPostRes.status}.`);
  }
  const analyticsPostJson = await analyticsPostRes.json();
  if (
    analyticsPostJson?.ok !== true ||
    !analyticsPostJson?.snapshot?.snapshotId ||
    analyticsPostJson?.snapshot?.domainProDistribution?.['PRO-5'] !== 30 ||
    analyticsPostJson?.snapshot?.proDistribution?.['PRO-4'] !== 69 ||
    analyticsPostJson?.snapshot?.priorityDistribution?.P0 !== 0
  ) {
    throw new Error('POST /api/valdevra/analytics/snapshots missing snapshotId or distribution parity fields.');
  }

  const analyticsCompareRes = await fetch(
    `http://127.0.0.1:${port}/api/valdevra/analytics/snapshots?from=snap-0001-adr-243&to=snap-0002-adr-405`,
    { signal: AbortSignal.timeout(2_000) }
  );
  if (analyticsCompareRes.status !== 200) {
    throw new Error(`GET /api/valdevra/analytics/snapshots?from=&to= returned ${analyticsCompareRes.status}.`);
  }
  const analyticsCompareJson = await analyticsCompareRes.json();
  if (
    analyticsCompareJson?.diff?.previousSnapshotId !== 'snap-0001-adr-243' ||
    analyticsCompareJson?.diff?.metricDeltas?.proReadinessDelta !== 5.6 ||
    !Array.isArray(analyticsCompareJson?.snapshots) ||
    analyticsCompareJson.snapshots.some((s) => typeof s?.domainProDistribution?.['PRO-5'] !== 'number')
  ) {
    throw new Error(`Unexpected PRO Analytics diff payload: ${JSON.stringify(analyticsCompareJson?.diff?.metricDeltas)}`);
  }

  const analyticsMissingTargetRes = await fetch(
    `http://127.0.0.1:${port}/api/valdevra/analytics/snapshots?from=snap-0001-adr-243&to=snap-does-not-exist`,
    { signal: AbortSignal.timeout(2_000) }
  );
  if (analyticsMissingTargetRes.status !== 404) {
    throw new Error(`Missing analytics snapshot diff target did not return 404 (got ${analyticsMissingTargetRes.status}).`);
  }

  const analyticsHalfQueryRes = await fetch(
    `http://127.0.0.1:${port}/api/valdevra/analytics/snapshots?from=snap-0001-adr-243`,
    { signal: AbortSignal.timeout(2_000) }
  );
  if (analyticsHalfQueryRes.status !== 400) {
    throw new Error(`Single-sided analytics snapshot diff query did not reject with 400 (got ${analyticsHalfQueryRes.status}).`);
  }

  const analyticsBadLabelRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/analytics/snapshots`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ label: 'bad\r\nlabel' }),
    signal: AbortSignal.timeout(2_000),
  });
  if (analyticsBadLabelRes.status !== 400) {
    throw new Error(`Control-char analytics snapshot label did not reject with 400 (got ${analyticsBadLabelRes.status}).`);
  }

  // ADR-245: Pre-trim control-char, userinfo/javascript SEO ogImage, and category validation guards
  for (const badSeoBody of [
    { baseUrl: 'https://user:pass@valdevra.dev' },
    { ogImage: 'javascript:alert(1)' },
    { ogImage: 'https://valdevra.dev/og.png\r\n' },
  ]) {
    const seoBadRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/seo/sitemap`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(badSeoBody),
      signal: AbortSignal.timeout(2_000),
    });
    if (seoBadRes.status !== 400) {
      throw new Error(`Invalid /api/valdevra/seo/sitemap payload ${JSON.stringify(badSeoBody)} did not reject with 400 (got ${seoBadRes.status}).`);
    }
  }

  const badCategoryRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/integrations?category=not-real`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (badCategoryRes.status !== 400) {
    throw new Error(`Invalid integration category query did not reject with 400 (got ${badCategoryRes.status}).`);
  }

  const badIntegControlRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/integrations/configure`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ integrationId: 'ai:openai\r\n', enabled: false }),
    signal: AbortSignal.timeout(2_000),
  });
  if (badIntegControlRes.status !== 400) {
    throw new Error(`Pre-trim control-char integrationId did not reject with 400 (got ${badIntegControlRes.status}).`);
  }

  const badIsrControlRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/isr/revalidate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tag: 'release\n' }),
    signal: AbortSignal.timeout(2_000),
  });
  if (badIsrControlRes.status !== 400) {
    throw new Error(`Pre-trim control-char ISR tag did not reject with 400 (got ${badIsrControlRes.status}).`);
  }

  const badChannelRoomRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/channels/bad%0droom/events`, {
    signal: AbortSignal.timeout(2_000),
  });
  if (badChannelRoomRes.status !== 400) {
    throw new Error(`Control-char channel room param did not reject with 400 (got ${badChannelRoomRes.status}).`);
  }

  // ADR-247: Pre-trim control-character rejection across ssr, routing, styles, i18n, and cache endpoints
  for (const [endpoint, payload] of [
    ['/api/valdevra/ssr', { path: '/projects/:id\r\n', paramId: 'demo' }],
    ['/api/valdevra/routing/compile', { files: ['src/routes/index.ts\n'] }],
    ['/api/valdevra/styles/scope', { componentName: 'BadCard\r\n', css: '.card { color: red; }' }],
    ['/api/valdevra/i18n/translate', { locale: 'en\r\n' }],
    ['/api/valdevra/cache/tag-demo', { action: 'get', key: 'catalog:home\n' }],
  ]) {
    const ctrlRes = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2_000),
    });
    if (ctrlRes.status !== 400) {
      throw new Error(`Pre-trim control chars on ${endpoint} did not reject with 400 (got ${ctrlRes.status}).`);
    }
  }

  // ADR-248: Form, compiler, webhook, and upload pre-trim control-char / strict Base64 guards + SDK guards
  for (const [endpoint, payload] of [
    ['/api/valdevra/forms/submit', []],
    ['/api/valdevra/forms/submit', { workspaceName: 'acme\r\n' }],
    ['/api/valdevra/compiler/compile', { file: 'src/App.tsx\r\n', source: 'export const x = 1;' }],
    ['/api/valdevra/compiler/compile', { aliases: { '@app\n': 'src' }, source: 'export const x = 1;' }],
    ['/api/valdevra/compiler/bundle', { entry: 'src/main.ts\x1f', modules: [{ file: 'src/main.ts', source: 'export const x = 1;' }] }],
    ['/api/valdevra/security/webhook-verify', { subject: 'studio_user\x07' }],
    ['/api/valdevra/security/upload-validate', { filename: 'avatar.png\n', base64Bytes: 'iVBORw==' }],
    ['/api/valdevra/security/upload-validate', { filename: 'avatar.png', base64Bytes: 'not!valid!b64' }],
  ]) {
    const adr248Res = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2_000),
    });
    if (adr248Res.status !== 400) {
      throw new Error(`ADR-248 guard on ${endpoint} did not reject with 400 (got ${adr248Res.status}).`);
    }
  }

  // ADR-319: GraphQL GET mutation blocking, POST body/operationName guards, RSC header trim, and record-value control chars
  const gqlGetMutationRes = await fetch(
    `http://127.0.0.1:${port}/api/graphql?query=${encodeURIComponent('mutation { registerProject(name: "SmokeApp", target: "edge") { id } }')}`,
    { signal: AbortSignal.timeout(2_000) }
  );
  if (gqlGetMutationRes.status !== 405 || gqlGetMutationRes.headers.get('allow') !== 'POST') {
    throw new Error(`GET /api/graphql mutation did not return 405 Allow: POST (got ${gqlGetMutationRes.status}, allow=${gqlGetMutationRes.headers.get('allow')}).`);
  }
  const gqlBadOpGetRes = await fetch(
    `http://127.0.0.1:${port}/api/graphql?query=${encodeURIComponent('{ projects { id } }')}&operationName=${encodeURIComponent('Op\r\n')}`,
    { signal: AbortSignal.timeout(2_000) }
  );
  if (gqlBadOpGetRes.status !== 400) {
    throw new Error(`GET /api/graphql control-char operationName did not return 400 (got ${gqlBadOpGetRes.status}).`);
  }
  const rscWsHeaderRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/rsc/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-valdevra-action': '   ' },
    body: JSON.stringify({ args: {} }),
    signal: AbortSignal.timeout(2_000),
  });
  if (rscWsHeaderRes.status !== 400) {
    throw new Error(`POST /api/valdevra/rsc/action whitespace header did not return 400 (got ${rscWsHeaderRes.status}).`);
  }
  for (const [endpoint, payload] of [
    ['/api/graphql', []],
    ['/api/graphql', { query: '{ projects { id } }', operationName: 'Bad\nOp' }],
    ['/api/valdevra/compiler/compile', { define: { 'process.env.MODE': 'prod\r\n' }, source: 'export const x = 1;' }],
    ['/api/valdevra/compiler/bundle', { entry: 'src/main.ts', define: { APP_ENV: 'prod\x00' }, modules: [{ file: 'src/main.ts', source: 'export const x = 1;' }] }],
    ['/api/valdevra/integrations/configure', { integrationId: 'ai:openai', credentials: { apiKey: 'sk-bad\r\nkey' } }],
    ['/api/valdevra/integrations/rotate', { integrationId: 'ai:openai', credentials: { apiKey: 'sk-bad\nkey' } }],
    ['/api/valdevra/integrations/api-proxy', { url: 'https://api.example.com/data', headers: { 'x-token': 'bad\r\nval' } }],
  ]) {
    const adr319Res = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2_000),
    });
    if (adr319Res.status !== 400) {
      throw new Error(`ADR-319 guard on ${endpoint} did not reject with 400 (got ${adr319Res.status}).`);
    }
  }

  for (const endpoint of ['/api/valdevra/a11y/audit', '/api/valdevra/security/sanitize']) {
    const nonPlainRes = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(['not-an-object']),
      signal: AbortSignal.timeout(2_000),
    });
    if (nonPlainRes.status !== 400) {
      throw new Error(`ADR-364 plain-object guard on ${endpoint} did not reject array body with 400 (got ${nonPlainRes.status}).`);
    }
  }

  for (const badQuery of [
    'environment=development&environment=production',
    'projectId=a&projectId=b',
    'category=ai&category=auth',
  ]) {
    const dupQueryRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/integrations?${badQuery}`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (dupQueryRes.status !== 400) {
      throw new Error(`ADR-364 duplicate query guard on /api/valdevra/integrations?${badQuery} did not reject with 400 (got ${dupQueryRes.status}).`);
    }
  }

  const longApi404Path = `/api/does-not-exist/${'a'.repeat(300)}`;
  const api404Res = await fetch(`http://127.0.0.1:${port}${longApi404Path}`, {
    signal: AbortSignal.timeout(2_000),
  });
  const api404Json = api404Res.status === 404 ? await api404Res.json() : null;
  if (
    api404Res.status !== 404 ||
    typeof api404Json?.path !== 'string' ||
    api404Json.path.length > 256 ||
    /[\x00-\x1f\x7f]/.test(api404Json.path)
  ) {
    throw new Error(`ADR-364 API 404 path sanitization check failed (status=${api404Res.status}, len=${api404Json?.path?.length}).`);
  }

  const sdkSourceRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/sdk.ts`, {
    signal: AbortSignal.timeout(2_000),
  });
  const sdkSourceText = sdkSourceRes.status === 200 ? await sdkSourceRes.text() : '';
  if (!sdkSourceText.includes('normalizedBaseUrl') || !sdkSourceText.includes('sanitizeJson')) {
    throw new Error('Generated /api/valdevra/sdk.ts missing ADR-248 normalizedBaseUrl/sanitizeJson guards.');
  }

  const analyticsSseAc = new AbortController();
  const analyticsSseRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/analytics/events`, {
    signal: analyticsSseAc.signal,
  });
  if (
    analyticsSseRes.status !== 200 ||
    !analyticsSseRes.headers.get('content-type')?.includes('text/event-stream')
  ) {
    analyticsSseAc.abort();
    throw new Error(`Unexpected /api/valdevra/analytics/events SSE status (${analyticsSseRes.status}).`);
  }
  const analyticsSseReader = analyticsSseRes.body.getReader();
  const analyticsFirstChunk = await analyticsSseReader.read();
  const analyticsChunkText = new TextDecoder().decode(analyticsFirstChunk.value ?? new Uint8Array());
  analyticsSseAc.abort();
  await analyticsSseReader.cancel().catch(() => undefined);
  if (!analyticsChunkText.includes('event: analytics-sync')) {
    throw new Error('PRO Analytics SSE stream did not emit initial analytics-sync frame.');
  }

  console.log(
    `Production server smoke passed: HTML, asset (16 concurrent + immutable cache + 404 guard), security headers, robots.txt, sitemap.xml, og:image, probes, runtime, Prometheus/JSON metrics, audit, benchmarks (incl. coalescing), SSR escaping, schema validation, GraphQL bounds, RSC actionId guard, unique IDs, OpenAPI 3.1, SDK, A2A agent card, 404 API guard, live WebSocket <-> SSE pub-sub, ADR-245 security guards, and PRO Analytics endpoints verified on 127.0.0.1:${port}.`
  );
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    const exitResult = await Promise.race([
      childExit,
      delay(4_000).then(() => null),
    ]);
    if (exitResult === null) {
      child.kill('SIGKILL');
      await Promise.race([childExit, delay(3_000)]);
      throw new Error('Production server did not exit cleanly on SIGTERM before SIGKILL fallback.');
    }
    if (exitResult.code !== 0) {
      throw new Error(
        `Production server exited with non-zero code ${exitResult.code} (signal ${exitResult.signal}) on SIGTERM.`
      );
    }
  }
}
