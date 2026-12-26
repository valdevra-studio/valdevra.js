# @valdevra/ai-memory

Hybrid memory, versioned artifact bridging, and retrieval-augmented generation (RAG) SDK for **Valdevra Web Framework Pro (VWF)**.

Built with zero runtime dependencies, zero `node:*` imports, and full portability across Browser, Edge Workers, and Node.js.

## Install

`@valdevra/ai-memory` is a private internal workspace distributed via `@valdevra/valdevra/ai/memory` in [`@valdevra/valdevra`](../valdevra/README.md):

```bash
npm install @valdevra/valdevra
```

## Subpath Exports

- `@valdevra/ai-memory` — Full `createMemoryService`, RAG chunking/vector/RRF retrievers, artifact bridge, and tools
- `@valdevra/ai-memory/rag` — `chunkDocument`, `createInMemoryVectorStore`, `createHybridRetriever`
- `@valdevra/ai-memory/artifacts` — `createArtifactAccessor`, `createMemoryArtifactAccessor`
- `@valdevra/ai-memory/tools` — `createLoadMemoryTool`, `createSaveMemoryTool`, `createArtifactTools`, `createArtifactToolset`, `createRetrievalTool`

The in-memory vector store is a development/test option. Persistence, tenant isolation, and access controls must be supplied by the application's selected storage adapter and deployment.

## Guides

- [Getting Started](../../docs/GETTING_STARTED.md)
- [Compatibility matrix](../../COMPATIBILITY.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
