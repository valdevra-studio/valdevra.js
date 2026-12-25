import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEMVER_RE } from './bump-version.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function updateChangelogForRelease(markdown, nextVersion, dateIso = new Date().toISOString().slice(0, 10)) {
  if (!SEMVER_RE.test(nextVersion)) {
    throw new Error(`Invalid SemVer "${String(nextVersion)}".`);
  }
  const heading = `## \`${nextVersion}\``;
  if (markdown.includes(heading)) {
    return markdown;
  }
  const section = [
    `${heading} — Automated Release (${dateIso})`,
    '',
    '> Release prepared by `.github/workflows/release.yml` for `@valdevra/valdevra`. See the GitHub Release notes for the complete commit list.',
    '',
  ].join('\n');

  const firstReleaseIdx = markdown.search(/^## `/m);
  if (firstReleaseIdx === -1) {
    return `${markdown.trimEnd()}\n\n${section}\n`;
  }
  return `${markdown.slice(0, firstReleaseIdx)}${section}\n${markdown.slice(firstReleaseIdx)}`;
}

function main() {
  const version = process.argv[2]?.trim();
  const dateIso = process.argv[3]?.trim() || new Date().toISOString().slice(0, 10);
  if (!version) {
    console.error('Usage: node scripts/release-changelog.mjs <semver> [YYYY-MM-DD]');
    process.exitCode = 1;
    return;
  }
  const changelogPath = path.join(rootDir, 'CHANGELOG.md');
  const current = fs.readFileSync(changelogPath, 'utf8');
  const next = updateChangelogForRelease(current, version, dateIso);
  if (next !== current) {
    fs.writeFileSync(changelogPath, next, 'utf8');
    console.log(`Updated CHANGELOG.md with section for ${version} (${dateIso}).`);
  } else {
    console.log(`CHANGELOG.md already contains section for ${version}.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
