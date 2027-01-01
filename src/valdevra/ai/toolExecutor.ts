import { UNSAFE_KEYS as UNSAFE_DELTA_KEYS } from '../htmlInternals.ts';
import { bindAbortSignal, isPlainObject, sanitizeSafeTimeoutMs, setOwn } from '../runtimeInternals.ts';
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
import { createTextMessage, formatAiErrorMessage, ValdevraAiError, type AiMessage } from './types.ts';

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '[Unserializable input]';
  }
}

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
  if (!isPlainObject(options) || !isPlainObject(options.agent) || typeof options.agent.runAsync !== 'function') {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createAgentTool requires options with a valid agent implementing runAsync()'
    );
  }
  const safeOpts = options as unknown as CreateAgentToolOptions<TInput>;
  const agent = safeOpts.agent;
  const toolName = safeOpts.name ?? agent.name;
  const description =
    safeOpts.description ??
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
      if (maybeState && typeof maybeState === 'object' && !Array.isArray(maybeState)) {
        for (const [k, val] of Object.entries(maybeState)) {
          if (UNSAFE_DELTA_KEYS.has(k)) continue;
          childInv.state.set(k, val);
        }
      }

      const reqValue = isPlainObject(input) ? input.request : undefined;
      const message = safeOpts.formatInput
        ? safeOpts.formatInput(input)
        : createTextMessage(
            'user',
            typeof reqValue === 'string' ? reqValue : safeJsonStringify(input)
          );

      const events: AiEvent[] = [];
      let lastText = '';
      const mergedDelta: Record<string, unknown> = {};
      const setSafeDelta = (key: string, value: unknown) => {
        if (UNSAFE_DELTA_KEYS.has(key)) return;
        setOwn(mergedDelta, key, value);
        ctx.setState(key, value);
      };

      for await (const ev of agent.runAsync(childInv, message)) {
        if (!isPlainObject(ev)) continue;
        const typedEv = ev as unknown as AiEvent;
        events.push(typedEv);
        if (isPlainObject(typedEv.actions) && isPlainObject(typedEv.actions.stateDelta)) {
          for (const [k, val] of Object.entries(typedEv.actions.stateDelta)) {
            setSafeDelta(k, val);
          }
        }
        const txt = extractEventText(typedEv);
        if (txt && typedEv.kind !== 'model_delta') {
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
  if (signal?.aborted) {
    return Promise.reject(
      new ValdevraAiError('CANCELLED', `Tool "${toolName}" cancelled before execution`)
    );
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  const safeTimeoutMs =
    timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? sanitizeSafeTimeoutMs(timeoutMs, 1, 1)
      : undefined;

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let unbindParent: (() => void) | undefined;
    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      unbindParent?.();
      unbindParent = undefined;
      controller.signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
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
    unbindParent = bindAbortSignal(signal, () => controller.abort());
    if (settled) return;
    if (safeTimeoutMs !== undefined) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, safeTimeoutMs);
    }

    work.then(
      (res) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

export function createToolExecutor(options: CreateToolExecutorOptions = {}) {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createToolExecutor options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as CreateToolExecutorOptions;
  const registry = safeOpts.registry ?? createToolRegistry();
  if (Array.isArray(safeOpts.tools)) {
    for (const item of safeOpts.tools) {
      if (!isPlainObject(item)) continue;
      if ('getTools' in item) {
        registry.registerToolset(item as unknown as AiToolset);
      } else {
        registry.register(item as unknown as AiTool<any, any>);
      }
    }
  }

  const allowedSet = safeOpts.allowedTools ? new Set(safeOpts.allowedTools) : null;
  const deniedSet = new Set(safeOpts.deniedTools ?? []);
  const maxConcurrentTotal =
    typeof safeOpts.maxConcurrentTotal === 'number' && Number.isFinite(safeOpts.maxConcurrentTotal)
      ? Math.max(1, Math.floor(safeOpts.maxConcurrentTotal))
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
    if (!isPlainObject(input)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'execute() requires an input plain object');
    }
    const safeInput = input as unknown as ExecuteToolCallInput;
    if (typeof safeInput.name !== 'string' || !safeInput.name.trim()) {
      throw new ValdevraAiError('INVALID_CONFIG', 'execute() requires a non-empty tool name');
    }
    if (!isPlainObject(safeInput.invocation)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'execute() requires a valid invocation context');
    }
    const callId =
      typeof safeInput.callId === 'string' && safeInput.callId.trim()
        ? safeInput.callId
        : `call_${Date.now().toString(36)}_${(++callSeq).toString(36)}`;
    const inv = safeInput.invocation;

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
        const ticket = safeOpts.approvalManager?.request({
          toolName: tool.name,
          callId,
          invocationId: inv.invocationId,
          args: (isPlainObject(safeInput.args) ? safeInput.args : {}) as Record<string, unknown>,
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

    // Guardrail inspection (can block or sanitize arguments; fail closed on invalid verdict)
    for (const guard of Array.isArray(safeOpts.guardrails) ? safeOpts.guardrails : []) {
      if (isPlainObject(guard) && typeof guard.evaluateToolCall === 'function') {
        const verdict = await guard.evaluateToolCall(tool, validatedArgs, toolCtx);
        if (!isPlainObject(verdict) || !verdict.allowed) {
          const reason =
            isPlainObject(verdict) && typeof verdict.reason === 'string' && verdict.reason
              ? verdict.reason
              : `Blocked by guardrail "${guard.id}"`;
          inv.auditLog?.record({
            category: 'permission',
            action: 'ai:tool_guardrail',
            outcome: 'denied',
            actorId: inv.actorId,
            resource: tool.name,
            detail: reason,
          });
          throw new ValdevraAiError(
            'GUARDRAIL_BLOCKED',
            reason
          );
        }
        if (verdict.modifiedArgs !== undefined) {
          validatedArgs = (await tool.validateInput(verdict.modifiedArgs)) as Record<string, unknown>;
        }
      }
    }

    // Plugin beforeTool hooks
    const sortedPlugins = sortPluginsByPriority(Array.isArray(safeOpts.plugins) ? safeOpts.plugins : []);
    for (const plugin of sortedPlugins) {
      if (isPlainObject(plugin) && typeof plugin.beforeTool === 'function') {
        const hookRes = await plugin.beforeTool(tool, validatedArgs, toolCtx);
        if (isPlainObject(hookRes) && hookRes.args !== undefined) {
          validatedArgs = (await tool.validateInput(hookRes.args)) as Record<string, unknown>;
        }
        if (isPlainObject(hookRes) && 'shortCircuitResult' in hookRes && hookRes.shortCircuitResult !== undefined) {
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
      const safeMsg = inv.redactText(formatAiErrorMessage(err));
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
