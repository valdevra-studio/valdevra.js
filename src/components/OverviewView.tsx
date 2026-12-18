import { useState } from 'react';
import { ArrowRight, Check, Copy, Terminal } from 'lucide-react';
import type { AppSection } from './TopBar';
import type { ModuleId } from './ModulesView';

interface OverviewViewProps {
  onNavigate: (section: AppSection) => void;
  onOpenModule: (moduleId: ModuleId) => void;
}

const CAPABILITIES: Array<{
  num: string;
  moduleId: ModuleId;
  targetSection?: AppSection;
  title: string;
  summary: string;
  detail: string;
  span: string;
}> = [
  {
    num: '01',
    moduleId: 'signals',
    title: 'Fine-Grained Reactive Signals',
    summary: 'Automatic O(1) dependency tracking without virtual DOM diffing.',
    detail: 'signal(), computed(), effect(), and batch() coalesce synchronous mutations into single-pass updates.',
    span: 'lg:col-span-2',
  },
  {
    num: '02',
    moduleId: 'router',
    title: 'Zero-Config Parametric Router',
    summary: 'Deterministic specificity matching with guards and loaders.',
    detail: 'Resolves static, dynamic :param, and *wildcard segments with built-in redirects and history stack.',
    span: 'lg:col-span-1',
  },
  {
    num: '03',
    moduleId: 'validator',
    title: 'TypeScript-First Schema Validator',
    summary: 'Built-in structural parsing with zero external dependencies.',
    detail: 'Fluent v.object(), v.string(), v.number(), and v.array() rules with structured field error paths.',
    span: 'lg:col-span-1',
  },
  {
    num: '04',
    moduleId: 'ssr',
    title: 'Full-Stack SSR & API Route Compiler',
    summary: 'Live server-rendered HTML with serialized hydration payloads.',
    detail: 'Compiles typed Express endpoints and SSR pages with automatic XSS escaping and loader timing.',
    span: 'lg:col-span-2',
  },
  {
    num: '05',
    moduleId: 'realtime',
    title: 'Real-Time WebSocket Pub-Sub',
    summary: 'Authoritative multi-room channels, presence, and auto-reconnect.',
    detail: 'Streams validated JSON events across connected clients over native WebSockets on port 3000.',
    span: 'lg:col-span-1',
  },
  {
    num: '06',
    moduleId: 'di',
    title: 'Dependency Injection Container',
    summary: 'Typed singleton, scoped, and transient service resolution.',
    detail: 'Detects circular graphs automatically and isolates per-request service lifetimes.',
    span: 'lg:col-span-1',
  },
  {
    num: '07',
    moduleId: 'openapi',
    title: 'OpenAPI 3.1 & Typed SDK Compiler',
    summary: 'Zero-config API documentation and TypeScript fetch client.',
    detail: 'Introspects validator schemas directly to emit OpenAPI 3.1 JSON and typed client classes.',
    span: 'lg:col-span-1',
  },
  {
    num: '08',
    moduleId: 'quality',
    title: 'Built-In Test Runner & Bundle Analyzer',
    summary: 'Live assertion suite and tree-shaking reachability report.',
    detail: 'Verifies framework invariants and measures raw, minified, and gzipped byte budgets.',
    span: 'lg:col-span-2',
  },
  {
    num: '09',
    moduleId: 'middleware',
    title: 'Composable Edge Middleware & Store',
    summary: 'Async onion dispatch, rate limits, auth guards, and SWR cache.',
    detail: 'Unifies CORS, Bearer authentication, request validation, and undo/redo state snapshots.',
    span: 'lg:col-span-1',
  },
  {
    num: '10',
    moduleId: 'edge-sessions',
    title: 'Edge Fetch, Signed Sessions & Cache',
    summary: 'Portable Web Request/Response adapter with HMAC cookies and ETag 304.',
    detail: 'Runs identically on Cloudflare Workers, Deno, and Node.js with Web Crypto session signing and CSRF protection.',
    span: 'lg:col-span-1',
  },
  {
    num: '11',
    moduleId: 'jobs-cron',
    title: 'Background Jobs, Cron & Event Bus',
    summary: 'Retry queue with backoff, dead letters, 5-field UTC cron & typed pub-sub.',
    detail: 'Executes prioritized async background tasks with automatic dead-letter tracking and scheduled sweeps.',
    span: 'lg:col-span-1',
  },
  {
    num: '12',
    moduleId: 'audit',
    title: 'Live Full-Stack Pro Audit Suite',
    summary: 'End-to-end runtime verification across Node.js, Edge Workers, and Browser.',
    detail: 'Executes 15 live universal core checks plus server telemetry, DI graph, and WebSocket diagnostics on demand.',
    span: 'lg:col-span-1',
  },
  {
    num: '13',
    moduleId: 'vwf-runtime',
    title: 'VWF Application Kernel & Lifecycle',
    summary: 'Topological module boot graph, plugin dependencies & lifecycle hooks.',
    detail: 'Coordinates idle-to-ready startup, cycle detection, plugin requirements, and graceful teardown.',
    span: 'lg:col-span-1',
  },
  {
    num: '14',
    moduleId: 'repository',
    title: 'Typed Repository, SQL & Migrations',
    summary: 'Parameterized PostgreSQL/SQLite compiler, unique guards & rollback.',
    detail: 'Validates records against schemas, compiles $1/? SQL safely, and executes ordered schema migrations.',
    span: 'lg:col-span-2',
  },
  {
    num: '15',
    moduleId: 'telemetry',
    title: 'W3C Traceparent, Metrics & Boundaries',
    summary: 'Distributed request spans, p50/p95/p99 histograms & 500 redaction.',
    detail: 'Tracks live API latency percentiles and ensures internal server errors are never leaked in production.',
    span: 'lg:col-span-1',
  },
  {
    num: '16',
    moduleId: 'auth-rbac',
    title: 'HS256 JWT, API Keys & RBAC Policies',
    summary: 'Web Crypto JWT signing, SHA-256 hashed keys & declarative rules.',
    detail: 'Enforces role and action policies with constant-time token verification and revoked-key rejection.',
    span: 'lg:col-span-1',
  },
  {
    num: '17',
    moduleId: 'streaming-ssr',
    title: 'Streaming SSR, Islands & Preload Hints',
    summary: 'Chunked ReadableStream HTML flushing and inline async island swaps.',
    detail: 'Delivers immediate document shells with RFC 8288 modulepreload headers and safe HTML escaping.',
    span: 'lg:col-span-1',
  },
  {
    num: '18',
    moduleId: 'codegen',
    title: 'CLI Resource & Schema Codegen',
    summary: 'Scaffolds schemas, repositories, endpoints, and Node tests.',
    detail: 'Generates ready-to-run TypeScript CRUD modules wired directly into the offline starter archive.',
    span: 'lg:col-span-1',
  },
  {
    num: '19',
    moduleId: 'vwf-runtime',
    targetSection: 'studio',
    title: 'AI Agents, Workflows & HITL Gates',
    summary: 'Zero-dep LLM agents, tool schemas, multi-agent pipelines, and approvals.',
    detail: 'Orchestrates OpenAI, Anthropic, Gemini, and Ollama models with human-in-the-loop pause/resume checkpoints.',
    span: 'lg:col-span-2',
  },
  {
    num: '20',
    moduleId: 'vwf-runtime',
    targetSection: 'studio',
    title: 'AI Memory, MCP/A2A & Evaluations',
    summary: 'Hybrid RAG memory, MCP JSON-RPC, Agent-to-Agent cards, and replay evals.',
    detail: 'Protects agent turns with PII/injection guardrails, W3C spans, offline trace replay, and trajectory scoring.',
    span: 'lg:col-span-1',
  },
  {
    num: '21',
    moduleId: 'tenancy-cloud',
    title: 'Multi-Tenancy & S3/GCS Cloud Artifacts',
    summary: 'Header/subdomain/path tenant isolation, quotas, and AWS SigV4 / GCS adapters.',
    detail: 'Scopes SQL queries, caches, and object keys per tenant while signing AWS S3, R2, and GCS requests via Web Crypto.',
    span: 'lg:col-span-2',
  },
  {
    num: '22',
    moduleId: 'codegen',
    targetSection: 'cli',
    title: 'Edge & Cloud Platform CLI Deployers',
    summary: 'Compiles Cloudflare Workers, Vercel Edge, Deno Deploy, Fly.io & Docker bundles.',
    detail: 'Emits ready-to-deploy wrangler.toml, vercel.json, deno.json, fly.toml, and non-root Alpine Dockerfiles.',
    span: 'lg:col-span-1',
  },
  {
    num: '23',
    moduleId: 'graphql-rsc',
    title: 'GraphQL API Engine & DataLoader',
    summary: 'Zero-dep GraphQL lexer/parser, SDL compiler, depth guards & N+1 batching.',
    detail: 'Executes GraphQL queries, mutations, fragments, and __schema introspection with Web Fetch portability.',
    span: 'lg:col-span-2',
  },
  {
    num: '24',
    moduleId: 'graphql-rsc',
    title: 'React Server Components (Flight Wire)',
    summary: 'Chunked text/x-component streaming, Suspense boundaries & Server Actions.',
    detail: 'Streams async Server Components and Client Module References via ReadableStream to <ValdevraRscOutlet />.',
    span: 'lg:col-span-1',
  },
  {
    num: '25',
    moduleId: 'native-view',
    title: 'Independent Component & Rendering Engine',
    summary: 'Zero-React signal DOM mounting, partial islands, Suspense & native SSR.',
    detail: 'Compiles defineComponent(), Show, For, ErrorBoundary, context, and O(1) DOM updates natively inside @valdevra/core.',
    span: 'lg:col-span-2',
  },
  {
    num: '26',
    moduleId: 'layouts-ssg',
    title: 'Nested Layouts, Route Groups & SSG/ISR',
    summary: 'File-based route compilation, optional params, mutations, prefetch & ISR.',
    detail: 'Supports (group) transparent layouts, :param? matching, parallel loaders, buildStaticSite(), and tag-based ISR cache revalidation.',
    span: 'lg:col-span-1',
  },
  {
    num: '27',
    moduleId: 'forms-compiler',
    title: 'Reactive Form Engine & Standalone Compiler',
    summary: 'Signal-backed forms, AbortController async validation, template compiler & chunk DCE.',
    detail: 'Combines createForm() field arrays, file rules, and ARIA bindings with native <vwf-template> lowering, server stripping, Source Maps v3, and chunk manifests.',
    span: 'lg:col-span-2',
  },
  {
    num: '28',
    moduleId: 'styles-i18n-seo',
    title: 'Scoped CSS, i18n, SEO & A11y Diagnostics',
    summary: 'Hashed style scoping, RTL localization, sitemaps & WCAG audits.',
    detail: 'Provides scopeCss(), CSS modules, content-hashed asset manifests, createI18n() Intl plurals, sitemap XML, JSON-LD, and HTML accessibility linting.',
    span: 'lg:col-span-1',
  },
  {
    num: '29',
    moduleId: 'security-cache',
    title: 'Security Engine, Tag Cache & Reactive Watch',
    summary: 'SSRF/path/CSP guards, PBKDF2, JWT rotation, bounded LRU tags & watch().',
    detail: 'Adds zero-dep SSRF URL checks, magic-byte MIME validation, PBKDF2 hashing, account lockout, tag LRU eviction, idempotent seed runner, reactive proxies & AsyncResource.',
    span: 'lg:col-span-2',
  },
];

export function OverviewView({ onNavigate, onOpenModule }: OverviewViewProps) {
  const [imageError, setImageError] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  const cliSnippet = 'npx @valdevra/cli create my-pro-app --target node';

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliSnippet);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      setCopiedCli(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      {/* Split Hero Section */}
      <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col justify-between lg:col-span-6">
          <div>
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Full-Stack TypeScript Framework Pro · Edge, Node.js &amp; WebSockets · Minimal Config
            </p>
            <h1 className="mt-4 max-w-2xl text-balance font-display text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl dark:text-slate-50">
              Build high-performance web applications with minimal configuration.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Valdevra.js Pro unifies reactive signals, parametric routing, SSR compilation, WebSocket pub-sub channels, dependency injection, OpenAPI generation, and built-in testing in one cohesive TypeScript runtime.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-blue-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <span>Open Pro Studio</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('cli')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors duration-150 hover:bg-slate-100 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <span>Scaffold Starter</span>
              </button>
            </div>
          </div>

          {/* Interactive CLI Quick-Copy Bar */}
          <div className="mt-10 flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex min-w-0 items-center gap-3">
              <Terminal className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <code className="truncate font-mono text-sm text-slate-800 dark:text-slate-200">
                {cliSnippet}
              </code>
            </div>
            <button
              type="button"
              onClick={handleCopyCli}
              aria-label={copiedCli ? 'CLI create command copied' : 'Copy CLI create command'}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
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
            <span className="sr-only" role="status" aria-live="polite">
              {copiedCli ? 'Copied CLI command to clipboard' : ''}
            </span>
          </div>
        </div>

        {/* Hero Visual Anchor (16:9 Architectural Asset with Fallback) */}
        <div className="lg:col-span-6">
          <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
            {!imageError ? (
              <img
                src="/src/assets/images/hero_valdevra_architecture_1796897184389.jpg"
                alt="Modular brushed aluminum and frosted glass blocks illustrating Valdevra.js zero-config architecture"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="h-full w-full object-cover lg:h-full"
              />
            ) : (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-8 text-center dark:from-slate-900 dark:to-slate-800">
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

      {/* Full-width 4-Column Architectural Summary Strip */}
      <section
        aria-label="Framework specifications"
        className="mt-12 grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Workspace Packages</p>
          <p className="mt-2 font-display text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-50">
            11 Packages
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            0 external runtime dependencies
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Live Infrastructure</p>
          <p className="mt-2 font-display text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-50">
            SSR + WS + AI
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Express, Pub-Sub, MCP &amp; A2A
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Config Overhead</p>
          <p className="mt-2 font-display text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-50">
            10 Lines
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Smart edge &amp; Node defaults
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">API &amp; Starter Output</p>
          <p className="mt-2 font-display text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-50">
            OpenAPI + ZIP
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Typed SDK &amp; AI starter kit
          </p>
        </div>
      </section>

      {/* Core Capabilities Asymmetric Bento Grid */}
      <section className="mt-20">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
              Complete Pro architecture out of the box
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              Inspect and execute any subsystem directly in the interactive workbench—every module runs live against our Node.js server and browser runtime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('modules')}
            className="rounded text-sm font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:text-blue-400 dark:focus-visible:outline-blue-400"
          >
            Browse all APIs
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {CAPABILITIES.map((cap) => (
            <button
              key={cap.num}
              type="button"
              onClick={() =>
                cap.targetSection ? onNavigate(cap.targetSection) : onOpenModule(cap.moduleId)
              }
              className={`group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 text-left transition-colors duration-150 hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500 ${cap.span}`}
            >
              <div>
                <p className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                  {cap.num}. {cap.moduleId}
                </p>
                <h3 className="mt-3 font-display text-xl font-semibold text-slate-900 group-hover:text-blue-700 dark:text-slate-50 dark:group-hover:text-blue-400">
                  {cap.title}
                </h3>
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                  {cap.summary}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {cap.detail}
                </p>
              </div>
              <div className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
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
      </section>

      {/* Claim-Adjacent Proof & Zero-Config Comparison */}
      <section className="mt-20 grid grid-cols-1 gap-8 rounded-xl border border-slate-200 bg-white p-8 lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="lg:col-span-5">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
            Zero-config defaults, full-stack control
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Most frameworks require separate packages for validation, state management, SSR, WebSockets, DI containers, and OpenAPI generation. Valdevra.js Pro compiles them into a single coherent runtime configured by <code className="font-mono text-xs">valdevra.config.ts</code>.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('benchmarks')}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 dark:focus-visible:outline-blue-400"
            >
              Run Live Benchmarks
            </button>
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
            >
              Try in Studio
            </button>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-400">
              <span className="font-mono">valdevra.config.ts</span>
              <span>Minimal Full-Stack Pro Config</span>
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200 sm:text-sm">
              <code>{`import { defineConfig } from '@valdevra/core';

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
});`}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
