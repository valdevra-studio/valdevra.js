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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function generateCspNonce(byteLength = 16): string {
  const safeBytes = Math.max(12, Math.min(64, Math.floor(byteLength)));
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
  upgradeInsecureRequests?: boolean;
  [directive: string]: string[] | boolean | undefined;
}

function toKebabCase(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function sanitizeCspToken(token: string): string {
  if (/[\r\n;]/.test(token)) {
    throw new ValdevraSecurityError(
      'CSP_INJECTION',
      `Invalid CSP directive token containing control or delimiter characters: "${token}"`,
      400
    );
  }
  return token.trim();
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

function decodePathFully(input: string): string {
  let current = input;
  for (let i = 0; i < 3; i++) {
    if (/%00/i.test(current) || current.includes('\0')) {
      throw new ValdevraSecurityError('PATH_NULL_BYTE', 'Path contains null byte sequence', 400);
    }
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch {
      throw new ValdevraSecurityError('PATH_MALFORMED_ENCODING', 'Malformed URL encoding in path', 400);
    }
  }
  if (current.includes('\0')) {
    throw new ValdevraSecurityError('PATH_NULL_BYTE', 'Path contains null byte character', 400);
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
}

export interface OutboundUrlValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  hostname?: string;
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
  // Reject obfuscated single-integer, hex, or octal IPv4 forms too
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
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^(?:0x[0-9a-f]+|0[0-7]*|\d+)$/i.test(part)) return null;
    const val = /^0x/i.test(part)
      ? Number.parseInt(part, 16)
      : part.length > 1 && part.startsWith('0')
      ? Number.parseInt(part, 8)
      : Number.parseInt(part, 10);
    if (!Number.isInteger(val) || val < 0 || val > 255) return null;
    nums.push(val);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isPrivateOrReservedIpv4(octets: [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 cloud metadata & link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true;
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return true;
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    return isPrivateOrReservedIpv4(ipv4);
  }

  // IPv6 loopback, unspecified, unique-local (fc00::/7), link-local (fe80::/10), IPv4-mapped (::ffff:...)
  if (host.includes(':')) {
    if (host === '::' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
    const mappedV4 = host.match(/^(?:::ffff:|0:0:0:0:0:ffff:)(\d+\.\d+\.\d+\.\d+)$/i);
    if (mappedV4) {
      const octets = parseIpv4Octets(mappedV4[1]);
      return octets ? isPrivateOrReservedIpv4(octets) : true;
    }
    const hexMappedV4 = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMappedV4) {
      const hi = Number.parseInt(hexMappedV4[1], 16);
      const lo = Number.parseInt(hexMappedV4[2], 16);
      return isPrivateOrReservedIpv4([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255]);
    }
    const firstHextet = host.split(':')[0] || '0';
    const firstVal = Number.parseInt(firstHextet, 16);
    if (!Number.isNaN(firstVal)) {
      if ((firstVal & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
      if ((firstVal & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
      if ((firstVal & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    }
  }

  return false;
}

function matchesHostPattern(hostname: string, pattern: string): boolean {
  const h = hostname.toLowerCase();
  const p = pattern.trim().toLowerCase();
  if (!p) return false;
  if (p.startsWith('*.')) {
    const suffix = p.slice(1); // '.example.com'
    return h.endsWith(suffix) && h.length > suffix.length;
  }
  return h === p;
}

export function validateOutboundUrl(
  rawUrl: string,
  policy: OutboundUrlPolicy = {}
): OutboundUrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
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

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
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

export interface SafeFetchOptions extends OutboundUrlPolicy {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRedirects?: number;
}

export function createSafeFetch(options: SafeFetchOptions = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const maxRedirects = Math.max(0, Math.min(5, options.maxRedirects ?? 3));

  return async function safeFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
    let currentUrl = typeof input === 'string' ? input : input.toString();

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const check = validateOutboundUrl(currentUrl, options);
      if (!check.ok || !check.normalizedUrl) {
        throw new ValdevraSecurityError(
          check.code ?? 'SSRF_BLOCKED',
          check.reason ?? 'Outbound URL rejected',
          403
        );
      }

      const controller = new AbortController();
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      if (options.timeoutMs && options.timeoutMs > 0) {
        timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);
      }
      if (init.signal) {
        if (init.signal.aborted) {
          controller.abort();
        } else {
          init.signal.addEventListener('abort', () => controller.abort(), { once: true });
        }
      }

      let response: Response;
      try {
        response = await fetchImpl(check.normalizedUrl, {
          ...init,
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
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
        currentUrl = new URL(location, check.normalizedUrl).toString();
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
    .slice(0, Math.max(8, maxLength))
    .replace(/\.+$/g, '');

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'upload.bin';
  }
  return cleaned;
}

export function detectMimeFromMagicBytes(bytes: Uint8Array): string | null {
  if (!bytes || bytes.length === 0) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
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

  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF: GIF87a / GIF89a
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

  // WebP: RIFF....WEBP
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

  // PDF: %PDF-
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

  // ZIP: PK\x03\x04 or PK\x05\x06
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  ) {
    return 'application/zip';
  }

  // Windows PE / DOS executable: MZ
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return 'application/x-msdownload';
  }

  // ELF binary: \x7FELF
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return 'application/x-elf';
  }

  // Printable UTF-8 check for JSON / SVG / plain text
  const sample = bytes.slice(0, Math.min(bytes.length, 512));
  let hasBinaryControl = false;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0 || (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d)) {
      hasBinaryControl = true;
      break;
    }
  }
  if (!hasBinaryControl) {
    const head = new TextDecoder().decode(sample).trimStart().toLowerCase();
    if (head.startsWith('<svg') || head.startsWith('<?xml') && head.includes('<svg')) {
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

export function sanitizeHtmlSubset(html: string): string {
  let out = String(html ?? '');
  // Remove paired dangerous tags with contents
  out = out.replace(/<\s*(script|style|iframe|object|embed|svg|math|template|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  // Remove dangling self-closing/unclosed dangerous tags
  out = out.replace(/<\s*(script|style|iframe|object|embed|svg|math|link|meta|base)\b[^>]*\/?>/gi, '');
  // Remove inline event handlers (on*=...)
  out = out.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Remove srcdoc attributes
  out = out.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript:, vbscript:, data:text/html URIs in href/src/action/formaction
  out = out.replace(
    /(\b(?:href|src|action|formaction)\s*=\s*)(["'])\s*(?:javascript:|vbscript:|data:text\/html)[^"']*\2/gi,
    '$1$2#blocked$2'
  );
  out = out.replace(
    /(\b(?:href|src|action|formaction)\s*=\s*)(?:javascript:|vbscript:|data:text\/html)[^\s>]+/gi,
    '$1"#blocked"'
  );
  return out;
}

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
  exposeStackTraces?: boolean;
  httpsEnforced?: boolean;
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
      remediation: 'Enable cookieCsrfGuard() or double-submit CSRF tokens on mutations.',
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

  if (config.rateLimitEnabled === false) {
    issues.push({
      code: 'SEC_RATE_LIMIT_DISABLED',
      level: 'warning',
      cwe: 'CWE-770',
      message: 'API rate limiting is disabled, increasing brute-force and DoS risk.',
      remediation: 'Attach rateLimit() middleware and createAccountLockoutManager() on auth endpoints.',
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
