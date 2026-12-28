import { createFetchHandler, type FetchHandlerOptions } from './edgeHttp.ts';
import {
  CONTROL_CHAR_RE as CONTROL_CHAR_TEST_HTTP_RE,
  HTTP_HEADER_TOKEN_RE,
  UNSAFE_KEYS as UNSAFE_TEST_HTTP_KEYS,
} from './htmlInternals.ts';
import { own, setOwn, setSafeOwn as setSafeTestHttpProp, utf8Dec } from './runtimeInternals.ts';
import type { MiddlewareContext, PipelineResult, ValdevraRequest } from './middleware.ts';

export type TestHttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';

export interface PipelineLike {
  handle(
    req: ValdevraRequest,
    finalHandler?: (ctx: MiddlewareContext) => Promise<void> | void
  ): Promise<PipelineResult>;
}

export type TestHttpTarget =
  | ((request: Request) => Promise<Response>)
  | FetchHandlerOptions
  | {
      pipeline: PipelineLike;
      finalHandler?: (ctx: MiddlewareContext) => Promise<void> | void;
    };

export interface TestHttpClientOptions {
  baseUrl?: string;
  defaultHeaders?: Record<string, string>;
  cookieJar?: boolean;
}

export interface TestHttpRequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  cookies?: Record<string, string>;
  json?: unknown;
  form?: Record<string, string>;
  body?: BodyInit;
  bearerToken?: string;
}

export interface TestHttpResponse {
  readonly status: number;
  readonly ok: boolean;
  readonly headers: Record<string, string>;
  readonly setCookies: string[];
  readonly cookies: Record<string, string>;
  readonly raw: Response;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
  bytes(): Promise<Uint8Array>;
  expectStatus(expected: number): TestHttpResponse;
  expectHeader(name: string, expected?: string | RegExp): TestHttpResponse;
  expectCookie(name: string, expected?: string | RegExp): TestHttpResponse;
  expectJson<T = unknown>(expectedOrCheck: T | ((data: T) => void | boolean)): Promise<T>;
  expectText(expectedOrPattern: string | RegExp): Promise<string>;
}

export interface TestHttpClient {
  request(method: TestHttpMethod, path: string, options?: TestHttpRequestOptions): Promise<TestHttpResponse>;
  get(path: string, options?: Omit<TestHttpRequestOptions, 'json' | 'form' | 'body'>): Promise<TestHttpResponse>;
  head(path: string, options?: Omit<TestHttpRequestOptions, 'json' | 'form' | 'body'>): Promise<TestHttpResponse>;
  post(path: string, options?: TestHttpRequestOptions): Promise<TestHttpResponse>;
  put(path: string, options?: TestHttpRequestOptions): Promise<TestHttpResponse>;
  patch(path: string, options?: TestHttpRequestOptions): Promise<TestHttpResponse>;
  delete(path: string, options?: TestHttpRequestOptions): Promise<TestHttpResponse>;
  options(path: string, options?: TestHttpRequestOptions): Promise<TestHttpResponse>;
  getCookies(): Record<string, string>;
  setCookie(name: string, value: string): void;
  clearCookies(): void;
}

function isFetchTargetFn(target: TestHttpTarget): target is (request: Request) => Promise<Response> {
  return typeof target === 'function';
}

function isPipelineTarget(
  target: TestHttpTarget
): target is { pipeline: PipelineLike; finalHandler?: (ctx: MiddlewareContext) => Promise<void> | void } {
  return typeof target === 'object' && target !== null && 'pipeline' in target;
}

function structuralEqual(a: unknown, b: unknown, seen = new WeakMap<object, WeakSet<object>>()): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
  }
  if (a instanceof RegExp || b instanceof RegExp) {
    return a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags;
  }
  const objA = a as object;
  const objB = b as object;
  const prev = seen.get(objA);
  if (prev?.has(objB)) return true;
  if (prev) prev.add(objB);
  else seen.set(objA, new WeakSet([objB]));
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set) || !(b instanceof Set) || a.size !== b.size) return false;
    const unmatched = Array.from(b);
    for (const itemA of a) {
      const idx = unmatched.findIndex((itemB) => structuralEqual(itemA, itemB, seen));
      if (idx < 0) return false;
      unmatched.splice(idx, 1);
    }
    return true;
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false;
    const unmatched = Array.from(b.entries());
    for (const [keyA, valA] of a.entries()) {
      const idx = unmatched.findIndex(
        ([keyB, valB]) => structuralEqual(keyA, keyB, seen) && structuralEqual(valA, valB, seen)
      );
      if (idx < 0) return false;
      unmatched.splice(idx, 1);
    }
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => structuralEqual(item, b[i], seen));
  }
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const ka = Object.keys(ra).filter((k) => ra[k] !== undefined);
  const kb = Object.keys(rb).filter((k) => rb[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every(
    (k) => own.call(rb, k) && structuralEqual(ra[k], rb[k], seen)
  );
}

function extractSetCookieHeaders(headers: Headers): string[] {
  const anyHeaders = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === 'function') {
    return anyHeaders.getSetCookie();
  }
  const raw = headers.get('set-cookie');
  return raw ? [raw] : [];
}




function sanitizeTestHttpJson(
  value: unknown,
  depth = 0,
  ancestors = new WeakSet<object>()
): unknown {
  if (depth > 32) {
    throw new RangeError('JSON payload exceeds maximum nesting depth');
  }
  if (value === null || typeof value !== 'object') return value;
  if (ancestors.has(value)) {
    throw new RangeError('JSON payload contains circular reference');
  }
  if (Array.isArray(value)) {
    ancestors.add(value);
    try {
      return value.map((item) => sanitizeTestHttpJson(item, depth + 1, ancestors));
    } finally {
      ancestors.delete(value);
    }
  }
  ancestors.add(value);
  try {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_TEST_HTTP_KEYS.has(k)) continue;
      setOwn(out, k, sanitizeTestHttpJson(v, depth + 1, ancestors));
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

function parseSetCookiePair(headerLine: string): { name: string; value: string; maxAgeZero: boolean } | null {
  if (CONTROL_CHAR_TEST_HTTP_RE.test(headerLine)) return null;
  const parts = headerLine.split(';').map((p) => p.trim());
  const first = parts[0];
  if (!first) return null;
  const eq = first.indexOf('=');
  if (eq <= 0) return null;
  const name = first.slice(0, eq).trim();
  if (!name || UNSAFE_TEST_HTTP_KEYS.has(name)) return null;
  const rawVal = first.slice(eq + 1).trim();
  let value = rawVal;
  try {
    value = decodeURIComponent(rawVal);
  } catch {
    value = rawVal;
  }
  if (CONTROL_CHAR_TEST_HTTP_RE.test(value)) return null;
  const expired = parts.slice(1).some((attr) => {
    const maxAgeMatch = /^max-age\s*=\s*(-?\d+)$/i.exec(attr);
    if (maxAgeMatch !== null) return Number(maxAgeMatch[1]) <= 0;
    const expiresMatch = /^expires\s*=\s*(.+)$/i.exec(attr);
    if (expiresMatch !== null) {
      const parsedMs = Date.parse(expiresMatch[1].trim());
      return Number.isFinite(parsedMs) && parsedMs <= Date.now();
    }
    return false;
  });
  return { name, value, maxAgeZero: expired || value === '' };
}

function buildFetchFromPipeline(
  pipeline: PipelineLike,
  finalHandler?: (ctx: MiddlewareContext) => Promise<void> | void
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url, 'https://test.valdevra.local');
    const method = request.method.toUpperCase() as ValdevraRequest['method'];
    const headers: Record<string, string> = {};
    request.headers.forEach((v, k) => {
      setSafeTestHttpProp(headers, k.toLowerCase(), v);
    });
    const query: Record<string, string> = {};
    url.searchParams.forEach((v, k) => {
      setSafeTestHttpProp(query, k, v);
    });

    let body: unknown = undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      const rawText = await request.text();
      if (rawText) {
        const contentType = (headers['content-type'] ?? '').toLowerCase();
        if (contentType.includes('application/json')) {
          try {
            body = sanitizeTestHttpJson(JSON.parse(rawText));
          } catch {
            return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON request body' }), {
              status: 400,
              headers: { 'content-type': 'application/json; charset=utf-8' },
            });
          }
        } else if (contentType.includes('application/x-www-form-urlencoded')) {
          const params = new URLSearchParams(rawText);
          const formObj: Record<string, string> = {};
          params.forEach((v, k) => {
            setSafeTestHttpProp(formObj, k, v);
          });
          body = formObj;
        } else {
          body = rawText;
        }
      }
    }

    const result = await pipeline.handle(
      {
        method,
        path: url.pathname,
        headers,
        query,
        body,
      },
      finalHandler
    );

    const outHeaders = new Headers();
    if (
      result.response.headers &&
      typeof result.response.headers === 'object' &&
      !Array.isArray(result.response.headers)
    ) {
      for (const [k, v] of Object.entries(result.response.headers)) {
        if (v !== undefined && !UNSAFE_TEST_HTTP_KEYS.has(k.toLowerCase())) {
          try {
            outHeaders.set(k, v);
          } catch {
            // Skip malformed header name/value
          }
        }
      }
    }

    const status = result.response.status;
    const isNullBodyStatus = status === 101 || status === 204 || status === 205 || status === 304;
    let serialized: BodyInit | null = null;
    if (method !== 'HEAD' && !isNullBodyStatus && result.response.body !== undefined) {
      if (typeof result.response.body === 'string' || result.response.body instanceof Uint8Array) {
        serialized = result.response.body as BodyInit;
      } else {
        if (!outHeaders.has('content-type')) {
          outHeaders.set('content-type', 'application/json; charset=utf-8');
        }
        serialized = JSON.stringify(result.response.body);
      }
    }

    return new Response(serialized, {
      status,
      headers: outHeaders,
    });
  };
}

export function createTestHttpClient(
  target: TestHttpTarget,
  clientOptions: TestHttpClientOptions = {}
): TestHttpClient {
  const baseUrl = clientOptions.baseUrl ?? 'https://test.valdevra.local';
  const useCookieJar = clientOptions.cookieJar ?? true;
  const jar = new Map<string, string>();

  const fetchHandler = isFetchTargetFn(target)
    ? target
    : isPipelineTarget(target)
      ? buildFetchFromPipeline(target.pipeline, target.finalHandler)
      : createFetchHandler(target);

  async function request(
    method: TestHttpMethod,
    rawPath: string,
    options: TestHttpRequestOptions = {}
  ): Promise<TestHttpResponse> {
    const url = new URL(rawPath, baseUrl);
    if (options.query && typeof options.query === 'object' && !Array.isArray(options.query)) {
      for (const [k, v] of Object.entries(options.query)) {
        if (v !== undefined && !UNSAFE_TEST_HTTP_KEYS.has(k)) {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers = new Headers();
    for (const src of [clientOptions.defaultHeaders, options.headers]) {
      if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
      for (const [rawKey, rawVal] of Object.entries(src)) {
        const k = rawKey.trim();
        if (!k || UNSAFE_TEST_HTTP_KEYS.has(k.toLowerCase())) continue;
        if (!HTTP_HEADER_TOKEN_RE.test(k)) throw new Error(`Invalid header name "${k}"`);
        if (typeof rawVal !== 'string' || CONTROL_CHAR_TEST_HTTP_RE.test(rawVal)) {
          throw new Error(`Invalid header value for "${k}" (control characters)`);
        }
        headers.set(k, rawVal);
      }
    }
    if (options.bearerToken) {
      if (CONTROL_CHAR_TEST_HTTP_RE.test(options.bearerToken)) {
        throw new Error('Invalid bearerToken: control characters are not allowed');
      }
      headers.set('authorization', `Bearer ${options.bearerToken}`);
    }

    const mergedCookies: Record<string, string> = {};
    if (useCookieJar) {
      for (const [k, v] of jar.entries()) setSafeTestHttpProp(mergedCookies, k, v);
    }
    if (options.cookies && typeof options.cookies === 'object' && !Array.isArray(options.cookies)) {
      for (const [k, v] of Object.entries(options.cookies)) {
        if (
          typeof v === 'string' &&
          !/[;=]/.test(k) &&
          !CONTROL_CHAR_TEST_HTTP_RE.test(k) &&
          !CONTROL_CHAR_TEST_HTTP_RE.test(v)
        ) {
          setSafeTestHttpProp(mergedCookies, k, v);
        }
      }
    }
    const cookieEntries = Object.entries(mergedCookies);
    if (cookieEntries.length > 0 && !headers.has('cookie')) {
      headers.set(
        'cookie',
        cookieEntries.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
      );
    }

    let body: BodyInit | undefined = options.body;
    if (options.json !== undefined) {
      body = JSON.stringify(options.json);
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/json');
      }
    } else if (options.form !== undefined) {
      body = new URLSearchParams(options.form).toString();
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/x-www-form-urlencoded');
      }
    }

    const webReq = new Request(url.toString(), {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : body,
    });

    const raw = await fetchHandler(webReq);
    const responseHeaders: Record<string, string> = {};
    raw.headers.forEach((v, k) => {
      setSafeTestHttpProp(responseHeaders, k.toLowerCase(), v);
    });

    const setCookies = extractSetCookieHeaders(raw.headers);
    const parsedCookies: Record<string, string> = {};
    for (const line of setCookies) {
      const parsed = parseSetCookiePair(line);
      if (!parsed) continue;
      setSafeTestHttpProp(parsedCookies, parsed.name, parsed.value);
      if (useCookieJar) {
        if (parsed.maxAgeZero) jar.delete(parsed.name);
        else jar.set(parsed.name, parsed.value);
      }
    }

    let cachedBytes: Uint8Array | null = null;
    async function readBytes(): Promise<Uint8Array> {
      if (cachedBytes) return cachedBytes;
      cachedBytes = new Uint8Array(await raw.arrayBuffer());
      return cachedBytes;
    }

    async function readText(): Promise<string> {
      return utf8Dec.decode(await readBytes());
    }

    async function readJson<T = unknown>(): Promise<T> {
      const txt = await readText();
      return sanitizeTestHttpJson(JSON.parse(txt)) as T;
    }

    const wrapper: TestHttpResponse = {
      status: raw.status,
      ok: raw.ok,
      headers: responseHeaders,
      setCookies,
      cookies: parsedCookies,
      raw,
      bytes: readBytes,
      text: readText,
      json: readJson,
      expectStatus(expected: number) {
        if (raw.status !== expected) {
          throw new Error(`Expected HTTP status ${expected}, received ${raw.status} for ${method} ${url.pathname}`);
        }
        return wrapper;
      },
      expectHeader(name: string, expected?: string | RegExp) {
        const key = name.toLowerCase();
        const actual = responseHeaders[key];
        if (actual === undefined) {
          throw new Error(`Expected response header "${name}" to be present on ${method} ${url.pathname}`);
        }
        if (typeof expected === 'string' && actual !== expected) {
          throw new Error(`Expected header "${name}" to equal "${expected}", received "${actual}"`);
        }
        if (expected instanceof RegExp && !expected.test(actual)) {
          throw new Error(`Expected header "${name}" ("${actual}") to match ${String(expected)}`);
        }
        return wrapper;
      },
      expectCookie(name: string, expected?: string | RegExp) {
        if (!own.call(parsedCookies, name)) {
          throw new Error(`Expected response Set-Cookie "${name}" to be present`);
        }
        const actual = parsedCookies[name]!;
        if (typeof expected === 'string' && actual !== expected) {
          throw new Error(`Expected cookie "${name}" to equal "${expected}", received "${actual}"`);
        }
        if (expected instanceof RegExp && !expected.test(actual)) {
          throw new Error(`Expected cookie "${name}" ("${actual}") to match ${String(expected)}`);
        }
        return wrapper;
      },
      async expectJson<T = unknown>(expectedOrCheck: T | ((data: T) => void | boolean)): Promise<T> {
        const data = await readJson<T>();
        if (typeof expectedOrCheck === 'function') {
          const ok = (expectedOrCheck as (d: T) => void | boolean)(data);
          if (ok === false) {
            throw new Error(`JSON response predicate failed: ${JSON.stringify(data)}`);
          }
          return data;
        }
        if (!structuralEqual(data, expectedOrCheck)) {
          throw new Error(
            `Expected JSON ${JSON.stringify(expectedOrCheck)}, received ${JSON.stringify(data)}`
          );
        }
        return data;
      },
      async expectText(expectedOrPattern: string | RegExp): Promise<string> {
        const txt = await readText();
        if (typeof expectedOrPattern === 'string') {
          if (!txt.includes(expectedOrPattern)) {
            throw new Error(`Expected response text to contain ${JSON.stringify(expectedOrPattern)}, received ${JSON.stringify(txt)}`);
          }
        } else if (!expectedOrPattern.test(txt)) {
          throw new Error(`Expected response text to match ${String(expectedOrPattern)}, received ${JSON.stringify(txt)}`);
        }
        return txt;
      },
    };

    return wrapper;
  }

  return {
    request,
    get: (path, opts) => request('GET', path, opts),
    head: (path, opts) => request('HEAD', path, opts),
    post: (path, opts) => request('POST', path, opts),
    put: (path, opts) => request('PUT', path, opts),
    patch: (path, opts) => request('PATCH', path, opts),
    delete: (path, opts) => request('DELETE', path, opts),
    options: (path, opts) => request('OPTIONS', path, opts),
    getCookies: () => Object.fromEntries(jar.entries()),
    setCookie: (name, value) => {
      if (
        typeof name !== 'string' ||
        typeof value !== 'string' ||
        !name ||
        UNSAFE_TEST_HTTP_KEYS.has(name) ||
        /[;=]/.test(name) ||
        CONTROL_CHAR_TEST_HTTP_RE.test(name) ||
        CONTROL_CHAR_TEST_HTTP_RE.test(value)
      ) {
        return;
      }
      jar.set(name, value);
    },
    clearCookies: () => {
      jar.clear();
    },
  };
}
