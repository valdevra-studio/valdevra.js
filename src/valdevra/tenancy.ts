import { CONTROL_CHAR_GLOBAL_RE, CONTROL_CHAR_RE, UNSAFE_KEYS as UNSAFE_TENANT_KEYS } from './htmlInternals.ts';
import { isPlainObject as isPlainRecord, own, readHeaderCI, setOwn, toSafeString } from './runtimeInternals.ts';
import { createContextKey, type VwfContextKey } from './runtime.ts';
import type { NamedMiddleware, ValdevraRequest } from './middleware.ts';
import type { WhereFilter } from './repository.ts';

export type TenantStatus = 'active' | 'suspended' | 'provisioning';
export type TenantPlan = 'free' | 'pro' | 'enterprise';
export type TenantIsolationMode = 'shared-row' | 'schema-prefix' | 'isolated-store';
export type TenantResolutionStrategy = 'header' | 'subdomain' | 'path' | 'query';

export interface TenantQuotaConfig {
  maxRequestsPerMinute?: number;
  maxStorageBytes?: number;
  maxMembers?: number;
}

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  status: TenantStatus;
  plan: TenantPlan;
  isolationMode: TenantIsolationMode;
  allowedRegions: string[];
  quotas: TenantQuotaConfig;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface TenantResolution {
  tenant: TenantRecord;
  strategy: TenantResolutionStrategy;
  matchedValue: string;
  strippedPath?: string;
}

export const TenantContextKey: VwfContextKey<TenantResolution> = createContextKey<TenantResolution>('vwf:tenant');

export class ValdevraTenantError extends Error {
  readonly code:
    | 'TENANT_REQUIRED'
    | 'TENANT_NOT_FOUND'
    | 'TENANT_SUSPENDED'
    | 'TENANT_QUOTA_EXCEEDED'
    | 'INVALID_TENANT';
  readonly statusCode: number;

  constructor(
    code: ValdevraTenantError['code'],
    message: string,
    statusCode = 400
  ) {
    super(message);
    this.name = 'ValdevraTenantError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function normalizeTenantSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}


function sanitizeTenantMetadata(
  raw: Record<string, string | number | boolean> | undefined
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  for (const [k, v] of Object.entries(raw)) {
    if (UNSAFE_TENANT_KEYS.has(k)) continue;
    setOwn(clean, k, v);
  }
  return clean;
}

function cloneTenantRecord(record: TenantRecord): TenantRecord {
  return {
    ...record,
    allowedRegions: [...record.allowedRegions],
    quotas: { ...record.quotas },
    metadata: sanitizeTenantMetadata(record.metadata),
  };
}

export interface RegisterTenantInput {
  id?: string;
  slug: string;
  name: string;
  status?: TenantStatus;
  plan?: TenantPlan;
  isolationMode?: TenantIsolationMode;
  allowedRegions?: string[];
  quotas?: TenantQuotaConfig;
  metadata?: Record<string, string | number | boolean>;
}

export interface CreateTenantRegistryOptions {
  maxTenants?: number;
}

export function createTenantRegistry(
  initialTenants: RegisterTenantInput[] = [],
  options: CreateTenantRegistryOptions = {}
) {
  const safeOptions = isPlainRecord(options) ? (options as CreateTenantRegistryOptions) : {};
  const rawMaxTenants = safeOptions.maxTenants;
  const maxTenants =
    rawMaxTenants !== undefined && Number.isFinite(rawMaxTenants) ? Math.max(1, Math.floor(rawMaxTenants)) : 500;
  const byId = new Map<string, TenantRecord>();
  const slugToId = new Map<string, string>();
  const requestBuckets = new Map<string, { windowStartMs: number; count: number }>();
  const storageUsage = new Map<string, number>();

  function registerTenant(input: RegisterTenantInput): TenantRecord {
    if (!isPlainRecord(input)) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Tenant registration input must be an object', 400);
    }
    if (typeof input.slug !== 'string' || CONTROL_CHAR_RE.test(input.slug)) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Tenant slug contains invalid characters', 400);
    }
    if (typeof input.name !== 'string' || CONTROL_CHAR_RE.test(input.name)) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Tenant name contains invalid characters', 400);
    }
    const slug = normalizeTenantSlug(input.slug);
    if (!slug || slug.length < 2) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Tenant slug must contain at least 2 valid characters', 400);
    }
    if (input.id !== undefined && (typeof input.id !== 'string' || CONTROL_CHAR_RE.test(input.id))) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Tenant id contains invalid characters', 400);
    }
    const id = input.id?.trim() || `tnt_${slug.replace(/-/g, '_')}`;
    if (!id || /[\s/:\\]/.test(id)) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Tenant id contains invalid characters', 400);
    }
    const existingBySlug = slugToId.get(slug);
    if (existingBySlug && existingBySlug !== id) {
      throw new ValdevraTenantError('INVALID_TENANT', `Tenant slug "${slug}" is already registered`, 409);
    }
    if (!byId.has(id) && byId.size >= maxTenants) {
      throw new ValdevraTenantError(
        'TENANT_QUOTA_EXCEEDED',
        `Tenant registry capacity reached (maxTenants=${maxTenants})`,
        429
      );
    }

    const safeQuotas = isPlainRecord(input.quotas) ? (input.quotas as TenantQuotaConfig) : {};
    const normalizeQuota = (val: unknown, fallback: number): number =>
      typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : fallback;
    const record: TenantRecord = {
      id,
      slug,
      name: input.name.trim() || slug,
      status: input.status ?? 'active',
      plan: input.plan ?? 'pro',
      isolationMode: input.isolationMode ?? 'shared-row',
      allowedRegions: Array.isArray(input.allowedRegions)
        ? input.allowedRegions.filter((r): r is string => typeof r === 'string')
        : ['eu-west', 'us-east'],
      quotas: {
        maxRequestsPerMinute: normalizeQuota(safeQuotas.maxRequestsPerMinute, 600),
        maxStorageBytes: normalizeQuota(safeQuotas.maxStorageBytes, 50 * 1024 * 1024),
        maxMembers: normalizeQuota(safeQuotas.maxMembers, 25),
      },
      metadata: sanitizeTenantMetadata(input.metadata),
      createdAt: new Date().toISOString(),
    };

    const existingRecord = byId.get(id);
    if (existingRecord && existingRecord.slug !== slug && slugToId.get(existingRecord.slug) === id) {
      slugToId.delete(existingRecord.slug);
    }

    byId.set(id, record);
    slugToId.set(slug, id);
    return cloneTenantRecord(record);
  }

  function getTenantRecord(idOrSlug: string): TenantRecord | null {
    if (typeof idOrSlug !== 'string') return null;
    const key = idOrSlug.trim();
    if (!key) return null;
    const direct = byId.get(key);
    if (direct) return direct;
    const mapped = slugToId.get(normalizeTenantSlug(key));
    return mapped ? byId.get(mapped) ?? null : null;
  }

  function getTenant(idOrSlug: string): TenantRecord | null {
    const found = getTenantRecord(idOrSlug);
    return found ? cloneTenantRecord(found) : null;
  }

  function setStatus(idOrSlug: string, status: TenantStatus): TenantRecord {
    const tenant = getTenantRecord(idOrSlug);
    if (!tenant) {
      throw new ValdevraTenantError('TENANT_NOT_FOUND', `Tenant "${idOrSlug}" not found`, 404);
    }
    tenant.status = status;
    return cloneTenantRecord(tenant);
  }

  function checkAndConsumeRequestQuota(idOrSlug: string, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    limit: number;
  } {
    const tenant = getTenantRecord(idOrSlug);
    if (!tenant) {
      throw new ValdevraTenantError('TENANT_NOT_FOUND', `Tenant "${idOrSlug}" not found`, 404);
    }
    const rawLimit = tenant.quotas.maxRequestsPerMinute ?? 600;
    const limit = Number.isFinite(rawLimit) ? Math.max(0, Math.floor(rawLimit)) : 0;
    if (limit === 0) {
      return { allowed: false, remaining: 0, limit: 0 };
    }
    if (!Number.isFinite(nowMs)) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Request quota timestamp must be finite', 400);
    }
    const current = requestBuckets.get(tenant.id);
    if (!current || nowMs - current.windowStartMs >= 60_000) {
      requestBuckets.set(tenant.id, { windowStartMs: nowMs, count: 1 });
      return { allowed: true, remaining: Math.max(0, limit - 1), limit };
    }
    if (current.count >= limit) {
      return { allowed: false, remaining: 0, limit };
    }
    current.count += 1;
    return { allowed: true, remaining: Math.max(0, limit - current.count), limit };
  }

  function recordStorageDelta(idOrSlug: string, deltaBytes: number): number {
    if (!Number.isFinite(deltaBytes)) {
      throw new ValdevraTenantError('INVALID_TENANT', 'Storage deltaBytes must be a finite number', 400);
    }
    const tenant = getTenantRecord(idOrSlug);
    if (!tenant) {
      throw new ValdevraTenantError('TENANT_NOT_FOUND', `Tenant "${idOrSlug}" not found`, 404);
    }
    const prev = storageUsage.get(tenant.id) ?? 0;
    const next = Math.max(0, prev + deltaBytes);
    const maxBytes = tenant.quotas.maxStorageBytes;
    if (maxBytes !== undefined && (!Number.isFinite(maxBytes) || next > maxBytes)) {
      throw new ValdevraTenantError(
        'TENANT_QUOTA_EXCEEDED',
        `Tenant "${tenant.slug}" storage quota exceeded (${next}B > ${maxBytes}B)`,
        413
      );
    }
    storageUsage.set(tenant.id, next);
    return next;
  }

  function getUsage(idOrSlug: string): { requestsInWindow: number; storageBytes: number } {
    const tenant = getTenantRecord(idOrSlug);
    if (!tenant) return { requestsInWindow: 0, storageBytes: 0 };
    return {
      requestsInWindow: requestBuckets.get(tenant.id)?.count ?? 0,
      storageBytes: storageUsage.get(tenant.id) ?? 0,
    };
  }

  function listTenants(): TenantRecord[] {
    return Array.from(byId.values()).map(cloneTenantRecord);
  }

  if (Array.isArray(initialTenants)) {
    for (const seed of initialTenants) {
      registerTenant(seed);
    }
  }

  return {
    registerTenant,
    getTenant,
    suspendTenant: (idOrSlug: string) => setStatus(idOrSlug, 'suspended'),
    activateTenant: (idOrSlug: string) => setStatus(idOrSlug, 'active'),
    checkAndConsumeRequestQuota,
    recordStorageDelta,
    getUsage,
    listTenants,
  };
}

export type TenantRegistry = ReturnType<typeof createTenantRegistry>;

export interface ResolveTenantOptions {
  registry: TenantRegistry;
  strategies?: TenantResolutionStrategy[];
  headerName?: string;
  baseDomain?: string;
  pathPrefix?: string;
  queryParam?: string;
  allowSuspended?: boolean;
  /** Trust X-Forwarded-Host header for subdomain resolution (disabled by default to prevent header spoofing). */
  trustProxy?: boolean;
}

function getHeaderCaseInsensitive(headers: Record<string, string> | Headers | undefined, name: string): string | null {
  if (!headers) return null;
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.get(name);
  }
  return readHeaderCI(headers as Record<string, string>, name.toLowerCase()) ?? null;
}

export function resolveTenantFromRequest(
  req: Pick<ValdevraRequest, 'path' | 'headers' | 'query'> | Request,
  options: ResolveTenantOptions
): TenantResolution | null {
  if (!isPlainRecord(options) || !options.registry || typeof options.registry.getTenant !== 'function') {
    throw new ValdevraTenantError('INVALID_TENANT', 'resolveTenantFromRequest requires a valid registry', 400);
  }
  const strategies = Array.isArray(options.strategies)
    ? options.strategies
    : (['header', 'subdomain', 'path', 'query'] as TenantResolutionStrategy[]);
  const rawHeaderName = options.headerName ?? 'x-tenant-id';
  if (typeof rawHeaderName !== 'string' || CONTROL_CHAR_RE.test(rawHeaderName)) {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant header name contains invalid control characters', 400);
  }
  const headerName = rawHeaderName.toLowerCase();
  const rawPathPrefix = options.pathPrefix;
  if (rawPathPrefix !== undefined && (typeof rawPathPrefix !== 'string' || CONTROL_CHAR_RE.test(rawPathPrefix))) {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant pathPrefix contains invalid control characters', 400);
  }
  const pathPrefix = typeof rawPathPrefix === 'string' && rawPathPrefix.trim() ? rawPathPrefix : '/t/';
  const queryParam = options.queryParam ?? 'tenant';
  if (typeof queryParam !== 'string' || CONTROL_CHAR_RE.test(queryParam)) {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant query parameter name contains invalid control characters', 400);
  }

  const isWebRequest = typeof Request !== 'undefined' && req instanceof Request;
  let url: URL | null = null;
  if (isWebRequest) {
    try {
      url = new URL(req.url);
    } catch {
      throw new ValdevraTenantError('INVALID_TENANT', 'Malformed request URL for tenant resolution', 400);
    }
  }
  const rawPathname = url ? url.pathname : (req as Pick<ValdevraRequest, 'path'>)?.path;
  const pathname = typeof rawPathname === 'string' ? rawPathname : '';
  const headers = isWebRequest ? req.headers : (req as Pick<ValdevraRequest, 'headers'>)?.headers;
  const rawQueryMap = isWebRequest ? undefined : (req as Pick<ValdevraRequest, 'query'>)?.query;
  const queryMap = isPlainRecord(rawQueryMap) ? (rawQueryMap as Record<string, string>) : undefined;

  let candidate: string | null = null;
  let matchedStrategy: TenantResolutionStrategy | null = null;
  let strippedPath: string | undefined;

  for (const strategy of strategies) {
    if (strategy === 'header') {
      const val = getHeaderCaseInsensitive(headers, headerName);
      if (val && CONTROL_CHAR_RE.test(val)) {
        throw new ValdevraTenantError('INVALID_TENANT', 'Tenant header contains invalid control characters', 400);
      }
      if (val && val.trim()) {
        candidate = val.trim();
        matchedStrategy = 'header';
        break;
      }
    } else if (strategy === 'subdomain') {
      const hostRaw =
        (options.trustProxy ? getHeaderCaseInsensitive(headers, 'x-forwarded-host') : null) ??
        getHeaderCaseInsensitive(headers, 'host') ??
        url?.hostname ??
        '';
      if (hostRaw && CONTROL_CHAR_RE.test(hostRaw)) {
        throw new ValdevraTenantError('INVALID_TENANT', 'Tenant host header contains invalid control characters', 400);
      }
      const firstHost = hostRaw.split(',')[0]?.trim().toLowerCase() ?? '';
      const hostname = (
        firstHost.startsWith('[')
          ? firstHost.replace(/\]:\d+$/, ']')
          : firstHost.split(':')[0] ?? ''
      ).replace(/\.+$/, '');
      if (typeof options.baseDomain === 'string' && options.baseDomain) {
        const suffix = `.${options.baseDomain.toLowerCase().replace(/\.+$/, '')}`;
        if (hostname.endsWith(suffix) && hostname.length > suffix.length) {
          const sub = hostname.slice(0, hostname.length - suffix.length);
          if (sub && !sub.includes('.') && sub !== 'www' && sub !== 'api') {
            candidate = sub;
            matchedStrategy = 'subdomain';
            break;
          }
        }
      } else {
        const parts = hostname.split('.');
        if (parts.length >= 3 && parts[0] !== 'www' && parts[0] !== 'api' && parts[0] !== 'localhost') {
          candidate = parts[0];
          matchedStrategy = 'subdomain';
          break;
        }
      }
    } else if (strategy === 'path') {
      const hasPrefixBoundary =
        pathPrefix.endsWith('/') ||
        pathname.length === pathPrefix.length ||
        pathname[pathPrefix.length] === '/';
      if (pathname.startsWith(pathPrefix) && hasPrefixBoundary) {
        const rawRest = pathname.slice(pathPrefix.length);
        const rest = rawRest.startsWith('/') ? rawRest.slice(1) : rawRest;
        const slashIdx = rest.indexOf('/');
        const slug = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
        if (slug) {
          try {
            candidate = decodeURIComponent(slug);
          } catch {
            throw new ValdevraTenantError('INVALID_TENANT', 'Malformed tenant identifier in request path', 400);
          }
          matchedStrategy = 'path';
          strippedPath = slashIdx === -1 ? '/' : rest.slice(slashIdx) || '/';
          break;
        }
      }
    } else if (strategy === 'query') {
      const qValRaw = url
        ? url.searchParams.get(queryParam)
        : queryMap && own.call(queryMap, queryParam)
        ? queryMap[queryParam]
        : null;
      const qVal = typeof qValRaw === 'string' ? qValRaw : null;
      if (qVal && CONTROL_CHAR_RE.test(qVal)) {
        throw new ValdevraTenantError('INVALID_TENANT', 'Tenant query parameter contains invalid control characters', 400);
      }
      if (qVal && qVal.trim()) {
        candidate = qVal.trim();
        matchedStrategy = 'query';
        break;
      }
    }
  }

  if (!candidate || !matchedStrategy) return null;
  if (CONTROL_CHAR_RE.test(candidate)) {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant identifier contains invalid control characters', 400);
  }
  const tenant = options.registry.getTenant(candidate);
  if (!tenant) {
    throw new ValdevraTenantError('TENANT_NOT_FOUND', `Tenant "${candidate}" is not registered`, 404);
  }
  if (!options.allowSuspended && tenant.status === 'suspended') {
    throw new ValdevraTenantError('TENANT_SUSPENDED', `Tenant "${tenant.slug}" is currently suspended`, 403);
  }

  return {
    tenant,
    strategy: matchedStrategy,
    matchedValue: candidate,
    ...(strippedPath !== undefined ? { strippedPath } : {}),
  };
}

export interface TenantMiddlewareOptions extends ResolveTenantOptions {
  required?: boolean;
  enforceRateLimit?: boolean;
}

export function tenantMiddleware(options: TenantMiddlewareOptions): NamedMiddleware {
  if (!isPlainRecord(options)) {
    throw new ValdevraTenantError('INVALID_TENANT', 'tenantMiddleware requires an options object', 400);
  }
  const required = options.required ?? true;
  const enforceRateLimit = options.enforceRateLimit ?? true;

  return {
    name: 'tenantIsolation',
    async handler(ctx, next) {
      let resolution: TenantResolution | null = null;
      try {
        resolution = resolveTenantFromRequest(ctx.req, options);
      } catch (err) {
        if (err instanceof ValdevraTenantError) {
          ctx.res.status = err.statusCode;
          ctx.res.body = { error: err.message, code: err.code };
          return;
        }
        throw err;
      }

      if (!resolution) {
        if (required) {
          ctx.res.status = 400;
          ctx.res.body = { error: 'Tenant identifier missing', code: 'TENANT_REQUIRED' };
          return;
        }
        await next();
        return;
      }

      if (enforceRateLimit) {
        const quota = options.registry.checkAndConsumeRequestQuota(resolution.tenant.id);
        ctx.res.headers['x-valdevra-tenant-remaining'] = String(quota.remaining);
        if (!quota.allowed) {
          ctx.res.status = 429;
          ctx.res.body = {
            error: `Tenant "${resolution.tenant.slug}" rate limit exceeded (${quota.limit}/min)`,
            code: 'TENANT_QUOTA_EXCEEDED',
          };
          return;
        }
      }

      ctx.state.tenant = resolution.tenant;
      ctx.state.tenantId = resolution.tenant.id;
      ctx.state.tenantResolution = resolution;
      ctx.res.headers['x-valdevra-tenant'] = resolution.tenant.id.replace(CONTROL_CHAR_GLOBAL_RE, '');
      ctx.res.headers['x-valdevra-tenant-isolation'] = resolution.tenant.isolationMode.replace(CONTROL_CHAR_GLOBAL_RE, '');

      await next();
    },
  };
}

export function scopeWhereByTenant<TRecord extends Record<string, unknown>>(
  tenantId: string,
  where?: WhereFilter<TRecord>,
  tenantField: keyof TRecord & string = 'tenantId' as keyof TRecord & string
): WhereFilter<TRecord> {
  if (typeof tenantId !== 'string') {
    throw new ValdevraTenantError('INVALID_TENANT', 'Cannot scope repository query without a non-empty tenantId', 400);
  }
  const cleanTenant = tenantId.trim();
  if (!cleanTenant || CONTROL_CHAR_RE.test(tenantId)) {
    throw new ValdevraTenantError('INVALID_TENANT', 'Cannot scope repository query without a non-empty tenantId', 400);
  }
  if (typeof tenantField !== 'string' || !tenantField.trim() || UNSAFE_TENANT_KEYS.has(tenantField)) {
    throw new ValdevraTenantError('INVALID_TENANT', `Unsafe tenant field "${toSafeString(tenantField)}"`, 400);
  }
  const scoped: Record<string, unknown> = {};
  if (where && typeof where === 'object' && !Array.isArray(where)) {
    for (const [k, v] of Object.entries(where as Record<string, unknown>)) {
      if (UNSAFE_TENANT_KEYS.has(k)) continue;
      setOwn(scoped, k, v);
    }
  }
  setOwn(scoped, tenantField, cleanTenant);
  return scoped as WhereFilter<TRecord>;
}

export function scopeArtifactKeyForTenant(tenantId: string, artifactKey: string): string {
  if (typeof tenantId !== 'string' || typeof artifactKey !== 'string') {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant ID and artifact key must be valid and non-empty', 400);
  }
  const rawTenant = tenantId.trim();
  const rawKey = artifactKey.trim();
  if (
    !rawTenant ||
    !rawKey ||
    CONTROL_CHAR_RE.test(tenantId) ||
    CONTROL_CHAR_RE.test(artifactKey) ||
    /[\x00-\x1f\x7f\\]/.test(rawTenant) ||
    /[\x00-\x1f\x7f\\]/.test(rawKey) ||
    /%(?:00|2e|2f|5c)/i.test(rawTenant) ||
    /%(?:00|2e|2f|5c)/i.test(rawKey)
  ) {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant ID and artifact key must be valid and non-empty', 400);
  }
  let decodedKey = rawKey;
  let converged = false;
  for (let pass = 0; pass < 8; pass++) {
    let next: string;
    try {
      next = decodeURIComponent(decodedKey);
    } catch {
      throw new ValdevraTenantError('INVALID_TENANT', `Malformed percent-encoding in artifact key "${artifactKey}"`, 400);
    }
    if (next === decodedKey) {
      converged = true;
      break;
    }
    decodedKey = next;
  }
  if (!converged || /[\x00-\x1f\x7f\\]/.test(decodedKey)) {
    throw new ValdevraTenantError('INVALID_TENANT', `Unsafe artifact key "${artifactKey}"`, 400);
  }
  const cleanTenant = rawTenant.replace(/^\/+|\/+$/g, '');
  if (!cleanTenant || cleanTenant.includes('/') || cleanTenant === '.' || cleanTenant === '..') {
    throw new ValdevraTenantError('INVALID_TENANT', `Invalid tenant identifier "${tenantId}"`, 400);
  }
  const keySegments = decodedKey.replace(/^\/+/, '').split('/').filter(Boolean);
  if (keySegments.length === 0 || keySegments.some((seg) => seg === '.' || seg === '..')) {
    throw new ValdevraTenantError('INVALID_TENANT', `Unsafe artifact key "${artifactKey}"`, 400);
  }
  const cleanKey = keySegments.join('/');
  if (cleanKey.startsWith(`tenants/${cleanTenant}/`)) return cleanKey;
  return `tenants/${cleanTenant}/${cleanKey}`;
}

export function scopeCacheKeyForTenant(tenantId: string, cacheKey: string): string {
  if (typeof tenantId !== 'string' || typeof cacheKey !== 'string') {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant ID and cache key must be valid and non-empty', 400);
  }
  const cleanTenant = tenantId.trim();
  const cleanKey = cacheKey.trim();
  if (
    !cleanTenant ||
    !cleanKey ||
    CONTROL_CHAR_RE.test(tenantId) ||
    CONTROL_CHAR_RE.test(cacheKey) ||
    /[\x00-\x1f\x7f\s:]/.test(cleanTenant)
  ) {
    throw new ValdevraTenantError('INVALID_TENANT', 'Tenant ID and cache key must be valid and non-empty', 400);
  }
  return `tenant:${cleanTenant}:${cleanKey}`;
}

export function getTenantSchemaPrefix(tenantSlug: string): string {
  if (typeof tenantSlug !== 'string') {
    throw new ValdevraTenantError('INVALID_TENANT', `Invalid tenant schema slug "${toSafeString(tenantSlug)}"`, 400);
  }
  const clean = normalizeTenantSlug(tenantSlug).replace(/-/g, '_');
  if (!clean || !/^[a-z0-9_]+$/.test(clean)) {
    throw new ValdevraTenantError('INVALID_TENANT', `Invalid tenant schema slug "${tenantSlug}"`, 400);
  }
  return `tenant_${clean}`;
}
