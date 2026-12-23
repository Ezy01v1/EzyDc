import type { ClientToServerEvents, ServerToClientEvents } from '@ezydc/shared';
import { io, type Socket } from 'socket.io-client';
import { api } from './api';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const WS_URL = import.meta.env.VITE_WS_URL || undefined; // undefined = mismo origen

let socket: AppSocket | null = null;
let currentChannel: string | null = null;
const subscriptions = new Map<'main' | 'thread', string>();

/** Conexión única y perezosa. Reconexión con backoff exponencial + jitter (1 s → 15 s). */
export function getSocket(): AppSocket {
  if (socket) return socket;
  socket = io(WS_URL ?? '', {
    path: '/socket.io',
    transports: ['websocket'], // sin long-polling: menos peticiones y menos CPU
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 15_000,
    randomizationFactor: 0.5,
    // Token efímero pedido en cada (re)conexión: no hacen falta cookies cross-site.
    auth: (cb) => {
      api<{ token: string }>('/auth/socket-token')
        .then(({ token }) => cb({ token }))
        .catch(() => cb({}));
    },
  });
  socket.on('connect', () => {
    for (const [slot, channelId] of subscriptions) socket?.emit('channel:subscribe', { channelId, slot }, () => {});
  });
  return socket;
}

/** Solo el canal visible recibe payloads completos. */
export function subscribeChannel(channelId: string | null, slot: 'main' | 'thread' = 'main'): void {
  const previous = subscriptions.get(slot);
  if (slot === 'main') currentChannel = channelId;
  if (channelId) subscriptions.set(slot, channelId); else subscriptions.delete(slot);
  const s = channelId ? getSocket() : socket;
  if (!s) return;
  if (previous && previous !== channelId && ![...subscriptions.values()].includes(previous) && s.connected) s.emit('channel:unsubscribe', { channelId: previous });
  if (channelId && s.connected) s.emit('channel:subscribe', { channelId, slot }, () => {});
}

export function getCurrentChannel(): string | null {
  return currentChannel;
}
export const getVisibleChannels = () => [...new Set(subscriptions.values())];

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
  currentChannel = null;
  subscriptions.clear();
}
