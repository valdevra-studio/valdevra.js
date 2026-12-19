import { escapeHtml } from './ssr.ts';

export interface PreloadAsset {
  href: string;
  as: 'script' | 'style' | 'font' | 'fetch';
  crossOrigin?: boolean;
}

function isSafeAssetHref(href: string): boolean {
  if (/[\r\n\0<>]/.test(href)) return false;
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildPreloadLinks(assets: PreloadAsset[]): {
  linkHeader: string;
  headTagsHtml: string;
} {
  const safeAssets = assets.filter((a) => isSafeAssetHref(a.href));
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
      return `<link rel="${rel}" href="${escapeHtml(a.href)}" as="${escapeHtml(a.as)}"${co} />`;
    })
    .join('\n    ');

  return { linkHeader, headTagsHtml };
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
  const serializedProps = JSON.stringify(props ?? {}).replace(/</g, '\\u003c');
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

export function renderStreamingSsr(options: {
  title: string;
  shellHtml: string;
  preload?: PreloadAsset[];
  islands?: StreamingIslandSlot[];
}) {
  const encoder = new TextEncoder();
  const islands = options.islands ?? [];
  const { linkHeader, headTagsHtml } = buildPreloadLinks(options.preload ?? []);
  const chunkTraces: StreamChunkTrace[] = [];
  const startMs = performance.now();
  let cancelled = false;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const pushChunk = (phase: string, text: string): boolean => {
        if (cancelled || closed) return false;
        const bytes = encoder.encode(text);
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
          return false;
        }
      };

      const closeStream = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed or cancelled by consumer
        }
      };

      const safeTitle = escapeHtml(options.title);
      let resolvedShell = options.shellHtml;

      for (const slot of islands) {
        const marker = `<!--island:${slot.id}-->`;
        const placeholderHtml = `<div id="v-slot-${escapeHtml(slot.id)}" data-streaming="pending">${slot.fallbackHtml}</div>`;
        if (resolvedShell.includes(marker)) {
          resolvedShell = resolvedShell.replace(marker, placeholderHtml);
        } else {
          resolvedShell += `\n${placeholderHtml}`;
        }
      }

      const shellDoc = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    ${headTagsHtml}
  </head>
  <body>
    <div id="valdevra-stream-root">${resolvedShell}</div>`;

      if (!pushChunk('shell', shellDoc)) {
        closeStream();
        return;
      }

      if (islands.length > 0 && !cancelled && !closed) {
        await Promise.all(
          islands.map(async (slot) => {
            if (cancelled || closed) return;
            const safeSlotId = escapeHtml(slot.id);
            const safeSwapIdJson = JSON.stringify(`v-slot-${slot.id}`).replace(/</g, '\\u003c');
            const safeContentIdJson = JSON.stringify(`v-chunk-${slot.id}`).replace(/</g, '\\u003c');

            try {
              const out = await slot.resolve();
              if (cancelled || closed) return;
              const fragmentHtml = slot.islandName
                ? defineIsland(slot.islandName, out.props ?? {}, out.html).html
                : out.html;

              const chunkHtml = `\n<template id="v-chunk-${safeSlotId}">${fragmentHtml}</template><script>(function(){var s=document.getElementById(${safeSwapIdJson});var t=document.getElementById(${safeContentIdJson});if(s&&t&&t.content){s.replaceWith(t.content.cloneNode(true));t.remove();}})();</script>`;
              pushChunk(`island:${slot.id}`, chunkHtml);
            } catch (err) {
              if (cancelled || closed) return;
              const recoveredHtml = slot.onError
                ? slot.onError(err)
                : slot.errorHtml ??
                  `<div data-island-error="true" data-island-id="${safeSlotId}">Island temporarily unavailable</div>`;
              const errChunkHtml = `\n<template id="v-chunk-${safeSlotId}">${recoveredHtml}</template><script>(function(){var s=document.getElementById(${safeSwapIdJson});var t=document.getElementById(${safeContentIdJson});if(s&&t&&t.content){s.replaceWith(t.content.cloneNode(true));t.remove();}})();</script>`;
              pushChunk(`island-error:${slot.id}`, errChunkHtml);
            }
          })
        );
      }

      if (!cancelled && !closed) {
        pushChunk('tail', '\n  </body>\n</html>');
      }
      closeStream();
    },
    cancel() {
      cancelled = true;
      closed = true;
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
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return result;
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

function sanitizeSseField(value: string): string {
  return value.replace(/[\r\n]/g, '');
}

export function formatSseFrame(payload: SseEventPayload): string {
  const lines: string[] = [];
  if (payload.id !== undefined) lines.push(`id: ${sanitizeSseField(payload.id)}`);
  if (payload.event !== undefined) lines.push(`event: ${sanitizeSseField(payload.event)}`);
  if (payload.retry !== undefined && Number.isFinite(payload.retry) && payload.retry >= 0) {
    lines.push(`retry: ${Math.floor(payload.retry)}`);
  }
  const serialized =
    typeof payload.data === 'string' ? payload.data : JSON.stringify(payload.data);
  const dataLines = serialized.split(/\r?\n/);
  for (const line of dataLines) {
    lines.push(`data: ${line}`);
  }
  return `${lines.join('\n')}\n\n`;
}

export function createSseStream(options: {
  signal?: AbortSignal;
  heartbeatMs?: number;
  retryMs?: number;
} = {}) {
  const encoder = new TextEncoder();
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  const queue: Uint8Array[] = [];

  const cleanup = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (options.signal) {
      options.signal.removeEventListener('abort', close);
    }
  };

  const enqueueBytes = (bytes: Uint8Array) => {
    if (closed) return false;
    if (controllerRef) {
      try {
        controllerRef.enqueue(bytes);
        return true;
      } catch {
        closed = true;
        cleanup();
        return false;
      }
    }
    queue.push(bytes);
    return true;
  };

  const close = () => {
    if (closed) return;
    closed = true;
    cleanup();
    if (controllerRef) {
      try {
        controllerRef.close();
      } catch {
        // Stream already closed by consumer
      }
    }
  };

  if (options.signal) {
    if (options.signal.aborted) {
      closed = true;
    } else {
      options.signal.addEventListener('abort', close, { once: true });
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
      if (options.retryMs !== undefined && options.retryMs >= 0) {
        controller.enqueue(encoder.encode(`retry: ${Math.floor(options.retryMs)}\n\n`));
      }
      while (queue.length > 0 && !closed) {
        const chunk = queue.shift();
        if (chunk) controller.enqueue(chunk);
      }
      if (closed) {
        try {
          controller.close();
        } catch {
          // Ignore double close
        }
        return;
      }
      if (options.heartbeatMs !== undefined && options.heartbeatMs > 0) {
        heartbeatTimer = setInterval(() => {
          enqueueBytes(encoder.encode(': heartbeat\n\n'));
        }, options.heartbeatMs);
      }
    },
    cancel() {
      close();
    },
  });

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
      return new Response(stream, {
        status: init.status ?? 200,
        headers: { ...headers, ...(init.headers ?? {}) },
      });
    },
  };
}

