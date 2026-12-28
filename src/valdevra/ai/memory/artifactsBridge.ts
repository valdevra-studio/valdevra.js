import {
  createArtifactStore,
  createMemoryArtifactBackend,
  type ArtifactRecordMetadata,
  type ArtifactStoreOptions,
  type StoredArtifact,
} from '../../artifacts.ts';
import { isPlainObject } from '../../runtimeInternals.ts';
import type { AiArtifactAccessor } from '../context.ts';
import { ValdevraAiError } from '../types.ts';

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

function assertNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValdevraAiError('INVALID_CONFIG', `${label} must be a non-empty string`);
  }
  return value;
}

function assertArtifactStoreLike(store: unknown): ValdevraArtifactStoreLike {
  if (
    !isPlainObject(store) ||
    typeof store.save !== 'function' ||
    typeof store.load !== 'function' ||
    typeof store.listVersions !== 'function'
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'Artifact store must provide save, load, and listVersions functions'
    );
  }
  return store as unknown as ValdevraArtifactStoreLike;
}

export function createArtifactAccessor(
  options: CreateArtifactAccessorOptions
): AiArtifactAccessor {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createArtifactAccessor options must be a plain object'
    );
  }
  const store = assertArtifactStoreLike(options.store);
  const ownerId = assertNonEmptyString(options.ownerId, 'ownerId');
  if (options.sessionId !== undefined && typeof options.sessionId !== 'string') {
    throw new ValdevraAiError('INVALID_CONFIG', 'sessionId must be a string');
  }
  if (
    options.defaultTtlSeconds !== undefined &&
    (typeof options.defaultTtlSeconds !== 'number' ||
      !Number.isFinite(options.defaultTtlSeconds) ||
      options.defaultTtlSeconds < 0)
  ) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'defaultTtlSeconds must be a finite non-negative number'
    );
  }
  const sessionId = options.sessionId;
  const defaultTtlSeconds = options.defaultTtlSeconds;

  return {
    async save(input) {
      if (!isPlainObject(input)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'artifact save input must be a plain object');
      }
      const key = assertNonEmptyString(input.key, 'artifact key');
      if (typeof input.data !== 'string' && !(input.data instanceof Uint8Array)) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          'artifact data must be a string or Uint8Array'
        );
      }
      if (input.contentType !== undefined && typeof input.contentType !== 'string') {
        throw new ValdevraAiError('INVALID_CONFIG', 'artifact contentType must be a string');
      }
      if (input.metadata !== undefined && !isPlainObject(input.metadata)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'artifact metadata must be a plain object');
      }
      const saved = await store.save({
        key,
        ownerId,
        sessionId,
        contentType: input.contentType,
        data: input.data,
        metadata: input.metadata,
        ttlSeconds: defaultTtlSeconds,
      });
      if (
        !isPlainObject(saved) ||
        typeof saved.key !== 'string' ||
        typeof saved.version !== 'number' ||
        !Number.isFinite(saved.version)
      ) {
        throw new ValdevraAiError(
          'TOOL_EXECUTION_ERROR',
          'Artifact store save returned an invalid record'
        );
      }
      return { key: saved.key, version: saved.version };
    },

    async load(key, version) {
      const validKey = assertNonEmptyString(key, 'artifact key');
      if (
        version !== undefined &&
        (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1)
      ) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          'artifact version must be a positive safe integer'
        );
      }
      const loaded = await store.load(validKey, {
        version,
        actorId: ownerId,
      });
      if (!loaded) return null;
      if (
        !isPlainObject(loaded) ||
        !(loaded.data instanceof Uint8Array) ||
        typeof loaded.contentType !== 'string' ||
        typeof loaded.version !== 'number' ||
        !Number.isFinite(loaded.version)
      ) {
        throw new ValdevraAiError(
          'TOOL_EXECUTION_ERROR',
          'Artifact store load returned an invalid artifact'
        );
      }
      return {
        data: loaded.data,
        contentType: loaded.contentType,
        version: loaded.version,
      };
    },

    async listVersions(key) {
      const validKey = assertNonEmptyString(key, 'artifact key');
      const list = await store.listVersions(validKey);
      if (!Array.isArray(list)) return [];
      const versions: number[] = [];
      for (const item of list) {
        if (
          isPlainObject(item) &&
          item.ownerId === ownerId &&
          typeof item.version === 'number' &&
          Number.isSafeInteger(item.version) &&
          item.version >= 1
        ) {
          versions.push(item.version);
        }
      }
      return versions;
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
  if (!isPlainObject(options)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createMemoryArtifactAccessor options must be a plain object'
    );
  }
  const opts = options as ArtifactStoreOptions & {
    ownerId?: string;
    sessionId?: string;
    defaultTtlSeconds?: number;
  };
  const ownerId =
    opts.ownerId === undefined
      ? 'ai-agent'
      : assertNonEmptyString(opts.ownerId, 'ownerId');
  const store = createArtifactStore({
    backend: opts.backend ?? createMemoryArtifactBackend(),
    maxBytesPerArtifact: opts.maxBytesPerArtifact,
    maxTotalBytes: opts.maxTotalBytes,
    signingSecret: opts.signingSecret,
  });

  const accessor = createArtifactAccessor({
    store,
    ownerId,
    sessionId: opts.sessionId,
    defaultTtlSeconds: opts.defaultTtlSeconds,
  });

  return {
    ...accessor,
    store,
  };
}
