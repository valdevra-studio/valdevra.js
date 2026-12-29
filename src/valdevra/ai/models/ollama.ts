import { isPlainObject } from '../../runtimeInternals.ts';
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
  serializeModelRequestBody,
  serializeModelToolPayload,
  stringifySafeModelArgs,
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
  if (typeof request.systemInstruction === 'string' && request.systemInstruction.trim()) {
    out.push({ role: 'system', content: request.systemInstruction });
  }
  const rawMessages = Array.isArray(request.messages) ? request.messages : [];
  for (const msg of rawMessages) {
    if (!isPlainObject(msg)) continue;
    const rawParts = Array.isArray(msg.parts) ? msg.parts : [];
    const texts: string[] = [];
    const images: string[] = [];
    const toolCalls: Array<Record<string, unknown>> = [];

    for (const part of rawParts) {
      if (!isPlainObject(part)) continue;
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
          content:
            typeof part.output === 'string'
              ? part.output
              : serializeModelToolPayload(part.output, 'ollama', 'tool result output'),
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
  if (Array.isArray(request.tools) && request.tools.length > 0) {
    payload.tools = request.tools
      .filter((t) => isPlainObject(t))
      .map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parametersJsonSchema,
        },
      }));
  }
  const cfg = isPlainObject(request.config) ? request.config : undefined;
  if (cfg) {
    const opts: Record<string, unknown> = {};
    if (cfg.temperature !== undefined) opts.temperature = cfg.temperature;
    if (cfg.topP !== undefined) opts.top_p = cfg.topP;
    if (cfg.topK !== undefined) opts.top_k = cfg.topK;
    if (cfg.maxOutputTokens !== undefined) opts.num_predict = cfg.maxOutputTokens;
    if (Array.isArray(cfg.stopSequences) || typeof cfg.stopSequences === 'string') {
      opts.stop = cfg.stopSequences;
    }
    if (cfg.seed !== undefined) opts.seed = cfg.seed;
    if (Object.keys(opts).length > 0) payload.options = opts;

    const responseFormat = isPlainObject(cfg.responseFormat) ? cfg.responseFormat : undefined;
    if (responseFormat?.type === 'json_object') {
      payload.format = 'json';
    } else if (responseFormat?.type === 'json_schema') {
      payload.format = responseFormat.schema;
    }
  }
  return payload;
}

function mapUsage(raw: { prompt_eval_count?: unknown; eval_count?: unknown }): AiUsage {
  const safeRaw = isPlainObject(raw) ? raw : {};
  const inputTokens = toFiniteTokenCount(safeRaw.prompt_eval_count);
  const outputTokens = toFiniteTokenCount(safeRaw.eval_count);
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
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createOllamaModel options must be a plain object');
  }
  if (typeof options.model !== 'string' || !options.model.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createOllamaModel requires a non-empty model string');
  }
  if (options.fetch !== undefined && typeof options.fetch !== 'function') {
    throw new ValdevraAiError('INVALID_CONFIG', 'createOllamaModel fetch option must be a function');
  }
  const provider = 'ollama';
  const model = options.model;
  const id = typeof options.id === 'string' && options.id.trim() ? options.id.trim() : `ollama:${model}`;
  const baseUrl = normalizeModelBaseUrl(
    options.baseUrl,
    'http://localhost:11434',
    provider
  );
  const fetchFn: FetchLike = options.fetch ?? globalThis.fetch;
  const extraCaps = isPlainObject(options.capabilities) ? options.capabilities : {};

  async function postChat(request: AiModelRequest, stream: boolean): Promise<Response> {
    const body = serializeModelRequestBody(buildPayload(model, request, stream), provider);
    const res = await fetchFn(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: sanitizeModelHeaders(
        { 'content-type': 'application/json' },
        options.headers,
        provider
      ),
      body,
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
      ...extraCaps,
    },

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
      if (!isPlainObject(request)) {
        throw new ValdevraAiError('INVALID_CONFIG', `${provider} request must be a plain object`);
      }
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
      const msg = isPlainObject(json.message) ? json.message : undefined;
      if (typeof msg?.content === 'string' && msg.content.length > 0) {
        parts.push({ type: 'text', text: msg.content });
      }
      const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
      for (const tc of toolCalls) {
        if (!isPlainObject(tc)) continue;
        const fn = isPlainObject(tc.function) ? tc.function : undefined;
        parts.push({
          type: 'toolCall',
          callId: `call_${parts.length + 1}`,
          name: typeof fn?.name === 'string' && fn.name ? fn.name : 'unknown_tool',
          args: isPlainObject(fn?.arguments) ? fn.arguments : {},
        });
      }
      const finishReason: AiFinishReason = parts.some((p) => p.type === 'toolCall')
        ? 'tool_calls'
        : json.done_reason === 'length'
          ? 'length'
          : 'stop';

      const message: AiMessage = { role: 'assistant', parts };
      return {
        model: typeof json.model === 'string' && json.model ? json.model : model,
        provider,
        message,
        finishReason,
        usage: mapUsage(json),
        raw: json,
      };
    },

    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      if (!isPlainObject(request)) {
        throw new ValdevraAiError('INVALID_CONFIG', `${provider} request must be a plain object`);
      }
      const res = await postChat(request, true);
      let modelName = model;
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
        if (!isPlainObject(chunk)) continue;
        if (typeof chunk.model === 'string' && chunk.model) modelName = chunk.model;
        const msg = isPlainObject(chunk.message) ? chunk.message : undefined;
        if (typeof msg?.content === 'string' && msg.content.length > 0) {
          textAccum += msg.content;
          yield { model: modelName, provider, deltaText: msg.content };
        }
        if (Array.isArray(msg?.tool_calls)) {
          for (const tc of msg.tool_calls) {
            if (!isPlainObject(tc)) continue;
            const fn = isPlainObject(tc.function) ? tc.function : undefined;
            const fnName = typeof fn?.name === 'string' && fn.name ? fn.name : 'unknown_tool';
            const fnArgs = isPlainObject(fn?.arguments) ? fn.arguments : {};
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
                argsChunk: stringifySafeModelArgs(part.args),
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
