import { ValdevraAiError } from '../types.ts';

export interface SseFrame {
  event?: string;
  id?: string;
  data: string;
}

/**
 * Parses a Web Standard UTF-8 Server-Sent Events byte stream into frames.
 * Portable across Browser, Edge Workers, and Node.js 20+.
 */
export async function* parseSseStream(
  body: ReadableStream<Uint8Array> | null,
  options: { signal?: AbortSignal; stopOnDone?: boolean } = {}
): AsyncIterable<SseFrame> {
  if (!body) return;
  const stopOnDone = options.stopOnDone ?? true;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent: string | undefined;
  let currentId: string | undefined;
  let dataLines: string[] = [];

  const flushFrame = (): SseFrame | null => {
    if (dataLines.length === 0 && currentEvent === undefined && currentId === undefined) {
      return null;
    }
    const frame: SseFrame = {
      ...(currentEvent !== undefined ? { event: currentEvent } : {}),
      ...(currentId !== undefined ? { id: currentId } : {}),
      data: dataLines.join('\n'),
    };
    currentEvent = undefined;
    currentId = undefined;
    dataLines = [];
    return frame;
  };

  try {
    while (true) {
      if (options.signal?.aborted) {
        throw new ValdevraAiError('CANCELLED', 'SSE model stream aborted');
      }
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let nlIndex = buffer.indexOf('\n');
      while (nlIndex !== -1) {
        const rawLine = buffer.slice(0, nlIndex);
        buffer = buffer.slice(nlIndex + 1);
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

        if (line === '') {
          const frame = flushFrame();
          if (frame) {
            if (stopOnDone && frame.data.trim() === '[DONE]') {
              return;
            }
            yield frame;
          }
        } else if (!line.startsWith(':')) {
          const colon = line.indexOf(':');
          const field = colon === -1 ? line : line.slice(0, colon);
          const rawVal = colon === -1 ? '' : line.slice(colon + 1);
          const val = rawVal.startsWith(' ') ? rawVal.slice(1) : rawVal;

          if (field === 'event') currentEvent = val;
          else if (field === 'id') currentId = val;
          else if (field === 'data') dataLines.push(val);
        }

        nlIndex = buffer.indexOf('\n');
      }
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
      const line = buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer;
      if (line.startsWith('data:')) {
        const val = line.slice(5);
        dataLines.push(val.startsWith(' ') ? val.slice(1) : val);
      }
    }
    const trailing = flushFrame();
    if (trailing && !(stopOnDone && trailing.data.trim() === '[DONE]')) {
      yield trailing;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Stream may already be closed
    }
  }
}

/**
 * Parses a newline-delimited JSON stream (e.g., Ollama /api/chat).
 */
export async function* parseNdjsonStream<T = Record<string, unknown>>(
  body: ReadableStream<Uint8Array> | null,
  options: { signal?: AbortSignal } = {}
): AsyncIterable<T> {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      if (options.signal?.aborted) {
        throw new ValdevraAiError('CANCELLED', 'NDJSON model stream aborted');
      }
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let nlIndex = buffer.indexOf('\n');
      while (nlIndex !== -1) {
        const line = buffer.slice(0, nlIndex).trim();
        buffer = buffer.slice(nlIndex + 1);
        if (line.length > 0) {
          yield JSON.parse(line) as T;
        }
        nlIndex = buffer.indexOf('\n');
      }
    }

    buffer += decoder.decode();
    const rest = buffer.trim();
    if (rest.length > 0) {
      yield JSON.parse(rest) as T;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cleanup errors
    }
  }
}
