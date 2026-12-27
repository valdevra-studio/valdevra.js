import { adaptSchema } from '../../adapters.ts';
import { UNSAFE_KEYS as UNSAFE_AGENT_JSON_KEYS } from '../../htmlInternals.ts';
import { own, setOwn } from '../../runtimeInternals.ts';
import {
  BaseAgent,
  sortPluginsByPriority,
  type AiAgent,
  type AiAgentPlugin,
  type AiGuardrail,
  type AiPluginHooks,
} from '../agents.ts';
import {
  toCallbackContext,
  type AiCallbackContext,
  type AiInvocationContext,
  type AiStateAccessor,
} from '../context.ts';
import {
  createAiEvent,
  type AiEvent,
  type AiEventActions,
} from '../events.ts';
import type { AiApprovalManager, AiApprovalTicket } from '../hitl.ts';
import {
  estimateModelCostUsd,
  type AiModelAdapter,
  type AiModelRequest,
  type AiModelResponse,
} from '../models.ts';
import { createToolExecutor } from '../toolExecutor.ts';
import {
  defineTool,
  extractToolJsonSchema,
  type AiTool,
  type AiToolSchemaInput,
  type AiToolset,
} from '../tools.ts';
import {
  ValdevraAiError,
  createTextMessage,
  extractTextFromParts,
  type AiMessage,
  type AiPart,
} from '../types.ts';
import { v, type Schema } from '../../validator.ts';
import type { AiPlanner } from './planner.ts';
import { compactSessionMessages } from './session.ts';

export interface AiLlmAgentOptions {
  name: string;
  description?: string;
  model?: string | AiModelAdapter;
  instruction?: string | ((ctx: AiCallbackContext) => Promise<string> | string);
  globalInstruction?: string | ((ctx: AiCallbackContext) => Promise<string> | string);
  tools?: Array<AiTool<any, any> | AiToolset>;
  subAgents?: AiAgent[];
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  planner?: AiPlanner;
  inputSchema?: AiToolSchemaInput<any>;
  outputSchema?: AiToolSchemaInput<any>;
  outputKey?: string;
  includeContents?: 'default' | 'none';
  historyEvents?: readonly AiEvent[];
  maxHistoryMessages?: number;
  maxHistoryTokens?: number;
  streaming?: boolean;
  maxSteps?: number;
  temperature?: number;
  maxOutputTokens?: number;
  toolChoice?: AiModelRequest['toolChoice'];
  disallowTransferToPeers?: boolean;
  disallowTransferToParent?: boolean;
  approvalManager?: AiApprovalManager;
  allowedTools?: Iterable<string>;
  deniedTools?: Iterable<string>;
  beforeAgent?: AiPluginHooks['beforeAgent'];
  afterAgent?: AiPluginHooks['afterAgent'];
  beforeModel?: AiPluginHooks['beforeModel'];
  afterModel?: AiPluginHooks['afterModel'];
  beforeTool?: AiPluginHooks['beforeTool'];
  afterTool?: AiPluginHooks['afterTool'];
}

export interface PendingResumeToolCall {
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
  ticketId?: string;
  rejectedReason?: string;
}



function sanitizeAgentJson<T>(
  value: T,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): T {
  if (depth > 32) {
    throw new RangeError('Agent JSON exceeds maximum nesting depth');
  }
  if (value === null || typeof value !== 'object') return value;
  const obj = value as object;
  if (seen.has(obj)) {
    throw new RangeError('Circular reference detected in agent JSON');
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeAgentJson(item, depth + 1, seen)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_AGENT_JSON_KEYS.has(key)) continue;
      setOwn(clean, key, sanitizeAgentJson(entry, depth + 1, seen));
    }
    return clean as T;
  } finally {
    seen.delete(obj);
  }
}

function safeStringifyStateValue(val: unknown): string {
  const stack: object[] = [];
  try {
    return JSON.stringify(val, function (this: unknown, _k: string, v: unknown) {
      if (typeof v === 'bigint') return v.toString();
      if (v instanceof Error) return { name: v.name, message: v.message };
      if (v && typeof v === 'object') {
        while (stack.length > 0 && stack[stack.length - 1] !== this) {
          stack.pop();
        }
        if (stack.includes(v)) return '[Circular]';
        stack.push(v);
      }
      return v;
    });
  } catch {
    return String(val);
  }
}

function interpolateInstruction(template: string, state: AiStateAccessor): string {
  return template.replace(/\{([a-zA-Z0-9_.:-]+)(\??)\}/g, (full, key: string, opt: string) => {
    const val = state.get(key);
    if (val === undefined) {
      return opt === '?' ? '' : full;
    }
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') {
      return String(val);
    }
    return safeStringifyStateValue(val);
  });
}

function parseJsonPayload(rawText: string): unknown {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return sanitizeAgentJson(JSON.parse(cleaned));
}

function resolveModelAdapter(
  modelSpec: string | AiModelAdapter | undefined,
  ctx: AiInvocationContext,
  agentName: string
): AiModelAdapter {
  if (typeof modelSpec === 'object' && modelSpec !== null) {
    return modelSpec;
  }
  if (typeof modelSpec === 'string') {
    if (!ctx.models) {
      throw new ValdevraAiError(
        'MODEL_NOT_FOUND',
        `Agent "${agentName}" requested model "${modelSpec}", but no ModelRegistry is bound to InvocationContext`
      );
    }
    return ctx.models.resolve(modelSpec);
  }
  const fallback = ctx.models?.getDefault();
  if (!fallback) {
    throw new ValdevraAiError(
      'MODEL_NOT_FOUND',
      `Agent "${agentName}" has no configured model and no default model in ModelRegistry`
    );
  }
  return fallback;
}

export class LlmAgent extends BaseAgent {
  readonly model?: string | AiModelAdapter;
  readonly planner?: AiPlanner;
  readonly outputKey?: string;
  readonly options: AiLlmAgentOptions;

  constructor(options: AiLlmAgentOptions) {
    const localPlugin: AiAgentPlugin | undefined =
      options.beforeAgent ||
      options.afterAgent ||
      options.beforeModel ||
      options.afterModel ||
      options.beforeTool ||
      options.afterTool
        ? {
            id: `${options.name}:inline-callbacks`,
            priority: 1000,
            beforeAgent: options.beforeAgent,
            afterAgent: options.afterAgent,
            beforeModel: options.beforeModel,
            afterModel: options.afterModel,
            beforeTool: options.beforeTool,
            afterTool: options.afterTool,
          }
        : undefined;

    super({
      name: options.name,
      description: options.description,
      subAgents: options.subAgents,
      plugins: [...(localPlugin ? [localPlugin] : []), ...(options.plugins ?? [])],
      guardrails: options.guardrails,
    });
    this.options = options;
    this.model = options.model;
    this.planner = options.planner;
    this.outputKey = options.outputKey;
  }

  private collectTransferTargets(): AiAgent[] {
    const targets: AiAgent[] = [];
    const seen = new Set<string>();
    const add = (a: AiAgent) => {
      if (a.name !== this.name && !seen.has(a.name)) {
        seen.add(a.name);
        targets.push(a);
      }
    };

    for (const sub of this.subAgents) add(sub);
    if (!this.options.disallowTransferToParent && this.parentAgent) {
      add(this.parentAgent);
    }
    if (!this.options.disallowTransferToPeers && this.parentAgent) {
      for (const peer of this.parentAgent.subAgents) add(peer);
    }
    return targets;
  }

  private async buildSystemInstruction(cbCtx: AiCallbackContext): Promise<string | undefined> {
    const sections: string[] = [];

    if (this.options.globalInstruction) {
      const rawGlobal =
        typeof this.options.globalInstruction === 'function'
          ? await this.options.globalInstruction(cbCtx)
          : this.options.globalInstruction;
      if (rawGlobal.trim()) {
        sections.push(interpolateInstruction(rawGlobal, cbCtx.state));
      }
    }

    if (this.options.instruction) {
      const rawInst =
        typeof this.options.instruction === 'function'
          ? await this.options.instruction(cbCtx)
          : this.options.instruction;
      if (rawInst.trim()) {
        sections.push(interpolateInstruction(rawInst, cbCtx.state));
      }
    }

    if (this.planner?.buildPlanningInstruction) {
      const planInst = await this.planner.buildPlanningInstruction(cbCtx);
      if (planInst?.trim()) {
        sections.push(planInst.trim());
      }
    }

    const transferTargets = this.collectTransferTargets();
    if (transferTargets.length > 0) {
      const list = transferTargets
        .map((a) => `- "${a.name}": ${a.description || 'Specialized sub-agent'}`)
        .join('\n');
      sections.push(
        `You may delegate tasks by calling tool "transfer_to_agent" with one of:\n${list}`
      );
    }

    return sections.length > 0 ? sections.join('\n\n') : undefined;
  }

  protected async *runInternal(
    ctx: AiInvocationContext,
    input?: AiMessage
  ): AsyncIterable<AiEvent> {
    const cbCtx = toCallbackContext(ctx);
    const adapter = resolveModelAdapter(this.options.model, ctx, this.name);
    const orderedPlugins = sortPluginsByPriority(this.plugins);

    // Optional input schema validation
    if (this.options.inputSchema && input) {
      const validator = adaptSchema(this.options.inputSchema as Schema<unknown>);
      const rawText = extractTextFromParts(input.parts);
      let candidate: unknown = rawText;
      try {
        candidate = parseJsonPayload(rawText);
      } catch {
        // Keep raw string if inputSchema expects string
      }
      const parsed = await validator.safeParseAsync(candidate);
      if (!parsed.success) {
        const msg = parsed.errors.map((e) => `${e.path || 'root'}: ${e.message}`).join('; ');
        throw new ValdevraAiError(
          'TOOL_VALIDATION_ERROR',
          `Invalid input for agent "${this.name}": ${msg}`
        );
      }
    }

    // Input guardrails
    let workingInput = input ? structuredClone(input) : undefined;
    if (workingInput) {
      for (const guard of this.guardrails) {
        if (guard.evaluateInput) {
          const verdict = await guard.evaluateInput(workingInput, cbCtx);
          if (!verdict.allowed) {
            yield createAiEvent({
              invocationId: ctx.invocationId,
              sessionId: ctx.sessionId,
              author: this.name,
              kind: 'guardrail',
              turnComplete: true,
              error: {
                code: 'GUARDRAIL_BLOCKED',
                message: verdict.reason ?? `Input blocked by guardrail "${guard.id}"`,
              },
            });
            throw new ValdevraAiError(
              'GUARDRAIL_BLOCKED',
              verdict.reason ?? `Input blocked by guardrail "${guard.id}"`
            );
          }
          if (verdict.modifiedText !== undefined) {
            workingInput = createTextMessage(workingInput.role, verdict.modifiedText, {
              name: workingInput.name,
              author: workingInput.author,
            });
          }
        }
      }
    }

    // Reconstruct bounded conversation history
    const messages: AiMessage[] = [];
    if (this.options.includeContents !== 'none') {
      const rawHistory =
        (ctx.metadata.historyEvents as readonly AiEvent[] | undefined) ??
        this.options.historyEvents ??
        [];
      if (rawHistory.length > 0) {
        const compacted = await compactSessionMessages({
          events: rawHistory,
          maxHistoryMessages: this.options.maxHistoryMessages,
          maxEstimatedTokens: this.options.maxHistoryTokens,
          branch: ctx.branch,
        });
        for (const msg of compacted.messages) {
          messages.push(msg);
        }
      }
    }

    if (workingInput && ctx.metadata.inputAppendedToHistory !== true) {
      messages.push(workingInput);
    }

    const transferTargets = this.collectTransferTargets();
    const transferMap = new Map<string, AiAgent>(transferTargets.map((t) => [t.name, t]));
    let pendingTransferTarget: string | undefined;

    const tools: Array<AiTool<any, any> | AiToolset> = [...(this.options.tools ?? [])];
    if (transferTargets.length > 0) {
      tools.push(
        defineTool({
          name: 'transfer_to_agent',
          description: 'Transfer control to another agent when its specialization is better suited.',
          parameters: v.object({
            agentName: v.string().min(1),
            reason: v.string().optional(),
          }),
          execute({ agentName, reason }) {
            if (!transferMap.has(agentName)) {
              throw new ValdevraAiError(
                'AGENT_NOT_FOUND',
                `Cannot transfer to unknown target agent "${agentName}"`
              );
            }
            pendingTransferTarget = agentName;
            return { transferredTo: agentName, ...(reason ? { reason } : {}) };
          },
        })
      );
    }

    const approvalManager =
      this.options.approvalManager ??
      (ctx.metadata.approvalManager as AiApprovalManager | undefined);

    const executor = createToolExecutor({
      tools,
      approvalManager,
      plugins: orderedPlugins,
      guardrails: this.guardrails,
      allowedTools: this.options.allowedTools,
      deniedTools: this.options.deniedTools,
    });

    try {
      const rawMaxSteps = this.options.maxSteps ?? ctx.budget.maxSteps;
      const fallbackSteps = Number.isFinite(ctx.budget.maxSteps)
        ? Math.max(1, Math.floor(ctx.budget.maxSteps))
        : 1;
      const maxSteps =
        typeof rawMaxSteps === 'number' && Number.isFinite(rawMaxSteps)
          ? Math.max(1, Math.floor(rawMaxSteps))
          : fallbackSteps;
      const outputJsonSchema = this.options.outputSchema
        ? extractToolJsonSchema(this.options.outputSchema)
        : undefined;

      // Resume a paused HITL tool call cleanly before asking the model again
      const resumeCall = ctx.metadata.pendingResumeToolCall as PendingResumeToolCall | undefined;
      if (resumeCall) {
        delete ctx.metadata.pendingResumeToolCall;
        let part: AiPart;
        if (resumeCall.rejectedReason) {
          part = {
            type: 'toolResult',
            callId: resumeCall.callId,
            name: resumeCall.toolName,
            output: { rejected: true, reason: resumeCall.rejectedReason },
            isError: true,
          };
        } else {
          const execRes = await executor.execute({
            name: resumeCall.toolName,
            args: resumeCall.args,
            callId: resumeCall.callId,
            invocation: ctx,
            approvalTicketId: resumeCall.ticketId,
          });
          part = {
            type: 'toolResult',
            callId: resumeCall.callId,
            name: resumeCall.toolName,
            output: execRes.output,
          };
        }

        const resumeToolMsg: AiMessage = { role: 'tool', parts: [part] };
        messages.push(resumeToolMsg);
        const stateDelta = ctx.state.getDelta();
        if (Object.keys(stateDelta).length > 0) ctx.state.clearDelta();
        yield createAiEvent({
          invocationId: ctx.invocationId,
          sessionId: ctx.sessionId,
          author: this.name,
          kind: 'tool_result',
          content: resumeToolMsg,
          actions: Object.keys(stateDelta).length > 0 ? { stateDelta } : {},
          metadata: ctx.branch ? { branch: ctx.branch } : undefined,
        });
      }

      for (let step = 0; step < maxSteps; step++) {
        if (ctx.signal.aborted) {
          throw new ValdevraAiError('CANCELLED', `Agent "${this.name}" cancelled`);
        }
        ctx.budget.consumeStep();

        const systemInstruction = await this.buildSystemInstruction(cbCtx);
        const resolvedTools = await executor.resolveTools({
          invocationId: ctx.invocationId,
          agentName: this.name,
          actorId: ctx.actorId,
          grantedPermissions: ctx.grantedPermissions,
          invocation: ctx,
        });

        let modelReq: AiModelRequest = {
          model: adapter.id,
          ...(systemInstruction ? { systemInstruction } : {}),
          messages: structuredClone(messages),
          ...(resolvedTools.length > 0
            ? { tools: resolvedTools.map((t) => t.toDeclaration()) }
            : {}),
          ...(this.options.toolChoice ? { toolChoice: this.options.toolChoice } : {}),
          config: {
            ...(this.options.temperature !== undefined ? { temperature: this.options.temperature } : {}),
            ...(this.options.maxOutputTokens !== undefined
              ? { maxOutputTokens: this.options.maxOutputTokens }
              : {}),
            ...(outputJsonSchema && adapter.capabilities.structuredOutput
              ? {
                  responseFormat: {
                    type: 'json_schema',
                    name: `${this.name}_output`,
                    schema: outputJsonSchema,
                    strict: true,
                  },
                }
              : {}),
          },
          signal: ctx.signal,
        };

        if (this.planner?.prepareRequest) {
          modelReq = await this.planner.prepareRequest(cbCtx, modelReq, step);
        }

        // beforeModel plugins (may modify request or short-circuit with AiModelResponse)
        let response: AiModelResponse | undefined;
        for (const plugin of orderedPlugins) {
          if (plugin.beforeModel) {
            const hookOut = await plugin.beforeModel(cbCtx, modelReq);
            if (hookOut && 'message' in hookOut && 'finishReason' in hookOut) {
              response = hookOut;
              break;
            }
            if (hookOut && 'messages' in hookOut && 'model' in hookOut) {
              modelReq = hookOut;
            }
          }
        }

        if (!response) {
          if (this.options.streaming && adapter.generateStream) {
            for await (const chunk of adapter.generateStream(modelReq)) {
              if (chunk.deltaText) {
                yield createAiEvent({
                  invocationId: ctx.invocationId,
                  sessionId: ctx.sessionId,
                  author: this.name,
                  kind: 'model_delta',
                  partial: true,
                  deltaText: chunk.deltaText,
                  metadata: ctx.branch ? { branch: ctx.branch } : undefined,
                });
              }
              if (chunk.finalResponse) {
                response = chunk.finalResponse;
              }
            }
            if (!response) {
              throw new ValdevraAiError(
                'MODEL_ERROR',
                `Streaming adapter "${adapter.id}" ended without yielding finalResponse`
              );
            }
          } else {
            response = await adapter.generate(modelReq);
          }
        }

        const costedUsage =
          response.usage.estimatedCostUsd === undefined && adapter.pricing
            ? {
                ...response.usage,
                estimatedCostUsd: estimateModelCostUsd(response.usage, adapter.pricing),
              }
            : response.usage;
        response = { ...response, usage: costedUsage };
        ctx.budget.recordUsage(response.usage);

        // Output guardrails
        for (const guard of this.guardrails) {
          if (guard.evaluateOutput) {
            const verdict = await guard.evaluateOutput(response, cbCtx);
            if (!verdict.allowed) {
              yield createAiEvent({
                invocationId: ctx.invocationId,
                sessionId: ctx.sessionId,
                author: this.name,
                kind: 'guardrail',
                turnComplete: true,
                error: {
                  code: 'GUARDRAIL_BLOCKED',
                  message: verdict.reason ?? `Output blocked by guardrail "${guard.id}"`,
                },
              });
              throw new ValdevraAiError(
                'GUARDRAIL_BLOCKED',
                verdict.reason ?? `Output blocked by guardrail "${guard.id}"`
              );
            }
            if (verdict.modifiedText !== undefined) {
              response = {
                ...response,
                message: {
                  ...response.message,
                  parts: [{ type: 'text', text: verdict.modifiedText }],
                },
              };
            }
          }
        }

        // afterModel plugins
        for (const plugin of orderedPlugins) {
          if (plugin.afterModel) {
            const modified = await plugin.afterModel(cbCtx, response);
            if (modified) response = modified;
          }
        }

        if (this.planner?.processResponse) {
          const planned = await this.planner.processResponse(cbCtx, response, step);
          response = planned.response;
        }

        const responseParts = Array.isArray(response.message?.parts) ? response.message.parts : [];
        const toolCalls = responseParts.filter(
          (p): p is Extract<AiPart, { type: 'toolCall' }> => Boolean(p && typeof p === 'object' && p.type === 'toolCall')
        );

        const responseActions: AiEventActions = {};
        if (toolCalls.length === 0) {
          if (this.options.outputSchema) {
            const validator = adaptSchema(this.options.outputSchema as Schema<unknown>);
            const rawText = extractTextFromParts(response.message.parts);
            let parsedJson: unknown;
            try {
              parsedJson = parseJsonPayload(rawText);
            } catch (err) {
              throw new ValdevraAiError(
                'MODEL_ERROR',
                `Agent "${this.name}" expected JSON matching outputSchema: ${err instanceof Error ? err.message : String(err)}`
              );
            }
            const checked = await validator.safeParseAsync(parsedJson);
            if (!checked.success) {
              const msg = checked.errors.map((e) => `${e.path || 'root'}: ${e.message}`).join('; ');
              throw new ValdevraAiError(
                'MODEL_ERROR',
                `Agent "${this.name}" outputSchema validation failed: ${msg}`
              );
            }
            if (this.options.outputKey) {
              ctx.state.set(this.options.outputKey, checked.data);
            }
          } else if (this.options.outputKey) {
            ctx.state.set(this.options.outputKey, extractTextFromParts(response.message.parts));
          }
        }

        const modelStateDelta = ctx.state.getDelta();
        if (Object.keys(modelStateDelta).length > 0) {
          responseActions.stateDelta = modelStateDelta;
          ctx.state.clearDelta();
        }

        const assistantMsg: AiMessage = {
          ...response.message,
          author: response.message.author ?? this.name,
        };
        messages.push(assistantMsg);

        yield createAiEvent({
          invocationId: ctx.invocationId,
          sessionId: ctx.sessionId,
          author: this.name,
          kind: 'model_response',
          turnComplete: toolCalls.length === 0,
          content: assistantMsg,
          finishReason: response.finishReason,
          usage: response.usage,
          actions: responseActions,
          metadata: ctx.branch ? { branch: ctx.branch } : undefined,
        });

        if (toolCalls.length === 0) {
          return;
        }

        // Execute tool calls
        const toolResultParts: AiPart[] = [];
        let skipSummarization = false;
        const rawTickets = ctx.metadata.approvalTicketsByCallId;
        const ticketByCallId =
          rawTickets && typeof rawTickets === 'object' && !Array.isArray(rawTickets)
            ? (rawTickets as Record<string, unknown>)
            : undefined;

        for (const tc of toolCalls) {
          try {
            const rawTicketId =
              ticketByCallId &&
              typeof tc.callId === 'string' &&
              !UNSAFE_AGENT_JSON_KEYS.has(tc.callId) &&
              own.call(ticketByCallId, tc.callId)
                ? ticketByCallId[tc.callId]
                : undefined;
            const execResult = await executor.execute({
              name: tc.name,
              args: tc.args,
              callId: tc.callId,
              invocation: ctx,
              approvalTicketId: typeof rawTicketId === 'string' ? rawTicketId : undefined,
            });
            if (
              typeof execResult.output === 'object' &&
              execResult.output !== null &&
              !Array.isArray(execResult.output) &&
              (execResult.output as { skipSummarization?: boolean }).skipSummarization === true
            ) {
              skipSummarization = true;
            }
            const toolSpec = resolvedTools.find((t) => t.name === tc.name);
            if (toolSpec?.skipSummarization) {
              skipSummarization = true;
            }
            toolResultParts.push({
              type: 'toolResult',
              callId: tc.callId,
              name: tc.name,
              output: execResult.output,
            });
          } catch (err) {
            if (err instanceof ValdevraAiError && err.code === 'APPROVAL_REQUIRED') {
              const ticket = err.causeDetail as AiApprovalTicket | undefined;
              yield createAiEvent({
                invocationId: ctx.invocationId,
                sessionId: ctx.sessionId,
                author: this.name,
                kind: 'approval_required',
                turnComplete: true,
                actions: {
                  approvalRequest: {
                    requestId: ticket?.ticketId ?? tc.callId,
                    toolName: tc.name,
                    callId: tc.callId,
                    args: tc.args,
                    reason: ticket?.reason ?? err.message,
                  },
                },
                metadata: {
                  ...(ctx.branch ? { branch: ctx.branch } : {}),
                  ...(ticket ? { ticket } : {}),
                },
              });
              return;
            }
            toolResultParts.push({
              type: 'toolResult',
              callId: tc.callId,
              name: tc.name,
              output: {
                error: ctx.redactText(err instanceof Error ? err.message : String(err)),
              },
              isError: true,
            });
          }
        }

        const toolMsg: AiMessage = { role: 'tool', parts: toolResultParts };
        messages.push(toolMsg);

        const toolStateDelta = ctx.state.getDelta();
        if (Object.keys(toolStateDelta).length > 0) ctx.state.clearDelta();

        yield createAiEvent({
          invocationId: ctx.invocationId,
          sessionId: ctx.sessionId,
          author: this.name,
          kind: 'tool_result',
          content: toolMsg,
          actions: {
            ...(Object.keys(toolStateDelta).length > 0 ? { stateDelta: toolStateDelta } : {}),
            ...(skipSummarization ? { skipSummarization: true } : {}),
            ...(pendingTransferTarget ? { transferToAgent: pendingTransferTarget } : {}),
          },
          metadata: ctx.branch ? { branch: ctx.branch } : undefined,
        });

        if (pendingTransferTarget) {
          const targetName = pendingTransferTarget;
          const targetAgent = transferMap.get(targetName);
          pendingTransferTarget = undefined;
          if (!targetAgent) {
            throw new ValdevraAiError('AGENT_NOT_FOUND', `Transfer target "${targetName}" missing`);
          }
          yield createAiEvent({
            invocationId: ctx.invocationId,
            sessionId: ctx.sessionId,
            author: this.name,
            kind: 'transfer',
            actions: { transferToAgent: targetName },
            metadata: ctx.branch ? { branch: ctx.branch } : undefined,
          });
          const childCtx = ctx.spawnChild(targetAgent.name);
          const childInput = createTextMessage(
            'user',
            extractTextFromParts(messages[0]?.parts ?? []) ||
              `Continue handling request transferred from "${this.name}".`
          );
          for await (const subEvent of targetAgent.runAsync(childCtx, workingInput ?? childInput)) {
            yield subEvent;
          }
          return;
        }

        if (skipSummarization) {
          const summaryMsg = createTextMessage(
            'assistant',
            toolResultParts
              .map((p) => (p.type === 'toolResult' ? JSON.stringify(p.output) : ''))
              .join('\n'),
            { author: this.name }
          );
          yield createAiEvent({
            invocationId: ctx.invocationId,
            sessionId: ctx.sessionId,
            author: this.name,
            kind: 'model_response',
            turnComplete: true,
            finishReason: 'stop',
            content: summaryMsg,
            actions: { skipSummarization: true },
            metadata: ctx.branch ? { branch: ctx.branch } : undefined,
          });
          return;
        }
      }

      throw new ValdevraAiError(
        'BUDGET_EXCEEDED',
        `LlmAgent "${this.name}" reached maxSteps (${maxSteps}) without completing`
      );
    } finally {
      await executor.close();
    }
  }
}

export function createLlmAgent(options: AiLlmAgentOptions): LlmAgent {
  return new LlmAgent(options);
}

export const llmAgent = createLlmAgent;
