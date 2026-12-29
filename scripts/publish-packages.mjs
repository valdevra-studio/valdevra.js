import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEMVER_RE } from './bump-version.mjs';
import { execNpm } from './npm-cli.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXPECTED_NPM_SCOPE = '@valdevra/';
export const EXPECTED_PUBLIC_PACKAGE_NAME = 'valdevra';
export const EXPECTED_REPOSITORY_URL = 'git+https://github.com/valdevra/valdevra.js.git';
export const PUBLISH_ORDER = ['valdevra'];
export const PRIVATE_INTERNAL_WORKSPACES = [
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

const DIST_TAG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export function isPrereleaseVersion(version) {
  const withoutBuild = String(version ?? '').split('+', 1)[0];
  return withoutBuild.includes('-');
}

export function inferDistTag(version) {
  const withoutBuild = String(version ?? '').split('+', 1)[0];
  const dashIdx = withoutBuild.indexOf('-');
  if (dashIdx === -1) return 'latest';
  const pre = withoutBuild.slice(dashIdx + 1).split('.')[0]?.trim();
  return pre || 'next';
}

export function validateDistTag(tag) {
  if (typeof tag !== 'string' || !DIST_TAG_RE.test(tag)) {
    throw new Error(`Invalid npm dist-tag "${String(tag)}". Expected alphanumeric identifier.`);
  }
  return tag;
}

export function assertDistTagSafeForVersion(version, tag, { allowPrereleaseLatest = false } = {}) {
  if (isPrereleaseVersion(version) && tag === 'latest' && !allowPrereleaseLatest) {
    throw new Error(
      `Refusing to publish prerelease version "${version}" to dist-tag "latest". Use a prerelease tag (e.g. --tag ${inferDistTag(version)}) or pass --allow-prerelease-latest intentionally.`
    );
  }
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function isNpmVersionTrustedReady(version) {
  const clean = String(version ?? '').trim().replace(/^v/i, '').split('+', 1)[0].split('-', 1)[0];
  const rawParts = clean.split('.');
  if (rawParts.length < 3 || rawParts.some((part) => !/^\d+$/.test(part))) return false;
  const [maj, min, pat] = rawParts.map((n) => Number(n));
  if (!Number.isSafeInteger(maj) || !Number.isSafeInteger(min) || !Number.isSafeInteger(pat)) return false;
  return maj > 11 || (maj === 11 && (min > 5 || (min === 5 && pat >= 1)));
}

export function validatePrivateInternalManifest(pkg, dirName) {
  if (!isPlainObject(pkg)) {
    throw new Error(`Invalid package.json for internal workspace "${dirName}".`);
  }
  if (pkg.private !== true) {
    throw new Error(
      `Internal workspace "${dirName}" (${pkg.name ?? dirName}) must set "private": true so only ${EXPECTED_PUBLIC_PACKAGE_NAME} is published.`
    );
  }
}

export function validatePublishManifest(pkg, dirName) {
  if (!isPlainObject(pkg)) {
    throw new Error(`Invalid package.json for workspace "${dirName}".`);
  }
  if (pkg.private) {
    throw new Error(`Refusing to publish private package ${pkg.name ?? dirName}`);
  }
  const expectedName =
    dirName === 'valdevra' ? EXPECTED_PUBLIC_PACKAGE_NAME : `${EXPECTED_NPM_SCOPE}${dirName}`;
  if (pkg.name !== expectedName) {
    throw new Error(`Expected package "${dirName}" to be named "${expectedName}", got "${pkg.name}".`);
  }
  if (typeof pkg.version !== 'string' || !SEMVER_RE.test(pkg.version)) {
    throw new Error(`Package ${pkg.name} must declare a valid SemVer version, got "${String(pkg.version)}".`);
  }
  if (!isPlainObject(pkg.publishConfig) || pkg.publishConfig.access !== 'public') {
    throw new Error(`Package ${pkg.name} must set publishConfig.access to "public".`);
  }
  if (!isPlainObject(pkg.repository) || pkg.repository.url !== EXPECTED_REPOSITORY_URL) {
    throw new Error(
      `Package ${pkg.name} repository.url must equal "${EXPECTED_REPOSITORY_URL}", got "${pkg.repository?.url}".`
    );
  }
  if (pkg.repository.directory !== `packages/${dirName}`) {
    throw new Error(
      `Package ${pkg.name} repository.directory must equal "packages/${dirName}", got "${pkg.repository?.directory}".`
    );
  }
  if (dirName === 'valdevra') {
    if (pkg.main !== './dist/index.js') {
      throw new Error(`Package ${pkg.name} must set main to "./dist/index.js".`);
    }
    if (pkg.types !== './dist/index.d.ts') {
      throw new Error(`Package ${pkg.name} must set types to "./dist/index.d.ts".`);
    }
    if (!isPlainObject(pkg.bin) || pkg.bin.valdevra !== 'dist/cli/bin.js') {
      throw new Error(`Package ${pkg.name} must expose bin.valdevra -> "dist/cli/bin.js".`);
    }
    if (!isPlainObject(pkg.exports) || pkg.exports['./package.json'] !== './package.json') {
      throw new Error(`Package ${pkg.name} must export "./package.json": "./package.json".`);
    }
    for (const requiredFile of ['dist', 'README.md', 'LICENSE']) {
      if (!Array.isArray(pkg.files) || !pkg.files.includes(requiredFile)) {
        throw new Error(`Package ${pkg.name} files[] must include "${requiredFile}".`);
      }
    }
  }
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    if (pkg[field] !== undefined && !isPlainObject(pkg[field])) {
      throw new Error(`Package ${pkg.name} field "${field}" must be a plain JSON object.`);
    }
  }
  const runtimeDeps = Object.keys(pkg.dependencies ?? {});
  if (runtimeDeps.length > 0) {
    throw new Error(
      `Package ${pkg.name} violates zero-external-runtime-dependency policy: ${runtimeDeps.join(', ')}`
    );
  }
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [dep, range] of Object.entries(pkg[field] ?? {})) {
      if (typeof range === 'string' && range.trim().startsWith('workspace:')) {
        throw new Error(`Package ${pkg.name} has unrewritten workspace protocol in ${field}.${dep}: ${range}`);
      }
      if (dirName === 'valdevra' && dep.startsWith(EXPECTED_NPM_SCOPE)) {
        throw new Error(
          `Unified package ${pkg.name} must not depend on internal workspace package ${field}.${dep}.`
        );
      }
    }
  }
}

function readLocalNpmVersion() {
  return execNpm(['--version'], { encoding: 'utf8' }).trim();
}

function parseArgs(argv) {
  let dryRun = false;
  let trusted = false;
  let allowPrereleaseLatest = false;
  let explicitTag;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--trusted') {
      trusted = true;
    } else if (arg === '--allow-prerelease-latest') {
      allowPrereleaseLatest = true;
    } else if (arg === '--tag') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value after --tag.');
      }
      explicitTag = next;
      i += 1;
    } else if (arg.startsWith('--tag=')) {
      const val = arg.slice('--tag='.length);
      if (!val) throw new Error('Missing value after --tag=.');
      explicitTag = val;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }

  return { dryRun, trusted, allowPrereleaseLatest, explicitTag };
}

export function assertPublishFilesReady(pkgDir, pkg) {
  for (const docFile of ['README.md', 'LICENSE']) {
    const filePath = path.join(pkgDir, docFile);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
      throw new Error(`Package ${pkg.name} is missing required non-empty file "${docFile}".`);
    }
  }
  if (pkg.bin?.valdevra) {
    const binPath = path.join(pkgDir, pkg.bin.valdevra);
    if (!fs.existsSync(binPath) || fs.statSync(binPath).size === 0) {
      throw new Error(
        `Package ${pkg.name} is missing built CLI binary "${pkg.bin.valdevra}". Run "npm run build:packages" first.`
      );
    }
    const binSrc = fs.readFileSync(binPath, 'utf8');
    if (binSrc.includes('\r\n')) {
      throw new Error(`Package ${pkg.name} CLI binary "${pkg.bin.valdevra}" must use LF line endings (found CRLF).`);
    }
    if (!binSrc.startsWith('#!/usr/bin/env node\n')) {
      throw new Error(`Package ${pkg.name} CLI binary "${pkg.bin.valdevra}" must start with "#!/usr/bin/env node".`);
    }
  }
}

function main() {
  const { dryRun, trusted, allowPrereleaseLatest, explicitTag } = parseArgs(process.argv.slice(2));
  const provenance = trusted || process.env.GITHUB_ACTIONS === 'true';

  if (trusted) {
    if (process.env.NODE_AUTH_TOKEN || process.env.NPM_TOKEN) {
      throw new Error(
        'Refusing --trusted OIDC publish while NODE_AUTH_TOKEN or NPM_TOKEN is set; unset static tokens so npm uses Trusted Publishing.'
      );
    }
    const npmVersion = readLocalNpmVersion();
    if (!isNpmVersionTrustedReady(npmVersion)) {
      throw new Error(`npm Trusted Publishing requires npm >= 11.5.1 (detected ${npmVersion}).`);
    }
    console.log(`Trusted Publishing OIDC preflight passed (npm ${npmVersion}).`);
  }

  // Guard: ensure all internal workspace packages stay private so only `valdevra` is published.
  for (const internalName of PRIVATE_INTERNAL_WORKSPACES) {
    const internalPkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'packages', internalName, 'package.json'), 'utf8')
    );
    validatePrivateInternalManifest(internalPkg, internalName);
  }

  for (const name of PUBLISH_ORDER) {
    const pkgDir = path.join(rootDir, 'packages', name);
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    validatePublishManifest(pkg, name);
    assertPublishFilesReady(pkgDir, pkg);

    const rawTag = explicitTag && explicitTag !== 'auto' ? explicitTag : inferDistTag(pkg.version);
    const tag = validateDistTag(rawTag);
    assertDistTagSafeForVersion(pkg.version, tag, { allowPrereleaseLatest });
    const cmdArgs = ['publish', '--access', 'public', '--tag', tag];
    if (provenance) cmdArgs.push('--provenance');
    if (dryRun) cmdArgs.push('--dry-run');

    console.log(`Publishing ${pkg.name}@${pkg.version} (${cmdArgs.join(' ')})`);
    execNpm(cmdArgs, { cwd: pkgDir, stdio: 'inherit' });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
