import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { execNpm } from './npm-cli.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coreEntries = [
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
const temporaryBundles = [
  ...coreEntries.map((entry) => `.tmp-core-${entry}.mjs`),
  '.tmp-aicore.mjs',
  '.tmp-aimodels.mjs',
  '.tmp-aiagents.mjs',
  '.tmp-aimemory.mjs',
  '.tmp-aiprotocols.mjs',
  '.tmp-aievals.mjs',
  '.tmp-react.mjs',
  '.tmp-unified-index.mjs',
  '.tmp-unified-view.mjs',
  '.tmp-unified-ui.mjs',
  '.tmp-unified-ai.mjs',
  '.tmp-unified-react.mjs',
];
const bundles = [
  ...coreEntries.map((entry) => ({
    name: entry === 'index' ? '@valdevra/core' : `@valdevra/core/${entry}`,
    entry: `packages/core/src/${entry}.ts`,
    output: `.tmp-core-${entry}.mjs`,
    minify: true,
    maxMinBytes: entry === 'index' ? 460 * 1024 : entry === 'testing' ? 92 * 1024 : 90 * 1024,
    maxGzipBytes: entry === 'index' ? 150 * 1024 : 32 * 1024,
  })),
  {
    name: '@valdevra/ai-core',
    entry: 'packages/ai-core/src/index.ts',
    output: '.tmp-aicore.mjs',
    external: ['@valdevra/core'],
    minify: true,
    maxMinBytes: 120 * 1024,
    maxGzipBytes: 40 * 1024,
  },
  {
    name: '@valdevra/ai-models',
    entry: 'packages/ai-models/src/index.ts',
    output: '.tmp-aimodels.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
    minify: true,
    maxMinBytes: 120 * 1024,
    maxGzipBytes: 40 * 1024,
  },
  {
    name: '@valdevra/ai-agents',
    entry: 'packages/ai-agents/src/index.ts',
    output: '.tmp-aiagents.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
    minify: true,
    maxMinBytes: 120 * 1024,
    maxGzipBytes: 40 * 1024,
  },
  {
    name: '@valdevra/ai-memory',
    entry: 'packages/ai-memory/src/index.ts',
    output: '.tmp-aimemory.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
    minify: true,
    maxMinBytes: 120 * 1024,
    maxGzipBytes: 40 * 1024,
  },
  {
    name: '@valdevra/ai-protocols',
    entry: 'packages/ai-protocols/src/index.ts',
    output: '.tmp-aiprotocols.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
    minify: true,
    maxMinBytes: 160 * 1024,
    maxGzipBytes: 50 * 1024,
  },
  {
    name: '@valdevra/ai-evals',
    entry: 'packages/ai-evals/src/index.ts',
    output: '.tmp-aievals.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
    minify: true,
    maxMinBytes: 120 * 1024,
    maxGzipBytes: 40 * 1024,
  },
  {
    name: '@valdevra/react',
    entry: 'packages/react/src/index.tsx',
    output: '.tmp-react.mjs',
    external: ['react'],
    minify: true,
    maxMinBytes: 90 * 1024,
    maxGzipBytes: 32 * 1024,
  },
  {
    name: 'valdevra',
    entry: 'packages/valdevra/src/index.ts',
    output: '.tmp-unified-index.mjs',
    minify: true,
    forbidValdevraExternal: true,
    maxMinBytes: 460 * 1024,
    maxGzipBytes: 150 * 1024,
  },
  {
    name: 'valdevra/view',
    entry: 'packages/valdevra/src/view.ts',
    output: '.tmp-unified-view.mjs',
    minify: true,
    forbidValdevraExternal: true,
    maxMinBytes: 90 * 1024,
    maxGzipBytes: 32 * 1024,
  },
  {
    name: 'valdevra/ui',
    entry: 'packages/valdevra/src/ui.ts',
    output: '.tmp-unified-ui.mjs',
    minify: true,
    forbidValdevraExternal: true,
    maxMinBytes: 90 * 1024,
    maxGzipBytes: 32 * 1024,
  },
  {
    name: 'valdevra/ai',
    entry: 'packages/valdevra/src/ai/index.ts',
    output: '.tmp-unified-ai.mjs',
    minify: true,
    forbidValdevraExternal: true,
    maxMinBytes: 340 * 1024,
    maxGzipBytes: 110 * 1024,
  },
  {
    name: 'valdevra/react',
    entry: 'packages/valdevra/src/react/index.tsx',
    output: '.tmp-unified-react.mjs',
    external: ['react', 'react-dom'],
    minify: true,
    forbidValdevraExternal: true,
    maxMinBytes: 140 * 1024,
    maxGzipBytes: 48 * 1024,
  },
];

function findNodeBuiltinImports(metafile) {
  const hits = [];
  for (const outputMeta of Object.values(metafile?.outputs ?? {})) {
    for (const imp of outputMeta.imports ?? []) {
      if (imp.path.startsWith('node:')) {
        hits.push(`${imp.kind}:${imp.path}`);
      }
    }
  }
  return hits;
}

function findValdevraExternalImports(metafile) {
  const hits = [];
  for (const outputMeta of Object.values(metafile?.outputs ?? {})) {
    for (const imp of outputMeta.imports ?? []) {
      if (imp.path === 'valdevra' || imp.path.startsWith('valdevra/') || imp.path.startsWith('@valdevra/')) {
        hits.push(`${imp.kind}:${imp.path}`);
      }
    }
  }
  return hits;
}

function runNpm(args) {
  execNpm(args, { cwd: rootDir, stdio: 'inherit' });
}

try {
  runNpm(['run', 'build:packages']);
  runNpm(['run', 'link:workspaces']);
  runNpm(['run', 'typecheck:strict']);
  runNpm(['run', 'check:declarations']);

  let maxSubpathMinBytes = 0;
  let coreRootMetrics = null;

  for (const bundle of bundles) {
    const outPath = path.join(rootDir, bundle.output);
    const buildResult = await esbuild.build({
      entryPoints: [path.join(rootDir, bundle.entry)],
      bundle: true,
      platform: 'browser',
      format: 'esm',
      minify: bundle.minify ?? false,
      external: bundle.external ?? [],
      metafile: true,
      outfile: outPath,
    });

    const nodeImports = findNodeBuiltinImports(buildResult.metafile);
    if (nodeImports.length > 0) {
      throw new Error(
        `Browser ESM bundle ${bundle.name} leaked Node builtin imports (${nodeImports.join(', ')}).`
      );
    }

    if (bundle.forbidValdevraExternal) {
      const valdevraImports = findValdevraExternalImports(buildResult.metafile);
      if (valdevraImports.length > 0) {
        throw new Error(
          `Unified browser ESM bundle ${bundle.name} leaked external valdevra/@valdevra/* imports (${valdevraImports.join(', ')}).`
        );
      }
    }

    const code = fs.readFileSync(outPath, 'utf8');

    const minBytes = Buffer.byteLength(code, 'utf8');
    const gzipBytes = zlib.gzipSync(code, { level: 9 }).byteLength;
    if (minBytes > bundle.maxMinBytes) {
      throw new Error(
        `Browser ESM bundle ${bundle.name} exceeded minified budget (${minBytes} B > ${bundle.maxMinBytes} B).`
      );
    }
    if (gzipBytes > bundle.maxGzipBytes) {
      throw new Error(
        `Browser ESM bundle ${bundle.name} exceeded gzip budget (${gzipBytes} B > ${bundle.maxGzipBytes} B).`
      );
    }

    if (bundle.name === '@valdevra/core') {
      coreRootMetrics = { minBytes, gzipBytes };
    } else if (bundle.name.startsWith('@valdevra/core/')) {
      maxSubpathMinBytes = Math.max(maxSubpathMinBytes, minBytes);
    }
  }

  console.log(
    `Verified ${bundles.length} browser ESM bundles (0 node:* imports; valdevra zero external valdevra/@valdevra/* leaks; @valdevra/core root ${(coreRootMetrics.minBytes / 1024).toFixed(2)} KB min / ${(coreRootMetrics.gzipBytes / 1024).toFixed(2)} KB gz; max core subpath ${(maxSubpathMinBytes / 1024).toFixed(2)} KB min).`
  );

  const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
  const hasDefaultTypeStripping =
    nodeMajor >= 24 || (nodeMajor === 23 && nodeMinor >= 6) || (nodeMajor === 22 && nodeMinor >= 18);
  const testArgs = hasDefaultTypeStripping
    ? ['--test', path.join(rootDir, 'src', 'valdevra', 'valdevra.test.ts')]
    : ['--import', 'tsx', '--test', path.join(rootDir, 'src', 'valdevra', 'valdevra.test.ts')];
  execFileSync(process.execPath, testArgs, {
    cwd: rootDir,
    stdio: 'inherit',
  });
  console.log('Compatibility checks passed: workspace types, declarations, browser bundles, and root tests.');
} finally {
  for (const bundle of temporaryBundles) {
    fs.rmSync(path.join(rootDir, bundle), { force: true });
  }
}
