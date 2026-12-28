import type { AuditLog } from '../../governance.ts';
import { isPlainObject, sanitizeFiniteInt, sanitizeSafeTimeoutMs } from '../../runtimeInternals.ts';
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



export function createMemoryRunnerCheckpointStore(
  options: { maxCheckpoints?: number } = {}
): AiRunnerCheckpointStore {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createMemoryRunnerCheckpointStore options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as { maxCheckpoints?: number };
  const maxCheckpoints = sanitizeFiniteInt(safeOpts.maxCheckpoints, 500, 1);
  const map = new Map<string, AiRunnerCheckpoint>();
  return {
    get(ticketId) {
      if (typeof ticketId !== 'string' || !ticketId) return null;
      const hit = map.get(ticketId);
      if (!hit) return null;
      map.delete(ticketId);
      map.set(ticketId, hit);
      return structuredClone(hit);
    },
    save(checkpoint) {
      if (!isPlainObject(checkpoint) || typeof checkpoint.ticketId !== 'string' || !checkpoint.ticketId.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Checkpoint must be a plain object with a non-empty ticketId');
      }
      let cloned: AiRunnerCheckpoint;
      try {
        cloned = structuredClone(checkpoint as unknown as AiRunnerCheckpoint);
      } catch (err) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Checkpoint must be structured-cloneable: ${err instanceof Error ? err.message : String(err)}`,
          { cause: err }
        );
      }
      if (map.has(cloned.ticketId)) {
        map.delete(cloned.ticketId);
      } else if (map.size >= maxCheckpoints) {
        const oldestKey = map.keys().next().value;
        if (oldestKey !== undefined) {
          map.delete(oldestKey);
        }
      }
      map.set(cloned.ticketId, cloned);
    },
    delete(ticketId) {
      if (typeof ticketId !== 'string' || !ticketId) return false;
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
  if (!isPlainObject(config)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createRunner config must be a plain object');
  }
  const safeConfig = config as unknown as AiRunnerConfig;
  if (
    !safeConfig.agent ||
    typeof safeConfig.agent !== 'object' ||
    Array.isArray(safeConfig.agent) ||
    typeof safeConfig.agent.runAsync !== 'function' ||
    typeof safeConfig.agent.findAgent !== 'function'
  ) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createRunner requires a valid root agent');
  }
  const appName =
    typeof safeConfig.appName === 'string' && safeConfig.appName.trim()
      ? safeConfig.appName.trim()
      : 'valdevra-ai';
  const sessionService = safeConfig.sessionService ?? createMemorySessionService();
  const approvalManager =
    safeConfig.approvalManager ?? createApprovalManager({ auditLog: safeConfig.auditLog });
  const checkpointStore = safeConfig.checkpointStore ?? createMemoryRunnerCheckpointStore();
  const runnerPlugins = sortPluginsByPriority(Array.isArray(safeConfig.plugins) ? safeConfig.plugins : []);

  async function applyRunnerOnEvent(ctx: AiInvocationContext, ev: AiEvent): Promise<AiEvent> {
    let current = ev;
    for (const plugin of runnerPlugins) {
      if (typeof plugin?.onEvent === 'function') {
        const next = await plugin.onEvent(ctx, current);
        if (next && typeof next === 'object') current = next;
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
      ? safeConfig.agent.findAgent(params.agentName)
      : safeConfig.agent;
    if (!targetAgent) {
      throw new ValdevraAiError(
        'AGENT_NOT_FOUND',
        `Agent "${params.agentName}" not found under root agent "${safeConfig.agent.name}"`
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
      maxSteps: params.runConfig?.maxSteps ?? safeConfig.maxSteps,
      maxTotalTokens: params.runConfig?.maxTotalTokens ?? safeConfig.maxTotalTokens,
      models: safeConfig.models,
      capabilities: safeConfig.capabilities,
      auditLog: safeConfig.auditLog,
      secrets: safeConfig.secrets,
      artifacts: safeConfig.artifacts,
      memory: safeConfig.memory,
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
        if (!rawEv || typeof rawEv !== 'object') continue;
        const processed = await applyRunnerOnEvent(inv, rawEv);
        if (!processed.partial) {
          await sessionService.appendEvent({
            appName,
            userId: params.userId,
            sessionId: session.id,
            event: processed,
          });
        }
        if (processed.kind === 'approval_required' && processed.actions?.approvalRequest) {
          const req = processed.actions.approvalRequest;
          const ticket = processed.metadata?.ticket as AiApprovalTicket | undefined;
          pausedTicket = ticket;
          let clonedArgs: Record<string, unknown>;
          try {
            clonedArgs = isPlainObject(req.args)
              ? structuredClone(req.args)
              : {};
          } catch (err) {
            throw new ValdevraAiError(
              'INVALID_CONFIG',
              `Approval request args must be structured-cloneable: ${err instanceof Error ? err.message : String(err)}`,
              { cause: err }
            );
          }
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
              args: clonedArgs,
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
    agent: safeConfig.agent,
    sessionService,
    approvalManager,
    checkpointStore,

    runAsync(input) {
      if (!isPlainObject(input) || typeof input.userId !== 'string' || !input.userId.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'runner.runAsync requires a plain input with userId');
      }
      const safeInput = input as unknown as AiRunnerRunInput;
      const msg =
        typeof safeInput.message === 'string'
          ? createTextMessage('user', safeInput.message, { author: safeInput.userId })
          : safeInput.message;
      return executeFlow({
        userId: safeInput.userId,
        sessionId: safeInput.sessionId,
        message: msg,
        agentName: safeInput.agentName,
        initialState: safeInput.initialState,
        actorId: safeInput.actorId,
        grantedPermissions: safeInput.grantedPermissions,
        runConfig: safeInput.runConfig,
      });
    },

    async run(input) {
      return collectResult(input?.userId ?? '', this.runAsync(input));
    },

    async *resumeAsync(input) {
      if (
        !isPlainObject(input) ||
        typeof input.ticketId !== 'string' ||
        !input.ticketId.trim() ||
        typeof input.sessionId !== 'string' ||
        !input.sessionId.trim() ||
        typeof input.userId !== 'string' ||
        !input.userId.trim() ||
        typeof input.reviewerId !== 'string' ||
        !input.reviewerId.trim()
      ) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          'runner.resumeAsync requires plain input with ticketId, sessionId, userId, and reviewerId'
        );
      }
      if (typeof input.approved !== 'boolean') {
        throw new ValdevraAiError('INVALID_CONFIG', 'runner.resumeAsync approved flag must be a boolean');
      }
      const safeInput = input as unknown as AiRunnerResumeInput;
      const checkpoint = await checkpointStore.get(safeInput.ticketId);
      if (!checkpoint) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `No runner checkpoint found for approval ticket "${safeInput.ticketId}"`
        );
      }
      if (
        checkpoint.appName !== appName ||
        checkpoint.sessionId !== safeInput.sessionId ||
        checkpoint.userId !== safeInput.userId
      ) {
        throw new ValdevraAiError(
          'TOOL_PERMISSION_DENIED',
          `Checkpoint for ticket "${safeInput.ticketId}" does not match app/user/session`
        );
      }
      if (!safeConfig.agent.findAgent(checkpoint.agentName)) {
        throw new ValdevraAiError(
          'AGENT_NOT_FOUND',
          `Agent "${checkpoint.agentName}" not found under root agent "${safeConfig.agent.name}"`
        );
      }

      if (safeInput.approved) {
        approvalManager.approve(safeInput.ticketId, safeInput.reviewerId, safeInput.note);
      } else {
        approvalManager.reject(safeInput.ticketId, safeInput.reviewerId, safeInput.note);
      }

      const pendingResumeCall: PendingResumeToolCall = safeInput.approved
        ? {
            ...checkpoint.pendingCall,
            ticketId: safeInput.ticketId,
          }
        : {
            ...checkpoint.pendingCall,
            rejectedReason: safeInput.note ?? 'Rejected by reviewer',
          };

      await checkpointStore.delete(safeInput.ticketId);

      yield* executeFlow({
        userId: safeInput.userId,
        sessionId: safeInput.sessionId,
        agentName: checkpoint.agentName,
        actorId: safeInput.actorId ?? safeInput.userId,
        grantedPermissions: safeInput.grantedPermissions,
        runConfig: safeInput.runConfig,
        pendingResumeCall,
      });
    },

    async resume(input) {
      return collectResult(input?.userId ?? '', this.resumeAsync(input));
    },
  };
}
