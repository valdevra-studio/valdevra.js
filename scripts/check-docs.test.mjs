import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkMarkdownTree } from './check-docs.mjs';
import {
  extractCliDocsExamples,
  extractOverviewCodeExamples,
  extractTypedExamples,
  runCliDocsWalkthrough,
  runExecutableDocsExamples,
} from './check-docs-examples.mjs';
import { checkShellExamples } from './check-docs-shell.mjs';

test('documentation check validates local targets and anchors and skips fenced examples', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-doc-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(
    path.join(root, 'README.md'),
    [
      '# Project',
      '',
      '[API reference](docs/api.md#types)',
      '[Root API reference](/docs/api.md#types)',
      '[Missing file](missing.md)',
      '[Missing heading](docs/api.md#missing)',
      '[External](https://example.com/docs)',
      '',
      '```md',
      '[Example only](missing-in-fence.md)',
      '```',
    ].join('\n')
  );
  fs.writeFileSync(path.join(root, 'docs', 'api.md'), '# API\n\n## Types\n');

  const result = checkMarkdownTree(root);
  assert.equal(result.markdownFiles, 2);
  assert.equal(result.localLinksChecked, 4);
  assert.deepEqual(result.brokenLinks, [
    'README.md:5: target "missing.md" does not exist',
    'README.md:6: heading "missing" not found in "docs/api.md"',
  ]);
});

test('documentation check rejects links that escape the repository root', (t) => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-doc-root-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, 'repo');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'README.md'), '[Outside](../outside.md)');
  fs.writeFileSync(path.join(parent, 'outside.md'), '# Outside');

  const result = checkMarkdownTree(root);
  assert.deepEqual(result.brokenLinks, [
    'README.md:1: "../outside.md" resolves outside the repository',
  ]);
});

test('documentation example extraction includes TS/TSX fences and excludes shell blocks', () => {
  const examples = extractTypedExamples(
    [
      '```bash',
      'npm test',
      '```',
      '~~~ts title="Basic example"',
      'const answer: number = 42;',
      '~~~',
      '```tsx',
      'const Component = () => <div />;',
      '```',
    ].join('\n')
  );
  assert.deepEqual(examples, [
    { language: 'ts', source: 'const answer: number = 42;' },
    { language: 'tsx', source: 'const Component = () => <div />;' },
  ]);
});

test('shell documentation checks script, workspace-package, and file references without executing commands', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-doc-shell-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'packages', 'core'), { recursive: true });
  fs.mkdirSync(path.join(root, 'packages', 'internal'), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ scripts: { test: 'node --test' } })
  );
  fs.writeFileSync(
    path.join(root, 'packages', 'core', 'package.json'),
    JSON.stringify({ name: '@valdevra/core' })
  );
  fs.writeFileSync(
    path.join(root, 'packages', 'internal', 'package.json'),
    JSON.stringify({ name: '@valdevra/internal', private: true })
  );
  fs.writeFileSync(path.join(root, 'scripts', 'check.mjs'), '');
  fs.writeFileSync(
    path.join(root, 'README.md'),
    [
      '```bash',
      'npm run test && npm run missing',
      'npm install @valdevra/core @valdevra/missing',
      'npm i @valdevra/internal',
      'npm install "@valdevra/internal"',
      'npx @valdevra/core create app',
      'npx @valdevra/internal create app',
      'npx -y @valdevra/internal create app',
      'npx --package=@valdevra/internal create app',
      'node scripts/check.mjs',
      'node scripts/missing.mjs',
      'node "scripts/missing.mjs"',
      'npm run-script missing',
      'set -euo pipefail',
      'set -e -o pipefail',
      'set -o errexit -o pipefail',
      '( set -eu; npm run missing)',
      'echo "set -o pipefail is unsupported"',
      'set -eu',
      '```',
    ].join('\n')
  );

  const result = checkShellExamples(root);
  assert.equal(result.commandsChecked, 20);
  assert.deepEqual(result.brokenCommands, [
    'README.md:2: npm script "missing" does not exist',
    'README.md:3: workspace package "@valdevra/missing" does not exist',
    'README.md:4: private workspace package "@valdevra/internal" is not published to npm; use unscoped "valdevra"',
    'README.md:5: private workspace package "@valdevra/internal" is not published to npm; use unscoped "valdevra"',
    'README.md:7: private workspace package "@valdevra/internal" is not published to npm; use unscoped "valdevra"',
    'README.md:8: private workspace package "@valdevra/internal" is not published to npm; use unscoped "valdevra"',
    'README.md:9: private workspace package "@valdevra/internal" is not published to npm; use unscoped "valdevra"',
    'README.md:11: script "scripts/missing.mjs" does not exist',
    'README.md:12: script "scripts/missing.mjs" does not exist',
    'README.md:13: npm script "missing" does not exist',
    'README.md:14: non-POSIX "set -o pipefail" fails under /bin/sh (dash); use "set -eu" for portable snippets',
    'README.md:15: non-POSIX "set -o pipefail" fails under /bin/sh (dash); use "set -eu" for portable snippets',
    'README.md:16: non-POSIX "set -o pipefail" fails under /bin/sh (dash); use "set -eu" for portable snippets',
    'README.md:17: npm script "missing" does not exist',
  ]);
});

test('executable documentation walkthroughs execute TypeScript fences and detect failures', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-doc-exec-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(
    path.join(root, 'docs', 'GUIDE.md'),
    [
      '```ts',
      'const items: string[] = ["ok"];',
      'console.log({ items });',
      '```',
      '',
      '```ts',
      'throw new Error("boom");',
      '```',
    ].join('\n')
  );

  const ok = runExecutableDocsExamples(root, [
    { file: 'docs/GUIDE.md', match: /items/, expectedOutput: 'ok' },
  ]);
  assert.equal(ok.examplesExecuted, 1);
  assert.deepEqual(ok.failures, []);

  const bad = runExecutableDocsExamples(root, [
    { file: 'docs/GUIDE.md', match: /boom/, expectedOutput: 'never' },
  ]);
  assert.equal(bad.examplesExecuted, 1);
  assert.equal(bad.failures.length, 1);
  assert.match(bad.failures[0], /exited with status 1/);
});

test('multi-command CLI documentation walkthrough executes create, generate, format, lint, build, preview, audit, upgrade, docs, and init end-to-end', () => {
  const cliWalkthrough = runCliDocsWalkthrough();
  assert.equal(cliWalkthrough.ok, true, `CLI walkthrough failed: ${cliWalkthrough.failures.join('; ')}`);
  assert.deepEqual(cliWalkthrough.stepsExecuted, [
    'create',
    'generate resource',
    'generate view',
    'generate module',
    'format --check',
    'lint',
    'build --compile-only',
    'preview --smoke',
    'audit security',
    'upgrade --dry-run',
    'docs cli',
    'init',
  ]);
});

test('OverviewView TypeScript code snippet extraction parses ts/tsx examples cleanly', (t) => {
  const fixtureSource = `const CODE_EXAMPLES = {
  signal: {
    filename: 'src/cart.ts',
    code: \`import { signal, computed } from '@valdevra/core';
const qty = signal(2);
export const total = computed(() => qty.get() * 10);\`,
  },
  endpoint: {
    filename: 'src/orders.ts',
    code: \`import { v } from '@valdevra/core';
import { defineEndpoint } from '@valdevra/server';
export const order = defineEndpoint({
  id: 'createOrder',
  method: 'POST',
  path: '/api/orders',
  summary: 'Create validated order',
  requestSchema: v.object({ sku: v.string() }),
  handler: ({ body }) => ({ ok: Boolean(body.sku) }),
});\`,
  },
  notes: {
    filename: 'notes.md',
    code: \`# Ignored markdown\`,
  },
};`;

  const extracted = extractOverviewCodeExamples(fixtureSource);
  assert.deepEqual(
    extracted.map((item) => ({ filename: item.filename, language: item.language })),
    [
      { filename: 'src/cart.ts', language: 'ts' },
      { filename: 'src/orders.ts', language: 'ts' },
    ]
  );
  assert.match(extracted[1].source, /import \{ defineEndpoint \} from '@valdevra\/server';/);
  assert.match(extracted[1].source, /requestSchema: v\.object/);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-ui-examples-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(typeof root, 'string');
});

test('VALDEVRA_DOCS_CATALOG TypeScript extraction unescapes examples and skips shell-only topics', () => {
  const fixture = `const VALDEVRA_DOCS_CATALOG: readonly ValdevraDocsTopic[] = [
  {
    id: 'cli',
    example: \`npx valdevra init .\\n\`,
  },
  {
    id: 'router',
    example: \`import { createRouter } from '@valdevra/core/router';\\nconst r = createRouter([]);\\n\`,
  },
  {
    id: 'deploy',
    example: \`npx valdevra deploy cloudflare-workers --write\\n\`,
  },
  {
    id: 'testing',
    example: \`import { createFakeClock } from '@valdevra/core/testing';\\ncreateFakeClock().tick(500);\\n\`,
  },
];`;

  const extracted = extractCliDocsExamples(fixture);
  assert.deepEqual(
    extracted.map((item) => item.id),
    ['router', 'testing']
  );
  assert.equal(
    extracted[0].source,
    "import { createRouter } from '@valdevra/core/router';\nconst r = createRouter([]);\n"
  );
  assert.match(extracted[1].source, /\.tick\(500\)/);
});

