import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { SelectSheet } from './SelectSheet';
import {
  batch,
  bearerAuth,
  computed,
  cookieCsrfGuard,
  cors,
  createChannelClient,
  createContainer,
  createEventBus,
  createFetchHandler,
  createJobQueue,
  createPipeline,
  createQueryClient,
  createRouter,
  createScheduler,
  createSessionManager,
  createStore,
  createToken,
  defineConfig,
  defineEndpoint,
  definePage,
  defineRoute,
  escapeHtml,
  getValdevraDefaultBundleReport,
  rateLimit,
  responseCache,
  runBuiltInFrameworkTests,
  runUniversalCoreAudit,
  signal,
  v,
  validateBody,
  type AuditCheckResult,
  type AuditReport,
  type BundleReport,
  type ChannelEventRecord,
  type ChannelMember,
  type ConnectionStatus,
  type JobRecord,
  type PipelineResult,
  type RouterState,
  type ScheduledTaskInfo,
  type ServiceGraphNode,
  type SsrRenderOutput,
  type TestRunReport,
} from '../valdevra';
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
} from './ProWorkbenches';

import { MODULE_CATALOG, type ModuleId } from './moduleCatalog';

export type { ModuleId };

interface ModulesViewProps {
  initialModule?: ModuleId;
}

const MODULES = MODULE_CATALOG;

const DemoUserSchema = v
  .object({
    name: v.string().trim().min(2),
    email: v.string().email(),
    age: v.number().int().min(18).max(120),
    role: v.enum(['admin', 'developer', 'viewer']).default('developer'),
    tags: v.array(v.string().min(1)).min(1),
  })
  .strict();

const DEFAULT_VALID_JSON = JSON.stringify(
  {
    name: '  Elena Vance  ',
    email: 'elena@valdevra.dev',
    age: 29,
    role: 'developer',
    tags: ['edge', 'signals'],
  },
  null,
  2
);

export function ModulesView({ initialModule = 'signals' }: ModulesViewProps) {
  const [activeModule, setActiveModule] = useState<ModuleId>(initialModule);
  const [moduleQuery, setModuleQuery] = useState('');
  const moduleButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setActiveModule(initialModule);
  }, [initialModule]);

  const normalizedModuleQuery = moduleQuery.trim().toLowerCase();
  const visibleModules = normalizedModuleQuery
    ? MODULES.filter(
        (m) =>
          m.name.toLowerCase().includes(normalizedModuleQuery) ||
          m.summary.toLowerCase().includes(normalizedModuleQuery) ||
          m.id.toLowerCase().includes(normalizedModuleQuery)
      )
    : MODULES;

  const activeModuleMeta = MODULES.find((m) => m.id === activeModule) ?? MODULES[0];
  const activeModuleIndex = MODULES.findIndex((m) => m.id === activeModuleMeta.id);
  moduleButtonRefs.current.length = visibleModules.length;

  const handleModuleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (visibleModules.length === 0) return;
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        nextIndex = (index + 1) % visibleModules.length;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        nextIndex = (index - 1 + visibleModules.length) % visibleModules.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = visibleModules.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    moduleButtonRefs.current[nextIndex]?.focus();
    setActiveModule(visibleModules[nextIndex].id);
  };

  // 1. Signals State
  const [sigA] = useState(() => signal(12, { name: 'module.units' }));
  const [sigB] = useState(() => signal(4, { name: 'module.workers' }));
  const [capacitySig] = useState(() =>
    computed(() => sigA.get() * sigB.get(), { name: 'module.capacity' })
  );
  const [units, setUnits] = useState(() => sigA.peek());
  const [workers, setWorkers] = useState(() => sigB.peek());
  const [capacity, setCapacity] = useState(() => capacitySig.peek());
  const [batchesCount, setBatchesCount] = useState(0);

  useEffect(() => {
    const u1 = sigA.subscribe(setUnits);
    const u2 = sigB.subscribe(setWorkers);
    const u3 = capacitySig.subscribe(setCapacity);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [sigA, sigB, capacitySig]);

  // 2. Router Sandbox State
  const [isAuthed, setIsAuthed] = useState(false);
  const authRef = useRef(false);
  authRef.current = isAuthed;

  const [demoRouter] = useState(() =>
    createRouter([
      defineRoute({
        path: '/',
        meta: { title: 'Index' },
        loader: () => ({ message: 'Welcome to Valdevra.js Pro Router' }),
      }),
      defineRoute({
        path: '/users/:id',
        meta: { title: 'User Profile' },
        loader: ({ params, query }) => ({ userId: params.id, tab: query.tab ?? 'overview' }),
      }),
      defineRoute({
        path: '/admin',
        meta: { title: 'Admin Console' },
        guard: () =>
          authRef.current
            ? { allow: true }
            : { allow: false, redirect: '/login', reason: 'Admin session required' },
        loader: () => ({ clearance: 'pro-admin', cluster: 'eu-west-2' }),
      }),
      defineRoute({
        path: '/login',
        meta: { title: 'Sign In' },
        loader: () => ({ prompt: 'Enable Authenticated Session above to enter /admin' }),
      }),
      defineRoute({
        path: '/docs/*slug',
        meta: { title: 'Documentation' },
        loader: ({ params }) => ({ docPath: params.slug }),
      }),
    ])
  );
  const [routeInput, setRouteInput] = useState('/users/dev_42?tab=metrics');
  const [routerState, setRouterState] = useState<RouterState | null>(null);

  const navigateTo = useCallback(async (path: string) => {
    setRouteInput(path);
    const next = await demoRouter.navigate(path);
    setRouterState(next);
  }, [demoRouter]);

  useEffect(() => {
    let active = true;
    void demoRouter.navigate('/users/dev_42?tab=metrics').then((next) => {
      if (active) setRouterState(next);
    });
    return () => {
      active = false;
    };
  }, [demoRouter]);

  // 3. Validator Sandbox State
  const [validatorInput, setValidatorInput] = useState(DEFAULT_VALID_JSON);
  const [validationOutput, setValidationOutput] = useState<{
    status: 'valid' | 'invalid' | 'syntax_error';
    payload: unknown;
  }>(() => ({
    status: 'valid',
    payload: DemoUserSchema.safeParse(JSON.parse(DEFAULT_VALID_JSON)),
  }));

  const runValidation = (raw: string) => {
    setValidatorInput(raw);
    try {
      const parsedJson = JSON.parse(raw);
      const res = DemoUserSchema.safeParse(parsedJson);
      setValidationOutput({
        status: res.success ? 'valid' : 'invalid',
        payload: res,
      });
    } catch (err) {
      setValidationOutput({
        status: 'syntax_error',
        payload: err instanceof Error ? err.message : 'Invalid JSON',
      });
    }
  };

  // 4. Store & SWR Query Client State
  const [demoStore] = useState(() =>
    createStore({
      name: 'modules-workspace-store',
      persistKey: 'valdevra_module_demo_store',
      initialState: { count: 1, label: 'edge-worker' },
      actions: {
        increment: (s) => ({ count: s.count + 1 }),
        rename: (s, label: string) => ({ label }),
      },
    })
  );
  const [storeSnap, setStoreSnap] = useState(() => demoStore.peek());
  const [queryClient] = useState(() => createQueryClient());
  const [queryResult, setQueryResult] = useState<{
    source: string;
    data: unknown;
    stats: ReturnType<typeof queryClient.getStats>;
  } | null>(null);
  const [originCalls, setOriginCalls] = useState(0);

  useEffect(() => demoStore.subscribe(setStoreSnap), [demoStore]);

  const handleFetchQuery = async (force = false) => {
    const res = await queryClient.fetchQuery(
      'edge:cluster',
      async () => {
        setOriginCalls((n) => n + 1);
        return { cluster: 'eu-west-2', nodes: 12, fetchedAt: new Date().toLocaleTimeString() };
      },
      { staleTimeMs: 15_000, force }
    );
    setQueryResult({
      source: res.source,
      data: res.data,
      stats: queryClient.getStats(),
    });
  };

  // 5. Middleware Sandbox State
  const DeployPayloadSchema = v.object({
    service: v.string().min(2),
    replicas: v.number().int().min(1).max(20),
  });
  const [pipeline] = useState(() =>
    createPipeline()
      .use(cors({ origin: 'https://valdevra.dev' }))
      .use(rateLimit({ windowMs: 10_000, max: 5 }))
      .use(
        bearerAuth({
          verify: (tok) => (tok === 'pro_secret_token' ? { sub: 'dev_01', plan: 'pro' } : null),
        })
      )
      .use(validateBody(DeployPayloadSchema))
  );
  const [mwToken, setMwToken] = useState('pro_secret_token');
  const [mwBody, setMwBody] = useState('{"service": "edge-api", "replicas": 4}');
  const [mwResult, setMwResult] = useState<PipelineResult | null>(null);

  const runMiddlewareRequest = async () => {
    let parsedBody: unknown = {};
    try {
      parsedBody = JSON.parse(mwBody);
    } catch {
      parsedBody = mwBody;
    }
    const res = await pipeline.handle(
      {
        method: 'POST',
        path: '/api/deploy',
        headers: mwToken ? { Authorization: `Bearer ${mwToken}` } : {},
        body: parsedBody,
      },
      (ctx) => {
        ctx.res.status = 201;
        ctx.res.body = {
          accepted: ctx.state.validatedBody,
          actor: ctx.state.user,
        };
      }
    );
    setMwResult(res);
  };

  // 6. Full-Stack SSR & Live API State
  const [ssrPath, setSsrPath] = useState('/');
  const [ssrParamId, setSsrParamId] = useState('prj_core_01');
  const [ssrOutput, setSsrOutput] = useState<SsrRenderOutput | null>(null);
  const [ssrLoading, setSsrLoading] = useState(false);
  const [ssrError, setSsrError] = useState<string | null>(null);
  const [serverProjects, setServerProjects] = useState<
    Array<{ id: string; name: string; target: string; region: string }>
  >([]);
  const [newProjName, setNewProjName] = useState('');
  const [newProjTarget, setNewProjTarget] = useState<'edge' | 'node' | 'static'>('edge');
  const [projStatus, setProjStatus] = useState<string | null>(null);

  const fetchSsrRender = useCallback(async (targetPath: string, param: string) => {
    setSsrLoading(true);
    setSsrError(null);
    try {
      const res = await fetch('/api/valdevra/ssr', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: targetPath, paramId: param }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setSsrError(errBody.error ?? `SSR request failed (${res.status})`);
        return;
      }
      const json = (await res.json()) as SsrRenderOutput;
      setSsrOutput(json);
    } catch (err) {
      setSsrError(err instanceof Error ? err.message : 'SSR request failed');
    } finally {
      setSsrLoading(false);
    }
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch('/api/valdevra/projects');
      if (!res.ok) {
        setProjStatus(`Unable to load server projects (${res.status}).`);
        return;
      }
      const data = (await res.json()) as {
        projects: Array<{ id: string; name: string; target: string; region: string }>;
      };
      setServerProjects(data.projects);
    } catch {
      setProjStatus('Unable to reach server projects endpoint.');
    }
  }, []);

  const handleCreateServerProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) {
      setProjStatus('Project name is required.');
      return;
    }
    setProjStatus(null);
    try {
      const res = await fetch('/api/valdevra/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: newProjName.trim(), target: newProjTarget, region: 'eu-west' }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setProjStatus(err.error ?? 'Failed to register project');
        return;
      }
      setNewProjName('');
      setProjStatus('Registered on live server');
      await fetchProjects();
    } catch (err) {
      setProjStatus(err instanceof Error ? err.message : 'Network error');
    }
  };

  const ssrParamRef = useRef(ssrParamId);
  ssrParamRef.current = ssrParamId;

  useEffect(() => {
    if (activeModule === 'ssr') {
      void fetchSsrRender('/', ssrParamRef.current);
      void fetchProjects();
    }
  }, [activeModule, fetchSsrRender, fetchProjects]);

  // 7. Real-Time WebSocket Pub-Sub State
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>('disconnected');
  const [wsRoom, setWsRoom] = useState('deployments');
  const [wsDisplayName] = useState('developer-1');
  const wsRoomRef = useRef(wsRoom);
  wsRoomRef.current = wsRoom;
  const wsDisplayNameRef = useRef(wsDisplayName);
  wsDisplayNameRef.current = wsDisplayName;
  const [wsMembers, setWsMembers] = useState<ChannelMember[]>([]);
  const [wsEvents, setWsEvents] = useState<ChannelEventRecord[]>([]);
  const [wsEventName, setWsEventName] = useState('build:completed');
  const [wsEventPayload, setWsEventPayload] = useState('{"service": "edge-api", "durationMs": 42}');
  const [wsError, setWsError] = useState<string | null>(null);
  const wsClientRef = useRef<ReturnType<typeof createChannelClient> | null>(null);

  useEffect(() => {
    if (activeModule !== 'realtime') {
      wsClientRef.current?.disconnect();
      wsClientRef.current = null;
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/channels`;
    const clientId = `cli_${Math.random().toString(36).slice(2, 8)}`;

    const client = createChannelClient({
      url: wsUrl,
      room: wsRoomRef.current,
      clientId,
      displayName: wsDisplayNameRef.current,
      onStatusChange: setWsStatus,
      onState: ({ members, events }) => {
        setWsMembers(members);
        setWsEvents(events);
      },
      onEvent: (rec) => {
        setWsEvents((prev) => [...prev.slice(-29), rec]);
      },
      onPresence: setWsMembers,
      onError: setWsError,
    });

    wsClientRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      wsClientRef.current = null;
    };
  }, [activeModule]);

  const handleWsPublish = (e: React.FormEvent) => {
    e.preventDefault();
    setWsError(null);
    if (!wsEventName.trim()) {
      setWsError('Event name is required.');
      return;
    }
    let parsed: unknown = wsEventPayload;
    try {
      parsed = JSON.parse(wsEventPayload);
    } catch {
      // Allow plain string payloads too
    }
    wsClientRef.current?.publish(wsEventName.trim(), parsed);
  };

  // 8. DI Container Sandbox State
  const [diReport, setDiReport] = useState<{
    graph: ServiceGraphNode[];
    logs: string[];
    cycleError: string | null;
    captiveError: string | null;
  } | null>(null);

  const runDiSimulation = useCallback(async (mode: 'normal' | 'cycle' | 'captive' = 'normal') => {
    const ConfigToken = createToken<{ env: string; region: string }>('Config');
    const MetricsToken = createToken<{ record: (m: string) => string }>('Metrics');
    const WorkerToken = createToken<{ id: string; run: () => string }>('RequestWorker');
    const PluginHookToken = createToken<string>('PluginHook');
    let transientDisposed = false;
    const TempHandleToken = createToken<{ id: string; dispose: () => void }>('TempHandle');

    const c = createContainer()
      .registerValue(ConfigToken, { env: 'production', region: 'eu-west-2' }, { tags: ['config', 'core'] })
      .register(
        MetricsToken,
        (cfg: { region: string }) => ({
          record: (m: string) => `[${cfg.region}] metric=${m}`,
        }),
        { lifetime: 'singleton', dependencies: [ConfigToken], tags: ['telemetry'] }
      )
      .register(
        WorkerToken,
        (metrics: { record: (m: string) => string }) => {
          const id = Math.random().toString(36).slice(2, 6);
          return { id, run: () => metrics.record(`worker_${id}`) };
        },
        { lifetime: 'scoped', dependencies: [MetricsToken], tags: ['request'] }
      )
      .register(
        TempHandleToken,
        () => ({
          id: 'tmp_conn',
          dispose: () => {
            transientDisposed = true;
          },
        }),
        { lifetime: 'transient', tags: ['ephemeral'] }
      )
      .register(PluginHookToken, () => 'audit-hook', { multi: true, tags: ['plugin'] })
      .register(PluginHookToken, () => 'metrics-hook', { multi: true, tags: ['plugin'] });

    const scopeA = c.createScope();
    const scopeB = c.createScope();
    const wA1 = scopeA.resolve(WorkerToken);
    const wA2 = scopeA.resolve(WorkerToken);
    const wB1 = scopeB.resolve(WorkerToken);
    scopeA.resolve(TempHandleToken);
    await scopeA.dispose();
    await scopeB.dispose();

    const child = c.createChildContainer().registerValue(ConfigToken, { env: 'canary', region: 'us-east-1' });
    const hooks = child.resolveAll(PluginHookToken);
    const coreTags = c.findByTag('telemetry').map((n) => n.name);

    const logs = [
      `Scope A call 1: ${wA1.run()} (same instance in Scope A: ${wA1 === wA2})`,
      `Scope B call 1: ${wB1.run()} (isolated from Scope A: ${wA1 !== wB1})`,
      `Child Container override Config.region=${child.resolve(ConfigToken).region} (parent stays=${c.resolve(ConfigToken).region})`,
      `Multi-binding PluginHook=[${hooks.join(', ')}] · Tag[telemetry]=[${coreTags.join(', ')}] · TransientDisposed=${String(transientDisposed)}`,
    ];

    let cycleError: string | null = null;
    if (mode === 'cycle') {
      const Alpha = createToken('Alpha');
      const Beta = createToken('Beta');
      c.register(Alpha, () => ({}), { dependencies: [Beta] });
      c.register(Beta, () => ({}), { dependencies: [Alpha] });
      try {
        c.resolve(Alpha);
      } catch (err) {
        cycleError = err instanceof Error ? err.message : String(err);
      }
    }

    let captiveError: string | null = null;
    if (mode === 'captive') {
      const LeakingSingleton = createToken('LeakingSingleton');
      c.register(LeakingSingleton, () => ({}), { lifetime: 'singleton', dependencies: [WorkerToken] });
      try {
        c.validateGraph({ checkCaptiveDependencies: true });
      } catch (err) {
        captiveError = err instanceof Error ? err.message : String(err);
      }
    }

    setDiReport({ graph: c.inspectGraph(), logs, cycleError, captiveError });
  }, []);

  useEffect(() => {
    if (activeModule === 'di' && !diReport) {
      void runDiSimulation('normal');
    }
  }, [activeModule, diReport, runDiSimulation]);

  // 9. OpenAPI 3.1 & SDK Generator State
  const [openApiTab, setOpenApiTab] = useState<'spec' | 'sdk'>('spec');
  const [openApiJson, setOpenApiJson] = useState<string>('');
  const [sdkCode, setSdkCode] = useState<string>('');
  const [openApiLoading, setOpenApiLoading] = useState(false);

  const loadOpenApiArtifacts = useCallback(async () => {
    setOpenApiLoading(true);
    try {
      const [specRes, sdkRes] = await Promise.all([
        fetch('/api/valdevra/openapi.json'),
        fetch('/api/valdevra/sdk.ts'),
      ]);
      if (specRes.ok) {
        setOpenApiJson(JSON.stringify(await specRes.json(), null, 2));
      } else {
        setOpenApiJson(JSON.stringify({ error: `HTTP ${specRes.status} loading OpenAPI spec` }, null, 2));
      }
      if (sdkRes.ok) {
        setSdkCode(await sdkRes.text());
      } else {
        setSdkCode(`// HTTP ${sdkRes.status} loading generated TypeScript SDK`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      setOpenApiJson(JSON.stringify({ error: `Unable to load OpenAPI spec: ${msg}` }, null, 2));
      setSdkCode(`// Unable to load generated TypeScript SDK: ${msg}`);
    } finally {
      setOpenApiLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeModule === 'openapi' && !openApiJson && !openApiLoading) {
      void loadOpenApiArtifacts();
    }
  }, [activeModule, openApiJson, openApiLoading, loadOpenApiArtifacts]);

  // 10. Built-in Test Runner & Bundle Analyzer State
  const [testReport, setTestReport] = useState<TestRunReport | null>(null);
  const [bundleIncludeRealtime, setBundleIncludeRealtime] = useState(true);
  const [bundleIncludeOpenApi, setBundleIncludeOpenApi] = useState(true);
  const [bundleIncludeUnused, setBundleIncludeUnused] = useState(true);

  const bundleReport: BundleReport = getValdevraDefaultBundleReport({
    includeRealtime: bundleIncludeRealtime,
    includeOpenApi: bundleIncludeOpenApi,
    includeUnusedLegacy: bundleIncludeUnused,
  });

  const handleRunTests = useCallback(async () => {
    const rep = await runBuiltInFrameworkTests();
    setTestReport(rep);
  }, []);

  useEffect(() => {
    if (activeModule === 'quality' && !testReport) {
      void handleRunTests();
    }
  }, [activeModule, testReport, handleRunTests]);

  // 11. Config Explorer State
  const [cfgTarget, setCfgTarget] = useState<'edge' | 'node' | 'static'>('edge');
  const [cfgPort, setCfgPort] = useState(3000);
  const resolvedConfig = defineConfig({
    appName: 'valdevra-pro-service',
    target: cfgTarget,
    port: Math.min(65535, Math.max(1, Math.trunc(Number(cfgPort) || 3000))),
  });

  // 12. Edge Fetch, HMAC Sessions & ETag Response Cache State
  const [edgeHandler] = useState(() => {
    let originHits = 0;
    const edgePage = definePage({
      path: '/edge/:slug',
      title: 'Edge Worker SSR',
      loader: ({ params }) => ({ slug: params.slug, runtime: 'edge-fetch' }),
      renderBody: (d) => `<main><h1>Edge: ${escapeHtml(d.slug)}</h1><p>Rendered via Web Fetch API</p></main>`,
    });
    const edgePing = defineEndpoint({
      id: 'edgeMetrics',
      method: 'GET',
      path: '/api/edge/metrics',
      summary: 'Edge cached telemetry endpoint',
      responseSchema: v.object({ originHits: v.number(), region: v.string(), ts: v.string() }),
      handler: () => {
        originHits += 1;
        return { originHits, region: 'eu-west-2', ts: new Date().toISOString() };
      },
    });
    return createFetchHandler({
      pages: [edgePage],
      endpoints: [edgePing],
      middlewares: [cors(), cookieCsrfGuard(), responseCache({ ttlMs: 15_000 })],
    });
  });
  const [edgePath, setEdgePath] = useState('/api/edge/metrics');
  const [edgeLastEtag, setEdgeLastEtag] = useState<string>('');
  const [edgeUseIfNoneMatch, setEdgeUseIfNoneMatch] = useState(false);
  const [edgeResponseOut, setEdgeResponseOut] = useState<{
    status: number;
    cacheHeader: string;
    etag: string;
    bodyPreview: string;
  } | null>(null);

  const [sessionMgr] = useState(() =>
    createSessionManager<{ sub: string; role: string }>({
      cookieName: 'valdevra_pro_sid',
      ttlSec: 900,
      crossOriginPreview: true,
    })
  );
  const [sessionSub, setSessionSub] = useState('dev_elena');
  const [signedCookieHeader, setSignedCookieHeader] = useState('');
  const [sessionVerifyOut, setSessionVerifyOut] = useState<string | null>(null);

  const dispatchEdgeFetch = async (targetPath = edgePath) => {
    const headers: Record<string, string> = {};
    if (edgeUseIfNoneMatch && edgeLastEtag) {
      headers['if-none-match'] = edgeLastEtag;
    }
    const res = await edgeHandler(new Request(`https://edge.valdevra.dev${targetPath}`, { headers }));
    const etag = res.headers.get('etag') ?? '';
    if (etag) setEdgeLastEtag(etag);
    const cacheHeader = res.headers.get('x-valdevra-cache') ?? 'NONE';
    const text = res.status === 304 ? '(304 Not Modified — Empty Body)' : await res.text();
    setEdgeResponseOut({ status: res.status, cacheHeader, etag, bodyPreview: text });
  };

  const handleIssueSessionCookie = async () => {
    const sub = sessionSub.trim() || 'dev_anonymous';
    const setCookie = await sessionMgr.issueSetCookieHeader({ sub, role: 'pro-admin' });
    setSignedCookieHeader(setCookie);
    const verified = await sessionMgr.readFromCookieHeader(setCookie.split(';')[0]);
    setSessionVerifyOut(
      verified
        ? `Valid HMAC session for sub="${verified.claims.sub}" (exp ${new Date(verified.exp * 1000).toLocaleTimeString()})`
        : 'Verification failed'
    );
  };

  const handleVerifySessionCookie = async (tamper: boolean) => {
    if (!signedCookieHeader) return;
    const rawPair = signedCookieHeader.split(';')[0];
    const targetCookie = tamper ? `${rawPair}x` : rawPair;
    const verified = await sessionMgr.readFromCookieHeader(targetCookie);
    setSessionVerifyOut(
      verified
        ? `Verified cleanly: ${JSON.stringify(verified.claims)}`
        : 'Rejected: HMAC signature mismatch or tampered payload'
    );
  };

  // 13. Background Job Queue, Cron Scheduler & Typed EventBus State
  const [jobEventBus] = useState(() =>
    createEventBus<{ 'job:completed': { topic: string; id: string; attempts: number } }>()
  );
  const [busLog, setBusLog] = useState<string[]>([]);
  const flakyAttemptsRef = useRef<Record<string, number>>({});
  const [jobQueue] = useState(() => {
    const q = createJobQueue({ concurrency: 2, defaultMaxRetries: 2, baseBackoffMs: 10 });
    q.register<{ recipient: string }>('email:send', async (p, job) => {
      await jobEventBus.emit('job:completed', { topic: job.topic, id: job.id, attempts: job.attempts });
      return { deliveredTo: p.recipient };
    });
    q.register<{ target: string }>('webhook:flaky', async (p, job) => {
      const count = (flakyAttemptsRef.current[job.id] ?? 0) + 1;
      flakyAttemptsRef.current[job.id] = count;
      if (count === 1) throw new Error('Simulated 503 upstream timeout (auto-retrying)');
      await jobEventBus.emit('job:completed', { topic: job.topic, id: job.id, attempts: job.attempts });
      return { delivered: p.target, recoveredOnAttempt: count };
    });
    q.register('sync:broken', () => {
      throw new Error('Permanent schema mismatch (routed to DLQ)');
    });
    return q;
  });
  const [selectedJobTopic, setSelectedJobTopic] = useState<'email:send' | 'webhook:flaky' | 'sync:broken'>('webhook:flaky');
  const [jobsSnapshot, setJobsSnapshot] = useState<JobRecord[]>([]);
  const [deadLettersSnapshot, setDeadLettersSnapshot] = useState<JobRecord[]>([]);

  const [cronScheduler] = useState(() => {
    const s = createScheduler();
    s.schedule('edge-cache-prune', '*/5 * * * *', () => {});
    s.schedule('daily-billing-rollup', '0 0 * * *', () => {});
    return s;
  });
  const [cronSimTime, setCronSimTime] = useState('2026-06-15T12:15:00Z');
  const [cronTasks, setCronTasks] = useState<ScheduledTaskInfo[]>(() => cronScheduler.listTasks());
  const [cronLastTriggered, setCronLastTriggered] = useState<string>('Not ticked yet');

  useEffect(() => {
    const unsub = jobEventBus.onAny((trace) => {
      setBusLog((prev) => [
        `${new Date(trace.timestamp).toLocaleTimeString()} · ${String(trace.event)} -> ${JSON.stringify(trace.payload)}`,
        ...prev.slice(0, 7),
      ]);
    });
    return () => {
      unsub();
    };
  }, [jobEventBus]);

  const refreshJobState = () => {
    setJobsSnapshot([...jobQueue.listJobs()].reverse());
    setDeadLettersSnapshot(jobQueue.getDeadLetters());
  };

  const handleEnqueueAndDrain = async () => {
    const payload =
      selectedJobTopic === 'email:send'
        ? { recipient: 'ops@valdevra.dev' }
        : selectedJobTopic === 'webhook:flaky'
        ? { target: 'https://hooks.valdevra.dev/deploy' }
        : { partition: 'eu-west' };
    jobQueue.enqueue(selectedJobTopic, payload);
    await jobQueue.drain();
    refreshJobState();
  };

  const handleStepCron = async () => {
    const dt = new Date(cronSimTime);
    if (Number.isNaN(dt.getTime())) {
      setCronLastTriggered('Invalid ISO UTC timestamp');
      return;
    }
    const triggered = await cronScheduler.tick(dt);
    setCronTasks(cronScheduler.listTasks());
    setCronLastTriggered(
      triggered.length > 0 ? `Triggered: ${triggered.join(', ')}` : 'No tasks matched this UTC minute'
    );
  };

  // 14. Full-Stack Pro Audit Suite State
  const [auditRunning, setAuditRunning] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditState, setAuditState] = useState<{
    browser: AuditReport;
    server: AuditReport & {
      nodeVersion: string;
      serverRuntime: {
        diServices: number;
        eventBusEmissions: number;
        wsClients: number;
      };
    };
    wsProbe: AuditCheckResult;
  } | null>(null);

  const probeLiveWebSocket = useCallback((): Promise<AuditCheckResult> => {
    const start = performance.now();
    return new Promise((resolve) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/channels`;
      let settled = false;
      const clientId = `audit_${Math.random().toString(36).slice(2, 8)}`;

      const finish = (status: 'passed' | 'failed', detail: string) => {
        if (settled) return;
        settled = true;
        resolve({
          id: 'ws-live-handshake',
          category: 'edge',
          target: 'node',
          name: 'Live WebSocket /ws/channels Handshake & Broadcast',
          status,
          durationMs: Number((performance.now() - start).toFixed(2)),
          detail,
        });
      };

      const timeoutId = setTimeout(() => {
        client.disconnect();
        finish('failed', 'Timed out waiting for WebSocket event acknowledgement');
      }, 3000);

      const client = createChannelClient({
        url: wsUrl,
        room: 'pro-audit',
        clientId,
        displayName: 'audit-probe',
        onState: () => {
          client.publish('audit:ping', { ok: true, at: Date.now() });
        },
        onEvent: (rec) => {
          if (rec.senderId === clientId && rec.event === 'audit:ping') {
            clearTimeout(timeoutId);
            client.disconnect();
            finish('passed', `Joined #pro-audit and verified broadcast ack (${rec.id})`);
          }
        },
        onError: (errMsg) => {
          clearTimeout(timeoutId);
          client.disconnect();
          finish('failed', errMsg);
        },
      });
      client.connect();
    });
  }, []);

  const runFullStackAudit = useCallback(async () => {
    setAuditRunning(true);
    setAuditError(null);
    try {
      const [browserReport, serverRes, wsProbe] = await Promise.all([
        runUniversalCoreAudit('browser'),
        fetch('/api/valdevra/audit'),
        probeLiveWebSocket(),
      ]);
      if (!serverRes.ok) {
        throw new Error(`Server audit returned HTTP ${serverRes.status}`);
      }
      const serverJson = (await serverRes.json()) as AuditReport & {
        nodeVersion: string;
        serverRuntime: { diServices: number; eventBusEmissions: number; wsClients: number };
      };
      setAuditState({
        browser: browserReport,
        server: serverJson,
        wsProbe,
      });
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Full-stack audit failed');
    } finally {
      setAuditRunning(false);
    }
  }, [probeLiveWebSocket]);

  useEffect(() => {
    if (activeModule === 'audit' && !auditState && !auditRunning) {
      void runFullStackAudit();
    }
  }, [activeModule, auditState, auditRunning, runFullStackAudit]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-slate-200/90 pb-6 dark:border-slate-800/90">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
          Pro Modules &amp; Interactive APIs
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Test every @valdevra/valdevra client and server subsystem directly with live HTTP, WebSocket, and runtime traces.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Module Navigation Sidebar */}
        <aside className="min-w-0 rounded-xl border border-slate-200/90 bg-white p-3 lg:col-span-3 lg:sticky lg:top-20 dark:border-slate-800/90 dark:bg-[#101520]">
          <p className="mb-2 text-xs font-medium text-slate-500 lg:hidden dark:text-slate-400">
            Modules ({visibleModules.length}) · Swipe to switch
          </p>
          <span className="sr-only" role="status" aria-live="polite">
            {normalizedModuleQuery
              ? `Showing ${visibleModules.length} of ${MODULES.length} modules`
              : ''}
          </span>
          <div className="mb-2.5 flex items-center gap-2">
            <label htmlFor="modules-sidebar-filter" className="sr-only">
              Filter framework modules
            </label>
            <input
              id="modules-sidebar-filter"
              type="search"
              value={moduleQuery}
              onChange={(e) => setModuleQuery(e.target.value)}
              placeholder="Filter 27 modules..."
              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 lg:min-h-0 lg:text-xs dark:border-slate-800 dark:bg-[#090c12] dark:text-slate-100 dark:focus:bg-[#090c12] dark:focus-visible:outline-blue-400"
            />
            {moduleQuery && (
              <button
                type="button"
                onClick={() => setModuleQuery('')}
                className="min-h-[40px] rounded-md border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 lg:min-h-0 lg:px-2 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Clear
              </button>
            )}
          </div>

          <nav
            aria-label="Framework modules"
            className="vwf-scrollbar flex snap-x flex-row gap-1.5 overflow-x-auto pb-1.5 lg:max-h-[calc(100vh-12rem)] lg:flex-col lg:gap-1 lg:overflow-y-auto lg:pr-1 lg:pb-0"
          >
            {visibleModules.length === 0 ? (
              <div className="w-full py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                <p>No modules matched &ldquo;{moduleQuery.trim()}&rdquo;.</p>
                <button
                  type="button"
                  onClick={() => setModuleQuery('')}
                  className="mt-2 min-h-[40px] font-medium text-blue-700 hover:underline lg:min-h-0 dark:text-blue-400"
                >
                  Show all 27 modules
                </button>
              </div>
            ) : (
              visibleModules.map((mod, index) => {
                const active = activeModule === mod.id;
                return (
                  <button
                    key={mod.id}
                    ref={(el) => {
                      moduleButtonRefs.current[index] = el;
                    }}
                    id={`module-nav-${mod.id}`}
                    type="button"
                    aria-label={mod.name}
                    aria-current={active ? 'page' : undefined}
                    aria-controls="module-active-panel"
                    onKeyDown={(e) => handleModuleKeyDown(e, index)}
                    onClick={() => setActiveModule(mod.id)}
                    className={`min-h-[44px] snap-start rounded-lg px-3.5 py-2 text-left transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 lg:min-h-0 lg:px-3 lg:whitespace-normal dark:focus-visible:outline-blue-400 ${
                      active
                        ? 'bg-slate-100 text-blue-700 dark:bg-slate-800/90 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/40 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="block font-display text-[13px] font-semibold">{mod.name}</span>
                    <span className="mt-0.5 hidden text-xs text-slate-500 lg:block dark:text-slate-400">
                      {mod.summary}
                    </span>
                  </button>
                );
              })
            )}
          </nav>
        </aside>

        {/* Active Module Interactive Workbench */}
        <section
          id="module-active-panel"
          aria-label={`${activeModuleMeta.name} workbench`}
          className="min-w-0 self-start rounded-xl border border-slate-200/90 bg-white p-4 sm:p-6 lg:col-span-9 lg:p-7 dark:border-slate-800/90 dark:bg-[#101520]"
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Module {String(Math.max(1, activeModuleIndex + 1)).padStart(2, '0')} of {MODULES.length} · {activeModuleMeta.id}
            </span>
            <span>@valdevra/valdevra interactive workbench</span>
          </div>
          {activeModule === 'signals' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                  Fine-Grained Reactive Signals
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Signals notify only affected computed nodes and effects. Use <code className="font-mono text-xs">batch()</code> to coalesce multi-signal mutations.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">signal(units)</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                    {units}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => sigA.set((n) => Math.max(1, n - 1))}
                      className="min-h-[40px] min-w-[44px] rounded border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:min-w-0 sm:px-2.5 sm:py-1 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onClick={() => sigA.set((n) => n + 1)}
                      className="min-h-[40px] min-w-[44px] rounded border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:min-w-0 sm:px-2.5 sm:py-1 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                    >
                      +1
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">signal(workers)</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                    {workers}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => sigB.set((n) => Math.max(1, n - 1))}
                      className="min-h-[40px] min-w-[44px] rounded border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:min-w-0 sm:px-2.5 sm:py-1 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onClick={() => sigB.set((n) => n + 1)}
                      className="min-h-[40px] min-w-[44px] rounded border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:min-w-0 sm:px-2.5 sm:py-1 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                    >
                      +1
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-xs text-slate-500 dark:text-slate-400">computed(units * workers)</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                    {capacity}
                  </p>
                  <p className="mt-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    Batches executed: {batchesCount}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  batch(() => {
                    sigA.set((n) => n + 2);
                    sigB.set((n) => n + 1);
                  });
                  setBatchesCount((c) => c + 1);
                }}
                className="min-h-[42px] w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-auto dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
              >
                Run batch(units + 2, workers + 1)
              </button>
            </div>
          )}

          {activeModule === 'router' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                    Parametric &amp; Guarded Router
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Test dynamic <code className="font-mono text-xs">:id</code> params, <code className="font-mono text-xs">*slug</code> wildcards, guards, and loaders.
                  </p>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={isAuthed}
                    onChange={(e) => setIsAuthed(e.target.checked)}
                    className="h-4 w-4 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
                  />
                  <span>Authenticated Session</span>
                </label>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void navigateTo(routeInput);
                }}
                className="flex flex-wrap gap-2"
              >
                <label htmlFor="router-path-input" className="sr-only">
                  Route URL path
                </label>
                <input
                  id="router-path-input"
                  type="text"
                  value={routeInput}
                  onChange={(e) => setRouteInput(e.target.value)}
                  className="min-h-[42px] min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:min-w-[220px] sm:w-auto sm:flex-1 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:outline-blue-400"
                />
                <button
                  type="submit"
                  className="min-h-[42px] flex-1 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:flex-initial dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                >
                  Navigate
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const prev = await demoRouter.back();
                    if (prev) setRouterState(prev);
                  }}
                  disabled={!demoRouter.canGoBack()}
                  className="min-h-[42px] rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-3 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                >
                  Back
                </button>
              </form>

              <div className="flex flex-wrap gap-2">
                {['/', '/users/dev_42?tab=metrics', '/admin', '/docs/guides/zero-config', '/missing-page'].map(
                  (samplePath) => (
                    <button
                      key={samplePath}
                      type="button"
                      onClick={() => void navigateTo(samplePath)}
                      className="min-h-[40px] rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2.5 sm:py-1 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:focus-visible:outline-blue-400"
                    >
                      {samplePath}
                    </button>
                  )
                )}
              </div>

              {routerState && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      Resolved: {routerState.path}
                    </span>
                    <span className="font-mono text-blue-700 dark:text-blue-400">
                      status: {routerState.status}
                    </span>
                  </div>
                  <pre className="mt-3 overflow-auto font-mono text-xs text-slate-700 dark:text-slate-300">
                    {JSON.stringify(routerState, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {activeModule === 'validator' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                    Zero-Dependency Schema Validator
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Edit the JSON payload below to test <code className="font-mono text-xs">DemoUserSchema.safeParse()</code> in real time.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => runValidation(DEFAULT_VALID_JSON)}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Load Valid
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runValidation(
                        JSON.stringify(
                          { name: 'X', email: 'bad-email', age: 14, tags: [], extraKey: true },
                          null,
                          2
                        )
                      )
                    }
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Load Invalid
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <label htmlFor="validator-json-input" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Input JSON Payload
                  </label>
                  <textarea
                    id="validator-json-input"
                    rows={12}
                    value={validatorInput}
                    onChange={(e) => runValidation(e.target.value)}
                    spellCheck={false}
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Parse Result
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        validationOutput.status === 'valid'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {validationOutput.status === 'valid'
                        ? 'Valid Payload'
                        : validationOutput.status === 'invalid'
                        ? 'Validation Failed'
                        : 'JSON Syntax Error'}
                    </span>
                  </div>
                  <pre className="mt-2 max-h-[268px] overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                    {JSON.stringify(validationOutput.payload, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {activeModule === 'store' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                  Persistent Store &amp; SWR Query Cache
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Automatic localStorage persistence, undo/redo history snapshots, and stale-while-revalidate query deduplication.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Time-Travel Store
                  </h3>
                  <pre className="rounded bg-slate-50 p-3 font-mono text-xs dark:bg-slate-950">
                    {JSON.stringify(storeSnap, null, 2)}
                  </pre>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => demoStore.actions.increment()}
                      className="min-h-[40px] rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                    >
                      Increment
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        demoStore.actions.rename(
                          storeSnap.label === 'edge-worker' ? 'node-cluster' : 'edge-worker'
                        )
                      }
                      className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                    >
                      Toggle Target
                    </button>
                    <button
                      type="button"
                      onClick={() => demoStore.undo()}
                      disabled={!demoStore.canUndo()}
                      className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                    >
                      Undo
                    </button>
                    <button
                      type="button"
                      onClick={() => demoStore.redo()}
                      disabled={!demoStore.canRedo()}
                      className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                    >
                      Redo
                    </button>
                  </div>
                </div>

                <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      SWR Query Client
                    </h3>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      Origin fetches: {originCalls}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleFetchQuery(false)}
                      className="min-h-[40px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-slate-100 dark:text-slate-900 dark:focus-visible:outline-blue-400"
                    >
                      Fetch (Use Cache)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        queryClient.invalidate('edge:cluster');
                        void handleFetchQuery(false);
                      }}
                      className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                    >
                      Invalidate &amp; Refetch
                    </button>
                  </div>
                  {queryResult && (
                    <pre className="rounded bg-slate-50 p-3 font-mono text-xs dark:bg-slate-950">
                      {JSON.stringify(queryResult, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeModule === 'middleware' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                  Edge Middleware Pipeline
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Dispatch simulated requests through <code className="font-mono text-xs">cors → rateLimit(5/10s) → bearerAuth → validateBody</code>. Valid token: <code className="font-mono text-xs">pro_secret_token</code>.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="mw-token" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Bearer Token
                  </label>
                  <input
                    id="mw-token"
                    type="text"
                    value={mwToken}
                    onChange={(e) => setMwToken(e.target.value)}
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                  />
                </div>
                <div>
                  <label htmlFor="mw-body" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    JSON Request Body
                  </label>
                  <input
                    id="mw-body"
                    type="text"
                    value={mwBody}
                    onChange={(e) => setMwBody(e.target.value)}
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => void runMiddlewareRequest()}
                className="min-h-[42px] w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-auto dark:bg-blue-600 dark:focus-visible:outline-blue-400"
              >
                Dispatch POST /api/deploy
              </button>

              {mwResult && (
                <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span>HTTP Status: {mwResult.response.status}</span>
                    <span className="tabular-nums">Total: {mwResult.totalDurationMs} ms</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table aria-label="Middleware execution trace" className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                          <th scope="col" className="py-1.5 pr-3">Middleware</th>
                          <th scope="col" className="py-1.5 pr-3">Outcome</th>
                          <th scope="col" className="py-1.5 text-right">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {mwResult.traces.map((t, idx) => (
                          <tr key={`${t.name}-${idx}`}>
                            <td className="py-1.5 pr-3 font-mono">{t.name}</td>
                            <td className="py-1.5 pr-3">{t.outcome}</td>
                            <td className="py-1.5 text-right font-mono tabular-nums">{t.durationMs} ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <pre className="overflow-auto font-mono text-xs text-slate-700 dark:text-slate-300">
                    {JSON.stringify(mwResult.response, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {activeModule === 'ssr' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                  Full-Stack SSR &amp; Live API Compiler
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Requests compile directly on the Node.js Express server via <code className="font-mono text-xs">/api/valdevra/ssr</code> and <code className="font-mono text-xs">/api/valdevra/projects</code>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[
                  { label: 'SSR: /', path: '/' },
                  { label: 'SSR: /projects/:id', path: '/projects/:id' },
                  { label: 'SSR: /status', path: '/status' },
                  { label: 'SSR: /missing (404)', path: '/missing' },
                ].map((btn) => (
                  <button
                    key={btn.path}
                    type="button"
                    aria-pressed={ssrPath === btn.path}
                    onClick={() => {
                      setSsrPath(btn.path);
                      void fetchSsrRender(btn.path, ssrParamId);
                    }}
                    className={`min-h-[40px] rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:focus-visible:outline-blue-400 ${
                      ssrPath === btn.path
                        ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              {ssrError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {ssrError}
                </p>
              )}

              {ssrOutput && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400">
                      <span>Sandboxed SSR HTML Preview</span>
                      <span className="tabular-nums">
                        HTTP {ssrOutput.status} · {ssrOutput.renderDurationMs} ms
                      </span>
                    </div>
                    <iframe
                      title="Valdevra SSR HTML Preview"
                      srcDoc={ssrOutput.html}
                      sandbox=""
                      className="h-52 w-full rounded-lg border border-slate-200 bg-white dark:border-slate-800"
                    />
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Hydrated State Payload (__VALDEVRA_DATA__)
                    </span>
                    <pre className="h-52 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                      {JSON.stringify(ssrOutput.initialData, null, 2)}
                    </pre>
                  </div>
                </div>
              )}

              {/* Live Server API Persistence Test */}
              <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Live API Route: POST /api/valdevra/projects
                </h3>
                <form onSubmit={handleCreateServerProject} className="mt-3 flex flex-wrap items-center gap-2">
                  <label htmlFor="ssr-new-proj" className="sr-only">
                    New project name
                  </label>
                  <input
                    id="ssr-new-proj"
                    type="text"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="billing-worker"
                    className="min-h-[42px] min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:min-w-[180px] sm:w-auto sm:flex-1 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                  />
                  <div className="w-full sm:w-28">
                    <SelectSheet
                      ariaLabel="Deployment target"
                      title="Deployment Target"
                      value={newProjTarget}
                      size="compact"
                      mono
                      options={[
                        { value: 'edge', label: 'edge', description: 'Edge Worker runtime' },
                        { value: 'node', label: 'node', description: 'Node.js runtime' },
                        { value: 'static', label: 'static', description: 'Static prerendered site' },
                      ]}
                      onChange={(next) => setNewProjTarget(next as 'edge' | 'node' | 'static')}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={ssrLoading}
                    className="min-h-[42px] flex-1 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:flex-initial dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                  >
                    Register on Server
                  </button>
                </form>
                {projStatus && (
                  <p role="status" aria-live="polite" className="mt-2 text-xs font-medium text-blue-700 dark:text-blue-400">{projStatus}</p>
                )}
                {serverProjects.length > 0 && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table aria-label="Registered server projects" className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                          <th scope="col" className="px-3 py-2">ID</th>
                          <th scope="col" className="px-3 py-2">Name</th>
                          <th scope="col" className="px-3 py-2">Target</th>
                          <th scope="col" className="px-3 py-2">Region</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {serverProjects.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-mono">{p.id}</td>
                            <td className="px-3 py-2 font-medium">{p.name}</td>
                            <td className="px-3 py-2 font-mono">{p.target}</td>
                            <td className="px-3 py-2 font-mono">{p.region}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeModule === 'realtime' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                    Real-Time WebSocket Pub-Sub Channels
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Live WebSocket connection to <code className="font-mono text-xs">/ws/channels</code> with room isolation, presence, and event broadcasts.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Socket: {wsStatus}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {['deployments', 'telemetry', 'general'].map((roomName) => (
                  <button
                    key={roomName}
                    type="button"
                    aria-pressed={wsRoom === roomName}
                    onClick={() => {
                      setWsRoom(roomName);
                      wsClientRef.current?.switchRoom(roomName);
                    }}
                    className={`min-h-[40px] rounded-lg border px-3 py-1.5 font-mono text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:focus-visible:outline-blue-400 ${
                      wsRoom === roomName
                        ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    #{roomName}
                  </button>
                ))}
                <span className="ml-auto font-mono text-xs text-slate-500 tabular-nums">
                  Active in #{wsRoom}: {wsMembers.length}
                </span>
              </div>

              <form onSubmit={handleWsPublish} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label htmlFor="ws-event-name" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Event Name
                  </label>
                  <input
                    id="ws-event-name"
                    type="text"
                    value={wsEventName}
                    onChange={(e) => setWsEventName(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label htmlFor="ws-event-payload" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Payload (JSON or text)
                  </label>
                  <input
                    id="ws-event-payload"
                    type="text"
                    value={wsEventPayload}
                    onChange={(e) => setWsEventPayload(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                  />
                </div>
                <div className="flex items-end sm:col-span-3">
                  <button
                    type="submit"
                    className="min-h-[42px] w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                  >
                    Publish Event
                  </button>
                </div>
              </form>

              {wsError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {wsError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="rounded-lg border border-slate-200 p-4 lg:col-span-4 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Room Presence
                  </p>
                  <ul className="mt-3 space-y-2 text-xs font-mono">
                    {wsMembers.length === 0 ? (
                      <li className="text-slate-500">Connecting to channel...</li>
                    ) : (
                      wsMembers.map((m) => (
                        <li key={m.clientId} className="flex items-center justify-between">
                          <span>{m.displayName}</span>
                          <span className="text-slate-400">{m.clientId.slice(0, 8)}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Live Channel Stream ({wsEvents.length})
                  </p>
                  <div className="mt-3 max-h-56 space-y-2 overflow-auto font-mono text-xs">
                    {wsEvents.length === 0 ? (
                      <p className="text-slate-500">No events published in #{wsRoom} yet. Click Publish Event to broadcast.</p>
                    ) : (
                      wsEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="flex items-center justify-between text-slate-500">
                            <span className="font-semibold text-blue-700 dark:text-blue-400">{ev.event}</span>
                            <span className="tabular-nums">
                              {ev.senderName} · {new Date(ev.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <pre className="mt-1 overflow-auto text-slate-800 dark:text-slate-200">
                            {JSON.stringify(ev.payload)}
                          </pre>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeModule === 'di' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                    Dependency Injection &amp; Service Container
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Resolve typed tokens with singleton caching, per-request scopes, and automatic cycle detection.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => runDiSimulation('normal')}
                    className="min-h-[40px] rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                  >
                    Resolve Scopes
                  </button>
                  <button
                    type="button"
                    onClick={() => runDiSimulation('cycle')}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Test Cycle Guard
                  </button>
                  <button
                    type="button"
                    onClick={() => runDiSimulation('captive')}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Test Captive Guard
                  </button>
                </div>
              </div>

              {diReport && (
                <div className="space-y-4">
                  {diReport.cycleError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-amber-300 bg-amber-50 p-3 font-mono text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                      {diReport.cycleError}
                    </div>
                  )}
                  {diReport.captiveError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-300 bg-red-50 p-3 font-mono text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
                    >
                      {diReport.captiveError}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table aria-label="Dependency injection service graph" className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                          <th scope="col" className="px-4 py-2.5">Service Token</th>
                          <th scope="col" className="px-4 py-2.5">Lifetime</th>
                          <th scope="col" className="px-4 py-2.5">Dependencies</th>
                          <th scope="col" className="px-4 py-2.5 text-right">Instantiations</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {diReport.graph.map((node) => (
                          <tr key={node.name}>
                            <td className="px-4 py-2.5 font-mono font-semibold">{node.name}</td>
                            <td className="px-4 py-2.5 font-mono">{node.lifetime}</td>
                            <td className="px-4 py-2.5 font-mono text-slate-500">
                              {node.dependencies.length > 0 ? node.dependencies.join(', ') : 'none'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {node.resolvedCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <pre className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950">
                    {diReport.logs.join('\n')}
                  </pre>
                </div>
              )}
            </div>
          )}

          {activeModule === 'openapi' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                    OpenAPI 3.1 &amp; Typed Client SDK Generator
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Auto-compiled directly from the live backend endpoints at <code className="font-mono text-xs">/api/valdevra/openapi.json</code> and <code className="font-mono text-xs">/api/valdevra/sdk.ts</code>.
                  </p>
                </div>

                <div className="flex w-full items-center gap-1 rounded-lg bg-slate-100 p-1 sm:w-auto dark:bg-slate-800">
                  <button
                    type="button"
                    aria-pressed={openApiTab === 'spec'}
                    onClick={() => setOpenApiTab('spec')}
                    className={`min-h-[40px] flex-1 rounded-md px-3 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:flex-initial dark:focus-visible:outline-blue-400 ${
                      openApiTab === 'spec'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    OpenAPI 3.1 JSON
                  </button>
                  <button
                    type="button"
                    aria-pressed={openApiTab === 'sdk'}
                    onClick={() => setOpenApiTab('sdk')}
                    className={`min-h-[40px] flex-1 rounded-md px-3 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:flex-initial dark:focus-visible:outline-blue-400 ${
                      openApiTab === 'sdk'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    TypeScript SDK
                  </button>
                </div>
              </div>

              {openApiLoading ? (
                <p className="text-sm text-slate-500">Compiling OpenAPI specification...</p>
              ) : (
                <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs text-slate-100 dark:border-slate-800">
                  {openApiTab === 'spec' ? openApiJson : sdkCode}
                </pre>
              )}
            </div>
          )}

          {activeModule === 'quality' && (
            <div className="space-y-8">
              {/* Built-In Test Runner */}
              <div className="space-y-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                      Built-In Framework Test Runner
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Executes live <code className="font-mono text-xs">createTestSuite()</code> assertions across Signals, Router, Validator, Store, and DI.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRunTests()}
                    className="min-h-[42px] w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-auto dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                  >
                    Run Framework Self-Tests
                  </button>
                </div>

                {testReport && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                      <span className="font-semibold">{testReport.suiteName}</span>
                      <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {testReport.passed} passed · {testReport.failed} failed · {testReport.totalDurationMs} ms
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                      {testReport.cases.map((c) => (
                        <li key={c.name} className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="text-slate-800 dark:text-slate-200">{c.name}</span>
                          <span
                            className={`font-mono tabular-nums shrink-0 ${
                              c.status === 'passed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {c.status.toUpperCase()} · {c.durationMs} ms
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Bundle Size & Tree-Shake Analyzer */}
              <div className="space-y-4 border-t border-slate-200 pt-6 dark:border-slate-800">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
                      Bundle &amp; Tree-Shaking Analyzer
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Toggle imports to inspect reachability pruning and estimated gzip byte budgets.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                    Active Gzip: {bundleReport.totalGzipEstimateBytes} B · Saved {bundleReport.treeShakenSavingsPct}%
                  </span>
                </div>

                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={bundleIncludeRealtime}
                      onChange={(e) => setBundleIncludeRealtime(e.target.checked)}
                      className="accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
                    />
                    <span>Import Realtime Client</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={bundleIncludeOpenApi}
                      onChange={(e) => setBundleIncludeOpenApi(e.target.checked)}
                      className="accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
                    />
                    <span>Import OpenAPI Generator</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={bundleIncludeUnused}
                      onChange={(e) => setBundleIncludeUnused(e.target.checked)}
                      className="accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
                    />
                    <span>Include Dead Legacy Adapter</span>
                  </label>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table aria-label="Bundle tree-shaking report" className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                        <th scope="col" className="px-4 py-2">Module</th>
                        <th scope="col" className="px-4 py-2">Graph Status</th>
                        <th scope="col" className="px-4 py-2 text-right">Raw (B)</th>
                        <th scope="col" className="px-4 py-2 text-right">Minified (B)</th>
                        <th scope="col" className="px-4 py-2 text-right">Gzip Est. (B)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {bundleReport.modules.map((m) => (
                        <tr key={m.name} className={!m.reachable ? 'opacity-50' : ''}>
                          <td className="px-4 py-2 font-mono">{m.name}</td>
                          <td className="px-4 py-2 font-mono">
                            {m.reachable ? 'included' : 'tree-shaken'}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">{m.rawBytes}</td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">{m.minifiedBytes}</td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">{m.gzipEstimateBytes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeModule === 'config' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                  Zero-Config Defaults Resolver
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Minimal input expands deterministically into full build, plugin, and runtime configuration.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="w-full sm:w-36">
                  <label htmlFor="cfg-target" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target Runtime
                  </label>
                  <SelectSheet
                    id="cfg-target"
                    title="Target Runtime"
                    value={cfgTarget}
                    mono
                    options={[
                      { value: 'edge', label: 'edge', description: 'Edge Worker runtime' },
                      { value: 'node', label: 'node', description: 'Node.js runtime' },
                      { value: 'static', label: 'static', description: 'Static prerendered output' },
                    ]}
                    onChange={(next) => setCfgTarget(next as 'edge' | 'node' | 'static')}
                  />
                </div>

                <div>
                  <label htmlFor="cfg-port" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Port
                  </label>
                  <input
                    id="cfg-port"
                    type="number"
                    min={1}
                    max={65535}
                    value={cfgPort}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (Number.isFinite(next)) setCfgPort(Math.trunc(next));
                    }}
                    onBlur={() => setCfgPort((p) => Math.min(65535, Math.max(1, Math.trunc(Number(p) || 3000))))}
                    className="mt-1 w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                  />
                </div>
              </div>

              <pre className="overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs text-slate-100 dark:border-slate-800">
                {JSON.stringify(resolvedConfig, null, 2)}
              </pre>
            </div>
          )}

          {activeModule === 'edge-sessions' && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                  Edge Fetch Adapter, Signed Sessions &amp; ETag Cache
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Dispatch portable Web <code className="font-mono text-xs">Request</code> objects through{' '}
                  <code className="font-mono text-xs">createFetchHandler()</code> with{' '}
                  <code className="font-mono text-xs">responseCache()</code> and Web Crypto HMAC session cookies.
                </p>
              </div>

              {/* Portable Edge Fetch Dispatcher */}
              <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Edge Request / Response &amp; ETag Cache Probe
                  </h3>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={edgeUseIfNoneMatch}
                      onChange={(e) => setEdgeUseIfNoneMatch(e.target.checked)}
                      className="accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
                    />
                    <span>Send If-None-Match (304 test)</span>
                  </label>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['/api/edge/metrics', '/edge/pro-worker', '/api/openapi.json'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={edgePath === p}
                      onClick={() => {
                        setEdgePath(p);
                        void dispatchEdgeFetch(p);
                      }}
                      className={`min-h-[40px] rounded-lg border px-3 py-1.5 font-mono text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:focus-visible:outline-blue-400 ${
                        edgePath === p
                          ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      GET {p}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => void dispatchEdgeFetch(edgePath)}
                    className="min-h-[40px] w-full rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:ml-auto sm:min-h-0 sm:w-auto dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                  >
                    Dispatch Edge Request
                  </button>
                </div>

                {edgeResponseOut && (
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                      <span>Status: {edgeResponseOut.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>x-valdevra-cache: {edgeResponseOut.cacheHeader}</span>
                      {edgeResponseOut.etag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>ETag: {edgeResponseOut.etag}</span>
                        </>
                      )}
                    </div>
                    <pre className="max-h-40 overflow-auto font-mono text-xs text-slate-800 dark:text-slate-200">
                      {edgeResponseOut.bodyPreview}
                    </pre>
                  </div>
                )}
              </div>

              {/* HMAC-SHA256 Signed Cookie Session Manager */}
              <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  HMAC-SHA256 Signed Cookie &amp; Session Manager
                </h3>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-0 w-full sm:min-w-[200px] sm:w-auto sm:flex-1">
                    <label
                      htmlFor="session-sub-input"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Session Subject (sub)
                    </label>
                    <input
                      id="session-sub-input"
                      type="text"
                      value={sessionSub}
                      onChange={(e) => setSessionSub(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleIssueSessionCookie()}
                    className="min-h-[40px] rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-slate-100 dark:text-slate-900 dark:focus-visible:outline-blue-400"
                  >
                    Issue Signed Cookie
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleVerifySessionCookie(false)}
                    disabled={!signedCookieHeader}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                  >
                    Verify Session
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleVerifySessionCookie(true)}
                    disabled={!signedCookieHeader}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:focus-visible:outline-blue-400"
                  >
                    Tamper &amp; Verify
                  </button>
                </div>

                {signedCookieHeader && (
                  <pre className="overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    Set-Cookie: {signedCookieHeader}
                  </pre>
                )}
                {sessionVerifyOut && (
                  <p role="status" aria-live="polite" className="font-mono text-xs font-medium text-blue-700 dark:text-blue-400">
                    {sessionVerifyOut}
                  </p>
                )}
              </div>
            </div>
          )}

          {activeModule === 'jobs-cron' && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                  Background Job Queue, Cron Scheduler &amp; Typed Event Bus
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Test exponential backoff retries, dead-letter queue recovery, 5-field UTC cron evaluation, and typed EventBus notifications.
                </p>
              </div>

              {/* Background Job Queue Controls */}
              <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                    <label
                      htmlFor="job-topic-select"
                      className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Worker Topic
                    </label>
                    <div className="w-full sm:max-w-sm">
                      <SelectSheet
                        id="job-topic-select"
                        title="Worker Topic"
                        subtitle="Select a queue topic simulation to enqueue and drain."
                        value={selectedJobTopic}
                        mono
                        size="compact"
                        options={[
                          { value: 'email:send', label: 'email:send', description: 'Succeeds on the 1st attempt' },
                          { value: 'webhook:flaky', label: 'webhook:flaky', description: 'Fails once, retries, and recovers' },
                          { value: 'sync:broken', label: 'sync:broken', description: 'Exhausts retries to Dead-Letter Queue' },
                        ]}
                        onChange={(next) =>
                          setSelectedJobTopic(
                            next as 'email:send' | 'webhook:flaky' | 'sync:broken'
                          )
                        }
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleEnqueueAndDrain()}
                    className="min-h-[42px] w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-auto dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                  >
                    Enqueue &amp; Drain Queue
                  </button>
                </div>

                {jobsSnapshot.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table aria-label="Background job queue runs" className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                          <th scope="col" className="px-3 py-2 whitespace-nowrap">Job ID</th>
                          <th scope="col" className="px-3 py-2 whitespace-nowrap">Topic</th>
                          <th scope="col" className="px-3 py-2 whitespace-nowrap">Status</th>
                          <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">Attempts</th>
                          <th scope="col" className="px-3 py-2">Detail / Error</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {jobsSnapshot.slice(0, 6).map((j) => (
                          <tr key={j.id}>
                            <td className="px-3 py-2 font-mono whitespace-nowrap">{j.id.slice(0, 12)}</td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap">{j.topic}</td>
                            <td
                              className={`px-3 py-2 font-mono font-semibold whitespace-nowrap ${
                                j.status === 'completed'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {j.status.toUpperCase()}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">{j.attempts}</td>
                            <td className="px-3 py-2 font-mono text-slate-600 break-all dark:text-slate-400">
                              {j.lastError && j.status === 'failed'
                                ? j.lastError
                                : JSON.stringify(j.result ?? 'ok')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {deadLettersSnapshot.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/30">
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                      Dead-Letter Queue ({deadLettersSnapshot.length})
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {deadLettersSnapshot.map((dl) => (
                        <li key={dl.id} className="flex items-center justify-between gap-2 font-mono">
                          <span>
                            {dl.topic} ({dl.id.slice(0, 10)}) — {dl.lastError}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              jobQueue.retryDeadLetter(dl.id);
                              void jobQueue.drain().then(refreshJobState);
                            }}
                            className="min-h-[36px] rounded border border-amber-400 px-2.5 py-1 text-xs font-medium hover:bg-amber-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2 sm:py-0.5 dark:border-amber-700 dark:hover:bg-amber-900/50 dark:focus-visible:outline-blue-400"
                          >
                            Requeue
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Cron Scheduler & EventBus */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    UTC Cron Scheduler
                  </h3>
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1">
                      <label htmlFor="cron-time-input" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Simulated UTC Timestamp
                      </label>
                      <input
                        id="cron-time-input"
                        type="text"
                        value={cronSimTime}
                        onChange={(e) => setCronSimTime(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleStepCron()}
                      className="min-h-[42px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:bg-slate-100 dark:text-slate-900 dark:focus-visible:outline-blue-400"
                    >
                      Step Cron Tick
                    </button>
                  </div>
                  <p role="status" aria-live="polite" className="font-mono text-xs text-blue-700 dark:text-blue-400">{cronLastTriggered}</p>
                  <ul className="divide-y divide-slate-200 text-xs font-mono dark:divide-slate-800">
                    {cronTasks.map((t) => (
                      <li key={t.name} className="flex items-center justify-between py-1.5">
                        <span>
                          {t.name} ({t.schedule})
                        </span>
                        <span className="tabular-nums">runs: {t.runCount}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Typed EventBus Stream ({busLog.length})
                  </h3>
                  {busLog.length === 0 ? (
                    <p className="font-mono text-xs text-slate-500">
                      Enqueue a job above to observe typed EventBus emissions.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {busLog.map((line, i) => (
                        <li key={`${line}-${i}`} className="break-all leading-relaxed">
                          {line}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeModule === 'audit' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-slate-50">
                    Full-Stack Pro Verification Audit
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Runs live assertions simultaneously across the Browser runtime, Edge Fetch adapter, Node.js server, and WebSocket hub.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void runFullStackAudit()}
                  disabled={auditRunning}
                  className="min-h-[42px] w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-auto dark:bg-blue-600 dark:focus-visible:outline-blue-400"
                >
                  {auditRunning ? 'Running Full Audit...' : 'Run Full-Stack Pro Audit'}
                </button>
              </div>

              {auditError && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {auditError}
                </p>
              )}

              {auditState && (
                <div className="space-y-6">
                  {/* 4-Column Runtime Summary Strip */}
                  <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-800">
                    <div className="bg-slate-50 p-3.5 sm:p-4 dark:bg-slate-950">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Checks Passed</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {auditState.browser.passed + auditState.server.passed + (auditState.wsProbe.status === 'passed' ? 1 : 0)} /{' '}
                        {auditState.browser.checks.length + auditState.server.checks.length + 1}
                      </p>
                    </div>
                    <div className="bg-slate-50 p-3.5 sm:p-4 dark:bg-slate-950">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Failed Checks</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                        {auditState.browser.failed + auditState.server.failed + (auditState.wsProbe.status === 'failed' ? 1 : 0)}
                      </p>
                    </div>
                    <div className="bg-slate-50 p-3.5 sm:p-4 dark:bg-slate-950">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Server Runtime</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-50">
                        Node {auditState.server.nodeVersion}
                      </p>
                    </div>
                    <div className="bg-slate-50 p-3.5 sm:p-4 dark:bg-slate-950">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Framework Release</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-blue-700 dark:text-blue-400">
                        {auditState.server.release}
                      </p>
                    </div>
                  </div>

                  {/* High-Density Verification Matrix */}
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table aria-label="Full-stack verification audit matrix" className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                          <th scope="col" className="px-4 py-2.5">Subsystem Check</th>
                          <th scope="col" className="px-4 py-2.5 whitespace-nowrap">Runtime</th>
                          <th scope="col" className="px-4 py-2.5 whitespace-nowrap">Result</th>
                          <th scope="col" className="px-4 py-2.5 text-right whitespace-nowrap">Time</th>
                          <th scope="col" className="px-4 py-2.5">Verification Evidence</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {[
                          auditState.wsProbe,
                          ...auditState.server.checks.map((c) => ({ ...c, name: `[Server] ${c.name}` })),
                          ...auditState.browser.checks.map((c) => ({ ...c, name: `[Browser] ${c.name}` })),
                        ].map((chk, idx) => (
                          <tr key={`${chk.id}-${chk.target}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{chk.name}</td>
                            <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">{chk.target}</td>
                            <td
                              className={`px-4 py-2.5 font-mono font-semibold whitespace-nowrap ${
                                chk.status === 'passed'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {chk.status.toUpperCase()}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap dark:text-slate-300">
                              {chk.durationMs} ms
                            </td>
                            <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{chk.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeModule === 'vwf-runtime' && <RuntimeLifecycleWorkbench />}
          {activeModule === 'repository' && <RepositoryWorkbench />}
          {activeModule === 'telemetry' && <TelemetryWorkbench />}
          {activeModule === 'auth-rbac' && <AuthRbacWorkbench />}
          {activeModule === 'streaming-ssr' && <StreamingWorkbench />}
          {activeModule === 'codegen' && <CodegenWorkbench />}
          {activeModule === 'tenancy-cloud' && <MultiTenancyCloudWorkbench />}
          {activeModule === 'graphql-rsc' && <GraphqlRscWorkbench />}
          {activeModule === 'native-view' && <NativeViewWorkbench />}
          {activeModule === 'layouts-ssg' && <LayoutsSsgWorkbench />}
          {activeModule === 'forms-compiler' && <FormsCompilerWorkbench />}
          {activeModule === 'styles-i18n-seo' && <StylesI18nSeoWorkbench />}
          {activeModule === 'security-cache' && <SecurityCacheWorkbench />}
        </section>
      </div>
    </div>
  );
}
