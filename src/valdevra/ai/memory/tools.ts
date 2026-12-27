import { utf8Dec } from '../../runtimeInternals.ts';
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

export function createLoadMemoryTool(options: {
  name?: string;
  description?: string;
  memory?: AiMemoryAccessor;
  defaultLimit?: number;
} = {}) {
  const defaultLimit = options.defaultLimit ?? 5;
  return defineTool({
    name: options.name ?? 'load_memory',
    description:
      options.description ??
      'Search long-term memory for relevant user facts, preferences, or prior session context.',
    parameters: v.object({
      query: v.string().min(1),
      limit: v.number().int().min(1).max(25).optional(),
      namespace: v.string().optional(),
    }),
    async execute(input, ctx) {
      const mem = ctx.invocation?.memory ?? options.memory;
      if (!mem) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          'No memory accessor configured on InvocationContext or load_memory tool'
        );
      }
      const hits = await mem.search(input.query, {
        limit: input.limit ?? defaultLimit,
        userId: ctx.invocation?.userId,
        namespace: input.namespace,
      });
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
  return defineTool({
    name: options.name ?? 'save_memory',
    description: 'Persist an important fact or preference into long-term memory.',
    parameters: v.object({
      content: v.string().min(1),
      namespace: v.string().optional(),
      tags: v.array(v.string()).optional(),
    }),
    async execute(input, ctx) {
      const saved = await options.memoryService.addEntry({
        appName: ctx.invocation?.appName ?? options.appName ?? 'valdevra-ai',
        userId: ctx.invocation?.userId ?? ctx.actorId ?? 'anonymous',
        namespace: input.namespace ?? options.defaultNamespace ?? 'facts',
        content: input.content,
        tags: input.tags,
      });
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
  const resolveArtifacts = (ctx: { invocation?: { artifacts?: AiArtifactAccessor } }): AiArtifactAccessor => {
    const acc = ctx.invocation?.artifacts ?? options.artifacts;
    if (!acc) {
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
      const versions = await acc.listVersions(input.key);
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
  const bundle = createArtifactTools({ artifacts: options.artifacts });
  return createStaticToolset(options.id ?? 'valdevra:artifacts', bundle.all);
}

export function createRetrievalTool(options: {
  name?: string;
  description?: string;
  retriever: AiRetriever;
  defaultTopK?: number;
}) {
  const defaultTopK = options.defaultTopK ?? 5;
  return defineTool({
    name: options.name ?? 'retrieve_knowledge',
    description:
      options.description ??
      'Retrieve grounded knowledge chunks and source citations matching a query.',
    parameters: v.object({
      query: v.string().min(1),
      topK: v.number().int().min(1).max(20).optional(),
    }),
    async execute(input) {
      const hits = await options.retriever.retrieve(input.query, {
        topK: input.topK ?? defaultTopK,
      });
      return {
        hits,
        citations: hits.map((h) => ({
          id: h.id,
          source: h.metadata?.source ?? h.metadata?.title ?? h.id,
          score: h.score,
        })),
      };
    },
  });
}
