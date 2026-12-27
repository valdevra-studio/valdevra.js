import { UNSAFE_KEYS as UNSAFE_POINTER_KEYS } from '../../htmlInternals.ts';
import { own, setOwn } from '../../runtimeInternals.ts';
import type { JsonSchemaNode } from '../../validator.ts';
import { defineTool, type AiTool, type AiToolset } from '../tools.ts';
import { ValdevraAiError } from '../types.ts';
import {
  combineAbortSignals,
  fetchProtocolWithRedirects,
  readBoundedText,
  sanitizeJsonValue,
  sanitizeProtocolHeaders,
  validateProtocolUrl,
  type ProtocolUrlValidationOptions,
} from './security.ts';

export interface OpenApiDocumentLike {
  openapi?: string;
  info?: { title?: string; version?: string; description?: string };
  servers?: Array<{ url: string; description?: string }>;
  paths: Record<string, Record<string, unknown>>;
  components?: {
    schemas?: Record<string, unknown>;
    parameters?: Record<string, unknown>;
    requestBodies?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

export interface OpenApiParameterSpec {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  required?: boolean;
  description?: string;
  schema?: JsonSchemaNode;
}

export interface OpenApiToolOperation {
  toolName: string;
  operationId: string;
  method: string;
  path: string;
  summary: string;
  tags: string[];
  parametersJsonSchema: JsonSchemaNode;
}

export interface OpenApiToolsetOptions extends ProtocolUrlValidationOptions {
  id?: string;
  spec: OpenApiDocumentLike;
  baseUrl?: string;
  prefix?: string;
  includeOperations?: readonly string[];
  excludeOperations?: readonly string[];
  includeTags?: readonly string[];
  methods?: readonly string[];
  headers?: Record<string, string>;
  getAuthHeaders?: () => Promise<Record<string, string>> | Record<string, string>;
  bearerToken?: string;
  apiKey?: { header: string; value: string };
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
  requiredPermissions?: string[];
  requiresApproval?: (op: OpenApiToolOperation) => boolean;
}

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);



function resolveJsonPointer(doc: OpenApiDocumentLike, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  const segments = ref
    .slice(2)
    .split('/')
    .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cursor: unknown = doc;
  for (const seg of segments) {
    if (UNSAFE_POINTER_KEYS.has(seg)) return undefined;
    if (cursor === null || typeof cursor !== 'object') return undefined;
    if (!own.call(cursor, seg)) return undefined;
    cursor = (cursor as Record<string, unknown>)[seg];
  }
  return cursor;
}

const MAX_DEREF_DEPTH = 32;

function derefSchema(
  doc: OpenApiDocumentLike,
  raw: unknown,
  seenRefs = new Set<string>(),
  depth = 0
): JsonSchemaNode {
  if (depth > MAX_DEREF_DEPTH || typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.$ref === 'string') {
    if (seenRefs.has(obj.$ref)) {
      return { type: 'object' };
    }
    seenRefs.add(obj.$ref);
    const resolved = resolveJsonPointer(doc, obj.$ref);
    const inner = derefSchema(doc, resolved, new Set(seenRefs), depth + 1);
    return inner;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (UNSAFE_POINTER_KEYS.has(k)) continue;
    let nextVal: unknown;
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const props: Record<string, JsonSchemaNode> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        if (UNSAFE_POINTER_KEYS.has(pk)) continue;
        setOwn(props, pk, derefSchema(doc, pv, seenRefs, depth + 1));
      }
      nextVal = props;
    } else if (k === 'items' && v && typeof v === 'object' && !Array.isArray(v)) {
      nextVal = derefSchema(doc, v, seenRefs, depth + 1);
    } else if ((k === 'oneOf' || k === 'anyOf' || k === 'allOf') && Array.isArray(v)) {
      nextVal = v.map((item) => derefSchema(doc, item, seenRefs, depth + 1));
    } else if (k === 'additionalProperties' && v && typeof v === 'object' && !Array.isArray(v)) {
      nextVal = derefSchema(doc, v, seenRefs, depth + 1);
    } else {
      nextVal = v;
    }
    setOwn(out, k, nextVal);
  }
  return out as JsonSchemaNode;
}

function normalizeToolName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  if (!cleaned) return 'openapi_op';
  return /^[a-zA-Z_]/.test(cleaned) ? cleaned : `op_${cleaned}`;
}

function validateAgainstJsonSchemaNode(
  value: unknown,
  schema: JsonSchemaNode,
  path: string
): void {
  if (value === undefined) return;
  if (schema.nullable && value === null) return;

  if (schema.type === 'string' && typeof value !== 'string') {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', `Parameter "${path}" must be a string`);
  }
  if (schema.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', `Parameter "${path}" must be a finite number`);
  }
  if (schema.type === 'integer' && (typeof value !== 'number' || !Number.isInteger(value))) {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', `Parameter "${path}" must be an integer`);
  }
  if (schema.type === 'boolean' && typeof value !== 'boolean') {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', `Parameter "${path}" must be a boolean`);
  }
  if (schema.type === 'array' && !Array.isArray(value)) {
    throw new ValdevraAiError('TOOL_VALIDATION_ERROR', `Parameter "${path}" must be an array`);
  }
  if (schema.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new ValdevraAiError('TOOL_VALIDATION_ERROR', `Parameter "${path}" must be an object`);
    }
    const obj = value as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (typeof reqKey !== 'string' || UNSAFE_POINTER_KEYS.has(reqKey)) continue;
        if (!own.call(obj, reqKey) || obj[reqKey] === undefined) {
          throw new ValdevraAiError(
            'TOOL_VALIDATION_ERROR',
            `Missing required field "${path}.${reqKey}"`
          );
        }
      }
    }
    if (schema.properties && typeof schema.properties === 'object' && !Array.isArray(schema.properties)) {
      for (const [k, propSchema] of Object.entries(schema.properties)) {
        if (UNSAFE_POINTER_KEYS.has(k)) continue;
        if (own.call(obj, k) && obj[k] !== undefined) {
          validateAgainstJsonSchemaNode(obj[k], propSchema, `${path}.${k}`);
        }
      }
    }
  }
}

export interface OpenApiToolset extends AiToolset {
  listOperations(): OpenApiToolOperation[];
}

export function createOpenApiToolset(options: OpenApiToolsetOptions): OpenApiToolset {
  const doc = options.spec;
  if (!doc || typeof doc.paths !== 'object' || doc.paths === null) {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI document requires a valid paths object');
  }

  const rawBaseUrl = options.baseUrl ?? doc.servers?.[0]?.url;
  if (!rawBaseUrl) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'OpenAPI toolset requires either options.baseUrl or spec.servers[0].url'
    );
  }
  const validatedBase = validateProtocolUrl(rawBaseUrl, options);
  const baseStr = validatedBase.toString().replace(/\/+$/, '');

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'Global fetch is unavailable for OpenAPI tools');
  }

  const includeOps = options.includeOperations ? new Set(options.includeOperations) : null;
  const excludeOps = options.excludeOperations ? new Set(options.excludeOperations) : null;
  const includeTags = options.includeTags ? new Set(options.includeTags) : null;
  const allowedMethods = options.methods
    ? new Set(options.methods.map((m) => m.toUpperCase()))
    : null;
  const prefix = options.prefix ?? '';

  const builtTools: AiTool[] = [];
  const operations: OpenApiToolOperation[] = [];
  const seenToolNames = new Set<string>();

  for (const [rawPath, pathItemRaw] of Object.entries(doc.paths)) {
    if (!pathItemRaw || typeof pathItemRaw !== 'object') continue;
    const pathItem = pathItemRaw as Record<string, unknown>;
    const sharedParamsRaw = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];

    for (const [methodKey, opRaw] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(methodKey.toLowerCase())) continue;
      if (!opRaw || typeof opRaw !== 'object') continue;
      const methodUpper = methodKey.toUpperCase();
      if (allowedMethods && !allowedMethods.has(methodUpper)) continue;

      const op = opRaw as Record<string, unknown>;
      const operationId =
        typeof op.operationId === 'string' && op.operationId.trim()
          ? op.operationId.trim()
          : `${methodKey}_${rawPath}`;

      if (includeOps && !includeOps.has(operationId)) continue;
      if (excludeOps && excludeOps.has(operationId)) continue;

      const tags = Array.isArray(op.tags) ? op.tags.map(String) : [];
      if (includeTags && !tags.some((t) => includeTags.has(t))) continue;

      let toolName = normalizeToolName(`${prefix}${operationId}`);
      if (seenToolNames.has(toolName)) {
        toolName = normalizeToolName(`${toolName}_${methodKey}`);
      }
      seenToolNames.add(toolName);

      const combinedParamsRaw = [
        ...sharedParamsRaw,
        ...(Array.isArray(op.parameters) ? op.parameters : []),
      ];

      const resolvedParams: OpenApiParameterSpec[] = [];
      for (const pRaw of combinedParamsRaw) {
        if (!pRaw || typeof pRaw !== 'object' || Array.isArray(pRaw)) continue;
        const pRec = pRaw as Record<string, unknown>;
        const derefed =
          '$ref' in pRec && typeof pRec.$ref === 'string'
            ? resolveJsonPointer(doc, pRec.$ref)
            : pRaw;
        if (!derefed || typeof derefed !== 'object' || Array.isArray(derefed)) continue;
        const p = derefed as Record<string, unknown>;
        if (typeof p.name !== 'string' || typeof p.in !== 'string') continue;
        if (p.in !== 'path' && p.in !== 'query' && p.in !== 'header' && p.in !== 'cookie') {
          continue;
        }
        resolvedParams.push({
          name: p.name,
          in: p.in,
          required: p.in === 'path' ? true : Boolean(p.required),
          description: typeof p.description === 'string' ? p.description : undefined,
          schema: p.schema ? derefSchema(doc, p.schema) : { type: 'string' },
        });
      }

      const properties: Record<string, JsonSchemaNode> = {};
      const required: string[] = [];

      for (const param of resolvedParams) {
        if (UNSAFE_POINTER_KEYS.has(param.name)) continue;
        setOwn(properties, param.name, param.schema ?? { type: 'string' });
        if (param.required && !required.includes(param.name)) {
          required.push(param.name);
        }
      }

      let hasBody = false;
      let bodySchema: JsonSchemaNode | undefined;
      if (op.requestBody && typeof op.requestBody === 'object' && !Array.isArray(op.requestBody)) {
        const rbRaw = op.requestBody as Record<string, unknown>;
        const rbDerefed =
          '$ref' in rbRaw && typeof rbRaw.$ref === 'string'
            ? resolveJsonPointer(doc, rbRaw.$ref)
            : op.requestBody;
        const rb =
          rbDerefed && typeof rbDerefed === 'object' && !Array.isArray(rbDerefed)
            ? (rbDerefed as Record<string, unknown>)
            : undefined;
        const contentRec =
          rb?.content && typeof rb.content === 'object' && !Array.isArray(rb.content)
            ? (rb.content as Record<string, unknown>)
            : undefined;
        const rawJsonMedia = contentRec?.['application/json'];
        const jsonMedia =
          rawJsonMedia && typeof rawJsonMedia === 'object' && !Array.isArray(rawJsonMedia)
            ? (rawJsonMedia as Record<string, unknown>)
            : undefined;
        if (jsonMedia?.schema) {
          hasBody = true;
          bodySchema = derefSchema(doc, jsonMedia.schema);
          properties.body = bodySchema;
          if (rb?.required && !required.includes('body')) {
            required.push('body');
          }
        }
      }

      const parametersJsonSchema: JsonSchemaNode = {
        type: 'object',
        properties,
        ...(required.length > 0 ? { required } : {}),
        additionalProperties: false,
      };

      const summary =
        (typeof op.summary === 'string' && op.summary.trim()) ||
        (typeof op.description === 'string' && op.description.trim()) ||
        `${methodUpper} ${rawPath}`;

      const opInfo: OpenApiToolOperation = {
        toolName,
        operationId,
        method: methodUpper,
        path: rawPath,
        summary,
        tags,
        parametersJsonSchema,
      };
      operations.push(opInfo);

      const tool = defineTool({
        name: toolName,
        description: `${summary} (${methodUpper} ${rawPath})`,
        parametersJsonSchema,
        requiredPermissions: options.requiredPermissions,
        timeoutMs: options.timeoutMs,
        requiresApproval: options.requiresApproval ? () => options.requiresApproval!(opInfo) : undefined,
        async execute(rawArgs, toolCtx) {
          const args = sanitizeJsonValue((rawArgs ?? {}) as Record<string, unknown>);
          for (const reqKey of required) {
            if (args[reqKey] === undefined) {
              throw new ValdevraAiError(
                'TOOL_VALIDATION_ERROR',
                `Missing required argument "${reqKey}" for ${toolName}`
              );
            }
          }
          for (const [key, propSchema] of Object.entries(properties)) {
            if (args[key] !== undefined) {
              validateAgainstJsonSchemaNode(args[key], propSchema, key);
            }
          }

          let renderedPath = rawPath;
          const searchParams = new URLSearchParams();
          const paramHeaders: Record<string, string> = {};

          for (const param of resolvedParams) {
            if (UNSAFE_POINTER_KEYS.has(param.name)) continue;
            const val = own.call(args, param.name)
              ? args[param.name]
              : undefined;
            if (val === undefined) continue;
            if (param.in === 'path') {
              const strVal = String(val);
              if (strVal === '.' || strVal === '..') {
                throw new ValdevraAiError(
                  'TOOL_VALIDATION_ERROR',
                  `Invalid dot-segment path parameter "${param.name}"`
                );
              }
              const encoded = encodeURIComponent(strVal);
              renderedPath = renderedPath.replace(`{${param.name}}`, () => encoded);
            } else if (param.in === 'query') {
              if (Array.isArray(val)) {
                for (const entry of val) searchParams.append(param.name, String(entry));
              } else {
                searchParams.set(param.name, String(val));
              }
            } else if (param.in === 'header') {
              setOwn(paramHeaders, param.name, String(val));
            }
          }

          if (/\{[^}]+\}/.test(renderedPath)) {
            throw new ValdevraAiError(
              'TOOL_VALIDATION_ERROR',
              `Unresolved path parameters in "${renderedPath}"`
            );
          }

          const normalizedPath = renderedPath.startsWith('/') ? renderedPath : `/${renderedPath}`;
          const qs = searchParams.toString();
          const fullUrl = `${baseStr}${normalizedPath}${qs ? `?${qs}` : ''}`;
          const targetUrl = validateProtocolUrl(fullUrl, options);

          if (targetUrl.origin !== validatedBase.origin) {
            throw new ValdevraAiError(
              'TOOL_PERMISSION_DENIED',
              `Resolved OpenAPI URL escaped base origin "${validatedBase.origin}"`
            );
          }

          const dynamicHeaders = options.getAuthHeaders ? await options.getAuthHeaders() : {};
          const mergedHeaders = sanitizeProtocolHeaders({
            accept: 'application/json, text/plain',
            ...options.headers,
            ...dynamicHeaders,
            ...paramHeaders,
            ...(options.bearerToken ? { authorization: `Bearer ${options.bearerToken}` } : {}),
            ...(options.apiKey ? { [options.apiKey.header]: options.apiKey.value } : {}),
            ...(hasBody && args.body !== undefined ? { 'content-type': 'application/json' } : {}),
          });

          const { signal, dispose } = combineAbortSignals(
            toolCtx.signal,
            options.timeoutMs ?? 20_000
          );

          try {
            const response = await fetchProtocolWithRedirects(
              fetchFn,
              targetUrl.toString(),
              {
                method: methodUpper,
                headers: mergedHeaders,
                ...(hasBody && args.body !== undefined
                  ? { body: JSON.stringify(args.body) }
                  : {}),
                signal,
              },
              {
                ...options,
                sameOriginOnly: true,
                ...(options.apiKey ? { sensitiveHeaders: [options.apiKey.header] } : {}),
              }
            );

            const bodyText = await readBoundedText(response, options.maxResponseBytes);
            let parsedBody: unknown = bodyText;
            const ctype = (response.headers.get('content-type') ?? '').toLowerCase();
            if (ctype.includes('application/json') || (bodyText.trim().startsWith('{') || bodyText.trim().startsWith('['))) {
              try {
                parsedBody = sanitizeJsonValue(JSON.parse(bodyText));
              } catch {
                parsedBody = bodyText;
              }
            }

            if (!response.ok) {
              throw new ValdevraAiError(
                'TOOL_EXECUTION_ERROR',
                `OpenAPI operation "${operationId}" failed with HTTP ${response.status}`,
                {
                  cause: { status: response.status, body: parsedBody },
                  retryable: response.status >= 500 || response.status === 429,
                }
              );
            }

            return {
              status: response.status,
              data: parsedBody,
            };
          } finally {
            dispose();
          }
        },
      });

      builtTools.push(tool);
    }
  }

  return {
    id: options.id ?? `openapi:${doc.info?.title ?? 'api'}`,
    listOperations() {
      return [...operations];
    },
    getTools() {
      return builtTools;
    },
  };
}
