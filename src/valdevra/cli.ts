import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { runUniversalCoreAudit } from './audit.ts';
import { generatePluginScaffold, generateResourceScaffold, type ScaffoldFieldSpec } from './codegen.ts';
import { defineConfig, generateProjectFiles, type RoutingMode, type RuntimeTarget } from './config.ts';
import { VALDEVRA_RELEASE, VALDEVRA_SDK_VERSION } from './runtime.ts';

export interface ValdevraCliIO {
  cwd?: string;
  log?: (line: string) => void;
  error?: (line: string) => void;
}

const CLI_HELP = `Valdevra CLI v${VALDEVRA_RELEASE} (SDK ${VALDEVRA_SDK_VERSION})

Usage:
  valdevra <command> [options]

Commands:
  create <name>               Scaffold a full-stack Valdevra.js Pro project to disk
    --target <edge|node|static>
    --routing <file-based|declarative>
    --port <number>
    --out <dir>
    --force

  generate resource <name>    Generate typed schema, repository, REST routes & Node test
    --fields <name:type,...>  Example: title:string,replicas:number,active:boolean
    --auth                    Require Bearer auth on generated endpoints
    --out <dir>

  generate plugin <id>        Generate a @valdevra/core SDK plugin manifest, entry & test
    --name <displayName>
    --permissions <a,b>
    --ext <extensionPointId>
    --out <dir>

  test [dir]                  Execute native node --test suite in project directory
  typecheck [dir]             Execute strict TypeScript check (tsc --noEmit) in project directory
  lint [dir]                  Validate TypeScript contracts across project directory
  build [dir]                 Build production bundle (Vite when present) and verify strict types
  info                        Show SDK version, package architecture, and adapter support
  doctor                      Verify Node runtime, package boundaries & run Pro audit
  audit                       Execute the 12-check Universal Node/Edge Pro Core Audit
  --version, -v               Print framework and SDK versions
  --help, -h                  Show this help message
`;

function ensureInsideDir(rootDir: string, relativePath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relativePath);
  if (
    resolvedTarget !== resolvedRoot &&
    !resolvedTarget.startsWith(resolvedRoot + path.sep)
  ) {
    throw new Error(`Refusing to write outside target directory: "${relativePath}"`);
  }
  return resolvedTarget;
}

function writeScaffoldFiles(
  targetDir: string,
  files: Array<{ path: string; content: string }>,
  overwrite = true
): string[] {
  const written: string[] = [];
  for (const file of files) {
    const absPath = ensureInsideDir(targetDir, file.path);
    if (!overwrite && fs.existsSync(absPath)) {
      throw new Error(`File already exists: ${file.path} (pass --force to overwrite)`);
    }
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, file.content, 'utf8');
    written.push(file.path);
  }
  return written;
}

function parseFieldSpecs(rawFields?: string): ScaffoldFieldSpec[] {
  if (!rawFields || !rawFields.trim()) {
    return [{ name: 'title', type: 'string', required: true, min: 2 }];
  }
  return rawFields
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part): ScaffoldFieldSpec => {
      const [name, rawType = 'string'] = part.split(':').map((s) => s.trim());
      const type =
        rawType === 'number' || rawType === 'boolean' || rawType === 'enum'
          ? rawType
          : 'string';
      return {
        name: name || 'field',
        type,
        required: true,
        ...(type === 'string' ? { min: 2 } : {}),
      };
    });
}

export async function runValdevraCli(
  argv: string[],
  io: ValdevraCliIO = {}
): Promise<number> {
  const cwd = path.resolve(io.cwd ?? process.cwd());
  const log = io.log ?? ((line: string) => console.log(line));
  const error = io.error ?? ((line: string) => console.error(line));

  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h') || argv[0] === 'help') {
    log(CLI_HELP);
    return 0;
  }

  if (argv.includes('--version') || argv.includes('-v') || argv[0] === 'version') {
    log(`valdevra ${VALDEVRA_RELEASE} (SDK ${VALDEVRA_SDK_VERSION})`);
    return 0;
  }

  const [command, ...rest] = argv;

  if (command === 'audit') {
    const report = await runUniversalCoreAudit('node');
    for (const chk of report.checks) {
      log(`[${chk.status.toUpperCase()}] ${chk.name} (${chk.durationMs}ms) — ${chk.detail}`);
    }
    log(`Audit summary: ${report.passed} passed, ${report.failed} failed (${report.totalDurationMs}ms)`);
    return report.failed === 0 ? 0 : 1;
  }

  if (command === 'info') {
    log(`Valdevra Web Framework Pro (VWF) — Release ${VALDEVRA_RELEASE} (SDK ${VALDEVRA_SDK_VERSION})`);
    log(`Node.js: v${process.versions.node} (${process.platform}/${process.arch})`);
    log('Packages: @valdevra/types (0 deps) · @valdevra/core (0 deps) · @valdevra/react (peer: react) · @valdevra/server (optional express/ws) · @valdevra/cli');
    log('Adapters: Logger (Pino/Winston) · Validation (Standard Schema v1/Zod/Valibot) · Cache (Memory/Redis) · SQL Pool (pg/sqlite) · Auth (JWT/OIDC) · HTTP (Fetch/Node)');
    return 0;
  }

  if (command === 'test') {
    const targetDir = path.resolve(cwd, rest[0] ?? '.');
    const result = spawnSync(process.execPath, ['--test'], {
      cwd: targetDir,
      encoding: 'utf8',
    });
    if (result.stdout) {
      for (const line of result.stdout.trimEnd().split('\n')) log(line);
    }
    if (result.stderr) {
      for (const line of result.stderr.trimEnd().split('\n')) error(line);
    }
    return result.status ?? 1;
  }

  if (command === 'typecheck' || command === 'lint') {
    const targetDir = path.resolve(cwd, rest[0] ?? '.');
    const tscBin = path.resolve(targetDir, 'node_modules/.bin/tsc');
    const cmd = fs.existsSync(tscBin) ? tscBin : 'tsc';
    const result = spawnSync(cmd, ['--noEmit'], {
      cwd: targetDir,
      encoding: 'utf8',
    });
    if (result.error) {
      error(`Failed to run TypeScript compiler: ${result.error.message}`);
      return 1;
    }
    if (result.stdout) {
      for (const line of result.stdout.trimEnd().split('\n')) log(line);
    }
    if (result.stderr) {
      for (const line of result.stderr.trimEnd().split('\n')) error(line);
    }
    if ((result.status ?? 1) === 0) {
      log(`TypeScript ${command} passed in ${targetDir}`);
    }
    return result.status ?? 1;
  }

  if (command === 'build') {
    const targetDir = path.resolve(cwd, rest[0] ?? '.');
    const viteBin = path.resolve(targetDir, 'node_modules/.bin/vite');
    if (fs.existsSync(viteBin)) {
      const result = spawnSync(viteBin, ['build'], {
        cwd: targetDir,
        encoding: 'utf8',
      });
      if (result.stdout) {
        for (const line of result.stdout.trimEnd().split('\n')) log(line);
      }
      if (result.stderr) {
        for (const line of result.stderr.trimEnd().split('\n')) error(line);
      }
      return result.status ?? 1;
    }
    const tscBin = path.resolve(targetDir, 'node_modules/.bin/tsc');
    const cmd = fs.existsSync(tscBin) ? tscBin : 'tsc';
    const result = spawnSync(cmd, ['--noEmit'], {
      cwd: targetDir,
      encoding: 'utf8',
    });
    if (result.error) {
      error(`Failed to run build verification: ${result.error.message}`);
      return 1;
    }
    if (result.stdout) {
      for (const line of result.stdout.trimEnd().split('\n')) log(line);
    }
    if (result.stderr) {
      for (const line of result.stderr.trimEnd().split('\n')) error(line);
    }
    if ((result.status ?? 1) === 0) {
      log(`Valdevra.js Pro project build verification passed in ${targetDir}`);
    }
    return result.status ?? 1;
  }

  if (command === 'doctor') {
    const [major, minor] = process.versions.node.split('.').map(Number);
    const nodeOk = major > 20 || (major === 20 && minor >= 11);
    log(`Node.js: v${process.versions.node} (${nodeOk ? 'OK' : 'UNSUPPORTED: require >=20.11.0'})`);
    log(`Valdevra SDK: ${VALDEVRA_SDK_VERSION} (Release ${VALDEVRA_RELEASE})`);
    const report = await runUniversalCoreAudit('node');
    log(`Universal Pro Audit: ${report.passed}/${report.checks.length} checks passed in ${report.totalDurationMs}ms`);
    return nodeOk && report.failed === 0 ? 0 : 1;
  }

  if (command === 'create') {
    const parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        target: { type: 'string', default: 'edge' },
        routing: { type: 'string', default: 'file-based' },
        port: { type: 'string', default: '3000' },
        out: { type: 'string' },
        force: { type: 'boolean', default: false },
      },
    });
    const rawName = parsed.positionals[0]?.trim();
    if (!rawName) {
      error('Missing project name. Example: valdevra create my-app --target node');
      return 1;
    }

    const targetValue = parsed.values.target;
    const target: RuntimeTarget =
      targetValue === 'node' || targetValue === 'static' ? targetValue : 'edge';
    const routingValue = parsed.values.routing;
    const routing: RoutingMode =
      routingValue === 'declarative' ? 'declarative' : 'file-based';
    const port = Number(parsed.values.port) || 3000;

    const resolvedConfig = defineConfig({ appName: rawName, target, routing, port });
    const outDir = path.resolve(cwd, parsed.values.out ?? resolvedConfig.appName);

    if (fs.existsSync(outDir) && fs.readdirSync(outDir).length > 0 && !parsed.values.force) {
      error(`Target directory "${outDir}" is not empty. Pass --force to overwrite.`);
      return 1;
    }

    const files = generateProjectFiles(resolvedConfig);
    const written = writeScaffoldFiles(outDir, files, true);
    log(`Created Valdevra.js Pro project "${resolvedConfig.appName}" in ${outDir} (${written.length} files).`);
    return 0;
  }

  if (command === 'generate' || command === 'g') {
    const [kind, ...genRest] = rest;
    if (kind === 'resource') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          fields: { type: 'string' },
          auth: { type: 'boolean', default: false },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const resourceName = parsed.positionals[0]?.trim();
      if (!resourceName) {
        error('Missing resource name. Example: valdevra generate resource Invoice --fields amount:number');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateResourceScaffold({
        resourceName,
        fields: parseFieldSpecs(parsed.values.fields),
        authRequired: parsed.values.auth,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'plugin') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          name: { type: 'string' },
          permissions: { type: 'string', default: 'telemetry:read' },
          ext: { type: 'string', default: 'vwf:middleware' },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const pluginId = parsed.positionals[0]?.trim();
      if (!pluginId) {
        error('Missing plugin id. Example: valdevra generate plugin rate-quota --permissions telemetry:read');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const displayName =
        parsed.values.name?.trim() ||
        pluginId
          .split(/[-_]/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
      const permissions = (parsed.values.permissions ?? 'telemetry:read')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const scaffold = generatePluginScaffold({
        pluginId,
        name: displayName,
        permissions,
        extensionPointId: parsed.values.ext,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    error(`Unknown generator "${kind ?? ''}". Supported: resource, plugin`);
    return 1;
  }

  error(`Unknown command "${command}". Run "valdevra --help" for usage.`);
  return 1;
}
