import { UNSAFE_KEYS as UNSAFE_MODEL_JSON_KEYS } from '../../htmlInternals.ts';
import { isPlainObject, setOwn, utf8 } from '../../runtimeInternals.ts';
import { ValdevraAiError } from '../types.ts';

const DEFAULT_MAX_STREAM_BUFFER_BYTES = 4 * 1024 * 1024;

export function sanitizeModelJson<T>(
  value: T,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): T {
  if (depth > 32) {
    throw new ValdevraAiError('MODEL_ERROR', 'Model JSON payload exceeds maximum nesting depth');
  }
  if (value === null || typeof value !== 'object') return value;
  const obj = value as object;
  if (seen.has(obj)) {
    throw new ValdevraAiError('MODEL_ERROR', 'Circular reference detected in model JSON payload');
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeModelJson(item, depth + 1, seen)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_MODEL_JSON_KEYS.has(key)) continue;
      setOwn(clean, key, sanitizeModelJson(entry, depth + 1, seen));
    }
    return clean as T;
  } finally {
    seen.delete(obj);
  }
}

export interface SseFrame {
  event?: string;
  id?: string;
  data: string;
}

export interface ParseSseStreamOptions {
  signal?: AbortSignal;
  stopOnDone?: boolean;
  maxBufferBytes?: number;
}

export interface ParseNdjsonStreamOptions {
  signal?: AbortSignal;
  maxBufferBytes?: number;
}

function normalizeMaxStreamBufferBytes(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) {
    return DEFAULT_MAX_STREAM_BUFFER_BYTES;
  }
  return Math.floor(value);
}

function assertStreamBufferWithinLimit(
  buffer: string,
  maxBufferBytes: number,
  format: 'SSE' | 'NDJSON'
): void {
  if (buffer.length > maxBufferBytes) {
    throw new ValdevraAiError(
      'MODEL_ERROR',
      `${format} stream buffer exceeded maxBufferBytes (${maxBufferBytes})`
    );
  }
  if (buffer.length * 4 > maxBufferBytes && utf8.encode(buffer).byteLength > maxBufferBytes) {
    throw new ValdevraAiError(
      'MODEL_ERROR',
      `${format} stream buffer exceeded maxBufferBytes (${maxBufferBytes})`
    );
  }
}

/**
 * Parses a Web Standard UTF-8 Server-Sent Events byte stream into frames.
 * Portable across Browser, Edge Workers, and Node.js 20+.
 */
export async function* parseSseStream(
  body: ReadableStream<Uint8Array> | null,
  options: ParseSseStreamOptions = {}
): AsyncIterable<SseFrame> {
  if (!body || typeof body.getReader !== 'function') return;
  const safeOptions: ParseSseStreamOptions = isPlainObject(options) ? options : {};
  const stopOnDone = safeOptions.stopOnDone ?? true;
  const maxBufferBytes = normalizeMaxStreamBufferBytes(safeOptions.maxBufferBytes);
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent: string | undefined;
  let currentId: string | undefined;
  let dataLines: string[] = [];
  let frameBytes = 0;

  const addFrameBytes = (chunk: string) => {
    frameBytes += utf8.encode(chunk).byteLength;
    if (frameBytes > maxBufferBytes) {
      throw new ValdevraAiError(
        'MODEL_ERROR',
        `SSE stream buffer exceeded maxBufferBytes (${maxBufferBytes})`
      );
    }
  };

  const applySseLine = (rawLine: string): boolean => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      return true;
    }
    if (!line.startsWith(':')) {
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      const rawVal = colon === -1 ? '' : line.slice(colon + 1);
      const val = rawVal.startsWith(' ') ? rawVal.slice(1) : rawVal;

      if (field === 'event') {
        addFrameBytes(val);
        currentEvent = val;
      } else if (field === 'id') {
        addFrameBytes(val);
        currentId = val;
      } else if (field === 'data') {
        addFrameBytes(dataLines.length > 0 ? `\n${val}` : val);
        dataLines.push(val);
      }
    }
    return false;
  };

  const flushFrame = (): SseFrame | null => {
    if (dataLines.length === 0 && currentEvent === undefined && currentId === undefined) {
      frameBytes = 0;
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
    frameBytes = 0;
    return frame;
  };

  try {
    while (true) {
      if (safeOptions.signal?.aborted) {
        throw new ValdevraAiError('CANCELLED', 'SSE model stream aborted');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || typeof value.indexOf !== 'function' || typeof value.byteLength !== 'number') continue;
      const firstNl = value.indexOf(10);
      const firstCr = value.indexOf(13);
      const firstBreak =
        firstNl === -1 ? firstCr : firstCr === -1 ? firstNl : Math.min(firstNl, firstCr);
      const pendingBytes = buffer.length > 0 ? utf8.encode(buffer).byteLength : 0;
      const leadBytes = firstBreak === -1 ? value.byteLength : firstBreak;
      if (pendingBytes + leadBytes > maxBufferBytes) {
        throw new ValdevraAiError(
          'MODEL_ERROR',
          `SSE stream buffer exceeded maxBufferBytes (${maxBufferBytes})`
        );
      }
      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const nlIdx = buffer.indexOf('\n');
        const crIdx = buffer.indexOf('\r');
        const idx = nlIdx === -1 ? crIdx : crIdx === -1 ? nlIdx : Math.min(nlIdx, crIdx);
        if (idx === -1) break;
        if (buffer.charCodeAt(idx) === 13 && idx === buffer.length - 1) break;
        const rawLine = buffer.slice(0, idx);
        const step = buffer.charCodeAt(idx) === 13 && buffer.charCodeAt(idx + 1) === 10 ? 2 : 1;
        buffer = buffer.slice(idx + step);
        assertStreamBufferWithinLimit(rawLine, maxBufferBytes, 'SSE');
        if (applySseLine(rawLine)) {
          const frame = flushFrame();
          if (frame) {
            if (stopOnDone && frame.data.trim() === '[DONE]') {
              return;
            }
            yield frame;
          }
        }
      }

      assertStreamBufferWithinLimit(buffer, maxBufferBytes, 'SSE');
    }

    buffer += decoder.decode();
    while (buffer.length > 0) {
      const nlIdx = buffer.indexOf('\n');
      const crIdx = buffer.indexOf('\r');
      const idx = nlIdx === -1 ? crIdx : crIdx === -1 ? nlIdx : Math.min(nlIdx, crIdx);
      if (idx === -1) {
        assertStreamBufferWithinLimit(buffer, maxBufferBytes, 'SSE');
        if (buffer.trim().length > 0) {
          applySseLine(buffer);
        }
        buffer = '';
        break;
      }
      const rawLine = buffer.slice(0, idx);
      const step = buffer.charCodeAt(idx) === 13 && buffer.charCodeAt(idx + 1) === 10 ? 2 : 1;
      buffer = buffer.slice(idx + step);
      assertStreamBufferWithinLimit(rawLine, maxBufferBytes, 'SSE');
      if (applySseLine(rawLine)) {
        const frame = flushFrame();
        if (frame) {
          if (stopOnDone && frame.data.trim() === '[DONE]') {
            return;
          }
          yield frame;
        }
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
    } finally {
      reader.releaseLock?.();
    }
  }
}

/**
 * Parses a newline-delimited JSON stream (e.g., Ollama /api/chat).
 */
export async function* parseNdjsonStream<T = Record<string, unknown>>(
  body: ReadableStream<Uint8Array> | null,
  options: ParseNdjsonStreamOptions = {}
): AsyncIterable<T> {
  if (!body || typeof body.getReader !== 'function') return;
  const safeOptions: ParseNdjsonStreamOptions = isPlainObject(options) ? options : {};
  const maxBufferBytes = normalizeMaxStreamBufferBytes(safeOptions.maxBufferBytes);
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      if (safeOptions.signal?.aborted) {
        throw new ValdevraAiError('CANCELLED', 'NDJSON model stream aborted');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || typeof value.indexOf !== 'function' || typeof value.byteLength !== 'number') continue;
      const firstNl = value.indexOf(10);
      const pendingBytes = buffer.length > 0 ? utf8.encode(buffer).byteLength : 0;
      const leadBytes = firstNl === -1 ? value.byteLength : firstNl;
      if (pendingBytes + leadBytes > maxBufferBytes) {
        throw new ValdevraAiError(
          'MODEL_ERROR',
          `NDJSON stream buffer exceeded maxBufferBytes (${maxBufferBytes})`
        );
      }
      buffer += decoder.decode(value, { stream: true });

      let nlIndex = buffer.indexOf('\n');
      while (nlIndex !== -1) {
        const rawLine = buffer.slice(0, nlIndex);
        buffer = buffer.slice(nlIndex + 1);
        assertStreamBufferWithinLimit(rawLine, maxBufferBytes, 'NDJSON');
        const line = rawLine.trim();
        if (line.length > 0) {
          let parsed: T;
          try {
            parsed = JSON.parse(line) as T;
          } catch (err) {
            throw new ValdevraAiError(
              'MODEL_ERROR',
              `Malformed NDJSON model stream line: ${err instanceof Error ? err.message : String(err)}`
            );
          }
          yield sanitizeModelJson(parsed);
        }
        nlIndex = buffer.indexOf('\n');
      }

      assertStreamBufferWithinLimit(buffer, maxBufferBytes, 'NDJSON');
    }

    buffer += decoder.decode();
    assertStreamBufferWithinLimit(buffer, maxBufferBytes, 'NDJSON');
    const rest = buffer.trim();
    if (rest.length > 0) {
      let parsedRest: T;
      try {
        parsedRest = JSON.parse(rest) as T;
      } catch (err) {
        throw new ValdevraAiError(
          'MODEL_ERROR',
          `Malformed trailing NDJSON model stream line: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      yield sanitizeModelJson(parsedRest);
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cleanup errors
    } finally {
      reader.releaseLock?.();
    }
  }
}
