import { isPlainObject } from '../runtimeInternals.ts';
import {
  toCallbackContext,
  type AiCallbackContext,
  type AiInvocationContext,
} from './context.ts';
import { createAiEvent, type AiEvent } from './events.ts';
import type { AiModelRequest, AiModelResponse } from './models.ts';
import type { AiTool, AiToolContext, AiToolset } from './tools.ts';
import { ValdevraAiError, type AiMessage } from './types.ts';

export interface AiAgentRunConfig {
  maxSteps?: number;
  maxTotalTokens?: number;
  timeoutMs?: number;
  streaming?: boolean;
  signal?: AbortSignal;
}

export interface AiGuardrailVerdict {
  allowed: boolean;
  reason?: string;
  modifiedText?: string;
  modifiedArgs?: Record<string, unknown>;
}

export interface AiGuardrail {
  readonly id: string;
  evaluateInput?(
    message: AiMessage,
    ctx: AiCallbackContext
  ): Promise<AiGuardrailVerdict> | AiGuardrailVerdict;
  evaluateOutput?(
    response: AiModelResponse,
    ctx: AiCallbackContext
  ): Promise<AiGuardrailVerdict> | AiGuardrailVerdict;
  evaluateToolCall?(
    tool: AiTool<any, any>,
    args: Record<string, unknown>,
    ctx: AiToolContext
  ): Promise<AiGuardrailVerdict> | AiGuardrailVerdict;
}

export interface AiPluginHooks {
  onRunStart?(ctx: AiInvocationContext, input: AiMessage): Promise<void> | void;
  onRunEnd?(ctx: AiInvocationContext, events: readonly AiEvent[]): Promise<void> | void;
  beforeAgent?(ctx: AiCallbackContext): Promise<AiEvent | void> | AiEvent | void;
  afterAgent?(ctx: AiCallbackContext, finalEvent?: AiEvent): Promise<AiEvent | void> | AiEvent | void;
  beforeModel?(
    ctx: AiCallbackContext,
    request: AiModelRequest
  ): Promise<AiModelResponse | AiModelRequest | void> | AiModelResponse | AiModelRequest | void;
  afterModel?(
    ctx: AiCallbackContext,
    response: AiModelResponse
  ): Promise<AiModelResponse | void> | AiModelResponse | void;
  beforeTool?(
    tool: AiTool<any, any>,
    args: Record<string, unknown>,
    ctx: AiToolContext
  ): Promise<{ args?: Record<string, unknown>; shortCircuitResult?: unknown } | void> | { args?: Record<string, unknown>; shortCircuitResult?: unknown } | void;
  afterTool?(
    tool: AiTool<any, any>,
    args: Record<string, unknown>,
    result: unknown,
    ctx: AiToolContext
  ): Promise<unknown> | unknown;
  onEvent?(ctx: AiInvocationContext, event: AiEvent): Promise<AiEvent | void> | AiEvent | void;
  onError?(ctx: AiInvocationContext, error: unknown): Promise<void> | void;
}

export interface AiAgentPlugin extends AiPluginHooks {
  readonly id: string;
  readonly name?: string;
  readonly version?: string;
  readonly priority?: number;
}

export interface AiAgentDefinition {
  name: string;
  description?: string;
  subAgents?: AiAgent[];
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  run(ctx: AiInvocationContext, input?: AiMessage): AsyncIterable<AiEvent>;
}

export interface AiAgent {
  readonly name: string;
  readonly description: string;
  readonly subAgents: readonly AiAgent[];
  readonly plugins: readonly AiAgentPlugin[];
  readonly guardrails: readonly AiGuardrail[];
  parentAgent?: AiAgent;
  findAgent(name: string): AiAgent | undefined;
  runAsync(ctx: AiInvocationContext, input?: AiMessage): AsyncIterable<AiEvent>;
}

export abstract class BaseAgent implements AiAgent {
  readonly name: string;
  readonly description: string;
  readonly subAgents: readonly AiAgent[];
  readonly plugins: readonly AiAgentPlugin[];
  readonly guardrails: readonly AiGuardrail[];
  parentAgent?: AiAgent;

  constructor(config: {
    name: string;
    description?: string;
    subAgents?: AiAgent[];
    plugins?: AiAgentPlugin[];
    guardrails?: AiGuardrail[];
  }) {
    if (!isPlainObject(config)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'Agent config must be a plain object');
    }
    if (typeof config.name !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(config.name)) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `Agent name "${typeof config.name === 'string' ? config.name : ''}" must start with a letter or underscore and contain only letters, digits, "_" or "-"`
      );
    }
    if (config.subAgents !== undefined && !Array.isArray(config.subAgents)) {
      throw new ValdevraAiError('INVALID_CONFIG', `Agent "${config.name}" subAgents must be an array`);
    }
    if (config.plugins !== undefined && !Array.isArray(config.plugins)) {
      throw new ValdevraAiError('INVALID_CONFIG', `Agent "${config.name}" plugins must be an array`);
    }
    if (config.guardrails !== undefined && !Array.isArray(config.guardrails)) {
      throw new ValdevraAiError('INVALID_CONFIG', `Agent "${config.name}" guardrails must be an array`);
    }
    this.name = config.name;
    this.description = typeof config.description === 'string' ? config.description : '';
    this.subAgents = (config.subAgents ?? []).filter((sub): sub is AiAgent => isPlainObject(sub) && typeof sub.name === 'string');
    this.plugins = (config.plugins ?? []).filter((plugin): plugin is AiAgentPlugin => isPlainObject(plugin));
    this.guardrails = (config.guardrails ?? []).filter((g): g is AiGuardrail => isPlainObject(g));

    const seenSubNames = new Set<string>();
    for (const sub of this.subAgents) {
      if (sub.name === this.name) {
        throw new ValdevraAiError('INVALID_CONFIG', `Agent "${this.name}" cannot list itself as a subAgent`);
      }
      if (seenSubNames.has(sub.name)) {
        throw new ValdevraAiError('INVALID_CONFIG', `Duplicate subAgent "${sub.name}" on "${this.name}"`);
      }
      seenSubNames.add(sub.name);
      sub.parentAgent = this;
    }
  }

  findAgent(name: string): AiAgent | undefined {
    if (this.name === name) return this;
    for (const sub of this.subAgents) {
      const hit = sub.findAgent(name);
      if (hit) return hit;
    }
    return undefined;
  }

  protected abstract runInternal(
    ctx: AiInvocationContext,
    input?: AiMessage
  ): AsyncIterable<AiEvent>;

  async *runAsync(ctx: AiInvocationContext, input?: AiMessage): AsyncIterable<AiEvent> {
    const cbCtx = toCallbackContext(ctx);
    const plugins = sortPluginsByPriority(this.plugins);

    for (const plugin of plugins) {
      if (plugin.beforeAgent) {
        const overrideEvent = await plugin.beforeAgent(cbCtx);
        if (overrideEvent) {
          yield await applyOnEventPlugins(plugins, ctx, overrideEvent);
          return;
        }
      }
    }

    let lastEvent: AiEvent | undefined;
    try {
      for await (const rawEvent of this.runInternal(ctx, input)) {
        if (ctx.signal.aborted) {
          throw new ValdevraAiError('CANCELLED', `Agent "${this.name}" execution cancelled`);
        }
        const processed = await applyOnEventPlugins(plugins, ctx, rawEvent);
        lastEvent = processed;
        yield processed;
      }
    } catch (err) {
      for (const plugin of plugins) {
        if (plugin.onError) {
          await plugin.onError(ctx, err);
        }
      }
      throw err;
    }

    for (const plugin of plugins) {
      if (plugin.afterAgent) {
        const extra = await plugin.afterAgent(cbCtx, lastEvent);
        if (extra) {
          yield await applyOnEventPlugins(plugins, ctx, extra);
        }
      }
    }
  }
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (typeof err === 'symbol') return err.toString();
  try {
    return String(err);
  } catch {
    return 'Unknown error';
  }
}

export function sortPluginsByPriority(plugins: readonly AiAgentPlugin[]): AiAgentPlugin[] {
  if (!Array.isArray(plugins)) return [];
  return plugins
    .filter((p): p is AiAgentPlugin => isPlainObject(p))
    .sort((a, b) => {
      const bp = typeof b.priority === 'number' && Number.isFinite(b.priority) ? b.priority : 0;
      const ap = typeof a.priority === 'number' && Number.isFinite(a.priority) ? a.priority : 0;
      return bp - ap;
    });
}

async function applyOnEventPlugins(
  plugins: readonly AiAgentPlugin[],
  ctx: AiInvocationContext,
  event: AiEvent
): Promise<AiEvent> {
  let current = event;
  for (const plugin of plugins) {
    if (plugin.onEvent) {
      const next = await plugin.onEvent(ctx, current);
      if (next) current = next;
    }
  }
  return current;
}

export function defineAgent(def: AiAgentDefinition): AiAgent {
  if (!isPlainObject(def) || typeof def.run !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'defineAgent requires a definition object with run()');
  }
  class FunctionalAgent extends BaseAgent {
    protected runInternal(ctx: AiInvocationContext, input?: AiMessage): AsyncIterable<AiEvent> {
      return def.run(ctx, input);
    }
  }
  return new FunctionalAgent(def);
}

export function defineAiPlugin(plugin: AiAgentPlugin): AiAgentPlugin {
  if (!isPlainObject(plugin) || typeof plugin.id !== 'string' || !plugin.id.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'AI plugin id must be non-empty');
  }
  return plugin;
}

export function createLoggingAiPlugin(options: { id?: string } = {}): AiAgentPlugin {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createLoggingAiPlugin options must be a plain object');
  }
  return defineAiPlugin({
    id: typeof options.id === 'string' && options.id.trim() ? options.id : 'valdevra:ai-logging',
    name: 'Valdevra AI Logging Plugin',
    version: '1.0.0',
    priority: 100,
    onRunStart(ctx) {
      ctx.logger.info('ai:run:start', { agent: ctx.agentName, sessionId: ctx.sessionId });
    },
    afterModel(ctx, response) {
      ctx.logger.debug('ai:model:response', {
        model: isPlainObject(response) ? response.model : undefined,
        finishReason: isPlainObject(response) ? response.finishReason : undefined,
        totalTokens:
          isPlainObject(response) && isPlainObject(response.usage)
            ? response.usage.totalTokens
            : undefined,
      });
    },
    onError(ctx, error) {
      const message = ctx.redactText(formatErrorMessage(error));
      ctx.logger.error('ai:run:error', { agent: ctx.agentName, error: message });
    },
    onRunEnd(ctx, events) {
      ctx.logger.info('ai:run:end', {
        agent: ctx.agentName,
        eventCount: Array.isArray(events) ? events.length : 0,
      });
    },
  });
}

export function createSimpleTextAgent(options: {
  name: string;
  description?: string;
  subAgents?: AiAgent[];
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  handler: (
    ctx: AiInvocationContext,
    input?: AiMessage
  ) => Promise<string> | string;
}): AiAgent {
  if (!isPlainObject(options) || typeof options.handler !== 'function') {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createSimpleTextAgent requires an options object with handler()'
    );
  }
  return defineAgent({
    name: options.name,
    description: options.description,
    subAgents: options.subAgents,
    plugins: options.plugins,
    guardrails: options.guardrails,
    async *run(ctx, input) {
      ctx.budget.consumeStep();
      const text = await options.handler(ctx, input);
      yield createAiEvent({
        invocationId: ctx.invocationId,
        sessionId: ctx.sessionId,
        author: options.name,
        kind: 'model_response',
        turnComplete: true,
        finishReason: 'stop',
        content: {
          role: 'assistant',
          author: options.name,
          parts: [{ type: 'text', text }],
        },
      });
    },
  });
}

export interface AiAgentRegistry {
  register(agent: AiAgent): AiAgentRegistry;
  unregister(name: string): boolean;
  get(name: string): AiAgent | undefined;
  resolve(name: string): AiAgent;
  list(): Array<{ name: string; description: string; subAgents: string[] }>;
}

export function createAgentRegistry(): AiAgentRegistry {
  const agents = new Map<string, AiAgent>();

  const registry: AiAgentRegistry = {
    register(agent) {
      if (
        !isPlainObject(agent) ||
        typeof agent.name !== 'string' ||
        !agent.name.trim() ||
        typeof agent.runAsync !== 'function'
      ) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          'Agent registry requires an agent object with name and runAsync()'
        );
      }
      agents.set(agent.name, agent);
      return registry;
    },
    unregister(name) {
      return typeof name === 'string' && agents.delete(name);
    },
    get(name) {
      return typeof name === 'string' ? agents.get(name) : undefined;
    },
    resolve(name) {
      const hit = typeof name === 'string' ? agents.get(name) : undefined;
      if (!hit) {
        throw new ValdevraAiError(
          'AGENT_NOT_FOUND',
          `Agent "${typeof name === 'string' ? name : ''}" is not registered`
        );
      }
      return hit;
    },
    list() {
      return [...agents.values()].map((a) => ({
        name: a.name,
        description: a.description,
        subAgents: a.subAgents.map((s) => s.name),
      }));
    },
  };

  return registry;
}

export interface AiLlmAgentConfig {
  name: string;
  description?: string;
  model?: string;
  instruction?: string | ((ctx: AiCallbackContext) => Promise<string> | string);
  tools?: Array<AiTool<any, any> | AiToolset>;
  subAgents?: AiAgent[];
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  maxSteps?: number;
  temperature?: number;
  maxOutputTokens?: number;
}
