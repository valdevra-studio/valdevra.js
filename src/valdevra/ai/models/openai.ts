import {
  estimateModelCostUsd,
  type AiModelAdapter,
  type AiModelCapabilities,
  type AiModelPricing,
  type AiModelRequest,
  type AiModelResponse,
  type AiModelStreamChunk,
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
  resolveApiKey,
  sanitizeModelHeaders,
  toFiniteTokenCount,
  type ApiKeySource,
  type FetchLike,
} from './resilience.ts';
import { parseSseStream, sanitizeModelJson } from './sse.ts';

export interface OpenAiCompatibleModelOptions {
  model: string;
  id?: string;
  provider?: string;
  baseUrl?: string;
  apiKey?: ApiKeySource;
  requireApiKey?: boolean;
  organization?: string;
  headers?: Record<string, string>;
  capabilities?: Partial<AiModelCapabilities>;
  pricing?: AiModelPricing;
  fetch?: FetchLike;
}

function mapFinishReason(raw?: string | null): AiFinishReason {
  switch (raw) {
    case 'stop':
      return 'stop';
    case 'tool_calls':
    case 'function_call':
      return 'tool_calls';
    case 'length':
      return 'length';
    case 'content_filter':
      return 'content_filter';
    default:
      return raw ? 'unknown' : 'stop';
  }
}

function mapOpenAiMessages(request: AiModelRequest): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  if (request.systemInstruction?.trim()) {
    out.push({ role: 'system', content: request.systemInstruction });
  }

  for (const msg of request.messages) {
    const rawParts = Array.isArray(msg?.parts) ? msg.parts : [];
    const parts = rawParts.filter((p): p is AiPart => Boolean(p && typeof p === 'object'));
    const toolResults = parts.filter(
      (p): p is Extract<AiPart, { type: 'toolResult' }> => p.type === 'toolResult'
    );
    if (msg.role === 'tool' || toolResults.length > 0) {
      for (const tr of toolResults) {
        out.push({
          role: 'tool',
          tool_call_id: tr.callId,
          content: typeof tr.output === 'string' ? tr.output : JSON.stringify(tr.output ?? null),
        });
      }
      const nonToolParts = parts.filter((p) => p.type !== 'toolResult');
      if (nonToolParts.length === 0) continue;
    }

    const toolCalls = parts.filter(
      (p): p is Extract<AiPart, { type: 'toolCall' }> => p.type === 'toolCall'
    );
    const contentParts: Array<Record<string, unknown>> = [];
    for (const part of parts) {
      if (part.type === 'text') {
        contentParts.push({ type: 'text', text: part.text });
      } else if (part.type === 'inlineData' && typeof part.mimeType === 'string' && part.mimeType.startsWith('image/')) {
        contentParts.push({
          type: 'image_url',
          image_url: { url: `data:${part.mimeType};base64,${part.dataBase64}` },
        });
      } else if (part.type === 'fileData' && typeof part.mimeType === 'string' && part.mimeType.startsWith('image/')) {
        contentParts.push({
          type: 'image_url',
          image_url: { url: part.fileUri },
        });
      }
    }

    const textOnly =
      contentParts.length === 1 && contentParts[0].type === 'text'
        ? (contentParts[0].text as string)
        : contentParts.length === 0
          ? ''
          : contentParts;

    const record: Record<string, unknown> = {
      role: msg.role === 'developer' ? 'developer' : msg.role,
      content: textOnly,
    };
    if (msg.name) record.name = msg.name;
    if (toolCalls.length > 0) {
      record.tool_calls = toolCalls.map((tc) => ({
        id: tc.callId,
        type: 'function',
        function: {
          name: tc.name,
          arguments: JSON.stringify(tc.args),
        },
      }));
      if (record.content === '') record.content = null;
    }
    out.push(record);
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
    messages: mapOpenAiMessages(request),
    stream,
  };
  if (stream) {
    payload.stream_options = { include_usage: true };
  }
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
  if (request.toolChoice) {
    if (typeof request.toolChoice === 'string') {
      payload.tool_choice = request.toolChoice;
    } else {
      payload.tool_choice = {
        type: 'function',
        function: { name: request.toolChoice.name },
      };
    }
  }
  const cfg = request.config;
  if (cfg) {
    if (cfg.temperature !== undefined) payload.temperature = cfg.temperature;
    if (cfg.topP !== undefined) payload.top_p = cfg.topP;
    if (cfg.maxOutputTokens !== undefined) payload.max_tokens = cfg.maxOutputTokens;
    if (cfg.stopSequences !== undefined) payload.stop = cfg.stopSequences;
    if (cfg.seed !== undefined) payload.seed = cfg.seed;
    if (cfg.reasoningEffort !== undefined) payload.reasoning_effort = cfg.reasoningEffort;
    if (cfg.responseFormat?.type === 'json_object') {
      payload.response_format = { type: 'json_object' };
    } else if (cfg.responseFormat?.type === 'json_schema') {
      payload.response_format = {
        type: 'json_schema',
        json_schema: {
          name: cfg.responseFormat.name,
          schema: cfg.responseFormat.schema,
          strict: cfg.responseFormat.strict ?? true,
        },
      };
    }
  }
  return payload;
}

function safeParseJsonArgs(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  try {
    const parsed = sanitizeModelJson(JSON.parse(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch {
    return { _rawArguments: raw };
  }
}

function mapUsage(raw: Record<string, unknown> | undefined, pricing?: AiModelPricing): AiUsage {
  const inputTokens = toFiniteTokenCount(raw?.prompt_tokens);
  const outputTokens = toFiniteTokenCount(raw?.completion_tokens);
  const totalTokens = raw?.total_tokens !== undefined ? toFiniteTokenCount(raw.total_tokens) : inputTokens + outputTokens;
  const promptDetails = raw?.prompt_tokens_details as Record<string, unknown> | undefined;
  const completionDetails = raw?.completion_tokens_details as Record<string, unknown> | undefined;
  const cachedInputTokens = toFiniteTokenCount(promptDetails?.cached_tokens);
  const reasoningTokens = toFiniteTokenCount(completionDetails?.reasoning_tokens);

  const usage: AiUsage = {
    inputTokens,
    outputTokens,
    totalTokens,
    cachedInputTokens,
    reasoningTokens,
  };
  usage.estimatedCostUsd = estimateModelCostUsd(usage, pricing);
  return usage;
}

export function createOpenAiCompatibleModel(
  options: OpenAiCompatibleModelOptions
): AiModelAdapter {
  const provider = options.provider ?? 'openai';
  const id = options.id ?? `${provider}:${options.model}`;
  const baseUrl = normalizeModelBaseUrl(
    options.baseUrl,
    'https://api.openai.com/v1',
    provider
  );
  const fetchFn: FetchLike = options.fetch ?? globalThis.fetch;

  async function postChat(
    request: AiModelRequest,
    stream: boolean
  ): Promise<Response> {
    const apiKey = await resolveApiKey(
      options.apiKey,
      provider,
      options.requireApiKey ?? true
    );
    const headers = sanitizeModelHeaders(
      {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        ...(options.organization ? { 'openai-organization': options.organization } : {}),
      },
      options.headers,
      provider
    );

    const res = await fetchFn(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(buildPayload(options.model, request, stream)),
      signal: request.signal,
      redirect: 'manual',
    });
    await assertNotModelRedirect(res, provider);

    if (!res.ok) {
      const detail = await readHttpErrorDetail(res);
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `${provider} chat completion error (${res.status}): ${detail}`,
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
      reasoning: true,
      ...options.capabilities,
    },
    pricing: options.pricing,

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
      const res = await postChat(request, false);
      const json = await readSafeModelJson<{
        model?: string;
        choices?: Array<{
          finish_reason?: string | null;
          message?: {
            content?: string | null;
            reasoning_content?: string | null;
            tool_calls?: Array<{
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
        usage?: Record<string, unknown>;
      }>(res, provider);

      const choice = Array.isArray(json.choices) ? json.choices[0] : undefined;
      const msg = choice?.message;
      const parts: AiPart[] = [];
      if (typeof msg?.reasoning_content === 'string' && msg.reasoning_content.length > 0) {
        parts.push({ type: 'reasoning', text: msg.reasoning_content });
      }
      if (typeof msg?.content === 'string' && msg.content.length > 0) {
        parts.push({ type: 'text', text: msg.content });
      }
      const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
      for (const tc of toolCalls) {
        if (!tc || typeof tc !== 'object') continue;
        parts.push({
          type: 'toolCall',
          callId: typeof tc.id === 'string' && tc.id ? tc.id : `call_${parts.length + 1}`,
          name: typeof tc.function?.name === 'string' && tc.function.name ? tc.function.name : 'unknown_tool',
          args: safeParseJsonArgs(typeof tc.function?.arguments === 'string' ? tc.function.arguments : '{}'),
        });
      }

      const usage = mapUsage(json.usage, options.pricing);
      const message: AiMessage = {
        role: 'assistant',
        parts,
      };
      return {
        model: json.model ?? options.model,
        provider,
        message,
        finishReason: mapFinishReason(choice?.finish_reason),
        usage,
        raw: json,
      };
    },

    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      const res = await postChat(request, true);
      let modelName = options.model;
      let finishReason: AiFinishReason = 'stop';
      let usage = mapUsage(undefined, options.pricing);
      let fullText = '';
      let fullReasoning = '';
      const toolCalls = new Map<number, { callId: string; name: string; argsRaw: string }>();

      for await (const frame of parseSseStream(res.body, { signal: request.signal })) {
        if (!frame.data.trim()) continue;
        let parsed: {
          model?: string;
          usage?: Record<string, unknown>;
          choices?: Array<{
            finish_reason?: string | null;
            delta?: {
              content?: string | null;
              reasoning_content?: string | null;
              tool_calls?: Array<{
                index?: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }>;
            };
          }>;
        };
        try {
          parsed = sanitizeModelJson(JSON.parse(frame.data));
        } catch (err) {
          throw new ValdevraAiError(
            'MODEL_ERROR',
            `Malformed ${provider} SSE JSON frame: ${err instanceof Error ? err.message : String(err)}`
          );
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
        if (typeof parsed.model === 'string' && parsed.model) modelName = parsed.model;
        if (parsed.usage && typeof parsed.usage === 'object' && !Array.isArray(parsed.usage)) {
          usage = mapUsage(parsed.usage, options.pricing);
        }

        const choice = Array.isArray(parsed.choices) ? parsed.choices[0] : undefined;
        if (!choice || typeof choice !== 'object' || Array.isArray(choice)) continue;
        if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
          finishReason = mapFinishReason(choice.finish_reason);
        }
        const delta =
          choice.delta && typeof choice.delta === 'object' && !Array.isArray(choice.delta)
            ? choice.delta
            : undefined;
        if (typeof delta?.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
          fullReasoning += delta.reasoning_content;
          yield {
            model: modelName,
            provider,
            deltaReasoning: delta.reasoning_content,
          };
        }
        if (typeof delta?.content === 'string' && delta.content.length > 0) {
          fullText += delta.content;
          yield {
            model: modelName,
            provider,
            deltaText: delta.content,
          };
        }
        if (Array.isArray(delta?.tool_calls)) {
          for (const tc of delta.tool_calls) {
            if (!tc || typeof tc !== 'object' || Array.isArray(tc)) continue;
            const idx =
              typeof tc.index === 'number' && Number.isSafeInteger(tc.index) && tc.index >= 0
                ? tc.index
                : 0;
            const existing = toolCalls.get(idx) ?? {
              callId: `call_${idx + 1}`,
              name: '',
              argsRaw: '',
            };
            const callId = typeof tc.id === 'string' && tc.id ? tc.id : undefined;
            const fnName = typeof tc.function?.name === 'string' ? tc.function.name : undefined;
            const fnArgs =
              typeof tc.function?.arguments === 'string' ? tc.function.arguments : undefined;
            if (callId) existing.callId = callId;
            if (fnName) existing.name += fnName;
            if (fnArgs) existing.argsRaw += fnArgs;
            toolCalls.set(idx, existing);

            yield {
              model: modelName,
              provider,
              toolCallDelta: {
                index: idx,
                callId,
                name: fnName,
                argsChunk: fnArgs,
              },
            };
          }
        }
      }

      const parts: AiPart[] = [];
      if (fullReasoning.length > 0) parts.push({ type: 'reasoning', text: fullReasoning });
      if (fullText.length > 0) parts.push({ type: 'text', text: fullText });
      const orderedTools = [...toolCalls.entries()].sort((a, b) => a[0] - b[0]);
      for (const [, tc] of orderedTools) {
        parts.push({
          type: 'toolCall',
          callId: tc.callId,
          name: tc.name || 'unknown_tool',
          args: safeParseJsonArgs(tc.argsRaw),
        });
      }

      yield {
        model: modelName,
        provider,
        finalResponse: {
          model: modelName,
          provider,
          message: { role: 'assistant', parts },
          finishReason,
          usage,
        },
      };
    },
  };
}
