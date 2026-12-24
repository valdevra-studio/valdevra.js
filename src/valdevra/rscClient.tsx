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

const UNSAFE_FLIGHT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const UNSAFE_INTRINSIC_PROPS = new Set([
  'dangerouslysetinnerhtml',
  'srcdoc',
  'innerhtml',
  'outerhtml',
]);
const URL_BEARING_PROPS = new Set([
  'href',
  'src',
  'action',
  'formaction',
  'xlink:href',
  'xlinkhref',
  'background',
  'poster',
  'data',
  'cite',
]);
const SRCSET_PROPS = new Set(['srcset', 'imagesrcset']);
const NON_NEGATIVE_INT_RE = /^\d+$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const MAX_FLIGHT_RECONSTRUCT_DEPTH = 64;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeFlightJson<T = unknown>(
  value: T,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet()
): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (depth > MAX_FLIGHT_RECONSTRUCT_DEPTH || ancestors.has(value as object)) {
    return null as unknown as T;
  }
  ancestors.add(value as object);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeFlightJson(item, depth + 1, ancestors)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_FLIGHT_KEYS.has(k)) continue;
      Object.defineProperty(clean, k, {
        value: sanitizeFlightJson(v, depth + 1, ancestors),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return clean as T;
  } finally {
    ancestors.delete(value as object);
  }
}

function unescapeFlightPropValue(
  value: unknown,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet()
): unknown {
  if (typeof value === 'string') {
    return value.startsWith('$$') ? value.slice(1) : value;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (depth > MAX_FLIGHT_RECONSTRUCT_DEPTH || ancestors.has(value)) {
    return null;
  }
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) {
    return value;
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => unescapeFlightPropValue(item, depth + 1, ancestors));
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_FLIGHT_KEYS.has(k)) continue;
      Object.defineProperty(clean, k, {
        value: unescapeFlightPropValue(v, depth + 1, ancestors),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return clean;
  } finally {
    ancestors.delete(value);
  }
}

const DISALLOWED_INTRINSIC_TAGS = new Set(['script', 'object', 'embed', 'base', 'link', 'meta']);
const VALID_INTRINSIC_TAG_RE = /^[a-zA-Z][a-zA-Z0-9-]*$/;

function isSafeFlightUrl(rawUrl: string): boolean {
  // eslint-disable-next-line no-control-regex
  const cleaned = rawUrl.replace(/[\u0000-\u0020\u007f]/g, '');
  const normalized = cleaned.toLowerCase();
  if (!normalized) return true;
  if (normalized.startsWith('/\\') || normalized.startsWith('\\')) {
    return false;
  }
  if (normalized.startsWith('javascript:') || normalized.startsWith('vbscript:')) {
    return false;
  }
  if (/^https?:/.test(normalized)) {
    if (!/^https?:\/\//.test(normalized)) return false;
    try {
      const parsed = new URL(cleaned);
      if (parsed.username || parsed.password) return false;
    } catch {
      return false;
    }
  }
  if (
    normalized.startsWith('data:') &&
    (!normalized.startsWith('data:image/') || normalized.startsWith('data:image/svg'))
  ) {
    return false;
  }
  return true;
}

const FLIGHT_CSS_PROP_RE = /^(?:--[\w-]+|[a-zA-Z][\w-]*)$/;
// eslint-disable-next-line no-control-regex
const UNSAFE_FLIGHT_CSS_RE = /[\u0000-\u001f\u007f{}]|<\/?style|expression\s*\(|(?:^|[\s;])(?:behavior|-moz-binding)\s*:|javascript:|vbscript:/i;
const FLIGHT_CSS_URL_RE = /url\(\s*(?:'([^']*)'|"([^"]*)"|([^)]*))\s*\)/gi;

function sanitizeFlightStyle(raw: Record<string, unknown>): Record<string, string | number> | null {
  const out: Record<string, string | number> = Object.create(null);
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (!k || UNSAFE_FLIGHT_KEYS.has(k)) continue;
    const lo = k.toLowerCase();
    if (lo === 'behavior' || lo === '-moz-binding' || !FLIGHT_CSS_PROP_RE.test(k)) continue;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) continue;
      out[k] = v;
      count += 1;
      continue;
    }
    if (typeof v !== 'string' || !v || UNSAFE_FLIGHT_CSS_RE.test(v)) continue;
    FLIGHT_CSS_URL_RE.lastIndex = 0;
    let safe = true;
    let m: RegExpExecArray | null;
    while ((m = FLIGHT_CSS_URL_RE.exec(v)) !== null) {
      if (!isSafeFlightUrl((m[1] ?? m[2] ?? m[3] ?? '').trim())) {
        safe = false;
        break;
      }
    }
    if (!safe) continue;
    out[k] = v;
    count += 1;
  }
  return count > 0 ? out : null;
}

function isSafeFlightSrcSet(raw: string): boolean {
  const parts = raw.split(',');
  for (let i = 0; i < parts.length; i += 1) {
    let candidate = parts[i].trim();
    if (!candidate) continue;
    // Preserve data: URLs whose payload contains a comma (e.g. data:image/png;base64,AAA 1x)
    if (/^data:[^,\s]*$/i.test(candidate) && i + 1 < parts.length) {
      i += 1;
      candidate = `${candidate},${parts[i]}`;
    }
    const urlPart = candidate.split(/\s+/)[0] ?? '';
    if (!isSafeFlightUrl(urlPart)) {
      return false;
    }
  }
  return true;
}

function hasOwn(obj: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function parseRscFlightLine(line: string): RscFlightFrame | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx <= 0) return null;

  const idPart = trimmed.slice(0, colonIdx);
  if (!NON_NEGATIVE_INT_RE.test(idPart)) return null;
  const chunkId = Number.parseInt(idPart, 10);
  if (!Number.isSafeInteger(chunkId) || chunkId < 0) return null;

  const body = trimmed.slice(colonIdx + 1);
  if (!body) return null;

  const first = body[0];
  try {
    if (first === 'M' || first === 'S' || first === 'E') {
      const parsed = sanitizeFlightJson(JSON.parse(body.slice(1)));
      if (first === 'M') {
        if (!isPlainRecord(parsed) || typeof parsed.id !== 'string' || typeof parsed.name !== 'string') {
          return null;
        }
        const chunks = Array.isArray(parsed.chunks)
          ? parsed.chunks.filter((c): c is string => typeof c === 'string')
          : [];
        return {
          chunkId,
          tag: 'M',
          payload: { id: parsed.id, name: parsed.name, chunks },
          raw: trimmed,
        };
      }
      if (first === 'S') {
        if (typeof parsed !== 'string') return null;
        return { chunkId, tag: 'S', payload: parsed, raw: trimmed };
      }
      if (!isPlainRecord(parsed) || typeof parsed.message !== 'string') {
        return null;
      }
      return {
        chunkId,
        tag: 'E',
        payload: {
          message: parsed.message,
          ...(typeof parsed.digest === 'string' ? { digest: parsed.digest } : {}),
        },
        raw: trimmed,
      };
    }

    return {
      chunkId,
      tag: 'J',
      payload: sanitizeFlightJson(JSON.parse(body)),
      raw: trimmed,
    };
  } catch {
    return null;
  }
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

export interface ConsumeRscFlightStreamOptions {
  signal?: AbortSignal;
  maxBufferBytes?: number;
  maxFrames?: number;
}

export async function consumeRscFlightStream(
  stream: ReadableStream<Uint8Array>,
  onFrame?: (frame: RscFlightFrame, snapshot: DecodedRscPayload) => void,
  options: ConsumeRscFlightStreamOptions = {}
): Promise<DecodedRscPayload> {
  const maxBufferBytes =
    typeof options.maxBufferBytes === 'number' && Number.isFinite(options.maxBufferBytes) && options.maxBufferBytes > 0
      ? Math.floor(options.maxBufferBytes)
      : 4 * 1024 * 1024;
  const maxFrames =
    typeof options.maxFrames === 'number' && Number.isFinite(options.maxFrames) && options.maxFrames > 0
      ? Math.floor(options.maxFrames)
      : 50_000;
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let state = createEmptyDecodedRscPayload();
  let frameCount = 0;
  let aborted = Boolean(options.signal?.aborted);
  const onAbort = () => {
    aborted = true;
    void reader.cancel().catch(() => undefined);
  };
  options.signal?.addEventListener('abort', onAbort, { once: true });

  const exceedsBufferLimit = (text: string): boolean =>
    text.length > maxBufferBytes ||
    (text.length * 3 > maxBufferBytes && encoder.encode(text).byteLength > maxBufferBytes);

  try {
    if (aborted) {
      await reader.cancel().catch(() => undefined);
      return state;
    }
    while (true) {
      const { done, value } = await reader.read();
      if (done || aborted) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        if (exceedsBufferLimit(line)) {
          await reader.cancel().catch(() => undefined);
          throw new RangeError(`RSC Flight stream line buffer exceeded ${maxBufferBytes} bytes`);
        }
        const frame = parseRscFlightLine(line);
        if (frame) {
          if (++frameCount > maxFrames) {
            await reader.cancel().catch(() => undefined);
            throw new RangeError(`RSC Flight stream exceeded maxFrames (${maxFrames})`);
          }
          state = applyFlightFrame(state, frame);
          onFrame?.(frame, state);
        }
        nl = buffer.indexOf('\n');
      }
      if (exceedsBufferLimit(buffer)) {
        await reader.cancel().catch(() => undefined);
        throw new RangeError(`RSC Flight stream line buffer exceeded ${maxBufferBytes} bytes`);
      }
    }
    if (!aborted) {
      buffer += decoder.decode();
      if (buffer.trim()) {
        if (exceedsBufferLimit(buffer)) {
          throw new RangeError(`RSC Flight stream line buffer exceeded ${maxBufferBytes} bytes`);
        }
        const frame = parseRscFlightLine(buffer);
        if (frame) {
          if (++frameCount > maxFrames) {
            throw new RangeError(`RSC Flight stream exceeded maxFrames (${maxFrames})`);
          }
          state = applyFlightFrame(state, frame);
          onFrame?.(frame, state);
        }
      }
    }
    return state;
  } finally {
    options.signal?.removeEventListener('abort', onAbort);
    reader.releaseLock();
  }
}

export async function callRscAction<TArgs = unknown, TResult = unknown>(options: {
  endpoint: string;
  actionId: string;
  args?: TArgs;
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; actionId: string; result?: TResult; error?: string }> {
  const rawActionId = options.actionId;
  if (typeof rawActionId !== 'string' || CONTROL_CHAR_RE.test(rawActionId) || !rawActionId.trim()) {
    return {
      ok: false,
      actionId: typeof rawActionId === 'string' ? rawActionId : '',
      error:
        typeof rawActionId !== 'string' || !rawActionId.trim()
          ? 'Invalid RSC actionId: must be non-empty'
          : 'Invalid RSC actionId containing control characters',
    };
  }
  const actionId = rawActionId.trim();
  if (
    typeof options.endpoint !== 'string' ||
    !options.endpoint.trim() ||
    CONTROL_CHAR_RE.test(options.endpoint) ||
    !isSafeFlightUrl(options.endpoint)
  ) {
    return {
      ok: false,
      actionId,
      error: 'Invalid RSC action endpoint URL',
    };
  }
  const headers = new Headers();
  if (options.headers) {
    for (const [rawKey, rawVal] of Object.entries(options.headers)) {
      if (CONTROL_CHAR_RE.test(rawKey) || typeof rawVal !== 'string' || CONTROL_CHAR_RE.test(rawVal)) {
        return {
          ok: false,
          actionId,
          error: 'Invalid control characters in RSC action header',
        };
      }
      const cleanKey = rawKey.trim();
      if (!cleanKey || UNSAFE_FLIGHT_KEYS.has(cleanKey.toLowerCase())) continue;
      headers.set(cleanKey, rawVal);
    }
  }
  headers.set('content-type', 'application/json');
  headers.set('x-valdevra-action', actionId);
  const f = options.fetchImpl ?? globalThis.fetch;
  const res = await f(options.endpoint, {
    method: 'POST',
    headers,
    redirect: 'manual',
    body: JSON.stringify({
      actionId,
      args: options.args !== undefined ? options.args : {},
    }),
  });
  if (res.status >= 300 && res.status < 400) {
    return {
      ok: false,
      actionId,
      error: `RSC action endpoint returned unexpected redirect (${res.status})`,
    };
  }
  const rawText = await res.text();
  try {
    const parsed = sanitizeFlightJson(JSON.parse(rawText)) as {
      ok?: unknown;
      actionId?: unknown;
      result?: TResult;
      error?: unknown;
    };
    if (isPlainRecord(parsed)) {
      const okFlag = parsed.ok === undefined ? true : parsed.ok === true;
      return {
        ok: res.ok && okFlag,
        actionId: typeof parsed.actionId === 'string' ? parsed.actionId : actionId,
        result: parsed.result,
        error: typeof parsed.error === 'string' ? parsed.error : undefined,
      };
    }
  } catch {
    // Non-JSON error response (e.g., 502 HTML gateway page)
  }
  return {
    ok: false,
    actionId,
    error: res.ok
      ? 'Invalid JSON response from RSC action endpoint'
      : `RSC action request failed (${res.status})`,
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
  keySeed = '0',
  depth = 0,
  activeChunks: Set<number> = new Set()
): React.ReactNode {
  if (depth > MAX_FLIGHT_RECONSTRUCT_DEPTH) {
    return null;
  }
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
      const idStr = node.slice(2);
      if (!NON_NEGATIVE_INT_RE.test(idStr)) return null;
      const targetChunk = Number.parseInt(idStr, 10);
      if (hasOwn(payload.errors, targetChunk)) {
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
      if (hasOwn(payload.chunks, targetChunk)) {
        if (activeChunks.has(targetChunk)) {
          return null;
        }
        activeChunks.add(targetChunk);
        try {
          return reconstructFlightNode(
            payload.chunks[targetChunk],
            payload,
            clientRegistry,
            `chunk-${targetChunk}`,
            depth + 1,
            activeChunks
          );
        } finally {
          activeChunks.delete(targetChunk);
        }
      }
      return null;
    }
    return node;
  }

  if (Array.isArray(node)) {
    if (node[0] === '$' && typeof node[1] === 'string') {
      const rawType = node[1];
      const elemKey =
        typeof node[2] === 'string' || (typeof node[2] === 'number' && Number.isFinite(node[2]))
          ? node[2]
          : keySeed;
      const rawProps = (isPlainRecord(node[3]) ? node[3] : {}) as Record<string, unknown>;

      // Resolve Suspense symbol ($<chunkId>)
      if (/^\$\d+$/.test(rawType)) {
        const symId = Number.parseInt(rawType.slice(1), 10);
        if (hasOwn(payload.symbols, symId) && payload.symbols[symId] === 'react.suspense') {
          const children = rawProps.children;
          const fallback = rawProps.fallback;
          const childChunkId =
            typeof children === 'string' &&
            children.startsWith('$@') &&
            NON_NEGATIVE_INT_RE.test(children.slice(2))
              ? Number.parseInt(children.slice(2), 10)
              : null;
          const isPending =
            childChunkId !== null &&
            !hasOwn(payload.chunks, childChunkId) &&
            !hasOwn(payload.errors, childChunkId);
          if (isPending) {
            return reconstructFlightNode(
              fallback,
              payload,
              clientRegistry,
              `${elemKey}-fb`,
              depth + 1,
              activeChunks
            );
          }
          return createElement(
            Fragment,
            { key: elemKey },
            reconstructFlightNode(
              children,
              payload,
              clientRegistry,
              `${elemKey}-ch`,
              depth + 1,
              activeChunks
            )
          );
        }
      }

      const resolvedChildren =
        rawProps.children !== undefined
          ? Array.isArray(rawProps.children) && rawProps.children[0] !== '$'
            ? rawProps.children.map((ch, idx) =>
                reconstructFlightNode(
                  ch,
                  payload,
                  clientRegistry,
                  `${elemKey}-${idx}`,
                  depth + 1,
                  activeChunks
                )
              )
            : reconstructFlightNode(
                rawProps.children,
                payload,
                clientRegistry,
                `${elemKey}-child`,
                depth + 1,
                activeChunks
              )
          : undefined;

      const isClientRef = rawType.startsWith('$L');
      const cleanProps: Record<string, unknown> = { key: elemKey };
      for (const [k, v] of Object.entries(rawProps)) {
        if (
          k === 'children' ||
          k === 'key' ||
          (!isClientRef && k === 'fallback') ||
          UNSAFE_FLIGHT_KEYS.has(k)
        ) {
          continue;
        }
        const resolvedPropValue = unescapeFlightPropValue(v);
        let propValue: unknown = resolvedPropValue;
        if (!isClientRef) {
          const lowerK = k.toLowerCase();
          if (UNSAFE_INTRINSIC_PROPS.has(lowerK)) continue;
          if (/^on(?:$|[A-Za-z])/i.test(k) && typeof v !== 'function') continue;
          if (lowerK === 'ref' && v !== undefined && v !== null && typeof v !== 'function') continue;
          if (lowerK === 'style') {
            if (v === undefined || v === null) {
              continue;
            }
            if (!isPlainRecord(resolvedPropValue)) continue;
            const cleanStyle = sanitizeFlightStyle(resolvedPropValue);
            if (!cleanStyle) continue;
            propValue = cleanStyle;
          }
          if (
            URL_BEARING_PROPS.has(lowerK) &&
            typeof propValue === 'string' &&
            !isSafeFlightUrl(propValue)
          ) {
            continue;
          }
          if (
            SRCSET_PROPS.has(lowerK) &&
            typeof propValue === 'string' &&
            !isSafeFlightSrcSet(propValue)
          ) {
            continue;
          }
        }
        Object.defineProperty(cleanProps, k, {
          value: propValue,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }

      // Client Reference ($L<chunkId>)
      if (isClientRef) {
        const modIdStr = rawType.slice(2);
        const modInfo =
          NON_NEGATIVE_INT_RE.test(modIdStr) && hasOwn(payload.modules, Number.parseInt(modIdStr, 10))
            ? payload.modules[Number.parseInt(modIdStr, 10)]
            : undefined;
        const Comp = modInfo
          ? (hasOwn(clientRegistry, modInfo.id) ? clientRegistry[modInfo.id] : undefined) ??
            (hasOwn(clientRegistry, modInfo.name) ? clientRegistry[modInfo.name] : undefined)
          : undefined;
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

      if (!VALID_INTRINSIC_TAG_RE.test(rawType) || DISALLOWED_INTRINSIC_TAGS.has(rawType.toLowerCase())) {
        return null;
      }

      return resolvedChildren !== undefined
        ? createElement(rawType, cleanProps, resolvedChildren)
        : createElement(rawType, cleanProps);
    }

    return createElement(
      Fragment,
      { key: keySeed },
      node.map((item, idx) =>
        reconstructFlightNode(
          item,
          payload,
          clientRegistry,
          `${keySeed}-${idx}`,
          depth + 1,
          activeChunks
        )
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
