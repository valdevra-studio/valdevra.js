import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuditLog,
  createCapabilityRegistry,
  createEnvSecretProvider,
  createSecretManager,
  defineCapability,
  v,
} from '../../core/src/index.ts';
import {
  capabilityFromTool,
  createAgentRegistry,
  createAiEvent,
  createInvocationContext,
  createLoggingAiPlugin,
  createModelRegistry,
  createMockModel,
  createSimpleTextAgent,
  createTextMessage,
  createToolRegistry,
  defineAiPlugin,
  defineTool,
  estimateModelCostUsd,
  extractEventText,
  isFinalResponseEvent,
  mergeAiUsage,
  toolFromCapability,
  ValdevraAiError,
} from './index.ts';
import {
  createAgentTool,
  createApprovalManager,
  createApprovalTool,
  createCapabilityToolset,
  createStaticToolset,
  createToolExecutor,
  extractToolJsonSchema,
  filterToolset,
  type AiApprovalTicket,
} from './tools.ts';

test('@valdevra/ai-core: ModelRegistry aliases, fallbacks, streaming MockModel, and cost estimation', async () => {
  const primary = createMockModel({
    id: 'mock-pro',
    provider: 'valdevra-mock',
    pricing: { inputPerMillionUsd: 2.0, outputPerMillionUsd: 8.0, cachedInputPerMillionUsd: 0.5 },
    responses: ['Hello from Valdevra AI Core!'],
    streamChunkSize: 8,
  });
  const backup = createMockModel({ id: 'mock-mini', responses: ['Backup response'] });

  const registry = createModelRegistry()
    .register(backup)
    .register(primary, { aliases: ['default-chat', 'fast'], fallbackModels: ['mock-mini'] })
    .setDefault('default-chat');

  assert.equal(registry.getDefault()?.id, 'mock-pro');
  assert.equal(registry.resolve('fast').id, 'mock-pro');
  const chain = registry.resolveWithFallbacks('default-chat');
  assert.deepEqual(
    chain.map((m) => m.id),
    ['mock-pro', 'mock-mini']
  );

  const chunks: string[] = [];
  let finalText = '';
  for await (const chunk of primary.generateStream!({
    model: 'mock-pro',
    messages: [createTextMessage('user', 'Hi')],
  })) {
    if (chunk.deltaText) chunks.push(chunk.deltaText);
    if (chunk.finalResponse) {
      finalText = chunk.finalResponse.message.parts
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('');
    }
  }
  assert.ok(chunks.length >= 2);
  assert.equal(finalText, 'Hello from Valdevra AI Core!');

  const cost = estimateModelCostUsd(
    { inputTokens: 1_000_000, cachedInputTokens: 500_000, outputTokens: 250_000 },
    primary.pricing
  );
  // 0.5M * $2 + 0.5M * $0.5 + 0.25M * $8 = 1 + 0.25 + 2 = $3.25
  assert.equal(cost, 3.25);

  assert.throws(
    () => registry.resolve('non-existent'),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'MODEL_NOT_FOUND'
  );
});

test('@valdevra/ai-core: defineTool, JSON Schema emission, permissions & governance capability bridge', async () => {
  const auditLog = createAuditLog();
  const secrets = createSecretManager({
    providers: [createEnvSecretProvider({ prefix: 'AI_', envSource: { AI_TOKEN: 'secret-999' } })],
    auditLog,
  });
  await secrets.requireSecret('TOKEN');

  const calcTool = defineTool({
    name: 'sum_numbers',
    description: 'Add two numbers cleanly',
    parameters: v.object({
      a: v.number(),
      b: v.number(),
    }),
    outputSchema: v.object({
      total: v.number(),
    }),
    requiredPermissions: ['math:run'],
    execute: ({ a, b }, ctx) => {
      ctx.setState('last_calc', a + b);
      ctx.reportProgress(100, 'Computed');
      return { total: a + b };
    },
  });

  const decl = calcTool.toDeclaration();
  assert.equal(decl.name, 'sum_numbers');
  assert.deepEqual(decl.parametersJsonSchema.required, ['a', 'b']);

  const ctx = createInvocationContext({
    agentName: 'calculator',
    userId: 'u_1',
    sessionId: 'sess_1',
    grantedPermissions: ['math:run'],
    secrets,
    auditLog,
    maxSteps: 3,
    maxTotalTokens: 100,
  });

  // Secret redaction inside AI context
  assert.equal(ctx.redactText('leaked secret-999 token'), 'leaked [REDACTED] token');

  const progress: number[] = [];
  const toolCtx = {
    invocationId: ctx.invocationId,
    callId: 'call_1',
    agentName: ctx.agentName,
    signal: ctx.signal,
    actorId: ctx.actorId,
    grantedPermissions: ctx.grantedPermissions,
    assertPermission: (p: string) => ctx.assertPermission(p),
    getState: <T = unknown>(k: string) => ctx.state.get<T>(k),
    setState: (k: string, val: unknown) => ctx.state.set(k, val),
    reportProgress: (pct: number) => progress.push(pct),
    requestApproval: (reason?: string) => {
      throw new ValdevraAiError('APPROVAL_REQUIRED', reason ?? 'Approval needed');
    },
  };

  const validIn = await calcTool.validateInput({ a: 17, b: 25 });
  const out = await calcTool.validateOutput(await calcTool.run(validIn, toolCtx));
  assert.deepEqual(out, { total: 42 });
  assert.deepEqual(progress, [100]);
  assert.equal(ctx.state.get('last_calc'), 42);
  assert.equal(ctx.state.getDelta().last_calc, 42);

  await assert.rejects(
    () => calcTool.validateInput({ a: 'bad', b: 2 }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'TOOL_VALIDATION_ERROR'
  );

  // Governance capability <-> AI tool bi-directional bridge
  const capRegistry = createCapabilityRegistry({ auditLog });
  const weatherCap = defineCapability({
    id: 'weather:read',
    description: 'Read weather snapshot',
    inputSchema: v.object({ city: v.string().min(2) }),
    outputSchema: v.object({ city: v.string(), tempC: v.number() }),
    requiredPermissions: ['weather:read'],
    execute: ({ city }) => ({ city, tempC: 21 }),
  });
  capRegistry.register(weatherCap);
  capRegistry.register(capabilityFromTool(calcTool));

  const capResult = await capRegistry.invoke(
    'ai.tool:sum_numbers',
    { a: 10, b: 5 },
    { grantedPermissions: ['math:run'] }
  );
  assert.deepEqual(capResult.output, { total: 15 });

  const weatherTool = toolFromCapability(weatherCap);
  const toolReg = createToolRegistry().register(calcTool).register(weatherTool);
  assert.equal((await toolReg.resolveAll()).length, 2);

  const deniedCtx = createInvocationContext({
    agentName: 'restricted',
    grantedPermissions: [],
    auditLog,
  });
  assert.throws(
    () => deniedCtx.assertPermission('math:run'),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'TOOL_PERMISSION_DENIED'
  );
  assert.equal(auditLog.verifyIntegrity().valid, true);
});

test('@valdevra/ai-core: BaseAgent tree, scoped state prefixes, plugin priority hooks, budgets & events', async () => {
  const order: string[] = [];
  const child = createSimpleTextAgent({
    name: 'research_worker',
    description: 'Finds facts',
    handler: (ctx, input) => {
      ctx.state.set('app:version', '1.0');
      ctx.state.set('user:tier', 'pro');
      ctx.state.set('temp:scratch', 'discard-me');
      const prompt = input ? input.parts.filter((p) => p.type === 'text').map((p) => p.text).join('') : '';
      return `Researched: ${prompt}`;
    },
  });

  const root = createSimpleTextAgent({
    name: 'coordinator',
    description: 'Top-level coordinator',
    subAgents: [child],
    plugins: [
      createLoggingAiPlugin(),
      defineAiPlugin({
        id: 'low-priority-tag',
        priority: 1,
        onEvent(_ctx, ev) {
          order.push('low');
          return {
            ...ev,
            metadata: { ...ev.metadata, tagged: true },
          };
        },
      }),
      defineAiPlugin({
        id: 'high-priority-tag',
        priority: 50,
        beforeAgent() {
          order.push('high-before');
        },
        afterAgent(_ctx, last) {
          order.push('high-after');
          return last
            ? createAiEvent({
                invocationId: last.invocationId,
                sessionId: last.sessionId,
                author: 'coordinator',
                kind: 'run_completed',
                actions: { stateDelta: { completed: true } },
              })
            : undefined;
        },
      }),
    ],
    async handler(ctx, input) {
      const childCtx = ctx.spawnChild('research_worker');
      let result = '';
      for await (const ev of child.runAsync(childCtx, input)) {
        result += extractEventText(ev);
      }
      return result;
    },
  });

  assert.equal(root.findAgent('research_worker'), child);
  assert.equal(child.parentAgent, root);

  const agentReg = createAgentRegistry().register(root);
  assert.equal(agentReg.resolve('coordinator'), root);

  const ctx = createInvocationContext({
    agentName: 'coordinator',
    userId: 'u_99',
    sessionId: 's_99',
    maxSteps: 5,
    maxTotalTokens: 50,
  });

  const emitted = [];
  for await (const ev of root.runAsync(ctx, createTextMessage('user', 'Valdevra VWF'))) {
    emitted.push(ev);
  }

  assert.equal(emitted.length, 2);
  assert.equal(extractEventText(emitted[0]), 'Researched: Valdevra VWF');
  assert.equal(emitted[0].metadata?.tagged, true);
  assert.equal(isFinalResponseEvent(emitted[0]), true);
  assert.equal(isFinalResponseEvent(emitted[1]), true);
  assert.equal(ctx.state.get('app:version'), '1.0');
  assert.equal(ctx.state.get('user:tier'), 'pro');
  assert.equal(ctx.state.getDelta()['temp:scratch'], undefined);
  assert.deepEqual(order, ['high-before', 'low', 'high-after', 'low']);

  // Budget guards
  ctx.budget.recordUsage(mergeAiUsage({ inputTokens: 10, outputTokens: 20, totalTokens: 30 }, { inputTokens: 10, outputTokens: 10, totalTokens: 20 }));
  assert.throws(
    () => ctx.budget.recordUsage({ inputTokens: 1, outputTokens: 0, totalTokens: 1 }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'BUDGET_EXCEEDED'
  );
});

test('@valdevra/ai-core Phase 3: Zod _def JSON Schema extraction, dynamic toolsets, AgentTool, HITL ApprovalManager & ToolExecutor', async () => {
  // 1. Zod-shaped _def JSON Schema extraction without external dependency
  const zodLikeSchema = {
    _def: {
      typeName: 'ZodObject',
      shape: () => ({
        city: { _def: { typeName: 'ZodString' } },
        units: {
          _def: {
            typeName: 'ZodOptional',
            innerType: { _def: { typeName: 'ZodEnum', values: ['metric', 'imperial'] } },
          },
        },
        tags: { _def: { typeName: 'ZodArray', type: { _def: { typeName: 'ZodString' } } } },
      }),
    },
    safeParse(input: unknown) {
      return { success: true as const, data: input };
    },
  };
  const extracted = extractToolJsonSchema(zodLikeSchema);
  assert.equal(extracted.type, 'object');
  assert.deepEqual(extracted.required, ['city', 'tags']);
  assert.deepEqual(extracted.properties?.units, { type: 'string', enum: ['metric', 'imperial'] });
  assert.deepEqual(extracted.properties?.tags, { type: 'array', items: { type: 'string' } });

  // 2. Dynamic & filtered CapabilityToolset
  const auditLog = createAuditLog();
  const secrets = createSecretManager({
    providers: [createEnvSecretProvider({ prefix: 'T3_', envSource: { T3_KEY: 'topsecret-1234' } })],
    auditLog,
  });
  await secrets.requireSecret('KEY');

  const capReg = createCapabilityRegistry({ auditLog });
  capReg.register(
    defineCapability({
      id: 'ops:status',
      description: 'Read cluster status',
      requiredPermissions: ['ops:read'],
      execute: () => ({ status: 'green' }),
    })
  );
  capReg.register(
    defineCapability({
      id: 'ops:restart',
      description: 'Restart cluster',
      requiredPermissions: ['ops:admin'],
      execute: () => ({ restarted: true }),
    })
  );

  const capToolset = createCapabilityToolset(capReg, { onlyAuthorized: true });
  const readonlyTools = await capToolset.getTools({ grantedPermissions: new Set(['ops:read']) });
  assert.deepEqual(readonlyTools.map((t) => t.name), ['ops_status']);

  const filteredStatic = filterToolset(
    createStaticToolset('misc', [
      defineTool({ name: 'safe_ping', description: 'Ping', execute: () => 'pong' }),
      defineTool({ name: 'blocked_drop', description: 'Drop', execute: () => 'nope' }),
    ]),
    (t) => t.name.startsWith('safe_')
  );
  assert.deepEqual((await filteredStatic.getTools()).map((t) => t.name), ['safe_ping']);

  // 3. AgentTool delegation + stateDelta propagation
  const specialist = createSimpleTextAgent({
    name: 'analyst_agent',
    description: 'Analyzes metrics',
    handler(ctx, input) {
      ctx.state.set('analysis_done', true);
      const q = input?.parts[0]?.type === 'text' ? input.parts[0].text : '';
      return `Analyzed(${q})`;
    },
  });
  let closedToolset = false;
  const closableToolset = {
    ...filteredStatic,
    close: () => {
      closedToolset = true;
    },
  };
  const delegateTool = createAgentTool({ agent: specialist, skipSummarization: true });

  // 4. HITL ApprovalManager + ApprovalTool single-use approve/consume & reject
  const approvals = createApprovalManager({ auditLog });
  const deployTool = createApprovalTool({
    name: 'prod_deploy',
    description: 'Deploy to production',
    parameters: v.object({ tag: v.string().min(1) }),
    outputSchema: v.object({ deployed: v.string() }),
    requiredPermissions: ['deploy:prod'],
    approvalReason: ({ tag }) => `Approve production rollout for ${tag}`,
    execute: ({ tag }) => ({ deployed: tag }),
  });

  // Guardrail + quotas + cleanup + secret-redacting tool
  let slowCleaned = false;
  const slowTool = defineTool({
    name: 'slow_io',
    description: 'Slow tool',
    maxConcurrent: 1,
    timeoutMs: 25,
    cleanup: () => {
      slowCleaned = true;
    },
    execute: async () => {
      await new Promise((r) => setTimeout(r, 120));
      return { ok: true };
    },
  });

  const leakyErrorTool = defineTool({
    name: 'leaky_err',
    description: 'Throws secret',
    execute: () => {
      throw new Error('Auth failed with token topsecret-1234');
    },
  });

  const executor = createToolExecutor({
    tools: [delegateTool, deployTool, slowTool, leakyErrorTool, closableToolset],
    approvalManager: approvals,
    deniedTools: ['forbidden_tool'],
    guardrails: [
      {
        id: 'block-latest-tag',
        evaluateToolCall(tool, args) {
          if (tool.name === 'prod_deploy' && args.tag === 'latest') {
            return { allowed: false, reason: 'Mutable "latest" tag is disallowed' };
          }
          return { allowed: true };
        },
      },
    ],
    plugins: [
      defineAiPlugin({
        id: 'tool-hook',
        beforeTool(tool) {
          if (tool.name === 'safe_ping') {
            return { shortCircuitResult: 'cached-pong' };
          }
        },
        afterTool(_tool, _args, res) {
          if (typeof res === 'string') return `${res}!`;
          return res;
        },
      }),
    ],
  });

  const inv = createInvocationContext({
    agentName: 'orchestrator',
    actorId: 'op_1',
    grantedPermissions: ['deploy:prod'],
    auditLog,
    secrets,
  });

  // AgentTool execution propagates child stateDelta back to parent context
  const delegateRes = await executor.execute({
    name: 'analyst_agent',
    args: { request: 'qps-drop' },
    invocation: inv,
  });
  assert.equal((delegateRes.output as { text: string; skipSummarization?: boolean }).text, 'Analyzed(qps-drop)');
  assert.equal((delegateRes.output as { skipSummarization?: boolean }).skipSummarization, true);
  assert.equal(inv.state.get('analysis_done'), true);

  // Short-circuit plugin skips tool execution cleanly
  const pingRes = await executor.execute({ name: 'safe_ping', args: {}, invocation: inv });
  assert.equal(pingRes.shortCircuited, true);
  assert.equal(pingRes.output, 'cached-pong');

  // Guardrail blocks disallowed argument before HITL ticket creation
  await assert.rejects(
    () => executor.execute({ name: 'prod_deploy', args: { tag: 'latest' }, invocation: inv }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'GUARDRAIL_BLOCKED'
  );

  // Unapproved HITL tool creates pending ticket & throws APPROVAL_REQUIRED
  let pendingTicket: AiApprovalTicket | undefined;
  try {
    await executor.execute({ name: 'prod_deploy', args: { tag: 'v2.4.0' }, invocation: inv });
    assert.fail('Expected APPROVAL_REQUIRED');
  } catch (err) {
    assert.ok(err instanceof ValdevraAiError && err.code === 'APPROVAL_REQUIRED');
    pendingTicket = err.causeDetail as AiApprovalTicket;
  }
  assert.equal(pendingTicket?.reason, 'Approve production rollout for v2.4.0');
  assert.equal(approvals.listPending(inv.invocationId).length, 1);
  approvals.approve(pendingTicket!.ticketId, 'lead-engineer', 'Looks safe');

  const deployedRes = await executor.execute({
    name: 'prod_deploy',
    args: { tag: 'v2.4.0' },
    approvalTicketId: pendingTicket!.ticketId,
    invocation: inv,
  });
  assert.deepEqual(deployedRes.output, { deployed: 'v2.4.0' });

  // Single-use ticket replay fails closed
  await assert.rejects(
    () =>
      executor.execute({
        name: 'prod_deploy',
        args: { tag: 'v2.4.0' },
        approvalTicketId: pendingTicket!.ticketId,
        invocation: inv,
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'APPROVAL_REQUIRED'
  );

  // Timeout + deterministic cleanup
  await assert.rejects(
    () => executor.execute({ name: 'slow_io', args: {}, invocation: inv }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'TIMEOUT'
  );
  assert.equal(slowCleaned, true);

  // Secret redaction on thrown tool error
  await assert.rejects(
    () => executor.execute({ name: 'leaky_err', args: {}, invocation: inv }),
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'TOOL_EXECUTION_ERROR' &&
      !err.message.includes('topsecret-1234') &&
      err.message.includes('[REDACTED]')
  );

  await executor.close();
  assert.equal(closedToolset, true);
  assert.equal(auditLog.verifyIntegrity().valid, true);
});

test('@valdevra/ai-core Phase 55: createToolExecutor normalizes NaN and zero concurrency bounds', async () => {
  let release!: () => void;
  let markStarted!: () => void;
  const started = new Promise<void>((r) => {
    markStarted = r;
  });
  const gatedTool = defineTool({
    name: 'gated_job',
    description: 'Concurrency-bounded tool',
    maxConcurrent: 0,
    parameters: v.object({}),
    execute: async () => {
      markStarted();
      await new Promise<void>((r) => {
        release = r;
      });
      return { done: true };
    },
  });

  const executor = createToolExecutor({
    tools: [gatedTool],
    maxConcurrentTotal: Number.NaN,
  });
  const inv = createInvocationContext({ agentName: 'conc-test' });
  const firstRun = executor.execute({ name: 'gated_job', args: {}, invocation: inv });
  await started;

  await assert.rejects(
    () => executor.execute({ name: 'gated_job', args: {}, invocation: inv }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'BUDGET_EXCEEDED'
  );
  release();
  assert.deepEqual((await firstRun).output, { done: true });
});

test('@valdevra/ai-core ADR-090: ToolExecutor 32-bit timeoutMs clamp & HITL max Date / clone guards', async () => {
  const slowSafeTool = defineTool({
    name: 'clamped_timeout_tool',
    description: 'Uses huge finite timeoutMs that must not overflow to 1ms',
    timeoutMs: 1e12,
    execute: async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { ok: true };
    },
  });
  const executor = createToolExecutor({ tools: [slowSafeTool] });
  const inv = createInvocationContext({ agentName: 'adr090-core' });
  const res = await executor.execute({ name: 'clamped_timeout_tool', args: {}, invocation: inv });
  assert.deepEqual(res.output, { ok: true });

  const approvals = createApprovalManager();
  const ticket = approvals.request({
    toolName: 'deploy',
    callId: 'c_90',
    invocationId: inv.invocationId,
    args: { env: 'prod' },
    ttlMs: 1e18,
  });
  assert.ok(ticket.expiresAt && Number.isFinite(Date.parse(ticket.expiresAt)));

  assert.throws(
    () =>
      approvals.request({
        toolName: 'deploy',
        callId: 'c_90_bad',
        invocationId: inv.invocationId,
        args: { fn: () => 'nope' },
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
});

test('@valdevra/ai-core ADR-138: toolExecutor unique default callIds and non-array approval args', async () => {
  const approvals = createApprovalManager();
  const capturedCallIds: string[] = [];

  const fastTool = defineTool({
    name: 'fast_id_tool',
    description: 'Captures default callId',
    parameters: v.object({}),
    execute: async (_args, ctx) => {
      capturedCallIds.push(ctx.callId);
      return { ok: true };
    },
  });

  const arrayApprovalTool = defineTool({
    name: 'array_approval_tool',
    description: 'Triggers requestApproval with array input',
    execute: async (_args, ctx) => {
      ctx.requestApproval('confirm array call');
      return { ok: true };
    },
  });

  const executor = createToolExecutor({
    tools: [fastTool, arrayApprovalTool],
    approvalManager: approvals,
  });
  const inv = createInvocationContext({ agentName: 'adr138-core' });

  await Promise.all([
    executor.execute({ name: 'fast_id_tool', args: {}, invocation: inv }),
    executor.execute({ name: 'fast_id_tool', args: {}, invocation: inv }),
  ]);
  assert.equal(capturedCallIds.length, 2);
  assert.notEqual(capturedCallIds[0], capturedCallIds[1]);

  let ticket: AiApprovalTicket | undefined;
  await assert.rejects(
    async () => {
      await executor.execute({
        name: 'array_approval_tool',
        args: ['not-a-record'],
        invocation: inv,
      });
    },
    (err: unknown) => {
      if (err instanceof ValdevraAiError && err.code === 'APPROVAL_REQUIRED') {
        ticket = err.causeDetail as AiApprovalTicket;
        return true;
      }
      return false;
    }
  );
  assert.ok(ticket);
  assert.equal(Array.isArray(ticket!.args), false);
  assert.deepEqual(ticket!.args, {});
});

test('@valdevra/ai-core ADR-140: Zod schema unsafe-key guard, toolset close error aggregation, and invocation budget NaN guards', async () => {
  // 1. Zod-like shape with unsafe keys skips __proto__, constructor, prototype
  const shapeObj: Record<string, unknown> = { ok: { _def: { typeName: 'ZodString' } } };
  Object.defineProperty(shapeObj, '__proto__', {
    value: { _def: { typeName: 'ZodString' } },
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(shapeObj, 'constructor', {
    value: { _def: { typeName: 'ZodNumber' } },
    enumerable: true,
    configurable: true,
  });
  const schemaNode = extractToolJsonSchema({
    _def: { typeName: 'ZodObject', shape: () => shapeObj },
  } as never);
  const props = schemaNode.properties as Record<string, unknown>;
  assert.deepEqual(Object.keys(props), ['ok']);
  assert.deepEqual(schemaNode.required, ['ok']);

  // 2. createToolRegistry().close() attempts every toolset even when earlier ones reject
  const closed: string[] = [];
  const registry = createToolRegistry();
  registry.registerToolset({
    id: 'ts-fail-1',
    getTools: () => [],
    async close() {
      closed.push('ts-fail-1');
      throw new Error('close-err-1');
    },
  });
  registry.registerToolset({
    id: 'ts-ok',
    getTools: () => [],
    async close() {
      closed.push('ts-ok');
    },
  });
  registry.registerToolset({
    id: 'ts-fail-2',
    getTools: () => [],
    async close() {
      closed.push('ts-fail-2');
      throw new Error('close-err-2');
    },
  });
  await assert.rejects(
    () => registry.close(),
    (err: unknown) => err instanceof AggregateError && err.errors.length === 2
  );
  assert.deepEqual(closed, ['ts-fail-1', 'ts-ok', 'ts-fail-2']);

  // 3. createInvocationContext guards NaN maxSteps and non-finite maxTotalTokens
  const inv = createInvocationContext({
    agentName: 'adr140-budget',
    maxSteps: Number.NaN,
    maxTotalTokens: Number.POSITIVE_INFINITY,
  });
  assert.equal(inv.budget.maxSteps, 25);
  assert.equal(inv.budget.maxTotalTokens, undefined);
});

test('ADR-264: createScopedAiStateAccessor blocks unsafe prototype keys from storage, delta, and snapshot', () => {
  const inv = createInvocationContext({
    agentName: 'adr264-state',
    initialState: JSON.parse('{"__proto__":{"polluted":true},"safe":"ok","app:__proto__":"bad"}'),
  });
  inv.state.set('__proto__', { polluted: true });
  inv.state.set('constructor', 'evil');
  inv.state.set('prototype', 'evil');
  inv.state.set('app:__proto__', 'evil');
  inv.state.set('user:constructor', 'evil');
  inv.state.set('sessionKey', 42);
  inv.state.delete('__proto__');
  inv.state.delete('app:__proto__');

  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted'), false);
  assert.equal(inv.state.get('__proto__'), undefined);
  assert.equal(inv.state.get('app:__proto__'), undefined);
  assert.equal(inv.state.get('safe'), 'ok');
  assert.equal(inv.state.get('sessionKey'), 42);

  const delta = inv.state.getDelta();
  assert.deepEqual(Object.keys(delta), ['sessionKey']);
  assert.equal(Object.getPrototypeOf(delta), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(delta, '__proto__'), false);

  const snap = inv.state.snapshot();
  assert.equal(snap.safe, 'ok');
  assert.equal(snap.sessionKey, 42);
  assert.equal(Object.prototype.hasOwnProperty.call(snap, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(snap, 'app:__proto__'), false);
});

test('ADR-312: isFinalResponseEvent guards malformed non-array and non-object content.parts', () => {
  const nonArrayEvent = createAiEvent({
    invocationId: 'inv-312',
    sessionId: 'sess-312',
    author: 'agent',
    kind: 'model_response',
    turnComplete: true,
    content: { role: 'assistant', parts: 'not-an-array' as never },
  });
  assert.equal(isFinalResponseEvent(nonArrayEvent), true);

  const nullEntryEvent = createAiEvent({
    invocationId: 'inv-312',
    sessionId: 'sess-312',
    author: 'agent',
    kind: 'model_response',
    turnComplete: true,
    content: {
      role: 'assistant',
      parts: [null, 'bad', { type: 'text', text: 'ok' }] as never,
    },
  });
  assert.equal(isFinalResponseEvent(nullEntryEvent), true);

  const toolCallEvent = createAiEvent({
    invocationId: 'inv-312',
    sessionId: 'sess-312',
    author: 'agent',
    kind: 'model_response',
    turnComplete: true,
    content: {
      role: 'assistant',
      parts: [null, { type: 'toolCall', callId: 'c1', name: 'ping', args: {} }] as never,
    },
  });
  assert.equal(isFinalResponseEvent(toolCallEvent), false);
});

test('@valdevra/ai-core ADR-314: extractTextFromParts guards non-array parts, null entries, and non-string text', async () => {
  const { extractTextFromParts } = await import('../../../src/valdevra/ai/types.ts');
  assert.equal(extractTextFromParts('not-an-array' as never), '');
  assert.equal(extractTextFromParts(null as never), '');
  assert.equal(
    extractTextFromParts([
      null,
      'bad',
      { type: 'text', text: 123 },
      { type: 'text', text: '' },
      { type: 'text', text: 'hello' },
      { type: 'text', text: ' world' },
    ] as never),
    'hello world'
  );
});

test('@valdevra/ai-core ADR-315: createMockModel.generateStream guards malformed parts and non-string text', async () => {
  const { createMockModel } = await import('../../../src/valdevra/ai/models.ts');
  const model = createMockModel({
    responses: [
      {
        message: {
          role: 'assistant',
          parts: [null, { type: 'text', text: 42 }, { type: 'text', text: 'stream-ok' }] as never,
        },
      },
      {
        message: {
          role: 'assistant',
          parts: 'not-an-array' as never,
        },
      },
    ],
  });

  const deltas: string[] = [];
  for await (const chunk of model.generateStream!({ model: model.id, messages: [] })) {
    if (chunk.deltaText) deltas.push(chunk.deltaText);
  }
  assert.equal(deltas.join(''), 'stream-ok');

  const secondDeltas: string[] = [];
  for await (const chunk of model.generateStream!({ model: model.id, messages: [] })) {
    if (chunk.deltaText) secondDeltas.push(chunk.deltaText);
  }
  assert.equal(secondDeltas.length, 0);
});

test('@valdevra/ai-core ADR-325: extractToolJsonSchema caps cyclic _def recursion and ignores array shapes', async () => {
  const { extractToolJsonSchema } = await import('../../../src/valdevra/ai/tools.ts');
  const cyclic: { _def: { typeName: string; innerType?: unknown } } = {
    _def: { typeName: 'ZodOptional' },
  };
  cyclic._def.innerType = cyclic;
  const schema = extractToolJsonSchema(cyclic as never);
  assert.equal(typeof schema, 'object');

  const arrayShape = { _def: { typeName: 'ZodObject', shape: ['ignored'] } };
  const objSchema = extractToolJsonSchema(arrayShape as never);
  assert.deepEqual(objSchema.properties, {});
});

test('@valdevra/ai-core ADR-332: approvalManager expires unconsumed approved tickets and honors empty invocationId filter', async () => {
  const approvals = createApprovalManager();
  const ticket = approvals.request({
    toolName: 'deploy',
    callId: 'c_exp',
    invocationId: 'inv-exp',
    args: { env: 'staging' },
    ttlMs: 15,
  });

  // Empty invocationId must not return tickets from other invocations
  assert.equal(approvals.listPending('').length, 0);
  assert.equal(approvals.listPending('inv-exp').length, 1);

  approvals.approve(ticket.ticketId, 'reviewer-1');
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(approvals.get(ticket.ticketId)?.status, 'expired');
  assert.throws(
    () => approvals.consumeApproved(ticket.ticketId, 'deploy'),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'TIMEOUT'
  );
});
