import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as esbuild from 'esbuild';

const rootDir = process.cwd();
const packRoot = path.join(rootDir, '.tmp-pack');
const tarballsDir = path.join(packRoot, 'tarballs');
const consumerDir = path.join(packRoot, 'consumer');
const pkgNames = ['types', 'core', 'react', 'server', 'cli'];

async function main() {
  fs.rmSync(packRoot, { recursive: true, force: true });
  fs.mkdirSync(tarballsDir, { recursive: true });
  fs.mkdirSync(path.join(consumerDir, 'node_modules', '@valdevra'), { recursive: true });

  const packedFiles = {};
  let expectedVersion = null;
  for (const name of pkgNames) {
    const pkgDir = path.join(rootDir, 'packages', name);
    const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    if (expectedVersion === null) {
      expectedVersion = pkgJson.version;
    } else {
      assert.equal(pkgJson.version, expectedVersion, `Version mismatch on @valdevra/${name}`);
    }
    if (pkgJson.peerDependencies?.['@valdevra/types']) {
      assert.equal(pkgJson.peerDependencies['@valdevra/types'], `^${expectedVersion}`);
    }
    if (pkgJson.peerDependencies?.['@valdevra/core']) {
      assert.equal(pkgJson.peerDependencies['@valdevra/core'], `^${expectedVersion}`);
    }

    const out = execFileSync('npm', ['pack', '--pack-destination', tarballsDir, '--json'], {
      cwd: pkgDir,
      encoding: 'utf8',
    });
    const jsonStart = out.indexOf('[\n');
    const parsed = JSON.parse(jsonStart >= 0 ? out.slice(jsonStart) : out);
    const info = parsed[0];
    assert.ok(info?.filename, `npm pack failed for @valdevra/${name}`);
    const files = info.files.map((f) => f.path);
    assert.ok(files.includes('package.json'), `@valdevra/${name} tarball missing package.json`);
    assert.ok(files.includes('README.md'), `@valdevra/${name} tarball missing README.md`);
    assert.ok(files.includes('LICENSE'), `@valdevra/${name} tarball missing LICENSE`);
    assert.ok(files.includes('dist/index.js'), `@valdevra/${name} tarball missing dist/index.js`);
    assert.ok(files.includes('dist/index.d.ts'), `@valdevra/${name} tarball missing dist/index.d.ts`);
    assert.equal(
      files.some((f) => f.includes('.test.')),
      false,
      `@valdevra/${name} tarball must exclude test files`
    );

    if (name === 'react') {
      assert.ok(files.includes('dist/server.js'), '@valdevra/react tarball missing dist/server.js');
      assert.ok(files.includes('dist/server.d.ts'), '@valdevra/react tarball missing dist/server.d.ts');
    }
    if (name === 'cli') {
      assert.ok(files.includes('dist/bin.js'), '@valdevra/cli tarball missing dist/bin.js');
    }

    const extractDir = path.join(consumerDir, 'node_modules', '@valdevra', name);
    fs.mkdirSync(extractDir, { recursive: true });
    execFileSync('tar', ['-xzf', path.join(tarballsDir, info.filename), '--strip-components=1', '-C', extractDir], {
      stdio: 'inherit',
    });
    packedFiles[name] = { size: info.size, unpackedSize: info.unpackedSize, count: files.length };
  }

  // Symlink react, react-dom, and @types/react into isolated consumer node_modules so tsc & node can test @valdevra/react cleanly
  for (const dep of ['react', 'react-dom', '@types']) {
    const srcDep = path.join(rootDir, 'node_modules', dep);
    const dstDep = path.join(consumerDir, 'node_modules', dep);
    if (fs.existsSync(srcDep)) {
      fs.symlinkSync(srcDep, dstDep, 'dir');
    }
  }

  fs.writeFileSync(
    path.join(consumerDir, 'package.json'),
    JSON.stringify({ name: 'valdevra-pack-consumer', private: true, type: 'module' }, null, 2),
    'utf8'
  );

  // Strict TypeScript config WITH allowImportingTsExtensions: false (default external consumer config!)
  fs.writeFileSync(
    path.join(consumerDir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          jsx: 'react-jsx',
          strict: true,
          skipLibCheck: false,
          noEmit: true,
        },
        include: ['smoke.ts', 'smoke-react.tsx'],
      },
      null,
      2
    ),
    'utf8'
  );

  fs.writeFileSync(
    path.join(consumerDir, 'smoke.ts'),
    `import type { VwfApplication } from '@valdevra/types';
import { createValdevraApp, createToken, v, ValdevraValidationError } from '@valdevra/core';
import { createFetchHandler, defineEndpoint, validateBody } from '@valdevra/server';
import { runValdevraCli } from '@valdevra/cli';

const Token = createToken<string>('greeting');
const app: VwfApplication = createValdevraApp({ config: { appName: 'pack-smoke' } });
app.container.registerValue(Token, 'hello-npm');
await app.start();
if (app.resolve(Token) !== 'hello-npm') throw new Error('DI failed');

const schema = v.object({ name: v.string().min(2) });
const ep = defineEndpoint({
  id: 'hello-ep',
  summary: 'Hello endpoint',
  method: 'POST',
  path: '/api/hello',
  requestSchema: schema,
  handler: ({ body }) => ({ ok: true, name: body.name }),
});
const handler = createFetchHandler({ endpoints: [ep] });
const res = await handler(
  new Request('https://example.test/api/hello', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Valdevra' }),
  })
);
if (res.status !== 201) throw new Error('Expected 201');
const mw = validateBody(schema);
if (typeof mw.name !== 'string') throw new Error('Middleware missing');
if (typeof ValdevraValidationError !== 'function') throw new Error('Error class missing');
if (typeof runValdevraCli !== 'function') throw new Error('CLI missing');
await app.stop();
console.log('PACK_SMOKE_OK');
`,
    'utf8'
  );

  fs.writeFileSync(
    path.join(consumerDir, 'smoke-react.tsx'),
    `import React from 'react';
import { ValdevraProvider, useService } from '@valdevra/react';
import { renderReactElementToSsrDocument } from '@valdevra/react/server';
import { createValdevraApp, createToken } from '@valdevra/core';

const Label = createToken<string>('label');
const app = createValdevraApp({ config: { appName: 'react-pack-smoke' } });
app.container.registerValue(Label, 'Pro');
await app.start();

function Badge() {
  const txt = useService(Label);
  return <span>{txt}</span>;
}

const html = renderReactElementToSsrDocument({
  title: 'Pack Test',
  element: (
    <ValdevraProvider app={app}>
      <Badge />
    </ValdevraProvider>
  ),
});
if (!html.includes('<span>Pro</span>')) throw new Error('React SSR failed');
await app.stop();
console.log('REACT_PACK_SMOKE_OK');
`,
    'utf8'
  );

  // 1. Verify TypeScript compilation against packed .d.ts with skipLibCheck: false and NodeNext!
  const tscBin = path.join(rootDir, 'node_modules', '.bin', 'tsc');
  execFileSync(fs.existsSync(tscBin) ? tscBin : 'tsc', ['-p', path.join(consumerDir, 'tsconfig.json')], {
    cwd: consumerDir,
    stdio: 'inherit',
  });

  // 2. Verify runtime execution of bundled dist/index.js & React SSR dist/server.js via Node + tsx
  const tsxBin = path.join(rootDir, 'node_modules', '.bin', 'tsx');
  const outTs = execFileSync(fs.existsSync(tsxBin) ? tsxBin : 'tsx', [path.join(consumerDir, 'smoke.ts')], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(outTs.includes('PACK_SMOKE_OK'));

  const outReact = execFileSync(fs.existsSync(tsxBin) ? tsxBin : 'tsx', [path.join(consumerDir, 'smoke-react.tsx')], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(outReact.includes('REACT_PACK_SMOKE_OK'));

  // 3. Verify compiled CLI bin.js works directly with plain node (no tsx!)
  const cliBin = path.join(consumerDir, 'node_modules', '@valdevra', 'cli', 'dist', 'bin.js');
  const cliVer = execFileSync(process.execPath, [cliBin, '--version'], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(cliVer.includes(expectedVersion));
  const cliDoctor = execFileSync(process.execPath, [cliBin, 'doctor'], {
    cwd: consumerDir,
    encoding: 'utf8',
  });
  assert.ok(cliDoctor.includes('12/12 checks passed'));

  // 4. Verify unpacked @valdevra/core & @valdevra/react tarballs bundle cleanly for browser without Node/SSR leaks
  const coreBrowserOut = await esbuild.build({
    entryPoints: [path.join(consumerDir, 'node_modules', '@valdevra', 'core', 'dist', 'index.js')],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  assert.ok(coreBrowserOut.outputFiles[0].text.length > 0);

  const reactBrowserOut = await esbuild.build({
    entryPoints: [path.join(consumerDir, 'node_modules', '@valdevra', 'react', 'dist', 'index.js')],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    external: ['react', 'react-dom', '@valdevra/core'],
    write: false,
    logLevel: 'silent',
  });
  assert.equal(/react-dom\/server|node:/.test(reactBrowserOut.outputFiles[0].text), false);

  // 5. Verify CommonJS require() interop on Node 22+
  const [majorNode] = process.versions.node.split('.').map(Number);
  if (majorNode >= 22) {
    const cjsOut = execFileSync(
      process.execPath,
      [
        '-e',
        `const { createRequire } = require('node:module'); const r = createRequire(${JSON.stringify(path.join(consumerDir, 'package.json'))}); const core = r('@valdevra/core'); if (typeof core.createValdevraApp !== 'function') process.exit(1); console.log('CJS_OK');`,
      ],
      { cwd: consumerDir, encoding: 'utf8' }
    );
    assert.ok(cjsOut.includes('CJS_OK'));
  }

  fs.rmSync(packRoot, { recursive: true, force: true });
  console.log('Verified npm tarballs & isolated consumer install:', JSON.stringify(packedFiles));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
