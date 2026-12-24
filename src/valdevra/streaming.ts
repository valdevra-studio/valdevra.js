import { CONTROL_CHAR_RE, HTTP_HIER_RE, UNSAFE_KEYS as UNSAFE_SSE_HEADER_KEYS } from './htmlInternals.ts';
import { escapeHtml, isSafeCspNonce } from './ssr.ts';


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
  if (!HTTP_HIER_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

const ALLOWED_PRELOAD_AS = new Set<PreloadAsset['as']>(['script', 'style', 'font', 'fetch']);

export function buildPreloadLinks(
  assets: PreloadAsset[],
  options: { nonce?: string } = {}
): {
  linkHeader: string;
  headTagsHtml: string;
} {
  const safeAssets = assets
    .filter((a) => typeof a?.href === 'string' && ALLOWED_PRELOAD_AS.has(a.as) && isSafeAssetHref(a.href))
    .map((a) => ({ ...a, href: a.href.trim() }));
  const nonceAttr = isSafeCspNonce(options.nonce) ? ` nonce="${escapeHtml(options.nonce)}"` : '';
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
    return (json ?? '{}')
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  } catch (err) {
    throw new Error(
      `Failed to serialize ${label}: ${err instanceof Error ? err.message : String(err)}`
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

function scanHtmlTagEnd(html: string, start: number): number {
  let i = start;
  let quote = 0;
  while (i < html.length) {
    const ch = html.charCodeAt(i);
    if (quote !== 0) {
      if (ch === quote) quote = 0;
    } else if (ch === 34 || ch === 39) {
      quote = ch;
    } else if (ch === 62) {
      return i + 1;
    }
    i += 1;
  }
  return html.length;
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
        return scanHtmlTagEnd(html, nextPos);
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
      let next: number;
      if (html.startsWith('<!-->', lt)) {
        next = lt + 5;
      } else if (html.startsWith('<!--->', lt)) {
        next = lt + 6;
      } else {
        const endStd = html.indexOf('-->', lt + 4);
        const endBang = html.indexOf('--!>', lt + 4);
        if (endStd >= 0 && (endBang < 0 || endStd < endBang)) {
          next = endStd + 3;
        } else if (endBang >= 0) {
          next = endBang + 4;
        } else {
          next = len;
        }
      }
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
    const tagEnd = scanHtmlTagEnd(html, nameEnd);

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

const MAX_STREAM_TIMEOUT_MS = 2_147_483_647;

export function renderStreamingSsr(options: RenderStreamingSsrOptions) {
  const encoder = new TextEncoder();
  const islands = options.islands ?? [];
  const { linkHeader, headTagsHtml } = buildPreloadLinks(options.preload ?? [], {
    nonce: options.nonce,
  });
  const maxChunkTraces = normalizePositiveStreamInt(options.maxChunkTraces, 512);
  const timeoutMs =
    options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? Math.min(MAX_STREAM_TIMEOUT_MS, Math.max(1, Math.floor(options.timeoutMs)))
      : undefined;
  const chunkTraces: StreamChunkTrace[] = [];
  const startMs = performance.now();
  let cancelled = Boolean(options.signal?.aborted);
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
        const bytes = encoder.encode(text);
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

      if (options.signal) {
        const onAbort = () => {
          cancelled = true;
          closeStream();
        };
        if (options.signal.aborted) {
          cancelled = true;
          closeStream();
          return;
        }
        options.signal.addEventListener('abort', onAbort, { once: true });
        cleanupCallbacks.add(() => options.signal?.removeEventListener('abort', onAbort));
      }

      const safeTitle = escapeHtml(options.title);
      let resolvedShell = options.shellHtml;

      for (const slot of islands) {
        const marker = `<!--island:${slot.id}-->`;
        const placeholderHtml = `<div id="v-slot-${escapeHtml(slot.id)}" data-streaming="pending">${slot.fallbackHtml}</div>`;
        if (resolvedShell.includes(marker)) {
          resolvedShell = resolvedShell.replace(marker, () => placeholderHtml);
        } else {
          resolvedShell += `\n${placeholderHtml}`;
        }
      }

      const rawLang = options.lang ?? '';
      const safeLang = escapeHtml((!CONTROL_CHAR_RE.test(rawLang) && rawLang.trim()) || 'en');
      const shellDoc = `<!doctype html>
<html lang="${safeLang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    ${headTagsHtml}
    ${options.headTags ?? ''}
  </head>
  <body>
    <div id="valdevra-stream-root">${resolvedShell}</div>`;

      if (!pushChunk('shell', shellDoc)) {
        closeStream();
        return;
      }

      const scriptNonceAttr = isSafeCspNonce(options.nonce)
        ? ` nonce="${escapeHtml(options.nonce)}"`
        : '';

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
              const slotPromise = slot.resolve();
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
  return value.replace(/[\r\n\0]/g, '');
}

function assertSafeHttpHeaderEntry(name: string, value: string): void {
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
    throw new Error(`Invalid SSE response header name "${name}"`);
  }
  if (CONTROL_CHAR_RE.test(value)) {
    throw new Error(`Invalid SSE response header value for "${name}": forbidden control characters`);
  }
}

export function formatSseFrame(payload: SseEventPayload): string {
  const lines: string[] = [];
  if (payload.id !== undefined) lines.push(`id: ${sanitizeSseField(payload.id)}`);
  if (payload.event !== undefined) lines.push(`event: ${sanitizeSseField(payload.event)}`);
  if (payload.retry !== undefined && Number.isFinite(payload.retry) && payload.retry >= 0) {
    lines.push(`retry: ${Math.floor(payload.retry)}`);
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
        `Failed to serialize SSE event data: ${err instanceof Error ? err.message : String(err)}`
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
  const encoder = new TextEncoder();
  const maxQueueSize = normalizePositiveStreamInt(options.maxQueueSize, 1024);
  const retryMs =
    options.retryMs !== undefined && Number.isFinite(options.retryMs) && options.retryMs >= 0
      ? Math.floor(options.retryMs)
      : undefined;
  const heartbeatMs =
    options.heartbeatMs !== undefined && Number.isFinite(options.heartbeatMs) && options.heartbeatMs > 0
      ? Math.min(MAX_STREAM_TIMEOUT_MS, Math.max(1, Math.floor(options.heartbeatMs)))
      : undefined;

  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  let waitingForPull = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  const queue: Uint8Array[] = [];

  const cleanup = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (options.signal) {
      options.signal.removeEventListener('abort', abortClose);
    }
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

  if (options.signal) {
    if (options.signal.aborted) {
      closed = true;
    } else {
      options.signal.addEventListener('abort', abortClose, { once: true });
    }
  }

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
            controller.enqueue(encoder.encode(`retry: ${retryMs}\n\n`));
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
            enqueueBytes(encoder.encode(': heartbeat\n\n'));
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
      return enqueueBytes(encoder.encode(formatSseFrame(payload)));
    },
    comment(text: string): boolean {
      return enqueueBytes(encoder.encode(`: ${sanitizeSseField(text)}\n\n`));
    },
    close,
    toResponse(init: { status?: number; headers?: Record<string, string> } = {}): Response {
      const mergedHeaders = new Headers(headers);
      for (const [k, v] of Object.entries(init.headers ?? {})) {
        if (UNSAFE_SSE_HEADER_KEYS.has(k.toLowerCase())) continue;
        assertSafeHttpHeaderEntry(k, v);
        mergedHeaders.set(k, v);
      }
      const status = init.status ?? 200;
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


