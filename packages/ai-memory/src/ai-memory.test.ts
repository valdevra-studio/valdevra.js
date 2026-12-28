import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createAiEvent,
  createMockModel,
  createTextMessage,
} from '../../ai-core/src/index.ts';
import {
  createLlmAgent,
  createMemorySessionService,
  createRunner,
} from '../../ai-agents/src/index.ts';
import { createArtifactStore } from '../../../src/valdevra/artifacts.ts';
import {
  chunkDocument,
  createArtifactAccessor,
  createArtifactToolset,
  createHybridRetriever,
  createInMemoryVectorStore,
  createLoadMemoryTool,
  createMemoryArtifactAccessor,
  createMemoryService,
  createRetrievalTool,
  createSaveMemoryTool,
} from './index.ts';

test('@valdevra/ai-memory: Hybrid BM25 + vector MemoryService, TTL expiry & session ingestion', async () => {
  // Deterministic toy embedding provider separating semantic topics cleanly
  const mockEmbedder = {
    dimensions: 3,
    embed(texts: string[]) {
      return texts.map((t) => {
        const lower = t.toLowerCase();
        if (lower.includes('database') || lower.includes('postgres')) return [1, 0, 0];
        if (lower.includes('theme') || lower.includes('dark')) return [0, 1, 0];
        return [0, 0, 1];
      });
    },
  };

  const memory = createMemoryService({ embeddingProvider: mockEmbedder });
  await memory.addEntry({
    appName: 'vwf-studio',
    userId: 'u_1',
    namespace: 'prefs',
    content: 'User prefers dark mode theme and compact tables.',
    tags: ['ui'],
  });
  await memory.addEntry({
    appName: 'vwf-studio',
    userId: 'u_1',
    namespace: 'infra',
    content: 'Primary database runs on PostgreSQL 16 with read replicas.',
    tags: ['db'],
  });
  await memory.addEntry({
    appName: 'vwf-studio',
    userId: 'u_1',
    namespace: 'ephemeral',
    content: 'Temporary database lock note.',
    ttlSeconds: 0.01,
  });
  await memory.addEntry({
    appName: 'vwf-studio',
    userId: 'u_2',
    namespace: 'infra',
    content: 'Other user database secret note.',
  });

  await new Promise((r) => setTimeout(r, 25));

  const hits = await memory.search('postgres database', {
    appName: 'vwf-studio',
    userId: 'u_1',
    limit: 5,
  });
  assert.equal(hits.length >= 1, true);
  assert.ok(hits[0].content.includes('PostgreSQL 16'));
  // User u_2 and expired TTL entry must never leak
  assert.equal(hits.some((h) => h.content.includes('Other user') || h.content.includes('Temporary')), false);

  // Session ingestion indexes conversation turns
  const sessions = createMemorySessionService();
  const sess = await sessions.createSession({ appName: 'vwf-studio', userId: 'u_1', sessionId: 's_mem' });
  await sessions.appendEvent({
    appName: 'vwf-studio',
    userId: 'u_1',
    sessionId: 's_mem',
    event: createAiEvent({
      invocationId: 'i1',
      sessionId: 's_mem',
      author: 'u_1',
      kind: 'user_message',
      content: createTextMessage('user', 'Remember that deploys freeze on Fridays.'),
    }),
  });
  const latestSess = (await sessions.getSession({ appName: 'vwf-studio', userId: 'u_1', sessionId: 's_mem' }))!;
  const indexed = await memory.addSession(latestSess);
  assert.equal(indexed, 1);

  const scoped = memory.asAccessor({ appName: 'vwf-studio', userId: 'u_1' });
  const freezeHits = await scoped.search('Friday freeze');
  assert.equal(freezeHits.length >= 1, true);
  assert.ok(freezeHits[0].content.includes('deploys freeze on Fridays'));
});

test('@valdevra/ai-memory: RAG chunking, vector store, RRF HybridRetriever & ArtifactStore bridge', async () => {
  const chunks = chunkDocument(
    {
      id: 'handbook',
      title: 'Deployment Handbook',
      source: 'docs/deploy.md',
      content: [
        'Paragraph one covers canary rollouts and progressive traffic shifting across regions.',
        'Paragraph two explains instant rollback procedures using immutable release tags.',
        'Paragraph three details database migration safety and zero-downtime schema changes.',
      ].join('\n\n'),
      metadata: { team: 'platform' },
    },
    { maxChars: 130, overlapChars: 20 }
  );
  assert.equal(chunks.length >= 2, true);

  const storeA = createInMemoryVectorStore({ id: 'vec-a' });
  const storeB = createInMemoryVectorStore({ id: 'vec-b' });
  await storeA.upsertChunks(chunks);
  await storeB.upsertDocuments([
    {
      id: 'runbook',
      title: 'Incident Runbook',
      source: 'docs/runbook.md',
      content: 'Use rollback tags immediately if canary error rate exceeds 1 percent.',
      metadata: { team: 'platform' },
    },
  ]);

  const hybrid = createHybridRetriever({
    retrievers: [storeA, storeB],
    weights: [1, 1.2],
  });
  const ragHits = await hybrid.retrieve('canary rollback', {
    topK: 3,
    filter: { team: 'platform' },
  });
  assert.equal(ragHits.length >= 2, true);
  assert.ok(ragHits.every((h) => h.score > 0));

  // ArtifactStore bridge + owner isolation
  const rawArtifactStore = createArtifactStore();
  const aliceArtifacts = createArtifactAccessor({ store: rawArtifactStore, ownerId: 'alice' });
  const bobArtifacts = createArtifactAccessor({ store: rawArtifactStore, ownerId: 'bob' });

  const v1 = await aliceArtifacts.save({ key: 'report.txt', data: 'v1 body', contentType: 'text/plain' });
  const v2 = await aliceArtifacts.save({ key: 'report.txt', data: 'v2 body', contentType: 'text/plain' });
  assert.equal(v1.version, 1);
  assert.equal(v2.version, 2);
  assert.deepEqual(await aliceArtifacts.listVersions('report.txt'), [1, 2]);
  assert.deepEqual(await bobArtifacts.listVersions('report.txt'), []);

  const loadedV1 = await aliceArtifacts.load('report.txt', 1);
  assert.equal(new TextDecoder().decode(loadedV1!.data), 'v1 body');
  await assert.rejects(() => bobArtifacts.load('report.txt'));
});

test('@valdevra/ai-memory: Runner + LlmAgent integration with memory, artifact, and RAG tools', async () => {
  const memoryService = createMemoryService();
  await memoryService.addEntry({
    appName: 'kb-app',
    userId: 'u_9',
    namespace: 'facts',
    content: 'Production region is eu-west-2.',
  });
  const artifacts = createMemoryArtifactAccessor({ ownerId: 'u_9' });
  const kb = createInMemoryVectorStore();
  await kb.upsertDocuments([
    { id: 'sla', title: 'SLA Policy', source: 'sla.md', content: 'Enterprise SLA guarantees 99.99% uptime.' },
  ]);

  const model = createMockModel({
    id: 'rag-mock',
    responses: [
      {
        model: 'rag-mock',
        provider: 'mock',
        finishReason: 'tool_calls',
        usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
        message: {
          role: 'assistant',
          parts: [
            { type: 'toolCall', callId: 'm1', name: 'load_memory', args: { query: 'region' } },
            { type: 'toolCall', callId: 'r1', name: 'retrieve_knowledge', args: { query: 'Enterprise SLA' } },
            {
              type: 'toolCall',
              callId: 'a1',
              name: 'save_artifact',
              args: { key: 'brief.md', content: 'eu-west-2 / 99.99%' },
            },
          ],
        },
      },
      (req) => {
        const lastToolMsg = req.messages[req.messages.length - 1];
        assert.equal(lastToolMsg.role, 'tool');
        assert.equal(lastToolMsg.parts.length, 3);
        return {
          model: 'rag-mock',
          provider: 'mock',
          finishReason: 'stop',
          usage: { inputTokens: 18, outputTokens: 12, totalTokens: 30 },
          message: createTextMessage('assistant', 'Saved brief.md for eu-west-2 with 99.99% SLA.'),
        };
      },
    ],
  });

  const agent = createLlmAgent({
    name: 'kb_agent',
    model,
    tools: [
      createLoadMemoryTool(),
      createSaveMemoryTool({ memoryService }),
      createRetrievalTool({ retriever: kb }),
      createArtifactToolset(),
    ],
  });

  const runner = createRunner({
    appName: 'kb-app',
    agent,
    memory: memoryService.asAccessor({ appName: 'kb-app', userId: 'u_9' }),
    artifacts,
  });

  const res = await runner.run({
    userId: 'u_9',
    message: 'Generate brief artifact from memory and SLA.',
  });
  assert.equal(res.finalText, 'Saved brief.md for eu-west-2 with 99.99% SLA.');

  const stored = await artifacts.load('brief.md');
  assert.equal(new TextDecoder().decode(stored!.data), 'eu-west-2 / 99.99%');
});

test('@valdevra/ai-memory Phase 58: RAG NaN/Infinity option normalization', async () => {
  const chunks = chunkDocument(
    {
      id: 'rag-nan',
      content: 'Valdevra supports edge streaming and reliable RAG indexing across workspaces. '.repeat(25),
    },
    {
      maxChars: Number.NaN,
      overlapChars: Number.POSITIVE_INFINITY,
      strategy: 'fixed',
    }
  );
  assert.equal(chunks.length >= 2, true);

  const store = createInMemoryVectorStore({ vectorWeight: Number.NaN });
  await store.upsertChunks(chunks);

  const hybrid = createHybridRetriever({
    retrievers: [store],
    weights: [Number.NaN],
    rrfK: Number.NaN,
  });
  const hits = await hybrid.retrieve('edge streaming', {
    topK: Number.NaN,
    minScore: Number.NaN,
  });
  assert.equal(hits.length >= 1, true);
  assert.ok(Number.isFinite(hits[0].score));
});

test('@valdevra/ai-memory ADR-091: chunkDocument wraps non-cloneable metadata & retrieve filter enforces own-property', async () => {
  assert.throws(
    () =>
      chunkDocument({
        id: 'bad-meta',
        content: 'Some valid document content.',
        metadata: { fn: () => 'nope' },
      }),
    /structured-cloneable/i
  );

  const store = createInMemoryVectorStore();
  await store.upsertDocuments([
    { id: 'd1', content: 'Valdevra rendering engine documentation', metadata: { topic: 'render' } },
  ]);
  const protoHits = await store.retrieve('Valdevra', {
    filter: { toString: Object.prototype.toString },
  });
  assert.equal(protoHits.length, 0);

  const ownHits = await store.retrieve('Valdevra', {
    filter: { topic: 'render' },
  });
  assert.equal(ownHits.length, 1);
});

test('@valdevra/ai-memory ADR-137: createMemoryService normalizes NaN maxEntries and vectorWeight', async () => {
  const svc = createMemoryService({
    maxEntries: Number.NaN,
    vectorWeight: Number.NaN,
  });
  await svc.addEntry({
    appName: 'app',
    userId: 'u1',
    content: 'Valdevra hybrid memory check',
  });
  const hits = await svc.search('Valdevra hybrid memory', {
    appName: 'app',
    userId: 'u1',
  });
  assert.equal(hits.length, 1);
  assert.equal(Number.isFinite(hits[0].score), true);
  assert.ok(hits[0].score > 0);
});

test('@valdevra/ai-memory ADR-225: addEntry rejects invalid or out-of-range ttlSeconds cleanly', async () => {
  const svc = createMemoryService();
  for (const badTtl of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1e16]) {
    await assert.rejects(
      () =>
        svc.addEntry({
          appName: 'app',
          userId: 'u1',
          content: 'ttl validation',
          ttlSeconds: badTtl,
        }),
      /ttlSeconds/i
    );
  }
});

test('@valdevra/ai-memory ADR-285: addSession guards fractional and non-finite maxTurns', async () => {
  const svc = createMemoryService();
  const session = {
    id: 'sess-adr285',
    appName: 'app',
    userId: 'u1',
    events: [
      {
        id: 'e1',
        invocationId: 'inv-1',
        timestamp: new Date().toISOString(),
        actions: { stateDelta: {} },
        author: 'user',
        kind: 'user_message' as const,
        content: { role: 'user' as const, parts: [{ type: 'text' as const, text: 'first turn' }] },
      },
      {
        id: 'e2',
        invocationId: 'inv-1',
        timestamp: new Date().toISOString(),
        actions: { stateDelta: {} },
        author: 'agent',
        kind: 'model_response' as const,
        content: { role: 'assistant' as const, parts: [{ type: 'text' as const, text: 'second turn' }] },
      },
    ],
  };
  assert.equal(await svc.addSession(session, { maxTurns: 0.5 }), 0);
  assert.equal(await svc.addSession(session, { maxTurns: Number.POSITIVE_INFINITY }), 2);
});

test('@valdevra/ai-memory ADR-286: search guards non-finite and fractional limit and minScore', async () => {
  const svc = createMemoryService();
  for (let i = 0; i < 6; i++) {
    await svc.addEntry({ appName: 'app', userId: 'u1', content: `valdevra guide item ${i}` });
  }
  const nanLimit = await svc.search('valdevra guide', { limit: Number.NaN, minScore: Number.NaN });
  assert.equal(nanLimit.length, 5);
  const infLimit = await svc.search('valdevra guide', { limit: Number.POSITIVE_INFINITY });
  assert.equal(infLimit.length, 5);
  const fracLimit = await svc.search('valdevra guide', { limit: 1.9 });
  assert.equal(fracLimit.length, 1);
});

test('@valdevra/ai-memory ADR-308: memoryService and rag compute maxBm25 and collect chunks iteratively without spread overflow', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const memSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/valdevra/ai/memory/memoryService.ts'), 'utf8');
  const ragSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/valdevra/ai/memory/rag.ts'), 'utf8');
  assert.equal(/Math\.max\([^)]*\.\.\./.test(memSrc), false);
  assert.equal(/Math\.max\([^)]*\.\.\./.test(ragSrc), false);
  assert.equal(/allChunks\.push\(\.\.\./.test(ragSrc), false);

  const svc = createMemoryService();
  await svc.addEntry({ appName: 'app', userId: 'u1', content: 'alpha beta gamma alpha alpha' });
  await svc.addEntry({ appName: 'app', userId: 'u1', content: 'alpha delta epsilon' });
  await svc.addEntry({ appName: 'app', userId: 'u1', content: 'unrelated filler text' });
  const hits = await svc.search('alpha', { limit: 3 });
  assert.ok(hits.length >= 2);
  assert.equal(hits[0].score, 1);
  assert.ok(hits[1].score < hits[0].score && hits[1].score > 0);

  const store = createInMemoryVectorStore();
  const upserted = await store.upsertDocuments([
    { id: 'doc-1', content: 'omega zeta theta omega omega. '.repeat(20) },
    { id: 'doc-2', content: 'unrelated body text for baseline scoring' },
  ]);
  assert.ok(upserted >= 2);
  const ragHits = await store.retrieve('omega', { topK: 3 });
  assert.ok(ragHits.length >= 1);
  assert.equal(ragHits[0].score, 1);
});

test('@valdevra/ai-memory ADR-330: upsertChunks validates id, content, and cloneable metadata before embedding or mutating store', async () => {
  let embedCalls = 0;
  const store = createInMemoryVectorStore({
    embeddingProvider: {
      embed: async (texts) => {
        embedCalls += 1;
        return texts.map(() => [1, 0]);
      },
    },
  });
  await assert.rejects(() =>
    store.upsertChunks([
      { id: 'good-1', docId: 'd1', index: 0, content: 'valid content' },
      { id: '   ', docId: 'd1', index: 1, content: 'invalid empty id' },
    ])
  );
  assert.equal(embedCalls, 0);
  assert.equal(store.count(), 0);

  await assert.rejects(() =>
    store.upsertChunks([
      { id: 'good-2', docId: 'd2', index: 0, content: 'valid content' },
      { id: 'bad-meta', docId: 'd2', index: 1, content: 'fn meta', metadata: { fn: () => {} } },
    ])
  );
  assert.equal(embedCalls, 0);
  assert.equal(store.count(), 0);
});

test('@valdevra/ai-memory ADR-331: addEntry avoids premature/update eviction, validates metadata before embed, and addSession honors maxTurns: 0', async () => {
  let embedCalls = 0;
  let shouldFailEmbed = false;
  const svc = createMemoryService({
    maxEntries: 10,
    embeddingProvider: {
      embed: async (texts) => {
        embedCalls += 1;
        if (shouldFailEmbed) throw new Error('embed offline');
        return texts.map(() => [1, 0]);
      },
    },
  });

  for (let i = 0; i < 10; i++) {
    await svc.addEntry({ id: `k${i}`, appName: 'app', userId: 'u1', content: `entry ${i}` });
  }
  const callsAfterSeed = embedCalls;

  // Failed ttlSeconds and uncloneable metadata must not call embed or evict existing entries
  await assert.rejects(
    () =>
      svc.addEntry({
        id: 'bad-ttl',
        appName: 'app',
        userId: 'u1',
        content: 'bad ttl entry',
        ttlSeconds: -5,
      }),
    /ttlSeconds/i
  );
  await assert.rejects(
    () =>
      svc.addEntry({
        id: 'bad-meta',
        appName: 'app',
        userId: 'u1',
        content: 'bad meta entry',
        metadata: { fn: () => 'nope' },
      }),
    /structured-cloneable/i
  );
  assert.equal(embedCalls, callsAfterSeed);
  assert.equal((await svc.listEntries({ appName: 'app', userId: 'u1' })).length, 10);

  // Failed embed must not evict existing entries
  shouldFailEmbed = true;
  await assert.rejects(
    () => svc.addEntry({ id: 'embed-fail', appName: 'app', userId: 'u1', content: 'will fail' }),
    /embed offline/i
  );
  assert.equal((await svc.listEntries({ appName: 'app', userId: 'u1' })).length, 10);
  assert.ok((await svc.listEntries({ appName: 'app', userId: 'u1' })).some((e) => e.id === 'k0'));

  // Updating an existing ID at capacity must not evict the oldest entry
  shouldFailEmbed = false;
  await svc.addEntry({ id: 'k5', appName: 'app', userId: 'u1', content: 'entry 5 updated' });
  const afterUpdate = await svc.listEntries({ appName: 'app', userId: 'u1' });
  assert.equal(afterUpdate.length, 10);
  assert.ok(afterUpdate.some((e) => e.id === 'k0'));
  assert.equal(afterUpdate.find((e) => e.id === 'k5')?.content, 'entry 5 updated');

  // maxTurns: 0 must ingest zero turns rather than all turns
  const session = {
    id: 'sess-adr331',
    appName: 'app',
    userId: 'u1',
    events: [
      {
        id: 'e1',
        invocationId: 'inv-1',
        timestamp: new Date().toISOString(),
        actions: { stateDelta: {} },
        author: 'user',
        kind: 'user_message' as const,
        content: { role: 'user' as const, parts: [{ type: 'text' as const, text: 'hello' }] },
      },
    ],
  };
  assert.equal(await svc.addSession(session, { maxTurns: 0 }), 0);
});

test('@valdevra/ai-memory ADR-357: memoryService guards malformed inputs and pins scoped accessor userId/namespace', async () => {
  const {
    tokenizeText,
    buildTermFrequency,
    cosineSimilarity,
    scoreBm25,
    createMemoryService: createMem,
  } = await import('../../../src/valdevra/ai/memory/memoryService.ts');

  assert.deepEqual(tokenizeText(123 as never), []);
  assert.equal(buildTermFrequency('abc' as never).size, 0);
  assert.equal(cosineSimilarity('ab' as never, [1, 2]), 0);
  assert.equal(cosineSimilarity([1, Number.NaN], [1, 1]), 0);
  assert.deepEqual(scoreBm25('ab' as never, []), []);

  assert.throws(() => createMem(null as never), /plain object/);
  assert.throws(() => createMem({ embeddingProvider: {} as never }), /embed function/);

  const mem = createMem();
  await assert.rejects(() => mem.addEntry(null as never), /plain object/);
  await assert.rejects(
    () => mem.addEntry({ appName: 'app', userId: 'u1', content: 'ok', metadata: [] as never }),
    /metadata must be a plain object/
  );
  await assert.rejects(() => mem.addSession(null as never), /valid session object/);
  assert.equal(await mem.deleteEntry(123 as never), false);
  assert.equal(await mem.clearNamespace(null as never), 0);
  assert.deepEqual(await mem.listEntries(null as never), []);
  assert.throws(() => mem.asAccessor({} as never), /appName/);

  await mem.addEntry({
    appName: 'app',
    userId: 'alice',
    namespace: 'private',
    content: 'secret roadmap alpha token',
    tags: ['t1', 42 as never],
  });
  await mem.addEntry({
    appName: 'app',
    userId: 'bob',
    namespace: 'private',
    content: 'bob public beta note',
  });

  // Non-array tags must not turn into character-set matching
  const nonArrayTagHits = await mem.search('secret', {
    appName: 'app',
    userId: 'alice',
    tags: 't1' as never,
  });
  assert.equal(nonArrayTagHits.length, 1);

  // Scoped accessor must ignore caller attempts to override pinned userId/namespace
  const bobScoped = mem.asAccessor({ appName: 'app', userId: 'bob', namespace: 'private' });
  const leakAttempt = await bobScoped.search('secret roadmap alpha', {
    userId: 'alice',
    namespace: 'other',
  });
  assert.equal(leakAttempt.length, 0);
});

test('@valdevra/ai-memory ADR-358: RAG chunking, vector store, and hybrid retriever guard malformed inputs', async () => {
  const {
    chunkDocument: chunkDoc,
    createInMemoryVectorStore: createVecStore,
    createHybridRetriever: createHybrid,
  } = await import('../../../src/valdevra/ai/memory/rag.ts');

  assert.throws(() => chunkDoc(null as never), /plain document/);
  assert.throws(
    () => chunkDoc({ id: 'd1', content: 'hello', metadata: [] as never }),
    /metadata must be a plain object/
  );
  assert.throws(() => createVecStore(null as never), /plain object/);
  assert.throws(() => createVecStore({ embeddingProvider: {} as never }), /embed function/);

  const store = createVecStore();
  await assert.rejects(() => store.upsertChunks('bad' as never), /array of chunks/);
  await assert.rejects(() => store.upsertDocuments('bad' as never), /array of documents/);
  assert.equal(store.deleteDocument(42 as never), 0);
  await store.upsertDocuments([{ id: 'doc1', content: 'alpha beta gamma' }]);
  assert.deepEqual(await store.retrieve(123 as never), []);
  // Non-plain filter is ignored safely
  const filtered = await store.retrieve('alpha', { filter: [] as never });
  assert.equal(filtered.length, 1);

  assert.throws(() => createHybrid(null as never), /plain object/);
  assert.throws(() => createHybrid({ retrievers: 'bad' as never }), /at least one retriever/);
  assert.throws(() => createHybrid({ retrievers: [{} as never] }), /invalid retriever/);

  const hybrid = createHybrid({
    retrievers: [
      {
        id: 'r1',
        retrieve: async () => [null as never, { id: 'h1', content: 'ok', score: 0.9, metadata: {} }],
      },
    ],
    weights: 'bad' as never,
  });
  assert.deepEqual(await hybrid.retrieve(99 as never), []);
  const hits = await hybrid.retrieve('ok');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'h1');
});

test('@valdevra/ai-memory ADR-367: artifactsBridge and memory/artifact/retrieval tools guard malformed options, contracts, and return shapes', async () => {
  const {
    createArtifactAccessor: createAcc,
    createMemoryArtifactAccessor: createMemAcc,
  } = await import('../../../src/valdevra/ai/memory/artifactsBridge.ts');
  const {
    createLoadMemoryTool: createLoadTool,
    createSaveMemoryTool: createSaveTool,
    createArtifactTools: createArtTools,
    createArtifactToolset: createArtToolset,
    createRetrievalTool: createRetTool,
  } = await import('../../../src/valdevra/ai/memory/tools.ts');

  // artifactsBridge option & contract guards
  assert.throws(() => createAcc(null as never), /plain object/);
  assert.throws(() => createAcc({ store: {} as never, ownerId: 'alice' }), /save, load, and listVersions/);
  assert.throws(
    () =>
      createAcc({
        store: { save: async () => ({}) as never, load: async () => null, listVersions: () => [] },
        ownerId: '   ',
      }),
    /ownerId/
  );
  assert.throws(
    () =>
      createAcc({
        store: { save: async () => ({}) as never, load: async () => null, listVersions: () => [] },
        ownerId: 'alice',
        defaultTtlSeconds: Number.NaN,
      }),
    /defaultTtlSeconds/
  );
  assert.throws(() => createMemAcc(null as never), /plain object/);
  assert.throws(() => createMemAcc({ ownerId: '   ' }), /ownerId/);

  // artifactsBridge runtime input & store return shape guards
  const badStore = createAcc({
    store: {
      save: async () => ({ key: 123, version: Number.NaN }) as never,
      load: async () => ({ data: 'not-bytes', contentType: 'text/plain', version: 1 }) as never,
      listVersions: async () => [
        null as never,
        { ownerId: 'alice', version: 0 } as never,
        { ownerId: 'alice', version: 1.5 } as never,
        { ownerId: 'bob', version: 2 } as never,
        { ownerId: 'alice', version: 3 } as never,
      ],
    },
    ownerId: 'alice',
  });
  await assert.rejects(() => badStore.save({ key: '  ', data: 'x' }), /artifact key/);
  await assert.rejects(() => badStore.save({ key: 'k', data: 42 as never }), /string or Uint8Array/);
  await assert.rejects(() => badStore.save({ key: 'k', data: 'ok' }), /invalid record/);
  await assert.rejects(() => badStore.load('k', 0), /positive safe integer/);
  await assert.rejects(() => badStore.load('k', 1), /invalid artifact/);
  assert.deepEqual(await badStore.listVersions('k'), [3]);

  const nonArrayVersionsStore = createAcc({
    store: {
      save: async () => ({ key: 'k', version: 1 }) as never,
      load: async () => null,
      listVersions: async () => 'bad' as never,
    },
    ownerId: 'alice',
  });
  assert.deepEqual(await nonArrayVersionsStore.listVersions('k'), []);

  // tools option & contract guards
  assert.throws(() => createLoadTool(null as never), /plain object/);
  assert.throws(() => createLoadTool({ memory: {} as never }), /search function/);
  assert.throws(() => createLoadTool({ name: '   ' }), /load_memory name/);
  assert.throws(() => createSaveTool(null as never), /plain object/);
  assert.throws(() => createSaveTool({ memoryService: {} as never }), /addEntry function/);
  assert.throws(() => createArtTools(null as never), /plain object/);
  assert.throws(() => createArtTools({ artifacts: {} as never }), /save, load, and listVersions/);
  assert.throws(() => createArtToolset(null as never), /plain object/);
  assert.throws(() => createArtToolset({ id: '   ' }), /artifact toolset id/);
  assert.throws(() => createRetTool(null as never), /plain object/);
  assert.throws(() => createRetTool({ retriever: {} as never }), /retrieve function/);

  // load_memory clamps defaultLimit & filters non-object hits
  let seenLimit: number | undefined;
  const loadTool = createLoadTool({
    defaultLimit: 999,
    memory: {
      search: async (_q, opts) => {
        seenLimit = opts?.limit;
        return [null as never, { id: 'm1', content: 'ok', score: 0.5 }];
      },
    },
  });
  const loadRes = await loadTool.run(
    { query: 'test', limit: undefined, namespace: undefined },
    { callId: 'c1' } as never
  );
  assert.equal(seenLimit, 25);
  assert.equal(loadRes.count, 1);

  // save_memory rejects malformed return record
  const saveTool = createSaveTool({
    memoryService: { addEntry: async () => null as never } as never,
  });
  await assert.rejects(
    () =>
      saveTool.run(
        { content: 'fact', namespace: undefined, tags: undefined },
        { callId: 'c2' } as never
      ),
    /invalid record/
  );

  // artifact tools guard invalid binary data & non-array/invalid versions
  const artTools = createArtTools({
    artifacts: {
      save: async (inp) => ({ key: inp.key, version: 1 }),
      load: async () => ({ data: 'bad' as never, contentType: 'text/plain', version: 1 }),
      listVersions: async () => [0, 1, 2.5, '3' as never, 4],
    },
  });
  await assert.rejects(
    () => artTools.loadArtifact.run({ key: 'a' }, { callId: 'c3' } as never),
    /invalid binary data/
  );
  const verRes = await artTools.listArtifactVersions.run(
    { key: 'a' },
    { callId: 'c4' } as never
  );
  assert.deepEqual(verRes.versions, [1, 4]);

  // retrieval tool clamps defaultTopK, filters malformed hits, normalizes citations
  let seenTopK: number | undefined;
  const retTool = createRetTool({
    defaultTopK: 0,
    retriever: {
      id: 'ret',
      retrieve: async (_q, opts) => {
        seenTopK = opts?.topK;
        return [
          null as never,
          { id: 'c1', content: 'doc', score: Number.NaN, metadata: null as never },
        ];
      },
    },
  });
  const retRes = await retTool.run({ query: 'q', topK: undefined }, { callId: 'c5' } as never);
  assert.equal(seenTopK, 1);
  assert.equal(retRes.hits.length, 1);
  assert.deepEqual(retRes.citations, [{ id: 'c1', source: 'c1', score: 0 }]);
});
