import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEMVER_RE } from './bump-version.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DATE_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function assertValidIsoDate(dateIso) {
  const match = DATE_ISO_RE.exec(String(dateIso ?? ''));
  if (!match) {
    throw new Error(`Invalid release date "${String(dateIso)}". Expected YYYY-MM-DD.`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date "${String(dateIso)}".`);
  }
}

export function updateChangelogForRelease(
  markdown,
  nextVersion,
  dateIso = new Date().toISOString().slice(0, 10),
  { manual = false } = {}
) {
  if (typeof nextVersion !== 'string' || !SEMVER_RE.test(nextVersion)) {
    throw new Error(`Invalid SemVer "${String(nextVersion)}".`);
  }
  assertValidIsoDate(dateIso);
  const heading = `## \`${nextVersion}\``;
  const escapedVersion = nextVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const headingRe = new RegExp(`^## \`${escapedVersion}\`(?:\\s|$)`, 'm');
  if (headingRe.test(markdown)) {
    return markdown;
  }
  const label = manual ? 'Manual Release' : 'Automated Release';
  const note = manual
    ? '> Release prepared manually for `valdevra`. See the GitHub Release notes for the complete commit list.'
    : '> Release prepared by `.github/workflows/release.yml` for `valdevra`. See the GitHub Release notes for the complete commit list.';
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const section = [`${heading} — ${label} (${dateIso})`, '', note, ''].join(eol);

  const firstReleaseIdx = markdown.search(/^## `/m);
  if (firstReleaseIdx === -1) {
    return `${markdown.trimEnd()}${eol}${eol}${section}${eol}`;
  }
  return `${markdown.slice(0, firstReleaseIdx)}${section}${eol}${markdown.slice(firstReleaseIdx)}`;
}

function main() {
  let manual = false;
  const positional = [];
  for (const arg of process.argv.slice(2)) {
    if (arg === '--manual') {
      manual = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else {
      positional.push(arg.trim());
    }
  }
  const version = positional[0];
  const dateIso = positional[1] || new Date().toISOString().slice(0, 10);
  if (!version || positional.length > 2) {
    console.error('Usage: node scripts/release-changelog.mjs <semver> [YYYY-MM-DD] [--manual]');
    process.exitCode = 1;
    return;
  }
  const changelogPath = path.join(rootDir, 'CHANGELOG.md');
  const current = fs.readFileSync(changelogPath, 'utf8');
  const next = updateChangelogForRelease(current, version, dateIso, { manual });
  if (next !== current) {
    fs.writeFileSync(changelogPath, next, 'utf8');
    console.log(`Updated CHANGELOG.md with section for ${version} (${dateIso}${manual ? ', manual' : ''}).`);
  } else {
    console.log(`CHANGELOG.md already contains section for ${version}.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
