import { isIsoExpired, isPlainObject, toSafeIso } from '../../runtimeInternals.ts';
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
  if (typeof text !== 'string') return [];
  const cleaned = text.toLowerCase().replace(/[^a-z0-9_]+/g, ' ').trim();
  if (!cleaned) return [];
  return cleaned.split(/\s+/).filter((t) => t.length > 0);
}

export function buildTermFrequency(tokens: readonly string[]): Map<string, number> {
  const tf = new Map<string, number>();
  if (!Array.isArray(tokens)) return tf;
  for (const tok of tokens) {
    if (typeof tok !== 'string') continue;
    tf.set(tok, (tf.get(tok) ?? 0) + 1);
  }
  return tf;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i];
    const bv = b[i];
    if (typeof av !== 'number' || typeof bv !== 'number' || !Number.isFinite(av) || !Number.isFinite(bv)) {
      return 0;
    }
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function scoreBm25<
  T extends { tokens: readonly string[]; termFreq: ReadonlyMap<string, number> }
>(queryTokens: readonly string[], docs: readonly T[]): number[] {
  if (!Array.isArray(docs) || docs.length === 0 || !Array.isArray(queryTokens) || queryTokens.length === 0) {
    return Array.isArray(docs) ? docs.map(() => 0) : [];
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
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createMemoryService options must be a plain object');
  }
  const embeddingProvider: AiEmbeddingProvider | undefined =
    options.embeddingProvider !== undefined
      ? isPlainObject(options.embeddingProvider) && typeof options.embeddingProvider.embed === 'function'
        ? (options.embeddingProvider as unknown as AiEmbeddingProvider)
        : (() => {
            throw new ValdevraAiError(
              'INVALID_CONFIG',
              'embeddingProvider must be an object with an embed function'
            );
          })()
      : undefined;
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
    if (!isPlainObject(input)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'Memory entry input must be a plain object');
    }
    if (
      typeof input.appName !== 'string' ||
      !input.appName.trim() ||
      typeof input.userId !== 'string' ||
      !input.userId.trim()
    ) {
      throw new ValdevraAiError('INVALID_CONFIG', 'appName and userId are required for memory entries');
    }
    if (typeof input.content !== 'string') {
      throw new ValdevraAiError('INVALID_CONFIG', 'Memory entry content must be a string');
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

    if (input.metadata !== undefined && !isPlainObject(input.metadata)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'Memory entry metadata must be a plain object');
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

    const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : nextMemoryId();
    const tokens = tokenizeText(content);
    let embedding: number[] | undefined;
    if (embeddingProvider) {
      const vecs = await embeddingProvider.embed([content]);
      embedding = Array.isArray(vecs) && Array.isArray(vecs[0]) ? vecs[0] : undefined;
    }

    pruneExpired();
    const existing = entries.get(id);
    if (!existing && entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey) entries.delete(oldestKey);
    }

    const now = new Date().toISOString();
    const safeTags = Array.isArray(input.tags)
      ? input.tags.filter((t): t is string => typeof t === 'string')
      : [];
    const record: InternalMemoryRecord = {
      id,
      appName: input.appName,
      userId: input.userId,
      namespace: (typeof input.namespace === 'string' && input.namespace.trim()) || 'default',
      content,
      tags: safeTags,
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
    if (!isPlainObject(session) || !Array.isArray(session.events)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'addSession requires a valid session object with an events array');
    }
    const safeOpts = isPlainObject(opts) ? opts : {};
    const authorFilter = Array.isArray(safeOpts.includeAuthors)
      ? new Set(safeOpts.includeAuthors.filter((a): a is string => typeof a === 'string'))
      : null;
    const candidates = session.events.filter((ev) => {
      if (!isPlainObject(ev)) return false;
      const typedEv = ev as unknown as AiEvent;
      if (typedEv.partial || typedEv.kind === 'model_delta') return false;
      if (typedEv.kind !== 'user_message' && typedEv.kind !== 'model_response') return false;
      if (authorFilter && !authorFilter.has(typedEv.author)) return false;
      return extractEventText(typedEv).trim().length > 0;
    });

    const maxTurns =
      safeOpts.maxTurns !== undefined &&
      typeof safeOpts.maxTurns === 'number' &&
      Number.isFinite(safeOpts.maxTurns) &&
      safeOpts.maxTurns >= 0
        ? Math.floor(safeOpts.maxTurns)
        : undefined;
    const slice =
      maxTurns !== undefined
        ? maxTurns > 0
          ? candidates.slice(-maxTurns)
          : []
        : candidates;

    let added = 0;
    const ns = typeof safeOpts.namespace === 'string' ? safeOpts.namespace : 'sessions';
    for (const ev of slice) {
      const txt = extractEventText(ev).trim();
      if (!txt) continue;
      await addEntry({
        id: `sess_${session.id}_${ev.id}`,
        appName: session.appName,
        userId: session.userId,
        namespace: ns,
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
    if (typeof query !== 'string') return [];
    const safeOpts = isPlainObject(opts) ? opts : {};
    pruneExpired();
    const limit =
      typeof safeOpts.limit === 'number' && Number.isFinite(safeOpts.limit)
        ? Math.max(1, Math.floor(safeOpts.limit))
        : 5;
    const minScore =
      typeof safeOpts.minScore === 'number' && Number.isFinite(safeOpts.minScore)
        ? safeOpts.minScore
        : 0;
    const tagSet = Array.isArray(safeOpts.tags)
      ? new Set(safeOpts.tags.filter((t): t is string => typeof t === 'string'))
      : null;

    const pool = [...entries.values()].filter((rec) => {
      if (safeOpts.appName && rec.appName !== safeOpts.appName) return false;
      if (safeOpts.userId && rec.userId !== safeOpts.userId) return false;
      if (safeOpts.namespace && rec.namespace !== safeOpts.namespace) return false;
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
    if (embeddingProvider && query.trim().length > 0) {
      const res = await embeddingProvider.embed([query]);
      queryVec = Array.isArray(res) && Array.isArray(res[0]) ? res[0] : undefined;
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
      if (typeof id !== 'string') return false;
      return entries.delete(id);
    },
    async clearNamespace(input) {
      if (!isPlainObject(input)) return 0;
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
      if (!isPlainObject(input)) return [];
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
      if (!isPlainObject(scope) || typeof scope.appName !== 'string' || !scope.appName.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'asAccessor requires a scope plain object with appName');
      }
      const pinnedAppName = scope.appName;
      const pinnedUserId = typeof scope.userId === 'string' && scope.userId ? scope.userId : undefined;
      const pinnedNamespace =
        typeof scope.namespace === 'string' && scope.namespace ? scope.namespace : undefined;
      return {
        search: (query, opts = {}) => {
          const safeOpts = isPlainObject(opts) ? opts : {};
          return search(query, {
            appName: pinnedAppName,
            userId: pinnedUserId ?? (typeof safeOpts.userId === 'string' ? safeOpts.userId : undefined),
            namespace:
              pinnedNamespace ?? (typeof safeOpts.namespace === 'string' ? safeOpts.namespace : undefined),
            limit: typeof safeOpts.limit === 'number' ? safeOpts.limit : undefined,
          });
        },
      };
    },
  };
}
