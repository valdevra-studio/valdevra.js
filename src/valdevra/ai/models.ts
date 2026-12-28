import { isPlainObject, sanitizeFiniteNumber } from '../runtimeInternals.ts';
import type { JsonSchemaNode } from '../validator.ts';
import {
  ValdevraAiError,
  emptyAiUsage,
  type AiFinishReason,
  type AiMessage,
  type AiUsage,
} from './types.ts';

export interface AiModelToolDeclaration {
  name: string;
  description: string;
  parametersJsonSchema: JsonSchemaNode;
}

export interface AiModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cachedInputPerMillionUsd?: number;
}

export interface AiModelCapabilities {
  streaming: boolean;
  toolCalling: boolean;
  structuredOutput: boolean;
  vision?: boolean;
  audio?: boolean;
  reasoning?: boolean;
  contextWindowTokens?: number;
  maxOutputTokens?: number;
}

export interface AiModelGenerationConfig {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxOutputTokens?: number;
  stopSequences?: string[];
  seed?: number;
  responseFormat?:
    | { type: 'text' }
    | { type: 'json_object' }
    | { type: 'json_schema'; name: string; schema: JsonSchemaNode; strict?: boolean };
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
  promptCacheKey?: string;
}

export interface AiModelRequest {
  model: string;
  systemInstruction?: string;
  messages: AiMessage[];
  tools?: AiModelToolDeclaration[];
  toolChoice?: 'auto' | 'none' | 'required' | { type: 'tool'; name: string };
  config?: AiModelGenerationConfig;
  signal?: AbortSignal;
  metadata?: Record<string, unknown>;
}

export interface AiModelResponse {
  model: string;
  provider: string;
  message: AiMessage;
  finishReason: AiFinishReason;
  usage: AiUsage;
  raw?: unknown;
}

export interface AiModelStreamChunk {
  model: string;
  provider: string;
  deltaText?: string;
  deltaReasoning?: string;
  toolCallDelta?: {
    index: number;
    callId?: string;
    name?: string;
    argsChunk?: string;
  };
  finalResponse?: AiModelResponse;
}

export interface AiModelAdapter {
  readonly id: string;
  readonly provider: string;
  readonly capabilities: AiModelCapabilities;
  readonly pricing?: AiModelPricing;
  generate(request: AiModelRequest): Promise<AiModelResponse>;
  generateStream?(request: AiModelRequest): AsyncIterable<AiModelStreamChunk>;
}

export function estimateModelCostUsd(
  usage: Pick<AiUsage, 'inputTokens' | 'outputTokens' | 'cachedInputTokens'>,
  pricing?: AiModelPricing
): number {
  if (!isPlainObject(usage) || !isPlainObject(pricing)) return 0;
  const inputTokens = sanitizeFiniteNumber(usage.inputTokens, 0, 0);
  const outputTokens = sanitizeFiniteNumber(usage.outputTokens, 0, 0);
  const rawCached = sanitizeFiniteNumber(usage.cachedInputTokens, 0, 0);
  const cached = Math.min(inputTokens, rawCached);
  const uncachedInput = Math.max(0, inputTokens - cached);
  const inputRate = sanitizeFiniteNumber(pricing.inputPerMillionUsd, 0, 0);
  const outputRate = sanitizeFiniteNumber(pricing.outputPerMillionUsd, 0, 0);
  const cachedRate = sanitizeFiniteNumber(pricing.cachedInputPerMillionUsd, inputRate, 0);
  const inputCost = (uncachedInput / 1_000_000) * inputRate;
  const cachedCost = (cached / 1_000_000) * cachedRate;
  const outputCost = (outputTokens / 1_000_000) * outputRate;
  return Number((inputCost + cachedCost + outputCost).toFixed(8)) || 0;
}

export interface AiModelRegistryEntry {
  model: string;
  adapter: AiModelAdapter;
  aliases: string[];
  fallbackModels: string[];
}

export interface AiModelRegistry {
  register(
    adapter: AiModelAdapter,
    options?: { aliases?: string[]; fallbackModels?: string[] }
  ): AiModelRegistry;
  unregister(modelIdOrAlias: string): boolean;
  resolve(modelIdOrAlias: string): AiModelAdapter;
  tryResolve(modelIdOrAlias: string): AiModelAdapter | undefined;
  resolveWithFallbacks(modelIdOrAlias: string): AiModelAdapter[];
  list(): Array<{
    id: string;
    provider: string;
    capabilities: AiModelCapabilities;
    aliases: string[];
    fallbackModels: string[];
  }>;
  setDefault(modelIdOrAlias: string): AiModelRegistry;
  getDefault(): AiModelAdapter | undefined;
}

export function createModelRegistry(): AiModelRegistry {
  const entries = new Map<string, AiModelRegistryEntry>();
  const aliases = new Map<string, string>();
  let defaultModelId: string | undefined;

  function resolveCanonicalId(idOrAlias: string): string | undefined {
    if (typeof idOrAlias !== 'string' || !idOrAlias) return undefined;
    if (entries.has(idOrAlias)) return idOrAlias;
    const aliased = aliases.get(idOrAlias);
    if (aliased && entries.has(aliased)) return aliased;
    return undefined;
  }

  const registry: AiModelRegistry = {
    register(adapter, options = {}) {
      if (!isPlainObject(adapter) || typeof adapter.id !== 'string' || !adapter.id.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Model adapter id must be non-empty');
      }
      if (typeof adapter.generate !== 'function') {
        throw new ValdevraAiError('INVALID_CONFIG', 'Model adapter must implement generate()');
      }
      if (options !== undefined && !isPlainObject(options)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Model register options must be a plain object');
      }
      if (options.aliases !== undefined && !Array.isArray(options.aliases)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Model register aliases must be an array');
      }
      if (options.fallbackModels !== undefined && !Array.isArray(options.fallbackModels)) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          'Model register fallbackModels must be an array'
        );
      }
      const entry: AiModelRegistryEntry = {
        model: adapter.id,
        adapter,
        aliases: (options.aliases ?? []).filter((a): a is string => typeof a === 'string'),
        fallbackModels: (options.fallbackModels ?? []).filter(
          (fb): fb is string => typeof fb === 'string' && fb.trim().length > 0
        ),
      };
      entries.set(adapter.id, entry);
      for (const alias of entry.aliases) {
        if (alias.trim()) aliases.set(alias, adapter.id);
      }
      if (!defaultModelId) {
        defaultModelId = adapter.id;
      }
      return registry;
    },

    unregister(modelIdOrAlias) {
      const canonical = resolveCanonicalId(modelIdOrAlias);
      if (!canonical) return false;
      const entry = entries.get(canonical);
      entries.delete(canonical);
      if (entry) {
        for (const alias of entry.aliases) {
          if (aliases.get(alias) === canonical) aliases.delete(alias);
        }
      }
      if (defaultModelId === canonical) {
        defaultModelId = entries.keys().next().value;
      }
      return true;
    },

    tryResolve(modelIdOrAlias) {
      const canonical = resolveCanonicalId(modelIdOrAlias);
      return canonical ? entries.get(canonical)?.adapter : undefined;
    },

    resolve(modelIdOrAlias) {
      const adapter = registry.tryResolve(modelIdOrAlias);
      if (!adapter) {
        throw new ValdevraAiError(
          'MODEL_NOT_FOUND',
          `Model "${typeof modelIdOrAlias === 'string' ? modelIdOrAlias : ''}" is not registered in the AI ModelRegistry`
        );
      }
      return adapter;
    },

    resolveWithFallbacks(modelIdOrAlias) {
      const canonical = resolveCanonicalId(modelIdOrAlias);
      if (!canonical) {
        throw new ValdevraAiError(
          'MODEL_NOT_FOUND',
          `Model "${modelIdOrAlias}" is not registered in the AI ModelRegistry`
        );
      }
      const seen = new Set<string>();
      const chain: AiModelAdapter[] = [];
      const queue = [canonical];

      while (queue.length > 0) {
        const nextId = queue.shift()!;
        const resolvedId = resolveCanonicalId(nextId);
        if (!resolvedId || seen.has(resolvedId)) continue;
        seen.add(resolvedId);
        const entry = entries.get(resolvedId);
        if (!entry) continue;
        chain.push(entry.adapter);
        for (const fb of entry.fallbackModels) {
          queue.push(fb);
        }
      }
      return chain;
    },

    list() {
      return [...entries.values()].map((entry) => ({
        id: entry.model,
        provider: entry.adapter.provider,
        capabilities: { ...entry.adapter.capabilities },
        aliases: [...entry.aliases],
        fallbackModels: [...entry.fallbackModels],
      }));
    },

    setDefault(modelIdOrAlias) {
      const adapter = registry.resolve(modelIdOrAlias);
      defaultModelId = adapter.id;
      return registry;
    },

    getDefault() {
      return defaultModelId ? entries.get(defaultModelId)?.adapter : undefined;
    },
  };

  return registry;
}

export interface MockModelOptions {
  id?: string;
  provider?: string;
  capabilities?: Partial<AiModelCapabilities>;
  pricing?: AiModelPricing;
  responses?: Array<
    | string
    | Partial<AiModelResponse>
    | ((req: AiModelRequest, turn: number) => AiModelResponse | Promise<AiModelResponse>)
  >;
  streamChunkSize?: number;
}

export function createMockModel(options: MockModelOptions = {}): AiModelAdapter {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createMockModel options must be a plain object');
  }
  const safeOpts = options as MockModelOptions;
  if (safeOpts.responses !== undefined && !Array.isArray(safeOpts.responses)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createMockModel responses must be an array');
  }
  if (safeOpts.capabilities !== undefined && !isPlainObject(safeOpts.capabilities)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createMockModel capabilities must be a plain object'
    );
  }
  const id = typeof safeOpts.id === 'string' && safeOpts.id.trim() ? safeOpts.id : 'valdevra-mock-1';
  const provider =
    typeof safeOpts.provider === 'string' && safeOpts.provider.trim() ? safeOpts.provider : 'mock';
  const queue = [...(safeOpts.responses ?? [])];
  const pricing = isPlainObject(safeOpts.pricing) ? (safeOpts.pricing as AiModelPricing) : undefined;
  let callIndex = 0;

  async function buildResponse(request: AiModelRequest): Promise<AiModelResponse> {
    if (!isPlainObject(request)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'Model request must be a plain object');
    }
    if (request.signal?.aborted) {
      throw new ValdevraAiError('CANCELLED', `Model generation aborted for "${id}"`);
    }
    const currentTurn = callIndex++;
    const spec =
      queue.length > 0
        ? queue[Math.min(currentTurn, queue.length - 1)]
        : `Mock response #${currentTurn + 1}`;

    if (typeof spec === 'function') {
      const custom = await spec(request, currentTurn);
      const usage = custom.usage ?? emptyAiUsage();
      return {
        ...custom,
        usage: {
          ...usage,
          estimatedCostUsd:
            usage.estimatedCostUsd ?? estimateModelCostUsd(usage, pricing),
        },
      };
    }

    if (typeof spec === 'string') {
      const messageCount = Array.isArray(request.messages) ? request.messages.length : 0;
      const inputTokens = Math.max(1, messageCount * 12);
      const outputTokens = Math.max(1, Math.ceil(spec.length / 4));
      const usage: AiUsage = {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        cachedInputTokens: 0,
        reasoningTokens: 0,
      };
      usage.estimatedCostUsd = estimateModelCostUsd(usage, pricing);
      return {
        model: id,
        provider,
        message: { role: 'assistant', parts: [{ type: 'text', text: spec }] },
        finishReason: 'stop',
        usage,
      };
    }

    const usage = spec.usage ?? {
      inputTokens: 16,
      outputTokens: 16,
      totalTokens: 32,
      cachedInputTokens: 0,
      reasoningTokens: 0,
    };
    return {
      model: spec.model ?? id,
      provider: spec.provider ?? provider,
      message: spec.message ?? { role: 'assistant', parts: [{ type: 'text', text: 'OK' }] },
      finishReason: spec.finishReason ?? 'stop',
      usage: {
        ...usage,
        estimatedCostUsd:
          usage.estimatedCostUsd ?? estimateModelCostUsd(usage, pricing),
      },
      raw: spec.raw,
    };
  }

  return {
    id,
    provider,
    capabilities: {
      streaming: true,
      toolCalling: true,
      structuredOutput: true,
      vision: true,
      contextWindowTokens: 128_000,
      maxOutputTokens: 8_192,
      ...safeOpts.capabilities,
    },
    pricing,
    generate: buildResponse,
    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      const res = await buildResponse(request);
      const chunkSize =
        typeof safeOpts.streamChunkSize === 'number' && Number.isFinite(safeOpts.streamChunkSize)
          ? Math.max(1, Math.floor(safeOpts.streamChunkSize))
          : 12;
      const parts = Array.isArray(res.message?.parts) ? res.message.parts : [];
      for (const part of parts) {
        if (part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string' && part.text.length > 0) {
          for (let i = 0; i < part.text.length; i += chunkSize) {
            if (request.signal?.aborted) {
              throw new ValdevraAiError('CANCELLED', `Model stream aborted for "${id}"`);
            }
            yield {
              model: res.model,
              provider: res.provider,
              deltaText: part.text.slice(i, i + chunkSize),
            };
          }
        }
      }
      yield {
        model: res.model,
        provider: res.provider,
        finalResponse: res,
      };
    },
  };
}
