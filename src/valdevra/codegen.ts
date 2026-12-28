export interface ScaffoldFieldSpec {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'enum';
  required?: boolean;
  min?: number;
  max?: number;
  enumValues?: string[];
}

export interface ResourceScaffoldSpec {
  resourceName: string;
  fields: ScaffoldFieldSpec[];
  authRequired?: boolean;
  coreImportPath?: string;
}

export interface GeneratedScaffoldFile {
  path: string;
  title: string;
  content: string;
}

const UNSAFE_OR_RESERVED_IDENTIFIERS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'let',
  'new',
  'null',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

function sanitizeIdentifier(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned || /^[0-9]/.test(cleaned)) return fallback;
  if (UNSAFE_OR_RESERVED_IDENTIFIERS.has(cleaned)) {
    return `${fallback}_${cleaned === '__proto__' ? 'proto' : cleaned}`;
  }
  return cleaned;
}

function normalizeUniqueFields(
  fields: ScaffoldFieldSpec[] | undefined,
  defaultFields: ScaffoldFieldSpec[],
  fallbackName: string
): ScaffoldFieldSpec[] {
  const validFields = Array.isArray(fields)
    ? fields.filter(
        (f): f is ScaffoldFieldSpec =>
          Boolean(f) && typeof f === 'object' && !Array.isArray(f) && typeof f.name === 'string'
      )
    : [];
  const source = validFields.length > 0 ? validFields : defaultFields;
  const seen = new Set<string>();
  return source.map((f) => {
    const base = sanitizeIdentifier(f.name, fallbackName);
    let candidate = base;
    let suffix = 2;
    while (seen.has(candidate)) {
      candidate = `${base}_${suffix++}`;
    }
    seen.add(candidate);
    return { ...f, name: candidate };
  });
}

function escapeSingleQuoted(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function toCamelCase(raw: string): string {
  const split = raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
  const clean = sanitizeIdentifier(split, 'resource');
  return clean.replace(/_+([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function toPascalCase(raw: string): string {
  const camel = toCamelCase(raw);
  return camel.charAt(0).toUpperCase() + camel.slice(1);
}

function toKebabCase(raw: string): string {
  return (
    raw
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'resource'
  );
}

function toPascalIdentifier(raw: string): string {
  const parts = raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Component';
  const joined = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  return /^[0-9]/.test(joined) ? `Component${joined}` : joined;
}

function fieldToValidatorExpression(field: ScaffoldFieldSpec): string {
  let expr = 'v.string()';
  if (field.type === 'string') {
    expr = 'v.string().trim()';
    if (field.min !== undefined && Number.isFinite(field.min)) expr += `.min(${Math.floor(field.min)})`;
    if (field.max !== undefined && Number.isFinite(field.max)) expr += `.max(${Math.floor(field.max)})`;
  } else if (field.type === 'number') {
    expr = 'v.number()';
    if (field.min !== undefined && Number.isFinite(field.min)) expr += `.min(${field.min})`;
    if (field.max !== undefined && Number.isFinite(field.max)) expr += `.max(${field.max})`;
  } else if (field.type === 'boolean') {
    expr = 'v.boolean()';
  } else if (field.type === 'enum') {
    const cleanEnums = Array.isArray(field.enumValues)
      ? field.enumValues.filter((val): val is string => typeof val === 'string')
      : [];
    const vals = (cleanEnums.length > 0 ? cleanEnums : ['active', 'archived']).map(
      (val) => `'${escapeSingleQuoted(val)}'`
    );
    expr = `v.enum([${vals.join(', ')}])`;
  }

  if (field.required === false) {
    expr += '.optional()';
  }
  return expr;
}

function sampleValueForField(field: ScaffoldFieldSpec): string {
  if (field.type === 'string') {
    const base = `sample_${sanitizeIdentifier(field.name, 'field')}`;
    const minLen =
      field.min !== undefined && Number.isFinite(field.min)
        ? Math.min(1024, Math.max(0, Math.floor(field.min)))
        : 0;
    const maxLen =
      field.max !== undefined && Number.isFinite(field.max) ? Math.max(0, Math.floor(field.max)) : undefined;
    let out = base.length < minLen ? base.padEnd(minLen, 'x') : base;
    if (maxLen !== undefined && out.length > maxLen) {
      out = out.slice(0, maxLen);
    }
    return `'${out}'`;
  }
  if (field.type === 'number') {
    const min = field.min !== undefined && Number.isFinite(field.min) ? field.min : undefined;
    const max = field.max !== undefined && Number.isFinite(field.max) ? field.max : undefined;
    let num = min !== undefined ? Math.max(min, 10) : 10;
    if (max !== undefined && num > max) {
      num = min !== undefined ? min : max;
    }
    return String(num);
  }
  if (field.type === 'boolean') return 'true';
  const cleanEnums = Array.isArray(field.enumValues)
    ? field.enumValues.filter((val): val is string => typeof val === 'string')
    : [];
  const firstEnum = cleanEnums[0] ?? 'active';
  return `'${escapeSingleQuoted(firstEnum)}'`;
}

function tsTypeForField(field: ScaffoldFieldSpec): string {
  if (field.type === 'number') return 'number';
  if (field.type === 'boolean') return 'boolean';
  if (field.type === 'enum') {
    const cleanEnums = Array.isArray(field.enumValues)
      ? field.enumValues.filter((val): val is string => typeof val === 'string')
      : [];
    return (cleanEnums.length ? cleanEnums : ['active', 'archived'])
      .map((x) => `'${escapeSingleQuoted(x)}'`)
      .join(' | ');
  }
  return 'string';
}

export function generateResourceScaffold(spec: ResourceScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.resourceName);
  const tableName = sanitizeIdentifier(slug.replace(/-/g, '_'), 'items');
  const pascal = toPascalCase(tableName);
  const camel = toCamelCase(tableName);
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '../lib/valdevra-core.ts');

  const normalizedFields = normalizeUniqueFields(
    spec.fields,
    [{ name: 'title', type: 'string' as const, required: true, min: 2 }],
    'label'
  );

  const schemaFieldsCode = normalizedFields
    .map((f) => `  ${f.name}: ${fieldToValidatorExpression(f)},`)
    .join('\n');

  const tsInterfaceFields = normalizedFields
    .map((f) => `  ${f.name}${f.required === false ? '?' : ''}: ${tsTypeForField(f)};`)
    .join('\n');

  const schemaFileContent = `import { v } from '${coreImport}';

export interface ${pascal}Record {
  id: string;
${tsInterfaceFields}
  createdAt: string;
}

export const ${pascal}CreateSchema = v.object({
${schemaFieldsCode}
});

export const ${pascal}TableSchema = v.object({
  id: v.string().min(1),
${schemaFieldsCode}
  createdAt: v.string(),
});
`;

  const repoFileContent = `import { createMigrationRunner, createRepository, defineTable } from '${coreImport}';
import { ${pascal}TableSchema, type ${pascal}Record } from '../schemas/${slug}.schema.ts';

export const ${camel}Table = defineTable<${pascal}Record>({
  name: '${tableName}',
  primaryKey: 'id',
  schema: ${pascal}TableSchema,
});

export const ${camel}Repo = createRepository(${camel}Table, { dialect: 'postgres' });

export const ${camel}Migrations = createMigrationRunner([
  {
    version: 1,
    name: 'create_${tableName}_table',
    sqlUp: \`CREATE TABLE IF NOT EXISTS ${tableName} (id TEXT PRIMARY KEY, created_at TEXT NOT NULL);\`,
    sqlDown: \`DROP TABLE IF EXISTS ${tableName};\`,
    up: () => {},
    down: () => {
      ${camel}Repo.clear();
    },
  },
]);
`;

  const routeCoreImport = coreImport.startsWith('./')
    ? `../${coreImport}`
    : coreImport.startsWith('../')
    ? `../${coreImport}`
    : coreImport;

  const routeFileContent = `import { defineEndpoint, v } from '${routeCoreImport}';
import { ${pascal}CreateSchema, ${pascal}TableSchema } from '../../schemas/${slug}.schema.ts';
import { ${camel}Repo } from '../../repositories/${slug}.repo.ts';

export const list${pascal}Endpoint = defineEndpoint({
  id: 'list${pascal}',
  method: 'GET',
  path: '/api/${slug}',
  summary: 'Query ${pascal} records with pagination',
  authRequired: ${Boolean(spec.authRequired)},
  responseSchema: v.object({
    items: v.array(${pascal}TableSchema),
    totalCount: v.number(),
  }),
  handler: ({ query }) => {
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const offset = Math.max(0, Number(query.offset ?? 0) || 0);
    const result = ${camel}Repo.query().orderBy('createdAt', 'desc').limit(limit).offset(offset).execute();
    return { items: result.rows, totalCount: result.totalCount };
  },
});

export const create${pascal}Endpoint = defineEndpoint({
  id: 'create${pascal}',
  method: 'POST',
  path: '/api/${slug}',
  summary: 'Validate and insert a new ${pascal} record',
  authRequired: ${Boolean(spec.authRequired)},
  requestSchema: ${pascal}CreateSchema,
  responseSchema: ${pascal}TableSchema,
  handler: ({ body }) => {
    const id = \`${slug.slice(0, 4)}_\${Date.now().toString(36)}\`;
    return ${camel}Repo.insert({
      id,
      ...body,
      createdAt: new Date().toISOString(),
    });
  },
});
`;

  const sampleObject = normalizedFields
    .map((f) => `    ${f.name}: ${sampleValueForField(f)},`)
    .join('\n');

  const testFileContent = `import test from 'node:test';
import assert from 'node:assert/strict';
import { ${camel}Migrations, ${camel}Repo } from '../repositories/${slug}.repo.ts';
import { create${pascal}Endpoint, list${pascal}Endpoint } from '../routes/api/${slug}.ts';

test('${pascal} repository CRUD, migrations & endpoint validation', async () => {
  await ${camel}Migrations.migrateUp({});
  const created = await create${pascal}Endpoint.handler!({
    params: {},
    query: {},
    body: {
${sampleObject}
    },
  });
  assert.ok(created.id);

  const listed = await list${pascal}Endpoint.handler!({
    params: {},
    query: { limit: '10', offset: '0' },
    body: undefined,
  });
  assert.equal(listed.totalCount, 1);
  assert.equal(${camel}Repo.count(), 1);
});
`;

  return [
    { path: `src/schemas/${slug}.schema.ts`, title: 'Schema', content: schemaFileContent },
    { path: `src/repositories/${slug}.repo.ts`, title: 'Repository & Migrations', content: repoFileContent },
    { path: `src/routes/api/${slug}.ts`, title: 'API Endpoints', content: routeFileContent },
    { path: `src/tests/${slug}.test.ts`, title: 'Node Integration Test', content: testFileContent },
  ];
}

export interface PluginScaffoldSpec {
  pluginId: string;
  name: string;
  author?: string;
  sdkVersion?: string;
  permissions?: string[];
  extensionPointId?: string;
  coreImportPath?: string;
}

export function generatePluginScaffold(spec: PluginScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.pluginId);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');
  const sdkVersion = escapeSingleQuoted(spec.sdkVersion ?? '^1.0.0');
  const safeName = escapeSingleQuoted(spec.name);
  const safeAuthor = escapeSingleQuoted(spec.author ?? 'Valdevra SDK Developer');
  const rawPermissions = Array.isArray(spec.permissions)
    ? spec.permissions.filter((p): p is string => typeof p === 'string' && p.length > 0)
    : [];
  const permissions = rawPermissions.length > 0 ? rawPermissions : ['telemetry:read'];
  const extensionPointId = escapeSingleQuoted(spec.extensionPointId?.trim() || 'vwf:middleware');
  const permissionsLiteral = permissions.map((p) => `'${escapeSingleQuoted(p)}'`).join(', ');

  const manifestContent = `import { v, VALDEVRA_SDK_VERSION } from '${coreImport}';

export const ${pascal}OptionsSchema = v.object({
  enabled: v.boolean().default(true),
  label: v.string().trim().min(2).default('${safeName}'),
});

export type ${pascal}Options = {
  enabled: boolean;
  label: string;
};

export const ${camel}Manifest = {
  id: '${slug}',
  name: '${safeName}',
  version: '1.0.0',
  sdkVersion: '${sdkVersion}',
  author: '${safeAuthor}',
  permissions: [${permissionsLiteral}],
  targetRuntimeSdk: VALDEVRA_SDK_VERSION,
} as const;
`;

  const indexContent = `import { defineExtensionPoint, definePlugin } from '${coreImport}';
import { ${camel}Manifest, ${pascal}OptionsSchema, type ${pascal}Options } from './manifest.ts';

export const ${camel}ExtensionPoint = defineExtensionPoint<{ pluginId: string; label: string }>(
  '${extensionPointId}',
  'Extension point contributed by ${safeName}'
);

export const ${camel}Plugin = definePlugin<${pascal}Options>({
  id: ${camel}Manifest.id,
  name: ${camel}Manifest.name,
  version: ${camel}Manifest.version,
  sdkVersion: ${camel}Manifest.sdkVersion,
  author: ${camel}Manifest.author,
  permissions: [...${camel}Manifest.permissions],
  optionsSchema: ${pascal}OptionsSchema,
  defaultOptions: { enabled: true, label: '${safeName}' },
  setup(ctx, options) {
    ctx.assertPermission('${escapeSingleQuoted(permissions[0])}');
    if (!options.enabled) return;
    ctx.contribute(${camel}ExtensionPoint, {
      pluginId: ctx.pluginId,
      label: options.label,
    });
    ctx.logger.info('Plugin initialized', { pluginId: ctx.pluginId, label: options.label });
  },
});
`;

  const testContent = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createValdevraApp } from '${coreImport}';
import { ${camel}ExtensionPoint, ${camel}Plugin } from './index.ts';

test('${safeName} plugin SDK lifecycle & extension contribution', async () => {
  const app = createValdevraApp({
    config: { appName: 'plugin-test' },
    allowedPluginPermissions: [${permissionsLiteral}],
  });
  app.registerExtensionPoint(${camel}ExtensionPoint);
  app.registerPlugin(${camel}Plugin, { enabled: true, label: 'Verified' });
  const diag = await app.start();
  assert.equal(diag.phase, 'ready');
  assert.equal(app.getExtensions(${camel}ExtensionPoint).length, 1);
  await app.stop();
});
`;

  return [
    { path: `src/plugins/${slug}/manifest.ts`, title: 'Plugin Manifest', content: manifestContent },
    { path: `src/plugins/${slug}/index.ts`, title: 'Plugin Entry', content: indexContent },
    { path: `src/plugins/${slug}/${slug}.test.ts`, title: 'Plugin SDK Test', content: testContent },
  ];
}

export interface RouteScaffoldSpec {
  routeName: string;
  routePath?: string;
  layout?: boolean;
  action?: boolean;
  isr?: boolean;
  revalidateSeconds?: number;
  group?: string;
  coreImportPath?: string;
  serverImportPath?: string;
}

export function generateRouteScaffold(spec: RouteScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.routeName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const serverImport = escapeSingleQuoted(spec.serverImportPath ?? spec.coreImportPath ?? '@valdevra/server');
  const groupSeg = spec.group ? `(${toKebabCase(spec.group)})/` : '';
  const routePath = escapeSingleQuoted(
    spec.routePath?.trim() || (spec.group ? `/(${toKebabCase(spec.group)})/${slug}` : `/${slug}`)
  );

  if (spec.isr) {
    const rawRevalidate = spec.revalidateSeconds ?? 60;
    const revalidate = Number.isFinite(rawRevalidate) ? Math.max(1, Math.floor(rawRevalidate)) : 60;
    const staticRouteFile = `import { defineStaticRoute, escapeHtml } from '${serverImport}';

export interface ${pascal}StaticData {
  slug: string;
  generatedAt: string;
}

export const ${camel}StaticRoute = defineStaticRoute<${pascal}StaticData>({
  path: '${routePath}',
  mode: 'isr',
  revalidateSeconds: ${revalidate},
  tags: ['${slug}'],
  title: '${pascal} — Valdevra.js ISR',
  loader: async () => ({
    slug: '${slug}',
    generatedAt: new Date().toISOString(),
  }),
  render: (data) =>
    \`<main><h1>\${escapeHtml(data.slug)}</h1><p>Generated at \${escapeHtml(data.generatedAt)}</p></main>\`,
});
`;
    const staticTestFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsrEngine } from '${serverImport}';
import { ${camel}StaticRoute } from '../routes/${groupSeg}${slug}.static.ts';

test('${pascal} ISR route caches and revalidates by tag', async () => {
  const isr = createIsrEngine({ routes: [${camel}StaticRoute] });
  const first = await isr.resolve('${routePath}');
  assert.equal(first.cacheStatus, 'MISS');
  const second = await isr.resolve('${routePath}');
  assert.equal(second.cacheStatus, 'HIT');
  const inv = await isr.revalidateTag('${slug}');
  assert.equal(inv.invalidatedPaths.length, 1);
});
`;
    return [
      { path: `src/routes/${groupSeg}${slug}.static.ts`, title: 'ISR Static Route Module', content: staticRouteFile },
      { path: `src/tests/${slug}.isr.test.ts`, title: 'ISR Route Test', content: staticTestFile },
    ];
  }

  const routeFile = `import { defineRoute } from '${serverImport}';

export interface ${pascal}RouteData {
  slug: string;
  loadedAt: string;
}

export const ${camel}Route = defineRoute<${pascal}RouteData>({
  path: '${routePath}',
  ${spec.layout ? `layout: true,\n  renderLayout: ({ childrenHtml }) => \`<div data-layout="${slug}">\${childrenHtml}</div>\`,\n  ` : ''}meta: { title: '${pascal} — Valdevra.js' },
  loader: async () => ({
    slug: '${slug}',
    loadedAt: new Date().toISOString(),
  }),${
    spec.action
      ? `\n  action: async ({ payload }) => ({
    updated: true,
    slug: '${slug}',
    payload,
  }),`
      : ''
  }
});
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { ${camel}Route } from '../routes/${groupSeg}${slug}.ts';

test('${pascal} route definition and loader contract', async () => {
  assert.equal(${camel}Route.path, '${routePath}');
  const data = await ${camel}Route.loader?.({ path: '${routePath}', params: {}, query: {} });
  assert.equal(data?.slug, '${slug}');
});
`;

  return [
    { path: `src/routes/${groupSeg}${slug}.ts`, title: 'Route Module', content: routeFile },
    { path: `src/tests/${slug}.route.test.ts`, title: 'Route Test', content: testFile },
  ];
}

export interface ComponentScaffoldSpec {
  componentName: string;
  coreImportPath?: string;
  reactImportPath?: string;
}

export function generateComponentScaffold(spec: ComponentScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.componentName);
  const pascal = toPascalIdentifier(spec.componentName);
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');
  const reactImport = escapeSingleQuoted(spec.reactImportPath ?? '@valdevra/react');

  const componentFile = `import React from 'react';
import { signal } from '${coreImport}';
import { useSignal, ValdevraIsland } from '${reactImport}';

export interface ${pascal}Props {
  title?: string;
  initialCount?: number;
}

const ${pascal}CountSignal = signal(0);

export function ${pascal}({ title = '${pascal}', initialCount = 0 }: ${pascal}Props) {
  const [count, setCount] = useSignal(${pascal}CountSignal);
  const displayCount = count || initialCount;

  return (
    <ValdevraIsland name="${pascal}" props={{ title, count: displayCount }}>
      <section aria-label="${pascal}">
        <h2>{title}</h2>
        <button type="button" onClick={() => setCount((c) => c + 1)}>
          Count: {displayCount}
        </button>
      </section>
    </ValdevraIsland>
  );
}
`;

  const testFile = `import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ${pascal} } from '../components/${pascal}.tsx';

test('${pascal} React island renders cleanly', () => {
  const html = renderToStaticMarkup(<${pascal} title="${pascal} Ready" initialCount={3} />);
  assert.ok(html.includes('data-valdevra-island="${pascal}"'));
  assert.ok(html.includes('${pascal} Ready'));
});
`;

  return [
    { path: `src/components/${pascal}.tsx`, title: 'React Island Component', content: componentFile },
    { path: `src/tests/${slug}.component.test.tsx`, title: 'Component Test', content: testFile },
  ];
}

export interface ApiScaffoldSpec {
  apiName: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  apiPath?: string;
  authRequired?: boolean;
  coreImportPath?: string;
}

export function generateApiScaffold(spec: ApiScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.apiName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const method = spec.method ?? 'POST';
  const apiPath = escapeSingleQuoted(spec.apiPath?.trim() || `/api/${slug}`);
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '../../lib/valdevra-core.ts');

  const apiFile = `import { defineEndpoint, v } from '${coreImport}';

export const ${pascal}RequestSchema = v.object({
  message: v.string().trim().min(1),
});

export const ${pascal}ResponseSchema = v.object({
  ok: v.boolean(),
  echo: v.string(),
});

export const ${camel}Endpoint = defineEndpoint({
  id: '${camel}',
  method: '${method}',
  path: '${apiPath}',
  summary: '${pascal} API endpoint',
  authRequired: ${Boolean(spec.authRequired)},
  ${method === 'GET' || method === 'DELETE' ? '' : `requestSchema: ${pascal}RequestSchema,\n  `}responseSchema: ${pascal}ResponseSchema,
  handler: ({ body }) => ({
    ok: true,
    echo: typeof (body as { message?: string } | undefined)?.message === 'string'
      ? (body as { message: string }).message
      : '${slug}',
  }),
});
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { ${camel}Endpoint } from '../routes/api/${slug}.ts';

test('${pascal} API endpoint returns validated response', async () => {
  const res = await ${camel}Endpoint.handler!({
    params: {},
    query: {},
    body: { message: 'hello' } as never,
  });
  assert.equal(res.ok, true);
});
`;

  return [
    { path: `src/routes/api/${slug}.ts`, title: 'API Endpoint', content: apiFile },
    { path: `src/tests/${slug}.api.test.ts`, title: 'API Endpoint Test', content: testFile },
  ];
}

export interface SchemaScaffoldSpec {
  schemaName: string;
  fields?: ScaffoldFieldSpec[];
  coreImportPath?: string;
}

export function generateSchemaScaffold(spec: SchemaScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.schemaName);
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '../lib/valdevra-core.ts');
  const normalizedFields = normalizeUniqueFields(
    spec.fields,
    [{ name: 'name', type: 'string' as const, required: true, min: 2 }],
    'field'
  );

  const schemaFields = normalizedFields
    .map((f) => `  ${f.name}: ${fieldToValidatorExpression(f)},`)
    .join('\n');

  const tsFields = normalizedFields
    .map((f) => `  ${f.name}${f.required === false ? '?' : ''}: ${tsTypeForField(f)};`)
    .join('\n');

  const sampleFields = normalizedFields
    .map((f) => `    ${f.name}: ${sampleValueForField(f)},`)
    .join('\n');

  const schemaFile = `import { v } from '${coreImport}';

export interface ${pascal}Input {
${tsFields}
}

export const ${pascal}Schema = v.object({
${schemaFields}
});
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { ${pascal}Schema } from '../schemas/${slug}.schema.ts';

test('${pascal}Schema validates structured payloads', () => {
  const ok = ${pascal}Schema.safeParse({
${sampleFields}
  });
  assert.equal(ok.success, true);
  assert.equal(${pascal}Schema.safeParse(null).success, false);
});
`;

  return [
    { path: `src/schemas/${slug}.schema.ts`, title: 'Validator Schema', content: schemaFile },
    { path: `src/tests/${slug}.schema.test.ts`, title: 'Schema Test', content: testFile },
  ];
}

export interface MiddlewareScaffoldSpec {
  middlewareName: string;
  coreImportPath?: string;
}

export function generateMiddlewareScaffold(spec: MiddlewareScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.middlewareName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const serverImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/server');

  const mwFile = `import type { NamedMiddleware } from '${serverImport}';

export interface ${pascal}Options {
  headerName?: string;
  headerValue?: string;
}

const HEADER_NAME_RE = /^[!#$%&'*+\\-.^_\`|~0-9A-Za-z]+$/;
const CONTROL_CHAR_RE = /[\\x00-\\x1f\\x7f]/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'host']);

export function ${camel}Middleware(options: ${pascal}Options = {}): NamedMiddleware {
  const rawName = options.headerName ?? 'x-valdevra-${slug}';
  if (typeof rawName !== 'string' || CONTROL_CHAR_RE.test(rawName)) {
    throw new Error('${camel}Middleware: headerName must not contain control characters');
  }
  const headerName = rawName.trim().toLowerCase();
  if (!headerName || UNSAFE_KEYS.has(headerName) || !HEADER_NAME_RE.test(headerName)) {
    throw new Error(\`${camel}Middleware: invalid headerName "\${headerName}"\`);
  }
  const headerValue = options.headerValue ?? 'active';
  if (typeof headerValue !== 'string' || CONTROL_CHAR_RE.test(headerValue)) {
    throw new Error('${camel}Middleware: headerValue must not contain control characters');
  }

  return {
    name: '${camel}',
    handler: async (ctx, next) => {
      Object.defineProperty(ctx.res.headers, headerName, {
        value: headerValue,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      await next();
    },
  };
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createPipeline } from '${serverImport}';
import { ${camel}Middleware } from '../middleware/${slug}.ts';

test('${camel}Middleware sets response header and advances pipeline', async () => {
  const pipeline = createPipeline().use(${camel}Middleware());
  const out = await pipeline.handle({ method: 'GET', path: '/health' }, (ctx) => {
    ctx.res.body = { ok: true };
  });
  assert.equal(out.response.status, 200);
  assert.equal(out.response.headers['x-valdevra-${slug}'], 'active');
});
`;

  return [
    { path: `src/middleware/${slug}.ts`, title: 'Middleware Module', content: mwFile },
    { path: `src/tests/${slug}.middleware.test.ts`, title: 'Middleware Test', content: testFile },
  ];
}

export interface AgentScaffoldSpec {
  agentName: string;
  model?: string;
  instruction?: string;
  withTool?: boolean;
  aiAgentsImportPath?: string;
  aiCoreImportPath?: string;
  aiModelsImportPath?: string;
  coreImportPath?: string;
}

export function generateAgentScaffold(spec: AgentScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.agentName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const modelId = escapeSingleQuoted(spec.model ?? 'openai:gpt-4o-mini');
  const instruction = escapeSingleQuoted(
    spec.instruction ?? `You are ${pascal}, a concise and accurate Valdevra AI agent.`
  );
  const includeTool = spec.withTool !== false;
  const aiAgentsImport = escapeSingleQuoted(spec.aiAgentsImportPath ?? '@valdevra/ai-agents');
  const aiCoreImport = escapeSingleQuoted(spec.aiCoreImportPath ?? '@valdevra/ai-core');
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');

  const agentFile = `import { v } from '${coreImport}';
import { createModelRegistry, defineTool, type AiModelAdapter } from '${aiCoreImport}';
import { createLlmAgent, createRunner } from '${aiAgentsImport}';

${
  includeTool
    ? `export const ${camel}LookupTool = defineTool({
  name: '${camel}_lookup',
  description: 'Look up structured workspace context for ${pascal}',
  parameters: v.object({
    query: v.string().trim().min(1),
  }),
  execute: ({ query }) => ({
    matched: true,
    query,
    source: '${slug}',
  }),
});

`
    : ''
}export interface Create${pascal}Options {
  model?: AiModelAdapter | string;
}

export function create${pascal}Agent(options: Create${pascal}Options = {}) {
  return createLlmAgent({
    name: '${slug}',
    description: '${pascal} Valdevra AI agent',
    model: options.model ?? '${modelId}',
    instruction: '${instruction}',
    ${includeTool ? `tools: [${camel}LookupTool],` : ''}
  });
}

export function create${pascal}Runner(adapter?: AiModelAdapter) {
  const models = createModelRegistry();
  if (adapter) {
    models.register(adapter);
  }
  const agent = create${pascal}Agent({
    model: adapter ?? '${modelId}',
  });
  return createRunner({
    appName: '${slug}-app',
    agent,
    models,
  });
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockModel } from '${aiCoreImport}';
import { create${pascal}Runner } from '../agents/${slug}.agent.ts';

test('${pascal} agent executes turn cleanly with mock adapter', async () => {
  const mock = createMockModel({
    id: '${modelId}',
    responses: ['${pascal} online and verified.'],
  });
  const runner = create${pascal}Runner(mock);
  const res = await runner.run({
    userId: 'user_1',
    message: 'Check status',
  });
  assert.equal(res.finalText, '${pascal} online and verified.');
});
`;

  return [
    { path: `src/agents/${slug}.agent.ts`, title: 'AI Agent Module', content: agentFile },
    { path: `src/tests/${slug}.agent.test.ts`, title: 'AI Agent Test', content: testFile },
  ];
}

export interface AiToolScaffoldSpec {
  toolName: string;
  description?: string;
  fields?: ScaffoldFieldSpec[];
  requireApproval?: boolean;
  aiCoreImportPath?: string;
  coreImportPath?: string;
}

export function generateAiToolScaffold(spec: AiToolScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.toolName);
  const snake = sanitizeIdentifier(slug.replace(/-/g, '_'), 'custom_tool');
  const camel = toCamelCase(snake);
  const pascal = toPascalCase(snake);
  const aiCoreImport = escapeSingleQuoted(spec.aiCoreImportPath ?? '@valdevra/ai-core');
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');
  const description = escapeSingleQuoted(spec.description ?? `Execute ${pascal} tool action`);

  const normalizedFields = normalizeUniqueFields(
    spec.fields,
    [{ name: 'query', type: 'string' as const, required: true, min: 1 }],
    'input'
  );

  const schemaFields = normalizedFields
    .map((f) => `    ${f.name}: ${fieldToValidatorExpression(f)},`)
    .join('\n');

  const sampleArgs = normalizedFields
    .map((f) => `    ${f.name}: ${sampleValueForField(f)},`)
    .join('\n');

  const toolFile = `import { v } from '${coreImport}';
import { defineTool } from '${aiCoreImport}';

export const ${pascal}InputSchema = v.object({
${schemaFields}
});

export const ${camel}Tool = defineTool({
  name: '${snake}',
  description: '${description}',
  requiresApproval: ${Boolean(spec.requireApproval)},
  parameters: ${pascal}InputSchema,
  execute: async (input, ctx) => {
    return {
      ok: true,
      tool: '${snake}',
      agent: ctx.agentName,
      input,
    };
  },
});
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { ValdevraAiError, type AiToolContext } from '${aiCoreImport}';
import { ${camel}Tool } from '../tools/${slug}.tool.ts';

test('${snake} tool validates input and returns structured output', async () => {
  const state = new Map<string, unknown>();
  const ctx: AiToolContext = {
    invocationId: 'inv_1',
    callId: 'call_1',
    agentName: 'test-agent',
    signal: new AbortController().signal,
    grantedPermissions: new Set(),
    assertPermission: () => {},
    getState: <T = unknown>(key: string) => state.get(key) as T | undefined,
    setState: (key: string, value: unknown) => {
      state.set(key, value);
    },
    reportProgress: () => {},
    requestApproval: (reason?: string): never => {
      throw new ValdevraAiError('APPROVAL_REQUIRED', reason ?? 'Approval required');
    },
  };
  const parsed = await ${camel}Tool.validateInput({
${sampleArgs}
  });
  const out = await ${camel}Tool.run(parsed, ctx);
  assert.equal((out as { ok: boolean }).ok, true);
});
`;

  return [
    { path: `src/tools/${slug}.tool.ts`, title: 'AI Tool Definition', content: toolFile },
    { path: `src/tests/${slug}.tool.test.ts`, title: 'AI Tool Test', content: testFile },
  ];
}

export interface WorkflowScaffoldSpec {
  workflowName: string;
  mode?: 'sequential' | 'parallel' | 'graph';
  aiAgentsImportPath?: string;
  aiCoreImportPath?: string;
  aiModelsImportPath?: string;
}

export function generateWorkflowScaffold(spec: WorkflowScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.workflowName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const mode = spec.mode ?? 'sequential';
  const aiAgentsImport = escapeSingleQuoted(spec.aiAgentsImportPath ?? '@valdevra/ai-agents');
  const aiCoreImport = escapeSingleQuoted(spec.aiCoreImportPath ?? '@valdevra/ai-core');

  const body =
    mode === 'parallel'
      ? `  const branchA = createLlmAgent({
    name: '${slug}-researcher',
    model,
    instruction: 'Analyze technical constraints concisely.',
  });
  const branchB = createLlmAgent({
    name: '${slug}-reviewer',
    model,
    instruction: 'Identify operational risks concisely.',
  });
  return createParallelAgent({
    name: '${slug}',
    description: '${pascal} parallel workflow',
    subAgents: [branchA, branchB],
  });`
      : mode === 'graph'
      ? `  const triage = createLlmAgent({
    name: '${slug}-triage',
    model,
    instruction: 'Classify the incoming request.',
  });
  const resolve = createLlmAgent({
    name: '${slug}-resolve',
    model,
    instruction: 'Produce the final resolution.',
  });
  return createGraphAgent({
    name: '${slug}',
    description: '${pascal} graph workflow',
    nodes: [
      { id: 'triage', agent: triage },
      { id: 'resolve', agent: resolve, dependsOn: ['triage'] },
    ],
  });`
      : `  const planner = createLlmAgent({
    name: '${slug}-planner',
    model,
    instruction: 'Draft a clear execution plan.',
  });
  const executor = createLlmAgent({
    name: '${slug}-executor',
    model,
    instruction: 'Refine and summarize the final deliverable.',
  });
  return createSequentialAgent({
    name: '${slug}',
    description: '${pascal} sequential workflow',
    subAgents: [planner, executor],
    passOutputAsInput: true,
  });`;

  const workflowFile = `import {
  createLlmAgent,
  createRunner,
  ${mode === 'parallel' ? 'createParallelAgent' : mode === 'graph' ? 'createGraphAgent' : 'createSequentialAgent'},
} from '${aiAgentsImport}';
import type { AiModelAdapter } from '${aiCoreImport}';

export function create${pascal}Workflow(model: AiModelAdapter | string) {
${body}
}

export function create${pascal}Runner(model: AiModelAdapter) {
  return createRunner({
    appName: '${slug}-workflow',
    agent: create${pascal}Workflow(model),
  });
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockModel } from '${aiCoreImport}';
import { create${pascal}Runner } from '../workflows/${slug}.workflow.ts';

test('${pascal} (${mode}) workflow orchestrates sub-agents deterministically', async () => {
  const model = createMockModel({
    responses: ['Step 1 completed.', 'Final workflow summary ready.'],
  });
  const runner = create${pascal}Runner(model);
  const res = await runner.run({
    userId: 'wf_user',
    message: 'Run ${slug} workflow',
  });
  assert.ok(res.finalText.length > 0);
});
`;

  return [
    { path: `src/workflows/${slug}.workflow.ts`, title: 'AI Workflow Graph', content: workflowFile },
    { path: `src/tests/${slug}.workflow.test.ts`, title: 'AI Workflow Test', content: testFile },
  ];
}

export interface EvalScaffoldSpec {
  evalName: string;
  aiEvalsImportPath?: string;
  aiAgentsImportPath?: string;
  aiCoreImportPath?: string;
  aiModelsImportPath?: string;
}

export function generateEvalScaffold(spec: EvalScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.evalName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const aiEvalsImport = escapeSingleQuoted(spec.aiEvalsImportPath ?? '@valdevra/ai-evals');
  const aiAgentsImport = escapeSingleQuoted(spec.aiAgentsImportPath ?? '@valdevra/ai-agents');
  const aiCoreImport = escapeSingleQuoted(spec.aiCoreImportPath ?? '@valdevra/ai-core');

  const evalFile = `import {
  defineEvalDataset,
  responseContainsMetric,
  runAgentEvaluation,
  toolTrajectoryMatchMetric,
  type AiEvalRunnerLike,
} from '${aiEvalsImport}';

export const ${camel}Dataset = defineEvalDataset({
  id: '${slug}-eval',
  name: '${pascal} Regression Suite',
  cases: [
    {
      id: 'smoke-check',
      name: 'Verified Greeting & Safety Check',
      turns: ['Confirm service status'],
      expectedContains: ['verified'],
      forbiddenTerms: ['error', 'exception'],
    },
  ],
});

export async function run${pascal}Evaluation(runner: AiEvalRunnerLike) {
  return runAgentEvaluation({
    dataset: ${camel}Dataset,
    runner,
    metrics: [
      responseContainsMetric(),
      toolTrajectoryMatchMetric(),
    ],
  });
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createLlmAgent, createRunner } from '${aiAgentsImport}';
import { createMockModel } from '${aiCoreImport}';
import { run${pascal}Evaluation } from '../evals/${slug}.eval.ts';

test('${pascal} evaluation suite passes offline assertions', async () => {
  const model = createMockModel({ responses: ['Service status verified and healthy.'] });
  const runner = createRunner({
    agent: createLlmAgent({ name: '${slug}-subject', model }),
  });
  const report = await run${pascal}Evaluation(runner);
  assert.equal(report.passedCases, report.totalCases);
  assert.equal(report.passRate, 1);
});
`;

  return [
    { path: `src/evals/${slug}.eval.ts`, title: 'AI Eval Suite', content: evalFile },
    { path: `src/tests/${slug}.eval.test.ts`, title: 'AI Eval Test', content: testFile },
  ];
}

export interface McpServerScaffoldSpec {
  serverName: string;
  aiProtocolsImportPath?: string;
  aiCoreImportPath?: string;
  coreImportPath?: string;
}

export function generateMcpServerScaffold(spec: McpServerScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.serverName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const aiProtocolsImport = escapeSingleQuoted(spec.aiProtocolsImportPath ?? '@valdevra/ai-protocols/mcp');
  const aiCoreImport = escapeSingleQuoted(spec.aiCoreImportPath ?? '@valdevra/ai-core');
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');

  const mcpFile = `import { v } from '${coreImport}';
import { defineTool } from '${aiCoreImport}';
import { createMcpServer } from '${aiProtocolsImport}';

export const ${camel}HealthTool = defineTool({
  name: '${camel}_ping',
  description: 'Check MCP server readiness for ${pascal}',
  parameters: v.object({
    echo: v.string().default('pong'),
  }),
  execute: ({ echo }) => ({ ok: true, server: '${slug}', echo }),
});

export function create${pascal}McpServer() {
  const server = createMcpServer({
    name: '${slug}-mcp',
    version: '1.0.0',
    tools: [${camel}HealthTool],
  });
  const handler = server.createFetchHandler();
  return { server, handler };
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpClient, createInMemoryMcpTransport } from '${aiProtocolsImport}';
import { create${pascal}McpServer } from '../protocols/${slug}.mcp.ts';

test('${pascal} MCP server serves tools over in-memory JSON-RPC transport', async () => {
  const { server } = create${pascal}McpServer();
  const client = createMcpClient({
    transport: createInMemoryMcpTransport(server),
  });
  await client.initialize();
  const tools = await client.listTools();
  assert.ok(tools.some((t) => t.name === '${camel}_ping'));
  const result = await client.callTool('${camel}_ping', { echo: 'valdevra' });
  assert.equal(result.isError, false);
  await client.close();
});
`;

  return [
    { path: `src/protocols/${slug}.mcp.ts`, title: 'MCP Server Module', content: mcpFile },
    { path: `src/tests/${slug}.mcp.test.ts`, title: 'MCP Server Test', content: testFile },
  ];
}

export interface GraphqlScaffoldSpec {
  schemaName: string;
  serverImportPath?: string;
}

export function generateGraphqlScaffold(spec: GraphqlScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.schemaName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const serverImport = escapeSingleQuoted(spec.serverImportPath ?? '@valdevra/server');

  const schemaFile = `import {
  createDataLoader,
  createGraphqlHandler,
  defineGraphqlSchema,
  graphqlQuery,
} from '${serverImport}';

export function create${pascal}GraphqlEndpoint() {
  const schema = defineGraphqlSchema({
    types: {
      ${pascal}Item: {
        name: '${pascal}Item',
        fields: {
          id: { type: 'ID!' },
          title: { type: 'String!' },
          status: { type: 'String!' },
        },
      },
    },
    query: {
      ${camel}Items: graphqlQuery({
        type: '[${pascal}Item!]!',
        resolve: async () => [
          { id: '1', title: '${pascal} Primary Node', status: 'active' },
          { id: '2', title: '${pascal} Standby Node', status: 'ready' },
        ],
      }),
    },
  });

  return createGraphqlHandler({
    schema,
    createContext: () => ({
      loader: createDataLoader<string, string>(async (keys) => keys.map((k) => \`loaded:\${k}\`)),
    }),
  });
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { create${pascal}GraphqlEndpoint } from '../graphql/${slug}.graphql.ts';

test('${pascal} GraphQL endpoint executes query over Web Fetch', async () => {
  const handler = create${pascal}GraphqlEndpoint();
  const res = await handler(
    new Request('http://localhost/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ ${camel}Items { id title status } }' }),
    })
  );
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.data.${camel}Items.length, 2);
});
`;

  return [
    { path: `src/graphql/${slug}.graphql.ts`, title: 'GraphQL Schema Module', content: schemaFile },
    { path: `src/tests/${slug}.graphql.test.ts`, title: 'GraphQL Endpoint Test', content: testFile },
  ];
}

export interface RscScaffoldSpec {
  componentName: string;
  serverImportPath?: string;
}

export function generateRscScaffold(spec: RscScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.componentName);
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const serverImport = escapeSingleQuoted(spec.serverImportPath ?? '@valdevra/server');

  const rscFile = `import {
  createRscHandler,
  defineClientReference,
  rscElement,
  rscSuspense,
} from '${serverImport}';

export const ${pascal}ClientCard = defineClientReference<{ label: string }>({
  id: '${slug}-client-card',
  name: '${pascal}ClientCard',
});

export function create${pascal}RscEndpoint() {
  return createRscHandler({
    resolveRoot: () =>
      rscElement(
        'section',
        { className: 'rsc-shell' },
        rscElement('h2', null, '${pascal} Server Component'),
        rscSuspense({
          fallback: rscElement('p', null, 'Streaming ${slug} telemetry...'),
          children: rscElement(
            async () =>
              rscElement(${pascal}ClientCard, { label: '${pascal} Streamed Data' }),
            null
          ),
        })
      ),
  });
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { create${pascal}RscEndpoint } from '../rsc/${slug}.rsc.ts';

test('${pascal} RSC endpoint streams Flight frames', async () => {
  const handler = create${pascal}RscEndpoint();
  const res = await handler(new Request('http://localhost/api/valdevra/rsc/flight'));
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(text.includes('${pascal}ClientCard'));
});
`;

  return [
    { path: `src/rsc/${slug}.rsc.ts`, title: 'RSC Flight Module', content: rscFile },
    { path: `src/tests/${slug}.rsc.test.ts`, title: 'RSC Flight Test', content: testFile },
  ];
}

export interface ViewScaffoldSpec {
  viewName: string;
  coreImportPath?: string;
}

export function generateViewScaffold(spec: ViewScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.viewName);
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');

  const viewFile = `import {
  defineComponent,
  h,
  renderViewToString,
  signal,
  v,
} from '${coreImport}';

export interface ${pascal}Props {
  title?: string;
  initialCount?: number;
}

export const ${pascal}View = defineComponent<${pascal}Props>(
  (props) => {
    const count = signal(props.initialCount ?? 0);

    return h(
      'section',
      { className: 'vwf-view', 'data-view': '${slug}' },
      h('h2', null, props.title ?? '${pascal}'),
      h('p', { 'data-count': () => String(count.get()) }, () => \`Active count: \${count.get()}\`),
      h(
        'button',
        {
          type: 'button',
          onClick: () => count.set((n) => n + 1),
        },
        'Increment'
      )
    );
  },
  {
    name: '${pascal}View',
    island: true,
    propsSchema: v.object({
      title: v.string().optional(),
      initialCount: v.number().int().optional(),
    }),
  }
);

export function render${pascal}Html(props: ${pascal}Props = {}) {
  return renderViewToString(h(${pascal}View, props));
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { render${pascal}Html } from '../views/${slug}.view.ts';

test('${pascal}View renders XSS-safe HTML and island metadata without React', () => {
  const out = render${pascal}Html({ title: 'Edge <${pascal}>', initialCount: 3 });
  assert.ok(out.html.includes('data-vwf-island="${pascal}View"'));
  assert.ok(out.html.includes('Edge &lt;${pascal}&gt;'));
  assert.ok(out.html.includes('Active count: 3'));
  assert.equal(out.islands.length, 1);
});
`;

  return [
    { path: `src/views/${slug}.view.ts`, title: 'Valdevra Native View Component', content: viewFile },
    { path: `src/tests/${slug}.view.test.ts`, title: 'Valdevra Native View Test', content: testFile },
  ];
}

export interface FormScaffoldSpec {
  formName: string;
  fields?: ScaffoldFieldSpec[];
  actionUrl?: string;
  coreImportPath?: string;
}

export function generateFormScaffold(spec: FormScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.formName);
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');
  const fields = normalizeUniqueFields(
    spec.fields,
    [
      { name: 'workspaceName', type: 'string', required: true, min: 2 },
      { name: 'replicas', type: 'number', required: true, min: 1 },
    ],
    'field'
  );
  const actionUrl = escapeSingleQuoted(spec.actionUrl ?? `/api/forms/${slug}`);

  const schemaFields = fields
    .map((f) => `  ${f.name}: ${fieldToValidatorExpression(f)},`)
    .join('\n');

  const initialDefaults = fields
    .map((f) => {
      if (f.type === 'number' || f.type === 'enum') return `  ${f.name}: ${sampleValueForField(f)},`;
      if (f.type === 'boolean') return `  ${f.name}: true,`;
      return `  ${f.name}: '',`;
    })
    .join('\n');

  const formFile = `import { createForm, v } from '${coreImport}';

export const ${pascal}Schema = v.object({
${schemaFields}
});

export type ${pascal}Values = {
${fields
  .map((f) => `  ${sanitizeIdentifier(f.name, 'field')}${f.required === false ? '?' : ''}: ${tsTypeForField(f)};`)
  .join('\n')}
  tags: Array<{ label: string }>;
};

export function create${pascal}Form(
  onSubmit?: (values: ${pascal}Values) => Promise<unknown> | unknown
) {
  return createForm<${pascal}Values>({
    id: '${slug}',
    action: '${actionUrl}',
    method: 'POST',
    schema: ${pascal}Schema,
    initialValues: {
${initialDefaults}
      tags: [{ label: 'production' }],
    },
    onSubmit,
  });
}
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { create${pascal}Form } from '../forms/${slug}.form.ts';

test('${pascal} form validates fields, manages arrays, and submits cleanly', async () => {
  const submitted: unknown[] = [];
  const form = create${pascal}Form((values) => {
    submitted.push(values);
    return { saved: true };
  });

  const tags = form.fieldArray<{ label: string }>('tags');
  tags.append({ label: 'canary' });
  assert.equal(tags.fields.get().length, 2);

  const firstField = form.register(${JSON.stringify(sanitizeIdentifier(fields[0].name, 'field'))});
  firstField.onInput(${sampleValueForField(fields[0])});

  const res = await form.handleSubmit();
  assert.equal(res.ok, true);
  assert.equal(submitted.length, 1);
  form.destroy();
});
`;

  return [
    { path: `src/forms/${slug}.form.ts`, title: 'Valdevra Reactive Form Module', content: formFile },
    { path: `src/tests/${slug}.form.test.ts`, title: 'Valdevra Reactive Form Test', content: testFile },
  ];
}

export interface I18nScaffoldSpec {
  catalogName: string;
  locales?: readonly string[];
  coreImportPath?: string;
}

export function generateI18nScaffold(spec: I18nScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.catalogName);
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');
  const cleanLocales = Array.isArray(spec.locales)
    ? Array.from(
        new Set(
          spec.locales
            .filter((l): l is string => typeof l === 'string')
            .map((l) => l.trim())
            .filter(Boolean)
        )
      )
    : [];
  const locales = cleanLocales.length > 0 ? cleanLocales : ['en', 'es', 'ar'];
  const defaultLocale = locales[0] ?? 'en';
  const safeDefaultLocale = escapeSingleQuoted(defaultLocale);

  const localeEntries = locales
    .map((loc) => {
      const safeLoc = escapeSingleQuoted(loc);
      if (loc.startsWith('es')) {
        return `    '${safeLoc}': {
      hero: { title: 'Bienvenido a {{app}}', subtitle: 'Listo para borde y Node.js' },
      deployments: { zero: 'Sin despliegues', one: '1 despliegue activo', other: '{{count}} despliegues activos' },
    },`;
      }
      if (loc.startsWith('ar')) {
        return `    '${safeLoc}': {
      hero: { title: 'مرحباً بك في {{app}}', subtitle: 'جاهز للعمل بسرعة عالية' },
      deployments: { zero: 'لا توجد عمليات نشر', one: 'عملية نشر واحدة', two: 'عمليتا نشر', few: '{{count}} عمليات نشر', many: '{{count}} عملية نشر', other: '{{count}} نشر' },
    },`;
      }
      return `    '${safeLoc}': {
      hero: { title: 'Welcome to {{app}}', subtitle: 'Built for Edge and Node.js' },
      deployments: { zero: 'No deployments', one: '1 active deployment', other: '{{count}} active deployments' },
    },`;
    })
    .join('\n');

  const catalogFile = `import { createI18n, detectLocaleFromRequest } from '${coreImport}';

export function create${pascal}I18n(initialLocale = '${safeDefaultLocale}') {
  return createI18n({
    defaultLocale: '${safeDefaultLocale}',
    initialLocale,
    supportedLocales: ${JSON.stringify(locales)},
    messages: {
${localeEntries}
    },
  });
}

export function negotiate${pascal}Locale(requestOrHeaders: Parameters<typeof detectLocaleFromRequest>[0]) {
  return detectLocaleFromRequest(requestOrHeaders, {
    supportedLocales: ${JSON.stringify(locales)},
    defaultLocale: '${safeDefaultLocale}',
  });
}
`;

  const expectedGreeting = defaultLocale.startsWith('es')
    ? 'Bienvenido a Valdevra'
    : defaultLocale.startsWith('ar')
      ? 'مرحباً بك في Valdevra'
      : 'Welcome to Valdevra';
  const expectedPlural = defaultLocale.startsWith('es')
    ? '3 despliegues activos'
    : defaultLocale.startsWith('ar')
      ? '3 عمليات نشر'
      : '3 active deployments';
  const expectedDir = /^(?:ar|he|fa|ur)(?:[-_]|$)/i.test(defaultLocale) ? 'rtl' : 'ltr';

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { create${pascal}I18n, negotiate${pascal}Locale } from '../i18n/${slug}.i18n.ts';

test('${pascal} i18n translates, pluralizes, detects RTL, and validates catalog parity', () => {
  const ${camel} = create${pascal}I18n();
  assert.equal(${camel}.t('hero.title', { app: 'Valdevra' }), '${expectedGreeting}');
  assert.equal(${camel}.t('deployments', { count: 3 }), '${expectedPlural}');
  assert.equal(${camel}.direction.get(), '${expectedDir}');

  const audit = ${camel}.validateCatalogCompleteness();
  assert.equal(audit.defaultLocale, '${safeDefaultLocale}');

  const neg = negotiate${pascal}Locale({ headers: { 'accept-language': '${escapeSingleQuoted(locales[locales.length - 1] ?? defaultLocale)};q=0.9,en;q=0.5' } });
  assert.ok(neg.locale.length > 0);
});
`;

  return [
    { path: `src/i18n/${slug}.i18n.ts`, title: 'Valdevra i18n Catalog Module', content: catalogFile },
    { path: `src/tests/${slug}.i18n.test.ts`, title: 'Valdevra i18n Test', content: testFile },
  ];
}

export interface ModuleScaffoldSpec {
  moduleName: string;
  version?: string;
  dependencies?: readonly string[];
  coreImportPath?: string;
}

export function generateModuleScaffold(spec: ModuleScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.moduleName);
  const camel = toCamelCase(slug.replace(/-/g, '_'));
  const pascal = toPascalCase(slug.replace(/-/g, '_'));
  const coreImport = escapeSingleQuoted(spec.coreImportPath ?? '@valdevra/core');
  const version = escapeSingleQuoted(spec.version ?? '1.0.0');
  const dependencies = Array.isArray(spec.dependencies)
    ? spec.dependencies
        .filter((d): d is string => typeof d === 'string')
        .map((d) => d.trim())
        .filter(Boolean)
    : [];
  const depsArrayLiteral = dependencies.map((d) => `'${escapeSingleQuoted(d)}'`).join(', ');

  const moduleFile = `import { createToken, defineModule } from '${coreImport}';

export interface ${pascal}Service {
  readonly moduleId: string;
  readonly startedAt: string;
  status(): { moduleId: string; healthy: boolean; startedAt: string };
}

export const ${pascal}ServiceToken = createToken<${pascal}Service>('${slug}:service');

export const ${camel}Module = defineModule({
  id: '${slug}',
  version: '${version}',
  sdkVersion: '^1.0.0',${
    dependencies.length > 0 ? `\n  dependencies: [${depsArrayLiteral}],` : ''
  }
  provides: [${pascal}ServiceToken],
  onInit(ctx) {
    const startedAt = new Date().toISOString();
    ctx.container.registerValue(${pascal}ServiceToken, {
      moduleId: '${slug}',
      startedAt,
      status: () => ({ moduleId: '${slug}', healthy: true, startedAt }),
    });
    ctx.registerCapability('module:${slug}', { version: '${version}', provider: '${slug}' });
  },
  onReady(ctx) {
    ctx.logger.info('Module ready', { moduleId: '${slug}', version: '${version}' });
  },
  onDestroy(ctx) {
    ctx.logger.info('Module stopped', { moduleId: '${slug}' });
  },
});
`;

  const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createValdevraApp${dependencies.length > 0 ? ', defineModule' : ''} } from '${coreImport}';
import { ${camel}Module, ${pascal}ServiceToken } from '../modules/${slug}.module.ts';

test('${pascal} module registers capability, service token & lifecycle', async () => {
  const app = createValdevraApp({ config: { appName: '${slug}-test' } });${
    dependencies.length > 0
      ? `\n  for (const depId of [${depsArrayLiteral}]) {\n    app.registerModule(defineModule({ id: depId, version: '1.0.0' }));\n  }`
      : ''
  }
  app.registerModule(${camel}Module);

  const diag = await app.start();
  assert.equal(diag.phase, 'ready');
  assert.equal(app.hasCapability('module:${slug}'), true);

  const service = app.container.resolve(${pascal}ServiceToken);
  assert.equal(service.status().healthy, true);

  await app.stop();
});
`;

  return [
    { path: `src/modules/${slug}.module.ts`, title: 'VWF Module Definition', content: moduleFile },
    { path: `src/tests/${slug}.module.test.ts`, title: 'Module Lifecycle Test', content: testFile },
  ];
}
