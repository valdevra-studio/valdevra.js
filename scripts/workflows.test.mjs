import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { updateInternalPeerRanges } from './bump-version.mjs';

const root = new URL('../', import.meta.url);
const readWorkflow = (name) =>
  fs.readFileSync(fileURLToPath(new URL(`.github/workflows/${name}`, root)), 'utf8');

test('CI workflow grants read-only repository access', () => {
  const workflow = readWorkflow('ci.yml');
  assert.match(workflow, /\npermissions:\n  contents: read\n/);
});

test('CI and package publishing workflows scan dependency advisories', () => {
  for (const name of ['ci.yml', 'publish.yml']) {
    const workflow = readWorkflow(name);
    assert.match(workflow, /- name: Dependency advisory audit\n\s+run: bun audit/);
  }
});

test('Dependabot checks Bun and GitHub Actions dependencies weekly', () => {
  const dependabotPath = fileURLToPath(new URL('../.github/dependabot.yml', import.meta.url));
  const config = fs.readFileSync(dependabotPath, 'utf8');
  assert.match(config, /package-ecosystem: "bun"[\s\S]*?directory: "\/"/);
  assert.match(config, /package-ecosystem: "github-actions"[\s\S]*?directory: "\/"/);
  assert.equal((config.match(/interval: "weekly"/g) ?? []).length, 2);
});

test('release version bumps update all internal peer ranges but preserve external ranges', () => {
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
});

test('manual package publishing is restricted to the main branch', () => {
  const workflow = readWorkflow('publish.yml');
  assert.match(
    workflow,
    /if: github\.event_name == 'release' \|\| \(github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'\)/
  );
});

test('publish workflow keeps user input out of shell source and withholds secrets from dry runs', () => {
  const workflow = readWorkflow('publish.yml');
  const workflowWithoutSafeTagEnv = workflow.replace(
    /^\s*DIST_TAG: \$\{\{\s*inputs\.dist_tag\s*\}\}\s*$/gm,
    ''
  );
  assert.doesNotMatch(workflowWithoutSafeTagEnv, /\$\{\{\s*inputs\.dist_tag/);

  const dryRunStep = workflow.match(
    /- name: Dry-run package publication([\s\S]*?)(?=\n      - name:|\n\s*$)/
  )?.[1];
  assert.ok(dryRunStep, 'dry-run step exists');
  assert.match(dryRunStep, /if: github\.event_name == 'workflow_dispatch' && inputs\.dry_run/);
  assert.match(dryRunStep, /DIST_TAG: \$\{\{\s*inputs\.dist_tag\s*\}\}/);
  assert.match(dryRunStep, /--dry-run --tag "\$\{DIST_TAG:-auto\}"/);
  assert.doesNotMatch(dryRunStep, /NODE_AUTH_TOKEN|secrets\.NPM_TOKEN/);

  const publishStep = workflow.match(
    /- name: Publish workspace packages in topological order([\s\S]*)$/
  )?.[1];
  assert.ok(publishStep, 'publish step exists');
  assert.match(
    publishStep,
    /if: github\.event_name == 'release' \|\| \(github\.event_name == 'workflow_dispatch' && !inputs\.dry_run\)/
  );
  assert.match(publishStep, /NODE_AUTH_TOKEN: \$\{\{\s*secrets\.NPM_TOKEN\s*\}\}/);
  assert.match(publishStep, /DIST_TAG: \$\{\{\s*inputs\.dist_tag\s*\}\}/);
  assert.match(publishStep, /--tag "\$\{DIST_TAG:-auto\}"/);
});
