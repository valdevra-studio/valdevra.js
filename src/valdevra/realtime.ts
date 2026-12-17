import { v } from './validator.ts';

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
  | { type: 'channel:join'; room: string; clientId: string; displayName: string }
  | { type: 'channel:leave'; room: string; clientId: string }
  | {
      type: 'channel:publish';
      id: string;
      room: string;
      event: string;
      payload: unknown;
      clientId: string;
      displayName: string;
    };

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
      type: 'channel:error';
      message: string;
    };

export const JoinMessageSchema = v.object({
  type: v.literal('channel:join'),
  room: v.string().trim().min(1).max(64),
  clientId: v.string().trim().min(1).max(64),
  displayName: v.string().trim().min(1).max(40),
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

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface ChannelClientOptions {
  url: string;
  room: string;
  clientId: string;
  displayName: string;
  maxPendingQueue?: number;
  maxBufferedAmountBytes?: number;
  maxSeenEvents?: number;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
  onStatusChange?: (status: ConnectionStatus) => void;
  onState?: (state: { members: ChannelMember[]; events: ChannelEventRecord[] }) => void;
  onEvent?: (record: ChannelEventRecord) => void;
  onPresence?: (members: ChannelMember[]) => void;
  onError?: (message: string) => void;
  onBackpressureDrop?: (droppedSerialized: string) => void;
}

export function createChannelClient(options: ChannelClientOptions) {
  let socket: WebSocket | null = null;
  let activeRoom = options.room;
  let closedManually = false;
  let reconnectAttempts = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let currentStatus: ConnectionStatus = 'disconnected';
  let droppedMessages = 0;

  const maxPendingQueue = Math.max(1, Math.floor(options.maxPendingQueue ?? 256));
  const maxBufferedAmountBytes = Math.max(1024, Math.floor(options.maxBufferedAmountBytes ?? 1_048_576));
  const maxSeenEvents = Math.max(16, Math.floor(options.maxSeenEvents ?? 1000));
  const reconnectBaseDelayMs = Math.max(1, Math.floor(options.reconnectBaseDelayMs ?? 400));
  const reconnectMaxDelayMs = Math.max(reconnectBaseDelayMs, Math.floor(options.reconnectMaxDelayMs ?? 5000));

  const pendingQueue: string[] = [];
  const seenEventIds = new Set<string>();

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
      socket.send(raw);
    }
  }

  function sendOrQueue(msg: InboundWsMessage) {
    const serialized = JSON.stringify(msg);
    if (
      socket &&
      socket.readyState === WebSocket.OPEN &&
      (typeof socket.bufferedAmount !== 'number' || socket.bufferedAmount < maxBufferedAmountBytes) &&
      pendingQueue.length === 0
    ) {
      socket.send(serialized);
    } else {
      enqueueSerialized(serialized);
      flushQueue();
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
      nextSocket.send(
        JSON.stringify({
          type: 'channel:join',
          room: activeRoom,
          clientId: options.clientId,
          displayName: options.displayName,
        } satisfies InboundWsMessage)
      );
      flushQueue();
    };

    nextSocket.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as OutboundWsMessage;
        if (msg.type === 'channel:state') {
          seenEventIds.clear();
          for (const rec of msg.events) {
            recordSeenEvent(rec.id);
          }
          options.onState?.({ members: msg.members, events: msg.events });
        } else if (msg.type === 'channel:event') {
          if (seenEventIds.has(msg.record.id)) return;
          recordSeenEvent(msg.record.id);
          options.onEvent?.(msg.record);
        } else if (msg.type === 'channel:presence') {
          options.onPresence?.(msg.members);
        } else if (msg.type === 'channel:error') {
          options.onError?.(msg.message);
        }
      } catch {
        // Ignore malformed server frame
      }
    };

    nextSocket.onclose = () => {
      if (socket === nextSocket) socket = null;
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
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: 'channel:leave',
            room: activeRoom,
            clientId: options.clientId,
          })
        );
      }
      socket.close();
    }
    socket = null;
    setStatus('disconnected');
  }

  return {
    connect,
    switchRoom,
    publish,
    flushQueue,
    disconnect,
    getRoom: () => activeRoom,
    getStats: () => ({
      status: currentStatus,
      pendingQueueSize: pendingQueue.length,
      droppedMessages,
      reconnectAttempts,
      seenEventsCount: seenEventIds.size,
    }),
  };
}

