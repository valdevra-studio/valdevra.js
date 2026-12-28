import { UNSAFE_KEYS as UNSAFE_SESSION_KEYS } from '../../htmlInternals.ts';
import { isPlainObject, sanitizeFiniteInt, setOwn as safeDefineSessionProp } from '../../runtimeInternals.ts';
import { createScopedStateManager, type StateScopeType } from '../../store.ts';
import type { AiScopedStateManagerRef } from '../context.ts';
import type { AiEvent } from '../events.ts';
import { ValdevraAiError, type AiMessage, type AiPart } from '../types.ts';

export interface AiSession {
  readonly id: string;
  readonly appName: string;
  readonly userId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly state: Record<string, unknown>;
  readonly events: AiEvent[];
  readonly metadata: Record<string, unknown>;
}

export interface AiSessionSummary {
  readonly id: string;
  readonly appName: string;
  readonly userId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly eventCount: number;
}

export interface CreateSessionInput {
  appName: string;
  userId: string;
  sessionId?: string;
  initialState?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface GetSessionInput {
  appName: string;
  userId: string;
  sessionId: string;
  maxEvents?: number;
}

export interface AppendSessionEventInput {
  appName: string;
  userId: string;
  sessionId: string;
  event: AiEvent;
}

export interface AiSessionService {
  createSession(input: CreateSessionInput): Promise<AiSession>;
  getSession(input: GetSessionInput): Promise<AiSession | null>;
  listSessions(input: { appName: string; userId?: string }): Promise<AiSessionSummary[]>;
  deleteSession(input: { appName: string; userId: string; sessionId: string }): Promise<boolean>;
  appendEvent(input: AppendSessionEventInput): Promise<AiSession>;
  readonly stateManager: AiScopedStateManagerRef;
}

let sessionSeq = 0;

function nextSessionId(): string {
  sessionSeq += 1;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `sess_${globalThis.crypto.randomUUID()}`;
  }
  return `sess_${Date.now().toString(36)}_${sessionSeq.toString(36)}`;
}



function parseStateDeltaKey(
  rawKey: string,
  appName: string,
  userId: string,
  sessionId: string
): { scope: StateScopeType; scopeId: string; key: string } | null {
  if (typeof rawKey !== 'string' || !rawKey || rawKey.startsWith('temp:') || rawKey.startsWith('request:')) {
    return null;
  }
  if (rawKey.startsWith('app:')) {
    const key = rawKey.slice(4);
    if (!key || UNSAFE_SESSION_KEYS.has(key)) return null;
    return { scope: 'app', scopeId: appName, key };
  }
  if (rawKey.startsWith('user:')) {
    const key = rawKey.slice(5);
    if (!key || UNSAFE_SESSION_KEYS.has(key)) return null;
    return { scope: 'user', scopeId: userId, key };
  }
  if (UNSAFE_SESSION_KEYS.has(rawKey)) {
    return null;
  }
  return { scope: 'session', scopeId: sessionId, key: rawKey };
}

function composeMergedSessionState(
  manager: AiScopedStateManagerRef,
  appName: string,
  userId: string,
  sessionId: string
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(manager.snapshotScope('app', appName))) {
    if (!UNSAFE_SESSION_KEYS.has(k)) {
      safeDefineSessionProp(out, `app:${k}`, v);
    }
  }
  for (const [k, v] of Object.entries(manager.snapshotScope('user', userId))) {
    if (!UNSAFE_SESSION_KEYS.has(k)) {
      safeDefineSessionProp(out, `user:${k}`, v);
    }
  }
  for (const [k, v] of Object.entries(manager.snapshotScope('session', sessionId))) {
    if (!UNSAFE_SESSION_KEYS.has(k)) {
      safeDefineSessionProp(out, k, v);
    }
  }
  return out;
}

export interface CreateMemorySessionServiceOptions {
  stateManager?: AiScopedStateManagerRef;
  maxEventsPerSession?: number;
  maxSessions?: number;
}

export function createMemorySessionService(
  options: CreateMemorySessionServiceOptions = {}
): AiSessionService {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createMemorySessionService options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as CreateMemorySessionServiceOptions;
  const stateManager = safeOpts.stateManager ?? createScopedStateManager();
  const maxEventsPerSession = sanitizeFiniteInt(safeOpts.maxEventsPerSession, 500, 10);
  const maxSessions = sanitizeFiniteInt(safeOpts.maxSessions, 500, 1);
  const sessions = new Map<
    string,
    {
      id: string;
      appName: string;
      userId: string;
      createdAt: string;
      updatedAt: string;
      events: AiEvent[];
      metadata: Record<string, unknown>;
    }
  >();

  const sessionKey = (appName: string, userId: string, sessionId: string) =>
    JSON.stringify([appName, userId, sessionId]);

  function applyStateDelta(
    appName: string,
    userId: string,
    sessionId: string,
    delta: Record<string, unknown> | undefined
  ): void {
    if (!isPlainObject(delta)) return;
    for (const [rawKey, val] of Object.entries(delta)) {
      const target = parseStateDeltaKey(rawKey, appName, userId, sessionId);
      if (!target) continue;
      if (val === undefined) {
        stateManager.delete(target.scope, target.scopeId, target.key);
      } else {
        stateManager.set(target.scope, target.scopeId, target.key, val);
      }
    }
  }

  function materialize(
    record: {
      id: string;
      appName: string;
      userId: string;
      createdAt: string;
      updatedAt: string;
      events: AiEvent[];
      metadata: Record<string, unknown>;
    },
    maxEvents?: number
  ): AiSession {
    const boundedMaxEvents =
      typeof maxEvents === 'number' && Number.isFinite(maxEvents) && maxEvents >= 0
        ? Math.floor(maxEvents)
        : undefined;
    const slice =
      boundedMaxEvents !== undefined && record.events.length > boundedMaxEvents
        ? boundedMaxEvents > 0
          ? record.events.slice(-boundedMaxEvents)
          : []
        : record.events;
    return {
      id: record.id,
      appName: record.appName,
      userId: record.userId,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      state: composeMergedSessionState(stateManager, record.appName, record.userId, record.id),
      events: structuredClone(slice),
      metadata: structuredClone(record.metadata),
    };
  }

  return {
    stateManager,

    async createSession(input) {
      if (!isPlainObject(input)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'createSession input must be a plain object');
      }
      if (
        typeof input.appName !== 'string' ||
        !input.appName.trim() ||
        typeof input.userId !== 'string' ||
        !input.userId.trim()
      ) {
        throw new ValdevraAiError('INVALID_CONFIG', 'appName and userId are required to create a session');
      }
      if (input.metadata !== undefined && !isPlainObject(input.metadata)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Session metadata must be a plain object');
      }
      let metadata: Record<string, unknown>;
      try {
        metadata = input.metadata ? structuredClone(input.metadata) : {};
      } catch (err) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Session metadata must be structured-cloneable: ${err instanceof Error ? err.message : String(err)}`,
          { cause: err }
        );
      }
      const id =
        typeof input.sessionId === 'string' && input.sessionId.trim()
          ? input.sessionId.trim()
          : nextSessionId();
      const k = sessionKey(input.appName, input.userId, id);
      if (sessions.has(k)) {
        throw new ValdevraAiError('INVALID_CONFIG', `Session "${id}" already exists for user "${input.userId}"`);
      }
      if (sessions.size >= maxSessions) {
        const oldestKey = sessions.keys().next().value;
        if (oldestKey !== undefined) {
          const evicted = sessions.get(oldestKey);
          sessions.delete(oldestKey);
          if (evicted) {
            stateManager.clearScope('session', evicted.id);
          }
        }
      }
      const now = new Date().toISOString();
      const record = {
        id,
        appName: input.appName,
        userId: input.userId,
        createdAt: now,
        updatedAt: now,
        events: [] as AiEvent[],
        metadata,
      };
      sessions.set(k, record);
      try {
        applyStateDelta(input.appName, input.userId, id, input.initialState);
      } catch (err) {
        sessions.delete(k);
        stateManager.clearScope('session', id);
        throw err;
      }
      return materialize(record);
    },

    async getSession(input) {
      if (!isPlainObject(input)) return null;
      const k = sessionKey(input.appName, input.userId, input.sessionId);
      const record = sessions.get(k);
      if (!record) return null;
      sessions.delete(k);
      sessions.set(k, record);
      return materialize(record, input.maxEvents);
    },

    async listSessions(input) {
      if (!isPlainObject(input)) return [];
      const out: AiSessionSummary[] = [];
      for (const record of sessions.values()) {
        if (record.appName !== input.appName) continue;
        if (input.userId && record.userId !== input.userId) continue;
        out.push({
          id: record.id,
          appName: record.appName,
          userId: record.userId,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          eventCount: record.events.length,
        });
      }
      return out;
    },

    async deleteSession(input) {
      if (!isPlainObject(input)) return false;
      const k = sessionKey(input.appName, input.userId, input.sessionId);
      const existed = sessions.delete(k);
      if (existed) {
        stateManager.clearScope('session', input.sessionId);
      }
      return existed;
    },

    async appendEvent(input) {
      if (!isPlainObject(input) || !isPlainObject(input.event)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'appendEvent requires a plain input and event object');
      }
      const k = sessionKey(input.appName, input.userId, input.sessionId);
      const record = sessions.get(k);
      if (!record) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Session "${input.sessionId}" not found for app "${input.appName}"`
        );
      }
      let cloned: AiEvent;
      try {
        cloned = structuredClone(input.event);
      } catch (err) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Session event must be structured-cloneable: ${err instanceof Error ? err.message : String(err)}`,
          { cause: err }
        );
      }
      sessions.delete(k);
      sessions.set(k, record);
      if (!cloned.partial) {
        record.events.push(cloned);
        if (record.events.length > maxEventsPerSession) {
          record.events.splice(0, record.events.length - maxEventsPerSession);
        }
      }
      const actions = isPlainObject(cloned.actions) ? cloned.actions : undefined;
      applyStateDelta(
        input.appName,
        input.userId,
        input.sessionId,
        actions?.stateDelta as Record<string, unknown> | undefined
      );
      record.updatedAt = new Date().toISOString();
      return materialize(record);
    },
  };
}

function safeJsonLength(value: unknown): number {
  try {
    const serialized = JSON.stringify(value ?? null);
    return serialized ? serialized.length : 4;
  } catch {
    return 64;
  }
}

export function estimatePartTokens(part: AiPart): number {
  if (!isPlainObject(part)) return 0;
  switch (part.type) {
    case 'text':
    case 'reasoning':
      return Math.max(1, Math.ceil((typeof part.text === 'string' ? part.text.length : 0) / 4));
    case 'toolCall':
      return Math.max(
        4,
        Math.ceil(((typeof part.name === 'string' ? part.name.length : 0) + safeJsonLength(part.args)) / 4)
      );
    case 'toolResult':
      return Math.max(
        4,
        Math.ceil(((typeof part.name === 'string' ? part.name.length : 0) + safeJsonLength(part.output ?? null)) / 4)
      );
    case 'inlineData':
      return Math.max(85, Math.ceil((typeof part.dataBase64 === 'string' ? part.dataBase64.length : 0) / 32));
    case 'fileData':
    case 'artifactRef':
      return 32;
    default:
      return 0;
  }
}

export function estimateMessageTokens(message: AiMessage): number {
  let tokens = 4;
  if (!Array.isArray(message?.parts)) return tokens;
  for (const part of message.parts) {
    tokens += estimatePartTokens(part);
  }
  return tokens;
}

export interface CompactSessionMessagesOptions {
  events: readonly AiEvent[];
  maxHistoryMessages?: number;
  maxEstimatedTokens?: number;
  branch?: string;
  summarizer?: (dropped: AiMessage[]) => Promise<string> | string;
}

export interface CompactSessionMessagesResult {
  messages: AiMessage[];
  compactedCount: number;
  summaryApplied: boolean;
  estimatedTokens: number;
}

function isEventVisibleInBranch(event: AiEvent, branch?: string): boolean {
  if (!branch) return true;
  const meta = isPlainObject(event.metadata) ? event.metadata : undefined;
  const evBranch = typeof meta?.branch === 'string' ? meta.branch : undefined;
  if (!evBranch) return true;
  return branch === evBranch || branch.startsWith(`${evBranch}.`) || evBranch.startsWith(`${branch}.`);
}

export function eventsToMessages(events: readonly AiEvent[], branch?: string): AiMessage[] {
  if (!Array.isArray(events)) return [];
  const out: AiMessage[] = [];
  for (const ev of events) {
    if (!isPlainObject(ev) || ev.partial || ev.kind === 'model_delta') continue;
    const typedEv = ev as unknown as AiEvent;
    if (!isEventVisibleInBranch(typedEv, branch)) continue;
    if (!typedEv.content || !Array.isArray(typedEv.content.parts) || typedEv.content.parts.length === 0) continue;
    if (typedEv.kind === 'user_message' || typedEv.kind === 'model_response' || typedEv.kind === 'tool_result') {
      out.push(structuredClone(typedEv.content));
    }
  }
  return out;
}

export async function compactSessionMessages(
  options: CompactSessionMessagesOptions
): Promise<CompactSessionMessagesResult> {
  if (!isPlainObject(options)) {
    return { messages: [], compactedCount: 0, summaryApplied: false, estimatedTokens: 0 };
  }
  const all = eventsToMessages(options.events, options.branch);
  if (all.length === 0) {
    return { messages: [], compactedCount: 0, summaryApplied: false, estimatedTokens: 0 };
  }

  const maxMsgs =
    typeof options.maxHistoryMessages === 'number' &&
    Number.isFinite(options.maxHistoryMessages) &&
    options.maxHistoryMessages > 0
      ? Math.floor(options.maxHistoryMessages)
      : undefined;
  const maxTokens =
    typeof options.maxEstimatedTokens === 'number' &&
    Number.isFinite(options.maxEstimatedTokens) &&
    options.maxEstimatedTokens > 0
      ? Math.floor(options.maxEstimatedTokens)
      : undefined;

  let startIdx = 0;
  if (maxMsgs !== undefined && all.length > maxMsgs) {
    startIdx = all.length - maxMsgs;
  }

  if (maxTokens !== undefined) {
    let running = 0;
    let tokenStart = all.length;
    for (let i = all.length - 1; i >= startIdx; i--) {
      const cost = estimateMessageTokens(all[i]);
      if (running + cost > maxTokens && tokenStart < all.length) {
        break;
      }
      running += cost;
      tokenStart = i;
    }
    startIdx = Math.max(startIdx, tokenStart);
  }

  // Never split a tool result from its preceding assistant toolCall message
  while (startIdx < all.length && all[startIdx]?.role === 'tool') {
    startIdx += 1;
  }

  const dropped = all.slice(0, startIdx);
  const kept = all.slice(startIdx);
  let summaryApplied = false;

  if (dropped.length > 0 && typeof options.summarizer === 'function') {
    const rawSummary = await options.summarizer(dropped);
    const summaryText = typeof rawSummary === 'string' ? rawSummary.trim() : '';
    if (summaryText) {
      summaryApplied = true;
      kept.unshift({
        role: 'developer',
        parts: [{ type: 'text', text: `[Compacted Earlier Conversation Summary]\n${summaryText}` }],
      });
    }
  }

  const estimatedTokens = kept.reduce((acc, m) => acc + estimateMessageTokens(m), 0);
  return {
    messages: kept,
    compactedCount: dropped.length,
    summaryApplied,
    estimatedTokens,
  };
}
