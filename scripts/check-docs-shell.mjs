import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listMarkdownFiles } from './check-docs.mjs';

function extractShellCommands(markdown) {
  const lines = markdown.split(/\r?\n/);
  const commands = [];
  let fenceCharacter = '';
  let fenceLength = 0;
  let language = '';

  for (let index = 0; index < lines.length; index += 1) {
    const opening = lines[index].match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (!fenceCharacter && opening) {
      fenceCharacter = opening[1][0];
      fenceLength = opening[1].length;
      language = opening[2].trim().split(/\s+/, 1)[0].toLowerCase();
      continue;
    }
    if (!fenceCharacter) continue;

    const closing = lines[index].match(/^\s{0,3}(`+|~+)\s*$/);
    if (closing && closing[1][0] === fenceCharacter && closing[1].length >= fenceLength) {
      fenceCharacter = '';
      fenceLength = 0;
      language = '';
      continue;
    }
    if (language !== 'bash' && language !== 'sh') continue;

    for (const command of lines[index].split(/\s*(?:&&|\|\||;)\s*/)) {
      const trimmed = command.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        commands.push({ line: index + 1, command: trimmed });
      }
    }
  }
  return commands;
}

function stripQuotes(value) {
  return value.replace(/^(['"])(.*)\1$/, '$2');
}

function internalPackageName(argument) {
  return stripQuotes(argument).match(/^(@valdevra\/[^@/]+)(?:@.*)?$/)?.[1] ?? null;
}

function extractNpxPackageTargets(argsText) {
  const tokens = argsText.split(/\s+/).filter(Boolean);
  const targets = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === '--') {
      if (tokens[i + 1]) targets.push(tokens[i + 1]);
      break;
    }
    if (token === '-p' || token === '--package') {
      if (tokens[i + 1]) {
        targets.push(tokens[i + 1]);
        i += 1;
      }
      continue;
    }
    if (token.startsWith('--package=')) {
      targets.push(token.slice('--package='.length));
      continue;
    }
    if (token.startsWith('-')) continue;
    targets.push(token);
    break;
  }
  return targets;
}

export function checkShellExamples(root) {
  const absoluteRoot = path.resolve(root);
  const scripts = JSON.parse(fs.readFileSync(path.join(absoluteRoot, 'package.json'), 'utf8')).scripts ?? {};
  const workspacePackages = new Set();
  const privateWorkspacePackages = new Set();
  const packagesRoot = path.join(absoluteRoot, 'packages');
  for (const entry of fs.readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(packagesRoot, entry.name, 'package.json');
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (typeof manifest.name === 'string') {
        workspacePackages.add(manifest.name);
        if (manifest.private === true) privateWorkspacePackages.add(manifest.name);
      }
    }
  }

  const brokenCommands = [];
  let commandsChecked = 0;
  for (const markdownFile of listMarkdownFiles(absoluteRoot)) {
    const relativeFile = path.relative(absoluteRoot, markdownFile);
    const markdown = fs.readFileSync(markdownFile, 'utf8');
    for (const { line, command: rawCommand } of extractShellCommands(markdown)) {
      commandsChecked += 1;
      const command = rawCommand.replace(/^\(\s*/, '').replace(/\s*\)$/, '').trim();
      const location = `${relativeFile}:${line}`;
      const runMatch = command.match(/^npm(?:\.cmd)?\s+(?:run|run-script)\s+([^\s]+)/);
      if (runMatch && !scripts[stripQuotes(runMatch[1])]) {
        brokenCommands.push(`${location}: npm script "${stripQuotes(runMatch[1])}" does not exist`);
        continue;
      }

      const installMatch = command.match(/^npm(?:\.cmd)?\s+(?:install|i|add)\s+(.+)/);
      const npxMatch = command.match(/^npx(?:\.cmd)?\s+(.+)/);
      const referencedPackages = installMatch
        ? installMatch[1].split(/\s+/).filter((argument) => !argument.startsWith('-'))
        : npxMatch
          ? extractNpxPackageTargets(npxMatch[1])
          : [];
      for (const argument of referencedPackages) {
        const packageName = internalPackageName(argument);
        if (!packageName) continue;
        if (!workspacePackages.has(packageName)) {
          brokenCommands.push(`${location}: workspace package "${packageName}" does not exist`);
        } else if (privateWorkspacePackages.has(packageName)) {
          brokenCommands.push(
            `${location}: private workspace package "${packageName}" is not published to npm; use unscoped "valdevra"`
          );
        }
      }

      const nodeScript = command.match(/^node\s+(['"]?)(scripts[\\/][^\s'"]+)\1(?:\s|$)/);
      if (nodeScript && !fs.existsSync(path.resolve(absoluteRoot, nodeScript[2]))) {
        brokenCommands.push(`${location}: script "${nodeScript[2]}" does not exist`);
      }

      if (/^set\s+(?:[^\n]*\s)?(?:-[a-zA-Z]*o|-o)\s+pipefail\b/.test(command)) {
        brokenCommands.push(
          `${location}: non-POSIX "set -o pipefail" fails under /bin/sh (dash); use "set -eu" for portable snippets`
        );
      }
    }
  }
  return { commandsChecked, brokenCommands };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const result = checkShellExamples(root);
  console.log(
    `Shell documentation commands checked: ${result.commandsChecked}; broken references: ${result.brokenCommands.length}`
  );
  for (const issue of result.brokenCommands) console.error(issue);
  if (result.brokenCommands.length > 0) process.exitCode = 1;
}
