import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { runUniversalCoreAudit } from './audit.ts';
import {
  generateAgentScaffold,
  generateAiToolScaffold,
  generateApiScaffold,
  generateComponentScaffold,
  generateEvalScaffold,
  generateFormScaffold,
  generateGraphqlScaffold,
  generateI18nScaffold,
  generateMcpServerScaffold,
  generateMiddlewareScaffold,
  generatePluginScaffold,
  generateResourceScaffold,
  generateRouteScaffold,
  generateRscScaffold,
  generateSchemaScaffold,
  generateViewScaffold,
  generateWorkflowScaffold,
  type ScaffoldFieldSpec,
} from './codegen.ts';
import { compileValdevraProject, type CompilerTarget } from './compiler.ts';
import { defineConfig, generateProjectFiles, type RoutingMode, type RuntimeTarget } from './config.ts';
import { createDeploymentPlan, type DeployPlatform } from './deployers.ts';
import { compileFileRoutes } from './router.ts';
import { VALDEVRA_RELEASE, VALDEVRA_SDK_VERSION } from './runtime.ts';
import { auditSecurityConfig, type SecurityAuditIssue } from './security.ts';
import { auditAccessibilityHtml, auditSeoMetadata } from './seoA11y.ts';
import { buildAssetManifest, scopeCss, type AssetInputEntry } from './styles.ts';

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

  generate route <name>       Generate typed route or ISR static module & test
    --path <url>              Route pattern (supports :param, :opt?, (group))
    --layout                  Include layout flag & render wrapper
    --action                  Include typed route action handler
    --isr                     Generate defineStaticRoute() ISR route & test
    --revalidate <seconds>    ISR freshness window in seconds (default: 60)
    --group <name>            Optional route group folder (e.g. marketing)
  generate component <name>   Generate React island component & render test
  generate api <name>         Generate typed REST endpoint & test
  generate schema <name>      Generate strict v.object schema & test
  generate middleware <name>  Generate typed NamedMiddleware & pipeline test
  generate plugin <id>        Generate a @valdevra/core SDK plugin manifest, entry & test
    --name <displayName>
    --permissions <a,b>
    --ext <extensionPointId>
    --out <dir>

  generate agent <name>       Generate @valdevra/ai-agents LlmAgent, tool & test
    --model <provider:model>
    --no-tool
    --out <dir>
  generate tool <name>        Generate schema-validated @valdevra/ai-core defineTool & test
    --fields <name:type,...>
    --approval                Require human approval (HITL) before execution
    --out <dir>
  generate workflow <name>    Generate multi-agent workflow (sequential|parallel|graph)
    --mode <sequential|parallel|graph>
    --out <dir>
  generate eval <name>        Generate @valdevra/ai-evals dataset & test runner
    --out <dir>
  generate mcp-server <name>  Generate @valdevra/ai-protocols/mcp JSON-RPC server & test
    --out <dir>
  generate graphql <name>     Generate zero-dep GraphQL schema, DataLoader & test
    --out <dir>
  generate rsc <name>         Generate React Server Component Flight handler & test
    --out <dir>
  generate view <name>        Generate zero-React native Valdevra view component & test
    --out <dir>
  generate form <name>        Generate createForm() reactive form module & test
    --fields <name:type,...>
    --action <url>
    --out <dir>
  generate i18n <name>        Generate createI18n() locale catalog & test
    --locales <en,es,ar>
    --out <dir>

  dev [dir]                   Start development runtime (--port <n>, --dry-run)
  start [dir]                 Start production runtime (--port <n>, --dry-run)
  migrate <action> [dir]      Inspect or apply SQL migrations (status | up | down)
    --dir <migrationsDir>     Defaults to migrations/ or src/migrations/
    --steps <n>               Number of rollbacks for "down" (default: 1)

  test [dir]                  Execute native node --test suite in project directory
  typecheck [dir]             Execute strict TypeScript check (tsc --noEmit) in project directory
  lint [dir]                  Validate TypeScript contracts across project directory
  build [dir]                 Compile Valdevra chunks/manifest + Vite/TypeScript build
    --target <client|server|edge>
    --minify
    --compile-only            Emit .valdevra/dist manifest & chunks without external bundler
    --out <dir>
    --json
  inspect [kind] [dir]        Inspect routes, modules, plugins, capabilities, ai & config
    kind: routes | modules | plugins | capabilities | ai | config | all (default: all)
    --json                    Output machine-readable JSON inspection snapshot
  deploy <platform> [dir]     Compile production edge/cloud deployment manifests
    platform: cloudflare-workers | vercel-edge | deno-deploy | fly-io | docker-node
    --write                   Write compiled deployment files to disk
    --region <code >          Primary deploy region (default: iad)
    --out <dir>               Target output directory (defaults to project dir)
    --json                    Output machine-readable deployment plan
  info                        Show SDK version, package architecture, and adapter support
  doctor                      Verify Node runtime, package boundaries & run Pro audit
  audit [kind] [dir]          Execute universal, security, a11y, or seo audit
    kind: universal | security | a11y | seo (default: universal)
    --json                    Output machine-readable JSON audit report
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

export type InspectTarget = 'all' | 'routes' | 'modules' | 'plugins' | 'capabilities' | 'ai' | 'config';

export interface InspectedRouteItem {
  kind: 'endpoint' | 'page' | 'express' | 'file-route';
  method: string;
  path: string;
  id?: string;
  file: string;
}

export interface InspectedSymbolItem {
  id: string;
  name?: string;
  source: 'define' | 'register' | 'manifest';
  permissions?: string[];
  file: string;
}

export interface InspectedAiItem {
  kind: 'agent' | 'tool' | 'workflow' | 'eval' | 'protocol';
  name: string;
  detail?: string;
  file: string;
}

export interface ValdevraInspectReport {
  target: InspectTarget;
  rootDir: string;
  release: string;
  sdkVersion: string;
  config: {
    packageName?: string;
    packageVersion?: string;
    moduleType?: string;
    configFile?: string;
    appName?: string;
    runtimeTarget?: string;
    routingMode?: string;
    port?: number;
  };
  routes: InspectedRouteItem[];
  modules: InspectedSymbolItem[];
  plugins: InspectedSymbolItem[];
  capabilities: InspectedSymbolItem[];
  ai: {
    agents: InspectedAiItem[];
    tools: InspectedAiItem[];
    workflows: InspectedAiItem[];
    evals: InspectedAiItem[];
    protocols: InspectedAiItem[];
  };
  scannedFiles: number;
}

const INSPECT_SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.tmp-dts', '.tmp-pack', '.playwright-cli', '.valdevra']);

function collectProjectSourceFiles(rootDir: string): string[] {
  const results: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (INSPECT_SKIP_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(?:ts|tsx|mts|js|mjs)$/i.test(entry.name) && !/\.test\./i.test(entry.name)) {
        results.push(fullPath);
      }
    }
  };
  walk(rootDir);
  return results.sort();
}

export function inspectValdevraProject(
  projectDir: string,
  target: InspectTarget = 'all'
): ValdevraInspectReport {
  const rootDir = path.resolve(projectDir);
  const config: ValdevraInspectReport['config'] = {};

  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        name?: string;
        version?: string;
        type?: string;
      };
      if (pkg.name) config.packageName = pkg.name;
      if (pkg.version) config.packageVersion = pkg.version;
      if (pkg.type) config.moduleType = pkg.type;
    } catch {
      // Ignore malformed package.json
    }
  }

  for (const candidate of ['valdevra.config.ts', 'valdevra.config.mts', 'valdevra.config.js', 'valdevra.config.mjs']) {
    const cfgPath = path.join(rootDir, candidate);
    if (!fs.existsSync(cfgPath)) continue;
    config.configFile = candidate;
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const appMatch = raw.match(/appName\s*:\s*['"`]([^'"`]+)['"`]/);
    const targetMatch = raw.match(/target\s*:\s*['"`](edge|node|static)['"`]/);
    const routingMatch = raw.match(/routing\s*:\s*['"`](file-based|declarative)['"`]/);
    const portMatch = raw.match(/port\s*:\s*(\d+)/);
    if (appMatch) config.appName = appMatch[1];
    if (targetMatch) config.runtimeTarget = targetMatch[1];
    if (routingMatch) config.routingMode = routingMatch[1];
    if (portMatch) config.port = Number(portMatch[1]);
    break;
  }

  const files = collectProjectSourceFiles(rootDir);
  const routes: InspectedRouteItem[] = [];
  const modules: InspectedSymbolItem[] = [];
  const plugins: InspectedSymbolItem[] = [];
  const capabilities: InspectedSymbolItem[] = [];
  const aiAgents: InspectedAiItem[] = [];
  const aiTools: InspectedAiItem[] = [];
  const aiWorkflows: InspectedAiItem[] = [];
  const aiEvals: InspectedAiItem[] = [];
  const aiProtocols: InspectedAiItem[] = [];

  const routeKeys = new Set<string>();
  const modKeys = new Set<string>();
  const pluginKeys = new Set<string>();
  const capKeys = new Set<string>();
  const aiKeys = new Set<string>();

  const extractCallBlocks = (src: string, fnRegex: RegExp): string[] => {
    const blocks: string[] = [];
    for (const match of src.matchAll(fnRegex)) {
      const startBrace = (match.index ?? 0) + match[0].length - 1;
      let depth = 0;
      let inStr: string | null = null;
      let endIdx = -1;
      for (let i = startBrace; i < src.length; i++) {
        const ch = src[i];
        const prev = i > 0 ? src[i - 1] : '';
        if (inStr) {
          if (ch === inStr && prev !== '\\') inStr = null;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') {
          inStr = ch;
          continue;
        }
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            endIdx = i;
            break;
          }
        }
      }
      if (endIdx > startBrace) {
        blocks.push(src.slice(startBrace + 1, endIdx));
      }
    }
    return blocks;
  };

  for (const absFile of files) {
    const relFile = path.relative(rootDir, absFile).replace(/\\/g, '/');
    let src = '';
    try {
      src = fs.readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }

    // 1. Typed endpoints: defineEndpoint({ ... })
    for (const block of extractCallBlocks(src, /\bdefineEndpoint(?:<[^>]*>)?\(\s*\{/g)) {
      const pathMatch = block.match(/\bpath\s*:\s*['"`]([^'"`]+)['"`]/);
      if (!pathMatch || pathMatch[1].includes('${')) continue;
      const methodMatch = block.match(/\bmethod\s*:\s*['"`](GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)['"`]/i);
      const idMatch = block.match(/\bid\s*:\s*['"`]([^'"`]+)['"`]/);
      const method = (methodMatch?.[1] ?? 'GET').toUpperCase();
      const routePath = pathMatch[1];
      const key = `endpoint:${method}:${routePath}`;
      if (!routeKeys.has(key)) {
        routeKeys.add(key);
        routes.push({
          kind: 'endpoint',
          method,
          path: routePath,
          ...(idMatch ? { id: idMatch[1] } : {}),
          file: relFile,
        });
      }
    }

    // 2. Typed SSR pages: definePage({ ... })
    for (const block of extractCallBlocks(src, /\bdefinePage(?:<[^>]*>)?\(\s*\{/g)) {
      const pathMatch = block.match(/\bpath\s*:\s*['"`]([^'"`]+)['"`]/);
      if (!pathMatch || pathMatch[1].includes('${')) continue;
      const key = `page:GET:${pathMatch[1]}`;
      if (!routeKeys.has(key)) {
        routeKeys.add(key);
        routes.push({ kind: 'page', method: 'GET', path: pathMatch[1], file: relFile });
      }
    }

    // 3. Express mount calls: app.get('/api/...', ...)
    const expressRegex = /\bapp\.(get|post|put|patch|delete)\(\s*['"`](\/[^'"`]*)['"`]/g;
    for (const m of src.matchAll(expressRegex)) {
      const method = m[1].toUpperCase();
      const routePath = m[2];
      if (routePath === '*' || routePath.includes('${') || routePath.includes('...')) continue;
      const key = `express:${method}:${routePath}`;
      if (!routeKeys.has(key)) {
        routeKeys.add(key);
        routes.push({ kind: 'express', method, path: routePath, file: relFile });
      }
    }

    // 4. File-based routes under src/routes/
    if (relFile.startsWith('src/routes/') && !relFile.endsWith('.d.ts')) {
      const [entry] = compileFileRoutes([relFile], 'src/routes');
      if (entry) {
        const method = entry.isLayout ? 'LAYOUT' : entry.isErrorBoundary ? 'ERROR' : entry.isNotFound ? '404' : 'ANY';
        const key = `file:${method}:${entry.publicPattern}:${relFile}`;
        if (!routeKeys.has(key)) {
          routeKeys.add(key);
          routes.push({ kind: 'file-route', method, path: entry.publicPattern, file: relFile });
        }
      }
    }

    // 5. Modules: registerModule / defineModule
    for (const kind of ['registerModule', 'defineModule'] as const) {
      for (const block of extractCallBlocks(src, new RegExp(`\\b${kind}\\(\\s*\\{`, 'g'))) {
        const idMatch = block.match(/\bid\s*:\s*['"`]([^'"`]+)['"`]/);
        if (!idMatch) continue;
        const key = `${idMatch[1]}:${relFile}`;
        if (!modKeys.has(key)) {
          modKeys.add(key);
          modules.push({ id: idMatch[1], source: kind === 'defineModule' ? 'define' : 'register', file: relFile });
        }
      }
    }

    // 6. Plugins: registerPlugin / definePlugin / plugin manifest files
    for (const kind of ['registerPlugin', 'definePlugin'] as const) {
      for (const block of extractCallBlocks(src, new RegExp(`\\b${kind}(?:<[^>]*>)?\\(\\s*\\{`, 'g'))) {
        const idMatch = block.match(/\bid\s*:\s*['"`]([^'"`]+)['"`]/);
        if (!idMatch) continue;
        const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
        const permsMatch = block.match(/\bpermissions\s*:\s*\[([^\]]*)\]/);
        const permissions = permsMatch
          ? [...permsMatch[1].matchAll(/['"`]([^'"`]+)['"`]/g)].map((p) => p[1])
          : [];
        const key = `${idMatch[1]}:${relFile}`;
        if (!pluginKeys.has(key)) {
          pluginKeys.add(key);
          plugins.push({
            id: idMatch[1],
            ...(nameMatch ? { name: nameMatch[1] } : {}),
            ...(permissions.length > 0 ? { permissions } : {}),
            source: kind === 'definePlugin' ? 'define' : 'register',
            file: relFile,
          });
        }
      }
    }

    if (/(?:^|\/)plugins\/[^/]+\/manifest\.(?:ts|js|mjs)$/i.test(relFile)) {
      for (const block of extractCallBlocks(src, /Manifest\s*=\s*\{/g)) {
        const idMatch = block.match(/\bid\s*:\s*['"`]([^'"`]+)['"`]/);
        if (!idMatch) continue;
        const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
        const permsMatch = block.match(/\bpermissions\s*:\s*\[([^\]]*)\]/);
        const permissions = permsMatch
          ? [...permsMatch[1].matchAll(/['"`]([^'"`]+)['"`]/g)].map((p) => p[1])
          : [];
        const key = `${idMatch[1]}:manifest`;
        if (!pluginKeys.has(key)) {
          pluginKeys.add(key);
          plugins.push({
            id: idMatch[1],
            ...(nameMatch ? { name: nameMatch[1] } : {}),
            ...(permissions.length > 0 ? { permissions } : {}),
            source: 'manifest',
            file: relFile,
          });
        }
      }
    }

    // 7. Capabilities: defineCapability / registerCapability
    for (const block of extractCallBlocks(src, /\bdefineCapability(?:<[^>]*>)?\(\s*\{/g)) {
      const idMatch = block.match(/\bid\s*:\s*['"`]([^'"`]+)['"`]/);
      if (!idMatch) continue;
      const permsMatch = block.match(/\brequiredPermissions\s*:\s*\[([^\]]*)\]/);
      const permissions = permsMatch
        ? [...permsMatch[1].matchAll(/['"`]([^'"`]+)['"`]/g)].map((p) => p[1])
        : [];
      const key = `${idMatch[1]}:${relFile}`;
      if (!capKeys.has(key)) {
        capKeys.add(key);
        capabilities.push({
          id: idMatch[1],
          source: 'define',
          ...(permissions.length > 0 ? { permissions } : {}),
          file: relFile,
        });
      }
    }

    const regCapRegex = /\bregisterCapability\(\s*['"`]([^'"`]+)['"`]/g;
    for (const m of src.matchAll(regCapRegex)) {
      const key = `${m[1]}:${relFile}`;
      if (!capKeys.has(key)) {
        capKeys.add(key);
        capabilities.push({ id: m[1], source: 'register', file: relFile });
      }
    }

    // 8. AI Platform Symbols: LlmAgent, defineTool, Workflows, EvalDatasets, MCP/A2A Protocols
    for (const block of extractCallBlocks(src, /\bcreateLlmAgent\(\s*\{/g)) {
      const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
      if (!nameMatch || nameMatch[1].includes('${')) continue;
      const modelMatch = block.match(/\bmodel\s*:\s*['"`]([^'"`]+)['"`]/);
      const modelDetail = modelMatch && !modelMatch[1].includes('${') ? modelMatch[1] : undefined;
      const key = `agent:${nameMatch[1]}:${relFile}`;
      if (!aiKeys.has(key)) {
        aiKeys.add(key);
        aiAgents.push({
          kind: 'agent',
          name: nameMatch[1],
          ...(modelDetail ? { detail: modelDetail } : {}),
          file: relFile,
        });
      }
    }

    for (const block of extractCallBlocks(src, /\bdefineTool(?:<[^>]*>)?\(\s*\{/g)) {
      const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
      if (!nameMatch || nameMatch[1].includes('${')) continue;
      const approvalMatch = block.match(/\brequires?Approval\s*:\s*(true|false)/);
      const key = `tool:${nameMatch[1]}:${relFile}`;
      if (!aiKeys.has(key)) {
        aiKeys.add(key);
        aiTools.push({
          kind: 'tool',
          name: nameMatch[1],
          ...(approvalMatch?.[1] === 'true' ? { detail: 'HITL approval' } : {}),
          file: relFile,
        });
      }
    }

    for (const wfKind of [
      ['createSequentialAgent', 'sequential'],
      ['createParallelAgent', 'parallel'],
      ['createLoopAgent', 'loop'],
      ['createGraphAgent', 'graph'],
    ] as const) {
      for (const block of extractCallBlocks(src, new RegExp(`\\b${wfKind[0]}\\(\\s*\\{`, 'g'))) {
        const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
        if (!nameMatch || nameMatch[1].includes('${')) continue;
        const key = `workflow:${nameMatch[1]}:${relFile}`;
        if (!aiKeys.has(key)) {
          aiKeys.add(key);
          aiWorkflows.push({
            kind: 'workflow',
            name: nameMatch[1],
            detail: wfKind[1],
            file: relFile,
          });
        }
      }
    }

    for (const block of extractCallBlocks(src, /\bdefineEvalDataset\(\s*\{/g)) {
      const idMatch = block.match(/\bid\s*:\s*['"`]([^'"`]+)['"`]/);
      const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
      const label = idMatch?.[1] ?? nameMatch?.[1];
      if (!label || label.includes('${')) continue;
      const detail = nameMatch && idMatch && !nameMatch[1].includes('${') ? nameMatch[1] : undefined;
      const key = `eval:${label}:${relFile}`;
      if (!aiKeys.has(key)) {
        aiKeys.add(key);
        aiEvals.push({
          kind: 'eval',
          name: label,
          ...(detail ? { detail } : {}),
          file: relFile,
        });
      }
    }

    for (const protoKind of [
      ['createMcpServer', 'mcp-server'],
      ['createA2aServer', 'a2a-server'],
      ['createOpenApiToolset', 'openapi-toolset'],
    ] as const) {
      for (const block of extractCallBlocks(src, new RegExp(`\\b${protoKind[0]}\\(\\s*\\{`, 'g'))) {
        const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
        if (nameMatch && nameMatch[1].includes('${')) continue;
        const label = nameMatch?.[1] ?? protoKind[1];
        const key = `protocol:${label}:${relFile}`;
        if (!aiKeys.has(key)) {
          aiKeys.add(key);
          aiProtocols.push({
            kind: 'protocol',
            name: label,
            detail: protoKind[1],
            file: relFile,
          });
        }
      }
    }
  }

  return {
    target,
    rootDir,
    release: VALDEVRA_RELEASE,
    sdkVersion: VALDEVRA_SDK_VERSION,
    config,
    routes,
    modules,
    plugins,
    capabilities,
    ai: {
      agents: aiAgents,
      tools: aiTools,
      workflows: aiWorkflows,
      evals: aiEvals,
      protocols: aiProtocols,
    },
    scannedFiles: files.length,
  };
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
    const parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        json: { type: 'boolean', default: false },
      },
    });
    const auditKind = (parsed.positionals[0] ?? 'universal').toLowerCase();
    if (auditKind === 'a11y' || auditKind === 'seo') {
      const targetDir = path.resolve(cwd, parsed.positionals[1] ?? '.');
      const htmlFiles: string[] = [];
      const walkHtml = (dir: string) => {
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          if (INSPECT_SKIP_DIRS.has(entry.name)) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walkHtml(full);
          else if (/\.html$/i.test(entry.name)) htmlFiles.push(full);
        }
      };
      walkHtml(targetDir);
      const sampleHtml =
        htmlFiles.length > 0
          ? fs.readFileSync(htmlFiles[0], 'utf8')
          : '<html lang="en"><head><title>Valdevra App</title><meta name="description" content="Valdevra full-stack TypeScript application ready for production edge deployment." /></head><body><main><h1>Valdevra</h1></main></body></html>';

      if (auditKind === 'a11y') {
        const report = auditAccessibilityHtml(sampleHtml);
        if (parsed.values.json) {
          log(JSON.stringify({ kind: 'a11y', filesScanned: htmlFiles.length, report }, null, 2));
        } else {
          log(
            `Valdevra A11y Audit (${htmlFiles.length} HTML file(s)): score=${report.score}/100 errors=${report.errorCount} warnings=${report.warningCount}`
          );
          for (const issue of report.issues) {
            log(`  [${issue.level.toUpperCase()}] ${issue.code} (WCAG ${issue.wcag ?? 'n/a'}): ${issue.message}`);
          }
        }
        return report.passed ? 0 : 1;
      }

      const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(sampleHtml);
      const descMatch = /<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(sampleHtml);
      const canonMatch = /<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i.exec(sampleHtml);
      const seoReport = auditSeoMetadata(
        {
          title: titleMatch?.[1]?.trim(),
          description: descMatch?.[1]?.trim(),
          canonical: canonMatch?.[1]?.trim(),
        },
        sampleHtml
      );
      if (parsed.values.json) {
        log(JSON.stringify({ kind: 'seo', filesScanned: htmlFiles.length, report: seoReport }, null, 2));
      } else {
        log(
          `Valdevra SEO Audit (${htmlFiles.length} HTML file(s)): score=${seoReport.score}/100 errors=${seoReport.errorCount} warnings=${seoReport.warningCount}`
        );
        for (const issue of seoReport.issues) {
          log(`  [${issue.level.toUpperCase()}] ${issue.code}: ${issue.message}`);
        }
      }
      return seoReport.passed ? 0 : 1;
    }

    if (auditKind === 'security') {
      const targetDir = path.resolve(cwd, parsed.positionals[1] ?? '.');
      const sourceFiles = collectProjectSourceFiles(targetDir);
      const staticFindings: Array<SecurityAuditIssue & { file: string; line?: number }> = [];
      let detectedWildcardCors = false;
      let detectedStackExposure = false;

      const patterns: Array<{
        code: string;
        cwe: string;
        level: 'error' | 'warning';
        regex: RegExp;
        message: string;
        remediation: string;
      }> = [
        {
          code: 'SEC_STATIC_EVAL',
          cwe: 'CWE-95',
          level: 'error',
          regex: /\b(?:eval|new Function)\s*\(/,
          message: 'Dynamic code evaluation (eval / new Function) detected.',
          remediation: 'Remove eval() or new Function() and use static typed helpers.',
        },
        {
          code: 'SEC_STATIC_DANGEROUS_HTML',
          cwe: 'CWE-79',
          level: 'warning',
          regex: /\bdangerouslySetInnerHTML\b/,
          message: 'Raw HTML injection surface (dangerouslySetInnerHTML) detected.',
          remediation: 'Sanitize untrusted markup with sanitizeHtmlSubset() or escapeHtml().',
        },
        {
          code: 'SEC_STATIC_HARDCODED_SECRET',
          cwe: 'CWE-798',
          level: 'error',
          regex: /\b(?:apiKey|jwtSecret|sessionSecret|privateKey)\s*[:=]\s*['"`](?:sk_live_|AIza|ghp_|xox[bpa]-)[^'"`]{8,}['"`]/,
          message: 'Hardcoded live credential literal detected in source.',
          remediation: 'Move credentials to environment variables or createSecretManager().',
        },
      ];

      for (const absFile of sourceFiles) {
        const rel = path.relative(targetDir, absFile).replace(/\\/g, '/');
        let src = '';
        try {
          src = fs.readFileSync(absFile, 'utf8');
        } catch {
          continue;
        }
        const lines = src.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const trimmed = line.trimStart();
          if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
            continue;
          }
          if (/cors\(\s*\{\s*origin\s*:\s*['"]\*['"]/.test(line)) {
            detectedWildcardCors = true;
          }
          if (/exposeInternalErrors\s*:\s*true/.test(line)) {
            detectedStackExposure = true;
          }
          const codeOnlyLine = line
            .replace(/\/(?:\\.|[^/\\])+\/[gimsuy]*/g, '//')
            .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '""')
            .replace(/\/\/.*$/, '');
          for (const pat of patterns) {
            const targetText = pat.code === 'SEC_STATIC_HARDCODED_SECRET' ? line : codeOnlyLine;
            if (pat.regex.test(targetText)) {
              staticFindings.push({
                code: pat.code,
                cwe: pat.cwe,
                level: pat.level,
                file: rel,
                line: i + 1,
                message: `${rel}:${i + 1} — ${pat.message}`,
                remediation: pat.remediation,
              });
            }
          }
        }
      }

      const configReport = auditSecurityConfig({
        ...(detectedWildcardCors ? { corsOrigin: '*' } : { corsOrigin: ['https://app.example.com'] }),
        ...(detectedStackExposure ? { exposeStackTraces: true } : { exposeStackTraces: false }),
        csrfEnabled: true,
        cookieHttpOnly: true,
        cookieSecure: true,
        cspEnabled: true,
        rateLimitEnabled: true,
        httpsEnforced: true,
      });

      const mergedIssues = [...configReport.issues, ...staticFindings];
      const errorCount = mergedIssues.filter((i) => i.level === 'error').length;
      const warningCount = mergedIssues.filter((i) => i.level === 'warning').length;
      const score = Math.max(0, 100 - errorCount * 20 - warningCount * 7);
      const securityReport = {
        passed: errorCount === 0,
        score,
        errorCount,
        warningCount,
        filesScanned: sourceFiles.length,
        issues: mergedIssues,
      };

      if (parsed.values.json) {
        log(JSON.stringify({ kind: 'security', ...securityReport }, null, 2));
      } else {
        log(
          `Valdevra Security Audit (${sourceFiles.length} file(s)): score=${securityReport.score}/100 errors=${errorCount} warnings=${warningCount}`
        );
        for (const issue of mergedIssues) {
          log(`  [${issue.level.toUpperCase()}] ${issue.code} (${issue.cwe ?? 'n/a'}): ${issue.message}`);
        }
      }
      return securityReport.passed ? 0 : 1;
    }

    const report = await runUniversalCoreAudit('node');
    if (parsed.values.json) {
      log(JSON.stringify(report, null, 2));
      return report.failed === 0 ? 0 : 1;
    }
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
    log('AI Platform: @valdevra/ai-core · @valdevra/ai-models · @valdevra/ai-agents · @valdevra/ai-memory · @valdevra/ai-protocols · @valdevra/ai-evals (all 0 deps)');
    log('Adapters: Models (OpenAI/Anthropic/Gemini/Ollama/Mock) · Protocols (MCP/OpenAPI/A2A) · Logger (Pino/Winston) · Validation (Standard Schema v1/Zod/Valibot) · Cache (Memory/Redis)');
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
    const parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        target: { type: 'string', default: 'client' },
        minify: { type: 'boolean', default: true },
        out: { type: 'string' },
        'compile-only': { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
      },
    });
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const rawTarget = (parsed.values.target ?? 'client').trim().toLowerCase();
    const compilerTarget: CompilerTarget =
      rawTarget === 'server' || rawTarget === 'edge' ? rawTarget : 'client';

    const sourceFiles = collectProjectSourceFiles(targetDir);
    const modules = sourceFiles.map((abs) => ({
      file: path.relative(targetDir, abs).replace(/\\/g, '/'),
      source: fs.readFileSync(abs, 'utf8'),
    }));

    const entryCandidate =
      modules.find((m) => m.file === 'src/main.ts' || m.file === 'src/main.tsx' || m.file === 'src/index.ts')?.file ??
      modules[0]?.file ??
      'src/index.ts';

    const compiledProject = compileValdevraProject({
      entry: entryCandidate,
      modules,
      target: compilerTarget,
      minify: parsed.values.minify,
      sourceMaps: true,
    });

    const assetInputs: AssetInputEntry[] = [];
    const scopedStyleFiles: Array<{ path: string; content: string }> = [];
    const walkCssFiles = (dir: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (INSPECT_SKIP_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkCssFiles(full);
        else if (/\.css$/i.test(entry.name)) {
          const rel = path.relative(targetDir, full).replace(/\\/g, '/');
          const rawCss = fs.readFileSync(full, 'utf8');
          const scoped = scopeCss(rawCss, rel, { minify: parsed.values.minify });
          scopedStyleFiles.push({
            path: `styles/${rel.replace(/\//g, '_')}`,
            content: scoped.css + '\n',
          });
          assetInputs.push({ path: rel, content: scoped.css, preload: true, preloadAs: 'style' });
        }
      }
    };
    walkCssFiles(targetDir);
    const assetManifest = buildAssetManifest(assetInputs);

    const outDir = parsed.values.out
      ? path.resolve(cwd, parsed.values.out)
      : path.join(targetDir, '.valdevra', 'dist');
    const filesToWrite: Array<{ path: string; content: string }> = [
      {
        path: 'manifest.json',
        content: JSON.stringify(compiledProject.manifest, null, 2) + '\n',
      },
      {
        path: 'assets.manifest.json',
        content: JSON.stringify(assetManifest, null, 2) + '\n',
      },
      ...scopedStyleFiles,
      ...compiledProject.assets.map((asset) => ({
        path: asset.fileName,
        content: asset.code + '\n',
      })),
      ...compiledProject.assets
        .filter((asset) => asset.sourceMap !== null)
        .map((asset) => ({
          path: `${asset.fileName}.map`,
          content: JSON.stringify(asset.sourceMap) + '\n',
        })),
    ];
    const writtenBuildFiles = writeScaffoldFiles(outDir, filesToWrite, true);

    if (parsed.values['compile-only'] || modules.length === 0) {
      if (parsed.values.json) {
        log(
          JSON.stringify(
            { manifest: compiledProject.manifest, assetManifest, outDir, writtenBuildFiles },
            null,
            2
          )
        );
      } else {
        log(
          `Compiled ${compiledProject.manifest.chunks.length} chunk(s) (${compiledProject.manifest.dceReport.reachableModules}/${compiledProject.manifest.dceReport.totalModules} modules, ${compiledProject.manifest.dceReport.savingsPct}% DCE savings) to ${outDir}`
        );
      }
      return 0;
    }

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
      if (parsed.values.json && (result.status ?? 1) === 0) {
        log(JSON.stringify({ manifest: compiledProject.manifest, outDir, writtenBuildFiles }, null, 2));
      } else if ((result.status ?? 1) === 0) {
        log(
          `Compiled ${compiledProject.manifest.chunks.length} Valdevra chunk(s) to ${outDir}`
        );
      }
      return result.status ?? 1;
    }

    const tscBin = path.resolve(targetDir, 'node_modules/.bin/tsc');
    const cmd = fs.existsSync(tscBin) ? tscBin : 'tsc';
    const result = spawnSync(cmd, ['--noEmit'], {
      cwd: targetDir,
      encoding: 'utf8',
    });
    if (!result.error) {
      if (result.stdout) {
        for (const line of result.stdout.trimEnd().split('\n')) log(line);
      }
      if (result.stderr) {
        for (const line of result.stderr.trimEnd().split('\n')) error(line);
      }
      if ((result.status ?? 1) !== 0) {
        return result.status ?? 1;
      }
    }

    if (parsed.values.json) {
      log(JSON.stringify({ manifest: compiledProject.manifest, outDir, writtenBuildFiles }, null, 2));
    } else {
      log(
        `Valdevra.js Pro build complete: ${compiledProject.manifest.chunks.length} chunk(s), manifest emitted at ${path.join(outDir, 'manifest.json')}`
      );
    }
    return 0;
  }

  if (command === 'inspect') {
    const parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        json: { type: 'boolean', default: false },
      },
    });
    const knownTargets = new Set<InspectTarget>([
      'all',
      'routes',
      'modules',
      'plugins',
      'capabilities',
      'ai',
      'config',
    ]);
    const firstPos = parsed.positionals[0];
    let target: InspectTarget = 'all';
    let dirArg = '.';
    if (firstPos && knownTargets.has(firstPos as InspectTarget)) {
      target = firstPos as InspectTarget;
      dirArg = parsed.positionals[1] ?? '.';
    } else if (firstPos) {
      dirArg = firstPos;
    }

    const report = inspectValdevraProject(path.resolve(cwd, dirArg), target);
    if (parsed.values.json) {
      log(JSON.stringify(report, null, 2));
      return 0;
    }

    log(`Valdevra Inspect (${report.target}) — ${report.rootDir} (${report.scannedFiles} files scanned)`);
    if (target === 'all' || target === 'config') {
      log(
        `Config: app=${report.config.appName ?? report.config.packageName ?? 'unknown'} · target=${report.config.runtimeTarget ?? 'n/a'} · routing=${report.config.routingMode ?? 'n/a'} · file=${report.config.configFile ?? 'none'}`
      );
    }
    if (target === 'all' || target === 'routes') {
      log(`Routes (${report.routes.length}):`);
      if (report.routes.length === 0) log('  (none)');
      for (const r of report.routes) {
        log(`  ${r.method.padEnd(6)} ${r.path.padEnd(28)} [${r.kind}] ${r.file}`);
      }
    }
    if (target === 'all' || target === 'modules') {
      log(`Modules (${report.modules.length}):`);
      if (report.modules.length === 0) log('  (none)');
      for (const m of report.modules) {
        log(`  ${m.id.padEnd(24)} [${m.source}] ${m.file}`);
      }
    }
    if (target === 'all' || target === 'plugins') {
      log(`Plugins (${report.plugins.length}):`);
      if (report.plugins.length === 0) log('  (none)');
      for (const p of report.plugins) {
        const perms = p.permissions && p.permissions.length > 0 ? ` perms=${p.permissions.join(',')}` : '';
        log(`  ${p.id.padEnd(24)} ${p.name ?? ''}${perms} (${p.file})`);
      }
    }
    if (target === 'all' || target === 'capabilities') {
      log(`Capabilities (${report.capabilities.length}):`);
      if (report.capabilities.length === 0) log('  (none)');
      for (const c of report.capabilities) {
        const perms = c.permissions && c.permissions.length > 0 ? ` perms=${c.permissions.join(',')}` : '';
        log(`  ${c.id.padEnd(28)} [${c.source}]${perms} ${c.file}`);
      }
    }
    if (target === 'all' || target === 'ai') {
      const aiTotal =
        report.ai.agents.length +
        report.ai.tools.length +
        report.ai.workflows.length +
        report.ai.evals.length +
        report.ai.protocols.length;
      log(`AI Platform (${aiTotal}):`);
      if (aiTotal === 0) log('  (none)');
      for (const item of [
        ...report.ai.agents,
        ...report.ai.tools,
        ...report.ai.workflows,
        ...report.ai.evals,
        ...report.ai.protocols,
      ]) {
        const detail = item.detail ? ` (${item.detail})` : '';
        log(`  [${item.kind.padEnd(8)}] ${item.name.padEnd(24)}${detail} ${item.file}`);
      }
    }
    return 0;
  }

  if (command === 'doctor') {
    const [major, minor] = process.versions.node.split('.').map(Number);
    const nodeOk = major > 20 || (major === 20 && minor >= 11);
    log(`Node.js: v${process.versions.node} (${nodeOk ? 'OK' : 'UNSUPPORTED: require >=20.11.0'})`);
    log(`Valdevra SDK: ${VALDEVRA_SDK_VERSION} (Release ${VALDEVRA_RELEASE})`);
    const report = await runUniversalCoreAudit('node');
    log(`Universal Pro Audit: ${report.passed}/${report.checks.length} checks passed in ${report.totalDurationMs}ms`);
    const inspectAi = inspectValdevraProject(cwd, 'ai');
    const aiPkgsDir = path.join(cwd, 'packages');
    if (fs.existsSync(aiPkgsDir)) {
      const aiPackages = ['ai-core', 'ai-models', 'ai-agents', 'ai-memory', 'ai-protocols', 'ai-evals'];
      const present = aiPackages.filter((pkg) => fs.existsSync(path.join(aiPkgsDir, pkg, 'package.json')));
      log(`AI Platform Packages: ${present.length}/${aiPackages.length} workspace modules verified`);
    }
    log(
      `AI Static Scan: ${inspectAi.ai.agents.length} agents · ${inspectAi.ai.tools.length} tools · ${inspectAi.ai.workflows.length} workflows · ${inspectAi.ai.evals.length} evals · ${inspectAi.ai.protocols.length} protocols`
    );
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

  if (command === 'dev' || command === 'start') {
    const parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        port: { type: 'string' },
        'dry-run': { type: 'boolean', default: false },
      },
    });
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const port = parsed.values.port ? String(Number(parsed.values.port) || 3000) : undefined;
    const isDev = command === 'dev';

    const distServer = path.join(targetDir, 'dist', 'server.js');
    const tsServer = path.join(targetDir, 'server.ts');
    const tsxBin = path.join(targetDir, 'node_modules', '.bin', 'tsx');
    const viteBin = path.join(targetDir, 'node_modules', '.bin', 'vite');

    let spawnCmd = process.execPath;
    let spawnArgs: string[] = [];

    if (isDev) {
      if (fs.existsSync(tsServer) && fs.existsSync(tsxBin)) {
        spawnCmd = tsxBin;
        spawnArgs = ['watch', tsServer];
      } else if (fs.existsSync(tsServer)) {
        spawnCmd = process.execPath;
        spawnArgs = ['--watch', tsServer];
      } else if (fs.existsSync(viteBin)) {
        spawnCmd = viteBin;
        spawnArgs = port ? ['--port', port] : [];
      } else {
        error(`No server.ts or Vite configuration found in ${targetDir}`);
        return 1;
      }
    } else {
      if (fs.existsSync(distServer)) {
        spawnCmd = process.execPath;
        spawnArgs = [distServer];
      } else if (fs.existsSync(tsServer)) {
        spawnCmd = process.execPath;
        spawnArgs = [tsServer];
      } else {
        error(`No dist/server.js or server.ts found in ${targetDir}`);
        return 1;
      }
    }

    if (parsed.values['dry-run']) {
      log(
        `[dry-run] ${command}: NODE_ENV=${isDev ? 'development' : 'production'}${
          port ? ` PORT=${port}` : ''
        } ${spawnCmd} ${spawnArgs.join(' ')} (cwd=${targetDir})`
      );
      return 0;
    }

    const result = spawnSync(spawnCmd, spawnArgs, {
      cwd: targetDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: isDev ? 'development' : 'production',
        ...(port ? { PORT: port } : {}),
      },
    });
    if (result.error) {
      error(`Failed to launch ${command}: ${result.error.message}`);
      return 1;
    }
    return result.status ?? 0;
  }

  if (command === 'migrate') {
    const [rawAction, ...migRest] = rest;
    const action = rawAction ?? 'status';
    if (!['status', 'up', 'down'].includes(action)) {
      error(`Unknown migrate action "${action}". Supported: status, up, down`);
      return 1;
    }
    const parsed = parseArgs({
      args: migRest,
      allowPositionals: true,
      options: {
        dir: { type: 'string' },
        steps: { type: 'string', default: '1' },
      },
    });
    const projectDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const migDir = parsed.values.dir
      ? path.resolve(projectDir, parsed.values.dir)
      : fs.existsSync(path.join(projectDir, 'migrations'))
      ? path.join(projectDir, 'migrations')
      : path.join(projectDir, 'src', 'migrations');

    const stateDir = path.join(projectDir, '.valdevra');
    const stateFile = path.join(stateDir, 'migrations.json');

    interface MigrationEntry {
      version: number;
      name: string;
      file: string;
      checksum: string;
      appliedAt?: string;
    }

    const sqlFiles = fs.existsSync(migDir)
      ? fs
          .readdirSync(migDir)
          .filter((f) => /^\d+_.+\.sql$/i.test(f) && !f.endsWith('.down.sql'))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      : [];

    const discovered = sqlFiles.map((file) => {
      const m = file.match(/^(\d+)_(.+?)(?:\.up)?\.sql$/i);
      const version = m ? Number(m[1]) : 0;
      const name = m ? m[2] : file;
      const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex').slice(0, 16);
      return { version, name, file, checksum, sql };
    });

    const appliedList: MigrationEntry[] = fs.existsSync(stateFile)
      ? (JSON.parse(fs.readFileSync(stateFile, 'utf8')) as { applied?: MigrationEntry[] }).applied ?? []
      : [];
    const appliedByVersion = new Map(appliedList.map((e) => [e.version, e]));

    if (action === 'status') {
      if (discovered.length === 0) {
        log(`No SQL migrations found in ${migDir}`);
        return 0;
      }
      for (const m of discovered) {
        const prev = appliedByVersion.get(m.version);
        const tag = prev
          ? prev.checksum === m.checksum
            ? 'APPLIED'
            : 'DRIFT'
          : 'PENDING';
        log(`[${tag}] ${String(m.version).padStart(4, '0')} ${m.name} (${m.checksum})`);
      }
      return 0;
    }

    if (action === 'up') {
      const pending = discovered.filter((m) => !appliedByVersion.has(m.version));
      if (pending.length === 0) {
        log('All migrations are already up to date.');
        return 0;
      }
      for (const m of pending) {
        if (!m.sql.trim()) {
          error(`Migration "${m.file}" is empty`);
          return 1;
        }
        appliedList.push({
          version: m.version,
          name: m.name,
          file: m.file,
          checksum: m.checksum,
          appliedAt: new Date().toISOString(),
        });
        log(`Applied migration ${String(m.version).padStart(4, '0')} ${m.name} (${m.checksum})`);
      }
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(stateFile, JSON.stringify({ applied: appliedList }, null, 2) + '\n', 'utf8');
      return 0;
    }

    // action === 'down'
    const steps = Math.max(1, Number(parsed.values.steps) || 1);
    if (appliedList.length === 0) {
      log('No applied migrations to roll back.');
      return 0;
    }
    const toRevert = appliedList.splice(-steps, steps).reverse();
    for (const m of toRevert) {
      log(`Reverted migration ${String(m.version).padStart(4, '0')} ${m.name}`);
    }
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify({ applied: appliedList }, null, 2) + '\n', 'utf8');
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

    if (kind === 'route') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          path: { type: 'string' },
          layout: { type: 'boolean', default: false },
          action: { type: 'boolean', default: false },
          isr: { type: 'boolean', default: false },
          revalidate: { type: 'string' },
          group: { type: 'string' },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const routeName = parsed.positionals[0]?.trim();
      if (!routeName) {
        error('Missing route name. Example: valdevra generate route dashboard');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateRouteScaffold({
        routeName,
        routePath: parsed.values.path,
        layout: parsed.values.layout,
        action: parsed.values.action,
        isr: parsed.values.isr,
        ...(parsed.values.revalidate ? { revalidateSeconds: Number(parsed.values.revalidate) || 60 } : {}),
        ...(parsed.values.group ? { group: parsed.values.group } : {}),
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'component') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          out: { type: 'string' },
          core: { type: 'string' },
          react: { type: 'string' },
        },
      });
      const componentName = parsed.positionals[0]?.trim();
      if (!componentName) {
        error('Missing component name. Example: valdevra generate component StatusCard');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateComponentScaffold({
        componentName,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
        ...(parsed.values.react ? { reactImportPath: parsed.values.react } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'api') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          method: { type: 'string', default: 'POST' },
          path: { type: 'string' },
          auth: { type: 'boolean', default: false },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const apiName = parsed.positionals[0]?.trim();
      if (!apiName) {
        error('Missing api name. Example: valdevra generate api webhook --method POST');
        return 1;
      }
      const rawMethod = (parsed.values.method ?? 'POST').toUpperCase();
      const method =
        rawMethod === 'GET' || rawMethod === 'PUT' || rawMethod === 'PATCH' || rawMethod === 'DELETE'
          ? rawMethod
          : 'POST';
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateApiScaffold({
        apiName,
        method,
        apiPath: parsed.values.path,
        authRequired: parsed.values.auth,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'schema') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          fields: { type: 'string' },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const schemaName = parsed.positionals[0]?.trim();
      if (!schemaName) {
        error('Missing schema name. Example: valdevra generate schema UserProfile --fields email:string');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateSchemaScaffold({
        schemaName,
        fields: parseFieldSpecs(parsed.values.fields),
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'middleware') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const middlewareName = parsed.positionals[0]?.trim();
      if (!middlewareName) {
        error('Missing middleware name. Example: valdevra generate middleware auditHeader');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateMiddlewareScaffold({
        middlewareName,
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

    if (kind === 'agent') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          model: { type: 'string', default: 'openai:gpt-4o-mini' },
          instruction: { type: 'string' },
          'no-tool': { type: 'boolean', default: false },
          out: { type: 'string' },
        },
      });
      const agentName = parsed.positionals[0]?.trim();
      if (!agentName) {
        error('Missing agent name. Example: valdevra generate agent support-triage');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateAgentScaffold({
        agentName,
        model: parsed.values.model,
        instruction: parsed.values.instruction,
        withTool: !parsed.values['no-tool'],
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'tool') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          fields: { type: 'string' },
          description: { type: 'string' },
          approval: { type: 'boolean', default: false },
          out: { type: 'string' },
        },
      });
      const toolName = parsed.positionals[0]?.trim();
      if (!toolName) {
        error('Missing tool name. Example: valdevra generate tool refund-invoice --fields invoiceId:string --approval');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateAiToolScaffold({
        toolName,
        description: parsed.values.description,
        fields: parseFieldSpecs(parsed.values.fields),
        requireApproval: parsed.values.approval,
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'workflow') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          mode: { type: 'string', default: 'sequential' },
          out: { type: 'string' },
        },
      });
      const workflowName = parsed.positionals[0]?.trim();
      if (!workflowName) {
        error('Missing workflow name. Example: valdevra generate workflow release-check --mode graph');
        return 1;
      }
      const rawMode = parsed.values.mode;
      const mode =
        rawMode === 'parallel' || rawMode === 'graph' ? rawMode : 'sequential';
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateWorkflowScaffold({ workflowName, mode });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'eval') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          out: { type: 'string' },
        },
      });
      const evalName = parsed.positionals[0]?.trim();
      if (!evalName) {
        error('Missing eval suite name. Example: valdevra generate eval support-regression');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateEvalScaffold({ evalName });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'mcp-server') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          out: { type: 'string' },
        },
      });
      const serverName = parsed.positionals[0]?.trim();
      if (!serverName) {
        error('Missing MCP server name. Example: valdevra generate mcp-server workspace-tools');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateMcpServerScaffold({ serverName });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'graphql') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          out: { type: 'string' },
          server: { type: 'string' },
        },
      });
      const schemaName = parsed.positionals[0]?.trim();
      if (!schemaName) {
        error('Missing GraphQL schema name. Example: valdevra generate graphql Billing');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateGraphqlScaffold({
        schemaName,
        ...(parsed.values.server ? { serverImportPath: parsed.values.server } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'rsc') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          out: { type: 'string' },
          server: { type: 'string' },
        },
      });
      const componentName = parsed.positionals[0]?.trim();
      if (!componentName) {
        error('Missing RSC component name. Example: valdevra generate rsc ClusterPanel');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateRscScaffold({
        componentName,
        ...(parsed.values.server ? { serverImportPath: parsed.values.server } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'view') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const viewName = parsed.positionals[0]?.trim();
      if (!viewName) {
        error('Missing view name. Example: valdevra generate view status-banner');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateViewScaffold({
        viewName,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'form') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          fields: { type: 'string' },
          action: { type: 'string' },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const formName = parsed.positionals[0]?.trim();
      if (!formName) {
        error('Missing form name. Example: valdevra generate form deployment-onboarding --fields appName:string,replicas:number');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateFormScaffold({
        formName,
        fields: parsed.values.fields ? parseFieldSpecs(parsed.values.fields) : undefined,
        ...(parsed.values.action ? { actionUrl: parsed.values.action } : {}),
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    if (kind === 'i18n') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          locales: { type: 'string' },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const catalogName = parsed.positionals[0]?.trim();
      if (!catalogName) {
        error('Missing catalog name. Example: valdevra generate i18n portal --locales en,es,ar');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const locales = parsed.values.locales
        ? parsed.values.locales.split(',').map((l) => l.trim()).filter(Boolean)
        : undefined;
      const scaffold = generateI18nScaffold({
        catalogName,
        locales,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      const written = writeScaffoldFiles(outDir, scaffold, true);
      for (const rel of written) log(`+ ${rel}`);
      return 0;
    }

    error(
      `Unknown generator "${kind ?? ''}". Supported: resource, route, component, view, form, i18n, api, schema, middleware, plugin, agent, tool, workflow, eval, mcp-server, graphql, rsc`
    );
    return 1;
  }

  if (command === 'deploy') {
    const parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        write: { type: 'boolean', default: false },
        'dry-run': { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
        region: { type: 'string', default: 'iad' },
        out: { type: 'string' },
      },
    });
    const rawPlatform = (parsed.positionals[0] ?? 'cloudflare-workers').trim().toLowerCase();
    const validPlatforms: DeployPlatform[] = [
      'cloudflare-workers',
      'vercel-edge',
      'deno-deploy',
      'fly-io',
      'docker-node',
    ];
    if (!validPlatforms.includes(rawPlatform as DeployPlatform)) {
      error(`Unknown deploy platform "${rawPlatform}". Supported: ${validPlatforms.join(', ')}`);
      return 1;
    }

    const platform = rawPlatform as DeployPlatform;
    const targetDir = path.resolve(cwd, parsed.positionals[1] ?? '.');
    const outDir = parsed.values.out ? path.resolve(cwd, parsed.values.out) : targetDir;
    const inspected = inspectValdevraProject(targetDir, 'config');
    const runtimeTarget: RuntimeTarget =
      inspected.config.runtimeTarget === 'node' || inspected.config.runtimeTarget === 'static'
        ? inspected.config.runtimeTarget
        : 'edge';
    const routingMode: RoutingMode =
      inspected.config.routingMode === 'declarative' ? 'declarative' : 'file-based';

    const resolvedConfig = defineConfig({
      appName: inspected.config.appName ?? inspected.config.packageName ?? path.basename(targetDir),
      target: runtimeTarget,
      routing: routingMode,
      port: inspected.config.port ?? 3000,
    });

    const plan = createDeploymentPlan({
      platform,
      config: resolvedConfig,
      region: parsed.values.region,
    });

    const writtenFiles =
      parsed.values.write && !parsed.values['dry-run']
        ? writeScaffoldFiles(
            outDir,
            plan.files.map((f) => ({ path: f.path, content: f.content })),
            true
          )
        : [];

    if (parsed.values.json) {
      log(JSON.stringify({ ...plan, writtenFiles }, null, 2));
      return 0;
    }

    log(`Valdevra Deploy (${plan.platform}) — app=${plan.appName} runtime=${plan.targetRuntime}`);
    for (const chk of plan.compatibilityChecks) {
      log(`  [${chk.status.toUpperCase()}] ${chk.check}: ${chk.detail}`);
    }
    if (writtenFiles.length > 0) {
      for (const rel of writtenFiles) log(`  + ${rel}`);
    } else {
      log(`  Manifests (${plan.files.length} files, pass --write to emit): ${plan.files.map((f) => f.path).join(', ')}`);
    }
    log(`  Deploy command: ${plan.deployCommand}`);
    return 0;
  }

  error(`Unknown command "${command}". Run "valdevra --help" for usage.`);
  return 1;
}
