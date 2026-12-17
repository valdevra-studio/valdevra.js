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

    const genTool = await runValdevraCli(
      ['generate', 'tool', 'issue-refund', '--fields', 'invoiceId:string,amount:number', '--approval', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genTool, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/tools/issue-refund.tool.ts')));

    const genWorkflow = await runValdevraCli(
      ['generate', 'workflow', 'release-check', '--mode', 'graph', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genWorkflow, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/workflows/release-check.workflow.ts')));

    const genEval = await runValdevraCli(
      ['generate', 'eval', 'support-suite', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genEval, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/evals/support-suite.eval.ts')));

    const genMcp = await runValdevraCli(
      ['generate', 'mcp-server', 'workspace-tools', '--out', projectDir],
      { cwd: tmpRoot, log: (l) => logs.push(l), error: (e) => errors.push(e) }
    );
    assert.equal(genMcp, 0);
    assert.ok(fs.existsSync(path.join(projectDir, 'src/protocols/workspace-tools.mcp.ts')));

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

    assert.ok(logs.some((l) => l.includes('AI Platform: @valdevra/ai-core')));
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
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});


