import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scopeDir = path.join(rootDir, 'node_modules', '@valdevra');
const scopedInternalNames = [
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
];

fs.mkdirSync(scopeDir, { recursive: true });

for (const name of scopedInternalNames) {
  const packageDir = path.join(rootDir, 'packages', name);
  const linkPath = path.join(scopeDir, name);
  if (!fs.existsSync(packageDir)) throw new Error(`Workspace package not found: ${packageDir}`);

  fs.rmSync(linkPath, { recursive: true, force: true });
  fs.symlinkSync(packageDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}

// Clean up legacy scoped public symlink if present and link unscoped `valdevra`
fs.rmSync(path.join(scopeDir, 'valdevra'), { recursive: true, force: true });
const publicPkgDir = path.join(rootDir, 'packages', 'valdevra');
const publicLinkPath = path.join(rootDir, 'node_modules', 'valdevra');
if (!fs.existsSync(publicPkgDir)) throw new Error(`Workspace package not found: ${publicPkgDir}`);
fs.rmSync(publicLinkPath, { recursive: true, force: true });
fs.symlinkSync(publicPkgDir, publicLinkPath, process.platform === 'win32' ? 'junction' : 'dir');
