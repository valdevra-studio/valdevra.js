import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bumpWorkspaceVersion, computeNextVersion, parseBumpArgs, updateInternalPeerRanges } from './bump-version.mjs';
import { resolveNpmCli } from './npm-cli.mjs';
import { updateChangelogForRelease } from './release-changelog.mjs';
import {
  EXPECTED_PUBLIC_PACKAGE_NAME,
  EXPECTED_REPOSITORY_URL,
  PRIVATE_INTERNAL_WORKSPACES,
  PUBLISH_ORDER,
  assertDistTagSafeForVersion,
  assertPublishFilesReady,
  inferDistTag,
  isNpmVersionTrustedReady,
  isPrereleaseVersion,
  validateDistTag,
  validatePrivateInternalManifest,
  validatePublishManifest,
} from './publish-packages.mjs';

const root = new URL('../', import.meta.url);
const rootPath = fileURLToPath(root);
const readWorkflow = (name) =>
  fs.readFileSync(fileURLToPath(new URL(`.github/workflows/${name}`, root)), 'utf8');

test('CI workflow grants read-only repository access and runs root npm test alongside release:dry-run', () => {
  const workflow = readWorkflow('ci.yml');
  assert.match(workflow, /\npermissions:\n  contents: read\n/);
  assert.match(workflow, /- name: Root test suite\n\s+run: npm test\b/);
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootPath, 'package.json'), 'utf8'));
  assert.match(rootPkg.scripts?.['release:dry-run'] ?? '', /(?:^|&&\s*)npm test(?:\s*&&|$)/);
});

test('CI, release, and publish workflows scan dependency advisories and pin Node 24 compatible actions', () => {
  for (const name of ['ci.yml', 'release.yml', 'publish.yml']) {
    const workflow = readWorkflow(name);
    assert.match(workflow, /- name: Dependency advisory audit\n\s+run: bun audit/);
    assert.doesNotMatch(workflow, /actions\/checkout@v[0-6]\b|actions\/setup-node@v[0-6]\b/);
    assert.match(workflow, /uses: actions\/checkout@v7\b/);
    assert.match(workflow, /uses: actions\/setup-node@v7\b/);
  }
});

test('Dependabot checks Bun and GitHub Actions dependencies weekly', () => {
  const dependabotPath = fileURLToPath(new URL('../.github/dependabot.yml', import.meta.url));
  const config = fs.readFileSync(dependabotPath, 'utf8');
  assert.match(config, /package-ecosystem: "bun"[\s\S]*?directory: "\/"/);
  assert.match(config, /package-ecosystem: "github-actions"[\s\S]*?directory: "\/"/);
  assert.equal((config.match(/interval: "weekly"/g) ?? []).length, 2);
});

test('release version helpers compute SemVer bumps, prereleases, and update internal peer ranges', () => {
  assert.equal(computeNextVersion('1.1.2', 'patch'), '1.1.3');
  assert.equal(computeNextVersion('1.1.2', 'minor'), '1.2.0');
  assert.equal(computeNextVersion('1.1.2', 'major'), '2.0.0');
  assert.equal(computeNextVersion('1.1.2', 'minor', 'next'), '1.2.0-next.0');
  assert.equal(computeNextVersion('1.1.2', '1.5.0-rc.1'), '1.5.0-rc.1');
  assert.throws(() => computeNextVersion('1.1.2', 'invalid'));
  assert.throws(() => computeNextVersion('1abc.2.3', 'patch'), /Invalid current version/);
  assert.throws(() => computeNextVersion('1.1.2', '1.2.3-'), /Invalid bump argument/);
  assert.throws(() => computeNextVersion('1.1.2', '1.2.3+'), /Invalid bump argument/);
  assert.throws(() => computeNextVersion('1.1.2', '1.2.3-alpha..1'), /Invalid bump argument/);
  assert.throws(() => computeNextVersion('1.1.2', 'patch', 'next.'), /Invalid prerelease identifier/);
  assert.throws(() => computeNextVersion('1.1.2', 'patch', 'next..alpha'), /Invalid prerelease identifier/);

  const pkg = {
    peerDependencies: {
      '@valdevra/core': '^1.0.0',
      '@valdevra/server': '^1.0.0',
      '@valdevra/types': '^1.0.0',
      react: '^18.0.0 || ^19.0.0',
    },
  };
  updateInternalPeerRanges(pkg, '1.1.0');
  assert.deepEqual(pkg.peerDependencies, {
    '@valdevra/core': '^1.1.0',
    '@valdevra/server': '^1.1.0',
    '@valdevra/types': '^1.1.0',
    react: '^18.0.0 || ^19.0.0',
  });
  assert.deepEqual(parseBumpArgs(['minor', '--pre', 'next']), { rawArg: 'minor', prereleaseTag: 'next' });
  assert.deepEqual(parseBumpArgs(['patch', '--pre=rc']), { rawArg: 'patch', prereleaseTag: 'rc' });
  assert.throws(() => parseBumpArgs(['minor', '--pre']), /Missing value/);
  assert.throws(() => parseBumpArgs(['minor', '--typo']), /Unknown flag/);
  assert.throws(() => parseBumpArgs(['1.2.0', '--pre', 'next']), /explicit SemVer/);
  assert.throws(() => parseBumpArgs(['patch', 'extra']), /extra argument/);
});

test('changelog helper prepends automated or manual release entry idempotently and validates ISO dates', () => {
  const sample = '# Changelog\n\n## `1.1.2` — Previous\n\n- Old item\n';
  const updated = updateChangelogForRelease(sample, '1.1.3', '2026-12-25');
  assert.match(updated, /## `1\.1\.3` — Automated Release \(2026-12-25\)/);
  assert.ok(updated.indexOf('## `1.1.3`') < updated.indexOf('## `1.1.2`'));
  assert.equal(updateChangelogForRelease(updated, '1.1.3', '2026-12-26'), updated);
  const manual = updateChangelogForRelease(sample, '1.1.3', '2026-12-25', { manual: true });
  assert.match(manual, /## `1\.1\.3` — Manual Release \(2026-12-25\)/);
  assert.match(manual, /prepared manually for `valdevra`/);
  assert.throws(() => updateChangelogForRelease(sample, 'not-a-semver'));
  assert.throws(() => updateChangelogForRelease(sample, '1.1.3', '2026-02-31'), /Invalid calendar date/);
  assert.throws(() => updateChangelogForRelease(sample, '1.1.3', 'not-a-date'), /Invalid release date/);
  const withProseMention = '# Changelog\n\n> See heading ## `1.1.3` example.\n\n## `1.1.2` — Previous\n';
  const prepended = updateChangelogForRelease(withProseMention, '1.1.3', '2026-12-25');
  assert.match(prepended, /^## `1\.1\.3` — Automated Release \(2026-12-25\)/m);
  const crlfSample = '# Changelog\r\n\r\n## `1.1.2` — Previous\r\n';
  const crlfUpdated = updateChangelogForRelease(crlfSample, '1.1.3', '2026-12-25', { manual: true });
  assert.ok(crlfUpdated.includes('\r\n## `1.1.3` — Manual Release (2026-12-25)\r\n'));
  assert.equal(/(?<!\r)\n/.test(crlfUpdated), false, 'CRLF input must not receive bare LF newlines');
});

test('release workflow automates version bump, changelog, verification, tag, and GitHub Release safely', () => {
  const workflow = readWorkflow('release.yml');
  assert.match(workflow, /\npermissions:\n  contents: read\n/);
  assert.match(workflow, /\nconcurrency:\n  group: prepare-release\n  cancel-in-progress: false\n/);
  assert.doesNotMatch(workflow, /id-token: write|NODE_AUTH_TOKEN|secrets\.NPM_TOKEN/);
  assert.match(workflow, /permissions:\n      contents: write\n/);
  assert.match(workflow, /scripts\/bump-version\.mjs/);
  assert.match(workflow, /bun install --lockfile-only/);
  assert.match(workflow, /git add [^\n]*\bbun\.lock\b/);
  assert.match(workflow, /scripts\/release-changelog\.mjs/);
  assert.match(workflow, /npm run release:dry-run/);
  assert.match(workflow, /gh release create "\$\{TAG\}"/);
  assert.match(workflow, /--prerelease/);
  assert.match(workflow, /version\.split\('\+', 1\)\[0\]\.includes\('-'\)/);
  assert.match(workflow, /Publish valdevra to npm/);
  assert.doesNotMatch(workflow, /@valdevra\/valdevra/);

  const sanitized = workflow
    .replace(/^\s*BUMP_INPUT: \$\{\{\s*inputs\.bump\s*\}\}\s*$/gm, '')
    .replace(/^\s*PRE_TAG: \$\{\{\s*inputs\.prerelease_tag\s*\}\}\s*$/gm, '');
  assert.doesNotMatch(sanitized, /\$\{\{\s*inputs\.(bump|prerelease_tag)/);
});

test('publish workflow publishes unified valdevra via npm Trusted Publishing (OIDC) with no static tokens', () => {
  const workflow = readWorkflow('publish.yml');

  assert.match(workflow, /\npermissions:\n  contents: read\n/);
  assert.match(workflow, /\nconcurrency:\n  group: publish-npm\n  cancel-in-progress: false\n/);
  assert.doesNotMatch(workflow, /NODE_AUTH_TOKEN|secrets\.NPM_TOKEN|registry-url/);

  const verifyJob = workflow.match(/\n  verify:\n([\s\S]*?)(?=\n  publish:)/)?.[1];
  assert.ok(verifyJob, 'verify job exists');
  assert.match(
    verifyJob,
    /if: github\.event_name == 'release' \|\| \(github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'\)/
  );
  assert.match(verifyJob, /permissions:\n      contents: read\n/);
  assert.doesNotMatch(verifyJob, /id-token: write/);
  assert.match(verifyJob, /--dry-run --tag "\$\{DIST_TAG:-auto\}"/);

  const publishJob = workflow.match(/\n  publish:\n([\s\S]*)$/)?.[1];
  assert.ok(publishJob, 'publish job exists');
  assert.match(publishJob, /needs: verify/);
  assert.match(
    publishJob,
    /if: github\.event_name == 'release' \|\| \(github\.event_name == 'workflow_dispatch' && !inputs\.dry_run && github\.ref == 'refs\/heads\/main'\)/
  );
  assert.match(publishJob, /environment: npm-publish/);
  assert.match(publishJob, /permissions:\n      contents: read\n      id-token: write/);
  assert.match(publishJob, /npm install -g npm@latest/);
  assert.match(publishJob, /11\.5\.1/);
  assert.match(publishJob, /parts\.every\(\(p\) => \/\^\\d\+\$\/\.test\(p\)\)/);
  assert.match(publishJob, /scripts\/publish-packages\.mjs --trusted --tag "\$\{DIST_TAG:-auto\}"/);
  assert.match(publishJob, /for attempt in 1 2 3;/);
  assert.match(publishJob, /npm view "valdevra@\$\{VERSION\}"/);

  const workflowWithoutSafeTagEnv = workflow.replace(
    /^\s*DIST_TAG: \$\{\{\s*inputs\.dist_tag\s*\}\}\s*$/gm,
    ''
  );
  assert.doesNotMatch(workflowWithoutSafeTagEnv, /\$\{\{\s*inputs\.dist_tag/);
});

test('only valdevra is public while all 11 internal workspaces remain private', () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootPath, 'package.json'), 'utf8'));
  assert.equal(rootPkg.repository?.url, EXPECTED_REPOSITORY_URL);
  assert.equal(rootPkg.homepage, 'https://github.com/valdevra/valdevra.js#readme');
  assert.equal(rootPkg.bugs?.url, 'https://github.com/valdevra/valdevra.js/issues');

  assert.deepEqual(PUBLISH_ORDER, ['valdevra']);
  assert.equal(PRIVATE_INTERNAL_WORKSPACES.length, 11);

  const unifiedPkg = JSON.parse(fs.readFileSync(path.join(rootPath, 'packages', 'valdevra', 'package.json'), 'utf8'));
  validatePublishManifest(unifiedPkg, 'valdevra');
  assert.equal(unifiedPkg.homepage, 'https://github.com/valdevra/valdevra.js#readme');
  assert.equal(unifiedPkg.bugs?.url, 'https://github.com/valdevra/valdevra.js/issues');

  for (const dirName of PRIVATE_INTERNAL_WORKSPACES) {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootPath, 'packages', dirName, 'package.json'), 'utf8'));
    validatePrivateInternalManifest(pkg, dirName);
    assert.equal(pkg.version, unifiedPkg.version, `Version drift on internal workspace ${dirName}`);
  }
});

test('publish-packages helpers validate dist-tags, npm OIDC versions, private internals, and manifest policies fail-closed', () => {
  assert.equal(validateDistTag('latest'), 'latest');
  assert.equal(validateDistTag('next-1.2'), 'next-1.2');
  assert.throws(() => validateDistTag('--dry-run'));
  assert.throws(() => validateDistTag('bad tag'));
  assert.throws(() => validateDistTag(''));

  assert.equal(isNpmVersionTrustedReady('11.5.0'), false);
  assert.equal(isNpmVersionTrustedReady('10.9.2'), false);
  assert.equal(isNpmVersionTrustedReady('11.5.1'), true);
  assert.equal(isNpmVersionTrustedReady('11.6.0'), true);
  assert.equal(isNpmVersionTrustedReady('12.0.0-alpha.1'), true);
  assert.equal(isNpmVersionTrustedReady('11.5.1+build.1'), true);
  assert.equal(isNpmVersionTrustedReady('11.5.1beta'), false);
  assert.equal(isNpmVersionTrustedReady('invalid'), false);

  assert.doesNotThrow(() => validatePrivateInternalManifest({ name: '@valdevra/core', private: true }, 'core'));
  assert.throws(() => validatePrivateInternalManifest({ name: '@valdevra/core', private: false }, 'core'));
  assert.throws(() => validatePrivateInternalManifest([], 'core'));

  assert.equal(EXPECTED_PUBLIC_PACKAGE_NAME, 'valdevra');
  const valid = {
    name: 'valdevra',
    version: '1.1.2',
    main: './dist/index.js',
    types: './dist/index.d.ts',
    bin: { valdevra: 'dist/cli/bin.js' },
    files: ['dist', 'README.md', 'LICENSE'],
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      './package.json': './package.json',
    },
    publishConfig: { access: 'public' },
    repository: { type: 'git', url: EXPECTED_REPOSITORY_URL, directory: 'packages/valdevra' },
    dependencies: {},
    peerDependencies: { react: '^18.0.0 || ^19.0.0' },
  };
  assert.doesNotThrow(() => validatePublishManifest(valid, 'valdevra'));
  assert.throws(() => validatePublishManifest({ ...valid, version: 'not-semver' }, 'valdevra'));
  assert.throws(() => validatePublishManifest({ ...valid, name: '@valdevra/valdevra' }, 'valdevra'));
  assert.throws(() => validatePublishManifest({ ...valid, name: '@other/valdevra' }, 'valdevra'));
  assert.throws(() =>
    validatePublishManifest({ ...valid, exports: { '.': './dist/index.js' } }, 'valdevra')
  );
  assert.throws(() => validatePublishManifest({ ...valid, bin: { other: 'dist/cli/bin.js' } }, 'valdevra'));
  assert.throws(() => validatePublishManifest({ ...valid, files: ['dist'] }, 'valdevra'));
  assert.throws(() => validatePublishManifest({ ...valid, dependencies: [] }, 'valdevra'));
  assert.throws(() => validatePublishManifest({ ...valid, dependencies: { lodash: '^4.0.0' } }, 'valdevra'));
  assert.throws(() =>
    validatePublishManifest({ ...valid, peerDependencies: { '@valdevra/core': '^1.1.2' } }, 'valdevra')
  );
  assert.throws(() =>
    validatePublishManifest({ ...valid, peerDependencies: { react: 'workspace:*' } }, 'valdevra')
  );
  assert.throws(() =>
    validatePublishManifest(
      {
        ...valid,
        repository: { type: 'git', url: 'git+https://github.com/valdevra-studio/valdevra.js.git', directory: 'packages/valdevra' },
      },
      'valdevra'
    )
  );

  const tmpPubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-pubfiles-check-'));
  try {
    fs.writeFileSync(path.join(tmpPubDir, 'README.md'), '# valdevra\n', 'utf8');
    fs.writeFileSync(path.join(tmpPubDir, 'LICENSE'), 'MIT\n', 'utf8');
    assert.throws(() => assertPublishFilesReady(tmpPubDir, valid), /missing built CLI binary/i);
  } finally {
    fs.rmSync(tmpPubDir, { recursive: true, force: true });
  }
});

test('bumpWorkspaceVersion updates all manifests, runtime.ts, and escaped codegen.ts sdkVersion fail-closed', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-bump-check-'));
  try {
    for (const dirName of [...PRIVATE_INTERNAL_WORKSPACES, 'valdevra']) {
      const pkgDir = path.join(tmpDir, 'packages', dirName);
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.copyFileSync(path.join(rootPath, 'packages', dirName, 'package.json'), path.join(pkgDir, 'package.json'));
    }
    fs.mkdirSync(path.join(tmpDir, 'src', 'valdevra'), { recursive: true });
    fs.copyFileSync(path.join(rootPath, 'src', 'valdevra', 'runtime.ts'), path.join(tmpDir, 'src', 'valdevra', 'runtime.ts'));
    fs.copyFileSync(path.join(rootPath, 'src', 'valdevra', 'codegen.ts'), path.join(tmpDir, 'src', 'valdevra', 'codegen.ts'));

    const res = bumpWorkspaceVersion('2.0.0', tmpDir);
    assert.deepEqual(res, { nextVersion: '2.0.0', sdkRange: '^2.0.0' });

    const zeroRes = bumpWorkspaceVersion('0.2.3-next.0', tmpDir);
    assert.deepEqual(zeroRes, { nextVersion: '0.2.3-next.0', sdkRange: '^0.2.0' });
    assert.throws(() => updateInternalPeerRanges({ name: 'bad', peerDependencies: [] }, '1.2.0'), /Invalid peerDependencies/);

    const codegen = fs.readFileSync(path.join(tmpDir, 'src', 'valdevra', 'codegen.ts'), 'utf8');
    assert.match(codegen, /const sdkVersion = escapeSingleQuoted\(spec\.sdkVersion \?\? '\^0\.2\.0'\);/);

    const runtime = fs.readFileSync(path.join(tmpDir, 'src', 'valdevra', 'runtime.ts'), 'utf8');
    assert.match(runtime, /export const VALDEVRA_SDK_VERSION = '0\.2\.3-next\.0';/);
    assert.match(runtime, /export const VALDEVRA_RELEASE = '0\.2\.3-next\.0';/);

    fs.writeFileSync(path.join(tmpDir, 'src', 'valdevra', 'codegen.ts'), '// broken\n', 'utf8');
    assert.throws(() => bumpWorkspaceVersion('2.0.1', tmpDir), /default sdkVersion/);
    const unifiedAfterFail = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'packages', 'valdevra', 'package.json'), 'utf8')
    );
    assert.equal(unifiedAfterFail.version, '0.2.3-next.0', 'Failed bump must not partially mutate manifests');
    const runtimeAfterFail = fs.readFileSync(path.join(tmpDir, 'src', 'valdevra', 'runtime.ts'), 'utf8');
    assert.match(runtimeAfterFail, /export const VALDEVRA_RELEASE = '0\.2\.3-next\.0';/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('.gitignore excludes local secrets, npm credentials, tarballs, and build outputs', () => {
  const gitignore = fs.readFileSync(path.join(rootPath, '.gitignore'), 'utf8').split(/\r?\n/);
  for (const required of ['.env*', '!.env.example', '.npmrc', '*.tgz', 'dist/', 'packages/*/dist/']) {
    assert.ok(gitignore.includes(required), `Missing ${required} in .gitignore`);
  }
});

test('dist-tag inference strips SemVer build metadata and blocks accidental prerelease latest publishes', () => {
  assert.equal(isPrereleaseVersion('1.2.0'), false);
  assert.equal(isPrereleaseVersion('1.2.0+build.1-foo'), false);
  assert.equal(isPrereleaseVersion('1.2.0-next.0'), true);
  assert.equal(isPrereleaseVersion('1.2.0-next+build.1'), true);

  assert.equal(inferDistTag('1.2.0'), 'latest');
  assert.equal(inferDistTag('1.2.0+build.1-foo'), 'latest');
  assert.equal(inferDistTag('1.2.0-next.0'), 'next');
  assert.equal(inferDistTag('1.2.0-next+build.1'), 'next');
  assert.equal(validateDistTag(inferDistTag('1.2.0-next+build.1')), 'next');

  assert.doesNotThrow(() => assertDistTagSafeForVersion('1.2.0', 'latest'));
  assert.doesNotThrow(() => assertDistTagSafeForVersion('1.2.0-next.0', 'next'));
  assert.throws(() => assertDistTagSafeForVersion('1.2.0-next.0', 'latest'), /prerelease/i);
  assert.doesNotThrow(() =>
    assertDistTagSafeForVersion('1.2.0-next.0', 'latest', { allowPrereleaseLatest: true })
  );

  const gitattributes = fs.readFileSync(path.join(rootPath, '.gitattributes'), 'utf8').split(/\r?\n/);
  assert.ok(gitattributes.includes('packages/valdevra/dist/cli/bin.js text eol=lf'));
});

test('resolveNpmCli trusts only npm CLI scripts and ignores bun/yarn/pnpm npm_execpath shims', () => {
  const alwaysExists = () => true;
  const neverExists = () => false;

  assert.equal(
    resolveNpmCli({ npm_execpath: '/usr/lib/node_modules/npm/bin/npm-cli.js' }, 'linux', alwaysExists),
    '/usr/lib/node_modules/npm/bin/npm-cli.js'
  );
  assert.equal(
    resolveNpmCli({ npm_execpath: '/opt/npm/npm.mjs' }, 'linux', alwaysExists),
    '/opt/npm/npm.mjs'
  );
  assert.equal(
    resolveNpmCli(
      { npm_execpath: 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js' },
      'win32',
      alwaysExists
    ),
    'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js'
  );

  // Non-npm runners must never be invoked with npm publish / --version args
  assert.equal(resolveNpmCli({ npm_execpath: '/usr/local/bin/bun' }, 'linux', alwaysExists), null);
  assert.equal(resolveNpmCli({ npm_execpath: '/opt/yarn/bin/yarn.js' }, 'linux', alwaysExists), null);
  assert.equal(resolveNpmCli({ npm_execpath: '/opt/pnpm/bin/pnpm.cjs' }, 'linux', alwaysExists), null);
  assert.equal(resolveNpmCli({ npm_execpath: '/tmp/npm-cli.js.evil.js' }, 'linux', alwaysExists), null);
  assert.equal(resolveNpmCli({ npm_execpath: '/missing/npm-cli.js' }, 'linux', neverExists), null);

  // Windows falls back to bundled npm-cli.js when npm_execpath is non-npm, or throws if missing
  assert.equal(
    resolveNpmCli(
      { npm_execpath: 'C:\\Users\\dev\\.bun\\bin\\bun.exe' },
      'win32',
      (p) => p === 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
      'C:\\Program Files\\nodejs\\node.exe'
    ),
    'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js'
  );
  assert.throws(
    () =>
      resolveNpmCli(
        { npm_execpath: 'C:\\Users\\dev\\.bun\\bin\\bun.exe' },
        'win32',
        neverExists,
        'C:\\Program Files\\nodejs\\node.exe'
      ),
    /Unable to locate npm CLI/
  );
});
