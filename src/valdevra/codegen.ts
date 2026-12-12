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

function sanitizeIdentifier(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned || /^[0-9]/.test(cleaned)) return fallback;
  return cleaned;
}

function toCamelCase(raw: string): string {
  const clean = sanitizeIdentifier(raw.toLowerCase(), 'resource');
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
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'resource'
  );
}

function fieldToValidatorExpression(field: ScaffoldFieldSpec): string {
  let expr = 'v.string()';
  if (field.type === 'string') {
    expr = 'v.string().trim()';
    if (field.min !== undefined) expr += `.min(${Math.floor(field.min)})`;
    if (field.max !== undefined) expr += `.max(${Math.floor(field.max)})`;
  } else if (field.type === 'number') {
    expr = 'v.number()';
    if (field.min !== undefined) expr += `.min(${field.min})`;
    if (field.max !== undefined) expr += `.max(${field.max})`;
  } else if (field.type === 'boolean') {
    expr = 'v.boolean()';
  } else if (field.type === 'enum') {
    const vals = (field.enumValues && field.enumValues.length > 0
      ? field.enumValues
      : ['active', 'archived']
    ).map((val) => `'${val.replace(/'/g, '')}'`);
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
    const minLen = field.min !== undefined ? Math.floor(field.min) : 0;
    const padded = base.length < minLen ? base.padEnd(minLen, 'x') : base;
    return `'${padded}'`;
  }
  if (field.type === 'number') return String(field.min !== undefined ? Math.max(field.min, 10) : 10);
  if (field.type === 'boolean') return 'true';
  const firstEnum = field.enumValues?.[0] ?? 'active';
  return `'${firstEnum.replace(/'/g, '')}'`;
}

export function generateResourceScaffold(spec: ResourceScaffoldSpec): GeneratedScaffoldFile[] {
  const slug = toKebabCase(spec.resourceName);
  const tableName = sanitizeIdentifier(slug.replace(/-/g, '_'), 'items');
  const pascal = toPascalCase(tableName);
  const camel = toCamelCase(tableName);
  const coreImport = spec.coreImportPath ?? '../lib/valdevra-core.ts';

  const normalizedFields =
    spec.fields.length > 0
      ? spec.fields.map((f) => ({
          ...f,
          name: sanitizeIdentifier(f.name, 'label'),
        }))
      : [{ name: 'title', type: 'string' as const, required: true, min: 2 }];

  const schemaFieldsCode = normalizedFields
    .map((f) => `  ${f.name}: ${fieldToValidatorExpression(f)},`)
    .join('\n');

  const tsInterfaceFields = normalizedFields
    .map((f) => {
      const tsType =
        f.type === 'number'
          ? 'number'
          : f.type === 'boolean'
          ? 'boolean'
          : f.type === 'enum'
          ? (f.enumValues?.length ? f.enumValues : ['active', 'archived'])
              .map((x) => `'${x.replace(/'/g, '')}'`)
              .join(' | ')
          : 'string';
      return `  ${f.name}${f.required === false ? '?' : ''}: ${tsType};`;
    })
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
  const coreImport = spec.coreImportPath ?? '@valdevra/core';
  const sdkVersion = spec.sdkVersion ?? '^1.0.0';
  const permissions = spec.permissions && spec.permissions.length > 0 ? spec.permissions : ['telemetry:read'];
  const extensionPointId = spec.extensionPointId?.trim() || 'vwf:middleware';
  const permissionsLiteral = permissions.map((p) => `'${p.replace(/'/g, '')}'`).join(', ');

  const manifestContent = `import { v, VALDEVRA_SDK_VERSION } from '${coreImport}';

export const ${pascal}OptionsSchema = v.object({
  enabled: v.boolean().default(true),
  label: v.string().trim().min(2).default('${spec.name.replace(/'/g, '')}'),
});

export type ${pascal}Options = {
  enabled: boolean;
  label: string;
};

export const ${camel}Manifest = {
  id: '${slug}',
  name: '${spec.name.replace(/'/g, '')}',
  version: '1.0.0',
  sdkVersion: '${sdkVersion}',
  author: '${(spec.author ?? 'Valdevra SDK Developer').replace(/'/g, '')}',
  permissions: [${permissionsLiteral}],
  targetRuntimeSdk: VALDEVRA_SDK_VERSION,
} as const;
`;

  const indexContent = `import { defineExtensionPoint, definePlugin } from '${coreImport}';
import { ${camel}Manifest, ${pascal}OptionsSchema, type ${pascal}Options } from './manifest.ts';

export const ${camel}ExtensionPoint = defineExtensionPoint<{ pluginId: string; label: string }>(
  '${extensionPointId}',
  'Extension point contributed by ${spec.name.replace(/'/g, '')}'
);

export const ${camel}Plugin = definePlugin<${pascal}Options>({
  id: ${camel}Manifest.id,
  name: ${camel}Manifest.name,
  version: ${camel}Manifest.version,
  sdkVersion: ${camel}Manifest.sdkVersion,
  author: ${camel}Manifest.author,
  permissions: [...${camel}Manifest.permissions],
  optionsSchema: ${pascal}OptionsSchema,
  defaultOptions: { enabled: true, label: '${spec.name.replace(/'/g, '')}' },
  setup(ctx, options) {
    ctx.assertPermission('${permissions[0].replace(/'/g, '')}');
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

test('${spec.name.replace(/'/g, '')} plugin SDK lifecycle & extension contribution', async () => {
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

