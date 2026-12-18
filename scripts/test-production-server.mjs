import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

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
  if ((await assetResponse.arrayBuffer()).byteLength === 0) {
    throw new Error(`Production server returned an empty asset for ${scriptAsset}.`);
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

  console.log(
    `Production server smoke passed: HTML and asset served with 16 concurrent requests on 127.0.0.1:${port}.`
  );
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    const stopped = await Promise.race([
      childExit.then(() => true),
      delay(3_000).then(() => false),
    ]);
    if (!stopped) {
      child.kill('SIGKILL');
      const terminated = await Promise.race([
        childExit.then(() => true),
        delay(3_000).then(() => false),
      ]);
      if (!terminated) {
        throw new Error('Could not stop the production server smoke-test process.');
      }
    }
  }
}
