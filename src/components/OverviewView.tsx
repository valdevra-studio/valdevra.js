import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Command, Copy, Terminal } from 'lucide-react';
import type { AppSection } from './TopBar';
import type { ModuleId } from './moduleCatalog';

interface OverviewViewProps {
  onNavigate: (section: AppSection) => void;
  onOpenModule: (moduleId: ModuleId) => void;
  onOpenCommandPalette?: () => void;
}

type ArchitectureLayer = 'all' | 'core' | 'server' | 'rendering' | 'ai-cloud';

interface CapabilityItem {
  num: string;
  moduleId: ModuleId;
  targetSection?: AppSection;
  layer: Exclude<ArchitectureLayer, 'all'>;
  title: string;
  summary: string;
  detail: string;
  featuredSpan?: string;
}

const CAPABILITIES: CapabilityItem[] = [
  {
    num: '01',
    moduleId: 'signals',
    layer: 'core',
    title: 'Fine-Grained Reactive Signals',
    summary: 'Automatic O(1) dependency tracking without virtual DOM diffing.',
    detail: 'signal(), computed(), effect(), and batch() coalesce synchronous mutations into single-pass updates.',
    featuredSpan: 'lg:col-span-2',
  },
  {
    num: '02',
    moduleId: 'router',
    layer: 'core',
    title: 'Zero-Config Parametric Router',
    summary: 'Deterministic specificity matching with guards and loaders.',
    detail: 'Resolves static, dynamic :param, and *wildcard segments with built-in redirects and history stack.',
  },
  {
    num: '03',
    moduleId: 'validator',
    layer: 'core',
    title: 'TypeScript-First Schema Validator',
    summary: 'Built-in structural parsing with zero external dependencies.',
    detail: 'Fluent v.object(), v.string(), v.number(), and v.array() rules with structured field error paths.',
  },
  {
    num: '04',
    moduleId: 'ssr',
    layer: 'server',
    title: 'Full-Stack SSR & API Route Compiler',
    summary: 'Live server-rendered HTML with serialized hydration payloads.',
    detail: 'Compiles typed Express endpoints and SSR pages with automatic XSS escaping and loader timing.',
    featuredSpan: 'lg:col-span-1',
  },
  {
    num: '05',
    moduleId: 'realtime',
    layer: 'server',
    title: 'Real-Time WebSocket Pub-Sub',
    summary: 'Authoritative multi-room channels, presence, and auto-reconnect.',
    detail: 'Streams validated JSON events across connected clients over native WebSockets on port 3000.',
  },
  {
    num: '06',
    moduleId: 'di',
    layer: 'core',
    title: 'Dependency Injection Container',
    summary: 'Typed singleton, scoped, and transient service resolution.',
    detail: 'Detects circular graphs automatically and isolates per-request service lifetimes.',
  },
  {
    num: '07',
    moduleId: 'openapi',
    layer: 'server',
    title: 'OpenAPI 3.1 & Typed SDK Compiler',
    summary: 'Zero-config API documentation and TypeScript fetch client.',
    detail: 'Introspects validator schemas directly to emit OpenAPI 3.1 JSON and typed client classes.',
  },
  {
    num: '08',
    moduleId: 'quality',
    layer: 'rendering',
    title: 'Built-In Test Runner & Bundle Analyzer',
    summary: 'Live assertion suite and tree-shaking reachability report.',
    detail: 'Verifies framework invariants and measures raw, minified, and gzipped byte budgets.',
  },
  {
    num: '09',
    moduleId: 'middleware',
    layer: 'server',
    title: 'Composable Edge Middleware & Store',
    summary: 'Async onion dispatch, rate limits, auth guards, and SWR cache.',
    detail: 'Unifies CORS, Bearer authentication, request validation, and undo/redo state snapshots.',
  },
  {
    num: '10',
    moduleId: 'edge-sessions',
    layer: 'server',
    title: 'Edge Fetch, Signed Sessions & Cache',
    summary: 'Portable Web Request/Response adapter with HMAC cookies and ETag 304.',
    detail: 'Runs identically on Cloudflare Workers, Deno, and Node.js with Web Crypto session signing and CSRF protection.',
  },
  {
    num: '11',
    moduleId: 'jobs-cron',
    layer: 'server',
    title: 'Background Jobs, Cron & Event Bus',
    summary: 'Retry queue with backoff, dead letters, 5-field UTC cron & typed pub-sub.',
    detail: 'Executes prioritized async background tasks with automatic dead-letter tracking and scheduled sweeps.',
  },
  {
    num: '12',
    moduleId: 'audit',
    layer: 'core',
    title: 'Live Full-Stack Pro Audit Suite',
    summary: 'End-to-end runtime verification across Node.js, Edge Workers, and Browser.',
    detail: 'Executes live universal core checks plus server telemetry, DI graph, and WebSocket diagnostics on demand.',
  },
  {
    num: '13',
    moduleId: 'vwf-runtime',
    layer: 'core',
    title: 'VWF Application Kernel & Lifecycle',
    summary: 'Topological module boot graph, plugin dependencies & lifecycle hooks.',
    detail: 'Coordinates idle-to-ready startup, cycle detection, plugin requirements, and graceful teardown.',
  },
  {
    num: '14',
    moduleId: 'repository',
    layer: 'server',
    title: 'Typed Repository, SQL & Migrations',
    summary: 'Parameterized PostgreSQL/SQLite compiler, unique guards & rollback.',
    detail: 'Validates records against schemas, compiles $1/? SQL safely, and executes ordered schema migrations.',
  },
  {
    num: '15',
    moduleId: 'telemetry',
    layer: 'server',
    title: 'W3C Traceparent, Metrics & Boundaries',
    summary: 'Distributed request spans, p50/p95/p99 histograms & 500 redaction.',
    detail: 'Tracks live API latency percentiles and ensures internal server errors are never leaked in production.',
  },
  {
    num: '16',
    moduleId: 'auth-rbac',
    layer: 'server',
    title: 'HS256 JWT, API Keys & RBAC Policies',
    summary: 'Web Crypto JWT signing, SHA-256 hashed keys & declarative rules.',
    detail: 'Enforces role and action policies with constant-time token verification and revoked-key rejection.',
  },
  {
    num: '17',
    moduleId: 'streaming-ssr',
    layer: 'rendering',
    title: 'Streaming SSR, Islands & Preload Hints',
    summary: 'Chunked ReadableStream HTML flushing and inline async island swaps.',
    detail: 'Delivers immediate document shells with RFC 8288 modulepreload headers and safe HTML escaping.',
  },
  {
    num: '18',
    moduleId: 'codegen',
    layer: 'rendering',
    title: 'CLI Resource & Schema Codegen',
    summary: 'Scaffolds schemas, repositories, endpoints, and Node tests.',
    detail: 'Generates ready-to-run TypeScript CRUD modules wired directly into the offline starter archive.',
  },
  {
    num: '19',
    moduleId: 'vwf-runtime',
    targetSection: 'studio',
    layer: 'ai-cloud',
    title: 'AI Agents, Workflows & HITL Gates',
    summary: 'Zero-dep LLM agents, tool schemas, multi-agent pipelines, and approvals.',
    detail: 'Orchestrates OpenAI, Anthropic, Gemini, and Ollama models with human-in-the-loop pause/resume checkpoints.',
    featuredSpan: 'lg:col-span-2',
  },
  {
    num: '20',
    moduleId: 'vwf-runtime',
    targetSection: 'studio',
    layer: 'ai-cloud',
    title: 'AI Memory, MCP/A2A & Evaluations',
    summary: 'Hybrid RAG memory, MCP JSON-RPC, Agent-to-Agent cards, and replay evals.',
    detail: 'Protects agent turns with PII/injection guardrails, W3C spans, offline trace replay, and trajectory scoring.',
  },
  {
    num: '21',
    moduleId: 'tenancy-cloud',
    layer: 'ai-cloud',
    title: 'Multi-Tenancy & S3/GCS Cloud Artifacts',
    summary: 'Header/subdomain/path tenant isolation, quotas, and AWS SigV4 / GCS adapters.',
    detail: 'Scopes SQL queries, caches, and object keys per tenant while signing AWS S3, R2, and GCS requests via Web Crypto.',
  },
  {
    num: '22',
    moduleId: 'codegen',
    targetSection: 'cli',
    layer: 'ai-cloud',
    title: 'Edge & Cloud Platform CLI Deployers',
    summary: 'Compiles Cloudflare Workers, Vercel Edge, Deno Deploy, Fly.io & Docker bundles.',
    detail: 'Emits ready-to-deploy wrangler.toml, vercel.json, deno.json, fly.toml, and non-root Alpine Dockerfiles.',
  },
  {
    num: '23',
    moduleId: 'graphql-rsc',
    layer: 'server',
    title: 'GraphQL API Engine & DataLoader',
    summary: 'Zero-dep GraphQL lexer/parser, SDL compiler, depth guards & N+1 batching.',
    detail: 'Executes GraphQL queries, mutations, fragments, and __schema introspection with Web Fetch portability.',
  },
  {
    num: '24',
    moduleId: 'graphql-rsc',
    layer: 'rendering',
    title: 'React Server Components (Flight Wire)',
    summary: 'Chunked text/x-component streaming, Suspense boundaries & Server Actions.',
    detail: 'Streams async Server Components and Client Module References via ReadableStream to <ValdevraRscOutlet />.',
  },
  {
    num: '25',
    moduleId: 'native-view',
    layer: 'rendering',
    title: 'Independent Component & Rendering Engine',
    summary: 'Zero-React signal DOM mounting, partial islands, Suspense & native SSR.',
    detail: 'Compiles defineComponent(), Show, For, ErrorBoundary, context, and O(1) DOM updates natively inside @valdevra/valdevra.',
    featuredSpan: 'lg:col-span-1',
  },
  {
    num: '26',
    moduleId: 'layouts-ssg',
    layer: 'rendering',
    title: 'Nested Layouts, Route Groups & SSG/ISR',
    summary: 'File-based route compilation, optional params, mutations, prefetch & ISR.',
    detail: 'Supports (group) transparent layouts, :param? matching, parallel loaders, buildStaticSite(), and tag-based ISR cache revalidation.',
  },
  {
    num: '27',
    moduleId: 'forms-compiler',
    layer: 'rendering',
    title: 'Reactive Form Engine & Standalone Compiler',
    summary: 'Signal-backed forms, AbortController async validation, template compiler & chunk DCE.',
    detail: 'Combines createForm() field arrays, file rules, and ARIA bindings with native <vwf-template> lowering, server stripping, Source Maps v3, and chunk manifests.',
  },
  {
    num: '28',
    moduleId: 'styles-i18n-seo',
    layer: 'rendering',
    title: 'Scoped CSS, i18n, SEO & A11y Diagnostics',
    summary: 'Hashed style scoping, RTL localization, sitemaps & WCAG audits.',
    detail: 'Provides scopeCss(), CSS modules, content-hashed asset manifests, createI18n() Intl plurals, sitemap XML, JSON-LD, and HTML accessibility linting.',
  },
  {
    num: '29',
    moduleId: 'security-cache',
    layer: 'core',
    title: 'Security Engine, Tag Cache & Reactive Watch',
    summary: 'SSRF/path/CSP guards, PBKDF2, JWT rotation, bounded LRU tags & watch().',
    detail: 'Adds zero-dep SSRF URL checks, magic-byte MIME validation, PBKDF2 hashing, account lockout, tag LRU eviction, idempotent seed runner, reactive proxies & AsyncResource.',
  },
];

const FEATURED_CAPABILITIES = CAPABILITIES.filter((cap) => Boolean(cap.featuredSpan));
const INDEX_CAPABILITIES = CAPABILITIES.filter((cap) => !cap.featuredSpan);

const LAYER_FILTERS: Array<{ id: ArchitectureLayer; label: string }> = [
  { id: 'all', label: 'All Subsystems' },
  { id: 'core', label: 'Core & Reactivity' },
  { id: 'server', label: 'Server & Protocols' },
  { id: 'rendering', label: 'Rendering & DX' },
  { id: 'ai-cloud', label: 'AI & Cloud' },
];

const CODE_EXAMPLES: Array<{
  id: 'config' | 'endpoint' | 'view';
  filename: string;
  label: string;
  code: string;
}> = [
  {
    id: 'config',
    filename: 'valdevra.config.ts',
    label: 'Minimal Full-Stack Config',
    code: `import { defineConfig } from '@valdevra/valdevra';

export default defineConfig({
  appName: 'edge-commerce',
  target: 'edge',
  routing: 'file-based',
  plugins: {
    auth: true,
    realtime: true,
    openapi: true,
    di: true,
  },
});`,
  },
  {
    id: 'endpoint',
    filename: 'src/routes/orders.ts',
    label: 'Typed Endpoint & Schema',
    code: `import { v } from '@valdevra/valdevra';
import { defineEndpoint } from '@valdevra/valdevra/server';

export const createOrder = defineEndpoint({
  id: 'createOrder',
  method: 'POST',
  path: '/api/orders',
  summary: 'Create validated storefront order',
  requestSchema: v.object({
    sku: v.string().min(3),
    quantity: v.number().int().min(1).max(50),
  }),
  handler: ({ body }) => ({
    orderId: 'ord_9402',
    accepted: body,
  }),
});`,
  },
  {
    id: 'view',
    filename: 'src/views/counter.view.ts',
    label: 'Native Signal Component',
    code: `import { computed, defineComponent, h, signal } from '@valdevra/valdevra';

export const ClusterMeter = defineComponent(() => {
  const nodes = signal(4);
  const throughput = computed(() => nodes.get() * 1250);

  return h('section', { class: 'meter' },
    h('strong', null, () => \`\${throughput.get()} req/s\`),
    h('button', { onClick: () => nodes.set((n) => n + 1) }, 'Scale Node')
  );
});`,
  },
];

export function OverviewView({
  onNavigate,
  onOpenModule,
  onOpenCommandPalette,
}: OverviewViewProps) {
  const [imageError, setImageError] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);
  const [activeLayer, setActiveLayer] = useState<ArchitectureLayer>('all');
  const [activeCodeTab, setActiveCodeTab] = useState<'config' | 'endpoint' | 'view'>('config');
  const [copiedExample, setCopiedExample] = useState(false);
  const isMountedRef = useRef(true);
  const cliTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exampleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (cliTimerRef.current !== null) clearTimeout(cliTimerRef.current);
      if (exampleTimerRef.current !== null) clearTimeout(exampleTimerRef.current);
    };
  }, []);

  const cliSnippet = 'npx @valdevra/valdevra create my-pro-app --target node';

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliSnippet);
      if (!isMountedRef.current) return;
      setCopiedCli(true);
      if (cliTimerRef.current !== null) clearTimeout(cliTimerRef.current);
      cliTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) setCopiedCli(false);
      }, 1800);
    } catch {
      if (isMountedRef.current) setCopiedCli(false);
    }
  };

  const activeExample = CODE_EXAMPLES.find((ex) => ex.id === activeCodeTab) ?? CODE_EXAMPLES[0];

  const handleCopyExample = async () => {
    try {
      await navigator.clipboard.writeText(activeExample.code);
      if (!isMountedRef.current) return;
      setCopiedExample(true);
      if (exampleTimerRef.current !== null) clearTimeout(exampleTimerRef.current);
      exampleTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) setCopiedExample(false);
      }, 1800);
    } catch {
      if (isMountedRef.current) setCopiedExample(false);
    }
  };

  const filteredIndex =
    activeLayer === 'all'
      ? INDEX_CAPABILITIES
      : INDEX_CAPABILITIES.filter((cap) => cap.layer === activeLayer);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      {/* Split Hero Section */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col justify-between lg:col-span-6">
          <div>
            <p className="text-[13px] font-medium tracking-normal text-slate-500 dark:text-slate-400">
              Full-Stack TypeScript Framework · Edge, Node.js &amp; Browser · Zero Runtime Dependencies
            </p>
            <h1 className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,3.8vw,3.35rem)] font-bold leading-[1.08] tracking-[-0.025em] text-slate-950 sm:mt-4 dark:text-slate-50">
              Build high-performance web applications with minimal configuration.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-[1.65] text-slate-600 sm:mt-5 dark:text-slate-300">
              Valdevra.js unifies fine-grained signals, parametric routing, SSR compilation, WebSocket pub-sub channels, dependency injection, OpenAPI generation, and built-in testing in one cohesive TypeScript runtime.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-8 sm:gap-3.5">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-blue-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:flex-initial sm:px-5 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <span>Open Pro Studio</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('cli')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:flex-initial sm:px-5 dark:border-slate-800 dark:bg-[#101520] dark:text-slate-100 dark:hover:border-slate-700 dark:hover:bg-slate-800/80"
              >
                <span>Scaffold Starter</span>
              </button>
            </div>
          </div>

          {/* Interactive CLI Quick-Copy Bar */}
          <div className="mt-7 flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 sm:mt-10 sm:gap-4 sm:px-4 sm:py-3 dark:border-slate-800/90 dark:bg-[#101520]">
            <div className="flex min-w-0 items-center gap-2">
              <Terminal className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <code className="truncate font-mono text-xs tracking-tight text-slate-800 dark:text-slate-200">
                {cliSnippet}
              </code>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {onOpenCommandPalette && (
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  aria-label="Open command palette"
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[34px] sm:min-w-0 sm:gap-1.5 sm:px-2.5 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <Command className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>K</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyCli}
                aria-label={copiedCli ? 'CLI create command copied' : 'Copy CLI create command'}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[34px] dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copiedCli ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <span className="sr-only" role="status" aria-live="polite">
              {copiedCli ? 'Copied CLI command to clipboard' : ''}
            </span>
          </div>
        </div>

        {/* Hero Visual Anchor (16:9 Architectural Asset with Fallback) */}
        <div className="lg:col-span-6">
          <div className="relative h-full min-h-[220px] overflow-hidden rounded-xl border border-slate-200/90 bg-slate-100 sm:min-h-[300px] dark:border-slate-800/90 dark:bg-[#101520]">
            {!imageError ? (
              <img
                src="/src/assets/images/hero_valdevra_architecture_1796897184389.jpg"
                alt="Modular brushed aluminum and frosted glass blocks illustrating Valdevra.js zero-config architecture"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="aspect-video h-full w-full object-cover lg:aspect-auto lg:h-full"
              />
            ) : (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center bg-slate-100 p-6 text-center sm:min-h-[300px] sm:p-8 dark:bg-[#101520]">
                <p className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100">
                  Valdevra.js Modular Core
                </p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Signals · Router · SSR · WebSockets · DI · OpenAPI
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Full-width 2x2 Mobile / 1x4 Desktop Architectural Summary Strip */}
      <section
        aria-label="Framework specifications"
        className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200/90 bg-slate-200/90 sm:mt-12 lg:grid-cols-4 dark:border-slate-800/90 dark:bg-slate-800/90"
      >
        <div className="min-w-0 bg-white p-4 sm:p-6 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Package Distribution</p>
          <p className="mt-1.5 font-display text-lg font-semibold tracking-tight text-slate-950 tabular-nums sm:mt-2 sm:text-2xl dark:text-slate-50">
            1 Unified Package
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            11 internal workspaces · 0 runtime deps
          </p>
        </div>
        <div className="min-w-0 bg-white p-4 sm:p-6 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Live Infrastructure</p>
          <p className="mt-1.5 font-display text-lg font-semibold tracking-tight text-slate-950 tabular-nums sm:mt-2 sm:text-2xl dark:text-slate-50">
            SSR + WS + AI
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Express, Pub-Sub, MCP &amp; A2A
          </p>
        </div>
        <div className="min-w-0 bg-white p-4 sm:p-6 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Config Overhead</p>
          <p className="mt-1.5 font-display text-lg font-semibold tracking-tight text-slate-950 tabular-nums sm:mt-2 sm:text-2xl dark:text-slate-50">
            10 Lines
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Smart Edge &amp; Node.js defaults
          </p>
        </div>
        <div className="min-w-0 bg-white p-4 sm:p-6 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">API &amp; Starter Output</p>
          <p className="mt-1.5 font-display text-lg font-semibold tracking-tight text-slate-950 tabular-nums sm:mt-2 sm:text-2xl dark:text-slate-50">
            OpenAPI + ZIP
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Typed SDK &amp; AI starter kit
          </p>
        </div>
      </section>

      {/* Flagship Capabilities Bento + Indexed Architecture Directory */}
      <section className="mt-14 sm:mt-20">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end sm:gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
              Complete architecture out of the box
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Every framework subsystem runs directly against our live Node.js server and in-browser runtime with zero external package sprawl.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('modules')}
            className="inline-flex min-h-[40px] self-start items-center rounded py-1 text-sm font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:self-auto dark:text-blue-400 dark:focus-visible:outline-blue-400"
          >Browse all APIs</button>
        </div>

        {/* 4 Curated Architectural Pillars */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:gap-5 lg:grid-cols-3">
          {FEATURED_CAPABILITIES.map((cap) => (
            <button
              key={cap.num}
              type="button"
              onClick={() =>
                cap.targetSection ? onNavigate(cap.targetSection) : onOpenModule(cap.moduleId)
              }
              className={`group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 text-left transition-colors duration-150 hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:p-7 dark:border-slate-800/90 dark:bg-[#101520] dark:hover:border-slate-600 ${cap.featuredSpan ?? ''}`}
            >
              <div>
                <p className="font-mono text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                  {cap.num} · {cap.moduleId}
                </p>
                <h3 className="mt-2.5 font-display text-lg font-semibold tracking-tight text-slate-950 transition-colors group-hover:text-blue-700 sm:mt-3 sm:text-xl dark:text-slate-50 dark:group-hover:text-blue-400">
                  {cap.title}
                </h3>
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                  {cap.summary}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {cap.detail}
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 sm:mt-6 dark:text-blue-400">
                <span>
                  {cap.targetSection === 'studio'
                    ? 'Open Pro Studio'
                    : cap.targetSection === 'cli'
                      ? 'Open CLI & Export'
                      : 'Open interactive sandbox'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>

        {/* Clean Indexed Subsystem Directory */}
        <div className="mt-8 overflow-hidden rounded-xl border border-slate-200/90 bg-white sm:mt-10 dark:border-slate-800/90 dark:bg-[#101520]">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200/90 px-4 py-4 sm:flex-row sm:items-center sm:px-6 dark:border-slate-800/90">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                Full Subsystem Index
              </h3>
              <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                Showing {filteredIndex.length} of {INDEX_CAPABILITIES.length} additional subsystems
              </p>
            </div>

            <div
              role="group"
              aria-label="Filter subsystems by layer"
              className="vwf-scrollbar flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 sm:flex-wrap dark:bg-slate-800/80"
            >
              {LAYER_FILTERS.map((layer) => {
                const active = activeLayer === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveLayer(layer.id)}
                    className={`min-h-[40px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2.5 dark:focus-visible:outline-blue-400 ${
                      active
                        ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                        : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {layer.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-slate-200/80 md:grid-cols-2 md:divide-y-0 dark:divide-slate-800/80">
            {filteredIndex.map((cap, idx) => {
              const isRightCol = idx % 2 === 1;
              const isTopRow = idx < 2;
              return (
                <button
                  key={cap.num}
                  type="button"
                  onClick={() =>
                    cap.targetSection ? onNavigate(cap.targetSection) : onOpenModule(cap.moduleId)
                  }
                  className={`group flex min-h-[56px] items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-slate-50/90 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700 sm:px-6 sm:py-4 dark:hover:bg-slate-800/40 dark:focus-visible:outline-blue-400 ${
                    isRightCol ? 'md:border-l md:border-slate-200/80 dark:md:border-slate-800/80' : ''
                  } ${!isTopRow ? 'md:border-t md:border-slate-200/80 dark:md:border-slate-800/80' : ''}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-xs font-medium text-slate-400 tabular-nums dark:text-slate-500">
                        {cap.num}
                      </span>
                      <span className="font-display text-sm font-semibold text-slate-950 transition-colors group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                        {cap.title}
                      </span>
                    </div>
                    <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {cap.summary}
                    </p>
                  </div>
                  <ArrowRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-blue-700 dark:group-hover:text-blue-400"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Request-to-Edge Execution Pipeline Schematic */}
        <section
          aria-label="Execution pipeline architecture"
          className="mt-8 overflow-hidden rounded-xl border border-slate-200/90 bg-white p-5 sm:mt-10 sm:p-6 dark:border-slate-800/90 dark:bg-[#101520]"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-slate-50">
                Unified Request-to-Edge Execution Pipeline
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every stage shares one compiled contract—select a layer to inspect its live module workbench.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
              Single-runtime pipeline
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:mt-5 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                {
                  step: '01',
                  moduleId: 'signals' as ModuleId,
                  title: 'Signal Graph',
                  meta: 'O(1) tracking · batch()',
                },
                {
                  step: '02',
                  moduleId: 'router' as ModuleId,
                  title: 'Parametric Router',
                  meta: 'Guards · parallel loaders',
                },
                {
                  step: '03',
                  moduleId: 'ssr' as ModuleId,
                  title: 'SSR & WS Kernel',
                  meta: 'HTML stream · pub-sub',
                },
                {
                  step: '04',
                  moduleId: 'openapi' as ModuleId,
                  title: 'OpenAPI & Deploy',
                  meta: '3.1 spec · typed SDK',
                },
              ]
            ).map((stage, idx) => (
              <button
                key={stage.step}
                type="button"
                onClick={() => onOpenModule(stage.moduleId)}
                className="group relative flex min-h-[56px] items-center justify-between gap-3 rounded-lg border border-slate-200/90 bg-slate-50/70 px-4 py-3 text-left transition-colors duration-150 hover:border-blue-600/50 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-800/90 dark:bg-[#090c12]/70 dark:hover:border-blue-400/50 dark:hover:bg-slate-900/80 dark:focus-visible:outline-blue-400"
              >
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-medium text-slate-400 tabular-nums dark:text-slate-500">
                    Stage {stage.step}
                  </p>
                  <p className="mt-0.5 font-display text-sm font-semibold text-slate-950 transition-colors group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                    {stage.title}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {stage.meta}
                  </p>
                </div>
                <ArrowRight
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-blue-700 dark:group-hover:text-blue-400 ${
                    idx === 3 ? 'opacity-70' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </section>
      </section>

      {/* Claim-Adjacent Interactive Config & API Contract */}
      <section className="mt-14 grid grid-cols-1 items-center gap-6 rounded-xl border border-slate-200/90 bg-white p-5 sm:mt-20 sm:gap-8 sm:p-8 lg:grid-cols-12 dark:border-slate-800/90 dark:bg-[#101520]">
        <div className="lg:col-span-5">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
            Zero-config defaults, full-stack control
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Most stacks stitch together separate libraries for validation, state management, SSR, WebSockets, DI containers, and OpenAPI generation. Valdevra.js compiles them into one coherent runtime driven by{' '}
            <code className="font-mono text-xs text-slate-800 dark:text-slate-200">valdevra.config.ts</code>.
          </p>

          <dl className="mt-6 space-y-2.5 border-t border-slate-200/80 pt-5 text-xs dark:border-slate-800/80">
            <div className="flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Runtime dependencies</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">0 external</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Targets</dt>
              <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">Edge · Node.js · Static</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Validation &amp; SDK</dt>
              <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">OpenAPI 3.1 auto-emit</dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap gap-3 sm:mt-7">
            <button
              type="button"
              onClick={() => onNavigate('benchmarks')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[40px] sm:flex-initial dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-slate-200 dark:focus-visible:outline-blue-400"
            >Run Live Benchmarks</button>
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[40px] sm:flex-initial dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
            >Try in Studio</button>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0b0f17] text-slate-100">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/90 px-3 py-2">
              <div className="vwf-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" role="group" aria-label="Framework code examples">
                {CODE_EXAMPLES.map((example) => {
                  const selected = activeCodeTab === example.id;
                  return (
                    <button
                      key={example.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActiveCodeTab(example.id)}
                      className={`min-h-[40px] shrink-0 rounded-md px-2.5 py-1.5 font-mono text-xs transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 sm:min-h-0 ${
                        selected
                          ? 'bg-slate-800 text-slate-50'
                          : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                      }`}
                    >
                      {example.filename}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void handleCopyExample()}
                aria-label={`Copy ${activeExample.filename}`}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 sm:min-h-0"
              >
                {copiedExample ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="vwf-scrollbar overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200 sm:p-5 sm:text-[13px]">
              <code>{activeExample.code}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
