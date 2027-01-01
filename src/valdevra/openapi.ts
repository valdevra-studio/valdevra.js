import { UNSAFE_KEYS as UNSAFE_OPENAPI_KEYS } from './htmlInternals.ts';
import { isPlainObject, own, setOwn, toSafeString } from './runtimeInternals.ts';
import type { EndpointDefinition, EndpointSchema } from './ssr.ts';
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
    schemas?: Record<string, unknown>;
  };
}

export interface GenerateOpenApiOptions {
  title: string;
  version: string;
  description?: string;
  serverUrl?: string;
  servers?: Array<{ url: string; description?: string }>;
  endpoints: EndpointDefinition<any, any, any, any>[];
}

function toOpenApiPath(expressPath: string): string {
  return (typeof expressPath === 'string' ? expressPath : '').replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
}

function extractSchemaJson(schema?: EndpointSchema<any>): JsonSchemaNode | null {
  if (!schema) return null;
  if ('toJsonSchema' in schema && typeof schema.toJsonSchema === 'function') {
    return schema.toJsonSchema() as JsonSchemaNode;
  }
  return { type: 'object' };
}

function extractPathParams(expressPath: string): Array<Record<string, unknown>> {
  const params: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  const regex = /:([a-zA-Z0-9_]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(expressPath)) !== null) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    params.push({
      name: match[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    });
  }
  return params;
}

function extractStructuredParams(
  location: 'query' | 'header',
  schema?: EndpointSchema<any>
): Array<Record<string, unknown>> {
  const json = extractSchemaJson(schema);
  if (
    !json ||
    typeof json !== 'object' ||
    !json.properties ||
    typeof json.properties !== 'object' ||
    Array.isArray(json.properties)
  ) {
    return [];
  }
  const requiredSet = new Set(Array.isArray(json.required) ? json.required : []);
  return Object.entries(json.properties)
    .filter(([name]) => !UNSAFE_OPENAPI_KEYS.has(name))
    .map(([name, propSchema]) => ({
      name,
      in: location,
      required: requiredSet.has(name),
      schema: propSchema,
    }));
}

function setSafeOpenApiProp<T>(target: Record<string, T>, key: string, value: T): boolean {
  if (UNSAFE_OPENAPI_KEYS.has(key)) return false;
  setOwn(target, key, value);
  return true;
}

export function generateOpenApiSpec(options: GenerateOpenApiOptions): OpenApiSpec {
  if (!isPlainObject(options)) {
    throw new TypeError('generateOpenApiSpec requires a plain options object');
  }
  const paths: Record<string, Record<string, unknown>> = {};
  const componentSchemas: Record<string, unknown> = {};
  const endpoints = Array.isArray(options.endpoints) ? options.endpoints : [];

  for (let epIndex = 0; epIndex < endpoints.length; epIndex++) {
    const ep = endpoints[epIndex];
    if (!isPlainObject(ep) || typeof ep.path !== 'string' || typeof ep.method !== 'string') {
      continue;
    }
    const openApiPath = toOpenApiPath(ep.path);
    const methodLower = ep.method.toLowerCase();
    if (!openApiPath || !methodLower || UNSAFE_OPENAPI_KEYS.has(openApiPath) || UNSAFE_OPENAPI_KEYS.has(methodLower)) {
      continue;
    }
    if (!own.call(paths, openApiPath)) {
      setSafeOpenApiProp(paths, openApiPath, {});
    }

    const safeId = typeof ep.id === 'string' && ep.id.trim() ? ep.id.trim() : `endpoint${epIndex}`;
    const pathParams = extractPathParams(ep.path);
    const queryParams = extractStructuredParams('query', ep.querySchema);
    const headerParams = extractStructuredParams('header', ep.headersSchema);
    const allParams = [...pathParams, ...queryParams, ...headerParams];

    const fallbackStatus = methodLower === 'post' ? '201' : '200';
    const primaryStatus =
      typeof ep.statusCode === 'number' && Number.isInteger(ep.statusCode) && ep.statusCode >= 100 && ep.statusCode <= 599
        ? String(ep.statusCode)
        : fallbackStatus;
    const responseJson = extractSchemaJson(ep.responseSchema);
    const methodAllowsBody =
      methodLower !== 'get' &&
      methodLower !== 'head' &&
      methodLower !== 'options' &&
      methodLower !== 'delete';
    const requestJson = methodAllowsBody ? extractSchemaJson(ep.requestSchema) : null;

    if (responseJson) {
      setSafeOpenApiProp(componentSchemas, `${safeId}Response`, responseJson);
    }
    if (requestJson) {
      setSafeOpenApiProp(componentSchemas, `${safeId}Request`, requestJson);
    }

    const responses: Record<string, unknown> = {
      [primaryStatus]:
        primaryStatus === '204' || primaryStatus === '205'
          ? { description: primaryStatus === '205' ? 'Reset Content' : 'No Content' }
          : {
              description: 'Successful response',
              content: {
                'application/json': {
                  schema: responseJson ?? { type: 'object' },
                },
              },
            },
    };

    if (ep.requestSchema || ep.querySchema || ep.headersSchema) {
      responses['400'] = {
        description: 'Validation failed',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                error: { type: 'string' },
                issues: { type: 'array', items: { type: 'object' } },
              },
              required: ['error'],
            },
          },
        },
      };
    }

    if (ep.authRequired) {
      responses['401'] = { description: 'Missing or invalid authentication token' };
      responses['403'] = { description: 'Forbidden' };
    }

    const safeSummary = typeof ep.summary === 'string' ? ep.summary : toSafeString(ep.summary ?? '', '');
    const safeTags = Array.isArray(ep.tags)
      ? ep.tags.filter((t): t is string => typeof t === 'string')
      : ['default'];
    const operation: Record<string, unknown> = {
      operationId: safeId,
      summary: safeSummary,
      ...(typeof ep.description === 'string' && ep.description ? { description: ep.description } : {}),
      tags: safeTags,
      ...(ep.deprecated ? { deprecated: true } : {}),
      ...(allParams.length > 0 ? { parameters: allParams } : {}),
      ...(ep.authRequired ? { security: [{ bearerAuth: [] }] } : {}),
      responses,
    };

    if (requestJson) {
      operation.requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: requestJson,
          },
        },
      };
    }

    setSafeOpenApiProp(paths[openApiPath], methodLower, operation);
  }

  return {
    openapi: '3.1.0',
    info: {
      title: options.title,
      version: options.version,
      description: options.description ?? 'Auto-compiled by Valdevra.js Pro OpenAPI Generator',
    },
    servers:
      Array.isArray(options.servers) && options.servers.length > 0
        ? options.servers
        : [{ url: typeof options.serverUrl === 'string' ? options.serverUrl : 'http://localhost:3000', description: 'Primary Runtime' }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      ...(Object.keys(componentSchemas).length > 0 ? { schemas: componentSchemas } : {}),
    },
  };
}

function formatTsPropertyKey(key: string): string {
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

function jsonSchemaToTsType(
  node: JsonSchemaNode,
  indent = 0,
  depth = 0,
  seen = new WeakSet<object>()
): string {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return 'unknown';
  if (depth > 32 || seen.has(node)) return 'unknown';
  seen.add(node);
  try {
    const pad = '  '.repeat(indent);
    const extended = node as JsonSchemaNode & {
      anyOf?: JsonSchemaNode[];
      allOf?: JsonSchemaNode[];
    };
    if (Array.isArray(extended.oneOf) && extended.oneOf.length > 0) {
      return extended.oneOf
        .map((variant) => jsonSchemaToTsType(variant, indent, depth + 1, seen))
        .join(' | ');
    }
    if (Array.isArray(extended.anyOf) && extended.anyOf.length > 0) {
      return extended.anyOf
        .map((variant) => jsonSchemaToTsType(variant, indent, depth + 1, seen))
        .join(' | ');
    }
    if (Array.isArray(extended.allOf) && extended.allOf.length > 0) {
      return extended.allOf
        .map((variant) => {
          const rendered = jsonSchemaToTsType(variant, indent, depth + 1, seen);
          const needsParens =
            Boolean(variant?.oneOf?.length) ||
            Boolean((variant as { anyOf?: JsonSchemaNode[] } | undefined)?.anyOf?.length) ||
            Array.isArray(variant?.type) ||
            (Array.isArray(variant?.enum) && variant.enum.length > 1);
          return needsParens ? `(${rendered})` : rendered;
        })
        .join(' & ');
    }
    if (node.const !== undefined) return JSON.stringify(node.const);
    if (Array.isArray(node.enum)) {
      return node.enum.length > 0 ? node.enum.map((v) => JSON.stringify(v)).join(' | ') : 'never';
    }
    if (Array.isArray(node.type)) {
      return node.type.length > 0
        ? node.type
            .map((t) =>
              jsonSchemaToTsType(
                { ...node, type: t as JsonSchemaNode['type'] },
                indent,
                depth + 1,
                seen
              )
            )
            .join(' | ')
        : 'never';
    }
    if ((node.type as string) === 'null') return 'null';
    if (node.type === 'string') return 'string';
    if (node.type === 'number' || node.type === 'integer') return 'number';
    if (node.type === 'boolean') return 'boolean';
    if (node.type === 'array') {
      const inner = node.items ? jsonSchemaToTsType(node.items, indent, depth + 1, seen) : 'unknown';
      return `Array<${inner}>`;
    }
    if (
      node.type === 'object' &&
      node.properties &&
      typeof node.properties === 'object' &&
      !Array.isArray(node.properties)
    ) {
      const requiredSet = new Set(Array.isArray(node.required) ? node.required : []);
      const entries = Object.entries(node.properties).filter(([key]) => !UNSAFE_OPENAPI_KEYS.has(key));
      if (entries.length === 0) return 'Record<string, unknown>';
      const lines = entries.map(([key, propSchema]) => {
        const opt = requiredSet.has(key) ? '' : '?';
        return `${pad}  ${formatTsPropertyKey(key)}${opt}: ${jsonSchemaToTsType(propSchema, indent + 1, depth + 1, seen)};`;
      });
      return `{\n${lines.join('\n')}\n${pad}}`;
    }
    if (
      node.type === 'object' &&
      node.additionalProperties &&
      typeof node.additionalProperties === 'object' &&
      !Array.isArray(node.additionalProperties)
    ) {
      return `Record<string, ${jsonSchemaToTsType(node.additionalProperties, indent, depth + 1, seen)}>`;
    }
    if (!node.type) return 'unknown';
    return 'Record<string, unknown>';
  } finally {
    seen.delete(node);
  }
}

function escapeJsDoc(text: string): string {
  return toSafeString(text ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\*\//g, '*\\/');
}

const RESERVED_CLIENT_METHODS = new Set([
  'constructor',
  'headers',
  'serializeQuery',
  '__proto__',
  'prototype',
  'toString',
  'valueOf',
]);

function toSafeClientMethodName(rawId: string, seen: Set<string>, index: number): string {
  let candidate = rawId.trim();
  if (!/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(candidate)) {
    candidate = candidate
      .replace(/[^a-zA-Z0-9_$]+([a-zA-Z0-9_$])/g, (_, ch: string) => ch.toUpperCase())
      .replace(/[^a-zA-Z0-9_$]/g, '');
  }
  if (!candidate || /^[0-9]/.test(candidate)) {
    candidate = `op_${candidate || index}`;
  }
  if (RESERVED_CLIENT_METHODS.has(candidate)) {
    candidate = `${candidate}Op`;
  }
  let unique = candidate;
  let suffix = 2;
  while (seen.has(unique)) {
    unique = `${candidate}_${suffix++}`;
  }
  seen.add(unique);
  return unique;
}

function escapeTemplateLiteralSegment(segment: string): string {
  return segment
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

function buildInterpolatedPath(expressPath: string): string {
  let out = '';
  let lastIndex = 0;
  const regex = /:([a-zA-Z0-9_]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(expressPath)) !== null) {
    out += escapeTemplateLiteralSegment(expressPath.slice(lastIndex, match.index));
    const param = match[1];
    const accessor = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(param)
      ? `params.${param}`
      : `params[${JSON.stringify(param)}]`;
    out += `\${encodeURIComponent(${accessor})}`;
    lastIndex = match.index + match[0].length;
  }
  out += escapeTemplateLiteralSegment(expressPath.slice(lastIndex));
  return out;
}

export function generateTypeScriptClient(
  spec: OpenApiSpec,
  endpoints: EndpointDefinition<any, any, any, any>[]
): string {
  if (!isPlainObject(spec) || !isPlainObject(spec.info)) {
    throw new TypeError('generateTypeScriptClient requires a valid OpenApiSpec object');
  }
  const seenMethods = new Set<string>();
  const safeEndpoints = Array.isArray(endpoints)
    ? endpoints.filter(
        (ep) => isPlainObject(ep) && typeof ep.path === 'string' && typeof ep.method === 'string'
      )
    : [];
  const methodBlocks = safeEndpoints.map((ep, idx) => {
    const rawId = typeof ep.id === 'string' && ep.id.trim() ? ep.id : `endpoint${idx}`;
    const safeMethodName = toSafeClientMethodName(rawId, seenMethods, idx);
    const paramNames = Array.from(
      new Set(Array.from(ep.path.matchAll(/:([a-zA-Z0-9_]+)/g)).map((m) => m[1]))
    );
    const args: string[] = [];

    if (paramNames.length > 0) {
      args.push(`params: { ${paramNames.map((p) => `${formatTsPropertyKey(p)}: string`).join('; ')} }`);
    }

    const methodLower = ep.method.toLowerCase();
    const reqType =
      ep.requestSchema &&
      methodLower !== 'get' &&
      methodLower !== 'head' &&
      methodLower !== 'options' &&
      methodLower !== 'delete'
        ? jsonSchemaToTsType(extractSchemaJson(ep.requestSchema) ?? { type: 'object' }, 2)
        : null;
    if (reqType) {
      args.push(`body: ${reqType}`);
    }

    const queryType = ep.querySchema
      ? jsonSchemaToTsType(extractSchemaJson(ep.querySchema) ?? { type: 'object' }, 3)
      : null;
    const headersType = ep.headersSchema
      ? jsonSchemaToTsType(extractSchemaJson(ep.headersSchema) ?? { type: 'object' }, 3)
      : null;

    const optionFields: string[] = [
      ...(queryType ? [`query?: ${queryType}`] : []),
      ...(headersType ? [`headers?: ${headersType}`] : ['headers?: Record<string, string>']),
      'signal?: AbortSignal',
    ];
    args.push(`options?: { ${optionFields.join('; ')} }`);

    const isNoContent = ep.statusCode === 204 || ep.statusCode === 205 || methodLower === 'head';
    const resType = isNoContent
      ? 'void'
      : ep.responseSchema
      ? jsonSchemaToTsType(extractSchemaJson(ep.responseSchema) ?? { type: 'object' }, 2)
      : 'unknown';

    const interpolatedPath = buildInterpolatedPath(ep.path);

    const querySuffix = queryType
      ? `\${this.serializeQuery(options?.query as Record<string, unknown> | undefined)}`
      : '';
    const headersExpr = reqType
      ? `this.headers({ 'content-type': 'application/json', ...(options?.headers as Record<string, string> | undefined) })`
      : `this.headers(options?.headers as Record<string, string> | undefined)`;

    const fetchOptions = reqType
      ? `{ method: ${JSON.stringify(ep.method)}, headers: ${headersExpr}, body: JSON.stringify(body), signal: options?.signal, redirect: 'manual' }`
      : `{ method: ${JSON.stringify(ep.method)}, headers: ${headersExpr}, signal: options?.signal, redirect: 'manual' }`;

    const docText = escapeJsDoc(ep.summary);
    const deprecatedTag = ep.deprecated ? ' @deprecated' : '';

    return `  /** ${docText}${deprecatedTag} */
  async ${safeMethodName}(${args.join(', ')}): Promise<${resType}> {
    const res = await fetch(\`\${this.normalizedBaseUrl}${interpolatedPath}${querySuffix}\`, ${fetchOptions});
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel?.().catch(() => {});
      throw new ValdevraClientError(res.status, 'Redirects are blocked');
    }
    if (!res.ok) throw new ValdevraClientError(res.status, await res.text());
    ${
      isNoContent
        ? 'return;'
        : `if (res.status === 204 || res.status === 205) return undefined as ${resType};
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (ct.includes('application/json') || ct.includes('+json')) return this.sanitizeJson<${resType}>(await res.json());
    return res.text() as unknown as Promise<${resType}>;`
    }
  }`;
  });

  const safeTitle = toSafeString(spec.info.title ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ');
  const safeVersion = toSafeString(spec.info.version ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ');
  const safeOpenApi = toSafeString(spec.openapi ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ');

  return `// Auto-generated typed client for ${safeTitle} (${safeVersion})
// OpenAPI ${safeOpenApi}

export class ValdevraClientError extends Error {
  readonly status: number;
  readonly responseText: string;

  constructor(status: number, responseText: string) {
    super(\`HTTP \${status}: \${responseText}\`);
    this.name = 'ValdevraClientError';
    this.status = status;
    this.responseText = responseText;
  }
}

export class ValdevraApiClient {
  private readonly normalizedBaseUrl: string;

  constructor(
    private readonly baseUrl = ${JSON.stringify((Array.isArray(spec.servers) && typeof spec.servers[0]?.url === 'string' ? spec.servers[0].url : ''))},
    private readonly token?: string
  ) {
    const rawBase = this.toSafeString(this.baseUrl ?? '');
    if (/[\\u0000-\\u001f\\u007f]/.test(rawBase)) {
      throw new Error('Invalid baseUrl containing control characters');
    }
    this.normalizedBaseUrl = rawBase.replace(/\\/+$/, '');
  }

  private toSafeString(value: unknown): string {
    try {
      return String(value);
    } catch {
      return '';
    }
  }

  private setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
    Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const out: Record<string, string> = {};
    if (this.token !== undefined && this.token !== null && this.token !== '') {
      if (typeof this.token !== 'string' || /[\\u0000-\\u001f\\u007f]/.test(this.token)) {
        throw new Error('Invalid authorization token');
      }
      out.authorization = \`Bearer \${this.token}\`;
    }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return out;
    for (const [k, v] of Object.entries(extra)) {
      if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (!/^[!#$%&'*+\\-.^_\`|~0-9A-Za-z]+$/.test(k)) continue;
      const headerVal = this.toSafeString(v);
      if (/[\\u0000-\\u001f\\u007f]/.test(headerVal)) continue;
      this.setOwn(out, k, headerVal);
    }
    return out;
  }

  private serializeQuery(query?: Record<string, unknown>): string {
    if (!query || typeof query !== 'object' || Array.isArray(query)) return '';
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (v === undefined || v === null) continue;
      sp.set(k, this.toSafeString(v));
    }
    const encoded = sp.toString();
    return encoded ? \`?\${encoded}\` : '';
  }

  private sanitizeJson<T>(value: unknown, depth = 0, seen = new WeakSet<object>()): T {
    if (depth > 32) throw new Error('JSON response exceeded maximum nesting depth (32)');
    if (value === null || typeof value !== 'object') return value as T;
    if (seen.has(value)) throw new Error('JSON response contains circular reference');
    if (Array.isArray(value)) {
      seen.add(value);
      try {
        return value.map((item) => this.sanitizeJson(item, depth + 1, seen)) as unknown as T;
      } finally {
        seen.delete(value);
      }
    }
    seen.add(value);
    try {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        this.setOwn(out, k, this.sanitizeJson(v, depth + 1, seen));
      }
      return out as T;
    } finally {
      seen.delete(value);
    }
  }

${methodBlocks.join('\n\n')}
}
`;
}
