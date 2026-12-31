import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createToken } from '../../../src/valdevra/di.ts';
import { createValdevraApp } from '../../../src/valdevra/runtime.ts';
import { computed, signal } from '../../../src/valdevra/signals.ts';
import { createStore } from '../../../src/valdevra/store.ts';
import {
  AiExecutionInspector,
  callRscAction,
  consumeRscFlightStream,
  decodeRscFlightText,
  parseRscFlightLine,
  readValdevraSsrData,
  useAiAgentRun,
  useComputed,
  useDataQuery,
  useFieldArray,
  useForm,
  useFormField,
  useOptionalService,
  useServerAction,
  useService,
  useSignal,
  useStore,
  useValdevraApp,
  useValdevraPhase,
  ValdevraIsland,
  ValdevraProvider,
  ValdevraRscOutlet,
  VwfErrorBoundary,
  VwfSuspenseBoundary,
} from './index.tsx';
import { createForm } from '../../../src/valdevra/form.ts';
import { v } from '../../../src/valdevra/validator.ts';
import {
  createActionClient,
  createDataClient,
  defineAction,
  defineDataLoader,
} from '../../../src/valdevra/data.ts';
import {
  defineClientReference,
  renderReactElementToSsrDocument,
  renderRscFlightStream,
  rscElement,
  rscSuspense,
} from './server.tsx';
import { StudioView } from '../../../src/components/StudioView.tsx';
import App, { SectionLoader } from '../../../src/App.tsx';
import { RuntimeInspectorPanel } from '../../../src/components/RuntimeInspectorPanel.tsx';
import { AiAgentInspectorPanel } from '../../../src/components/AiAgentInspectorPanel.tsx';
import { AnalyticsPanel } from '../../../src/components/AnalyticsPanel.tsx';
import { OverviewView } from '../../../src/components/OverviewView.tsx';
import { CommandPalette } from '../../../src/components/CommandPalette.tsx';
import { CliView } from '../../../src/components/CliView.tsx';
import { BenchmarksView } from '../../../src/components/BenchmarksView.tsx';
import { executeValdevraSnippet, STUDIO_PRESETS } from '../../../src/valdevra/sandbox.ts';
import { auditAccessibilityHtml } from '../../../src/valdevra/seoA11y.ts';
import { ModulesView } from '../../../src/components/ModulesView.tsx';
import {
  AuthRbacWorkbench,
  CodegenWorkbench,
  FormsCompilerWorkbench,
  GraphqlRscWorkbench,
  LayoutsSsgWorkbench,
  MultiTenancyCloudWorkbench,
  NativeViewWorkbench,
  RepositoryWorkbench,
  RuntimeLifecycleWorkbench,
  SecurityCacheWorkbench,
  StreamingWorkbench,
  StylesI18nSeoWorkbench,
  TelemetryWorkbench,
} from '../../../src/components/ProWorkbenches.tsx';

test('@valdevra/react: Provider, DI service hooks, concurrent signal/store hooks, ErrorBoundary, Island & React SSR', async () => {
  const EnvToken = createToken<{ region: string }>('Region');
  const MissingToken = createToken<string>('Missing');
  const app = createValdevraApp({ config: { appName: 'react-smoke' } });
  app.container.registerValue(EnvToken, { region: 'eu-west-2' });
  await app.start();

  const counter = signal(42);
  const doubled = computed(() => counter.get() * 2);
  const uiStore = createStore({
    initialState: { mode: 'pro' },
    actions: { setMode: (_s, mode: string) => ({ mode }) },
  });

  function DemoPanel() {
    const runtime = useValdevraApp();
    const phase = useValdevraPhase();
    const env = useService(EnvToken);
    const missing = useOptionalService(MissingToken);
    const [count] = useSignal(counter);
    const doubleVal = useComputed(doubled);
    const storeState = useStore(uiStore);
    const aiHook = useAiAgentRun(null);
    assert.equal(aiHook.status, 'idle');
    return (
      <ValdevraIsland name="StatusCard" props={{ count, doubleVal, region: env.region }}>
        <span>{runtime.config.appName}</span>
        <span>{phase}</span>
        <strong>{env.region}</strong>
        <span>{missing ?? 'none'}</span>
        <em>{count}</em>
        <b>{doubleVal}</b>
        <u>{storeState.mode}</u>
      </ValdevraIsland>
    );
  }

  const markup = renderToStaticMarkup(
    <ValdevraProvider app={app}>
      <VwfErrorBoundary fallback={<p>Recovered</p>}>
        <VwfSuspenseBoundary fallback={<p>Loading...</p>}>
          <DemoPanel />
        </VwfSuspenseBoundary>
      </VwfErrorBoundary>
    </ValdevraProvider>
  );

  assert.ok(markup.includes('data-valdevra-island="StatusCard"'));
  assert.ok(markup.includes('react-smoke'));
  assert.ok(markup.includes('ready'));
  assert.ok(markup.includes('eu-west-2'));
  assert.ok(markup.includes('none'));
  assert.ok(markup.includes('42'));
  assert.ok(markup.includes('84'));
  assert.ok(markup.includes('pro'));
  assert.equal(readValdevraSsrData(), null);

  const ssrHtml = renderReactElementToSsrDocument({
    element: (
      <ValdevraProvider app={app}>
        <DemoPanel />
      </ValdevraProvider>
    ),
    title: 'React SSR <Pro>',
    state: { count: 42 },
  });
  assert.ok(ssrHtml.includes('React SSR &lt;Pro&gt;'));
  assert.ok(ssrHtml.includes('__VALDEVRA_DATA__'));

  await app.stop();
});

test('StudioView, RuntimeInspectorPanel & AiAgentInspectorPanel render execution inspector cleanly', () => {
  const studioHtml = renderToStaticMarkup(
    <StudioView isDark={false} onToggleTheme={() => {}} />
  );
  assert.ok(studioHtml.includes('role="tablist"'));
  assert.match(
    studioHtml,
    /<button[^>]*id="inspector-tab-output"[^>]*role="tab"[^>]*aria-selected="true"[^>]*aria-controls="inspector-panel-output"[^>]*tabindex="0"/
  );
  assert.match(
    studioHtml,
    /<button[^>]*id="inspector-tab-signals"[^>]*role="tab"[^>]*aria-selected="false"[^>]*aria-controls="inspector-panel-signals"[^>]*tabindex="-1"/
  );
  assert.match(
    studioHtml,
    /id="inspector-panel-output" role="tabpanel" aria-labelledby="inspector-tab-output" tabindex="0"/
  );
  assert.match(
    studioHtml,
    /id="inspector-panel-signals" role="tabpanel" aria-labelledby="inspector-tab-signals" tabindex="0" hidden=""/
  );
  assert.ok(studioHtml.includes('>Output<'));
  assert.ok(studioHtml.includes('Live App'));
  assert.ok(studioHtml.includes('>Runtime<'));
  assert.ok(studioHtml.includes('>AI Agents<'));
  assert.ok(studioHtml.includes('>Integrations<'));
  assert.ok(studioHtml.includes('>PRO Analytics<'));
  assert.match(studioHtml, /id="inspector-tab-analytics"[^>]*role="tab"[^>]*aria-controls="inspector-panel-analytics"/);
  assert.match(studioHtml, /id="inspector-panel-analytics"[^>]*role="tabpanel"[^>]*aria-labelledby="inspector-tab-analytics"/);
  assert.match(studioHtml, /aria-label="Switch to dark theme"/);
  assert.match(studioHtml, /aria-pressed="false"/);
  assert.match(studioHtml, /aria-label="Framework code editor"/);
  assert.match(studioHtml, /aria-label="Runtime execution inspector"/);
  assert.match(studioHtml, /id="studio-code-editor"[^>]*focus-visible:ring-2/);
  assert.match(studioHtml, /id="inspector-tab-output"[^>]*focus-visible:outline-2/);
  assert.ok(studioHtml.includes('Copy editor TypeScript source'));
  assert.ok(studioHtml.includes('lines'));

  const modulesFilterHtml = renderToStaticMarkup(<ModulesView initialModule="signals" />);
  assert.ok(modulesFilterHtml.includes('id="modules-sidebar-filter"'));
  assert.ok(modulesFilterHtml.includes('Module 01 of 27'));
  assert.ok(modulesFilterHtml.includes('aria-label="01. Signals workbench"'));
  assert.equal(modulesFilterHtml.includes('aria-labelledby="module-nav-'), false);
  const modulesPanelAudit = auditAccessibilityHtml(
    `<html lang="en"><body><main><h1>Modules</h1>${modulesFilterHtml}</main></body></html>`
  );
  assert.equal(modulesPanelAudit.score, 100);
  assert.equal(modulesPanelAudit.issues.length, 0);

  const stylesI18nSeoTabHtml = renderToStaticMarkup(<StylesI18nSeoWorkbench />);
  assert.match(
    stylesI18nSeoTabHtml,
    /<button[^>]*id="styles-i18n-seo-tab-styles"[^>]*role="tab"[^>]*aria-selected="true"[^>]*aria-controls="styles-i18n-seo-panel-styles"[^>]*tabindex="0"/
  );
  assert.match(
    stylesI18nSeoTabHtml,
    /<button[^>]*id="styles-i18n-seo-tab-i18n"[^>]*role="tab"[^>]*aria-selected="false"[^>]*aria-controls="styles-i18n-seo-panel-i18n"[^>]*tabindex="-1"/
  );
  assert.match(
    stylesI18nSeoTabHtml,
    /id="styles-i18n-seo-panel-styles" role="tabpanel" aria-labelledby="styles-i18n-seo-tab-styles" tabindex="0"/
  );
  assert.match(
    stylesI18nSeoTabHtml,
    /id="styles-i18n-seo-panel-i18n" role="tabpanel" aria-labelledby="styles-i18n-seo-tab-i18n" tabindex="0" hidden=""/
  );

  const panelHtml = renderToStaticMarkup(<RuntimeInspectorPanel />);
  assert.ok(panelHtml.includes('Filter runtime registry items'));
  assert.ok(panelHtml.includes('Run Probe'));
  assert.ok(panelHtml.includes('Modules &amp; Plugins'));
  assert.ok(panelHtml.includes('Loading runtime snapshot'));
  assert.match(panelHtml, /focus-visible:outline-2[^>]*>[\s\S]*Run Probe/);

  const aiPanelHtml = renderToStaticMarkup(<AiAgentInspectorPanel />);
  assert.ok(aiPanelHtml.includes('Tool + HITL Gate'));
  assert.ok(aiPanelHtml.includes('Multi-Agent Pipeline'));
  assert.ok(aiPanelHtml.includes('Local Sandbox'));
  assert.ok(aiPanelHtml.includes('Live Node Server'));
  assert.ok(aiPanelHtml.includes('Run Agent Turn'));
  assert.ok(aiPanelHtml.includes('valdevra generate tool'));
  assert.match(aiPanelHtml, /focus-visible:outline-2[^>]*>[\s\S]*Run Agent Turn/);

  const analyticsPanelHtml = renderToStaticMarkup(<AnalyticsPanel />);
  assert.ok(analyticsPanelHtml.includes('Framework Completeness vs. PRO Maturity'));
  assert.ok(analyticsPanelHtml.includes('Capture Snapshot'));
  const analyticsAudit = auditAccessibilityHtml(
    `<html lang="en"><body><main><h1>Studio</h1>${analyticsPanelHtml}</main></body></html>`
  );
  assert.equal(analyticsAudit.score, 100);
  assert.equal(analyticsAudit.issues.length, 0);

  const overviewHtml = renderToStaticMarkup(
    <OverviewView onNavigate={() => {}} onOpenModule={() => {}} onOpenCommandPalette={() => {}} />
  );
  assert.ok(overviewHtml.includes('1 Unified Package'));
  assert.ok(overviewHtml.includes('npx valdevra create my-pro-app --target node'));
  assert.ok(overviewHtml.includes('Full Subsystem Index'));
  assert.ok(overviewHtml.includes('Filter subsystems by layer'));
  assert.ok(overviewHtml.includes('Unified Request-to-Edge Execution Pipeline'));
  assert.ok(overviewHtml.includes('Open command palette'));
  assert.ok(overviewHtml.includes('Framework code examples'));
  assert.ok(overviewHtml.includes('src/routes/orders.ts'));
  assert.ok(overviewHtml.includes('AI Agents, Workflows &amp; HITL Gates'));
  assert.ok(overviewHtml.includes('Multi-Tenancy &amp; S3/GCS Cloud Artifacts'));
  assert.ok(overviewHtml.includes('Edge &amp; Cloud Platform CLI Deployers'));
  assert.ok(overviewHtml.includes('GraphQL API Engine &amp; DataLoader'));
  assert.ok(overviewHtml.includes('React Server Components (Flight Wire)'));
  assert.ok(overviewHtml.includes('Independent Component &amp; Rendering Engine'));
  assert.ok(overviewHtml.includes('Nested Layouts, Route Groups &amp; SSG/ISR'));
  assert.ok(overviewHtml.includes('Reactive Form Engine &amp; Standalone Compiler'));
  assert.ok(overviewHtml.includes('Scoped CSS, i18n, SEO &amp; A11y Diagnostics'));
  assert.ok(overviewHtml.includes('Security Engine, Tag Cache &amp; Reactive Watch'));
  assert.match(overviewHtml, /focus-visible:outline-2[^>]*>Browse all APIs<\/button>/);
  assert.match(overviewHtml, /focus-visible:outline-2[^>]*>Run Live Benchmarks<\/button>/);
  assert.match(overviewHtml, /focus-visible:outline-2[^>]*>Try in Studio<\/button>/);

  const paletteClosedHtml = renderToStaticMarkup(
    <CommandPalette isOpen={false} actions={[]} onClose={() => {}} />
  );
  assert.equal(paletteClosedHtml, '');

  const paletteOpenHtml = renderToStaticMarkup(
    <CommandPalette
      isOpen={true}
      onClose={() => {}}
      actions={[
        {
          id: 'nav-studio',
          group: 'Workspaces',
          label: 'Pro Studio',
          description: 'Live in-browser TypeScript editor',
          shortcut: '2',
          onSelect: () => {},
        },
        {
          id: 'mod-signals',
          group: 'Modules',
          label: '01. Signals',
          description: 'Fine-grained reactivity & batching',
          onSelect: () => {},
        },
      ]}
    />
  );
  assert.ok(paletteOpenHtml.includes('role="dialog"'));
  assert.ok(paletteOpenHtml.includes('aria-modal="true"'));
  assert.ok(paletteOpenHtml.includes('id="vwf-command-palette-input"'));
  assert.ok(paletteOpenHtml.includes('role="combobox"'));
  assert.ok(paletteOpenHtml.includes('aria-expanded="true"'));
  assert.ok(paletteOpenHtml.includes('aria-haspopup="listbox"'));
  assert.ok(paletteOpenHtml.includes('aria-controls="vwf-command-palette-list"'));
  assert.ok(paletteOpenHtml.includes('aria-activedescendant="vwf-cmd-nav-studio"'));
  assert.ok(paletteOpenHtml.includes('role="listbox"'));
  assert.match(
    paletteOpenHtml,
    /<li role="none"><button id="vwf-cmd-nav-studio" role="option" aria-selected="true"[^>]*type="button"/
  );
  assert.ok(paletteOpenHtml.includes('Pro Studio'));
  assert.ok(paletteOpenHtml.includes('01. Signals'));

  const paletteEmptyHtml = renderToStaticMarkup(
    <CommandPalette isOpen={true} actions={[]} onClose={() => {}} />
  );
  assert.ok(paletteEmptyHtml.includes('aria-expanded="false"'));
  assert.ok(paletteEmptyHtml.includes('No commands match'));
  for (const paletteMarkup of [paletteOpenHtml, paletteEmptyHtml]) {
    const paletteAudit = auditAccessibilityHtml(
      `<html lang="en"><body><main><h1>Launcher</h1>${paletteMarkup}</main></body></html>`
    );
    assert.equal(paletteAudit.score, 100);
    assert.equal(paletteAudit.issues.length, 0);
  }

  const cliHtml = renderToStaticMarkup(<CliView />);
  assert.ok(cliHtml.includes('Include AI Agent &amp; Eval Scaffold'));
  assert.ok(cliHtml.includes('Include Native View &amp; Form Scaffold'));
  assert.ok(cliHtml.includes('Include i18n Locale Catalog'));
  assert.ok(cliHtml.includes('Include DI Module Scaffold'));
  assert.ok(cliHtml.includes('telemetry-sync.module.ts'));
  assert.ok(cliHtml.includes('ops-coordinator.agent.ts'));
  assert.ok(cliHtml.includes('wrangler.toml'));
  assert.ok(cliHtml.includes('npx valdevra lint --json'));
  assert.ok(!cliHtml.includes('npx @valdevra/valdevra '));
  assert.ok(cliHtml.includes('>Init<'));
  assert.ok(cliHtml.includes('>Format<'));
  assert.ok(cliHtml.includes('>Upgrade<'));
  assert.ok(cliHtml.includes('>Docs<'));
  assert.ok(cliHtml.includes('id="cli-app-name"'));
  assert.ok(cliHtml.includes('aria-invalid="false"'));
  assert.ok(cliHtml.includes('>Analyze<'));
  assert.ok(cliHtml.includes('>Audit<'));
  assert.ok(cliHtml.includes('id="cli-deploy-platform"'));
  assert.ok(cliHtml.includes('aria-haspopup="dialog"'));
  assert.ok(cliHtml.includes('Cloudflare Workers'));

  const benchHtml = renderToStaticMarkup(<BenchmarksView />);
  assert.ok(benchHtml.includes('Live Runtime Benchmarks'));
  assert.ok(benchHtml.includes('Browser Thread'));
  assert.ok(benchHtml.includes('Node Server'));
  assert.ok(benchHtml.includes('Sort benchmark results'));
  assert.ok(benchHtml.includes('Export JSON'));
  assert.ok(benchHtml.includes('Run 12-Suite Benchmark'));
  assert.ok(benchHtml.includes('id="bench-filter-input"'));
  assert.ok(benchHtml.includes('Filter suites'));

  const tenancyHtml = renderToStaticMarkup(<MultiTenancyCloudWorkbench />);
  assert.ok(tenancyHtml.includes('Multi-Tenancy, Cloud Storage (S3 / GCS) &amp; Edge Deployers'));
  assert.ok(tenancyHtml.includes('npx valdevra deploy'));
  assert.ok(!tenancyHtml.includes('npx @valdevra/valdevra '));
  assert.ok(tenancyHtml.includes('Run Isolation Probe'));
  assert.ok(tenancyHtml.includes('wrangler.toml'));

  const gqlRscHtml = renderToStaticMarkup(<GraphqlRscWorkbench />);
  assert.ok(gqlRscHtml.includes('GraphQL API Engine'));
  assert.ok(gqlRscHtml.includes('RSC Flight Wire'));
  assert.ok(gqlRscHtml.includes('Execute GraphQL'));

  const nativeViewHtml = renderToStaticMarkup(<NativeViewWorkbench />);
  assert.ok(nativeViewHtml.includes('Valdevra Native Component &amp; Independent Rendering Engine'));
  assert.ok(nativeViewHtml.includes('Live Native DOM Mount (mountView)'));
  assert.ok(nativeViewHtml.includes('Fetch Server SSR'));
  assert.ok(nativeViewHtml.includes('Counter Island'));
  assert.ok(nativeViewHtml.includes('SVG &amp; Virtual'));
  assert.ok(nativeViewHtml.includes('Pro Components'));
  assert.ok(nativeViewHtml.includes('Diagnostics'));

  const layoutsSsgHtml = renderToStaticMarkup(<LayoutsSsgWorkbench />);
  assert.ok(layoutsSsgHtml.includes('Nested Layouts, Route Groups, Actions &amp; SSG/ISR Engine'));
  assert.ok(layoutsSsgHtml.includes('Compile File Routes'));
  assert.ok(layoutsSsgHtml.includes('SSG Build &amp; Live ISR Cache'));

  const formsCompilerHtml = renderToStaticMarkup(<FormsCompilerWorkbench />);
  assert.ok(formsCompilerHtml.includes('Reactive Form Engine &amp; Standalone Compiler'));
  assert.ok(formsCompilerHtml.includes('Reactive Forms Engine'));
  assert.ok(formsCompilerHtml.includes('Compiler &amp; Bundle Pipeline'));
  assert.ok(formsCompilerHtml.includes('Submit to Node Server'));

  const stylesI18nSeoHtml = renderToStaticMarkup(<StylesI18nSeoWorkbench />);
  assert.ok(stylesI18nSeoHtml.includes('Scoped CSS, Assets, i18n, SEO &amp; Accessibility'));
  assert.ok(stylesI18nSeoHtml.includes('Scoped CSS &amp; Assets'));
  assert.ok(stylesI18nSeoHtml.includes('i18n &amp; RTL Engine'));
  assert.ok(stylesI18nSeoHtml.includes('SEO &amp; A11y Diagnostics'));

  const securityCacheHtml = renderToStaticMarkup(<SecurityCacheWorkbench />);
  assert.ok(securityCacheHtml.includes('Security Engine, Auth Hardening, Bounded Tag Cache'));
  assert.ok(securityCacheHtml.includes('Security Engine &amp; Guards'));
  assert.ok(securityCacheHtml.includes('Auth Hardening &amp; Tag LRU Cache'));
  assert.ok(securityCacheHtml.includes('Reactive Proxy, Watch &amp; AsyncResource'));

  const inspectorHtml = renderToStaticMarkup(
    <AiExecutionInspector
      status="approval_required"
      events={[
        {
          id: 'ev_1',
          timestamp: '2026-01-01T00:00:00Z',
          author: 'billing-triage',
          kind: 'approval_required',
        },
      ]}
      pendingApproval={{
        ticketId: 't_1',
        toolName: 'issue_refund',
        args: { invoiceId: 'INV-409', amount: 49 },
      }}
      usage={{ inputTokens: 120, outputTokens: 28, totalTokens: 148, estimatedCostUsd: 0.00018 }}
      onApprove={() => {}}
    />
  );
  assert.ok(inspectorHtml.includes('data-valdevra-ai-inspector="true"'));
  assert.ok(inspectorHtml.includes('Approve Tool'));
  assert.ok(inspectorHtml.includes('issue_refund'));
  assert.ok(inspectorHtml.includes('148 tokens'));
});

test('App shell provides a skip link to focusable main content and all Studio views pass accessibility audit', () => {
  const appHtml = renderToStaticMarkup(<App />);
  assert.match(appHtml, /<a href="#main-content"[^>]*>Skip to main content<\/a>/);
  assert.match(appHtml, /<main id="main-content" tabindex="-1"/);
  assert.match(appHtml, /<nav aria-label="Footer navigation"/);

  const loaderHtml = renderToStaticMarkup(<SectionLoader />);
  assert.match(loaderHtml, /role="status"/);
  assert.match(loaderHtml, /<svg[^>]*aria-hidden="true"/);
  assert.match(loaderHtml, /<span class="sr-only">Loading section<\/span>/);
  assert.ok(!loaderHtml.includes('Loading section...'));

  const viewsToAudit: Array<[string, string]> = [
    ['App', appHtml],
    ['SectionLoader', loaderHtml],
    [
      'CommandPalette',
      renderToStaticMarkup(
        <CommandPalette
          isOpen={true}
          onClose={() => {}}
          actions={[
            {
              id: 'nav-overview',
              group: 'Workspaces',
              label: 'Overview',
              description: 'Architectural overview',
              onSelect: () => {},
            },
          ]}
        />
      ),
    ],
    ['OverviewView', renderToStaticMarkup(<OverviewView onNavigate={() => {}} onOpenModule={() => {}} onOpenCommandPalette={() => {}} />)],
    ['StudioView', renderToStaticMarkup(<StudioView isDark={false} onToggleTheme={() => {}} />)],
    ['ModulesView', renderToStaticMarkup(<ModulesView initialModule="signals" />)],
    ['BenchmarksView', renderToStaticMarkup(<BenchmarksView />)],
    ['CliView', renderToStaticMarkup(<CliView />)],
    ['RuntimeInspectorPanel', renderToStaticMarkup(<RuntimeInspectorPanel />)],
    ['AiAgentInspectorPanel', renderToStaticMarkup(<AiAgentInspectorPanel />)],
    ['RuntimeLifecycleWorkbench', renderToStaticMarkup(<RuntimeLifecycleWorkbench />)],
    ['RepositoryWorkbench', renderToStaticMarkup(<RepositoryWorkbench />)],
    ['TelemetryWorkbench', renderToStaticMarkup(<TelemetryWorkbench />)],
    ['AuthRbacWorkbench', renderToStaticMarkup(<AuthRbacWorkbench />)],
    ['StreamingWorkbench', renderToStaticMarkup(<StreamingWorkbench />)],
    ['CodegenWorkbench', renderToStaticMarkup(<CodegenWorkbench />)],
    ['MultiTenancyCloudWorkbench', renderToStaticMarkup(<MultiTenancyCloudWorkbench />)],
    ['GraphqlRscWorkbench', renderToStaticMarkup(<GraphqlRscWorkbench />)],
    ['NativeViewWorkbench', renderToStaticMarkup(<NativeViewWorkbench />)],
    ['LayoutsSsgWorkbench', renderToStaticMarkup(<LayoutsSsgWorkbench />)],
    ['FormsCompilerWorkbench', renderToStaticMarkup(<FormsCompilerWorkbench />)],
    ['StylesI18nSeoWorkbench', renderToStaticMarkup(<StylesI18nSeoWorkbench />)],
    ['SecurityCacheWorkbench', renderToStaticMarkup(<SecurityCacheWorkbench />)],
  ];

  for (const [name, markup] of viewsToAudit) {
    const a11y = auditAccessibilityHtml(markup);
    assert.equal(a11y.score, 100, `${name} accessibility audit failed: ${JSON.stringify(a11y.issues)}`);
    assert.equal(a11y.issues.length, 0, `${name} reported accessibility issues`);
  }

  const modulesHtml = viewsToAudit.find(([n]) => n === 'ModulesView')![1];
  assert.match(modulesHtml, /aria-controls="module-active-panel"/);
  assert.match(modulesHtml, /<section id="module-active-panel" aria-label="01\. Signals workbench"/);
  assert.ok(modulesHtml.includes('focus-visible:outline-2'));

  const paletteHtml = viewsToAudit.find(([n]) => n === 'CommandPalette')![1];
  assert.match(paletteHtml, /role="combobox"/);
  assert.match(paletteHtml, /aria-haspopup="listbox"/);
  assert.match(paletteHtml, /<li role="none"><button[^>]*role="option"/);

  const emptyPaletteHtml = renderToStaticMarkup(
    <CommandPalette isOpen={true} onClose={() => {}} actions={[]} />
  );
  assert.equal(auditAccessibilityHtml(emptyPaletteHtml).score, 100);

  const overviewHtml = viewsToAudit.find(([n]) => n === 'OverviewView')![1];
  assert.match(overviewHtml, /valdevra\.config\.ts/);
  assert.match(overviewHtml, /src\/views\/counter\.view\.ts/);
  assert.match(overviewHtml, /defineConfig/);

  const appRendered = viewsToAudit.find(([n]) => n === 'App')![1];
  assert.match(appRendered, /<nav aria-label="Primary navigation"/);
  assert.match(appRendered, /aria-expanded="false"/);
  assert.match(appRendered, /aria-controls="mobile-nav-drawer"/);
  assert.match(appRendered, /aria-label="Open navigation menu"/);
  assert.match(appRendered, /aria-current="page"/);
  assert.match(appRendered, /Command Palette/);

  const benchHtml = viewsToAudit.find(([n]) => n === 'BenchmarksView')![1];
  assert.match(benchHtml, /role="status" aria-live="polite"/);
  assert.match(benchHtml, /aria-pressed="true"/);
  assert.match(benchHtml, /aria-label="Runtime benchmark results"/);

  const cliHtml = viewsToAudit.find(([n]) => n === 'CliView')![1];
  assert.match(cliHtml, /role="status" aria-live="polite"/);
  assert.match(cliHtml, /aria-label="CLI command reference"/);
  assert.match(cliHtml, /aria-label="Project configuration"/);
  assert.match(cliHtml, /aria-label="Generated project files"/);
  assert.match(cliHtml, /aria-pressed="true"/);
  assert.match(cliHtml, /aria-current="true"/);

  const repoHtml = viewsToAudit.find(([n]) => n === 'RepositoryWorkbench')![1];
  assert.match(repoHtml, /<table aria-label="Repository query results"/);
  assert.match(repoHtml, /<th scope="col"/);

  const layoutsHtml = viewsToAudit.find(([n]) => n === 'LayoutsSsgWorkbench')![1];
  assert.match(layoutsHtml, /<table aria-label="Compiled file-based routes"/);
  assert.match(layoutsHtml, /<th scope="col"/);

  const conditionalModules = [
    'router',
    'validator',
    'store',
    'middleware',
    'ssr',
    'realtime',
    'di',
    'openapi',
    'quality',
    'config',
    'edge-sessions',
    'jobs-cron',
    'audit',
  ] as const;
  for (const modId of conditionalModules) {
    const modMarkup = renderToStaticMarkup(<ModulesView initialModule={modId} />);
    const modA11y = auditAccessibilityHtml(modMarkup);
    assert.equal(modA11y.score, 100, `ModulesView(${modId}) failed audit: ${JSON.stringify(modA11y.issues)}`);
    assert.equal(modA11y.issues.length, 0, `ModulesView(${modId}) reported accessibility issues`);
    if (modId === 'quality') {
      assert.match(modMarkup, /<table aria-label="Bundle tree-shaking report"/);
      assert.match(modMarkup, /<th scope="col"/);
    }
  }

  const stylesI18nHtml = viewsToAudit.find(([n]) => n === 'StylesI18nSeoWorkbench')![1];
  assert.match(stylesI18nHtml, /<table aria-label="Content-hashed asset manifest"/);
  assert.match(stylesI18nHtml, /<th scope="col"/);

  const darkStudioMarkup = renderToStaticMarkup(<StudioView isDark={true} onToggleTheme={() => {}} />);
  assert.match(darkStudioMarkup, /aria-pressed="true"/);
  assert.match(darkStudioMarkup, /aria-label="Switch to light theme"/);
  assert.equal(auditAccessibilityHtml(darkStudioMarkup).score, 100);

  const aiErrMarkup = renderToStaticMarkup(
    <AiExecutionInspector
      status="error"
      error="Provider timeout"
      events={[]}
    />
  );
  assert.ok(aiErrMarkup.includes('Provider timeout'));
  assert.equal(auditAccessibilityHtml(aiErrMarkup).score, 100);
});

test('@valdevra/react Phase 12: RSC Flight Wire decoder, ReadableStream consumer & <ValdevraRscOutlet />', async () => {
  const MetricBadgeRef = defineClientReference<{ label: string; region: string }>({
    id: 'valdevra.client.MetricBadge',
    name: 'MetricBadge',
  });

  function MetricBadge({ label, region }: { label: string; region: string }) {
    return (
      <div data-client-badge="true">
        <strong>{label}</strong>
        <span>{region}</span>
      </div>
    );
  }

  const flight = renderRscFlightStream({
    root: rscElement(
      'main',
      { className: 'rsc-main' },
      rscElement('h2', null, 'Edge Overview'),
      rscSuspense({
        fallback: rscElement('p', null, 'Pending...'),
        children: rscElement(
          async () => {
            await new Promise((r) => setTimeout(r, 8));
            return rscElement(MetricBadgeRef, { label: 'Active Cluster', region: 'eu-west-2' });
          },
          null
        ),
      }),
      rscElement(
        () => {
          throw new Error('hidden error');
        },
        null
      )
    ),
  });

  const decodedStream = await consumeRscFlightStream(flight.stream);
  assert.ok(decodedStream.frames.length >= 4);

  const reconstructedHtml = renderToStaticMarkup(
    <ValdevraRscOutlet
      payload={decodedStream}
      clientRegistry={{ 'valdevra.client.MetricBadge': MetricBadge }}
    />
  );
  assert.ok(reconstructedHtml.includes('Edge Overview'));
  assert.ok(reconstructedHtml.includes('data-client-badge="true"'));
  assert.ok(reconstructedHtml.includes('Active Cluster'));
  assert.ok(reconstructedHtml.includes('eu-west-2'));
  assert.ok(reconstructedHtml.includes('data-rsc-error="true"'));
  assert.ok(reconstructedHtml.includes('Server component render error'));

  const textPayload = decodeRscFlightText(
    decodedStream.frames.map((f) => f.raw).join('\n')
  );
  assert.equal(textPayload.frames.length, decodedStream.frames.length);
});

test('Studio sandbox executes all presets including @valdevra/core/* subpath imports', async () => {
  assert.ok(STUDIO_PRESETS.length >= 12);
  for (const presetId of ['native-view-forms-compiler', 'styles-i18n-security']) {
    const preset = STUDIO_PRESETS.find((p) => p.id === presetId);
    assert.ok(preset, `Missing Studio preset ${presetId}`);
    const run = await executeValdevraSnippet(preset.code);
    assert.equal(run.ok, true, `Preset ${presetId} failed: ${run.error ?? 'unknown error'}`);
  }
});

test('@valdevra/react Phase 36: useDataQuery & useServerAction hooks SSR and reactive runner integration', async () => {
  const userLoader = defineDataLoader<void, { name: string }>({
    id: 'react.user',
    run: () => ({ name: 'Grace Hopper' }),
  });
  const saveAction = defineAction<{ title: string }, { saved: string }>({
    id: 'react.save',
    handler: (input) => ({ saved: input.title }),
  });

  const dataClient = createDataClient();
  dataClient.setQueryData(userLoader, { name: 'Ada Lovelace' });
  const queryHandle = dataClient.query(userLoader, undefined, { immediate: false });

  const actionClient = createActionClient({
    fetch: async (_url, init) =>
      new Response(
        JSON.stringify({
          ok: true,
          actionId: 'react.save',
          status: 200,
          data: { saved: JSON.parse(String(init?.body ?? '{}')).title },
          revalidatedTags: [],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const runner = actionClient.createRunner(saveAction);

  function DataPanel() {
    const q = useDataQuery(queryHandle);
    const qDirect = useDataQuery(dataClient, userLoader, undefined, { immediate: false });
    const a = useServerAction(runner);
    return (
      <section data-query-status={q.status} data-action-status={a.status}>
        <h1>{q.data?.name ?? 'empty'}</h1>
        <span>{qDirect.data?.name ?? 'missing'}</span>
        <span>{a.data?.saved ?? 'unsaved'}</span>
      </section>
    );
  }

  const preHtml = renderToStaticMarkup(<DataPanel />);
  assert.ok(preHtml.includes('data-query-status="success"'));
  assert.ok(preHtml.includes('data-action-status="idle"'));
  assert.ok(preHtml.includes('Ada Lovelace'));

  const runOut = await runner.run({ title: 'Valdevra 36' });
  assert.equal(runOut.ok, true);
  queryHandle.mutate({ name: 'Margaret Hamilton' });

  const postHtml = renderToStaticMarkup(<DataPanel />);
  assert.ok(postHtml.includes('data-action-status="success"'));
  assert.ok(postHtml.includes('Margaret Hamilton'));
  assert.ok(postHtml.includes('Valdevra 36'));
  queryHandle.dispose();
});

test('@valdevra/react Phase 38: useForm, useFormField & useFieldArray SSR and reactive form state hooks', async () => {
  const form = createForm<{
    workspaceName: string;
    team: Array<{ email: string }>;
  }>({
    id: 'react-p38-form',
    schema: v.object({
      workspaceName: v.string().min(3),
      team: v.array(v.object({ email: v.string().email() })).min(1),
    }),
    initialValues: {
      workspaceName: 'acme-pro',
      team: [{ email: 'lead@valdevra.dev' }],
    },
  });

  function FormPanel() {
    const f = useForm(form);
    const slugField = useFormField(form, 'workspaceName', { required: true });
    const teamArr = useFieldArray<{ workspaceName: string; team: Array<{ email: string }> }, { email: string }>(
      form,
      'team'
    );
    return (
      <section data-valid={String(f.isValid)} data-team-count={String(teamArr.length)}>
        <input
          {...slugField.getA11yProps()}
          value={String(slugField.value ?? '')}
          readOnly
        />
        {slugField.error && <span data-slug-err="true">{slugField.error}</span>}
        <ul>
          {teamArr.fields.map((entry) => (
            <li key={entry.key} data-path={entry.path}>
              {entry.value.email}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const initialHtml = renderToStaticMarkup(<FormPanel />);
  assert.ok(initialHtml.includes('data-valid="true"'));
  assert.ok(initialHtml.includes('data-team-count="1"'));
  assert.ok(initialHtml.includes('value="acme-pro"'));
  assert.ok(initialHtml.includes('data-path="team[0]"'));

  form.setValue('workspaceName', 'x', { validate: true });
  form.fieldArray<{ email: string }>('team').prepend({ email: 'new@valdevra.dev' });
  const updatedHtml = renderToStaticMarkup(<FormPanel />);
  assert.ok(updatedHtml.includes('data-valid="false"'));
  assert.ok(updatedHtml.includes('data-team-count="2"'));
  assert.ok(updatedHtml.includes('data-slug-err="true"'));
  assert.ok(updatedHtml.includes('new@valdevra.dev'));
  form.destroy();

  const seoPanelHtml = renderToStaticMarkup(<StylesI18nSeoWorkbench initialTab="seo-a11y" />);
  assert.ok(seoPanelHtml.includes('id="vwf-seo-og-image"'));
  assert.ok(seoPanelHtml.includes('id="vwf-contrast-fg"'));
  assert.ok(seoPanelHtml.includes('id="vwf-contrast-bg"'));
  assert.ok(seoPanelHtml.includes('AA Normal (4.5:1): PASS'));
  assert.ok(seoPanelHtml.includes('Load Contrast Issue'));
  assert.ok(seoPanelHtml.includes('Open Graph Image URL'));
  assert.ok(seoPanelHtml.includes('Run Server SEO &amp; A11y Audit'));
  assert.match(seoPanelHtml, /focus-visible:outline-2[^>]*>Run Server SEO &amp; A11y Audit/);
});

test('@valdevra/react Phase 69: rscClient rejects non-integer chunk IDs, strips unsafe keys/props/URLs, guards cycles & preserves null action args', async () => {
  // 1. Strict non-negative integer chunk IDs only
  assert.equal(parseRscFlightLine('-1:"bad"'), null);
  assert.equal(parseRscFlightLine('1abc:"bad"'), null);
  assert.deepEqual(parseRscFlightLine('0:{"ok":true}'), {
    chunkId: 0,
    tag: 'J',
    payload: { ok: true },
    raw: '0:{"ok":true}',
  });

  // 2. Prototype-polluting keys stripped during JSON parse
  const protoFrame = parseRscFlightLine('0:{"__proto__":{"polluted":true},"safe":"yes"}');
  assert.ok(protoFrame && protoFrame.tag === 'J');
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(protoFrame.payload, '__proto__'), false);

  // 3. Cyclic $@ chunk references do not overflow the stack
  const cyclicFlight = [
    '0:["$","div",null,{"children":"$@1"}]',
    '1:["$","span",null,{"children":"$@2"}]',
    '2:["$","em",null,{"children":"$@1"}]',
  ].join('\n');
  const cyclicHtml = renderToStaticMarkup(<ValdevraRscOutlet payload={cyclicFlight} />);
  assert.ok(cyclicHtml.includes('<div><span><em></em></span></div>'));

  // 4. Intrinsic DOM elements drop dangerouslySetInnerHTML, srcdoc, string on* handlers, and unsafe URLs
  const xssFlight =
    '0:["$","div",null,{"dangerouslySetInnerHTML":{"__html":"<img src=x>"},"onClick":"alert(1)","children":[["$","a","l1",{"href":"javascript:alert(1)","children":"bad"}],["$","a","l2",{"href":"https://example.com","children":"good"}],["$","iframe","f1",{"srcdoc":"<b>x</b>","title":"safe-frame"}]]}]';
  const xssHtml = renderToStaticMarkup(<ValdevraRscOutlet payload={xssFlight} />);
  assert.ok(!xssHtml.includes('javascript:'));
  assert.ok(!xssHtml.includes('alert(1)'));
  assert.ok(!xssHtml.includes('srcdoc'));
  assert.ok(!xssHtml.includes('<img src=x>'));
  assert.ok(xssHtml.includes('href="https://example.com"'));
  assert.ok(xssHtml.includes('title="safe-frame"'));

  // 5. callRscAction preserves explicit null args instead of coercing to {}
  let capturedBody = '';
  const actionRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'echoNull',
    args: null,
    fetchImpl: async (_url, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ ok: true, actionId: 'echoNull', result: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(actionRes.ok, true);
  assert.deepEqual(JSON.parse(capturedBody), { actionId: 'echoNull', args: null });
});

test('@valdevra/react Phase 70: readValdevraSsrData strips prototype-polluting JSON keys', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    getElementById: (id: string) =>
      id === '__VALDEVRA_DATA__'
        ? { textContent: '{"user":"ada","nested":{"__proto__":{"polluted":true},"role":"admin"},"__proto__":{"polluted":true}}' }
        : null,
  };
  try {
    const data = readValdevraSsrData<{ user: string; nested: { role: string } }>();
    assert.ok(data);
    assert.equal(data.user, 'ada');
    assert.equal(data.nested.role, 'admin');
    assert.equal(Object.prototype.hasOwnProperty.call(data, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(data.nested, '__proto__'), false);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('@valdevra/react Phase 71: rscClient malformed-frame resilience, data: URL/tag guards, stream bounds & non-JSON action errors (ADR-075)', async () => {
  // 1. Malformed JSON frame returns null instead of crashing decoder
  assert.equal(parseRscFlightLine('0:{truncated'), null);
  assert.equal(parseRscFlightLine('1:M{bad'), null);

  // 2. Non-image data: URLs and disallowed intrinsic tags are stripped
  const hardenedFlight = [
    '0:["$","div",null,{"children":[',
    '["$","script",null,{"children":"alert(1)"}],',
    '["$","object",null,{"data":"data:application/xhtml+xml,<html/>"}],',
    '["$","a","a1",{"href":"data:text/javascript,alert(1)","children":"bad"}],',
    '["$","a","a2",{"href":"data:image/png;base64,iVBOR","children":"ok"}],',
    '["$","div bad",null,{"children":"invalid"}]',
    ']}]',
  ].join('');
  const html = renderToStaticMarkup(<ValdevraRscOutlet payload={hardenedFlight} />);
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('<object'));
  assert.ok(!html.includes('data:text/javascript'));
  assert.ok(!html.includes('data:application/xhtml+xml'));
  assert.ok(html.includes('data:image/png;base64,iVBOR'));

  // 3. consumeRscFlightStream enforces maxBufferBytes, maxFrames, and AbortSignal
  const encoder = new TextEncoder();
  const oversized = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(encoder.encode(`0:${JSON.stringify('x'.repeat(200))}\n`));
      c.close();
    },
  });
  await assert.rejects(
    consumeRscFlightStream(oversized, undefined, { maxBufferBytes: 64 }),
    /exceeded 64 bytes/
  );

  const manyFrames = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(encoder.encode('0:"a"\n1:"b"\n2:"c"\n'));
      c.close();
    },
  });
  await assert.rejects(
    consumeRscFlightStream(manyFrames, undefined, { maxFrames: 2 }),
    /maxFrames \(2\)/
  );

  const ac = new AbortController();
  ac.abort();
  const abortedState = await consumeRscFlightStream(
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(encoder.encode('0:"late"\n'));
        c.close();
      },
    }),
    undefined,
    { signal: ac.signal }
  );
  assert.equal(abortedState.root, null);

  // 4. callRscAction handles non-JSON gateway error responses gracefully
  const badRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'save',
    fetchImpl: async () => new Response('<html>502 Bad Gateway</html>', { status: 502 }),
  });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.actionId, 'save');
  assert.equal(badRes.error, 'RSC action request failed (502)');
});

test('@valdevra/react ADR-123: RSC Flight frame validation, lowercase prop/URL/style/ref guards, action sanitization, deep SSR nulling, inspector cycle/BigInt safety & island error context', async () => {
  // 1. parseRscFlightLine rejects malformed M, S, and E payloads
  assert.equal(parseRscFlightLine('1:Enull'), null);
  assert.equal(parseRscFlightLine('2:M"bad"'), null);
  assert.equal(parseRscFlightLine('3:S123'), null);
  assert.equal(parseRscFlightLine('4:E{"noMessage":true}'), null);
  const validMod = parseRscFlightLine('5:M{"id":"mod-1","name":"Widget","chunks":["a.js",42]}');
  assert.ok(validMod && validMod.tag === 'M');
  assert.deepEqual(validMod.payload.chunks, ['a.js']);

  // 2. ValdevraRscOutlet strips lowercase unsafe props, non-object style, backslash URLs, non-function ref, and unsafe keys
  const payload = [
    '0:["$","div",{"bad":true},{"children":[',
    '["$","p","p1",{"dangerouslysetinnerhtml":{"__html":"<b>x</b>"},"innerhtml":"<b>y</b>","style":"color:red","ref":"notFn","children":"safe"}],',
    '["$","a","a1",{"href":"/\\\\evil.com","children":"bad-slash"}],',
    '["$","a","a2",{"href":"\\\\evil.com","children":"bad-backslash"}],',
    '["$","a","a3",{"href":"https://example.com/ok","children":"good"}]',
    ']}]',
  ].join('');
  const html = renderToStaticMarkup(<ValdevraRscOutlet payload={payload} />);
  assert.ok(html.includes('safe'));
  assert.ok(html.includes('good'));
  assert.ok(!html.includes('dangerouslysetinnerhtml'));
  assert.ok(!html.includes('innerhtml'));
  assert.ok(!html.includes('evil.com'));
  assert.ok(!html.includes('color:red'));

  // 3. callRscAction rejects control chars in actionId and strips prototype keys from JSON result
  const ctrlRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'bad\naction',
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    },
  });
  assert.equal(ctrlRes.ok, false);
  assert.match(ctrlRes.error ?? '', /Invalid RSC actionId/);

  const sanitizedAction = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'safeAction',
    fetchImpl: async () =>
      new Response(
        '{"ok":true,"actionId":"safeAction","result":{"ok":true,"__proto__":{"polluted":true},"constructor":{"bad":1}}}',
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  assert.equal(sanitizedAction.ok, true);
  assert.equal(
    Object.prototype.hasOwnProperty.call(sanitizedAction.result as object, '__proto__'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(sanitizedAction.result as object, 'constructor'),
    false
  );
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 4. readValdevraSsrData returns null beyond depth 32 instead of leaking raw unsanitized objects
  let deepJson = '{"__proto__":{"polluted":true},"leaf":1}';
  for (let i = 0; i < 36; i++) {
    deepJson = `{"n":${deepJson}}`;
  }
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    getElementById: (id: string) => (id === '__VALDEVRA_DATA__' ? { textContent: deepJson } : null),
  };
  try {
    const deep = readValdevraSsrData<Record<string, unknown>>();
    assert.ok(deep);
    let cur: unknown = deep;
    for (let i = 0; i < 33; i++) {
      assert.ok(cur && typeof cur === 'object');
      cur = (cur as Record<string, unknown>).n;
    }
    assert.equal(cur, null);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }

  // 5. AiExecutionInspector renders cyclic + BigInt payloads across all 4 serialization sites
  const cyclic: Record<string, unknown> = { count: BigInt(42) };
  cyclic.self = cyclic;
  const inspectorHtml = renderToStaticMarkup(
    <AiExecutionInspector
      status="approval_required"
      state={cyclic}
      pendingApproval={{ ticketId: 't-1', toolName: 'deploy', args: cyclic }}
      events={[
        {
          id: 'e-1',
          timestamp: '2026-12-22T00:00:00Z',
          author: 'agent',
          kind: 'tool',
          content: {
            role: 'model',
            parts: [{ type: 'toolCall', name: 'run', args: cyclic }],
          },
        },
        {
          id: 'e-2',
          timestamp: '2026-12-22T00:00:01Z',
          author: 'tool',
          kind: 'tool',
          content: {
            role: 'tool',
            parts: [{ type: 'toolResult', name: 'run', output: cyclic }],
          },
        },
      ]}
    />
  );
  assert.ok(inspectorHtml.includes('42n'));
  assert.ok(inspectorHtml.includes('[Circular]'));

  // 6. ValdevraIsland throws contextual TypeError naming the island on circular props
  const circularProps: Record<string, unknown> = {};
  circularProps.self = circularProps;
  assert.throws(
    () =>
      renderToStaticMarkup(
        <ValdevraIsland name="MetricsCard" props={circularProps}>
          <span>fallback</span>
        </ValdevraIsland>
      ),
    (err: unknown) =>
      err instanceof TypeError && err.message.includes('MetricsCard')
  );
});

test('@valdevra/react ADR-124: renderReactElementToSsrDocument forwards lang, nonce, and headTags', () => {
  const html = renderReactElementToSsrDocument({
    element: <div>ssr parity</div>,
    title: 'Parity Page',
    description: 'React SSR parity',
    lang: 'fr',
    nonce: 'nonce-abc123',
    headTags: '<meta name="theme-color" content="#0f172a" />',
    state: { ok: true },
  });
  assert.ok(html.includes('<html lang="fr">'));
  assert.ok(html.includes('nonce="nonce-abc123"'));
  assert.ok(html.includes('name="theme-color"'));
  assert.ok(html.includes('ssr parity'));
});

test('@valdevra/react ADR-130: AiExecutionInspector preserves shared non-cyclic refs and formats Errors', () => {
  const shared = { region: 'eu-west' };
  const html = renderToStaticMarkup(
    <AiExecutionInspector
      status="completed"
      state={{ first: shared, second: shared, lastError: new TypeError('bad-input') }}
      events={[]}
    />
  );
  assert.ok(!html.includes('[Circular]'));
  assert.ok(html.includes('TypeError'));
  assert.ok(html.includes('bad-input'));
  assert.equal(html.split('eu-west').length - 1 >= 2, true);
});

test('@valdevra/react ADR-144: UTF-8 stream buffer byte bounds, callRscAction header/status guards & client-ref fallback prop preservation', async () => {
  // 1. consumeRscFlightStream enforces maxBufferBytes against UTF-8 byte length (not UTF-16 code units)
  const encoder = new TextEncoder();
  const cjkPayload = `0:${JSON.stringify('中'.repeat(30))}\n`; // 34 UTF-16 chars, 94 UTF-8 bytes
  assert.ok(cjkPayload.length < 64);
  assert.ok(encoder.encode(cjkPayload).byteLength > 64);
  const cjkStream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(encoder.encode(cjkPayload));
      c.close();
    },
  });
  await assert.rejects(
    consumeRscFlightStream(cjkStream, undefined, { maxBufferBytes: 64 }),
    /exceeded 64 bytes/
  );

  // 2. callRscAction enforces protocol headers case-insensitively and preserves custom headers
  let capturedHeaders: Headers | null = null;
  const headerRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'saveItem',
    args: { id: 1 },
    headers: {
      'X-Valdevra-Action': 'spoofedAction',
      'Content-Type': 'text/plain',
      'X-Custom-Token': 'tok-123',
    },
    fetchImpl: async (_url, init) => {
      capturedHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({ ok: true, actionId: 'saveItem', result: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(headerRes.ok, true);
  assert.equal(capturedHeaders!.get('x-valdevra-action'), 'saveItem');
  assert.equal(capturedHeaders!.get('content-type'), 'application/json');
  assert.equal(capturedHeaders!.get('x-custom-token'), 'tok-123');

  // 3. callRscAction never reports ok: true on non-2xx HTTP responses even if body has { ok: true }
  const errStatusRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'saveItem',
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: true, actionId: 'saveItem', error: 'Forbidden' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
  });
  assert.equal(errStatusRes.ok, false);
  assert.equal(errStatusRes.error, 'Forbidden');

  // 4. Client component references keep their fallback prop while intrinsic DOM tags still drop it
  function AvatarBadge({ name, fallback }: { name: string; fallback?: string }) {
    return (
      <span data-avatar-name={name} data-avatar-fallback={fallback ?? 'MISSING'}>
        {fallback ?? name}
      </span>
    );
  }
  const avatarFlight = [
    '1:M{"id":"valdevra.client.AvatarBadge","name":"AvatarBadge","chunks":["avatar.js"]}',
    '0:["$","div",null,{"fallback":"drop-me","children":["$","$L1","a1",{"name":"Ada","fallback":"AL"}]}]',
  ].join('\n');
  const avatarHtml = renderToStaticMarkup(
    <ValdevraRscOutlet
      payload={avatarFlight}
      clientRegistry={{ 'valdevra.client.AvatarBadge': AvatarBadge }}
    />
  );
  assert.ok(!avatarHtml.includes('drop-me'));
  assert.ok(avatarHtml.includes('data-avatar-name="Ada"'));
  assert.ok(avatarHtml.includes('data-avatar-fallback="AL"'));
  assert.ok(avatarHtml.includes('>AL</span>'));
});

test('@valdevra/react ADR-154: ValdevraRscOutlet blocks unsafe cite URLs, strips raw key props & drops bare/lowercase on* props', () => {
  const flight = [
    '0:["$","blockquote","bq-1",{"cite":"javascript:alert(1)","key":"evil-key","on":"bad","onclick":"alert(2)","children":"quote"}]',
  ].join('\n');
  const html = renderToStaticMarkup(<ValdevraRscOutlet payload={flight} />);
  assert.ok(html.includes('quote'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('evil-key'));
  assert.ok(!html.includes(' onclick='));
  assert.ok(!html.includes(' on='));

  const safeFlight = [
    '0:["$","blockquote","bq-2",{"cite":"https://valdevra.dev/spec","children":"safe-cite"}]',
  ].join('\n');
  const safeHtml = renderToStaticMarkup(<ValdevraRscOutlet payload={safeFlight} />);
  assert.ok(safeHtml.includes('cite="https://valdevra.dev/spec"'));
  assert.ok(safeHtml.includes('safe-cite'));
});

test('@valdevra/react ADR-160: RSC Flight round-trip unescapes $$ string props on intrinsic elements and client components', async () => {
  const PriceBadge = defineClientReference<{
    amount: string;
    literalRef: string;
    meta: { label: string; tags: string[] };
  }>({
    id: 'valdevra.client.PriceBadge',
    name: 'PriceBadge',
    chunks: ['price-badge.js'],
  });

  const flight = renderRscFlightStream({
    root: rscElement(
      'div',
      { title: '$100', 'data-raw': '$$raw', 'data-ref': '$@9' },
      rscElement(PriceBadge, {
        amount: '$49.99',
        literalRef: '$@0',
        meta: { label: '$USD', tags: ['$sale', '$$vip'] },
      })
    ),
  });
  const text = await flight.collectText();
  const decoded = decodeRscFlightText(text);

  function PriceBadgeClient({
    amount,
    literalRef,
    meta,
  }: {
    amount: string;
    literalRef: string;
    meta: { label: string; tags: string[] };
  }) {
    return (
      <span
        data-amount={amount}
        data-literal-ref={literalRef}
        data-label={meta.label}
        data-tags={meta.tags.join('|')}
      />
    );
  }

  const html = renderToStaticMarkup(
    <ValdevraRscOutlet
      payload={decoded}
      clientRegistry={{ 'valdevra.client.PriceBadge': PriceBadgeClient }}
    />
  );
  assert.ok(html.includes('title="$100"'));
  assert.ok(html.includes('data-raw="$$raw"'));
  assert.ok(html.includes('data-ref="$@9"'));
  assert.ok(html.includes('data-amount="$49.99"'));
  assert.ok(html.includes('data-literal-ref="$@0"'));
  assert.ok(html.includes('data-label="$USD"'));
  assert.ok(html.includes('data-tags="$sale|$$vip"'));
});

test('@valdevra/react ADR-183: ValdevraRscOutlet validates srcset/imageSrcSet, callRscAction trims/rejects empty actionId & useDataQuery handles BigInt/cyclic inputs', async () => {
  // 1. Unsafe srcset / imageSrcSet candidates are blocked while safe https and base64 data:image/* survive
  const badSrcSetFlight = [
    '0:["$","img","i1",{"src":"/ok.png","srcSet":"javascript:alert(1) 1x, https://cdn.example/a.png 2x","imageSrcSet":"data:image/svg+xml,<svg/> 1x"}]',
  ].join('\n');
  const badHtml = renderToStaticMarkup(<ValdevraRscOutlet payload={badSrcSetFlight} />);
  assert.ok(badHtml.includes('src="/ok.png"'));
  assert.ok(!badHtml.includes('javascript:'));
  assert.ok(!badHtml.includes('srcSet='));
  assert.ok(!badHtml.includes('srcset='));
  assert.ok(!badHtml.includes('imageSrcSet='));
  assert.ok(!badHtml.includes('imagesrcset='));

  const badDataFlight = [
    '0:["$","img","i2",{"srcSet":"data:text/html,<script>alert(1)</script> 1x"}]',
  ].join('\n');
  const badDataHtml = renderToStaticMarkup(<ValdevraRscOutlet payload={badDataFlight} />);
  assert.ok(!badDataHtml.includes('data:text/html'));

  const safeSrcSetFlight = [
    '0:["$","img","i3",{"srcSet":"data:image/png;base64,iVBORw0KGgo= 1x, https://cdn.example/b.png 2x"}]',
  ].join('\n');
  const safeHtml = renderToStaticMarkup(<ValdevraRscOutlet payload={safeSrcSetFlight} />);
  assert.ok(safeHtml.includes('data:image/png;base64,iVBORw0KGgo= 1x'));
  assert.ok(safeHtml.includes('https://cdn.example/b.png 2x'));

  // 2. callRscAction rejects empty/whitespace actionId and trims before sending header/body
  const emptyRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: '   ',
    fetchImpl: async () => {
      throw new Error('fetch should not run for blank actionId');
    },
  });
  assert.equal(emptyRes.ok, false);
  assert.match(emptyRes.error ?? '', /Invalid RSC actionId/);

  let seenHeader = '';
  let seenBodyActionId = '';
  const trimmedRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: '  saveItem  ',
    fetchImpl: async (_url, init) => {
      const hdrs = new Headers(init?.headers);
      seenHeader = hdrs.get('x-valdevra-action') ?? '';
      seenBodyActionId = (JSON.parse(String(init?.body)) as { actionId: string }).actionId;
      return new Response(JSON.stringify({ ok: true, actionId: seenBodyActionId, result: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(trimmedRes.ok, true);
  assert.equal(seenHeader, 'saveItem');
  assert.equal(seenBodyActionId, 'saveItem');

  // 3. useDataQuery safely serializes BigInt and circular inputs without throwing
  const bigLoader = defineDataLoader<{ id: bigint; self?: unknown }, { ok: boolean }>({
    id: 'big-loader',
    run: async () => ({ ok: true }),
  });
  const client = createDataClient();
  const circularInput: { id: bigint; self?: unknown } = { id: 42n };
  circularInput.self = circularInput;
  function QueryProbe() {
    const q = useDataQuery(client, bigLoader, circularInput, { immediate: false });
    return <span data-status={q.status}>{q.status}</span>;
  }
  const probeHtml = renderToStaticMarkup(<QueryProbe />);
  assert.ok(probeHtml.includes('data-status="idle"'));
});

test('@valdevra/react ADR-191: ValdevraRscOutlet rejects malformed http:/https: without // and bare data:image/svg', () => {
  const flight = [
    '0:["$","div","r1",{"children":[',
    '["$","a","a1",{"href":"http:evil.example/a","children":"bad1"}],',
    '["$","a","a2",{"href":"https:evil.example/b","children":"bad2"}],',
    '["$","img","i1",{"src":"data:image/svg,<svg/>","alt":"badsvg"}],',
    '["$","a","a3",{"href":"https://cdn.example/ok","children":"good"}]',
    ']}]',
  ].join('');
  const html = renderToStaticMarkup(<ValdevraRscOutlet payload={flight} />);
  assert.equal(html.includes('evil.example'), false);
  assert.equal(html.includes('data:image/svg'), false);
  assert.ok(html.includes('href="https://cdn.example/ok"'));
});

test('@valdevra/react ADR-201: consumeRscFlightStream drains valid multi-line chunks exceeding maxBufferBytes while rejecting oversized single lines', async () => {
  const encoder = new TextEncoder();
  const lines = Array.from({ length: 12 }, (_, i) => `${i}:{"idx":${i},"msg":"short"}`).join('\n') + '\n';
  assert.ok(encoder.encode(lines).byteLength > 200);
  const multiLineStream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(encoder.encode(lines));
      c.close();
    },
  });
  const decoded = await consumeRscFlightStream(multiLineStream, undefined, { maxBufferBytes: 128 });
  assert.equal(decoded.frames.length, 12);
  assert.deepEqual(decoded.root, { idx: 0, msg: 'short' });

  const oversizedTrailing = `0:{"msg":"${'a'.repeat(180)}"}`;
  const badStream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(encoder.encode(oversizedTrailing));
      c.close();
    },
  });
  await assert.rejects(
    consumeRscFlightStream(badStream, undefined, { maxBufferBytes: 128 }),
    /exceeded 128 bytes/
  );
});

test('@valdevra/react ADR-212: rscClient blocks credentialed URLs, sanitizes intrinsic style objects, enforces strict action ok/actionId & finite elemKey', async () => {
  const flight = [
    '0:["$","div",null,{"children":[',
    '["$","a","a1",{"href":"https://user:pass@evil.example/login","children":"cred-link"}],',
    '["$","img","i1",{"src":"http://admin:secret@evil.example/pic.png","srcSet":"https://u:p@evil.example/1x.png 1x","alt":"cred-img"}],',
    '["$","p","p1",{"style":{"color":"navy","backgroundImage":"url(javascript:alert(1))","borderImage":"url(https://u:p@evil.example/b.png)","behavior":"url(evil.htc)","width":"expression(1)","opacity":0.5,"zIndex":null},"children":"styled"}],',
    '["$","span","s1",{"style":{"background":"url(data:text/html,<script>1</script>)"},"children":"dropped-style"}]',
    ']}]',
  ].join('');
  const html = renderToStaticMarkup(<ValdevraRscOutlet payload={flight} />);
  assert.equal(html.includes('evil.example'), false);
  assert.equal(html.includes('javascript:'), false);
  assert.equal(html.includes('behavior'), false);
  assert.equal(html.includes('expression('), false);
  assert.equal(html.includes('data:text/html'), false);
  assert.ok(html.includes('color:navy'));
  assert.ok(html.includes('opacity:0.5'));
  assert.ok(html.includes('dropped-style'));

  // Finite elemKey check (Infinity / NaN are never used as React keys even via pre-decoded payload)
  const nanDecoded = decodeRscFlightText('0:["$","em",0,{"children":"ok"}]');
  (nanDecoded.root as unknown[])[2] = Number.NaN;
  const nanHtml = renderToStaticMarkup(<ValdevraRscOutlet payload={nanDecoded} />);
  assert.ok(nanHtml.includes('<em>ok</em>'));

  // callRscAction treats non-boolean parsed.ok strictly and returns trimmed actionId on fallback/error
  const strFalseRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: '  saveItem  ',
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: 'false', result: 'nope' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  assert.equal(strFalseRes.ok, false);
  assert.equal(strFalseRes.actionId, 'saveItem');

  const nonJsonTrimRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: '  badJson  ',
    fetchImpl: async () => new Response('<html>500</html>', { status: 500 }),
  });
  assert.equal(nonJsonTrimRes.ok, false);
  assert.equal(nonJsonTrimRes.actionId, 'badJson');
});

test('@valdevra/react ADR-216: callRscAction rejects untrimmed control characters in actionId before .trim()', async () => {
  let called = false;
  const badRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'saveItem\x0b',
    fetchImpl: async () => {
      called = true;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  assert.equal(called, false);
  assert.equal(badRes.ok, false);
  assert.match(badRes.error ?? '', /control characters/i);
});

test('@valdevra/react ADR-235: callRscAction validates endpoint/actionId/headers and blocks 3xx redirects', async () => {
  const nonStrRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 123 as unknown as string,
  });
  assert.equal(nonStrRes.ok, false);

  const badEndpoint = await callRscAction({
    endpoint: 'https://user:pass@example.test/_rsc',
    actionId: 'saveItem',
  });
  assert.equal(badEndpoint.ok, false);
  assert.match(badEndpoint.error ?? '', /endpoint/i);

  const badHeader = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'saveItem',
    headers: { 'x-trace': 'ok\r\n' },
  });
  assert.equal(badHeader.ok, false);
  assert.match(badHeader.error ?? '', /control characters/i);

  let seenRedirect = '';
  const redirectRes = await callRscAction({
    endpoint: 'https://example.test/_rsc',
    actionId: 'saveItem',
    fetchImpl: async (_url, init) => {
      seenRedirect = String(init?.redirect ?? '');
      return new Response(null, { status: 307, headers: { location: 'https://evil.example.test/_rsc' } });
    },
  });
  assert.equal(seenRedirect, 'manual');
  assert.equal(redirectRes.ok, false);
  assert.match(redirectRes.error ?? '', /redirect/i);
});

test('ADR-272/368: src/components references public unscoped valdevra instead of @valdevra/(core|server|cli|valdevra)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const dir = fileURLToPath(new URL('../../../src/components', import.meta.url));
  const stale: string[] = [];
  for (const entry of fs.readdirSync(dir)) {
    if (!/\.(ts|tsx)$/.test(entry) || /\.test\.(ts|tsx)$/.test(entry)) continue;
    const content = fs.readFileSync(path.join(dir, entry), 'utf8');
    if (/@valdevra\/(?:core|server|cli|valdevra)\b/.test(content)) {
      stale.push(entry);
    }
  }
  assert.deepEqual(stale, []);
});

test('ADR-293: rscClient.tsx reuses shared own and utf8 helpers from runtimeInternals.ts', async () => {
  const fs = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const src = fs.readFileSync(
    fileURLToPath(new URL('../../../src/valdevra/rscClient.tsx', import.meta.url)),
    'utf8'
  );
  assert.equal(/new TextEncoder\(/.test(src), false);
  assert.equal(/Object\.prototype\.hasOwnProperty\.call\(/.test(src), false);
  assert.ok(src.includes("from './runtimeInternals.ts'"));
});

test('ADR-300: react.tsx and rscClient.tsx reuse shared setOwn with zero raw Object.defineProperty', async () => {
  const fs = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  for (const file of ['react.tsx', 'rscClient.tsx']) {
    const src = fs.readFileSync(
      fileURLToPath(new URL(`../../../src/valdevra/${file}`, import.meta.url)),
      'utf8'
    );
    assert.equal(src.includes('Object.defineProperty('), false, `Expected zero raw Object.defineProperty( in ${file}`);
    assert.ok(src.includes('setOwn('), `Expected setOwn( usage in ${file}`);
  }
});

test('ADR-303: callRscAction rejects invalid HTTP header token names without throwing', async () => {
  const { callRscAction } = await import('../../../src/valdevra/rscClient.tsx');
  let fetched = false;
  const result = await callRscAction({
    endpoint: 'https://example.com/_valdevra/action',
    actionId: 'saveItem',
    headers: { 'Bad Header Name': 'ok' },
    fetchImpl: async () => {
      fetched = true;
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(fetched, false);
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /Invalid RSC action header name/i);
});

test('@valdevra/react ADR-414: consumeRscFlightStream supports minimal AbortSignal stubs lacking addEventListener/removeEventListener', async () => {
  const encoder = new TextEncoder();
  const makeStream = () =>
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(encoder.encode('0:{"ok":true}\n'));
        c.close();
      },
    });

  const nonAborted = await consumeRscFlightStream(makeStream(), undefined, {
    signal: { aborted: false } as unknown as AbortSignal,
  });
  assert.deepEqual(nonAborted.root, { ok: true });

  const preAborted = await consumeRscFlightStream(makeStream(), undefined, {
    signal: { aborted: true } as unknown as AbortSignal,
  });
  assert.equal(preAborted.root, null);
  assert.equal(preAborted.frames.length, 0);
});



