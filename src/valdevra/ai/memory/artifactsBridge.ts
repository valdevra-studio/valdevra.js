import {
  createArtifactStore,
  createMemoryArtifactBackend,
  type ArtifactRecordMetadata,
  type ArtifactStoreOptions,
  type StoredArtifact,
} from '../../artifacts.ts';
import type { AiArtifactAccessor } from '../context.ts';

export interface ValdevraArtifactStoreLike {
  save(input: {
    key: string;
    ownerId: string;
    sessionId?: string;
    contentType?: string;
    data: Uint8Array | string;
    metadata?: Record<string, string | number | boolean>;
    ttlSeconds?: number;
  }): Promise<ArtifactRecordMetadata>;
  load(
    key: string,
    optionsOrVersion?: number | { version?: number; actorId?: string }
  ): Promise<StoredArtifact | null>;
  listVersions(key: string): Promise<ArtifactRecordMetadata[]> | ArtifactRecordMetadata[];
}

export interface CreateArtifactAccessorOptions {
  store: ValdevraArtifactStoreLike;
  ownerId: string;
  sessionId?: string;
  defaultTtlSeconds?: number;
}

export function createArtifactAccessor(
  options: CreateArtifactAccessorOptions
): AiArtifactAccessor {
  return {
    async save(input) {
      const saved = await options.store.save({
        key: input.key,
        ownerId: options.ownerId,
        sessionId: options.sessionId,
        contentType: input.contentType,
        data: input.data,
        metadata: input.metadata,
        ttlSeconds: options.defaultTtlSeconds,
      });
      return { key: saved.key, version: saved.version };
    },

    async load(key, version) {
      const loaded = await options.store.load(key, {
        version,
        actorId: options.ownerId,
      });
      if (!loaded) return null;
      return {
        data: loaded.data,
        contentType: loaded.contentType,
        version: loaded.version,
      };
    },

    async listVersions(key) {
      const list = await options.store.listVersions(key);
      return list
        .filter((item) => item.ownerId === options.ownerId)
        .map((item) => item.version);
    },
  };
}

export function createMemoryArtifactAccessor(
  options: ArtifactStoreOptions & {
    ownerId?: string;
    sessionId?: string;
    defaultTtlSeconds?: number;
  } = {}
): AiArtifactAccessor & { store: ReturnType<typeof createArtifactStore> } {
  const store = createArtifactStore({
    backend: options.backend ?? createMemoryArtifactBackend(),
    maxBytesPerArtifact: options.maxBytesPerArtifact,
    maxTotalBytes: options.maxTotalBytes,
    signingSecret: options.signingSecret,
  });

  const accessor = createArtifactAccessor({
    store,
    ownerId: options.ownerId ?? 'ai-agent',
    sessionId: options.sessionId,
    defaultTtlSeconds: options.defaultTtlSeconds,
  });

  return {
    ...accessor,
    store,
  };
}
