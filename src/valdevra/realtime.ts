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
  onStatusChange?: (status: ConnectionStatus) => void;
  onState?: (state: { members: ChannelMember[]; events: ChannelEventRecord[] }) => void;
  onEvent?: (record: ChannelEventRecord) => void;
  onPresence?: (members: ChannelMember[]) => void;
  onError?: (message: string) => void;
}

export function createChannelClient(options: ChannelClientOptions) {
  let socket: WebSocket | null = null;
  let activeRoom = options.room;
  let closedManually = false;
  let reconnectAttempts = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingQueue: string[] = [];
  const seenEventIds = new Set<string>();

  function setStatus(status: ConnectionStatus) {
    options.onStatusChange?.(status);
  }

  function flushQueue() {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    while (pendingQueue.length > 0) {
      const raw = pendingQueue.shift()!;
      socket.send(raw);
    }
  }

  function sendOrQueue(msg: InboundWsMessage) {
    const serialized = JSON.stringify(msg);
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(serialized);
    } else {
      pendingQueue.push(serialized);
    }
  }

  function connect() {
    if (typeof WebSocket === 'undefined') return;
    closedManually = false;
    setStatus(reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    socket = new WebSocket(options.url);

    socket.onopen = () => {
      reconnectAttempts = 0;
      setStatus('connected');
      sendOrQueue({
        type: 'channel:join',
        room: activeRoom,
        clientId: options.clientId,
        displayName: options.displayName,
      });
      flushQueue();
    };

    socket.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as OutboundWsMessage;
        if (msg.type === 'channel:state') {
          seenEventIds.clear();
          for (const rec of msg.events) {
            seenEventIds.add(rec.id);
          }
          options.onState?.({ members: msg.members, events: msg.events });
        } else if (msg.type === 'channel:event') {
          if (seenEventIds.has(msg.record.id)) return;
          seenEventIds.add(msg.record.id);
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

    socket.onclose = () => {
      socket = null;
      if (closedManually) {
        setStatus('disconnected');
        return;
      }
      setStatus('reconnecting');
      const delayMs = Math.min(5000, 400 * Math.pow(2, reconnectAttempts));
      reconnectAttempts += 1;
      reconnectTimer = setTimeout(() => {
        connect();
      }, delayMs);
    };

    socket.onerror = () => {
      // onclose handles reconnect
    };
  }

  function switchRoom(nextRoom: string) {
    const clean = nextRoom.trim();
    if (!clean || clean === activeRoom) return;
    sendOrQueue({
      type: 'channel:leave',
      room: activeRoom,
      clientId: options.clientId,
    });
    activeRoom = clean;
    seenEventIds.clear();
    sendOrQueue({
      type: 'channel:join',
      room: activeRoom,
      clientId: options.clientId,
      displayName: options.displayName,
    });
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
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: 'channel:leave',
          room: activeRoom,
          clientId: options.clientId,
        })
      );
      socket.close();
    }
    socket = null;
    setStatus('disconnected');
  }

  return {
    connect,
    switchRoom,
    publish,
    disconnect,
    getRoom: () => activeRoom,
  };
}
