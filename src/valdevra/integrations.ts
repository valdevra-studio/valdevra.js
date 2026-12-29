import {
  adaptSchema,
  type StandardSchemaV1,
  type ZodLikeSchema,
} from './adapters.ts';
import {
  createSecretManager,
  ValdevraSecretError,
  type AuditLog,
  type SecretProvider,
} from './governance.ts';
import { CONTROL_CHAR_RE, HTTP_HEADER_TOKEN_RE, UNSAFE_KEYS } from './htmlInternals.ts';
import { formatErrorMessage, isContentLengthExceeded, isPlainObject, own, sanitizeFiniteInt, sanitizeShallowRecord, setOwn, stringifyJsonStrict, toSafeIso, toSafeString, utf8, utf8Dec } from './runtimeInternals.ts';
import {
  createSafeFetch,
  safeJsonParse,
  ValdevraSecurityError,
  validateOutboundUrl,
} from './security.ts';
import type { Schema } from './validator.ts';

function normalizeAuthHeaderName(raw: string | undefined, fallback: string): string {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || CONTROL_CHAR_RE.test(raw)) {
    throw new ValdevraSecretError(
      'INVALID_HEADER',
      'Authentication header name contains illegal control characters'
    );
  }
  const clean = raw.trim().toLowerCase();
  if (!clean || clean === 'host' || UNSAFE_KEYS.has(clean) || !HTTP_HEADER_TOKEN_RE.test(clean)) {
    throw new ValdevraSecretError(
      'INVALID_HEADER',
      `Invalid authentication header name "${clean}"`
    );
  }
  return clean;
}

function normalizeIdentifier(raw: string, code: string, label: string): string {
  if (typeof raw !== 'string' || CONTROL_CHAR_RE.test(raw)) {
    throw new ValdevraSecretError(code, `${label} contains illegal control characters`);
  }
  const clean = raw.trim();
  if (!clean) {
    throw new ValdevraSecretError(code, `${label} must be non-empty`);
  }
  return clean;
}

const DEFAULT_MAX_INTEGRATION_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_INTEGRATION_RESPONSE_BYTES = 16 * 1024 * 1024;

async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string> {
  if (isContentLengthExceeded(response.headers.get('content-length'), maxBytes)) {
    await response.body?.cancel().catch(() => {});
    throw new ValdevraSecretError(
      'RESPONSE_TOO_LARGE',
      `External API response exceeded maxResponseBytes (${maxBytes})`
    );
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (utf8.encode(text).byteLength > maxBytes) {
      throw new ValdevraSecretError(
        'RESPONSE_TOO_LARGE',
        `External API response exceeded maxResponseBytes (${maxBytes})`
      );
    }
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let total = 0;
  let out = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new ValdevraSecretError(
            'RESPONSE_TOO_LARGE',
            `External API response exceeded maxResponseBytes (${maxBytes})`
          );
        }
        out += decoder.decode(value, { stream: true });
      }
    }
    out += decoder.decode();
    return out;
  } finally {
    reader.releaseLock?.();
  }
}

// ---------------------------------------------------------------------------
// Valdevra.js Integration Registry, Credential Ownership & Encrypted Store
// Portable across Browser, Edge Workers, and Node.js (0 node:* imports)
//
// Architectural Principle:
//   Valdevra.js owns the framework infrastructure.
//   Users own their integration credentials and decide which services to activate.
// ---------------------------------------------------------------------------

export type IntegrationEnvironment =
  | 'development'
  | 'testing'
  | 'staging'
  | 'production';

export const INTEGRATION_ENVIRONMENTS: readonly IntegrationEnvironment[] = Object.freeze([
  'development',
  'testing',
  'staging',
  'production',
]);

export type IntegrationCategory =
  | 'ai'
  | 'database'
  | 'cache'
  | 'storage'
  | 'payments'
  | 'email'
  | 'auth'
  | 'external-api'
  | 'custom';

export const INTEGRATION_CATEGORIES = Object.freeze([
  'ai',
  'database',
  'cache',
  'storage',
  'payments',
  'email',
  'auth',
  'external-api',
  'custom',
] as const) satisfies readonly [IntegrationCategory, ...IntegrationCategory[]];

export type IntegrationAuthType = 'none' | 'bearer' | 'api-key' | 'oauth' | 'custom-header';

export interface CredentialRef {
  readonly __type: 'valdevra.secret_ref';
  readonly key: string;
  readonly integrationId?: string;
  readonly projectId?: string;
  readonly environment?: IntegrationEnvironment;
  readonly required: boolean;
}

export interface SecretRefOptions {
  integrationId?: string;
  projectId?: string;
  environment?: IntegrationEnvironment;
  required?: boolean;
}

export function secretRef(key: string, options: SecretRefOptions = {}): CredentialRef {
  const safeOptions: SecretRefOptions = isPlainObject(options) ? options : {};
  const cleanKey = normalizeIdentifier(key, 'INVALID_SECRET_KEY', 'Credential reference key');
  const integrationId =
    safeOptions.integrationId !== undefined
      ? normalizeIdentifier(safeOptions.integrationId, 'INVALID_SCOPE', 'Integration id')
      : undefined;
  const projectId =
    safeOptions.projectId !== undefined
      ? normalizeIdentifier(safeOptions.projectId, 'INVALID_SCOPE', 'Project id')
      : undefined;
  let environment: IntegrationEnvironment | undefined;
  if (safeOptions.environment !== undefined) {
    if (
      typeof safeOptions.environment !== 'string' ||
      !(INTEGRATION_ENVIRONMENTS as readonly string[]).includes(safeOptions.environment)
    ) {
      throw new ValdevraSecretError(
        'INVALID_ENVIRONMENT',
        `Unsupported integration environment "${toSafeString(safeOptions.environment)}". Expected one of: ${INTEGRATION_ENVIRONMENTS.join(', ')}`
      );
    }
    environment = safeOptions.environment as IntegrationEnvironment;
  }
  return Object.freeze({
    __type: 'valdevra.secret_ref',
    key: cleanKey,
    ...(integrationId ? { integrationId } : {}),
    ...(projectId ? { projectId } : {}),
    ...(environment ? { environment } : {}),
    required: typeof safeOptions.required === 'boolean' ? safeOptions.required : true,
  });
}

export function isSecretRef(value: unknown): value is CredentialRef {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<string, unknown>).__type === 'valdevra.secret_ref' &&
    typeof (value as Record<string, unknown>).key === 'string'
  );
}

export interface CredentialFieldDefinition {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly description?: string;
  readonly authType?: IntegrationAuthType;
}

export interface IntegrationTestResult {
  ok: boolean;
  latencyMs?: number;
  message: string;
  checkedAt: string;
  details?: Record<string, string | number | boolean>;
}

export interface IntegrationRuntimeContext {
  readonly integrationId: string;
  readonly projectId: string;
  readonly environment: IntegrationEnvironment;
  readonly grantedPermissions: ReadonlySet<string>;
  readonly resolveCredential: (key: string, options?: { required?: boolean }) => Promise<string | null>;
  readonly assertPermission: (permission: string) => void;
}

export interface IntegrationDefinition<TOptions extends Record<string, unknown> = Record<string, unknown>> {
  readonly id: string;
  readonly name: string;
  readonly category: IntegrationCategory;
  readonly provider: string;
  readonly description: string;
  readonly version?: string;
  readonly permissions?: readonly string[];
  readonly defaultEndpoint?: string;
  readonly credentialFields: readonly CredentialFieldDefinition[];
  readonly optionsSchema?: Schema<TOptions> | StandardSchemaV1<unknown, TOptions> | ZodLikeSchema<TOptions>;
  readonly validate?: (
    options: TOptions,
    credentialsPresent: Readonly<Record<string, boolean>>
  ) => Promise<{ ok: boolean; errors: string[] }> | { ok: boolean; errors: string[] };
  readonly testConnection?: (
    options: TOptions,
    ctx: IntegrationRuntimeContext
  ) => Promise<IntegrationTestResult>;
  readonly cleanup?: (ctx: {
    integrationId: string;
    projectId: string;
    environment: IntegrationEnvironment;
  }) => Promise<void> | void;
}

export function defineIntegration<TOptions extends Record<string, unknown> = Record<string, unknown>>(
  def: IntegrationDefinition<TOptions>
): IntegrationDefinition<TOptions> {
  if (!isPlainObject(def)) {
    throw new ValdevraSecretError('INVALID_INTEGRATION', 'Integration definition must be a plain object');
  }
  normalizeIdentifier(def.id, 'INVALID_INTEGRATION', 'Integration id');
  normalizeIdentifier(def.name, 'INVALID_INTEGRATION', 'Integration name');
  if (!Array.isArray(def.credentialFields)) {
    throw new ValdevraSecretError('INVALID_INTEGRATION', 'Integration credentialFields must be an array');
  }
  return def;
}

export interface EncryptedSecretMetadata {
  readonly key: string;
  readonly version: number;
  readonly maskedPreview: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly rotatedAt: string | null;
  readonly revoked: boolean;
}

interface EncryptedSecretEntry {
  iv: Uint8Array;
  ciphertext: Uint8Array;
  version: number;
  maskedPreview: string;
  createdAt: string;
  updatedAt: string;
  rotatedAt: string | null;
  revoked: boolean;
}

export function maskSecretValue(value: string): string {
  if (typeof value !== 'string') return '';
  const len = value.length;
  if (len === 0) return '';
  if (len <= 6) return '••••••';
  return `••••${value.slice(-4)}`;
}

function nowIso(): string {
  return toSafeIso(Date.now()) ?? new Date().toISOString();
}

function normalizeScopePart(value: string, fallback: string): string {
  if (typeof value !== 'string' || CONTROL_CHAR_RE.test(value)) {
    throw new ValdevraSecretError('INVALID_SCOPE', `Invalid secret scope identifier`);
  }
  const cleaned = value.trim();
  if (!cleaned) return fallback;
  if (cleaned.length > 128) {
    throw new ValdevraSecretError('INVALID_SCOPE', `Invalid secret scope identifier`);
  }
  return cleaned;
}

function validateCredentialEntries(credentials: unknown): Array<[string, string]> {
  if (!isPlainObject(credentials)) {
    throw new ValdevraSecretError('INVALID_SECRET_VALUE', 'Credentials must be a plain object');
  }
  const validated: Array<[string, string]> = [];
  for (const [rawKey, rawVal] of Object.entries(credentials)) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    if (CONTROL_CHAR_RE.test(rawKey)) {
      throw new ValdevraSecretError('INVALID_SECRET_KEY', 'Credential key contains illegal control characters');
    }
    const cleanKey = rawKey.trim();
    if (!cleanKey || UNSAFE_KEYS.has(cleanKey) || typeof rawVal !== 'string') continue;
    if (CONTROL_CHAR_RE.test(rawVal)) {
      throw new ValdevraSecretError('INVALID_SECRET_VALUE', 'Credential value contains illegal control characters');
    }
    const cleanVal = rawVal.trim();
    if (!cleanVal) continue;
    validated.push([cleanKey, cleanVal]);
  }
  return validated;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export interface EncryptedSecretStoreOptions {
  name?: string;
  /** Optional caller-managed 32-byte AES-256 key. If omitted, generates an ephemeral CSPRNG key. */
  masterKey?: CryptoKey | Uint8Array;
  auditLog?: AuditLog;
}

export interface EncryptedSecretStore extends SecretProvider {
  setSecret(key: string, value: string): Promise<EncryptedSecretMetadata>;
  rotateSecret(key: string, newValue: string): Promise<EncryptedSecretMetadata>;
  deleteSecret(key: string): boolean;
  revokeSecret(key: string): boolean;
  getMetadata(key: string): EncryptedSecretMetadata | null;
  listMetadata(prefix?: string): EncryptedSecretMetadata[];
  clear(): void;
  size(): number;
  toJSON(): string;
}

/**
 * Portable AES-256-GCM encrypted in-memory secret store.
 * Stores only ciphertext + random 12-byte IV per entry; never reads process.env.
 */
export function createEncryptedSecretStore(
  options: EncryptedSecretStoreOptions = {}
): EncryptedSecretStore {
  const safeOptions: EncryptedSecretStoreOptions = isPlainObject(options) ? options : {};
  const name =
    typeof safeOptions.name === 'string' && safeOptions.name.trim()
      ? safeOptions.name
      : 'encrypted-vault';
  const masterKeyOption = safeOptions.masterKey;
  const auditLog = safeOptions.auditLog;
  const entries = new Map<string, EncryptedSecretEntry>();
  let keyPromise: Promise<CryptoKey> | null = null;

  function getCryptoSubtle(): SubtleCrypto {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      throw new ValdevraSecretError(
        'CRYPTO_UNAVAILABLE',
        'Web Crypto SubtleCrypto is required for encrypted secret storage'
      );
    }
    return subtle;
  }

  function getMasterKey(): Promise<CryptoKey> {
    if (keyPromise) return keyPromise;
    const pending = (async () => {
      const subtle = getCryptoSubtle();
      if (masterKeyOption instanceof Uint8Array) {
        if (masterKeyOption.byteLength !== 32) {
          throw new ValdevraSecretError(
            'INVALID_MASTER_KEY',
            'AES-256-GCM masterKey Uint8Array must be exactly 32 bytes'
          );
        }
        return subtle.importKey(
          'raw',
          toArrayBuffer(masterKeyOption),
          { name: 'AES-GCM' },
          false,
          ['encrypt', 'decrypt']
        );
      }
      if (masterKeyOption !== undefined) {
        if (
          typeof masterKeyOption === 'object' &&
          masterKeyOption !== null &&
          'algorithm' in masterKeyOption &&
          'type' in masterKeyOption
        ) {
          return masterKeyOption as CryptoKey;
        }
        throw new ValdevraSecretError(
          'INVALID_MASTER_KEY',
          'AES-256-GCM masterKey must be a 32-byte Uint8Array or CryptoKey'
        );
      }
      const generatedBytes = new Uint8Array(32);
      try {
        globalThis.crypto.getRandomValues(generatedBytes);
        return await subtle.importKey(
          'raw',
          toArrayBuffer(generatedBytes),
          { name: 'AES-GCM' },
          false,
          ['encrypt', 'decrypt']
        );
      } finally {
        generatedBytes.fill(0);
      }
    })().catch((err) => {
      if (keyPromise === pending) keyPromise = null;
      throw err;
    });
    keyPromise = pending;
    return keyPromise;
  }

  function toMeta(key: string, entry: EncryptedSecretEntry): EncryptedSecretMetadata {
    return {
      key,
      version: entry.version,
      maskedPreview: entry.revoked ? '[REVOKED]' : entry.maskedPreview,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      rotatedAt: entry.rotatedAt,
      revoked: entry.revoked,
    };
  }

  async function encryptAndStore(
    rawKey: string,
    plaintext: string,
    isRotation: boolean
  ): Promise<EncryptedSecretMetadata> {
    const cleanKey = normalizeIdentifier(rawKey, 'INVALID_SECRET_KEY', 'Secret key');
    if (typeof plaintext !== 'string' || plaintext.length === 0) {
      throw new ValdevraSecretError('INVALID_SECRET_VALUE', 'Secret value must be non-empty');
    }

    const cryptoKey = await getMasterKey();
    const iv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(iv);
    const encoded = utf8.encode(plaintext);
    const aad = utf8.encode(cleanKey);
    let cipherBuf: ArrayBuffer;
    try {
      cipherBuf = await getCryptoSubtle().encrypt(
        { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(aad) },
        cryptoKey,
        toArrayBuffer(encoded)
      );
    } finally {
      encoded.fill(0);
    }

    const now = nowIso();
    const prev = entries.get(cleanKey);
    if (prev) {
      prev.ciphertext.fill(0);
      prev.iv.fill(0);
    }
    const entry: EncryptedSecretEntry = {
      iv,
      ciphertext: new Uint8Array(cipherBuf),
      version: prev ? prev.version + 1 : 1,
      maskedPreview: maskSecretValue(plaintext),
      createdAt: prev ? prev.createdAt : now,
      updatedAt: now,
      rotatedAt: isRotation || prev ? now : null,
      revoked: false,
    };
    entries.set(cleanKey, entry);

    auditLog?.record({
      category: 'secret',
      action: isRotation ? 'vault:rotate' : 'vault:write',
      outcome: 'allowed',
      resource: cleanKey,
      metadata: { provider: name, version: entry.version },
    });

    return toMeta(cleanKey, entry);
  }

  function lookupKey(rawKey: string): string | null {
    if (typeof rawKey !== 'string' || CONTROL_CHAR_RE.test(rawKey)) return null;
    const clean = rawKey.trim();
    return clean || null;
  }

  async function getSecret(rawKey: string): Promise<string | null> {
    const cleanKey = lookupKey(rawKey);
    if (!cleanKey) return null;
    const entry = entries.get(cleanKey);
    if (!entry || entry.revoked) return null;

    const cryptoKey = await getMasterKey();
    const aad = utf8.encode(cleanKey);
    const plainBuf = await getCryptoSubtle().decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(entry.iv), additionalData: toArrayBuffer(aad) },
      cryptoKey,
      toArrayBuffer(entry.ciphertext)
    );
    return utf8Dec.decode(new Uint8Array(plainBuf));
  }

  return {
    name,
    getSecret,
    hasSecret: (rawKey: string) => {
      const cleanKey = lookupKey(rawKey);
      if (!cleanKey) return false;
      const entry = entries.get(cleanKey);
      return Boolean(entry && !entry.revoked);
    },
    setSecret: (key, value) => encryptAndStore(key, value, false),
    rotateSecret: (key, newValue) => encryptAndStore(key, newValue, true),
    deleteSecret: (rawKey: string) => {
      const cleanKey = lookupKey(rawKey);
      if (!cleanKey) return false;
      const entry = entries.get(cleanKey);
      if (!entry) return false;
      entry.ciphertext.fill(0);
      entry.iv.fill(0);
      return entries.delete(cleanKey);
    },
    revokeSecret: (rawKey: string) => {
      const cleanKey = lookupKey(rawKey);
      if (!cleanKey) return false;
      const entry = entries.get(cleanKey);
      if (!entry) return false;
      // Zero ciphertext buffer before marking revoked
      entry.ciphertext.fill(0);
      entry.iv.fill(0);
      entry.ciphertext = new Uint8Array(0);
      entry.iv = new Uint8Array(0);
      entry.revoked = true;
      entry.updatedAt = nowIso();
      auditLog?.record({
        category: 'secret',
        action: 'vault:revoke',
        outcome: 'allowed',
        resource: cleanKey,
        metadata: { provider: name, version: entry.version },
      });
      return true;
    },
    getMetadata: (rawKey: string) => {
      const cleanKey = lookupKey(rawKey);
      if (!cleanKey) return null;
      const entry = entries.get(cleanKey);
      return entry ? toMeta(cleanKey, entry) : null;
    },
    listMetadata: (prefix = '') => {
      if (typeof prefix !== 'string') return [];
      const out: EncryptedSecretMetadata[] = [];
      for (const [k, entry] of entries) {
        if (prefix && !k.startsWith(prefix)) continue;
        out.push(toMeta(k, entry));
      }
      return out;
    },
    clear: () => {
      for (const entry of entries.values()) {
        entry.ciphertext.fill(0);
        entry.iv.fill(0);
      }
      entries.clear();
    },
    size: () => entries.size,
    toJSON: () => '[ENCRYPTED_SECRET_STORE]',
  };
}

// ---------------------------------------------------------------------------
// Standardized Pro Module Integration Manifests (Zero env var requirements)
// ---------------------------------------------------------------------------

export const STANDARD_INTEGRATION_MANIFESTS: readonly IntegrationDefinition[] = Object.freeze([
  defineIntegration({
    id: 'ai:openai',
    name: 'OpenAI',
    category: 'ai',
    provider: 'openai',
    description: 'GPT and reasoning models via @valdevra/ai-models/openai',
    defaultEndpoint: 'https://api.openai.com/v1',
    permissions: ['integrations:ai:invoke'],
    credentialFields: [
      { key: 'apiKey', label: 'API Key', required: true, authType: 'bearer', description: 'OpenAI project API key' },
      { key: 'organizationId', label: 'Organization ID', required: false, description: 'Optional organization header' },
    ],
  }),
  defineIntegration({
    id: 'ai:gemini',
    name: 'Google Gemini',
    category: 'ai',
    provider: 'gemini',
    description: 'Gemini multimodal models via @valdevra/ai-models/gemini',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    permissions: ['integrations:ai:invoke'],
    credentialFields: [
      { key: 'apiKey', label: 'API Key', required: true, authType: 'api-key', description: 'Gemini API key' },
    ],
  }),
  defineIntegration({
    id: 'ai:anthropic',
    name: 'Anthropic Claude',
    category: 'ai',
    provider: 'anthropic',
    description: 'Claude models via @valdevra/ai-models/anthropic',
    defaultEndpoint: 'https://api.anthropic.com/v1',
    permissions: ['integrations:ai:invoke'],
    credentialFields: [
      { key: 'apiKey', label: 'API Key', required: true, authType: 'api-key', description: 'Anthropic API key' },
    ],
  }),
  defineIntegration({
    id: 'db:external',
    name: 'External Database',
    category: 'database',
    provider: 'generic-sql',
    description: 'User-managed PostgreSQL, MySQL, or external database connection',
    permissions: ['integrations:db:access'],
    credentialFields: [
      { key: 'connectionString', label: 'Connection String', required: true, description: 'Database DSN / URI' },
    ],
  }),
  defineIntegration({
    id: 'cache:redis',
    name: 'Redis Cache',
    category: 'cache',
    provider: 'redis',
    description: 'Distributed cache and pub-sub backing store',
    permissions: ['integrations:cache:access'],
    credentialFields: [
      { key: 'connectionUrl', label: 'Redis URL', required: true, description: 'redis:// or rediss:// endpoint' },
      { key: 'password', label: 'Password / Token', required: false, description: 'Optional AUTH secret' },
    ],
  }),
  defineIntegration({
    id: 'storage:s3-r2',
    name: 'Object Storage (S3 / R2)',
    category: 'storage',
    provider: 's3-compatible',
    description: 'AWS S3, Cloudflare R2, or S3-compatible bucket storage',
    permissions: ['integrations:storage:access'],
    credentialFields: [
      { key: 'accessKeyId', label: 'Access Key ID', required: true },
      { key: 'secretAccessKey', label: 'Secret Access Key', required: true },
      { key: 'bucket', label: 'Bucket Name', required: false },
    ],
  }),
  defineIntegration({
    id: 'payments:stripe',
    name: 'Stripe',
    category: 'payments',
    provider: 'stripe',
    description: 'Payment processing, billing, and verified webhooks',
    defaultEndpoint: 'https://api.stripe.com/v1',
    permissions: ['integrations:payments:charge'],
    credentialFields: [
      { key: 'secretKey', label: 'Secret Key', required: true, authType: 'bearer' },
      { key: 'webhookSecret', label: 'Webhook Signing Secret', required: false },
    ],
  }),
  defineIntegration({
    id: 'payments:paypal',
    name: 'PayPal',
    category: 'payments',
    provider: 'paypal',
    description: 'PayPal REST checkout and webhook integration',
    defaultEndpoint: 'https://api-m.paypal.com',
    permissions: ['integrations:payments:charge'],
    credentialFields: [
      { key: 'clientId', label: 'Client ID', required: true },
      { key: 'clientSecret', label: 'Client Secret', required: true },
    ],
  }),
  defineIntegration({
    id: 'email:sendgrid',
    name: 'SendGrid',
    category: 'email',
    provider: 'sendgrid',
    description: 'Transactional email delivery via SendGrid Web API',
    defaultEndpoint: 'https://api.sendgrid.com/v3',
    permissions: ['integrations:email:send'],
    credentialFields: [
      { key: 'apiKey', label: 'API Key', required: true, authType: 'bearer' },
    ],
  }),
  defineIntegration({
    id: 'email:resend',
    name: 'Resend',
    category: 'email',
    provider: 'resend',
    description: 'Developer email API delivery via Resend',
    defaultEndpoint: 'https://api.resend.com',
    permissions: ['integrations:email:send'],
    credentialFields: [
      { key: 'apiKey', label: 'API Key', required: true, authType: 'bearer' },
    ],
  }),
  defineIntegration({
    id: 'auth:oauth',
    name: 'OAuth / OIDC Provider',
    category: 'auth',
    provider: 'oidc',
    description: 'External OAuth 2.0 / OpenID Connect identity provider credentials',
    permissions: ['integrations:auth:configure'],
    credentialFields: [
      { key: 'clientId', label: 'Client ID', required: true },
      { key: 'clientSecret', label: 'Client Secret', required: true },
    ],
  }),
  defineIntegration({
    id: 'api:external',
    name: 'Interactive External API',
    category: 'external-api',
    provider: 'http',
    description: 'User-defined outbound HTTP APIs executed server-side via credential references',
    permissions: ['integrations:api:invoke'],
    credentialFields: [
      { key: 'token', label: 'Bearer / OAuth Token', required: false, authType: 'bearer' },
      { key: 'apiKey', label: 'API Key', required: false, authType: 'api-key' },
    ],
  }),
]);

// ---------------------------------------------------------------------------
// Integration Registry & Interactive External API Execution
// ---------------------------------------------------------------------------

export interface IntegrationCredentialStatus {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly configured: boolean;
  readonly version: number;
  readonly maskedPreview: string;
  readonly updatedAt: string | null;
  readonly rotatedAt: string | null;
  readonly revoked: boolean;
}

export interface IntegrationStatus {
  readonly id: string;
  readonly name: string;
  readonly category: IntegrationCategory;
  readonly provider: string;
  readonly description: string;
  readonly projectId: string;
  readonly environment: IntegrationEnvironment;
  readonly enabled: boolean;
  readonly configured: boolean;
  readonly status: 'disabled' | 'unconfigured' | 'ready' | 'error';
  readonly endpoint: string | null;
  readonly options: Record<string, unknown>;
  readonly permissions: string[];
  readonly credentials: IntegrationCredentialStatus[];
  readonly lastTest: IntegrationTestResult | null;
  readonly updatedAt: string | null;
}

interface StoredIntegrationState {
  projectId: string;
  environment: IntegrationEnvironment;
  integrationId: string;
  enabled: boolean;
  endpoint: string | null;
  options: Record<string, unknown>;
  permissions: string[];
  lastTest: IntegrationTestResult | null;
  updatedAt: string;
}

export interface ConfigureIntegrationInput {
  integrationId: string;
  projectId?: string;
  environment?: IntegrationEnvironment;
  enabled?: boolean;
  endpoint?: string | null;
  options?: Record<string, unknown>;
  credentials?: Record<string, string>;
  permissions?: string[];
  actorId?: string;
  grantedPermissions?: readonly string[];
}

export interface ExternalApiRequest {
  integrationId?: string;
  projectId?: string;
  environment?: IntegrationEnvironment;
  url: string;
  method?: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  authType?: IntegrationAuthType;
  credentialKey?: string;
  authHeaderName?: string;
  authQueryParam?: string;
  headers?: Record<string, string>;
  body?: unknown;
  allowedHosts?: string[];
  allowHttp?: boolean;
  allowPrivateIps?: boolean;
  timeoutMs?: number;
  maxResponseBytes?: number;
  actorId?: string;
  grantedPermissions?: readonly string[];
  fetch?: typeof globalThis.fetch;
}

export interface ExternalApiResponse {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  durationMs: number;
  bodyText: string;
  bodyJson?: unknown;
  headers: Record<string, string>;
}

export interface CreateIntegrationRegistryOptions {
  manifests?: readonly IntegrationDefinition[];
  secretStore?: EncryptedSecretStore;
  auditLog?: AuditLog;
  defaultProjectId?: string;
  defaultEnvironment?: IntegrationEnvironment;
  requirePermissions?: boolean;
}

function assertValidEnvironment(env: unknown, fallback: IntegrationEnvironment): IntegrationEnvironment {
  if (env === undefined || env === '') return fallback;
  if (typeof env === 'string' && (INTEGRATION_ENVIRONMENTS as readonly string[]).includes(env)) {
    return env as IntegrationEnvironment;
  }
  throw new ValdevraSecretError(
    'INVALID_ENVIRONMENT',
    `Unsupported integration environment "${toSafeString(env)}". Expected one of: ${INTEGRATION_ENVIRONMENTS.join(', ')}`
  );
}

function buildVaultKey(
  projectId: string,
  environment: IntegrationEnvironment,
  integrationId: string,
  credKey: string
): string {
  return `int:${JSON.stringify([projectId, environment, integrationId, credKey])}`;
}

function buildStateKey(
  projectId: string,
  environment: IntegrationEnvironment,
  integrationId: string
): string {
  return JSON.stringify([projectId, environment, integrationId]);
}

export function createIntegrationRegistry(options: CreateIntegrationRegistryOptions = {}) {
  const safeOptions: CreateIntegrationRegistryOptions = isPlainObject(options) ? options : {};
  const defaultProjectId = normalizeScopePart(safeOptions.defaultProjectId ?? 'default', 'default');
  const defaultEnvironment = assertValidEnvironment(safeOptions.defaultEnvironment, 'development');
  const requirePermissions = safeOptions.requirePermissions ?? false;
  const auditLog = safeOptions.auditLog;
  const secretStore =
    safeOptions.secretStore ?? createEncryptedSecretStore({ name: 'integration-vault', auditLog });
  const secretManager = createSecretManager({
    providers: [secretStore],
    defaultTtlSeconds: 0,
    auditLog,
  });

  const manifests = new Map<string, IntegrationDefinition>();
  const states = new Map<string, StoredIntegrationState>();

  function register<TOptions extends Record<string, unknown>>(
    def: IntegrationDefinition<TOptions>
  ): void {
    const validated = defineIntegration(def);
    const cleanId = normalizeIdentifier(validated.id, 'INVALID_INTEGRATION', 'Integration id');
    manifests.set(cleanId, validated as unknown as IntegrationDefinition);
  }

  if (safeOptions.manifests !== undefined) {
    if (!Array.isArray(safeOptions.manifests)) {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'Integration manifests must be an array');
    }
    for (const manifest of safeOptions.manifests) {
      register(manifest);
    }
  }

  function requireManifest(integrationId: string): IntegrationDefinition {
    if (typeof integrationId !== 'string' || CONTROL_CHAR_RE.test(integrationId)) {
      throw new ValdevraSecretError('INTEGRATION_NOT_FOUND', 'Integration id contains illegal control characters');
    }
    const cleanId = integrationId.trim();
    const manifest = manifests.get(cleanId);
    if (!manifest) {
      throw new ValdevraSecretError(
        'INTEGRATION_NOT_FOUND',
        `Integration "${cleanId}" is not registered`
      );
    }
    return manifest;
  }

  function checkPermission(
    granted: readonly string[] | undefined,
    required: string,
    actorId?: string,
    resource?: string
  ): void {
    if (!requirePermissions && granted === undefined) return;
    const set = new Set(
      Array.isArray(granted) ? granted.filter((p): p is string => typeof p === 'string') : []
    );
    if (set.has('*') || set.has('integrations:admin') || set.has(required)) return;
    auditLog?.record({
      category: 'permission',
      action: 'integration:permission_denied',
      outcome: 'denied',
      actorId,
      resource,
      detail: `Missing required permission "${required}"`,
    });
    throw new ValdevraSecretError(
      'PERMISSION_DENIED',
      `Missing required permission "${required}" for integration "${resource ?? 'unknown'}"`
    );
  }

  function getScope(projectId?: string, environment?: IntegrationEnvironment) {
    return {
      projectId: normalizeScopePart(projectId ?? defaultProjectId, defaultProjectId),
      environment: assertValidEnvironment(environment, defaultEnvironment),
    };
  }

  function buildCredentialStatuses(
    manifest: IntegrationDefinition,
    projectId: string,
    environment: IntegrationEnvironment
  ): IntegrationCredentialStatus[] {
    return manifest.credentialFields.map((field) => {
      const vaultKey = buildVaultKey(projectId, environment, manifest.id, field.key);
      const meta = secretStore.getMetadata(vaultKey);
      return {
        key: field.key,
        label: field.label,
        required: field.required,
        configured: Boolean(meta && !meta.revoked),
        version: meta?.version ?? 0,
        maskedPreview: meta ? meta.maskedPreview : '',
        updatedAt: meta?.updatedAt ?? null,
        rotatedAt: meta?.rotatedAt ?? null,
        revoked: meta?.revoked ?? false,
      };
    });
  }

  function buildStatus(
    manifest: IntegrationDefinition,
    projectId: string,
    environment: IntegrationEnvironment
  ): IntegrationStatus {
    const state = states.get(buildStateKey(projectId, environment, manifest.id));
    const creds = buildCredentialStatuses(manifest, projectId, environment);
    const requiredMissing = creds.some((c) => c.required && !c.configured);
    const hasAnyConfigured = creds.some((c) => c.configured);
    const configured =
      manifest.credentialFields.every((f) => !f.required)
        ? hasAnyConfigured || Boolean(state?.endpoint)
        : !requiredMissing;
    const enabled = state?.enabled ?? false;

    let status: IntegrationStatus['status'] = 'unconfigured';
    if (!enabled && !configured) status = 'unconfigured';
    else if (!enabled) status = 'disabled';
    else if (state?.lastTest && !state.lastTest.ok) status = 'error';
    else if (configured) status = 'ready';

    return {
      id: manifest.id,
      name: manifest.name,
      category: manifest.category,
      provider: manifest.provider,
      description: manifest.description,
      projectId,
      environment,
      enabled,
      configured,
      status,
      endpoint: state?.endpoint ?? manifest.defaultEndpoint ?? null,
      options: state ? sanitizeShallowRecord(state.options) : {},
      permissions: state ? [...state.permissions] : [...(manifest.permissions ?? [])],
      credentials: creds,
      lastTest: state?.lastTest ?? null,
      updatedAt: state?.updatedAt ?? null,
    };
  }

  function assertSafeEndpoint(raw: string | null | undefined): string | null {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw !== 'string') {
      throw new ValdevraSecretError(
        'INVALID_ENDPOINT',
        'Rejected integration endpoint URL: must be a string'
      );
    }
    if (CONTROL_CHAR_RE.test(raw)) {
      throw new ValdevraSecretError(
        'INVALID_ENDPOINT',
        'Rejected integration endpoint URL: contains illegal control characters'
      );
    }
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const check = validateOutboundUrl(trimmed, {
      allowHttp: trimmed.startsWith('http://localhost') || trimmed.startsWith('http://127.0.0.1'),
      allowPrivateIps: true,
    });
    if (!check.ok) {
      throw new ValdevraSecretError(
        'INVALID_ENDPOINT',
        `Rejected integration endpoint URL: ${check.reason ?? 'invalid URL'}`
      );
    }
    return trimmed;
  }

  async function configure(input: ConfigureIntegrationInput): Promise<IntegrationStatus> {
    if (!isPlainObject(input)) {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'Configure input must be a plain object');
    }
    const manifest = requireManifest(input.integrationId);
    const { projectId, environment } = getScope(input.projectId, input.environment);
    checkPermission(input.grantedPermissions, 'integrations:write', input.actorId, manifest.id);

    const stateKey = buildStateKey(projectId, environment, manifest.id);
    const prev = states.get(stateKey);

    let nextOptions = prev ? sanitizeShallowRecord(prev.options) : {};
    if (input.options) {
      nextOptions = { ...nextOptions, ...sanitizeShallowRecord(input.options) };
    }
    if (manifest.optionsSchema) {
      const parsed = await adaptSchema(manifest.optionsSchema).safeParseAsync(nextOptions);
      if (!parsed.success) {
        const msg = parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
        throw new ValdevraSecretError('INVALID_OPTIONS', `Integration options invalid: ${msg}`);
      }
      nextOptions = sanitizeShallowRecord(parsed.data as Record<string, unknown>);
    }

    const nextEndpoint =
      input.endpoint !== undefined ? assertSafeEndpoint(input.endpoint) : prev?.endpoint ?? null;

    const nextPermissions =
      input.permissions !== undefined
        ? (() => {
            if (!Array.isArray(input.permissions)) {
              throw new ValdevraSecretError(
                'INVALID_PERMISSION',
                'Integration permissions must be an array'
              );
            }
            return [
              ...new Set(
                input.permissions
                  .map((p) => {
                    if (typeof p !== 'string' || CONTROL_CHAR_RE.test(p)) {
                      throw new ValdevraSecretError(
                        'INVALID_PERMISSION',
                        'Integration permission contains illegal control characters'
                      );
                    }
                    return p.trim();
                  })
                  .filter(Boolean)
              ),
            ];
          })()
        : prev?.permissions ?? [...(manifest.permissions ?? [])];

    let validatedCredentials: Array<[string, string]> = [];
    if (input.credentials !== undefined) {
      validatedCredentials = validateCredentialEntries(input.credentials);
      for (const [cleanKey, cleanVal] of validatedCredentials) {
        const vaultKey = buildVaultKey(projectId, environment, manifest.id, cleanKey);
        await secretStore.setSecret(vaultKey, cleanVal);
        secretManager.invalidate(vaultKey);
      }
    }

    const now = nowIso();
    states.set(stateKey, {
      projectId,
      environment,
      integrationId: manifest.id,
      enabled: input.enabled ?? prev?.enabled ?? true,
      endpoint: nextEndpoint,
      options: nextOptions,
      permissions: nextPermissions,
      lastTest: prev?.lastTest ?? null,
      updatedAt: now,
    });

    auditLog?.record({
      category: 'capability',
      action: 'integration:configure',
      outcome: 'allowed',
      actorId: input.actorId,
      resource: `${projectId}:${environment}:${manifest.id}`,
      metadata: {
        enabled: states.get(stateKey)!.enabled,
        updatedCredentialCount: validatedCredentials.length,
      },
    });

    return buildStatus(manifest, projectId, environment);
  }

  async function rotateCredentials(input: {
    integrationId: string;
    projectId?: string;
    environment?: IntegrationEnvironment;
    credentials: Record<string, string>;
    actorId?: string;
    grantedPermissions?: readonly string[];
  }): Promise<IntegrationStatus> {
    if (!isPlainObject(input)) {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'Rotate credentials input must be a plain object');
    }
    const manifest = requireManifest(input.integrationId);
    const { projectId, environment } = getScope(input.projectId, input.environment);
    checkPermission(input.grantedPermissions, 'integrations:rotate', input.actorId, manifest.id);

    const validatedCredentials = validateCredentialEntries(input.credentials);

    if (validatedCredentials.length === 0) {
      throw new ValdevraSecretError(
        'INVALID_SECRET_VALUE',
        'At least one non-empty credential value is required to rotate'
      );
    }

    let rotatedCount = 0;
    for (const [cleanKey, cleanVal] of validatedCredentials) {
      const vaultKey = buildVaultKey(projectId, environment, manifest.id, cleanKey);
      await secretStore.rotateSecret(vaultKey, cleanVal);
      secretManager.invalidate(vaultKey);
      rotatedCount += 1;
    }

    const stateKey = buildStateKey(projectId, environment, manifest.id);
    const prev = states.get(stateKey);
    const now = nowIso();
    states.set(stateKey, {
      projectId,
      environment,
      integrationId: manifest.id,
      enabled: prev?.enabled ?? true,
      endpoint: prev?.endpoint ?? null,
      options: prev ? sanitizeShallowRecord(prev.options) : {},
      permissions: prev?.permissions ?? [...(manifest.permissions ?? [])],
      lastTest: prev?.lastTest ?? null,
      updatedAt: now,
    });

    auditLog?.record({
      category: 'secret',
      action: 'integration:rotate',
      outcome: 'allowed',
      actorId: input.actorId,
      resource: `${projectId}:${environment}:${manifest.id}`,
      metadata: { rotatedCount },
    });

    return buildStatus(manifest, projectId, environment);
  }

  function revokeCredentials(input: {
    integrationId: string;
    projectId?: string;
    environment?: IntegrationEnvironment;
    keys?: string[];
    actorId?: string;
    grantedPermissions?: readonly string[];
  }): IntegrationStatus {
    if (!isPlainObject(input)) {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'Revoke credentials input must be a plain object');
    }
    const manifest = requireManifest(input.integrationId);
    const { projectId, environment } = getScope(input.projectId, input.environment);
    checkPermission(input.grantedPermissions, 'integrations:revoke', input.actorId, manifest.id);

    if (input.keys !== undefined && !Array.isArray(input.keys)) {
      throw new ValdevraSecretError('INVALID_SECRET_KEY', 'Credential keys must be an array');
    }
    const targetKeys =
      Array.isArray(input.keys) && input.keys.length > 0
        ? input.keys
        : manifest.credentialFields.map((f) => f.key);
    let revokedCount = 0;
    for (const rawKey of targetKeys) {
      if (typeof rawKey !== 'string') continue;
      if (UNSAFE_KEYS.has(rawKey)) continue;
      if (CONTROL_CHAR_RE.test(rawKey)) {
        throw new ValdevraSecretError('INVALID_SECRET_KEY', 'Credential key contains illegal control characters');
      }
      const k = rawKey.trim();
      if (!k || UNSAFE_KEYS.has(k)) continue;
      const vaultKey = buildVaultKey(projectId, environment, manifest.id, k);
      if (secretStore.revokeSecret(vaultKey)) {
        secretManager.invalidate(vaultKey);
        revokedCount += 1;
      }
    }

    const stateKey = buildStateKey(projectId, environment, manifest.id);
    const prev = states.get(stateKey);
    if (prev) {
      states.set(stateKey, {
        ...prev,
        enabled: false,
        lastTest: null,
        updatedAt: nowIso(),
      });
    }

    auditLog?.record({
      category: 'secret',
      action: 'integration:revoke',
      outcome: 'allowed',
      actorId: input.actorId,
      resource: `${projectId}:${environment}:${manifest.id}`,
      metadata: { revokedCount },
    });

    return buildStatus(manifest, projectId, environment);
  }

  function setEnabled(input: {
    integrationId: string;
    projectId?: string;
    environment?: IntegrationEnvironment;
    enabled: boolean;
    actorId?: string;
    grantedPermissions?: readonly string[];
  }): IntegrationStatus {
    if (!isPlainObject(input)) {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'setEnabled input must be a plain object');
    }
    if (typeof input.enabled !== 'boolean') {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'enabled must be a boolean');
    }
    const manifest = requireManifest(input.integrationId);
    const { projectId, environment } = getScope(input.projectId, input.environment);
    checkPermission(input.grantedPermissions, 'integrations:write', input.actorId, manifest.id);

    const stateKey = buildStateKey(projectId, environment, manifest.id);
    const prev = states.get(stateKey);
    states.set(stateKey, {
      projectId,
      environment,
      integrationId: manifest.id,
      enabled: input.enabled,
      endpoint: prev?.endpoint ?? null,
      options: prev ? sanitizeShallowRecord(prev.options) : {},
      permissions: prev?.permissions ?? [...(manifest.permissions ?? [])],
      lastTest: prev?.lastTest ?? null,
      updatedAt: nowIso(),
    });

    auditLog?.record({
      category: 'capability',
      action: input.enabled ? 'integration:enable' : 'integration:disable',
      outcome: 'allowed',
      actorId: input.actorId,
      resource: `${projectId}:${environment}:${manifest.id}`,
    });

    return buildStatus(manifest, projectId, environment);
  }

  async function resolveCredential(
    integrationId: string,
    key: string,
    ctx: {
      projectId?: string;
      environment?: IntegrationEnvironment;
      required?: boolean;
      actorId?: string;
      grantedPermissions?: readonly string[];
      allowDisabled?: boolean;
    } = {}
  ): Promise<string | null> {
    const safeCtx = isPlainObject(ctx) ? ctx : {};
    const manifest = requireManifest(integrationId);
    const cleanKey = normalizeIdentifier(key, 'INVALID_SECRET_KEY', 'Credential key');
    const { projectId, environment } = getScope(safeCtx.projectId, safeCtx.environment);
    const state = states.get(buildStateKey(projectId, environment, manifest.id));

    if (!safeCtx.allowDisabled && state && !state.enabled) {
      throw new ValdevraSecretError(
        'INTEGRATION_DISABLED',
        `Integration "${manifest.id}" is disabled in "${projectId}/${environment}"`
      );
    }

    for (const perm of state?.permissions ?? manifest.permissions ?? []) {
      checkPermission(safeCtx.grantedPermissions, perm, safeCtx.actorId, manifest.id);
    }

    const vaultKey = buildVaultKey(projectId, environment, manifest.id, cleanKey);
    const envelope = await secretManager.resolveSecret(vaultKey, {
      actorId: safeCtx.actorId,
      bypassCache: true,
    });
    if (!envelope) {
      if (safeCtx.required) {
        throw new ValdevraSecretError(
          'CREDENTIAL_NOT_FOUND',
          `Required credential "${cleanKey}" for integration "${manifest.id}" is not configured in "${projectId}/${environment}"`
        );
      }
      return null;
    }
    return envelope.reveal();
  }

  async function resolveRef(
    ref: CredentialRef,
    ctx: {
      projectId?: string;
      environment?: IntegrationEnvironment;
      actorId?: string;
      grantedPermissions?: readonly string[];
    } = {}
  ): Promise<string | null> {
    if (!isSecretRef(ref)) {
      throw new ValdevraSecretError('INVALID_SECRET_REF', 'Expected a valid CredentialRef from secretRef()');
    }
    const safeCtx = isPlainObject(ctx) ? ctx : {};
    if (ref.integrationId) {
      return resolveCredential(ref.integrationId, ref.key, {
        projectId: ref.projectId ?? safeCtx.projectId,
        environment: ref.environment ?? safeCtx.environment,
        required: ref.required,
        actorId: safeCtx.actorId,
        grantedPermissions: safeCtx.grantedPermissions,
      });
    }
    const env = await secretManager.resolveSecret(ref.key, { actorId: safeCtx.actorId, bypassCache: true });
    if (!env && ref.required) {
      throw new ValdevraSecretError('SECRET_NOT_FOUND', `Required secret reference "${ref.key}" was not found`);
    }
    return env ? env.reveal() : null;
  }

  function createApiKeyResolver(
    integrationId: string,
    key = 'apiKey',
    ctx: {
      projectId?: string;
      environment?: IntegrationEnvironment;
      required?: boolean;
      actorId?: string;
      grantedPermissions?: readonly string[];
    } = {}
  ): () => Promise<string | null> {
    return () => resolveCredential(integrationId, key, ctx);
  }

  async function testConnection(input: {
    integrationId: string;
    projectId?: string;
    environment?: IntegrationEnvironment;
    actorId?: string;
    grantedPermissions?: readonly string[];
  }): Promise<IntegrationTestResult> {
    if (!isPlainObject(input)) {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'testConnection input must be a plain object');
    }
    const manifest = requireManifest(input.integrationId);
    const { projectId, environment } = getScope(input.projectId, input.environment);
    checkPermission(input.grantedPermissions, 'integrations:read', input.actorId, manifest.id);

    const started = performance.now();
    const status = buildStatus(manifest, projectId, environment);
    const present: Record<string, boolean> = {};
    for (const c of status.credentials) {
      if (!UNSAFE_KEYS.has(c.key)) setOwn(present, c.key, c.configured);
    }

    let result: IntegrationTestResult;
    if (manifest.validate) {
      const validation = await manifest.validate(status.options, present);
      if (!validation.ok) {
        const errorText = Array.isArray(validation.errors) ? validation.errors.join('; ') : '';
        result = {
          ok: false,
          latencyMs: Number((performance.now() - started).toFixed(2)),
          message: secretManager.redactText(errorText || 'Validation failed'),
          checkedAt: nowIso(),
        };
        const stateKey = buildStateKey(projectId, environment, manifest.id);
        const prev = states.get(stateKey);
        if (prev) states.set(stateKey, { ...prev, lastTest: result });
        return result;
      }
    }

    const missingRequired = status.credentials.filter((c) => c.required && !c.configured);
    if (missingRequired.length > 0) {
      result = {
        ok: false,
        latencyMs: Number((performance.now() - started).toFixed(2)),
        message: `Missing required credentials: ${missingRequired.map((c) => c.key).join(', ')}`,
        checkedAt: nowIso(),
      };
    } else if (manifest.testConnection) {
      try {
        const granted = new Set(
          Array.isArray(input.grantedPermissions)
            ? input.grantedPermissions.filter((p): p is string => typeof p === 'string')
            : []
        );
        const rawRes = await manifest.testConnection(status.options, {
          integrationId: manifest.id,
          projectId,
          environment,
          grantedPermissions: granted,
          resolveCredential: (k, opts) =>
            resolveCredential(manifest.id, k, {
              projectId,
              environment,
              required: opts?.required,
              actorId: input.actorId,
              grantedPermissions: input.grantedPermissions,
              allowDisabled: true,
            }),
          assertPermission: (perm) => checkPermission(input.grantedPermissions, perm, input.actorId, manifest.id),
        });
        result = {
          ...rawRes,
          message: secretManager.redactText(rawRes.message),
        };
      } catch (err) {
        result = {
          ok: false,
          latencyMs: Number((performance.now() - started).toFixed(2)),
          message: secretManager.redactText(err instanceof Error ? err.message : 'Connection test failed'),
          checkedAt: nowIso(),
        };
      }
    } else {
      result = {
        ok: true,
        latencyMs: Number((performance.now() - started).toFixed(2)),
        message: `Configuration and encrypted credentials verified for ${manifest.name} (${environment})`,
        checkedAt: nowIso(),
        details: {
          credentialsConfigured: status.credentials.filter((c) => c.configured).length,
          requiredCredentials: status.credentials.filter((c) => c.required).length,
        },
      };
    }

    const stateKey = buildStateKey(projectId, environment, manifest.id);
    const prev = states.get(stateKey);
    if (prev) {
      states.set(stateKey, { ...prev, lastTest: result, updatedAt: nowIso() });
    }

    auditLog?.record({
      category: 'capability',
      action: 'integration:test',
      outcome: result.ok ? 'allowed' : 'error',
      actorId: input.actorId,
      resource: `${projectId}:${environment}:${manifest.id}`,
      metadata: { ok: result.ok, latencyMs: result.latencyMs ?? 0 },
    });

    return result;
  }

  async function executeExternalApi(req: ExternalApiRequest): Promise<ExternalApiResponse> {
    if (!isPlainObject(req)) {
      throw new ValdevraSecretError('INVALID_INTEGRATION', 'External API request must be a plain object');
    }
    if (req.allowedHosts !== undefined && !Array.isArray(req.allowedHosts)) {
      throw new ValdevraSecretError('SSRF_BLOCKED', 'allowedHosts must be an array of hostnames');
    }
    if (req.fetch !== undefined && typeof req.fetch !== 'function') {
      throw new ValdevraSecretError('EXTERNAL_API_ERROR', 'Custom fetch implementation must be a function');
    }
    const urlCheck = validateOutboundUrl(req.url, {
      allowedHosts: req.allowedHosts,
      allowHttp: req.allowHttp ?? false,
      allowPrivateIps: req.allowPrivateIps ?? false,
    });
    if (!urlCheck.ok) {
      throw new ValdevraSecretError(
        'SSRF_BLOCKED',
        `Outbound API request rejected: ${urlCheck.reason ?? 'disallowed target URL'}`
      );
    }

    const parsedUrl = new URL(req.url);
    const headers: Record<string, string> = {};
    const rawHeaders = isPlainObject(req.headers) ? req.headers : {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (typeof v !== 'string') continue;
      const lower = k.trim().toLowerCase();
      if (
        !lower ||
        lower === 'host' ||
        UNSAFE_KEYS.has(lower) ||
        !HTTP_HEADER_TOKEN_RE.test(lower) ||
        CONTROL_CHAR_RE.test(k) ||
        CONTROL_CHAR_RE.test(v)
      ) {
        continue;
      }
      setOwn(headers, lower, v);
    }

    const rawMethod = req.method === undefined ? 'GET' : req.method;
    if (typeof rawMethod !== 'string' || !rawMethod.trim()) {
      throw new ValdevraSecretError('INVALID_METHOD', 'HTTP method must be a non-empty string');
    }
    const method = rawMethod.trim().toUpperCase();
    let preparedBody: BodyInit | undefined;
    let shouldSetJsonContentType = false;
    if (req.body !== undefined && method !== 'GET' && method !== 'HEAD') {
      if (typeof req.body === 'string') {
        preparedBody = req.body;
      } else {
        preparedBody = stringifyJsonStrict(
          req.body,
          'Integration request body',
          (m) => new ValdevraSecretError('INVALID_BODY', m)
        );
        shouldSetJsonContentType = true;
      }
    }

    const authType = req.authType ?? 'none';
    const integrationId = req.integrationId ?? 'api:external';
    const credKey = req.credentialKey ?? (authType === 'api-key' ? 'apiKey' : 'token');
    let secretValue: string | null = null;
    let activeAuthHeader: string | undefined;

    if (authType !== 'none') {
      secretValue = await resolveCredential(integrationId, credKey, {
        projectId: req.projectId,
        environment: req.environment,
        required: true,
        actorId: req.actorId,
        grantedPermissions: req.grantedPermissions,
      });
      if (secretValue) {
        if (CONTROL_CHAR_RE.test(secretValue)) {
          throw new ValdevraSecretError(
            'INVALID_HEADER',
            'Resolved integration credential contains illegal control characters'
          );
        }
        if (authType === 'bearer' || authType === 'oauth') {
          headers.authorization = `Bearer ${secretValue}`;
          activeAuthHeader = 'authorization';
        } else if (authType === 'api-key') {
          let appliedQuery = false;
          if (req.authQueryParam !== undefined) {
            if (typeof req.authQueryParam !== 'string' || CONTROL_CHAR_RE.test(req.authQueryParam)) {
              throw new ValdevraSecretError(
                'INVALID_HEADER',
                'Authentication query parameter contains illegal control characters'
              );
            }
            const cleanParam = req.authQueryParam.trim();
            if (cleanParam) {
              if (UNSAFE_KEYS.has(cleanParam.toLowerCase())) {
                throw new ValdevraSecretError(
                  'INVALID_HEADER',
                  `Invalid authentication query parameter "${cleanParam}"`
                );
              }
              parsedUrl.searchParams.set(cleanParam, secretValue);
              appliedQuery = true;
            }
          }
          if (!appliedQuery) {
            const headerName = normalizeAuthHeaderName(req.authHeaderName, 'x-api-key');
            setOwn(headers, headerName, secretValue);
            activeAuthHeader = headerName;
          }
        } else if (authType === 'custom-header') {
          const headerName = normalizeAuthHeaderName(req.authHeaderName, 'x-integration-key');
          setOwn(headers, headerName, secretValue);
          activeAuthHeader = headerName;
        }
      }
    }

    const init: RequestInit = { method, headers };
    if (preparedBody !== undefined) {
      if (shouldSetJsonContentType && !own.call(headers, 'content-type')) {
        headers['content-type'] = 'application/json';
      }
      init.body = preparedBody;
    }

    const timeoutMs = sanitizeFiniteInt(req.timeoutMs, 10_000, 100, 30_000);

    const safeFetch = createSafeFetch({
      fetchImpl: req.fetch ?? globalThis.fetch,
      allowedHosts: req.allowedHosts,
      allowHttp: req.allowHttp ?? false,
      allowPrivateIps: req.allowPrivateIps ?? false,
      timeoutMs,
      maxRedirects: 3,
      ...(activeAuthHeader ? { sensitiveRedirectHeaders: [activeAuthHeader] } : {}),
    });

    const encodedSecret = secretValue ? encodeURIComponent(secretValue) : '';
    const redact = (value: string): string => {
      let out = secretValue ? value.split(secretValue).join('[REDACTED]') : value;
      if (encodedSecret && encodedSecret !== secretValue) {
        out = out.split(encodedSecret).join('[REDACTED]');
      }
      return secretManager.redactText(out);
    };

    const started = performance.now();
    try {
      const response = await safeFetch(parsedUrl.toString(), init);
      const durationMs = Number((performance.now() - started).toFixed(2));
      const maxResponseBytes = sanitizeFiniteInt(
        req.maxResponseBytes,
        DEFAULT_MAX_INTEGRATION_RESPONSE_BYTES,
        1024,
        MAX_INTEGRATION_RESPONSE_BYTES
      );
      const rawText = await readBoundedResponseText(response, maxResponseBytes);
      const safeText = redact(rawText);
      const safeHeaders: Record<string, string> = {};
      response.headers.forEach((v, k) => {
        const lower = k.toLowerCase();
        if (
          UNSAFE_KEYS.has(lower) ||
          lower === 'set-cookie' ||
          lower === 'cookie' ||
          lower === 'authorization' ||
          lower === 'proxy-authorization' ||
          lower === 'x-api-key' ||
          (activeAuthHeader && lower === activeAuthHeader)
        ) {
          return;
        }
        setOwn(safeHeaders, lower, redact(v));
      });
      let bodyJson: unknown;
      if (safeHeaders['content-type']?.toLowerCase().includes('json')) {
        try {
          bodyJson = safeJsonParse(safeText);
        } catch {
          bodyJson = undefined;
        }
      }

      auditLog?.record({
        category: 'capability',
        action: 'integration:api-execute',
        outcome: response.ok ? 'allowed' : 'error',
        actorId: req.actorId,
        resource: `${parsedUrl.origin}${parsedUrl.pathname}`,
        metadata: { method, status: response.status, durationMs, authType },
      });

      return {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        url: `${parsedUrl.origin}${parsedUrl.pathname}`,
        durationMs,
        bodyText: safeText.slice(0, 16_384),
        ...(bodyJson !== undefined ? { bodyJson } : {}),
        headers: safeHeaders,
      };
    } catch (err) {
      if (err instanceof ValdevraSecretError) {
        throw err;
      }
      const rawMsg = formatErrorMessage(err);
      const redactedMsg = redact(rawMsg);
      if (err instanceof ValdevraSecurityError) {
        throw new ValdevraSecretError(
          'SSRF_BLOCKED',
          `Outbound API request rejected: ${redactedMsg}`
        );
      }
      throw new ValdevraSecretError('EXTERNAL_API_ERROR', `External API request failed: ${redactedMsg}`);
    }
  }

  function listStatuses(filter: {
    projectId?: string;
    environment?: IntegrationEnvironment;
    category?: IntegrationCategory;
  } = {}): IntegrationStatus[] {
    const safeFilter = isPlainObject(filter) ? filter : {};
    const { projectId, environment } = getScope(safeFilter.projectId, safeFilter.environment);
    const out: IntegrationStatus[] = [];
    for (const manifest of manifests.values()) {
      if (safeFilter.category && manifest.category !== safeFilter.category) continue;
      out.push(buildStatus(manifest, projectId, environment));
    }
    return out;
  }

  function getStatus(
    integrationId: string,
    scope: { projectId?: string; environment?: IntegrationEnvironment } = {}
  ): IntegrationStatus {
    const safeScope = isPlainObject(scope) ? scope : {};
    const manifest = requireManifest(integrationId);
    const { projectId, environment } = getScope(safeScope.projectId, safeScope.environment);
    return buildStatus(manifest, projectId, environment);
  }

  async function cleanup(): Promise<void> {
    const errors: unknown[] = [];
    try {
      for (const state of states.values()) {
        const manifest = manifests.get(state.integrationId);
        if (manifest?.cleanup) {
          try {
            await manifest.cleanup({
              integrationId: state.integrationId,
              projectId: state.projectId,
              environment: state.environment,
            });
          } catch (err) {
            errors.push(err);
          }
        }
      }
    } finally {
      states.clear();
      secretStore.clear();
      secretManager.invalidate();
      secretManager.clearKnownSecrets();
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(errors, `Integration registry cleanup failed for ${errors.length} hooks`);
    }
  }

  return {
    register,
    listDefinitions: () => Array.from(manifests.values()),
    listStatuses,
    getStatus,
    configure,
    rotateCredentials,
    revokeCredentials,
    setEnabled,
    resolveCredential,
    resolveRef,
    createApiKeyResolver,
    testConnection,
    executeExternalApi,
    getVaultStats: () => ({
      secretCount: secretStore.size(),
      provider: secretStore.name,
      registeredIntegrations: manifests.size,
      configuredScopes: states.size,
    }),
    cleanup,
  };
}

export type IntegrationRegistry = ReturnType<typeof createIntegrationRegistry>;
