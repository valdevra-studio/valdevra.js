import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readIntArg(prefix, fallback, min, max) {
  const raw = process.argv.find((arg) => arg.startsWith(prefix));
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.slice(prefix.length), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

const durationMs = readIntArg('--duration-ms=', 10_000, 1_000, 120_000);
const concurrency = readIntArg('--concurrency=', 8, 1, 64);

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

async function readProcessRssMb(pid) {
  if (!pid) return null;
  try {
    if (process.platform === 'linux') {
      const status = await fs.readFile(`/proc/${pid}/status`, 'utf8');
      const match = status.match(/VmRSS:\s+(\d+)\s+kB/);
      if (match) return Number((Number(match[1]) / 1024).toFixed(2));
    }
    const out = execFileSync('ps', ['-p', String(pid), '-o', 'rss='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const kb = Number(out);
    return Number.isFinite(kb) && kb > 0 ? Number((kb / 1024).toFixed(2)) : null;
  } catch {
    return null;
  }
}

async function request(url, expectedContentType) {
  const startedAt = performance.now();
  const response = await fetch(url, { signal: AbortSignal.timeout(3_000) });
  const bytes = (await response.arrayBuffer()).byteLength;
  const latencyMs = performance.now() - startedAt;
  const contentType = response.headers.get('content-type') ?? '';
  if (response.status !== 200 || bytes === 0) {
    throw new Error(`HTTP ${response.status} returned ${bytes} bytes for ${url}.`);
  }
  if (expectedContentType && !contentType.includes(expectedContentType)) {
    throw new Error(`Expected ${expectedContentType} for ${url}, received "${contentType}".`);
  }
  return { latencyMs, bytes };
}

try {
  const rootUrl = `http://127.0.0.1:${port}/`;
  const healthUrl = `http://127.0.0.1:${port}/api/valdevra/health`;
  const runtimeUrl = `http://127.0.0.1:${port}/api/valdevra/runtime`;
  const readyUrl = `http://127.0.0.1:${port}/readyz`;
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
    await request(warmup === 0 ? rootUrl : warmup === 1 ? healthUrl : warmup === 2 ? runtimeUrl : assetUrl);
  }

  const rssBeforeMb = await readProcessRssMb(child.pid);
  const htmlLatencies = [];
  const assetLatencies = [];
  const apiLatencies = [];
  const firstHalfLatencies = [];
  const secondHalfLatencies = [];
  let completedRequests = 0;
  let transferredBytes = 0;
  let failedRequests = 0;
  const failures = [];
  const startedAt = performance.now();
  const midpoint = Date.now() + durationMs / 2;
  const deadline = Date.now() + durationMs;

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      let requestIndex = 0;
      while (Date.now() < deadline) {
        const slot = requestIndex++ % 10;
        const isFirstHalf = Date.now() < midpoint;
        try {
          let result;
          if (slot === 0) {
            result = await request(rootUrl, 'text/html');
            htmlLatencies.push(result.latencyMs);
          } else if (slot === 1) {
            result = await request(healthUrl, 'application/json');
            apiLatencies.push(result.latencyMs);
          } else if (slot === 2) {
            result = await request(runtimeUrl, 'application/json');
            apiLatencies.push(result.latencyMs);
          } else if (slot === 3) {
            result = await request(readyUrl, 'application/json');
            apiLatencies.push(result.latencyMs);
          } else {
            result = await request(assetUrl);
            assetLatencies.push(result.latencyMs);
          }
          (isFirstHalf ? firstHalfLatencies : secondHalfLatencies).push(result.latencyMs);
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
  const rssAfterMb = await readProcessRssMb(child.pid);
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
  console.log(`JSON API (${apiLatencies.length} requests): ${formatLatency(apiLatencies)}`);
  console.log(`JavaScript asset (${assetLatencies.length} requests): ${formatLatency(assetLatencies)}`);
  console.log(
    `Half-split stability: first-half p95=${percentile(firstHalfLatencies, 0.95).toFixed(2)}ms, second-half p95=${percentile(secondHalfLatencies, 0.95).toFixed(2)}ms`
  );
  if (rssBeforeMb !== null && rssAfterMb !== null) {
    console.log(
      `Server RSS memory: ${rssBeforeMb.toFixed(2)} MiB -> ${rssAfterMb.toFixed(2)} MiB (delta ${(rssAfterMb - rssBeforeMb).toFixed(2)} MiB)`
    );
  }
  const metricsRes = await fetch(`http://127.0.0.1:${port}/api/valdevra/metrics`, {
    signal: AbortSignal.timeout(3_000),
  });
  const metricsText = await metricsRes.text();
  if (metricsRes.status !== 200 || !metricsText.includes('http_requests')) {
    throw new Error(`Expected valid Prometheus metrics after load sample (status ${metricsRes.status}).`);
  }

  console.log(`Failed requests: ${failedRequests}`);
  for (const failure of failures) console.error(failure);
  if (failedRequests > 0) process.exitCode = 1;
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
      throw new Error('Could not stop the production HTTP benchmark server cleanly before SIGKILL.');
    }
    if (exitResult.code !== 0) {
      throw new Error(
        `Production HTTP benchmark server exited with code ${exitResult.code} (signal ${exitResult.signal}) on SIGTERM.`
      );
    }
  }
}
