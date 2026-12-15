# @valdevra/ai-memory

Hybrid memory, versioned artifact bridging, and retrieval-augmented generation (RAG) SDK for **Valdevra Web Framework Pro (VWF)**.

Built with zero runtime dependencies, zero `node:*` imports, and full portability across Browser, Edge Workers, and Node.js.

## Install

```bash
npm install @valdevra/core @valdevra/ai-core @valdevra/ai-memory
```

## Subpath Exports

- `@valdevra/ai-memory` — Full `createMemoryService`, RAG chunking/vector/RRF retrievers, artifact bridge, and tools
- `@valdevra/ai-memory/rag` — `chunkDocument`, `createInMemoryVectorStore`, `createHybridRetriever`
- `@valdevra/ai-memory/artifacts` — `createArtifactAccessor`, `createMemoryArtifactAccessor`
- `@valdevra/ai-memory/tools` — `createLoadMemoryTool`, `createSaveMemoryTool`, `createArtifactTools`, `createArtifactToolset`, `createRetrievalTool`

## License

MIT
