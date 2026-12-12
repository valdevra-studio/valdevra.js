import type { EndpointDefinition } from './ssr.ts';
import type { JsonSchemaNode } from './validator.ts';

export interface OpenApiSpec {
  openapi: '3.1.0';
  info: {
    title: string;
    version: string;
    description?: string;
  };
  servers: Array<{ url: string; description?: string }>;
  paths: Record<string, Record<string, unknown>>;
  components: {
    securitySchemes: Record<string, unknown>;
  };
}

function toOpenApiPath(expressPath: string): string {
  return expressPath.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
}

function extractPathParams(expressPath: string): Array<Record<string, unknown>> {
  const params: Array<Record<string, unknown>> = [];
  const regex = /:([a-zA-Z0-9_]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(expressPath)) !== null) {
    params.push({
      name: match[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    });
  }
  return params;
}

export function generateOpenApiSpec(options: {
  title: string;
  version: string;
  description?: string;
  serverUrl?: string;
  endpoints: EndpointDefinition<any, any>[];
}): OpenApiSpec {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const ep of options.endpoints) {
    const openApiPath = toOpenApiPath(ep.path);
    if (!paths[openApiPath]) paths[openApiPath] = {};

    const methodLower = ep.method.toLowerCase();
    const pathParams = extractPathParams(ep.path);

    const operation: Record<string, unknown> = {
      operationId: ep.id,
      summary: ep.summary,
      tags: ep.tags ?? ['default'],
      ...(pathParams.length > 0 ? { parameters: pathParams } : {}),
      ...(ep.authRequired ? { security: [{ bearerAuth: [] }] } : {}),
      responses: {
        '200': {
          description: 'Successful response',
          content: {
            'application/json': {
              schema:
                ep.responseSchema && 'toJsonSchema' in ep.responseSchema && typeof ep.responseSchema.toJsonSchema === 'function'
                  ? ep.responseSchema.toJsonSchema()
                  : { type: 'object' },
            },
          },
        },
        ...(ep.requestSchema
          ? {
              '400': {
                description: 'Validation failed',
              },
            }
          : {}),
      },
    };

    if (ep.requestSchema && ep.method !== 'GET' && ep.method !== 'DELETE') {
      operation.requestBody = {
        required: true,
        content: {
          'application/json': {
            schema:
              'toJsonSchema' in ep.requestSchema && typeof ep.requestSchema.toJsonSchema === 'function'
                ? ep.requestSchema.toJsonSchema()
                : { type: 'object' },
          },
        },
      };
    }

    paths[openApiPath][methodLower] = operation;
  }

  return {
    openapi: '3.1.0',
    info: {
      title: options.title,
      version: options.version,
      description: options.description ?? 'Auto-compiled by Valdevra.js Pro OpenAPI Generator',
    },
    servers: [{ url: options.serverUrl ?? 'http://localhost:3000', description: 'Primary Runtime' }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  };
}

function jsonSchemaToTsType(node: JsonSchemaNode, indent = 0): string {
  const pad = '  '.repeat(indent);
  if (node.oneOf && node.oneOf.length > 0) {
    return node.oneOf.map((variant) => jsonSchemaToTsType(variant, indent)).join(' | ');
  }
  if (node.const !== undefined) return JSON.stringify(node.const);
  if (node.enum) return node.enum.map((v) => JSON.stringify(v)).join(' | ');
  if (node.type === 'string') return 'string';
  if (node.type === 'number' || node.type === 'integer') return 'number';
  if (node.type === 'boolean') return 'boolean';
  if (node.type === 'array') {
    const inner = node.items ? jsonSchemaToTsType(node.items, indent) : 'unknown';
    return `Array<${inner}>`;
  }
  if (node.type === 'object' && node.properties) {
    const requiredSet = new Set(node.required ?? []);
    const lines = Object.entries(node.properties).map(([key, propSchema]) => {
      const opt = requiredSet.has(key) ? '' : '?';
      return `${pad}  ${key}${opt}: ${jsonSchemaToTsType(propSchema, indent + 1)};`;
    });
    return `{\n${lines.join('\n')}\n${pad}}`;
  }
  if (node.type === 'object' && node.additionalProperties && typeof node.additionalProperties === 'object') {
    return `Record<string, ${jsonSchemaToTsType(node.additionalProperties, indent)}>`;
  }
  if (!node.type) return 'unknown';
  return 'Record<string, unknown>';
}

export function generateTypeScriptClient(
  spec: OpenApiSpec,
  endpoints: EndpointDefinition<any, any>[]
): string {
  const methodBlocks = endpoints.map((ep) => {
    const paramNames = Array.from(ep.path.matchAll(/:([a-zA-Z0-9_]+)/g)).map((m) => m[1]);
    const args: string[] = [];

    if (paramNames.length > 0) {
      args.push(`params: { ${paramNames.map((p) => `${p}: string`).join('; ')} }`);
    }

    const reqType = ep.requestSchema
      ? jsonSchemaToTsType(
          'toJsonSchema' in ep.requestSchema && typeof ep.requestSchema.toJsonSchema === 'function'
            ? ep.requestSchema.toJsonSchema()
            : { type: 'object' },
          2
        )
      : null;
    if (reqType && ep.method !== 'GET' && ep.method !== 'DELETE') {
      args.push(`body: ${reqType}`);
    }

    const resType = ep.responseSchema
      ? jsonSchemaToTsType(
          'toJsonSchema' in ep.responseSchema && typeof ep.responseSchema.toJsonSchema === 'function'
            ? ep.responseSchema.toJsonSchema()
            : { type: 'object' },
          2
        )
      : 'unknown';

    let interpolatedPath = ep.path;
    for (const p of paramNames) {
      interpolatedPath = interpolatedPath.replace(`:${p}`, `\${encodeURIComponent(params.${p})}`);
    }

    const fetchOptions =
      reqType && ep.method !== 'GET' && ep.method !== 'DELETE'
        ? `{ method: '${ep.method}', headers: this.headers({ 'content-type': 'application/json' }), body: JSON.stringify(body) }`
        : `{ method: '${ep.method}', headers: this.headers() }`;

    return `  /** ${ep.summary} */
  async ${ep.id}(${args.join(', ')}): Promise<${resType}> {
    const res = await fetch(\`\${this.baseUrl}${interpolatedPath}\`, ${fetchOptions});
    if (!res.ok) throw new Error(\`HTTP \${res.status}: \${await res.text()}\`);
    return res.json() as Promise<${resType}>;
  }`;
  });

  return `// Auto-generated typed client for ${spec.info.title} (${spec.info.version})
// OpenAPI ${spec.openapi}

export class ValdevraApiClient {
  constructor(
    private readonly baseUrl = '${spec.servers[0]?.url ?? ''}',
    private readonly token?: string
  ) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      ...(this.token ? { authorization: \`Bearer \${this.token}\` } : {}),
      ...extra,
    };
  }

${methodBlocks.join('\n\n')}
}
`;
}
