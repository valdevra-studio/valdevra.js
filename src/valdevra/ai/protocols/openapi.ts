import { UNSAFE_KEYS as UNSAFE_POINTER_KEYS } from '../../htmlInternals.ts';
import { isPlainObject, own, setOwn } from '../../runtimeInternals.ts';
import type { JsonSchemaNode } from '../../validator.ts';
import { defineTool, type AiTool, type AiToolset } from '../tools.ts';
import { ValdevraAiError, formatAiErrorMessage } from '../types.ts';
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
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined;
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
  if (depth > MAX_DEREF_DEPTH || !isPlainObject(raw)) {
    return {};
  }
  const obj = raw;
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
    if (k === 'properties' && isPlainObject(v)) {
      const props: Record<string, JsonSchemaNode> = {};
      for (const [pk, pv] of Object.entries(v)) {
        if (UNSAFE_POINTER_KEYS.has(pk)) continue;
        setOwn(props, pk, derefSchema(doc, pv, seenRefs, depth + 1));
      }
      nextVal = props;
    } else if (k === 'items' && isPlainObject(v)) {
      nextVal = derefSchema(doc, v, seenRefs, depth + 1);
    } else if ((k === 'oneOf' || k === 'anyOf' || k === 'allOf') && Array.isArray(v)) {
      nextVal = v.map((item) => derefSchema(doc, item, seenRefs, depth + 1));
    } else if (k === 'additionalProperties' && isPlainObject(v)) {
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
  if (value === undefined || !isPlainObject(schema)) return;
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
    if (!isPlainObject(value)) {
      throw new ValdevraAiError('TOOL_VALIDATION_ERROR', `Parameter "${path}" must be an object`);
    }
    const obj = value;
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
    if (isPlainObject(schema.properties)) {
      for (const [k, propSchema] of Object.entries(schema.properties)) {
        if (UNSAFE_POINTER_KEYS.has(k)) continue;
        if (own.call(obj, k) && obj[k] !== undefined) {
          validateAgainstJsonSchemaNode(obj[k], propSchema as JsonSchemaNode, `${path}.${k}`);
        }
      }
    }
  }
}

export interface OpenApiToolset extends AiToolset {
  listOperations(): OpenApiToolOperation[];
}

export function createOpenApiToolset(options: OpenApiToolsetOptions): OpenApiToolset {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI toolset options must be a plain object');
  }
  if (options.getAuthHeaders !== undefined && typeof options.getAuthHeaders !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI getAuthHeaders must be a function');
  }
  if (options.includeOperations !== undefined && !Array.isArray(options.includeOperations)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI includeOperations must be an array');
  }
  if (options.excludeOperations !== undefined && !Array.isArray(options.excludeOperations)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI excludeOperations must be an array');
  }
  if (options.includeTags !== undefined && !Array.isArray(options.includeTags)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI includeTags must be an array');
  }
  if (options.methods !== undefined && !Array.isArray(options.methods)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI methods must be an array');
  }
  const doc = options.spec as OpenApiDocumentLike;
  if (!isPlainObject(doc) || !isPlainObject(doc.paths)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'OpenAPI document requires a valid paths object');
  }

  const firstServerUrl =
    Array.isArray(doc.servers) && isPlainObject(doc.servers[0]) && typeof doc.servers[0].url === 'string'
      ? doc.servers[0].url
      : undefined;
  const rawBaseUrl = typeof options.baseUrl === 'string' && options.baseUrl ? options.baseUrl : firstServerUrl;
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

  const baseHeaders = isPlainObject(options.headers) ? options.headers : {};
  const includeOps = options.includeOperations
    ? new Set(options.includeOperations.filter((s): s is string => typeof s === 'string'))
    : null;
  const excludeOps = options.excludeOperations
    ? new Set(options.excludeOperations.filter((s): s is string => typeof s === 'string'))
    : null;
  const includeTags = options.includeTags
    ? new Set(options.includeTags.filter((s): s is string => typeof s === 'string'))
    : null;
  const allowedMethods = options.methods
    ? new Set(
        options.methods
          .filter((m): m is string => typeof m === 'string')
          .map((m) => m.toUpperCase())
      )
    : null;
  const prefix = typeof options.prefix === 'string' ? options.prefix : '';
  const requiredPermissions = Array.isArray(options.requiredPermissions)
    ? options.requiredPermissions.filter((p): p is string => typeof p === 'string' && p.length > 0)
    : undefined;
  const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : undefined;
  const maxResponseBytes = typeof options.maxResponseBytes === 'number' ? options.maxResponseBytes : undefined;
  const requiresApprovalFn = typeof options.requiresApproval === 'function' ? options.requiresApproval : undefined;
  const validApiKey =
    isPlainObject(options.apiKey) &&
    typeof options.apiKey.header === 'string' &&
    options.apiKey.header.length > 0 &&
    typeof options.apiKey.value === 'string'
      ? (options.apiKey as { header: string; value: string })
      : undefined;
  const validBearerToken =
    typeof options.bearerToken === 'string' && options.bearerToken ? options.bearerToken : undefined;

  const builtTools: AiTool[] = [];
  const operations: OpenApiToolOperation[] = [];
  const seenToolNames = new Set<string>();

  for (const [rawPath, pathItemRaw] of Object.entries(doc.paths)) {
    if (!isPlainObject(pathItemRaw)) continue;
    const pathItem = pathItemRaw;
    const sharedParamsRaw = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];

    for (const [methodKey, opRaw] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(methodKey.toLowerCase())) continue;
      if (!isPlainObject(opRaw)) continue;
      const methodUpper = methodKey.toUpperCase();
      if (allowedMethods && !allowedMethods.has(methodUpper)) continue;

      const op = opRaw;
      const operationId =
        typeof op.operationId === 'string' && op.operationId.trim()
          ? op.operationId.trim()
          : `${methodKey}_${rawPath}`;

      if (includeOps && !includeOps.has(operationId)) continue;
      if (excludeOps && excludeOps.has(operationId)) continue;

      const tags = Array.isArray(op.tags)
        ? op.tags.filter((t): t is string => typeof t === 'string')
        : [];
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
        if (!isPlainObject(pRaw)) continue;
        const derefed =
          '$ref' in pRaw && typeof pRaw.$ref === 'string'
            ? resolveJsonPointer(doc, pRaw.$ref)
            : pRaw;
        if (!isPlainObject(derefed)) continue;
        const p = derefed;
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
      if (isPlainObject(op.requestBody)) {
        const rbRaw = op.requestBody;
        const rbDerefed =
          '$ref' in rbRaw && typeof rbRaw.$ref === 'string'
            ? resolveJsonPointer(doc, rbRaw.$ref)
            : op.requestBody;
        const rb = isPlainObject(rbDerefed) ? rbDerefed : undefined;
        const contentRec = isPlainObject(rb?.content) ? rb.content : undefined;
        const rawJsonMedia = contentRec?.['application/json'];
        const jsonMedia = isPlainObject(rawJsonMedia) ? rawJsonMedia : undefined;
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
        requiredPermissions,
        timeoutMs,
        requiresApproval: requiresApprovalFn ? () => requiresApprovalFn(opInfo) : undefined,
        async execute(rawArgs, toolCtx) {
          const args = isPlainObject(rawArgs) ? sanitizeJsonValue(rawArgs) : {};
          for (const reqKey of required) {
            if (args[reqKey] === undefined) {
              throw new ValdevraAiError(
                'TOOL_VALIDATION_ERROR',
                `Missing required argument "${reqKey}" for ${toolName}`
              );
            }
          }
          for (const [key, propSchema] of Object.entries(properties)) {
            if (UNSAFE_POINTER_KEYS.has(key) || !own.call(args, key)) continue;
            if (args[key] !== undefined) {
              validateAgainstJsonSchemaNode(args[key], propSchema, key);
            }
          }

          let renderedPath = rawPath;
          const searchParams = new URLSearchParams();
          const paramHeaders: Record<string, string> = {};

          const toPrimitiveParam = (v: unknown, paramName: string): string => {
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              return String(v);
            }
            throw new ValdevraAiError(
              'TOOL_VALIDATION_ERROR',
              `Parameter "${paramName}" must be a primitive string, number, or boolean`
            );
          };

          for (const param of resolvedParams) {
            if (UNSAFE_POINTER_KEYS.has(param.name)) continue;
            const val = own.call(args, param.name)
              ? args[param.name]
              : undefined;
            if (val === undefined) continue;
            if (param.in === 'path') {
              const strVal = toPrimitiveParam(val, param.name);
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
                for (const entry of val) {
                  searchParams.append(param.name, toPrimitiveParam(entry, param.name));
                }
              } else {
                searchParams.set(param.name, toPrimitiveParam(val, param.name));
              }
            } else if (param.in === 'header') {
              setOwn(paramHeaders, param.name, toPrimitiveParam(val, param.name));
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

          const rawDynHeaders = options.getAuthHeaders ? await options.getAuthHeaders() : {};
          const dynamicHeaders = isPlainObject(rawDynHeaders) ? rawDynHeaders : {};
          const mergedHeaders = sanitizeProtocolHeaders({
            accept: 'application/json, text/plain',
            ...baseHeaders,
            ...dynamicHeaders,
            ...paramHeaders,
            ...(validBearerToken ? { authorization: `Bearer ${validBearerToken}` } : {}),
            ...(validApiKey ? { [validApiKey.header]: validApiKey.value } : {}),
            ...(hasBody && args.body !== undefined ? { 'content-type': 'application/json' } : {}),
          } as Record<string, string>);

          let serializedBody: string | undefined;
          if (hasBody && args.body !== undefined) {
            try {
              const rawBody = JSON.stringify(args.body);
              if (typeof rawBody !== 'string') {
                throw new Error('Request body serialized to non-string');
              }
              serializedBody = rawBody;
            } catch (err) {
              throw new ValdevraAiError(
                'INVALID_CONFIG',
                `Failed to serialize OpenAPI request body for "${operationId}": ${formatAiErrorMessage(err)}`
              );
            }
          }

          const { signal, dispose } = combineAbortSignals(
            toolCtx.signal,
            timeoutMs ?? 20_000
          );

          try {
            const response = await fetchProtocolWithRedirects(
              fetchFn,
              targetUrl.toString(),
              {
                method: methodUpper,
                headers: mergedHeaders,
                ...(serializedBody !== undefined ? { body: serializedBody } : {}),
                signal,
              },
              {
                ...options,
                sameOriginOnly: true,
                ...(validApiKey ? { sensitiveHeaders: [validApiKey.header] } : {}),
              }
            );

            const bodyText = await readBoundedText(response, maxResponseBytes);
            let parsedBody: unknown = bodyText;
            const ctype = (
              (typeof response.headers?.get === 'function' ? response.headers.get('content-type') : null) ?? ''
            ).toLowerCase();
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
    id:
      typeof options.id === 'string' && options.id
        ? options.id
        : `openapi:${isPlainObject(doc.info) && typeof doc.info.title === 'string' && doc.info.title ? doc.info.title : 'api'}`,
    listOperations() {
      return [...operations];
    },
    getTools() {
      return builtTools;
    },
  };
}
