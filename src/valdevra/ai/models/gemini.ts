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

export interface GeminiModelOptions {
  model: string;
  id?: string;
  baseUrl?: string;
  apiKey?: ApiKeySource;
  headers?: Record<string, string>;
  capabilities?: Partial<AiModelCapabilities>;
  pricing?: AiModelPricing;
  fetch?: FetchLike;
}

function mapFinishReason(raw?: string | null): AiFinishReason {
  switch (raw) {
    case 'STOP':
      return 'stop';
    case 'MAX_TOKENS':
      return 'length';
    case 'SAFETY':
    case 'RECITATION':
    case 'BLOCKLIST':
    case 'PROHIBITED_CONTENT':
      return 'content_filter';
    default:
      return raw ? 'unknown' : 'stop';
  }
}

function mapMessagesToGemini(request: AiModelRequest): {
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }>;
} {
  const sysTexts: string[] = [];
  if (request.systemInstruction?.trim()) {
    sysTexts.push(request.systemInstruction);
  }
  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];

  for (const msg of request.messages) {
    const rawParts = Array.isArray(msg?.parts) ? msg.parts : [];
    if (msg?.role === 'system' || msg?.role === 'developer') {
      for (const p of rawParts) {
        if (p && typeof p === 'object' && p.type === 'text' && typeof p.text === 'string' && p.text.trim()) {
          sysTexts.push(p.text);
        }
      }
      continue;
    }

    const role: 'user' | 'model' = msg?.role === 'assistant' ? 'model' : 'user';
    const parts: Array<Record<string, unknown>> = [];

    for (const part of rawParts) {
      if (!part || typeof part !== 'object') continue;
      if (part.type === 'text' && typeof part.text === 'string' && part.text.length > 0) {
        parts.push({ text: part.text });
      } else if (
        part.type === 'inlineData' &&
        typeof part.mimeType === 'string' &&
        typeof part.dataBase64 === 'string'
      ) {
        parts.push({ inlineData: { mimeType: part.mimeType, data: part.dataBase64 } });
      } else if (
        part.type === 'fileData' &&
        typeof part.mimeType === 'string' &&
        typeof part.fileUri === 'string'
      ) {
        parts.push({ fileData: { mimeType: part.mimeType, fileUri: part.fileUri } });
      } else if (part.type === 'toolCall') {
        parts.push({ functionCall: { name: part.name, args: part.args } });
      } else if (part.type === 'toolResult') {
        parts.push({
          functionResponse: {
            name: part.name,
            response:
              part.output && typeof part.output === 'object' && !Array.isArray(part.output)
                ? part.output
                : { result: part.output },
          },
        });
      }
    }

    if (parts.length > 0) {
      contents.push({ role, parts });
    }
  }

  return {
    ...(sysTexts.length > 0
      ? { systemInstruction: { parts: sysTexts.map((text) => ({ text })) } }
      : {}),
    contents,
  };
}

function buildPayload(request: AiModelRequest): Record<string, unknown> {
  const mapped = mapMessagesToGemini(request);
  const payload: Record<string, unknown> = {
    ...(mapped.systemInstruction ? { systemInstruction: mapped.systemInstruction } : {}),
    contents: mapped.contents,
  };

  if (request.tools && request.tools.length > 0) {
    payload.tools = [
      {
        functionDeclarations: request.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parametersJsonSchema,
        })),
      },
    ];
  }

  if (request.toolChoice) {
    if (request.toolChoice === 'auto') {
      payload.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
    } else if (request.toolChoice === 'none') {
      payload.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
    } else if (request.toolChoice === 'required') {
      payload.toolConfig = { functionCallingConfig: { mode: 'ANY' } };
    } else {
      payload.toolConfig = {
        functionCallingConfig: {
          mode: 'ANY',
          allowedFunctionNames: [request.toolChoice.name],
        },
      };
    }
  }

  const cfg = request.config;
  if (cfg) {
    const gen: Record<string, unknown> = {};
    if (cfg.temperature !== undefined) gen.temperature = cfg.temperature;
    if (cfg.topP !== undefined) gen.topP = cfg.topP;
    if (cfg.topK !== undefined) gen.topK = cfg.topK;
    if (cfg.maxOutputTokens !== undefined) gen.maxOutputTokens = cfg.maxOutputTokens;
    if (cfg.stopSequences !== undefined) gen.stopSequences = cfg.stopSequences;
    if (cfg.seed !== undefined) gen.seed = cfg.seed;
    if (cfg.responseFormat?.type === 'json_object') {
      gen.responseMimeType = 'application/json';
    } else if (cfg.responseFormat?.type === 'json_schema') {
      gen.responseMimeType = 'application/json';
      gen.responseSchema = cfg.responseFormat.schema;
    }
    if (Object.keys(gen).length > 0) {
      payload.generationConfig = gen;
    }
  }

  return payload;
}

function mapUsage(raw: Record<string, unknown> | undefined, pricing?: AiModelPricing): AiUsage {
  const inputTokens = toFiniteTokenCount(raw?.promptTokenCount);
  const outputTokens = toFiniteTokenCount(raw?.candidatesTokenCount);
  const cachedInputTokens = toFiniteTokenCount(raw?.cachedContentTokenCount);
  const reasoningTokens = toFiniteTokenCount(raw?.thoughtsTokenCount);
  const totalTokens =
    raw?.totalTokenCount !== undefined
      ? toFiniteTokenCount(raw.totalTokenCount)
      : inputTokens + outputTokens + reasoningTokens;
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

function extractParts(rawParts: Array<Record<string, unknown>> | undefined): AiPart[] {
  const parts: AiPart[] = [];
  if (!Array.isArray(rawParts)) return parts;
  for (const part of rawParts) {
    if (!part || typeof part !== 'object' || Array.isArray(part)) continue;
    if (typeof part.text === 'string' && part.text.length > 0) {
      if (part.thought === true) {
        parts.push({ type: 'reasoning', text: part.text });
      } else {
        parts.push({ type: 'text', text: part.text });
      }
    } else if (part.functionCall && typeof part.functionCall === 'object' && !Array.isArray(part.functionCall)) {
      const fc = part.functionCall as { name?: unknown; args?: unknown };
      const name = typeof fc.name === 'string' && fc.name ? fc.name : 'unknown_tool';
      const args =
        fc.args && typeof fc.args === 'object' && !Array.isArray(fc.args)
          ? (fc.args as Record<string, unknown>)
          : {};
      parts.push({
        type: 'toolCall',
        callId: `call_${parts.length + 1}`,
        name,
        args,
      });
    }
  }
  return parts;
}

export function createGeminiModel(options: GeminiModelOptions): AiModelAdapter {
  const provider = 'gemini';
  const id = options.id ?? `gemini:${options.model}`;
  const baseUrl = normalizeModelBaseUrl(
    options.baseUrl,
    'https://generativelanguage.googleapis.com/v1beta',
    provider
  );
  const fetchFn: FetchLike = options.fetch ?? globalThis.fetch;

  async function postGemini(request: AiModelRequest, stream: boolean): Promise<Response> {
    const apiKey = await resolveApiKey(options.apiKey, provider, true);
    const endpoint = stream
      ? `${baseUrl}/models/${encodeURIComponent(options.model)}:streamGenerateContent?alt=sse`
      : `${baseUrl}/models/${encodeURIComponent(options.model)}:generateContent`;

    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: sanitizeModelHeaders(
        {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        options.headers,
        provider
      ),
      body: JSON.stringify(buildPayload(request)),
      signal: request.signal,
      redirect: 'manual',
    });
    await assertNotModelRedirect(res, provider);
    if (!res.ok) {
      const detail = await readHttpErrorDetail(res);
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `gemini generateContent error (${res.status}): ${detail}`,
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
      audio: true,
      reasoning: true,
      ...options.capabilities,
    },
    pricing: options.pricing,

    async generate(request: AiModelRequest): Promise<AiModelResponse> {
      const res = await postGemini(request, false);
      const json = await readSafeModelJson<{
        modelVersion?: string;
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<Record<string, unknown>> };
        }>;
        usageMetadata?: Record<string, unknown>;
      }>(res, provider);

      const candidate =
        Array.isArray(json.candidates) && json.candidates[0] && typeof json.candidates[0] === 'object'
          ? json.candidates[0]
          : undefined;
      const parts = extractParts(candidate?.content?.parts);
      const hasToolCalls = parts.some((p) => p.type === 'toolCall');
      const finishReason: AiFinishReason = hasToolCalls
        ? 'tool_calls'
        : mapFinishReason(typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined);
      const usageMetadata =
        json.usageMetadata && typeof json.usageMetadata === 'object' && !Array.isArray(json.usageMetadata)
          ? json.usageMetadata
          : undefined;

      const message: AiMessage = { role: 'assistant', parts };
      return {
        model: typeof json.modelVersion === 'string' && json.modelVersion ? json.modelVersion : options.model,
        provider,
        message,
        finishReason,
        usage: mapUsage(usageMetadata, options.pricing),
        raw: json,
      };
    },

    async *generateStream(request: AiModelRequest): AsyncIterable<AiModelStreamChunk> {
      const res = await postGemini(request, true);
      let modelName = options.model;
      let finishReason: AiFinishReason = 'stop';
      let usage = mapUsage(undefined, options.pricing);
      let textAccum = '';
      let reasoningAccum = '';
      const toolParts: AiPart[] = [];

      for await (const frame of parseSseStream(res.body, { signal: request.signal, stopOnDone: false })) {
        if (!frame.data.trim()) continue;
        let json: {
          modelVersion?: string;
          candidates?: Array<{
            finishReason?: string;
            content?: { parts?: Array<Record<string, unknown>> };
          }>;
          usageMetadata?: Record<string, unknown>;
        };
        try {
          json = sanitizeModelJson(JSON.parse(frame.data));
        } catch (err) {
          throw new ValdevraAiError(
            'MODEL_ERROR',
            `Malformed ${provider} SSE JSON frame: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        if (!json || typeof json !== 'object' || Array.isArray(json)) continue;
        if (typeof json.modelVersion === 'string' && json.modelVersion) modelName = json.modelVersion;
        if (json.usageMetadata && typeof json.usageMetadata === 'object' && !Array.isArray(json.usageMetadata)) {
          usage = mapUsage(json.usageMetadata, options.pricing);
        }

        const candidate =
          Array.isArray(json.candidates) &&
          json.candidates[0] &&
          typeof json.candidates[0] === 'object' &&
          !Array.isArray(json.candidates[0])
            ? json.candidates[0]
            : undefined;
        if (!candidate) continue;
        if (typeof candidate.finishReason === 'string' && candidate.finishReason) {
          finishReason = mapFinishReason(candidate.finishReason);
        }

        for (const p of extractParts(candidate?.content?.parts)) {
          if (p.type === 'text') {
            textAccum += p.text;
            yield { model: modelName, provider, deltaText: p.text };
          } else if (p.type === 'reasoning') {
            reasoningAccum += p.text;
            yield { model: modelName, provider, deltaReasoning: p.text };
          } else if (p.type === 'toolCall') {
            const idx = toolParts.length;
            const callId = `call_${idx + 1}`;
            const normalizedCall: AiPart = { ...p, callId };
            toolParts.push(normalizedCall);
            yield {
              model: modelName,
              provider,
              toolCallDelta: {
                index: idx,
                callId,
                name: p.name,
                argsChunk: JSON.stringify(p.args),
              },
            };
          }
        }
      }

      const finalParts: AiPart[] = [];
      if (reasoningAccum.length > 0) finalParts.push({ type: 'reasoning', text: reasoningAccum });
      if (textAccum.length > 0) finalParts.push({ type: 'text', text: textAccum });
      for (const toolPart of toolParts) finalParts.push(toolPart);

      yield {
        model: modelName,
        provider,
        finalResponse: {
          model: modelName,
          provider,
          message: { role: 'assistant', parts: finalParts },
          finishReason: toolParts.length > 0 ? 'tool_calls' : finishReason,
          usage,
        },
      };
    },
  };
}
