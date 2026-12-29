import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import zlib from 'node:zlib';
import { UNSAFE_KEYS as UNSAFE_CLI_KEYS } from './htmlInternals.ts';
import { formatErrorMessage, toSafeString } from './runtimeInternals.ts';

const NODE_BUILTIN_SET = new Set(builtinModules.map((m) => m.replace(/^node:/, '')));
import { analyzeBundle, type BundleReport } from './analyzer.ts';
import { runUniversalCoreAudit } from './audit.ts';
import { captureBenchmarkSnapshot, evaluateBenchmarkBudgets } from './benchmarks.ts';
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
  generateModuleScaffold,
  generatePluginScaffold,
  generateResourceScaffold,
  generateRouteScaffold,
  generateRscScaffold,
  generateSchemaScaffold,
  generateViewScaffold,
  generateWorkflowScaffold,
  type ScaffoldFieldSpec,
} from './codegen.ts';
import {
  analyzeValdevraSource,
  compileValdevraDualTarget,
  compileValdevraProject,
  createIncrementalCompiler,
  detectCircularModuleDependencies,
  injectLiveReloadHtml,
  scanLexicalMask,
  stripCommentsLexical,
  type CompilerDefineValue,
  type CompilerTarget,
  type IncrementalCompileUpdate,
  type IncrementalCompiler,
} from './compiler.ts';
import { defineConfig, generateConfigSource, generateProjectFiles, type RoutingMode, type RuntimeTarget } from './config.ts';
import { createDeploymentPlan, type DeployPlatform } from './deployers.ts';
import {
  auditEnvParity,
  detectAppEnvironment,
  loadEnvHierarchy,
  parseDotEnv,
  redactEnvValues,
} from './env.ts';
import { compileFileRoutes } from './router.ts';
import { VALDEVRA_RELEASE, VALDEVRA_SDK_VERSION } from './runtime.ts';
import { auditSecurityConfig, resolveSafePath, type SecurityAuditIssue } from './security.ts';
import { auditAccessibilityHtml, auditSeoMetadata, extractSeoMetadataFromHtml } from './seoA11y.ts';
import { matchesIfNoneMatch } from './ssr.ts';
import { buildAssetManifest, inferAssetMimeType, scopeCss, type AssetInputEntry } from './styles.ts';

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

  init [dir]                  Initialize Valdevra config, .env.example & module starter in an existing project
    --name <appName>
    --target <edge|node|static>
    --routing <file-based|declarative>
    --port <number>
    --force
    --json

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
  generate module <name>      Generate defineModule() DI service token, lifecycle & test
    --deps <a,b>              Comma-separated module IDs this module depends on
    --ver <semver>            Module version (default: 1.0.0)
    --out <dir>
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

  dev [dir]                   Start dev server / native incremental compiler watch (--native, --port <n>, --smoke, --dry-run)
  start [dir]                 Start production runtime (--port <n>, --dry-run)
  preview [dir]               Serve compiled static/build artifacts locally (--port <n>, --dir <out>, --dry-run, --smoke, --json)
  cache <stats|prune> [dir]   Inspect or clean .valdevra build/runtime cache (--scope <cache|dist|all>, --json)
  migrate <action> [dir]      Inspect or apply SQL migrations (status | up | down)
    --dir <migrationsDir>     Defaults to migrations/ or src/migrations/
    --steps <n>               Number of rollbacks for "down" (default: 1)
    --json                    Output machine-readable JSON migration report

  test [dir|files...]         Execute Node test suite (--filter, --concurrency, --reporter, --timeout, --only, --dry-run, --json)
  typecheck [dir]             Execute strict TypeScript check (tsc --noEmit) (--project <tsconfig>, --json)
  format [dir|files...]       Check or apply canonical formatting (.ts/.tsx/.js/.json/.css); alias: fmt
    --check                   Verify formatting without writing (default; exits 1 if changes needed)
    --write                   Rewrite files in place with canonical formatting
    --json                    Output machine-readable formatting report
  lint [dir]                  Run Valdevra static architecture, security & cycle linter (--typecheck, --json)
  bench                       Run 12-suite runtime performance & memory benchmark (--filter, --warmup, --budget-ms, --json)
  analyze [dir]               Analyze bundle chunks, gzip footprint, DCE & asset budgets
    --target <client|server|node|edge>
    --entry <file>
    --budget-kb <number>      Max chunk/asset KB budget (default: 500)
    --tree-shake              Force intra-chunk dead export pruning
    --no-shared-chunks        Disable common shared-chunk extraction
    --json                    Output machine-readable JSON bundle report
  build [dir]                 Compile Valdevra chunks/manifest + Vite/TypeScript build
    --target <client|server|node|edge>
    --minify
    --dual                    Emit coordinated client + server manifests
    --define <K=V>            Compile-time constant replacement (repeatable)
    --alias <A=B>             Path alias override (merged with tsconfig.json paths)
    --tree-shake              Force intra-chunk dead export pruning
    --no-shared-chunks        Disable common shared-chunk extraction
    --strict-imports          Treat unresolved local imports as build errors
    --compile-only            Emit .valdevra/dist manifest & chunks without external bundler
    --out <dir>
    --json
  inspect [kind] [dir]        Inspect routes, modules, plugins, capabilities, ai, env, deps & config
    kind: routes | modules | plugins | capabilities | ai | config | env | deps | all (default: all)
    --json                    Output machine-readable JSON inspection snapshot
  deploy <platform> [dir]     Compile production edge/cloud deployment manifests
    platform: cloudflare-workers | vercel-edge | deno-deploy | fly-io | docker-node
    --write                   Write compiled deployment files to disk
    --region <code >          Primary deploy region (default: iad)
    --health-path <path>      Container HTTP healthcheck path (default: /api/health)
    --out <dir>               Target output directory (defaults to project dir)
    --json                    Output machine-readable deployment plan
  upgrade [dir]               Check Node engine, @valdevra/* package pins & migration advisories
    --write                   Update outdated @valdevra/* package.json ranges to ^${VALDEVRA_RELEASE}
    --dry-run                 Report changes without modifying package.json files
    --json                    Output machine-readable upgrade report
  docs [topic]                Search and inspect offline Valdevra API & CLI documentation
    --list                    List all available documentation topics
    --search <query>          Search topics, exports, and local Markdown guides
    --dir <projectDir>        Project root for local README/docs discovery
    --json                    Output machine-readable documentation payload
  info                        Show SDK version, package architecture, and adapter support
  doctor                      Verify Node runtime, package boundaries & run Pro audit
  audit [kind] [dir]          Execute universal, security, a11y, or seo audit
    kind: universal | security | a11y | seo (default: universal)
    --strict                  Fail with exit code 1 when warnings are also present
    --json                    Output machine-readable JSON audit report
  --version, -v               Print framework and SDK versions
  --help, -h                  Show this help message
`;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertProjectDir(projectDir: unknown): string {
  if (typeof projectDir !== 'string' || !projectDir.trim() || /[\x00-\x1f\x7f]/.test(projectDir)) {
    throw new TypeError('Valdevra CLI: projectDir must be a non-empty string without control characters.');
  }
  return path.resolve(projectDir);
}

function ensureInsideDir(rootDir: string, relativePath: string): string {
  if (typeof rootDir !== 'string' || !rootDir.trim()) {
    throw new TypeError('Target root directory must be a non-empty string.');
  }
  if (typeof relativePath !== 'string' || /[\x00-\x1f\x7f]/.test(relativePath)) {
    throw new Error(`Refusing unsafe relative path: "${toSafeString(relativePath)}"`);
  }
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


function decodeSafeRequestPath(rawPathname: string): string {
  if (typeof rawPathname !== 'string') {
    throw new Error('Unsafe path encoding');
  }
  let decodedPath = rawPathname;
  let converged = false;
  for (let i = 0; i < 8; i++) {
    const next = decodeURIComponent(decodedPath);
    if (next === decodedPath) {
      converged = true;
      break;
    }
    decodedPath = next;
  }
  if (!converged || /[\x00-\x1f\x7f\\]/.test(decodedPath)) {
    throw new Error('Unsafe path encoding');
  }
  return decodedPath;
}

function formatUrlBaseHost(host: string): string {
  if (typeof host !== 'string') return '';
  const trimmed = host.trim();
  return trimmed.includes(':') && !trimmed.startsWith('[') ? `[${trimmed}]` : trimmed;
}

function assertRealPathInsideRoot(rootDir: string, filePath: string): string {
  if (typeof rootDir !== 'string' || typeof filePath !== 'string') {
    throw new Error('Path escapes root via symlink');
  }
  const realRoot = fs.realpathSync(rootDir);
  const realFile = fs.realpathSync(filePath);
  const rootPrefix = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
  if (realFile !== realRoot && !realFile.startsWith(rootPrefix)) {
    throw new Error('Path escapes root via symlink');
  }
  return realFile;
}

function loadProjectCompilerAliases(
  rootDir: string,
  cliAliases?: string[]
): Record<string, string> | undefined {
  const aliases: Record<string, string> = Object.create(null) as Record<string, string>;
  const tsconfigPath = path.join(rootDir, 'tsconfig.json');
  if (fs.existsSync(tsconfigPath)) {
    try {
      const raw = stripCommentsLexical(fs.readFileSync(tsconfigPath, 'utf8'));
      const parsed = JSON.parse(raw) as {
        compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
      };
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rawBaseUrl = typeof parsed.compilerOptions?.baseUrl === 'string'
          ? parsed.compilerOptions.baseUrl
          : '.';
        const baseUrl = rawBaseUrl.replace(/^\.\//, '').replace(/\/$/, '');
        const pathsMap = parsed.compilerOptions?.paths;
        if (pathsMap && typeof pathsMap === 'object' && !Array.isArray(pathsMap)) {
          for (const [key, targets] of Object.entries(pathsMap)) {
            if (!key || UNSAFE_CLI_KEYS.has(key)) continue;
            if (!Array.isArray(targets) || targets.length === 0 || typeof targets[0] !== 'string') continue;
            const rawTarget = targets[0].replace(/^\.\//, '');
            aliases[key] =
              baseUrl && baseUrl !== '.' && !rawTarget.startsWith(baseUrl + '/')
                ? `${baseUrl}/${rawTarget}`
                : rawTarget;
          }
        }
      }
    } catch {
      // Ignore malformed optional tsconfig.json comments/trailing commas
    }
  }
  for (const item of Array.isArray(cliAliases) ? cliAliases : []) {
    if (typeof item !== 'string') continue;
    const eqIdx = item.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = item.slice(0, eqIdx).trim();
    const val = item.slice(eqIdx + 1).trim();
    if (!key || !val || UNSAFE_CLI_KEYS.has(key)) continue;
    aliases[key] = val;
  }
  const keys = Object.keys(aliases);
  return keys.length > 0 ? { ...aliases } : undefined;
}

function parseCliDefineFlags(flags?: string[]): Record<string, CompilerDefineValue> | undefined {
  if (!Array.isArray(flags) || flags.length === 0) return undefined;
  const out: Record<string, CompilerDefineValue> = Object.create(null) as Record<string, CompilerDefineValue>;
  for (const item of flags) {
    if (typeof item !== 'string') continue;
    const eqIdx = item.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = item.slice(0, eqIdx).trim();
    const rawVal = item.slice(eqIdx + 1).trim();
    if (!key || UNSAFE_CLI_KEYS.has(key)) continue;
    if (rawVal === 'true') out[key] = true;
    else if (rawVal === 'false') out[key] = false;
    else if (rawVal === 'null') out[key] = null;
    else if (/^-?\d+(?:\.\d+)?$/.test(rawVal)) out[key] = Number(rawVal);
    else if (
      (rawVal.startsWith('"') && rawVal.endsWith('"')) ||
      (rawVal.startsWith("'") && rawVal.endsWith("'"))
    ) {
      out[key] = rawVal.slice(1, -1);
    } else {
      out[key] = rawVal;
    }
  }
  return Object.keys(out).length > 0 ? { ...out } : undefined;
}

function writeScaffoldFiles(
  targetDir: string,
  files: Array<{ path: string; content: string }>,
  overwrite = true
): string[] {
  if (!Array.isArray(files)) {
    throw new TypeError('writeScaffoldFiles: files must be an array.');
  }
  const written: string[] = [];
  for (const file of files) {
    if (!isPlainRecord(file) || typeof file.path !== 'string' || typeof file.content !== 'string') {
      throw new TypeError('writeScaffoldFiles: each file entry must have string path and content.');
    }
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

function parseDecimalIntInRange(raw: string, min: number, max: number): number | null {
  if (typeof raw !== 'string' || !Number.isFinite(min) || !Number.isFinite(max)) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
}

function findAncestorFile(startDir: string, segments: string[]): string | null {
  let cur = path.resolve(startDir);
  for (;;) {
    const candidate = path.join(cur, ...segments);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
}

const CLI_MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

function findRuntimeToolFile(targetDir: string, segments: string[]): string | null {
  const roots = new Set([path.resolve(targetDir), path.resolve(process.cwd()), CLI_MODULE_DIR]);
  for (const root of roots) {
    const found = findAncestorFile(root, segments);
    if (found) return found;
  }
  return null;
}

function nodeSupportsNativeTsStrip(version: string = process.versions.node): boolean {
  const [major, minor] = version.split('.').map((n) => Number(n));
  return major >= 24 || (major === 23 && minor >= 6) || (major === 22 && minor >= 18);
}

function normalizeCompilerTarget(raw: string): CompilerTarget | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'client') return 'client';
  if (normalized === 'server' || normalized === 'node') return 'server';
  if (normalized === 'edge') return 'edge';
  return null;
}

function detectMissingValdevraPackages(
  outDir: string,
  files: Array<{ path: string; content: string }>
): string[] {
  const referenced = new Set<string>();
  const importRe = /(?:from\s+|import\s*\(\s*|import\s+)['"](valdevra|@valdevra\/[a-z0-9-]+)(?:\/[^'"]*)?['"]/g;
  for (const file of files) {
    let match: RegExpExecArray | null;
    while ((match = importRe.exec(file.content)) !== null) {
      referenced.add(match[1]);
    }
  }
  if (referenced.size === 0) return [];

  const declared = new Set<string>();
  let cursor = path.resolve(outDir);
  for (let depth = 0; depth < 4; depth++) {
    const pkgPath = path.join(cursor, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const rawPkg: unknown = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (rawPkg && typeof rawPkg === 'object' && !Array.isArray(rawPkg)) {
          const pkg = rawPkg as {
            dependencies?: unknown;
            devDependencies?: unknown;
            peerDependencies?: unknown;
            optionalDependencies?: unknown;
          };
          for (const section of [
            pkg.dependencies,
            pkg.devDependencies,
            pkg.peerDependencies,
            pkg.optionalDependencies,
          ]) {
            if (section && typeof section === 'object' && !Array.isArray(section)) {
              for (const name of Object.keys(section)) {
                if (name === 'valdevra' || name.startsWith('@valdevra/')) declared.add(name);
              }
            }
          }
        }
      } catch {
        // Ignore unreadable package.json when computing advisory install hints
      }
      break;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }

  const missing: string[] = [];
  for (const pkgName of Array.from(referenced).sort()) {
    if (declared.has(pkgName)) continue;
    let foundInNodeModules = false;
    let modCursor = path.resolve(outDir);
    for (let depth = 0; depth < 4; depth++) {
      if (fs.existsSync(path.join(modCursor, 'node_modules', ...pkgName.split('/')))) {
        foundInNodeModules = true;
        break;
      }
      const parent = path.dirname(modCursor);
      if (parent === modCursor) break;
      modCursor = parent;
    }
    if (!foundInNodeModules) missing.push(pkgName);
  }
  return missing;
}

function writeAndReportScaffold(
  outDir: string,
  scaffold: Array<{ path: string; content: string }>,
  log: (line: string) => void
): void {
  const written = writeScaffoldFiles(outDir, scaffold, true);
  for (const rel of written) log(`+ ${rel}`);
  const missing = detectMissingValdevraPackages(outDir, scaffold);
  if (missing.length > 0) {
    log(
      `Note: Generated files reference Valdevra package(s) (${missing.join(', ')}). For published installs run: npm install valdevra (with subpath imports) or declare them in this monorepo.`
    );
  }
}

function parseFieldSpecs(rawFields?: string): ScaffoldFieldSpec[] {
  if (typeof rawFields !== 'string' || !rawFields.trim()) {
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

export type InspectTarget =
  | 'all'
  | 'routes'
  | 'modules'
  | 'plugins'
  | 'capabilities'
  | 'ai'
  | 'config'
  | 'env'
  | 'deps';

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

export interface InspectedPackageSummary {
  name: string;
  version: string;
  runtimeDependencies: string[];
  peerDependencies: string[];
  hasWorkspaceProtocolLeak: boolean;
}

export interface InspectedDepsReport {
  packageManagerEngine?: string;
  runtimeDependencies: string[];
  devDependencies: string[];
  peerDependencies: string[];
  externalImportsUsed: string[];
  undeclaredExternalImports: string[];
  circularChains: string[][];
  workspacePackages: InspectedPackageSummary[];
  externalWorkspaceRuntimeDepCount: number;
  workspaceProtocolLeaks: string[];
  zeroExternalWorkspaceDeps: boolean;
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
  env: {
    mode: string;
    envFiles: string[];
    exampleKeys: string[];
    missingFromExample: string[];
    redactedVariables: Record<string, string | undefined>;
    provenance: Record<string, string>;
    warnings: string[];
  };
  deps: InspectedDepsReport;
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

export interface ValdevraLintIssue {
  level: 'error' | 'warning';
  code: string;
  file: string;
  line?: number;
  message: string;
  remediation: string;
}

export interface ValdevraLintReport {
  passed: boolean;
  score: number;
  errorCount: number;
  warningCount: number;
  filesScanned: number;
  cyclesDetected: number;
  issues: ValdevraLintIssue[];
}

export interface ValdevraCacheReport {
  rootDir: string;
  cacheDir: string;
  exists: boolean;
  scopes: {
    cache: { files: number; bytes: number };
    dist: { files: number; bytes: number; chunks: number };
    migrations: { applied: number; bytes: number };
  };
  totalFiles: number;
  totalBytes: number;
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
      } else if (!entry.name.startsWith('.') && /\.(?:ts|tsx|mts|js|mjs)$/i.test(entry.name) && !/\.test\./i.test(entry.name)) {
        results.push(fullPath);
      }
    }
  };
  walk(rootDir);
  return results.sort();
}

const INSPECT_MODULE_PATTERNS = [
  ['registerModule', /\bregisterModule\(\s*\{/g],
  ['defineModule', /\bdefineModule\(\s*\{/g],
] as const;

const INSPECT_PLUGIN_PATTERNS = [
  ['registerPlugin', /\bregisterPlugin(?:<[^>]*>)?\(\s*\{/g],
  ['definePlugin', /\bdefinePlugin(?:<[^>]*>)?\(\s*\{/g],
] as const;

const INSPECT_WORKFLOW_PATTERNS = [
  ['createSequentialAgent', 'sequential', /\bcreateSequentialAgent\(\s*\{/g],
  ['createParallelAgent', 'parallel', /\bcreateParallelAgent\(\s*\{/g],
  ['createLoopAgent', 'loop', /\bcreateLoopAgent\(\s*\{/g],
  ['createGraphAgent', 'graph', /\bcreateGraphAgent\(\s*\{/g],
] as const;

const INSPECT_PROTOCOL_PATTERNS = [
  ['createMcpServer', 'mcp-server', /\bcreateMcpServer\(\s*\{/g],
  ['createA2aServer', 'a2a-server', /\bcreateA2aServer\(\s*\{/g],
  ['createOpenApiToolset', 'openapi-toolset', /\bcreateOpenApiToolset\(\s*\{/g],
] as const;

export function inspectValdevraProject(
  projectDir: string,
  target: InspectTarget = 'all'
): ValdevraInspectReport {
  const rootDir = assertProjectDir(projectDir);
  const safeTarget: InspectTarget = typeof target === 'string' ? target : 'all';
  const config: ValdevraInspectReport['config'] = {};

  let rootDepsList: string[] = [];
  let rootDevDepsList: string[] = [];
  let rootPeerDepsList: string[] = [];
  let packageManagerEngine: string | undefined;

  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const rawPkg: unknown = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (rawPkg && typeof rawPkg === 'object' && !Array.isArray(rawPkg)) {
        const pkg = rawPkg as {
          name?: unknown;
          version?: unknown;
          type?: unknown;
          engines?: unknown;
          dependencies?: unknown;
          devDependencies?: unknown;
          peerDependencies?: unknown;
        };
        if (typeof pkg.name === 'string' && pkg.name) config.packageName = pkg.name;
        if (typeof pkg.version === 'string' && pkg.version) config.packageVersion = pkg.version;
        if (typeof pkg.type === 'string' && pkg.type) config.moduleType = pkg.type;
        if (
          pkg.engines &&
          typeof pkg.engines === 'object' &&
          !Array.isArray(pkg.engines) &&
          typeof (pkg.engines as { node?: unknown }).node === 'string' &&
          (pkg.engines as { node: string }).node
        ) {
          packageManagerEngine = (pkg.engines as { node: string }).node;
        }
        const keysOf = (map: unknown): string[] =>
          map && typeof map === 'object' && !Array.isArray(map) ? Object.keys(map).sort() : [];
        rootDepsList = keysOf(pkg.dependencies);
        rootDevDepsList = keysOf(pkg.devDependencies);
        rootPeerDepsList = keysOf(pkg.peerDependencies);
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  for (const candidate of ['valdevra.config.ts', 'valdevra.config.mts', 'valdevra.config.js', 'valdevra.config.mjs']) {
    const cfgPath = path.join(rootDir, candidate);
    if (!fs.existsSync(cfgPath)) continue;
    let raw = '';
    try {
      raw = fs.readFileSync(cfgPath, 'utf8');
    } catch {
      continue;
    }
    config.configFile = candidate;
    const appMatch = raw.match(/['"]?appName['"]?\s*:\s*['"`]([^'"`]+)['"`]/);
    const targetMatch = raw.match(/['"]?target['"]?\s*:\s*['"`](edge|node|static)['"`]/);
    const routingMatch = raw.match(/['"]?routing['"]?\s*:\s*['"`](file-based|declarative)['"`]/);
    const portMatch = raw.match(/['"]?port['"]?\s*:\s*(\d+)/);
    if (appMatch) config.appName = appMatch[1];
    if (targetMatch) config.runtimeTarget = targetMatch[1];
    if (routingMatch) config.routingMode = routingMatch[1];
    if (portMatch) {
      const parsedPort = Number(portMatch[1]);
      if (Number.isSafeInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535) {
        config.port = parsedPort;
      }
    }
    break;
  }

  const files = collectProjectSourceFiles(rootDir);
  const projectAliases = loadProjectCompilerAliases(rootDir);
  const fileSet = new Set(files.map((abs) => path.relative(rootDir, abs).replace(/\\/g, '/')));
  const depEdgeMap = new Map<string, string[]>();
  const externalImportsSet = new Set<string>();

  const resolveRelEdge = (fromRel: string, spec: string): string | null => {
    if (!spec.startsWith('.')) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.mts`,
      `${base}.js`,
      `${base}/index.ts`,
      `${base}/index.tsx`,
    ];
    for (const c of candidates) {
      if (fileSet.has(c)) return c;
    }
    return null;
  };

  const normalizePkgName = (specifier: string): string | null => {
    if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) {
      return null;
    }
    if (NODE_BUILTIN_SET.has(specifier) || NODE_BUILTIN_SET.has(specifier.split('/')[0] ?? '')) {
      return null;
    }
    if (projectAliases) {
      for (const aliasKey of Object.keys(projectAliases)) {
        const prefix = aliasKey.endsWith('*') ? aliasKey.slice(0, -1) : aliasKey;
        if (specifier === prefix || (prefix && specifier.startsWith(prefix))) {
          return null;
        }
      }
    }
    if (specifier.startsWith('@')) {
      const parts = specifier.split('/');
      return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
    }
    return specifier.split('/')[0] ?? null;
  };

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
    const cleanSrc = stripCommentsLexical(src);
    for (const match of cleanSrc.matchAll(fnRegex)) {
      const startBrace = (match.index ?? 0) + match[0].length - 1;
      let depth = 0;
      let inStr: string | null = null;
      let endIdx = -1;
      for (let i = startBrace; i < cleanSrc.length; i++) {
        const ch = cleanSrc[i];
        if (inStr) {
          if (ch === inStr) {
            let backslashes = 0;
            for (let j = i - 1; j >= 0 && cleanSrc[j] === '\\'; j--) backslashes++;
            if (backslashes % 2 === 0) inStr = null;
          }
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
        blocks.push(cleanSrc.slice(startBrace + 1, endIdx));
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

    const analyzed = analyzeValdevraSource(relFile, src);
    const localDeps: string[] = [];
    for (const imp of analyzed.imports) {
      if (!imp.typeOnly) {
        const targetMod = resolveRelEdge(relFile, imp.specifier);
        if (targetMod) localDeps.push(targetMod);
      }
      const pkgName = normalizePkgName(imp.specifier);
      if (pkgName) externalImportsSet.add(pkgName);
    }
    depEdgeMap.set(relFile, localDeps);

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
    for (const [kind, pattern] of INSPECT_MODULE_PATTERNS) {
      for (const block of extractCallBlocks(src, pattern)) {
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
    for (const [kind, pattern] of INSPECT_PLUGIN_PATTERNS) {
      for (const block of extractCallBlocks(src, pattern)) {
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

    for (const [, detail, pattern] of INSPECT_WORKFLOW_PATTERNS) {
      for (const block of extractCallBlocks(src, pattern)) {
        const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
        if (!nameMatch || nameMatch[1].includes('${')) continue;
        const key = `workflow:${nameMatch[1]}:${relFile}`;
        if (!aiKeys.has(key)) {
          aiKeys.add(key);
          aiWorkflows.push({
            kind: 'workflow',
            name: nameMatch[1],
            detail,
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

    for (const [, detail, pattern] of INSPECT_PROTOCOL_PATTERNS) {
      for (const block of extractCallBlocks(src, pattern)) {
        const nameMatch = block.match(/\bname\s*:\s*['"`]([^'"`]+)['"`]/);
        if (nameMatch && nameMatch[1].includes('${')) continue;
        const label = nameMatch?.[1] ?? detail;
        const key = `protocol:${label}:${relFile}`;
        if (!aiKeys.has(key)) {
          aiKeys.add(key);
          aiProtocols.push({
            kind: 'protocol',
            name: label,
            detail,
            file: relFile,
          });
        }
      }
    }
  }

  const envMode = detectAppEnvironment(process.env);
  const envFileSources: Record<string, string | undefined> = {};
  const candidateEnvFiles = [
    '.env',
    '.env.local',
    `.env.${envMode}`,
    `.env.${envMode}.local`,
  ];
  for (const name of candidateEnvFiles) {
    const absEnv = path.join(rootDir, name);
    if (fs.existsSync(absEnv)) {
      try {
        envFileSources[name] = fs.readFileSync(absEnv, 'utf8');
      } catch {
        // Ignore unreadable env file
      }
    }
  }
  const hierarchy = loadEnvHierarchy(envFileSources, { mode: envMode, interpolate: true });
  const envExamplePath = path.join(rootDir, '.env.example');
  let exampleKeys: string[] = [];
  if (fs.existsSync(envExamplePath)) {
    try {
      exampleKeys = Object.keys(parseDotEnv(fs.readFileSync(envExamplePath, 'utf8')));
    } catch {
      exampleKeys = [];
    }
  }
  const parity = auditEnvParity(exampleKeys, hierarchy.env);

  const circularChains = detectCircularModuleDependencies(depEdgeMap);
  const workspacePackages: InspectedPackageSummary[] = [];
  const workspacePackageNames = new Set<string>();
  const workspaceProtocolLeaks: string[] = [];
  let externalWorkspaceRuntimeDepCount = 0;

  const packagesDir = path.join(rootDir, 'packages');
  if (fs.existsSync(packagesDir)) {
    let packageEntries: fs.Dirent[] = [];
    try {
      packageEntries = fs.readdirSync(packagesDir, { withFileTypes: true });
    } catch {
      packageEntries = [];
    }
    for (const entry of packageEntries) {
      if (!entry.isDirectory()) continue;
      const wsPkgPath = path.join(packagesDir, entry.name, 'package.json');
      if (!fs.existsSync(wsPkgPath)) continue;
      try {
        const raw = fs.readFileSync(wsPkgPath, 'utf8');
        const rawWsPkg: unknown = JSON.parse(raw);
        if (!rawWsPkg || typeof rawWsPkg !== 'object' || Array.isArray(rawWsPkg)) {
          continue;
        }
        const wsPkg = rawWsPkg as {
          name?: unknown;
          version?: unknown;
          dependencies?: unknown;
          devDependencies?: unknown;
          peerDependencies?: unknown;
        };
        const isMap = (val: unknown): val is Record<string, unknown> =>
          Boolean(val && typeof val === 'object' && !Array.isArray(val));
        const pkgName = typeof wsPkg.name === 'string' && wsPkg.name ? wsPkg.name : `@valdevra/${entry.name}`;
        const runtimeDeps = isMap(wsPkg.dependencies) ? Object.keys(wsPkg.dependencies).sort() : [];
        const peerDeps = isMap(wsPkg.peerDependencies) ? Object.keys(wsPkg.peerDependencies).sort() : [];
        let hasLeak = false;
        for (const depMap of [wsPkg.dependencies, wsPkg.peerDependencies, wsPkg.devDependencies]) {
          if (!isMap(depMap)) continue;
          for (const [depName, depRange] of Object.entries(depMap)) {
            if (typeof depRange === 'string' && depRange.startsWith('workspace:')) {
              hasLeak = true;
              workspaceProtocolLeaks.push(`${pkgName} -> ${depName}:${depRange}`);
            }
          }
        }
        if (!hasLeak && raw.includes('"workspace:')) {
          hasLeak = true;
          workspaceProtocolLeaks.push(`packages/${entry.name}/package.json`);
        }
        for (const dep of runtimeDeps) {
          if (!dep.startsWith('@valdevra/')) externalWorkspaceRuntimeDepCount += 1;
        }
        workspacePackageNames.add(pkgName);
        workspacePackages.push({
          name: pkgName,
          version: typeof wsPkg.version === 'string' && wsPkg.version ? wsPkg.version : '0.0.0',
          runtimeDependencies: runtimeDeps,
          peerDependencies: peerDeps,
          hasWorkspaceProtocolLeak: hasLeak,
        });
      } catch {
        // Ignore malformed workspace package.json
      }
    }
    workspacePackages.sort((a, b) => a.name.localeCompare(b.name));
  }

  const declaredAll = new Set([
    ...rootDepsList,
    ...rootDevDepsList,
    ...rootPeerDepsList,
    ...workspacePackageNames,
  ]);
  const externalImportsUsed = Array.from(externalImportsSet).sort();
  const undeclaredExternalImports = externalImportsUsed.filter((pkg) => !declaredAll.has(pkg));

  return {
    target: safeTarget,
    rootDir,
    release: VALDEVRA_RELEASE,
    sdkVersion: VALDEVRA_SDK_VERSION,
    config,
    env: {
      mode: hierarchy.mode,
      envFiles: hierarchy.loadedFiles,
      exampleKeys,
      missingFromExample: parity.missingKeys,
      redactedVariables: redactEnvValues(hierarchy.env),
      provenance: hierarchy.provenance,
      warnings: hierarchy.warnings,
    },
    deps: {
      ...(packageManagerEngine ? { packageManagerEngine } : {}),
      runtimeDependencies: rootDepsList,
      devDependencies: rootDevDepsList,
      peerDependencies: rootPeerDepsList,
      externalImportsUsed,
      undeclaredExternalImports,
      circularChains,
      workspacePackages,
      externalWorkspaceRuntimeDepCount,
      workspaceProtocolLeaks,
      zeroExternalWorkspaceDeps:
        workspacePackages.length > 0
          ? externalWorkspaceRuntimeDepCount === 0 && workspaceProtocolLeaks.length === 0
          : rootDepsList.filter((d) => !d.startsWith('@valdevra/')).length === 0,
    },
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

export interface AnalyzeProjectOptions {
  target?: CompilerTarget;
  entry?: string;
  budgetKb?: number;
  treeShake?: boolean;
  sharedChunks?: boolean;
}

export interface AnalyzedBuildArtifact {
  dir: string;
  file: string;
  rawBytes: number;
  gzipBytes: number;
  exceedsBudget: boolean;
}

export interface ValdevraAnalyzeReport {
  rootDir: string;
  target: CompilerTarget;
  entry: string;
  budgetBytes: number;
  passed: boolean;
  totalSourceModules: number;
  reachableModules: number;
  unreachableModules: number;
  dceSavingsPct: number;
  totalChunkRawBytes: number;
  totalChunkMinifiedBytes: number;
  totalChunkGzipBytes: number;
  chunks: Array<{
    fileName: string;
    kind: string;
    rawBytes: number;
    minifiedBytes: number;
    gzipBytes: number;
    modulesCount: number;
    exceedsBudget: boolean;
  }>;
  topModules: Array<{
    file: string;
    rawBytes: number;
    minifiedBytes: number;
    gzipBytes: number;
    reachable: boolean;
  }>;
  bundleAnalysis: BundleReport;
  buildArtifacts: AnalyzedBuildArtifact[];
  circularChains: string[][];
  recommendations: string[];
}

export function analyzeValdevraProject(
  projectDir: string,
  options: AnalyzeProjectOptions = {}
): ValdevraAnalyzeReport {
  const rootDir = assertProjectDir(projectDir);
  const safeOptions = isPlainRecord(options) ? options : {};
  const target: CompilerTarget =
    typeof safeOptions.target === 'string'
      ? (normalizeCompilerTarget(safeOptions.target) ?? 'client')
      : 'client';
  const rawBudget = Number(safeOptions.budgetKb ?? 500);
  const budgetKb = Number.isFinite(rawBudget) && rawBudget > 0 ? rawBudget : 500;
  const budgetBytes = Math.max(1, Math.round(budgetKb * 1024));

  const sourceFiles = collectProjectSourceFiles(rootDir);
  const aliases = loadProjectCompilerAliases(rootDir);
  const modules: Array<{ file: string; source: string }> = [];
  for (const abs of sourceFiles) {
    try {
      modules.push({
        file: path.relative(rootDir, abs).replace(/\\/g, '/'),
        source: fs.readFileSync(abs, 'utf8'),
      });
    } catch {
      // Skip unreadable or concurrently deleted source files
    }
  }

  const fileSet = new Set(modules.map((m) => m.file));
  const explicitEntry =
    typeof safeOptions.entry === 'string' && safeOptions.entry.trim()
      ? safeOptions.entry.trim()
      : undefined;
  const entryCandidate =
    explicitEntry ??
    ['src/main.ts', 'src/main.tsx', 'src/App.tsx', 'src/index.ts'].find((candidate) =>
      fileSet.has(candidate)
    ) ??
    modules[0]?.file ??
    'src/index.ts';

  const compiled = compileValdevraProject({
    entry: entryCandidate,
    modules,
    target,
    minify: true,
    sourceMaps: false,
    aliases,
    treeShakeExports: safeOptions.treeShake ? true : undefined,
    splitSharedChunks: safeOptions.sharedChunks !== false,
  });

  const resolveRelEdge = (fromRel: string, spec: string): string | null => {
    if (!spec.startsWith('.')) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.mts`, `${base}.js`, `${base}/index.ts`, `${base}/index.tsx`]) {
      if (fileSet.has(c)) return c;
    }
    return null;
  };

  const edgeMap = new Map<string, string[]>();
  const bundleInputs = modules.map((mod) => {
    const analysis = analyzeValdevraSource(mod.file, mod.source);
    const deps: string[] = [];
    for (const imp of analysis.imports) {
      if (imp.typeOnly) continue;
      const targetMod = resolveRelEdge(mod.file, imp.specifier);
      if (targetMod) deps.push(targetMod);
    }
    edgeMap.set(mod.file, deps);
    return {
      name: mod.file,
      code: mod.source,
      imports: deps,
    };
  });

  const bundleAnalysis = analyzeBundle(entryCandidate, bundleInputs);
  const circularChains = detectCircularModuleDependencies(edgeMap);

  const buildArtifacts: AnalyzedBuildArtifact[] = [];
  for (const relArtifactDir of ['.valdevra/dist', 'dist']) {
    const absArtifactDir = path.join(rootDir, relArtifactDir);
    if (!fs.existsSync(absArtifactDir)) continue;
    const walkArtifacts = (dir: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkArtifacts(full);
        } else if (entry.isFile() && /\.(?:js|mjs|css)$/i.test(entry.name)) {
          try {
            const buf = fs.readFileSync(full);
            const gzipBytes = zlib.gzipSync(buf, { level: 9 }).byteLength;
            buildArtifacts.push({
              dir: relArtifactDir,
              file: path.relative(absArtifactDir, full).replace(/\\/g, '/'),
              rawBytes: buf.byteLength,
              gzipBytes,
              exceedsBudget: buf.byteLength > budgetBytes,
            });
          } catch {
            // Skip unreadable or concurrently deleted build artifacts
          }
        }
      }
    };
    walkArtifacts(absArtifactDir);
  }
  buildArtifacts.sort((a, b) => b.rawBytes - a.rawBytes);
  const hasBuiltDiskOutput = buildArtifacts.length > 0;

  const chunks = compiled.assets
    .map((asset) => {
      const gzipBytes = zlib.gzipSync(Buffer.from(asset.code, 'utf8'), { level: 9 }).byteLength;
      const minifiedBytes = asset.compiledBytes;
      return {
        fileName: asset.fileName,
        kind: asset.kind,
        rawBytes: asset.rawBytes,
        minifiedBytes,
        gzipBytes,
        modulesCount: asset.modules.length,
        exceedsBudget: !hasBuiltDiskOutput && minifiedBytes > budgetBytes,
      };
    })
    .sort((a, b) => b.minifiedBytes - a.minifiedBytes);

  const totalChunkRawBytes = chunks.reduce((sum, c) => sum + c.rawBytes, 0);
  const totalChunkMinifiedBytes = chunks.reduce((sum, c) => sum + c.minifiedBytes, 0);
  const totalChunkGzipBytes = chunks.reduce((sum, c) => sum + c.gzipBytes, 0);

  const topModules = [...bundleAnalysis.modules]
    .sort((a, b) => b.minifiedBytes - a.minifiedBytes)
    .slice(0, 10)
    .map((m) => ({
      file: m.name,
      rawBytes: m.rawBytes,
      minifiedBytes: m.minifiedBytes,
      gzipBytes: m.gzipEstimateBytes,
      reachable: m.reachable,
    }));

  const recommendations: string[] = [];
  const overBudgetChunks = chunks.filter((c) => c.exceedsBudget);
  const overBudgetArtifacts = buildArtifacts.filter((a) => a.exceedsBudget);
  if (!hasBuiltDiskOutput && overBudgetChunks.length > 0) {
    recommendations.push(
      `Split or lazy-load ${overBudgetChunks.length} compiler chunk(s) exceeding ${budgetKb} KB minified (${overBudgetChunks.map((c) => c.fileName).join(', ')}).`
    );
  }
  if (overBudgetArtifacts.length > 0) {
    recommendations.push(
      `Reduce ${overBudgetArtifacts.length} emitted asset(s) exceeding ${budgetKb} KB (${overBudgetArtifacts.map((a) => `${a.dir}/${a.file}`).join(', ')}).`
    );
  }
  const eliminatedModules = compiled.manifest.dceReport.eliminatedModules ?? [];
  const rawDceBytes = compiled.manifest.dceReport.rawBytes;
  const compiledDceBytes = compiled.manifest.dceReport.compiledBytes;
  const dceSavingsPct =
    rawDceBytes > 0
      ? Number((((rawDceBytes - compiledDceBytes) / rawDceBytes) * 100).toFixed(1))
      : 0;

  if (eliminatedModules.length > 0) {
    recommendations.push(
      `${eliminatedModules.length} source module(s) are unreachable from "${entryCandidate}" (${dceSavingsPct}% compiler DCE savings).`
    );
  }
  if (circularChains.length > 0) {
    recommendations.push(
      `Break ${circularChains.length} circular module dependency chain(s) so shared chunks tree-shake cleanly.`
    );
  }

  const passed = hasBuiltDiskOutput ? overBudgetArtifacts.length === 0 : overBudgetChunks.length === 0;

  return {
    rootDir,
    target,
    entry: entryCandidate,
    budgetBytes,
    passed,
    totalSourceModules: compiled.manifest.dceReport.totalModules,
    reachableModules: compiled.manifest.dceReport.reachableModules,
    unreachableModules: eliminatedModules.length,
    dceSavingsPct,
    totalChunkRawBytes,
    totalChunkMinifiedBytes,
    totalChunkGzipBytes,
    chunks,
    topModules,
    bundleAnalysis,
    buildArtifacts,
    circularChains,
    recommendations,
  };
}

export function lintValdevraProject(projectDir: string): ValdevraLintReport {
  const rootDir = assertProjectDir(projectDir);
  const sourceFiles = collectProjectSourceFiles(rootDir);
  const issues: ValdevraLintIssue[] = [];
  const edgeMap = new Map<string, string[]>();
  const fileSet = new Set(sourceFiles.map((abs) => path.relative(rootDir, abs).replace(/\\/g, '/')));

  const resolveRelModule = (fromRel: string, spec: string): string | null => {
    if (!spec.startsWith('.')) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.mts`,
      `${base}.js`,
      `${base}/index.ts`,
      `${base}/index.tsx`,
    ];
    for (const c of candidates) {
      if (fileSet.has(c)) return c;
    }
    return null;
  };

  for (const absFile of sourceFiles) {
    const rel = path.relative(rootDir, absFile).replace(/\\/g, '/');
    let src = '';
    try {
      src = fs.readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }

    // 1. Compiler directive & boundary analysis
    const analysis = analyzeValdevraSource(rel, src);
    for (const diag of analysis.diagnostics) {
      if (diag.severity === 'info') continue;
      issues.push({
        level: diag.severity === 'error' ? 'error' : 'warning',
        code: diag.code,
        file: rel,
        line: diag.line,
        message: diag.message,
        remediation:
          diag.code === 'VWF_DIRECTIVE_CONFLICT'
            ? "Keep a module strictly 'use client' or 'use server', not both."
            : 'Move node:* imports into server-only routes or @valdevra/server.',
      });
    }

    // 2. Collect relative runtime dependency edges for cycle check (skip type-only imports)
    const deps: string[] = [];
    for (const imp of analysis.imports) {
      if (imp.typeOnly) continue;
      const target = resolveRelModule(rel, imp.specifier);
      if (target) deps.push(target);
    }
    edgeMap.set(rel, deps);

    // 3. Enforce browser-package boundary for packages/core and packages/react root
    const header = src.split(/\n(?:export|function|class|const|let|var|interface|type)\s/)[0] ?? '';
    if (rel.startsWith('packages/core/src/') && /\bfrom\s+['"](?:node:|react(?:-dom)?)/.test(header)) {
      issues.push({
        level: 'error',
        code: 'VWF_LINT_CORE_BOUNDARY',
        file: rel,
        message: '@valdevra/core entrypoints must not import node:* or React packages.',
        remediation: 'Isolate Node/React APIs to @valdevra/server, @valdevra/cli, or @valdevra/react.',
      });
    }
    if (rel === 'packages/react/src/index.tsx' && /\bfrom\s+['"](?:node:|react-dom\/server)/.test(header)) {
      issues.push({
        level: 'error',
        code: 'VWF_LINT_REACT_CLIENT_BOUNDARY',
        file: rel,
        message: '@valdevra/react root must remain browser-safe (isolate react-dom/server in ./server).',
        remediation: 'Move SSR imports to packages/react/src/server.tsx.',
      });
    }

    // 4. Static security & unsafe sink checks (lexically masked for comment/URL/division accuracy)
    const rawLines = src.split('\n');
    const codeOnlyLines = scanLexicalMask(src).masked.split('\n');
    const commentFreeLines = stripCommentsLexical(src).split('\n');
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      const codeOnlyLine = codeOnlyLines[i] ?? '';
      const commentFreeLine = commentFreeLines[i] ?? '';
      if (!commentFreeLine.trim()) continue;

      const prevLine = i > 0 ? rawLines[i - 1] : '';
      const isSuppressed = (code: string): boolean => {
        const matchLine = line.match(/valdevra-lint-ignore\s+([A-Z0-9_,\s]+)/);
        const matchPrev = prevLine.match(/valdevra-lint-ignore\s+([A-Z0-9_,\s]+)/);
        const rawCodes = [matchLine?.[1] ?? '', matchPrev?.[1] ?? ''].join(' ');
        if (!rawCodes.trim()) return false;
        const tokens = rawCodes.split(/[\s,]+/).filter(Boolean);
        return tokens.includes(code) || tokens.includes('ALL');
      };

      if (/\b(?:eval|new Function)\s*\(/.test(codeOnlyLine) && !isSuppressed('VWF_LINT_DYNAMIC_EVAL')) {
        issues.push({
          level: 'error',
          code: 'VWF_LINT_DYNAMIC_EVAL',
          file: rel,
          line: i + 1,
          message: 'Dynamic code execution (eval / new Function) detected.',
          remediation: 'Replace dynamic eval with static typed expressions or schema parsers.',
        });
      }
      if (
        /\b(?:dangerouslySetInnerHTML\b|document\.write\s*\()|\.innerHTML\s*=/.test(codeOnlyLine) &&
        !isSuppressed('VWF_LINT_RAW_HTML')
      ) {
        issues.push({
          level: 'warning',
          code: 'VWF_LINT_RAW_HTML',
          file: rel,
          line: i + 1,
          message: 'Raw HTML assignment detected (XSS risk).',
          remediation: 'Sanitize untrusted markup with sanitizeHtmlSubset() from @valdevra/core/security.',
        });
      }
      if (/cors\(\s*\{\s*origin\s*:\s*['"]\*['"]/.test(commentFreeLine) && !isSuppressed('VWF_LINT_CORS_WILDCARD')) {
        issues.push({
          level: 'warning',
          code: 'VWF_LINT_CORS_WILDCARD',
          file: rel,
          line: i + 1,
          message: 'Wildcard CORS origin "*" detected.',
          remediation: 'Configure an explicit origin allowlist for production endpoints.',
        });
      }
      if (
        /\b(?:apiKey|jwtSecret|sessionSecret|privateKey|secretKey)\s*[:=]\s*['"`](?:sk_live_|AIza|ghp_|xox[bpa]-)[^'"`]{8,}['"`]/.test(
          commentFreeLine
        ) &&
        !isSuppressed('VWF_LINT_HARDCODED_SECRET')
      ) {
        issues.push({
          level: 'error',
          code: 'VWF_LINT_HARDCODED_SECRET',
          file: rel,
          line: i + 1,
          message: 'Hardcoded live secret prefix detected in source.',
          remediation: 'Manage external credentials via createIntegrationRegistry() / createEncryptedSecretStore() or Pro Studio.',
        });
      }
      if (
        (/\brejectUnauthorized\s*:\s*false\b/.test(codeOnlyLine) ||
          /\bNODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]0['"]/.test(commentFreeLine)) &&
        !isSuppressed('VWF_LINT_TLS_BYPASS')
      ) {
        issues.push({
          level: 'error',
          code: 'VWF_LINT_TLS_BYPASS',
          file: rel,
          line: i + 1,
          message: 'TLS certificate verification bypass detected (disabled rejectUnauthorized or NODE_TLS_REJECT_UNAUTHORIZED).',
          remediation: 'Keep TLS verification strict and configure trusted CA roots cleanly.',
        });
      }
    }
  }

  // 5. Circular module dependency detection
  const cycles = detectCircularModuleDependencies(edgeMap);
  for (const cycle of cycles) {
    issues.push({
      level: 'warning',
      code: 'VWF_LINT_CIRCULAR_DEP',
      file: cycle[0] ?? '.',
      message: `Circular module dependency chain: ${cycle.join(' -> ')}`,
      remediation: 'Extract shared contracts into a leaf module or @valdevra/types.',
    });
  }

  // 6. Workspace package & env hygiene checks
  const pkgsDir = path.join(rootDir, 'packages');
  if (fs.existsSync(pkgsDir)) {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(pkgsDir, { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pkgJsonPath = path.join(pkgsDir, entry.name, 'package.json');
      if (!fs.existsSync(pkgJsonPath)) continue;
      let raw = '';
      try {
        raw = fs.readFileSync(pkgJsonPath, 'utf8');
      } catch {
        continue;
      }
      if (raw.includes('"workspace:')) {
        issues.push({
          level: 'error',
          code: 'VWF_LINT_WORKSPACE_PROTOCOL',
          file: `packages/${entry.name}/package.json`,
          message: 'Package manifest contains pnpm-only "workspace:" protocol.',
          remediation: 'Use standard SemVer ranges (e.g. "^1.0.0") for npm/Node compatibility.',
        });
      }
    }
  }

  const envPath = path.join(rootDir, '.env');
  const gitignorePath = path.join(rootDir, '.gitignore');
  if (fs.existsSync(envPath)) {
    let gi = '';
    if (fs.existsSync(gitignorePath)) {
      try {
        gi = fs.readFileSync(gitignorePath, 'utf8');
      } catch {
        gi = '';
      }
    }
    if (!/^\s*\.env\b/m.test(gi)) {
      issues.push({
        level: 'warning',
        code: 'VWF_LINT_ENV_GITIGNORE',
        file: '.env',
        message: '.env file exists without an explicit .env ignore rule in .gitignore.',
        remediation: 'Add .env to .gitignore and keep placeholders only in .env.example.',
      });
    }
  }

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warningCount = issues.filter((i) => i.level === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 20 - warningCount * 5);
  return {
    passed: errorCount === 0,
    score,
    errorCount,
    warningCount,
    filesScanned: sourceFiles.length,
    cyclesDetected: cycles.length,
    issues,
  };
}

function measureDirStats(dirPath: string): { files: number; bytes: number; chunks: number } {
  if (!fs.existsSync(dirPath)) return { files: 0, bytes: 0, chunks: 0 };
  let files = 0;
  let bytes = 0;
  let chunks = 0;
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        try {
          bytes += fs.statSync(full).size;
          files += 1;
          if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) chunks += 1;
        } catch {
          // Skip unreadable or concurrently deleted cache entries
        }
      }
    }
  };
  walk(dirPath);
  return { files, bytes, chunks };
}

export function inspectValdevraCache(projectDir: string): ValdevraCacheReport {
  const rootDir = assertProjectDir(projectDir);
  const cacheDir = path.join(rootDir, '.valdevra');
  const exists = fs.existsSync(cacheDir);
  const runtimeCache = measureDirStats(path.join(cacheDir, 'cache'));
  const distStats = measureDirStats(path.join(cacheDir, 'dist'));
  const migPath = path.join(cacheDir, 'migrations.json');
  let migApplied = 0;
  let migBytes = 0;
  if (fs.existsSync(migPath)) {
    try {
      migBytes = fs.statSync(migPath).size;
      const parsed: unknown = JSON.parse(fs.readFileSync(migPath, 'utf8'));
      const applied =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as { applied?: unknown }).applied
          : undefined;
      migApplied = Array.isArray(applied) ? applied.length : 0;
    } catch {
      migApplied = 0;
    }
  }
  return {
    rootDir,
    cacheDir,
    exists,
    scopes: {
      cache: { files: runtimeCache.files, bytes: runtimeCache.bytes },
      dist: distStats,
      migrations: { applied: migApplied, bytes: migBytes },
    },
    totalFiles: runtimeCache.files + distStats.files + (fs.existsSync(migPath) ? 1 : 0),
    totalBytes: runtimeCache.bytes + distStats.bytes + migBytes,
  };
}

export interface InitProjectOptions {
  appName?: string;
  target?: RuntimeTarget;
  routing?: RoutingMode;
  port?: number;
  force?: boolean;
}

export interface ValdevraInitReport {
  rootDir: string;
  appName: string;
  target: RuntimeTarget;
  routing: RoutingMode;
  port: number;
  createdFiles: string[];
  skippedFiles: string[];
  overwrittenFiles: string[];
  packageJsonUpdated: boolean;
}

export function initValdevraProject(
  projectDir: string,
  options: InitProjectOptions = {}
): ValdevraInitReport {
  const rootDir = assertProjectDir(projectDir);
  const safeOptions = isPlainRecord(options) ? options : {};
  fs.mkdirSync(rootDir, { recursive: true });

  let existingPkg: Record<string, unknown> | null = null;
  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        existingPkg = parsed as Record<string, unknown>;
      }
    } catch {
      existingPkg = null;
    }
  }

  const rawAppName =
    (typeof safeOptions.appName === 'string' && safeOptions.appName.trim()) ||
    (typeof existingPkg?.name === 'string' && existingPkg.name.trim()) ||
    path.basename(rootDir) ||
    'valdevra-app';

  const safeTarget: RuntimeTarget =
    safeOptions.target === 'edge' || safeOptions.target === 'node' || safeOptions.target === 'static'
      ? safeOptions.target
      : 'edge';
  const safeRouting: RoutingMode =
    safeOptions.routing === 'file-based' || safeOptions.routing === 'declarative'
      ? safeOptions.routing
      : 'file-based';
  const safePort =
    typeof safeOptions.port === 'number' &&
    Number.isInteger(safeOptions.port) &&
    safeOptions.port >= 0 &&
    safeOptions.port <= 65535
      ? safeOptions.port
      : 3000;

  const resolvedConfig = defineConfig({
    appName: rawAppName,
    target: safeTarget,
    routing: safeRouting,
    port: safePort,
  });

  const force = Boolean(safeOptions.force);
  const createdFiles: string[] = [];
  const skippedFiles: string[] = [];
  const overwrittenFiles: string[] = [];
  let packageJsonUpdated = false;

  const starterModuleFiles = generateModuleScaffold({
    moduleName: 'app',
    coreImportPath: 'valdevra',
  });

  const candidateFiles: Array<{ path: string; content: string }> = [
    {
      path: 'valdevra.config.ts',
      content: generateConfigSource(resolvedConfig, 'valdevra'),
    },
    {
      path: '.env.example',
      content: `# Valdevra environment configuration\nNODE_ENV=development\nVALDEVRA_ENV=development\nPORT=${resolvedConfig.port}\n`,
    },
    ...starterModuleFiles.map((f) => ({ path: f.path, content: f.content })),
  ];

  for (const candidate of candidateFiles) {
    const absTarget = ensureInsideDir(rootDir, candidate.path);
    const exists = fs.existsSync(absTarget);
    if (exists && !force) {
      skippedFiles.push(candidate.path);
      continue;
    }
    fs.mkdirSync(path.dirname(absTarget), { recursive: true });
    fs.writeFileSync(absTarget, candidate.content, 'utf8');
    if (exists) {
      overwrittenFiles.push(candidate.path);
    } else {
      createdFiles.push(candidate.path);
    }
  }

  if (!fs.existsSync(pkgPath)) {
    const newPkg = {
      name: resolvedConfig.appName,
      version: '0.1.0',
      private: true,
      type: 'module',
      engines: {
        node: '^20.19.0 || >=22.12.0',
      },
      scripts: {
        dev: 'valdevra dev',
        build: 'valdevra build',
        format: 'valdevra format --check',
        lint: 'valdevra lint',
        test: 'node --test',
      },
      dependencies: {
        valdevra: `^${VALDEVRA_RELEASE}`,
      },
    };
    fs.writeFileSync(pkgPath, JSON.stringify(newPkg, null, 2) + '\n', 'utf8');
    createdFiles.push('package.json');
    packageJsonUpdated = true;
  } else if (existingPkg && force) {
    const nextPkg = { ...existingPkg };
    const existingDeps =
      nextPkg.dependencies && typeof nextPkg.dependencies === 'object' && !Array.isArray(nextPkg.dependencies)
        ? { ...(nextPkg.dependencies as Record<string, string>) }
        : {};
    if (!existingDeps['valdevra'] && !existingDeps['@valdevra/valdevra'] && !existingDeps['@valdevra/core']) {
      existingDeps['valdevra'] = `^${VALDEVRA_RELEASE}`;
      nextPkg.dependencies = existingDeps;
      fs.writeFileSync(pkgPath, JSON.stringify(nextPkg, null, 2) + '\n', 'utf8');
      overwrittenFiles.push('package.json');
      packageJsonUpdated = true;
    } else {
      skippedFiles.push('package.json');
    }
  } else {
    skippedFiles.push('package.json');
  }

  return {
    rootDir,
    appName: resolvedConfig.appName,
    target: resolvedConfig.target,
    routing: resolvedConfig.routing,
    port: resolvedConfig.port,
    createdFiles,
    skippedFiles,
    overwrittenFiles,
    packageJsonUpdated,
  };
}

export interface FormatProjectOptions {
  write?: boolean;
  paths?: string[];
}

export interface ValdevraFormatFileResult {
  file: string;
  changed: boolean;
  reasons: string[];
}

export interface ValdevraFormatReport {
  rootDir: string;
  mode: 'check' | 'write';
  passed: boolean;
  filesChecked: number;
  filesChanged: number;
  filesWritten: number;
  files: ValdevraFormatFileResult[];
}

const FORMATTABLE_EXT_RE = /\.(?:ts|tsx|mts|cts|js|mjs|cjs|json|css)$/i;
const FORMAT_SKIP_FILENAMES = new Set(['package-lock.json']);

function formatSourceText(
  relPath: string,
  rawText: string
): { formatted: string; reasons: string[] } {
  const reasons: string[] = [];
  let normalized = rawText;

  if (rawText.includes('\r')) {
    normalized = rawText.replace(/\r\n?/g, '\n');
    if (normalized !== rawText) reasons.push('crlf');
  }

  if (/\.json$/i.test(relPath)) {
    try {
      const parsed = JSON.parse(normalized);
      const canonical = JSON.stringify(parsed, null, 2) + '\n';
      if (canonical !== normalized) {
        reasons.push('json-indent');
      }
      return { formatted: canonical, reasons };
    } catch {
      // Preserve JSON files with comments/trailing syntax safely; still normalize line endings/EOF below
    }
  }

  const lines = normalized.split('\n');
  let hadTrailingWs = false;
  const trimmedLines = lines.map((line) => {
    const cleaned = line.replace(/[ \t]+$/, '');
    if (cleaned !== line) hadTrailingWs = true;
    return cleaned;
  });
  if (hadTrailingWs) reasons.push('trailing-whitespace');

  while (trimmedLines.length > 0 && trimmedLines[trimmedLines.length - 1] === '') {
    trimmedLines.pop();
  }

  const formatted = trimmedLines.length === 0 ? '' : trimmedLines.join('\n') + '\n';
  if (formatted !== normalized && !hadTrailingWs && !reasons.includes('json-indent')) {
    if (!normalized.endsWith('\n') && normalized.length > 0) {
      reasons.push('missing-eof-newline');
    } else {
      reasons.push('trailing-blank-lines');
    }
  } else if (trimmedLines.length > 0 && !normalized.endsWith('\n') && !reasons.includes('missing-eof-newline')) {
    reasons.push('missing-eof-newline');
  }

  return { formatted, reasons };
}

export function formatValdevraProject(
  projectDir: string,
  options: FormatProjectOptions = {}
): ValdevraFormatReport {
  const rootDir = assertProjectDir(projectDir);
  const safeOptions = isPlainRecord(options) ? options : {};
  const write = Boolean(safeOptions.write);
  const targets: string[] = [];

  const collectDir = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (INSPECT_SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        collectDir(full);
      } else if (
        entry.isFile() &&
        FORMATTABLE_EXT_RE.test(entry.name) &&
        !FORMAT_SKIP_FILENAMES.has(entry.name) &&
        !/\.min\.(?:js|css)$/i.test(entry.name)
      ) {
        targets.push(full);
      }
    }
  };

  if (Array.isArray(safeOptions.paths) && safeOptions.paths.length > 0) {
    for (const p of safeOptions.paths) {
      if (typeof p !== 'string') continue;
      const abs = ensureInsideDir(rootDir, p);
      if (!fs.existsSync(abs)) continue;
      let stat: fs.Stats;
      try {
        stat = fs.statSync(abs);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        collectDir(abs);
      } else if (stat.isFile() && FORMATTABLE_EXT_RE.test(abs)) {
        targets.push(abs);
      }
    }
  } else {
    collectDir(rootDir);
  }

  const uniqueSorted = Array.from(new Set(targets)).sort();
  const files: ValdevraFormatFileResult[] = [];
  let filesChanged = 0;
  let filesWritten = 0;

  for (const absFile of uniqueSorted) {
    let raw: string;
    try {
      const stat = fs.statSync(absFile);
      if (!stat.isFile() || stat.size > 1_048_576) continue;
      raw = fs.readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }
    const rel = path.relative(rootDir, absFile).replace(/\\/g, '/');
    const { formatted, reasons } = formatSourceText(rel, raw);
    const changed = formatted !== raw;
    if (changed) {
      filesChanged += 1;
      if (write) {
        fs.writeFileSync(absFile, formatted, 'utf8');
        filesWritten += 1;
      }
    }
    files.push({
      file: rel,
      changed,
      reasons: changed && reasons.length === 0 ? ['whitespace'] : reasons,
    });
  }

  return {
    rootDir,
    mode: write ? 'write' : 'check',
    passed: write ? true : filesChanged === 0,
    filesChecked: files.length,
    filesChanged,
    filesWritten,
    files,
  };
}

export interface UpgradeProjectOptions {
  write?: boolean;
  dryRun?: boolean;
}

export interface ValdevraUpgradeFinding {
  code: string;
  severity: 'info' | 'warning' | 'action-required';
  target: string;
  current?: string;
  recommended?: string;
  message: string;
  autoFixable: boolean;
  applied?: boolean;
}

export interface ValdevraUpgradeReport {
  rootDir: string;
  currentNodeVersion: string;
  recommendedNodeFloor: string;
  targetSdkVersion: string;
  targetRelease: string;
  mode: 'check' | 'dry-run' | 'write';
  upToDate: boolean;
  findings: ValdevraUpgradeFinding[];
  updatedFiles: string[];
}

function parseSemverTuple(raw: string): [number, number, number] | null {
  const m = raw.trim().match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function isSemverBehind(currentRaw: string, targetRaw: string): boolean {
  const cur = parseSemverTuple(currentRaw);
  const tgt = parseSemverTuple(targetRaw);
  if (!cur || !tgt) return false;
  if (cur[0] !== tgt[0]) return cur[0] < tgt[0];
  if (cur[1] !== tgt[1]) return cur[1] < tgt[1];
  return cur[2] < tgt[2];
}

export function checkValdevraUpgrade(
  projectDir: string,
  options: UpgradeProjectOptions = {}
): ValdevraUpgradeReport {
  const rootDir = assertProjectDir(projectDir);
  const safeOptions = isPlainRecord(options) ? options : {};
  const applyWrite = Boolean(safeOptions.write) && !safeOptions.dryRun;
  const mode: ValdevraUpgradeReport['mode'] = applyWrite
    ? 'write'
    : safeOptions.dryRun
    ? 'dry-run'
    : 'check';

  const findings: ValdevraUpgradeFinding[] = [];
  const updatedFiles: string[] = [];

  const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
  const rootNodeOk =
    (nodeMajor === 20 && nodeMinor >= 19) ||
    nodeMajor === 21 ||
    (nodeMajor === 22 && nodeMinor >= 12) ||
    nodeMajor >= 23;
  if (!rootNodeOk) {
    findings.push({
      code: 'VWF_UPGRADE_NODE_RUNTIME',
      severity: 'action-required',
      target: 'node',
      current: `v${process.versions.node}`,
      recommended: '^20.19.0 || >=22.12.0',
      message: `Current Node.js v${process.versions.node} is below the recommended ^20.19.0 || >=22.12.0 floor.`,
      autoFixable: false,
    });
  }

  const pkgFiles: Array<{ rel: string; abs: string }> = [];
  const rootPkgAbs = path.join(rootDir, 'package.json');
  if (fs.existsSync(rootPkgAbs)) {
    pkgFiles.push({ rel: 'package.json', abs: rootPkgAbs });
  }
  const pkgsDir = path.join(rootDir, 'packages');
  if (fs.existsSync(pkgsDir)) {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(pkgsDir, { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const subPkg = path.join(pkgsDir, entry.name, 'package.json');
      if (fs.existsSync(subPkg)) {
        pkgFiles.push({ rel: `packages/${entry.name}/package.json`, abs: subPkg });
      }
    }
  }

  if (pkgFiles.length === 0) {
    findings.push({
      code: 'VWF_UPGRADE_NO_PACKAGE_JSON',
      severity: 'warning',
      target: 'package.json',
      recommended: 'Run "valdevra init" to initialize package.json and valdevra.config.ts.',
      message: 'No package.json found in project directory.',
      autoFixable: false,
    });
  }

  const targetCaret = `^${VALDEVRA_RELEASE}`;
  for (const pkgFile of pkgFiles) {
    let manifest: Record<string, unknown>;
    try {
      const parsedManifest = JSON.parse(fs.readFileSync(pkgFile.abs, 'utf8'));
      if (!parsedManifest || typeof parsedManifest !== 'object' || Array.isArray(parsedManifest)) {
        continue;
      }
      manifest = parsedManifest as Record<string, unknown>;
    } catch {
      continue;
    }

    let dirty = false;
    for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
      const group = manifest[section];
      if (!group || typeof group !== 'object' || Array.isArray(group)) continue;
      const record = group as Record<string, string>;

      for (const [depName, spec] of Object.entries(record)) {
        if ((depName !== 'valdevra' && !depName.startsWith('@valdevra/')) || UNSAFE_CLI_KEYS.has(depName) || typeof spec !== 'string') continue;

        if (spec.startsWith('workspace:')) {
          const finding: ValdevraUpgradeFinding = {
            code: 'VWF_UPGRADE_WORKSPACE_PROTOCOL',
            severity: 'action-required',
            target: `${pkgFile.rel}:${section}.${depName}`,
            current: spec,
            recommended: targetCaret,
            message: `${depName} in ${pkgFile.rel} uses npm-incompatible "${spec}" specifier.`,
            autoFixable: true,
          };
          if (applyWrite) {
            record[depName] = targetCaret;
            dirty = true;
            finding.applied = true;
          }
          findings.push(finding);
          continue;
        }

        if (isSemverBehind(spec, VALDEVRA_RELEASE)) {
          const finding: ValdevraUpgradeFinding = {
            code: 'VWF_UPGRADE_PACKAGE_VERSION',
            severity: 'warning',
            target: `${pkgFile.rel}:${section}.${depName}`,
            current: spec,
            recommended: targetCaret,
            message: `${depName} (${spec}) can be upgraded to ${targetCaret}.`,
            autoFixable: true,
          };
          if (applyWrite) {
            record[depName] = targetCaret;
            dirty = true;
            finding.applied = true;
          }
          findings.push(finding);
        }
      }
    }

    const engines = isPlainRecord(manifest.engines) ? manifest.engines : undefined;
    if (pkgFile.rel === 'package.json' && (!engines || typeof engines.node !== 'string')) {
      findings.push({
        code: 'VWF_UPGRADE_ENGINES_NODE',
        severity: 'info',
        target: pkgFile.rel,
        recommended: '^20.19.0 || >=22.12.0',
        message: 'Consider declaring "engines": { "node": "^20.19.0 || >=22.12.0" } in package.json.',
        autoFixable: false,
      });
    }

    if (dirty && applyWrite) {
      fs.writeFileSync(pkgFile.abs, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      updatedFiles.push(pkgFile.rel);
    }
  }

  const hasConfig =
    fs.existsSync(path.join(rootDir, 'valdevra.config.ts')) ||
    fs.existsSync(path.join(rootDir, 'valdevra.config.mts')) ||
    fs.existsSync(path.join(rootDir, 'valdevra.config.js')) ||
    fs.existsSync(path.join(rootDir, 'valdevra.config.mjs'));
  if (!hasConfig && !fs.existsSync(path.join(rootDir, 'packages', 'core', 'package.json'))) {
    findings.push({
      code: 'VWF_UPGRADE_MISSING_CONFIG',
      severity: 'info',
      target: 'valdevra.config.ts',
      recommended: 'valdevra init',
      message: 'No valdevra.config.ts found. Run "valdevra init" to add starter configuration without clobbering existing files.',
      autoFixable: false,
    });
  }

  const upToDate = findings.every((f) => f.severity === 'info' || f.applied === true);
  return {
    rootDir,
    currentNodeVersion: `v${process.versions.node}`,
    recommendedNodeFloor: '^20.19.0 || >=22.12.0',
    targetSdkVersion: VALDEVRA_SDK_VERSION,
    targetRelease: VALDEVRA_RELEASE,
    mode,
    upToDate,
    findings,
    updatedFiles,
  };
}

export interface ValdevraDocsTopic {
  id: string;
  title: string;
  packageName: string;
  summary: string;
  keyExports: string[];
  cliCommands: string[];
  example: string;
  docFile?: string;
}

export interface ValdevraDocsReport {
  query?: string;
  selectedTopic?: ValdevraDocsTopic;
  topics: ValdevraDocsTopic[];
  matchedFiles: string[];
}

const VALDEVRA_DOCS_CATALOG: readonly ValdevraDocsTopic[] = [
  {
    id: 'overview',
    title: 'Framework Overview & Zero-Dependency Architecture',
    packageName: '@valdevra/core',
    summary: 'Full-stack TypeScript web framework + opt-in AI distributed as unified valdevra (11 private internal workspaces, 0 external runtime dependencies).',
    keyExports: ['createValdevraApp', 'defineConfig', 'defineModule', 'definePlugin'],
    cliCommands: ['valdevra create <name>', 'valdevra init [dir]', 'valdevra doctor'],
    example: `import { createValdevraApp } from 'valdevra';\n\nconst app = createValdevraApp({ config: { appName: 'edge-service', target: 'edge' } });\nawait app.start();\n`,
    docFile: 'README.md',
  },
  {
    id: 'cli',
    title: 'Valdevra CLI Toolchain & Generators',
    packageName: '@valdevra/cli',
    summary: 'Create, initialize existing repos, scaffold modules/routes/views/AI, format, lint, compile, analyze bundles, upgrade pins, and audit security/a11y/SEO.',
    keyExports: ['runValdevraCli', 'initValdevraProject', 'formatValdevraProject', 'checkValdevraUpgrade', 'lookupValdevraDocs'],
    cliCommands: [
      'valdevra init [dir]',
      'valdevra generate module <name>',
      'valdevra format [--check|--write]',
      'valdevra upgrade [--write|--dry-run]',
      'valdevra docs [topic] [--search <q>]',
    ],
    example: `npx valdevra init .\nnpx valdevra generate module telemetry-sync\nnpx valdevra format --write\n`,
    docFile: 'packages/cli/README.md',
  },
  {
    id: 'core',
    title: 'Application Kernel, DI Container & Lifecycle Modules',
    packageName: '@valdevra/core/runtime',
    summary: 'Topological module ordering, priority plugins, symbol-token DI container with captive-dependency checks, extension points, and health probes.',
    keyExports: ['createValdevraApp', 'defineModule', 'definePlugin', 'createToken', 'createContainer', 'createChildContainer'],
    cliCommands: ['valdevra generate module <name>', 'valdevra inspect modules', 'valdevra doctor'],
    example: `import { createToken, defineModule } from 'valdevra';\n\nexport const ClockToken = createToken<() => number>('clock');\nexport const clockModule = defineModule({\n  id: 'clock',\n  version: '1.0.0',\n  onInit(ctx) {\n    ctx.container.registerValue(ClockToken, () => Date.now());\n  },\n});\n`,
    docFile: 'docs/CORE_SDK.md',
  },
  {
    id: 'signals',
    title: 'Reactive Signals DAG, Scopes & Collection Proxies',
    packageName: '@valdevra/core/signals',
    summary: 'Zero-glitch push-pull signals, lazy computeds, writableComputed, effectScope, O(1) createSelector, reactive Map/Set/Array proxies, and watch().',
    keyExports: ['signal', 'computed', 'writableComputed', 'effect', 'batch', 'effectScope', 'reactive', 'watch'],
    cliCommands: ['valdevra bench'],
    example: `import { computed, signal, batch } from 'valdevra/signals';\n\nconst count = signal(2);\nconst doubled = computed(() => count.get() * 2);\nbatch(() => count.set(5));\n`,
  },
  {
    id: 'router',
    title: 'Isomorphic Parametric Router, Layouts & Browser History',
    packageName: '@valdevra/core/router',
    summary: 'Typed routes, dynamic params, nested layouts, middleware chains, SWR route cache, history binding, and Web Fetch dispatch.',
    keyExports: ['defineTypedRoute', 'createRouter', 'bindBrowserRouter', 'createRouteRequestHandler', 'createRemoteRouteClient'],
    cliCommands: ['valdevra generate route <name>', 'valdevra inspect routes'],
    example: `import { createRouter, defineTypedRoute } from 'valdevra/router';\n\nconst homeRoute = defineTypedRoute({ path: '/projects/:id', loader: ({ params }) => ({ id: params.id }) });\nconst router = createRouter([homeRoute]);\n`,
  },
  {
    id: 'data',
    title: 'Data Loaders, SafeWire & CSRF Server Actions',
    packageName: '@valdevra/core/data',
    summary: 'Parallel/deferred NDJSON data loaders, prototype-safe SafeWire ($vwf: 1) serialization, SWR data cache, and CSRF-protected server actions.',
    keyExports: ['defineDataLoader', 'deferData', 'serializeWireData', 'createDataClient', 'defineAction', 'createActionClient'],
    cliCommands: ['valdevra generate api <name>'],
    example: `import { defineDataLoader, createDataClient } from 'valdevra/data';\n\nconst statusLoader = defineDataLoader({ id: 'status', run: () => ({ healthy: true }) });\nconst client = createDataClient();\n`,
  },
  {
    id: 'view',
    title: 'Native Component System & Streaming SSR Engine',
    packageName: '@valdevra/core/view',
    summary: 'Zero-React fine-grained DOM mountView(), keyed LIS <For>, slots, ErrorBoundary, islands hydration, and XSS-safe streaming SSR.',
    keyExports: ['defineComponent', 'h', 'Show', 'For', 'mountView', 'hydrateView', 'renderViewToString', 'renderViewToStream'],
    cliCommands: ['valdevra generate view <name>', 'valdevra generate component <name>'],
    example: `import { defineComponent, h, renderViewToString } from 'valdevra/view';\n\nconst Badge = defineComponent<{ label: string }>((props) => h('span', null, props.label));\nconst { html } = renderViewToString(h(Badge, { label: 'Edge Ready' }));\n`,
  },
  {
    id: 'form',
    title: 'Reactive Form Engine & Zero-Dep Validator',
    packageName: '@valdevra/core/form',
    summary: 'Signal-driven forms with async AbortController validation, field arrays, FormData round-tripping, drafts, and v.* runtime schemas.',
    keyExports: ['createForm', 'parseFormData', 'fromFormData', 'bindFormElement', 'v'],
    cliCommands: ['valdevra generate form <name>', 'valdevra generate schema <name>'],
    example: `import { createForm } from 'valdevra/form';\nimport { v } from 'valdevra/validator';\n\nconst form = createForm({ id: 'login', schema: v.object({ email: v.string().email() }), initialValues: { email: '' } });\n`,
  },
  {
    id: 'compiler',
    title: 'Standalone Lexical Compiler, Shared Chunks & HMR',
    packageName: '@valdevra/core/compiler',
    summary: 'Lexical JSX/directive scanner, compiler plugin hooks, shared chunk splitting, intra-chunk tree-shaking, VLQ source maps, and incremental watch.',
    keyExports: ['compileValdevraProject', 'compileValdevraDualTarget', 'createIncrementalCompiler', 'defineCompilerPlugin'],
    cliCommands: ['valdevra build --dual --tree-shake', 'valdevra dev --native --smoke', 'valdevra analyze'],
    example: `import { compileValdevraProject } from 'valdevra/compiler';\n\nconst out = compileValdevraProject({ entry: 'src/main.ts', modules: [{ file: 'src/main.ts', source: 'export const ok = true;' }] });\n`,
  },
  {
    id: 'styles',
    title: 'Scoped CSS, Design Tokens & Content-Hashed Assets',
    packageName: '@valdevra/core/styles',
    summary: 'CSS nesting expansion, escape-safe selector scoping, CSS Modules composes, design tokens, and SRI Web Crypto asset manifests.',
    keyExports: ['scopeCss', 'compileCssModule', 'defineDesignTokens', 'buildAssetManifest', 'buildAssetManifestAsync'],
    cliCommands: ['valdevra build', 'valdevra analyze'],
    example: `import { scopeCss, defineDesignTokens } from 'valdevra/styles';\n\nconst scoped = scopeCss('.card { &:hover { opacity: 0.9; } }', 'card.css');\n`,
  },
  {
    id: 'i18n',
    title: 'Internationalization (i18n), Plurals & RTL Negotiation',
    packageName: '@valdevra/core/i18n',
    summary: 'Locale detection across path/query/cookie/header, Intl plurals, RTL direction tracking, hreflang alternates, and catalog completeness checks.',
    keyExports: ['createI18n', 'detectLocaleFromRequest', 'buildHreflangAlternates', 'localizePath'],
    cliCommands: ['valdevra generate i18n <name>'],
    example: `import { createI18n } from 'valdevra/i18n';\n\nconst i18n = createI18n({ defaultLocale: 'en', supportedLocales: ['en', 'es'], messages: { en: { hello: 'Hi' }, es: { hello: 'Hola' } } });\n`,
  },
  {
    id: 'seo',
    title: 'SEO Metadata, Schema.org JSON-LD & WCAG 2.1 A11y',
    packageName: '@valdevra/core/seo',
    summary: 'Meta/OpenGraph builders, canonical normalization, XML sitemaps, quote-safe HTML accessibility audit, roving tabindex, and FocusTrap.',
    keyExports: ['mergePageMetadata', 'renderSeoHeadTags', 'auditSeoMetadata', 'auditAccessibilityHtml', 'createFocusTrap', 'generateSitemapXml'],
    cliCommands: ['valdevra audit a11y', 'valdevra audit seo'],
    example: `import { auditAccessibilityHtml, mergePageMetadata } from 'valdevra/seo';\n\nconst report = auditAccessibilityHtml('<html lang="en"><head><title>App</title></head><body><main><h1>OK</h1></main></body></html>');\n`,
  },
  {
    id: 'security',
    title: 'Security Engine, SSRF Guards, CSRF & Audit Config',
    packageName: '@valdevra/core/security',
    summary: 'HTML allowlist sanitization, DNS-rebinding SSRF safe fetch, Web Crypto CSRF & request signing, prototype guards, and security header builders.',
    keyExports: ['sanitizeHtmlSubset', 'sanitizeUrl', 'createSafeFetch', 'createCsrfTokenManager', 'buildSecurityHeaders', 'auditSecurityConfig'],
    cliCommands: ['valdevra audit security', 'valdevra lint'],
    example: `import { buildSecurityHeaders, sanitizeHtmlSubset } from 'valdevra/security';\n\nconst clean = sanitizeHtmlSubset('<p onclick="x()">Safe</p>');\nconst headers = buildSecurityHeaders();\n`,
    docFile: 'SECURITY.md',
  },
  {
    id: 'server',
    title: 'Full-Stack Server, SQL, Sessions, Jobs, GraphQL & Realtime',
    packageName: '@valdevra/server',
    summary: 'Edge Web Fetch + Express adapters, connection pools, parameterized SQL repositories, TOTP MFA, OAuth2/OIDC, WebSocket/SSE hub, jobs, GraphQL, and RSC.',
    keyExports: ['createFetchHandler', 'createRepository', 'createServerSessionStore', 'createJobQueue', 'createRealtimeHub', 'createGraphqlHandler'],
    cliCommands: ['valdevra migrate status', 'valdevra generate graphql <name>', 'valdevra generate rsc <name>'],
    example: `import { createFetchHandler, defineEndpoint } from 'valdevra/server';\n\nconst handler = createFetchHandler({ endpoints: [defineEndpoint({ id: 'health', summary: 'Health check', method: 'GET', path: '/health', handler: () => ({ ok: true }) })] });\n`,
    docFile: 'packages/server/README.md',
  },
  {
    id: 'testing',
    title: 'Unified Testing Engine & Integration Harnesses',
    packageName: '@valdevra/core/testing',
    summary: 'Expect assertions, spies, fake clocks, snapshot store, view test renderer, and server HTTP test client.',
    keyExports: ['expect', 'createTestSuite', 'createSpy', 'createFakeClock', 'renderTestView', 'createTestHttpClient'],
    cliCommands: ['valdevra test [dir]', 'valdevra typecheck [dir]'],
    example: `import { expect, createFakeClock } from 'valdevra/testing';\n\nconst clock = createFakeClock();\nclock.tick(500);\nexpect(clock.now()).toBeGreaterThan(0);\n`,
  },
  {
    id: 'deploy',
    title: 'Edge & Cloud Deployment Targets',
    packageName: '@valdevra/cli',
    summary: 'Zero-config manifest compilers for Cloudflare Workers, Vercel Edge, Deno Deploy, Fly.io, and Docker Node 22.18+.',
    keyExports: ['createDeploymentPlan', 'generateDeployBundle'],
    cliCommands: ['valdevra deploy <platform> [--write] [--region iad]'],
    example: `npx valdevra deploy cloudflare-workers --write --region iad\n`,
    docFile: 'COMPATIBILITY.md',
  },
  {
    id: 'ai',
    title: 'Opt-In 6-Package AI Platform (@valdevra/ai-*)',
    packageName: '@valdevra/ai-agents',
    summary: 'Zero-dependency provider adapters, HITL tools, multi-agent graphs, hybrid BM25/vector RAG, MCP/A2A protocols, guardrails, and trace evals.',
    keyExports: ['createLlmAgent', 'createRunner', 'defineTool', 'createMcpServer', 'createA2aServer', 'runAgentEvaluation'],
    cliCommands: ['valdevra generate agent <name>', 'valdevra generate tool <name>', 'valdevra generate mcp-server <name>', 'valdevra inspect ai'],
    example: `import { createLlmAgent, createMockModel, createRunner } from 'valdevra/ai';\n\nconst runner = createRunner({ agent: createLlmAgent({ name: 'triage', model: createMockModel({ responses: ['Ready'] }) }) });\n`,
    docFile: 'packages/ai-agents/README.md',
  },
];

function collectLocalDocFiles(rootDir: string): string[] {
  const found: string[] = [];
  const rootCandidates = ['README.md', 'ARCHITECTURE.md', 'COMPATIBILITY.md', 'SECURITY.md', 'CHANGELOG.md', 'ROADMAP.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md'];
  for (const name of rootCandidates) {
    if (fs.existsSync(path.join(rootDir, name))) found.push(name);
  }
  const docsDir = path.join(rootDir, 'docs');
  if (fs.existsSync(docsDir)) {
    try {
      for (const entry of fs.readdirSync(docsDir, { withFileTypes: true })) {
        if (entry.isFile() && /\.md$/i.test(entry.name)) {
          found.push(`docs/${entry.name}`);
        }
      }
    } catch {
      // Ignore unreadable docs directory
    }
  }
  const pkgsDir = path.join(rootDir, 'packages');
  if (fs.existsSync(pkgsDir)) {
    try {
      for (const entry of fs.readdirSync(pkgsDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const rel = `packages/${entry.name}/README.md`;
        if (fs.existsSync(path.join(rootDir, rel))) found.push(rel);
      }
    } catch {
      // Ignore unreadable packages directory
    }
  }
  return found.sort();
}

export function lookupValdevraDocs(
  projectDir: string,
  options: { topic?: string; search?: string } = {}
): ValdevraDocsReport {
  const rootDir = assertProjectDir(projectDir);
  const safeOptions = isPlainRecord(options) ? options : {};
  const localDocFiles = collectLocalDocFiles(rootDir);
  const localDocSet = new Set(localDocFiles);

  const enrichedTopics = VALDEVRA_DOCS_CATALOG.map((topic) => ({
    ...topic,
    docFile: topic.docFile && localDocSet.has(topic.docFile) ? topic.docFile : undefined,
  }));

  const searchQuery = typeof safeOptions.search === 'string' ? safeOptions.search.trim() : undefined;
  const topicId = typeof safeOptions.topic === 'string' ? safeOptions.topic.trim().toLowerCase() : undefined;

  if (topicId) {
    const exact =
      enrichedTopics.find((t) => t.id === topicId) ??
      enrichedTopics.find((t) => t.id.includes(topicId) || t.packageName.toLowerCase().includes(topicId));
    return {
      query: topicId,
      selectedTopic: exact,
      topics: exact ? [exact] : enrichedTopics,
      matchedFiles: exact?.docFile ? [exact.docFile] : [],
    };
  }

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    const matchedTopics = enrichedTopics.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.packageName.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.keyExports.some((e) => e.toLowerCase().includes(q)) ||
        t.cliCommands.some((c) => c.toLowerCase().includes(q))
    );
    const matchedFiles = localDocFiles.filter((rel) => {
      if (rel.toLowerCase().includes(q)) return true;
      try {
        const text = fs.readFileSync(path.join(rootDir, rel), 'utf8').toLowerCase();
        return text.includes(q);
      } catch {
        return false;
      }
    });
    return {
      query: searchQuery,
      topics: matchedTopics,
      matchedFiles,
    };
  }

  return {
    topics: enrichedTopics,
    matchedFiles: localDocFiles,
  };
}

export async function runValdevraCli(
  argv: string[],
  io: ValdevraCliIO = {}
): Promise<number> {
  const safeIo = isPlainRecord(io) ? io : {};
  const cwd = path.resolve(typeof safeIo.cwd === 'string' && safeIo.cwd.trim() ? safeIo.cwd : process.cwd());
  const log: (line: string) => void =
    typeof safeIo.log === 'function' ? (safeIo.log as (line: string) => void) : ((line: string) => console.log(line));
  const error: (line: string) => void =
    typeof safeIo.error === 'function' ? (safeIo.error as (line: string) => void) : ((line: string) => console.error(line));

  if (!Array.isArray(argv) || argv.some((arg) => typeof arg !== 'string')) {
    error('Valdevra CLI: argv must be an array of strings.');
    return 1;
  }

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
    const auditOptions = {
      json: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { json: boolean; strict: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: auditOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const strictMode = Boolean(parsed.values.strict);
    const auditKind = (parsed.positionals[0] ?? 'universal').toLowerCase();
    if (!['universal', 'a11y', 'seo', 'security'].includes(auditKind)) {
      error(`Unknown audit target "${auditKind}". Supported: universal, a11y, seo, security.`);
      return 1;
    }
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
      htmlFiles.sort();
      const fallbackHtml =
        '<html lang="en"><head><title>Valdevra App</title><meta name="description" content="Valdevra full-stack TypeScript application ready for production edge deployment." /></head><body><main><h1>Valdevra</h1></main></body></html>';

      if (auditKind === 'a11y') {
        const fileResults = (htmlFiles.length > 0 ? htmlFiles : [null]).map((absFile) => {
          const relFile = absFile ? path.relative(targetDir, absFile).replace(/\\/g, '/') : '(synthetic-default)';
          const html = absFile ? fs.readFileSync(absFile, 'utf8') : fallbackHtml;
          const r = auditAccessibilityHtml(html);
          return { file: relFile, ...r };
        });

        const mergedIssues = fileResults.flatMap((fr) =>
          htmlFiles.length > 1
            ? fr.issues.map((iss) => ({ ...iss, message: `${fr.file}: ${iss.message}` }))
            : fr.issues
        );
        const errorCount = mergedIssues.filter((i) => i.level === 'error').length;
        const warningCount = mergedIssues.filter((i) => i.level === 'warning').length;
        let score = fileResults[0]?.score ?? 100;
        for (let i = 1; i < fileResults.length; i++) {
          if (fileResults[i].score < score) score = fileResults[i].score;
        }
        const checkedElements = fileResults.reduce((sum, fr) => sum + fr.checkedElements, 0);
        const report = {
          passed: errorCount === 0 && fileResults.every((fr) => fr.passed) && (!strictMode || warningCount === 0),
          score,
          errorCount,
          warningCount,
          checkedElements,
          issues: mergedIssues,
        };

        if (parsed.values.json) {
          log(
            JSON.stringify(
              { kind: 'a11y', strict: strictMode, filesScanned: htmlFiles.length, report, files: fileResults },
              null,
              2
            )
          );
        } else {
          log(
            `Valdevra A11y Audit (${htmlFiles.length} HTML file(s)): score=${report.score}/100 errors=${report.errorCount} warnings=${report.warningCount}${strictMode ? ' [strict]' : ''}`
          );
          for (const issue of report.issues) {
            log(`  [${issue.level.toUpperCase()}] ${issue.code} (WCAG ${issue.wcag ?? 'n/a'}): ${issue.message}`);
          }
        }
        return report.passed ? 0 : 1;
      }

      const fileResults = (htmlFiles.length > 0 ? htmlFiles : [null]).map((absFile) => {
        const relFile = absFile ? path.relative(targetDir, absFile).replace(/\\/g, '/') : '(synthetic-default)';
        const html = absFile ? fs.readFileSync(absFile, 'utf8') : fallbackHtml;
        const r = auditSeoMetadata(extractSeoMetadataFromHtml(html), html);
        return { file: relFile, ...r };
      });

      const mergedSeoIssues = fileResults.flatMap((fr) =>
        htmlFiles.length > 1
          ? fr.issues.map((iss) => ({ ...iss, message: `${fr.file}: ${iss.message}` }))
          : fr.issues
      );
      const seoErrorCount = mergedSeoIssues.filter((i) => i.level === 'error').length;
      const seoWarningCount = mergedSeoIssues.filter((i) => i.level === 'warning').length;
      let seoScore = fileResults[0]?.score ?? 100;
      for (let i = 1; i < fileResults.length; i++) {
        if (fileResults[i].score < seoScore) seoScore = fileResults[i].score;
      }
      const seoReport = {
        passed:
          seoErrorCount === 0 &&
          fileResults.every((fr) => fr.passed) &&
          (!strictMode || seoWarningCount === 0),
        score: seoScore,
        errorCount: seoErrorCount,
        warningCount: seoWarningCount,
        issues: mergedSeoIssues,
      };

      if (parsed.values.json) {
        log(
          JSON.stringify(
            { kind: 'seo', strict: strictMode, filesScanned: htmlFiles.length, report: seoReport, files: fileResults },
            null,
            2
          )
        );
      } else {
        log(
          `Valdevra SEO Audit (${htmlFiles.length} HTML file(s)): score=${seoReport.score}/100 errors=${seoReport.errorCount} warnings=${seoReport.warningCount}${strictMode ? ' [strict]' : ''}`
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
        useRawLine?: boolean;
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
          regex: /\bdangerouslySetInnerHTML\b|\bdocument\.write\s*\(|\.innerHTML\s*=/,
          message: 'Raw HTML injection surface (dangerouslySetInnerHTML / innerHTML / document.write) detected.',
          remediation: 'Sanitize untrusted markup with sanitizeHtmlSubset() or escapeHtml().',
        },
        {
          code: 'SEC_STATIC_HARDCODED_SECRET',
          cwe: 'CWE-798',
          level: 'error',
          useRawLine: true,
          regex: /\b(?:apiKey|jwtSecret|sessionSecret|privateKey|secretKey)\s*[:=]\s*['"`](?:sk_live_|AIza|ghp_|xox[bpa]-)[^'"`]{8,}['"`]/,
          message: 'Hardcoded live credential literal detected in source.',
          remediation: 'Move integration credentials to createIntegrationRegistry() / createEncryptedSecretStore() or Pro Studio.',
        },
        {
          code: 'SEC_STATIC_TLS_BYPASS',
          cwe: 'CWE-295',
          level: 'error',
          regex: /\brejectUnauthorized\s*:\s*false\b/,
          message: 'TLS certificate verification bypass detected (disabled rejectUnauthorized).',
          remediation: 'Enable strict TLS verification and supply trusted CA certificates instead of disabling verification.',
        },
        {
          code: 'SEC_STATIC_TLS_BYPASS',
          cwe: 'CWE-295',
          level: 'error',
          useRawLine: true,
          regex: /\bNODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]0['"]/,
          message: 'TLS certificate verification bypass detected (NODE_TLS_REJECT_UNAUTHORIZED=0).',
          remediation: 'Enable strict TLS verification and supply trusted CA certificates instead of disabling verification.',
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
        const rawLines = src.split('\n');
        const codeOnlyLines = scanLexicalMask(src).masked.split('\n');
        const commentFreeLines = stripCommentsLexical(src).split('\n');
        for (let i = 0; i < rawLines.length; i++) {
          const line = rawLines[i];
          const codeOnlyLine = codeOnlyLines[i] ?? '';
          const commentFreeLine = commentFreeLines[i] ?? '';
          if (!commentFreeLine.trim()) continue;
          if (/cors\(\s*\{\s*origin\s*:\s*['"]\*['"]/.test(commentFreeLine)) {
            detectedWildcardCors = true;
          }
          if (/exposeInternalErrors\s*:\s*true/.test(codeOnlyLine)) {
            detectedStackExposure = true;
          }

          const prevLine = i > 0 ? rawLines[i - 1] : '';
          const isSecSuppressed = (code: string): boolean => {
            const combined = `${line}\n${prevLine}`;
            const matches = Array.from(
              combined.matchAll(/valdevra-(?:security|lint)-ignore\s+([A-Z0-9_,\s]+)/g)
            );
            if (matches.length === 0) return false;
            const tokens = matches.flatMap((m) => m[1].split(/[\s,]+/).filter(Boolean));
            if (tokens.includes('ALL') || tokens.includes(code)) return true;
            if (code === 'SEC_STATIC_DANGEROUS_HTML' && tokens.includes('VWF_LINT_RAW_HTML')) return true;
            return false;
          };

          for (const pat of patterns) {
            if (isSecSuppressed(pat.code)) continue;
            const targetText = pat.useRawLine ? commentFreeLine : codeOnlyLine;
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
        passed: errorCount === 0 && (!strictMode || warningCount === 0),
        score,
        errorCount,
        warningCount,
        filesScanned: sourceFiles.length,
        issues: mergedIssues,
      };

      if (parsed.values.json) {
        log(JSON.stringify({ kind: 'security', strict: strictMode, ...securityReport }, null, 2));
      } else {
        log(
          `Valdevra Security Audit (${sourceFiles.length} file(s)): score=${securityReport.score}/100 errors=${errorCount} warnings=${warningCount}${strictMode ? ' [strict]' : ''}`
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
    log('Public Package: valdevra (unified ESM/types/CLI, 0 external runtime deps)');
    log('Internal Workspaces (private): @valdevra/types · @valdevra/core · @valdevra/react (peer: react) · @valdevra/server (optional express/ws) · @valdevra/cli');
    log('AI Workspaces (private, opt-in): @valdevra/ai-core · @valdevra/ai-models · @valdevra/ai-agents · @valdevra/ai-memory · @valdevra/ai-protocols · @valdevra/ai-evals (all 0 deps)');
    log('Adapters: Models (OpenAI/Anthropic/Gemini/Ollama/Mock) · Protocols (MCP/OpenAPI/A2A) · Logger (Pino/Winston) · Validation (Standard Schema v1/Zod/Valibot) · Cache (Memory/Redis)');
    return 0;
  }

  if (command === 'test') {
    const testOptions = {
      filter: { type: 'string' },
      'name-pattern': { type: 'string' },
      concurrency: { type: 'string' },
      reporter: { type: 'string' },
      timeout: { type: 'string' },
      only: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        filter?: string;
        'name-pattern'?: string;
        concurrency?: string;
        reporter?: string;
        timeout?: string;
        only: boolean;
        'dry-run': boolean;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: testOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }

    const positionals = parsed.positionals;
    let targetDir = cwd;
    let explicitFiles: string[] = [];
    if (positionals.length > 0) {
      const candidate = path.resolve(cwd, positionals[0]);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        targetDir = candidate;
        explicitFiles = positionals.slice(1);
      } else {
        explicitFiles = positionals;
      }
    }

    const namePattern = (parsed.values.filter ?? parsed.values['name-pattern'])?.trim() || undefined;
    const rawConcurrency = parsed.values.concurrency;
    const concurrency =
      rawConcurrency !== undefined && rawConcurrency.trim() !== ''
        ? Number(rawConcurrency)
        : undefined;
    if (concurrency !== undefined && (!Number.isInteger(concurrency) || concurrency < 1)) {
      error(`Invalid --concurrency value "${rawConcurrency}". Provide a positive integer.`);
      return 1;
    }

    const rawTimeout = parsed.values.timeout;
    const timeoutMs =
      rawTimeout !== undefined && rawTimeout.trim() !== '' ? Number(rawTimeout) : undefined;
    if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) {
      error(`Invalid --timeout value "${rawTimeout}". Provide a positive number of milliseconds.`);
      return 1;
    }

    const allowedReporters = new Set(['spec', 'tap', 'dot', 'junit', 'lcov']);
    const reporter = parsed.values.reporter?.trim() || undefined;
    if (reporter && !allowedReporters.has(reporter)) {
      error(
        `Invalid --reporter "${reporter}". Expected one of: ${Array.from(allowedReporters).join(', ')}.`
      );
      return 1;
    }

    // Detect TypeScript tests & whether Node supports default native type stripping (>= 22.18.0)
    const testSourceFiles =
      explicitFiles.length > 0
        ? explicitFiles
        : collectProjectSourceFiles(targetDir)
            .filter((f) => /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(f))
            .map((f) => path.relative(targetDir, f));
    const hasTsxTests = testSourceFiles.some((f) => /\.tsx$/i.test(f));
    const hasTsTests = testSourceFiles.some((f) => /\.[cm]?tsx?$/i.test(f));
    const supportsNativeTsStrip = nodeSupportsNativeTsStrip();

    const isBunRuntime = Boolean((process.versions as Record<string, unknown>).bun);
    const nodeArgs: string[] = [];
    let runner: 'node' | 'node+tsx' | 'bun' = isBunRuntime ? 'bun' : 'node';
    if (isBunRuntime) {
      nodeArgs.push('test');
      if (namePattern) nodeArgs.push('--test-name-pattern', namePattern);
      if (concurrency !== undefined) nodeArgs.push('--concurrency', String(concurrency));
      if (reporter === 'junit') nodeArgs.push('--reporter=junit');
      if (timeoutMs !== undefined) nodeArgs.push('--timeout', String(timeoutMs));
      if (parsed.values.only) nodeArgs.push('--only');
    } else {
      if (hasTsxTests || (hasTsTests && !supportsNativeTsStrip)) {
        const tsxLoader = findRuntimeToolFile(targetDir, ['node_modules', 'tsx', 'dist', 'loader.mjs']);
        if (tsxLoader) {
          nodeArgs.push('--import', pathToFileURL(tsxLoader).href);
          runner = 'node+tsx';
        }
      }
      nodeArgs.push('--test');
      if (namePattern) nodeArgs.push(`--test-name-pattern=${namePattern}`);
      if (concurrency !== undefined) nodeArgs.push(`--test-concurrency=${concurrency}`);
      if (reporter) nodeArgs.push(`--test-reporter=${reporter}`);
      if (timeoutMs !== undefined) nodeArgs.push(`--test-timeout=${timeoutMs}`);
      if (parsed.values.only) nodeArgs.push('--test-only');
    }
    for (const f of explicitFiles) {
      nodeArgs.push(f);
    }

    if (parsed.values['dry-run']) {
      const payload = {
        dryRun: true,
        runner,
        command: process.execPath,
        cwd: targetDir,
        args: nodeArgs,
        filesDetected: testSourceFiles.length,
        hasTsTests,
        hasTsxTests,
      };
      if (parsed.values.json) {
        log(JSON.stringify(payload, null, 2));
      } else {
        log(`[dry-run] ${runner}: ${process.execPath} ${nodeArgs.join(' ')} (cwd: ${targetDir})`);
      }
      return 0;
    }

    const startedAt = performance.now();
    const childEnv = Object.fromEntries(
      Object.entries(process.env).filter(([k]) => !k.startsWith('NODE_TEST'))
    );
    const result = spawnSync(process.execPath, nodeArgs, {
      cwd: targetDir,
      encoding: 'utf8',
      env: childEnv,
    });
    const durationMs = Number((performance.now() - startedAt).toFixed(2));
    const exitCode = result.error ? 1 : (result.status ?? 1);

    if (parsed.values.json) {
      log(
        JSON.stringify(
          {
            passed: exitCode === 0,
            runner,
            command: process.execPath,
            cwd: targetDir,
            args: nodeArgs,
            exitCode,
            durationMs,
            stdout: result.stdout ?? '',
            stderr: result.stderr ?? '',
            ...(result.error ? { error: result.error.message } : {}),
          },
          null,
          2
        )
      );
      return exitCode;
    }

    if (result.error) {
      error(`Failed to execute test runner: ${result.error.message}`);
      return 1;
    }
    if (result.stdout) {
      for (const line of result.stdout.trimEnd().split('\n')) log(line);
    }
    if (result.stderr) {
      for (const line of result.stderr.trimEnd().split('\n')) error(line);
    }
    return exitCode;
  }

  if (command === 'typecheck') {
    const typecheckOptions = {
      project: { type: 'string', short: 'p' },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        project?: string;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: typecheckOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const projectPath = parsed.values.project?.trim() || undefined;
    if (projectPath) {
      const resolvedProject = path.resolve(targetDir, projectPath);
      if (!fs.existsSync(resolvedProject)) {
        const msg = `TypeScript config not found: ${resolvedProject}`;
        if (parsed.values.json) {
          log(JSON.stringify({ passed: false, cwd: targetDir, project: projectPath, exitCode: 1, error: msg }, null, 2));
        } else {
          error(msg);
        }
        return 1;
      }
    }

    const tscArgs = projectPath ? ['-p', projectPath, '--noEmit'] : ['--noEmit'];
    const tscJs = findRuntimeToolFile(targetDir, ['node_modules', 'typescript', 'bin', 'tsc']);
    const execCmd = tscJs ? process.execPath : 'tsc';
    const execArgs = tscJs ? [tscJs, ...tscArgs] : tscArgs;

    const startedAt = performance.now();
    const result = spawnSync(execCmd, execArgs, {
      cwd: targetDir,
      encoding: 'utf8',
    });
    const durationMs = Number((performance.now() - startedAt).toFixed(2));
    const exitCode = result.error ? 1 : (result.status ?? 1);
    const combinedOutput = [result.stdout ?? '', result.stderr ?? '']
      .filter((s) => s.trim().length > 0)
      .join('\n')
      .trimEnd();

    if (parsed.values.json) {
      log(
        JSON.stringify(
          {
            passed: exitCode === 0,
            command: execCmd,
            args: execArgs,
            cwd: targetDir,
            ...(projectPath ? { project: projectPath } : {}),
            exitCode,
            durationMs,
            output: combinedOutput,
            ...(result.error ? { error: result.error.message } : {}),
          },
          null,
          2
        )
      );
      return exitCode;
    }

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
    if (exitCode === 0) {
      log(`TypeScript typecheck passed in ${targetDir}`);
    }
    return exitCode;
  }

  if (command === 'lint') {
    const lintOptions = {
      json: { type: 'boolean', default: false },
      typecheck: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { json: boolean; typecheck: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: lintOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const report = lintValdevraProject(targetDir);
    let typecheckStatus: number | null = null;
    if (parsed.values.typecheck) {
      const tscJs = findRuntimeToolFile(targetDir, ['node_modules', 'typescript', 'bin', 'tsc']);
      const cmd = tscJs ? process.execPath : 'tsc';
      const args = tscJs ? [tscJs, '--noEmit'] : ['--noEmit'];
      const result = spawnSync(cmd, args, { cwd: targetDir, encoding: 'utf8' });
      typecheckStatus = result.error ? 1 : result.status ?? 1;
      if (typecheckStatus !== 0) {
        if (result.stdout) for (const line of result.stdout.trimEnd().split('\n')) log(line);
        if (result.stderr) for (const line of result.stderr.trimEnd().split('\n')) error(line);
      }
    }
    const passed = report.passed && (typecheckStatus === null || typecheckStatus === 0);
    if (parsed.values.json) {
      log(JSON.stringify({ ...report, ...(typecheckStatus !== null ? { typecheckPassed: typecheckStatus === 0 } : {}) }, null, 2));
      return passed ? 0 : 1;
    }
    log(
      `Valdevra Lint (${report.filesScanned} file(s)): score=${report.score}/100 errors=${report.errorCount} warnings=${report.warningCount} cycles=${report.cyclesDetected}`
    );
    for (const issue of report.issues) {
      const loc = issue.line ? `${issue.file}:${issue.line}` : issue.file;
      log(`  [${issue.level.toUpperCase()}] ${issue.code} (${loc}): ${issue.message}`);
    }
    if (typecheckStatus !== null) {
      log(`TypeScript check: ${typecheckStatus === 0 ? 'PASSED' : 'FAILED'}`);
    }
    return passed ? 0 : 1;
  }

  if (command === 'bench') {
    const benchOptions = {
      filter: { type: 'string' },
      warmup: { type: 'boolean', default: false },
      'budget-ms': { type: 'string' },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { filter?: string; warmup: boolean; 'budget-ms'?: string; json: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: benchOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const filter = parsed.values.filter?.trim() || undefined;
    const rawBudget = parsed.values['budget-ms'];
    let budgetMs: number | undefined;
    if (rawBudget !== undefined) {
      const trimmedBudget = rawBudget.trim();
      const parsedBudget = trimmedBudget ? Number(trimmedBudget) : Number.NaN;
      if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
        error(`Invalid --budget-ms value "${rawBudget}". Provide a positive number of milliseconds.`);
        return 1;
      }
      budgetMs = parsedBudget;
    }

    let snapshot;
    try {
      snapshot = await captureBenchmarkSnapshot({ filter, warmup: parsed.values.warmup });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const budgetEval = evaluateBenchmarkBudgets(snapshot.benchmarks, {
      maxTotalElapsedMs: budgetMs,
    });
    const totalElapsedMs = budgetEval.totalElapsedMs;
    const budgetExceeded = !budgetEval.passed;

    if (parsed.values.json) {
      log(
        JSON.stringify(
          {
            ...snapshot,
            totalElapsedMs,
            ...(budgetMs !== undefined ? { budgetMs, budgetPassed: !budgetExceeded } : {}),
          },
          null,
          2
        )
      );
      return budgetExceeded ? 1 : 0;
    }
    log(
      `Valdevra Benchmarks (${snapshot.benchmarks.length} suites, ${totalElapsedMs} ms total)${
        snapshot.memory
          ? ` · RSS ${snapshot.memory.rssMb} MB · Heap ${snapshot.memory.heapUsedMb} MB`
          : ''
      }`
    );
    for (const item of snapshot.benchmarks) {
      log(
        `  ${item.id.padEnd(20)} ${String(item.opsPerSec).padStart(10)} ops/s  (${item.avgLatencyUs.toFixed(2)} us avg, ${item.elapsedMs.toFixed(2)} ms)`
      );
    }
    if (budgetMs !== undefined) {
      log(
        `  Budget check: ${totalElapsedMs} ms <= ${budgetMs} ms -> ${budgetExceeded ? 'EXCEEDED' : 'PASSED'}`
      );
    }
    return budgetExceeded ? 1 : 0;
  }

  if (command === 'analyze') {
    const analyzeOptions = {
      target: { type: 'string', default: 'client' },
      entry: { type: 'string' },
      'budget-kb': { type: 'string', default: '500' },
      'tree-shake': { type: 'boolean', default: false },
      'no-shared-chunks': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        target: string;
        entry?: string;
        'budget-kb': string;
        'tree-shake': boolean;
        'no-shared-chunks': boolean;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: analyzeOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const compilerTarget = normalizeCompilerTarget(parsed.values.target);
    if (!compilerTarget) {
      error(`Invalid --target value "${parsed.values.target}". Supported: client, server, node, edge.`);
      return 1;
    }
    const rawBudgetStr = parsed.values['budget-kb'].trim();
    const rawBudget = rawBudgetStr ? Number(rawBudgetStr) : Number.NaN;
    if (!Number.isFinite(rawBudget) || rawBudget <= 0) {
      error(`Invalid --budget-kb value "${parsed.values['budget-kb']}". Provide a positive number of kilobytes.`);
      return 1;
    }
    const budgetKb = rawBudget;

    const report = analyzeValdevraProject(targetDir, {
      target: compilerTarget,
      entry: parsed.values.entry,
      budgetKb,
      treeShake: parsed.values['tree-shake'],
      sharedChunks: !parsed.values['no-shared-chunks'],
    });

    if (parsed.values.json) {
      log(JSON.stringify(report, null, 2));
      return report.passed ? 0 : 1;
    }

    log(
      `Valdevra Analyze (${report.target}) — entry=${report.entry} · ${report.reachableModules}/${report.totalSourceModules} reachable modules · ${report.dceSavingsPct}% DCE savings · budget=${(report.budgetBytes / 1024).toFixed(0)} KB`
    );
    log(
      `  Compiler Chunks (${report.chunks.length}): ${(report.totalChunkMinifiedBytes / 1024).toFixed(2)} KB min / ${(report.totalChunkGzipBytes / 1024).toFixed(2)} KB gzip`
    );
    for (const chunk of report.chunks.slice(0, 10)) {
      const budgetTag = chunk.exceedsBudget ? ' [OVER BUDGET]' : '';
      log(
        `    ${chunk.kind.padEnd(7)} ${chunk.fileName.padEnd(32)} ${(chunk.minifiedBytes / 1024).toFixed(2).padStart(7)} KB min / ${(chunk.gzipBytes / 1024).toFixed(2).padStart(6)} KB gz (${chunk.modulesCount} mods)${budgetTag}`
      );
    }
    if (report.buildArtifacts.length > 0) {
      log(`  Built Artifacts (${report.buildArtifacts.length}):`);
      for (const art of report.buildArtifacts.slice(0, 10)) {
        const budgetTag = art.exceedsBudget ? ' [OVER BUDGET]' : '';
        log(
          `    ${(`${art.dir}/${art.file}`).padEnd(42)} ${(art.rawBytes / 1024).toFixed(2).padStart(7)} KB / ${(art.gzipBytes / 1024).toFixed(2).padStart(6)} KB gz${budgetTag}`
        );
      }
    }
    for (const rec of report.recommendations) {
      log(`  [NOTE] ${rec}`);
    }
    return report.passed ? 0 : 1;
  }

  if (command === 'cache') {
    const cacheOptions = {
      scope: { type: 'string', default: 'cache' },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { scope: string; json: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: cacheOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const action = (parsed.positionals[0] ?? 'stats').toLowerCase();
    const targetDir = path.resolve(cwd, parsed.positionals[1] ?? '.');
    if (action === 'stats') {
      const report = inspectValdevraCache(targetDir);
      if (parsed.values.json) {
        log(JSON.stringify({ action: 'stats', ...report }, null, 2));
        return 0;
      }
      log(`Valdevra Cache (${report.cacheDir}): ${report.totalFiles} file(s), ${report.totalBytes} bytes`);
      log(`  runtime cache: ${report.scopes.cache.files} file(s), ${report.scopes.cache.bytes} bytes`);
      log(`  build dist:    ${report.scopes.dist.files} file(s), ${report.scopes.dist.chunks} chunk(s), ${report.scopes.dist.bytes} bytes`);
      log(`  migrations:    ${report.scopes.migrations.applied} applied`);
      return 0;
    }
    if (action === 'prune' || action === 'clear') {
      const scope = (parsed.values.scope ?? 'cache').toLowerCase();
      if (!['cache', 'dist', 'all'].includes(scope)) {
        error(`Invalid cache scope "${scope}". Supported: cache, dist, all`);
        return 1;
      }
      const before = inspectValdevraCache(targetDir);
      const removedPaths: string[] = [];
      if (scope === 'cache' || scope === 'all') {
        const sub = path.join(before.cacheDir, 'cache');
        if (fs.existsSync(sub)) {
          fs.rmSync(sub, { recursive: true, force: true });
          removedPaths.push('.valdevra/cache');
        }
      }
      if (scope === 'dist' || scope === 'all') {
        const sub = path.join(before.cacheDir, 'dist');
        if (fs.existsSync(sub)) {
          fs.rmSync(sub, { recursive: true, force: true });
          removedPaths.push('.valdevra/dist');
        }
      }
      const after = inspectValdevraCache(targetDir);
      const freedBytes = Math.max(0, before.totalBytes - after.totalBytes);
      if (parsed.values.json) {
        log(JSON.stringify({ action, scope, removedPaths, freedBytes, after }, null, 2));
        return 0;
      }
      log(`Cache ${action} (scope=${scope}): freed ${freedBytes} bytes (${removedPaths.join(', ') || 'nothing to prune'})`);
      return 0;
    }
    error(`Unknown cache action "${action}". Supported: stats, prune, clear`);
    return 1;
  }

  if (command === 'preview') {
    const previewOptions = {
      port: { type: 'string', default: '4173' },
      host: { type: 'string', default: '127.0.0.1' },
      dir: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      smoke: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        port: string;
        host: string;
        dir?: string;
        'dry-run': boolean;
        smoke: boolean;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: previewOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const projectDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const artifactDir = parsed.values.dir
      ? path.resolve(projectDir, parsed.values.dir)
      : fs.existsSync(path.join(projectDir, '.valdevra', 'dist'))
      ? path.join(projectDir, '.valdevra', 'dist')
      : path.join(projectDir, 'dist');

    if (!fs.existsSync(artifactDir)) {
      error(`No build artifact directory found at ${artifactDir}. Run "valdevra build" first.`);
      return 1;
    }

    const rawPort = parsed.values.port.trim();
    const numericPort = /^\d+$/.test(rawPort) ? Number(rawPort) : Number.NaN;
    if (!Number.isInteger(numericPort) || numericPort < 0 || numericPort > 65535) {
      error(`Invalid --port value "${parsed.values.port}". Provide an integer between 0 and 65535.`);
      return 1;
    }
    const port = parsed.values.smoke ? 0 : numericPort;
    const host = parsed.values.host ?? '127.0.0.1';
    const artifactStats = measureDirStats(artifactDir);

    if (parsed.values['dry-run']) {
      if (parsed.values.json) {
        log(JSON.stringify({ mode: 'dry-run', host, port, artifactDir, ...artifactStats }, null, 2));
      } else {
        log(`[dry-run] preview: http://${formatUrlBaseHost(host)}:${port} serving ${artifactDir} (${artifactStats.files} file(s), ${artifactStats.bytes} bytes)`);
      }
      return 0;
    }

    const server = http.createServer((req, res) => {
      const method = (req.method ?? 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, {
          allow: 'GET, HEAD',
          'content-type': 'application/json; charset=utf-8',
          'x-content-type-options': 'nosniff',
        });
        res.end(JSON.stringify({ error: 'Method Not Allowed', allow: ['GET', 'HEAD'] }));
        return;
      }
      let reqUrl: URL;
      try {
        reqUrl = new URL(req.url ?? '/', `http://${formatUrlBaseHost(host)}`);
      } catch {
        res.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
        res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Invalid request URL' }));
        return;
      }
      try {
        const decodedPath = decodeSafeRequestPath(reqUrl.pathname);
        let relPath = decodedPath.replace(/^\/+/, '');
        if (!relPath) {
          relPath = fs.existsSync(path.join(artifactDir, 'index.html'))
            ? 'index.html'
            : fs.existsSync(path.join(artifactDir, 'manifest.json'))
            ? 'manifest.json'
            : 'index.html';
        }
        const safe = resolveSafePath(artifactDir, relPath);
        let filePath = safe.resolvedPath;
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
          filePath = path.join(filePath, 'index.html');
        }
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          res.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
          res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Not Found', path: reqUrl.pathname }));
          return;
        }
        const realFile = assertRealPathInsideRoot(artifactDir, filePath);
        const body = fs.readFileSync(realFile);
        const hash = crypto.createHash('sha1').update(body).digest('hex').slice(0, 16);
        const etag = `W/"${body.length}-${hash}"`;
        const rawIfNoneMatch = req.headers['if-none-match'];
        const ifNoneMatchHeader = Array.isArray(rawIfNoneMatch) ? rawIfNoneMatch.join(',') : (rawIfNoneMatch ?? '');
        const etagMatched = matchesIfNoneMatch(ifNoneMatchHeader, etag);
        const lowerRel = relPath.toLowerCase();
        const headers: Record<string, string> = {
          'content-type': inferAssetMimeType(filePath),
          'content-length': String(body.length),
          'cache-control': lowerRel === 'manifest.json' || lowerRel.endsWith('.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
          etag,
          'x-content-type-options': 'nosniff',
          'x-frame-options': 'SAMEORIGIN',
          'referrer-policy': 'strict-origin-when-cross-origin',
          'cross-origin-opener-policy': 'same-origin',
        };
        if (etagMatched) {
          const notModifiedHeaders = { ...headers };
          delete notModifiedHeaders['content-length'];
          res.writeHead(304, notModifiedHeaders);
          res.end();
          return;
        }
        res.writeHead(200, headers);
        res.end(method === 'HEAD' ? undefined : body);
      } catch {
        res.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
        res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Invalid asset path' }));
      }
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => resolve());
    });
    const addr = server.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    const baseUrl = `http://${formatUrlBaseHost(host)}:${boundPort}`;

    if (parsed.values.smoke) {
      try {
        const probeResp = await fetch(`${baseUrl}/`);
        const text = await probeResp.text();
        const contentType = probeResp.headers.get('content-type') ?? '';
        const etag = probeResp.headers.get('etag');
        const noSniff = probeResp.headers.get('x-content-type-options') === 'nosniff';
        const frameOpt = probeResp.headers.get('x-frame-options') === 'SAMEORIGIN';
        const referrerPolicy = probeResp.headers.get('referrer-policy') === 'strict-origin-when-cross-origin';
        const coop = probeResp.headers.get('cross-origin-opener-policy') === 'same-origin';
        const headersOk = noSniff && frameOpt && referrerPolicy && coop;
        let conditionalNotModified = false;
        if (etag) {
          const strongToken = etag.replace(/^W\//, '');
          const condResp = await fetch(`${baseUrl}/`, {
            headers: { 'if-none-match': `"stale-etag", ${strongToken}` },
          });
          conditionalNotModified = condResp.status === 304 && !condResp.headers.has('content-length');
          await condResp.text();
        }
        const smokePassed =
          probeResp.ok && text.length > 0 && contentType.length > 0 && headersOk && conditionalNotModified;
        if (parsed.values.json) {
          log(
            JSON.stringify(
              {
                mode: 'smoke',
                url: baseUrl,
                status: probeResp.status,
                contentType,
                etag,
                conditionalNotModified,
                securityHeaders: {
                  xContentTypeOptions: noSniff,
                  xFrameOptions: frameOpt,
                  referrerPolicy,
                  crossOriginOpenerPolicy: coop,
                },
                bytes: text.length,
                passed: smokePassed,
              },
              null,
              2
            )
          );
        } else {
          log(
            `Valdevra Preview Smoke (${baseUrl}): status=${probeResp.status} bytes=${text.length} headers=${headersOk ? 'ok' : 'missing'} conditional304=${conditionalNotModified ? 'ok' : 'fail'}`
          );
        }
        return smokePassed ? 0 : 1;
      } finally {
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeIdleConnections?.();
        });
      }
    }

    log(`Valdevra Preview listening at ${baseUrl} (serving ${artifactDir})`);
    await new Promise<void>((resolve) => {
      const shutdown = () => {
        server.close(() => resolve());
        server.closeIdleConnections?.();
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    });
    return 0;
  }

  if (command === 'build') {
    const buildOptions = {
      target: { type: 'string', default: 'client' },
      minify: { type: 'boolean', default: true },
      out: { type: 'string' },
      'compile-only': { type: 'boolean', default: false },
      dual: { type: 'boolean', default: false },
      define: { type: 'string', multiple: true },
      alias: { type: 'string', multiple: true },
      'tree-shake': { type: 'boolean', default: false },
      'no-shared-chunks': { type: 'boolean', default: false },
      'strict-imports': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        target: string;
        minify: boolean;
        out?: string;
        'compile-only': boolean;
        dual: boolean;
        define?: string[];
        alias?: string[];
        'tree-shake': boolean;
        'no-shared-chunks': boolean;
        'strict-imports': boolean;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: buildOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const compilerTarget = normalizeCompilerTarget(parsed.values.target);
    if (!compilerTarget) {
      error(`Invalid --target value "${parsed.values.target}". Supported: client, server, node, edge.`);
      return 1;
    }

    for (const defFlag of parsed.values.define ?? []) {
      const eq = defFlag.indexOf('=');
      const defKey = eq > 0 ? defFlag.slice(0, eq).trim() : '';
      if (!defKey || UNSAFE_CLI_KEYS.has(defKey)) {
        error(`Invalid --define value "${defFlag}". Expected safe KEY=VALUE.`);
        return 1;
      }
    }
    for (const aliasFlag of parsed.values.alias ?? []) {
      const eq = aliasFlag.indexOf('=');
      const aliasKey = eq > 0 ? aliasFlag.slice(0, eq).trim() : '';
      if (!aliasKey || !aliasFlag.slice(eq + 1).trim() || UNSAFE_CLI_KEYS.has(aliasKey)) {
        error(`Invalid --alias value "${aliasFlag}". Expected safe ALIAS=TARGET.`);
        return 1;
      }
    }

    const aliases = loadProjectCompilerAliases(targetDir, parsed.values.alias);
    const define = parseCliDefineFlags(parsed.values.define);

    const sourceFiles = collectProjectSourceFiles(targetDir);
    const modules = sourceFiles.map((abs) => ({
      file: path.relative(targetDir, abs).replace(/\\/g, '/'),
      source: fs.readFileSync(abs, 'utf8'),
    }));

    const entryCandidate =
      modules.find((m) => m.file === 'src/main.ts' || m.file === 'src/main.tsx' || m.file === 'src/index.ts')?.file ??
      modules[0]?.file ??
      'src/index.ts';

    const commonCompileOpts = {
      entry: entryCandidate,
      modules,
      minify: parsed.values.minify,
      sourceMaps: true,
      define,
      aliases,
      treeShakeExports: parsed.values['tree-shake'] ? true : undefined,
      splitSharedChunks: !parsed.values['no-shared-chunks'],
      strictImports: parsed.values['strict-imports'],
    };

    const dualBuild = parsed.values.dual
      ? compileValdevraDualTarget({
          ...commonCompileOpts,
          serverTarget: compilerTarget === 'edge' ? 'edge' : 'server',
        })
      : null;

    const compiledProject = dualBuild
      ? dualBuild.client
      : compileValdevraProject({
          ...commonCompileOpts,
          target: compilerTarget,
        });

    const compilerErrors = compiledProject.manifest.diagnostics.filter((d) => d.severity === 'error');
    if (compilerErrors.length > 0) {
      if (parsed.values.json) {
        log(
          JSON.stringify(
            { ok: false, diagnostics: compiledProject.manifest.diagnostics, manifest: compiledProject.manifest },
            null,
            2
          )
        );
      } else {
        for (const diag of compilerErrors) {
          error(`[${diag.code}] ${diag.file}:${diag.line}:${diag.column} — ${diag.message}`);
        }
      }
      return 1;
    }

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

    if (dualBuild) {
      filesToWrite.push({
        path: 'dual.manifest.json',
        content:
          JSON.stringify(
            {
              clientEntry: dualBuild.client.manifest.entryChunk,
              serverEntry: dualBuild.server.manifest.entryChunk,
              sharedActionIds: dualBuild.sharedActionIds,
              islandChunks: dualBuild.islandChunks,
              ssrPreloadLinks: dualBuild.ssrPreloadLinks,
            },
            null,
            2
          ) + '\n',
      });
      filesToWrite.push({
        path: 'server/manifest.json',
        content: JSON.stringify(dualBuild.server.manifest, null, 2) + '\n',
      });
      for (const sAsset of dualBuild.server.assets) {
        filesToWrite.push({ path: `server/${sAsset.fileName}`, content: sAsset.code + '\n' });
      }
    }

    const writtenBuildFiles = writeScaffoldFiles(outDir, filesToWrite, true);

    if (parsed.values['compile-only'] || modules.length === 0) {
      if (parsed.values.json) {
        log(
          JSON.stringify(
            {
              manifest: compiledProject.manifest,
              ...(dualBuild
                ? {
                    serverManifest: dualBuild.server.manifest,
                    sharedActionIds: dualBuild.sharedActionIds,
                  }
                : {}),
              assetManifest,
              outDir,
              writtenBuildFiles,
            },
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

    const tscJs = findRuntimeToolFile(targetDir, ['node_modules', 'typescript', 'bin', 'tsc']);
    const cmd = tscJs ? process.execPath : 'tsc';
    const args = tscJs ? [tscJs, '--noEmit'] : ['--noEmit'];
    const result = spawnSync(cmd, args, {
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
    const inspectOptions = {
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { json: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: inspectOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const knownTargets = new Set<InspectTarget>([
      'all',
      'routes',
      'modules',
      'plugins',
      'capabilities',
      'ai',
      'config',
      'env',
      'deps',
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
    if (target === 'all' || target === 'config' || target === 'env') {
      log(
        `Config: app=${report.config.appName ?? report.config.packageName ?? 'unknown'} · target=${report.config.runtimeTarget ?? 'n/a'} · routing=${report.config.routingMode ?? 'n/a'} · file=${report.config.configFile ?? 'none'}`
      );
      log(
        `Env (${report.env.mode}): files=[${report.env.envFiles.join(', ') || 'none'}] · vars=${Object.keys(report.env.redactedVariables).length} · missingFromExample=${report.env.missingFromExample.length}`
      );
    }
    if (target === 'all' || target === 'deps') {
      log(
        `Dependencies: runtime=${report.deps.runtimeDependencies.length} · dev=${report.deps.devDependencies.length} · workspacePkgs=${report.deps.workspacePackages.length} · externalWorkspaceDeps=${report.deps.externalWorkspaceRuntimeDepCount} · cycles=${report.deps.circularChains.length} · undeclaredImports=${report.deps.undeclaredExternalImports.length}`
      );
      if (report.deps.workspaceProtocolLeaks.length > 0) {
        log(`  Workspace leaks: ${report.deps.workspaceProtocolLeaks.join(', ')}`);
      }
      if (report.deps.undeclaredExternalImports.length > 0) {
        log(`  Undeclared external imports: ${report.deps.undeclaredExternalImports.join(', ')}`);
      }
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
    const packageFloorOk = major > 20 || (major === 20 && minor >= 11);
    const rootEngineOk =
      (major === 20 && minor >= 19) ||
      major === 21 ||
      (major === 22 && minor >= 12) ||
      major >= 23;
    const nodeLabel = !packageFloorOk
      ? 'UNSUPPORTED: require >=20.11.0'
      : rootEngineOk
      ? 'OK (matches root ^20.19.0 || >=22.12.0 & packages >=20.11.0)'
      : 'OK for packages (>=20.11.0); root Vite toolchain prefers ^20.19.0 || >=22.12.0';
    log(`Node.js: v${process.versions.node} (${nodeLabel})`);
    log(`Valdevra SDK: ${VALDEVRA_SDK_VERSION} (Release ${VALDEVRA_RELEASE})`);
    const report = await runUniversalCoreAudit('node');
    log(`Universal Pro Audit: ${report.passed}/${report.checks.length} checks passed in ${report.totalDurationMs}ms`);
    const inspectReport = inspectValdevraProject(cwd, 'all');
    const aiPkgsDir = path.join(cwd, 'packages');
    if (fs.existsSync(aiPkgsDir)) {
      const aiPackages = ['ai-core', 'ai-models', 'ai-agents', 'ai-memory', 'ai-protocols', 'ai-evals'];
      const present = aiPackages.filter((pkg) => fs.existsSync(path.join(aiPkgsDir, pkg, 'package.json')));
      log(`AI Platform Packages: ${present.length}/${aiPackages.length} workspace modules verified`);
      log(
        `Package Governance: ${inspectReport.deps.workspacePackages.length} workspace pkgs · ${inspectReport.deps.externalWorkspaceRuntimeDepCount} external runtime deps · ${inspectReport.deps.workspaceProtocolLeaks.length} workspace: leaks`
      );
    }
    log(
      `AI Static Scan: ${inspectReport.ai.agents.length} agents · ${inspectReport.ai.tools.length} tools · ${inspectReport.ai.workflows.length} workflows · ${inspectReport.ai.evals.length} evals · ${inspectReport.ai.protocols.length} protocols`
    );
    return packageFloorOk && report.failed === 0 ? 0 : 1;
  }

  if (command === 'create') {
    const createOptions = {
      target: { type: 'string', default: 'edge' },
      routing: { type: 'string', default: 'file-based' },
      port: { type: 'string', default: '3000' },
      out: { type: 'string' },
      force: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        target: string;
        routing: string;
        port: string;
        out?: string;
        force: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: createOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const rawName = parsed.positionals[0]?.trim();
    if (!rawName) {
      error('Missing project name. Example: valdevra create my-app --target node');
      return 1;
    }

    const rawTarget = parsed.values.target.trim().toLowerCase();
    if (rawTarget !== 'node' && rawTarget !== 'edge' && rawTarget !== 'static') {
      error(`Invalid --target value "${parsed.values.target}". Supported: node, edge, static.`);
      return 1;
    }
    const target: RuntimeTarget = rawTarget;

    const rawRouting = parsed.values.routing.trim().toLowerCase();
    if (rawRouting !== 'file-based' && rawRouting !== 'declarative') {
      error(`Invalid --routing value "${parsed.values.routing}". Supported: file-based, declarative.`);
      return 1;
    }
    const routing: RoutingMode = rawRouting;

    const port = parseDecimalIntInRange(parsed.values.port, 1, 65535);
    if (port === null) {
      error(`Invalid --port value "${parsed.values.port}". Provide an integer between 1 and 65535.`);
      return 1;
    }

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
    const devOptions = {
      port: { type: 'string' },
      host: { type: 'string', default: '127.0.0.1' },
      target: { type: 'string', default: 'client' },
      out: { type: 'string' },
      native: { type: 'boolean', default: false },
      debounce: { type: 'string', default: '40' },
      'dry-run': { type: 'boolean', default: false },
      smoke: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        port?: string;
        host: string;
        target: string;
        out?: string;
        native: boolean;
        debounce: string;
        'dry-run': boolean;
        smoke: boolean;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: devOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    let portNum = 3000;
    let port: string | undefined;
    if (parsed.values.port !== undefined) {
      const validPort = parseDecimalIntInRange(parsed.values.port, 1, 65535);
      if (validPort === null) {
        error(`Invalid --port value "${parsed.values.port}". Provide an integer between 1 and 65535.`);
        return 1;
      }
      portNum = validPort;
      port = String(validPort);
    }
    const compilerTarget = normalizeCompilerTarget(parsed.values.target);
    if (!compilerTarget) {
      error(`Invalid --target value "${parsed.values.target}". Supported: client, server, node, edge.`);
      return 1;
    }

    const parsedDebounce = parseDecimalIntInRange(parsed.values.debounce, 10, 60000);
    if (parsedDebounce === null) {
      error(`Invalid --debounce value "${parsed.values.debounce}". Provide an integer between 10 and 60000 milliseconds.`);
      return 1;
    }
    const debounceMs = parsedDebounce;
    const host = parsed.values.host ?? '127.0.0.1';
    const isDev = command === 'dev';

    const distServer = path.join(targetDir, 'dist', 'server.js');
    const tsServer = path.join(targetDir, 'server.ts');
    const tsxBin = path.join(targetDir, 'node_modules', '.bin', 'tsx');
    const viteBin = path.join(targetDir, 'node_modules', '.bin', 'vite');

    const hasExternalDevRunner = fs.existsSync(tsServer) || fs.existsSync(viteBin);
    const useNativeWatch =
      isDev && (parsed.values.native || parsed.values.smoke || !hasExternalDevRunner);

    if (useNativeWatch) {
      const outDir = parsed.values.out
        ? path.resolve(cwd, parsed.values.out)
        : path.join(targetDir, '.valdevra', 'dist');

      if (parsed.values['dry-run']) {
        const dryOut = {
          mode: 'native-watch-dry-run',
          host,
          port: portNum,
          target: compilerTarget,
          outDir,
          ssePath: '/__valdevra/hmr',
          cwd: targetDir,
        };
        if (parsed.values.json) {
          log(JSON.stringify(dryOut, null, 2));
        } else {
          log(
            `[dry-run] dev (native-watch): http://${formatUrlBaseHost(host)}:${portNum} sse=/__valdevra/hmr target=${compilerTarget} outDir=${outDir} (cwd=${targetDir})`
          );
        }
        return 0;
      }

      if (parsed.values.smoke) {
        const devHandle = await createValdevraDevServer({
          projectDir: targetDir,
          host,
          port: 0,
          target: compilerTarget,
          outDir,
          minify: false,
          watch: true,
          debounceMs,
          log: parsed.values.json ? () => {} : log,
          error,
        });
        try {
          const pageResp = await fetch(`${devHandle.url}/`);
          const html = await pageResp.text();
          const hasHmrScript = html.includes('data-valdevra-hmr="1"');

          const abortCtrl = new AbortController();
          const sseResp = await fetch(devHandle.sseUrl, {
            signal: abortCtrl.signal,
            headers: { accept: 'text/event-stream' },
          });
          const reader = sseResp.body?.getReader();
          const decoder = new TextDecoder();
          let sseText = '';
          if (reader) {
            let streamDone = false;
            let pendingRead: Promise<void> | null = null;
            const startRead = () => {
              if (!pendingRead && !streamDone) {
                pendingRead = reader
                  .read()
                  .then(({ value, done }) => {
                    if (done) streamDone = true;
                    else if (value) sseText += decoder.decode(value, { stream: true });
                  })
                  .catch(() => {
                    streamDone = true;
                  })
                  .finally(() => {
                    pendingRead = null;
                  });
              }
              return pendingRead;
            };
            try {
              await startRead();
              const update = devHandle.rebuild(['src/styles/smoke.css']);
              const deadline = Date.now() + 1500;
              while (!sseText.includes('event: css-update') && !streamDone && Date.now() < deadline) {
                const readPromise = startRead();
                if (!readPromise) break;
                let timer: ReturnType<typeof setTimeout> | null = null;
                await Promise.race([
                  readPromise,
                  new Promise<void>((r) => {
                    timer = setTimeout(r, 80);
                  }),
                ]);
                if (timer !== null) clearTimeout(timer);
              }
              const state = devHandle.getState();
              const summary = {
                mode: 'native-watch-smoke',
                url: devHandle.url,
                sseUrl: devHandle.sseUrl,
                htmlStatus: pageResp.status,
                hasHmrScript,
                sseStatus: sseResp.status,
                sseReceivedCssUpdate: sseText.includes('event: css-update'),
                revision: state.revision,
                rebuildKind: update.kind,
                chunks: update.manifest.chunks.length,
              };
              if (parsed.values.json) {
                log(JSON.stringify(summary, null, 2));
              } else {
                log(
                  `Valdevra Dev Smoke (${devHandle.url}): html=${pageResp.status} hmrScript=${hasHmrScript} sseCssUpdate=${summary.sseReceivedCssUpdate} rev=${state.revision}`
                );
              }
              return pageResp.ok && hasHmrScript && summary.sseReceivedCssUpdate ? 0 : 1;
            } finally {
              abortCtrl.abort();
              try {
                await reader.cancel().catch(() => {});
              } finally {
                reader.releaseLock?.();
              }
            }
          }
          return 1;
        } finally {
          await devHandle.stop();
        }
      }

      const devHandle = await createValdevraDevServer({
        projectDir: targetDir,
        host,
        port: portNum,
        target: compilerTarget,
        outDir,
        minify: false,
        watch: true,
        debounceMs,
        log,
        error,
      });
      await new Promise<void>((resolve) => {
        const shutdown = () => {
          void devHandle.stop().then(resolve);
        };
        process.once('SIGINT', shutdown);
        process.once('SIGTERM', shutdown);
      });
      return 0;
    }

    let spawnCmd = process.execPath;
    let spawnArgs: string[] = [];

    const ancestorTsxLoader = findRuntimeToolFile(targetDir, ['node_modules', 'tsx', 'dist', 'loader.mjs']);
    const supportsNativeTsStrip = nodeSupportsNativeTsStrip();

    if (isDev) {
      if (fs.existsSync(tsServer) && fs.existsSync(tsxBin)) {
        spawnCmd = tsxBin;
        spawnArgs = ['watch', tsServer];
      } else if (fs.existsSync(tsServer)) {
        spawnCmd = process.execPath;
        spawnArgs =
          !supportsNativeTsStrip && ancestorTsxLoader
            ? ['--import', pathToFileURL(ancestorTsxLoader).href, '--watch', tsServer]
            : ['--watch', tsServer];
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
        spawnArgs =
          !supportsNativeTsStrip && ancestorTsxLoader
            ? ['--import', pathToFileURL(ancestorTsxLoader).href, tsServer]
            : [tsServer];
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
    const migrateOptions = {
      dir: { type: 'string' },
      steps: { type: 'string', default: '1' },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        dir?: string;
        steps: string;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: migRest, allowPositionals: true, options: migrateOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const projectDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    let migDir: string;
    if (parsed.values.dir) {
      try {
        migDir = resolveSafePath(projectDir, parsed.values.dir).resolvedPath;
      } catch (err) {
        error(
          `Refusing unsafe migrations directory "${parsed.values.dir}": ${formatErrorMessage(err)}`
        );
        return 1;
      }
    } else {
      migDir = fs.existsSync(path.join(projectDir, 'migrations'))
        ? path.join(projectDir, 'migrations')
        : path.join(projectDir, 'src', 'migrations');
    }

    const stateDir = path.join(projectDir, '.valdevra');
    const stateFile = path.join(stateDir, 'migrations.json');

    const writeMigrationStateAtomic = (applied: MigrationEntry[]): void => {
      fs.mkdirSync(stateDir, { recursive: true });
      const tmpFile = path.join(
        stateDir,
        `.migrations.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
      );
      try {
        fs.writeFileSync(tmpFile, JSON.stringify({ applied }, null, 2) + '\n', 'utf8');
        fs.renameSync(tmpFile, stateFile);
      } catch (err) {
        try {
          if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
        } catch {
          // Ignore temp cleanup failures
        }
        throw err;
      }
    };

    interface MigrationEntry {
      version: number;
      name: string;
      file: string;
      checksum: string;
      appliedAt?: string;
    }

    const allDirFiles = fs.existsSync(migDir) ? fs.readdirSync(migDir) : [];
    const downFileSet = new Set(allDirFiles.filter((f) => /\.down\.sql$/i.test(f)));
    const sqlFiles = allDirFiles
      .filter((f) => /^\d+_.+\.sql$/i.test(f) && !/\.down\.sql$/i.test(f))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const discovered = sqlFiles.map((file) => {
      const m = file.match(/^(\d+)_(.+?)(?:\.up)?\.sql$/i);
      const version = m ? Number(m[1]) : 0;
      const name = m ? m[2] : file;
      const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex').slice(0, 16);
      const basePrefix = file.replace(/(?:\.up)?\.sql$/i, '');
      const downFile = `${basePrefix}.down.sql`;
      return { version, name, file, checksum, sql, hasDownSql: downFileSet.has(downFile), downFile };
    });

    const versionBuckets = new Map<number, string[]>();
    for (const d of discovered) {
      const bucket = versionBuckets.get(d.version) ?? [];
      bucket.push(d.file);
      versionBuckets.set(d.version, bucket);
    }
    const duplicateVersions = Array.from(versionBuckets.entries())
      .filter(([, files]) => files.length > 1)
      .map(([version, files]) => ({ version, files }));

    let appliedList: MigrationEntry[] = [];
    if (fs.existsSync(stateFile)) {
      try {
        const parsedState: unknown = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        const rawApplied =
          parsedState && typeof parsedState === 'object' && !Array.isArray(parsedState)
            ? (parsedState as { applied?: unknown }).applied
            : undefined;
        if (Array.isArray(rawApplied)) {
          appliedList = rawApplied.filter((entry): entry is MigrationEntry => {
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
            const rec = entry as Record<string, unknown>;
            return (
              typeof rec.version === 'number' &&
              Number.isSafeInteger(rec.version) &&
              rec.version >= 0 &&
              typeof rec.checksum === 'string'
            );
          });
        }
      } catch (err) {
        error(`Corrupt migrations state file "${stateFile}": ${formatErrorMessage(err)}`);
        return 1;
      }
    }
    const appliedByVersion = new Map(appliedList.map((e) => [e.version, e]));
    const discoveredByVersion = new Map(discovered.map((d) => [d.version, d]));
    const missingApplied = appliedList.filter((a) => !discoveredByVersion.has(a.version));

    if (action === 'status') {
      const entries = discovered.map((m) => {
        const prev = appliedByVersion.get(m.version);
        const dup = duplicateVersions.some((d) => d.version === m.version);
        const status = dup
          ? 'DUPLICATE'
          : prev
          ? prev.checksum === m.checksum
            ? 'APPLIED'
            : 'DRIFT'
          : 'PENDING';
        return {
          version: m.version,
          name: m.name,
          file: m.file,
          checksum: m.checksum,
          status,
          hasDownSql: m.hasDownSql,
        };
      });
      const missingEntries = missingApplied.map((a) => ({
        version: a.version,
        name: a.name,
        file: a.file,
        checksum: a.checksum,
        status: 'MISSING' as const,
        hasDownSql: false,
      }));
      const allEntries = [...entries, ...missingEntries];
      const hasConflict =
        duplicateVersions.length > 0 ||
        missingApplied.length > 0 ||
        entries.some((e) => e.status === 'DRIFT');

      if (parsed.values.json) {
        log(
          JSON.stringify(
            {
              action: 'status',
              migrationsDir: migDir,
              healthy: !hasConflict,
              duplicateVersions,
              missingApplied: missingEntries,
              migrations: allEntries,
            },
            null,
            2
          )
        );
        return 0;
      }
      if (allEntries.length === 0) {
        log(`No SQL migrations found in ${migDir}`);
        return 0;
      }
      for (const m of allEntries) {
        const downBadge = m.hasDownSql ? ' [down]' : '';
        log(`[${m.status}] ${String(m.version).padStart(4, '0')} ${m.name} (${m.checksum})${downBadge}`);
      }
      return 0;
    }

    if (action === 'up') {
      if (duplicateVersions.length > 0) {
        for (const dup of duplicateVersions) {
          error(
            `Duplicate migration version ${String(dup.version).padStart(4, '0')}: ${dup.files.join(', ')}`
          );
        }
        if (parsed.values.json) {
          log(
            JSON.stringify(
              { action: 'up', passed: false, duplicateVersions, applied: [] },
              null,
              2
            )
          );
        }
        return 1;
      }
      if (missingApplied.length > 0) {
        for (const missing of missingApplied) {
          error(
            `Applied migration ${String(missing.version).padStart(4, '0')} (${missing.file}) is missing from disk.`
          );
        }
        if (parsed.values.json) {
          log(
            JSON.stringify(
              { action: 'up', passed: false, missingApplied, applied: [] },
              null,
              2
            )
          );
        }
        return 1;
      }
      const drifted = discovered.filter((m) => {
        const prev = appliedByVersion.get(m.version);
        return Boolean(prev && prev.checksum !== m.checksum);
      });
      if (drifted.length > 0) {
        for (const d of drifted) {
          const prev = appliedByVersion.get(d.version)!;
          error(
            `Checksum drift detected on migration ${String(d.version).padStart(4, '0')} (${d.file}): applied=${prev.checksum}, disk=${d.checksum}`
          );
        }
        if (parsed.values.json) {
          log(
            JSON.stringify(
              {
                action: 'up',
                passed: false,
                drifted: drifted.map((d) => ({
                  version: d.version,
                  file: d.file,
                  expected: appliedByVersion.get(d.version)!.checksum,
                  actual: d.checksum,
                })),
                applied: [],
              },
              null,
              2
            )
          );
        }
        return 1;
      }
      const pending = discovered.filter((m) => !appliedByVersion.has(m.version));
      if (pending.length === 0) {
        if (parsed.values.json) {
          log(JSON.stringify({ action: 'up', passed: true, applied: [], message: 'All migrations are already up to date.' }, null, 2));
        } else {
          log('All migrations are already up to date.');
        }
        return 0;
      }
      // Validate ALL pending migrations before mutating state or logging any as applied
      const emptyPending = pending.filter((m) => !m.sql.trim());
      if (emptyPending.length > 0) {
        for (const empty of emptyPending) {
          error(`Migration "${empty.file}" is empty`);
        }
        if (parsed.values.json) {
          log(
            JSON.stringify(
              { action: 'up', passed: false, empty: emptyPending.map((e) => e.file), applied: [] },
              null,
              2
            )
          );
        }
        return 1;
      }
      const newlyApplied: MigrationEntry[] = [];
      for (const m of pending) {
        const entry: MigrationEntry = {
          version: m.version,
          name: m.name,
          file: m.file,
          checksum: m.checksum,
          appliedAt: new Date().toISOString(),
        };
        appliedList.push(entry);
        newlyApplied.push(entry);
      }
      writeMigrationStateAtomic(appliedList);
      if (parsed.values.json) {
        log(JSON.stringify({ action: 'up', passed: true, applied: newlyApplied }, null, 2));
      } else {
        for (const m of newlyApplied) {
          log(`Applied migration ${String(m.version).padStart(4, '0')} ${m.name} (${m.checksum})`);
        }
      }
      return 0;
    }

    // action === 'down'
    const rawSteps = parsed.values.steps.trim();
    const steps = /^\d+$/.test(rawSteps) ? Number(rawSteps) : Number.NaN;
    if (!Number.isInteger(steps) || steps < 1) {
      error(`Invalid --steps value "${parsed.values.steps}". Provide a positive integer.`);
      return 1;
    }
    if (appliedList.length === 0) {
      if (parsed.values.json) {
        log(JSON.stringify({ action: 'down', passed: true, reverted: [], message: 'No applied migrations to roll back.' }, null, 2));
      } else {
        log('No applied migrations to roll back.');
      }
      return 0;
    }
    const toRevert = appliedList.splice(-steps, steps).reverse();
    writeMigrationStateAtomic(appliedList);
    const revertedDetails = toRevert.map((m) => ({
      ...m,
      hasDownSql: discoveredByVersion.get(m.version)?.hasDownSql ?? false,
    }));
    if (parsed.values.json) {
      log(JSON.stringify({ action: 'down', passed: true, reverted: revertedDetails }, null, 2));
    } else {
      for (const m of revertedDetails) {
        log(`Reverted migration ${String(m.version).padStart(4, '0')} ${m.name}${m.hasDownSql ? ' [down]' : ''}`);
      }
    }
    return 0;
  }

  if (command === 'generate' || command === 'g') {
    try {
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      let revalidateSeconds: number | undefined;
      if (parsed.values.revalidate !== undefined) {
        const parsedRevalidate = parseDecimalIntInRange(parsed.values.revalidate, 1, 86_400_000);
        if (parsedRevalidate === null) {
          error(`Invalid --revalidate value "${parsed.values.revalidate}". Provide a positive integer (seconds).`);
          return 1;
        }
        revalidateSeconds = parsedRevalidate;
      }
      const scaffold = generateRouteScaffold({
        routeName,
        routePath: parsed.values.path,
        layout: parsed.values.layout,
        action: parsed.values.action,
        isr: parsed.values.isr,
        ...(revalidateSeconds !== undefined ? { revalidateSeconds } : {}),
        ...(parsed.values.group ? { group: parsed.values.group } : {}),
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      const rawMethod = (parsed.values.method ?? 'POST').trim().toUpperCase();
      if (
        rawMethod !== 'GET' &&
        rawMethod !== 'POST' &&
        rawMethod !== 'PUT' &&
        rawMethod !== 'PATCH' &&
        rawMethod !== 'DELETE'
      ) {
        error(`Invalid --method value "${parsed.values.method}". Supported: GET, POST, PUT, PATCH, DELETE.`);
        return 1;
      }
      const method = rawMethod;
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateApiScaffold({
        apiName,
        method,
        apiPath: parsed.values.path,
        authRequired: parsed.values.auth,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      const rawMode = parsed.values.mode.trim().toLowerCase();
      if (rawMode !== 'sequential' && rawMode !== 'parallel' && rawMode !== 'graph') {
        error(`Invalid --mode value "${parsed.values.mode}". Supported: sequential, parallel, graph.`);
        return 1;
      }
      const mode = rawMode;
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const scaffold = generateWorkflowScaffold({ workflowName, mode });
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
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
      writeAndReportScaffold(outDir, scaffold, log);
      return 0;
    }

    if (kind === 'module') {
      const parsed = parseArgs({
        args: genRest,
        allowPositionals: true,
        options: {
          deps: { type: 'string' },
          ver: { type: 'string' },
          out: { type: 'string' },
          core: { type: 'string' },
        },
      });
      const moduleName = parsed.positionals[0]?.trim();
      if (!moduleName) {
        error('Missing module name. Example: valdevra generate module telemetry-sync --deps core-config');
        return 1;
      }
      const outDir = path.resolve(cwd, parsed.values.out ?? '.');
      const dependencies = parsed.values.deps
        ? parsed.values.deps.split(',').map((d) => d.trim()).filter(Boolean)
        : undefined;
      const scaffold = generateModuleScaffold({
        moduleName,
        ...(parsed.values.ver ? { version: parsed.values.ver } : {}),
        dependencies,
        ...(parsed.values.core ? { coreImportPath: parsed.values.core } : {}),
      });
      writeAndReportScaffold(outDir, scaffold, log);
      return 0;
    }

    error(
      `Unknown generator "${kind ?? ''}". Supported: resource, route, module, component, view, form, i18n, api, schema, middleware, plugin, agent, tool, workflow, eval, mcp-server, graphql, rsc`
    );
    return 1;
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
  }

  if (command === 'init') {
    const initOptions = {
      name: { type: 'string' },
      target: { type: 'string', default: 'edge' },
      routing: { type: 'string', default: 'file-based' },
      port: { type: 'string', default: '3000' },
      force: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: {
        name?: string;
        target: string;
        routing: string;
        port: string;
        force: boolean;
        json: boolean;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: initOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const rawTarget = parsed.values.target.trim().toLowerCase();
    if (rawTarget !== 'node' && rawTarget !== 'edge' && rawTarget !== 'static') {
      error(`Invalid --target value "${parsed.values.target}". Supported: node, edge, static.`);
      return 1;
    }
    const target: RuntimeTarget = rawTarget;

    const rawRouting = parsed.values.routing.trim().toLowerCase();
    if (rawRouting !== 'file-based' && rawRouting !== 'declarative') {
      error(`Invalid --routing value "${parsed.values.routing}". Supported: file-based, declarative.`);
      return 1;
    }
    const routing: RoutingMode = rawRouting;

    const port = parseDecimalIntInRange(parsed.values.port, 1, 65535);
    if (port === null) {
      error(`Invalid --port value "${parsed.values.port}". Provide an integer between 1 and 65535.`);
      return 1;
    }

    const report = initValdevraProject(targetDir, {
      appName: parsed.values.name,
      target,
      routing,
      port,
      force: parsed.values.force,
    });

    if (parsed.values.json) {
      log(JSON.stringify(report, null, 2));
      return 0;
    }

    log(
      `Initialized Valdevra.js in ${report.rootDir} (app=${report.appName} target=${report.target} routing=${report.routing})`
    );
    for (const f of report.createdFiles) log(`  + ${f}`);
    for (const f of report.overwrittenFiles) log(`  ~ ${f} (overwritten)`);
    for (const f of report.skippedFiles) log(`  = ${f} (preserved existing)`);
    return 0;
  }

  if (command === 'format' || command === 'fmt') {
    const formatOptions = {
      write: { type: 'boolean', default: false },
      check: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { write: boolean; check: boolean; json: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: formatOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const writeMode = Boolean(parsed.values.write) && !parsed.values.check;
    let projectDir = cwd;
    let pathFilters: string[] | undefined;

    if (parsed.positionals.length === 1) {
      const candidate = path.resolve(cwd, parsed.positionals[0]);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        projectDir = candidate;
      } else {
        pathFilters = [parsed.positionals[0]];
      }
    } else if (parsed.positionals.length > 1) {
      pathFilters = parsed.positionals;
    }

    const report = formatValdevraProject(projectDir, {
      write: writeMode,
      ...(pathFilters ? { paths: pathFilters } : {}),
    });

    if (parsed.values.json) {
      log(JSON.stringify(report, null, 2));
      return report.passed ? 0 : 1;
    }

    const changedList = report.files.filter((f) => f.changed);
    if (report.mode === 'write') {
      log(
        `Valdevra Format (--write): ${report.filesChecked} file(s) checked, ${report.filesWritten} reformatted.`
      );
      for (const f of changedList) {
        log(`  formatted ${f.file} [${f.reasons.join(', ')}]`);
      }
      return 0;
    }

    log(
      `Valdevra Format (--check): ${report.filesChecked} file(s) checked, ${report.filesChanged} need formatting.`
    );
    for (const f of changedList) {
      log(`  needs-format ${f.file} [${f.reasons.join(', ')}]`);
    }
    return report.passed ? 0 : 1;
  }

  if (command === 'upgrade') {
    const upgradeOptions = {
      write: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { write: boolean; 'dry-run': boolean; json: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: upgradeOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const targetDir = path.resolve(cwd, parsed.positionals[0] ?? '.');
    const report = checkValdevraUpgrade(targetDir, {
      write: parsed.values.write,
      dryRun: parsed.values['dry-run'],
    });

    if (parsed.values.json) {
      log(JSON.stringify(report, null, 2));
      return 0;
    }

    log(
      `Valdevra Upgrade (${report.mode}) — release=${report.targetRelease} sdk=${report.targetSdkVersion} node=${report.currentNodeVersion}`
    );
    if (report.findings.length === 0) {
      log('  All inspected manifests and runtime checks match the current Valdevra release.');
    } else {
      for (const f of report.findings) {
        const appliedTag = f.applied ? ' [APPLIED]' : '';
        log(`  [${f.severity.toUpperCase()}] ${f.code}${appliedTag}: ${f.message}`);
      }
    }
    if (report.updatedFiles.length > 0) {
      log(`  Updated manifests: ${report.updatedFiles.join(', ')}`);
    }
    return 0;
  }

  if (command === 'docs') {
    const docsOptions = {
      list: { type: 'boolean', default: false },
      search: { type: 'string' },
      dir: { type: 'string' },
      json: { type: 'boolean', default: false },
    } as const;
    let parsed: {
      values: { list: boolean; search?: string; dir?: string; json: boolean };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: docsOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const projectDir = path.resolve(cwd, parsed.values.dir ?? '.');
    const requestedTopic = parsed.values.list ? undefined : parsed.positionals[0];
    const report = lookupValdevraDocs(projectDir, {
      topic: requestedTopic,
      search: parsed.values.search,
    });

    if (requestedTopic && !report.selectedTopic) {
      if (parsed.values.json) {
        log(JSON.stringify({ error: `Unknown docs topic "${requestedTopic}"`, availableTopics: report.topics.map((t) => t.id) }, null, 2));
      } else {
        error(
          `Unknown docs topic "${requestedTopic}". Available: ${report.topics.map((t) => t.id).join(', ')}`
        );
      }
      return 1;
    }

    if (parsed.values.json) {
      log(JSON.stringify(report, null, 2));
      return 0;
    }

    if (report.selectedTopic) {
      const t = report.selectedTopic;
      log(`${t.title} (${t.packageName})`);
      log(`Summary: ${t.summary}`);
      log(`Key exports: ${t.keyExports.join(', ')}`);
      log(`CLI commands: ${t.cliCommands.join(' | ')}`);
      if (t.docFile) log(`Local guide: ${t.docFile}`);
      log('Example:');
      log(t.example.trimEnd());
      return 0;
    }

    if (parsed.values.search) {
      log(`Valdevra Docs search "${parsed.values.search}" — ${report.topics.length} topic(s), ${report.matchedFiles.length} file(s):`);
    } else {
      log(`Valdevra Docs (${report.topics.length} topics):`);
    }
    for (const t of report.topics) {
      log(`  ${t.id.padEnd(10)} ${t.packageName.padEnd(24)} ${t.summary}`);
    }
    if (report.matchedFiles.length > 0 && parsed.values.search) {
      log(`Matched local docs: ${report.matchedFiles.join(', ')}`);
    }
    return 0;
  }

  if (command === 'deploy') {
    const deployOptions = {
      write: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      region: { type: 'string', default: 'iad' },
      'health-path': { type: 'string' },
      out: { type: 'string' },
    } as const;
    let parsed: {
      values: {
        write: boolean;
        'dry-run': boolean;
        json: boolean;
        region: string;
        'health-path'?: string;
        out?: string;
      };
      positionals: string[];
    };
    try {
      parsed = parseArgs({ args: rest, allowPositionals: true, options: deployOptions });
    } catch (err) {
      error(formatErrorMessage(err));
      return 1;
    }
    const rawHealthPath = parsed.values['health-path'];
    if (rawHealthPath !== undefined) {
      const trimmedHp = rawHealthPath.trim();
      const hpNormalized = trimmedHp.replace(/\/+/g, '/');
      const hpSegments = hpNormalized.slice(1).split('/');
      const hpValid =
        trimmedHp.length > 0 &&
        !/[\r\n"'`\\$\s?#]/.test(trimmedHp) &&
        hpNormalized.startsWith('/') &&
        (hpNormalized === '/' ||
          !hpSegments.some((seg) => !seg || seg === '.' || seg === '..' || !/^[A-Za-z0-9._-]+$/.test(seg)));
      if (!hpValid) {
        error(`Invalid --health-path value "${rawHealthPath}". Provide a safe path starting with "/" (e.g. /readyz).`);
        return 1;
      }
    }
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
      healthPath: parsed.values['health-path'],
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

export interface ValdevraDevServerOptions {
  projectDir: string;
  port?: number;
  host?: string;
  target?: CompilerTarget;
  outDir?: string;
  minify?: boolean;
  watch?: boolean;
  debounceMs?: number;
  log?: (line: string) => void;
  error?: (line: string) => void;
}

export interface ValdevraDevServerHandle {
  url: string;
  sseUrl: string;
  host: string;
  port: number;
  outDir: string;
  getState: () => {
    revision: number;
    lastUpdate: IncrementalCompileUpdate | null;
    sseClientCount: number;
    watchedDirCount: number;
  };
  rebuild: (changedPaths?: string[]) => IncrementalCompileUpdate;
  stop: () => Promise<void>;
}

export async function createValdevraDevServer(
  options: ValdevraDevServerOptions
): Promise<ValdevraDevServerHandle> {
  if (!isPlainRecord(options)) {
    throw new TypeError('createValdevraDevServer: options must be a plain object.');
  }
  const rootDir = assertProjectDir(options.projectDir);
  const host = typeof options.host === 'string' && options.host.trim() ? options.host.trim() : '127.0.0.1';
  if (/[\x00-\x1f\x7f]/.test(host)) {
    throw new TypeError('createValdevraDevServer: host must not contain control characters.');
  }
  const requestedPort =
    typeof options.port === 'number' &&
    Number.isInteger(options.port) &&
    options.port >= 0 &&
    options.port <= 65535
      ? options.port
      : 3000;
  const compilerTarget: CompilerTarget =
    typeof options.target === 'string'
      ? (normalizeCompilerTarget(options.target) ?? 'client')
      : 'client';
  if (typeof options.outDir === 'string' && /[\x00-\x1f\x7f]/.test(options.outDir)) {
    throw new TypeError('createValdevraDevServer: outDir must not contain control characters.');
  }
  const outDir =
    typeof options.outDir === 'string' && options.outDir.trim()
      ? path.resolve(rootDir, options.outDir)
      : path.join(rootDir, '.valdevra', 'dist');
  const publicDir = path.join(rootDir, 'public');
  const minify = Boolean(options.minify);
  const enableWatch = options.watch ?? true;
  const rawDebounce = Number(options.debounceMs ?? 40);
  const debounceMs = Math.max(10, Math.floor(Number.isFinite(rawDebounce) ? rawDebounce : 40));
  const log = typeof options.log === 'function' ? options.log : (() => {});
  const error = typeof options.error === 'function' ? options.error : (() => {});
  const ssePath = '/__valdevra/hmr';

  const sseClients = new Set<http.ServerResponse>();
  const watchers: fs.FSWatcher[] = [];
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingChanged = new Set<string>();
  let incremental: IncrementalCompiler | null = null;
  let lastUpdate: IncrementalCompileUpdate | null = null;

  function broadcastSse(event: string, data: Record<string, unknown>): void {
    const safeEvent = toSafeString(event).replace(/[\x00-\x1f\x7f]+/g, '') || 'message';
    let serializedData: string;
    try {
      serializedData = JSON.stringify(data);
    } catch {
      serializedData = '{}';
    }
    const frame = `event: ${safeEvent}\ndata: ${serializedData}\n\n`;
    for (const client of Array.from(sseClients)) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function collectScopedStyles(): {
    scopedStyleFiles: Array<{ path: string; content: string }>;
    assetManifest: ReturnType<typeof buildAssetManifest>;
  } {
    const assetInputs: AssetInputEntry[] = [];
    const scopedStyleFiles: Array<{ path: string; content: string }> = [];
    const walkCss = (dir: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (INSPECT_SKIP_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkCss(full);
        else if (entry.isFile() && /\.css$/i.test(entry.name)) {
          let rawCss: string;
          try {
            rawCss = fs.readFileSync(full, 'utf8');
          } catch {
            continue;
          }
          const rel = path.relative(rootDir, full).replace(/\\/g, '/');
          const scoped = scopeCss(rawCss, rel, { minify });
          scopedStyleFiles.push({
            path: `styles/${rel.replace(/\//g, '_')}`,
            content: scoped.css + '\n',
          });
          assetInputs.push({ path: rel, content: scoped.css, preload: true, preloadAs: 'style' });
        }
      }
    };
    walkCss(rootDir);
    return { scopedStyleFiles, assetManifest: buildAssetManifest(assetInputs) };
  }

  function rebuild(explicitChangedPaths?: string[]): IncrementalCompileUpdate {
    const sourceFiles = collectProjectSourceFiles(rootDir);
    const modules: Array<{ file: string; source: string }> = [];
    for (const abs of sourceFiles) {
      try {
        modules.push({
          file: path.relative(rootDir, abs).replace(/\\/g, '/'),
          source: fs.readFileSync(abs, 'utf8'),
        });
      } catch {
        // Skip unreadable or concurrently deleted source files during watch rebuild
      }
    }
    const entryCandidate =
      modules.find((m) => m.file === 'src/main.ts' || m.file === 'src/main.tsx' || m.file === 'src/index.ts')?.file ??
      modules[0]?.file ??
      'src/index.ts';

    const isInitial = incremental === null;
    if (!incremental) {
      incremental = createIncrementalCompiler({
        entry: entryCandidate,
        modules,
        target: compilerTarget,
        minify,
        sourceMaps: true,
        aliases: loadProjectCompilerAliases(rootDir),
      });
    }

    let update = isInitial ? incremental.compile() : incremental.syncModules(modules);

    // Preserve non-JS asset change semantics (e.g. CSS-only or HTML-only edits)
    if (!isInitial && Array.isArray(explicitChangedPaths) && explicitChangedPaths.length > 0) {
      const normalizedExplicit = explicitChangedPaths
        .filter((p): p is string => typeof p === 'string' && p.length > 0)
        .map((p) => p.replace(/\\/g, '/'));
      const mergedChanged = Array.from(new Set([...update.changedFiles, ...normalizedExplicit]));
      const cssOnly =
        mergedChanged.length > 0 &&
        update.removedFiles.length === 0 &&
        mergedChanged.every((f) => /\.css$/i.test(f));
      update = {
        ...update,
        changedFiles: mergedChanged,
        kind:
          update.errorCount > 0
            ? 'error'
            : cssOnly
            ? 'css-update'
            : mergedChanged.some((f) => /\.html?$/i.test(f))
            ? 'full-reload'
            : update.kind,
      };
    }

    const { scopedStyleFiles, assetManifest } = collectScopedStyles();
    const filesToWrite: Array<{ path: string; content: string }> = [
      {
        path: 'manifest.json',
        content: JSON.stringify(update.manifest, null, 2) + '\n',
      },
      {
        path: 'assets.manifest.json',
        content: JSON.stringify(assetManifest, null, 2) + '\n',
      },
      ...scopedStyleFiles,
      ...update.assets.map((asset) => ({
        path: asset.fileName,
        content: asset.code + '\n',
      })),
      ...update.assets
        .filter((asset) => asset.sourceMap !== null)
        .map((asset) => ({
          path: `${asset.fileName}.map`,
          content: JSON.stringify(asset.sourceMap) + '\n',
        })),
    ];
    writeScaffoldFiles(outDir, filesToWrite, true);
    lastUpdate = update;

    if (!isInitial) {
      if (update.errorCount > 0) {
        const msg = update.diagnostics
          .filter((d) => d.severity === 'error')
          .map((d) => `${d.file}:${d.line}:${d.column} [${d.code}] ${d.message}`)
          .join('\n');
        error(`Valdevra Dev Error (rev ${update.revision}):\n${msg}`);
        broadcastSse('error-overlay', {
          revision: update.revision,
          message: msg,
          diagnostics: update.diagnostics,
        });
      } else if (update.kind === 'css-update') {
        log(`Valdevra Dev CSS Update (rev ${update.revision}, ${update.durationMs}ms): ${update.changedFiles.join(', ')}`);
        broadcastSse('overlay-clear', { revision: update.revision });
        broadcastSse('css-update', {
          revision: update.revision,
          changedFiles: update.changedFiles,
          durationMs: update.durationMs,
        });
      } else {
        log(`Valdevra Dev Rebuild (rev ${update.revision}, ${update.durationMs}ms, cacheHits=${update.cacheStats.hits}): ${update.changedFiles.join(', ') || 'sync'}`);
        broadcastSse('overlay-clear', { revision: update.revision });
        broadcastSse('reload', {
          revision: update.revision,
          kind: update.kind,
          changedFiles: update.changedFiles,
          removedFiles: update.removedFiles,
          durationMs: update.durationMs,
        });
      }
    }

    return update;
  }

  // Initial compilation pass
  const initialUpdate = rebuild();

  function isHiddenOrBlockedPath(relPath: string): boolean {
    const segments = relPath.replace(/\\/g, '/').split('/').filter(Boolean);
    return segments.some((seg) => seg.startsWith('.') || seg === 'node_modules');
  }

  function renderFallbackDevHtml(): string {
    const current = lastUpdate ?? initialUpdate;
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const entryHref = `/${current.manifest.entryChunk}`;
    return [
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8" />',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      '<title>Valdevra Native Dev Server</title>',
      '</head>',
      '<body>',
      '<main id="app">',
      `<h1>Valdevra Native Dev Server</h1>`,
      `<p>Entry: <code>${esc(current.manifest.entry)}</code> · Revision ${current.revision}</p>`,
      '</main>',
      `<script type="module" src="${esc(entryHref)}"></script>`,
      '</body>',
      '</html>',
    ].join('\n');
  }

  const server = http.createServer((req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    let reqUrl: URL;
    try {
      reqUrl = new URL(req.url ?? '/', `http://${formatUrlBaseHost(host)}`);
    } catch {
      res.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
      res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Invalid request URL' }));
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, {
        allow: 'GET, HEAD',
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff',
      });
      res.end(JSON.stringify({ error: 'Method Not Allowed', allow: ['GET', 'HEAD'] }));
      return;
    }

    if (reqUrl.pathname === ssePath) {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-content-type-options': 'nosniff',
      });
      if (method === 'HEAD') {
        res.end();
        return;
      }
      sseClients.add(res);
      const cleanup = () => {
        sseClients.delete(res);
      };
      req.on('close', cleanup);
      res.on('close', cleanup);
      res.write(
        `event: connected\ndata: ${JSON.stringify({ revision: lastUpdate?.revision ?? 1 })}\n\n`
      );
      return;
    }

    if (reqUrl.pathname === '/__valdevra/status') {
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(
        method === 'HEAD'
          ? undefined
          : JSON.stringify({
              revision: lastUpdate?.revision ?? 1,
              lastUpdate: lastUpdate
                ? {
                    revision: lastUpdate.revision,
                    kind: lastUpdate.kind,
                    changedFiles: lastUpdate.changedFiles,
                    removedFiles: lastUpdate.removedFiles,
                    errorCount: lastUpdate.errorCount,
                    warningCount: lastUpdate.warningCount,
                    durationMs: lastUpdate.durationMs,
                    cacheStats: lastUpdate.cacheStats,
                  }
                : null,
              sseClientCount: sseClients.size,
              outDir,
            })
      );
      return;
    }

    let decodedPath: string;
    try {
      decodedPath = decodeSafeRequestPath(reqUrl.pathname);
    } catch {
      res.writeHead(400, {
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff',
      });
      res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Invalid asset path' }));
      return;
    }

    let relPath = decodedPath.replace(/^\/+/, '');
    if (!relPath) {
      relPath = 'index.html';
    }
    if (isHiddenOrBlockedPath(relPath)) {
      res.writeHead(404, {
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff',
      });
      res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Not Found' }));
      return;
    }

    const searchRoots = [outDir, ...(fs.existsSync(publicDir) ? [publicDir] : []), rootDir];
    let resolvedFilePath: string | null = null;

    for (const baseRoot of searchRoots) {
      try {
        const safe = resolveSafePath(baseRoot, relPath);
        let candidate = safe.resolvedPath;
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          candidate = path.join(candidate, 'index.html');
        }
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          resolvedFilePath = assertRealPathInsideRoot(baseRoot, candidate);
          break;
        }
      } catch {
        res.writeHead(400, {
          'content-type': 'application/json; charset=utf-8',
          'x-content-type-options': 'nosniff',
        });
        res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Invalid asset path' }));
        return;
      }
    }

    if (!resolvedFilePath && relPath === 'index.html') {
      const html = injectLiveReloadHtml(renderFallbackDevHtml(), { ssePath });
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(method === 'HEAD' ? undefined : html);
      return;
    }

    if (!resolvedFilePath) {
      res.writeHead(404, {
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff',
      });
      res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Not Found', path: reqUrl.pathname }));
      return;
    }

    const mimeType = inferAssetMimeType(resolvedFilePath);
    if (mimeType.startsWith('text/html')) {
      let rawHtml: string;
      try {
        rawHtml = fs.readFileSync(resolvedFilePath, 'utf8');
      } catch {
        res.writeHead(404, {
          'content-type': 'application/json; charset=utf-8',
          'x-content-type-options': 'nosniff',
        });
        res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Not Found', path: reqUrl.pathname }));
        return;
      }
      const injected = injectLiveReloadHtml(rawHtml, { ssePath });
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(method === 'HEAD' ? undefined : injected);
      return;
    }

    let body: Buffer;
    try {
      body = fs.readFileSync(resolvedFilePath);
    } catch {
      res.writeHead(404, {
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff',
      });
      res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Not Found', path: reqUrl.pathname }));
      return;
    }
    res.writeHead(200, {
      'content-type': mimeType,
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    res.end(method === 'HEAD' ? undefined : body);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => resolve());
  });

  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr ? addr.port : requestedPort;
  const baseUrl = `http://${formatUrlBaseHost(host)}:${boundPort}`;

  if (enableWatch) {
    const queueFileChange = (relOrAbs: string) => {
      const rel = path.isAbsolute(relOrAbs)
        ? path.relative(rootDir, relOrAbs).replace(/\\/g, '/')
        : relOrAbs.replace(/\\/g, '/');
      if (!rel || isHiddenOrBlockedPath(rel)) return;
      const topDir = rel.split('/')[0];
      if (INSPECT_SKIP_DIRS.has(topDir)) return;
      if (!/\.(?:ts|tsx|mts|js|mjs|css|html?)$/i.test(rel)) return;
      pendingChanged.add(rel);
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const changedList = Array.from(pendingChanged);
        pendingChanged.clear();
        debounceTimer = null;
        if (changedList.length > 0) {
          rebuild(changedList);
        }
      }, debounceMs);
    };

    try {
      const watcher = fs.watch(rootDir, { recursive: true }, (_eventType, filename) => {
        const safeName = filename ? toSafeString(filename) : '';
        if (safeName) queueFileChange(safeName);
      });
      watchers.push(watcher);
    } catch {
      const watchDirs: string[] = [];
      const walkDirs = (dir: string) => {
        watchDirs.push(dir);
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          if (!entry.isDirectory() || INSPECT_SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) {
            continue;
          }
          walkDirs(path.join(dir, entry.name));
        }
      };
      walkDirs(rootDir);
      for (const dir of watchDirs) {
        try {
          const w = fs.watch(dir, (_ev, filename) => {
            const safeName = filename ? toSafeString(filename) : '';
            if (safeName) queueFileChange(path.join(dir, safeName));
          });
          watchers.push(w);
        } catch {
          // Ignore directories that cannot be watched on constrained filesystems
        }
      }
    }
  }

  log(
    `Valdevra Native Dev Server listening at ${baseUrl} (SSE live reload: ${baseUrl}${ssePath}, chunks=${initialUpdate.manifest.chunks.length})`
  );

  async function stop(): Promise<void> {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    for (const w of watchers) {
      try {
        w.close();
      } catch {
        // ignore close failure
      }
    }
    watchers.length = 0;
    for (const client of Array.from(sseClients)) {
      try {
        client.end();
      } catch {
        // ignore client end error
      }
    }
    sseClients.clear();
    if (typeof (server as { closeAllConnections?: () => void }).closeAllConnections === 'function') {
      (server as { closeAllConnections: () => void }).closeAllConnections();
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }

  return {
    url: baseUrl,
    sseUrl: `${baseUrl}${ssePath}`,
    host,
    port: boundPort,
    outDir,
    getState: () => ({
      revision: lastUpdate?.revision ?? initialUpdate.revision,
      lastUpdate,
      sseClientCount: sseClients.size,
      watchedDirCount: watchers.length,
    }),
    rebuild,
    stop,
  };
}

