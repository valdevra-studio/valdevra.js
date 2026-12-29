import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const NPM_CLI_BASENAME_RE = /^npm(?:-cli)?\.(?:c?js|mjs)$/i;

export function resolveNpmCli(
  env = process.env,
  platform = process.platform,
  existsFn = fs.existsSync,
  execPath = process.execPath
) {
  const pathImpl = platform === 'win32' ? path.win32 : path.posix;
  const configuredCli = env?.npm_execpath;
  if (
    typeof configuredCli === 'string' &&
    configuredCli.length > 0 &&
    NPM_CLI_BASENAME_RE.test(pathImpl.basename(configuredCli)) &&
    existsFn(configuredCli)
  ) {
    return configuredCli;
  }

  if (platform === 'win32') {
    const bundledCli = pathImpl.join(pathImpl.dirname(execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (existsFn(bundledCli)) return bundledCli;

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
