import type { StandardSchemaV1 } from './adapters.ts';
import { CONTROL_CHAR_RE, UNSAFE_KEYS as UNSAFE_CONFIG_KEYS } from './htmlInternals.ts';
import { own, toSafeString } from './runtimeInternals.ts';
import { safeJsonParse } from './security.ts';
import type { JsonSchemaNode, Schema } from './validator.ts';

// ---------------------------------------------------------------------------
// Valdevra.js Configuration, Environment & Secrets Management Engine
// Portable across Browser, Edge Workers, and Node.js (0 node:* imports)
// ---------------------------------------------------------------------------

export type RuntimeTarget = 'edge' | 'node' | 'static';
export type RoutingMode = 'file-based' | 'declarative';
export type AppEnvironment = 'development' | 'test' | 'staging' | 'production' | (string & {});

export interface ValdevraPluginConfig {
  auth: boolean;
  cache: boolean;
  validation: boolean;
  telemetry: boolean;
  compression: boolean;
  realtime: boolean;
  openapi: boolean;
  di: boolean;
}

export interface ValdevraBuildConfig {
  minify: boolean;
  splitting: boolean;
  sourcemap: boolean;
  treeShake: boolean;
}

export interface ValdevraUserConfig {
  appName?: string;
  entry?: string;
  target?: RuntimeTarget;
  port?: number;
  routing?: RoutingMode;
  plugins?: Partial<ValdevraPluginConfig>;
  build?: Partial<ValdevraBuildConfig>;
}

export interface ResolvedValdevraConfig {
  appName: string;
  entry: string;
  target: RuntimeTarget;
  port: number;
  routing: RoutingMode;
  reactivity: 'signals';
  plugins: ValdevraPluginConfig;
  build: ValdevraBuildConfig;
}

export function defineConfig(userConfig: ValdevraUserConfig = {}): ResolvedValdevraConfig {
  const sanitizedName =
    (userConfig.appName ?? 'valdevra-app')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-') || 'valdevra-app';

  return {
    appName: sanitizedName,
    entry: userConfig.entry?.trim() || 'src/main.ts',
    target: userConfig.target ?? 'edge',
    port:
      typeof userConfig.port === 'number' &&
      Number.isFinite(userConfig.port) &&
      userConfig.port >= 1 &&
      userConfig.port <= 65535
        ? Math.floor(userConfig.port)
        : 3000,
    routing: userConfig.routing ?? 'file-based',
    reactivity: 'signals',
    plugins: {
      auth: userConfig.plugins?.auth ?? false,
      cache: userConfig.plugins?.cache ?? true,
      validation: userConfig.plugins?.validation ?? true,
      telemetry: userConfig.plugins?.telemetry ?? true,
      compression: userConfig.plugins?.compression ?? true,
      realtime: userConfig.plugins?.realtime ?? true,
      openapi: userConfig.plugins?.openapi ?? true,
      di: userConfig.plugins?.di ?? true,
    },
    build: {
      minify: userConfig.build?.minify ?? true,
      splitting: userConfig.build?.splitting ?? true,
      sourcemap: userConfig.build?.sourcemap ?? false,
      treeShake: userConfig.build?.treeShake ?? true,
    },
  };
}

export class ValdevraEnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValdevraEnvError';
  }
}

export class ValdevraConfigError extends Error {
  public readonly issues: Array<{ path: string; message: string }>;

  constructor(message: string, issues: Array<{ path: string; message: string }> = []) {
    super(message);
    this.name = 'ValdevraConfigError';
    this.issues = issues;
  }
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer _U)[]
    ? T[K]
    : T[K] extends Date | RegExp
    ? T[K]
    : T[K] extends Record<string, any>
    ? DeepPartial<T[K]>
    : T[K];
};

export type AnyConfigSchema<T> = Schema<T> | StandardSchemaV1<unknown, T>;


const SENSITIVE_KEY_PATTERN =
  /(secret|password|passwd|pwd|private[-_]?key|signing[-_]?key|access[-_]?key|api[-_]?key|credential|connection[-_]?string|bearer|dsn|(?:^|[-_.])(?:jwt|auth|access|refresh|session|csrf|oauth|api)?[-_]?token$|Token$|token[-_]?(?:value|secret|hash|key)$)/i;
const SENSITIVE_NON_SECRET_SUFFIX =
  /(?:ttl|ttlsec|ttlms|expiry|expires|expiresin|minlen|minlength|maxlength|policy|enabled|header|headername|cookiename|algorithm|alg|issuer|audience|scope)$/i;
const REDACTED_MARKER = '[REDACTED]';
const hasOwn = (obj: object, key: string): boolean => own.call(obj, key);

function readRuntimeEnv(): Record<string, string | undefined> {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env ?? {};
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  if (value instanceof Date || value instanceof RegExp) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneConfigValue<T>(value: T, seen = new WeakMap<object, unknown>()): T {
  if (Array.isArray(value)) {
    if (seen.has(value)) return seen.get(value) as T;
    const out: unknown[] = [];
    seen.set(value, out);
    for (const item of value) out.push(cloneConfigValue(item, seen));
    return out as unknown as T;
  }
  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T;
  }
  if (value instanceof RegExp) {
    return new RegExp(value.source, value.flags) as unknown as T;
  }
  if (isPlainRecord(value)) {
    if (seen.has(value)) return seen.get(value) as T;
    const out: Record<string, unknown> = {};
    seen.set(value, out);
    for (const [k, v] of Object.entries(value)) {
      if (UNSAFE_CONFIG_KEYS.has(k)) continue;
      out[k] = cloneConfigValue(v, seen);
    }
    return out as T;
  }
  return value;
}

function deepFreezeValue<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value !== 'object' || value === null || seen.has(value)) return value;
  if (Array.isArray(value)) {
    seen.add(value);
    for (const item of value) deepFreezeValue(item, seen);
    return Object.freeze(value);
  }
  if (isPlainRecord(value)) {
    seen.add(value);
    for (const val of Object.values(value)) deepFreezeValue(val, seen);
    return Object.freeze(value);
  }
  return value;
}

export function isSensitiveEnvKey(key: string): boolean {
  if (SENSITIVE_NON_SECRET_SUFFIX.test(key)) return false;
  return SENSITIVE_KEY_PATTERN.test(key);
}

export function detectAppEnvironment(
  source: Record<string, string | undefined> = readRuntimeEnv(),
  explicit?: AppEnvironment
): AppEnvironment {
  const raw = explicit ?? source.VALDEVRA_ENV ?? source.NODE_ENV ?? 'development';
  const rawStr = toSafeString(raw);
  if (CONTROL_CHAR_RE.test(rawStr)) return 'development';
  const normalized = rawStr.trim().toLowerCase();
  if (!normalized) return 'development';
  if (normalized === 'dev') return 'development';
  if (normalized === 'prod') return 'production';
  if (normalized === 'stage') return 'staging';
  return normalized as AppEnvironment;
}

export function isDevelopmentEnv(env?: AppEnvironment): boolean {
  return detectAppEnvironment(readRuntimeEnv(), env) === 'development';
}

export function isTestEnv(env?: AppEnvironment): boolean {
  return detectAppEnvironment(readRuntimeEnv(), env) === 'test';
}

export function isStagingEnv(env?: AppEnvironment): boolean {
  return detectAppEnvironment(readRuntimeEnv(), env) === 'staging';
}

export function isProductionEnv(env?: AppEnvironment): boolean {
  return detectAppEnvironment(readRuntimeEnv(), env) === 'production';
}

// ---------------------------------------------------------------------------
// DotEnv Parser, Interpolation & Multi-Environment File Hierarchy
// ---------------------------------------------------------------------------

export interface DotEnvEntryMeta {
  key: string;
  value: string;
  quoted: 'single' | 'double' | 'backtick' | 'none';
  line: number;
}

export interface DotEnvParseResult {
  values: Record<string, string>;
  meta: Record<string, DotEnvEntryMeta>;
}

export interface ParseDotEnvOptions {
  /** Override duplicate keys instead of keeping first/last (default true = last wins like dotenv). */
  overrideDuplicates?: boolean;
}

export function parseDotEnvDetailed(
  source: string,
  options: ParseDotEnvOptions = {}
): DotEnvParseResult {
  const values: Record<string, string> = {};
  const meta: Record<string, DotEnvEntryMeta> = {};
  const overrideDuplicates = options.overrideDuplicates ?? true;
  const input = source.replace(/^\uFEFF/, '');
  const len = input.length;

  let i = 0;
  let line = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < len; k++) {
      if (input.charCodeAt(i) === 10) line++;
      i++;
    }
  };

  while (i < len) {
    // Skip horizontal whitespace & blank lines
    while (i < len && (input[i] === ' ' || input[i] === '\t' || input[i] === '\r' || input[i] === '\n')) {
      advance();
    }
    if (i >= len) break;

    // Skip comment lines
    if (input[i] === '#') {
      while (i < len && input[i] !== '\n') advance();
      continue;
    }

    const entryLine = line;
    const eqScanStart = i;
    let lineEnd = input.indexOf('\n', i);
    if (lineEnd === -1) lineEnd = len;

    const rawPrefix = input.slice(eqScanStart, lineEnd);
    const keyMatch = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*/.exec(rawPrefix);
    if (!keyMatch) {
      i = lineEnd;
      continue;
    }

    const key = keyMatch[1];
    advance(keyMatch[0].length);

    if (UNSAFE_CONFIG_KEYS.has(key)) {
      i = lineEnd;
      continue;
    }

    let quoted: DotEnvEntryMeta['quoted'] = 'none';
    let parsedValue = '';

    if (i < len && (input[i] === '"' || input[i] === "'" || input[i] === '`')) {
      const quoteChar = input[i];
      quoted = quoteChar === '"' ? 'double' : quoteChar === "'" ? 'single' : 'backtick';
      advance(); // consume opening quote
      const buf: string[] = [];

      while (i < len) {
        const ch = input[i];
        if (ch === '\\' && quoteChar === '"') {
          const next = i + 1 < len ? input[i + 1] : '';
          if (next === 'n') {
            buf.push('\n');
            advance(2);
            continue;
          }
          if (next === 'r') {
            buf.push('\r');
            advance(2);
            continue;
          }
          if (next === 't') {
            buf.push('\t');
            advance(2);
            continue;
          }
          if (next === '"' || next === '\\') {
            buf.push(next);
            advance(2);
            continue;
          }
          if (next === '$') {
            // Preserve \$ so interpolateEnv treats it as escaped literal $
            buf.push('\\$');
            advance(2);
            continue;
          }
        }
        if (ch === quoteChar) {
          advance(); // consume closing quote
          break;
        }
        buf.push(ch);
        advance();
      }

      parsedValue = buf.join('');
      // Consume trailing whitespace and optional inline comment on the same line
      while (i < len && input[i] !== '\n') advance();
    } else {
      // Unquoted value up to end of line; strip unquoted inline # comment
      const rawTail = input.slice(i, lineEnd).replace(/\r$/, '');
      let cut = rawTail.length;
      for (let c = 0; c < rawTail.length; c++) {
        if (rawTail[c] === '#' && (c === 0 || rawTail[c - 1] === ' ' || rawTail[c - 1] === '\t')) {
          cut = c;
          break;
        }
      }
      parsedValue = rawTail.slice(0, cut).trim();
      i = lineEnd;
    }

    if (overrideDuplicates || !hasOwn(values, key)) {
      values[key] = parsedValue;
      meta[key] = { key, value: parsedValue, quoted, line: entryLine };
    }
  }

  return { values, meta };
}

export function parseDotEnv(source: string, options: ParseDotEnvOptions = {}): Record<string, string> {
  return parseDotEnvDetailed(source, options).values;
}

export interface InterpolateEnvOptions {
  baseEnv?: Record<string, string | undefined>;
  meta?: Record<string, DotEnvEntryMeta>;
  expandSingleQuoted?: boolean;
}

export function interpolateEnv(
  values: Record<string, string>,
  options: InterpolateEnvOptions = {}
): Record<string, string> {
  const baseEnv = options.baseEnv ?? {};
  const meta = options.meta ?? {};
  const expandSingleQuoted = options.expandSingleQuoted ?? false;
  const resolved = new Map<string, string>();
  const visiting = new Set<string>();

  const resolveKey = (key: string, stack: string[]): string | undefined => {
    if (UNSAFE_CONFIG_KEYS.has(key)) return undefined;
    if (resolved.has(key)) return resolved.get(key);
    if (visiting.has(key)) {
      throw new ValdevraEnvError(
        `Circular environment variable interpolation detected: ${[...stack, key].join(' -> ')}`
      );
    }

    if (!hasOwn(values, key)) {
      return hasOwn(baseEnv, key) ? baseEnv[key] : undefined;
    }

    const raw = values[key];
    const entryMeta = hasOwn(meta, key) ? meta[key] : undefined;
    if (entryMeta?.quoted === 'single' && !expandSingleQuoted) {
      resolved.set(key, raw);
      return raw;
    }

    visiting.add(key);
    let expanded: string;
    try {
      expanded = expandTemplate(raw, [...stack, key]);
    } finally {
      visiting.delete(key);
    }
    resolved.set(key, expanded);
    return expanded;
  };

  const expandTemplate = (raw: string, stack: string[]): string => {
    let out = '';
    let idx = 0;

    while (idx < raw.length) {
      const ch = raw[idx];
      if (ch === '\\' && idx + 1 < raw.length && raw[idx + 1] === '$') {
        out += '$';
        idx += 2;
        continue;
      }

      if (ch === '$' && idx + 1 < raw.length && raw[idx + 1] === '{') {
        // Scan matching '}' allowing nested ${...} in defaults
        let depth = 1;
        let scan = idx + 2;
        while (scan < raw.length && depth > 0) {
          if (raw[scan] === '$' && raw[scan + 1] === '{') {
            depth++;
            scan += 2;
            continue;
          }
          if (raw[scan] === '}') {
            depth--;
            if (depth === 0) break;
          }
          scan++;
        }

        if (depth !== 0) {
          out += raw.slice(idx);
          break;
        }

        const expr = raw.slice(idx + 2, scan);
        idx = scan + 1;

        const opMatch = /^([A-Za-z_][A-Za-z0-9_.]*)(?:(:?-|:?\?)([\s\S]*))?$/.exec(expr);
        if (!opMatch) {
          out += `\${${expr}}`;
          continue;
        }

        const [, targetKey, operator, operand = ''] = opMatch;
        const targetVal = resolveKey(targetKey, stack);

        if (!operator) {
          out += targetVal ?? '';
        } else if (operator === ':-') {
          out += targetVal !== undefined && targetVal !== '' ? targetVal : expandTemplate(operand, stack);
        } else if (operator === '-') {
          out += targetVal !== undefined ? targetVal : expandTemplate(operand, stack);
        } else if (operator === ':?') {
          if (targetVal === undefined || targetVal === '') {
            throw new ValdevraEnvError(
              `Missing required environment variable "${targetKey}": ${operand || 'value must be non-empty'}`
            );
          }
          out += targetVal;
        } else if (operator === '?') {
          if (targetVal === undefined) {
            throw new ValdevraEnvError(
              `Missing required environment variable "${targetKey}": ${operand || 'value must be defined'}`
            );
          }
          out += targetVal;
        }
        continue;
      }

      out += ch;
      idx++;
    }

    return out;
  };

  const out: Record<string, string> = {};
  for (const key of Object.keys(values)) {
    if (UNSAFE_CONFIG_KEYS.has(key)) continue;
    const val = resolveKey(key, []);
    out[key] = val ?? '';
  }
  return out;
}

export interface ResolveEnvFilesOptions {
  includeLocalInTest?: boolean;
}

export function resolveEnvFilesForMode(
  mode: AppEnvironment,
  options: ResolveEnvFilesOptions = {}
): string[] {
  const envName = detectAppEnvironment({}, mode);
  const files = ['.env'];
  if (envName !== 'test' || options.includeLocalInTest) {
    files.push('.env.local');
  }
  files.push(`.env.${envName}`, `.env.${envName}.local`);
  return files;
}

export interface LoadEnvHierarchyOptions {
  mode?: AppEnvironment;
  processEnv?: Record<string, string | undefined>;
  includeLocalInTest?: boolean;
  interpolate?: boolean;
}

export interface LoadedEnvHierarchy {
  mode: AppEnvironment;
  env: Record<string, string>;
  loadedFiles: string[];
  fileOrderChecked: string[];
  provenance: Record<string, string>;
  warnings: string[];
}

export function loadEnvHierarchy(
  sources: Record<string, string | undefined>,
  options: LoadEnvHierarchyOptions = {}
): LoadedEnvHierarchy {
  const processEnv = options.processEnv ?? {};
  const mode = detectAppEnvironment(processEnv, options.mode);
  const fileOrderChecked = resolveEnvFilesForMode(mode, {
    includeLocalInTest: options.includeLocalInTest,
  });

  const mergedValues: Record<string, string> = {};
  const mergedMeta: Record<string, DotEnvEntryMeta> = {};
  const provenance: Record<string, string> = {};
  const loadedFiles: string[] = [];
  const warnings: string[] = [];

  for (const fileName of fileOrderChecked) {
    const content = hasOwn(sources, fileName) ? sources[fileName] : undefined;
    if (typeof content !== 'string') continue;
    loadedFiles.push(fileName);
    const parsed = parseDotEnvDetailed(content);
    for (const [key, val] of Object.entries(parsed.values)) {
      mergedValues[key] = val;
      mergedMeta[key] = parsed.meta[key];
      provenance[key] = fileName;
    }
  }

  for (const [key, val] of Object.entries(processEnv)) {
    if (val === undefined || UNSAFE_CONFIG_KEYS.has(key)) continue;
    mergedValues[key] = val;
    mergedMeta[key] = { key, value: val, quoted: 'none', line: 0 };
    provenance[key] = 'process.env';
  }

  if (mode === 'production' && loadedFiles.includes('.env.local')) {
    warnings.push(
      '.env.local was loaded while running in production mode; prefer environment-injected secrets or .env.production.local only for local verification.'
    );
  }

  const finalEnv =
    options.interpolate === false
      ? mergedValues
      : interpolateEnv(mergedValues, { baseEnv: processEnv, meta: mergedMeta });

  return {
    mode,
    env: finalEnv,
    loadedFiles,
    fileOrderChecked,
    provenance,
    warnings,
  };
}

export function redactEnvValues(
  source: Record<string, string | undefined>,
  extraSecretKeys: readonly string[] = []
): Record<string, string | undefined> {
  const extraSet = new Set(extraSecretKeys);
  const out: Record<string, string | undefined> = {};
  for (const [key, val] of Object.entries(source)) {
    if (UNSAFE_CONFIG_KEYS.has(key)) continue;
    if (val !== undefined && (extraSet.has(key) || isSensitiveEnvKey(key))) {
      out[key] = REDACTED_MARKER;
    } else {
      out[key] = val;
    }
  }
  return out;
}

export interface PickClientEnvOptions {
  prefix?: string;
  stripPrefix?: boolean;
  allowSensitiveKeys?: readonly string[];
}

export function pickClientEnv(
  source: Record<string, string | undefined> = readRuntimeEnv(),
  options: PickClientEnvOptions = {}
): Record<string, string> {
  const prefix = options.prefix ?? 'VALDEVRA_PUBLIC_';
  const stripPrefix = options.stripPrefix ?? false;
  const allowSet = new Set(options.allowSensitiveKeys ?? []);
  const out: Record<string, string> = {};

  for (const [key, val] of Object.entries(source)) {
    if (val === undefined || !key.startsWith(prefix)) continue;
    const remainder = key.slice(prefix.length);
    if (!allowSet.has(key) && (isSensitiveEnvKey(remainder) || isSensitiveEnvKey(key))) {
      throw new ValdevraEnvError(
        `Refusing to expose sensitive environment variable "${key}" to client/public runtime.`
      );
    }
    const targetKey = stripPrefix ? remainder : key;
    if (targetKey && !UNSAFE_CONFIG_KEYS.has(targetKey)) {
      out[targetKey] = val;
    }
  }

  return out;
}

export function auditEnvParity(
  requiredOrTemplateKeys: readonly string[],
  currentEnv: Record<string, string | undefined>
): {
  valid: boolean;
  missingKeys: string[];
  emptyKeys: string[];
  presentKeys: string[];
} {
  const missingKeys: string[] = [];
  const emptyKeys: string[] = [];
  const presentKeys: string[] = [];

  for (const key of requiredOrTemplateKeys) {
    if (!hasOwn(currentEnv, key) || currentEnv[key] === undefined) {
      missingKeys.push(key);
    } else if (currentEnv[key] === '') {
      emptyKeys.push(key);
    } else {
      presentKeys.push(key);
    }
  }

  return {
    valid: missingKeys.length === 0 && emptyKeys.length === 0,
    missingKeys,
    emptyKeys,
    presentKeys,
  };
}

// ---------------------------------------------------------------------------
// Schema-Validated Environment Parsing (defineEnv)
// ---------------------------------------------------------------------------

function coerceEnvValueForSchema(raw: string, schema: Schema<unknown>): unknown {
  let jsonSchema: JsonSchemaNode;
  try {
    jsonSchema = schema.toJsonSchema();
  } catch {
    return raw;
  }

  const jsonType = jsonSchema.type;
  if (jsonType === 'number' || jsonType === 'integer') {
    const trimmed = raw.trim();
    const num = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(num)) {
      return num;
    }
    return raw;
  }

  if (jsonType === 'boolean') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes' || lower === 'on') return true;
    if (lower === 'false' || lower === '0' || lower === 'no' || lower === 'off') return false;
    return raw;
  }

  if (jsonType === 'array') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = safeJsonParse(trimmed);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // fallback to CSV
      }
    }
    if (trimmed === '') return [];
    return trimmed
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  if (jsonType === 'object') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      try {
        return safeJsonParse(trimmed);
      } catch {
        return raw;
      }
    }
  }

  return raw;
}

export function defineEnv<S extends Record<string, Schema<unknown>>>(
  shape: S,
  source: Record<string, string | undefined> = readRuntimeEnv()
): { [K in keyof S]: S[K] extends Schema<infer T> ? T : never } {
  const result: Record<string, unknown> = {};
  const errors: string[] = [];

  for (const [key, schema] of Object.entries(shape)) {
    if (UNSAFE_CONFIG_KEYS.has(key)) continue;
    const raw = hasOwn(source, key) ? source[key] : undefined;
    const candidate = typeof raw === 'string' ? coerceEnvValueForSchema(raw, schema) : raw;

    const parsed = schema.safeParse(candidate, key);
    if (!parsed.success) {
      for (const issue of parsed.errors) {
        errors.push(`${key}: ${issue.message}`);
      }
    } else {
      result[key] = parsed.data;
    }
  }

  if (errors.length > 0) {
    throw new ValdevraEnvError(`Invalid environment configuration:\n  - ${errors.join('\n  - ')}`);
  }

  return result as { [K in keyof S]: S[K] extends Schema<infer T> ? T : never };
}

// ---------------------------------------------------------------------------
// Schema-Validated Multi-Layer Configuration Engine (Category 25)
// ---------------------------------------------------------------------------

export type ConfigLayerSourceKind =
  | 'default'
  | 'extends'
  | 'base'
  | 'build'
  | 'environment'
  | 'env-var'
  | 'override';

export type EnvValueParserKind = 'string' | 'number' | 'integer' | 'boolean' | 'csv' | 'json';

export interface EnvConfigBinding {
  env: string;
  parser?: EnvValueParserKind;
  secret?: boolean;
  buildTime?: boolean;
  separator?: string;
}

export interface ConfigExplainEntry {
  path: string;
  value: unknown;
  source: ConfigLayerSourceKind;
  secret: boolean;
  envVar?: string;
  layerDetail?: string;
}

export interface ConfigDiagnosticWarning {
  code: string;
  path?: string;
  message: string;
}

export interface ConfigDiagnosticReport {
  environment: AppEnvironment;
  frozen: boolean;
  valid: boolean;
  errorCount: number;
  warningCount: number;
  secretPaths: string[];
  publicPaths: string[];
  envBindingsApplied: Array<{ path: string; envVar: string; applied: boolean; secret: boolean }>;
  warnings: ConfigDiagnosticWarning[];
  layers: Array<{ source: ConfigLayerSourceKind; detail: string; keys: string[] }>;
}

export interface ConfigDiffItem {
  path: string;
  kind: 'added' | 'removed' | 'changed';
  before: unknown;
  after: unknown;
  secret: boolean;
}

export interface ConfigDefinitionOptions<TConfig extends Record<string, any>> {
  schema: AnyConfigSchema<TConfig>;
  environment?: AppEnvironment;
  defaults?: DeepPartial<TConfig>;
  extends?: readonly DeepPartial<TConfig>[];
  base?: DeepPartial<TConfig>;
  build?: DeepPartial<TConfig>;
  environments?: Partial<Record<AppEnvironment, DeepPartial<TConfig>>>;
  envBindings?: Record<string, EnvConfigBinding>;
  envSource?: Record<string, string | undefined>;
  overrides?: DeepPartial<TConfig>;
  secretPaths?: readonly string[];
  publicPaths?: readonly string[];
  freezeOnInit?: boolean;
}

export interface ConfigStore<TConfig extends Record<string, any>> {
  readonly environment: AppEnvironment;
  readonly isFrozen: () => boolean;
  get(): Readonly<TConfig>;
  getAt<T = unknown>(dotPath: string): T | undefined;
  getPublicConfig(): Record<string, unknown>;
  getServerConfig(): Readonly<TConfig>;
  getBuildConfig(): Record<string, unknown>;
  getRuntimeConfig(): Readonly<TConfig>;
  setOverride<T = unknown>(dotPathOrPartial: string | DeepPartial<TConfig>, value?: T): Readonly<TConfig>;
  resetOverrides(): Readonly<TConfig>;
  freeze(): Readonly<TConfig>;
  reload(nextEnvSource?: Record<string, string | undefined>): Readonly<TConfig>;
  subscribe(listener: (next: Readonly<TConfig>, prev: Readonly<TConfig>) => void): () => void;
  toSafeJson(): Record<string, unknown>;
  explain(dotPath: string): ConfigExplainEntry | null;
  diagnose(): ConfigDiagnosticReport;
}

export function mergeConfigLayers<T extends Record<string, any>>(
  ...layers: Array<DeepPartial<T> | Record<string, unknown> | undefined>
): T {
  const target: Record<string, unknown> = {};

  const applyMerge = (
    dest: Record<string, unknown>,
    src: Record<string, unknown>,
    seen: WeakMap<object, Record<string, unknown>>
  ) => {
    seen.set(src, dest);
    for (const [key, val] of Object.entries(src)) {
      if (UNSAFE_CONFIG_KEYS.has(key) || val === undefined) continue;
      if (isPlainRecord(val)) {
        if (seen.has(val)) {
          dest[key] = seen.get(val);
        } else if (isPlainRecord(dest[key])) {
          applyMerge(dest[key] as Record<string, unknown>, val, seen);
        } else {
          const fresh: Record<string, unknown> = {};
          dest[key] = fresh;
          applyMerge(fresh, val, seen);
        }
      } else {
        dest[key] = cloneConfigValue(val);
      }
    }
  };

  for (const layer of layers) {
    if (layer && isPlainRecord(layer)) {
      applyMerge(target, layer as Record<string, unknown>, new WeakMap());
    }
  }

  return target as T;
}

function getAtPath(obj: unknown, dotPath: string): unknown {
  if (!dotPath) return obj;
  const parts = dotPath.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (UNSAFE_CONFIG_KEYS.has(part) || !isPlainRecord(cur)) {
      return undefined;
    }
    if (!hasOwn(cur, part)) {
      return undefined;
    }
    cur = cur[part];
  }
  return cur;
}

function setAtPath(obj: Record<string, unknown>, dotPath: string, value: unknown): void {
  const parts = dotPath.split('.').filter(Boolean);
  if (parts.length === 0) return;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (UNSAFE_CONFIG_KEYS.has(part)) return;
    if (!isPlainRecord(cur[part])) {
      cur[part] = {};
    }
    cur = cur[part] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1];
  if (!UNSAFE_CONFIG_KEYS.has(leaf)) {
    cur[leaf] = cloneConfigValue(value);
  }
}

function flattenLeafPaths(
  obj: unknown,
  prefix = '',
  out: Array<{ path: string; value: unknown }> = []
): Array<{ path: string; value: unknown }> {
  if (!isPlainRecord(obj)) {
    if (prefix) out.push({ path: prefix, value: obj });
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (UNSAFE_CONFIG_KEYS.has(k) || v === undefined) continue;
    const full = prefix ? `${prefix}.${k}` : k;
    if (isPlainRecord(v)) {
      flattenLeafPaths(v, full, out);
    } else {
      out.push({ path: full, value: v });
    }
  }
  return out;
}

function isValdevraSchema<T>(schema: AnyConfigSchema<T>): schema is Schema<T> {
  return typeof (schema as Schema<T>).safeParse === 'function';
}

function validateWithConfigSchema<T>(
  schema: AnyConfigSchema<T>,
  candidate: unknown
): { success: true; data: T } | { success: false; issues: Array<{ path: string; message: string }> } {
  if (isValdevraSchema(schema)) {
    const res = schema.safeParse(candidate, '');
    if (res.success) return { success: true, data: res.data };
    return {
      success: false,
      issues: res.errors.map((e) => ({ path: e.path || 'root', message: e.message })),
    };
  }

  const stdResult = schema['~standard'].validate(candidate);
  if (stdResult instanceof Promise) {
    throw new ValdevraConfigError(
      'Async Standard Schema validators are not supported in synchronous createConfigStore().'
    );
  }
  if (!stdResult.issues) {
    return { success: true, data: stdResult.value };
  }
  return {
    success: false,
    issues: stdResult.issues.map((issue) => ({
      path: issue.path && issue.path.length > 0 ? issue.path.join('.') : 'root',
      message: issue.message,
    })),
  };
}

function parseEnvBindingValue(raw: string, binding: EnvConfigBinding, dotPath: string): unknown {
  const parser = binding.parser ?? 'string';
  if (parser === 'string') return raw;
  if (parser === 'number' || parser === 'integer') {
    const trimmed = raw.trim();
    const num = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(num)) {
      throw new ValdevraConfigError(
        `Environment binding "${binding.env}" for "${dotPath}" expected ${parser}, got "${raw}".`,
        [{ path: dotPath, message: `Invalid ${parser} from env var ${binding.env}` }]
      );
    }
    if (parser === 'integer' && !Number.isInteger(num)) {
      throw new ValdevraConfigError(
        `Environment binding "${binding.env}" for "${dotPath}" expected integer, got "${raw}".`,
        [{ path: dotPath, message: `Invalid integer from env var ${binding.env}` }]
      );
    }
    return num;
  }
  if (parser === 'boolean') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes' || lower === 'on') return true;
    if (lower === 'false' || lower === '0' || lower === 'no' || lower === 'off') return false;
    throw new ValdevraConfigError(
      `Environment binding "${binding.env}" for "${dotPath}" expected boolean, got "${raw}".`,
      [{ path: dotPath, message: `Invalid boolean from env var ${binding.env}` }]
    );
  }
  if (parser === 'csv') {
    const sep = binding.separator ?? ',';
    const trimmed = raw.trim();
    if (!trimmed) return [];
    return trimmed
      .split(sep)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (parser === 'json') {
    try {
      return safeJsonParse(raw);
    } catch {
      throw new ValdevraConfigError(
        `Environment binding "${binding.env}" for "${dotPath}" contained invalid JSON.`,
        [{ path: dotPath, message: `Invalid JSON from env var ${binding.env}` }]
      );
    }
  }
  return raw;
}

function isSecretPath(dotPath: string, secretSet: ReadonlySet<string>): boolean {
  if (secretSet.has(dotPath)) return true;
  for (const candidate of secretSet) {
    if (dotPath.startsWith(`${candidate}.`)) return true;
  }
  const leaf = dotPath.split('.').pop() ?? dotPath;
  return isSensitiveEnvKey(leaf);
}

function isPathAllowed(dotPath: string, allowedPatterns: ReadonlySet<string>): boolean {
  if (allowedPatterns.has(dotPath)) return true;
  for (const prefix of allowedPatterns) {
    if (dotPath.startsWith(`${prefix}.`)) return true;
  }
  return false;
}

function safeSerializeForCompare(value: unknown): string {
  const stack: object[] = [];
  try {
    return JSON.stringify(value, function (this: unknown, _key: string, v: unknown) {
      if (typeof v === 'bigint') return `__bigint__:${v.toString()}`;
      if (v instanceof Error) return { name: v.name, message: v.message };
      if (v instanceof RegExp) return v.toString();
      if (typeof v === 'object' && v !== null) {
        while (stack.length > 0 && stack[stack.length - 1] !== this) {
          stack.pop();
        }
        if (stack.includes(v)) return '[Circular]';
        stack.push(v);
      }
      return v;
    });
  } catch {
    return toSafeString(value, '[Unserializable]');
  }
}

function normDotPath(p: string): string {
  return p.split('.').filter(Boolean).join('.');
}

export function diffConfig(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  secretPaths: readonly string[] = []
): ConfigDiffItem[] {
  const secretSet = new Set(secretPaths.map(normDotPath).filter(Boolean));
  const prevMap = new Map(flattenLeafPaths(prev).map((item) => [item.path, item.value]));
  const nextMap = new Map(flattenLeafPaths(next).map((item) => [item.path, item.value]));
  const allPaths = Array.from(new Set([...prevMap.keys(), ...nextMap.keys()])).sort();
  const diffs: ConfigDiffItem[] = [];

  for (const p of allPaths) {
    const hasPrev = prevMap.has(p);
    const hasNext = nextMap.has(p);
    const before = prevMap.get(p);
    const after = nextMap.get(p);
    const secret = isSecretPath(p, secretSet);
    const safeBefore = secret && before !== undefined ? REDACTED_MARKER : before;
    const safeAfter = secret && after !== undefined ? REDACTED_MARKER : after;

    if (!hasPrev && hasNext) {
      diffs.push({ path: p, kind: 'added', before: undefined, after: safeAfter, secret });
    } else if (hasPrev && !hasNext) {
      diffs.push({ path: p, kind: 'removed', before: safeBefore, after: undefined, secret });
    } else if (safeSerializeForCompare(before) !== safeSerializeForCompare(after)) {
      diffs.push({ path: p, kind: 'changed', before: safeBefore, after: safeAfter, secret });
    }
  }

  return diffs;
}

export function createConfigStore<TConfig extends Record<string, any>>(
  options: ConfigDefinitionOptions<TConfig>
): ConfigStore<TConfig> {
  const envSourceInit = options.envSource ?? readRuntimeEnv();
  const environment = detectAppEnvironment(envSourceInit, options.environment);
  const cleanBindingPath = (raw: string) => {
    const p = normDotPath(raw);
    return p && !p.split('.').some((seg) => UNSAFE_CONFIG_KEYS.has(seg)) ? p : '';
  };
  const secretSet = new Set<string>((options.secretPaths ?? []).map(normDotPath).filter(Boolean));
  const publicSet = new Set<string>((options.publicPaths ?? []).map(normDotPath).filter(Boolean));

  for (const [rawDotPath, binding] of Object.entries(options.envBindings ?? {})) {
    const dotPath = cleanBindingPath(rawDotPath);
    if (dotPath && binding.secret) secretSet.add(dotPath);
  }

  let activeEnvSource: Record<string, string | undefined> = { ...envSourceInit };
  let runtimeOverrides: Record<string, unknown> = options.overrides
    ? cloneConfigValue(options.overrides as Record<string, unknown>)
    : {};
  let frozen = false;
  const listeners = new Set<(next: Readonly<TConfig>, prev: Readonly<TConfig>) => void>();

  interface ResolvedState {
    config: Readonly<TConfig>;
    provenance: Map<string, { source: ConfigLayerSourceKind; envVar?: string; layerDetail?: string }>;
    layers: ConfigDiagnosticReport['layers'];
    envBindingsApplied: ConfigDiagnosticReport['envBindingsApplied'];
    buildLayerObj: Record<string, unknown>;
  }

  const resolveState = (
    envMap: Record<string, string | undefined>,
    overridesObj: Record<string, unknown>
  ): ResolvedState => {
    const provenance = new Map<
      string,
      { source: ConfigLayerSourceKind; envVar?: string; layerDetail?: string }
    >();
    const layers: ConfigDiagnosticReport['layers'] = [];

    const recordLayer = (
      layer: Record<string, unknown> | undefined,
      source: ConfigLayerSourceKind,
      detail: string
    ) => {
      if (!layer) return;
      const leaves = flattenLeafPaths(layer);
      layers.push({
        source,
        detail,
        keys: leaves.map((l) => l.path),
      });
      for (const leaf of leaves) {
        provenance.set(leaf.path, { source, layerDetail: detail });
      }
    };

    const defaultsLayer = options.defaults as Record<string, unknown> | undefined;
    recordLayer(defaultsLayer, 'default', 'defaults');

    const extendsLayers = options.extends ?? [];
    for (let idx = 0; idx < extendsLayers.length; idx++) {
      recordLayer(extendsLayers[idx] as Record<string, unknown>, 'extends', `extends[${idx}]`);
    }

    const baseLayer = options.base as Record<string, unknown> | undefined;
    recordLayer(baseLayer, 'base', 'base');

    const buildLayer = (options.build as Record<string, unknown> | undefined) ?? {};
    recordLayer(options.build as Record<string, unknown> | undefined, 'build', 'build');

    const envSpecificLayer =
      options.environments && hasOwn(options.environments, environment)
        ? (options.environments[environment] as Record<string, unknown> | undefined)
        : undefined;
    recordLayer(envSpecificLayer, 'environment', `environments.${environment}`);

    const envVarsLayer: Record<string, unknown> = {};
    const buildLayerFinal = cloneConfigValue(buildLayer);
    const envBindingsApplied: ConfigDiagnosticReport['envBindingsApplied'] = [];

    for (const [rawDotPath, binding] of Object.entries(options.envBindings ?? {})) {
      const dotPath = cleanBindingPath(rawDotPath);
      if (!dotPath) continue;
      const rawVal = hasOwn(envMap, binding.env) ? envMap[binding.env] : undefined;
      const secret = Boolean(binding.secret) || isSecretPath(dotPath, secretSet);
      if (rawVal !== undefined) {
        const parsed = parseEnvBindingValue(rawVal, binding, dotPath);
        setAtPath(envVarsLayer, dotPath, parsed);
        if (binding.buildTime) {
          setAtPath(buildLayerFinal, dotPath, parsed);
        }
        provenance.set(dotPath, {
          source: 'env-var',
          envVar: binding.env,
          layerDetail: `env:${binding.env}`,
        });
        envBindingsApplied.push({ path: dotPath, envVar: binding.env, applied: true, secret });
      } else {
        envBindingsApplied.push({ path: dotPath, envVar: binding.env, applied: false, secret });
      }
    }
    const envVarKeys = flattenLeafPaths(envVarsLayer).map((l) => l.path);
    if (envVarKeys.length > 0) {
      layers.push({ source: 'env-var', detail: 'envBindings', keys: envVarKeys });
    }

    recordLayer(overridesObj, 'override', 'overrides');

    const merged = mergeConfigLayers<Record<string, unknown>>(
      defaultsLayer,
      ...extendsLayers,
      baseLayer,
      options.build as Record<string, unknown> | undefined,
      envSpecificLayer,
      envVarsLayer,
      overridesObj
    );

    const validated = validateWithConfigSchema(options.schema, merged);
    if (!validated.success) {
      const summary = validated.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
      throw new ValdevraConfigError(
        `Invalid Valdevra configuration for "${environment}" (${summary})`,
        validated.issues
      );
    }

    // Record schema-defaulted keys that were absent in explicit layers
    for (const leaf of flattenLeafPaths(validated.data)) {
      if (!provenance.has(leaf.path)) {
        provenance.set(leaf.path, { source: 'default', layerDetail: 'schema.default' });
      }
    }

    return {
      config: deepFreezeValue(cloneConfigValue(validated.data)),
      provenance,
      layers,
      envBindingsApplied,
      buildLayerObj: deepFreezeValue(buildLayerFinal),
    };
  };

  let current = resolveState(activeEnvSource, runtimeOverrides);
  if (options.freezeOnInit) {
    frozen = true;
  }

  const notifySubscribers = (next: Readonly<TConfig>, prev: Readonly<TConfig>) => {
    for (const fn of listeners) {
      fn(next, prev);
    }
  };

  const redactObject = (obj: unknown, prefix = ''): unknown => {
    if (Array.isArray(obj)) {
      return obj.map((item) => redactObject(item, prefix));
    }
    if (isPlainRecord(obj)) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (UNSAFE_CONFIG_KEYS.has(k)) continue;
        const full = prefix ? `${prefix}.${k}` : k;
        if (v !== undefined && !isPlainRecord(v) && isSecretPath(full, secretSet)) {
          out[k] = REDACTED_MARKER;
        } else if (isPlainRecord(v) && secretSet.has(full)) {
          out[k] = REDACTED_MARKER;
        } else {
          out[k] = redactObject(v, full);
        }
      }
      return out;
    }
    return obj;
  };

  return {
    environment,
    isFrozen: () => frozen,
    get: () => current.config,
    getServerConfig: () => current.config,
    getRuntimeConfig: () => current.config,
    getBuildConfig: () => cloneConfigValue(current.buildLayerObj),
    getAt: <T = unknown>(dotPath: string) => getAtPath(current.config, dotPath) as T | undefined,

    getPublicConfig: () => {
      const out: Record<string, unknown> = {};
      const leaves = flattenLeafPaths(current.config);
      for (const leaf of leaves) {
        const isPublic =
          leaf.path === 'public' ||
          leaf.path.startsWith('public.') ||
          isPathAllowed(leaf.path, publicSet);
        if (!isPublic) continue;
        if (isSecretPath(leaf.path, secretSet)) {
          throw new ValdevraConfigError(
            `Security violation: secret config path "${leaf.path}" cannot be exposed via getPublicConfig().`,
            [{ path: leaf.path, message: 'Secret path included in public config surface' }]
          );
        }
        setAtPath(out, leaf.path, leaf.value);
      }
      return deepFreezeValue(out);
    },

    setOverride: <T = unknown>(
      dotPathOrPartial: string | DeepPartial<TConfig>,
      value?: T
    ) => {
      if (frozen) {
        throw new ValdevraConfigError('Cannot modify configuration after config.freeze() has been called.');
      }
      const nextOverrides = cloneConfigValue(runtimeOverrides);
      if (typeof dotPathOrPartial === 'string') {
        setAtPath(nextOverrides, dotPathOrPartial, value);
      } else if (isPlainRecord(dotPathOrPartial)) {
        const merged = mergeConfigLayers(nextOverrides, dotPathOrPartial);
        Object.keys(nextOverrides).forEach((k) => delete nextOverrides[k]);
        Object.assign(nextOverrides, merged);
      }

      const nextState = resolveState(activeEnvSource, nextOverrides);
      const prevConfig = current.config;
      runtimeOverrides = nextOverrides;
      current = nextState;
      notifySubscribers(current.config, prevConfig);
      return current.config;
    },

    resetOverrides: () => {
      if (frozen) {
        throw new ValdevraConfigError('Cannot reset overrides after config.freeze() has been called.');
      }
      const nextState = resolveState(activeEnvSource, {});
      const prevConfig = current.config;
      runtimeOverrides = {};
      current = nextState;
      notifySubscribers(current.config, prevConfig);
      return current.config;
    },

    freeze: () => {
      frozen = true;
      return current.config;
    },

    reload: (nextEnvSource?: Record<string, string | undefined>) => {
      if (frozen) {
        throw new ValdevraConfigError('Cannot reload configuration after config.freeze() has been called.');
      }
      const candidateEnv = nextEnvSource ? { ...nextEnvSource } : { ...readRuntimeEnv() };
      const nextState = resolveState(candidateEnv, runtimeOverrides);
      const prevConfig = current.config;
      activeEnvSource = candidateEnv;
      current = nextState;
      notifySubscribers(current.config, prevConfig);
      return current.config;
    },

    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    toSafeJson: () => redactObject(current.config) as Record<string, unknown>,

    explain: (dotPath: string): ConfigExplainEntry | null => {
      const normalizedPath = normDotPath(dotPath);
      if (normalizedPath && normalizedPath.split('.').some((seg) => UNSAFE_CONFIG_KEYS.has(seg))) {
        return null;
      }
      const val = getAtPath(current.config, normalizedPath);
      const prov = current.provenance.get(normalizedPath);
      if (val === undefined && !prov) return null;
      const secret = isSecretPath(normalizedPath, secretSet);
      return {
        path: normalizedPath,
        value: secret && val !== undefined ? REDACTED_MARKER : cloneConfigValue(val),
        source: prov?.source ?? 'default',
        secret,
        ...(prov?.envVar ? { envVar: prov.envVar } : {}),
        ...(prov?.layerDetail ? { layerDetail: prov.layerDetail } : {}),
      };
    },

    diagnose: (): ConfigDiagnosticReport => {
      const leaves = flattenLeafPaths(current.config);
      const detectedSecretPaths = Array.from(
        new Set([
          ...secretSet,
          ...leaves.filter((l) => isSecretPath(l.path, secretSet)).map((l) => l.path),
        ])
      ).sort();

      const warnings: ConfigDiagnosticWarning[] = [];
      for (const pubPath of publicSet) {
        if (isSecretPath(pubPath, secretSet)) {
          warnings.push({
            code: 'CFG_PUBLIC_SECRET_OVERLAP',
            path: pubPath,
            message: `Public config path "${pubPath}" overlaps a sensitive or secret path.`,
          });
        }
      }

      if (environment === 'production' && !frozen) {
        warnings.push({
          code: 'CFG_UNFROZEN_IN_PROD',
          message: 'Configuration store is not frozen in production; call store.freeze() after boot.',
        });
      }

      return {
        environment,
        frozen,
        valid: true,
        errorCount: 0,
        warningCount: warnings.length,
        secretPaths: detectedSecretPaths,
        publicPaths: Array.from(publicSet).sort(),
        envBindingsApplied: [...current.envBindingsApplied],
        warnings,
        layers: current.layers.map((l) => ({ ...l, keys: [...l.keys] })),
      };
    },
  };
}

export function defineConfigSchema<TConfig extends Record<string, any>>(
  schema: AnyConfigSchema<TConfig>,
  defaults?: DeepPartial<TConfig>
): {
  schema: AnyConfigSchema<TConfig>;
  defaults?: DeepPartial<TConfig>;
  createStore(
    options?: Omit<ConfigDefinitionOptions<TConfig>, 'schema' | 'defaults'> & {
      defaults?: DeepPartial<TConfig>;
    }
  ): ConfigStore<TConfig>;
} {
  return {
    schema,
    defaults,
    createStore: (options = {}) =>
      createConfigStore({
        ...options,
        schema,
        defaults: options.defaults ?? defaults,
      }),
  };
}

// ---------------------------------------------------------------------------
// Structured Logger
// ---------------------------------------------------------------------------

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  message: string;
  context?: Record<string, unknown>;
}

export interface LoggerOptions {
  service?: string;
  minLevel?: LogLevel;
  format?: 'json' | 'pretty';
  context?: Record<string, unknown>;
  sink?: (entry: StructuredLogEntry, formatted: string) => void;
}

export function createLogger(options: LoggerOptions = {}) {
  const service = options.service ?? 'valdevra';
  const minLevel = options.minLevel ?? 'info';
  const format = options.format ?? 'pretty';
  const baseContext = options.context ?? {};

  function emit(level: LogLevel, message: string, context?: Record<string, unknown>): StructuredLogEntry | null {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[minLevel]) {
      return null;
    }
    const mergedContext =
      Object.keys(baseContext).length > 0 || (context && Object.keys(context).length > 0)
        ? { ...baseContext, ...context }
        : undefined;

    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service,
      message,
      ...(mergedContext ? { context: mergedContext } : {}),
    };

    const formatted =
      format === 'json'
        ? safeSerializeForCompare(entry)
        : `[${entry.timestamp}] ${level.toUpperCase()} (${service}): ${message}${
            mergedContext ? ` ${safeSerializeForCompare(mergedContext)}` : ''
          }`;

    if (options.sink) {
      options.sink(entry, formatted);
    } else if (level === 'error') {
      console.error(formatted);
    } else if (level === 'warn') {
      console.warn(formatted);
    } else {
      console.log(formatted);
    }

    return entry;
  }

  return {
    debug: (message: string, ctx?: Record<string, unknown>) => emit('debug', message, ctx),
    info: (message: string, ctx?: Record<string, unknown>) => emit('info', message, ctx),
    warn: (message: string, ctx?: Record<string, unknown>) => emit('warn', message, ctx),
    error: (message: string, ctx?: Record<string, unknown>) => emit('error', message, ctx),
    child: (extraContext: Record<string, unknown>) =>
      createLogger({
        service,
        minLevel,
        format,
        context: { ...baseContext, ...extraContext },
        sink: options.sink,
      }),
  };
}
