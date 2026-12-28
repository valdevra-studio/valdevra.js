import { isPlainObject } from '../../runtimeInternals.ts';
import type {
  AiModelAdapter,
  AiModelCapabilities,
  AiModelRequest,
  AiModelResponse,
  AiModelStreamChunk,
} from '../models.ts';
import { ValdevraAiError } from '../types.ts';

export interface ModelRouterRule {
  id: string;
  when: (request: AiModelRequest) => boolean;
  modelIds: string[];
}

export interface CreateModelRouterOptions {
  id?: string;
  models: AiModelAdapter[];
  rules?: ModelRouterRule[];
  onFallback?: (info: { fromModel: string; toModel: string; error: unknown }) => void;
}

function getCaps(adapter: AiModelAdapter): Partial<AiModelCapabilities> {
  return isPlainObject(adapter?.capabilities) ? adapter.capabilities : {};
}

function supportsRequest(adapter: AiModelAdapter, request: AiModelRequest): boolean {
  const caps = getCaps(adapter);
  if (Array.isArray(request.tools) && request.tools.length > 0 && !caps.toolCalling) {
    return false;
  }
  const messages = Array.isArray(request.messages) ? request.messages : [];
  const hasVision = messages.some(
    (m) =>
      isPlainObject(m) &&
      Array.isArray(m.parts) &&
      m.parts.some(
        (p) =>
          isPlainObject(p) &&
          (p.type === 'inlineData' || p.type === 'fileData') &&
          typeof p.mimeType === 'string' &&
          p.mimeType.startsWith('image/')
      )
  );
  if (hasVision && !caps.vision) {
    return false;
  }
  if (
    isPlainObject(request.config) &&
    isPlainObject(request.config.responseFormat) &&
    request.config.responseFormat.type === 'json_schema' &&
    !caps.structuredOutput
  ) {
    return false;
  }
  return true;
}

/**
 * Capability-aware multi-provider fallback router implementing AiModelAdapter.
 */
export function createModelRouter(options: CreateModelRouterOptions): AiModelAdapter {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createModelRouter options must be a plain object');
  }
  if (!Array.isArray(options.models) || options.models.length === 0) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createModelRouter requires at least one model adapter');
  }
  for (const m of options.models) {
    if (
      !isPlainObject(m) ||
      typeof m.id !== 'string' ||
      m.id.trim().length === 0 ||
      typeof m.generate !== 'function'
    ) {
      throw new ValdevraAiError('INVALID_CONFIG', 'createModelRouter received an invalid model adapter');
    }
  }
  const models = options.models;
  const rules = Array.isArray(options.rules) ? options.rules : [];
  const onFallback = typeof options.onFallback === 'function' ? options.onFallback : undefined;
  const byId = new Map(models.map((m) => [m.id, m]));
  const id = typeof options.id === 'string' && options.id.trim() ? options.id.trim() : 'valdevra-model-router';

  function mergeCapabilities(): AiModelCapabilities {
    return {
      streaming: models.some((m) => Boolean(getCaps(m).streaming)),
      toolCalling: models.some((m) => Boolean(getCaps(m).toolCalling)),
      structuredOutput: models.some((m) => Boolean(getCaps(m).structuredOutput)),
      vision: models.some((m) => Boolean(getCaps(m).vision)),
      audio: models.some((m) => Boolean(getCaps(m).audio)),
      reasoning: models.some((m) => Boolean(getCaps(m).reasoning)),
    };
  }

  function selectCandidates(request: AiModelRequest): AiModelAdapter[] {
    const ordered: AiModelAdapter[] = [];
    const seen = new Set<string>();

    const add = (adapter: AiModelAdapter | undefined) => {
      if (!adapter || seen.has(adapter.id)) return;
      seen.add(adapter.id);
      ordered.push(adapter);
    };

    for (const rule of rules) {
      if (!isPlainObject(rule) || typeof rule.when !== 'function' || !Array.isArray(rule.modelIds)) {
        continue;
      }
      if (rule.when(request)) {
        for (const modelId of rule.modelIds) {
          if (typeof modelId === 'string') add(byId.get(modelId));
        }
      }
    }
    for (const m of models) add(m);

    const compatible = ordered.filter((m) => supportsRequest(m, request));
    return compatible.length > 0 ? compatible : ordered;
  }

  return {
    id,
    provider: 'router',
    capabilities: mergeCapabilities(),

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
      if (!isPlainObject(request)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Model router request must be a plain object');
      }
      const candidates = selectCandidates(request);
      let lastErr: unknown;
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        try {
          return await candidate.generate({ ...request, model: candidate.id });
        } catch (err) {
          lastErr = err;
          if (request.signal?.aborted || (err instanceof ValdevraAiError && err.code === 'CANCELLED')) {
            throw err;
          }
          const next = candidates[i + 1];
          if (next) {
            onFallback?.({ fromModel: candidate.id, toModel: next.id, error: err });
          }
        }
      }
      throw lastErr instanceof Error
        ? lastErr
        : new ValdevraAiError('MODEL_ERROR', 'All routed model candidates failed', {
            cause: lastErr,
          });
    },

    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      if (!isPlainObject(request)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Model router request must be a plain object');
      }
      const candidates = selectCandidates(request);
      let lastErr: unknown;
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        let emitted = false;
        try {
          if (typeof candidate.generateStream === 'function') {
            for await (const chunk of candidate.generateStream({
              ...request,
              model: candidate.id,
            })) {
              emitted = true;
              yield chunk;
            }
          } else {
            const res = await candidate.generate({ ...request, model: candidate.id });
            emitted = true;
            yield { model: res.model, provider: res.provider, finalResponse: res };
          }
          return;
        } catch (err) {
          lastErr = err;
          if (
            emitted ||
            request.signal?.aborted ||
            (err instanceof ValdevraAiError && err.code === 'CANCELLED')
          ) {
            throw err;
          }
          const next = candidates[i + 1];
          if (next) {
            onFallback?.({ fromModel: candidate.id, toModel: next.id, error: err });
          }
        }
      }
      throw lastErr instanceof Error
        ? lastErr
        : new ValdevraAiError('MODEL_ERROR', 'All routed streaming model candidates failed', {
            cause: lastErr,
          });
    },
  };
}
