import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { execNpm } from './npm-cli.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporaryBundles = [
  '.tmp-core.mjs',
  '.tmp-core-signals.mjs',
  '.tmp-core-view.mjs',
  '.tmp-aicore.mjs',
  '.tmp-aimodels.mjs',
  '.tmp-aiagents.mjs',
  '.tmp-aimemory.mjs',
  '.tmp-aiprotocols.mjs',
  '.tmp-aievals.mjs',
  '.tmp-react.mjs',
];
const bundles = [
  { entry: 'packages/core/src/index.ts', output: '.tmp-core.mjs', minify: true },
  { entry: 'packages/core/src/signals.ts', output: '.tmp-core-signals.mjs', minify: true },
  { entry: 'packages/core/src/view.ts', output: '.tmp-core-view.mjs', minify: true },
  { entry: 'packages/ai-core/src/index.ts', output: '.tmp-aicore.mjs', external: ['@valdevra/core'] },
  {
    entry: 'packages/ai-models/src/index.ts',
    output: '.tmp-aimodels.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
  },
  {
    entry: 'packages/ai-agents/src/index.ts',
    output: '.tmp-aiagents.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
  },
  {
    entry: 'packages/ai-memory/src/index.ts',
    output: '.tmp-aimemory.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
  },
  {
    entry: 'packages/ai-protocols/src/index.ts',
    output: '.tmp-aiprotocols.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
  },
  {
    entry: 'packages/ai-evals/src/index.ts',
    output: '.tmp-aievals.mjs',
    external: ['@valdevra/core', '@valdevra/ai-core'],
  },
  { entry: 'packages/react/src/index.tsx', output: '.tmp-react.mjs', external: ['react'] },
];

function runNpm(args) {
  execNpm(args, { cwd: rootDir, stdio: 'inherit' });
}

try {
  runNpm(['run', 'build:packages']);
  runNpm(['run', 'link:workspaces']);
  runNpm(['run', 'typecheck:strict']);
  runNpm(['run', 'check:declarations']);

  for (const bundle of bundles) {
    await esbuild.build({
      entryPoints: [path.join(rootDir, bundle.entry)],
      bundle: true,
      platform: 'browser',
      format: 'esm',
      minify: bundle.minify ?? false,
      external: bundle.external ?? [],
      outfile: path.join(rootDir, bundle.output),
    });
  }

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
