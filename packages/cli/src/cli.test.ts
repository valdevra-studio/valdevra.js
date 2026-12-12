import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runValdevraCli } from './index.ts';

test('@valdevra/cli: version, doctor, create, generate resource & generate plugin to disk', async () => {
  const logs: string[] = [];
  const errors: string[] = [];
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-'));

  try {
    const verCode = await runValdevraCli(['--version'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(verCode, 0);
    assert.ok(logs.some((l) => l.includes('valdevra 1.0.0')));

    const docCode = await runValdevraCli(['doctor'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(docCode, 0);
    assert.ok(logs.some((l) => l.includes('Universal Pro Audit: 12/12')));

    const createCode = await runValdevraCli(
      ['create', 'acme-api', '--target', 'node', '--port', '4000'],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(createCode, 0);
    const projectDir = path.join(tmpRoot, 'acme-api');
    assert.ok(fs.existsSync(path.join(projectDir, 'package.json')));
    assert.ok(fs.existsSync(path.join(projectDir, 'server.ts')));

    const genResCode = await runValdevraCli(
      ['generate', 'resource', 'Ticket', '--fields', 'subject:string,priority:number', '--auth', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genResCode, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/schemas/ticket.schema.ts')));
    assert.ok(fs.existsSync(path.join(projectDir, 'src/routes/api/ticket.ts')));

    const genPluginCode = await runValdevraCli(
      ['generate', 'plugin', 'audit-trail', '--permissions', 'telemetry:read', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genPluginCode, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/plugins/audit-trail/manifest.ts')));
    assert.ok(fs.existsSync(path.join(projectDir, 'src/plugins/audit-trail/index.ts')));

    const infoCode = await runValdevraCli(['info'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(infoCode, 0);
    assert.ok(logs.some((l) => l.includes('Packages: @valdevra/types')));

    const testCode = await runValdevraCli(['test', projectDir], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(testCode, 0);

    const helpCode = await runValdevraCli(['--help'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(helpCode, 0);
    assert.ok(logs.some((l) => l.includes('lint [dir]') && l.includes('build [dir]')));

    const badCode = await runValdevraCli(['nonexistent'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(badCode, 1);
    assert.ok(errors.some((e) => e.includes('Unknown command')));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
