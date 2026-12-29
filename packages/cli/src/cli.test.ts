import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeValdevraProject,
  checkValdevraUpgrade,
  createValdevraDevServer,
  formatValdevraProject,
  initValdevraProject,
  inspectValdevraCache,
  inspectValdevraProject,
  lintValdevraProject,
  lookupValdevraDocs,
  runValdevraCli,
} from './index.ts';
import { VALDEVRA_RELEASE } from '../../../src/valdevra/runtime.ts';
import * as codegen from '../../../src/valdevra/codegen.ts';
import { defineConfig, generateProjectFiles } from '../../../src/valdevra/config.ts';
import { timingSafeEqualBytes, toBase64Url, toHex } from '../../../src/valdevra/cryptoInternals.ts';
import { generateDeployBundle, type DeployPlatform } from '../../../src/valdevra/deployers.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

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
    assert.ok(logs.some((l) => l.includes(`valdevra ${VALDEVRA_RELEASE}`)));

    const docCode = await runValdevraCli(['doctor'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(docCode, 0);
    assert.ok(logs.some((l) => l.includes('Universal Pro Audit: 15/15')));

    const createCode = await runValdevraCli(
      ['create', 'acme-api', '--target', 'node', '--port', '4000'],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(createCode, 0);
    const projectDir = path.join(tmpRoot, 'acme-api');
    assert.ok(fs.existsSync(path.join(projectDir, 'package.json')));
    assert.ok(fs.existsSync(path.join(projectDir, 'server.ts')));
    const starterPackage = JSON.parse(fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8')) as {
      engines: { node: string };
    };
    assert.equal(starterPackage.engines.node, '>=22.18.0');
    assert.match(fs.readFileSync(path.join(projectDir, 'README.md'), 'utf8'), /Quick Start \(Node\.js 22\.18\+\)/);
    const starterCore = fs.readFileSync(path.join(projectDir, 'src/lib/valdevra-core.ts'), 'utf8');
    assert.match(starterCore, /closeIdleConnections\?\.\(\)/);
    assert.match(starterCore, /closeAllConnections\?\.\(\)/);
    const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
    if (nodeMajor >= 24 || (nodeMajor === 23 && nodeMinor >= 6) || (nodeMajor === 22 && nodeMinor >= 18)) {
      const childEnv = Object.fromEntries(
        Object.entries(process.env).filter(([k]) => !k.startsWith('NODE_TEST'))
      );
      const isBunRuntime = Boolean((process.versions as Record<string, unknown>).bun);
      const nativeTestOut = execFileSync(
        process.execPath,
        [isBunRuntime ? 'test' : '--test', 'src/app.test.ts'],
        {
          cwd: projectDir,
          env: childEnv,
          encoding: 'utf8',
        }
      );
      if (isBunRuntime) {
        // Bun writes test summary to stderr/stdout depending on version; exit 0 already verified test ran
        assert.ok(nativeTestOut !== undefined);
      } else {
        assert.match(nativeTestOut, /portable Edge Fetch and health endpoint work offline/);
        assert.match(nativeTestOut, /# pass 1/);
      }
    }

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
    assert.ok(logs.some((l) => l.includes('Public Package: valdevra')));
    assert.ok(logs.some((l) => l.includes('Internal Workspaces (private): @valdevra/types')));

    const testLogs: string[] = [];
    const testErrors: string[] = [];
    const testCode = await runValdevraCli(
      ['test', projectDir, 'src/app.test.ts', 'src/tests/ticket.test.ts'],
      {
        cwd: tmpRoot,
        log: (l) => testLogs.push(l),
        error: (e) => {
          testErrors.push(e);
          errors.push(e);
        },
      }
    );
    assert.equal(testCode, 0);
    assert.ok([...testLogs, ...testErrors].some((l) => l.includes('Ticket repository CRUD')));

    const genRoute = await runValdevraCli(
      ['generate', 'route', 'billing', '--path', '/billing', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genRoute, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/routes/billing.ts')));

    const genComp = await runValdevraCli(
      ['generate', 'component', 'MetricsCard', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genComp, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/components/MetricsCard.tsx')));

    const genApi = await runValdevraCli(
      ['generate', 'api', 'webhook', '--method', 'POST', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genApi, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/routes/api/webhook.ts')));

    const genSchema = await runValdevraCli(
      ['generate', 'schema', 'user-profile', '--fields', 'email:string,age:number', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genSchema, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/schemas/user-profile.schema.ts')));

    const genMw = await runValdevraCli(
      ['generate', 'middleware', 'request-audit', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genMw, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/middleware/request-audit.ts')));

    // Migration lifecycle checks
    const migDir = path.join(projectDir, 'migrations');
    fs.mkdirSync(migDir, { recursive: true });
    fs.writeFileSync(path.join(migDir, '0001_init.sql'), 'CREATE TABLE users (id TEXT PRIMARY KEY);\n', 'utf8');
    fs.writeFileSync(path.join(migDir, '0002_audit.sql'), 'CREATE TABLE audits (id TEXT PRIMARY KEY);\n', 'utf8');

    const migStatus = await runValdevraCli(['migrate', 'status', projectDir], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(migStatus, 0);
    assert.ok(logs.some((l) => l.includes('[PENDING] 0001 init')));

    const migUp = await runValdevraCli(['migrate', 'up', projectDir], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(migUp, 0);
    assert.ok(logs.some((l) => l.includes('Applied migration 0002 audit')));

    const migDown = await runValdevraCli(['migrate', 'down', projectDir, '--steps', '1'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(migDown, 0);
    assert.ok(logs.some((l) => l.includes('Reverted migration 0002 audit')));

    // Dry-run checks for dev and start
    const devDry = await runValdevraCli(['dev', projectDir, '--port', '4100', '--dry-run'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(devDry, 0);
    assert.ok(logs.some((l) => l.includes('[dry-run] dev:') && l.includes('PORT=4100')));

    const startDry = await runValdevraCli(['start', projectDir, '--port', '4100', '--dry-run'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(startDry, 0);
    assert.ok(logs.some((l) => l.includes('[dry-run] start:') && l.includes('NODE_ENV=production')));

    const inspectJsonLogs: string[] = [];
    const inspectCode = await runValdevraCli(['inspect', 'all', projectDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => inspectJsonLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(inspectCode, 0);
    const parsedInspect = JSON.parse(inspectJsonLogs.join('\n')) as {
      config: { appName?: string; runtimeTarget?: string };
      routes: Array<{ path: string; method: string }>;
      plugins: Array<{ id: string }>;
    };
    assert.equal(parsedInspect.config.appName, 'acme-api');
    assert.equal(parsedInspect.config.runtimeTarget, 'node');
    assert.ok(parsedInspect.routes.some((r) => r.path.includes('ticket') || r.path.includes('webhook')));
    assert.ok(parsedInspect.plugins.some((p) => p.id === 'audit-trail'));

    const inspectRoutesCode = await runValdevraCli(['inspect', 'routes', projectDir], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(inspectRoutesCode, 0);
    assert.ok(logs.some((l) => l.includes('Valdevra Inspect (routes)')));

    const helpCode = await runValdevraCli(['--help'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(helpCode, 0);
    assert.ok(
      logs.some(
        (l) =>
          l.includes('lint [dir]') &&
          l.includes('build [dir]') &&
          l.includes('inspect [kind] [dir]') &&
          l.includes('migrate <action>') &&
          l.includes('dev [dir]')
      )
    );

    const badCode = await runValdevraCli(['nonexistent'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(badCode, 1);
    assert.ok(errors.some((e) => e.includes('Unknown command')));

    // Phase 9 AI Platform CLI generators & inspect ai
    const genAgent = await runValdevraCli(
      ['generate', 'agent', 'billing-helper', '--model', 'openai:gpt-4o-mini', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genAgent, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/agents/billing-helper.agent.ts')));
    assert.ok(fs.existsSync(path.join(projectDir, 'src/tests/billing-helper.agent.test.ts')));
    const agentSrc = fs.readFileSync(path.join(projectDir, 'src/agents/billing-helper.agent.ts'), 'utf8');
    const agentTestSrc = fs.readFileSync(path.join(projectDir, 'src/tests/billing-helper.agent.test.ts'), 'utf8');
    assert.match(agentSrc, /from '@valdevra\/ai-core'/);
    assert.doesNotMatch(agentSrc, /@valdevra\/ai-models/);
    assert.match(agentTestSrc, /createMockModel[\s\S]*from '@valdevra\/ai-core'/);
    assert.doesNotMatch(agentTestSrc, /@valdevra\/ai-models/);

    const genTool = await runValdevraCli(
      ['generate', 'tool', 'issue-refund', '--fields', 'invoiceId:string,amount:number', '--approval', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genTool, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/tools/issue-refund.tool.ts')));
    const toolTestSrc = fs.readFileSync(path.join(projectDir, 'src/tests/issue-refund.tool.test.ts'), 'utf8');
    assert.match(toolTestSrc, /type AiToolContext/);
    assert.doesNotMatch(toolTestSrc, /createToolContext/);

    const genWorkflow = await runValdevraCli(
      ['generate', 'workflow', 'release-check', '--mode', 'graph', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genWorkflow, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/workflows/release-check.workflow.ts')));
    const workflowSrc = fs.readFileSync(path.join(projectDir, 'src/workflows/release-check.workflow.ts'), 'utf8');
    const workflowTestSrc = fs.readFileSync(path.join(projectDir, 'src/tests/release-check.workflow.test.ts'), 'utf8');
    assert.match(workflowSrc, /import type \{ AiModelAdapter \} from '@valdevra\/ai-core'/);
    assert.match(workflowSrc, /dependsOn:\s*\['triage'\]/);
    assert.doesNotMatch(workflowSrc, /entryNode:|edges:/);
    assert.doesNotMatch(workflowSrc, /@valdevra\/ai-models/);
    assert.match(workflowTestSrc, /createMockModel[\s\S]*from '@valdevra\/ai-core'/);
    assert.doesNotMatch(workflowTestSrc, /@valdevra\/ai-models/);

    const genEval = await runValdevraCli(
      ['generate', 'eval', 'support-suite', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genEval, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/evals/support-suite.eval.ts')));
    const evalTestSrc = fs.readFileSync(path.join(projectDir, 'src/tests/support-suite.eval.test.ts'), 'utf8');
    assert.match(evalTestSrc, /createMockModel[\s\S]*from '@valdevra\/ai-core'/);
    assert.doesNotMatch(evalTestSrc, /@valdevra\/ai-models/);

    const genMcp = await runValdevraCli(
      ['generate', 'mcp-server', 'workspace-tools', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genMcp, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/protocols/workspace-tools.mcp.ts')));
    const mcpSrc = fs.readFileSync(path.join(projectDir, 'src/protocols/workspace-tools.mcp.ts'), 'utf8');
    assert.match(mcpSrc, /server\.createFetchHandler\(\)/);
    assert.doesNotMatch(mcpSrc, /createMcpFetchHandler/);

    const aiInspectJsonLogs: string[] = [];
    const inspectAiCode = await runValdevraCli(['inspect', 'ai', projectDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => aiInspectJsonLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(inspectAiCode, 0);
    const parsedAi = JSON.parse(aiInspectJsonLogs.join('\n')) as {
      ai: {
        agents: Array<{ name: string }>;
        tools: Array<{ name: string; detail?: string }>;
        workflows: Array<{ name: string; detail?: string }>;
        evals: Array<{ name: string }>;
        protocols: Array<{ name: string; detail?: string }>;
      };
    };
    assert.ok(parsedAi.ai.agents.some((a) => a.name === 'billing-helper'));
    assert.ok(parsedAi.ai.tools.some((t) => t.name === 'issue_refund' && t.detail === 'HITL approval'));
    assert.ok(parsedAi.ai.workflows.some((w) => w.name === 'release-check' && w.detail === 'graph'));
    assert.ok(parsedAi.ai.evals.some((e) => e.name === 'support-suite-eval'));
    assert.ok(parsedAi.ai.protocols.some((p) => p.name === 'workspace-tools-mcp'));

    assert.ok(logs.some((l) => l.includes('AI Workspaces (private, opt-in): @valdevra/ai-core')));
    assert.ok(logs.some((l) => l.includes('AI Static Scan:')));

    // Phase 11 Edge Platform CLI Deployer
    const deployWriteCode = await runValdevraCli(
      ['deploy', 'cloudflare-workers', projectDir, '--write'],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(deployWriteCode, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'wrangler.toml')));
    assert.ok(fs.existsSync(path.join(projectDir, 'deploy/cloudflare/_worker.ts')));

    const deployJsonLogs: string[] = [];
    const deployJsonCode = await runValdevraCli(
      ['deploy', 'vercel-edge', projectDir, '--json'],
      { cwd: tmpRoot, log: (l) => deployJsonLogs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(deployJsonCode, 0);
    const parsedDeploy = JSON.parse(deployJsonLogs.join('\n')) as {
      platform: string;
      files: Array<{ path: string }>;
    };
    assert.equal(parsedDeploy.platform, 'vercel-edge');
    assert.ok(parsedDeploy.files.some((f) => f.path === 'vercel.json'));

    // Phase 12 GraphQL & RSC CLI Generators
    const genGraphqlCode = await runValdevraCli(
      ['generate', 'graphql', 'Billing', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genGraphqlCode, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/graphql/billing.graphql.ts')));
    assert.ok(fs.existsSync(path.join(projectDir, 'src/tests/billing.graphql.test.ts')));

    const genRscCode = await runValdevraCli(
      ['generate', 'rsc', 'cluster-panel', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genRscCode, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/rsc/cluster-panel.rsc.ts')));
    assert.ok(fs.existsSync(path.join(projectDir, 'src/tests/cluster-panel.rsc.test.ts')));

    // Phase 13 Native View Component generator
    const genViewCode = await runValdevraCli(
      ['generate', 'view', 'status-banner', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genViewCode, 0);
    const viewFile = path.join(projectDir, 'src/views/status-banner.view.ts');
    const viewTestFile = path.join(projectDir, 'src/tests/status-banner.view.test.ts');
    assert.ok(fs.existsSync(viewFile));
    assert.ok(fs.existsSync(viewTestFile));
    const viewSrcText = fs.readFileSync(viewFile, 'utf8');
    assert.ok(viewSrcText.includes('defineComponent'));
    assert.ok(viewSrcText.includes('renderViewToString'));

    // Phase 14 Layout, Action, Group & ISR route scaffolds
    const genIsrRouteCode = await runValdevraCli(
      ['generate', 'route', 'pricing', '--isr', '--revalidate', '30', '--group', 'marketing', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genIsrRouteCode, 0);
    const isrRouteFile = path.join(projectDir, 'src/routes/(marketing)/pricing.static.ts');
    assert.ok(fs.existsSync(isrRouteFile));
    const isrRouteSrc = fs.readFileSync(isrRouteFile, 'utf8');
    assert.ok(isrRouteSrc.includes('defineStaticRoute'));
    assert.ok(isrRouteSrc.includes("mode: 'isr'"));
    assert.ok(isrRouteSrc.includes('revalidateSeconds: 30'));

    const genLayoutRouteCode = await runValdevraCli(
      ['generate', 'route', 'account', '--layout', '--action', '--group', 'auth', '--path', '/account/[[tab]]', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genLayoutRouteCode, 0);
    const layoutRouteFile = path.join(projectDir, 'src/routes/(auth)/account.ts');
    assert.ok(fs.existsSync(layoutRouteFile));
    const layoutRouteSrc = fs.readFileSync(layoutRouteFile, 'utf8');
    assert.ok(layoutRouteSrc.includes('layout: true'));
    assert.ok(layoutRouteSrc.includes('renderLayout'));
    assert.ok(layoutRouteSrc.includes('action:'));

    const inspectPhase14Logs: string[] = [];
    const inspectP14Code = await runValdevraCli(['inspect', 'routes', projectDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => inspectPhase14Logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(inspectP14Code, 0);
    const parsedP14Routes = JSON.parse(inspectPhase14Logs.join('\n')) as {
      routes: Array<{ file: string; path: string; type: string }>;
    };
    assert.ok(parsedP14Routes.routes.some((r) => r.file.includes('(marketing)/pricing') && r.path === '/pricing'));

    // Phase 15 Reactive Form Generator & Standalone Compiler Build
    const genFormCode = await runValdevraCli(
      ['generate', 'form', 'deployment-onboarding', '--fields', 'appName:string,replicas:number', '--action', '/api/deploy', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genFormCode, 0);
    const formFile = path.join(projectDir, 'src/forms/deployment-onboarding.form.ts');
    const formTestFile = path.join(projectDir, 'src/tests/deployment-onboarding.form.test.ts');
    assert.ok(fs.existsSync(formFile));
    assert.ok(fs.existsSync(formTestFile));
    const formSrc = fs.readFileSync(formFile, 'utf8');
    assert.ok(formSrc.includes('createForm'));
    assert.ok(formSrc.includes('/api/deploy'));

    const buildLogs: string[] = [];
    const buildCode = await runValdevraCli(
      ['build', projectDir, '--target', 'client', '--compile-only', '--json'],
      { cwd: tmpRoot, log: (l) => buildLogs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(buildCode, 0);
    const buildOut = JSON.parse(buildLogs.join('\n')) as {
      manifest: { version: number; target: string; chunks: Array<{ fileName: string; hasSourceMap: boolean }> };
      writtenBuildFiles: string[];
    };
    assert.equal(buildOut.manifest.version, 1);
    assert.equal(buildOut.manifest.target, 'client');
    assert.ok(buildOut.manifest.chunks.length >= 1);
    assert.ok(fs.existsSync(path.join(projectDir, '.valdevra/dist/manifest.json')));
    assert.ok(fs.existsSync(path.join(projectDir, '.valdevra/dist', buildOut.manifest.chunks[0].fileName)));
    assert.ok(fs.existsSync(path.join(projectDir, '.valdevra/dist', `${buildOut.manifest.chunks[0].fileName}.map`)));

    // Phase 16: Scoped CSS asset manifest in build, generate i18n & audit a11y/seo
    fs.mkdirSync(path.join(projectDir, 'src/styles'), { recursive: true });
    fs.writeFileSync(
      path.join(projectDir, 'src/styles/card.css'),
      '@keyframes fadeCard { from { opacity: 0; } to { opacity: 1; } }\n.card { animation: fadeCard 0.2s; color: #1e293b; }\n',
      'utf8'
    );
    const buildCssLogs: string[] = [];
    const buildCssCode = await runValdevraCli(
      ['build', projectDir, '--target', 'client', '--compile-only', '--json'],
      { cwd: tmpRoot, log: (l) => buildCssLogs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(buildCssCode, 0);
    assert.ok(fs.existsSync(path.join(projectDir, '.valdevra/dist/assets.manifest.json')));
    const assetManifestJson = JSON.parse(
      fs.readFileSync(path.join(projectDir, '.valdevra/dist/assets.manifest.json'), 'utf8')
    ) as { entries: Record<string, { hashedPath: string }> };
    assert.ok(assetManifestJson.entries['src/styles/card.css']?.hashedPath.includes('/assets/src/styles/card.'));

    const genI18nCode = await runValdevraCli(
      ['generate', 'i18n', 'portal', '--locales', 'en,es,ar', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genI18nCode, 0);
    const i18nFile = path.join(projectDir, 'src/i18n/portal.i18n.ts');
    const i18nTestFile = path.join(projectDir, 'src/tests/portal.i18n.test.ts');
    assert.ok(fs.existsSync(i18nFile));
    assert.ok(fs.existsSync(i18nTestFile));
    assert.ok(fs.readFileSync(i18nFile, 'utf8').includes('createI18n'));

    const auditDir = path.join(projectDir, 'audit-html');
    fs.mkdirSync(auditDir, { recursive: true });
    const badHtmlPath = path.join(auditDir, 'index.html');
    fs.writeFileSync(badHtmlPath, '<html><body><img src="/logo.png" /><button></button></body></html>', 'utf8');
    const a11yFailLogs: string[] = [];
    const a11yFailCode = await runValdevraCli(['audit', 'a11y', auditDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => a11yFailLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(a11yFailCode, 1);
    const a11yFailReport = JSON.parse(a11yFailLogs.join('\n')) as {
      report: { passed: boolean; issues: Array<{ code: string }> };
    };
    assert.equal(a11yFailReport.report.passed, false);
    assert.ok(a11yFailReport.report.issues.some((i) => i.code === 'A11Y_IMG_MISSING_ALT'));

    fs.writeFileSync(
      badHtmlPath,
      '<html lang="en"><head><title>Portal Ready | Valdevra</title><meta name="description" content="Valdevra full-stack TypeScript application ready for accessible production deployments." /><link rel="canonical" href="https://valdevra.dev/" /></head><body><main><h1>Portal</h1><img src="/logo.png" alt="Logo" /><button type="button">Open</button></main></body></html>',
      'utf8'
    );
    const a11yPassLogs: string[] = [];
    const a11yPassCode = await runValdevraCli(['audit', 'a11y', auditDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => a11yPassLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(a11yPassCode, 0);

    const seoPassLogs: string[] = [];
    const seoPassCode = await runValdevraCli(['audit', 'seo', auditDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => seoPassLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(seoPassCode, 0);
    const seoPassOut = JSON.parse(seoPassLogs.join('\n')) as { report: { passed: boolean } };
    assert.equal(seoPassOut.report.passed, true);

    // Phase 17: valdevra audit security
    const secDir = path.join(projectDir, 'audit-sec');
    fs.mkdirSync(secDir, { recursive: true });
    const secFile = path.join(secDir, 'handler.ts');
    fs.writeFileSync(
      secFile,
      `export const corsCfg = cors({ origin: '*' });\nexport function run(code: string) { return eval(code); }\n`,
      'utf8'
    );
    const secFailLogs: string[] = [];
    const secFailCode = await runValdevraCli(['audit', 'security', secDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => secFailLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(secFailCode, 1);
    const secFailOut = JSON.parse(secFailLogs.join('\n')) as {
      kind: string;
      passed: boolean;
      issues: Array<{ code: string }>;
    };
    assert.equal(secFailOut.kind, 'security');
    assert.equal(secFailOut.passed, false);
    assert.ok(secFailOut.issues.some((i) => i.code === 'SEC_STATIC_EVAL'));
    assert.ok(secFailOut.issues.some((i) => i.code === 'SEC_CORS_WILDCARD'));

    fs.writeFileSync(
      secFile,
      `export const corsCfg = cors({ origin: ['https://app.valdevra.dev'] });\nexport function run() { return 'safe'; }\n`,
      'utf8'
    );
    const secPassLogs: string[] = [];
    const secPassCode = await runValdevraCli(['audit', 'security', secDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => secPassLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(secPassCode, 0);
    const secPassOut = JSON.parse(secPassLogs.join('\n')) as { passed: boolean };
    assert.equal(secPassOut.passed, true);

    // Phase 18B: distinct valdevra lint, preview, cache & bench commands
    const cleanLintDir = path.join(tmpRoot, 'lint-clean');
    const cleanCreateCode = await runValdevraCli(['create', 'lint-clean', '--target', 'node', '--out', cleanLintDir], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(cleanCreateCode, 0);

    const lintPassLogs: string[] = [];
    const lintPassCode = await runValdevraCli(['lint', cleanLintDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => lintPassLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(lintPassCode, 0);
    const lintPassReport = JSON.parse(lintPassLogs.join('\n')) as {
      passed: boolean;
      errorCount: number;
      filesScanned: number;
    };
    assert.equal(lintPassReport.passed, true);
    assert.equal(lintPassReport.errorCount, 0);
    assert.ok(lintPassReport.filesScanned >= 1);

    // Inject cycle, directive conflict, and dynamic eval -> lint must fail cleanly
    fs.mkdirSync(path.join(cleanLintDir, 'src/lint-bad'), { recursive: true });
    fs.writeFileSync(
      path.join(cleanLintDir, 'src/lint-bad/a.ts'),
      `'use client';\n'use server';\nimport { bVal } from './b';\nexport const aVal = bVal;\nexport function unsafe(x: string) { return eval(x); }\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(cleanLintDir, 'src/lint-bad/b.ts'),
      `import { aVal } from './a';\nexport const bVal = () => aVal;\n`,
      'utf8'
    );
    const lintFailLogs: string[] = [];
    const lintFailCode = await runValdevraCli(['lint', cleanLintDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => lintFailLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(lintFailCode, 1);
    const lintFailReport = JSON.parse(lintFailLogs.join('\n')) as {
      passed: boolean;
      cyclesDetected: number;
      issues: Array<{ code: string }>;
    };
    assert.equal(lintFailReport.passed, false);
    assert.ok(lintFailReport.cyclesDetected >= 1);
    assert.ok(lintFailReport.issues.some((i) => i.code === 'VWF_DIRECTIVE_CONFLICT'));
    assert.ok(lintFailReport.issues.some((i) => i.code === 'VWF_LINT_DYNAMIC_EVAL'));
    assert.ok(lintFailReport.issues.some((i) => i.code === 'VWF_LINT_CIRCULAR_DEP'));

    // Remove injected broken lint fixture before clean production build -> preview -> cache prune
    fs.rmSync(path.join(cleanLintDir, 'src/lint-bad'), { recursive: true, force: true });
    const cleanBuildCode = await runValdevraCli(['build', cleanLintDir, '--target', 'client', '--compile-only'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(cleanBuildCode, 0);

    const previewDryLogs: string[] = [];
    const previewDryCode = await runValdevraCli(['preview', cleanLintDir, '--dry-run', '--json'], {
      cwd: tmpRoot,
      log: (l) => previewDryLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(previewDryCode, 0);
    const previewDryOut = JSON.parse(previewDryLogs.join('\n')) as { mode: string; files: number; bytes: number };
    assert.equal(previewDryOut.mode, 'dry-run');
    assert.ok(previewDryOut.files >= 2);
    assert.ok(previewDryOut.bytes > 0);

    const previewSmokeLogs: string[] = [];
    const previewSmokeCode = await runValdevraCli(['preview', cleanLintDir, '--smoke', '--json'], {
      cwd: tmpRoot,
      log: (l) => previewSmokeLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(previewSmokeCode, 0);
    const previewSmokeOut = JSON.parse(previewSmokeLogs.join('\n')) as {
      mode: string;
      status: number;
      etag: string;
      bytes: number;
    };
    assert.equal(previewSmokeOut.mode, 'smoke');
    assert.equal(previewSmokeOut.status, 200);
    assert.ok(previewSmokeOut.etag.startsWith('W/"'));
    assert.ok(previewSmokeOut.bytes > 0);

    const cacheStatsLogs: string[] = [];
    const cacheStatsCode = await runValdevraCli(['cache', 'stats', cleanLintDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => cacheStatsLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(cacheStatsCode, 0);
    const cacheStatsOut = JSON.parse(cacheStatsLogs.join('\n')) as {
      action: string;
      totalFiles: number;
      totalBytes: number;
      scopes: { dist: { chunks: number } };
    };
    assert.equal(cacheStatsOut.action, 'stats');
    assert.ok(cacheStatsOut.totalFiles >= 2);
    assert.ok(cacheStatsOut.scopes.dist.chunks >= 1);

    const cachePruneLogs: string[] = [];
    const cachePruneCode = await runValdevraCli(['cache', 'prune', cleanLintDir, '--scope', 'all', '--json'], {
      cwd: tmpRoot,
      log: (l) => cachePruneLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(cachePruneCode, 0);
    const cachePruneOut = JSON.parse(cachePruneLogs.join('\n')) as {
      freedBytes: number;
      removedPaths: string[];
      after: { totalBytes: number };
    };
    assert.ok(cachePruneOut.freedBytes > 0);
    assert.ok(cachePruneOut.removedPaths.includes('.valdevra/dist'));
    assert.equal(cachePruneOut.after.totalBytes, 0);

    const benchLogs: string[] = [];
    const benchCode = await runValdevraCli(['bench', '--json'], {
      cwd: tmpRoot,
      log: (l) => benchLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(benchCode, 0);
    const benchOut = JSON.parse(benchLogs.join('\n')) as {
      benchmarks: Array<{ id: string; opsPerSec: number }>;
      memory: { rssMb: number; heapUsedMb: number } | null;
    };
    assert.equal(benchOut.benchmarks.length, 12);
    assert.ok(benchOut.benchmarks.every((b) => b.opsPerSec > 0));
    assert.ok(benchOut.memory !== null && benchOut.memory.heapUsedMb > 0);

    // Phase 18C: SQL migration checksum drift detection + end-to-end generated app pipeline
    const driftProj = path.join(tmpRoot, 'drift-e2e');
    assert.equal(
      await runValdevraCli(['create', 'drift-e2e', '--target', 'node', '--out', driftProj], {
        cwd: tmpRoot,
        log: (l) => logs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );
    assert.equal(
      await runValdevraCli(
        ['generate', 'resource', 'Invoice', '--fields', 'amount:number,currency:string', '--out', driftProj],
        { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
      ),
      0
    );
    assert.equal(
      await runValdevraCli(['generate', 'view', 'invoice-row', '--out', driftProj], {
        cwd: tmpRoot,
        log: (l) => logs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );

    const e2eMigDir = path.join(driftProj, 'migrations');
    fs.mkdirSync(e2eMigDir, { recursive: true });
    const mig1Path = path.join(e2eMigDir, '0001_invoices.sql');
    const origMig1 = 'CREATE TABLE invoices (id TEXT PRIMARY KEY, amount NUMERIC);\n';
    fs.writeFileSync(mig1Path, origMig1, 'utf8');
    fs.writeFileSync(path.join(e2eMigDir, '0002_idx.sql'), 'CREATE INDEX idx_inv_amt ON invoices(amount);\n', 'utf8');

    assert.equal(
      await runValdevraCli(['migrate', 'up', driftProj], {
        cwd: tmpRoot,
        log: (l) => logs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );

    // Mutate applied migration on disk -> status flags [DRIFT] and migrate up fails closed!
    fs.writeFileSync(mig1Path, 'CREATE TABLE invoices (id TEXT PRIMARY KEY, amount BIGINT);\n', 'utf8');
    const driftStatusLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'status', driftProj], {
        cwd: tmpRoot,
        log: (l) => driftStatusLogs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );
    assert.ok(driftStatusLogs.some((l) => l.includes('[DRIFT] 0001 invoices')));

    const driftUpErrors: string[] = [];
    const driftUpCode = await runValdevraCli(['migrate', 'up', driftProj], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => driftUpErrors.push(e),
    });
    assert.equal(driftUpCode, 1);
    assert.ok(driftUpErrors.some((e) => e.includes('Checksum drift detected')));

    // Restore file and rollback 1 step cleanly
    fs.writeFileSync(mig1Path, origMig1, 'utf8');
    assert.equal(
      await runValdevraCli(['migrate', 'down', driftProj, '--steps', '1'], {
        cwd: tmpRoot,
        log: (l) => logs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );

    // Full end-to-end build -> lint -> preview --smoke -> cache prune on generated project
    assert.equal(
      await runValdevraCli(['lint', driftProj, '--json'], {
        cwd: tmpRoot,
        log: (l) => logs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );
    assert.equal(
      await runValdevraCli(['build', driftProj, '--target', 'node', '--compile-only'], {
        cwd: tmpRoot,
        log: (l) => logs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );
    const e2ePreviewLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['preview', driftProj, '--smoke', '--json'], {
        cwd: tmpRoot,
        log: (l) => e2ePreviewLogs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );
    const e2ePrev = JSON.parse(e2ePreviewLogs.join('\n')) as { status: number; etag: string };
    assert.equal(e2ePrev.status, 200);
    assert.ok(e2ePrev.etag.startsWith('W/"'));
    assert.equal(
      await runValdevraCli(['cache', 'prune', driftProj, '--scope', 'all'], {
        cwd: tmpRoot,
        log: (l) => logs.push(l),
        error: (e) => errors.push(e),
      }),
      0
    );

    // valdevra lint respects valdevra-lint-ignore suppression comments
    const suppressedFile = path.join(driftProj, 'src/suppressed-dom.ts');
    fs.writeFileSync(
      suppressedFile,
      `export function applyHtml(el: { innerHTML: string }, safeHtml: string) {\n  // valdevra-lint-ignore VWF_LINT_RAW_HTML: sanitized upstream\n  el.innerHTML = safeHtml;\n}\n`,
      'utf8'
    );
    const lintSuppressedLogs: string[] = [];
    const lintSuppressedCode = await runValdevraCli(['lint', driftProj, '--json'], {
      cwd: tmpRoot,
      log: (l) => lintSuppressedLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(lintSuppressedCode, 0);
    const lintReport = JSON.parse(lintSuppressedLogs.join('\n')) as {
      score: number;
      warningCount: number;
      errorCount: number;
    };
    assert.equal(lintReport.score, 100);
    assert.equal(lintReport.warningCount, 0);
    assert.equal(lintReport.errorCount, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('@valdevra/cli Phase 23: native compiler watch mode, SSE live reload, error overlay & static security', async () => {
  const logs: string[] = [];
  const errors: string[] = [];
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-dev-watch-'));

  try {
    const appDir = path.join(tmpRoot, 'native-app');
    fs.mkdirSync(path.join(appDir, 'src/styles'), { recursive: true });
    fs.writeFileSync(
      path.join(appDir, 'src/main.ts'),
      `import { badge } from './badge';\nexport const boot = () => badge('ready');\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(appDir, 'src/badge.ts'),
      `export const badge = (s: string) => '[ok:' + s + ']';\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(appDir, 'src/styles/app.css'),
      `.badge { color: #0f172a; }\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(appDir, 'index.html'),
      `<!doctype html><html><head><link rel="stylesheet" href="/styles/src_styles_app.css" /></head><body><main>Native App</main></body></html>`,
      'utf8'
    );

    // 1. CLI dry-run & smoke verification (auto-selects native watch when no server.ts/vite)
    const dryLogs: string[] = [];
    const dryCode = await runValdevraCli(['dev', appDir, '--port', '4210', '--dry-run', '--json'], {
      cwd: tmpRoot,
      log: (l) => dryLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(dryCode, 0);
    const dryOut = JSON.parse(dryLogs.join('\n')) as { mode: string; port: number; ssePath: string };
    assert.equal(dryOut.mode, 'native-watch-dry-run');
    assert.equal(dryOut.port, 4210);
    assert.equal(dryOut.ssePath, '/__valdevra/hmr');

    const smokeLogs: string[] = [];
    const smokeCode = await runValdevraCli(['dev', appDir, '--smoke', '--json'], {
      cwd: tmpRoot,
      log: (l) => smokeLogs.push(l),
      error: (e) => errors.push(e),
    });
    assert.equal(smokeCode, 0);
    const smokeOut = JSON.parse(smokeLogs.join('\n')) as {
      mode: string;
      hasHmrScript: boolean;
      sseReceivedCssUpdate: boolean;
      chunks: number;
    };
    assert.equal(smokeOut.mode, 'native-watch-smoke');
    assert.equal(smokeOut.hasHmrScript, true);
    assert.equal(smokeOut.sseReceivedCssUpdate, true);
    assert.ok(smokeOut.chunks >= 1);

    // 2. Full interactive SSE + FS watch + cache hits + error overlay + security checks
    fs.writeFileSync(path.join(appDir, '.env'), 'SECRET=top-secret\n', 'utf8');
    const devServer = await createValdevraDevServer({
      projectDir: appDir,
      port: 0,
      debounceMs: 25,
      log: (l) => logs.push(l),
      error: (e) => errors.push(e),
    });

    const abortCtrl = new AbortController();
    let sseBuffer = '';
    const decoder = new TextDecoder();

    try {
      // HTML live reload injection & entry chunk accessibility
      const htmlRes = await fetch(`${devServer.url}/`);
      assert.equal(htmlRes.status, 200);
      const htmlText = await htmlRes.text();
      assert.ok(htmlText.includes('data-valdevra-hmr="1"'));
      assert.ok(htmlText.includes('/__valdevra/hmr'));

      // Dotfiles and path traversal blocked cleanly
      const dotfileRes = await fetch(`${devServer.url}/.env`);
      assert.equal(dotfileRes.status, 404);
      const statusRes = await fetch(`${devServer.url}/__valdevra/status`);
      assert.equal(statusRes.status, 200);
      const initialStatus = (await statusRes.json()) as { revision: number; outDir: string };
      assert.equal(initialStatus.revision, 1);

      // Connect SSE listener
      const sseRes = await fetch(devServer.sseUrl, {
        signal: abortCtrl.signal,
        headers: { accept: 'text/event-stream' },
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body!.getReader();
      let pendingSseRead: Promise<void> | undefined;
      const pumpUntil = async (needle: string, timeoutMs = 2000) => {
        const deadline = Date.now() + timeoutMs;
        while (!sseBuffer.includes(needle) && Date.now() < deadline) {
          if (!pendingSseRead) {
            pendingSseRead = reader
              .read()
              .then(({ done, value }) => {
                if (value) sseBuffer += decoder.decode(value, { stream: true });
                if (done) throw new Error('SSE stream closed before the expected event arrived');
              })
              .finally(() => {
                pendingSseRead = undefined;
              });
          }

          const pendingRead = pendingSseRead;
          let timeout: ReturnType<typeof setTimeout> | undefined;
          await Promise.race([
            pendingRead,
            new Promise<void>((resolve) => {
              timeout = setTimeout(resolve, 50);
            }),
          ]);
          if (timeout) clearTimeout(timeout);
        }
        assert.ok(sseBuffer.includes(needle), `Expected SSE frame containing "${needle}", got:\n${sseBuffer}`);
      };

      await pumpUntil('event: connected');

      // CSS-only change triggers non-destructive css-update without full reload
      fs.writeFileSync(path.join(appDir, 'src/styles/app.css'), `.badge { color: #2563eb; }\n`, 'utf8');
      await pumpUntil('event: css-update');

      // TS edit on disk triggers fs.watch incremental rebuild with cache hit on untouched src/main.ts
      fs.writeFileSync(
        path.join(appDir, 'src/badge.ts'),
        `export const badge = (s: string) => '[live:' + s + ']';\n`,
        'utf8'
      );
      await pumpUntil('event: reload');
      const afterTsState = devServer.getState();
      assert.ok((afterTsState.lastUpdate?.cacheStats.hits ?? 0) >= 1);

      // Compiler diagnostic error triggers error-overlay; fixing clears overlay and reloads
      fs.writeFileSync(
        path.join(appDir, 'src/badge.ts'),
        `'use client';\n'use server';\nexport const badge = (s: string) => s;\n`,
        'utf8'
      );
      await pumpUntil('event: error-overlay');

      fs.writeFileSync(
        path.join(appDir, 'src/badge.ts'),
        `export const badge = (s: string) => '[fixed:' + s + ']';\n`,
        'utf8'
      );
      await pumpUntil('event: overlay-clear');
    } finally {
      abortCtrl.abort();
      await devServer.stop();
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 31 CLI inspect env scans .env hierarchy, checks .env.example parity, and redacts secrets', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-env-'));
  try {
    fs.writeFileSync(path.join(tmpRoot, '.env'), 'PUBLIC_NAME=ValdevraStudio\nAPI_SECRET=super-secret-value\n', 'utf8');
    fs.writeFileSync(path.join(tmpRoot, '.env.example'), 'PUBLIC_NAME=\nAPI_SECRET=\nDATABASE_URL=\n', 'utf8');

    const logs: string[] = [];
    const errs: string[] = [];
    const code = await runValdevraCli(['inspect', 'env', tmpRoot, '--json'], {
      cwd: tmpRoot,
      log: (l) => logs.push(l),
      error: (e) => errs.push(e),
    });
    assert.equal(code, 0);
    assert.equal(errs.length, 0);

    const parsed = JSON.parse(logs.join('\n')) as {
      target: string;
      env: {
        envFiles: string[];
        missingFromExample: string[];
        redactedVariables: Record<string, string>;
      };
    };
    assert.equal(parsed.target, 'env');
    assert.ok(parsed.env.envFiles.includes('.env'));
    assert.ok(parsed.env.missingFromExample.includes('DATABASE_URL'));
    assert.equal(parsed.env.redactedVariables.PUBLIC_NAME, 'ValdevraStudio');
    assert.equal(parsed.env.redactedVariables.API_SECRET, '[REDACTED]');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 39 CLI build: tsconfig paths aliases, --define, --dual, shared chunks, --tree-shake & fail-closed diagnostics', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-p39-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'src/routes'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'src/shared'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            baseUrl: '.',
            paths: { '@/*': ['src/*'] },
          },
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/main.ts'),
      `const mode = process.env.NODE_ENV;\nexport const boot = () => [mode, () => import('@/routes/a'), () => import('@/routes/b')];\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/routes/a.ts'),
      `import { fmt } from '@/shared/fmt';\nexport const A = () => fmt('a');\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/routes/b.ts'),
      `import { fmt } from '@/shared/fmt';\nexport const B = () => fmt('b');\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/shared/fmt.ts'),
      `export const fmt = (s: string) => s.toUpperCase();\nexport const unusedExportInCli = 99;\n`,
      'utf8'
    );

    const buildLogs: string[] = [];
    const buildErrs: string[] = [];
    const code = await runValdevraCli(
      [
        'build',
        tmpRoot,
        '--compile-only',
        '--dual',
        '--tree-shake',
        '--define',
        'process.env.NODE_ENV=production',
        '--json',
      ],
      {
        cwd: tmpRoot,
        log: (l) => buildLogs.push(l),
        error: (e) => buildErrs.push(e),
      }
    );
    assert.equal(code, 0);
    assert.equal(buildErrs.length, 0);

    const out = JSON.parse(buildLogs.join('\n')) as {
      manifest: {
        chunks: Array<{ kind: string; fileName: string }>;
        dceReport: { sharedChunksCount?: number; treeShakenExports?: number };
      };
      serverManifest?: { target: string };
    };
    assert.ok(out.manifest.chunks.some((c) => c.kind === 'shared'));
    assert.ok((out.manifest.dceReport.sharedChunksCount ?? 0) >= 1);
    assert.ok((out.manifest.dceReport.treeShakenExports ?? 0) >= 1);
    assert.equal(out.serverManifest?.target, 'server');
    assert.ok(fs.existsSync(path.join(tmpRoot, '.valdevra/dist/dual.manifest.json')));
    assert.ok(fs.existsSync(path.join(tmpRoot, '.valdevra/dist/server/manifest.json')));

    // Missing local import fails under --strict-imports
    fs.writeFileSync(
      path.join(tmpRoot, 'src/routes/b.ts'),
      `import { missing } from './missingMod';\nexport const B = () => missing;\n`,
      'utf8'
    );
    const strictErrLogs: string[] = [];
    const strictFail = await runValdevraCli(['build', tmpRoot, '--compile-only', '--strict-imports'], {
      cwd: tmpRoot,
      log: () => {},
      error: (e) => strictErrLogs.push(e),
    });
    assert.equal(strictFail, 1);
    assert.ok(strictErrLogs.some((e) => e.includes('VWF_UNRESOLVED_IMPORT')));

    // Conflicting directives fail build cleanly
    fs.writeFileSync(
      path.join(tmpRoot, 'src/routes/b.ts'),
      `'use client';\n'use server';\nexport const B = () => 'bad';\n`,
      'utf8'
    );
    const conflictErrLogs: string[] = [];
    const conflictFail = await runValdevraCli(['build', tmpRoot, '--compile-only'], {
      cwd: tmpRoot,
      log: () => {},
      error: (e) => conflictErrLogs.push(e),
    });
    assert.equal(conflictFail, 1);
    assert.ok(conflictErrLogs.some((e) => e.includes('VWF_DIRECTIVE_CONFLICT')));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('CLI analyze, inspect deps, multi-file audit a11y/seo & doctor governance gates', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-analyze-'));
  try {
    // 1. Project with reachable/unreachable modules, cycle, undeclared external import & workspace package check
    fs.mkdirSync(path.join(tmpRoot, 'src/sub'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'packages/demo-core'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, 'package.json'),
      JSON.stringify(
        {
          name: 'analyze-demo',
          version: '1.0.0',
          engines: { node: '>=20.19.0' },
          dependencies: { 'declared-lib': '^1.0.0' },
          devDependencies: { typescript: '^5.0.0' },
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'packages/demo-core/package.json'),
      JSON.stringify({ name: '@demo/core', version: '1.0.0' }, null, 2),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/main.ts'),
      `import { usedHelper } from './used';\nimport 'declared-lib';\nexport const start = () => usedHelper('ok');\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/used.ts'),
      `export const usedHelper = (v: string) => v.toUpperCase();\nexport const unusedHelper = () => 123;\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/dead.ts'),
      `import { cycleB } from './cycle-b';\nimport 'undeclared-pkg';\nexport const deadExport = () => cycleB();\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'src/cycle-b.ts'),
      `import { deadExport } from './dead';\nexport const cycleB = () => typeof deadExport;\n`,
      'utf8'
    );

    // Direct API + CLI analyze --json (pass & fail over budget)
    const directAnalyze = analyzeValdevraProject(tmpRoot, { budgetKb: 500, treeShake: true });
    assert.equal(directAnalyze.passed, true);
    assert.equal(directAnalyze.totalSourceModules, 4);
    assert.equal(directAnalyze.reachableModules, 2);
    assert.equal(directAnalyze.unreachableModules, 2);
    assert.ok(directAnalyze.totalChunkGzipBytes > 0);
    assert.ok(directAnalyze.circularChains.length >= 1);
    assert.ok(directAnalyze.recommendations.some((r) => r.includes('unreachable')));
    assert.ok(directAnalyze.recommendations.some((r) => r.includes('circular module')));

    const analyzePassLogs: string[] = [];
    const analyzePassCode = await runValdevraCli(
      ['analyze', tmpRoot, '--budget-kb', '500', '--tree-shake', '--json'],
      { cwd: tmpRoot, log: (l) => analyzePassLogs.push(l), error: () => {} }
    );
    assert.equal(analyzePassCode, 0);
    const analyzeOut = JSON.parse(analyzePassLogs.join('\n')) as {
      passed: boolean;
      chunks: Array<{ gzipBytes: number; exceedsBudget: boolean }>;
      topModules: Array<{ file: string; reachable: boolean }>;
    };
    assert.equal(analyzeOut.passed, true);
    assert.ok(analyzeOut.chunks.every((c) => c.gzipBytes > 0 && !c.exceedsBudget));
    assert.ok(analyzeOut.topModules.some((m) => m.file === 'src/main.ts' && m.reachable));

    // Tiny budget forces non-zero exit
    const analyzeFailCode = await runValdevraCli(['analyze', tmpRoot, '--budget-kb', '0.01', '--json'], {
      cwd: tmpRoot,
      log: () => {},
      error: () => {},
    });
    assert.equal(analyzeFailCode, 1);

    // 2. valdevra inspect deps --json
    const depsLogs: string[] = [];
    const depsCode = await runValdevraCli(['inspect', 'deps', tmpRoot, '--json'], {
      cwd: tmpRoot,
      log: (l) => depsLogs.push(l),
      error: () => {},
    });
    assert.equal(depsCode, 0);
    const depsOut = JSON.parse(depsLogs.join('\n')) as {
      target: string;
      deps: {
        runtimeDependencies: string[];
        undeclaredExternalImports: string[];
        circularChains: string[][];
        zeroExternalWorkspaceDeps: boolean;
        workspacePackages: Array<{ name: string; hasWorkspaceProtocolLeak: boolean }>;
      };
    };
    assert.equal(depsOut.target, 'deps');
    assert.deepEqual(depsOut.deps.runtimeDependencies, ['declared-lib']);
    assert.ok(depsOut.deps.undeclaredExternalImports.includes('undeclared-pkg'));
    assert.ok(depsOut.deps.circularChains.length >= 1);
    assert.equal(depsOut.deps.zeroExternalWorkspaceDeps, true);
    assert.equal(depsOut.deps.workspacePackages[0]?.name, '@demo/core');

    // Inject workspace:* protocol leak in sub-package
    fs.writeFileSync(
      path.join(tmpRoot, 'packages/demo-core/package.json'),
      JSON.stringify({ name: '@demo/core', version: '1.0.0', dependencies: { '@demo/other': 'workspace:*' } }, null, 2),
      'utf8'
    );
    const depsLeakLogs: string[] = [];
    await runValdevraCli(['inspect', 'deps', tmpRoot, '--json'], {
      cwd: tmpRoot,
      log: (l) => depsLeakLogs.push(l),
      error: () => {},
    });
    const depsLeakOut = JSON.parse(depsLeakLogs.join('\n')) as {
      deps: {
        zeroExternalWorkspaceDeps: boolean;
        externalWorkspaceRuntimeDepCount: number;
        workspaceProtocolLeaks: string[];
      };
    };
    assert.equal(depsLeakOut.deps.zeroExternalWorkspaceDeps, false);
    assert.equal(depsLeakOut.deps.externalWorkspaceRuntimeDepCount, 1);
    assert.ok(depsLeakOut.deps.workspaceProtocolLeaks.includes('@demo/core -> @demo/other:workspace:*'));

    // 3. Multi-file audit a11y & audit seo must scan ALL HTML files, not just index.html
    const multiHtmlDir = path.join(tmpRoot, 'multi-html');
    fs.mkdirSync(path.join(multiHtmlDir, 'sub'), { recursive: true });
    const validHtml =
      '<html lang="en"><head><title>Primary Clean Page | Valdevra</title><meta name="description" content="Accessible and SEO-compliant primary page for multi-file CLI auditing checks." /><link rel="canonical" href="https://valdevra.dev/" /></head><body><main><h1>Home</h1><img src="/ok.png" alt="OK" /></main></body></html>';
    fs.writeFileSync(path.join(multiHtmlDir, 'index.html'), validHtml, 'utf8');
    fs.writeFileSync(
      path.join(multiHtmlDir, 'sub/broken.html'),
      '<html><head><title>Bad</title></head><body><img src="/missing-alt.png" /></body></html>',
      'utf8'
    );

    const multiA11yLogs: string[] = [];
    const multiA11yCode = await runValdevraCli(['audit', 'a11y', multiHtmlDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => multiA11yLogs.push(l),
      error: () => {},
    });
    assert.equal(multiA11yCode, 1);
    const multiA11y = JSON.parse(multiA11yLogs.join('\n')) as {
      filesScanned: number;
      report: { passed: boolean; issues: Array<{ message: string; code: string }> };
      files: Array<{ file: string; passed: boolean }>;
    };
    assert.equal(multiA11y.filesScanned, 2);
    assert.equal(multiA11y.report.passed, false);
    assert.ok(multiA11y.files.find((f) => f.file === 'index.html')?.passed);
    assert.equal(multiA11y.files.find((f) => f.file === 'sub/broken.html')?.passed, false);
    assert.ok(multiA11y.report.issues.some((i) => i.message.startsWith('sub/broken.html: ')));

    const multiSeoLogs: string[] = [];
    const multiSeoCode = await runValdevraCli(['audit', 'seo', multiHtmlDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => multiSeoLogs.push(l),
      error: () => {},
    });
    assert.equal(multiSeoCode, 1);
    const multiSeo = JSON.parse(multiSeoLogs.join('\n')) as {
      filesScanned: number;
      report: { passed: boolean; issues: Array<{ message: string }> };
    };
    assert.equal(multiSeo.filesScanned, 2);
    assert.equal(multiSeo.report.passed, false);
    assert.ok(multiSeo.report.issues.some((i) => i.message.startsWith('sub/broken.html: ')));

    // Fix secondary HTML -> both multi-file audits pass
    fs.writeFileSync(path.join(multiHtmlDir, 'sub/broken.html'), validHtml, 'utf8');
    assert.equal(
      await runValdevraCli(['audit', 'a11y', multiHtmlDir, '--json'], { cwd: tmpRoot, log: () => {}, error: () => {} }),
      0
    );
    assert.equal(
      await runValdevraCli(['audit', 'seo', multiHtmlDir, '--json'], { cwd: tmpRoot, log: () => {}, error: () => {} }),
      0
    );

    // 4. Doctor prints Package Governance summary
    const docLogs: string[] = [];
    const docCode = await runValdevraCli(['doctor'], {
      cwd: REPO_ROOT,
      log: (l) => docLogs.push(l),
      error: () => {},
    });
    assert.equal(docCode, 0);
    assert.ok(docLogs.some((l) => l.includes('Package Governance: 12 workspace pkgs')));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('CLI Category 27 workflows: init, generate module, format/fmt, upgrade & docs', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-cat27-'));
  try {
    // 1. valdevra init preserves existing package.json & user source files unless --force
    const existingDir = path.join(tmpRoot, 'existing-repo');
    fs.mkdirSync(path.join(existingDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(existingDir, 'package.json'),
      JSON.stringify({ name: 'existing-api', version: '2.0.0', scripts: { custom: 'echo ok' } }, null, 2) + '\n',
      'utf8'
    );
    fs.writeFileSync(path.join(existingDir, 'src/custom.ts'), 'export const keepMe = true;\n', 'utf8');

    const initLogs: string[] = [];
    const initCode = await runValdevraCli(
      ['init', existingDir, '--target', 'node', '--port', '4500', '--json'],
      { cwd: tmpRoot, log: (l) => initLogs.push(l), error: () => {} }
    );
    assert.equal(initCode, 0);
    const initReport = JSON.parse(initLogs.join('\n')) as {
      appName: string;
      target: string;
      port: number;
      createdFiles: string[];
      skippedFiles: string[];
      packageJsonUpdated: boolean;
    };
    assert.equal(initReport.appName, 'existing-api');
    assert.equal(initReport.target, 'node');
    assert.equal(initReport.port, 4500);
    assert.ok(initReport.createdFiles.includes('valdevra.config.ts'));
    assert.ok(initReport.createdFiles.includes('.env.example'));
    assert.ok(initReport.createdFiles.includes('src/modules/app.module.ts'));
    assert.ok(initReport.createdFiles.includes('src/tests/app.module.test.ts'));
    assert.ok(initReport.skippedFiles.includes('package.json'));
    assert.equal(initReport.packageJsonUpdated, false);
    assert.equal(fs.readFileSync(path.join(existingDir, 'src/custom.ts'), 'utf8'), 'export const keepMe = true;\n');
    const initConfigSource = fs.readFileSync(path.join(existingDir, 'valdevra.config.ts'), 'utf8');
    assert.ok(initConfigSource.includes("from 'valdevra'"), `expected valdevra import in valdevra.config.ts:\n${initConfigSource}`);
    assert.ok(!initConfigSource.includes('./src/lib/valdevra-core.ts'), 'init valdevra.config.ts must not reference absent local shim');
    const initModuleSource = fs.readFileSync(path.join(existingDir, 'src/modules/app.module.ts'), 'utf8');
    assert.ok(initModuleSource.includes("from 'valdevra'"));

    // Re-running init without --force skips all created files safely
    const secondInit = initValdevraProject(existingDir);
    assert.equal(secondInit.createdFiles.length, 0);
    assert.ok(secondInit.skippedFiles.includes('valdevra.config.ts'));

    // Re-running with --force updates starter config + injects @valdevra/core while preserving custom scripts
    const forceLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['init', existingDir, '--target', 'edge', '--force', '--json'], {
        cwd: tmpRoot,
        log: (l) => forceLogs.push(l),
        error: () => {},
      }),
      0
    );
    const forceOut = JSON.parse(forceLogs.join('\n')) as {
      overwrittenFiles: string[];
      packageJsonUpdated: boolean;
    };
    assert.ok(forceOut.overwrittenFiles.includes('valdevra.config.ts'));
    assert.ok(forceOut.overwrittenFiles.includes('package.json'));
    assert.equal(forceOut.packageJsonUpdated, true);
    const updatedPkg = JSON.parse(fs.readFileSync(path.join(existingDir, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
    };
    assert.equal(updatedPkg.scripts.custom, 'echo ok');
    assert.ok(updatedPkg.dependencies['valdevra']);

    // Init on brand-new directory creates package.json automatically
    const freshInitDir = path.join(tmpRoot, 'fresh-init');
    const freshReport = initValdevraProject(freshInitDir, { target: 'edge', port: 3100 });
    assert.ok(freshReport.createdFiles.includes('package.json'));
    assert.equal(freshReport.packageJsonUpdated, true);

    // 2. valdevra generate module + inspect modules discovery
    const modLogs: string[] = [];
    const modErrs: string[] = [];
    const genModCode = await runValdevraCli(
      ['generate', 'module', 'telemetry-sync', '--deps', 'core-config', '--ver', '1.2.0', '--out', existingDir],
      { cwd: tmpRoot, log: (l) => modLogs.push(l), error: (e) => modErrs.push(e) }
    );
    assert.equal(genModCode, 0);
    assert.equal(modErrs.length, 0);
    const modFile = path.join(existingDir, 'src/modules/telemetry-sync.module.ts');
    const modTestFile = path.join(existingDir, 'src/tests/telemetry-sync.module.test.ts');
    assert.ok(fs.existsSync(modFile));
    assert.ok(fs.existsSync(modTestFile));
    const modSrc = fs.readFileSync(modFile, 'utf8');
    assert.ok(modSrc.includes("id: 'telemetry-sync'"));
    assert.ok(modSrc.includes("version: '1.2.0'"));
    assert.ok(modSrc.includes("dependencies: ['core-config']"));
    assert.ok(modSrc.includes('TelemetrySyncServiceToken'));

    const inspectModsLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['inspect', 'modules', existingDir, '--json'], {
        cwd: tmpRoot,
        log: (l) => inspectModsLogs.push(l),
        error: () => {},
      }),
      0
    );
    const inspectedMods = JSON.parse(inspectModsLogs.join('\n')) as {
      modules: Array<{ id: string }>;
    };
    assert.ok(inspectedMods.modules.some((m) => m.id === 'telemetry-sync'));
    assert.ok(inspectedMods.modules.some((m) => m.id === 'app'));

    // Missing module name returns exit code 1
    assert.equal(
      await runValdevraCli(['generate', 'module'], { cwd: tmpRoot, log: () => {}, error: () => {} }),
      1
    );

    // 3. valdevra format / fmt (--check fails cleanly, --write reformats cleanly)
    const fmtDir = path.join(tmpRoot, 'format-check');
    fs.mkdirSync(path.join(fmtDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(fmtDir, 'src/app.ts'), 'export const x = 1;   \r\n\r\n', 'utf8');
    fs.writeFileSync(path.join(fmtDir, 'src/card.css'), '.card { color: red; }   ', 'utf8');
    fs.writeFileSync(path.join(fmtDir, 'settings.json'), '{"b":2,"a":1}', 'utf8');

    const fmtCheckLogs: string[] = [];
    const fmtCheckCode = await runValdevraCli(['format', '--check', fmtDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => fmtCheckLogs.push(l),
      error: () => {},
    });
    assert.equal(fmtCheckCode, 1);
    const fmtCheckOut = JSON.parse(fmtCheckLogs.join('\n')) as {
      mode: string;
      passed: boolean;
      filesChecked: number;
      filesChanged: number;
      filesWritten: number;
      files: Array<{ file: string; changed: boolean; reasons: string[] }>;
    };
    assert.equal(fmtCheckOut.mode, 'check');
    assert.equal(fmtCheckOut.passed, false);
    assert.equal(fmtCheckOut.filesChecked, 3);
    assert.equal(fmtCheckOut.filesChanged, 3);
    assert.equal(fmtCheckOut.filesWritten, 0);
    assert.ok(fmtCheckOut.files.find((f) => f.file === 'src/app.ts')?.reasons.includes('crlf'));
    assert.ok(fmtCheckOut.files.find((f) => f.file === 'src/card.css')?.reasons.includes('missing-eof-newline'));
    assert.ok(fmtCheckOut.files.find((f) => f.file === 'settings.json')?.reasons.includes('json-indent'));

    const fmtWriteLogs: string[] = [];
    const fmtWriteCode = await runValdevraCli(['fmt', '--write', fmtDir, '--json'], {
      cwd: tmpRoot,
      log: (l) => fmtWriteLogs.push(l),
      error: () => {},
    });
    assert.equal(fmtWriteCode, 0);
    const fmtWriteOut = JSON.parse(fmtWriteLogs.join('\n')) as {
      mode: string;
      passed: boolean;
      filesWritten: number;
    };
    assert.equal(fmtWriteOut.mode, 'write');
    assert.equal(fmtWriteOut.passed, true);
    assert.equal(fmtWriteOut.filesWritten, 3);
    assert.equal(fs.readFileSync(path.join(fmtDir, 'src/app.ts'), 'utf8'), 'export const x = 1;\n');
    assert.equal(fs.readFileSync(path.join(fmtDir, 'src/card.css'), 'utf8'), '.card { color: red; }\n');
    assert.equal(fs.readFileSync(path.join(fmtDir, 'settings.json'), 'utf8'), '{\n  "b": 2,\n  "a": 1\n}\n');

    const fmtAfterReport = formatValdevraProject(fmtDir);
    assert.equal(fmtAfterReport.passed, true);
    assert.equal(fmtAfterReport.filesChanged, 0);

    // 4. valdevra upgrade (--dry-run preserves manifests, --write updates @valdevra/* & workspace:*)
    const upgDir = path.join(tmpRoot, 'upgrade-demo');
    fs.mkdirSync(path.join(upgDir, 'packages/sub'), { recursive: true });
    fs.writeFileSync(
      path.join(upgDir, 'package.json'),
      JSON.stringify({ name: 'upg-demo', dependencies: { '@valdevra/core': '^0.9.0' } }, null, 2) + '\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(upgDir, 'packages/sub/package.json'),
      JSON.stringify({ name: '@upg/sub', dependencies: { '@valdevra/types': 'workspace:*' } }, null, 2) + '\n',
      'utf8'
    );

    const upgDryLogs: string[] = [];
    const upgDryCode = await runValdevraCli(['upgrade', upgDir, '--dry-run', '--json'], {
      cwd: tmpRoot,
      log: (l) => upgDryLogs.push(l),
      error: () => {},
    });
    assert.equal(upgDryCode, 0);
    const upgDryOut = JSON.parse(upgDryLogs.join('\n')) as {
      mode: string;
      upToDate: boolean;
      updatedFiles: string[];
      findings: Array<{ code: string }>;
    };
    assert.equal(upgDryOut.mode, 'dry-run');
    assert.equal(upgDryOut.upToDate, false);
    assert.equal(upgDryOut.updatedFiles.length, 0);
    assert.ok(upgDryOut.findings.some((f) => f.code === 'VWF_UPGRADE_PACKAGE_VERSION'));
    assert.ok(upgDryOut.findings.some((f) => f.code === 'VWF_UPGRADE_WORKSPACE_PROTOCOL'));
    assert.ok(upgDryOut.findings.some((f) => f.code === 'VWF_UPGRADE_ENGINES_NODE'));
    assert.ok(upgDryOut.findings.some((f) => f.code === 'VWF_UPGRADE_MISSING_CONFIG'));

    const upgWrite = checkValdevraUpgrade(upgDir, { write: true });
    assert.equal(upgWrite.mode, 'write');
    assert.equal(upgWrite.upToDate, true);
    assert.ok(upgWrite.updatedFiles.includes('package.json'));
    assert.ok(upgWrite.updatedFiles.includes('packages/sub/package.json'));
    const upgRootPkg = JSON.parse(fs.readFileSync(path.join(upgDir, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const upgSubPkg = JSON.parse(fs.readFileSync(path.join(upgDir, 'packages/sub/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    assert.equal(upgRootPkg.dependencies['@valdevra/core'], `^${VALDEVRA_RELEASE}`);
    assert.equal(upgSubPkg.dependencies['@valdevra/types'], `^${VALDEVRA_RELEASE}`);

    // 5. valdevra docs (--list, topic lookup, --search & unknown topic exit code)
    const docsListLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['docs', '--list', '--dir', REPO_ROOT, '--json'], {
        cwd: tmpRoot,
        log: (l) => docsListLogs.push(l),
        error: () => {},
      }),
      0
    );
    const docsListOut = JSON.parse(docsListLogs.join('\n')) as {
      topics: Array<{ id: string }>;
      matchedFiles: string[];
    };
    assert.ok(docsListOut.topics.length >= 17);
    assert.ok(docsListOut.topics.some((t) => t.id === 'cli'));
    assert.ok(docsListOut.topics.some((t) => t.id === 'router'));

    const docsTopicReport = lookupValdevraDocs(REPO_ROOT, { topic: 'router' });
    assert.equal(docsTopicReport.selectedTopic?.id, 'router');
    assert.equal(docsTopicReport.selectedTopic?.packageName, '@valdevra/core/router');
    assert.ok(docsTopicReport.selectedTopic?.keyExports.includes('createRouter'));

    const docsSearchLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['docs', '--search', 'security', '--dir', REPO_ROOT, '--json'], {
        cwd: tmpRoot,
        log: (l) => docsSearchLogs.push(l),
        error: () => {},
      }),
      0
    );
    const docsSearchOut = JSON.parse(docsSearchLogs.join('\n')) as {
      topics: Array<{ id: string }>;
      matchedFiles: string[];
    };
    assert.ok(docsSearchOut.topics.some((t) => t.id === 'security'));
    assert.ok(docsSearchOut.matchedFiles.includes('SECURITY.md'));

    assert.equal(
      await runValdevraCli(['docs', 'nonexistent-topic-xyz'], {
        cwd: tmpRoot,
        log: () => {},
        error: () => {},
      }),
      1
    );

    // 6. valdevra audit seo extracts og:image and attribute-order variations cleanly (100/100)
    const seo100Dir = path.join(tmpRoot, 'seo-perfect');
    fs.mkdirSync(seo100Dir, { recursive: true });
    fs.writeFileSync(
      path.join(seo100Dir, 'index.html'),
      [
        '<!doctype html>',
        '<html lang="en">',
        '  <head>',
        '    <title>Valdevra SEO Verified App — Production Ready</title>',
        '    <meta content="Zero-config TypeScript web framework with fine-grained signals, declarative routing, validation, and built-in SEO checks." name="description" />',
        '    <link href="https://example.com/" rel="canonical" />',
        '    <meta content="/assets/og.jpg" property="og:image" />',
        '  </head>',
        '  <body><main><h1>Valdevra SEO Verified App</h1></main></body>',
        '</html>',
      ].join('\n'),
      'utf8'
    );
    const seo100Logs: string[] = [];
    assert.equal(
      await runValdevraCli(['audit', 'seo', seo100Dir, '--json'], {
        cwd: tmpRoot,
        log: (l) => seo100Logs.push(l),
        error: () => {},
      }),
      0
    );
    const seo100Out = JSON.parse(seo100Logs.join('\n')) as {
      report: { passed: boolean; score: number; errorCount: number; warningCount: number };
    };
    assert.equal(seo100Out.report.passed, true);
    assert.equal(seo100Out.report.score, 100);
    assert.equal(seo100Out.report.errorCount, 0);
    assert.equal(seo100Out.report.warningCount, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('CLI Phase 46: audit --strict warning enforcement, TLS bypass & DOM XSS static checks', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-p46-'));
  try {
    // 1. --strict escalates SEO & A11y warnings into non-zero exit codes
    const warnHtmlDir = path.join(tmpRoot, 'warn-html');
    fs.mkdirSync(warnHtmlDir, { recursive: true });
    // Valid SEO structure with missing og:image + short description => warnings only (0 errors)
    // Valid A11y with skipped heading level h1 -> h3 => warning only (0 errors)
    fs.writeFileSync(
      path.join(warnHtmlDir, 'index.html'),
      [
        '<!doctype html>',
        '<html lang="en">',
        '  <head>',
        '    <title>Valdevra Studio</title>',
        '    <meta name="description" content="Short description under 50 chars triggers warning." />',
        '    <link rel="canonical" href="https://valdevra.dev/" />',
        '  </head>',
        '  <body><main><h1>Studio</h1><h3>Section</h3></main></body>',
        '</html>',
      ].join('\n'),
      'utf8'
    );

    assert.equal(
      await runValdevraCli(['audit', 'seo', warnHtmlDir, '--json'], {
        cwd: tmpRoot,
        log: () => {},
        error: () => {},
      }),
      0
    );
    const strictSeoLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['audit', 'seo', warnHtmlDir, '--strict', '--json'], {
        cwd: tmpRoot,
        log: (l) => strictSeoLogs.push(l),
        error: () => {},
      }),
      1
    );
    const strictSeo = JSON.parse(strictSeoLogs.join('\n')) as {
      strict: boolean;
      report: { passed: boolean; errorCount: number; warningCount: number };
    };
    assert.equal(strictSeo.strict, true);
    assert.equal(strictSeo.report.errorCount, 0);
    assert.ok(strictSeo.report.warningCount >= 1);
    assert.equal(strictSeo.report.passed, false);

    assert.equal(
      await runValdevraCli(['audit', 'a11y', warnHtmlDir, '--json'], {
        cwd: tmpRoot,
        log: () => {},
        error: () => {},
      }),
      0
    );
    assert.equal(
      await runValdevraCli(['audit', 'a11y', warnHtmlDir, '--strict', '--json'], {
        cwd: tmpRoot,
        log: () => {},
        error: () => {},
      }),
      1
    );

    // 2. Security audit catches rejectUnauthorized: false, .innerHTML =, respects block comments & ignore directives
    const secProj = path.join(tmpRoot, 'sec-proj');
    fs.mkdirSync(path.join(secProj, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(secProj, 'src/client.ts'),
      [
        '/* Documentation example:',
        ' * rejectUnauthorized: false',
        ' */',
        'export function connectInsecure(opts: { rejectUnauthorized?: boolean }) {',
        '  return { ...opts, rejectUnauthorized: false };',
        '}',
        'export function injectUnsafe(el: { innerHTML: string }, html: string) {',
        '  el.innerHTML = html;',
        '}',
        'export function injectAnnotated(el: { innerHTML: string }, safeHtml: string) {',
        '  // valdevra-security-ignore SEC_STATIC_DANGEROUS_HTML',
        '  el.innerHTML = safeHtml;',
        '}',
      ].join('\n'),
      'utf8'
    );

    const secLogs: string[] = [];
    const secCode = await runValdevraCli(['audit', 'security', secProj, '--json'], {
      cwd: tmpRoot,
      log: (l) => secLogs.push(l),
      error: () => {},
    });
    assert.equal(secCode, 1);
    const secOut = JSON.parse(secLogs.join('\n')) as {
      errorCount: number;
      warningCount: number;
      issues: Array<{ code: string; line?: number }>;
    };
    const tlsFindings = secOut.issues.filter((i) => i.code === 'SEC_STATIC_TLS_BYPASS');
    assert.equal(tlsFindings.length, 1);
    assert.equal(tlsFindings[0]?.line, 5);
    const domXssFindings = secOut.issues.filter((i) => i.code === 'SEC_STATIC_DANGEROUS_HTML');
    assert.equal(domXssFindings.length, 1);
    assert.equal(domXssFindings[0]?.line, 8);

    const lintReport = lintValdevraProject(secProj);
    assert.equal(lintReport.passed, false);
    assert.ok(lintReport.issues.some((i) => i.code === 'VWF_LINT_TLS_BYPASS' && i.line === 5));
    assert.ok(lintReport.issues.some((i) => i.code === 'VWF_LINT_RAW_HTML' && i.line === 8));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 47 CLI: deploy fly-io --health-path /readyz emits fly.toml, Dockerfile & secret-safe .dockerignore', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-deploy-'));
  try {
    const appDir = path.join(tmpRoot, 'container-app');
    const codeCreate = await runValdevraCli(
      ['create', 'container-app', '--target', 'node', '--port', '4200'],
      { cwd: tmpRoot, log: () => {}, error: () => {} }
    );
    assert.equal(codeCreate, 0);

    const deployLogs: string[] = [];
    const codeDeploy = await runValdevraCli(
      ['deploy', 'fly-io', appDir, '--health-path', '/readyz', '--write', '--json'],
      { cwd: tmpRoot, log: (l) => deployLogs.push(l), error: () => {} }
    );
    assert.equal(codeDeploy, 0);
    const plan = JSON.parse(deployLogs.join('\n')) as {
      platform: string;
      writtenFiles: string[];
    };
    assert.equal(plan.platform, 'fly-io');
    assert.ok(plan.writtenFiles.includes('fly.toml'));
    assert.ok(plan.writtenFiles.includes('Dockerfile'));
    assert.ok(plan.writtenFiles.includes('.dockerignore'));

    const flyToml = fs.readFileSync(path.join(appDir, 'fly.toml'), 'utf8');
    const dockerfile = fs.readFileSync(path.join(appDir, 'Dockerfile'), 'utf8');
    const dockerignore = fs.readFileSync(path.join(appDir, '.dockerignore'), 'utf8');
    assert.match(flyToml, /path = "\/readyz"/);
    assert.match(flyToml, /kill_signal = "SIGTERM"/);
    assert.match(dockerfile, /STOPSIGNAL SIGTERM/);
    assert.match(dockerfile, /http:\/\/127\.0\.0\.1:4200\/readyz/);
    assert.match(dockerignore, /^\.env\.\*$/m);
    assert.match(dockerignore, /^!\.env\.example$/m);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 48 CLI: bench --filter / --budget-ms and preview --smoke security header parity', async () => {
  const benchLogs: string[] = [];
  const codeBench = await runValdevraCli(
    ['bench', '--filter', 'signals', '--warmup', '--budget-ms', '60000', '--json'],
    { log: (l) => benchLogs.push(l), error: () => {} }
  );
  assert.equal(codeBench, 0);
  const benchPayload = JSON.parse(benchLogs.join('\n')) as {
    filter?: string;
    warmup?: boolean;
    budgetPassed?: boolean;
    benchmarks: Array<{ id: string }>;
  };
  assert.equal(benchPayload.filter, 'signals');
  assert.equal(benchPayload.warmup, true);
  assert.equal(benchPayload.budgetPassed, true);
  assert.equal(benchPayload.benchmarks.length, 2);
  assert.ok(benchPayload.benchmarks.every((b) => b.id.startsWith('signals-')));

  const badFilterCode = await runValdevraCli(['bench', '--filter', 'nonexistent-suite'], {
    log: () => {},
    error: () => {},
  });
  assert.equal(badFilterCode, 1);

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-preview-'));
  try {
    const distDir = path.join(tmpRoot, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<html lang="en"><body><h1>Preview OK</h1></body></html>');
    const previewLogs: string[] = [];
    const previewCode = await runValdevraCli(['preview', tmpRoot, '--smoke', '--json'], {
      cwd: tmpRoot,
      log: (l) => previewLogs.push(l),
      error: () => {},
    });
    assert.equal(previewCode, 0);
    const previewJson = JSON.parse(previewLogs.join('\n')) as {
      passed: boolean;
      securityHeaders: { xContentTypeOptions: boolean; xFrameOptions: boolean };
    };
    assert.equal(previewJson.passed, true);
    assert.equal(previewJson.securityHeaders.xContentTypeOptions, true);
    assert.equal(previewJson.securityHeaders.xFrameOptions, true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 49 CLI: starter /livez & /readyz drain probes and Dockerfile devDependency pruning', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-p49-'));
  try {
    const appDir = path.join(tmpRoot, 'starter-p49');
    const createCode = await runValdevraCli(['create', 'starter-p49', '--target', 'node', '--port', '4310'], {
      cwd: tmpRoot,
      log: () => {},
      error: () => {},
    });
    assert.equal(createCode, 0);

    const serverTs = fs.readFileSync(path.join(appDir, 'server.ts'), 'utf8');
    const localCore = fs.readFileSync(path.join(appDir, 'src', 'lib', 'valdevra-core.ts'), 'utf8');
    assert.match(serverTs, /app\.get\('\/livez'/);
    assert.match(serverTs, /app\.get\('\/readyz'/);
    assert.match(serverTs, /shutdownHandle\.isShuttingDown\(\)/);
    assert.match(serverTs, /status\(503\)\.json/);
    assert.match(localCore, /isShuttingDown:\s*\(\)\s*=>\s*closing/);

    const deployCode = await runValdevraCli(
      ['deploy', 'docker-node', appDir, '--health-path', '/readyz', '--write'],
      { cwd: appDir, log: () => {}, error: () => {} }
    );
    assert.equal(deployCode, 0);
    const dockerfile = fs.readFileSync(path.join(appDir, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /RUN npm run build && npm prune --omit=dev/);
    assert.match(dockerfile, /http:\/\/127\.0\.0\.1:4310\/readyz/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 50 CLI: lexical lint/security scan catches sinks after URLs, division, and block comments without false positives', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-p50-sec-'));
  try {
    const srcDir = path.join(tmpRoot, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'tricky.ts'),
      [
        'export function afterUrl(input: string) {',
        '  const endpoint = "https://example.com/api/v1"; return eval(input);',
        '}',
        'export function betweenDivisions(a: number, b: number, c: number, d: number, code: string) {',
        '  const r = a / b; eval(code); return r + c / d;',
        '}',
        '/* multi-line',
        '   comment */ export function afterBlockClose(el: { innerHTML: string }, s: string) { el.innerHTML = s; }',
        'export const safeTemplate = (x: string) => `${eval(x)}`;',
        '// const safeComment = eval("ignored"); rejectUnauthorized: false;',
        'export const safeDoc = "Example only: rejectUnauthorized: false and eval(foo)";',
        '/* cors({ origin: "*" }) */',
        'export const safeUrlWithSlashes = "https://example.com/docs";',
      ].join('\n'),
      'utf8'
    );

    const secLogs: string[] = [];
    const secCode = await runValdevraCli(['audit', 'security', tmpRoot, '--json'], {
      cwd: tmpRoot,
      log: (l) => secLogs.push(l),
      error: () => {},
    });
    assert.equal(secCode, 1);
    const secOut = JSON.parse(secLogs.join('\n')) as {
      errorCount: number;
      warningCount: number;
      issues: Array<{ code: string; line?: number }>;
    };
    const evalLines = secOut.issues
      .filter((i) => i.code === 'SEC_STATIC_EVAL')
      .map((i) => i.line)
      .sort((a, b) => (a ?? 0) - (b ?? 0));
    assert.deepEqual(evalLines, [2, 5, 9]);
    const htmlLines = secOut.issues
      .filter((i) => i.code === 'SEC_STATIC_DANGEROUS_HTML')
      .map((i) => i.line);
    assert.deepEqual(htmlLines, [8]);
    assert.equal(
      secOut.issues.filter((i) => i.code === 'SEC_STATIC_TLS_BYPASS').length,
      0,
      'must not flag rejectUnauthorized: false inside comments or documentation strings'
    );
    assert.equal(
      secOut.issues.filter((i) => i.code === 'SEC_WILDCARD_CORS').length,
      0,
      'must not flag wildcard cors() inside block comments'
    );

    const lintReport = lintValdevraProject(tmpRoot);
    assert.equal(lintReport.passed, false);
    const lintEvalLines = lintReport.issues
      .filter((i) => i.code === 'VWF_LINT_DYNAMIC_EVAL')
      .map((i) => i.line)
      .sort((a, b) => (a ?? 0) - (b ?? 0));
    assert.deepEqual(lintEvalLines, [2, 5, 9]);
    assert.ok(lintReport.issues.some((i) => i.code === 'VWF_LINT_RAW_HTML' && i.line === 8));
    assert.equal(lintReport.issues.filter((i) => i.code === 'VWF_LINT_TLS_BYPASS').length, 0);
    assert.equal(lintReport.issues.filter((i) => i.code === 'VWF_LINT_CORS_WILDCARD').length, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 50 CLI: valdevra test and typecheck parse flags, validate options, and emit structured JSON', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-cli-p50-cmd-'));
  try {
    const testFile = path.join(tmpRoot, 'sample.test.mjs');
    fs.writeFileSync(
      testFile,
      [
        "import test from 'node:test';",
        "import assert from 'node:assert/strict';",
        "test('math add', () => { assert.equal(2 + 2, 4); });",
        "test('other case', () => { assert.equal(1 + 1, 2); });",
      ].join('\n'),
      'utf8'
    );

    // Dry-run JSON with flags & explicit file target
    const dryLogs: string[] = [];
    const dryCode = await runValdevraCli(
      [
        'test',
        tmpRoot,
        'sample.test.mjs',
        '--filter',
        'math add',
        '--concurrency',
        '2',
        '--reporter',
        'tap',
        '--timeout',
        '5000',
        '--only',
        '--dry-run',
        '--json',
      ],
      { cwd: tmpRoot, log: (l) => dryLogs.push(l), error: () => {} }
    );
    assert.equal(dryCode, 0);
    const dryOut = JSON.parse(dryLogs.join('\n')) as {
      dryRun: boolean;
      runner: string;
      cwd: string;
      args: string[];
    };
    const isBunRuntime = Boolean((process.versions as Record<string, unknown>).bun);
    assert.equal(dryOut.dryRun, true);
    assert.equal(dryOut.runner, isBunRuntime ? 'bun' : 'node');
    assert.equal(dryOut.cwd, tmpRoot);
    if (isBunRuntime) {
      assert.equal(dryOut.args[0], 'test');
      assert.ok(dryOut.args.includes('--test-name-pattern'));
      assert.ok(dryOut.args.includes('math add'));
      assert.ok(dryOut.args.includes('--concurrency'));
      assert.ok(dryOut.args.includes('2'));
      assert.ok(dryOut.args.includes('--timeout'));
      assert.ok(dryOut.args.includes('5000'));
      assert.ok(dryOut.args.includes('--only'));
    } else {
      assert.ok(dryOut.args.includes('--test'));
      assert.ok(dryOut.args.includes('--test-name-pattern=math add'));
      assert.ok(dryOut.args.includes('--test-concurrency=2'));
      assert.ok(dryOut.args.includes('--test-reporter=tap'));
      assert.ok(dryOut.args.includes('--test-timeout=5000'));
      assert.ok(dryOut.args.includes('--test-only'));
    }
    assert.ok(dryOut.args.includes('sample.test.mjs'));

    // Real execution with --filter and --json
    const runLogs: string[] = [];
    const runCode = await runValdevraCli(
      ['test', tmpRoot, 'sample.test.mjs', '--filter', 'math add', '--json'],
      { cwd: tmpRoot, log: (l) => runLogs.push(l), error: () => {} }
    );
    assert.equal(runCode, 0);
    const runOut = JSON.parse(runLogs.join('\n')) as {
      passed: boolean;
      exitCode: number;
      stdout: string;
      stderr?: string;
    };
    assert.equal(runOut.passed, true);
    assert.equal(runOut.exitCode, 0);
    assert.match(`${runOut.stdout}\n${runOut.stderr ?? ''}`, /math add/);

    // Isolated temp directory with .tsx test must resolve tsx loader as file:// URL on Node, or run natively on Bun
    const tsxDryLogs: string[] = [];
    const tsxDryCode = await runValdevraCli(
      ['test', tmpRoot, 'sample.test.tsx', '--dry-run', '--json'],
      { cwd: tmpRoot, log: (l) => tsxDryLogs.push(l), error: () => {} }
    );
    assert.equal(tsxDryCode, 0);
    const tsxDryOut = JSON.parse(tsxDryLogs.join('\n')) as {
      runner: string;
      args: string[];
    };
    if (isBunRuntime) {
      assert.equal(tsxDryOut.runner, 'bun');
      assert.equal(tsxDryOut.args[0], 'test');
    } else {
      assert.equal(tsxDryOut.runner, 'node+tsx');
      assert.equal(tsxDryOut.args[0], '--import');
      assert.match(tsxDryOut.args[1], /^file:\/\/.*\/node_modules\/tsx\/dist\/loader\.mjs$/);
    }

    // Invalid option values fail closed
    const errLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['test', tmpRoot, '--concurrency', '0'], {
        cwd: tmpRoot,
        log: () => {},
        error: (l) => errLogs.push(l),
      }),
      1
    );
    assert.equal(
      await runValdevraCli(['test', tmpRoot, '--reporter', 'unknown'], {
        cwd: tmpRoot,
        log: () => {},
        error: (l) => errLogs.push(l),
      }),
      1
    );
    assert.equal(
      await runValdevraCli(['test', tmpRoot, '--timeout', '-5'], {
        cwd: tmpRoot,
        log: () => {},
        error: (l) => errLogs.push(l),
      }),
      1
    );

    // typecheck --project missing config fails closed with structured JSON
    const tcMissingLogs: string[] = [];
    const tcMissingCode = await runValdevraCli(
      ['typecheck', tmpRoot, '--project', 'tsconfig.missing.json', '--json'],
      { cwd: tmpRoot, log: (l) => tcMissingLogs.push(l), error: () => {} }
    );
    assert.equal(tcMissingCode, 1);
    const tcMissing = JSON.parse(tcMissingLogs.join('\n')) as { passed: boolean; error: string };
    assert.equal(tcMissing.passed, false);
    assert.match(tcMissing.error, /not found/i);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 51: preview rejects invalid ports, verifies all 4 security headers in smoke, and serves RFC 304 without content-length', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-phase51-preview-'));
  try {
    const distDir = path.join(tmpRoot, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><body>ok</body></html>', 'utf8');

    // Invalid --port values fail closed (including empty string, negative, out-of-range, non-numeric)
    for (const badArgs of [
      ['--port', ''],
      ['--port', '   '],
      ['--port=-1'],
      ['--port', '65536'],
      ['--port', 'abc'],
      ['--port', '1e2'],
    ]) {
      const errs: string[] = [];
      const code = await runValdevraCli(['preview', tmpRoot, ...badArgs, '--dry-run'], {
        cwd: tmpRoot,
        log: () => {},
        error: (l) => errs.push(l),
      });
      assert.equal(code, 1, `expected ${badArgs.join(' ')} to fail closed`);
      assert.match(errs.join('\n'), /Invalid --port/i);
    }

    // --port 0 is allowed in dry-run (ephemeral port)
    const dryLogs: string[] = [];
    const dryCode = await runValdevraCli(['preview', tmpRoot, '--port', '0', '--dry-run', '--json'], {
      cwd: tmpRoot,
      log: (l) => dryLogs.push(l),
      error: () => {},
    });
    assert.equal(dryCode, 0);
    const dryJson = JSON.parse(dryLogs.join('\n')) as { port: number; mode: string };
    assert.equal(dryJson.mode, 'dry-run');
    assert.equal(dryJson.port, 0);

    // --smoke --json validates all 4 security headers
    const smokeLogs: string[] = [];
    const smokeCode = await runValdevraCli(['preview', tmpRoot, '--smoke', '--json'], {
      cwd: tmpRoot,
      log: (l) => smokeLogs.push(l),
      error: () => {},
    });
    assert.equal(smokeCode, 0);
    const smokeJson = JSON.parse(smokeLogs.join('\n')) as {
      passed: boolean;
      status: number;
      etag: string;
      conditionalNotModified: boolean;
      securityHeaders: {
        xContentTypeOptions: boolean;
        xFrameOptions: boolean;
        referrerPolicy: boolean;
        crossOriginOpenerPolicy: boolean;
      };
    };
    assert.equal(smokeJson.passed, true);
    assert.equal(smokeJson.status, 200);
    assert.equal(smokeJson.conditionalNotModified, true);
    assert.equal(smokeJson.securityHeaders.xContentTypeOptions, true);
    assert.equal(smokeJson.securityHeaders.xFrameOptions, true);
    assert.equal(smokeJson.securityHeaders.referrerPolicy, true);
    assert.equal(smokeJson.securityHeaders.crossOriginOpenerPolicy, true);
    assert.match(smokeJson.etag, /^W\/".+"$/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 51: migrate enforces path-traversal guard, pre-validates duplicates/missing/empty before atomic write, tracks .down.sql, and validates --steps', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-phase51-migrate-'));
  try {
    const migDir = path.join(tmpRoot, 'migrations');
    fs.mkdirSync(migDir, { recursive: true });

    // Path traversal guard on --dir
    const travErrs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'status', tmpRoot, '--dir', '../outside'], {
        cwd: tmpRoot,
        log: () => {},
        error: (l) => travErrs.push(l),
      }),
      1
    );
    assert.match(travErrs.join('\n'), /unsafe migrations directory/i);

    // Duplicate version detection
    fs.writeFileSync(path.join(migDir, '0001_alpha.sql'), 'CREATE TABLE alpha (id INT);', 'utf8');
    fs.writeFileSync(path.join(migDir, '0001_beta.sql'), 'CREATE TABLE beta (id INT);', 'utf8');
    const dupStatusLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'status', tmpRoot, '--json'], {
        cwd: tmpRoot,
        log: (l) => dupStatusLogs.push(l),
        error: () => {},
      }),
      0
    );
    const dupStatus = JSON.parse(dupStatusLogs.join('\n')) as {
      healthy: boolean;
      duplicateVersions: Array<{ version: number; files: string[] }>;
      migrations: Array<{ status: string }>;
    };
    assert.equal(dupStatus.healthy, false);
    assert.equal(dupStatus.duplicateVersions.length, 1);
    assert.equal(dupStatus.duplicateVersions[0].version, 1);
    assert.ok(dupStatus.migrations.every((m) => m.status === 'DUPLICATE'));

    const dupUpLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'up', tmpRoot, '--json'], {
        cwd: tmpRoot,
        log: (l) => dupUpLogs.push(l),
        error: () => {},
      }),
      1
    );
    const dupUp = JSON.parse(dupUpLogs.join('\n')) as { passed: boolean; duplicateVersions: unknown[] };
    assert.equal(dupUp.passed, false);
    assert.equal(dupUp.duplicateVersions.length, 1);
    assert.equal(fs.existsSync(path.join(tmpRoot, '.valdevra', 'migrations.json')), false);

    // Remove duplicate, add paired .down.sql and an empty second migration
    fs.unlinkSync(path.join(migDir, '0001_beta.sql'));
    fs.writeFileSync(path.join(migDir, '0001_alpha.down.sql'), 'DROP TABLE alpha;', 'utf8');
    fs.writeFileSync(path.join(migDir, '0002_empty.sql'), '   \n\t  ', 'utf8');

    // Empty second pending migration fails BEFORE mutating state or applying 0001
    const emptyUpLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'up', tmpRoot, '--json'], {
        cwd: tmpRoot,
        log: (l) => emptyUpLogs.push(l),
        error: () => {},
      }),
      1
    );
    const emptyUp = JSON.parse(emptyUpLogs.join('\n')) as { passed: boolean; empty: string[]; applied: unknown[] };
    assert.equal(emptyUp.passed, false);
    assert.deepEqual(emptyUp.empty, ['0002_empty.sql']);
    assert.deepEqual(emptyUp.applied, []);
    assert.equal(fs.existsSync(path.join(tmpRoot, '.valdevra', 'migrations.json')), false);

    // Populate 0002, apply atomically, verify hasDownSql and no temp files left behind
    fs.writeFileSync(path.join(migDir, '0002_empty.sql'), 'CREATE TABLE beta (id INT);', 'utf8');
    const upLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'up', tmpRoot, '--json'], {
        cwd: tmpRoot,
        log: (l) => upLogs.push(l),
        error: () => {},
      }),
      0
    );
    const upOut = JSON.parse(upLogs.join('\n')) as { passed: boolean; applied: Array<{ version: number }> };
    assert.equal(upOut.passed, true);
    assert.deepEqual(upOut.applied.map((a) => a.version), [1, 2]);
    const stateEntries = fs.readdirSync(path.join(tmpRoot, '.valdevra'));
    assert.deepEqual(stateEntries, ['migrations.json']);

    // Check status reports hasDownSql accurately
    const okStatusLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'status', tmpRoot, '--json'], {
        cwd: tmpRoot,
        log: (l) => okStatusLogs.push(l),
        error: () => {},
      }),
      0
    );
    const okStatus = JSON.parse(okStatusLogs.join('\n')) as {
      healthy: boolean;
      migrations: Array<{ version: number; status: string; hasDownSql: boolean }>;
    };
    assert.equal(okStatus.healthy, true);
    assert.equal(okStatus.migrations.find((m) => m.version === 1)?.hasDownSql, true);
    assert.equal(okStatus.migrations.find((m) => m.version === 2)?.hasDownSql, false);

    // Missing applied migration file detected and blocks up
    fs.unlinkSync(path.join(migDir, '0002_empty.sql'));
    const missStatusLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'status', tmpRoot, '--json'], {
        cwd: tmpRoot,
        log: (l) => missStatusLogs.push(l),
        error: () => {},
      }),
      0
    );
    const missStatus = JSON.parse(missStatusLogs.join('\n')) as {
      healthy: boolean;
      missingApplied: Array<{ version: number; status: string }>;
    };
    assert.equal(missStatus.healthy, false);
    assert.equal(missStatus.missingApplied.length, 1);
    assert.equal(missStatus.missingApplied[0].version, 2);
    assert.equal(missStatus.missingApplied[0].status, 'MISSING');

    const missUpLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'up', tmpRoot, '--json'], {
        cwd: tmpRoot,
        log: (l) => missUpLogs.push(l),
        error: () => {},
      }),
      1
    );
    const missUp = JSON.parse(missUpLogs.join('\n')) as { passed: boolean; missingApplied: Array<{ version: number }> };
    assert.equal(missUp.passed, false);
    assert.equal(missUp.missingApplied[0].version, 2);

    // Invalid --steps values fail closed
    for (const badArgs of [
      ['--steps', '0'],
      ['--steps=-2'],
      ['--steps', '1.5'],
      ['--steps', '1e2'],
      ['--steps', 'abc'],
      ['--steps', ''],
    ]) {
      const errs: string[] = [];
      assert.equal(
        await runValdevraCli(['migrate', 'down', tmpRoot, ...badArgs], {
          cwd: tmpRoot,
          log: () => {},
          error: (l) => errs.push(l),
        }),
        1,
        `expected ${badArgs.join(' ')} to fail closed`
      );
      assert.match(errs.join('\n'), /Invalid --steps/i);
    }

    // Valid rollback down --steps 2 reports hasDownSql and leaves no temp files
    const downLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['migrate', 'down', tmpRoot, '--steps', '2', '--json'], {
        cwd: tmpRoot,
        log: (l) => downLogs.push(l),
        error: () => {},
      }),
      0
    );
    const downOut = JSON.parse(downLogs.join('\n')) as {
      passed: boolean;
      reverted: Array<{ version: number; hasDownSql: boolean }>;
    };
    assert.equal(downOut.passed, true);
    assert.deepEqual(
      downOut.reverted.map((r) => ({ version: r.version, hasDownSql: r.hasDownSql })),
      [
        { version: 2, hasDownSql: false },
        { version: 1, hasDownSql: true },
      ]
    );
    assert.deepEqual(fs.readdirSync(path.join(tmpRoot, '.valdevra')), ['migrations.json']);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 52: create/init/generate/workflow commands validate options fail-closed, catch unknown flags, and emit offline missing-package hints', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-phase52-cli-'));
  try {
    // 1. create rejects invalid --target, --routing, --port, and unknown flags
    for (const args of [
      ['create', 'bad-app', '--target', 'invalid', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--routing', 'hash', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--port', '0', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--port=-1', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--port', '65536', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--port', 'abc', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--port', '1e2', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--port', '', '--out', path.join(tmpRoot, 'a')],
      ['create', 'bad-app', '--bogus-flag'],
    ]) {
      const errs: string[] = [];
      assert.equal(
        await runValdevraCli(args, { cwd: tmpRoot, log: () => {}, error: (l) => errs.push(l) }),
        1,
        `expected ${args.join(' ')} to fail closed`
      );
      assert.ok(errs.length > 0);
    }

    // 2. init rejects invalid --target, --routing, --port, and unknown flags
    const initDir = path.join(tmpRoot, 'init-proj');
    fs.mkdirSync(initDir, { recursive: true });
    for (const args of [
      ['init', initDir, '--target', 'bogus'],
      ['init', initDir, '--routing', 'spa'],
      ['init', initDir, '--port', '0'],
      ['init', initDir, '--port', '70000'],
      ['init', initDir, '--port', 'nope'],
      ['init', initDir, '--unknown-flag'],
    ]) {
      const errs: string[] = [];
      assert.equal(
        await runValdevraCli(args, { cwd: tmpRoot, log: () => {}, error: (l) => errs.push(l) }),
        1,
        `expected ${args.join(' ')} to fail closed`
      );
      assert.ok(errs.length > 0);
    }

    // 3. generate rejects unknown flags and invalid --revalidate, --method, --mode
    for (const args of [
      ['generate', 'plugin', 'demo', '--unknown', '--out', initDir],
      ['generate', 'route', 'pricing', '--revalidate', '0', '--out', initDir],
      ['generate', 'route', 'pricing', '--revalidate=-5', '--out', initDir],
      ['generate', 'route', 'pricing', '--revalidate', 'abc', '--out', initDir],
      ['generate', 'route', 'pricing', '--revalidate', '1e2', '--out', initDir],
      ['generate', 'api', 'hook', '--method', 'TRACE', '--out', initDir],
      ['generate', 'workflow', 'deploy', '--mode', 'dag', '--out', initDir],
      ['format', initDir, '--bogus'],
      ['upgrade', initDir, '--bogus'],
      ['docs', '--bogus'],
    ]) {
      const errs: string[] = [];
      assert.equal(
        await runValdevraCli(args, { cwd: tmpRoot, log: () => {}, error: (l) => errs.push(l) }),
        1,
        `expected ${args.join(' ')} to fail closed`
      );
      assert.ok(errs.length > 0);
    }

    // 4. Fresh offline starter: generate resource stays quiet; generate plugin & graphql emit install hints
    const starterDir = path.join(tmpRoot, 'offline-starter');
    assert.equal(
      await runValdevraCli(['create', 'offline-starter', '--target', 'node', '--out', starterDir], {
        cwd: tmpRoot,
        log: () => {},
        error: () => {},
      }),
      0
    );

    const resLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['generate', 'resource', 'Note', '--fields', 'body:string', '--out', starterDir], {
        cwd: tmpRoot,
        log: (l) => resLogs.push(l),
        error: () => {},
      }),
      0
    );
    assert.ok(!resLogs.some((l) => l.includes('private workspace package(s)')));

    const pluginLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['generate', 'plugin', 'metrics-hook', '--out', starterDir], {
        cwd: tmpRoot,
        log: (l) => pluginLogs.push(l),
        error: () => {},
      }),
      0
    );
    assert.ok(
      pluginLogs.some(
        (l) => l.includes('Valdevra package(s) (@valdevra/core)') && l.includes('npm install valdevra')
      ),
      `expected accurate @valdevra/core hint, got: ${pluginLogs.join(' | ')}`
    );

    const gqlLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['generate', 'graphql', 'Orders', '--out', starterDir], {
        cwd: tmpRoot,
        log: (l) => gqlLogs.push(l),
        error: () => {},
      }),
      0
    );
    assert.ok(
      gqlLogs.some(
        (l) => l.includes('Valdevra package(s) (@valdevra/server)') && l.includes('npm install valdevra')
      ),
      `expected accurate @valdevra/server hint, got: ${gqlLogs.join(' | ')}`
    );

    // 5. Declaring @valdevra/core in package.json suppresses the hint
    const pkgPath = path.join(starterDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { dependencies?: Record<string, string> };
    pkg.dependencies = { ...(pkg.dependencies ?? {}), '@valdevra/core': `^${VALDEVRA_RELEASE}` };
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), 'utf8');

    const pluginDeclaredLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['generate', 'plugin', 'metrics-hook-2', '--out', starterDir], {
        cwd: tmpRoot,
        log: (l) => pluginDeclaredLogs.push(l),
        error: () => {},
      }),
      0
    );
    assert.ok(!pluginDeclaredLogs.some((l) => l.includes('private workspace package(s)')));

    // 6. Installing @valdevra/server under node_modules suppresses the hint even if undeclared
    fs.mkdirSync(path.join(starterDir, 'node_modules', '@valdevra', 'server'), { recursive: true });
    const gqlInstalledLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['generate', 'graphql', 'Catalog', '--out', starterDir], {
        cwd: tmpRoot,
        log: (l) => gqlInstalledLogs.push(l),
        error: () => {},
      }),
      0
    );
    assert.ok(!gqlInstalledLogs.some((l) => l.includes('private workspace package(s)')));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 53: audit, lint, bench, analyze, cache, build, inspect, dev/start, and deploy reject invalid flags and option values fail-closed', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-phase53-cli-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'src', 'index.ts'), 'export const ok = true;\n', 'utf8');

    // Unknown flags across all remaining CLI commands fail closed with exit 1 instead of throwing
    for (const args of [
      ['audit', 'a11y', tmpRoot, '--bogus'],
      ['lint', tmpRoot, '--bogus'],
      ['bench', '--bogus'],
      ['analyze', tmpRoot, '--bogus'],
      ['cache', 'stats', tmpRoot, '--bogus'],
      ['build', tmpRoot, '--bogus'],
      ['inspect', 'all', tmpRoot, '--bogus'],
      ['dev', tmpRoot, '--bogus'],
      ['start', tmpRoot, '--bogus'],
      ['deploy', 'fly-io', tmpRoot, '--bogus'],
    ]) {
      const errs: string[] = [];
      assert.equal(
        await runValdevraCli(args, { cwd: tmpRoot, log: () => {}, error: (l) => errs.push(l) }),
        1,
        `expected ${args.join(' ')} to fail closed`
      );
      assert.ok(errs.length > 0);
    }

    // Semantic fail-closed validations (no silent fallback)
    for (const [args, expectedErr] of [
      [['audit', 'bogus-kind'], /Unknown audit target/i],
      [['bench', '--budget-ms', ''], /Invalid --budget-ms/i],
      [['bench', '--budget-ms=-10'], /Invalid --budget-ms/i],
      [['analyze', tmpRoot, '--target', 'bogus'], /Invalid --target/i],
      [['analyze', tmpRoot, '--budget-kb', '0'], /Invalid --budget-kb/i],
      [['analyze', tmpRoot, '--budget-kb=-5'], /Invalid --budget-kb/i],
      [['analyze', tmpRoot, '--budget-kb', 'abc'], /Invalid --budget-kb/i],
      [['build', tmpRoot, '--target', 'bogus'], /Invalid --target/i],
      [['build', tmpRoot, '--define', 'MISSING_EQUALS'], /Invalid --define/i],
      [['build', tmpRoot, '--alias', 'MISSING_EQUALS'], /Invalid --alias/i],
      [['dev', tmpRoot, '--target', 'bogus'], /Invalid --target/i],
      [['dev', tmpRoot, '--port', '0'], /Invalid --port/i],
      [['dev', tmpRoot, '--port', '70000'], /Invalid --port/i],
      [['dev', tmpRoot, '--debounce', '5'], /Invalid --debounce/i],
      [['dev', tmpRoot, '--debounce', 'abc'], /Invalid --debounce/i],
      [['deploy', 'fly-io', tmpRoot, '--health-path', '../etc/passwd'], /Invalid --health-path/i],
      [['deploy', 'fly-io', tmpRoot, '--health-path', 'no-leading-slash'], /Invalid --health-path/i],
      [['deploy', 'fly-io', tmpRoot, '--health-path', '/bad?query=1'], /Invalid --health-path/i],
    ] as Array<[string[], RegExp]>) {
      const errs: string[] = [];
      assert.equal(
        await runValdevraCli(args, { cwd: tmpRoot, log: () => {}, error: (l) => errs.push(l) }),
        1,
        `expected ${args.join(' ')} to fail closed`
      );
      assert.match(errs.join('\n'), expectedErr);
    }

    // Valid ancestor tsc resolution works in temp project via lint --typecheck
    const tcErrLogs: string[] = [];
    const lintCode = await runValdevraCli(['lint', tmpRoot, '--json'], {
      cwd: tmpRoot,
      log: () => {},
      error: (l) => tcErrLogs.push(l),
    });
    assert.equal(lintCode, 0);

    // Valid --health-path succeeds on deploy
    const depLogs: string[] = [];
    const depCode = await runValdevraCli(
      ['deploy', 'fly-io', tmpRoot, '--health-path', '/readyz', '--dry-run', '--json'],
      { cwd: tmpRoot, log: (l) => depLogs.push(l), error: () => {} }
    );
    assert.equal(depCode, 0);
    assert.match(depLogs.join('\n'), /\/readyz/);

    // Runtime alias --target node normalizes cleanly to server in analyze & build
    const nodeAnalyzeLogs: string[] = [];
    assert.equal(
      await runValdevraCli(['analyze', tmpRoot, '--target', 'node', '--json'], {
        cwd: tmpRoot,
        log: (l) => nodeAnalyzeLogs.push(l),
        error: () => {},
      }),
      0
    );
    const parsedAnalyze = JSON.parse(nodeAnalyzeLogs.join('\n')) as { target: string };
    assert.equal(parsedAnalyze.target, 'server');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Phase 65: all 18 scaffold generators and starter project compile cleanly under strict tsc', () => {
  const sampleFields = [
    { name: 'title', type: 'string' as const },
    { name: 'count', type: 'number' as const },
    { name: 'active', type: 'boolean' as const },
  ];

  const starter = generateProjectFiles(defineConfig({ appName: 'audit-starter', target: 'node' }));
  const allFiles = [
    ...starter.map((f) => ({ path: f.path, content: f.content })),
    ...codegen.generateResourceScaffold({ resourceName: 'Order', fields: sampleFields }),
    ...codegen.generateApiScaffold({ apiName: 'HealthCheck', method: 'GET', apiPath: '/api/health' }),
    ...codegen.generateSchemaScaffold({ schemaName: 'Customer', fields: sampleFields }),
    ...codegen.generatePluginScaffold({ pluginId: 'request-timer', name: 'Request Timer', coreImportPath: 'valdevra' }),
    ...codegen.generateRouteScaffold({ routeName: 'pricing', routePath: '/pricing', isr: true, revalidateSeconds: 30, serverImportPath: 'valdevra/server' }),
    ...codegen.generateRouteScaffold({ routeName: 'docs', routePath: '/docs', layout: true, action: true, serverImportPath: 'valdevra/server' }),
    ...codegen.generateComponentScaffold({ componentName: 'StatusBanner', coreImportPath: 'valdevra', reactImportPath: 'valdevra/react' }),
    ...codegen.generateMiddlewareScaffold({ middlewareName: 'RequestId', coreImportPath: 'valdevra/server' }),
    ...codegen.generateAgentScaffold({ agentName: 'BillingHelper', model: 'openai:gpt-4o-mini', aiAgentsImportPath: 'valdevra/ai/agents', aiCoreImportPath: 'valdevra/ai/core', coreImportPath: 'valdevra' }),
    ...codegen.generateAiToolScaffold({ toolName: 'IssueRefund', fields: sampleFields, requireApproval: true, aiCoreImportPath: 'valdevra/ai/core', coreImportPath: 'valdevra' }),
    ...codegen.generateWorkflowScaffold({ workflowName: 'ReleaseCheck', mode: 'graph', aiAgentsImportPath: 'valdevra/ai/agents', aiCoreImportPath: 'valdevra/ai/core' }),
    ...codegen.generateWorkflowScaffold({ workflowName: 'SeqCheck', mode: 'sequential', aiAgentsImportPath: 'valdevra/ai/agents', aiCoreImportPath: 'valdevra/ai/core' }),
    ...codegen.generateWorkflowScaffold({ workflowName: 'ParCheck', mode: 'parallel', aiAgentsImportPath: 'valdevra/ai/agents', aiCoreImportPath: 'valdevra/ai/core' }),
    ...codegen.generateEvalScaffold({ evalName: 'SupportSuite', aiEvalsImportPath: 'valdevra/ai/evals', aiAgentsImportPath: 'valdevra/ai/agents', aiCoreImportPath: 'valdevra/ai/core' }),
    ...codegen.generateMcpServerScaffold({ serverName: 'WorkspaceTools', aiProtocolsImportPath: 'valdevra/ai/protocols', aiCoreImportPath: 'valdevra/ai/core', coreImportPath: 'valdevra' }),
    ...codegen.generateGraphqlScaffold({ schemaName: 'Invoice', serverImportPath: 'valdevra/server' }),
    ...codegen.generateRscScaffold({ componentName: 'SummaryPanel', serverImportPath: 'valdevra/server' }),
    ...codegen.generateViewScaffold({ viewName: 'TaskCard', coreImportPath: 'valdevra' }),
    ...codegen.generateFormScaffold({ formName: 'LoginForm', fields: sampleFields, coreImportPath: 'valdevra' }),
    ...codegen.generateI18nScaffold({ catalogName: 'billing', locales: ['en', 'es'], coreImportPath: 'valdevra' }),
    ...codegen.generateModuleScaffold({ moduleName: 'MetricsFeed', coreImportPath: 'valdevra' }),
  ];

  assert.equal(allFiles.length, 57);

  const tmpDir = fs.mkdtempSync(path.join(REPO_ROOT, 'scripts', '.scaffold-tsc-'));
  try {
    for (const file of allFiles) {
      const target = path.join(tmpDir, file.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content);
    }
    fs.writeFileSync(
      path.join(tmpDir, 'tsconfig.json'),
      JSON.stringify({
        extends: '../../tsconfig.json',
        compilerOptions: { types: ['node'] },
        include: ['src/**/*.ts', 'src/**/*.tsx'],
      })
    );
    const tscBin = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(process.execPath, [tscBin, '--project', path.join(tmpDir, 'tsconfig.json')], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });

    const tsxBin = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const generatedTests = allFiles
      .filter((f) => f.path.endsWith('.test.ts') || f.path.endsWith('.test.tsx'))
      .map((f) => path.join(tmpDir, f.path));
    assert.equal(generatedTests.length, 22);
    const isBunRuntime = Boolean((process.versions as Record<string, unknown>).bun);
    execFileSync(
      process.execPath,
      isBunRuntime ? ['test', ...generatedTests] : [tsxBin, '--test', ...generatedTests],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      }
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 66: all 5 deploy bundles compile strictly against starter project and edge handlers serve /api/health', async () => {
  const platforms: DeployPlatform[] = [
    'cloudflare-workers',
    'vercel-edge',
    'deno-deploy',
    'fly-io',
    'docker-node',
  ];
  const typeRoot = path.join(REPO_ROOT, 'node_modules', '@types');
  const tscBin = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const tsxBin = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');

  for (const platform of platforms) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `valdevra-deploy-check-${platform}-`));
    try {
      const target = platform === 'fly-io' || platform === 'docker-node' ? 'node' : 'edge';
      const cfg = defineConfig({ appName: 'dep-audit', target, routing: 'file-based', port: 3000 });
      const base = generateProjectFiles(cfg);
      const bundle = generateDeployBundle({ platform, config: cfg, healthPath: '/readyz' });
      for (const file of [...base, ...bundle]) {
        const dest = path.join(tmpDir, file.path);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, file.content, 'utf8');
      }
      if (platform === 'deno-deploy') {
        fs.writeFileSync(
          path.join(tmpDir, 'deno-ambient.d.ts'),
          'declare const Deno: { serve(opts: { port: number }, handler: (req: Request) => Promise<Response> | Response): unknown };\n',
          'utf8'
        );
      }
      const include = [...base, ...bundle]
        .filter((f) => /\.tsx?$/.test(f.path))
        .map((f) => f.path);
      if (platform === 'deno-deploy') include.push('deno-ambient.d.ts');

      fs.writeFileSync(
        path.join(tmpDir, 'tsconfig.audit.json'),
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            allowImportingTsExtensions: true,
            strict: true,
            skipLibCheck: true,
            noEmit: true,
            typeRoots: [typeRoot],
            types: ['node'],
            paths: { '@valdevra/core': ['./src/lib/valdevra-core.ts'] },
          },
          include,
        }),
        'utf8'
      );

      execFileSync(process.execPath, [tscBin, '-p', path.join(tmpDir, 'tsconfig.audit.json')], {
        cwd: tmpDir,
        encoding: 'utf8',
      });

      if (platform === 'cloudflare-workers' || platform === 'vercel-edge') {
        const entryRel = platform === 'cloudflare-workers' ? './deploy/cloudflare/_worker.ts' : './api/valdevra-edge.ts';
        const smokeScript =
          platform === 'cloudflare-workers'
            ? `import worker from '${entryRel}'; (async () => { const r = await worker.fetch(new Request('http://localhost/api/health')); if (r.status !== 200) process.exit(2); const j = await r.json(); if (j.ok !== true) process.exit(3); })().catch((e) => { console.error(e); process.exit(1); });`
            : `import handler from '${entryRel}'; (async () => { const r = await handler(new Request('http://localhost/api/health')); if (r.status !== 200) process.exit(2); const j = await r.json(); if (j.ok !== true) process.exit(3); })().catch((e) => { console.error(e); process.exit(1); });`;
        execFileSync(process.execPath, [tsxBin, '-e', smokeScript], {
          cwd: tmpDir,
          encoding: 'utf8',
        });
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test('ADR-266: cli.ts brackets bare IPv6 host literals when constructing dev/preview request base URLs', () => {
  const cliSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/valdevra/cli.ts'), 'utf8');
  assert.ok(cliSrc.includes('function formatUrlBaseHost(host: string): string'));
  const uses = cliSrc.match(/new URL\(req\.url \?\? '\/', `http:\/\/\$\{formatUrlBaseHost\(host\)\}`\)/g) ?? [];
  assert.equal(uses.length, 2);
});

test('ADR-267: generateDeployBundle falls back to /api/health on untrimmed control chars in healthPath', () => {
  const cfg = defineConfig({ appName: 'adr267-app', port: 3000 });
  for (const badPath of ['/readyz\n', '\r/readyz', '\t/readyz']) {
    const bundle = generateDeployBundle({ platform: 'cloudflare-workers', config: cfg, healthPath: badPath });
    const worker = bundle.find((f) => f.path.endsWith('_worker.ts'));
    assert.ok(worker, 'Expected cloudflare _worker.ts');
    assert.ok(worker.content.includes('/api/health'));
    assert.ok(!worker.content.includes('/readyz'));
  }
});

test('ADR-284: cli.ts uses formatUrlBaseHost for preview/dev dry-run logs and baseUrl construction', () => {
  const cliSrc = fs.readFileSync(new URL('../../../src/valdevra/cli.ts', import.meta.url), 'utf8');
  assert.equal(
    cliSrc.includes('http://${host}:'),
    false,
    'Expected no unbracketed http://${host}: URL templates remaining in src/valdevra/cli.ts'
  );
  const formatted = cliSrc.match(/http:\/\/\$\{formatUrlBaseHost\(host\)\}/g) ?? [];
  assert.ok(formatted.length >= 6, `Expected >= 6 formatUrlBaseHost sites, found ${formatted.length}`);
});

test('ADR-286: createValdevraDevServer enforces GET/HEAD and empty HEAD bodies on SSE and status routes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vwf-adr286-dev-'));
  const entryPath = path.join(tmpDir, 'src', 'index.ts');
  fs.mkdirSync(path.dirname(entryPath), { recursive: true });
  fs.writeFileSync(entryPath, 'export const ok = true;\n', 'utf8');
  const devServer = await createValdevraDevServer({ projectDir: tmpDir, port: 0, debounceMs: 25 });
  try {
    const headStatus = await fetch(`${devServer.url}/__valdevra/status`, { method: 'HEAD' });
    assert.equal(headStatus.status, 200);
    assert.equal(await headStatus.text(), '');

    const postStatus = await fetch(`${devServer.url}/__valdevra/status`, { method: 'POST' });
    assert.equal(postStatus.status, 405);
    assert.equal(postStatus.headers.get('allow'), 'GET, HEAD');

    const headSse = await fetch(devServer.sseUrl, { method: 'HEAD' });
    assert.equal(headSse.status, 200);
    assert.equal(await headSse.text(), '');

    const postSse = await fetch(devServer.sseUrl, { method: 'POST' });
    assert.equal(postSse.status, 405);
    assert.equal(postSse.headers.get('allow'), 'GET, HEAD');

    const statusJson = (await (await fetch(`${devServer.url}/__valdevra/status`)).json()) as {
      sseClientCount: number;
    };
    assert.equal(statusJson.sseClientCount, 0);
  } finally {
    await devServer.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ADR-308: cli.ts computes a11y and seo minimum scores iteratively without Math.min spread', async () => {
  const cliSrc = fs.readFileSync(new URL('../../../src/valdevra/cli.ts', import.meta.url), 'utf8');
  assert.equal(/Math\.min\([^)]*\.\.\./.test(cliSrc), false);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vwf-adr308-cli-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'good.html'),
      '<!doctype html><html lang="en"><head><title>Good Page Title</title><meta name="description" content="A valid description with more than fifty characters for SEO verification." /><link rel="canonical" href="https://valdevra.dev/" /><meta property="og:image" content="/og.png" /></head><body><main><h1>Good</h1></main></body></html>',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'poor.html'),
      '<!doctype html><html><head><title>Bad</title></head><body><img src="/x.png" /></body></html>',
      'utf8'
    );
    const a11yLogs: string[] = [];
    await runValdevraCli(['audit', 'a11y', tmpDir, '--json'], {
      cwd: tmpDir,
      log: (l) => a11yLogs.push(l),
      error: () => {},
    });
    const a11yOut = JSON.parse(a11yLogs.join('\n')) as {
      report: { score: number };
      files: Array<{ score: number }>;
    };
    const expectedA11yMin = a11yOut.files.reduce((m, f) => (f.score < m ? f.score : m), a11yOut.files[0].score);
    assert.equal(a11yOut.report.score, expectedA11yMin);
    assert.ok(a11yOut.report.score < 100);

    const seoLogs: string[] = [];
    await runValdevraCli(['audit', 'seo', tmpDir, '--json'], {
      cwd: tmpDir,
      log: (l) => seoLogs.push(l),
      error: () => {},
    });
    const seoOut = JSON.parse(seoLogs.join('\n')) as {
      report: { score: number };
      files: Array<{ score: number }>;
    };
    const expectedSeoMin = seoOut.files.reduce((m, f) => (f.score < m ? f.score : m), seoOut.files[0].score);
    assert.equal(seoOut.report.score, expectedSeoMin);
    assert.ok(seoOut.report.score < 100);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ADR-322: CLI handles null/malformed migrations.json safely and cleans up SSE smoke reader', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-adr322-'));
  try {
    const valdevraDir = path.join(tmpDir, '.valdevra');
    fs.mkdirSync(valdevraDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'migrations'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'migrations', '0001_init.sql'),
      'CREATE TABLE items (id INT);\n',
      'utf8'
    );

    // 1. Null migrations.json does not crash cache inspect or db status
    fs.writeFileSync(path.join(valdevraDir, 'migrations.json'), 'null', 'utf8');
    const cacheCode = await runValdevraCli(['cache', 'stats', tmpDir, '--json'], {
      cwd: tmpDir,
      log: () => {},
      error: () => {},
    });
    assert.equal(cacheCode, 0);

    const statusNullLogs: string[] = [];
    const statusNullCode = await runValdevraCli(['migrate', 'status', tmpDir, '--json'], {
      cwd: tmpDir,
      log: (l) => statusNullLogs.push(l),
      error: () => {},
    });
    assert.equal(statusNullCode, 0);

    // 2. Malformed entries inside applied[] are filtered without throwing TypeError
    fs.writeFileSync(
      path.join(valdevraDir, 'migrations.json'),
      JSON.stringify({ applied: [null, 42, [], { version: -1, checksum: 'x' }, { version: 1, checksum: 'bad' }] }),
      'utf8'
    );
    const statusLogs: string[] = [];
    const statusCode = await runValdevraCli(['migrate', 'status', tmpDir, '--json'], {
      cwd: tmpDir,
      log: (l) => statusLogs.push(l),
      error: () => {},
    });
    assert.equal(statusCode, 0);
    assert.ok(statusLogs.join('\n').includes('"status": "DRIFT"'));

    // 3. Verify dev --smoke SSE reader tracks streamDone, single pendingRead, and cancels in finally
    const cliSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/valdevra/cli.ts'), 'utf8');
    assert.ok(cliSrc.includes('let streamDone = false;'));
    assert.ok(cliSrc.includes('let pendingRead: Promise<void> | null = null;'));
    assert.ok(cliSrc.includes('await reader.cancel().catch(() => {});'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ADR-323: inspectValdevraProject validates package.json, workspace manifests, and config port bounds', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-adr323-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({
        name: 123,
        version: [],
        type: false,
        engines: { node: 22 },
        dependencies: 'oops',
        devDependencies: ['@valdevra/cli'],
        peerDependencies: null,
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'valdevra.config.ts'),
      'export default { appName: "bad-port-app", target: "node", routing: "file-based", port: 999999 };\n',
      'utf8'
    );
    fs.mkdirSync(path.join(tmpDir, 'packages', 'bad-ws'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'packages', 'bad-ws', 'package.json'),
      JSON.stringify({
        name: 99,
        version: {},
        dependencies: 'not-a-map',
        peerDependencies: ['ignored'],
        devDependencies: 42,
      }),
      'utf8'
    );
    fs.mkdirSync(path.join(tmpDir, 'packages', 'null-ws'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'packages', 'null-ws', 'package.json'), 'null', 'utf8');

    const logs: string[] = [];
    const code = await runValdevraCli(['inspect', tmpDir, '--json'], {
      cwd: tmpDir,
      log: (l) => logs.push(l),
      error: () => {},
    });
    assert.equal(code, 0);
    const report = JSON.parse(logs.join('\n')) as {
      config: { packageName?: string; packageVersion?: string; moduleType?: string; port?: number };
      deps: {
        packageManagerEngine?: string;
        runtimeDependencies: string[];
        devDependencies: string[];
        workspacePackages: Array<{
          name: string;
          version: string;
          runtimeDependencies: string[];
          peerDependencies: string[];
        }>;
      };
    };
    assert.equal(report.config.packageName, undefined);
    assert.equal(report.config.packageVersion, undefined);
    assert.equal(report.config.moduleType, undefined);
    assert.equal(report.config.port, undefined);
    assert.equal(report.deps.packageManagerEngine, undefined);
    assert.deepEqual(report.deps.runtimeDependencies, []);
    assert.deepEqual(report.deps.devDependencies, []);
    assert.equal(report.deps.workspacePackages.length, 1);
    assert.equal(report.deps.workspacePackages[0]?.name, '@valdevra/bad-ws');
    assert.equal(report.deps.workspacePackages[0]?.version, '0.0.0');
    assert.deepEqual(report.deps.workspacePackages[0]?.runtimeDependencies, []);
    assert.deepEqual(report.deps.workspacePackages[0]?.peerDependencies, []);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ADR-347: CLI exported APIs, dev server, and cryptoInternals enforce boundary guards', async () => {
  const errors: string[] = [];
  const badArgvCode1 = await runValdevraCli('not-an-array' as unknown as string[], {
    error: (msg) => errors.push(msg),
  });
  const badArgvCode2 = await runValdevraCli(['--version', 123 as unknown as string], {
    error: (msg) => errors.push(msg),
  });
  assert.equal(badArgvCode1, 1);
  assert.equal(badArgvCode2, 1);
  assert.equal(errors.length, 2);

  // Non-plain io falls back safely
  const badIoCode = await runValdevraCli(['--version'], [] as unknown as { cwd?: string });
  assert.equal(badIoCode, 0);

  // Invalid / control-char projectDir fails loudly with TypeError
  for (const badDir of ['', '   ', '/tmp/bad\x00dir', 42 as unknown as string]) {
    assert.throws(() => inspectValdevraProject(badDir), TypeError);
    assert.throws(() => analyzeValdevraProject(badDir), TypeError);
    assert.throws(() => lintValdevraProject(badDir), TypeError);
    assert.throws(() => inspectValdevraCache(badDir), TypeError);
    assert.throws(() => initValdevraProject(badDir), TypeError);
    assert.throws(() => formatValdevraProject(badDir), TypeError);
    assert.throws(() => checkValdevraUpgrade(badDir), TypeError);
    assert.throws(() => lookupValdevraDocs(badDir), TypeError);
  }

  // createValdevraDevServer rejects malformed options / control chars
  await assert.rejects(() => createValdevraDevServer(null as unknown as { projectDir: string }), TypeError);
  await assert.rejects(
    () => createValdevraDevServer({ projectDir: '/tmp/ok', host: '127.0.0.1\r\nX-Injected: 1' }),
    TypeError
  );
  await assert.rejects(
    () => createValdevraDevServer({ projectDir: '/tmp/ok', outDir: 'dist\x00bad' }),
    TypeError
  );

  // cryptoInternals reject non-Uint8Array inputs cleanly
  assert.throws(() => toBase64Url('abc' as unknown as Uint8Array), TypeError);
  assert.throws(() => toHex([1, 2] as unknown as Uint8Array), TypeError);
  assert.equal(timingSafeEqualBytes('a' as unknown as Uint8Array, new Uint8Array([97])), false);
  assert.equal(timingSafeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2])), true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-adr347-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'dist', 'fake.js'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'styles.css'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src', 'index.ts'), 'export const value = 1;\n', 'utf8');
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ name: 'adr347-app', version: '1.0.0', engines: [] }),
      'utf8'
    );

    const inspected = inspectValdevraProject(tmpDir, 99 as unknown as 'all');
    assert.equal(inspected.target, 'all');

    const analyzed = analyzeValdevraProject(tmpDir, {
      target: 'bogus' as unknown as 'client',
      entry: 123 as unknown as string,
      budgetKb: Number.NaN,
    });
    assert.equal(analyzed.target, 'client');
    assert.equal(analyzed.entry, 'src/index.ts');
    assert.equal(analyzed.buildArtifacts.length, 0);

    const formatted = formatValdevraProject(tmpDir, {
      paths: [42 as unknown as string, 'src/index.ts', 'styles.css'],
    });
    assert.equal(formatted.passed, true);
    assert.equal(formatted.filesChecked, 1);

    const upgraded = checkValdevraUpgrade(tmpDir, [] as unknown as { write?: boolean });
    assert.equal(upgraded.mode, 'check');
    assert.ok(upgraded.findings.some((f) => f.code === 'VWF_UPGRADE_ENGINES_NODE'));

    const docs = lookupValdevraDocs(tmpDir, {
      search: 123 as unknown as string,
      topic: {} as unknown as string,
    });
    assert.ok(docs.topics.length > 0);

    const inited = initValdevraProject(tmpDir, {
      appName: 42 as unknown as string,
      target: 'invalid' as unknown as 'edge',
      routing: 'invalid' as unknown as 'file-based',
      port: -1,
    });
    assert.equal(inited.appName, 'adr347-app');
    assert.equal(inited.target, 'edge');
    assert.equal(inited.routing, 'file-based');
    assert.equal(inited.port, 3000);

    const dev = await createValdevraDevServer({
      projectDir: tmpDir,
      port: 0,
      watch: false,
      target: 'bogus' as unknown as 'client',
      debounceMs: Number.NaN,
      log: 'nope' as unknown as (line: string) => void,
    });
    try {
      const res = await fetch(`${dev.url}/__valdevra/status`);
      assert.equal(res.status, 200);
    } finally {
      await dev.stop();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ADR-397: inspectValdevraProject detects modules, plugins, workflows, and protocols with hoisted regexes', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-adr397-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'src', 'app.ts'),
      [
        "defineModule({ id: 'billing' });",
        "definePlugin({ id: 'audit-plugin', name: 'Audit' });",
        "createSequentialAgent({ name: 'triageFlow', agents: [] });",
        "createMcpServer({ name: 'docsMcp', version: '1.0.0' });",
      ].join('\n'),
      'utf8'
    );
    const report = inspectValdevraProject(tmpDir, 'all');
    assert.ok(report.modules.some((m) => m.id === 'billing'));
    assert.ok(report.plugins.some((p) => p.id === 'audit-plugin'));
    assert.ok(report.ai.workflows.some((w) => w.name === 'triageFlow' && w.detail === 'sequential'));
    assert.ok(report.ai.protocols.some((p) => p.name === 'docsMcp' && p.detail === 'mcp-server'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

