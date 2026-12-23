import type { MessageDto, PresenceStatus } from '@ezydc/shared';
import { create } from 'zustand';

/** Estado efímero de tiempo real (no viene de REST, no se cachea). */
interface LiveState {
  /** channelId → userId → { nombre, caduca } */
  typing: Record<string, Record<string, { name: string; until: number }>>;
  presence: Record<string, PresenceStatus>;
  latencyMs: number | null;
  connected: boolean;
  /** Evita avisar de «sin conexión» durante el primer arranque. */
  everConnected: boolean;
  replyTo: MessageDto | null;

  setTyping: (channelId: string, userId: string, name: string) => void;
  clearTyping: (channelId: string, userId: string) => void;
  setPresence: (userId: string, s: PresenceStatus) => void;
  /** Solo rellena lo que aún no se conoce. */
  seedPresence: (known: Record<string, PresenceStatus>) => void;
  clearPresence: () => void;
  set: (p: Partial<Pick<LiveState, 'latencyMs' | 'connected' | 'everConnected' | 'replyTo'>>) => void;
}

export const useLive = create<LiveState>((set) => ({
  typing: {},
  presence: {},
  latencyMs: null,
  connected: false,
  everConnected: false,
  replyTo: null,

  setTyping: (channelId, userId, name) =>
    set((s) => ({
      typing: { ...s.typing, [channelId]: { ...s.typing[channelId], [userId]: { name, until: Date.now() + 8_000 } } },
    })),
  clearTyping: (channelId, userId) =>
    set((s) => {
      const ch = s.typing[channelId];
      if (!ch?.[userId]) return s;
      const { [userId]: _, ...rest } = ch;
      return { typing: { ...s.typing, [channelId]: rest } };
    }),
  setPresence: (userId, status) => set((s) => ({ presence: { ...s.presence, [userId]: status } })),
  seedPresence: (known) => set((s) => ({ presence: { ...known, ...s.presence } })),
  clearPresence: () => set({ presence: {} }),
  set: (p) => set(p),
}));
