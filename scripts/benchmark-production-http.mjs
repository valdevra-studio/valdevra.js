import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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

function percentile(values, fraction) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(fraction * sorted.length) - 1];
}

async function request(url) {
  const startedAt = performance.now();
  const response = await fetch(url, { signal: AbortSignal.timeout(3_000) });
  const bytes = (await response.arrayBuffer()).byteLength;
  const latencyMs = performance.now() - startedAt;
  if (response.status !== 200 || bytes === 0) {
    throw new Error(`HTTP ${response.status} returned ${bytes} bytes for ${url}.`);
  }
  return { latencyMs, bytes };
}

try {
  const rootUrl = `http://127.0.0.1:${port}/`;
  let htmlResponse;
  let lastError;
  const startupDeadline = Date.now() + 30_000;

  while (Date.now() < startupDeadline) {
    if (child.exitCode !== null) {
      throw new Error(`Production server exited before becoming ready (code ${child.exitCode}).`);
    }

    try {
      htmlResponse = await fetch(rootUrl, { signal: AbortSignal.timeout(1_500) });
      break;
    } catch (error) {
      lastError = error;
      await delay(250);
    }
  }

  if (!htmlResponse) {
    throw new Error(`Production server did not become ready: ${lastError?.message ?? 'timeout'}`);
  }
  if (htmlResponse.status !== 200 || !htmlResponse.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`Production server returned an invalid homepage response (${htmlResponse.status}).`);
  }
  const html = await htmlResponse.text();
  if (html.includes('/@vite/client')) {
    throw new Error('Production server served Vite development middleware.');
  }

  const scriptAsset = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/i)?.[1];
  if (!scriptAsset) {
    throw new Error('Production HTML did not reference a built JavaScript asset.');
  }
  const assetUrl = new URL(scriptAsset, rootUrl).href;

  for (let warmup = 0; warmup < 10; warmup++) {
    await request(warmup === 0 ? rootUrl : assetUrl);
  }

  const durationMs = 10_000;
  const concurrency = 8;
  const htmlLatencies = [];
  const assetLatencies = [];
  let completedRequests = 0;
  let transferredBytes = 0;
  let failedRequests = 0;
  const failures = [];
  const startedAt = performance.now();
  const deadline = Date.now() + durationMs;

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      let requestIndex = 0;
      while (Date.now() < deadline) {
        const isHtml = requestIndex++ % 10 === 0;
        try {
          const result = await request(isHtml ? rootUrl : assetUrl);
          (isHtml ? htmlLatencies : assetLatencies).push(result.latencyMs);
          completedRequests++;
          transferredBytes += result.bytes;
        } catch (error) {
          failedRequests++;
          if (failures.length < 5) failures.push(error.message);
        }
      }
    })
  );

  const elapsedMs = performance.now() - startedAt;
  const formatLatency = (values) =>
    `p50=${percentile(values, 0.5).toFixed(2)}ms p95=${percentile(values, 0.95).toFixed(2)}ms p99=${percentile(values, 0.99).toFixed(2)}ms`;

  console.log(`Production HTTP sample: ${concurrency} loopback workers, ${durationMs / 1000}s`);
  console.log(
    `Runtime: Node.js ${process.version}, ${process.platform}/${process.arch}, ${os.release()}, ${os.cpus()[0]?.model ?? 'unknown CPU'}, ${os.cpus().length} logical CPUs.`
  );
  console.log(
    `Completed ${completedRequests} requests (${(completedRequests / (elapsedMs / 1000)).toFixed(1)} req/s), transferred ${(transferredBytes / 1024 / 1024).toFixed(1)} MiB.`
  );
  console.log(`Homepage (${htmlLatencies.length} requests): ${formatLatency(htmlLatencies)}`);
  console.log(`JavaScript asset (${assetLatencies.length} requests): ${formatLatency(assetLatencies)}`);
  console.log(`Failed requests: ${failedRequests}`);
  for (const failure of failures) console.error(failure);
  if (failedRequests > 0) process.exitCode = 1;
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    const stopped = await Promise.race([childExit.then(() => true), delay(3_000).then(() => false)]);
    if (!stopped) {
      child.kill('SIGKILL');
      const terminated = await Promise.race([
        childExit.then(() => true),
        delay(3_000).then(() => false),
      ]);
      if (!terminated) {
        throw new Error('Could not stop the production HTTP benchmark server.');
      }
    }
  }
}
