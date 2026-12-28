import { isPlainObject, sanitizeFiniteInt, utf8Dec } from '../../runtimeInternals.ts';
import { v } from '../../validator.ts';
import type { AiArtifactAccessor, AiMemoryAccessor } from '../context.ts';
import {
  createStaticToolset,
  defineTool,
  type AiTool,
  type AiToolset,
} from '../tools.ts';
import { ValdevraAiError } from '../types.ts';
import type { AiMemoryService } from './memoryService.ts';
import type { AiRetriever } from './rag.ts';

function clampPositiveInt(value: unknown, fallback: number, max: number): number {
  return Math.min(max, sanitizeFiniteInt(value, fallback, 1));
}

function assertOptionalNonEmptyString(
  value: unknown,
  fallback: string,
  label: string
): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', `${label} must be a non-empty string`);
  }
  return value;
}

function isValidArtifactAccessor(value: unknown): value is AiArtifactAccessor {
  return (
    isPlainObject(value) &&
    typeof value.save === 'function' &&
    typeof value.load === 'function' &&
    typeof value.listVersions === 'function'
  );
}

export function createLoadMemoryTool(options: {
  name?: string;
  description?: string;
  memory?: AiMemoryAccessor;
  defaultLimit?: number;
} = {}) {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createLoadMemoryTool options must be a plain object'
    );
  }
  if (
    options.memory !== undefined &&
    (!isPlainObject(options.memory) || typeof options.memory.search !== 'function')
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'load_memory memory accessor must provide a search function'
    );
  }
  const name = assertOptionalNonEmptyString(options.name, 'load_memory', 'load_memory name');
  const description = assertOptionalNonEmptyString(
    options.description,
    'Search long-term memory for relevant user facts, preferences, or prior session context.',
    'load_memory description'
  );
  const defaultLimit = clampPositiveInt(options.defaultLimit, 5, 25);
  return defineTool({
    name,
    description,
    parameters: v.object({
      query: v.string().min(1),
      limit: v.number().int().min(1).max(25).optional(),
      namespace: v.string().optional(),
    }),
    async execute(input, ctx) {
      const mem = ctx.invocation?.memory ?? options.memory;
      if (!mem || !isPlainObject(mem) || typeof mem.search !== 'function') {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          'No memory accessor configured on InvocationContext or load_memory tool'
        );
      }
      const rawHits = await mem.search(input.query, {
        limit: input.limit ?? defaultLimit,
        userId: ctx.invocation?.userId,
        namespace: input.namespace,
      });
      const hits = Array.isArray(rawHits) ? rawHits.filter((h) => isPlainObject(h)) : [];
      return { hits, count: hits.length };
    },
  });
}

export function createSaveMemoryTool(options: {
  name?: string;
  memoryService: AiMemoryService;
  appName?: string;
  defaultNamespace?: string;
}) {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createSaveMemoryTool options must be a plain object'
    );
  }
  if (
    !isPlainObject(options.memoryService) ||
    typeof options.memoryService.addEntry !== 'function'
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'save_memory requires a memoryService with an addEntry function'
    );
  }
  const name = assertOptionalNonEmptyString(options.name, 'save_memory', 'save_memory name');
  const appName = assertOptionalNonEmptyString(
    options.appName,
    'valdevra-ai',
    'save_memory appName'
  );
  const defaultNamespace = assertOptionalNonEmptyString(
    options.defaultNamespace,
    'facts',
    'save_memory defaultNamespace'
  );
  return defineTool({
    name,
    description: 'Persist an important fact or preference into long-term memory.',
    parameters: v.object({
      content: v.string().min(1),
      namespace: v.string().optional(),
      tags: v.array(v.string()).optional(),
    }),
    async execute(input, ctx) {
      const saved = await options.memoryService.addEntry({
        appName: ctx.invocation?.appName ?? appName,
        userId: ctx.invocation?.userId ?? ctx.actorId ?? 'anonymous',
        namespace: input.namespace ?? defaultNamespace,
        content: input.content,
        tags: input.tags,
      });
      if (
        !isPlainObject(saved) ||
        typeof saved.id !== 'string' ||
        typeof saved.namespace !== 'string'
      ) {
        throw new ValdevraAiError(
          'TOOL_EXECUTION_ERROR',
          'memoryService.addEntry returned an invalid record'
        );
      }
      return { id: saved.id, namespace: saved.namespace, createdAt: saved.createdAt };
    },
  });
}

export function createArtifactTools(options: {
  artifacts?: AiArtifactAccessor;
} = {}): {
  saveArtifact: AiTool<any, any>;
  loadArtifact: AiTool<any, any>;
  listArtifactVersions: AiTool<any, any>;
  all: AiTool<any, any>[];
} {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createArtifactTools options must be a plain object'
    );
  }
  if (options.artifacts !== undefined && !isValidArtifactAccessor(options.artifacts)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'artifact tools accessor must provide save, load, and listVersions functions'
    );
  }
  const resolveArtifacts = (ctx: {
    invocation?: { artifacts?: AiArtifactAccessor };
  }): AiArtifactAccessor => {
    const acc = ctx.invocation?.artifacts ?? options.artifacts;
    if (!isValidArtifactAccessor(acc)) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        'No artifact accessor configured on InvocationContext or artifact tools'
      );
    }
    return acc;
  };

  const saveArtifact = defineTool({
    name: 'save_artifact',
    description: 'Save text or UTF-8 content as a versioned artifact.',
    parameters: v.object({
      key: v.string().min(1),
      content: v.string(),
      contentType: v.string().optional(),
    }),
    async execute(input, ctx) {
      const acc = resolveArtifacts(ctx);
      return await acc.save({
        key: input.key,
        data: input.content,
        contentType: input.contentType ?? 'text/plain; charset=utf-8',
      });
    },
  });

  const loadArtifact = defineTool({
    name: 'load_artifact',
    description: 'Load a versioned artifact by key and optional version.',
    parameters: v.object({
      key: v.string().min(1),
      version: v.number().int().min(1).optional(),
    }),
    async execute(input, ctx) {
      const acc = resolveArtifacts(ctx);
      const res = await acc.load(input.key, input.version);
      if (!res) {
        return { found: false, key: input.key };
      }
      if (!isPlainObject(res) || !(res.data instanceof Uint8Array)) {
        throw new ValdevraAiError(
          'TOOL_EXECUTION_ERROR',
          'Artifact accessor load returned invalid binary data'
        );
      }
      return {
        found: true,
        key: input.key,
        version: res.version,
        contentType: res.contentType,
        text: utf8Dec.decode(res.data),
      };
    },
  });

  const listArtifactVersions = defineTool({
    name: 'list_artifact_versions',
    description: 'List available version numbers for an artifact key.',
    parameters: v.object({
      key: v.string().min(1),
    }),
    async execute(input, ctx) {
      const acc = resolveArtifacts(ctx);
      const rawVersions = await acc.listVersions(input.key);
      const versions = Array.isArray(rawVersions)
        ? rawVersions.filter(
            (ver) => typeof ver === 'number' && Number.isSafeInteger(ver) && ver >= 1
          )
        : [];
      return { key: input.key, versions };
    },
  });

  return {
    saveArtifact,
    loadArtifact,
    listArtifactVersions,
    all: [saveArtifact, loadArtifact, listArtifactVersions],
  };
}

export function createArtifactToolset(options: {
  id?: string;
  artifacts?: AiArtifactAccessor;
} = {}): AiToolset {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createArtifactToolset options must be a plain object'
    );
  }
  const id = assertOptionalNonEmptyString(
    options.id,
    'valdevra:artifacts',
    'artifact toolset id'
  );
  const bundle = createArtifactTools({ artifacts: options.artifacts });
  return createStaticToolset(id, bundle.all);
}

export function createRetrievalTool(options: {
  name?: string;
  description?: string;
  retriever: AiRetriever;
  defaultTopK?: number;
}) {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createRetrievalTool options must be a plain object'
    );
  }
  if (
    !isPlainObject(options.retriever) ||
    typeof options.retriever.retrieve !== 'function'
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'retrieve_knowledge requires a retriever with a retrieve function'
    );
  }
  const name = assertOptionalNonEmptyString(
    options.name,
    'retrieve_knowledge',
    'retrieve_knowledge name'
  );
  const description = assertOptionalNonEmptyString(
    options.description,
    'Retrieve grounded knowledge chunks and source citations matching a query.',
    'retrieve_knowledge description'
  );
  const defaultTopK = clampPositiveInt(options.defaultTopK, 5, 20);
  return defineTool({
    name,
    description,
    parameters: v.object({
      query: v.string().min(1),
      topK: v.number().int().min(1).max(20).optional(),
    }),
    async execute(input) {
      const rawHits = await options.retriever.retrieve(input.query, {
        topK: input.topK ?? defaultTopK,
      });
      const hits = Array.isArray(rawHits) ? rawHits.filter((h) => isPlainObject(h)) : [];
      return {
        hits,
        citations: hits.map((h) => {
          const meta = isPlainObject(h.metadata) ? h.metadata : undefined;
          const id = typeof h.id === 'string' ? h.id : '';
          const score =
            typeof h.score === 'number' && Number.isFinite(h.score) ? h.score : 0;
          return {
            id,
            source: meta?.source ?? meta?.title ?? id,
            score,
          };
        }),
      };
    },
  });
}
