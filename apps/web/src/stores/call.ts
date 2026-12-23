import { create } from 'zustand';

export interface CallDestination {
  channelId: string;
  name: string;
  serverId: string;
  serverName: string;
  /** Demostración local sin conexión (solo desarrollo). */
  preview?: boolean;
}

interface CallState {
  active: CallDestination | null;
  join: (d: CallDestination) => void;
  leave: () => void;
}

/** Llamada en curso: vive fuera de las rutas para seguir activa al navegar. */
export const useCallStore = create<CallState>((set) => ({
  active: null,
  join: (active) => set({ active }),
  leave: () => set({ active: null }),
}));

export const roomPath = (d: Pick<CallDestination, 'serverId' | 'channelId'>) => `/channels/${d.serverId}/${d.channelId}`;
