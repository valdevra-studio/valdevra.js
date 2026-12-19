import {
  defineConfig,
  type ResolvedValdevraConfig,
  type RoutingMode,
  type RuntimeTarget,
  type ValdevraBuildConfig,
  type ValdevraPluginConfig,
  type ValdevraUserConfig,
} from './env.ts';

export {
  defineConfig,
  type ResolvedValdevraConfig,
  type RoutingMode,
  type RuntimeTarget,
  type ValdevraBuildConfig,
  type ValdevraPluginConfig,
  type ValdevraUserConfig,
};

export interface GeneratedProjectFile {
  path: string;
  content: string;
  language: 'typescript' | 'json' | 'markdown';
}

export function generateConfigSource(config: ResolvedValdevraConfig): string {
  return `import { defineConfig } from './src/lib/valdevra-core.ts';

export default defineConfig({
  appName: '${config.appName}',
  entry: '${config.entry}',
  target: '${config.target}',
  port: ${config.port},
  routing: '${config.routing}',
  plugins: {
    auth: ${config.plugins.auth},
    cache: ${config.plugins.cache},
    validation: ${config.plugins.validation},
    telemetry: ${config.plugins.telemetry},
    compression: ${config.plugins.compression},
    realtime: ${config.plugins.realtime},
    openapi: ${config.plugins.openapi},
    di: ${config.plugins.di},
  },
  build: {
    minify: ${config.build.minify},
    splitting: ${config.build.splitting},
    sourcemap: ${config.build.sourcemap},
    treeShake: ${config.build.treeShake},
  },
});
`;
}

function buildLocalCoreBundleSource(): string {
  return `// Self-contained Valdevra.js Pro Core Runtime (Node.js 22+, Edge Workers, Browser)
// Generated for offline execution with zero external framework dependencies.

export type ValidatorIssue = { path: string; message: string };
export type ParseResult<T> = { success: true; data: T } | { success: false; errors: ValidatorIssue[] };

export interface Schema<T> {
  safeParse(input: unknown, path?: string): ParseResult<T>;
  optional(): Schema<T | undefined>;
  default(fallback: T): Schema<T>;
}

export interface StringSchema extends Schema<string> {
  trim(): StringSchema;
  min(len: number): StringSchema;
  max(len: number): StringSchema;
}

export interface NumberSchema extends Schema<number> {
  int(): NumberSchema;
  min(val: number): NumberSchema;
  max(val: number): NumberSchema;
}

function wrapSchema<T>(fn: (input: unknown, path: string) => ParseResult<T>): Schema<T> {
  const api: Schema<T> = {
    safeParse: (input, path = '') => fn(input, path),
    optional: () =>
      wrapSchema<T | undefined>((input, path) =>
        input === undefined ? { success: true, data: undefined } : api.safeParse(input, path)
      ),
    default: (fallback) =>
      wrapSchema((input, path) =>
        input === undefined ? { success: true, data: fallback } : api.safeParse(input, path)
      ),
  };
  return api;
}

function makeStringSchema(opts: { shouldTrim?: boolean; minLen?: number; maxLen?: number } = {}): StringSchema {
  const base = wrapSchema<string>((input, path) => {
    if (typeof input !== 'string') {
      return { success: false, errors: [{ path: path || 'root', message: 'Expected string' }] };
    }
    const val = opts.shouldTrim ? input.trim() : input;
    if (opts.minLen !== undefined && val.length < opts.minLen) {
      return { success: false, errors: [{ path: path || 'root', message: \`Min length \${opts.minLen}\` }] };
    }
    if (opts.maxLen !== undefined && val.length > opts.maxLen) {
      return { success: false, errors: [{ path: path || 'root', message: \`Max length \${opts.maxLen}\` }] };
    }
    return { success: true, data: val };
  });
  return {
    ...base,
    trim: () => makeStringSchema({ ...opts, shouldTrim: true }),
    min: (minLen) => makeStringSchema({ ...opts, minLen }),
    max: (maxLen) => makeStringSchema({ ...opts, maxLen }),
  };
}

function makeNumberSchema(opts: { isInt?: boolean; minVal?: number; maxVal?: number } = {}): NumberSchema {
  const base = wrapSchema<number>((input, path) => {
    if (typeof input !== 'number' || Number.isNaN(input)) {
      return { success: false, errors: [{ path: path || 'root', message: 'Expected number' }] };
    }
    if (opts.isInt && !Number.isInteger(input)) {
      return { success: false, errors: [{ path: path || 'root', message: 'Expected integer' }] };
    }
    if (opts.minVal !== undefined && input < opts.minVal) {
      return { success: false, errors: [{ path: path || 'root', message: \`Min value \${opts.minVal}\` }] };
    }
    if (opts.maxVal !== undefined && input > opts.maxVal) {
      return { success: false, errors: [{ path: path || 'root', message: \`Max value \${opts.maxVal}\` }] };
    }
    return { success: true, data: input };
  });
  return {
    ...base,
    int: () => makeNumberSchema({ ...opts, isInt: true }),
    min: (minVal) => makeNumberSchema({ ...opts, minVal }),
    max: (maxVal) => makeNumberSchema({ ...opts, maxVal }),
  };
}

export const v = {
  string: () => makeStringSchema(),
  number: () => makeNumberSchema(),
  boolean: () =>
    wrapSchema<boolean>((input, path) =>
      typeof input === 'boolean'
        ? { success: true, data: input }
        : { success: false, errors: [{ path: path || 'root', message: 'Expected boolean' }] }
    ),
  enum: <const T extends readonly [string, ...string[]]>(values: T) =>
    wrapSchema<T[number]>((input, path) =>
      typeof input === 'string' && values.includes(input)
        ? { success: true, data: input as T[number] }
        : { success: false, errors: [{ path: path || 'root', message: \`Expected one of \${values.join(', ')}\` }] }
    ),
  array: <T>(itemSchema: Schema<T>) =>
    wrapSchema<T[]>((input, path) => {
      if (!Array.isArray(input)) {
        return { success: false, errors: [{ path: path || 'root', message: 'Expected array' }] };
      }
      const out: T[] = [];
      const errors: ValidatorIssue[] = [];
      for (let i = 0; i < input.length; i++) {
        const res = itemSchema.safeParse(input[i], \`\${path || 'root'}[\${i}]\`);
        if (!res.success) errors.push(...res.errors);
        else out.push(res.data);
      }
      return errors.length > 0 ? { success: false, errors } : { success: true, data: out };
    }),
  object: <S extends Record<string, Schema<any>>>(shape: S) =>
    wrapSchema<{ [K in keyof S]: S[K] extends Schema<infer U> ? U : never }>((input, path) => {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        return { success: false, errors: [{ path: path || 'root', message: 'Expected object' }] };
      }
      const record = input as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      const errors: ValidatorIssue[] = [];
      for (const [k, schema] of Object.entries(shape)) {
        const res = schema.safeParse(record[k], path ? \`\${path}.\${k}\` : k);
        if (!res.success) errors.push(...res.errors);
        else if (res.data !== undefined) out[k] = res.data;
      }
      return errors.length > 0 ? { success: false, errors } : { success: true, data: out as any };
    }),
};

export function signal<T>(initial: T) {
  let value = initial;
  const subs = new Set<(next: T) => void>();
  return {
    get: () => value,
    peek: () => value,
    set: (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
      if (!Object.is(value, resolved)) {
        value = resolved;
        subs.forEach((fn) => fn(value));
      }
    },
    subscribe: (fn: (val: T) => void) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

export function computed<T>(fn: () => T) {
  return { get: () => fn(), peek: () => fn() };
}

export function defineConfig<T>(cfg: T): T {
  return cfg;
}

export function defineRoute<T>(route: T): T {
  return route;
}

export function defineEndpoint<TReq = unknown, TRes = unknown>(def: {
  id: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  summary: string;
  authRequired?: boolean;
  requestSchema?: Schema<TReq>;
  responseSchema?: Schema<TRes>;
  handler: (ctx: { params: Record<string, string>; query: Record<string, string>; body: TReq }) => Promise<TRes> | TRes;
}) {
  return def;
}

export function createRouter(routes: Array<{ path: string; meta?: { title?: string }; loader?: (ctx: { params: Record<string, string>; query: Record<string, string> }) => unknown }>) {
  return {
    async navigate(rawPath: string) {
      const [pathname] = rawPath.split('?');
      const matched = routes.find((r) => r.path === pathname);
      if (!matched) return { path: pathname, status: 'not_found', data: null };
      const data = matched.loader ? await matched.loader({ params: {}, query: {} }) : null;
      return { path: pathname, status: 'matched', data, meta: matched.meta };
    },
  };
}

export function createFetchHandler(options: {
  endpoints: Array<ReturnType<typeof defineEndpoint<any, any>>>;
}) {
  return async function handleFetch(request: Request): Promise<Response> {
    const url = new URL(request.url, 'http://localhost');
    const method = request.method.toUpperCase();
    const ep = options.endpoints.find((e) => e.method === method && e.path === url.pathname);
    if (!ep) {
      return new Response(JSON.stringify({ error: 'Not Found', path: url.pathname }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    let body: unknown = undefined;
    if (method !== 'GET' && method !== 'DELETE' && request.body !== null) {
      try {
        const text = await request.text();
        body = text ? JSON.parse(text) : undefined;
      } catch {
        return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400 });
      }
    }
    if (ep.requestSchema) {
      const parsed = ep.requestSchema.safeParse(body);
      if (!parsed.success) {
        return new Response(JSON.stringify({ error: 'Validation failed', issues: parsed.errors }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      body = parsed.data;
    }
    const query: Record<string, string> = {};
    url.searchParams.forEach((val, key) => {
      query[key] = val;
    });
    const out = await ep.handler({ params: {}, query, body });
    return new Response(JSON.stringify(out), {
      status: method === 'POST' ? 201 : 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'x-powered-by': 'Valdevra.js Edge' },
    });
  };
}

export function parseCookies(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const key = part.slice(0, i).trim();
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const rawVal = part.slice(i + 1).trim();
    let decoded = rawVal;
    try {
      decoded = decodeURIComponent(rawVal);
    } catch {
      decoded = rawVal;
    }
    Object.defineProperty(out, key, {
      value: decoded,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return out;
}

export function attachGracefulShutdown(
  server: {
    close: (cb: () => void) => void;
    closeIdleConnections?: () => void;
    closeAllConnections?: () => void;
  },
  hooks: Array<() => Promise<void> | void> = []
) {
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    for (const hook of hooks) {
      try {
        await hook();
      } catch {
        // Isolate shutdown hook failures so remaining cleanup and server.close() still run
      }
    }
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        try {
          server.closeAllConnections?.();
        } catch {
          // Ignore unsupported runtime socket cleanup
        }
        finish();
      }, 5000);
      server.close(() => finish());
      try {
        server.closeIdleConnections?.();
      } catch {
        // Ignore unsupported runtime socket cleanup
      }
    });
  };
  if (typeof process !== 'undefined' && typeof process.on === 'function') {
    process.on('SIGTERM', () => void shutdown());
    process.on('SIGINT', () => void shutdown());
  }
  return { shutdown, isShuttingDown: () => closing };
}

export function defineTable<TRecord extends Record<string, any>>(def: {
  name: string;
  primaryKey: keyof TRecord & string;
  schema: Schema<TRecord>;
  uniqueFields?: Array<keyof TRecord & string>;
}) {
  return def;
}

export function createRepository<TRecord extends Record<string, any>>(
  table: ReturnType<typeof defineTable<TRecord>>,
  options: { dialect?: 'postgres' | 'sqlite' } = {}
) {
  const dialect = options.dialect ?? 'postgres';
  const rows = new Map<string, TRecord>();

  function insert(input: unknown): TRecord {
    const parsed = table.schema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.errors.map((e) => \`\${e.path}: \${e.message}\`).join('; '));
    }
    const pk = String(parsed.data[table.primaryKey]);
    if (rows.has(pk)) throw new Error(\`Duplicate key "\${pk}" in \${table.name}\`);
    const copy = { ...parsed.data };
    rows.set(pk, copy);
    return { ...copy };
  }

  function buildQuery(state: { orderField?: string; direction?: 'asc' | 'desc'; limitN?: number; offsetN?: number } = {}) {
    return {
      orderBy: (field: keyof TRecord & string, direction: 'asc' | 'desc' = 'asc') =>
        buildQuery({ ...state, orderField: field, direction }),
      limit: (n: number) => buildQuery({ ...state, limitN: n }),
      offset: (n: number) => buildQuery({ ...state, offsetN: n }),
      execute: () => {
        let list = Array.from(rows.values());
        if (state.orderField) {
          const mult = state.direction === 'desc' ? -1 : 1;
          list = [...list].sort((a, b) => String(a[state.orderField!] ?? '').localeCompare(String(b[state.orderField!] ?? '')) * mult);
        }
        const totalCount = list.length;
        const start = state.offsetN ?? 0;
        const end = state.limitN !== undefined ? start + state.limitN : list.length;
        return { rows: list.slice(start, end), totalCount, dialect };
      },
    };
  }

  return {
    table,
    insert,
    findById: (id: string) => rows.get(String(id)) ?? null,
    count: () => rows.size,
    clear: () => rows.clear(),
    query: () => buildQuery(),
  };
}

export function createMigrationRunner<TContext = unknown>(
  migrations: Array<{ version: number; name: string; sqlUp: string; sqlDown: string; up: (ctx: TContext) => Promise<void> | void; down: (ctx: TContext) => Promise<void> | void }>
) {
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  const applied = new Set<number>();
  return {
    async migrateUp(ctx: TContext) {
      for (const m of ordered) {
        if (!applied.has(m.version)) {
          await m.up(ctx);
          applied.add(m.version);
        }
      }
      return Array.from(applied);
    },
    async rollback(steps = 1, ctx?: TContext) {
      const rev = [...ordered].reverse().filter((m) => applied.has(m.version)).slice(0, steps);
      for (const m of rev) {
        await m.down(ctx as TContext);
        applied.delete(m.version);
      }
      return rev.length;
    },
  };
}

export function definePolicy(
  rules: Array<{ id: string; role: string | '*'; action: string | '*'; resource: string | '*'; effect?: 'allow' | 'deny' }>
) {
  return {
    can(subject: { roles: string[] } | null, action: string, resource: string) {
      if (!subject) return { allowed: false, reason: 'Unauthenticated' };
      const matches = rules.filter(
        (r) =>
          (r.role === '*' || subject.roles.includes(r.role)) &&
          (r.action === '*' || r.action === action) &&
          (r.resource === '*' || r.resource === resource)
      );
      if (matches.some((r) => r.effect === 'deny')) return { allowed: false, reason: 'Denied' };
      return { allowed: matches.length > 0, reason: matches.length > 0 ? 'Allowed' : 'No matching policy' };
    },
  };
}

export function createTestSuite(suiteName: string) {
  const cases: Array<{ name: string; fn: () => Promise<void> | void }> = [];
  return {
    it: (name: string, fn: () => Promise<void> | void) => cases.push({ name, fn }),
    async run() {
      let passed = 0;
      let failed = 0;
      for (const c of cases) {
        try {
          await c.fn();
          passed += 1;
        } catch (err) {
          failed += 1;
          console.error(\`FAIL [\${suiteName}] \${c.name}:\`, err);
        }
      }
      return { suiteName, passed, failed, total: cases.length };
    },
  };
}

export function expect<T>(actual: T) {
  return {
    toBe(expected: T) {
      if (!Object.is(actual, expected)) {
        throw new Error(\`Expected \${JSON.stringify(expected)}, received \${JSON.stringify(actual)}\`);
      }
    },
  };
}
`;
}

export function generateProjectFiles(
  config: ResolvedValdevraConfig,
  extraFiles: GeneratedProjectFile[] = []
): GeneratedProjectFile[] {
  const packageJson = JSON.stringify(
    {
      name: config.appName,
      version: '1.0.0',
      private: true,
      type: 'module',
      engines: {
        node: '>=22.18.0',
      },
      imports: {
        '#valdevra/core': './src/lib/valdevra-core.ts',
      },
      scripts: {
        dev: 'node server.ts',
        start: 'node server.ts',
        typecheck: 'tsc --noEmit',
        test: 'node --test src/app.test.ts',
      },
      dependencies: {
        express: '^4.21.2',
        ...(config.plugins.realtime ? { ws: '^8.18.0' } : {}),
      },
      devDependencies: {
        '@types/express': '^4.17.21',
        '@types/node': '^22.14.0',
        ...(config.plugins.realtime ? { '@types/ws': '^8.18.0' } : {}),
        typescript: '^5.8.0',
      },
    },
    null,
    2
  );

  const mainTs = `import config from '../valdevra.config.ts';
import { createRouter, parseCookies } from './lib/valdevra-core.ts';
import { indexRoute } from './routes/index.ts';

export const router = createRouter([indexRoute]);
export { parseCookies };

console.log(\`[\${config.appName}] Valdevra.js Pro ready on target=\${config.target} port=\${config.port}\`);
`;

  const indexRouteTs = `import { defineRoute, signal, computed } from '../lib/valdevra-core.ts';

export const requestCount = signal(0);
export const doubledCount = computed(() => requestCount.get() * 2);

export const indexRoute = defineRoute({
  path: '/',
  meta: { title: '${config.appName} — Home' },
  loader: async () => {
    requestCount.set((n) => n + 1);
    return {
      app: '${config.appName}',
      target: '${config.target}',
      requests: requestCount.peek(),
    };
  },
});
`;

  const healthRouteTs = `import { defineEndpoint, v } from '../../lib/valdevra-core.ts';

${
  config.plugins.validation
    ? `export const HealthResponse = v.object({
  ok: v.boolean(),
  target: v.string(),
  timestamp: v.string(),
});\n`
    : ''
}
export const healthEndpoint = defineEndpoint({
  id: 'getHealth',
  method: 'GET',
  path: '/api/health',
  summary: 'Runtime health check',
  ${config.plugins.validation ? 'responseSchema: HealthResponse,\n  ' : ''}handler: async () => ({
    ok: true,
    target: '${config.target}',
    timestamp: new Date().toISOString(),
  }),
});
`;

  const workerTs = `import { createFetchHandler } from './lib/valdevra-core.ts';
import { healthEndpoint } from './routes/api/health.ts';

export const handleFetch = createFetchHandler({
  endpoints: [healthEndpoint],
});

export default {
  fetch: handleFetch,
};
`;

  const serverTs = `import http from 'node:http';
import express from 'express';
${config.plugins.realtime ? `import { WebSocketServer } from 'ws';\n` : ''}import config from './valdevra.config.ts';
import { attachGracefulShutdown } from './src/lib/valdevra-core.ts';
import { healthEndpoint } from './src/routes/api/health.ts';

const app = express();
app.use(express.json());

const server = http.createServer(app);
const shutdownHandle = attachGracefulShutdown(server, [
  () => console.log(\`[\${config.appName}] Drained active connections cleanly\`),
]);

app.get('/livez', (_req, res) => {
  res.setHeader('cache-control', 'no-store');
  res.json({ ok: true, status: 'alive', target: config.target });
});

app.get('/readyz', (_req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (shutdownHandle.isShuttingDown()) {
    res.status(503).json({ ok: false, status: 'draining', target: config.target });
    return;
  }
  res.json({ ok: true, status: 'ready', target: config.target });
});

app.get(healthEndpoint.path, async (_req, res) => {
  if (shutdownHandle.isShuttingDown()) {
    res.setHeader('cache-control', 'no-store');
    res.status(503).json({ ok: false, status: 'draining', target: config.target });
    return;
  }
  const payload = await healthEndpoint.handler({ params: {}, query: {}, body: undefined });
  res.json(payload);
});

${
  config.plugins.realtime
    ? `const wss = new WebSocketServer({ server, path: '/ws/channels' });
wss.on('connection', (socket) => {
  socket.send(JSON.stringify({ type: 'channel:welcome', app: config.appName }));
});\n`
    : ''
}
server.listen(config.port, () => {
  console.log(\`[\${config.appName}] Running natively on Node.js (port \${config.port})\`);
});
`;

  const tsconfig = JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        allowImportingTsExtensions: true,
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        paths: {
          '@valdevra/core': ['./src/lib/valdevra-core.ts'],
        },
      },
      include: ['src', 'server.ts', 'valdevra.config.ts'],
    },
    null,
    2
  );

  const readme = `# ${config.appName}

Built with **Valdevra.js Pro** (${config.target} runtime, ${config.routing} routing).
Includes a self-contained \`src/lib/valdevra-core.ts\` bundle so you can run offline without external framework packages.

## Quick Start (Node.js 22.18+)

\`\`\`bash
npm install
npm start
\`\`\`

## Run Tests Natively (Zero Build Tools)

\`\`\`bash
npm test
\`\`\`

## Edge Worker Entry

\`src/worker.ts\` exports a Web-standard \`fetch(request: Request): Promise<Response>\` handler for Cloudflare Workers, Deno Deploy, and Bun.
`;

  const envExample = `PORT=${config.port}
NODE_ENV=development
`;

  const appTestTs = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createFetchHandler } from './lib/valdevra-core.ts';
import { healthEndpoint } from './routes/api/health.ts';

test('${config.appName}: portable Edge Fetch and health endpoint work offline', async () => {
  const handleFetch = createFetchHandler({ endpoints: [healthEndpoint] });
  const res = await handleFetch(new Request('http://localhost/api/health'));
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; target: string };
  assert.equal(body.ok, true);
  assert.equal(body.target, '${config.target}');
});
`;

  const baseFiles: GeneratedProjectFile[] = [
    { path: 'valdevra.config.ts', content: generateConfigSource(config), language: 'typescript' },
    { path: 'package.json', content: packageJson + '\n', language: 'json' },
    { path: 'tsconfig.json', content: tsconfig + '\n', language: 'json' },
    { path: '.env.example', content: envExample, language: 'markdown' },
    { path: 'server.ts', content: serverTs, language: 'typescript' },
    { path: 'src/lib/valdevra-core.ts', content: buildLocalCoreBundleSource(), language: 'typescript' },
    { path: 'src/worker.ts', content: workerTs, language: 'typescript' },
    { path: config.entry, content: mainTs, language: 'typescript' },
    { path: 'src/routes/index.ts', content: indexRouteTs, language: 'typescript' },
    { path: 'src/routes/api/health.ts', content: healthRouteTs, language: 'typescript' },
    { path: 'src/app.test.ts', content: appTestTs, language: 'typescript' },
    { path: 'README.md', content: readme, language: 'markdown' },
  ];

  const byPath = new Map<string, GeneratedProjectFile>();
  for (const file of baseFiles) byPath.set(file.path, file);
  for (const extra of extraFiles) byPath.set(extra.path, extra);
  return Array.from(byPath.values());
}

// Pure TypeScript uncompressed ZIP archive builder with CRC-32
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(files: Array<{ path: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // store (uncompressed)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + endRecord.length;
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  archive.set(endRecord, cursor);
  return archive;
}
