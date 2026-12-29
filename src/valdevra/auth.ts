import { fromBase64Url, timingSafeEqualBytes, toBase64Url } from './cryptoInternals.ts';
import {
  CONTROL_CHAR_RE,
  HTTP_HEADER_TOKEN_RE,
  HTTP_HIER_RE,
  UNSAFE_KEYS as UNSAFE_AUTH_KEYS,
} from './htmlInternals.ts';
import {
  bytesToHex,
  formatErrorMessage,
  isContentLengthExceeded,
  isIsoExpired,
  isPlainObject,
  readHeaderCI,
  setOwn,
  stringifyJsonStrict,
  toSafeIso,
  toSafeString,
  utf8,
  utf8Dec,
} from './runtimeInternals.ts';
import type { NamedMiddleware } from './middleware.ts';
import {
  parseCookies,
  serializeCookie,
  type CookieSerializeOptions,
} from './edgeHttp.ts';

function generateRandomSecret(byteCount = 32): string {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', utf8.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

const MAX_AUTH_DATE_MS = 8_640_000_000_000_000;
const MAX_SAFE_TTL_SEC = 100 * 365 * 86_400; // 100 years (well below JS Date max 8.64e15 ms)

function normalizeAuthInt(
  value: number | undefined,
  fallback: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function normalizeFiniteNowMs(
  nowMs: number | undefined,
  fallbackFn: () => number = () => Date.now()
): number {
  if (typeof nowMs === 'number' && Number.isFinite(nowMs) && Math.abs(nowMs) <= MAX_AUTH_DATE_MS) {
    return nowMs;
  }
  const fb = fallbackFn();
  return typeof fb === 'number' && Number.isFinite(fb) && Math.abs(fb) <= MAX_AUTH_DATE_MS
    ? fb
    : Date.now();
}

function sanitizeAuthValue<T>(value: T, depth = 0, ancestors = new WeakSet<object>()): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (depth > 32) {
    throw new Error('Auth payload exceeds maximum nesting depth');
  }
  if (ancestors.has(value)) {
    throw new Error('Auth payload contains circular reference');
  }
  if (Array.isArray(value)) {
    ancestors.add(value);
    try {
      return value.map((item) => sanitizeAuthValue(item, depth + 1, ancestors)) as unknown as T;
    } finally {
      ancestors.delete(value);
    }
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  ancestors.add(value);
  try {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_AUTH_KEYS.has(key)) continue;
      setOwn(out, key, sanitizeAuthValue(val, depth + 1, ancestors));
    }
    return out as T;
  } finally {
    ancestors.delete(value);
  }
}

const MAX_JWT_PART_BYTES = 64 * 1024;
const MAX_OAUTH_RESPONSE_BYTES = 1_048_576;

function parseJwtJsonObject<T extends Record<string, unknown>>(
  bytes: Uint8Array
):
  | { ok: true; value: T }
  | { ok: false; kind: 'too_large' | 'corrupt' | 'non_object' | 'depth' } {
  if (bytes.byteLength > MAX_JWT_PART_BYTES) {
    return { ok: false, kind: 'too_large' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(utf8Dec.decode(bytes));
  } catch {
    return { ok: false, kind: 'corrupt' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, kind: 'non_object' };
  }
  try {
    return { ok: true, value: sanitizeAuthValue(raw as T) };
  } catch {
    return { ok: false, kind: 'depth' };
  }
}

function jwtParseErrorReason(
  kind: 'too_large' | 'corrupt' | 'non_object' | 'depth',
  label = 'JWT payload'
): string {
  return kind === 'too_large'
    ? `${label} exceeds maximum byte size`
    : kind === 'depth'
      ? `${label} exceeds maximum nesting depth`
      : kind === 'non_object'
        ? `Malformed ${label} JSON object`
        : `Corrupt ${label} JSON payload`;
}

async function readOAuthTextWithLimit(
  res: Response,
  maxBytes: number,
  errorCode: OAuthErrorCode,
  label: string
): Promise<string> {
  if (isContentLengthExceeded(res.headers?.get?.('content-length'), maxBytes)) {
    try {
      await res.body?.cancel();
    } catch {
      // Ignore cancellation errors on oversized responses
    }
    throw new ValdevraOAuthError(
      errorCode,
      `${label} exceeded maximum size (${maxBytes} bytes)`,
      res.status
    );
  }
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new ValdevraOAuthError(
              errorCode,
              `${label} exceeded maximum size (${maxBytes} bytes)`,
              res.status
            );
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return utf8Dec.decode(merged);
  }
  let text: string;
  if (typeof res.text === 'function') {
    text = await res.text();
  } else {
    text = stringifyJsonStrict(
      await res.json(),
      `${label} serialization failed`,
      (msg) => new ValdevraOAuthError(errorCode, msg, res.status)
    );
  }
  if (utf8.encode(text).byteLength > maxBytes) {
    throw new ValdevraOAuthError(
      errorCode,
      `${label} exceeded maximum size (${maxBytes} bytes)`,
      res.status
    );
  }
  return text;
}

export interface JwtClaims extends Record<string, unknown> {
  sub: string;
  jti?: string;
  roles?: string[];
  scopes?: string[];
  iat?: number;
  nbf?: number;
  exp?: number;
  iss?: string;
  aud?: string;
}

export interface JwtManagerOptions {
  secret?: string;
  rotatedSecrets?: string[];
  issuer?: string;
  audience?: string;
  defaultTtlSec?: number;
  clockToleranceSec?: number;
  autoJti?: boolean;
}

export function createJwtManager(options: JwtManagerOptions = {}) {
  const safeOptions = isPlainObject(options) ? (options as JwtManagerOptions) : {};
  const secret =
    typeof safeOptions.secret === 'string' && safeOptions.secret.trim()
      ? safeOptions.secret.trim()
      : generateRandomSecret(32);
  const verifySecrets = [
    secret,
    ...(Array.isArray(safeOptions.rotatedSecrets)
      ? safeOptions.rotatedSecrets
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
      : []),
  ];
  const defaultTtlSec = normalizeAuthInt(safeOptions.defaultTtlSec, 3600, 1);
  const clockToleranceSec = normalizeAuthInt(safeOptions.clockToleranceSec, 0, 0);
  const autoJti = safeOptions.autoJti ?? true;
  const maxRevokedEntries = 50_000;
  const revokedJtis = new Map<string, number>();

  function pruneRevoked(nowMs = Date.now()): void {
    const safeNow = normalizeFiniteNowMs(nowMs);
    for (const [jti, expMs] of revokedJtis.entries()) {
      if (expMs <= safeNow) revokedJtis.delete(jti);
    }
  }

  function recordRevokedJti(jti: string, expMs: number): void {
    if (!revokedJtis.has(jti) && revokedJtis.size >= maxRevokedEntries) {
      const oldest = revokedJtis.keys().next().value;
      if (oldest !== undefined) revokedJtis.delete(oldest);
    }
    revokedJtis.set(jti, expMs);
  }

  function isRevoked(jti: string, nowMs = Date.now()): boolean {
    const safeNow = normalizeFiniteNowMs(nowMs);
    pruneRevoked(safeNow);
    const expMs = revokedJtis.get(jti);
    return expMs !== undefined && expMs > safeNow;
  }

  function revokeToken(tokenOrJti: string, ttlSec = defaultTtlSec, nowMs = Date.now()): string | null {
    if (typeof tokenOrJti !== 'string') return null;
    const safeNow = normalizeFiniteNowMs(nowMs);
    const safeTtlSec =
      typeof ttlSec === 'number' && Number.isFinite(ttlSec)
        ? Math.min(MAX_SAFE_TTL_SEC, Math.max(1, Math.floor(ttlSec)))
        : Math.min(MAX_SAFE_TTL_SEC, defaultTtlSec);
    pruneRevoked(safeNow);
    const trimmed = tokenOrJti.trim();
    if (!trimmed) return null;
    if (trimmed.split('.').length === 3) {
      const payloadBytes = fromBase64Url(trimmed.split('.')[1]);
      if (!payloadBytes) return null;
      const parsedPayload = parseJwtJsonObject<Partial<JwtClaims>>(payloadBytes);
      if (!parsedPayload.ok) return null;
      const claims = parsedPayload.value;
      if (typeof claims.jti !== 'string' || !claims.jti || CONTROL_CHAR_RE.test(claims.jti)) {
        return null;
      }
      const rawExpMs =
        typeof claims.exp === 'number' && Number.isFinite(claims.exp)
          ? claims.exp * 1000
          : Number.NaN;
      const expMs =
        Number.isFinite(rawExpMs) && rawExpMs <= MAX_AUTH_DATE_MS
          ? rawExpMs
          : Math.min(MAX_AUTH_DATE_MS, safeNow + safeTtlSec * 1000);
      recordRevokedJti(claims.jti, Math.max(expMs, safeNow + 1000));
      return claims.jti;
    }
    if (CONTROL_CHAR_RE.test(trimmed)) return null;
    recordRevokedJti(trimmed, safeNow + safeTtlSec * 1000);
    return trimmed;
  }

  async function importKey(rawSecret = secret): Promise<CryptoKey> {
    return globalThis.crypto.subtle.importKey(
      'raw',
      utf8.encode(rawSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  }

  async function sign<TClaims extends JwtClaims>(
    claims: TClaims,
    ttlSec = defaultTtlSec,
    nowMs = Date.now()
  ): Promise<string> {
    const safeNow = normalizeFiniteNowMs(nowMs);
    const safeTtl =
      typeof ttlSec === 'number' && Number.isFinite(ttlSec)
        ? Math.min(MAX_SAFE_TTL_SEC, Math.max(-MAX_SAFE_TTL_SEC, Math.floor(ttlSec)))
        : Math.min(MAX_SAFE_TTL_SEC, defaultTtlSec);
    const iat = Math.floor(safeNow / 1000);
    const headerJson = JSON.stringify({ alg: 'HS256', typ: 'JWT' });
    const sanitizedClaims = isPlainObject(claims) ? sanitizeAuthValue(claims) : ({ sub: '' } as TClaims);
    const generatedJti = sanitizedClaims.jti ?? (autoJti ? `jti_${generateRandomSecret(12)}` : undefined);
    const payload: Record<string, unknown> = {
      ...sanitizedClaims,
      ...(generatedJti ? { jti: generatedJti } : {}),
      iat,
      exp: iat + safeTtl,
      ...(safeOptions.issuer ? { iss: safeOptions.issuer } : {}),
      ...(safeOptions.audience ? { aud: safeOptions.audience } : {}),
    };
    const encodedHeader = toBase64Url(utf8.encode(headerJson));
    const serializedPayload = stringifyJsonStrict(payload, 'JWT claims serialization failed');
    const encodedPayload = toBase64Url(utf8.encode(serializedPayload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const key = await importKey();
    const sigBuf = await globalThis.crypto.subtle.sign(
      'HMAC',
      key,
      utf8.encode(signingInput)
    );
    return `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`;
  }

  async function verify<TClaims extends JwtClaims = JwtClaims>(
    token: string,
    nowMs = Date.now()
  ): Promise<
    | { valid: true; claims: TClaims; header: { alg: string; typ: string } }
    | { valid: false; reason: string }
  > {
    if (typeof token !== 'string') {
      return { valid: false, reason: 'Malformed JWT structure' };
    }
    const safeNow = normalizeFiniteNowMs(nowMs);
    const parts = token.trim().split('.');
    if (parts.length !== 3) {
      return { valid: false, reason: 'Malformed JWT structure' };
    }
    const [encodedHeader, encodedPayload, encodedSig] = parts;
    const headerBytes = fromBase64Url(encodedHeader);
    const payloadBytes = fromBase64Url(encodedPayload);
    const sigBytes = fromBase64Url(encodedSig);
    if (!headerBytes || !payloadBytes || !sigBytes) {
      return { valid: false, reason: 'Invalid Base64URL encoding' };
    }

    const parsedHeader = parseJwtJsonObject<{ alg: string; typ: string }>(headerBytes);
    if (!parsedHeader.ok) {
      return { valid: false, reason: jwtParseErrorReason(parsedHeader.kind) };
    }
    const parsedClaims = parseJwtJsonObject<TClaims>(payloadBytes);
    if (!parsedClaims.ok) {
      return { valid: false, reason: jwtParseErrorReason(parsedClaims.kind) };
    }
    const header = parsedHeader.value;
    const claims = parsedClaims.value;

    if (header.alg !== 'HS256') {
      return { valid: false, reason: `Unsupported JWT algorithm "${toSafeString(header.alg)}"` };
    }

    const signingBytes = utf8.encode(`${encodedHeader}.${encodedPayload}`);
    let sigValid = false;
    for (const candidateSecret of verifySecrets) {
      const key = await importKey(candidateSecret);
      const expectedBuf = await globalThis.crypto.subtle.sign('HMAC', key, signingBytes);
      if (timingSafeEqualBytes(sigBytes, new Uint8Array(expectedBuf))) {
        sigValid = true;
        break;
      }
    }
    if (!sigValid) {
      return { valid: false, reason: 'JWT signature mismatch' };
    }

    const nowSec = Math.floor(safeNow / 1000);
    if (
      typeof claims.nbf === 'number' &&
      (!Number.isFinite(claims.nbf) || nowSec + clockToleranceSec < claims.nbf)
    ) {
      return { valid: false, reason: 'JWT token not yet active' };
    }
    if (
      typeof claims.exp === 'number' &&
      (!Number.isFinite(claims.exp) || nowSec - clockToleranceSec >= claims.exp)
    ) {
      return { valid: false, reason: 'JWT token expired' };
    }
    if (safeOptions.issuer && claims.iss !== safeOptions.issuer) {
      return { valid: false, reason: 'JWT issuer mismatch' };
    }
    if (safeOptions.audience && claims.aud !== safeOptions.audience) {
      return { valid: false, reason: 'JWT audience mismatch' };
    }
    if (typeof claims.jti === 'string' && isRevoked(claims.jti, safeNow)) {
      return { valid: false, reason: 'JWT token revoked' };
    }

    return { valid: true, claims, header };
  }

  async function rotateToken<TClaims extends JwtClaims = JwtClaims>(
    token: string,
    ttlSec = defaultTtlSec,
    nowMs = Date.now()
  ): Promise<
    | { ok: true; token: string; revokedJti: string | null; claims: TClaims }
    | { ok: false; reason: string }
  > {
    const safeNow = normalizeFiniteNowMs(nowMs);
    const verified = await verify<TClaims>(token, safeNow);
    if (!verified.valid) {
      return { ok: false, reason: verified.reason };
    }
    const revokedJti = verified.claims.jti ? revokeToken(token, ttlSec, safeNow) : null;
    const { iat: _iat, exp: _exp, nbf: _nbf, jti: _oldJti, ...restClaims } = verified.claims;
    const freshToken = await sign(
      { ...restClaims, jti: `jti_${generateRandomSecret(12)}` } as unknown as TClaims,
      ttlSec,
      safeNow
    );
    return {
      ok: true,
      token: freshToken,
      revokedJti,
      claims: verified.claims,
    };
  }

  return {
    sign,
    verify,
    revokeToken,
    isRevoked,
    rotateToken,
  };
}

export interface ApiKeyPublicRecord {
  id: string;
  ownerId: string;
  name: string;
  prefix: string;
  scopes: string[];
  roles: string[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

interface StoredApiKeyRecord extends ApiKeyPublicRecord {
  keyHash: string;
}

export function createApiKeyStore(options: { keyPrefix?: string } = {}) {
  const keyPrefix = options.keyPrefix ?? 'vld_live';
  const recordsById = new Map<string, StoredApiKeyRecord>();
  const idByPrefix = new Map<string, string>();
  let seq = 0;

  function toPublicApiKey(stored: StoredApiKeyRecord): ApiKeyPublicRecord {
    const { keyHash: _redacted, ...pub } = stored;
    return {
      ...pub,
      scopes: [...pub.scopes],
      roles: [...pub.roles],
    };
  }

  async function issue(input: {
    ownerId: string;
    name: string;
    scopes: string[];
    roles?: string[];
    expiresInSec?: number;
  }): Promise<{ rawKey: string; record: ApiKeyPublicRecord }> {
    if (!isPlainObject(input)) {
      throw new TypeError('API key issue input must be a plain object');
    }
    const ownerId = typeof input.ownerId === 'string' ? input.ownerId : '';
    const name = typeof input.name === 'string' ? input.name : '';
    if (!ownerId.trim() || !name.trim()) {
      throw new Error('API key requires non-empty ownerId and name');
    }
    const scopes = Array.isArray(input.scopes)
      ? input.scopes.filter((s): s is string => typeof s === 'string')
      : [];
    const roles = Array.isArray(input.roles)
      ? input.roles.filter((r): r is string => typeof r === 'string')
      : ['service'];
    const now = Date.now();
    const rawExpMs =
      input.expiresInSec !== undefined ? now + input.expiresInSec * 1000 : null;
    const expiresAt =
      input.expiresInSec === undefined
        ? null
        : typeof input.expiresInSec === 'number' &&
            Number.isFinite(input.expiresInSec) &&
            input.expiresInSec > 0
          ? toSafeIso(rawExpMs)
          : null;
    if (input.expiresInSec !== undefined && expiresAt === null) {
      throw new Error('API key expiresInSec must be a positive finite number within valid date range');
    }

    const id = `key_${++seq}_${now.toString(36)}`;
    const shortId = generateRandomSecret(6).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || `k${seq}`;
    const prefix = `${keyPrefix}_${shortId}`;
    const secretPart = generateRandomSecret(24);
    const rawKey = `${prefix}.${secretPart}`;
    const keyHash = await sha256Hex(rawKey);
    const stored: StoredApiKeyRecord = {
      id,
      ownerId,
      name,
      prefix,
      scopes,
      roles,
      createdAt: new Date(now).toISOString(),
      expiresAt,
      revokedAt: null,
      keyHash,
    };
    recordsById.set(id, stored);
    idByPrefix.set(prefix, id);

    return { rawKey, record: toPublicApiKey(stored) };
  }

  async function verify(
    rawKey: string,
    nowMs = Date.now()
  ): Promise<{ valid: true; record: ApiKeyPublicRecord } | { valid: false; reason: string }> {
    if (typeof rawKey !== 'string') {
      return { valid: false, reason: 'Malformed API key' };
    }
    const safeNowMs = normalizeFiniteNowMs(nowMs);
    const dotIdx = rawKey.indexOf('.');
    if (dotIdx <= 0) {
      return { valid: false, reason: 'Malformed API key' };
    }
    const prefix = rawKey.slice(0, dotIdx);
    const id = idByPrefix.get(prefix);
    if (!id) {
      return { valid: false, reason: 'Unknown API key prefix' };
    }
    const stored = recordsById.get(id);
    if (!stored) {
      return { valid: false, reason: 'API key not found' };
    }
    if (stored.revokedAt) {
      return { valid: false, reason: 'API key revoked' };
    }
    if (isIsoExpired(stored.expiresAt, safeNowMs)) {
      return { valid: false, reason: 'API key expired' };
    }

    const candidateHash = await sha256Hex(rawKey);
    const a = utf8.encode(candidateHash);
    const b = utf8.encode(stored.keyHash);
    if (!timingSafeEqualBytes(a, b)) {
      return { valid: false, reason: 'API key digest mismatch' };
    }

    return { valid: true, record: toPublicApiKey(stored) };
  }

  function revoke(id: string): boolean {
    if (typeof id !== 'string') return false;
    const existing = recordsById.get(id);
    if (!existing || existing.revokedAt) return false;
    existing.revokedAt = new Date().toISOString();
    return true;
  }

  function listKeys(): ApiKeyPublicRecord[] {
    return Array.from(recordsById.values()).map(toPublicApiKey);
  }

  return {
    issue,
    verify,
    revoke,
    listKeys,
  };
}

export interface PolicySubject {
  id: string;
  roles: string[];
  scopes?: string[];
  tenantId?: string;
}

export interface PolicyRule<TResource = Record<string, unknown>> {
  id: string;
  role: string | '*';
  action: string | '*';
  resource: string | '*';
  effect?: 'allow' | 'deny';
  condition?: (ctx: { subject: PolicySubject; resource?: TResource }) => boolean;
}

export interface PolicyEvaluation {
  allowed: boolean;
  matchedRuleId: string | null;
  reason: string;
}

export function definePolicy<TResource = Record<string, unknown>>(
  rules: Array<PolicyRule<TResource>>
) {
  function can(
    subject: PolicySubject | null | undefined,
    action: string,
    resourceName: string,
    resourceInstance?: TResource
  ): PolicyEvaluation {
    if (!subject) {
      return { allowed: false, matchedRuleId: null, reason: 'Unauthenticated subject' };
    }

    const subjectRoles = Array.isArray(subject.roles) ? subject.roles : [];
    const matching = rules.filter((rule) => {
      const roleMatch = rule.role === '*' || subjectRoles.includes(rule.role);
      const actionMatch = rule.action === '*' || rule.action === action;
      const resourceMatch = rule.resource === '*' || rule.resource === resourceName;
      if (!roleMatch || !actionMatch || !resourceMatch) return false;
      if (rule.condition) {
        return rule.condition({ subject, resource: resourceInstance });
      }
      return true;
    });

    const explicitDeny = matching.find((r) => r.effect === 'deny');
    if (explicitDeny) {
      return {
        allowed: false,
        matchedRuleId: explicitDeny.id,
        reason: `Denied by policy rule "${explicitDeny.id}"`,
      };
    }

    const explicitAllow = matching.find((r) => (r.effect ?? 'allow') === 'allow');
    if (explicitAllow) {
      return {
        allowed: true,
        matchedRuleId: explicitAllow.id,
        reason: `Allowed by policy rule "${explicitAllow.id}"`,
      };
    }

    return {
      allowed: false,
      matchedRuleId: null,
      reason: `No policy grants "${action}" on "${resourceName}" for roles [${subjectRoles.join(', ')}]`,
    };
  }

  return {
    rules,
    can,
  };
}

export function authenticateJwtOrApiKey(options: {
  jwt?: ReturnType<typeof createJwtManager>;
  apiKeys?: ReturnType<typeof createApiKeyStore>;
}): NamedMiddleware {
  return {
    name: 'authenticateJwtOrApiKey',
    handler: async (ctx, next) => {
      const headers = ctx.req.headers ?? {};
      const apiKeyHeader = readHeaderCaseInsensitive(headers, 'x-api-key');
      const authHeader = readHeaderCaseInsensitive(headers, 'authorization') ?? '';

      if (apiKeyHeader && options.apiKeys) {
        if (CONTROL_CHAR_RE.test(apiKeyHeader)) {
          ctx.res.status = 401;
          ctx.res.body = { error: 'Invalid x-api-key header' };
          return;
        }
        const res = await options.apiKeys.verify(apiKeyHeader);
        if (!res.valid) {
          ctx.res.status = 401;
          ctx.res.body = { error: res.reason };
          return;
        }
        ctx.state.user = {
          id: res.record.ownerId,
          roles: res.record.roles,
          scopes: res.record.scopes,
          authType: 'api-key',
        } satisfies PolicySubject & { authType: string };
        await next();
        return;
      }

      const bearerMatch = !CONTROL_CHAR_RE.test(authHeader)
        ? /^Bearer\s+(.*)$/i.exec(authHeader)
        : null;
      if (bearerMatch && options.jwt) {
        const token = bearerMatch[1].trim();
        if (!token) {
          ctx.res.status = 401;
          ctx.res.body = { error: 'Empty Bearer authorization token' };
          return;
        }
        const res = await options.jwt.verify(token);
        if (!res.valid) {
          ctx.res.status = 401;
          ctx.res.body = { error: res.reason };
          return;
        }
        ctx.state.user = {
          id: res.claims.sub,
          roles: Array.isArray(res.claims.roles)
            ? res.claims.roles.filter((r): r is string => typeof r === 'string')
            : [],
          scopes: Array.isArray(res.claims.scopes)
            ? res.claims.scopes.filter((s): s is string => typeof s === 'string')
            : [],
          authType: 'jwt',
        } satisfies PolicySubject & { authType: string };
        await next();
        return;
      }

      ctx.res.status = 401;
      ctx.res.body = { error: 'Missing Bearer JWT or x-api-key credential' };
    },
  };
}

export function requirePermission<TResource = Record<string, unknown>>(
  policy: ReturnType<typeof definePolicy<TResource>>,
  action: string,
  resourceName: string,
  resolveResource?: (ctx: { state: Record<string, unknown>; req: unknown }) => TResource | undefined
): NamedMiddleware {
  return {
    name: `requirePermission(${action}:${resourceName})`,
    handler: async (ctx, next) => {
      const subject = ctx.state.user as PolicySubject | undefined;
      const instance = resolveResource ? resolveResource({ state: ctx.state, req: ctx.req }) : undefined;
      const decision = policy.can(subject, action, resourceName, instance);
      ctx.state.policyDecision = decision;

      if (!decision.allowed) {
        ctx.res.status = subject ? 403 : 401;
        ctx.res.body = { error: decision.reason, matchedRuleId: decision.matchedRuleId };
        return;
      }
      await next();
    },
  };
}

export function requireScopes(
  requiredScopes: string | string[],
  mode: 'all' | 'any' = 'all'
): NamedMiddleware {
  const required = (Array.isArray(requiredScopes) ? requiredScopes : [requiredScopes])
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    name: `requireScopes(${required.join(',')})`,
    handler: async (ctx, next) => {
      const subject = ctx.state.user as PolicySubject | undefined;
      if (!subject) {
        ctx.res.status = 401;
        ctx.res.body = { error: 'Unauthenticated subject' };
        return;
      }
      const held = new Set(Array.isArray(subject.scopes) ? subject.scopes : []);
      const ok =
        required.length === 0 ||
        (mode === 'any'
          ? required.some((scope) => held.has(scope))
          : required.every((scope) => held.has(scope)));

      if (!ok) {
        ctx.res.status = 403;
        ctx.res.body = {
          error: `Insufficient scopes: requires ${mode} of [${required.join(', ')}]`,
          requiredScopes: required,
        };
        return;
      }
      await next();
    },
  };
}

export interface PasswordHasherOptions {
  iterations?: number;
  saltBytes?: number;
  derivedKeyBytes?: number;
}

export function createPasswordHasher(options: PasswordHasherOptions = {}) {
  const defaultIterations = normalizeAuthInt(options.iterations, 100_000, 10_000, 2_000_000);
  const saltBytes = normalizeAuthInt(options.saltBytes, 16, 16, 256);
  const derivedKeyBytes = normalizeAuthInt(options.derivedKeyBytes, 32, 32, 256);

  async function derive(password: string, salt: Uint8Array, iterations: number, dkLen: number): Promise<Uint8Array> {
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      utf8.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: salt as unknown as BufferSource,
        iterations,
      },
      keyMaterial,
      dkLen * 8
    );
    return new Uint8Array(derived);
  }

  async function hashPassword(password: string): Promise<string> {
    if (typeof password !== 'string' || password.length === 0) {
      throw new Error('Password must not be empty');
    }
    const salt = new Uint8Array(saltBytes);
    globalThis.crypto.getRandomValues(salt);
    const digest = await derive(password, salt, defaultIterations, derivedKeyBytes);
    return `$valdevra-pbkdf2$sha256$${defaultIterations}$${toBase64Url(salt)}$${toBase64Url(digest)}`;
  }

  async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
    if (typeof password !== 'string' || !password || typeof encodedHash !== 'string' || !encodedHash) {
      return false;
    }
    const parts = encodedHash.split('$');
    // Expected format: ["", "valdevra-pbkdf2", "sha256", "<iters>", "<saltB64>", "<hashB64>"]
    if (parts.length !== 6 || parts[1] !== 'valdevra-pbkdf2' || parts[2] !== 'sha256') {
      return false;
    }
    const iterations = Number(parts[3]);
    if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 2_000_000) {
      return false;
    }
    const salt = fromBase64Url(parts[4]);
    const expectedDigest = fromBase64Url(parts[5]);
    if (!salt || !expectedDigest || expectedDigest.length < 16) {
      return false;
    }
    const actualDigest = await derive(password, salt, iterations, expectedDigest.length);
    return timingSafeEqualBytes(actualDigest, expectedDigest);
  }

  return {
    hashPassword,
    verifyPassword,
  };
}

export interface LockoutStatus {
  key: string;
  locked: boolean;
  failures: number;
  attemptsRemaining: number;
  lockedUntil: number | null;
  retryAfterMs: number;
}

export function createAccountLockoutManager(
  options: { maxAttempts?: number; windowMs?: number; lockoutMs?: number; maxEntries?: number } = {}
) {
  const maxAttempts = normalizeAuthInt(options.maxAttempts, 5, 1);
  const windowMs = normalizeAuthInt(options.windowMs, 15 * 60_000, 1000);
  const lockoutMs = normalizeAuthInt(options.lockoutMs, 15 * 60_000, 1000);
  const maxEntries = normalizeAuthInt(options.maxEntries, 100_000, 16);
  const records = new Map<
    string,
    { failures: number; windowStartedAt: number; lockedUntil: number | null }
  >();

  function getStatus(key: string, nowMs = Date.now()): LockoutStatus {
    const safeNow = normalizeFiniteNowMs(nowMs);
    const rec = records.get(key);
    if (!rec) {
      return {
        key,
        locked: false,
        failures: 0,
        attemptsRemaining: maxAttempts,
        lockedUntil: null,
        retryAfterMs: 0,
      };
    }
    if (rec.lockedUntil !== null && safeNow < rec.lockedUntil) {
      return {
        key,
        locked: true,
        failures: rec.failures,
        attemptsRemaining: 0,
        lockedUntil: rec.lockedUntil,
        retryAfterMs: rec.lockedUntil - safeNow,
      };
    }
    if (rec.lockedUntil !== null && safeNow >= rec.lockedUntil) {
      records.delete(key);
      return {
        key,
        locked: false,
        failures: 0,
        attemptsRemaining: maxAttempts,
        lockedUntil: null,
        retryAfterMs: 0,
      };
    }
    if (safeNow - rec.windowStartedAt >= windowMs) {
      records.delete(key);
      return {
        key,
        locked: false,
        failures: 0,
        attemptsRemaining: maxAttempts,
        lockedUntil: null,
        retryAfterMs: 0,
      };
    }
    return {
      key,
      locked: false,
      failures: rec.failures,
      attemptsRemaining: Math.max(0, maxAttempts - rec.failures),
      lockedUntil: null,
      retryAfterMs: 0,
    };
  }

  function pruneStaleLockouts(safeNow: number): void {
    for (const [k, rec] of records.entries()) {
      const lockExpired = rec.lockedUntil !== null && safeNow >= rec.lockedUntil;
      const winExpired = rec.lockedUntil === null && safeNow - rec.windowStartedAt >= windowMs;
      if (lockExpired || winExpired) {
        records.delete(k);
      }
    }
  }

  function recordFailure(key: string, nowMs = Date.now()): LockoutStatus {
    const safeNow = normalizeFiniteNowMs(nowMs);
    const current = getStatus(key, safeNow);
    if (current.locked) return current;

    if (!records.has(key) && records.size >= maxEntries) {
      pruneStaleLockouts(safeNow);
      while (records.size >= maxEntries) {
        const oldest = records.keys().next().value;
        if (oldest === undefined) break;
        records.delete(oldest);
      }
    }

    const existing = records.get(key);
    const failures = (existing?.failures ?? 0) + 1;
    const windowStartedAt = existing?.windowStartedAt ?? safeNow;
    const lockedUntil = failures >= maxAttempts ? safeNow + lockoutMs : null;

    records.set(key, { failures, windowStartedAt, lockedUntil });
    return getStatus(key, safeNow);
  }

  function recordSuccess(key: string): void {
    records.delete(key);
  }

  function isLocked(key: string, nowMs = Date.now()): boolean {
    return getStatus(key, normalizeFiniteNowMs(nowMs)).locked;
  }

  function reset(key?: string): void {
    if (key === undefined) {
      records.clear();
    } else {
      records.delete(key);
    }
  }

  return {
    getStatus,
    recordFailure,
    recordSuccess,
    isLocked,
    reset,
  };
}

// ---------------------------------------------------------------------------
// RFC 6238 TOTP Multi-Factor Authentication & Single-Use Recovery Codes
// ---------------------------------------------------------------------------

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function decodeBase32(raw: string): Uint8Array | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/g, '');
  if (!cleaned) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export interface TotpManagerOptions {
  issuer?: string;
  digits?: 6 | 8;
  periodSec?: number;
  algorithm?: 'SHA-1' | 'SHA-256';
  window?: number;
  secretBytes?: number;
  preventReplay?: boolean;
}

export interface TotpSecretResult {
  secret: string;
  uri: string;
  issuer: string;
  accountName: string;
  algorithm: 'SHA-1' | 'SHA-256';
  digits: 6 | 8;
  periodSec: number;
}

export interface TotpVerifyResult {
  valid: boolean;
  delta: number | null;
  counter: number | null;
  reason?: string;
}

export interface RecoveryCodesResult {
  plaintextCodes: string[];
  hashedCodes: string[];
}

export interface RecoveryCodeVerifyResult {
  valid: boolean;
  matchedIndex: number;
  remainingHashes: string[];
}

export function createTotpManager(options: TotpManagerOptions = {}) {
  const defaultIssuer = (options.issuer ?? 'Valdevra.js').trim() || 'Valdevra.js';
  const digits: 6 | 8 = options.digits === 8 ? 8 : 6;
  const periodSec = normalizeAuthInt(options.periodSec, 30, 5);
  const algorithm: 'SHA-1' | 'SHA-256' = options.algorithm === 'SHA-256' ? 'SHA-256' : 'SHA-1';
  const defaultWindow = normalizeAuthInt(options.window, 1, 0, 5);
  const secretBytes = normalizeAuthInt(options.secretBytes, 20, 16, 64);
  const preventReplay = options.preventReplay ?? true;
  const maxReplayEntries = 50_000;
  const lastAcceptedSteps = new Map<string, number>();

  function generateSecret(accountName: string, issuerOverride?: string): TotpSecretResult {
    const cleanAccount =
      (typeof accountName === 'string' ? accountName.trim() : '') || 'user@valdevra.dev';
    const issuer =
      (typeof issuerOverride === 'string' ? issuerOverride.trim() : '') || defaultIssuer;
    const raw = new Uint8Array(secretBytes);
    globalThis.crypto.getRandomValues(raw);
    const secret = encodeBase32(raw);
    const algParam = algorithm === 'SHA-256' ? 'SHA256' : 'SHA1';
    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(cleanAccount)}`;
    const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=${algParam}&digits=${digits}&period=${periodSec}`;
    return {
      secret,
      uri,
      issuer,
      accountName: cleanAccount,
      algorithm,
      digits,
      periodSec,
    };
  }

  async function hotpAtCounter(secretBytesDecoded: Uint8Array, counter: number): Promise<string> {
    const counterBuf = new Uint8Array(8);
    const high = Math.floor(counter / 0x100000000);
    const low = counter >>> 0;
    counterBuf[0] = (high >>> 24) & 0xff;
    counterBuf[1] = (high >>> 16) & 0xff;
    counterBuf[2] = (high >>> 8) & 0xff;
    counterBuf[3] = high & 0xff;
    counterBuf[4] = (low >>> 24) & 0xff;
    counterBuf[5] = (low >>> 16) & 0xff;
    counterBuf[6] = (low >>> 8) & 0xff;
    counterBuf[7] = low & 0xff;

    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      secretBytesDecoded as unknown as BufferSource,
      { name: 'HMAC', hash: algorithm },
      false,
      ['sign']
    );
    const mac = new Uint8Array(
      await globalThis.crypto.subtle.sign('HMAC', key, counterBuf as unknown as BufferSource)
    );
    const offset = mac[mac.length - 1] & 0x0f;
    const binary =
      ((mac[offset] & 0x7f) << 24) |
      ((mac[offset + 1] & 0xff) << 16) |
      ((mac[offset + 2] & 0xff) << 8) |
      (mac[offset + 3] & 0xff);
    const mod = 10 ** digits;
    return String(binary % mod).padStart(digits, '0');
  }

  async function generateCode(secret: string, nowMs = Date.now()): Promise<string> {
    const decoded = decodeBase32(secret);
    if (!decoded) {
      throw new Error('Invalid Base32 TOTP secret');
    }
    const safeNow = normalizeFiniteNowMs(nowMs);
    const counter = Math.floor(safeNow / 1000 / periodSec);
    return hotpAtCounter(decoded, counter);
  }

  async function verifyCode(
    secret: string,
    code: string,
    verifyOptions: { nowMs?: number; window?: number; subjectId?: string } = {}
  ): Promise<TotpVerifyResult> {
    const decoded = decodeBase32(secret);
    if (!decoded) {
      return { valid: false, delta: null, counter: null, reason: 'Invalid Base32 TOTP secret' };
    }
    if (typeof code !== 'string') {
      return {
        valid: false,
        delta: null,
        counter: null,
        reason: `Expected ${digits}-digit numeric TOTP code`,
      };
    }
    const normalizedCode = code.replace(/\s+/g, '');
    if (!/^\d+$/.test(normalizedCode) || normalizedCode.length !== digits) {
      return {
        valid: false,
        delta: null,
        counter: null,
        reason: `Expected ${digits}-digit numeric TOTP code`,
      };
    }

    const nowMs = normalizeFiniteNowMs(verifyOptions.nowMs);
    const win = normalizeAuthInt(verifyOptions.window, defaultWindow, 0, 5);
    const baseCounter = Math.floor(nowMs / 1000 / periodSec);
    const providedBytes = utf8.encode(normalizedCode);

    const deltas: number[] = [0];
    for (let d = 1; d <= win; d++) {
      deltas.push(-d, d);
    }

    let matchedDelta: number | null = null;
    let matchedCounter: number | null = null;

    for (const delta of deltas) {
      const candidateCounter = baseCounter + delta;
      if (candidateCounter < 0) continue;
      const expected = await hotpAtCounter(decoded, candidateCounter);
      const expectedBytes = utf8.encode(expected);
      if (timingSafeEqualBytes(providedBytes, expectedBytes) && matchedDelta === null) {
        matchedDelta = delta;
        matchedCounter = candidateCounter;
      }
    }

    if (matchedDelta === null || matchedCounter === null) {
      return { valid: false, delta: null, counter: null, reason: 'TOTP code mismatch' };
    }

    const replayKey = verifyOptions.subjectId?.trim() || (await sha256Hex(secret));
    if (preventReplay) {
      const lastStep = lastAcceptedSteps.get(replayKey);
      if (lastStep !== undefined && matchedCounter <= lastStep) {
        return {
          valid: false,
          delta: null,
          counter: null,
          reason: 'TOTP code replay rejected for already-used time step',
        };
      }
      if (!lastAcceptedSteps.has(replayKey) && lastAcceptedSteps.size >= maxReplayEntries) {
        const oldest = lastAcceptedSteps.keys().next().value;
        if (oldest !== undefined) lastAcceptedSteps.delete(oldest);
      }
      lastAcceptedSteps.set(replayKey, matchedCounter);
    }

    return {
      valid: true,
      delta: matchedDelta,
      counter: matchedCounter,
    };
  }

  async function generateRecoveryCodes(count = 10): Promise<RecoveryCodesResult> {
    const safeCount = normalizeAuthInt(count, 10, 1, 20);
    const plaintextCodes: string[] = [];
    const hashedCodes: string[] = [];

    for (let i = 0; i < safeCount; i++) {
      const bytes = new Uint8Array(5);
      globalThis.crypto.getRandomValues(bytes);
      const raw = encodeBase32(bytes).slice(0, 8);
      const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
      plaintextCodes.push(formatted);
      const salt = generateRandomSecret(8);
      const digest = await sha256Hex(`${salt}:${raw}`);
      hashedCodes.push(`${salt}.${digest}`);
    }

    return { plaintextCodes, hashedCodes };
  }

  async function verifyRecoveryCode(
    candidateCode: string,
    hashedCodes: readonly string[]
  ): Promise<RecoveryCodeVerifyResult> {
    const safeHashedCodes = Array.isArray(hashedCodes) ? hashedCodes : [];
    if (typeof candidateCode !== 'string') {
      return { valid: false, matchedIndex: -1, remainingHashes: [...safeHashedCodes] };
    }
    const normalized = candidateCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!normalized) {
      return { valid: false, matchedIndex: -1, remainingHashes: [...safeHashedCodes] };
    }

    let matchedIndex = -1;

    for (let i = 0; i < safeHashedCodes.length; i++) {
      const entry = safeHashedCodes[i];
      if (typeof entry !== 'string') continue;
      const dotIdx = entry.indexOf('.');
      if (dotIdx <= 0) continue;
      const salt = entry.slice(0, dotIdx);
      const expectedHex = entry.slice(dotIdx + 1);
      const actualHex = await sha256Hex(`${salt}:${normalized}`);
      if (
        timingSafeEqualBytes(utf8.encode(actualHex), utf8.encode(expectedHex)) &&
        matchedIndex === -1
      ) {
        matchedIndex = i;
      }
    }

    if (matchedIndex === -1) {
      return { valid: false, matchedIndex: -1, remainingHashes: [...safeHashedCodes] };
    }

    const remainingHashes = safeHashedCodes.filter((_, idx) => idx !== matchedIndex);
    return { valid: true, matchedIndex, remainingHashes };
  }

  return {
    generateSecret,
    generateCode,
    verifyCode,
    generateRecoveryCodes,
    verifyRecoveryCode,
  };
}

// ---------------------------------------------------------------------------
// Single-Use Expiring Verification & Password-Reset Token Store
// ---------------------------------------------------------------------------

export interface OneTimeTokenStoreOptions {
  defaultTtlSec?: number;
  maxEntries?: number;
  singleActivePerSubject?: boolean;
}

export interface OneTimeTokenPublicRecord<TMetadata = Record<string, unknown>> {
  tokenId: string;
  subjectId: string;
  purpose: string;
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
  revokedAt: string | null;
  metadata?: TMetadata;
}

interface StoredOneTimeToken<TMetadata = Record<string, unknown>>
  extends OneTimeTokenPublicRecord<TMetadata> {
  tokenHash: string;
  expiresAtMs: number;
}

export type OneTimeTokenErrorCode =
  | 'TOKEN_MALFORMED'
  | 'TOKEN_NOT_FOUND'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_ALREADY_USED'
  | 'TOKEN_REVOKED'
  | 'TOKEN_PURPOSE_MISMATCH';

export type OneTimeTokenVerifyResult<TMetadata = Record<string, unknown>> =
  | { valid: true; record: OneTimeTokenPublicRecord<TMetadata> }
  | { valid: false; code: OneTimeTokenErrorCode; reason: string };

export function createOneTimeTokenStore<
  TMetadata extends Record<string, unknown> = Record<string, unknown>,
>(options: OneTimeTokenStoreOptions = {}) {
  const defaultTtlSec = normalizeAuthInt(options.defaultTtlSec, 900, 30);
  const maxEntries = normalizeAuthInt(options.maxEntries, 10_000, 16);
  const singleActivePerSubject = options.singleActivePerSubject ?? true;
  const recordsByHash = new Map<string, StoredOneTimeToken<TMetadata>>();
  let seq = 0;

  function toPublic(rec: StoredOneTimeToken<TMetadata>): OneTimeTokenPublicRecord<TMetadata> {
    const { tokenHash: _hash, expiresAtMs: _expMs, ...pub } = rec;
    return {
      ...pub,
      ...(pub.metadata !== undefined ? { metadata: sanitizeAuthValue(pub.metadata) } : {}),
    };
  }

  function pruneExpired(nowMs = Date.now()): number {
    const safeNow = normalizeFiniteNowMs(nowMs);
    let removed = 0;
    for (const [hash, rec] of recordsByHash.entries()) {
      if (safeNow >= rec.expiresAtMs) {
        recordsByHash.delete(hash);
        removed += 1;
      }
    }
    return removed;
  }

  function revokeForSubject(subjectId: string, purpose?: string, nowMs = Date.now()): number {
    const safeNow = normalizeFiniteNowMs(nowMs);
    const nowIso = new Date(safeNow).toISOString();
    let count = 0;
    for (const rec of recordsByHash.values()) {
      if (
        rec.subjectId === subjectId &&
        (purpose === undefined || rec.purpose === purpose) &&
        !rec.consumedAt &&
        !rec.revokedAt &&
        safeNow < rec.expiresAtMs
      ) {
        rec.revokedAt = nowIso;
        count += 1;
      }
    }
    return count;
  }

  async function issue(input: {
    subjectId: string;
    purpose: string;
    ttlSec?: number;
    metadata?: TMetadata;
    nowMs?: number;
  }): Promise<{ token: string; record: OneTimeTokenPublicRecord<TMetadata> }> {
    if (!isPlainObject(input)) {
      throw new TypeError('One-time token input must be a plain object');
    }
    const subjectId = typeof input.subjectId === 'string' ? input.subjectId.trim() : '';
    const purpose = typeof input.purpose === 'string' ? input.purpose.trim() : '';
    if (!subjectId || !purpose) {
      throw new Error('One-time token requires non-empty subjectId and purpose');
    }

    const nowMs = normalizeFiniteNowMs(input.nowMs);
    const ttlSec = normalizeAuthInt(input.ttlSec, defaultTtlSec, 1, MAX_SAFE_TTL_SEC);
    const safeMetadata =
      input.metadata !== undefined ? sanitizeAuthValue(input.metadata) : undefined;
    const token = `vwt_${generateRandomSecret(32)}`;
    const tokenHash = await sha256Hex(token);

    pruneExpired(nowMs);

    if (singleActivePerSubject) {
      revokeForSubject(subjectId, purpose, nowMs);
    }

    if (recordsByHash.size >= maxEntries) {
      const oldestHash = recordsByHash.keys().next().value;
      if (oldestHash !== undefined) recordsByHash.delete(oldestHash);
    }

    const tokenId = `tok_${++seq}_${nowMs.toString(36)}`;
    const expiresAtMs = Math.min(MAX_AUTH_DATE_MS, nowMs + ttlSec * 1000);

    const stored: StoredOneTimeToken<TMetadata> = {
      tokenId,
      subjectId,
      purpose,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
      consumedAt: null,
      revokedAt: null,
      ...(safeMetadata !== undefined ? { metadata: safeMetadata } : {}),
      tokenHash,
      expiresAtMs,
    };

    recordsByHash.set(tokenHash, stored);
    return { token, record: toPublic(stored) };
  }

  async function checkRecord(
    rawToken: string,
    expectedPurpose?: string,
    nowMs = Date.now()
  ): Promise<
    | { ok: true; stored: StoredOneTimeToken<TMetadata> }
    | { ok: false; code: OneTimeTokenErrorCode; reason: string }
  > {
    if (typeof rawToken !== 'string') {
      return { ok: false, code: 'TOKEN_MALFORMED', reason: 'Malformed verification token' };
    }
    const safeNow = normalizeFiniteNowMs(nowMs);
    const trimmed = rawToken.trim();
    if (!trimmed || !trimmed.startsWith('vwt_')) {
      return { ok: false, code: 'TOKEN_MALFORMED', reason: 'Malformed verification token' };
    }
    const candidateHash = await sha256Hex(trimmed);
    const stored = recordsByHash.get(candidateHash);
    if (!stored) {
      return { ok: false, code: 'TOKEN_NOT_FOUND', reason: 'Verification token not found' };
    }
    if (
      !timingSafeEqualBytes(
        utf8.encode(candidateHash),
        utf8.encode(stored.tokenHash)
      )
    ) {
      return { ok: false, code: 'TOKEN_NOT_FOUND', reason: 'Verification token digest mismatch' };
    }
    if (stored.revokedAt) {
      return { ok: false, code: 'TOKEN_REVOKED', reason: 'Verification token was revoked' };
    }
    if (stored.consumedAt) {
      return {
        ok: false,
        code: 'TOKEN_ALREADY_USED',
        reason: 'Verification token has already been used',
      };
    }
    if (safeNow >= stored.expiresAtMs) {
      return { ok: false, code: 'TOKEN_EXPIRED', reason: 'Verification token expired' };
    }
    if (
      expectedPurpose !== undefined &&
      (typeof expectedPurpose !== 'string' || stored.purpose !== expectedPurpose.trim())
    ) {
      return {
        ok: false,
        code: 'TOKEN_PURPOSE_MISMATCH',
        reason: `Token purpose "${stored.purpose}" does not match expected "${toSafeString(expectedPurpose)}"`,
      };
    }
    return { ok: true, stored };
  }

  async function verify(
    rawToken: string,
    expectedPurpose?: string,
    nowMs = Date.now()
  ): Promise<OneTimeTokenVerifyResult<TMetadata>> {
    const check = await checkRecord(rawToken, expectedPurpose, nowMs);
    if (!check.ok) {
      return { valid: false, code: check.code, reason: check.reason };
    }
    return { valid: true, record: toPublic(check.stored) };
  }

  async function consume(
    rawToken: string,
    expectedPurpose?: string,
    nowMs = Date.now()
  ): Promise<OneTimeTokenVerifyResult<TMetadata>> {
    const safeNow = normalizeFiniteNowMs(nowMs);
    const check = await checkRecord(rawToken, expectedPurpose, safeNow);
    if (!check.ok) {
      return { valid: false, code: check.code, reason: check.reason };
    }
    check.stored.consumedAt = new Date(safeNow).toISOString();
    return { valid: true, record: toPublic(check.stored) };
  }

  return {
    issue,
    verify,
    consume,
    revokeForSubject,
    pruneExpired,
  };
}

// ---------------------------------------------------------------------------
// Authentication Lifecycle Events
// ---------------------------------------------------------------------------

export type AuthEventType =
  | 'session:created'
  | 'session:rotated'
  | 'session:revoked'
  | 'session:expired'
  | 'oauth:authorize'
  | 'oauth:callback_success'
  | 'oauth:callback_failed'
  | 'oauth:token_refreshed';

export interface AuthEvent {
  type: AuthEventType;
  timestamp: string;
  subjectId?: string;
  sessionId?: string;
  provider?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}

export type AuthEventListener = (event: AuthEvent) => void | Promise<void>;

function emitAuthEventSafe(
  listener: AuthEventListener | undefined,
  event: AuthEvent
): void {
  if (!listener) return;
  try {
    const maybePromise = listener(event);
    if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
      void (maybePromise as Promise<void>).catch(() => {
        // Isolate auth telemetry listeners so failures never break auth flows
      });
    }
  } catch {
    // Isolate sync auth telemetry errors
  }
}

// ---------------------------------------------------------------------------
// Server-Side Session Store & Session Middleware
// ---------------------------------------------------------------------------

export interface SessionPublicRecord<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  publicId: string;
  subjectId: string;
  roles: string[];
  scopes: string[];
  data: TData;
  createdAt: string;
  lastAccessedAt: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
  expiresAtMs: number;
  absoluteExpiresAtMs: number;
}

export interface StoredSessionRecord<
  TData extends Record<string, unknown> = Record<string, unknown>,
> extends SessionPublicRecord<TData> {
  tokenHash: string;
}

export interface SessionStorageBackend<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  getByHash(tokenHash: string): Promise<StoredSessionRecord<TData> | null>;
  getByPublicId?(publicId: string): Promise<StoredSessionRecord<TData> | null>;
  setByHash(tokenHash: string, record: StoredSessionRecord<TData>): Promise<void>;
  deleteByHash(tokenHash: string): Promise<boolean>;
  listBySubject(subjectId: string): Promise<Array<StoredSessionRecord<TData>>>;
  deleteBySubject(subjectId: string, exceptPublicId?: string): Promise<number>;
  pruneExpired(nowMs?: number): Promise<number>;
}

export function createMemorySessionBackend<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(options: { maxEntries?: number } = {}): SessionStorageBackend<TData> {
  const maxEntries = normalizeAuthInt(options.maxEntries, 10_000, 16);
  const byHash = new Map<string, StoredSessionRecord<TData>>();
  const hashByPublicId = new Map<string, string>();

  function deleteHashInternal(tokenHash: string): boolean {
    const rec = byHash.get(tokenHash);
    if (!rec) return false;
    byHash.delete(tokenHash);
    hashByPublicId.delete(rec.publicId);
    return true;
  }

  function cloneRecord(rec: StoredSessionRecord<TData>): StoredSessionRecord<TData> {
    return {
      ...rec,
      roles: [...rec.roles],
      scopes: [...rec.scopes],
      data: sanitizeAuthValue(rec.data),
    };
  }

  async function pruneExpired(nowMs = Date.now()): Promise<number> {
    const safeNow = normalizeFiniteNowMs(nowMs);
    let removed = 0;
    for (const [hash, rec] of byHash.entries()) {
      if (safeNow >= rec.expiresAtMs || safeNow >= rec.absoluteExpiresAtMs) {
        deleteHashInternal(hash);
        removed += 1;
      }
    }
    return removed;
  }

  return {
    async getByHash(tokenHash) {
      const rec = byHash.get(tokenHash);
      return rec ? cloneRecord(rec) : null;
    },
    async getByPublicId(publicId) {
      const hash = hashByPublicId.get(publicId);
      if (!hash) return null;
      const rec = byHash.get(hash);
      return rec ? cloneRecord(rec) : null;
    },
    async setByHash(tokenHash, record) {
      if (!byHash.has(tokenHash) && byHash.size >= maxEntries) {
        await pruneExpired();
        while (byHash.size >= maxEntries) {
          const oldest = byHash.keys().next().value;
          if (oldest === undefined) break;
          deleteHashInternal(oldest);
        }
      }
      const cloned = cloneRecord(record);
      byHash.set(tokenHash, cloned);
      hashByPublicId.set(cloned.publicId, tokenHash);
    },
    async deleteByHash(tokenHash) {
      return deleteHashInternal(tokenHash);
    },
    async listBySubject(subjectId) {
      const out: Array<StoredSessionRecord<TData>> = [];
      for (const rec of byHash.values()) {
        if (rec.subjectId === subjectId) {
          out.push(cloneRecord(rec));
        }
      }
      return out;
    },
    async deleteBySubject(subjectId, exceptPublicId) {
      let count = 0;
      for (const [hash, rec] of Array.from(byHash.entries())) {
        if (rec.subjectId === subjectId && rec.publicId !== exceptPublicId) {
          if (deleteHashInternal(hash)) count += 1;
        }
      }
      return count;
    },
    pruneExpired,
  };
}

export interface ServerSessionStoreOptions<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  backend?: SessionStorageBackend<TData>;
  cookieName?: string;
  idleTimeoutSec?: number;
  absoluteTtlSec?: number;
  sliding?: boolean;
  maxEntries?: number;
  crossOriginPreview?: boolean;
  cookieOptions?: CookieSerializeOptions;
  now?: () => number;
  onAuthEvent?: AuthEventListener;
}

export function createServerSessionStore<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(options: ServerSessionStoreOptions<TData> = {}) {
  const backend = options.backend ?? createMemorySessionBackend<TData>({ maxEntries: options.maxEntries });
  const cookieName = options.cookieName?.trim() || 'valdevra_sid';
  const defaultIdleTimeoutSec = normalizeAuthInt(options.idleTimeoutSec, 1800, 5, MAX_SAFE_TTL_SEC);
  const defaultAbsoluteTtlSec = Math.max(
    defaultIdleTimeoutSec,
    normalizeAuthInt(options.absoluteTtlSec, 86_400, defaultIdleTimeoutSec, MAX_SAFE_TTL_SEC)
  );
  const sliding = options.sliding ?? true;
  const crossOriginPreview = options.crossOriginPreview ?? false;
  const nowFn = () => normalizeFiniteNowMs(options.now ? options.now() : Date.now());
  let seq = 0;

  function toPublic(rec: StoredSessionRecord<TData>): SessionPublicRecord<TData> {
    const { tokenHash: _redacted, ...pub } = rec;
    return {
      ...pub,
      roles: Array.isArray(pub.roles) ? [...pub.roles] : [],
      scopes: Array.isArray(pub.scopes) ? [...pub.scopes] : [],
      data: sanitizeAuthValue(pub.data),
    };
  }

  function effectiveExpiryMs(rec: StoredSessionRecord<TData>): number {
    return Math.min(rec.expiresAtMs, rec.absoluteExpiresAtMs);
  }

  async function resolveStoredByRawToken(
    rawToken: string
  ): Promise<{ tokenHash: string; stored: StoredSessionRecord<TData> } | null> {
    if (typeof rawToken !== 'string') return null;
    const trimmed = rawToken.trim();
    if (!trimmed || !trimmed.startsWith('vses_')) return null;
    const candidateHash = await sha256Hex(trimmed);
    const stored = await backend.getByHash(candidateHash);
    if (!stored) return null;
    if (!timingSafeEqualBytes(utf8.encode(candidateHash), utf8.encode(stored.tokenHash))) {
      return null;
    }
    return { tokenHash: candidateHash, stored };
  }

  async function create(input: {
    subjectId: string;
    roles?: string[];
    scopes?: string[];
    data?: TData;
    idleTimeoutSec?: number;
    absoluteTtlSec?: number;
    nowMs?: number;
  }): Promise<{ sessionId: string; record: SessionPublicRecord<TData> }> {
    if (!isPlainObject(input)) {
      throw new TypeError('Server session create input must be a plain object');
    }
    const subjectId = typeof input.subjectId === 'string' ? input.subjectId.trim() : '';
    if (!subjectId) {
      throw new Error('Server session requires a non-empty subjectId');
    }
    const nowMs = normalizeFiniteNowMs(input.nowMs, nowFn);
    const idleSec = normalizeAuthInt(input.idleTimeoutSec, defaultIdleTimeoutSec, 5, MAX_SAFE_TTL_SEC);
    const absSec = Math.max(
      idleSec,
      normalizeAuthInt(input.absoluteTtlSec, defaultAbsoluteTtlSec, idleSec, MAX_SAFE_TTL_SEC)
    );
    const absExpMs = Math.min(MAX_AUTH_DATE_MS, nowMs + absSec * 1000);
    const idleExpMs = Math.min(absExpMs, nowMs + idleSec * 1000);

    const rawToken = `vses_${generateRandomSecret(32)}`;
    const tokenHash = await sha256Hex(rawToken);
    const publicId = `sess_${++seq}_${nowMs.toString(36)}_${generateRandomSecret(4)}`;

    const stored: StoredSessionRecord<TData> = {
      publicId,
      tokenHash,
      subjectId,
      roles: Array.isArray(input.roles) ? [...input.roles] : [],
      scopes: Array.isArray(input.scopes) ? [...input.scopes] : [],
      data: sanitizeAuthValue((input.data ?? {}) as TData),
      createdAt: new Date(nowMs).toISOString(),
      lastAccessedAt: new Date(nowMs).toISOString(),
      idleExpiresAt: new Date(idleExpMs).toISOString(),
      absoluteExpiresAt: new Date(absExpMs).toISOString(),
      expiresAtMs: idleExpMs,
      absoluteExpiresAtMs: absExpMs,
    };

    await backend.setByHash(tokenHash, stored);
    emitAuthEventSafe(options.onAuthEvent, {
      type: 'session:created',
      timestamp: stored.createdAt,
      subjectId,
      sessionId: publicId,
    });

    return { sessionId: rawToken, record: toPublic(stored) };
  }

  async function get(
    rawToken: string,
    getOptions: { touch?: boolean; nowMs?: number } = {}
  ): Promise<SessionPublicRecord<TData> | null> {
    const nowMs = normalizeFiniteNowMs(getOptions.nowMs, nowFn);
    const resolved = await resolveStoredByRawToken(rawToken);
    if (!resolved) return null;

    const { tokenHash, stored } = resolved;
    if (nowMs >= effectiveExpiryMs(stored)) {
      await backend.deleteByHash(tokenHash);
      emitAuthEventSafe(options.onAuthEvent, {
        type: 'session:expired',
        timestamp: new Date(nowMs).toISOString(),
        subjectId: stored.subjectId,
        sessionId: stored.publicId,
      });
      return null;
    }

    const shouldTouch = getOptions.touch ?? sliding;
    if (shouldTouch) {
      const nextIdleMs = Math.min(stored.absoluteExpiresAtMs, nowMs + defaultIdleTimeoutSec * 1000);
      stored.lastAccessedAt = new Date(nowMs).toISOString();
      stored.expiresAtMs = nextIdleMs;
      stored.idleExpiresAt = new Date(nextIdleMs).toISOString();
      await backend.setByHash(tokenHash, stored);
    }

    return toPublic(stored);
  }

  async function updateData(
    rawToken: string,
    updater: Partial<TData> | ((current: TData) => TData),
    nowMs = nowFn()
  ): Promise<SessionPublicRecord<TData> | null> {
    const safeNow = normalizeFiniteNowMs(nowMs, nowFn);
    const resolved = await resolveStoredByRawToken(rawToken);
    if (!resolved) return null;
    const { tokenHash, stored } = resolved;
    if (safeNow >= effectiveExpiryMs(stored)) {
      await backend.deleteByHash(tokenHash);
      return null;
    }

    let nextData: TData;
    if (typeof updater === 'function') {
      nextData = sanitizeAuthValue(updater(sanitizeAuthValue(stored.data)));
    } else if (updater && typeof updater === 'object' && !Array.isArray(updater)) {
      nextData = sanitizeAuthValue({ ...stored.data, ...updater } as TData);
    } else {
      throw new TypeError('Session updateData requires a plain object or updater function');
    }
    stored.data = nextData;
    stored.lastAccessedAt = new Date(safeNow).toISOString();
    if (sliding) {
      const nextIdleMs = Math.min(stored.absoluteExpiresAtMs, safeNow + defaultIdleTimeoutSec * 1000);
      stored.expiresAtMs = nextIdleMs;
      stored.idleExpiresAt = new Date(nextIdleMs).toISOString();
    }
    await backend.setByHash(tokenHash, stored);
    return toPublic(stored);
  }

  async function rotate(
    rawToken: string,
    rotateOptions: {
      roles?: string[];
      scopes?: string[];
      data?: TData;
      preserveAbsoluteExpiry?: boolean;
      nowMs?: number;
    } = {}
  ): Promise<{ sessionId: string; record: SessionPublicRecord<TData> } | null> {
    const nowMs = normalizeFiniteNowMs(rotateOptions.nowMs, nowFn);
    const resolved = await resolveStoredByRawToken(rawToken);
    if (!resolved) return null;
    const { tokenHash: oldHash, stored: oldStored } = resolved;

    if (nowMs >= effectiveExpiryMs(oldStored)) {
      await backend.deleteByHash(oldHash);
      emitAuthEventSafe(options.onAuthEvent, {
        type: 'session:expired',
        timestamp: new Date(nowMs).toISOString(),
        subjectId: oldStored.subjectId,
        sessionId: oldStored.publicId,
      });
      return null;
    }

    const nextData = sanitizeAuthValue(rotateOptions.data ?? oldStored.data);
    const nextRoles = Array.isArray(rotateOptions.roles)
      ? [...rotateOptions.roles]
      : Array.isArray(oldStored.roles)
        ? [...oldStored.roles]
        : [];
    const nextScopes = Array.isArray(rotateOptions.scopes)
      ? [...rotateOptions.scopes]
      : Array.isArray(oldStored.scopes)
        ? [...oldStored.scopes]
        : [];

    const preserveAbs = rotateOptions.preserveAbsoluteExpiry ?? true;
    const nextAbsMs = preserveAbs
      ? Math.min(MAX_AUTH_DATE_MS, oldStored.absoluteExpiresAtMs)
      : Math.min(MAX_AUTH_DATE_MS, nowMs + defaultAbsoluteTtlSec * 1000);
    const nextIdleMs = Math.min(nextAbsMs, nowMs + defaultIdleTimeoutSec * 1000);

    const newRawToken = `vses_${generateRandomSecret(32)}`;
    const newHash = await sha256Hex(newRawToken);
    const newPublicId = `sess_${++seq}_${nowMs.toString(36)}_${generateRandomSecret(4)}`;

    const nextStored: StoredSessionRecord<TData> = {
      publicId: newPublicId,
      tokenHash: newHash,
      subjectId: oldStored.subjectId,
      roles: nextRoles,
      scopes: nextScopes,
      data: nextData,
      createdAt: oldStored.createdAt,
      lastAccessedAt: new Date(nowMs).toISOString(),
      idleExpiresAt: new Date(nextIdleMs).toISOString(),
      absoluteExpiresAt: new Date(nextAbsMs).toISOString(),
      expiresAtMs: nextIdleMs,
      absoluteExpiresAtMs: nextAbsMs,
    };

    await backend.deleteByHash(oldHash);
    await backend.setByHash(newHash, nextStored);
    emitAuthEventSafe(options.onAuthEvent, {
      type: 'session:rotated',
      timestamp: nextStored.lastAccessedAt,
      subjectId: nextStored.subjectId,
      sessionId: newPublicId,
      metadata: { previousSessionId: oldStored.publicId },
    });

    return { sessionId: newRawToken, record: toPublic(nextStored) };
  }

  async function revoke(rawToken: string, nowMs = nowFn()): Promise<boolean> {
    const safeNow = normalizeFiniteNowMs(nowMs, nowFn);
    const resolved = await resolveStoredByRawToken(rawToken);
    if (!resolved) return false;
    const deleted = await backend.deleteByHash(resolved.tokenHash);
    if (deleted) {
      emitAuthEventSafe(options.onAuthEvent, {
        type: 'session:revoked',
        timestamp: new Date(safeNow).toISOString(),
        subjectId: resolved.stored.subjectId,
        sessionId: resolved.stored.publicId,
      });
    }
    return deleted;
  }

  async function revokeByPublicId(publicId: string, nowMs = nowFn()): Promise<boolean> {
    if (!backend.getByPublicId || typeof publicId !== 'string') return false;
    const safeNow = normalizeFiniteNowMs(nowMs, nowFn);
    const stored = await backend.getByPublicId(publicId);
    if (!stored) return false;
    const deleted = await backend.deleteByHash(stored.tokenHash);
    if (deleted) {
      emitAuthEventSafe(options.onAuthEvent, {
        type: 'session:revoked',
        timestamp: new Date(safeNow).toISOString(),
        subjectId: stored.subjectId,
        sessionId: stored.publicId,
      });
    }
    return deleted;
  }

  async function listSubjectSessions(
    subjectId: string,
    nowMs = nowFn()
  ): Promise<Array<SessionPublicRecord<TData>>> {
    const safeNow = normalizeFiniteNowMs(nowMs, nowFn);
    const list = await backend.listBySubject(subjectId);
    const active: Array<SessionPublicRecord<TData>> = [];
    for (const rec of list) {
      if (safeNow >= effectiveExpiryMs(rec)) {
        await backend.deleteByHash(rec.tokenHash);
      } else {
        active.push(toPublic(rec));
      }
    }
    return active;
  }

  async function revokeSubjectSessions(
    subjectId: string,
    opts: { exceptPublicId?: string; nowMs?: number } = {}
  ): Promise<number> {
    const nowMs = normalizeFiniteNowMs(opts.nowMs, nowFn);
    const count = await backend.deleteBySubject(subjectId, opts.exceptPublicId);
    if (count > 0) {
      emitAuthEventSafe(options.onAuthEvent, {
        type: 'session:revoked',
        timestamp: new Date(nowMs).toISOString(),
        subjectId,
        metadata: { revokedCount: count, exceptSessionId: opts.exceptPublicId ?? null },
      });
    }
    return count;
  }

  async function pruneExpired(nowMs = nowFn()): Promise<number> {
    return backend.pruneExpired(normalizeFiniteNowMs(nowMs, nowFn));
  }

  function buildSetCookieHeader(
    rawToken: string,
    recordOrMaxAgeSec?: SessionPublicRecord<TData> | number,
    overrideOptions?: CookieSerializeOptions
  ): string {
    const maxAgeSec =
      typeof recordOrMaxAgeSec === 'number'
        ? normalizeAuthInt(recordOrMaxAgeSec, defaultIdleTimeoutSec, 0)
        : recordOrMaxAgeSec
          ? Math.max(0, Math.floor((effectiveExpiryMs({ ...recordOrMaxAgeSec, tokenHash: '' }) - normalizeFiniteNowMs(undefined, nowFn)) / 1000))
          : defaultIdleTimeoutSec;

    return serializeCookie(cookieName, rawToken, {
      httpOnly: true,
      path: '/',
      maxAge: maxAgeSec,
      ...(options.cookieOptions ?? {}),
      ...(crossOriginPreview
        ? { secure: true, sameSite: 'None' as const, partitioned: true }
        : {
            secure: options.cookieOptions?.secure ?? false,
            sameSite: options.cookieOptions?.sameSite ?? 'Lax',
          }),
      ...(overrideOptions ?? {}),
    });
  }

  function buildClearCookieHeader(overrideOptions?: CookieSerializeOptions): string {
    return serializeCookie(cookieName, '', {
      httpOnly: true,
      path: '/',
      maxAge: 0,
      expires: new Date(0),
      ...(options.cookieOptions ?? {}),
      ...(crossOriginPreview
        ? { secure: true, sameSite: 'None' as const, partitioned: true }
        : {
            secure: options.cookieOptions?.secure ?? false,
            sameSite: options.cookieOptions?.sameSite ?? 'Lax',
          }),
      ...(overrideOptions ?? {}),
    });
  }

  return {
    cookieName,
    idleTimeoutSec: defaultIdleTimeoutSec,
    absoluteTtlSec: defaultAbsoluteTtlSec,
    create,
    get,
    updateData,
    rotate,
    revoke,
    revokeByPublicId,
    listSubjectSessions,
    revokeSubjectSessions,
    pruneExpired,
    buildSetCookieHeader,
    buildClearCookieHeader,
  };
}

export interface SessionMiddlewareOptions {
  cookieName?: string;
  allowBearer?: boolean;
  touch?: boolean;
  refreshCookieOnTouch?: boolean;
  requireAuth?: boolean;
}

const readHeaderCaseInsensitive = (
  headers: Record<string, string> | undefined,
  targetName: string
): string | undefined => readHeaderCI(headers, targetName.toLowerCase());

export function sessionMiddleware<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(
  store: ReturnType<typeof createServerSessionStore<TData>>,
  options: SessionMiddlewareOptions = {}
): NamedMiddleware {
  const cookieName = options.cookieName ?? store.cookieName;
  const allowBearer = options.allowBearer ?? true;
  const refreshCookieOnTouch = options.refreshCookieOnTouch ?? true;
  const requireAuth = options.requireAuth ?? false;

  return {
    name: `sessionMiddleware(${cookieName})`,
    handler: async (ctx, next) => {
      const cookieHeader = readHeaderCaseInsensitive(ctx.req.headers, 'cookie');
      const cookies = parseCookies(cookieHeader);
      let rawToken = cookies[cookieName];

      if (!rawToken && allowBearer) {
        const authHeader = readHeaderCaseInsensitive(ctx.req.headers, 'authorization');
        const bearerMatch =
          authHeader && !CONTROL_CHAR_RE.test(authHeader)
            ? /^Bearer\s+(.*)$/i.exec(authHeader)
            : null;
        if (bearerMatch) {
          const candidate = bearerMatch[1].trim();
          if (candidate.startsWith('vses_')) {
            rawToken = candidate;
          }
        }
      }

      if (rawToken) {
        const session = await store.get(rawToken, { touch: options.touch });
        if (session) {
          ctx.state.session = session;
          ctx.state.sessionToken = rawToken;
          ctx.state.user = {
            id: session.subjectId,
            roles: session.roles,
            scopes: session.scopes,
            authType: 'session',
            sessionPublicId: session.publicId,
          } satisfies PolicySubject & { authType: string; sessionPublicId: string };

          if (refreshCookieOnTouch && cookies[cookieName]) {
            ctx.res.headers['set-cookie'] = store.buildSetCookieHeader(rawToken, session);
          }

          await next();
          return;
        }
      }

      if (requireAuth) {
        ctx.res.status = 401;
        ctx.res.body = { error: 'Valid session required' };
        return;
      }

      await next();
    },
  };
}

// ---------------------------------------------------------------------------
// External Identity-Provider OAuth 2.0 / OIDC & JWKS Adapters
// ---------------------------------------------------------------------------

export type OAuthFetchFn = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

export interface JsonWebKeyLike {
  kty: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
  key_ops?: string[];
  ext?: boolean;
}

export interface JsonWebKeySetLike {
  keys: JsonWebKeyLike[];
}

export type OAuthErrorCode =
  | 'INVALID_PROVIDER_URL'
  | 'INVALID_REDIRECT_URI'
  | 'OAUTH_PROVIDER_ERROR'
  | 'INVALID_STATE'
  | 'STATE_EXPIRED'
  | 'MISSING_CODE'
  | 'TOKEN_EXCHANGE_FAILED'
  | 'TOKEN_REFRESH_FAILED'
  | 'INVALID_ID_TOKEN'
  | 'ID_TOKEN_SIGNATURE_INVALID'
  | 'NONCE_MISMATCH'
  | 'ISSUER_MISMATCH'
  | 'AUDIENCE_MISMATCH'
  | 'ID_TOKEN_EXPIRED'
  | 'USERINFO_FAILED';

export class ValdevraOAuthError extends Error {
  readonly code: OAuthErrorCode;
  readonly status?: number;

  constructor(code: OAuthErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'ValdevraOAuthError';
    this.code = code;
    this.status = status;
  }
}

function assertSafeEndpointUrl(rawUrl: string, allowInsecureLocalhost: boolean): URL {
  if (typeof rawUrl !== 'string' || CONTROL_CHAR_RE.test(rawUrl)) {
    throw new ValdevraOAuthError('INVALID_PROVIDER_URL', `Invalid OAuth endpoint URL "${toSafeString(rawUrl)}"`);
  }
  const trimmed = rawUrl.trim();
  if (!HTTP_HIER_RE.test(trimmed)) {
    throw new ValdevraOAuthError('INVALID_PROVIDER_URL', `Invalid OAuth endpoint URL "${rawUrl}"`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValdevraOAuthError('INVALID_PROVIDER_URL', `Invalid OAuth endpoint URL "${rawUrl}"`);
  }
  if (parsed.username || parsed.password) {
    throw new ValdevraOAuthError('INVALID_PROVIDER_URL', `OAuth endpoint URL must not contain embedded credentials`);
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol === 'https:') return parsed;
  if (
    allowInsecureLocalhost &&
    protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]')
  ) {
    return parsed;
  }
  throw new ValdevraOAuthError(
    'INVALID_PROVIDER_URL',
    `Unsafe OAuth endpoint scheme "${parsed.protocol}" for "${rawUrl}"`
  );
}

const OAUTH_REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
const OAUTH_SENSITIVE_REDIRECT_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie']);

async function fetchOAuthWithRedirects(
  fetchFn: OAuthFetchFn,
  initialUrl: string,
  init: RequestInit & { headers?: Record<string, string> },
  options: { allowInsecureLocalhost: boolean; sameOriginOnly: boolean; maxRedirects?: number }
): Promise<Response> {
  const initialValidated = assertSafeEndpointUrl(initialUrl, options.allowInsecureLocalhost);
  const rawMax = options.maxRedirects;
  const maxRedirects =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(0, Math.min(10, Math.floor(rawMax)))
      : 3;

  let currentUrl = initialValidated;
  let method = (init.method ?? 'GET').toUpperCase();
  let body = init.body;
  let headers: Record<string, string> = {};
  if (init.headers) {
    for (const [k, v] of Object.entries(init.headers)) {
      if (
        UNSAFE_AUTH_KEYS.has(k.toLowerCase()) ||
        CONTROL_CHAR_RE.test(k) ||
        !HTTP_HEADER_TOKEN_RE.test(k) ||
        typeof v !== 'string' ||
        CONTROL_CHAR_RE.test(v)
      ) {
        continue;
      }
      setOwn(headers, k, v);
    }
  }

  for (let hop = 0; ; hop++) {
    const res = await fetchFn(currentUrl.toString(), {
      ...init,
      method,
      headers,
      ...(body !== undefined ? { body } : {}),
      redirect: 'manual',
    });

    if (!OAUTH_REDIRECT_STATUS_CODES.has(res.status)) {
      return res;
    }

    const location = res.headers.get('location');
    try {
      await res.body?.cancel();
    } catch {
      // Best-effort cancellation of redirect response body
    }

    if (hop >= maxRedirects) {
      throw new ValdevraOAuthError(
        'INVALID_PROVIDER_URL',
        `OAuth endpoint exceeded redirect limit (${maxRedirects})`
      );
    }
    if (typeof location !== 'string' || !location.trim()) {
      throw new ValdevraOAuthError(
        'INVALID_PROVIDER_URL',
        `OAuth endpoint redirect (${res.status}) missing Location header`
      );
    }
    if (CONTROL_CHAR_RE.test(location)) {
      throw new ValdevraOAuthError(
        'INVALID_PROVIDER_URL',
        'OAuth endpoint redirect Location header contains control characters'
      );
    }

    let resolved: URL;
    try {
      resolved = new URL(location, currentUrl);
    } catch {
      throw new ValdevraOAuthError(
        'INVALID_PROVIDER_URL',
        `OAuth endpoint redirect (${res.status}) contained invalid Location URL`
      );
    }
    const nextUrl = assertSafeEndpointUrl(resolved.toString(), options.allowInsecureLocalhost);
    if (options.sameOriginOnly && nextUrl.origin !== initialValidated.origin) {
      throw new ValdevraOAuthError(
        'INVALID_PROVIDER_URL',
        `OAuth endpoint redirect escaped allowed origin "${initialValidated.origin}"`
      );
    }

    const crossOrigin = nextUrl.origin !== currentUrl.origin;
    const dropBody =
      res.status === 303 ||
      ((res.status === 301 || res.status === 302) && method !== 'GET' && method !== 'HEAD');

    const nextHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      const lower = k.toLowerCase();
      if (crossOrigin && OAUTH_SENSITIVE_REDIRECT_HEADERS.has(lower)) continue;
      if (dropBody && (lower === 'content-type' || lower === 'content-length')) continue;
      setOwn(nextHeaders, k, v);
    }

    if (dropBody) {
      method = 'GET';
      body = undefined;
    }
    headers = nextHeaders;
    currentUrl = nextUrl;
  }
}

export type SupportedJwksAlg = 'RS256' | 'RS384' | 'RS512' | 'ES256' | 'ES384';

export interface VerifyJwtWithJwksOptions {
  jwks?: JsonWebKeySetLike;
  jwksUri?: string;
  fetchFn?: OAuthFetchFn;
  allowedAlgs?: SupportedJwksAlg[];
  allowInsecureLocalhost?: boolean;
}

export interface VerifiedJwksJwtResult<TClaims extends Record<string, unknown> = Record<string, unknown>> {
  valid: boolean;
  header?: { alg?: string; kid?: string; typ?: string };
  claims?: TClaims;
  reason?: string;
}

const DEFAULT_ALLOWED_JWKS_ALGS: SupportedJwksAlg[] = ['RS256', 'RS384', 'RS512', 'ES256', 'ES384'];

function mapJwksAlgToWebCrypto(
  alg: string,
  jwk: JsonWebKeyLike
): { importParams: RsaHashedImportParams | EcKeyImportParams; verifyParams: AlgorithmIdentifier | EcdsaParams } | null {
  if (alg === 'RS256' && jwk.kty === 'RSA') {
    return {
      importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      verifyParams: 'RSASSA-PKCS1-v1_5',
    };
  }
  if (alg === 'RS384' && jwk.kty === 'RSA') {
    return {
      importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' },
      verifyParams: 'RSASSA-PKCS1-v1_5',
    };
  }
  if (alg === 'RS512' && jwk.kty === 'RSA') {
    return {
      importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
      verifyParams: 'RSASSA-PKCS1-v1_5',
    };
  }
  if (alg === 'ES256' && jwk.kty === 'EC' && (!jwk.crv || jwk.crv === 'P-256')) {
    return {
      importParams: { name: 'ECDSA', namedCurve: 'P-256' },
      verifyParams: { name: 'ECDSA', hash: 'SHA-256' },
    };
  }
  if (alg === 'ES384' && jwk.kty === 'EC' && (!jwk.crv || jwk.crv === 'P-384')) {
    return {
      importParams: { name: 'ECDSA', namedCurve: 'P-384' },
      verifyParams: { name: 'ECDSA', hash: 'SHA-384' },
    };
  }
  return null;
}

export async function verifyJwtWithJwks<
  TClaims extends Record<string, unknown> = Record<string, unknown>,
>(
  jwt: string,
  options: VerifyJwtWithJwksOptions
): Promise<VerifiedJwksJwtResult<TClaims>> {
  if (typeof jwt !== 'string') {
    return { valid: false, reason: 'Malformed JWT structure' };
  }
  const parts = jwt.trim().split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Malformed JWT structure' };
  }
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const headerBytes = fromBase64Url(encodedHeader);
  const payloadBytes = fromBase64Url(encodedPayload);
  const sigBytes = fromBase64Url(encodedSig);
  if (!headerBytes || !payloadBytes || !sigBytes) {
    return { valid: false, reason: 'Invalid JWT Base64URL encoding' };
  }

  const parsedHeader = parseJwtJsonObject<{ alg?: string; kid?: string; typ?: string }>(headerBytes);
  if (!parsedHeader.ok) {
    return { valid: false, reason: jwtParseErrorReason(parsedHeader.kind) };
  }
  const parsedClaims = parseJwtJsonObject<TClaims>(payloadBytes);
  if (!parsedClaims.ok) {
    return { valid: false, reason: jwtParseErrorReason(parsedClaims.kind) };
  }
  const header = parsedHeader.value;
  const claims = parsedClaims.value;

  const alg = header.alg;
  const safeOpts = isPlainObject(options) ? (options as VerifyJwtWithJwksOptions) : {};
  const allowedAlgs = Array.isArray(safeOpts.allowedAlgs)
    ? safeOpts.allowedAlgs
    : DEFAULT_ALLOWED_JWKS_ALGS;
  if (typeof alg !== 'string' || !alg || alg.toLowerCase() === 'none' || !allowedAlgs.includes(alg as SupportedJwksAlg)) {
    return {
      valid: false,
      header,
      reason: `Unsupported or disallowed JWT algorithm "${toSafeString(alg)}"`,
    };
  }

  let keySet = options.jwks;
  if (!keySet && options.jwksUri) {
    const fetchFn = options.fetchFn ?? globalThis.fetch;
    const allowInsecure = options.allowInsecureLocalhost ?? false;
    const safeUrl = assertSafeEndpointUrl(options.jwksUri, allowInsecure);
    const res = await fetchOAuthWithRedirects(
      fetchFn,
      safeUrl.toString(),
      {
        method: 'GET',
        headers: { accept: 'application/json' },
      },
      { allowInsecureLocalhost: allowInsecure, sameOriginOnly: false }
    );
    if (!res.ok) {
      return { valid: false, header, reason: `JWKS fetch failed (${res.status})` };
    }
    let jwksText: string;
    try {
      jwksText = await readOAuthTextWithLimit(res, MAX_OAUTH_RESPONSE_BYTES, 'INVALID_PROVIDER_URL', 'JWKS response');
    } catch (err) {
      return {
        valid: false,
        header,
        reason: err instanceof Error ? err.message : 'JWKS response exceeded maximum size',
      };
    }
    try {
      const parsedJwks = JSON.parse(jwksText) as unknown;
      if (!parsedJwks || typeof parsedJwks !== 'object' || Array.isArray(parsedJwks)) {
        return { valid: false, header, reason: 'JWKS response must be a JSON object' };
      }
      keySet = sanitizeAuthValue(parsedJwks) as JsonWebKeySetLike;
    } catch {
      return { valid: false, header, reason: 'Invalid JWKS JSON payload' };
    }
  }

  if (!keySet || !Array.isArray(keySet.keys) || keySet.keys.length === 0) {
    return { valid: false, header, reason: 'No JWKS keys available for signature verification' };
  }

  const candidates = keySet.keys.filter((jwk) => {
    if (!jwk || typeof jwk !== 'object' || Array.isArray(jwk)) return false;
    if (jwk.use && jwk.use !== 'sig') return false;
    if (header.kid !== undefined && (typeof header.kid !== 'string' || jwk.kid !== header.kid)) {
      return false;
    }
    if (jwk.alg && jwk.alg !== alg) return false;
    return mapJwksAlgToWebCrypto(alg, jwk) !== null;
  });

  if (candidates.length === 0) {
    return {
      valid: false,
      header,
      reason:
        typeof header.kid === 'string' && header.kid
          ? `No matching JWK found for kid "${header.kid}" and alg "${alg}"`
          : `No matching JWK found for alg "${alg}"`,
    };
  }

  const signingBytes = utf8.encode(`${encodedHeader}.${encodedPayload}`);
  for (const jwk of candidates) {
    const mapped = mapJwksAlgToWebCrypto(alg, jwk);
    if (!mapped) continue;
    try {
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        'jwk',
        jwk as JsonWebKey,
        mapped.importParams,
        false,
        ['verify']
      );
      const verified = await globalThis.crypto.subtle.verify(
        mapped.verifyParams,
        cryptoKey,
        sigBytes as unknown as BufferSource,
        signingBytes as unknown as BufferSource
      );
      if (verified) {
        return { valid: true, header, claims };
      }
    } catch {
      // Try next candidate JWK
    }
  }

  return { valid: false, header, reason: 'JWT cryptographic signature verification failed' };
}

export interface OidcDiscoveryDocument {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userInfoEndpoint?: string;
  jwksUri?: string;
  revocationEndpoint?: string;
  scopesSupported?: string[];
  raw: Record<string, unknown>;
}

export async function fetchOidcDiscovery(
  issuerUrl: string,
  options: { fetchFn?: OAuthFetchFn; allowInsecureLocalhost?: boolean } = {}
): Promise<OidcDiscoveryDocument> {
  const allowInsecure = options.allowInsecureLocalhost ?? false;
  const base = assertSafeEndpointUrl(issuerUrl, allowInsecure);
  const wellKnownUrl = new URL(
    base.pathname.endsWith('/.well-known/openid-configuration')
      ? base.toString()
      : `${base.toString().replace(/\/+$/, '')}/.well-known/openid-configuration`
  );
  assertSafeEndpointUrl(wellKnownUrl.toString(), allowInsecure);

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const res = await fetchOAuthWithRedirects(
    fetchFn,
    wellKnownUrl.toString(),
    {
      method: 'GET',
      headers: { accept: 'application/json' },
    },
    { allowInsecureLocalhost: allowInsecure, sameOriginOnly: false }
  );
  if (!res.ok) {
    throw new ValdevraOAuthError(
      'INVALID_PROVIDER_URL',
      `Failed to fetch OIDC discovery document (${res.status})`,
      res.status
    );
  }
  const discoveryText = await readOAuthTextWithLimit(
    res,
    MAX_OAUTH_RESPONSE_BYTES,
    'INVALID_PROVIDER_URL',
    'OIDC discovery document'
  );
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(discoveryText) as unknown;
  } catch {
    throw new ValdevraOAuthError(
      'INVALID_PROVIDER_URL',
      'OIDC discovery document contained invalid JSON'
    );
  }
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    throw new ValdevraOAuthError(
      'INVALID_PROVIDER_URL',
      'OIDC discovery document must be a JSON object'
    );
  }
  let raw: Record<string, unknown>;
  try {
    raw = sanitizeAuthValue(rawJson as Record<string, unknown>);
  } catch {
    throw new ValdevraOAuthError(
      'INVALID_PROVIDER_URL',
      'OIDC discovery document exceeds maximum nesting depth'
    );
  }
  const issuer = typeof raw.issuer === 'string' ? raw.issuer : '';
  const authorizationEndpoint =
    typeof raw.authorization_endpoint === 'string' ? raw.authorization_endpoint : '';
  const tokenEndpoint = typeof raw.token_endpoint === 'string' ? raw.token_endpoint : '';
  if (!issuer || !authorizationEndpoint || !tokenEndpoint) {
    throw new ValdevraOAuthError(
      'INVALID_PROVIDER_URL',
      'OIDC discovery document missing required issuer/authorization_endpoint/token_endpoint'
    );
  }

  assertSafeEndpointUrl(authorizationEndpoint, allowInsecure);
  assertSafeEndpointUrl(tokenEndpoint, allowInsecure);
  const userInfoEndpoint =
    typeof raw.userinfo_endpoint === 'string'
      ? assertSafeEndpointUrl(raw.userinfo_endpoint, allowInsecure).toString()
      : undefined;
  const jwksUri =
    typeof raw.jwks_uri === 'string'
      ? assertSafeEndpointUrl(raw.jwks_uri, allowInsecure).toString()
      : undefined;
  const revocationEndpoint =
    typeof raw.revocation_endpoint === 'string'
      ? assertSafeEndpointUrl(raw.revocation_endpoint, allowInsecure).toString()
      : undefined;

  return {
    issuer,
    authorizationEndpoint,
    tokenEndpoint,
    userInfoEndpoint,
    jwksUri,
    revocationEndpoint,
    scopesSupported: Array.isArray(raw.scopes_supported)
      ? raw.scopes_supported.filter((s): s is string => typeof s === 'string')
      : undefined,
    raw,
  };
}

export interface ExternalIdentityProfile {
  provider: string;
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
  rawProfile: Record<string, unknown>;
}

export interface OAuthTokenSet {
  accessToken: string;
  tokenType: string;
  expiresIn?: number;
  refreshToken?: string;
  scope?: string;
  idToken?: string;
  raw: Record<string, unknown>;
}

export interface OidcIdTokenClaims extends Record<string, unknown> {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat?: number;
  nbf?: number;
  nonce?: string;
  azp?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export interface StoredOAuthPendingState {
  stateHash: string;
  codeVerifier?: string;
  nonce?: string;
  redirectUri: string;
  createdAtMs: number;
  expiresAtMs: number;
  metadata?: Record<string, unknown>;
}

export interface OAuthStateStore {
  get(stateHash: string): Promise<StoredOAuthPendingState | null>;
  set(stateHash: string, entry: StoredOAuthPendingState): Promise<void>;
  delete(stateHash: string): Promise<boolean>;
  pruneExpired?(nowMs?: number): Promise<number>;
}

function createMemoryOAuthStateStore(maxEntries = 10_000): OAuthStateStore {
  const safeMaxEntries = normalizeAuthInt(maxEntries, 10_000, 16);
  const entries = new Map<string, StoredOAuthPendingState>();

  async function pruneExpired(nowMs = Date.now()): Promise<number> {
    const safeNow = normalizeFiniteNowMs(nowMs);
    let removed = 0;
    for (const [hash, rec] of entries.entries()) {
      if (safeNow >= rec.expiresAtMs) {
        entries.delete(hash);
        removed += 1;
      }
    }
    return removed;
  }

  return {
    async get(stateHash) {
      return entries.get(stateHash) ?? null;
    },
    async set(stateHash, entry) {
      if (!entries.has(stateHash) && entries.size >= safeMaxEntries) {
        await pruneExpired();
        while (entries.size >= safeMaxEntries) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
        }
      }
      entries.set(stateHash, entry);
    },
    async delete(stateHash) {
      return entries.delete(stateHash);
    },
    pruneExpired,
  };
}

export interface OAuthProviderConfig {
  provider: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userInfoEndpoint?: string;
  revocationEndpoint?: string;
  issuer?: string;
  allowedIssuers?: string[];
  jwksUri?: string;
  jwks?: JsonWebKeySetLike;
  scopes?: string[];
  usePkce?: boolean;
  oidc?: boolean;
  tokenAuthMethod?: 'client_secret_post' | 'client_secret_basic';
  extraAuthParams?: Record<string, string>;
  mapProfile?: (
    rawUserInfo: Record<string, unknown>,
    idClaims?: OidcIdTokenClaims
  ) => ExternalIdentityProfile;
}

export interface OAuthClientOptions {
  fetchFn?: OAuthFetchFn;
  stateStore?: OAuthStateStore;
  stateTtlSec?: number;
  clockToleranceSec?: number;
  allowInsecureLocalhost?: boolean;
  requireIdTokenSignature?: boolean;
  verifyIdTokenSignature?: (
    idToken: string,
    config: OAuthProviderConfig
  ) => Promise<boolean>;
  now?: () => number;
  onAuthEvent?: AuthEventListener;
}

export interface OAuthAuthorizeResult {
  url: string;
  state: string;
  codeVerifier?: string;
  nonce?: string;
  expiresAt: string;
}

export interface OAuthCallbackInput {
  url?: string;
  code?: string;
  state?: string;
  error?: string;
  errorDescription?: string;
}

export interface OAuthCallbackOverrideContext {
  expectedState: string;
  codeVerifier?: string;
  expectedNonce?: string;
  redirectUri?: string;
}

export interface OAuthCallbackResult {
  provider: string;
  tokens: OAuthTokenSet;
  idClaims?: OidcIdTokenClaims;
  profile: ExternalIdentityProfile;
  metadata?: Record<string, unknown>;
}

function defaultMapProfile(
  provider: string,
  rawUserInfo: Record<string, unknown>,
  idClaims?: OidcIdTokenClaims
): ExternalIdentityProfile {
  const merged = { ...(idClaims ?? {}), ...rawUserInfo };
  const idCandidate =
    merged.sub ?? merged.id ?? merged.user_id ?? merged.uid ?? '';
  const email = typeof merged.email === 'string' ? merged.email : null;
  const emailVerified = Boolean(merged.email_verified ?? merged.verified_email ?? false);
  const name =
    typeof merged.name === 'string'
      ? merged.name
      : typeof merged.login === 'string'
        ? merged.login
        : typeof merged.preferred_username === 'string'
          ? merged.preferred_username
          : null;
  const avatarUrl =
    typeof merged.picture === 'string'
      ? merged.picture
      : typeof merged.avatar_url === 'string'
        ? merged.avatar_url
        : null;

  return {
    provider,
    providerAccountId: toSafeString(idCandidate),
    email,
    emailVerified,
    name,
    avatarUrl,
    rawProfile: merged,
  };
}

export function createGenericOAuthConfig(config: OAuthProviderConfig): OAuthProviderConfig {
  return {
    usePkce: true,
    tokenAuthMethod: 'client_secret_post',
    ...config,
    scopes: config.scopes ? [...config.scopes] : [],
  };
}

export function createGoogleOidcConfig(options: {
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  scopes?: string[];
  jwks?: JsonWebKeySetLike;
  accessType?: 'online' | 'offline';
  prompt?: string;
}): OAuthProviderConfig {
  return {
    provider: 'google',
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    redirectUri: options.redirectUri,
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    userInfoEndpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
    revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
    jwksUri: 'https://www.googleapis.com/oauth2/v3/certs',
    jwks: options.jwks,
    issuer: 'https://accounts.google.com',
    allowedIssuers: ['https://accounts.google.com', 'accounts.google.com'],
    scopes: options.scopes ?? ['openid', 'email', 'profile'],
    usePkce: true,
    oidc: true,
    tokenAuthMethod: 'client_secret_post',
    extraAuthParams: {
      ...(options.accessType ? { access_type: options.accessType } : {}),
      ...(options.prompt ? { prompt: options.prompt } : {}),
    },
  };
}

export function createGitHubOAuthConfig(options: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes?: string[];
}): OAuthProviderConfig {
  return {
    provider: 'github',
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    redirectUri: options.redirectUri,
    authorizationEndpoint: 'https://github.com/login/oauth/authorize',
    tokenEndpoint: 'https://github.com/login/oauth/access_token',
    userInfoEndpoint: 'https://api.github.com/user',
    scopes: options.scopes ?? ['read:user', 'user:email'],
    usePkce: true,
    oidc: false,
    tokenAuthMethod: 'client_secret_post',
  };
}

export function createOAuth2Client(
  config: OAuthProviderConfig,
  options: OAuthClientOptions = {}
) {
  const allowInsecureLocalhost = options.allowInsecureLocalhost ?? false;
  assertSafeEndpointUrl(config.authorizationEndpoint, allowInsecureLocalhost);
  assertSafeEndpointUrl(config.tokenEndpoint, allowInsecureLocalhost);
  if (config.userInfoEndpoint) assertSafeEndpointUrl(config.userInfoEndpoint, allowInsecureLocalhost);
  if (config.jwksUri) assertSafeEndpointUrl(config.jwksUri, allowInsecureLocalhost);
  if (config.revocationEndpoint) {
    assertSafeEndpointUrl(config.revocationEndpoint, allowInsecureLocalhost);
  }

  const fetchFn: OAuthFetchFn = options.fetchFn ?? globalThis.fetch;
  const stateStore = options.stateStore ?? createMemoryOAuthStateStore();
  const stateTtlSec = normalizeAuthInt(options.stateTtlSec, 600, 30, MAX_SAFE_TTL_SEC);
  const clockToleranceSec = normalizeAuthInt(options.clockToleranceSec, 30, 0);
  const nowFn = () => normalizeFiniteNowMs(options.now ? options.now() : Date.now());
  const usePkce = config.usePkce ?? true;
  const isOidc = config.oidc ?? (config.scopes ?? []).includes('openid');
  const requireIdTokenSignature =
    options.requireIdTokenSignature ??
    Boolean(options.verifyIdTokenSignature || config.jwks || config.jwksUri);

  async function createAuthorizationUrl(authorizeOptions: {
    scopes?: string[];
    redirectUri?: string;
    state?: string;
    nonce?: string;
    loginHint?: string;
    metadata?: Record<string, unknown>;
    extraParams?: Record<string, string>;
  } = {}): Promise<OAuthAuthorizeResult> {
    const nowMs = normalizeFiniteNowMs(undefined, nowFn);
    const safeAuthOpts = isPlainObject(authorizeOptions) ? authorizeOptions : {};
    const state =
      typeof safeAuthOpts.state === 'string' && safeAuthOpts.state.trim()
        ? safeAuthOpts.state.trim()
        : generateRandomSecret(24);
    const rawRedirectUri = safeAuthOpts.redirectUri ?? config.redirectUri;
    const redirectUri = typeof rawRedirectUri === 'string' ? rawRedirectUri.trim() : '';
    if (!redirectUri || typeof rawRedirectUri !== 'string' || CONTROL_CHAR_RE.test(rawRedirectUri)) {
      throw new ValdevraOAuthError('INVALID_REDIRECT_URI', 'OAuth redirectUri is missing or contains control characters');
    }
    if (redirectUri.startsWith('/')) {
      if (redirectUri.startsWith('//') || redirectUri.startsWith('/\\') || redirectUri.includes('\\')) {
        throw new ValdevraOAuthError('INVALID_REDIRECT_URI', `Invalid relative OAuth redirectUri: "${redirectUri}"`);
      }
    } else {
      let parsedRedirect: URL;
      try {
        parsedRedirect = new URL(redirectUri);
      } catch {
        throw new ValdevraOAuthError('INVALID_REDIRECT_URI', `Invalid OAuth redirectUri: "${redirectUri}"`);
      }
      if (parsedRedirect.protocol !== 'https:' && parsedRedirect.protocol !== 'http:') {
        throw new ValdevraOAuthError('INVALID_REDIRECT_URI', `Disallowed OAuth redirectUri protocol: "${parsedRedirect.protocol}"`);
      }
      if (!HTTP_HIER_RE.test(redirectUri) || parsedRedirect.username || parsedRedirect.password) {
        throw new ValdevraOAuthError('INVALID_REDIRECT_URI', `Invalid OAuth redirectUri: "${redirectUri}"`);
      }
    }
    const rawScopes = Array.isArray(safeAuthOpts.scopes)
      ? safeAuthOpts.scopes
      : Array.isArray(config.scopes)
        ? config.scopes
        : [];
    const scopes = rawScopes.filter((s): s is string => typeof s === 'string' && Boolean(s.trim()));
    const codeVerifier = usePkce ? generateRandomSecret(32) : undefined;
    const nonce = isOidc
      ? (typeof safeAuthOpts.nonce === 'string' ? safeAuthOpts.nonce.trim() : '') ||
        generateRandomSecret(16)
      : undefined;

    const url = new URL(assertSafeEndpointUrl(config.authorizationEndpoint, allowInsecureLocalhost).toString());
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    if (scopes.length > 0) {
      url.searchParams.set('scope', scopes.join(' '));
    }
    if (codeVerifier) {
      const challengeBuf = await globalThis.crypto.subtle.digest(
        'SHA-256',
        utf8.encode(codeVerifier)
      );
      url.searchParams.set('code_challenge', toBase64Url(new Uint8Array(challengeBuf)));
      url.searchParams.set('code_challenge_method', 'S256');
    }
    if (nonce) {
      url.searchParams.set('nonce', nonce);
    }
    if (typeof safeAuthOpts.loginHint === 'string' && safeAuthOpts.loginHint) {
      url.searchParams.set('login_hint', safeAuthOpts.loginHint);
    }
    if (isPlainObject(config.extraAuthParams)) {
      for (const [k, val] of Object.entries(config.extraAuthParams)) {
        if (typeof val === 'string') url.searchParams.set(k, val);
      }
    }
    if (isPlainObject(safeAuthOpts.extraParams)) {
      for (const [k, val] of Object.entries(safeAuthOpts.extraParams)) {
        if (typeof val === 'string') url.searchParams.set(k, val);
      }
    }

    const safeMetadata =
      safeAuthOpts.metadata !== undefined ? sanitizeAuthValue(safeAuthOpts.metadata) : undefined;
    const expiresAtMs = Math.min(MAX_AUTH_DATE_MS, nowMs + stateTtlSec * 1000);
    const stateHash = await sha256Hex(state);
    await stateStore.set(stateHash, {
      stateHash,
      codeVerifier,
      nonce,
      redirectUri,
      createdAtMs: nowMs,
      expiresAtMs,
      metadata: safeMetadata,
    });

    emitAuthEventSafe(options.onAuthEvent, {
      type: 'oauth:authorize',
      timestamp: new Date(nowMs).toISOString(),
      provider: config.provider,
    });

    return {
      url: url.toString(),
      state,
      codeVerifier,
      nonce,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  function parseTokenPayload(rawInput: Record<string, unknown>): OAuthTokenSet {
    const raw = sanitizeAuthValue(rawInput);
    const accessToken = typeof raw.access_token === 'string' ? raw.access_token : '';
    if (!accessToken) {
      throw new ValdevraOAuthError(
        'TOKEN_EXCHANGE_FAILED',
        'OAuth token response missing access_token'
      );
    }
    return {
      accessToken,
      tokenType: typeof raw.token_type === 'string' ? raw.token_type : 'Bearer',
      expiresIn:
        typeof raw.expires_in === 'number' && Number.isFinite(raw.expires_in)
          ? raw.expires_in
          : undefined,
      refreshToken: typeof raw.refresh_token === 'string' ? raw.refresh_token : undefined,
      scope: typeof raw.scope === 'string' ? raw.scope : undefined,
      idToken: typeof raw.id_token === 'string' ? raw.id_token : undefined,
      raw,
    };
  }

  async function postTokenEndpoint(params: URLSearchParams, errorCode: OAuthErrorCode): Promise<OAuthTokenSet> {
    const endpoint = assertSafeEndpointUrl(config.tokenEndpoint, allowInsecureLocalhost).toString();
    const headers: Record<string, string> = {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    };

    if (config.clientSecret) {
      if ((config.tokenAuthMethod ?? 'client_secret_post') === 'client_secret_basic') {
        const creds = btoa(`${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`);
        headers['authorization'] = `Basic ${creds}`;
      } else {
        params.set('client_id', config.clientId);
        params.set('client_secret', config.clientSecret);
      }
    } else {
      params.set('client_id', config.clientId);
    }

    const res = await fetchOAuthWithRedirects(
      fetchFn,
      endpoint,
      {
        method: 'POST',
        headers,
        body: params.toString(),
      },
      { allowInsecureLocalhost, sameOriginOnly: true }
    );
    const text = await readOAuthTextWithLimit(
      res,
      MAX_OAUTH_RESPONSE_BYTES,
      errorCode,
      'OAuth token response'
    );
    let parsed: Record<string, unknown>;
    try {
      const raw = JSON.parse(text) as unknown;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new ValdevraOAuthError(errorCode, 'Token endpoint returned non-object JSON payload', res.status);
      }
      parsed = sanitizeAuthValue(raw as Record<string, unknown>);
    } catch (err) {
      if (err instanceof ValdevraOAuthError) throw err;
      const qs = new URLSearchParams(text);
      parsed = sanitizeAuthValue(Object.fromEntries(qs.entries()));
    }

    if (!res.ok || typeof parsed.error === 'string') {
      const desc =
        typeof parsed.error_description === 'string'
          ? parsed.error_description
          : typeof parsed.error === 'string'
            ? parsed.error
            : `Token endpoint failed (${res.status})`;
      throw new ValdevraOAuthError(errorCode, desc, res.status);
    }

    return parseTokenPayload(parsed);
  }

  async function verifyAndDecodeIdToken(
    idToken: string,
    expectedNonce?: string,
    nowMs = nowFn()
  ): Promise<OidcIdTokenClaims> {
    if (typeof idToken !== 'string') {
      throw new ValdevraOAuthError('INVALID_ID_TOKEN', 'Malformed OIDC id_token');
    }
    const parts = idToken.trim().split('.');
    if (parts.length !== 3) {
      throw new ValdevraOAuthError('INVALID_ID_TOKEN', 'Malformed OIDC id_token');
    }
    const payloadBytes = fromBase64Url(parts[1]);
    if (!payloadBytes) {
      throw new ValdevraOAuthError('INVALID_ID_TOKEN', 'Invalid Base64URL encoding in id_token');
    }
    const parsedClaims = parseJwtJsonObject<OidcIdTokenClaims>(payloadBytes);
    if (!parsedClaims.ok) {
      throw new ValdevraOAuthError('INVALID_ID_TOKEN', jwtParseErrorReason(parsedClaims.kind, 'OIDC id_token'));
    }
    const claims = parsedClaims.value;

    if (options.verifyIdTokenSignature) {
      const sigOk = await options.verifyIdTokenSignature(idToken, config);
      if (!sigOk) {
        throw new ValdevraOAuthError('ID_TOKEN_SIGNATURE_INVALID', 'OIDC id_token signature rejected');
      }
    } else if (requireIdTokenSignature) {
      const jwksCheck = await verifyJwtWithJwks<OidcIdTokenClaims>(idToken, {
        jwks: config.jwks,
        jwksUri: config.jwksUri,
        fetchFn,
        allowInsecureLocalhost,
      });
      if (!jwksCheck.valid) {
        throw new ValdevraOAuthError(
          'ID_TOKEN_SIGNATURE_INVALID',
          jwksCheck.reason ?? 'OIDC id_token JWKS verification failed'
        );
      }
    }

    const safeNowMs = normalizeFiniteNowMs(nowMs, nowFn);
    const nowSec = Math.floor(safeNowMs / 1000);
    if (
      typeof claims.exp !== 'number' ||
      !Number.isFinite(claims.exp) ||
      nowSec - clockToleranceSec >= claims.exp
    ) {
      throw new ValdevraOAuthError('ID_TOKEN_EXPIRED', 'OIDC id_token expired');
    }
    if (
      typeof claims.nbf === 'number' &&
      (!Number.isFinite(claims.nbf) || nowSec + clockToleranceSec < claims.nbf)
    ) {
      throw new ValdevraOAuthError('INVALID_ID_TOKEN', 'OIDC id_token not yet active');
    }
    if (typeof claims.sub !== 'string' || !claims.sub.trim()) {
      throw new ValdevraOAuthError('INVALID_ID_TOKEN', 'OIDC id_token missing sub claim');
    }

    const allowedIssuers = config.allowedIssuers ?? (config.issuer ? [config.issuer] : undefined);
    if (allowedIssuers && allowedIssuers.length > 0 && !allowedIssuers.includes(claims.iss)) {
      throw new ValdevraOAuthError(
        'ISSUER_MISMATCH',
        `OIDC issuer "${toSafeString(claims.iss)}" not in allowed issuers`
      );
    }

    const audMatches = Array.isArray(claims.aud)
      ? claims.aud.includes(config.clientId) &&
        (claims.aud.length <= 1 || claims.azp === config.clientId)
      : claims.aud === config.clientId;
    if (!audMatches || (claims.azp !== undefined && claims.azp !== config.clientId)) {
      throw new ValdevraOAuthError(
        'AUDIENCE_MISMATCH',
        `OIDC audience/azp mismatch for client "${config.clientId}"`
      );
    }

    if (expectedNonce !== undefined) {
      const claimNonce = typeof claims.nonce === 'string' ? claims.nonce : '';
      if (!claimNonce || !timingSafeEqualBytes(utf8.encode(claimNonce), utf8.encode(expectedNonce))) {
        throw new ValdevraOAuthError('NONCE_MISMATCH', 'OIDC id_token nonce mismatch');
      }
    }

    return claims;
  }

  async function fetchUserProfile(
    accessToken: string,
    idClaims?: OidcIdTokenClaims
  ): Promise<ExternalIdentityProfile> {
    let rawProfile: Record<string, unknown> = {};
    if (config.userInfoEndpoint) {
      if (typeof accessToken !== 'string' || !accessToken || CONTROL_CHAR_RE.test(accessToken)) {
        throw new ValdevraOAuthError('USERINFO_FAILED', 'Invalid OAuth access token');
      }
      const url = assertSafeEndpointUrl(config.userInfoEndpoint, allowInsecureLocalhost).toString();
      const res = await fetchOAuthWithRedirects(
        fetchFn,
        url,
        {
          method: 'GET',
          headers: {
            authorization: `Bearer ${accessToken}`,
            accept: 'application/json',
          },
        },
        { allowInsecureLocalhost, sameOriginOnly: true }
      );
      if (!res.ok) {
        throw new ValdevraOAuthError(
          'USERINFO_FAILED',
          `OAuth userinfo request failed (${res.status})`,
          res.status
        );
      }
      const profileText = await readOAuthTextWithLimit(
        res,
        MAX_OAUTH_RESPONSE_BYTES,
        'USERINFO_FAILED',
        'OAuth userinfo response'
      );
      let fetched: unknown;
      try {
        fetched = JSON.parse(profileText) as unknown;
      } catch {
        throw new ValdevraOAuthError('USERINFO_FAILED', 'OAuth userinfo endpoint returned invalid JSON', res.status);
      }
      if (fetched && typeof fetched === 'object' && !Array.isArray(fetched)) {
        try {
          rawProfile = sanitizeAuthValue(fetched as Record<string, unknown>);
        } catch {
          throw new ValdevraOAuthError(
            'USERINFO_FAILED',
            'OAuth userinfo payload exceeds maximum nesting depth',
            res.status
          );
        }
      }
    }

    return config.mapProfile
      ? config.mapProfile(rawProfile, idClaims)
      : defaultMapProfile(config.provider, rawProfile, idClaims);
  }

  async function handleCallback(
    input: OAuthCallbackInput | string,
    overrideContext?: OAuthCallbackOverrideContext
  ): Promise<OAuthCallbackResult> {
    const nowMs = normalizeFiniteNowMs(undefined, nowFn);
    let code: string | undefined;
    let state: string | undefined;
    let error: string | undefined;
    let errorDescription: string | undefined;

    if (typeof input === 'string') {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(input, 'https://callback.local');
      } catch {
        throw new ValdevraOAuthError('INVALID_STATE', 'Malformed OAuth callback URL');
      }
      code = parsedUrl.searchParams.get('code') ?? undefined;
      state = parsedUrl.searchParams.get('state') ?? undefined;
      error = parsedUrl.searchParams.get('error') ?? undefined;
      errorDescription = parsedUrl.searchParams.get('error_description') ?? undefined;
    } else if (isPlainObject(input) && typeof input.url === 'string') {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(input.url, 'https://callback.local');
      } catch {
        throw new ValdevraOAuthError('INVALID_STATE', 'Malformed OAuth callback URL');
      }
      code = typeof input.code === 'string' ? input.code : parsedUrl.searchParams.get('code') ?? undefined;
      state = typeof input.state === 'string' ? input.state : parsedUrl.searchParams.get('state') ?? undefined;
      error = typeof input.error === 'string' ? input.error : parsedUrl.searchParams.get('error') ?? undefined;
      errorDescription =
        typeof input.errorDescription === 'string'
          ? input.errorDescription
          : parsedUrl.searchParams.get('error_description') ?? undefined;
    } else if (isPlainObject(input)) {
      code = typeof input.code === 'string' ? input.code : undefined;
      state = typeof input.state === 'string' ? input.state : undefined;
      error = typeof input.error === 'string' ? input.error : undefined;
      errorDescription = typeof input.errorDescription === 'string' ? input.errorDescription : undefined;
    } else {
      throw new ValdevraOAuthError('INVALID_STATE', 'Malformed OAuth callback input');
    }

    try {
      if (state) {
        // Best-effort single-use cleanup even when provider reports error
        if (error) {
          const errHash = await sha256Hex(state);
          await stateStore.delete(errHash);
        }
      }

      if (error) {
        throw new ValdevraOAuthError(
          'OAUTH_PROVIDER_ERROR',
          errorDescription ? `${error}: ${errorDescription}` : `OAuth provider error: ${error}`
        );
      }

      if (!state || !state.trim()) {
        throw new ValdevraOAuthError('INVALID_STATE', 'Missing OAuth state parameter');
      }

      let codeVerifier: string | undefined;
      let expectedNonce: string | undefined;
      let redirectUri = config.redirectUri;
      let metadata: Record<string, unknown> | undefined;

      if (overrideContext) {
        if (
          typeof overrideContext.expectedState !== 'string' ||
          !overrideContext.expectedState ||
          !timingSafeEqualBytes(
            utf8.encode(state),
            utf8.encode(overrideContext.expectedState)
          )
        ) {
          throw new ValdevraOAuthError('INVALID_STATE', 'OAuth state mismatch');
        }
        codeVerifier = overrideContext.codeVerifier;
        expectedNonce = overrideContext.expectedNonce;
        redirectUri = overrideContext.redirectUri ?? config.redirectUri;
      } else {
        const stateHash = await sha256Hex(state);
        const pending = await stateStore.get(stateHash);
        if (!pending) {
          throw new ValdevraOAuthError('INVALID_STATE', 'Unknown or already-consumed OAuth state');
        }
        // Single-use: consume immediately before outbound token exchange
        await stateStore.delete(stateHash);
        if (nowMs >= pending.expiresAtMs) {
          throw new ValdevraOAuthError('STATE_EXPIRED', 'OAuth authorization state expired');
        }
        codeVerifier = pending.codeVerifier;
        expectedNonce = pending.nonce;
        redirectUri = pending.redirectUri;
        metadata = pending.metadata;
      }

      if (!code || !code.trim()) {
        throw new ValdevraOAuthError('MISSING_CODE', 'Missing OAuth authorization code');
      }

      const tokenParams = new URLSearchParams({
        grant_type: 'authorization_code',
        code: code.trim(),
        redirect_uri: redirectUri,
      });
      if (codeVerifier) {
        tokenParams.set('code_verifier', codeVerifier);
      }

      const tokens = await postTokenEndpoint(tokenParams, 'TOKEN_EXCHANGE_FAILED');

      let idClaims: OidcIdTokenClaims | undefined;
      if (isOidc) {
        if (!tokens.idToken) {
          throw new ValdevraOAuthError(
            'INVALID_ID_TOKEN',
            'OIDC token response missing required id_token'
          );
        }
        idClaims = await verifyAndDecodeIdToken(tokens.idToken, expectedNonce, nowMs);
      } else if (tokens.idToken) {
        idClaims = await verifyAndDecodeIdToken(tokens.idToken, expectedNonce, nowMs);
      }

      const profile = await fetchUserProfile(tokens.accessToken, idClaims);

      emitAuthEventSafe(options.onAuthEvent, {
        type: 'oauth:callback_success',
        timestamp: new Date(nowMs).toISOString(),
        provider: config.provider,
        subjectId: profile.providerAccountId,
      });

      return {
        provider: config.provider,
        tokens,
        idClaims,
        profile,
        metadata,
      };
    } catch (err) {
      emitAuthEventSafe(options.onAuthEvent, {
        type: 'oauth:callback_failed',
        timestamp: new Date(nowMs).toISOString(),
        provider: config.provider,
        reason: formatErrorMessage(err),
      });
      throw err;
    }
  }

  async function refreshAccessToken(
    refreshToken: string,
    extraParams: Record<string, string> = {}
  ): Promise<OAuthTokenSet> {
    if (typeof refreshToken !== 'string' || CONTROL_CHAR_RE.test(refreshToken)) {
      throw new ValdevraOAuthError('TOKEN_REFRESH_FAILED', 'Refresh token must not be empty');
    }
    const clean = refreshToken.trim();
    if (!clean) {
      throw new ValdevraOAuthError('TOKEN_REFRESH_FAILED', 'Refresh token must not be empty');
    }
    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: clean,
    });
    if (isPlainObject(extraParams)) {
      for (const [k, val] of Object.entries(extraParams)) {
        if (typeof val === 'string') params.set(k, val);
      }
    }
    const tokens = await postTokenEndpoint(params, 'TOKEN_REFRESH_FAILED');
    emitAuthEventSafe(options.onAuthEvent, {
      type: 'oauth:token_refreshed',
      timestamp: new Date(normalizeFiniteNowMs(undefined, nowFn)).toISOString(),
      provider: config.provider,
    });
    return tokens;
  }

  async function revokeToken(
    token: string,
    tokenTypeHint?: 'access_token' | 'refresh_token'
  ): Promise<boolean> {
    if (!config.revocationEndpoint) return false;
    if (typeof token !== 'string' || !token.trim() || CONTROL_CHAR_RE.test(token)) return false;
    const url = assertSafeEndpointUrl(config.revocationEndpoint, allowInsecureLocalhost).toString();
    const params = new URLSearchParams({ token });
    if (tokenTypeHint) params.set('token_type_hint', tokenTypeHint);
    if (config.clientId) params.set('client_id', config.clientId);
    if (config.clientSecret) params.set('client_secret', config.clientSecret);
    const res = await fetchOAuthWithRedirects(
      fetchFn,
      url,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      },
      { allowInsecureLocalhost, sameOriginOnly: true }
    );
    return res.ok;
  }

  return {
    provider: config.provider,
    createAuthorizationUrl,
    handleCallback,
    verifyAndDecodeIdToken,
    fetchUserProfile,
    refreshAccessToken,
    revokeToken,
  };
}

export function createOidcClient(
  config: Omit<OAuthProviderConfig, 'oidc'>,
  options: OAuthClientOptions = {}
) {
  return createOAuth2Client(
    {
      ...config,
      oidc: true,
      scopes: config.scopes?.includes('openid') ? config.scopes : ['openid', ...(config.scopes ?? [])],
    },
    options
  );
}


