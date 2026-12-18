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

function internalPackageName(argument) {
  return argument.match(/^(@valdevra\/[^@/]+)(?:@.*)?$/)?.[1] ?? null;
}

export function checkShellExamples(root) {
  const absoluteRoot = path.resolve(root);
  const scripts = JSON.parse(fs.readFileSync(path.join(absoluteRoot, 'package.json'), 'utf8')).scripts ?? {};
  const workspacePackages = new Set();
  const packagesRoot = path.join(absoluteRoot, 'packages');
  for (const entry of fs.readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(packagesRoot, entry.name, 'package.json');
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (typeof manifest.name === 'string') workspacePackages.add(manifest.name);
    }
  }

  const brokenCommands = [];
  let commandsChecked = 0;
  for (const markdownFile of listMarkdownFiles(absoluteRoot)) {
    const relativeFile = path.relative(absoluteRoot, markdownFile);
    const markdown = fs.readFileSync(markdownFile, 'utf8');
    for (const { line, command } of extractShellCommands(markdown)) {
      commandsChecked += 1;
      const location = `${relativeFile}:${line}`;
      const runMatch = command.match(/^npm(?:\.cmd)?\s+run\s+([^\s]+)/);
      if (runMatch && !scripts[runMatch[1]]) {
        brokenCommands.push(`${location}: npm script "${runMatch[1]}" does not exist`);
        continue;
      }

      const installMatch = command.match(/^npm(?:\.cmd)?\s+install\s+(.+)/);
      const npxMatch = command.match(/^npx\s+(@valdevra\/[^/\s]+)(?:\s|$)/);
      const referencedPackages = installMatch
        ? installMatch[1].split(/\s+/).filter((argument) => !argument.startsWith('-'))
        : npxMatch
          ? [npxMatch[1]]
          : [];
      for (const argument of referencedPackages) {
        const packageName = internalPackageName(argument);
        if (packageName && !workspacePackages.has(packageName)) {
          brokenCommands.push(`${location}: workspace package "${packageName}" does not exist`);
        }
      }

      const nodeScript = command.match(/^node\s+(scripts[\\/][^\s]+)/);
      if (nodeScript && !fs.existsSync(path.resolve(absoluteRoot, nodeScript[1]))) {
        brokenCommands.push(`${location}: script "${nodeScript[1]}" does not exist`);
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
