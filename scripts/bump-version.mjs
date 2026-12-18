import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGES = ['types', 'core', 'ai-core', 'ai-models', 'ai-agents', 'ai-memory', 'ai-protocols', 'ai-evals', 'react', 'server', 'cli'];
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-.]+)?(?:\+[0-9A-Za-z-.]+)?$/;

export function updateInternalPeerRanges(pkg, nextVersion) {
  const internalPackages = new Set(PACKAGES.map((name) => `@valdevra/${name}`));
  for (const name of Object.keys(pkg.peerDependencies ?? {})) {
    if (internalPackages.has(name)) pkg.peerDependencies[name] = `^${nextVersion}`;
  }
}

function main() {
  const nextVersion = process.argv[2]?.trim();
  if (!nextVersion || !SEMVER_RE.test(nextVersion)) {
    console.error('Usage: node scripts/bump-version.mjs <semver> (e.g. 1.0.1, 1.1.0, or 2.0.0)');
    process.exitCode = 1;
    return;
  }

  const major = nextVersion.split('.')[0];
  const sdkRange = `^${major}.0.0`;

  for (const name of PACKAGES) {
    const pkgPath = path.join(rootDir, 'packages', name, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.version = nextVersion;
    updateInternalPeerRanges(pkg, nextVersion);
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    console.log(`Updated ${pkg.name} -> ${nextVersion}`);
  }

  const runtimePath = path.join(rootDir, 'src', 'valdevra', 'runtime.ts');
  const runtimeSrc = fs.readFileSync(runtimePath, 'utf8')
    .replace(/export const VALDEVRA_SDK_VERSION = '[^']+';/, `export const VALDEVRA_SDK_VERSION = '${nextVersion}';`)
    .replace(/export const VALDEVRA_RELEASE = '[^']+';/, `export const VALDEVRA_RELEASE = '${nextVersion}';`);
  fs.writeFileSync(runtimePath, runtimeSrc, 'utf8');
  console.log(`Updated src/valdevra/runtime.ts -> ${nextVersion}`);

  const codegenPath = path.join(rootDir, 'src', 'valdevra', 'codegen.ts');
  const codegenSrc = fs.readFileSync(codegenPath, 'utf8')
    .replace(/const sdkVersion = spec\.sdkVersion \?\? '\^[^']+';/, `const sdkVersion = spec.sdkVersion ?? '${sdkRange}';`);
  fs.writeFileSync(codegenPath, codegenSrc, 'utf8');
  console.log(`Updated src/valdevra/codegen.ts sdkVersion default -> ${sdkRange}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
