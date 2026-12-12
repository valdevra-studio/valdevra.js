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
]);

const CORE_BASENAMES = new Set([...CORE_FILES].map((f) => f.replace(/\.ts$/, '')));

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function coreExternalPlugin() {
  return {
    name: 'valdevra-externalize-core',
    setup(build) {
      build.onResolve({ filter: /^\.\.?\/.*(\.ts)?$/ }, (args) => {
        const resolved = path.resolve(args.resolveDir, args.path);
        const rel = path.relative(path.join(rootDir, 'src', 'valdevra'), resolved).replace(/\\/g, '/');
        if (CORE_FILES.has(rel) || CORE_FILES.has(`${rel}.ts`)) {
          return { path: '@valdevra/core', external: true };
        }
        return null;
      });
    },
  };
}

function rewriteDtsImports(content, rewriteCoreToPkg) {
  let out = content;
  if (rewriteCoreToPkg) {
    out = out.replace(
      /(from\s+['"]|import\s*\(\s*['"])(\.\.?\/(?:[^'"]*\/)?)([a-zA-Z0-9_-]+)\.(?:ts|tsx|js)(['"])/g,
      (match, prefix, dirPart, base, quote) => {
        if (CORE_BASENAMES.has(base)) {
          return `${prefix}@valdevra/core${quote}`;
        }
        return `${prefix}${dirPart}${base}.js${quote}`;
      }
    );
  } else {
    out = out.replace(
      /(from\s+['"]|import\s*\(\s*['"])(\.\.?\/[^'"]+?)\.(?:ts|tsx)(['"])/g,
      '$1$2.js$3'
    );
  }
  return out;
}

function copyDtsTree(srcDir, destDir, rewriteCoreToPkg, filterFn = () => true) {
  if (!fs.existsSync(srcDir)) return;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDtsTree(srcPath, destPath, rewriteCoreToPkg, filterFn);
    } else if (entry.name.endsWith('.d.ts') && !entry.name.endsWith('.test.d.ts') && filterFn(srcPath)) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const raw = fs.readFileSync(srcPath, 'utf8');
      fs.writeFileSync(destPath, rewriteDtsImports(raw, rewriteCoreToPkg), 'utf8');
    }
  }
}

async function main() {
  const pkgNames = ['types', 'core', 'react', 'server', 'cli'];

  for (const name of pkgNames) {
    cleanDir(path.join(packagesDir, name, 'dist'));
    const rootLicense = path.join(rootDir, 'LICENSE');
    if (fs.existsSync(rootLicense)) {
      fs.copyFileSync(rootLicense, path.join(packagesDir, name, 'LICENSE'));
    }
  }

  fs.rmSync(tmpDtsDir, { recursive: true, force: true });
  const tscBin = path.join(rootDir, 'node_modules', '.bin', 'tsc');
  execFileSync(
    fs.existsSync(tscBin) ? tscBin : 'tsc',
    ['-p', 'tsconfig.packages.json', '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--outDir', tmpDtsDir],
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
      (p) => !p.endsWith('react.d.ts') && !p.endsWith('cli.d.ts') && !p.endsWith('audit.d.ts')
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/types/src/index.js';\n", 'utf8');
    fs.writeFileSync(path.join(distDir, 'index.js'), 'export {};\n', 'utf8');
  }

  // 2. @valdevra/core (zero external runtime deps, browser/edge/node portable)
  {
    const distDir = path.join(packagesDir, 'core', 'dist');
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'core', 'src', 'index.ts')],
      outfile: path.join(distDir, 'index.js'),
      bundle: true,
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
      (p) => !p.endsWith('react.d.ts') && !p.endsWith('cli.d.ts') && !p.endsWith('audit.d.ts')
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/core/src/index.js';\n", 'utf8');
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
      (p) => p.endsWith('react.d.ts') || p.endsWith('ssr.d.ts')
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
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'server', 'src'), path.join(distDir, 'packages', 'server', 'src'), true);
    copyDtsTree(
      dtsValdevraSrc,
      path.join(distDir, 'src', 'valdevra'),
      true,
      (p) => !p.endsWith('react.d.ts') && !p.endsWith('cli.d.ts') && !p.endsWith('audit.d.ts')
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/server/src/index.js';\n", 'utf8');
  }

  // 5. @valdevra/cli
  {
    const distDir = path.join(packagesDir, 'cli', 'dist');
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'cli', 'src', 'index.ts')],
      outfile: path.join(distDir, 'index.js'),
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      sourcemap: true,
      external: ['@valdevra/core', 'node:*'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    await esbuild.build({
      entryPoints: [path.join(packagesDir, 'cli', 'src', 'bin.ts')],
      outfile: path.join(distDir, 'bin.js'),
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      sourcemap: true,
      external: ['@valdevra/core', 'node:*'],
      plugins: [coreExternalPlugin()],
      logLevel: 'silent',
    });
    fs.chmodSync(path.join(distDir, 'bin.js'), 0o755);
    copyDtsTree(path.join(tmpDtsDir, 'packages', 'cli', 'src'), path.join(distDir, 'packages', 'cli', 'src'), true);
    copyDtsTree(
      dtsValdevraSrc,
      path.join(distDir, 'src', 'valdevra'),
      true,
      (p) => p.endsWith('cli.d.ts')
    );
    fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from './packages/cli/src/index.js';\n", 'utf8');
  }

  fs.rmSync(tmpDtsDir, { recursive: true, force: true });
  console.log('Built all 5 Valdevra.js Pro npm packages into packages/*/dist');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
