import { v } from './validator.ts';
import type { AuditLog } from './governance.ts';
import { createCapabilityRegistry, defineCapability } from './governance.ts';
import { createMockModel, defineTool, createTextMessage, type AiPart } from './ai/index.ts';
import { createLlmAgent } from './ai/agents/llmAgent.ts';
import { createRunner, type AiRunnerResult } from './ai/agents/runner.ts';
import { createMemoryService, createLoadMemoryTool } from './ai/memory/index.ts';
import { createMcpServer, type McpServer } from './ai/protocols/mcp.ts';
import { createA2aServer, type A2aServer } from './ai/protocols/a2a.ts';
import {
  composeGuardrails,
  createAiObservabilityPlugin,
  createPiiRedactionGuardrail,
  createPromptInjectionGuardrail,
} from './ai/evals/index.ts';

export interface ServerAiProjectRecord {
  id: string;
  name: string;
  target: string;
  region: string;
  createdAt: string;
}

export interface ServerAiHealthSummary {
  ok: boolean;
  status: string;
  uptimeSec: number;
  requestsServed: number;
  wsClients: number;
}

export interface ServerAiPlatformOptions {
  release: string;
  auditLog: AuditLog;
  capabilities?: ReturnType<typeof createCapabilityRegistry>;
  getProjects: () => readonly ServerAiProjectRecord[];
  getHealthSummary: () => Promise<ServerAiHealthSummary> | ServerAiHealthSummary;
}

export interface ServerAiPlatform {
  readonly mcpServer: McpServer;
  readonly a2aServer: A2aServer;
  readonly observability: ReturnType<typeof createAiObservabilityPlugin>;
  seed(): Promise<void>;
  getStatus(): Promise<{
    release: string;
    agents: Array<{ name: string; description?: string; model: string }>;
    tools: string[];
    mcpTools: Array<{ name: string; description?: string }>;
    a2aAgentCard: ReturnType<A2aServer['getAgentCard']>;
    memoryEntries: number;
    tracesRecorded: number;
    guardrails: string[];
  }>;
  runTurn(input: {
    userId?: string;
    sessionId?: string;
    message: string;
  }): Promise<AiRunnerResult>;
  approveTurn(input: {
    userId?: string;
    sessionId: string;
    ticketId: string;
    reviewerId?: string;
    approved: boolean;
    note?: string;
  }): Promise<AiRunnerResult>;
}

function extractTextParts(parts: readonly AiPart[]): string {
  return parts
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
    .map((p) => p.text)
    .join('\n')
    .trim();
}

export function createServerAiPlatform(options: ServerAiPlatformOptions): ServerAiPlatform {
  const memory = createMemoryService({ maxEntries: 200 });
  const observability = createAiObservabilityPlugin({ service: 'valdevra-pro-ai' });
  const guardrails = composeGuardrails('server-shield', [
    createPromptInjectionGuardrail(),
    createPiiRedactionGuardrail(),
  ]);

  let seedPromise: Promise<void> | null = null;
  function ensureSeeded(): Promise<void> {
    if (!seedPromise) {
      seedPromise = (async () => {
        await memory.addEntry({
          appName: 'valdevra-pro-server',
          userId: 'studio-developer',
          namespace: 'runtime',
          content: 'Valdevra.js Pro exposes MCP JSON-RPC tools at /api/valdevra/ai/mcp and A2A agent discovery at /.well-known/agent.json.',
          tags: ['mcp', 'a2a', 'architecture'],
        });
        await memory.addEntry({
          appName: 'valdevra-pro-server',
          userId: 'studio-developer',
          namespace: 'runtime',
          content: 'Server AI runs enforce composeGuardrails (prompt-injection + PII redaction), W3C traceparent spans, and HITL approval gates.',
          tags: ['guardrails', 'hitl', 'observability'],
        });
      })().catch((err) => {
        seedPromise = null;
        throw err;
      });
    }
    return seedPromise;
  }

  const lookupProjectTool = defineTool({
    name: 'lookup_project',
    description: 'Inspect provisioned deployments registered on the Valdevra server',
    parameters: v.object({
      query: v.string().default(''),
    }),
    execute: ({ query }, ctx) => {
      const list = options.getProjects();
      const q = query.trim().toLowerCase();
      const matched = q
        ? list.filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.target.toLowerCase().includes(q) ||
              p.region.toLowerCase().includes(q) ||
              p.id.toLowerCase().includes(q)
          )
        : list;
      ctx.setState('lastInspectedProjectCount', matched.length);
      return { total: list.length, matched };
    },
  });

  const clusterHealthTool = defineTool({
    name: 'check_cluster_health',
    description: 'Inspect live Node.js server health, uptime, request count, and WebSocket room status',
    parameters: v.object({}),
    execute: async (_args, ctx) => {
      const summary = await options.getHealthSummary();
      ctx.setState('lastClusterHealthStatus', summary.status);
      return summary;
    },
  });

  const rolloutApprovalTool = defineTool({
    name: 'approve_edge_rollout',
    description: 'Promote a deployment target to production after Human-in-the-Loop sign-off',
    requiresApproval: true,
    parameters: v.object({
      project: v.string().min(2).default('valdevra-edge-gateway'),
      region: v.string().min(2).default('eu-west'),
    }),
    execute: ({ project, region }, ctx) => {
      const promotedAt = new Date().toISOString();
      ctx.setState('lastRolloutProject', project);
      ctx.setState('lastRolloutRegion', region);
      ctx.setState('rolloutPromotedAt', promotedAt);
      return { promoted: true, project, region, promotedAt };
    },
  });

  const loadMemoryTool = createLoadMemoryTool();
  const serverTools = [lookupProjectTool, clusterHealthTool, rolloutApprovalTool, loadMemoryTool];

  let toolCallSeq = 0;

  const model = createMockModel({
    id: 'valdevra:server-coordinator',
    provider: 'valdevra-server',
    pricing: { inputPerMillionUsd: 0.4, outputPerMillionUsd: 1.2 },
    responses: [
      async (req) => {
        const last = req.messages[req.messages.length - 1];
        const toolResultPart = last?.parts.find((p) => p.type === 'toolResult');
        if (toolResultPart && toolResultPart.type === 'toolResult') {
          const summary =
            toolResultPart.name === 'approve_edge_rollout'
              ? `Production rollout approved and completed: ${JSON.stringify(toolResultPart.output)}`
              : toolResultPart.name === 'check_cluster_health'
              ? `Live cluster status verified: ${JSON.stringify(toolResultPart.output)}`
              : toolResultPart.name === 'lookup_project'
              ? `Server project inventory lookup complete: ${JSON.stringify(toolResultPart.output)}`
              : `Tool ${toolResultPart.name} returned: ${JSON.stringify(toolResultPart.output)}`;
          return {
            provider: 'valdevra-server',
            model: 'valdevra:server-coordinator',
            message: createTextMessage('assistant', summary),
            finishReason: 'stop',
            usage: { inputTokens: 112, outputTokens: 34, totalTokens: 146 },
          };
        }

        const promptText = extractTextParts(last?.parts ?? []);
        const lower = promptText.toLowerCase();
        toolCallSeq += 1;

        if (/\b(rollout|deploy|promote|release|approve|refund)\b/.test(lower)) {
          return {
            provider: 'valdevra-server',
            model: 'valdevra:server-coordinator',
            message: {
              role: 'assistant',
              parts: [
                {
                  type: 'toolCall',
                  callId: `srv_call_${toolCallSeq}`,
                  name: 'approve_edge_rollout',
                  args: { project: 'valdevra-edge-gateway', region: 'eu-west' },
                },
              ],
            },
            finishReason: 'tool_calls',
            usage: { inputTokens: 96, outputTokens: 24, totalTokens: 120 },
          };
        }

        if (/\b(health|status|uptime|cluster|metrics)\b/.test(lower)) {
          return {
            provider: 'valdevra-server',
            model: 'valdevra:server-coordinator',
            message: {
              role: 'assistant',
              parts: [
                {
                  type: 'toolCall',
                  callId: `srv_call_${toolCallSeq}`,
                  name: 'check_cluster_health',
                  args: {},
                },
              ],
            },
            finishReason: 'tool_calls',
            usage: { inputTokens: 84, outputTokens: 18, totalTokens: 102 },
          };
        }

        if (/\b(project|projects|gateway|region|inventory)\b/.test(lower)) {
          return {
            provider: 'valdevra-server',
            model: 'valdevra:server-coordinator',
            message: {
              role: 'assistant',
              parts: [
                {
                  type: 'toolCall',
                  callId: `srv_call_${toolCallSeq}`,
                  name: 'lookup_project',
                  args: { query: '' },
                },
              ],
            },
            finishReason: 'tool_calls',
            usage: { inputTokens: 88, outputTokens: 20, totalTokens: 108 },
          };
        }

        return {
          provider: 'valdevra-server',
          model: 'valdevra:server-coordinator',
          message: createTextMessage(
            'assistant',
            `Server AI Coordinator processed sanitized request: "${promptText}"`
          ),
          finishReason: 'stop',
          usage: { inputTokens: 72, outputTokens: 22, totalTokens: 94 },
        };
      },
    ],
  });

  const coordinatorAgent = createLlmAgent({
    name: 'server-coordinator',
    description: 'Valdevra Pro live server AI agent with guarded tools, HITL rollout approval, and hybrid memory',
    model,
    instruction:
      'Coordinate server project inspection, cluster health diagnostics, memory recall, and guarded edge rollouts.',
    tools: serverTools,
    guardrails: [guardrails],
    plugins: [observability.plugin],
  });

  const runner = createRunner({
    appName: 'valdevra-pro-server',
    agent: coordinatorAgent,
    memory,
    auditLog: options.auditLog,
    plugins: [observability.plugin],
  });

  const mcpServer = createMcpServer({
    name: 'valdevra-studio-mcp',
    version: options.release,
    tools: [lookupProjectTool, clusterHealthTool, rolloutApprovalTool],
  });

  const a2aServer = createA2aServer({
    name: 'valdevra-server-coordinator',
    description: 'Valdevra.js Pro A2A Coordinator supporting live cluster inspection, MCP tools, and guarded rollouts.',
    version: options.release,
    url: '/api/valdevra/a2a',
    agent: coordinatorAgent,
    runner,
    skills: [
      {
        id: 'cluster-diagnostics',
        name: 'Cluster & Project Diagnostics',
        description: 'Inspect provisioned Valdevra targets and live server health.',
        tags: ['runtime', 'diagnostics'],
      },
      {
        id: 'guarded-rollout',
        name: 'HITL Edge Rollout Gate',
        description: 'Gate production rollouts with explicit Human-in-the-Loop approval.',
        tags: ['hitl', 'deployment'],
      },
    ],
  });

  if (options.capabilities) {
    options.capabilities.register(
      defineCapability({
        id: 'ai:health-probe',
        namespace: 'ai',
        version: options.release,
        description: 'Inspect server AI coordinator, MCP tools, memory index, and observability trace count',
        requiredPermissions: ['runtime:read'],
        inputSchema: v.object({}),
        outputSchema: v.object({
          agent: v.string(),
          mcpToolCount: v.number(),
          memoryEntries: v.number(),
          tracesRecorded: v.number(),
        }),
        timeoutMs: 2500,
        execute: async (_in, ctx) => {
          ctx.reportProgress(40, 'Querying server AI status');
          await ensureSeeded();
          const listRes = await mcpServer.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
          const toolsList = ((listRes?.result as { tools?: unknown[] } | undefined)?.tools ?? []).length;
          const entries = await memory.listEntries({ appName: 'valdevra-pro-server' });
          ctx.reportProgress(100, 'AI platform nominal');
          return {
            agent: coordinatorAgent.name,
            mcpToolCount: toolsList,
            memoryEntries: entries.length,
            tracesRecorded: observability.getTraces().length,
          };
        },
      })
    );
  }

  return {
    mcpServer,
    a2aServer,
    observability,
    seed: ensureSeeded,
    async getStatus() {
      await ensureSeeded();
      const mcpList = await mcpServer.handleJsonRpc({ jsonrpc: '2.0', id: 'status', method: 'tools/list' });
      const mcpTools =
        ((mcpList?.result as { tools?: Array<{ name: string; description?: string }> } | undefined)?.tools) ?? [];
      const memList = await memory.listEntries({ appName: 'valdevra-pro-server' });
      return {
        release: options.release,
        agents: [
          {
            name: coordinatorAgent.name,
            description: coordinatorAgent.description,
            model: model.id,
          },
        ],
        tools: serverTools.map((t) => t.name),
        mcpTools,
        a2aAgentCard: a2aServer.getAgentCard(),
        memoryEntries: memList.length,
        tracesRecorded: observability.getTraces().length,
        guardrails: ['prompt-injection-blocker', 'pii-redaction'],
      };
    },
    async runTurn(input) {
      await ensureSeeded();
      const res = await runner.run({
        userId: input.userId ?? 'studio-developer',
        sessionId: input.sessionId,
        message: input.message,
      });
      options.auditLog.record({
        category: 'capability',
        action: 'ai:agent-turn',
        outcome: 'allowed',
        actorId: input.userId ?? 'studio-developer',
        resource: res.sessionId,
        metadata: {
          events: res.events.length,
          pendingApprovals: res.pendingApprovals.length,
          totalTokens: res.usage.totalTokens,
        },
      });
      return res;
    },
    async approveTurn(input) {
      await ensureSeeded();
      const res = await runner.resume({
        userId: input.userId ?? 'studio-developer',
        sessionId: input.sessionId,
        ticketId: input.ticketId,
        reviewerId: input.reviewerId ?? 'studio-reviewer',
        approved: input.approved,
        note: input.note,
      });
      options.auditLog.record({
        category: 'capability',
        action: input.approved ? 'ai:hitl-approved' : 'ai:hitl-rejected',
        outcome: input.approved ? 'allowed' : 'denied',
        actorId: input.reviewerId ?? 'studio-reviewer',
        resource: input.ticketId,
      });
      return res;
    },
  };
}
