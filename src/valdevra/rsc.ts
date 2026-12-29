import {
  CONTROL_CHAR_RE,
  HTTP_HIER_RE,
  UNSAFE_KEYS as UNSAFE_RSC_KEYS,
} from './htmlInternals.ts';
import { fnv1aHex, isContentLengthExceeded, MAX_SAFE_TIMER_MS, own, setOwn as setProp, toSafeString, utf8, utf8Dec } from './runtimeInternals.ts';
import type { Schema } from './validator.ts';

// ---------------------------------------------------------------------------
// Valdevra React Server Components (Flight Wire Protocol v1 — Zero-Dep Edge)
// ---------------------------------------------------------------------------

export const VALDEVRA_RSC_CLIENT_REF = 'valdevra.client.reference';
export const VALDEVRA_RSC_SUSPENSE = 'valdevra.suspense';

export interface ClientComponentReference<TProps = Record<string, unknown>> {
  $$typeof: typeof VALDEVRA_RSC_CLIENT_REF;
  id: string;
  name: string;
  chunks: string[];
  /** Optional phantom type marker */
  readonly _props?: TProps;
}

export type ServerComponentFn<TProps = Record<string, unknown>, TContext = Record<string, unknown>> = (
  props: TProps,
  context: TContext
) => RscNode | Promise<RscNode>;

export interface RscElementNode {
  $$typeof: 'valdevra.rsc.element';
  type: string | ClientComponentReference<any> | ServerComponentFn<any, any>;
  key?: string | null;
  props: Record<string, unknown>;
}

export type RscPrimitive = string | number | boolean | null | undefined;
export type RscNode =
  | RscPrimitive
  | RscElementNode
  | Promise<RscNode>
  | RscNode[];

export interface FlightFrameTrace {
  chunkId: number;
  tag: 'M' | 'S' | 'J' | 'E';
  bytes: number;
  elapsedMs: number;
  line: string;
}

export interface RscRenderStreamResult {
  stream: ReadableStream<Uint8Array>;
  headers: Record<string, string>;
  getFrameTraces(): FlightFrameTrace[];
  collectText(): Promise<string>;
}

export function defineClientReference<TProps = Record<string, unknown>>(options: {
  id: string;
  name: string;
  chunks?: string[];
}): ClientComponentReference<TProps> {
  const safeChunks = Array.isArray(options.chunks)
    ? [...options.chunks]
    : [`client/${options.id}.js`];
  return {
    $$typeof: VALDEVRA_RSC_CLIENT_REF,
    id: options.id,
    name: options.name,
    chunks: safeChunks,
  };
}

export function rscElement<TProps extends Record<string, unknown> = Record<string, unknown>>(
  type: string | ClientComponentReference<TProps> | ServerComponentFn<TProps, any>,
  props?: (TProps & { key?: string | null }) | null,
  ...children: RscNode[]
): RscElementNode {
  const safeProps =
    props && typeof props === 'object' && !Array.isArray(props)
      ? (props as Record<string, unknown> & { key?: string | null })
      : ({} as Record<string, unknown> & { key?: string | null });
  const { key = null, ...rest } = safeProps;
  const mergedProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    if (!UNSAFE_RSC_KEYS.has(k)) setProp(mergedProps, k, v);
  }
  if (children.length === 1) {
    mergedProps.children = children[0];
  } else if (children.length > 1) {
    mergedProps.children = children;
  }
  return {
    $$typeof: 'valdevra.rsc.element',
    type,
    key: key ?? null,
    props: mergedProps,
  };
}

export function rscSuspense(options: {
  fallback: RscNode;
  children: RscNode;
  key?: string | null;
}): RscElementNode {
  return rscElement(
    VALDEVRA_RSC_SUSPENSE,
    { key: options.key ?? null, fallback: options.fallback },
    options.children
  );
}

function isPromiseLike(value: unknown): value is Promise<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

function isRscElement(value: unknown): value is RscElementNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { $$typeof?: unknown }).$$typeof === 'valdevra.rsc.element'
  );
}

function isClientRef(value: unknown): value is ClientComponentReference {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { $$typeof?: unknown }).$$typeof === VALDEVRA_RSC_CLIENT_REF
  );
}

function digestErrorMessage(message: string): string {
  return `VWF-RSC-${fnv1aHex(message).toUpperCase()}`;
}

const MAX_RSC_PAYLOAD_DEPTH = 32;

function sanitizeRscPayload<T = unknown>(
  value: T,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet<object>()
): T {
  if (depth > MAX_RSC_PAYLOAD_DEPTH) {
    throw new RangeError(
      `RSC payload exceeded maximum nesting depth (${MAX_RSC_PAYLOAD_DEPTH})`
    );
  }
  if (value === null || typeof value !== 'object') return value;
  if (ancestors.has(value)) {
    throw new TypeError('Cyclic object reference detected in RSC payload');
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeRscPayload(item, depth + 1, ancestors)) as unknown as T;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!UNSAFE_RSC_KEYS.has(k)) setProp(clean, k, sanitizeRscPayload(v, depth + 1, ancestors));
    }
    return clean as T;
  } finally {
    ancestors.delete(value);
  }
}



export function renderRscFlightStream<TContext = Record<string, unknown>>(options: {
  root: RscNode | (() => RscNode | Promise<RscNode>);
  context?: TContext;
  exposeErrors?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}): RscRenderStreamResult {
  const traces: FlightFrameTrace[] = [];
  const startMs = performance.now();
  const exposeErrors = options.exposeErrors ?? false;
  const ctx = (options.context ?? {}) as TContext;
  const timeoutMs =
    options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? Math.min(MAX_SAFE_TIMER_MS, Math.max(1, Math.floor(options.timeoutMs)))
      : undefined;

  let nextChunkId = 1;
  const emittedModuleIds = new Map<string, number>();
  let suspenseSymbolChunkId: number | null = null;
  const pendingPromises: Array<Promise<void>> = [];
  let cancelled = false;
  let closed = false;
  let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
  let abortListener: (() => void) | undefined;

  const cleanup = () => {
    if (timeoutTimer !== undefined) {
      clearTimeout(timeoutTimer);
      timeoutTimer = undefined;
    }
    if (abortListener && options.signal) {
      options.signal.removeEventListener('abort', abortListener);
      abortListener = undefined;
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
      closed = true;
      cleanup();
    },
    async start(controller) {
      const closeStream = () => {
        if (closed) return;
        closed = true;
        cleanup();
        try {
          controller.close();
        } catch {
          // Stream already closed or cancelled
        }
      };

      if (cancelled || options.signal?.aborted) {
        cancelled = true;
        closeStream();
        return;
      }

      const emitFrame = (chunkId: number, tag: 'M' | 'S' | 'J' | 'E', payload: unknown) => {
        if (cancelled || closed) return;
        let frameTag = tag;
        let json: string;
        try {
          json = (JSON.stringify(payload) ?? 'null')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
        } catch (err) {
          const rawMsg = err instanceof Error ? err.message : 'RSC frame serialization failed';
          frameTag = 'E';
          json = JSON.stringify({
            message: exposeErrors ? rawMsg : 'RSC frame serialization error',
            digest: digestErrorMessage(rawMsg),
          })
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
        }
        const line = `${chunkId}:${frameTag === 'J' ? '' : frameTag}${json}\n`;
        const bytes = utf8.encode(line);
        traces.push({
          chunkId,
          tag: frameTag,
          bytes: bytes.byteLength,
          elapsedMs: Number((performance.now() - startMs).toFixed(2)),
          line: line.trimEnd(),
        });
        try {
          controller.enqueue(bytes);
        } catch {
          cancelled = true;
          closed = true;
          cleanup();
        }
      };

      const ensureModuleRef = (ref: ClientComponentReference): string => {
        let modChunk = emittedModuleIds.get(ref.id);
        if (modChunk === undefined) {
          modChunk = nextChunkId++;
          emittedModuleIds.set(ref.id, modChunk);
          emitFrame(modChunk, 'M', {
            id: ref.id,
            name: ref.name,
            chunks: ref.chunks,
          });
        }
        return `$L${modChunk}`;
      };

      const ensureSuspenseSymbol = (): string => {
        if (suspenseSymbolChunkId === null) {
          suspenseSymbolChunkId = nextChunkId++;
          emitFrame(suspenseSymbolChunkId, 'S', 'react.suspense');
        }
        return `$${suspenseSymbolChunkId}`;
      };

      const abortWithError = (rawReason: string) => {
        if (cancelled || closed) return;
        emitFrame(0, 'E', {
          message: exposeErrors ? rawReason : 'RSC stream aborted',
          digest: digestErrorMessage(rawReason),
        });
        cancelled = true;
        closeStream();
      };

      if (options.signal) {
        abortListener = () => {
          const reason =
            options.signal?.reason instanceof Error
              ? options.signal.reason.message
              : typeof options.signal?.reason === 'string' && options.signal.reason
                ? options.signal.reason
                : 'RSC stream aborted by signal';
          abortWithError(reason);
        };
        options.signal.addEventListener('abort', abortListener, { once: true });
      }

      if (timeoutMs !== undefined) {
        timeoutTimer = setTimeout(() => {
          abortWithError(`RSC stream timed out after ${timeoutMs}ms`);
        }, timeoutMs);
      }

      const enqueueAsyncChunk = (promise: Promise<unknown>): string => {
        const asyncChunkId = nextChunkId++;
        const task = promise
          .then(async (resolved) => {
            if (cancelled || closed) return;
            const serialized = await serializeValue(resolved, 0, new WeakSet<object>());
            if (cancelled || closed) return;
            emitFrame(asyncChunkId, 'J', serialized);
          })
          .catch((err) => {
            if (cancelled || closed) return;
            const rawMsg = err instanceof Error ? err.message : 'Server component failed';
            emitFrame(asyncChunkId, 'E', {
              message: exposeErrors ? rawMsg : 'Server component render error',
              digest: digestErrorMessage(rawMsg),
            });
          });
        pendingPromises.push(task);
        return `$@${asyncChunkId}`;
      };

      const MAX_RSC_DEPTH = 64;

      const serializeProps = async (
        props: Record<string, unknown>,
        depth: number,
        ancestors: WeakSet<object>
      ): Promise<Record<string, unknown>> => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(props)) {
          if (k === 'key' || typeof v === 'function' || UNSAFE_RSC_KEYS.has(k)) continue;
          setProp(out, k, await serializeValue(v, depth + 1, ancestors));
        }
        return out;
      };

      const serializeValue = async (
        value: unknown,
        depth = 0,
        ancestors: WeakSet<object> = new WeakSet<object>()
      ): Promise<unknown> => {
        if (cancelled || closed) return null;
        if (value === null || value === undefined) return null;
        if (depth > MAX_RSC_DEPTH) {
          throw new Error(`RSC Flight serialization exceeded maximum nesting depth (${MAX_RSC_DEPTH})`);
        }
        if (typeof value === 'string') {
          return value.startsWith('$') ? `$${value}` : value;
        }
        if (typeof value === 'number' || typeof value === 'boolean') {
          return value;
        }
        if (isPromiseLike(value)) {
          return enqueueAsyncChunk(value);
        }
        if (typeof value === 'object') {
          if (ancestors.has(value)) {
            throw new Error('Cyclic object reference detected in RSC Flight payload');
          }
          ancestors.add(value);
          try {
            if (value instanceof Date) {
              return Number.isNaN(value.getTime()) ? null : value.toISOString();
            }
            if (Array.isArray(value)) {
              const items: unknown[] = [];
              for (const item of value) {
                items.push(await serializeValue(item, depth + 1, ancestors));
              }
              return items;
            }
            if (isRscElement(value)) {
              if (typeof value.type === 'function') {
                try {
                  const maybePromise = value.type(value.props, ctx);
                  if (isPromiseLike(maybePromise)) {
                    return enqueueAsyncChunk(maybePromise);
                  }
                  return await serializeValue(maybePromise, depth + 1, ancestors);
                } catch (err) {
                  const errId = nextChunkId++;
                  const rawMsg = err instanceof Error ? err.message : 'Server component failed';
                  emitFrame(errId, 'E', {
                    message: exposeErrors ? rawMsg : 'Server component render error',
                    digest: digestErrorMessage(rawMsg),
                  });
                  return `$@${errId}`;
                }
              }

              let serializedType: string;
              if (value.type === VALDEVRA_RSC_SUSPENSE) {
                serializedType = ensureSuspenseSymbol();
              } else if (isClientRef(value.type)) {
                serializedType = ensureModuleRef(value.type);
              } else {
                serializedType = toSafeString(value.type);
              }

              const safeElementProps =
                value.props && typeof value.props === 'object' && !Array.isArray(value.props)
                  ? value.props
                  : {};
              const serializedProps = await serializeProps(safeElementProps, depth, ancestors);
              return ['$', serializedType, value.key ?? null, serializedProps];
            }
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
              if (!UNSAFE_RSC_KEYS.has(k)) setProp(out, k, await serializeValue(v, depth + 1, ancestors));
            }
            return out;
          } finally {
            ancestors.delete(value);
          }
        }
        return null;
      };

      try {
        const rawRoot: unknown =
          typeof options.root === 'function' ? options.root() : options.root;
        const rootValue: unknown = isPromiseLike(rawRoot) ? await rawRoot : rawRoot;
        if (cancelled) return;
        const serializedRoot = await serializeValue(rootValue, 0, new WeakSet<object>());
        emitFrame(0, 'J', serializedRoot);

        // Drain all async/streaming chunks (including nested async chunks spawned inside them)
        while (!cancelled && pendingPromises.length > 0) {
          const batch = pendingPromises.splice(0, pendingPromises.length);
          await Promise.all(batch);
        }
      } catch (err) {
        if (!cancelled) {
          const rawMsg = err instanceof Error ? err.message : 'Root RSC stream failed';
          emitFrame(0, 'E', {
            message: exposeErrors ? rawMsg : 'RSC stream render error',
            digest: digestErrorMessage(rawMsg),
          });
        }
      } finally {
        closeStream();
      }
    },
  });

  return {
    stream,
    headers: {
      'content-type': 'text/x-component; charset=utf-8',
      'cache-control': 'no-store',
      'x-valdevra-protocol': 'flight-v1',
    },
    getFrameTraces() {
      return [...traces];
    },
    async collectText() {
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let out = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          out += decoder.decode(value, { stream: true });
        }
        out += decoder.decode();
        return out;
      } finally {
        reader.releaseLock();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// RSC Server Actions & Portable Web Fetch Handler
// ---------------------------------------------------------------------------

export interface RscServerActionDefinition<TInput = any, TOutput = any, TContext = any> {
  id: string;
  inputSchema?: Schema<TInput>;
  handler: (input: TInput, context: TContext) => TOutput | Promise<TOutput>;
}

export function defineServerAction<TInput = any, TOutput = any, TContext = any>(
  def: RscServerActionDefinition<TInput, TOutput, TContext>
): RscServerActionDefinition<TInput, TOutput, TContext> {
  return def;
}

export interface CreateRscHandlerOptions<TContext = Record<string, unknown>> {
  resolveRoot: (request: Request, context: TContext) => RscNode | Promise<RscNode>;
  actions?: Array<RscServerActionDefinition<any, any, TContext>>;
  createContext?: (request: Request) => TContext | Promise<TContext>;
  exposeErrors?: boolean;
  maxActionBodyBytes?: number;
  allowedOrigins?: string[];
  timeoutMs?: number;
}

async function readActionBody(
  request: Request,
  maxBytes: number
): Promise<{ text: string; tooLarge: false } | { text: ''; tooLarge: true }> {
  if (isContentLengthExceeded(request.headers.get('content-length'), maxBytes)) {
    return { text: '', tooLarge: true };
  }

  if (!request.body) {
    return { text: '', tooLarge: false };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { text: '', tooLarge: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: utf8Dec.decode(bytes), tooLarge: false };
}

export function createRscHandler<TContext = Record<string, unknown>>(
  options: CreateRscHandlerOptions<TContext>
): (request: Request) => Promise<Response> {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('createRscHandler: options must be a plain object');
  }
  const maxActionBodyBytes = options.maxActionBodyBytes ?? 1024 * 1024;
  if (!Number.isSafeInteger(maxActionBodyBytes) || maxActionBodyBytes < 1) {
    throw new RangeError('maxActionBodyBytes must be a positive safe integer');
  }

  const actionMap = new Map<string, RscServerActionDefinition<any, any, TContext>>();
  const actionsList = Array.isArray(options.actions) ? options.actions : [];
  for (const action of actionsList) {
    if (!action || typeof action !== 'object' || Array.isArray(action)) {
      throw new TypeError('RSC server action definition must be an object');
    }
    const rawId = typeof action.id === 'string' ? action.id : '';
    const normalizedId = rawId.trim();
    if (!normalizedId) {
      throw new Error('RSC server action id must be a non-empty string');
    }
    if (CONTROL_CHAR_RE.test(rawId)) {
      throw new Error('RSC server action id must not contain control characters');
    }
    if (actionMap.has(normalizedId)) {
      throw new Error(`Duplicate RSC server action id "${normalizedId}"`);
    }
    actionMap.set(normalizedId, action);
  }

  return async (request: Request): Promise<Response> => {
    if (request.method.toUpperCase() === 'POST') {
      const rawOrigin = request.headers.get('origin') ?? '';
      const rawReferer = request.headers.get('referer') ?? '';
      if (rawOrigin || rawReferer) {
        let requestOrigin: string;
        try {
          if (CONTROL_CHAR_RE.test(request.url) || !HTTP_HIER_RE.test(request.url.trim())) {
            throw new TypeError('Invalid request URL');
          }
          requestOrigin = new URL(request.url).origin.toLowerCase();
        } catch {
          return new Response(JSON.stringify({ ok: false, error: 'Invalid request URL' }), {
            status: 400,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
        const parseOrigin = (raw: string): string | null => {
          if (typeof raw !== 'string' || CONTROL_CHAR_RE.test(raw)) return null;
          const trimmed = raw.trim();
          if (!HTTP_HIER_RE.test(trimmed)) return null;
          try {
            const parsed = new URL(trimmed);
            if (parsed.username || parsed.password || parsed.origin === 'null') return null;
            return parsed.origin.toLowerCase();
          } catch {
            return null;
          }
        };
        const allowedLower = new Set(
          (Array.isArray(options.allowedOrigins) ? options.allowedOrigins : [])
            .map(parseOrigin)
            .filter((o): o is string => o !== null)
        );
        const candidate = parseOrigin(rawOrigin ? rawOrigin : rawReferer);
        if (!candidate || (candidate !== requestOrigin && !allowedLower.has(candidate))) {
          return new Response(JSON.stringify({ ok: false, error: 'Cross-origin RSC action denied' }), {
            status: 403,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
      }
    }

    let context: TContext;
    try {
      context = options.createContext
        ? await options.createContext(request)
        : ({} as TContext);
    } catch (err) {
      return new Response(
        JSON.stringify({
          ok: false,
          error:
            options.exposeErrors && err instanceof Error
              ? err.message
              : 'RSC context initialization failed',
        }),
        { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    if (request.method.toUpperCase() === 'POST') {
      const rawHeaderActionId = request.headers.get('x-valdevra-action') ?? '';
      let rawActionId = rawHeaderActionId;
      let actionId = rawHeaderActionId.trim();
      let payload: unknown = {};
      try {
        const body = await readActionBody(request, maxActionBodyBytes);
        if (body.tooLarge) {
          return new Response(JSON.stringify({ ok: false, error: 'RSC action body too large' }), {
            status: 413,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
        const raw = body.text.trim();
        if (raw) {
          const parsed = sanitizeRscPayload(JSON.parse(raw)) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const record = parsed as { actionId?: unknown; args?: unknown };
            if (!actionId && !CONTROL_CHAR_RE.test(rawActionId) && typeof record.actionId === 'string') {
              rawActionId = record.actionId;
              actionId = record.actionId.trim();
            }
            payload = own.call(record, 'args') ? record.args : record;
          } else {
            payload = parsed;
          }
        }
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid RSC action JSON' }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      if (!actionId || CONTROL_CHAR_RE.test(rawActionId)) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid RSC actionId' }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      const action = actionMap.get(actionId);
      if (!action) {
        return new Response(
          JSON.stringify({ ok: false, error: `Unknown server action "${actionId}"` }),
          { status: 404, headers: { 'content-type': 'application/json; charset=utf-8' } }
        );
      }

      if (action.inputSchema) {
        const parsed = action.inputSchema.safeParse(payload);
        if (!parsed.success) {
          return new Response(
            JSON.stringify({
              ok: false,
              error: 'Server action validation failed',
              issues: parsed.errors,
            }),
            { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' } }
          );
        }
        payload = parsed.data;
      }

      let result: unknown;
      try {
        result = await action.handler(payload, context);
      } catch (err) {
        return new Response(
          JSON.stringify({
            ok: false,
            actionId,
            error:
              options.exposeErrors && err instanceof Error
                ? err.message
                : 'Server action execution failed',
          }),
          { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } }
        );
      }
      let serialized: string;
      try {
        serialized = JSON.stringify({ ok: true, actionId, result });
      } catch {
        return new Response(
          JSON.stringify({
            ok: false,
            actionId,
            error: 'Server action response serialization failed',
          }),
          { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } }
        );
      }
      return new Response(serialized, {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    if (request.method.toUpperCase() === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'content-type': 'text/x-component; charset=utf-8',
          'cache-control': 'no-store',
          'x-valdevra-protocol': 'flight-v1',
        },
      });
    }

    const flight = renderRscFlightStream({
      root: () => options.resolveRoot(request, context),
      context,
      exposeErrors: options.exposeErrors,
      signal: request.signal,
      timeoutMs: options.timeoutMs,
    });

    return new Response(flight.stream, {
      status: 200,
      headers: flight.headers,
    });
  };
}
