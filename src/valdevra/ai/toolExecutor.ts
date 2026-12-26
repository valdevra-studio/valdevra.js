import { UNSAFE_KEYS as UNSAFE_DELTA_KEYS } from '../htmlInternals.ts';
import { sanitizeSafeTimeoutMs } from '../runtimeInternals.ts';
import { v } from '../validator.ts';
import type { AiAgent, AiAgentPlugin, AiGuardrail } from './agents.ts';
import { sortPluginsByPriority } from './agents.ts';
import {
  createInvocationContext,
  type AiInvocationContext,
} from './context.ts';
import { extractEventText, type AiEvent } from './events.ts';
import type { AiApprovalManager, AiApprovalTicket } from './hitl.ts';
import {
  createToolRegistry,
  type AiTool,
  type AiToolContext,
  type AiToolRegistry,
  type AiToolSchemaInput,
  type AiToolset,
} from './tools.ts';
import { createTextMessage, ValdevraAiError, type AiMessage } from './types.ts';



export interface CreateAgentToolOptions<TInput = { request: string; state?: Record<string, unknown> }> {
  agent: AiAgent;
  name?: string;
  description?: string;
  parameters?: AiToolSchemaInput<TInput>;
  formatInput?: (input: TInput) => AiMessage;
  skipSummarization?: boolean;
  requiredPermissions?: string[];
  timeoutMs?: number;
}

export interface AgentToolResult {
  agent: string;
  text: string;
  stateDelta: Record<string, unknown>;
  eventCount: number;
  skipSummarization?: boolean;
}

/**
 * Wraps an AiAgent as an executable AiTool so parent agents can delegate subtasks.
 */
export function createAgentTool<
  TInput extends Record<string, unknown> = { request: string; state?: Record<string, unknown> }
>(options: CreateAgentToolOptions<TInput>): AiTool<TInput, AgentToolResult> {
  const agent = options.agent;
  const toolName = options.name ?? agent.name;
  const description =
    options.description ??
    (agent.description || `Delegate task to sub-agent "${agent.name}"`);

  const defaultSchema = v.object({
    request: v.string().min(1),
    state: v.record(v.unknown()).optional(),
  }) as unknown as AiToolSchemaInput<TInput>;

  return {
    name: toolName,
    description,
    requiredPermissions: [...(options.requiredPermissions ?? [])],
    timeoutMs: options.timeoutMs,
    skipSummarization: options.skipSummarization,

    toDeclaration() {
      const schemaObj = (options.parameters ?? defaultSchema) as {
        toJsonSchema?: () => ReturnType<AiTool<any, any>['toDeclaration']>['parametersJsonSchema'];
      };
      return {
        name: toolName,
        description,
        parametersJsonSchema:
          typeof schemaObj.toJsonSchema === 'function'
            ? schemaObj.toJsonSchema()
            : {
                type: 'object',
                properties: {
                  request: { type: 'string' },
                  state: { type: 'object', additionalProperties: true },
                },
                required: ['request'],
              },
      };
    },

    async validateInput(raw) {
      const validator = options.parameters ?? defaultSchema;
      if ('safeParse' in validator && typeof validator.safeParse === 'function') {
        const res = validator.safeParse(raw);
        if (!res.success) {
          throw new ValdevraAiError(
            'TOOL_VALIDATION_ERROR',
            `Invalid arguments for agent tool "${toolName}"`
          );
        }
        return res.data;
      }
      return (raw ?? {}) as TInput;
    },

    async validateOutput(raw) {
      return raw as AgentToolResult;
    },

    async run(input, ctx) {
      for (const perm of options.requiredPermissions ?? []) {
        ctx.assertPermission(perm);
      }

      const parentInv = ctx.invocation;
      const childInv: AiInvocationContext = parentInv
        ? parentInv.spawnChild(agent.name)
        : createInvocationContext({
            agentName: agent.name,
            actorId: ctx.actorId,
            grantedPermissions: ctx.grantedPermissions,
            signal: ctx.signal,
          });

      const maybeState = (input as { state?: Record<string, unknown> }).state;
      if (maybeState && typeof maybeState === 'object') {
        for (const [k, val] of Object.entries(maybeState)) {
          childInv.state.set(k, val);
        }
      }

      const reqValue = (input as Record<string, unknown>).request;
      const message = options.formatInput
        ? options.formatInput(input)
        : createTextMessage(
            'user',
            typeof reqValue === 'string' ? reqValue : JSON.stringify(input)
          );

      const events: AiEvent[] = [];
      let lastText = '';
      const mergedDelta: Record<string, unknown> = {};
      const setSafeDelta = (key: string, value: unknown) => {
        if (UNSAFE_DELTA_KEYS.has(key)) return;
        Object.defineProperty(mergedDelta, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        ctx.setState(key, value);
      };

      for await (const ev of agent.runAsync(childInv, message)) {
        events.push(ev);
        if (ev.actions.stateDelta) {
          for (const [k, val] of Object.entries(ev.actions.stateDelta)) {
            setSafeDelta(k, val);
          }
        }
        const txt = extractEventText(ev);
        if (txt && ev.kind !== 'model_delta') {
          lastText = txt;
        }
      }

      for (const [k, val] of Object.entries(childInv.state.getDelta())) {
        setSafeDelta(k, val);
      }

      return {
        agent: agent.name,
        text: lastText,
        stateDelta: mergedDelta,
        eventCount: events.length,
        ...(options.skipSummarization ? { skipSummarization: true } : {}),
      };
    },
  };
}

export const agentTool = createAgentTool;

export interface CreateToolExecutorOptions {
  registry?: AiToolRegistry;
  tools?: Array<AiTool<any, any> | AiToolset>;
  approvalManager?: AiApprovalManager;
  plugins?: readonly AiAgentPlugin[];
  guardrails?: readonly AiGuardrail[];
  allowedTools?: Iterable<string>;
  deniedTools?: Iterable<string>;
  maxConcurrentTotal?: number;
}

export interface ExecuteToolCallInput {
  name: string;
  args: unknown;
  callId?: string;
  invocation: AiInvocationContext;
  approvalTicketId?: string;
  onProgress?: (percent: number, message?: string) => void;
}

export interface ExecuteToolCallResult {
  callId: string;
  toolName: string;
  output: unknown;
  durationMs: number;
  shortCircuited: boolean;
  progressEvents: Array<{ percent: number; message?: string }>;
}

function createAbortRace<T>(
  work: Promise<T>,
  signal: AbortSignal,
  timeoutMs: number | undefined,
  toolName: string
): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(
      new ValdevraAiError('CANCELLED', `Tool "${toolName}" cancelled before execution`)
    );
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  signal.addEventListener('abort', onParentAbort, { once: true });

  const safeTimeoutMs =
    timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? sanitizeSafeTimeoutMs(timeoutMs, 1, 1)
      : undefined;

  return new Promise<T>((resolve, reject) => {
    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
      controller.signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      reject(
        new ValdevraAiError(
          timedOut ? 'TIMEOUT' : 'CANCELLED',
          timedOut
            ? `Tool "${toolName}" timed out after ${safeTimeoutMs ?? timeoutMs}ms`
            : `Tool "${toolName}" execution cancelled`,
          { retryable: timedOut }
        )
      );
    };

    controller.signal.addEventListener('abort', onAbort, { once: true });
    if (safeTimeoutMs !== undefined) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, safeTimeoutMs);
    }

    work.then(
      (res) => {
        cleanup();
        resolve(res);
      },
      (err) => {
        cleanup();
        reject(err);
      }
    );
  });
}

export function createToolExecutor(options: CreateToolExecutorOptions = {}) {
  const registry = options.registry ?? createToolRegistry();
  for (const item of options.tools ?? []) {
    if ('getTools' in item) {
      registry.registerToolset(item);
    } else {
      registry.register(item);
    }
  }

  const allowedSet = options.allowedTools ? new Set(options.allowedTools) : null;
  const deniedSet = new Set(options.deniedTools ?? []);
  const maxConcurrentTotal =
    typeof options.maxConcurrentTotal === 'number' && Number.isFinite(options.maxConcurrentTotal)
      ? Math.max(1, Math.floor(options.maxConcurrentTotal))
      : 32;
  const perToolActive = new Map<string, number>();
  let totalActive = 0;

  async function resolveTools(ctx?: Partial<AiToolContext>): Promise<AiTool<any, any>[]> {
    const resolved = await registry.resolveAll(ctx);
    return resolved.filter((t) => {
      if (deniedSet.has(t.name)) return false;
      if (allowedSet && !allowedSet.has(t.name)) return false;
      return true;
    });
  }

  let callSeq = 0;

  async function execute(input: ExecuteToolCallInput): Promise<ExecuteToolCallResult> {
    const callId = input.callId ?? `call_${Date.now().toString(36)}_${(++callSeq).toString(36)}`;
    const inv = input.invocation;

    if (deniedSet.has(input.name) || (allowedSet && !allowedSet.has(input.name))) {
      inv.auditLog?.record({
        category: 'permission',
        action: 'ai:tool_execute',
        outcome: 'denied',
        actorId: inv.actorId,
        resource: input.name,
        detail: 'Tool blocked by policy allowlist/denylist',
      });
      throw new ValdevraAiError(
        'TOOL_PERMISSION_DENIED',
        `Tool "${input.name}" is not permitted in this executor policy`
      );
    }

    const available = await resolveTools({
      invocationId: inv.invocationId,
      agentName: inv.agentName,
      actorId: inv.actorId,
      grantedPermissions: inv.grantedPermissions,
      invocation: inv,
    });
    const tool = available.find((t) => t.name === input.name) ?? registry.get(input.name);
    if (!tool) {
      throw new ValdevraAiError('TOOL_NOT_FOUND', `Tool "${input.name}" is not registered`);
    }

    const progressEvents: Array<{ percent: number; message?: string }> = [];
    const toolCtx: AiToolContext = {
      invocationId: inv.invocationId,
      callId,
      agentName: inv.agentName,
      signal: inv.signal,
      actorId: inv.actorId,
      grantedPermissions: inv.grantedPermissions,
      invocation: inv,
      assertPermission: (p) => inv.assertPermission(p),
      getState: <T = unknown>(k: string) => inv.state.get<T>(k),
      setState: (k, val) => inv.state.set(k, val),
      reportProgress(percent, message) {
        const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
        progressEvents.push({ percent: clamped, ...(message ? { message } : {}) });
        input.onProgress?.(clamped, message);
      },
      requestApproval(reason) {
        const ticket = options.approvalManager?.request({
          toolName: tool.name,
          callId,
          invocationId: inv.invocationId,
          args: (
            typeof input.args === 'object' && input.args !== null && !Array.isArray(input.args)
              ? input.args
              : {}
          ) as Record<string, unknown>,
          actorId: inv.actorId,
          reason,
        });
        throw new ValdevraAiError(
          'APPROVAL_REQUIRED',
          reason ?? `Human approval required for tool "${tool.name}"`,
          { cause: ticket }
        );
      },
    };

    for (const perm of tool.requiredPermissions) {
      toolCtx.assertPermission(perm);
    }

    let validatedArgs = (await tool.validateInput(input.args)) as Record<string, unknown>;

    // Guardrail inspection (can block or sanitize arguments)
    for (const guard of options.guardrails ?? []) {
      if (guard.evaluateToolCall) {
        const verdict = await guard.evaluateToolCall(tool, validatedArgs, toolCtx);
        if (!verdict.allowed) {
          inv.auditLog?.record({
            category: 'permission',
            action: 'ai:tool_guardrail',
            outcome: 'denied',
            actorId: inv.actorId,
            resource: tool.name,
            detail: verdict.reason ?? `Blocked by guardrail "${guard.id}"`,
          });
          throw new ValdevraAiError(
            'GUARDRAIL_BLOCKED',
            verdict.reason ?? `Tool call "${tool.name}" blocked by guardrail "${guard.id}"`
          );
        }
        if (verdict.modifiedArgs) {
          validatedArgs = await tool.validateInput(verdict.modifiedArgs) as Record<string, unknown>;
        }
      }
    }

    // Plugin beforeTool hooks
    const sortedPlugins = sortPluginsByPriority(options.plugins ?? []);
    for (const plugin of sortedPlugins) {
      if (plugin.beforeTool) {
        const hookRes = await plugin.beforeTool(tool, validatedArgs, toolCtx);
        if (hookRes?.args) {
          validatedArgs = (await tool.validateInput(hookRes.args)) as Record<string, unknown>;
        }
        if (hookRes && 'shortCircuitResult' in hookRes && hookRes.shortCircuitResult !== undefined) {
          const validatedShort = await tool.validateOutput(hookRes.shortCircuitResult);
          return {
            callId,
            toolName: tool.name,
            output: validatedShort,
            durationMs: 0,
            shortCircuited: true,
            progressEvents,
          };
        }
      }
    }

    // Human-in-the-loop approval enforcement
    const needsApproval =
      typeof tool.requiresApproval === 'function'
        ? await tool.requiresApproval(validatedArgs, toolCtx)
        : Boolean(tool.requiresApproval);

    if (needsApproval) {
      if (!options.approvalManager) {
        throw new ValdevraAiError(
          'APPROVAL_REQUIRED',
          `Tool "${tool.name}" requires approval, but no approvalManager is configured`
        );
      }
      if (!input.approvalTicketId) {
        const resolvedReason =
          typeof tool.approvalReason === 'function'
            ? tool.approvalReason(validatedArgs, toolCtx)
            : tool.approvalReason;
        const ticket: AiApprovalTicket = options.approvalManager.request({
          toolName: tool.name,
          callId,
          invocationId: inv.invocationId,
          args: validatedArgs,
          actorId: inv.actorId,
          ...(resolvedReason ? { reason: resolvedReason } : {}),
        });
        throw new ValdevraAiError(
          'APPROVAL_REQUIRED',
          `Approval required before running tool "${tool.name}" (ticket: ${ticket.ticketId})`,
          { cause: ticket }
        );
      }
      options.approvalManager.consumeApproved(input.approvalTicketId, tool.name);
    }

    // Concurrency quotas
    const activeForTool = perToolActive.get(tool.name) ?? 0;
    if (totalActive >= maxConcurrentTotal) {
      throw new ValdevraAiError(
        'BUDGET_EXCEEDED',
        `Global tool executor concurrency limit (${maxConcurrentTotal}) exceeded`
      );
    }
    const toolMaxConcurrent =
      typeof tool.maxConcurrent === 'number' && Number.isFinite(tool.maxConcurrent)
        ? Math.max(1, Math.floor(tool.maxConcurrent))
        : undefined;
    if (toolMaxConcurrent !== undefined && activeForTool >= toolMaxConcurrent) {
      throw new ValdevraAiError(
        'BUDGET_EXCEEDED',
        `Tool "${tool.name}" concurrency limit (${toolMaxConcurrent}) exceeded`
      );
    }

    totalActive += 1;
    perToolActive.set(tool.name, activeForTool + 1);
    const startPerf = performance.now();

    try {
      if (inv.signal.aborted) {
        throw new ValdevraAiError('CANCELLED', `Tool "${tool.name}" cancelled before execution`);
      }
      const rawOut = await createAbortRace(
        Promise.resolve(tool.run(validatedArgs, toolCtx)),
        inv.signal,
        tool.timeoutMs,
        tool.name
      );
      let finalOut = await tool.validateOutput(rawOut);

      for (const plugin of sortedPlugins) {
        if (plugin.afterTool) {
          const modified = await plugin.afterTool(tool, validatedArgs, finalOut, toolCtx);
          if (modified !== undefined) {
            finalOut = await tool.validateOutput(modified);
          }
        }
      }

      const durationMs = Number((performance.now() - startPerf).toFixed(3));
      inv.auditLog?.record({
        category: 'capability',
        action: 'ai:tool_execute',
        outcome: 'allowed',
        actorId: inv.actorId,
        resource: tool.name,
        metadata: { durationMs, callId, invocationId: inv.invocationId },
      });

      return {
        callId,
        toolName: tool.name,
        output: finalOut,
        durationMs,
        shortCircuited: false,
        progressEvents,
      };
    } catch (err) {
      const safeMsg = inv.redactText(err instanceof Error ? err.message : String(err));
      inv.auditLog?.record({
        category: 'capability',
        action: 'ai:tool_execute',
        outcome: 'error',
        actorId: inv.actorId,
        resource: tool.name,
        detail: safeMsg,
        metadata: { callId, invocationId: inv.invocationId },
      });
      if (err instanceof ValdevraAiError) {
        if (safeMsg !== err.message) {
          throw new ValdevraAiError(err.code, safeMsg, {
            cause: err.causeDetail,
            retryable: err.retryable,
          });
        }
        throw err;
      }
      throw new ValdevraAiError('TOOL_EXECUTION_ERROR', safeMsg, { cause: err });
    } finally {
      totalActive = Math.max(0, totalActive - 1);
      const curr = perToolActive.get(tool.name) ?? 1;
      const next = curr - 1;
      if (next <= 0) {
        perToolActive.delete(tool.name);
      } else {
        perToolActive.set(tool.name, next);
      }
      if (tool.cleanup) {
        try {
          await tool.cleanup(toolCtx);
        } catch {
          // Deterministic cleanup must never mask primary result or error
        }
      }
    }
  }

  return {
    registry,
    resolveTools,
    execute,
    close: () => registry.close(),
  };
}
