import type { NamedMiddleware } from './middleware.ts';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function generateRandomSecret(byteCount = 32): string {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(input)
  );
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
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
  const secret = options.secret?.trim() || generateRandomSecret(32);
  const verifySecrets = [
    secret,
    ...(options.rotatedSecrets ?? []).map((s) => s.trim()).filter(Boolean),
  ];
  const defaultTtlSec = options.defaultTtlSec ?? 3600;
  const clockToleranceSec = Math.max(0, options.clockToleranceSec ?? 0);
  const autoJti = options.autoJti ?? true;
  const revokedJtis = new Map<string, number>();

  function pruneRevoked(nowMs = Date.now()): void {
    for (const [jti, expMs] of revokedJtis.entries()) {
      if (expMs <= nowMs) revokedJtis.delete(jti);
    }
  }

  function isRevoked(jti: string, nowMs = Date.now()): boolean {
    pruneRevoked(nowMs);
    const expMs = revokedJtis.get(jti);
    return expMs !== undefined && expMs > nowMs;
  }

  function revokeToken(tokenOrJti: string, ttlSec = defaultTtlSec, nowMs = Date.now()): string | null {
    pruneRevoked(nowMs);
    const trimmed = tokenOrJti.trim();
    if (!trimmed) return null;
    if (trimmed.split('.').length === 3) {
      const payloadBytes = fromBase64Url(trimmed.split('.')[1]);
      if (!payloadBytes) return null;
      try {
        const claims = JSON.parse(new TextDecoder().decode(payloadBytes)) as Partial<JwtClaims>;
        if (!claims.jti) return null;
        const expMs = typeof claims.exp === 'number' ? claims.exp * 1000 : nowMs + ttlSec * 1000;
        revokedJtis.set(claims.jti, Math.max(expMs, nowMs + 1000));
        return claims.jti;
      } catch {
        return null;
      }
    }
    revokedJtis.set(trimmed, nowMs + Math.max(1, ttlSec) * 1000);
    return trimmed;
  }

  async function importKey(rawSecret = secret): Promise<CryptoKey> {
    return globalThis.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(rawSecret),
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
    const iat = Math.floor(nowMs / 1000);
    const headerJson = JSON.stringify({ alg: 'HS256', typ: 'JWT' });
    const generatedJti = claims.jti ?? (autoJti ? `jti_${generateRandomSecret(12)}` : undefined);
    const payload: Record<string, unknown> = {
      ...claims,
      ...(generatedJti ? { jti: generatedJti } : {}),
      iat,
      exp: iat + ttlSec,
      ...(options.issuer ? { iss: options.issuer } : {}),
      ...(options.audience ? { aud: options.audience } : {}),
    };
    const encodedHeader = toBase64Url(new TextEncoder().encode(headerJson));
    const encodedPayload = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const key = await importKey();
    const sigBuf = await globalThis.crypto.subtle.sign(
      'HMAC',
      key,
      new TextEncoder().encode(signingInput)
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

    let header: { alg: string; typ: string };
    let claims: TClaims;
    try {
      header = JSON.parse(new TextDecoder().decode(headerBytes)) as { alg: string; typ: string };
      claims = JSON.parse(new TextDecoder().decode(payloadBytes)) as TClaims;
    } catch {
      return { valid: false, reason: 'Corrupt JWT JSON payload' };
    }

    if (header.alg !== 'HS256') {
      return { valid: false, reason: `Unsupported JWT algorithm "${String(header.alg)}"` };
    }

    const signingBytes = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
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

    const nowSec = Math.floor(nowMs / 1000);
    if (typeof claims.nbf === 'number' && nowSec + clockToleranceSec < claims.nbf) {
      return { valid: false, reason: 'JWT token not yet active' };
    }
    if (typeof claims.exp === 'number' && nowSec - clockToleranceSec >= claims.exp) {
      return { valid: false, reason: 'JWT token expired' };
    }
    if (options.issuer && claims.iss !== options.issuer) {
      return { valid: false, reason: 'JWT issuer mismatch' };
    }
    if (options.audience && claims.aud !== options.audience) {
      return { valid: false, reason: 'JWT audience mismatch' };
    }
    if (typeof claims.jti === 'string' && isRevoked(claims.jti, nowMs)) {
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
    const verified = await verify<TClaims>(token, nowMs);
    if (!verified.valid) {
      return { ok: false, reason: verified.reason };
    }
    const revokedJti = verified.claims.jti ? revokeToken(token, ttlSec, nowMs) : null;
    const { iat: _iat, exp: _exp, nbf: _nbf, jti: _oldJti, ...restClaims } = verified.claims;
    const freshToken = await sign(
      { ...restClaims, jti: `jti_${generateRandomSecret(12)}` } as unknown as TClaims,
      ttlSec,
      nowMs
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

  async function issue(input: {
    ownerId: string;
    name: string;
    scopes: string[];
    roles?: string[];
    expiresInSec?: number;
  }): Promise<{ rawKey: string; record: ApiKeyPublicRecord }> {
    const id = `key_${++seq}_${Date.now().toString(36)}`;
    const shortId = generateRandomSecret(6).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || `k${seq}`;
    const prefix = `${keyPrefix}_${shortId}`;
    const secretPart = generateRandomSecret(24);
    const rawKey = `${prefix}.${secretPart}`;
    const keyHash = await sha256Hex(rawKey);
    const now = Date.now();
    const expiresAt =
      input.expiresInSec !== undefined
        ? new Date(now + input.expiresInSec * 1000).toISOString()
        : null;

    const stored: StoredApiKeyRecord = {
      id,
      ownerId: input.ownerId,
      name: input.name,
      prefix,
      scopes: [...input.scopes],
      roles: [...(input.roles ?? ['service'])],
      createdAt: new Date(now).toISOString(),
      expiresAt,
      revokedAt: null,
      keyHash,
    };
    recordsById.set(id, stored);
    idByPrefix.set(prefix, id);

    const { keyHash: _redacted, ...publicRecord } = stored;
    return { rawKey, record: publicRecord };
  }

  async function verify(
    rawKey: string,
    nowMs = Date.now()
  ): Promise<{ valid: true; record: ApiKeyPublicRecord } | { valid: false; reason: string }> {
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
    if (stored.expiresAt && nowMs >= Date.parse(stored.expiresAt)) {
      return { valid: false, reason: 'API key expired' };
    }

    const candidateHash = await sha256Hex(rawKey);
    const a = new TextEncoder().encode(candidateHash);
    const b = new TextEncoder().encode(stored.keyHash);
    if (!timingSafeEqualBytes(a, b)) {
      return { valid: false, reason: 'API key digest mismatch' };
    }

    const { keyHash: _redacted, ...publicRecord } = stored;
    return { valid: true, record: publicRecord };
  }

  function revoke(id: string): boolean {
    const existing = recordsById.get(id);
    if (!existing || existing.revokedAt) return false;
    existing.revokedAt = new Date().toISOString();
    return true;
  }

  function listKeys(): ApiKeyPublicRecord[] {
    return Array.from(recordsById.values()).map(({ keyHash: _redacted, ...pub }) => pub);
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

    const matching = rules.filter((rule) => {
      const roleMatch = rule.role === '*' || subject.roles.includes(rule.role);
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
      reason: `No policy grants "${action}" on "${resourceName}" for roles [${subject.roles.join(', ')}]`,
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
      const apiKeyHeader = headers['x-api-key'];
      const authHeader = headers['authorization'] ?? '';

      if (apiKeyHeader && options.apiKeys) {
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

      if (authHeader.startsWith('Bearer ') && options.jwt) {
        const token = authHeader.slice(7).trim();
        const res = await options.jwt.verify(token);
        if (!res.valid) {
          ctx.res.status = 401;
          ctx.res.body = { error: res.reason };
          return;
        }
        ctx.state.user = {
          id: res.claims.sub,
          roles: res.claims.roles ?? [],
          scopes: res.claims.scopes ?? [],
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
      const held = new Set(subject.scopes ?? []);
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
  const defaultIterations = Math.max(10_000, Math.floor(options.iterations ?? 100_000));
  const saltBytes = Math.max(16, Math.floor(options.saltBytes ?? 16));
  const derivedKeyBytes = Math.max(32, Math.floor(options.derivedKeyBytes ?? 32));

  async function derive(password: string, salt: Uint8Array, iterations: number, dkLen: number): Promise<Uint8Array> {
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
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
    if (!password || password.length === 0) {
      throw new Error('Password must not be empty');
    }
    const salt = new Uint8Array(saltBytes);
    globalThis.crypto.getRandomValues(salt);
    const digest = await derive(password, salt, defaultIterations, derivedKeyBytes);
    return `$valdevra-pbkdf2$sha256$${defaultIterations}$${toBase64Url(salt)}$${toBase64Url(digest)}`;
  }

  async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
    if (!password || !encodedHash) return false;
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
  options: { maxAttempts?: number; windowMs?: number; lockoutMs?: number } = {}
) {
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? 5));
  const windowMs = Math.max(1000, Math.floor(options.windowMs ?? 15 * 60_000));
  const lockoutMs = Math.max(1000, Math.floor(options.lockoutMs ?? 15 * 60_000));
  const records = new Map<
    string,
    { failures: number; windowStartedAt: number; lockedUntil: number | null }
  >();

  function getStatus(key: string, nowMs = Date.now()): LockoutStatus {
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
    if (rec.lockedUntil !== null && nowMs < rec.lockedUntil) {
      return {
        key,
        locked: true,
        failures: rec.failures,
        attemptsRemaining: 0,
        lockedUntil: rec.lockedUntil,
        retryAfterMs: rec.lockedUntil - nowMs,
      };
    }
    if (rec.lockedUntil !== null && nowMs >= rec.lockedUntil) {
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
    if (nowMs - rec.windowStartedAt >= windowMs) {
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

  function recordFailure(key: string, nowMs = Date.now()): LockoutStatus {
    const current = getStatus(key, nowMs);
    if (current.locked) return current;

    const existing = records.get(key);
    const failures = (existing?.failures ?? 0) + 1;
    const windowStartedAt = existing?.windowStartedAt ?? nowMs;
    const lockedUntil = failures >= maxAttempts ? nowMs + lockoutMs : null;

    records.set(key, { failures, windowStartedAt, lockedUntil });
    return getStatus(key, nowMs);
  }

  function recordSuccess(key: string): void {
    records.delete(key);
  }

  function isLocked(key: string, nowMs = Date.now()): boolean {
    return getStatus(key, nowMs).locked;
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
  const periodSec = Math.max(5, Math.floor(options.periodSec ?? 30));
  const algorithm: 'SHA-1' | 'SHA-256' = options.algorithm === 'SHA-256' ? 'SHA-256' : 'SHA-1';
  const defaultWindow = Math.max(0, Math.min(5, Math.floor(options.window ?? 1)));
  const secretBytes = Math.max(16, Math.min(64, Math.floor(options.secretBytes ?? 20)));
  const preventReplay = options.preventReplay ?? true;
  const lastAcceptedSteps = new Map<string, number>();

  function generateSecret(accountName: string, issuerOverride?: string): TotpSecretResult {
    const cleanAccount = accountName.trim() || 'user@valdevra.dev';
    const issuer = (issuerOverride ?? defaultIssuer).trim() || defaultIssuer;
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
    const counter = Math.floor(nowMs / 1000 / periodSec);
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
    const normalizedCode = code.replace(/\s+/g, '');
    if (!/^\d+$/.test(normalizedCode) || normalizedCode.length !== digits) {
      return {
        valid: false,
        delta: null,
        counter: null,
        reason: `Expected ${digits}-digit numeric TOTP code`,
      };
    }

    const nowMs = verifyOptions.nowMs ?? Date.now();
    const win = Math.max(0, Math.min(5, Math.floor(verifyOptions.window ?? defaultWindow)));
    const baseCounter = Math.floor(nowMs / 1000 / periodSec);
    const providedBytes = new TextEncoder().encode(normalizedCode);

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
      const expectedBytes = new TextEncoder().encode(expected);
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
      lastAcceptedSteps.set(replayKey, matchedCounter);
    }

    return {
      valid: true,
      delta: matchedDelta,
      counter: matchedCounter,
    };
  }

  async function generateRecoveryCodes(count = 10): Promise<RecoveryCodesResult> {
    const safeCount = Math.max(1, Math.min(20, Math.floor(count)));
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
    const normalized = candidateCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!normalized) {
      return { valid: false, matchedIndex: -1, remainingHashes: [...hashedCodes] };
    }

    let matchedIndex = -1;
    const encoder = new TextEncoder();

    for (let i = 0; i < hashedCodes.length; i++) {
      const entry = hashedCodes[i];
      const dotIdx = entry.indexOf('.');
      if (dotIdx <= 0) continue;
      const salt = entry.slice(0, dotIdx);
      const expectedHex = entry.slice(dotIdx + 1);
      const actualHex = await sha256Hex(`${salt}:${normalized}`);
      if (
        timingSafeEqualBytes(encoder.encode(actualHex), encoder.encode(expectedHex)) &&
        matchedIndex === -1
      ) {
        matchedIndex = i;
      }
    }

    if (matchedIndex === -1) {
      return { valid: false, matchedIndex: -1, remainingHashes: [...hashedCodes] };
    }

    const remainingHashes = hashedCodes.filter((_, idx) => idx !== matchedIndex);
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
  const defaultTtlSec = Math.max(30, Math.floor(options.defaultTtlSec ?? 900));
  const maxEntries = Math.max(16, Math.floor(options.maxEntries ?? 10_000));
  const singleActivePerSubject = options.singleActivePerSubject ?? true;
  const recordsByHash = new Map<string, StoredOneTimeToken<TMetadata>>();
  let seq = 0;

  function toPublic(rec: StoredOneTimeToken<TMetadata>): OneTimeTokenPublicRecord<TMetadata> {
    const { tokenHash: _hash, expiresAtMs: _expMs, ...pub } = rec;
    return pub;
  }

  function pruneExpired(nowMs = Date.now()): number {
    let removed = 0;
    for (const [hash, rec] of recordsByHash.entries()) {
      if (nowMs >= rec.expiresAtMs) {
        recordsByHash.delete(hash);
        removed += 1;
      }
    }
    return removed;
  }

  function revokeForSubject(subjectId: string, purpose?: string, nowMs = Date.now()): number {
    const nowIso = new Date(nowMs).toISOString();
    let count = 0;
    for (const rec of recordsByHash.values()) {
      if (
        rec.subjectId === subjectId &&
        (purpose === undefined || rec.purpose === purpose) &&
        !rec.consumedAt &&
        !rec.revokedAt &&
        nowMs < rec.expiresAtMs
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
    const subjectId = input.subjectId.trim();
    const purpose = input.purpose.trim();
    if (!subjectId || !purpose) {
      throw new Error('One-time token requires non-empty subjectId and purpose');
    }

    const nowMs = input.nowMs ?? Date.now();
    pruneExpired(nowMs);

    if (singleActivePerSubject) {
      revokeForSubject(subjectId, purpose, nowMs);
    }

    if (recordsByHash.size >= maxEntries) {
      const oldestHash = recordsByHash.keys().next().value;
      if (oldestHash !== undefined) recordsByHash.delete(oldestHash);
    }

    const ttlSec = Math.max(1, Math.floor(input.ttlSec ?? defaultTtlSec));
    const token = `vwt_${generateRandomSecret(32)}`;
    const tokenHash = await sha256Hex(token);
    const tokenId = `tok_${++seq}_${nowMs.toString(36)}`;
    const expiresAtMs = nowMs + ttlSec * 1000;

    const stored: StoredOneTimeToken<TMetadata> = {
      tokenId,
      subjectId,
      purpose,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
      consumedAt: null,
      revokedAt: null,
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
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
        new TextEncoder().encode(candidateHash),
        new TextEncoder().encode(stored.tokenHash)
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
    if (nowMs >= stored.expiresAtMs) {
      return { ok: false, code: 'TOKEN_EXPIRED', reason: 'Verification token expired' };
    }
    if (expectedPurpose !== undefined && stored.purpose !== expectedPurpose.trim()) {
      return {
        ok: false,
        code: 'TOKEN_PURPOSE_MISMATCH',
        reason: `Token purpose "${stored.purpose}" does not match expected "${expectedPurpose}"`,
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
    const check = await checkRecord(rawToken, expectedPurpose, nowMs);
    if (!check.ok) {
      return { valid: false, code: check.code, reason: check.reason };
    }
    check.stored.consumedAt = new Date(nowMs).toISOString();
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

