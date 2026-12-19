export type ModuleId =
  | 'signals'
  | 'router'
  | 'validator'
  | 'store'
  | 'middleware'
  | 'ssr'
  | 'realtime'
  | 'di'
  | 'openapi'
  | 'quality'
  | 'config'
  | 'edge-sessions'
  | 'jobs-cron'
  | 'audit'
  | 'vwf-runtime'
  | 'repository'
  | 'telemetry'
  | 'auth-rbac'
  | 'streaming-ssr'
  | 'codegen'
  | 'tenancy-cloud'
  | 'graphql-rsc'
  | 'native-view'
  | 'layouts-ssg'
  | 'forms-compiler'
  | 'styles-i18n-seo'
  | 'security-cache';

export interface ModuleCatalogEntry {
  id: ModuleId;
  name: string;
  summary: string;
}

export const MODULE_CATALOG: ModuleCatalogEntry[] = [
  { id: 'signals', name: '01. Signals', summary: 'Fine-grained reactivity & batching' },
  { id: 'router', name: '02. Router', summary: 'Parametric matching, guards & loaders' },
  { id: 'validator', name: '03. Validator', summary: 'Zero-dependency TypeScript schemas' },
  { id: 'store', name: '04. Store & SWR', summary: 'Time-travel persistence & query cache' },
  { id: 'middleware', name: '05. Middleware', summary: 'Composable async edge request pipeline' },
  { id: 'ssr', name: '06. SSR & API', summary: 'Live server-rendered HTML & API endpoints' },
  { id: 'realtime', name: '07. WebSocket Pub-Sub', summary: 'Authoritative rooms, presence & events' },
  { id: 'di', name: '08. DI Container', summary: 'Singleton, scoped & transient services' },
  { id: 'openapi', name: '09. OpenAPI & SDK', summary: 'Auto-compiled OpenAPI 3.1 & TS client' },
  { id: 'quality', name: '10. Tests & Bundle', summary: 'Built-in test runner & tree-shake analyzer' },
  { id: 'config', name: '11. Config', summary: 'Zero-config defaults & overrides' },
  { id: 'edge-sessions', name: '12. Edge, Sessions & Cache', summary: 'Fetch handler, HMAC cookies & ETag 304' },
  { id: 'jobs-cron', name: '13. Jobs, Cron & Events', summary: 'Retry queue, dead letters, cron & EventBus' },
  { id: 'audit', name: '14. Pro Audit Suite', summary: 'Live Node, Edge & Browser verification' },
  { id: 'vwf-runtime', name: '15. VWF App Runtime', summary: 'Kernel lifecycle, module graph & plugins' },
  { id: 'repository', name: '16. Repository & Migrations', summary: 'Typed CRUD, SQL compiler & transactions' },
  { id: 'telemetry', name: '17. Tracing & Telemetry', summary: 'W3C traceparent, histograms & boundaries' },
  { id: 'auth-rbac', name: '18. JWT, API Keys & RBAC', summary: 'HS256 JWT, hashed keys & policy guards' },
  { id: 'streaming-ssr', name: '19. Streaming SSR & Islands', summary: 'ReadableStream HTML, islands & preloads' },
  { id: 'codegen', name: '20. CLI Resource Codegen', summary: 'Generate schemas, repos, routes & tests' },
  { id: 'tenancy-cloud', name: '21. Multi-Tenancy, S3/GCS & Deploy', summary: 'Tenant isolation, cloud storage & edge manifests' },
  { id: 'graphql-rsc', name: '22. GraphQL & RSC Flight', summary: 'Schema/DataLoader queries & RSC Flight wire' },
  { id: 'native-view', name: '23. Native View Engine', summary: 'Independent signals DOM, islands & SSR engine' },
  { id: 'layouts-ssg', name: '24. Layouts, Routing & SSG/ISR', summary: 'Route groups, actions, prefetch & ISR cache' },
  { id: 'forms-compiler', name: '25. Forms & Compiler', summary: 'Reactive forms engine, template compiler & chunks' },
  { id: 'styles-i18n-seo', name: '26. CSS, i18n, SEO & A11y', summary: 'Scoped CSS, assets, RTL locales, sitemaps & WCAG' },
  { id: 'security-cache', name: '27. Security, Cache & Async Signals', summary: 'SSRF/path/CSP guards, PBKDF2, LRU tags & watch()' },
];
