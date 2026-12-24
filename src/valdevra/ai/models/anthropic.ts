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
  type ApiKeySource,
  type FetchLike,
} from './resilience.ts';
import { parseSseStream, sanitizeModelJson } from './sse.ts';

export interface AnthropicModelOptions {
  model: string;
  id?: string;
  baseUrl?: string;
  apiKey?: ApiKeySource;
  anthropicVersion?: string;
  defaultMaxTokens?: number;
  headers?: Record<string, string>;
  capabilities?: Partial<AiModelCapabilities>;
  pricing?: AiModelPricing;
  fetch?: FetchLike;
}

function mapStopReason(raw?: string | null): AiFinishReason {
  switch (raw) {
    case 'end_turn':
    case 'stop_sequence':
      return 'stop';
    case 'tool_use':
      return 'tool_calls';
    case 'max_tokens':
      return 'length';
    case 'refusal':
      return 'content_filter';
    default:
      return raw ? 'unknown' : 'stop';
  }
}

function mapMessagesToAnthropic(request: AiModelRequest): {
  system?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }>;
} {
  const systemParts: string[] = [];
  if (request.systemInstruction?.trim()) {
    systemParts.push(request.systemInstruction);
  }
  const messages: Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }> = [];

  for (const msg of request.messages) {
    if (msg.role === 'system' || msg.role === 'developer') {
      for (const p of msg.parts) {
        if (p.type === 'text' && p.text.trim()) systemParts.push(p.text);
      }
      continue;
    }

    const role: 'user' | 'assistant' = msg.role === 'assistant' ? 'assistant' : 'user';
    const blocks: Array<Record<string, unknown>> = [];

    for (const part of msg.parts) {
      if (part.type === 'text' && part.text.length > 0) {
        blocks.push({ type: 'text', text: part.text });
      } else if (part.type === 'inlineData') {
        blocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: part.mimeType,
            data: part.dataBase64,
          },
        });
      } else if (part.type === 'toolCall') {
        blocks.push({
          type: 'tool_use',
          id: part.callId,
          name: part.name,
          input: part.args,
        });
      } else if (part.type === 'toolResult') {
        blocks.push({
          type: 'tool_result',
          tool_use_id: part.callId,
          content: typeof part.output === 'string' ? part.output : JSON.stringify(part.output ?? null),
          ...(part.isError ? { is_error: true } : {}),
        });
      }
    }

    if (blocks.length === 0) continue;
    const prev = messages[messages.length - 1];
    if (prev && prev.role === role) {
      prev.content.push(...blocks);
    } else {
      messages.push({ role, content: blocks });
    }
  }

  return {
    ...(systemParts.length > 0 ? { system: systemParts.join('\n\n') } : {}),
    messages,
  };
}

function toFiniteTokenCount(val: unknown): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function mapUsage(raw: Record<string, unknown> | undefined, pricing?: AiModelPricing): AiUsage {
  const inputTokens = toFiniteTokenCount(raw?.input_tokens);
  const outputTokens = toFiniteTokenCount(raw?.output_tokens);
  const cachedInputTokens = toFiniteTokenCount(raw?.cache_read_input_tokens);
  const usage: AiUsage = {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    cachedInputTokens,
    reasoningTokens: 0,
  };
  usage.estimatedCostUsd = estimateModelCostUsd(usage, pricing);
  return usage;
}

function buildPayload(
  options: AnthropicModelOptions,
  request: AiModelRequest,
  stream: boolean
): Record<string, unknown> {
  const mapped = mapMessagesToAnthropic(request);
  const cfg = request.config;
  const payload: Record<string, unknown> = {
    model: options.model,
    max_tokens: cfg?.maxOutputTokens ?? options.defaultMaxTokens ?? 4096,
    messages: mapped.messages,
    stream,
  };
  if (mapped.system) payload.system = mapped.system;
  if (cfg?.temperature !== undefined) payload.temperature = cfg.temperature;
  if (cfg?.topP !== undefined) payload.top_p = cfg.topP;
  if (cfg?.topK !== undefined) payload.top_k = cfg.topK;
  if (cfg?.stopSequences !== undefined) payload.stop_sequences = cfg.stopSequences;

  if (request.tools && request.tools.length > 0) {
    payload.tools = request.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parametersJsonSchema,
    }));
  }
  if (request.toolChoice) {
    if (request.toolChoice === 'auto') payload.tool_choice = { type: 'auto' };
    else if (request.toolChoice === 'required') payload.tool_choice = { type: 'any' };
    else if (request.toolChoice === 'none') payload.tool_choice = { type: 'none' };
    else payload.tool_choice = { type: 'tool', name: request.toolChoice.name };
  }
  return payload;
}

export function createAnthropicModel(options: AnthropicModelOptions): AiModelAdapter {
  const provider = 'anthropic';
  const id = options.id ?? `anthropic:${options.model}`;
  const baseUrl = normalizeModelBaseUrl(
    options.baseUrl,
    'https://api.anthropic.com/v1',
    provider
  );
  const version = options.anthropicVersion ?? '2023-06-01';
  const fetchFn: FetchLike = options.fetch ?? globalThis.fetch;

  async function postMessages(request: AiModelRequest, stream: boolean): Promise<Response> {
    const apiKey = await resolveApiKey(options.apiKey, provider, true);
    const res = await fetchFn(`${baseUrl}/messages`, {
      method: 'POST',
      headers: sanitizeModelHeaders(
        {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': version,
        },
        options.headers,
        provider
      ),
      body: JSON.stringify(buildPayload(options, request, stream)),
      signal: request.signal,
      redirect: 'manual',
    });
    await assertNotModelRedirect(res, provider);
    if (!res.ok) {
      const detail = await readHttpErrorDetail(res);
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `anthropic messages error (${res.status}): ${detail}`,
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
      structuredOutput: false,
      vision: true,
      reasoning: true,
      ...options.capabilities,
    },
    pricing: options.pricing,

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
      const res = await postMessages(request, false);
      const json = await readSafeModelJson<{
        model?: string;
        stop_reason?: string | null;
        content?: Array<{
          type: string;
          text?: string;
          thinking?: string;
          id?: string;
          name?: string;
          input?: Record<string, unknown>;
        }>;
        usage?: Record<string, unknown>;
      }>(res, provider);

      const parts: AiPart[] = [];
      for (const block of json.content ?? []) {
        if (block.type === 'text' && block.text) {
          parts.push({ type: 'text', text: block.text });
        } else if (block.type === 'thinking' && block.thinking) {
          parts.push({ type: 'reasoning', text: block.thinking });
        } else if (block.type === 'tool_use') {
          parts.push({
            type: 'toolCall',
            callId: block.id ?? `call_${parts.length + 1}`,
            name: block.name ?? 'unknown_tool',
            args: block.input ?? {},
          });
        }
      }

      const usage = mapUsage(json.usage, options.pricing);
      const message: AiMessage = { role: 'assistant', parts };
      return {
        model: json.model ?? options.model,
        provider,
        message,
        finishReason: mapStopReason(json.stop_reason),
        usage,
        raw: json,
      };
    },

    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      const res = await postMessages(request, true);
      let modelName = options.model;
      let finishReason: AiFinishReason = 'stop';
      let inputTokens = 0;
      let outputTokens = 0;
      let cachedInputTokens = 0;

      const blocks = new Map<
        number,
        | { type: 'text'; text: string }
        | { type: 'thinking'; text: string }
        | { type: 'tool_use'; callId: string; name: string; jsonRaw: string }
      >();

      for await (const frame of parseSseStream(res.body, { signal: request.signal, stopOnDone: false })) {
        if (!frame.data.trim()) continue;
        let ev: {
          type?: string;
          index?: number;
          message?: { model?: string; usage?: Record<string, unknown> };
          content_block?: { type: string; id?: string; name?: string; text?: string; thinking?: string };
          delta?: {
            type?: string;
            text?: string;
            thinking?: string;
            partial_json?: string;
            stop_reason?: string | null;
          };
          usage?: Record<string, unknown>;
        };
        try {
          ev = sanitizeModelJson(JSON.parse(frame.data));
        } catch (err) {
          throw new ValdevraAiError(
            'MODEL_ERROR',
            `Malformed ${provider} SSE JSON frame: ${err instanceof Error ? err.message : String(err)}`
          );
        }

        if (ev.type === 'message_start') {
          if (ev.message?.model) modelName = ev.message.model;
          inputTokens = Number(ev.message?.usage?.input_tokens ?? inputTokens);
          cachedInputTokens = Number(ev.message?.usage?.cache_read_input_tokens ?? cachedInputTokens);
        } else if (ev.type === 'content_block_start' && ev.index !== undefined && ev.content_block) {
          if (ev.content_block.type === 'text') {
            blocks.set(ev.index, { type: 'text', text: ev.content_block.text ?? '' });
          } else if (ev.content_block.type === 'thinking') {
            blocks.set(ev.index, { type: 'thinking', text: ev.content_block.thinking ?? '' });
          } else if (ev.content_block.type === 'tool_use') {
            blocks.set(ev.index, {
              type: 'tool_use',
              callId: ev.content_block.id ?? `call_${ev.index + 1}`,
              name: ev.content_block.name ?? 'unknown_tool',
              jsonRaw: '',
            });
            yield {
              model: modelName,
              provider,
              toolCallDelta: {
                index: ev.index,
                callId: ev.content_block.id,
                name: ev.content_block.name,
              },
            };
          }
        } else if (ev.type === 'content_block_delta' && ev.index !== undefined && ev.delta) {
          const blk = blocks.get(ev.index);
          if (ev.delta.type === 'text_delta' && ev.delta.text) {
            if (blk && blk.type === 'text') blk.text += ev.delta.text;
            yield { model: modelName, provider, deltaText: ev.delta.text };
          } else if (ev.delta.type === 'thinking_delta' && ev.delta.thinking) {
            if (blk && blk.type === 'thinking') blk.text += ev.delta.thinking;
            yield { model: modelName, provider, deltaReasoning: ev.delta.thinking };
          } else if (ev.delta.type === 'input_json_delta' && ev.delta.partial_json) {
            if (blk && blk.type === 'tool_use') blk.jsonRaw += ev.delta.partial_json;
            yield {
              model: modelName,
              provider,
              toolCallDelta: {
                index: ev.index,
                argsChunk: ev.delta.partial_json,
              },
            };
          }
        } else if (ev.type === 'message_delta') {
          if (ev.delta?.stop_reason) finishReason = mapStopReason(ev.delta.stop_reason);
          if (ev.usage?.output_tokens !== undefined) {
            outputTokens = Number(ev.usage.output_tokens);
          }
        }
      }

      const parts: AiPart[] = [];
      for (const [, blk] of [...blocks.entries()].sort((a, b) => a[0] - b[0])) {
        if (blk.type === 'text' && blk.text) parts.push({ type: 'text', text: blk.text });
        else if (blk.type === 'thinking' && blk.text) parts.push({ type: 'reasoning', text: blk.text });
        else if (blk.type === 'tool_use') {
          let args: Record<string, unknown> = {};
          if (blk.jsonRaw.trim()) {
            try {
              const parsed = sanitizeModelJson(JSON.parse(blk.jsonRaw));
              args =
                parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                  ? (parsed as Record<string, unknown>)
                  : { value: parsed };
            } catch {
              args = { _rawArguments: blk.jsonRaw };
            }
          }
          parts.push({ type: 'toolCall', callId: blk.callId, name: blk.name, args });
        }
      }

      const usage: AiUsage = {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        cachedInputTokens,
        reasoningTokens: 0,
      };
      usage.estimatedCostUsd = estimateModelCostUsd(usage, options.pricing);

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
