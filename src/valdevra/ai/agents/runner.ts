import type { AuditLog } from '../../governance.ts';
import { sanitizeSafeTimeoutMs } from '../../runtimeInternals.ts';
import {
  sortPluginsByPriority,
  type AiAgent,
  type AiAgentPlugin,
  type AiAgentRunConfig,
  type AiGuardrail,
} from '../agents.ts';
import {
  createInvocationContext,
  type AiArtifactAccessor,
  type AiCapabilityRegistryRef,
  type AiInvocationContext,
  type AiMemoryAccessor,
  type AiSecretManagerRef,
} from '../context.ts';
import {
  createAiEvent,
  extractEventText,
  type AiEvent,
} from '../events.ts';
import {
  createApprovalManager,
  type AiApprovalManager,
  type AiApprovalTicket,
} from '../hitl.ts';
import type { AiModelRegistry } from '../models.ts';
import {
  ValdevraAiError,
  createTextMessage,
  type AiMessage,
  type AiUsage,
} from '../types.ts';
import type { PendingResumeToolCall } from './llmAgent.ts';
import { createMemorySessionService, type AiSessionService } from './session.ts';

export interface AiRunnerCheckpoint {
  readonly ticketId: string;
  readonly appName: string;
  readonly userId: string;
  readonly sessionId: string;
  readonly invocationId: string;
  readonly agentName: string;
  readonly pendingCall: PendingResumeToolCall;
  readonly createdAt: string;
}

export interface AiRunnerCheckpointStore {
  get(ticketId: string): Promise<AiRunnerCheckpoint | null> | AiRunnerCheckpoint | null;
  save(checkpoint: AiRunnerCheckpoint): Promise<void> | void;
  delete(ticketId: string): Promise<boolean> | boolean;
}



function sanitizeFiniteInt(value: number | undefined, fallback: number, min: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.floor(value));
}

export function createMemoryRunnerCheckpointStore(
  options: { maxCheckpoints?: number } = {}
): AiRunnerCheckpointStore {
  const maxCheckpoints = sanitizeFiniteInt(options.maxCheckpoints, 500, 1);
  const map = new Map<string, AiRunnerCheckpoint>();
  return {
    get(ticketId) {
      const hit = map.get(ticketId);
      if (!hit) return null;
      map.delete(ticketId);
      map.set(ticketId, hit);
      return structuredClone(hit);
    },
    save(checkpoint) {
      if (map.has(checkpoint.ticketId)) {
        map.delete(checkpoint.ticketId);
      } else if (map.size >= maxCheckpoints) {
        const oldestKey = map.keys().next().value;
        if (oldestKey !== undefined) {
          map.delete(oldestKey);
        }
      }
      map.set(checkpoint.ticketId, structuredClone(checkpoint));
    },
    delete(ticketId) {
      return map.delete(ticketId);
    },
  };
}

export interface AiRunnerConfig {
  appName?: string;
  agent: AiAgent;
  models?: AiModelRegistry;
  sessionService?: AiSessionService;
  approvalManager?: AiApprovalManager;
  checkpointStore?: AiRunnerCheckpointStore;
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  capabilities?: AiCapabilityRegistryRef;
  auditLog?: AuditLog;
  secrets?: AiSecretManagerRef;
  artifacts?: AiArtifactAccessor;
  memory?: AiMemoryAccessor;
  maxSteps?: number;
  maxTotalTokens?: number;
}

export interface AiRunnerRunInput {
  userId: string;
  sessionId?: string;
  message: AiMessage | string;
  agentName?: string;
  initialState?: Record<string, unknown>;
  actorId?: string;
  grantedPermissions?: Iterable<string>;
  runConfig?: AiAgentRunConfig;
}

export interface AiRunnerResumeInput {
  userId: string;
  sessionId: string;
  ticketId: string;
  reviewerId: string;
  approved: boolean;
  note?: string;
  actorId?: string;
  grantedPermissions?: Iterable<string>;
  runConfig?: AiAgentRunConfig;
}

export interface AiRunnerResult {
  readonly appName: string;
  readonly userId: string;
  readonly sessionId: string;
  readonly invocationId: string;
  readonly events: AiEvent[];
  readonly finalText: string;
  readonly finalEvent?: AiEvent;
  readonly pendingApprovals: AiApprovalTicket[];
  readonly usage: AiUsage;
  readonly state: Record<string, unknown>;
}

export interface AiRunner {
  readonly appName: string;
  readonly agent: AiAgent;
  readonly sessionService: AiSessionService;
  readonly approvalManager: AiApprovalManager;
  readonly checkpointStore: AiRunnerCheckpointStore;
  runAsync(input: AiRunnerRunInput): AsyncIterable<AiEvent>;
  run(input: AiRunnerRunInput): Promise<AiRunnerResult>;
  resumeAsync(input: AiRunnerResumeInput): AsyncIterable<AiEvent>;
  resume(input: AiRunnerResumeInput): Promise<AiRunnerResult>;
}

function combineSignals(
  external?: AbortSignal,
  timeoutMs?: number
): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onExternalAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) {
      controller.abort(external.reason);
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  if (!controller.signal.aborted && typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    const safeDelayMs = sanitizeSafeTimeoutMs(timeoutMs, 1, 1);
    timer = setTimeout(() => {
      controller.abort(new ValdevraAiError('TIMEOUT', `Runner timed out after ${safeDelayMs}ms`));
    }, safeDelayMs);
  }

  return {
    signal: controller.signal,
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export function createRunner(config: AiRunnerConfig): AiRunner {
  const appName = config.appName ?? 'valdevra-ai';
  const sessionService = config.sessionService ?? createMemorySessionService();
  const approvalManager =
    config.approvalManager ?? createApprovalManager({ auditLog: config.auditLog });
  const checkpointStore = config.checkpointStore ?? createMemoryRunnerCheckpointStore();
  const runnerPlugins = sortPluginsByPriority(config.plugins ?? []);

  async function applyRunnerOnEvent(ctx: AiInvocationContext, ev: AiEvent): Promise<AiEvent> {
    let current = ev;
    for (const plugin of runnerPlugins) {
      if (plugin.onEvent) {
        const next = await plugin.onEvent(ctx, current);
        if (next) current = next;
      }
    }
    return current;
  }

  async function *executeFlow(params: {
    userId: string;
    sessionId?: string;
    message?: AiMessage;
    agentName?: string;
    initialState?: Record<string, unknown>;
    actorId?: string;
    grantedPermissions?: Iterable<string>;
    runConfig?: AiAgentRunConfig;
    pendingResumeCall?: PendingResumeToolCall;
  }): AsyncIterable<AiEvent> {
    let session = params.sessionId
      ? await sessionService.getSession({
          appName,
          userId: params.userId,
          sessionId: params.sessionId,
        })
      : null;

    if (!session) {
      session = await sessionService.createSession({
        appName,
        userId: params.userId,
        sessionId: params.sessionId,
        initialState: params.initialState,
      });
    }

    const targetAgent = params.agentName
      ? config.agent.findAgent(params.agentName)
      : config.agent;
    if (!targetAgent) {
      throw new ValdevraAiError(
        'AGENT_NOT_FOUND',
        `Agent "${params.agentName}" not found under root agent "${config.agent.name}"`
      );
    }

    const { signal, dispose } = combineSignals(params.runConfig?.signal, params.runConfig?.timeoutMs);

    const inv = createInvocationContext({
      appName,
      agentName: targetAgent.name,
      userId: params.userId,
      sessionId: session.id,
      actorId: params.actorId ?? params.userId,
      grantedPermissions: params.grantedPermissions,
      signal,
      stateManager: sessionService.stateManager,
      maxSteps: params.runConfig?.maxSteps ?? config.maxSteps,
      maxTotalTokens: params.runConfig?.maxTotalTokens ?? config.maxTotalTokens,
      models: config.models,
      capabilities: config.capabilities,
      auditLog: config.auditLog,
      secrets: config.secrets,
      artifacts: config.artifacts,
      memory: config.memory,
      metadata: {
        historyEvents: session.events,
        approvalManager,
        ...(params.pendingResumeCall ? { pendingResumeToolCall: params.pendingResumeCall } : {}),
      },
    });

    const recordedEvents: AiEvent[] = [];

    try {
      const startedEvent = await applyRunnerOnEvent(
        inv,
        createAiEvent({
          invocationId: inv.invocationId,
          sessionId: session.id,
          author: targetAgent.name,
          kind: 'run_started',
        })
      );
      recordedEvents.push(startedEvent);
      yield startedEvent;

      if (params.message) {
        const userEvent = await applyRunnerOnEvent(
          inv,
          createAiEvent({
            invocationId: inv.invocationId,
            sessionId: session.id,
            author: params.userId,
            kind: 'user_message',
            content: params.message,
          })
        );
        await sessionService.appendEvent({
          appName,
          userId: params.userId,
          sessionId: session.id,
          event: userEvent,
        });
        recordedEvents.push(userEvent);
        yield userEvent;
      }

      const startInput = params.message ?? createTextMessage('user', 'Resume approved action.');
      for (const plugin of runnerPlugins) {
        if (plugin.onRunStart) {
          await plugin.onRunStart(inv, startInput);
        }
      }

      let pausedTicket: AiApprovalTicket | undefined;

      for await (const rawEv of targetAgent.runAsync(inv, params.message)) {
        const processed = await applyRunnerOnEvent(inv, rawEv);
        if (!processed.partial) {
          await sessionService.appendEvent({
            appName,
            userId: params.userId,
            sessionId: session.id,
            event: processed,
          });
        }
        if (processed.kind === 'approval_required' && processed.actions.approvalRequest) {
          const req = processed.actions.approvalRequest;
          const ticket = processed.metadata?.ticket as AiApprovalTicket | undefined;
          pausedTicket = ticket;
          await checkpointStore.save({
            ticketId: req.requestId,
            appName,
            userId: params.userId,
            sessionId: session.id,
            invocationId: inv.invocationId,
            agentName: processed.author || targetAgent.name,
            pendingCall: {
              callId: req.callId,
              toolName: req.toolName,
              args: structuredClone(req.args),
              ticketId: req.requestId,
            },
            createdAt: new Date().toISOString(),
          });
        }
        recordedEvents.push(processed);
        yield processed;
      }

      const completedEvent = await applyRunnerOnEvent(
        inv,
        createAiEvent({
          invocationId: inv.invocationId,
          sessionId: session.id,
          author: targetAgent.name,
          kind: 'run_completed',
          turnComplete: true,
          usage: inv.budget.usage,
          ...(pausedTicket
            ? {
                actions: {
                  approvalRequest: {
                    requestId: pausedTicket.ticketId,
                    toolName: pausedTicket.toolName,
                    callId: pausedTicket.callId,
                    args: pausedTicket.args,
                    reason: pausedTicket.reason,
                  },
                },
                metadata: { ticket: pausedTicket },
              }
            : {}),
        })
      );
      recordedEvents.push(completedEvent);

      for (const plugin of runnerPlugins) {
        if (plugin.onRunEnd) {
          await plugin.onRunEnd(inv, recordedEvents);
        }
      }

      yield completedEvent;
    } catch (err) {
      for (const plugin of runnerPlugins) {
        if (plugin.onError) {
          await plugin.onError(inv, err);
        }
      }
      throw err;
    } finally {
      dispose();
    }
  }

  async function collectResult(
    userId: string,
    stream: AsyncIterable<AiEvent>
  ): Promise<AiRunnerResult> {
    const events: AiEvent[] = [];
    let sessionId = '';
    let invocationId = '';
    let finalText = '';
    let finalEvent: AiEvent | undefined;
    let usage: AiUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

    for await (const ev of stream) {
      events.push(ev);
      if (ev.sessionId) sessionId = ev.sessionId;
      if (ev.invocationId) invocationId = ev.invocationId;
      if (ev.kind === 'model_response') {
        const txt = extractEventText(ev);
        if (txt) finalText = txt;
        finalEvent = ev;
      } else if (ev.kind === 'approval_required') {
        finalEvent = ev;
      } else if (ev.kind === 'run_completed' && ev.usage) {
        usage = ev.usage;
      }
    }

    const latestSession = sessionId
      ? await sessionService.getSession({ appName, userId, sessionId })
      : null;

    return {
      appName,
      userId,
      sessionId,
      invocationId,
      events,
      finalText,
      finalEvent,
      pendingApprovals: approvalManager.listPending(invocationId),
      usage,
      state: latestSession?.state ?? {},
    };
  }

  return {
    appName,
    agent: config.agent,
    sessionService,
    approvalManager,
    checkpointStore,

    runAsync(input) {
      const msg =
        typeof input.message === 'string'
          ? createTextMessage('user', input.message, { author: input.userId })
          : input.message;
      return executeFlow({
        userId: input.userId,
        sessionId: input.sessionId,
        message: msg,
        agentName: input.agentName,
        initialState: input.initialState,
        actorId: input.actorId,
        grantedPermissions: input.grantedPermissions,
        runConfig: input.runConfig,
      });
    },

    async run(input) {
      return collectResult(input.userId, this.runAsync(input));
    },

    async *resumeAsync(input) {
      const checkpoint = await checkpointStore.get(input.ticketId);
      if (!checkpoint) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `No runner checkpoint found for approval ticket "${input.ticketId}"`
        );
      }
      if (
        checkpoint.appName !== appName ||
        checkpoint.sessionId !== input.sessionId ||
        checkpoint.userId !== input.userId
      ) {
        throw new ValdevraAiError(
          'TOOL_PERMISSION_DENIED',
          `Checkpoint for ticket "${input.ticketId}" does not match app/user/session`
        );
      }
      if (!config.agent.findAgent(checkpoint.agentName)) {
        throw new ValdevraAiError(
          'AGENT_NOT_FOUND',
          `Agent "${checkpoint.agentName}" not found under root agent "${config.agent.name}"`
        );
      }

      if (input.approved) {
        approvalManager.approve(input.ticketId, input.reviewerId, input.note);
      } else {
        approvalManager.reject(input.ticketId, input.reviewerId, input.note);
      }

      const pendingResumeCall: PendingResumeToolCall = input.approved
        ? {
            ...checkpoint.pendingCall,
            ticketId: input.ticketId,
          }
        : {
            ...checkpoint.pendingCall,
            rejectedReason: input.note ?? 'Rejected by reviewer',
          };

      await checkpointStore.delete(input.ticketId);

      yield* executeFlow({
        userId: input.userId,
        sessionId: input.sessionId,
        agentName: checkpoint.agentName,
        actorId: input.actorId ?? input.userId,
        grantedPermissions: input.grantedPermissions,
        runConfig: input.runConfig,
        pendingResumeCall,
      });
    },

    async resume(input) {
      return collectResult(input.userId, this.resumeAsync(input));
    },
  };
}
