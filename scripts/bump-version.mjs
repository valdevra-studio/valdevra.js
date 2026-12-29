import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PACKAGES = [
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
  'valdevra',
];
export const SEMVER_RE =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function updateInternalPeerRanges(pkg, nextVersion) {
  if (
    pkg.peerDependencies !== undefined &&
    (pkg.peerDependencies === null ||
      typeof pkg.peerDependencies !== 'object' ||
      Array.isArray(pkg.peerDependencies))
  ) {
    throw new Error(`Invalid peerDependencies object in ${pkg.name ?? 'package.json'}.`);
  }
  const internalPackages = new Set(PACKAGES.map((name) => `@valdevra/${name}`));
  for (const name of Object.keys(pkg.peerDependencies ?? {})) {
    if (internalPackages.has(name)) pkg.peerDependencies[name] = `^${nextVersion}`;
  }
}

export function computeNextVersion(currentVersion, bumpOrVersion, prereleaseTag = '') {
  const input = String(bumpOrVersion ?? '').trim();
  if (SEMVER_RE.test(input)) return input;

  const base = String(currentVersion ?? '').split('+', 1)[0].split('-', 1)[0];
  const rawParts = base.split('.');
  if (rawParts.length !== 3 || rawParts.some((part) => !/^\d+$/.test(part))) {
    throw new Error(`Invalid current version "${currentVersion}".`);
  }
  const parts = rawParts.map((n) => Number(n));
  if (parts.some((n) => !Number.isSafeInteger(n) || n < 0)) {
    throw new Error(`Invalid current version "${currentVersion}".`);
  }
  let [maj, min, pat] = parts;
  if (input === 'major') {
    maj += 1;
    min = 0;
    pat = 0;
  } else if (input === 'minor') {
    min += 1;
    pat = 0;
  } else if (input === 'patch') {
    pat += 1;
  } else {
    throw new Error(
      `Invalid bump argument "${input}". Expected "patch", "minor", "major", or an explicit SemVer.`
    );
  }

  const next = `${maj}.${min}.${pat}`;
  const pre = String(prereleaseTag ?? '').trim();
  if (!pre) return next;
  if (!/^[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*$/.test(pre)) {
    throw new Error(`Invalid prerelease identifier "${pre}".`);
  }
  return `${next}-${pre}.0`;
}

export function bumpWorkspaceVersion(nextVersion, targetRootDir = rootDir) {
  if (typeof nextVersion !== 'string' || !SEMVER_RE.test(nextVersion)) {
    throw new Error(`Invalid SemVer "${String(nextVersion)}".`);
  }
  const [major, minor] = nextVersion.split('+', 1)[0].split('-', 1)[0].split('.');
  const sdkRange = major === '0' ? `^0.${minor}.0` : `^${major}.0.0`;

  // Phase 1: read and validate all target files before mutating any file on disk.
  const pendingWrites = [];
  for (const name of PACKAGES) {
    const pkgPath = path.join(targetRootDir, 'packages', name, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
      throw new Error(`Invalid package.json object in packages/${name}/package.json.`);
    }
    pkg.version = nextVersion;
    updateInternalPeerRanges(pkg, nextVersion);
    pendingWrites.push({ filePath: pkgPath, content: `${JSON.stringify(pkg, null, 2)}\n` });
  }

  const runtimePath = path.join(targetRootDir, 'src', 'valdevra', 'runtime.ts');
  if (fs.existsSync(runtimePath)) {
    const runtimeBefore = fs.readFileSync(runtimePath, 'utf8');
    const sdkRe = /export const VALDEVRA_SDK_VERSION = '[^']+';/;
    const releaseRe = /export const VALDEVRA_RELEASE = '[^']+';/;
    if (!sdkRe.test(runtimeBefore) || !releaseRe.test(runtimeBefore)) {
      throw new Error('Could not locate VALDEVRA_SDK_VERSION / VALDEVRA_RELEASE in src/valdevra/runtime.ts.');
    }
    const runtimeSrc = runtimeBefore
      .replace(sdkRe, `export const VALDEVRA_SDK_VERSION = '${nextVersion}';`)
      .replace(releaseRe, `export const VALDEVRA_RELEASE = '${nextVersion}';`);
    pendingWrites.push({ filePath: runtimePath, content: runtimeSrc });
  }

  const codegenPath = path.join(targetRootDir, 'src', 'valdevra', 'codegen.ts');
  if (fs.existsSync(codegenPath)) {
    const codegenBefore = fs.readFileSync(codegenPath, 'utf8');
    const escapedRe = /const sdkVersion = escapeSingleQuoted\(spec\.sdkVersion \?\? '\^[^']+'\);/;
    const plainRe = /const sdkVersion = spec\.sdkVersion \?\? '\^[^']+';/;
    let codegenSrc;
    if (escapedRe.test(codegenBefore)) {
      codegenSrc = codegenBefore.replace(
        escapedRe,
        `const sdkVersion = escapeSingleQuoted(spec.sdkVersion ?? '${sdkRange}');`
      );
    } else if (plainRe.test(codegenBefore)) {
      codegenSrc = codegenBefore.replace(plainRe, `const sdkVersion = spec.sdkVersion ?? '${sdkRange}';`);
    } else {
      throw new Error('Could not locate default sdkVersion range in src/valdevra/codegen.ts.');
    }
    pendingWrites.push({ filePath: codegenPath, content: codegenSrc });
  }

  // Phase 2: commit validated updates.
  for (const write of pendingWrites) {
    fs.writeFileSync(write.filePath, write.content, 'utf8');
  }

  return { nextVersion, sdkRange };
}

export function parseBumpArgs(argv) {
  let rawArg = '';
  let prereleaseTag = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pre') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value after --pre.');
      }
      prereleaseTag = next.trim();
      i += 1;
    } else if (arg.startsWith('--pre=')) {
      const val = arg.slice('--pre='.length).trim();
      if (!val) throw new Error('Missing value after --pre=.');
      prereleaseTag = val;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else if (!rawArg) {
      rawArg = arg.trim();
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  if (rawArg && prereleaseTag && SEMVER_RE.test(rawArg)) {
    throw new Error('Cannot combine --pre with an explicit SemVer; include the prerelease suffix directly.');
  }

  return { rawArg, prereleaseTag };
}

function main() {
  const { rawArg, prereleaseTag } = parseBumpArgs(process.argv.slice(2));

  if (!rawArg) {
    console.error('Usage: node scripts/bump-version.mjs <patch|minor|major|semver> [--pre <tag>]');
    process.exitCode = 1;
    return;
  }

  const unifiedPkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'packages', 'valdevra', 'package.json'), 'utf8')
  );
  const nextVersion = computeNextVersion(unifiedPkg.version, rawArg, prereleaseTag);
  const { sdkRange } = bumpWorkspaceVersion(nextVersion);
  console.log(`Updated valdevra and all internal workspaces -> ${nextVersion} (codegen default ${sdkRange})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
