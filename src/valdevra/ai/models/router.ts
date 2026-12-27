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

function supportsRequest(adapter: AiModelAdapter, request: AiModelRequest): boolean {
  if ((request.tools?.length ?? 0) > 0 && !adapter.capabilities.toolCalling) {
    return false;
  }
  const hasVision = request.messages.some(
    (m) =>
      Array.isArray(m?.parts) &&
      m.parts.some(
        (p) =>
          Boolean(
            p &&
              typeof p === 'object' &&
              (p.type === 'inlineData' || p.type === 'fileData') &&
              typeof p.mimeType === 'string' &&
              p.mimeType.startsWith('image/')
          )
      )
  );
  if (hasVision && !adapter.capabilities.vision) {
    return false;
  }
  if (
    request.config?.responseFormat?.type === 'json_schema' &&
    !adapter.capabilities.structuredOutput
  ) {
    return false;
  }
  return true;
}

/**
 * Capability-aware multi-provider fallback router implementing AiModelAdapter.
 */
export function createModelRouter(options: CreateModelRouterOptions): AiModelAdapter {
  if (options.models.length === 0) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createModelRouter requires at least one model adapter');
  }
  const byId = new Map(options.models.map((m) => [m.id, m]));
  const id = options.id ?? 'valdevra-model-router';

  function mergeCapabilities(): AiModelCapabilities {
    return {
      streaming: options.models.some((m) => m.capabilities.streaming),
      toolCalling: options.models.some((m) => m.capabilities.toolCalling),
      structuredOutput: options.models.some((m) => m.capabilities.structuredOutput),
      vision: options.models.some((m) => m.capabilities.vision),
      audio: options.models.some((m) => m.capabilities.audio),
      reasoning: options.models.some((m) => m.capabilities.reasoning),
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

    for (const rule of options.rules ?? []) {
      if (rule.when(request)) {
        for (const modelId of rule.modelIds) add(byId.get(modelId));
      }
    }
    for (const m of options.models) add(m);

    const compatible = ordered.filter((m) => supportsRequest(m, request));
    return compatible.length > 0 ? compatible : ordered;
  }

  return {
    id,
    provider: 'router',
    capabilities: mergeCapabilities(),

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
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
            options.onFallback?.({ fromModel: candidate.id, toModel: next.id, error: err });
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
      const candidates = selectCandidates(request);
      let lastErr: unknown;
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        let emitted = false;
        try {
          if (candidate.generateStream) {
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
            options.onFallback?.({ fromModel: candidate.id, toModel: next.id, error: err });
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
