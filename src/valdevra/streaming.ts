import {
  CONTROL_CHAR_RE,
  escapeHtmlAttr as escapeHtml,
  escapeJsonForScript,
  hasHttpUserinfo,
  HTML_COMMENT_RE,
  HTTP_HEADER_TOKEN_RE,
  HTTP_HIER_RE,
  safeNonceAttr,
  scanTagEnd,
  UNSAFE_KEYS as UNSAFE_SSE_HEADER_KEYS,
} from './htmlInternals.ts';
import { bindAbortSignal, formatErrorMessage, isPlainObject, MAX_SAFE_TIMER_MS, toSafeString, utf8 } from './runtimeInternals.ts';


export interface PreloadAsset {
  href: string;
  as: 'script' | 'style' | 'font' | 'fetch';
  crossOrigin?: boolean;
}

function isSafeAssetHref(href: string): boolean {
  if (CONTROL_CHAR_RE.test(href) || /[<>]/.test(href)) return false;
  const trimmed = href.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  const pathPart = trimmed.split('?')[0].split('#')[0];
  if (/[;,\\]/.test(pathPart)) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  return HTTP_HIER_RE.test(trimmed) && !hasHttpUserinfo(trimmed);
}

const ALLOWED_PRELOAD_AS = new Set<PreloadAsset['as']>(['script', 'style', 'font', 'fetch']);

export function buildPreloadLinks(
  assets: PreloadAsset[],
  options: { nonce?: string } = {}
): {
  linkHeader: string;
  headTagsHtml: string;
} {
  const safeInput = Array.isArray(assets) ? assets : [];
  const safeOptions =
    options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const safeAssets = safeInput
    .filter((a) => typeof a?.href === 'string' && ALLOWED_PRELOAD_AS.has(a.as) && isSafeAssetHref(a.href))
    .map((a) => ({ ...a, href: a.href.trim() }));
  const nonceAttr = safeNonceAttr(safeOptions.nonce);
  const linkHeader = safeAssets
    .map((a) => {
      const rel = a.as === 'script' ? 'modulepreload' : 'preload';
      const co = a.crossOrigin ? '; crossorigin' : '';
      return `<${a.href}>; rel=${rel}; as=${a.as}${co}`;
    })
    .join(', ');

  const headTagsHtml = safeAssets
    .map((a) => {
      const rel = a.as === 'script' ? 'modulepreload' : 'preload';
      const co = a.crossOrigin ? ' crossorigin="anonymous"' : '';
      return `<link rel="${rel}" href="${escapeHtml(a.href)}" as="${escapeHtml(a.as)}"${co}${nonceAttr} />`;
    })
    .join('\n    ');

  return { linkHeader, headTagsHtml };
}

function normalizePositiveStreamInt(
  value: number | undefined,
  fallback: number,
  min = 1
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(min, Math.floor(fallback));
  }
  const n = Math.floor(value);
  return n >= min ? n : Math.max(min, Math.floor(fallback));
}

function serializeIslandJson(value: unknown, label: string): string {
  try {
    const json = JSON.stringify(value);
    return escapeJsonForScript(json ?? '{}');
  } catch (err) {
    throw new Error(
      `Failed to serialize ${label}: ${formatErrorMessage(err)}`
    );
  }
}

const RAW_TEXT_TEMPLATE_IGNORE_TAGS = new Set([
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
  'noembed',
  'noframes',
  'iframe',
]);

function isHtmlTagNameChar(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 45 || // -
    code === 46 || // .
    code === 58 || // :
    code === 95 // _
  );
}

function findRawTextCloseEnd(html: string, from: number, tagName: string): number {
  const len = html.length;
  const tagLen = tagName.length;
  let i = from;
  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt < 0) return len;
    if (
      lt + 2 + tagLen <= len &&
      html.charCodeAt(lt + 1) === 47 &&
      html.slice(lt + 2, lt + 2 + tagLen).toLowerCase() === tagName
    ) {
      const nextPos = lt + 2 + tagLen;
      if (nextPos >= len) return len;
      const nextCh = html.charCodeAt(nextPos);
      if (nextCh === 62 || nextCh === 47 || nextCh <= 32) {
        const gt = scanTagEnd(html, nextPos - 1);
        return gt < 0 ? len : gt + 1;
      }
    }
    i = lt + 1;
  }
  return len;
}

function neutralizeUnmatchedTemplateClose(html: string): string {
  const len = html.length;
  let depth = 0;
  let i = 0;
  let out = '';

  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      out += html.slice(i);
      break;
    }
    if (lt > i) {
      out += html.slice(i, lt);
    }

    if (html.startsWith('<!--', lt)) {
      HTML_COMMENT_RE.lastIndex = lt;
      const cm = HTML_COMMENT_RE.exec(html);
      const next = cm ? lt + cm[0].length : len;
      out += html.slice(lt, next);
      i = next;
      continue;
    }
    if (html.startsWith('<![CDATA[', lt)) {
      const endCdata = html.indexOf(']]>', lt + 9);
      const next = endCdata >= 0 ? endCdata + 3 : len;
      out += html.slice(lt, next);
      i = next;
      continue;
    }
    if (lt + 1 < len && (html.charCodeAt(lt + 1) === 33 || html.charCodeAt(lt + 1) === 63)) {
      const endDecl = html.indexOf('>', lt + 2);
      const next = endDecl >= 0 ? endDecl + 1 : len;
      out += html.slice(lt, next);
      i = next;
      continue;
    }

    const isClose = lt + 1 < len && html.charCodeAt(lt + 1) === 47;
    const nameStart = lt + (isClose ? 2 : 1);
    if (nameStart >= len) {
      out += html.slice(lt);
      break;
    }
    const firstCode = html.charCodeAt(nameStart);
    const isAsciiAlpha = (firstCode >= 65 && firstCode <= 90) || (firstCode >= 97 && firstCode <= 122);
    if (!isAsciiAlpha) {
      out += '<';
      i = lt + 1;
      continue;
    }

    let nameEnd = nameStart + 1;
    while (nameEnd < len && isHtmlTagNameChar(html.charCodeAt(nameEnd))) {
      nameEnd += 1;
    }
    const tagName = html.slice(nameStart, nameEnd).toLowerCase();
    const gt = scanTagEnd(html, nameEnd - 1);
    const tagEnd = gt < 0 ? len : gt + 1;

    if (tagName === 'template') {
      if (isClose) {
        if (depth > 0) {
          depth -= 1;
          out += html.slice(lt, tagEnd);
        } else {
          out += `&lt;${html.slice(lt + 1, tagEnd)}`;
        }
      } else {
        depth += 1;
        out += html.slice(lt, tagEnd);
      }
      i = tagEnd;
      continue;
    }

    if (!isClose && RAW_TEXT_TEMPLATE_IGNORE_TAGS.has(tagName)) {
      const blockEnd = findRawTextCloseEnd(html, tagEnd, tagName);
      out += html.slice(lt, blockEnd);
      i = blockEnd;
      continue;
    }

    out += html.slice(lt, tagEnd);
    i = tagEnd;
  }

  return out;
}

export function defineIsland<TProps extends Record<string, unknown>>(
  name: string,
  props: TProps,
  fallbackHtml = ''
): {
  name: string;
  props: TProps;
  html: string;
} {
  const safeName = escapeHtml(name);
  const serializedProps = serializeIslandJson(props ?? {}, `island "${name}" props`);
  const html = `<valdevra-island data-island="${safeName}" data-props="${escapeHtml(
    serializedProps
  )}">${fallbackHtml}</valdevra-island>`;

  return {
    name,
    props,
    html,
  };
}

export interface StreamingIslandSlot {
  id: string;
  islandName?: string;
  fallbackHtml: string;
  errorHtml?: string;
  onError?: (err: unknown) => string;
  resolve: () => Promise<{
    html: string;
    props?: Record<string, unknown>;
  }>;
}

export interface StreamChunkTrace {
  phase: string;
  elapsedMs: number;
  bytes: number;
  preview: string;
}

export interface RenderStreamingSsrOptions {
  title: string;
  lang?: string;
  headTags?: string;
  shellHtml: string;
  preload?: PreloadAsset[];
  islands?: StreamingIslandSlot[];
  timeoutMs?: number;
  signal?: AbortSignal;
  nonce?: string;
  maxChunkTraces?: number;
}



export function renderStreamingSsr(options: RenderStreamingSsrOptions) {
  const safeOptions = isPlainObject(options) ? options : ({} as RenderStreamingSsrOptions);
  const rawIslands = Array.isArray(safeOptions.islands) ? safeOptions.islands : [];
  const islands = rawIslands.filter(
    (s): s is StreamingIslandSlot => Boolean(s && typeof s === 'object' && typeof s.id === 'string')
  );
  const { linkHeader, headTagsHtml } = buildPreloadLinks(
    Array.isArray(safeOptions.preload) ? safeOptions.preload : [],
    { nonce: safeOptions.nonce }
  );
  const maxChunkTraces = normalizePositiveStreamInt(safeOptions.maxChunkTraces, 512);
  const timeoutMs =
    safeOptions.timeoutMs !== undefined && Number.isFinite(safeOptions.timeoutMs) && safeOptions.timeoutMs > 0
      ? Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(safeOptions.timeoutMs)))
      : undefined;
  const chunkTraces: StreamChunkTrace[] = [];
  const startMs = performance.now();
  const signalObj =
    safeOptions.signal && typeof safeOptions.signal === 'object' ? safeOptions.signal : undefined;
  let cancelled = Boolean(signalObj?.aborted);
  let closed = false;
  const cleanupCallbacks = new Set<() => void>();

  const runCleanup = () => {
    for (const fn of cleanupCallbacks) {
      try {
        fn();
      } catch {
        // Best-effort timer/signal cleanup
      }
    }
    cleanupCallbacks.clear();
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const pushChunk = (phase: string, text: string): boolean => {
        if (cancelled || closed) return false;
        const bytes = utf8.encode(text);
        if (chunkTraces.length >= maxChunkTraces) {
          chunkTraces.shift();
        }
        chunkTraces.push({
          phase,
          elapsedMs: Number((performance.now() - startMs).toFixed(2)),
          bytes: bytes.byteLength,
          preview: text.trim().slice(0, 140),
        });
        try {
          controller.enqueue(bytes);
          return true;
        } catch {
          cancelled = true;
          closed = true;
          runCleanup();
          return false;
        }
      };

      const closeStream = () => {
        runCleanup();
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed or cancelled by consumer
        }
      };

      if (signalObj) {
        const unbindAbort = bindAbortSignal(signalObj, () => {
          cancelled = true;
          closeStream();
        });
        if (unbindAbort) cleanupCallbacks.add(unbindAbort);
        if (cancelled || closed) return;
      }

      const safeTitle = escapeHtml(toSafeString(safeOptions.title ?? ''));
      let resolvedShell = typeof safeOptions.shellHtml === 'string' ? safeOptions.shellHtml : '';

      for (const slot of islands) {
        const marker = `<!--island:${slot.id}-->`;
        const fallbackHtml = typeof slot.fallbackHtml === 'string' ? slot.fallbackHtml : '';
        const placeholderHtml = `<div id="v-slot-${escapeHtml(slot.id)}" data-streaming="pending">${fallbackHtml}</div>`;
        if (resolvedShell.includes(marker)) {
          resolvedShell = resolvedShell.replace(marker, () => placeholderHtml);
        } else {
          resolvedShell += `\n${placeholderHtml}`;
        }
      }

      const rawLang = typeof safeOptions.lang === 'string' ? safeOptions.lang : '';
      const safeLang = escapeHtml((!CONTROL_CHAR_RE.test(rawLang) && rawLang.trim()) || 'en');
      const customHeadTags = typeof safeOptions.headTags === 'string' ? safeOptions.headTags : '';
      const shellDoc = `<!doctype html>
<html lang="${safeLang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    ${headTagsHtml}
    ${customHeadTags}
  </head>
  <body>
    <div id="valdevra-stream-root">${resolvedShell}</div>`;

      if (!pushChunk('shell', shellDoc)) {
        closeStream();
        return;
      }

      const scriptNonceAttr = safeNonceAttr(safeOptions.nonce);

      if (islands.length > 0 && !cancelled && !closed) {
        let abortSlotTimer: (() => void) | undefined;
        let timeoutError: Error | null = null;
        const timeoutPromise =
          timeoutMs !== undefined
            ? new Promise<never>((_resolve, reject) => {
                const timer = setTimeout(() => {
                  timeoutError = new Error(`Streaming island timed out after ${timeoutMs}ms`);
                  reject(timeoutError);
                }, timeoutMs);
                const clear = () => clearTimeout(timer);
                cleanupCallbacks.add(clear);
                abortSlotTimer = clear;
              })
            : null;
        timeoutPromise?.catch(() => {
          // Prevent unhandled rejection when all islands finish before timeout
        });

        await Promise.all(
          islands.map(async (slot) => {
            if (cancelled || closed) return;
            const safeSlotId = escapeHtml(slot.id);
            const safeSwapIdJson = serializeIslandJson(`v-slot-${slot.id}`, 'slot swap id');
            const safeContentIdJson = serializeIslandJson(`v-chunk-${slot.id}`, 'slot chunk id');

            try {
              if (typeof slot.resolve !== 'function') {
                throw new TypeError(`Streaming island "${slot.id}" resolver is not a function`);
              }
              const slotPromise = Promise.resolve(slot.resolve());
              if (timeoutPromise) {
                slotPromise.catch(() => {
                  // Prevent unhandled rejection if slot rejects after timeout wins the race
                });
              }
              const out = timeoutPromise
                ? await Promise.race([slotPromise, timeoutPromise])
                : await slotPromise;
              if (cancelled || closed) return;
              const fragmentHtml = slot.islandName
                ? defineIsland(slot.islandName, out.props ?? {}, out.html).html
                : out.html;
              const safeTemplateInner = neutralizeUnmatchedTemplateClose(fragmentHtml);

              const chunkHtml = `\n<template id="v-chunk-${safeSlotId}">${safeTemplateInner}</template><script${scriptNonceAttr}>(function(){var s=document.getElementById(${safeSwapIdJson});var t=document.getElementById(${safeContentIdJson});if(s&&t&&t.content){s.replaceWith(t.content.cloneNode(true));t.remove();}})();</script>`;
              pushChunk(`island:${slot.id}`, chunkHtml);
            } catch (err) {
              if (cancelled || closed) return;
              const slotTimedOut = timeoutError !== null && err === timeoutError;
              const defaultErrorHtml =
                slot.errorHtml ??
                `<div data-island-error="true" data-island-id="${safeSlotId}"${
                  slotTimedOut ? ' data-island-timeout="true"' : ''
                }>Island temporarily unavailable</div>`;
              let recoveredHtml = defaultErrorHtml;
              if (slot.onError) {
                try {
                  recoveredHtml = slot.onError(err);
                } catch {
                  recoveredHtml = defaultErrorHtml;
                }
              }
              const safeErrInner = neutralizeUnmatchedTemplateClose(recoveredHtml);
              const errChunkHtml = `\n<template id="v-chunk-${safeSlotId}">${safeErrInner}</template><script${scriptNonceAttr}>(function(){var s=document.getElementById(${safeSwapIdJson});var t=document.getElementById(${safeContentIdJson});if(s&&t&&t.content){s.replaceWith(t.content.cloneNode(true));t.remove();}})();</script>`;
              pushChunk(`${slotTimedOut ? 'island-timeout' : 'island-error'}:${slot.id}`, errChunkHtml);
            }
          })
        );
        abortSlotTimer?.();
      }

      if (!cancelled && !closed) {
        pushChunk('tail', '\n  </body>\n</html>');
      }
      closeStream();
    },
    cancel() {
      cancelled = true;
      closed = true;
      runCleanup();
    },
  });

  const headers: Record<string, string> = {
    'content-type': 'text/html; charset=utf-8',
    'x-valdevra-streaming': 'chunked',
    ...(linkHeader ? { link: linkHeader } : {}),
  };

  async function collectText(): Promise<string> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let result = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        result += decoder.decode(value, { stream: true });
      }
      result += decoder.decode();
      return result;
    } finally {
      reader.releaseLock();
    }
  }

  return {
    stream,
    headers,
    collectText,
    getChunkTraces: () => [...chunkTraces],
  };
}

export interface SseEventPayload {
  id?: string;
  event?: string;
  data: unknown;
  retry?: number;
}

export interface CreateSseStreamOptions {
  signal?: AbortSignal;
  heartbeatMs?: number;
  retryMs?: number;
  maxQueueSize?: number;
}

function sanitizeSseField(value: string): string {
  return typeof value === 'string' ? value.replace(/[\r\n\0]/g, '') : '';
}

function assertSafeHttpHeaderEntry(name: string, value: string): void {
  if (!HTTP_HEADER_TOKEN_RE.test(name)) {
    throw new Error(`Invalid SSE response header name "${name}"`);
  }
  if (typeof value !== 'string' || CONTROL_CHAR_RE.test(value)) {
    throw new Error(`Invalid SSE response header value for "${name}": forbidden control characters`);
  }
}

export function formatSseFrame(payload: SseEventPayload): string {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('formatSseFrame: payload must be a plain object');
  }
  const lines: string[] = [];
  if (typeof payload.id === 'string') lines.push(`id: ${sanitizeSseField(payload.id)}`);
  if (typeof payload.event === 'string') lines.push(`event: ${sanitizeSseField(payload.event)}`);
  if (payload.retry !== undefined && Number.isFinite(payload.retry) && payload.retry >= 0) {
    const retryInt = Math.floor(payload.retry);
    if (Number.isSafeInteger(retryInt)) {
      lines.push(`retry: ${retryInt}`);
    }
  }
  let serialized: string;
  if (typeof payload.data === 'string') {
    serialized = payload.data;
  } else {
    try {
      const json = JSON.stringify(payload.data);
      serialized = (json ?? 'null')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
    } catch (err) {
      throw new TypeError(
        `Failed to serialize SSE event data: ${formatErrorMessage(err)}`
      );
    }
  }
  const dataLines = serialized.split(/\r\n|\r|\n/);
  for (const line of dataLines) {
    lines.push(`data: ${line}`);
  }
  return `${lines.join('\n')}\n\n`;
}

export function createSseStream(options: CreateSseStreamOptions = {}) {
  const safeStreamOptions = (isPlainObject(options) ? options : {}) as CreateSseStreamOptions;
  const signalObj =
    safeStreamOptions.signal && typeof safeStreamOptions.signal === 'object'
      ? (safeStreamOptions.signal as AbortSignal)
      : undefined;
  const maxQueueSize = normalizePositiveStreamInt(safeStreamOptions.maxQueueSize, 1024);
  const retryMs =
    safeStreamOptions.retryMs !== undefined &&
    Number.isFinite(safeStreamOptions.retryMs) &&
    safeStreamOptions.retryMs >= 0
      ? (() => {
          const n = Math.floor(safeStreamOptions.retryMs);
          return Number.isSafeInteger(n) ? n : undefined;
        })()
      : undefined;
  const heartbeatMs =
    safeStreamOptions.heartbeatMs !== undefined &&
    Number.isFinite(safeStreamOptions.heartbeatMs) &&
    safeStreamOptions.heartbeatMs > 0
      ? Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(safeStreamOptions.heartbeatMs)))
      : undefined;

  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  let waitingForPull = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let unbindAbort: (() => void) | undefined;
  const queue: Uint8Array[] = [];

  const cleanup = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    unbindAbort?.();
    unbindAbort = undefined;
  };

  const enqueueBytes = (bytes: Uint8Array) => {
    if (closed) return false;
    if (controllerRef && waitingForPull && queue.length === 0) {
      waitingForPull = false;
      try {
        controllerRef.enqueue(bytes);
        return true;
      } catch {
        closed = true;
        queue.length = 0;
        cleanup();
        return false;
      }
    }
    if (queue.length >= maxQueueSize) {
      queue.shift();
    }
    queue.push(bytes);
    return true;
  };

  const close = () => {
    if (closed) return;
    closed = true;
    waitingForPull = false;
    cleanup();
    if (controllerRef) {
      while (queue.length > 0) {
        const chunk = queue.shift();
        if (chunk) {
          try {
            controllerRef.enqueue(chunk);
          } catch {
            queue.length = 0;
            break;
          }
        }
      }
      try {
        controllerRef.close();
      } catch {
        // Stream already closed by consumer
      }
    } else {
      queue.length = 0;
    }
  };

  const abortClose = () => {
    queue.length = 0;
    close();
  };

  unbindAbort = bindAbortSignal(signalObj, abortClose);

  const stream = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        controllerRef = controller;
        if (closed) {
          queue.length = 0;
          try {
            controller.close();
          } catch {
            // Ignore double close
          }
          return;
        }
        if (retryMs !== undefined) {
          try {
            controller.enqueue(utf8.encode(`retry: ${retryMs}\n\n`));
          } catch {
            closed = true;
            queue.length = 0;
            cleanup();
            return;
          }
        }
        if (heartbeatMs !== undefined) {
          heartbeatTimer = setInterval(() => {
            if (queue.length > 0) return;
            enqueueBytes(utf8.encode(': heartbeat\n\n'));
          }, heartbeatMs);
        }
      },
      pull(controller) {
        if (queue.length > 0) {
          const chunk = queue.shift();
          if (chunk) {
            try {
              controller.enqueue(chunk);
            } catch {
              closed = true;
              queue.length = 0;
              cleanup();
              return;
            }
          }
          waitingForPull = false;
          return;
        }
        if (closed) {
          try {
            controller.close();
          } catch {
            // Ignore double close
          }
          return;
        }
        waitingForPull = true;
      },
      cancel() {
        queue.length = 0;
        close();
      },
    },
    { highWaterMark: 0 }
  );

  const headers: Record<string, string> = {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-valdevra-streaming': 'sse',
  };

  return {
    stream,
    headers,
    isClosed: () => closed,
    send(payload: SseEventPayload): boolean {
      return enqueueBytes(utf8.encode(formatSseFrame(payload)));
    },
    comment(text: string): boolean {
      return enqueueBytes(utf8.encode(`: ${sanitizeSseField(text)}\n\n`));
    },
    close,
    toResponse(init: { status?: number; headers?: Record<string, string> } = {}): Response {
      const safeInit = isPlainObject(init) ? init : {};
      const rawStatus = safeInit.status;
      const status = rawStatus === undefined ? 200 : rawStatus;
      if (
        typeof status !== 'number' ||
        !Number.isInteger(status) ||
        (status !== 101 && (status < 200 || status > 599))
      ) {
        throw new RangeError(`Invalid SSE response status code: ${toSafeString(rawStatus, 'invalid')}`);
      }
      const safeHeaders = isPlainObject(safeInit.headers) ? safeInit.headers : {};
      const mergedHeaders = new Headers(headers);
      for (const [k, v] of Object.entries(safeHeaders)) {
        if (UNSAFE_SSE_HEADER_KEYS.has(k.toLowerCase())) continue;
        assertSafeHttpHeaderEntry(k, v as string);
        mergedHeaders.set(k, v as string);
      }
      if (status === 101 || status === 204 || status === 205 || status === 304) {
        abortClose();
        mergedHeaders.delete('content-length');
        mergedHeaders.delete('transfer-encoding');
        return new Response(null, { status, headers: mergedHeaders });
      }
      return new Response(stream, {
        status,
        headers: mergedHeaders,
      });
    },
  };
}


