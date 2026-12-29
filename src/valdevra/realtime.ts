import { CONTROL_CHAR_RE, UNSAFE_KEYS as UNSAFE_RT_KEYS } from './htmlInternals.ts';
import { isPlainObject as isPlainRecord, MAX_SAFE_TIMER_MS, setOwn, toSafeString, utf8, utf8Dec } from './runtimeInternals.ts';
import { createSseStream } from './streaming.ts';
import { v } from './validator.ts';

function sanitizeRealtimeJson<T>(val: T, depth = 0): T {
  if (depth > 24) {
    throw new RangeError('Realtime JSON exceeds maximum nesting depth');
  }
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => sanitizeRealtimeJson(item, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (UNSAFE_RT_KEYS.has(k)) continue;
    setOwn(out, k, sanitizeRealtimeJson(v, depth + 1));
  }
  return out as T;
}

export interface ChannelMember {
  clientId: string;
  displayName: string;
  joinedAt: number;
}

export interface ChannelEventRecord {
  id: string;
  room: string;
  event: string;
  payload: unknown;
  senderId: string;
  senderName: string;
  timestamp: number;
}

export type InboundWsMessage =
  | { type: 'channel:join'; room: string; clientId: string; displayName: string; token?: string }
  | { type: 'channel:leave'; room: string; clientId: string }
  | {
      type: 'channel:publish';
      id: string;
      room: string;
      event: string;
      payload: unknown;
      clientId: string;
      displayName: string;
    }
  | { type: 'channel:ping'; ts?: number };

export type OutboundWsMessage =
  | {
      type: 'channel:state';
      room: string;
      members: ChannelMember[];
      events: ChannelEventRecord[];
    }
  | {
      type: 'channel:event';
      room: string;
      record: ChannelEventRecord;
    }
  | {
      type: 'channel:presence';
      room: string;
      members: ChannelMember[];
    }
  | {
      type: 'channel:pong';
      ts: number;
      serverTime: number;
    }
  | {
      type: 'channel:error';
      message: string;
      code?: string;
    };

export const JoinMessageSchema = v.object({
  type: v.literal('channel:join'),
  room: v.string().trim().min(1).max(64),
  clientId: v.string().trim().min(1).max(64),
  displayName: v.string().trim().min(1).max(40),
  token: v.string().max(4096).optional(),
});

export const LeaveMessageSchema = v.object({
  type: v.literal('channel:leave'),
  room: v.string().trim().min(1).max(64),
  clientId: v.string().trim().min(1).max(64),
});

export const PublishMessageSchema = v.object({
  type: v.literal('channel:publish'),
  id: v.string().trim().min(1).max(80),
  room: v.string().trim().min(1).max(64),
  event: v.string().trim().min(1).max(64),
  payload: v.unknown().optional(),
  clientId: v.string().trim().min(1).max(64),
  displayName: v.string().trim().min(1).max(40),
});

export const PingMessageSchema = v.object({
  type: v.literal('channel:ping'),
  ts: v.number().min(0).optional(),
});

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface ChannelClientOptions {
  url: string;
  room: string;
  clientId: string;
  displayName: string;
  token?: string;
  heartbeatIntervalMs?: number;
  maxPendingQueue?: number;
  maxBufferedAmountBytes?: number;
  maxSeenEvents?: number;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
  onStatusChange?: (status: ConnectionStatus) => void;
  onState?: (state: { members: ChannelMember[]; events: ChannelEventRecord[] }) => void;
  onEvent?: (record: ChannelEventRecord) => void;
  onPresence?: (members: ChannelMember[]) => void;
  onPong?: (info: { ts: number; serverTime: number }) => void;
  onError?: (message: string) => void;
  onBackpressureDrop?: (droppedSerialized: string) => void;
}


function normalizeRealtimePositiveInt(value: number | undefined, fallback: number, min = 1): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) {
    return Math.max(min, fallback);
  }
  return Math.max(min, Math.floor(value));
}

function normalizeRealtimeNonNegativeInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}

export function createChannelClient(options: ChannelClientOptions) {
  if (!isPlainRecord(options)) {
    throw new TypeError('createChannelClient requires an options object');
  }
  let socket: WebSocket | null = null;
  let activeRoom = options.room;
  let closedManually = false;
  let reconnectAttempts = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let currentStatus: ConnectionStatus = 'disconnected';
  let droppedMessages = 0;
  let lastPongAt: number | null = null;

  const maxPendingQueue = normalizeRealtimePositiveInt(options.maxPendingQueue, 256, 1);
  const maxBufferedAmountBytes = normalizeRealtimePositiveInt(options.maxBufferedAmountBytes, 1_048_576, 1024);
  const maxSeenEvents = normalizeRealtimePositiveInt(options.maxSeenEvents, 1000, 16);
  const reconnectBaseDelayMs = Math.min(
    MAX_SAFE_TIMER_MS,
    normalizeRealtimePositiveInt(options.reconnectBaseDelayMs, 400, 1)
  );
  const reconnectMaxDelayMs = Math.min(
    MAX_SAFE_TIMER_MS,
    Math.max(reconnectBaseDelayMs, normalizeRealtimePositiveInt(options.reconnectMaxDelayMs, 5000, 1))
  );
  const heartbeatIntervalMs =
    options.heartbeatIntervalMs !== undefined &&
    Number.isFinite(options.heartbeatIntervalMs) &&
    options.heartbeatIntervalMs > 0
      ? Math.min(MAX_SAFE_TIMER_MS, Math.max(250, Math.floor(options.heartbeatIntervalMs)))
      : 0;

  const pendingQueue: string[] = [];
  const seenEventIds = new Set<string>();

  function stopHeartbeat() {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    if (heartbeatIntervalMs <= 0) return;
    heartbeatTimer = setInterval(() => {
      ping();
    }, heartbeatIntervalMs);
  }

  function recordSeenEvent(id: string) {
    if (seenEventIds.has(id)) return;
    if (seenEventIds.size >= maxSeenEvents) {
      const oldest = seenEventIds.values().next().value;
      if (oldest !== undefined) seenEventIds.delete(oldest);
    }
    seenEventIds.add(id);
  }

  function setStatus(status: ConnectionStatus) {
    currentStatus = status;
    options.onStatusChange?.(status);
  }

  function enqueueSerialized(serialized: string) {
    while (pendingQueue.length >= maxPendingQueue) {
      const evicted = pendingQueue.shift();
      droppedMessages += 1;
      if (evicted !== undefined) options.onBackpressureDrop?.(evicted);
    }
    pendingQueue.push(serialized);
  }

  function flushQueue() {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    while (pendingQueue.length > 0) {
      if (typeof socket.bufferedAmount === 'number' && socket.bufferedAmount >= maxBufferedAmountBytes) {
        break;
      }
      const raw = pendingQueue.shift()!;
      try {
        socket.send(raw);
      } catch {
        pendingQueue.unshift(raw);
        break;
      }
    }
  }

  function sendOrQueue(msg: InboundWsMessage) {
    let serialized: string;
    try {
      serialized = JSON.stringify(msg);
    } catch {
      droppedMessages += 1;
      return;
    }
    if (
      socket &&
      socket.readyState === WebSocket.OPEN &&
      (typeof socket.bufferedAmount !== 'number' || socket.bufferedAmount < maxBufferedAmountBytes) &&
      pendingQueue.length === 0
    ) {
      try {
        socket.send(serialized);
        return;
      } catch {
        enqueueSerialized(serialized);
        return;
      }
    }
    enqueueSerialized(serialized);
    flushQueue();
  }

  function ping(): boolean {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify({ type: 'channel:ping', ts: Date.now() } satisfies InboundWsMessage));
      return true;
    } catch {
      return false;
    }
  }

  function connect() {
    if (typeof WebSocket === 'undefined') return;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
      return;
    }
    closedManually = false;
    setStatus(reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const nextSocket = new WebSocket(options.url);
    socket = nextSocket;

    nextSocket.onopen = () => {
      if (socket !== nextSocket) return;
      reconnectAttempts = 0;
      setStatus('connected');
      try {
        nextSocket.send(
          JSON.stringify({
            type: 'channel:join',
            room: activeRoom,
            clientId: options.clientId,
            displayName: options.displayName,
            ...(options.token ? { token: options.token } : {}),
          } satisfies InboundWsMessage)
        );
      } catch {
        // Socket transitioned out of OPEN mid-handshake; onclose handles reconnect
        return;
      }
      flushQueue();
      startHeartbeat();
    };

    nextSocket.onmessage = (evt) => {
      if (socket !== nextSocket) return;
      if (typeof evt.data !== 'string') return;
      try {
        const parsed = sanitizeRealtimeJson(JSON.parse(evt.data));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const msg = parsed as Record<string, unknown>;
        if (msg.type === 'channel:state') {
          if (!Array.isArray(msg.events) || !Array.isArray(msg.members)) return;
          const validEvents = msg.events.filter(
            (rec): rec is ChannelEventRecord =>
              Boolean(
                rec &&
                  typeof rec === 'object' &&
                  !Array.isArray(rec) &&
                  typeof (rec as { id?: unknown }).id === 'string' &&
                  (rec as { id: string }).id.length > 0
              )
          );
          const validMembers = msg.members.filter(
            (m): m is ChannelMember =>
              Boolean(
                m &&
                  typeof m === 'object' &&
                  !Array.isArray(m) &&
                  typeof (m as { clientId?: unknown }).clientId === 'string'
              )
          );
          seenEventIds.clear();
          for (const rec of validEvents) {
            recordSeenEvent(rec.id);
          }
          options.onState?.({ members: validMembers, events: validEvents });
        } else if (msg.type === 'channel:event') {
          const rec = msg.record;
          if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return;
          const recId = (rec as { id?: unknown }).id;
          if (typeof recId !== 'string' || recId.length === 0) return;
          if (seenEventIds.has(recId)) return;
          recordSeenEvent(recId);
          options.onEvent?.(rec as ChannelEventRecord);
        } else if (msg.type === 'channel:presence') {
          if (!Array.isArray(msg.members)) return;
          const validMembers = msg.members.filter(
            (m): m is ChannelMember =>
              Boolean(
                m &&
                  typeof m === 'object' &&
                  !Array.isArray(m) &&
                  typeof (m as { clientId?: unknown }).clientId === 'string'
              )
          );
          options.onPresence?.(validMembers);
        } else if (msg.type === 'channel:pong') {
          if (typeof msg.serverTime !== 'number' || !Number.isFinite(msg.serverTime)) return;
          lastPongAt = msg.serverTime;
          const ts = typeof msg.ts === 'number' && Number.isFinite(msg.ts) ? msg.ts : msg.serverTime;
          options.onPong?.({ ts, serverTime: msg.serverTime });
        } else if (msg.type === 'channel:error') {
          if (typeof msg.message !== 'string') return;
          options.onError?.(msg.message);
        }
      } catch {
        // Ignore malformed server frame
      }
    };

    nextSocket.onclose = () => {
      if (socket !== null && socket !== nextSocket) {
        return;
      }
      if (socket === nextSocket) {
        socket = null;
        stopHeartbeat();
      }
      if (closedManually) {
        setStatus('disconnected');
        return;
      }
      setStatus('reconnecting');
      const delayMs = Math.min(reconnectMaxDelayMs, reconnectBaseDelayMs * Math.pow(2, reconnectAttempts));
      reconnectAttempts += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delayMs);
    };

    nextSocket.onerror = () => {
      // onclose handles reconnect
    };
  }

  function switchRoom(nextRoom: string) {
    if (typeof nextRoom !== 'string') return;
    const clean = nextRoom.trim();
    if (!clean || clean === activeRoom) return;
    const prevRoom = activeRoom;
    activeRoom = clean;
    seenEventIds.clear();
    if (socket && socket.readyState === WebSocket.OPEN) {
      sendOrQueue({
        type: 'channel:leave',
        room: prevRoom,
        clientId: options.clientId,
      });
      sendOrQueue({
        type: 'channel:join',
        room: activeRoom,
        clientId: options.clientId,
        displayName: options.displayName,
        ...(options.token ? { token: options.token } : {}),
      });
    }
  }

  function publish(event: string, payload: unknown): string {
    const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sendOrQueue({
      type: 'channel:publish',
      id,
      room: activeRoom,
      event,
      payload,
      clientId: options.clientId,
      displayName: options.displayName,
    });
    return id;
  }

  function disconnect() {
    closedManually = true;
    stopHeartbeat();
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket) {
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(
            JSON.stringify({
              type: 'channel:leave',
              room: activeRoom,
              clientId: options.clientId,
            })
          );
        } catch {
          // Ignore send failure during disconnect
        }
      }
      try {
        socket.close();
      } catch {
        // Ignore close failure during disconnect
      }
    }
    socket = null;
    setStatus('disconnected');
  }

  return {
    connect,
    switchRoom,
    publish,
    ping,
    flushQueue,
    disconnect,
    getRoom: () => activeRoom,
    getStats: () => ({
      status: currentStatus,
      pendingQueueSize: pendingQueue.length,
      droppedMessages,
      reconnectAttempts,
      seenEventsCount: seenEventIds.size,
      lastPongAt,
    }),
  };
}

// ---------------------------------------------------------------------------
// Server-Side Multi-Room Realtime Hub, Scaling Adapter & SSE Channel Bridge
// ---------------------------------------------------------------------------

const WS_OPEN_READY_STATE = 1;

export interface RealtimeSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close?(code?: number, reason?: string): void;
}

export interface RealtimePrincipal {
  id: string;
  displayName?: string;
  roles?: string[];
  scopes?: string[];
  metadata?: Record<string, unknown>;
}

export interface RealtimeAuthContext {
  connectionId: string;
  headers?: Record<string, string>;
  url?: string;
  token?: string;
}

export interface RealtimeRoomAuthContext {
  room: string;
  action: 'join' | 'publish' | 'subscribe';
  clientId?: string;
  displayName?: string;
  principal: RealtimePrincipal | null;
  token?: string;
}

export type RealtimeAuthorizeDecision =
  | boolean
  | {
      allow: boolean;
      reason?: string;
    };

export interface RealtimeScalingMessage {
  originInstanceId: string;
  room: string;
  message: OutboundWsMessage;
}

export interface RealtimeScalingAdapter {
  publish(envelope: RealtimeScalingMessage): Promise<void> | void;
  subscribe(
    handler: (envelope: RealtimeScalingMessage) => void
  ): (() => void) | Promise<() => void>;
  close?(): Promise<void> | void;
}

export function createMemoryRealtimeAdapter(): RealtimeScalingAdapter {
  const subscribers = new Set<(envelope: RealtimeScalingMessage) => void>();

  return {
    publish(envelope) {
      for (const handler of Array.from(subscribers)) {
        try {
          handler(envelope);
        } catch {
          // Isolate subscriber errors
        }
      }
    },
    subscribe(handler) {
      if (typeof handler !== 'function') {
        throw new TypeError('Realtime adapter subscriber must be a function');
      }
      subscribers.add(handler);
      return () => {
        subscribers.delete(handler);
      };
    },
    close() {
      subscribers.clear();
    },
  };
}

export interface RealtimePublishRateLimitOptions {
  windowMs: number;
  maxMessages: number;
}

export interface RealtimeHubOptions {
  instanceId?: string;
  maxRooms?: number;
  maxMembersPerRoom?: number;
  maxHistoryPerRoom?: number;
  maxSeenIdsPerRoom?: number;
  maxPayloadBytes?: number;
  heartbeatTimeoutMs?: number;
  heartbeatSweepIntervalMs?: number;
  requireAuth?: boolean;
  authenticateConnection?: (
    ctx: RealtimeAuthContext
  ) => Promise<RealtimePrincipal | null> | RealtimePrincipal | null;
  authorizeRoom?: (
    ctx: RealtimeRoomAuthContext
  ) => Promise<RealtimeAuthorizeDecision> | RealtimeAuthorizeDecision;
  publishRateLimit?: RealtimePublishRateLimitOptions;
  scalingAdapter?: RealtimeScalingAdapter;
  now?: () => number;
}

export interface RealtimeHubStats {
  instanceId: string;
  activeConnections: number;
  activeRooms: number;
  totalMembers: number;
  sseSubscribers: number;
  messagesPublished: number;
  messagesDropped: number;
  unauthorizedAttempts: number;
  rateLimitedCount: number;
  heartbeatsPruned: number;
}

export interface RealtimeRoomSnapshot {
  room: string;
  members: ChannelMember[];
  events: ChannelEventRecord[];
  sseSubscribers: number;
}

export interface RealtimeConnectionHandle {
  readonly connectionId: string;
  getPrincipal(): RealtimePrincipal | null;
  handleMessage(raw: unknown): Promise<void>;
  detach(): void;
}

export interface RealtimeSseSubscriptionOptions {
  signal?: AbortSignal;
  heartbeatMs?: number;
  retryMs?: number;
  headers?: Record<string, string>;
  url?: string;
  token?: string;
  principal?: RealtimePrincipal | null;
}

interface InternalSseSubscriber {
  id: string;
  send: (payload: { id?: string; event?: string; data: unknown }) => boolean;
  close: () => void;
}

interface InternalRoomState {
  members: Map<string, ChannelMember>;
  sockets: Map<RealtimeSocketLike, string>;
  sseSubscribers: Map<string, InternalSseSubscriber>;
  events: ChannelEventRecord[];
  seenIds: Set<string>;
}

interface InternalConnectionState {
  connectionId: string;
  socket: RealtimeSocketLike;
  room: string | null;
  clientId: string | null;
  principal: RealtimePrincipal | null;
  authReady: Promise<void>;
  authFailed: boolean;
  lastSeenAt: number;
  rateWindowStart: number;
  rateWindowCount: number;
  detached: boolean;
}

function makeInstanceId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `hub_${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `hub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseBearerToken(headerValue?: string): string | undefined {
  if (!headerValue || CONTROL_CHAR_RE.test(headerValue)) return undefined;
  const match = /^Bearer\s+(.*)$/i.exec(headerValue.trim());
  if (!match) return undefined;
  const token = match[1].trim();
  return token || undefined;
}

function sanitizeToken(raw?: string): string | undefined {
  if (typeof raw !== 'string' || CONTROL_CHAR_RE.test(raw)) return undefined;
  const trimmed = raw.trim();
  return trimmed || undefined;
}

function normalizeHeaders(headers?: Record<string, string>): Record<string, string> {
  if (!isPlainRecord(headers)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    if (UNSAFE_RT_KEYS.has(lk) || CONTROL_CHAR_RE.test(k) || typeof val !== 'string' || CONTROL_CHAR_RE.test(val)) {
      continue;
    }
    setOwn(out, lk, val);
  }
  return out;
}

function extractRawText(raw: unknown): { ok: true; text: string; bytes: number } | { ok: false } {
  if (typeof raw === 'string') {
    return { ok: true, text: raw, bytes: utf8.encode(raw).byteLength };
  }
  if (raw instanceof Uint8Array) {
    return { ok: true, text: utf8Dec.decode(raw), bytes: raw.byteLength };
  }
  if (raw instanceof ArrayBuffer) {
    const view = new Uint8Array(raw);
    return { ok: true, text: utf8Dec.decode(view), bytes: view.byteLength };
  }
  if (ArrayBuffer.isView(raw)) {
    const view = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    return { ok: true, text: utf8Dec.decode(view), bytes: view.byteLength };
  }
  if (typeof raw === 'object' && raw !== null && 'toString' in raw) {
    const text = toSafeString(raw);
    return { ok: true, text, bytes: utf8.encode(text).byteLength };
  }
  return { ok: false };
}

function sendSocketMessage(socket: RealtimeSocketLike, msg: OutboundWsMessage): void {
  if (socket.readyState !== WS_OPEN_READY_STATE) return;
  try {
    socket.send(JSON.stringify(msg));
  } catch {
    // Socket closed mid-send
  }
}

export function createRealtimeHub(options: RealtimeHubOptions = {}) {
  const safeOptions = isPlainRecord(options) ? (options as RealtimeHubOptions) : {};
  const instanceId =
    (typeof safeOptions.instanceId === 'string' ? safeOptions.instanceId.trim() : '') ||
    makeInstanceId();
  const maxRooms = normalizeRealtimePositiveInt(safeOptions.maxRooms, 500, 1);
  const maxMembersPerRoom = normalizeRealtimePositiveInt(safeOptions.maxMembersPerRoom, 250, 1);
  const maxHistoryPerRoom = normalizeRealtimeNonNegativeInt(safeOptions.maxHistoryPerRoom, 50);
  const maxSeenIdsPerRoom = normalizeRealtimePositiveInt(safeOptions.maxSeenIdsPerRoom, 500, 16);
  const maxPayloadBytes = normalizeRealtimePositiveInt(safeOptions.maxPayloadBytes, 65_536, 512);
  const heartbeatTimeoutMs = normalizeRealtimePositiveInt(safeOptions.heartbeatTimeoutMs, 30_000, 100);
  const requireAuth = safeOptions.requireAuth ?? false;
  const nowFn = typeof safeOptions.now === 'function' ? safeOptions.now : () => Date.now();
  const scalingAdapter =
    safeOptions.scalingAdapter && typeof safeOptions.scalingAdapter.subscribe === 'function'
      ? safeOptions.scalingAdapter
      : undefined;

  const rooms = new Map<string, InternalRoomState>();
  const connections = new Map<RealtimeSocketLike, InternalConnectionState>();
  let connSeq = 0;
  let sseSeq = 0;
  let messagesPublished = 0;
  let messagesDropped = 0;
  let unauthorizedAttempts = 0;
  let rateLimitedCount = 0;
  let heartbeatsPruned = 0;
  let heartbeatSweepTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribeAdapter: (() => void) | null = null;
  let closed = false;

  if (scalingAdapter) {
    try {
      const maybeUnsub = scalingAdapter.subscribe((envelope) => {
        if (closed || !isPlainRecord(envelope) || envelope.originInstanceId === instanceId) return;
        applyRemoteScalingEnvelope(envelope as unknown as RealtimeScalingMessage);
      });
      if (typeof maybeUnsub === 'function') {
        unsubscribeAdapter = maybeUnsub;
      } else if (maybeUnsub && typeof (maybeUnsub as Promise<() => void>).then === 'function') {
        void (maybeUnsub as Promise<() => void>).then(
          (fn) => {
            if (closed) {
              try {
                fn();
              } catch {
                // Ignore late unsubscribe failure
              }
            } else {
              unsubscribeAdapter = fn;
            }
          },
          () => {
            // Swallow async subscribe rejection to avoid unhandled rejection
          }
        );
      }
    } catch {
      // Isolate synchronous scalingAdapter.subscribe failure
    }
  }

  function evictOldestEmptyRoomIfNeeded(): void {
    if (rooms.size < maxRooms) return;
    for (const [name, state] of rooms.entries()) {
      if (state.sockets.size === 0 && state.sseSubscribers.size === 0) {
        rooms.delete(name);
        if (rooms.size < maxRooms) return;
      }
    }
  }

  function getOrCreateRoom(roomName: string): InternalRoomState | null {
    let state = rooms.get(roomName);
    if (state) return state;
    if (rooms.size >= maxRooms) {
      evictOldestEmptyRoomIfNeeded();
      if (rooms.size >= maxRooms) return null;
    }
    state = {
      members: new Map(),
      sockets: new Map(),
      sseSubscribers: new Map(),
      events: [],
      seenIds: new Set(),
    };
    rooms.set(roomName, state);
    return state;
  }

  function recordSeenId(room: InternalRoomState, id: string): void {
    if (room.seenIds.has(id)) return;
    if (room.seenIds.size >= maxSeenIdsPerRoom) {
      const oldest = room.seenIds.values().next().value;
      if (oldest !== undefined) room.seenIds.delete(oldest);
    }
    room.seenIds.add(id);
  }

  function broadcastLocal(roomName: string, message: OutboundWsMessage): void {
    const room = rooms.get(roomName);
    if (!room) return;
    let serialized: string;
    try {
      serialized = JSON.stringify(message);
    } catch {
      messagesDropped += 1;
      return;
    }
    for (const sock of room.sockets.keys()) {
      if (sock.readyState === WS_OPEN_READY_STATE) {
        try {
          sock.send(serialized);
        } catch {
          // Ignore broken socket
        }
      }
    }
    for (const sub of room.sseSubscribers.values()) {
      if (message.type === 'channel:event') {
        sub.send({ id: message.record.id, event: 'channel:event', data: message });
      } else if (message.type === 'channel:presence') {
        sub.send({ event: 'channel:presence', data: message });
      }
    }
  }

  function fanoutMessage(roomName: string, message: OutboundWsMessage): void {
    broadcastLocal(roomName, message);
    if (scalingAdapter && typeof scalingAdapter.publish === 'function') {
      try {
        void Promise.resolve(
          scalingAdapter.publish({
            originInstanceId: instanceId,
            room: roomName,
            message,
          })
        ).catch(() => {});
      } catch {
        // Isolate adapter failures
      }
    }
  }

  function applyRemoteScalingEnvelope(envelope: RealtimeScalingMessage): void {
    if (
      closed ||
      !isPlainRecord(envelope) ||
      typeof envelope.room !== 'string' ||
      !isPlainRecord(envelope.message)
    ) {
      return;
    }
    const room = getOrCreateRoom(envelope.room);
    if (!room) return;
    if (envelope.message.type === 'channel:event') {
      const rec = envelope.message.record;
      if (!isPlainRecord(rec) || typeof rec.id !== 'string' || !rec.id) return;
      if (room.seenIds.has(rec.id)) return;
      try {
        JSON.stringify(envelope.message);
      } catch {
        messagesDropped += 1;
        return;
      }
      recordSeenId(room, rec.id);
      if (maxHistoryPerRoom > 0) {
        room.events.push(rec);
        while (room.events.length > maxHistoryPerRoom) {
          room.events.shift();
        }
      }
    }
    broadcastLocal(envelope.room, envelope.message);
  }

  function removeConnectionFromCurrentRoom(conn: InternalConnectionState): void {
    if (!conn.room || !conn.clientId) return;
    const roomName = conn.room;
    const clientId = conn.clientId;
    conn.room = null;
    conn.clientId = null;

    const room = rooms.get(roomName);
    if (!room) return;
    room.sockets.delete(conn.socket);
    const stillConnected = Array.from(room.sockets.values()).includes(clientId);
    if (!stillConnected) {
      room.members.delete(clientId);
    }

    const presenceMsg: OutboundWsMessage = {
      type: 'channel:presence',
      room: roomName,
      members: Array.from(room.members.values()),
    };
    fanoutMessage(roomName, presenceMsg);
  }

  async function checkRoomAuthorization(ctx: RealtimeRoomAuthContext): Promise<{ allow: boolean; reason?: string }> {
    if (requireAuth && !ctx.principal) {
      return { allow: false, reason: 'Authentication required' };
    }
    if (typeof safeOptions.authorizeRoom !== 'function') {
      return { allow: true };
    }
    try {
      const decision = await safeOptions.authorizeRoom(ctx);
      if (typeof decision === 'boolean') {
        return { allow: decision, reason: decision ? undefined : 'Access to room denied' };
      }
      return decision;
    } catch {
      return { allow: false, reason: 'Room authorization failed' };
    }
  }

  function attachConnection(
    socket: RealtimeSocketLike,
    ctx: { headers?: Record<string, string>; url?: string; token?: string } = {}
  ): RealtimeConnectionHandle {
    const existing = connections.get(socket);
    if (existing) {
      return {
        connectionId: existing.connectionId,
        getPrincipal: () => existing.principal,
        handleMessage: (raw) => handleRawMessage(socket, raw),
        detach: () => detachConnection(socket),
      };
    }

    const safeCtx = isPlainRecord(ctx)
      ? (ctx as { headers?: Record<string, string>; url?: string; token?: string })
      : {};
    const connectionId = `conn_${++connSeq}_${nowFn().toString(36)}`;
    const normalizedHeaders = normalizeHeaders(safeCtx.headers);
    const bearer = parseBearerToken(normalizedHeaders['authorization']);
    const token = sanitizeToken(safeCtx.token) ?? bearer;

    const conn: InternalConnectionState = {
      connectionId,
      socket,
      room: null,
      clientId: null,
      principal: null,
      authReady: Promise.resolve(),
      authFailed: false,
      lastSeenAt: nowFn(),
      rateWindowStart: nowFn(),
      rateWindowCount: 0,
      detached: false,
    };

    connections.set(socket, conn);

    if (typeof safeOptions.authenticateConnection === 'function') {
      conn.authReady = Promise.resolve()
        .then(() =>
          safeOptions.authenticateConnection!({
            connectionId,
            headers: normalizedHeaders,
            url: safeCtx.url,
            token,
          })
        )
        .then((principal) => {
          if (conn.detached) return;
          conn.principal = principal;
          if (requireAuth && !principal) {
            conn.authFailed = true;
            unauthorizedAttempts += 1;
            sendSocketMessage(socket, {
              type: 'channel:error',
              code: 'UNAUTHORIZED',
              message: 'Unauthorized WebSocket connection',
            });
            detachConnection(socket);
            socket.close?.(4001, 'Unauthorized');
          }
        })
        .catch(() => {
          if (conn.detached) return;
          conn.authFailed = true;
          unauthorizedAttempts += 1;
          sendSocketMessage(socket, {
            type: 'channel:error',
            code: 'UNAUTHORIZED',
            message: 'Authentication failed',
          });
          detachConnection(socket);
          socket.close?.(4001, 'Unauthorized');
        });
    } else if (requireAuth) {
      conn.authFailed = true;
      unauthorizedAttempts += 1;
      sendSocketMessage(socket, {
        type: 'channel:error',
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      });
      detachConnection(socket);
      socket.close?.(4001, 'Unauthorized');
    }

    return {
      connectionId,
      getPrincipal: () => conn.principal,
      handleMessage: async (raw) => {
        if (conn.detached || conn.authFailed) return;
        return handleRawMessage(socket, raw);
      },
      detach: () => detachConnection(socket),
    };
  }

  function detachConnection(socket: RealtimeSocketLike): void {
    const conn = connections.get(socket);
    if (!conn || conn.detached) return;
    conn.detached = true;
    removeConnectionFromCurrentRoom(conn);
    connections.delete(socket);
  }

  async function handleRawMessage(socket: RealtimeSocketLike, raw: unknown): Promise<void> {
    let conn = connections.get(socket);
    if (!conn) {
      if (socket.readyState !== undefined && socket.readyState !== WS_OPEN_READY_STATE) {
        return;
      }
      attachConnection(socket);
      conn = connections.get(socket);
    }
    if (!conn || conn.detached) return;

    await conn.authReady;
    if (conn.detached || conn.authFailed) return;

    conn.lastSeenAt = nowFn();

    const extracted = extractRawText(raw);
    if (!extracted.ok) {
      messagesDropped += 1;
      sendSocketMessage(socket, {
        type: 'channel:error',
        code: 'INVALID_FRAME',
        message: 'Unsupported message frame',
      });
      return;
    }

    if (extracted.bytes > maxPayloadBytes) {
      messagesDropped += 1;
      sendSocketMessage(socket, {
        type: 'channel:error',
        code: 'PAYLOAD_TOO_LARGE',
        message: `Payload exceeds maximum size (${maxPayloadBytes} bytes)`,
      });
      return;
    }

    let data: unknown;
    try {
      data = sanitizeRealtimeJson(JSON.parse(extracted.text));
    } catch {
      messagesDropped += 1;
      sendSocketMessage(socket, {
        type: 'channel:error',
        code: 'INVALID_JSON',
        message: 'Invalid JSON frame',
      });
      return;
    }

    if (typeof data !== 'object' || data === null || Array.isArray(data) || !('type' in data)) {
      messagesDropped += 1;
      sendSocketMessage(socket, {
        type: 'channel:error',
        code: 'INVALID_PAYLOAD',
        message: 'Missing message type',
      });
      return;
    }

    const msgType = (data as { type: unknown }).type;

    if (msgType === 'channel:ping') {
      const parsed = PingMessageSchema.safeParse(data);
      const serverTime = nowFn();
      sendSocketMessage(socket, {
        type: 'channel:pong',
        ts: parsed.success && parsed.data.ts !== undefined ? parsed.data.ts : serverTime,
        serverTime,
      });
      return;
    }

    if (msgType === 'channel:join') {
      const parsed = JoinMessageSchema.safeParse(data);
      if (!parsed.success) {
        messagesDropped += 1;
        sendSocketMessage(socket, {
          type: 'channel:error',
          code: 'INVALID_PAYLOAD',
          message: 'Invalid join payload',
        });
        return;
      }

      const authz = await checkRoomAuthorization({
        room: parsed.data.room,
        action: 'join',
        clientId: parsed.data.clientId,
        displayName: parsed.data.displayName,
        principal: conn.principal,
        token: sanitizeToken(parsed.data.token),
      });
      if (conn.detached || conn.authFailed) return;
      if (!authz.allow) {
        unauthorizedAttempts += 1;
        messagesDropped += 1;
        sendSocketMessage(socket, {
          type: 'channel:error',
          code: conn.principal ? 'FORBIDDEN' : 'UNAUTHORIZED',
          message: authz.reason ?? 'Forbidden from joining room',
        });
        return;
      }

      const targetRoom = getOrCreateRoom(parsed.data.room);
      if (!targetRoom) {
        messagesDropped += 1;
        sendSocketMessage(socket, {
          type: 'channel:error',
          code: 'MAX_ROOMS_REACHED',
          message: 'Server room capacity reached',
        });
        return;
      }

      const isExistingMember = targetRoom.members.has(parsed.data.clientId);
      if (!isExistingMember && targetRoom.members.size >= maxMembersPerRoom) {
        messagesDropped += 1;
        sendSocketMessage(socket, {
          type: 'channel:error',
          code: 'ROOM_FULL',
          message: `Room "${parsed.data.room}" is at capacity (${maxMembersPerRoom})`,
        });
        return;
      }

      if (conn.room !== parsed.data.room || conn.clientId !== parsed.data.clientId) {
        removeConnectionFromCurrentRoom(conn);
      }

      const member: ChannelMember = {
        clientId: parsed.data.clientId,
        displayName: parsed.data.displayName,
        joinedAt: nowFn(),
      };
      targetRoom.members.set(parsed.data.clientId, member);
      targetRoom.sockets.set(socket, parsed.data.clientId);
      conn.room = parsed.data.room;
      conn.clientId = parsed.data.clientId;

      sendSocketMessage(socket, {
        type: 'channel:state',
        room: parsed.data.room,
        members: Array.from(targetRoom.members.values()),
        events: [...targetRoom.events],
      });

      fanoutMessage(parsed.data.room, {
        type: 'channel:presence',
        room: parsed.data.room,
        members: Array.from(targetRoom.members.values()),
      });
      return;
    }

    if (msgType === 'channel:leave') {
      const parsed = LeaveMessageSchema.safeParse(data);
      if (!parsed.success) {
        messagesDropped += 1;
        return;
      }
      if (conn.room === parsed.data.room && conn.clientId === parsed.data.clientId) {
        removeConnectionFromCurrentRoom(conn);
      }
      return;
    }

    if (msgType === 'channel:publish') {
      const parsed = PublishMessageSchema.safeParse(data);
      if (!parsed.success) {
        messagesDropped += 1;
        sendSocketMessage(socket, {
          type: 'channel:error',
          code: 'INVALID_PAYLOAD',
          message: 'Invalid publish payload',
        });
        return;
      }

      if (isPlainRecord(safeOptions.publishRateLimit)) {
        const now = nowFn();
        const winMs = normalizeRealtimePositiveInt(safeOptions.publishRateLimit.windowMs, 1000, 100);
        const maxMsgs = normalizeRealtimePositiveInt(safeOptions.publishRateLimit.maxMessages, 1, 1);
        if (now - conn.rateWindowStart >= winMs) {
          conn.rateWindowStart = now;
          conn.rateWindowCount = 0;
        }
        if (conn.rateWindowCount >= maxMsgs) {
          rateLimitedCount += 1;
          messagesDropped += 1;
          sendSocketMessage(socket, {
            type: 'channel:error',
            code: 'RATE_LIMITED',
            message: 'Publish rate limit exceeded',
          });
          return;
        }
        conn.rateWindowCount += 1;
      }

      const authz = await checkRoomAuthorization({
        room: parsed.data.room,
        action: 'publish',
        clientId: parsed.data.clientId,
        displayName: parsed.data.displayName,
        principal: conn.principal,
      });
      if (conn.detached || conn.authFailed) return;
      if (!authz.allow) {
        unauthorizedAttempts += 1;
        messagesDropped += 1;
        sendSocketMessage(socket, {
          type: 'channel:error',
          code: conn.principal ? 'FORBIDDEN' : 'UNAUTHORIZED',
          message: authz.reason ?? 'Forbidden from publishing to room',
        });
        return;
      }

      const room = getOrCreateRoom(parsed.data.room);
      if (!room) {
        messagesDropped += 1;
        sendSocketMessage(socket, {
          type: 'channel:error',
          code: 'MAX_ROOMS_REACHED',
          message: 'Server room capacity reached',
        });
        return;
      }

      if (room.seenIds.has(parsed.data.id)) {
        return;
      }
      recordSeenId(room, parsed.data.id);

      const record: ChannelEventRecord = {
        id: parsed.data.id,
        room: parsed.data.room,
        event: parsed.data.event,
        payload: parsed.data.payload ?? null,
        senderId: parsed.data.clientId,
        senderName: parsed.data.displayName,
        timestamp: nowFn(),
      };
      if (maxHistoryPerRoom > 0) {
        room.events.push(record);
        while (room.events.length > maxHistoryPerRoom) {
          room.events.shift();
        }
      }

      messagesPublished += 1;
      fanoutMessage(parsed.data.room, {
        type: 'channel:event',
        room: parsed.data.room,
        record,
      });
      return;
    }

    messagesDropped += 1;
    sendSocketMessage(socket, {
      type: 'channel:error',
      code: 'UNKNOWN_MESSAGE_TYPE',
      message: `Unsupported message type "${toSafeString(msgType)}"`,
    });
  }

  function publishToRoom(
    roomName: string,
    input: {
      event: string;
      payload?: unknown;
      senderId?: string;
      senderName?: string;
      id?: string;
    }
  ): ChannelEventRecord | null {
    if (typeof roomName !== 'string' || !isPlainRecord(input) || typeof input.event !== 'string') {
      return null;
    }
    const cleanRoom = roomName.trim();
    const cleanEvent = input.event.trim();
    if (!cleanRoom || !cleanEvent) return null;

    const room = getOrCreateRoom(cleanRoom);
    if (!room) return null;

    const id =
      (typeof input.id === 'string' ? input.id.trim() : '') ||
      `evt_${nowFn()}_${Math.random().toString(36).slice(2, 8)}`;
    if (room.seenIds.has(id)) {
      return room.events.find((e) => e.id === id) ?? null;
    }

    const record: ChannelEventRecord = {
      id,
      room: cleanRoom,
      event: cleanEvent,
      payload: input.payload ?? null,
      senderId: (typeof input.senderId === 'string' ? input.senderId.trim() : '') || 'system',
      senderName:
        (typeof input.senderName === 'string' ? input.senderName.trim() : '') || 'Valdevra Server',
      timestamp: nowFn(),
    };
    try {
      JSON.stringify(record);
    } catch {
      messagesDropped += 1;
      return null;
    }
    recordSeenId(room, id);
    if (maxHistoryPerRoom > 0) {
      room.events.push(record);
      while (room.events.length > maxHistoryPerRoom) {
        room.events.shift();
      }
    }

    messagesPublished += 1;
    fanoutMessage(cleanRoom, {
      type: 'channel:event',
      room: cleanRoom,
      record,
    });
    return record;
  }

  async function createSseSubscription(
    roomName: string,
    subOptions: RealtimeSseSubscriptionOptions = {}
  ): Promise<{
    ok: true;
    stream: ReadableStream<Uint8Array>;
    headers: Record<string, string>;
    toResponse: (init?: { status?: number; headers?: Record<string, string> }) => Response;
    close: () => void;
  } | {
    ok: false;
    status: 401 | 403 | 503;
    error: string;
    toResponse: () => Response;
  }> {
    const cleanRoom = typeof roomName === 'string' ? roomName.trim() : '';
    const safeSubOptions = isPlainRecord(subOptions)
      ? (subOptions as RealtimeSseSubscriptionOptions)
      : {};
    let principal = safeSubOptions.principal ?? null;
    const normalizedHeaders = normalizeHeaders(safeSubOptions.headers);
    const bearer = parseBearerToken(normalizedHeaders['authorization']);
    const token = sanitizeToken(safeSubOptions.token) ?? bearer;

    if (!principal && typeof safeOptions.authenticateConnection === 'function') {
      try {
        principal = await safeOptions.authenticateConnection({
          connectionId: `sse_auth_${nowFn().toString(36)}`,
          headers: normalizedHeaders,
          url: safeSubOptions.url,
          token,
        });
      } catch {
        principal = null;
      }
    }

    const authz = await checkRoomAuthorization({
      room: cleanRoom,
      action: 'subscribe',
      principal,
      token,
    });
    if (!authz.allow) {
      unauthorizedAttempts += 1;
      const status = principal ? 403 : 401;
      const error = authz.reason ?? (status === 401 ? 'Unauthorized' : 'Forbidden');
      return {
        ok: false,
        status,
        error,
        toResponse: () =>
          new Response(JSON.stringify({ error }), {
            status,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }),
      };
    }

    const room = getOrCreateRoom(cleanRoom);
    if (!room) {
      return {
        ok: false,
        status: 503,
        error: 'Server room capacity reached',
        toResponse: () =>
          new Response(JSON.stringify({ error: 'Server room capacity reached' }), {
            status: 503,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }),
      };
    }

    const subId = `sse_${++sseSeq}_${nowFn().toString(36)}`;
    const sse = createSseStream({
      signal: safeSubOptions.signal,
      heartbeatMs:
        safeSubOptions.heartbeatMs !== undefined &&
        Number.isFinite(safeSubOptions.heartbeatMs) &&
        safeSubOptions.heartbeatMs > 0
          ? safeSubOptions.heartbeatMs
          : undefined,
      retryMs: normalizeRealtimePositiveInt(safeSubOptions.retryMs, 2000, 100),
    });

    const cleanup = () => {
      safeSubOptions.signal?.removeEventListener('abort', cleanup);
      room.sseSubscribers.delete(subId);
      sse.close();
    };

    if (safeSubOptions.signal?.aborted) {
      cleanup();
      return {
        ok: true,
        stream: sse.stream,
        headers: sse.headers,
        toResponse: sse.toResponse,
        close: cleanup,
      };
    }

    if (safeSubOptions.signal) {
      safeSubOptions.signal.addEventListener('abort', cleanup, { once: true });
    }

    room.sseSubscribers.set(subId, {
      id: subId,
      send: (payload) => {
        const ok = sse.send(payload);
        if (!ok) {
          cleanup();
        }
        return ok;
      },
      close: cleanup,
    });

    const initialSent = sse.send({
      event: 'channel:state',
      data: {
        type: 'channel:state',
        room: cleanRoom,
        members: Array.from(room.members.values()),
        events: [...room.events],
      } satisfies OutboundWsMessage,
    });
    if (!initialSent) {
      cleanup();
    }

    return {
      ok: true,
      stream: sse.stream,
      headers: sse.headers,
      toResponse: sse.toResponse,
      close: cleanup,
    };
  }

  function pruneStaleConnections(nowMs = nowFn()): number {
    const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : nowFn();
    let pruned = 0;
    for (const [sock, conn] of Array.from(connections.entries())) {
      if (sock.readyState !== WS_OPEN_READY_STATE || safeNow - conn.lastSeenAt >= heartbeatTimeoutMs) {
        pruned += 1;
        heartbeatsPruned += 1;
        sendSocketMessage(sock, {
          type: 'channel:error',
          code: 'HEARTBEAT_TIMEOUT',
          message: 'Connection closed due to heartbeat inactivity',
        });
        detachConnection(sock);
        try {
          sock.close?.(4000, 'Heartbeat timeout');
        } catch {
          // Ignore socket close error
        }
      }
    }
    return pruned;
  }

  function startHeartbeatMonitor(
    intervalMs = safeOptions.heartbeatSweepIntervalMs ?? Math.max(250, Math.floor(heartbeatTimeoutMs / 2))
  ) {
    stopHeartbeatMonitor();
    const defaultSweep = Math.min(
      MAX_SAFE_TIMER_MS,
      normalizeRealtimePositiveInt(
        safeOptions.heartbeatSweepIntervalMs,
        Math.max(250, Math.floor(heartbeatTimeoutMs / 2)),
        50
      )
    );
    const cleanIntervalMs = Math.min(
      MAX_SAFE_TIMER_MS,
      normalizeRealtimePositiveInt(intervalMs, defaultSweep, 50)
    );
    heartbeatSweepTimer = setInterval(() => {
      pruneStaleConnections();
    }, cleanIntervalMs);
  }

  function stopHeartbeatMonitor() {
    if (heartbeatSweepTimer !== null) {
      clearInterval(heartbeatSweepTimer);
      heartbeatSweepTimer = null;
    }
  }

  function getRoomSnapshot(roomName: string): RealtimeRoomSnapshot | null {
    if (typeof roomName !== 'string') return null;
    const room = rooms.get(roomName);
    if (!room) return null;
    return {
      room: roomName,
      members: Array.from(room.members.values()),
      events: [...room.events],
      sseSubscribers: room.sseSubscribers.size,
    };
  }

  function listRooms(): string[] {
    return Array.from(rooms.keys());
  }

  function getStats(): RealtimeHubStats {
    let totalMembers = 0;
    let sseSubscribers = 0;
    for (const room of rooms.values()) {
      totalMembers += room.members.size;
      sseSubscribers += room.sseSubscribers.size;
    }
    return {
      instanceId,
      activeConnections: connections.size,
      activeRooms: rooms.size,
      totalMembers,
      sseSubscribers,
      messagesPublished,
      messagesDropped,
      unauthorizedAttempts,
      rateLimitedCount,
      heartbeatsPruned,
    };
  }

  async function close(): Promise<void> {
    closed = true;
    stopHeartbeatMonitor();
    if (unsubscribeAdapter) {
      const unsub = unsubscribeAdapter;
      unsubscribeAdapter = null;
      try {
        unsub();
      } catch {
        // Ignore adapter unsubscribe errors during shutdown
      }
    }
    if (scalingAdapter?.close && typeof scalingAdapter.close === 'function') {
      try {
        await scalingAdapter.close();
      } catch {
        // Ensure socket/SSE cleanup continues even if scaling adapter close fails
      }
    }
    for (const sock of Array.from(connections.keys())) {
      detachConnection(sock);
      try {
        sock.close?.(1001, 'Server shutting down');
      } catch {
        // Ignore
      }
    }
    for (const room of rooms.values()) {
      for (const sub of Array.from(room.sseSubscribers.values())) {
        sub.close();
      }
    }
    rooms.clear();
  }

  return {
    instanceId,
    attachConnection,
    detachConnection,
    handleMessage: handleRawMessage,
    publishToRoom,
    createSseSubscription,
    pruneStaleConnections,
    startHeartbeatMonitor,
    stopHeartbeatMonitor,
    getRoomSnapshot,
    listRooms,
    getStats,
    close,
  };
}
