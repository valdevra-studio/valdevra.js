import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const paths = [
  'dist',
  '.server.mjs',
  '.server.mjs.map',
  'server.js',
  '.tmp-dts',
  '.tmp-pack',
  ...fs.readdirSync(path.join(rootDir, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join('packages', entry.name, 'dist')),
];

for (const relativePath of paths) {
  fs.rmSync(path.join(rootDir, relativePath), { recursive: true, force: true });
}

const scriptsDir = path.join(rootDir, 'scripts');
if (fs.existsSync(scriptsDir)) {
  for (const entry of fs.readdirSync(scriptsDir)) {
    if (
      entry.startsWith('.docs-example-') ||
      entry.startsWith('.docs-exec-') ||
      entry.startsWith('.docs-tmp-')
    ) {
      fs.rmSync(path.join(scriptsDir, entry), { recursive: true, force: true });
    }
  }
}

