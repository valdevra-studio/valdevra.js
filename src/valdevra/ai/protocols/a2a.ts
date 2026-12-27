import { utf8 } from '../../runtimeInternals.ts';
import { BaseAgent, type AiAgent, type AiAgentPlugin, type AiGuardrail } from '../agents.ts';
import { createInvocationContext, type AiInvocationContext } from '../context.ts';
import { createAiEvent, extractEventText, type AiEvent } from '../events.ts';
import { parseSseStream } from '../models/sse.ts';
import {
  ValdevraAiError,
  type AiMessage,
  type AiPart,
} from '../types.ts';
import {
  ProtocolBodyLimitError,
  combineAbortSignals,
  fetchProtocolWithRedirects,
  readBoundedText,
  sanitizeJsonValue,
  sanitizeProtocolHeaders,
  validateProtocolUrl,
  type ProtocolUrlValidationOptions,
} from './security.ts';

export type A2aTaskState =
  | 'submitted'
  | 'working'
  | 'input-required'
  | 'completed'
  | 'failed'
  | 'canceled'
  | 'rejected';

export interface A2aTextPart {
  kind: 'text';
  text: string;
}

export interface A2aDataPart {
  kind: 'data';
  data: Record<string, unknown>;
}

export interface A2aFilePart {
  kind: 'file';
  file: {
    name?: string;
    mimeType?: string;
    bytes?: string;
    uri?: string;
  };
}

export type A2aPart = A2aTextPart | A2aDataPart | A2aFilePart;

export interface A2aMessage {
  kind?: 'message';
  messageId?: string;
  role: 'user' | 'agent';
  parts: A2aPart[];
  contextId?: string;
  taskId?: string;
  metadata?: Record<string, unknown>;
}

export interface A2aArtifact {
  artifactId: string;
  name?: string;
  parts: A2aPart[];
  metadata?: Record<string, unknown>;
}

export interface A2aTaskStatus {
  state: A2aTaskState;
  message?: A2aMessage;
  timestamp: string;
}

export interface A2aTask {
  kind: 'task';
  id: string;
  contextId: string;
  status: A2aTaskStatus;
  artifacts?: A2aArtifact[];
  history?: A2aMessage[];
  metadata?: Record<string, unknown>;
}

export interface A2aAgentSkill {
  id: string;
  name: string;
  description: string;
  tags?: string[];
  examples?: string[];
}

export interface A2aAgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  protocolVersion: string;
  capabilities: {
    streaming: boolean;
    pushNotifications: boolean;
    stateTransitionHistory: boolean;
  };
  defaultInputModes: string[];
  defaultOutputModes: string[];
  skills: A2aAgentSkill[];
  securitySchemes?: Record<string, unknown>;
}

export interface A2aJsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number;
  method: string;
  params?: Record<string, unknown>;
}

export interface A2aJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface A2aStreamStatusEvent {
  kind: 'status-update';
  taskId: string;
  contextId: string;
  status: A2aTaskStatus;
  final: boolean;
}

export interface A2aStreamArtifactEvent {
  kind: 'artifact-update';
  taskId: string;
  contextId: string;
  artifact: A2aArtifact;
}

export type A2aStreamEvent = A2aStreamStatusEvent | A2aStreamArtifactEvent;

export interface AiProtocolRunnerLike {
  readonly agent: AiAgent;
  runAsync(input: {
    userId: string;
    sessionId?: string;
    message: AiMessage | string;
    actorId?: string;
    grantedPermissions?: Iterable<string>;
    runConfig?: { signal?: AbortSignal };
  }): AsyncIterable<AiEvent>;
}

export interface A2aAuthContext {
  userId?: string;
  actorId?: string;
  grantedPermissions?: Iterable<string>;
}

export interface A2aServerConfig {
  name?: string;
  description?: string;
  version?: string;
  url?: string;
  skills?: A2aAgentSkill[];
  agent?: AiAgent;
  runner?: AiProtocolRunnerLike;
  defaultUserId?: string;
  securitySchemes?: Record<string, unknown>;
}

export interface A2aServerFetchOptions {
  rpcPath?: string;
  maxBodyBytes?: number;
  exposeErrors?: boolean;
  verifyAuth?: (request: Request) => Promise<A2aAuthContext | null> | A2aAuthContext | null;
}

export interface A2aServer {
  getAgentCard(baseUrl?: string): A2aAgentCard;
  getTask(taskId: string): A2aTask | undefined;
  handleJsonRpc(
    rawRequest: unknown,
    auth?: A2aAuthContext,
    exposeErrors?: boolean
  ): Promise<A2aJsonRpcResponse>;
  handleStreamJsonRpc(
    rawRequest: unknown,
    auth?: A2aAuthContext,
    signal?: AbortSignal,
    exposeErrors?: boolean
  ): AsyncIterable<A2aJsonRpcResponse>;
  createFetchHandler(options?: A2aServerFetchOptions): (request: Request) => Promise<Response>;
}

export function a2aMessageToAiMessage(msg: A2aMessage): AiMessage {
  const parts: AiPart[] = [];
  const rawParts = Array.isArray(msg?.parts) ? msg.parts : [];
  for (const part of rawParts) {
    if (!part || typeof part !== 'object') continue;
    if (part.kind === 'text' && typeof part.text === 'string') {
      parts.push({ type: 'text', text: part.text });
    } else if (part.kind === 'data') {
      parts.push({ type: 'text', text: JSON.stringify(part.data) });
    } else if (part.kind === 'file' && part.file && typeof part.file === 'object' && !Array.isArray(part.file)) {
      const mimeType = typeof part.file.mimeType === 'string' && part.file.mimeType
        ? part.file.mimeType
        : 'application/octet-stream';
      const name = typeof part.file.name === 'string' ? part.file.name : undefined;
      if (typeof part.file.bytes === 'string' && part.file.bytes) {
        parts.push({
          type: 'inlineData',
          mimeType,
          dataBase64: part.file.bytes,
          name,
        });
      } else if (typeof part.file.uri === 'string' && part.file.uri) {
        parts.push({
          type: 'fileData',
          mimeType,
          fileUri: part.file.uri,
          name,
        });
      }
    }
  }
  if (parts.length === 0) {
    parts.push({ type: 'text', text: '' });
  }
  return {
    role: msg.role === 'agent' ? 'assistant' : 'user',
    parts,
    metadata: msg.metadata,
  };
}

export function aiMessageToA2aMessage(
  msg: AiMessage,
  extra: { messageId?: string; contextId?: string; taskId?: string } = {}
): A2aMessage {
  const parts: A2aPart[] = [];
  for (const part of msg.parts) {
    if (part.type === 'text') {
      parts.push({ kind: 'text', text: part.text });
    } else if (part.type === 'inlineData') {
      parts.push({
        kind: 'file',
        file: {
          name: part.name,
          mimeType: part.mimeType,
          bytes: part.dataBase64,
        },
      });
    } else if (part.type === 'fileData') {
      parts.push({
        kind: 'file',
        file: {
          name: part.name,
          mimeType: part.mimeType,
          uri: part.fileUri,
        },
      });
    } else if (part.type === 'toolResult') {
      parts.push({
        kind: 'data',
        data: { toolName: part.name, callId: part.callId, output: part.output },
      });
    }
  }
  if (parts.length === 0) {
    parts.push({ kind: 'text', text: '' });
  }
  return {
    kind: 'message',
    messageId: extra.messageId ?? globalThis.crypto.randomUUID(),
    role: msg.role === 'user' ? 'user' : 'agent',
    parts,
    ...(extra.contextId ? { contextId: extra.contextId } : {}),
    ...(extra.taskId ? { taskId: extra.taskId } : {}),
  };
}

function makeA2aRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): A2aJsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  };
}

export function createA2aServer(config: A2aServerConfig): A2aServer {
  const targetAgent = config.runner?.agent ?? config.agent;
  if (!targetAgent) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createA2aServer requires either agent or runner');
  }

  const cardName = config.name ?? targetAgent.name;
  const cardDesc = config.description ?? (targetAgent.description || `A2A agent ${targetAgent.name}`);
  const cardVersion = config.version ?? '1.0.0';
  const defaultUrl = config.url ?? 'http://localhost:3000/a2a';

  const tasks = new Map<string, A2aTask>();
  const maxTasks = 1_000;
  const activeControllers = new Map<string, AbortController>();

  function storeTask(task: A2aTask): void {
    if (!tasks.has(task.id) && tasks.size >= maxTasks) {
      const oldest = tasks.keys().next().value;
      if (oldest) tasks.delete(oldest);
    }
    tasks.set(task.id, task);
  }

  function getAgentCard(baseUrl?: string): A2aAgentCard {
    return {
      name: cardName,
      description: cardDesc,
      url: baseUrl ?? defaultUrl,
      version: cardVersion,
      protocolVersion: '0.2.5',
      capabilities: {
        streaming: true,
        pushNotifications: false,
        stateTransitionHistory: true,
      },
      defaultInputModes: ['text/plain', 'application/json'],
      defaultOutputModes: ['text/plain', 'application/json'],
      skills: config.skills ?? [
        {
          id: targetAgent!.name,
          name: cardName,
          description: cardDesc,
        },
      ],
      ...(config.securitySchemes ? { securitySchemes: config.securitySchemes } : {}),
    };
  }

  async function *executeTaskStream(
    id: string | number,
    params: Record<string, unknown>,
    auth?: A2aAuthContext,
    externalSignal?: AbortSignal,
    exposeErrors = true
  ): AsyncIterable<A2aJsonRpcResponse> {
    const rawMsg = params.message as A2aMessage | undefined;
    if (!rawMsg || typeof rawMsg !== 'object' || !Array.isArray(rawMsg.parts)) {
      yield makeA2aRpcError(id, -32602, 'A2A message/send requires a message object with parts');
      return;
    }

    const taskId =
      typeof params.taskId === 'string' && params.taskId
        ? params.taskId
        : typeof rawMsg.taskId === 'string' && rawMsg.taskId
          ? rawMsg.taskId
          : `task_${globalThis.crypto.randomUUID()}`;
    const contextId =
      typeof params.contextId === 'string' && params.contextId
        ? params.contextId
        : typeof rawMsg.contextId === 'string' && rawMsg.contextId
          ? rawMsg.contextId
          : `ctx_${globalThis.crypto.randomUUID()}`;

    if (activeControllers.has(taskId)) {
      yield makeA2aRpcError(id, -32002, `Task "${taskId}" is already executing`);
      return;
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }
    activeControllers.set(taskId, controller);

    const userMsg: A2aMessage = {
      ...rawMsg,
      kind: 'message',
      role: 'user',
      contextId,
      taskId,
    };

    const task: A2aTask = {
      kind: 'task',
      id: taskId,
      contextId,
      status: { state: 'working', timestamp: new Date().toISOString() },
      artifacts: [],
      history: [userMsg],
    };
    storeTask(task);

    yield {
      jsonrpc: '2.0',
      id,
      result: {
        kind: 'status-update',
        taskId,
        contextId,
        status: task.status,
        final: false,
      } satisfies A2aStreamStatusEvent,
    };

    const aiMsg = a2aMessageToAiMessage(userMsg);
    const userId = auth?.userId ?? config.defaultUserId ?? 'a2a_user';

    try {
      const eventStream: AsyncIterable<AiEvent> = config.runner
        ? config.runner.runAsync({
            userId,
            sessionId: contextId,
            message: aiMsg,
            actorId: auth?.actorId,
            grantedPermissions: auth?.grantedPermissions,
            runConfig: { signal: controller.signal },
          })
        : targetAgent!.runAsync(
            createInvocationContext({
              appName: cardName,
              agentName: targetAgent!.name,
              userId,
              sessionId: contextId,
              actorId: auth?.actorId,
              grantedPermissions: auth?.grantedPermissions,
              signal: controller.signal,
            }),
            aiMsg
          );

      let finalText = '';
      let pendingApproval: Record<string, unknown> | undefined;

      for await (const ev of eventStream) {
        if (controller.signal.aborted) {
          task.status = { state: 'canceled', timestamp: new Date().toISOString() };
          yield {
            jsonrpc: '2.0',
            id,
            result: {
              kind: 'status-update',
              taskId,
              contextId,
              status: task.status,
              final: true,
            } satisfies A2aStreamStatusEvent,
          };
          return;
        }

        if (ev.kind === 'model_delta') {
          const deltaText = extractEventText(ev);
          if (deltaText) {
            finalText += deltaText;
            const artifact: A2aArtifact = {
              artifactId: `art_${ev.id}`,
              parts: [{ kind: 'text', text: deltaText }],
            };
            yield {
              jsonrpc: '2.0',
              id,
              result: {
                kind: 'artifact-update',
                taskId,
                contextId,
                artifact,
              } satisfies A2aStreamArtifactEvent,
            };
          }
        } else if (ev.kind === 'model_response') {
          const text = extractEventText(ev);
          if (text) finalText = text;
        } else if (ev.kind === 'approval_required' && ev.actions.approvalRequest) {
          pendingApproval = {
            requestId: ev.actions.approvalRequest.requestId,
            toolName: ev.actions.approvalRequest.toolName,
            callId: ev.actions.approvalRequest.callId,
            reason: ev.actions.approvalRequest.reason,
          };
        }
      }

      if (pendingApproval) {
        const msg: A2aMessage = {
          kind: 'message',
          messageId: globalThis.crypto.randomUUID(),
          role: 'agent',
          contextId,
          taskId,
          parts: [
            {
              kind: 'text',
              text: String(pendingApproval.reason ?? 'Approval required before execution'),
            },
            { kind: 'data', data: { approvalRequest: pendingApproval } },
          ],
        };
        task.status = {
          state: 'input-required',
          message: msg,
          timestamp: new Date().toISOString(),
        };
        task.metadata = { ...(task.metadata ?? {}), approvalRequest: pendingApproval };
        task.history!.push(msg);
      } else {
        const agentMsg: A2aMessage = {
          kind: 'message',
          messageId: globalThis.crypto.randomUUID(),
          role: 'agent',
          contextId,
          taskId,
          parts: [{ kind: 'text', text: finalText }],
        };
        task.status = {
          state: 'completed',
          message: agentMsg,
          timestamp: new Date().toISOString(),
        };
        task.artifacts = [
          {
            artifactId: `art_${taskId}`,
            parts: [{ kind: 'text', text: finalText }],
          },
        ];
        task.history!.push(agentMsg);
      }

      yield {
        jsonrpc: '2.0',
        id,
        result: {
          kind: 'status-update',
          taskId,
          contextId,
          status: task.status,
          final: true,
        } satisfies A2aStreamStatusEvent,
      };
    } catch (err) {
      const rawErrMsg = err instanceof Error ? err.message : String(err);
      const msgText = exposeErrors ? rawErrMsg : 'Internal A2A server error';
      const errMsg: A2aMessage = {
        kind: 'message',
        messageId: globalThis.crypto.randomUUID(),
        role: 'agent',
        contextId,
        taskId,
        parts: [{ kind: 'text', text: msgText }],
      };
      task.status = {
        state: controller.signal.aborted ? 'canceled' : 'failed',
        message: errMsg,
        timestamp: new Date().toISOString(),
      };
      yield {
        jsonrpc: '2.0',
        id,
        result: {
          kind: 'status-update',
          taskId,
          contextId,
          status: task.status,
          final: true,
        } satisfies A2aStreamStatusEvent,
      };
    } finally {
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
      activeControllers.delete(taskId);
    }
  }

  async function handleJsonRpc(
    rawRequest: unknown,
    auth?: A2aAuthContext,
    exposeErrors = true
  ): Promise<A2aJsonRpcResponse> {
    if (typeof rawRequest !== 'object' || rawRequest === null || Array.isArray(rawRequest)) {
      return makeA2aRpcError(null, -32600, 'Invalid JSON-RPC request');
    }
    const req = sanitizeJsonValue(rawRequest as Record<string, unknown>);
    const id = typeof req.id === 'string' || typeof req.id === 'number' ? req.id : null;
    if (req.jsonrpc !== '2.0' || typeof req.method !== 'string' || id === null) {
      return makeA2aRpcError(id, -32600, 'Invalid JSON-RPC 2.0 request envelope');
    }
    const params =
      req.params && typeof req.params === 'object' && !Array.isArray(req.params)
        ? (req.params as Record<string, unknown>)
        : {};

    if (req.method === 'message/send') {
      let lastTaskId = '';
      for await (const frame of executeTaskStream(id, params, auth, undefined, exposeErrors)) {
        if (frame.error) return frame;
        const ev = frame.result as A2aStreamEvent | undefined;
        if (ev?.taskId) lastTaskId = ev.taskId;
      }
      const task = tasks.get(lastTaskId);
      return { jsonrpc: '2.0', id, result: task };
    }

    if (req.method === 'tasks/get') {
      const taskId = typeof params.id === 'string' ? params.id : '';
      const task = tasks.get(taskId);
      if (!task) {
        return makeA2aRpcError(id, -32001, `Task "${taskId}" not found`);
      }
      return { jsonrpc: '2.0', id, result: task };
    }

    if (req.method === 'tasks/cancel') {
      const taskId = typeof params.id === 'string' ? params.id : '';
      const task = tasks.get(taskId);
      if (!task) {
        return makeA2aRpcError(id, -32001, `Task "${taskId}" not found`);
      }
      if (task.status.state === 'canceled') {
        return { jsonrpc: '2.0', id, result: task };
      }
      if (
        task.status.state === 'completed' ||
        task.status.state === 'failed' ||
        task.status.state === 'rejected'
      ) {
        return makeA2aRpcError(
          id,
          -32002,
          `Task "${taskId}" cannot be canceled from terminal state "${task.status.state}"`
        );
      }
      const ctrl = activeControllers.get(taskId);
      if (ctrl) ctrl.abort();
      task.status = { state: 'canceled', timestamp: new Date().toISOString() };
      return { jsonrpc: '2.0', id, result: task };
    }

    if (req.method === 'agent/authenticatedExtendedCard') {
      return { jsonrpc: '2.0', id, result: getAgentCard() };
    }

    return makeA2aRpcError(id, -32601, `Unsupported A2A method "${req.method}"`);
  }

  async function *handleStreamJsonRpc(
    rawRequest: unknown,
    auth?: A2aAuthContext,
    signal?: AbortSignal,
    exposeErrors = true
  ): AsyncIterable<A2aJsonRpcResponse> {
    if (typeof rawRequest !== 'object' || rawRequest === null || Array.isArray(rawRequest)) {
      yield makeA2aRpcError(null, -32600, 'Invalid JSON-RPC request');
      return;
    }
    const req = sanitizeJsonValue(rawRequest as Record<string, unknown>);
    const id = typeof req.id === 'string' || typeof req.id === 'number' ? req.id : null;
    if (req.jsonrpc !== '2.0' || typeof req.method !== 'string' || id === null) {
      yield makeA2aRpcError(id, -32600, 'Invalid JSON-RPC 2.0 request envelope');
      return;
    }
    const params =
      req.params && typeof req.params === 'object' && !Array.isArray(req.params)
        ? (req.params as Record<string, unknown>)
        : {};

    if (req.method === 'message/stream' || req.method === 'message/send') {
      yield* executeTaskStream(id, params, auth, signal, exposeErrors);
      return;
    }
    yield await handleJsonRpc(rawRequest, auth, exposeErrors);
  }

  function createFetchHandler(options: A2aServerFetchOptions = {}) {
    const rpcPath = options.rpcPath ?? '/';
    const maxBodyBytes =
      typeof options.maxBodyBytes === 'number' &&
      Number.isFinite(options.maxBodyBytes) &&
      options.maxBodyBytes > 0
        ? Math.floor(options.maxBodyBytes)
        : 1_048_576;

    return async function handleA2aHttp(request: Request): Promise<Response> {
      let url: URL;
      try {
        url = new URL(request.url, 'http://localhost');
      } catch {
        return new Response(JSON.stringify({ error: 'Invalid request URL' }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      const method = request.method.toUpperCase();

      if (
        (method === 'GET' || method === 'HEAD') &&
        (url.pathname === '/.well-known/agent.json' ||
          url.pathname === '/.well-known/agent-card.json')
      ) {
        const cardUrl = `${url.origin}${rpcPath}`;
        return new Response(method === 'HEAD' ? null : JSON.stringify(getAgentCard(cardUrl)), {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      if (url.pathname !== rpcPath) {
        return new Response(JSON.stringify({ error: 'Not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      let auth: A2aAuthContext | undefined;
      if (options.verifyAuth) {
        let verified: A2aAuthContext | null | undefined;
        try {
          verified = await options.verifyAuth(request);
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

      if (method !== 'POST') {
        return new Response(JSON.stringify({ error: 'Method not allowed' }), {
          status: 405,
          headers: { allow: 'POST', 'content-type': 'application/json; charset=utf-8' },
        });
      }

      let rawText = '';
      try {
        rawText = await readBoundedText(request, maxBodyBytes, 'A2A request');
      } catch (err) {
        if (err instanceof ProtocolBodyLimitError) {
          return new Response(
            JSON.stringify(makeA2aRpcError(null, -32600, 'Payload too large')),
            { status: 413, headers: { 'content-type': 'application/json; charset=utf-8' } }
          );
        }
        return new Response(
          JSON.stringify(makeA2aRpcError(null, -32700, 'Failed to read request')),
          { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' } }
        );
      }

      let parsed: unknown;
      try {
        parsed = sanitizeJsonValue(JSON.parse(rawText));
      } catch {
        return new Response(JSON.stringify(makeA2aRpcError(null, -32700, 'Parse error')), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      const rpcMethod =
        typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
          ? (parsed as { method?: unknown }).method
          : undefined;

      if (rpcMethod === 'message/stream') {
        const streamAbort = new AbortController();
        const onReqAbort = () => streamAbort.abort();
        if (request.signal.aborted) {
          streamAbort.abort();
        } else {
          request.signal.addEventListener('abort', onReqAbort, { once: true });
        }
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              for await (const chunk of handleStreamJsonRpc(
                parsed,
                auth,
                streamAbort.signal,
                Boolean(options.exposeErrors)
              )) {
                if (streamAbort.signal.aborted) break;
                const safeChunk: A2aJsonRpcResponse =
                  !options.exposeErrors && chunk.error?.code === -32603
                    ? { ...chunk, error: { code: -32603, message: 'Internal A2A server error' } }
                    : chunk;
                let serializedChunk: string;
                try {
                  serializedChunk = JSON.stringify(safeChunk);
                } catch {
                  serializedChunk = JSON.stringify(
                    makeA2aRpcError(safeChunk.id ?? null, -32603, 'Failed to serialize A2A stream chunk')
                  );
                }
                controller.enqueue(utf8.encode(`data: ${serializedChunk}\n\n`));
              }
            } finally {
              request.signal.removeEventListener('abort', onReqAbort);
              try {
                controller.close();
              } catch {
                // Stream already closed or canceled by peer
              }
            }
          },
          cancel() {
            streamAbort.abort();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache',
          },
        });
      }

      const rpcRes = await handleJsonRpc(parsed, auth, Boolean(options.exposeErrors));
      if (rpcRes.error && !options.exposeErrors && rpcRes.error.code === -32603) {
        rpcRes.error = { code: -32603, message: 'Internal A2A server error' };
      }

      let serializedRpc: string;
      try {
        serializedRpc = JSON.stringify(rpcRes);
      } catch {
        return new Response(
          JSON.stringify(makeA2aRpcError(rpcRes.id ?? null, -32603, 'Failed to serialize A2A response')),
          {
            status: 500,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }
        );
      }

      return new Response(serializedRpc, {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    };
  }

  return {
    getAgentCard,
    getTask: (taskId) => tasks.get(taskId),
    handleJsonRpc,
    handleStreamJsonRpc,
    createFetchHandler,
  };
}

export async function fetchA2aAgentCard(
  agentCardUrl: string,
  options: ProtocolUrlValidationOptions & {
    headers?: Record<string, string>;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    maxResponseBytes?: number;
  } = {}
): Promise<A2aAgentCard> {
  const validated = validateProtocolUrl(agentCardUrl, options).toString();
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'Global fetch unavailable for A2A card discovery');
  }
  const { signal, dispose } = combineAbortSignals(undefined, options.timeoutMs ?? 15_000);
  try {
    const res = await fetchProtocolWithRedirects(
      fetchFn,
      validated,
      {
        method: 'GET',
        headers: sanitizeProtocolHeaders({ accept: 'application/json', ...options.headers }),
        signal,
      },
      options
    );
    if (!res.ok) {
      throw new ValdevraAiError(
        'AGENT_ERROR',
        `Failed to fetch A2A agent card (${res.status} ${res.statusText})`
      );
    }
    const text = await readBoundedText(res, options.maxResponseBytes);
    let parsed: A2aAgentCard;
    try {
      parsed = sanitizeJsonValue(JSON.parse(text)) as A2aAgentCard;
    } catch (err) {
      throw new ValdevraAiError(
        'AGENT_ERROR',
        `Malformed A2A agent card JSON: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.name !== 'string' || typeof parsed.url !== 'string') {
      throw new ValdevraAiError('AGENT_ERROR', 'Invalid A2A agent card payload');
    }
    return parsed;
  } finally {
    dispose();
  }
}

export interface RemoteA2aAgentConfig extends ProtocolUrlValidationOptions {
  name: string;
  description?: string;
  url?: string;
  agentCard?: A2aAgentCard;
  streaming?: boolean;
  headers?: Record<string, string>;
  getHeaders?: () => Promise<Record<string, string>> | Record<string, string>;
  fetchImpl?: typeof fetch;
  inMemoryServer?: A2aServer;
  timeoutMs?: number;
  maxResponseBytes?: number;
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
}

export function createRemoteA2aAgent(config: RemoteA2aAgentConfig): AiAgent {
  const endpointUrl = config.url ?? config.agentCard?.url;
  if (!config.inMemoryServer && !endpointUrl) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Remote A2A agent "${config.name}" requires url, agentCard.url, or inMemoryServer`
    );
  }
  const validatedEndpoint = endpointUrl
    ? validateProtocolUrl(endpointUrl, config).toString()
    : undefined;
  const fetchFn = config.fetchImpl ?? globalThis.fetch;

  class RemoteA2aAgent extends BaseAgent {
    protected async *runInternal(
      ctx: AiInvocationContext,
      input?: AiMessage
    ): AsyncIterable<AiEvent> {
      ctx.budget.consumeStep();
      const userMsg: AiMessage = input ?? {
        role: 'user',
        parts: [{ type: 'text', text: '' }],
      };
      const a2aMsg = aiMessageToA2aMessage(userMsg, {
        contextId: ctx.sessionId,
      });

      const rpcReq: A2aJsonRpcRequest = {
        jsonrpc: '2.0',
        id: ctx.invocationId,
        method: config.streaming ? 'message/stream' : 'message/send',
        params: {
          contextId: ctx.sessionId,
          message: a2aMsg,
        },
      };

      if (config.inMemoryServer) {
        if (config.streaming) {
          let accumulated = '';
          let streamPaused = false;
          for await (const frame of config.inMemoryServer.handleStreamJsonRpc(
            rpcReq,
            {
              userId: ctx.userId,
              actorId: ctx.actorId,
              grantedPermissions: ctx.grantedPermissions,
            },
            ctx.signal
          )) {
            if (frame.error) {
              const errMsg =
                typeof frame.error === 'object' && typeof frame.error.message === 'string' && frame.error.message
                  ? frame.error.message
                  : 'Remote A2A error';
              throw new ValdevraAiError('AGENT_ERROR', errMsg);
            }
            const ev = frame.result as A2aStreamEvent | undefined;
            if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue;
            if (ev.kind === 'artifact-update') {
              const txt = extractA2aText(ev.artifact?.parts);
              if (txt) {
                accumulated += txt;
                yield createAiEvent({
                  invocationId: ctx.invocationId,
                  sessionId: ctx.sessionId,
                  author: this.name,
                  kind: 'model_delta',
                  partial: true,
                  content: { role: 'assistant', author: this.name, parts: [{ type: 'text', text: txt }] },
                });
              }
            } else if (ev.kind === 'status-update' && ev.final) {
              const outcome = handleA2aStreamFinalStatus(this.name, ctx, ev, accumulated);
              if (outcome) {
                yield outcome;
                if (outcome.kind === 'approval_required') {
                  streamPaused = true;
                  return;
                }
              }
            }
          }
          if (!streamPaused) {
            return;
          }
          return;
        }

        const res = await config.inMemoryServer.handleJsonRpc(rpcReq, {
          userId: ctx.userId,
          actorId: ctx.actorId,
          grantedPermissions: ctx.grantedPermissions,
        });
        if (res.error) {
          const errMsg =
            typeof res.error === 'object' && typeof res.error.message === 'string' && res.error.message
              ? res.error.message
              : 'Remote A2A error';
          throw new ValdevraAiError('AGENT_ERROR', errMsg);
        }
        const task = res.result as A2aTask;
        yield* emitEventsFromTask(this.name, ctx, task);
        return;
      }

      if (typeof fetchFn !== 'function') {
        throw new ValdevraAiError('INVALID_CONFIG', 'Global fetch unavailable for RemoteA2aAgent');
      }

      const dynHeaders = config.getHeaders ? await config.getHeaders() : {};
      const headers = sanitizeProtocolHeaders({
        accept: config.streaming ? 'text/event-stream' : 'application/json',
        'content-type': 'application/json',
        ...config.headers,
        ...dynHeaders,
      });

      const { signal, dispose } = combineAbortSignals(ctx.signal, config.timeoutMs ?? 60_000);
      try {
        const res = await fetchProtocolWithRedirects(
          fetchFn,
          validatedEndpoint!,
          {
            method: 'POST',
            headers,
            body: JSON.stringify(rpcReq),
            signal,
          },
          config
        );
        if (!res.ok) {
          const text = await readBoundedText(res, config.maxResponseBytes).catch(() => '');
          throw new ValdevraAiError(
            'AGENT_ERROR',
            `Remote A2A HTTP error ${res.status}: ${text || res.statusText}`,
            { retryable: res.status >= 500 || res.status === 429 }
          );
        }

        const ctype = (res.headers.get('content-type') ?? '').toLowerCase();
        if (config.streaming && ctype.includes('text/event-stream')) {
          let accumulated = '';
          let emittedFinal = false;
          for await (const frame of parseSseStream(res.body, {
            signal,
            ...(config.maxResponseBytes !== undefined ? { maxBufferBytes: config.maxResponseBytes } : {}),
          })) {
            if (!frame.data.trim()) continue;
            let parsed: A2aJsonRpcResponse;
            try {
              const raw = JSON.parse(frame.data) as unknown;
              if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
                throw new Error('Expected JSON-RPC object');
              }
              parsed = sanitizeJsonValue(raw) as A2aJsonRpcResponse;
            } catch (err) {
              throw new ValdevraAiError(
                'AGENT_ERROR',
                `Malformed A2A SSE JSON frame: ${err instanceof Error ? err.message : String(err)}`
              );
            }
            if (parsed.error) {
              const errMsg =
                typeof parsed.error === 'object' && typeof parsed.error.message === 'string' && parsed.error.message
                  ? parsed.error.message
                  : 'Remote A2A error';
              throw new ValdevraAiError('AGENT_ERROR', errMsg);
            }
            const ev = parsed.result as A2aStreamEvent | undefined;
            if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue;
            if (ev.kind === 'artifact-update') {
              const txt = extractA2aText(ev.artifact?.parts);
              if (txt) {
                accumulated += txt;
                yield createAiEvent({
                  invocationId: ctx.invocationId,
                  sessionId: ctx.sessionId,
                  author: this.name,
                  kind: 'model_delta',
                  partial: true,
                  content: { role: 'assistant', author: this.name, parts: [{ type: 'text', text: txt }] },
                });
              }
            } else if (ev.kind === 'status-update' && ev.final) {
              emittedFinal = true;
              const outcome = handleA2aStreamFinalStatus(this.name, ctx, ev, accumulated);
              if (outcome) {
                yield outcome;
                if (outcome.kind === 'approval_required') {
                  return;
                }
              }
            }
          }
          if (!emittedFinal && accumulated.length > 0) {
            yield createAiEvent({
              invocationId: ctx.invocationId,
              sessionId: ctx.sessionId,
              author: this.name,
              kind: 'model_response',
              turnComplete: true,
              finishReason: 'stop',
              content: {
                role: 'assistant',
                author: this.name,
                parts: [{ type: 'text', text: accumulated }],
              },
            });
          }
          return;
        }

        const text = await readBoundedText(res, config.maxResponseBytes);
        let rpcRes: A2aJsonRpcResponse;
        try {
          const raw = JSON.parse(text) as unknown;
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            throw new Error('Expected JSON-RPC object');
          }
          rpcRes = sanitizeJsonValue(raw) as A2aJsonRpcResponse;
        } catch (err) {
          throw new ValdevraAiError(
            'AGENT_ERROR',
            `Malformed A2A JSON-RPC response: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        if (rpcRes.error) {
          const errMsg =
            typeof rpcRes.error === 'object' && typeof rpcRes.error.message === 'string' && rpcRes.error.message
              ? rpcRes.error.message
              : 'Remote A2A error';
          throw new ValdevraAiError('AGENT_ERROR', errMsg);
        }
        const task = rpcRes.result as A2aTask;
        yield* emitEventsFromTask(this.name, ctx, task);
      } finally {
        dispose();
      }
    }
  }

  return new RemoteA2aAgent({
    name: config.name,
    description: config.description ?? config.agentCard?.description,
    plugins: config.plugins,
    guardrails: config.guardrails,
  });
}

function extractA2aText(parts: unknown, sep = ''): string {
  if (!Array.isArray(parts)) return '';
  const texts: string[] = [];
  for (const p of parts) {
    if (p && typeof p === 'object' && (p as A2aPart).kind === 'text' && typeof (p as A2aTextPart).text === 'string') {
      texts.push((p as A2aTextPart).text);
    }
  }
  return texts.join(sep);
}

function normalizeA2aApprovalRequest(
  raw: unknown,
  fallbackId: string,
  agentName: string,
  fallbackReason?: string
): {
  requestId: string;
  toolName: string;
  callId: string;
  args: Record<string, unknown>;
  reason?: string;
} {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    if (
      typeof rec.requestId === 'string' &&
      rec.requestId &&
      typeof rec.toolName === 'string' &&
      rec.toolName &&
      typeof rec.callId === 'string' &&
      rec.callId
    ) {
      return {
        requestId: rec.requestId,
        toolName: rec.toolName,
        callId: rec.callId,
        args:
          rec.args && typeof rec.args === 'object' && !Array.isArray(rec.args)
            ? (rec.args as Record<string, unknown>)
            : {},
        reason: typeof rec.reason === 'string' ? rec.reason : fallbackReason,
      };
    }
  }
  return {
    requestId: fallbackId,
    toolName: agentName,
    callId: fallbackId,
    args: {},
    reason: fallbackReason,
  };
}

function handleA2aStreamFinalStatus(
  agentName: string,
  ctx: AiInvocationContext,
  ev: A2aStreamStatusEvent,
  accumulated: string
): AiEvent {
  if (!ev.status || typeof ev.status !== 'object' || Array.isArray(ev.status)) {
    throw new ValdevraAiError('AGENT_ERROR', 'Invalid A2A status event payload');
  }
  if (ev.status.state === 'canceled') {
    throw new ValdevraAiError('CANCELLED', 'Remote A2A task canceled');
  }
  if (ev.status.state === 'failed' || ev.status.state === 'rejected') {
    const errText = extractA2aText(ev.status.message?.parts) || 'Remote A2A agent task failed';
    throw new ValdevraAiError('AGENT_ERROR', errText);
  }
  if (ev.status.state === 'input-required') {
    const statusParts = Array.isArray(ev.status.message?.parts) ? ev.status.message.parts : [];
    const approvalPart = statusParts.find(
      (p): p is A2aDataPart =>
        Boolean(
          p &&
            typeof p === 'object' &&
            !Array.isArray(p) &&
            p.kind === 'data' &&
            p.data &&
            typeof p.data === 'object' &&
            !Array.isArray(p.data) &&
            p.data.approvalRequest
        )
    );
    const fallbackReason = extractA2aText(statusParts, '\n') || undefined;
    return createAiEvent({
      invocationId: ctx.invocationId,
      sessionId: ctx.sessionId,
      author: agentName,
      kind: 'approval_required',
      actions: {
        approvalRequest: normalizeA2aApprovalRequest(
          approvalPart?.data.approvalRequest,
          typeof ev.taskId === 'string' && ev.taskId ? ev.taskId : ctx.invocationId,
          agentName,
          fallbackReason
        ),
      },
    });
  }
  const finalMsgText = extractA2aText(ev.status.message?.parts) || accumulated;
  return createAiEvent({
    invocationId: ctx.invocationId,
    sessionId: ctx.sessionId,
    author: agentName,
    kind: 'model_response',
    turnComplete: true,
    finishReason: 'stop',
    content: {
      role: 'assistant',
      author: agentName,
      parts: [{ type: 'text', text: finalMsgText }],
    },
    metadata: { a2aTaskId: ev.taskId, a2aContextId: ev.contextId },
  });
}

function *emitEventsFromTask(
  agentName: string,
  ctx: AiInvocationContext,
  task: A2aTask
): Iterable<AiEvent> {
  if (!task || typeof task !== 'object' || Array.isArray(task) || !task.status || typeof task.status !== 'object' || Array.isArray(task.status)) {
    throw new ValdevraAiError('AGENT_ERROR', 'Invalid A2A task response payload');
  }
  if (task.status.state === 'failed' || task.status.state === 'rejected') {
    const errText = extractA2aText(task.status.message?.parts, '\n') || 'Remote A2A task failed';
    throw new ValdevraAiError('AGENT_ERROR', errText);
  }
  if (task.status.state === 'canceled') {
    throw new ValdevraAiError('CANCELLED', 'Remote A2A task canceled');
  }
  if (task.status.state === 'input-required') {
    const rawMeta =
      task.metadata && typeof task.metadata === 'object' && !Array.isArray(task.metadata)
        ? task.metadata
        : undefined;
    yield createAiEvent({
      invocationId: ctx.invocationId,
      sessionId: ctx.sessionId,
      author: agentName,
      kind: 'approval_required',
      actions: {
        approvalRequest: normalizeA2aApprovalRequest(
          rawMeta?.approvalRequest,
          typeof task.id === 'string' && task.id ? task.id : ctx.invocationId,
          agentName,
          extractA2aText(task.status.message?.parts, '\n')
        ),
      },
    });
    return;
  }

  const artifactTexts: string[] = [];
  if (Array.isArray(task.artifacts)) {
    for (const a of task.artifacts) {
      const t = extractA2aText(a?.parts, '\n');
      if (t) artifactTexts.push(t);
    }
  }
  const finalAiMsg = task.status.message
    ? a2aMessageToAiMessage({ ...task.status.message, role: 'agent' })
    : {
        role: 'assistant' as const,
        parts: [
          {
            type: 'text' as const,
            text: artifactTexts.join('\n'),
          },
        ],
      };

  yield createAiEvent({
    invocationId: ctx.invocationId,
    sessionId: ctx.sessionId,
    author: agentName,
    kind: 'model_response',
    turnComplete: true,
    finishReason: 'stop',
    content: {
      ...finalAiMsg,
      author: agentName,
    },
    metadata: { a2aTaskId: task.id, a2aContextId: task.contextId },
  });
}
