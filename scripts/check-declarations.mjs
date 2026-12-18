import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(rootDir, '.tmp-dts');
const compiler = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');

try {
  fs.rmSync(outputDir, { recursive: true, force: true });
  execFileSync(
    process.execPath,
    [
      compiler,
      '-p',
      path.join(rootDir, 'tsconfig.packages.json'),
      '--noEmit',
      'false',
      '--declaration',
      '--emitDeclarationOnly',
      '--outDir',
      outputDir,
    ],
    { cwd: rootDir, stdio: 'inherit' }
  );
} finally {
  fs.rmSync(outputDir, { recursive: true, force: true });
}
