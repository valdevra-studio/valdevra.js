import { CONTROL_CHAR_RE } from './htmlInternals.ts';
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
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(
      (p): p is { type: 'text'; text: string } =>
        Boolean(p && typeof p === 'object' && p.type === 'text' && typeof p.text === 'string')
    )
    .map((p) => p.text)
    .join('\n')
    .trim();
}

function safeJsonForSummary(value: unknown): string {
  try {
    return JSON.stringify(value) ?? 'null';
  } catch {
    return '[Unserializable tool output]';
  }
}

const MAX_SERVER_AI_PROMPT_CHARS = 16_384;
const MAX_SERVER_AI_NOTE_CHARS = 2_048;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function normalizeAiIdentifier(raw: unknown, label: string, fallback?: string): string {
  if (raw === undefined && fallback !== undefined) return fallback;
  if (typeof raw !== 'string') {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  if (CONTROL_CHAR_RE.test(raw)) {
    throw new TypeError(`${label} must not contain control characters`);
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  return trimmed;
}

export function createServerAiPlatform(options: ServerAiPlatformOptions): ServerAiPlatform {
  if (!isPlainRecord(options)) {
    throw new TypeError('createServerAiPlatform requires an options object');
  }
  if (typeof options.release !== 'string' || !options.release.trim() || CONTROL_CHAR_RE.test(options.release)) {
    throw new TypeError('createServerAiPlatform requires a valid release string');
  }
  if (!options.auditLog || typeof options.auditLog.record !== 'function') {
    throw new TypeError('createServerAiPlatform requires an auditLog with a record() method');
  }
  if (typeof options.getProjects !== 'function') {
    throw new TypeError('createServerAiPlatform requires a getProjects() function');
  }
  if (typeof options.getHealthSummary !== 'function') {
    throw new TypeError('createServerAiPlatform requires a getHealthSummary() function');
  }
  const release = options.release.trim();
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
      const rawList = options.getProjects();
      const list = Array.isArray(rawList)
        ? rawList.filter((p): p is ServerAiProjectRecord => isPlainRecord(p) as boolean)
        : [];
      const q = query.trim().toLowerCase();
      const matched = q
        ? list.filter(
            (p) =>
              (typeof p.name === 'string' && p.name.toLowerCase().includes(q)) ||
              (typeof p.target === 'string' && p.target.toLowerCase().includes(q)) ||
              (typeof p.region === 'string' && p.region.toLowerCase().includes(q)) ||
              (typeof p.id === 'string' && p.id.toLowerCase().includes(q))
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
      const status =
        isPlainRecord(summary) && typeof summary.status === 'string' ? summary.status : 'unknown';
      ctx.setState('lastClusterHealthStatus', status);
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
        const messages = Array.isArray(req?.messages) ? req.messages : [];
        const last = messages.length > 0 ? messages[messages.length - 1] : undefined;
        const lastParts = Array.isArray(last?.parts) ? last.parts : [];
        const toolResultPart = lastParts.find(
          (p) => Boolean(p && typeof p === 'object' && p.type === 'toolResult')
        );
        if (toolResultPart && toolResultPart.type === 'toolResult') {
          const serializedOutput = safeJsonForSummary(toolResultPart.output);
          const summary =
            toolResultPart.name === 'approve_edge_rollout'
              ? `Production rollout approved and completed: ${serializedOutput}`
              : toolResultPart.name === 'check_cluster_health'
              ? `Live cluster status verified: ${serializedOutput}`
              : toolResultPart.name === 'lookup_project'
              ? `Server project inventory lookup complete: ${serializedOutput}`
              : `Tool ${toolResultPart.name} returned: ${serializedOutput}`;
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
    version: release,
    tools: [lookupProjectTool, clusterHealthTool, rolloutApprovalTool],
  });

  const a2aServer = createA2aServer({
    name: 'valdevra-server-coordinator',
    description: 'Valdevra.js Pro A2A Coordinator supporting live cluster inspection, MCP tools, and guarded rollouts.',
    version: release,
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

  if (options.capabilities && typeof options.capabilities.register === 'function') {
    options.capabilities.register(
      defineCapability({
        id: 'ai:health-probe',
        namespace: 'ai',
        version: release,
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
          const rawTools = (listRes?.result as { tools?: unknown } | undefined)?.tools;
          const toolsList = Array.isArray(rawTools) ? rawTools.length : 0;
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
      const rawMcpTools = (mcpList?.result as { tools?: unknown } | undefined)?.tools;
      const mcpTools = Array.isArray(rawMcpTools)
        ? (rawMcpTools as Array<{ name: string; description?: string }>)
        : [];
      const memList = await memory.listEntries({ appName: 'valdevra-pro-server' });
      return {
        release,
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
      if (!isPlainRecord(input)) {
        throw new TypeError('AI prompt input must be an object');
      }
      if (typeof input.message !== 'string' || !input.message.trim()) {
        throw new TypeError('AI prompt message must be a non-empty string');
      }
      if (input.message.length > MAX_SERVER_AI_PROMPT_CHARS) {
        throw new RangeError(`AI prompt message exceeds maximum length of ${MAX_SERVER_AI_PROMPT_CHARS} characters`);
      }
      const userId = normalizeAiIdentifier(input.userId, 'AI userId', 'studio-developer');
      const sessionId =
        input.sessionId !== undefined
          ? normalizeAiIdentifier(input.sessionId, 'AI sessionId')
          : undefined;
      await ensureSeeded();
      const res = await runner.run({
        userId,
        sessionId,
        message: input.message.trim(),
      });
      options.auditLog.record({
        category: 'capability',
        action: 'ai:agent-turn',
        outcome: 'allowed',
        actorId: userId,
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
      if (!isPlainRecord(input)) {
        throw new TypeError('HITL approval input must be an object');
      }
      const sessionId = normalizeAiIdentifier(input.sessionId, 'HITL approval requires a non-empty sessionId');
      const ticketId = normalizeAiIdentifier(input.ticketId, 'HITL approval requires a non-empty ticketId');
      const userId = normalizeAiIdentifier(input.userId, 'HITL userId', 'studio-developer');
      const reviewerId = normalizeAiIdentifier(input.reviewerId, 'HITL reviewerId', 'studio-reviewer');
      if (input.note !== undefined) {
        if (typeof input.note !== 'string') {
          throw new TypeError('HITL approval note must be a string');
        }
        if (input.note.length > MAX_SERVER_AI_NOTE_CHARS) {
          throw new RangeError(`HITL approval note exceeds maximum length of ${MAX_SERVER_AI_NOTE_CHARS} characters`);
        }
      }
      const approved = input.approved === true;
      await ensureSeeded();
      const res = await runner.resume({
        userId,
        sessionId,
        ticketId,
        reviewerId,
        approved,
        note: input.note,
      });
      options.auditLog.record({
        category: 'capability',
        action: approved ? 'ai:hitl-approved' : 'ai:hitl-rejected',
        outcome: approved ? 'allowed' : 'denied',
        actorId: reviewerId,
        resource: ticketId,
      });
      return res;
    },
  };
}
