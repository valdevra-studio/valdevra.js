import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function resolveNpmCli() {
  const configuredCli = process.env.npm_execpath;
  if (configuredCli && fs.existsSync(configuredCli)) return configuredCli;

  if (process.platform === 'win32') {
    const bundledCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (fs.existsSync(bundledCli)) return bundledCli;

    throw new Error(
      'Unable to locate npm CLI. Run this command through npm or install npm alongside Node.js.'
    );
  }

  return null;
}

export function execNpm(args, options) {
  const npmCli = resolveNpmCli();
  if (npmCli) return execFileSync(process.execPath, [npmCli, ...args], options);
  return execFileSync('npm', args, options);
}
