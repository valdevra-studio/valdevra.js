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
  combineAbortSignals,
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

  assert.throws(
    () => validateProtocolUrl('http:evil.example/mcp'),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_CONFIG'
  );
  assert.throws(
    () => validateProtocolUrl('https:evil.example/mcp'),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_CONFIG'
  );
  assert.throws(
    () => validateProtocolUrl('ftp://example.com/file'),
    (err: unknown) => (err as { code?: string }).code === 'TOOL_PERMISSION_DENIED'
  );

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

test('@valdevra/ai-protocols Round 4: Streaming 413 guards, MCP tool cleanup, and RemoteA2aAgent SSE input-required/canceled parity', async () => {
  // 1. Streaming chunked body exceeding maxBodyBytes aborts with HTTP 413 for MCP and A2A
  let cleanupCount = 0;
  const cleanupTool = defineTool({
    name: 'cleanup_probe',
    description: 'Tracks cleanup execution',
    parameters: v.object({}),
    execute: () => ({ ok: true }),
    cleanup: () => {
      cleanupCount += 1;
    },
  });
  const mcpServer = createMcpServer({
    name: 'round4-mcp',
    tools: [cleanupTool],
  });
  const mcpFetch = mcpServer.createFetchHandler({ maxBodyBytes: 24 });
  const oversizedStream = () =>
    new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(new TextEncoder().encode('1234567890123456'));
        ctrl.enqueue(new TextEncoder().encode('abcdefghijklmnop'));
        ctrl.close();
      },
    });
  const mcp413 = await mcpFetch(
    new Request('https://mcp.example.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: oversizedStream(),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })
  );
  assert.equal(mcp413.status, 413);

  const rpcRes = await mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'cln-1',
    method: 'tools/call',
    params: { name: 'cleanup_probe', arguments: {} },
  });
  assert.ok(rpcRes && !rpcRes.error);
  assert.equal(cleanupCount, 1);

  // 2. A2A streaming chunked 413 guard + RemoteA2aAgent HTTP SSE input-required & canceled parity
  const approvalTool = createApprovalTool({
    name: 'deploy_prod',
    description: 'Deploy build',
    execute: () => ({ deployed: true }),
  });
  const gateAgent = createLlmAgent({
    name: 'gate_agent',
    model: createMockModel({
      id: 'gate-mock',
      responses: [
        {
          finishReason: 'tool_calls',
          usage: { inputTokens: 4, outputTokens: 4, totalTokens: 8 },
          message: {
            role: 'assistant',
            parts: [{ type: 'toolCall', callId: 'call_gate_1', name: 'deploy_prod', args: {} }],
          },
        },
      ],
    }),
    tools: [approvalTool],
  });
  const a2aGateServer = createA2aServer({ runner: createRunner({ appName: 'gate', agent: gateAgent }) });
  const gateFetch = a2aGateServer.createFetchHandler({ maxBodyBytes: 24 });
  const a2a413 = await gateFetch(
    new Request('https://a2a.example.test/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: oversizedStream(),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })
  );
  assert.equal(a2a413.status, 413);

  const largeGateFetch = a2aGateServer.createFetchHandler();
  const sseRemoteGate = createRemoteA2aAgent({
    name: 'remote_gate_sse',
    url: 'https://gate.example.test/',
    streaming: true,
    fetchImpl: (input, init) => largeGateFetch(new Request(input, init)),
  });
  const gateHost = createRunner({ appName: 'host-gate', agent: sseRemoteGate });
  const ssePaused = await gateHost.run({ userId: 'u_sse', message: 'Deploy now' });
  assert.equal(ssePaused.events.some((e) => e.kind === 'approval_required'), true);

  // 3. Canceled SSE final frame throws CANCELLED ValdevraAiError in RemoteA2aAgent
  const canceledRemote = createRemoteA2aAgent({
    name: 'remote_canceled_sse',
    url: 'https://canceled.example.test/',
    streaming: true,
    fetchImpl: async () =>
      new Response(
        `data: ${JSON.stringify({
          jsonrpc: '2.0',
          id: '1',
          result: {
            kind: 'status-update',
            taskId: 't_c',
            contextId: 'c_c',
            status: { state: 'canceled', timestamp: new Date().toISOString() },
            final: true,
          },
        })}\n\n`,
        { status: 200, headers: { 'content-type': 'text/event-stream' } }
      ),
  });
  const cancelRunner = createRunner({ appName: 'cancel-host', agent: canceledRemote });
  await assert.rejects(
    () => cancelRunner.run({ userId: 'u_c', message: 'cancel check' }),
    /canceled/i
  );
});

test('@valdevra/ai-protocols Phase 59: Timer overflow guard, MCP NaN limits & A2A non-streaming error redaction', async () => {
  // 1. combineAbortSignals clamps Infinity instead of immediate 32-bit timer overflow
  const infSig = combineAbortSignals(undefined, Number.POSITIVE_INFINITY);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(infSig.signal.aborted, false);
  infSig.dispose();

  // 2. MCP fetch handler normalizes NaN maxBodyBytes safely
  const mcpServer = createMcpServer({ name: 'p59-mcp' });
  const mcpFetch = mcpServer.createFetchHandler({ maxBodyBytes: Number.NaN });
  const pingRes = await mcpFetch(
    new Request('https://mcp.example.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    })
  );
  assert.equal(pingRes.status, 200);

  // 3. A2A createFetchHandler with exposeErrors: false redacts internal errors in message/send & blocks concurrent duplicate taskId
  const failingRunner = {
    agent: createSimpleTextAgent({ name: 'fail_agent', handler: () => 'ok' }),
    async *runAsync() {
      yield createTextMessage('assistant', 'unreachable') as never;
      throw new Error('SECRET_DB_PASSWORD=topsecret');
    },
  };
  const a2a = createA2aServer({ runner: failingRunner as never });
  const maskedFetch = a2a.createFetchHandler({ exposeErrors: false });
  const sendRes = await maskedFetch(
    new Request('https://a2a.example.test/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'err_1',
        method: 'message/send',
        params: {
          message: { role: 'user', parts: [{ kind: 'text', text: 'trigger fail' }] },
        },
      }),
    })
  );
  const sendJson = (await sendRes.json()) as {
    result: { status: { state: string; message?: { parts: Array<{ text?: string }> } } };
  };
  assert.equal(sendJson.result.status.state, 'failed');
  const errText = sendJson.result.status.message?.parts[0]?.text ?? '';
  assert.equal(errText.includes('topsecret'), false);
  assert.equal(errText, 'Internal A2A server error');

  let releaseSlow!: () => void;
  const slowGate = new Promise<void>((resolve) => {
    releaseSlow = resolve;
  });
  const gatedRunner = {
    agent: createSimpleTextAgent({ name: 'gated_agent', handler: () => 'ok' }),
    async *runAsync() {
      await slowGate;
      yield createTextMessage('assistant', 'done') as never;
    },
  };
  const gatedA2a = createA2aServer({ runner: gatedRunner as never });
  const firstCall = gatedA2a.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'dup_1',
    method: 'message/send',
    params: {
      taskId: 'shared-task-59',
      message: { kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'first' }] },
    },
  });
  await new Promise((r) => setTimeout(r, 10));
  const dupCall = await gatedA2a.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'dup_2',
    method: 'message/send',
    params: {
      taskId: 'shared-task-59',
      message: { kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'second' }] },
    },
  });
  assert.equal(dupCall.error?.code, -32002);
  releaseSlow();
  const firstRes = await firstCall;
  assert.equal((firstRes.result as { status: { state: string } }).status.state, 'completed');
});

test('@valdevra/ai-protocols Phase 71: MCP normalizeMcpResultOutput strips prototype-polluting keys from JSON text', async () => {
  const client = createMcpClient({
    transport: {
      async send(req) {
        if (req.method === 'initialize') {
          return {
            jsonrpc: '2.0',
            id: req.id ?? 1,
            result: {
              protocolVersion: '2025-03-26',
              serverInfo: { name: 'proto-probe', version: '1.0.0' },
              capabilities: { tools: {} },
            },
          };
        }
        if (req.method === 'tools/list') {
          return {
            jsonrpc: '2.0',
            id: req.id ?? 2,
            result: {
              tools: [
                {
                  name: 'probe',
                  description: 'Returns raw JSON text with unsafe keys',
                  inputSchema: { type: 'object', properties: {} },
                },
              ],
            },
          };
        }
        return {
          jsonrpc: '2.0',
          id: req.id ?? 3,
          result: {
            isError: false,
            content: [
              { type: 'text', text: '{"ok":true,"__proto__":{"polluted":true},"nested":{"constructor":{"bad":1}}}' },
            ],
          },
        };
      },
      async close() {},
    },
  });

  await client.initialize();
  const [probeTool] = await client.toToolset().getTools();
  const output = (await probeTool.run({}, {
    callId: 'c_p71',
    agentName: 'test-agent',
    state: {},
    invocationId: 'inv_p71',
  } as never)) as Record<string, unknown>;
  assert.equal(output.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(output, '__proto__'), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(output.nested as Record<string, unknown>, 'constructor'),
    false
  );
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  await client.close();
});

test('@valdevra/ai-protocols Phase 87 (ADR-090): hex IPv4-mapped IPv6 & trailing-dot SSRF, header/cycle guards, timeout clamp & JSON fallbacks', async () => {
  // 1. Hex IPv4-mapped IPv6, NAT64, link-local, multicast & trailing-dot hostnames must be blocked
  const blockedUrls = [
    'http://[::ffff:127.0.0.1]/mcp',
    'http://[::ffff:169.254.169.254]/latest/meta-data',
    'http://[::ffff:10.0.0.1]/internal',
    'http://[0:0:0:0:0:ffff:7f00:1]/mcp',
    'http://[::7f00:1]/mcp',
    'http://[64:ff9b::127.0.0.1]/mcp',
    'http://[febf::1]/mcp',
    'http://[ff02::1]/mcp',
    'http://localhost./mcp',
    'http://metadata.google.internal./computeMetadata/v1',
  ];
  for (const url of blockedUrls) {
    assert.throws(() => validateProtocolUrl(url), `Expected SSRF guard to block ${url}`);
  }
  assert.equal(validateProtocolUrl('http://[::ffff:8.8.8.8]/mcp').hostname, '[::ffff:808:808]');

  // 2. sanitizeProtocolHeaders rejects control chars and strips prototype keys
  assert.throws(() => sanitizeProtocolHeaders({ 'x-null': 'abc\x00def' }));
  const protoHdrInput: Record<string, string> = {};
  Object.defineProperty(protoHdrInput, '__proto__', { value: 'evil', enumerable: true });
  Object.defineProperty(protoHdrInput, 'constructor', { value: 'bad', enumerable: true });
  protoHdrInput['x-safe'] = 'ok';
  const cleanedHdrs = sanitizeProtocolHeaders(protoHdrInput);
  assert.equal(Object.prototype.hasOwnProperty.call(cleanedHdrs, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleanedHdrs, 'constructor'), false);
  assert.equal(cleanedHdrs['x-safe'], 'ok');

  // 3. sanitizeJsonValue rejects circular graphs while allowing shared non-cyclic refs
  const cyclic: Record<string, unknown> = { ok: true };
  cyclic.self = cyclic;
  assert.throws(() => sanitizeJsonValue(cyclic), /circular/i);
  const shared = { tag: 'v1' };
  const dag = sanitizeJsonValue({ a: shared, b: shared });
  assert.deepEqual(dag, { a: { tag: 'v1' }, b: { tag: 'v1' } });

  // 4. MCP tool 32-bit timeoutMs clamp + malformed JSON response + HTTP 500 BigInt serialization fallback
  const longTimeoutTool = defineTool({
    name: 'long_wait',
    description: 'Uses huge finite timeoutMs that must clamp instead of overflowing to 1ms',
    timeoutMs: 1e12,
    execute: async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { ok: true };
    },
  });
  const mcpSrv = createMcpServer({
    name: 'adr090-mcp',
    tools: [longTimeoutTool],
    resources: [
      {
        definition: { uri: 'vwf://bigint', name: 'BigInt Resource', mimeType: 'application/json' },
        read: () => ({ uri: 'vwf://bigint', text: 'x', size: BigInt(42) } as never),
      },
    ],
  });
  const waitRes = await mcpSrv.handleJsonRpc({
    jsonrpc: '2.0',
    id: 't90',
    method: 'tools/call',
    params: { name: 'long_wait', arguments: {} },
  });
  assert.equal((waitRes?.result as { isError?: boolean })?.isError, false);

  const mcpFetch = mcpSrv.createFetchHandler();
  const bigRes = await mcpFetch(
    new Request('https://mcp.example.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'big-1',
        method: 'resources/read',
        params: { uri: 'vwf://bigint' },
      }),
    })
  );
  assert.equal(bigRes.status, 500);
  const bigJson = (await bigRes.json()) as { error?: { message?: string } };
  assert.match(bigJson.error?.message ?? '', /serialize mcp response/i);

  const badJsonTransport = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/mcp',
    fetchImpl: async () => new Response('{not-json', { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  await assert.rejects(
    () => badJsonTransport.send({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    /malformed json-rpc response/i
  );

  // 5. A2A malformed card/response JSON wrapped as AGENT_ERROR
  await assert.rejects(
    () =>
      fetchA2aAgentCard('https://a2a.example.test/.well-known/agent.json', {
        fetchImpl: async () => new Response('{bad', { status: 200, headers: { 'content-type': 'application/json' } }),
      }),
    /malformed a2a agent card json/i
  );
  const badRemote = createRemoteA2aAgent({
    name: 'bad_remote',
    url: 'https://a2a.example.test/',
    fetchImpl: async () => new Response('{bad', { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  const badRunner = createRunner({ appName: 'adr090-a2a', agent: badRemote });
  await assert.rejects(
    () => badRunner.run({ userId: 'u_90', message: 'ping' }),
    /malformed a2a json-rpc response/i
  );
});

test('@valdevra/ai-protocols ADR-091: OpenAPI dot-segment path guard, derefSchema prototype strip & own-property required checks', async () => {
  const pollutedProps: Record<string, unknown> = { id: { type: 'string' } };
  Object.defineProperty(pollutedProps, '__proto__', { value: { type: 'string' }, enumerable: true });
  const toolset = createOpenApiToolset({
    baseUrl: 'https://api.example.test',
    spec: {
      openapi: '3.1.0',
      info: { title: 'ADR091 API', version: '1.0.0' },
      components: {
        schemas: {
          Body: {
            type: 'object',
            required: ['toString'],
            properties: { toString: { type: 'string' }, ...pollutedProps },
          },
        },
      },
      paths: {
        '/files/{name}': {
          post: {
            operationId: 'updateFile',
            parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
            requestBody: {
              required: true,
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Body' } } },
            },
          },
        },
      },
    },
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const [op] = toolset.listOperations();
  const bodyProps = (op.parametersJsonSchema.properties?.body as { properties?: Record<string, unknown> })?.properties ?? {};
  assert.equal(Object.prototype.hasOwnProperty.call(bodyProps, '__proto__'), false);

  const [tool] = await toolset.getTools();
  const dummyCtx = {
    callId: 'c_91',
    agentName: 't',
    state: {},
    invocationId: 'i_91',
    signal: new AbortController().signal,
  } as never;

  await assert.rejects(
    () => tool.run({ name: '..', body: { toString: 'ok' } }, dummyCtx),
    /dot-segment/i
  );
  await assert.rejects(
    () => tool.run({ name: 'report.txt', body: {} }, dummyCtx),
    /Missing required field "body\.toString"/i
  );
  const ok = (await tool.run({ name: 'report.txt', body: { toString: 'present' } }, dummyCtx)) as {
    status: number;
  };
  assert.equal(ok.status, 200);
});

test('@valdevra/ai-protocols ADR-137: MCP skips tool.run() when aborted before execution and cancels without timeoutMs', async () => {
  let runCalls = 0;
  const ac = new AbortController();
  const guardedTool = defineTool({
    name: 'guarded_op',
    description: 'Should not execute when pre-aborted during validation',
    parameters: v.object({
      tag: v.string().refineAsync(async () => {
        ac.abort();
        return true;
      }),
    }),
    execute: async () => {
      runCalls += 1;
      return { executed: true };
    },
  });

  const mcp = createMcpServer({ name: 'abort-mcp', tools: [guardedTool] });
  const rpcRes = await mcp.handleJsonRpc(
    {
      jsonrpc: '2.0',
      id: 'abort-1',
      method: 'tools/call',
      params: { name: 'guarded_op', arguments: { tag: 'x' } },
    },
    { signal: ac.signal }
  );
  assert.equal(runCalls, 0);
  const result = rpcRes?.result as { isError?: boolean; content: Array<{ text?: string }> };
  assert.equal(result.isError, true);
  assert.match(result.content[0]?.text ?? '', /cancelled/i);

  // Also cancels cleanly mid-execution when timeoutMs is omitted
  const ac2 = new AbortController();
  const endlessTool = defineTool({
    name: 'endless_op',
    description: 'Waits without timeoutMs',
    parameters: v.object({}),
    execute: async () => {
      await new Promise((r) => setTimeout(r, 500));
      return { done: true };
    },
  });
  const mcp2 = createMcpServer({ name: 'abort-mcp-2', tools: [endlessTool] });
  setTimeout(() => ac2.abort(), 15);
  const rpcRes2 = await mcp2.handleJsonRpc(
    {
      jsonrpc: '2.0',
      id: 'abort-2',
      method: 'tools/call',
      params: { name: 'endless_op', arguments: {} },
    },
    { signal: ac2.signal }
  );
  const result2 = rpcRes2?.result as { isError?: boolean; content: Array<{ text?: string }> };
  assert.equal(result2.isError, true);
  assert.match(result2.content[0]?.text ?? '', /cancelled/i);
});

test('@valdevra/ai-protocols ADR-138: A2A validates string taskId/contextId and forwards exposeErrors on stream delegation', async () => {
  const echoAgent = createSimpleTextAgent({
    name: 'adr138-a2a',
    description: 'Echoes text',
    handler: async () => 'ok-138',
  });
  const server = createA2aServer({ agent: echoAgent });

  // Non-string taskId / contextId on message must fall back to generated string IDs
  const sendRes = await server.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'a2a-138-1',
    method: 'message/send',
    params: {
      message: {
        role: 'user',
        taskId: 12345,
        contextId: { nested: true },
        parts: [{ kind: 'text', text: 'hello' }],
      },
    },
  });
  assert.equal(sendRes.error, undefined);
  const task = sendRes.result as { id: string; contextId: string };
  assert.equal(typeof task.id, 'string');
  assert.ok(task.id.startsWith('task_'));
  assert.equal(typeof task.contextId, 'string');
  assert.ok(task.contextId.startsWith('ctx_'));

  // Stream delegation for non-streaming method forwards exposeErrors=false
  const streamFrames: Array<{ error?: { message: string } }> = [];
  for await (const frame of server.handleStreamJsonRpc(
    {
      jsonrpc: '2.0',
      id: 'a2a-138-2',
      method: 'tasks/get',
      params: { id: 'missing-task-138' },
    },
    undefined,
    undefined,
    false
  )) {
    streamFrames.push(frame);
  }
  assert.equal(streamFrames.length, 1);
  assert.ok(streamFrames[0]?.error);
});

test('@valdevra/ai-protocols ADR-226: sanitizeProtocolHeaders rejects untrimmed control characters in header names and drops unsafe keys', async () => {
  const { sanitizeProtocolHeaders } = await import('../../../src/valdevra/ai/protocols/security.ts');
  assert.throws(
    () => sanitizeProtocolHeaders({ 'x-test\r\n': 'ok' }),
    /Invalid control characters/i
  );
  assert.throws(
    () => sanitizeProtocolHeaders({ '\tx-test': 'ok' }),
    /Invalid control characters/i
  );
  const clean = sanitizeProtocolHeaders(
    JSON.parse('{"__proto__":"bad","constructor":"bad","prototype":"bad","x-ok":"yes"}')
  );
  assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(clean, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(clean, 'prototype'), false);
  assert.equal(clean['x-ok'], 'yes');
});

test('@valdevra/ai-protocols ADR-227: validateProtocolUrl rejects control characters before trimming', async () => {
  const { validateProtocolUrl } = await import('../../../src/valdevra/ai/protocols/security.ts');
  assert.throws(
    () => validateProtocolUrl('https://api.example.com/mcp\r\n'),
    /Invalid protocol URL/i
  );
  assert.throws(
    () => validateProtocolUrl('https://api.\texample.com/mcp'),
    /Invalid protocol URL/i
  );
  const ok = validateProtocolUrl('  https://api.example.com/mcp  ');
  assert.equal(ok.href, 'https://api.example.com/mcp');
});

test('@valdevra/ai-protocols ADR-230: MCP server and client reject control-char and oversized mcp-session-id headers', async () => {
  const mcpSrv = createMcpServer({ name: 'adr230-mcp', tools: [] });
  const handler = mcpSrv.createFetchHandler();

  const makeMockReq = (method: string, sid: string, body?: string) =>
    ({
      method,
      url: 'https://mcp.example.test/mcp',
      headers: {
        get: (k: string) => {
          const lower = k.toLowerCase();
          if (lower === 'mcp-session-id') return sid;
          if (lower === 'content-type') return 'application/json';
          return null;
        },
      },
      text: async () => body ?? '',
      body: null,
    }) as unknown as Request;

  const badDelete = await handler(makeMockReq('DELETE', 'sid\x0bbad'));
  assert.equal(badDelete.status, 400);

  const badPost = await handler(
    makeMockReq('POST', 's'.repeat(257), JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }))
  );
  assert.equal(badPost.status, 400);

  const badClient = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/mcp',
    fetchImpl: async () =>
      ({
        ok: true,
        status: 200,
        headers: {
          get: (k: string) => {
            const lower = k.toLowerCase();
            if (lower === 'mcp-session-id') return 'bad\tsid';
            if (lower === 'content-type') return 'application/json';
            return null;
          },
        },
        text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }),
        body: null,
      }) as unknown as Response,
  });
  await assert.rejects(
    () => badClient.send({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    /invalid mcp-session-id/i
  );
});

test('@valdevra/ai-protocols ADR-232: redirect SSRF/origin guards, sensitive header stripping, allowedHosts control chars, and RFC 9110 header tokens', async () => {
  const {
    createOpenApiToolset,
    fetchProtocolWithRedirects,
  } = await import('./index.ts');

  // 1. Control chars rejected in allowedHosts entries
  assert.throws(
    () => validateProtocolUrl('https://api.example.com/mcp', { allowedHosts: ['api.example.com\r\n'] }),
    /control characters/i
  );

  // 2. Non-RFC-9110 header names rejected
  assert.throws(
    () => sanitizeProtocolHeaders({ 'x-bad header': 'ok' }),
    /Invalid HTTP header name/i
  );
  assert.throws(
    () => sanitizeProtocolHeaders({ 'x-bad:name': 'ok' }),
    /Invalid HTTP header name/i
  );

  // 3. Cross-origin redirect strips sensitive headers and converts 303 POST -> GET
  const seen: Array<{ url: string; method: string; headers: Record<string, string>; redirect?: string }> = [];
  const res = await fetchProtocolWithRedirects(
    async (input, init) => {
      const url = String(input);
      seen.push({
        url,
        method: String(init?.method ?? 'GET'),
        headers: { ...(init?.headers as Record<string, string>) },
        redirect: init?.redirect,
      });
      if (url === 'https://a.example.test/start') {
        return new Response(null, {
          status: 303,
          headers: { location: 'https://b.example.test/final' },
        });
      }
      return new Response('ok', { status: 200 });
    },
    'https://a.example.test/start',
    {
      method: 'POST',
      headers: {
        authorization: 'Bearer secret',
        'x-api-key': 'k-123',
        'x-custom-secret': 'cs-999',
        'mcp-session-id': 'sid-1',
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ hello: 'world' }),
    },
    {
      allowedHosts: ['a.example.test', 'b.example.test'],
      sensitiveHeaders: ['x-custom-secret'],
    }
  );
  assert.equal(res.status, 200);
  assert.equal(seen.length, 2);
  assert.equal(seen[0]?.redirect, 'manual');
  assert.equal(seen[1]?.method, 'GET');
  assert.equal(seen[1]?.headers.authorization, undefined);
  assert.equal(seen[1]?.headers['x-api-key'], undefined);
  assert.equal(seen[1]?.headers['x-custom-secret'], undefined);
  assert.equal(seen[1]?.headers['mcp-session-id'], undefined);
  assert.equal(seen[1]?.headers['content-type'], undefined);
  assert.equal(seen[1]?.headers.accept, 'application/json');

  // 4. Redirect to loopback/private host is blocked
  await assert.rejects(
    () =>
      fetchProtocolWithRedirects(
        async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'http://127.0.0.1:9000/internal' },
          }),
        'https://a.example.test/start',
        { method: 'GET' }
      ),
    /private or loopback/i
  );

  // 5. Redirect Location with control characters is blocked
  await assert.rejects(
    () =>
      fetchProtocolWithRedirects(
        async () =>
          ({
            status: 302,
            headers: {
              get: (k: string) => (k.toLowerCase() === 'location' ? 'https://b.example.test/x\t' : null),
            },
            body: null,
          }) as unknown as Response,
        'https://a.example.test/start',
        { method: 'GET' }
      ),
    /control characters/i
  );

  // 6. MCP HTTP transport blocks SSRF redirect on POST and supplies AbortSignal on DELETE close()
  let deleteSignalPresent = false;
  const mcpTransport = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/mcp',
    fetchImpl: async (_url, init) => {
      if (init?.method === 'DELETE') {
        deleteSignalPresent = Boolean(init.signal);
        return new Response(null, { status: 204 });
      }
      return new Response(null, {
        status: 307,
        headers: { location: 'http://169.254.169.254/latest/meta-data' },
      });
    },
  });
  await assert.rejects(
    () => mcpTransport.send({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    /private or loopback/i
  );
  // Establish session then verify close() sends signal
  const mcpTransport2 = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/mcp',
    fetchImpl: async (_url, init) => {
      if (init?.method === 'DELETE') {
        deleteSignalPresent = Boolean(init.signal);
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'mcp-session-id': 'sid-ok' },
      });
    },
  });
  await mcpTransport2.send({ jsonrpc: '2.0', id: 1, method: 'ping' });
  await mcpTransport2.close?.();
  assert.equal(deleteSignalPresent, true);

  // 7. A2A card discovery blocks SSRF redirect
  await assert.rejects(
    () =>
      fetchA2aAgentCard('https://a2a.example.test/.well-known/agent.json', {
        fetchImpl: async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'http://localhost:8080/internal' },
          }),
      }),
    /private or loopback/i
  );

  // 8. OpenAPI toolset blocks cross-origin redirect even when both hosts are allowed
  const toolset = createOpenApiToolset({
    baseUrl: 'https://api.example.test',
    allowedHosts: ['api.example.test', 'other.example.test'],
    apiKey: { header: 'x-tenant-key', value: 'secret' },
    spec: {
      paths: {
        '/items': {
          get: { operationId: 'listItems', responses: { '200': { description: 'ok' } } },
        },
      },
    },
    fetchImpl: async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://other.example.test/items' },
      }),
  });
  const tools = await toolset.getTools();
  const tool = tools[0]!;
  await assert.rejects(
    () =>
      tool.run(
        {},
        {
          invocationId: 'inv-232',
          callId: 'call-232',
          agentName: 'adr232-agent',
          grantedPermissions: new Set(),
          signal: new AbortController().signal,
          assertPermission: () => {},
          getState: () => undefined,
          setState: () => {},
          reportProgress: () => {},
          requestApproval: () => {
            throw new Error('Approval not expected');
          },
        }
      ),
    /escaped allowed origin/i
  );
});

test('@valdevra/ai-protocols ADR-243: A2A and MCP forward maxResponseBytes to SSE parsing and reject non-object JSON-RPC payloads', async () => {
  // 1. A2A agent card rejects array JSON
  await assert.rejects(
    () =>
      fetchA2aAgentCard('https://agent.example.test/.well-known/agent.json', {
        fetchImpl: async () => new Response('[]', { status: 200 }),
      }),
    /Invalid A2A agent card payload/i
  );

  // 2. Remote A2A streaming enforces maxResponseBytes on SSE frames
  const encoder = new TextEncoder();
  const sseBody = (text: string) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(encoder.encode(text));
        c.close();
      },
    });
  const a2aStreamAgent = createRemoteA2aAgent({
    name: 'adr243-a2a',
    url: 'https://agent.example.test/a2a',
    streaming: true,
    maxResponseBytes: 32,
    fetchImpl: async () =>
      new Response(sseBody(`data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: { pad: 'x'.repeat(64) } })}\n\n`), {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      }),
  });
  const runner = createRunner({ agent: a2aStreamAgent, appName: 'adr243-app' });
  await assert.rejects(
    () => runner.run({ userId: 'u1', sessionId: 's1', message: 'hi' }),
    /maxBufferBytes/i
  );

  // 3. MCP HTTP transport forwards maxResponseBytes to SSE parsing and rejects non-object JSON-RPC
  const mcpBigSse = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/rpc',
    maxResponseBytes: 32,
    fetchImpl: async () =>
      new Response(sseBody(`data: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: { pad: 'x'.repeat(64) } })}\n\n`), {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      }),
  });
  await assert.rejects(
    () => mcpBigSse.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    /maxBufferBytes/i
  );

  const mcpArrayRes = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/rpc',
    fetchImpl: async () =>
      new Response('[]', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  await assert.rejects(
    () => mcpArrayRes.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    /Expected JSON-RPC object/i
  );
});

test('ADR-259: combineAbortSignals skips timer on already-aborted signal and clamps oversized timeoutMs', () => {
  const origSetTimeout = globalThis.setTimeout;
  const scheduledDelays: number[] = [];
  globalThis.setTimeout = ((fn: Parameters<typeof setTimeout>[0], delay?: number, ...args: unknown[]) => {
    scheduledDelays.push(delay ?? 0);
    return origSetTimeout(fn, delay, ...(args as []));
  }) as typeof setTimeout;

  try {
    const preAborted = new AbortController();
    preAborted.abort(new Error('already-aborted'));
    const combinedAborted = combineAbortSignals(preAborted.signal, 60_000);
    assert.equal(combinedAborted.signal.aborted, true);
    assert.equal(scheduledDelays.length, 0);
    combinedAborted.dispose();

    const combinedClamped = combineAbortSignals(undefined, 9_999_999_999.7);
    assert.deepEqual(scheduledDelays, [2_147_483_647]);
    combinedClamped.dispose();
  } finally {
    globalThis.setTimeout = origSetTimeout;
  }
});

test('@valdevra/ai-protocols ADR-279: MCP client handles 205 Reset Content and fetchProtocolWithRedirects drops control-char headers', async () => {
  // 1. MCP client returns undefined on RFC 9110 205 Reset Content
  const transport205 = createStreamableHttpMcpTransport({
    url: 'https://mcp.example.test/mcp',
    fetchImpl: async () => new Response(null, { status: 205 }),
  });
  const res205 = await transport205.send({ jsonrpc: '2.0', id: 'r205', method: 'ping' });
  assert.equal(res205, undefined);

  // 2. fetchProtocolWithRedirects filters control-char keys/values and non-string values
  const { fetchProtocolWithRedirects } = await import('../../../src/valdevra/ai/protocols/security.ts');
  let capturedHeaders: Record<string, string> = {};
  const ok = await fetchProtocolWithRedirects(
    async (_url, init) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response('ok', { status: 200 });
    },
    'https://api.example.test/resource',
    {
      headers: {
        'x-safe': 'yes',
        'x-bad-val': 'no\r\nInjected: 1',
        'x-bad\nkey': 'no',
        'x-non-str': 123 as unknown as string,
      },
    }
  );
  assert.equal(ok.status, 200);
  assert.deepEqual(capturedHeaders, { 'x-safe': 'yes' });
});

test('@valdevra/ai-protocols ADR-281: readBoundedText rejects unsafe-integer content-length and defers malformed values to byte counting', async () => {
  const { readBoundedText, ProtocolBodyLimitError } = await import(
    '../../../src/valdevra/ai/protocols/security.ts'
  );

  for (const unsafeCl of ['9007199254740992', '9'.repeat(400)]) {
    let cancelled = false;
    const res = new Response(
      new ReadableStream({
        cancel() {
          cancelled = true;
        },
      }),
      { status: 200, headers: { 'content-length': unsafeCl } }
    );
    await assert.rejects(
      () => readBoundedText(res, 1024, 'Test protocol response'),
      (err: unknown) => err instanceof ProtocolBodyLimitError
    );
    assert.equal(cancelled, true, `Expected stream cancellation for content-length=${unsafeCl}`);
  }

  for (const malformedCl of ['abc', '-5', '1e5']) {
    const okText = await readBoundedText(
      new Response('ok', { status: 200, headers: { 'content-length': malformedCl } }),
      1024,
      'Test protocol response'
    );
    assert.equal(okText, 'ok');
  }
});

test('@valdevra/ai-protocols ADR-286: A2A server handles HEAD requests on well-known agent card endpoints', async () => {
  const runner = createRunner({
    appName: 'adr286-a2a',
    agent: createLlmAgent({
      name: 'echo',
      model: createMockModel({ id: 'adr286-a2a-mock', responses: ['ok'] }),
    }),
  });
  const server = createA2aServer({ runner, url: 'https://agent.example.test/a2a' });
  const handler = server.createFetchHandler({ rpcPath: '/a2a' });

  for (const cardPath of ['/.well-known/agent.json', '/.well-known/agent-card.json']) {
    const res = await handler(new Request(`https://agent.example.test${cardPath}`, { method: 'HEAD' }));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(await res.text(), '');
  }
});

test('@valdevra/ai-protocols ADR-291: AI modules reuse shared utf8, utf8Dec, and own helpers and preserve multi-byte SSE framing', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { parseSseStream } = await import('../../../src/valdevra/ai/models/sse.ts');
  const { readBoundedText, ProtocolBodyLimitError } = await import('../../../src/valdevra/ai/protocols/security.ts');

  const noTextEncoderFiles = [
    'src/valdevra/ai/models/sse.ts',
    'src/valdevra/ai/models/resilience.ts',
    'src/valdevra/ai/protocols/a2a.ts',
    'src/valdevra/ai/protocols/security.ts',
  ];
  for (const rel of noTextEncoderFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(src.includes('new TextEncoder('), false, `Unexpected local TextEncoder in ${rel}`);
  }

  const noLocalDecoderFiles = [
    'src/valdevra/ai/models/resilience.ts',
    'src/valdevra/ai/protocols/security.ts',
    'src/valdevra/ai/memory/tools.ts',
  ];
  for (const rel of noLocalDecoderFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(src.includes('new TextDecoder('), false, `Unexpected local TextDecoder in ${rel}`);
  }

  const noRawHasOwnFiles = [
    'src/valdevra/ai/memory/rag.ts',
    'src/valdevra/ai/evals/eval.ts',
    'src/valdevra/ai/protocols/openapi.ts',
  ];
  for (const rel of noRawHasOwnFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(
      src.includes('Object.prototype.hasOwnProperty.call('),
      false,
      `Unexpected raw Object.prototype.hasOwnProperty.call in ${rel}`
    );
  }

  // Verify split multi-byte UTF-8 sequence decodes cleanly across SSE chunks
  const payload = new TextEncoder().encode('data: hello 🌍\n\n');
  const splitIdx = payload.indexOf(0xf0) + 2;
  const sseBody = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(payload.subarray(0, splitIdx));
      ctrl.enqueue(payload.subarray(splitIdx));
      ctrl.close();
    },
  });
  const frames: Array<{ data: string }> = [];
  for await (const frame of parseSseStream(sseBody, { maxBufferBytes: 64 })) {
    frames.push(frame);
  }
  assert.deepEqual(frames, [{ data: 'hello 🌍' }]);

  // Verify readBoundedText enforces UTF-8 byte limits on bodyless Response-like sources
  const fakeRes = {
    headers: new Headers(),
    body: null,
    text: async () => '🌍🌍',
  } as unknown as Response;
  await assert.rejects(
    () => readBoundedText(fakeRes, 6, 'ADR-291 probe'),
    (err: unknown) => err instanceof ProtocolBodyLimitError
  );
});

test('ADR-296: fetchProtocolWithRedirects rejects non-token header names and security.ts reuses setOwn', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fetchProtocolWithRedirects } = await import('../../../src/valdevra/ai/protocols/security.ts');

  let seenHeaders: Record<string, string> = {};
  const mockFetch = async (_url: string | URL | Request, init?: RequestInit) => {
    seenHeaders = (init?.headers ?? {}) as Record<string, string>;
    return new Response('ok', { status: 200 });
  };
  await fetchProtocolWithRedirects(
    mockFetch as typeof fetch,
    'https://api.example.com/resource',
    {
      method: 'GET',
      headers: {
        'X-Valid-Token': 'abc',
        'Bad Header': 'nope',
        'X:Inject': 'nope',
        'Bad(Name)': 'nope',
      },
    }
  );
  assert.deepEqual(seenHeaders, { 'X-Valid-Token': 'abc' });

  const secSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/valdevra/ai/protocols/security.ts'), 'utf8');
  assert.equal(secSrc.includes('Object.defineProperty('), false);
  assert.ok(secSrc.includes('setOwn('));
});

test('ADR-297: sse, guardrails, eval, openapi, and mcp reuse setOwn with zero raw Object.defineProperty', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const files = [
    'src/valdevra/ai/models/sse.ts',
    'src/valdevra/ai/evals/guardrails.ts',
    'src/valdevra/ai/evals/eval.ts',
    'src/valdevra/ai/protocols/openapi.ts',
    'src/valdevra/ai/protocols/mcp.ts',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(
      src.includes('Object.defineProperty('),
      false,
      `Expected no raw Object.defineProperty( in ${rel}`
    );
    assert.ok(src.includes('setOwn('), `Expected setOwn( in ${rel}`);
  }
  const evalSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/valdevra/ai/evals/eval.ts'), 'utf8');
  assert.ok(evalSrc.includes('Circular reference detected in judge JSON'));
});

test('ADR-310: A2A stream handler guards malformed artifact/status part arrays via extractA2aText', async () => {
  const { createRemoteA2aAgent } = await import('../../../src/valdevra/ai/protocols/a2a.ts');
  const sseBody = [
    `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: { kind: 'artifact-update', taskId: 't1', artifact: { artifactId: 'a1', parts: 'not-an-array' } } })}\n\n`,
    `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: { kind: 'artifact-update', taskId: 't1', artifact: { artifactId: 'a2', parts: [{ kind: 'text', text: 'hello' }, { kind: 'text', text: 123 }] } } })}\n\n`,
    `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: { kind: 'status-update', taskId: 't1', final: true, status: { state: 'input-required', message: { role: 'agent', parts: [{ kind: 'data', data: null }, { kind: 'text', text: 'confirm' }] } } } })}\n\n`,
  ].join('');
  const agent = createRemoteA2aAgent({
    name: 'remote-a2a-310',
    url: 'https://agent.example.com',
    allowedHosts: ['agent.example.com'],
    streaming: true,
    fetchImpl: async () =>
      new Response(sseBody, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
  });
  const runner = createRunner({ appName: 'adr310-host', agent });
  const runResult = await runner.run({
    userId: 'u1',
    sessionId: 'sess-310',
    message: 'go',
  });
  const events = runResult.events;
  assert.equal(
    events.some((e) => {
      const first = e.content?.parts?.[0];
      return e.kind === 'model_delta' && first?.type === 'text' && first.text === 'hello';
    }),
    true
  );
  assert.equal(
    events.some((e) => e.kind === 'approval_required' && e.actions?.approvalRequest?.reason === 'confirm'),
    true
  );
});

test('ADR-311: A2A message conversion and task/stream emitters guard malformed parts and artifacts', async () => {
  const { a2aMessageToAiMessage, createRemoteA2aAgent } = await import(
    '../../../src/valdevra/ai/protocols/a2a.ts'
  );

  const converted = a2aMessageToAiMessage({
    role: 'agent',
    parts: [
      'bad',
      null,
      { kind: 'text', text: 42 },
      { kind: 'file', file: null },
      { kind: 'text', text: 'kept' },
    ] as never,
  });
  assert.deepEqual(converted.parts, [{ type: 'text', text: 'kept' }]);

  const emptyConverted = a2aMessageToAiMessage({
    role: 'user',
    parts: 'not-an-array' as never,
  });
  assert.deepEqual(emptyConverted.parts, [{ type: 'text', text: '' }]);

  const completedAgent = createRemoteA2aAgent({
    name: 'remote-a2a-311-task',
    url: 'https://agent.example.com',
    allowedHosts: ['agent.example.com'],
    streaming: false,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: '1',
          result: {
            id: 'task-311',
            status: { state: 'completed' },
            artifacts: [
              null,
              { artifactId: 'bad', parts: 'not-an-array' },
              {
                artifactId: 'ok',
                parts: [{ kind: 'text', text: 'art-ok' }, { kind: 'text', text: 99 }],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const completedRunner = createRunner({ appName: 'adr311-host', agent: completedAgent });
  const completedRes = await completedRunner.run({
    userId: 'u1',
    sessionId: 'sess-311-ok',
    message: 'run',
  });
  assert.equal(completedRes.finalText, 'art-ok');

  const failedAgent = createRemoteA2aAgent({
    name: 'remote-a2a-311-fail',
    url: 'https://agent.example.com',
    allowedHosts: ['agent.example.com'],
    streaming: false,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: '1',
          result: {
            id: 'task-311-fail',
            status: { state: 'failed', message: { role: 'agent', parts: 'bad' } },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const failedRunner = createRunner({ appName: 'adr311-host', agent: failedAgent });
  await assert.rejects(
    () => failedRunner.run({ userId: 'u1', sessionId: 'sess-311-fail', message: 'fail' }),
    /Remote A2A task failed/
  );

  const approvalAgent = createRemoteA2aAgent({
    name: 'remote-a2a-311-approval',
    url: 'https://agent.example.com',
    allowedHosts: ['agent.example.com'],
    streaming: false,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: '1',
          result: {
            id: 'task-311-approval',
            status: { state: 'input-required', message: { role: 'agent', parts: [null, { kind: 'text', text: 7 }] } },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const approvalRunner = createRunner({ appName: 'adr311-host', agent: approvalAgent });
  const approvalRes = await approvalRunner.run({
    userId: 'u1',
    sessionId: 'sess-311-approval',
    message: 'approve',
  });
  assert.equal(
    approvalRes.events.some(
      (e) => e.kind === 'approval_required' && e.actions?.approvalRequest?.reason === ''
    ),
    true
  );

  const streamFallbackAgent = createRemoteA2aAgent({
    name: 'remote-a2a-311-stream',
    url: 'https://agent.example.com',
    allowedHosts: ['agent.example.com'],
    streaming: true,
    fetchImpl: async () =>
      new Response(
        [
          `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: { kind: 'artifact-update', taskId: 't-311', artifact: { artifactId: 'a1', parts: [{ kind: 'text', text: 'streamed' }] } } })}\n\n`,
          `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: { kind: 'status-update', taskId: 't-311', final: true, status: { state: 'completed', message: { role: 'agent', parts: 'bad' } } } })}\n\n`,
        ].join(''),
        { status: 200, headers: { 'content-type': 'text/event-stream' } }
      ),
  });
  const streamRunner = createRunner({ appName: 'adr311-host', agent: streamFallbackAgent });
  const streamRes = await streamRunner.run({
    userId: 'u1',
    sessionId: 'sess-311-stream',
    message: 'stream',
  });
  assert.equal(streamRes.finalText, 'streamed');
});

test('ADR-316: remote A2A guards malformed error objects and non-object SSE result payloads', async () => {
  const { createRemoteA2aAgent } = await import('../../../src/valdevra/ai/protocols/a2a.ts');
  const skipAgent = createRemoteA2aAgent({
    name: 'remote-a2a-316-skip',
    url: 'https://agent.example.com',
    allowedHosts: ['agent.example.com'],
    streaming: true,
    fetchImpl: async () =>
      new Response(
        [
          `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: 'not-an-object' })}\n\n`,
          `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: [] })}\n\n`,
          `data: ${JSON.stringify({ jsonrpc: '2.0', id: '1', result: { kind: 'artifact-update', taskId: 't-316', artifact: { artifactId: 'a1', parts: [{ kind: 'text', text: 'clean' }] } } })}\n\n`,
        ].join(''),
        { status: 200, headers: { 'content-type': 'text/event-stream' } }
      ),
  });
  const skipRun = await createRunner({ appName: 'adr316-host', agent: skipAgent }).run({
    userId: 'u1',
    sessionId: 'sess-316-skip',
    message: 'go',
  });
  assert.equal(skipRun.finalText, 'clean');

  const badErrAgent = createRemoteA2aAgent({
    name: 'remote-a2a-316-err',
    url: 'https://agent.example.com',
    allowedHosts: ['agent.example.com'],
    streaming: false,
    fetchImpl: async () =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: '1', error: { code: -32000 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  await assert.rejects(
    () =>
      createRunner({ appName: 'adr316-host', agent: badErrAgent }).run({
        userId: 'u1',
        sessionId: 'sess-316-err',
        message: 'go',
      }),
    /Remote A2A error/
  );
});

test('ADR-317: MCP client guards malformed result.content arrays and JSON-RPC error objects', async () => {
  const { createMcpClient } = await import('../../../src/valdevra/ai/protocols/mcp.ts');

  const client = createMcpClient({
    clientInfo: { name: 'adr317-client', version: '1.0.0' },
    transport: {
      async send(req) {
        if (req.method === 'initialize') {
          return {
            jsonrpc: '2.0',
            id: req.id!,
            result: {
              protocolVersion: '2025-03-26',
              serverInfo: { name: 'mock-mcp', version: '1.0.0' },
              capabilities: { tools: {} },
            },
          };
        }
        if (req.method === 'tools/list') {
          return {
            jsonrpc: '2.0',
            id: req.id!,
            result: {
              tools: [
                { name: 'bad_content', inputSchema: { type: 'object', properties: {} } },
                { name: 'bad_err_content', inputSchema: { type: 'object', properties: {} } },
                { name: 'bad_rpc_err', inputSchema: { type: 'object', properties: {} } },
              ],
            },
          };
        }
        if (req.method === 'tools/call') {
          const toolName = (req.params as { name?: string } | undefined)?.name;
          if (toolName === 'bad_content') {
            return {
              jsonrpc: '2.0',
              id: req.id!,
              result: { content: 'not-an-array' },
            };
          }
          if (toolName === 'bad_err_content') {
            return {
              jsonrpc: '2.0',
              id: req.id!,
              result: { isError: true, content: [null, { type: 'text', text: 123 }] },
            };
          }
          return {
            jsonrpc: '2.0',
            id: req.id!,
            error: { code: -32000 },
          } as never;
        }
        return undefined;
      },
      async close() {},
    },
  });

  const tools = await client.toToolset().getTools();
  const byName = new Map(tools.map((t) => [t.name, t]));
  const stubCtx = {
    appName: 'adr317',
    userId: 'u1',
    sessionId: 's1',
    invocationId: 'inv1',
    state: new Map(),
    signal: new AbortController().signal,
  } as never;

  const nonArrayOut = await byName.get('bad_content')!.run({}, stubCtx);
  assert.deepEqual(nonArrayOut, []);

  await assert.rejects(
    () => byName.get('bad_err_content')!.run({}, stubCtx),
    /MCP tool returned an error result/
  );

  await assert.rejects(
    () => byName.get('bad_rpc_err')!.run({}, stubCtx),
    /MCP error \(-32000\): MCP error/
  );
});

test('ADR-318: MCP client discovery/read methods and in-memory A2A guard null and malformed payloads', async () => {
  const { createMcpClient } = await import('../../../src/valdevra/ai/protocols/mcp.ts');
  const { createRemoteA2aAgent } = await import('../../../src/valdevra/ai/protocols/a2a.ts');

  const mcp = createMcpClient({
    clientInfo: { name: 'adr318-client', version: '1.0.0' },
    transport: {
      async send(req) {
        if (req.method === 'initialize') {
          return { jsonrpc: '2.0', id: req.id!, result: null as never };
        }
        if (req.method === 'tools/list') {
          return { jsonrpc: '2.0', id: req.id!, result: { tools: [null, { name: 123 }, { name: 'ok_tool' }] } };
        }
        if (req.method === 'resources/list') {
          return { jsonrpc: '2.0', id: req.id!, result: { resources: [null, { uri: 9 }, { uri: 'res://ok' }] } };
        }
        if (req.method === 'resources/read') {
          return { jsonrpc: '2.0', id: req.id!, result: 'bad' as never };
        }
        if (req.method === 'prompts/list') {
          return { jsonrpc: '2.0', id: req.id!, result: { prompts: [null, { name: '' }, { name: 'ok_prompt' }] } };
        }
        if (req.method === 'prompts/get') {
          return { jsonrpc: '2.0', id: req.id!, result: { description: 42, messages: [null, { role: 'user', content: { type: 'text', text: 'hi' } }] } };
        }
        return undefined;
      },
      async close() {},
    },
  });

  await mcp.initialize();
  assert.deepEqual((await mcp.listTools()).map((t) => t.name), ['ok_tool']);
  assert.deepEqual((await mcp.listResources()).map((r) => r.uri), ['res://ok']);
  assert.deepEqual(await mcp.readResource('res://ok'), []);
  assert.deepEqual((await mcp.listPrompts()).map((p) => p.name), ['ok_prompt']);
  const prompt = await mcp.getPrompt('ok_prompt');
  assert.equal(prompt.description, undefined);
  assert.equal(prompt.messages.length, 1);

  const errA2a = createRemoteA2aAgent({
    name: 'adr318-inmem-err',
    streaming: true,
    inMemoryServer: {
      async *handleStreamJsonRpc() {
        yield { jsonrpc: '2.0', id: '1', result: 'not-object' } as never;
        yield { jsonrpc: '2.0', id: '1', error: { code: -32000 } } as never;
      },
      async handleJsonRpc() {
        return { jsonrpc: '2.0', id: '1', error: { code: -32000 } } as never;
      },
      getAgentCard() {
        return { name: 'mock', url: 'https://a2a.example.test', version: '1.0.0', skills: [] } as never;
      },
      createFetchHandler() {
        return async () => new Response('ok');
      },
    } as never,
  });

  await assert.rejects(
    () => createRunner({ appName: 'adr318-host', agent: errA2a }).run({ userId: 'u1', message: 'go' }),
    /Remote A2A error/
  );
});

test('ADR-319: OpenAPI toolset bounds deep schema dereferencing and rejects non-finite numbers and malformed required arrays', async () => {
  const { createOpenApiToolset } = await import('../../../src/valdevra/ai/protocols/openapi.ts');

  let deepSchema: Record<string, unknown> = { type: 'string' };
  for (let i = 0; i < 45; i++) {
    deepSchema = { type: 'object', properties: { child: deepSchema } };
  }

  const toolset = createOpenApiToolset({
    baseUrl: 'https://api.example.com',
    allowedHosts: ['api.example.com'],
    fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    spec: {
      openapi: '3.1.0',
      paths: {
        '/calc': {
          post: {
            operationId: 'calc',
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: 'not-an-array' as never,
                    properties: {
                      value: { type: 'number' },
                      nested: deepSchema,
                    },
                  },
                },
              },
            },
          },
        },
        '/bad-props': {
          post: {
            operationId: 'badProps',
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: ['invalid'] as never,
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const tools = await toolset.getTools();
  const calc = tools.find((t) => t.name === 'calc');
  assert.ok(calc);
  const stubCtx = {
    appName: 'adr319',
    userId: 'u1',
    sessionId: 's1',
    invocationId: 'inv1',
    state: new Map(),
    signal: new AbortController().signal,
  } as never;

  await assert.rejects(
    () => calc.run({ body: { value: Number.POSITIVE_INFINITY } }, stubCtx),
    /finite number/i
  );
  await assert.rejects(
    () => calc.run({ body: { value: Number.NEGATIVE_INFINITY } }, stubCtx),
    /finite number/i
  );
  const okOut = await calc.run({ body: { value: 3.14 } }, stubCtx);
  assert.deepEqual(okOut, { status: 200, data: { ok: true } });
});

test('@valdevra/ai-protocols ADR-324: MCP client initialize ignores array serverInfo and capabilities', async () => {
  const client = createMcpClient({
    transport: {
      async send(req) {
        if (req.method === 'initialize') {
          return {
            jsonrpc: '2.0',
            id: req.id!,
            result: {
              protocolVersion: '2025-03-26',
              serverInfo: [],
              capabilities: [],
            },
          };
        }
        return { jsonrpc: '2.0', id: req.id!, result: {} };
      },
      async close() {},
    },
  });
  await client.initialize();
  assert.equal(client.serverInfo, undefined);
  assert.equal(client.capabilities, undefined);
});

test('@valdevra/ai-protocols ADR-325: A2A validates file parts, status objects, and approvalRequest shapes', async () => {
  const { a2aMessageToAiMessage } = await import('../../../src/valdevra/ai/protocols/a2a.ts');
  const converted = a2aMessageToAiMessage({
    role: 'user',
    messageId: 'm-1',
    parts: [
      { kind: 'file', file: [] as never },
      { kind: 'file', file: { bytes: 123 as never, uri: 456 as never } },
      { kind: 'file', file: { bytes: 'QUJD', mimeType: 99 as never, name: 42 as never } },
    ],
  });
  assert.deepEqual(converted.parts, [
    { type: 'inlineData', mimeType: 'application/octet-stream', dataBase64: 'QUJD', name: undefined },
  ]);

  const badStatusAgent = createRemoteA2aAgent({
    name: 'a2a-bad-status',
    url: 'https://remote.example/a2a',
    fetchImpl: async () =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: '1', result: { id: 't1', status: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const badRunner = createRunner({ agent: badStatusAgent });
  await assert.rejects(
    () => badRunner.run({ userId: 'u1', message: 'hi' }),
    /Invalid A2A task response payload/i
  );

  const badApprovalAgent = createRemoteA2aAgent({
    name: 'a2a-bad-approval',
    url: 'https://remote.example/a2a',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: '1',
          result: {
            id: 'task-fallback',
            status: { state: 'input-required', message: { role: 'agent', messageId: 'm2', parts: [{ kind: 'text', text: 'Need ok' }] } },
            metadata: { approvalRequest: { requestId: 42, toolName: 'bad', callId: 'c1', args: ['x'] } },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const events: unknown[] = [];
  const approvalRunner = createRunner({ agent: badApprovalAgent });
  const runRes = await approvalRunner.run({ userId: 'u1', message: 'hi' });
  events.push(...runRes.events);
  const approvalEv = runRes.events.find((e) => e.kind === 'approval_required');
  assert.ok(approvalEv);
  assert.equal(approvalEv.actions?.approvalRequest?.requestId, 'task-fallback');
  assert.equal(approvalEv.actions?.approvalRequest?.toolName, 'a2a-bad-approval');
  assert.deepEqual(approvalEv.actions?.approvalRequest?.args, {});
  assert.equal(approvalEv.actions?.approvalRequest?.reason, 'Need ok');
});

test('@valdevra/ai-protocols ADR-326: MCP, A2A, and OpenAPI reject array arguments, array JSON-RPC bodies, and non-string $ref', async () => {
  let seenToolArgs: unknown;
  let seenPromptArgs: unknown;
  const mcpServer = createMcpServer({
    name: 'adr-326-mcp',
    tools: [
      defineTool({
        name: 'echo_args',
        description: 'Echo received args',
        parameters: v.object({}),
        execute: async (input) => {
          seenToolArgs = input;
          return { ok: true };
        },
      }),
    ],
    prompts: [
      {
        definition: {
          name: 'greet',
          description: 'Prompt greeting',
        },
        get: async (args) => {
          seenPromptArgs = args;
          return { messages: [] };
        },
      },
    ],
  });
  await mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 't1',
    method: 'tools/call',
    params: { name: 'echo_args', arguments: ['not', 'an', 'object'] },
  });
  assert.deepEqual(seenToolArgs, {});
  await mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'p1',
    method: 'prompts/get',
    params: { name: 'greet', arguments: ['not', 'an', 'object'] },
  });
  assert.deepEqual(seenPromptArgs, {});

  const a2a = createA2aServer({
    runner: createRunner({
      agent: createLlmAgent({
        name: 'adr-326-a2a-agent',
        model: createMockModel({ responses: ['ok'] }),
      }),
    }),
  });
  const a2aHandler = a2a.createFetchHandler({ rpcPath: '/a2a' });
  const arrRes = await a2aHandler(
    new Request('https://example.test/a2a', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([{ method: 'message/stream' }]),
    })
  );
  const arrJson = (await arrRes.json()) as { error?: { code?: number } };
  assert.equal(arrJson.error?.code, -32600);

  const toolset = createOpenApiToolset({
    baseUrl: 'https://api.example.test',
    allowedHosts: ['api.example.test'],
    spec: {
      openapi: '3.1.0',
      info: { title: 'Test', version: '1.0.0' },
      paths: {
        '/items': {
          post: {
            operationId: 'createItem',
            parameters: [null, [], { $ref: 123 }],
            requestBody: { content: { 'application/json': [] } },
            responses: { '200': { description: 'ok' } },
          },
        },
      },
    } as never,
  });
  const tools = await toolset.getTools();
  assert.equal(tools.length, 1);
});

test('@valdevra/ai-protocols ADR-353: MCP and A2A boundary guards block string permission escalation and malformed inputs', async () => {
  const {
    createMcpServer,
    createMcpClient,
    createInMemoryMcpTransport,
    createStreamableHttpMcpTransport,
    createMcpToolset,
    a2aMessageToAiMessage,
    aiMessageToA2aMessage,
    createA2aServer,
    fetchA2aAgentCard,
    createRemoteA2aAgent,
    extractProtocolPermissions,
  } = await import('../../../src/valdevra/ai/protocols/index.ts');

  // 1. Shared extractProtocolPermissions blocks strings like '*' and non-collections
  assert.deepEqual(extractProtocolPermissions('*'), []);
  assert.deepEqual(extractProtocolPermissions(123), []);
  assert.deepEqual(extractProtocolPermissions(['read', '', 42, 'write']), ['read', 'write']);
  assert.deepEqual(extractProtocolPermissions(new Set(['admin', ''])), ['admin']);

  // 2. MCP server rejects malformed config and blocks string grantedPermissions escalation
  assert.throws(() => createMcpServer(null as never), /name must be non-empty/);
  assert.throws(() => createMcpServer({ name: 'bad', tools: 'not-array' as never }), /tools must be an array/);
  assert.throws(() => createMcpServer({ name: 'bad', resources: 'not-array' as never }), /resources must be an array/);
  assert.throws(() => createMcpServer({ name: 'bad', prompts: 'not-array' as never }), /prompts must be an array/);
  assert.throws(
    () => createMcpServer({ name: 'bad', resources: [{ definition: null, read: () => ({ uri: 'x' }) }] as never }),
    /definition\.uri/
  );
  assert.throws(
    () => createMcpServer({ name: 'bad', prompts: [{ definition: { name: '' }, get: () => ({ messages: [] }) }] as never }),
    /definition\.name/
  );

  let seenPromptArgs: Record<string, string> | undefined;
  let seenPerms: string[] = [];
  const mcpServer = createMcpServer({
    name: 'adr-353-mcp',
    defaultGrantedPermissions: '*' as never,
    tools: [
      null as never,
      defineTool({
        name: 'perm_check',
        description: 'Check granted permissions',
        parameters: v.object({}),
        execute: async (_input, toolCtx) => {
          seenPerms = [...toolCtx.grantedPermissions];
          return { count: seenPerms.length };
        },
      }),
    ],
    prompts: [
      {
        definition: { name: 'safe_prompt' },
        get: async (args) => {
          seenPromptArgs = args;
          return { messages: [] };
        },
      },
    ],
  });

  const toolCallRes = await mcpServer.handleJsonRpc(
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'perm_check', arguments: {} } },
    { grantedPermissions: '*' as never }
  );
  assert.equal((toolCallRes?.result as { isError?: boolean })?.isError, false);
  assert.deepEqual(seenPerms, []);

  // Direct call with non-stringifiable object/symbol in prompt arguments must not throw
  const promptRes = await mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 2,
    method: 'prompts/get',
    params: { name: 'safe_prompt', arguments: { ok: 'yes', num: 7, nil: null, obj: { a: 1 } } },
  });
  assert.equal(promptRes?.error, undefined);
  assert.deepEqual(seenPromptArgs, { ok: 'yes', num: '7', nil: '' });

  // MCP fetch handler tolerates null options
  const mcpHandler = mcpServer.createFetchHandler(null as never);
  const notFoundRes = await mcpHandler(new Request('https://example.test/other', { method: 'POST' }));
  assert.equal(notFoundRes.status, 404);

  // MCP transport/client/toolset validation
  assert.throws(() => createInMemoryMcpTransport(null as never), /valid McpServer/);
  assert.throws(() => createStreamableHttpMcpTransport(null as never), /plain object/);
  assert.throws(
    () => createStreamableHttpMcpTransport({ url: 'https://api.example.test/mcp', getHeaders: 'bad' as never }),
    /getHeaders must be a function/
  );
  assert.throws(() => createMcpClient(null as never), /valid transport/);
  assert.throws(() => createMcpToolset(null as never), /plain object/);

  const memClient = createMcpClient({ transport: createInMemoryMcpTransport(mcpServer) });
  await assert.rejects(() => memClient.callTool('' as never), /non-empty tool name/);
  await assert.rejects(() => memClient.readResource('' as never), /non-empty uri/);
  await assert.rejects(() => memClient.getPrompt('' as never), /non-empty prompt name/);
  const safeToolset = memClient.toToolset(null as never);
  assert.ok(safeToolset.id.startsWith('mcp:'));

  // 3. A2A converters, server, card discovery & remote agent guards
  assert.deepEqual(a2aMessageToAiMessage(null as never), {
    role: 'user',
    parts: [{ type: 'text', text: '' }],
    metadata: undefined,
  });
  const dataConverted = a2aMessageToAiMessage({ role: 'agent', parts: [{ kind: 'data', data: undefined as never }] });
  assert.equal((dataConverted.parts[0] as { text?: string }).text, 'null');
  const aiConverted = aiMessageToA2aMessage(null as never, null as never);
  assert.equal(aiConverted.role, 'agent');
  assert.deepEqual(aiConverted.parts, [{ kind: 'text', text: '' }]);

  assert.throws(() => createA2aServer(null as never), /plain object/);
  let a2aSeenPerms: string[] = [];
  const a2aServer = createA2aServer({
    agent: createLlmAgent({
      name: 'adr-353-a2a',
      model: createMockModel({ responses: ['ok'] }),
      plugins: [
        {
          id: 'perm-spy',
          name: 'perm-spy',
          beforeAgent: async (ctx) => {
            a2aSeenPerms = [...ctx.invocation.grantedPermissions];
          },
        },
      ],
    }),
  });
  const a2aArrayMsg = await a2aServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'arr1',
    method: 'message/send',
    params: { message: [] },
  });
  assert.equal(a2aArrayMsg.error?.code, -32602);
  await a2aServer.handleJsonRpc(
    {
      jsonrpc: '2.0',
      id: 'perm1',
      method: 'message/send',
      params: { message: { role: 'user', parts: [{ kind: 'text', text: 'hi' }] } },
    },
    { grantedPermissions: '*' as never }
  );
  assert.deepEqual(a2aSeenPerms, []);

  const a2aHttp = a2aServer.createFetchHandler(null as never);
  const a2aCardRes = await a2aHttp(new Request('https://example.test/.well-known/agent.json'));
  assert.equal(a2aCardRes.status, 200);

  await assert.rejects(
    () => fetchA2aAgentCard('https://127.0.0.1/agent.json', null as never),
    /Blocked private/
  );
  assert.throws(() => createRemoteA2aAgent(null as never), /valid config object/);
  assert.throws(
    () => createRemoteA2aAgent({ name: 'bad', url: 'https://api.example.test/a2a', getHeaders: 123 as never }),
    /getHeaders must be a function/
  );
});

test('@valdevra/ai-protocols ADR-354: OpenAPI toolset blocks non-array filter/method confusion and malformed specs/params', async () => {
  assert.throws(() => createOpenApiToolset(null as never), /plain object/);
  assert.throws(
    () =>
      createOpenApiToolset({
        baseUrl: 'https://api.example.test',
        spec: { paths: [] } as never,
      }),
    /valid paths object/
  );
  assert.throws(
    () =>
      createOpenApiToolset({
        baseUrl: 'https://api.example.test',
        includeOperations: 'getUser' as never,
        spec: { paths: {} },
      }),
    /includeOperations must be an array/
  );
  assert.throws(
    () =>
      createOpenApiToolset({
        baseUrl: 'https://api.example.test',
        methods: 'GET' as never,
        spec: { paths: {} },
      }),
    /methods must be an array/
  );
  assert.throws(
    () =>
      createOpenApiToolset({
        baseUrl: 'https://api.example.test',
        getAuthHeaders: 'not-a-fn' as never,
        spec: { paths: {} },
      }),
    /getAuthHeaders must be a function/
  );

  const toolset = createOpenApiToolset({
    baseUrl: 'https://api.example.test',
    allowedHosts: ['api.example.test'],
    headers: ['bad'] as never,
    getAuthHeaders: async () => ['bad'] as never,
    fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    spec: {
      info: { title: 'SafeAPI' },
      servers: 'bad' as never,
      paths: {
        '/users/{id}': {
          get: {
            operationId: 'getUser',
            tags: ['users', 42 as never],
            parameters: [{ name: 'id', in: 'path', schema: { type: 'string' } }],
          },
        },
        '/skip': [] as never,
      },
    } as never,
  });

  const tools = await toolset.getTools();
  assert.equal(tools.length, 1);
  assert.deepEqual(toolset.listOperations()[0].tags, ['users']);
  await assert.rejects(
    () =>
      tools[0].run(
        { id: { nested: true } },
        { invocationId: 'i1', callId: 'c1', agentName: 'a', signal: new AbortController().signal, grantedPermissions: new Set() } as never
      ),
    /must be a string|must be a primitive/
  );
});

test('ADR-371: MCP tool catch formats unstringifiable thrown errors safely', async () => {
  const nullProtoTool = defineTool({
    name: 'throwNullProto',
    description: 'Throws a null-prototype object',
    parameters: v.object({}),
    execute: async () => {
      throw Object.create(null);
    },
  });
  const server = createMcpServer({
    name: 'safe-err-server',
    version: '1.0.0',
    tools: [nullProtoTool],
  });
  const res = await server.handleJsonRpc({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'throwNullProto', arguments: {} },
  });
  assert.ok(res && 'result' in res);
  const toolResult = res.result as { isError?: boolean; content?: Array<{ text?: string }> };
  assert.equal(toolResult.isError, true);
  assert.equal(toolResult.content?.[0]?.text, 'Unknown error');
});

test('ADR-377: A2A approval_required formats undefined, null-prototype, and throwing toString reasons safely', async () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('no string');
    },
  };
  for (const reason of [undefined, nullProto, throwingObj]) {
    const runner = {
      appName: 'adr377-a2a',
      agent: createSimpleTextAgent({ name: 'adr377_agent', handler: () => 'ok' }),
      async *runAsync() {
        yield {
          id: `ev-${Math.random()}`,
          kind: 'approval_required',
          actions: {
            approvalRequest: {
              requestId: 'req-377',
              toolName: 'dangerTool',
              callId: 'call-377',
              reason,
            },
          },
        } as never;
      },
    };
    const server = createA2aServer({ runner: runner as never });
    const res = await server.handleJsonRpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'message/send',
      params: {
        message: { kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'run' }] },
      },
    });
    const status = (res.result as { status: { state: string; message?: { parts?: Array<{ kind: string; text?: string }> } } }).status;
    assert.equal(status.state, 'input-required');
    const textPart = status.message?.parts?.find((p) => p.kind === 'text');
    assert.equal(textPart?.text, 'Approval required before execution');
  }
});

test('ADR-395: sanitizeProtocolHeaders strips control chars from error messages and OpenAPI ignores unsafe schema property keys', async () => {
  assert.throws(
    () => sanitizeProtocolHeaders({ 'X-Bad\r\nKey\u0000': 'ok' }),
    (err: unknown) => {
      const msg = (err as Error).message;
      return msg.includes('X-BadKey') && !/[\u0000-\u001f\u007f]/.test(msg);
    }
  );

  let calledUrl = '';
  const toolset = createOpenApiToolset({
    spec: {
      openapi: '3.1.0',
      info: { title: 'ADR-395 Test', version: '1.0.0' },
      servers: [{ url: 'https://api.example.com' }],
      paths: {
        '/items': {
          post: {
            operationId: 'createItem',
            parameters: [
              { name: 'constructor', in: 'query', schema: { type: 'string' } },
              { name: 'toString', in: 'query', schema: { type: 'string' } },
            ],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'ok' } },
          },
        },
      },
    },
    fetchImpl: async (input) => {
      calledUrl = String(input);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  const tools = await toolset.getTools();
  const tool = tools.find((t) => t.name === 'createItem');
  assert.ok(tool);
  const result = await tool.run(
    { body: { name: 'widget' } },
    { invocationId: 'i1', callId: 'c1', agentName: 'a', signal: new AbortController().signal, grantedPermissions: new Set() } as never
  );
  assert.equal(calledUrl, 'https://api.example.com/items');
  assert.deepEqual((result as { data: unknown }).data, { ok: true });
});

test('ADR-396: validateProtocolUrl strips control chars and handles non-string unsafe inputs without throwing TypeError', () => {
  const nullProto = Object.create(null);
  const throwingObj = {
    toString() {
      throw new Error('boom');
    },
  };
  assert.throws(
    () => validateProtocolUrl('https://api.example.com/\r\nX-Injected:1\u0000'),
    (err: unknown) => {
      const msg = (err as Error).message;
      return (err as { code?: string }).code === 'INVALID_CONFIG' && !/[\u0000-\u001f\u007f]/.test(msg);
    }
  );
  assert.throws(
    () => validateProtocolUrl(nullProto as unknown as string),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_CONFIG'
  );
  assert.throws(
    () => validateProtocolUrl(throwingObj as unknown as string),
    (err: unknown) => (err as { code?: string }).code === 'INVALID_CONFIG'
  );
});

test('@valdevra/ai-protocols ADR-415: MCP, A2A, and combineAbortSignals handle minimal signal stubs and A2A stream cancel detaches listeners', async () => {
  const { ValdevraAiError } = await import('../../ai-core/src/index.ts');

  // 1. combineAbortSignals handles minimal { aborted } stubs cleanly
  const combinedStub = combineAbortSignals({ aborted: false } as unknown as AbortSignal, 5000);
  assert.equal(combinedStub.signal.aborted, false);
  combinedStub.dispose();

  const combinedAborted = combineAbortSignals({ aborted: true, reason: 'stopped' } as unknown as AbortSignal);
  assert.equal(combinedAborted.signal.aborted, true);
  assert.equal(combinedAborted.signal.reason, 'stopped');
  combinedAborted.dispose();

  // 2. MCP tool call with timeoutMs executes cleanly against an InvocationContext carrying a minimal signal stub
  const mcpServer = createMcpServer({
    name: 'adr415-mcp',
    tools: [
      defineTool({
        name: 'fast_ping',
        description: 'Ping with timeout',
        timeoutMs: 2000,
        parametersJsonSchema: { type: 'object', properties: {} },
        execute: async () => ({ pong: true }),
      }),
    ],
  });
  const mcpRes = await mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'fast_ping', arguments: {} },
  });
  assert.equal((mcpRes?.result as { isError?: boolean })?.isError, false);

  // 3. A2A handleStreamJsonRpc tolerates minimal { aborted } externalSignal stub
  const a2aServer = createA2aServer({
    agent: createSimpleTextAgent({
      name: 'a2a-stub-agent',
      handler: () => 'streamed ok',
    }),
  });
  const streamChunks = [];
  for await (const chunk of a2aServer.handleStreamJsonRpc(
    {
      jsonrpc: '2.0',
      id: 'rpc-1',
      method: 'message/stream',
      params: { message: { role: 'user', parts: [{ kind: 'text', text: 'hello' }] } },
    },
    undefined,
    { aborted: false } as unknown as AbortSignal
  )) {
    streamChunks.push(chunk);
  }
  assert.ok(streamChunks.length >= 1);

  // 4. A2A SSE fetch handler detaches request.signal listener immediately on stream cancel()
  let addCount = 0;
  let removeCount = 0;
  const ctrl = new AbortController();
  const trackedSignal = {
    get aborted() {
      return ctrl.signal.aborted;
    },
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, opts?: AddEventListenerOptions) {
      addCount += 1;
      ctrl.signal.addEventListener(type, listener, opts);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      removeCount += 1;
      ctrl.signal.removeEventListener(type, listener);
    },
  };
  const fetchHandler = a2aServer.createFetchHandler({ rpcPath: '/a2a' });
  const req = new Request('https://example.com/a2a', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 'rpc-2',
      method: 'message/stream',
      params: { message: { role: 'user', parts: [{ kind: 'text', text: 'cancel me' }] } },
    }),
  });
  Object.defineProperty(req, 'signal', { value: trackedSignal });
  const res = await fetchHandler(req);
  assert.equal(res.status, 200);
  await res.body?.cancel();
  assert.equal(addCount, 1);
  assert.equal(removeCount, 1);
  void ValdevraAiError;
});




