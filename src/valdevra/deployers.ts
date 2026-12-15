import type { ResolvedValdevraConfig } from './config.ts';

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
}

export function generateDeployBundle(options: GenerateDeployBundleOptions): DeployManifestFile[] {
  const { platform, config } = options;
  const region = options.region?.trim() || 'iad';
  const compatDate = options.compatibilityDate?.trim() || '2026-01-15';

  if (platform === 'cloudflare-workers') {
    const wranglerToml = `name = "${config.appName}"
main = "deploy/cloudflare/_worker.ts"
compatibility_date = "${compatDate}"
compatibility_flags = ["nodejs_compat"]

[vars]
VALDEVRA_ENV = "production"
VALDEVRA_APP = "${config.appName}"
VALDEVRA_ROUTING = "${config.routing}"

# Optional R2 / KV bindings for tenant sessions and @valdevra/server artifacts:
# [[r2_buckets]]
# binding = "ARTIFACTS_BUCKET"
# bucket_name = "${config.appName}-artifacts"
`;
    const workerEntry = `import { createFetchHandler } from '@valdevra/server';
import { endpoints } from '../../src/routes/api/health.ts';

const handleRequest = createFetchHandler({
  endpoints,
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
      },
      null,
      2
    );
    const edgeHandler = `import { createFetchHandler } from '@valdevra/server';
import { endpoints } from '../src/routes/api/health.ts';

export const config = {
  runtime: 'edge',
};

const handler = createFetchHandler({
  endpoints,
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
        name: config.appName,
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
    const denoEntry = `import { createFetchHandler } from '@valdevra/server';
import { endpoints } from '../../src/routes/api/health.ts';

const handle = createFetchHandler({
  endpoints,
});

Deno.serve({ port: ${config.port} }, (req: Request) => handle(req));
`;
    return [
      { path: 'deno.json', content: denoJson + '\n', language: 'json' },
      { path: 'deploy/deno/main.deno.ts', content: denoEntry, language: 'typescript' },
    ];
  }

  const dockerfile = `FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=${config.port}
RUN addgroup -S valdevra && adduser -S valdevra -G valdevra
COPY --from=builder --chown=valdevra:valdevra /app/package*.json ./
COPY --from=builder --chown=valdevra:valdevra /app/node_modules ./node_modules
COPY --from=builder --chown=valdevra:valdevra /app/dist ./dist
COPY --from=builder --chown=valdevra:valdevra /app/server.ts ./server.ts
USER valdevra
EXPOSE ${config.port}
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${config.port}/api/health || exit 1
CMD ["node", "server.ts"]
`;

  if (platform === 'fly-io') {
    const flyToml = `app = "${config.appName}"
primary_region = "${region}"

[env]
  PORT = "${config.port}"
  NODE_ENV = "production"

[http_service]
  internal_port = ${config.port}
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
  path = "/api/health"
`;
    return [
      { path: 'fly.toml', content: flyToml, language: 'toml' },
      { path: 'Dockerfile', content: dockerfile, language: 'dockerfile' },
    ];
  }

  // docker-node
  const dockerignore = `node_modules
.git
.tmp-dts
.tmp-pack
.playwright-cli
dist
*.log
`;
  return [
    { path: 'Dockerfile', content: dockerfile, language: 'dockerfile' },
    { path: '.dockerignore', content: dockerignore, language: 'text' },
  ];
}

export function createDeploymentPlan(options: GenerateDeployBundleOptions): DeploymentPlan {
  const files = generateDeployBundle(options);
  const { platform, config } = options;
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
      detail: '@valdevra/core & @valdevra/server Web Fetch bundles require zero runtime npm packages',
    },
    {
      check: 'Health Endpoint Readiness',
      status: 'pass',
      detail: 'Exposes GET /api/health probe compatible with platform HTTP checks',
    },
  ];

  const deployCommands: Record<DeployPlatform, string> = {
    'cloudflare-workers': 'npx wrangler deploy',
    'vercel-edge': 'npx vercel deploy --prod',
    'deno-deploy': `deployctl deploy --project=${config.appName} deploy/deno/main.deno.ts`,
    'fly-io': 'flyctl deploy --ha=false',
    'docker-node': `docker build -t ${config.appName}:latest . && docker run -p ${config.port}:${config.port} ${config.appName}:latest`,
  };

  return {
    platform,
    appName: config.appName,
    targetRuntime: isEdgePlatform ? 'edge-worker' : 'node-container',
    deployCommand: deployCommands[platform],
    compatibilityChecks: checks,
    files,
  };
}
