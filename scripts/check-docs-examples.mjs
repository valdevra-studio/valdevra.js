import fs from 'node:fs';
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

export function checkTypedExamples(root) {
  const absoluteRoot = path.resolve(root);
  const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
  const examples = [];
  for (const markdownFile of listMarkdownFiles(absoluteRoot)) {
    const source = fs.readFileSync(markdownFile, 'utf8');
    extractTypedExamples(source).forEach((example, index) => {
      const extension = example.language === 'tsx' ? '.tsx' : '.ts';
      examples.push({
        file: markdownFile,
        path: path.join(
          scriptsDirectory,
          `.docs-example-${process.pid}-${examples.length}-${index}${extension}`
        ),
        source: example.source,
      });
    });
  }

  if (examples.length === 0) return { examplesChecked: 0, diagnostics: '' };

  const configPath = path.join(scriptsDirectory, `.docs-example-tsconfig-${process.pid}.json`);
  try {
    for (const example of examples) fs.writeFileSync(example.path, example.source);
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        extends: '../tsconfig.json',
        files: examples.map((example) =>
          `./${path.relative(scriptsDirectory, example.path).split(path.sep).join('/')}`
        ),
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
    for (const example of examples) fs.rmSync(example.path, { force: true });
    fs.rmSync(configPath, { force: true });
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
  }
}
