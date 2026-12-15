import React, { createElement, Fragment } from 'react';

// ---------------------------------------------------------------------------
// Valdevra React Server Components — Browser-Safe Flight Wire Client
// ---------------------------------------------------------------------------

export interface FlightModuleChunkPayload {
  id: string;
  name: string;
  chunks: string[];
}

export interface FlightErrorChunkPayload {
  message: string;
  digest?: string;
}

export type RscFlightFrame =
  | { chunkId: number; tag: 'M'; payload: FlightModuleChunkPayload; raw: string }
  | { chunkId: number; tag: 'S'; payload: string; raw: string }
  | { chunkId: number; tag: 'J'; payload: unknown; raw: string }
  | { chunkId: number; tag: 'E'; payload: FlightErrorChunkPayload; raw: string };

export interface DecodedRscPayload {
  root: unknown;
  chunks: Record<number, unknown>;
  modules: Record<number, FlightModuleChunkPayload>;
  symbols: Record<number, string>;
  errors: Record<number, FlightErrorChunkPayload>;
  frames: RscFlightFrame[];
}

export function parseRscFlightLine(line: string): RscFlightFrame | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx <= 0) return null;

  const chunkId = Number.parseInt(trimmed.slice(0, colonIdx), 10);
  if (!Number.isFinite(chunkId)) return null;

  const body = trimmed.slice(colonIdx + 1);
  if (!body) return null;

  const first = body[0];
  if (first === 'M' || first === 'S' || first === 'E') {
    const parsed = JSON.parse(body.slice(1));
    if (first === 'M') {
      return { chunkId, tag: 'M', payload: parsed as FlightModuleChunkPayload, raw: trimmed };
    }
    if (first === 'S') {
      return { chunkId, tag: 'S', payload: String(parsed), raw: trimmed };
    }
    return { chunkId, tag: 'E', payload: parsed as FlightErrorChunkPayload, raw: trimmed };
  }

  return {
    chunkId,
    tag: 'J',
    payload: JSON.parse(body),
    raw: trimmed,
  };
}

export function createEmptyDecodedRscPayload(): DecodedRscPayload {
  return {
    root: null,
    chunks: {},
    modules: {},
    symbols: {},
    errors: {},
    frames: [],
  };
}

export function applyFlightFrame(state: DecodedRscPayload, frame: RscFlightFrame): DecodedRscPayload {
  const next: DecodedRscPayload = {
    root: state.root,
    chunks: { ...state.chunks },
    modules: { ...state.modules },
    symbols: { ...state.symbols },
    errors: { ...state.errors },
    frames: [...state.frames, frame],
  };

  if (frame.tag === 'M') {
    next.modules[frame.chunkId] = frame.payload;
  } else if (frame.tag === 'S') {
    next.symbols[frame.chunkId] = frame.payload;
  } else if (frame.tag === 'E') {
    next.errors[frame.chunkId] = frame.payload;
  } else {
    next.chunks[frame.chunkId] = frame.payload;
    if (frame.chunkId === 0) {
      next.root = frame.payload;
    }
  }
  return next;
}

export function decodeRscFlightText(payload: string): DecodedRscPayload {
  let state = createEmptyDecodedRscPayload();
  const lines = payload.split('\n');
  for (const line of lines) {
    const frame = parseRscFlightLine(line);
    if (frame) {
      state = applyFlightFrame(state, frame);
    }
  }
  return state;
}

export async function consumeRscFlightStream(
  stream: ReadableStream<Uint8Array>,
  onFrame?: (frame: RscFlightFrame, snapshot: DecodedRscPayload) => void
): Promise<DecodedRscPayload> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let state = createEmptyDecodedRscPayload();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl = buffer.indexOf('\n');
    while (nl >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      const frame = parseRscFlightLine(line);
      if (frame) {
        state = applyFlightFrame(state, frame);
        onFrame?.(frame, state);
      }
      nl = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    const frame = parseRscFlightLine(buffer);
    if (frame) {
      state = applyFlightFrame(state, frame);
      onFrame?.(frame, state);
    }
  }
  return state;
}

export async function callRscAction<TArgs = unknown, TResult = unknown>(options: {
  endpoint: string;
  actionId: string;
  args?: TArgs;
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; actionId: string; result?: TResult; error?: string }> {
  const f = options.fetchImpl ?? globalThis.fetch;
  const res = await f(options.endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-valdevra-action': options.actionId,
      ...(options.headers ?? {}),
    },
    body: JSON.stringify({
      actionId: options.actionId,
      args: options.args ?? {},
    }),
  });
  return (await res.json()) as {
    ok: boolean;
    actionId: string;
    result?: TResult;
    error?: string;
  };
}

// ---------------------------------------------------------------------------
// React Flight Tree Reconstructor (<ValdevraRscOutlet />)
// ---------------------------------------------------------------------------

export type RscClientComponentMap = Record<string, React.ComponentType<any>>;

function reconstructFlightNode(
  node: unknown,
  payload: DecodedRscPayload,
  clientRegistry: RscClientComponentMap,
  keySeed = '0'
): React.ReactNode {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return null;
  }
  if (typeof node === 'number') {
    return String(node);
  }
  if (typeof node === 'string') {
    if (node.startsWith('$$')) {
      return node.slice(1);
    }
    if (node.startsWith('$@')) {
      const targetChunk = Number.parseInt(node.slice(2), 10);
      if (targetChunk in payload.errors) {
        const errInfo = payload.errors[targetChunk];
        return createElement(
          'div',
          {
            key: `rsc-err-${targetChunk}`,
            'data-rsc-error': 'true',
            className: 'rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800',
          },
          `${errInfo.message}${errInfo.digest ? ` (${errInfo.digest})` : ''}`
        );
      }
      if (targetChunk in payload.chunks) {
        return reconstructFlightNode(
          payload.chunks[targetChunk],
          payload,
          clientRegistry,
          `chunk-${targetChunk}`
        );
      }
      return null;
    }
    return node;
  }

  if (Array.isArray(node)) {
    if (node[0] === '$' && typeof node[1] === 'string') {
      const rawType = node[1];
      const elemKey = (node[2] as string | null | undefined) ?? keySeed;
      const rawProps = (node[3] ?? {}) as Record<string, unknown>;

      // Resolve Suspense symbol ($<chunkId>)
      if (/^\$\d+$/.test(rawType)) {
        const symId = Number.parseInt(rawType.slice(1), 10);
        if (payload.symbols[symId] === 'react.suspense') {
          const children = rawProps.children;
          const fallback = rawProps.fallback;
          const isPending =
            typeof children === 'string' &&
            children.startsWith('$@') &&
            !(Number.parseInt(children.slice(2), 10) in payload.chunks) &&
            !(Number.parseInt(children.slice(2), 10) in payload.errors);
          if (isPending) {
            return reconstructFlightNode(fallback, payload, clientRegistry, `${elemKey}-fb`);
          }
          return createElement(
            Fragment,
            { key: elemKey },
            reconstructFlightNode(children, payload, clientRegistry, `${elemKey}-ch`)
          );
        }
      }

      const resolvedChildren =
        rawProps.children !== undefined
          ? Array.isArray(rawProps.children) && rawProps.children[0] !== '$'
            ? rawProps.children.map((ch, idx) =>
                reconstructFlightNode(ch, payload, clientRegistry, `${elemKey}-${idx}`)
              )
            : reconstructFlightNode(rawProps.children, payload, clientRegistry, `${elemKey}-child`)
          : undefined;

      const cleanProps: Record<string, unknown> = { key: elemKey };
      for (const [k, v] of Object.entries(rawProps)) {
        if (k === 'children' || k === 'fallback') continue;
        cleanProps[k] = v;
      }

      // Client Reference ($L<chunkId>)
      if (rawType.startsWith('$L')) {
        const modChunkId = Number.parseInt(rawType.slice(2), 10);
        const modInfo = payload.modules[modChunkId];
        const Comp = modInfo ? clientRegistry[modInfo.id] ?? clientRegistry[modInfo.name] : undefined;
        if (Comp) {
          return resolvedChildren !== undefined
            ? createElement(Comp, cleanProps, resolvedChildren)
            : createElement(Comp, cleanProps);
        }
        return createElement(
          'div',
          {
            key: elemKey,
            'data-rsc-client-missing': modInfo?.id ?? rawType,
            className: 'rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800',
          },
          `Unregistered Client Reference: ${modInfo?.id ?? rawType}`
        );
      }

      return resolvedChildren !== undefined
        ? createElement(rawType, cleanProps, resolvedChildren)
        : createElement(rawType, cleanProps);
    }

    return createElement(
      Fragment,
      { key: keySeed },
      node.map((item, idx) =>
        reconstructFlightNode(item, payload, clientRegistry, `${keySeed}-${idx}`)
      )
    );
  }

  return null;
}

export interface ValdevraRscOutletProps {
  payload: DecodedRscPayload | string;
  clientRegistry?: RscClientComponentMap;
}

export function ValdevraRscOutlet({
  payload,
  clientRegistry = {},
}: ValdevraRscOutletProps) {
  const decoded = typeof payload === 'string' ? decodeRscFlightText(payload) : payload;
  return createElement(
    Fragment,
    null,
    reconstructFlightNode(decoded.root, decoded, clientRegistry, 'root')
  );
}
