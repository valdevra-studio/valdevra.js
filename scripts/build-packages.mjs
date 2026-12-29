import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDtsDir = path.join(rootDir, '.tmp-dts');
const packagesDir = path.join(rootDir, 'packages');

const CORE_FILES = new Set([
  'runtime.ts',
  'signals.ts',
  'validator.ts',
  'di.ts',
  'config.ts',
  'env.ts',
  'telemetry.ts',
  'store.ts',
  'adapters.ts',
  'governance.ts',
  'view.ts',
  'viewInterop.ts',
  'form.ts',
  'compiler.ts',
  'styles.ts',
  'i18n.ts',
  'seoA11y.ts',
  'security.ts',
  'router.ts',
  'data.ts',
]);

const AI_CORE_FILES = new Set([
  'ai/types.ts',
  'ai/events.ts',
  'ai/models.ts',
  'ai/tools.ts',
  'ai/hitl.ts',
  'ai/toolExecutor.ts',
  'ai/context.ts',
  'ai/agents.ts',
  'ai/index.ts',
]);

const SERVER_FILES = new Set([
  'middleware.ts',
  'edgeHttp.ts',
  'jobs.ts',
  'repository.ts',
  'auth.ts',
  'ssr.ts',
  'streaming.ts',
  'openapi.ts',
  'codegen.ts',
  'analyzer.ts',
  'realtime.ts',
  'workflow.ts',
  'artifacts.ts',
  'cloudArtifacts.ts',
  'tenancy.ts',
  'deployers.ts',
  'graphql.ts',
  'rsc.ts',
  'staticRender.ts',
  'testHttp.ts',
  'storage.ts',
]);

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function externalizePkgPlugin(options = { core: true, aiCore: false, server: false }) {
  return {
    name: 'valdevra-externalize-packages',
    setup(build) {
      build.onResolve({ filter: /^\.\.?\/.*(\.ts)?$/ }, (args) => {
        const resolved = path.resolve(args.resolveDir, args.path);
        const rel = path.relative(path.join(rootDir, 'src', 'valdevra'), resolved).replace(/\\/g, '/');
        const withTs = rel.endsWith('.ts') ? rel : `${rel}.ts`;
        if (options.core && (CORE_FILES.has(rel) || CORE_FILES.has(withTs))) {
          return { path: '@valdevra/core', external: true };
        }
        if (options.server && (SERVER_FILES.has(rel) || SERVER_FILES.has(withTs))) {
          return { path: '@valdevra/server', external: true };
        }
        if (options.aiCore && (AI_CORE_FILES.has(rel) || AI_CORE_FILES.has(withTs))) {
          return { path: '@valdevra/ai-core', external: true };
        }
        return null;
      });
    },
  };
}

function coreExternalPlugin() {
  return externalizePkgPlugin({ core: true, aiCore: false, server: false });
}

function rewriteDtsImports(content, srcDtsFilePath, options = { core: false, aiCore: false, server: false }) {
  const valdevraDtsRoot = path.join(tmpDtsDir, 'src', 'valdevra');
  return content.replace(
    /(from\s+['"]|import\s*\(\s*['"])(\.\.?\/[^'"]+?)\.(?:ts|tsx|js)(['"])/g,
    (match, prefix, importNoExt, quote) => {
      const resolvedNoExt = path.resolve(path.dirname(srcDtsFilePath), importNoExt);
      const rel = path.relative(valdevraDtsRoot, resolvedNoExt).replace(/\\/g, '/');
      const withTs = `${rel}.ts`;
      if (options.core && CORE_FILES.has(withTs)) {
        return `${prefix}@valdevra/core${quote}`;
      }
      if (options.server && SERVER_FILES.has(withTs)) {
        return `${prefix}@valdevra/server${quote}`;
      }
      if (options.aiCore && AI_CORE_FILES.has(withTs)) {
        return `${prefix}@valdevra/ai-core${quote}`;
      }
      return `${prefix}${importNoExt}.js${quote}`;
    }
  );
}

function copyDtsTree(srcDir, destDir, rewriteOptsOrBool, filterFn = () => true) {
  if (!fs.existsSync(srcDir)) return;
  const rewriteOpts =
    typeof rewriteOptsOrBool === 'boolean'
      ? { core: rewriteOptsOrBool, aiCore: false }
      : rewriteOptsOrBool;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDtsTree(srcPath, destPath, rewriteOpts, filterFn);
    } else if (entry.name.endsWith('.d.ts') && !entry.name.endsWith('.test.d.ts') && filterFn(srcPath)) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const raw = fs.readFileSync(srcPath, 'utf8');
      fs.writeFileSync(destPath, rewriteDtsImports(raw, srcPath, rewriteOpts), 'utf8');
    }
  }
}

async function main() {
  const pkgNames = ['types', 'core', 'ai-core', 'ai-models', 'ai-agents', 'ai-memory', 'ai-protocols', 'ai-evals', 'react', 'server', 'cli', 'valdevra'];

  const rootLicense = path.join(rootDir, 'LICENSE');
  if (!fs.existsSync(rootLicense)) {
    throw new Error(`Missing required root LICENSE file at ${rootLicense}`);
  }

  for (const name of pkgNames) {
    cleanDir(path.join(packagesDir, name, 'dist'));
    fs.copyFileSync(rootLicense, path.join(packagesDir, name, 'LICENSE'));
  }

  fs.rmSync(tmpDtsDir, { recursive: true, force: true });
  try {
  const tscEntry = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tscEntry)) {
    throw new Error(`Missing TypeScript compiler entrypoint at ${tscEntry}`);
  }
  execFileSync(
    process.execPath,
    [tscEntry, '-p', 'tsconfig.packages.json', '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--outDir', tmpDtsDir],
    { cwd: rootDir, stdio: 'inherit' }
  );

  const dtsValdevraSrc = path.join(tmpDtsDir, 'src', 'valdevra');

  // 1. @valdevra/types
  {
    const distDir = path.join(packagesDir, 'types', 'dist');
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'types', 'src'), path.join(distDir, 'packages', 'types', 'src'), false);
    copyDtsTree(
      dtsValdevraSrc,
      path.join(distDir, 'src', 'valdevra'),
      false,
      (p) => !p.endsWith('react.d.ts') && !p.endsWith('rscClient.d.ts') && !p.endsWith('cli.d.ts') && !p.endsWith('audit.d.ts')
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/types/src/index.js';\n", 'utf8');
    fs.writeFileSync(path.join(distDir, 'index.js'), 'export {};\n', 'utf8');
  }

  // 2. @valdevra/core (zero external runtime deps, browser/edge/node portable, granular subpaths)
  {
    const distDir = path.join(packagesDir, 'core', 'dist');
    const coreSubpaths = [
      'index',
      'adapters',
      'signals',
      'validator',
      'di',
      'runtime',
      'store',
      'telemetry',
      'governance',
      'view',
      'ui',
      'form',
      'compiler',
      'styles',
      'i18n',
      'seo',
      'security',
      'testing',
      'config',
      'router',
      'data',
      'integrations',
    ];
    await esbuild.build({
      entryPoints: coreSubpaths.map((sub) => path.join(packagesDir, 'core', 'src', `${sub}.ts`)),
      outdir: distDir,
      outbase: path.join(packagesDir, 'core', 'src'),
      bundle: true,
      splitting: true,
      chunkNames: 'chunks/[name]-[hash]',
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      sourcemap: true,
      logLevel: 'silent',
    });
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'core', 'src'), path.join(distDir, 'packages', 'core', 'src'), false);
    copyDtsTree(
      dtsValdevraSrc,
      path.join(distDir, 'src', 'valdevra'),
      false,
      (p) => !p.endsWith('react.d.ts') && !p.endsWith('rscClient.d.ts') && !p.endsWith('cli.d.ts') && !p.endsWith('audit.d.ts') && !p.includes(`${path.sep}ai${path.sep}`)
    );
    for (const sub of coreSubpaths) {
      fs.writeFileSync(path.join(distDir, `${sub}.d.ts`), `export * from './packages/core/src/${sub}.js';\n`, 'utf8');
    }
  }

  // 3. @valdevra/react (root '.' browser-safe; './server' isolates react-dom/server)
  {
    const distDir = path.join(packagesDir, 'react', 'dist');
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'react', 'src', 'index.tsx')],
      outfile: path.join(distDir, 'index.js'),
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      jsx: 'automatic',
      sourcemap: true,
      external: ['react', 'react-dom', '@valdevra/core'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'react', 'src', 'server.tsx')],
      outfile: path.join(distDir, 'server.js'),
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      jsx: 'automatic',
      sourcemap: true,
      external: ['react', 'react-dom', 'react-dom/server', '@valdevra/core'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'react', 'src'), path.join(distDir, 'packages', 'react', 'src'), true);
    copyDtsTree(
      dtsValdevraSrc,
      path.join(distDir, 'src', 'valdevra'),
      true,
      (p) => p.endsWith('react.d.ts') || p.endsWith('ssr.d.ts') || p.endsWith('rscClient.d.ts') || p.endsWith('rsc.d.ts')
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/react/src/index.js';\n", 'utf8');
    fs.writeFileSync(path.join(distDir, 'server.d.ts'), "export * from './packages/react/src/server.js';\n", 'utf8');
  }

  // 4. @valdevra/server
  {
    const distDir = path.join(packagesDir, 'server', 'dist');
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'server', 'src', 'index.ts')],
      outfile: path.join(distDir, 'index.js'),
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      sourcemap: true,
      external: ['@valdevra/core', 'express', 'ws', 'node:*'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'server', 'src', 'adapters.ts')],
      outfile: path.join(distDir, 'adapters.js'),
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      sourcemap: true,
      external: ['@valdevra/core', 'express', 'ws', 'node:*'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'server', 'src'), path.join(distDir, 'packages', 'server', 'src'), true);
    copyDtsTree(
      dtsValdevraSrc,
      path.join(distDir, 'src', 'valdevra'),
      true,
      (p) => !p.endsWith('react.d.ts') && !p.endsWith('cli.d.ts') && !p.endsWith('audit.d.ts') && !p.includes(`${path.sep}ai${path.sep}`)
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/server/src/index.js';\n", 'utf8');
    fs.writeFileSync(path.join(distDir, 'adapters.d.ts'), "export * from './packages/server/src/adapters.js';\n", 'utf8');
  }

  // 5. @valdevra/cli (externalizes @valdevra/core & @valdevra/server, splits shared bin/index)
  {
    const distDir = path.join(packagesDir, 'cli', 'dist');
    const cliPlugins = [externalizePkgPlugin({ core: true, server: true, aiCore: false })];
    await esbuild.build({
      entryPoints: [
        path.join(packagesDir, 'cli', 'src', 'index.ts'),
        path.join(packagesDir, 'cli', 'src', 'bin.ts'),
      ],
      outdir: distDir,
      outbase: path.join(packagesDir, 'cli', 'src'),
      bundle: true,
      splitting: true,
      chunkNames: 'chunks/[name]-[hash]',
      format: 'esm',
      platform: 'node',
      target: 'node20',
      sourcemap: true,
      external: ['@valdevra/core', '@valdevra/server', 'node:*'],
      plugins: cliPlugins,
      logLevel: 'silent',
    });
    fs.chmodSync(path.join(distDir, 'bin.js'), 0o755);
    const cliDtsOpts = { core: true, server: true, aiCore: false };
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'cli', 'src'), path.join(distDir, 'packages', 'cli', 'src'), cliDtsOpts);
    copyDtsTree(
      dtsValdevraSrc,
      path.join(distDir, 'src', 'valdevra'),
      cliDtsOpts,
      (p) => p.endsWith('cli.d.ts') || p.endsWith('audit.d.ts') || p.endsWith('benchmarks.d.ts')
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/cli/src/index.js';\n", 'utf8');
  }

  // 6. @valdevra/ai-core (zero runtime deps, externalizes @valdevra/core, browser/edge/node portable)
  {
    const distDir = path.join(packagesDir, 'ai-core', 'dist');
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'ai-core', 'src', 'index.ts')],
      outfile: path.join(distDir, 'index.js'),
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      sourcemap: true,
      external: ['@valdevra/core'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'ai-core', 'src', 'contracts.ts')],
      outfile: path.join(distDir, 'contracts.js'),
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      sourcemap: true,
      external: ['@valdevra/core'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'ai-core', 'src', 'tools.ts')],
      outfile: path.join(distDir, 'tools.js'),
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      sourcemap: true,
      external: ['@valdevra/core'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'ai-core', 'src'), path.join(distDir, 'packages', 'ai-core', 'src'), true);
    copyDtsTree(
      path.join(dtsValdevraSrc, 'ai'),
      path.join(distDir, 'src', 'valdevra', 'ai'),
      true,
      (p) =>
        !p.includes(`${path.sep}ai${path.sep}models${path.sep}`) &&
        !p.includes(`${path.sep}ai${path.sep}agents${path.sep}`) &&
        !p.includes(`${path.sep}ai${path.sep}memory${path.sep}`) &&
        !p.includes(`${path.sep}ai${path.sep}protocols${path.sep}`) &&
        !p.includes(`${path.sep}ai${path.sep}evals${path.sep}`)
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/ai-core/src/index.js';\n", 'utf8');
    fs.writeFileSync(path.join(distDir, 'contracts.d.ts'), "export * from './packages/ai-core/src/contracts.js';\n", 'utf8');
    fs.writeFileSync(path.join(distDir, 'tools.d.ts'), "export * from './packages/ai-core/src/tools.js';\n", 'utf8');
  }

  // 7. @valdevra/ai-models (zero runtime deps, externalizes @valdevra/core & @valdevra/ai-core, browser/edge/node portable)
  {
    const distDir = path.join(packagesDir, 'ai-models', 'dist');
    const subpaths = ['index', 'openai', 'anthropic', 'gemini', 'ollama', 'router'];
    for (const sub of subpaths) {
      await esbuild.build({
        entryPoints: [path.join(packagesDir, 'ai-models', 'src', `${sub}.ts`)],
        outfile: path.join(distDir, `${sub}.js`),
        bundle: true,
        format: 'esm',
        platform: 'neutral',
        mainFields: ['module', 'main'],
        target: 'es2022',
        sourcemap: true,
        external: ['@valdevra/core', '@valdevra/ai-core'],
        plugins: [externalizePkgPlugin({ core: true, aiCore: true })],
        logLevel: 'silent',
      });
    }
    const rewriteBoth = { core: true, aiCore: true };
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'ai-models', 'src'), path.join(distDir, 'packages', 'ai-models', 'src'), rewriteBoth);
    copyDtsTree(path.join(dtsValdevraSrc, 'ai', 'models'), path.join(distDir, 'src', 'valdevra', 'ai', 'models'), rewriteBoth);
    for (const sub of subpaths) {
      fs.writeFileSync(path.join(distDir, `${sub}.d.ts`), `export * from './packages/ai-models/src/${sub}.js';\n`, 'utf8');
    }
  }

  // 8. @valdevra/ai-agents (zero runtime deps, externalizes @valdevra/core & @valdevra/ai-core, browser/edge/node portable)
  {
    const distDir = path.join(packagesDir, 'ai-agents', 'dist');
    const subpaths = ['index', 'session', 'planner', 'runner', 'orchestration'];
    for (const sub of subpaths) {
      await esbuild.build({
        entryPoints: [path.join(packagesDir, 'ai-agents', 'src', `${sub}.ts`)],
        outfile: path.join(distDir, `${sub}.js`),
        bundle: true,
        format: 'esm',
        platform: 'neutral',
        mainFields: ['module', 'main'],
        target: 'es2022',
        sourcemap: true,
        external: ['@valdevra/core', '@valdevra/ai-core'],
        plugins: [externalizePkgPlugin({ core: true, aiCore: true })],
        logLevel: 'silent',
      });
    }
    const rewriteBoth = { core: true, aiCore: true };
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'ai-agents', 'src'), path.join(distDir, 'packages', 'ai-agents', 'src'), rewriteBoth);
    copyDtsTree(path.join(dtsValdevraSrc, 'ai', 'agents'), path.join(distDir, 'src', 'valdevra', 'ai', 'agents'), rewriteBoth);
    for (const sub of subpaths) {
      fs.writeFileSync(path.join(distDir, `${sub}.d.ts`), `export * from './packages/ai-agents/src/${sub}.js';\n`, 'utf8');
    }
  }

  // 9. @valdevra/ai-memory (zero runtime deps, externalizes @valdevra/core & @valdevra/ai-core, browser/edge/node portable)
  {
    const distDir = path.join(packagesDir, 'ai-memory', 'dist');
    const subpaths = ['index', 'rag', 'artifacts', 'tools'];
    for (const sub of subpaths) {
      await esbuild.build({
        entryPoints: [path.join(packagesDir, 'ai-memory', 'src', `${sub}.ts`)],
        outfile: path.join(distDir, `${sub}.js`),
        bundle: true,
        format: 'esm',
        platform: 'neutral',
        mainFields: ['module', 'main'],
        target: 'es2022',
        sourcemap: true,
        external: ['@valdevra/core', '@valdevra/ai-core'],
        plugins: [externalizePkgPlugin({ core: true, aiCore: true })],
        logLevel: 'silent',
      });
    }
    const rewriteBoth = { core: true, aiCore: true };
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'ai-memory', 'src'), path.join(distDir, 'packages', 'ai-memory', 'src'), rewriteBoth);
    copyDtsTree(path.join(dtsValdevraSrc, 'ai', 'memory'), path.join(distDir, 'src', 'valdevra', 'ai', 'memory'), rewriteBoth);
    copyDtsTree(dtsValdevraSrc, path.join(distDir, 'src', 'valdevra'), rewriteBoth, (p) => p.endsWith('artifacts.d.ts'));
    for (const sub of subpaths) {
      fs.writeFileSync(path.join(distDir, `${sub}.d.ts`), `export * from './packages/ai-memory/src/${sub}.js';\n`, 'utf8');
    }
  }

  // 10. @valdevra/ai-protocols (zero runtime deps, externalizes @valdevra/core & @valdevra/ai-core, browser/edge/node portable)
  {
    const distDir = path.join(packagesDir, 'ai-protocols', 'dist');
    const subpaths = ['index', 'mcp', 'openapi', 'a2a'];
    for (const sub of subpaths) {
      await esbuild.build({
        entryPoints: [path.join(packagesDir, 'ai-protocols', 'src', `${sub}.ts`)],
        outfile: path.join(distDir, `${sub}.js`),
        bundle: true,
        format: 'esm',
        platform: 'neutral',
        mainFields: ['module', 'main'],
        target: 'es2022',
        sourcemap: true,
        external: ['@valdevra/core', '@valdevra/ai-core'],
        plugins: [externalizePkgPlugin({ core: true, aiCore: true })],
        logLevel: 'silent',
      });
    }
    const rewriteBoth = { core: true, aiCore: true };
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'ai-protocols', 'src'), path.join(distDir, 'packages', 'ai-protocols', 'src'), rewriteBoth);
    copyDtsTree(path.join(dtsValdevraSrc, 'ai', 'protocols'), path.join(distDir, 'src', 'valdevra', 'ai', 'protocols'), rewriteBoth);
    for (const sub of subpaths) {
      fs.writeFileSync(path.join(distDir, `${sub}.d.ts`), `export * from './packages/ai-protocols/src/${sub}.js';\n`, 'utf8');
    }
  }

  // 11. @valdevra/ai-evals (zero runtime deps, externalizes @valdevra/core & @valdevra/ai-core, browser/edge/node portable)
  {
    const distDir = path.join(packagesDir, 'ai-evals', 'dist');
    const subpaths = ['index', 'observability', 'guardrails', 'replay', 'eval'];
    for (const sub of subpaths) {
      await esbuild.build({
        entryPoints: [path.join(packagesDir, 'ai-evals', 'src', `${sub}.ts`)],
        outfile: path.join(distDir, `${sub}.js`),
        bundle: true,
        format: 'esm',
        platform: 'neutral',
        mainFields: ['module', 'main'],
        target: 'es2022',
        sourcemap: true,
        external: ['@valdevra/core', '@valdevra/ai-core'],
        plugins: [externalizePkgPlugin({ core: true, aiCore: true })],
        logLevel: 'silent',
      });
    }
    const rewriteBoth = { core: true, aiCore: true };
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'ai-evals', 'src'), path.join(distDir, 'packages', 'ai-evals', 'src'), rewriteBoth);
    copyDtsTree(path.join(dtsValdevraSrc, 'ai', 'evals'), path.join(distDir, 'src', 'valdevra', 'ai', 'evals'), rewriteBoth);
    for (const sub of subpaths) {
      fs.writeFileSync(path.join(distDir, `${sub}.d.ts`), `export * from './packages/ai-evals/src/${sub}.js';\n`, 'utf8');
    }
  }

  // 12. valdevra (single unified public package preserving modular subpaths & shared runtime)
  {
    const srcDir = path.join(packagesDir, 'valdevra', 'src');
    const distDir = path.join(packagesDir, 'valdevra', 'dist');
    const portableSubpaths = [
      'index',
      'core',
      'adapters',
      'signals',
      'validator',
      'di',
      'runtime',
      'store',
      'telemetry',
      'governance',
      'view',
      'ui',
      'form',
      'compiler',
      'styles',
      'i18n',
      'seo',
      'security',
      'testing',
      'config',
      'router',
      'data',
      'integrations',
      'ai/index',
      'ai/core',
      'ai/models',
      'ai/agents',
      'ai/memory',
      'ai/protocols',
      'ai/evals',
      'react/index',
    ];

    // Group A: All portable browser/edge/node ESM entries in one splitting build so they share one signal graph & runtime
    await esbuild.build({
      entryPoints: portableSubpaths.map((sub) => {
        const ext = sub === 'react/index' ? '.tsx' : '.ts';
        return path.join(srcDir, `${sub}${ext}`);
      }),
      outdir: distDir,
      outbase: srcDir,
      bundle: true,
      splitting: true,
      chunkNames: 'chunks/[name]-[hash]',
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      jsx: 'automatic',
      sourcemap: true,
      external: ['react', 'react-dom'],
      logLevel: 'silent',
    });

    // Helper for Group B: rewrite internal CORE/SERVER module imports to relative dist paths (zero @valdevra/* leaks)
    const unifiedRelativePlugin = ({ corePath, serverPath } = {}) => ({
      name: 'valdevra-unified-relative',
      setup(build) {
        build.onResolve({ filter: /^\.\.?\/.*(\.ts)?$/ }, (args) => {
          const resolved = path.resolve(args.resolveDir, args.path);
          const rel = path.relative(path.join(rootDir, 'src', 'valdevra'), resolved).replace(/\\/g, '/');
          const withTs = rel.endsWith('.ts') ? rel : `${rel}.ts`;
          if (corePath && (CORE_FILES.has(rel) || CORE_FILES.has(withTs))) {
            return { path: corePath, external: true };
          }
          if (serverPath && (SERVER_FILES.has(rel) || SERVER_FILES.has(withTs))) {
            return { path: serverPath, external: true };
          }
          return null;
        });
      },
    });

    // Group B1: React SSR entry (isolates react-dom/server)
    await esbuild.build({
      entryPoints: [path.join(srcDir, 'react', 'server.tsx')],
      outfile: path.join(distDir, 'react', 'server.js'),
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      target: 'es2022',
      jsx: 'automatic',
      sourcemap: true,
      external: ['react', 'react-dom', 'react-dom/server', '../index.js'],
      plugins: [unifiedRelativePlugin({ corePath: '../index.js' })],
      logLevel: 'silent',
    });

    // Group B2: Node/Server entries (rewrite CORE_FILES -> ../index.js; bundle SERVER_FILES internally)
    for (const sub of ['server/index', 'server/adapters']) {
      await esbuild.build({
        entryPoints: [path.join(srcDir, `${sub}.ts`)],
        outfile: path.join(distDir, `${sub}.js`),
        bundle: true,
        format: 'esm',
        platform: 'node',
        target: 'node20',
        sourcemap: true,
        external: ['../index.js', 'express', 'ws', 'node:*'],
        plugins: [unifiedRelativePlugin({ corePath: '../index.js' })],
        logLevel: 'silent',
      });
    }

    // Group B3: CLI entry (rewrites CORE_FILES -> ../index.js and SERVER_FILES -> ../server/index.js) + thin executable bin.js
    await esbuild.build({
      entryPoints: [path.join(srcDir, 'cli', 'index.ts')],
      outfile: path.join(distDir, 'cli', 'index.js'),
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      sourcemap: true,
      external: ['../index.js', '../server/index.js', 'node:*'],
      plugins: [unifiedRelativePlugin({ corePath: '../index.js', serverPath: '../server/index.js' })],
      logLevel: 'silent',
    });
    fs.mkdirSync(path.join(distDir, 'cli'), { recursive: true });
    fs.writeFileSync(
      path.join(distDir, 'cli', 'bin.js'),
      "#!/usr/bin/env node\nimport { runValdevraCli } from './index.js';\n\nconst exitCode = await runValdevraCli(process.argv.slice(2));\nprocess.exitCode = exitCode;\n",
      'utf8'
    );
    fs.chmodSync(path.join(distDir, 'cli', 'bin.js'), 0o755);

    // Group C: Types entry
    fs.writeFileSync(path.join(distDir, 'types.js'), 'export {};\n', 'utf8');

    // Copy full .d.ts trees with zero @valdevra/* imports so NodeNext + skipLibCheck: false passes cleanly
    const noRewrite = { core: false, aiCore: false, server: false };
    for (const internalPkg of [
      'types',
      'core',
      'ai-core',
      'ai-models',
      'ai-agents',
      'ai-memory',
      'ai-protocols',
      'ai-evals',
      'react',
      'server',
      'cli',
      'valdevra',
    ]) {
      copyDtsTree(
        path.join(tmpDtsDir, 'packages', internalPkg, 'src'),
        path.join(distDir, 'packages', internalPkg, 'src'),
        noRewrite
      );
    }
    copyDtsTree(dtsValdevraSrc, path.join(distDir, 'src', 'valdevra'), noRewrite);

    const allDtsSubpaths = [
      ...portableSubpaths,
      'types',
      'react/server',
      'server/index',
      'server/adapters',
      'cli/index',
    ];
    for (const sub of allDtsSubpaths) {
      const target = path.posix.relative(path.posix.dirname(sub), `packages/valdevra/src/${sub}.js`);
      const relImport = target.startsWith('.') ? target : `./${target}`;
      const dtsPath = path.join(distDir, `${sub}.d.ts`);
      fs.mkdirSync(path.dirname(dtsPath), { recursive: true });
      fs.writeFileSync(dtsPath, `export * from '${relImport}';\n`, 'utf8');
    }
  }

  } finally {
    fs.rmSync(tmpDtsDir, { recursive: true, force: true });
  }
  console.log(`Built unified valdevra and ${pkgNames.length - 1} internal workspace packages into packages/*/dist`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
