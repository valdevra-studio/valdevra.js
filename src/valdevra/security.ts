export class ValdevraSecurityError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'ValdevraSecurityError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const hasOwn = Object.prototype.hasOwnProperty;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function constantTimeEqual(a: string | Uint8Array, b: string | Uint8Array): boolean {
  const bytesA = typeof a === 'string' ? textEncoder.encode(a) : a;
  const bytesB = typeof b === 'string' ? textEncoder.encode(b) : b;
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    const ba = i < bytesA.length ? bytesA[i] : 0;
    const bb = i < bytesB.length ? bytesB[i] : 0;
    diff |= ba ^ bb;
  }
  return diff === 0;
}

const MAX_TIMEOUT_MS = 2_147_483_647;

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  const num = value !== undefined && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.max(min, Math.min(max, num));
}

function clampFinite(value: number | undefined, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const num = value !== undefined && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, num));
}

function randomTokenHex(byteLength = 16): string {
  const buf = new Uint8Array(clampInt(byteLength, 16, 8, 64));
  globalThis.crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

async function importHmacKey(secret: string, algorithm: 'SHA-256' | 'SHA-512' = 'SHA-256'): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: { name: algorithm } },
    false,
    ['sign', 'verify']
  );
}

async function hmacSignBytes(
  secret: string,
  payload: string | Uint8Array,
  algorithm: 'SHA-256' | 'SHA-512' = 'SHA-256'
): Promise<Uint8Array> {
  const key = await importHmacKey(secret, algorithm);
  const rawBytes = typeof payload === 'string' ? textEncoder.encode(payload) : payload;
  const copy = new Uint8Array(rawBytes.byteLength);
  copy.set(rawBytes);
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, copy);
  return new Uint8Array(sig);
}

export function generateCspNonce(byteLength = 16): string {
  const safeBytes = clampInt(byteLength, 16, 12, 64);
  const buf = new Uint8Array(safeBytes);
  globalThis.crypto.getRandomValues(buf);
  return bytesToBase64(buf);
}

export interface CspDirectives {
  defaultSrc?: string[];
  scriptSrc?: string[];
  styleSrc?: string[];
  imgSrc?: string[];
  fontSrc?: string[];
  connectSrc?: string[];
  mediaSrc?: string[];
  frameSrc?: string[];
  objectSrc?: string[];
  frameAncestors?: string[];
  baseUri?: string[];
  formAction?: string[];
  workerSrc?: string[];
  manifestSrc?: string[];
  reportUri?: string[];
  reportTo?: string[];
  upgradeInsecureRequests?: boolean;
  blockAllMixedContent?: boolean;
  [directive: string]: string[] | boolean | undefined;
}

function toKebabCase(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function sanitizeCspToken(token: string): string {
  if (/[\r\n;\x00]/.test(token)) {
    throw new ValdevraSecurityError(
      'CSP_INJECTION',
      `Invalid CSP directive token containing control or delimiter characters: "${token}"`,
      400
    );
  }
  return token.trim();
}

function sanitizeHeaderValue(name: string, value: string): string {
  if (/[\r\n\x00]/.test(value)) {
    throw new ValdevraSecurityError(
      'HEADER_INJECTION',
      `Header "${name}" contains illegal CR/LF or null-byte characters`,
      400
    );
  }
  return value.trim();
}

export function buildCspHeader(directives: CspDirectives = {}, nonce?: string): string {
  const merged: CspDirectives = {
    defaultSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
    ...directives,
  };

  if (nonce) {
    const cleanNonce = sanitizeCspToken(nonce);
    const baseScripts = merged.scriptSrc ?? ["'self'"];
    if (!baseScripts.includes(`'nonce-${cleanNonce}'`)) {
      merged.scriptSrc = [...baseScripts, `'nonce-${cleanNonce}'`];
    }
  }

  const parts: string[] = [];
  for (const [rawKey, rawVal] of Object.entries(merged)) {
    if (rawVal === undefined || rawVal === false) continue;
    const directiveName = sanitizeCspToken(toKebabCase(rawKey));
    if (rawVal === true) {
      parts.push(directiveName);
      continue;
    }
    if (!Array.isArray(rawVal) || rawVal.length === 0) continue;
    const tokens = rawVal.map((t) => sanitizeCspToken(t)).filter(Boolean);
    if (tokens.length > 0) {
      parts.push(`${directiveName} ${tokens.join(' ')}`);
    }
  }
  return parts.join('; ');
}

export interface HstsOptions {
  maxAgeSec?: number;
  includeSubDomains?: boolean;
  preload?: boolean;
}

export interface SecurityHeadersConfig {
  contentSecurityPolicy?:
    | string
    | false
    | { directives: CspDirectives; nonce?: string; reportOnly?: boolean };
  frameOptions?: 'DENY' | 'SAMEORIGIN' | false;
  referrerPolicy?: string | false;
  strictTransportSecurity?: string | false | HstsOptions;
  permissionsPolicy?: string | false | Record<string, readonly string[]>;
  crossOriginOpenerPolicy?: 'same-origin' | 'same-origin-allow-popups' | 'unsafe-none' | false;
  crossOriginEmbedderPolicy?: 'require-corp' | 'credentialless' | 'unsafe-none' | false;
  crossOriginResourcePolicy?: 'same-origin' | 'same-site' | 'cross-origin' | false;
  dnsPrefetchControl?: 'off' | 'on' | false;
  originAgentCluster?: boolean;
  permittedCrossDomainPolicies?: 'none' | 'master-only' | 'by-content-type' | 'all' | false;
}

export function buildSecurityHeaders(config: SecurityHeadersConfig = {}): Record<string, string> {
  const headers: Record<string, string> = {
    'x-content-type-options': 'nosniff',
  };

  if (config.frameOptions !== false) {
    headers['x-frame-options'] = config.frameOptions ?? 'DENY';
  }
  if (config.referrerPolicy !== false) {
    headers['referrer-policy'] = sanitizeHeaderValue(
      'referrer-policy',
      config.referrerPolicy ?? 'strict-origin-when-cross-origin'
    );
  }
  if (config.contentSecurityPolicy) {
    if (typeof config.contentSecurityPolicy === 'string') {
      headers['content-security-policy'] = sanitizeHeaderValue(
        'content-security-policy',
        config.contentSecurityPolicy
      );
    } else {
      const headerName = config.contentSecurityPolicy.reportOnly
        ? 'content-security-policy-report-only'
        : 'content-security-policy';
      headers[headerName] = buildCspHeader(
        config.contentSecurityPolicy.directives,
        config.contentSecurityPolicy.nonce
      );
    }
  }
  if (config.strictTransportSecurity) {
    if (typeof config.strictTransportSecurity === 'string') {
      headers['strict-transport-security'] = sanitizeHeaderValue(
        'strict-transport-security',
        config.strictTransportSecurity
      );
    } else {
      const maxAge = clampInt(config.strictTransportSecurity.maxAgeSec, 31_536_000, 0, Number.MAX_SAFE_INTEGER);
      const parts = [`max-age=${maxAge}`];
      if (config.strictTransportSecurity.includeSubDomains !== false) {
        parts.push('includeSubDomains');
      }
      if (config.strictTransportSecurity.preload) {
        parts.push('preload');
      }
      headers['strict-transport-security'] = parts.join('; ');
    }
  }
  if (config.permissionsPolicy) {
    if (typeof config.permissionsPolicy === 'string') {
      headers['permissions-policy'] = sanitizeHeaderValue(
        'permissions-policy',
        config.permissionsPolicy
      );
    } else {
      const directives: string[] = [];
      for (const [feature, allowlist] of Object.entries(config.permissionsPolicy)) {
        const cleanFeature = sanitizeCspToken(feature);
        const listStr = allowlist
          .map((a) => {
            if (a === 'self') return 'self';
            const clean = sanitizeCspToken(a);
            if (clean.includes('"')) {
              throw new ValdevraSecurityError('HEADER_INJECTION', 'Quote in Permissions-Policy token', 400);
            }
            return `"${clean}"`;
          })
          .join(' ');
        directives.push(`${cleanFeature}=(${listStr})`);
      }
      if (directives.length > 0) {
        headers['permissions-policy'] = directives.join(', ');
      }
    }
  }
  if (config.crossOriginOpenerPolicy) {
    headers['cross-origin-opener-policy'] = config.crossOriginOpenerPolicy;
  }
  if (config.crossOriginEmbedderPolicy) {
    headers['cross-origin-embedder-policy'] = config.crossOriginEmbedderPolicy;
  }
  if (config.crossOriginResourcePolicy) {
    headers['cross-origin-resource-policy'] = config.crossOriginResourcePolicy;
  }
  if (config.dnsPrefetchControl !== undefined && config.dnsPrefetchControl !== false) {
    headers['x-dns-prefetch-control'] = config.dnsPrefetchControl;
  }
  if (config.originAgentCluster) {
    headers['origin-agent-cluster'] = '?1';
  }
  if (config.permittedCrossDomainPolicies) {
    headers['x-permitted-cross-domain-policies'] = config.permittedCrossDomainPolicies;
  }

  return headers;
}

function decodePathFully(input: string): string {
  let current = input;
  const maxPasses = 8;
  let converged = false;
  for (let i = 0; i < maxPasses; i++) {
    if (/%00/i.test(current) || /[\x00-\x1f\x7f]/.test(current)) {
      throw new ValdevraSecurityError('PATH_NULL_BYTE', 'Path contains control or null-byte characters', 400);
    }
    try {
      const next = decodeURIComponent(current);
      if (next === current) {
        converged = true;
        break;
      }
      current = next;
    } catch {
      throw new ValdevraSecurityError('PATH_MALFORMED_ENCODING', 'Malformed URL encoding in path', 400);
    }
  }
  if (!converged) {
    throw new ValdevraSecurityError('PATH_MALFORMED_ENCODING', 'Max encoding depth exceeded', 400);
  }
  if (/[\x00-\x1f\x7f]/.test(current)) {
    throw new ValdevraSecurityError('PATH_NULL_BYTE', 'Path contains control or null-byte characters', 400);
  }
  return current;
}

export interface SafePathResolution {
  safeRelativePath: string;
  resolvedPath: string;
}

export function resolveSafePath(rootDir: string, untrustedPath: string): SafePathResolution {
  if (!rootDir || !rootDir.trim()) {
    throw new ValdevraSecurityError('PATH_INVALID_ROOT', 'Root directory must not be empty', 400);
  }
  if (typeof untrustedPath !== 'string' || !untrustedPath.trim()) {
    throw new ValdevraSecurityError('PATH_EMPTY', 'Target path must not be empty', 400);
  }

  const decoded = decodePathFully(untrustedPath).replace(/\\/g, '/');

  if (/^[a-zA-Z]:/.test(decoded) || decoded.startsWith('//') || decoded.startsWith('/')) {
    throw new ValdevraSecurityError(
      'PATH_TRAVERSAL',
      `Absolute, UNC, or drive-qualified path is forbidden: "${untrustedPath}"`,
      400
    );
  }

  const normalizedRootRaw = rootDir.replace(/\\/g, '/').replace(/\/+$/g, '');
  const rootLeadingSlash = normalizedRootRaw.startsWith('/');
  const rootParts = normalizedRootRaw.split('/').filter((s) => s.length > 0 && s !== '.');
  const combined: string[] = [];

  for (const seg of decoded.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (combined.length === 0) {
        throw new ValdevraSecurityError(
          'PATH_TRAVERSAL',
          `Path traversal escapes root directory: "${untrustedPath}"`,
          403
        );
      }
      combined.pop();
      continue;
    }
    combined.push(seg);
  }

  if (combined.length === 0) {
    throw new ValdevraSecurityError(
      'PATH_EMPTY',
      `Path resolves directly to root directory rather than a child file: "${untrustedPath}"`,
      400
    );
  }

  const safeRelativePath = combined.join('/');
  const basePrefix = rootLeadingSlash ? `/${rootParts.join('/')}` : rootParts.join('/');
  const resolvedPath = basePrefix ? `${basePrefix}/${safeRelativePath}` : safeRelativePath;
  return { safeRelativePath, resolvedPath };
}

export interface OutboundUrlPolicy {
  allowedHosts?: string[];
  blockedHosts?: string[];
  allowHttp?: boolean;
  allowPrivateIps?: boolean;
  allowedPorts?: number[];
  resolveDns?: (hostname: string) => Promise<string[]>;
}

export interface OutboundUrlValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  hostname?: string;
  resolvedIps?: string[];
  code?:
    | 'INVALID_URL'
    | 'CREDENTIALS_FORBIDDEN'
    | 'PROTOCOL_BLOCKED'
    | 'PORT_BLOCKED'
    | 'PRIVATE_NETWORK_BLOCKED'
    | 'HOST_NOT_ALLOWED';
  reason?: string;
}

function parseIpv4Octets(host: string): [number, number, number, number] | null {
  if (/^\d+$/.test(host)) {
    const n = Number(host);
    if (Number.isInteger(n) && n >= 0 && n <= 0xffffffff) {
      return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    }
    return null;
  }
  if (/^0x[0-9a-f]+$/i.test(host)) {
    const n = Number.parseInt(host, 16);
    if (Number.isInteger(n) && n >= 0 && n <= 0xffffffff) {
      return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    }
    return null;
  }
  const parts = host.split('.');
  if (parts.length < 2 || parts.length > 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^(?:0x[0-9a-f]+|0[0-7]*|\d+)$/i.test(part)) return null;
    const val = /^0x/i.test(part)
      ? Number.parseInt(part, 16)
      : part.length > 1 && part.startsWith('0')
      ? Number.parseInt(part, 8)
      : Number.parseInt(part, 10);
    if (!Number.isInteger(val) || val < 0) return null;
    nums.push(val);
  }
  if (parts.length === 2) {
    if (nums[0] > 255 || nums[1] > 0xffffff) return null;
    return [nums[0], (nums[1] >>> 16) & 255, (nums[1] >>> 8) & 255, nums[1] & 255];
  }
  if (parts.length === 3) {
    if (nums[0] > 255 || nums[1] > 255 || nums[2] > 0xffff) return null;
    return [nums[0], nums[1], (nums[2] >>> 8) & 255, nums[2] & 255];
  }
  if (nums.some((n) => n > 255)) return null;
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isPrivateOrReservedIpv4(octets: [number, number, number, number]): boolean {
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 cloud metadata & link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT + Alibaba metadata 100.100.100.200
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF protocol / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function expandIpv6Hextets(rawHost: string): number[] | null {
  const zoneIdx = rawHost.indexOf('%');
  const host = zoneIdx >= 0 ? rawHost.slice(0, zoneIdx) : rawHost;
  let normalized = host;

  // Handle trailing dotted IPv4 embedded in IPv6 (e.g., ::ffff:127.0.0.1 or ::127.0.0.1)
  const lastColon = host.lastIndexOf(':');
  const tail = lastColon >= 0 ? host.slice(lastColon + 1) : '';
  if (tail.includes('.')) {
    const v4 = parseIpv4Octets(tail);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    normalized = `${host.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const dblParts = normalized.split('::');
  if (dblParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const groups = side.split(':');
    const out: number[] = [];
    for (const g of groups) {
      if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
      out.push(Number.parseInt(g, 16));
    }
    return out;
  };

  if (dblParts.length === 1) {
    const parts = parseSide(dblParts[0]);
    return parts && parts.length === 8 ? parts : null;
  }

  const left = parseSide(dblParts[0]);
  const right = parseSide(dblParts[1]);
  if (!left || !right || left.length + right.length >= 8) return null;
  const missing = 8 - left.length - right.length;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateOrReservedHostname(rawHostname: string): boolean {
  const withoutZone = rawHostname.split('%')[0] ?? rawHostname;
  const host = withoutZone.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.localdomain') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === 'metadata'
  ) {
    return true;
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    return isPrivateOrReservedIpv4(ipv4);
  }

  if (host.includes(':')) {
    const h = expandIpv6Hextets(host);
    if (!h) return true; // Fail closed on malformed IPv6 literal
    const isAllZeroExceptLast = h.slice(0, 7).every((x) => x === 0);
    if (isAllZeroExceptLast && (h[7] === 0 || h[7] === 1)) return true; // :: / ::1
    // IPv4-mapped (::ffff:a.b.c.d) or IPv4-compatible (::a.b.c.d)
    if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && (h[5] === 0xffff || h[5] === 0)) {
      const octets: [number, number, number, number] = [
        (h[6] >>> 8) & 255,
        h[6] & 255,
        (h[7] >>> 8) & 255,
        h[7] & 255,
      ];
      if (isPrivateOrReservedIpv4(octets)) return true;
    }
    // NAT64 well-known prefix 64:ff9b::/96 -> embedded IPv4 in h[6..7]
    if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
      const octets: [number, number, number, number] = [
        (h[6] >>> 8) & 255,
        h[6] & 255,
        (h[7] >>> 8) & 255,
        h[7] & 255,
      ];
      if (isPrivateOrReservedIpv4(octets)) return true;
    }
    // 6to4 2002::/16 -> embedded IPv4 in h[1..2]
    if (h[0] === 0x2002) {
      const octets: [number, number, number, number] = [
        (h[1] >>> 8) & 255,
        h[1] & 255,
        (h[2] >>> 8) & 255,
        h[2] & 255,
      ];
      if (isPrivateOrReservedIpv4(octets)) return true;
    }
    // Discard-only 100::/64
    if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
    // Teredo 2001:0::/32
    if (h[0] === 0x2001 && h[1] === 0) return true;
    // Documentation 2001:db8::/32
    if (h[0] === 0x2001 && h[1] === 0x0db8) return true;
    if ((h[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA (incl. AWS IMDSv2 fd00:ec2::254)
    if ((h[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((h[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  }

  return false;
}

function matchesHostPattern(hostname: string, pattern: string): boolean {
  const h = hostname.toLowerCase().replace(/\.+$/g, '');
  const p = pattern.trim().toLowerCase().replace(/\.+$/g, '');
  if (!p) return false;
  if (p.startsWith('*.')) {
    const suffix = p.slice(1);
    return h.endsWith(suffix) && h.length > suffix.length;
  }
  return h === p;
}

export function validateOutboundUrl(
  rawUrl: string,
  policy: OutboundUrlPolicy = {}
): OutboundUrlValidationResult {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed || /[\x00-\x1f\x7f\\]/.test(trimmed)) {
    return {
      ok: false,
      code: 'INVALID_URL',
      reason: 'Outbound URL is empty or contains illegal control/backslash characters',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, code: 'INVALID_URL', reason: 'Malformed outbound URL' };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'CREDENTIALS_FORBIDDEN',
      reason: 'Embedded userinfo credentials are not permitted in outbound URLs',
    };
  }

  const protocol = parsed.protocol.toLowerCase();
  const allowHttp = policy.allowHttp ?? false;
  if (protocol !== 'https:' && !(allowHttp && protocol === 'http:')) {
    return {
      ok: false,
      code: 'PROTOCOL_BLOCKED',
      reason: `Protocol "${protocol}" is blocked (HTTPS required)`,
    };
  }

  const effectivePort = parsed.port
    ? Number(parsed.port)
    : protocol === 'https:'
    ? 443
    : 80;
  if (policy.allowedPorts && policy.allowedPorts.length > 0 && !policy.allowedPorts.includes(effectivePort)) {
    return {
      ok: false,
      code: 'PORT_BLOCKED',
      reason: `Port ${effectivePort} is not in allowedPorts`,
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/g, '');
  if (!policy.allowPrivateIps && isPrivateOrReservedHostname(hostname)) {
    return {
      ok: false,
      hostname,
      code: 'PRIVATE_NETWORK_BLOCKED',
      reason: `Outbound access to private, loopback, or metadata host "${hostname}" is blocked (SSRF protection)`,
    };
  }

  if (policy.blockedHosts?.some((pat) => matchesHostPattern(hostname, pat))) {
    return {
      ok: false,
      hostname,
      code: 'HOST_NOT_ALLOWED',
      reason: `Host "${hostname}" is explicitly denied by blockedHosts`,
    };
  }

  if (policy.allowedHosts && policy.allowedHosts.length > 0) {
    const allowed = policy.allowedHosts.some((pat) => matchesHostPattern(hostname, pat));
    if (!allowed) {
      return {
        ok: false,
        hostname,
        code: 'HOST_NOT_ALLOWED',
        reason: `Host "${hostname}" is not in allowedHosts allowlist`,
      };
    }
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

export async function validateOutboundUrlAsync(
  rawUrl: string,
  policy: OutboundUrlPolicy = {}
): Promise<OutboundUrlValidationResult> {
  const syncResult = validateOutboundUrl(rawUrl, policy);
  if (!syncResult.ok || !syncResult.hostname) {
    return syncResult;
  }

  const cleanHost = syncResult.hostname.replace(/^\[|\]$/g, '');
  const isLiteralIp = Boolean(parseIpv4Octets(cleanHost)) || cleanHost.includes(':');
  if (policy.resolveDns && !isLiteralIp && !policy.allowPrivateIps) {
    let resolvedIps: string[] = [];
    try {
      resolvedIps = await policy.resolveDns(cleanHost);
    } catch {
      return {
        ok: false,
        hostname: syncResult.hostname,
        code: 'PRIVATE_NETWORK_BLOCKED',
        reason: `DNS lookup failed for outbound host "${cleanHost}" (fail-closed SSRF guard)`,
      };
    }
    if (!Array.isArray(resolvedIps) || resolvedIps.length === 0) {
      return {
        ok: false,
        hostname: syncResult.hostname,
        code: 'PRIVATE_NETWORK_BLOCKED',
        reason: `DNS resolution returned zero addresses for "${cleanHost}"`,
      };
    }
    for (const ip of resolvedIps) {
      if (isPrivateOrReservedHostname(ip)) {
        return {
          ok: false,
          hostname: syncResult.hostname,
          resolvedIps,
          code: 'PRIVATE_NETWORK_BLOCKED',
          reason: `DNS resolution for "${cleanHost}" returned private or reserved IP "${ip}" (DNS rebinding SSRF blocked)`,
        };
      }
    }
    return {
      ...syncResult,
      resolvedIps,
    };
  }

  return syncResult;
}

export interface SafeFetchOptions extends OutboundUrlPolicy {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRedirects?: number;
}

function stripSensitiveRedirectHeaders(headersInit: HeadersInit | undefined): Headers | undefined {
  if (!headersInit) return undefined;
  const next = new Headers(headersInit);
  next.delete('authorization');
  next.delete('proxy-authorization');
  next.delete('cookie');
  return next;
}

export function createSafeFetch(options: SafeFetchOptions = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const maxRedirects = clampInt(options.maxRedirects, 3, 0, 5);

  return async function safeFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
    let currentUrl = typeof input === 'string' ? input : input.toString();
    let initialOrigin: string | null = null;
    let currentInit: RequestInit = { ...init };

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const check = options.resolveDns
        ? await validateOutboundUrlAsync(currentUrl, options)
        : validateOutboundUrl(currentUrl, options);
      if (!check.ok || !check.normalizedUrl) {
        throw new ValdevraSecurityError(
          check.code ?? 'SSRF_BLOCKED',
          check.reason ?? 'Outbound URL rejected',
          403
        );
      }

      const targetOrigin = new URL(check.normalizedUrl).origin;
      if (initialOrigin === null) {
        initialOrigin = targetOrigin;
      } else if (targetOrigin !== initialOrigin) {
        const stripped = stripSensitiveRedirectHeaders(currentInit.headers);
        currentInit = { ...currentInit, ...(stripped ? { headers: stripped } : {}) };
      }

      const controller = new AbortController();
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      if (options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0) {
        const safeTimeoutMs = Math.min(MAX_TIMEOUT_MS, Math.max(1, Math.floor(options.timeoutMs)));
        timeoutId = setTimeout(() => controller.abort(), safeTimeoutMs);
      }
      const callerSignal = currentInit.signal;
      let onCallerAbort: (() => void) | undefined;
      if (callerSignal) {
        if (callerSignal.aborted) {
          controller.abort();
        } else {
          onCallerAbort = () => controller.abort();
          callerSignal.addEventListener('abort', onCallerAbort, { once: true });
        }
      }

      let response: Response;
      try {
        response = await fetchImpl(check.normalizedUrl, {
          ...currentInit,
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
        if (callerSignal && onCallerAbort) {
          callerSignal.removeEventListener('abort', onCallerAbort);
        }
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return response;
        if (hop === maxRedirects) {
          throw new ValdevraSecurityError(
            'TOO_MANY_REDIRECTS',
            `Exceeded maximum safe redirect hops (${maxRedirects})`,
            400
          );
        }
        try {
          currentUrl = new URL(location, check.normalizedUrl).toString();
        } catch {
          throw new ValdevraSecurityError(
            'INVALID_URL',
            `Malformed redirect Location header: "${location}"`,
            400
          );
        }
        continue;
      }

      return response;
    }

    throw new ValdevraSecurityError('SSRF_BLOCKED', 'Safe fetch redirect loop exhausted', 400);
  };
}

export function sanitizeFilename(rawName: string, maxLength = 120): string {
  const withoutDirs = String(rawName ?? '')
    .replace(/\0/g, '')
    .split(/[/\\]/)
    .pop() ?? '';

  const cleaned = withoutDirs
    .replace(/[\x00-\x1f\x7f<>:"|?*]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, clampInt(maxLength, 120, 8, 4096))
    .replace(/\.+$/g, '');

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'upload.bin';
  }
  return cleaned;
}

export function detectMimeFromMagicBytes(bytes: Uint8Array): string | null {
  if (!bytes || bytes.length === 0) return null;

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  ) {
    return 'application/zip';
  }

  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return 'application/x-msdownload';
  }

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return 'application/x-elf';
  }

  const startOffset =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  const sample = bytes.slice(startOffset, Math.min(bytes.length, startOffset + 512));
  let hasBinaryControl = false;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0 || (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d)) {
      hasBinaryControl = true;
      break;
    }
  }
  if (!hasBinaryControl) {
    const head = textDecoder.decode(sample).trimStart().toLowerCase();
    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
      return 'image/svg+xml';
    }
    if (head.startsWith('<html') || head.startsWith('<!doctype html') || head.startsWith('<script')) {
      return 'text/html';
    }
    if ((head.startsWith('{') || head.startsWith('[')) && !head.includes('<script')) {
      return 'application/json';
    }
    return 'text/plain';
  }

  return null;
}

const DANGEROUS_UPLOAD_EXTENSIONS = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'sh',
  'bash',
  'ps1',
  'msi',
  'php',
  'jsp',
  'asp',
  'aspx',
  'cgi',
  'com',
  'scr',
]);

export interface UploadValidationInput {
  filename: string;
  bytes: Uint8Array;
  declaredMime?: string;
  maxBytes?: number;
  allowedMimes?: string[];
}

export interface UploadValidationResult {
  valid: boolean;
  sanitizedFilename: string;
  detectedMime: string | null;
  declaredMime: string | null;
  byteLength: number;
  errors: string[];
}

export function validateUploadFile(input: UploadValidationInput): UploadValidationResult {
  const maxBytes = input.maxBytes ?? 10 * 1024 * 1024;
  const sanitized = sanitizeFilename(input.filename);
  const declared = input.declaredMime ? input.declaredMime.split(';')[0].trim().toLowerCase() : null;
  const detected = detectMimeFromMagicBytes(input.bytes);
  const errors: string[] = [];

  if (!input.bytes || input.bytes.byteLength === 0) {
    errors.push('Uploaded file is empty (0 bytes).');
  } else if (input.bytes.byteLength > maxBytes) {
    errors.push(`File size (${input.bytes.byteLength} bytes) exceeds maxBytes (${maxBytes}).`);
  }

  const ext = sanitized.includes('.') ? sanitized.split('.').pop()!.toLowerCase() : '';
  if (ext && DANGEROUS_UPLOAD_EXTENSIONS.has(ext)) {
    errors.push(`Executable or server-script extension ".${ext}" is blocked.`);
  }

  if (detected === 'application/x-msdownload' || detected === 'application/x-elf') {
    errors.push(`Executable binary signature (${detected}) detected in uploaded bytes.`);
  }

  if (declared && detected && declared !== detected) {
    const jsonAsText =
      (declared === 'application/json' && detected === 'text/plain') ||
      (declared === 'text/csv' && detected === 'text/plain');
    if (!jsonAsText) {
      errors.push(
        `MIME spoofing mismatch: declared "${declared}" does not match inspected magic bytes "${detected}".`
      );
    }
  }

  if (input.allowedMimes && input.allowedMimes.length > 0) {
    const allowedSet = new Set(input.allowedMimes.map((m) => m.toLowerCase()));
    const effective = detected ?? declared;
    if (!effective || !allowedSet.has(effective)) {
      errors.push(
        `Detected type "${effective ?? 'unknown'}" is not in allowedMimes [${input.allowedMimes.join(', ')}].`
      );
    }
  }

  return {
    valid: errors.length === 0,
    sanitizedFilename: sanitized,
    detectedMime: detected,
    declaredMime: declared,
    byteLength: input.bytes?.byteLength ?? 0,
    errors,
  };
}

// ---------------------------------------------------------------------------
// URL & Allowlist Quote/Comment-Safe HTML Sanitization
// ---------------------------------------------------------------------------

export interface SanitizeUrlOptions {
  allowedSchemes?: readonly string[];
  allowRelative?: boolean;
  allowProtocolRelative?: boolean;
  allowDataImages?: boolean;
  fallback?: string;
}

const NAMED_URL_ENTITIES: Record<string, string> = {
  colon: ':',
  tab: '\t',
  newline: '\n',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
};

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z0-9#]+);?/gi, (full, body: string) => {
    const lower = body.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return '';
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return '';
    }
    return hasOwn.call(NAMED_URL_ENTITIES, lower) ? NAMED_URL_ENTITIES[lower] : full;
  });
}

function escapeHtmlAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function sanitizeUrl(rawUrl: string, options: SanitizeUrlOptions = {}): string {
  const fallback = options.fallback ?? '#blocked';
  const allowRelative = options.allowRelative ?? true;
  const allowProtocolRelative = options.allowProtocolRelative ?? false;
  const allowDataImages = options.allowDataImages ?? false;
  const allowedSchemes = new Set(
    (options.allowedSchemes ?? ['https', 'http', 'mailto', 'tel']).map((s) =>
      s.toLowerCase().replace(/:$/, '')
    )
  );

  const decoded = decodeHtmlEntities(String(rawUrl ?? '')).trim();
  // Strip ASCII whitespace & C0 control chars used for obfuscation like "java\tscript:"
  const normalizedForScheme = decoded.replace(/[\x00-\x20\x7f]+/g, '');
  if (!normalizedForScheme) return fallback;
  if (normalizedForScheme.includes('\\')) return fallback;

  if (allowDataImages && /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(normalizedForScheme)) {
    return normalizedForScheme;
  }

  // Scheme detection per WHATWG URL rules (ASCII alpha followed by alpha/digit/+/-/. and ':')
  const schemeMatch = normalizedForScheme.match(/^([a-z][a-z0-9+.-]*):/i);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (!allowedSchemes.has(scheme)) {
      return fallback;
    }
    try {
      if (scheme === 'http' || scheme === 'https') {
        const parsed = new URL(decoded);
        return parsed.toString();
      }
      return decoded;
    } catch {
      return fallback;
    }
  }

  if (normalizedForScheme.startsWith('//')) {
    return allowProtocolRelative ? decoded : fallback;
  }

  if (
    allowRelative &&
    (normalizedForScheme.startsWith('/') ||
      normalizedForScheme.startsWith('#') ||
      normalizedForScheme.startsWith('?') ||
      normalizedForScheme.startsWith('./') ||
      normalizedForScheme.startsWith('../') ||
      !/^[a-z0-9+.-]+:/i.test(normalizedForScheme))
  ) {
    return decoded;
  }

  return fallback;
}

export interface HtmlSanitizeOptions {
  allowedTags?: readonly string[];
  allowedAttributes?: Readonly<Record<string, readonly string[]>>;
  allowedSchemes?: readonly string[];
  allowDataImages?: boolean;
  preserveComments?: boolean;
}

const DEFAULT_ALLOWED_HTML_TAGS = new Set([
  'a',
  'abbr',
  'article',
  'aside',
  'b',
  'blockquote',
  'br',
  'caption',
  'code',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'main',
  'mark',
  'nav',
  'ol',
  'p',
  'picture',
  'pre',
  'q',
  's',
  'samp',
  'section',
  'small',
  'source',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'time',
  'tr',
  'u',
  'ul',
  'var',
  'wbr',
]);

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const DROP_CONTAINER_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'template',
  'noscript',
  'textarea',
  'title',
  'xmp',
  'frame',
  'frameset',
  'applet',
  'noembed',
]);

const GLOBAL_ALLOWED_ATTRS = new Set([
  'class',
  'id',
  'title',
  'dir',
  'lang',
  'role',
  'tabindex',
  'hidden',
]);

const DEFAULT_TAG_ATTRS: Record<string, readonly string[]> = {
  a: ['href', 'target', 'rel', 'download', 'hreflang'],
  img: ['src', 'alt', 'width', 'height', 'loading', 'decoding', 'srcset', 'sizes'],
  source: ['src', 'srcset', 'sizes', 'media', 'type'],
  blockquote: ['cite'],
  q: ['cite'],
  time: ['datetime'],
  td: ['colspan', 'rowspan', 'scope'],
  th: ['colspan', 'rowspan', 'scope'],
  ol: ['start', 'type', 'reversed'],
  details: ['open'],
};

const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'cite', 'xlink:href']);

function sanitizeSrcset(raw: string, urlOptions: SanitizeUrlOptions): string {
  const candidates = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const safeParts: string[] = [];
  for (const cand of candidates) {
    const tokens = cand.split(/\s+/);
    const urlPart = tokens[0] ?? '';
    const descriptor = tokens.slice(1).join(' ');
    const safe = sanitizeUrl(urlPart, urlOptions);
    if (safe !== '#blocked' && safe !== (urlOptions.fallback ?? '#blocked')) {
      safeParts.push(descriptor ? `${safe} ${descriptor}` : safe);
    }
  }
  return safeParts.join(', ');
}

function parseTagAttributesFromSlice(rawAttrs: string): Array<{ name: string; value: string; hasValue: boolean }> {
  const attrs: Array<{ name: string; value: string; hasValue: boolean }> = [];
  let i = 0;
  const len = rawAttrs.length;
  while (i < len) {
    while (i < len && /[\s/]/.test(rawAttrs[i])) i++;
    if (i >= len) break;
    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(rawAttrs[i])) i++;
    const name = rawAttrs.slice(nameStart, i).toLowerCase();
    if (!name) {
      i++;
      continue;
    }
    while (i < len && /\s/.test(rawAttrs[i])) i++;
    if (i < len && rawAttrs[i] === '=') {
      i++;
      while (i < len && /\s/.test(rawAttrs[i])) i++;
      if (i < len && (rawAttrs[i] === '"' || rawAttrs[i] === "'")) {
        const q = rawAttrs[i++];
        const valStart = i;
        while (i < len && rawAttrs[i] !== q) i++;
        const value = rawAttrs.slice(valStart, i);
        if (i < len && rawAttrs[i] === q) i++;
        attrs.push({ name, value, hasValue: true });
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(rawAttrs[i])) i++;
        attrs.push({ name, value: rawAttrs.slice(valStart, i), hasValue: true });
      }
    } else {
      attrs.push({ name, value: '', hasValue: false });
    }
  }
  return attrs;
}

function scanTagEnd(input: string, ltIndex: number): number {
  let quote: string | null = null;
  for (let i = ltIndex + 1; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

export function sanitizeHtmlSubset(html: string, options: HtmlSanitizeOptions = {}): string {
  const src = String(html ?? '');
  if (!src) return '';

  const allowedTags = options.allowedTags
    ? new Set(options.allowedTags.map((t) => t.toLowerCase()))
    : DEFAULT_ALLOWED_HTML_TAGS;
  const customTagAttrs = options.allowedAttributes;
  const urlOptions: SanitizeUrlOptions = {
    allowedSchemes: options.allowedSchemes,
    allowDataImages: options.allowDataImages ?? false,
    fallback: '#blocked',
  };

  let out = '';
  const dropStack: string[] = [];
  let i = 0;

  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      if (dropStack.length === 0) {
        out += escapeHtmlText(decodeHtmlEntities(src.slice(i)));
      }
      break;
    }

    if (lt > i && dropStack.length === 0) {
      out += escapeHtmlText(decodeHtmlEntities(src.slice(i, lt)));
    }

    // Comment <!-- ... -->
    if (src.startsWith('<!--', lt)) {
      const endComment = src.indexOf('-->', lt + 4);
      const nextPos = endComment === -1 ? src.length : endComment + 3;
      if (dropStack.length === 0 && options.preserveComments) {
        const inner = src
          .slice(lt + 4, endComment === -1 ? src.length : endComment)
          .replace(/-->/g, '')
          .replace(/--!>/g, '');
        out += `<!--${inner}-->`;
      }
      i = nextPos;
      continue;
    }

    // Declaration <!...> or processing instruction <?...>
    if (src[lt + 1] === '!' || src[lt + 1] === '?') {
      const gt = src.indexOf('>', lt + 2);
      i = gt === -1 ? src.length : gt + 1;
      continue;
    }

    const endTag = scanTagEnd(src, lt);
    if (endTag === -1) {
      if (dropStack.length === 0) {
        out += escapeHtmlText(src.slice(lt));
      }
      break;
    }

    const rawTagBody = src.slice(lt + 1, endTag);
    i = endTag + 1;

    const tagMatch = rawTagBody.match(/^(\/)?\s*([a-zA-Z][a-zA-Z0-9:-]*)([\s\S]*)$/);
    if (!tagMatch) {
      if (dropStack.length === 0) {
        out += escapeHtmlText(`<${rawTagBody}>`);
      }
      continue;
    }

    const isClosing = Boolean(tagMatch[1]);
    const tagName = tagMatch[2].toLowerCase();
    const rest = tagMatch[3] ?? '';
    const selfClosing = !isClosing && /\/\s*$/.test(rest);

    if (DROP_CONTAINER_TAGS.has(tagName)) {
      if (isClosing) {
        const top = dropStack[dropStack.length - 1];
        if (top === tagName) {
          dropStack.pop();
        } else {
          const idx = dropStack.lastIndexOf(tagName);
          if (idx >= 0) dropStack.splice(idx);
        }
      } else if (!selfClosing && !VOID_HTML_TAGS.has(tagName)) {
        dropStack.push(tagName);
      }
      continue;
    }

    if (dropStack.length > 0) {
      continue;
    }

    if (!allowedTags.has(tagName)) {
      continue;
    }

    if (isClosing) {
      if (!VOID_HTML_TAGS.has(tagName)) {
        out += `</${tagName}>`;
      }
      continue;
    }

    const tagAttrList =
      customTagAttrs && hasOwn.call(customTagAttrs, tagName)
        ? customTagAttrs[tagName]
        : hasOwn.call(DEFAULT_TAG_ATTRS, tagName)
        ? DEFAULT_TAG_ATTRS[tagName]
        : [];
    const perTagAllowed = new Set<string>(tagAttrList.map((a) => a.toLowerCase()));
    const parsedAttrs = parseTagAttributesFromSlice(selfClosing ? rest.replace(/\/\s*$/, '') : rest);
    const safeAttrParts: string[] = [];
    const seenAttrs = new Set<string>();

    for (const attr of parsedAttrs) {
      const attrName = attr.name;
      if (seenAttrs.has(attrName)) continue;
      if (attrName.startsWith('on') || attrName === 'srcdoc' || attrName === 'style') {
        continue;
      }
      const isAriaOrData =
        (attrName.startsWith('aria-') && /^aria-[a-z0-9_-]+$/.test(attrName)) ||
        (attrName.startsWith('data-') && /^data-[a-z0-9_-]+$/.test(attrName));
      const allowed = GLOBAL_ALLOWED_ATTRS.has(attrName) || perTagAllowed.has(attrName) || isAriaOrData;
      if (!allowed) continue;

      seenAttrs.add(attrName);
      if (!attr.hasValue) {
        safeAttrParts.push(attrName);
        continue;
      }

      let cleanVal = attr.value;
      if (URL_ATTRS.has(attrName)) {
        cleanVal = sanitizeUrl(cleanVal, urlOptions);
      } else if (attrName === 'srcset') {
        cleanVal = sanitizeSrcset(cleanVal, urlOptions);
        if (!cleanVal) continue;
      } else {
        cleanVal = decodeHtmlEntities(cleanVal);
      }

      safeAttrParts.push(`${attrName}="${escapeHtmlAttr(cleanVal)}"`);
    }

    // Automatically harden external target="_blank" links against tabnabbing
    if (tagName === 'a' && seenAttrs.has('target')) {
      const targetAttr = parsedAttrs.find((a) => a.name === 'target');
      if (targetAttr && decodeHtmlEntities(targetAttr.value).trim().toLowerCase() === '_blank') {
        const relIdx = safeAttrParts.findIndex((p) => p === 'rel' || p.startsWith('rel="'));
        if (relIdx === -1) {
          safeAttrParts.push('rel="noopener noreferrer"');
        } else {
          const relAttr = parsedAttrs.find((a) => a.name === 'rel');
          const tokens = relAttr
            ? decodeHtmlEntities(relAttr.value).toLowerCase().split(/\s+/).filter((t) => t && t !== 'opener')
            : [];
          for (const req of ['noopener', 'noreferrer']) {
            if (!tokens.includes(req)) tokens.push(req);
          }
          safeAttrParts[relIdx] = `rel="${escapeHtmlAttr(tokens.join(' '))}"`;
        }
      }
    }

    const attrSuffix = safeAttrParts.length > 0 ? ` ${safeAttrParts.join(' ')}` : '';
    out += selfClosing && VOID_HTML_TAGS.has(tagName) ? `<${tagName}${attrSuffix} />` : `<${tagName}${attrSuffix}>`;
  }

  return out;
}

// ---------------------------------------------------------------------------
// Prototype-Pollution-Safe JSON & Object Key Sanitizer
// ---------------------------------------------------------------------------

const DEFAULT_FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface SanitizeObjectOptions {
  maxDepth?: number;
  stripKeys?: readonly string[];
}

export function sanitizeObjectKeys<T>(value: T, options: SanitizeObjectOptions = {}): T {
  const maxDepth = clampInt(options.maxDepth, 32, 1, 1024);
  const blockedKeys = new Set(DEFAULT_FORBIDDEN_OBJECT_KEYS);
  for (const k of options.stripKeys ?? []) {
    blockedKeys.add(k);
  }
  const ancestors = new WeakSet<object>();

  function cloneSafe(node: unknown, depth: number): unknown {
    if (depth > maxDepth) {
      throw new ValdevraSecurityError(
        'MAX_DEPTH_EXCEEDED',
        `Payload exceeds maximum allowed nesting depth (${maxDepth})`,
        400
      );
    }
    if (node === null || typeof node !== 'object') {
      return node;
    }
    if (node instanceof Date || node instanceof RegExp || node instanceof Uint8Array) {
      return node;
    }
    if (ancestors.has(node)) {
      throw new ValdevraSecurityError(
        'CIRCULAR_REFERENCE',
        'Circular reference detected while sanitizing object payload',
        400
      );
    }
    ancestors.add(node);
    try {
      if (Array.isArray(node)) {
        return node.map((item) => cloneSafe(item, depth + 1));
      }
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (blockedKeys.has(k)) continue;
        Object.defineProperty(clean, k, {
          value: cloneSafe(v, depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return clean;
    } finally {
      ancestors.delete(node);
    }
  }

  return cloneSafe(value, 0) as T;
}

export interface SafeJsonParseOptions extends SanitizeObjectOptions {
  maxBytes?: number;
}

export function safeJsonParse<T = unknown>(raw: string, options: SafeJsonParseOptions = {}): T {
  const maxBytes = clampInt(options.maxBytes, 1_048_576, 1, Number.MAX_SAFE_INTEGER);
  const str = String(raw ?? '');
  if (textEncoder.encode(str).byteLength > maxBytes) {
    throw new ValdevraSecurityError(
      'JSON_PAYLOAD_TOO_LARGE',
      `JSON payload exceeds maxBytes (${maxBytes})`,
      413
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(str);
  } catch (err) {
    throw new ValdevraSecurityError(
      'JSON_PARSE_ERROR',
      err instanceof Error ? err.message : 'Invalid JSON payload',
      400
    );
  }
  return sanitizeObjectKeys<T>(parsed as T, options);
}

// ---------------------------------------------------------------------------
// Stateless Double-Submit CSRF Token Manager & HMAC Request Signer
// ---------------------------------------------------------------------------

export interface CsrfTokenManagerOptions {
  secret?: string;
  ttlMs?: number;
  cookieName?: string;
  headerName?: string;
}

export interface CsrfVerifyResult {
  valid: boolean;
  reason?: string;
  expiresAt?: number;
}

export function createCsrfTokenManager(options: CsrfTokenManagerOptions = {}) {
  const secret = options.secret?.trim() || `vwf_csrf_${randomTokenHex(24)}`;
  const ttlMs = clampFinite(options.ttlMs, 3_600_000, 1_000, Number.MAX_SAFE_INTEGER);
  const cookieName = options.cookieName ?? 'vwf_csrf';
  if (!cookieName || /[\r\n;\x00=\s]/.test(cookieName)) {
    throw new ValdevraSecurityError(
      'COOKIE_INJECTION',
      `Invalid CSRF cookieName containing control or delimiter characters: "${cookieName}"`,
      400
    );
  }
  const headerName = sanitizeHeaderValue('x-csrf-header-name', options.headerName ?? 'x-csrf-token');

  async function issueToken(subject = 'anon', nowMs = Date.now()): Promise<{
    token: string;
    expiresAt: number;
    cookieName: string;
    headerName: string;
  }> {
    const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
    const nonce = randomTokenHex(16);
    const expiresAt = Math.floor(safeNow + ttlMs);
    const payload = `${nonce}.${expiresAt}.${encodeURIComponent(subject)}`;
    const sig = bytesToBase64Url(await hmacSignBytes(secret, payload));
    return {
      token: `${payload}.${sig}`,
      expiresAt,
      cookieName,
      headerName,
    };
  }

  async function verifyToken(
    cookieToken: string | undefined,
    submittedToken: string | undefined,
    nowMs = Date.now()
  ): Promise<CsrfVerifyResult> {
    if (!Number.isFinite(nowMs)) {
      return { valid: false, reason: 'Invalid verification timestamp' };
    }
    if (!cookieToken || !submittedToken) {
      return { valid: false, reason: 'Missing CSRF cookie or submitted token' };
    }
    if (!constantTimeEqual(cookieToken, submittedToken)) {
      return { valid: false, reason: 'CSRF double-submit mismatch' };
    }
    const parts = submittedToken.split('.');
    if (parts.length !== 4) {
      return { valid: false, reason: 'Malformed CSRF token structure' };
    }
    const [nonce, rawExp, encSub, sig] = parts;
    if (!nonce || !/^\d+$/.test(rawExp)) {
      return { valid: false, reason: 'Invalid CSRF expiry claim' };
    }
    const expiresAt = Number(rawExp);
    if (!Number.isSafeInteger(expiresAt)) {
      return { valid: false, reason: 'Invalid CSRF expiry claim' };
    }
    if (nowMs > expiresAt) {
      return { valid: false, reason: 'CSRF token expired', expiresAt };
    }
    const expectedSig = bytesToBase64Url(await hmacSignBytes(secret, `${nonce}.${rawExp}.${encSub}`));
    if (!constantTimeEqual(sig, expectedSig)) {
      return { valid: false, reason: 'Invalid CSRF HMAC signature' };
    }
    return { valid: true, expiresAt };
  }

  function issueCookieHeader(
    token: string,
    opts: { secure?: boolean; sameSite?: 'Strict' | 'Lax' | 'None'; path?: string } = {}
  ): string {
    const rawPath = opts.path ?? '/';
    if (/[\r\n;\x00]/.test(rawPath)) {
      throw new ValdevraSecurityError(
        'COOKIE_INJECTION',
        `Invalid CSRF cookie Path containing control or delimiter characters: "${rawPath}"`,
        400
      );
    }
    const sameSite = opts.sameSite ?? 'Lax';
    if (sameSite !== 'Strict' && sameSite !== 'Lax' && sameSite !== 'None') {
      throw new ValdevraSecurityError(
        'COOKIE_INJECTION',
        `Invalid CSRF cookie SameSite attribute: "${String(sameSite)}"`,
        400
      );
    }
    const attrs = [
      `${cookieName}=${encodeURIComponent(token)}`,
      `Path=${rawPath}`,
      `SameSite=${sameSite}`,
      `Max-Age=${Math.floor(ttlMs / 1000)}`,
    ];
    if (opts.secure !== false) attrs.push('Secure');
    return attrs.join('; ');
  }

  return {
    cookieName,
    headerName,
    issueToken,
    verifyToken,
    issueCookieHeader,
  };
}

export interface RequestSignerOptions {
  secret: string;
  toleranceMs?: number;
  algorithm?: 'SHA-256' | 'SHA-512';
}

export interface RequestVerifyResult {
  valid: boolean;
  reason?: string;
  timestampMs?: number;
}

export function createRequestSigner(options: RequestSignerOptions) {
  if (!options.secret || options.secret.trim().length < 16) {
    throw new ValdevraSecurityError(
      'WEAK_SIGNING_SECRET',
      'Request signer secret must be at least 16 characters',
      400
    );
  }
  const secret = options.secret;
  const toleranceMs = clampFinite(options.toleranceMs, 300_000, 1_000, Number.MAX_SAFE_INTEGER);
  const algorithm = options.algorithm ?? 'SHA-256';

  async function sign(payload: string, timestampMs = Date.now()): Promise<{
    timestampMs: number;
    signature: string;
    headerValue: string;
  }> {
    if (!Number.isFinite(timestampMs)) {
      throw new ValdevraSecurityError(
        'INVALID_TIMESTAMP',
        'Request signing timestampMs must be a finite number',
        400
      );
    }
    const ts = Math.floor(timestampMs);
    const sigBytes = await hmacSignBytes(secret, `${ts}.${payload}`, algorithm);
    const signature = bytesToHex(sigBytes);
    return {
      timestampMs: ts,
      signature,
      headerValue: `t=${ts},v1=${signature}`,
    };
  }

  async function verify(input: {
    payload: string;
    headerValue?: string;
    signature?: string;
    timestampMs?: number;
    nowMs?: number;
  }): Promise<RequestVerifyResult> {
    const nowMs = input.nowMs ?? Date.now();
    if (!Number.isFinite(nowMs)) {
      return { valid: false, reason: 'Invalid verification timestamp' };
    }
    let ts = input.timestampMs;
    let sig = input.signature;

    if (input.headerValue) {
      const parts = input.headerValue.split(',').map((p) => p.trim());
      for (const p of parts) {
        if (p.startsWith('t=')) ts = Number(p.slice(2));
        else if (p.startsWith('v1=')) sig = p.slice(3);
      }
    }

    if (ts === undefined || !Number.isFinite(ts) || !sig) {
      return { valid: false, reason: 'Missing signature or timestamp' };
    }
    if (Math.abs(nowMs - ts) > toleranceMs) {
      return { valid: false, reason: 'Signature timestamp outside tolerance window', timestampMs: ts };
    }
    const expected = bytesToHex(await hmacSignBytes(secret, `${Math.floor(ts)}.${input.payload}`, algorithm));
    if (!constantTimeEqual(sig.toLowerCase(), expected)) {
      return { valid: false, reason: 'Signature verification failed', timestampMs: ts };
    }
    return { valid: true, timestampMs: ts };
  }

  return {
    sign,
    verify,
  };
}

// ---------------------------------------------------------------------------
// Portable Bounded Fixed/Sliding Rate Limiter
// ---------------------------------------------------------------------------

export interface SecurityRateLimiterOptions {
  windowMs: number;
  max: number;
  maxEntries?: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterMs: number;
}

export function createRateLimiter(options: SecurityRateLimiterOptions) {
  const windowMs = clampFinite(options.windowMs, 60_000, 100, Number.MAX_SAFE_INTEGER);
  const max = clampInt(options.max, 1, 1, Number.MAX_SAFE_INTEGER);
  const maxEntries = clampInt(options.maxEntries, 10_000, 16, Number.MAX_SAFE_INTEGER);
  const buckets = new Map<string, { count: number; resetAt: number }>();

  function evictIfNeeded(nowMs: number) {
    if (buckets.size < maxEntries) return;
    for (const [k, entry] of buckets.entries()) {
      if (nowMs >= entry.resetAt) buckets.delete(k);
    }
    if (buckets.size >= maxEntries) {
      const oldest = buckets.keys().next().value;
      if (oldest !== undefined) buckets.delete(oldest);
    }
  }

  function consume(key: string, cost = 1, nowMs = Date.now()): RateLimitDecision {
    const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (!Number.isFinite(cost)) {
      const existing = buckets.get(key);
      const resetAt = existing && safeNow < existing.resetAt ? existing.resetAt : safeNow + windowMs;
      return {
        allowed: false,
        limit: max,
        remaining: existing && safeNow < existing.resetAt ? Math.max(0, max - existing.count) : max,
        resetAt,
        retryAfterMs: Math.max(0, resetAt - safeNow),
      };
    }
    const step = Math.max(1, Math.floor(cost));
    const entry = buckets.get(key);
    if (!entry || safeNow >= entry.resetAt) {
      evictIfNeeded(safeNow);
      const resetAt = safeNow + windowMs;
      if (step > max) {
        return {
          allowed: false,
          limit: max,
          remaining: 0,
          resetAt,
          retryAfterMs: windowMs,
        };
      }
      buckets.set(key, { count: step, resetAt });
      return {
        allowed: true,
        limit: max,
        remaining: Math.max(0, max - step),
        resetAt,
        retryAfterMs: 0,
      };
    }

    if (entry.count + step > max) {
      const retryAfterMs = Math.max(0, entry.resetAt - safeNow);
      return {
        allowed: false,
        limit: max,
        remaining: Math.max(0, max - entry.count),
        resetAt: entry.resetAt,
        retryAfterMs,
      };
    }

    entry.count += step;
    return {
      allowed: true,
      limit: max,
      remaining: Math.max(0, max - entry.count),
      resetAt: entry.resetAt,
      retryAfterMs: 0,
    };
  }

  function peek(key: string, nowMs = Date.now()): RateLimitDecision {
    const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
    const entry = buckets.get(key);
    if (!entry || safeNow >= entry.resetAt) {
      return {
        allowed: true,
        limit: max,
        remaining: max,
        resetAt: safeNow + windowMs,
        retryAfterMs: 0,
      };
    }
    return {
      allowed: entry.count < max,
      limit: max,
      remaining: Math.max(0, max - entry.count),
      resetAt: entry.resetAt,
      retryAfterMs: entry.count >= max ? Math.max(0, entry.resetAt - safeNow) : 0,
    };
  }

  function reset(key?: string): void {
    if (key === undefined) buckets.clear();
    else buckets.delete(key);
  }

  return {
    consume,
    peek,
    reset,
    size: () => buckets.size,
  };
}

// ---------------------------------------------------------------------------
// Security Posture Audit
// ---------------------------------------------------------------------------

export interface SecurityConfigAuditInput {
  corsOrigin?: string | string[] | '*';
  sessionSecret?: string;
  jwtSecret?: string;
  cookieSecure?: boolean;
  cookieHttpOnly?: boolean;
  cookieSameSite?: 'Strict' | 'Lax' | 'None' | string;
  csrfEnabled?: boolean;
  rateLimitEnabled?: boolean;
  cspEnabled?: boolean;
  cspDirectives?: CspDirectives;
  exposeStackTraces?: boolean;
  httpsEnforced?: boolean;
  hstsMaxAge?: number;
  hidePoweredBy?: boolean;
  coop?: string | false;
  corp?: string | false;
  webhookSignatureRequired?: boolean;
}

export interface SecurityAuditIssue {
  code: string;
  level: 'error' | 'warning';
  message: string;
  remediation: string;
  cwe?: string;
}

export interface SecurityAuditReport {
  passed: boolean;
  score: number;
  errorCount: number;
  warningCount: number;
  issues: SecurityAuditIssue[];
}

export function auditSecurityConfig(config: SecurityConfigAuditInput): SecurityAuditReport {
  const issues: SecurityAuditIssue[] = [];

  if (config.corsOrigin === '*') {
    issues.push({
      code: 'SEC_CORS_WILDCARD',
      level: 'error',
      cwe: 'CWE-942',
      message: 'CORS origin is configured as wildcard "*", allowing arbitrary cross-origin requests.',
      remediation: 'Restrict cors({ origin }) to an explicit list of trusted origins.',
    });
  }

  for (const [label, secretVal, code] of [
    ['sessionSecret', config.sessionSecret, 'SEC_WEAK_SESSION_SECRET'],
    ['jwtSecret', config.jwtSecret, 'SEC_WEAK_JWT_SECRET'],
  ] as const) {
    if (secretVal !== undefined && secretVal.trim().length > 0 && secretVal.trim().length < 24) {
      issues.push({
        code,
        level: 'error',
        cwe: 'CWE-326',
        message: `${label} is shorter than 24 characters (${secretVal.trim().length} chars).`,
        remediation: `Use at least 32 random bytes from CSPRNG or secret manager for ${label}.`,
      });
    }
  }

  if (config.cookieHttpOnly === false) {
    issues.push({
      code: 'SEC_COOKIE_NOT_HTTPONLY',
      level: 'error',
      cwe: 'CWE-1004',
      message: 'Session cookies have httpOnly disabled, exposing tokens to document.cookie scripts.',
      remediation: 'Enable httpOnly: true on session cookies.',
    });
  }

  if (config.cookieSameSite === 'None' && config.cookieSecure === false) {
    issues.push({
      code: 'SEC_COOKIE_SAMESITE_INSECURE',
      level: 'error',
      cwe: 'CWE-614',
      message: 'SameSite=None cookies require Secure=true.',
      remediation: 'Set secure: true when issuing SameSite=None cookies over HTTPS.',
    });
  } else if (config.cookieSecure === false) {
    issues.push({
      code: 'SEC_COOKIE_NOT_SECURE',
      level: 'warning',
      cwe: 'CWE-614',
      message: 'Cookies do not enforce the Secure flag in production.',
      remediation: 'Enable cookieSecure: true in production TLS environments.',
    });
  }

  if (config.csrfEnabled === false) {
    issues.push({
      code: 'SEC_CSRF_DISABLED',
      level: 'error',
      cwe: 'CWE-352',
      message: 'CSRF protection is disabled for state-changing routes.',
      remediation: 'Enable cookieCsrfGuard() or createCsrfTokenManager() on mutations.',
    });
  }

  if (config.exposeStackTraces === true) {
    issues.push({
      code: 'SEC_STACK_TRACE_EXPOSURE',
      level: 'error',
      cwe: 'CWE-209',
      message: 'Internal stack traces are exposed to HTTP clients.',
      remediation: 'Use createErrorBoundary({ exposeInternalErrors: false }) in production.',
    });
  }

  if (config.cspEnabled === false) {
    issues.push({
      code: 'SEC_CSP_DISABLED',
      level: 'warning',
      cwe: 'CWE-693',
      message: 'Content-Security-Policy header generation is disabled.',
      remediation: 'Generate per-request nonces via generateCspNonce() and buildCspHeader().',
    });
  }

  if (config.cspDirectives) {
    const scriptTokens = config.cspDirectives.scriptSrc ?? [];
    if (scriptTokens.includes("'unsafe-eval'")) {
      issues.push({
        code: 'SEC_CSP_UNSAFE_EVAL',
        level: 'error',
        cwe: 'CWE-79',
        message: "CSP script-src permits 'unsafe-eval', weakening XSS script execution protection.",
        remediation: "Remove 'unsafe-eval' and rely on CSP nonces or hashes.",
      });
    }
    if (scriptTokens.includes("'unsafe-inline'") || scriptTokens.includes('*')) {
      issues.push({
        code: 'SEC_CSP_WEAK_SCRIPT_SRC',
        level: 'warning',
        cwe: 'CWE-79',
        message: "CSP script-src uses 'unsafe-inline' or wildcard '*'.",
        remediation: "Use generateCspNonce() per-request nonces instead of 'unsafe-inline' or '*'.",
      });
    }
  }

  if (config.rateLimitEnabled === false) {
    issues.push({
      code: 'SEC_RATE_LIMIT_DISABLED',
      level: 'warning',
      cwe: 'CWE-770',
      message: 'API rate limiting is disabled, increasing brute-force and DoS risk.',
      remediation: 'Attach rateLimit() middleware or createRateLimiter() on sensitive endpoints.',
    });
  }

  if (config.httpsEnforced === false) {
    issues.push({
      code: 'SEC_HTTP_UNENCRYPTED',
      level: 'warning',
      cwe: 'CWE-319',
      message: 'HTTPS transport enforcement is disabled.',
      remediation: 'Enforce HTTPS with Strict-Transport-Security in production.',
    });
  }

  if (
    config.hstsMaxAge !== undefined &&
    (!Number.isFinite(config.hstsMaxAge) || config.hstsMaxAge < 15_552_000)
  ) {
    issues.push({
      code: 'SEC_HSTS_SHORT_MAX_AGE',
      level: 'warning',
      cwe: 'CWE-319',
      message: `HSTS max-age (${config.hstsMaxAge}s) is below recommended 180-day minimum (15552000s).`,
      remediation: 'Configure Strict-Transport-Security with maxAgeSec >= 31536000.',
    });
  }

  if (config.hidePoweredBy === false) {
    issues.push({
      code: 'SEC_POWERED_BY_EXPOSED',
      level: 'warning',
      cwe: 'CWE-200',
      message: 'X-Powered-By header exposes runtime fingerprinting metadata.',
      remediation: 'Enable securityHeaders({ hidePoweredBy: true }) in production.',
    });
  }

  if (config.coop === false) {
    issues.push({
      code: 'SEC_COOP_DISABLED',
      level: 'warning',
      cwe: 'CWE-693',
      message: 'Cross-Origin-Opener-Policy header is explicitly disabled.',
      remediation: 'Configure crossOriginOpenerPolicy: "same-origin" via buildSecurityHeaders().',
    });
  }

  if (config.corp === false) {
    issues.push({
      code: 'SEC_CORP_DISABLED',
      level: 'warning',
      cwe: 'CWE-693',
      message: 'Cross-Origin-Resource-Policy header is explicitly disabled.',
      remediation: 'Configure crossOriginResourcePolicy: "same-origin" via buildSecurityHeaders().',
    });
  }

  if (config.webhookSignatureRequired === false) {
    issues.push({
      code: 'SEC_WEBHOOK_UNSIGNED',
      level: 'error',
      cwe: 'CWE-345',
      message: 'Inbound webhook signature verification is disabled.',
      remediation: 'Verify HMAC-SHA256 signatures and replay timestamps with createRequestSigner().',
    });
  }

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warningCount = issues.filter((i) => i.level === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 20 - warningCount * 7);

  return {
    passed: errorCount === 0,
    score,
    errorCount,
    warningCount,
    issues,
  };
}
