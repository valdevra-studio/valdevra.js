import type {
  AiModelAdapter,
  AiModelCapabilities,
  AiModelRequest,
  AiModelResponse,
  AiModelStreamChunk,
} from '../models.ts';
import {
  ValdevraAiError,
  type AiFinishReason,
  type AiMessage,
  type AiPart,
  type AiUsage,
} from '../types.ts';
import {
  assertNotModelRedirect,
  isRetryableHttpStatus,
  normalizeModelBaseUrl,
  readHttpErrorDetail,
  readSafeModelJson,
  sanitizeModelHeaders,
  toFiniteTokenCount,
  type FetchLike,
} from './resilience.ts';
import { parseNdjsonStream } from './sse.ts';

export interface OllamaModelOptions {
  model: string;
  id?: string;
  baseUrl?: string;
  headers?: Record<string, string>;
  capabilities?: Partial<AiModelCapabilities>;
  fetch?: FetchLike;
}

function mapOllamaMessages(request: AiModelRequest): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  if (request.systemInstruction?.trim()) {
    out.push({ role: 'system', content: request.systemInstruction });
  }
  for (const msg of request.messages) {
    const rawParts = Array.isArray(msg?.parts) ? msg.parts : [];
    const texts: string[] = [];
    const images: string[] = [];
    const toolCalls: Array<Record<string, unknown>> = [];

    for (const part of rawParts) {
      if (!part || typeof part !== 'object') continue;
      if (part.type === 'text' && typeof part.text === 'string') texts.push(part.text);
      else if (
        part.type === 'inlineData' &&
        typeof part.mimeType === 'string' &&
        part.mimeType.startsWith('image/') &&
        typeof part.dataBase64 === 'string'
      ) {
        images.push(part.dataBase64);
      } else if (part.type === 'toolCall') {
        toolCalls.push({
          function: { name: part.name, arguments: part.args },
        });
      } else if (part.type === 'toolResult') {
        out.push({
          role: 'tool',
          content: typeof part.output === 'string' ? part.output : JSON.stringify(part.output ?? null),
        });
      }
    }
    if (msg.role === 'tool' && texts.length === 0 && toolCalls.length === 0) continue;
    out.push({
      role: msg.role === 'developer' ? 'system' : msg.role,
      content: texts.join(''),
      ...(images.length > 0 ? { images } : {}),
      ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
    });
  }
  return out;
}

function buildPayload(
  modelName: string,
  request: AiModelRequest,
  stream: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: modelName,
    messages: mapOllamaMessages(request),
    stream,
  };
  if (request.tools && request.tools.length > 0) {
    payload.tools = request.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parametersJsonSchema,
      },
    }));
  }
  const cfg = request.config;
  if (cfg) {
    const opts: Record<string, unknown> = {};
    if (cfg.temperature !== undefined) opts.temperature = cfg.temperature;
    if (cfg.topP !== undefined) opts.top_p = cfg.topP;
    if (cfg.topK !== undefined) opts.top_k = cfg.topK;
    if (cfg.maxOutputTokens !== undefined) opts.num_predict = cfg.maxOutputTokens;
    if (cfg.stopSequences !== undefined) opts.stop = cfg.stopSequences;
    if (cfg.seed !== undefined) opts.seed = cfg.seed;
    if (Object.keys(opts).length > 0) payload.options = opts;

    if (cfg.responseFormat?.type === 'json_object') {
      payload.format = 'json';
    } else if (cfg.responseFormat?.type === 'json_schema') {
      payload.format = cfg.responseFormat.schema;
    }
  }
  return payload;
}

function mapUsage(raw: { prompt_eval_count?: unknown; eval_count?: unknown }): AiUsage {
  const inputTokens = toFiniteTokenCount(raw.prompt_eval_count);
  const outputTokens = toFiniteTokenCount(raw.eval_count);
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    cachedInputTokens: 0,
    reasoningTokens: 0,
    estimatedCostUsd: 0,
  };
}

export function createOllamaModel(options: OllamaModelOptions): AiModelAdapter {
  const provider = 'ollama';
  const id = options.id ?? `ollama:${options.model}`;
  const baseUrl = normalizeModelBaseUrl(
    options.baseUrl,
    'http://localhost:11434',
    provider
  );
  const fetchFn: FetchLike = options.fetch ?? globalThis.fetch;

  async function postChat(request: AiModelRequest, stream: boolean): Promise<Response> {
    const res = await fetchFn(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: sanitizeModelHeaders(
        { 'content-type': 'application/json' },
        options.headers,
        provider
      ),
      body: JSON.stringify(buildPayload(options.model, request, stream)),
      signal: request.signal,
      redirect: 'manual',
    });
    await assertNotModelRedirect(res, provider);
    if (!res.ok) {
      const detail = await readHttpErrorDetail(res);
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `ollama chat error (${res.status}): ${detail}`,
        { retryable: isRetryableHttpStatus(res.status) }
      );
    }
    return res;
  }

  return {
    id,
    provider,
    capabilities: {
      streaming: true,
      toolCalling: true,
      structuredOutput: true,
      vision: true,
      ...options.capabilities,
    },

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
      const res = await postChat(request, false);
      const json = await readSafeModelJson<{
        model?: string;
        done_reason?: string;
        message?: {
          content?: string;
          tool_calls?: Array<{ function?: { name?: string; arguments?: Record<string, unknown> } }>;
        };
        prompt_eval_count?: unknown;
        eval_count?: unknown;
      }>(res, provider);

      const parts: AiPart[] = [];
      if (typeof json.message?.content === 'string' && json.message.content.length > 0) {
        parts.push({ type: 'text', text: json.message.content });
      }
      const toolCalls = Array.isArray(json.message?.tool_calls) ? json.message.tool_calls : [];
      for (const tc of toolCalls) {
        if (!tc || typeof tc !== 'object') continue;
        parts.push({
          type: 'toolCall',
          callId: `call_${parts.length + 1}`,
          name: typeof tc.function?.name === 'string' && tc.function.name ? tc.function.name : 'unknown_tool',
          args:
            tc.function?.arguments && typeof tc.function.arguments === 'object' && !Array.isArray(tc.function.arguments)
              ? tc.function.arguments
              : {},
        });
      }
      const finishReason: AiFinishReason = parts.some((p) => p.type === 'toolCall')
        ? 'tool_calls'
        : json.done_reason === 'length'
          ? 'length'
          : 'stop';

      const message: AiMessage = { role: 'assistant', parts };
      return {
        model: json.model ?? options.model,
        provider,
        message,
        finishReason,
        usage: mapUsage(json),
        raw: json,
      };
    },

    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      const res = await postChat(request, true);
      let modelName = options.model;
      let textAccum = '';
      const toolParts: AiPart[] = [];
      let usage = mapUsage({});
      let finishReason: AiFinishReason = 'stop';

      for await (const chunk of parseNdjsonStream<{
        model?: string;
        done?: boolean;
        done_reason?: string;
        message?: {
          content?: string;
          tool_calls?: Array<{ function?: { name?: string; arguments?: Record<string, unknown> } }>;
        };
        prompt_eval_count?: number;
        eval_count?: number;
      }>(res.body, { signal: request.signal })) {
        if (!chunk || typeof chunk !== 'object' || Array.isArray(chunk)) continue;
        if (typeof chunk.model === 'string' && chunk.model) modelName = chunk.model;
        if (typeof chunk.message?.content === 'string' && chunk.message.content.length > 0) {
          textAccum += chunk.message.content;
          yield { model: modelName, provider, deltaText: chunk.message.content };
        }
        if (Array.isArray(chunk.message?.tool_calls)) {
          for (const tc of chunk.message.tool_calls) {
            if (!tc || typeof tc !== 'object' || Array.isArray(tc)) continue;
            const fnName =
              typeof tc.function?.name === 'string' && tc.function.name
                ? tc.function.name
                : 'unknown_tool';
            const fnArgs =
              tc.function?.arguments &&
              typeof tc.function.arguments === 'object' &&
              !Array.isArray(tc.function.arguments)
                ? tc.function.arguments
                : {};
            const part: Extract<AiPart, { type: 'toolCall' }> = {
              type: 'toolCall',
              callId: `call_${toolParts.length + 1}`,
              name: fnName,
              args: fnArgs,
            };
            const idx = toolParts.length;
            toolParts.push(part);
            yield {
              model: modelName,
              provider,
              toolCallDelta: {
                index: idx,
                callId: part.callId,
                name: part.name,
                argsChunk: JSON.stringify(part.args),
              },
            };
          }
        }
        if (chunk.done) {
          usage = mapUsage(chunk);
          if (toolParts.length > 0) finishReason = 'tool_calls';
          else if (chunk.done_reason === 'length') finishReason = 'length';
        }
      }

      const finalParts: AiPart[] = [];
      if (textAccum) finalParts.push({ type: 'text', text: textAccum });
      for (const toolPart of toolParts) finalParts.push(toolPart);

      yield {
        model: modelName,
        provider,
        finalResponse: {
          model: modelName,
          provider,
          message: { role: 'assistant', parts: finalParts },
          finishReason,
          usage,
        },
      };
    },
  };
}
