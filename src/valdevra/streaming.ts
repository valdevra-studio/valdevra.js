import { escapeHtml } from './ssr.ts';

export interface PreloadAsset {
  href: string;
  as: 'script' | 'style' | 'font' | 'fetch';
  crossOrigin?: boolean;
}

function isSafeAssetHref(href: string): boolean {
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

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const pushChunk = (phase: string, text: string) => {
        const bytes = encoder.encode(text);
        chunkTraces.push({
          phase,
          elapsedMs: Number((performance.now() - startMs).toFixed(2)),
          bytes: bytes.byteLength,
          preview: text.trim().slice(0, 140),
        });
        controller.enqueue(bytes);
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

      pushChunk('shell', shellDoc);

      if (islands.length > 0) {
        await Promise.all(
          islands.map(async (slot) => {
            const safeSlotId = escapeHtml(slot.id);
            const safeSwapIdJson = JSON.stringify(`v-slot-${slot.id}`).replace(/</g, '\\u003c');
            const safeContentIdJson = JSON.stringify(`v-chunk-${slot.id}`).replace(/</g, '\\u003c');

            try {
              const out = await slot.resolve();
              const fragmentHtml = slot.islandName
                ? defineIsland(slot.islandName, out.props ?? {}, out.html).html
                : out.html;

              const chunkHtml = `\n<template id="v-chunk-${safeSlotId}">${fragmentHtml}</template><script>(function(){var s=document.getElementById(${safeSwapIdJson});var t=document.getElementById(${safeContentIdJson});if(s&&t&&t.content){s.replaceWith(t.content.cloneNode(true));t.remove();}})();</script>`;
              pushChunk(`island:${slot.id}`, chunkHtml);
            } catch (err) {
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

      pushChunk('tail', '\n  </body>\n</html>');
      controller.close();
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
