import assert from 'node:assert/strict';
import test from 'node:test';
import { v } from '../../core/src/index.ts';
import {
  createAiEvent,
  createApprovalManager,
  createApprovalTool,
  createMockModel,
  createModelRegistry,
  createSimpleTextAgent,
  createTextMessage,
  defineAiPlugin,
  defineTool,
  ValdevraAiError,
} from '../../ai-core/src/index.ts';
import {
  compactSessionMessages,
  createBranchAgent,
  createBuiltInPlanner,
  createGraphAgent,
  createLlmAgent,
  createLoopAgent,
  createMemoryRunnerCheckpointStore,
  createMemorySessionService,
  createParallelAgent,
  createPlanReActPlanner,
  createRunner,
  createSequentialAgent,
} from './index.ts';

test('@valdevra/ai-agents: SessionService scoped state & context compaction preserve tool pairs', async () => {
  const sessions = createMemorySessionService({ maxEventsPerSession: 50 });

  const s1 = await sessions.createSession({
    appName: 'support-app',
    userId: 'u_1',
    sessionId: 's_1',
    initialState: { 'app:org': 'Valdevra', 'user:tier': 'pro', topic: 'billing' },
  });
  assert.equal(s1.state['app:org'], 'Valdevra');
  assert.equal(s1.state['user:tier'], 'pro');
  assert.equal(s1.state.topic, 'billing');

  // Append user + assistant toolCall + toolResult + final answer + ephemeral temp state
  await sessions.appendEvent({
    appName: 'support-app',
    userId: 'u_1',
    sessionId: 's_1',
    event: createAiEvent({
      invocationId: 'inv_1',
      sessionId: 's_1',
      author: 'u_1',
      kind: 'user_message',
      content: createTextMessage('user', 'Check invoice 42'),
      actions: { stateDelta: { 'temp:scratch': 'ignored', lastInvoice: 42 } },
    }),
  });
  await sessions.appendEvent({
    appName: 'support-app',
    userId: 'u_1',
    sessionId: 's_1',
    event: createAiEvent({
      invocationId: 'inv_1',
      sessionId: 's_1',
      author: 'agent',
      kind: 'model_response',
      content: {
        role: 'assistant',
        parts: [{ type: 'toolCall', callId: 'c1', name: 'get_invoice', args: { id: 42 } }],
      },
    }),
  });
  await sessions.appendEvent({
    appName: 'support-app',
    userId: 'u_1',
    sessionId: 's_1',
    event: createAiEvent({
      invocationId: 'inv_1',
      sessionId: 's_1',
      author: 'agent',
      kind: 'tool_result',
      content: {
        role: 'tool',
        parts: [{ type: 'toolResult', callId: 'c1', name: 'get_invoice', output: { total: 99 } }],
      },
    }),
  });
  await sessions.appendEvent({
    appName: 'support-app',
    userId: 'u_1',
    sessionId: 's_1',
    event: createAiEvent({
      invocationId: 'inv_1',
      sessionId: 's_1',
      author: 'agent',
      kind: 'model_response',
      turnComplete: true,
      content: createTextMessage('assistant', 'Invoice 42 is $99.'),
    }),
  });

  // Partial delta should be ignored by session history & compaction
  await sessions.appendEvent({
    appName: 'support-app',
    userId: 'u_1',
    sessionId: 's_1',
    event: createAiEvent({
      invocationId: 'inv_1',
      sessionId: 's_1',
      author: 'agent',
      kind: 'model_delta',
      partial: true,
      deltaText: 'streaming...',
    }),
  });

  const fetched = await sessions.getSession({ appName: 'support-app', userId: 'u_1', sessionId: 's_1' });
  assert.ok(fetched);
  assert.equal(fetched.state['temp:scratch'], undefined);
  assert.equal(fetched.state.lastInvoice, 42);
  assert.equal(fetched.events.length, 4);

  // Another user gets app:org but NOT user_1's user:tier or session state
  const s2 = await sessions.createSession({ appName: 'support-app', userId: 'u_2', sessionId: 's_2' });
  assert.equal(s2.state['app:org'], 'Valdevra');
  assert.equal(s2.state['user:tier'], undefined);
  assert.equal(s2.state.lastInvoice, undefined);

  // Trimming to last 2 messages skips orphaned tool result at index 2 and summarizes dropped turns
  const compacted = await compactSessionMessages({
    events: fetched.events,
    maxHistoryMessages: 2,
    summarizer: (dropped) => `Dropped ${dropped.length} earlier messages`,
  });
  assert.equal(compacted.summaryApplied, true);
  assert.equal(compacted.messages[0].role, 'developer');
  assert.equal(compacted.messages.some((m) => m.role === 'tool'), false);
  assert.equal(compacted.messages[1].role, 'assistant');

  const listed = await sessions.listSessions({ appName: 'support-app', userId: 'u_1' });
  assert.equal(listed.length, 1);
  assert.equal(await sessions.deleteSession({ appName: 'support-app', userId: 'u_1', sessionId: 's_1' }), true);
});

test('@valdevra/ai-agents: Planners + LlmAgent streaming, instruction interpolation, outputSchema & subAgent transfer', async () => {
  const specialist = createSimpleTextAgent({
    name: 'billing_specialist',
    description: 'Handles billing refunds and adjustments',
    handler(_ctx, input) {
      const txt = input?.parts[0]?.type === 'text' ? input.parts[0].text : '';
      return `Billing handled: ${txt}`;
    },
  });

  const planModel = createMockModel({
    id: 'planner-mock',
    pricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 2 },
    streamChunkSize: 8,
    responses: [
      (req) => {
        assert.ok(req.systemInstruction?.includes('Org=Valdevra'));
        assert.ok(req.systemInstruction?.includes('[FINAL_ANSWER]'));
        return {
          model: 'planner-mock',
          provider: 'mock',
          finishReason: 'tool_calls',
          usage: { inputTokens: 20, outputTokens: 10, totalTokens: 30 },
          message: {
            role: 'assistant',
            parts: [{ type: 'toolCall', callId: 'tc_1', name: 'lookup_rate', args: { tier: 'pro' } }],
          },
        };
      },
      {
        model: 'planner-mock',
        provider: 'mock',
        finishReason: 'stop',
        usage: { inputTokens: 30, outputTokens: 20, totalTokens: 50 },
        message: {
          role: 'assistant',
          parts: [
            {
              type: 'text',
              text: '[PLAN]Combine tier rate into JSON.[/PLAN]\n[FINAL_ANSWER]{"tier":"pro","rate":49}',
            },
          ],
        },
      },
    ],
  });

  const lookupTool = defineTool({
    name: 'lookup_rate',
    description: 'Lookup monthly rate by tier',
    parameters: v.object({ tier: v.string() }),
    execute: ({ tier }) => ({ tier, rate: tier === 'pro' ? 49 : 0 }),
  });

  const agent = createLlmAgent({
    name: 'pricing_agent',
    model: 'planner-mock',
    instruction: 'Org={app:org}, Optional={missing_opt?}',
    tools: [lookupTool],
    planner: createPlanReActPlanner(),
    outputSchema: v.object({ tier: v.string(), rate: v.number() }),
    outputKey: 'pricing_result',
    streaming: true,
    guardrails: [
      {
        id: 'block-secret-prompt',
        evaluateInput(msg) {
          const text = msg.parts[0]?.type === 'text' ? msg.parts[0].text : '';
          if (text.includes('FORBIDDEN')) {
            return { allowed: false, reason: 'Blocked prompt' };
          }
          return { allowed: true };
        },
      },
    ],
  });

  const models = createModelRegistry().register(planModel);
  const runner = createRunner({ appName: 'app1', agent, models });

  await assert.rejects(
    () => runner.run({ userId: 'u1', message: 'FORBIDDEN request' }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'GUARDRAIL_BLOCKED'
  );

  const events: string[] = [];
  let sawDelta = false;
  let sawReasoning = false;
  const stream = runner.runAsync({
    userId: 'u1',
    sessionId: 'sess_plan',
    initialState: { 'app:org': 'Valdevra' },
    message: 'Quote pro plan',
  });
  for await (const ev of stream) {
    events.push(ev.kind);
    if (ev.kind === 'model_delta') sawDelta = true;
    if (ev.kind === 'model_response' && ev.content?.parts.some((p) => p.type === 'reasoning')) {
      sawReasoning = true;
    }
  }
  assert.equal(sawDelta, true);
  assert.equal(sawReasoning, true);
  assert.ok(events.includes('run_completed'));

  const sess = await runner.sessionService.getSession({
    appName: 'app1',
    userId: 'u1',
    sessionId: 'sess_plan',
  });
  assert.deepEqual(sess?.state.pricing_result, { tier: 'pro', rate: 49 });

  // Transfer test with BuiltInPlanner
  const routerModel = createMockModel({
    id: 'router-mock',
    responses: [
      (req) => {
        assert.equal(req.config?.reasoningEffort, 'low');
        return {
          model: 'router-mock',
          provider: 'mock',
          finishReason: 'tool_calls',
          usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
          message: {
            role: 'assistant',
            parts: [
              {
                type: 'toolCall',
                callId: 'tr_1',
                name: 'transfer_to_agent',
                args: { agentName: 'billing_specialist', reason: 'Billing issue' },
              },
            ],
          },
        };
      },
    ],
  });

  const triageAgent = createLlmAgent({
    name: 'triage',
    model: routerModel,
    planner: createBuiltInPlanner({ reasoningEffort: 'low' }),
    subAgents: [specialist],
  });
  const transferRunner = createRunner({ appName: 'triage-app', agent: triageAgent });
  const transferRes = await transferRunner.run({
    userId: 'u2',
    message: 'Refund double charge',
  });
  assert.equal(transferRes.finalText, 'Billing handled: Refund double charge');
  assert.ok(transferRes.events.some((e) => e.kind === 'transfer' && e.actions.transferToAgent === 'billing_specialist'));
});

test('@valdevra/ai-agents: Runner multi-turn session history and durable HITL approve & reject resume', async () => {
  const lifecycleLog: string[] = [];
  let prodDeployCount = 0;

  const model = createMockModel({
    id: 'hitl-model',
    responses: [
      // Run 1 Turn 1 -> calls approval tool
      {
        model: 'hitl-model',
        provider: 'mock',
        finishReason: 'tool_calls',
        usage: { inputTokens: 15, outputTokens: 10, totalTokens: 25 },
        message: {
          role: 'assistant',
          parts: [{ type: 'toolCall', callId: 'c_dep_1', name: 'prod_deploy', args: { tag: 'v3.0.0' } }],
        },
      },
      // Run 1 Resumed Turn 2 -> sees toolResult and summarizes
      (req) => {
        const lastMsg = req.messages[req.messages.length - 1];
        assert.equal(lastMsg.role, 'tool');
        return {
          model: 'hitl-model',
          provider: 'mock',
          finishReason: 'stop',
          usage: { inputTokens: 20, outputTokens: 12, totalTokens: 32 },
          message: createTextMessage('assistant', 'Release v3.0.0 deployed cleanly.'),
        };
      },
      // Run 2 Turn 1 (same session) -> requests another deploy
      (req) => {
        assert.ok(req.messages.some((m) => m.parts.some((p) => p.type === 'text' && p.text.includes('v3.0.0 deployed cleanly'))));
        return {
          model: 'hitl-model',
          provider: 'mock',
          finishReason: 'tool_calls',
          usage: { inputTokens: 25, outputTokens: 10, totalTokens: 35 },
          message: {
            role: 'assistant',
            parts: [{ type: 'toolCall', callId: 'c_dep_2', name: 'prod_deploy', args: { tag: 'v3.0.1' } }],
          },
        };
      },
      // Run 2 Rejected Resume Turn 2 -> model acknowledges rejection
      (req) => {
        const lastMsg = req.messages[req.messages.length - 1];
        assert.equal(lastMsg.role, 'tool');
        assert.equal(lastMsg.parts[0]?.type === 'toolResult' ? lastMsg.parts[0].isError : false, true);
        return {
          model: 'hitl-model',
          provider: 'mock',
          finishReason: 'stop',
          usage: { inputTokens: 28, outputTokens: 10, totalTokens: 38 },
          message: createTextMessage('assistant', 'Deployment v3.0.1 cancelled per reviewer.'),
        };
      },
    ],
  });

  const deployTool = createApprovalTool({
    name: 'prod_deploy',
    description: 'Deploy tagged build to production',
    parameters: v.object({ tag: v.string() }),
    requiredPermissions: ['deploy:prod'],
    approvalReason: ({ tag }) => `Confirm deploy ${tag}`,
    execute: ({ tag }) => {
      prodDeployCount += 1;
      return { deployed: tag, count: prodDeployCount };
    },
  });

  const approvals = createApprovalManager();
  const agent = createLlmAgent({
    name: 'release_agent',
    model,
    tools: [deployTool],
  });

  const runner = createRunner({
    appName: 'ops',
    agent,
    approvalManager: approvals,
    plugins: [
      defineAiPlugin({
        id: 'run-tracker',
        onRunStart() {
          lifecycleLog.push('start');
        },
        onRunEnd() {
          lifecycleLog.push('end');
        },
      }),
    ],
  });

  // 1. Pauses cleanly with pending approval ticket
  const paused1 = await runner.run({
    userId: 'alice',
    sessionId: 'rel_1',
    message: 'Deploy v3.0.0',
    grantedPermissions: ['deploy:prod'],
  });
  assert.equal(paused1.pendingApprovals.length, 1);
  assert.equal(paused1.pendingApprovals[0].reason, 'Confirm deploy v3.0.0');
  assert.equal(prodDeployCount, 0);

  // 2. Resume with approval -> executes tool once and finishes turn
  const resumed1 = await runner.resume({
    userId: 'alice',
    sessionId: 'rel_1',
    ticketId: paused1.pendingApprovals[0].ticketId,
    reviewerId: 'cto',
    approved: true,
    grantedPermissions: ['deploy:prod'],
  });
  assert.equal(prodDeployCount, 1);
  assert.equal(resumed1.finalText, 'Release v3.0.0 deployed cleanly.');
  assert.equal(resumed1.pendingApprovals.length, 0);

  // 3. Second turn in same session remembers prior turn, pauses again, and handles rejection cleanly
  const paused2 = await runner.run({
    userId: 'alice',
    sessionId: 'rel_1',
    message: 'Now deploy v3.0.1',
    grantedPermissions: ['deploy:prod'],
  });
  assert.equal(paused2.pendingApprovals.length, 1);

  const rejected2 = await runner.resume({
    userId: 'alice',
    sessionId: 'rel_1',
    ticketId: paused2.pendingApprovals[0].ticketId,
    reviewerId: 'cto',
    approved: false,
    note: 'Freeze window active',
    grantedPermissions: ['deploy:prod'],
  });
  assert.equal(prodDeployCount, 1);
  assert.equal(rejected2.finalText, 'Deployment v3.0.1 cancelled per reviewer.');
  assert.deepEqual(lifecycleLog, ['start', 'end', 'start', 'end', 'start', 'end', 'start', 'end']);
});

test('@valdevra/ai-agents Phase 5: SequentialAgent, ParallelAgent, LoopAgent, BranchAgent, and DAG GraphAgent', async () => {
  // 1. SequentialAgent passes prior output & shares state
  const step1 = createSimpleTextAgent({
    name: 'seq_draft',
    handler(ctx, input) {
      const topic = input?.parts[0]?.type === 'text' ? input.parts[0].text : '';
      ctx.state.set('drafted', true);
      return `draft(${topic})`;
    },
  });
  const step2 = createSimpleTextAgent({
    name: 'seq_polish',
    handler(ctx, input) {
      const prev = input?.parts[0]?.type === 'text' ? input.parts[0].text : '';
      assert.equal(ctx.state.get('drafted'), true);
      return `polished:${prev}`;
    },
  });
  const seq = createSequentialAgent({ name: 'seq_pipeline', subAgents: [step1, step2] });
  const seqRes = await createRunner({ appName: 'orch', agent: seq }).run({
    userId: 'u1',
    message: 'release',
  });
  assert.equal(seqRes.finalText, 'polished:draft(release)');
  assert.equal(seqRes.state.drafted, true);

  // 2. ParallelAgent bounded concurrency, branch isolation, and failFast cancellation
  let activePeak = 0;
  let currentActive = 0;
  const mkWorker = (name: string, delayMs: number, output: string) =>
    createSimpleTextAgent({
      name,
      async handler(ctx) {
        currentActive += 1;
        activePeak = Math.max(activePeak, currentActive);
        await new Promise((r) => setTimeout(r, delayMs));
        currentActive -= 1;
        ctx.state.set(`done_${name}`, output);
        return output;
      },
    });

  const par = createParallelAgent({
    name: 'par_fanout',
    concurrency: 2,
    outputKey: 'parallel_summary',
    subAgents: [
      mkWorker('w1', 25, 'res1'),
      mkWorker('w2', 20, 'res2'),
      mkWorker('w3', 10, 'res3'),
    ],
  });
  const parRes = await createRunner({ appName: 'orch', agent: par }).run({
    userId: 'u1',
    message: 'go',
  });
  assert.ok(activePeak <= 2, `Expected concurrency <= 2, saw ${activePeak}`);
  assert.deepEqual(parRes.state.parallel_summary, { w1: 'res1', w2: 'res2', w3: 'res3' });

  // failFast aborts slower siblings cleanly
  let siblingAborted = false;
  const fastFail = createSimpleTextAgent({
    name: 'fast_fail',
    handler() {
      throw new ValdevraAiError('AGENT_ERROR', 'Boom');
    },
  });
  const slowSibling = createSimpleTextAgent({
    name: 'slow_sib',
    async handler(ctx) {
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 200);
        ctx.signal.addEventListener(
          'abort',
          () => {
            siblingAborted = true;
            clearTimeout(t);
            resolve();
          },
          { once: true }
        );
      });
      return 'done';
    },
  });
  await assert.rejects(
    () =>
      createRunner({
        appName: 'orch',
        agent: createParallelAgent({ name: 'par_fail', subAgents: [fastFail, slowSibling], failFast: true }),
      }).run({ userId: 'u1', message: 'fail' }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'AGENT_ERROR'
  );
  assert.equal(siblingAborted, true);

  // 3. LoopAgent exits via escalate signal before maxIterations
  let loopRuns = 0;
  const improver = createSimpleTextAgent({
    name: 'improver',
    handler(ctx) {
      loopRuns += 1;
      const iter = ctx.state.get<number>('temp:loopIteration');
      return `v${iter}`;
    },
  });
  const reviewer = {
    ...createSimpleTextAgent({
      name: 'reviewer',
      handler: () => 'checking',
    }),
    async *runAsync(ctx: Parameters<typeof improver.runAsync>[0]) {
      const iter = ctx.state.get<number>('temp:loopIteration') ?? 0;
      const approved = iter >= 1;
      yield createAiEvent({
        invocationId: ctx.invocationId,
        sessionId: ctx.sessionId,
        author: 'reviewer',
        kind: 'model_response',
        turnComplete: true,
        content: createTextMessage('assistant', approved ? 'LGTM' : 'Needs pass 2'),
        actions: approved ? { escalate: true } : {},
      });
    },
  };
  const loopRes = await createRunner({
    appName: 'orch',
    agent: createLoopAgent({ name: 'refine_loop', subAgents: [improver, reviewer], maxIterations: 5 }),
  }).run({ userId: 'u1', message: 'polish' });
  assert.equal(loopRuns, 2);
  assert.equal(loopRes.finalText, 'LGTM');

  // 4. BranchAgent conditional routing + fallback + error on unmatched
  const brancher = createBranchAgent({
    name: 'router_branch',
    branches: [
      {
        when: (_ctx, input) => (input?.parts[0]?.type === 'text' ? input.parts[0].text.includes('urgent') : false),
        agent: createSimpleTextAgent({ name: 'urgent_desk', handler: () => 'p0-handled' }),
      },
    ],
    fallback: createSimpleTextAgent({ name: 'standard_desk', handler: () => 'std-handled' }),
  });
  const branchUrgent = await createRunner({ appName: 'orch', agent: brancher }).run({
    userId: 'u1',
    message: 'urgent outage',
  });
  assert.equal(branchUrgent.finalText, 'p0-handled');
  const branchStd = await createRunner({ appName: 'orch', agent: brancher }).run({
    userId: 'u1',
    message: 'question',
  });
  assert.equal(branchStd.finalText, 'std-handled');

  // 5. GraphAgent topological waves, cycle guard, and conditional node skip
  const a1 = createSimpleTextAgent({ name: 'n_a', handler: () => 'A' });
  const b1 = createSimpleTextAgent({ name: 'n_b', handler: () => 'B' });
  assert.throws(
    () =>
      createGraphAgent({
        name: 'cyclic_graph',
        nodes: [
          { id: 'a', agent: a1, dependsOn: ['b'] },
          { id: 'b', agent: b1, dependsOn: ['a'] },
        ],
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );

  const trace: string[] = [];
  const graph = createGraphAgent({
    name: 'dag_pipeline',
    nodes: [
      {
        id: 'fetch_users',
        agent: createSimpleTextAgent({
          name: 'g_users',
          handler: (ctx) => {
            trace.push('fetch_users');
            ctx.state.set('users', 2);
            return 'users=2';
          },
        }),
      },
      {
        id: 'fetch_orders',
        agent: createSimpleTextAgent({
          name: 'g_orders',
          handler: (ctx) => {
            trace.push('fetch_orders');
            ctx.state.set('orders', 5);
            return 'orders=5';
          },
        }),
      },
      {
        id: 'skipped_audit',
        dependsOn: ['fetch_users'],
        when: () => false,
        agent: createSimpleTextAgent({
          name: 'g_skip',
          handler: () => {
            trace.push('skipped_audit');
            return 'never';
          },
        }),
      },
      {
        id: 'synthesize',
        dependsOn: ['fetch_users', 'fetch_orders'],
        agent: createSimpleTextAgent({
          name: 'g_synth',
          handler: (ctx) => {
            trace.push('synthesize');
            return `summary:${ctx.state.get('users')}/${ctx.state.get('orders')}`;
          },
        }),
      },
    ],
  });

  assert.deepEqual(graph.getExecutionWaves(), [
    ['fetch_users', 'fetch_orders'],
    ['skipped_audit', 'synthesize'],
  ]);
  const graphRes = await createRunner({ appName: 'orch', agent: graph }).run({
    userId: 'u1',
    message: 'run dag',
  });
  assert.equal(graphRes.finalText, 'summary:2/5');
  assert.equal(trace.includes('skipped_audit'), false);
  assert.equal(trace[trace.length - 1], 'synthesize');
  assert.ok(graph.findAgent('g_synth'));
});

test('@valdevra/ai-agents: Memory session service and checkpoint store enforce LRU capacity bounds', async () => {
  const sessions = createMemorySessionService({ maxSessions: 2 });
  await sessions.createSession({ appName: 'app', userId: 'u1', sessionId: 's1', initialState: { step: 1 } });
  await sessions.createSession({ appName: 'app', userId: 'u1', sessionId: 's2', initialState: { step: 2 } });
  // Touch s1 so s2 becomes the LRU candidate
  assert.ok(await sessions.getSession({ appName: 'app', userId: 'u1', sessionId: 's1' }));
  await sessions.createSession({ appName: 'app', userId: 'u1', sessionId: 's3', initialState: { step: 3 } });

  assert.ok(await sessions.getSession({ appName: 'app', userId: 'u1', sessionId: 's1' }));
  assert.equal(await sessions.getSession({ appName: 'app', userId: 'u1', sessionId: 's2' }), null);
  assert.ok(await sessions.getSession({ appName: 'app', userId: 'u1', sessionId: 's3' }));
  assert.deepEqual(sessions.stateManager.snapshotScope('session', 's2'), {});

  const checkpoints = createMemoryRunnerCheckpointStore({ maxCheckpoints: 2 });
  const makeCp = (ticketId: string) => ({
    ticketId,
    appName: 'app',
    userId: 'u1',
    sessionId: 's1',
    invocationId: 'inv_1',
    agentName: 'agent',
    pendingCall: { callId: 'c1', toolName: 'deploy', args: {}, ticketId },
    createdAt: new Date().toISOString(),
  });
  await checkpoints.save(makeCp('t1'));
  await checkpoints.save(makeCp('t2'));
  assert.ok(await checkpoints.get('t1')); // Refresh t1
  await checkpoints.save(makeCp('t3'));
  assert.ok(await checkpoints.get('t1'));
  assert.equal(await checkpoints.get('t2'), null);
  assert.ok(await checkpoints.get('t3'));
});

test('@valdevra/ai-agents Phase 60: NaN/Infinity runner timeout & checkpoint bounds, session prototype safety & cyclic tokens', async () => {
  // 1. Checkpoint store normalizes NaN maxCheckpoints
  const cpStore = createMemoryRunnerCheckpointStore({ maxCheckpoints: Number.NaN });
  for (let i = 0; i < 3; i++) {
    await cpStore.save({
      ticketId: `tk_${i}`,
      appName: 'app',
      userId: 'u1',
      sessionId: 's1',
      invocationId: 'inv',
      agentName: 'agent',
      pendingCall: { callId: `c_${i}`, toolName: 't', args: {}, ticketId: `tk_${i}` },
      createdAt: new Date().toISOString(),
    });
  }
  assert.ok(await cpStore.get('tk_0'));
  assert.ok(await cpStore.get('tk_2'));

  // 2. Runner with timeoutMs: Infinity does NOT immediately abort due to 32-bit timer overflow
  const slowAgent = createSimpleTextAgent({
    name: 'slow_ok',
    async handler() {
      await new Promise((r) => setTimeout(r, 15));
      return 'completed cleanly';
    },
  });
  const runner = createRunner({ appName: 'p60', agent: slowAgent });
  const runRes = await runner.run({
    userId: 'u1',
    message: 'go',
    runConfig: { timeoutMs: Number.POSITIVE_INFINITY },
  });
  assert.equal(runRes.finalText, 'completed cleanly');

  // 3. SessionService blocks prototype keys across app:/user:/session scopes and handles NaN limits
  const sessions = createMemorySessionService({
    maxEventsPerSession: Number.NaN,
    maxSessions: Number.NaN,
  });
  const created = await sessions.createSession({
    appName: 'p60',
    userId: 'u1',
    sessionId: 's_proto',
    initialState: JSON.parse(
      '{"__proto__":{"polluted":1},"app:__proto__":"bad","user:constructor":"bad","safe":"yes"}'
    ),
  });
  assert.equal(created.state.safe, 'yes');
  assert.equal(Object.prototype.hasOwnProperty.call(created.state, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(created.state, 'app:__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(created.state, 'user:constructor'), false);
  assert.equal(({} as { polluted?: number }).polluted, undefined);

  // 4. Compact / estimate tokens handles cyclic toolCall args without crashing
  const cyclicArgs: Record<string, unknown> = { topic: 'loop' };
  cyclicArgs.self = cyclicArgs;
  const cyclicEvent = createAiEvent({
    invocationId: 'inv_cyc',
    sessionId: 's_proto',
    author: 'agent',
    kind: 'model_response',
    content: {
      role: 'assistant',
      parts: [{ type: 'toolCall', callId: 'c_cyc', name: 'tool', args: cyclicArgs }],
    },
  });
  const compacted = await compactSessionMessages({
    events: [cyclicEvent],
    maxEstimatedTokens: 1000,
    maxHistoryMessages: Number.NaN,
  });
  assert.equal(compacted.messages.length, 1);
  assert.ok(compacted.estimatedTokens > 0);
});

test('@valdevra/ai-agents Phase 72: llmAgent handles BigInt/circular instruction state and strips __proto__ from JSON output', async () => {
  let capturedInstruction = '';
  const baseModel = createMockModel({
    id: 'mock-p72-agent',
    responses: ['```json\n{"answer":"ok","__proto__":{"polluted":1},"constructor":"bad"}\n```'],
  });
  const model = {
    ...baseModel,
    async generate(req: Parameters<typeof baseModel.generate>[0]) {
      capturedInstruction = req.systemInstruction ?? '';
      return baseModel.generate(req);
    },
  };

  const models = createModelRegistry();
  models.register(model);
  const sessionService = createMemorySessionService();

  const cyclicMeta: Record<string, unknown> = { count: 9n };
  cyclicMeta.self = cyclicMeta;

  const agent = createLlmAgent({
    name: 'p72_agent',
    model: 'mock-p72-agent',
    instruction: 'count={big} meta={meta}',
    outputSchema: v.object({ answer: v.string() }),
    outputKey: 'result',
  });

  const runner = createRunner({
    appName: 'p72-app',
    agent,
    models,
    sessionService,
  });

  await sessionService.createSession({
    appName: 'p72-app',
    userId: 'u1',
    sessionId: 's_p72',
    initialState: { big: 42n, meta: cyclicMeta },
  });

  const res = await runner.run({
    userId: 'u1',
    sessionId: 's_p72',
    message: 'go',
  });

  assert.ok(capturedInstruction.includes('count=42'));
  assert.ok(capturedInstruction.includes('[Circular]'));
  const session = await sessionService.getSession({
    appName: 'p72-app',
    userId: 'u1',
    sessionId: res.sessionId,
  });
  const result = session?.state.result as Record<string, unknown>;
  assert.equal(result.answer, 'ok');
  assert.equal(Object.prototype.hasOwnProperty.call(result, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result, 'constructor'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('@valdevra/ai-agents ADR-130: llmAgent instruction state preserves shared non-cyclic refs and formats Errors', async () => {
  let capturedInstruction = '';
  const baseModel = createMockModel({
    id: 'mock-adr130-agent',
    responses: ['ok'],
  });
  const model = {
    ...baseModel,
    async generate(req: Parameters<typeof baseModel.generate>[0]) {
      capturedInstruction = req.systemInstruction ?? '';
      return baseModel.generate(req);
    },
  };

  const models = createModelRegistry();
  models.register(model);
  const sessionService = createMemorySessionService();

  const shared = { tier: 'enterprise' };
  const agent = createLlmAgent({
    name: 'adr130_agent',
    model: 'mock-adr130-agent',
    instruction: 'dag={dag} err={err}',
  });

  const runner = createRunner({
    appName: 'adr130-app',
    agent,
    models,
    sessionService,
  });

  await sessionService.createSession({
    appName: 'adr130-app',
    userId: 'u1',
    sessionId: 's_adr130',
    initialState: {
      dag: { first: shared, second: shared },
      err: new Error('upstream-timeout'),
    },
  });

  await runner.run({ userId: 'u1', sessionId: 's_adr130', message: 'go' });
  assert.ok(!capturedInstruction.includes('[Circular]'));
  assert.ok(capturedInstruction.includes('dag={"first":{"tier":"enterprise"},"second":{"tier":"enterprise"}}'));
  assert.ok(capturedInstruction.includes('err={"name":"Error","message":"upstream-timeout"}'));
});

test('@valdevra/ai-agents ADR-131: createSession rolls back on invalid initialState & appendEvent preserves LRU order on clone failure', async () => {
  const sessionService = createMemorySessionService({ maxSessions: 2 });

  // 1. Failed createSession rolls back orphaned session entry and partial scoped state
  await assert.rejects(() =>
    sessionService.createSession({
      appName: 'rb-app',
      userId: 'u1',
      sessionId: 'bad-sess',
      initialState: {
        goodKey: 'written-before-failure',
        badKey: () => 'uncloneable',
      },
    })
  );
  assert.equal(
    await sessionService.getSession({ appName: 'rb-app', userId: 'u1', sessionId: 'bad-sess' }),
    null
  );
  assert.equal(sessionService.stateManager.get('session', 'bad-sess', 'goodKey'), undefined);

  // 2. Failed appendEvent does not promote oldest session ahead of newer session in LRU
  await sessionService.createSession({ appName: 'rb-app', userId: 'u1', sessionId: 's-old' });
  await sessionService.createSession({ appName: 'rb-app', userId: 'u1', sessionId: 's-new' });
  await assert.rejects(() =>
    sessionService.appendEvent({
      appName: 'rb-app',
      userId: 'u1',
      sessionId: 's-old',
      event: {
        id: 'ev-bad',
        invocationId: 'inv-1',
        author: 'user',
        kind: 'user_message',
        timestamp: new Date().toISOString(),
        partial: false,
        actions: { stateDelta: { fn: () => 'bad' } },
        content: { role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      },
    })
  );
  await sessionService.createSession({ appName: 'rb-app', userId: 'u1', sessionId: 's-third' });
  assert.equal(
    await sessionService.getSession({ appName: 'rb-app', userId: 'u1', sessionId: 's-old' }),
    null
  );
  assert.ok(
    await sessionService.getSession({ appName: 'rb-app', userId: 'u1', sessionId: 's-new' })
  );
});

test('@valdevra/ai-agents ADR-132: orchestration NaN bounds, early-exit abort, __proto__ safety & runner resume isolation', async () => {
  const textAgent = (name: string, reply: string) =>
    createSimpleTextAgent({ name, handler: () => reply });

  // 1. ParallelAgent handles NaN concurrency without hanging and avoids __proto__ pollution
  const protoAgent = textAgent('__proto__', 'safe-proto');
  const peerAgent = textAgent('peer', 'safe-peer');
  const parallel = createParallelAgent({
    name: 'p-nan',
    subAgents: [protoAgent, peerAgent],
    concurrency: Number.NaN,
    outputKey: 'results',
  });
  const parallelRunner = createRunner({ appName: 'app-a', agent: parallel });
  const pRes = await parallelRunner.run({ userId: 'u1', message: 'go' });
  const results = pRes.state.results as Record<string, string>;
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(Object.getPrototypeOf(results), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(results, '__proto__'), true);
  assert.equal(results.peer, 'safe-peer');

  // 2. ParallelAgent early break aborts in-flight sibling branch
  let abortedInFlight = false;
  const fastAgent = textAgent('fast', 'first');
  const slowAgent = {
    name: 'slow',
    description: 'slow branch',
    subAgents: [] as ReturnType<typeof textAgent>[],
    plugins: [],
    guardrails: [],
    findAgent(name: string) {
      return name === 'slow' ? this : undefined;
    },
    async *runAsync(ctx: { signal: AbortSignal; invocationId: string; sessionId?: string }) {
      await new Promise<void>((resolve) => {
        if (ctx.signal.aborted) {
          abortedInFlight = true;
          resolve();
          return;
        }
        const t = setTimeout(resolve, 250);
        ctx.signal.addEventListener(
          'abort',
          () => {
            abortedInFlight = true;
            clearTimeout(t);
            resolve();
          },
          { once: true }
        );
      });
      yield createAiEvent({
        invocationId: ctx.invocationId,
        sessionId: ctx.sessionId,
        author: 'slow',
        kind: 'model_response',
        content: createTextMessage('assistant', 'late'),
      });
    },
  };
  const cancelParallel = createParallelAgent({ name: 'p-cancel', subAgents: [fastAgent, slowAgent] });
  const cancelRunner = createRunner({ appName: 'app-a', agent: cancelParallel });
  for await (const ev of cancelRunner.runAsync({ userId: 'u1', message: 'stop-early' })) {
    if (ev.kind === 'model_response' && ev.author === 'fast') {
      break;
    }
  }
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(abortedInFlight, true);

  // 3. LoopAgent with NaN maxIterations falls back instead of running 0 iterations
  let loopHits = 0;
  const loopAgent = createLoopAgent({
    name: 'l-nan',
    maxIterations: Number.NaN,
    subAgents: [textAgent('step', 'ok')],
    until: () => {
      loopHits += 1;
      return true;
    },
  });
  const loopRunner = createRunner({ appName: 'app-a', agent: loopAgent });
  await loopRunner.run({ userId: 'u1', message: 'loop' });
  assert.equal(loopHits, 1);

  // 4. GraphAgent with NaN concurrency runs cleanly without hanging
  const graph = createGraphAgent({
    name: 'g-nan',
    concurrency: Number.NaN,
    nodes: [
      { id: 'n1', agent: textAgent('a1', 'one') },
      { id: 'n2', agent: textAgent('a2', 'two') },
    ],
  });
  const graphRunner = createRunner({ appName: 'app-a', agent: graph });
  const gRes = await graphRunner.run({ userId: 'u1', message: 'graph' });
  assert.equal(gRes.events.filter((e) => e.kind === 'model_response').length, 2);

  // 5. Runner.resumeAsync enforces appName isolation & validates agentName before consuming ticket
  const checkpoints = createMemoryRunnerCheckpointStore();
  const approvals = createApprovalManager();
  const ticket = approvals.request({
    invocationId: 'inv-1',
    callId: 'call-1',
    toolName: 'danger',
    args: {},
    reason: 'confirm',
  });
  await checkpoints.save({
    ticketId: ticket.ticketId,
    appName: 'app-alpha',
    userId: 'u1',
    sessionId: 'sess-1',
    invocationId: 'inv-1',
    agentName: 'missing-agent',
    pendingCall: { callId: 'call-1', toolName: 'danger', args: {}, ticketId: ticket.ticketId },
    createdAt: new Date().toISOString(),
  });

  const wrongAppRunner = createRunner({
    appName: 'app-beta',
    agent: textAgent('root', 'ok'),
    checkpointStore: checkpoints,
    approvalManager: approvals,
  });
  await assert.rejects(
    () =>
      wrongAppRunner.resume({
        userId: 'u1',
        sessionId: 'sess-1',
        ticketId: ticket.ticketId,
        reviewerId: 'rev-1',
        approved: true,
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'TOOL_PERMISSION_DENIED'
  );
  assert.equal(approvals.listPending('inv-1').length, 1);

  const missingAgentRunner = createRunner({
    appName: 'app-alpha',
    agent: textAgent('root', 'ok'),
    checkpointStore: checkpoints,
    approvalManager: approvals,
  });
  await assert.rejects(
    () =>
      missingAgentRunner.resume({
        userId: 'u1',
        sessionId: 'sess-1',
        ticketId: ticket.ticketId,
        reviewerId: 'rev-1',
        approved: true,
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'AGENT_NOT_FOUND'
  );
  assert.equal(approvals.listPending('inv-1').length, 1);
  assert.ok(await checkpoints.get(ticket.ticketId));
});

test('@valdevra/ai-agents ADR-198: llmAgent rejects structured JSON output nested past depth 32', async () => {
  const open = '{"a":'.repeat(36);
  const close = '}'.repeat(36);
  const model = createMockModel({
    id: 'mock-adr198-deep',
    responses: [`${open}1${close}`],
  });
  const models = createModelRegistry();
  models.register(model);
  const sessionService = createMemorySessionService();
  const agent = createLlmAgent({
    name: 'adr198_agent',
    model: 'mock-adr198-deep',
    instruction: 'respond',
    outputSchema: v.unknown(),
    outputKey: 'out',
  });
  const runner = createRunner({
    appName: 'adr198-app',
    agent,
    models,
    sessionService,
  });
  await assert.rejects(
    () =>
      runner.run({
        userId: 'u1',
        sessionId: 's_adr198',
        message: 'go',
      }),
    /nesting depth/i
  );
});

test('ADR-261: createRunner skips timeout timer on pre-aborted signal and clamps oversized timeoutMs', async () => {
  const seenAborted: boolean[] = [];
  const runner = createRunner({
    appName: 'adr261-app',
    agent: createSimpleTextAgent({
      name: 'echo_adr261',
      handler(ctx) {
        seenAborted.push(ctx.signal.aborted);
        return 'ok';
      },
    }),
    sessionService: createMemorySessionService(),
  });
  const origSetTimeout = globalThis.setTimeout;
  const delays: number[] = [];
  globalThis.setTimeout = ((fn: Parameters<typeof setTimeout>[0], delay?: number, ...args: unknown[]) => {
    delays.push(delay ?? 0);
    return origSetTimeout(fn, delay, ...(args as []));
  }) as typeof setTimeout;

  try {
    const preAborted = new AbortController();
    preAborted.abort(new Error('already-aborted'));
    await assert.rejects(
      () =>
        runner.run({
          userId: 'u1',
          sessionId: 's_adr261_preaborted',
          message: 'hello',
          runConfig: {
            signal: preAborted.signal,
            timeoutMs: 60_000,
          },
        }),
      /cancelled/i
    );
    assert.equal(delays.length, 0);

    const out = await runner.run({
      userId: 'u1',
      sessionId: 's_adr261_clamped',
      message: 'hello',
      runConfig: {
        timeoutMs: 9_999_999_999.8,
      },
    });
    assert.equal(out.finalText, 'ok');
    assert.deepEqual(seenAborted, [true, false]);
    assert.deepEqual(delays, [2_147_483_647]);
  } finally {
    globalThis.setTimeout = origSetTimeout;
  }
});

test('ADR-285: getSession with fractional maxEvents (0.5) returns empty array instead of all events', async () => {
  const sessions = createMemorySessionService();
  await sessions.createSession({ appName: 'adr285-app', userId: 'u1', sessionId: 's1' });
  for (let i = 1; i <= 2; i++) {
    await sessions.appendEvent({
      appName: 'adr285-app',
      userId: 'u1',
      sessionId: 's1',
      event: createAiEvent({
        invocationId: `inv_${i}`,
        sessionId: 's1',
        author: 'user',
        kind: 'user_message',
        content: createTextMessage('user', `msg ${i}`),
      }),
    });
  }
  const empty = await sessions.getSession({ appName: 'adr285-app', userId: 'u1', sessionId: 's1', maxEvents: 0.5 });
  assert.ok(empty);
  assert.equal(empty.events.length, 0);
  const one = await sessions.getSession({ appName: 'adr285-app', userId: 'u1', sessionId: 's1', maxEvents: 1.9 });
  assert.ok(one);
  assert.equal(one.events.length, 1);
});

test('@valdevra/ai-agents ADR-286: createLlmAgent falls back cleanly when maxSteps is non-finite', async () => {
  const { createMockModel } = await import('../../ai-core/src/index.ts');
  const agent = createLlmAgent({
    name: 'adr286_agent',
    model: createMockModel({ id: 'adr286-nan-steps', responses: ['step-ok'] }),
    instruction: 'Reply briefly.',
    maxSteps: Number.NaN,
  });
  const runner = createRunner({ appName: 'adr286-app', agent });
  const out = await runner.run({ userId: 'u1', sessionId: 's1', message: 'hi' });
  assert.equal(out.finalText, 'step-ok');
});

test('@valdevra/ai-agents ADR-288: session and runner reuse shared sanitizeFiniteInt from runtimeInternals', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { createMemoryRunnerCheckpointStore } = await import('./index.ts');

  for (const file of ['session.ts', 'runner.ts']) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra/ai/agents', file), 'utf8');
    assert.equal(/function\s+sanitizeFiniteInt\b/.test(src), false, `Duplicate sanitizeFiniteInt in ${file}`);
  }

  const store = createMemoryRunnerCheckpointStore({ maxCheckpoints: Number.NaN });
  await store.save({
    ticketId: 't1',
    appName: 'adr288',
    userId: 'u1',
    sessionId: 's1',
    status: 'paused',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    events: [],
  } as never);
  assert.ok(await store.get('t1'));
});

test('@valdevra/ai-agents ADR-298: entire src/valdevra/ai tree has zero raw Object.defineProperty and llmAgent detects JSON cycles', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join, resolve } = await import('node:path');
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        out.push(...walk(full));
      } else if (/\.(ts|tsx)$/.test(entry) && !entry.includes('.test.')) {
        out.push(full);
      }
    }
    return out;
  };
  const aiRoot = resolve(process.cwd(), 'src/valdevra/ai');
  const files = walk(aiRoot);
  assert.ok(files.length > 20, `Expected AI module files under ${aiRoot}`);
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    assert.equal(
      src.includes('Object.defineProperty('),
      false,
      `Expected no raw Object.defineProperty( in ${file}`
    );
  }
  const llmSrc = readFileSync(resolve(aiRoot, 'agents/llmAgent.ts'), 'utf8');
  assert.ok(llmSrc.includes('Circular reference detected in agent JSON'));
});

test('@valdevra/ai-agents ADR-301: hitl.ts reuses shared toSafeIso and clamps extreme finite ttlMs', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const hitlSrc = readFileSync(resolve(process.cwd(), 'src/valdevra/ai/hitl.ts'), 'utf8');
  assert.ok(hitlSrc.includes('toSafeIso'));
  assert.equal(hitlSrc.includes('MAX_HITL_DATE_MS'), false);

  const approvals = createApprovalManager();
  const ticket = approvals.request({
    toolName: 'danger',
    callId: 'c1',
    invocationId: 'inv1',
    args: { ok: true },
    ttlMs: 1e16,
  });
  assert.ok(ticket.expiresAt !== null);
  assert.ok(Number.isFinite(Date.parse(ticket.expiresAt)));
});

test('@valdevra/ai-agents ADR-314: session estimators, eventsToMessages, and LlmAgent guard malformed parts', async () => {
  const { estimatePartTokens, estimateMessageTokens, eventsToMessages } = await import(
    '../../../src/valdevra/ai/agents/session.ts'
  );
  const { createAiEvent } = await import('../../../src/valdevra/ai/events.ts');
  const { createLlmAgent } = await import('../../../src/valdevra/ai/agents/llmAgent.ts');
  const { createRunner } = await import('../../../src/valdevra/ai/agents/runner.ts');

  assert.equal(estimatePartTokens(null as never), 0);
  assert.equal(estimatePartTokens({ type: 'text', text: 123 } as never), 1);
  assert.equal(estimatePartTokens({ type: 'inlineData', dataBase64: null } as never), 85);
  assert.equal(estimatePartTokens({ type: 'toolCall', name: 42, args: {} } as never), 4);
  assert.equal(estimateMessageTokens({ role: 'user', parts: 'bad' as never }), 4);

  const badEvent = createAiEvent({
    invocationId: 'inv-314',
    sessionId: 'sess-314',
    author: 'user',
    kind: 'user_message',
    content: { role: 'user', parts: 'not-an-array' as never },
  });
  const goodEvent = createAiEvent({
    invocationId: 'inv-314',
    sessionId: 'sess-314',
    author: 'user',
    kind: 'user_message',
    content: { role: 'user', parts: [{ type: 'text', text: 'valid' }] },
  });
  const msgs = eventsToMessages([badEvent, goodEvent]);
  assert.equal(msgs.length, 1);

  const agent = createLlmAgent({
    name: 'malformed-parts-agent',
    model: {
      id: 'mock:malformed-parts',
      provider: 'mock',
      capabilities: {
        streaming: false,
        toolCalling: true,
        structuredOutput: false,
        vision: false,
        audio: false,
        reasoning: false,
      },
      async generate() {
        return {
          provider: 'mock',
          model: 'mock:malformed-parts',
          finishReason: 'stop',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          message: { role: 'assistant', parts: [null, { type: 'text', text: 'recovered' }] as never },
        };
      },
    },
  });
  const runner = createRunner({ agent });
  const run = await runner.run({ userId: 'u-314', message: 'hi' });
  assert.equal(run.finalText, 'recovered');
});

test('@valdevra/ai-agents ADR-315: PlanReAct planner guards malformed parts and non-string text', async () => {
  const { createPlanReActPlanner } = await import('../../../src/valdevra/ai/agents/planner.ts');
  const planner = createPlanReActPlanner();
  const baseResponse = {
    provider: 'mock',
    model: 'mock:plan',
    finishReason: 'stop' as const,
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
  };

  const nonArray = await planner.processResponse!({} as never, {
    ...baseResponse,
    message: { role: 'assistant', parts: 'bad' as never },
  }, 0);
  assert.equal(nonArray.response.message.parts, 'bad' as never);

  const mixed = await planner.processResponse!({} as never, {
    ...baseResponse,
    message: {
      role: 'assistant',
      parts: [null, { type: 'text', text: 42 }, { type: 'text', text: '/*FINAL_ANSWER*/\ndone' }] as never,
    },
  }, 0);
  assert.ok(Array.isArray(mixed.response.message.parts));
  assert.equal(mixed.response.message.parts.length, 1);
});

test('@valdevra/ai-agents ADR-325: LlmAgent guards approvalTicketsByCallId prototype lookups and array outputs', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const src = readFileSync(resolve(process.cwd(), 'src/valdevra/ai/agents/llmAgent.ts'), 'utf8');
  assert.ok(src.includes('!UNSAFE_AGENT_JSON_KEYS.has(tc.callId)'));
  assert.ok(src.includes('own.call(ticketByCallId, tc.callId)'));
  assert.ok(src.includes('!Array.isArray(execResult.output)'));
});

test('@valdevra/ai-agents ADR-326: agentAsTool guards state seeding against arrays and unsafe keys', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const src = readFileSync(resolve(process.cwd(), 'src/valdevra/ai/toolExecutor.ts'), 'utf8');
  assert.ok(src.includes('maybeState && typeof maybeState === \'object\' && !Array.isArray(maybeState)'));
  assert.ok(src.includes('if (UNSAFE_DELTA_KEYS.has(k)) continue;'));
});

test('@valdevra/ai-agents ADR-330: session service prevents :: key collisions, ignores array stateDelta, and honors maxEvents: 0', async () => {
  const { createMemorySessionService } = await import('../../../src/valdevra/ai/agents/session.ts');
  const { createAiEvent } = await import('../../../src/valdevra/ai/events.ts');
  const sessions = createMemorySessionService();

  // 1. Delimiter collision must not alias two distinct (appName, userId, sessionId) tuples
  await sessions.createSession({ appName: 'a::b', userId: 'c', sessionId: 's1' });
  await sessions.createSession({ appName: 'a', userId: 'b::c', sessionId: 's1' });

  // 2. Array initialState and array event stateDelta must be ignored
  const created = await sessions.createSession({
    appName: 'app',
    userId: 'u1',
    sessionId: 'sess-330',
    initialState: ['bad'] as unknown as Record<string, unknown>,
  });
  assert.deepEqual(created.state, {});

  await sessions.appendEvent({
    appName: 'app',
    userId: 'u1',
    sessionId: 'sess-330',
    event: createAiEvent({
      invocationId: 'inv-330',
      sessionId: 'sess-330',
      author: 'agent',
      kind: 'model_response',
      actions: { stateDelta: ['also-bad'] as unknown as Record<string, unknown> },
    }),
  });
  const afterDelta = await sessions.getSession({ appName: 'app', userId: 'u1', sessionId: 'sess-330' });
  assert.deepEqual(afterDelta?.state, {});
  assert.equal(afterDelta?.events.length, 1);

  // 3. maxEvents: 0 returns an empty event slice instead of all events
  const emptyEvents = await sessions.getSession({
    appName: 'app',
    userId: 'u1',
    sessionId: 'sess-330',
    maxEvents: 0,
  });
  assert.deepEqual(emptyEvents?.events, []);
});

test('@valdevra/ai-agents ADR-358: session service and compaction guard malformed inputs and non-cloneable metadata', async () => {
  const {
    createMemorySessionService: createSess,
    eventsToMessages,
    compactSessionMessages,
  } = await import('../../../src/valdevra/ai/agents/session.ts');

  assert.throws(() => createSess(null as never), /plain object/);
  const sessions = createSess({ maxSessions: 1 });
  await assert.rejects(() => sessions.createSession(null as never), /plain object/);
  await assert.rejects(
    () => sessions.createSession({ appName: 'app', userId: 'u1', metadata: [] as never }),
    /metadata must be a plain object/
  );
  await assert.rejects(
    () =>
      sessions.createSession({
        appName: 'app',
        userId: 'u1',
        metadata: { fn: () => 'bad' } as never,
      }),
    /structured-cloneable/i
  );

  // Valid session must exist and not be evicted by invalid createSession call
  await sessions.createSession({ appName: 'app', userId: 'u1', sessionId: 'keep-me' });
  await assert.rejects(
    () => sessions.createSession({ appName: 'app', userId: 'u1', metadata: [] as never }),
    /metadata must be a plain object/
  );
  assert.ok(await sessions.getSession({ appName: 'app', userId: 'u1', sessionId: 'keep-me' }));

  assert.equal(await sessions.getSession(null as never), null);
  assert.deepEqual(await sessions.listSessions(null as never), []);
  assert.equal(await sessions.deleteSession(null as never), false);
  await assert.rejects(() => sessions.appendEvent(null as never), /plain input and event/);
  await assert.rejects(
    () =>
      sessions.appendEvent({
        appName: 'app',
        userId: 'u1',
        sessionId: 'keep-me',
        event: { fn: () => 'bad' } as never,
      }),
    /structured-cloneable/i
  );

  assert.deepEqual(eventsToMessages('bad' as never), []);
  const emptyCompact = await compactSessionMessages(null as never);
  assert.deepEqual(emptyCompact.messages, []);
  const compactRes = await compactSessionMessages({
    events: [
      null as never,
      {
        id: 'e1',
        invocationId: 'i1',
        timestamp: new Date().toISOString(),
        author: 'user',
        kind: 'user_message',
        actions: { stateDelta: {} },
        content: { role: 'user', parts: [{ type: 'text', text: 'first' }] },
      },
      {
        id: 'e2',
        invocationId: 'i2',
        timestamp: new Date().toISOString(),
        author: 'user',
        kind: 'user_message',
        actions: { stateDelta: {} },
        content: { role: 'user', parts: [{ type: 'text', text: 'second' }] },
      },
    ],
    maxHistoryMessages: 1,
    summarizer: 'not-a-fn' as never,
  });
  assert.equal(compactRes.compactedCount, 1);
  assert.equal(compactRes.summaryApplied, false);
  assert.equal(compactRes.messages.length, 1);
});

test('@valdevra/ai-agents ADR-359: LlmAgent and planners guard malformed inputs, hook returns, and circular skipSummarization output', async () => {
  const { createLlmAgent } = await import('../../../src/valdevra/ai/agents/llmAgent.ts');
  const { createBuiltInPlanner, createPlanReActPlanner } = await import(
    '../../../src/valdevra/ai/agents/planner.ts'
  );
  const { createInvocationContext } = await import('../../../src/valdevra/ai/context.ts');
  const { defineTool } = await import('../../../src/valdevra/ai/tools.ts');
  const { createTextMessage } = await import('../../../src/valdevra/ai/types.ts');
  const { v } = await import('../../../src/valdevra/validator.ts');

  assert.throws(() => createLlmAgent(null as never), /plain object/);
  assert.throws(() => createBuiltInPlanner(null as never), /plain object/);
  assert.throws(() => createPlanReActPlanner(null as never), /plain object/);

  const builtIn = createBuiltInPlanner({ reasoningEffort: 'high', instruction: 'Think first.' });
  const req = { model: 'm', messages: [], config: null as never };
  assert.equal((await builtIn.prepareRequest?.({} as never, req, 0))?.config?.reasoningEffort, 'high');
  assert.equal(await builtIn.prepareRequest?.({} as never, null as never, 0), null);

  const reactPlanner = createPlanReActPlanner({ id: '   ' });
  assert.equal(reactPlanner.id, 'valdevra:plan-react-planner');
  assert.deepEqual(reactPlanner.processResponse?.({} as never, null as never, 0), { response: null });
  assert.deepEqual(
    reactPlanner.processResponse?.({} as never, { message: 'bad' } as never, 0),
    { response: { message: 'bad' } }
  );

  // Invalid model adapter missing generate()
  const badModelAgent = createLlmAgent({ name: 'bad-model', model: {} as never });
  await assert.rejects(async () => {
    for await (const _e of badModelAgent.runAsync(
      createInvocationContext({ agentName: 'bad-model' }),
      createTextMessage('user', 'hi')
    )) {
      // consume
    }
  }, /missing generate/);

  // Non-cloneable input message fails cleanly with INVALID_CONFIG
  const simpleAgent = createLlmAgent({
    name: 'simple',
    model: {
      id: 'mock',
      provider: 'custom',
      capabilities: {
        streaming: false,
        toolCalling: true,
        vision: false,
        audio: false,
        structuredOutput: true,
        reasoning: false,
      },
      async generate() {
        return {
          model: 'mock',
          provider: 'custom',
          message: createTextMessage('assistant', 'ok'),
          finishReason: 'stop',
          usage: null as never,
        };
      },
    },
  });
  await assert.rejects(async () => {
    for await (const _e of simpleAgent.runAsync(
      createInvocationContext({ agentName: 'simple' }),
      { role: 'user', parts: [{ type: 'text', text: 'x' }], bad: () => 1 } as never
    )) {
      // consume
    }
  }, /structured-cloneable/i);

  // Null input guardrail verdict fails closed with GUARDRAIL_BLOCKED
  const failClosedAgent = createLlmAgent({
    name: 'guarded',
    model: {
      id: 'mock',
      provider: 'custom',
      capabilities: {
        streaming: false,
        toolCalling: false,
        vision: false,
        audio: false,
        structuredOutput: false,
        reasoning: false,
      },
      async generate() {
        return {
          model: 'mock',
          provider: 'custom',
          message: createTextMessage('assistant', 'nope'),
          finishReason: 'stop',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        };
      },
    },
    guardrails: [
      {
        id: 'null-guard',
        evaluateInput: async () => null as never,
      },
    ],
  });
  await assert.rejects(async () => {
    for await (const _e of failClosedAgent.runAsync(
      createInvocationContext({ agentName: 'guarded' }),
      createTextMessage('user', 'hi')
    )) {
      // consume
    }
  }, /blocked by guardrail/i);

  // Circular skipSummarization tool output + non-object planner/plugin returns + missing usage/capabilities
  const circTool = defineTool({
    name: 'make_circ',
    description: 'Returns circular object with skipSummarization',
    parameters: v.object({}),
    skipSummarization: true,
    execute() {
      const obj: Record<string, unknown> = { ok: true };
      obj.self = obj;
      return obj;
    },
  });
  const circAgent = createLlmAgent({
    name: 'circ',
    instruction: (() => 123) as never,
    globalInstruction: (() => null) as never,
    historyEvents: 'not-an-array' as never,
    tools: [circTool],
    planner: {
      id: 'bad-planner',
      buildPlanningInstruction: () => 42 as never,
      prepareRequest: () => null as never,
      processResponse: () => null as never,
    },
    plugins: [
      {
        id: 'bad-plugin',
        beforeModel: () => 'ignored-string' as never,
        afterModel: () => null as never,
      },
    ],
    model: {
      id: 'mock-circ',
      provider: 'custom',
      capabilities: undefined as never,
      async generate() {
        return {
          model: 'mock-circ',
          provider: 'custom',
          message: {
            role: 'assistant',
            parts: [{ type: 'toolCall', callId: 'c1', name: 'make_circ', args: {} }],
          },
          finishReason: 'tool_calls',
          usage: undefined as never,
        };
      },
    },
  });
  const events: Array<{ kind: string; content?: { parts?: Array<{ type: string; text?: string }> } }> = [];
  for await (const ev of circAgent.runAsync(
    createInvocationContext({
      agentName: 'circ',
      metadata: { historyEvents: 'bad-meta-history', pendingResumeToolCall: 'bad-resume' },
    }),
    createTextMessage('user', 'run')
  )) {
    events.push(ev);
  }
  const finalEv = events.at(-1);
  assert.equal(finalEv?.kind, 'model_response');
  assert.match(finalEv?.content?.parts?.[0]?.text ?? '', /\[Circular\]/);
});

test('@valdevra/ai-agents ADR-360: runner and orchestration agents guard malformed configs, checkpoints, and event shapes', async () => {
  const { createMemoryRunnerCheckpointStore, createRunner } = await import(
    '../../../src/valdevra/ai/agents/runner.ts'
  );
  const {
    createSequentialAgent,
    createParallelAgent,
    createLoopAgent,
    createBranchAgent,
    createGraphAgent,
  } = await import('../../../src/valdevra/ai/agents/orchestration.ts');
  const { BaseAgent } = await import('../../../src/valdevra/ai/agents.ts');
  const { createInvocationContext } = await import('../../../src/valdevra/ai/context.ts');

  assert.throws(() => createMemoryRunnerCheckpointStore(null as never), /plain object/);
  const store = createMemoryRunnerCheckpointStore({ maxCheckpoints: 1 });
  assert.equal(store.get(123 as never), null);
  assert.equal(store.delete(null as never), false);
  store.save({
    ticketId: 'keep-cp',
    appName: 'app',
    userId: 'u1',
    sessionId: 's1',
    invocationId: 'i1',
    agentName: 'a1',
    pendingCall: { callId: 'c1', toolName: 't1', args: {} },
    createdAt: new Date().toISOString(),
  });
  assert.throws(
    () =>
      store.save({
        ticketId: 'bad-cp',
        appName: 'app',
        userId: 'u1',
        sessionId: 's1',
        invocationId: 'i2',
        agentName: 'a1',
        pendingCall: { callId: 'c2', toolName: 't2', args: { fn: () => 1 } },
        createdAt: new Date().toISOString(),
      }),
    /structured-cloneable/i
  );
  // Existing valid checkpoint must not be evicted by invalid save
  assert.ok(store.get('keep-cp'));

  assert.throws(() => createRunner(null as never), /plain object/);
  assert.throws(() => createRunner({ agent: {} as never }), /valid root agent/);

  // Custom agent that yields an event without `actions` plus a null item
  class MinimalAgent extends BaseAgent {
    protected async *runInternal() {
      yield null as never;
      yield {
        id: 'ev-min',
        invocationId: 'inv-min',
        timestamp: new Date().toISOString(),
        author: this.name,
        kind: 'model_response',
        content: { role: 'assistant', parts: [{ type: 'text', text: 'done' }] },
      } as never;
    }
  }
  const minAgent = new MinimalAgent({ name: 'min-agent' });
  const runner = createRunner({ appName: '   ', agent: minAgent });
  assert.equal(runner.appName, 'valdevra-ai');
  assert.throws(() => runner.runAsync(null as never), /plain input with userId/);
  await assert.rejects(
    async () => {
      for await (const _ev of runner.resumeAsync({
        ticketId: 't1',
        sessionId: 's1',
        userId: 'u1',
        reviewerId: 'rev',
        approved: 'yes' as never,
      })) {
        // consume
      }
    },
    /approved flag must be a boolean/
  );
  const runRes = await runner.run({ userId: 'u1', message: 'go' });
  assert.equal(runRes.finalText, 'done');

  // Orchestration constructor guards
  assert.throws(() => createSequentialAgent(null as never), /plain object/);
  assert.throws(() => createSequentialAgent({ name: 's', subAgents: 'bad' as never }), /at least one subAgent/);
  assert.throws(() => createParallelAgent(null as never), /plain object/);
  assert.throws(() => createLoopAgent(null as never), /plain object/);
  assert.throws(() => createBranchAgent(null as never), /plain object/);
  assert.throws(
    () => createBranchAgent({ name: 'b', branches: [null as never] }),
    /invalid branch definition/
  );
  assert.throws(() => createGraphAgent(null as never), /plain object/);
  assert.throws(
    () => createGraphAgent({ name: 'g', nodes: [null as never] }),
    /node id must be non-empty/
  );

  // SequentialAgent & LoopAgent tolerate missing ev.actions and null yielded entries
  const seq = createSequentialAgent({ name: 'seq', subAgents: [minAgent] });
  const seqEvents = [];
  for await (const ev of seq.runAsync(createInvocationContext({ agentName: 'seq' }))) {
    seqEvents.push(ev);
  }
  assert.equal(seqEvents.length, 1);

  const loop = createLoopAgent({ name: 'loop', subAgents: [minAgent], maxIterations: 1 });
  const loopEvents = [];
  for await (const ev of loop.runAsync(createInvocationContext({ agentName: 'loop' }))) {
    loopEvents.push(ev);
  }
  assert.equal(loopEvents.length, 1);
});

test('@valdevra/ai-agents ADR-415: runner and parallel orchestration handle minimal { aborted } signal stubs safely', async () => {
  const { createInvocationContext } = await import('../../ai-core/src/index.ts');
  const a1 = createSimpleTextAgent({
    name: 'a1',
    handler: () => 'alpha',
  });
  const a2 = createSimpleTextAgent({
    name: 'a2',
    handler: () => 'beta',
  });
  const par = createParallelAgent({ name: 'par', subAgents: [a1, a2] });
  const runner = createRunner({ appName: 'adr415', agent: par });

  const res = await runner.run({
    userId: 'u1',
    message: 'go',
    runConfig: { signal: { aborted: false } as unknown as AbortSignal },
  });
  assert.ok(res.events.some((e) => e.author === 'a1'));
  assert.ok(res.events.some((e) => e.author === 'a2'));

  const baseInv = createInvocationContext({ agentName: 'par' });
  await assert.rejects(
    async () => {
      for await (const _ev of par.runAsync({
        ...baseInv,
        signal: { aborted: true } as unknown as AbortSignal,
      })) {
        // consumes stream until cancellation
      }
    },
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'CANCELLED'
  );
});




