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
