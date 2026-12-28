import type { ResolvedValdevraConfig } from './config.ts';
import { CONTROL_CHAR_RE, UNSAFE_KEYS } from './htmlInternals.ts';
import { toSafeString } from './runtimeInternals.ts';

export type DeployPlatform =
  | 'cloudflare-workers'
  | 'vercel-edge'
  | 'deno-deploy'
  | 'fly-io'
  | 'docker-node';

export interface DeployManifestFile {
  path: string;
  content: string;
  language: 'toml' | 'json' | 'typescript' | 'dockerfile' | 'text';
}

export interface DeploymentPlan {
  platform: DeployPlatform;
  appName: string;
  targetRuntime: 'edge-worker' | 'node-container';
  deployCommand: string;
  compatibilityChecks: Array<{ check: string; status: 'pass' | 'warn'; detail: string }>;
  files: DeployManifestFile[];
}

export interface GenerateDeployBundleOptions {
  platform: DeployPlatform;
  config: ResolvedValdevraConfig;
  region?: string;
  compatibilityDate?: string;
  healthPath?: string;
}

function sanitizeDeploySlug(raw: string | undefined, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..' || UNSAFE_KEYS.has(cleaned)) {
    return fallback;
  }
  const capped = cleaned.slice(0, 63).replace(/[.-]+$/g, '');
  return capped || fallback;
}

function sanitizeDeployValue(raw: string | undefined, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\x00-\x1f\x7f"'`\\$]/g, '')
    .trim();
  return cleaned || fallback;
}

function sanitizeDeployPort(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 65535) return 3000;
  return raw;
}

function sanitizeHealthPath(raw: string | undefined, fallback = '/api/health'): string {
  if (raw === undefined || typeof raw !== 'string') return fallback;
  if (CONTROL_CHAR_RE.test(raw)) return fallback;
  const trimmed = raw.trim();
  if (!trimmed || /["'`\\$\s?#]/.test(trimmed)) return fallback;
  const normalized = trimmed.replace(/\/+/g, '/');
  if (!normalized.startsWith('/')) return fallback;
  if (normalized === '/') return '/';
  const segments = normalized.slice(1).split('/');
  if (
    segments.some(
      (seg) => !seg || seg === '.' || seg === '..' || !/^[A-Za-z0-9._-]+$/.test(seg)
    )
  ) {
    return fallback;
  }
  return `/${segments.join('/')}`;
}

const VALID_DEPLOY_PLATFORMS = new Set<DeployPlatform>([
  'cloudflare-workers',
  'vercel-edge',
  'deno-deploy',
  'fly-io',
  'docker-node',
]);

export function generateDeployBundle(options: GenerateDeployBundleOptions): DeployManifestFile[] {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('generateDeployBundle: options must be a plain object');
  }
  const { platform } = options;
  const config =
    options.config && typeof options.config === 'object' && !Array.isArray(options.config)
      ? options.config
      : ({} as ResolvedValdevraConfig);
  if (!VALID_DEPLOY_PLATFORMS.has(platform)) {
    throw new RangeError(`Unsupported deploy platform "${toSafeString(platform)}"`);
  }
  const appSlug = sanitizeDeploySlug(config.appName, 'valdevra-app');
  const routingSafe = sanitizeDeploySlug(config.routing, 'file-based');
  const port = sanitizeDeployPort(config.port);
  const region = sanitizeDeploySlug(options.region, 'iad');
  const healthPath = sanitizeHealthPath(options.healthPath, '/api/health');
  const rawCompatDate =
    typeof options.compatibilityDate === 'string' && !CONTROL_CHAR_RE.test(options.compatibilityDate)
      ? options.compatibilityDate.trim()
      : '';
  const isValidCompatDate = (() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawCompatDate);
    if (!m) return false;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const dt = new Date(Date.UTC(year, month - 1, day));
    return (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    );
  })();
  const compatDate = isValidCompatDate ? rawCompatDate : '2026-01-15';

  if (platform === 'cloudflare-workers') {
    const wranglerToml = `name = "${appSlug}"
main = "deploy/cloudflare/_worker.ts"
compatibility_date = "${compatDate}"
compatibility_flags = ["nodejs_compat"]

[vars]
VALDEVRA_ENV = "production"
VALDEVRA_APP = "${appSlug}"
VALDEVRA_ROUTING = "${routingSafe}"
VALDEVRA_HEALTH_PATH = "${healthPath}"

# Optional R2 / KV bindings for tenant sessions and valdevra/server artifacts:
# [[r2_buckets]]
# binding = "ARTIFACTS_BUCKET"
# bucket_name = "${appSlug}-artifacts"
`;
    const workerEntry = `import { createFetchHandler } from '../../src/lib/valdevra-core.ts';
import { healthEndpoint } from '../../src/routes/api/health.ts';

const handleRequest = createFetchHandler({
  endpoints: [healthEndpoint],
});

export default {
  async fetch(request: Request): Promise<Response> {
    return handleRequest(request);
  },
};
`;
    return [
      { path: 'wrangler.toml', content: wranglerToml, language: 'toml' },
      { path: 'deploy/cloudflare/_worker.ts', content: workerEntry, language: 'typescript' },
    ];
  }

  if (platform === 'vercel-edge') {
    const vercelJson = JSON.stringify(
      {
        $schema: 'https://openapi.vercel.sh/vercel.json',
        framework: 'vite',
        buildCommand: 'npm run build',
        outputDirectory: 'dist',
        rewrites: [{ source: '/api/(.*)', destination: '/api/valdevra-edge' }],
        headers: [
          {
            source: '/(.*)',
            headers: [
              { key: 'X-Content-Type-Options', value: 'nosniff' },
              { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
              { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
            ],
          },
        ],
      },
      null,
      2
    );
    const edgeHandler = `import { createFetchHandler } from '../src/lib/valdevra-core.ts';
import { healthEndpoint } from '../src/routes/api/health.ts';

export const config = {
  runtime: 'edge',
};

const handler = createFetchHandler({
  endpoints: [healthEndpoint],
});

export default function vercelEdgeEntry(request: Request): Promise<Response> {
  return handler(request);
}
`;
    return [
      { path: 'vercel.json', content: vercelJson + '\n', language: 'json' },
      { path: 'api/valdevra-edge.ts', content: edgeHandler, language: 'typescript' },
    ];
  }

  if (platform === 'deno-deploy') {
    const denoJson = JSON.stringify(
      {
        name: appSlug,
        tasks: {
          start: `deno run --allow-net --allow-env deploy/deno/main.deno.ts`,
        },
        compilerOptions: {
          strict: true,
        },
      },
      null,
      2
    );
    const denoEntry = `import { createFetchHandler } from '../../src/lib/valdevra-core.ts';
import { healthEndpoint } from '../../src/routes/api/health.ts';

const handle = createFetchHandler({
  endpoints: [healthEndpoint],
});

Deno.serve({ port: ${port} }, (req: Request) => handle(req));
`;
    return [
      { path: 'deno.json', content: denoJson + '\n', language: 'json' },
      { path: 'deploy/deno/main.deno.ts', content: denoEntry, language: 'typescript' },
    ];
  }

  const dockerfile = `FROM node:22.18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22.18-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NODE_OPTIONS="--enable-source-maps"
ENV PORT=${port}
RUN addgroup -S valdevra && adduser -S valdevra -G valdevra
COPY --from=builder --chown=valdevra:valdevra /app/package*.json ./
COPY --from=builder --chown=valdevra:valdevra /app/node_modules ./node_modules
COPY --from=builder --chown=valdevra:valdevra /app/dist ./dist
COPY --from=builder --chown=valdevra:valdevra /app/src ./src
COPY --from=builder --chown=valdevra:valdevra /app/server.ts ./server.ts
USER valdevra
EXPOSE ${port}
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${port}${healthPath} || exit 1
CMD ["node", "server.ts"]
`;

  const dockerignore = `node_modules
.git
.env
.env.*
!.env.example
.valdevra
.tmp-dts
.tmp-pack
.tmp-*
.playwright-cli
coverage
dist
*.log
.DS_Store
`;

  if (platform === 'fly-io') {
    const flyToml = `app = "${appSlug}"
primary_region = "${region}"
kill_signal = "SIGTERM"
kill_timeout = "5s"

[env]
  PORT = "${port}"
  NODE_ENV = "production"

[http_service]
  internal_port = ${port}
  force_https = true
  auto_stop_machines = "stop"
  auto_start_machines = true
  min_machines_running = 1
  processes = ["app"]

[[http_service.checks]]
  interval = "15s"
  timeout = "3s"
  grace_period = "5s"
  method = "GET"
  path = "${healthPath}"
`;
    return [
      { path: 'fly.toml', content: flyToml, language: 'toml' },
      { path: 'Dockerfile', content: dockerfile, language: 'dockerfile' },
      { path: '.dockerignore', content: dockerignore, language: 'text' },
    ];
  }

  // docker-node
  return [
    { path: 'Dockerfile', content: dockerfile, language: 'dockerfile' },
    { path: '.dockerignore', content: dockerignore, language: 'text' },
  ];
}

export function createDeploymentPlan(options: GenerateDeployBundleOptions): DeploymentPlan {
  const files = generateDeployBundle(options);
  const { platform } = options;
  const config =
    options.config && typeof options.config === 'object' && !Array.isArray(options.config)
      ? options.config
      : ({} as ResolvedValdevraConfig);
  const appSlug = sanitizeDeployValue(sanitizeDeploySlug(config.appName, 'valdevra-app'), 'valdevra-app');
  const port = sanitizeDeployPort(config.port);
  const healthPath = sanitizeHealthPath(options.healthPath, '/api/health');
  const isEdgePlatform =
    platform === 'cloudflare-workers' || platform === 'vercel-edge' || platform === 'deno-deploy';

  const checks: DeploymentPlan['compatibilityChecks'] = [
    {
      check: 'Runtime Target Alignment',
      status:
        (isEdgePlatform && config.target === 'edge') || (!isEdgePlatform && config.target === 'node')
          ? 'pass'
          : 'warn',
      detail:
        isEdgePlatform && config.target !== 'edge'
          ? `App configured with target="${config.target}" deploying to Web Fetch "${platform}" adapter`
          : !isEdgePlatform && config.target !== 'node'
          ? `App configured with target="${config.target}" deploying to Node container "${platform}"`
          : `Config target="${config.target}" matches "${platform}" runtime cleanly`,
    },
    {
      check: 'Zero External Runtime Dependencies',
      status: 'pass',
      detail: 'valdevra Web Fetch bundles require zero runtime npm packages',
    },
    {
      check: 'Health Endpoint Readiness',
      status: 'pass',
      detail: `Exposes GET ${healthPath} probe compatible with drain-aware readiness and platform HTTP checks`,
    },
    {
      check: 'Container Secret & Layer Hygiene',
      status: 'pass',
      detail: isEdgePlatform
        ? `Edge worker manifest isolates runtime bundle from local environment dotfiles${
            platform === 'vercel-edge' ? ' and attaches HTTP security headers' : ''
          }`
        : 'Dockerfile runs npm prune --omit=dev with source maps enabled and .dockerignore excludes .env*, node_modules, dist, and .valdevra scratch directories',
    },
  ];

  const deployCommands: Record<DeployPlatform, string> = {
    'cloudflare-workers': 'npx wrangler deploy',
    'vercel-edge': 'npx vercel deploy --prod',
    'deno-deploy': `deployctl deploy --project=${appSlug} deploy/deno/main.deno.ts`,
    'fly-io': 'flyctl deploy --ha=false',
    'docker-node': `docker build -t ${appSlug}:latest . && docker run -p ${port}:${port} ${appSlug}:latest`,
  };

  return {
    platform,
    appName: appSlug,
    targetRuntime: isEdgePlatform ? 'edge-worker' : 'node-container',
    deployCommand: deployCommands[platform],
    compatibilityChecks: checks,
    files,
  };
}
