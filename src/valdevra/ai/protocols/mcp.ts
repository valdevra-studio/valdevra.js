import type { JsonSchemaNode } from '../../validator.ts';
import { CONTROL_CHAR_RE, UNSAFE_KEYS as UNSAFE_PROMPT_KEYS } from '../../htmlInternals.ts';
import { bindAbortSignal, isPlainObject, sanitizeSafeTimeoutMs, setOwn, toSafeString } from '../../runtimeInternals.ts';
import { createInvocationContext, type AiSecretManagerRef } from '../context.ts';
import { parseSseStream } from '../models/sse.ts';
import {
  defineTool,
  type AiTool,
  type AiToolContext,
  type AiToolset,
} from '../tools.ts';
import { ValdevraAiError, formatAiErrorMessage } from '../types.ts';
import {
  ProtocolBodyLimitError,
  combineAbortSignals,
  extractProtocolPermissions,
  fetchProtocolWithRedirects,
  readBoundedText,
  sanitizeJsonValue,
  sanitizeProtocolHeaders,
  validateProtocolUrl,
  type ProtocolUrlValidationOptions,
} from './security.ts';


const MAX_MCP_SESSION_ID_LEN = 256;
const isSafeMcpSessionId = (sid: string): boolean =>
  sid.length > 0 && sid.length <= MAX_MCP_SESSION_ID_LEN && !CONTROL_CHAR_RE.test(sid);

export const MCP_PROTOCOL_VERSION = '2025-03-26';

export type JsonRpcId = string | number | null;

export interface McpJsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: McpJsonRpcErrorObject;
}

export interface McpContentPart {
  type: 'text' | 'image' | 'resource';
  text?: string;
  data?: string;
  mimeType?: string;
  resource?: { uri: string; mimeType?: string; text?: string; blob?: string };
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema: JsonSchemaNode;
}

export interface McpToolCallResult {
  content: McpContentPart[];
  structuredContent?: unknown;
  isError?: boolean;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpResourceContent {
  uri: string;
  mimeType?: string;
  text?: string;
  blob?: string;
}

export interface McpPromptDefinition {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

export interface McpPromptMessage {
  role: 'user' | 'assistant';
  content: McpContentPart;
}

export interface McpServerInfo {
  name: string;
  version: string;
}

export interface McpServerCapabilities {
  tools?: { listChanged?: boolean };
  resources?: { subscribe?: boolean; listChanged?: boolean };
  prompts?: { listChanged?: boolean };
}

export interface McpInitializeResult {
  protocolVersion: string;
  capabilities: McpServerCapabilities;
  serverInfo: McpServerInfo;
}

export interface McpAuthContext {
  actorId?: string;
  grantedPermissions?: Iterable<string>;
  claims?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface McpClientTransport {
  readonly sessionId?: string;
  send(
    request: McpJsonRpcRequest,
    options?: { signal?: AbortSignal }
  ): Promise<McpJsonRpcResponse | void>;
  close?(): Promise<void> | void;
}

export interface McpServerResourceEntry {
  definition: McpResourceDefinition;
  read(uri: string, auth?: McpAuthContext): Promise<McpResourceContent> | McpResourceContent;
}

export interface McpServerPromptEntry {
  definition: McpPromptDefinition;
  get(
    args: Record<string, string>,
    auth?: McpAuthContext
  ): Promise<{ description?: string; messages: McpPromptMessage[] }> | {
    description?: string;
    messages: McpPromptMessage[];
  };
}

export interface McpServerConfig {
  name: string;
  version?: string;
  tools?: Array<AiTool<any, any> | AiToolset>;
  resources?: McpServerResourceEntry[];
  prompts?: McpServerPromptEntry[];
  secrets?: AiSecretManagerRef;
  defaultGrantedPermissions?: Iterable<string>;
}

export interface McpServerFetchOptions {
  path?: string;
  maxBodyBytes?: number;
  exposeErrors?: boolean;
  verifyAuth?: (request: Request) => Promise<McpAuthContext | null> | McpAuthContext | null;
}

export interface McpServer {
  readonly serverInfo: McpServerInfo;
  readonly capabilities: McpServerCapabilities;
  handleJsonRpc(
    rawRequest: unknown,
    auth?: McpAuthContext
  ): Promise<McpJsonRpcResponse | null>;
  createFetchHandler(options?: McpServerFetchOptions): (request: Request) => Promise<Response>;
  close(): Promise<void>;
}

function makeRpcError(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown
): McpJsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  };
}

function makeRpcSuccess(id: JsonRpcId, result: unknown): McpJsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    result,
  };
}

function serializeToolOutputToMcpParts(output: unknown): {
  content: McpContentPart[];
  structuredContent?: unknown;
} {
  if (typeof output === 'string') {
    return { content: [{ type: 'text', text: output }] };
  }
  let text: string;
  let serializable = true;
  try {
    const stringified = JSON.stringify(output ?? null);
    if (typeof stringified !== 'string') {
      serializable = false;
      text = toSafeString(output, '[Unserializable tool output]');
    } else {
      text = stringified;
    }
  } catch {
    serializable = false;
    text = toSafeString(output, '[Unserializable tool output]');
  }
  return {
    content: [{ type: 'text', text }],
    ...(serializable && output !== null && typeof output === 'object' ? { structuredContent: output } : {}),
  };
}

export function createMcpServer(config: McpServerConfig): McpServer {
  if (!isPlainObject(config) || typeof config.name !== 'string' || !config.name.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'MCP server name must be non-empty');
  }
  if (config.tools !== undefined && !Array.isArray(config.tools)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'MCP server tools must be an array');
  }
  if (config.resources !== undefined && !Array.isArray(config.resources)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'MCP server resources must be an array');
  }
  if (config.prompts !== undefined && !Array.isArray(config.prompts)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'MCP server prompts must be an array');
  }

  const serverInfo: McpServerInfo = {
    name: config.name,
    version: typeof config.version === 'string' && config.version.trim() ? config.version : '1.0.0',
  };

  const entries = config.tools ?? [];
  const staticTools = new Map<string, AiTool<any, any>>();
  const toolsets: AiToolset[] = [];

  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    if ('toDeclaration' in item && typeof item.toDeclaration === 'function') {
      staticTools.set(item.name, item);
    } else if ('getTools' in item && typeof item.getTools === 'function') {
      toolsets.push(item);
    }
  }

  const resources = new Map<string, McpServerResourceEntry>();
  for (const res of config.resources ?? []) {
    if (
      !isPlainObject(res) ||
      !isPlainObject(res.definition) ||
      typeof res.definition.uri !== 'string' ||
      !res.definition.uri ||
      typeof res.read !== 'function'
    ) {
      throw new ValdevraAiError('INVALID_CONFIG', 'MCP resource entry requires definition.uri and read()');
    }
    resources.set(res.definition.uri, res);
  }

  const prompts = new Map<string, McpServerPromptEntry>();
  for (const prompt of config.prompts ?? []) {
    if (
      !isPlainObject(prompt) ||
      !isPlainObject(prompt.definition) ||
      typeof prompt.definition.name !== 'string' ||
      !prompt.definition.name ||
      typeof prompt.get !== 'function'
    ) {
      throw new ValdevraAiError('INVALID_CONFIG', 'MCP prompt entry requires definition.name and get()');
    }
    prompts.set(prompt.definition.name, prompt);
  }

  const defaultPerms = extractProtocolPermissions(config.defaultGrantedPermissions);

  const capabilities: McpServerCapabilities = {
    tools: { listChanged: false },
    ...(resources.size > 0 ? { resources: { listChanged: false } } : {}),
    ...(prompts.size > 0 ? { prompts: { listChanged: false } } : {}),
  };

  async function resolveTools(auth?: McpAuthContext): Promise<Map<string, AiTool<any, any>>> {
    const merged = new Map<string, AiTool<any, any>>(staticTools);
    const partialCtx: Partial<AiToolContext> | undefined = auth
      ? {
          actorId: auth.actorId,
          grantedPermissions: new Set(extractProtocolPermissions(auth.grantedPermissions)),
        }
      : undefined;
    for (const ts of toolsets) {
      const list = await ts.getTools(partialCtx);
      if (!Array.isArray(list)) continue;
      for (const tool of list) {
        if (tool && typeof tool === 'object' && typeof tool.name === 'string') {
          merged.set(tool.name, tool);
        }
      }
    }
    return merged;
  }

  async function handleJsonRpc(
    rawRequest: unknown,
    auth?: McpAuthContext
  ): Promise<McpJsonRpcResponse | null> {
    if (!isPlainObject(rawRequest)) {
      return makeRpcError(null, -32600, 'Invalid JSON-RPC request object');
    }

    const req = sanitizeJsonValue(rawRequest);
    const hasId = req.id !== undefined && req.id !== null;
    const id: JsonRpcId =
      typeof req.id === 'string' || typeof req.id === 'number' ? req.id : null;

    if (req.jsonrpc !== '2.0' || typeof req.method !== 'string' || req.method.length === 0) {
      return makeRpcError(id, -32600, 'Invalid JSON-RPC 2.0 request envelope');
    }

    const method = req.method;
    const params = isPlainObject(req.params) ? req.params : {};

    // Notifications (no id) require no response
    if (!hasId && method.startsWith('notifications/')) {
      return null;
    }

    try {
      switch (method) {
        case 'initialize': {
          const requestedVersion =
            typeof params.protocolVersion === 'string' ? params.protocolVersion : MCP_PROTOCOL_VERSION;
          const negotiated =
            requestedVersion === '2024-11-05' || requestedVersion === MCP_PROTOCOL_VERSION
              ? requestedVersion
              : MCP_PROTOCOL_VERSION;
          return makeRpcSuccess(id, {
            protocolVersion: negotiated,
            capabilities,
            serverInfo,
          } satisfies McpInitializeResult);
        }

        case 'ping':
          return makeRpcSuccess(id, {});

        case 'tools/list': {
          const map = await resolveTools(auth);
          const list: McpToolDefinition[] = [...map.values()].map((tool) => {
            const decl = tool.toDeclaration();
            return {
              name: decl.name,
              description: decl.description,
              inputSchema: decl.parametersJsonSchema,
            };
          });
          return makeRpcSuccess(id, { tools: list });
        }

        case 'tools/call': {
          const name = typeof params.name === 'string' ? params.name : '';
          if (!name) {
            return makeRpcError(id, -32602, 'tools/call requires string "name" parameter');
          }
          const map = await resolveTools(auth);
          const tool = map.get(name);
          if (!tool) {
            return makeRpcError(id, -32602, `Tool "${name}" not found`);
          }

          const rawArgs = isPlainObject(params.arguments) ? params.arguments : {};

          const perms = new Set<string>([
            ...defaultPerms,
            ...extractProtocolPermissions(auth?.grantedPermissions),
          ]);

          const invocation = createInvocationContext({
            appName: serverInfo.name,
            agentName: `mcp:${serverInfo.name}`,
            actorId: auth?.actorId,
            grantedPermissions: perms,
            secrets: config.secrets,
            signal: auth?.signal,
          });

          const toolCtx: AiToolContext = {
            invocationId: invocation.invocationId,
            callId: typeof id === 'string' ? id : `mcp_${Date.now().toString(36)}`,
            agentName: `mcp:${serverInfo.name}`,
            signal: invocation.signal,
            actorId: invocation.actorId,
            grantedPermissions: invocation.grantedPermissions,
            invocation,
            assertPermission(permission) {
              if (!invocation.grantedPermissions.has(permission)) {
                throw new ValdevraAiError(
                  'TOOL_PERMISSION_DENIED',
                  `Missing permission "${permission}" for MCP tool "${name}"`
                );
              }
            },
            getState: <T = unknown>(key: string) => invocation.state.get<T>(key),
            setState: (key, value) => invocation.state.set(key, value),
            reportProgress: () => {},
            requestApproval: (reason) => {
              throw new ValdevraAiError(
                'APPROVAL_REQUIRED',
                reason ?? `Tool "${name}" requires interactive approval`
              );
            },
          };

          try {
            const validatedInput = await tool.validateInput(rawArgs);
            if (invocation.signal.aborted) {
              throw new ValdevraAiError('CANCELLED', `MCP tool "${name}" cancelled before execution`);
            }
            const runPromise = Promise.resolve().then(() => tool.run(validatedInput, toolCtx));
            const rawResult = await (async () => {
              const timeoutMs = tool.timeoutMs;
              const hasTimeout = timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0;
              const safeTimeoutMs = hasTimeout ? sanitizeSafeTimeoutMs(timeoutMs, 1, 1) : 0;
              return await new Promise<unknown>((resolve, reject) => {
                let settled = false;
                let timer: ReturnType<typeof setTimeout> | undefined;
                let unbindAbort: (() => void) | undefined;
                const cleanup = () => {
                  if (timer !== undefined) clearTimeout(timer);
                  unbindAbort?.();
                  unbindAbort = undefined;
                };
                const onAbort = () => {
                  if (settled) return;
                  settled = true;
                  cleanup();
                  reject(new ValdevraAiError('CANCELLED', `MCP tool "${name}" execution cancelled`));
                };
                unbindAbort = bindAbortSignal(invocation.signal, onAbort);
                if (settled) return;
                if (hasTimeout) {
                  timer = setTimeout(() => {
                    if (settled) return;
                    settled = true;
                    cleanup();
                    reject(
                      new ValdevraAiError(
                        'TIMEOUT',
                        `MCP tool "${name}" timed out after ${safeTimeoutMs}ms`,
                        { retryable: true }
                      )
                    );
                  }, safeTimeoutMs);
                }
                runPromise.then(
                  (res) => {
                    if (settled) return;
                    settled = true;
                    cleanup();
                    resolve(res);
                  },
                  (err) => {
                    if (settled) return;
                    settled = true;
                    cleanup();
                    reject(err);
                  }
                );
              });
            })();
            const validatedResult = await tool.validateOutput(rawResult);
            const formatted = serializeToolOutputToMcpParts(validatedResult);
            return makeRpcSuccess(id, {
              ...formatted,
              isError: false,
            } satisfies McpToolCallResult);
          } catch (err) {
            const message = invocation.redactText(
              formatAiErrorMessage(err)
            );
            return makeRpcSuccess(id, {
              content: [{ type: 'text', text: message }],
              isError: true,
            } satisfies McpToolCallResult);
          } finally {
            if (tool.cleanup) {
              try {
                await tool.cleanup(toolCtx);
              } catch {
                // Deterministic tool cleanup must not mask primary outcome
              }
            }
          }
        }

        case 'resources/list': {
          return makeRpcSuccess(id, {
            resources: [...resources.values()].map((entry) => entry.definition),
          });
        }

        case 'resources/read': {
          const uri = typeof params.uri === 'string' ? params.uri : '';
          if (!uri) {
            return makeRpcError(id, -32602, 'resources/read requires string "uri" parameter');
          }
          const entry = resources.get(uri);
          if (!entry) {
            return makeRpcError(id, -32602, `Resource "${uri}" not found`);
          }
          const content = await entry.read(uri, auth);
          return makeRpcSuccess(id, { contents: [content] });
        }

        case 'prompts/list': {
          return makeRpcSuccess(id, {
            prompts: [...prompts.values()].map((entry) => entry.definition),
          });
        }

        case 'prompts/get': {
          const name = typeof params.name === 'string' ? params.name : '';
          if (!name) {
            return makeRpcError(id, -32602, 'prompts/get requires string "name" parameter');
          }
          const entry = prompts.get(name);
          if (!entry) {
            return makeRpcError(id, -32602, `Prompt "${name}" not found`);
          }
          const rawArgs = isPlainObject(params.arguments) ? params.arguments : {};
          const stringArgs: Record<string, string> = {};
          for (const [k, v] of Object.entries(rawArgs)) {
            if (UNSAFE_PROMPT_KEYS.has(k)) continue;
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              setOwn(stringArgs, k, String(v));
            } else if (v === null || v === undefined) {
              setOwn(stringArgs, k, '');
            }
          }
          const result = await entry.get(stringArgs, auth);
          return makeRpcSuccess(id, result);
        }

        default:
          return makeRpcError(id, -32601, `Method "${method}" not found`);
      }
    } catch (err) {
      const msg = formatAiErrorMessage(err);
      return makeRpcError(id, -32603, msg);
    }
  }

  function createFetchHandler(options: McpServerFetchOptions = {}) {
    const safeOptions = isPlainObject(options) ? options : {};
    const targetPath =
      typeof safeOptions.path === 'string' && safeOptions.path ? safeOptions.path : '/mcp';
    const maxBodyBytes =
      typeof safeOptions.maxBodyBytes === 'number' &&
      Number.isFinite(safeOptions.maxBodyBytes) &&
      safeOptions.maxBodyBytes > 0
        ? Math.floor(safeOptions.maxBodyBytes)
        : 1_048_576;
    const activeSessions = new Set<string>();
    const maxSessions = 1_000;

    return async function handleMcpRequest(request: Request): Promise<Response> {
      let url: URL;
      try {
        url = new URL(request.url, 'http://localhost');
      } catch {
        return new Response(JSON.stringify({ error: 'Invalid request URL' }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      if (url.pathname !== targetPath) {
        return new Response(JSON.stringify({ error: 'Not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      let auth: McpAuthContext | undefined;
      if (typeof safeOptions.verifyAuth === 'function') {
        let verified: McpAuthContext | null | undefined;
        try {
          verified = await safeOptions.verifyAuth(request);
        } catch {
          return new Response(JSON.stringify({ error: 'Authentication verification failed' }), {
            status: 500,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
        if (!verified) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
        auth = verified;
      }

      const method = typeof request.method === 'string' ? request.method.toUpperCase() : '';
      if (method === 'DELETE') {
        const sid = typeof request.headers?.get === 'function' ? request.headers.get('mcp-session-id') : null;
        if (sid !== null && !isSafeMcpSessionId(sid)) {
          return new Response(JSON.stringify(makeRpcError(null, -32600, 'Invalid mcp-session-id header')), {
            status: 400,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
        if (sid) activeSessions.delete(sid);
        return new Response(null, { status: 204 });
      }

      if (method !== 'POST') {
        return new Response(JSON.stringify({ error: 'Method not allowed' }), {
          status: 405,
          headers: {
            allow: 'POST, DELETE',
            'content-type': 'application/json; charset=utf-8',
          },
        });
      }

      let bodyText = '';
      try {
        bodyText = await readBoundedText(request, maxBodyBytes, 'MCP request');
      } catch (err) {
        if (err instanceof ProtocolBodyLimitError) {
          return new Response(JSON.stringify(makeRpcError(null, -32600, 'Payload too large')), {
            status: 413,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
        return new Response(JSON.stringify(makeRpcError(null, -32700, 'Failed to read request body')), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      let parsed: unknown;
      try {
        parsed = sanitizeJsonValue(JSON.parse(bodyText));
      } catch {
        return new Response(JSON.stringify(makeRpcError(null, -32700, 'Parse error')), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      const incomingSessionId =
        typeof request.headers?.get === 'function' ? request.headers.get('mcp-session-id') : null;
      if (incomingSessionId !== null && !isSafeMcpSessionId(incomingSessionId)) {
        return new Response(JSON.stringify(makeRpcError(null, -32600, 'Invalid mcp-session-id header')), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      let sessionId = incomingSessionId ?? undefined;
      if (isPlainObject(parsed) && parsed.method === 'initialize' && !sessionId) {
        if (activeSessions.size >= maxSessions) {
          const oldest = activeSessions.values().next().value;
          if (oldest) activeSessions.delete(oldest);
        }
        sessionId = globalThis.crypto.randomUUID();
        activeSessions.add(sessionId);
      }

      const responseObj = await handleJsonRpc(parsed, auth);
      if (responseObj === null) {
        return new Response(null, {
          status: 202,
          headers: sessionId ? { 'mcp-session-id': sessionId } : {},
        });
      }

      if (responseObj.error && !safeOptions.exposeErrors && responseObj.error.code === -32603) {
        responseObj.error = {
          code: -32603,
          message: 'Internal MCP server error',
        };
      }

      let serialized: string;
      try {
        serialized = JSON.stringify(responseObj);
      } catch {
        return new Response(
          JSON.stringify(makeRpcError(responseObj.id ?? null, -32603, 'Failed to serialize MCP response')),
          {
            status: 500,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
            },
          }
        );
      }

      return new Response(serialized, {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
        },
      });
    };
  }

  async function close(): Promise<void> {
    for (const ts of toolsets) {
      if (ts.close) {
        await ts.close();
      }
    }
  }

  return {
    serverInfo,
    capabilities,
    handleJsonRpc,
    createFetchHandler,
    close,
  };
}

export function createInMemoryMcpTransport(
  server: McpServer,
  auth?: McpAuthContext
): McpClientTransport {
  if (!isPlainObject(server) || typeof server.handleJsonRpc !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'createInMemoryMcpTransport requires a valid McpServer');
  }
  let closed = false;
  return {
    sessionId: 'in-memory',
    async send(request) {
      if (closed) {
        throw new ValdevraAiError('CANCELLED', 'MCP transport is closed');
      }
      const res = await server.handleJsonRpc(request, auth);
      return res ?? undefined;
    },
    async close() {
      closed = true;
      await server.close();
    },
  };
}

export interface StreamableHttpMcpTransportOptions extends ProtocolUrlValidationOptions {
  url: string;
  headers?: Record<string, string>;
  getHeaders?: () => Promise<Record<string, string>> | Record<string, string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

export function createStreamableHttpMcpTransport(
  options: StreamableHttpMcpTransportOptions
): McpClientTransport {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'Streamable HTTP MCP transport options must be a plain object');
  }
  if (options.getHeaders !== undefined && typeof options.getHeaders !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'MCP transport getHeaders must be a function');
  }
  const validatedUrl = validateProtocolUrl(options.url, options).toString();
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'Global fetch is unavailable for MCP HTTP transport');
  }

  const baseHeaders = isPlainObject(options.headers) ? options.headers : {};
  let sessionId: string | undefined;
  let closed = false;

  return {
    get sessionId() {
      return sessionId;
    },

    async send(request, callOpts) {
      if (closed) {
        throw new ValdevraAiError('CANCELLED', 'MCP HTTP transport is closed');
      }
      if (!isPlainObject(request)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'MCP JSON-RPC request must be a plain object');
      }

      const rawDynHeaders = options.getHeaders ? await options.getHeaders() : {};
      const dynamicHeaders = isPlainObject(rawDynHeaders) ? rawDynHeaders : {};
      const headers = sanitizeProtocolHeaders({
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        ...baseHeaders,
        ...dynamicHeaders,
        ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
      } as Record<string, string>);

      let serializedBody: string;
      try {
        const rawBody = JSON.stringify(request);
        if (typeof rawBody !== 'string') {
          throw new Error('Request serialized to non-string');
        }
        serializedBody = rawBody;
      } catch (err) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Failed to serialize MCP JSON-RPC request: ${formatAiErrorMessage(err)}`
        );
      }

      const { signal, dispose } = combineAbortSignals(
        callOpts?.signal,
        options.timeoutMs ?? 30_000
      );

      try {
        const res = await fetchProtocolWithRedirects(
          fetchFn,
          validatedUrl,
          {
            method: 'POST',
            headers,
            body: serializedBody,
            signal,
          },
          options
        );

        const returnedSid = typeof res.headers?.get === 'function' ? res.headers.get('mcp-session-id') : null;
        if (returnedSid !== null) {
          if (!isSafeMcpSessionId(returnedSid)) {
            throw new ValdevraAiError(
              'TOOL_EXECUTION_ERROR',
              'MCP server returned invalid mcp-session-id header'
            );
          }
          sessionId = returnedSid;
        }

        if (res.status === 202 || res.status === 204 || res.status === 205) {
          return undefined;
        }

        if (!res.ok) {
          const text = await readBoundedText(res, options.maxResponseBytes).catch(() => '');
          throw new ValdevraAiError(
            'TOOL_EXECUTION_ERROR',
            `MCP HTTP error ${res.status}: ${text || res.statusText}`,
            { retryable: res.status >= 500 || res.status === 429 }
          );
        }

        const contentType = (
          (typeof res.headers?.get === 'function' ? res.headers.get('content-type') : null) ?? ''
        ).toLowerCase();
        if (contentType.includes('text/event-stream')) {
          let lastMatching: McpJsonRpcResponse | undefined;
          for await (const frame of parseSseStream(res.body, {
            signal,
            ...(options.maxResponseBytes !== undefined ? { maxBufferBytes: options.maxResponseBytes } : {}),
          })) {
            if (!frame.data.trim()) continue;
            let parsed: McpJsonRpcResponse;
            try {
              const raw = JSON.parse(frame.data) as unknown;
              if (!isPlainObject(raw)) {
                throw new Error('Expected JSON-RPC object');
              }
              parsed = sanitizeJsonValue(raw) as unknown as McpJsonRpcResponse;
            } catch (err) {
              throw new ValdevraAiError(
                'TOOL_EXECUTION_ERROR',
                `Malformed JSON-RPC SSE frame from MCP server: ${formatAiErrorMessage(err)}`
              );
            }
            if (request.id !== undefined && parsed.id === request.id) {
              return parsed;
            }
            lastMatching = parsed;
          }
          return lastMatching;
        }

        const text = await readBoundedText(res, options.maxResponseBytes);
        if (!text.trim()) return undefined;
        try {
          const raw = JSON.parse(text) as unknown;
          if (!isPlainObject(raw)) {
            throw new Error('Expected JSON-RPC object');
          }
          return sanitizeJsonValue(raw) as unknown as McpJsonRpcResponse;
        } catch (err) {
          throw new ValdevraAiError(
            'TOOL_EXECUTION_ERROR',
            `Malformed JSON-RPC response from MCP server: ${formatAiErrorMessage(err)}`
          );
        }
      } finally {
        dispose();
      }
    },

    async close() {
      if (closed) return;
      closed = true;
      if (sessionId) {
        const { signal, dispose } = combineAbortSignals(
          undefined,
          Math.min(options.timeoutMs ?? 30_000, 10_000)
        );
        try {
          const rawDynHeaders = options.getHeaders ? await options.getHeaders() : {};
          const dynamicHeaders = isPlainObject(rawDynHeaders) ? rawDynHeaders : {};
          await fetchProtocolWithRedirects(
            fetchFn,
            validatedUrl,
            {
              method: 'DELETE',
              headers: sanitizeProtocolHeaders({
                ...baseHeaders,
                ...dynamicHeaders,
                'mcp-session-id': sessionId,
              } as Record<string, string>),
              signal,
            },
            options
          );
        } catch {
          // Best-effort session termination
        } finally {
          dispose();
        }
      }
    },
  };
}

export interface McpClientConfig {
  transport: McpClientTransport;
  clientInfo?: { name: string; version: string };
}

export interface McpToolsetOptions {
  id?: string;
  prefix?: string;
  filter?: (tool: McpToolDefinition) => boolean;
  requiredPermissions?: string[];
  timeoutMs?: number;
}

export interface McpClient {
  readonly initialized: boolean;
  readonly serverInfo?: McpServerInfo;
  readonly capabilities?: McpServerCapabilities;
  initialize(options?: { signal?: AbortSignal }): Promise<McpInitializeResult>;
  listTools(options?: { signal?: AbortSignal }): Promise<McpToolDefinition[]>;
  callTool(
    name: string,
    args?: Record<string, unknown>,
    options?: { signal?: AbortSignal }
  ): Promise<McpToolCallResult>;
  listResources(options?: { signal?: AbortSignal }): Promise<McpResourceDefinition[]>;
  readResource(uri: string, options?: { signal?: AbortSignal }): Promise<McpResourceContent[]>;
  listPrompts(options?: { signal?: AbortSignal }): Promise<McpPromptDefinition[]>;
  getPrompt(
    name: string,
    args?: Record<string, string>,
    options?: { signal?: AbortSignal }
  ): Promise<{ description?: string; messages: McpPromptMessage[] }>;
  toToolset(options?: McpToolsetOptions): AiToolset;
  close(): Promise<void>;
}

function normalizeMcpResultOutput(result: McpToolCallResult): unknown {
  if (!result || typeof result !== 'object') {
    return null;
  }
  const content = Array.isArray(result.content)
    ? result.content.filter((part): part is NonNullable<typeof part> => Boolean(part && typeof part === 'object'))
    : [];
  if (result.isError) {
    const errText = content
      .map((part) =>
        typeof part.text === 'string'
          ? part.text
          : typeof part.resource?.text === 'string'
            ? part.resource.text
            : ''
      )
      .filter(Boolean)
      .join('\n');
    throw new ValdevraAiError(
      'TOOL_EXECUTION_ERROR',
      errText || 'MCP tool returned an error result'
    );
  }
  if (result.structuredContent !== undefined) {
    return result.structuredContent;
  }
  if (content.length === 1 && content[0].type === 'text') {
    const text = typeof content[0].text === 'string' ? content[0].text : '';
    try {
      return sanitizeJsonValue(JSON.parse(text)) as unknown;
    } catch {
      return text;
    }
  }
  return content;
}

export function createMcpClient(config: McpClientConfig): McpClient {
  if (!isPlainObject(config) || !isPlainObject(config.transport) || typeof config.transport.send !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'createMcpClient requires a valid transport with send()');
  }
  let nextId = 1;
  let initialized = false;
  let serverInfo: McpServerInfo | undefined;
  let capabilities: McpServerCapabilities | undefined;

  async function request<T>(
    method: string,
    params?: Record<string, unknown>,
    options?: { signal?: AbortSignal }
  ): Promise<T> {
    const id = nextId++;
    const response = await config.transport.send(
      {
        jsonrpc: '2.0',
        id,
        method,
        ...(params ? { params } : {}),
      },
      options
    );
    if (!response) {
      throw new ValdevraAiError('TOOL_EXECUTION_ERROR', `MCP method "${method}" received empty response`);
    }
    if (response.error) {
      const errObj =
        typeof response.error === 'object' && response.error !== null
          ? response.error
          : undefined;
      const errCode =
        typeof errObj?.code === 'number' && Number.isFinite(errObj.code) ? errObj.code : -32000;
      const errMessage =
        typeof errObj?.message === 'string' && errObj.message ? errObj.message : 'MCP error';
      throw new ValdevraAiError(
        'TOOL_EXECUTION_ERROR',
        `MCP error (${errCode}): ${errMessage}`,
        { cause: errObj?.data }
      );
    }
    return response.result as T;
  }

  async function notify(method: string, params?: Record<string, unknown>): Promise<void> {
    await config.transport.send({
      jsonrpc: '2.0',
      method,
      ...(params ? { params } : {}),
    });
  }

  async function ensureInitialized(options?: { signal?: AbortSignal }): Promise<void> {
    if (!initialized) {
      await client.initialize(options);
    }
  }

  const client: McpClient = {
    get initialized() {
      return initialized;
    },
    get serverInfo() {
      return serverInfo;
    },
    get capabilities() {
      return capabilities;
    },

    async initialize(options) {
      const result = await request<McpInitializeResult>(
        'initialize',
        {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: config.clientInfo ?? { name: 'valdevra-mcp-client', version: '1.0.0' },
        },
        options
      );
      if (isPlainObject(result)) {
        serverInfo = isPlainObject(result.serverInfo) ? (result.serverInfo as unknown as McpServerInfo) : undefined;
        capabilities = isPlainObject(result.capabilities) ? (result.capabilities as unknown as McpServerCapabilities) : undefined;
      }
      initialized = true;
      await notify('notifications/initialized');
      return result;
    },

    async listTools(options) {
      await ensureInitialized(options);
      const res = await request<{ tools?: unknown }>('tools/list', {}, options);
      return isPlainObject(res) && Array.isArray(res.tools)
        ? res.tools.filter(
            (t): t is McpToolDefinition =>
              isPlainObject(t) && typeof t.name === 'string' && Boolean(t.name)
          )
        : [];
    },

    async callTool(name, args = {}, options) {
      if (typeof name !== 'string' || !name) {
        throw new ValdevraAiError('INVALID_CONFIG', 'callTool requires a non-empty tool name');
      }
      await ensureInitialized(options);
      const safeArgs = isPlainObject(args) ? sanitizeJsonValue(args) : {};
      return request<McpToolCallResult>(
        'tools/call',
        { name, arguments: safeArgs },
        options
      );
    },

    async listResources(options) {
      await ensureInitialized(options);
      const res = await request<{ resources?: unknown }>('resources/list', {}, options);
      return isPlainObject(res) && Array.isArray(res.resources)
        ? res.resources.filter(
            (r): r is McpResourceDefinition =>
              isPlainObject(r) && typeof r.uri === 'string' && Boolean(r.uri)
          )
        : [];
    },

    async readResource(uri, options) {
      if (typeof uri !== 'string' || !uri) {
        throw new ValdevraAiError('INVALID_CONFIG', 'readResource requires a non-empty uri');
      }
      await ensureInitialized(options);
      const res = await request<{ contents?: unknown }>(
        'resources/read',
        { uri },
        options
      );
      return isPlainObject(res) && Array.isArray(res.contents)
        ? res.contents.filter((c): c is McpResourceContent => isPlainObject(c))
        : [];
    },

    async listPrompts(options) {
      await ensureInitialized(options);
      const res = await request<{ prompts?: unknown }>('prompts/list', {}, options);
      return isPlainObject(res) && Array.isArray(res.prompts)
        ? res.prompts.filter(
            (p): p is McpPromptDefinition =>
              isPlainObject(p) && typeof p.name === 'string' && Boolean(p.name)
          )
        : [];
    },

    async getPrompt(name, args = {}, options) {
      if (typeof name !== 'string' || !name) {
        throw new ValdevraAiError('INVALID_CONFIG', 'getPrompt requires a non-empty prompt name');
      }
      await ensureInitialized(options);
      const safeArgs = isPlainObject(args) ? sanitizeJsonValue(args) : {};
      const res = await request<{ description?: unknown; messages?: unknown }>(
        'prompts/get',
        { name, arguments: safeArgs },
        options
      );
      if (!isPlainObject(res)) {
        return { messages: [] };
      }
      return {
        ...(typeof res.description === 'string' ? { description: res.description } : {}),
        messages: Array.isArray(res.messages)
          ? res.messages.filter((m): m is McpPromptMessage => isPlainObject(m))
          : [],
      };
    },

    toToolset(options = {}) {
      const safeOptions = isPlainObject(options) ? options : {};
      const prefix = typeof safeOptions.prefix === 'string' ? safeOptions.prefix : '';
      const filterFn = typeof safeOptions.filter === 'function' ? safeOptions.filter : undefined;
      const requiredPermissions = Array.isArray(safeOptions.requiredPermissions)
        ? safeOptions.requiredPermissions.filter((p): p is string => typeof p === 'string' && p.length > 0)
        : undefined;
      return {
        id:
          typeof safeOptions.id === 'string' && safeOptions.id
            ? safeOptions.id
            : `mcp:${serverInfo?.name ?? 'remote'}`,
        async getTools() {
          const defs = await client.listTools();
          const out: AiTool[] = [];
          for (const def of defs) {
            if (filterFn && !filterFn(def)) continue;
            out.push(
              defineTool({
                name: `${prefix}${def.name}`,
                description:
                  (typeof def.description === 'string' ? def.description.trim() : '') ||
                  `MCP tool ${def.name}`,
                parametersJsonSchema: isPlainObject(def.inputSchema)
                  ? def.inputSchema
                  : { type: 'object', properties: {} },
                requiredPermissions,
                timeoutMs: typeof safeOptions.timeoutMs === 'number' ? safeOptions.timeoutMs : undefined,
                async execute(input, toolCtx) {
                  const res = await client.callTool(def.name, input, { signal: toolCtx.signal });
                  return normalizeMcpResultOutput(res);
                },
              })
            );
          }
          return out;
        },
        async close() {
          await client.close();
        },
      };
    },

    async close() {
      initialized = false;
      if (typeof config.transport.close === 'function') {
        await config.transport.close();
      }
    },
  };

  return client;
}

export function createMcpToolset(
  options: McpClientConfig & McpToolsetOptions
): AiToolset {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createMcpToolset options must be a plain object');
  }
  const client = createMcpClient({
    transport: options.transport,
    clientInfo: options.clientInfo,
  });
  return client.toToolset({
    id: options.id,
    prefix: options.prefix,
    filter: options.filter,
    requiredPermissions: options.requiredPermissions,
    timeoutMs: options.timeoutMs,
  });
}
