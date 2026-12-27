import {
  adaptSchema,
  type StandardSchemaV1,
  type ZodLikeSchema,
} from '../adapters.ts';
import {
  defineCapability,
  type CapabilityDefinition,
  type CapabilityExecutionContext,
  type createCapabilityRegistry,
} from '../governance.ts';
import { UNSAFE_KEYS } from '../htmlInternals.ts';
import { setOwn } from '../runtimeInternals.ts';
import type { JsonSchemaNode, Schema } from '../validator.ts';
import type { AiInvocationContext } from './context.ts';
import type { AiModelToolDeclaration } from './models.ts';
import { ValdevraAiError } from './types.ts';

export type AiToolSchemaInput<T = unknown> =
  | Schema<T>
  | StandardSchemaV1<unknown, T>
  | ZodLikeSchema<T>;

export interface AiToolContext {
  readonly invocationId: string;
  readonly callId: string;
  readonly agentName: string;
  readonly signal: AbortSignal;
  readonly actorId?: string;
  readonly grantedPermissions: ReadonlySet<string>;
  readonly invocation?: AiInvocationContext;
  assertPermission(permission: string): void;
  getState<T = unknown>(key: string): T | undefined;
  setState(key: string, value: unknown): void;
  reportProgress(percent: number, message?: string): void;
  requestApproval(reason?: string): never;
}

export interface AiToolDefinition<TInput = Record<string, unknown>, TOutput = unknown> {
  name: string;
  description: string;
  parameters?: AiToolSchemaInput<TInput>;
  parametersJsonSchema?: JsonSchemaNode;
  outputSchema?: AiToolSchemaInput<TOutput>;
  requiredPermissions?: string[];
  maxConcurrent?: number;
  timeoutMs?: number;
  requiresApproval?: boolean | ((input: TInput, ctx: AiToolContext) => boolean | Promise<boolean>);
  approvalReason?: string | ((input: TInput, ctx: AiToolContext) => string);
  skipSummarization?: boolean;
  execute: (input: TInput, ctx: AiToolContext) => Promise<TOutput> | TOutput;
  cleanup?: (ctx: AiToolContext) => Promise<void> | void;
}

export interface AiTool<TInput = Record<string, unknown>, TOutput = unknown> {
  readonly name: string;
  readonly description: string;
  readonly requiredPermissions: readonly string[];
  readonly maxConcurrent?: number;
  readonly timeoutMs?: number;
  readonly requiresApproval?: AiToolDefinition<TInput, TOutput>['requiresApproval'];
  readonly approvalReason?: AiToolDefinition<TInput, TOutput>['approvalReason'];
  readonly skipSummarization?: boolean;
  toDeclaration(): AiModelToolDeclaration;
  validateInput(raw: unknown): Promise<TInput>;
  validateOutput(raw: unknown): Promise<TOutput>;
  run(input: TInput, ctx: AiToolContext): Promise<TOutput>;
  cleanup?: (ctx: AiToolContext) => Promise<void> | void;
}

export interface AiToolset {
  readonly id: string;
  getTools(ctx?: Partial<AiToolContext>): Promise<readonly AiTool[]> | readonly AiTool[];
  close?(): Promise<void> | void;
}

function hasToJsonSchema(schema: unknown): schema is Schema<unknown> {
  return (
    typeof schema === 'object' &&
    schema !== null &&
    'toJsonSchema' in schema &&
    typeof (schema as { toJsonSchema?: unknown }).toJsonSchema === 'function'
  );
}

function hasToJsonSchemaAlt(schema: unknown): schema is { toJSONSchema(): JsonSchemaNode } {
  return (
    typeof schema === 'object' &&
    schema !== null &&
    'toJSONSchema' in schema &&
    typeof (schema as { toJSONSchema?: unknown }).toJSONSchema === 'function'
  );
}

function inspectZodDefToJsonSchema(schema: unknown, depth = 0): JsonSchemaNode | null {
  if (depth > 32 || typeof schema !== 'object' || schema === null || !('_def' in schema)) {
    return null;
  }
  const def = (schema as { _def?: Record<string, unknown> })._def;
  if (!def || typeof def !== 'object' || Array.isArray(def)) return null;

  const typeName = String(def.typeName ?? def.type ?? '');
  switch (typeName) {
    case 'ZodString':
    case 'string':
      return { type: 'string' };
    case 'ZodNumber':
    case 'number':
      return { type: 'number' };
    case 'ZodBoolean':
    case 'boolean':
      return { type: 'boolean' };
    case 'ZodEnum':
    case 'enum': {
      const values = Array.isArray(def.values)
        ? def.values
        : Array.isArray(def.entries)
          ? def.entries
          : def.entries && typeof def.entries === 'object'
            ? Object.values(def.entries as Record<string, unknown>)
            : [];
      return { type: 'string', enum: values };
    }
    case 'ZodLiteral':
    case 'literal':
      return { const: def.value };
    case 'ZodArray':
    case 'array': {
      const itemSchema = def.type ?? def.element;
      return {
        type: 'array',
        items: inspectZodDefToJsonSchema(itemSchema, depth + 1) ?? {},
      };
    }
    case 'ZodOptional':
    case 'optional': {
      const inner = inspectZodDefToJsonSchema(def.innerType, depth + 1) ?? {};
      return { ...inner, optional: true };
    }
    case 'ZodNullable':
    case 'nullable': {
      const inner = inspectZodDefToJsonSchema(def.innerType, depth + 1) ?? {};
      return { ...inner, nullable: true };
    }
    case 'ZodDefault':
    case 'default': {
      const inner = inspectZodDefToJsonSchema(def.innerType, depth + 1) ?? {};
      return { ...inner, optional: true };
    }
    case 'ZodObject':
    case 'object': {
      const rawShape =
        typeof def.shape === 'function'
          ? (def.shape as () => Record<string, unknown>)()
          : (def.shape as Record<string, unknown> | undefined);
      const properties: Record<string, JsonSchemaNode> = {};
      const required: string[] = [];
      if (rawShape && typeof rawShape === 'object' && !Array.isArray(rawShape)) {
        for (const [key, fieldSchema] of Object.entries(rawShape)) {
          if (UNSAFE_KEYS.has(key)) continue;
          const node = inspectZodDefToJsonSchema(fieldSchema, depth + 1) ?? {};
          const { optional: isOptional, ...cleanNode } = node;
          setOwn(properties, key, cleanNode);
          if (!isOptional) {
            required.push(key);
          }
        }
      }
      return {
        type: 'object',
        properties,
        ...(required.length > 0 ? { required } : {}),
        additionalProperties: false,
      };
    }
    default:
      return null;
  }
}

export function extractToolJsonSchema(
  schema?: AiToolSchemaInput<unknown>,
  explicit?: JsonSchemaNode
): JsonSchemaNode {
  if (explicit) return explicit;
  if (!schema) {
    return { type: 'object', properties: {}, additionalProperties: true };
  }
  if (hasToJsonSchema(schema)) {
    return schema.toJsonSchema();
  }
  if (hasToJsonSchemaAlt(schema)) {
    return schema.toJSONSchema();
  }
  const zodExtracted = inspectZodDefToJsonSchema(schema);
  if (zodExtracted) {
    return zodExtracted;
  }
  return { type: 'object', properties: {}, additionalProperties: true };
}

export function defineTool<TInput = Record<string, unknown>, TOutput = unknown>(
  def: AiToolDefinition<TInput, TOutput>
): AiTool<TInput, TOutput> {
  if (!def.name.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', 'Tool name must be non-empty');
  }
  if (!def.description.trim()) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Tool "${def.name}" requires a non-empty description`
    );
  }

  const inputValidator = def.parameters
    ? adaptSchema(def.parameters as Schema<TInput>)
    : undefined;
  const outputValidator = def.outputSchema
    ? adaptSchema(def.outputSchema as Schema<TOutput>)
    : undefined;
  const parametersJsonSchema = extractToolJsonSchema(
    def.parameters as AiToolSchemaInput<unknown> | undefined,
    def.parametersJsonSchema
  );
  const perms = [...(def.requiredPermissions ?? [])];

  return {
    name: def.name,
    description: def.description,
    requiredPermissions: perms,
    maxConcurrent: def.maxConcurrent,
    timeoutMs: def.timeoutMs,
    requiresApproval: def.requiresApproval,
    approvalReason: def.approvalReason,
    skipSummarization: def.skipSummarization,

    toDeclaration() {
      return {
        name: def.name,
        description: def.description,
        parametersJsonSchema,
      };
    },

    async validateInput(raw) {
      if (!inputValidator) {
        return (raw ?? {}) as TInput;
      }
      const parsed = await inputValidator.safeParseAsync(raw);
      if (!parsed.success) {
        const msg = parsed.errors.map((e) => `${e.path || 'root'}: ${e.message}`).join('; ');
        throw new ValdevraAiError(
          'TOOL_VALIDATION_ERROR',
          `Invalid arguments for tool "${def.name}": ${msg}`
        );
      }
      return parsed.data;
    },

    async validateOutput(raw) {
      if (!outputValidator) {
        return raw as TOutput;
      }
      const parsed = await outputValidator.safeParseAsync(raw);
      if (!parsed.success) {
        const msg = parsed.errors.map((e) => `${e.path || 'root'}: ${e.message}`).join('; ');
        throw new ValdevraAiError(
          'TOOL_VALIDATION_ERROR',
          `Invalid output from tool "${def.name}": ${msg}`
        );
      }
      return parsed.data;
    },

    async run(input, ctx) {
      for (const perm of perms) {
        ctx.assertPermission(perm);
      }
      return await def.execute(input, ctx);
    },

    cleanup: def.cleanup,
  };
}

export const functionTool = defineTool;

export function toolFromCapability<TInput, TOutput>(
  capability: CapabilityDefinition<TInput, TOutput>,
  overrides: { name?: string; description?: string; parametersJsonSchema?: JsonSchemaNode } = {}
): AiTool<TInput, TOutput> {
  const toolName = overrides.name ?? capability.id.replace(/[:/]/g, '_');
  const description = overrides.description ?? capability.description ?? capability.id;

  return defineTool<TInput, TOutput>({
    name: toolName,
    description,
    parameters: capability.inputSchema as AiToolSchemaInput<TInput> | undefined,
    parametersJsonSchema: overrides.parametersJsonSchema,
    outputSchema: capability.outputSchema as AiToolSchemaInput<TOutput> | undefined,
    requiredPermissions: capability.requiredPermissions
      ? [...capability.requiredPermissions]
      : undefined,
    maxConcurrent: capability.maxConcurrent,
    timeoutMs: capability.timeoutMs,
    async execute(input, ctx) {
      const capCtx: CapabilityExecutionContext = {
        capabilityId: capability.id,
        invocationId: ctx.invocationId,
        actorId: ctx.actorId,
        signal: ctx.signal,
        grantedPermissions: ctx.grantedPermissions,
        assertPermission: (p) => ctx.assertPermission(p),
        reportProgress: (pct, msg) => ctx.reportProgress(pct, msg),
      };
      return await capability.execute(input, capCtx);
    },
    cleanup: capability.cleanup
      ? async (ctx) => {
          await capability.cleanup!({
            capabilityId: capability.id,
            invocationId: ctx.invocationId,
            actorId: ctx.actorId,
            signal: ctx.signal,
            grantedPermissions: ctx.grantedPermissions,
            assertPermission: (p) => ctx.assertPermission(p),
            reportProgress: (pct, msg) => ctx.reportProgress(pct, msg),
          });
        }
      : undefined,
  });
}

export function capabilityFromTool<TInput, TOutput>(
  tool: AiTool<TInput, TOutput>,
  options: { capabilityId?: string } = {}
): CapabilityDefinition<TInput, TOutput> {
  return defineCapability<TInput, TOutput>({
    id: options.capabilityId ?? `ai.tool:${tool.name}`,
    description: tool.description,
    requiredPermissions: [...tool.requiredPermissions],
    maxConcurrent: tool.maxConcurrent,
    timeoutMs: tool.timeoutMs,
    async execute(input, capCtx) {
      const validated = await tool.validateInput(input);
      const localState = new Map<string, unknown>();
      const toolCtx: AiToolContext = {
        invocationId: capCtx.invocationId,
        callId: capCtx.invocationId,
        agentName: 'capability-bridge',
        signal: capCtx.signal,
        actorId: capCtx.actorId,
        grantedPermissions: capCtx.grantedPermissions,
        assertPermission: (p) => capCtx.assertPermission(p),
        getState: <T = unknown>(key: string) => localState.get(key) as T | undefined,
        setState: (key, value) => {
          localState.set(key, value);
        },
        reportProgress: (pct, msg) => capCtx.reportProgress(pct, msg),
        requestApproval: (reason) => {
          throw new ValdevraAiError(
            'APPROVAL_REQUIRED',
            reason ?? `Approval required for tool "${tool.name}"`
          );
        },
      };
      const out = await tool.run(validated, toolCtx);
      return await tool.validateOutput(out);
    },
    cleanup: tool.cleanup
      ? async (capCtx) => {
          await tool.cleanup!({
            invocationId: capCtx.invocationId,
            callId: capCtx.invocationId,
            agentName: 'capability-bridge',
            signal: capCtx.signal,
            actorId: capCtx.actorId,
            grantedPermissions: capCtx.grantedPermissions,
            assertPermission: (p) => capCtx.assertPermission(p),
            getState: () => undefined,
            setState: () => {},
            reportProgress: (pct, msg) => capCtx.reportProgress(pct, msg),
            requestApproval: (reason) => {
              throw new ValdevraAiError('APPROVAL_REQUIRED', reason ?? 'Approval required');
            },
          });
        }
      : undefined,
  });
}

export interface AiToolRegistry {
  register(tool: AiTool<any, any>): AiToolRegistry;
  registerToolset(toolset: AiToolset): AiToolRegistry;
  unregister(name: string): boolean;
  get(name: string): AiTool<any, any> | undefined;
  resolveAll(ctx?: Partial<AiToolContext>): Promise<AiTool<any, any>[]>;
  listStatic(): AiTool<any, any>[];
  close(): Promise<void>;
}

export function createToolRegistry(): AiToolRegistry {
  const tools = new Map<string, AiTool<any, any>>();
  const toolsets = new Map<string, AiToolset>();

  const registry: AiToolRegistry = {
    register(tool) {
      tools.set(tool.name, tool);
      return registry;
    },
    registerToolset(toolset) {
      toolsets.set(toolset.id, toolset);
      return registry;
    },
    unregister(name) {
      return tools.delete(name);
    },
    get(name) {
      return tools.get(name);
    },
    listStatic() {
      return [...tools.values()];
    },
    async resolveAll(ctx) {
      const merged = new Map<string, AiTool<any, any>>(tools);
      for (const ts of toolsets.values()) {
        const dynamicTools = await ts.getTools(ctx);
        for (const t of dynamicTools) {
          merged.set(t.name, t);
        }
      }
      return [...merged.values()];
    },
    async close() {
      const errors: unknown[] = [];
      for (const ts of toolsets.values()) {
        if (ts.close) {
          try {
            await ts.close();
          } catch (err) {
            errors.push(err);
          }
        }
      }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) {
        throw new AggregateError(errors, `Failed to close ${errors.length} toolsets`);
      }
    },
  };

  return registry;
}

export function createStaticToolset(
  id: string,
  tools: readonly AiTool<any, any>[]
): AiToolset {
  const list = [...tools];
  return {
    id,
    getTools() {
      return list;
    },
  };
}

export function filterToolset(
  toolset: AiToolset,
  predicate: (tool: AiTool<any, any>, ctx?: Partial<AiToolContext>) => boolean | Promise<boolean>,
  options: { id?: string } = {}
): AiToolset {
  return {
    id: options.id ?? `${toolset.id}:filtered`,
    async getTools(ctx) {
      const source = await toolset.getTools(ctx);
      const out: AiTool<any, any>[] = [];
      for (const tool of source) {
        if (await predicate(tool, ctx)) {
          out.push(tool);
        }
      }
      return out;
    },
    close: toolset.close ? () => toolset.close!() : undefined,
  };
}

export function createCapabilityToolset(
  registry: ReturnType<typeof createCapabilityRegistry>,
  options: {
    id?: string;
    namespace?: string;
    onlyAuthorized?: boolean;
  } = {}
): AiToolset {
  return {
    id: options.id ?? (options.namespace ? `capabilities:${options.namespace}` : 'capabilities'),
    getTools(ctx) {
      const summaries = registry.list(options.namespace);
      const out: AiTool<any, any>[] = [];
      for (const summary of summaries) {
        if (options.onlyAuthorized && ctx?.grantedPermissions) {
          const allowed = summary.requiredPermissions.every((p) =>
            ctx.grantedPermissions!.has(p)
          );
          if (!allowed) continue;
        }
        const def = registry.get(summary.id);
        if (!def) continue;
        out.push(toolFromCapability(def));
      }
      return out;
    },
  };
}

