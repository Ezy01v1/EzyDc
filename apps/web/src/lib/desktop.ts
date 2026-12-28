import { create } from 'zustand';

/** Lo que el programa de Windows (apps/desktop) ofrece a la web. En un navegador no existe. */
export interface ScreenSource { id: string; name: string; kind: 'screen' | 'window'; thumbnail: string }
interface DesktopBridge {
  version: string;
  listSources: () => Promise<ScreenSource[]>;
  /** Deja elegida la fuente para el siguiente getDisplayMedia. */
  chooseSource: (id: string, audio: boolean) => Promise<void>;
  focus: () => void;
  /** Desde la versión 0.2: ventana mini de la llamada y aviso al minimizar. */
  onHidden?: (fn: (hidden: boolean) => void) => () => void;
  inactiveMiniWindow?: boolean;
  setPtt?: (code: string | null) => Promise<boolean>;
  onPtt?: (fn: (held: boolean) => void) => () => void;
}
declare global {
  interface Window { ezydc?: DesktopBridge }
}
export const desktop = window.ezydc;

const KEY = 'ezydc:desktop-notices';
export const useDesktopNotices = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: localStorage.getItem(KEY) !== 'off',
  set: (on) => {
    localStorage.setItem(KEY, on ? 'on' : 'off');
    set({ on });
  },
}));

/** Aviso de Windows. Solo con la ventana en segundo plano: delante ya se ve en la app. */
export function desktopNotice({ title, body, tag, onOpen, test = false }: { title: string; body: string; tag: string; onOpen: () => void; test?: boolean }): void {
  if (!desktop || !useDesktopNotices.getState().on || (!test && document.hasFocus())) return;
  const n = new Notification(title, { body, tag, icon: '/icons/icon-192.png' });
  n.onclick = () => {
    desktop.focus();
    onOpen();
  };
}
