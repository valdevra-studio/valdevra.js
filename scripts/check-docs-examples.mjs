import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listMarkdownFiles } from './check-docs.mjs';

const TYPESCRIPT_LANGUAGES = new Set(['ts', 'typescript', 'tsx']);

export function extractTypedExamples(markdown) {
  const lines = markdown.split(/\r?\n/);
  const examples = [];
  let fenceCharacter = '';
  let fenceLength = 0;
  let language = '';
  let content = [];

  for (const line of lines) {
    const opening = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (!fenceCharacter && opening) {
      fenceCharacter = opening[1][0];
      fenceLength = opening[1].length;
      language = opening[2].trim().split(/\s+/, 1)[0].toLowerCase();
      content = [];
      continue;
    }
    if (!fenceCharacter) continue;

    const closing = line.match(/^\s{0,3}(`+|~+)\s*$/);
    if (closing && closing[1][0] === fenceCharacter && closing[1].length >= fenceLength) {
      if (TYPESCRIPT_LANGUAGES.has(language)) {
        examples.push({ language, source: content.join('\n') });
      }
      fenceCharacter = '';
      fenceLength = 0;
      language = '';
      content = [];
      continue;
    }
    content.push(line);
  }
  return examples;
}

function sweepStaleDocsScratch(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir)) {
    if (
      entry.startsWith('.docs-example-') ||
      entry.startsWith('.docs-exec-') ||
      entry.startsWith('.docs-tmp-')
    ) {
      fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
    }
  }
}

function registerScratchCleanup(targetPath) {
  const cleanup = () => {
    try {
      fs.rmSync(targetPath, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup on signal termination
    }
  };
  const onSigInt = () => {
    cleanup();
    process.exit(130);
  };
  const onSigTerm = () => {
    cleanup();
    process.exit(143);
  };
  process.once('SIGINT', onSigInt);
  process.once('SIGTERM', onSigTerm);
  return () => {
    process.off('SIGINT', onSigInt);
    process.off('SIGTERM', onSigTerm);
    cleanup();
  };
}

export function extractOverviewCodeExamples(sourceText) {
  const examples = [];
  const blockRe =
    /filename:\s*'([^']+)'[\s\S]*?code:\s*`([\s\S]*?)`(?=\s*,?\s*\n\s*\})/g;
  let match;
  while ((match = blockRe.exec(sourceText)) !== null) {
    const filename = match[1];
    const code = match[2].replace(/\\`/g, '`').replace(/\\\$\{/g, '${');
    if (filename.endsWith('.ts') || filename.endsWith('.tsx')) {
      examples.push({
        filename,
        language: filename.endsWith('.tsx') ? 'tsx' : 'ts',
        source: code,
      });
    }
  }
  return examples;
}

export function extractCliDocsExamples(sourceText) {
  const startIdx = sourceText.indexOf('const VALDEVRA_DOCS_CATALOG');
  if (startIdx === -1) return [];
  const endIdx = sourceText.indexOf('\n];', startIdx);
  if (endIdx === -1) return [];
  const catalogBlock = sourceText.slice(startIdx, endIdx);
  const examples = [];
  const topicRe = /id:\s*'([^']+)'[\s\S]*?example:\s*`([\s\S]*?)`(?=\s*,)/g;
  let match;
  while ((match = topicRe.exec(catalogBlock)) !== null) {
    const id = match[1];
    if (id === 'cli' || id === 'deploy') continue;
    const raw = match[2];
    const code = raw
      .replace(/\\n/g, '\n')
      .replace(/\\`/g, '`')
      .replace(/\\\$\{/g, '${');
    examples.push({
      id,
      filename: `cli-docs-${id}.ts`,
      language: 'ts',
      source: code,
    });
  }
  return examples;
}

export function checkTypedExamples(root) {
  const absoluteRoot = path.resolve(root);
  const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
  sweepStaleDocsScratch(scriptsDirectory);

  const extracted = [];
  for (const markdownFile of listMarkdownFiles(absoluteRoot)) {
    const source = fs.readFileSync(markdownFile, 'utf8');
    extractTypedExamples(source).forEach((example, index) => {
      const extension = example.language === 'tsx' ? '.tsx' : '.ts';
      extracted.push({
        file: markdownFile,
        filename: `example-${extracted.length}-${index}${extension}`,
        source: example.source,
      });
    });
  }

  const overviewPath = path.join(absoluteRoot, 'src', 'components', 'OverviewView.tsx');
  if (fs.existsSync(overviewPath)) {
    const overviewSource = fs.readFileSync(overviewPath, 'utf8');
    extractOverviewCodeExamples(overviewSource).forEach((example, index) => {
      const extension = example.language === 'tsx' ? '.tsx' : '.ts';
      extracted.push({
        file: overviewPath,
        filename: `ui-example-${extracted.length}-${index}${extension}`,
        source: example.source,
      });
    });
  }

  const cliPath = path.join(absoluteRoot, 'src', 'valdevra', 'cli.ts');
  if (fs.existsSync(cliPath)) {
    const cliSource = fs.readFileSync(cliPath, 'utf8');
    extractCliDocsExamples(cliSource).forEach((example) => {
      extracted.push({
        file: cliPath,
        filename: example.filename,
        source: example.source,
      });
    });
  }

  if (extracted.length === 0) return { examplesChecked: 0, diagnostics: '' };

  const workDir = fs.mkdtempSync(path.join(scriptsDirectory, '.docs-tmp-'));
  const cleanupScratch = registerScratchCleanup(workDir);
  const configPath = path.join(workDir, 'tsconfig.json');
  const examples = extracted.map((item) => ({
    ...item,
    path: path.join(workDir, item.filename),
  }));

  try {
    for (const example of examples) fs.writeFileSync(example.path, example.source);
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        extends: '../../tsconfig.json',
        files: examples.map((example) => `./${example.filename}`),
      })
    );
    const compilerPath = path.join(absoluteRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    const result = spawnSync(process.execPath, [compilerPath, '--project', configPath], {
      cwd: absoluteRoot,
      encoding: 'utf8',
    });
    if (result.error) throw result.error;
    const diagnostics =
      result.status === 0
        ? ''
        : [
            result.stdout,
            result.stderr,
            result.status === null
              ? `Compiler exited by ${result.signal ?? 'unknown signal'}`
              : `Compiler exited with status ${result.status}`,
          ]
            .filter(Boolean)
            .join('\n');
    return {
      examplesChecked: examples.length,
      diagnostics,
    };
  } finally {
    cleanupScratch();
  }
}

const REPO_SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT_DIR = path.resolve(REPO_SCRIPTS_DIR, '..');

function resolveTsxCli(root) {
  const candidate = path.join(path.resolve(root), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (fs.existsSync(candidate)) return candidate;
  const fallback = path.join(REPO_ROOT_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (fs.existsSync(fallback)) return fallback;
  throw new Error(`tsx CLI not found at ${candidate} or ${fallback}`);
}

export function executeTypedExample(root, example) {
  const absoluteRoot = path.resolve(root);
  const runDir = fs.existsSync(path.join(absoluteRoot, 'scripts'))
    ? path.join(absoluteRoot, 'scripts')
    : absoluteRoot;
  sweepStaleDocsScratch(runDir);
  const extension = example.language === 'tsx' ? '.tsx' : '.mts';
  const tempPath = path.join(
    runDir,
    `.docs-exec-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}${extension}`
  );
  const cleanupScratch = registerScratchCleanup(tempPath);
  const tsxCli = resolveTsxCli(absoluteRoot);

  try {
    fs.writeFileSync(tempPath, example.source);
    const result = spawnSync(process.execPath, [tsxCli, tempPath], {
      cwd: absoluteRoot,
      encoding: 'utf8',
    });
    if (result.error) throw result.error;
    return {
      status: result.status,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
      signal: result.signal ?? null,
    };
  } finally {
    cleanupScratch();
  }
}

export function runExecutableDocsExamples(
  root,
  targets = [
    {
      file: path.join('docs', 'GETTING_STARTED.md'),
      match: /createFetchHandler/,
      expectedOutput: 'Review the release',
    },
    {
      file: path.join('docs', 'GETTING_STARTED.md'),
      match: /toBeAccessible/,
    },
    {
      file: 'README.md',
      match: /from ['"]valdevra\/signals['"]/,
    },
    {
      file: path.join('packages', 'core', 'README.md'),
      match: /createValdevraApp/,
      expectedOutput: 'eu-west-2',
    },
    {
      file: path.join('packages', 'server', 'README.md'),
      match: /createFetchHandler/,
    },
    {
      file: path.join('packages', 'react', 'README.md'),
      match: /ValdevraProvider/,
    },
    {
      file: path.join('packages', 'types', 'README.md'),
      match: /@valdevra\/types/,
    },
  ]
) {
  const absoluteRoot = path.resolve(root);
  const outputs = [];
  const failures = [];
  let examplesExecuted = 0;

  for (const target of targets) {
    const filePath = path.join(absoluteRoot, target.file);
    if (!fs.existsSync(filePath)) {
      failures.push(`${target.file}: markdown file not found`);
      continue;
    }
    const markdown = fs.readFileSync(filePath, 'utf8');
    const examples = extractTypedExamples(markdown);
    const matching = target.match
      ? examples.filter((example) => target.match.test(example.source))
      : examples;

    if (matching.length === 0) {
      failures.push(`${target.file}: no matching typed example found`);
      continue;
    }

    for (const example of matching) {
      examplesExecuted += 1;
      const run = executeTypedExample(absoluteRoot, example);
      outputs.push({ file: target.file, stdout: run.stdout, stderr: run.stderr, status: run.status });
      if (run.status !== 0) {
        failures.push(
          `${target.file}: exited with status ${run.status ?? run.signal ?? 'unknown'}${run.stderr ? ` (${run.stderr.trim()})` : ''}`
        );
        continue;
      }
      if (target.expectedOutput && !run.stdout.includes(target.expectedOutput)) {
        failures.push(
          `${target.file}: expected stdout to include "${target.expectedOutput}", got ${JSON.stringify(run.stdout.trim())}`
        );
      }
    }
  }

  return { examplesExecuted, outputs, failures };
}

function resolveCliBin(root) {
  const candidate = path.join(path.resolve(root), 'packages', 'cli', 'src', 'bin.ts');
  if (fs.existsSync(candidate)) return candidate;
  const fallback = path.join(REPO_ROOT_DIR, 'packages', 'cli', 'src', 'bin.ts');
  if (fs.existsSync(fallback)) return fallback;
  throw new Error(`CLI entry not found at ${candidate} or ${fallback}`);
}

export function runCliDocsWalkthrough(root = REPO_ROOT_DIR) {
  const absoluteRoot = path.resolve(root);
  const tsxCli = resolveTsxCli(absoluteRoot);
  const cliBin = resolveCliBin(absoluteRoot);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-walkthrough-'));
  const appDir = path.join(tmpDir, 'demo-app');
  const stepsExecuted = [];

  const execCli = (args, cwd = tmpDir) => {
    const res = spawnSync(process.execPath, [tsxCli, cliBin, ...args], {
      cwd,
      encoding: 'utf8',
    });
    if (res.error) throw res.error;
    if (res.status !== 0) {
      throw new Error(
        `CLI step "valdevra ${args.join(' ')}" exited ${res.status ?? res.signal ?? 'unknown'}: ${(res.stderr || res.stdout || '').trim()}`
      );
    }
    return (res.stdout ?? '').trim();
  };

  try {
    execCli(['create', 'demo-app', '--target', 'node', '--port', '4321']);
    stepsExecuted.push('create');
    if (!fs.existsSync(path.join(appDir, 'server.ts'))) {
      throw new Error('CLI create did not emit demo-app/server.ts');
    }

    execCli(['generate', 'resource', 'Task', '--fields', 'title:string,done:boolean', '--out', appDir]);
    stepsExecuted.push('generate resource');

    execCli(['generate', 'view', 'TaskCard', '--out', appDir]);
    stepsExecuted.push('generate view');

    execCli(['generate', 'module', 'MetricsFeed', '--out', appDir]);
    stepsExecuted.push('generate module');
    if (!fs.existsSync(path.join(appDir, 'src', 'modules', 'metrics-feed.module.ts'))) {
      throw new Error('CLI generate module did not emit src/modules/metrics-feed.module.ts');
    }

    execCli(['format', '--write', appDir, '--json']);
    const fmtCheckReport = JSON.parse(execCli(['format', '--check', appDir, '--json']));
    stepsExecuted.push('format --check');
    if (fmtCheckReport.passed !== true) {
      throw new Error(`CLI format --check expected clean workspace after write, got ${JSON.stringify(fmtCheckReport)}`);
    }

    const lintReport = JSON.parse(execCli(['lint', appDir, '--json']));
    stepsExecuted.push('lint');
    if (lintReport.passed !== true || lintReport.score !== 100) {
      throw new Error(`CLI lint walkthrough expected 100/100 pass, got ${JSON.stringify(lintReport)}`);
    }

    const buildOut = execCli(['build', appDir, '--target', 'client', '--compile-only', '--json']);
    stepsExecuted.push('build --compile-only');
    if (!buildOut || !fs.existsSync(path.join(appDir, '.valdevra', 'dist', 'manifest.json'))) {
      throw new Error('CLI build --compile-only did not emit .valdevra/dist/manifest.json');
    }

    const previewReport = JSON.parse(execCli(['preview', appDir, '--smoke', '--json']));
    stepsExecuted.push('preview --smoke');
    if (previewReport.mode !== 'smoke' || previewReport.status !== 200) {
      throw new Error(`CLI preview --smoke failed: ${JSON.stringify(previewReport)}`);
    }

    const securityReport = JSON.parse(execCli(['audit', 'security', appDir, '--json']));
    stepsExecuted.push('audit security');
    if (securityReport.passed !== true || securityReport.score !== 100) {
      throw new Error(`CLI audit security failed: ${JSON.stringify(securityReport)}`);
    }

    const upgradeReport = JSON.parse(execCli(['upgrade', appDir, '--dry-run', '--json']));
    stepsExecuted.push('upgrade --dry-run');
    if (upgradeReport.mode !== 'dry-run' || !Array.isArray(upgradeReport.findings)) {
      throw new Error(`CLI upgrade --dry-run returned unexpected output: ${JSON.stringify(upgradeReport)}`);
    }

    const docsReport = JSON.parse(execCli(['docs', 'cli', '--dir', absoluteRoot, '--json']));
    stepsExecuted.push('docs cli');
    if (docsReport.selectedTopic?.id !== 'cli') {
      throw new Error(`CLI docs cli returned unexpected topic: ${JSON.stringify(docsReport)}`);
    }

    const existingRepoDir = path.join(tmpDir, 'existing-repo');
    fs.mkdirSync(existingRepoDir, { recursive: true });
    const initReport = JSON.parse(execCli(['init', existingRepoDir, '--target', 'node', '--json']));
    stepsExecuted.push('init');
    if (!initReport.createdFiles?.includes('valdevra.config.ts')) {
      throw new Error(`CLI init did not create valdevra.config.ts: ${JSON.stringify(initReport)}`);
    }

    return { ok: true, stepsExecuted, failures: [] };
  } catch (err) {
    return {
      ok: false,
      stepsExecuted,
      failures: [err instanceof Error ? err.message : String(err)],
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const result = checkTypedExamples(root);
  if (result.diagnostics) {
    console.error(result.diagnostics);
    process.exitCode = 1;
  } else {
    console.log(`TypeScript documentation examples checked: ${result.examplesChecked}; errors: 0`);
    const execResult = runExecutableDocsExamples(root);
    const cliResult = runCliDocsWalkthrough(root);
    if (execResult.failures.length > 0 || cliResult.failures.length > 0) {
      if (execResult.failures.length > 0) console.error(execResult.failures.join('\n'));
      if (cliResult.failures.length > 0) console.error(cliResult.failures.join('\n'));
      process.exitCode = 1;
    } else {
      console.log(
        `Executable documentation walkthroughs verified: ${execResult.examplesExecuted} TS/TSX + ${cliResult.stepsExecuted.length}-step CLI tutorial; failures: 0`
      );
    }
  }
}
