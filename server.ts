import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  attachGracefulShutdown,
  compileAppRoutes,
  createContainer,
  createEventBus,
  createJobQueue,
  createLogger,
  createMetricsRegistry,
  createScheduler,
  createToken,
  createTracer,
  createValdevraApp,
  defineEndpoint,
  defineEnv,
  defineExtensionPoint,
  definePage,
  escapeHtml,
  generateOpenApiSpec,
  generateTypeScriptClient,
  mountEndpoints,
  renderStreamingSsr,
  runBuiltInFrameworkTests,
  runUniversalCoreAudit,
  VALDEVRA_RELEASE,
  v,
  type ChannelEventRecord,
  type ChannelMember,
  type OutboundWsMessage,
  JoinMessageSchema,
  LeaveMessageSchema,
  PublishMessageSchema,
} from './src/valdevra/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = defineEnv({
  PORT: v.number().int().min(1).max(65535).default(3000),
  NODE_ENV: v.enum(['development', 'production', 'test']).default('development'),
  FLY_REGION: v.string().default('local-node'),
});
const PORT = env.PORT;
const IS_PROD = env.NODE_ENV === 'production';
const logger = createLogger({ service: 'valdevra-pro-server', minLevel: 'info' });

// 1. DI Service Container backed by @valdevra/core
interface RuntimeTelemetryService {
  getUptimeSec(): number;
  incrementRequests(): number;
  getRequestCount(): number;
}

const TelemetryToken = createToken<RuntimeTelemetryService>('RuntimeTelemetry');
const RegistryMetaToken = createToken<{ framework: string; release: string; region: string }>(
  'RegistryMeta'
);

const serverStartMs = Date.now();
let totalApiRequests = 0;

const serverEventBus = createEventBus<{
  'project:registered': { id: string; name: string; target: string };
}>();

const serverJobQueue = createJobQueue({ concurrency: 2, defaultMaxRetries: 2, baseBackoffMs: 25 });
serverJobQueue.register<{ id: string; name: string }>('warm-edge-cache', async (payload) => {
  return { warmed: payload.name, id: payload.id, completedAt: new Date().toISOString() };
});
serverJobQueue.start(500);

const serverScheduler = createScheduler();
serverScheduler.schedule('heartbeat-sweep', 30_000, () => {
  // Periodic telemetry maintenance sweep
});
serverScheduler.start(5000);

const serverTracer = createTracer({ service: 'valdevra-pro-server', maxTraces: 60 });
const serverMetrics = createMetricsRegistry({ maxSamplesPerMetric: 300 });

const ServerChannelsPoint = defineExtensionPoint<{ transport: string; path: string }>(
  'vwf:channels',
  'Real-time transport endpoints contributed by server plugins'
);

const vwfApp = createValdevraApp({
  config: { appName: 'valdevra-pro-studio', target: 'node' },
  logLevel: 'warn',
  allowedPluginPermissions: ['ws:channels'],
});
vwfApp
  .registerExtensionPoint(ServerChannelsPoint)
  .registerCapability('runtime:vwf-kernel', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('observability:w3c-tracing', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerCapability('observability:prometheus', { version: VALDEVRA_RELEASE, provider: '@valdevra/core' })
  .registerHealthCheck('kernel-lifecycle', () => ({
    ok: vwfApp.getPhase() === 'ready',
    detail: `phase=${vwfApp.getPhase()}`,
  }))
  .registerHealthCheck('telemetry-registry', () => ({
    ok: true,
    detail: `traces=${serverTracer.getTraces().length}`,
  }))
  .registerHealthCheck('ws-realtime-hub', () => ({
    ok: true,
    detail: `rooms=${rooms.size}`,
  }), { critical: false })
  .registerModule({ id: 'core-kernel', version: VALDEVRA_RELEASE, sdkVersion: '^1.0.0' })
  .registerModule({ id: 'telemetry-engine', version: VALDEVRA_RELEASE, sdkVersion: '^1.0.0', dependencies: ['core-kernel'] })
  .registerPlugin({
    id: 'ws-realtime-hub',
    name: 'WebSocket Pub-Sub Hub',
    version: VALDEVRA_RELEASE,
    sdkVersion: '^1.0.0',
    requires: ['core-kernel'],
    permissions: ['ws:channels'],
    setup: (ctx) => {
      ctx.assertPermission('ws:channels');
      ctx.contribute(ServerChannelsPoint, { transport: 'ws', path: '/ws/channels' });
      ctx.registerCapability('realtime:ws-pubsub', { version: VALDEVRA_RELEASE, provider: ctx.pluginId });
    },
  });
await vwfApp.start();

const container = createContainer()
  .registerValue(RegistryMetaToken, {
    framework: 'Valdevra.js Pro',
    release: VALDEVRA_RELEASE,
    region: env.FLY_REGION,
  })
  .register(
    TelemetryToken,
    () => ({
      getUptimeSec: () => Math.round((Date.now() - serverStartMs) / 1000),
      incrementRequests: () => {
        totalApiRequests += 1;
        return totalApiRequests;
      },
      getRequestCount: () => totalApiRequests,
    }),
    { lifetime: 'singleton', dependencies: [RegistryMetaToken] }
  );

// 2. Compiled Full-Stack Endpoints & SSR Pages (Single Source of Truth)
const HealthResponseSchema = v.object({
  ok: v.boolean(),
  status: v.enum(['healthy', 'degraded', 'unhealthy']).optional(),
  framework: v.string(),
  uptimeSec: v.number(),
  requestsServed: v.number(),
  wsClients: v.number(),
  activeRooms: v.number(),
  capabilities: v.array(v.string()).optional(),
  checks: v.unknown().optional(),
});

const ProjectCreateSchema = v.object({
  name: v.string().trim().min(2).max(50),
  target: v.enum(['edge', 'node', 'static']),
  region: v.enum(['us-east', 'eu-west', 'ap-south']).default('eu-west'),
});

const ProjectResponseSchema = v.object({
  id: v.string(),
  name: v.string(),
  target: v.string(),
  region: v.string(),
  createdAt: v.string(),
});

interface ProvisionedProject {
  id: string;
  name: string;
  target: 'edge' | 'node' | 'static';
  region: 'us-east' | 'eu-west' | 'ap-south';
  createdAt: string;
}

const provisionedProjects: ProvisionedProject[] = [
  {
    id: 'prj_core_01',
    name: 'valdevra-edge-gateway',
    target: 'edge',
    region: 'eu-west',
    createdAt: new Date(serverStartMs).toISOString(),
  },
];

// Declare room & socket tracking ahead of endpoint definitions so getHealth reads live counts
interface RoomState {
  members: Map<string, ChannelMember>;
  sockets: Map<WebSocket, string>;
  events: ChannelEventRecord[];
  seenIds: Set<string>;
}

const rooms = new Map<string, RoomState>();
const socketMeta = new Map<WebSocket, { clientId: string; room: string }>();

const endpoints = [
  defineEndpoint({
    id: 'getHealth',
    method: 'GET',
    path: '/api/valdevra/health',
    summary: 'Inspect live Valdevra.js server telemetry and WebSocket status',
    tags: ['Runtime'],
    responseSchema: HealthResponseSchema,
    handler: async () => {
      const telemetry = container.resolve(TelemetryToken);
      const meta = container.resolve(RegistryMetaToken);
      const health = await vwfApp.checkHealth();
      return {
        ok: health.healthy,
        status: health.status,
        framework: meta.framework,
        uptimeSec: telemetry.getUptimeSec(),
        requestsServed: telemetry.getRequestCount(),
        wsClients: socketMeta.size,
        activeRooms: rooms.size,
        capabilities: vwfApp.getCapabilities().map((c) => c.id),
        checks: health.checks,
      };
    },
  }),
  defineEndpoint({
    id: 'listProjects',
    method: 'GET',
    path: '/api/valdevra/projects',
    summary: 'List provisioned projects registered in the runtime',
    tags: ['Projects'],
    responseSchema: v.object({
      projects: v.array(ProjectResponseSchema),
    }),
    handler: () => ({ projects: provisionedProjects }),
  }),
  defineEndpoint({
    id: 'createProject',
    method: 'POST',
    path: '/api/valdevra/projects',
    summary: 'Validate and register a new deployment target',
    tags: ['Projects'],
    authRequired: false,
    requestSchema: ProjectCreateSchema,
    responseSchema: ProjectResponseSchema,
    handler: ({ body }) => {
      const created: ProvisionedProject = {
        id: `prj_${Date.now().toString(36)}`,
        name: body.name,
        target: body.target,
        region: body.region,
        createdAt: new Date().toISOString(),
      };
      provisionedProjects.unshift(created);
      if (provisionedProjects.length > 25) provisionedProjects.pop();
      serverJobQueue.enqueue('warm-edge-cache', { id: created.id, name: created.name });
      void serverEventBus.emit('project:registered', {
        id: created.id,
        name: created.name,
        target: created.target,
      });
      return created;
    },
  }),
  defineEndpoint({
    id: 'runSelfTests',
    method: 'GET',
    path: '/api/valdevra/tests',
    summary: 'Execute @valdevra/core built-in verification test suite on the Node.js server',
    tags: ['Quality'],
    responseSchema: v.object({
      suiteName: v.string(),
      passed: v.number(),
      failed: v.number(),
      totalDurationMs: v.number(),
    }),
    handler: async () => runBuiltInFrameworkTests(),
  }),
  defineEndpoint({
    id: 'runServerAudit',
    method: 'GET',
    path: '/api/valdevra/audit',
    summary: 'Execute full-stack Node.js, Edge Fetch, and Async Pro core audit suite',
    tags: ['Quality'],
    responseSchema: v.object({
      runtime: v.string(),
      release: v.string(),
      nodeVersion: v.string(),
      passed: v.number(),
      failed: v.number(),
      totalDurationMs: v.number(),
      checks: v.array(v.unknown()),
      serverRuntime: v.object({
        jobStats: v.unknown(),
        scheduledTasks: v.array(v.unknown()),
        eventBusEmissions: v.number(),
        diServices: v.number(),
        wsClients: v.number(),
        vwfPhase: v.string(),
        metrics: v.unknown(),
      }),
    }),
    handler: async () => {
      const report = await runUniversalCoreAudit('node');
      return {
        ...report,
        nodeVersion: process.version,
        serverRuntime: {
          jobStats: serverJobQueue.getStats(),
          scheduledTasks: serverScheduler.listTasks(),
          eventBusEmissions: serverEventBus.getEmittedCount(),
          diServices: container.inspectGraph().length,
          wsClients: socketMeta.size,
          vwfPhase: vwfApp.getPhase(),
          metrics: serverMetrics.snapshot(),
        },
      };
    },
  }),
];

const ssrPages = [
  definePage({
    path: '/',
    title: 'Valdevra.js SSR — Workspace Overview',
    description: 'Server-rendered workspace summary compiled by Valdevra.js Pro',
    loader: async () => {
      const telemetry = container.resolve(TelemetryToken);
      return {
        uptimeSec: telemetry.getUptimeSec(),
        requestsServed: telemetry.getRequestCount(),
        projectsCount: provisionedProjects.length,
      };
    },
    renderBody: (data) => `<main>
      <h1>Valdevra.js SSR Workspace</h1>
      <p>Compiled directly on the Node.js runtime with serialized hydration state.</p>
      <p>Uptime: <code>${data.uptimeSec}s</code> · Requests Served: <code>${data.requestsServed}</code> · Projects: <code>${data.projectsCount}</code></p>
    </main>`,
  }),
  definePage({
    path: '/projects/:id',
    title: 'Valdevra.js SSR — Project Detail',
    description: 'Dynamic parameterized SSR route',
    loader: async ({ params }) => {
      const found = provisionedProjects.find((p) => p.id === params.id) ?? provisionedProjects[0];
      return { project: found, requestedId: params.id };
    },
    renderBody: (data) => `<main>
      <h1>Project: ${escapeHtml(data.project.name)}</h1>
      <p>Target: <code>${escapeHtml(data.project.target)}</code> · Region: <code>${escapeHtml(data.project.region)}</code></p>
      <p>Requested Route Param: <code>${escapeHtml(data.requestedId)}</code></p>
    </main>`,
  }),
  definePage({
    path: '/status',
    title: 'Valdevra.js SSR — Cluster Status',
    loader: async () => ({
      healthy: true,
      timestamp: new Date().toISOString(),
      diNodes: container.inspectGraph().length,
    }),
    renderBody: (data) => `<main>
      <h1>Cluster Nominal</h1>
      <p>DI Container Services: <code>${data.diNodes}</code> · Timestamp: <code>${escapeHtml(data.timestamp)}</code></p>
    </main>`,
  }),
];

const appCompiler = compileAppRoutes(ssrPages, endpoints);

// 3. Authoritative Real-Time WebSocket Pub-Sub Hub
function getOrCreateRoom(roomName: string): RoomState {
  let state = rooms.get(roomName);
  if (!state) {
    state = {
      members: new Map(),
      sockets: new Map(),
      events: [],
      seenIds: new Set(),
    };
    rooms.set(roomName, state);
  }
  return state;
}

function broadcastToRoom(roomName: string, message: OutboundWsMessage) {
  const room = rooms.get(roomName);
  if (!room) return;
  const serialized = JSON.stringify(message);
  for (const sock of room.sockets.keys()) {
    if (sock.readyState === sock.OPEN) {
      sock.send(serialized);
    }
  }
}

function removeSocketFromCurrentRoom(sock: WebSocket) {
  const meta = socketMeta.get(sock);
  if (!meta) return;
  const room = rooms.get(meta.room);
  if (room) {
    room.sockets.delete(sock);
    // Keep member only if another socket for same clientId isn't in room
    const stillConnected = Array.from(room.sockets.values()).includes(meta.clientId);
    if (!stillConnected) {
      room.members.delete(meta.clientId);
    }
    broadcastToRoom(meta.room, {
      type: 'channel:presence',
      room: meta.room,
      members: Array.from(room.members.values()),
    });
  }
  socketMeta.delete(sock);
}

// 4. Express App & API Routes
async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.use('/api/valdevra', (req, res, next) => {
    container.resolve(TelemetryToken).incrementRequests();
    const trace = serverTracer.startTrace(
      `${req.method} ${req.originalUrl}`,
      typeof req.headers['traceparent'] === 'string' ? req.headers['traceparent'] : null
    );
    const reqStart = performance.now();
    res.setHeader('x-powered-by', 'Valdevra.js Pro');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('traceparent', trace.traceparent);
    res.setHeader('x-trace-id', trace.traceId);
    if (req.headers['x-request-id']) {
      res.setHeader('x-request-id', String(req.headers['x-request-id']));
    }
    res.on('finish', () => {
      const elapsed = Number((performance.now() - reqStart).toFixed(3));
      const failed = res.statusCode >= 500;
      trace.end(failed ? 'error' : 'ok', failed ? `HTTP ${res.statusCode}` : undefined);
      serverMetrics.increment('http.requests');
      serverMetrics.increment(`http.status.${Math.floor(res.statusCode / 100)}xx`);
      serverMetrics.observeLatency(`${req.method} ${req.baseUrl}${req.path}`, elapsed);
    });
    next();
  });

  // Mount all typed defineEndpoint() routes directly onto Express
  const mountedCount = mountEndpoints(app, endpoints);

  app.get('/api/valdevra/telemetry', (_req, res) => {
    res.json({
      service: serverTracer.service,
      metrics: serverMetrics.snapshot(),
      recentTraces: serverTracer.getTraces().slice(0, 15),
    });
  });

  app.get('/api/valdevra/metrics', (req, res) => {
    if (req.query.format === 'json') {
      res.json(serverMetrics.snapshot());
      return;
    }
    res.setHeader('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(serverMetrics.toPrometheusText());
  });

  app.get('/api/valdevra/runtime', (_req, res) => {
    res.json(vwfApp.diagnose());
  });

  app.get('/api/valdevra/stream-demo', async (_req, res) => {
    const streamResult = renderStreamingSsr({
      title: 'Valdevra.js Live Streamed SSR',
      preload: [{ href: '/assets/client-island.js', as: 'script' }],
      shellHtml: `<main><h1>Valdevra Streaming Edge Response</h1><p>Instant shell flushed first, islands hydrated inline.</p><!--island:live-status--></main>`,
      islands: [
        {
          id: 'live-status',
          islandName: 'ServerStatusIsland',
          fallbackHtml: '<p>Streaming live server status...</p>',
          resolve: async () => ({
            html: `<p>Node ${escapeHtml(process.version)} · VWF Phase: ${escapeHtml(vwfApp.getPhase())} · Requests: ${container.resolve(TelemetryToken).getRequestCount()}</p>`,
            props: { phase: vwfApp.getPhase(), requests: container.resolve(TelemetryToken).getRequestCount() },
          }),
        },
      ],
    });

    res.status(200);
    for (const [k, v] of Object.entries(streamResult.headers)) {
      res.setHeader(k, v);
    }
    const reader = streamResult.stream.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      res.write(value);
    }
    res.end();
  });

  app.get('/api/valdevra/manifest', (_req, res) => {
    res.json({
      manifest: appCompiler.getManifest(),
      diGraph: container.inspectGraph(),
      mountedEndpoints: mountedCount,
    });
  });

  const SsrRequestSchema = v.object({
    path: v.string().trim().min(1).max(120),
    paramId: v.string().trim().max(64).optional(),
  });

  app.post('/api/valdevra/ssr', async (req, res) => {
    const parsed = SsrRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid SSR request', issues: parsed.errors });
      return;
    }
    const params: Record<string, string> = parsed.data.paramId
      ? { id: parsed.data.paramId }
      : {};
    const rendered = await appCompiler.renderPage(parsed.data.path, params);
    res.json(rendered);
  });

  app.get('/api/valdevra/openapi.json', (req, res) => {
    const host = req.get('host') || `localhost:${PORT}`;
    const protocol = req.protocol || 'http';
    const spec = generateOpenApiSpec({
      title: 'Valdevra.js Pro Full-Stack API',
      version: VALDEVRA_RELEASE,
      serverUrl: `${protocol}://${host}`,
      endpoints,
    });
    res.json(spec);
  });

  app.get('/api/valdevra/sdk.ts', (req, res) => {
    const host = req.get('host') || `localhost:${PORT}`;
    const protocol = req.protocol || 'http';
    const spec = generateOpenApiSpec({
      title: 'Valdevra.js Pro Full-Stack API',
      version: VALDEVRA_RELEASE,
      serverUrl: `${protocol}://${host}`,
      endpoints,
    });
    res.type('text/plain').send(generateTypeScriptClient(spec, endpoints));
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // 5. Mount Real-Time WebSocket Server on same HTTP port 3000
  const wss = new WebSocketServer({ server, path: '/ws/channels' });
  wss.on('connection', (sock) => {
    sock.on('message', (raw) => {
      let data: unknown;
      try {
        data = JSON.parse(raw.toString('utf8'));
      } catch {
        sock.send(JSON.stringify({ type: 'channel:error', message: 'Invalid JSON frame' }));
        return;
      }

      if (typeof data !== 'object' || data === null || !('type' in data)) {
        sock.send(JSON.stringify({ type: 'channel:error', message: 'Missing message type' }));
        return;
      }

      const msgType = (data as { type: unknown }).type;

      if (msgType === 'channel:join') {
        const parsed = JoinMessageSchema.safeParse(data);
        if (!parsed.success) {
          sock.send(JSON.stringify({ type: 'channel:error', message: 'Invalid join payload' }));
          return;
        }
        removeSocketFromCurrentRoom(sock);

        const room = getOrCreateRoom(parsed.data.room);
        const member: ChannelMember = {
          clientId: parsed.data.clientId,
          displayName: parsed.data.displayName,
          joinedAt: Date.now(),
        };
        room.members.set(parsed.data.clientId, member);
        room.sockets.set(sock, parsed.data.clientId);
        socketMeta.set(sock, { clientId: parsed.data.clientId, room: parsed.data.room });

        // Send initial full room state to joining client
        sock.send(
          JSON.stringify({
            type: 'channel:state',
            room: parsed.data.room,
            members: Array.from(room.members.values()),
            events: room.events,
          } satisfies OutboundWsMessage)
        );

        // Broadcast updated presence to room
        broadcastToRoom(parsed.data.room, {
          type: 'channel:presence',
          room: parsed.data.room,
          members: Array.from(room.members.values()),
        });
        return;
      }

      if (msgType === 'channel:leave') {
        const parsed = LeaveMessageSchema.safeParse(data);
        if (!parsed.success) return;
        removeSocketFromCurrentRoom(sock);
        return;
      }

      if (msgType === 'channel:publish') {
        const parsed = PublishMessageSchema.safeParse(data);
        if (!parsed.success) {
          sock.send(JSON.stringify({ type: 'channel:error', message: 'Invalid publish payload' }));
          return;
        }
        const room = getOrCreateRoom(parsed.data.room);
        // Idempotent event deduplication
        if (room.seenIds.has(parsed.data.id)) {
          return;
        }
        room.seenIds.add(parsed.data.id);

        const record: ChannelEventRecord = {
          id: parsed.data.id,
          room: parsed.data.room,
          event: parsed.data.event,
          payload: parsed.data.payload ?? null,
          senderId: parsed.data.clientId,
          senderName: parsed.data.displayName,
          timestamp: Date.now(),
        };
        room.events.push(record);
        if (room.events.length > 50) {
          const evicted = room.events.shift();
          if (evicted) room.seenIds.delete(evicted.id);
        }

        broadcastToRoom(parsed.data.room, {
          type: 'channel:event',
          room: parsed.data.room,
          record,
        });
      }
    });

    sock.on('close', () => {
      removeSocketFromCurrentRoom(sock);
    });
  });

  attachGracefulShutdown(server, {
    wsServer: wss,
    hooks: [
      () => serverScheduler.stop(),
      () => serverJobQueue.stop(),
      () => vwfApp.stop(),
    ],
    onLog: (msg) => logger.info(msg),
    exitProcess: true,
  });

  server.listen(PORT, '0.0.0.0', () => {
    logger.info(`Valdevra.js Pro Full-Stack Server listening on http://0.0.0.0:${PORT}`, {
      port: PORT,
      region: env.FLY_REGION,
      endpoints: mountedCount,
    });
  });
}

void startServer();
