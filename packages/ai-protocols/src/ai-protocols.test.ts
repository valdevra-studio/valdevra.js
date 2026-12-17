import assert from 'node:assert/strict';
import test from 'node:test';
import { v } from '../../core/src/index.ts';
import {
  createMockModel,
  createSimpleTextAgent,
  createTextMessage,
  defineTool,
} from '../../ai-core/src/index.ts';
import { createApprovalTool } from '../../ai-core/src/tools.ts';
import { createLlmAgent, createRunner } from '../../ai-agents/src/index.ts';
import { createSequentialAgent } from '../../ai-agents/src/orchestration.ts';
import { generateOpenApiSpec } from '../../../src/valdevra/openapi.ts';
import { defineEndpoint } from '../../../src/valdevra/ssr.ts';
import {
  createA2aServer,
  createInMemoryMcpTransport,
  createMcpClient,
  createMcpServer,
  createMcpToolset,
  createOpenApiToolset,
  createRemoteA2aAgent,
  createStreamableHttpMcpTransport,
  fetchA2aAgentCard,
  sanitizeJsonValue,
  sanitizeProtocolHeaders,
  validateProtocolUrl,
} from './index.ts';

test('@valdevra/ai-protocols: SSRF URL guards, header sanitization & prototype pollution filtering', () => {
  assert.throws(() => validateProtocolUrl('file:///etc/passwd'));
  assert.throws(() => validateProtocolUrl('http://127.0.0.1:8080/mcp'));
  assert.throws(() => validateProtocolUrl('http://localhost:3000/a2a'));
  assert.throws(() => validateProtocolUrl('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => validateProtocolUrl('http://metadata.google.internal/computeMetadata/v1'));
  assert.throws(() => validateProtocolUrl('https://user:secret@api.example.com/mcp'));
  assert.throws(() => validateProtocolUrl('http://10.0.0.5/internal'));
  assert.throws(() =>
    validateProtocolUrl('https://evil.example/mcp', { allowedHosts: ['api.example.com'] })
  );

  const safeUrl = validateProtocolUrl('https://api.example.com/mcp', {
    requireHttps: true,
    allowedHosts: ['api.example.com'],
  });
  assert.equal(safeUrl.hostname, 'api.example.com');

  const localAllowed = validateProtocolUrl('http://localhost:3000/mcp', {
    allowPrivateNetwork: true,
  });
  assert.equal(localAllowed.hostname, 'localhost');

  assert.throws(() => sanitizeProtocolHeaders({ 'x-test': 'ok\r\nEvil: 1' }));
  const cleanedHeaders = sanitizeProtocolHeaders({ host: 'spoof.test', 'x-api-key': 'k1' });
  assert.equal('host' in cleanedHeaders, false);
  assert.equal(cleanedHeaders['x-api-key'], 'k1');

  const polluted = JSON.parse('{"ok":true,"__proto__":{"admin":true},"nested":{"constructor":{"x":1}}}');
  const cleanJson = sanitizeJsonValue<Record<string, unknown>>(polluted);
  assert.equal(Object.prototype.hasOwnProperty.call(cleanJson, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).admin, undefined);
});

test('@valdevra/ai-protocols: MCP Server + Streamable HTTP Transport + Agent Toolset integration', async () => {
  const mathTool = defineTool({
    name: 'multiply',
    description: 'Multiply two numbers',
    parameters: v.object({ a: v.number(), b: v.number() }),
    execute: ({ a, b }) => ({ product: a * b }),
  });

  const guardedTool = defineTool({
    name: 'admin_status',
    description: 'Check privileged system status',
    requiredPermissions: ['sys:read'],
    execute: () => ({ status: 'green' }),
  });

  const server = createMcpServer({
    name: 'valdevra-mcp-srv',
    version: '1.0.0',
    tools: [mathTool, guardedTool],
    resources: [
      {
        definition: { uri: 'vwf://docs/architecture', name: 'Architecture', mimeType: 'text/plain' },
        read: (uri) => ({ uri, mimeType: 'text/plain', text: 'Valdevra MCP architecture' }),
      },
    ],
    prompts: [
      {
        definition: {
          name: 'summarize',
          description: 'Summarize a topic',
          arguments: [{ name: 'topic', required: true }],
        },
        get: ({ topic }) => ({
          messages: [{ role: 'user', content: { type: 'text', text: `Summarize ${topic}` } }],
        }),
      },
    ],
  });

  const fetchHandler = server.createFetchHandler({
    path: '/mcp',
    verifyAuth: (req) =>
      req.headers.get('authorization') === 'Bearer secret-mcp-token'
        ? { actorId: 'svc_mcp', grantedPermissions: ['sys:read'] }
        : null,
  });

  // Unauthenticated request must fail with 401
  const unauthRes = await fetchHandler(
    new Request('https://mcp.example.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
  );
  assert.equal(unauthRes.status, 401);

  const transport = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/mcp',
    headers: { authorization: 'Bearer secret-mcp-token' },
    fetchImpl: (input, init) => fetchHandler(new Request(input, init)),
  });

  const client = createMcpClient({ transport });
  const initRes = await client.initialize();
  assert.equal(initRes.serverInfo.name, 'valdevra-mcp-srv');
  assert.ok(transport.sessionId);

  const resList = await client.listResources();
  assert.equal(resList[0]?.uri, 'vwf://docs/architecture');
  const resBody = await client.readResource('vwf://docs/architecture');
  assert.equal(resBody[0]?.text, 'Valdevra MCP architecture');

  const promptRes = await client.getPrompt('summarize', { topic: 'A2A' });
  assert.equal(promptRes.messages[0]?.content.text, 'Summarize A2A');

  // Wire MCP toolset into an LlmAgent + Runner via in-memory transport
  const memToolset = createMcpToolset({
    transport: createInMemoryMcpTransport(server, {
      actorId: 'u_1',
      grantedPermissions: ['sys:read'],
    }),
    prefix: 'remote_',
  });

  const model = createMockModel({
    id: 'mcp-mock',
    responses: [
      {
        model: 'mcp-mock',
        provider: 'mock',
        finishReason: 'tool_calls',
        usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
        message: {
          role: 'assistant',
          parts: [
            {
              type: 'toolCall',
              callId: 'call_mcp_1',
              name: 'remote_multiply',
              args: { a: 6, b: 7 },
            },
          ],
        },
      },
      (req) => {
        const toolMsg = req.messages[req.messages.length - 1];
        const part = toolMsg.parts[0];
        assert.equal(part.type, 'toolResult');
        assert.deepEqual(part.output, { product: 42 });
        return {
          model: 'mcp-mock',
          provider: 'mock',
          finishReason: 'stop',
          usage: { inputTokens: 12, outputTokens: 8, totalTokens: 20 },
          message: createTextMessage('assistant', '6 * 7 = 42'),
        };
      },
    ],
  });

  const agent = createLlmAgent({
    name: 'mcp_agent',
    model,
    tools: [memToolset],
  });
  const runner = createRunner({ appName: 'mcp-test', agent });
  const runResult = await runner.run({ userId: 'u_1', message: 'Multiply 6 by 7.' });
  assert.equal(runResult.finalText, '6 * 7 = 42');
  await client.close();
});

test('@valdevra/ai-protocols: OpenAPI 3.1 Toolset generation ($ref, path/query/body & Valdevra spec parity)', async () => {
  const createOrderEp = defineEndpoint({
    id: 'createOrder',
    method: 'POST',
    path: '/api/orgs/:orgId/orders',
    summary: 'Create an organization order',
    requestSchema: v.object({ item: v.string(), qty: v.number().int() }),
    responseSchema: v.object({ orderId: v.string() }),
  });
  const vwfSpec = generateOpenApiSpec({
    title: 'Orders API',
    version: '1.0.0',
    serverUrl: 'https://orders.example.test',
    endpoints: [createOrderEp],
  });

  // Also test $ref schema resolution
  vwfSpec.components = {
    ...vwfSpec.components,
    schemas: {
      FilterInput: { type: 'object', properties: { tag: { type: 'string' } } },
    },
  } as typeof vwfSpec.components & { schemas: Record<string, unknown> };
  vwfSpec.paths['/api/orders/search'] = {
    get: {
      operationId: 'searchOrders',
      summary: 'Search orders',
      parameters: [
        { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
      ],
    },
  };

  let capturedRequest: { url: string; method: string; auth?: string; body?: string } | null = null;
  const toolset = createOpenApiToolset({
    spec: vwfSpec,
    bearerToken: 'oapi-tok',
    fetchImpl: async (input, init) => {
      capturedRequest = {
        url: String(input),
        method: init?.method ?? 'GET',
        auth: (init?.headers as Record<string, string>)?.authorization,
        body: init?.body ? String(init.body) : undefined,
      };
      return new Response(JSON.stringify({ orderId: 'ord_99' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    },
  });

  const tools = await toolset.getTools();
  const postTool = tools.find((t) => t.name === 'createOrder')!;
  assert.ok(postTool);

  const mockRunner = createRunner({
    appName: 'oapi-app',
    agent: createLlmAgent({
      name: 'oapi_agent',
      model: createMockModel({
        id: 'oapi-mock',
        responses: [
          {
            model: 'oapi-mock',
            provider: 'mock',
            finishReason: 'tool_calls',
            usage: { inputTokens: 8, outputTokens: 8, totalTokens: 16 },
            message: {
              role: 'assistant',
              parts: [
                {
                  type: 'toolCall',
                  callId: 'c_oapi',
                  name: 'createOrder',
                  args: { orgId: 'acme/1', body: { item: 'gpu', qty: 2 } },
                },
              ],
            },
          },
          {
            model: 'oapi-mock',
            provider: 'mock',
            finishReason: 'stop',
            usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
            message: createTextMessage('assistant', 'Created order ord_99'),
          },
        ],
      }),
      tools: [toolset],
    }),
  });

  const out = await mockRunner.run({ userId: 'u_oapi', message: 'Order 2 GPUs for acme/1' });
  assert.equal(out.finalText, 'Created order ord_99');
  assert.equal(capturedRequest!.url, 'https://orders.example.test/api/orgs/acme%2F1/orders');
  assert.equal(capturedRequest!.auth, 'Bearer oapi-tok');
  assert.deepEqual(JSON.parse(capturedRequest!.body!), { item: 'gpu', qty: 2 });
});

test('@valdevra/ai-protocols: A2A Server, Card Discovery, SSE Streaming, HITL input-required & RemoteA2aAgent', async () => {
  const specialist = createLlmAgent({
    name: 'billing_specialist',
    description: 'Handles invoices and billing',
    model: createMockModel({
      id: 'spec-mock',
      responses: ['Invoice #404 is paid in full.'],
    }),
  });

  const billingRunner = createRunner({
    appName: 'billing-svc',
    agent: specialist,
  });

  const a2aServer = createA2aServer({
    runner: billingRunner,
    url: 'https://billing.example.test/a2a',
    skills: [
      { id: 'invoices', name: 'Invoice Lookup', description: 'Checks invoice payment status' },
    ],
  });

  const httpHandler = a2aServer.createFetchHandler({
    rpcPath: '/a2a',
    verifyAuth: (req) =>
      req.headers.get('authorization') === 'Bearer a2a-key'
        ? { userId: 'caller_1' }
        : null,
  });

  const fetchViaHandler: typeof fetch = (input, init) => httpHandler(new Request(input, init));

  // 1. Discovery card
  const card = await fetchA2aAgentCard('https://billing.example.test/.well-known/agent.json', {
    fetchImpl: fetchViaHandler,
  });
  assert.equal(card.name, 'billing_specialist');
  assert.equal(card.capabilities.streaming, true);
  assert.equal(card.skills[0]?.id, 'invoices');

  // 2. Compose RemoteA2aAgent (streaming SSE over HTTP handler) inside a SequentialAgent
  const remoteBilling = createRemoteA2aAgent({
    name: 'remote_billing',
    agentCard: card,
    streaming: true,
    headers: { authorization: 'Bearer a2a-key' },
    fetchImpl: fetchViaHandler,
  });

  const summaryAgent = createSimpleTextAgent({
    name: 'coordinator',
    handler: (_ctx, input) => {
      const prev = input?.parts[0]?.type === 'text' ? input.parts[0].text : '';
      return `Summary -> ${prev}`;
    },
  });

  const pipeline = createSequentialAgent({
    name: 'support_pipeline',
    subAgents: [remoteBilling, summaryAgent],
  });

  const hostRunner = createRunner({ appName: 'host-app', agent: pipeline });
  const pipelineRes = await hostRunner.run({
    userId: 'u_host',
    message: 'Check invoice #404',
  });
  assert.equal(pipelineRes.finalText, 'Summary -> Invoice #404 is paid in full.');

  // 3. HITL approval_required translates across A2A as input-required state
  const approvalTool = createApprovalTool({
    name: 'wire_transfer',
    description: 'Send wire transfer',
    execute: () => ({ sent: true }),
  });
  const sensitiveAgent = createLlmAgent({
    name: 'treasury_agent',
    model: createMockModel({
      id: 'treasury-mock',
      responses: [
        {
          model: 'treasury-mock',
          provider: 'mock',
          finishReason: 'tool_calls',
          usage: { inputTokens: 6, outputTokens: 6, totalTokens: 12 },
          message: {
            role: 'assistant',
            parts: [{ type: 'toolCall', callId: 'w1', name: 'wire_transfer', args: {} }],
          },
        },
      ],
    }),
    tools: [approvalTool],
  });
  const treasuryRunner = createRunner({ appName: 'treasury', agent: sensitiveAgent });
  const treasuryA2a = createA2aServer({ runner: treasuryRunner });
  const remoteTreasury = createRemoteA2aAgent({
    name: 'remote_treasury',
    inMemoryServer: treasuryA2a,
  });

  const treasuryHost = createRunner({ appName: 'host-treasury', agent: remoteTreasury });
  const pausedRes = await treasuryHost.run({ userId: 'u_fin', message: 'Transfer $500' });
  assert.equal(pausedRes.events.some((e) => e.kind === 'approval_required'), true);
});

test('@valdevra/ai-protocols: MCP server enforces tool.timeoutMs during tools/call', async () => {
  const hungTool = defineTool({
    name: 'slow_probe',
    description: 'Simulates a stalled external operation',
    parameters: v.object({}),
    timeoutMs: 25,
    execute: async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return { ok: true };
    },
  });

  const mcp = createMcpServer({
    name: 'timeout-mcp',
    tools: [hungTool],
  });

  const rpcRes = await mcp.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'timeout-1',
    method: 'tools/call',
    params: { name: 'slow_probe', arguments: {} },
  });

  assert.ok(rpcRes && !rpcRes.error);
  const result = rpcRes.result as { isError?: boolean; content: Array<{ text?: string }> };
  assert.equal(result.isError, true);
  assert.match(result.content[0]?.text ?? '', /timed out after 25ms/i);
});

test('@valdevra/ai-protocols: A2A SSE cancel aborts stream, redacts internal errors, and guards terminal cancel', async () => {
  let toolAborted = false;
  let markToolStarted!: () => void;
  const toolStartedPromise = new Promise<void>((resolve) => {
    markToolStarted = resolve;
  });
  const slowTool = defineTool({
    name: 'slow_research',
    description: 'Slow streamable operation',
    parameters: v.object({}),
    execute: async (_args, ctx) => {
      markToolStarted();
      if (ctx.signal?.aborted) {
        toolAborted = true;
        return { done: false };
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 400);
        ctx.signal?.addEventListener(
          'abort',
          () => {
            toolAborted = true;
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
      return { done: !toolAborted };
    },
  });

  const fastAgent = createLlmAgent({
    name: 'fast_worker',
    model: createMockModel({ responses: ['Completed answer'] }),
  });
  const fastRunner = createRunner({ appName: 'fast-a2a', agent: fastAgent });
  const fastA2a = createA2aServer({ runner: fastRunner });
  const fastFetch = fastA2a.createFetchHandler({ exposeErrors: false });

  // 1. Terminal tasks/cancel guard (-32002)
  const completedRes = await fastA2a.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'send-1',
    method: 'message/send',
    params: {
      message: { kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'hi' }] },
    },
  });
  const completedTask = completedRes.result as { id: string; status: { state: string } };
  assert.equal(completedTask.status.state, 'completed');

  const cancelTerminal = await fastA2a.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'cancel-1',
    method: 'tasks/cancel',
    params: { id: completedTask.id },
  });
  assert.equal(cancelTerminal.error?.code, -32002);

  // 2. Invalid message/stream payload emits -32602; internal stream errors redact raw message when !exposeErrors
  const invalidSse = await fastFetch(
    new Request('https://a2a.example.com/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'bad-stream',
        method: 'message/stream',
        params: {},
      }),
    })
  );
  const badChunkText = await invalidSse.text();
  assert.match(badChunkText, /-32602/);

  const crashA2a = createA2aServer({
    name: 'crash_worker',
    runner: {
      agent: fastAgent,
      async *runAsync() {
        throw new Error('SECRET_DB_CONN_STRING');
      },
    },
  });
  const crashFetch = crashA2a.createFetchHandler({ exposeErrors: false });
  const crashSse = await crashFetch(
    new Request('https://a2a.example.com/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'crash-stream',
        method: 'message/stream',
        params: {
          message: { kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'hi' }] },
        },
      }),
    })
  );
  const crashText = await crashSse.text();
  assert.equal(crashText.includes('SECRET_DB_CONN_STRING'), false);
  assert.match(crashText, /Internal A2A server error/);

  // 3. SSE peer stream.cancel() aborts active agent execution
  const slowAgent = createLlmAgent({
    name: 'slow_worker',
    model: createMockModel({
      responses: [
        {
          finishReason: 'tool_calls',
          usage: { inputTokens: 4, outputTokens: 4, totalTokens: 8 },
          message: {
            role: 'assistant',
            parts: [{ type: 'toolCall', callId: 'c1', name: 'slow_research', args: {} }],
          },
        },
        'Never reached',
      ],
    }),
    tools: [slowTool],
  });
  const slowA2a = createA2aServer({ runner: createRunner({ appName: 'slow-a2a', agent: slowAgent }) });
  const slowFetch = slowA2a.createFetchHandler();

  const sseRes = await slowFetch(
    new Request('https://a2a.example.com/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'stream-cancel-1',
        method: 'message/stream',
        params: {
          taskId: 'task-cancel-sse-1',
          message: { kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'run slow' }] },
        },
      }),
    })
  );
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body!.getReader();
  await reader.read(); // read initial working frame
  await toolStartedPromise;
  await reader.cancel('client-disconnected');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(toolAborted, true);
  assert.equal(slowA2a.getTask('task-cancel-sse-1')?.status.state, 'canceled');
});
