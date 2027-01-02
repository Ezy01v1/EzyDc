import type { UserPublic } from '@ezydc/shared';
import { create } from 'zustand';

export interface CallDestination {
  channelId: string;
  name: string;
  /** '@me' en una llamada directa. */
  serverId: string;
  serverName: string;
  /** Llamada directa: la otra persona. */
  peer?: UserPublic;
  /** Sustituye al ajuste «Micrófono apagado» al entrar. */
  mic?: boolean;
  /** Demostración local sin conexión (solo desarrollo). */
  preview?: boolean;
}

interface CallState {
  active: CallDestination | null;
  join: (d: CallDestination) => void;
  leave: () => void;
  /** Pruebas de micrófono abiertas: mientras haya alguna, la llamada no envía tu voz. */
  micTests: number;
  /** Devuelve la función que termina la prueba. */
  beginMicTest: () => () => void;
}

/** Llamada en curso: vive fuera de las rutas para seguir activa al navegar. */
export const useCallStore = create<CallState>((set) => ({
  active: null,
  join: (active) => set({ active }),
  leave: () => set({ active: null }),
  micTests: 0,
  beginMicTest: () => {
    let open = true;
    set((s) => ({ micTests: s.micTests + 1 }));
    return () => {
      if (!open) return;
      open = false;
      set((s) => ({ micTests: s.micTests - 1 }));
    };
  },
}));

export const roomPath = (d: Pick<CallDestination, 'serverId' | 'channelId'>) => `/channels/${d.serverId}/${d.channelId}`;
