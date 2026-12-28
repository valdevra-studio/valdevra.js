import { isIsoExpired, toSafeIso } from '../../runtimeInternals.ts';
import type { AiMemoryAccessor, AiMemoryHit } from '../context.ts';
import { extractEventText, type AiEvent } from '../events.ts';
import { ValdevraAiError } from '../types.ts';

export interface AiEmbeddingProvider {
  readonly id?: string;
  readonly dimensions?: number;
  embed(texts: string[]): Promise<number[][]> | number[][];
}

export interface AiMemorySessionLike {
  readonly id: string;
  readonly appName: string;
  readonly userId: string;
  readonly events: readonly AiEvent[];
}

export interface AiMemoryEntry {
  readonly id: string;
  readonly appName: string;
  readonly userId: string;
  readonly namespace: string;
  readonly content: string;
  readonly tags: readonly string[];
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: string | null;
}

export interface AddMemoryEntryInput {
  id?: string;
  appName: string;
  userId: string;
  namespace?: string;
  content: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  ttlSeconds?: number;
}

export interface SearchMemoryInput {
  appName?: string;
  userId?: string;
  namespace?: string;
  tags?: string[];
  limit?: number;
  minScore?: number;
}

export interface CreateMemoryServiceOptions {
  embeddingProvider?: AiEmbeddingProvider;
  maxEntries?: number;
  vectorWeight?: number;
}

export interface AiMemoryService extends AiMemoryAccessor {
  addEntry(input: AddMemoryEntryInput): Promise<AiMemoryEntry>;
  addSession(
    session: AiMemorySessionLike,
    options?: { namespace?: string; includeAuthors?: string[]; maxTurns?: number }
  ): Promise<number>;
  search(query: string, options?: SearchMemoryInput): Promise<AiMemoryHit[]>;
  deleteEntry(id: string): Promise<boolean>;
  clearNamespace(input: { appName: string; userId: string; namespace?: string }): Promise<number>;
  listEntries(input: { appName: string; userId?: string; namespace?: string }): Promise<AiMemoryEntry[]>;
  asAccessor(scope: { appName: string; userId?: string; namespace?: string }): AiMemoryAccessor;
}

interface InternalMemoryRecord extends AiMemoryEntry {
  tokens: string[];
  termFreq: Map<string, number>;
  embedding?: number[];
}

let memSeq = 0;

function nextMemoryId(): string {
  memSeq += 1;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `mem_${globalThis.crypto.randomUUID()}`;
  }
  return `mem_${Date.now().toString(36)}_${memSeq.toString(36)}`;
}

export function tokenizeText(text: string): string[] {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9_]+/g, ' ').trim();
  if (!cleaned) return [];
  return cleaned.split(/\s+/).filter((t) => t.length > 0);
}

export function buildTermFrequency(tokens: readonly string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const tok of tokens) {
    tf.set(tok, (tf.get(tok) ?? 0) + 1);
  }
  return tf;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function scoreBm25<
  T extends { tokens: readonly string[]; termFreq: ReadonlyMap<string, number> }
>(queryTokens: readonly string[], docs: readonly T[]): number[] {
  if (docs.length === 0 || queryTokens.length === 0) {
    return docs.map(() => 0);
  }

  const totalDocs = docs.length;
  const avgLen =
    docs.reduce((acc, d) => acc + d.tokens.length, 0) / Math.max(1, totalDocs);
  const k1 = 1.5;
  const b = 0.75;

  const uniqueQuery = [...new Set(queryTokens)];
  const docFreq = new Map<string, number>();
  for (const q of uniqueQuery) {
    let df = 0;
    for (const d of docs) {
      if (d.termFreq.has(q)) df += 1;
    }
    docFreq.set(q, df);
  }

  return docs.map((doc) => {
    const docLen = doc.tokens.length;
    if (docLen === 0) return 0;
    let score = 0;
    for (const q of uniqueQuery) {
      const tf = doc.termFreq.get(q) ?? 0;
      if (tf === 0) continue;
      const df = docFreq.get(q) ?? 0;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      const denom = tf + k1 * (1 - b + b * (docLen / Math.max(1, avgLen)));
      score += idf * ((tf * (k1 + 1)) / denom);
    }
    return score;
  });
}

function toPublicEntry(record: InternalMemoryRecord): AiMemoryEntry {
  return {
    id: record.id,
    appName: record.appName,
    userId: record.userId,
    namespace: record.namespace,
    content: record.content,
    tags: [...record.tags],
    metadata: structuredClone(record.metadata),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    expiresAt: record.expiresAt,
  };
}

export function createMemoryService(
  options: CreateMemoryServiceOptions = {}
): AiMemoryService {
  const entries = new Map<string, InternalMemoryRecord>();
  const maxEntries =
    typeof options.maxEntries === 'number' && Number.isFinite(options.maxEntries)
      ? Math.max(10, Math.floor(options.maxEntries))
      : 10_000;
  const vectorWeight =
    typeof options.vectorWeight === 'number' && Number.isFinite(options.vectorWeight)
      ? Math.max(0, Math.min(1, options.vectorWeight))
      : 0.65;

  function pruneExpired(): void {
    const now = Date.now();
    for (const [id, rec] of entries.entries()) {
      if (isIsoExpired(rec.expiresAt, now)) {
        entries.delete(id);
      }
    }
  }

  async function addEntry(input: AddMemoryEntryInput): Promise<AiMemoryEntry> {
    if (!input.appName.trim() || !input.userId.trim()) {
      throw new ValdevraAiError('INVALID_CONFIG', 'appName and userId are required for memory entries');
    }
    const content = input.content.trim();
    if (!content) {
      throw new ValdevraAiError('INVALID_CONFIG', 'Memory entry content must be non-empty');
    }

    if (
      input.ttlSeconds !== undefined &&
      (!Number.isFinite(input.ttlSeconds) || input.ttlSeconds < 0)
    ) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        'Memory entry ttlSeconds must be a non-negative finite number'
      );
    }
    const expiresAt =
      input.ttlSeconds !== undefined && input.ttlSeconds > 0
        ? toSafeIso(Date.now() + input.ttlSeconds * 1000)
        : null;
    if (input.ttlSeconds !== undefined && input.ttlSeconds > 0 && expiresAt === null) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        'Memory entry ttlSeconds exceeds maximum representable timestamp'
      );
    }

    let metadata: Record<string, unknown>;
    try {
      metadata = input.metadata ? structuredClone(input.metadata) : {};
    } catch (err) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `Memory entry metadata must be structured-cloneable: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err }
      );
    }

    const id = input.id?.trim() || nextMemoryId();
    const tokens = tokenizeText(content);
    let embedding: number[] | undefined;
    if (options.embeddingProvider) {
      const vecs = await options.embeddingProvider.embed([content]);
      embedding = vecs[0];
    }

    pruneExpired();
    const existing = entries.get(id);
    if (!existing && entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey) entries.delete(oldestKey);
    }

    const now = new Date().toISOString();
    const record: InternalMemoryRecord = {
      id,
      appName: input.appName,
      userId: input.userId,
      namespace: input.namespace?.trim() || 'default',
      content,
      tags: [...(input.tags ?? [])],
      metadata,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      expiresAt,
      tokens,
      termFreq: buildTermFrequency(tokens),
      embedding,
    };
    entries.set(id, record);
    return toPublicEntry(record);
  }

  async function addSession(
    session: AiMemorySessionLike,
    opts: { namespace?: string; includeAuthors?: string[]; maxTurns?: number } = {}
  ): Promise<number> {
    const authorFilter = opts.includeAuthors ? new Set(opts.includeAuthors) : null;
    const candidates = session.events.filter((ev) => {
      if (ev.partial || ev.kind === 'model_delta') return false;
      if (ev.kind !== 'user_message' && ev.kind !== 'model_response') return false;
      if (authorFilter && !authorFilter.has(ev.author)) return false;
      return extractEventText(ev).trim().length > 0;
    });

    const maxTurns =
      opts.maxTurns !== undefined && Number.isFinite(opts.maxTurns) && opts.maxTurns >= 0
        ? Math.floor(opts.maxTurns)
        : undefined;
    const slice =
      maxTurns !== undefined
        ? maxTurns > 0
          ? candidates.slice(-maxTurns)
          : []
        : candidates;

    let added = 0;
    for (const ev of slice) {
      const txt = extractEventText(ev).trim();
      if (!txt) continue;
      await addEntry({
        id: `sess_${session.id}_${ev.id}`,
        appName: session.appName,
        userId: session.userId,
        namespace: opts.namespace ?? 'sessions',
        content: `[${ev.author}] ${txt}`,
        tags: ['session', ev.kind],
        metadata: {
          sessionId: session.id,
          eventId: ev.id,
          author: ev.author,
          timestamp: ev.timestamp,
        },
      });
      added += 1;
    }
    return added;
  }

  async function search(
    query: string,
    opts: SearchMemoryInput = {}
  ): Promise<AiMemoryHit[]> {
    pruneExpired();
    const limit =
      typeof opts.limit === 'number' && Number.isFinite(opts.limit)
        ? Math.max(1, Math.floor(opts.limit))
        : 5;
    const minScore =
      typeof opts.minScore === 'number' && Number.isFinite(opts.minScore)
        ? opts.minScore
        : 0;
    const tagSet = opts.tags ? new Set(opts.tags) : null;

    const pool = [...entries.values()].filter((rec) => {
      if (opts.appName && rec.appName !== opts.appName) return false;
      if (opts.userId && rec.userId !== opts.userId) return false;
      if (opts.namespace && rec.namespace !== opts.namespace) return false;
      if (tagSet && !rec.tags.some((t) => tagSet.has(t))) return false;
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
      const res = await options.embeddingProvider.embed([query]);
      queryVec = res[0];
    }

    const scored: AiMemoryHit[] = pool.map((rec, idx) => {
      const lexicalNorm = maxBm25 > 0 ? bm25Scores[idx] / maxBm25 : 0;
      let finalScore = lexicalNorm;
      if (queryVec && rec.embedding) {
        const vecSim = Math.max(0, cosineSimilarity(queryVec, rec.embedding));
        finalScore =
          queryTokens.length > 0
            ? vectorWeight * vecSim + (1 - vectorWeight) * lexicalNorm
            : vecSim;
      }
      return {
        id: rec.id,
        content: rec.content,
        score: Number(finalScore.toFixed(6)),
        metadata: {
          ...structuredClone(rec.metadata),
          namespace: rec.namespace,
          tags: [...rec.tags],
          userId: rec.userId,
        },
      };
    });

    return scored
      .filter((hit) => hit.score > 0 && hit.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  return {
    addEntry,
    addSession,
    search,
    async deleteEntry(id) {
      return entries.delete(id);
    },
    async clearNamespace(input) {
      let removed = 0;
      for (const [id, rec] of entries.entries()) {
        if (rec.appName !== input.appName || rec.userId !== input.userId) continue;
        if (input.namespace && rec.namespace !== input.namespace) continue;
        entries.delete(id);
        removed += 1;
      }
      return removed;
    },
    async listEntries(input) {
      pruneExpired();
      return [...entries.values()]
        .filter((rec) => {
          if (rec.appName !== input.appName) return false;
          if (input.userId && rec.userId !== input.userId) return false;
          if (input.namespace && rec.namespace !== input.namespace) return false;
          return true;
        })
        .map(toPublicEntry);
    },
    asAccessor(scope) {
      return {
        search: (query, opts = {}) =>
          search(query, {
            appName: scope.appName,
            userId: opts.userId ?? scope.userId,
            namespace: opts.namespace ?? scope.namespace,
            limit: opts.limit,
          }),
      };
    },
  };
}
