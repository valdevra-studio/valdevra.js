import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const IGNORED_DIRECTORIES = new Set(['.git', 'dist', 'node_modules']);

export function listMarkdownFiles(root) {
  const files = [];
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) continue;
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(fullPath);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) files.push(fullPath);
    }
  };
  visit(root);
  return files;
}

function removeFencedCode(markdown) {
  const lines = markdown.split(/\r?\n/);
  const output = [];
  let fenceCharacter = '';
  let fenceLength = 0;

  for (const line of lines) {
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!fenceCharacter && fence) {
      fenceCharacter = fence[1][0];
      fenceLength = fence[1].length;
      output.push('');
      continue;
    }
    if (fenceCharacter) {
      const closing = line.match(/^\s{0,3}(`+|~+)\s*$/);
      if (closing && closing[1][0] === fenceCharacter && closing[1].length >= fenceLength) {
        fenceCharacter = '';
        fenceLength = 0;
      }
      output.push('');
      continue;
    }
    output.push(line);
  }
  return output.join('\n');
}

function headingSlugs(markdown) {
  const slugs = new Set();
  const counts = new Map();
  for (const match of removeFencedCode(markdown).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const title = match[1]
      .replace(/`([^`]*)`/g, '$1')
      .replace(/<[^>]*>/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[!*_~]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-');
    const count = counts.get(title) ?? 0;
    counts.set(title, count + 1);
    slugs.add(count === 0 ? title : `${title}-${count}`);
  }
  return slugs;
}

function markdownLinks(markdown) {
  const source = removeFencedCode(markdown);
  return [...source.matchAll(/!?(\[[^\]]*\])\(([^)]+)\)/g)].map((match) => ({
    target: match[2].trim().replace(/^<(.+)>$/, '$1').split(/\s+/, 1)[0],
    offset: match.index,
  }));
}

export function checkMarkdownTree(root) {
  const absoluteRoot = path.resolve(root);
  const files = listMarkdownFiles(absoluteRoot);
  const content = new Map(files.map((file) => [file, fs.readFileSync(file, 'utf8')]));
  const slugs = new Map(files.map((file) => [file, headingSlugs(content.get(file))]));
  const brokenLinks = [];
  let localLinksChecked = 0;

  for (const file of files) {
    for (const { target, offset } of markdownLinks(content.get(file))) {
      if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;
      localLinksChecked += 1;
      const location = `${path.relative(absoluteRoot, file)}:${content
        .get(file)
        .slice(0, offset)
        .split('\n').length}`;
      let decodedTarget;
      try {
        decodedTarget = decodeURIComponent(target);
      } catch {
        brokenLinks.push(`${location}: malformed URL encoding in "${target}"`);
        continue;
      }

      const hashIndex = decodedTarget.indexOf('#');
      const pathname = (hashIndex < 0 ? decodedTarget : decodedTarget.slice(0, hashIndex)).split('?')[0];
      const fragment = hashIndex < 0 ? '' : decodedTarget.slice(hashIndex + 1);
      const destination = pathname.startsWith('/')
        ? path.resolve(absoluteRoot, pathname.slice(1))
        : path.resolve(path.dirname(file), pathname || path.basename(file));
      const relativeDestination = path.relative(absoluteRoot, destination);
      if (
        relativeDestination === '..' ||
        relativeDestination.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativeDestination)
      ) {
        brokenLinks.push(`${location}: "${target}" resolves outside the repository`);
        continue;
      }
      if (!fs.existsSync(destination)) {
        brokenLinks.push(`${location}: target "${target}" does not exist`);
        continue;
      }
      if (fragment && fs.statSync(destination).isFile() && destination.toLowerCase().endsWith('.md')) {
        if (!slugs.get(destination)?.has(fragment.toLowerCase())) {
          brokenLinks.push(`${location}: heading "${fragment}" not found in "${target.split('#')[0] || path.basename(file)}"`);
        }
      }
    }
  }

  return { markdownFiles: files.length, localLinksChecked, brokenLinks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const result = checkMarkdownTree(root);
  console.log(
    `Markdown files: ${result.markdownFiles}; local links checked: ${result.localLinksChecked}; broken: ${result.brokenLinks.length}`
  );
  for (const issue of result.brokenLinks) console.error(issue);
  if (result.brokenLinks.length > 0) process.exitCode = 1;
}
