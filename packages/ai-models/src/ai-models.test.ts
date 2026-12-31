import test from 'node:test';
import assert from 'node:assert/strict';
import { v } from '../../core/src/index.ts';
import { createMockModel, createTextMessage, ValdevraAiError } from '../../ai-core/src/index.ts';
import {
  createAnthropicModel,
  createGeminiModel,
  createModelRouter,
  createOllamaModel,
  createOpenAiCompatibleModel,
  generateStructuredObject,
  parseNdjsonStream,
  parseSseStream,
  readHttpErrorDetail,
  sanitizeModelJson,
  wrapResilientModel,
} from './index.ts';
import { createOpenAiCompatibleModel as createOpenAiFromSubpath } from './openai.ts';
import { createAnthropicModel as createAnthropicFromSubpath } from './anthropic.ts';
import { createGeminiModel as createGeminiFromSubpath } from './gemini.ts';
import { createOllamaModel as createOllamaFromSubpath } from './ollama.ts';
import { createModelRouter as createRouterFromSubpath } from './router.ts';

function sseResponse(frames: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'content-type': 'text/event-stream' },
  });
}

test('@valdevra/ai-models: OpenAI-compatible generate, SSE tool call streaming & subpath export', async () => {
  assert.equal(createOpenAiFromSubpath, createOpenAiCompatibleModel);

  const seenBodies: Array<Record<string, unknown>> = [];
  const model = createOpenAiCompatibleModel({
    model: 'gpt-4o-mini',
    apiKey: 'sk-test-openai',
    pricing: { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
    async fetch(_url, init) {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      seenBodies.push(body);
      if (body.stream) {
        return sseResponse([
          'data: {"model":"gpt-4o-mini","choices":[{"delta":{"content":"Hello "}}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"lookup","arguments":"{\\"q\\":"}}]}}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"vwf\\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":20,"completion_tokens":10,"total_tokens":30}}\n\n',
          'data: [DONE]\n\n',
        ]);
      }
      return new Response(
        JSON.stringify({
          model: 'gpt-4o-mini',
          choices: [{ finish_reason: 'stop', message: { content: 'Sync reply' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  const syncRes = await model.generate({
    model: model.id,
    systemInstruction: 'Be concise',
    messages: [createTextMessage('user', 'Hi')],
  });
  assert.equal(syncRes.finishReason, 'stop');
  assert.equal(syncRes.usage.totalTokens, 15);
  assert.equal(seenBodies[0].stream, false);

  let streamedText = '';
  let finalRes;
  for await (const chunk of model.generateStream!({
    model: model.id,
    messages: [createTextMessage('user', 'Search vwf')],
    tools: [
      {
        name: 'lookup',
        description: 'Search docs',
        parametersJsonSchema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] },
      },
    ],
  })) {
    if (chunk.deltaText) streamedText += chunk.deltaText;
    if (chunk.finalResponse) finalRes = chunk.finalResponse;
  }

  assert.equal(streamedText, 'Hello ');
  assert.equal(finalRes?.finishReason, 'tool_calls');
  assert.equal(finalRes?.usage.totalTokens, 30);
  const tc = finalRes?.message.parts.find((p) => p.type === 'toolCall');
  assert.equal(tc?.type, 'toolCall');
  if (tc?.type === 'toolCall') {
    assert.equal(tc.name, 'lookup');
    assert.deepEqual(tc.args, { q: 'vwf' });
  }
});

test('@valdevra/ai-models: Anthropic Messages & SSE thinking/tool streaming', async () => {
  assert.equal(createAnthropicFromSubpath, createAnthropicModel);

  const model = createAnthropicModel({
    model: 'claude-sonnet-4-5',
    apiKey: () => 'ant-key',
    async fetch(_url, init) {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (body.stream) {
        return sseResponse([
          'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-sonnet-4-5","usage":{"input_tokens":18}}}\n\n',
          'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Plan..."}}\n\n',
          'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Done."}}\n\n',
          'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":7}}\n\n',
          'event: message_stop\ndata: {"type":"message_stop"}\n\n',
        ]);
      }
      return new Response(
        JSON.stringify({
          model: 'claude-sonnet-4-5',
          stop_reason: 'tool_use',
          content: [
            { type: 'tool_use', id: 'toolu_1', name: 'ping', input: { target: 'edge' } },
          ],
          usage: { input_tokens: 12, output_tokens: 8 },
        }),
        { status: 200 }
      );
    },
  });

  const toolRes = await model.generate({
    model: model.id,
    messages: [createTextMessage('user', 'Ping edge')],
  });
  assert.equal(toolRes.finishReason, 'tool_calls');

  let reasoning = '';
  let text = '';
  let finalRes;
  for await (const c of model.generateStream!({
    model: model.id,
    messages: [createTextMessage('user', 'Think and answer')],
  })) {
    if (c.deltaReasoning) reasoning += c.deltaReasoning;
    if (c.deltaText) text += c.deltaText;
    if (c.finalResponse) finalRes = c.finalResponse;
  }
  assert.equal(reasoning, 'Plan...');
  assert.equal(text, 'Done.');
  assert.equal(finalRes?.usage.totalTokens, 25);
});

test('@valdevra/ai-models: Gemini REST/SSE & Ollama NDJSON adapters', async () => {
  assert.equal(createGeminiFromSubpath, createGeminiModel);
  assert.equal(createOllamaFromSubpath, createOllamaModel);

  const gemini = createGeminiModel({
    model: 'gemini-2.5-flash',
    apiKey: 'gem-key',
    async fetch(url) {
      if (String(url).includes(':streamGenerateContent')) {
        return sseResponse([
          'data: {"modelVersion":"gemini-2.5-flash","candidates":[{"content":{"parts":[{"text":"Stream ","thought":false}]}}]}\n\n',
          'data: {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"OK"}]}}],"usageMetadata":{"promptTokenCount":9,"candidatesTokenCount":4,"thoughtsTokenCount":2,"totalTokenCount":15}}\n\n',
        ]);
      }
      return new Response(
        JSON.stringify({
          modelVersion: 'gemini-2.5-flash',
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [{ functionCall: { name: 'sum', args: { a: 2, b: 3 } } }],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 6, totalTokenCount: 16 },
        }),
        { status: 200 }
      );
    },
  });

  const gemSync = await gemini.generate({
    model: gemini.id,
    messages: [createTextMessage('user', 'Add 2+3')],
  });
  assert.equal(gemSync.finishReason, 'tool_calls');

  let gemStreamText = '';
  let gemFinal;
  for await (const c of gemini.generateStream!({
    model: gemini.id,
    messages: [createTextMessage('user', 'Say stream OK')],
  })) {
    if (c.deltaText) gemStreamText += c.deltaText;
    if (c.finalResponse) gemFinal = c.finalResponse;
  }
  assert.equal(gemStreamText, 'Stream OK');
  assert.equal(gemFinal?.usage.reasoningTokens, 2);

  const ollama = createOllamaModel({
    model: 'llama3.2',
    async fetch(_url, init) {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (body.stream) {
        return sseResponse([
          '{"model":"llama3.2","message":{"content":"Local "},"done":false}\n',
          '{"model":"llama3.2","message":{"content":"model"},"done":true,"prompt_eval_count":11,"eval_count":5}\n',
        ]);
      }
      return new Response(
        JSON.stringify({
          model: 'llama3.2',
          message: { content: 'Local sync' },
          prompt_eval_count: 5,
          eval_count: 3,
        }),
        { status: 200 }
      );
    },
  });

  let ollamaText = '';
  let ollamaFinal;
  for await (const c of ollama.generateStream!({
    model: ollama.id,
    messages: [createTextMessage('user', 'Hi local')],
  })) {
    if (c.deltaText) ollamaText += c.deltaText;
    if (c.finalResponse) ollamaFinal = c.finalResponse;
  }
  assert.equal(ollamaText, 'Local model');
  assert.equal(ollamaFinal?.usage.totalTokens, 16);
});

test('@valdevra/ai-models: Resilience retry, structured output repair, and capability-aware ModelRouter', async () => {
  assert.equal(createRouterFromSubpath, createModelRouter);

  let httpAttempts = 0;
  const flakyOpenAi = createOpenAiCompatibleModel({
    model: 'gpt-4.1-mini',
    apiKey: 'sk-flaky',
    async fetch() {
      httpAttempts += 1;
      if (httpAttempts === 1) {
        return new Response('rate limited', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { content: 'Recovered!' } }],
          usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
        }),
        { status: 200 }
      );
    },
  });

  let retries = 0;
  let observedTokens = 0;
  const resilient = wrapResilientModel(flakyOpenAi, {
    maxRetries: 2,
    baseDelayMs: 5,
    onRetry: () => {
      retries += 1;
    },
    onUsage: (u) => {
      observedTokens += u.totalTokens;
    },
  });

  const recovered = await resilient.generate({
    model: resilient.id,
    messages: [createTextMessage('user', 'Retry me')],
  });
  assert.equal(retries, 1);
  assert.equal(observedTokens, 6);
  assert.equal(recovered.message.parts[0]?.type === 'text' ? recovered.message.parts[0].text : '', 'Recovered!');

  // Structured object output with schema validation + repair attempt
  const jsonModel = createMockModel({
    id: 'json-repair-mock',
    responses: [
      'not-valid-json',
      '```json\n{"title":"Valdevra Pro","score":99}\n```',
    ],
  });
  const StructuredSchema = v.object({
    title: v.string().min(2),
    score: v.number().int().min(0).max(100),
  });
  const structured = await generateStructuredObject({
    model: jsonModel,
    schema: StructuredSchema,
    maxRepairAttempts: 1,
    request: {
      messages: [createTextMessage('user', 'Rate Valdevra')],
    },
  });
  assert.deepEqual(structured.data, { title: 'Valdevra Pro', score: 99 });

  // Router capability filtering & error fallback
  const noToolsModel = createMockModel({
    id: 'text-only',
    capabilities: { toolCalling: false, structuredOutput: false },
    responses: ['No tools'],
  });
  const brokenToolModel = {
    ...createMockModel({ id: 'tool-primary', capabilities: { toolCalling: true } }),
    async generate(): Promise<never> {
      throw new ValdevraAiError('MODEL_ERROR', 'Primary overloaded', { retryable: true });
    },
  };
  const backupToolModel = createMockModel({
    id: 'tool-backup',
    capabilities: { toolCalling: true },
    responses: ['Backup tool model answered'],
  });

  const fallbacks: string[] = [];
  const router = createModelRouter({
    models: [noToolsModel, brokenToolModel, backupToolModel],
    onFallback: (f) => fallbacks.push(`${f.fromModel}->${f.toModel}`),
  });

  const routed = await router.generate({
    model: router.id,
    messages: [createTextMessage('user', 'Use tool')],
    tools: [
      {
        name: 't1',
        description: 'Test tool',
        parametersJsonSchema: { type: 'object', properties: {} },
      },
    ],
  });
  assert.equal(routed.model, 'tool-backup');
  assert.deepEqual(fallbacks, ['tool-primary->tool-backup']);
});

test('@valdevra/ai-models: Gemini generateStream assigns unique monotonic callIds across SSE toolCall frames', async () => {
  const gemini = createGeminiModel({
    model: 'gemini-2.5-flash',
    apiKey: 'gm-test-key',
    async fetch() {
      return sseResponse([
        'data: {"modelVersion":"gemini-2.5-flash","candidates":[{"content":{"parts":[{"functionCall":{"name":"weather","args":{"city":"Paris"}}}]}}]}\n\n',
        'data: {"candidates":[{"finishReason":"STOP","content":{"parts":[{"functionCall":{"name":"time","args":{"tz":"CET"}}}]}}]}\n\n',
      ]);
    },
  });

  const deltas: Array<{ index: number; callId?: string; name?: string }> = [];
  let finalResp;
  for await (const c of gemini.generateStream!({
    model: gemini.id,
    messages: [createTextMessage('user', 'Check Paris weather and time')],
  })) {
    if (c.toolCallDelta) deltas.push(c.toolCallDelta);
    if (c.finalResponse) finalResp = c.finalResponse;
  }

  assert.equal(deltas.length, 2);
  assert.equal(deltas[0]?.callId, 'call_1');
  assert.equal(deltas[1]?.callId, 'call_2');
  const toolCalls = finalResp?.message.parts.filter((p) => p.type === 'toolCall') ?? [];
  assert.equal(toolCalls.length, 2);
  assert.equal(toolCalls[0]?.type === 'toolCall' ? toolCalls[0].callId : '', 'call_1');
  assert.equal(toolCalls[1]?.type === 'toolCall' ? toolCalls[1].callId : '', 'call_2');
});

test('@valdevra/ai-models Phase 58: NaN/Infinity resilience normalization and bounded SSE/NDJSON stream caps', async () => {
  // 1. wrapResilientModel normalizes NaN/Infinity options cleanly
  let tries = 0;
  const flakyModel = createMockModel({
    id: 'resilient-nan-mock',
    responses: [
      () => {
        tries += 1;
        if (tries === 1) {
          throw new ValdevraAiError('MODEL_ERROR', 'Transient failure', { retryable: true });
        }
        return {
          model: 'resilient-nan-mock',
          provider: 'mock',
          finishReason: 'stop',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          message: createTextMessage('assistant', 'Recovered after NaN config'),
        };
      },
    ],
  });
  const wrapped = wrapResilientModel(flakyModel, {
    maxRetries: Number.NaN,
    baseDelayMs: 1,
    maxDelayMs: Number.POSITIVE_INFINITY,
  });
  const res = await wrapped.generate({
    model: wrapped.id,
    messages: [createTextMessage('user', 'hi')],
  });
  assert.equal(tries, 2);
  assert.equal(res.message.parts[0]?.type === 'text' ? res.message.parts[0].text : '', 'Recovered after NaN config');

  // 2. generateStructuredObject normalizes NaN maxRepairAttempts to default 1
  const repairModel = createMockModel({
    id: 'structured-nan-mock',
    responses: ['{bad', '{"name":"Valid"}'],
  });
  const SchemaOut = v.object({ name: v.string() });
  const repaired = await generateStructuredObject({
    model: repairModel,
    schema: SchemaOut,
    maxRepairAttempts: Number.NaN,
    request: { messages: [createTextMessage('user', 'go')] },
  });
  assert.equal(repaired.data.name, 'Valid');

  // 3. parseSseStream parses trailing EOF event/data without trailing blank line and enforces maxBufferBytes
  const trailingSse = sseResponse(['event: final\ndata: {"done":true}']);
  const trailingFrames = [];
  for await (const frame of parseSseStream(trailingSse.body)) {
    trailingFrames.push(frame);
  }
  assert.deepEqual(trailingFrames, [{ event: 'final', data: '{"done":true}' }]);

  const oversizedSse = sseResponse(['data: ' + 'x'.repeat(80)]);
  await assert.rejects(
    async () => {
      for await (const _frame of parseSseStream(oversizedSse.body, { maxBufferBytes: 32 })) {
        // drain
      }
    },
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'MODEL_ERROR'
  );

  // 4. parseNdjsonStream enforces maxBufferBytes
  const oversizedNdjson = sseResponse(['{"text":"' + 'y'.repeat(80) + '"}']);
  await assert.rejects(
    async () => {
      for await (const _item of parseNdjsonStream(oversizedNdjson.body, { maxBufferBytes: 32 })) {
        // drain
      }
    },
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'MODEL_ERROR'
  );
});

test('@valdevra/ai-models Phase 72: NDJSON per-line maxBufferBytes and model JSON sanitization across structured/tool outputs', async () => {
  // 1. Single oversized NDJSON line terminated by newline is rejected before JSON.parse
  const oversizedLine = sseResponse(['{"text":"' + 'z'.repeat(80) + '"}\n']);
  await assert.rejects(
    async () => {
      for await (const _item of parseNdjsonStream(oversizedLine.body, { maxBufferBytes: 32 })) {
        // drain
      }
    },
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'MODEL_ERROR'
  );

  // 2. NDJSON items strip __proto__/constructor keys
  const protoNdjson = sseResponse([
    '{"ok":true,"__proto__":{"polluted":1},"nested":{"constructor":"x","v":2}}\n',
  ]);
  const items: Record<string, unknown>[] = [];
  for await (const item of parseNdjsonStream<Record<string, unknown>>(protoNdjson.body)) {
    items.push(item);
  }
  assert.equal(items.length, 1);
  assert.equal(items[0].ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(items[0], '__proto__'), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(items[0].nested as Record<string, unknown>, 'constructor'),
    false
  );
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 3. generateStructuredObject strips prototype-polluting keys
  const protoStructModel = createMockModel({
    id: 'mock-proto-struct',
    capabilities: { structuredOutput: true },
    responses: ['{"name":"Ada","__proto__":{"polluted":2},"constructor":"bad"}'],
  });
  const structOut = await generateStructuredObject({
    model: protoStructModel,
    schema: v.object({ name: v.string() }),
    request: { messages: [createTextMessage('user', 'go')] },
  });
  assert.equal(structOut.data.name, 'Ada');
  assert.equal(Object.prototype.hasOwnProperty.call(structOut.data, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  // 4. OpenAI tool_call arguments strip __proto__
  const openAiModel = createOpenAiCompatibleModel({
    model: 'gpt-test',
    apiKey: 'test-key',
    fetch: async () =>
      new Response(
        JSON.stringify({
          model: 'gpt-test',
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'tc_1',
                    type: 'function',
                    function: {
                      name: 'probe',
                      arguments: '{"safe":"yes","__proto__":{"polluted":3}}',
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const openAiRes = await openAiModel.generate({ model: 'gpt-test', messages: [createTextMessage('user', 'hi')] });
  const openAiCall = openAiRes.message.parts.find((p) => p.type === 'toolCall');
  assert.ok(openAiCall && openAiCall.type === 'toolCall');
  assert.equal(openAiCall.args.safe, 'yes');
  assert.equal(Object.prototype.hasOwnProperty.call(openAiCall.args, '__proto__'), false);

  // 5. Anthropic streamed tool_use strips __proto__ and wraps non-object JSON args as { value }
  const anthropicModel = createAnthropicModel({
    model: 'claude-test',
    apiKey: 'test-key',
    fetch: async () =>
      sseResponse([
        'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-test","usage":{"input_tokens":2}}}\n\n',
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"tu_1","name":"arr_tool"}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"[1,2]"}}\n\n',
        'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"tu_2","name":"obj_tool"}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"ok\\":1,\\"__proto__\\":{\\"polluted\\":4}}"}}\n\n',
        'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":3}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n',
      ]),
  });
  let streamedParts: typeof openAiRes.message.parts = [];
  for await (const chunk of anthropicModel.generateStream!({ model: 'claude-test', messages: [createTextMessage('user', 'hi')] })) {
    if (chunk.finalResponse) streamedParts = chunk.finalResponse.message.parts;
  }
  const arrCall = streamedParts.find((p) => p.type === 'toolCall' && p.name === 'arr_tool');
  const objCall = streamedParts.find((p) => p.type === 'toolCall' && p.name === 'obj_tool');
  assert.ok(arrCall && arrCall.type === 'toolCall');
  assert.deepEqual(arrCall.args, { value: [1, 2] });
  assert.ok(objCall && objCall.type === 'toolCall');
  assert.equal(objCall.args.ok, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(objCall.args, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('@valdevra/ai-models ADR-091: sanitizeModelJson cycle guard, malformed NDJSON error, bounded HTTP error read & sleep clamp', async () => {
  // 1. Cycle rejection + shared non-cyclic DAG allowed
  const cyclic: Record<string, unknown> = { ok: true };
  cyclic.self = cyclic;
  assert.throws(
    () => sanitizeModelJson(cyclic),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'MODEL_ERROR'
  );
  const shared = { v: 1 };
  assert.deepEqual(sanitizeModelJson({ a: shared, b: shared }), { a: { v: 1 }, b: { v: 1 } });

  // 2. Malformed NDJSON line emits typed MODEL_ERROR
  const badNdjsonStream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode('{not-valid-json\n'));
      ctrl.close();
    },
  });
  await assert.rejects(
    async () => {
      for await (const _chunk of parseNdjsonStream(badNdjsonStream)) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /malformed ndjson/i.test(err.message)
  );

  // 3. readHttpErrorDetail stops reading after 64KB and truncates to 500 chars
  let chunksPulled = 0;
  const bigErrBody = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      chunksPulled += 1;
      ctrl.enqueue(new Uint8Array(32 * 1024).fill(65));
      if (chunksPulled >= 10) ctrl.close();
    },
  });
  const detail = await readHttpErrorDetail(new Response(bigErrBody, { status: 500 }));
  assert.equal(detail.length, 503);
  assert.ok(chunksPulled <= 3, `Expected bounded read <=3 chunks, got ${chunksPulled}`);

  // 4. wrapResilientModel clamps huge baseDelayMs instead of overflowing to 1ms
  let calls = 0;
  const abortCtrl = new AbortController();
  const timer = setTimeout(() => abortCtrl.abort(), 25);
  const flaky = wrapResilientModel(
    {
      id: 'flaky-91',
      provider: 'mock',
      capabilities: { streaming: false, toolCalling: false, structuredOutput: false, vision: false },
      async generate() {
        calls += 1;
        throw new ValdevraAiError('MODEL_ERROR', 'transient', { retryable: true });
      },
    },
    { maxRetries: 2, baseDelayMs: 1e12, maxDelayMs: 1e12 }
  );
  await assert.rejects(
    () => flaky.generate({ model: 'flaky-91', messages: [createTextMessage('user', 'hi')], signal: abortCtrl.signal }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'CANCELLED'
  );
  clearTimeout(timer);
  assert.equal(calls, 1);
});

test('@valdevra/ai-models ADR-139: malformed SSE JSON throws typed MODEL_ERROR and non-finite usage counts clamp to 0', async () => {
  const req = { model: 'test-model', messages: [createTextMessage('user', 'hi')] };

  const openAiBadSse = createOpenAiCompatibleModel({
    model: 'gpt-4o-mini',
    apiKey: 'sk-test',
    async fetch() {
      return sseResponse(['data: {bad-json\n\n']);
    },
  });
  await assert.rejects(
    async () => {
      for await (const _chunk of openAiBadSse.generateStream!(req)) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /malformed .* sse json/i.test(err.message)
  );

  const anthropicBadSse = createAnthropicModel({
    model: 'claude-sonnet-4-5',
    apiKey: 'ant-test',
    async fetch() {
      return sseResponse(['data: {bad-json\n\n']);
    },
  });
  await assert.rejects(
    async () => {
      for await (const _chunk of anthropicBadSse.generateStream!(req)) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /malformed .* sse json/i.test(err.message)
  );

  const geminiBadSse = createGeminiModel({
    model: 'gemini-2.5-flash',
    apiKey: 'gem-test',
    async fetch() {
      return sseResponse(['data: {bad-json\n\n']);
    },
  });
  await assert.rejects(
    async () => {
      for await (const _chunk of geminiBadSse.generateStream!(req)) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /malformed .* sse json/i.test(err.message)
  );

  const openAiBadUsage = createOpenAiCompatibleModel({
    model: 'gpt-4o-mini',
    apiKey: 'sk-test',
    async fetch() {
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
          usage: {
            prompt_tokens: 'oops',
            completion_tokens: -5,
            total_tokens: null,
            prompt_tokens_details: { cached_tokens: 'NaN' },
            completion_tokens_details: { reasoning_tokens: -1 },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const oRes = await openAiBadUsage.generate(req);
  assert.equal(oRes.usage.inputTokens, 0);
  assert.equal(oRes.usage.outputTokens, 0);
  assert.equal(oRes.usage.totalTokens, 0);
  assert.equal(oRes.usage.cachedInputTokens, 0);
  assert.equal(oRes.usage.reasoningTokens, 0);

  const anthropicBadUsage = createAnthropicModel({
    model: 'claude-sonnet-4-5',
    apiKey: 'ant-test',
    async fetch() {
      return new Response(
        JSON.stringify({
          content: [{ type: 'text', text: 'ok' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 'bad', output_tokens: -2, cache_read_input_tokens: null },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const aRes = await anthropicBadUsage.generate(req);
  assert.equal(aRes.usage.inputTokens, 0);
  assert.equal(aRes.usage.outputTokens, 0);
  assert.equal(aRes.usage.totalTokens, 0);
  assert.equal(aRes.usage.cachedInputTokens, 0);

  const geminiBadUsage = createGeminiModel({
    model: 'gemini-2.5-flash',
    apiKey: 'gem-test',
    async fetch() {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
          usageMetadata: {
            promptTokenCount: 'bad',
            candidatesTokenCount: -3,
            cachedContentTokenCount: null,
            thoughtsTokenCount: 'oops',
            totalTokenCount: -1,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const gRes = await geminiBadUsage.generate(req);
  assert.equal(gRes.usage.inputTokens, 0);
  assert.equal(gRes.usage.outputTokens, 0);
  assert.equal(gRes.usage.totalTokens, 0);
  assert.equal(gRes.usage.cachedInputTokens, 0);
  assert.equal(gRes.usage.reasoningTokens, 0);
});

test('@valdevra/ai-models ADR-140: Ollama JSON sanitization/usage clamp, router abort stop, and resilience onRetry abort guard', async () => {
  const req = { model: 'test-model', messages: [createTextMessage('user', 'hi')] };

  // 1. Ollama malformed JSON throws typed MODEL_ERROR
  const ollamaBadJson = createOllamaModel({
    model: 'llama3.2',
    async fetch() {
      return new Response('{bad-json', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  await assert.rejects(
    () => ollamaBadJson.generate(req),
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /malformed ollama json/i.test(err.message)
  );

  // 2. Ollama strips unsafe keys and clamps non-finite/negative usage counts to 0
  const ollamaSanitize = createOllamaModel({
    model: 'llama3.2',
    async fetch() {
      return new Response(
        '{"model":"llama3.2","message":{"content":"ok"},"__proto__":{"polluted":true},"prompt_eval_count":"bad","eval_count":-4}',
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const oRes = await ollamaSanitize.generate(req);
  assert.equal(oRes.usage.inputTokens, 0);
  assert.equal(oRes.usage.outputTokens, 0);
  assert.equal(oRes.usage.totalTokens, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(oRes.raw as object, '__proto__'), false);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);

  // 3. ModelRouter stops falling back when request.signal is aborted even on non-CANCELLED errors
  const abortCtrl = new AbortController();
  let secondaryCalls = 0;
  let fallbackEvents = 0;
  const router = createModelRouter({
    models: [
      {
        id: 'primary',
        provider: 'mock',
        capabilities: { streaming: true, toolCalling: false, structuredOutput: false, vision: false },
        async generate() {
          abortCtrl.abort();
          throw new DOMException('Aborted', 'AbortError');
        },
        async *generateStream() {
          abortCtrl.abort();
          throw new DOMException('Aborted', 'AbortError');
        },
      },
      {
        id: 'secondary',
        provider: 'mock',
        capabilities: { streaming: true, toolCalling: false, structuredOutput: false, vision: false },
        async generate() {
          secondaryCalls += 1;
          return {
            model: 'secondary',
            provider: 'mock',
            message: createTextMessage('assistant', 'should-not-run'),
            finishReason: 'stop',
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cachedInputTokens: 0, reasoningTokens: 0, estimatedCostUsd: 0 },
          };
        },
      },
    ],
    onFallback: () => {
      fallbackEvents += 1;
    },
  });
  await assert.rejects(() => router.generate({ ...req, signal: abortCtrl.signal }));
  assert.equal(secondaryCalls, 0);
  assert.equal(fallbackEvents, 0);

  const streamAbort = new AbortController();
  const streamRouter = createModelRouter({
    models: [
      {
        id: 's-primary',
        provider: 'mock',
        capabilities: { streaming: true, toolCalling: false, structuredOutput: false, vision: false },
        async generate() {
          throw new Error('unused');
        },
        async *generateStream() {
          streamAbort.abort();
          throw new DOMException('Aborted', 'AbortError');
        },
      },
      {
        id: 's-secondary',
        provider: 'mock',
        capabilities: { streaming: true, toolCalling: false, structuredOutput: false, vision: false },
        async generate() {
          secondaryCalls += 1;
          throw new Error('should-not-run');
        },
      },
    ],
  });
  await assert.rejects(async () => {
    for await (const _chunk of streamRouter.generateStream!({ ...req, signal: streamAbort.signal })) {
      // consume
    }
  });
  assert.equal(secondaryCalls, 0);

  // 4. wrapResilientModel skips onRetry when signal is already aborted
  const retryAbort = new AbortController();
  let retryCallbacks = 0;
  const resilient = wrapResilientModel(
    {
      id: 'resilient-abort',
      provider: 'mock',
      capabilities: { streaming: true, toolCalling: false, structuredOutput: false, vision: false },
      async generate() {
        retryAbort.abort();
        throw new TypeError('network aborted');
      },
      async *generateStream() {
        retryAbort.abort();
        throw new TypeError('network aborted');
      },
    },
    {
      maxRetries: 2,
      baseDelayMs: 5,
      onRetry: () => {
        retryCallbacks += 1;
      },
    }
  );
  await assert.rejects(
    () => resilient.generate({ ...req, signal: retryAbort.signal }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'CANCELLED'
  );
  assert.equal(retryCallbacks, 0);
  await assert.rejects(
    async () => {
      for await (const _chunk of resilient.generateStream!({ ...req, signal: retryAbort.signal })) {
        // consume
      }
    },
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'CANCELLED'
  );
  assert.equal(retryCallbacks, 0);
});

test('@valdevra/ai-models ADR-198: sanitizeModelJson rejects nesting depth > 32 instead of returning raw objects', () => {
  let deep: Record<string, unknown> = { ok: true };
  for (let i = 0; i < 36; i++) {
    deep = { nested: deep };
  }
  assert.throws(
    () => sanitizeModelJson(deep),
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /nesting depth/i.test(err.message)
  );
});

test('@valdevra/ai-models ADR-230: resolveApiKey rejects untrimmed ASCII control characters in provider keys', async () => {
  const { resolveApiKey } = await import('../../../src/valdevra/ai/models/resilience.ts');
  await assert.rejects(
    () => resolveApiKey('sk-test\r\n', 'openai'),
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'INVALID_CONFIG' &&
      /control characters/i.test(err.message)
  );
  const gemini = createGeminiModel({
    model: 'gemini-2.0-flash',
    apiKey: () => 'AIza-bad\x0bkey',
    fetch: async () => new Response('unexpected', { status: 200 }),
  });
  await assert.rejects(
    () => gemini.generate({ model: 'gemini-2.0-flash', messages: [createTextMessage('user', 'hi')] }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
  const anthropic = createAnthropicModel({
    model: 'claude-3-5-sonnet-latest',
    apiKey: 'sk-ant\tbad',
    fetch: async () => new Response('unexpected', { status: 200 }),
  });
  await assert.rejects(
    () => anthropic.generate({ model: 'claude-3-5-sonnet-latest', messages: [createTextMessage('user', 'hi')] }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
});

test('@valdevra/ai-models ADR-231: model adapters validate baseUrl and sanitize custom headers', async () => {
  assert.throws(
    () =>
      createOpenAiCompatibleModel({
        model: 'gpt-4o-mini',
        apiKey: 'sk-ok',
        baseUrl: 'https://user:pass@api.openai.com/v1',
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
  assert.throws(
    () =>
      createOllamaModel({
        model: 'llama3.2',
        baseUrl: 'http://localhost:11434\r\n',
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
  assert.throws(
    () =>
      createGeminiModel({
        model: 'gemini-2.0-flash',
        apiKey: 'AIza-ok',
        baseUrl: 'file:///etc/passwd',
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );

  let capturedHeaders: Record<string, string> = {};
  const model = createOpenAiCompatibleModel({
    model: 'gpt-4o-mini',
    apiKey: 'sk-ok',
    baseUrl: 'https://api.openai.com/v1/',
    headers: JSON.parse('{"__proto__":"evil","host":"evil.example","X-Trace":"ok-1"}'),
    fetch: async (_url, init) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  await model.generate({ model: 'gpt-4o-mini', messages: [createTextMessage('user', 'hi')] });
  assert.equal(capturedHeaders['x-trace'], 'ok-1');
  assert.equal('host' in capturedHeaders, false);
  assert.equal(Object.prototype.hasOwnProperty.call(capturedHeaders, '__proto__'), false);

  const badHeaderModel = createAnthropicModel({
    model: 'claude-3-5-sonnet-latest',
    apiKey: 'sk-ant-ok',
    headers: { 'x-bad': 'val\x0b' },
    fetch: async () => new Response('unexpected', { status: 200 }),
  });
  await assert.rejects(
    () => badHeaderModel.generate({ model: 'claude-3-5-sonnet-latest', messages: [createTextMessage('user', 'hi')] }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG'
  );
});

test('@valdevra/ai-models ADR-234: model adapters set redirect manual and reject 3xx responses without retrying', async () => {
  const seenRedirects: string[] = [];
  const redirectFetch = async (_input: string | URL | Request, init?: RequestInit) => {
    seenRedirects.push(String(init?.redirect ?? ''));
    return new Response(null, {
      status: 307,
      headers: { location: 'https://evil.example.test/steal' },
    });
  };
  const req = { model: 'm', messages: [createTextMessage('user', 'hi')] };

  const adapters = [
    createOpenAiCompatibleModel({ model: 'm', apiKey: 'sk-ok', fetch: redirectFetch }),
    createGeminiModel({ model: 'm', apiKey: 'AIza-ok', fetch: redirectFetch }),
    createAnthropicModel({ model: 'm', apiKey: 'sk-ant-ok', fetch: redirectFetch }),
    createOllamaModel({ model: 'm', fetch: redirectFetch }),
  ];

  for (const adapter of adapters) {
    await assert.rejects(
      () => adapter.generate(req),
      (err: unknown) =>
        err instanceof ValdevraAiError &&
        err.code === 'MODEL_ERROR' &&
        err.retryable === false &&
        /redirect/i.test(err.message)
    );
  }
  assert.deepEqual(seenRedirects, ['manual', 'manual', 'manual', 'manual']);
});

test('@valdevra/ai-models ADR-239: parseSseStream enforces maxBufferBytes on newline-terminated lines and cumulative multi-line frames', async () => {
  // 1. Oversized single line terminated by newline (remaining buffer is empty)
  const longLineSse = sseResponse([`data: ${'x'.repeat(40)}\n\n`]);
  await assert.rejects(
    async () => {
      for await (const _frame of parseSseStream(longLineSse.body, { maxBufferBytes: 32 })) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /maxBufferBytes/i.test(err.message)
  );

  // 2. Many tiny data lines whose cumulative frame size exceeds maxBufferBytes
  const multiLineSse = sseResponse([
    'data: 1234567890\n',
    'data: 1234567890\n',
    'data: 1234567890\n',
    'data: 1234567890\n\n',
  ]);
  await assert.rejects(
    async () => {
      for await (const _frame of parseSseStream(multiLineSse.body, { maxBufferBytes: 32 })) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /maxBufferBytes/i.test(err.message)
  );

  // 3. Separate valid frames reset cumulative frame byte counter
  const multiFrameSse = sseResponse([
    'data: 12345678901234567890\n\n',
    'data: 12345678901234567890\n\n',
  ]);
  const frames: string[] = [];
  for await (const frame of parseSseStream(multiFrameSse.body, { maxBufferBytes: 32 })) {
    frames.push(frame.data);
  }
  assert.deepEqual(frames, ['12345678901234567890', '12345678901234567890']);
});

test('@valdevra/ai-models ADR-242: model adapters enforce safe bounded JSON parsing and parseNdjsonStream checks raw untrimmed line size', async () => {
  const req = { model: 'test-model', messages: [createTextMessage('user', 'hi')] };

  // 1. Anthropic strips prototype keys from tool input and rejects malformed/oversized JSON
  const anthropicPolluted = createAnthropicModel({
    model: 'claude-test',
    apiKey: 'sk-ant-test',
    fetch: async () =>
      new Response(
        '{"content":[{"type":"tool_use","id":"c1","name":"fn","input":{"ok":true,"__proto__":{"polluted":true}}}]}',
        { status: 200 }
      ),
  });
  const antRes = await anthropicPolluted.generate(req);
  const antTool = antRes.message.parts[0];
  assert.equal(antTool.type, 'toolCall');
  if (antTool.type === 'toolCall') {
    assert.equal(Object.prototype.hasOwnProperty.call(antTool.args, '__proto__'), false);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  }

  const anthropicBad = createAnthropicModel({
    model: 'claude-test',
    apiKey: 'sk-ant-test',
    fetch: async () => new Response('{broken', { status: 200 }),
  });
  await assert.rejects(
    () => anthropicBad.generate(req),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'MODEL_ERROR'
  );

  // 2. OpenAI rejects oversized Content-Length and non-object JSON
  const openaiHuge = createOpenAiCompatibleModel({
    model: 'gpt-test',
    apiKey: 'sk-test',
    fetch: async () =>
      new Response('{}', {
        status: 200,
        headers: { 'content-length': String(20 * 1024 * 1024) },
      }),
  });
  await assert.rejects(
    () => openaiHuge.generate(req),
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /exceeded maximum size/i.test(err.message)
  );

  // 3. Gemini rejects malformed JSON with MODEL_ERROR and sanitizes functionCall args
  const geminiBad = createGeminiModel({
    model: 'gemini-test',
    apiKey: 'gem-test',
    fetch: async () => new Response('[]', { status: 200 }),
  });
  await assert.rejects(
    () => geminiBad.generate(req),
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /non-null object/i.test(err.message)
  );

  // 4. Ollama reuses readSafeModelJson and reports malformed JSON as MODEL_ERROR
  const ollamaBad = createOllamaModel({
    model: 'llama3-test',
    fetch: async () => new Response('not-json', { status: 200 }),
  });
  await assert.rejects(
    () => ollamaBad.generate(req),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'MODEL_ERROR'
  );

  // 5. parseNdjsonStream rejects oversized whitespace-padded line terminated by newline
  const wsLineStream = sseResponse([`${' '.repeat(48)}\n`]);
  await assert.rejects(
    async () => {
      for await (const _item of parseNdjsonStream(wsLineStream.body, { maxBufferBytes: 32 })) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /maxBufferBytes/i.test(err.message)
  );
});

test('@valdevra/ai-models ADR-280: readSafeModelJson rejects unsafe huge (Infinity) content-length headers upfront', async () => {
  const { readSafeModelJson } = await import('../../../src/valdevra/ai/models/resilience.ts');
  let cancelled = false;
  const fakeRes = new Response(
    new ReadableStream({
      cancel() {
        cancelled = true;
      },
    }),
    {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'content-length': '9'.repeat(400),
      },
    }
  );
  await assert.rejects(
    () => readSafeModelJson(fakeRes, 'test-provider', 1024),
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /exceeded maximum size/i.test(err.message)
  );
  assert.equal(cancelled, true);
});

test('@valdevra/ai-models ADR-286: createMockModel.generateStream guards non-finite and fractional streamChunkSize', async () => {
  for (const badSize of [Number.NaN, Number.POSITIVE_INFINITY, 2.9]) {
    const model = createMockModel({
      id: `adr286-stream-${String(badSize)}`,
      responses: ['abcdefghijklmno'],
      streamChunkSize: badSize,
    });
    let text = '';
    for await (const chunk of model.generateStream!({
      model: model.id,
      messages: [createTextMessage('user', 'hi')],
    })) {
      if (chunk.deltaText) text += chunk.deltaText;
    }
    assert.equal(text, 'abcdefghijklmno', `Expected intact text for streamChunkSize=${badSize}`);
  }
});

test('@valdevra/ai-models ADR-287: shared toFiniteTokenCount floors fractional values and rejects unsafe/non-numeric counts', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { toFiniteTokenCount } = await import('../../../src/valdevra/ai/models/resilience.ts');

  assert.equal(toFiniteTokenCount(12.9), 12);
  assert.equal(toFiniteTokenCount('42.7'), 42);
  assert.equal(toFiniteTokenCount('  '), 0);
  assert.equal(toFiniteTokenCount(true), 0);
  assert.equal(toFiniteTokenCount(false), 0);
  assert.equal(toFiniteTokenCount(-5), 0);
  assert.equal(toFiniteTokenCount(Number.NaN), 0);
  assert.equal(toFiniteTokenCount(Number.POSITIVE_INFINITY), 0);
  assert.equal(toFiniteTokenCount(1e30), 0);
  assert.equal(toFiniteTokenCount(Number.MAX_SAFE_INTEGER + 1), 0);
  assert.equal(toFiniteTokenCount(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);

  for (const file of ['anthropic.ts', 'gemini.ts', 'openai.ts', 'ollama.ts']) {
    const src = readFileSync(resolve(process.cwd(), 'src/valdevra/ai/models', file), 'utf8');
    assert.equal(
      /function\s+toFiniteTokenCount\b/.test(src),
      false,
      `Expected no local toFiniteTokenCount duplicate in ${file}`
    );
  }

  const openai = createOpenAiCompatibleModel({
    model: 'gpt-4o-mini',
    apiKey: 'sk-test',
    async fetch() {
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { content: 'ok' } }],
          usage: {
            prompt_tokens: 10.9,
            completion_tokens: true,
            total_tokens: 1e30,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const oRes = await openai.generate({ model: openai.id, messages: [createTextMessage('user', 'hi')] });
  assert.equal(oRes.usage.inputTokens, 10);
  assert.equal(oRes.usage.outputTokens, 0);
  assert.equal(oRes.usage.totalTokens, 0);

  const anthropic = createAnthropicModel({
    model: 'claude-sonnet-4-5',
    apiKey: 'ant-test',
    async fetch() {
      return new Response(
        JSON.stringify({
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'ok' }],
          usage: { input_tokens: 7.8, output_tokens: Number.MAX_SAFE_INTEGER + 2, cache_read_input_tokens: -3 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const aRes = await anthropic.generate({ model: anthropic.id, messages: [createTextMessage('user', 'hi')] });
  assert.equal(aRes.usage.inputTokens, 7);
  assert.equal(aRes.usage.outputTokens, 0);
  assert.equal(aRes.usage.cachedInputTokens, 0);

  const gemini = createGeminiModel({
    model: 'gemini-2.5-flash',
    apiKey: 'gem-test',
    async fetch() {
      return new Response(
        JSON.stringify({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'ok' }] } }],
          usageMetadata: { promptTokenCount: '9.9', candidatesTokenCount: '3.2', thoughtsTokenCount: true },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const gRes = await gemini.generate({ model: gemini.id, messages: [createTextMessage('user', 'hi')] });
  assert.equal(gRes.usage.inputTokens, 9);
  assert.equal(gRes.usage.outputTokens, 3);
  assert.equal(gRes.usage.reasoningTokens, 0);
  assert.equal(gRes.usage.totalTokens, 12);

  const ollama = createOllamaModel({
    model: 'llama3.2',
    async fetch() {
      return new Response(
        JSON.stringify({
          done: true,
          message: { role: 'assistant', content: 'ok' },
          prompt_eval_count: 11.7,
          eval_count: 1e30,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  const lRes = await ollama.generate({ model: ollama.id, messages: [createTextMessage('user', 'hi')] });
  assert.equal(lRes.usage.inputTokens, 11);
  assert.equal(lRes.usage.outputTokens, 0);
  assert.equal(lRes.usage.totalTokens, 11);
});

test('@valdevra/ai-models ADR-312: parseNdjsonStream bounds oversized single lines pre-decode and streams valid multi-line chunks', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  // 1. Multi-line chunk whose combined size > maxBufferBytes succeeds when every line fits
  const line = `${JSON.stringify({ ok: 1 })}\n`;
  const multi = line.repeat(6); // 6 * 9 = 54 bytes > 32
  const multiRes = sseResponse([multi]);
  const items: Array<{ ok: number }> = [];
  for await (const item of parseNdjsonStream<{ ok: number }>(multiRes.body, { maxBufferBytes: 32 })) {
    items.push(item);
  }
  assert.equal(items.length, 6);

  // 2. Single chunk without newline exceeding maxBufferBytes fails fast before decoding
  const singleOversized = sseResponse(['a'.repeat(40)]);
  await assert.rejects(
    async () => {
      for await (const _item of parseNdjsonStream(singleOversized.body, { maxBufferBytes: 32 })) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /maxBufferBytes/i.test(err.message)
  );

  // 3. Single chunk whose first line exceeds maxBufferBytes even with trailing newline fails fast
  const longFirstLine = sseResponse([`${'b'.repeat(40)}\n{"ok":1}\n`]);
  await assert.rejects(
    async () => {
      for await (const _item of parseNdjsonStream(longFirstLine.body, { maxBufferBytes: 32 })) {
        // consume
      }
    },
    (err: unknown) =>
      err instanceof ValdevraAiError &&
      err.code === 'MODEL_ERROR' &&
      /maxBufferBytes/i.test(err.message)
  );

  // 4. Static invariant: model adapters avoid unbounded .push(...) spreads
  for (const rel of [
    'src/valdevra/ai/models/anthropic.ts',
    'src/valdevra/ai/models/gemini.ts',
    'src/valdevra/ai/models/ollama.ts',
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(src.includes('.push(...'), false, `Unexpected spread push in ${rel}`);
  }
});

test('@valdevra/ai-models ADR-313: model router and OpenAI adapter guard malformed message parts and mimeType', async () => {
  const { createModelRouter } = await import('../../../src/valdevra/ai/models/router.ts');
  const { createOpenAiCompatibleModel } = await import('../../../src/valdevra/ai/models/openai.ts');

  let seenBody: { messages?: Array<{ role: string; content: unknown }> } | undefined;
  const openAi = createOpenAiCompatibleModel({
    apiKey: 'test-key',
    model: 'gpt-4o-mini',
    capabilities: { vision: false },
    async fetch(_url, init) {
      seenBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'ok' } }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  const router = createModelRouter({ models: [openAi] });
  const res = await router.generate({
    model: router.id,
    messages: [
      { role: 'user', parts: 'not-an-array' as never },
      {
        role: 'user',
        parts: [
          null,
          { type: 'inlineData', mimeType: 123, dataBase64: 'AAA' },
          { type: 'fileData', mimeType: null, fileUri: 'https://example.com/f.png' },
          { type: 'text', text: 'safe' },
        ] as never,
      },
    ],
  });
  assert.equal(res.finishReason, 'stop');
  assert.equal(seenBody?.messages?.[0]?.content, '');
  assert.equal(seenBody?.messages?.[1]?.content, 'safe');
});

test('@valdevra/ai-models ADR-314: Anthropic, Gemini, and Ollama adapters guard malformed message parts and non-string fields', async () => {
  const { createAnthropicModel } = await import('../../../src/valdevra/ai/models/anthropic.ts');
  const { createGeminiModel } = await import('../../../src/valdevra/ai/models/gemini.ts');
  const { createOllamaModel } = await import('../../../src/valdevra/ai/models/ollama.ts');

  const malformedMessages = [
    { role: 'system' as const, parts: 'bad-sys' as never },
    { role: 'system' as const, parts: [null, { type: 'text', text: 99 }, { type: 'text', text: 'sys-ok' }] as never },
    { role: 'user' as const, parts: null as never },
    {
      role: 'user' as const,
      parts: [
        null,
        { type: 'text', text: 123 },
        { type: 'inlineData', mimeType: 123, dataBase64: 'AAA' },
        { type: 'inlineData', mimeType: 'image/png', dataBase64: 456 },
        { type: 'fileData', mimeType: null, fileUri: 'https://example.com/a.png' },
        { type: 'fileData', mimeType: 'image/png', fileUri: 789 },
        { type: 'text', text: 'ok' },
      ] as never,
    },
  ];

  let anthropicBody: { system?: string; messages?: Array<{ content: unknown[] }> } | undefined;
  const anthropic = createAnthropicModel({
    apiKey: 'test-key',
    model: 'claude-3-5-haiku-latest',
    async fetch(_url, init) {
      anthropicBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({ content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  await anthropic.generate({ model: anthropic.id, messages: malformedMessages });
  assert.equal(anthropicBody?.system, 'sys-ok');
  assert.deepEqual(anthropicBody?.messages?.[0]?.content, [{ type: 'text', text: 'ok' }]);

  let geminiBody: { systemInstruction?: { parts: unknown[] }; contents?: Array<{ parts: unknown[] }> } | undefined;
  const gemini = createGeminiModel({
    apiKey: 'test-key',
    model: 'gemini-2.0-flash',
    async fetch(_url, init) {
      geminiBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'ok' }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  await gemini.generate({ model: gemini.id, messages: malformedMessages });
  assert.deepEqual(geminiBody?.systemInstruction?.parts, [{ text: 'sys-ok' }]);
  assert.deepEqual(geminiBody?.contents?.[0]?.parts, [{ text: 'ok' }]);

  let ollamaBody: { messages?: Array<{ role: string; content: string; images?: string[] }> } | undefined;
  const ollama = createOllamaModel({
    model: 'llama3.2',
    async fetch(_url, init) {
      ollamaBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({ message: { role: 'assistant', content: 'ok' }, done_reason: 'stop', prompt_eval_count: 1, eval_count: 1 }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  await ollama.generate({ model: ollama.id, messages: malformedMessages });
  assert.equal(ollamaBody?.messages?.at(-1)?.content, 'ok');
  assert.equal(ollamaBody?.messages?.at(-1)?.images, undefined);
});

test('@valdevra/ai-models ADR-316: all 4 model adapters guard malformed upstream response arrays and tool_calls', async () => {
  const { createAnthropicModel } = await import('../../../src/valdevra/ai/models/anthropic.ts');
  const { createOpenAiCompatibleModel } = await import('../../../src/valdevra/ai/models/openai.ts');
  const { createGeminiModel } = await import('../../../src/valdevra/ai/models/gemini.ts');
  const { createOllamaModel } = await import('../../../src/valdevra/ai/models/ollama.ts');

  const anthropic = createAnthropicModel({
    apiKey: 'test-key',
    model: 'claude-3-5-haiku-latest',
    fetch: async () =>
      new Response(JSON.stringify({ content: 'bad', stop_reason: 'end_turn', usage: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const aRes = await anthropic.generate({ model: anthropic.id, messages: [] });
  assert.deepEqual(aRes.message.parts, []);

  const openai = createOpenAiCompatibleModel({
    apiKey: 'test-key',
    model: 'gpt-4o-mini',
    fetch: async () =>
      new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { content: 'hi', tool_calls: [null, 'bad'] } }],
          usage: {},
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const oRes = await openai.generate({ model: openai.id, messages: [] });
  assert.deepEqual(oRes.message.parts, [{ type: 'text', text: 'hi' }]);

  const gemini = createGeminiModel({
    apiKey: 'test-key',
    model: 'gemini-2.0-flash',
    fetch: async () =>
      new Response(JSON.stringify({ candidates: 'not-an-array', usageMetadata: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const gRes = await gemini.generate({ model: gemini.id, messages: [] });
  assert.deepEqual(gRes.message.parts, []);

  const ollama = createOllamaModel({
    model: 'llama3.2',
    fetch: async () =>
      new Response(
        JSON.stringify({
          message: { content: 123, tool_calls: [null, 'bad'] },
          done_reason: 'stop',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const olRes = await ollama.generate({ model: ollama.id, messages: [] });
  assert.deepEqual(olRes.message.parts, []);
  assert.equal(olRes.finishReason, 'stop');
});

test('@valdevra/ai-models ADR-317: streaming adapters guard malformed SSE/NDJSON frames, unsafe indices, and invalid usage tokens', async () => {
  const { createOpenAiCompatibleModel } = await import('../../../src/valdevra/ai/models/openai.ts');
  const { createOllamaModel } = await import('../../../src/valdevra/ai/models/ollama.ts');
  const { createAnthropicModel } = await import('../../../src/valdevra/ai/models/anthropic.ts');

  const openai = createOpenAiCompatibleModel({
    apiKey: 'test-key',
    model: 'gpt-4o-mini',
    fetch: async () =>
      sseResponse([
        'data: null\n\n',
        'data: []\n\n',
        `data: ${JSON.stringify({ choices: 'bad' })}\n\n`,
        `data: ${JSON.stringify({
          choices: [
            {
              delta: {
                content: 'ok',
                tool_calls: [null, 'bad', { index: -5, id: 123, function: { name: 'ping', arguments: '{}' } }],
              },
              finish_reason: 'stop',
            },
          ],
        })}\n\n`,
        'data: [DONE]\n\n',
      ]),
  });
  let oFinal: unknown;
  for await (const chunk of openai.generateStream!({ model: openai.id, messages: [] })) {
    if (chunk.finalResponse) oFinal = chunk.finalResponse;
  }
  const oParts = (oFinal as { message: { parts: Array<{ type: string; text?: string; name?: string }> } }).message.parts;
  assert.equal(oParts.some((p) => p.type === 'text' && p.text === 'ok'), true);
  assert.equal(oParts.some((p) => p.type === 'toolCall' && p.name === 'ping'), true);

  const ollama = createOllamaModel({
    model: 'llama3.2',
    fetch: async () =>
      new Response(
        [
          JSON.stringify(null),
          JSON.stringify([]),
          JSON.stringify({ message: { content: 123, tool_calls: 'not-array' } }),
          JSON.stringify({ message: { content: 'hi', tool_calls: [null, { function: { name: 99, arguments: 'bad' } }] }, done: true, done_reason: 'stop' }),
        ].join('\n') + '\n',
        { status: 200, headers: { 'content-type': 'application/x-ndjson' } }
      ),
  });
  let olFinal: unknown;
  for await (const chunk of ollama.generateStream!({ model: ollama.id, messages: [] })) {
    if (chunk.finalResponse) olFinal = chunk.finalResponse;
  }
  const olParts = (olFinal as { message: { parts: Array<{ type: string; text?: string; name?: string; args?: unknown }> } }).message.parts;
  assert.equal(olParts.some((p) => p.type === 'text' && p.text === 'hi'), true);
  const olTool = olParts.find((p) => p.type === 'toolCall');
  assert.equal(olTool?.name, 'unknown_tool');
  assert.deepEqual(olTool?.args, {});

  const anthropic = createAnthropicModel({
    apiKey: 'test-key',
    model: 'claude-3-5-haiku-latest',
    fetch: async () =>
      sseResponse([
        'data: null\n\n',
        'data: []\n\n',
        `data: ${JSON.stringify({ type: 'message_start', message: { model: 123, usage: { input_tokens: 'nan', cache_read_input_tokens: -1 } } })}\n\n`,
        `data: ${JSON.stringify({ type: 'content_block_start', index: -1, content_block: { type: 'text', text: 'drop' } })}\n\n`,
        `data: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: 42 } })}\n\n`,
        `data: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'safe' } })}\n\n`,
        `data: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 'bad' } })}\n\n`,
      ]),
  });
  let aFinal: { message: { parts: Array<{ type: string; text?: string }> }; usage: { inputTokens: number; outputTokens: number } } | undefined;
  for await (const chunk of anthropic.generateStream!({ model: anthropic.id, messages: [] })) {
    if (chunk.finalResponse) aFinal = chunk.finalResponse as typeof aFinal;
  }
  assert.deepEqual(aFinal?.message.parts, [{ type: 'text', text: 'safe' }]);
  assert.equal(aFinal?.usage.inputTokens, 0);
  assert.equal(aFinal?.usage.outputTokens, 0);
});

test('@valdevra/ai-models ADR-318: Gemini extractParts, generate, and generateStream guard malformed SSE frames and functionCall fields', async () => {
  const { createGeminiModel } = await import('../../../src/valdevra/ai/models/gemini.ts');

  const geminiGen = createGeminiModel({
    apiKey: 'test-key',
    model: 'gemini-2.0-flash',
    fetch: async () =>
      new Response(
        JSON.stringify({
          modelVersion: 123,
          usageMetadata: 'bad',
          candidates: [
            {
              finishReason: 99,
              content: {
                parts: [null, 'bad', [], { text: 'ok' }, { functionCall: { name: 42, args: 'bad' } }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  const gRes = await geminiGen.generate({ model: geminiGen.id, messages: [] });
  assert.equal(gRes.model, 'gemini-2.0-flash');
  assert.equal(gRes.finishReason, 'tool_calls');
  assert.deepEqual(gRes.message.parts, [
    { type: 'text', text: 'ok' },
    { type: 'toolCall', callId: 'call_2', name: 'unknown_tool', args: {} },
  ]);

  const geminiStream = createGeminiModel({
    apiKey: 'test-key',
    model: 'gemini-2.0-flash',
    fetch: async () =>
      sseResponse([
        'data: null\n\n',
        'data: []\n\n',
        `data: ${JSON.stringify({ modelVersion: 7, usageMetadata: [], candidates: [null, 'bad'] })}\n\n`,
        `data: ${JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [null, { text: 'stream-ok' }] } }] })}\n\n`,
      ]),
  });
  let gFinal: { model: string; message: { parts: Array<{ type: string; text?: string }> } } | undefined;
  for await (const chunk of geminiStream.generateStream!({ model: geminiStream.id, messages: [] })) {
    if (chunk.finalResponse) gFinal = chunk.finalResponse as typeof gFinal;
  }
  assert.equal(gFinal?.model, 'gemini-2.0-flash');
  assert.deepEqual(gFinal?.message.parts, [{ type: 'text', text: 'stream-ok' }]);
});

test('@valdevra/ai-models ADR-323: SSE/NDJSON parsers release reader lock, ignore undefined chunks, and Gemini/Anthropic reject array entries', async () => {
  // 1. parseSseStream releases reader lock on early [DONE] return and ignores undefined chunks
  const sseBody = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(undefined as unknown as Uint8Array);
      ctrl.enqueue(new TextEncoder().encode('data: {"n":1}\n\ndata: [DONE]\n\ndata: {"n":2}\n\n'));
      ctrl.close();
    },
  });
  const sseFrames: string[] = [];
  for await (const frame of parseSseStream(sseBody)) {
    sseFrames.push(frame.data);
  }
  assert.deepEqual(sseFrames, ['{"n":1}']);
  assert.equal(sseBody.locked, false);

  // 2. parseNdjsonStream releases reader lock on early break and ignores undefined chunks
  const ndjsonBody = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(undefined as unknown as Uint8Array);
      ctrl.enqueue(new TextEncoder().encode('{"a":1}\n{"a":2}\n'));
      ctrl.close();
    },
  });
  const ndjsonItems: Array<Record<string, unknown>> = [];
  for await (const item of parseNdjsonStream<Record<string, unknown>>(ndjsonBody)) {
    ndjsonItems.push(item);
    break;
  }
  assert.deepEqual(ndjsonItems, [{ a: 1 }]);
  assert.equal(ndjsonBody.locked, false);

  // 3. Gemini SSE ignores array entries in candidates[0]
  const gemini = createGeminiModel({
    apiKey: 'test-key',
    model: 'gemini-2.0-flash',
    fetch: async () =>
      sseResponse([
        'data: {"candidates":[[]]}\n\n',
        'data: {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"ok"}]}}]}\n\n',
      ]),
  });
  let gText = '';
  for await (const chunk of gemini.generateStream!({ model: gemini.id, messages: [] })) {
    if (chunk.deltaText) gText += chunk.deltaText;
  }
  assert.equal(gText, 'ok');

  // 4. Anthropic SSE ignores array content_block entries
  const anthropic = createAnthropicModel({
    apiKey: 'test-key',
    model: 'claude-3-5-sonnet-latest',
    fetch: async () =>
      sseResponse([
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":[]}\n\n',
        'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"hi"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n',
      ]),
  });
  let aText = '';
  for await (const chunk of anthropic.generateStream!({ model: anthropic.id, messages: [] })) {
    if (chunk.deltaText) aText += chunk.deltaText;
  }
  assert.equal(aText, 'hi');
});

test('@valdevra/ai-models ADR-324: OpenAI skips array choice/delta and Anthropic skips array content_block_delta.delta', async () => {
  const openAi = createOpenAiCompatibleModel({
    apiKey: 'sk-test',
    model: 'gpt-4o-mini',
    fetch: async () =>
      sseResponse([
        'data: {"choices":[[]]}\n\n',
        'data: {"choices":[{"delta":[]}]}\n\n',
        'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
        'data: [DONE]\n\n',
      ]),
  });
  let oText = '';
  for await (const chunk of openAi.generateStream!({ model: openAi.id, messages: [] })) {
    if (chunk.deltaText) oText += chunk.deltaText;
  }
  assert.equal(oText, 'ok');

  const anthropic = createAnthropicModel({
    apiKey: 'sk-ant-test',
    model: 'claude-3-5-sonnet-latest',
    fetch: async () =>
      sseResponse([
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":[]}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"safe"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n',
      ]),
  });
  let aText = '';
  for await (const chunk of anthropic.generateStream!({ model: anthropic.id, messages: [] })) {
    if (chunk.deltaText) aText += chunk.deltaText;
  }
  assert.equal(aText, 'safe');
});

test('@valdevra/ai-models ADR-327: parseSseStream handles bare CR, split CRLF, trailing CR, and pre-decode maxBufferBytes', async () => {
  // 1. Bare \r, chunk-split \r\n, and trailing \r at EOF
  const frames: Array<{ event?: string; data: string }> = [];
  for await (const frame of parseSseStream(
    sseResponse([
      'event: tick\r',
      'data: one\r',
      '\rdata: two\r',
      '\ndata: three\r',
      '\rdata: four\r',
    ]).body
  )) {
    frames.push(frame);
  }
  assert.deepEqual(frames, [
    { event: 'tick', data: 'one' },
    { data: 'two\nthree' },
    { data: 'four' },
  ]);

  // 2. Oversized unterminated chunk fails before UTF-8 TextDecoder allocation
  const originalDecode = TextDecoder.prototype.decode;
  let decodeCalls = 0;
  TextDecoder.prototype.decode = function patchedDecode(...args: Parameters<TextDecoder['decode']>) {
    decodeCalls += 1;
    return originalDecode.apply(this, args);
  };
  try {
    const oversized = new Uint8Array(64).fill(97); // 64 'a' bytes, no \r or \n
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(oversized);
        controller.close();
      },
    });
    await assert.rejects(
      async () => {
        for await (const _frame of parseSseStream(body, { maxBufferBytes: 16 })) {
          // consume
        }
      },
      (err: unknown) =>
        err instanceof ValdevraAiError &&
        err.code === 'MODEL_ERROR' &&
        /maxBufferBytes/i.test(err.message)
    );
    assert.equal(decodeCalls, 0);
  } finally {
    TextDecoder.prototype.decode = originalDecode;
  }
});

test('@valdevra/ai-models ADR-354: resilience and SSE/NDJSON helpers reject non-plain objects, invalid adapters, and bad chunks', async () => {
  const {
    sanitizeModelHeaders,
    assertNotModelRedirect,
    readHttpErrorDetail,
    readSafeModelJson,
    wrapResilientModel,
    generateStructuredObject,
  } = await import('../../../src/valdevra/ai/models/resilience.ts');

  // 1. Header/redirect/response guards
  assert.deepEqual(sanitizeModelHeaders(['x-bad'] as never, 'str' as never), {});
  await assertNotModelRedirect(null as never, 'test');
  assert.equal(await readHttpErrorDetail(null as never), 'HTTP unknown');
  await assert.rejects(() => readSafeModelJson(null as never, 'test'), /valid Response object/);
  await assert.rejects(() => readSafeModelJson({} as never, 'test'), /not readable/);
  await assert.rejects(
    () => readSafeModelJson(new Response('[]', { status: 200 }), 'test'),
    /must be a non-null object/
  );

  // 2. wrapResilientModel and generateStructuredObject guards
  assert.throws(() => wrapResilientModel(null as never), /valid AiModelAdapter/);
  const wrapped = wrapResilientModel(
    {
      id: 'm1',
      provider: 'custom',
      capabilities: null as never,
      generate: async () => ({
        provider: 'custom',
        model: 'm1',
        finishReason: 'stop',
        message: { role: 'assistant', parts: [{ type: 'text', text: 'ok' }] },
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      }),
    },
    null as never
  );
  const out = await wrapped.generate({ model: 'm1', messages: [] });
  assert.equal(out.finishReason, 'stop');

  await assert.rejects(() => generateStructuredObject(null as never), /plain object/);
  await assert.rejects(
    () => generateStructuredObject({ model: null, request: { messages: [] }, schema: {} } as never),
    /valid model/
  );
  await assert.rejects(
    () =>
      generateStructuredObject({
        model: wrapped,
        request: { messages: 'bad' },
        schema: {},
      } as never),
    /request\.messages array/
  );

  // 3. parseSseStream / parseNdjsonStream non-stream body, null options, and bad chunk guards
  for await (const _f of parseSseStream({} as never, null as never)) {
    assert.fail('should not yield from non-stream body');
  }
  for await (const _n of parseNdjsonStream({} as never, null as never)) {
    assert.fail('should not yield from non-stream body');
  }

  const noisySse = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue('not-a-uint8array' as never);
      ctrl.enqueue(new TextEncoder().encode('data: ok\n\n'));
      ctrl.close();
    },
  });
  const sseOut: string[] = [];
  for await (const frame of parseSseStream(noisySse, null as never)) {
    sseOut.push(frame.data);
  }
  assert.deepEqual(sseOut, ['ok']);

  const noisyNdjson = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(42 as never);
      ctrl.enqueue(new TextEncoder().encode('{"ok":true}\n'));
      ctrl.close();
    },
  });
  const ndjsonOut: unknown[] = [];
  for await (const row of parseNdjsonStream(noisyNdjson, null as never)) {
    ndjsonOut.push(row);
  }
  assert.deepEqual(ndjsonOut, [{ ok: true }]);
});

test('@valdevra/ai-models ADR-355: model router and OpenAI adapter reject malformed options/requests and skip bad entries', async () => {
  const { createModelRouter } = await import('../../../src/valdevra/ai/models/router.ts');
  const { createOpenAiCompatibleModel } = await import('../../../src/valdevra/ai/models/openai.ts');

  // 1. createModelRouter guards
  assert.throws(() => createModelRouter(null as never), /plain object/);
  assert.throws(() => createModelRouter({ models: 'bad' as never }), /at least one model adapter/);
  assert.throws(
    () => createModelRouter({ models: [{ id: 'x' } as never] }),
    /invalid model adapter/
  );

  const okAdapter = {
    id: 'm-ok',
    provider: 'custom',
    capabilities: null as never,
    generate: async () => ({
      provider: 'custom',
      model: 'm-ok',
      finishReason: 'stop' as const,
      message: { role: 'assistant' as const, parts: [{ type: 'text' as const, text: 'hi' }] },
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    }),
  };
  const router = createModelRouter({
    models: [okAdapter],
    rules: [null as never, { id: 'bad', when: 'nope', modelIds: ['m-ok'] } as never],
    onFallback: 'not-a-fn' as never,
  });
  await assert.rejects(() => router.generate(null as never), /plain object/);
  const rOut = await router.generate({ model: 'auto', messages: 'bad' as never, tools: 'nope' as never });
  assert.equal(rOut.model, 'm-ok');
  assert.equal(router.capabilities.streaming, false);

  // 2. createOpenAiCompatibleModel guards
  assert.throws(() => createOpenAiCompatibleModel(null as never), /plain object/);
  assert.throws(() => createOpenAiCompatibleModel({ model: '  ' }), /non-empty model string/);
  assert.throws(
    () => createOpenAiCompatibleModel({ model: 'gpt-x', fetch: 'bad' as never }),
    /fetch option must be a function/
  );

  let capturedBody: Record<string, unknown> | null = null;
  const model = createOpenAiCompatibleModel({
    model: 'gpt-test',
    apiKey: 'sk-test',
    baseUrl: 'https://api.example.test/v1',
    capabilities: null as never,
    pricing: [] as never,
    organization: 123 as never,
    fetch: async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          model: 42,
          choices: [
            {
              finish_reason: 99,
              message: {
                content: 'ok',
                tool_calls: [null, { id: 'tc1', function: 'bad' }],
              },
            },
          ],
          usage: [],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  await assert.rejects(() => model.generate(null as never), /plain object/);
  const genRes = await model.generate({
    model: 'gpt-test',
    systemInstruction: 123 as never,
    messages: [
      null as never,
      { role: 'user', name: 42 as never, parts: [null as never, { type: 'text', text: 'hello' }] },
    ],
    tools: [null as never, { name: 'ping', description: 'd', parametersJsonSchema: {} }],
    toolChoice: {} as never,
    config: { stopSequences: 99 as never, responseFormat: [] as never },
  });
  assert.equal(genRes.model, 'gpt-test');
  assert.equal(genRes.finishReason, 'stop');
  assert.equal(genRes.message.parts.length, 2);
  assert.equal(genRes.message.parts[1].type, 'toolCall');
  assert.equal((capturedBody as unknown as { tools: unknown[] }).tools.length, 1);
  assert.equal((capturedBody as unknown as { tool_choice?: unknown }).tool_choice, undefined);
});

test('@valdevra/ai-models ADR-356: Anthropic and Gemini adapters reject malformed options/requests and skip bad entries', async () => {
  const { createAnthropicModel } = await import('../../../src/valdevra/ai/models/anthropic.ts');
  const { createGeminiModel } = await import('../../../src/valdevra/ai/models/gemini.ts');

  // 1. Anthropic guards
  assert.throws(() => createAnthropicModel(null as never), /plain object/);
  assert.throws(() => createAnthropicModel({ model: '' }), /non-empty model string/);
  assert.throws(
    () => createAnthropicModel({ model: 'claude-x', fetch: 'bad' as never }),
    /fetch option must be a function/
  );

  let anthropicBody: Record<string, unknown> | null = null;
  const anthropic = createAnthropicModel({
    model: 'claude-test',
    apiKey: 'sk-ant-test',
    baseUrl: 'https://api.example.test/v1',
    defaultMaxTokens: Number.NaN,
    anthropicVersion: '  ',
    capabilities: null as never,
    pricing: [] as never,
    fetch: async (_url, init) => {
      anthropicBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          model: 123,
          stop_reason: 42,
          content: [null, { type: 'text', text: 'hi' }, { type: 'tool_use', input: [] }],
          usage: [],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  await assert.rejects(() => anthropic.generate(null as never), /plain object/);
  const antRes = await anthropic.generate({
    model: 'claude-test',
    systemInstruction: 99 as never,
    messages: [null as never, { role: 'user', parts: [null as never, { type: 'text', text: 'yo' }] }],
    tools: [null as never, { name: 't1', description: 'd', parametersJsonSchema: {} }],
    toolChoice: {} as never,
    config: { maxOutputTokens: Number.NaN, stopSequences: 123 as never },
  });
  assert.equal(antRes.model, 'claude-test');
  assert.equal(antRes.finishReason, 'stop');
  assert.equal(antRes.message.parts.length, 2);
  assert.deepEqual((antRes.message.parts[1] as { args: Record<string, unknown> }).args, {});
  assert.equal((anthropicBody as unknown as { max_tokens: number }).max_tokens, 4096);
  assert.equal((anthropicBody as unknown as { tools: unknown[] }).tools.length, 1);

  // 2. Gemini guards
  assert.throws(() => createGeminiModel(null as never), /plain object/);
  assert.throws(() => createGeminiModel({ model: '  ' }), /non-empty model string/);
  assert.throws(
    () => createGeminiModel({ model: 'gemini-x', fetch: 123 as never }),
    /fetch option must be a function/
  );

  let geminiBody: Record<string, unknown> | null = null;
  const gemini = createGeminiModel({
    model: 'gemini-test',
    apiKey: 'gm-test',
    baseUrl: 'https://api.example.test/v1beta',
    capabilities: null as never,
    pricing: [] as never,
    fetch: async (_url, init) => {
      geminiBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          modelVersion: 77,
          candidates: [
            {
              finishReason: 'STOP',
              content: { parts: [null, { text: 'ok' }, { functionCall: { name: 'fn', args: [] } }] },
            },
          ],
          usageMetadata: [],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  await assert.rejects(() => gemini.generate(null as never), /plain object/);
  const gemRes = await gemini.generate({
    model: 'gemini-test',
    systemInstruction: 99 as never,
    messages: [null as never, { role: 'user', parts: [null as never, { type: 'text', text: 'yo' }] }],
    tools: [null as never, { name: 'g1', description: 'd', parametersJsonSchema: {} }],
    toolChoice: {} as never,
    config: { stopSequences: 123 as never, responseFormat: [] as never },
  });
  assert.equal(gemRes.model, 'gemini-test');
  assert.equal(gemRes.finishReason, 'tool_calls');
  assert.equal(gemRes.message.parts.length, 2);
  assert.deepEqual((gemRes.message.parts[1] as { args: Record<string, unknown> }).args, {});
  assert.equal(
    (geminiBody as unknown as { tools: Array<{ functionDeclarations: unknown[] }> }).tools[0]
      .functionDeclarations.length,
    1
  );
});

test('@valdevra/ai-models ADR-357: Ollama adapter rejects malformed options/requests and skips bad entries', async () => {
  const { createOllamaModel } = await import('../../../src/valdevra/ai/models/ollama.ts');

  assert.throws(() => createOllamaModel(null as never), /plain object/);
  assert.throws(() => createOllamaModel({ model: '   ' }), /non-empty model string/);
  assert.throws(
    () => createOllamaModel({ model: 'llama3', fetch: 'nope' as never }),
    /fetch option must be a function/
  );

  let body: Record<string, unknown> | null = null;
  const ollama = createOllamaModel({
    model: 'llama-test',
    baseUrl: 'http://127.0.0.1:11434',
    capabilities: null as never,
    fetch: async (_url, init) => {
      body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          model: 77,
          message: {
            content: 'ok',
            tool_calls: [null, { function: { name: 'ping', arguments: [] } }],
          },
          prompt_eval_count: 'bad',
          eval_count: 5,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  await assert.rejects(() => ollama.generate(null as never), /plain object/);
  const res = await ollama.generate({
    model: 'llama-test',
    systemInstruction: 99 as never,
    messages: [null as never, { role: 'user', parts: [null as never, { type: 'text', text: 'hi' }] }],
    tools: [null as never, { name: 'ping', description: 'd', parametersJsonSchema: {} }],
    config: { stopSequences: 123 as never, responseFormat: [] as never },
  });
  assert.equal(res.model, 'llama-test');
  assert.equal(res.finishReason, 'tool_calls');
  assert.equal(res.usage.inputTokens, 0);
  assert.equal(res.usage.outputTokens, 5);
  assert.equal(res.message.parts.length, 2);
  assert.deepEqual((res.message.parts[1] as { args: Record<string, unknown> }).args, {});
  assert.equal((body as unknown as { tools: unknown[] }).tools.length, 1);
});

test('@valdevra/ai-models ADR-406: model adapters guard JSON serialization, avoid retrying INVALID_CONFIG, and harden readSafeModelJson fallback', async () => {
  const { createOpenAiCompatibleModel } = await import('../../../src/valdevra/ai/models/openai.ts');
  const { createAnthropicModel } = await import('../../../src/valdevra/ai/models/anthropic.ts');
  const { createGeminiModel } = await import('../../../src/valdevra/ai/models/gemini.ts');
  const { createOllamaModel } = await import('../../../src/valdevra/ai/models/ollama.ts');
  const { readSafeModelJson, wrapResilientModel } = await import(
    '../../../src/valdevra/ai/models/resilience.ts'
  );
  const { ValdevraAiError } = await import('../../../src/valdevra/ai/types.ts');

  const circular: Record<string, unknown> = {};
  circular.self = circular;
  let fetchCalls = 0;
  const neverFetch: typeof fetch = async () => {
    fetchCalls += 1;
    throw new Error('fetch should not be called for unserializable payloads');
  };

  const openai = createOpenAiCompatibleModel({
    apiKey: 'test-key',
    model: 'gpt-4o-mini',
    fetch: neverFetch,
  });
  let retries = 0;
  const resilientOpenAi = wrapResilientModel(openai, {
    maxRetries: 3,
    baseDelayMs: 1,
    onRetry: () => {
      retries += 1;
    },
  });
  await assert.rejects(
    () =>
      resilientOpenAi.generate({
        model: openai.id,
        messages: [
          {
            role: 'tool',
            parts: [{ type: 'toolResult', callId: 'c1', name: 't1', output: circular }],
          },
        ],
      }),
    (err: unknown) =>
      err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG' && err.retryable === false
  );
  await assert.rejects(
    () =>
      openai.generate({
        model: openai.id,
        messages: [
          {
            role: 'assistant',
            parts: [{ type: 'toolCall', callId: 'c2', name: 't2', args: { n: 1n } as never }],
          },
        ],
      }),
    (err: unknown) =>
      err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG' && err.retryable === false
  );
  assert.equal(retries, 0);

  const anthropic = createAnthropicModel({
    apiKey: 'test-key',
    model: 'claude-3-5-haiku-latest',
    fetch: neverFetch,
  });
  await assert.rejects(
    () =>
      anthropic.generate({
        model: anthropic.id,
        messages: [
          {
            role: 'tool',
            parts: [{ type: 'toolResult', callId: 'c1', name: 't1', output: circular }],
          },
        ],
      }),
    (err: unknown) =>
      err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG' && err.retryable === false
  );

  const gemini = createGeminiModel({
    apiKey: 'test-key',
    model: 'gemini-2.0-flash',
    fetch: neverFetch,
  });
  await assert.rejects(
    () =>
      gemini.generate({
        model: gemini.id,
        messages: [
          {
            role: 'user',
            parts: [{ type: 'text', text: 'hi' }],
          },
        ],
        config: { seed: 42n as never },
      }),
    (err: unknown) =>
      err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG' && err.retryable === false
  );

  const ollama = createOllamaModel({
    model: 'llama3.2',
    fetch: neverFetch,
  });
  await assert.rejects(
    () =>
      ollama.generate({
        model: ollama.id,
        messages: [
          {
            role: 'tool',
            parts: [{ type: 'toolResult', callId: 'c1', name: 't1', output: { bad: 1n } }],
          },
        ],
      }),
    (err: unknown) =>
      err instanceof ValdevraAiError && err.code === 'INVALID_CONFIG' && err.retryable === false
  );
  assert.equal(fetchCalls, 0);

  await assert.rejects(
    () =>
      readSafeModelJson(
        { json: async () => circular } as unknown as Response,
        'mock-provider'
      ),
    (err: unknown) =>
      err instanceof ValdevraAiError && err.code === 'MODEL_ERROR' && err.retryable === false
  );
  await assert.rejects(
    () =>
      readSafeModelJson(
        { json: async () => undefined } as unknown as Response,
        'mock-provider'
      ),
    (err: unknown) =>
      err instanceof ValdevraAiError && err.code === 'MODEL_ERROR' && err.retryable === false
  );
});

test('@valdevra/ai-models ADR-415: wrapResilientModel retry sleep handles minimal { aborted } signal stubs safely', async () => {
  let calls = 0;
  const baseAdapter = {
    id: 'flaky-mock',
    provider: 'mock',
    capabilities: { streaming: false, toolCalling: false, structuredOutput: false, vision: false },
    async generate() {
      calls += 1;
      if (calls === 1) {
        throw new ValdevraAiError('MODEL_ERROR', 'transient error', { retryable: true });
      }
      return {
        model: 'flaky-mock',
        provider: 'mock',
        message: createTextMessage('assistant', 'recovered'),
        finishReason: 'stop' as const,
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      };
    },
  };
  const resilient = wrapResilientModel(baseAdapter, { maxRetries: 1, baseDelayMs: 5, maxDelayMs: 10 });
  const ok = await resilient.generate({
    model: 'flaky-mock',
    messages: [createTextMessage('user', 'hi')],
    signal: { aborted: false } as unknown as AbortSignal,
  });
  assert.equal(calls, 2);
  assert.equal(ok.message.parts[0]?.type === 'text' ? ok.message.parts[0].text : '', 'recovered');

  await assert.rejects(
    () =>
      resilient.generate({
        model: 'flaky-mock',
        messages: [createTextMessage('user', 'hi')],
        signal: { aborted: true } as unknown as AbortSignal,
      }),
    (err: unknown) => err instanceof ValdevraAiError && err.code === 'CANCELLED'
  );
});

