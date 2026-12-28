import { own } from '../../runtimeInternals.ts';
import type { AiMemoryHit } from '../context.ts';
import { ValdevraAiError } from '../types.ts';
import {
  buildTermFrequency,
  cosineSimilarity,
  scoreBm25,
  tokenizeText,
  type AiEmbeddingProvider,
} from './memoryService.ts';

export interface AiDocument {
  readonly id: string;
  readonly title?: string;
  readonly source?: string;
  readonly content: string;
  readonly metadata?: Record<string, unknown>;
}

export interface AiDocumentChunk {
  readonly id: string;
  readonly docId: string;
  readonly index: number;
  readonly content: string;
  readonly title?: string;
  readonly source?: string;
  readonly metadata?: Record<string, unknown>;
  readonly embedding?: number[];
}

export interface ChunkDocumentOptions {
  maxChars?: number;
  overlapChars?: number;
  strategy?: 'paragraph' | 'fixed';
}

function normalizePositiveRagInt(value: number | undefined, fallback: number, min = 1): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(min, Math.floor(fallback));
  }
  const n = Math.floor(value);
  return n >= min ? n : Math.max(min, Math.floor(fallback));
}

function normalizeNonNegativeRagInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return Math.max(0, Math.floor(fallback));
  }
  return Math.max(0, Math.floor(value));
}

function normalizeFiniteRagNumber(
  value: number | undefined,
  fallback: number,
  min = -Infinity,
  max = Infinity
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function cloneMetadata(meta: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  try {
    return structuredClone(meta);
  } catch (err) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Document metadata must be structured-cloneable: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export function chunkDocument(
  doc: AiDocument,
  options: ChunkDocumentOptions = {}
): AiDocumentChunk[] {
  const text = doc.content.trim();
  if (!text) return [];

  const maxChars = normalizePositiveRagInt(options.maxChars, 800, 64);
  const overlapChars = Math.min(
    Math.floor(maxChars / 2),
    normalizeNonNegativeRagInt(options.overlapChars, 100)
  );
  const strategy = options.strategy ?? 'paragraph';

  const slices: string[] = [];

  if (strategy === 'fixed' || text.length <= maxChars) {
    let pos = 0;
    while (pos < text.length) {
      const end = Math.min(text.length, pos + maxChars);
      slices.push(text.slice(pos, end).trim());
      if (end >= text.length) break;
      pos = Math.max(pos + 1, end - overlapChars);
    }
  } else {
    const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let current = '';
    for (const para of paragraphs) {
      if (!current) {
        if (para.length <= maxChars) {
          current = para;
        } else {
          for (const sub of chunkDocument({ ...doc, content: para }, { maxChars, overlapChars, strategy: 'fixed' })) {
            slices.push(sub.content);
          }
        }
        continue;
      }
      if (current.length + 2 + para.length <= maxChars) {
        current = `${current}\n\n${para}`;
      } else {
        slices.push(current);
        const tail = overlapChars > 0 ? current.slice(-overlapChars).trim() : '';
        if (para.length <= maxChars) {
          current = tail && tail.length + 1 + para.length <= maxChars ? `${tail}\n${para}` : para;
        } else {
          current = '';
          for (const sub of chunkDocument({ ...doc, content: para }, { maxChars, overlapChars, strategy: 'fixed' })) {
            slices.push(sub.content);
          }
        }
      }
    }
    if (current) slices.push(current);
  }

  const clonedMeta = cloneMetadata(doc.metadata);
  return slices.map((content, index) => ({
    id: `${doc.id}#chunk_${index}`,
    docId: doc.id,
    index,
    content,
    ...(doc.title !== undefined ? { title: doc.title } : {}),
    ...(doc.source !== undefined ? { source: doc.source } : {}),
    ...(clonedMeta ? { metadata: structuredClone(clonedMeta) } : {}),
  }));
}

export interface AiRetriever {
  readonly id: string;
  retrieve(
    query: string,
    options?: { topK?: number; minScore?: number; filter?: Record<string, unknown> }
  ): Promise<AiMemoryHit[]>;
}

export interface CreateInMemoryVectorStoreOptions {
  id?: string;
  embeddingProvider?: AiEmbeddingProvider;
  vectorWeight?: number;
}

interface StoredChunk extends AiDocumentChunk {
  tokens: string[];
  termFreq: Map<string, number>;
}

export interface AiInMemoryVectorStore extends AiRetriever {
  upsertDocuments(docs: readonly AiDocument[], chunkOptions?: ChunkDocumentOptions): Promise<number>;
  upsertChunks(chunks: readonly AiDocumentChunk[]): Promise<number>;
  deleteDocument(docId: string): number;
  count(): number;
}

export function createInMemoryVectorStore(
  options: CreateInMemoryVectorStoreOptions = {}
): AiInMemoryVectorStore {
  const id = options.id ?? 'valdevra:memory-vector-store';
  const vectorWeight = normalizeFiniteRagNumber(options.vectorWeight, 0.65, 0, 1);
  const chunks = new Map<string, StoredChunk>();

  async function upsertChunks(input: readonly AiDocumentChunk[]): Promise<number> {
    if (input.length === 0) return 0;

    const prepared = input.map((chunk) => {
      if (
        !chunk ||
        typeof chunk.id !== 'string' ||
        !chunk.id.trim() ||
        typeof chunk.content !== 'string' ||
        !chunk.content.trim()
      ) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Chunk id and content must be non-empty');
      }
      return {
        chunk,
        metadata: cloneMetadata(chunk.metadata),
      };
    });

    let embeddings: number[][] | undefined;
    if (options.embeddingProvider) {
      const needEmbed = prepared.filter((p) => !p.chunk.embedding);
      if (needEmbed.length > 0) {
        embeddings = await options.embeddingProvider.embed(needEmbed.map((p) => p.chunk.content));
      }
    }

    let embedCursor = 0;
    for (const { chunk, metadata } of prepared) {
      const vec = chunk.embedding ?? (embeddings ? embeddings[embedCursor++] : undefined);
      const tokens = tokenizeText(chunk.content);
      chunks.set(chunk.id, {
        ...chunk,
        metadata,
        embedding: vec,
        tokens,
        termFreq: buildTermFrequency(tokens),
      });
    }
    return input.length;
  }

  async function upsertDocuments(
    docs: readonly AiDocument[],
    chunkOptions: ChunkDocumentOptions = {}
  ): Promise<number> {
    const allChunks: AiDocumentChunk[] = [];
    for (const doc of docs) {
      for (const ch of chunkDocument(doc, chunkOptions)) {
        allChunks.push(ch);
      }
    }
    return upsertChunks(allChunks);
  }

  function deleteDocument(docId: string): number {
    let removed = 0;
    for (const [cid, chunk] of chunks.entries()) {
      if (chunk.docId === docId) {
        chunks.delete(cid);
        removed += 1;
      }
    }
    return removed;
  }

  async function retrieve(
    query: string,
    opts: { topK?: number; minScore?: number; filter?: Record<string, unknown> } = {}
  ): Promise<AiMemoryHit[]> {
    const topK = normalizePositiveRagInt(opts.topK, 5, 1);
    const minScore = normalizeFiniteRagNumber(opts.minScore, 0);

    const pool = [...chunks.values()].filter((chunk) => {
      if (!opts.filter) return true;
      for (const [k, v] of Object.entries(opts.filter)) {
        if (
          !chunk.metadata ||
          !own.call(chunk.metadata, k) ||
          chunk.metadata[k] !== v
        ) {
          return false;
        }
      }
      return true;
    });

    if (pool.length === 0) return [];

    const queryTokens = tokenizeText(query);
    const bm25Scores = scoreBm25(queryTokens, pool);
    let maxBm25 = 0;
    for (let i = 0; i < bm25Scores.length; i++) {
      if (bm25Scores[i] > maxBm25) maxBm25 = bm25Scores[i];
    }

    let queryVec: number[] | undefined;
    if (options.embeddingProvider && query.trim().length > 0) {
      const out = await options.embeddingProvider.embed([query]);
      queryVec = out[0];
    }

    const hits: AiMemoryHit[] = pool.map((chunk, idx) => {
      const lexicalNorm = maxBm25 > 0 ? bm25Scores[idx] / maxBm25 : 0;
      let score = lexicalNorm;
      if (queryVec && chunk.embedding) {
        const vecSim = Math.max(0, cosineSimilarity(queryVec, chunk.embedding));
        score =
          queryTokens.length > 0
            ? vectorWeight * vecSim + (1 - vectorWeight) * lexicalNorm
            : vecSim;
      }
      return {
        id: chunk.id,
        content: chunk.content,
        score: Number(score.toFixed(6)),
        metadata: {
          ...(chunk.metadata ?? {}),
          docId: chunk.docId,
          chunkIndex: chunk.index,
          ...(chunk.title ? { title: chunk.title } : {}),
          ...(chunk.source ? { source: chunk.source } : {}),
        },
      };
    });

    return hits
      .filter((h) => h.score > 0 && h.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  return {
    id,
    upsertDocuments,
    upsertChunks,
    deleteDocument,
    retrieve,
    count: () => chunks.size,
  };
}

export interface CreateHybridRetrieverOptions {
  id?: string;
  retrievers: AiRetriever[];
  weights?: number[];
  rrfK?: number;
}

export function createHybridRetriever(options: CreateHybridRetrieverOptions): AiRetriever {
  if (options.retrievers.length === 0) {
    throw new ValdevraAiError('INVALID_CONFIG', 'HybridRetriever requires at least one retriever');
  }
  const rrfK = normalizePositiveRagInt(options.rrfK, 60, 1);

  return {
    id: options.id ?? 'valdevra:hybrid-retriever',
    async retrieve(query, opts = {}) {
      const topK = normalizePositiveRagInt(opts.topK, 5, 1);
      const minScore = normalizeFiniteRagNumber(opts.minScore, 0);

      const results = await Promise.all(
        options.retrievers.map((r) => r.retrieve(query, { ...opts, topK: topK * 2 }))
      );

      const fused = new Map<string, { hit: AiMemoryHit; rrf: number }>();
      for (let rIdx = 0; rIdx < results.length; rIdx++) {
        const rawWeight = options.weights?.[rIdx];
        const weight = rawWeight !== undefined && Number.isFinite(rawWeight) ? rawWeight : 1;
        const list = results[rIdx];
        for (let rank = 0; rank < list.length; rank++) {
          const hit = list[rank];
          const contribution = weight / (rrfK + rank + 1);
          const existing = fused.get(hit.id);
          if (existing) {
            existing.rrf += contribution;
          } else {
            fused.set(hit.id, { hit, rrf: contribution });
          }
        }
      }

      return [...fused.values()]
        .map((item) => ({
          ...item.hit,
          score: Number(item.rrf.toFixed(6)),
        }))
        .filter((h) => h.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);
    },
  };
}
