import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLISH_ORDER = ['types', 'core', 'ai-core', 'ai-models', 'ai-agents', 'ai-memory', 'ai-protocols', 'ai-evals', 'react', 'server', 'cli'];

function inferDistTag(version) {
  const dashIdx = version.indexOf('-');
  if (dashIdx === -1) return 'latest';
  const pre = version.slice(dashIdx + 1).split('.')[0]?.trim();
  return pre || 'next';
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const tagIdx = args.indexOf('--tag');
  const explicitTag = tagIdx >= 0 ? args[tagIdx + 1] : undefined;
  const provenance = process.env.GITHUB_ACTIONS === 'true';

  for (const name of PUBLISH_ORDER) {
    const pkgDir = path.join(rootDir, 'packages', name);
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    if (pkg.private) {
      throw new Error(`Refusing to publish private package ${pkg.name}`);
    }
    const tag = explicitTag && explicitTag !== 'auto' ? explicitTag : inferDistTag(pkg.version);
    const cmdArgs = ['publish', '--access', 'public', '--tag', tag];
    if (provenance) cmdArgs.push('--provenance');
    if (dryRun) cmdArgs.push('--dry-run');

    console.log(`Publishing ${pkg.name}@${pkg.version} (${cmdArgs.join(' ')})`);
    execFileSync('npm', cmdArgs, { cwd: pkgDir, stdio: 'inherit' });
  }
}

main();
